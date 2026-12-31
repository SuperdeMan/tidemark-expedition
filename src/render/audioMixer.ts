import { DEFAULT_PLAY_OPTIONS, type PlayOptions } from '@core/persistence';

export interface AudioBusLevels {
  effects: number;
  alerts: number;
  music: number;
  mute: boolean;
}

export interface AudioMixerDiagnostics {
  hasContext: boolean;
  contextState: string;
  deviceUnavailable: boolean;
  disposed: boolean;
  muted: boolean;
  levels: { effects: number; alerts: number; music: number };
  voiceGroupCount: number;
  activeVoiceGroups: number;
  listenerCount: number;
  foregroundGroupId: string | null;
  hasReverb: boolean;
  hasLimiter: boolean;
}

interface ActiveTrackableSource {
  stop?: (when?: number) => void;
  disconnect?: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onended?: ((this: any, ev: any) => unknown) | null;
}

/**
 * Isolated per-viewport voice group backed by a SharedAudioMixer.
 * Disposing a voice group stops and disconnects ONLY its own nodes and NEVER closes the shared AudioContext.
 */
export class AudioVoiceGroup {
  public readonly id: string;
  private disposed = false;
  private active = true;
  private effectsOut: GainNode | null = null;
  private reverbOut: GainNode | null = null;
  private alertsOut: GainNode | null = null;
  private readonly sources = new Set<ActiveTrackableSource>();

  constructor(
    private readonly mixer: SharedAudioMixer,
    id: string
  ) {
    this.id = id;
  }

  public get isDisposed(): boolean {
    return this.disposed;
  }

  public get isActive(): boolean {
    return this.active && !this.disposed;
  }

  public get activeSourceCount(): number {
    return this.sources.size;
  }

  public ensureNodes(ctx: AudioContext): {
    effectsOut: GainNode;
    reverbOut: GainNode | null;
    alertsOut: GainNode;
  } | null {
    if (this.disposed) return null;
    if (!this.effectsOut || !this.alertsOut) {
      const buses = this.mixer.getBusInputs();
      if (!buses) return null;
      this.effectsOut = ctx.createGain();
      this.effectsOut.gain.value = this.active ? 1 : 0;
      this.effectsOut.connect(buses.effectsIn);

      if (buses.reverbIn) {
        this.reverbOut = ctx.createGain();
        this.reverbOut.gain.value = this.active ? 1 : 0;
        this.reverbOut.connect(buses.reverbIn);
      }

      this.alertsOut = ctx.createGain();
      this.alertsOut.gain.value = this.active ? 1 : 0;
      this.alertsOut.connect(buses.alertsIn);
    }
    return {
      effectsOut: this.effectsOut,
      reverbOut: this.reverbOut,
      alertsOut: this.alertsOut,
    };
  }

  public trackSource<T extends ActiveTrackableSource>(source: T): T {
    if (this.disposed) return source;
    this.sources.add(source);
    const prevEnded = source.onended;
    source.onended = (ev: unknown) => {
      this.sources.delete(source);
      try {
        source.disconnect?.();
      } catch {
        // ignore already disconnected node
      }
      prevEnded?.call(source, ev);
    };
    return source;
  }

  public setActive(active: boolean): void {
    if (this.disposed) return;
    this.active = active;
    const target = active ? 1 : 0;
    if (this.effectsOut) this.effectsOut.gain.value = target;
    if (this.reverbOut) this.reverbOut.gain.value = target;
    if (this.alertsOut) this.alertsOut.gain.value = target;
    if (!active) {
      this.stopTrackedSources();
    }
  }

  public stopTrackedSources(): void {
    for (const src of [...this.sources]) {
      this.sources.delete(src);
      src.onended = null;
      try {
        src.stop?.();
      } catch {
        // already stopped
      }
      try {
        src.disconnect?.();
      } catch {
        // already disconnected
      }
    }
  }

  public disconnectNodes(): void {
    this.stopTrackedSources();
    for (const node of [this.effectsOut, this.reverbOut, this.alertsOut]) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // ignore disconnect error
      }
    }
    this.effectsOut = null;
    this.reverbOut = null;
    this.alertsOut = null;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.disconnectNodes();
    this.mixer.releaseVoiceGroup(this);
  }
}

