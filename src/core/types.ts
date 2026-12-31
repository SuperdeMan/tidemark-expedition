export type ElementType = 'fire' | 'ice' | 'light' | 'dark';
export const ELEMENT_NAMES_CN: Record<ElementType,string> = {fire:'火',ice:'冰',light:'光',dark:'暗'};

export type RaceTag =
  | 'humanoid'
  | 'beast'
  | 'undead'
  | 'demon'
  | 'spirit'
  | 'dragon'
  | 'machine'
  | 'insect'
  | 'structure';

export type StatusType =
  | 'bleeding'
  | 'poison'
  | 'burn'
  | 'electrocution'
  | 'freeze'
  | 'stun'
  | 'petrify'
  | 'sleep'
  | 'immobilize'
  | 'blind'
  | 'slow'
  | 'curse'
  | 'confusion';

export const CURRENT_WEAPON_RULES = 36;
export const MAX_SUPPORTED_WEAPON_RULES = 36;
export type WeaponRules = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36;

export type WeaponSubType =
  | 'short_sword'
  | 'katana'
  | 'bludgeon'
  | 'zanbato'
  | 'lightsabre'
  | 'boxing_glove'
  | 'knuckle'
  | 'claw'
  | 'gauntlet'
  | 'tonfa'
  | 'revolver'
  | 'hand_cannon'
  | 'auto_gun'
  | 'musket'
  | 'bowgun'
  | 'staff'
  | 'rod'
  | 'spear'
  | 'pole'
  | 'broomstick'
  | 'totem'
  | 'cross'
  | 'rosary'
  | 'battle_axe'
  | 'scythe'
  | 'dagger'
  | 'twin_blade'
  | 'chakra_weapon'
  | 'long_lance'
  | 'halberd'
  | keyof typeof import('./relics').extraTypes;

export type ArmorMaterial = 'cloth' | 'leather' | 'light' | 'heavy' | 'plate';

export type ClassId = BaseClassId | import('./voyages').VoyageId;
export type BaseClassId =
  | 'weapon_master'
  | 'berserker'
  | 'asura'
  | 'soul_bender'
  | 'striker'
  | 'nen_master'
  | 'brawler'
  | 'grappler'
  | 'ranger'
  | 'launcher'
  | 'mechanic'
  | 'spitfire'
  | 'elementalist'
  | 'summoner'
  | 'battle_mage'
  | 'witch'
  | 'monk'
  | 'crusader'
  | 'exorcist'
  | 'avenger'
  | 'sword_master'
  | 'vagabond'
  | 'demon_slayer'
  | 'rogue'
  | 'kunoichi'
  | 'dark_knight'
  | 'vanguard'
  | 'elven_knight';

import type {
  AirCastSpec,
  SecondaryTriggerSpec,
  SkillFormSpec,
  SkillFormSpecV36,
} from './skillPrimitives';

export type Facing = 1 | -1;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB3D {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  zMin: number;
  zMax: number;
}

export interface RelativeHitbox {
  x: [number, number];
  y: [number, number];
  z: [number, number];
}

export type RelativeDirection = 'Forward' | 'Back' | 'Up' | 'Down';
export type CommandButton = 'X' | 'Z' | 'C' | 'Space';
export type CommandToken = RelativeDirection | CommandButton;

export type ActionState =
  | 'idle'
  | 'walk'
  | 'dash'
  | 'jump'
  | 'skill'
  | 'guard'
  | 'hitstun'
  | 'airborne'
  | 'downed'
  | 'quick_rebound'
  | 'groggy'
  | 'grabbed';

export interface WhiteDamageEntry {
  valuePct: number;
  element: ElementType | 'inherit';
  label: string;
}

export interface WeaponModifiers {
  bonusWhiteDamage?: WhiteDamageEntry[];
  fireDamageBonus?: number;
  iceDamageBonus?: number;
  lightDamageBonus?: number;
  darkDamageBonus?: number;
  bleedProcChance?: number;
  meteorProcChance?: number;
  stunProcChance?: number;
  freezeProcChance?: number;
  electrocuteProcChance?: number;
  skillAttackMultipliers?: number[];
  finalDamagePct?: number;
  dynamicPrimaryYellowPerEmptySlotPct?: number;
  dynamicPrimaryYellowMaxPct?: number;
}

