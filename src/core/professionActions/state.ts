import type { ElementType, Facing, RawInputState } from '../types';
import { createEmptyRawInput } from '../input';
import type {
  ProfessionCrossRoomSnapshot,
  ProfessionFieldZone,
  ProfessionPendingStrike,
} from './types';

export interface BloodSwordMarkState {
  targetUid: number;
  minDetonateTick: number;
  explodeAtTick: number;
  damage: number;
  poiseDamage: number;
  x: number;
  y: number;
  castId: number;
  facing: Facing;
}

export interface DoubleGunhawkState {
  phase: 1 | 2 | 3;
  returnTick: number;
  catchStartTick: number;
  catchEndTick: number;
  x: number;
  y: number;
  facing: Facing;
  castId: number;
  baseDamage: number;
  poiseDamage: number;
  betweenCastUsed: boolean;
  autoCatchFirst: boolean;
}

export interface GunhawkFlight {
  fromX:number; fromY:number; x:number; y:number; facing:Facing; start:number; end:number; phase:1|2|3;
}

export interface ProfessionRuntimeState {
  /** Presentation track persists through the final throw, which has no catch window. */
  rgFlight?: GunhawkFlight;
  prevInput: RawInputState;
  nextStrikeId: number;
  nextZoneId: number;
  castCounter: number;
  pendingStrikes: ProfessionPendingStrike[];
  fieldZones: ProfessionFieldZone[];

  // --- B3-02: Weapon Master ---
  wmFlowEntryFrom: number;
  wmFlowEntryUntil: number;
  wmFlowStanceUntil: number;
  wmFrenzyUntil: number;
  wmFrenzyConsumedCastId: number;
  wmStanceBranch: 'default' | 'iron_strike' | 'steel_strike';
  wmSteelArmed: boolean;
  wmIronMarkByUid: Record<number, number>;
  wmLastSwordDamage: number;

  // --- B3-03: Berserker ---
  bzDiehardWindowUntil: number;
  bzDiehardDrUntil: number;
  bzDiehardIcdUntil: number;
  bzBloodSplitCastId: number;
  bzBloodMark: BloodSwordMarkState | null;

  // --- B3-04: Ranger ---
  rgStylishWindowFrom: number;
  rgStylishWindowUntil: number;
  rgStylishSourceCat: 'melee' | 'ranged' | null;
  rgStylishChainCount: number;
  rgStylishBonusCastId: number;
  rgStylishBonusConsumed: boolean;
  rgGunhawk: DoubleGunhawkState | null;

  // --- B3-05: Elementalist ---
  elLockedCastPoint: { x: number; y: number; castId: number } | null;
  elFourLanternCastId: number;
  elLastSpellDamage: number;

  // --- B3-07: Asura & Soul Bender ---
  asuraRetainSealsOnW: boolean;
  asuraFrustrationWindowUntil: number;
  asuraFrustrationArmed: boolean;
  asuraBackstepDodgeCastTick: number;
  sbFourCircleWindowUntil: number;
  sbKeigaDashUntil: number;

  // --- B3-08: Fighter 4 ---
  strikerStepDashTicks: number;
  strikerStepStacks: number;
  strikerLastDashDir: -1 | 0 | 1;
  strikerLastX: number;
  strikerLightningDance: {
    remainingKicks: number;
    nextKickTick: number;
    steerDir: -1 | 0 | 1;
    visitedUids: number[];
    originX: number;
    originY: number;
    baseKickDamage: number;
    castId: number;
    facing: Facing;
  } | null;
  nenBeads: number;
  nenBeadReleaseWindowUntil: number;
  nenLastHitDamage: number;
  brawlerVenomWindowUntil: number;
  brawlerVenomTargetUid: number | null;
  grapplerSlideTicks: number;
  grapplerThrowWindowUntil: number;
  grapplerThrowTargetUid: number | null;
  grapplerThrowDamage: number;

  // --- B3-09: Gunner 3 (Launcher, Mechanic, Spitfire) ---
  launcherSatelliteUid: number | null;
  launcherSatelliteExpires: number;
  launcherQTrackLocked: boolean;
  launcherWChargeTicks: number;
  mechanicDroneForm: import('../droneForms').DroneForm;
  mechanicDroneExtendedOnce: boolean;
  mechanicAssistCooldownUntil: number;
  spitfireAirUsedA: boolean;
  spitfireAirUsedS: boolean;
  spitfireAirUsedD: boolean;
  spitfireAirHangTicksUsed: number;
  spitfireLoadedElem: ElementType | 'neutral' | null;
  spitfireLastLoadedElem: ElementType | 'neutral' | null;
  spitfireActiveQElem: ElementType | 'neutral' | null;
  spitfireActiveQCastId: number;
  spitfireActiveCastElem: ElementType | 'neutral' | null;
  spitfireActiveCastId: number;
  spitfireSniperRemaining: number;
  spitfireSniperCastId: number;