export interface SharedAudioMixerOptions {
  /** Optional custom AudioContext factory (primarily for tests / offline rendering). */
  createContext?: () => AudioContext;
  /** Optional monotonic clock in ms for bounded device-recovery backoff (defaults to performance.now). */
  nowMs?: () => number;
}

/**
 * Application-scoped 3-bus audio mixer (`effects`, `alerts`, `music`).
 * Sole owner of the shared WebAudio AudioContext lifecycle, alert ducking, effects reverb send,
 * bus safety limiter, and foreground voice-group ownership.
 */
export class SharedAudioMixer {
  private ctx: AudioContext | null = null;
  private effectsUserGain: GainNode | null = null;
  private alertsUserGain: GainNode | null = null;
  private musicUserGain: GainNode | null = null;
  private effectsDuckGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private masterMuteGain: GainNode | null = null;
  private reverbSendGain: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbReturnGain: GainNode | null = null;
  private busLimiter: DynamicsCompressorNode | null = null;

  private effectsLevel = DEFAULT_PLAY_OPTIONS.effects / 100;
  private alertLevel = DEFAULT_PLAY_OPTIONS.alerts / 100;
  private musicLevel = DEFAULT_PLAY_OPTIONS.music / 100;
  private muted = DEFAULT_PLAY_OPTIONS.mute;