export interface WeaponDefinition {
  id: string;
  canonicalItemId: number | null;
  canonicalMappingMode?: 'exact' | 'archetype_prototype' | 'type_reference' | 'rarity_variant' | 'original';
  name: string;
  weaponTypeCode: string;
  weaponSubType: WeaponSubType;
  weaponSubTypeCn: string;
  rarity: 'common' | 'uncommon' | 'rare' | 'unique' | 'legendary' | 'epic';
  levelReq: number;
  baseStats: {
    physAtk: number;
    magAtk: number;
    indepAtk: number;
    str: number;
    int: number;
    physCritPct: number;
    magCritPct: number;
  };
  speedTierCn: string;
  attackSpeedPct: number;
  castSpeedPct: number;
  physCdPct: number;
  physMpPct: number;
  magCdPct: number;
  magMpPct: number;
  baseHitstopTicks: number;
  hitstunBonusPct: number;
  poiseFactor: number;
  yRangeBonusPct: number;
  innateElement: ElementType | null;
  requiresLightsabreMastery: boolean;
  modifiers: WeaponModifiers;
  visual: {
    style: string;
    bladeColor: string;
    hiltColor: string;
    trailColor: string;
    lengthPx: number;
  };
  summary: string;
}

export interface AccessoryDefinition {
  id: string;
  name: string;
  slot: string;
  rarity: string;
  counterBaseAtkBonusPct?: number;
  basicTrainingMultiplier?: number;
  cooldownReductionPct?: number;
  primaryYellowPct?: number;
  extraYellowPct?: number;
  elementalWhitePct?: number;
  summary: string;
}

export interface SkillStatusInflict {
  type: StatusType;
  chance: number;
  basePower: number;
  /** Optional explicit status duration override in 60Hz ticks (e.g. Heart Piercer 18t / Instant Flash 22t immobilize). */
  durationTicks?: number;
}

export interface SkillHitEvent {
  /** Narrow-phase ground ellipse inside the broad-phase hitbox. */
  sweep?: boolean;
  activeTicks: [number, number];
  hitbox: RelativeHitbox;
  damageMode: 'physical_percent' | 'magical_percent' | 'physical_fixed' | 'magical_fixed';
  percentValue: number;
  fixedValue: number;
  basePoiseDamage: number;
  hitstopMult: number;
  hitstunTicks: number;
  launch: Vec3;
  statusInflict: SkillStatusInflict | null;
  vfxType: string;
  /** V34 (WS-B): explicit OTG eligibility override (true = can hit downed, false = cannot). */
  canHitDowned?: boolean;
  /** V34 (WS-B): high standing basic attack marker (effective zMin >= 26, excluded from OTG). */
  isHighBasic?: boolean;
  /** V34 (WS-B): optional downed-target vertical bounce override (e.g. Gunner slide 150 vs standing 260). */
  downedLaunchZ?: number;
}

export interface SkillBuffEffect {
  id: string;
  name: string;
  durationSec: number;
  strBonus?: number;
  intBonus?: number;
  attackSpeedPct?: number;
  moveSpeedPct?: number;
  skillAttackPct?: number;
  physCritPct?: number;
  magCritPct?: number;
  /** V36 (WS-5A §3.2): Optional crit damage bonus % (e.g. balanced cadence G buff +12%). */
  critDmgPct?: number;
  /** V36 (WS-5A §3.2): Optional incoming damage reduction % (e.g. tactical cadence G buff 12%). */
  damageReductionPct?: number;
  bleedingTargetBonusPct?: number;
  statusTargetBonusPct?: Partial<Record<StatusType, number>>;
}

export interface SkillTalismanOverride {
  id: string;
  name: string;
  rangeMult: number;
  extraEchoRatio: number;
  echoDelayTicks: number;
}

export interface SkillAirCastMeta {
  mode: 'ground_only' | 'air_only' | 'both';
  minZ?: number;
  maxPerJump?: number;
  hoverGravityMult?: number;
  maxHoverTicks?: number;
  recoilVz?: number;
  recoilVx?: number;
  landingCancel?: boolean;
  requiresBuff?: string;
  landingBehavior?: 'cancel' | 'continue_on_ground';
}

export interface SkillSecondaryTriggerMeta {
  windowTicks: number;
  altTriggerKey?: string;
  damageMult?: number;
  vfxType?: string;
  label?: string;
}

