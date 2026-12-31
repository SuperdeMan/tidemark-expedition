import type { DungeonRunEngine } from '@core/dungeonRun';
import type { PlayOptions } from '@core/persistence';
import { WORLD_HEIGHT, WORLD_WIDTH } from '@core/physics';
import type { CombatEvent, Facing } from '@core/types';

export const VICTORY_KO_DURATION_MS = 350;
const ABYSS_GUARDIAN_ID = 'boss_hell_steel_king';

export type VictoryPresentationPhase = 'idle' | 'waiting_commit' | 'playing' | 'done';

export interface VictoryBossCandidate {
  runId: string;
  roomCoord: string;
  targetUid: number;
  species: string;
  x: number;
  y: number;
  z: number;
  facing: Facing;
  deathTick: number;
}

export interface VictoryRenderState {
  phase: VictoryPresentationPhase;
  /** True only when the formal run victory is commit-confirmed (drives clear BGM). */
  musicConfirmed: boolean;
  /** True when the settlement modal (normal or special tower/trial) may be displayed. */
  allowSettlementUi: boolean;
  /** True while skip key/button is still held after skipping K.O., preventing accidental gold-card/redeem clicks. */
  inputLocked: boolean;
  /** 0..1 progress during the 350ms K.O. presentation. */
  progress: number;
  /** Subtle camera zoom (1.0 when idle, done, or reduceShake=true). */
  cameraZoom: number;
  /** Subtle camera world-layer X offset (0 when idle, done, or reduceShake=true). */
  cameraOffsetX: number;
  /** Subtle camera world-layer Y offset (0 when idle, done, or reduceShake=true). */
  cameraOffsetY: number;
  /** Display-clock slow-motion factor for post-clear floating numbers/VFX. */
  displaySlowScale: number;
  /** Latest matching boss candidate in the current room. */
  candidate: VictoryBossCandidate | null;
  /** Authoritative commit-confirmed deduplication key for this run. */
  confirmedKey: string | null;
}

/**
 * Run-scoped deduplication and candidate retention keyed by the live DungeonRunEngine instance.
 * WeakMap guarantees:
 * - Zero mutation on core save/replay/hash structures.
 * - Survives DungeonGameViewport remounts within the same live run (never replays K.O.).
 * - Automatically garbage-collected when the run ends.
 */
const CONSUMED_BY_ENGINE = new WeakMap<DungeonRunEngine, Set<string>>();
const CANDIDATE_BY_ENGINE = new WeakMap<DungeonRunEngine, VictoryBossCandidate | null>();
const PLAY_COUNT_BY_ENGINE = new WeakMap<DungeonRunEngine, number>();

function getConsumedSet(engine: DungeonRunEngine): Set<string> {
  let set = CONSUMED_BY_ENGINE.get(engine);
  if (!set) {
    set = new Set<string>();
    CONSUMED_BY_ENGINE.set(engine, set);
  }
  return set;
}

/**
 * Authoritative commit-confirmed victory check.
 * NEVER trusts HP=0, individual death events, `saveProfile().ok`, or `status==='cleared'` alone.
 * Returns a unique `(runId, rewardIdentity)` dedup key ONLY when formal victory is persisted & confirmed.
 */
export function resolveConfirmedVictoryKey(
  engine: DungeonRunEngine,
  isPracticeRun = false
): string | null {
  if (isPracticeRun || engine.isReplayPlayback || engine.isArenaMatch || engine.isArenaPractice) {
    return null;
  }
  if (engine.status !== 'cleared') {
    return null;
  }

  // Normal campaign & Anton Raid: authoritative clearSettlement written inside commit callback
  if (engine.clearSettlement && engine.clearSettlement.runId === engine.runId) {
    return `${engine.runId}:${engine.clearSettlement.rewardId}`;
  }

  // Special modes (3 Towers & True Awakening Trial): commitSpecialVictory writes runId into profile.redeemedRunIds inside commit callback
  const specialCommitted = engine.profile.redeemedRunIds.includes(engine.runId);
  if (!specialCommitted) return null;

  if (engine.isDeathTower && engine.towerFloorCleared) {
    return `${engine.runId}:death_tower_f${engine.towerFloor}`;
  }
  if (engine.isDespairTower && engine.despairClearResult) {
    return `${engine.runId}:despair_tower_f${engine.despairFloor}`;
  }
  if (engine.isIllusionTower && engine.illusionClearResult) {
    return `${engine.runId}:illusion_tower_f${engine.illusionFloor}`;
  }
  if (engine.isTrueAwakeningTrial && engine.trueAwakeningTrialWon) {
    return `${engine.runId}:true_awakening_trial`;
  }

  return null;
}

