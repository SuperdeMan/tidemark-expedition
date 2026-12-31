import { awakeningForm } from '@core/awakening';
import { FIST_IMPACT } from '@core/giantGauntlet';
import { isDevicePlacement, isHandBeat, isSidearmShot } from '@core/handCombat';
import type { LorienBlade } from '@core/lorienArsenal';
import { TEMPEST_FINISH } from '@core/tempest';
import type { CombatEvent, WeaponSubType } from '@core/types';
import { getWeaponVoiceProfile } from './weaponVoices';

export const NORMAL_HIT_THROTTLE_MS = 28;
/**
 * Emphasis cues (`counter`, `groggy_break`) coalesce within a single tick (`planAudioTick` call)
 * and are NOT suppressed across separate logic ticks, even when a 30Hz display frame executes two
 * 60Hz logic steps back-to-back at 0–1ms wall-clock separation.
 */
export const EMPHASIS_THROTTLE_MS = 0;
export const QUICK_REBOUND_THROTTLE_MS = 20;
export const EFFECTS_PEAK_CEILING = 0.78;
export const EFFECTS_DECAY_TAU_MS = 120;

export interface AudioThrottleState {
  normalHitMs: number;
  counterMs: number;
  groggyBreakMs: number;
  quickReboundMs: number;
  statusShockProcMs: number;
  activeEffectsPeak: number;
  lastBudgetMs: number;
}

export function createAudioThrottleState(): AudioThrottleState {
  return {
    normalHitMs: -1e9,
    counterMs: -1e9,
    groggyBreakMs: -1e9,
    quickReboundMs: -1e9,
    statusShockProcMs: -1e9,
    activeEffectsPeak: 0,
    lastBudgetMs: -1e9,
  };
}

export interface BossCueIntent {
  kind: string;
  delaySec: number;
  track: 'alerts';
}

export type PrimaryAudioIntent =
  | {
      kind: 'awakening_form';
      form: ReturnType<typeof awakeningForm>;
      opening: boolean;
      beatVfxType?: string;
      beatHitIndex?: number;
      beatFinal?: boolean;
      hasBeat: boolean;
      contactVfxType?: string;
      hasContact: boolean;
    }
  | {
      kind: 'awakening_finisher';
      weaponSubType: WeaponSubType;
      awakeningTier: number;
    }
  | {
      kind: 'hand_hit';
      weaponSubType?: WeaponSubType;
      vfxType?: string;
      sidearm: boolean;
      gauntlet: boolean;
    }
  | {
      kind: 'lorien_blade';
      blade: LorienBlade;
      landed: boolean;
      shade: boolean;
    }
  | {
      kind: 'sword_basic';
      weaponSubType: WeaponSubType;
      landed: boolean;
    }
  | {
      kind: 'weapon_hit';
      weaponSubType: WeaponSubType;
      coalescedCount: number;
      contactX?: number;
    }
  | {
      kind: 'hand_cast';
      weaponSubType?: WeaponSubType;
      sidearm: boolean;
    }
  | {
      kind: 'device_placement';
    }
  | {
      kind: 'skill_whoosh';
      isAwakening: boolean;
      weaponSubType?: WeaponSubType;
    };

export interface SpecialAudioIntents {
  thunderLocked: boolean;
  thunderStrike: boolean;
  thunderInterrupted: boolean;
  frostStrike: boolean;
  frostInterrupted: boolean;
  enemyLandedValue: number | null;
  castingReleaseVfx: string | null;
  weaponDischarge: WeaponSubType | null;
  runnerBurst: boolean;
  meteorImpact: boolean;
  terraniteRush: boolean;
  glacierFracture: boolean;
  daychordPulse: boolean;
  tideReturn: boolean;
  /** V34 procedural SFX cues (pure Web Audio synthesis, zero external audio files). */
  statusFreezeApply: boolean;
  statusShatter: boolean;
  statusShockProc: boolean;
  chargeReady: boolean;
  guardBlock: boolean;
  parrySuccess: boolean;
}