  // --- B3-10: Mage 3 (Summoner, Battle Mage, Witch) ---
  summonerRingHoldTicks: number;
  summonerRingArmed: boolean;
  /** V36 (WS-1 P0-1): Real physical key (or command final button) latched when Summoner Ring hold began. */
  summonerRingHoldKey: string | null;
  /** V36 (Batch 0 Slice B): Whether latched summoner_g press originated from a manual command. */
  summonerRingIsCommand: boolean;
  summonerRingSelection: string[];
  summonerHiveWindowUntil: number;
  summonerHiveTargetUid: number | null;
  summonerHiveBaseDamage: number;
  bmChaserQueue: Array<'neutral' | ElementType>;
  bmTransformUntil: number;
  bmFusionConsumedCount: number;
  bmFusionCastId: number;
  summonerSacrificeElemShredUntil: number;
  witchLollipopStacks: number;
  witchGreatSuccessCastId: number;
  witchGreatSuccessActive: boolean;
  witchAcidUsedDuringS: boolean;
  witchLavaUsedDuringS: boolean;

  // --- B3-11: Priest 4 (Crusader, Monk, Exorcist, Avenger) ---
  crusaderMode: 'none' | 'protection' | 'judgment';
  crusaderGraceWindowUntil: number;
  crusaderGraceShieldUntil: number;
  crusaderGraceCharges: number;
  monkDuckWindowUntil: number;
  monkDuckCancelWindowUntil: number;
  monkDuckChainCount: number;
  exorcistChakra: 'none' | 'passion' | 'luminous';
  exorcistPendingChakra: 'passion' | 'luminous' | null;
  exorcistPendingChakraTick: number;
  exorcistTortoiseWindowUntil: number;
  exorcistTortoiseTargetUid: number | null;
  exorcistTortoiseShredByUid: Record<number, number>;
  avengerDemonGauge: number;
  avengerStrikeWindowUntil: number;
  avengerStrikeCastId: number;
  avengerStrikeTargetUid: number | null;
  avengerStrikeBaseDamage: number;
  avengerDemonizeUntil: number;
  avengerRoarDarkShredUntil: number;

  // --- B3-13: CP01 / CP03 / CP04 / CP07 / CP08 / OV01-04 tracking ---
  cp01DetachedCastId: number;
  cp03DetachedCastId: number;
  cp04DetachedCastId: number;
  cp07DetachedCastId: number;
  cp08DetachedCastId: number;
  ov01EchoCastId: number;
  ov02DetachedCastId: number;
  ov04TigerAnchor: { x: number; y: number } | null;
  detachedPulseRatio: number;

  // --- Shared diagnostic counters for testability & telemetry ---
  lastTriggeredAction: string | null;
  lastTriggeredTick: number;
  lastRejectedReason: string | null;
}

