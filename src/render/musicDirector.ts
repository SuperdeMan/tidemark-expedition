import {
  bgmTrackUrl,
  dbToLinearGain,
  loadBgmManifest,
  resolveBgmLoopSeconds,
  type BgmManifest,
  type BgmSceneId,
  type BgmTrackEntry,
} from '@core/audioManifest';
import type { SharedAudioMixer } from './audioMixer';

export interface BgmSceneContext {
  /** True ONLY after formal victory settlement commit confirmation (never on HP=0 / practice / replay). */
  victoryConfirmed?: boolean;
  /** True ONLY when an abyss guardian has actually spawned in the current room and intrusion is active. */
  abyssGuardianActive?: boolean;
  /** True during formal Anton Raid combat rooms (raid board / town stays 'town'). */
  antonRaidActive?: boolean;
  /** Current room type when inside a dungeon or practice room. */
  roomType?: 'combat' | 'boss' | 'fairy_shrine' | 'start' | 'puzzle' | string | null;
  /** True when inside active combat, dojo, mentor, weapon recognition, practice, or replay. */
  inCombatView: boolean;
  /** True when player is dead inside a dungeon (attenuates current track instead of restarting). */
  playerDead?: boolean;
  /** True when paused, hidden, blurred, or closing/saving freeze is active. */
  suspended?: boolean;
}

/**
 * Pure priority resolver for target BGM scene (§2.3).
 * Falls back cleanly to available tracks in the current manifest (never requests nonexistent URLs).
 */
export function resolveBgmScene(
  context: BgmSceneContext,
  availableIds?: ReadonlySet<BgmSceneId>
): BgmSceneId {
  let desired: BgmSceneId;
  if (context.victoryConfirmed) {
    desired = 'clear';
  } else if (context.abyssGuardianActive) {
    desired = 'abyss';
  } else if (context.antonRaidActive) {
    desired = 'anton';
  } else if (context.inCombatView && context.roomType === 'boss') {
    desired = 'boss';
  } else if (context.inCombatView) {
    desired = 'field';
  } else {
    desired = 'town';
  }

  if (!availableIds || availableIds.has(desired)) {
    return desired;
  }
  // 1B.1 fallback when abyss/anton tracks are not yet registered in bgm.json
  if (desired === 'abyss' || desired === 'anton') {
    const fallback: BgmSceneId = context.roomType === 'boss' ? 'boss' : 'field';
    if (availableIds.has(fallback)) return fallback;
  }
  if (availableIds.has('field') && context.inCombatView) return 'field';
  if (availableIds.has('town')) return 'town';
  return [...availableIds][0] ?? desired;
}

export interface MusicDirectorLoader {
  fetchArrayBuffer: (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>;
}

export interface MusicDirectorOptions {
  manifest?: BgmManifest;
  loader?: MusicDirectorLoader;
  crossfadeSec?: number;
}

export interface MusicDirectorSnapshot {
  desiredScene: BgmSceneId | null;
  playingScene: BgmSceneId | null;
  activeSourceCount: number;
  cachedBufferCount: number;
  inFlightRequestId: number | null;
  suspended: boolean;
  attenuated: boolean;
  lastError: string | null;
}

interface PlayingSlot {
  scene: BgmSceneId;
  track: BgmTrackEntry;
  buffer: AudioBuffer;
  source: AudioBufferSourceNode;
  gain: GainNode;
  startedAtCtxSec: number;
  offsetSec: number;
  loopStartSec: number;
  loopEndSec: number;
  canLoop: boolean;
  trimGain: number;
}

const DEFAULT_CROSSFADE_SEC = 0.5;
const PAUSE_FADE_SEC = 0.08;
const DEAD_ATTENUATION = 0.35;

/**
 * Scene-driven offline BGM director.
 * Owns decoding, single-active + single-incoming buffer residency (no preload-all),
 * monotonic request cancellation (A -> B -> C out-of-order safety), equal-power crossfade,
 * pause/blur position resume, and graceful degradation on decode/device errors.
 */
export class MusicDirector {
  private readonly tracksById: Map<BgmSceneId, BgmTrackEntry>;
  private readonly availableIds: Set<BgmSceneId>;
  private readonly loader: MusicDirectorLoader;
  private readonly crossfadeSec: number;
  private readonly unsubscribeMixer: () => void;