export interface SkillDefinition {
  formId?: string;
  id: string;
  canonicalRefId: string;
  referenceUse?: 'passive_basis' | 'original';
  name: string;
  slotKey: string;
  unlockLevel: number;
  spCost: number;
  cubeCost: number;
  mpCostBase: number;
  cooldownSec: number;
  command: CommandToken[];
  scalingMode: 'attack_speed' | 'cast_speed' | 'fixed';
  isBasicTraining: boolean;
  cancelFromBasicWindowTicks: [number, number] | null;
  allowsBasicCancelOutTicks: [number, number] | null;
  isGrab: boolean;
  warpGrabRangePx?: number;
  hpCostPct?: number;
  weaponStyleNote?: string;
  /** Runtime-only property on the compiled rush. */
  /** Six crossings with four independently timed blades per pass. */
  swordArray?: boolean;
  stagedSequence?: boolean;
  /** Normal volleys before the Avenger can spend gauge on up to two echoes. */
  roarPulses?: 3 | 5;
  /** Zero while drawing the sword, 1-3 while smashing it. */
  bloodSword?: 0 | import('./bloodSword').BladeTier;
  bloodSlam?: import('./bloodSword').BloodSlam;
  stopRushOnRepeat?: boolean;
  pullOnRepeat?: boolean;
  /** V34 (WS-B): explicit aerial skill flag (allows Hitbox Studio zMin >= -160 and airborne physics). */
  isAerial?: boolean;
  /** V34 (WS-B): backstep cutter derived action flag. */
  isBackstepAttack?: boolean;
  /** V34 (WS-B): Lv.1 dash attack / gunner slide derived action flag. */
  isDashAttack?: boolean;
  /** V34 (WS-B): airborne Z derived action flag. */
  isAirZ?: boolean;
  /** V36 (WS-1): minimum effective weapon rules version; omitted defaults to 1 (core14). */
  minWeaponRules?: number;
  /** V36 (WS-1): skill origin classification; omitted defaults to 'core14'. */
  skillOrigin?: 'core14' | 'v36_active' | 'steal' | 'universal' | 'passive';
  /** V36 (WS-1): default hotbar placement hint for initial layout construction. */
  defaultHotbarPage?: 0 | 1 | 'manual_only';
  /** V36 (WS-1): recommended physical slot key for initial layout construction. */
  defaultHotbarSlot?: 'A' | 'S' | 'D' | 'F' | 'G' | 'H' | 'Q' | 'W' | 'E' | 'R' | 'T' | 'Y';
  /** V36 (WS-1): whether this skill can be placed on a hotbar slot (false for passives, X, Z). */
  assignableToHotbar?: boolean;
  /** V36 (WS-1/WS-5A): parent behavior template ID while keeping stable persistent skill IDs. */
  behaviorTemplateId?: string;
  /** V36 (WS-5A): optional display name override separate from persistent ID. */
  displayName?: string;
  /** V36 (WS-5A): optional compatible lookup aliases for derived sister classes. */
  skillAliases?: readonly string[];
  /** V36 (WS-5A): optional parent BaseClassId whose profession handler owns this skill's behavior. */
  originJobId?: BaseClassId;
  /** V36 (WS-1 P1-1 / WS-2): declarative aerial cast eligibility rules. */
  airCast?: AirCastSpec | SkillAirCastMeta;
  /** V36 (WS-1 P0-1 / WS-2): optional secondary trigger follow-up window matched by skillId. */
  secondaryTrigger?: SecondaryTriggerSpec | SkillSecondaryTriggerMeta;
  buffEffect: SkillBuffEffect | null;
  talismanOverride?: SkillTalismanOverride;
  timeline: {
    totalTicks: number;
    superArmorTicks: [number, number] | null;
    invulnTicks: [number, number] | null;
    dashVelocityX: number;
    hits: SkillHitEvent[];
  };
  /** Optional declarative V34/V36 skill form primitive specification (type-only link; never breaks <=V33). */
  formSpec?: SkillFormSpec | SkillFormSpecV36;
  /** Cast-local only. Detached hits keep the original stone's echo policy. */
  absorbsTalismanEcho?: boolean;
}

