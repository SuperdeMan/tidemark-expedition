import { FIXED_FPS } from './physics';
import type { StatusType } from './types';

export type ToughnessPhase = 'active' | 'groggy' | 'refill_lock';

export interface ToughnessState {
  current: number;
  max: number;
  phase: ToughnessPhase;
  phaseRemainingTicks: number;
  groggyDurationTicks: number;
  refillLockTicks: number;
  berserkValue: number;
  berserkThreshold: number;
  breakCount: number;
}

export interface ToughnessChipInput {
  basePoiseDamage: number;
  weaponPoiseFactor: number;
  isGrabCannon: boolean;
  isCounter: boolean;
  weaknessStatusBonus?: number;
}

export function createToughnessState(
  max: number,
  groggyDurationSec: number,
  refillLockSec: number,
  berserkThreshold: number
): ToughnessState {
  return {
    current: max,
    max,
    phase: 'active',
    phaseRemainingTicks: 0,
    groggyDurationTicks: Math.round(groggyDurationSec * FIXED_FPS),
    refillLockTicks: Math.round(refillLockSec * FIXED_FPS),
    berserkValue: 0,
    berserkThreshold,
    breakCount: 0,
  };
}

/**
 * Exact Toughness Chip Formula (FINAL-DESIGN.md §1.5):
 * ΔToughness = (SkillBasePoise * WeaponPoise * GrabCannon(1.8x) * Counter(1.3x)) + WeaknessStatusBonus
 */
export function computeToughnessChip(input: ToughnessChipInput): number {
  const grabMult = input.isGrabCannon ? 1.8 : 1.0;
  const counterMult = input.isCounter ? 1.3 : 1.0;
  const core = input.basePoiseDamage * input.weaponPoiseFactor * grabMult * counterMult;
  return Math.round(core + (input.weaknessStatusBonus ?? 0));
}

export interface ToughnessApplyOutcome {
  chipped: number;
  triggeredBreak: boolean;
  triggeredBerserkPush: boolean;
}

/**
 * Apply toughness chip and accumulate Berserk meter.
 * During 'groggy' or 'refill_lock', toughness CANNOT be chipped (prevents infinite stun-lock).
 */
export function applyToughnessDamage(
  state: ToughnessState,
  chipInput: ToughnessChipInput,
  hardControlBonusSeconds = 0
): ToughnessApplyOutcome {
  let triggeredBerserkPush = false;
  if (state.phase === 'active') {
    state.berserkValue += 1.2 + hardControlBonusSeconds * 18;
    if (state.berserkValue >= state.berserkThreshold) {
      state.berserkValue = 0;
      triggeredBerserkPush = true;
    }
  }

  if (state.phase !== 'active') {
    return { chipped: 0, triggeredBreak: false, triggeredBerserkPush: false };
  }

  const chipped = computeToughnessChip(chipInput);
  if (chipped <= 0) {
    return { chipped: 0, triggeredBreak: false, triggeredBerserkPush };
  }

  state.current = Math.max(0, state.current - chipped);
  if (state.current <= 0) {
    state.phase = 'groggy';
    state.phaseRemainingTicks = state.groggyDurationTicks;
    state.berserkValue = 0;
    state.breakCount += 1;
    return { chipped, triggeredBreak: true, triggeredBerserkPush: false };
  }

  return { chipped, triggeredBreak: false, triggeredBerserkPush };
}

/** Advance toughness timer by 1 tick: groggy (3.5s) -> refill_lock (2.0s) -> active. */
export function tickToughnessState(state: ToughnessState): void {
  if (state.phase === 'active') {
    state.berserkValue = Math.max(0, state.berserkValue - 0.08);
    return;
  }

  state.phaseRemainingTicks -= 1;
  if (state.phaseRemainingTicks <= 0) {
    if (state.phase === 'groggy') {
      state.phase = 'refill_lock';
      state.current = state.max;
      state.phaseRemainingTicks = state.refillLockTicks;
    } else if (state.phase === 'refill_lock') {
      state.phase = 'active';
      state.phaseRemainingTicks = 0;
    }
  }
}

// =============================================================================
// V34 (WS-D D2): Anchored Boss Status Buildup Gauge & Phase-Aware Control Helpers
// =============================================================================

export const ANCHORED_BOSS_BUILDUP_GAIN_V34 = 40;
export const ANCHORED_BOSS_BUILDUP_THRESHOLD_V34 = 100;
export const ANCHORED_BOSS_BUILDUP_DECAY_PERIOD_TICKS_V34 = 60;
export const ANCHORED_BOSS_BUILDUP_DECAY_AMOUNT_V34 = 4;
export const ANCHORED_BOSS_ACTIVE_CC_CAP_TICKS_V34 = 75;
export const ANCHORED_BOSS_GROGGY_CC_CAP_TICKS_V34 = 90;

export interface BossStatusBuildupStateV34 {
  /** Per-status buildup values in (0, 100). Cleared immediately upon hitting 100 or decaying to 0. */
  meters: Partial<Record<StatusType, number>>;
  /** Per-status tick remainder in [0, 59] driving deterministic -4 decay every 60 ticks. */
  decayRemainders: Partial<Record<StatusType, number>>;
}

export function createBossStatusBuildupStateV34(): BossStatusBuildupStateV34 {
  return { meters: {}, decayRemainders: {} };
}