  private desiredScene: BgmSceneId | null = null;
  private baseContext: BgmSceneContext | null = null;
  private readonly foregroundScenes = new Map<string, BgmSceneContext>();
  private current: PlayingSlot | null = null;
  private outgoing: PlayingSlot | null = null;
  private outgoingTimer: ReturnType<typeof setTimeout> | null = null;

  private pausedSlot: { scene: BgmSceneId; track: BgmTrackEntry; buffer: AudioBuffer; offsetSec: number } | null = null;

  private requestSeq = 0;
  private activeRequestId: number | null = null;
  private loadingScene: BgmSceneId | null = null;
  private activeAbort: AbortController | null = null;
  private suspended = false;
  private attenuated = false;
  private lastError: string | null = null;
  private disposed = false;

  constructor(
    private readonly mixer: SharedAudioMixer,
    options?: MusicDirectorOptions
  ) {
    const manifest = options?.manifest ?? loadBgmManifest();
    this.tracksById = new Map(manifest.tracks.map((t) => [t.id, t]));
    this.availableIds = new Set(this.tracksById.keys());
    this.crossfadeSec = options?.crossfadeSec ?? DEFAULT_CROSSFADE_SEC;
    this.loader = options?.loader ?? {
      fetchArrayBuffer: async (url, signal) => {
        const resp = await fetch(url, { signal });
        if (!resp.ok) throw Error(`BGM fetch failed (${resp.status}): ${url}`);
        return resp.arrayBuffer();
      },
    };
    this.unsubscribeMixer = this.mixer.subscribe(() => {
      this.onMixerStateChange();
    });
  }

  public getAvailableTrackIds(): BgmSceneId[] {
    return [...this.availableIds];
  }

  public getSnapshot(): MusicDirectorSnapshot {
    const activeSources = (this.current ? 1 : 0) + (this.outgoing ? 1 : 0);
    const buffers = new Set<AudioBuffer>();
    if (this.current) buffers.add(this.current.buffer);
    if (this.outgoing) buffers.add(this.outgoing.buffer);
    if (this.pausedSlot) buffers.add(this.pausedSlot.buffer);
    return {
      desiredScene: this.desiredScene,
      playingScene: this.current?.scene ?? null,
      activeSourceCount: activeSources,
      cachedBufferCount: buffers.size,
      inFlightRequestId: this.activeRequestId,
      suspended: this.suspended,
      attenuated: this.attenuated,
      lastError: this.lastError,
    };
  }

  /** Apply full base scene summary from App/Viewport without re-triggering on unchanged scene IDs. */
  public syncScene(context: BgmSceneContext): BgmSceneId {
    this.baseContext = context;
    return this.applyEffectiveContext();
  }

  /** Foreground modal view (e.g. ArenaFilm / WeaponRecognition) temporarily owns the BGM scene. */
  public setForegroundScene(ownerId: string, context: BgmSceneContext): BgmSceneId {
    this.foregroundScenes.set(ownerId, context);
    return this.applyEffectiveContext();
  }

  public clearForegroundScene(ownerId: string): BgmSceneId | null {
    this.foregroundScenes.delete(ownerId);
    if (!this.baseContext && this.foregroundScenes.size === 0) return null;
    return this.applyEffectiveContext();
  }

  private applyEffectiveContext(): BgmSceneId {
    const fgValues = [...this.foregroundScenes.values()];
    const active = fgValues.length > 0 ? fgValues[fgValues.length - 1] : this.baseContext;
    if (!active) return this.desiredScene ?? 'town';
    const nextScene = resolveBgmScene(active, this.availableIds);
    const nextSuspended = Boolean(active.suspended);
    const nextAttenuated = Boolean(active.playerDead);

    if (nextAttenuated !== this.attenuated) {
      this.attenuated = nextAttenuated;
      this.applyAttenuation();
    }

    const sceneChanged = nextScene !== this.desiredScene;
    if (sceneChanged) {
      this.desiredScene = nextScene;
      if (this.pausedSlot && this.pausedSlot.scene !== nextScene) {
        this.pausedSlot = null;
      }
      if (!nextSuspended && this.mixer.isDeviceUnavailable) {
        this.mixer.retryDeviceIfUnavailable('scene_change');
      }
    }

    if (nextSuspended !== this.suspended) {
      this.suspended = nextSuspended;
      if (this.suspended) {
        this.suspendPlayback();
        return nextScene;
      }
      this.resumePlayback();
      return nextScene;
    }

    if (!this.suspended && (sceneChanged || (!this.current && !this.activeRequestId))) {
      void this.ensureDesiredPlaying();
    }
    return nextScene;
  }

