import { caption } from './displayNames';
import {advanceCarry,configureHold,holdStroke,strikeHeldTarget,type HoldStrikes} from './holdStrikes';
import {advanceSpin,recallBlades,rollPearl,spinContact,spinningAttack,startSpin,type SpinFlight} from './spinningAttack';
import {configureSequence,configureField} from './skillSequences';
import {swordCadence} from './swordCadence';
import {BLOOD_AWAKENING,BLOOD_BUFF,BLOOD_FIELD,BLOOD_MAX,bloodEruption,eruptionBounds,bladeLabel,bloodTier,prepareBloodSword,releaseBloodSword,
  type BloodReserve,type BloodSlam} from './bloodSword';
import {beginFlowerPath, configureFlowerCut, markCrossing, moveFlowerPath, type FlowerCut, type FlowerPath} from './flowerSwords';
import {extraAirCast, refineCastShape, refineContactCounts, setChargeRhythm, stageContact, steering, volleyRound} from './skillShapes';
import {dancingWave,drawSword,registerDrawEdge,swordDance,overlapsSweep} from './swordSkills';
import { applyTimelineTp, extendBloodPillar, genericTpPatch } from './skillTpForms';
import { nextAmmo, THROW_RELOAD_ID, throwAmmoHit, V36_COMBAT_REVISION, SilverMagazine } from './v36Combat';
import {
  isGrabCannonTarget,
  selectWarpGrabCandidate,
  WARP_GRAB_MAX_RANGE_PX,
  type GrabTargetInfo,
} from './combatParity';
import { isStudioTimeline } from './hitboxStudio';
import {
  FIXED_SHORTCUT_SCAN_ORDER,
  getHoldTrackingKey,
  isPhysicalKeyDown,
  isPhysicalKeyEdge,
  type ParsedActionIntent,
  type ResolvedCastInputSource,
} from './input';
import {
  aabbOverlap3D,
  buildHurtbox,
  clamp,
  FIXED_DT,
  FIXED_FPS,
  hitContact,
  transformSkillHitbox,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
} from './physics';
import { JOB_LABELS_CN, type PlayableJobId } from './progression';
import { DRONE_FORMS, type DroneForm } from './droneForms';
import type { FieldDevice } from './fieldDevices';
import {
  CADENCE_PROFILES_V36,
  isVoyage,
  isVoyageGrabSlotV36,
  voyages,
  type VoyageId,
  type VoyageRegularSlotKey,
} from './voyages';
import {
  V36_VOYAGE_DERIVATIVE_OVERRIDES,
  getVoyageDerivedFormSpecV36,
  registerFormSpecValidatorV36,
} from './voyageDerivatives';
import { V36_EXTENSION_FORMS_B12 } from './v36ExtensionFormsB12';
import { V36_EXTENSION_FORMS_B34 } from './v36ExtensionFormsB34';
import type {
  AABB3D,
  ActionState,
  ActiveBuffInstance,
  AirCastVisualSnapshot,
  ChargeAimVisualSnapshot,
  ElementType,
  Facing,
  RawInputState,
  RelativeHitbox,
  SecondaryTriggerVisual,
  SkillDefinition,
  SkillHitEvent,
  SkillStatusInflict,
  Vec3,
  WeaponSubType,
} from './types';

// ============================================================================
// C0 · Declarative Skill Form Primitive Schemas (V34 · 60Hz Deterministic)
// ============================================================================

export type PrimitiveResourceKey =
  | 'asura_seals'
  | 'nen_beads'
  | 'avenger_gauge'
  | 'rogue_cp'
  | 'ek_chain'
  | 'dk_combo'
  | 'sm_sword_elem';

export interface ChargeResourceConsumeSpec {
  key: PrimitiveResourceKey;
  maxCount: number;
  bonusDamagePctPerUnit?: number;
  bonusScaleYPerUnit?: number;
  bonusRangePerUnit?: number;
}

export interface ChargeTierEntry {
  minTicks: number;
  tierId: string;
  damageMult: number;
  scaleX: number;
  scaleY: number;
  consumeResource?: ChargeResourceConsumeSpec;
  overrideProjectile?: Partial<ProjectileWaveSpec>;
  overrideVfxType?: string;
  cueTag?: string;
}

export interface ChargeTierSpec {
  holdAtRawTick: number;
  maxTicks: number;
  autoReleaseOnMax: boolean;
  moveSpeedMult: number;
  chargeVfxType?: string;
  /** Keep compatibility with Asura W Down+W seal retention or other hold modifiers. */
  retainOnDownHeld?: { resourceKey: PrimitiveResourceKey; keepMax: number };
  tiers: readonly ChargeTierEntry[];
}

export type ProjectileShape = 'rect' | 'crescent' | 'orb' | 'ground_column_chain';

export interface ProjectileWaveSpec {
  shape: ProjectileShape;
  /** Optional V36 logical projectile shape ('falling_barrage' | 'floating_array') for V36 consumers. */
  shapeV36?: ProjectileShapeV36;
  spawnOffsetX: number;
  spawnZ: number;
  spawnAtRawTick?: number;
  speedX: number;
  accelX: number;
  minSpeedX: number;
  maxDistancePx: number;
  lifeTicks: number;
  halfW: number;
  halfY: number;
  height: number;
  growthPerTick?: { halfW: number; halfY: number };
  pierce: boolean;
  perTargetHitIntervalTicks: number;
  maxHitsPerTarget: number;
  pushVx: number;
  pullStrength: number;
  chainStepPx?: number;
  chainCount?: number;
  chainIntervalTicks?: number;
  /** Maximum landed columns shared by all pillars belonging to the same cast. */
  columnHitLimit?: number;
  reflectable: boolean;
  damageMode: SkillHitEvent['damageMode'];
  /** Per-hit value already budgeted against the parent skill total (never raw-multiplied N times). */
  perHitPercent: number;
  perHitFixed: number;
  perHitPoise: number;
  hitstopMult?: number;
  hitstunTicks?: number;
  launch?: Vec3;
  element: ElementType | null;
  statusInflict: SkillStatusInflict | null;
  vfxType: string;
  tierRow?: 'instant' | 'charged';
}

export interface RekkaStageSpec {
  /** Start another single-contact window within this stage. */
  secondContactTick?: number;
  contacts?: {count:number;gap:number};
  totalTicks: number;
  dashVx: number;
  dashVy: number;
  /** Optional deterministic Y-lane adjustment applied when Up/Down is held at stage start. */
  yShiftPx?: number;
  allowTurnOnStart: boolean;
  inputWindow: [number, number];
  cancelOutWindow?: [number, number];
  superArmorTicks?: [number, number] | null;
  hit: SkillHitEvent;
}

export interface RekkaChainSpec {
  /** A repeat input may shorten a shot's recovery, never skip its bullet. */
  quickShotTicks?: number;
  flower?: FlowerCut;
  finishAfterSecond?: boolean;
  continueTrigger: 'same_slot' | 'attack_or_slot';
  allowEarlyStop: boolean;
  /** Optional alias slots sharing the same cast/cooldown (e.g. D and Space for triple slash). */
  aliases?: readonly string[];
  /** Optional rhythm multiplier ladder (e.g. Elven Knight 1C-6C chain rush). */
  chainMultipliers?: readonly number[];
  stages: readonly RekkaStageSpec[];
  finisherChoices?: {
    up?: RekkaStageSpec;
    down?: RekkaStageSpec;
  };
}

export type ChannelPhase = 'idle' | 'startup' | 'loop' | 'finisher';

export interface ChannelLoopSpec {
  /** Number of separately emitted finishing waves. Zero is a ground impact. */
  swordWaves?: number;
  shotLimit?: number;
  /** Move along the cast heading with optional depth steering. */
  glideSpeed?: number;
  /** Holding up tilts this burst toward airborne targets. */
  aimHigh?: boolean;
  skipToFinisherOnJump?: boolean;
  startupTicks: number;
  loopPeriodTicks: number;
  minLoopTicks: number;
  maxLoopTicks: number;
  sustainMode: 'hold' | 'toggle' | 'timed';
  moveSpeedMult: number;
  allowTurn: boolean;
  tapAttackFires: boolean;
  tapSpeedupCap: number;
  cancelOnJump: boolean;
  pullStrength?: number;
  recoilVx?: number;
  loopHit: SkillHitEvent;
  finisherHit?: SkillHitEvent;
  finisherTicks?: number;
  vfxType: string;
}

export interface GrabPathKeyframe {
  tick: number;
  relX: number;
  relY: number;
  relZ: number;
  angleDeg: number;
}

export interface GrabAnchorSnapshot {
  x: number;
  y: number;
  z: number;
  angleDeg: number;
}

export interface GrabSequenceSpec {
  holdStrikes?:HoldStrikes;
  checkTicks: [number, number];
  warpRangePx: number;
  startupSuperArmorTicks?: [number, number] | null;
  onGrabInvulnTicks: number;
  holdDurationTicks: number;
  breaksFreezeOnGrab: boolean;
  targetPath: readonly GrabPathKeyframe[];
  releaseHit: SkillHitEvent;
  grabCannonFallback: SkillHitEvent;
  grabCannonPoiseMult?: number;
  shockwaveRadiusPx?: number;
}

export type UnifiedFieldKind =
  | 'aura_zone'
  | 'hazard_zone'
  | 'line_trap'
  | 'moving_orb'
  | 'turret'
  | 'summon_ai'
  | 'shadow_recorder';

export type UnifiedFieldShape = 'circle' | 'line' | 'cone';

export interface UnifiedFieldAuraMods {
  flatStrInt?: number;
  defPenPct?: number;
  elemResShred?: number;
  drRatio?: number;
}

export interface UnifiedFieldSpec {
  kind: UnifiedFieldKind;
  /** Optional V36 logical field kind (e.g. 'shadow_clone_finish'). */
  kindV36?: UnifiedFieldKindV36;
  /** Optional active G-Series drone form (1 | 2 | 3) for read-only render projection. */
  droneForm?: DroneForm;
  /** Optional attacking pulse hint for read-only render projection. */
  isAttacking?: boolean;
  shape: UnifiedFieldShape;
  dedupeKey: string;
  maxInstancesSameKind: number;
  radiusPx: number;
  durationTicks: number;
  pulsePeriodTicks: number;
  spawnOffsetX?: number;
  moveSpeedPxPerSec?: number;
  pullPxPerTick?: number;
  maxRecordedSkills?: number;
  damageMode?: SkillHitEvent['damageMode'];
  perPulsePercent?: number;
  perPulseFixed?: number;
  perPulsePoise?: number;
  element: ElementType | null;
  statusInflict?: SkillStatusInflict | null;
  auraMods?: UnifiedFieldAuraMods;
  clearOnRoomExit: boolean;
  vfxType: string;
}

export interface WeaponAndStanceMorphPatch {
  /** Strictly forbidden to self-nest morphs inside a morph patch. */
  morphs?: never;
  charge?: Partial<ChargeTierSpec>;
  projectile?: Partial<ProjectileWaveSpec>;
  rekka?: Partial<RekkaChainSpec>;
  channel?: Partial<ChannelLoopSpec>;
  grabSeq?: Partial<GrabSequenceSpec>;
  field?: Partial<UnifiedFieldSpec>;
  /** Cap or extend Rekka stage count (e.g. edge_return=2, lightsabre=5). */
  rekkaMaxStages?: number;
  rekkaAppendStages?: readonly RekkaStageSpec[];
  /** Rebalance total damage/poise across expanded stages without inflating total budget. */
  conserveRekkaBudget?: boolean;
  rekkaFinalRearReachPx?: number;
  rekkaFinalSuperArmor?: [number, number];
  rekkaFinalHitStatus?: SkillStatusInflict;
  extraHitStatus?: SkillStatusInflict;
  extraSuperArmor?: [number, number];
  damageMult?: number;
  poiseMult?: number;
  vfxOverride?: string;
  /** Same-slot skill transform (non-recursive). */
  replaceSlotSkillId?: string;
  /** Awakening transformation map (slotKey -> transformed skill id, restored on buff expiry). */
  replaceSlotSkillMap?: Readonly<Record<string, string>>;
}

export interface WeaponAndStanceMorph {
  id: string;
  whenWeapon?: readonly WeaponSubType[];
  whenBuff?: string;
  whenFormId?: string;
  whenResourceAtLeast?: { key: PrimitiveResourceKey; count: number };
  patch: WeaponAndStanceMorphPatch;
}

export interface SkillFormDelegationFlags {
  tier: 'P0' | 'P1' | 'P2';
  replacesStaticHits?: boolean;
  replacesLegacyCharge?: boolean;
  replacesLegacyRepeat?: boolean;
  replacesLegacyZone?: boolean;
  replacesLegacyGrab?: boolean;
}

export interface SkillFormSpec {
  charge?: ChargeTierSpec;
  projectile?: ProjectileWaveSpec;
  rekka?: RekkaChainSpec;
  channel?: ChannelLoopSpec;
  grabSeq?: GrabSequenceSpec;
  field?: UnifiedFieldSpec;
  morphs?: readonly WeaponAndStanceMorph[];
  delegation?: SkillFormDelegationFlags;
}

// ============================================================================
// C0-V36 · V36 SkillFormSpecV36, Composite Phases, Compilation-Forward & Fields
// Strictly activated when weaponRules >= 36; skipped for Hitbox Studio timelines.
// ============================================================================

export type SecondaryTriggerKey =
  | 'same_slot'
  | 'attack'
  | 'skill_z'
  | 'space'
  | 'slot_override';

export type SecondaryTriggerEffect =
  | 'detonate_fields'
  | 'detonate_mark'
  | 'fire_volley'
  | 'blood_slam'
  | 'teleport_to_entity'
  | 'toggle_entity_state'
  | 'replay_burst_all'
  | 'cast_followup_skill';

export interface SecondaryTriggerSpec {
  /** Present only on a real carried blood sword (V36.5+). */
  blood?: BloodReserve;
  id: string;
  triggerKey: SecondaryTriggerKey;
  /** Optional alternate trigger entry key (e.g. Rogue Hit End accepts both 'same_slot' and 'skill_z'). */
  altTriggerKey?: Exclude<SecondaryTriggerKey, 'slot_override'>;
  overrideSlotKey?: string;
  /** Preferred skill identity match (survives cross-page remapping and off-bar manual casting). */
  overrideSkillId?: string;
  /** Active trigger window relative to armedTick: [minDelayTicks, maxDurationTicks]. */
  windowTicks: [number, number];
  /** Auto-trigger finisher when window expires. */
  autoTriggerOnExpire: boolean;
  /**
   * Replay auto-timed finisher flag (separates key-driven secondary triggers banned in replay
   * from automatic timed finishers like Fuma Shuriken 4-kunai split that conserve skill budget).
   */
  allowAutoTimedFinishInReplay?: boolean;
  /** true: off-hand zero-hitstun trigger (does not interrupt activeSkill); false: requires non-CC state. */
  allowDuringOtherAction: boolean;
  maxTriggers?: number;
  refreshWindowOnTrigger?: boolean;
  bindEntityKind?: 'none' | 'projectile' | 'field' | 'enemy_mark';
  bindFieldDedupeKeys?: readonly string[];
  effect: SecondaryTriggerEffect;
  consumeResource?: ChargeResourceConsumeSpec;
  detonateRadiusPx?: number;
  detonateDamageMult?: number;
  teleportOffsetX?: number;
  followupHit?: SkillHitEvent;
  /** Optional multi-hit burst count when executing `detonate_mark` / `cast_followup_skill` (e.g. Instant Flash 3-hit cross burst). */
  followupBurstCount?: number;
  followupSpec?: Omit<SkillFormSpecV36, 'secondaryTrigger' | 'morphs'>;
  vfxType?: string;
  hudHintText?: string;
}

export type ProjectileShapeV36 =
  | ProjectileShape
  | 'falling_barrage'
  | 'floating_array';

export interface FallingBarrageSpec {
  waveCount: number;
  projectilesPerWave: number;
  waveIntervalTicks: number;
  zoneOffsetX: number;
  zoneHalfW: number;
  zoneHalfY: number;
  spawnZ: number;
  fallVz: number;
  slantVx?: number;
  pattern: 'grid_jitter' | 'seeded_scatter' | 'target_biased' | 'point';
  impactRadiusPx: number;
  shadowLeadTicks: number;
  detachedFromCaster: boolean;
  /** Cross-wave per-target total hit cap (e.g. Falling Sword 18 swords -> cap 6 hits per target). */
  maxHitsPerTargetAcrossWaves?: number;
}

export interface FloatingArraySpec {
  bladeCount: number;
  formation: 'arc_overhead' | 'ring_orbit' | 'target_surround';
  orbitRadiusX: number;
  orbitRadiusY: number;
  hoverZ: number;
  followHost: boolean;
  autoFireIntervalTicks: number;
  /** Fire on offensive actions, then converge on the toughest nearby target. */
  followAttacks?: boolean;
  autoFireCountPerPulse: number;
  homingSpeedPxPerSec: number;
  homingRangePx: number;
  /** Cross-array per-target maximum hits across entire lifetime. */
  perTargetMaxHitsAcrossArray?: number;
  volleyOnSecondaryTrigger: boolean;
  volleyDamageShareRatio: number;
  /** Optional exact finale volley percentValue override (avoids float rounding when perTargetMaxHitsAcrossArray != bladeCount). */
  volleyPercentValue?: number;
  volleyConvergenceOffsetX: number;
  volleyExplosionRadiusPx: number;
}

export interface ProjectileWaveSpecV36 extends Omit<ProjectileWaveSpec, 'shape'> {
  laneSpeed?: number;
  excludeMelee?: boolean;
  /** Separate flight, contact and expiry phases. A fired round survives interruption. */
  salvo?: number;
  salvoPeriod?: number;
  spin?: 'quartet'|'giant'|'pearl'|'rolling_pearl'|'spear'|'brand'|'light';
  blastRadius?: number;
  explodeAtEnd?: boolean;
  shape: ProjectileShapeV36;
  fallingBarrage?: FallingBarrageSpec;
  floatingArray?: FloatingArraySpec;
  /** Blocks incoming enemy projectiles (e.g. Crusader Wall of Deflection, Elementalist Ice Wall). */
  blocksEnemyProjectiles?: boolean;
  /** Semantic interaction tag (e.g. 'crusader_wall_target'). */
  tag?: string;
}

export interface ChargeAimSpec {
  aimMode: 'none' | 'x_cursor' | 'xy_reticle';
  initialOffsetX: number;
  minOffsetX: number;
  maxOffsetX: number;
  maxOffsetY: number;
  cursorSpeedPxPerSec: number;
  reticleRadiusPx: number;
  clampToViewport: boolean;
  multiMarkerCount?: number;
}

export interface ChargeTierEntryV36 extends Omit<ChargeTierEntry, 'overrideProjectile'> {
  overrideProjectile?: Partial<ProjectileWaveSpecV36>;
}

export interface ChargeTierSpecV36 extends Omit<ChargeTierSpec, 'tiers'> {
  tiers: readonly ChargeTierEntryV36[];
  aim?: ChargeAimSpec;
  /** Explicitly write charge tier damage/scale + aim cursor offset back to cast-local static melee hits. */
  applyTierToStaticHits?: boolean;
}

export interface AirCastSpec {
  mode: 'ground_only' | 'air_only' | 'both';
  minZ: number;
  maxPerJump: number;
  hoverGravityMult: number;
  maxHoverTicks: number;
  recoilVz: number;
  recoilVx?: number;
  landingCancel: boolean;
  requiresBuff?: string;
  airOnlyOverride?: Partial<Omit<SkillFormSpecV36, 'airCast' | 'morphs'>>;
}

export interface GrabSequenceSpecV36 extends GrabSequenceSpec {
  /** Max simultaneous grabbed targets (default 1; Grappler Overwhelming Grab raises to 5). */
  maxGrabTargets?: number;
  /** Deterministic selection order: horizontal distance asc, then uid asc. */
  multiTargetOrder?: 'dist_then_uid';
  /** Partial target death mid-grab: drop dead target without aborting remaining held targets. */
  onTargetDeathPolicy?: 'drop_dead_keep_others';
  /** Mixed ungrabbable enemies in grab box receive grab-cannon side-hit while grabbables are grabbed. */
  ungrabbablePolicy?: 'grab_cannon_side_hit';
}

export type CompositePhaseKind =
  | 'static_hits'
  | 'charge'
  | 'rekka'
  | 'channel'
  | 'grab'
  | 'projectile'
  | 'field';

export type CompositeStartTrigger =
  | 'cast_start'
  | 'on_charge_release'
  | 'on_rekka_stage_end'
  | 'on_channel_tick'
  | 'on_channel_finish'
  | 'at_raw_tick';

export interface CompositePhaseSpec {
  id: string;
  phaseKind: CompositePhaseKind;
  startTrigger: CompositeStartTrigger;
  triggerRawTick?: number;
  triggerRekkaStageIndex?: number;
  /** Only suppresses static timeline.hits when true; false keeps static hits sharing total budget. */
  replacesStaticHits: boolean;
  /** Behavior when caster is hard-CC'd or interrupted. */
  onInterrupt: 'cancel' | 'continue_detached';
  /** Budget conservation: sum across all phases must equal 1.0 (±0.02). */
  damageBudgetRatio: number;
  poiseBudgetRatio: number;
}

export type UnifiedFieldKindV36 =
  | UnifiedFieldKind
  | 'shadow_clone_finish';

export interface UnifiedFieldAuraModsV36 extends UnifiedFieldAuraMods {
  skillAtkPct?: number;
  atkSpdPct?: number;
  moveSpdPct?: number;
  /** Companion-only attack% aura (applied strictly to Companion APCs, never to protagonist). */
  companionAttackPct?: number;
  /** Share attack / speed / DR aura modifiers with Companion APCs (ADR-5). */
  shareWithCompanions?: boolean;
  /** When true, skip applying protagonist modifiers from this aura_zone (protagonist receives single-source Buff instead). */
  companionOnly?: boolean;
}

export type UnifiedFieldBehaviorMode =
  | 'standard'
  | 'rx78_seeker_bomb'
  | 'ez8_countdown_bomb'
  | 'g_series_tri_form'
  | 'multi_skill_summon';

export interface FieldAttackCycleEntry {
  id: string;
  label: string;
  cooldownTicks: number;
  rangePx: number;
  actionKind: 'melee_strike' | 'ranged_projectile' | 'ground_aoe' | 'laser_beam';
  hit: SkillHitEvent;
  spawnProjectile?: ProjectileWaveSpecV36;
  vfxType: string;
}

export interface FieldCommandHooksSpec {
  acceptsFrenzy?: boolean;
  acceptsWhipBuff?: boolean;
  acceptsFocusMark?: boolean;
  acceptsRecallHoldFire?: boolean;
  acceptsSacrifice?: boolean;
  sacrificeBurstMult?: number;
  acceptsDetonate?: boolean;
  detonateMode?: 'in_place' | 'fly_to_cursor';
  acceptsMechanicImprove?: boolean;
  acceptsDroneMorph?: boolean;
}

export interface FieldPulseDecaySpecV36 {
  /** Number of initial pulses at 1.0x full power (1-indexed, e.g. 10 for Crusader Apocalypse). */
  fullPowerPulses: number;
  /** Linear decay subtracted per pulse after fullPowerPulses (e.g. 0.055). */
  decayPerPulse: number;
  /** Minimum multiplier floor (e.g. 0.45). */
  minMult: number;
  /** Hard maximum total pulses allowed across the field lifetime (e.g. 20). */
  maxPulses?: number;
}

export interface UnifiedFieldSpecV36 extends Omit<UnifiedFieldSpec, 'kind' | 'auraMods'> {
  kind: UnifiedFieldKindV36;
  auraMods?: UnifiedFieldAuraModsV36;
  behaviorMode?: UnifiedFieldBehaviorMode;
  persistAcrossRooms?: boolean;
  splitSpawnCount?: number;
  contactExplodeDistPx?: number;
  countdownTicks?: number;
  explodeRadiusPx?: number;
  explodeDamageMult?: number;
  pulseDecay?: FieldPulseDecaySpecV36;
  multiAttackCycle?: readonly FieldAttackCycleEntry[];
  commandHooks?: FieldCommandHooksSpec;
  /** Number of attached channel hits before the field takes over. */
  openingPulses?: number;
  /** Simulation ticks between placement and the first independent hit. */
  initialDelayTicks?: number;
  /** Override the final regular pulse, without a second hit or a second field. */
  lastPulse?: SkillHitEvent;
}

export interface SkillFormDelegationFlagsV36 extends SkillFormDelegationFlags {
  /** Delegate secondary trigger handling to SecondaryTriggerSpec (suppresses legacy secondary code). */
  replacesLegacySecondary?: boolean;
  /** Explicitly retain static timeline.hits alongside projectile/field phases. */
  keepStaticTimelineHits?: boolean;
}

export interface WeaponAndStanceMorphPatchV36
  extends Omit<WeaponAndStanceMorphPatch, 'charge' | 'projectile' | 'grabSeq' | 'field'> {
  charge?: Partial<ChargeTierSpecV36>;
  projectile?: Partial<ProjectileWaveSpecV36>;
  grabSeq?: Partial<GrabSequenceSpecV36>;
  field?: Partial<UnifiedFieldSpecV36>;
  /** Optional charge duration multiplier (e.g. TP Lv.5 / CP / OV9 faster charge). */
  chargeTicksMult?: number;
}

export interface WeaponAndStanceMorphV36 extends Omit<WeaponAndStanceMorph, 'patch'> {
  patch: WeaponAndStanceMorphPatchV36;
}

export interface SkillFormSpecV36
  extends Omit<SkillFormSpec, 'charge' | 'projectile' | 'grabSeq' | 'field' | 'morphs' | 'delegation'> {
  charge?: ChargeTierSpecV36;
  projectile?: ProjectileWaveSpecV36;
  grabSeq?: GrabSequenceSpecV36;
  field?: UnifiedFieldSpecV36;
  morphs?: readonly WeaponAndStanceMorphV36[];
  delegation?: SkillFormDelegationFlagsV36;
  secondaryTrigger?: SecondaryTriggerSpec;
  airCast?: AirCastSpec;
  /** Required whenever >= 2 primary primitives coexist; validated at load time. */
  compositePhases?: readonly CompositePhaseSpec[];
  keepStaticTimelineHits?: boolean;
}

/** Build the same cast-local form for equipment previews and live input.
 * Most detached devices replace the action. A handoff instead shares one
 * budget between its opening strokes and the independent field. */
export function detachedFormV36(current: SkillFormSpecV36 | null, source: UnifiedFieldSpecV36, revised=true):SkillFormSpecV36 {
  const field=deepClone(source);
  const form:SkillFormSpecV36={
    ...(current?.airCast ? {airCast:deepClone(current.airCast)} : {}),
    ...(current?.secondaryTrigger ? {secondaryTrigger:deepClone(current.secondaryTrigger)} : {}),
    delegation:{tier:'P2',replacesStaticHits:true,replacesLegacyZone:true,
      replacesLegacyCharge:true,replacesLegacyRepeat:true,replacesLegacyGrab:true},
    field,
  };
  const opener=current?.channel, strokes=field.openingPulses;
  if(!revised || !opener || !strokes)return form;
  const repeats=Math.floor(field.durationTicks/field.pulsePeriodTicks);
  const total=strokes+repeats;
  const split=(v=0)=>Math.round(v*repeats/total);
  const ratio=strokes/total;
  const life=opener.loopPeriodTicks*strokes;
  const loopHit=deepClone(opener.loopHit);
  loopHit.percentValue=field.perPulsePercent=split(field.perPulsePercent);
  loopHit.fixedValue=field.perPulseFixed=split(field.perPulseFixed);
  const poise=(field.perPulsePoise??0)*repeats;
  field.perPulsePoise=Math.floor(poise/total);
  loopHit.basePoiseDamage=Math.round((poise-repeats*field.perPulsePoise)/strokes);
  form.channel={...deepClone(opener),sustainMode:'timed',minLoopTicks:life,maxLoopTicks:life,
    loopHit,finisherHit:undefined,finisherTicks:undefined};
  form.compositePhases=[
    {id:'opening',phaseKind:'channel',startTrigger:'cast_start',onInterrupt:'cancel',
     replacesStaticHits:true,damageBudgetRatio:ratio,poiseBudgetRatio:ratio},
    {id:'handoff',phaseKind:'field',startTrigger:'on_channel_finish',onInterrupt:'continue_detached',
     replacesStaticHits:true,damageBudgetRatio:1-ratio,poiseBudgetRatio:1-ratio},
  ];
  return form;
}

export interface CompiledCastPlan {
  readonly skill: SkillDefinition;
  readonly formSpec: SkillFormSpecV36 | null;
  readonly appliedPatchIds: readonly string[];
  readonly areaScaleMult: number;
  readonly cooldownMult: number;
  /** Pre-deduction colorless cube refund; effectiveCubeCost = Math.max(0, baseCubeCost - refundColorlessCube). */
  readonly refundColorlessCube: number;
  readonly effectiveCubeCost: number;
  readonly effectiveMpCost: number;
  readonly effectiveCooldownTicks: number;
  readonly absorbsLegacyExtraHit: boolean;
}

export interface EntityParamSnapshotV36 {
  readonly sourceSkillId: string;
  readonly sourceSlotKey: string;
  readonly damageMode: SkillHitEvent['damageMode'];
  readonly trainingRateSnapshot: number;
  readonly areaScale: number;
  readonly poiseScale: number;
  readonly elementSnapshot: ElementType | null;
  readonly overloadDamageMult: number;
  readonly isShadowReplay: boolean;
  readonly damageScaleOverride: number;
}

export interface SkillCastModifierHookV36 {
  readonly genericTpLevel?: 3|5;
  readonly id: string;
  readonly layer: 'class_passive' | 'tp_morph' | 'chronicle_morph' | 'cp_talisman' | 'weapon_stance';
  readonly targetSkillIds?: readonly string[];
  readonly areaScaleMult?: number;
  readonly cooldownMult?: number;
  readonly mpCostMult?: number;
  readonly refundColorlessCube?: number;
  readonly damageMult?: number;
  readonly poiseMult?: number;
  readonly absorbsLegacyExtraHit?: boolean;
  readonly convertToDetachedField?: UnifiedFieldSpecV36;
  readonly secondaryTriggerOverride?: SecondaryTriggerSpec | null;
  readonly instantBurstOnFirstHit?: boolean;
  readonly fieldSplitSpawnCount?: number;
  readonly fieldMaxInstancesDelta?: number;
  readonly chainCountDelta?: number;
  readonly barrageWavesDelta?: number;
  readonly maxHitsPerTargetDelta?: number;
  readonly compositePhasesOverride?: readonly CompositePhaseSpec[];
  readonly formPatch?: WeaponAndStanceMorphPatchV36;
}

export interface CompileEffectiveCastSkillContext {
  readonly skill: SkillDefinition;
  readonly jobId: PlayableJobId;
  readonly weaponSubType: WeaponSubType;
  readonly weaponRules: number;
  readonly buffs: readonly ActiveBuffInstance[];
  readonly isStudioOverride?: boolean;
  readonly isAirborne?: boolean;
  readonly getResource?: (key: PrimitiveResourceKey) => number;
  readonly baseAreaScale?: number;
  readonly baseMpCost?: number;
  readonly baseCubeCost?: number;
  readonly baseCooldownTicks?: number;
  readonly modifiers?: readonly SkillCastModifierHookV36[];
  readonly updatedSkills?: boolean;
  readonly revisedCasts?: boolean;
  readonly detailedCasts?: boolean;
  readonly revision5Casts?: boolean;
  readonly revision6Casts?: boolean;
  readonly chronicleRefundCube?: number;
}

export interface RecordedShadowEntryV36 {
  skillId: string;
  slotKey: string;
  facing: Facing;
  chargeTierIndex: number;
  areaScale: number;
}

export interface ShadowReplayHitJob {
  id: number;
  castId: number;
  sourceSkillId: string;
  segmentIndex: number;
  x: number;
  y: number;
  facing: Facing;
  areaScale: number;
  damageScale: number;
  executeAtTick: number;
  hit: SkillHitEvent;
  element: ElementType | null;
}

export interface V36PersistedFieldSnapshot {
  id: number;
  castId: number;
  castTick: number;
  sourceSkillId: string;
  sourceSlotKey: string;
  spec: UnifiedFieldSpecV36;
  areaScale: number;
  facing: Facing;
  x: number;
  y: number;
  x2: number;
  y2: number;
  z: number;
  radiusPx: number;
  ageTicks: number;
  remainingTicks: number;
  durationTicks: number;
  /** Relative phase ticks until next pulse (`Math.max(0, nextPulseTick - currentTick)`). */
  nextPulseRemainingTicks: number;
  attackCycleIndex: number;
  attackCycleCdTicks: number;
  droneForm: DroneForm;
  droneExtendedOnce: boolean;
  frenzyRemainingTicks: number;
  frenzyPeriodMult: number;
  frenzySpeedMult: number;
  whipBuffTicks: number;
  whipPeriodMult: number;
  whipDamageMult: number;
  countdownRemainingTicks: number;
  isShadowReplay: boolean;
  damageScaleOverride: number;
  maxPulsesBudget: number;
  pulsesDelivered: number;
  recordedSkills: RecordedShadowEntryV36[];
  replayCursor: number;
  paramSnapshot?: EntityParamSnapshotV36;
}

export interface V36PersistedSecondaryTriggerSnapshot {
  id: number;
  castId: number;
  specId: string;
  sourceSkillId: string;
  sourceSlotKey: string;
  spec: SecondaryTriggerSpec;
  armedTick: number;
  minTriggerRemainingTicks: number;
  remainingWindowTicks: number;
  remainingTriggers: number;
  boundEntityId: number;
  boundTargetUid: number;
  armedX: number;
  armedY: number;
  facing: Facing;
  areaScale: number;
  isShadowReplay: boolean;
  replayAutoOnly: boolean;
  /** Charge tier damage multiplier captured on release / Six Paths replay (e.g. Kunoichi 6-seal 1.25x). */
  chargeDamageMult?: number;
  paramSnapshot?: EntityParamSnapshotV36;
}

export interface V36SkillPrimitiveCrossRoomSnapshot {
  nextCastId: number;
  nextEntityId: number;
  activeFields: V36PersistedFieldSnapshot[];
  secondaryTriggers: V36PersistedSecondaryTriggerSnapshot[];
  summonsHoldFire: boolean;
  summonsHoldRemainingTicks?: number;
}

// ============================================================================
// Discrete Events & Read-Only Render Snapshots (WS-E Contract · Zero charge_tick)
// ============================================================================

export type PrimitiveEventType =
  | 'charge_tier_up'
  | 'rekka_stage'
  | 'grab_confirm'
  | 'grab_cannon'
  | 'projectile_spawn'
  | 'projectile_reflect'
  | 'field_spawn'
  | 'field_pulse'
  | 'shadow_replay_cast'
  | 'secondary_trigger'
  | 'shadow_clone_overflow';

export interface PrimitiveCombatEvent {
  type: PrimitiveEventType;
  tick: number;
  castId: number;
  skillId: string;
  slotKey: string;
  x: number;
  y: number;
  z: number;
  facing: Facing;
  vfxType?: string;
  tierIndex?: number;
  tierId?: string;
  stageIndex?: number;
  totalStages?: number;
  turned?: boolean;
  targetUid?: number;
  radiusPx?: number;
  entityId?: number;
  text?: string;
}

export interface ChannelStateSnapshot {
  active: boolean;
  phase: ChannelPhase;
  elapsedTicks: number;
  minLoopTicks: number;
  maxLoopTicks: number;
  tapLevel: number;
  vfxType: string;
  /** Actual emission count and age, held on hitstop. */
  pulses?: number;
  aimHigh?: boolean;
  pulseAge?: number;
  period?: number;
  finisherFired?: boolean;
}

export interface ProjectileColumnVisualSnapshot {
  index: number;
  x: number;
  y: number;
  ageTicks: number;
  durationTicks: number;
  halfW: number;
  halfY: number;
}

export interface BarrageDropVisualSnapshot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly groundY: number;
  readonly phase: 'telegraph' | 'falling' | 'impact';
}

export interface ArraySatelliteVisualSnapshot {
  readonly angleRad: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly mode: 'orbit' | 'volley';
}

export interface ShadowReplayVisualSnapshot {
  readonly poseClip: number;
  readonly facing: Facing;
  readonly chargeTierIndex: number;
  readonly tintHex: number;
}

export interface ProjectileVisualSnapshot {
  id: number;
  castId: number;
  skillId: string;
  shape: ProjectileShape;
  /** Optional V36 logical projectile shape ('falling_barrage' | 'floating_array') for V36 consumers. */
  shapeV36?: ProjectileShapeV36;
  vfxType: string;
  tierRow: 'instant' | 'charged';
  tierIndex: number;
  /** Alias of tierIndex matching WS-E ProjectileArtLayer contract. */
  tier: number;
  facing: Facing;
  x: number;
  y: number;
  z: number;
  bounds: AABB3D;
  ageTicks: number;
  lifeTicks: number;
  /** Alias of lifeTicks matching WS-E ProjectileArtLayer contract. */
  totalTicks: number;
  columnIndex: number;
  columnCount: number;
  columns?: readonly ProjectileColumnVisualSnapshot[];
  barrageDrops?: readonly BarrageDropVisualSnapshot[];
  arraySatellites?: readonly ArraySatelliteVisualSnapshot[];
  reflected: boolean;
  /** V36 (WS-0 #8): Creation-time Spitfire Overcharge snapshot (never retroactively mutated). */
  elementSnapshot?: ElementType | 'neutral' | null;
  overloadDamageMult?: number;
}

export interface FieldVisualSnapshot {
  readonly ridden?: boolean;
  readonly domeIntegrity?: number;
  id: number;
  castId: number;
  skillId: string;
  kind: UnifiedFieldKind;
  /** Optional V36 logical field kind (e.g. 'shadow_clone_finish'). */
  kindV36?: UnifiedFieldKindV36;
  /** Optional active G-Series drone form (1 | 2 | 3) for read-only render projection. */
  droneForm?: DroneForm;
  /** Optional attacking pulse hint for read-only render projection. */
  isAttacking?: boolean;
  /** Optional 1:1 ActorSheet flame replay hint for shadow_clone_finish / shadow_recorder. */
  shadowReplay?: ShadowReplayVisualSnapshot;
  /** Render-layer shape matching WS-E FieldArtLayer ('circle' | 'ellipse' | 'rect'). */
  shape: 'circle' | 'ellipse' | 'rect';
  /** Original logical field shape ('circle' | 'line' | 'cone'). */
  fieldShape: UnifiedFieldShape;
  dedupeKey: string;
  vfxType: string;
  team: 'player' | 'enemy';
  facing: Facing;
  x: number;
  y: number;
  x2: number;
  y2: number;
  z: number;
  radiusPx: number;
  /** Alias of radiusPx matching WS-E FieldArtLayer contract. */
  radius: number;
  bounds: AABB3D;
  ageTicks: number;
  remainingTicks: number;
  durationTicks: number;
  /** Alias of durationTicks matching WS-E FieldArtLayer contract. */
  totalTicks: number;
  element: ElementType | null;
}

export interface CastVisualSnapshot {
  sheathe?: { age:number; offset:number };
  active: boolean;
  castId: number;
  skillId: string | null;
  slotKey: string | null;
  chargeRatio: number;
  chargeTier: number;
  chargeTierId: string | null;
  chargeVfxType: string | null;
  rekkaStageIndex: number;
  rekkaStageTick: number;
  rekkaTotalStages: number;
  rekkaWindowTicks: number;
  rekkaTurned: boolean;
  channelState: ChannelStateSnapshot | null;
  grabAnchor: GrabAnchorSnapshot | null;
  /** Normalized hold clock for a confirmed grab while the main timeline is paused. */
  grabProgress?: number;
  grabbedTargetUid: number | null;
  aimReticle?: ChargeAimVisualSnapshot | null;
  airCast?: AirCastVisualSnapshot | null;
}

// ============================================================================
// Engine-Agnostic Adapter Interface (Shared by CombatSimulation & DungeonRunEngine)
// ============================================================================

export interface PrimitiveEdgeSnapshot {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
  skillZ: boolean;
  jump: boolean;
  space: boolean;
  slots: Record<string, boolean>;
}

export interface PrimitiveActorRef extends Vec3 {
  readonly rawSkillTick?: number;
  readonly activeSkill?: SkillDefinition|null;
  facing: Facing;
  state: ActionState;
  hp: number;
  maxHp: number;
  invulnTicks: number;
  vx: number;
  vy: number;
  vz: number;
  buffs: readonly ActiveBuffInstance[];
  immobilized?: boolean;
  moveSpeedPxPerSec?: number;
}

export interface PrimitiveTargetRef extends Vec3 {
  uid: number;
  hp: number;
  maxHp: number;
  invulnTicks: number;
  state: ActionState;
  facing: Facing;
  vx: number;
  vy: number;
  vz: number;
  hitstunTicks: number;
  hurtboxHalfW: number;
  hurtboxHalfY: number;
  hurtboxHeight: number;
  weight: number;
  anchored: boolean;
  tier: 'normal' | 'elite' | 'apc' | 'boss';
  toughnessPhase: 'active' | 'groggy' | 'refill_lock';
  isSuperArmored: boolean;
  lastHitstunByPlayerTick?: number;
  isFrozen?: boolean;
  /** Read-only grab anchor synchronized while target is locked in ActionState='grabbed'. */
  grabAnchor?: GrabAnchorSnapshot | null;
  /** Optional boss/mechanic attackability guard (Agnes eye, Mateka shield, reflect, etc.). */
  untargetable?: boolean;
}

export interface PrimitiveHitRequest {
  silverRound?: boolean;
  castId: number;
  castTick: number;
  sourceSkillId: string;
  sourceSlotKey: string;
  targetUid: number;
  hit: SkillHitEvent;
  worldBox: AABB3D;
  contact: Vec3;
  facing: Facing;
  element: ElementType | null;
  /** V36 (WS-0 #8): Creation-time projectile overload element/multiplier snapshot. */
  elementSnapshot?: ElementType | 'neutral' | null;
  overloadDamageMult?: number;
  overloadDefPenPct?: number;
  /** V36 (WS-2 P1-3): Immutable creation-time parameter snapshot decoupling long-lived entities from 32-entry LRU. */
  paramSnapshot?: EntityParamSnapshotV36;
  damageScaleOverride: number;
  poiseMult: number;
  isPrimaryDirect: boolean;
  isGrabCannon: boolean;
  isProjectile: boolean;
  isFieldPulse: boolean;
  isShadowReplay: boolean;
  label?: string;
}

export interface ProjectileOverloadSnapshot {
  readonly elementSnapshot: ElementType | 'neutral' | null;
  readonly overloadDamageMult: number;
  readonly overloadDefPenPct?: number;
}

export interface PrimitiveHitResult {
  landed: boolean;
  mainDamage: number;
  targetDied?: boolean;
}

export interface SkillPrimitiveEngineAdapter {
  tick: number;
  weaponRules: number;
  walkXMax: number;
  jobId: PlayableJobId;
  weaponSubType: WeaponSubType;
  player: PrimitiveActorRef;
  enemies: readonly PrimitiveTargetRef[];
  getAreaScale: () => number;
  getResource?: (key: PrimitiveResourceKey) => number;
  consumeResource?: (key: PrimitiveResourceKey, count: number) => number;
  isTargetReflective?: (target: PrimitiveTargetRef, skillId: string) => boolean;
  breakFreezeOnGrab?: (target: PrimitiveTargetRef) => boolean;
  resolvePrimitiveHit: (req: PrimitiveHitRequest) => PrimitiveHitResult;
  emitEvent: (ev: PrimitiveCombatEvent) => void;
  /** Deduplicated attribution hook for Discipline seals & MentorLesson without leaking to later casts. */
  onPrimarySkillContact?: (
    castId: number,
    sourceSkillId: string,
    sourceSlotKey: string,
    targetUid: number,
    contact: Vec3,
    castTick?: number,
  ) => void;
  /** Optional callback for Kunoichi Six Paths shadow replay execution (invoked with isShadowReplay=true). */
  replayRecordedSkill?: (
    skillId: string,
    x: number,
    y: number,
    facing: Facing,
    areaScale: number,
  ) => void;
  /** Optional hook to expose live primitive world hitboxes to debug overlay / chronicles matrix. */
  onActiveHitbox?: (box: AABB3D) => void;
  /** Optional hook per projectile step (e.g. pushing explosive corpse bombs via asura_h in dungeon rooms). */
  onProjectileStep?: (skillId: string, box: AABB3D, facing: Facing) => void;
  /** F01 / V26 Warp-Grab lock revalidation & consumption on the first active grab check tick. */
  consumeWarpGrabLock?: (
    checkBox: AABB3D,
    skill: SkillDefinition,
    hit: SkillHitEvent,
  ) => { targetUid: number; snapX: number; snapY: number } | null;
  /** Emit legacy-compatible warp-grab snap event + floating text ('扯技吸附!'). */
  onWarpGrabSnap?: (targetUid: number, snapX: number, snapY: number) => void;
  /** V36 (WS-0 #8): Capture creation-time overload element/damage snapshot when spawning projectiles. */
  getCastOverloadSnapshot?: (skillId: string) => ProjectileOverloadSnapshot | null;
  /** V36 (WS-2): Deterministic combat PRNG float in [0, 1) (wired to rng.combat.nextFloat()). */
  nextCombatRandom?: () => number;
  /** V36 (WS-2): Current logical viewport bounds for ChargeAimSpec.clampToViewport. */
  viewport?: { left: number; right: number };
  /** V36 (WS-2): Freeze creation-time entity parameter snapshot (survives >32 casts & room reloads). */
  captureEntityParamSnapshot?: (
    skill: Pick<SkillDefinition, 'id' | 'slotKey'>,
    meta: {
      damageMode: SkillHitEvent['damageMode'];
      areaScale: number;
      poiseScale: number;
      element: ElementType | null;
      isShadowReplay: boolean;
      damageScaleOverride: number;
    },
  ) => EntityParamSnapshotV36;
  /** V36 (WS-2 P1-4): True when Kunoichi 2nd Awakening passive unlocks max-seal replay & 0.75 damageScale. */
  hasKunoichiSecondAwakening?: () => boolean;
  /** V36 (WS-2 P1-4): Resolve a SkillDefinition by skillId for full primitive shadow replay. */
  lookupSkillById?: (skillId: string) => SkillDefinition | undefined;
  /** V36 (WS-2): Synchronize Mechanic G-Series drone form & extended flag back to profession state. */
  onMechanicDroneFormSync?: (form: DroneForm, extendedOnce: boolean) => void;
  /** V36 (WS-2): Optional notification when a SecondaryTriggerSpec fires. */
  onSecondaryTriggerConsumed?: (ev: {
    specId: string;
    sourceSkillId: string;
    effect: SecondaryTriggerEffect;
    x: number;
    y: number;
    facing?: Facing;
    text?: string;
    vfxType?: string;
  }) => void;
  /** V36 (WS-2): Optional notification when a single-track Mechanic robot detonates (contact/timeout/manual). */
  onFieldDetonated?: (ev: {
    skillId: string;
    x: number;
    y: number;
    damage: number;
    areaScale: number;
  }) => void;
}

// ============================================================================
// Validation & Integrity Helpers (C0)
// ============================================================================

function isFinitePositive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

function isFiniteNonNeg(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

function validateHitEvent(prefix: string, hit: SkillHitEvent, maxTicks: number, errors: string[]): void {
  if (hit.activeTicks[0] < 0 || hit.activeTicks[0] > hit.activeTicks[1]) {
    errors.push(`${prefix}: invalid activeTicks [${hit.activeTicks[0]}, ${hit.activeTicks[1]}]`);
  }
  if (maxTicks > 0 && hit.activeTicks[1] > maxTicks) {
    errors.push(`${prefix}: activeTicks end ${hit.activeTicks[1]} exceeds stage totalTicks ${maxTicks}`);
  }
  if (hit.hitbox.x[0] >= hit.hitbox.x[1]) errors.push(`${prefix}: hitbox.x must satisfy xMin < xMax`);
  if (hit.hitbox.y[0] >= hit.hitbox.y[1]) errors.push(`${prefix}: hitbox.y must satisfy yMin < yMax`);
  if (hit.hitbox.z[0] >= hit.hitbox.z[1]) errors.push(`${prefix}: hitbox.z must satisfy zMin < zMax`);
  if (!isFiniteNonNeg(hit.percentValue) || !isFiniteNonNeg(hit.fixedValue)) {
    errors.push(`${prefix}: damage values must be finite non-negative`);
  }
}

function validateProjectileSpec(
  prefix: string,
  proj: ProjectileWaveSpec | ProjectileWaveSpecV36,
  errors: string[],
): void {
  if (!isFinitePositive(proj.halfW) || !isFinitePositive(proj.halfY) || !isFinitePositive(proj.height)) {
    errors.push(`${prefix}: halfW/halfY/height must be positive`);
  }
  if (!isFiniteNonNeg(proj.speedX) || !Number.isFinite(proj.accelX) || !isFiniteNonNeg(proj.minSpeedX)) {
    errors.push(`${prefix}: speedX/accelX/minSpeedX must be finite (speed/min >= 0)`);
  }
  if (proj.accelX < 0 && proj.minSpeedX > proj.speedX) {
    errors.push(`${prefix}: minSpeedX (${proj.minSpeedX}) exceeds initial speedX (${proj.speedX})`);
  }
  if (!isFinitePositive(proj.lifeTicks)) errors.push(`${prefix}: lifeTicks must be > 0`);
  if (!Number.isInteger(proj.perTargetHitIntervalTicks) || proj.perTargetHitIntervalTicks < 1) {
    errors.push(`${prefix}: perTargetHitIntervalTicks must be integer >= 1`);
  }
  if (!Number.isInteger(proj.maxHitsPerTarget) || proj.maxHitsPerTarget < 1) {
    errors.push(`${prefix}: maxHitsPerTarget must be integer >= 1`);
  }
  if (proj.growthPerTick) {
    if (!isFiniteNonNeg(proj.growthPerTick.halfW) || !isFiniteNonNeg(proj.growthPerTick.halfY)) {
      errors.push(`${prefix}: growthPerTick values must be finite >= 0`);
    }
  }
  if (proj.shape === 'ground_column_chain') {
    if (!isFinitePositive(proj.chainStepPx)) {
      errors.push(`${prefix}: ground_column_chain requires chainStepPx > 0`);
    }
    if (typeof proj.chainCount !== 'number' || !Number.isInteger(proj.chainCount) || proj.chainCount < 1) {
      errors.push(`${prefix}: ground_column_chain requires integer chainCount >= 1`);
    }
    if (
      proj.chainIntervalTicks !== undefined &&
      (!Number.isInteger(proj.chainIntervalTicks) || proj.chainIntervalTicks < 1)
    ) {
      errors.push(`${prefix}: chainIntervalTicks must be integer >= 1`);
    }
  } else if (proj.shape === 'falling_barrage') {
    const fb = (proj as ProjectileWaveSpecV36).fallingBarrage;
    if (!fb) {
      errors.push(`${prefix}: falling_barrage requires fallingBarrage spec`);
    } else {
      if (!Number.isInteger(fb.waveCount) || fb.waveCount < 1) errors.push(`${prefix}.fallingBarrage.waveCount must be >= 1`);
      if (!Number.isInteger(fb.projectilesPerWave) || fb.projectilesPerWave < 1) {
        errors.push(`${prefix}.fallingBarrage.projectilesPerWave must be >= 1`);
      }
      if (!Number.isInteger(fb.waveIntervalTicks) || fb.waveIntervalTicks < 1) {
        errors.push(`${prefix}.fallingBarrage.waveIntervalTicks must be >= 1`);
      }
      if (!isFinitePositive(fb.spawnZ) || !isFinitePositive(fb.fallVz)) {
        errors.push(`${prefix}.fallingBarrage.spawnZ and fallVz must be > 0`);
      }
      if (!isFinitePositive(fb.impactRadiusPx)) {
        errors.push(`${prefix}.fallingBarrage.impactRadiusPx must be > 0`);
      }
      if (
        fb.maxHitsPerTargetAcrossWaves !== undefined &&
        (!Number.isInteger(fb.maxHitsPerTargetAcrossWaves) || fb.maxHitsPerTargetAcrossWaves < 1)
      ) {
        errors.push(`${prefix}.fallingBarrage.maxHitsPerTargetAcrossWaves must be integer >= 1`);
      }
    }
  } else if (proj.shape === 'floating_array') {
    const fa = (proj as ProjectileWaveSpecV36).floatingArray;
    if (!fa) {
      errors.push(`${prefix}: floating_array requires floatingArray spec`);
    } else {
      if (!Number.isInteger(fa.bladeCount) || fa.bladeCount < 1) errors.push(`${prefix}.floatingArray.bladeCount must be >= 1`);
      if (!Number.isInteger(fa.autoFireIntervalTicks) || fa.autoFireIntervalTicks < 1) {
        errors.push(`${prefix}.floatingArray.autoFireIntervalTicks must be >= 1`);
      }
      if (!Number.isInteger(fa.autoFireCountPerPulse) || fa.autoFireCountPerPulse < 1) {
        errors.push(`${prefix}.floatingArray.autoFireCountPerPulse must be >= 1`);
      }
      if (!isFinitePositive(fa.homingSpeedPxPerSec) || !isFinitePositive(fa.homingRangePx)) {
        errors.push(`${prefix}.floatingArray.homingSpeedPxPerSec and homingRangePx must be > 0`);
      }
      if (
        fa.perTargetMaxHitsAcrossArray !== undefined &&
        (!Number.isInteger(fa.perTargetMaxHitsAcrossArray) || fa.perTargetMaxHitsAcrossArray < 1)
      ) {
        errors.push(`${prefix}.floatingArray.perTargetMaxHitsAcrossArray must be integer >= 1`);
      }
    }
  } else if (!isFinitePositive(proj.maxDistancePx)) {
    errors.push(`${prefix}: moving projectile requires maxDistancePx > 0`);
  }
}

function validateRekkaStage(prefix: string, stage: RekkaStageSpec, errors: string[]): void {
  if (!Number.isInteger(stage.totalTicks) || stage.totalTicks < 1) {
    errors.push(`${prefix}: totalTicks must be integer >= 1`);
  }
  if (
    stage.inputWindow[0] < 0 ||
    stage.inputWindow[0] > stage.inputWindow[1] ||
    stage.inputWindow[1] > stage.totalTicks
  ) {
    errors.push(`${prefix}: invalid inputWindow [${stage.inputWindow[0]}, ${stage.inputWindow[1]}]`);
  }
  if (stage.cancelOutWindow) {
    if (
      stage.cancelOutWindow[0] < 0 ||
      stage.cancelOutWindow[0] > stage.cancelOutWindow[1] ||
      stage.cancelOutWindow[1] > stage.totalTicks
    ) {
      errors.push(`${prefix}: invalid cancelOutWindow`);
    }
  }
  if (stage.superArmorTicks) {
    if (
      stage.superArmorTicks[0] < 0 ||
      stage.superArmorTicks[0] > stage.superArmorTicks[1] ||
      stage.superArmorTicks[1] > stage.totalTicks
    ) {
      errors.push(`${prefix}: invalid superArmorTicks`);
    }
  }
  validateHitEvent(`${prefix}.hit`, stage.hit, stage.totalTicks, errors);
}

function morphsCanCoexist(a: WeaponAndStanceMorph, b: WeaponAndStanceMorph): boolean {
  if (a.whenWeapon && b.whenWeapon) {
    const overlap = a.whenWeapon.some((w) => b.whenWeapon!.includes(w));
    if (!overlap) return false;
  }
  if (a.whenFormId && b.whenFormId && a.whenFormId !== b.whenFormId) {
    return false;
  }
  return true;
}

/** Validate any SkillFormSpec against strict C0 structural, timing, and anti-conflict invariants. */
export function validateSkillFormSpec(
  spec: SkillFormSpec,
  skill?: Pick<SkillDefinition, 'id' | 'timeline'>,
): string[] {
  const errors: string[] = [];

  if (spec.charge) {
    const c = spec.charge;
    if (!Number.isInteger(c.maxTicks) || c.maxTicks <= 0) {
      errors.push('charge.maxTicks must be integer > 0');
    }
    if (!Number.isInteger(c.holdAtRawTick) || c.holdAtRawTick < 0) {
      errors.push('charge.holdAtRawTick must be integer >= 0');
    }
    const firstHitTick = skill?.timeline.hits[0]?.activeTicks[0];
    if (firstHitTick !== undefined && c.holdAtRawTick >= firstHitTick) {
      errors.push(`charge.holdAtRawTick (${c.holdAtRawTick}) must precede first hit (${firstHitTick})`);
    }
    if (!Number.isFinite(c.moveSpeedMult) || c.moveSpeedMult < 0 || c.moveSpeedMult > 1.5) {
      errors.push('charge.moveSpeedMult must be within [0, 1.5]');
    }
    if (!c.tiers.length) {
      errors.push('charge.tiers must be non-empty');
    } else {
      if (c.tiers[0].minTicks !== 0) {
        errors.push('charge.tiers[0].minTicks must start at 0');
      }
      for (let i = 0; i < c.tiers.length; i++) {
        const t = c.tiers[i];
        if (!Number.isInteger(t.minTicks) || t.minTicks < 0 || t.minTicks > c.maxTicks) {
          errors.push(`charge.tiers[${i}].minTicks (${t.minTicks}) out of [0, ${c.maxTicks}]`);
        }
        if (i > 0 && t.minTicks <= c.tiers[i - 1].minTicks) {
          errors.push(`charge.tiers[${i}].minTicks must strictly increase`);
        }
        if (!isFinitePositive(t.damageMult) || !isFinitePositive(t.scaleX) || !isFinitePositive(t.scaleY)) {
          errors.push(`charge.tiers[${i}] damageMult/scaleX/scaleY must be > 0`);
        }
        if (t.consumeResource && (!Number.isInteger(t.consumeResource.maxCount) || t.consumeResource.maxCount < 1)) {
          errors.push(`charge.tiers[${i}].consumeResource.maxCount must be integer >= 1`);
        }
        if (t.overrideProjectile && spec.projectile) {
          validateProjectileSpec(
            `charge.tiers[${i}].overrideProjectile`,
            { ...spec.projectile, ...t.overrideProjectile },
            errors,
          );
        }
      }
    }
  }

  if (spec.projectile) {
    validateProjectileSpec('projectile', spec.projectile, errors);
  }

  if (spec.rekka) {
    if (!spec.rekka.stages.length) {
      errors.push('rekka.stages must be non-empty');
    }
    spec.rekka.stages.forEach((st, i) => validateRekkaStage(`rekka.stages[${i}]`, st, errors));
    if (spec.rekka.finisherChoices?.up) {
      validateRekkaStage('rekka.finisherChoices.up', spec.rekka.finisherChoices.up, errors);
    }
    if (spec.rekka.finisherChoices?.down) {
      validateRekkaStage('rekka.finisherChoices.down', spec.rekka.finisherChoices.down, errors);
    }
  }

  if (spec.channel) {
    const ch = spec.channel;
    if (!Number.isInteger(ch.startupTicks) || ch.startupTicks < 0) errors.push('channel.startupTicks must be >= 0');
    if (!Number.isInteger(ch.loopPeriodTicks) || ch.loopPeriodTicks < 1) {
      errors.push('channel.loopPeriodTicks must be >= 1');
    }
    if (!Number.isInteger(ch.minLoopTicks) || ch.minLoopTicks < 0) errors.push('channel.minLoopTicks must be >= 0');
    if (!Number.isInteger(ch.maxLoopTicks) || ch.maxLoopTicks < ch.minLoopTicks || ch.maxLoopTicks < 1) {
      errors.push('channel.maxLoopTicks must be >= max(1, minLoopTicks)');
    }
    if (!isFiniteNonNeg(ch.moveSpeedMult)) errors.push('channel.moveSpeedMult must be >= 0');
    if (!Number.isFinite(ch.tapSpeedupCap) || ch.tapSpeedupCap < 1) errors.push('channel.tapSpeedupCap must be >= 1');
    validateHitEvent('channel.loopHit', ch.loopHit, 0, errors);
    if (ch.finisherHit) validateHitEvent('channel.finisherHit', ch.finisherHit, ch.finisherTicks ?? 0, errors);
  }

  if (spec.grabSeq) {
    const g = spec.grabSeq;
    if (g.checkTicks[0] < 0 || g.checkTicks[0] > g.checkTicks[1]) {
      errors.push('grabSeq.checkTicks invalid');
    }
    if (!isFinitePositive(g.warpRangePx)) errors.push('grabSeq.warpRangePx must be > 0');
    if (!Number.isInteger(g.onGrabInvulnTicks) || g.onGrabInvulnTicks < 0) {
      errors.push('grabSeq.onGrabInvulnTicks must be >= 0');
    }
    if (!Number.isInteger(g.holdDurationTicks) || g.holdDurationTicks < 1) {
      errors.push('grabSeq.holdDurationTicks must be >= 1');
    }
    if (!g.targetPath.length) {
      errors.push('grabSeq.targetPath must be non-empty');
    } else {
      for (let i = 0; i < g.targetPath.length; i++) {
        const kf = g.targetPath[i];
        if (kf.tick < 0 || kf.tick > g.holdDurationTicks) {
          errors.push(`grabSeq.targetPath[${i}].tick (${kf.tick}) out of [0, ${g.holdDurationTicks}]`);
        }
        if (i > 0 && kf.tick <= g.targetPath[i - 1].tick) {
          errors.push(`grabSeq.targetPath[${i}].tick must strictly increase`);
        }
      }
    }
    validateHitEvent('grabSeq.releaseHit', g.releaseHit, 0, errors);
    validateHitEvent('grabSeq.grabCannonFallback', g.grabCannonFallback, 0, errors);
  }

  if (spec.field) {
    const f = spec.field;
    if (!f.dedupeKey.trim()) errors.push('field.dedupeKey must be non-empty');
    if (!Number.isInteger(f.maxInstancesSameKind) || f.maxInstancesSameKind < 1) {
      errors.push('field.maxInstancesSameKind must be integer >= 1');
    }
    if (!isFinitePositive(f.radiusPx)) errors.push('field.radiusPx must be > 0');
    if (!Number.isInteger(f.durationTicks) || f.durationTicks < 1) errors.push('field.durationTicks must be >= 1');
    if (!Number.isInteger(f.pulsePeriodTicks) || f.pulsePeriodTicks < 1) {
      errors.push('field.pulsePeriodTicks must be >= 1');
    }
    if (f.kind === 'shadow_recorder' && (!f.maxRecordedSkills || f.maxRecordedSkills < 1)) {
      errors.push('field.shadow_recorder requires maxRecordedSkills >= 1');
    }
  }

  if (spec.morphs) {
    for (let i = 0; i < spec.morphs.length; i++) {
      const m = spec.morphs[i];
      if (!m.id.trim()) errors.push(`morphs[${i}].id must be non-empty`);
      if ('morphs' in (m.patch as Record<string, unknown>) && (m.patch as Record<string, unknown>).morphs !== undefined) {
        errors.push(`morphs[${i}].patch must not self-nest morphs`);
      }
      if (m.patch.rekkaAppendStages) {
        m.patch.rekkaAppendStages.forEach((st, j) => validateRekkaStage(`morphs[${i}].rekkaAppendStages[${j}]`, st, errors));
      }
      for (let j = i + 1; j < spec.morphs.length; j++) {
        const other = spec.morphs[j];
        if (!morphsCanCoexist(m, other)) continue;
        const keysA = Object.keys(m.patch) as Array<keyof WeaponAndStanceMorphPatch>;
        for (const k of keysA) {
          if (m.patch[k] !== undefined && other.patch[k] !== undefined) {
            errors.push(`morphs[${m.id}] and morphs[${other.id}] can coexist and double-override "${String(k)}"`);
          }
        }
      }
    }
  }

  return errors;
}

const SUPPORTED_COMPOSITE_SIGNATURES_V36: ReadonlyArray<{
  readonly name: string;
  readonly kinds: readonly CompositePhaseKind[];
  readonly validate: (spec: SkillFormSpecV36, phases: readonly CompositePhaseSpec[], errors: string[]) => void;
}> = [
  {
    name: 'charge+static_hits+projectile',
    kinds: ['charge', 'projectile', 'static_hits'],
    validate: (spec, phases, errors) => {
      if (!spec.keepStaticTimelineHits && !spec.delegation?.keepStaticTimelineHits) {
        errors.push('composite charge+static_hits+projectile requires keepStaticTimelineHits: true');
      }
      const staticPhase = phases.find((p) => p.phaseKind === 'static_hits');
      if (staticPhase && staticPhase.replacesStaticHits) {
        errors.push('composite charge+static_hits+projectile static_hits phase must set replacesStaticHits: false');
      }
    },
  },
  {
    name: 'static_hits+projectile',
    kinds: ['projectile', 'static_hits'],
    validate: (spec, phases, errors) => {
      if (!spec.keepStaticTimelineHits && !spec.delegation?.keepStaticTimelineHits) {
        errors.push('composite static_hits+projectile requires keepStaticTimelineHits: true');
      }
      const staticPhase = phases.find((p) => p.phaseKind === 'static_hits');
      if (staticPhase && staticPhase.replacesStaticHits) {
        errors.push('composite static_hits+projectile static_hits phase must set replacesStaticHits: false');
      }
    },
  },
  {
    name: 'rekka+projectile',
    kinds: ['projectile', 'rekka'],
    validate: (_spec, phases, errors) => {
      const projPhase = phases.find((p) => p.phaseKind === 'projectile');
      if (!projPhase || projPhase.startTrigger !== 'on_rekka_stage_end') {
        errors.push('composite rekka+projectile requires projectile.startTrigger === "on_rekka_stage_end"');
      }
    },
  },
  {
    name: 'charge+channel',
    kinds: ['channel', 'charge'],
    validate: (_spec, phases, errors) => {
      const chPhase = phases.find((p) => p.phaseKind === 'channel');
      if (!chPhase || chPhase.startTrigger !== 'on_charge_release') {
        errors.push('composite charge+channel requires channel.startTrigger === "on_charge_release"');
      }
    },
  },
  {
    name: 'channel+field',
    kinds: ['channel', 'field'],
    validate: (spec, phases, errors) => {
      const fieldPhase = phases.find((p) => p.phaseKind === 'field');
      const trigger=spec.field?.openingPulses?'on_channel_finish':'cast_start';
      if (fieldPhase?.startTrigger !== trigger) {
        errors.push('composite channel+field requires field.startTrigger === "'+trigger+'"');
      }
    },
  },
  {
    name: 'channel+projectile',
    kinds: ['channel', 'projectile'],
    validate: (_spec, phases, errors) => {
      const projPhase = phases.find((p) => p.phaseKind === 'projectile');
      if (!projPhase || projPhase.startTrigger !== 'on_channel_tick') {
        errors.push('composite channel+projectile requires projectile.startTrigger === "on_channel_tick"');
      }
    },
  },
];

/** Collect all structural, composite-phase, budget, and V36 primitive errors without throwing. */
export function collectSkillFormSpecV36Errors(
  skillId: string,
  spec: SkillFormSpecV36,
  skill?: Pick<SkillDefinition, 'id' | 'timeline'>,
): string[] {
  const errors = validateSkillFormSpec(spec as unknown as SkillFormSpec, skill);

  // V36 Charge aim validation
  if (spec.charge?.aim) {
    const aim = spec.charge.aim;
    if (aim.minOffsetX > aim.maxOffsetX) {
      errors.push(`${skillId}: charge.aim.minOffsetX (${aim.minOffsetX}) exceeds maxOffsetX (${aim.maxOffsetX})`);
    }
    if (!isFiniteNonNeg(aim.maxOffsetY) || !isFiniteNonNeg(aim.cursorSpeedPxPerSec) || !isFiniteNonNeg(aim.reticleRadiusPx)) {
      errors.push(`${skillId}: charge.aim distances/speeds must be finite >= 0`);
    }
  }

  // V36 SecondaryTrigger validation
  if (spec.secondaryTrigger) {
    const st = spec.secondaryTrigger;
    if (!st.id.trim()) errors.push(`${skillId}: secondaryTrigger.id must be non-empty`);
    if (st.windowTicks[0] < 0 || st.windowTicks[0] > st.windowTicks[1] || st.windowTicks[1] < 1) {
      errors.push(`${skillId}: secondaryTrigger.windowTicks invalid [${st.windowTicks[0]}, ${st.windowTicks[1]}]`);
    }
    if (st.maxTriggers !== undefined && (!Number.isInteger(st.maxTriggers) || st.maxTriggers < 1)) {
      errors.push(`${skillId}: secondaryTrigger.maxTriggers must be integer >= 1`);
    }
    if (st.followupHit) {
      validateHitEvent(`${skillId}:secondaryTrigger.followupHit`, st.followupHit, 0, errors);
    }
  }

  // V36 AirCast validation
  if (spec.airCast) {
    const ac = spec.airCast;
    if (!isFiniteNonNeg(ac.minZ)) errors.push(`${skillId}: airCast.minZ must be >= 0`);
    if (!Number.isInteger(ac.maxPerJump) || ac.maxPerJump < 1) {
      errors.push(`${skillId}: airCast.maxPerJump must be integer >= 1`);
    }
    if (!isFiniteNonNeg(ac.hoverGravityMult)) errors.push(`${skillId}: airCast.hoverGravityMult must be >= 0`);
    if (!Number.isInteger(ac.maxHoverTicks) || ac.maxHoverTicks < 0) {
      errors.push(`${skillId}: airCast.maxHoverTicks must be integer >= 0`);
    }
  }

  // V36 Multi-target Grab validation
  if (spec.grabSeq?.maxGrabTargets !== undefined) {
    if (!Number.isInteger(spec.grabSeq.maxGrabTargets) || spec.grabSeq.maxGrabTargets < 1) {
      errors.push(`${skillId}: grabSeq.maxGrabTargets must be integer >= 1`);
    }
  }

  // V36 UnifiedField validation
  if (spec.field) {
    const f = spec.field;
    if (f.splitSpawnCount !== undefined && (!Number.isInteger(f.splitSpawnCount) || f.splitSpawnCount < 1)) {
      errors.push(`${skillId}: field.splitSpawnCount must be integer >= 1`);
    }
    if (f.countdownTicks !== undefined && (!Number.isInteger(f.countdownTicks) || f.countdownTicks < 1)) {
      errors.push(`${skillId}: field.countdownTicks must be integer >= 1`);
    }
    if (f.explodeRadiusPx !== undefined && !isFinitePositive(f.explodeRadiusPx)) {
      errors.push(`${skillId}: field.explodeRadiusPx must be > 0`);
    }
    if (f.explodeDamageMult !== undefined && !isFinitePositive(f.explodeDamageMult)) {
      errors.push(`${skillId}: field.explodeDamageMult must be > 0`);
    }
    if (f.multiAttackCycle) {
      f.multiAttackCycle.forEach((entry, idx) => {
        if (!entry.id.trim()) errors.push(`${skillId}: field.multiAttackCycle[${idx}].id must be non-empty`);
        if (!Number.isInteger(entry.cooldownTicks) || entry.cooldownTicks < 1) {
          errors.push(`${skillId}: field.multiAttackCycle[${idx}].cooldownTicks must be >= 1`);
        }
        if (!isFinitePositive(entry.rangePx)) {
          errors.push(`${skillId}: field.multiAttackCycle[${idx}].rangePx must be > 0`);
        }
        validateHitEvent(`${skillId}:field.multiAttackCycle[${idx}].hit`, entry.hit, 0, errors);
      });
    }
  }

  // V36 CompositePhaseSpec enforcement (WS-2 §1.2):
  // Any spec configuring >= 2 primary primitives MUST declare compositePhases matching one of the 5 supported combos
  // AND conserve damageBudgetRatio / poiseBudgetRatio sum within 1.0 ± 0.02.
  const keepStatic = Boolean(spec.keepStaticTimelineHits || spec.delegation?.keepStaticTimelineHits);
  const presentPrimaries: CompositePhaseKind[] = [];
  if (keepStatic) presentPrimaries.push('static_hits');
  if (spec.charge) presentPrimaries.push('charge');
  if (spec.rekka) presentPrimaries.push('rekka');
  if (spec.channel) presentPrimaries.push('channel');
  if (spec.grabSeq) presentPrimaries.push('grab');
  if (spec.projectile) presentPrimaries.push('projectile');
  if (spec.field) presentPrimaries.push('field');
  const sortedPrimaries = [...presentPrimaries].sort();
  const isSingleDeliveryChargeWrapper =
    !spec.compositePhases &&
    presentPrimaries.length === 2 &&
    Boolean(spec.charge) &&
    (Boolean(spec.projectile) || Boolean(spec.field)) &&
    !keepStatic &&
    !spec.rekka &&
    !spec.channel &&
    !spec.grabSeq;

  if (
    (!isSingleDeliveryChargeWrapper && presentPrimaries.length >= 2) ||
    (spec.compositePhases && spec.compositePhases.length > 0)
  ) {
    const phases = spec.compositePhases;
    if (!phases || phases.length < 2) {
      errors.push(
        `${skillId}: combining >=2 primary primitives (${sortedPrimaries.join('+')}) requires explicit compositePhases`,
      );
    } else {
      const seenIds = new Set<string>();
      const phaseKinds: CompositePhaseKind[] = [];
      let dmgSum = 0;
      let poiseSum = 0;
      for (let i = 0; i < phases.length; i++) {
        const ph = phases[i]!;
        if (typeof ph.id !== 'string' || !ph.id.trim()) {
          errors.push(`${skillId}: compositePhases[${i}].id must be non-empty`);
        } else if (seenIds.has(ph.id)) {
          errors.push(`${skillId}: duplicate compositePhases id "${ph.id}"`);
        } else {
          seenIds.add(ph.id);
        }
        phaseKinds.push(ph.phaseKind);
        if (!isFiniteNonNeg(ph.damageBudgetRatio) || !isFiniteNonNeg(ph.poiseBudgetRatio)) {
          errors.push(`${skillId}: compositePhases[${i}] budget ratios must be finite >= 0`);
        }
        dmgSum += ph.damageBudgetRatio;
        poiseSum += ph.poiseBudgetRatio;
      }

      const sortedPhaseKinds = [...new Set(phaseKinds)].sort();
      const implicitChargeWrapperInPhases =
        sortedPrimaries.join('+') === 'charge+projectile+static_hits' &&
        sortedPhaseKinds.join('+') === 'projectile+static_hits' &&
        phases.some((p) => p.startTrigger === 'on_charge_release');
      if (!implicitChargeWrapperInPhases && sortedPhaseKinds.join('+') !== sortedPrimaries.join('+')) {
        errors.push(
          `${skillId}: compositePhases kinds (${sortedPhaseKinds.join('+')}) must match configured primitives (${sortedPrimaries.join('+')})`,
        );
      }

      const matched = SUPPORTED_COMPOSITE_SIGNATURES_V36.find(
        (sig) => sig.kinds.join('+') === sortedPrimaries.join('+'),
      );
      if (!matched) {
        errors.push(
          `${skillId}: unsupported composite primitive combination "${sortedPrimaries.join('+')}" (only 5 declared V36 modes are supported)`,
        );
      } else {
        matched.validate(spec, phases, errors);
      }

      if (Math.abs(dmgSum - 1.0) > 0.02) {
        errors.push(
          `${skillId}: compositePhases damageBudgetRatio sum (${dmgSum.toFixed(4)}) must equal 1.0 ± 0.02`,
        );
      }
      if (Math.abs(poiseSum - 1.0) > 0.02) {
        errors.push(
          `${skillId}: compositePhases poiseBudgetRatio sum (${poiseSum.toFixed(4)}) must equal 1.0 ± 0.02`,
        );
      }
    }
  }

  return errors;
}

/**
 * Load-time strict validator for V36 SkillFormSpecV36 (WS-2 §1.2).
 * Throws immediately on undeclared composite primitives, unsupported combos, or budget conservation drift > 0.02.
 */
export function validateSkillFormSpecV36(
  skillId: string,
  spec: SkillFormSpecV36,
  skill?: Pick<SkillDefinition, 'id' | 'timeline'>,
): void {
  const errors = collectSkillFormSpecV36Errors(skillId, spec, skill);
  if (errors.length > 0) {
    throw new Error(`Invalid SkillFormSpecV36 for "${skillId}": ${errors.join('; ')}`);
  }
}

// ============================================================================
// Internal Builders for Concise, Accurate Skill Spec Construction
// ============================================================================

function makeHit(
  activeTicks: [number, number],
  hitbox: RelativeHitbox,
  damageMode: SkillHitEvent['damageMode'],
  percentValue: number,
  fixedValue: number,
  basePoiseDamage: number,
  hitstopMult: number,
  hitstunTicks: number,
  launch: Vec3,
  vfxType: string,
  statusInflict: SkillStatusInflict | null = null,
): SkillHitEvent {
  return {
    activeTicks,
    hitbox,
    damageMode,
    percentValue,
    fixedValue,
    basePoiseDamage,
    hitstopMult,
    hitstunTicks,
    launch,
    statusInflict,
    vfxType,
  };
}

function makeTripleSlashStages(
  perStagePct: [number, number, number],
  poise: [number, number, number],
  dashVxs: [number, number, number],
  damageMode: SkillHitEvent['damageMode'] = 'physical_percent',
  vfx = 'wm_triple_slash_arc',
): RekkaStageSpec[] {
  return [
    {
      totalTicks: 11,
      dashVx: dashVxs[0],
      dashVy: 0,
      yShiftPx: 24,
      allowTurnOnStart: true,
      inputWindow: [5, 10],
      cancelOutWindow: [5, 9],
      superArmorTicks: null,
      hit: makeHit(
        [3, 6],
        { x: [-12, 128], y: [-34, 34], z: [0, 98] },
        damageMode,
        perStagePct[0],
        0,
        poise[0],
        0.78,
        19,
        { x: 110, y: 0, z: 0 },
        vfx,
      ),
    },
    {
      totalTicks: 11,
      dashVx: dashVxs[1],
      dashVy: 0,
      yShiftPx: 24,
      allowTurnOnStart: true,
      inputWindow: [5, 10],
      cancelOutWindow: [5, 9],
      superArmorTicks: null,
      hit: makeHit(
        [3, 6],
        { x: [-12, 134], y: [-36, 36], z: [0, 100] },
        damageMode,
        perStagePct[1],
        0,
        poise[1],
        0.82,
        20,
        { x: 120, y: 0, z: 0 },
        vfx,
      ),
    },
    {
      totalTicks: 13,
      dashVx: dashVxs[2],
      dashVy: 0,
      yShiftPx: 24,
      allowTurnOnStart: true,
      inputWindow: [5, 11],
      cancelOutWindow: [6, 10],
      superArmorTicks: null,
      hit: makeHit(
        [4, 7],
        { x: [-24, 146], y: [-40, 40], z: [0, 122] },
        damageMode,
        perStagePct[2],
        0,
        poise[2],
        1.05,
        24,
        { x: 150, y: 0, z: 340 },
        vfx,
      ),
    },
  ];
}

function makeLowThrustFinisher(
  percentValue: number,
  poise: number,
  damageMode: SkillHitEvent['damageMode'] = 'physical_percent',
  vfx = 'wm_triple_slash_arc',
): RekkaStageSpec {
  return {
    totalTicks: 13,
    dashVx: 390,
    dashVy: 0,
    yShiftPx: 24,
    allowTurnOnStart: true,
    inputWindow: [5, 11],
    cancelOutWindow: [6, 10],
    superArmorTicks: null,
    hit: makeHit(
      [4, 7],
      { x: [-12, 162], y: [-34, 34], z: [0, 88] },
      damageMode,
      percentValue,
      0,
      poise,
      0.95,
      22,
      { x: 210, y: 0, z: 0 },
      vfx,
    ),
  };
}

function makeLightsabreExtraStages(): readonly RekkaStageSpec[] {
  const elec: SkillStatusInflict = { type: 'electrocution', chance: 0.35, basePower: 650 };
  return [
    {
      totalTicks: 10,
      dashVx: 375,
      dashVy: 0,
      yShiftPx: 24,
      allowTurnOnStart: true,
      inputWindow: [4, 9],
      cancelOutWindow: [4, 8],
      superArmorTicks: null,
      hit: makeHit(
        [3, 5],
        { x: [-16, 142], y: [-38, 38], z: [0, 110] },
        'physical_percent',
        260,
        0,
        5,
        0.7,
        18,
        { x: 115, y: 0, z: 40 },
        'wm_lightsabre_arc',
        elec,
      ),
    },
    {
      totalTicks: 12,
      dashVx: 395,
      dashVy: 0,
      yShiftPx: 24,
      allowTurnOnStart: true,
      inputWindow: [5, 10],
      cancelOutWindow: [6, 10],
      superArmorTicks: null,
      hit: makeHit(
        [4, 7],
        { x: [-28, 158], y: [-44, 44], z: [0, 128] },
        'physical_percent',
        360,
        0,
        8,
        1.08,
        24,
        { x: 160, y: 0, z: 365 },
        'wm_lightsabre_arc',
        elec,
      ),
    },
  ];
}

function makeStandardGrabSpec(opts: {
  damageMode: SkillHitEvent['damageMode'];
  pct: number;
  fix: number;
  poise: number;
  holdTicks: number;
  invulnTicks: number;
  vfxRelease: string;
  vfxCannon?: string;
  path: readonly GrabPathKeyframe[];
  checkTicks?: [number, number];
  launch?: Vec3;
  status?: SkillStatusInflict | null;
  shockwaveRadiusPx?: number;
  warpRangePx?: number;
}): GrabSequenceSpec {
  return {
    checkTicks: opts.checkTicks ?? [4, 9],
    warpRangePx: opts.warpRangePx ?? WARP_GRAB_MAX_RANGE_PX,
    startupSuperArmorTicks: [1, 9],
    onGrabInvulnTicks: opts.invulnTicks,
    holdDurationTicks: opts.holdTicks,
    breaksFreezeOnGrab: true,
    targetPath: opts.path,
    releaseHit: makeHit(
      [0, 3],
      { x: [-95, 155], y: [-72, 72], z: [0, 130] },
      opts.damageMode,
      opts.pct,
      opts.fix,
      opts.poise,
      1.2,
      26,
      opts.launch ?? { x: 150, y: 0, z: 290 },
      opts.vfxRelease,
      opts.status ?? null,
    ),
    grabCannonFallback: makeHit(
      [0, 4],
      { x: [0, 135], y: [-52, 52], z: [0, 120] },
      opts.damageMode,
      Math.round(opts.pct * 0.92),
      Math.round(opts.fix * 0.92),
      opts.poise,
      1.15,
      20,
      { x: 90, y: 0, z: 0 },
      opts.vfxCannon ?? 'grab_slam_and_cannon',
      opts.status ?? null,
    ),
    grabCannonPoiseMult: 1.8,
    shockwaveRadiusPx: opts.shockwaveRadiusPx ?? 125,
  };
}

// ============================================================================
// Shared Triple-Slash Spec for Slayer / F.Slayer / Dark Knight step_basic_*
// ============================================================================

const TRIPLE_SLASH_LINEAGES = new Set(['slayer', 'f_slayer', 'dark_knight']);

/**
 * Strictly identify triple-slash skills (D / novice D / lineage-filtered Space step_basic_*).
 * Never hijacks gunner slide, fighter rush, mage orb, priest swing, thief dash, lancer poke, or knight bash.
 */
export function isTripleSlashSkill(skillId: string, jobId?: PlayableJobId): boolean {
  if (skillId === 'wm_triple_slash' || skillId === 'nv_triple_slash') return true;
  if (!skillId.startsWith('step_basic_')) return false;
  const suffixJob = skillId.slice('step_basic_'.length) as PlayableJobId;
  const checkJob = jobId ?? suffixJob;
  const meta = JOB_LABELS_CN[checkJob];
  return Boolean(meta && TRIPLE_SLASH_LINEAGES.has(meta.lineage));
}

export const STEP_BASIC_TRIPLE_SLASH_SPEC: Readonly<SkillFormSpec> = {
  delegation: { tier: 'P0', replacesStaticHits: true },
  rekka: {
    continueTrigger: 'attack_or_slot',
    allowEarlyStop: true,
    aliases: ['Space', 'D'],
    stages: makeTripleSlashStages([210, 210, 250], [7, 7, 10], [255, 265, 280]),
    finisherChoices: {
      down: makeLowThrustFinisher(245, 9),
    },
  },
};

/**
 * Soul Bender 4 Ghost Circles (same-color cap 1 via dedupeKey, different colors coexist freely).
 * Shared by soul_bender_d and G -> X/Z/A/D so D and G->D never spawn duplicate Saya circles.
 */
export const SOUL_BENDER_CIRCLE_SPECS: Readonly<
  Record<'sb_kazan' | 'sb_bremen' | 'sb_rhasa' | 'sb_saya', UnifiedFieldSpec>
> = {
  sb_kazan: {
    kind: 'aura_zone',
    shape: 'circle',
    dedupeKey: 'sb_kazan',
    maxInstancesSameKind: 1,
    radiusPx: 165,
    durationTicks: 240,
    pulsePeriodTicks: 60,
    spawnOffsetX: 72,
    element: 'dark',
    auraMods: { flatStrInt: 220 },
    clearOnRoomExit: true,
    vfxType: 'magic_circle_base',
  },
  sb_bremen: {
    kind: 'aura_zone',
    shape: 'circle',
    dedupeKey: 'sb_bremen',
    maxInstancesSameKind: 1,
    radiusPx: 165,
    durationTicks: 240,
    pulsePeriodTicks: 60,
    spawnOffsetX: 78,
    element: 'dark',
    auraMods: { defPenPct: 0.14, elemResShred: 28 },
    clearOnRoomExit: true,
    vfxType: 'magic_circle_base',
  },
  sb_rhasa: {
    kind: 'hazard_zone',
    shape: 'circle',
    dedupeKey: 'sb_rhasa',
    maxInstancesSameKind: 1,
    radiusPx: 165,
    durationTicks: 240,
    pulsePeriodTicks: 34,
    spawnOffsetX: 80,
    damageMode: 'magical_percent',
    perPulsePercent: 210,
    perPulsePoise: 5,
    element: 'dark',
    statusInflict: { type: 'curse', chance: 0.5, basePower: 180 },
    auraMods: { defPenPct: 0.1 },
    clearOnRoomExit: true,
    vfxType: 'magic_circle_base',
  },
  sb_saya: {
    kind: 'hazard_zone',
    shape: 'circle',
    dedupeKey: 'sb_saya',
    maxInstancesSameKind: 1,
    radiusPx: 165,
    durationTicks: 240,
    pulsePeriodTicks: 32,
    spawnOffsetX: 84,
    damageMode: 'magical_percent',
    perPulsePercent: 260,
    perPulsePoise: 6,
    element: 'ice',
    statusInflict: { type: 'freeze', chance: 0.5, basePower: 0 },
    clearOnRoomExit: true,
    vfxType: 'magic_circle_base',
  },
};

// ============================================================================
// Authoritative V34_SKILL_FORMS Registry (P0 + P1 + P2)
// ============================================================================

export const V34_SKILL_FORMS: Readonly<Record<string, SkillFormSpec>> = {
  // --------------------------------------------------------------------------
  // P0 · Asura Wave System (邪光斩 / 冰刃 / 爆炎 / 鬼印珠)
  // --------------------------------------------------------------------------
  asura_h: {
    delegation: {
      tier: 'P0',
      replacesStaticHits: true,
      replacesLegacyCharge: true,
    },
    // Base JSON fixedValue = 25000, poise = 30.
    // Instant (0..17t): 3 hits * 8333 = 24999 (1.00x); Shura (18..35t): 5 hits * 5900 = 29500 (1.18x);
    // Max Shura (36t): 6 hits * 5625 = 33750 (1.35x) + optional up to 2 seals (+8%/seal).
    charge: {
      holdAtRawTick: 4,
      maxTicks: 36,
      autoReleaseOnMax: false,
      moveSpeedMult: 0,
      chargeVfxType: 'asura_wave_charge',
      tiers: [
        {
          minTicks: 0,
          tierId: 'instant',
          damageMult: 1.0,
          scaleX: 1.0,
          scaleY: 1.0,
          overrideProjectile: {
            speedX: 520,
            accelX: 0,
            minSpeedX: 520,
            maxDistancePx: 390,
            lifeTicks: 50,
            halfW: 52,
            halfY: 88,
            perTargetHitIntervalTicks: 6,
            maxHitsPerTarget: 3,
            pushVx: 110,
            perHitFixed: 8333,
            perHitPoise: 10,
            tierRow: 'instant',
          },
        },
        {
          minTicks: 18,
          tierId: 'shura',
          damageMult: 1.18,
          scaleX: 1.18,
          scaleY: 1.3,
          cueTag: 'asura_shura_wave',
          overrideProjectile: {
            speedX: 420,
            accelX: -120,
            minSpeedX: 240,
            maxDistancePx: 475,
            lifeTicks: 92,
            halfW: 62,
            halfY: 114,
            perTargetHitIntervalTicks: 5,
            maxHitsPerTarget: 5,
            pushVx: 155,
            perHitFixed: 5900,
            perHitPoise: 7,
            tierRow: 'charged',
          },
        },
        {
          minTicks: 36,
          tierId: 'charged',
          damageMult: 1.35,
          scaleX: 1.3,
          scaleY: 1.6,
          cueTag: 'asura_max_shura_wave',
          consumeResource: {
            key: 'asura_seals',
            maxCount: 2,
            bonusDamagePctPerUnit: 0.08,
            bonusScaleYPerUnit: 0.08,
            bonusRangePerUnit: 25,
          },
          overrideProjectile: {
            speedX: 340,
            accelX: -160,
            minSpeedX: 180,
            maxDistancePx: 560,
            lifeTicks: 170,
            halfW: 72,
            halfY: 141,
            perTargetHitIntervalTicks: 5,
            maxHitsPerTarget: 6,
            pushVx: 195,
            perHitFixed: 5625,
            perHitPoise: 6,
            tierRow: 'charged',
          },
        },
      ],
    },
    projectile: {
      shape: 'crescent',
      spawnOffsetX: 36,
      spawnZ: 0,
      spawnAtRawTick: 6,
      speedX: 520,
      accelX: 0,
      minSpeedX: 520,
      maxDistancePx: 390,
      lifeTicks: 50,
      halfW: 52,
      halfY: 88,
      height: 108,
      growthPerTick: { halfW: 0.15, halfY: 0.25 },
      pierce: true,
      perTargetHitIntervalTicks: 6,
      maxHitsPerTarget: 3,
      pushVx: 110,
      pullStrength: 0,
      reflectable: true,
      damageMode: 'magical_fixed',
      perHitPercent: 0,
      perHitFixed: 8333,
      perHitPoise: 10,
      hitstopMult: 0.65,
      hitstunTicks: 22,
      launch: { x: 95, y: 0, z: 85 },
      element: 'light',
      statusInflict: null,
      vfxType: 'asura_wave_crescent',
      tierRow: 'instant',
    },
  },

  asura_d: {
    delegation: { tier: 'P0', replacesStaticHits: true },
    // Base fixedValue = 13200, poise = 18 -> 4 staggered ice columns seamlessly tiling [16..368], 1 crisp eruption per column.
    projectile: {
      shape: 'ground_column_chain',
      spawnOffsetX: 60,
      spawnZ: 0,
      spawnAtRawTick: 6,
      speedX: 0,
      accelX: 0,
      minSpeedX: 0,
      maxDistancePx: 352,
      lifeTicks: 22,
      halfW: 44,
      halfY: 56,
      height: 112,
      pierce: true,
      perTargetHitIntervalTicks: 6,
      maxHitsPerTarget: 1,
      pushVx: 0,
      pullStrength: 0,
      chainStepPx: 88,
      chainCount: 4,
      chainIntervalTicks: 4,
      reflectable: false,
      damageMode: 'magical_fixed',
      perHitPercent: 0,
      perHitFixed: 6600,
      perHitPoise: 9,
      hitstopMult: 0.72,
      hitstunTicks: 22,
      launch: { x: 40, y: 0, z: 95 },
      element: 'ice',
      statusInflict: { type: 'freeze', chance: 0.45, basePower: 0 },
      vfxType: 'asura_ice_columns',
    },
  },

  asura_f: {
    delegation: { tier: 'P0', replacesStaticHits: true },
    // Base fixedValue = 16500, poise = 22 -> 3 staggered volcanic fire pillars across [16..360], 1 crisp eruption per pillar.
    projectile: {
      shape: 'ground_column_chain',
      spawnOffsetX: 68,
      spawnZ: 0,
      spawnAtRawTick: 6,
      speedX: 0,
      accelX: 0,
      minSpeedX: 0,
      maxDistancePx: 344,
      lifeTicks: 24,
      halfW: 52,
      halfY: 64,
      height: 120,
      pierce: true,
      perTargetHitIntervalTicks: 7,
      maxHitsPerTarget: 1,
      pushVx: 0,
      pullStrength: 0,
      chainStepPx: 120,
      chainCount: 3,
      chainIntervalTicks: 5,
      reflectable: false,
      damageMode: 'magical_fixed',
      perHitPercent: 0,
      perHitFixed: 8250,
      perHitPoise: 11,
      hitstopMult: 0.85,
      hitstunTicks: 24,
      launch: { x: 40, y: 0, z: 190 },
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.55, basePower: 220 },
      vfxType: 'asura_fire_columns',
    },
  },

  asura_w: {
    delegation: {
      tier: 'P0',
      replacesStaticHits: true,
      replacesLegacyCharge: true,
      replacesLegacyZone: true,
    },
    // Preserves Mentor AHW charge requirement (charge >= 9t) and Down+W keep-2-seals mechanic.
    charge: {
      holdAtRawTick: 4,
      maxTicks: 42,
      autoReleaseOnMax: false,
      moveSpeedMult: 0,
      chargeVfxType: 'asura_wave_charge',
      retainOnDownHeld: { resourceKey: 'asura_seals', keepMax: 2 },
      tiers: [
        {
          minTicks: 0,
          tierId: 'instant',
          damageMult: 1.0,
          scaleX: 1.0,
          scaleY: 1.0,
        },
        {
          minTicks: 9,
          tierId: 'charged',
          damageMult: 1.22,
          scaleX: 1.15,
          scaleY: 1.22,
          cueTag: 'asura_orb_charged',
          consumeResource: {
            key: 'asura_seals',
            maxCount: 5,
            bonusDamagePctPerUnit: 0.085,
            bonusScaleYPerUnit: 0.05,
            bonusRangePerUnit: 18,
          },
        },
      ],
    },
    projectile: {
      shape: 'orb',
      spawnOffsetX: 44,
      spawnZ: 22,
      spawnAtRawTick: 6,
      speedX: 165,
      accelX: -60,
      minSpeedX: 55,
      maxDistancePx: 410,
      lifeTicks: 115,
      halfW: 56,
      halfY: 72,
      height: 115,
      pierce: true,
      perTargetHitIntervalTicks: 8,
      maxHitsPerTarget: 6,
      pushVx: 0,
      pullStrength: 3.6,
      reflectable: true,
      damageMode: 'magical_fixed',
      perHitPercent: 0,
      perHitFixed: 5667,
      perHitPoise: 6,
      hitstopMult: 0.45,
      hitstunTicks: 18,
      launch: { x: 20, y: 0, z: 45 },
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.35, basePower: 175 },
      vfxType: 'wave_orb_loop',
      tierRow: 'charged',
    },
  },

  // --------------------------------------------------------------------------
  // P0 · Triple Slash / Five-Stage Lightsabre Slash (三段斩 / 五段斩)
  // --------------------------------------------------------------------------
  wm_triple_slash: {
    delegation: { tier: 'P0', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: true,
      aliases: ['D', 'Space'],
      // Base total = 380 + 430 + 610 = 1420%, poise = 8 + 9 + 14 = 31.
      stages: makeTripleSlashStages([380, 430, 610], [8, 9, 14], [335, 355, 375]),
      finisherChoices: {
        down: makeLowThrustFinisher(590, 13),
      },
    },
    morphs: [
      // Pre-combat skillForms.ts compatibility (edge_return=2 stages, edge_cross=armor + rear final hit).
      {
        id: 'wm_triple_form_edge_return',
        whenFormId: 'edge_return',
        patch: {
          rekkaMaxStages: 2,
          rekka: {
            stages: makeTripleSlashStages([575, 575, 0], [10, 11, 0], [205, 215, 0]).slice(0, 2),
          },
        },
      },
      {
        id: 'wm_triple_form_edge_cross',
        whenFormId: 'edge_cross',
        patch: {
          rekkaFinalRearReachPx: 158,
          rekkaFinalSuperArmor: [2, 10],
          damageMult: 1.12,
        },
      },
      // 5-Sword weapon morphs (zero key overlap with formId morphs above).
      {
        id: 'wm_triple_lightsabre',
        whenWeapon: ['lightsabre'],
        patch: {
          rekkaAppendStages: makeLightsabreExtraStages(),
          conserveRekkaBudget: true,
          vfxOverride: 'wm_lightsabre_arc',
          extraHitStatus: { type: 'electrocution', chance: 0.35, basePower: 650 },
        },
      },
      {
        id: 'wm_triple_katana',
        whenWeapon: ['katana'],
        patch: {
          extraHitStatus: { type: 'bleeding', chance: 0.45, basePower: 520 },
        },
      },
      {
        id: 'wm_triple_zanbato',
        whenWeapon: ['zanbato'],
        patch: {
          extraSuperArmor: [2, 10],
          poiseMult: 1.2,
        },
      },
      {
        id: 'wm_triple_bludgeon',
        whenWeapon: ['bludgeon'],
        patch: {
          rekkaFinalHitStatus: { type: 'stun', chance: 0.45, basePower: 0 },
          poiseMult: 1.25,
        },
      },
      {
        id: 'wm_triple_short_sword',
        whenWeapon: ['short_sword'],
        patch: {
          // Baseline crisp 3-stage control explicitly documented for short sword.
        },
      },
    ],
  },

  nv_triple_slash: {
    delegation: { tier: 'P0', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: true,
      aliases: ['D', 'Space'],
      stages: makeTripleSlashStages([210, 210, 250], [7, 7, 10], [255, 265, 280]),
      finisherChoices: {
        down: makeLowThrustFinisher(245, 9),
      },
    },
  },

  // --------------------------------------------------------------------------
  // P1 · Signature Rekka / Charge / Channel / Projectile Skills
  // --------------------------------------------------------------------------
  wm_raging_dragon: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyRepeat: true },
    // 4-stage directional turn Rekka (base total 1150 + 1450 = 2600%, poise 36).
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: true,
      stages: [0, 1, 2, 3].map((idx) => ({
        totalTicks: 11,
        dashVx: 455,
        dashVy: 0,
        yShiftPx: 28,
        allowTurnOnStart: true,
        inputWindow: [4, 10] as [number, number],
        cancelOutWindow: [6, 10] as [number, number],
        superArmorTicks: [1, 10] as [number, number],
        hit: makeHit(
          [3, 7],
          { x: [-30, 195 + idx * 8], y: [-68, 68], z: [0, 120] },
          'physical_percent',
          idx === 3 ? 820 : 593,
          0,
          idx === 3 ? 12 : 8,
          idx === 3 ? 1.05 : 0.72,
          24,
          { x: idx === 3 ? 160 : 85, y: 0, z: idx === 3 ? 300 : 140 },
          'dragon_dash',
          { type: 'electrocution', chance: 0.4, basePower: 1100 },
        ),
      })),
    },
    morphs: [
      {
        id: 'wm_dragon_lightsabre',
        whenWeapon: ['lightsabre'],
        patch: {
          extraHitStatus: { type: 'electrocution', chance: 0.55, basePower: 1200 },
          vfxOverride: 'wm_lightsabre_arc',
        },
      },
      {
        id: 'wm_dragon_katana',
        whenWeapon: ['katana'],
        patch: {
          extraHitStatus: { type: 'bleeding', chance: 0.5, basePower: 820 },
        },
      },
    ],
  },

  wm_charge_crash: {
    delegation: { tier: 'P1', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: false,
      stages: [
        {
          totalTicks: 14,
          dashVx: 320,
          dashVy: 0,
          allowTurnOnStart: false,
          inputWindow: [4, 13],
          superArmorTicks: [1, 13],
          hit: makeHit(
            [4, 10],
            { x: [-10, 128], y: [-42, 42], z: [0, 96] },
            'physical_percent',
            680,
            0,
            18,
            1.1,
            24,
            { x: 150, y: 0, z: 120 },
            'charge_impact',
          ),
        },
        {
          totalTicks: 16,
          dashVx: 90,
          dashVy: 0,
          allowTurnOnStart: false,
          inputWindow: [4, 14],
          cancelOutWindow: [8, 14],
          superArmorTicks: [1, 12],
          hit: makeHit(
            [5, 11],
            { x: [0, 155], y: [-48, 48], z: [0, 145] },
            'physical_percent',
            1180,
            0,
            24,
            1.25,
            26,
            { x: 90, y: 0, z: 540 },
            'upper_arc',
          ),
        },
      ],
    },
    morphs: [
      {
        id: 'wm_charge_zanbato_slam',
        whenWeapon: ['zanbato'],
        patch: {
          rekkaAppendStages: [
            {
              totalTicks: 14,
              dashVx: 40,
              dashVy: 0,
              allowTurnOnStart: false,
              inputWindow: [4, 12],
              superArmorTicks: [1, 11],
              hit: makeHit(
                [5, 10],
                { x: [-40, 195], y: [-76, 76], z: [0, 130] },
                'physical_percent',
                560,
                0,
                16,
                1.3,
                28,
                { x: 130, y: 0, z: 220 },
                'ground_slam',
              ),
            },
          ],
          conserveRekkaBudget: true,
        },
      },
      {
        id: 'wm_charge_bludgeon_quake',
        whenWeapon: ['bludgeon'],
        patch: {
          extraHitStatus: { type: 'stun', chance: 0.55, basePower: 0 },
          poiseMult: 1.28,
        },
      },
    ],
  },

  rg_moving_shot: {
    delegation: { tier: 'P1', replacesStaticHits: true },
    channel: {
      startupTicks: 4,
      loopPeriodTicks: 6,
      minLoopTicks: 18,
      maxLoopTicks: 132,
      sustainMode: 'toggle',
      moveSpeedMult: 0.72,
      allowTurn: true,
      tapAttackFires: true,
      tapSpeedupCap: 1.5,
      cancelOnJump: true,
      loopHit: makeHit(
        [0, 2],
        { x: [18, 470], y: [-44, 44], z: [0, 105] },
        'physical_percent',
        260,
        0,
        4,
        0.35,
        14,
        { x: 45, y: 0, z: 20 },
        'hand_fire_aim',
      ),
      vfxType: 'hand_fire_aim',
    },
  },

  rg_wild_shot: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyRepeat: true },
    channel: {
      startupTicks: 4,
      loopPeriodTicks: 5,
      minLoopTicks: 24,
      maxLoopTicks: 44,
      sustainMode: 'timed',
      moveSpeedMult: 0,
      allowTurn: false,
      tapAttackFires: false,
      tapSpeedupCap: 2.0,
      cancelOnJump: false,
      loopHit: makeHit(
        [0, 2],
        { x: [-250, 250], y: [-120, 120], z: [0, 120] },
        'physical_percent',
        420,
        0,
        6,
        0.32,
        16,
        { x: 30, y: 0, z: 45 },
        'sword_dance_slash',
      ),
      finisherHit: makeHit(
        [0, 4],
        { x: [-260, 260], y: [-125, 125], z: [0, 125] },
        'physical_percent',
        920,
        0,
        14,
        1.1,
        24,
        { x: 150, y: 0, z: 140 },
        'sword_dance_finisher',
      ),
      finisherTicks: 8,
      vfxType: 'sword_dance_slash',
    },
  },

  launcher_d: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyCharge: true },
    charge: {
      holdAtRawTick: 4,
      maxTicks: 24,
      autoReleaseOnMax: false,
      moveSpeedMult: 0,
      tiers: [
        {
          minTicks: 0,
          tierId: 'instant',
          damageMult: 1.0,
          scaleX: 1.0,
          scaleY: 1.0,
          overrideProjectile: {
            halfY: 34,
            perHitPercent: 740,
            maxHitsPerTarget: 2,
            tierRow: 'instant',
          },
        },
        {
          minTicks: 20,
          tierId: 'charged',
          damageMult: 1.32,
          scaleX: 1.15,
          scaleY: 1.85,
          cueTag: 'launcher_laser_charged',
          overrideProjectile: {
            halfY: 64,
            perHitPercent: 651,
            maxHitsPerTarget: 3,
            pushVx: 140,
            tierRow: 'charged',
          },
        },
      ],
    },
    projectile: {
      shape: 'rect',
      spawnOffsetX: 36,
      spawnZ: 28,
      spawnAtRawTick: 6,
      speedX: 1400,
      accelX: 0,
      minSpeedX: 1400,
      maxDistancePx: 540,
      lifeTicks: 24,
      halfW: 110,
      halfY: 34,
      height: 92,
      pierce: true,
      perTargetHitIntervalTicks: 4,
      maxHitsPerTarget: 2,
      pushVx: 90,
      pullStrength: 0,
      reflectable: true,
      damageMode: 'physical_percent',
      perHitPercent: 740,
      perHitFixed: 0,
      perHitPoise: 10,
      hitstopMult: 0.85,
      hitstunTicks: 22,
      launch: { x: 130, y: 0, z: 60 },
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.35, basePower: 180 },
      vfxType: 'laser_beam_sheet',
      tierRow: 'instant',
    },
  },

  launcher_f: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyCharge: true },
    channel: {
      startupTicks: 5,
      loopPeriodTicks: 6,
      minLoopTicks: 18,
      maxLoopTicks: 72,
      sustainMode: 'hold',
      moveSpeedMult: 0.25,
      allowTurn: false,
      tapAttackFires: false,
      tapSpeedupCap: 1.0,
      cancelOnJump: true,
      recoilVx: -18,
      loopHit: makeHit(
        [0, 3],
        { x: [20, 380], y: [-58, 58], z: [0, 108] },
        'physical_percent',
        260,
        0,
        5,
        0.32,
        14,
        { x: 35, y: 0, z: 0 },
        'flamethrower_cone',
        { type: 'burn', chance: 0.35, basePower: 175 },
      ),
      vfxType: 'flamethrower_cone',
    },
  },

  bz_bloody_twister: {
    delegation: { tier: 'P1', replacesStaticHits: true },
    channel: {
      startupTicks: 6,
      loopPeriodTicks: 8,
      minLoopTicks: 12,
      maxLoopTicks: 56,
      sustainMode: 'hold',
      moveSpeedMult: 0,
      allowTurn: false,
      tapAttackFires: false,
      tapSpeedupCap: 1.0,
      cancelOnJump: false,
      pullStrength: 5.5,
      loopHit: makeHit(
        [0, 4],
        { x: [0, 320], y: [-120, 120], z: [0, 130] },
        'physical_fixed',
        0,
        2300,
        5,
        0.35,
        18,
        { x: -120, y: 0, z: 0 },
        'suction_vortex_loop',
        { type: 'bleeding', chance: 0.5, basePower: 2200 },
      ),
      finisherHit: makeHit(
        [0, 6],
        { x: [-40, 270], y: [-115, 115], z: [0, 145] },
        'physical_fixed',
        0,
        24500,
        24,
        1.4,
        30,
        { x: 260, y: 0, z: 300 },
        'blood_slash_mega',
      ),
      finisherTicks: 12,
      vfxType: 'suction_vortex_loop',
    },
  },

  mk_ducking_straight: {
    delegation: { tier: 'P1', replacesStaticHits: true },
    // Independent Ducking Dash / Sway stance entry branching to straight punch / body blow / upper.
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: true,
      stages: [
        {
          totalTicks: 12,
          dashVx: 360,
          dashVy: 0,
          yShiftPx: 20,
          allowTurnOnStart: true,
          inputWindow: [3, 11],
          cancelOutWindow: [4, 10],
          superArmorTicks: [1, 10],
          hit: makeHit(
            [4, 8],
            { x: [6, 142], y: [-36, 36], z: [6, 94] },
            'physical_percent',
            480,
            0,
            10,
            0.9,
            20,
            { x: 145, y: 0, z: 45 },
            'thrust_dash',
          ),
        },
        {
          totalTicks: 12,
          dashVx: 140,
          dashVy: 0,
          allowTurnOnStart: false,
          inputWindow: [4, 10],
          cancelOutWindow: [5, 10],
          superArmorTicks: [1, 8],
          hit: makeHit(
            [3, 7],
            { x: [6, 152], y: [-38, 38], z: [6, 104] },
            'physical_percent',
            560,
            0,
            12,
            1.05,
            22,
            { x: 180, y: 0, z: 90 },
            'punch',
            { type: 'stun', chance: 0.25, basePower: 0 },
          ),
        },
      ],
      finisherChoices: {
        up: {
          totalTicks: 13,
          dashVx: 120,
          dashVy: 0,
          allowTurnOnStart: false,
          inputWindow: [4, 11],
          cancelOutWindow: [5, 10],
          superArmorTicks: [1, 9],
          hit: makeHit(
            [4, 8],
            { x: [6, 136], y: [-36, 36], z: [0, 128] },
            'physical_percent',
            580,
            0,
            14,
            1.1,
            24,
            { x: 95, y: 0, z: 360 },
            'upper_slash',
          ),
        },
        down: {
          totalTicks: 13,
          dashVx: 110,
          dashVy: 0,
          allowTurnOnStart: false,
          inputWindow: [4, 11],
          cancelOutWindow: [5, 10],
          superArmorTicks: [1, 10],
          hit: makeHit(
            [5, 9],
            { x: [0, 168], y: [-48, 48], z: [0, 96] },
            'physical_percent',
            620,
            0,
            16,
            1.15,
            24,
            { x: 190, y: 0, z: 60 },
            'ground_slam',
          ),
        },
      },
    },
  },

  el_lantern_firebomb: {
    delegation: { tier: 'P1', replacesStaticHits: true },
    projectile: {
      shape: 'orb',
      spawnOffsetX: 30,
      spawnZ: 34,
      spawnAtRawTick: 7,
      speedX: 490,
      accelX: 0,
      minSpeedX: 490,
      maxDistancePx: 390,
      lifeTicks: 54,
      halfW: 44,
      halfY: 64,
      height: 110,
      pierce: false,
      perTargetHitIntervalTicks: 6,
      maxHitsPerTarget: 1,
      pushVx: 90,
      pullStrength: 0,
      reflectable: true,
      damageMode: 'magical_percent',
      perHitPercent: 960,
      perHitFixed: 0,
      perHitPoise: 14,
      hitstopMult: 0.9,
      hitstunTicks: 22,
      launch: { x: 110, y: 0, z: 120 },
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.55, basePower: 160 },
      vfxType: 'meteor_rain',
    },
  },

  el_void: {
    delegation: { tier: 'P1', replacesStaticHits: true },
    projectile: {
      shape: 'orb',
      spawnOffsetX: 28,
      spawnZ: 36,
      spawnAtRawTick: 8,
      speedX: 115,
      accelX: -20,
      minSpeedX: 55,
      maxDistancePx: 410,
      lifeTicks: 120,
      halfW: 54,
      halfY: 82,
      height: 120,
      pierce: true,
      perTargetHitIntervalTicks: 12,
      maxHitsPerTarget: 6,
      pushVx: 20,
      pullStrength: 1.8,
      reflectable: true,
      damageMode: 'magical_percent',
      perHitPercent: 340,
      perHitFixed: 0,
      perHitPoise: 5,
      hitstopMult: 0.4,
      hitstunTicks: 16,
      launch: { x: 25, y: 0, z: 45 },
      element: 'dark',
      statusInflict: { type: 'curse', chance: 0.4, basePower: 140 },
      vfxType: 'wave_orb_loop',
    },
  },

  // --------------------------------------------------------------------------
  // P1 · Real Grab Sequences (ActionState='grabbed', Confirm-Only Invuln, 110px Warp)
  // --------------------------------------------------------------------------
  grappler_a: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_fixed',
      pct: 0,
      fix: 8200,
      poise: 24,
      holdTicks: 16,
      invulnTicks: 18,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 46, relY: 0, relZ: 12, angleDeg: 0 },
        { tick: 8, relX: 0, relY: 0, relZ: 74, angleDeg: -115 },
        { tick: 16, relX: -62, relY: 0, relZ: 0, angleDeg: -180 },
      ],
      launch: { x: -110, y: 0, z: 260 },
    }),
  },

  grappler_s: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_fixed',
      pct: 0,
      fix: 9800,
      poise: 24,
      holdTicks: 18,
      invulnTicks: 20,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 48, relY: 0, relZ: 18, angleDeg: 0 },
        { tick: 9, relX: 32, relY: 0, relZ: 68, angleDeg: 65 },
        { tick: 18, relX: 92, relY: 0, relZ: 0, angleDeg: 135 },
      ],
      launch: { x: 165, y: 0, z: 240 },
    }),
  },

  grappler_d: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_fixed',
      pct: 0,
      fix: 13200,
      poise: 26,
      holdTicks: 14,
      invulnTicks: 16,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 44, relY: 0, relZ: 8, angleDeg: 0 },
        { tick: 14, relX: 54, relY: 0, relZ: 0, angleDeg: 45 },
      ],
      launch: { x: 40, y: 0, z: 0 },
      status: { type: 'stun', chance: 0.75, basePower: 0 },
    }),
  },

  grappler_h: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_fixed',
      pct: 0,
      fix: 25000,
      poise: 30,
      holdTicks: 18,
      invulnTicks: 20,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 48, relY: 0, relZ: 16, angleDeg: 0 },
        { tick: 10, relX: 64, relY: 0, relZ: 54, angleDeg: 90 },
        { tick: 18, relX: 78, relY: 0, relZ: 0, angleDeg: 170 },
      ],
      launch: { x: 190, y: 0, z: 260 },
      status: { type: 'stun', chance: 0.5, basePower: 175 },
    }),
  },

  grappler_q: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    // 螺旋彗星落: airborne rise + spiral slam!
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_fixed',
      pct: 0,
      fix: 28000,
      poise: 32,
      holdTicks: 24,
      invulnTicks: 26,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 46, relY: 0, relZ: 20, angleDeg: 0 },
        { tick: 8, relX: 54, relY: 0, relZ: 138, angleDeg: 140 },
        { tick: 16, relX: 64, relY: 0, relZ: 112, angleDeg: 270 },
        { tick: 24, relX: 74, relY: 0, relZ: 0, angleDeg: 360 },
      ],
      launch: { x: 160, y: 0, z: 310 },
      status: { type: 'stun', chance: 0.55, basePower: 175 },
      shockwaveRadiusPx: 160,
    }),
  },

  grappler_w: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    // 地狱摇篮: multi-spin cradle slam!
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_fixed',
      pct: 0,
      fix: 34000,
      poise: 36,
      holdTicks: 26,
      invulnTicks: 28,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 44, relY: 0, relZ: 24, angleDeg: 0 },
        { tick: 7, relX: 28, relY: 0, relZ: 120, angleDeg: 180 },
        { tick: 14, relX: 56, relY: 0, relZ: 142, angleDeg: 360 },
        { tick: 20, relX: 38, relY: 0, relZ: 96, angleDeg: 540 },
        { tick: 26, relX: 68, relY: 0, relZ: 0, angleDeg: 720 },
      ],
      launch: { x: 180, y: 0, z: 330 },
      status: { type: 'stun', chance: 0.6, basePower: 175 },
      shockwaveRadiusPx: 170,
    }),
  },

  grappler_e: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    // 裂石破天: meteoric plunge + massive ground shockwave!
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_fixed',
      pct: 0,
      fix: 48000,
      poise: 42,
      holdTicks: 28,
      invulnTicks: 30,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 48, relY: 0, relZ: 28, angleDeg: 0 },
        { tick: 10, relX: 58, relY: 0, relZ: 158, angleDeg: 180 },
        { tick: 20, relX: 82, relY: 0, relZ: 110, angleDeg: 315 },
        { tick: 28, relX: 98, relY: 0, relZ: 0, angleDeg: 360 },
      ],
      launch: { x: 220, y: 0, z: 360 },
      status: { type: 'stun', chance: 0.7, basePower: 175 },
      shockwaveRadiusPx: 210,
    }),
  },

  wm_wave_wheel: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_percent',
      pct: 1460,
      fix: 0,
      poise: 48,
      holdTicks: 18,
      invulnTicks: 22,
      vfxRelease: 'wave_burst',
      checkTicks: [6, 10],
      path: [
        { tick: 0, relX: 56, relY: 0, relZ: 22, angleDeg: 0 },
        { tick: 9, relX: 58, relY: 0, relZ: 68, angleDeg: 180 },
        { tick: 18, relX: 62, relY: 0, relZ: 42, angleDeg: 360 },
      ],
      launch: { x: 220, y: 0, z: 340 },
      shockwaveRadiusPx: 155,
    }),
  },

  nv_wave_wheel: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_percent',
      pct: 920,
      fix: 0,
      poise: 44,
      holdTicks: 16,
      invulnTicks: 20,
      vfxRelease: 'wave_burst',
      checkTicks: [6, 10],
      path: [
        { tick: 0, relX: 56, relY: 0, relZ: 20, angleDeg: 0 },
        { tick: 8, relX: 58, relY: 0, relZ: 62, angleDeg: 180 },
        { tick: 16, relX: 60, relY: 0, relZ: 36, angleDeg: 360 },
      ],
      launch: { x: 210, y: 0, z: 310 },
      shockwaveRadiusPx: 145,
    }),
  },

  asura_s: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'magical_fixed',
      pct: 0,
      fix: 9800,
      poise: 24,
      holdTicks: 16,
      invulnTicks: 20,
      vfxRelease: 'wave_burst',
      path: [
        { tick: 0, relX: 54, relY: 0, relZ: 20, angleDeg: 0 },
        { tick: 8, relX: 58, relY: 0, relZ: 64, angleDeg: 180 },
        { tick: 16, relX: 62, relY: 0, relZ: 36, angleDeg: 360 },
      ],
      launch: { x: 180, y: 0, z: 320 },
      shockwaveRadiusPx: 155,
    }),
  },

  bz_bloodlust_grab: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_fixed',
      pct: 0,
      fix: 18400,
      poise: 40,
      holdTicks: 18,
      invulnTicks: 22,
      vfxRelease: 'blood_eruption',
      path: [
        { tick: 0, relX: 52, relY: 0, relZ: 18, angleDeg: 0 },
        { tick: 10, relX: 56, relY: 0, relZ: 42, angleDeg: -20 },
        { tick: 18, relX: 68, relY: 0, relZ: 10, angleDeg: 35 },
      ],
      launch: { x: 240, y: 0, z: 260 },
      status: { type: 'bleeding', chance: 0.85, basePower: 2200 },
      shockwaveRadiusPx: 165,
    }),
  },

  st_suplex: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_percent',
      pct: 1240,
      fix: 0,
      poise: 32,
      holdTicks: 16,
      invulnTicks: 18,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 46, relY: 0, relZ: 12, angleDeg: 0 },
        { tick: 8, relX: 0, relY: 0, relZ: 72, angleDeg: -115 },
        { tick: 16, relX: -60, relY: 0, relZ: 0, angleDeg: -180 },
      ],
      launch: { x: -100, y: 0, z: 270 },
    }),
  },

  mk_smasher: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_percent',
      pct: 1320,
      fix: 0,
      poise: 32,
      holdTicks: 16,
      invulnTicks: 18,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 52, relY: 0, relZ: 16, angleDeg: 0 },
        { tick: 8, relX: 68, relY: 0, relZ: 34, angleDeg: 25 },
        { tick: 16, relX: 88, relY: 0, relZ: 12, angleDeg: 60 },
      ],
      launch: { x: 260, y: 0, z: 220 },
    }),
  },

  rg_punisher: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'physical_percent',
      pct: 1420,
      fix: 0,
      poise: 34,
      holdTicks: 18,
      invulnTicks: 22,
      vfxRelease: 'grab_slam_and_cannon',
      path: [
        { tick: 0, relX: 46, relY: 0, relZ: 0, angleDeg: 85 },
        { tick: 18, relX: 46, relY: 0, relZ: 0, angleDeg: 90 },
      ],
      launch: { x: 160, y: 0, z: 180 },
    }),
  },

  // --------------------------------------------------------------------------
  // P2 · Unified Fields (Ghost Circles, Vajra, Mechanic/Summoner, Kunoichi Six Paths)
  // --------------------------------------------------------------------------
  soul_bender_d: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    // Same dedupeKey ('sb_saya') as G->D circle so casting D and G->D never spawns dual ice circles.
    field: SOUL_BENDER_CIRCLE_SPECS.sb_saya,
  },

  soul_bender_g: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: SOUL_BENDER_CIRCLE_SPECS.sb_kazan,
  },

  asura_e: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'asura_vajra',
      maxInstancesSameKind: 1,
      radiusPx: 175,
      durationTicks: 108,
      pulsePeriodTicks: 16,
      spawnOffsetX: 90,
      pullPxPerTick: 2.0,
      damageMode: 'magical_fixed',
      perPulseFixed: 7600,
      perPulsePoise: 7,
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.45, basePower: 175 },
      clearOnRoomExit: true,
      vfxType: 'asura_vajra_ring',
    },
  },

  mechanic_e: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'turret',
      shape: 'line',
      dedupeKey: 'mechanic_viper',
      maxInstancesSameKind: 2,
      radiusPx: 260,
      durationTicks: 240,
      pulsePeriodTicks: 22,
      spawnOffsetX: 76,
      damageMode: 'magical_percent',
      perPulsePercent: 320,
      perPulsePoise: 5,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },

  summoner_e: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_kuruta',
      maxInstancesSameKind: 1,
      radiusPx: 145,
      durationTicks: 540,
      pulsePeriodTicks: 46,
      spawnOffsetX: 52,
      moveSpeedPxPerSec: 215,
      damageMode: 'magical_percent',
      perPulsePercent: 480,
      perPulsePoise: 10,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },

  // --------------------------------------------------------------------------
  // P2 · Transformation Awakenings (Slot Morph Maps, Restored on Buff Expiry)
  // --------------------------------------------------------------------------
  asura_r: {
    delegation: { tier: 'P2' },
    morphs: [
      {
        id: 'asura_thunder_eye_form',
        whenBuff: 'form:asura_r',
        patch: {
          replaceSlotSkillMap: {
            X: 'asura_eye_wing',
            A: 'asura_eye_wheel',
            S: 'asura_eye_glare',
            D: 'asura_eye_spear',
          },
        },
      },
    ],
  },

  battle_mage_r: {
    delegation: { tier: 'P2' },
    morphs: [
      {
        id: 'bm_teana_form',
        whenBuff: 'form:battle_mage_r',
        patch: {
          replaceSlotSkillMap: {
            X: 'bm_teana_combo',
            A: 'bm_teana_thrust',
            D: 'bm_teana_swing',
          },
        },
      },
    ],
  },

  avenger_r: {
    delegation: { tier: 'P2' },
    morphs: [
      {
        id: 'avenger_demonize_form',
        whenBuff: 'form:avenger_r',
        patch: {
          replaceSlotSkillMap: {
            X: 'avenger_demon_claw',
            A: 'avenger_demon_rip',
            S: 'avenger_demon_crush',
            D: 'avenger_demon_spin',
          },
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // P2 · T1-T2 8-Class Core Primitives
  // --------------------------------------------------------------------------
  // 1. Sword Master (剑宗: 四剑魔剑降临 + 驭剑术取消 + 恶即斩蓄力)
  sm_a: {
    delegation: { tier: 'P2' },
    morphs: [
      { id: 'sm_short_ice', whenWeapon: ['short_sword'], patch: { extraHitStatus: { type: 'freeze', chance: 0.45, basePower: 0 } } },
      { id: 'sm_katana_fire', whenWeapon: ['katana'], patch: { extraHitStatus: { type: 'burn', chance: 0.5, basePower: 190 } } },
      { id: 'sm_zanbato_light', whenWeapon: ['zanbato'], patch: { extraHitStatus: { type: 'electrocution', chance: 0.5, basePower: 220 } } },
      { id: 'sm_bludgeon_stun', whenWeapon: ['bludgeon'], patch: { extraHitStatus: { type: 'stun', chance: 0.45, basePower: 0 } } },
    ],
  },

  sm_w: {
    delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyCharge: true },
    charge: {
      holdAtRawTick: 6,
      maxTicks: 30,
      autoReleaseOnMax: false,
      moveSpeedMult: 0,
      tiers: [
        { minTicks: 0, tierId: 'instant', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
        { minTicks: 18, tierId: 'charged', damageMult: 1.3, scaleX: 1.25, scaleY: 1.35, cueTag: 'sm_crescent_max' },
      ],
    },
    projectile: {
      shape: 'crescent',
      spawnOffsetX: 30,
      spawnZ: 0,
      spawnAtRawTick: 10,
      speedX: 560,
      accelX: -120,
      minSpeedX: 280,
      maxDistancePx: 380,
      lifeTicks: 48,
      halfW: 64,
      halfY: 96,
      height: 185,
      pierce: true,
      perTargetHitIntervalTicks: 5,
      maxHitsPerTarget: 4,
      pushVx: 85,
      pullStrength: 0,
      reflectable: false,
      damageMode: 'physical_percent',
      perHitPercent: 870,
      perHitFixed: 0,
      perHitPoise: 9,
      element: null,
      statusInflict: null,
      vfxType: 'blade_wave',
    },
  },

  // 2. Elven Knight (精灵骑士: 剑盾猛攻 1C-6C 节奏链)
  ek_f: {
    delegation: { tier: 'P2', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'same_slot',
      allowEarlyStop: true,
      chainMultipliers: [1.0, 1.15, 1.3, 1.48, 1.68, 1.9],
      stages: [0, 1, 2, 3, 4, 5].map((i) => ({
        totalTicks: 12,
        dashVx: 135 + i * 12,
        dashVy: 0,
        allowTurnOnStart: false,
        inputWindow: [4, 10] as [number, number],
        cancelOutWindow: [5, 11] as [number, number],
        superArmorTicks: [2, 10] as [number, number],
        hit: makeHit(
          [4, 7],
          { x: [-15, 250 + i * 14], y: [-76, 76], z: [0, 150] },
          'physical_percent',
          320 + i * 45,
          0,
          7 + i,
          0.85,
          20,
          { x: 95, y: 0, z: i === 5 ? 240 : 40 },
          'shield_bash',
        ),
      })),
    },
  },

  // 3. Dark Knight (黑暗武士: 6 阶连击槽 100% -> 200%)
  dk_h: {
    delegation: { tier: 'P2', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: true,
      chainMultipliers: [1.0, 1.2, 1.4, 1.6, 1.8, 2.0],
      stages: [0, 1, 2, 3, 4, 5].map((i) => ({
        totalTicks: 11,
        dashVx: 120 + i * 16,
        dashVy: 0,
        allowTurnOnStart: true,
        inputWindow: [4, 10] as [number, number],
        cancelOutWindow: [5, 10] as [number, number],
        superArmorTicks: [2, 9] as [number, number],
        hit: makeHit(
          [3, 6],
          { x: [-15, 290 + i * 14], y: [-72, 72], z: [0, 175] },
          'physical_percent',
          390,
          0,
          7,
          0.82,
          20,
          { x: 110, y: 0, z: i === 5 ? 260 : 50 },
          'abyss_cleave',
        ),
      })),
    },
  },

  // 4. Kunoichi (忍者: 六道轮回 shadow_recorder 最多录 6 技防递归 + 炎天道蓄力结印)
  kun_h: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'shadow_recorder',
      shape: 'circle',
      dedupeKey: 'kun_six_paths',
      maxInstancesSameKind: 1,
      radiusPx: 140,
      durationTicks: 360,
      pulsePeriodTicks: 18,
      maxRecordedSkills: 6,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'fire_ninjutsu',
    },
  },

  kun_f: {
    delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyCharge: true },
    charge: {
      holdAtRawTick: 5,
      maxTicks: 24,
      autoReleaseOnMax: true,
      moveSpeedMult: 0,
      tiers: [
        { minTicks: 0, tierId: 'instant', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
        { minTicks: 16, tierId: 'charged', damageMult: 1.28, scaleX: 1.2, scaleY: 1.35, cueTag: 'kun_seal_max' },
      ],
    },
    projectile: {
      shape: 'orb',
      spawnOffsetX: 48,
      spawnZ: 28,
      spawnAtRawTick: 7,
      speedX: 280,
      accelX: -40,
      minSpeedX: 140,
      maxDistancePx: 435,
      lifeTicks: 84,
      halfW: 64,
      halfY: 82,
      height: 155,
      pierce: true,
      perTargetHitIntervalTicks: 8,
      maxHitsPerTarget: 4,
      pushVx: 45,
      pullStrength: 2.2,
      reflectable: false,
      damageMode: 'magical_percent',
      perHitPercent: 460,
      perHitFixed: 0,
      perHitPoise: 7,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.55, basePower: 210 },
      vfxType: 'flame_pillar',
    },
  },

  // 5. Rogue (刺客: Hit End 连击点终结追加)
  rog_h: {
    delegation: { tier: 'P2', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: true,
      stages: [
        {
          totalTicks: 12,
          dashVx: 240,
          dashVy: 0,
          allowTurnOnStart: false,
          inputWindow: [4, 11],
          cancelOutWindow: [5, 10],
          superArmorTicks: [2, 10],
          hit: makeHit(
            [4, 8],
            { x: [-15, 238], y: [-62, 62], z: [0, 150] },
            'physical_percent',
            1520,
            0,
            18,
            0.9,
            22,
            { x: 95, y: 0, z: 120 },
            'sonic_burst',
          ),
        },
        {
          totalTicks: 11,
          dashVx: 320,
          dashVy: 0,
          allowTurnOnStart: true,
          inputWindow: [4, 10],
          cancelOutWindow: [5, 9],
          superArmorTicks: [1, 9],
          hit: makeHit(
            [3, 6],
            { x: [-20, 260], y: [-68, 68], z: [0, 165] },
            'physical_percent',
            980,
            0,
            14,
            1.15,
            24,
            { x: 185, y: 0, z: 240 },
            'dagger_flash',
          ),
        },
      ],
    },
  },

  // 6. Vanguard (征战者: 战戟猛攻命中后强制取消突刺派生)
  van_h: {
    delegation: { tier: 'P2', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: true,
      stages: [
        {
          totalTicks: 16,
          dashVx: 90,
          dashVy: 0,
          allowTurnOnStart: false,
          inputWindow: [6, 14],
          cancelOutWindow: [7, 14],
          superArmorTicks: [2, 14],
          hit: makeHit(
            [6, 11],
            { x: [-45, 428], y: [-88, 88], z: [0, 175] },
            'physical_percent',
            1820,
            0,
            24,
            1.25,
            26,
            { x: 140, y: 0, z: 120 },
            'dragon_impact',
          ),
        },
        {
          totalTicks: 12,
          dashVx: 260,
          dashVy: 0,
          allowTurnOnStart: true,
          inputWindow: [4, 10],
          cancelOutWindow: [5, 10],
          superArmorTicks: [1, 10],
          hit: makeHit(
            [3, 7],
            { x: [-25, 360], y: [-72, 72], z: [0, 150] },
            'physical_percent',
            780,
            0,
            14,
            1.1,
            22,
            { x: 210, y: 0, z: 190 },
            'halberd_cleave',
          ),
        },
      ],
    },
  },

  // 7. Vagabond (流浪武士: ADS 调线首迁样板 — 一花渡江折返/樱落斩调线)
  vag_d: {
    delegation: { tier: 'P2', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: true,
      stages: [
        {
          totalTicks: 12,
          dashVx: 360,
          dashVy: 0,
          yShiftPx: 30,
          allowTurnOnStart: true,
          inputWindow: [4, 11],
          cancelOutWindow: [5, 10],
          superArmorTicks: [2, 10],
          hit: makeHit(
            [4, 8],
            { x: [-15, 271], y: [-62, 62], z: [0, 130] },
            'physical_percent',
            920,
            0,
            14,
            0.9,
            20,
            { x: 120, y: 0, z: 60 },
            'cherry_slash',
          ),
        },
        {
          totalTicks: 12,
          dashVx: 210,
          dashVy: 0,
          yShiftPx: 30,
          allowTurnOnStart: true,
          inputWindow: [4, 10],
          cancelOutWindow: [5, 10],
          superArmorTicks: [2, 9],
          hit: makeHit(
            [4, 7],
            { x: [-25, 280], y: [-68, 68], z: [0, 150] },
            'physical_percent',
            760,
            0,
            12,
            1.05,
            22,
            { x: 140, y: 0, z: 210 },
            'lotus_storm',
          ),
        },
      ],
    },
  },

  // 8. Demon Slayer (契魔者: DSF 收拢首迁样板 — 蛇腹剑·缠聚拢派生)
  ds_d: {
    delegation: { tier: 'P2', replacesStaticHits: true },
    channel: {
      startupTicks: 5,
      loopPeriodTicks: 6,
      minLoopTicks: 12,
      maxLoopTicks: 24,
      sustainMode: 'timed',
      moveSpeedMult: 0,
      allowTurn: false,
      tapAttackFires: false,
      tapSpeedupCap: 1.4,
      cancelOnJump: false,
      pullStrength: 4.8,
      loopHit: makeHit(
        [0, 3],
        { x: [-15, 371], y: [-76, 76], z: [0, 135] },
        'physical_percent',
        460,
        0,
        8,
        0.55,
        18,
        { x: -135, y: 0, z: 20 },
        'whip_lash',
        { type: 'bleeding', chance: 0.4, basePower: 420 },
      ),
      vfxType: 'whip_lash',
    },
  },
};

/** Validate the entire V34_SKILL_FORMS registry, step_basic triple slash, and Soul Bender circles. */
export function validateV34SkillFormsRegistry(
  registry: Readonly<Record<string, SkillFormSpec>> = V34_SKILL_FORMS,
): { valid: boolean; errors: Record<string, string[]> } {
  const errors: Record<string, string[]> = {};
  for (const [id, spec] of Object.entries(registry)) {
    const errs = validateSkillFormSpec(spec);
    if (errs.length) errors[id] = errs;
  }
  const stepErrs = validateSkillFormSpec(STEP_BASIC_TRIPLE_SLASH_SPEC);
  if (stepErrs.length) errors['step_basic_triple_slash'] = stepErrs;
  for (const [circleId, fieldSpec] of Object.entries(SOUL_BENDER_CIRCLE_SPECS)) {
    const cErrs = validateSkillFormSpec({ field: fieldSpec });
    if (cErrs.length) errors[circleId] = cErrs;
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

// ============================================================================
// V35 · Independent Transformation Awakening Primitives (weaponRules >= 35)
// ============================================================================

export const V35_TRANSFORMATION_SLOT_MAPS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  asura_r: {
    A: 'asura_eye_wing',
    S: 'asura_eye_wheel',
    D: 'asura_eye_spear',
    F: 'asura_eye_sky',
  },
  battle_mage_r: {
    X: 'bm_teana_combo',
    A: 'bm_teana_sky',
    D: 'bm_teana_shatter',
  },
  avenger_r: {
    X: 'avenger_demon_rip',
    A: 'avenger_demon_claw',
    S: 'avenger_demon_crush',
    D: 'avenger_demon_spin',
  },
};

export const V35_TRANSFORMATION_SKILL_NAMES: Readonly<Record<string, string>> = {
  asura_eye_wing: '澜眼 · 光翼',
  asura_eye_wheel: '澜眼 · 刺轮',
  asura_eye_spear: '澜眼 · 闪枪',
  asura_eye_sky: '澜眼 · 日环',
  bm_teana_combo: '星曜 · 苍天连击',
  bm_teana_sky: '星曜 · 苍天击',
  bm_teana_shatter: '星曜 · 天地裂星',
  avenger_demon_rip: '魔化 · 恶魔撕裂',
  avenger_demon_claw: '魔化 · 深渊连爪',
  avenger_demon_crush: '魔化 · 幽暗权柄',
  avenger_demon_spin: '魔化 · 恶魔旋风',
};

export const V35_TRANSFORMATION_SKILL_FORMS: Readonly<Record<string, SkillFormSpec>> = {
  // Asura 暗天澜眼 — A 光翼 (广域聚怪双翼斩 + 多段切割)
  asura_eye_wing: {
    delegation: { tier: 'P0', replacesStaticHits: true },
    channel: {
      startupTicks: 4,
      loopPeriodTicks: 5,
      minLoopTicks: 15,
      maxLoopTicks: 15,
      sustainMode: 'timed',
      moveSpeedMult: 0,
      allowTurn: false,
      tapAttackFires: false,
      tapSpeedupCap: 1.4,
      cancelOnJump: false,
      pullStrength: 5.0,
      loopHit: makeHit(
        [0, 3],
        { x: [-36, 265], y: [-110, 110], z: [0, 138] },
        'magical_fixed',
        0,
        2450,
        4,
        0.45,
        18,
        { x: -75, y: 0, z: 35 },
        'asura_eye_skills',
        { type: 'electrocution', chance: 0.35, basePower: 180 },
      ),
      finisherHit: makeHit(
        [0, 5],
        { x: [-40, 290], y: [-120, 120], z: [0, 148] },
        'magical_fixed',
        0,
        3650,
        7,
        0.95,
        22,
        { x: 145, y: 0, z: 210 },
        'asura_eye_skills',
        { type: 'electrocution', chance: 0.45, basePower: 210 },
      ),
      finisherTicks: 8,
      vfxType: 'asura_eye_skills',
    },
  },

  // Asura 暗天澜眼 — S 刺轮 (慢速穿透旋转多段波浪推进实体)
  asura_eye_wheel: {
    delegation: { tier: 'P0', replacesStaticHits: true },
    projectile: {
      shape: 'orb',
      spawnOffsetX: 28,
      spawnZ: 24,
      spawnAtRawTick: 5,
      speedX: 165,
      accelX: -25,
      minSpeedX: 90,
      maxDistancePx: 420,
      lifeTicks: 120,
      halfW: 54,
      halfY: 82,
      height: 124,
      pierce: true,
      perTargetHitIntervalTicks: 8,
      maxHitsPerTarget: 5,
      pushVx: 30,
      pullStrength: 2.0,
      reflectable: false,
      damageMode: 'magical_fixed',
      perHitPercent: 0,
      perHitFixed: 2450,
      perHitPoise: 5,
      hitstopMult: 0.42,
      hitstunTicks: 18,
      launch: { x: 45, y: 0, z: 60 },
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.35, basePower: 195 },
      vfxType: 'asura_eye_skills',
      tierRow: 'charged',
    },
  },

  // Asura 暗天澜眼 — D 闪枪 (3 段突刺穿刺链 ground_column_chain)
  asura_eye_spear: {
    delegation: { tier: 'P0', replacesStaticHits: true },
    projectile: {
      shape: 'ground_column_chain',
      spawnOffsetX: 52,
      spawnZ: 0,
      spawnAtRawTick: 5,
      speedX: 0,
      accelX: 0,
      minSpeedX: 0,
      maxDistancePx: 360,
      lifeTicks: 22,
      halfW: 52,
      halfY: 60,
      height: 128,
      pierce: true,
      perTargetHitIntervalTicks: 5,
      maxHitsPerTarget: 1,
      pushVx: 60,
      pullStrength: 0,
      chainStepPx: 102,
      chainCount: 3,
      chainIntervalTicks: 4,
      reflectable: false,
      damageMode: 'magical_fixed',
      perHitPercent: 0,
      perHitFixed: 5500,
      perHitPoise: 8,
      hitstopMult: 0.72,
      hitstunTicks: 21,
      launch: { x: 95, y: 0, z: 145 },
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.4, basePower: 210 },
      vfxType: 'asura_eye_skills',
    },
  },

  // Asura 暗天澜眼 — F 天照 (追踪落雷多段光柱爆发)
  asura_eye_sky: {
    delegation: { tier: 'P0', replacesStaticHits: true },
    projectile: {
      shape: 'ground_column_chain',
      spawnOffsetX: 56,
      spawnZ: 0,
      spawnAtRawTick: 5,
      speedX: 0,
      accelX: 0,
      minSpeedX: 0,
      maxDistancePx: 380,
      lifeTicks: 26,
      halfW: 52,
      halfY: 72,
      height: 168,
      pierce: true,
      perTargetHitIntervalTicks: 5,
      maxHitsPerTarget: 1,
      pushVx: 0,
      pullStrength: 1.5,
      chainStepPx: 92,
      chainCount: 4,
      chainIntervalTicks: 5,
      reflectable: false,
      damageMode: 'magical_fixed',
      perHitPercent: 0,
      perHitFixed: 5200,
      perHitPoise: 7,
      hitstopMult: 0.85,
      hitstunTicks: 22,
      launch: { x: 45, y: 0, z: 255 },
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.45, basePower: 230 },
      vfxType: 'asura_eye_skills',
    },
  },

  // Battle Mage 贝亚娜斗神 — A 苍天击 (3 段折返突刺 Rekka)
  bm_teana_sky: {
    delegation: { tier: 'P1', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: false,
      stages: [0, 1, 2].map((idx) => ({
        totalTicks: 11,
        dashVx: 320 + idx * 35,
        dashVy: 0,
        yShiftPx: 24,
        allowTurnOnStart: true,
        inputWindow: [4, 10] as [number, number],
        cancelOutWindow: [5, 10] as [number, number],
        superArmorTicks: [1, 10] as [number, number],
        hit: makeHit(
          [3, 6],
          { x: [-18, 178 + idx * 14], y: [-46, 46], z: [0, 128] },
          'physical_percent',
          idx === 2 ? 460 : 340,
          0,
          idx === 2 ? 8 : 5,
          idx === 2 ? 1.05 : 0.72,
          21,
          { x: idx === 2 ? 155 : 85, y: 0, z: idx === 2 ? 295 : 40 },
          'transform_aura_sheets',
        ),
      })),
    },
  },

  // Battle Mage 贝亚娜斗神 — D 天地裂星 (蓄力广域震爆)
  bm_teana_shatter: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyCharge: true },
    charge: {
      holdAtRawTick: 4,
      maxTicks: 22,
      autoReleaseOnMax: false,
      moveSpeedMult: 0,
      chargeVfxType: 'transform_aura_sheets',
      tiers: [
        {
          minTicks: 0,
          tierId: 'instant',
          damageMult: 1.0,
          scaleX: 1.0,
          scaleY: 1.0,
          overrideProjectile: { tierRow: 'instant' },
        },
        {
          minTicks: 14,
          tierId: 'charged',
          damageMult: 1.32,
          scaleX: 1.28,
          scaleY: 1.35,
          cueTag: 'bm_teana_shatter_max',
          overrideProjectile: { halfW: 84, halfY: 118, pushVx: 165, tierRow: 'charged' },
        },
      ],
    },
    projectile: {
      shape: 'crescent',
      spawnOffsetX: 26,
      spawnZ: 0,
      spawnAtRawTick: 6,
      speedX: 460,
      accelX: -120,
      minSpeedX: 240,
      maxDistancePx: 360,
      lifeTicks: 46,
      halfW: 68,
      halfY: 96,
      height: 142,
      pierce: true,
      perTargetHitIntervalTicks: 6,
      maxHitsPerTarget: 3,
      pushVx: 120,
      pullStrength: 0,
      reflectable: false,
      damageMode: 'physical_percent',
      perHitPercent: 620,
      perHitFixed: 0,
      perHitPoise: 8,
      hitstopMult: 0.92,
      hitstunTicks: 24,
      launch: { x: 160, y: 0, z: 240 },
      element: 'light',
      statusInflict: null,
      vfxType: 'transform_aura_sheets',
      tierRow: 'instant',
    },
  },

  // Avenger 魔化 — A 恶魔撕裂 (3 段高速爪击 Rekka)
  avenger_demon_claw: {
    delegation: { tier: 'P1', replacesStaticHits: true },
    rekka: {
      continueTrigger: 'attack_or_slot',
      allowEarlyStop: false,
      stages: [0, 1, 2].map((idx) => ({
        totalTicks: 10,
        dashVx: 260 + idx * 30,
        dashVy: 0,
        yShiftPx: 22,
        allowTurnOnStart: true,
        inputWindow: [3, 9] as [number, number],
        cancelOutWindow: [5, 9] as [number, number],
        superArmorTicks: [1, 9] as [number, number],
        hit: makeHit(
          [3, 6],
          { x: [-16, 168 + idx * 14], y: [-54, 54], z: [0, 126] },
          'magical_percent',
          idx === 2 ? 480 : 340,
          0,
          idx === 2 ? 8 : 5,
          idx === 2 ? 1.05 : 0.68,
          20,
          { x: idx === 2 ? 165 : 75, y: 0, z: idx === 2 ? 245 : 30 },
          'transform_aura_sheets',
          { type: 'curse', chance: 0.35, basePower: 185 },
        ),
      })),
    },
  },

  // Avenger 魔化 — S 黑暗权能 (真实抓取 + 暗能爆裂)
  avenger_demon_crush: {
    delegation: { tier: 'P1', replacesStaticHits: true, replacesLegacyGrab: true },
    grabSeq: makeStandardGrabSpec({
      damageMode: 'magical_percent',
      pct: 1420,
      fix: 0,
      poise: 28,
      holdTicks: 20,
      invulnTicks: 24,
      vfxRelease: 'transform_aura_sheets',
      vfxCannon: 'grab_slam_and_cannon',
      shockwaveRadiusPx: 155,
      status: { type: 'curse', chance: 0.6, basePower: 220 },
      path: [
        { tick: 0, relX: 52, relY: 0, relZ: 18, angleDeg: 0 },
        { tick: 8, relX: 46, relY: 0, relZ: 92, angleDeg: -35 },
        { tick: 15, relX: 68, relY: 0, relZ: 112, angleDeg: -110 },
        { tick: 20, relX: 84, relY: 0, relZ: 0, angleDeg: -180 },
      ],
    }),
  },
};

// ============================================================================
// V35 · Complete Legacy Field Unification Registry (weaponRules >= 35)
// Consolidates remaining `fieldDevices.ts` zones/summons/turrets into `UnifiedFieldSpec`.
// ============================================================================

export const V35_UNIFIED_FIELD_FORMS: Readonly<Record<string, SkillFormSpec>> = {
  // Mechanic (RX-78 / EZ-8 / Detonate / G-Series / Airdrop / Tempest / Factory)
  mechanic_a: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'mechanic_rx78',
      maxInstancesSameKind: 3,
      radiusPx: 135,
      durationTicks: 300,
      pulsePeriodTicks: 36,
      spawnOffsetX: 48,
      moveSpeedPxPerSec: 235,
      damageMode: 'magical_percent',
      perPulsePercent: 310,
      perPulsePoise: 5,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  mechanic_s: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'turret',
      shape: 'circle',
      dedupeKey: 'mechanic_ez8',
      maxInstancesSameKind: 2,
      radiusPx: 185,
      durationTicks: 240,
      pulsePeriodTicks: 70,
      spawnOffsetX: 60,
      damageMode: 'magical_percent',
      perPulsePercent: 540,
      perPulsePoise: 10,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  mechanic_d: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
  },
  mechanic_f: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'moving_orb',
      shape: 'circle',
      dedupeKey: 'mechanic_g_series',
      maxInstancesSameKind: 1,
      radiusPx: 190,
      durationTicks: 420,
      pulsePeriodTicks: 24,
      spawnOffsetX: 54,
      moveSpeedPxPerSec: 260,
      damageMode: 'magical_percent',
      perPulsePercent: 280,
      perPulsePoise: 4,
      element: 'light',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  mechanic_h: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'mechanic_airdrop',
      maxInstancesSameKind: 1,
      radiusPx: 193,
      durationTicks: 150,
      pulsePeriodTicks: 28,
      spawnOffsetX: 96,
      damageMode: 'magical_percent',
      perPulsePercent: 460,
      perPulsePoise: 7,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  mechanic_q: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'mechanic_tempest',
      maxInstancesSameKind: 1,
      radiusPx: 202,
      durationTicks: 270,
      pulsePeriodTicks: 32,
      spawnOffsetX: 74,
      moveSpeedPxPerSec: 240,
      damageMode: 'magical_percent',
      perPulsePercent: 480,
      perPulsePoise: 7,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  mechanic_w: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'turret',
      shape: 'circle',
      dedupeKey: 'mechanic_factory',
      maxInstancesSameKind: 1,
      radiusPx: 196,
      durationTicks: 240,
      pulsePeriodTicks: 29,
      spawnOffsetX: 92,
      damageMode: 'magical_percent',
      perPulsePercent: 520,
      perPulsePoise: 8,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },

  // Summoner (Hoder / Ador / Sandor / Hulk / Louise / Echeverria; summoner_a 驭灵鞭 is an active whip strike, not a persistent zone)
  summoner_s: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_hoder',
      maxInstancesSameKind: 1,
      radiusPx: 112,
      durationTicks: 540,
      pulsePeriodTicks: 42,
      spawnOffsetX: 44,
      moveSpeedPxPerSec: 210,
      damageMode: 'magical_percent',
      perPulsePercent: 240,
      perPulsePoise: 5,
      element: null,
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_d: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_ador',
      maxInstancesSameKind: 1,
      radiusPx: 120,
      durationTicks: 540,
      pulsePeriodTicks: 37,
      spawnOffsetX: 48,
      moveSpeedPxPerSec: 225,
      damageMode: 'magical_percent',
      perPulsePercent: 290,
      perPulsePoise: 5,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.35, basePower: 155 },
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_f: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_sandor',
      maxInstancesSameKind: 1,
      radiusPx: 132,
      durationTicks: 540,
      pulsePeriodTicks: 48,
      spawnOffsetX: 52,
      moveSpeedPxPerSec: 195,
      damageMode: 'magical_percent',
      perPulsePercent: 320,
      perPulsePoise: 7,
      element: null,
      auraMods: { drRatio: 0.1 },
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_h: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_hulk',
      maxInstancesSameKind: 1,
      radiusPx: 166,
      durationTicks: 540,
      pulsePeriodTicks: 41,
      spawnOffsetX: 56,
      moveSpeedPxPerSec: 220,
      damageMode: 'magical_percent',
      perPulsePercent: 410,
      perPulsePoise: 8,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.4, basePower: 185 },
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_q: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_louise',
      maxInstancesSameKind: 1,
      radiusPx: 210,
      durationTicks: 540,
      pulsePeriodTicks: 50,
      spawnOffsetX: 56,
      moveSpeedPxPerSec: 200,
      damageMode: 'magical_percent',
      perPulsePercent: 450,
      perPulsePoise: 8,
      element: 'ice',
      statusInflict: { type: 'freeze', chance: 0.35, basePower: 0 },
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_w: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_echeverria',
      maxInstancesSameKind: 1,
      radiusPx: 225,
      durationTicks: 540,
      pulsePeriodTicks: 36,
      spawnOffsetX: 60,
      moveSpeedPxPerSec: 215,
      damageMode: 'magical_percent',
      perPulsePercent: 520,
      perPulsePoise: 9,
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.35, basePower: 190 },
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
    },
  },

  // Exorcist (Suzaku / Byakko / Genbu; exorcist_a 潜龙 is a charged melee strike, not a persistent aura zone)
  exorcist_d: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'exorcist_suzaku',
      maxInstancesSameKind: 1,
      radiusPx: 155,
      durationTicks: 180,
      pulsePeriodTicks: 30,
      spawnOffsetX: 88,
      damageMode: 'magical_percent',
      perPulsePercent: 320,
      perPulsePoise: 6,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.45, basePower: 175 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
  exorcist_f: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'turret',
      shape: 'line',
      dedupeKey: 'exorcist_byakko',
      maxInstancesSameKind: 2,
      radiusPx: 208,
      durationTicks: 360,
      pulsePeriodTicks: 42,
      spawnOffsetX: 82,
      damageMode: 'magical_percent',
      perPulsePercent: 340,
      perPulsePoise: 6,
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.35, basePower: 170 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
  exorcist_g: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'aura_zone',
      shape: 'circle',
      dedupeKey: 'exorcist_genbu',
      maxInstancesSameKind: 1,
      radiusPx: 140,
      durationTicks: 300,
      pulsePeriodTicks: 44,
      spawnOffsetX: 72,
      pullPxPerTick: 1.8,
      element: 'dark',
      auraMods: { defPenPct: 0.1 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },

  // Elementalist (Ice Wall / Black Hole)
  el_ice_wall: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'el_ice_wall',
      maxInstancesSameKind: 1,
      radiusPx: 135,
      durationTicks: 190,
      pulsePeriodTicks: 36,
      spawnOffsetX: 72,
      damageMode: 'magical_percent',
      perPulsePercent: 310,
      perPulsePoise: 6,
      element: 'ice',
      statusInflict: { type: 'freeze', chance: 0.4, basePower: 0 },
      auraMods: { drRatio: 0.12 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
  el_black_hole: {
    delegation: { tier: 'P2', replacesLegacyZone: true, replacesLegacyCharge: true },
    charge: {
      holdAtRawTick: 8,
      maxTicks: 42,
      moveSpeedMult: 0.45,
      autoReleaseOnMax: true,
      chargeVfxType: 'suction_vortex_loop',
      tiers: [
        { minTicks: 0, tierId: 'instant', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
        { minTicks: 14, tierId: 'charged', damageMult: 1.15, scaleX: 1.14, scaleY: 1.14, cueTag: '黑洞蓄力' },
        { minTicks: 28, tierId: 'max', damageMult: 1.28, scaleX: 1.26, scaleY: 1.26, cueTag: '湮灭满蓄' },
      ],
    },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'el_black_hole',
      maxInstancesSameKind: 1,
      radiusPx: 165,
      durationTicks: 176,
      pulsePeriodTicks: 24,
      spawnOffsetX: 112,
      pullPxPerTick: 4.2,
      damageMode: 'magical_percent',
      perPulsePercent: 520,
      perPulsePoise: 7,
      element: 'dark',
      statusInflict: { type: 'curse', chance: 0.4, basePower: 185 },
      clearOnRoomExit: true,
      vfxType: 'suction_vortex_loop',
    },
  },

  // Soul Bender (Kalla; soul_bender_a 鬼斩 is a charged slash and soul_bender_s 月光斩 is an active slash;
  // Kazan/Bremen/Saya/Rhasa circles are owned by soul_bender_g 四阵诏令 & soul_bender_d in V34_SKILL_FORMS)
  soul_bender_w: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'sb_kalla',
      maxInstancesSameKind: 1,
      radiusPx: 130,
      durationTicks: 224,
      pulsePeriodTicks: 30,
      spawnOffsetX: 88,
      damageMode: 'magical_percent',
      perPulsePercent: 460,
      perPulsePoise: 6,
      element: 'dark',
      statusInflict: { type: 'burn', chance: 0.45, basePower: 200 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },

  // Remaining legacy fieldDevices zones (Witch / Spitfire / Dark Knight / Kunoichi / Sword Master)
  witch_w: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'witch_anti_gravity',
      maxInstancesSameKind: 1,
      radiusPx: 146,
      durationTicks: 184,
      pulsePeriodTicks: 34,
      spawnOffsetX: 94,
      damageMode: 'magical_fixed',
      perPulseFixed: 5800,
      perPulsePoise: 6,
      element: 'dark',
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
  witch_e: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'witch_collider',
      maxInstancesSameKind: 1,
      radiusPx: 138,
      durationTicks: 171,
      pulsePeriodTicks: 27,
      spawnOffsetX: 92,
      damageMode: 'magical_fixed',
      perPulseFixed: 7200,
      perPulsePoise: 7,
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.45, basePower: 195 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
  spitfire_h: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'spitfire_napalm',
      maxInstancesSameKind: 1,
      radiusPx: 126,
      durationTicks: 159,
      pulsePeriodTicks: 25,
      spawnOffsetX: 96,
      damageMode: 'magical_percent',
      perPulsePercent: 420,
      perPulsePoise: 5,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.5, basePower: 185 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
  dk_w: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'dk_vajra',
      maxInstancesSameKind: 1,
      radiusPx: 140,
      durationTicks: 142,
      pulsePeriodTicks: 28,
      spawnOffsetX: 90,
      pullPxPerTick: 2.0,
      damageMode: 'magical_percent',
      perPulsePercent: 480,
      perPulsePoise: 7,
      element: 'dark',
      clearOnRoomExit: true,
      vfxType: 'asura_vajra_ring',
    },
  },
  kun_e: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'kun_amaterasu',
      maxInstancesSameKind: 1,
      radiusPx: 145,
      durationTicks: 171,
      pulsePeriodTicks: 32,
      spawnOffsetX: 96,
      damageMode: 'magical_percent',
      perPulsePercent: 520,
      perPulsePoise: 7,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.5, basePower: 210 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
  kun_q: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'kun_toad_oil',
      maxInstancesSameKind: 1,
      radiusPx: 122,
      durationTicks: 151,
      pulsePeriodTicks: 29,
      spawnOffsetX: 94,
      damageMode: 'magical_percent',
      perPulsePercent: 410,
      perPulsePoise: 6,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.45, basePower: 185 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
  sm_q: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'hazard_zone',
      shape: 'circle',
      dedupeKey: 'sm_thunder_zone',
      maxInstancesSameKind: 1,
      radiusPx: 122,
      durationTicks: 140,
      pulsePeriodTicks: 30,
      spawnOffsetX: 92,
      damageMode: 'physical_percent',
      perPulsePercent: 420,
      perPulsePoise: 6,
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.4, basePower: 195 },
      clearOnRoomExit: true,
      vfxType: 'magic_circle_base',
    },
  },
};

// ============================================================================
// V35 · Deterministic Compiler for 43 Voyage Classes (602 Skills) & 22 Options
// Conserves exact total damage & poise budget, honors areaScale & 213 mentor steps.
// ============================================================================

type CompiledArchetype =
  | 'rekka'
  | 'wave_charge'
  | 'beam_proj'
  | 'column_fall'
  | 'channel_salvo'
  | 'channel_storm'
  | 'grab'
  | 'field_ward'
  | 'summon_ai'
  | 'support_aura'
  | 'counter_dash'
  | 'transform_afterform';

const ALT_OPTION_ARCHETYPES: Readonly<Record<string, CompiledArchetype>> = {
  alt_petalfall: 'rekka',
  alt_bluecoal: 'wave_charge',
  alt_duskfall: 'field_ward',
  alt_icethrust: 'rekka',
  alt_converge: 'channel_storm',
  alt_lifeair: 'field_ward',
  alt_redscale: 'column_fall',
  alt_ashdecoy: 'field_ward',
  alt_emberstep: 'rekka',
  alt_bait: 'wave_charge',
  alt_wellhook: 'channel_storm',
  alt_toll: 'column_fall',
  alt_undertow: 'channel_storm',
  alt_redwake: 'rekka',
  alt_ivylock: 'column_fall',
  alt_violetmist: 'field_ward',
  alt_wheelstep: 'rekka',
  alt_shadebreak: 'rekka',
  alt_dunes: 'wave_charge',
  alt_breakline: 'rekka',
  alt_thunderheel: 'wave_charge',
  alt_ribbons: 'channel_salvo',
};

const VOYAGE_COMPILED_SLOTS = new Set(['A', 'S', 'D', 'F', 'H', 'Q', 'W', 'E']);

function resolveVoyageSlotForm(voyageId: VoyageId, slotKey: string, weaponRules = 35): string | null {
  const s = voyages[voyageId];
  if (weaponRules >= 36 && VOYAGE_COMPILED_SLOTS.has(slotKey)) {
    return s.slotForms[slotKey as VoyageRegularSlotKey] ?? null;
  }
  switch (slotKey) {
    case 'A':
    case 'Q':
      return s.opener;
    case 'S':
    case 'H':
    case 'W':
      return s.middle;
    case 'D':
    case 'E':
      return s.finish;
    case 'F':
      return s.resource === 'guard' ? 'ward' : 'pounce';
    default:
      return null;
  }
}

function splitBudgetInt(total: number, parts: number): number[] {
  const safeParts = Math.max(1, parts);
  const safeTotal = Math.max(0, Math.round(total));
  const base = Math.floor(safeTotal / safeParts);
  const rem = safeTotal - base * safeParts;
  return Array.from({ length: safeParts }, (_, i) => base + (i < rem ? 1 : 0));
}

function elementForStatus(status: SkillStatusInflict | null | undefined): ElementType | null {
  if (!status) return null;
  if (status.type === 'freeze') return 'ice';
  if (status.type === 'burn') return 'fire';
  if (status.type === 'electrocution') return 'light';
  if (status.type === 'curse' || status.type === 'poison') return 'dark';
  return null;
}

const v35CompiledFormCache = new WeakMap<SkillDefinition, SkillFormSpec | null>();
const v36CompiledFormCache = new WeakMap<SkillDefinition, SkillFormSpec | null>();

function makeSummonAttackCycleV36(
  idPrefix: string,
  label1: string,
  label2: string,
  cd1: number,
  cd2: number,
  rangePx: number,
  pct1: number,
  pct2: number,
  poise1: number,
  poise2: number,
  status: SkillStatusInflict | null,
  vfxType = 'summons_mech_atlas',
): readonly FieldAttackCycleEntry[] {
  return [
    {
      id: `${idPrefix}_primary`,
      label: label1,
      cooldownTicks: cd1,
      rangePx,
      actionKind: 'melee_strike',
      hit: {
        activeTicks: [0, 1],
        hitbox: { x: [-rangePx, rangePx], y: [-Math.round(rangePx * 0.65), Math.round(rangePx * 0.65)], z: [0, 140] },
        damageMode: 'magical_percent',
        percentValue: pct1,
        fixedValue: 0,
        basePoiseDamage: poise1,
        hitstopMult: 0.25,
        hitstunTicks: 14,
        launch: { x: 0, y: 0, z: 0 },
        statusInflict: status,
        vfxType,
      },
      vfxType,
    },
    {
      id: `${idPrefix}_special`,
      label: label2,
      cooldownTicks: cd2,
      rangePx: Math.round(rangePx * 1.15),
      actionKind: 'ground_aoe',
      hit: {
        activeTicks: [0, 1],
        hitbox: { x: [-Math.round(rangePx * 1.15), Math.round(rangePx * 1.15)], y: [-Math.round(rangePx * 0.72), Math.round(rangePx * 0.72)], z: [0, 140] },
        damageMode: 'magical_percent',
        percentValue: pct2,
        fixedValue: 0,
        basePoiseDamage: poise2,
        hitstopMult: 0.3,
        hitstunTicks: 16,
        launch: { x: 0, y: 0, z: 0 },
        statusInflict: status,
        vfxType,
      },
      vfxType,
    },
  ];
}

const SUMMONER_V36_COMMAND_HOOKS: Readonly<FieldCommandHooksSpec> = {
  acceptsFrenzy: true,
  acceptsWhipBuff: true,
  acceptsFocusMark: true,
  acceptsRecallHoldFire: true,
  acceptsSacrifice: true,
  sacrificeBurstMult: 1.85,
};

/**
 * Batch 0 Slice A frozen template: `wm_draw_sword_ex` (破空拔刀斩)
 * 35% static melee Hit 0 (2150%) + 65% advancing sword wave (1980% × 2 = 3960%) = 6110%;
 * Charge 12t -> 1.24x (Zanbato 14t -> 1.38x + SA [1,34]) written back to BOTH static melee & wave + 5-weapon morphs.
 */
export const BATCH0_WM_DRAW_SWORD_EX: SkillFormSpecV36 = {
  keepStaticTimelineHits: true,
  compositePhases: [
    {
      id: 'wm_ex_melee_slash',
      phaseKind: 'static_hits',
      startTrigger: 'on_charge_release',
      replacesStaticHits: false,
      onInterrupt: 'cancel',
      damageBudgetRatio: 0.35,
      poiseBudgetRatio: 0.4,
    },
    {
      id: 'wm_ex_sword_wave',
      phaseKind: 'projectile',
      startTrigger: 'on_charge_release',
      replacesStaticHits: false,
      onInterrupt: 'continue_detached',
      damageBudgetRatio: 0.65,
      poiseBudgetRatio: 0.6,
    },
  ],
  charge: {
    holdAtRawTick: 10,
    maxTicks: 18,
    autoReleaseOnMax: true,
    moveSpeedMult: 0,
    applyTierToStaticHits: true,
    chargeVfxType: 'asura_wave_charge',
    tiers: [
      { minTicks: 0, tierId: 'instant', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
      { minTicks: 12, tierId: 'charged', damageMult: 1.24, scaleX: 1.18, scaleY: 1.22, cueTag: 'wm_draw_ex_max' },
    ],
  },
  projectile: {
    shape: 'rect',
    spawnOffsetX: 60,
    spawnZ: 12,
    spawnAtRawTick: 15,
    speedX: 920,
    accelX: -240,
    minSpeedX: 460,
    maxDistancePx: 580,
    lifeTicks: 48,
    halfW: 112,
    halfY: 128,
    height: 155,
    growthPerTick: { halfW: 0.8, halfY: 0.9 },
    pierce: true,
    perTargetHitIntervalTicks: 5,
    maxHitsPerTarget: 2,
    pushVx: 240,
    pullStrength: 0,
    reflectable: false,
    damageMode: 'physical_percent',
    perHitPercent: 1980,
    perHitFixed: 0,
    perHitPoise: 18,
    hitstopMult: 1.1,
    hitstunTicks: 26,
    launch: { x: 210, y: 0, z: 120 },
    element: null,
    statusInflict: null,
    vfxType: 'wm_draw_ex_wave',
  },
  morphs: [
    {
      id: 'wm_ex_lightsabre',
      whenWeapon: ['lightsabre'],
      patch: {
        projectile: {
          speedX: 1120,
          statusInflict: { type: 'electrocution', chance: 0.65, basePower: 1200 },
        },
        vfxOverride: 'wm_lightsabre_arc',
      },
    },
    {
      id: 'wm_ex_short_sword',
      whenWeapon: ['short_sword'],
      patch: {
        projectile: {
          speedX: 520,
          minSpeedX: 220,
          lifeTicks: 66,
          perTargetHitIntervalTicks: 6,
          maxHitsPerTarget: 4,
          perHitPercent: 1080,
        },
      },
    },
    {
      id: 'wm_ex_zanbato',
      whenWeapon: ['zanbato'],
      patch: {
        charge: {
          tiers: [
            { minTicks: 0, tierId: 'instant', damageMult: 1.05, scaleX: 1.05, scaleY: 1.05 },
            { minTicks: 14, tierId: 'charged', damageMult: 1.38, scaleX: 1.25, scaleY: 1.3, cueTag: 'wm_zanbato_flash' },
          ],
        },
        extraSuperArmor: [1, 34],
        projectile: { pushVx: 360 },
      },
    },
    {
      id: 'wm_ex_katana',
      whenWeapon: ['katana'],
      patch: { extraHitStatus: { type: 'bleeding', chance: 0.85, basePower: 1350 } },
    },
    {
      id: 'wm_ex_bludgeon',
      whenWeapon: ['bludgeon'],
      patch: { extraHitStatus: { type: 'stun', chance: 0.65, basePower: 0 }, poiseMult: 1.3 },
    },
  ],
  delegation: { tier: 'P0', replacesLegacyCharge: true, replacesLegacyRepeat: true, keepStaticTimelineHits: true },
};

/** V36 (WS-0 #8 + WS-2 + Batch 0 + WS-3 B12/B34): Candidate-rule-36 primitive forms (strictly gated on weaponRules >= 36). */
const V36_CORE_SKILL_FORMS: Readonly<Record<string, SkillFormSpecV36>> = {
  // --- Batch 0 Slice A · Weapon Master V36 Active & Remade Ultimate Specs ---
  wm_draw_sword_ex: BATCH0_WM_DRAW_SWORD_EX,

  wm_heart_piercer: {
    keepStaticTimelineHits: true,
    delegation: { tier: 'P0', keepStaticTimelineHits: true, replacesLegacySecondary: true },
    secondaryTrigger: {
      id: 'wm_heart_piercer_rift',
      triggerKey: 'same_slot',
      windowTicks: [19, 34],
      autoTriggerOnExpire: true,
      allowDuringOtherAction: true,
      maxTriggers: 1,
      bindEntityKind: 'none',
      effect: 'detonate_mark',
      followupHit: {
        activeTicks: [0, 1],
        hitbox: { x: [10, 450], y: [-110, 110], z: [0, 160] },
        damageMode: 'physical_percent',
        percentValue: 4420,
        fixedValue: 0,
        basePoiseDamage: 34,
        hitstopMult: 1.4,
        hitstunTicks: 30,
        launch: { x: 160, y: 0, z: 180 },
        statusInflict: null,
        vfxType: 'wm_heart_rift_burst',
      },
      vfxType: 'wm_heart_rift_burst',
      hudHintText: '心剑裂痕引爆',
    },
  },

  wm_instant_flash: {
    keepStaticTimelineHits: true,
    delegation: { tier: 'P0', keepStaticTimelineHits: true, replacesLegacySecondary: true },
    secondaryTrigger: {
      id: 'wm_instant_flash_burst',
      triggerKey: 'same_slot',
      windowTicks: [20, 32],
      autoTriggerOnExpire: true,
      allowDuringOtherAction: true,
      maxTriggers: 1,
      bindEntityKind: 'none',
      effect: 'detonate_mark',
      followupBurstCount: 3,
      followupHit: {
        activeTicks: [0, 1],
        hitbox: { x: [-20, 440], y: [-115, 115], z: [0, 165] },
        damageMode: 'physical_percent',
        percentValue: 1920,
        fixedValue: 0,
        basePoiseDamage: 16,
        hitstopMult: 0.75,
        hitstunTicks: 24,
        launch: { x: 120, y: 0, z: 90 },
        statusInflict: null,
        vfxType: 'wm_instant_flash_burst',
      },
      vfxType: 'wm_instant_flash_burst',
      hudHintText: '瞬斩三段十字齐爆',
    },
  },

  wm_awakening2_myriad_swords: {
    keepStaticTimelineHits: true,
    delegation: { tier: 'P0', keepStaticTimelineHits: true, replacesLegacyRepeat: true, replacesLegacySecondary: true },
    compositePhases: [
      {
        id: 'wm_myriad_startup',
        phaseKind: 'static_hits',
        startTrigger: 'cast_start',
        replacesStaticHits: false,
        onInterrupt: 'cancel',
        damageBudgetRatio: 0.16,
        poiseBudgetRatio: 0.25,
      },
      {
        id: 'wm_myriad_array',
        phaseKind: 'projectile',
        startTrigger: 'at_raw_tick',
        triggerRawTick: 1,
        replacesStaticHits: false,
        onInterrupt: 'continue_detached',
        damageBudgetRatio: 0.84,
        poiseBudgetRatio: 0.75,
      },
    ],
    projectile: {
      shape: 'floating_array',
      spawnOffsetX: 0,
      spawnZ: 88,
      spawnAtRawTick: 1,
      speedX: 960,
      accelX: 0,
      minSpeedX: 960,
      maxDistancePx: 720,
      lifeTicks: 726,
      halfW: 52,
      halfY: 48,
      height: 120,
      pierce: false,
      perTargetHitIntervalTicks: 1,
      maxHitsPerTarget: 1,
      pushVx: 0,
      pullStrength: 0,
      reflectable: false,
      damageMode: 'physical_percent',
      perHitPercent: 360,
      perHitFixed: 0,
      perHitPoise: 4,
      hitstopMult: 0.2,
      hitstunTicks: 14,
      launch: { x: 20, y: 0, z: 0 },
      element: null,
      statusInflict: null,
      vfxType: 'wm_myriad_blade',
      floatingArray: {
        bladeCount: 12,
        formation: 'arc_overhead',
        orbitRadiusX: 88,
        orbitRadiusY: 36,
        hoverZ: 96,
        followHost: true,
        autoFireIntervalTicks: 24,
        autoFireCountPerPulse: 2,
        homingSpeedPxPerSec: 960,
        homingRangePx: 640,
        perTargetMaxHitsAcrossArray: 20,
        volleyOnSecondaryTrigger: true,
        volleyDamageShareRatio: 4800 / (360 * 12),
        volleyPercentValue: 4800,
        volleyConvergenceOffsetX: 140,
        volleyExplosionRadiusPx: 380,
      },
    },
    secondaryTrigger: {
      id: 'wm_myriad_swords_volley',
      triggerKey: 'same_slot',
      windowTicks: [35, 722],
      autoTriggerOnExpire: true,
      allowDuringOtherAction: true,
      maxTriggers: 1,
      bindEntityKind: 'projectile',
      effect: 'fire_volley',
      vfxType: 'awakening_tempest',
      hudHintText: caption("万刃回环·齐射终结"),
    },
  },

  wm_meteor_fall: {
    keepStaticTimelineHits: true,
    delegation: { tier: 'P0', keepStaticTimelineHits: true, replacesLegacyCharge: true },
    airCast: {
      mode: 'both',
      minZ: 0,
      maxPerJump: 1,
      hoverGravityMult: 0,
      maxHoverTicks: 42,
      recoilVz: 0,
      landingCancel: false,
    },
    compositePhases: [
      {
        id: 'wm_meteor_aim',
        phaseKind: 'charge',
        startTrigger: 'cast_start',
        replacesStaticHits: false,
        onInterrupt: 'cancel',
        damageBudgetRatio: 0,
        poiseBudgetRatio: 0,
      },
      {
        id: 'wm_meteor_rain',
        phaseKind: 'projectile',
        startTrigger: 'on_charge_release',
        replacesStaticHits: false,
        onInterrupt: 'continue_detached',
        damageBudgetRatio: 0.494,
        poiseBudgetRatio: 0.5,
      },
      {
        id: 'wm_meteor_slam',
        phaseKind: 'static_hits',
        startTrigger: 'on_charge_release',
        replacesStaticHits: false,
        onInterrupt: 'cancel',
        damageBudgetRatio: 0.506,
        poiseBudgetRatio: 0.5,
      },
    ],
    charge: {
      holdAtRawTick: 15,
      maxTicks: 27,
      autoReleaseOnMax: true,
      moveSpeedMult: 0,
      applyTierToStaticHits: true,
      chargeVfxType: 'meteor_blades',
      aim: {
        aimMode: 'xy_reticle',
        initialOffsetX: 140,
        minOffsetX: 20,
        maxOffsetX: 400,
        maxOffsetY: 110,
        cursorSpeedPxPerSec: 360,
        reticleRadiusPx: 140,
        clampToViewport: true,
      },
      tiers: [
        { minTicks: 0, tierId: 'meteor_rain', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
      ],
    },
    projectile: {
      shape: 'falling_barrage',
      spawnOffsetX: 140,
      spawnZ: 220,
      spawnAtRawTick: 15,
      speedX: 0,
      accelX: 0,
      minSpeedX: 0,
      maxDistancePx: 500,
      lifeTicks: 40,
      halfW: 120,
      halfY: 78,
      height: 160,
      pierce: true,
      perTargetHitIntervalTicks: 1,
      maxHitsPerTarget: 1,
      pushVx: 0,
      pullStrength: 0,
      reflectable: false,
      damageMode: 'physical_percent',
      perHitPercent: 420,
      perHitFixed: 0,
      perHitPoise: 8,
      hitstopMult: 0.3,
      hitstunTicks: 16,
      launch: { x: 0, y: 0, z: 30 },
      element: null,
      statusInflict: { type: 'immobilize', chance: 0.45, basePower: 0 },
      vfxType: 'meteor_blades',
      fallingBarrage: {
        waveCount: 3,
        projectilesPerWave: 6,
        waveIntervalTicks: 9,
        zoneOffsetX: 140,
        zoneHalfW: 100,
        zoneHalfY: 60,
        spawnZ: 220,
        fallVz: 1100,
        pattern: 'target_biased',
        impactRadiusPx: 135,
        shadowLeadTicks: 4,
        detachedFromCaster: true,
        maxHitsPerTargetAcrossWaves: 6,
      },
    },
  },

  spitfire_q: {
    delegation: { tier: 'P2', replacesStaticHits: true },
    projectile: {
      shape: 'rect',
      spawnOffsetX: 24,
      spawnZ: 32,
      spawnAtRawTick: 4,
      speedX: 380,
      accelX: 0,
      minSpeedX: 380,
      maxDistancePx: 435,
      lifeTicks: 76,
      halfW: 34,
      halfY: 56,
      height: 105,
      pierce: true,
      perTargetHitIntervalTicks: 6,
      maxHitsPerTarget: 1,
      pushVx: 140,
      pullStrength: 0,
      reflectable: true,
      damageMode: 'physical_percent',
      perHitPercent: 3120,
      perHitFixed: 0,
      perHitPoise: 28,
      hitstopMult: 1.3,
      hitstunTicks: 30,
      launch: { x: 140, y: 0, z: 180 },
      element: null,
      statusInflict: null,
      vfxType: 'hand_fire_cannon',
      tierRow: 'instant',
    },
  },

  // --- WS-2 / WS-0 #2: Mechanic Single-Track Unified Fields (zero legacyRunners!) ---
  mechanic_a: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'mechanic_rx78',
      maxInstancesSameKind: 3,
      radiusPx: 135,
      durationTicks: 300,
      pulsePeriodTicks: 300,
      spawnOffsetX: 48,
      moveSpeedPxPerSec: 235,
      damageMode: 'magical_percent',
      perPulsePercent: 930,
      perPulsePoise: 14,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
      behaviorMode: 'rx78_seeker_bomb',
      contactExplodeDistPx: 48,
      countdownTicks: 300,
      explodeRadiusPx: 135,
      explodeDamageMult: 1.0,
      commandHooks: {
        acceptsDetonate: true,
        detonateMode: 'fly_to_cursor',
        acceptsMechanicImprove: true,
      },
    },
  },
  mechanic_s: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'turret',
      shape: 'circle',
      dedupeKey: 'mechanic_ez8',
      maxInstancesSameKind: 2,
      radiusPx: 185,
      durationTicks: 240,
      pulsePeriodTicks: 70,
      spawnOffsetX: 60,
      damageMode: 'magical_percent',
      perPulsePercent: 680,
      perPulsePoise: 16,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'summons_mech_atlas',
      behaviorMode: 'ez8_countdown_bomb',
      countdownTicks: 70,
      explodeRadiusPx: 185,
      explodeDamageMult: 1.65,
      commandHooks: {
        acceptsDetonate: true,
        detonateMode: 'fly_to_cursor',
        acceptsMechanicImprove: true,
      },
    },
  },
  mechanic_d: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
  },
  mechanic_f: {
    delegation: { tier: 'P2', replacesLegacyZone: true, replacesLegacySecondary: true },
    field: {
      kind: 'moving_orb',
      shape: 'circle',
      dedupeKey: 'mechanic_g_series',
      maxInstancesSameKind: 1,
      radiusPx: 190,
      durationTicks: 420,
      pulsePeriodTicks: 24,
      spawnOffsetX: 54,
      moveSpeedPxPerSec: 260,
      damageMode: 'magical_percent',
      perPulsePercent: 280,
      perPulsePoise: 4,
      element: 'light',
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      vfxType: 'summons_mech_atlas',
      behaviorMode: 'g_series_tri_form',
      commandHooks: {
        acceptsMechanicImprove: true,
        acceptsDroneMorph: true,
      },
    },
    secondaryTrigger: {
      id: 'mechanic_g_morph',
      triggerKey: 'same_slot',
      windowTicks: [1, 420],
      autoTriggerOnExpire: false,
      allowDuringOtherAction: true,
      maxTriggers: 99,
      refreshWindowOnTrigger: true,
      bindEntityKind: 'field',
      bindFieldDedupeKeys: ['mechanic_g_series'],
      effect: 'toggle_entity_state',
      vfxType: 'summons_mech_atlas',
      hudHintText: 'G系变形 (G-1/G-2/G-3)',
    },
  },

  // --- WS-2 / WS-0 #3: Summoner Single-Track Unified Fields (40s = 2400t, persistAcrossRooms: true) ---
  summoner_g: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
  },
  summoner_s: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_hoder',
      maxInstancesSameKind: 1,
      radiusPx: 112,
      durationTicks: 2400,
      pulsePeriodTicks: 42,
      spawnOffsetX: 44,
      moveSpeedPxPerSec: 210,
      damageMode: 'magical_percent',
      perPulsePercent: 240,
      perPulsePoise: 5,
      element: null,
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36('hoder', '投石', '爆弹三连', 42, 54, 112, 240, 310, 5, 6, null),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_d: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_ador',
      maxInstancesSameKind: 1,
      radiusPx: 120,
      durationTicks: 2400,
      pulsePeriodTicks: 37,
      spawnOffsetX: 48,
      moveSpeedPxPerSec: 225,
      damageMode: 'magical_percent',
      perPulsePercent: 290,
      perPulsePoise: 5,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.35, basePower: 155 },
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36(
        'ador',
        '炎斩',
        '烈焰突刺',
        37,
        48,
        120,
        290,
        365,
        5,
        7,
        { type: 'burn', chance: 0.35, basePower: 155 },
      ),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_f: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_sandor',
      maxInstancesSameKind: 1,
      radiusPx: 132,
      durationTicks: 2400,
      pulsePeriodTicks: 48,
      spawnOffsetX: 52,
      moveSpeedPxPerSec: 195,
      damageMode: 'magical_percent',
      perPulsePercent: 320,
      perPulsePoise: 7,
      element: null,
      auraMods: { drRatio: 0.1 },
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36('sandor', '重盾劈砍', '挑衅震击', 48, 60, 132, 320, 410, 7, 9, null),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_h: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_hulk',
      maxInstancesSameKind: 1,
      radiusPx: 166,
      durationTicks: 2400,
      pulsePeriodTicks: 41,
      spawnOffsetX: 56,
      moveSpeedPxPerSec: 220,
      damageMode: 'magical_percent',
      perPulsePercent: 410,
      perPulsePoise: 8,
      element: 'fire',
      statusInflict: { type: 'burn', chance: 0.4, basePower: 185 },
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36(
        'hulk',
        '炎斧横扫',
        '烈焰裂地斩',
        41,
        56,
        166,
        410,
        520,
        8,
        10,
        { type: 'burn', chance: 0.4, basePower: 185 },
      ),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_q: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_louise',
      maxInstancesSameKind: 1,
      radiusPx: 210,
      durationTicks: 2400,
      pulsePeriodTicks: 50,
      spawnOffsetX: 56,
      moveSpeedPxPerSec: 200,
      damageMode: 'magical_percent',
      perPulsePercent: 450,
      perPulsePoise: 8,
      element: 'ice',
      statusInflict: { type: 'freeze', chance: 0.35, basePower: 0 },
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36(
        'louise',
        '冰针连射',
        '陨星火雨',
        50,
        64,
        210,
        450,
        580,
        8,
        10,
        { type: 'freeze', chance: 0.35, basePower: 0 },
      ),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_w: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_echeverria',
      maxInstancesSameKind: 1,
      radiusPx: 225,
      durationTicks: 2400,
      pulsePeriodTicks: 36,
      spawnOffsetX: 60,
      moveSpeedPxPerSec: 215,
      damageMode: 'magical_percent',
      perPulsePercent: 520,
      perPulsePoise: 9,
      element: 'light',
      statusInflict: { type: 'electrocution', chance: 0.35, basePower: 190 },
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36(
        'echeverria',
        '雷光射线',
        '超载元素波',
        36,
        54,
        225,
        520,
        680,
        9,
        12,
        { type: 'electrocution', chance: 0.35, basePower: 190 },
      ),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_e: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_kuruta',
      maxInstancesSameKind: 1,
      radiusPx: 145,
      durationTicks: 2400,
      pulsePeriodTicks: 46,
      spawnOffsetX: 64,
      moveSpeedPxPerSec: 230,
      damageMode: 'magical_percent',
      perPulsePercent: 520,
      perPulsePoise: 10,
      element: 'fire',
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36('kuruta', '巨斧重击', '震地碎岩', 46, 62, 145, 520, 660, 10, 13, null),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_r: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_kasijas',
      maxInstancesSameKind: 1,
      radiusPx: 180,
      durationTicks: 2400,
      pulsePeriodTicks: 34,
      spawnOffsetX: 72,
      moveSpeedPxPerSec: 255,
      damageMode: 'magical_percent',
      perPulsePercent: 620,
      perPulsePoise: 12,
      element: null,
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36('kasijas', '剑气纵斩', '千鬼杀', 34, 52, 180, 620, 820, 12, 16, null),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },
  summoner_t: {
    delegation: { tier: 'P2', replacesLegacyZone: true },
    field: {
      kind: 'summon_ai',
      shape: 'circle',
      dedupeKey: 'summoner_lamos',
      maxInstancesSameKind: 1,
      radiusPx: 220,
      durationTicks: 2400,
      pulsePeriodTicks: 32,
      spawnOffsetX: 78,
      moveSpeedPxPerSec: 250,
      damageMode: 'magical_percent',
      perPulsePercent: 720,
      perPulsePoise: 14,
      element: 'dark',
      clearOnRoomExit: false,
      persistAcrossRooms: true,
      behaviorMode: 'multi_skill_summon',
      multiAttackCycle: makeSummonAttackCycleV36('lamos', '月蚀重击', '蚀月射线', 32, 48, 220, 720, 960, 14, 18, null),
      commandHooks: SUMMONER_V36_COMMAND_HOOKS,
      vfxType: 'summons_mech_atlas',
    },
  },

  // --- WS-2 P1-4: Kunoichi Six Paths V36 (480t window, 4t stagger, 0.65 / 0.75, replay_burst_all) ---
  kun_h: {
    delegation: { tier: 'P2', replacesLegacyZone: true, replacesLegacySecondary: true },
    field: {
      kind: 'shadow_recorder',
      shape: 'circle',
      dedupeKey: 'kun_six_paths',
      maxInstancesSameKind: 1,
      radiusPx: 140,
      durationTicks: 480,
      pulsePeriodTicks: 4,
      maxRecordedSkills: 6,
      element: 'fire',
      clearOnRoomExit: true,
      vfxType: 'fire_ninjutsu',
    },
    secondaryTrigger: {
      id: 'kun_six_paths_burst',
      triggerKey: 'same_slot',
      windowTicks: [1, 480],
      autoTriggerOnExpire: false,
      allowDuringOtherAction: true,
      maxTriggers: 1,
      bindEntityKind: 'field',
      bindFieldDedupeKeys: ['kun_six_paths'],
      effect: 'replay_burst_all',
      vfxType: 'fire_ninjutsu',
      hudHintText: '再按 H 齐爆六道残影',
    },
  },

  // --- WS-2 P1-3: Declarative AirCastSpec unifying kun_a & nen_master_x hardcoding ---
  kun_a: {
    delegation: { tier: 'P2' },
    airCast: {
      mode: 'both',
      minZ: 1,
      maxPerJump: 2,
      hoverGravityMult: 0.35,
      maxHoverTicks: 24,
      recoilVz: 140,
      landingCancel: true,
    },
  },
  nen_master_x: {
    delegation: { tier: 'P2' },
    airCast: {
      mode: 'both',
      minZ: 1,
      maxPerJump: 3,
      hoverGravityMult: 0.45,
      maxHoverTicks: 24,
      recoilVz: 120,
      landingCancel: true,
      requiresBuff: 'form:tiger',
    },
  },
};

export const V36_SKILL_FORMS: Readonly<Record<string, SkillFormSpecV36>> = Object.freeze({
  ...V36_EXTENSION_FORMS_B12,
  ...V36_EXTENSION_FORMS_B34,
  ...V36_CORE_SKILL_FORMS,
});

/**
 * V36 (WS-0 #14 / WS-2 P1-4): Explicit Kunoichi Six Paths recording allowlist (fire ninjutsu active skills only).
 * Excludes kun_x, kun_z, kun_g, kun_h, awakenings (R/T/Y), universal skills, and shadow replays.
 */
export const KUNOICHI_SIX_PATHS_ALLOWLIST: ReadonlySet<string> = new Set([
  'kun_a',
  'kun_s',
  'kun_d',
  'kun_f',
  'kun_q',
  'kun_w',
  'kun_e',
  'kun_flying_swallow',
  'kun_fuma_shuriken',
  'kun_orochi',
]);

/** Resolve declarative AirCastSpec for any skill under weaponRules >= 36 (unifies formSpec.airCast & skill.airCast). */
export function resolveEffectiveAirCastSpec(
  skill: SkillDefinition,
  formSpec?: SkillFormSpecV36 | SkillFormSpec | null,
  weaponRules = 36,
  revisedCasts = true,
): AirCastSpec | null {
  if (weaponRules < 36 || isStudioTimeline(skill)) return null;
  const fromForm =
    (formSpec as SkillFormSpecV36 | undefined)?.airCast ??
    (skill.formSpec as SkillFormSpecV36 | undefined)?.airCast ??
    V36_SKILL_FORMS[skill.id]?.airCast;
  if (fromForm) return fromForm;
  if (skill.airCast) {
    const raw = skill.airCast;
    return {
      mode: raw.mode,
      minZ: raw.minZ ?? 1,
      maxPerJump: raw.maxPerJump ?? 1,
      hoverGravityMult: raw.hoverGravityMult ?? 0.55,
      maxHoverTicks: raw.maxHoverTicks ?? 18,
      recoilVz: raw.recoilVz ?? 0,
      recoilVx: raw.recoilVx,
      landingCancel:
        raw.landingCancel ?? ('landingBehavior' in raw ? raw.landingBehavior !== 'continue_on_ground' : true),
      requiresBuff: raw.requiresBuff,
      airOnlyOverride: 'airOnlyOverride' in raw ? raw.airOnlyOverride : undefined,
    };
  }
  return revisedCasts ? extraAirCast(skill.id) : null;
}

/**
 * Deterministic V35 primitive compiler for all 43 Voyage schools (602 skills) and 22 `signature-options.json` (`alt_*`).
 * Strictly gated to `weaponRules >= 35` and skipped for Hitbox Studio timelines, pure buffs, basic X/Z, and R/T/Y awakenings.
 * Conserves exact total `percentValue`, `fixedValue`, and `basePoiseDamage` budget from `skill.timeline.hits`.
 */
export function compileVoyageAndOptionFormSpecV35(
  skill: SkillDefinition,
  jobId?: PlayableJobId,
  weaponRules = 35,
): SkillFormSpec | null {
  if (weaponRules < 35 || isStudioTimeline(skill)) return null;
  if (!skill.timeline.hits.length) return null;

  const isVoy = skill.id.startsWith('voy_');
  const isAlt = skill.id.startsWith('alt_');
  if (!isVoy && !isAlt) return null;
  if (isVoy && !VOYAGE_COMPILED_SLOTS.has(skill.slotKey)) return null;

  const formCache = weaponRules >= 36 ? v36CompiledFormCache : v35CompiledFormCache;
  const cached = formCache.get(skill);
  if (cached !== undefined) return cached;

  const hits = skill.timeline.hits;
  const first = hits[0]!;
  const last = hits[hits.length - 1]!;
  const totalPct = hits.reduce((s, h) => s + h.percentValue, 0);
  const totalFixed = hits.reduce((s, h) => s + h.fixedValue, 0);
  const totalPoise = Math.max(1, hits.reduce((s, h) => s + h.basePoiseDamage, 0));
  const maxReach = Math.max(96, ...hits.map((h) => h.hitbox.x[1]));
  const minLeft = Math.min(0, ...hits.map((h) => h.hitbox.x[0]));
  const maxDepth = Math.max(36, ...hits.map((h) => Math.max(Math.abs(h.hitbox.y[0]), Math.abs(h.hitbox.y[1]))));
  const maxHeight = Math.max(108, ...hits.map((h) => h.hitbox.z[1]));
  const firstStart = Math.max(2, first.activeTicks[0]);
  const damageMode = first.damageMode;
  const status = last.statusInflict ?? first.statusInflict ?? null;

  let voyageId: VoyageId | null = null;
  let formName: string | null = null;
  let element: ElementType | null = elementForStatus(status);
  let archetype: CompiledArchetype = 'rekka';

  if (isVoy) {
    const rawJob = jobId && isVoyage(jobId) ? jobId : skill.id.slice(4, skill.id.lastIndexOf('_'));
    if (!isVoyage(rawJob)) {
      formCache.set(skill, null);
      return null;
    }
    voyageId = rawJob;
    element = voyages[voyageId].element;
    formName = resolveVoyageSlotForm(voyageId, skill.slotKey, weaponRules);
    if (!formName) {
      formCache.set(skill, null);
      return null;
    }
    if (weaponRules >= 36 && isVoyageGrabSlotV36(voyageId, skill.slotKey)) {
      archetype = 'grab';
    } else {
      switch (formName) {
        case 'wave':
        case 'arc':
          archetype = 'wave_charge';
          break;
        case 'beam':
          archetype = 'beam_proj';
          break;
        case 'break':
        case 'fall':
          archetype = 'column_fall';
          break;
        case 'salvo':
          archetype = 'channel_salvo';
          break;
        case 'storm':
          archetype = 'channel_storm';
          break;
        case 'snare':
          archetype =
            weaponRules < 36 && (skill.slotKey === 'A' || skill.slotKey === 'F') && maxReach <= 190
              ? 'grab'
              : 'channel_storm';
          break;
        case 'ward':
          archetype = 'field_ward';
          break;
        case 'summon_ai':
          archetype = 'summon_ai';
          break;
        case 'support_aura':
          archetype = 'support_aura';
          break;
        case 'counter_dash':
          archetype = 'counter_dash';
          break;
        case 'transform_afterform':
          archetype = 'transform_afterform';
          break;
        case 'rush':
        case 'blink':
        case 'pounce':
        default:
          archetype = 'rekka';
          break;
      }
    }
  } else {
    archetype = ALT_OPTION_ARCHETYPES[skill.id] ?? 'rekka';
  }

  let spec: SkillFormSpec;

  switch (archetype) {
    case 'wave_charge': {
      const hitCount = Math.min(3, Math.max(2, hits.length));
      const perPct = totalPct > 0 ? Math.max(1, Math.round(totalPct / hitCount)) : 0;
      const perFix = totalFixed > 0 ? Math.max(1, Math.round(totalFixed / hitCount)) : 0;
      const perPoise = Math.max(1, Math.round(totalPoise / hitCount));
      const holdAt = Math.max(1, Math.min(4, firstStart - 1));
      const travelDist = Math.max(180, maxReach);
      spec = {
        delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyCharge: true },
        charge: {
          holdAtRawTick: holdAt,
          maxTicks: 22,
          autoReleaseOnMax: false,
          moveSpeedMult: 0,
          chargeVfxType: 'asura_wave_charge',
          tiers: [
            {
              minTicks: 0,
              tierId: 'instant',
              damageMult: 1.0,
              scaleX: 1.0,
              scaleY: 1.0,
              overrideProjectile: { tierRow: 'instant' },
            },
            {
              minTicks: 10,
              tierId: 'charged',
              damageMult: 1.24,
              scaleX: 1.2,
              scaleY: 1.28,
              cueTag: `${skill.id}_charged`,
              overrideProjectile: {
                maxDistancePx: Math.round(travelDist * 1.2),
                halfW: Math.min(82, Math.max(58, Math.round(maxReach * 0.34))),
                tierRow: 'charged',
              },
            },
          ],
        },
        projectile: {
          shape: 'crescent',
          spawnOffsetX: 24,
          spawnZ: 0,
          spawnAtRawTick: Math.min(6, firstStart),
          speedX: 490,
          accelX: -60,
          minSpeedX: 280,
          maxDistancePx: travelDist,
          lifeTicks: Math.max(36, Math.ceil((travelDist / 280) * 60) + 12),
          halfW: Math.min(72, Math.max(52, Math.round(maxReach * 0.28))),
          halfY: Math.max(52, maxDepth),
          height: maxHeight,
          pierce: true,
          perTargetHitIntervalTicks: 5,
          maxHitsPerTarget: hitCount,
          pushVx: 85,
          pullStrength: 0,
          reflectable: true,
          damageMode,
          perHitPercent: perPct,
          perHitFixed: perFix,
          perHitPoise: perPoise,
          hitstopMult: last.hitstopMult,
          hitstunTicks: last.hitstunTicks,
          launch: { ...last.launch },
          element,
          statusInflict: status,
          vfxType: first.vfxType || 'asura_wave_crescent',
          tierRow: 'instant',
        },
      };
      break;
    }

    case 'beam_proj': {
      const hitCount = Math.min(3, Math.max(2, hits.length));
      const perPct = totalPct > 0 ? Math.max(1, Math.round(totalPct / hitCount)) : 0;
      const perFix = totalFixed > 0 ? Math.max(1, Math.round(totalFixed / hitCount)) : 0;
      const perPoise = Math.max(1, Math.round(totalPoise / hitCount));
      const travelDist = Math.max(260, maxReach);
      spec = {
        delegation: { tier: 'P2', replacesStaticHits: true },
        projectile: {
          shape: 'rect',
          spawnOffsetX: 24,
          spawnZ: 24,
          spawnAtRawTick: Math.min(6, firstStart),
          speedX: 1180,
          accelX: 0,
          minSpeedX: 1180,
          maxDistancePx: travelDist,
          lifeTicks: Math.max(22, Math.ceil((travelDist / 1180) * 60) + 10),
          halfW: Math.min(115, Math.max(72, Math.round(maxReach * 0.3))),
          halfY: Math.max(38, maxDepth),
          height: Math.max(96, maxHeight),
          pierce: true,
          perTargetHitIntervalTicks: 4,
          maxHitsPerTarget: hitCount,
          pushVx: 75,
          pullStrength: 0,
          reflectable: true,
          damageMode,
          perHitPercent: perPct,
          perHitFixed: perFix,
          perHitPoise: perPoise,
          hitstopMult: last.hitstopMult,
          hitstunTicks: last.hitstunTicks,
          launch: { ...last.launch },
          element,
          statusInflict: status,
          vfxType: 'laser_beam_sheet',
          tierRow: 'instant',
        },
      };
      break;
    }

    case 'column_fall': {
      const colCount = Math.min(4, Math.max(2, hits.length >= 2 ? hits.length : 3));
      const perPct = totalPct > 0 ? Math.max(1, Math.round(totalPct / colCount)) : 0;
      const perFix = totalFixed > 0 ? Math.max(1, Math.round(totalFixed / colCount)) : 0;
      const perPoise = Math.max(1, Math.round(totalPoise / colCount));
      const stepPx = Math.max(68, Math.round((maxReach - 48) / Math.max(1, colCount - 1)));
      const halfW = Math.max(46, Math.round(stepPx * 0.54));
      const vfx =
        element === 'ice'
          ? 'asura_ice_columns'
          : element === 'fire'
            ? 'asura_fire_columns'
            : first.vfxType || 'asura_fire_columns';
      const isChargedBreaker =
        formName === 'break' || skill.id === 'alt_redscale' || skill.id === 'alt_toll';
      const holdAt = Math.max(1, Math.min(4, firstStart - 1));
      spec = {
        delegation: {
          tier: 'P2',
          replacesStaticHits: true,
          ...(isChargedBreaker ? { replacesLegacyCharge: true } : {}),
        },
        ...(isChargedBreaker
          ? {
              charge: {
                holdAtRawTick: holdAt,
                maxTicks: 22,
                autoReleaseOnMax: false,
                moveSpeedMult: 0,
                chargeVfxType: 'asura_wave_charge',
                tiers: [
                  {
                    minTicks: 0,
                    tierId: 'instant',
                    damageMult: 1.0,
                    scaleX: 1.0,
                    scaleY: 1.0,
                  },
                  {
                    minTicks: 10,
                    tierId: 'charged',
                    damageMult: 1.24,
                    scaleX: 1.22,
                    scaleY: 1.25,
                    cueTag: `${skill.id}_charged`,
                  },
                ],
              },
            }
          : {}),
        projectile: {
          shape: 'ground_column_chain',
          spawnOffsetX: 52,
          spawnZ: 0,
          spawnAtRawTick: Math.min(6, firstStart),
          speedX: 0,
          accelX: 0,
          minSpeedX: 0,
          maxDistancePx: Math.max(240, stepPx * colCount),
          lifeTicks: 24,
          halfW,
          halfY: Math.max(54, maxDepth),
          height: Math.max(124, maxHeight),
          pierce: true,
          perTargetHitIntervalTicks: 5,
          maxHitsPerTarget: 1,
          pushVx: 0,
          pullStrength: formName === 'fall' ? 2.2 : 0,
          chainStepPx: stepPx,
          chainCount: colCount,
          chainIntervalTicks: 4,
          reflectable: false,
          damageMode,
          perHitPercent: perPct,
          perHitFixed: perFix,
          perHitPoise: perPoise,
          hitstopMult: last.hitstopMult,
          hitstunTicks: last.hitstunTicks,
          launch: { ...last.launch },
          element,
          statusInflict: status,
          vfxType: vfx,
        },
      };
      break;
    }

    case 'channel_salvo':
    case 'channel_storm': {
      const isStorm = archetype === 'channel_storm';
      const loopPulses = Math.min(5, Math.max(2, hits.length));
      const loopPeriod = 5;
      const totalPulses = loopPulses + 1; // loopPulses + finisher
      const pctParts = splitBudgetInt(totalPct, totalPulses);
      const fixParts = splitBudgetInt(totalFixed, totalPulses);
      const poiseParts = splitBudgetInt(totalPoise, totalPulses);
      const loopPct = pctParts[0] ?? 0;
      const loopFix = fixParts[0] ?? 0;
      const loopPoise = Math.max(1, poiseParts[0] ?? 1);
      const finPct = Math.max(0, totalPct - loopPct * loopPulses);
      const finFix = Math.max(0, totalFixed - loopFix * loopPulses);
      const finPoise = Math.max(1, totalPoise - loopPoise * loopPulses);
      const xMin = isStorm ? Math.min(-64, minLeft) : Math.min(0, minLeft);
      const vfx = isStorm ? 'suction_vortex_loop' : first.vfxType || 'gatling_barrage';
      spec = {
        delegation: { tier: 'P2', replacesStaticHits: true },
        channel: {
          startupTicks: Math.min(5, Math.max(2, firstStart - 1)),
          loopPeriodTicks: loopPeriod,
          minLoopTicks: loopPulses * loopPeriod,
          maxLoopTicks: loopPulses * loopPeriod,
          sustainMode: 'timed',
          moveSpeedMult: isStorm ? 0 : 0.25,
          allowTurn: false,
          tapAttackFires: false,
          tapSpeedupCap: 1.6,
          cancelOnJump: false,
          pullStrength: isStorm ? 4.4 : 0,
          loopHit: makeHit(
            [0, 3],
            { x: [xMin, maxReach], y: [-maxDepth, maxDepth], z: [0, maxHeight] },
            damageMode,
            loopPct,
            loopFix,
            loopPoise,
            0.42,
            16,
            { x: isStorm ? -60 : 35, y: 0, z: 18 },
            vfx,
            null,
          ),
          finisherHit: makeHit(
            [0, 4],
            { x: [xMin, Math.round(maxReach * 1.06)], y: [-maxDepth, maxDepth], z: [0, maxHeight] },
            damageMode,
            finPct,
            finFix,
            finPoise,
            last.hitstopMult,
            last.hitstunTicks,
            { ...last.launch },
            first.vfxType || vfx,
            status,
          ),
          finisherTicks: 8,
          vfxType: vfx,
        },
      };
      break;
    }

    case 'grab': {
      spec = {
        delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyGrab: true },
        grabSeq: makeStandardGrabSpec({
          damageMode,
          pct: totalPct,
          fix: totalFixed,
          poise: totalPoise,
          warpRangePx: weaponRules >= 36 ? Math.max(125, Math.min(220, Math.round(maxReach * 0.78))) : undefined,
          holdTicks: weaponRules >= 36 ? 18 : 16,
          invulnTicks: weaponRules >= 36 ? 24 : 20,
          vfxRelease: first.vfxType || 'grab_slam_and_cannon',
          vfxCannon: 'grab_slam_and_cannon',
          shockwaveRadiusPx: weaponRules >= 36 ? 145 : undefined,
          status,
          launch: { x: Math.max(95, last.launch.x), y: 0, z: Math.max(210, last.launch.z) },
          path:
            weaponRules >= 36
              ? [
                  { tick: 0, relX: 52, relY: 0, relZ: 12, angleDeg: 0 },
                  { tick: 7, relX: 46, relY: 0, relZ: 76, angleDeg: -45 },
                  { tick: 13, relX: 66, relY: 0, relZ: 90, angleDeg: -120 },
                  { tick: 18, relX: 82, relY: 0, relZ: 0, angleDeg: -180 },
                ]
              : [
                  { tick: 0, relX: 52, relY: 0, relZ: 12, angleDeg: 0 },
                  { tick: 7, relX: 44, relY: 0, relZ: 74, angleDeg: -45 },
                  { tick: 12, relX: 64, relY: 0, relZ: 88, angleDeg: -120 },
                  { tick: 16, relX: 78, relY: 0, relZ: 0, angleDeg: -180 },
                ],
        }),
      };
      break;
    }

    case 'summon_ai': {
      const pulseCount = 5;
      const perPulsePct = totalPct > 0 ? Math.max(1, Math.round((totalPct * 0.55) / pulseCount)) : 0;
      const perPulseFix = totalFixed > 0 ? Math.max(1, Math.round((totalFixed * 0.55) / pulseCount)) : 0;
      const perPulsePoise = Math.max(1, Math.round((totalPoise * 0.55) / pulseCount));
      const durMult = voyageId ? CADENCE_PROFILES_V36[voyages[voyageId].cadence].fieldDurationMult : 1;
      spec = {
        delegation: { tier: 'P2', replacesLegacyZone: true },
        field: {
          kind: 'summon_ai',
          shape: 'circle',
          dedupeKey: `voy_summon_${voyageId ?? skill.id}_${skill.slotKey}`,
          maxInstancesSameKind: 2,
          radiusPx: Math.max(145, Math.min(220, Math.round(maxReach * 0.85))),
          durationTicks: Math.round(360 * durMult),
          pulsePeriodTicks: 32,
          spawnOffsetX: 64,
          moveSpeedPxPerSec: 235,
          damageMode,
          perPulsePercent: perPulsePct,
          perPulseFixed: perPulseFix,
          perPulsePoise,
          element,
          statusInflict: status,
          clearOnRoomExit: false,
          persistAcrossRooms: true,
          commandHooks: { acceptsFocusMark: true },
          vfxType: 'summons_mech_atlas',
        },
      } as SkillFormSpecV36 as unknown as SkillFormSpec;
      break;
    }

    case 'support_aura': {
      const pulseCount = 4;
      const perPulsePct = totalPct > 0 ? Math.max(1, Math.round((totalPct * 0.45) / pulseCount)) : 0;
      const perPulseFix = totalFixed > 0 ? Math.max(1, Math.round((totalFixed * 0.45) / pulseCount)) : 0;
      const perPulsePoise = Math.max(1, Math.round((totalPoise * 0.45) / pulseCount));
      const durMult = voyageId ? CADENCE_PROFILES_V36[voyages[voyageId].cadence].fieldDurationMult : 1;
      spec = {
        delegation: { tier: 'P2', replacesLegacyZone: true },
        field: {
          kind: 'aura_zone',
          shape: 'circle',
          dedupeKey: `voy_support_${voyageId ?? skill.id}_${skill.slotKey}`,
          maxInstancesSameKind: 1,
          radiusPx: 260,
          durationTicks: Math.round(240 * durMult),
          pulsePeriodTicks: 36,
          spawnOffsetX: 0,
          damageMode,
          perPulsePercent: perPulsePct,
          perPulseFixed: perPulseFix,
          perPulsePoise,
          element,
          statusInflict: status,
          auraMods: {
            skillAtkPct: 12,
            atkSpdPct: 10,
            moveSpdPct: 10,
            drRatio: 0.16,
            companionAttackPct: 15,
            shareWithCompanions: true,
          },
          clearOnRoomExit: true,
          vfxType: 'true_awaken_holy',
        },
      } as SkillFormSpecV36 as unknown as SkillFormSpec;
      break;
    }

    case 'counter_dash': {
      const stageCount = 2;
      const pctParts = splitBudgetInt(totalPct, stageCount);
      const fixParts = splitBudgetInt(totalFixed, stageCount);
      const poiseParts = splitBudgetInt(totalPoise, stageCount);
      const stages: RekkaStageSpec[] = Array.from({ length: stageCount }, (_, idx) => {
        const isLast = idx === stageCount - 1;
        const stageTicks = isLast ? 12 : 10;
        return {
          totalTicks: stageTicks,
          dashVx: isLast ? 320 : 380,
          dashVy: 0,
          yShiftPx: 28,
          allowTurnOnStart: true,
          inputWindow: [3, stageTicks - 1] as [number, number],
          cancelOutWindow: [4, stageTicks - 1] as [number, number],
          superArmorTicks: [1, stageTicks - 1] as [number, number],
          hit: makeHit(
            [2, 6],
            {
              x: [-42, Math.round(maxReach * (0.95 + idx * 0.12))],
              y: [-maxDepth, maxDepth],
              z: [0, maxHeight],
            },
            damageMode,
            pctParts[idx] ?? 0,
            fixParts[idx] ?? 0,
            Math.max(1, poiseParts[idx] ?? 1),
            isLast ? last.hitstopMult : 0.72,
            isLast ? last.hitstunTicks : 18,
            isLast ? { ...last.launch } : { x: 80, y: 0, z: 32 },
            'dimension_slash',
            isLast ? status : null,
          ),
        };
      });
      spec = {
        delegation: { tier: 'P2', replacesStaticHits: true },
        rekka: {
          continueTrigger: 'attack_or_slot',
          allowEarlyStop: false,
          stages,
        },
      };
      break;
    }

    case 'transform_afterform': {
      const loopPulses = 3;
      const loopPeriod = 5;
      const totalPulses = loopPulses + 1;
      const pctParts = splitBudgetInt(totalPct, totalPulses);
      const fixParts = splitBudgetInt(totalFixed, totalPulses);
      const poiseParts = splitBudgetInt(totalPoise, totalPulses);
      const loopPct = pctParts[0] ?? 0;
      const loopFix = fixParts[0] ?? 0;
      const loopPoise = Math.max(1, poiseParts[0] ?? 1);
      const finPct = Math.max(0, totalPct - loopPct * loopPulses);
      const finFix = Math.max(0, totalFixed - loopFix * loopPulses);
      const finPoise = Math.max(1, totalPoise - loopPoise * loopPulses);
      spec = {
        delegation: { tier: 'P2', replacesStaticHits: true },
        channel: {
          startupTicks: 4,
          loopPeriodTicks: loopPeriod,
          minLoopTicks: loopPulses * loopPeriod,
          maxLoopTicks: loopPulses * loopPeriod,
          sustainMode: 'timed',
          moveSpeedMult: 0.35,
          allowTurn: false,
          tapAttackFires: true,
          tapSpeedupCap: 1.4,
          cancelOnJump: false,
          loopHit: makeHit(
            [0, 3],
            { x: [-36, Math.round(maxReach * 1.1)], y: [-maxDepth - 14, maxDepth + 14], z: [0, maxHeight + 16] },
            damageMode,
            loopPct,
            loopFix,
            loopPoise,
            0.55,
            18,
            { x: 55, y: 0, z: 24 },
            'transform_aura_sheets',
            null,
          ),
          finisherHit: makeHit(
            [0, 4],
            { x: [-48, Math.round(maxReach * 1.18)], y: [-maxDepth - 22, maxDepth + 22], z: [0, maxHeight + 24] },
            damageMode,
            finPct,
            finFix,
            finPoise,
            1.15,
            24,
            { x: 145, y: 0, z: 140 },
            'transform_aura_sheets',
            status,
          ),
          finisherTicks: 8,
          vfxType: 'transform_aura_sheets',
        },
      };
      break;
    }

    case 'field_ward': {
      const pulseCount = 4;
      const perPulsePct = totalPct > 0 ? Math.max(1, Math.round((totalPct * 0.45) / pulseCount)) : 0;
      const perPulseFix = totalFixed > 0 ? Math.max(1, Math.round((totalFixed * 0.45) / pulseCount)) : 0;
      const perPulsePoise = Math.max(1, Math.round((totalPoise * 0.45) / pulseCount));
      const isAura = formName === 'ward' || skill.id === 'alt_lifeair';
      const durMult =
        weaponRules >= 36 && voyageId
          ? CADENCE_PROFILES_V36[voyages[voyageId].cadence].fieldDurationMult
          : 1;
      spec = {
        delegation: { tier: 'P2', replacesLegacyZone: true },
        field: {
          kind: isAura ? 'aura_zone' : 'hazard_zone',
          shape: 'circle',
          dedupeKey: voyageId ? `voy_ward_${voyageId}` : `alt_field_${skill.id}`,
          maxInstancesSameKind: 1,
          radiusPx: Math.max(125, Math.min(200, Math.round(maxReach * 0.82))),
          durationTicks: Math.round(180 * durMult),
          pulsePeriodTicks: 32,
          spawnOffsetX: 72,
          damageMode,
          perPulsePercent: perPulsePct,
          perPulseFixed: perPulseFix,
          perPulsePoise,
          element,
          statusInflict: status,
          auraMods: isAura ? { drRatio: 0.12 } : undefined,
          clearOnRoomExit: true,
          vfxType: 'magic_circle_base',
        },
      };
      break;
    }

    case 'rekka':
    default: {
      const stageCount = Math.min(3, Math.max(2, hits.length));
      const pctParts = splitBudgetInt(totalPct, stageCount);
      const fixParts = splitBudgetInt(totalFixed, stageCount);
      const poiseParts = splitBudgetInt(totalPoise, stageCount);
      const dashPerStage = clamp(Math.round(skill.timeline.dashVelocityX * 1.15), 110, 380);
      const hasSA = Boolean(skill.timeline.superArmorTicks);
      const stages: RekkaStageSpec[] = Array.from({ length: stageCount }, (_, idx) => {
        const isLast = idx === stageCount - 1;
        const stageTicks = isLast ? 13 : 11;
        return {
          totalTicks: stageTicks,
          dashVx: dashPerStage,
          dashVy: 0,
          yShiftPx: 24,
          allowTurnOnStart: true,
          inputWindow: [4, stageTicks - 1] as [number, number],
          cancelOutWindow: [5, stageTicks - 1] as [number, number],
          superArmorTicks: hasSA ? ([1, stageTicks - 2] as [number, number]) : null,
          hit: makeHit(
            [3, 6],
            {
              x: [Math.min(-16, minLeft), Math.round(maxReach * (0.9 + idx * 0.08))],
              y: [-maxDepth, maxDepth],
              z: [0, maxHeight],
            },
            damageMode,
            pctParts[idx] ?? 0,
            fixParts[idx] ?? 0,
            Math.max(1, poiseParts[idx] ?? 1),
            isLast ? last.hitstopMult : 0.68,
            isLast ? last.hitstunTicks : 18,
            isLast ? { ...last.launch } : { x: 65, y: 0, z: 25 },
            first.vfxType || 'slash_arc',
            isLast ? status : null,
          ),
        };
      });
      spec = {
        delegation: { tier: 'P2', replacesStaticHits: true },
        rekka: {
          continueTrigger: 'attack_or_slot',
          allowEarlyStop: false,
          stages,
        },
      };
      break;
    }
  }

  formCache.set(skill, spec);
  return spec;
}

/** Validate all V35 transformation specs and unified field specs against C0 invariants. */
export function validateV35SkillFormsRegistry(): {
  valid: boolean;
  errors: Record<string, string[]>;
} {
  const errors: Record<string, string[]> = {};
  for (const [id, spec] of Object.entries(V35_TRANSFORMATION_SKILL_FORMS)) {
    const errs = validateSkillFormSpec(spec);
    if (errs.length) errors[`transform:${id}`] = errs;
  }
  for (const [id, spec] of Object.entries(V35_UNIFIED_FIELD_FORMS)) {
    const errs = validateSkillFormSpec(spec);
    if (errs.length) errors[`field:${id}`] = errs;
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

/** Validate all V36 registered forms against strict V36 invariants. */
export function validateV36SkillFormsRegistry(): {
  valid: boolean;
  errors: Record<string, string[]>;
} {
  const errors: Record<string, string[]> = {};
  for (const [id, spec] of Object.entries(V36_SKILL_FORMS)) {
    const errs = collectSkillFormSpecV36Errors(id, spec);
    if (errs.length) errors[`v36:${id}`] = errs;
  }
  for (const [jobId, ovSpec] of Object.entries(V36_VOYAGE_DERIVATIVE_OVERRIDES)) {
    if (!ovSpec) continue;
    for (const ov of ovSpec.skillOverrides) {
      if (!ov.formSpec) continue;
      const key = ov.targetSlot === 'APPEND' ? ov.behaviorTemplateId : `voy_${jobId}_${ov.targetSlot}`;
      const errs = collectSkillFormSpecV36Errors(key, ov.formSpec);
      if (errs.length) errors[`v36_voy:${key}`] = errs;
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

registerFormSpecValidatorV36(validateSkillFormSpecV36);

/** Query whether a skill delegates to V34/V35/V36 primitives (safe switch to avoid dual old+new execution). */
export function lookupSkillFormSpec(
  skill: Pick<SkillDefinition, 'id' | 'timeline'> & {
    formSpec?: SkillFormSpec | SkillFormSpecV36;
    behaviorTemplateId?: string;
  },
  jobId?: PlayableJobId,
  weaponRules = 34,
  isStudioOverride = false,
): SkillFormSpec | SkillFormSpecV36 | null {
  if (weaponRules < 34) return null;
  // Always inspect studio WeakSet BEFORE any clone!
  if (isStudioOverride || isStudioTimeline(skill as SkillDefinition)) return null;
  if (skill.formSpec) return skill.formSpec;
  if (weaponRules >= 36) {
    if (Object.hasOwn(V36_SKILL_FORMS, skill.id)) {
      return V36_SKILL_FORMS[skill.id];
    }
    if (skill.behaviorTemplateId && Object.hasOwn(V36_SKILL_FORMS, skill.behaviorTemplateId)) {
      return V36_SKILL_FORMS[skill.behaviorTemplateId];
    }
    const derivedSpec = getVoyageDerivedFormSpecV36(skill, jobId, weaponRules);
    if (derivedSpec) return derivedSpec;
  }
  if (Object.hasOwn(V34_SKILL_FORMS, skill.id)) return V34_SKILL_FORMS[skill.id];
  if (isTripleSlashSkill(skill.id, jobId)) return STEP_BASIC_TRIPLE_SLASH_SPEC;
  if (weaponRules >= 35) {
    if (Object.hasOwn(V35_TRANSFORMATION_SKILL_FORMS, skill.id)) {
      return V35_TRANSFORMATION_SKILL_FORMS[skill.id];
    }
    if (Object.hasOwn(V35_UNIFIED_FIELD_FORMS, skill.id)) {
      return V35_UNIFIED_FIELD_FORMS[skill.id];
    }
    if ('slotKey' in skill) {
      const compiled = compileVoyageAndOptionFormSpecV35(skill as SkillDefinition, jobId, weaponRules);
      if (compiled) return compiled;
    }
  }
  return null;
}

export function isSkillDelegatedToPrimitives(
  skill: Pick<SkillDefinition, 'id' | 'timeline'> & { formSpec?: SkillFormSpec | SkillFormSpecV36 },
  jobId: PlayableJobId | undefined,
  weaponRules: number,
  aspect?: keyof Omit<SkillFormDelegationFlagsV36, 'tier'>,
  isStudioOverride = false,
): boolean {
  const spec = lookupSkillFormSpec(skill, jobId, weaponRules, isStudioOverride);
  if (!spec) return false;
  if (!aspect) return true;
  return Boolean((spec.delegation as SkillFormDelegationFlagsV36 | undefined)?.[aspect]);
}

export interface TransformationAwakeningBuffSpec {
  id: string;
  name: string;
  durationTicks: number;
}

const TRANSFORMATION_AWAKENING_BUFFS: Readonly<Record<string, TransformationAwakeningBuffSpec>> = {
  asura_r: { id: 'form:asura_r', name: '澜眼开阖', durationTicks: 720 },
  battle_mage_r: { id: 'form:battle_mage_r', name: '星曜斗将', durationTicks: 900 },
  avenger_r: { id: 'form:avenger_r', name: '魔化：灰翼执刑官', durationTicks: 900 },
};

const TRANSFORMATION_SKILL_LABELS: Readonly<Record<string, { name: string; reachMult: number; powerMult: number; vfxType: string }>> = {
  asura_eye_wing: { name: '日环·光翼', reachMult: 1.32, powerMult: 1.18, vfxType: 'asura_wave_crescent' },
  asura_eye_wheel: { name: '光翼·波动车轮', reachMult: 1.25, powerMult: 1.15, vfxType: 'wave_burst' },
  asura_eye_glare: { name: '闪枪·天眼凝视', reachMult: 1.35, powerMult: 1.18, vfxType: 'laser_beam_sheet' },
  asura_eye_spear: { name: '闪枪·雷光贯穿', reachMult: 1.4, powerMult: 1.2, vfxType: 'asura_wave_crescent' },
  bm_teana_combo: { name: '星曜·苍天连击', reachMult: 1.28, powerMult: 1.16, vfxType: 'slash_arc' },
  bm_teana_thrust: { name: '星曜·天地裂星', reachMult: 1.3, powerMult: 1.18, vfxType: 'thrust_dash' },
  bm_teana_swing: { name: '星曜·神威横扫', reachMult: 1.32, powerMult: 1.2, vfxType: 'upper_arc' },
  avenger_demon_claw: { name: '魔化·深渊利爪', reachMult: 1.32, powerMult: 1.18, vfxType: 'abyss_cleave' },
  avenger_demon_rip: { name: '魔化·恶魔撕裂', reachMult: 1.3, powerMult: 1.16, vfxType: 'blood_slash_mega' },
  avenger_demon_crush: { name: '魔化·末日重压', reachMult: 1.32, powerMult: 1.18, vfxType: 'ground_slam' },
  avenger_demon_spin: { name: '魔化·恶魔旋风', reachMult: 1.35, powerMult: 1.2, vfxType: 'suction_vortex_loop' },
};

export function getTransformationAwakeningBuff(
  skillId: string,
  weaponRules = 35,
): TransformationAwakeningBuffSpec | null {
  if (weaponRules >= 36 && skillId === 'avenger_r') {
    return { id: 'form:avenger_r', name: '魔化：灰翼执刑官', durationTicks: 1680 };
  }
  return Object.hasOwn(TRANSFORMATION_AWAKENING_BUFFS, skillId)
    ? TRANSFORMATION_AWAKENING_BUFFS[skillId]
    : null;
}

/**
 * Resolve P2 awakening transformation same-slot skill morph (non-recursive).
 * Cooldown ALWAYS belongs to original `cooldownSkillId`; expires cleanly when `form:*` buff ends.
 */
export function resolveTransformedSlotSkill(
  skill: SkillDefinition,
  jobId: PlayableJobId,
  buffs: readonly ActiveBuffInstance[],
  weaponRules: number,
  isStudioOverride = false,
): { skill: SkillDefinition; transformedId: string; cooldownSkillId: string } | null {
  if (weaponRules < 34 || isStudioOverride || isStudioTimeline(skill)) return null;
  const awakId =
    jobId === 'asura'
      ? 'asura_r'
      : jobId === 'battle_mage'
        ? 'battle_mage_r'
        : jobId === 'avenger'
          ? 'avenger_r'
          : null;
  if (!awakId) return null;
  const spec = V34_SKILL_FORMS[awakId];
  const morph = spec?.morphs?.[0];
  if (!morph?.whenBuff || !morph.patch.replaceSlotSkillMap) return null;
  const activeBuff = buffs.some(
    (b) =>
      b.remainingTicks > 0 &&
      (b.id === morph.whenBuff || (weaponRules >= 36 && jobId === 'battle_mage' && b.id === 'form:battle_mage_t')),
  );
  if (!activeBuff) return null;

  // V35: Independent orthogonal primitive forms for Asura Eye 4-slot / Battle Mage Teana / Avenger Demonize.
  if (weaponRules >= 35) {
    const v35Map = V35_TRANSFORMATION_SLOT_MAPS[awakId];
    const transformedId = v35Map?.[skill.slotKey];
    if (!transformedId || transformedId === skill.id) return null;
    const independentForm = Object.hasOwn(V35_TRANSFORMATION_SKILL_FORMS, transformedId)
      ? V35_TRANSFORMATION_SKILL_FORMS[transformedId]
      : undefined;
    if (independentForm) {
      return {
        transformedId,
        cooldownSkillId: skill.id,
        skill: {
          ...skill,
          name: V35_TRANSFORMATION_SKILL_NAMES[transformedId] ?? skill.name,
          formSpec: independentForm,
        },
      };
    }
    const meta = TRANSFORMATION_SKILL_LABELS[transformedId];
    if (!meta) return null;
    const morphedHits = skill.timeline.hits.map((h) => ({
      ...h,
      hitbox: {
        x: [h.hitbox.x[0], Math.round(h.hitbox.x[1] * meta.reachMult)] as [number, number],
        y: [Math.round(h.hitbox.y[0] * 1.15), Math.round(h.hitbox.y[1] * 1.15)] as [number, number],
        z: [h.hitbox.z[0], h.hitbox.z[1]] as [number, number],
      },
      percentValue: Math.round(h.percentValue * meta.powerMult),
      fixedValue: Math.round(h.fixedValue * meta.powerMult),
      vfxType: meta.vfxType,
    }));
    return {
      transformedId,
      cooldownSkillId: skill.id,
      skill: {
        ...skill,
        name: V35_TRANSFORMATION_SKILL_NAMES[transformedId] ?? meta.name,
        timeline: { ...skill.timeline, hits: morphedHits },
      },
    };
  }

  // V34 exact legacy path (bit-exact preservation for rules === 34).
  const transformedId = morph.patch.replaceSlotSkillMap[skill.slotKey];
  if (!transformedId || transformedId === skill.id) return null;
  const meta = TRANSFORMATION_SKILL_LABELS[transformedId];
  if (!meta) return null;
  const morphedHits = skill.timeline.hits.map((h) => ({
    ...h,
    hitbox: {
      x: [h.hitbox.x[0], Math.round(h.hitbox.x[1] * meta.reachMult)] as [number, number],
      y: [Math.round(h.hitbox.y[0] * 1.15), Math.round(h.hitbox.y[1] * 1.15)] as [number, number],
      z: [h.hitbox.z[0], h.hitbox.z[1]] as [number, number],
    },
    percentValue: Math.round(h.percentValue * meta.powerMult),
    fixedValue: Math.round(h.fixedValue * meta.powerMult),
    vfxType: meta.vfxType,
  }));
  return {
    transformedId,
    cooldownSkillId: skill.id,
    skill: {
      ...skill,
      name: meta.name,
      timeline: { ...skill.timeline, hits: morphedHits },
    },
  };
}

/** Return alias skill IDs sharing cooldown with a Rekka alias cast (e.g. D wm_triple_slash <-> Space step_basic_*). */
export function getSharedAliasCooldownIds(
  skillId: string,
  jobId: PlayableJobId,
  availableSkills: readonly Pick<SkillDefinition, 'id' | 'slotKey'>[],
): string[] {
  if (!isTripleSlashSkill(skillId, jobId)) return [];
  const out: string[] = [];
  for (const s of availableSkills) {
    if (s.id !== skillId && isTripleSlashSkill(s.id, jobId)) out.push(s.id);
  }
  const stepId = `step_basic_${jobId}`;
  if (skillId !== stepId && isTripleSlashSkill(stepId, jobId) && !out.includes(stepId)) {
    out.push(stepId);
  }
  return out;
}

// ============================================================================
// Morph Compilation (Single-Pass, Cast-Local Clone, Non-Recursive)
// ============================================================================

export interface MorphResolveContext {
  jobId: PlayableJobId;
  weaponSubType: WeaponSubType;
  buffs: readonly ActiveBuffInstance[];
  getResource?: (key: PrimitiveResourceKey) => number;
}

export interface ResolvedSkillFormResult {
  spec: SkillFormSpecV36;
  appliedMorphIds: string[];
  replaceSlotSkillId?: string;
  replaceSlotSkillMap?: Readonly<Record<string, string>>;
  /** Optional static-timeline patches collected from matching weapon/stance morphs for keepStaticTimelineHits skills. */
  staticExtraSuperArmor?: [number, number];
  staticExtraHitStatus?: SkillStatusInflict;
  staticDamageMult?: number;
  staticPoiseMult?: number;
}

function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function morphMatches(
  morph: WeaponAndStanceMorph | WeaponAndStanceMorphV36,
  formId: string | undefined,
  ctx: MorphResolveContext,
): boolean {
  if (morph.whenWeapon && !morph.whenWeapon.includes(ctx.weaponSubType)) return false;
  if (morph.whenFormId && morph.whenFormId !== formId) return false;
  if (morph.whenBuff && !ctx.buffs.some((b) => b.id === morph.whenBuff && b.remainingTicks > 0)) {
    return false;
  }
  if (morph.whenResourceAtLeast) {
    const have = ctx.getResource?.(morph.whenResourceAtLeast.key) ?? 0;
    if (have < morph.whenResourceAtLeast.count) return false;
  }
  return true;
}

/**
 * Compile a cast-local SkillFormSpec/SkillFormSpecV36 by applying matching morphs ONCE in declaration order.
 * Preserves total Rekka damage/poise budget separately from stage-count expansion when requested.
 */
export function resolveSkillFormForCast(
  skill: SkillDefinition & { formSpec?: SkillFormSpec | SkillFormSpecV36 },
  ctx: MorphResolveContext,
  weaponRules: number,
  isStudioOverride = false,
): ResolvedSkillFormResult | null {
  const base = lookupSkillFormSpec(skill, ctx.jobId, weaponRules, isStudioOverride);
  if (!base) return null;

  const spec = deepClone(base) as SkillFormSpecV36;
  const appliedMorphIds: string[] = [];
  let replaceSlotSkillId: string | undefined;
  let replaceSlotSkillMap: Readonly<Record<string, string>> | undefined;
  let rekkaStageCap: number | undefined;
  let conserveBudget = false;
  let finalRearReachPx: number | undefined;
  let finalSuperArmor: [number, number] | undefined;
  let finalHitStatus: SkillStatusInflict | undefined;
  let accumulatedDamageMult = 1;
  let accumulatedPoiseMult = 1;
  let staticExtraSuperArmor: [number, number] | undefined;
  let staticExtraHitStatus: SkillStatusInflict | undefined;

  let targetBasePct =
    spec.rekka?.stages.reduce((s, st) => s + st.hit.percentValue, 0) ?? 0;
  let targetBasePoise =
    spec.rekka?.stages.reduce((s, st) => s + st.hit.basePoiseDamage, 0) ?? 0;

  if (spec.morphs) {
    for (const m of spec.morphs) {
      if (!morphMatches(m, skill.formId, ctx)) continue;
      appliedMorphIds.push(m.id);
      const p = m.patch;
      if (p.charge && spec.charge) Object.assign(spec.charge, deepClone(p.charge));
      if (p.projectile && spec.projectile) Object.assign(spec.projectile, deepClone(p.projectile));
      if (p.rekka && spec.rekka) {
        Object.assign(spec.rekka, deepClone(p.rekka));
        if (p.rekka.stages) {
          targetBasePct = spec.rekka.stages.reduce((s, st) => s + st.hit.percentValue, 0);
          targetBasePoise = spec.rekka.stages.reduce((s, st) => s + st.hit.basePoiseDamage, 0);
        }
      }
      if (p.channel && spec.channel) Object.assign(spec.channel, deepClone(p.channel));
      if (p.grabSeq && spec.grabSeq) Object.assign(spec.grabSeq, deepClone(p.grabSeq));
      if (p.field && spec.field) Object.assign(spec.field, deepClone(p.field));

      if (p.rekkaMaxStages !== undefined) {
        rekkaStageCap = p.rekkaMaxStages;
      }
      if (p.rekkaAppendStages && spec.rekka) {
        spec.rekka = {
          ...spec.rekka,
          stages: [...spec.rekka.stages, ...deepClone(p.rekkaAppendStages)],
        };
      }
      if (p.conserveRekkaBudget) conserveBudget = true;
      if (p.rekkaFinalRearReachPx !== undefined) finalRearReachPx = p.rekkaFinalRearReachPx;
      if (p.rekkaFinalSuperArmor) finalSuperArmor = p.rekkaFinalSuperArmor;
      if (p.rekkaFinalHitStatus) finalHitStatus = deepClone(p.rekkaFinalHitStatus);

      if (p.extraSuperArmor) {
        staticExtraSuperArmor = [p.extraSuperArmor[0], p.extraSuperArmor[1]];
        if (spec.rekka) {
          spec.rekka = {
            ...spec.rekka,
            stages: spec.rekka.stages.map((st) => ({
              ...st,
              superArmorTicks: [
                Math.min(p.extraSuperArmor![0], st.totalTicks),
                Math.min(p.extraSuperArmor![1], st.totalTicks),
              ] as [number, number],
            })),
          };
        }
      }
      if (p.extraHitStatus) {
        staticExtraHitStatus = deepClone(p.extraHitStatus);
        if (spec.rekka) {
          spec.rekka = {
            ...spec.rekka,
            stages: spec.rekka.stages.map((st) => ({
              ...st,
              hit: { ...st.hit, statusInflict: deepClone(p.extraHitStatus!) },
            })),
          };
          if (spec.rekka.finisherChoices?.up) {
            spec.rekka.finisherChoices.up.hit.statusInflict = deepClone(p.extraHitStatus);
          }
          if (spec.rekka.finisherChoices?.down) {
            spec.rekka.finisherChoices.down.hit.statusInflict = deepClone(p.extraHitStatus);
          }
        }
        if (spec.projectile) {
          spec.projectile.statusInflict = deepClone(p.extraHitStatus);
        }
      }
      if (p.vfxOverride) {
        if (spec.rekka) {
          spec.rekka = {
            ...spec.rekka,
            stages: spec.rekka.stages.map((st) => ({
              ...st,
              hit: { ...st.hit, vfxType: p.vfxOverride! },
            })),
          };
          if (spec.rekka.finisherChoices?.up) spec.rekka.finisherChoices.up.hit.vfxType = p.vfxOverride;
          if (spec.rekka.finisherChoices?.down) spec.rekka.finisherChoices.down.hit.vfxType = p.vfxOverride;
        }
        if (spec.projectile) spec.projectile.vfxType = p.vfxOverride;
      }
      if (p.damageMult && p.damageMult !== 1) {
        accumulatedDamageMult *= p.damageMult;
        if (spec.rekka) {
          spec.rekka.stages.forEach((st) => {
            st.hit.percentValue = Math.round(st.hit.percentValue * p.damageMult!);
            st.hit.fixedValue = Math.round(st.hit.fixedValue * p.damageMult!);
          });
        }
        if (spec.projectile) {
          spec.projectile.perHitPercent = Math.round(spec.projectile.perHitPercent * p.damageMult);
          spec.projectile.perHitFixed = Math.round(spec.projectile.perHitFixed * p.damageMult);
        }
      }
      if (p.poiseMult && p.poiseMult !== 1) {
        accumulatedPoiseMult *= p.poiseMult;
        if (spec.rekka) {
          spec.rekka.stages.forEach((st) => {
            st.hit.basePoiseDamage = Math.round(st.hit.basePoiseDamage * p.poiseMult!);
          });
        }
        if (spec.projectile) {
          spec.projectile.perHitPoise = Math.round(spec.projectile.perHitPoise * p.poiseMult);
        }
      }
      // Single non-recursive slot replacement.
      if (p.replaceSlotSkillId && !replaceSlotSkillId) {
        replaceSlotSkillId = p.replaceSlotSkillId;
      }
      if (p.replaceSlotSkillMap && !replaceSlotSkillMap) {
        replaceSlotSkillMap = p.replaceSlotSkillMap;
      }
    }
  }

  // Enforce stage cap AFTER appends (e.g. edge_return keeps 2 stages even with lightsabre).
  if (spec.rekka && rekkaStageCap !== undefined && spec.rekka.stages.length > rekkaStageCap) {
    spec.rekka = {
      ...spec.rekka,
      stages: spec.rekka.stages.slice(0, rekkaStageCap),
    };
  }

  // Conserve total Rekka budget when lightsabre expands 3 -> 5 stages while preserving form multipliers (e.g. edge_cross 1.12x).
  if (spec.rekka && conserveBudget && spec.rekka.stages.length > 0 && targetBasePct > 0) {
    const desiredPct = Math.round(targetBasePct * accumulatedDamageMult);
    const desiredPoise = Math.round(targetBasePoise * accumulatedPoiseMult);
    const currentPct = spec.rekka.stages.reduce((s, st) => s + st.hit.percentValue, 0);
    const currentPoise = spec.rekka.stages.reduce((s, st) => s + st.hit.basePoiseDamage, 0);
    if (currentPct > 0) {
      const pctRatio = desiredPct / currentPct;
      let accPct = 0;
      spec.rekka.stages.forEach((st, i) => {
        if (i === spec.rekka!.stages.length - 1) {
          st.hit.percentValue = Math.max(1, desiredPct - accPct);
        } else {
          st.hit.percentValue = Math.max(1, Math.round(st.hit.percentValue * pctRatio));
          accPct += st.hit.percentValue;
        }
      });
    }
    if (currentPoise > 0 && desiredPoise > 0) {
      const poiseRatio = desiredPoise / currentPoise;
      let accPoise = 0;
      spec.rekka.stages.forEach((st, i) => {
        if (i === spec.rekka!.stages.length - 1) {
          st.hit.basePoiseDamage = Math.max(1, desiredPoise - accPoise);
        } else {
          st.hit.basePoiseDamage = Math.max(1, Math.round(st.hit.basePoiseDamage * poiseRatio));
          accPoise += st.hit.basePoiseDamage;
        }
      });
    }
  }

  // Apply final-stage form/weapon traits AFTER stage append/cap so they always land on the true final swing.
  if (spec.rekka && spec.rekka.stages.length > 0) {
    const last = spec.rekka.stages[spec.rekka.stages.length - 1];
    if (finalRearReachPx !== undefined) {
      last.hit.hitbox.x = [-finalRearReachPx, Math.max(last.hit.hitbox.x[1], finalRearReachPx)];
    }
    if (finalSuperArmor && !last.superArmorTicks) {
      last.superArmorTicks = [
        Math.min(finalSuperArmor[0], last.totalTicks),
        Math.min(finalSuperArmor[1], last.totalTicks),
      ];
    }
    if (finalHitStatus) {
      last.hit.statusInflict = deepClone(finalHitStatus);
      if (spec.rekka.finisherChoices?.up) {
        spec.rekka.finisherChoices.up.hit.statusInflict = deepClone(finalHitStatus);
      }
      if (spec.rekka.finisherChoices?.down) {
        spec.rekka.finisherChoices.down.hit.statusInflict = deepClone(finalHitStatus);
      }
    }
  }

  return {
    spec,
    appliedMorphIds,
    replaceSlotSkillId,
    replaceSlotSkillMap,
    ...(staticExtraSuperArmor ? { staticExtraSuperArmor } : {}),
    ...(staticExtraHitStatus ? { staticExtraHitStatus } : {}),
    ...(accumulatedDamageMult !== 1 ? { staticDamageMult: accumulatedDamageMult } : {}),
    ...(accumulatedPoiseMult !== 1 ? { staticPoiseMult: accumulatedPoiseMult } : {}),
  };
}

const MODIFIER_LAYER_ORDER_V36: Readonly<Record<SkillCastModifierHookV36['layer'], number>> = {
  class_passive: 0,
  tp_morph: 1,
  chronicle_morph: 2,
  cp_talisman: 3,
  weapon_stance: 4,
};

/**
 * V36 (WS-2 §2.1 P1-3): Compilation-forward single-pass skill compiler.
 * Runs STRICTLY BEFORE MP/colorless cube validation, resource deduction, and cooldown commitment.
 * - Allows `baseFormSpec === null` (e.g. a skill with no native formSpec gaining `convertToDetachedField`).
 * - Pure function: NEVER mutates `ctx.skill` or shared JSON/registry objects.
 * - Produces a single `CompiledCastPlan` shared by resource deduction, cooldowns, primitives, static hits, and HUD.
 */
export function compileEffectiveCastSkill(ctx: CompileEffectiveCastSkillContext): CompiledCastPlan {
  const studioOverride = Boolean(ctx.isStudioOverride || isStudioTimeline(ctx.skill));
  const baseMp = ctx.baseMpCost ?? ctx.skill.mpCostBase;
  const baseCubes = ctx.baseCubeCost ?? ctx.skill.cubeCost;
  const baseCdTicks = ctx.baseCooldownTicks ?? Math.round(ctx.skill.cooldownSec * FIXED_FPS);
  const baseArea = ctx.baseAreaScale ?? 1.0;

  // Hitbox Studio timelines bypass V36 form compilation completely.
  if (studioOverride || ctx.weaponRules < 36) {
    const baseSpec = studioOverride
      ? null
      : resolveSkillFormForCast(
          ctx.skill,
          {
            jobId: ctx.jobId,
            weaponSubType: ctx.weaponSubType,
            buffs: ctx.buffs,
            getResource: ctx.getResource,
          },
          ctx.weaponRules,
          studioOverride,
        );
    return {
      skill: ctx.skill,
      formSpec: baseSpec ? baseSpec.spec : null,
      appliedPatchIds: baseSpec ? baseSpec.appliedMorphIds : [],
      areaScaleMult: baseArea,
      cooldownMult: 1.0,
      refundColorlessCube: 0,
      effectiveCubeCost: Math.max(0, baseCubes),
      effectiveMpCost: Math.max(0, Math.floor(baseMp)),
      effectiveCooldownTicks: Math.max(0, Math.round(baseCdTicks)),
      absorbsLegacyExtraHit: false,
    };
  }

  // Clone skill cleanly so modifiers NEVER mutate shared templates or JSON.
  const clonedSkill: SkillDefinition = deepClone(ctx.skill);
  const baseResolved = resolveSkillFormForCast(
    clonedSkill,
    {
      jobId: ctx.jobId,
      weaponSubType: ctx.weaponSubType,
      buffs: ctx.buffs,
      getResource: ctx.getResource,
    },
    ctx.weaponRules,
    false,
  );

  let formSpec: SkillFormSpecV36 | null = baseResolved ? deepClone(baseResolved.spec) : null;
  const appliedPatchIds: string[] = baseResolved ? [...baseResolved.appliedMorphIds] : [];
  let areaScaleMult = baseArea;
  let cooldownMult = 1.0;
  let mpCostMult = 1.0;
  let refundColorlessCube = Math.max(0, Math.floor(ctx.chronicleRefundCube ?? 0));
  let absorbsLegacyExtraHit = false;
  let staticDmgMult = baseResolved?.staticDamageMult ?? 1.0;
  let staticPoiseMult = baseResolved?.staticPoiseMult ?? 1.0;
  if (baseResolved?.staticExtraSuperArmor) {
    clonedSkill.timeline.superArmorTicks = [
      baseResolved.staticExtraSuperArmor[0],
      Math.min(baseResolved.staticExtraSuperArmor[1], clonedSkill.timeline.totalTicks),
    ];
  }
  if (baseResolved?.staticExtraHitStatus) {
    for (const h of clonedSkill.timeline.hits) {
      if (!h.statusInflict) {
        h.statusInflict = deepClone(baseResolved.staticExtraHitStatus);
      }
    }
  }

  if (ctx.revisedCasts) formSpec=refineCastShape(clonedSkill,formSpec,!!ctx.isAirborne,ctx.buffs);
  if (ctx.detailedCasts && ctx.jobId==='vagabond' && formSpec)configureFlowerCut(clonedSkill.id,formSpec,!!ctx.isAirborne);
  if (ctx.detailedCasts){
    if(ctx.revision5Casts) {
      prepareBloodSword(clonedSkill,formSpec);
      if(clonedSkill.id==='rg_multi_headshot'&&formSpec?.rekka?.stages.length===5){
        const chain=formSpec.rekka;
        chain.allowEarlyStop=false;
        chain.quickShotTicks=10;
        chain.stages.forEach((stage,i)=>{
          stage.totalTicks=i===4?19:16;
          stage.inputWindow=[1,stage.totalTicks-1];
          stage.hit.activeTicks=i===4?[4,5]:[3,4];
        });
      }
    }
    refineContactCounts(clonedSkill,formSpec,ctx.buffs);
    configureSequence(clonedSkill,formSpec,!!ctx.isAirborne,ctx.buffs);
    formSpec=configureField(clonedSkill,formSpec,ctx.weaponSubType);
    spinningAttack(clonedSkill.id,formSpec,!!ctx.isAirborne,ctx.revision5Casts);
    if(formSpec?.grabSeq&&!clonedSkill.formId)configureHold(clonedSkill.id,formSpec.grabSeq);
    if(ctx.jobId==='weapon_master'||clonedSkill.id==='nv_triple_slash')
      swordCadence(clonedSkill,formSpec,ctx.weaponSubType);
  }
  if (ctx.revisedCasts && ctx.jobId === 'weapon_master') {
    formSpec = drawSword(clonedSkill,ctx.weaponSubType,formSpec);
  }

  // Apply registered pipeline modifiers in deterministic layer order (class_passive -> tp -> chronicle -> cp -> weapon_stance).
  const eligibleMods = (ctx.modifiers ?? [])
    .filter((m) => !m.targetSkillIds || m.targetSkillIds.includes(ctx.skill.id))
    .slice()
    .sort((a, b) => (MODIFIER_LAYER_ORDER_V36[a.layer] ?? 9) - (MODIFIER_LAYER_ORDER_V36[b.layer] ?? 9));

  let pillarDuration:number|undefined;
  for (const hook of eligibleMods) {
    let mod=hook;
    if(ctx.revision6Casts!==false && hook.layer==='tp_morph'){
      if(hook.genericTpLevel){
        // Replace the whole generic patch. A stale channel fragment must
        // never replace the phantom field created during cast refinement.
        const patch=genericTpPatch(clonedSkill,formSpec,hook.genericTpLevel);
        mod={id:hook.id,layer:hook.layer,...patch,formPatch:patch};
      }else if(hook.formPatch){
        if(clonedSkill.id==='bz_outrage_break'&&hook.formPatch.field)
          pillarDuration=hook.formPatch.field.durationTicks;
        mod={...hook,formPatch:applyTimelineTp(clonedSkill,formSpec,hook.formPatch)};
      }
    }
    appliedPatchIds.push(mod.id);
    if (mod.areaScaleMult !== undefined && Number.isFinite(mod.areaScaleMult) && mod.areaScaleMult > 0) {
      areaScaleMult *= mod.areaScaleMult;
    }
    if (mod.cooldownMult !== undefined && Number.isFinite(mod.cooldownMult) && mod.cooldownMult > 0) {
      cooldownMult *= mod.cooldownMult;
    }
    if (mod.mpCostMult !== undefined && Number.isFinite(mod.mpCostMult) && mod.mpCostMult >= 0) {
      mpCostMult *= mod.mpCostMult;
    }
    if (mod.refundColorlessCube !== undefined && mod.refundColorlessCube > 0) {
      refundColorlessCube += Math.floor(mod.refundColorlessCube);
    }
    if (mod.absorbsLegacyExtraHit) {
      absorbsLegacyExtraHit = true;
    }
    if (mod.damageMult !== undefined && Number.isFinite(mod.damageMult) && mod.damageMult > 0) {
      staticDmgMult *= mod.damageMult;
    }
    if (mod.poiseMult !== undefined && Number.isFinite(mod.poiseMult) && mod.poiseMult > 0) {
      staticPoiseMult *= mod.poiseMult;
    }

    // Allows baseFormSpec === null -> creates a valid detached field SkillFormSpecV36 cleanly!
    // Strips conflicting primary primitives unless compositePhasesOverride is explicitly declared.
    if (mod.convertToDetachedField) {
      formSpec = detachedFormV36(formSpec,mod.convertToDetachedField,ctx.updatedSkills!==false);
      if(pillarDuration)extendBloodPillar(formSpec,pillarDuration);
      // Shorten caster recovery cleanly when skill becomes detached leave-behind
      clonedSkill.timeline.totalTicks = Math.min(clonedSkill.timeline.totalTicks, 20);
    }

    if (mod.instantBurstOnFirstHit && clonedSkill.timeline.hits.length > 0) {
      const totalPct = clonedSkill.timeline.hits.reduce((sum, h) => sum + h.percentValue, 0);
      const totalFix = clonedSkill.timeline.hits.reduce((sum, h) => sum + h.fixedValue, 0);
      const totalPoise = clonedSkill.timeline.hits.reduce((sum, h) => sum + h.basePoiseDamage, 0);
      const firstHit = deepClone(clonedSkill.timeline.hits[0]!);
      firstHit.percentValue = totalPct;
      firstHit.fixedValue = totalFix;
      firstHit.basePoiseDamage = totalPoise;
      clonedSkill.timeline.hits = [firstHit];
      clonedSkill.timeline.totalTicks = Math.min(clonedSkill.timeline.totalTicks, 20);
    }

    if (mod.secondaryTriggerOverride !== undefined) {
      if (!formSpec && mod.secondaryTriggerOverride) {
        formSpec = { delegation: { tier: 'P2' } };
      }
      if (formSpec) {
        if (mod.secondaryTriggerOverride === null) {
          delete formSpec.secondaryTrigger;
          delete clonedSkill.secondaryTrigger;
        } else {
          formSpec.secondaryTrigger = deepClone(mod.secondaryTriggerOverride);
        }
      }
    }

    if (mod.compositePhasesOverride) {
      if (!formSpec) formSpec = { delegation: { tier: 'P2' } };
      formSpec.compositePhases = deepClone(mod.compositePhasesOverride);
    }

    if (mod.formPatch) {
      const p = mod.formPatch;
      const hadNoFormSpec = !formSpec;
      if (!formSpec) {
        formSpec = { delegation: { tier: 'P2' } };
      }
      if (p.charge) {
        formSpec.charge = formSpec.charge
          ? { ...formSpec.charge, ...deepClone(p.charge) }
          : (deepClone(p.charge) as ChargeTierSpecV36);
      }
      if (p.projectile) {
        if (hadNoFormSpec && !p.channel && !p.grabSeq && !p.rekka && !p.field && !mod.convertToDetachedField) {
          formSpec.keepStaticTimelineHits = true;
          formSpec.delegation = {
            tier: 'P2',
            ...(formSpec.delegation ?? {}),
            replacesStaticHits: false,
            keepStaticTimelineHits: true,
          };
        }
        formSpec.projectile = formSpec.projectile
          ? { ...formSpec.projectile, ...deepClone(p.projectile) }
          : (deepClone(p.projectile) as ProjectileWaveSpecV36);
      }
      if (p.rekka) {
        formSpec.rekka = formSpec.rekka
          ? { ...formSpec.rekka, ...deepClone(p.rekka) }
          : (deepClone(p.rekka) as RekkaChainSpec);
      }
      if (p.channel) {
        if (!formSpec.channel && (formSpec.field || formSpec.projectile || formSpec.rekka || formSpec.grabSeq)) {
          delete formSpec.field;
          delete formSpec.projectile;
          delete formSpec.rekka;
          delete formSpec.grabSeq;
          delete formSpec.charge;
          delete formSpec.compositePhases;
          delete formSpec.keepStaticTimelineHits;
        }
        formSpec.channel = formSpec.channel
          ? { ...formSpec.channel, ...deepClone(p.channel) }
          : (deepClone(p.channel) as ChannelLoopSpec);
        formSpec.delegation = { tier: 'P2', ...(formSpec.delegation ?? {}), replacesStaticHits: true };
      }
      if (p.grabSeq && formSpec.grabSeq) {
        formSpec.grabSeq = { ...formSpec.grabSeq, ...deepClone(p.grabSeq) };
      }
      if (p.field) {
        formSpec.field = formSpec.field
          ? { ...formSpec.field, ...deepClone(p.field) }
          : (deepClone(p.field) as UnifiedFieldSpecV36);
      }
      if (p.chargeTicksMult !== undefined && formSpec.charge) {
        const cm = Math.max(0.25, p.chargeTicksMult);
        formSpec.charge.maxTicks = Math.max(1, Math.round(formSpec.charge.maxTicks * cm));
        formSpec.charge.tiers = formSpec.charge.tiers.map((t) => ({
          ...t,
          minTicks: t.minTicks <= 0 ? 0 : Math.max(1, Math.round(t.minTicks * cm)),
        }));
      }
      // The static timeline is bypassed for these forms. Apply each awakening
      // modifier once to the strikes that actually resolve, including immune
      // grab targets and alternate finishers. Leave old tape coefficients alone.
      if(ctx.detailedCasts && mod.layer==='class_passive' && mod.id.includes(':a3:')){
        const {rekka,channel,grabSeq}=formSpec;
        const hits=new Set([
          ...(rekka?.stages.map(s=>s.hit)??[]),
          rekka?.finisherChoices?.up?.hit,rekka?.finisherChoices?.down?.hit,
          channel?.loopHit,channel?.finisherHit,grabSeq?.releaseHit,grabSeq?.grabCannonFallback,
        ]);
        for(const h of hits)if(h){
          h.percentValue=Math.round(h.percentValue*(p.damageMult??1));
          h.fixedValue=Math.round(h.fixedValue*(p.damageMult??1));
          h.basePoiseDamage=Math.round(h.basePoiseDamage*(p.poiseMult??1));
        }
      }
      if(ctx.detailedCasts&&formSpec.field?.initialDelayTicks&&formSpec.field.lastPulse){
        const last=formSpec.field.lastPulse;
        last.percentValue=Math.round(last.percentValue*(p.damageMult??1));
        last.fixedValue=Math.round(last.fixedValue*(p.damageMult??1));
        last.basePoiseDamage=Math.round(last.basePoiseDamage*(p.poiseMult??1));
      }
      if (p.damageMult && p.damageMult !== 1) {
        if (formSpec.projectile) {
          formSpec.projectile.perHitPercent = Math.round(formSpec.projectile.perHitPercent * p.damageMult);
          formSpec.projectile.perHitFixed = Math.round(formSpec.projectile.perHitFixed * p.damageMult);
        }
        if (formSpec.field) {
          if (formSpec.field.perPulsePercent) {
            formSpec.field.perPulsePercent = Math.round(formSpec.field.perPulsePercent * p.damageMult);
          }
          if (formSpec.field.perPulseFixed) {
            formSpec.field.perPulseFixed = Math.round(formSpec.field.perPulseFixed * p.damageMult);
          }
        }
      }
      if (p.poiseMult && p.poiseMult !== 1) {
        if (formSpec.projectile) {
          formSpec.projectile.perHitPoise = Math.round(formSpec.projectile.perHitPoise * p.poiseMult);
        }
        if (formSpec.field?.perPulsePoise) {
          formSpec.field.perPulsePoise = Math.round(formSpec.field.perPulsePoise * p.poiseMult);
        }
      }
    }

    if (mod.fieldSplitSpawnCount !== undefined && formSpec?.field) {
      formSpec.field.splitSpawnCount = Math.max(1, Math.floor(mod.fieldSplitSpawnCount));
    }
    if (mod.fieldMaxInstancesDelta !== undefined && formSpec?.field) {
      formSpec.field.maxInstancesSameKind = Math.max(
        1,
        formSpec.field.maxInstancesSameKind + mod.fieldMaxInstancesDelta,
      );
    }
    if (mod.chainCountDelta !== undefined && formSpec?.projectile?.chainCount !== undefined) {
      formSpec.projectile.chainCount = Math.max(1, formSpec.projectile.chainCount + mod.chainCountDelta);
    }
    if (mod.barrageWavesDelta !== undefined && formSpec?.projectile?.fallingBarrage) {
      formSpec.projectile.fallingBarrage.waveCount = Math.max(
        1,
        formSpec.projectile.fallingBarrage.waveCount + mod.barrageWavesDelta,
      );
    }
    if (mod.maxHitsPerTargetDelta !== undefined && formSpec?.projectile) {
      formSpec.projectile.maxHitsPerTarget = Math.max(
        1,
        formSpec.projectile.maxHitsPerTarget + mod.maxHitsPerTargetDelta,
      );
    }
  }

  if (ctx.revisedCasts && ctx.jobId === 'weapon_master') {
    if (clonedSkill.id === 'wm_illusion_sword_dance' && formSpec?.channel) {
      swordDance(formSpec.channel,ctx.weaponSubType);
    }
    if (clonedSkill.id === 'wm_draw_sword' && formSpec?.projectile) {
      // Equipment waves must launch with the sword, not during the wind-up.
      registerDrawEdge(clonedSkill,formSpec);
    }
  }

  // Apply airOnlyOverride when casting airborne under V36 AirCastSpec.
  if (ctx.isAirborne && formSpec?.airCast?.airOnlyOverride) {
    const ov = deepClone(formSpec.airCast.airOnlyOverride);
    formSpec = {
      ...formSpec,
      ...ov,
      delegation: ov.delegation
        ? { ...(formSpec.delegation ?? { tier: 'P2' }), ...ov.delegation }
        : formSpec.delegation,
    };
    appliedPatchIds.push(`${ctx.skill.id}:air_override`);
  }

  // Apply static damage/poise multiplier cleanly to cast-local cloned hits (never mutating ctx.skill!).
  if (staticDmgMult !== 1.0 || staticPoiseMult !== 1.0) {
    for (const h of clonedSkill.timeline.hits) {
      if (staticDmgMult !== 1.0) {
        h.percentValue = Math.round(h.percentValue * staticDmgMult);
        h.fixedValue = Math.round(h.fixedValue * staticDmgMult);
      }
      if (staticPoiseMult !== 1.0) {
        h.basePoiseDamage = Math.round(h.basePoiseDamage * staticPoiseMult);
      }
    }
  }

  if (
    clonedSkill.secondaryTrigger &&
    'effect' in clonedSkill.secondaryTrigger &&
    Array.isArray(clonedSkill.secondaryTrigger.windowTicks) &&
    !formSpec?.secondaryTrigger
  ) {
    formSpec = {
      ...(formSpec ?? { delegation: { tier: 'P2' } }),
      secondaryTrigger: deepClone(clonedSkill.secondaryTrigger),
    };
  }

  if (formSpec) {
    clonedSkill.formSpec = formSpec;
  }
  if(ctx.revision6Casts!==false){
    if(absorbsLegacyExtraHit)clonedSkill.absorbsTalismanEcho=true;
    else delete clonedSkill.absorbsTalismanEcho;
  }

  return {
    skill: clonedSkill,
    formSpec,
    appliedPatchIds,
    areaScaleMult,
    cooldownMult,
    refundColorlessCube,
    effectiveCubeCost: Math.max(0, baseCubes - refundColorlessCube),
    effectiveMpCost: Math.max(0, Math.floor(baseMp * mpCostMult)),
    effectiveCooldownTicks: Math.max(0, Math.round(baseCdTicks * cooldownMult)),
    absorbsLegacyExtraHit,
  };
}

// ============================================================================
// Runtime Entity Structures & 60Hz SkillPrimitiveRuntime Executor
// ============================================================================

interface ActiveProjectileEntity {
  spin?: SpinFlight;
  silverRound?: boolean;
  id: number;
  castId: number;
  castTick: number;
  sourceSkillId: string;
  sourceSlotKey: string;
  isShadowReplay: boolean;
  spec: ProjectileWaveSpecV36;
  tierIndex: number;
  tierRow: 'instant' | 'charged';
  areaScale: number;
  facing: Facing;
  originX: number;
  originY: number;
  prevX: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  slantVx: number;
  halfW: number;
  halfY: number;
  height: number;
  maxDistancePx: number;
  traveledPx: number;
  ageTicks: number;
  lifeTicks: number;
  columnIndex: number;
  columnCount: number;
  reflected: boolean;
  lastHitTickByUid: Record<number, number>;
  hitCountByUid: Record<number, number>;
  /** V36 (WS-0 #8): Creation-time overload element/damage snapshot (immutable in-flight). */
  elementSnapshot?: ElementType | 'neutral' | null;
  overloadDamageMult?: number;
  overloadDefPenPct?: number;
  /** V36 (WS-2): Immutable creation-time parameter snapshot. */
  paramSnapshot?: EntityParamSnapshotV36;
  /** V36 (WS-2): Falling barrage impact tick (-1 if not barrage). */
  barrageImpactTick: number;
  /** V36 (WS-2): Floating array blade slot index (-1 if not floating_array). */
  arraySlotIndex: number;
  /** V36 (WS-2): Floating array phase ('none' | 'orbiting' | 'homing' | 'volley'). */
  arrayPhase: 'none' | 'orbiting' | 'homing' | 'volley';
  /** V36 (WS-2): Locked target uid for homing array blades (-1 if none). */
  targetUid: number;
  /** V36 (WS-2): Next auto-fire pulse age tick for orbiting array host blades. */
  arrayNextFireAgeTick: number;
  /** V36 (WS-2): Per-entity damage scale override (e.g. shadow replay 0.65 / 0.75). */
  damageScaleOverride: number;
}

interface PendingColumnSpawn {
  id: number;
  spawnAtTick: number;
  castId: number;
  castTick: number;
  sourceSkillId: string;
  sourceSlotKey: string;
  isShadowReplay: boolean;
  spec: ProjectileWaveSpecV36;
  tierIndex: number;
  areaScale: number;
  facing: Facing;
  x: number;
  y: number;
  z: number;
  columnIndex: number;
  columnCount: number;
  elementSnapshot?: ElementType | 'neutral' | null;
  overloadDamageMult?: number;
  overloadDefPenPct?: number;
  paramSnapshot?: EntityParamSnapshotV36;
  damageScaleOverride?: number;
}

interface PendingBarrageWaveSpawn {
  id: number;
  spawnAtTick: number;
  castId: number;
  castTick: number;
  waveIndex: number;
  sourceSkillId: string;
  sourceSlotKey: string;
  isShadowReplay: boolean;
  spec: ProjectileWaveSpecV36;
  tierIndex: number;
  areaScale: number;
  facing: Facing;
  zoneCenterX: number;
  zoneCenterY: number;
  elementSnapshot?: ElementType | 'neutral' | null;
  overloadDamageMult?: number;
  overloadDefPenPct?: number;
  paramSnapshot?: EntityParamSnapshotV36;
  damageScaleOverride: number;
}

interface ActiveFieldEntity {
  /** Only follows the caster while mounted. Detached devices keep their own position. */
  rideBuff?: string;
  fuseAtStart?: number;
  /** Only for the non-persistent Ultimate Guard. */
  dome?: { hp:number; maxHp:number };
  id: number;
  castId: number;
  castTick: number;
  sourceSkillId: string;
  sourceSlotKey: string;
  spec: UnifiedFieldSpecV36;
  areaScale: number;
  facing: Facing;
  x: number;
  y: number;
  x2: number;
  y2: number;
  z: number;
  radiusPx: number;
  ageTicks: number;
  remainingTicks: number;
  durationTicks: number;
  nextPulseTick: number;
  recordedSkills: RecordedShadowEntryV36[];
  replayCursor: number;
  lastHitTickByUid: Record<number, number>;
  // V36 single-track & cross-room persistent fields
  droneForm: DroneForm;
  droneExtendedOnce: boolean;
  /** Render-only: field age of the last G-series volley that found a target. Never hashed or persisted. */
  lastFireAgeTicks?: number;
  frenzyRemainingTicks: number;
  frenzyPeriodMult: number;
  frenzySpeedMult: number;
  whipBuffTicks: number;
  whipPeriodMult: number;
  whipDamageMult: number;
  attackCycleIndex: number;
  attackCycleCdTicks: number;
  countdownRemainingTicks: number;
  exploded: boolean;
  detonateTarget: { x: number; y: number; damageRate: number; sourceSkillId: string; sourceSlotKey: string; radiusOverridePx?: number; damageMultOverride?: number } | null;
  isShadowReplay: boolean;
  damageScaleOverride: number;
  maxPulsesBudget: number;
  pulsesDelivered: number;
  burstTriggered: boolean;
  paramSnapshot?: EntityParamSnapshotV36;
}

// These effects need a real, still-living mark. A missed first cast must
// never produce a free explosion centered on the player.
const contactMarks = new Set(['sk_back_clone_burst','lr_moonlight_mark','nk_encroach_detonate']);
const handledOnCast = new Set(['crusader_holy_shatter','summoner_spirit_sacrifice','voy_red_ferry_D']);

// The creation frame consumes a lifetime tick. Start these fields early
// enough for the final authored pulse to land before removal / detonation.
const pulseStart: Readonly<Record<string,number>> = {
  bz_raging_fury:6, bz_blood_eruption:10, nen_master_q:6,
  vag_cross_sword:7, kun_e:9, dk_dark_outrage:10, sm_d:5,
};
function firstPulseDelay(skillId:string, period:number, revised:boolean) {
  return Math.min(revised && Object.hasOwn(pulseStart,skillId) ? pulseStart[skillId]! : 12, Math.max(1,period));
}

function keepsTimelineHits(spec:SkillFormSpecV36) {
  return !!(spec.keepStaticTimelineHits || spec.delegation?.keepStaticTimelineHits ||
    spec.compositePhases?.some(ph => ph.phaseKind === 'static_hits' && !ph.replacesStaticHits));
}

interface PendingSecondaryTriggerV36 {
  queuedPress?: boolean;
  id: number;
  castId: number;
  specId: string;
  sourceSkillId: string;
  sourceSlotKey: string;
  spec: SecondaryTriggerSpec;
  armedTick: number;
  minTriggerTick: number;
  expiresTick: number;
  remainingTriggers: number;
  boundEntityId: number;
  boundTargetUid: number;
  armedX: number;
  armedY: number;
  facing: Facing;
  areaScale: number;
  isShadowReplay: boolean;
  replayAutoOnly: boolean;
  /** Charge tier damage multiplier captured on release / Six Paths replay (e.g. Kunoichi 6-seal 1.25x). */
  chargeDamageMult?: number;
  paramSnapshot?: EntityParamSnapshotV36;
}

interface PendingShadowReplaySkillJob {
  id: number;
  castId: number;
  skillId: string;
  slotKey: string;
  x: number;
  y: number;
  facing: Facing;
  chargeTierIndex: number;
  areaScale: number;
  damageScale: number;
  executeAtTick: number;
  upgradeMaxTier: boolean;
}

interface ActiveCastRuntime {
  iceRushTargets?: Map<number,'carried'|'fixed'>;
  flower?: FlowerPath;
  takeoffZ?: number;
  struckBySweep?: Set<number>;
  roundsFired?: number;
  castId: number;
  castTick: number;
  skill: SkillDefinition;
  spec: SkillFormSpecV36;
  /** V36 (WS-1 P0-1): Authoritative input source captured at cast start for hold/release/continue tracking. */
  inputSource?: ResolvedCastInputSource;
  /** V36 (WS-2): Creation-time parameter snapshot for entities spawned by this cast. */
  paramSnapshot?: EntityParamSnapshotV36;
  areaScale: number;
  effectiveTotalTicks: number;
  rawTotalTicks: number;
  isShadowReplay: boolean;
  damageScaleOverride: number;
  frustrationActive: boolean;
  frustrationDamageMult: number;
  retainSealsOnDown: boolean;
  // Charge & Aim runtime
  chargeHolding: boolean;
  chargeReleased: boolean;
  chargeTicks: number;
  chargeTierIndex: number;
  chargeResourceConsumed: boolean;
  aimActive: boolean;
  aimCursorX: number;
  aimCursorY: number;
  lockedAimPoints: Array<{ x: number; y: number }>;
  staticHitsTierApplied: boolean;
  scaledStaticHits: SkillHitEvent[] | null;
  channelChargeDamageMult: number;
  boundChannelFieldId: number;
  projectileSpawned: boolean;
  fieldSpawned: boolean;
  // Rekka runtime
  rekkaStageIndex: number;
  rekkaStageTick: number;
  rekkaStageHitUids: Set<number>;
  rekkaStageHitLanded: boolean;
  rekkaNextQueued: boolean;
  rekkaQueuedDir: -1 | 0 | 1;
  rekkaQueuedYDir: -1 | 0 | 1;
  rekkaTurnedThisStage: boolean;
  rekkaCurrentStageSpec: RekkaStageSpec | null;
  // Channel runtime
  channelPhase: ChannelPhase;
  channelTicks: number;
  channelNextPulseTick: number;
  channelTapCount: number;
  channelFinisherFired: boolean;
  aimHigh?: boolean;
  /** Timed / held channels where extra presses speed the authored sequence. */
  autoChannel?: boolean;
  // Observed by presentation only. Never used for resolving damage.
  channelPulses?: number;
  channelPulseAge?: number;
  // Grab runtime (multi-target V36 upgrade)
  grabPhase: 'none' | 'checking' | 'holding' | 'finished';
  grabHoldTick: number;
  grabTargetUid: number | null;
  grabTargetUids: number[];
  grabAnchor: GrabAnchorSnapshot | null;
  grabAnchors: Record<number, GrabAnchorSnapshot>;
  grabReleaseFired: boolean;
  grabCannonFired: boolean;
  grabWarpLockEvaluated: boolean;
}

const V35_SUMMONER_FORMATION_SLOTS: Readonly<Record<string, readonly [number, number]>> = {
  // Coordinates expressed relative to target with `approachSign` pointing from player -> target:
  // negative X = player side (frontline / ranged backline), positive X = rear flank behind target.
  // Every slot stays comfortably inside its own pulse `radiusPx` (`hypot(dx, dy*1.55) <= radiusPx - 8`)
  // and keeps >= 52px Y or >= 98px X separation across all 7 contracts.
  summoner_hoder: [-66, -52],      // radius 112 (dist 104.2)
  summoner_ador: [-66, 52],        // radius 120 (dist 104.2)
  summoner_sandor: [68, -52],      // radius 132 (dist 105.5)
  summoner_hulk: [76, 54],         // radius 166 (dist 113.1)
  summoner_kuruta: [106, 0],       // radius 145 (dist 106.0)
  summoner_louise: [-164, -54],    // radius 210 (dist 184.1)
  summoner_echeverria: [-168, 54], // radius 225 (dist 187.7)
  summoner_kasijas: [120, -48],    // radius 180 (dist 141.3)
  summoner_lamos: [124, 48],       // radius 220 (dist 144.7)
};

const V35_GENERIC_SUMMON_SLOTS: readonly (readonly [number, number])[] = [
  [-44, 0],
  [-52, -32],
  [-52, 32],
  [54, -28],
  [54, 28],
  [-86, -42],
  [-86, 42],
];

function resolveSummonFormationSlotV35(
  field: ActiveFieldEntity,
  allFields: readonly ActiveFieldEntity[],
  approachSign: Facing,
): { dx: number; dy: number } {
  const named = V35_SUMMONER_FORMATION_SLOTS[field.spec.dedupeKey];
  if (named) {
    return { dx: named[0] * approachSign, dy: named[1] };
  }
  const sameKindSummons = allFields.filter(
    (f) => f.spec.kind === 'summon_ai' && !(f.spec.dedupeKey in V35_SUMMONER_FORMATION_SLOTS),
  );
  const idx = Math.max(0, sameKindSummons.findIndex((f) => f.id === field.id));
  const raw = V35_GENERIC_SUMMON_SLOTS[idx % V35_GENERIC_SUMMON_SLOTS.length]!;
  const maxSafe = Math.max(32, field.radiusPx * 0.72);
  const effDist = Math.hypot(raw[0], raw[1] * 1.55);
  const scale = effDist > maxSafe ? maxSafe / effDist : 1;
  return {
    dx: Math.round(raw[0] * scale) * approachSign,
    dy: Math.round(raw[1] * scale),
  };
}

export interface StartedPrimitiveCast {
  castId: number;
  spec: SkillFormSpec;
  appliedMorphIds: string[];
  areaScale: number;
  /** True when the primitive owns hit resolution and legacy static hits should be skipped. */
  delegatesStaticHits: boolean;
  /** True when the primitive owns charge handling and legacy CastControl charge should be skipped. */
  delegatesCharge: boolean;
  replaceSlotSkillId?: string;
  replaceSlotSkillMap?: Readonly<Record<string, string>>;
}

export interface ActiveCastStepResult {
  handled: boolean;
  finished: boolean;
  /** When true, the host engine should pause its own skillTick clock (e.g. while charging). */
  holdClock: boolean;
  /** True when Rekka cancelOutWindow is currently open AND stage hit landed. */
  inCancelOutWindow: boolean;
  /** Optional super-armor override for this tick (e.g. Rekka stage armor or grab startup armor). */
  superArmorActive: boolean;
  /** True when host should skip legacy static hit evaluation for this tick. */
  skipLegacyHits: boolean;
  /** True when host should skip legacy dashVelocityX propulsion for this tick. */
  skipLegacyDash: boolean;
}

function hashStr32(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  }
  return h >>> 0;
}

function emptyEdgeSnapshot(): PrimitiveEdgeSnapshot {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    attack: false,
    skillZ: false,
    jump: false,
    space: false,
    slots: {},
  };
}

function emptyRawInput(): RawInputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    attack: false,
    skillZ: false,
    jump: false,
    space: false,
    quickSlots: {},
    gamepadRB: false,
    gamepadLT: false,
    pausePressed: false,
  };
}

function computeEdges(curr: RawInputState, prev: RawInputState): PrimitiveEdgeSnapshot {
  const slots: Record<string, boolean> = {};
  for (const k of FIXED_SHORTCUT_SCAN_ORDER) {
    slots[k] = Boolean(curr.quickSlots[k]) && !Boolean(prev.quickSlots[k]);
  }
  return {
    left: curr.left && !prev.left,
    right: curr.right && !prev.right,
    up: curr.up && !prev.up,
    down: curr.down && !prev.down,
    attack: curr.attack && !prev.attack,
    skillZ: curr.skillZ && !prev.skillZ,
    jump: curr.jump && !prev.jump,
    space: curr.space && !prev.space,
    slots,
  };
}

function isSlotDown(input: RawInputState, slotKey: string): boolean {
  return isPhysicalKeyDown(input, slotKey);
}

function isSlotEdge(edges: PrimitiveEdgeSnapshot, slotKey: string): boolean {
  return isPhysicalKeyEdge(edges, slotKey);
}

function interpolateGrabPath(
  path: readonly GrabPathKeyframe[],
  tick: number,
  originX: number,
  originY: number,
  originZ: number,
  facing: Facing,
  walkXMax: number,
): GrabAnchorSnapshot {
  if (tick <= path[0].tick) {
    const k = path[0];
    return {
      x: clamp(originX + facing * k.relX, WALKABLE_X_MIN, walkXMax),
      y: clamp(originY + k.relY, WALKABLE_Y_MIN, WALKABLE_Y_MAX),
      z: Math.max(0, originZ + k.relZ),
      angleDeg: k.angleDeg * facing,
    };
  }
  const last = path[path.length - 1];
  if (tick >= last.tick) {
    return {
      x: clamp(originX + facing * last.relX, WALKABLE_X_MIN, walkXMax),
      y: clamp(originY + last.relY, WALKABLE_Y_MIN, WALKABLE_Y_MAX),
      z: Math.max(0, originZ + last.relZ),
      angleDeg: last.angleDeg * facing,
    };
  }
  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1];
    const next = path[i];
    if (tick <= next.tick) {
      const span = Math.max(1, next.tick - prev.tick);
      const t = (tick - prev.tick) / span;
      return {
        x: clamp(originX + facing * (prev.relX + (next.relX - prev.relX) * t), WALKABLE_X_MIN, walkXMax),
        y: clamp(originY + prev.relY + (next.relY - prev.relY) * t, WALKABLE_Y_MIN, WALKABLE_Y_MAX),
        z: Math.max(0, originZ + prev.relZ + (next.relZ - prev.relZ) * t),
        angleDeg: (prev.angleDeg + (next.angleDeg - prev.angleDeg) * t) * facing,
      };
    }
  }
  return {
    x: clamp(originX + facing * last.relX, WALKABLE_X_MIN, walkXMax),
    y: clamp(originY + last.relY, WALKABLE_Y_MIN, WALKABLE_Y_MAX),
    z: Math.max(0, originZ + last.relZ),
    angleDeg: last.angleDeg * facing,
  };
}

function buildProjectileBounds(p: ActiveProjectileEntity, swept: boolean): AABB3D {
  const xMin = swept ? Math.min(p.prevX, p.x) - p.halfW : p.x - p.halfW;
  const xMax = swept ? Math.max(p.prevX, p.x) + p.halfW : p.x + p.halfW;
  return {
    xMin,
    xMax,
    yMin: p.y - p.halfY,
    yMax: p.y + p.halfY,
    zMin: p.z,
    zMax: p.z + p.height,
  };
}

function computeProjectileTravelTicks(
  speedX: number,
  accelX: number,
  minSpeedX: number,
  distancePx: number,
): number {
  if (speedX <= 0 || distancePx <= 0) return 0;
  if (accelX < 0 && minSpeedX > 0 && speedX > minSpeedX) {
    const tDecel = (speedX - minSpeedX) / -accelX;
    const dDecel = 0.5 * (speedX + minSpeedX) * tDecel;
    if (distancePx <= dDecel) {
      const disc = Math.max(0, speedX * speedX + 2 * accelX * distancePx);
      const t = (speedX - Math.sqrt(disc)) / -accelX;
      return Math.ceil(t / FIXED_DT);
    }
    const tTotal = tDecel + (distancePx - dDecel) / minSpeedX;
    return Math.ceil(tTotal / FIXED_DT);
  }
  return Math.ceil(distancePx / Math.max(1, speedX) / FIXED_DT);
}

function inMineArc(f:ActiveFieldEntity,t:PrimitiveTargetRef){
  const dx=(t.x-f.x)*f.facing,dy=Math.abs(t.y-f.y);
  return dx>=-t.hurtboxHalfW&&dy<=Math.max(0,dx)*.66+t.hurtboxHalfY&&
    Math.hypot(dx,dy*1.55)<=f.radiusPx&&t.z<=140;
}

function isTargetAttackable(t: PrimitiveTargetRef): boolean {
  return t.hp > 0 && t.invulnTicks <= 0 && t.state !== 'quick_rebound' && !t.untargetable;
}

/**
 * 60Hz deterministic skill-form primitive runtime shared by CombatSimulation and DungeonRunEngine.
 * Strictly zero-DOM, zero Math.random(), deterministic ascending id/uid iteration.
 */
export class SkillPrimitiveRuntime {
  public getLimeAmmoMetricV36(tick: number) {
    const pending = this.pendingSecondaryTriggers.find(t =>
      t.spec.id === THROW_RELOAD_ID && !t.replayAutoOnly && tick < t.expiresTick);
    if (this.legacyV36Playback || !pending) return undefined;
    return { label: '追投·' + nextAmmo(pending.remainingTriggers).label, value: pending.remainingTriggers, max: 3 };
  }

  public legacyV36Playback = false;
  public combatRevision: import('./v36Combat').CombatRevisionV36 = V36_COMBAT_REVISION;
  public readonly magazine = new SilverMagazine();
  public get revision6Casts(): boolean { return !this.legacyV36Playback && this.combatRevision>=6; }
  public get revision5Casts(): boolean { return !this.legacyV36Playback && this.combatRevision>=5; }
  public get detailedCasts(): boolean { return !this.legacyV36Playback && this.combatRevision >= 4; }
  public get revisedCasts(): boolean { return !this.legacyV36Playback && this.combatRevision >= 3; }
  public get updatedSkills(): boolean { return !this.legacyV36Playback && this.combatRevision >= 2; }
  private prevInput: RawInputState = emptyRawInput();
  private lastEdges: PrimitiveEdgeSnapshot = emptyEdgeSnapshot();
  private bufferedHitstopEdges: PrimitiveEdgeSnapshot | null = null;
  private nextCastId = 1;
  private nextEntityId = 1;
  private lastCastTick = -1;
  private lastCastChargeTicks = 0;

  private activeCast: ActiveCastRuntime | null = null;
  private projectiles: ActiveProjectileEntity[] = [];
  private pendingColumns: PendingColumnSpawn[] = [];
  private pendingBarrageWaves: PendingBarrageWaveSpawn[] = [];
  private fields: ActiveFieldEntity[] = [];
  private pendingSecondaryTriggers: PendingSecondaryTriggerV36[] = [];
  private shadowReplayHitQueue: ShadowReplayHitJob[] = [];
  private pendingShadowReplaySkills: PendingShadowReplaySkillJob[] = [];
  /** Cross-wave / cross-array per-target hit caps keyed by castId -> targetUid -> count. */
  private castTargetHitCounts = new Map<number, Record<number, number>>();
  /** Read-only telemetry counter of homing blades fired per floating_array castId (never enters hash). */
  private arrayHomingFiredByCast = new Map<number, number>();
  private totalArrayHomingFired = 0;
  /** Global V36 summon tactical command state. */
  private fieldFocusTargetUid: number | null = null;
  private fieldFocusUntilTick = 0;
  private summonsHoldFire = false;
  private summonsHoldFireUntilTick = 0;
  /** Tracks last recorded Six Paths entry for active charged cast so release updates chargeTierIndex. */
  private activeCastShadowRecordRef: RecordedShadowEntryV36 | null = null;

  /** Tracks castIds that already awarded primary skill contact (e.g. Asura H seal cap 1 per cast). */
  private primaryContactAwardedCastIds = new Set<number>();

  public resetAll(): void {
    this.magazine.reset();
    this.prevInput = emptyRawInput();
    this.lastEdges = emptyEdgeSnapshot();
    this.bufferedHitstopEdges = null;
    this.nextCastId = 1;
    this.nextEntityId = 1;
    this.lastCastTick = -1;
    this.lastCastChargeTicks = 0;
    this.activeCast = null;
    this.projectiles = [];
    this.pendingColumns = [];
    this.pendingBarrageWaves = [];
    this.fields = [];
    this.pendingSecondaryTriggers = [];
    this.shadowReplayHitQueue = [];
    this.pendingShadowReplaySkills = [];
    this.castTargetHitCounts.clear();
    this.arrayHomingFiredByCast.clear();
    this.totalArrayHomingFired = 0;
    this.fieldFocusTargetUid = null;
    this.fieldFocusUntilTick = 0;
    this.summonsHoldFire = false;
    this.summonsHoldFireUntilTick = 0;
    this.activeCastShadowRecordRef = null;
    this.primaryContactAwardedCastIds.clear();
  }

  /** True while an active GrabSequence cast is still in startup before its first active check tick. */
  public isGrabAwaitingCheck(): boolean {
    return Boolean(
      this.activeCast &&
        this.activeCast.grabPhase === 'checking' &&
        !this.activeCast.grabWarpLockEvaluated,
    );
  }

  /** Clear active cast, grab lock, projectiles, pending columns, and room-scoped fields cleanly. */
  public clearForRoomTransition(adapter?: SkillPrimitiveEngineAdapter, weaponRulesOverride?: number): void {
    this.magazine.reset();
    const rules = weaponRulesOverride ?? adapter?.weaponRules ?? 35;
    if (adapter && this.activeCast && (this.activeCast.grabTargetUid !== null || this.activeCast.grabTargetUids.length > 0)) {
      this.releaseGrab(adapter, 'room_exit');
    }
    this.activeCast = null;
    this.activeCastShadowRecordRef = null;
    this.lastCastTick = -1;
    this.lastCastChargeTicks = 0;
    this.projectiles = [];
    this.pendingColumns = [];
    this.pendingBarrageWaves = [];
    this.shadowReplayHitQueue = [];
    this.pendingShadowReplaySkills = [];
    this.castTargetHitCounts.clear();
    this.arrayHomingFiredByCast.clear();
    this.totalArrayHomingFired = 0;
    this.fieldFocusTargetUid = null;
    this.fieldFocusUntilTick = 0;
    this.fields = this.fields.filter((f) =>
      rules >= 36 ? Boolean(f.spec.persistAcrossRooms || !f.spec.clearOnRoomExit) : !f.spec.clearOnRoomExit,
    );
    if (rules >= 36) {
      // Carry the reserve through doors, but clear buffered actions just
      // like the input parser. A checkpoint also starts with neutral input.
      for (const t of this.pendingSecondaryTriggers) if (t.spec.blood) t.queuedPress = false;
      const survivingFieldIds = new Set(this.fields.map((f) => f.id));
      this.pendingSecondaryTriggers = this.pendingSecondaryTriggers.filter(
        (t) => !!t.spec.blood || (t.boundEntityId > 0 && survivingFieldIds.has(t.boundEntityId)),
      );
      this.prevInput = emptyRawInput();
      this.lastEdges = emptyEdgeSnapshot();
    } else {
      this.pendingSecondaryTriggers = [];
    }
    this.bufferedHitstopEdges = null;
    this.primaryContactAwardedCastIds.clear();
  }

  /** True when an active primitive cast owns Space continuation (WS-B B0.2 `primitiveSpaceActive` hook). */
  public isPrimitiveSpaceActive(weaponRules = 34): boolean {
    const c = this.activeCast;
    if (!c) return false;
    const key =
      weaponRules >= 36 && c.inputSource
        ? getHoldTrackingKey(c.inputSource, c.skill.slotKey)
        : c.skill.slotKey;
    if (c.spec.rekka) {
      if (key === 'Space') return true;
      if (c.spec.rekka.aliases?.includes('Space')) return true;
    }
    if (c.spec.channel && key === 'Space') return true;
    if (c.spec.charge && !c.chargeReleased && key === 'Space') return true;
    return false;
  }

  // A successful switch may cut the flurry short. The ordinary end
  // sequence and all of its damage still run through stepChannelCast.
  public get canFinishSwordDance(): boolean {
    const cast=this.activeCast;
    return !!(cast?.spec.channel?.swordWaves!==undefined && cast.skill.id==='wm_illusion_sword_dance' &&
      cast.channelPhase==='loop' && cast.channelPulses);
  }

  public finishSwordDance(weapon:WeaponSubType): boolean {
    if (!this.canFinishSwordDance) return false;
    const cast=this.activeCast!;
    const ch=cast.spec.channel!;
    // Only commit the finisher. Skipped opening strikes are never refunded.
    const old=ch.finisherHit!;
    swordDance(ch,weapon);
    ch.finisherHit={...ch.finisherHit!,percentValue:old.percentValue};
    cast.channelPhase='finisher';
    cast.channelTicks=0;
    cast.channelFinisherFired=false;
    return true;
  }

  /** Bind only confirmed melee contacts, including zero-valued dojo IDs. */
  public recordSweepContact(skillId:string,castTick:number,uid:number): void {
    const cast=this.activeCast;
    if (cast?.spec.projectile?.excludeMelee && cast.skill.id===skillId && cast.castTick===castTick) {
      (cast.struckBySweep??=new Set()).add(uid);
    }
  }

  /** V36: Return authoritative ResolvedCastInputSource of the active primitive cast (if any). */
  public getActiveCastInputSource(): ResolvedCastInputSource | null {
    return this.activeCast?.inputSource ?? null;
  }

  /** Transfer only work the committed cancel actually discards. An emitted projectile
   * keeps its own lifetime and cannot also contribute its damage to the new slash. */
  public remainingSheathePower(skill: SkillDefinition, rawTick: number, fired: ReadonlySet<number>): number {
    const c = this.activeCast;
    if (c && c.skill.id === skill.id) {
      const { rekka, channel, projectile } = c.spec;
      if (rekka) {
        const last = rekka.allowEarlyStop
          ? c.rekkaStageIndex + Number(c.rekkaNextQueued)
          : rekka.stages.length - 1;
        let percent = 0;
        for (let i = c.rekkaStageIndex; i <= last && i < rekka.stages.length; i++) {
          const current = i === c.rekkaStageIndex;
          const hit = (current ? c.rekkaCurrentStageSpec ?? rekka.stages[i] : rekka.stages[i])!.hit;
          if (current && (c.rekkaStageHitLanded || c.rekkaStageTick >= hit.activeTicks[1])) continue;
          const mult = rekka.chainMultipliers?.[Math.min(i, rekka.chainMultipliers.length - 1)] ?? 1;
          percent += hit.percentValue * mult;
        }
        return percent * c.damageScaleOverride;
      }
      if (channel) {
        let percent = c.channelFinisherFired ? 0 : channel.finisherHit?.percentValue ?? 0;
        if (c.channelPhase !== 'finisher' && (c.autoChannel || !channel.tapAttackFires)) {
          const next = c.channelPhase === 'startup' ? 1 : c.channelNextPulseTick;
          const end = channel.sustainMode === 'timed' ? channel.maxLoopTicks : channel.minLoopTicks;
          const rate = clamp(1 + c.channelTapCount * .2, 1, channel.tapSpeedupCap);
          const period = c.autoChannel ? channel.loopPeriodTicks : Math.max(1, Math.round(channel.loopPeriodTicks / rate));
          const remaining = Math.max(0, 1 + Math.floor((end - next) / period));
          percent += remaining * channel.loopHit.percentValue;
        }
        return percent * c.channelChargeDamageMult * c.damageScaleOverride;
      }
      if (projectile) {
        return c.projectileSpawned ? 0
          : projectile.perHitPercent * projectile.maxHitsPerTarget * c.damageScaleOverride;
      }
    }
    return skill.timeline.hits.reduce((total, hit, index) =>
      total + (!fired.has(index) && rawTick < hit.activeTicks[1] ? hit.percentValue : 0), 0);
  }

  /** Detached fields leave the actor clock alone. Hit ownership is independent
   * of whether the primitive is currently advancing that clock. */
  public fieldReplacesTimeline(skillId:string, rules:number):boolean {
    const cast=this.activeCast;
    if(rules < 36 || !this.updatedSkills || !cast || cast.skill.id!==skillId)return false;
    const s=cast.spec;
    return !!(s.field && s.delegation?.replacesStaticHits && !keepsTimelineHits(s));
  }

  /** The channel reads the unfiltered physical edges. Reserve its local
   * controls before the action buffer can enqueue a launcher or a jump. */
  public reserveCastControls(skill:SkillDefinition|null,consumed:Set<string>){
    const cast=this.activeCast;
    if(!this.revisedCasts || !cast || skill?.id!==cast.skill.id)return;
    const ch=cast.spec.channel;
    if(ch?.shotLimit||ch?.vfxType==='talon_kick'||
        (cast.skill.id==='rog_h'&&cast.rekkaStageIndex===0))consumed.add('Z');
    if(ch?.cancelOnJump||ch?.skipToFinisherOnJump)consumed.add('C');
    if(this.detailedCasts&&cast.skill.id==='voy_silent_keel_S')consumed.add('Z');
    if(this.detailedCasts&&cast.skill.id==='voy_moon_shield_A')consumed.add('C');
  }

  /** True when an active primitive cast currently handles active-skill stepping. */
  public isActiveCastHandled(weaponRules = 34): boolean {
    const c = this.activeCast;
    if (!c) return false;
    if (weaponRules < 35) return true;
    const s = c.spec;
    return Boolean(s.charge || s.rekka || s.channel || s.grabSeq || s.projectile);
  }

  /** V36: True when the active primitive cast is grabSeq-only (no primitive charge/rekka/channel/projectile). */
  public isGrabOnlyActiveCast(): boolean {
    const s = this.activeCast?.spec;
    return Boolean(s && s.grabSeq && !s.charge && !s.rekka && !s.channel && !s.projectile);
  }

  /** Return charge ticks accumulated by the cast started at `castTick` (or current active cast) for MentorLesson. */
  public getCastChargeTicks(castTick?: number): number {
    if (this.activeCast && (castTick === undefined || this.activeCast.castTick === castTick)) {
      return this.activeCast.chargeTicks;
    }
    if (castTick !== undefined && this.lastCastTick === castTick) {
      return this.lastCastChargeTicks;
    }
    return 0;
  }

  /** Return total active independent entities (projectiles + staggered columns + barrage waves + fields). */
  public getActiveEntityCount(): number {
    return (
      this.projectiles.length +
      this.pendingColumns.length +
      this.pendingBarrageWaves.length +
      this.fields.length
    );
  }

  /** V36 (WS-2 P1-3): Return cast-local charge-scaled static hits if applyTierToStaticHits ran on this cast. */
  public getCastLocalStaticHits(castTick?: number): readonly SkillHitEvent[] | null {
    const c = this.activeCast;
    if (!c || !c.staticHitsTierApplied || !c.scaledStaticHits) return null;
    if (castTick !== undefined && c.castTick !== castTick) return null;
    return c.scaledStaticHits;
  }

  /** V36 (WS-2 P1-3): True when static melee hits already received charge tier scaling on the active cast. */
  public isStaticHitsTierApplied(castTick?: number): boolean {
    const c = this.activeCast;
    if (!c) return false;
    if (castTick !== undefined && c.castTick !== castTick) return false;
    return c.staticHitsTierApplied;
  }

  /** The dojo reuses UID 0 after refilling its dummy during hitstop.
   * Contact marks belong to the defeated actor, not the next life. */
  forgetTargetMarks(uid:number){
    if(!this.detailedCasts)return;
    this.pendingSecondaryTriggers=this.pendingSecondaryTriggers.filter(
      trigger=>trigger.boundTargetUid!==uid||!contactMarks.has(trigger.specId));
  }

  /** V36 (WS-2): Read-only inspection of armed V36 SecondaryTriggerSpec entries. */
  public getPendingSecondaryTriggersV36(): ReadonlyArray<{
    id: number;
    specId: string;
    sourceSkillId: string;
    boundEntityId: number;
    armedTick: number;
    expiresTick: number;
    remainingTriggers: number;
    replayAutoOnly: boolean;
  }> {
    return this.pendingSecondaryTriggers.map((t) => ({
      id: t.id,
      specId: t.specId,
      sourceSkillId: t.sourceSkillId,
      boundEntityId: t.boundEntityId,
      armedTick: t.armedTick,
      expiresTick: t.expiresTick,
      remainingTriggers: t.remainingTriggers,
      replayAutoOnly: t.replayAutoOnly,
    }));
  }

  /** The ice wall is left at its casting point. The protection follows
   * neither the caster nor the camera, and never absorbs throws. */
  public insideIceWall(x:number,y:number):boolean {
    return this.revisedCasts && this.projectiles.some(p=>p.spec.tag==='el_ice_wall_barrier' &&
      p.spec.speedX===0 && ((p.x-x)/p.halfW)**2+((p.y-y)/p.halfY)**2<=1);
  }

  /** V36 (WS-2): Check whether any active projectile wall blocks enemy projectiles overlapping `box`. */
  // A detached attack can connect after the animation ends. Never mark
  // an unrelated action as a contact just to suppress a false training miss.
  public isDetachedCast(tick:number,id:string){
    return this.revisedCasts && (this.fields.some(f=>f.castTick===tick&&f.sourceSkillId===id) ||
      this.projectiles.some(q=>q.castTick===tick&&q.sourceSkillId===id));
  }

  public hasProjectileBlockingWall(box: AABB3D): boolean {
    for (const p of this.projectiles) {
      if (!p.spec.blocksEnemyProjectiles) continue;
      if (aabbOverlap3D(buildProjectileBounds(p, false), box)) return true;
    }
    return false;
  }

  /** V36 (WS-2): Find active projectile IDs carrying semantic tag (e.g. 'crusader_wall_target'). */
  public findProjectilesByTag(tag: string): Array<{ id: number; x: number; y: number; z: number; castId: number }> {
    return this.projectiles
      .filter((p) => p.spec.tag === tag)
      .sort((a, b) => a.id - b.id)
      .map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, castId: p.castId }));
  }

  /** V36 (WS-3 ADR-5): Consume and remove all active projectiles carrying semantic tag (e.g. Crusader Holy Shatter). */
  public consumeProjectilesByTag(tag: string): Array<{ id: number; x: number; y: number; z: number; castId: number }> {
    const matched = this.findProjectilesByTag(tag);
    if (matched.length === 0) return [];
    const matchedIds = new Set(matched.map((m) => m.id));
    this.projectiles = this.projectiles.filter((p) => !matchedIds.has(p.id));
    this.pendingSecondaryTriggers = this.pendingSecondaryTriggers.filter((t) => !matchedIds.has(t.boundEntityId));
    return matched;
  }

  public discardBloodSword(buffs: ActiveBuffInstance[]) {
    const i = buffs.findIndex(b => b.id === BLOOD_BUFF);
    if (i >= 0) buffs.splice(i, 1);
    this.pendingSecondaryTriggers = this.pendingSecondaryTriggers.filter(t => !t.spec.blood);
  }

  public getCarriedBloodSword() {
    const pending = this.pendingSecondaryTriggers.find(t => t.spec.blood);
    if (!pending?.spec.blood) return null;
    const units = pending.spec.blood.units;
    return { skillId: pending.sourceSkillId, tier: bloodTier(units), units,
      expiresTick: pending.expiresTick, queued: !!pending.queuedPress };
  }

  /** Award one unit per confirmed strike, two against a bleeding enemy.
   * Hits on several bodies in one tick use the strongest contact once. */
  public feedBloodSword(buffs:readonly ActiveBuffInstance[],source:string,tick:number,bleeding:boolean){
    if(!this.revision5Casts||source===BLOOD_AWAKENING)return;
    const blade=this.pendingSecondaryTriggers.find(t=>t.spec.blood&&t.expiresTick>tick)?.spec.blood;
    if(!blade||blade.units>=BLOOD_MAX)return;
    const gain=bleeding?2:1;
    const prior=blade.lastTick===tick?blade.lastGain??0:0;
    if(gain<=prior)return;
    blade.lastTick=tick;blade.lastGain=gain;
    blade.units=Math.min(BLOOD_MAX,blade.units+gain-prior);
    const buff=buffs.find(b=>b.id===BLOOD_BUFF);
    if(buff)buff.name=bladeLabel(blade.units);
  }

  /** Buffer at most ONE fresh rising edge during attacker hitstop freeze without advancing cast timers. */
  public onHitstopTick(input: RawInputState,intent?:ParsedActionIntent,tick?:number): void {
    // A physical key alone does not identify a skill on page B or a manual
    // recast. Remember the resolved identity for the next actionable tick.
    if(this.detailedCasts&&tick!==undefined&&intent?.skill&&
      (intent.type==='skill_quickslot'||intent.type==='skill_command')){
      const pending=this.pendingSecondaryTriggers.find(t=>t.sourceSkillId===intent.skill!.id&&
        t.spec.triggerKey==='same_slot'&&!t.replayAutoOnly&&tick>=t.minTriggerTick&&tick<t.expiresTick);
      if(pending)pending.queuedPress=true;
    }
    const edges = computeEdges(input, this.prevInput);
    this.prevInput = { ...input, quickSlots: { ...input.quickSlots } };
    const hasEdge =
      edges.attack ||
      edges.skillZ ||
      edges.jump ||
      edges.space ||
      Object.values(edges.slots).some(Boolean);
    if (hasEdge && !this.bufferedHitstopEdges) {
      this.bufferedHitstopEdges = edges;
    }
  }

  /** Sample rising edges ONCE per actionable simulation tick (flushing any hitstop-buffered edge). */
  public sampleEdges(input: RawInputState): PrimitiveEdgeSnapshot {
    const fresh = computeEdges(input, this.prevInput);
    this.prevInput = { ...input, quickSlots: { ...input.quickSlots } };
    if (this.bufferedHitstopEdges) {
      const b = this.bufferedHitstopEdges;
      const mergedSlots: Record<string, boolean> = { ...fresh.slots };
      for (const [k, v] of Object.entries(b.slots)) {
        if (v) mergedSlots[k] = true;
      }
      this.lastEdges = {
        left: fresh.left || b.left,
        right: fresh.right || b.right,
        up: fresh.up || b.up,
        down: fresh.down || b.down,
        attack: fresh.attack || b.attack,
        skillZ: fresh.skillZ || b.skillZ,
        jump: fresh.jump || b.jump,
        space: fresh.space || b.space,
        slots: mergedSlots,
      };
      this.bufferedHitstopEdges = null;
      return this.lastEdges;
    }
    this.lastEdges = fresh;
    return this.lastEdges;
  }

  /** Begin a primitive-driven cast. Captures areaScale ONCE per cast (ADR-4). */
  public startCast(
    adapter: SkillPrimitiveEngineAdapter,
    skill: SkillDefinition & { formSpec?: SkillFormSpec | SkillFormSpecV36 },
    effectiveTotalTicks: number,
    options?: {
      frustrationActive?: boolean;
      applyFrustrationDamageBonus?: boolean;
      isShadowReplay?: boolean;
      isStudioOverride?: boolean;
      retainSealsOnDown?: boolean;
      inputSource?: ResolvedCastInputSource;
      compiledPlan?: CompiledCastPlan;
      damageScaleOverride?: number;
    },
  ): StartedPrimitiveCast | null {
    const areaScale = Math.max(0.25, adapter.getAreaScale());
    this.activeCastShadowRecordRef = null;

    // Step 1 & 2 of V36 Six Paths same-tick order:
    // ① Record newly cast allowlisted fire ninjutsu -> ② Immediately trigger burst if 6 skills recorded!
    if (!options?.isShadowReplay) {
      this.activeCastShadowRecordRef = this.recordSkillForShadowRecorders(
        adapter,
        skill.id,
        skill.slotKey,
        adapter.player.facing,
        adapter.weaponRules,
        0,
        areaScale,
      );
    }

    let spec: SkillFormSpecV36;
    let appliedMorphIds: string[];
    let replaceSlotSkillId: string | undefined;
    let replaceSlotSkillMap: Readonly<Record<string, string>> | undefined;

    if (adapter.weaponRules >= 36 && options?.compiledPlan) {
      if (!options.compiledPlan.formSpec) {
        this.activeCast = null;
        return null;
      }
      spec = deepClone(options.compiledPlan.formSpec);
      appliedMorphIds = [...options.compiledPlan.appliedPatchIds];
    } else {
      const resolved = resolveSkillFormForCast(
        skill,
        {
          jobId: adapter.jobId,
          weaponSubType: adapter.weaponSubType,
          buffs: adapter.player.buffs,
          getResource: adapter.getResource,
        },
        adapter.weaponRules,
        Boolean(options?.isStudioOverride),
      );
      if (!resolved) {
        this.activeCast = null;
        return null;
      }
      spec = resolved.spec;
      appliedMorphIds = resolved.appliedMorphIds;
      replaceSlotSkillId = resolved.replaceSlotSkillId;
      replaceSlotSkillMap = resolved.replaceSlotSkillMap;
    }

    // Pivot exactly once after validation. The pose, hit test and projectile
    // must use the same facing. Failed starts and old recordings never turn.
    if (this.updatedSkills && adapter.weaponRules >= 36 && skill.id === 'rg_western_fire' &&
        spec.projectile && !options?.isShadowReplay) {
      adapter.player.facing = adapter.player.facing === 1 ? -1 : 1;
    }

    // Release any lingering grab idempotently before replacing activeCast.
    if (this.activeCast && (this.activeCast.grabTargetUid !== null || this.activeCast.grabTargetUids.length > 0)) {
      this.releaseGrab(adapter, 'cast_replaced');
    }

    const castId = this.nextCastId++;
    const frustrationActive = Boolean(options?.frustrationActive);
    const frustrationDamageMult =
      frustrationActive && options?.applyFrustrationDamageBonus !== false ? 1.2 : 1.0;
    const damageScaleOverride = options?.damageScaleOverride ?? 1.0;
    const isShadowReplay = Boolean(options?.isShadowReplay);

    const paramSnapshot: EntityParamSnapshotV36 | undefined =
      adapter.weaponRules >= 36
        ? adapter.captureEntityParamSnapshot?.(skill, {
            damageMode:
              spec.field?.damageMode ??
              spec.projectile?.damageMode ??
              skill.timeline.hits[0]?.damageMode ??
              'magical_percent',
            areaScale,
            poiseScale: 1.0,
            element: spec.field?.element ?? spec.projectile?.element ?? null,
            isShadowReplay,
            damageScaleOverride,
          }) ?? {
            sourceSkillId: skill.id,
            sourceSlotKey: skill.slotKey,
            damageMode:
              spec.field?.damageMode ??
              spec.projectile?.damageMode ??
              skill.timeline.hits[0]?.damageMode ??
              'magical_percent',
            trainingRateSnapshot: 1.0,
            areaScale,
            poiseScale: 1.0,
            elementSnapshot: spec.field?.element ?? spec.projectile?.element ?? null,
            overloadDamageMult: 1.0,
            isShadowReplay,
            damageScaleOverride,
          }
        : undefined;

    const firstRekkaStage = spec.rekka ? spec.rekka.stages[0] : null;
    this.lastCastTick = adapter.tick;
    this.lastCastChargeTicks = 0;

    // Initialize ChargeAimSpec cursor when V36 charge.aim is active.
    const aimSpec = adapter.weaponRules >= 36 ? spec.charge?.aim : undefined;
    const aimEnabled = Boolean(aimSpec && aimSpec.aimMode !== 'none');
    const initCursorX = aimEnabled
      ? this.clampAimCursorX(
          adapter,
          adapter.player.x + adapter.player.facing * aimSpec!.initialOffsetX,
          aimSpec!,
        )
      : adapter.player.x;

    // In composite `charge + channel`, channel stays 'idle' until charge releases!
    const isChargeThenChannel = Boolean(adapter.weaponRules >= 36 && spec.charge && spec.channel);

    const cast: ActiveCastRuntime = {
      castId,
      castTick: adapter.tick,
      skill,
      spec,
      ...(adapter.weaponRules >= 36 && options?.inputSource ? { inputSource: options.inputSource } : {}),
      ...(paramSnapshot ? { paramSnapshot } : {}),
      areaScale,
      effectiveTotalTicks: Math.max(1, effectiveTotalTicks),
      rawTotalTicks: Math.max(1, skill.timeline.totalTicks),
      isShadowReplay,
      damageScaleOverride,
      frustrationActive,
      frustrationDamageMult,
      retainSealsOnDown: Boolean(options?.retainSealsOnDown),
      chargeHolding: Boolean(spec.charge),
      chargeReleased: !spec.charge,
      chargeTicks: 0,
      chargeTierIndex: 0,
      chargeResourceConsumed: false,
      aimActive: aimEnabled,
      aimCursorX: initCursorX,
      aimCursorY: adapter.player.y,
      lockedAimPoints: [],
      staticHitsTierApplied: false,
      scaledStaticHits: null,
      channelChargeDamageMult: 1.0,
      boundChannelFieldId: 0,
      projectileSpawned: false,
      fieldSpawned: false,
      rekkaStageIndex: 0,
      rekkaStageTick: 0,
      rekkaStageHitUids: new Set<number>(),
      rekkaStageHitLanded: false,
      rekkaNextQueued: false,
      rekkaQueuedDir: 0,
      rekkaQueuedYDir: 0,
      rekkaTurnedThisStage: false,
      rekkaCurrentStageSpec: firstRekkaStage,
      ...(spec.rekka?.flower ? {flower:beginFlowerPath(spec.rekka.flower,adapter.player)} : {}),
      // The old data uses tapAttackFires for two different controls. Only a
      // toggled stance (Moving Shot) waits for individual X presses.
      autoChannel: adapter.weaponRules >= 36 && this.updatedSkills &&
        !!spec.channel?.tapAttackFires && spec.channel.sustainMode !== 'toggle',
      channelPhase: spec.channel && !isChargeThenChannel ? 'startup' : 'idle',
      channelTicks: 0,
      channelNextPulseTick: spec.channel && !isChargeThenChannel ? spec.channel.startupTicks : 0,
      channelTapCount: 0,
      channelFinisherFired: false,
      grabPhase: spec.grabSeq ? 'checking' : 'none',
      grabHoldTick: 0,
      grabTargetUid: null,
      grabTargetUids: [],
      grabAnchor: null,
      grabAnchors: {},
      grabReleaseFired: false,
      grabCannonFired: false,
      grabWarpLockEvaluated: false,
    };

    let spawnedFieldId = 0;
    // Instant field spawn for pure field casts OR V36 composite `channel + field(cast_start)`.
    const isChannelWithCastStartField = Boolean(
      adapter.weaponRules >= 36 &&
        spec.channel &&
        spec.field &&
        spec.compositePhases?.some((ph) => ph.phaseKind === 'field' && ph.startTrigger === 'cast_start'),
    );
    if (
      spec.field &&
      (((!spec.charge || (this.revisedCasts && spec.field.behaviorMode==='ez8_countdown_bomb'))
        && !spec.rekka && !spec.channel && !spec.grabSeq) || isChannelWithCastStartField)
    ) {
      spawnedFieldId = this.spawnField(adapter, cast, spec.field);
      cast.fieldSpawned = true;
      if (isChannelWithCastStartField) {
        cast.boundChannelFieldId = spawnedFieldId;
      }
    }

    // V36 SecondaryTriggerSpec arming (strictly separates replay key-prohibition from allowAutoTimedFinishInReplay!).
    if (adapter.weaponRules >= 36 && spec.secondaryTrigger) {
      this.armSecondaryTriggerV36(adapter, cast, spec.secondaryTrigger, spawnedFieldId, -1);
    }

    // Emit initial Rekka stage event on cast start.
    if (spec.rekka && firstRekkaStage) {
      adapter.emitEvent({
        type: 'rekka_stage',
        tick: adapter.tick,
        castId,
        skillId: skill.id,
        slotKey: skill.slotKey,
        x: adapter.player.x,
        y: adapter.player.y,
        z: adapter.player.z,
        facing: adapter.player.facing,
        stageIndex: 0,
        totalStages: spec.rekka.stages.length,
        turned: false,
        vfxType: firstRekkaStage.hit.vfxType,
      });
    }

    const keepStaticHits = adapter.weaponRules >= 36 && keepsTimelineHits(spec);

    this.activeCast = cast;
    return {
      castId,
      spec: spec as unknown as SkillFormSpec,
      appliedMorphIds,
      areaScale,
      delegatesStaticHits: keepStaticHits
        ? false
        : Boolean(
            spec.delegation?.replacesStaticHits ||
              spec.projectile ||
              spec.rekka ||
              spec.channel ||
              spec.grabSeq,
          ),
      delegatesCharge: Boolean(spec.delegation?.replacesLegacyCharge || spec.charge),
      replaceSlotSkillId,
      replaceSlotSkillMap,
    };
  }

  private clampAimCursorX(adapter: SkillPrimitiveEngineAdapter, rawX: number, aim: ChargeAimSpec): number {
    const p = adapter.player;
    const boundA = p.x + p.facing * aim.minOffsetX;
    const boundB = p.x + p.facing * aim.maxOffsetX;
    let lo = Math.max(WALKABLE_X_MIN + 16, Math.min(boundA, boundB));
    let hi = Math.min(adapter.walkXMax - 16, Math.max(boundA, boundB));
    if (aim.clampToViewport && adapter.viewport) {
      lo = Math.max(lo, adapter.viewport.left + 16);
      hi = Math.min(hi, adapter.viewport.right - 16);
    }
    if (lo > hi) return clamp(rawX, WALKABLE_X_MIN + 16, adapter.walkXMax - 16);
    return clamp(rawX, lo, hi);
  }

  private clampAimCursorY(adapter: SkillPrimitiveEngineAdapter, rawY: number, aim: ChargeAimSpec): number {
    const p = adapter.player;
    const lo = Math.max(WALKABLE_Y_MIN + 8, p.y - aim.maxOffsetY);
    const hi = Math.min(WALKABLE_Y_MAX - 8, p.y + aim.maxOffsetY);
    return clamp(rawY, lo, hi);
  }

  private armSecondaryTriggerV36(
    adapter: SkillPrimitiveEngineAdapter,
    cast: Pick<
      ActiveCastRuntime,
      'castId' | 'skill' | 'areaScale' | 'isShadowReplay' | 'paramSnapshot' | 'channelChargeDamageMult'
    >,
    sec: SecondaryTriggerSpec,
    boundEntityId: number,
    boundTargetUid: number,
    armedPos?: { x: number; y: number; facing: Facing },
  ): void {
    // P1-4: Shadow replay NEVER arms key-driven secondary triggers; ONLY allowAutoTimedFinishInReplay auto-finish!
    if (cast.isShadowReplay && !sec.allowAutoTimedFinishInReplay) {
      return;
    }
    // Declarative-only cast_followup_skill descriptors without primitive hit/spec payloads
    // (e.g. CP05 cp05_gunhawk_auto_first_catch handled by Ranger's 3-phase Gunhawk machine) must NOT steal key edges.
    if (sec.effect === 'cast_followup_skill' && !sec.followupHit && !sec.followupSpec) {
      return;
    }
    // Holy Shatter and Sacrifice resolve the interaction on cast. Sheathe
    // transfer belongs to CancelGraph. Do not reserve a second empty key edge.
    if (this.updatedSkills && handledOnCast.has(cast.skill.id)) return;
    const replayAutoOnly = Boolean(cast.isShadowReplay && sec.allowAutoTimedFinishInReplay);
    const x = armedPos?.x ?? adapter.player.x;
    const y = armedPos?.y ?? adapter.player.y;
    const facing = armedPos?.facing ?? adapter.player.facing;

    // Replace existing trigger with same specId & sourceSkillId to avoid stale duplicates (e.g. re-summoning G-Series / kun_h).
    this.pendingSecondaryTriggers = this.pendingSecondaryTriggers.filter(
      (t) => !(t.specId === sec.id && t.sourceSkillId === cast.skill.id && t.isShadowReplay === cast.isShadowReplay),
    );

    // For the three mark skills the spec supplies a multiplier and radius.
    // The selected move's final strike supplies the damage mode and base value.
    const lastHit = cast.skill.timeline.hits.at(-1);
    const armedSpec = this.updatedSkills && contactMarks.has(sec.id) && !sec.followupHit && lastHit
      ? { ...sec, followupHit: { ...lastHit, vfxType: sec.vfxType ?? lastHit.vfxType } } : sec;
    // Fields are stepped on their spawn tick. Resolve a timed burst before
    // the matching field disappears, including when its duration was reduced.
    const lifetime = this.updatedSkills && sec.effect === 'detonate_fields' && sec.autoTriggerOnExpire
      ? this.fields.find(f => f.id === boundEntityId)?.remainingTicks : undefined;
    const expiresIn = lifetime === undefined ? sec.windowTicks[1] : Math.min(sec.windowTicks[1], Math.max(1,lifetime-1));
    const trig: PendingSecondaryTriggerV36 = {
      id: this.nextEntityId++,
      castId: cast.castId,
      specId: sec.id,
      sourceSkillId: cast.skill.id,
      sourceSlotKey: cast.skill.slotKey,
      spec: deepClone(armedSpec),
      armedTick: adapter.tick,
      minTriggerTick: adapter.tick + sec.windowTicks[0],
      expiresTick: adapter.tick + expiresIn,
      remainingTriggers: this.legacyV36Playback && sec.id === THROW_RELOAD_ID ? 2 : sec.maxTriggers ?? 1,
      boundEntityId,
      boundTargetUid,
      armedX: x,
      armedY: y,
      facing,
      areaScale: cast.areaScale,
      isShadowReplay: cast.isShadowReplay,
      replayAutoOnly,
      chargeDamageMult: cast.channelChargeDamageMult ?? 1.0,
      ...(cast.paramSnapshot ? { paramSnapshot: cast.paramSnapshot } : {}),
    };
    this.pendingSecondaryTriggers.push(trig);
  }

  /**
   * V36 (WS-2 §5.1 Step 3): Step all armed SecondaryTriggerSpec channels.
   * Supports off-hand non-interrupting triggers (`allowDuringOtherAction: true`), single-edge single-consumption,
   * skillId identity matching (cross-page & manual safe), and replayAutoOnly timed finish execution.
   */
  public stepSecondaryTriggers(
    adapter: SkillPrimitiveEngineAdapter,
    input: RawInputState,
    intent?: ParsedActionIntent,
    consumedKeys?: Set<string>,
  ): { triggered: boolean; consumedInput: boolean; interruptActiveAction: boolean; bloodSlam?:BloodSlam } {
    if(adapter.weaponRules>=36&&this.detailedCasts&&intent?.skill?.id==='spitfire_claymore'&&
       (intent.type==='skill_quickslot'||intent.type==='skill_command')){
      const mine=this.fields.find(f=>f.spec.dedupeKey==='spitfire_sensor_arc'&&!f.pulsesDelivered&&f.castTick<adapter.tick);
      const key=intent.inputSource?.commandFinalButton??intent.inputSource?.physicalKey;
      if(mine&&(!key||!consumedKeys?.has(key))){
        mine.nextPulseTick=adapter.tick;
        if(key)consumedKeys?.add(key);
        adapter.emitEvent({type:'secondary_trigger',tick:adapter.tick,skillId:mine.sourceSkillId,
          castId:mine.castId,slotKey:mine.sourceSlotKey,entityId:mine.id,x:mine.x,y:mine.y,z:0,facing:mine.facing,
          vfxType:mine.spec.vfxType});
        adapter.onSecondaryTriggerConsumed?.({specId:'spitfire_m18_manual',sourceSkillId:mine.sourceSkillId,
          effect:'detonate_fields',x:mine.x,y:mine.y,facing:mine.facing,text:'阔剑地雷 · 引爆',vfxType:mine.spec.vfxType});
        return {triggered:true,consumedInput:true,interruptActiveAction:false};
      }
    }
    if (adapter.weaponRules < 36 || this.pendingSecondaryTriggers.length === 0) {
      return { triggered: false, consumedInput: false, interruptActiveAction: false };
    }
    this.pendingSecondaryTriggers.sort((a, b) => a.id - b.id);
    const edges = this.lastEdges;
    const p = adapter.player;
    let anyTriggered = false;
    let consumedAnyInput = false;
    let shouldInterrupt = false;
    const remaining: PendingSecondaryTriggerV36[] = [];
    let bloodSlam:BloodSlam|undefined;

    for (const trig of this.pendingSecondaryTriggers) {
      if(trig.spec.blood){
        if(p.hp<=0)continue;
        // Match the resolved skill identity, including page changes and
        // commands. A held R must never become a second press.
        const key=this.matchSecondaryTriggerInput(trig,input,edges,intent,consumedKeys);
        if(key){
          trig.queuedPress=true;
          if(key!=='__intent__')consumedKeys?.add(key);
          anyTriggered=consumedAnyInput=true;
        }
        const ready=p.state==='idle'||p.state==='walk'||p.state==='dash'||
          (p.activeSkill?.id===BLOOD_AWAKENING&&p.activeSkill.bloodSword===0);
        if(adapter.tick<trig.minTriggerTick||(!trig.queuedPress&&adapter.tick<trig.expiresTick)||!ready||p.z>0){
          remaining.push(trig);continue;
        }
        bloodSlam=releaseBloodSword(trig.spec.blood,trig.areaScale);
        this.executeSecondaryTriggerEffect(adapter,trig);
        anyTriggered=shouldInterrupt=true;
        continue;
      }
      if(this.detailedCasts&&trig.specId==='vag_cherry_blossom_burst'){
        const cast=this.activeCast;
        // Interrupted or cleared attacks must never hit the next group.
        if(!cast || cast.castId!==trig.castId || p.hp<=0)continue;
        if(cast.flower&&cast.rekkaStageIndex<2){
          remaining.push(trig);
          continue;
        }
      }
      if(trig.specId==='wm_heart_piercer_rift' && this.activeCast?.castId===trig.castId &&
          this.activeCast.spec.charge && !this.activeCast.chargeReleased && this.activeCast.chargeTicks>0){
        // Start the detonation window after releasing the stance.
        trig.armedTick++;trig.minTriggerTick++;trig.expiresTick++;
      }
      if(this.detailedCasts && trig.specId==='kun_fuma_split'&&this.activeCast?.castId===trig.castId&&
        !this.activeCast.projectileSpawned){
        // A hold before the throw must not consume the recast window.
        remaining.push(trig);continue;
      }
      // Prune trigger whose bound field/projectile has already been destroyed (never before the cast spawns it!).
      if (trig.spec.bindEntityKind === 'field') {
        const pendingSpawn = Boolean(this.activeCast && this.activeCast.castId === trig.castId && !this.activeCast.fieldSpawned);
        const hasBound =
          pendingSpawn ||
          (trig.boundEntityId > 0 && this.fields.some((f) => f.id === trig.boundEntityId && !f.exploded && !f.burstTriggered)) ||
          Boolean(
            trig.spec.bindFieldDedupeKeys?.some((dk) =>
              this.fields.some((f) => f.spec.dedupeKey === dk && !f.exploded && !f.burstTriggered),
            ),
          );
        if (!hasBound) continue;
      } else if (trig.spec.bindEntityKind === 'projectile') {
        const pendingSpawn = Boolean(
          this.activeCast && this.activeCast.castId === trig.castId && !this.activeCast.projectileSpawned,
        );
        const hasProj = pendingSpawn || this.projectiles.some((pr) => pr.castId === trig.castId);
        if (!hasProj && !trig.replayAutoOnly) continue;
      }

      // A slow weapon can still be crossing the target when the real-time
      // input window opens. Preserve the press, but finish the cuts first.
      if(this.detailedCasts&&p.activeSkill?.id===trig.sourceSkillId&&
        (trig.specId==='wm_instant_flash_burst'||trig.specId==='wm_heart_piercer_rift')&&
        (p.rawSkillTick??Infinity)<(p.activeSkill.timeline.hits.at(-1)?.activeTicks[0]??0)){
        if(!trig.replayAutoOnly&&adapter.tick>=trig.minTriggerTick){
          const key=this.matchSecondaryTriggerInput(trig,input,edges,intent,consumedKeys);
          if(key){
            trig.queuedPress=true;
            if(key!=='__intent__')consumedKeys?.add(key);
            anyTriggered=true;
            consumedAnyInput=true;
          }
        }
        remaining.push(trig);
        continue;
      }

      // 1. Expiration check -> autoTriggerOnExpire or replayAutoOnly timed finisher (NEVER consumes player input)
      if (adapter.tick >= trig.expiresTick) {
        if (trig.spec.autoTriggerOnExpire || (trig.replayAutoOnly && trig.spec.allowAutoTimedFinishInReplay)) {
          this.executeSecondaryTriggerEffect(adapter, trig);
          anyTriggered = true;
        }
        continue;
      }

      // Replay-only timed finishers NEVER consume player key presses.
      if (trig.replayAutoOnly) {
        remaining.push(trig);
        continue;
      }

      // 2. Manual trigger check inside [minTriggerTick, expiresTick)
      if (adapter.tick < trig.minTriggerTick || p.hp <= 0) {
        remaining.push(trig);
        continue;
      }
      const inHardCc = p.state === 'downed' || p.state === 'hitstun' || p.state === 'airborne';
      if (!trig.spec.allowDuringOtherAction && inHardCc) {
        remaining.push(trig);
        continue;
      }

      if (this.updatedSkills && contactMarks.has(trig.specId)) {
        if (trig.boundTargetUid < 0) { remaining.push(trig); continue; }
        const marked = adapter.enemies.find(foe => foe.uid === trig.boundTargetUid);
        if (!marked || marked.hp <= 0) continue;
        if (!isTargetAttackable(marked)) { remaining.push(trig); continue; }
      }
      const matchedKey = this.matchSecondaryTriggerInput(trig, input, edges, intent, consumedKeys)
        ?? (trig.queuedPress?'__intent__':null);
      if (!matchedKey) {
        remaining.push(trig);
        continue;
      }

      // Single-edge single-consumption
      if (consumedKeys && matchedKey !== '__intent__') {
        consumedKeys.add(matchedKey);
      }

      // Optional resource consumption
      if (trig.spec.consumeResource && adapter.consumeResource) {
        adapter.consumeResource(trig.spec.consumeResource.key, trig.spec.consumeResource.maxCount);
      }

      this.executeSecondaryTriggerEffect(adapter, trig);
      anyTriggered = true;
      consumedAnyInput = true;
      if (!trig.spec.allowDuringOtherAction) {
        shouldInterrupt = true;
      }

      trig.queuedPress=false;
      trig.remainingTriggers -= 1;
      if (trig.remainingTriggers > 0) {
        if (trig.spec.refreshWindowOnTrigger) {
          trig.armedTick = adapter.tick;
          trig.minTriggerTick = adapter.tick + trig.spec.windowTicks[0];
          trig.expiresTick = adapter.tick + trig.spec.windowTicks[1];
        }
        remaining.push(trig);
      }
    }

    this.pendingSecondaryTriggers = remaining;
    return { triggered: anyTriggered, consumedInput: consumedAnyInput, interruptActiveAction: shouldInterrupt,
      ...(bloodSlam?{bloodSlam}:{}) };
  }

  private matchSecondaryTriggerInput(
    trig: PendingSecondaryTriggerV36,
    _input: RawInputState,
    edges: PrimitiveEdgeSnapshot,
    intent?: ParsedActionIntent,
    consumedKeys?: Set<string>,
  ): string | null {
    const checkKey = (keyKind: SecondaryTriggerKey): string | null => {
      if (keyKind === 'same_slot') {
        if (
          (intent?.type === 'skill_quickslot' || intent?.type === 'skill_command') &&
          intent.skill?.id === trig.sourceSkillId
        ) {
          const pk = intent.inputSource?.commandFinalButton ?? intent.inputSource?.physicalKey;
          if (pk && consumedKeys?.has(pk)) return null;
          return pk ?? '__intent__';
        }
        return null;
      }
      if (keyKind === 'attack') {
        return edges.attack && !consumedKeys?.has('X') ? 'X' : null;
      }
      if (keyKind === 'skill_z') {
        return edges.skillZ && !consumedKeys?.has('Z') ? 'Z' : null;
      }
      if (keyKind === 'space') {
        return edges.space && !consumedKeys?.has('Space') ? 'Space' : null;
      }
      if (keyKind === 'slot_override') {
        if (
          trig.spec.overrideSkillId &&
          (intent?.type === 'skill_quickslot' || intent?.type === 'skill_command') &&
          intent.skill?.id === trig.spec.overrideSkillId
        ) {
          const pk = intent.inputSource?.commandFinalButton ?? intent.inputSource?.physicalKey;
          if (pk && consumedKeys?.has(pk)) return null;
          return pk ?? '__intent__';
        }
        if (trig.spec.overrideSlotKey && isSlotEdge(edges, trig.spec.overrideSlotKey) && !consumedKeys?.has(trig.spec.overrideSlotKey)) {
          return trig.spec.overrideSlotKey;
        }
        return null;
      }
      return null;
    };

    const primary = checkKey(trig.spec.triggerKey);
    if (primary) return primary;
    if (trig.spec.altTriggerKey) {
      return checkKey(trig.spec.altTriggerKey);
    }
    return null;
  }

  private executeSecondaryTriggerEffect(
    adapter: SkillPrimitiveEngineAdapter,
    trig: PendingSecondaryTriggerV36,
  ): void {
    const p = adapter.player;
    const markedCast=trig.specId==='vag_cherry_blossom_burst'&&this.activeCast?.castId===trig.castId
      ?this.activeCast:undefined;
    const path=markedCast?.flower;
    if(markedCast&&path)path.sheathed=markedCast.rekkaStageTick;
    const throwAmmo = !this.legacyV36Playback && trig.spec.id === THROW_RELOAD_ID;
    const sec = throwAmmo && trig.spec.followupHit ? {
      ...trig.spec,
      followupHit: throwAmmoHit(trig.spec.followupHit, trig.remainingTriggers),
      hudHintText: '强化投掷·' + nextAmmo(trig.remainingTriggers).label,
    } : trig.spec;

    let effectX = p.x, effectY = p.y, effectFacing = p.facing;
    switch (sec.effect) {
      case 'blood_slam':
        // The accepted key starts an actor action. Damage belongs to the
        // later landing and field, never to the release notification.
        break;
      case 'detonate_fields': {
        this.detonateUnifiedFields(adapter, trig.sourceSkillId, trig.sourceSlotKey, 1.0, {
          dedupeKeys: sec.bindFieldDedupeKeys,
          radiusOverridePx: sec.detonateRadiusPx,
          damageMultOverride: sec.detonateDamageMult,
          followupHit: this.updatedSkills ? sec.followupHit : undefined,
        });
        break;
      }
      case 'toggle_entity_state': {
        const bound =
          this.fields.find((f) => f.id === trig.boundEntityId) ??
          this.fields.find((f) => sec.bindFieldDedupeKeys?.includes(f.spec.dedupeKey));
        if (bound && bound.spec.behaviorMode === 'g_series_tri_form') {
          this.morphMechanicDroneFieldV36(adapter, bound);
        }
        break;
      }
      case 'replay_burst_all': {
        const recorder =
          this.fields.find((f) => f.id === trig.boundEntityId && f.spec.kind === 'shadow_recorder') ??
          this.fields.find((f) => f.spec.kind === 'shadow_recorder' && !f.burstTriggered);
        if (recorder && !recorder.burstTriggered) {
          this.triggerShadowReplayBurstV36(adapter, recorder);
        }
        break;
      }
      case 'fire_volley': {
        const array = this.projectiles.find(pr => pr.castId === trig.castId && pr.spec.floatingArray);
        if (array?.spec.floatingArray) {
          const point=this.volleyDestination(adapter,array);
          effectX=point.x;effectY=point.y;
        }
        this.fireFloatingArrayVolleyV36(adapter, trig.castId, trig);
        break;
      }
      case 'teleport_to_entity': {
        const field = this.fields.find((f) => f.id === trig.boundEntityId);
        const proj = this.projectiles.find((pr) => pr.castId === trig.castId);
        const target = trig.boundTargetUid >= 0 ? adapter.enemies.find((e) => e.uid === trig.boundTargetUid) : undefined;
        const destX = field?.x ?? proj?.x ?? target?.x ?? trig.armedX;
        const destY = field?.y ?? proj?.y ?? target?.y ?? trig.armedY;
        const swap = !this.legacyV36Playback && field?.spec.dedupeKey === 'iw_phantom';
        if (swap && field) {
          // The phantom trades places with its caster, then resumes independent pursuit.
          field.x = p.x;
          field.y = p.y;
          field.facing = p.facing;
        }
        p.x = clamp(destX + (swap ? 0 : p.facing * (sec.teleportOffsetX ?? 0)), WALKABLE_X_MIN + 16, adapter.walkXMax - 16);
        p.y = clamp(destY, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
        effectX = p.x; effectY = p.y;
        break;
      }
      case 'detonate_mark':
      case 'cast_followup_skill': {
        if(trig.specId==='kun_fuma_split'&&this.detailedCasts){
          const blades=this.projectiles.find(x=>x.castId===trig.castId&&x.spin?.phase==='quartet');
          if(blades?.spin){
            recallBlades(blades,blades.spin);
            effectX=blades.x;effectY=blades.y;
            break;
          }
        }
        const target = trig.boundTargetUid >= 0 ? adapter.enemies.find((e) => e.uid === trig.boundTargetUid) : undefined;
        const proj = this.projectiles.find((pr) => pr.castId === trig.castId);
        const bound = this.updatedSkills && sec.bindEntityKind === 'field'
          ? this.fields.find(f => f.id === trig.boundEntityId) : undefined;
        const cx = throwAmmo ? p.x : target?.x ?? proj?.x ?? bound?.x ?? trig.armedX;
        const cy = throwAmmo ? p.y : target?.y ?? proj?.y ?? bound?.y ?? trig.armedY;
        if (this.updatedSkills && target && trig.specId === 'lr_moonlight_mark') {
          p.x = clamp(target.x - target.facing * (target.hurtboxHalfW + 34), WALKABLE_X_MIN + 12, adapter.walkXMax - 12);
          p.y = clamp(target.y, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
          p.facing = p.x <= target.x ? 1 : -1;
          p.invulnTicks = Math.max(8,p.invulnTicks);
        }
        const facing = throwAmmo || (this.updatedSkills && (target || bound)) ? p.facing : trig.facing;
        effectX = cx; effectY = cy; effectFacing = facing;
        // Detonation spends the bound orb / bloom / thundercloud. Do not
        // leave its passive damage running under a second explosion.
        if (this.updatedSkills && sec.effect === 'detonate_mark' && proj) {
          this.projectiles = this.projectiles.filter(pr => pr.castId !== trig.castId);
        }
        if (bound && (sec.effect === 'detonate_mark' || sec.id === 'asura_thunder_vajra_slam')) {
          this.fields = this.fields.filter(f => f.id !== bound.id);
        }
        const mult = sec.detonateDamageMult ?? 1.0;
        const baseScale =
          (trig.paramSnapshot?.damageScaleOverride ?? 1.0) * (trig.chargeDamageMult ?? 1.0) * mult;
        if (sec.followupHit) {
          const useDirectionalHitbox = sec.detonateRadiusPx === undefined && !target && !proj;
          const box: AABB3D = useDirectionalHitbox
            ? transformSkillHitbox(cx, cy, 0, facing, sec.followupHit.hitbox, 0, trig.areaScale)
            : (() => {
                const rad =
                  (sec.detonateRadiusPx ??
                    Math.max(80, sec.followupHit.hitbox.x[1] - sec.followupHit.hitbox.x[0])) * trig.areaScale;
                return {
                  xMin: cx - rad,
                  xMax: cx + rad,
                  yMin: cy - rad * 0.65,
                  yMax: cy + rad * 0.65,
                  zMin: 0,
                  zMax: Math.max(140, sec.followupHit.hitbox.z[1]),
                };
              })();
          if (this.updatedSkills) {
            effectX = (box.xMin + box.xMax) * .5;
            effectY = (box.yMin + box.yMax) * .5;
            adapter.onActiveHitbox?.(box);
          }
          const burstCount = Math.max(1, Math.floor(sec.followupBurstCount ?? 1));
          const ordered = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
          for (let seg = 0; seg < burstCount; seg++) {
            for (const foe of ordered) {
              if (!isTargetAttackable(foe)) continue;
              const hurt = buildHurtbox(foe.x, foe.y, foe.z, foe.state, foe.hurtboxHalfW, foe.hurtboxHalfY, foe.hurtboxHeight);
              // A sheathing cut follows the crossed enemies. Someone entering
              // the area between the dash and the finish was never marked.
              if(path ? !path.marks.has(foe.uid) : !aabbOverlap3D(box, hurt)) continue;
              const outcome=adapter.resolvePrimitiveHit({
                castId: trig.castId,
                castTick: trig.armedTick,
                sourceSkillId: trig.sourceSkillId,
                sourceSlotKey: trig.sourceSlotKey,
                targetUid: foe.uid,
                hit: sec.followupHit,
                worldBox: box,
                contact: hitContact(box, hurt, facing),
                facing,
                element: trig.paramSnapshot?.elementSnapshot ?? null,
                paramSnapshot: trig.paramSnapshot,
                damageScaleOverride: baseScale,
                poiseMult: 1.0,
                isPrimaryDirect: !trig.isShadowReplay && seg === 0,
                isGrabCannon: false,
                isProjectile: false,
                isFieldPulse: false,
                isShadowReplay: trig.isShadowReplay,
                label: sec.hudHintText,
              });
              if(path&&markedCast&&outcome.landed){
                markedCast.rekkaStageHitLanded=true;
                this.notifyPrimaryContactOnce(adapter,markedCast,foe.uid,hitContact(box,hurt,facing));
              }
            }
          }
        }
        if (sec.followupSpec?.projectile) {
          const fakeSkill: SkillDefinition = adapter.lookupSkillById?.(trig.sourceSkillId) ?? {
            id: trig.sourceSkillId,
            canonicalRefId: trig.sourceSkillId,
            name: sec.hudHintText ?? trig.sourceSkillId,
            slotKey: trig.sourceSlotKey,
            unlockLevel: 1,
            spCost: 0,
            cubeCost: 0,
            mpCostBase: 0,
            cooldownSec: 0,
            command: [],
            scalingMode: 'fixed',
            isBasicTraining: false,
            cancelFromBasicWindowTicks: null,
            allowsBasicCancelOutTicks: null,
            isGrab: false,
            buffEffect: null,
            timeline: { totalTicks: 10, superArmorTicks: null, invulnTicks: null, dashVelocityX: 0, hits: [] },
          };
          const syntheticCast: ActiveCastRuntime = {
            castId: trig.castId,
            castTick: trig.armedTick,
            skill: fakeSkill,
            spec: { projectile: deepClone(sec.followupSpec.projectile) },
            paramSnapshot: trig.paramSnapshot,
            areaScale: trig.areaScale,
            effectiveTotalTicks: 10,
            rawTotalTicks: 10,
            isShadowReplay: trig.isShadowReplay,
            damageScaleOverride: baseScale,
            frustrationActive: false,
            frustrationDamageMult: 1.0,
            retainSealsOnDown: false,
            chargeHolding: false,
            chargeReleased: true,
            chargeTicks: 0,
            chargeTierIndex: 0,
            chargeResourceConsumed: false,
            aimActive: false,
            aimCursorX: cx,
            aimCursorY: cy,
            lockedAimPoints: [{ x: cx, y: cy }],
            staticHitsTierApplied: false,
            scaledStaticHits: null,
            channelChargeDamageMult: 1.0,
            boundChannelFieldId: 0,
            projectileSpawned: false,
            fieldSpawned: false,
            rekkaStageIndex: 0,
            rekkaStageTick: 0,
            rekkaStageHitUids: new Set(),
            rekkaStageHitLanded: false,
            rekkaNextQueued: false,
            rekkaQueuedDir: 0,
            rekkaQueuedYDir: 0,
            rekkaTurnedThisStage: false,
            rekkaCurrentStageSpec: null,
            channelPhase: 'idle',
            channelTicks: 0,
            channelNextPulseTick: 0,
            channelTapCount: 0,
            channelFinisherFired: false,
            grabPhase: 'none',
            grabHoldTick: 0,
            grabTargetUid: null,
            grabTargetUids: [],
            grabAnchor: null,
            grabAnchors: {},
            grabReleaseFired: false,
            grabCannonFired: false,
            grabWarpLockEvaluated: false,
          };
          this.spawnProjectileFromCast(adapter, syntheticCast, emptyRawInput(), { x: cx, y: cy });
        }
        break;
      }
    }

    adapter.emitEvent({
      type: 'secondary_trigger',
      tick: adapter.tick,
      castId: trig.castId,
      skillId: trig.sourceSkillId,
      slotKey: trig.sourceSlotKey,
      entityId: trig.boundEntityId || trig.id,
      x: p.x,
      y: p.y,
      z: p.z,
      facing: p.facing,
      vfxType: sec.vfxType,
      text: sec.hudHintText ?? sec.id,
    });
    adapter.onSecondaryTriggerConsumed?.({
      specId: trig.specId,
      sourceSkillId: trig.sourceSkillId,
      effect: sec.effect,
      x: this.updatedSkills ? effectX : p.x,
      y: this.updatedSkills ? effectY : p.y,
      facing: effectFacing,
      text: sec.hudHintText,
      vfxType: throwAmmo && this.updatedSkills
        ? ['throw_net','throw_brick','throw_needles'][trig.remainingTriggers-1] ?? sec.vfxType
        : sec.vfxType,
    });
  }

  /** Step active cast state machine (Charge / Rekka / Channel / GrabSeq / V36 CompositePhases). */
  public stepActiveCast(
    adapter: SkillPrimitiveEngineAdapter,
    input: RawInputState,
    rawTick: number,
    recastSkillId?: string,
  ): ActiveCastStepResult {
    const cast = this.activeCast;
    if (!cast) {
      return {
        handled: false,
        finished: false,
        holdClock: false,
        inCancelOutWindow: false,
        superArmorActive: false,
        skipLegacyHits: false,
        skipLegacyDash: false,
      };
    }

    const { spec } = cast;

    // V36 Combo 3: `charge + channel(on_charge_release)` -> hold charge first, then transition into channel!
    if (adapter.weaponRules >= 36 && spec.charge && spec.channel) {
      if (!cast.chargeReleased) {
        const holdRes = this.stepChargeHoldOnlyV36(adapter, cast, input, rawTick);
        if (cast.chargeReleased) {
          const tier = spec.charge.tiers[cast.chargeTierIndex];
          cast.channelChargeDamageMult = tier ? tier.damageMult : 1.0;
          if(this.revisedCasts&&cast.skill.id==='el_arctic_burst'&&tier){
            for(const h of [spec.channel.loopHit,spec.channel.finisherHit]){
              if(!h)continue;
              const x=150,w=(h.hitbox.x[1]-h.hitbox.x[0])*.5*tier.scaleX;
              h.hitbox={...h.hitbox,x:[x-w,x+w],y:[-121*tier.scaleY,121*tier.scaleY]};
            }
            if(cast.chargeTierIndex===2&&spec.channel.finisherHit)
              spec.channel.finisherHit.statusInflict={type:'slow',chance:1,basePower:0,durationTicks:180};
          }
          if(this.revisedCasts && adapter.weaponRules>=36 && cast.skill.id==='sm_w'){
            setChargeRhythm(spec.channel,cast.chargeTierIndex);
          }
          cast.channelPhase = spec.channel.startupTicks > 0 ? 'startup' : 'loop';
          cast.channelTicks = 0;
          cast.channelNextPulseTick = 1;
        }
        return holdRes;
      }
      return this.stepChannelCast(adapter, cast, input, recastSkillId);
    }

    if (spec.rekka) return this.stepRekkaCast(adapter, cast, input, recastSkillId);
    if (spec.channel) return this.stepChannelCast(adapter, cast, input, recastSkillId);
    if (spec.grabSeq) return this.stepGrabCast(adapter, cast, rawTick,input);
    if (spec.charge || spec.projectile) return this.stepChargeAndProjectileCast(adapter, cast, input, rawTick);

    return {
      handled: false,
      finished: false,
      holdClock: false,
      inCancelOutWindow: false,
      superArmorActive: false,
      skipLegacyHits: false,
      skipLegacyDash: false,
    };
  }

  private stepChargeHoldOnlyV36(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    input: RawInputState,
    rawTick: number,
  ): ActiveCastStepResult {
    const charge = cast.spec.charge!;
    let holdClock = false;
    const holdPoint = cast.frustrationActive
      ? Math.max(1, charge.holdAtRawTick - 3)
      : charge.holdAtRawTick;
    const holdingKey = isSlotDown(input, this.getTrackedKey(adapter, cast));

    if (rawTick >= holdPoint) {
      if (holdingKey) {
        this.advanceChargeHoldTick(adapter, cast, charge, input);
        if (charge.autoReleaseOnMax && cast.chargeTicks >= charge.maxTicks) {
          this.finalizeChargeReleaseV36(adapter, cast);
          holdClock = false;
        } else {
          holdClock = true;
        }
      } else {
        this.finalizeChargeReleaseV36(adapter, cast);
      }
    }
    return {
      handled: true,
      finished: false,
      holdClock,
      inCancelOutWindow: false,
      superArmorActive: false,
      skipLegacyHits: true,
      skipLegacyDash: false,
    };
  }

  private advanceChargeHoldTick(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    charge: ChargeTierSpecV36,
    input: RawInputState,
  ): void {
    const p = adapter.player;
    if (cast.chargeTicks < charge.maxTicks) {
      cast.chargeTicks += 1;
      // The bomb is immediately available for manual detonation. A held
      // button adjusts only the fuse(s) placed by this cast. A tap leaves
      // the initial fuse untouched, including Mechanical Improvement.
      if(this.revisedCasts && cast.spec.field?.behaviorMode==='ez8_countdown_bomb'){
        const cap=cast.skill.id==='mechanic_s'?144:120;
        for(const field of this.fields){
          if(field.castId!==cast.castId || field.detonateTarget || field.exploded)continue;
          field.fuseAtStart??=field.countdownRemainingTicks+field.ageTicks;
          const base=field.fuseAtStart;
          field.countdownRemainingTicks=base+Math.round((cap-base)*cast.chargeTicks/charge.maxTicks);
        }
      }
      if(this.detailedCasts&&cast.skill.id==='sm_hurricane_blade'&&cast.spec.field?.lastPulse&&
          cast.chargeTicks%3===0&&cast.chargeTicks<=30){
        const f=cast.spec.field;
        const edge:SkillHitEvent={...f.lastPulse!,hitbox:{x:[-55,215],y:[-87,87],z:[0,160]},
          percentValue:f.perPulsePercent??0,fixedValue:f.perPulseFixed??0,basePoiseDamage:f.perPulsePoise??0,
          hitstopMult:.12,launch:{x:0,y:0,z:0},statusInflict:null};
        this.executeDirectSkillHit(adapter,cast,edge,cast.damageScaleOverride,1,false);
      }
      if(this.revisedCasts && adapter.weaponRules>=36 && cast.skill.id==='voy_moon_shield_E')
        p.invulnTicks=Math.max(p.invulnTicks,2);
      this.lastCastTick = cast.castTick;
      this.lastCastChargeTicks = cast.chargeTicks;
      const newTierIdx = this.computeChargeTierIndex(charge, cast.chargeTicks);
      if (newTierIdx > cast.chargeTierIndex) {
        cast.chargeTierIndex = newTierIdx;
        const tier = charge.tiers[newTierIdx];
        adapter.emitEvent({
          type: 'charge_tier_up',
          tick: adapter.tick,
          castId: cast.castId,
          skillId: cast.skill.id,
          slotKey: cast.skill.slotKey,
          x: p.x,
          y: p.y,
          z: p.z,
          facing: p.facing,
          tierIndex: newTierIdx,
          tierId: tier.tierId,
          vfxType: charge.chargeVfxType,
          text: tier.cueTag && caption(tier.cueTag),
        });
      }
    }
    // V36 ChargeAimSpec cursor adjustment (pure direction input + FIXED_DT, zero RNG!).
    if (adapter.weaponRules >= 36 && charge.aim && charge.aim.aimMode !== 'none') {
      cast.aimActive = true;
      const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const dy = charge.aim.aimMode === 'xy_reticle' ? (input.down ? 1 : 0) - (input.up ? 1 : 0) : 0;
      if (dx !== 0) {
        cast.aimCursorX = this.clampAimCursorX(
          adapter,
          cast.aimCursorX + dx * charge.aim.cursorSpeedPxPerSec * FIXED_DT,
          charge.aim,
        );
      }
      if (dy !== 0) {
        cast.aimCursorY = this.clampAimCursorY(
          adapter,
          cast.aimCursorY + dy * charge.aim.cursorSpeedPxPerSec * 0.66 * FIXED_DT,
          charge.aim,
        );
      }
    } else if (charge.moveSpeedMult > 0 && !p.immobilized) {
      const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (dx !== 0) {
        const speed = (p.moveSpeedPxPerSec ?? 220) * charge.moveSpeedMult;
        p.x = clamp(p.x + dx * speed * FIXED_DT, WALKABLE_X_MIN, adapter.walkXMax);
      }
    }
  }

  private finalizeChargeReleaseV36(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
  ): void {
    cast.chargeReleased = true;
    cast.chargeHolding = false;
    if (cast.aimActive) {
      cast.aimActive = false;
      cast.lockedAimPoints = [{ x: cast.aimCursorX, y: cast.aimCursorY }];
    }
    // Update Six Paths recorded entry with final released chargeTierIndex & areaScale (P1-4).
    if (this.activeCastShadowRecordRef && this.activeCastShadowRecordRef.skillId === cast.skill.id) {
      this.activeCastShadowRecordRef.chargeTierIndex = cast.chargeTierIndex;
      this.activeCastShadowRecordRef.areaScale = cast.areaScale;
    }
    // Propagate released charge tier multiplier onto active cast & any pending SecondaryTriggerSpec (e.g. Kunoichi Fuma 6-seal x1.25).
    const charge = cast.spec.charge;
    if (adapter.weaponRules >= 36 && charge) {
      const releasedTier = charge.tiers[cast.chargeTierIndex];
      const releasedMult = releasedTier?.damageMult ?? 1.0;
      cast.channelChargeDamageMult = releasedMult;
      for (const trig of this.pendingSecondaryTriggers) {
        if (trig.castId === cast.castId) {
          trig.chargeDamageMult = releasedMult;
        }
      }
    }
    // Static melee charge write-back (WS-2 §1.2 item 2): deep-clone cast-local hits once, NEVER mutate template!
    if (
      adapter.weaponRules >= 36 &&
      charge &&
      !cast.staticHitsTierApplied &&
      (charge.applyTierToStaticHits ||
        (!cast.spec.projectile && !cast.spec.field && !cast.spec.channel && cast.skill.timeline.hits.length > 0))
    ) {
      const tier = charge.tiers[cast.chargeTierIndex];
      const aimShiftX =
        cast.lockedAimPoints.length > 0 && charge.aim
          ? (cast.lockedAimPoints[0]!.x - adapter.player.x) * adapter.player.facing - charge.aim.initialOffsetX
          : 0;
      const aimShiftY =
        cast.lockedAimPoints.length > 0 ? cast.lockedAimPoints[0]!.y - adapter.player.y : 0;
      const dmgMult = tier?.damageMult ?? 1.0;
      const scaleX = tier?.scaleX ?? 1.0;
      const scaleY = tier?.scaleY ?? 1.0;
      cast.scaledStaticHits = cast.skill.timeline.hits.map((h) => ({
        ...h,
        activeTicks: [...h.activeTicks] as [number, number],
        hitbox: {
          x: [Math.round(h.hitbox.x[0] * scaleX + aimShiftX), Math.round(h.hitbox.x[1] * scaleX + aimShiftX)] as [number, number],
          y: [Math.round(h.hitbox.y[0] * scaleY + aimShiftY), Math.round(h.hitbox.y[1] * scaleY + aimShiftY)] as [number, number],
          z: [...h.hitbox.z] as [number, number],
        },
        percentValue: Math.round(h.percentValue * dmgMult),
        fixedValue: Math.round(h.fixedValue * dmgMult),
        launch: { ...h.launch },
        statusInflict: h.statusInflict ? { ...h.statusInflict } : null,
      }));
      cast.staticHitsTierApplied = true;
    }
  }

  private getTrackedKey(adapter: SkillPrimitiveEngineAdapter, cast: ActiveCastRuntime): string {
    if (adapter.weaponRules >= 36 && cast.inputSource) {
      return getHoldTrackingKey(cast.inputSource, cast.skill.slotKey);
    }
    return cast.skill.slotKey;
  }

  private stepChargeAndProjectileCast(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    input: RawInputState,
    rawTick: number,
  ): ActiveCastStepResult {
    const charge = cast.spec.charge;
    let holdClock = false;

    if (charge && !cast.chargeReleased) {
      const holdPoint = cast.frustrationActive
        ? Math.max(1, charge.holdAtRawTick - 3)
        : charge.holdAtRawTick;
      const holdingKey = isSlotDown(input, this.getTrackedKey(adapter, cast));

      if (rawTick >= holdPoint) {
        if (holdingKey) {
          this.advanceChargeHoldTick(adapter, cast, charge, input);
          if (charge.autoReleaseOnMax && cast.chargeTicks >= charge.maxTicks) {
            this.finalizeChargeReleaseV36(adapter, cast);
            holdClock = false;
          } else {
            holdClock = true;
          }
        } else {
          this.finalizeChargeReleaseV36(adapter, cast);
        }
      }
    }

    const keepStaticHits = adapter.weaponRules >= 36 && keepsTimelineHits(cast.spec);

    if (cast.chargeReleased && cast.spec.projectile && !cast.projectileSpawned) {
      const spawnTick = cast.spec.projectile.spawnAtRawTick ?? 6;
      const effectiveSpawnTick = cast.frustrationActive ? Math.max(1, spawnTick - 4) : spawnTick;
      const deferForStaticCombo =
        keepStaticHits &&
        cast.spec.projectile.spawnAtRawTick !== undefined &&
        cast.spec.projectile.spawnAtRawTick > (charge?.holdAtRawTick ?? 0);
      if(cast.spec.projectile.salvo){
        const round=cast.roundsFired??0;
        if(rawTick >= effectiveSpawnTick + round * (cast.spec.projectile.salvoPeriod??9)){
          const projectile=volleyRound(cast.spec.projectile,round);
          if(cast.skill.id==='vag_h'){
            const tight=(Number(input.right)-Number(input.left))*adapter.player.facing>0;
            projectile.laneSpeed=(round-4.5)*(tight?5:38);
          }
          this.spawnProjectileFromCast(adapter,{...cast,spec:{...cast.spec,projectile}},input);
          cast.roundsFired=round+1;
          cast.projectileSpawned=cast.roundsFired>=cast.spec.projectile.salvo;
        }
      }else if (rawTick >= effectiveSpawnTick || (!deferForStaticCombo && charge && cast.chargeTicks > 0)) {
        this.spawnProjectileFromCast(adapter, cast, input);
        cast.projectileSpawned = true;
      }
    }

    if (cast.chargeReleased && cast.spec.field && !cast.fieldSpawned) {
      const tier = charge ? charge.tiers[cast.chargeTierIndex] : undefined;
      const tierDmgMult = tier ? tier.damageMult : 1.0;
      const tierScale = tier ? tier.scaleX : 1.0;
      const scaledFieldSpec: UnifiedFieldSpecV36 =
        tier && (tierDmgMult !== 1.0 || tierScale !== 1.0)
          ? {
              ...cast.spec.field,
              ...(cast.spec.field.lastPulse ? {lastPulse:{
                ...cast.spec.field.lastPulse,
                percentValue:Math.round(cast.spec.field.lastPulse.percentValue*tierDmgMult),
                fixedValue:Math.round(cast.spec.field.lastPulse.fixedValue*tierDmgMult),
              }}:{}),
              radiusPx: Math.round(cast.spec.field.radiusPx * tierScale),
              perPulsePercent: cast.spec.field.perPulsePercent
                ? Math.round(cast.spec.field.perPulsePercent * tierDmgMult)
                : cast.spec.field.perPulsePercent,
              perPulseFixed: cast.spec.field.perPulseFixed
                ? Math.round(cast.spec.field.perPulseFixed * tierDmgMult)
                : cast.spec.field.perPulseFixed,
            }
          : cast.spec.field;
      this.spawnField(adapter, cast, scaledFieldSpec);
      cast.fieldSpawned = true;
    }

    const done =
      cast.chargeReleased &&
      (!cast.spec.projectile || cast.projectileSpawned) &&
      (!cast.spec.field || cast.fieldSpawned) &&
      rawTick >= cast.rawTotalTicks;
    if (done) {
      this.activeCast = null;
      this.activeCastShadowRecordRef = null;
    }

    return {
      handled: true,
      finished: done,
      holdClock,
      inCancelOutWindow: false,
      superArmorActive: false,
      skipLegacyHits: keepStaticHits ? !cast.chargeReleased : Boolean(cast.spec.projectile || (charge && !cast.chargeReleased)),
      skipLegacyDash: false,
    };
  }

  private computeChargeTierIndex(charge: ChargeTierSpec | ChargeTierSpecV36, ticks: number): number {
    let idx = 0;
    for (let i = 1; i < charge.tiers.length; i++) {
      if (ticks >= charge.tiers[i].minTicks) idx = i;
    }
    return idx;
  }

  private spawnProjectileFromCast(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    input: RawInputState,
    originOverride?: { x: number; y: number },
  ): void {
    const p = adapter.player;
    const baseProj = cast.spec.projectile!;
    const charge = cast.spec.charge;
    const tier = charge ? charge.tiers[cast.chargeTierIndex] : undefined;

    const merged: ProjectileWaveSpecV36 = tier?.overrideProjectile
      ? { ...baseProj, ...tier.overrideProjectile }
      : { ...baseProj };

    if(this.detailedCasts&&cast.skill.id==='crusader_e'&&(p.facing===1?input.right:input.left))
      merged.spawnOffsetX+=142;
    if(merged.vfxType==='lotus_palm'){
      const aim=cast.lockedAimPoints[0],forward=p.facing===1?input.right:input.left;
      merged.maxDistancePx=input.up?400:forward?292:aim?clamp((aim.x-p.x)*p.facing,160,400):160;
    }
    // Handle optional resource consumption (e.g. Asura H max tier consumes up to 2 seals; W Down+W keeps 2).
    let consumedUnits = 0;
    if (tier?.consumeResource && !cast.chargeResourceConsumed && adapter.getResource && adapter.consumeResource) {
      cast.chargeResourceConsumed = true;
      const have = adapter.getResource(tier.consumeResource.key);
      let keep = 0;
      if (
        charge?.retainOnDownHeld &&
        (input.down || cast.retainSealsOnDown) &&
        charge.retainOnDownHeld.resourceKey === tier.consumeResource.key
      ) {
        keep = Math.min(have, charge.retainOnDownHeld.keepMax);
      }
      const spendable = Math.max(0, Math.min(tier.consumeResource.maxCount, have - keep));
      if (spendable > 0) {
        consumedUnits = adapter.consumeResource(tier.consumeResource.key, spendable);
      }
    }

    const bonusDmgMult =
      1 + consumedUnits * (tier?.consumeResource?.bonusDamagePctPerUnit ?? 0);
    const bonusScaleY =
      1 + consumedUnits * (tier?.consumeResource?.bonusScaleYPerUnit ?? 0);
    const bonusRangePx =
      consumedUnits * (tier?.consumeResource?.bonusRangePerUnit ?? 0);

    // Apply tier damage scaling ONLY when tier didn't already supply an explicit pre-budgeted perHitFixed/perHitPercent.
    const tierDmgMult =
      tier && !tier.overrideProjectile?.perHitFixed && !tier.overrideProjectile?.perHitPercent
        ? tier.damageMult
        : 1.0;
    const finalDmgMult = tierDmgMult * bonusDmgMult * cast.frustrationDamageMult;
    merged.perHitPercent = Math.round(merged.perHitPercent * finalDmgMult);
    merged.perHitFixed = Math.round(merged.perHitFixed * finalDmgMult);

    // ADR-4: Capture areaScale ONCE at spawn; never re-multiply during flight or render.
    const areaScale = cast.areaScale;
    const tierScaleX = tier && tier.overrideProjectile?.halfW === undefined ? tier.scaleX : 1.0;
    const tierScaleY = tier && tier.overrideProjectile?.halfY === undefined ? tier.scaleY : 1.0;
    const scaledHalfW = merged.halfW * tierScaleX * areaScale;
    const scaledHalfY = merged.halfY * tierScaleY * bonusScaleY * areaScale;
    const scaledHeight = merged.height * areaScale;
    const scaledMaxDist = (merged.maxDistancePx + bonusRangePx) * areaScale;
    let scaledLifeTicks = Math.max(
      merged.lifeTicks,
      Math.ceil(merged.lifeTicks * Math.max(1, areaScale)),
    );
    if (
      merged.shape !== 'ground_column_chain' &&
      merged.shape !== 'falling_barrage' &&
      merged.shape !== 'floating_array' &&
      merged.speedX > 0
    ) {
      const baseTravelTicks = computeProjectileTravelTicks(
        merged.speedX,
        merged.accelX,
        merged.minSpeedX,
        merged.maxDistancePx,
      );
      if (merged.lifeTicks >= baseTravelTicks) {
        const scaledTravelTicks = computeProjectileTravelTicks(
          merged.speedX,
          merged.accelX,
          merged.minSpeedX,
          scaledMaxDist,
        );
        scaledLifeTicks = Math.max(scaledLifeTicks, scaledTravelTicks + 4);
      }
    }

    const overloadSnap =
      adapter.weaponRules >= 36 ? adapter.getCastOverloadSnapshot?.(cast.skill.id) ?? null : null;

    // A single aimed quantum bomb lands on the cursor. It must neither slide
    // across targets like a laser nor roll random offsets like cluster shells.
    if (adapter.weaponRules >= 36 && this.updatedSkills && cast.skill.id === 'launcher_q') {
      merged.shape = 'falling_barrage';
      merged.fallingBarrage = {
        waveCount:1, projectilesPerWave:1, waveIntervalTicks:1, zoneOffsetX:240,
        zoneHalfW:0, zoneHalfY:0, spawnZ:280, fallVz:1400, pattern:'point',
        impactRadiusPx:Math.round(merged.halfW * tierScaleX), shadowLeadTicks:3,
        detachedFromCaster:true, maxHitsPerTargetAcrossWaves:1,
      };
    }
    // V36 Shape 1: falling_barrage (multi-wave rng.combat rain with cross-wave per-target hit cap!)
    if (adapter.weaponRules >= 36 && merged.shape === 'falling_barrage' && merged.fallingBarrage) {
      const fb = merged.fallingBarrage;
      const aimPt = cast.lockedAimPoints[0];
      const baseX = originOverride?.x ?? p.x;
      const baseY = originOverride?.y ?? p.y;
      const zoneCenterX = aimPt
        ? aimPt.x
        : clamp(baseX + p.facing * fb.zoneOffsetX, WALKABLE_X_MIN + 24, adapter.walkXMax - 24);
      const zoneCenterY = aimPt
        ? aimPt.y
        : clamp(baseY, WALKABLE_Y_MIN + 12, WALKABLE_Y_MAX - 12);
      const scaledSpec: ProjectileWaveSpecV36 = {
        ...merged,
        halfW: scaledHalfW,
        halfY: scaledHalfY,
        height: scaledHeight,
      };
      // Wave 0 spawns immediately; waves 1..waveCount-1 enqueue deterministically.
      this.spawnFallingBarrageWaveV36(
        adapter,
        {
          castId: cast.castId,
          castTick: cast.castTick,
          waveIndex: 0,
          sourceSkillId: cast.skill.id,
          sourceSlotKey: cast.skill.slotKey,
          isShadowReplay: cast.isShadowReplay,
          spec: scaledSpec,
          tierIndex: cast.chargeTierIndex,
          areaScale,
          facing: p.facing,
          zoneCenterX,
          zoneCenterY,
          overloadSnap,
          paramSnapshot: cast.paramSnapshot,
          damageScaleOverride: cast.damageScaleOverride,
        },
      );
      for (let w = 1; w < fb.waveCount; w++) {
        this.pendingBarrageWaves.push({
          id: this.nextEntityId++,
          spawnAtTick: adapter.tick + w * fb.waveIntervalTicks,
          castId: cast.castId,
          castTick: cast.castTick,
          waveIndex: w,
          sourceSkillId: cast.skill.id,
          sourceSlotKey: cast.skill.slotKey,
          isShadowReplay: cast.isShadowReplay,
          spec: scaledSpec,
          tierIndex: cast.chargeTierIndex,
          areaScale,
          facing: p.facing,
          zoneCenterX,
          zoneCenterY,
          ...(overloadSnap
            ? {
                elementSnapshot: overloadSnap.elementSnapshot,
                overloadDamageMult: overloadSnap.overloadDamageMult,
                overloadDefPenPct: overloadSnap.overloadDefPenPct,
              }
            : {}),
          ...(cast.paramSnapshot ? { paramSnapshot: cast.paramSnapshot } : {}),
          damageScaleOverride: cast.damageScaleOverride,
        });
      }
      return;
    }

    // V36 Shape 2: floating_array (orbiting hovering sword array firing homing blades + secondary volley!)
    if (adapter.weaponRules >= 36 && merged.shape === 'floating_array' && merged.floatingArray) {
      const fa = merged.floatingArray;
      const baseX = originOverride?.x ?? p.x;
      const baseY = originOverride?.y ?? p.y;
      for (let i = 0; i < fa.bladeCount; i++) {
        const pos = this.computeFloatingArrayOrbitPos(baseX, baseY, p.z, p.facing, fa, i, 0, adapter.walkXMax);
        this.pushProjectileEntity(
          adapter,
          cast,
          merged,
          {
            x: pos.x,
            y: pos.y,
            z: pos.z,
            halfW: scaledHalfW,
            halfY: scaledHalfY,
            height: scaledHeight,
            maxDistancePx: Math.max(scaledMaxDist, fa.homingRangePx),
            lifeTicks: merged.lifeTicks,
            columnIndex: i,
            columnCount: fa.bladeCount,
            arraySlotIndex: i,
            arrayPhase: 'orbiting',
            arrayNextFireAgeTick: fa.autoFireIntervalTicks,
          },
          overloadSnap,
        );
      }
      return;
    }

    if (merged.shape === 'ground_column_chain') {
      const count = merged.chainCount ?? 1;
      const stepPx = merged.columnHitLimit ? (merged.chainStepPx??90)*areaScale
        : (merged.chainStepPx ?? 90) + merged.halfW * Math.max(0, areaScale - 1);
      const interval = merged.chainIntervalTicks ?? 4;
      const originX = originOverride?.x ?? p.x;
      const originY = originOverride?.y ?? p.y;
      for (let i = 0; i < count; i++) {
        const colX = clamp(
          originX + p.facing * (merged.spawnOffsetX + i * stepPx),
          WALKABLE_X_MIN,
          adapter.walkXMax,
        );
        if (i === 0) {
          this.pushProjectileEntity(
            adapter,
            cast,
            merged,
            {
              x: colX,
              y: originY,
              z: merged.spawnZ,
              halfW: scaledHalfW,
              halfY: scaledHalfY,
              height: scaledHeight,
              maxDistancePx: scaledMaxDist,
              lifeTicks: merged.lifeTicks,
              columnIndex: 0,
              columnCount: count,
            },
            overloadSnap,
          );
        } else {
          this.pendingColumns.push({
            id: this.nextEntityId++,
            spawnAtTick: adapter.tick + i * interval,
            castId: cast.castId,
            castTick: cast.castTick,
            sourceSkillId: cast.skill.id,
            sourceSlotKey: cast.skill.slotKey,
            isShadowReplay: cast.isShadowReplay,
            spec: { ...merged, halfW: scaledHalfW, halfY: scaledHalfY, height: scaledHeight },
            tierIndex: cast.chargeTierIndex,
            areaScale,
            facing: p.facing,
            x: colX,
            y: originY,
            z: merged.spawnZ,
            columnIndex: i,
            columnCount: count,
            ...(overloadSnap
              ? {
                  elementSnapshot: overloadSnap.elementSnapshot,
                  overloadDamageMult: overloadSnap.overloadDamageMult,
                  overloadDefPenPct: overloadSnap.overloadDefPenPct,
                }
              : {}),
            ...(cast.paramSnapshot ? { paramSnapshot: cast.paramSnapshot } : {}),
            damageScaleOverride: cast.damageScaleOverride,
          });
        }
      }
      return;
    }

    const originX = originOverride?.x ?? p.x;
    const originY = originOverride?.y ?? p.y;
    const aimPt = cast.lockedAimPoints[0];
    const startX = aimPt
      ? clamp(aimPt.x, WALKABLE_X_MIN, adapter.walkXMax)
      : clamp(originX + p.facing * merged.spawnOffsetX, WALKABLE_X_MIN, adapter.walkXMax);
    const startY = aimPt ? clamp(aimPt.y, WALKABLE_Y_MIN, WALKABLE_Y_MAX) : originY;
    this.pushProjectileEntity(
      adapter,
      cast,
      merged,
      {
        x: startX,
        y: startY,
        z: merged.spawnZ,
        halfW: scaledHalfW,
        halfY: scaledHalfY,
        height: scaledHeight,
        maxDistancePx: scaledMaxDist,
        lifeTicks: scaledLifeTicks,
        columnIndex: 0,
        columnCount: 1,
      },
      overloadSnap,
    );
  }

  private computeFloatingArrayOrbitPos(
    hostX: number,
    hostY: number,
    hostZ: number,
    facing: Facing,
    fa: FloatingArraySpec,
    slotIndex: number,
    ageTicks: number,
    walkXMax: number,
  ): { x: number; y: number; z: number } {
    const count = Math.max(1, fa.bladeCount);
    const frac = slotIndex / count;
    let dx = 0;
    let dy = 0;
    let dz = fa.hoverZ;
    if (fa.formation === 'arc_overhead') {
      const angle = -Math.PI * 0.8 + frac * Math.PI * 0.6 + Math.sin(ageTicks * 0.06) * 0.08;
      dx = Math.cos(angle) * fa.orbitRadiusX * facing;
      dy = Math.sin(angle) * fa.orbitRadiusY * 0.45;
      dz = fa.hoverZ + Math.sin(frac * Math.PI) * 28;
    } else {
      const angle = ageTicks * 0.08 + frac * Math.PI * 2;
      dx = Math.cos(angle) * fa.orbitRadiusX;
      dy = Math.sin(angle) * fa.orbitRadiusY;
    }
    return {
      x: clamp(hostX + dx, WALKABLE_X_MIN + 16, walkXMax - 16),
      y: clamp(hostY + dy, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8),
      z: Math.max(8, hostZ + dz),
    };
  }

  private spawnFallingBarrageWaveV36(
    adapter: SkillPrimitiveEngineAdapter,
    wave: {
      castId: number;
      castTick: number;
      waveIndex: number;
      sourceSkillId: string;
      sourceSlotKey: string;
      isShadowReplay: boolean;
      spec: ProjectileWaveSpecV36;
      tierIndex: number;
      areaScale: number;
      facing: Facing;
      zoneCenterX: number;
      zoneCenterY: number;
      overloadSnap?: ProjectileOverloadSnapshot | null;
      paramSnapshot?: EntityParamSnapshotV36;
      damageScaleOverride: number;
    },
  ): void {
    const fb = wave.spec.fallingBarrage!;
    const rand = (): number => {
      if (adapter.nextCombatRandom) return adapter.nextCombatRandom();
      return 0.5;
    };
    const halfW = fb.zoneHalfW * wave.areaScale;
    const halfY = fb.zoneHalfY * wave.areaScale;
    const aliveTargets = [...adapter.enemies].filter(isTargetAttackable).sort((a, b) => a.uid - b.uid);
    const targetsInZone = aliveTargets.filter(
      (t) =>
        Math.abs(t.x - wave.zoneCenterX) <= halfW + fb.impactRadiusPx * 0.6 &&
        Math.abs(t.y - wave.zoneCenterY) <= halfY + fb.impactRadiusPx * 0.5,
    );
    const fallSpeed = Math.max(60, Math.abs(fb.fallVz));
    const flightTicks = Math.max(1, Math.ceil(fb.spawnZ / (fallSpeed * FIXED_DT)));
    const slantVx = fb.slantVx ?? 0;

    for (let j = 0; j < fb.projectilesPerWave; j++) {
      let tx = wave.zoneCenterX;
      let ty = wave.zoneCenterY;
      if (fb.pattern === 'grid_jitter') {
        const cols = Math.max(1, Math.ceil(Math.sqrt(fb.projectilesPerWave)));
        const rows = Math.max(1, Math.ceil(fb.projectilesPerWave / cols));
        const col = j % cols;
        const row = Math.floor(j / cols);
        const cellW = (halfW * 2) / cols;
        const cellH = (halfY * 2) / rows;
        const baseX = wave.zoneCenterX - halfW + (col + 0.5) * cellW;
        const baseY = wave.zoneCenterY - halfY + (row + 0.5) * cellH;
        tx = baseX + (rand() - 0.5) * cellW * 0.6;
        ty = baseY + (rand() - 0.5) * cellH * 0.6;
      } else if (fb.pattern === 'target_biased' && targetsInZone.length > 0) {
        const tgt = targetsInZone[(wave.waveIndex * fb.projectilesPerWave + j) % targetsInZone.length]!;
        tx = tgt.x + (rand() * 2 - 1) * Math.min(54, fb.impactRadiusPx * 0.55);
        ty = tgt.y + (rand() * 2 - 1) * Math.min(28, fb.impactRadiusPx * 0.35);
      } else if (fb.pattern !== 'point') {
        tx = wave.zoneCenterX + (rand() * 2 - 1) * halfW;
        ty = wave.zoneCenterY + (rand() * 2 - 1) * halfY;
      }
      tx = clamp(tx, WALKABLE_X_MIN + 16, adapter.walkXMax - 16);
      ty = clamp(ty, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
      const startX = clamp(tx - wave.facing * slantVx * flightTicks * FIXED_DT, WALKABLE_X_MIN + 8, adapter.walkXMax - 8);
      const ent: ActiveProjectileEntity = {
        id: this.nextEntityId++,
        castId: wave.castId,
        castTick: wave.castTick,
        sourceSkillId: wave.sourceSkillId,
        sourceSlotKey: wave.sourceSlotKey,
        isShadowReplay: wave.isShadowReplay,
        spec: wave.spec,
        tierIndex: wave.tierIndex,
        tierRow: wave.spec.tierRow ?? (wave.tierIndex > 0 ? 'charged' : 'instant'),
        areaScale: wave.areaScale,
        facing: wave.facing,
        originX: tx,
        originY: ty,
        prevX: startX,
        x: startX,
        y: ty,
        z: fb.spawnZ,
        vx: slantVx,
        vz: -fallSpeed,
        slantVx,
        halfW: fb.impactRadiusPx * wave.areaScale,
        halfY: fb.impactRadiusPx * 0.65 * wave.areaScale,
        height: wave.spec.height,
        maxDistancePx: Math.max(1, wave.spec.maxDistancePx),
        traveledPx: 0,
        ageTicks: 0,
        lifeTicks: Math.max(flightTicks + 4, wave.spec.lifeTicks),
        columnIndex: wave.waveIndex * fb.projectilesPerWave + j,
        columnCount: fb.waveCount * fb.projectilesPerWave,
        reflected: false,
        lastHitTickByUid: {},
        hitCountByUid: {},
        ...(wave.overloadSnap
          ? {
              elementSnapshot: wave.overloadSnap.elementSnapshot,
              overloadDamageMult: wave.overloadSnap.overloadDamageMult,
              overloadDefPenPct: wave.overloadSnap.overloadDefPenPct,
            }
          : {}),
        ...(wave.paramSnapshot ? { paramSnapshot: wave.paramSnapshot } : {}),
        barrageImpactTick: adapter.tick + flightTicks,
        arraySlotIndex: -1,
        arrayPhase: 'none',
        targetUid: -1,
        arrayNextFireAgeTick: 0,
        damageScaleOverride: wave.damageScaleOverride,
      };
      this.projectiles.push(ent);
      adapter.emitEvent({
        type: 'projectile_spawn',
        tick: adapter.tick,
        castId: ent.castId,
        skillId: ent.sourceSkillId,
        slotKey: ent.sourceSlotKey,
        x: ent.x,
        y: ent.y,
        z: ent.z,
        facing: ent.facing,
        entityId: ent.id,
        tierIndex: ent.tierIndex,
        vfxType: ent.spec.vfxType,
      });
    }
  }

  private pushProjectileEntity(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    spec: ProjectileWaveSpecV36,
    geom: {
      x: number;
      y: number;
      z: number;
      halfW: number;
      halfY: number;
      height: number;
      maxDistancePx: number;
      lifeTicks: number;
      columnIndex: number;
      columnCount: number;
      vz?: number;
      slantVx?: number;
      barrageImpactTick?: number;
      arraySlotIndex?: number;
      arrayPhase?: 'none' | 'orbiting' | 'homing' | 'volley';
      targetUid?: number;
      arrayNextFireAgeTick?: number;
    },
    overloadSnap?: ProjectileOverloadSnapshot | null,
  ): void {
    const ent: ActiveProjectileEntity = {
      ...(spec.spin?{spin:startSpin(spec.spin,geom.x-spec.spawnOffsetX*adapter.player.facing,geom.y)}:{}),
      silverRound: this.magazine.fire(adapter.player.buffs, cast.skill.id, cast.castTick, 0),
      id: this.nextEntityId++,
      castId: cast.castId,
      castTick: cast.castTick,
      sourceSkillId: cast.skill.id,
      sourceSlotKey: cast.skill.slotKey,
      isShadowReplay: cast.isShadowReplay,
      spec,
      tierIndex: cast.chargeTierIndex,
      tierRow: spec.tierRow ?? (cast.chargeTierIndex > 0 ? 'charged' : 'instant'),
      areaScale: cast.areaScale,
      facing: adapter.player.facing,
      originX: geom.x,
      originY: geom.y,
      prevX: geom.x,
      x: geom.x,
      y: geom.y,
      z: geom.z,
      vx: spec.speedX,
      vz: geom.vz ?? 0,
      slantVx: geom.slantVx ?? 0,
      halfW: geom.halfW,
      halfY: geom.halfY,
      height: geom.height,
      maxDistancePx: geom.maxDistancePx,
      traveledPx: 0,
      ageTicks: 0,
      lifeTicks: geom.lifeTicks,
      columnIndex: geom.columnIndex,
      columnCount: geom.columnCount,
      reflected: false,
      lastHitTickByUid: {},
      hitCountByUid: spec.excludeMelee && cast.struckBySweep
        ? Object.fromEntries([...cast.struckBySweep].map(uid=>[uid,spec.maxHitsPerTarget]))
        : {},
      ...(overloadSnap
        ? {
            elementSnapshot: overloadSnap.elementSnapshot,
            overloadDamageMult: overloadSnap.overloadDamageMult,
            overloadDefPenPct: overloadSnap.overloadDefPenPct,
          }
        : {}),
      ...(cast.paramSnapshot ? { paramSnapshot: cast.paramSnapshot } : {}),
      barrageImpactTick: geom.barrageImpactTick ?? -1,
      arraySlotIndex: geom.arraySlotIndex ?? -1,
      arrayPhase: geom.arrayPhase ?? 'none',
      targetUid: geom.targetUid ?? -1,
      arrayNextFireAgeTick: geom.arrayNextFireAgeTick ?? 0,
      damageScaleOverride: cast.damageScaleOverride,
    };
    this.projectiles.push(ent);
    adapter.emitEvent({
      type: 'projectile_spawn',
      tick: adapter.tick,
      castId: ent.castId,
      skillId: ent.sourceSkillId,
      slotKey: ent.sourceSlotKey,
      x: ent.x,
      y: ent.y,
      z: ent.z,
      facing: ent.facing,
      entityId: ent.id,
      tierIndex: ent.tierIndex,
      vfxType: ent.spec.vfxType,
    });
  }

  private stepRekkaCast(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    input: RawInputState,
    recastSkillId?: string,
  ): ActiveCastStepResult {
    const rekka = cast.spec.rekka!;
    const p = adapter.player;
    const stage = cast.rekkaCurrentStageSpec ?? rekka.stages[cast.rekkaStageIndex];
    const edges = this.lastEdges;

    // Each multi-headshot has its own aim and recovery. Capture even
    // short direction taps between shots. Holding a direction keeps aiming.
    if(rekka.quickShotTicks&&cast.rekkaStageIndex+1<rekka.stages.length){
      const dx=Number(edges.right)-Number(edges.left),dy=Number(edges.down)-Number(edges.up);
      if(dx)cast.rekkaQueuedDir=dx>0?1:-1;
      if(dy)cast.rekkaQueuedYDir=dy>0?1:-1;
    }
    // 1. Check for fresh rising-edge continuation inside inputWindow.
    if (
      cast.rekkaStageIndex + 1 < rekka.stages.length &&
      !cast.rekkaNextQueued &&
      cast.rekkaStageTick >= stage.inputWindow[0] &&
      cast.rekkaStageTick <= stage.inputWindow[1]
    ) {
      const triggered = this.matchesRekkaContinueEdge(
        adapter,
        cast,
        edges,
        this.getTrackedKey(adapter, cast),
        rekka,
        recastSkillId,
      );
      if (triggered || (this.revisedCasts&&adapter.weaponRules>=36&&cast.skill.id==='rog_h'&&edges.skillZ)) {
        cast.rekkaNextQueued = true;
        if(!rekka.quickShotTicks){
          cast.rekkaQueuedDir = input.right && !input.left ? 1 : input.left && !input.right ? -1 : 0;
          cast.rekkaQueuedYDir = input.down && !input.up ? 1 : input.up && !input.down ? -1 : 0;
        }
      }
    }

    // 2. Advance stage local tick and propel stage dash (suppressed when immobilized).
    cast.rekkaStageTick += 1;
    const flower=cast.flower;
    if(flower)moveFlowerPath(flower,p,rekka,cast.rekkaStageIndex,cast.rekkaStageTick,input,adapter.walkXMax);
    if(stage.contacts){
      const offset=cast.rekkaStageTick-stage.hit.activeTicks[0];
      if(offset>0&&offset%stage.contacts.gap===0)cast.rekkaStageHitUids.clear();
      if(cast.skill.id==='voy_moon_shield_A'&&edges.jump&&cast.rekkaStageIndex===0)
        cast.rekkaStageTick=stage.totalTicks;
    }else if(stage.secondContactTick===cast.rekkaStageTick)cast.rekkaStageHitUids.clear();
    if(this.revisedCasts&&adapter.weaponRules>=36&&cast.skill.id==='rog_h'){
      cast.takeoffZ??=p.z;
      const f=cast.rekkaStageTick/stage.totalTicks;
      p.z=cast.rekkaStageIndex===0
        ? cast.takeoffZ>1?cast.takeoffZ*clamp(5*(1-f),0,1):4*f*(1-f)*83
        : 0;
      p.vz=0;
    }
    if (stage.hit.sweep && cast.skill.id==='van_w'){
      if(!p.immobilized){
        const move=steering(input);
        p.x=clamp(p.x+move.x*2,WALKABLE_X_MIN,adapter.walkXMax);
        p.y=clamp(p.y+move.y*1.4,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
      }
      if((edges.attack||isSlotEdge(edges,this.getTrackedKey(adapter,cast))) && cast.rekkaStageTick<stage.totalTicks)
        cast.rekkaStageTick++;
      for(const target of adapter.enemies){
        if(!isTargetAttackable(target)||target.anchored||target.isSuperArmored||target.z>0)continue;
        const dx=p.x-target.x,dy=p.y-target.y;
        const d=Math.hypot(dx,dy*2);
        if(d<50||d>262*cast.areaScale)continue;
        target.x+=dx*3.2/d;
        target.y+=dy*3.2/d;
      }
    }
    if (!p.immobilized && stage.dashVx !== 0 && cast.rekkaStageTick <= Math.ceil(stage.totalTicks * 0.78)) {
      p.x = clamp(p.x + p.facing * stage.dashVx * FIXED_DT, WALKABLE_X_MIN, adapter.walkXMax);
    }
    if (!p.immobilized && stage.dashVy !== 0) {
      p.y = clamp(p.y + stage.dashVy * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
    }

    // One contact per enemy for each distinct swing, including active frames
    // on either side of hitstop. Equipment has already modified the total.
    const [a0, a1] = stage.hit.activeTicks;
    const marking=flower?.kind==='cherry';
    const strike=stageContact(stage,cast.rekkaStageTick);
    if (strike && (!marking || cast.rekkaStageIndex===0) && cast.rekkaStageTick >= a0 && cast.rekkaStageTick <= a1) {
      const silverRound = this.magazine.fire(p.buffs, cast.skill.id, cast.castTick, cast.rekkaStageIndex);
      const chainMult = rekka.chainMultipliers
        ? rekka.chainMultipliers[Math.min(cast.rekkaStageIndex, rekka.chainMultipliers.length - 1)]
        : 1.0;
      const worldBox = transformSkillHitbox(
        p.x,
        p.y,
        p.z,
        p.facing,
        stage.hit.hitbox,
        0,
        cast.areaScale,
        cast.areaScale > 1,
      );
      adapter.onActiveHitbox?.(worldBox);
      const ordered = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
      for (const foe of ordered) {
        if (cast.rekkaStageHitUids.has(foe.uid)) continue;
        if (!isTargetAttackable(foe)) continue;
        const hurt = buildHurtbox(
          foe.x,
          foe.y,
          foe.z,
          foe.state,
          foe.hurtboxHalfW,
          foe.hurtboxHalfY,
          foe.hurtboxHeight,
        );
        if (!aabbOverlap3D(worldBox, hurt) || (stage.hit.sweep && !overlapsSweep(worldBox,hurt))) continue;
        if(marking){
          if(adapter.isTargetReflective?.(foe,cast.skill.id))continue;
          markCrossing(flower,foe);
          cast.rekkaStageHitUids.add(foe.uid);
          continue;
        }
        const contact = hitContact(worldBox, hurt, p.facing);
        const res = adapter.resolvePrimitiveHit({
          castId: cast.castId,
          castTick: cast.castTick,
          sourceSkillId: cast.skill.id,
          sourceSlotKey: cast.skill.slotKey,
          targetUid: foe.uid,
          hit: strike,
          silverRound,
          worldBox,
          contact,
          facing: p.facing,
          element: null,
          damageScaleOverride: chainMult,
          poiseMult: 1.0,
          isPrimaryDirect: true,
          isGrabCannon: false,
          isProjectile: false,
          isFieldPulse: false,
          isShadowReplay: cast.isShadowReplay,
        });
        if (res.landed) {
          cast.rekkaStageHitUids.add(foe.uid);
          cast.rekkaStageHitLanded = true;
          this.notifyPrimaryContactOnce(adapter, cast, foe.uid, contact);
        }
      }
    }

    const sa = stage.superArmorTicks;
    const superArmorActive = Boolean(sa && cast.rekkaStageTick >= sa[0] && cast.rekkaStageTick <= sa[1]);
    const cw = flower?.sheathed!==undefined?[flower.sheathed+1,stage.totalTicks]:stage.cancelOutWindow;
    const inCancelOutWindow = Boolean(
      cast.rekkaStageHitLanded && cw && cast.rekkaStageTick >= cw[0] && cast.rekkaStageTick <= cw[1],
    );

    // 4. Stage completion -> transition to next stage if queued (or auto-advance when !allowEarlyStop).
    const shotCut = rekka.quickShotTicks && cast.rekkaNextQueued && cast.rekkaStageTick >= rekka.quickShotTicks;
    if (cast.rekkaStageTick >= stage.totalTicks || shotCut ||
      (flower?.sheathed!==undefined&&cast.rekkaStageTick>=flower.sheathed+10)) {
      // V36 Combo 2: `rekka + projectile(on_rekka_stage_end)`
      if (adapter.weaponRules >= 36 && cast.spec.projectile && !cast.projectileSpawned) {
        const projPhase = cast.spec.compositePhases?.find(
          (ph) => ph.phaseKind === 'projectile' && ph.startTrigger === 'on_rekka_stage_end',
        );
        const targetStage = projPhase?.triggerRekkaStageIndex ?? rekka.stages.length - 1;
        const isLastOrStop =
          cast.rekkaStageIndex === targetStage ||
          (projPhase?.triggerRekkaStageIndex === undefined &&
            !(cast.rekkaStageIndex + 1 < rekka.stages.length && (cast.rekkaNextQueued || !rekka.allowEarlyStop)));
        if (projPhase && isLastOrStop) {
          this.spawnProjectileFromCast(adapter, cast, input);
          cast.projectileSpawned = true;
        }
      }

      const hasNext = cast.rekkaStageIndex + 1 < rekka.stages.length;
      const shouldContinue = hasNext && (cast.rekkaNextQueued || !rekka.allowEarlyStop ||
        (rekka.finishAfterSecond && cast.rekkaStageIndex>=1));
      if (shouldContinue) {
        cast.rekkaStageIndex += 1;
        cast.rekkaStageTick = 0;
        cast.rekkaStageHitUids.clear();
        cast.rekkaStageHitLanded = false;
        cast.rekkaNextQueued = false;

        const isFinal = cast.rekkaStageIndex === rekka.stages.length - 1;
        const nextYDir =
          cast.rekkaQueuedYDir !== 0
            ? cast.rekkaQueuedYDir
            : input.down && !input.up
              ? 1
              : input.up && !input.down
                ? -1
                : 0;
        let nextStage = rekka.stages[cast.rekkaStageIndex];
        if (isFinal && rekka.finisherChoices) {
          if (nextYDir < 0 && rekka.finisherChoices.up) nextStage = rekka.finisherChoices.up;
          else if (nextYDir > 0 && rekka.finisherChoices.down) nextStage = rekka.finisherChoices.down;
        }
        cast.rekkaCurrentStageSpec = nextStage;

        // Turn on stage start if opposite direction held.
        const reqDir =
          cast.rekkaQueuedDir !== 0
            ? cast.rekkaQueuedDir
            : input.right && !input.left
              ? 1
              : input.left && !input.right
                ? -1
                : 0;
        let turned = false;
        if (nextStage.allowTurnOnStart && reqDir !== 0 && reqDir !== p.facing) {
          p.facing = reqDir;
          turned = true;
        }
        cast.rekkaTurnedThisStage = turned;

        // Apply deterministic ±Y lane shift on stage entry.
        if (!p.immobilized && nextStage.yShiftPx && nextYDir !== 0) {
          p.y = clamp(p.y + nextYDir * nextStage.yShiftPx, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
        }
        cast.rekkaQueuedDir = 0;
        cast.rekkaQueuedYDir = 0;

        adapter.emitEvent({
          type: 'rekka_stage',
          tick: adapter.tick,
          castId: cast.castId,
          skillId: cast.skill.id,
          slotKey: cast.skill.slotKey,
          x: p.x,
          y: p.y,
          z: p.z,
          facing: p.facing,
          stageIndex: cast.rekkaStageIndex,
          totalStages: rekka.stages.length,
          turned,
          vfxType: nextStage.hit.vfxType,
        });

        return {
          handled: true,
          finished: false,
          holdClock: true,
          inCancelOutWindow: false,
          superArmorActive: Boolean(nextStage.superArmorTicks && nextStage.superArmorTicks[0] <= 1),
          skipLegacyHits: true,
          skipLegacyDash: true,
        };
      }

      // Early stop or final stage completed cleanly.
      this.activeCast = null;
      return {
        handled: true,
        finished: true,
        holdClock: false,
        inCancelOutWindow: false,
        superArmorActive: false,
        skipLegacyHits: true,
        skipLegacyDash: true,
      };
    }

    return {
      handled: true,
      finished: false,
      holdClock: true,
      inCancelOutWindow,
      superArmorActive,
      skipLegacyHits: true,
      skipLegacyDash: true,
    };
  }

  private matchesRekkaContinueEdge(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    edges: PrimitiveEdgeSnapshot,
    trackedKey: string,
    rekka: RekkaChainSpec,
    recastSkillId?: string,
  ): boolean {
    if (adapter.weaponRules >= 36 && recastSkillId && recastSkillId === cast.skill.id) {
      return true;
    }
    if (isSlotEdge(edges, trackedKey)) return true;
    if (rekka.aliases) {
      for (const alias of rekka.aliases) {
        if (adapter.weaponRules >= 36 && cast.inputSource && alias !== 'Space' && alias !== trackedKey) {
          continue;
        }
        if (isSlotEdge(edges, alias)) return true;
      }
    }
    if (rekka.continueTrigger === 'attack_or_slot' && edges.attack) return true;
    return false;
  }

  private stepChannelCast(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    input: RawInputState,
    recastSkillId?: string,
  ): ActiveCastStepResult {
    const ch = cast.spec.channel!;
    const p = adapter.player;
    const edges = this.lastEdges;

    if(this.detailedCasts && adapter.weaponRules>=36 && cast.skill.id==='vag_q'&&cast.channelPhase==='startup'){
      const dx=Number(input.right)-Number(input.left);
      const again=isSlotEdge(edges,this.getTrackedKey(adapter,cast))||recastSkillId===cast.skill.id;
      if(dx===-p.facing||edges.skillZ||again){
        // The stationary overhead cut carries the skipped rotation budget.
        if(ch.finisherHit){
          const count=Math.ceil(ch.maxLoopTicks/ch.loopPeriodTicks);
          const hit={...ch.finisherHit};
          for(const stat of ['percentValue','fixedValue','basePoiseDamage'] as const)
            hit[stat]+=count*ch.loopHit[stat];
          ch.finisherHit=hit;
        }
        cast.channelPhase='finisher';cast.channelTicks=0;
      }else if(!p.immobilized&&(dx===p.facing||input.up)){
        p.x=clamp(p.x+p.facing*6,WALKABLE_X_MIN,adapter.walkXMax);
      }
    }
    if(ch.vfxType==='talon_kick'){
      if(cast.channelPhase==='loop'&&edges.skillZ){
        cast.channelPhase='finisher';cast.channelTicks=0;
      }
      if(cast.channelPhase==='finisher'){
        p.z=Math.max(0,p.z-28);
      }else{
        p.z=Math.max(26,p.z-8);
        if(cast.channelPulseAge===0)p.z+=17;
      }
      p.vz=0;
    }
    if(ch.skipToFinisherOnJump&&(edges.jump||(cast.skill.id==='voy_silent_keel_S'&&edges.skillZ))&&cast.channelPhase==='loop'){
      cast.channelPhase='finisher';
      cast.channelTicks=0;
    }
    if (ch.cancelOnJump && edges.jump) {
      this.cleanupBoundChannelFieldOnEnd(cast, true);
      this.activeCast = null;
      return {
        handled: true,
        finished: true,
        holdClock: false,
        inCancelOutWindow: false,
        superArmorActive: false,
        skipLegacyHits: true,
        skipLegacyDash: true,
      };
    }

    if (cast.channelPulseAge !== undefined) cast.channelPulseAge++;
    cast.channelTicks += 1;

    if (cast.channelPhase === 'startup') {
      if (cast.channelTicks >= ch.startupTicks) {
        cast.channelPhase = 'loop';
        cast.channelTicks = 0;
        cast.channelNextPulseTick = 1;
      }
      return {
        handled: true,
        finished: false,
        holdClock: true,
        inCancelOutWindow: false,
        superArmorActive: true,
        skipLegacyHits: true,
        skipLegacyDash: true,
      };
    }

    if (cast.channelPhase === 'loop') {
      // The dash during Swift Demon Slash is part of the move, not a turn.
      if(this.revisedCasts && adapter.weaponRules>=36 && cast.skill.id==='sm_w' && !p.immobilized && !cast.channelPulses){
        p.x=clamp(p.x+p.facing*(38+cast.chargeTierIndex*21),WALKABLE_X_MIN,adapter.walkXMax);
      }
      // Optional movement & turning during channel (e.g. Ranger Moving Shot, Launcher Flamethrower).
      const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      if(ch.glideSpeed&&!p.immobilized){
        const distance=ch.glideSpeed*FIXED_DT*(cast.skill.id==='voy_rime_sail_H'&&dx===p.facing?1.6:1);
        p.x=clamp(p.x+p.facing*distance*(dx===-p.facing?.4:1),WALKABLE_X_MIN,adapter.walkXMax);
        p.y=clamp(p.y+dy*distance*.65,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
      }
      if(ch.aimHigh)cast.aimHigh=input.up;
      if (ch.shotLimit && edges.skillZ && recastSkillId!==cast.skill.id) p.facing=p.facing===1?-1:1;
      if (ch.allowTurn && dx !== 0) {
        p.facing = dx > 0 ? 1 : -1;
      }
      if (ch.moveSpeedMult > 0 && !p.immobilized && (dx !== 0 || dy !== 0)) {
        const speed = (p.moveSpeedPxPerSec ?? 220) * ch.moveSpeedMult;
        const norm = dx !== 0 && dy !== 0 ? 0.70710678 : 1;
        p.x = clamp(p.x + dx * speed * norm * FIXED_DT, WALKABLE_X_MIN, adapter.walkXMax);
        p.y = clamp(p.y + dy * speed * 0.66 * norm * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
      }
      if (ch.recoilVx && !p.immobilized) {
        p.x = clamp(p.x + p.facing * ch.recoilVx * FIXED_DT, WALKABLE_X_MIN, adapter.walkXMax);
      }

      // Optional suction pull (e.g. Berserker Bloody Twister).
      const largeWheel=this.detailedCasts&&cast.skill.id==='voy_rime_sail_E'&&(cast.channelPulses??0)>=35;
      const pull=largeWheel?8:ch.pullStrength;
      if (pull && pull > 0) {
        const pocketX = clamp(p.x + p.facing * 92, WALKABLE_X_MIN, adapter.walkXMax);
        const reach = 320 * cast.areaScale;
        for (const foe of adapter.enemies) {
          if (!isTargetAttackable(foe) || foe.anchored || foe.isSuperArmored || foe.z > 0) continue;
          const dist = Math.hypot(foe.x - pocketX, (foe.y - p.y) * 1.5);
          if (dist > 14 && dist <= reach) {
            const step = Math.min(pull / Math.max(0.6, foe.weight), dist);
            foe.x = clamp(foe.x + ((pocketX - foe.x) / dist) * step, WALKABLE_X_MIN, adapter.walkXMax);
            foe.y = clamp(foe.y + ((p.y - foe.y) / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
          }
        }
      }

      const trackedKey = this.getTrackedKey(adapter, cast);
      const sameSkillEdge =
        isSlotEdge(edges, trackedKey) ||
        (adapter.weaponRules >= 36 && Boolean(recastSkillId && recastSkillId === cast.skill.id));

      // Speedup tap handling (Wild Shot / Hurricane Roll).
      if (ch.tapSpeedupCap > 1 && (sameSkillEdge || edges.attack)) {
        cast.channelTapCount = Math.min(6, cast.channelTapCount + 1);
      }

      // Fire pulse either on manual X rising edge (Moving Shot) or periodic timer.
      let shouldFire = false;
      if (cast.autoChannel) {
        // Spend the same authored damage budget faster. Never add bonus hits
        // just because the player tapped repeatedly. Use hundredths of a tick.
        const rate = Math.min(ch.loopPeriodTicks, clamp(1 + cast.channelTapCount * .2, 1, ch.tapSpeedupCap));
        cast.channelTicks = Math.min(ch.maxLoopTicks, Math.round((cast.channelTicks - 1 + rate) * 100) / 100);
        if (cast.channelTicks >= cast.channelNextPulseTick) {
          shouldFire = true;
          cast.channelNextPulseTick += ch.loopPeriodTicks;
        }
      } else if (ch.tapAttackFires) {
        const trigger=!!ch.shotLimit && (input.attack || recastSkillId===cast.skill.id ||
          (trackedKey!=='Z' && trackedKey!=='Space' && isSlotDown(input,trackedKey)));
        shouldFire = (edges.attack || trigger) && cast.channelTicks >= cast.channelNextPulseTick;
        if (shouldFire) cast.channelNextPulseTick = cast.channelTicks + Math.max(2, ch.loopPeriodTicks);
      } else if (cast.channelTicks >= cast.channelNextPulseTick) {
        shouldFire = true;
        const speedRate = clamp(1 + cast.channelTapCount * 0.2, 1, ch.tapSpeedupCap);
        cast.channelNextPulseTick =
          cast.channelTicks + Math.max(1, Math.round(ch.loopPeriodTicks / speedRate));
      }

      if (shouldFire) {
        cast.channelPulses = (cast.channelPulses ?? 0) + 1;
        cast.channelPulseAge = 0;
        if (ch.loopHit.percentValue > 0 || ch.loopHit.fixedValue > 0 || adapter.weaponRules < 36) {
          this.executeDirectSkillHit(
            adapter,
            cast,
            cast.aimHigh ? {...ch.loopHit,hitbox:{...ch.loopHit.hitbox,x:[0,408],z:[52,338]}}
              : largeWheel?{...ch.loopHit,sweep:true,hitbox:{x:[-58,350],y:[-112,112],z:[0,180]}}:ch.loopHit,
            cast.channelChargeDamageMult * cast.damageScaleOverride,
            1.0,
            false,
          );
        }
        // V36 Combo 5: `channel + projectile(on_channel_tick)` -> spawn projectile wave every loop beat!
        if (
          adapter.weaponRules >= 36 &&
          cast.spec.projectile &&
          cast.spec.compositePhases?.some((ph) => ph.phaseKind === 'projectile' && ph.startTrigger === 'on_channel_tick')
        ) {
          this.spawnProjectileFromCast(adapter, cast, input);
          cast.projectileSpawned = true;
        }
      }

      // Check sustain termination.
      const added=this.revisedCasts && adapter.weaponRules>=36 && ch.sustainMode==='hold'
        ? (cast.skill.id==='launcher_a'?18:cast.skill.id==='mk_gatling_punch'?5:0)*cast.channelTapCount : 0;
      const pastMin = cast.channelTicks >= ch.minLoopTicks+added;
      const reachedMax = cast.channelTicks >= ch.maxLoopTicks || (ch.shotLimit!==undefined && (cast.channelPulses??0)>=ch.shotLimit);
      const releasedHold = ch.sustainMode === 'hold' && !isSlotDown(input, trackedKey);
      const toggledOff = ch.sustainMode === 'toggle' && !ch.shotLimit && pastMin && sameSkillEdge;
      if (reachedMax || (pastMin && (releasedHold || toggledOff))) {
        if (ch.finisherHit) {
          cast.channelPhase = 'finisher';
          cast.channelTicks = 0;
          cast.channelFinisherFired = false;
        } else {
          // Only a naturally completed opener creates the independent
          // strike. Interruptions end the channel without a ghost.
          if (this.updatedSkills && adapter.weaponRules>=36 && !cast.fieldSpawned &&
              cast.spec.field?.openingPulses && cast.spec.compositePhases?.some(ph=>
                  ph.phaseKind==='field'&&ph.startTrigger==='on_channel_finish')) {
            this.spawnField(adapter,cast,cast.spec.field);
            cast.fieldSpawned=true;
          }
          this.cleanupBoundChannelFieldOnEnd(cast, false);
          this.activeCast = null;
          return {
            handled: true,
            finished: true,
            holdClock: false,
            inCancelOutWindow: false,
            superArmorActive: false,
            skipLegacyHits: true,
            skipLegacyDash: true,
          };
        }
      }

      return {
        handled: true,
        finished: false,
        holdClock: true,
        inCancelOutWindow: false,
        superArmorActive: true,
        skipLegacyHits: true,
        skipLegacyDash: true,
      };
    }

    // Finisher phase. Each blade samples the lane on release. Do not move
    // the attacker to steer, or redirect blades that have already left.
    const finTicks = ch.finisherTicks ?? 10;
    if(this.detailedCasts&&cast.skill.id==='voy_rose_turn_R'&&cast.channelTicks<=4&&
       !p.immobilized&&(p.facing===1?input.right:input.left)){
      p.x=clamp(p.x+p.facing*18,WALKABLE_X_MIN,adapter.walkXMax);
    }
    if(this.revisedCasts && adapter.weaponRules>=36 && cast.skill.id==='st_beat_drive'
        &&cast.channelTicks<=5 && !p.immobilized && (p.facing===1?input.right:input.left)){
      p.x=clamp(p.x+p.facing*10,WALKABLE_X_MIN,adapter.walkXMax);
    }
    if (ch.finisherHit && ch.swordWaves) {
      const age=cast.channelTicks-3;
      const index=age/4;
      if (age>=0 && Number.isInteger(index) && index<ch.swordWaves) {
        const wave=dancingWave(ch.finisherHit,ch.swordWaves,index,Number(input.down)-Number(input.up));
        this.spawnProjectileFromCast(adapter,{...cast,spec:{...cast.spec,projectile:wave},
          damageScaleOverride:cast.damageScaleOverride*cast.channelChargeDamageMult},input);
        cast.projectileSpawned=true;
        cast.channelFinisherFired=true;
      }
    } else if (ch.finisherHit && !cast.channelFinisherFired && cast.channelTicks >= (ch.swordWaves===0?5:2)) {
      cast.channelFinisherFired = true;
      if(this.revision6Casts && adapter.weaponRules>=36 && cast.spec.secondaryTrigger?.id==='nen_thunder_dragon_lunge'){
        // The manual lunge interrupts the loop to replace this finisher.
        // After the natural finisher it must no longer be possible to cash it twice.
        this.pendingSecondaryTriggers=this.pendingSecondaryTriggers.filter(t=>
          t.castId!==cast.castId || t.specId!=='nen_thunder_dragon_lunge');
      }
      // The field clock runs after the actor. Pull the next real phantom attack
      // onto the resonance finisher, preserving its source, range and cooldown.
      if (adapter.weaponRules >= 36 && !this.legacyV36Playback &&
          !cast.isShadowReplay && cast.skill.id === 'voy_ink_walker_W') {
        const phantom = this.fields.find(f => f.spec.dedupeKey === 'iw_phantom' && !f.isShadowReplay);
        if (phantom) phantom.nextPulseTick = adapter.tick;
      }
      if (adapter.weaponRules >= 36 && this.updatedSkills && cast.skill.id === 'wm_illusion_sword_dance' && ch.swordWaves===undefined) {
        // The last segment IS the travelling sword wave. Do not also apply the
        // old full-width instant hit. Keep the channel's one-hit damage budget.
        const h = ch.finisherHit;
        const wave: ProjectileWaveSpecV36 = {
          shape:'crescent', spawnOffsetX:24, spawnZ:0, speedX:1440, minSpeedX:1440, accelX:0,
          halfW:44, halfY:h.hitbox.y[1], height:h.hitbox.z[1],
          maxDistancePx:Math.max(24,h.hitbox.x[1]-68), lifeTicks:16,
          pierce:true, perTargetHitIntervalTicks:1, maxHitsPerTarget:1,
          pushVx:0, pullStrength:0, reflectable:false, damageMode:h.damageMode,
          perHitPercent:h.percentValue, perHitFixed:h.fixedValue, perHitPoise:h.basePoiseDamage,
          hitstopMult:h.hitstopMult, hitstunTicks:h.hitstunTicks, launch:h.launch,
          element:null, statusInflict:h.statusInflict, vfxType:'isd_wave_finale',
        };
        this.spawnProjectileFromCast(adapter,{...cast,spec:{...cast.spec,projectile:wave},
          damageScaleOverride:cast.damageScaleOverride*cast.channelChargeDamageMult},input);
        cast.projectileSpawned=true;
      } else {
        this.executeDirectSkillHit(
          adapter, cast, ch.finisherHit, cast.channelChargeDamageMult * cast.damageScaleOverride, 1.0, false,
        );
      }
    }
    if (cast.channelTicks >= finTicks) {
      this.cleanupBoundChannelFieldOnEnd(cast, false);
      this.activeCast = null;
      return {
        handled: true,
        finished: true,
        holdClock: false,
        inCancelOutWindow: false,
        superArmorActive: false,
        skipLegacyHits: true,
        skipLegacyDash: true,
      };
    }

    return {
      handled: true,
      finished: false,
      holdClock: true,
      inCancelOutWindow: false,
      superArmorActive: true,
      skipLegacyHits: true,
      skipLegacyDash: true,
    };
  }

  private cleanupBoundChannelFieldOnEnd(cast: ActiveCastRuntime, _interrupted: boolean): void {
    if (cast.boundChannelFieldId <= 0) return;
    const fieldPhase = cast.spec.compositePhases?.find((ph) => ph.phaseKind === 'field');
    if (fieldPhase?.onInterrupt !== 'continue_detached') {
      const fid = cast.boundChannelFieldId;
      this.fields = this.fields.filter((f) => f.id !== fid);
      this.pendingSecondaryTriggers = this.pendingSecondaryTriggers.filter((t) => t.boundEntityId !== fid);
    }
    cast.boundChannelFieldId = 0;
  }

  private stepGrabCast(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    rawTick: number,
    input: RawInputState,
  ): ActiveCastStepResult {
    const g = cast.spec.grabSeq!;
    const p = adapter.player;
    const sa = g.startupSuperArmorTicks;
    const startupArmor = Boolean(sa && rawTick >= sa[0] && rawTick <= sa[1]);
    const maxTargets =
      adapter.weaponRules >= 36 ? Math.max(1, (g as GrabSequenceSpecV36).maxGrabTargets ?? 1) : 1;

    // 1. Checking phase (NO invuln granted on whiff!).
    if (cast.grabPhase === 'checking') {
      if (rawTick >= g.checkTicks[0] && rawTick <= g.checkTicks[1]) {
        const checkBox = transformSkillHitbox(
          p.x,
          p.y,
          p.z,
          p.facing,
          { x: [0, g.warpRangePx], y: [-44, 44],
            z: [this.revisedCasts&&adapter.weaponRules>=36&&cast.spec.airCast&&p.z>0 ? -Math.min(92,p.z) : 0,118] },
          0,
          cast.areaScale,
        );
        adapter.onActiveHitbox?.(checkBox);

        const ordered = [...adapter.enemies].sort((a, b) => a.uid - b.uid);

        // V36 Multi-target Grab branch (WS-2 §1.2 item 5: dist_then_uid, mixed grab_cannon_side_hit, drop_dead_keep_others)
        if (adapter.weaponRules >= 36 && maxTargets > 1) {
          const inBox: PrimitiveTargetRef[] = [];
          for (const foe of ordered) {
            if (!isTargetAttackable(foe)) continue;
            const hurt = buildHurtbox(
              foe.x,
              foe.y,
              foe.z,
              foe.state,
              foe.hurtboxHalfW,
              foe.hurtboxHalfY,
              foe.hurtboxHeight,
            );
            if (aabbOverlap3D(checkBox, hurt)) {
              inBox.push(foe);
            }
          }
          if (inBox.length > 0) {
            const grabbable: PrimitiveTargetRef[] = [];
            const ungrabbable: PrimitiveTargetRef[] = [];
            for (const foe of inBox) {
              const isCannon = isGrabCannonTarget({
                anchored: foe.anchored,
                tier: foe.tier,
                toughnessPhase: foe.toughnessPhase,
                isSuperArmored: foe.isSuperArmored,
              });
              if (isCannon) ungrabbable.push(foe);
              else grabbable.push(foe);
            }
            // Deterministic selection: horizontal distance to caster asc, then uid asc.
            grabbable.sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x) || a.uid - b.uid);
            const pickedList = grabbable.slice(0, maxTargets);

            // Handle mixed ungrabbable targets via side-hit grab-cannon (or fallback if all ungrabbable).
            if (ungrabbable.length > 0 && (pickedList.length === 0 || (g as GrabSequenceSpecV36).ungrabbablePolicy === 'grab_cannon_side_hit')) {
              ungrabbable.sort((a, b) => a.uid - b.uid);
              const cannonTargets = pickedList.length > 0 ? ungrabbable : [ungrabbable[0]!];
              for (const ug of cannonTargets) {
                cast.grabCannonFired = true;
                const hurt = buildHurtbox(ug.x, ug.y, ug.z, ug.state, ug.hurtboxHalfW, ug.hurtboxHalfY, ug.hurtboxHeight);
                const contact = hitContact(checkBox, hurt, p.facing);
                const res = adapter.resolvePrimitiveHit({
                  castId: cast.castId,
                  castTick: cast.castTick,
                  sourceSkillId: cast.skill.id,
                  sourceSlotKey: cast.skill.slotKey,
                  targetUid: ug.uid,
                  hit: g.grabCannonFallback,
                  worldBox: checkBox,
                  contact,
                  facing: p.facing,
                  element: null,
                  paramSnapshot: cast.paramSnapshot,
                  damageScaleOverride: cast.damageScaleOverride,
                  poiseMult: g.grabCannonPoiseMult ?? 1.8,
                  isPrimaryDirect: true,
                  isGrabCannon: true,
                  isProjectile: false,
                  isFieldPulse: false,
                  isShadowReplay: cast.isShadowReplay,
                  label: '抓轰炮',
                });
                if (res.landed) {
                  this.notifyPrimaryContactOnce(adapter, cast, ug.uid, contact);
                }
                adapter.emitEvent({
                  type: 'grab_cannon',
                  tick: adapter.tick,
                  castId: cast.castId,
                  skillId: cast.skill.id,
                  slotKey: cast.skill.slotKey,
                  targetUid: ug.uid,
                  x: ug.x,
                  y: ug.y,
                  z: ug.z + 45,
                  facing: p.facing,
                  vfxType: g.grabCannonFallback.vfxType,
                  text: '抓轰炮 ×1.8削韧',
                });
              }
              if (pickedList.length === 0) {
                cast.grabPhase = 'finished';
                return {
                  handled: true,
                  finished: false,
                  holdClock: false,
                  inCancelOutWindow: false,
                  superArmorActive: startupArmor,
                  skipLegacyHits: true,
                  skipLegacyDash: false,
                };
              }
            }

            if (pickedList.length > 0) {
              cast.grabPhase = 'holding';
              cast.grabHoldTick = 0;
              cast.grabTargetUids = pickedList.map((e) => e.uid);
              cast.grabTargetUid = cast.grabTargetUids[0] ?? null;
              cast.grabAnchors = {};
              p.invulnTicks = Math.max(p.invulnTicks, g.onGrabInvulnTicks);
              const baseAnchor = interpolateGrabPath(
                g.targetPath,
                0,
                p.x,
                p.y,
                p.z,
                p.facing,
                adapter.walkXMax,
              );
              cast.grabAnchor = baseAnchor;
              for (const grabbed of pickedList) {
                if (g.breaksFreezeOnGrab && grabbed.isFrozen) {
                  adapter.breakFreezeOnGrab?.(grabbed);
                }
                grabbed.state = 'grabbed';
                grabbed.vx = 0;
                grabbed.vy = 0;
                grabbed.vz = 0;
                grabbed.x = baseAnchor.x;
                grabbed.y = baseAnchor.y;
                grabbed.z = baseAnchor.z;
                grabbed.grabAnchor = { ...baseAnchor };
                cast.grabAnchors[grabbed.uid] = { ...baseAnchor };
                adapter.emitEvent({
                  type: 'grab_confirm',
                  tick: adapter.tick,
                  castId: cast.castId,
                  skillId: cast.skill.id,
                  slotKey: cast.skill.slotKey,
                  targetUid: grabbed.uid,
                  x: grabbed.x,
                  y: grabbed.y,
                  z: grabbed.z,
                  facing: p.facing,
                  vfxType: g.releaseHit.vfxType,
                });
              }
              return {
                handled: true,
                finished: false,
                holdClock: true,
                inCancelOutWindow: false,
                superArmorActive: true,
                skipLegacyHits: true,
                skipLegacyDash: true,
              };
            }
          }
        } else {
          // Single-target V34/V35 exact grab path (bit-exact preservation for rules <= 35 & maxGrabTargets === 1)
          let picked: PrimitiveTargetRef | undefined;
          let confirmedWarpSnap: { snapX: number; snapY: number } | null = null;

          if (adapter.consumeWarpGrabLock) {
            if (!cast.grabWarpLockEvaluated) {
              cast.grabWarpLockEvaluated = true;
              const warpHit = adapter.consumeWarpGrabLock(checkBox, cast.skill, g.releaseHit);
              if (warpHit) {
                picked = ordered.find((e) => e.uid === warpHit.targetUid && isTargetAttackable(e));
                if (picked) {
                  confirmedWarpSnap = { snapX: warpHit.snapX, snapY: warpHit.snapY };
                }
              }
            }
          } else {
            const grabInfos: GrabTargetInfo[] = adapter.enemies.map((e) => ({
              uid: e.uid,
              x: e.x,
              y: e.y,
              z: e.z,
              hp: e.hp,
              invulnTicks: e.invulnTicks,
              state: e.state,
              hurtboxHeight: e.hurtboxHeight,
              anchored: e.anchored,
              tier: e.tier,
              toughnessPhase: e.toughnessPhase,
              isSuperArmored: e.isSuperArmored,
              lastHitstunByPlayerTick: e.lastHitstunByPlayerTick,
            }));
            const warpUid = selectWarpGrabCandidate(
              { x: p.x, y: p.y, z: p.z, facing: p.facing },
              grabInfos,
              [0, 118],
              adapter.tick,
            );
            picked =
              warpUid !== null ? ordered.find((e) => e.uid === warpUid && isTargetAttackable(e)) : undefined;
          }

          if (!picked) {
            for (const foe of ordered) {
              if (!isTargetAttackable(foe)) continue;
              const hurt = buildHurtbox(
                foe.x,
                foe.y,
                foe.z,
                foe.state,
                foe.hurtboxHalfW,
                foe.hurtboxHalfY,
                foe.hurtboxHeight,
              );
              if (aabbOverlap3D(checkBox, hurt)) {
                picked = foe;
                break;
              }
            }
          }

          if (picked) {
            const isCannon = isGrabCannonTarget({
              anchored: picked.anchored,
              tier: picked.tier,
              toughnessPhase: picked.toughnessPhase,
              isSuperArmored: picked.isSuperArmored,
            });
            if (isCannon) {
              cast.grabPhase = 'finished';
              cast.grabCannonFired = true;
              const hurt = buildHurtbox(
                picked.x,
                picked.y,
                picked.z,
                picked.state,
                picked.hurtboxHalfW,
                picked.hurtboxHalfY,
                picked.hurtboxHeight,
              );
              const contact = hitContact(checkBox, hurt, p.facing);
              const res = adapter.resolvePrimitiveHit({
                castId: cast.castId,
                castTick: cast.castTick,
                sourceSkillId: cast.skill.id,
                sourceSlotKey: cast.skill.slotKey,
                targetUid: picked.uid,
                hit: g.grabCannonFallback,
                silverRound: this.magazine.fire(p.buffs, cast.skill.id, cast.castTick, 0),
                worldBox: checkBox,
                contact,
                facing: p.facing,
                element: null,
                ...(cast.paramSnapshot ? { paramSnapshot: cast.paramSnapshot } : {}),
                damageScaleOverride: cast.damageScaleOverride,
                poiseMult: g.grabCannonPoiseMult ?? 1.8,
                isPrimaryDirect: true,
                isGrabCannon: true,
                isProjectile: false,
                isFieldPulse: false,
                isShadowReplay: cast.isShadowReplay,
                label: '抓轰炮',
              });
              if (res.landed) {
                this.notifyPrimaryContactOnce(adapter, cast, picked.uid, contact);
              }
              adapter.emitEvent({
                type: 'grab_cannon',
                tick: adapter.tick,
                castId: cast.castId,
                skillId: cast.skill.id,
                slotKey: cast.skill.slotKey,
                targetUid: picked.uid,
                x: picked.x,
                y: picked.y,
                z: picked.z + 45,
                facing: p.facing,
                vfxType: g.grabCannonFallback.vfxType,
                text: '抓轰炮 ×1.8削韧',
              });
            } else {
              if (g.breaksFreezeOnGrab && picked.isFrozen) {
                adapter.breakFreezeOnGrab?.(picked);
              }
              if (confirmedWarpSnap) {
                picked.x = confirmedWarpSnap.snapX;
                picked.y = confirmedWarpSnap.snapY;
                adapter.onWarpGrabSnap?.(picked.uid, confirmedWarpSnap.snapX, confirmedWarpSnap.snapY);
              }
              picked.state = 'grabbed';
              picked.vx = 0;
              picked.vy = 0;
              picked.vz = 0;
              cast.grabPhase = 'holding';
              cast.grabHoldTick = 0;
              cast.grabTargetUid = picked.uid;
              cast.grabTargetUids = [picked.uid];
              p.invulnTicks = Math.max(p.invulnTicks, g.onGrabInvulnTicks);
              cast.grabAnchor = interpolateGrabPath(
                g.targetPath,
                0,
                p.x,
                p.y,
                p.z,
                p.facing,
                adapter.walkXMax,
              );
              picked.x = cast.grabAnchor.x;
              picked.y = cast.grabAnchor.y;
              picked.z = cast.grabAnchor.z;
              picked.grabAnchor = { ...cast.grabAnchor };
              cast.grabAnchors[picked.uid] = { ...cast.grabAnchor };
              adapter.emitEvent({
                type: 'grab_confirm',
                tick: adapter.tick,
                castId: cast.castId,
                skillId: cast.skill.id,
                slotKey: cast.skill.slotKey,
                targetUid: picked.uid,
                x: picked.x,
                y: picked.y,
                z: picked.z,
                facing: p.facing,
                vfxType: g.releaseHit.vfxType,
              });
              return {
                handled: true,
                finished: false,
                holdClock: true,
                inCancelOutWindow: false,
                superArmorActive: true,
                skipLegacyHits: true,
                skipLegacyDash: true,
              };
            }
          }
        }
      } else if (rawTick > g.checkTicks[1]) {
        // Whiffed grab: finishes cleanly with ZERO invuln granted.
        cast.grabPhase = 'finished';
      }

      return {
        handled: true,
        finished: false,
        holdClock: false,
        inCancelOutWindow: false,
        superArmorActive: startupArmor,
        skipLegacyHits: true,
        skipLegacyDash: false,
      };
    }

    // 2. Holding phase -> drop dead targets cleanly while keeping alive targets anchored through full slam!
    if (cast.grabPhase === 'holding') {
      const heldUids =
        cast.grabTargetUids.length > 0
          ? cast.grabTargetUids
          : cast.grabTargetUid !== null
            ? [cast.grabTargetUid]
            : [];
      const aliveHeld: PrimitiveTargetRef[] = [];
      for (const uid of heldUids) {
        const target = adapter.enemies.find((e) => e.uid === uid);
        if (!target || target.hp <= 0) {
          if (target) target.grabAnchor = null;
          delete cast.grabAnchors[uid];
          continue;
        }
        aliveHeld.push(target);
      }
      cast.grabTargetUids = aliveHeld.map((e) => e.uid);
      cast.grabTargetUid = cast.grabTargetUids[0] ?? null;

      if (aliveHeld.length === 0) {
        this.releaseGrab(adapter, 'target_lost');
        this.activeCast = null;
        return {
          handled: true,
          finished: true,
          holdClock: false,
          inCancelOutWindow: false,
          superArmorActive: false,
          skipLegacyHits: true,
          skipLegacyDash: true,
        };
      }

      cast.grabHoldTick += 1;
      const stroke=holdStroke(g,cast.grabHoldTick,cast.skill.id);
      if(g.holdStrikes){
        advanceCarry(cast.skill.id,p,input,adapter.walkXMax,cast.grabHoldTick/g.holdDurationTicks);
        p.invulnTicks=Math.max(p.invulnTicks,2);
      }
      const anchor = interpolateGrabPath(
        g.targetPath,
        cast.grabHoldTick,
        p.x,
        p.y,
        p.z,
        p.facing,
        adapter.walkXMax,
      );
      cast.grabAnchor = anchor;
      for (const target of aliveHeld) {
        target.state = 'grabbed';
        target.x = anchor.x;
        target.y = anchor.y;
        target.z = anchor.z;
        target.grabAnchor = { ...anchor };
        cast.grabAnchors[target.uid] = { ...anchor };
        target.vx = 0;
        target.vy = 0;
        target.vz = 0;
        if(stroke&&cast.grabHoldTick<g.holdDurationTicks&&isTargetAttackable(target)){
          const silver=stroke.index>0&&this.magazine.fire(p.buffs,cast.skill.id,cast.castTick,stroke.index);
          if(!strikeHeldTarget(adapter,target,stroke.hit,cast,silver)){
            // The practice dummy can be refilled in this same world tick.
            // Forget the defeated target before a subsequent pulse sees it.
            cast.grabTargetUids=cast.grabTargetUids.filter(uid=>uid!==target.uid);
            cast.grabTargetUid=cast.grabTargetUids[0]??null;
            delete cast.grabAnchors[target.uid];
            if(cast.grabTargetUid===null)cast.grabAnchor=null;
          }
        }
      }

      if (cast.grabHoldTick >= g.holdDurationTicks) {
        if (!cast.grabReleaseFired) {
          cast.grabReleaseFired = true;
          const primaryUids = new Set(aliveHeld.map((e) => e.uid));
          const releaseRadius = (g.shockwaveRadiusPx ?? 125) * cast.areaScale;
          const releaseBox: AABB3D = {
            xMin: anchor.x - releaseRadius,
            xMax: anchor.x + releaseRadius,
            yMin: anchor.y - releaseRadius * 0.65,
            yMax: anchor.y + releaseRadius * 0.65,
            zMin: 0,
            zMax: Math.max(130, g.releaseHit.hitbox.z[1] * cast.areaScale),
          };
          // Release all targets in ascending uid order right before final impact settlement.
          this.releaseGrab(adapter, 'normal_release');

          const ordered = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
          for (const foe of ordered) {
            if (!isTargetAttackable(foe)) continue;
            const isPrimary = primaryUids.has(foe.uid);
            if (!isPrimary) {
              const dist = Math.hypot(foe.x - anchor.x, (foe.y - anchor.y) * 1.45);
              if (dist > releaseRadius) continue;
            }
            const hurt = buildHurtbox(
              foe.x,
              foe.y,
              foe.z,
              foe.state,
              foe.hurtboxHalfW,
              foe.hurtboxHalfY,
              foe.hurtboxHeight,
            );
            const contact = hitContact(releaseBox, hurt, p.facing);
            const res = adapter.resolvePrimitiveHit({
              castId: cast.castId,
              castTick: cast.castTick,
              sourceSkillId: cast.skill.id,
              sourceSlotKey: cast.skill.slotKey,
              targetUid: foe.uid,
              hit: isPrimary&&stroke?stroke.hit:g.releaseHit,
              silverRound: this.magazine.fire(p.buffs, cast.skill.id, cast.castTick, stroke?.index??0),
              worldBox: releaseBox,
              contact,
              facing: p.facing,
              element: null,
              ...(cast.paramSnapshot ? { paramSnapshot: cast.paramSnapshot } : {}),
              damageScaleOverride: (isPrimary ? 1.0 : 0.45) * cast.damageScaleOverride,
              poiseMult: isPrimary ? 1.0 : 0.6,
              isPrimaryDirect: isPrimary,
              isGrabCannon: false,
              isProjectile: false,
              isFieldPulse: false,
              isShadowReplay: cast.isShadowReplay,
              label: isPrimary ? undefined : '投掷冲击波',
            });
            if (isPrimary && res.landed) {
              this.notifyPrimaryContactOnce(adapter, cast, foe.uid, contact);
            }
          }
        }

        cast.grabPhase = 'finished';
        this.activeCast = null;
        return {
          handled: true,
          finished: true,
          holdClock: false,
          inCancelOutWindow: false,
          superArmorActive: false,
          skipLegacyHits: true,
          skipLegacyDash: true,
        };
      }

      return {
        handled: true,
        finished: false,
        holdClock: true,
        inCancelOutWindow: false,
        superArmorActive: true,
        skipLegacyHits: true,
        skipLegacyDash: true,
      };
    }

    return {
      handled: true,
      finished: false,
      holdClock: false,
      inCancelOutWindow: false,
      superArmorActive: false,
      skipLegacyHits: true,
      skipLegacyDash: true,
    };
  }

  /**
   * Idempotent safe grab release (upgraded for V36 multi-target grab: ascending uid order!).
   * Alive targets return to grounded hitstun(4t); dead targets are NEVER resurrected.
   */
  public releaseGrab(
    adapter: SkillPrimitiveEngineAdapter,
    _reason: 'normal_release' | 'interrupted' | 'target_lost' | 'room_exit' | 'cast_replaced',
  ): void {
    const cast = this.activeCast;
    if (!cast) return;
    const rawUids =
      cast.grabTargetUids.length > 0
        ? cast.grabTargetUids
        : cast.grabTargetUid !== null
          ? [cast.grabTargetUid]
          : [];
    if (rawUids.length === 0) return;
    const sortedUids = [...new Set(rawUids)].sort((a, b) => a - b);
    cast.grabTargetUid = null;
    cast.grabTargetUids = [];
    cast.grabAnchor = null;
    cast.grabAnchors = {};
    if (cast.grabPhase === 'holding') cast.grabPhase = 'finished';

    for (const uid of sortedUids) {
      const target = adapter.enemies.find((e) => e.uid === uid);
      if (!target) continue;
      target.grabAnchor = null;
      if (target.hp <= 0) continue;
      if (target.state === 'grabbed') {
        target.z = 0;
        target.vx = 0;
        target.vy = 0;
        target.vz = 0;
        target.state = 'hitstun';
        target.hitstunTicks = Math.max(target.hitstunTicks, 4);
      }
    }
  }

  /** Safe caster interruption handler (hard-CC, hitstun, airborne, downed, death). */
  public onCasterInterrupted(adapter: SkillPrimitiveEngineAdapter): void {
    if (!this.activeCast) return;
    const cast = this.activeCast;
    this.releaseGrab(adapter, 'interrupted');
    this.cleanupBoundChannelFieldOnEnd(cast, true);
    // Cancel pending non-detached falling_barrage waves belonging to the interrupted cast.
    if (adapter.weaponRules >= 36 && this.pendingBarrageWaves.length > 0) {
      this.pendingBarrageWaves = this.pendingBarrageWaves.filter(
        (w) => w.castId !== cast.castId || Boolean(w.spec.fallingBarrage?.detachedFromCaster),
      );
    }
    this.activeCast = null;
    this.activeCastShadowRecordRef = null;
  }

  /** Cleanly finalize activeCast when the host engine finishes or cancels the active skill. */
  public endActiveCast(adapter?: SkillPrimitiveEngineAdapter): void {
    if (!this.activeCast) return;
    const cast = this.activeCast;
    if (adapter && (cast.grabTargetUid !== null || cast.grabTargetUids.length > 0)) {
      this.releaseGrab(adapter, 'normal_release');
    }
    this.cleanupBoundChannelFieldOnEnd(cast, false);
    this.activeCast = null;
    this.activeCastShadowRecordRef = null;
  }

  private volleyDestination(adapter:SkillPrimitiveEngineAdapter,blade:ActiveProjectileEntity){
    const p=adapter.player,fa=blade.spec.floatingArray!;
    if(fa.followAttacks){
      const foe=adapter.enemies.filter(e=>isTargetAttackable(e)&&
        Math.hypot(e.x-p.x,(e.y-p.y)*1.5)<=fa.homingRangePx*blade.areaScale)
        .sort((a,b)=>b.maxHp-a.maxHp||b.hp-a.hp||a.uid-b.uid)[0];
      if(foe)return {x:foe.x,y:foe.y};
    }
    return {x:clamp(p.x+p.facing*fa.volleyConvergenceOffsetX,WALKABLE_X_MIN+24,adapter.walkXMax-24),y:p.y};
  }

  private fireFloatingArrayVolleyV36(
    adapter: SkillPrimitiveEngineAdapter,
    castId: number,
    trig: PendingSecondaryTriggerV36,
  ): void {
    const blades = this.projectiles.filter(
      (pr) => pr.castId === castId && pr.spec.shape === 'floating_array' && pr.arrayPhase === 'orbiting',
    );
    if (blades.length === 0) return;
    const sample = blades[0]!;
    const fa = sample.spec.floatingArray;
    if (!fa) return;
    const p = adapter.player;
    const {x:cx,y:cy}=this.volleyDestination(adapter,sample);
    const rad = fa.volleyExplosionRadiusPx * sample.areaScale;
    const volleyBox: AABB3D = {
      xMin: cx - rad,
      xMax: cx + rad,
      yMin: cy - rad * 0.65,
      yMax: cy + rad * 0.65,
      zMin: 0,
      zMax: Math.max(150, sample.height),
    };
    const shareScale = Math.max(0.1, fa.volleyDamageShareRatio) * blades.length * sample.damageScaleOverride;
    const volleyPct =
      fa.volleyPercentValue !== undefined
        ? Math.round(fa.volleyPercentValue * sample.damageScaleOverride)
        : Math.round(sample.spec.perHitPercent * shareScale);
    // A separately authored finisher is not another orbiting sword. In
    // particular Blood Sword has its own 64,000 fixed slam and bleed.
    const slam = this.updatedSkills ? trig.spec.followupHit : undefined;
    const syntheticHit: SkillHitEvent = slam ? {
      ...slam,
      percentValue: Math.round(slam.percentValue * sample.damageScaleOverride),
      fixedValue: Math.round(slam.fixedValue * sample.damageScaleOverride),
    } : {
      activeTicks: [0, 1],
      hitbox: { x: [-rad, rad], y: [-rad * 0.65, rad * 0.65], z: [0, volleyBox.zMax] },
      damageMode: sample.spec.damageMode,
      percentValue: volleyPct,
      fixedValue: Math.round(sample.spec.perHitFixed * shareScale),
      basePoiseDamage: Math.max(6, Math.round(sample.spec.perHitPoise * Math.min(4, blades.length))),
      hitstopMult: 0.75,
      hitstunTicks: sample.spec.hitstunTicks ?? 22,
      launch: sample.spec.launch ?? { x: 90, y: 0, z: 120 },
      statusInflict: fa.followAttacks ? {type:'immobilize',chance:1,basePower:0,durationTicks:55} : sample.spec.statusInflict,
      vfxType: trig.spec.vfxType ?? sample.spec.vfxType,
    };
    let castMap = this.castTargetHitCounts.get(sample.castId);
    if (!castMap) {
      castMap = {};
      this.castTargetHitCounts.set(sample.castId, castMap);
    }
    const ordered = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
    for (const foe of ordered) {
      if (!isTargetAttackable(foe)) continue;
      if (Math.hypot(foe.x - cx, (foe.y - cy) * 1.45) > rad) continue;
      const prevHits = castMap[foe.uid] ?? 0;
      // When volley shares the homing hit budget (no separate volleyPercentValue), enforce perTargetMaxHitsAcrossArray.
      // When volleyPercentValue is explicitly budgeted separately (e.g. Myriad Swords 4800% finale), perTargetMaxHitsAcrossArray caps homing only!
      if (
        !slam && fa.volleyPercentValue === undefined &&
        fa.perTargetMaxHitsAcrossArray !== undefined &&
        prevHits >= fa.perTargetMaxHitsAcrossArray
      ) {
        continue;
      }
      const hurt = buildHurtbox(foe.x, foe.y, foe.z, foe.state, foe.hurtboxHalfW, foe.hurtboxHalfY, foe.hurtboxHeight);
      const res = adapter.resolvePrimitiveHit({
        castId: sample.castId,
        castTick: sample.castTick,
        sourceSkillId: sample.sourceSkillId,
        sourceSlotKey: sample.sourceSlotKey,
        targetUid: foe.uid,
        hit: syntheticHit,
        worldBox: volleyBox,
        contact: hitContact(volleyBox, hurt, p.facing),
        facing: p.facing,
        element: sample.spec.element,
        paramSnapshot: sample.paramSnapshot ?? trig.paramSnapshot,
        damageScaleOverride: 1.0,
        poiseMult: 1.0,
        isPrimaryDirect: !sample.isShadowReplay,
        isGrabCannon: false,
        isProjectile: true,
        isFieldPulse: false,
        isShadowReplay: sample.isShadowReplay,
        label: trig.spec.hudHintText ?? '剑阵齐射',
      });
      if (res.landed && !slam && fa.volleyPercentValue === undefined) {
        castMap[foe.uid] = prevHits + 1;
      }
    }
    // Consume all remaining orbiting blades of this array cast!
    this.projectiles = this.projectiles.filter(
      (pr) => !(pr.castId === castId && pr.spec.shape === 'floating_array' && pr.arrayPhase === 'orbiting'),
    );
  }

  /**
   * Step all independent projectiles, pending staggered columns, and V36 falling_barrage / floating_array waves.
   * Runs EVERY simulation tick regardless of player activeSkill / idle / hard-CC state.
   */
  public stepProjectiles(adapter: SkillPrimitiveEngineAdapter): void {
    // 0. Spawn due V36 falling_barrage staggered waves in ascending (spawnAtTick, id) order.
    if (adapter.weaponRules >= 36 && this.pendingBarrageWaves.length > 0) {
      this.pendingBarrageWaves.sort((a, b) => a.spawnAtTick - b.spawnAtTick || a.id - b.id);
      const remWaves: PendingBarrageWaveSpawn[] = [];
      for (const w of this.pendingBarrageWaves) {
        if (w.spawnAtTick <= adapter.tick) {
          this.spawnFallingBarrageWaveV36(adapter, {
            castId: w.castId,
            castTick: w.castTick,
            waveIndex: w.waveIndex,
            sourceSkillId: w.sourceSkillId,
            sourceSlotKey: w.sourceSlotKey,
            isShadowReplay: w.isShadowReplay,
            spec: w.spec,
            tierIndex: w.tierIndex,
            areaScale: w.areaScale,
            facing: w.facing,
            zoneCenterX: w.zoneCenterX,
            zoneCenterY: w.zoneCenterY,
            overloadSnap:
              w.elementSnapshot !== undefined
                ? {
                    elementSnapshot: w.elementSnapshot,
                    overloadDamageMult: w.overloadDamageMult ?? 1.0,
                    overloadDefPenPct: w.overloadDefPenPct ?? 0,
                  }
                : null,
            paramSnapshot: w.paramSnapshot,
            damageScaleOverride: w.damageScaleOverride,
          });
        } else {
          remWaves.push(w);
        }
      }
      this.pendingBarrageWaves = remWaves;
    }

    // 1. Spawn due staggered ground columns in ascending id order.
    if (this.pendingColumns.length > 0) {
      this.pendingColumns.sort((a, b) => a.spawnAtTick - b.spawnAtTick || a.id - b.id);
      const remaining: PendingColumnSpawn[] = [];
      for (const col of this.pendingColumns) {
        if (col.spawnAtTick <= adapter.tick) {
          const ent: ActiveProjectileEntity = {
            id: col.id,
            castId: col.castId,
            castTick: col.castTick,
            sourceSkillId: col.sourceSkillId,
            sourceSlotKey: col.sourceSlotKey,
            isShadowReplay: col.isShadowReplay,
            spec: col.spec,
            tierIndex: col.tierIndex,
            tierRow: col.spec.tierRow ?? 'instant',
            areaScale: col.areaScale,
            facing: col.facing,
            originX: col.x,
            originY: col.y,
            prevX: col.x,
            x: col.x,
            y: col.y,
            z: col.z,
            vx: 0,
            vz: 0,
            slantVx: 0,
            halfW: col.spec.halfW,
            halfY: col.spec.halfY,
            height: col.spec.height,
            maxDistancePx: col.spec.maxDistancePx,
            traveledPx: 0,
            ageTicks: 0,
            lifeTicks: col.spec.lifeTicks,
            columnIndex: col.columnIndex,
            columnCount: col.columnCount,
            reflected: false,
            lastHitTickByUid: {},
            hitCountByUid: {},
            ...(col.elementSnapshot !== undefined ? { elementSnapshot: col.elementSnapshot } : {}),
            ...(col.overloadDamageMult !== undefined ? { overloadDamageMult: col.overloadDamageMult } : {}),
            ...(col.overloadDefPenPct !== undefined ? { overloadDefPenPct: col.overloadDefPenPct } : {}),
            ...(col.paramSnapshot ? { paramSnapshot: col.paramSnapshot } : {}),
            barrageImpactTick: -1,
            arraySlotIndex: -1,
            arrayPhase: 'none',
            targetUid: -1,
            arrayNextFireAgeTick: 0,
            damageScaleOverride: col.damageScaleOverride ?? 1.0,
          };
          this.projectiles.push(ent);
          adapter.emitEvent({
            type: 'projectile_spawn',
            tick: adapter.tick,
            castId: ent.castId,
            skillId: ent.sourceSkillId,
            slotKey: ent.sourceSlotKey,
            x: ent.x,
            y: ent.y,
            z: ent.z,
            facing: ent.facing,
            entityId: ent.id,
            tierIndex: ent.tierIndex,
            vfxType: ent.spec.vfxType,
          });
        } else {
          remaining.push(col);
        }
      }
      this.pendingColumns = remaining;
    }

    if (this.projectiles.length === 0) return;

    // 2. Step active projectiles in strict ascending id order; targets in ascending uid order.
    this.projectiles.sort((a, b) => a.id - b.id);
    const orderedTargets = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
    const alive: ActiveProjectileEntity[] = [];
    const newlySpawnedHoming: ActiveProjectileEntity[] = [];
    const arrayPulseFiredCastIds = new Set<number>();

    for (const proj of this.projectiles) {
      proj.ageTicks += 1;
      proj.prevX = proj.x;

      // --- V36 Shape A: falling_barrage ---
      if (adapter.weaponRules >= 36 && proj.spec.shape === 'falling_barrage' && proj.spec.fallingBarrage) {
        const fb = proj.spec.fallingBarrage;
        proj.x = clamp(proj.x + proj.facing * proj.slantVx * FIXED_DT, WALKABLE_X_MIN, adapter.walkXMax);
        proj.z = Math.max(0, proj.z + proj.vz * FIXED_DT);
        if (proj.z <= 0 || (proj.barrageImpactTick > 0 && adapter.tick >= proj.barrageImpactTick)) {
          const impRad = fb.impactRadiusPx * proj.areaScale;
          const impBox: AABB3D = {
            xMin: proj.x - impRad,
            xMax: proj.x + impRad,
            yMin: proj.y - impRad * 0.65,
            yMax: proj.y + impRad * 0.65,
            zMin: 0,
            zMax: Math.max(120, proj.height),
          };
          adapter.onActiveHitbox?.(impBox);
          let castMap = this.castTargetHitCounts.get(proj.castId);
          if (!castMap) {
            castMap = {};
            this.castTargetHitCounts.set(proj.castId, castMap);
          }
          const syntheticHit: SkillHitEvent = {
            activeTicks: [0, 1],
            hitbox: { x: [-impRad, impRad], y: [-impRad * 0.65, impRad * 0.65], z: [0, impBox.zMax] },
            damageMode: proj.spec.damageMode,
            percentValue: proj.spec.perHitPercent,
            fixedValue: proj.spec.perHitFixed,
            basePoiseDamage: proj.spec.perHitPoise,
            hitstopMult: proj.spec.hitstopMult ?? 0.35,
            hitstunTicks: proj.spec.hitstunTicks ?? 16,
            launch: proj.spec.launch ?? { x: 40, y: 0, z: 35 },
            statusInflict: proj.spec.statusInflict,
            vfxType: proj.spec.vfxType,
          };
          for (const foe of orderedTargets) {
            if (!isTargetAttackable(foe)) continue;
            if (Math.hypot(foe.x - proj.x, (foe.y - proj.y) * 1.45) > impRad) continue;
            const prevCastHits = castMap[foe.uid] ?? 0;
            if (fb.maxHitsPerTargetAcrossWaves !== undefined && prevCastHits >= fb.maxHitsPerTargetAcrossWaves) {
              continue;
            }
            const hurt = buildHurtbox(foe.x, foe.y, foe.z, foe.state, foe.hurtboxHalfW, foe.hurtboxHalfY, foe.hurtboxHeight);
            const res = adapter.resolvePrimitiveHit({
              castId: proj.castId,
              castTick: proj.castTick,
              sourceSkillId: proj.sourceSkillId,
              sourceSlotKey: proj.sourceSlotKey,
              targetUid: foe.uid,
              hit: syntheticHit,
              worldBox: impBox,
              contact: hitContact(impBox, hurt, proj.facing),
              facing: proj.facing,
              element: proj.spec.element,
              ...(proj.elementSnapshot !== undefined ? { elementSnapshot: proj.elementSnapshot } : {}),
              ...(proj.overloadDamageMult !== undefined ? { overloadDamageMult: proj.overloadDamageMult } : {}),
              ...(proj.overloadDefPenPct !== undefined ? { overloadDefPenPct: proj.overloadDefPenPct } : {}),
              ...(proj.paramSnapshot ? { paramSnapshot: proj.paramSnapshot } : {}),
              damageScaleOverride: proj.damageScaleOverride,
              poiseMult: 1.0,
              isPrimaryDirect: prevCastHits === 0,
              isGrabCannon: false,
              isProjectile: true,
              isFieldPulse: false,
              isShadowReplay: proj.isShadowReplay,
            });
            if (res.landed) {
              castMap[foe.uid] = prevCastHits + 1;
              this.notifyPrimaryContactOnceByMeta(
                adapter,
                proj.castId,
                proj.sourceSkillId,
                proj.sourceSlotKey,
                foe.uid,
                { x: foe.x, y: foe.y, z: foe.z + 32 },
                proj.castTick,
              );
            }
          }
          // Falling barrage projectile is consumed on ground impact!
          continue;
        }
        if (proj.ageTicks < proj.lifeTicks) alive.push(proj);
        continue;
      }

      // --- V36 Shape B: floating_array (orbiting host blades + spawned homing sub-blades) ---
      if (adapter.weaponRules >= 36 && proj.spec.shape === 'floating_array' && proj.spec.floatingArray) {
        const fa = proj.spec.floatingArray;
        if (proj.arrayPhase === 'orbiting') {
          if (fa.followHost) {
            const pos = this.computeFloatingArrayOrbitPos(
              adapter.player.x,
              adapter.player.y,
              adapter.player.z,
              adapter.player.facing,
              fa,
              Math.max(0, proj.arraySlotIndex),
              proj.ageTicks,
              adapter.walkXMax,
            );
            proj.x = pos.x;
            proj.y = pos.y;
            proj.z = pos.z;
            proj.facing = adapter.player.facing;
          }
          // Idle time must not spend the finite attack budget or cause
          // the next attack to release all of the skipped intervals at once.
          const action=adapter.player.activeSkill;
          const firing=!fa.followAttacks || (!!action?.timeline.hits.length &&
            action.id!==proj.sourceSkillId && (this.arrayHomingFiredByCast.get(proj.castId)??0)<60);
          // Fire autoFireCountPerPulse homing blades per pulse once per castId!
          if (
            firing && proj.ageTicks >= proj.arrayNextFireAgeTick &&
            !arrayPulseFiredCastIds.has(proj.castId) &&
            proj.arraySlotIndex === 0
          ) {
            arrayPulseFiredCastIds.add(proj.castId);
            proj.arrayNextFireAgeTick = proj.ageTicks + fa.autoFireIntervalTicks;
            const inRangeTargets = orderedTargets
              .filter(
                (t) =>
                  isTargetAttackable(t) &&
                  Math.hypot(t.x - proj.x, t.y - proj.y) <= fa.homingRangePx * proj.areaScale,
              )
              .sort(
                (a, b) =>
                  Math.hypot(a.x - proj.x, a.y - proj.y) - Math.hypot(b.x - proj.x, b.y - proj.y) ||
                  a.uid - b.uid,
              );
            if (inRangeTargets.length > 0) {
              for (let k = 0; k < fa.autoFireCountPerPulse; k++) {
                const chosen = inRangeTargets[k % inRangeTargets.length]!;
                const homingEnt: ActiveProjectileEntity = {
                  ...proj,
                  id: this.nextEntityId++,
                  originX: proj.x,
                  originY: proj.y,
                  prevX: proj.x,
                  vx: fa.homingSpeedPxPerSec,
                  vz: 0,
                  ageTicks: 0,
                  lifeTicks: Math.max(24, Math.ceil((fa.homingRangePx * 1.5) / Math.max(80, fa.homingSpeedPxPerSec) / FIXED_DT)),
                  traveledPx: 0,
                  lastHitTickByUid: {},
                  hitCountByUid: {},
                  arrayPhase: 'homing',
                  targetUid: chosen.uid,
                  arrayNextFireAgeTick: 0,
                };
                newlySpawnedHoming.push(homingEnt);
                this.totalArrayHomingFired += 1;
                this.arrayHomingFiredByCast.set(
                  proj.castId,
                  (this.arrayHomingFiredByCast.get(proj.castId) ?? 0) + 1,
                );
                adapter.emitEvent({
                  type: 'projectile_spawn',
                  tick: adapter.tick,
                  castId: homingEnt.castId,
                  skillId: homingEnt.sourceSkillId,
                  slotKey: homingEnt.sourceSlotKey,
                  x: homingEnt.x,
                  y: homingEnt.y,
                  z: homingEnt.z,
                  facing: homingEnt.facing,
                  entityId: homingEnt.id,
                  tierIndex: homingEnt.tierIndex,
                  vfxType: homingEnt.spec.vfxType,
                });
              }
            }
          }
          if (proj.ageTicks < proj.lifeTicks) alive.push(proj);
          continue;
        }
        if (proj.arrayPhase === 'homing') {
          let target = orderedTargets.find((t) => t.uid === proj.targetUid && isTargetAttackable(t));
          if (!target) {
            target = orderedTargets
              .filter((t) => isTargetAttackable(t))
              .sort(
                (a, b) =>
                  Math.hypot(a.x - proj.x, a.y - proj.y) - Math.hypot(b.x - proj.x, b.y - proj.y) ||
                  a.uid - b.uid,
              )[0];
            proj.targetUid = target ? target.uid : -1;
          }
          if (target) {
            const dx = target.x - proj.x;
            const dy = target.y - proj.y;
            const dz = target.z + 36 - proj.z;
            const dist = Math.hypot(dx, dy);
            const step = fa.homingSpeedPxPerSec * FIXED_DT;
            if (dx !== 0) proj.facing = dx >= 0 ? 1 : -1;
            if (dist <= Math.max(24, step + target.hurtboxHalfW * 0.5)) {
              proj.x = target.x;
              proj.y = target.y;
              proj.z = Math.max(0, target.z + 24);
              let castMap = this.castTargetHitCounts.get(proj.castId);
              if (!castMap) {
                castMap = {};
                this.castTargetHitCounts.set(proj.castId, castMap);
              }
              const prevHits = castMap[target.uid] ?? 0;
              if (fa.perTargetMaxHitsAcrossArray === undefined || prevHits < fa.perTargetMaxHitsAcrossArray) {
                const hitBox = buildProjectileBounds(proj, false);
                const hurt = buildHurtbox(
                  target.x,
                  target.y,
                  target.z,
                  target.state,
                  target.hurtboxHalfW,
                  target.hurtboxHalfY,
                  target.hurtboxHeight,
                );
                const syntheticHit: SkillHitEvent = {
                  activeTicks: [0, 1],
                  hitbox: { x: [-proj.halfW, proj.halfW], y: [-proj.halfY, proj.halfY], z: [0, proj.height] },
                  damageMode: proj.spec.damageMode,
                  percentValue: proj.spec.perHitPercent,
                  fixedValue: proj.spec.perHitFixed,
                  basePoiseDamage: proj.spec.perHitPoise,
                  hitstopMult: proj.spec.hitstopMult ?? 0.25,
                  hitstunTicks: proj.spec.hitstunTicks ?? 14,
                  launch: proj.spec.launch ?? { x: 30, y: 0, z: 0 },
                  statusInflict: proj.spec.statusInflict,
                  vfxType: proj.spec.vfxType,
                };
                const res = adapter.resolvePrimitiveHit({
                  castId: proj.castId,
                  castTick: proj.castTick,
                  sourceSkillId: proj.sourceSkillId,
                  sourceSlotKey: proj.sourceSlotKey,
                  targetUid: target.uid,
                  hit: syntheticHit,
                  worldBox: hitBox,
                  contact: hitContact(hitBox, hurt, proj.facing),
                  facing: proj.facing,
                  element: proj.spec.element,
                  ...(proj.paramSnapshot ? { paramSnapshot: proj.paramSnapshot } : {}),
                  damageScaleOverride: proj.damageScaleOverride,
                  poiseMult: 1.0,
                  isPrimaryDirect: prevHits === 0,
                  isGrabCannon: false,
                  isProjectile: true,
                  isFieldPulse: false,
                  isShadowReplay: proj.isShadowReplay,
                });
                if (res.landed) {
                  castMap[target.uid] = prevHits + 1;
                }
              }
              // Consumed on impact!
              continue;
            }
            const ratio = step / Math.max(1, dist);
            proj.x += dx * ratio;
            proj.y += dy * ratio;
            proj.z = Math.max(0, proj.z + dz * Math.min(1, ratio));
            proj.traveledPx += step;
          } else {
            proj.x += proj.facing * fa.homingSpeedPxPerSec * FIXED_DT;
            proj.traveledPx += fa.homingSpeedPxPerSec * FIXED_DT;
          }
          if (proj.ageTicks < proj.lifeTicks && proj.traveledPx < proj.maxDistancePx) {
            alive.push(proj);
          }
          continue;
        }
      }

      if(proj.spin&&!proj.reflected){
        const overlaps=(t:PrimitiveTargetRef,box:AABB3D)=>isTargetAttackable(t)&&
          !(proj.spec.reflectable&&adapter.isTargetReflective?.(t,proj.sourceSkillId))&&
          aabbOverlap3D(box,buildHurtbox(t.x,t.y,t.z,t.state,t.hurtboxHalfW,t.hurtboxHalfY,t.hurtboxHeight));
        const touching=()=>{
          const box=buildProjectileBounds(proj,true);
          return orderedTargets.some(t=>overlaps(t,box));
        };
        if(proj.spin.phase==='rolling_pearl'&&proj.spin.start>=0){
          const previous=buildProjectileBounds(proj,false);
          rollPearl(proj,orderedTargets.filter(t=>overlaps(t,previous)),adapter.tick,adapter.walkXMax);
        }
        const wait=advanceSpin(proj,proj.spin,adapter.player,proj.isShadowReplay,adapter.walkXMax,touching,()=>{
          const command=this.pendingSecondaryTriggers.find(t=>t.castId===proj.castId&&t.specId==='kun_fuma_split');
          if(command)command.expiresTick=adapter.tick+44;
        });
        if(wait){if(proj.ageTicks<proj.lifeTicks)alive.push(proj);continue}
      }else if (proj.spec.shape !== 'ground_column_chain') {
        const nextVx = proj.vx + proj.spec.accelX * FIXED_DT;
        proj.vx = proj.spec.accelX < 0 ? Math.max(proj.spec.minSpeedX, nextVx) : Math.max(0, nextVx);
        const dx = proj.vx * FIXED_DT;
        proj.x += proj.facing * dx;
        if(proj.spec.laneSpeed)proj.y=clamp(proj.y+proj.spec.laneSpeed*FIXED_DT,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
        proj.traveledPx += Math.abs(dx);
      }

      if (proj.spec.growthPerTick) {
        proj.halfW += proj.spec.growthPerTick.halfW * proj.areaScale;
        proj.halfY += proj.spec.growthPerTick.halfY * proj.areaScale;
      }

      // A contact round opens once on the first intersected body (or when
      // it runs out of range). A travelling blade instead bursts at its end.
      const splash=proj.spec.blastRadius;
      if(splash && !proj.reflected){
        const flight=buildProjectileBounds(proj,true);
        const end=proj.traveledPx>=proj.maxDistancePx || proj.ageTicks>=proj.lifeTicks ||
          proj.x<=WALKABLE_X_MIN || proj.x>=adapter.walkXMax;
        const touched=!proj.spec.explodeAtEnd && orderedTargets.some(foe=>
          isTargetAttackable(foe) && aabbOverlap3D(flight,buildHurtbox(foe.x,foe.y,foe.z,foe.state,
            foe.hurtboxHalfW,foe.hurtboxHalfY,foe.hurtboxHeight)) &&
          !(proj.spec.reflectable && adapter.isTargetReflective?.(foe,proj.sourceSkillId)));
        if(end||touched){
          proj.x=proj.prevX=clamp(proj.x,WALKABLE_X_MIN,adapter.walkXMax);
          proj.vx=0;proj.z=0;proj.ageTicks=0;proj.lifeTicks=9;proj.traveledPx=0;
          proj.halfW=splash*proj.areaScale;proj.halfY=proj.halfW*.74;proj.height=130*proj.areaScale;
          proj.hitCountByUid={};proj.lastHitTickByUid={};
          if(this.detailedCasts&&proj.sourceSkillId==='brawler_e'){
            // Land and burst at the real collision site. Leave a five-second
            // poison pool there, retaining this launch even after recovery.
            const s=proj.spec;
            this.insertField(adapter,proj.castId,proj.castTick,proj.sourceSkillId,proj.sourceSlotKey,{
              kind:'hazard_zone',shape:'circle',dedupeKey:'brawler_venom_pool',maxInstancesSameKind:2,
              radiusPx:splash,durationTicks:301,pulsePeriodTicks:60,initialDelayTicks:59,
              damageMode:s.damageMode,element:s.element,clearOnRoomExit:true,vfxType:'venom_pool',
              perPulseFixed:Math.round(s.perHitFixed*.018),perPulsePercent:Math.round(s.perHitPercent*.018),
              perPulsePoise:0,statusInflict:{type:'slow',chance:1,basePower:0,durationTicks:70},
            },proj.areaScale,{isShadowReplay:proj.isShadowReplay,damageScaleOverride:proj.damageScaleOverride,
              paramSnapshot:proj.paramSnapshot,originOverride:{x:proj.x,y:proj.y}});
            proj.lifeTicks=34;
            proj.spec={...s,maxHitsPerTarget:6,perTargetHitIntervalTicks:5,launch:{x:0,y:0,z:0},hitstopMult:.17};
          }
          proj.spec={...proj.spec,blastRadius:undefined,speedX:0,accelX:0,pierce:true,reflectable:false,
            vfxType:proj.spec.explodeAtEnd&&proj.sourceSkillId==='dk_s'?'dark_wave_burst':'shell_burst'};
        }
      }
      // Keep the tail visible between impacts. The poison bomb has five
      // distinct explosion frames after landing, not a lingering hitbox.
      const blast=proj.spec.vfxType==='shell_burst'||proj.spec.vfxType==='dark_wave_burst';
      const venom=blast&&this.detailedCasts&&proj.sourceSkillId==='brawler_e';
      if(blast&&proj.ageTicks>0&&(!venom||proj.ageTicks%5!==0||proj.ageTicks>25)){
        if(proj.ageTicks<proj.lifeTicks)alive.push(proj);
        continue;
      }
      // Swept volume across [prevX, x] prevents fast waves from tunneling past thin targets.
      const sweptBox = buildProjectileBounds(proj, true);
      adapter.onActiveHitbox?.(buildProjectileBounds(proj, false));
      adapter.onProjectileStep?.(proj.sourceSkillId, sweptBox, proj.facing);
      let consumed = false;

      for (const foe of orderedTargets) {
        if (!isTargetAttackable(foe)) continue;
        const hurt = buildHurtbox(
          foe.x,
          foe.y,
          foe.z,
          foe.state,
          foe.hurtboxHalfW,
          foe.hurtboxHalfY,
          foe.hurtboxHeight,
        );
        if (!aabbOverlap3D(sweptBox, hurt)) continue;
        const ice=this.revisedCasts && proj.spec.tag==='el_ice_wall_barrier' && proj.spec.speedX===0;
        if ((ice||blast) && !overlapsSweep(sweptBox,hurt)) continue;
        if(ice&&proj.ageTicks>2)continue;

        // Single-time reflection check (already reflected projectiles NEVER ping-pong again).
        if (proj.spec.reflectable && !proj.reflected && adapter.isTargetReflective?.(foe, proj.sourceSkillId)) {
          proj.reflected = true;
          proj.facing = (proj.facing === 1 ? -1 : 1) as Facing;
          proj.traveledPx = 0;
          adapter.emitEvent({
            type: 'projectile_reflect',
            tick: adapter.tick,
            castId: proj.castId,
            skillId: proj.sourceSkillId,
            slotKey: proj.sourceSlotKey,
            targetUid: foe.uid,
            entityId: proj.id,
            x: proj.x,
            y: proj.y,
            z: proj.z,
            facing: proj.facing,
            vfxType: proj.spec.vfxType,
          });
          break;
        }

        if (proj.reflected) continue;

        const limit=proj.spec.columnHitLimit;
        const columnHits=limit?(this.castTargetHitCounts.get(proj.castId)?.[foe.uid]??0):0;
        if(limit && (columnHits>=limit||proj.ageTicks>2))continue;
        const hitsSoFar = proj.hitCountByUid[foe.uid] ?? 0;
        if (hitsSoFar >= proj.spec.maxHitsPerTarget) continue;
        const lastTick = proj.lastHitTickByUid[foe.uid];
        if (lastTick !== undefined && adapter.tick - lastTick < proj.spec.perTargetHitIntervalTicks) {
          continue;
        }

        const contact = hitContact(sweptBox, hurt, proj.facing);
        const syntheticHit: SkillHitEvent = {
          activeTicks: [0, 1],
          hitbox: {
            x: [-proj.halfW, proj.halfW],
            y: [-proj.halfY, proj.halfY],
            z: [0, proj.height],
          },
          damageMode: proj.spec.damageMode,
          percentValue: proj.spec.perHitPercent,
          fixedValue: proj.spec.perHitFixed,
          basePoiseDamage: proj.spec.perHitPoise,
          hitstopMult: proj.spec.hitstopMult ?? 0.55,
          hitstunTicks: proj.spec.hitstunTicks ?? 20,
          launch: proj.spec.launch ?? { x: proj.spec.pushVx * 0.45, y: 0, z: 0 },
          statusInflict: proj.spec.statusInflict,
          vfxType: proj.spec.vfxType,
        };
        if(limit&&columnHits>0)syntheticHit.statusInflict=null;
        if(proj.spin)spinContact(syntheticHit,proj.spin,hitsSoFar,proj.sourceSkillId);
        const wave=this.detailedCasts && proj.sourceSkillId==='dk_s' && proj.spec.explodeAtEnd;
        if(venom&&hitsSoFar)syntheticHit.statusInflict=null;
        const share=venom?(proj.ageTicks===0?.16:.15):!proj.spec.explodeAtEnd ? 1 : blast ? .35 : .65/(wave?proj.spec.maxHitsPerTarget:1);

        const res = adapter.resolvePrimitiveHit({
          castId: proj.castId,
          castTick: proj.castTick,
          sourceSkillId: proj.sourceSkillId,
          sourceSlotKey: proj.sourceSlotKey,
          targetUid: foe.uid,
          hit: syntheticHit,
          silverRound: proj.silverRound,
          worldBox: sweptBox,
          contact,
          facing: proj.facing,
          element: proj.spec.element,
          ...(proj.elementSnapshot !== undefined ? { elementSnapshot: proj.elementSnapshot } : {}),
          ...(proj.overloadDamageMult !== undefined ? { overloadDamageMult: proj.overloadDamageMult } : {}),
          ...(proj.overloadDefPenPct !== undefined ? { overloadDefPenPct: proj.overloadDefPenPct } : {}),
          ...(proj.paramSnapshot ? { paramSnapshot: proj.paramSnapshot } : {}),
          damageScaleOverride: proj.damageScaleOverride * share,
          poiseMult: share,
          isPrimaryDirect: hitsSoFar === 0 && columnHits===0,
          isGrabCannon: false,
          isProjectile: true,
          isFieldPulse: false,
          isShadowReplay: proj.isShadowReplay,
        });

        if (res.landed) {
          if(limit){
            const tally=this.castTargetHitCounts.get(proj.castId)??{};
            tally[foe.uid]=columnHits+1;
            this.castTargetHitCounts.set(proj.castId,tally);
          }
          proj.lastHitTickByUid[foe.uid] = adapter.tick;
          proj.hitCountByUid[foe.uid] = hitsSoFar + 1;
          this.notifyPrimaryContactOnceByMeta(
            adapter,
            proj.castId,
            proj.sourceSkillId,
            proj.sourceSlotKey,
            foe.uid,
            contact,
            proj.castTick,
          );

          if (foe.hp > 0 && !foe.anchored && !foe.isSuperArmored) {
            if (ice) {
              const delta=foe.x-proj.x;
              foe.x=clamp(foe.x+Math.sign(delta||proj.facing)*45*proj.areaScale,WALKABLE_X_MIN,adapter.walkXMax);
            }
            if (proj.spec.pushVx > 0) {
              foe.x = clamp(
                foe.x + proj.facing * proj.spec.pushVx * FIXED_DT * 3.5,
                WALKABLE_X_MIN,
                adapter.walkXMax,
              );
            }
            if (proj.spec.pullStrength > 0) {
              const dist = Math.hypot(proj.x - foe.x, (proj.y - foe.y) * 1.4);
              if (dist > 8) {
                const step = Math.min(proj.spec.pullStrength / Math.max(0.6, foe.weight), dist);
                foe.x = clamp(foe.x + ((proj.x - foe.x) / dist) * step, WALKABLE_X_MIN, adapter.walkXMax);
                foe.y = clamp(foe.y + ((proj.y - foe.y) / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
              }
            }
          }

          if (!proj.spec.pierce) {
            consumed = true;
            break;
          }
        }
      }

      const outOfBounds = proj.x < WALKABLE_X_MIN - 64 || proj.x > adapter.walkXMax + 64;
      const reachedDist =
        proj.spec.shape !== 'ground_column_chain' && proj.traveledPx >= proj.maxDistancePx;
      const expired = proj.ageTicks >= proj.lifeTicks;
      if (!consumed && !outOfBounds && !reachedDist && !expired) {
        alive.push(proj);
      }
    }

    if (newlySpawnedHoming.length > 0) {
      alive.push(...newlySpawnedHoming);
    }
    this.projectiles = alive;

    // Prune cross-wave / cross-array cast hit-cap maps for casts with no live/pending projectiles.
    if (this.castTargetHitCounts.size > 0) {
      const activeCastIds = new Set<number>();
      for (const pr of this.projectiles) activeCastIds.add(pr.castId);
      for (const w of this.pendingBarrageWaves) activeCastIds.add(w.castId);
      for (const q of this.pendingColumns) if(q.spec.columnHitLimit)activeCastIds.add(q.castId);
      for (const cid of [...this.castTargetHitCounts.keys()]) {
        if (!activeCastIds.has(cid)) this.castTargetHitCounts.delete(cid);
      }
    }
  }

  /**
   * Step all unified fields (auras, hazard zones, line traps, moving orbs, turrets, summons, shadow recorders).
   * Runs EVERY tick independently of player activeSkill state.
   */
  public stepFields(adapter: SkillPrimitiveEngineAdapter): void {
    if (adapter.weaponRules >= 36 && this.summonsHoldFire && this.summonsHoldFireUntilTick > 0 && adapter.tick >= this.summonsHoldFireUntilTick + Number(this.legacyV36Playback)) {
      this.summonsHoldFire = false;
      this.summonsHoldFireUntilTick = 0;
    }
    if (this.fields.length === 0) return;

    this.fields.sort((a, b) => a.id - b.id);
    const orderedTargets = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
    const alive: ActiveFieldEntity[] = [];
    const improved =
      adapter.weaponRules >= 36 &&
      adapter.player.buffs.some((b) => b.id === 'buff_mechanic' && b.remainingTicks > 0);

    for (const field of this.fields) {
      if (field.exploded || field.burstTriggered) continue;
      if(field.sourceSkillId==='asura_e'&&field.spec.initialDelayTicks&&field.spec.lastPulse&&
        this.lastEdges.jump&&adapter.player.activeSkill?.id===field.sourceSkillId&&!field.isShadowReplay){
        field.remainingTicks=2;
        field.nextPulseTick=adapter.tick;
      }
      field.ageTicks += 1;
      field.remainingTicks -= 1;

      if (adapter.weaponRules >= 36) {
        if (field.frenzyRemainingTicks > 0) field.frenzyRemainingTicks -= 1;
        if (field.whipBuffTicks > 0) field.whipBuffTicks -= 1;
        if (field.attackCycleCdTicks > 0) field.attackCycleCdTicks -= 1;

        const mode = field.spec.behaviorMode;

        // 1. V36 Single-Track Mechanic RX-78 Seeker Bomb (contact <=48px / timeout / manual mutually exclusive, 1 blast -> destroy)
        if (mode === 'rx78_seeker_bomb') {
          if (field.detonateTarget) {
            const dt = field.detonateTarget;
            const dist = Math.hypot(dt.x - field.x, dt.y - field.y);
            if (dist <= 18 || field.remainingTicks <= 0) {
              field.x = clamp(dt.x, WALKABLE_X_MIN + 16, adapter.walkXMax - 16);
              field.y = clamp(dt.y, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
              this.settleSingleBlastFieldV36(
                adapter,
                field,
                orderedTargets,
                dt.sourceSkillId,
                dt.sourceSlotKey,
                dt.damageRate,
                dt.radiusOverridePx,
                dt.damageMultOverride,
              );
              continue;
            }
            const step = Math.min(720 * FIXED_DT, dist);
            field.x = clamp(field.x + ((dt.x - field.x) / dist) * step, WALKABLE_X_MIN, adapter.walkXMax);
            field.y = clamp(field.y + ((dt.y - field.y) / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
            field.facing = dt.x >= field.x ? 1 : -1;
            alive.push(field);
            continue;
          }

          let nearest: PrimitiveTargetRef | undefined;
          let bestDist = Infinity;
          for (const foe of orderedTargets) {
            if (!isTargetAttackable(foe)) continue;
            const d = Math.hypot(foe.x - field.x, (foe.y - field.y) * 1.45);
            if (d < bestDist) {
              bestDist = d;
              nearest = foe;
            }
          }

          const speed = (field.spec.moveSpeedPxPerSec ?? 235) * (improved ? 1.4 : 1.0);
          if (nearest) {
            const rawDist = Math.hypot(nearest.x - field.x, nearest.y - field.y);
            if (rawDist > 2) {
              const step = Math.min(speed * FIXED_DT, rawDist);
              field.x = clamp(field.x + ((nearest.x - field.x) / rawDist) * step, WALKABLE_X_MIN, adapter.walkXMax);
              field.y = clamp(field.y + ((nearest.y - field.y) / rawDist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
              field.facing = nearest.x >= field.x ? 1 : -1;
            }
          } else {
            field.x = clamp(field.x + field.facing * speed * 0.45 * FIXED_DT, WALKABLE_X_MIN + 16, adapter.walkXMax - 16);
          }

          const contactDist = field.spec.contactExplodeDistPx ?? 48;
          const postDist = nearest ? Math.hypot(nearest.x - field.x, (nearest.y - field.y) * 1.45) : Infinity;
          if (field.countdownRemainingTicks > 0) field.countdownRemainingTicks -= 1;

          if (postDist <= contactDist || field.remainingTicks <= 0 || field.countdownRemainingTicks <= 0) {
            this.settleSingleBlastFieldV36(
              adapter,
              field,
              orderedTargets,
              field.sourceSkillId,
              field.sourceSlotKey,
              1.0,
            );
            continue;
          }
          alive.push(field);
          continue;
        }

        // 2. V36 Single-Track Mechanic EZ-8 Countdown Bomb (70t / improved 56t silent countdown -> 1.65x blast -> destroy)
        if (mode === 'ez8_countdown_bomb') {
          if (field.detonateTarget) {
            const dt = field.detonateTarget;
            const dist = Math.hypot(dt.x - field.x, dt.y - field.y);
            if (dist <= 18 || field.remainingTicks <= 0) {
              field.x = clamp(dt.x, WALKABLE_X_MIN + 16, adapter.walkXMax - 16);
              field.y = clamp(dt.y, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
              this.settleSingleBlastFieldV36(
                adapter,
                field,
                orderedTargets,
                dt.sourceSkillId,
                dt.sourceSlotKey,
                dt.damageRate,
                dt.radiusOverridePx,
                dt.damageMultOverride,
              );
              continue;
            }
            const step = Math.min(720 * FIXED_DT, dist);
            field.x = clamp(field.x + ((dt.x - field.x) / dist) * step, WALKABLE_X_MIN, adapter.walkXMax);
            field.y = clamp(field.y + ((dt.y - field.y) / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
            field.facing = dt.x >= field.x ? 1 : -1;
            alive.push(field);
            continue;
          }

          if (field.countdownRemainingTicks > 0) field.countdownRemainingTicks -= 1;
          if (field.countdownRemainingTicks <= 0 || field.remainingTicks <= 0) {
            this.settleSingleBlastFieldV36(
              adapter,
              field,
              orderedTargets,
              field.sourceSkillId,
              field.sourceSlotKey,
              1.0,
            );
            continue;
          }
          alive.push(field);
          continue;
        }

        // 3. V36 Single-Track Mechanic G-1 (24t) / G-2 (30t + 0.12 DR) / G-3 (12t!) Tri-Form Drone
        if (mode === 'g_series_tri_form') {
          if (field.remainingTicks <= 0) continue;
          const p = adapter.player;
          let nearest: PrimitiveTargetRef | undefined;
          let bestDist = Infinity;
          for (const foe of orderedTargets) {
            if (!isTargetAttackable(foe)) continue;
            const d = Math.hypot(foe.x - p.x, (foe.y - p.y) * 1.45);
            if (d < bestDist) {
              bestDist = d;
              nearest = foe;
            }
          }

          const drone=DRONE_FORMS[field.droneForm];
          const basePeriod = drone.period;
          const effPeriod = improved ? Math.max(4, Math.round(basePeriod * 0.8)) : basePeriod;

          if (field.droneForm === 1) {
            const ang = field.ageTicks * 0.08;
            field.x = clamp(p.x + Math.cos(ang) * 92, WALKABLE_X_MIN + 12, adapter.walkXMax - 12);
            field.y = clamp(p.y + Math.sin(ang) * 34, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
            field.z = 54;
          } else if (field.droneForm === 2) {
            const ang = field.ageTicks * 0.14;
            field.x = clamp(p.x + Math.cos(ang) * 58, WALKABLE_X_MIN + 12, adapter.walkXMax - 12);
            field.y = clamp(p.y + Math.sin(ang) * 26, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
            field.z = 44;
          } else if (field.droneForm === 4) {
            // Fire a slow broadside from above the operator, with splash at the target.
            field.x = clamp(p.x + p.facing * 70, WALKABLE_X_MIN + 12, adapter.walkXMax - 12);
            field.y = p.y + Math.sin(field.ageTicks * .06) * 9;
            field.z = 77;
          } else {
            // G-3 Predator locks directly over nearest enemy (or hovers in front of player)
            const lockX = nearest ? nearest.x : p.x + p.facing * 96;
            const lockY = nearest ? nearest.y : p.y;
            field.x = clamp(lockX, WALKABLE_X_MIN + 12, adapter.walkXMax - 12);
            field.y = clamp(lockY, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
            field.z = 86;
          }
          field.facing = nearest ? (nearest.x >= p.x ? 1 : -1) : p.facing;

          if (adapter.tick >= field.nextPulseTick) {
            field.nextPulseTick = adapter.tick + effPeriod;
            const reachPx = drone.reach * field.areaScale;
            const formMult = drone.power;
            const targetsToHit: PrimitiveTargetRef[] = [];
            if (field.droneForm === 2) {
              for (const foe of orderedTargets) {
                if (!isTargetAttackable(foe)) continue;
                if (Math.hypot(foe.x - p.x, (foe.y - p.y) * 1.5) <= reachPx) {
                  targetsToHit.push(foe);
                }
              }
            } else if (nearest && bestDist <= reachPx) {
              targetsToHit.push(nearest);
              if (field.droneForm === 4) {
                for (const foe of orderedTargets) {
                  if (foe.uid === nearest.uid || !isTargetAttackable(foe)) continue;
                  if (Math.hypot(foe.x-nearest.x, (foe.y-nearest.y)*1.5) <= 110*field.areaScale) targetsToHit.push(foe);
                  if (targetsToHit.length === 3) break;
                }
              }
            }

            if (targetsToHit.length > 0 && field.spec.damageMode) {
              const pulseHit: SkillHitEvent = {
                activeTicks: [0, 1],
                hitbox: {
                  x: [-reachPx, reachPx],
                  y: [-reachPx * 0.65, reachPx * 0.65],
                  z: [0, 150],
                },
                damageMode: field.spec.damageMode,
                percentValue: Math.round((field.spec.perPulsePercent ?? 280) * formMult),
                fixedValue: Math.round((field.spec.perPulseFixed ?? 0) * formMult),
                basePoiseDamage: field.spec.perPulsePoise ?? 4,
                hitstopMult: 0.2,
                hitstunTicks: 12,
                launch: { x: 0, y: 0, z: 0 },
                statusInflict:
                  field.droneForm === 2
                    ? { type: 'electrocution', chance: 0.25, basePower: 140 }
                    : field.spec.statusInflict ?? null,
                vfxType: field.spec.vfxType,
              };
              const box: AABB3D = {
                xMin: field.x - reachPx,
                xMax: field.x + reachPx,
                yMin: field.y - reachPx * 0.65,
                yMax: field.y + reachPx * 0.65,
                zMin: 0,
                zMax: 150,
              };
              for (const foe of targetsToHit) {
                const contact = { x: foe.x, y: foe.y, z: foe.z + 32 };
                const res = adapter.resolvePrimitiveHit({
                  castId: field.castId,
                  castTick: field.castTick,
                  sourceSkillId: field.sourceSkillId,
                  sourceSlotKey: field.sourceSlotKey,
                  targetUid: foe.uid,
                  hit: pulseHit,
                  worldBox: box,
                  contact,
                  facing: field.facing,
                  element: field.spec.element ?? 'light',
                  ...(field.paramSnapshot ? { paramSnapshot: field.paramSnapshot } : {}),
                  damageScaleOverride: field.damageScaleOverride,
                  poiseMult: 1.0,
                  isPrimaryDirect: false,
                  isGrabCannon: false,
                  isProjectile: false,
                  isFieldPulse: true,
                  isShadowReplay: Boolean(field.isShadowReplay),
                });
                if (res.landed) {
                  field.lastHitTickByUid[foe.uid] = adapter.tick;
                }
              }
              field.lastFireAgeTicks = field.ageTicks;
              field.pulsesDelivered += 1;
              adapter.emitEvent({
                type: 'field_pulse',
                tick: adapter.tick,
                castId: field.castId,
                skillId: field.sourceSkillId,
                slotKey: field.sourceSlotKey,
                entityId: field.id,
                x: field.x,
                y: field.y,
                z: field.z,
                facing: field.facing,
                radiusPx: reachPx,
                vfxType: field.spec.vfxType,
              });
            }
          }
          alive.push(field);
          continue;
        }

        // 4. V36 Single-Track Summoner Multi-Skill Summon (40s/2400t, Frenzy, Whip, Focus, HoldFire, multiAttackCycle[])
        if (mode === 'multi_skill_summon') {
          if (field.remainingTicks <= 0) continue;
          const p = adapter.player;
          const holdFire = Boolean(this.summonsHoldFire && field.spec.commandHooks?.acceptsRecallHoldFire);
          let target: PrimitiveTargetRef | undefined;
          if (!holdFire) {
            if (
              this.fieldFocusTargetUid !== null &&
              adapter.tick <= this.fieldFocusUntilTick &&
              field.spec.commandHooks?.acceptsFocusMark
            ) {
              const focused = orderedTargets.find(
                (e) => e.uid === this.fieldFocusTargetUid && isTargetAttackable(e),
              );
              if (focused) target = focused;
            }
            if (!target) {
              let bestDist = Infinity;
              for (const foe of orderedTargets) {
                if (!isTargetAttackable(foe)) continue;
                const d = Math.hypot(foe.x - field.x, foe.y - field.y);
                if (d < bestDist) {
                  bestDist = d;
                  target = foe;
                }
              }
            }
          }

          // Movement (with Frenzy speed multiplier)
          if (field.spec.moveSpeedPxPerSec) {
            const speedMult = field.frenzyRemainingTicks > 0 ? field.frenzySpeedMult : 1.0;
            const anchorX = holdFire
              ? p.x - p.facing * 44
              : target
                ? target.x
                : p.x + p.facing * 48;
            const anchorY = holdFire ? p.y : target ? target.y : p.y;
            const approachSign: Facing =
              !holdFire && target ? (p.x <= target.x ? 1 : -1) : p.facing;
            const slot = resolveSummonFormationSlotV35(field, this.fields, approachSign);
            const destX = clamp(anchorX + slot.dx, WALKABLE_X_MIN + 18, adapter.walkXMax - 18);
            const destY = clamp(anchorY + slot.dy, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
            const dist = Math.hypot(destX - field.x, destY - field.y);
            if (dist > 4) {
              const step = Math.min(field.spec.moveSpeedPxPerSec * speedMult * FIXED_DT, dist);
              field.x = clamp(field.x + ((destX - field.x) / dist) * step, WALKABLE_X_MIN, adapter.walkXMax);
              field.y = clamp(field.y + ((destY - field.y) / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
            }
            if (target && Math.abs(target.x - field.x) > 4) {
              field.facing = target.x >= field.x ? 1 : -1;
            } else {
              field.facing = p.facing;
            }
          }

          // Attack Cycle execution (paused when summonsHoldFire is active)
          const cycle = field.spec.multiAttackCycle;
          if (!holdFire && cycle && cycle.length > 0 && target && adapter.tick >= field.nextPulseTick && field.attackCycleCdTicks <= 0) {
            const roses=field.sourceSkillId==='spitfire_r'&&field.spec.initialDelayTicks===7&&cycle.length===2;
            const shell=field.pulsesDelivered>=65;
            const entry = cycle[roses?Number(shell):field.attackCycleIndex % cycle.length]!;
            const shot=roses?{...entry.hit}:entry.hit;
            if(roses){
              const i=field.pulsesDelivered-(shell?65:0),count=shell?8:65;
              for(const stat of ['percentValue','fixedValue','basePoiseDamage'] as const){
                const total=entry.hit[stat]*(shell?12:13);
                shot[stat]=Math.round(total*(i+1)/count)-Math.round(total*i/count);
              }
            }
            const reach = Math.max(field.radiusPx, entry.rangePx * field.areaScale);
            const distToTarget = Math.hypot(target.x - field.x, (target.y - field.y) * 1.55);
            if (distToTarget <= reach) {
              field.attackCycleIndex = (field.attackCycleIndex + 1) % cycle.length;
              const frenzyPeriod = field.frenzyRemainingTicks > 0 ? field.frenzyPeriodMult : 1.0;
              const whipPeriod = field.whipBuffTicks > 0 ? field.whipPeriodMult : 1.0;
              const nextCd = Math.max(4, Math.round(entry.cooldownTicks * frenzyPeriod * whipPeriod));
              field.attackCycleCdTicks = nextCd;
              field.nextPulseTick = adapter.tick + nextCd;

              const dmgMult =
                (field.whipBuffTicks > 0 ? field.whipDamageMult : 1.0) * field.damageScaleOverride;

              const attackBox: AABB3D = {
                xMin: field.x - reach,
                xMax: field.x + reach,
                yMin: field.y - reach * 0.65,
                yMax: field.y + reach * 0.65,
                zMin: 0,
                zMax: 140,
              };
              for (const foe of orderedTargets) {
                if (!isTargetAttackable(foe)) continue;
                const d = Math.hypot(foe.x - field.x, (foe.y - field.y) * 1.55);
                if (d > reach) continue;
                const contact = { x: foe.x, y: foe.y, z: foe.z + 32 };
                const focusMult =
                  this.fieldFocusTargetUid === foe.uid &&
                  adapter.tick <= this.fieldFocusUntilTick &&
                  field.spec.commandHooks?.acceptsFocusMark
                    ? 1.15
                    : 1.0;
                const res = adapter.resolvePrimitiveHit({
                  castId: field.castId,
                  castTick: field.castTick,
                  sourceSkillId: field.sourceSkillId,
                  sourceSlotKey: field.sourceSlotKey,
                  targetUid: foe.uid,
                  hit: shot,
                  worldBox: attackBox,
                  contact,
                  facing: field.facing,
                  element: field.spec.element,
                  ...(field.paramSnapshot ? { paramSnapshot: field.paramSnapshot } : {}),
                  damageScaleOverride: dmgMult * focusMult,
                  poiseMult: 1.0,
                  isPrimaryDirect: false,
                  isGrabCannon: false,
                  isProjectile: false,
                  isFieldPulse: true,
                  isShadowReplay: Boolean(field.isShadowReplay),
                });
                if (res.landed) {
                  field.lastHitTickByUid[foe.uid] = adapter.tick;
                }
              }
              if(roses)field.lastFireAgeTicks=field.ageTicks;
              field.pulsesDelivered += 1;
              adapter.emitEvent({
                type: 'field_pulse',
                tick: adapter.tick,
                castId: field.castId,
                skillId: field.sourceSkillId,
                slotKey: field.sourceSlotKey,
                entityId: field.id,
                x: field.x,
                y: field.y,
                z: field.z,
                facing: field.facing,
                radiusPx: reach,
                vfxType: entry.vfxType,
                text: entry.label,
              });
            }
          }
          alive.push(field);
          continue;
        }

        // 5. V36 Kunoichi Six Paths shadow_recorder: NO periodic auto-drain; Step ④ timeout burst at 480t!
        if (field.spec.kind === 'shadow_recorder') {
          if (field.remainingTicks <= 0) {
            if (!field.burstTriggered && field.recordedSkills.length > 0) {
              this.triggerShadowReplayBurstV36(adapter, field);
            }
            continue;
          }
          alive.push(field);
          continue;
        }
      }

      // Standard fields (V34/V35 bit-exact path + V36 shadow_clone_finish / fire-field pulse conservation)
      if (field.remainingTicks <= 0) continue;

      if(field.sourceSkillId==='sm_hurricane_blade'&&field.spec.initialDelayTicks&&field.spec.lastPulse&&field.ageTicks<=44)
        field.x=clamp(field.x+field.facing*2.5,WALKABLE_X_MIN,adapter.walkXMax);
      const sensor=field.spec.dedupeKey==='spitfire_sensor_arc';
      if(sensor&&!field.pulsesDelivered){
        // Only a target in the forward fan can set off the mine. A manual
        // trigger and the failsafe timer still work with an empty sensor.
        const near=field.ageTicks>=8&&orderedTargets.some(t=>isTargetAttackable(t)&&inMineArc(field,t));
        if(near||adapter.tick>=field.nextPulseTick){
          field.nextPulseTick=adapter.tick;
          field.remainingTicks=2*field.spec.pulsePeriodTicks+2;
        }
      }
      if(field.rideBuff){
        if(!adapter.player.buffs.some(b=>b.id===field.rideBuff&&b.remainingTicks>0))continue;
        field.facing=adapter.player.facing;
        field.x=clamp(adapter.player.x+field.facing*(field.spec.spawnOffsetX??0),WALKABLE_X_MIN,adapter.walkXMax);
        field.y=adapter.player.y;
        if(field.rideBuff==='form:witch_drill')field.spec.pullPxPerTick=adapter.player.activeSkill?.id==='witch_drill_boost'?5:0;
      }
      // The thundercloud follows its caster. Its pulse selects targets, not
      // its movement. Other orbs still pursue the nearest enemy.
      if (this.updatedSkills && adapter.weaponRules >= 36 && field.spec.dedupeKey === 'asura_thunder_cloud') {
        field.x = adapter.player.x + adapter.player.facing * 20;
        field.y = adapter.player.y;
      } else if ((field.spec.kind === 'moving_orb' || field.spec.kind === 'summon_ai') && field.spec.moveSpeedPxPerSec) {
        let nearest: PrimitiveTargetRef | undefined;
        let bestDist = Infinity;
        for (const foe of orderedTargets) {
          if (!isTargetAttackable(foe)) continue;
          const d = Math.hypot(foe.x - field.x, foe.y - field.y);
          if (d < bestDist) {
            bestDist = d;
            nearest = foe;
          }
        }
        if (adapter.weaponRules >= 35 && field.spec.kind === 'summon_ai') {
          const anchorX = nearest ? nearest.x : adapter.player.x + adapter.player.facing * 48;
          const anchorY = nearest ? nearest.y : adapter.player.y;
          const approachSign: Facing = nearest
            ? adapter.player.x <= nearest.x
              ? 1
              : -1
            : adapter.player.facing;
          const slot = resolveSummonFormationSlotV35(field, this.fields, approachSign);
          const destX = clamp(anchorX + slot.dx, WALKABLE_X_MIN + 18, adapter.walkXMax - 18);
          const destY = clamp(anchorY + slot.dy, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
          const dist = Math.hypot(destX - field.x, destY - field.y);
          if (dist > 4) {
            const step = Math.min(field.spec.moveSpeedPxPerSec * FIXED_DT, dist);
            field.x = clamp(field.x + ((destX - field.x) / dist) * step, WALKABLE_X_MIN, adapter.walkXMax);
            field.y = clamp(field.y + ((destY - field.y) / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
          }
          if (nearest && Math.abs(nearest.x - field.x) > 4) {
            field.facing = nearest.x >= field.x ? 1 : -1;
          }
        } else {
          const destX = nearest ? nearest.x : adapter.player.x + adapter.player.facing * 48;
          const destY = nearest ? nearest.y : adapter.player.y;
          const dist = Math.hypot(destX - field.x, destY - field.y);
          if (dist > 36) {
            const step = Math.min(field.spec.moveSpeedPxPerSec * FIXED_DT, dist);
            field.x = clamp(field.x + ((destX - field.x) / dist) * step, WALKABLE_X_MIN, adapter.walkXMax);
            field.y = clamp(field.y + ((destY - field.y) / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
          }
        }
      }

      // Suction pull for hazard/moving fields.
      if (field.spec.pullPxPerTick && field.spec.pullPxPerTick > 0) {
        for (const foe of orderedTargets) {
          if (!isTargetAttackable(foe) || foe.anchored || foe.isSuperArmored) continue;
          const dist = Math.hypot(field.x - foe.x, (field.y - foe.y) * 1.5);
          if (dist > 10 && dist <= field.radiusPx) {
            const step = Math.min(field.spec.pullPxPerTick, dist);
            foe.x = clamp(foe.x + ((field.x - foe.x) / dist) * step, WALKABLE_X_MIN, adapter.walkXMax);
            foe.y = clamp(foe.y + ((field.y - foe.y) / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
          }
        }
      }

      // Reserve the next autonomous cut while Ghost Resonance is winding up.
      // A missed or interrupted finisher must leave the original due tick intact.
      const resonance = this.activeCast;
      const reserveSlash = adapter.weaponRules >= 36 && this.updatedSkills &&
        field.spec.dedupeKey === 'iw_phantom' && !field.isShadowReplay &&
        resonance?.skill.id === 'voy_ink_walker_W' && !!resonance.spec.channel &&
        !resonance.isShadowReplay && !resonance.channelFinisherFired;
      if (!reserveSlash && adapter.tick >= field.nextPulseTick) {
        field.nextPulseTick = adapter.tick + field.spec.pulsePeriodTicks;

        if (field.spec.kind === 'shadow_recorder') {
          if (field.replayCursor < field.recordedSkills.length) {
            const rec = field.recordedSkills[field.replayCursor++];
            adapter.replayRecordedSkill?.(rec.skillId, field.x, field.y, rec.facing, field.areaScale);
            adapter.emitEvent({
              type: 'shadow_replay_cast',
              tick: adapter.tick,
              castId: field.castId,
              skillId: rec.skillId,
              slotKey: field.sourceSlotKey,
              entityId: field.id,
              x: field.x,
              y: field.y,
              z: field.z,
              facing: rec.facing,
              vfxType: field.spec.vfxType,
            });
          }
        } else if (field.spec.damageMode && ((field.spec.perPulsePercent ?? 0) > 0 || (field.spec.perPulseFixed ?? 0) > 0)) {
          const nextPulseIdx = field.pulsesDelivered + 1;
          const decaySpec: FieldPulseDecaySpecV36 | undefined =
            adapter.weaponRules >= 36
              ? (field.spec.pulseDecay ??
                (field.sourceSkillId === 'crusader_r'
                  ? { fullPowerPulses: 10, decayPerPulse: 0.1, minMult: 0.45, maxPulses: 20 }
                  : undefined))
              : undefined;
          if (decaySpec?.maxPulses !== undefined && nextPulseIdx > decaySpec.maxPulses) {
            alive.push(field);
            continue;
          }
          const pulseDecayMult = decaySpec
            ? nextPulseIdx <= decaySpec.fullPowerPulses
              ? 1.0
              : Math.max(decaySpec.minMult, 1 - decaySpec.decayPerPulse * (nextPulseIdx - decaySpec.fullPowerPulses))
            : 1.0;
          const eruption = field.spec.dedupeKey === BLOOD_FIELD;
          const fieldBox: AABB3D = eruption ? eruptionBounds(field) : {
            xMin: field.x - field.radiusPx,
            xMax: field.x + field.radiusPx,
            yMin: field.y - field.radiusPx * 0.65,
            yMax: field.y + field.radiusPx * 0.65,
            zMin: 0,
            zMax: 140,
          };
          const final=field.spec.lastPulse && field.remainingTicks<=field.spec.pulsePeriodTicks ? field.spec.lastPulse : null;
          const pulseHit: SkillHitEvent = final ?? {
            activeTicks: [0, 1],
            hitbox: {
              x: [-field.radiusPx, field.radiusPx],
              y: [-field.radiusPx * 0.65, field.radiusPx * 0.65],
              z: [0, 140],
            },
            damageMode: field.spec.damageMode,
            percentValue: field.spec.perPulsePercent ?? 0,
            fixedValue: field.spec.perPulseFixed ?? 0,
            basePoiseDamage: field.spec.perPulsePoise ?? 4,
            hitstopMult: 0.25,
            hitstunTicks: 14,
            launch: { x: 0, y: 0, z: 0 },
            statusInflict: field.spec.statusInflict ?? null,
            vfxType: field.spec.vfxType,
          };

          for (const foe of orderedTargets) {
            if (!isTargetAttackable(foe)) continue;
            if (eruption) {
              const hurt = buildHurtbox(foe.x, foe.y, foe.z, foe.state, foe.hurtboxHalfW, foe.hurtboxHalfY, foe.hurtboxHeight);
              if (!aabbOverlap3D(fieldBox, hurt) || !overlapsSweep(fieldBox, hurt)) continue;
            } else {
              const dist = Math.hypot(foe.x - field.x, (foe.y - field.y) * 1.55);
              if (dist > field.radiusPx || (sensor&&!inMineArc(field,foe))) continue;
            }
            if (field.spec.kind === 'summon_ai'||field.spec.kind === 'moving_orb'||field.spec.kind === 'turret')
              field.lastFireAgeTicks = field.ageTicks;
            const contact = { x: foe.x, y: foe.y, z: foe.z + 32 };
            const res = adapter.resolvePrimitiveHit({
              castId: field.castId,
              castTick: field.castTick,
              sourceSkillId: field.sourceSkillId,
              sourceSlotKey: field.sourceSlotKey,
              targetUid: foe.uid,
              hit: pulseHit,
              worldBox: fieldBox,
              contact,
              facing: field.facing,
              element: field.spec.element,
              ...(field.paramSnapshot ? { paramSnapshot: field.paramSnapshot } : {}),
              damageScaleOverride: adapter.weaponRules >= 36 ? field.damageScaleOverride * pulseDecayMult : 1.0,
              poiseMult: 1.0,
              isPrimaryDirect: false,
              isGrabCannon: false,
              isProjectile: false,
              isFieldPulse: true,
              // WS-0 #14 / WS-2 §4.2 #6 FIX: propagate field.isShadowReplay instead of hardcoding false!
              isShadowReplay: Boolean(field.isShadowReplay),
            });
            if (res.landed) {
              field.lastHitTickByUid[foe.uid] = adapter.tick;
            }
          }

          field.pulsesDelivered += 1;
          adapter.emitEvent({
            type: 'field_pulse',
            tick: adapter.tick,
            castId: field.castId,
            skillId: field.sourceSkillId,
            slotKey: field.sourceSlotKey,
            entityId: field.id,
            x: field.x,
            y: field.y,
            z: field.z,
            facing: field.facing,
            radiusPx: field.radiusPx,
            vfxType: field.spec.vfxType,
          });

          if (adapter.weaponRules >= 36 && field.maxPulsesBudget > 0 && field.pulsesDelivered >= field.maxPulsesBudget) {
            continue;
          }
        }
      }

      alive.push(field);
    }

    this.fields = alive;
  }

  /** V36: Single mutually-exclusive blast settlement for RX-78 / EZ-8 (guarantees at most 1 blast per robot lifetime). */
  private settleSingleBlastFieldV36(
    adapter: SkillPrimitiveEngineAdapter,
    field: ActiveFieldEntity,
    orderedTargets: readonly PrimitiveTargetRef[],
    sourceSkillId: string,
    sourceSlotKey: string,
    damageRate: number,
    radiusOverridePx?: number,
    damageMultOverride?: number,
    followupHit?: SkillHitEvent,
  ): { damage: number } {
    if (field.exploded) return { damage: 0 };
    field.exploded = true;
    this.pendingSecondaryTriggers = this.pendingSecondaryTriggers.filter((t) => t.boundEntityId !== field.id);

    const blastRadius =
      radiusOverridePx !== undefined
        ? radiusOverridePx * field.areaScale
        : field.spec.explodeRadiusPx !== undefined
          ? field.spec.explodeRadiusPx * field.areaScale
          : field.radiusPx;
    const mult =
      (damageMultOverride ?? field.spec.explodeDamageMult ?? 1.0) *
      damageRate *
      field.damageScaleOverride;

    const blastBox: AABB3D = {
      xMin: field.x - blastRadius,
      xMax: field.x + blastRadius,
      yMin: field.y - blastRadius * 0.65,
      yMax: field.y + blastRadius * 0.65,
      zMin: 0,
      zMax: 150,
    };
    adapter.onActiveHitbox?.(blastBox);

    // The shared field removal path also serves petals, barriers and
    // sword seals. Keep each one's damage, poise, VFX and status.
    const native = this.updatedSkills && adapter.weaponRules >= 36 && !field.spec.dedupeKey.startsWith('mechanic_');
    const blastHit: SkillHitEvent = followupHit ? {
      ...followupHit,
      percentValue: Math.round(followupHit.percentValue * mult),
      fixedValue: Math.round(followupHit.fixedValue * mult),
    } : {
      activeTicks: [0, 1],
      hitbox: {
        x: [-blastRadius, blastRadius],
        y: [-blastRadius * 0.65, blastRadius * 0.65],
        z: [0, 150],
      },
      damageMode: field.spec.damageMode ?? 'magical_percent',
      percentValue: Math.round((field.spec.perPulsePercent ?? 450) * mult),
      fixedValue: Math.round((field.spec.perPulseFixed ?? 0) * mult),
      basePoiseDamage: Math.max(8, Math.round((field.spec.perPulsePoise ?? 12) * Math.max(1, mult))),
      hitstopMult: 0.9,
      hitstunTicks: 22,
      launch: { x: 115, y: 0, z: 185 },
      statusInflict: native ? field.spec.statusInflict ?? null : { type: 'burn', chance: 0.4, basePower: 180 },
      vfxType: native ? field.spec.vfxType : 'robot_deploy_blast',
    };

    let blastDamage = 0;
    for (const foe of orderedTargets) {
      if (!isTargetAttackable(foe)) continue;
      const dist = Math.hypot(foe.x - field.x, (foe.y - field.y) * 1.55);
      if (dist > blastRadius) continue;
      const contact = { x: foe.x, y: foe.y, z: foe.z + 32 };
      const res = adapter.resolvePrimitiveHit({
        castId: field.castId,
        castTick: adapter.tick,
        sourceSkillId,
        sourceSlotKey,
        targetUid: foe.uid,
        hit: blastHit,
        worldBox: blastBox,
        contact,
        facing: field.facing,
        element: field.spec.element ?? (native ? null : 'fire'),
        ...(field.paramSnapshot ? { paramSnapshot: field.paramSnapshot } : {}),
        damageScaleOverride: 1.0,
        poiseMult: 1.0,
        isPrimaryDirect: true,
        isGrabCannon: false,
        isProjectile: false,
        isFieldPulse: true,
        isShadowReplay: Boolean(field.isShadowReplay),
      });
      if (res.landed) {
        blastDamage += res.mainDamage;
      }
    }

    adapter.emitEvent({
      type: 'field_pulse',
      tick: adapter.tick,
      castId: field.castId,
      skillId: sourceSkillId,
      slotKey: sourceSlotKey,
      entityId: field.id,
      x: field.x,
      y: field.y,
      z: field.z,
      facing: field.facing,
      radiusPx: blastRadius,
      vfxType: blastHit.vfxType,
    });
    adapter.onFieldDetonated?.({
      skillId: sourceSkillId,
      x: field.x,
      y: field.y,
      damage: blastDamage,
      areaScale: field.areaScale,
    });
    return { damage: blastDamage };
  }

  /** V36 (P1-4): Force-settle oldest shadow_clone_finish remaining budget when spawning a 5th concurrent clone. */
  private forceSettleShadowCloneOverflowV36(
    adapter: SkillPrimitiveEngineAdapter,
    clone: ActiveFieldEntity,
  ): number {
    if (clone.exploded) return 0;
    clone.exploded = true;
    const period = Math.max(1, clone.spec.pulsePeriodTicks);
    const remPulses =
      clone.maxPulsesBudget > 0
        ? Math.max(0, clone.maxPulsesBudget - clone.pulsesDelivered)
        : Math.max(1, Math.ceil(Math.max(1, clone.remainingTicks) / period));

    let totalDmg = 0;
    if (
      remPulses > 0 &&
      clone.spec.damageMode &&
      ((clone.spec.perPulsePercent ?? 0) > 0 || (clone.spec.perPulseFixed ?? 0) > 0)
    ) {
      const box: AABB3D = {
        xMin: clone.x - clone.radiusPx,
        xMax: clone.x + clone.radiusPx,
        yMin: clone.y - clone.radiusPx * 0.65,
        yMax: clone.y + clone.radiusPx * 0.65,
        zMin: 0,
        zMax: 150,
      };
      const burstHit: SkillHitEvent = {
        activeTicks: [0, 1],
        hitbox: {
          x: [-clone.radiusPx, clone.radiusPx],
          y: [-clone.radiusPx * 0.65, clone.radiusPx * 0.65],
          z: [0, 150],
        },
        damageMode: clone.spec.damageMode,
        percentValue: Math.round((clone.spec.perPulsePercent ?? 0) * remPulses),
        fixedValue: Math.round((clone.spec.perPulseFixed ?? 0) * remPulses),
        basePoiseDamage: Math.max(1, Math.round((clone.spec.perPulsePoise ?? 4) * remPulses)),
        hitstopMult: 0.25,
        hitstunTicks: 14,
        launch: { x: 0, y: 0, z: 0 },
        statusInflict: clone.spec.statusInflict ?? null,
        vfxType: clone.spec.vfxType,
      };
      const ordered = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
      for (const foe of ordered) {
        if (!isTargetAttackable(foe)) continue;
        const dist = Math.hypot(foe.x - clone.x, (foe.y - clone.y) * 1.55);
        if (dist > clone.radiusPx) continue;
        const res = adapter.resolvePrimitiveHit({
          castId: clone.castId,
          castTick: clone.castTick,
          sourceSkillId: clone.sourceSkillId,
          sourceSlotKey: clone.sourceSlotKey,
          targetUid: foe.uid,
          hit: burstHit,
          worldBox: box,
          contact: { x: foe.x, y: foe.y, z: foe.z + 32 },
          facing: clone.facing,
          element: clone.spec.element,
          ...(clone.paramSnapshot ? { paramSnapshot: clone.paramSnapshot } : {}),
          damageScaleOverride: clone.damageScaleOverride,
          poiseMult: 1.0,
          isPrimaryDirect: false,
          isGrabCannon: false,
          isProjectile: false,
          isFieldPulse: true,
          isShadowReplay: true,
          label: '残影溢出结算',
        });
        if (res.landed) totalDmg += res.mainDamage;
      }
    }

    adapter.emitEvent({
      type: 'shadow_clone_overflow',
      tick: adapter.tick,
      castId: clone.castId,
      skillId: clone.sourceSkillId,
      slotKey: clone.sourceSlotKey,
      entityId: clone.id,
      x: clone.x,
      y: clone.y,
      z: clone.z,
      facing: clone.facing,
      radiusPx: clone.radiusPx,
      vfxType: clone.spec.vfxType,
    });
    return totalDmg;
  }

  public landBloodSword(adapter: SkillPrimitiveEngineAdapter, slot: string, slam: BloodSlam) {
    const id = this.spawnUnifiedField(adapter, BLOOD_AWAKENING, slot, bloodEruption(slam), slam.area);
    const field = this.fields.find(f => f.id === id);
    return field && eruptionBounds(field);
  }

  /** Spawn a unified field directly (supports Soul Bender 4 circles, Mechanic/Summoner single-track, and V36 shadow clones). */
  public spawnUnifiedField(
    adapter: SkillPrimitiveEngineAdapter,
    skillId: string,
    slotKey: string,
    spec: UnifiedFieldSpec | UnifiedFieldSpecV36,
    areaScaleOverride?: number,
    options?: {
      isShadowReplay?: boolean;
      damageScaleOverride?: number;
      paramSnapshot?: EntityParamSnapshotV36;
      originOverride?: { x: number; y: number };
      droneForm?: DroneForm;
      maxPulsesBudget?: number;
      firstPulseDelayOverride?: number;
    },
  ): number {
    const areaScale = Math.max(0.25, areaScaleOverride ?? adapter.getAreaScale());
    const castId = this.nextCastId++;
    return this.insertField(adapter, castId, adapter.tick, skillId, slotKey, spec as UnifiedFieldSpecV36, areaScale, options);
  }

  /** V36 (P1-4): Spawn a shadow_clone_finish entity enforcing the 4->5 deterministic overflow settlement rule. */
  public spawnShadowCloneFinish(
    adapter: SkillPrimitiveEngineAdapter,
    skillId: string,
    slotKey: string,
    spec: Omit<UnifiedFieldSpecV36, 'kind'>,
    options?: {
      areaScale?: number;
      damageScaleOverride?: number;
      paramSnapshot?: EntityParamSnapshotV36;
      originOverride?: { x: number; y: number };
      maxPulsesBudget?: number;
    },
  ): number {
    return this.spawnUnifiedField(
      adapter,
      skillId,
      slotKey,
      { ...spec, kind: 'shadow_clone_finish' },
      options?.areaScale,
      {
        isShadowReplay: true,
        damageScaleOverride: options?.damageScaleOverride ?? 1.0,
        paramSnapshot: options?.paramSnapshot,
        originOverride: options?.originOverride,
        maxPulsesBudget: options?.maxPulsesBudget,
      },
    );
  }

  private spawnField(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    spec: UnifiedFieldSpecV36,
  ): number {
    const aimPt = cast.lockedAimPoints[0];
    return this.insertField(
      adapter,
      cast.castId,
      cast.castTick,
      cast.skill.id,
      cast.skill.slotKey,
      spec,
      cast.areaScale,
      {
        isShadowReplay: cast.isShadowReplay,
        damageScaleOverride: cast.damageScaleOverride,
        paramSnapshot: cast.paramSnapshot,
        ...(this.updatedSkills && spec.openingPulses ? {firstPulseDelayOverride:Math.max(1,Math.floor(spec.pulsePeriodTicks/2))} : {}),
        ...(aimPt ? { originOverride: { x: aimPt.x, y: aimPt.y } } : {}),
      },
    );
  }

  private insertField(
    adapter: SkillPrimitiveEngineAdapter,
    castId: number,
    castTick: number,
    sourceSkillId: string,
    sourceSlotKey: string,
    spec: UnifiedFieldSpecV36,
    areaScale: number,
    options?: {
      isShadowReplay?: boolean;
      damageScaleOverride?: number;
      paramSnapshot?: EntityParamSnapshotV36;
      originOverride?: { x: number; y: number };
      droneForm?: DroneForm;
      maxPulsesBudget?: number;
      firstPulseDelayOverride?: number;
    },
  ): number {
    const isShadowReplay = Boolean(options?.isShadowReplay);
    const damageScaleOverride = options?.damageScaleOverride ?? 1.0;

    // V36 (P1-4): Enforce hard concurrency cap = 4 for shadow_clone_finish; 5th immediately force-settles oldest (min id).
    if (adapter.weaponRules >= 36 && spec.kind === 'shadow_clone_finish') {
      const clones = this.fields
        .filter((f) => f.spec.kind === 'shadow_clone_finish' && !f.exploded)
        .sort((a, b) => a.id - b.id);
      while (clones.length >= 4) {
        const oldest = clones.shift()!;
        this.forceSettleShadowCloneOverflowV36(adapter, oldest);
        this.fields = this.fields.filter((f) => f.id !== oldest.id);
      }
    }

    // V36 splitSpawnCount support (e.g. OV03 dual RX-78 splitting 50%/50% damage/poise budget).
    const splitCount = adapter.weaponRules >= 36 ? Math.max(1, Math.floor(spec.splitSpawnCount ?? 1)) : 1;
    const pctParts = splitCount > 1 ? splitBudgetInt(spec.perPulsePercent ?? 0, splitCount) : [spec.perPulsePercent ?? 0];
    const fixParts = splitCount > 1 ? splitBudgetInt(spec.perPulseFixed ?? 0, splitCount) : [spec.perPulseFixed ?? 0];
    const poiseParts = splitCount > 1 ? splitBudgetInt(spec.perPulsePoise ?? 4, splitCount) : [spec.perPulsePoise ?? 4];

    const improved =
      adapter.weaponRules >= 36 &&
      adapter.player.buffs.some((b) => b.id === 'buff_mechanic' && b.remainingTicks > 0);
    // V36 (P1-4): Fire fields spawned by Six Paths replay receive +1 same-kind cap exemption!
    const capBonus = adapter.weaponRules >= 36 && isShadowReplay ? 1 : 0;
    const effectiveCap = Math.max(splitCount, spec.maxInstancesSameKind * splitCount) + capBonus;

    const p = adapter.player;
    const baseFx =
      options?.originOverride?.x !== undefined
        ? clamp(options.originOverride.x, WALKABLE_X_MIN + 16, adapter.walkXMax - 16)
        : clamp(p.x + p.facing * (spec.spawnOffsetX ?? 72), WALKABLE_X_MIN + 16, adapter.walkXMax - 16);
    const baseFy =
      options?.originOverride?.y !== undefined
        ? clamp(options.originOverride.y, WALKABLE_Y_MIN + 12, WALKABLE_Y_MAX - 12)
        : clamp(p.y, WALKABLE_Y_MIN + 12, WALKABLE_Y_MAX - 12);

    const paramSnapshot =
      options?.paramSnapshot ??
      (adapter.weaponRules >= 36
        ? adapter.captureEntityParamSnapshot?.(
            { id: sourceSkillId, slotKey: sourceSlotKey },
            {
              damageMode: spec.damageMode ?? 'magical_percent',
              areaScale,
              poiseScale: 1.0,
              element: spec.element ?? null,
              isShadowReplay,
              damageScaleOverride,
            },
          )
        : undefined);

    let lastId = 0;
    for (let idx = 0; idx < splitCount; idx++) {
      // Dedupe by (kind, dedupeKey) up to effectiveCap.
      const sameKey = this.fields
        .filter((f) => f.spec.kind === spec.kind && f.spec.dedupeKey === spec.dedupeKey)
        .sort((a, b) => a.id - b.id);
      if (sameKey.length >= effectiveCap) {
        const toDrop = sameKey.length - effectiveCap + 1;
        const dropIds = new Set(sameKey.slice(0, toDrop).map((f) => f.id));
        this.fields = this.fields.filter((f) => !dropIds.has(f.id));
      }

      const mount=spec.dedupeKey==='witch_heated_stones'?'form:witch_furnace':
        spec.dedupeKey==='witch_drill_teeth'?'form:witch_drill':undefined;
      const rider=mount&&!isShadowReplay?p.buffs.find(b=>b.id===mount&&b.remainingTicks>0):undefined;
      const rideBuff=rider?.id;
      const entitySpec: UnifiedFieldSpecV36 =
        rideBuff?{...spec,...(rideBuff==='form:witch_furnace'?
          {durationTicks:239,initialDelayTicks:13,pulsePeriodTicks:8}:
          {durationTicks:299,initialDelayTicks:27,pulsePeriodTicks:6})}:
        splitCount > 1
          ? {
              ...spec,
              perPulsePercent: pctParts[idx] ?? 0,
              perPulseFixed: fixParts[idx] ?? 0,
              perPulsePoise: Math.max(1, poiseParts[idx] ?? 1),
            }
          : spec;

      // Initial charging must not shorten the mounted attack sequence.
      if(rider)rider.remainingTicks=Math.max(rider.remainingTicks,entitySpec.durationTicks+1);
      const yOffset = splitCount > 1 ? (idx - (splitCount - 1) / 2) * 32 : 0;
      const fx = baseFx;
      const fy = clamp(baseFy + yOffset, WALKABLE_Y_MIN + 12, WALKABLE_Y_MAX - 12);
      const radiusPx = entitySpec.radiusPx * areaScale;
      const id = this.nextEntityId++;

      let countdownTicks = 0;
      if (adapter.weaponRules >= 36) {
        if (entitySpec.behaviorMode === 'ez8_countdown_bomb') {
          const baseCd = entitySpec.countdownTicks ?? 70;
          countdownTicks = improved ? Math.max(1, Math.round(baseCd * 0.8)) : baseCd;
        } else if (entitySpec.behaviorMode === 'rx78_seeker_bomb') {
          countdownTicks = entitySpec.countdownTicks ?? entitySpec.durationTicks;
        }
      }

      const firstDelay =
        options?.firstPulseDelayOverride ?? entitySpec.initialDelayTicks ?? firstPulseDelay(sourceSkillId,entitySpec.pulsePeriodTicks,this.updatedSkills && adapter.weaponRules>=36);

      const capacity = this.updatedSkills && adapter.weaponRules >= 36 && entitySpec.dedupeKey === 'nen_ultimate_guard_dome'
        ? Math.max(1,Math.round(p.maxHp*.85)) : 0;
      const entity: ActiveFieldEntity = {
        ...(rideBuff?{rideBuff}:{}),
        ...(capacity ? { dome:{hp:capacity,maxHp:capacity} } : {}),
        id,
        castId,
        castTick,
        sourceSkillId,
        sourceSlotKey,
        spec: entitySpec,
        areaScale,
        facing: p.facing,
        x: fx,
        y: fy,
        x2: clamp(fx + p.facing * radiusPx, WALKABLE_X_MIN, adapter.walkXMax),
        y2: fy,
        z: 0,
        radiusPx,
        ageTicks: 0,
        remainingTicks: entitySpec.durationTicks,
        durationTicks: entitySpec.durationTicks,
        nextPulseTick: adapter.tick + firstDelay,
        recordedSkills: [],
        replayCursor: 0,
        lastHitTickByUid: {},
        droneForm: options?.droneForm ?? 1,
        droneExtendedOnce: false,
        frenzyRemainingTicks: 0,
        frenzyPeriodMult: 1.0,
        frenzySpeedMult: 1.0,
        whipBuffTicks: 0,
        whipPeriodMult: 1.0,
        whipDamageMult: 1.0,
        attackCycleIndex: 0,
        attackCycleCdTicks:
          entitySpec.behaviorMode === 'multi_skill_summon'
            ? Math.min(12, entitySpec.multiAttackCycle?.[0]?.cooldownTicks ?? entitySpec.pulsePeriodTicks)
            : 0,
        countdownRemainingTicks: countdownTicks,
        exploded: false,
        detonateTarget: null,
        isShadowReplay,
        damageScaleOverride,
        maxPulsesBudget: options?.maxPulsesBudget ?? 0,
        pulsesDelivered: 0,
        burstTriggered: false,
        ...(paramSnapshot ? { paramSnapshot } : {}),
      };
      this.fields.push(entity);
      lastId = id;

      if (adapter.weaponRules >= 36 && entitySpec.behaviorMode === 'g_series_tri_form') {
        adapter.onMechanicDroneFormSync?.(entity.droneForm, entity.droneExtendedOnce);
      }

      adapter.emitEvent({
        type: 'field_spawn',
        tick: adapter.tick,
        castId,
        skillId: sourceSkillId,
        slotKey: sourceSlotKey,
        entityId: id,
        x: fx,
        y: fy,
        z: 0,
        facing: p.facing,
        radiusPx,
        vfxType: entitySpec.vfxType,
      });
    }
    return lastId;
  }

  private recordSkillForShadowRecorders(
    adapter: SkillPrimitiveEngineAdapter,
    skillId: string,
    slotKey: string,
    facing: Facing,
    weaponRules = 35,
    chargeTierIndex = 0,
    areaScale = 1.0,
  ): RecordedShadowEntryV36 | null {
    if (weaponRules >= 36 && !KUNOICHI_SIX_PATHS_ALLOWLIST.has(skillId)) {
      return null;
    }
    let lastEntry: RecordedShadowEntryV36 | null = null;
    for (const f of [...this.fields]) {
      if (f.spec.kind !== 'shadow_recorder' || f.burstTriggered) continue;
      if (skillId === f.sourceSkillId) continue;
      const cap = f.spec.maxRecordedSkills ?? 6;
      if (f.recordedSkills.length < cap) {
        const entry: RecordedShadowEntryV36 = {
          skillId,
          slotKey,
          facing,
          chargeTierIndex,
          areaScale,
        };
        f.recordedSkills.push(entry);
        lastEntry = entry;
        // V36 Step ②: Reaching 6 recorded skills triggers burst immediately (mutually exclusive with ③ and ④).
        if (weaponRules >= 36 && f.recordedSkills.length >= cap) {
          this.triggerShadowReplayBurstV36(adapter, f);
        }
      }
    }
    return lastEntry;
  }

  /** V36 (P1-4): Trigger Kunoichi Six Paths 4t-staggered replay burst once and consume recorder cleanly. */
  private triggerShadowReplayBurstV36(
    adapter: SkillPrimitiveEngineAdapter,
    recorder: ActiveFieldEntity,
  ): void {
    if (recorder.burstTriggered) return;
    recorder.burstTriggered = true;
    this.fields = this.fields.filter((f) => f.id !== recorder.id);
    this.pendingSecondaryTriggers = this.pendingSecondaryTriggers.filter(
      (t) => t.boundEntityId !== recorder.id && t.specId !== 'kun_six_paths_burst',
    );
    if (recorder.recordedSkills.length === 0) return;

    const has2A = Boolean(adapter.hasKunoichiSecondAwakening?.());
    const damageScale = has2A ? 0.75 : 0.65;
    for (let i = 0; i < recorder.recordedSkills.length; i++) {
      const rec = recorder.recordedSkills[i]!;
      this.pendingShadowReplaySkills.push({
        id: this.nextEntityId++,
        castId: this.nextCastId++,
        skillId: rec.skillId,
        slotKey: rec.slotKey,
        x: recorder.x,
        y: recorder.y,
        facing: rec.facing,
        chargeTierIndex: rec.chargeTierIndex,
        areaScale: rec.areaScale,
        damageScale,
        executeAtTick: adapter.tick + i * 4,
        upgradeMaxTier: has2A,
      });
    }
  }

  /** V36 (WS-2 §5.1 Step 8): Execute due Six Paths 4t-staggered replay skills & queued hit segments. */
  public stepShadowReplayQueue(adapter: SkillPrimitiveEngineAdapter): void {
    if (adapter.weaponRules < 36) return;

    if (this.pendingShadowReplaySkills.length > 0) {
      this.pendingShadowReplaySkills.sort((a, b) => a.executeAtTick - b.executeAtTick || a.id - b.id);
      const stillPending: PendingShadowReplaySkillJob[] = [];
      for (const job of this.pendingShadowReplaySkills) {
        if (job.executeAtTick > adapter.tick) {
          stillPending.push(job);
          continue;
        }
        this.executeShadowReplaySkillJobV36(adapter, job);
      }
      this.pendingShadowReplaySkills = stillPending;
    }

    if (this.shadowReplayHitQueue.length > 0) {
      this.shadowReplayHitQueue.sort((a, b) => a.executeAtTick - b.executeAtTick || a.id - b.id);
      const stillPendingHits: ShadowReplayHitJob[] = [];
      const orderedTargets = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
      for (const hitJob of this.shadowReplayHitQueue) {
        if (hitJob.executeAtTick > adapter.tick) {
          stillPendingHits.push(hitJob);
          continue;
        }
        const worldBox = transformSkillHitbox(
          hitJob.x,
          hitJob.y,
          0,
          hitJob.facing,
          hitJob.hit.hitbox,
          0,
          hitJob.areaScale,
          hitJob.areaScale > 1,
        );
        adapter.onActiveHitbox?.(worldBox);
        const paramSnapshot = adapter.captureEntityParamSnapshot?.(
          { id: hitJob.sourceSkillId, slotKey: 'H' },
          {
            damageMode: hitJob.hit.damageMode,
            areaScale: hitJob.areaScale,
            poiseScale: 1.0,
            element: hitJob.element,
            isShadowReplay: true,
            damageScaleOverride: hitJob.damageScale,
          },
        );
        for (const foe of orderedTargets) {
          if (!isTargetAttackable(foe)) continue;
          const hurt = buildHurtbox(
            foe.x,
            foe.y,
            foe.z,
            foe.state,
            foe.hurtboxHalfW,
            foe.hurtboxHalfY,
            foe.hurtboxHeight,
          );
          if (!aabbOverlap3D(worldBox, hurt)) continue;
          const contact = hitContact(worldBox, hurt, hitJob.facing);
          adapter.resolvePrimitiveHit({
            castId: hitJob.castId,
            castTick: adapter.tick,
            sourceSkillId: hitJob.sourceSkillId,
            sourceSlotKey: 'H',
            targetUid: foe.uid,
            hit: hitJob.hit,
            worldBox,
            contact,
            facing: hitJob.facing,
            element: hitJob.element,
            ...(paramSnapshot ? { paramSnapshot } : {}),
            damageScaleOverride: hitJob.damageScale,
            poiseMult: 1.0,
            isPrimaryDirect: false,
            isGrabCannon: false,
            isProjectile: false,
            isFieldPulse: false,
            isShadowReplay: true,
            label: '六道残影',
          });
        }
      }
      this.shadowReplayHitQueue = stillPendingHits;
    }
  }

  private executeShadowReplaySkillJobV36(
    adapter: SkillPrimitiveEngineAdapter,
    job: PendingShadowReplaySkillJob,
  ): void {
    adapter.emitEvent({
      type: 'shadow_replay_cast',
      tick: adapter.tick,
      castId: job.castId,
      skillId: job.skillId,
      slotKey: job.slotKey,
      entityId: job.id,
      x: job.x,
      y: job.y,
      z: 0,
      facing: job.facing,
      vfxType: 'fire_ninjutsu',
    });

    const template=adapter.lookupSkillById?.(job.skillId);
    const skill=this.detailedCasts&&template?deepClone(template):template;
    if (!skill) {
      adapter.replayRecordedSkill?.(job.skillId, job.x, job.y, job.facing, job.areaScale);
      return;
    }

    const resolved = resolveSkillFormForCast(
      skill,
      {
        jobId: adapter.jobId,
        weaponSubType: adapter.weaponSubType,
        buffs: adapter.player.buffs,
        getResource: adapter.getResource,
      },
      adapter.weaponRules,
      isStudioTimeline(skill),
    );
    let formSpec = resolved?.spec ?? null;
    if(this.detailedCasts&&!isStudioTimeline(skill)){
      if(formSpec)formSpec=deepClone(formSpec);
      configureSequence(skill,formSpec,false);
      formSpec=configureField(skill,formSpec,adapter.weaponSubType);
      spinningAttack(skill.id,formSpec,false,this.revision5Casts);
    }
    const effTierIdx =
      job.upgradeMaxTier && formSpec?.charge
        ? Math.max(0, formSpec.charge.tiers.length - 1)
        : Math.max(
            0,
            Math.min(job.chargeTierIndex, (formSpec?.charge?.tiers.length ?? 1) - 1),
          );
    const tier = formSpec?.charge?.tiers[effTierIdx];
    const tierDmgMult = tier?.damageMult ?? 1.0;
    const tierScale = tier?.scaleX ?? 1.0;

    const firstHitMode = skill.timeline.hits[0]?.damageMode ?? formSpec?.projectile?.damageMode ?? formSpec?.field?.damageMode ?? 'magical_percent';
    const paramSnapshot = adapter.captureEntityParamSnapshot?.(
      { id: skill.id, slotKey: skill.slotKey },
      {
        damageMode: firstHitMode,
        areaScale: job.areaScale,
        poiseScale: 1.0,
        element: formSpec?.field?.element ?? formSpec?.projectile?.element ?? 'fire',
        isShadowReplay: true,
        damageScaleOverride: job.damageScale,
      },
    );

    const syntheticCast: ActiveCastRuntime = {
      castId: job.castId,
      castTick: adapter.tick,
      skill,
      spec: formSpec ?? {},
      paramSnapshot,
      areaScale: job.areaScale,
      effectiveTotalTicks: skill.timeline.totalTicks,
      rawTotalTicks: skill.timeline.totalTicks,
      isShadowReplay: true,
      damageScaleOverride: job.damageScale,
      frustrationActive: false,
      frustrationDamageMult: 1.0,
      retainSealsOnDown: false,
      chargeHolding: false,
      chargeReleased: true,
      chargeTicks: tier?.minTicks ?? 0,
      chargeTierIndex: effTierIdx,
      chargeResourceConsumed: true,
      aimActive: false,
      aimCursorX: job.x,
      aimCursorY: job.y,
      lockedAimPoints: [],
      staticHitsTierApplied: false,
      scaledStaticHits: null,
      channelChargeDamageMult: tierDmgMult,
      boundChannelFieldId: 0,
      projectileSpawned: false,
      fieldSpawned: false,
      rekkaStageIndex: 0,
      rekkaStageTick: 0,
      rekkaStageHitUids: new Set(),
      rekkaStageHitLanded: false,
      rekkaNextQueued: false,
      rekkaQueuedDir: 0,
      rekkaQueuedYDir: 0,
      rekkaTurnedThisStage: false,
      rekkaCurrentStageSpec: null,
      channelPhase: 'idle',
      channelTicks: 0,
      channelNextPulseTick: 0,
      channelTapCount: 0,
      channelFinisherFired: false,
      grabPhase: 'none',
      grabHoldTick: 0,
      grabTargetUid: null,
      grabTargetUids: [],
      grabAnchor: null,
      grabAnchors: {},
      grabReleaseFired: false,
      grabCannonFired: false,
      grabWarpLockEvaluated: false,
    };

    let producedAnyPrimitive = false;

    // 1. Replay Projectile primitive (plus allowAutoTimedFinishInReplay auto-timed finisher; NEVER key-driven secondary!)
    if (formSpec?.projectile) {
      producedAnyPrimitive = true;
      const savedFacing = adapter.player.facing;
      adapter.player.facing = job.facing;
      try {
        this.spawnProjectileFromCast(adapter, syntheticCast, emptyRawInput(), { x: job.x, y: job.y });
      } finally {
        adapter.player.facing = savedFacing;
      }
      if (formSpec.secondaryTrigger?.allowAutoTimedFinishInReplay) {
        this.armSecondaryTriggerV36(adapter, syntheticCast, formSpec.secondaryTrigger, 0, -1, {
          x: job.x,
          y: job.y,
          facing: job.facing,
        });
      }
    }

    // 2. Replay Field primitive: scale lifetime x0.75 AND pulsePeriodTicks x0.75 conserving exact pulse count & total damage (+1 cap exemption)
    if (formSpec?.field && formSpec.field.kind !== 'shadow_recorder') {
      producedAnyPrimitive = true;
      const orig = formSpec.field;
      const origFirst = orig.initialDelayTicks ?? firstPulseDelay(job.skillId,orig.pulsePeriodTicks,this.updatedSkills);
      const origPulses =
        orig.durationTicks > origFirst
          ? 1 + Math.floor((orig.durationTicks - 1 - origFirst) / Math.max(1, orig.pulsePeriodTicks))
          : 1;
      const scaledPulse = Math.max(4, Math.round(orig.pulsePeriodTicks * 0.75));
      const scaledFirst = Math.min(scaledPulse, Math.max(4, Math.round(origFirst * 0.75)));
      const rawScaledDur = Math.max(scaledFirst + 1, Math.round(orig.durationTicks * 0.75));
      const minNeededDur = scaledFirst + Math.max(0, origPulses - 1) * scaledPulse + 2;
      const scaledDur = Math.max(rawScaledDur, minNeededDur);

      const scaledField: UnifiedFieldSpecV36 = {
        ...orig,
        durationTicks: scaledDur,
        pulsePeriodTicks: scaledPulse,
        radiusPx: Math.round(orig.radiusPx * tierScale),
        perPulsePercent: orig.perPulsePercent
          ? Math.round(orig.perPulsePercent * tierDmgMult)
          : orig.perPulsePercent,
        perPulseFixed: orig.perPulseFixed
          ? Math.round(orig.perPulseFixed * tierDmgMult)
          : orig.perPulseFixed,
      };
      this.insertField(adapter, job.castId, adapter.tick, skill.id, skill.slotKey, scaledField, job.areaScale, {
        isShadowReplay: true,
        damageScaleOverride: job.damageScale,
        paramSnapshot,
        originOverride: { x: job.x, y: job.y },
        maxPulsesBudget: origPulses,
        firstPulseDelayOverride: scaledFirst,
      });
    }

    // 3. Replay Rekka / Channel / Static hits (or non-delegated/keepStaticTimelineHits alongside field/projectile)
    const delegatesStaticInReplay = Boolean(
      formSpec?.delegation?.replacesStaticHits ||
        formSpec?.projectile ||
        formSpec?.rekka ||
        formSpec?.channel ||
        formSpec?.grabSeq,
    );
    const includeStaticHits =
      !producedAnyPrimitive ||
      !delegatesStaticInReplay ||
      Boolean(formSpec?.keepStaticTimelineHits || formSpec?.delegation?.keepStaticTimelineHits);

    if (includeStaticHits) {
      let segIdx = 0;
      if (formSpec?.rekka && !producedAnyPrimitive) {
        let offset = 0;
        for (const st of formSpec.rekka.stages) {
          this.shadowReplayHitQueue.push({
            id: this.nextEntityId++,
            castId: job.castId,
            sourceSkillId: skill.id,
            segmentIndex: segIdx++,
            x: job.x,
            y: job.y,
            facing: job.facing,
            areaScale: job.areaScale,
            damageScale: job.damageScale * tierDmgMult,
            executeAtTick: adapter.tick + offset + st.hit.activeTicks[0],
            hit: deepClone(st.hit),
            element: 'fire',
          });
          offset += st.totalTicks;
        }
      } else if (formSpec?.channel && !producedAnyPrimitive) {
        const ch = formSpec.channel;
        const pulses = Math.max(1, Math.floor(ch.minLoopTicks / Math.max(1, ch.loopPeriodTicks)));
        for (let k = 0; k < pulses; k++) {
          this.shadowReplayHitQueue.push({
            id: this.nextEntityId++,
            castId: job.castId,
            sourceSkillId: skill.id,
            segmentIndex: segIdx++,
            x: job.x,
            y: job.y,
            facing: job.facing,
            areaScale: job.areaScale,
            damageScale: job.damageScale * tierDmgMult,
            executeAtTick: adapter.tick + ch.startupTicks + k * ch.loopPeriodTicks,
            hit: deepClone(ch.loopHit),
            element: 'fire',
          });
        }
        if (ch.finisherHit) {
          this.shadowReplayHitQueue.push({
            id: this.nextEntityId++,
            castId: job.castId,
            sourceSkillId: skill.id,
            segmentIndex: segIdx++,
            x: job.x,
            y: job.y,
            facing: job.facing,
            areaScale: job.areaScale,
            damageScale: job.damageScale * tierDmgMult,
            executeAtTick: adapter.tick + ch.startupTicks + ch.minLoopTicks + 2,
            hit: deepClone(ch.finisherHit),
            element: 'fire',
          });
        }
      } else if (skill.timeline.hits.length > 0) {
        for (const h of skill.timeline.hits) {
          this.shadowReplayHitQueue.push({
            id: this.nextEntityId++,
            castId: job.castId,
            sourceSkillId: skill.id,
            segmentIndex: segIdx++,
            x: job.x,
            y: job.y,
            facing: job.facing,
            areaScale: job.areaScale,
            damageScale: job.damageScale * tierDmgMult,
            executeAtTick: adapter.tick + Math.max(0, h.activeTicks[0]),
            hit: deepClone(h),
            element: 'fire',
          });
        }
      }
    }
  }

  // ==========================================================================
  // V36 Single-Track Mechanic & Summoner Commands (WS-0 #2/#3)
  // ==========================================================================

  /** Cycle G-Series forms (Mechanic 3, Tide Engineer 4), extending duration at most once. */
  public morphMechanicDroneFieldV36(
    adapter: SkillPrimitiveEngineAdapter,
    targetField?: ActiveFieldEntity,
  ): { form: DroneForm; extended: boolean } | null {
    const field =
      targetField ??
      this.fields.find((f) => f.spec.behaviorMode === 'g_series_tri_form' || f.spec.dedupeKey === 'mechanic_g_series');
    if (!field) return null;
    const tide = !this.legacyV36Playback && field.spec.dedupeKey === 'te_g_core';
    const nextForm = (field.droneForm % (tide ? 4 : 3) + 1) as DroneForm;
    field.droneForm = nextForm;
    let extended = false;
    if (!field.droneExtendedOnce) {
      field.droneExtendedOnce = true;
      field.remainingTicks = tide
        ? Math.max(field.remainingTicks, Math.min(field.spec.durationTicks, field.remainingTicks + 90))
        : Math.min(600, field.remainingTicks + 90);
      extended = true;
    }
    const improved = adapter.player.buffs.some((b) => b.id === 'buff_mechanic' && b.remainingTicks > 0);
    const basePeriod = DRONE_FORMS[nextForm].period;
    const effPeriod = improved ? Math.max(4, Math.round(basePeriod * 0.8)) : basePeriod;
    // A shot on the preceding form must not flash on the new one.
    field.lastFireAgeTicks = undefined;
    field.nextPulseTick = tide ? adapter.tick + effPeriod : Math.min(field.nextPulseTick, adapter.tick + effPeriod);
    adapter.onMechanicDroneFormSync?.(field.droneForm, field.droneExtendedOnce);
    return { form: field.droneForm, extended };
  }

  /** V36: Query current persisted Mechanic G-Series drone form (for cross-room sync). */
  public getActiveMechanicDroneForm(): { form: DroneForm; extendedOnce: boolean } | null {
    const field = this.fields.find(
      (f) => f.spec.behaviorMode === 'g_series_tri_form' || f.spec.dedupeKey === 'mechanic_g_series',
    );
    return field ? { form: field.droneForm, extendedOnce: field.droneExtendedOnce } : null;
  }

  /** V36 (WS-0 #3): Apply Summoner short-press Frenzy (360t, period x0.68, moveSpeed x1.30) to all active summons. */
  public applySummonFrenzy(durationTicks = 360, periodMult = 0.68, speedMult = 1.3): number {
    let count = 0;
    for (const f of this.fields) {
      if (!f.spec.commandHooks?.acceptsFrenzy && !f.spec.dedupeKey.startsWith('summoner_')) continue;
      f.frenzyRemainingTicks = Math.max(f.frenzyRemainingTicks, durationTicks);
      f.frenzyPeriodMult = periodMult;
      f.frenzySpeedMult = speedMult;
      count += 1;
    }
    return count;
  }

  /** V36 (WS-0 #3): Apply Summoner Whip buff to all active summons accepting whip acceleration/damage boost. */
  public applySummonWhipBuff(durationTicks = 300, periodMult = 0.8, damageMult = 1.15): number {
    let count = 0;
    for (const f of this.fields) {
      if (!f.spec.commandHooks?.acceptsWhipBuff && !f.spec.dedupeKey.startsWith('summoner_')) continue;
      f.whipBuffTicks = Math.max(f.whipBuffTicks, durationTicks);
      f.whipPeriodMult = periodMult;
      f.whipDamageMult = damageMult;
      count += 1;
    }
    return count;
  }

  /** V36 (WS-0 #3): Set tactical focus target uid (Mark the Target / 丸子集火). */
  public setFieldFocusTarget(targetUid: number | null, untilTick: number): void {
    this.fieldFocusTargetUid = targetUid;
    this.fieldFocusUntilTick = targetUid !== null ? untilTick : 0;
  }

  public getFieldFocusTargetUid(currentTick?: number): number | null {
    if (this.fieldFocusTargetUid === null) return null;
    if (currentTick !== undefined && currentTick > this.fieldFocusUntilTick) return null;
    return this.fieldFocusTargetUid;
  }

  /** V36 (WS-0 #3): Toggle summon recall / hold-fire command (optional auto-expire tick). */
  public setSummonsHoldFire(holdFire: boolean, untilTick = 0): void {
    this.summonsHoldFire = holdFire;
    this.summonsHoldFireUntilTick = holdFire ? untilTick : 0;
  }

  public isSummonsHoldFire(): boolean {
    return this.summonsHoldFire;
  }

  /** V36 (WS-0 #3): Sacrifice eligible summons into instant burst explosions. */
  public executeSpiritSacrifice(
    adapter: SkillPrimitiveEngineAdapter,
    dedupeKeys?: readonly string[],
    source?: Pick<SkillDefinition,'id'|'slotKey'>,
  ): { sacrificedCount: number; totalDamage: number } {
    const keySet = dedupeKeys ? new Set(dedupeKeys) : null;
    const orderedTargets = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
    const remaining: ActiveFieldEntity[] = [];
    let sacrificedCount = 0;
    let totalDamage = 0;

    for (const field of this.fields) {
      const eligible =
        Boolean(field.spec.commandHooks?.acceptsSacrifice) &&
        (!keySet || keySet.has(field.spec.dedupeKey));
      if (!eligible || field.exploded) {
        remaining.push(field);
        continue;
      }
      sacrificedCount += 1;
      const mult = field.spec.commandHooks?.sacrificeBurstMult ?? 1.85;
      const res = this.settleSingleBlastFieldV36(
        adapter,
        field,
        orderedTargets,
        this.updatedSkills && source ? source.id : field.sourceSkillId,
        this.updatedSkills && source ? source.slotKey : field.sourceSlotKey,
        1.0,
        field.spec.radiusPx * 1.2,
        mult,
      );
      totalDamage += res.damage;
    }

    this.fields = remaining;
    return { sacrificedCount, totalDamage };
  }

  // ==========================================================================
  // V36 Cross-Room Export / Import / Deterministic Entry Reposition (P0-3)
  // ==========================================================================

  /** Export all persisted V36 fields & bound secondary triggers with relative pulse phase for lossless JSON cold resume. */
  public exportCrossRoomStateV36(currentTick: number): V36SkillPrimitiveCrossRoomSnapshot {
    const sortedFields = [...this.fields]
      .filter((f) => !f.exploded && !f.burstTriggered && Boolean(f.spec.persistAcrossRooms || !f.spec.clearOnRoomExit))
      .sort((a, b) => a.id - b.id);
    const persistedIds = new Set(sortedFields.map((f) => f.id));

    const activeFields: V36PersistedFieldSnapshot[] = sortedFields.map((f) => ({
      id: f.id,
      castId: f.castId,
      castTick: f.castTick,
      sourceSkillId: f.sourceSkillId,
      sourceSlotKey: f.sourceSlotKey,
      spec: deepClone(f.spec),
      areaScale: f.areaScale,
      facing: f.facing,
      x: f.x,
      y: f.y,
      x2: f.x2,
      y2: f.y2,
      z: f.z,
      radiusPx: f.radiusPx,
      ageTicks: f.ageTicks,
      remainingTicks: f.remainingTicks,
      durationTicks: f.durationTicks,
      nextPulseRemainingTicks: Math.max(0, f.nextPulseTick - currentTick),
      attackCycleIndex: f.attackCycleIndex,
      attackCycleCdTicks: f.attackCycleCdTicks,
      droneForm: f.droneForm,
      droneExtendedOnce: f.droneExtendedOnce,
      frenzyRemainingTicks: f.frenzyRemainingTicks,
      frenzyPeriodMult: f.frenzyPeriodMult,
      frenzySpeedMult: f.frenzySpeedMult,
      whipBuffTicks: f.whipBuffTicks,
      whipPeriodMult: f.whipPeriodMult,
      whipDamageMult: f.whipDamageMult,
      countdownRemainingTicks: f.countdownRemainingTicks,
      isShadowReplay: f.isShadowReplay,
      damageScaleOverride: f.damageScaleOverride,
      maxPulsesBudget: f.maxPulsesBudget,
      pulsesDelivered: f.pulsesDelivered,
      recordedSkills: f.recordedSkills.map((r) => ({ ...r })),
      replayCursor: f.replayCursor,
      ...(f.paramSnapshot ? { paramSnapshot: { ...f.paramSnapshot } } : {}),
    }));

    const secondaryTriggers: V36PersistedSecondaryTriggerSnapshot[] = [...this.pendingSecondaryTriggers]
      .filter((t) => !!t.spec.blood || (t.boundEntityId > 0 && persistedIds.has(t.boundEntityId)))
      .sort((a, b) => a.id - b.id)
      .map((t) => ({
        id: t.id,
        castId: t.castId,
        specId: t.specId,
        sourceSkillId: t.sourceSkillId,
        sourceSlotKey: t.sourceSlotKey,
        spec: deepClone(t.spec),
        armedTick: t.armedTick,
        minTriggerRemainingTicks: Math.max(0, t.minTriggerTick - currentTick),
        remainingWindowTicks: Math.max(0, t.expiresTick - currentTick),
        remainingTriggers: t.remainingTriggers,
        boundEntityId: t.boundEntityId,
        boundTargetUid: t.boundTargetUid,
        armedX: t.armedX,
        armedY: t.armedY,
        facing: t.facing,
        areaScale: t.areaScale,
        isShadowReplay: t.isShadowReplay,
        replayAutoOnly: t.replayAutoOnly,
        ...(t.chargeDamageMult !== undefined ? { chargeDamageMult: t.chargeDamageMult } : {}),
        ...(t.paramSnapshot ? { paramSnapshot: { ...t.paramSnapshot } } : {}),
      }));

    return {
      nextCastId: this.nextCastId,
      nextEntityId: this.nextEntityId,
      activeFields,
      secondaryTriggers,
      summonsHoldFire: this.summonsHoldFire,
      summonsHoldRemainingTicks: this.summonsHoldFire ? Math.max(0, this.summonsHoldFireUntilTick - currentTick) : 0,
    };
  }

  /**
   * Restore persisted V36 fields & bound secondary triggers at the strict post-clear, pre-first-tick anchor.
   * Restores exact relative pulse phase (`nextPulseTick = currentTick + nextPulseRemainingTicks`) without recomputing first tick!
   */
  public importCrossRoomStateV36(snap: V36SkillPrimitiveCrossRoomSnapshot, currentTick: number): void {
    this.nextCastId = Math.max(1, snap.nextCastId | 0);
    this.nextEntityId = Math.max(1, snap.nextEntityId | 0);
    // An old snapshot has no deadline. Do not turn it into an infinite wait.
    const hold = Math.min(210, Math.max(0, Math.floor(snap.summonsHoldRemainingTicks ?? 0)));
    this.setSummonsHoldFire(Boolean(snap.summonsHoldFire) && hold > 0, currentTick + hold);
    this.fieldFocusTargetUid = null;
    this.fieldFocusUntilTick = 0;

    this.fields = snap.activeFields
      .map((f): ActiveFieldEntity => ({
        id: f.id,
        castId: f.castId,
        castTick: f.castTick,
        sourceSkillId: f.sourceSkillId,
        sourceSlotKey: f.sourceSlotKey,
        spec: deepClone(f.spec),
        areaScale: f.areaScale,
        facing: f.facing,
        x: f.x,
        y: f.y,
        x2: f.x2,
        y2: f.y2,
        z: f.z,
        radiusPx: f.radiusPx,
        ageTicks: f.ageTicks,
        remainingTicks: f.remainingTicks,
        durationTicks: f.durationTicks,
        nextPulseTick: currentTick + Math.max(0, f.nextPulseRemainingTicks),
        recordedSkills: f.recordedSkills.map((r) => ({ ...r })),
        replayCursor: f.replayCursor,
        lastHitTickByUid: {},
        droneForm: f.droneForm,
        droneExtendedOnce: Boolean(f.droneExtendedOnce),
        frenzyRemainingTicks: f.frenzyRemainingTicks,
        frenzyPeriodMult: f.frenzyPeriodMult,
        frenzySpeedMult: f.frenzySpeedMult,
        whipBuffTicks: f.whipBuffTicks,
        whipPeriodMult: f.whipPeriodMult,
        whipDamageMult: f.whipDamageMult,
        attackCycleIndex: f.attackCycleIndex,
        attackCycleCdTicks: f.attackCycleCdTicks,
        countdownRemainingTicks: f.countdownRemainingTicks,
        exploded: false,
        detonateTarget: null,
        isShadowReplay: Boolean(f.isShadowReplay),
        damageScaleOverride: f.damageScaleOverride ?? 1.0,
        maxPulsesBudget: f.maxPulsesBudget ?? 0,
        pulsesDelivered: f.pulsesDelivered ?? 0,
        burstTriggered: false,
        ...(f.paramSnapshot ? { paramSnapshot: { ...f.paramSnapshot } } : {}),
      }))
      .sort((a, b) => a.id - b.id);

    this.pendingSecondaryTriggers = snap.secondaryTriggers
      .map((t): PendingSecondaryTriggerV36 => ({
        id: t.id,
        castId: t.castId,
        specId: t.specId,
        sourceSkillId: t.sourceSkillId,
        sourceSlotKey: t.sourceSlotKey,
        spec: deepClone(t.spec),
        armedTick: t.armedTick,
        minTriggerTick: currentTick + Math.max(0, t.minTriggerRemainingTicks),
        expiresTick: currentTick + Math.max(0, t.remainingWindowTicks),
        remainingTriggers: t.remainingTriggers,
        boundEntityId: t.boundEntityId,
        boundTargetUid: t.boundTargetUid,
        armedX: t.armedX,
        armedY: t.armedY,
        facing: t.facing,
        areaScale: t.areaScale,
        isShadowReplay: Boolean(t.isShadowReplay),
        replayAutoOnly: Boolean(t.replayAutoOnly),
        ...(t.chargeDamageMult !== undefined ? { chargeDamageMult: t.chargeDamageMult } : {}),
        ...(t.paramSnapshot ? { paramSnapshot: { ...t.paramSnapshot } } : {}),
      }))
      .sort((a, b) => a.id - b.id);
  }

  /**
   * Deterministic shared room-entry repositioning for persisted fields (called identically on BOTH continuous door-crossing and cold resume).
   */
  public repositionPersistedFieldsForRoomEntry(
    entryPt: { x: number; y: number },
    facing: Facing,
    walkXMax: number,
    currentTick?: number,
  ): void {
    if (this.fields.length === 0) return;
    const offsets: readonly (readonly [number, number])[] = [
      [-36, 0],
      [-56, -28],
      [-56, 28],
      [-76, -42],
      [-76, 42],
      [-96, -24],
      [-96, 24],
      [-96, 0],
    ];
    this.fields.sort((a, b) => a.id - b.id);
    for (let i = 0; i < this.fields.length; i++) {
      const f = this.fields[i]!;
      const [ox, oy] = offsets[i % offsets.length]!;
      f.facing = facing;
      f.x = clamp(entryPt.x + facing * ox, WALKABLE_X_MIN + 16, walkXMax - 16);
      f.y = clamp(entryPt.y + oy, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8);
      f.x2 = clamp(f.x + facing * f.radiusPx, WALKABLE_X_MIN, walkXMax);
      f.y2 = f.y;
      f.lastHitTickByUid = {};
      // Normalize stale past-due nextPulseTick to currentTick so continuous door-crossing & JSON cold-resume match bit-for-bit!
      if (currentTick !== undefined && f.nextPulseTick < currentTick) {
        f.nextPulseTick = currentTick;
      }
    }
  }

  /** Aggregate active aura_zone modifiers (and V36 G-2 drone 12% DR) for player/target coordinates. */
  public collectActiveAuraMods(
    playerX: number,
    playerY: number,
    targetX: number,
    targetY: number,
  ): Required<UnifiedFieldAuraMods> {
    const full = this.collectActiveAuraModsV36(playerX, playerY, targetX, targetY);
    return {
      flatStrInt: full.flatStrInt,
      defPenPct: full.defPenPct,
      elemResShred: full.elemResShred,
      drRatio: full.drRatio,
    };
  }

  /** V36 extended aura aggregation including skillAtkPct / atkSpdPct / moveSpdPct (excludes self-pulse skillAtkPct to prevent self-inflation). */
  public collectActiveAuraModsV36(
    playerX: number,
    playerY: number,
    targetX: number,
    targetY: number,
    excludeSkillAtkForSourceSkillId?: string,
  ): Required<UnifiedFieldAuraMods> & {
    skillAtkPct: number;
    atkSpdPct: number;
    moveSpdPct: number;
  } {
    let flatStrInt = 0;
    let defPenPct = 0;
    let elemResShred = 0;
    let drRatio = 0;
    let skillAtkPct = 0;
    let atkSpdPct = 0;
    let moveSpdPct = 0;
    for (const f of this.fields) {
      if (f.remainingTicks <= 0 || f.exploded) continue;
      if (f.spec.behaviorMode === 'g_series_tri_form' && f.droneForm === 2) {
        if (Math.hypot(playerX - f.x, playerY - f.y) <= f.radiusPx) {
          drRatio += 0.12;
        }
      }
      const m = f.spec.auraMods;
      if (!m) continue;
      const playerInside = Math.hypot(playerX - f.x, playerY - f.y) <= f.radiusPx;
      const targetInside = Math.hypot(targetX - f.x, targetY - f.y) <= f.radiusPx;
      if (playerInside && !m.companionOnly) {
        if (m.flatStrInt) flatStrInt += m.flatStrInt;
        if (m.drRatio && !f.dome) drRatio += m.drRatio;
        if (m.skillAtkPct && f.sourceSkillId !== excludeSkillAtkForSourceSkillId) {
          skillAtkPct += m.skillAtkPct;
        }
        if (m.atkSpdPct) atkSpdPct += m.atkSpdPct;
        if (m.moveSpdPct) moveSpdPct += m.moveSpdPct;
      }
      if (targetInside) {
        if (m.defPenPct) defPenPct = Math.max(defPenPct, m.defPenPct);
        if (m.elemResShred) elemResShred = Math.max(elemResShred, m.elemResShred);
      }
    }
    return { flatStrInt, defPenPct, elemResShred, drRatio, skillAtkPct, atkSpdPct, moveSpdPct };
  }

  /** Like the ordinary Nen barrier, even the blow that breaks the dome is
   * stopped. Break, timeout and manual release spend one shared trigger. */
  public absorbUltimateGuard(adapter: SkillPrimitiveEngineAdapter, damage:number, target=adapter.player): boolean {
    if (!this.updatedSkills || adapter.weaponRules < 36 || damage <= 0) return false;
    const field = this.fields.find(f => f.dome && !f.exploded && f.remainingTicks > 0 &&
      Math.hypot(target.x-f.x,target.y-f.y) <= f.radiusPx);
    if (!field?.dome) return false;
    field.dome.hp -= damage;
    if (field.dome.hp <= 0) {
      const armed = this.pendingSecondaryTriggers.find(t => t.boundEntityId === field.id);
      if (armed) this.executeSecondaryTriggerEffect(adapter,armed);
      else this.fields = this.fields.filter(f => f !== field);
    }
    return true;
  }

  /** V36: Check whether a live non-exploded field with `dedupeKey` covers `(px, py)`. */
  public isPlayerInsideActiveFieldV36(dedupeKey: string, px: number, py: number): boolean {
    for (const f of this.fields) {
      if (f.remainingTicks <= 0 || f.exploded) continue;
      if (f.spec.dedupeKey !== dedupeKey) continue;
      if (Math.hypot(px - f.x, py - f.y) <= f.radiusPx) return true;
    }
    return false;
  }

  /** V36 (ADR-5): Collect shared aura_zone modifiers for a live Companion APC at (compX, compY). */
  public collectCompanionSharedAuraV36(
    compX: number,
    compY: number,
  ): {
    attackPct: number;
    atkSpdPct: number;
    moveSpdPct: number;
    drRatio: number;
    sources: string[];
  } {
    let attackPct = 0;
    let atkSpdPct = 0;
    let moveSpdPct = 0;
    let drRatio = 0;
    const sources: string[] = [];
    for (const f of this.fields) {
      if (f.remainingTicks <= 0 || f.exploded) continue;
      const m = f.spec.auraMods;
      if (!m?.shareWithCompanions) continue;
      if (Math.hypot(compX - f.x, compY - f.y) > f.radiusPx) continue;
      if (m.skillAtkPct) attackPct += m.skillAtkPct;
      if (m.companionAttackPct) attackPct += m.companionAttackPct;
      if (m.atkSpdPct) atkSpdPct += m.atkSpdPct;
      if (m.moveSpdPct) moveSpdPct += m.moveSpdPct;
      if (m.drRatio) drRatio = Math.max(drRatio, m.drRatio);
      if (!sources.includes(f.sourceSkillId)) sources.push(f.sourceSkillId);
    }
    return { attackPct, atkSpdPct, moveSpdPct, drRatio, sources };
  }

  private executeDirectSkillHit(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    hit: SkillHitEvent,
    damageScaleOverride: number,
    poiseMult: number,
    isGrabCannon: boolean,
  ): boolean {
    const p = adapter.player;
    const silverRound = this.magazine.fire(p.buffs, cast.skill.id, cast.castTick,
      cast.channelFinisherFired ? -1 : cast.channelPulses ?? 0);
    const worldBox = transformSkillHitbox(
      p.x,
      p.y,
      p.z,
      p.facing,
      hit.hitbox,
      0,
      cast.areaScale,
      cast.areaScale > 1,
    );
    adapter.onActiveHitbox?.(worldBox);
    const ordered = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
    let anyLanded = false;
    for (const foe of ordered) {
      if (!isTargetAttackable(foe)) continue;
      const hurt = buildHurtbox(
        foe.x,
        foe.y,
        foe.z,
        foe.state,
        foe.hurtboxHalfW,
        foe.hurtboxHalfY,
        foe.hurtboxHeight,
      );
      if (!aabbOverlap3D(worldBox, hurt) || (hit.sweep && !overlapsSweep(worldBox,hurt))) continue;
      const rush=cast.skill.id==='voy_rime_sail_H'&&cast.spec.channel?.glideSpeed;
      let strike=hit,fixed=false;
      if(rush){
        const entry=cast.iceRushTargets?.get(foe.uid);
        if(entry==='fixed')continue;
        fixed=!entry&&(foe.anchored||foe.isSuperArmored);
        if(!fixed){
          const pulse=cast.channelPulses??1;
          strike={...hit,statusInflict:pulse===22?hit.statusInflict:null};
          for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const)
            strike[k]=Math.round(hit[k]*pulse/22)-Math.round(hit[k]*(pulse-1)/22);
        }
      }
      const contact = hitContact(worldBox, hurt, p.facing);
      const res = adapter.resolvePrimitiveHit({
        castId: cast.castId,
        castTick: cast.castTick,
        sourceSkillId: cast.skill.id,
        sourceSlotKey: cast.skill.slotKey,
        targetUid: foe.uid,
        hit: strike,
        silverRound,
        worldBox,
        contact,
        facing: p.facing,
        element: null,
        ...(cast.paramSnapshot ? { paramSnapshot: cast.paramSnapshot } : {}),
        damageScaleOverride,
        poiseMult,
        isPrimaryDirect: true,
        isGrabCannon:isGrabCannon||fixed,
        isProjectile: false,
        isFieldPulse: false,
        isShadowReplay: cast.isShadowReplay,
      });
      if (res.landed) {
        if(rush)(cast.iceRushTargets??=new Map()).set(foe.uid,fixed?'fixed':'carried');
        anyLanded = true;
        this.notifyPrimaryContactOnce(adapter, cast, foe.uid, contact);
      }
    }
    return anyLanded;
  }

  private notifyPrimaryContactOnce(
    adapter: SkillPrimitiveEngineAdapter,
    cast: ActiveCastRuntime,
    targetUid: number,
    contact: Vec3,
  ): void {
    this.notifyPrimaryContactOnceByMeta(
      adapter,
      cast.castId,
      cast.skill.id,
      cast.skill.slotKey,
      targetUid,
      contact,
      cast.castTick,
    );
  }

  private notifyPrimaryContactOnceByMeta(
    adapter: SkillPrimitiveEngineAdapter,
    castId: number,
    skillId: string,
    slotKey: string,
    targetUid: number,
    contact: Vec3,
    castTick: number,
  ): void {
    if (this.primaryContactAwardedCastIds.has(castId)) return;
    this.primaryContactAwardedCastIds.add(castId);
    if (this.updatedSkills && adapter.weaponRules >= 36) {
      const mark = this.pendingSecondaryTriggers.find(t => t.castId === castId && contactMarks.has(t.specId));
      if (mark) mark.boundTargetUid = targetUid;
    }
    adapter.onPrimarySkillContact?.(castId, skillId, slotKey, targetUid, contact, castTick);
  }

  // ==========================================================================
  // Deterministic V34/V35 & V36 State Hashing (Sorted Keys + Explicit Lengths · Zero Visuals)
  // ==========================================================================

  public appendHash(words: number[]): void {
    words.push(this.nextCastId | 0, this.nextEntityId | 0, this.lastCastTick | 0, this.lastCastChargeTicks | 0);

    // Buffered hitstop edge state
    if (this.bufferedHitstopEdges) {
      const b = this.bufferedHitstopEdges;
      const mask =
        (b.left ? 1 : 0) |
        (b.right ? 2 : 0) |
        (b.up ? 4 : 0) |
        (b.down ? 8 : 0) |
        (b.attack ? 16 : 0) |
        (b.skillZ ? 32 : 0) |
        (b.jump ? 64 : 0) |
        (b.space ? 128 : 0);
      const slotKeys = Object.keys(b.slots).filter((k) => b.slots[k]).sort();
      words.push(1, mask | 0, slotKeys.length >>> 0);
      for (const k of slotKeys) words.push(hashStr32(k));
    } else {
      words.push(0);
    }

    // Active cast state
    const c = this.activeCast;
    if (c) {
      words.push(
        1,
        c.castId | 0,
        c.castTick | 0,
        hashStr32(c.skill.id),
        Math.round(c.areaScale * 1000) | 0,
        c.chargeHolding ? 1 : 0,
        c.chargeReleased ? 1 : 0,
        c.chargeTicks | 0,
        c.chargeTierIndex | 0,
        c.chargeResourceConsumed ? 1 : 0,
        c.projectileSpawned ? 1 : 0,
        c.rekkaStageIndex | 0,
        c.rekkaStageTick | 0,
        c.rekkaStageHitLanded ? 1 : 0,
        c.rekkaNextQueued ? 1 : 0,
        c.rekkaQueuedDir | 0,
        c.rekkaQueuedYDir | 0,
        hashStr32(c.channelPhase),
        c.autoChannel ? Math.round(c.channelTicks * 100) : c.channelTicks | 0,
        c.channelNextPulseTick | 0,
        c.channelTapCount | 0,
        hashStr32(c.grabPhase),
        c.grabHoldTick | 0,
        c.grabTargetUid ?? -1,
        c.grabAnchor ? Math.round(c.grabAnchor.x * 100) | 0 : 0,
        c.grabAnchor ? Math.round(c.grabAnchor.y * 100) | 0 : 0,
        c.grabAnchor ? Math.round(c.grabAnchor.z * 100) | 0 : 0,
        c.grabAnchor ? Math.round(c.grabAnchor.angleDeg * 100) | 0 : 0,
      );
      if(c.flower){
        const f=c.flower;
        words.push(0xF10A,Math.round(f.start*1000),f.facing,f.stay?1:0,f.sheathed??-1,
          f.marks.size,...[...f.marks].sort((a,b)=>a-b));
      }
      if(c.iceRushTargets){
        words.push(0x1ce4,c.iceRushTargets.size);
        for(const [uid,mode] of [...c.iceRushTargets].sort(([a],[b])=>a-b))words.push(uid,Number(mode==='fixed'));
      }
      if(c.roundsFired)words.push(0x510A,c.roundsFired);
      if(c.takeoffZ!==undefined)words.push(0x62a1,Math.round(c.takeoffZ*1000));
      if(c.spec.channel?.shotLimit)words.push(0x510B,c.channelPulses??0);
      if(c.struckBySweep?.size)words.push(0xD2A0,c.struckBySweep.size,...[...c.struckBySweep].sort((a,b)=>a-b));
      const hitSetSorted = [...c.rekkaStageHitUids].sort((a, b) => a - b);
      words.push(hitSetSorted.length >>> 0);
      for (const uid of hitSetSorted) words.push(uid | 0);
    } else {
      words.push(0);
    }

    // Active projectiles (sorted by id, per-target maps sorted by uid)
    const sortedProj = [...this.projectiles].sort((a, b) => a.id - b.id);
    words.push(sortedProj.length >>> 0);
    for (const p of sortedProj) {
      words.push(
        p.id | 0,
        p.castId | 0,
        hashStr32(p.sourceSkillId),
        p.tierIndex | 0,
        p.facing | 0,
        Math.round(p.x * 100) | 0,
        Math.round(p.y * 100) | 0,
        Math.round(p.z * 100) | 0,
        Math.round(p.vx * 100) | 0,
        Math.round(p.halfW * 100) | 0,
        Math.round(p.halfY * 100) | 0,
        Math.round(p.traveledPx * 100) | 0,
        Math.round(p.areaScale * 1000) | 0,
        p.ageTicks | 0,
        p.lifeTicks | 0,
        p.reflected ? 1 : 0,
      );
      if(p.spin)words.push(0xF0A0,hashStr32(p.spin.phase),p.spin.start,Math.round(p.spin.homeX*100),
        Math.round(p.spin.homeY*100),p.spin.air?1:0);
      if (p.silverRound) words.push(0x51A7);
      if (p.spec.laneSpeed) words.push(0x51A8,p.spec.laneSpeed);
      const hitUids = Object.keys(p.hitCountByUid).map(Number).sort((a, b) => a - b);
      words.push(hitUids.length >>> 0);
      for (const uid of hitUids) {
        words.push(uid | 0, (p.hitCountByUid[uid] ?? 0) | 0, (p.lastHitTickByUid[uid] ?? -1) | 0);
      }
      if (p.elementSnapshot !== undefined || p.overloadDamageMult !== undefined) {
        words.push(
          hashStr32(p.elementSnapshot ?? 'none'),
          Math.round((p.overloadDamageMult ?? 1) * 1000) | 0,
          Math.round((p.overloadDefPenPct ?? 0) * 100) | 0,
        );
      }
    }

    // Pending columns
    const sortedCols = [...this.pendingColumns].sort((a, b) => a.spawnAtTick - b.spawnAtTick || a.id - b.id);
    words.push(sortedCols.length >>> 0);
    for (const col of sortedCols) {
      words.push(
        col.id | 0,
        col.spawnAtTick | 0,
        col.castId | 0,
        col.columnIndex | 0,
        Math.round(col.x * 100) | 0,
        Math.round(col.y * 100) | 0,
      );
    }

    // Active fields (sorted by id)
    const sortedFields = [...this.fields].sort((a, b) => a.id - b.id);
    words.push(sortedFields.length >>> 0);
    for (const f of sortedFields) {
      words.push(
        f.id | 0,
        f.castId | 0,
        hashStr32(f.spec.kind),
        hashStr32(f.spec.dedupeKey),
        Math.round(f.x * 100) | 0,
        Math.round(f.y * 100) | 0,
        Math.round(f.radiusPx * 100) | 0,
        Math.round(f.areaScale * 1000) | 0,
        f.remainingTicks | 0,
        f.nextPulseTick | 0,
        f.recordedSkills.length >>> 0,
        f.replayCursor | 0,
      );
      for (const r of f.recordedSkills) {
        words.push(hashStr32(r.skillId), r.facing | 0);
      }
    }
  }

  /**
   * V36 (WS-2 §5.3): Additional deterministic hash words strictly gated under `weaponRules >= 36`.
   * Captures SecondaryTriggers, ChargeAim/Multi-Grab, V36 projectile kinematics, single-track fields + relative pulse phase
   * + recorded chargeTierIndex/areaScale, global summon command state, and Six Paths replay queues.
   */
  public appendHashV36(words: number[], currentTick: number): void {
    // ① pendingSecondaryTriggers
    const sortedTrigs = [...this.pendingSecondaryTriggers].sort((a, b) => a.id - b.id);
    words.push(sortedTrigs.length >>> 0);
    for (const t of sortedTrigs) {
      words.push(
        t.id | 0,
        t.castId | 0,
        hashStr32(t.specId),
        t.armedTick | 0,
        t.expiresTick | 0,
        t.remainingTriggers | 0,
        t.boundEntityId | 0,
        t.boundTargetUid | 0,
        Math.round(t.armedX * 100) | 0,
        Math.round(t.armedY * 100) | 0,
      );
      if(t.queuedPress)words.push(0x5ec1);
      if(t.spec.blood)words.push(0xb10d,t.spec.blood.units,t.spec.blood.lastTick??-1,t.spec.blood.lastGain??0);
    }

    // ② activeCast V36 delta
    const c = this.activeCast;
    if (c) {
      words.push(
        1,
        c.aimActive ? 1 : 0,
        Math.round(c.aimCursorX * 100) | 0,
        Math.round(c.aimCursorY * 100) | 0,
        c.staticHitsTierApplied ? 1 : 0,
        c.grabTargetUids.length >>> 0,
      );
      for (const uid of c.grabTargetUids) words.push(uid | 0);
      words.push(c.lockedAimPoints.length >>> 0);
      for (const pt of c.lockedAimPoints) {
        words.push(Math.round(pt.x * 100) | 0, Math.round(pt.y * 100) | 0);
      }
    } else {
      words.push(0);
    }

    // ③ projectiles V36 delta + pendingBarrageWaves
    const sortedProj = [...this.projectiles].sort((a, b) => a.id - b.id);
    words.push(sortedProj.length >>> 0);
    for (const p of sortedProj) {
      words.push(
        Math.round(p.vz * 100) | 0,
        p.barrageImpactTick | 0,
        p.arraySlotIndex | 0,
        hashStr32(p.arrayPhase),
        p.targetUid | 0,
      );
    }
    const sortedBarrage = [...this.pendingBarrageWaves].sort(
      (a, b) => a.spawnAtTick - b.spawnAtTick || a.id - b.id,
    );
    words.push(sortedBarrage.length >>> 0);
    for (const bw of sortedBarrage) {
      words.push(
        bw.id | 0,
        bw.spawnAtTick | 0,
        bw.castId | 0,
        bw.waveIndex | 0,
        Math.round(bw.zoneCenterX * 100) | 0,
        Math.round(bw.zoneCenterY * 100) | 0,
      );
    }

    // ④ fields V36 delta (sorted by id) including relative pulse phase & recorded chargeTierIndex/areaScale
    const sortedFields = [...this.fields].sort((a, b) => a.id - b.id);
    words.push(sortedFields.length >>> 0);
    for (const f of sortedFields) {
      if (f.dome) words.push(f.dome.hp | 0, f.dome.maxHp | 0);
      words.push(
        f.droneForm | 0,
        f.droneExtendedOnce ? 1 : 0,
        f.frenzyRemainingTicks | 0,
        f.whipBuffTicks | 0,
        f.attackCycleIndex | 0,
        f.attackCycleCdTicks | 0,
        f.countdownRemainingTicks | 0,
        Math.max(0, f.nextPulseTick - currentTick) | 0,
        f.isShadowReplay ? 1 : 0,
        f.recordedSkills.length >>> 0,
      );
      for (const r of f.recordedSkills) {
        words.push(
          hashStr32(r.skillId),
          r.facing | 0,
          r.chargeTierIndex | 0,
          Math.round(r.areaScale * 1000) | 0,
        );
      }
    }

    // ⑤ Global summon tactical command state
    words.push(
      this.fieldFocusTargetUid ?? -1,
      this.fieldFocusUntilTick | 0,
      this.summonsHoldFire ? 1 : 0,
    );

    if (this.summonsHoldFire && !this.legacyV36Playback) {
      words.push(Math.max(0, this.summonsHoldFireUntilTick - currentTick) | 0);
    }

    // ⑥ Six Paths replay queues (sorted by executeAtTick, id)
    const sortedSkillJobs = [...this.pendingShadowReplaySkills].sort(
      (a, b) => a.executeAtTick - b.executeAtTick || a.id - b.id,
    );
    words.push(sortedSkillJobs.length >>> 0);
    for (const sj of sortedSkillJobs) {
      words.push(
        sj.id | 0,
        sj.castId | 0,
        hashStr32(sj.skillId),
        sj.executeAtTick | 0,
        sj.chargeTierIndex | 0,
        Math.round(sj.x * 100) | 0,
        Math.round(sj.y * 100) | 0,
        sj.facing | 0,
        Math.round(sj.damageScale * 1000) | 0,
      );
    }
    const sortedHitJobs = [...this.shadowReplayHitQueue].sort(
      (a, b) => a.executeAtTick - b.executeAtTick || a.id - b.id,
    );
    words.push(sortedHitJobs.length >>> 0);
    for (const hj of sortedHitJobs) {
      words.push(
        hj.id | 0,
        hj.castId | 0,
        hj.segmentIndex | 0,
        hashStr32(hj.sourceSkillId),
        hj.executeAtTick | 0,
        Math.round(hj.x * 100) | 0,
        Math.round(hj.y * 100) | 0,
        hj.facing | 0,
        Math.round(hj.damageScale * 1000) | 0,
      );
    }
  }

  // ==========================================================================
  // Read-Only WS-E Render Snapshots (Strictly Never Enter Hash or Save)
  // ==========================================================================

  public getProjectileSnapshots(): readonly ProjectileVisualSnapshot[] {
    return this.projectiles.map((p) => {
      const renderShape: ProjectileShape =
        p.spec.shape === 'falling_barrage'
          ? 'orb'
          : p.spec.shape === 'floating_array'
            ? 'crescent'
            : p.spec.shape;
      const barrageDrops: readonly BarrageDropVisualSnapshot[] | undefined =
        p.spec.shape === 'falling_barrage'
          ? [
              {
                x: p.x,
                y: p.y,
                z: p.z,
                groundY: p.y,
                phase:
                  p.z <= 8
                    ? 'impact'
                    : p.ageTicks <= (p.spec.fallingBarrage?.shadowLeadTicks ?? 4)
                      ? 'telegraph'
                      : 'falling',
              },
            ]
          : undefined;
      const arraySatellites: readonly ArraySatelliteVisualSnapshot[] | undefined =
        p.spec.shape === 'floating_array'
          ? [
              {
                angleRad:
                  (Math.max(0, p.arraySlotIndex) / Math.max(1, p.columnCount)) * Math.PI * 2 +
                  p.ageTicks * 0.08,
                x: p.x,
                y: p.y,
                z: p.z,
                mode: p.arrayPhase === 'volley' || p.arrayPhase === 'homing' ? 'volley' : 'orbit',
              },
            ]
          : undefined;
      return {
        id: p.id,
        castId: p.castId,
        skillId: p.sourceSkillId,
        shape: renderShape,
        ...(p.spec.shape !== renderShape ? { shapeV36: p.spec.shape } : {}),
        vfxType: p.spec.vfxType,
        tierRow: p.tierRow,
        tierIndex: p.tierIndex,
        tier: p.tierIndex,
        facing: p.facing,
        x: p.x,
        y: p.y,
        z: p.z,
        bounds: buildProjectileBounds(p, false),
        ageTicks: p.ageTicks,
        lifeTicks: p.lifeTicks,
        totalTicks: p.lifeTicks,
        columnIndex: p.columnIndex,
        columnCount: p.columnCount,
        columns:
          p.spec.shape === 'ground_column_chain'
            ? [
                {
                  index: p.columnIndex,
                  x: p.x,
                  y: p.y,
                  ageTicks: p.ageTicks,
                  durationTicks: p.lifeTicks,
                  halfW: p.halfW,
                  halfY: p.halfY,
                },
              ]
            : undefined,
        ...(barrageDrops ? { barrageDrops } : {}),
        ...(arraySatellites ? { arraySatellites } : {}),
        reflected: p.reflected,
        ...(p.elementSnapshot !== undefined ? { elementSnapshot: p.elementSnapshot } : {}),
        ...(p.overloadDamageMult !== undefined ? { overloadDamageMult: p.overloadDamageMult } : {}),
      };
    });
  }

  public getFieldSnapshots(): readonly FieldVisualSnapshot[] {
    return this.fields.map((f) => {
      const renderKind: UnifiedFieldKind =
        f.spec.kind === 'shadow_clone_finish' ? 'shadow_recorder' : f.spec.kind;
      const shadowReplay: ShadowReplayVisualSnapshot | undefined =
        f.spec.kind === 'shadow_clone_finish' || f.spec.kind === 'shadow_recorder'
          ? {
              poseClip: 3 + (f.attackCycleIndex % 4),
              facing: f.facing,
              chargeTierIndex: Math.min(2, Math.max(0, f.recordedSkills.at(-1)?.chargeTierIndex ?? 2)),
              tintHex: 0xff6e2b,
            }
          : undefined;
      return {
        id: f.id,
        castId: f.castId,
        skillId: f.sourceSkillId,
        kind: renderKind,
        ...(f.rideBuff?{ridden:true}:{}),
        ...(f.dome ? {domeIntegrity: f.dome.hp / f.dome.maxHp} : {}),
        ...(f.spec.kind !== renderKind ? { kindV36: f.spec.kind } : {}),
        ...(f.spec.behaviorMode === 'g_series_tri_form'
          ? {
              droneForm: f.droneForm,
              isAttacking: f.lastFireAgeTicks !== undefined && f.ageTicks - f.lastFireAgeTicks <= 4,
            }
          : {}),
        ...((f.spec.kind === 'summon_ai' || f.spec.kind === 'turret' || f.spec.kind === 'moving_orb' && f.spec.behaviorMode !== 'g_series_tri_form') && f.spec.behaviorMode !== 'multi_skill_summon'
          ? { isAttacking: f.lastFireAgeTicks !== undefined && f.ageTicks - f.lastFireAgeTicks <= 7 } : {}),
        ...(f.spec.behaviorMode === 'multi_skill_summon' ? { isAttacking:
          f.spec.dedupeKey==='spitfire_black_roses'&&f.durationTicks===300
            ? f.lastFireAgeTicks!==undefined&&f.ageTicks-f.lastFireAgeTicks<2
            : f.attackCycleCdTicks<=2 } : {}),
        ...(shadowReplay ? { shadowReplay } : {}),
        shape:
          f.spec.shape === 'line'
            ? 'rect'
            : f.spec.shape === 'cone'
              ? 'ellipse'
              : 'circle',
        fieldShape: f.spec.shape,
        dedupeKey: f.spec.dedupeKey,
        vfxType: f.spec.vfxType,
        team: 'player',
        facing: f.facing,
        x: f.x,
        y: f.y,
        x2: f.x2,
        y2: f.y2,
        z: f.z,
        radiusPx: f.radiusPx,
        radius: f.radiusPx,
        bounds: {
          xMin: f.x - f.radiusPx,
          xMax: f.x + f.radiusPx,
          yMin: f.y - f.radiusPx * 0.65,
          yMax: f.y + f.radiusPx * 0.65,
          zMin: f.z,
          zMax: f.z + 120,
        },
        ageTicks: f.ageTicks,
        remainingTicks: f.remainingTicks,
        durationTicks: f.durationTicks,
        totalTicks: f.durationTicks,
        element: f.spec.element,
      };
    });
  }

  /** V36 read-only inspection of active fields (for WS-2 verification & tests). */
  public getActiveFieldsDebugV36(): ReadonlyArray<{
    id: number;
    sourceSkillId: string;
    dedupeKey: string;
    kind: UnifiedFieldKindV36;
    behaviorMode?: UnifiedFieldBehaviorMode;
    droneForm: DroneForm;
    remainingTicks: number;
    nextPulseTick: number;
    frenzyRemainingTicks: number;
    whipBuffTicks: number;
    attackCycleIndex: number;
    attackCycleCdTicks: number;
    countdownRemainingTicks: number;
    isShadowReplay: boolean;
    pulsesDelivered: number;
    areaScale: number;
    x: number;
    y: number;
  }> {
    return [...this.fields]
      .sort((a, b) => a.id - b.id)
      .map((f) => ({
        id: f.id,
        sourceSkillId: f.sourceSkillId,
        dedupeKey: f.spec.dedupeKey,
        kind: f.spec.kind,
        behaviorMode: f.spec.behaviorMode,
        droneForm: f.droneForm,
        remainingTicks: f.remainingTicks,
        nextPulseTick: f.nextPulseTick,
        frenzyRemainingTicks: f.frenzyRemainingTicks,
        whipBuffTicks: f.whipBuffTicks,
        attackCycleIndex: f.attackCycleIndex,
        attackCycleCdTicks: f.attackCycleCdTicks,
        countdownRemainingTicks: f.countdownRemainingTicks,
        isShadowReplay: f.isShadowReplay,
        pulsesDelivered: f.pulsesDelivered,
        areaScale: f.areaScale,
        x: f.x,
        y: f.y,
      }));
  }

  /** V36 read-only inspection of floating_array homing blades fired (total or per castId). */
  public getArrayHomingFiredCountV36(castId?: number): number {
    if (castId !== undefined) return this.arrayHomingFiredByCast.get(castId) ?? 0;
    return this.totalArrayHomingFired;
  }

  /** V36 read-only inspection of pending Six Paths shadow replay queue lengths. */
  public getPendingShadowReplayCountsV36(): { pendingSkills: number; pendingHits: number } {
    return {
      pendingSkills: this.pendingShadowReplaySkills.length,
      pendingHits: this.shadowReplayHitQueue.length,
    };
  }

  public getCastVisualSnapshot(): CastVisualSnapshot {
    const c = this.activeCast;
    if (!c) {
      return {
        active: false,
        castId: 0,
        skillId: null,
        slotKey: null,
        chargeRatio: 0,
        chargeTier: 0,
        chargeTierId: null,
        chargeVfxType: null,
        rekkaStageIndex: 0,
        rekkaStageTick: 0,
        rekkaTotalStages: 0,
        rekkaWindowTicks: 0,
        rekkaTurned: false,
        channelState: null,
        grabAnchor: null,
        grabbedTargetUid: null,
      };
    }

    const charge = c.spec.charge;
    const chargeRatio = charge && !c.chargeReleased ? clamp(c.chargeTicks / charge.maxTicks, 0, 1) : 0;
    const chargeTierId = charge ? charge.tiers[c.chargeTierIndex]?.tierId ?? null : null;

    let rekkaWindowTicks = 0;
    if (c.spec.rekka && c.rekkaCurrentStageSpec && c.rekkaStageIndex + 1 < c.spec.rekka.stages.length) {
      const [w0, w1] = c.rekkaCurrentStageSpec.inputWindow;
      if (c.rekkaStageTick >= w0 && c.rekkaStageTick <= w1) {
        rekkaWindowTicks = Math.max(0, w1 - c.rekkaStageTick + 1);
      }
    }

    const channelState: ChannelStateSnapshot | null = c.spec.channel
      ? {
          active: c.channelPhase !== 'idle',
          phase: c.channelPhase,
          elapsedTicks: Math.floor(c.channelTicks),
          pulses: c.channelPulses ?? 0,
          aimHigh:c.aimHigh,
          pulseAge: c.channelPulseAge,
          period: c.spec.channel.loopPeriodTicks,
          finisherFired: c.channelFinisherFired,
          minLoopTicks: c.spec.channel.minLoopTicks,
          maxLoopTicks: c.spec.channel.maxLoopTicks,
          tapLevel: c.channelTapCount,
          vfxType: c.spec.channel.vfxType,
        }
      : null;

    return {
      active: true,
      castId: c.castId,
      skillId: c.skill.id,
      slotKey: c.skill.slotKey,
      chargeRatio,
      chargeTier: c.chargeTierIndex,
      chargeTierId,
      chargeVfxType: charge?.chargeVfxType ?? null,
      rekkaStageIndex: c.rekkaStageIndex,
      rekkaStageTick: c.rekkaStageTick,
      ...(c.flower?.kind==='cherry'?{sheathe:{
        age:c.flower.sheathed===undefined?-1:c.rekkaStageTick-c.flower.sheathed,
        offset:c.flower.stay?-125:146,
      }}:{}),
      rekkaTotalStages: c.spec.rekka?.stages.length ?? 0,
      rekkaWindowTicks,
      rekkaTurned: c.rekkaTurnedThisStage,
      channelState,
      grabAnchor: c.grabAnchor ? { ...c.grabAnchor } : null,
      ...(c.grabPhase === 'holding' && c.spec.grabSeq
        ? { grabProgress: clamp(c.grabHoldTick / Math.max(1,c.spec.grabSeq.holdDurationTicks),0,1) } : {}),
      grabbedTargetUid: c.grabTargetUid,
      aimReticle: this.getChargeAimVisualSnapshot(),
    };
  }

  /** WS-5B §2.1: Pure read-only ChargeAim reticle visual snapshot (NEVER hashed/saved). */
  public getChargeAimVisualSnapshot(): ChargeAimVisualSnapshot | null {
    const c = this.activeCast;
    const charge = c?.spec.charge;
    const aim = charge?.aim;
    if (!c || !charge || !aim || aim.aimMode === 'none' || !c.aimActive || c.chargeReleased) {
      return null;
    }
    const chargeRatio = clamp(c.chargeTicks / Math.max(1, charge.maxTicks), 0, 1);
    const id = c.skill.id;
    const style: ChargeAimVisualSnapshot['style'] =
      id.includes('detonate') || id.includes('c4') || id.includes('spitfire') || id.includes('mechanic')
        ? 'detonate_beacon'
        : id.includes('el_') || id.includes('witch') || id.includes('asura') || id.includes('exorcist')
          ? 'arcane_circle'
          : 'tactical_crosshair';
    const rx = Math.max(24, aim.reticleRadiusPx * c.areaScale);
    return {
      active: true,
      aimMode: aim.aimMode,
      x: c.aimCursorX,
      y: c.aimCursorY,
      radiusX: rx,
      radiusY: Math.max(12, rx * 0.5),
      chargeRatio,
      chargeTier: c.chargeTierIndex,
      style,
      maxRangePx: aim.maxOffsetX,
      ...(c.lockedAimPoints.length > 0
        ? { lockedPoints: c.lockedAimPoints.map((pt) => ({ x: pt.x, y: pt.y })) }
        : {}),
    };
  }

  /** WS-5B §2.1: Pure read-only SecondaryTriggerVisual projection (NEVER hashed/saved). */
  public getPendingSecondaryTriggerVisuals(
    playerPos: Vec3,
    targets: readonly { readonly uid: number; readonly x: number; readonly y: number; readonly z: number }[] = [],
  ): readonly SecondaryTriggerVisual[] {
    if (this.pendingSecondaryTriggers.length === 0) return [];
    const targetByUid = new Map<number, { readonly x: number; readonly y: number; readonly z: number }>();
    for (const t of targets) targetByUid.set(t.uid, t);
    return this.pendingSecondaryTriggers.map((t) => {
      const id = t.sourceSkillId;
      const eff = t.spec.effect;
      const kind: SecondaryTriggerVisual['kind'] =
        t.spec.blood ? 'sword_charge' : eff === 'fire_volley'
          ? id === 'wm_awakening2_myriad_swords' ? 'volley' : 'salvo'
          : id.includes('heart_piercer') || id.includes('instant_flash') || id.includes('fissure')
            ? 'fissure'
            : id.includes('lotus') || id.includes('nen_master') || id.includes('bloom')
                ? 'bloom'
                : 'detonate';
      const boundTarget = t.boundTargetUid >= 0 ? targetByUid.get(t.boundTargetUid) : undefined;
      const boundField = t.boundEntityId > 0 ? this.fields.find((f) => f.id === t.boundEntityId) : undefined;
      const boundProj = t.boundEntityId > 0 ? this.projectiles.find((p) => p.id === t.boundEntityId) : undefined;
      const anchor: SecondaryTriggerVisual['anchor'] =
        boundTarget || t.spec.bindEntityKind === 'enemy_mark'
          ? 'enemy'
          : kind === 'volley' || kind === 'salvo' || kind === 'sword_charge'
            ? 'player'
            : 'ground';
      const x = boundTarget?.x ?? boundField?.x ?? boundProj?.x ?? (anchor === 'player' ? playerPos.x : t.armedX);
      const y = boundTarget?.y ?? boundField?.y ?? boundProj?.y ?? (anchor === 'player' ? playerPos.y : t.armedY);
      const z =
        boundTarget?.z ??
        boundField?.z ??
        boundProj?.z ??
        (anchor === 'player' ? playerPos.z : 0);
      const promptKey =
        t.spec.triggerKey === 'same_slot'
          ? t.sourceSlotKey
          : t.spec.triggerKey === 'skill_z'
            ? 'Z'
            : t.spec.triggerKey === 'attack'
              ? 'X'
              : t.spec.triggerKey === 'space'
                ? 'Space'
                : (t.spec.overrideSlotKey ?? t.sourceSlotKey);
      return {
        id: t.id,
        skillId: t.sourceSkillId,
        kind,
        anchor,
        ...(t.boundTargetUid >= 0 ? { targetUid: t.boundTargetUid } : {}),
        x,
        y,
        z,
        armedTick: t.armedTick,
        expireTick: t.expiresTick,
        ...(t.spec.blood ? {stacks:bloodTier(t.spec.blood.units),maxStacks:3} : t.spec.maxTriggers !== undefined
          ? { stacks: t.remainingTriggers, maxStacks: t.spec.maxTriggers }
          : {}),
        promptKey,
      };
    });
  }

  /** Helper exposing current active cast presence for engine coordination & tests. */
  public hasActiveEntities(): boolean {
    return (
      this.activeCast !== null ||
      this.projectiles.length > 0 ||
      this.pendingColumns.length > 0 ||
      this.pendingBarrageWaves.length > 0 ||
      this.fields.length > 0 ||
      this.pendingShadowReplaySkills.length > 0 ||
      this.shadowReplayHitQueue.length > 0
    );
  }

  /** V35: Read active recorded skill count across live Kunoichi Six Paths shadow recorders. */
  public getRecordedShadowSkillCount(): number {
    let best = 0;
    for (const f of this.fields) {
      if (f.spec.kind === 'shadow_recorder' && f.recordedSkills.length > best) {
        best = f.recordedSkills.length;
      }
    }
    return best;
  }

  /** V36 (WS-0 #14): Read-only ordered recorded skill IDs from the active Kunoichi Six Paths recorder. */
  public getRecordedShadowSkillIds(): string[] {
    const rec = this.fields.find((f) => f.spec.kind === 'shadow_recorder');
    return rec ? rec.recordedSkills.map((r) => r.skillId) : [];
  }

  /** V35: Return current charge ratio in [0, 1] for an active charge cast (preserved through release hits). */
  public getActiveChargeRatio(): number {
    const c = this.activeCast;
    if (!c?.spec.charge) return 0;
    return clamp(c.chargeTicks / Math.max(1, c.spec.charge.maxTicks), 0, 1);
  }

  /** V35: Return current charge tier damage multiplier when an active charge cast is running. */
  public getActiveChargeDamageMult(): number {
    const c = this.activeCast;
    if (!c?.spec.charge) return 1.0;
    return c.spec.charge.tiers[c.chargeTierIndex]?.damageMult ?? 1.0;
  }

  /** V35: Whether any active unified field projects into the legacy `runners`/`summonedRobots` compatibility view. */
  public hasProjectedUnifiedDevices(): boolean {
    for (const f of this.fields) {
      if (this.classifyProjectedFieldDevice(f) !== null) return true;
    }
    return false;
  }

  /** V35: Extend active Mechanic G-Series unified field duration (used by V27 `morphMechanicDrone`). */
  public extendMechanicDroneField(extraTicks: number, maxTicks = 600): boolean {
    const f = this.fields.find((e) => e.spec.dedupeKey === 'mechanic_g_series');
    if (!f) return false;
    f.remainingTicks = Math.min(maxTicks, f.remainingTicks + extraTicks);
    return true;
  }

  private classifyProjectedFieldDevice(
    f: ActiveFieldEntity,
    mechanicDroneForm: DroneForm = 1,
  ): { kind: FieldDevice['kind']; label: string; droneForm?: DroneForm } | null {
    const key = f.spec.dedupeKey;
    if (key === 'mechanic_rx78') return { kind: 'rx78_runner', label: caption("巡蜂 追击者") };
    if (key === 'mechanic_ez8') return { kind: 'ez8_bomb', label: caption("火种机 自爆者") };
    if (key === 'mechanic_g_series' || (key === 'te_g_core' && !this.legacyV36Playback)) {
      const form = f.spec.behaviorMode === 'g_series_tri_form' ? f.droneForm : mechanicDroneForm;
      return { kind: 'g_series_drone', label: DRONE_FORMS[form].name, droneForm: form };
    }
    if (
      key.startsWith('summoner_') ||
      key === 'exorcist_byakko' ||
      key === 'exorcist_genbu' ||
      key === 'exorcist_tiger' ||
      key === 'exorcist_tortoise'
    ) {
      const labels: Record<string, string> = {
        summoner_s: '铜盔',
        summoner_hoder: '铜盔',
        summoner_d: '赤绒',
        summoner_ador: '赤绒',
        summoner_f: '戍卫',
        summoner_sandor: '戍卫',
        summoner_h: '火焰赫瑞克',
        summoner_hulk: '火焰赫瑞克',
        summoner_q: '琉莎',
        summoner_louise: '琉莎',
        summoner_w: '曜灵王',
        summoner_echeverria: '曜灵王',
        summoner_kuruta: '砾角',
        summoner_r: '契约守卫',
        summoner_kasijas: '契约守卫',
        summoner_t: '逆月使者',
        summoner_lamos: '逆月使者',
        exorcist_byakko: '白虎',
        exorcist_genbu: '玄武',
        exorcist_tiger: '白虎',
        exorcist_tortoise: '玄武',
      };
      return { kind: 'familiar', label: labels[key] ?? labels[f.sourceSkillId] ?? '契约召唤兽' };
    }
    return null;
  }

  /**
   * V35/V36: Read-only compatibility projection of summon/robot/turret unified fields into `FieldDevice[]`
   * for UI hints (`BattleGuide`), legacy tests, and G-Series/familiar queries without double-ticking or double-drawing.
   */
  public projectUnifiedFieldDevices(mechanicDroneForm: DroneForm = 1): FieldDevice[] {
    const out: FieldDevice[] = [];
    for (const f of this.fields) {
      if (f.exploded) continue;
      const meta = this.classifyProjectedFieldDevice(f, mechanicDroneForm);
      if (!meta) continue;
      out.push({
        id: 100_000 + f.id,
        kind: meta.kind,
        label: meta.label,
        x: f.x,
        y: f.y,
        z: f.z,
        remainingTicks: f.remainingTicks,
        fireCooldownTicks: Math.max(0, f.nextPulseTick - f.ageTicks),
        damageValue: Math.max(1, Math.round((f.spec.perPulsePercent ?? 0) + (f.spec.perPulseFixed ?? 0))),
        areaScale: f.areaScale,
        summonedBy: f.sourceSkillId,
        ...(meta.droneForm !== undefined ? { droneForm: meta.droneForm } : {}),
        projectedFromUnifiedField: true,
      });
    }
    return out;
  }

  /** V35/V36: Whether any armed Mechanic unified field (`mechanic_rx78` / `mechanic_ez8` / `acceptsDetonate`) can be detonated. */
  public hasArmedUnifiedFields(): boolean {
    return this.fields.some(
      (f) =>
        !f.exploded &&
        (f.spec.dedupeKey === 'mechanic_rx78' ||
          f.spec.dedupeKey === 'mechanic_ez8' ||
          Boolean(f.spec.commandHooks?.acceptsDetonate)),
    );
  }

  /**
   * V35/V36: Detonate armed Mechanic unified fields (`mechanic_rx78` / `mechanic_ez8` / `acceptsDetonate`).
   * Under V36 supports `targetPoint` (`fly_to_cursor` glide before single blast), `dedupeKeys`, `radiusOverridePx`, `damageMultOverride`.
   * Preserves 100% legacy V35 behavior under `weaponRules < 36`.
   */
  public detonateUnifiedFields(
    adapter: SkillPrimitiveEngineAdapter,
    sourceSkillId = 'mechanic_d',
    sourceSlotKey = 'D',
    damageRate = 1.0,
    options?: {
      dedupeKeys?: readonly string[];
      targetPoint?: { x: number; y: number };
      radiusOverridePx?: number;
      damageMultOverride?: number;
      followupHit?: SkillHitEvent;
    },
  ): { detonatedCount: number; totalDamage: number; blasts: Array<{ x: number; y: number; damage: number }> } {
    const armedKeys = new Set(options?.dedupeKeys ?? ['mechanic_rx78', 'mechanic_ez8']);
    const remaining: ActiveFieldEntity[] = [];
    const orderedTargets = [...adapter.enemies].sort((a, b) => a.uid - b.uid);
    const blasts: Array<{ x: number; y: number; damage: number }> = [];
    let detonatedCount = 0;
    let totalDamage = 0;

    if (adapter.weaponRules >= 36) {
      for (const field of this.fields) {
        const matches =
          !field.exploded &&
          (armedKeys.has(field.spec.dedupeKey) ||
            (!options?.dedupeKeys && Boolean(field.spec.commandHooks?.acceptsDetonate)));
        if (!matches) {
          remaining.push(field);
          continue;
        }
        if (
          options?.targetPoint &&
          field.spec.commandHooks?.detonateMode === 'fly_to_cursor' &&
          Math.hypot(options.targetPoint.x - field.x, options.targetPoint.y - field.y) > 20
        ) {
          field.detonateTarget = {
            x: clamp(options.targetPoint.x, WALKABLE_X_MIN + 16, adapter.walkXMax - 16),
            y: clamp(options.targetPoint.y, WALKABLE_Y_MIN + 8, WALKABLE_Y_MAX - 8),
            damageRate,
            sourceSkillId,
            sourceSlotKey,
            radiusOverridePx: options.radiusOverridePx,
            damageMultOverride: options.damageMultOverride,
          };
          detonatedCount += 1;
          remaining.push(field);
          continue;
        }
        detonatedCount += 1;
        const res = this.settleSingleBlastFieldV36(
          adapter,
          field,
          orderedTargets,
          sourceSkillId,
          sourceSlotKey,
          damageRate,
          options?.radiusOverridePx,
          options?.damageMultOverride,
          options?.followupHit,
        );
        totalDamage += res.damage;
        blasts.push({ x: field.x, y: field.y, damage: res.damage });
      }
      this.fields = remaining;
      return { detonatedCount, totalDamage, blasts };
    }

    // Exact V35 legacy detonation path (rules <= 35)
    for (const field of this.fields) {
      if (!armedKeys.has(field.spec.dedupeKey)) {
        remaining.push(field);
        continue;
      }
      detonatedCount += 1;
      let blastDamage = 0;
      const blastRadius = field.radiusPx;
      const blastBox: AABB3D = {
        xMin: field.x - blastRadius,
        xMax: field.x + blastRadius,
        yMin: field.y - blastRadius * 0.65,
        yMax: field.y + blastRadius * 0.65,
        zMin: 0,
        zMax: 150,
      };
      adapter.onActiveHitbox?.(blastBox);
      const blastHit: SkillHitEvent = {
        activeTicks: [0, 1],
        hitbox: {
          x: [-blastRadius, blastRadius],
          y: [-blastRadius * 0.65, blastRadius * 0.65],
          z: [0, 150],
        },
        damageMode: field.spec.damageMode ?? 'magical_percent',
        percentValue: Math.round((field.spec.perPulsePercent ?? 450) * 1.45 * damageRate),
        fixedValue: Math.round((field.spec.perPulseFixed ?? 0) * 1.45 * damageRate),
        basePoiseDamage: Math.max(8, Math.round((field.spec.perPulsePoise ?? 8) * 1.3)),
        hitstopMult: 0.9,
        hitstunTicks: 22,
        launch: { x: 115, y: 0, z: 185 },
        statusInflict: { type: 'burn', chance: 0.4, basePower: 180 },
        vfxType: 'robot_deploy_blast',
      };

      for (const foe of orderedTargets) {
        if (!isTargetAttackable(foe)) continue;
        const dist = Math.hypot(foe.x - field.x, (foe.y - field.y) * 1.55);
        if (dist > blastRadius) continue;
        const contact = { x: foe.x, y: foe.y, z: foe.z + 32 };
        const res = adapter.resolvePrimitiveHit({
          castId: field.castId,
          castTick: adapter.tick,
          sourceSkillId,
          sourceSlotKey,
          targetUid: foe.uid,
          hit: blastHit,
          worldBox: blastBox,
          contact,
          facing: field.facing,
          element: 'fire',
          damageScaleOverride: 1.0,
          poiseMult: 1.0,
          isPrimaryDirect: true,
          isGrabCannon: false,
          isProjectile: false,
          isFieldPulse: true,
          isShadowReplay: false,
        });
        if (res.landed) {
          blastDamage += res.mainDamage;
          totalDamage += res.mainDamage;
        }
      }

      blasts.push({ x: field.x, y: field.y, damage: blastDamage });
      adapter.emitEvent({
        type: 'field_pulse',
        tick: adapter.tick,
        castId: field.castId,
        skillId: sourceSkillId,
        slotKey: sourceSlotKey,
        entityId: field.id,
        x: field.x,
        y: field.y,
        z: field.z,
        facing: field.facing,
        radiusPx: blastRadius,
        vfxType: 'robot_deploy_blast',
      });
    }

    this.fields = remaining;
    return { detonatedCount, totalDamage, blasts };
  }
}