export function clearBossStatusBuildupV34(buildup: BossStatusBuildupStateV34): void {
  for (const k of Object.keys(buildup.meters) as StatusType[]) {
    delete buildup.meters[k];
  }
  for (const k of Object.keys(buildup.decayRemainders) as StatusType[]) {
    delete buildup.decayRemainders[k];
  }
}

/**
 * Advance per-status buildup decay timers by 1 tick: every 60 ticks, each positive meter
 * decays by 4 and cleans up zeroed keys canonically for deterministic state hashing.
 */
export function tickBossStatusBuildupV34(buildup: BossStatusBuildupStateV34): void {
  const keys = Object.keys(buildup.meters) as StatusType[];
  for (const type of keys) {
    const cur = buildup.meters[type] ?? 0;
    if (cur <= 0) {
      delete buildup.meters[type];
      delete buildup.decayRemainders[type];
      continue;
    }
    const nextRem = (buildup.decayRemainders[type] ?? 0) + 1;
    if (nextRem >= ANCHORED_BOSS_BUILDUP_DECAY_PERIOD_TICKS_V34) {
      const decayed = cur - ANCHORED_BOSS_BUILDUP_DECAY_AMOUNT_V34;
      if (decayed <= 0) {
        delete buildup.meters[type];
        delete buildup.decayRemainders[type];
      } else {
        buildup.meters[type] = decayed;
        buildup.decayRemainders[type] = 0;
      }
    } else {
      buildup.decayRemainders[type] = nextRem;
    }
  }
}

/** Pure read-only check: would `chipInput` break toughness into `groggy` on this active tick? */
export function willToughnessBreakWithChip(
  state: Readonly<ToughnessState>,
  chipInput: ToughnessChipInput
): boolean {
  if (state.phase !== 'active') return false;
  const chipped = computeToughnessChip(chipInput);
  return chipped > 0 && state.current - chipped <= 0;
}

export interface BossBuildupAccumulateOutcomeV34 {
  phase: ToughnessPhase;
  accumulated: boolean;
  nextMeter: number;
  triggeredControl: boolean;
  capDurationTicks: number;
  refuseLaunch: boolean;
  blockedByRefillLock: boolean;
  breakSupersededBuildup: boolean;
}

/**
 * V34 (D2): Phase-aware anchored boss hard-CC buildup & control gate.
 * - `refill_lock`: strictly uncontrollable, never accumulates buildup, never extends groggy.
 * - `groggy`: direct hard-CC allowed up to 90t, never extends groggy duration.
 * - `active`: adds `gain` (default 40) to per-type buildup; reaching >= 100 clears that slot
 *   and unlocks a 75t launch-refusing control — UNLESS `breakTakesPriority` is true on this hit,
 *   in which case groggy break wins and only ONE state transition commits.
 */
export function accumulateBossStatusBuildupV34(
  buildup: BossStatusBuildupStateV34 | undefined,
  phase: ToughnessPhase,
  type: StatusType,
  gain = ANCHORED_BOSS_BUILDUP_GAIN_V34,
  breakTakesPriority = false
): BossBuildupAccumulateOutcomeV34 {
  if (phase === 'refill_lock') {
    return {
      phase,
      accumulated: false,
      nextMeter: buildup?.meters[type] ?? 0,
      triggeredControl: false,
      capDurationTicks: 0,
      refuseLaunch: true,
      blockedByRefillLock: true,
      breakSupersededBuildup: false,
    };
  }

  if (phase === 'groggy') {
    return {
      phase,
      accumulated: false,
      nextMeter: buildup?.meters[type] ?? 0,
      triggeredControl: true,
      capDurationTicks: ANCHORED_BOSS_GROGGY_CC_CAP_TICKS_V34,
      refuseLaunch: true,
      blockedByRefillLock: false,
      breakSupersededBuildup: false,
    };
  }

  // phase === 'active'
  if (!buildup) {
    return {
      phase,
      accumulated: false,
      nextMeter: 0,
      triggeredControl: false,
      capDurationTicks: 0,
      refuseLaunch: true,
      blockedByRefillLock: false,
      breakSupersededBuildup: false,
    };
  }

  const prev = buildup.meters[type] ?? 0;
  const next = prev + Math.max(0, gain);

  if (next >= ANCHORED_BOSS_BUILDUP_THRESHOLD_V34) {
    delete buildup.meters[type];
    delete buildup.decayRemainders[type];
    if (breakTakesPriority) {
      return {
        phase,
        accumulated: true,
        nextMeter: 0,
        triggeredControl: false,
        capDurationTicks: 0,
        refuseLaunch: true,
        blockedByRefillLock: false,
        breakSupersededBuildup: true,
      };
    }
    return {
      phase,
      accumulated: true,
      nextMeter: 0,
      triggeredControl: true,
      capDurationTicks: ANCHORED_BOSS_ACTIVE_CC_CAP_TICKS_V34,
      refuseLaunch: true,
      blockedByRefillLock: false,
      breakSupersededBuildup: false,
    };
  }

  if (prev <= 0 && next > 0) {
    buildup.decayRemainders[type] = 0;
  }
  if (next > 0) {
    buildup.meters[type] = next;
  }
  return {
    phase,
    accumulated: next > prev,
    nextMeter: next,
    triggeredControl: false,
    capDurationTicks: 0,
    refuseLaunch: true,
    blockedByRefillLock: false,
    breakSupersededBuildup: false,
  };
}