  /** Direct scene selection helper for tests and simple controllers. */
  public setScene(scene: BgmSceneId): void {
    const resolved = this.availableIds.has(scene) ? scene : resolveBgmScene({ inCombatView: scene !== 'town' }, this.availableIds);
    const sameScene = this.desiredScene === resolved;
    if (
      sameScene &&
      ((this.current?.scene === resolved && this.activeRequestId === null) ||
        (this.activeRequestId !== null && this.loadingScene === resolved))
    ) {
      return;
    }
    this.desiredScene = resolved;
    if (this.pausedSlot && this.pausedSlot.scene !== resolved) {
      this.pausedSlot = null;
    }
    if (!sameScene && !this.suspended && this.mixer.isDeviceUnavailable) {
      this.mixer.retryDeviceIfUnavailable('scene_change');
    }
    if (!this.suspended) {
      void this.ensureDesiredPlaying();
    }
  }

  public setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    if (suspended) {
      this.suspendPlayback();
    } else {
      this.resumePlayback();
    }
  }

  public setAttenuated(attenuated: boolean): void {
    if (this.attenuated === attenuated) return;
    this.attenuated = attenuated;
    this.applyAttenuation();
  }

  private canOutputMusic(): boolean {
    return !this.disposed && !this.mixer.isDisposed && !this.mixer.isMuted && this.mixer.musicGain > 0 && !this.mixer.isDeviceUnavailable;
  }

  private onMixerStateChange(): void {
    if (this.disposed) return;
    if (!this.canOutputMusic()) {
      // Stop active music when muted or music volume reaches 0 without losing desiredScene.
      this.cancelInFlight();
      if (this.current) {
        this.capturePausedPosition(this.current);
        this.stopSlot(this.current);
        this.current = null;
      }
      this.cleanupOutgoing();
      return;
    }
    if (!this.suspended && this.desiredScene && this.current?.scene !== this.desiredScene && this.activeRequestId === null) {
      void this.ensureDesiredPlaying();
    }
  }

  private computePlaybackOffset(slot: PlayingSlot, nowSec: number): number {
    const elapsed = Math.max(0, nowSec - slot.startedAtCtxSec);
    const rawPos = slot.offsetSec + elapsed;
    if (!slot.canLoop) {
      return Math.min(rawPos, slot.buffer.duration);
    }
    if (rawPos < slot.loopEndSec) {
      return rawPos;
    }
    const loopLen = Math.max(0.01, slot.loopEndSec - slot.loopStartSec);
    return slot.loopStartSec + ((rawPos - slot.loopStartSec) % loopLen);
  }

  private capturePausedPosition(slot: PlayingSlot): void {
    const ctx = this.mixer.context;
    const offsetSec = ctx ? this.computePlaybackOffset(slot, ctx.currentTime) : slot.offsetSec;
    this.pausedSlot = {
      scene: slot.scene,
      track: slot.track,
      buffer: slot.buffer,
      offsetSec,
    };
  }

  private suspendPlayback(): void {
    this.cancelInFlight();
    this.cleanupOutgoing();
    if (!this.current) return;
    const slot = this.current;
    this.capturePausedPosition(slot);
    const ctx = this.mixer.context;
    if (ctx) {
      const now = ctx.currentTime;
      slot.gain.gain.cancelScheduledValues(now);
      slot.gain.gain.setValueAtTime(slot.gain.gain.value, now);
      slot.gain.gain.linearRampToValueAtTime(0, now + PAUSE_FADE_SEC);
    }
    this.stopSlot(slot);
    this.current = null;
  }