export interface AudioTickPlan {
  /** Boss warnings on the independent 'alerts' bus (never dropped or merged away). */
  bossCues: BossCueIntent[];
  alertGainScale: number;
  /** Independent emphasis intents on 'effects' bus (order-independent, never blocked by normal hit throttle). */
  counter: boolean;
  groggyBreak: boolean;
  quickRebound: boolean;
  /** Spatial contact X for panning effects (undefined = centered). */
  contactX?: number;
  /** At most one primary contact/cast bed per tick. */
  primary: PrimaryAudioIntent | null;
  /** Coalesced world/hazard/discharge cues. */
  specials: SpecialAudioIntents;
  /** Peak gain multiplier applied to all 'effects' voices in this tick to prevent clipping. */
  effectsGainScale: number;
  /** Estimated nominal unscaled peak of all scheduled effects voices in this tick. */
  nominalEffectsPeak: number;
  /** Total contact hit events coalesced in this tick (for telemetry/testing). */
  hitEventCount: number;
}

function isSwordBasic(e: CombatEvent): boolean {
  return e.skillId === 'wm_basic_combo' || e.skillId === 'wm_sst';
}

function estimateWeaponHitPeak(subType: WeaponSubType): number {
  return getWeaponVoiceProfile(subType).nominalPeak;
}

function estimatePrimaryPeak(primary: PrimaryAudioIntent | null): number {
  if (!primary) return 0;
  switch (primary.kind) {
    case 'awakening_form': {
      let peak = 0;
      if (primary.opening) peak += 0.16;
      if (primary.hasBeat) peak += 0.16;
      if (primary.hasContact) {
        if (primary.form === 'weapon_master' && primary.contactVfxType === TEMPEST_FINISH) peak += 0.42;
        else if (primary.form === 'mechanic' && primary.contactVfxType === FIST_IMPACT) peak += 0.46;
        else peak += 0.16;
      }
      return peak;
    }
    case 'awakening_finisher':
      return estimateWeaponHitPeak(primary.weaponSubType) + 0.16;
    case 'hand_hit':
      return primary.sidearm ? 0.16 : primary.gauntlet ? 0.30 : 0.16;
    case 'lorien_blade':
      return primary.landed ? 0.48 : 0.19;
    case 'sword_basic':
      if (primary.weaponSubType === 'katana' || primary.weaponSubType === 'zanbato') {
        return primary.landed ? 0.48 : 0.19;
      }
      return 0.16;
    case 'weapon_hit':
      return estimateWeaponHitPeak(primary.weaponSubType);
    case 'hand_cast':
      return primary.sidearm ? 0 : 0.16;
    case 'device_placement':
      return 0.16;
    case 'skill_whoosh':
      return primary.isAwakening ? 0.14 : 0.06;
  }
}

function estimateSpecialsPeak(specials: SpecialAudioIntents): number {
  let peak = 0;
  if (specials.thunderLocked) peak += 0.30;
  if (specials.thunderStrike) peak += 0.30;
  if (specials.thunderInterrupted) peak += 0.16;
  if (specials.frostStrike) peak += 0.16;
  if (specials.frostInterrupted) peak += 0.16;
  if (specials.enemyLandedValue !== null) peak += 0.16;
  if (specials.castingReleaseVfx) peak += 0.16;
  if (specials.weaponDischarge) peak += specials.weaponDischarge === 'hand_cannon' ? 0.21 : 0.14;
  if (specials.runnerBurst) peak += 0.16;
  if (specials.meteorImpact) peak += 0.16;
  if (specials.terraniteRush) peak += 0.16;
  if (specials.glacierFracture) peak += 0.16;
  if (specials.daychordPulse) peak += 0.16;
  if (specials.tideReturn) peak += 0.16;
  if (specials.statusFreezeApply) peak += 0.12;
  if (specials.statusShatter) peak += 0.24;
  if (specials.statusShockProc) peak += 0.10;
  if (specials.chargeReady) peak += 0.14;
  if (specials.guardBlock) peak += 0.16;
  if (specials.parrySuccess) peak += 0.24;
  return peak;
}

/**
 * Pure deterministic per-tick audio planner.
 * Splits alerts (`boss_cue`), emphasis (`counter`, `groggy_break`, `quick_rebound`),
 * primary hit/cast bed, and world/hazard specials so event order NEVER drops or
 * double-triggers cues, and computes a headroom-safe gain budget for dense multi-target bursts.
 */