export function createInitialProfessionState(): ProfessionRuntimeState {
  return {
    prevInput: createEmptyRawInput(),
    nextStrikeId: 1,
    nextZoneId: 1,
    castCounter: 0,
    pendingStrikes: [],
    fieldZones: [],

    wmFlowEntryFrom: 0,
    wmFlowEntryUntil: 0,
    wmFlowStanceUntil: 0,
    wmFrenzyUntil: 0,
    wmFrenzyConsumedCastId: -1,
    wmStanceBranch: 'default',
    wmSteelArmed: false,
    wmIronMarkByUid: {},
    wmLastSwordDamage: 12000,

    bzDiehardWindowUntil: 0,
    bzDiehardDrUntil: 0,
    bzDiehardIcdUntil: 0,
    bzBloodSplitCastId: -1,
    bzBloodMark: null,

    rgStylishWindowFrom: 0,
    rgStylishWindowUntil: 0,
    rgStylishSourceCat: null,
    rgStylishChainCount: 0,
    rgStylishBonusCastId: -1,
    rgStylishBonusConsumed: false,
    rgGunhawk: null,

    elLockedCastPoint: null,
    elFourLanternCastId: -1,
    elLastSpellDamage: 15000,

    asuraRetainSealsOnW: false,
    asuraFrustrationWindowUntil: 0,
    asuraFrustrationArmed: false,
    asuraBackstepDodgeCastTick: -1,
    sbFourCircleWindowUntil: 0,
    sbKeigaDashUntil: 0,

    strikerStepDashTicks: 0,
    strikerStepStacks: 0,
    strikerLastDashDir: 0,
    strikerLastX: 0,
    strikerLightningDance: null,
    nenBeads: 0,
    nenBeadReleaseWindowUntil: 0,
    nenLastHitDamage: 10000,
    brawlerVenomWindowUntil: 0,
    brawlerVenomTargetUid: null,
    grapplerSlideTicks: 0,
    grapplerThrowWindowUntil: 0,
    grapplerThrowTargetUid: null,
    grapplerThrowDamage: 12000,

    launcherSatelliteUid: null,
    launcherSatelliteExpires: 0,
    launcherQTrackLocked: false,
    launcherWChargeTicks: 0,
    mechanicDroneForm: 1,
    mechanicDroneExtendedOnce: false,
    mechanicAssistCooldownUntil: 0,
    spitfireAirUsedA: false,
    spitfireAirUsedS: false,
    spitfireAirUsedD: false,
    spitfireAirHangTicksUsed: 0,
    spitfireLoadedElem: null,
    spitfireLastLoadedElem: null,
    spitfireActiveQElem: null,
    spitfireActiveQCastId: -1,
    spitfireActiveCastElem: null,
    spitfireActiveCastId: -1,
    spitfireSniperRemaining: 0,
    spitfireSniperCastId: -1,

    summonerRingHoldTicks: 0,
    summonerRingArmed: false,
    summonerRingHoldKey: null,
    summonerRingIsCommand: false,
    summonerRingSelection: [],
    summonerHiveWindowUntil: 0,
    summonerHiveTargetUid: null,
    summonerHiveBaseDamage: 10000,
    bmChaserQueue: [],
    bmTransformUntil: 0,
    bmFusionConsumedCount: 0,
    bmFusionCastId: -1,
    summonerSacrificeElemShredUntil: 0,
    witchLollipopStacks: 0,
    witchGreatSuccessCastId: -1,
    witchGreatSuccessActive: false,
    witchAcidUsedDuringS: false,
    witchLavaUsedDuringS: false,

    crusaderMode: 'none',
    crusaderGraceWindowUntil: 0,
    crusaderGraceShieldUntil: 0,
    crusaderGraceCharges: 0,
    monkDuckWindowUntil: 0,
    monkDuckCancelWindowUntil: 0,
    monkDuckChainCount: 0,
    exorcistChakra: 'none',
    exorcistPendingChakra: null,
    exorcistPendingChakraTick: -1,
    exorcistTortoiseWindowUntil: 0,
    exorcistTortoiseTargetUid: null,
    exorcistTortoiseShredByUid: {},
    avengerDemonGauge: 0,
    avengerStrikeWindowUntil: 0,
    avengerStrikeCastId: -1,
    avengerStrikeTargetUid: null,
    avengerStrikeBaseDamage: 10000,
    avengerDemonizeUntil: 0,
    avengerRoarDarkShredUntil: 0,

    cp01DetachedCastId: -1,
    cp03DetachedCastId: -1,
    cp04DetachedCastId: -1,
    cp07DetachedCastId: -1,
    cp08DetachedCastId: -1,
    ov01EchoCastId: -1,
    ov02DetachedCastId: -1,
    ov04TigerAnchor: null,
    detachedPulseRatio: 0,

    lastTriggeredAction: null,
    lastTriggeredTick: -1,
    lastRejectedReason: null,
  };
}