  private resumePlayback(): void {
    if (this.disposed || this.suspended || !this.desiredScene || !this.canOutputMusic()) return;
    if (this.pausedSlot && this.pausedSlot.scene === this.desiredScene) {
      const saved = this.pausedSlot;
      this.pausedSlot = null;
      this.startBuffer(saved.scene, saved.track, saved.buffer, saved.offsetSec, PAUSE_FADE_SEC);
      return;
    }
    this.pausedSlot = null;
    void this.ensureDesiredPlaying();
  }

  private applyAttenuation(): void {
    const ctx = this.mixer.context;
    if (!ctx || !this.current) return;
    const target = this.current.trimGain * (this.attenuated ? DEAD_ATTENUATION : 1);
    const now = ctx.currentTime;
    this.current.gain.gain.cancelScheduledValues(now);
    this.current.gain.gain.setValueAtTime(this.current.gain.gain.value, now);
    this.current.gain.gain.linearRampToValueAtTime(target, now + 0.16);
  }

  private cancelInFlight(): void {
    if (this.activeAbort) {
      try {
        this.activeAbort.abort();
      } catch {
        // ignore abort error
      }
      this.activeAbort = null;
    }
    this.activeRequestId = null;
    this.loadingScene = null;
  }

  private async ensureDesiredPlaying(): Promise<void> {
    if (this.disposed || this.suspended || !this.desiredScene || !this.canOutputMusic()) return;
    const targetScene = this.desiredScene;
    if (this.current?.scene === targetScene) {
      // Returning to the currently playing scene MUST cancel any stale in-flight transition (A -> B -> A -> B)!
      this.cancelInFlight();
      return;
    }
    if (this.activeRequestId !== null && this.loadingScene === targetScene) return;

    const track = this.tracksById.get(targetScene);
    if (!track) return;

    // Claim request slot BEFORE ensureContext() because lazy context creation synchronously notifies listeners.
    this.cancelInFlight();
    const reqId = ++this.requestSeq;
    this.activeRequestId = reqId;
    this.loadingScene = targetScene;

    const ctx = this.mixer.ensureContext(true);
    if (!ctx) {
      if (this.activeRequestId === reqId) {
        this.activeRequestId = null;
        this.loadingScene = null;
      }
      return;
    }

    // Resume from paused buffer if it already matches the target scene
    if (this.pausedSlot && this.pausedSlot.scene === targetScene) {
      const saved = this.pausedSlot;
      this.pausedSlot = null;
      if (this.activeRequestId === reqId) {
        this.activeRequestId = null;
        this.loadingScene = null;
      }
      this.startBuffer(saved.scene, saved.track, saved.buffer, saved.offsetSec, PAUSE_FADE_SEC);
      return;
    }

    const abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this.activeAbort = abort;

    try {
      const url = bgmTrackUrl(track);
      const bytes = await this.loader.fetchArrayBuffer(url, abort?.signal);
      if (this.isStaleRequest(reqId, targetScene)) return;

      const activeCtx = this.mixer.context;
      if (!activeCtx || this.mixer.isDisposed) return;

      const decoded = await activeCtx.decodeAudioData(bytes.slice(0));
      if (this.isStaleRequest(reqId, targetScene)) return;

      this.lastError = null;
      this.startBuffer(targetScene, track, decoded, 0, this.current ? this.crossfadeSec : 0.18);
    } catch (err) {
      if (this.activeRequestId === reqId && !abort?.signal.aborted) {
        this.lastError = err instanceof Error ? err.message : String(err);
      }
    } finally {
      // ONLY the owning request clears its own in-flight state, preventing wedged slots on stale returns
      if (this.activeRequestId === reqId) {
        this.activeRequestId = null;
        this.loadingScene = null;
        this.activeAbort = null;
      }
    }
  }

  private isStaleRequest(reqId: number, targetScene: BgmSceneId): boolean {
    return (
      this.disposed ||
      this.suspended ||
      !this.canOutputMusic() ||
      this.activeRequestId !== reqId ||
      this.desiredScene !== targetScene
    );
  }