export function planAudioTick(
  events: readonly CombatEvent[],
  throttle: AudioThrottleState,
  nowMs: number,
  blade?: LorienBlade
): AudioTickPlan {
  const emptySpecials: SpecialAudioIntents = {
    thunderLocked: false,
    thunderStrike: false,
    thunderInterrupted: false,
    frostStrike: false,
    frostInterrupted: false,
    enemyLandedValue: null,
    castingReleaseVfx: null,
    weaponDischarge: null,
    runnerBurst: false,
    meteorImpact: false,
    terraniteRush: false,
    glacierFracture: false,
    daychordPulse: false,
    tideReturn: false,
    statusFreezeApply: false,
    statusShatter: false,
    statusShockProc: false,
    chargeReady: false,
    guardBlock: false,
    parrySuccess: false,
  };

  if (events.length === 0) {
    return {
      bossCues: [],
      alertGainScale: 1,
      counter: false,
      groggyBreak: false,
      quickRebound: false,
      primary: null,
      specials: emptySpecials,
      effectsGainScale: 1,
      nominalEffectsPeak: 0,
      hitEventCount: 0,
    };
  }

  // Handle logical simulation clock resets (e.g. Dojo reset or restarted run) cleanly.
  if (nowMs < throttle.lastBudgetMs) {
    throttle.activeEffectsPeak = 0;
    throttle.lastBudgetMs = -1e9;
  }
  if (nowMs < throttle.normalHitMs) throttle.normalHitMs = -1e9;
  if (nowMs < throttle.counterMs) throttle.counterMs = -1e9;
  if (nowMs < throttle.groggyBreakMs) throttle.groggyBreakMs = -1e9;
  if (nowMs < throttle.quickReboundMs) throttle.quickReboundMs = -1e9;
  if (nowMs < throttle.statusShockProcMs) throttle.statusShockProcMs = -1e9;

  // 1. Collect EVERY boss_cue on the independent alerts track (never early-returns, never throttled).
  const bossCues: BossCueIntent[] = [];
  for (const e of events) {
    if (e.type === 'boss_cue') {
      bossCues.push({
        kind: e.text ?? 'windup',
        delaySec: bossCues.length * 0.025,
        track: 'alerts',
      });
    }
  }
  const alertGainScale =
    bossCues.length > 2 ? Math.min(1, 1.35 / Math.sqrt(bossCues.length)) : 1;

  // 2. Collect coalesced world / hazard / discharge specials (at most 1 per cue type per tick).
  const specials: SpecialAudioIntents = { ...emptySpecials };
  let hasCounterEvent = false;
  let counterWithContact: CombatEvent | null = null;
  let hasGroggyEvent = false;
  let hasQuickReboundEvent = false;
  let hitEventCount = 0;
  let firstHitEvent: CombatEvent | null = null;
  let firstCastEvent: CombatEvent | null = null;

  let awkBeat: CombatEvent | null = null;
  let awkContact: CombatEvent | null = null;
  let awkOpening: CombatEvent | null = null;
  let finishingContact: CombatEvent | null = null;
  let handHit: CombatEvent | null = null;
  let handCast: CombatEvent | null = null;
  let hasDevicePlacement = false;
  let lorienLanded: CombatEvent | null = null;
  let lorienCast: CombatEvent | null = null;
  let swordContact: CombatEvent | null = null;
  let swordCast: CombatEvent | null = null;

  for (const e of events) {
    switch (e.type) {
      case 'thunder_locked':
        specials.thunderLocked = true;
        break;
      case 'thunder_strike':
        specials.thunderStrike = true;
        break;
      case 'thunder_interrupted':
        specials.thunderInterrupted = true;
        break;
      case 'frost_strike':
        specials.frostStrike = true;
        break;
      case 'frost_interrupted':
        specials.frostInterrupted = true;
        break;
      case 'enemy_landed':
        if (specials.enemyLandedValue === null) specials.enemyLandedValue = e.value ?? 0;
        break;
      case 'casting_release':
        if (specials.castingReleaseVfx === null && e.vfxType) specials.castingReleaseVfx = e.vfxType;
        break;
      case 'weapon_discharge':
        if (specials.weaponDischarge === null && e.weaponSubType) {
          specials.weaponDischarge = e.weaponSubType;
        }
        break;
      case 'runner_burst':
        specials.runnerBurst = true;
        break;
      case 'meteor_impact':
        specials.meteorImpact = true;
        break;
      case 'terranite_rush':
        specials.terraniteRush = true;
        break;
      case 'glacier_fracture':
        specials.glacierFracture = true;
        break;
      case 'daychord_pulse':
        specials.daychordPulse = true;
        break;
      case 'tide_return':
        specials.tideReturn = true;
        break;
      case 'shatter_reaction':
        specials.statusShatter = true;
        break;
      case 'charge_tier_up':
        specials.chargeReady = true;
        break;
      case 'guard_block':
        specials.guardBlock = true;
        break;
      case 'parry_success':
        specials.parrySuccess = true;
        break;
      case 'status_proc': {
        const label = (e.text ?? '').toLowerCase();
        if (label.includes('冰冻') || label.includes('freeze')) {
          specials.statusFreezeApply = true;
        }
        if (label.includes('感电') || label.includes('电击') || label.includes('electrocution')) {
          if (nowMs - throttle.statusShockProcMs >= NORMAL_HIT_THROTTLE_MS) {
            specials.statusShockProc = true;
            throttle.statusShockProcMs = nowMs;
          }
        }
        break;
      }
      case 'counter':
        hasCounterEvent = true;
        if (e.contact && !counterWithContact) counterWithContact = e;
        hitEventCount += 1;
        break;
      case 'groggy_break':
        hasGroggyEvent = true;
        break;
      case 'quick_rebound':
        hasQuickReboundEvent = true;
        break;
      case 'hit':
        hitEventCount += 1;
        if (!firstHitEvent) firstHitEvent = e;
        break;
      case 'skill_cast':
        if (!firstCastEvent) firstCastEvent = e;
        break;
      default:
        break;
    }

    if (e.skillId && awakeningForm(e.skillId)) {
      if (e.type === 'awakening_beat' && !awkBeat) awkBeat = e;
      if (e.contact && !awkContact) awkContact = e;
      if (e.type === 'skill_cast' && !awkOpening) awkOpening = e;
    }
    if (!finishingContact && e.awakeningTier && e.finalBeat && e.contact) {
      finishingContact = e;
    }
    if (!handHit && e.contact && isHandBeat(e.vfxType)) {
      handHit = e;
    }
    if (!handCast && e.type === 'skill_cast' && isHandBeat(e.vfxType)) {
      handCast = e;
    }
    if (!hasDevicePlacement && e.skillId && isDevicePlacement(e.skillId)) {
      hasDevicePlacement = true;
    }
    if (blade) {
      if (!lorienLanded && e.contact && (e.type === 'hit' || e.type === 'counter')) {
        lorienLanded = e;
      }
      if (!lorienCast && e.type === 'skill_cast') {
        lorienCast = e;
      }
    }
    if (isSwordBasic(e) && e.weaponSubType) {
      if (!swordContact && e.contact) swordContact = e;
      if (!swordCast && e.type === 'skill_cast') swordCast = e;
    }
  }

  // 3. Independent emphasis categories (each has its own throttle bucket, NEVER blocked by normalHitMs).
  let counter = false;
  if (hasCounterEvent && nowMs - throttle.counterMs >= EMPHASIS_THROTTLE_MS) {
    counter = true;
    throttle.counterMs = nowMs;
  }

  let groggyBreak = false;
  if (hasGroggyEvent && nowMs - throttle.groggyBreakMs >= EMPHASIS_THROTTLE_MS) {
    groggyBreak = true;
    throttle.groggyBreakMs = nowMs;
  }

  let quickRebound = false;
  if (hasQuickReboundEvent && nowMs - throttle.quickReboundMs >= QUICK_REBOUND_THROTTLE_MS) {
    quickRebound = true;
    throttle.quickReboundMs = nowMs;
  }

  // 4. Primary contact/cast bed (strict priority order, independent of event order).
  let primary: PrimaryAudioIntent | null = null;
  const awkVoice = awkBeat ?? awkContact ?? awkOpening;
  const normalHitAllowed = nowMs - throttle.normalHitMs >= NORMAL_HIT_THROTTLE_MS;
  // Counter carrying real contact info is allowed 1 weapon hit bed even inside normalHit cooldown.
  const contactBedAllowed = normalHitAllowed || (counter && counterWithContact !== null);

  if (awkVoice?.skillId) {
    primary = {
      kind: 'awakening_form',
      form: awakeningForm(awkVoice.skillId),
      opening: Boolean(awkOpening),
      hasBeat: Boolean(awkBeat),
      beatVfxType: awkBeat?.vfxType,
      beatHitIndex: awkBeat?.hitIndex,
      beatFinal: awkBeat?.finalBeat,
      hasContact: Boolean(awkContact),
      contactVfxType: awkContact?.vfxType,
    };
    throttle.normalHitMs = nowMs;
  } else if (finishingContact) {
    primary = {
      kind: 'awakening_finisher',
      weaponSubType: finishingContact.weaponSubType ?? 'katana',
      awakeningTier: finishingContact.awakeningTier ?? 1,
    };
    throttle.normalHitMs = nowMs;
  } else if (contactBedAllowed && handHit) {
    primary = {
      kind: 'hand_hit',
      weaponSubType: handHit.weaponSubType,
      vfxType: handHit.vfxType,
      sidearm: isSidearmShot(handHit.vfxType),
      gauntlet: handHit.weaponSubType === 'gauntlet',
    };
    throttle.normalHitMs = nowMs;
  } else if (contactBedAllowed && blade && lorienLanded) {
    primary = {
      kind: 'lorien_blade',
      blade,
      landed: true,
      shade: lorienLanded.skillId === 'nv_ghost_slash',
    };
    throttle.normalHitMs = nowMs;
  } else if (contactBedAllowed && swordContact?.weaponSubType) {
    primary = {
      kind: 'sword_basic',
      weaponSubType: swordContact.weaponSubType,
      landed: true,
    };
    throttle.normalHitMs = nowMs;
  } else if (contactBedAllowed && (firstHitEvent || counterWithContact)) {
    const contactSrc = firstHitEvent ?? counterWithContact!;
    primary = {
      kind: 'weapon_hit',
      weaponSubType: contactSrc.weaponSubType ?? 'katana',
      coalescedCount: Math.max(1, hitEventCount),
      contactX: contactSrc.contact?.x,
    };
    throttle.normalHitMs = nowMs;
  } else if (normalHitAllowed) {
    if (handCast) {
      primary = {
        kind: 'hand_cast',
        weaponSubType: handCast.weaponSubType,
        sidearm: isSidearmShot(handCast.vfxType),
      };
    } else if (hasDevicePlacement) {
      primary = { kind: 'device_placement' };
      throttle.normalHitMs = nowMs;
    } else if (blade && lorienCast) {
      primary = {
        kind: 'lorien_blade',
        blade,
        landed: false,
        shade: lorienCast.skillId === 'nv_ghost_slash',
      };
      throttle.normalHitMs = nowMs;
    } else if (swordCast?.weaponSubType) {
      primary = {
        kind: 'sword_basic',
        weaponSubType: swordCast.weaponSubType,
        landed: false,
      };
      throttle.normalHitMs = nowMs;
    } else if (firstCastEvent) {
      const isAwakening =
        firstCastEvent.awakeningTier === undefined
          ? Boolean(
              firstCastEvent.skillId?.includes('storm') ||
                firstCastEvent.skillId?.includes('overkill')
            )
          : firstCastEvent.awakeningTier > 0;
      primary = { kind: 'skill_whoosh', isAwakening, weaponSubType: firstCastEvent.weaponSubType };
      throttle.normalHitMs = nowMs;
    }
  }

  // 5. Compute headroom-safe effects gain scale using exponential active-peak decay.
  let nominalEffectsPeak = estimateSpecialsPeak(specials) + estimatePrimaryPeak(primary);
  if (counter) nominalEffectsPeak += 0.24;
  if (groggyBreak) nominalEffectsPeak += 0.30;
  if (quickRebound) nominalEffectsPeak += 0.10;

  let effectsGainScale = 1;
  if (nominalEffectsPeak > 0) {
    const elapsedMs =
      throttle.lastBudgetMs > -1e8 ? Math.max(0, nowMs - throttle.lastBudgetMs) : 1e6;
    const decayed = throttle.activeEffectsPeak * Math.exp(-elapsedMs / EFFECTS_DECAY_TAU_MS);
    const remainingHeadroom = Math.max(0.03, EFFECTS_PEAK_CEILING - decayed);
    effectsGainScale =
      nominalEffectsPeak > remainingHeadroom ? remainingHeadroom / nominalEffectsPeak : 1;
    throttle.activeEffectsPeak = Math.min(
      EFFECTS_PEAK_CEILING,
      decayed + nominalEffectsPeak * effectsGainScale
    );
    throttle.lastBudgetMs = nowMs;
  }

  const contactX =
    firstHitEvent?.contact?.x ??
    counterWithContact?.contact?.x ??
    handHit?.contact?.x ??
    lorienLanded?.contact?.x ??
    swordContact?.contact?.x ??
    awkContact?.contact?.x;

  return {
    bossCues,
    alertGainScale,
    counter,
    groggyBreak,
    quickRebound,
    contactX,
    primary,
    specials,
    effectsGainScale,
    nominalEffectsPeak,
    hitEventCount,
  };
}