export interface ClassSkillPack {
  classId: ClassId;
  classNameCn: string;
  /** V36 (WS-5A): optional parent BaseClassId for T3 Voyage profession handler inheritance. */
  originJobId?: BaseClassId;
  awakeningTitles: string[];
  armorMastery: 'cloth' | 'leather' | 'light' | 'heavy' | 'plate';
  canUseLightsabre: boolean;
  baseStats: {
    maxHp: number;
    maxMp: number;
    str: number;
    int: number;
    physAtkBase: number;
    magAtkBase: number;
    indepAtkBase: number;
    physCritPct: number;
    magCritPct: number;
    elemStats: Record<ElementType, number>;
    weaponMasteryBonusPct: number;
  };
  skills: SkillDefinition[];
}

export interface TargetDefinition {
  id: string;
  name: string;
  shortName: string;
  tier: 'normal' | 'apc' | 'boss';
  level: number;
  race: RaceTag;
  hpBars: number;
  maxHp: number;
  defense: number;
  hitRecovery: number;
  weight: number;
  anchored: boolean;
  hasProtectionSystem: boolean;
  toughnessMax: number;
  groggyDurationSec: number;
  groggyRefillLockSec: number;
  berserkThreshold: number;
  elemResist: Record<ElementType, number>;
  statusResist: number;
  statusResistByType?: Partial<Record<StatusType, number>>;
  hurtboxHalfW: number;
  hurtboxHalfY: number;
  hurtboxHeight: number;
  moveSpeedX: number;
  moveSpeedY: number;
  aiArchetype: 'goblin_flanker' | 'mirror_slayer_apc' | 'ferman_boss';
  summary: string;
}

export interface ActiveStatusInstance {
  type: StatusType;
  displayName: string;
  translatedFrom?: StatusType;
  remainingTicks: number;
  tickTimer: number;
  stacks: number;
  damagePerTick: number;
  remainingTriggers: number; // for electrocution
  sourceElem: ElementType | null;
  /** Optional v26 attribution metadata for HUD & status death recap. */
  sourceLabel?: string;
  inflictedTick?: number;
  lastPulseTick?: number;
  /** Optional v34 pure-logic freeze/petrify pose-lock & break counters (zero render coupling). */
  frozenAtTick?: number;
  frozenFacing?: Facing;
  frozenSourceState?: ActionState;
  freezeHitCount?: number;
  freezeBreakThreshold?: number;
}

export interface ActiveBuffInstance {
  silverRounds?: number;
  id: string;
  name: string;
  remainingTicks: number;
  strBonus: number;
  intBonus?: number;
  attackSpeedPct: number;
  moveSpeedPct: number;
  skillAttackPct: number;
  physCritPct: number;
  magCritPct?: number;
  critDmgPct?: number;
  damageReductionPct?: number;
  bleedingTargetBonusPct: number;
  statusTargetBonusPct?: Partial<Record<StatusType, number>>;
}

export interface DamageBreakdown {
  baseDamage: number;
  mStat: number;
  mSkill: number;
  mElem: number;
  mDef: number;
  mYellow: number;
  mCrit: number;
  mCounter: number;
  mBack: number;
  mGroggy: number;
  mFinalAtk: number;
  selectedElement: ElementType | null;
  effectiveElemStat: number;
  isCrit: boolean;
  isCounter: boolean;
  isBackAttack: boolean;
  isGroggy: boolean;
  halgiBonusApplied: boolean;
  mainDamage: number;
  whiteHits: Array<{ damage: number; label: string; element: ElementType | null }>;
  totalDamage: number;
}

export type DamageNumberSource = 'main' | 'bonus' | 'status' | 'other';

export interface FloatingDamageNumber {
  id: number;
  x: number;
  y: number;
  z: number;
  value: number;
  kind: 'yellow' | 'white' | 'crit' | 'status' | 'heal' | 'poise_break';
  label?: string;
  createdTick: number;
  isCounter?: boolean;
  isBack?: boolean;
  /** Optional pure display metadata — never enters save, replay, or combat hash. */
  source?: DamageNumberSource;
  groupId?: number;
  targetUid?: number;
  partIndex?: number;
  statusType?: StatusType;
}

export interface ActiveTelegraph {
  id: number;
  x: number;
  y: number;
  halfW: number;
  halfY: number;
  shape: 'rect' | 'ring';
  style: 'solid_danger' | 'dashed_feint';
  icon: 'fist' | 'shockwave' | 'slash' | 'spear' | 'lightning' | 'frost';
  lightningPhase?: 'tracking' | 'locked';
  progress: number; // 0..1
  label: string;
  facing?: Facing;
  zMax?: number;
}