  private startBuffer(
    scene: BgmSceneId,
    track: BgmTrackEntry,
    buffer: AudioBuffer,
    offsetSec: number,
    fadeSec: number
  ): void {
    const ctx = this.mixer.context;
    const buses = this.mixer.getBusInputs();
    if (!ctx || !buses || this.disposed || this.suspended || !this.canOutputMusic()) return;

    this.cleanupOutgoing();

    const { loopStartSec, loopEndSec, canLoop } = resolveBgmLoopSeconds(track, buffer.duration);
    const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, buffer.duration - 0.02)));
    const trimGain = dbToLinearGain(track.trimDb);
    const targetGain = trimGain * (this.attenuated ? DEAD_ATTENUATION : 1);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = canLoop;
    if (canLoop) {
      source.loopStart = loopStartSec;
      source.loopEnd = loopEndSec;
    }

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const rampSec = Math.max(0.01, fadeSec);

    if (this.current) {
      // Equal-power crossfade: fade out old while fading in new
      const prev = this.current;
      this.outgoing = prev;
      this.scheduleEqualPowerFade(prev.gain, now, prev.gain.gain.value, 0, rampSec);
      this.scheduleEqualPowerFade(gain, now, 0, targetGain, rampSec);
      this.outgoingTimer = setTimeout(() => {
        this.cleanupOutgoing();
      }, Math.ceil(rampSec * 1000) + 40);
    } else {
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(targetGain, now + rampSec);
    }

    source.connect(gain);
    gain.connect(buses.musicIn);
    source.start(now, safeOffset);

    this.current = {
      scene,
      track,
      buffer,
      source,
      gain,
      startedAtCtxSec: now,
      offsetSec: safeOffset,
      loopStartSec,
      loopEndSec,
      canLoop,
      trimGain,
    };
  }

  private scheduleEqualPowerFade(
    gainNode: GainNode,
    startSec: number,
    from: number,
    to: number,
    durationSec: number
  ): void {
    const param = gainNode.gain;
    param.cancelScheduledValues(startSec);
    param.setValueAtTime(from, startSec);
    const steps = 8;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const val =
        to >= from
          ? from + (to - from) * Math.sin(u * Math.PI * 0.5)
          : to + (from - to) * Math.cos(u * Math.PI * 0.5);
      param.linearRampToValueAtTime(val, startSec + durationSec * u);
    }
  }

  private stopSlot(slot: PlayingSlot): void {
    try {
      slot.source.stop();
    } catch {
      // already stopped
    }
    try {
      slot.source.disconnect();
    } catch {
      // already disconnected
    }
    try {
      slot.gain.disconnect();
    } catch {
      // already disconnected
    }
    // Release AudioBuffer reference immediately to keep steady-state RAM minimal
    try {
      slot.source.buffer = null;
    } catch {
      // ignore read-only mock
    }
  }

  private cleanupOutgoing(): void {
    if (this.outgoingTimer !== null) {
      clearTimeout(this.outgoingTimer);
      this.outgoingTimer = null;
    }
    if (this.outgoing) {
      this.stopSlot(this.outgoing);
      this.outgoing = null;
    }
  }

  public getDiagnostics(): {
    activeScene: BgmSceneId | null;
    desiredScene: BgmSceneId | null;
    suspended: boolean;
    attenuated: boolean;
    disposed: boolean;
    activeSourceCount: number;
    loadedBufferCount: number;
    availableTrackIds: BgmSceneId[];
  } {
    const activeSourceCount = (this.current ? 1 : 0) + (this.outgoing ? 1 : 0);
    const loadedBufferCount = activeSourceCount + (this.pausedSlot ? 1 : 0);
    return {
      activeScene: this.current?.scene ?? null,
      desiredScene: this.desiredScene,
      suspended: this.suspended,
      attenuated: this.attenuated,
      disposed: this.disposed,
      activeSourceCount,
      loadedBufferCount,
      availableTrackIds: [...this.tracksById.keys()],
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelInFlight();
    this.cleanupOutgoing();
    if (this.current) {
      this.stopSlot(this.current);
      this.current = null;
    }
    this.pausedSlot = null;
    this.unsubscribeMixer();
  }
}