export function resetRoomLocalState(st: ProfessionRuntimeState): void {
  st.pendingStrikes = [];
  st.fieldZones = [];
  st.wmFlowEntryFrom = 0;
  st.wmFlowEntryUntil = 0;
  st.wmFlowStanceUntil = 0;
  st.wmFrenzyUntil = 0;
  st.wmFrenzyConsumedCastId = -1;
  st.wmSteelArmed = false;
  st.wmIronMarkByUid = {};

  st.bzDiehardWindowUntil = 0;
  st.bzDiehardDrUntil = 0;
  st.bzBloodSplitCastId = -1;
  st.bzBloodMark = null;

  st.rgStylishWindowFrom = 0;
  st.rgStylishWindowUntil = 0;
  st.rgStylishSourceCat = null;
  st.rgStylishChainCount = 0;
  st.rgStylishBonusCastId = -1;
  st.rgStylishBonusConsumed = false;
  st.rgGunhawk = null;
  st.rgFlight = undefined;

  st.elLockedCastPoint = null;
  st.elFourLanternCastId = -1;

  st.asuraRetainSealsOnW = false;
  st.asuraFrustrationWindowUntil = 0;
  st.asuraFrustrationArmed = false;
  st.asuraBackstepDodgeCastTick = -1;
  st.sbFourCircleWindowUntil = 0;
  st.sbKeigaDashUntil = 0;

  st.strikerStepDashTicks = 0;
  st.strikerStepStacks = 0;
  st.strikerLastDashDir = 0;
  st.strikerLightningDance = null;
  st.nenBeadReleaseWindowUntil = 0;
  st.brawlerVenomWindowUntil = 0;
  st.brawlerVenomTargetUid = null;
  st.grapplerSlideTicks = 0;
  st.grapplerThrowWindowUntil = 0;
  st.grapplerThrowTargetUid = null;

  st.launcherSatelliteUid = null;
  st.launcherSatelliteExpires = 0;
  st.launcherQTrackLocked = false;
  st.launcherWChargeTicks = 0;
  st.mechanicDroneForm = 1;
  st.mechanicDroneExtendedOnce = false;
  st.mechanicAssistCooldownUntil = 0;
  st.spitfireAirUsedA = false;
  st.spitfireAirUsedS = false;
  st.spitfireAirUsedD = false;
  st.spitfireAirHangTicksUsed = 0;
  st.spitfireActiveQElem = null;
  st.spitfireActiveQCastId = -1;
  st.spitfireActiveCastElem = null;
  st.spitfireActiveCastId = -1;
  st.spitfireSniperRemaining = 0;
  st.spitfireSniperCastId = -1;

  st.summonerRingHoldTicks = 0;
  st.summonerRingArmed = false;
  st.summonerRingHoldKey = null;
  st.summonerRingIsCommand = false;
  st.summonerRingSelection = [];
  st.summonerHiveWindowUntil = 0;
  st.summonerHiveTargetUid = null;
  st.bmChaserQueue = [];
  st.bmFusionConsumedCount = 0;
  st.bmFusionCastId = -1;
  st.summonerSacrificeElemShredUntil = 0;
  st.witchLollipopStacks = 0;
  st.witchGreatSuccessCastId = -1;
  st.witchGreatSuccessActive = false;
  st.witchAcidUsedDuringS = false;
  st.witchLavaUsedDuringS = false;

  st.crusaderGraceWindowUntil = 0;
  st.crusaderGraceShieldUntil = 0;
  st.crusaderGraceCharges = 0;
  st.monkDuckWindowUntil = 0;
  st.monkDuckCancelWindowUntil = 0;
  st.monkDuckChainCount = 0;
  st.exorcistPendingChakra = null;
  st.exorcistPendingChakraTick = -1;
  st.exorcistTortoiseWindowUntil = 0;
  st.exorcistTortoiseTargetUid = null;
  st.exorcistTortoiseShredByUid = {};
  st.avengerStrikeWindowUntil = 0;
  st.avengerStrikeCastId = -1;
  st.avengerStrikeTargetUid = null;
  st.avengerRoarDarkShredUntil = 0;

  st.cp01DetachedCastId = -1;
  st.cp03DetachedCastId = -1;
  st.cp04DetachedCastId = -1;
  st.cp07DetachedCastId = -1;
  st.cp08DetachedCastId = -1;
  st.ov01EchoCastId = -1;
  st.ov02DetachedCastId = -1;
  st.ov04TigerAnchor = null;
  st.detachedPulseRatio = 0;
}

export function exportCrossRoomSnapshot(st: ProfessionRuntimeState, currentTick: number): ProfessionCrossRoomSnapshot {
  return {
    bzDiehardIcdUntil: Math.max(0, st.bzDiehardIcdUntil - currentTick),
    bmTransformUntil: Math.max(0, st.bmTransformUntil - currentTick),
    avengerDemonGauge: st.avengerDemonGauge,
    avengerDemonizeUntil: Math.max(0, st.avengerDemonizeUntil - currentTick),
    crusaderMode: st.crusaderMode,
    exorcistChakra: st.exorcistChakra,
    spitfireLoadedElem: st.spitfireLoadedElem,
    ...(st.spitfireLastLoadedElem !== null ? { spitfireLastLoadedElem: st.spitfireLastLoadedElem } : {}),
  };
}

export function restoreCrossRoomSnapshot(
  st: ProfessionRuntimeState,
  snap: ProfessionCrossRoomSnapshot | undefined,
  currentTick: number,
): void {
  if (!snap) return;
  st.bzDiehardIcdUntil = snap.bzDiehardIcdUntil > 0 ? currentTick + snap.bzDiehardIcdUntil : 0;
  st.bmTransformUntil = snap.bmTransformUntil > 0 ? currentTick + snap.bmTransformUntil : 0;
  st.avengerDemonGauge = snap.avengerDemonGauge ?? 0;
  st.avengerDemonizeUntil = snap.avengerDemonizeUntil > 0 ? currentTick + snap.avengerDemonizeUntil : 0;
  st.crusaderMode = snap.crusaderMode ?? 'none';
  st.exorcistChakra = snap.exorcistChakra ?? 'none';
  st.spitfireLoadedElem = snap.spitfireLoadedElem ?? null;
  st.spitfireLastLoadedElem = snap.spitfireLastLoadedElem ?? null;
}