export interface RawInputState {
  weaponRelease?: boolean;
  /** V36 (WS-1 / bit 21): A/B dual-page hotbar toggle rising edge signal (strictly ignored when weaponRules <= 35). */
  hotbarPageToggle?: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;      // X
  skillZ: boolean;      // Z
  jump: boolean;        // C
  space: boolean;       // Space
  quickSlots: Record<string, boolean>; // A, S, D, F, G, H, Q, W, E, R
  gamepadRB: boolean;   // Modifier layer 1
  gamepadLT: boolean;   // Modifier layer 2
  pausePressed: boolean;
}

export interface InputHistoryEntry {
  tick: number;
  slot?: string;
  label: string;
  isCommandSkill?: boolean;
}

export interface FrameTimelineSnapshot {
  tick: number;
  actionName: string;
  state: ActionState;
  currentTick: number;
  totalTicks: number;
  activeRanges: Array<[number, number]>;
  cancelWindow: [number, number] | null;
  superArmorRange: [number, number] | null;
  invulnRange: [number, number] | null;
  hitstopTicks: number;
  inCancelWindow: boolean;
  hasHitCurrentAction: boolean;
  lastCommandBonusText: string | null;
}

/** Read-only protection & quick-rebound meter snapshot for WS-E HUD/renderers (never hashed/saved). */
export interface ProtectionVisualSnapshot {
  readonly airbornePct: number;
  readonly standingPct: number;
  readonly downedPct: number;
  readonly airborneTriggered?: boolean;
  readonly standingTriggered?: boolean;
  readonly downedTriggered?: boolean;
  readonly quickReboundCdTicks?: number;
  readonly quickReboundMaxCdTicks?: number;
  readonly quickReboundInvulnRemainingTicks?: number;
  readonly quickReboundInvulnMaxTicks?: number;
}

/** Read-only basic action / guard / slide state snapshot for WS-E pose resolvers (never hashed/saved). */
export interface BasicActionRenderState {
  readonly actionId: string | null;
  readonly rawTick: number;
  readonly totalTicks: number;
  readonly hasHit: boolean;
  readonly basicComboStep: number;
  readonly startZ: number;
  readonly isBackstep: boolean;
  readonly isGunnerSlide: boolean;
  readonly guardActive: boolean;
  readonly guardTicks: number;
  readonly parryActive: boolean;
  readonly parryAgeTicks: number;
  readonly downedBounceAgeTicks: number;
  readonly hurtboxHeight: number;
}

/** Read-only per-status buildup entry for anchored Boss status accumulation HUD (V35, never hashed). */
export interface EnemyStatusBuildupEntry {
  readonly status: StatusType;
  readonly value: number;
  readonly threshold: number;
}

/** Read-only V35 class mechanic, Leap, and World Toy snapshot for HUD/renderers (never hashed/saved). */
export interface V35ClassMechanicSnapshot {
  readonly leapRemainingTicks: number;
  readonly leapCooldownTicks: number;
  readonly monkStance: 'none' | 'ducking' | 'swaying';
  readonly monkStanceTicks: number;
  readonly swordMasterElement?: 'ice' | 'fire' | 'light' | 'dark';
  readonly swordMasterCancelCharges?: number;
  readonly swordMasterCancelMax?: number;
  readonly elvenChainStep?: number;
  readonly elvenChainWindowTicks?: number;
  readonly elvenChainCursor?: number;
  readonly elvenChainSweetMin?: number;
  readonly elvenChainSweetMax?: number;
  readonly elvenDualSweetZones?: readonly (readonly [number, number])[];
  readonly darkKnightStage?: number;
  readonly darkKnightStageMult?: number;
  readonly darkKnightWindowTicks?: number;
  readonly rogueComboStars?: number;
  readonly rogueHitEndReady?: boolean;
  readonly vanguardImpactCharges?: number;
  readonly vanguardImpactMax?: number;
  readonly vagabondQiStacks?: number;
  readonly kunoichiSealChargeRatio?: number;
  readonly kunoichiRecordedCount?: number;
  readonly worldToyCount?: number;
  readonly worldToyCooldownTicks?: number;
  readonly cleanseImmunityTicks?: number;
  /** V36 (WS-5A): Read-only Voyage charge & soul-mechanic HUD projection (all 43 Voyages; never hashed). */
  readonly voyageMeter?: {
    readonly jobId: string;
    readonly resource: string;
    readonly label: string;
    readonly value: number;
    readonly capacity: number;
    readonly isFull: boolean;
    readonly tacticLabel: string;
    readonly tacticBenefit: string;
    readonly feedback?: string;
    readonly soulMetricLabel?: string;
    readonly soulMetricValue?: number;
    readonly soulMetricMax?: number;
  };
}