/** Determine whether a defeated enemy event qualifies as a final boss death candidate in the current room. */
export function isBossCandidateDeath(
  engine: DungeonRunEngine,
  species: string,
  roomCoord: string,
  isPracticeRun = false
): boolean {
  if (isPracticeRun || engine.isReplayPlayback || engine.isArenaMatch || engine.isArenaPractice) {
    return false;
  }
  if (roomCoord !== engine.currentRoomCoord) return false;
  const roomDef = engine.getCurrentRoomDef();
  if (!roomDef || roomDef.type !== 'boss') return false;
  if (species === ABYSS_GUARDIAN_ID && engine.dungeon.bossId !== ABYSS_GUARDIAN_ID) {
    return false;
  }
  if (species === engine.dungeon.bossId) return true;
  const monster = engine.m1Data.monsterById[species];
  return monster?.tier === 'boss';
}

export interface VictoryControllerCallbacks {
  /** Invoked once when confirmed K.O. playback begins (e.g. to dismiss active awakening cut-in). */
  onPlaybackStart?: () => void;
}

/**
 * Commit-confirmed Victory K.O. presentation state machine.
 * Runs exclusively on display clock (350ms), never touches core FIXED_DT, RNG, drops, or close flow.
 */
export class VictoryPresentationController {
  private readonly isPractice: boolean;
  private readonly callbacks: VictoryControllerCallbacks;
  private phase: VictoryPresentationPhase = 'idle';
  private activeKey: string | null = null;
  private elapsedMs = 0;
  private lockedSkipKeys = new Set<string>();
  private skipLockPendingRelease = false;

  constructor(isPractice = false, callbacks: VictoryControllerCallbacks = {}) {
    this.isPractice = isPractice;
    this.callbacks = callbacks;
  }

  public static getPlaybackCount(engine: DungeonRunEngine): number {
    return PLAY_COUNT_BY_ENGINE.get(engine) ?? 0;
  }

  public getPlaybackCount(engine: DungeonRunEngine): number {
    return PLAY_COUNT_BY_ENGINE.get(engine) ?? 0;
  }

  public get currentPhase(): VictoryPresentationPhase {
    return this.phase;
  }

  public get isInputLocked(): boolean {
    return this.skipLockPendingRelease || this.lockedSkipKeys.size > 0;
  }

  public ingestEvents(events: readonly CombatEvent[], engine: DungeonRunEngine): void {
    // Discard stale candidate if player changed rooms
    const existing = CANDIDATE_BY_ENGINE.get(engine) ?? null;
    if (existing && existing.roomCoord !== engine.currentRoomCoord) {
      CANDIDATE_BY_ENGINE.set(engine, null);
      if (this.phase === 'waiting_commit') {
        this.phase = 'idle';
      }
    }

    for (const evt of events) {
      if (evt.type !== 'enemy_defeated' || !evt.defeat) continue;
      if (!isBossCandidateDeath(engine, evt.defeat.species, evt.defeat.room, this.isPractice)) {
        continue;
      }
      const candidate: VictoryBossCandidate = {
        runId: engine.runId,
        roomCoord: evt.defeat.room,
        targetUid: evt.defeat.uid,
        species: evt.defeat.species,
        x: evt.defeat.x,
        y: evt.defeat.y,
        z: evt.defeat.z,
        facing: evt.defeat.facing,
        deathTick: evt.tick,
      };
      CANDIDATE_BY_ENGINE.set(engine, candidate);
      if (this.phase === 'idle') {
        this.phase = 'waiting_commit';
      }
    }
  }