  private disposed = false;
  private deviceUnavailable = false;
  private deviceFailureCount = 0;
  private lastDeviceFailureMs = -Infinity;
  private duckReleaseUntilSec = 0;
  private groupSeq = 0;
  private readonly voiceGroups = new Map<string, AudioVoiceGroup>();
  private foregroundStack: string[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly customCreateContext?: () => AudioContext;
  private readonly clockMs: () => number;

  constructor(options?: SharedAudioMixerOptions) {
    this.customCreateContext = options?.createContext;
    this.clockMs =
      options?.nowMs ??
      (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  public get isDisposed(): boolean {
    return this.disposed;
  }

  public get isDeviceUnavailable(): boolean {
    return this.deviceUnavailable;
  }

  public get isMuted(): boolean {
    return this.muted;
  }

  public get effectsGain(): number {
    return this.effectsLevel;
  }

  public get alertsGain(): number {
    return this.alertLevel;
  }

  public get musicGain(): number {
    return this.musicLevel;
  }

  public get context(): AudioContext | null {
    return this.ctx;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public hasAnyAudibleBus(): boolean {
    return !this.muted && (this.effectsLevel > 0 || this.alertLevel > 0 || this.musicLevel > 0);
  }

  public applyOptions(options: Pick<PlayOptions, 'effects' | 'alerts' | 'music' | 'mute'>): void {
    this.effectsLevel = Math.max(0, Math.min(1, options.effects / 100));
    this.alertLevel = Math.max(0, Math.min(1, options.alerts / 100));
    this.musicLevel = Math.max(0, Math.min(1, options.music / 100));
    this.muted = Boolean(options.mute);
    this.syncGains();
    if (this.deviceUnavailable && this.hasAnyAudibleBus()) {
      this.retryDeviceIfUnavailable('options');
    }
    this.notify();
  }

  public setVolume(effectsPct: number, alertsPct: number, musicPct?: number): void {
    this.effectsLevel = Math.max(0, Math.min(1, effectsPct / 100));
    this.alertLevel = Math.max(0, Math.min(1, alertsPct / 100));
    if (musicPct !== undefined) {
      this.musicLevel = Math.max(0, Math.min(1, musicPct / 100));
    }
    this.syncGains();
    this.notify();
  }

  public setMuted(mute: boolean): void {
    this.muted = Boolean(mute);
    this.syncGains();
    this.notify();
  }

  /** Reset a previous device error so a subsequent scene switch or user gesture can retry cleanly. */
  public resetDeviceAvailability(): void {
    if (!this.disposed) {
      this.deviceUnavailable = false;
      this.deviceFailureCount = 0;
      this.lastDeviceFailureMs = -Infinity;
    }
  }

  /**
   * Bounded recovery retry after an initial audio device refusal (P2 · 02).
   * Strictly gated to explicit user gestures, option applies, or scene transitions (NEVER per-frame).
   */
  public retryDeviceIfUnavailable(reason: 'gesture' | 'scene_change' | 'options'): boolean {
    if (this.disposed || !this.deviceUnavailable || !this.hasAnyAudibleBus()) return false;
    // Cap automatic retries to avoid constructor spam when hardware is genuinely absent
    const MAX_BOUNDED_RETRIES = 4;
    if (this.deviceFailureCount >= MAX_BOUNDED_RETRIES && reason === 'gesture') {
      return false;
    }
    const now = this.clockMs();
    const minCooldownMs =
      reason === 'gesture'
        ? Math.min(2000, 350 * Math.pow(2, Math.max(0, this.deviceFailureCount - 1)))
        : 120;
    if (now - this.lastDeviceFailureMs < minCooldownMs) {
      return false;
    }
    this.deviceUnavailable = false;
    const ctx = this.ensureContext(true);
    if (!ctx) return false;
    this.notify();
    return true;
  }

  public getBusInputs(): {
    effectsIn: GainNode;
    reverbIn: GainNode | null;
    alertsIn: GainNode;
    musicIn: GainNode;
    masterMute: GainNode;
  } | null {
    if (!this.effectsUserGain || !this.alertsUserGain || !this.musicUserGain || !this.masterMuteGain) {
      return null;
    }
    return {
      effectsIn: this.effectsUserGain,
      reverbIn: this.reverbSendGain,
      alertsIn: this.alertsUserGain,
      musicIn: this.musicUserGain,
      masterMute: this.masterMuteGain,
    };
  }

  /** Lazily open/resume AudioContext ONLY when audible and not muted. */
  public ensureContext(requireAudible = true): AudioContext | null {
    if (this.disposed || this.deviceUnavailable) return null;
    if (requireAudible && !this.hasAnyAudibleBus()) return null;
    if (!this.ctx) {
      let ctx: AudioContext | null = null;
      if (this.customCreateContext) {
        try {
          ctx = this.customCreateContext();
        } catch {
          this.deviceUnavailable = true;
          this.deviceFailureCount += 1;
          this.lastDeviceFailureMs = this.clockMs();
          this.notify();
          return null;
        }
      } else {
        if (typeof window === 'undefined') return null;
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return null;
        try {
          ctx = new AudioCtor();
        } catch {
          this.deviceUnavailable = true;
          this.deviceFailureCount += 1;
          this.lastDeviceFailureMs = this.clockMs();
          this.notify();
          return null;
        }
      }
      if (!ctx) return null;
      this.deviceUnavailable = false;
      this.deviceFailureCount = 0;
      this.lastDeviceFailureMs = -Infinity;
      this.ctx = ctx;

      // Preserve gain indices 0 = effects, 1 = alerts, 2 = effectsDuck for clean telemetry & compatibility
      this.effectsUserGain = ctx.createGain();
      this.alertsUserGain = ctx.createGain();
      this.effectsDuckGain = ctx.createGain();
      this.musicUserGain = ctx.createGain();
      this.musicDuckGain = ctx.createGain();
      this.masterMuteGain = ctx.createGain();

      // Master safety limiter (when supported by browser AudioContext)
      let masterDest: AudioNode = ctx.destination;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        try {
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -2;
          comp.knee.value = 4;
          comp.ratio.value = 12;
          comp.attack.value = 0.002;
          comp.release.value = 0.08;
          comp.connect(ctx.destination);
          this.busLimiter = comp;
          masterDest = comp;
        } catch {
          this.busLimiter = null;
          masterDest = ctx.destination;
        }
      }

      this.masterMuteGain.connect(masterDest);

      // Effects bus: effectsUserGain -> effectsDuckGain -> masterMuteGain
      this.effectsUserGain.connect(this.effectsDuckGain);
      this.effectsDuckGain.connect(this.masterMuteGain);

      // Optional short convolution reverb strictly on effects send, returning BEFORE ducking & master mute
      if (typeof ctx.createConvolver === 'function' && typeof ctx.createBuffer === 'function') {
        try {
          const send = ctx.createGain();
          const conv = ctx.createConvolver();
          const ret = ctx.createGain();
          conv.buffer = createDeterministicRoomIR(ctx, 0.36);
          send.gain.value = 1;
          ret.gain.value = 0.22;
          send.connect(conv);
          conv.connect(ret);
          ret.connect(this.effectsDuckGain);
          this.reverbSendGain = send;
          this.reverbConvolver = conv;
          this.reverbReturnGain = ret;
        } catch {
          this.reverbSendGain = null;
          this.reverbConvolver = null;
          this.reverbReturnGain = null;
        }
      }

      // Alerts bus: independent dry path -> masterMuteGain (never ducked, never reverbed)
      this.alertsUserGain.connect(this.masterMuteGain);

      // Music bus: musicUserGain -> musicDuckGain -> masterMuteGain
      this.musicUserGain.connect(this.musicDuckGain);
      this.musicDuckGain.connect(this.masterMuteGain);

      this.syncGains();
      this.notify();
    }

    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(allowDeviceRetry = false): boolean {
    if (allowDeviceRetry && this.deviceUnavailable) {
      return this.retryDeviceIfUnavailable('gesture');
    }
    const ctx = this.ensureContext(true);
    if (!ctx) return false;
    this.notify();
    return true;
  }

  private syncGains(): void {
    if (this.effectsUserGain) {
      this.effectsUserGain.gain.value = this.muted ? 0 : this.effectsLevel;
    }
    if (this.alertsUserGain) {
      this.alertsUserGain.gain.value = this.muted ? 0 : this.alertLevel;
    }
    if (this.musicUserGain) {
      this.musicUserGain.gain.value = this.muted ? 0 : this.musicLevel;
    }
    if (this.masterMuteGain) {
      this.masterMuteGain.gain.value = this.muted ? 0 : 1;
    }
    if (this.reverbSendGain) {
      this.reverbSendGain.gain.value = this.muted ? 0 : this.effectsLevel;
    }
    if (this.ctx && (this.muted || this.alertLevel <= 0)) {
      const now = this.ctx.currentTime;
      this.duckReleaseUntilSec = 0;
      if (this.effectsDuckGain) {
        this.effectsDuckGain.gain.cancelScheduledValues(now);
        this.effectsDuckGain.gain.value = 1;
      }
      if (this.musicDuckGain) {
        this.musicDuckGain.gain.cancelScheduledValues(now);
        this.musicDuckGain.gain.value = 1;
      }
    }
  }

  /**
   * Smoothly duck effects and music during active Boss alerts without affecting the dry alerts track.
   * Adjacent overlapping alerts extend the hold window instead of releasing and re-ducking.
   */
  public duckForAlert(alertTailEndOffsetSec: number): void {
    if (this.disposed || this.muted || this.alertLevel <= 0) return;
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    const targetHoldEnd = now + Math.max(0.18, alertTailEndOffsetSec);
    this.duckReleaseUntilSec = Math.max(this.duckReleaseUntilSec, targetHoldEnd);
    const holdUntil = this.duckReleaseUntilSec;
    const attackEnd = now + 0.015;
    const releaseEnd = holdUntil + 0.18;

    if (this.effectsDuckGain && this.effectsLevel > 0) {
      const lowFx = Math.max(0.45, 1 - this.alertLevel * 0.48);
      const param = this.effectsDuckGain.gain;
      const cur = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(cur, now);
      param.linearRampToValueAtTime(lowFx, attackEnd);
      param.setValueAtTime(lowFx, holdUntil);
      param.linearRampToValueAtTime(1, releaseEnd);
    }
    if (this.musicDuckGain && this.musicLevel > 0) {
      const lowMusic = Math.max(0.35, 1 - this.alertLevel * 0.56);
      const param = this.musicDuckGain.gain;
      const cur = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(cur, now);
      param.linearRampToValueAtTime(lowMusic, attackEnd);
      param.setValueAtTime(lowMusic, holdUntil);
      param.linearRampToValueAtTime(1, releaseEnd);
    }
  }

  public acquireVoiceGroup(label = 'viewport', exclusiveForeground = false): AudioVoiceGroup {
    const id = `${label}_${++this.groupSeq}`;
    const group = new AudioVoiceGroup(this, id);
    this.voiceGroups.set(id, group);
    if (exclusiveForeground) {
      this.claimForeground(id);
    } else if (this.foregroundStack.length > 0) {
      group.setActive(false);
    }
    return group;
  }

  public claimForeground(groupId: string): void {
    if (!this.voiceGroups.has(groupId)) return;
    this.foregroundStack = this.foregroundStack.filter((id) => id !== groupId && this.voiceGroups.has(id));
    this.foregroundStack.push(groupId);
    this.syncForegroundOwnership();
  }

  public releaseForeground(groupId: string): void {
    this.foregroundStack = this.foregroundStack.filter((id) => id !== groupId && this.voiceGroups.has(id));
    this.syncForegroundOwnership();
  }

  public releaseVoiceGroup(group: AudioVoiceGroup): void {
    this.voiceGroups.delete(group.id);
    this.foregroundStack = this.foregroundStack.filter((id) => id !== group.id);
    this.syncForegroundOwnership();
  }

  private syncForegroundOwnership(): void {
    const fg = this.foregroundStack.length > 0 ? this.foregroundStack[this.foregroundStack.length - 1] : null;
    for (const [id, group] of this.voiceGroups) {
      if (group.isDisposed) continue;
      group.setActive(fg === null || fg === id);
    }
  }

  public getDiagnostics(): AudioMixerDiagnostics {
    return {
      hasContext: Boolean(this.ctx),
      contextState: this.ctx?.state ?? 'uninitialized',
      deviceUnavailable: this.deviceUnavailable,
      disposed: this.disposed,
      muted: this.muted,
      levels: {
        effects: Math.round(this.effectsLevel * 100),
        alerts: Math.round(this.alertLevel * 100),
        music: Math.round(this.musicLevel * 100),
      },
      voiceGroupCount: this.voiceGroups.size,
      activeVoiceGroups: this.voiceGroups.size,
      listenerCount: this.listeners.size,
      foregroundGroupId: this.foregroundStack.at(-1) ?? null,
      hasReverb: Boolean(this.reverbConvolver),
      hasLimiter: Boolean(this.busLimiter),
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const group of [...this.voiceGroups.values()]) {
      group.disconnectNodes();
    }
    this.voiceGroups.clear();
    this.foregroundStack = [];
    this.listeners.clear();

    for (const node of [
      this.effectsUserGain,
      this.alertsUserGain,
      this.musicUserGain,
      this.effectsDuckGain,
      this.musicDuckGain,
      this.reverbSendGain,
      this.reverbConvolver,
      this.reverbReturnGain,
      this.masterMuteGain,
      this.busLimiter,
    ]) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // ignore disconnect errors during teardown
      }
    }
    this.effectsUserGain = null;
    this.alertsUserGain = null;
    this.musicUserGain = null;
    this.effectsDuckGain = null;
    this.musicDuckGain = null;
    this.reverbSendGain = null;
    this.reverbConvolver = null;
    this.reverbReturnGain = null;
    this.masterMuteGain = null;
    this.busLimiter = null;

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      if (ctx.state !== 'closed' && typeof ctx.close === 'function') {
        void ctx.close().catch(() => {});
      }
    }
  }
}

/** Deterministic local room impulse response for subtle combat space (never uses game PRNG). */
function createDeterministicRoomIR(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate || 48000;
  const length = Math.max(64, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  let seed = 0x51a7c3d1;
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const white = seed / 0x80000000 - 1;
      const env = Math.exp((-5.2 * i) / length);
      // Warm 1-pole lowpass so reverb tail never muddies high frequencies
      lp = lp * 0.72 + white * 0.28;
      data[i] = lp * env * (i < 96 ? i / 96 : 1) * 0.65;
    }
  }
  return buffer;
}