export interface DojoDpsMetrics {
  active: boolean;
  durationSec: number;
  elapsedTicks: number;
  totalDamage: number;
  dps: number;
  hitCount: number;
  critCount: number;
  counterCount: number;
  backAttackCount: number;
  groggyBreaks: number;
  commandCasts: number;
  maxCombo: number;
  lastBreakdown: DamageBreakdown | null;
}

export interface CombatEvent {
  secondary?: boolean;
  tick: number;
  type:
    | 'hit'
    | 'whiff'
    | 'counter'
    | 'groggy_break'
    | 'enemy_landed'
    | 'enemy_defeated'
    | 'thunder_locked'
    | 'thunder_strike'
    | 'thunder_interrupted'
    | 'frost_strike'
    | 'frost_interrupted'
    | 'berserk_push'
    | 'status_proc'
    | 'shatter_reaction'
    | 'boss_cue'
    | 'grab_cannon'
    | 'quick_rebound'
    | 'skill_cast'
    | 'awakening_beat'
    | 'meteor_proc'
    | 'meteor_impact'
    | 'terranite_rush'
    | 'weapon_discharge'
    | 'casting_release'
    | 'relic_echo'
    | 'runner_deployed'
    | 'runner_burst'
    | 'glacier_fracture'
    | 'violet_rift'
    | 'daychord_pulse'
    | 'tide_mark'
    | 'tide_return'
    | 'equipment_proc'
    | 'player_damaged'
    | 'charge_tier_up'
    | 'rekka_stage'
    | 'grab_confirm'
    | 'status_struggle_pulse'
    | 'guard_block'
    | 'parry_success'
    | 'passive_proc'
    | 'secondary_trigger_armed'
    | 'secondary_trigger_fired'
    | 'secondary_trigger_expired'
    | 'cancel_chain_flash';
  skillId?: string;
  castId?: number;
  castTick?: number;
  relicId?: string;
  vfxType?: string;
  hitIndex?: number;
  targetUid?: number;
  playerHit?: boolean;
  castOrigin?: Vec3;
  facing?: Facing;
  attackBounds?: AABB3D;
  areaScale?: number;
  radiusPx?: number;
  finalBeat?: boolean;
  awakeningTier?: 0 | 1 | 2 | 3;
  defeat?: import('./enemyFeedback').DefeatedEnemy;
  contact?: Vec3;
  weaponSubType?: WeaponSubType;
  value?: number;
  text?: string;
  x?: number;
  y?: number;
  z?: number;
  isShadowReplay?: boolean;
}

// ============================================================================
// V36 WS-5B Read-Only Visual Projections (NEVER enter computeStateHash or saves)
// ============================================================================

export type { ActiveTransformVisualSnapshot } from './transformBar';

export interface SecondaryTriggerVisual {
  readonly id: number;
  readonly skillId: string;
  readonly kind: 'detonate' | 'volley' | 'salvo' | 'fissure' | 'sword_charge' | 'bloom';
  readonly anchor: 'player' | 'enemy' | 'ground';
  readonly targetUid?: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly armedTick: number;
  readonly expireTick: number;
  readonly stacks?: number;
  readonly maxStacks?: number;
  readonly promptKey: string;
}

export interface ChargeAimVisualSnapshot {
  readonly active: boolean;
  readonly aimMode?: 'x_cursor' | 'xy_reticle';
  readonly x: number;
  readonly y: number;
  readonly radiusX: number;
  readonly radiusY: number;
  readonly chargeRatio: number;
  readonly chargeTier: number;
  readonly style: 'tactical_crosshair' | 'arcane_circle' | 'detonate_beacon';
  readonly maxRangePx: number;
  readonly lockedPoints?: readonly { readonly x: number; readonly y: number }[];
}

export interface AirCastVisualSnapshot {
  readonly active: boolean;
  readonly skillId: string;
  readonly poseKind: 'broom_glide' | 'air_grab_spin' | 'aerial_palm' | 'aerial_barrage' | 'air_dash';
  readonly tiltRad: number;
  readonly remainingAirCasts: number;
  readonly maxAirCasts: number;
}