  /**
   * Synchronize authoritative commit confirmation state.
   * Safe to invoke both in the RAF render loop and synchronously from React render (zero 1-frame flash).
   */
  public syncConfirmation(
    engine: DungeonRunEngine,
    options: Pick<PlayOptions, 'cinematics' | 'reduceShake'>
  ): string | null {
    // If save failed or waiting for retry, NEVER enter playback and keep candidate alive for retry
    if (engine.status === 'settlement_persist_failed') {
      if (this.phase === 'playing') {
        this.phase = 'waiting_commit';
      }
      return null;
    }

    const candidate = CANDIDATE_BY_ENGINE.get(engine) ?? null;
    if (candidate && candidate.roomCoord !== engine.currentRoomCoord) {
      CANDIDATE_BY_ENGINE.set(engine, null);
    }

    const confirmedKey = resolveConfirmedVictoryKey(engine, this.isPractice);
    if (!confirmedKey) {
      if (CANDIDATE_BY_ENGINE.get(engine)) {
        if (this.phase === 'idle') this.phase = 'waiting_commit';
      } else if (this.phase !== 'done') {
        this.phase = 'idle';
      }
      return null;
    }

    const consumed = getConsumedSet(engine);
    if (consumed.has(confirmedKey)) {
      if (this.phase !== 'playing') {
        this.phase = 'done';
        this.activeKey = confirmedKey;
      }
      return confirmedKey;
    }

    // Already playing this exact confirmation
    if (this.phase === 'playing' && this.activeKey === confirmedKey) {
      return confirmedKey;
    }

    // Confirmed! Must have a real boss death candidate in this run + cinematics enabled to play K.O.
    const validCandidate = CANDIDATE_BY_ENGINE.get(engine);
    if (!options.cinematics || !validCandidate || validCandidate.runId !== engine.runId) {
      consumed.add(confirmedKey);
      this.activeKey = confirmedKey;
      this.elapsedMs = VICTORY_KO_DURATION_MS;
      this.phase = 'done';
      return confirmedKey;
    }

    // Start the single 350ms K.O. presentation for this (runId, rewardIdentity)
    consumed.add(confirmedKey);
    PLAY_COUNT_BY_ENGINE.set(engine, (PLAY_COUNT_BY_ENGINE.get(engine) ?? 0) + 1);
    this.activeKey = confirmedKey;
    this.elapsedMs = 0;
    this.phase = 'playing';
    this.callbacks.onPlaybackStart?.();
    return confirmedKey;
  }

  public advanceDisplayMs(dtMs: number, pausedOrFrozen: boolean): void {
    if (this.phase !== 'playing' || pausedOrFrozen) return;
    const clamped = Math.max(0, Math.min(50, dtMs));
    this.elapsedMs += clamped;
    if (this.elapsedMs >= VICTORY_KO_DURATION_MS) {
      this.elapsedMs = VICTORY_KO_DURATION_MS;
      this.phase = 'done';
    }
  }

  /**
   * Actively skip the K.O. presentation while locking settlement reward input until the skip key/button is released.
   */
  public requestSkip(triggerKey?: string): boolean {
    if (this.phase !== 'playing') return false;
    this.elapsedMs = VICTORY_KO_DURATION_MS;
    this.phase = 'done';
    if (triggerKey && triggerKey !== 'click') {
      this.lockedSkipKeys.add(triggerKey);
      this.skipLockPendingRelease = true;
    }
    return true;
  }

  public releaseSkipInput(triggerKey?: string): void {
    if (triggerKey) {
      this.lockedSkipKeys.delete(triggerKey);
      if (this.lockedSkipKeys.size === 0) {
        this.skipLockPendingRelease = false;
      }
      return;
    }
    this.lockedSkipKeys.clear();
    this.skipLockPendingRelease = false;
  }

  public getState(
    engine: DungeonRunEngine,
    options: Pick<PlayOptions, 'cinematics' | 'reduceShake'>
  ): VictoryRenderState {
    const confirmedKey = this.syncConfirmation(engine, options);
    const candidate = CANDIDATE_BY_ENGINE.get(engine) ?? null;

    // If user disables cinematics mid-K.O., immediately complete without re-triggering
    if (this.phase === 'playing' && !options.cinematics) {
      this.elapsedMs = VICTORY_KO_DURATION_MS;
      this.phase = 'done';
    }

    const isPlaying = this.phase === 'playing';
    const progress = isPlaying
      ? Math.max(0, Math.min(1, this.elapsedMs / VICTORY_KO_DURATION_MS))
      : this.phase === 'done'
        ? 1
        : 0;

    let cameraZoom = 1;
    let cameraOffsetX = 0;
    let cameraOffsetY = 0;
    if (isPlaying && !options.reduceShake && candidate) {
      // Smooth bell curve: gentle push-in peaking at ~42% then easing cleanly back to 1.0
      const bell = Math.sin(progress * Math.PI);
      cameraZoom = 1 + bell * 0.045;
      const focusX = Math.max(WORLD_WIDTH * 0.25, Math.min(WORLD_WIDTH * 0.75, candidate.x));
      const focusY = Math.max(WORLD_HEIGHT * 0.35, Math.min(WORLD_HEIGHT * 0.72, candidate.y - 40));
      const shiftFactor = cameraZoom - 1;
      cameraOffsetX = -focusX * shiftFactor;
      cameraOffsetY = -focusY * shiftFactor;
    }

    const allowSettlementUi =
      engine.status === 'cleared' &&
      (confirmedKey === null || this.phase === 'done');

    return {
      phase: this.phase,
      musicConfirmed: confirmedKey !== null,
      allowSettlementUi,
      inputLocked: this.isInputLocked,
      progress,
      cameraZoom,
      cameraOffsetX,
      cameraOffsetY,
      displaySlowScale: isPlaying ? 0.38 : 1,
      candidate,
      confirmedKey,
    };
  }
}
