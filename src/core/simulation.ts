import { skillName, caption } from './displayNames';
import { statusSourceWord } from './legacyNamingRules';
import { placeStolenBremen, resolveStandaloneStealSkillsV36, stolenFieldV36 } from './albertSteal';
import {moveDuringStrike, grantCrossSpeed} from './skillShapes';
import {drawTargetRate, overlapsSweep} from './swordSkills';
import { BLOOD_AWAKENING, BLOOD_IMPACT, beginBloodSlam } from './bloodSword';
import { spendSkillLifeV36, sinAspect, sinAura, SIN_AURA_ID, loadSilverRounds, SILVER_BULLET_BUFF, withSilverRound } from './v36Combat';
import {
  ActionInputBuffer,
  HitstopInput,
  canForceBackstepCancelV34,
  cancelOpen,
  cancelWindow,
} from './combatTiming';
import {
  AIR_BASIC_HOVER_BUDGET_V34,
  AIR_BASIC_HOVER_STEP_V34,
  AIR_BASIC_HOVER_VZ_V34,
  AIR_LAND_RECOVERY_TICKS_V34,
  AIR_Z_COOLDOWN_TICKS_V34,
  AIR_Z_MIN_HEIGHT_V34,
  BACKSTEP_COOLDOWN_TICKS_V34,
  BACKSTEP_CUT_MAX_TICK_V34,
  BACKSTEP_CUT_MIN_TICK_V34,
  BASIC_COMBO_RESET_TICKS_V34,
  BASIC_COMBO_STEPS_V34,
  DASH_GRACE_TICKS_V34,
  DASH_SLIDE_FRICTION_V34,
  DOWNED_PROTECT_HP_RATIO_V34,
  DOWNED_PROTECT_MAX_HITS_V34,
  DOWNED_PROTECT_WAKEUP_INVULN_V34,
  GUARD_BLOCK_DAMAGE_MULT_V34,
  GUARD_BLOCK_PUSH_PX_V34,
  GUARD_BLOCK_STUN_TICKS_V34,
  GUARD_MAX_TICKS_V34,
  GUARD_PARRY_DAMAGE_MULT_V34,
  GUARD_PARRY_HITSTOP_TICKS_V34,
  GUARD_PARRY_STAGGER_TICKS_V34,
  GUARD_PARRY_TOUGHNESS_CHIP_V34,
  GUARD_PARRY_WINDOW_TICKS_V34,
  GUARD_RELEASE_RECOVERY_TICKS_V34,
  LEAP_BUFF_TICKS_V35,
  LEAP_COOLDOWN_TICKS_V35,
  LEAP_JUMP_VZ_MULT_V35,
  MONK_DUCK_HEIGHT_V35,
  MONK_DUCKING_VX_V35,
  MONK_STANCE_DURATION_TICKS_V35,
  MONK_SWAY_EVADE_TICKS_V35,
  MONK_SWAYING_VX_V35,
  PLAYER_SLIDE_HEIGHT,
  PLAYER_STAND_HEIGHT,
  QUICK_REBOUND_BUFFER_OPEN_REMAINING_V34,
  QUICK_REBOUND_CD_PVE_V34,
  QUICK_REBOUND_RECOVERY_TICKS_V34,
  advanceBackstep,
  advanceBackstepV34,
  buildPlayerHurtbox,
  canHitDownedTargetV34,
  computeNormalMobGravityMultiplierV34,
  computeOtgBounceVzV34,
  launchBackstep,
  launchBackstepV34,
} from './physics';
import { voyages, withVoyages, VoyageCharge } from './voyages';
import { applyV34SkillDataCorrection, applyV36SkillDataCorrection, selectedSkills, toggleTechnique } from './skillOptions';
import {
  SOUL_BENDER_CIRCLE_SPECS,
  SkillPrimitiveRuntime,
  compileEffectiveCastSkill,
  getSharedAliasCooldownIds,
  getTransformationAwakeningBuff,
  lookupSkillFormSpec,
  resolveEffectiveAirCastSpec,
  resolveTransformedSlotSkill,
  type CastVisualSnapshot,
  type CompiledCastPlan,
  type EntityParamSnapshotV36,
  type FieldVisualSnapshot,
  type GrabAnchorSnapshot,
  type PrimitiveActorRef,
  type PrimitiveCombatEvent,
  type PrimitiveHitRequest,
  type PrimitiveTargetRef,
  type ProjectileVisualSnapshot,
  type SkillCastModifierHookV36,
  type SkillPrimitiveEngineAdapter,
} from './skillPrimitives';
import {
  V35ClassSystemsRuntime,
  type V35CrossSkillCancelResult,
  type V35RogueHitEndResult,
} from './v35ClassSystems';
import {
  CancelGraphRuntime,
  MONK_DUCK_SWAY_DERIVATIVE_IDS,
  V36_CANCEL_GRAPHS,
  VANGUARD_IMPACT_SMASH_SKILL_ID,
  createVanguardImpactSmashSkillV36,
  getRogueHitEndVariantV36,
  rewriteElvenChainRushSkillV36,
} from './cancelGraph';
import {
  ClassPassivesRuntime,
} from './classPassives';
import {
  TransformBarRuntime,
  type ActiveTransformVisualSnapshot,
  type HotbarSlotProjectionV36,
} from './transformBar';
import {
  buildUniversalActiveSkillsForBucketV36,
  computeUniversalLeapParamsV36,
  computeUniversalRuntimeBonusesV36,
} from './universalSkills';
import { isStudioTimeline } from './hitboxStudio';
import { CombatPhrase } from './combatPhrases';
import { DrillProgress } from './drillProgress';
import {CastControl} from './skillRhythm';
import {Discipline} from './discipline';
import {ClassEffects,classTechnique,guardFrame,resolveBrawlerStatusModifierV36,ruptureStep} from './classTechniques';
import {finishForm} from './awakeningFlow';
import { DRONE_FORMS } from './droneForms';
import {advanceDevices,placeDevice,deviceOnly,canDetonate,isFieldAction,type FieldDevice} from './fieldDevices';
import {isVoyage,magicSchool,magicSchoolForRules,resolveVoyagePackForRules,voyageIntellect} from './voyages';
import {resolveBehaviorJobIdV36} from './voyageDerivatives';
import {collectPipelineCastModifierHooksV36} from './skillModifierPipeline';
import {
  SPITFIRE_NEUTRAL_DEF_PEN_PCT,
  SPITFIRE_NEUTRAL_OVERLOAD_BONUS,
  SPITFIRE_OVERLOAD_SKILLS,
} from './professionActions/gunner';
import type {BranchCurriculumEntry} from './curriculum71';
import {
  BLIND_TARGET_RADIUS_MULT,
  BOSS_UNCONTROLLABLE_SHRED,
  BRAWLER_NET_DURATION_TICKS,
  BRAWLER_NET_VULN_RATIO,
  CLEANSE_IMMUNITY_DEFAULT_TICKS_V34,
  CURSE_STAT_MULTIPLIER,
  HARD_CC_STATUSES,
  PLAYER_CC_IMMUNITY_TICKS,
  SLOW_SPEED_MULTIPLIER,
  V26_SKILL_STATUS_ADDITIONS,
  appendEnemyStatusV34HashWords,
  applyCleanseImmunityV34,
  applyConfusionToMovementVectorV34,
  applyEnemyStatusV26,
  applyEnemyStatusV34,
  applyPlayerStatusStruggleV34,
  applyPlayerStunDirectionalRecovery,
  applySlowToScalableTicks,
  buildEnemyStatusBuildupSnapshotV35,
  collectHitStatusRequestsV34,
  collectShatterSplashVictims,
  consumeSleepOnDirectHit,
  derivePlayerStruggleHintV34,
  hasActiveStatus,
  isTargetFrozenOrPetrified,
  projectStatsWithCurseAndAura,
  pruneExpiredCcDiminishV34,
  readPreHitStatusSnapshot,
  resolveEnemyStatusResistV34,
  resolveFreezeShatterV34,
  rollBlindHitCheck,
  rollConfusedEnemyWhiffV34,
  snapshotActiveBurnV34,
  useWorldToyV35,
  type AppliedStatusOutcomeV34,
  type CcDiminishMapV34,
  type UseWorldToyResultV35,
} from './statusRules';
import {
  KUNOICHI_CHAKRA_CD_MULT,
  KUNOICHI_CHAKRA_WINDOW_TICKS,
  KUNOICHI_SEAL_SKILL_IDS,
  LAUNCHER_HEAVY_SKILL_IDS,
} from './equipmentEffects';
import { weaponIdentity } from './weaponIdentity';
import {
  getV27PresetChoice,
  resolveSkillBuildTransforms,
  type BuildTransformId,
} from './buildTransforms';
import {
  ProfessionActionController,
  type ProfessionEngineCallbacks,
  type ProfessionPendingStrike,
  type ProfessionTarget,
} from './professionActions';
import type { V27PresetChoice } from './progression';
import {
  APC_NATURAL_WAKEUP_INVULN_TICKS,
  APC_NATURAL_WAKEUP_TICKS,
  BERSERK_PUSH_DISTANCE_PX,
  BERSERK_PUSH_RADIUS_PX,
  BERSERK_PUSH_TELEGRAPH_TICKS,
  WARP_GRAB_STARTUP_MAX_TICK,
  computeBerserkPushDestination,
  computeBerserkerAwakening,
  computeBerserkerFrenzyHeal,
  computeGrabSnapPosition,
  isGrabCannonTarget,
  resolveAttackProfile,
  resolveDamageModifiersV26,
  revalidateWarpGrabTarget,
  selectWarpGrabCandidate,
  type GrabTargetInfo,
  type PendingBerserkPush,
  type WarpGrabLock,
} from './combatParity';
import {
  MAX_POISON_INSTANCES_V34,
  applyStatusEffect,
  calculateDamage,
  collectStatusTargetBonusRatiosV34,
  tickStatuses,
  triggerElectrocutionOnHit,
} from './damage';
import {
  applyCommandBindingsV36,
  reachableShortcutIds,
  resolveUniversalCommandsV36,
  normalizeLockedManualSkillId,
} from './commands';
import {
  CommandInputParser,
  FIXED_SHORTCUT_SCAN_ORDER,
  PRE_INPUT_BUFFER_TICKS,
  createEmptyRawInput,
  isPhysicalKeyEdge,
  type CastInputSourceKind,
  type CommandDiscount,
  type ParsedActionIntent,
  type ResolvedCastInputSource,
} from './input';
import {
  APC_FLOATING_PROTECT_HP_RATIO,
  APC_STANDING_PROTECT_HP_RATIO,
  BASE_DASH_SPEED_X,
  BASE_DASH_SPEED_Y,
  BASE_GRAVITY,
  BASE_JUMP_VZ,
  BASE_WALK_SPEED_X,
  BASE_WALK_SPEED_Y,
  FIXED_DT,
  FIXED_FPS,
  QUICK_REBOUND_MAX_INVULN_TICKS,
  QUICK_REBOUND_RECOVERY_TICKS,
  QUICK_REBOUND_TRIGGER_WINDOW_TICKS,
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
  aabbOverlap3D,
  buildHurtbox,
  clamp,
  computeAirLiftVzV34,
  computeEffectiveTicks,
  computeFloatingGravityMultiplier,
  computeHitstopTicks,
  hitContact,
  computeHitstunTicks,
  isBackAttackHit,
  stepHardCcAirborneGravityV34,
  transformSkillHitbox,
} from './physics';
import { SeededPRNG, TriStreamRNG, fnv1aHashRawU32 } from './rng';
import { EpicBladeContact, heldWeaponSkill, igniteMeteor, WeaponMeteors, withinMeteor } from './weaponCombat';
import { emitSidearmShots, HAND_DRILLS, isHandBeat, isSidearmShot, type HandDrill } from './handCombat';
import {eligibleOptions,readTraining,powerRate,cooldownRate,buffDuration,isSkillCastableBySpV36,type TrainingLoadout} from './skillTraining';
import {
  getVisibleSkillCatalog,
  type HotbarSlotKey,
  type SkillDefinitionV36,
} from './skillRoster';
import {
  fitsChronicle,
  getDarkKnightChainsForPreset,
  JOB_LABELS_CN,
  resolveEffectiveEmptyShortcuts,
  resolveEffectiveHotbarLayout,
  runeFactors,
  type ChronicleSetDef,
  type CpTalismanDef,
  type EffectiveEmptyShortcutResult,
  type HotbarLayoutV36,
  type PlayerCampaignProfile,
} from './progression';
import {loadM1CampaignData, type M1CampaignData} from './m1Data';
import {chroniclePower, chronicleRecovery, chronicleStrength, matchingTalisman, secondaryCooldown} from './skillEquipment';
import type {MentorLesson} from './mentor';
import {
  airBasicActionV34,
  airZActionV34,
  applyBasicSkillAdjustmentsV34,
  backstepAttackActionV34,
  basicActions,
  dashAttackActionV34,
  getAirZArchetype,
  groundAction,
  isAirAttack,
  isAirZSkill,
  isDerivedBasicSkill,
  isGunnerSlideJob,
  maxAirAttacksForJob,
  monkStanceBranchActionV35,
} from './basicActions';
import { normalizeLockedManualSkills } from './persistence';
import {
  CURRENT_WEAPON_RULES,
  type AirCastVisualSnapshot,
  type ChargeAimVisualSnapshot,
  type SecondaryTriggerVisual,
  type WeaponRules,
  type WeaponSubType,
} from './types';
import { AWAKENING_DRILLS, awakeningContactZ, skillContactShake, awakeningTier, emitAttackBeat, type AwakeningDrill } from './awakening';
import { drawKickTarget, inKickWindup, kickResistant, KICK_RELEASE, type KickDrawSample } from './gatherKick';
import {appendTempestHash,planTempest,tempestFoot,sweepTempestBox,TEMPEST_FINISH,type TempestRoute} from './tempest';
import {FIST_CHARGE,FIST_IMPACT,sweepGauntletBox} from './giantGauntlet';
import { attackTell, confirmedImpact, enemyAttackBox, type EnemyImpact } from './enemyFeedback';
import { advanceRunner, deployRunner, inRunnerBurst, runnerBaseDamage } from './clockworkRunner';
import {
  applyToughnessDamage,
  createBossStatusBuildupStateV34,
  createToughnessState,
  tickBossStatusBuildupV34,
  tickToughnessState,
  willToughnessBreakWithChip,
  type BossStatusBuildupStateV34,
  type ToughnessState,
} from './toughness';
import type {
  AABB3D,
  AccessoryDefinition,
  ActionState,
  ActiveBuffInstance,
  ActiveStatusInstance,
  ActiveTelegraph,
  BasicActionRenderState,
  ClassId,
  ClassSkillPack,
  CombatEvent,
  DamageBreakdown,
  DojoDpsMetrics,
  ElementType,
  Facing,
  FloatingDamageNumber,
  FrameTimelineSnapshot,
  ProtectionVisualSnapshot,
  RaceTag,
  RawInputState,
  SkillDefinition,
  SkillHitEvent,
  TargetDefinition,
  EnemyStatusBuildupEntry,
  V35ClassMechanicSnapshot,
  Vec3,
  WeaponDefinition,
  WhiteDamageEntry,
} from './types';

export interface PlayerRuntime {
  backstep?: Facing;
  tempestRoute?: TempestRoute;
  gauntletScale?: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: Facing;
  halfW: number;
  halfY: number;
  height: number;
  classId: ClassId;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  colorlessCubes: number;
  state: ActionState;
  hitstopTicks: number;
  hitstunTicks: number;
  downedTicks: number;
  quickReboundTicks: number;
  quickReboundRecoveryTicks: number;
  invulnTicks: number;
  activeSkill: SkillDefinition | null;
  skillTick: number;
  skillRawTotalTicks: number;
  skillEffectiveTotalTicks: number;
  firedHitIndices: Set<number>;
  hasHitCurrentAction: boolean;
  lastCommandDiscount: CommandDiscount | null;
  cooldowns: Record<string, number>;
  buffs: ActiveBuffInstance[];
  lastHitEnemyTick: number;
  comboCount: number;
  comboTimerTicks: number;
  activeHitboxes: AABB3D[];
  statuses?: ActiveStatusInstance[];
  // V34 (WS-B): basic actions, air/backstep, slide, 4-step combo, quick rebound CD, guard & parry
  backstepTicks?: number;
  backstepCutUsed?: boolean;
  backstepCdTicks?: number;
  landingRecoveryTicks?: number;
  landingRecoveryFromBackstep?: boolean;
  dashGraceTicks?: number;
  dashSlideVx?: number;
  airAttackCount?: number;
  airHoverUsed?: number;
  airZUsed?: boolean;
  airZStartZ?: number;
  airZStompCount?: number;
  airZLandingTriggered?: boolean;
  airZShotLiftedIndices?: Set<number>;
  basicComboStep?: number;
  basicComboResetTick?: number;
  quickReboundCdTicks?: number;
  guardTicks?: number;
  guardRecoveryTicks?: number;
  guardBlockStunTicks?: number;
  guardRequiresRelease?: boolean;
  lastParryTick?: number;
  parryCounterUntilTick?: number;
  downedBounceTick?: number;
  // V35 (Wave B1): Universal Leap & Monk independent Ducking/Swaying stance
  leapBuffTicks?: number;
  leapCooldownTicks?: number;
  monkStance?: 'none' | 'ducking' | 'swaying';
  monkStanceTicks?: number;
  pendingMonkStance?: 'ducking' | 'swaying';
}

export type EnemyAiState = 'idle' | 'approach_flank' | 'windup' | 'active_attack' | 'recover';

export interface EnemyRuntime {
  lastImpact?: EnemyImpact;
  kickDraw?: KickDrawSample;
  finisherFlight?: boolean;
  def: TargetDefinition;
  race: RaceTag;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: Facing;
  hp: number;
  maxHp: number;
  state: ActionState;
  hitstopTicks: number;
  hitstunTicks: number;
  downedTicks: number;
  quickReboundTicks: number;
  invulnTicks: number;
  toughness: ToughnessState;
  statuses: ActiveStatusInstance[];
  comboDamageTaken: number;
  standingComboDamage: number;
  airHitsAfterCap: number;
  floatingImmunityTicks: number;
  aiState: EnemyAiState;
  aiTick: number;
  aiCooldownTicks: number;
  aiMoveId: 'none' | 'low_sweep' | 'apc_draw_slash' | 'ferman_heavy_fist' | 'ferman_shockwave';
  aiHitAlreadyLanded: boolean;
  aiSlowedAttack?: boolean;
  aiWindupDuration?: number;
  aiRecoverDuration?: number;
  activeHitboxes: AABB3D[];
  lastHitstunByPlayerTick?: number;
  berserkTelegraphTicks?: number;
  forcedKnockdownActive?: boolean;
  terraniteBreakUntil?: number;
  riftBreakUntil?: number;
  brawlerNetVulnUntil?: number;
  airJuggleHits?: number;
  lastShatterTick?: number;
  // V34 (WS-B): OTG / downed protection / normal-mob air gravity counters
  otgHitCount?: number;
  otgBounceCount?: number;
  otgDamageTaken?: number;
  totalAirHits?: number;
  downedBounceTick?: number;
  // V34 (WS-D): per-type boss buildup, 4-stage CC DR, and confused attack whiff decision
  statusBuildup?: BossStatusBuildupStateV34;
  ccDiminish?: CcDiminishMapV34;
  aiConfusedWhiff?: boolean;
  // V34 (WS-C): live grab anchor while state === 'grabbed'
  grabAnchor?: GrabAnchorSnapshot | null;
}

interface PendingEchoHit {
  triggerTick: number;
  skill: SkillDefinition;
  hit: SkillHitEvent;
  originX: number;
  originY: number;
  originZ: number;
  facing: Facing;
  damageRatio: number;
  label: string;
}

export interface SimulationConfigData {
  weapons: WeaponDefinition[];
  accessories: AccessoryDefinition[];
  classPacks: Record<ClassId, ClassSkillPack>;
  /** V36 (WS-1 P1-2): Standalone read-only V36 extension skills per class (never mutates classPacks[id].skills). */
  readonly v36SkillExtensions?: Readonly<Partial<Record<ClassId, readonly SkillDefinitionV36[]>>>;
  targets: TargetDefinition[];
}

/** Side-effect-free preferred weapon subtypes for each playable class in Dojo. */
export function preferredWeaponSubTypesForClass(classId: ClassId): readonly WeaponSubType[] {
  const preferredSub = withVoyages<WeaponSubType[]>(
    {
      weapon_master: ['lightsabre', 'katana', 'short_sword', 'bludgeon', 'zanbato'],
      berserker: ['katana', 'zanbato', 'bludgeon', 'short_sword'],
      asura: ['short_sword', 'katana'],
      soul_bender: ['katana', 'short_sword'],
      striker: ['boxing_glove', 'gauntlet'],
      nen_master: ['knuckle'],
      brawler: ['claw'],
      grappler: ['gauntlet', 'boxing_glove'],
      ranger: ['revolver'],
      launcher: ['hand_cannon'],
      mechanic: ['auto_gun'],
      spitfire: ['bowgun', 'revolver'],
      elementalist: ['staff', 'rod'],
      summoner: ['rod', 'staff'],
      battle_mage: ['spear'],
      witch: ['broomstick'],
      monk: ['totem'],
      crusader: ['cross'],
      exorcist: ['battle_axe'],
      avenger: ['scythe'],
      sword_master: ['short_sword', 'katana', 'zanbato', 'bludgeon'],
      vagabond: ['lightsabre', 'katana', 'zanbato'],
      demon_slayer: ['zanbato', 'katana', 'bludgeon'],
      rogue: ['dagger', 'twin_blade'],
      kunoichi: ['chakra_weapon'],
      dark_knight: ['lightsabre', 'katana', 'short_sword', 'zanbato', 'bludgeon'],
      vanguard: ['halberd', 'long_lance'],
      elven_knight: ['zanbato', 'katana', 'short_sword'],
    },
    (_, id) => [voyages[id].weapon as WeaponSubType]
  );
  return preferredSub[classId];
}

/**
 * Pure side-effect-free weapon resolution matching `CombatSimulation.switchClass()`.
 * Shared by Dojo loadout preloading and live class switching so preloading never mutates state.
 */
export function resolveWeaponForClass(
  data: SimulationConfigData,
  classId: ClassId,
  currentWeapon?: WeaponDefinition | null
): WeaponDefinition {
  const allowed = preferredWeaponSubTypesForClass(classId);
  if (currentWeapon && allowed.includes(currentWeapon.weaponSubType)) {
    return currentWeapon;
  }
  return data.weapons.find((w) => w.weaponSubType === allowed[0]) ?? data.weapons[0];
}

/** Pure side-effect-free skill assembly query matching `CombatSimulation.switchClass()`. */
export function resolveClassSkillsForLoadout(
  data: SimulationConfigData,
  classId: ClassId,
  selectedTechniques: readonly string[] = [],
  weaponRules: WeaponRules = CURRENT_WEAPON_RULES
): SkillDefinition[] {
  const pack = resolveVoyagePackForRules(data.classPacks[classId], weaponRules);
  return selectedSkills(
    pack,
    selectedTechniques,
    weaponRules,
    undefined,
    weaponRules >= 36 ? data.v36SkillExtensions?.[classId] : undefined,
  );
}

/** Pure side-effect-free query for the next weapon ID of `cycleDrillWeapon()` (keyboard B). */
export function resolveNextDrillWeaponId(sim: CombatSimulation): string | null {
  const pair = Object.values(HAND_DRILLS).find((d) => d.job === sim.player.classId);
  if (!pair || sim.paused) return null;
  const current = sim.queuedWeapon?.id ?? sim.weapon.id;
  if (!pair.weapons.some((id) => id === current)) return null;
  return current === pair.weapons[0] ? pair.weapons[1] : pair.weapons[0];
}

export class CombatSimulation {
  public readonly data: SimulationConfigData;
  public readonly rng: TriStreamRNG;
  private airUsed=false;
  public readonly inputParser: CommandInputParser;

  public tick = 0;
  public paused = false;
  public pauseReason: string | null = null;
  public aiAttackEnabled = true;
  public talismanEnabled = true;
  public crystalElement: ElementType | null = null;
  public crystalContractMode: import('./crystalContract').CrystalContractMode = 'off';
  public trueAwakeningLink: 'first' | 'second' = 'first';
  public enabledAccessories = new Set<string>(['unique_ring_halgi_bone']);
  public emptyQuickSlots = new Set<string>();

  public player: PlayerRuntime;
  public enemy: EnemyRuntime;
  public weapon: WeaponDefinition;
  public classPack: ClassSkillPack;

  public floatingNumbers: FloatingDamageNumber[] = [];
  public telegraphs: ActiveTelegraph[] = [];
  public events: CombatEvent[] = [];
  public dpsMetrics: DojoDpsMetrics;

  private nextFloatingId = 1;
  private pendingEchoes: PendingEchoHit[] = [];
  private readonly meteors = new WeaponMeteors();
  private readonly legacyRunners: FieldDevice[] = [];
  /** Public compatibility view: legacy devices + read-only V35 unified summon/robot projection (never double-ticked). */
  public get runners(): FieldDevice[] {
    if (this.weaponRules >= 35 && this.skillPrimitives.hasProjectedUnifiedDevices()) {
      return [
        ...this.legacyRunners,
        ...this.skillPrimitives.projectUnifiedFieldDevices(this.professionActions.state.mechanicDroneForm),
      ];
    }
    return this.legacyRunners;
  }
  private nextRunnerId=1;
  private readonly bladeContact = new EpicBladeContact();
  get bladeCharges(){return this.bladeContact.charges;}
  get tideTarget(){return this.bladeContact.marked(this.tick)===0?this.enemy:undefined;}
  readonly voyageCharge=new VoyageCharge();
  readonly phrase=new CombatPhrase();
  readonly hitstopInput=new HitstopInput();
  public readonly actionBuffer = new ActionInputBuffer();
  private castTick=0;
  public warpGrabLock: WarpGrabLock | null = null;
  public pendingBerserkPushes: PendingBerserkPush[] = [];
  private grabSnappedTargets = new Set<number>();
  private castStatusOnceTargets = new Set<string>();
  public playerCcImmunityUntil: Partial<Record<import('./types').StatusType, number>> = {};
  public statusCleanseImmunityUntil = 0;
  public worldToyStock = 3;
  public worldToyCooldownTicks = 0;
  private prevPlayerDirMask = 0;
  private playerLastShatterTick?: number;
  public kunChakraWindowUntil = 0;
  public readonly skillPrimitives = new SkillPrimitiveRuntime();
  public readonly v35ClassSystems = new V35ClassSystemsRuntime();
  public readonly cancelGraph = new CancelGraphRuntime();
  public readonly transformBar = new TransformBarRuntime();
  public readonly classPassives = new ClassPassivesRuntime();
  public awakeningTier: 0 | 1 | 2 | 3 = 0;
  public awakeningPassivesEnabledV36 = true;
  public universalSkillLevelsV36: Record<string, number> = {};
  public optionalPassiveSpLevelsV36: Record<string, number> = {};
  private v36CurrentCastWasCancel = false;
  private v36CurrentCastWasDkChain = false;
  private v36ActiveCastAbsorbsLegacyExtraHit = false;
  private v36ActiveCastAppliedPatchIds = new Set<string>();
  private primitiveCastSkills = new Map<number, SkillDefinition>();
  private primitiveSuperArmorActive = false;
  private v35SuperArmorUntilTick = 0;
  /** V36 (WS-0 #4): Striker Power Fist Arena armor window & 30s ICD (Dojo is PVE; included in V36 hash). */
  public stPowerFistArmorUntilTick = 0;
  public stPowerFistArmorIcdUntilTick = 0;
  private v35PrevSpaceHeld = false;
  private v35PrevSkillZHeld = false;
  private v35PrevQuickSlots: Partial<Record<string, boolean>> = {};
  private lastStepInputDown = false;
  private lastSinAspect: ReturnType<typeof sinAspect> = '贪婪';
  private lockedManualSkills = new Set<string>();
  /** V36 (WS-1): Dual-page hotbar runtime state (strictly gated on weaponRules >= 36). */
  public activeHotbarPage: 0 | 1 = 0;
  private prevHotbarPageToggle = false;
  private v36HotbarLayoutOverride: HotbarLayoutV36 | null = null;
  private v36ProfileHotbarPages?: PlayerCampaignProfile['hotbarPages'];
  private v36ProfilePresetIndex = 0;
  private v36StealLoadout?: Pick<PlayerCampaignProfile, 'v27PresetChoices' | 'learnedStealSkillsByJob'> & {
    skills: readonly SkillDefinition[];
  };
  private v36ActiveTransformSlots: ReadonlySet<HotbarSlotKey> | null = null;
  private v36TransformSlotOverrides: Readonly<Partial<Record<HotbarSlotKey, SkillDefinition>>> | null = null;
  private v36DarkKnightChainBindings: readonly {
    readonly boundPage: 0 | 1;
    readonly boundSlotKey: HotbarSlotKey;
    readonly skillId?: string;
  }[] = [];
  private v36ActiveCastInputSource: ResolvedCastInputSource | null = null;
  private v36CurrentStepConsumedKeys = new Set<string>();
  private v36CurrentStepIntent: ParsedActionIntent | undefined = undefined;
  private v36PendingSecondaryTriggers: Array<{
    skillId: string;
    skill: SkillDefinition;
    expireTick: number;
    castTick: number;
  }> = [];
  private v36AirCastCounts: Record<string, number> = {};
  /** V36 (WS-2): Declarative AirCastSpec hover runtime state. */
  private v36AirHoverRemainingTicks = 0;
  private v36AirHoverGravityMult = 1.0;
  /** V36 (WS-2 P0-3): Independent cooldown table for transformed awakening sub-skills. */
  public v36TransformCooldowns: Record<string, number> = {};
  /** V36 (WS-2 P0-3): Room-scoped heal/shield caps & run-scoped lethal save count (Dojo parity & V36 hash). */
  public roomHealUsedHp = 0;
  public roomShieldAbsorbedHp = 0;
  public lifeFountainUsedInRun = 0;
  /** V36 (WS-3 ADR-5): Dojo parity shield & HoT timers. */
  public playerShieldHp = 0;
  public playerShieldTicks = 0;
  private playerShieldGrantsSuperArmor = false;
  private v36SlowHealRemainingTicks = 0;
  private v36SlowHealNextPulseTick = 0;
  private v36SlowHealStacks = 0;
  private v36SlowHealBuffUntilTick = -1;
  private v36HealingWindRemainingTicks = 0;
  private v36HealingWindNextPulseTick = 0;
  private v36VoyageGuaranteedCritUntilTick = -1;
  /** V36 (WS-5A ADR-5): Independent 45s ICD (> 30s buff) preventing perpetual Voyage death-defy refresh. */
  private v36VoyageDeathDefyCooldownUntilTick = -1;
  /** V36 (WS-2 P1-3): Registered cast compilation modifiers (class passive / TP / Chronicle / CP / weapon stance). */
  private v36CastModifiers: SkillCastModifierHookV36[] = [];
  /** V36 (WS-2 P1-4): Toggle for Kunoichi 2nd Awakening passive (0.75x + max-tier Six Paths replay). */
  public v36KunoichiSecondAwakening = false;

  /** V36 (WS-2): Register cast-compilation modifiers shared by resource checks, cooldowns, primitives, and HUD. */
  public registerCastModifiersV36(mods: readonly SkillCastModifierHookV36[]): void {
    this.v36CastModifiers = [...mods];
  }

  /** V36 (WS-2): Read-only inspection of active legacyRunners count (guaranteed 0 under weaponRules >= 36). */
  public getLegacyRunnersCountV36(): number {
    return this.legacyRunners.length;
  }

  /** V36 (WS-4 §4): Configure Dojo awakening tier and passive tree toggle (for 60s Dojo calibration & HUD). */
  public setAwakeningTierV36(tier: 0 | 1 | 2 | 3, includeAwakeningPassives = true): void {
    this.awakeningTier = tier;
    this.awakeningPassivesEnabledV36 = includeAwakeningPassives;
    this.v36KunoichiSecondAwakening = this.classPassives.hasKunoichiAutoFullSeal(
      this.player.classId,
      this.awakeningTier,
      this.weaponRules,
      this.awakeningPassivesEnabledV36,
    );
  }

  /** V36 (WS-4 §3): Set isolated universal skill levels for Dojo testing / profile sync. */
  public setUniversalSkillLevelsV36(levels: Readonly<Record<string, number>>): void {
    this.universalSkillLevelsV36 = { ...levels };
  }

  /** V36 (WS-4 §4): Set optional 0..5 SP levels for class/awakening passives in Dojo. */
  public setOptionalPassiveSpLevelsV36(levels: Readonly<Record<string, number>>): void {
    this.optionalPassiveSpLevelsV36 = { ...levels };
  }

  private collectCastModifiersForSkillV36(skill: SkillDefinition): {
    modifiers: SkillCastModifierHookV36[];
    chronicleRefundCube: number;
  } {
    const mods: SkillCastModifierHookV36[] = [...this.v36CastModifiers];
    const tpLevel = this.training?.book?.skillTpLevels?.[skill.id] ?? 0;
    const stone = this.trainingStone(skill);
    const equippedTalismanIds = this.talismanEnabled
      ? [...new Set([...this.dojoEquippedTalismans, ...(stone ? [stone.id] : [])])]
      : [];
    const passiveFormPatches = this.classPassives.collectCastFormPatches({
      jobId: this.player.classId,
      weaponSubType: this.weapon.weaponSubType,
      awakeningTier: this.awakeningTier,
      weaponRules: this.weaponRules,
      skillId: skill.id,
      includeAwakeningPassives: this.awakeningPassivesEnabledV36,
    });
    const pipelineHooks = collectPipelineCastModifierHooksV36({
      revision6Casts:this.skillPrimitives.revision6Casts,
      disabledTransformIds:this.skillPrimitives.revision6Casts?this.presetChoice.disabledTransforms:undefined,
      weaponRules: this.weaponRules,
      mode: this.realBuildActive ? 'dojo_real' : 'dojo',
      jobId: this.player.classId,
      skillId: skill.id,
      skill,
      baseFormSpec: lookupSkillFormSpec(skill, this.player.classId, this.weaponRules, isStudioTimeline(skill)),
      tpLevel,
      activeChronicleId: this.chronicleEnabled ? (this.dojoActiveChronicleId ?? this.activeChronicle?.id ?? null) : null,
      equippedTalismanIds,
      bloodInstantMode: this.presetChoice?.bloodInstantMode,
      passiveFormPatches,
      isStudioTimeline: isStudioTimeline(skill),
    });
    for (const h of pipelineHooks) {
      if (!mods.some((existing) => existing.id === h.id)) {
        mods.push(h);
      }
    }
    const set = this.activeChronicle;
    const pipelineRefund = mods.reduce((sum, m) => sum + Math.max(0, Math.floor(m.refundColorlessCube ?? 0)), 0);
    const chronicleRefundCube =
      pipelineRefund === 0 && set?.signatureSkillId === skill.id && set.id.endsWith('_E') && skill.cubeCost > 0
        ? 1
        : 0;
    return { modifiers: mods, chronicleRefundCube };
  }

  /** V36 (WS-2 P1-3): Pure HUD/test preview of `compileEffectiveCastSkill()` without mutating skill or deducting resources. */
  public previewCompiledCastPlan(
    skill: SkillDefinition,
    isCommand = false,
    discount?: CommandDiscount,
  ): CompiledCastPlan {
    const p = this.player;
    const rawIsStudio = isStudioTimeline(skill);
    const isMag =
      (this.weaponRules >= 13 && deviceOnly(skill.id)) ||
      skill.timeline.hits[0]?.damageMode === 'magical_percent' ||
      skill.timeline.hits[0]?.damageMode === 'magical_fixed';
    const weaponCdMod = 1 + (isMag ? this.weapon.magCdPct : this.weapon.physCdPct) / 100;
    const weaponMpMod = 1 + (isMag ? this.weapon.magMpPct : this.weapon.physMpPct) / 100;
    const cmdCdMult = isCommand && discount ? discount.cdMult : 1.0;
    const cmdMpMult = isCommand && discount ? discount.mpMult : 1.0;
    const set = this.activeChronicle;
    const stone = this.trainingStone(skill);
    const runes = this.trainingRunes(skill);
    const buildCd = Math.max(
      0.3,
      (1 - ((set?.cooldownReductionPct ?? 0) + (stone?.cooldownReductionPct ?? 0)) / 100) *
        (runes?.cooldown ?? 1),
    );
    const stoneScale = this.usesDemoStone ? skill.talismanOverride?.rangeMult : stone?.rangeMult;
    const baseAreaScale = (set?.rangeMult ?? 1) * (stoneScale ?? 1) * (runes?.range ?? 1);
    const { modifiers, chronicleRefundCube } = this.collectCastModifiersForSkillV36(skill);
    return compileEffectiveCastSkill({
      updatedSkills: this.skillPrimitives.updatedSkills,
      revisedCasts: this.skillPrimitives.revisedCasts,
      detailedCasts: this.skillPrimitives.detailedCasts, revision5Casts: this.skillPrimitives.revision5Casts,
      revision6Casts: this.skillPrimitives.revision6Casts,
      skill,
      jobId: p.classId,
      weaponSubType: this.weapon.weaponSubType,
      weaponRules: this.weaponRules,
      buffs: p.buffs,
      isStudioOverride: rawIsStudio,
      isAirborne: p.z > 0,
      getResource: (key) =>
        key === 'asura_seals'
          ? this.discipline.seals
          : key === 'avenger_gauge'
            ? this.professionActions.state.avengerDemonGauge
            : 0,
      baseAreaScale,
      baseMpCost: Math.floor(skill.mpCostBase * weaponMpMod * cmdMpMult),
      baseCubeCost: skill.cubeCost,
      baseCooldownTicks: Math.round(
        skill.cooldownSec * FIXED_FPS * weaponCdMod * cmdCdMult * cooldownRate(this.training, skill) * buildCd,
      ),
      modifiers,
      chronicleRefundCube,
    });
  }

  private spawnUnifiedFieldForSkillV36(skill: SkillDefinition, areaScaleOverride?: number): boolean {
    const plan = this.previewCompiledCastPlan(skill);
    if (!plan.formSpec?.field) return false;
    this.skillPrimitives.spawnUnifiedField(
      this.buildSkillPrimitiveAdapter(),
      plan.skill.id,
      plan.skill.slotKey,
      plan.formSpec.field,
      areaScaleOverride ?? plan.areaScaleMult,
    );
    return true;
  }

  /** V35/V36: Configure skill IDs whose direction-sequence manual commands are locked (quickslots remain active). */
  public setLockedManualSkills(ids: readonly string[]): void {
    const normalized = normalizeLockedManualSkills(ids);
    this.lockedManualSkills = new Set(
      this.weaponRules >= 36 ? normalized.map(normalizeLockedManualSkillId) : normalized,
    );
  }

  public resolveManualLockPreferences(ids: readonly string[]): readonly string[] {
    if (this.weaponRules < 36 || !ids.length) return ids;
    const active = this.getActiveHotbarSlotsV36();
    const bound = reachableShortcutIds(active.resolvedLayout, this.v36DarkKnightChainBindings);
    return normalizeLockedManualSkills(ids).map(normalizeLockedManualSkillId).filter(id => bound.has(id));
  }

  public getLockedManualSkills(): string[] {
    return Array.from(this.lockedManualSkills);
  }

  public setHotbarLayout(layout: HotbarLayoutV36 | null): void {
    this.v36HotbarLayoutOverride = layout ? structuredClone(layout) : null;
  }

  public setActiveTransformSlotsV36(
    slots: ReadonlySet<HotbarSlotKey> | null,
    overrides?: Readonly<Partial<Record<HotbarSlotKey, SkillDefinition>>> | null,
  ): void {
    this.v36ActiveTransformSlots = slots ? new Set(slots) : null;
    this.v36TransformSlotOverrides = overrides ? { ...overrides } : null;
  }

  public setDarkKnightChainBindingsV36(
    bindings: readonly {
      readonly boundPage: 0 | 1;
      readonly boundSlotKey: HotbarSlotKey;
      readonly skillId?: string;
    }[],
  ): void {
    this.v36DarkKnightChainBindings = bindings.map((b) => ({ ...b }));
  }

  public getActiveCastInputSource(): ResolvedCastInputSource | null {
    return this.v36ActiveCastInputSource;
  }

  public getPendingSecondaryTriggersV36(): readonly {
    skillId: string;
    expireTick: number;
    castTick: number;
  }[] {
    const legacyMeta = this.v36PendingSecondaryTriggers.map(({ skillId, expireTick, castTick }) => ({
      skillId,
      expireTick,
      castTick,
    }));
    const primTriggers = this.skillPrimitives.getPendingSecondaryTriggersV36().map((t) => ({
      skillId: t.sourceSkillId,
      expireTick: t.expiresTick,
      castTick: t.armedTick,
    }));
    return [...legacyMeta, ...primTriggers];
  }

  private getDojoVirtualProfileV36() {
    const presetBook = this.training?.book;
    return {
      jobId: this.player.classId,
      activeSkillPresetIndex: this.v36ProfilePresetIndex,
      emptiedQuickSlots: Array.from(this.emptyQuickSlots),
      hotbarPages: this.v36ProfileHotbarPages,
      v27PresetChoices: this.training ? this.v36StealLoadout?.v27PresetChoices : undefined,
      learnedStealSkillsByJob: this.training ? this.v36StealLoadout?.learnedStealSkillsByJob : undefined,
      selectedTechniques: this.selectedTechniques,
      ...(presetBook
        ? {
            skillPresets: [
              this.v36ProfilePresetIndex === 0 ? presetBook : { name: '方案1', skillSpLevels: {}, skillTpLevels: {} },
              this.v36ProfilePresetIndex === 1 ? presetBook : { name: '方案2', skillSpLevels: {}, skillTpLevels: {} },
              this.v36ProfilePresetIndex === 2 ? presetBook : { name: '方案3', skillSpLevels: {}, skillTpLevels: {} },
            ],
          }
        : {}),
    };
  }

  private syncV36HotbarDynamicOverlays(): void {
    if (this.weaponRules < 36) return;
    const tfOccupied = this.transformBar.getOccupiedHotbarSlots(this.player.buffs, this.weaponRules);
    const tfOverrides = this.transformBar.getSlotOverridesMap(this.player.buffs, this.weaponRules);
    if (tfOccupied.size > 0 && tfOverrides) {
      this.v36ActiveTransformSlots = tfOccupied;
      this.v36TransformSlotOverrides = tfOverrides;
    } else if (
      this.transformBar.getActiveBuffId() === null &&
      this.v36TransformSlotOverrides &&
      Object.values(this.v36TransformSlotOverrides).some((s) => s?.canonicalRefId?.startsWith('v36:transform:'))
    ) {
      this.v36ActiveTransformSlots = null;
      this.v36TransformSlotOverrides = null;
    }
    if (this.player.classId === 'dark_knight') {
      this.v36DarkKnightChainBindings = this.mentor
        ? []
        : this.cancelGraph.getActiveDarkKnightChainBindings('dark_knight');
    }
  }

  /** WS-4 §2.2: Pure read-only HUD hotbar projection (NEVER enters state hash!). */
  public getHotbarSlotProjectionsV36(): HotbarSlotProjectionV36[] {
    const active = this.getActiveHotbarSlotsV36();
    const baseSlots: Partial<Record<HotbarSlotKey, SkillDefinition | null>> = {};
    const activeMap = active.page === 0 ? active.resolvedLayout.pageA : active.resolvedLayout.pageB;
    for (const k of FIXED_SHORTCUT_SCAN_ORDER) {
      const id = activeMap[k];
      baseSlots[k] = id ? (active.resolvedLayout.skillById.get(id) ?? null) : null;
    }
    return this.transformBar.projectHotbarSlots({
      page: active.page,
      baseSlotSkills: baseSlots,
      baseCooldowns: this.player.cooldowns,
      baseCooldownTotals: {},
      buffs: this.player.buffs,
      weaponRules: this.weaponRules,
    });
  }

  /** WS-4 §2.4: Read-only active transform visual snapshot for renderers (NEVER enters state hash!). */
  public getActiveTransformVisualSnapshot(): ActiveTransformVisualSnapshot | null {
    return this.transformBar.getVisualSnapshot(this.player.buffs, this.weaponRules);
  }

  /** V36: Resolve current active hotbar page physical slots with TransformBar > DKChain > Page A/B priority. */
  public getActiveHotbarSlotsV36(): {
    page: 0 | 1;
    slotSkills: Partial<Record<HotbarSlotKey, SkillDefinition>>;
    slotSourceKinds: Partial<Record<HotbarSlotKey, CastInputSourceKind>>;
    resolvedLayout: ReturnType<typeof resolveEffectiveHotbarLayout>;
    isTransformActive: boolean;
    universalSkills: SkillDefinition[];
  } {
    this.syncV36HotbarDynamicOverlays();
    const universalPool = this.weaponRules < 36 ? [] : resolveUniversalCommandsV36(
      this.classPack.skills, buildUniversalActiveSkillsForBucketV36(this.universalSkillLevelsV36),
      this.player.classId, this.commandBindings, this.legacyV36Playback);
    const availableSkills = [
      ...(this.weaponRules >= 36
        ? this.classPack.skills.filter((s) => isSkillCastableBySpV36(this.training?.book, s, this.weaponRules))
        : this.classPack.skills),
      ...universalPool,
    ];
    const allCatalogSkills = getVisibleSkillCatalog(this.player.classId, this.weaponRules, {
      coreData: this.data,
    });
    const resolvedLayout = resolveEffectiveHotbarLayout({
      profile: this.getDojoVirtualProfileV36(),
      rules: this.weaponRules,
      availableSkills,
      allCatalogSkills: [...allCatalogSkills, ...universalPool],
      layoutOverride: this.v36HotbarLayoutOverride,
    });
    const activeMap = this.activeHotbarPage === 0 ? resolvedLayout.pageA : resolvedLayout.pageB;
    const slotSkills: Partial<Record<HotbarSlotKey, SkillDefinition>> = {};
    const slotSourceKinds: Partial<Record<HotbarSlotKey, CastInputSourceKind>> = {};
    for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
      const id = activeMap[slotKey];
      if (id) {
        const sk = resolvedLayout.skillById.get(id);
        if (sk) {
          slotSkills[slotKey] = sk;
          slotSourceKinds[slotKey] = 'hotbar';
        }
      }
    }
    if (this.weaponRules >= 36) {
      // Priority 2: Dark Knight chain bindings on the active page
      for (const bind of this.v36DarkKnightChainBindings) {
        if (bind.boundPage !== this.activeHotbarPage) continue;
        const sk = bind.skillId
          ? resolvedLayout.skillById.get(bind.skillId) ??
            this.classPack.skills.find((s) => s.id === bind.skillId)
          : slotSkills[bind.boundSlotKey];
        if (sk) {
          slotSkills[bind.boundSlotKey] = sk;
          slotSourceKinds[bind.boundSlotKey] = 'dk_chain_slot';
        }
      }
      // Priority 1: Active TransformBar unmappedSlotPolicy enforcement + explicit overrides
      const activeTfSpec = this.transformBar.getActiveSpec(this.player.buffs, this.weaponRules);
      if (activeTfSpec) {
        if (activeTfSpec.unmappedSlotPolicy === 'lock_all') {
          for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
            delete slotSkills[slotKey];
            delete slotSourceKinds[slotKey];
          }
        } else if (activeTfSpec.unmappedSlotPolicy === 'lock_non_buff') {
          for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
            const existingSk = slotSkills[slotKey];
            if (existingSk && !existingSk.buffEffect) {
              delete slotSkills[slotKey];
              delete slotSourceKinds[slotKey];
            }
          }
        }
      }
      if (this.v36TransformSlotOverrides) {
        for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
          const ov = this.v36TransformSlotOverrides[slotKey];
          if (ov) {
            slotSkills[slotKey] = ov;
            slotSourceKinds[slotKey] = 'transform_slot';
          }
        }
      }
    }
    return {
      page: this.activeHotbarPage,
      slotSkills,
      slotSourceKinds,
      resolvedLayout,
      isTransformActive: Boolean(
        this.v36ActiveTransformSlots && this.v36ActiveTransformSlots.size > 0,
      ),
      universalSkills: universalPool,
    };
  }

  /** ADR-6: Single pure function Balmung empty shortcut calculation for Dojo damage & HUD. */
  public getBalmungEmptySummary(): EffectiveEmptyShortcutResult {
    const active = this.getActiveHotbarSlotsV36();
    const projectedLayout: HotbarLayoutV36 | null =
      this.weaponRules >= 36
        ? {
            layoutVersion: 1,
            pageA: active.resolvedLayout.pageA,
            pageB: active.resolvedLayout.pageB,
            followActiveOptions: true,
          }
        : null;
    return resolveEffectiveEmptyShortcuts({
      profile: this.getDojoVirtualProfileV36(),
      rules: this.weaponRules,
      validAssignableSkillIds: active.resolvedLayout.validAssignableSkillIds,
      activeTransformOccupiedSlots: this.v36ActiveTransformSlots ?? undefined,
      activeHotbarPage: this.activeHotbarPage,
      activeDarkKnightChainBindings: this.v36DarkKnightChainBindings,
      layoutOverride: projectedLayout,
    });
  }

  /** V35: Read-only snapshot of Leap, Monk stance, World Toy & T1-T2 class mechanics. Never mutates or hashes. */
  public getV35ClassMechanicSnapshot(): V35ClassMechanicSnapshot {
    const p = this.player;
    const jobId = p.classId;
    const baseMeter = isVoyage(jobId)
      ? this.voyageCharge.getHudSnapshot(jobId, this.tick, this.weaponRules)
      : undefined;
    const soulMetric = jobId === 'lime_fang' && this.weaponRules >= 36
      ? this.skillPrimitives.getLimeAmmoMetricV36(this.tick)
      : isVoyage(jobId)
        ? this.v35ClassSystems.getVoyageSoulMetricV36(jobId, this.weaponRules, this.player.buffs)
        : undefined;
    const v35ClassSnap = this.v35ClassSystems.getSnapshot(jobId, this.weaponRules);
    const elvenV36Overlay =
      this.weaponRules >= 36 && jobId === 'elven_knight'
        ? {
            elvenChainStep: Math.max(v35ClassSnap.elvenChainStep ?? 0, this.cancelGraph.getElvenRhythmStep()),
            elvenChainWindowTicks: Math.max(
              v35ClassSnap.elvenChainWindowTicks ?? 0,
              this.cancelGraph.getElvenRhythmWindowTicks(),
            ),
            elvenChainCursor:
              this.cancelGraph.getElvenRhythmWindowTicks() > 0
                ? Number(this.cancelGraph.getElvenRhythmCursor().toFixed(4))
                : v35ClassSnap.elvenChainCursor ?? 0,
            elvenDualSweetZones: [
              [0.15, 0.25],
              [0.56, 0.68],
            ] as const,
          }
        : undefined;
    return {
      leapRemainingTicks: p.leapBuffTicks ?? 0,
      leapCooldownTicks: p.leapCooldownTicks ?? 0,
      monkStance: p.monkStance ?? 'none',
      monkStanceTicks: p.monkStanceTicks ?? 0,
      worldToyCount: this.worldToyStock,
      worldToyCooldownTicks: this.worldToyCooldownTicks,
      cleanseImmunityTicks: Math.max(0, this.statusCleanseImmunityUntil - this.tick),
      ...v35ClassSnap,
      ...(elvenV36Overlay ?? {}),
      ...(baseMeter
        ? {
            voyageMeter: {
              ...baseMeter,
              ...(soulMetric
                ? {
                    soulMetricLabel: soulMetric.label,
                    soulMetricValue: soulMetric.value,
                    soulMetricMax: soulMetric.max,
                  }
                : {}),
            },
          }
        : {}),
    };
  }

  /** V35 (WS-D P2): Read-only snapshot of positive anchored Boss status buildup entries for Boss HUD. */
  public getEnemyStatusBuildupSnapshot(): EnemyStatusBuildupEntry[] {
    return buildEnemyStatusBuildupSnapshotV35(this.enemy.statusBuildup);
  }

  /** V35 (WS-D P2): Standalone Mysterious World Toy cleanser (safe petrify removal, 10s immunity, 15s CD). */
  public useWorldToy(): UseWorldToyResultV35 {
    const res = useWorldToyV35({
      statuses: this.player.statuses ?? [],
      stock: this.worldToyStock,
      cooldownTicks: this.worldToyCooldownTicks,
      currentTick: this.tick,
      weaponRules: this.weaponRules,
      x: this.player.x,
      y: this.player.y,
      z: this.player.z,
    });
    if (res.used) {
      this.worldToyStock = res.remainingStock;
      this.worldToyCooldownTicks = res.nextCooldownTicks;
      this.prevPlayerDirMask = 0;
      this.statusCleanseImmunityUntil = Math.max(this.statusCleanseImmunityUntil, res.immunityUntil);
      if (res.event) this.events.push(res.event);
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: this.player.x,
        y: this.player.y,
        z: this.player.height + 16,
        value: 0,
        kind: 'status',
        label: res.cleansedCount > 0 ? '净化铃 · 净化免疫10s' : '净化铃 · 免疫10s',
        createdTick: this.tick,
      });
    }
    return res;
  }

  private tryActivateLeapV35(): boolean {
    if (this.weaponRules < 35) return false;
    const p = this.player;
    if ((p.leapCooldownTicks ?? 0) > 0) return false;
    const leapParams =
      this.weaponRules >= 36
        ? computeUniversalLeapParamsV36(Math.max(1, this.universalSkillLevelsV36['univ_leap'] ?? 1))
        : { durationTicks: LEAP_BUFF_TICKS_V35, cooldownTicks: LEAP_COOLDOWN_TICKS_V35 };
    p.leapBuffTicks = leapParams.durationTicks;
    p.leapCooldownTicks = leapParams.cooldownTicks;
    if (this.weaponRules >= 36) {
      p.cooldowns['univ_leap'] = leapParams.cooldownTicks;
    }
    this.events.push({
      tick: this.tick,
      type: 'skill_cast',
      skillId: this.weaponRules >= 36 ? 'univ_leap' : 'universal_leap',
      vfxType: 'leap_and_toy_aura',
      text: '跃翔',
      x: p.x,
      y: p.y,
      z: p.z,
      facing: p.facing,
    });
    this.floatingNumbers.push({
      id: this.nextFloatingId++,
      x: p.x,
      y: p.y,
      z: p.height + 12,
      value: 0,
      kind: 'status',
      label: '跃翔 · 跳跃力↑',
      createdTick: this.tick,
    });
    return true;
  }

  private armSecondaryTriggerV36(skill: SkillDefinition, castTick: number): void {
    if (this.weaponRules < 36 || !skill.secondaryTrigger) return;
    // Full WS-2 SecondaryTriggerSpec (tuple windowTicks) is owned by SkillPrimitiveRuntime; only arm WS-1 lightweight meta here.
    if (typeof skill.secondaryTrigger.windowTicks !== 'number') return;
    const expireTick = this.tick + skill.secondaryTrigger.windowTicks;
    const existing = this.v36PendingSecondaryTriggers.find((t) => t.skillId === skill.id);
    if (existing) {
      existing.skill = skill;
      existing.expireTick = expireTick;
      existing.castTick = castTick;
    } else {
      this.v36PendingSecondaryTriggers.push({
        skillId: skill.id,
        skill,
        expireTick,
        castTick,
      });
    }
  }

  private tryConsumeSecondaryTriggerV36(
    input: RawInputState,
    intent: ParsedActionIntent,
  ): boolean {
    if (this.weaponRules < 36) return false;
    const p = this.player;
    if (p.state === 'downed' || p.state === 'hitstun' || p.state === 'airborne') return false;
    // Releasing a rally is a second press, not a new paid cast. Match the
    // resolved identity so a remap or page switch cannot steal another slot.
    if (!this.legacyV36Playback && this.skillPrimitives.isSummonsHoldFire() &&
        (intent.type === 'skill_command' || intent.type === 'skill_quickslot') &&
        intent.skill?.id === 'summoner_wait_rally') {
      this.skillPrimitives.setSummonsHoldFire(false);
      this.actionBuffer.clear();
      this.preBufferedSkill = null;
      this.events.push({ tick: this.tick, type: 'secondary_trigger_fired', skillId: intent.skill.id, text: '解除停火令' });
      return true;
    }
    if (!this.v36PendingSecondaryTriggers.length) return false;
    for (let i = 0; i < this.v36PendingSecondaryTriggers.length; i++) {
      const trig = this.v36PendingSecondaryTriggers[i]!;
      if (this.tick <= trig.castTick || this.tick > trig.expireTick) continue;
      const rawSec = trig.skill.secondaryTrigger;
      const secMeta = rawSec && !('effect' in rawSec) ? rawSec : null;
      const matchedByIntent =
        (intent.type === 'skill_command' || intent.type === 'skill_quickslot') &&
        intent.skill?.id === trig.skillId;
      const altKey = secMeta?.altTriggerKey;
      const matchedByAltKey = Boolean(
        altKey &&
          intent.edges &&
          !this.v36CurrentStepConsumedKeys.has(altKey) &&
          isPhysicalKeyEdge(
            {
              attack: intent.edges.attack,
              skillZ: intent.edges.skillZ,
              jump: intent.edges.jump,
              space: intent.edges.space,
              slots: Object.fromEntries(
                FIXED_SHORTCUT_SCAN_ORDER.map((k) => [
                  k,
                  Boolean(input.quickSlots[k]) && !Boolean(this.v35PrevQuickSlots[k]),
                ]),
              ),
            },
            altKey,
          ),
      );
      if (!matchedByIntent && !matchedByAltKey) continue;

      this.v36PendingSecondaryTriggers.splice(i, 1);
      const usedKey =
        matchedByIntent
          ? (intent.inputSource?.commandFinalButton ?? intent.inputSource?.physicalKey)
          : altKey;
      if (usedKey) this.v36CurrentStepConsumedKeys.add(usedKey);

      const mult = secMeta?.damageMult ?? 0.65;
      const baseHit = trig.skill.timeline.hits.at(-1) ?? trig.skill.timeline.hits[0];
      if (baseHit) {
        const secHit: SkillHitEvent = {
          ...baseHit,
          percentValue: Math.round(baseHit.percentValue * mult),
          fixedValue: Math.round(baseHit.fixedValue * mult),
          basePoiseDamage: Math.round(baseHit.basePoiseDamage * mult),
          vfxType: secMeta?.vfxType ?? baseHit.vfxType,
        };
        const worldBox = transformSkillHitbox(p.x, p.y, p.z, p.facing, secHit.hitbox, 0, this.control.areaScale);
        this.resolvePlayerHitbox(
          trig.skill,
          secHit,
          worldBox,
          1.0,
          secMeta?.label ?? `${trig.skill.name}·二段`,
        );
      }
      this.events.push({
        tick: this.tick,
        type: 'skill_cast',
        skillId: trig.skillId,
        castTick: trig.castTick,
        text: secMeta?.label ?? `${trig.skill.name}·二段`,
        vfxType: secMeta?.vfxType ?? trig.skill.timeline.hits[0]?.vfxType,
        x: p.x,
        y: p.y,
        z: p.z,
        facing: p.facing,
      });
      this.actionBuffer.clear();
      this.preBufferedSkill = null;
      return true;
    }
    return false;
  }

  private enterMonkStanceV35(kind: 'ducking' | 'swaying'): void {
    const p = this.player;
    if (p.state === 'skill' && p.activeSkill) {
      this.skillPrimitives.endActiveCast(this.buildSkillPrimitiveAdapter());
      this.primitiveSuperArmorActive = false;
    }
    p.activeSkill = null;
    p.hasHitCurrentAction = false;
    p.skillTick = 0;
    p.dashSlideVx = 0;
    p.dashGraceTicks = 0;
    p.pendingMonkStance = undefined;
    this.clearWarpGrabState();
    this.control.clear();
    this.actionBuffer.clear();
    p.state = 'dash';
    p.monkStance = kind;
    p.monkStanceTicks = MONK_STANCE_DURATION_TICKS_V35;
    p.height = MONK_DUCK_HEIGHT_V35;
    p.vx = kind === 'ducking' ? p.facing * MONK_DUCKING_VX_V35 : -p.facing * MONK_SWAYING_VX_V35;
    p.vy = 0;
    this.events.push({
      tick: this.tick,
      type: 'skill_cast',
      skillId: kind === 'ducking' ? 'monk_stance_ducking' : 'monk_stance_swaying',
      vfxType: 'monk_duck_sway_trail',
      text: kind === 'ducking' ? '俯冲' : '摆动',
      x: p.x,
      y: p.y,
      z: p.z,
      facing: p.facing,
    });
  }

  /** Read-only HUD struggle hint derived from active player statuses (never enters hash). */
  public get playerStruggleHint(): string | null {
    if (this.weaponRules < 34) return null;
    return derivePlayerStruggleHintV34(this.player?.statuses);
  }

  /** V34 (D3): Cleanse all player statuses (safe petrify removal, 0% shatter) and grant 300-600t immunity. */
  public useCleanseImmunityV34(immunityTicks = CLEANSE_IMMUNITY_DEFAULT_TICKS_V34): boolean {
    if (this.weaponRules < 34 || !this.player.statuses) return false;
    const res = applyCleanseImmunityV34(this.player.statuses, this.tick, { immunityTicks });
    if (!res.allowed) return false;
    this.prevPlayerDirMask = 0;
    this.statusCleanseImmunityUntil = res.immunityUntil;
    return true;
  }
  drill?:DrillProgress;
  mentor?:MentorLesson;
  private campaignTraining?:TrainingLoadout;
  private get training(){
    return !this.mentor && !this.drill && this.campaignTraining?.job===this.player.classId?this.campaignTraining:undefined;
  }
  private trainingGear?:{
    set?:ChronicleSetDef;
    stones:CpTalismanDef[];
    equippedRunes:PlayerCampaignProfile['equippedRunes'];
  };
  public chronicleEnabled=true;
  get trainingStoneCount(){return this.training?this.trainingGear?.stones.length:undefined;}
  get equippedChronicle(){return this.training?this.trainingGear?.set:undefined;}
  private get activeChronicle(){return this.chronicleEnabled?this.equippedChronicle:undefined;}
  private placeFieldDevice(skill:SkillDefinition,secondary=false){
    if (this.weaponRules >= 36) {
      this.spawnUnifiedFieldForSkillV36(skill);
      return;
    }
    const dual=skill.id==='mechanic_a' && (!secondary||this.weaponRules>=33) &&
      this.trainingTransforms(skill)?.active.some(t=>t.id==='OV03');
    const id=this.nextRunnerId++;
    const power=runnerBaseDamage(this.weapon.baseStats.magAtk,85);
    placeDevice(this.legacyRunners,skill.id,dual?[id,this.nextRunnerId++]:id,this.player,power,
      this.tick,this.events,skill.formId,powerRate(this.training,skill),WALKABLE_X_MAX,this.activeChronicle,this.weaponRules);
  }

  private get realBuildActive(){
    return this.dojoRealBuildMode && !this.mentor && !this.drill && (!this.trainingGear || !!this.training);
  }
  private get usesDemoStone(){
    return this.talismanEnabled && (this.weaponRules<33 || (!this.mentor && !this.drill && !this.training));
  }
  private trainingStone(skill:SkillDefinition){
    if(!this.training || !this.trainingGear || !this.talismanEnabled)return;
    return matchingTalisman(this.trainingGear.stones,skill,this.player.classId==='berserker'?this.presetChoice:undefined,
      this.weaponRules>=36 && this.skillPrimitives.revision6Casts);
  }
  private trainingRunes(skill:SkillDefinition){
    return this.training && this.trainingGear?runeFactors(this.trainingGear,skill.id):undefined;
  }
  private trainingTransforms(skill:SkillDefinition){
    if(!this.realBuildActive)return;
    return resolveSkillBuildTransforms({
      weaponRules:this.weaponRules,mode:'dojo_real',jobId:this.player.classId,skillId:skill.id,
      activeChronicleId:this.chronicleEnabled?this.dojoActiveChronicleId:null,
      equippedTalismanIds:this.talismanEnabled?this.dojoEquippedTalismans:[],
      presetChoice:this.presetChoice,isStudioTimeline:Boolean(skill.weaponStyleNote?.includes('帧盒工坊')),
    });
  }
  trainWith(p?:PlayerCampaignProfile,world?:Pick<M1CampaignData,'chronicleById'|'talismanById'>){
    this.campaignTraining=p && this.weaponRules>=25?structuredClone(readTraining(p)):undefined;
    this.trainingGear=undefined;
    this.dojoActiveChronicleId=null;
    this.dojoEquippedTalismans=[];
    this.dojoRealBuildMode=false;
    this.presetChoice={};
    this.chronicleEnabled=true;
    if(p && this.weaponRules>=33 && p.jobId!=='slayer_novice'){
      const data=world??loadM1CampaignData();
      const selected=p.activeChronicleSetId?data.chronicleById[p.activeChronicleSetId]:undefined;
      const set=selected && fitsChronicle(p.jobId,selected)?selected:undefined;
      const stones=(p.equippedTalismans??[]).map(id=>data.talismanById[id]).filter(t=>t && (!t.classId||t.classId===p.jobId));
      this.trainingGear={set,stones,equippedRunes:structuredClone(p.equippedRunes)};
      this.dojoActiveChronicleId=set?.id??null;
      this.dojoEquippedTalismans=stones.map(t=>t.id);
      this.dojoRealBuildMode=true;
      this.talismanEnabled=true;
      this.presetChoice=structuredClone(getV27PresetChoice(p));
    }
    this.selectedTechniques=p?eligibleOptions(p)?.slice()??[]:[];
    if (this.weaponRules >= 36) {
      this.v36ProfileHotbarPages = p?.hotbarPages;
      this.v36StealLoadout = undefined;
      if (p && !this.legacyV36Playback) {
        const skills = resolveStandaloneStealSkillsV36({ ...p }, this.data, { weaponRules: this.weaponRules }).skills;
        if (skills.length) this.v36StealLoadout = {
          skills, learnedStealSkillsByJob: p.learnedStealSkillsByJob, v27PresetChoices: p.v27PresetChoices,
        };
      }
      this.v36ProfilePresetIndex = p?.activeSkillPresetIndex ?? 0;
      this.awakeningTier = (p?.awakeningTier ?? 0) as 0 | 1 | 2 | 3;
      this.universalSkillLevelsV36 = p
        ? { ...(p.universalSpLevelsByJob?.[p.jobId]?.[p.activeSkillPresetIndex ?? 0] ?? {}) }
        : {};
      const activePreset = p?.skillPresets?.[p.activeSkillPresetIndex ?? 0];
      this.optionalPassiveSpLevelsV36 = activePreset?.skillSpLevels ? { ...activePreset.skillSpLevels } : {};
      if (p && p.jobId === 'dark_knight') {
        this.cancelGraph.configureDarkKnightChains(getDarkKnightChainsForPreset(p));
        this.v36DarkKnightChainBindings = this.cancelGraph.getActiveDarkKnightChainBindings('dark_knight');
      }
      this.v36KunoichiSecondAwakening = this.classPassives.hasKunoichiAutoFullSeal(
        this.player.classId,
        this.awakeningTier,
        this.weaponRules,
        this.awakeningPassivesEnabledV36,
      );
    }
    this.configureCommands(p?.commandBindings);
  }
  readonly control=new CastControl();
  readonly discipline=new Discipline();
  readonly technique:ClassEffects;
  public readonly professionActions = new ProfessionActionController();
  public presetChoice: V27PresetChoice = {};
  public dojoEquippedTalismans: string[] = [];
  public dojoActiveChronicleId: string | null = null;
  public dojoRealBuildMode = false;
  prepareLesson(job:ClassId,target:string,ai:boolean){
    this.trainWith();
    this.setPaused(false,null);
    this.switchClass(job);
    this.spawnTarget(target);
    const primary=JOB_LABELS_CN[job].allowedWeapons[0];
    const weapon=this.data.weapons.find(w=>w.weaponSubType===primary);
    if(!weapon||!this.equipWeapon(weapon.id))throw Error('缺少试炼武器 '+job);
    this.enabledAccessories.clear();
    this.crystalContractMode='off';
    this.crystalElement=null;
    this.trueAwakeningLink='first';
    this.resetDojo();
    this.aiAttackEnabled=ai;
    this.emptyQuickSlots.clear();
  }
  startDrill(entry:BranchCurriculumEntry){
    this.prepareLesson(entry.playableClassId,entry.targetId,entry.drillCategory!=='柔化取消爆发');
    this.drill=new DrillProgress(entry);
  }
  selectedTechniques:string[]=[];
  private commandBindings?: import('./commands').CommandBindings;

  private resolvedDojoPack(classId: ClassId) {
    const pack = resolveVoyagePackForRules(this.data.classPacks[classId], this.weaponRules);
    const skills = selectedSkills(pack, this.selectedTechniques, this.weaponRules, this.commandBindings,
      this.weaponRules >= 36 ? this.data.v36SkillExtensions?.[classId] : undefined, this.skillPrimitives.updatedSkills);
    const stolen = this.campaignTraining?.job === classId && !this.mentor && !this.drill
      ? this.v36StealLoadout?.skills : undefined;
    return {
      ...pack,
      skills: stolen?.length
        ? applyCommandBindingsV36([...skills, ...stolen], classId, this.commandBindings, this.weaponRules)
        : skills,
    };
  }

  configureCommands(bindings?: import('./commands').CommandBindings) {
    this.commandBindings = bindings;
    this.classPack = this.resolvedDojoPack(this.player.classId);
    this.hitstopInput.clear();
    this.actionBuffer.clear();
    this.inputParser.reset();
  }

  toggleTechnique(id:string) {
    if(this.player.state==='skill'||this.paused)return;
    this.selectedTechniques=toggleTechnique(this.selectedTechniques,id);
    this.configureCommands(this.commandBindings);
    this.preBufferedSkill=null;
  }

  private restorePlayerStandHeight(): void {
    this.player.height = PLAYER_STAND_HEIGHT;
  }

  private clearV34TransientOnInterrupt(): void {
    const p = this.player;
    if (this.weaponRules >= 34) {
      this.skillPrimitives.onCasterInterrupted(this.buildSkillPrimitiveAdapter());
      this.primitiveSuperArmorActive = false;
    }
    this.restorePlayerStandHeight();
    this.actionBuffer.clear();
    p.backstep = undefined;
    p.backstepTicks = 0;
    p.backstepCutUsed = false;
    p.landingRecoveryTicks = 0;
    p.landingRecoveryFromBackstep = false;
    p.dashGraceTicks = 0;
    p.dashSlideVx = 0;
    p.airAttackCount = 0;
    p.airHoverUsed = 0;
    p.airZUsed = false;
    p.airZStompCount = 0;
    p.airZLandingTriggered = false;
    p.airZShotLiftedIndices = undefined;
    p.guardTicks = 0;
    p.guardRecoveryTicks = 0;
    p.guardBlockStunTicks = 0;
    p.monkStance = 'none';
    p.monkStanceTicks = 0;
    p.pendingMonkStance = undefined;
    if (this.weaponRules >= 36) {
      this.v36ActiveCastInputSource = null;
      this.v36AirCastCounts = {};
    }
  }

  /** Read-only protection & quick-rebound meter snapshot for WS-E HUD/renderers. */
  public getActiveProjectilesSnapshot(): readonly ProjectileVisualSnapshot[] {
    return this.skillPrimitives.getProjectileSnapshots();
  }

  public getActiveFieldsSnapshot(): readonly FieldVisualSnapshot[] {
    return this.skillPrimitives.getFieldSnapshots();
  }

  public getActiveCastVisualSnapshot(): CastVisualSnapshot {
    const base = this.skillPrimitives.getCastVisualSnapshot();
    const airCast = this.getAirCastVisualSnapshot();
    if (!airCast) return base;
    return { ...base, airCast };
  }

  /** WS-5B §2.1: Pure read-only pending secondary trigger visual snapshots (NEVER hashed/saved). */
  public getPendingSecondaryTriggerVisuals(): readonly SecondaryTriggerVisual[] {
    if (this.weaponRules < 36) return [];
    const p = this.player;
    const targets = this.enemy.hp > 0 ? [{ uid: 0, x: this.enemy.x, y: this.enemy.y, z: this.enemy.z }] : [];
    const prim = this.skillPrimitives.getPendingSecondaryTriggerVisuals({ x: p.x, y: p.y, z: p.z }, targets);
    if (this.v36PendingSecondaryTriggers.length === 0) return prim;
    const primKeys = new Set(prim.map((t) => `${t.skillId}:${t.armedTick}`));
    const extra: SecondaryTriggerVisual[] = [];
    let syntheticId = 900000;
    for (const meta of this.v36PendingSecondaryTriggers) {
      if (primKeys.has(`${meta.skillId}:${meta.castTick}`)) continue;
      extra.push({
        id: syntheticId++,
        skillId: meta.skillId,
        kind: meta.skillId.includes('heart_piercer') || meta.skillId.includes('instant_flash')
          ? 'fissure'
          : meta.skillId.includes('lotus') ? 'bloom' : 'detonate',
        anchor: 'player',
        x: p.x,
        y: p.y,
        z: p.z,
        armedTick: meta.castTick,
        expireTick: meta.expireTick,
        promptKey: meta.skill.slotKey,
      });
    }
    return [...prim, ...extra];
  }

  /** WS-5B §2.1: Pure read-only ChargeAim reticle snapshot (NEVER hashed/saved). */
  public getChargeAimVisualSnapshot(): ChargeAimVisualSnapshot | null {
    if (this.weaponRules < 36) return null;
    return this.skillPrimitives.getChargeAimVisualSnapshot();
  }

  /** WS-5B §2.1: Pure read-only AirCast visual snapshot (NEVER hashed/saved). */
  public getAirCastVisualSnapshot(): AirCastVisualSnapshot | null {
    if (this.weaponRules < 36) return null;
    const p = this.player;
    const sk = p.activeSkill;
    if (!sk || p.z <= 0) return null;
    const formSpec = lookupSkillFormSpec(sk, p.classId, this.weaponRules);
    const airSpec = resolveEffectiveAirCastSpec(sk, formSpec, this.weaponRules, this.skillPrimitives.revisedCasts);
    if (!airSpec || airSpec.mode === 'ground_only') return null;
    const id = sk.id;
    const poseKind: AirCastVisualSnapshot['poseKind'] =
      p.classId === 'witch' || this.weapon.weaponSubType === 'broomstick' || id.includes('witch')
        ? 'broom_glide'
        : id.includes('grappler') || id.includes('steiner') || sk.isGrab
          ? 'air_grab_spin'
          : id.includes('vag_') || id.includes('palm') || id.includes('nen_master')
            ? 'aerial_palm'
            : id.includes('jump') || id.includes('jetpack') || id.includes('dash') || id.includes('rog_')
              ? 'air_dash'
              : 'aerial_barrage';
    const used = this.v36AirCastCounts[id] ?? 0;
    const maxAirCasts = Math.max(1, airSpec.maxPerJump);
    const remainingAirCasts = Math.max(0, maxAirCasts - used);
    const tiltRad =
      poseKind === 'broom_glide'
        ? 0.24
        : poseKind === 'air_grab_spin'
          ? 0.35
          : poseKind === 'air_dash'
            ? 0.18
            : 0.08;
    return {
      active: true,
      skillId: id,
      poseKind,
      tiltRad,
      remainingAirCasts,
      maxAirCasts,
    };
  }

  public getPlayerProtectionSnapshot(): ProtectionVisualSnapshot {
    const p = this.player;
    const qrMax = QUICK_REBOUND_CD_PVE_V34;
    const qrInvRem = p.state === 'quick_rebound' ? Math.max(0, QUICK_REBOUND_MAX_INVULN_TICKS - p.quickReboundTicks) : 0;
    return {
      airbornePct: 0,
      standingPct: 0,
      downedPct: 0,
      quickReboundCdTicks: p.quickReboundCdTicks ?? 0,
      quickReboundMaxCdTicks: qrMax,
      quickReboundInvulnRemainingTicks: qrInvRem,
      quickReboundInvulnMaxTicks: QUICK_REBOUND_MAX_INVULN_TICKS,
    };
  }

  /** Read-only enemy protection snapshot for WS-E HUD/renderers. */
  public getEnemyProtectionSnapshot(): ProtectionVisualSnapshot {
    const e = this.enemy;
    const airRatio = e.def.hasProtectionSystem
      ? clamp((e.comboDamageTaken / Math.max(1, e.maxHp)) / APC_FLOATING_PROTECT_HP_RATIO, 0, 1)
      : clamp((e.totalAirHits ?? 0) / 21, 0, 1);
    const standRatio = e.def.hasProtectionSystem
      ? clamp((e.standingComboDamage / Math.max(1, e.maxHp)) / APC_STANDING_PROTECT_HP_RATIO, 0, 1)
      : 0;
    const downedByHp = clamp(((e.otgDamageTaken ?? 0) / Math.max(1, e.maxHp)) / DOWNED_PROTECT_HP_RATIO_V34, 0, 1);
    const downedByHits = clamp((e.otgHitCount ?? 0) / DOWNED_PROTECT_MAX_HITS_V34, 0, 1);
    const downedRatio = e.def.hasProtectionSystem ? Math.max(downedByHp, downedByHits) : 0;
    return {
      airbornePct: Math.round(airRatio * 100),
      standingPct: Math.round(standRatio * 100),
      downedPct: Math.round(downedRatio * 100),
      airborneTriggered: e.airHitsAfterCap > 0 || e.floatingImmunityTicks > 0,
      standingTriggered: Boolean(e.forcedKnockdownActive),
      downedTriggered: downedRatio >= 1,
    };
  }

  /** Read-only basic action / guard / slide pose snapshot for WS-E fallback renderer. */
  public getBasicActionRenderState(): BasicActionRenderState {
    const p = this.player;
    const sk = p.activeSkill;
    const rawTick = sk
      ? Math.round((p.skillTick / Math.max(1, p.skillEffectiveTotalTicks)) * p.skillRawTotalTicks)
      : 0;
    const parryAge = p.lastParryTick !== undefined ? Math.max(0, this.tick - p.lastParryTick) : 999;
    const bounceAge = p.downedBounceTick !== undefined ? Math.max(0, this.tick - p.downedBounceTick) : 999;
    return {
      actionId: sk?.id ?? null,
      rawTick,
      totalTicks: sk?.timeline.totalTicks ?? 0,
      hasHit: p.hasHitCurrentAction,
      basicComboStep: p.basicComboStep ?? 0,
      startZ: p.airZStartZ ?? 0,
      isBackstep: Boolean(p.backstep),
      isGunnerSlide: Boolean(sk?.isDashAttack && isGunnerSlideJob(p.classId)),
      guardActive: p.state === 'guard',
      guardTicks: p.guardTicks ?? 0,
      parryActive: parryAge <= GUARD_PARRY_HITSTOP_TICKS_V34 + 6,
      parryAgeTicks: parryAge,
      downedBounceAgeTicks: bounceAge,
      hurtboxHeight: p.height,
    };
  }
  public queuedWeapon: WeaponDefinition | null = null;
  private preBufferedSkill: {
    skill: SkillDefinition;
    isCommand: boolean;
    discount?: CommandDiscount;
    expiresTick: number;
  } | null = null;
  private screenShakeTicks = 0;
  private screenShakeIntensity = 0;

  constructor(data: SimulationConfigData, seed = 20261209, public readonly weaponRules: WeaponRules = CURRENT_WEAPON_RULES,
    private readonly legacyV36Playback = false, v36CombatRevision?: import('./v36Combat').CombatRevisionV36) {
    this.data = data;
    this.technique=new ClassEffects(this.weaponRules>=14, this.weaponRules>=26, this.weaponRules>=36);
    this.rng = new TriStreamRNG(seed);
    this.inputParser = new CommandInputParser();
    this.inputParser.legacyV36Playback = legacyV36Playback;
    this.skillPrimitives.legacyV36Playback = legacyV36Playback;
    if (v36CombatRevision) this.skillPrimitives.combatRevision = v36CombatRevision;
    this.inputParser.preciseCommands = this.weaponRules >= 36 && this.skillPrimitives.revisedCasts;
    this.classPassives.stackRevision = this.skillPrimitives.legacyV36Playback ? 0 : this.skillPrimitives.combatRevision;
    this.v35ClassSystems.legacyV36Playback = legacyV36Playback;
    this.cancelGraph.legacyV36Playback = legacyV36Playback;
    this.classPack = this.resolvedDojoPack('weapon_master');
    this.weapon =
      data.weapons.find((w) => w.id === 'epic_wpn_balmung_85') ?? data.weapons[0];
    this.player = this.createPlayer(this.classPack);
    if (this.weaponRules >= 36) {
      this.cancelGraph.initPoolsForJob(this.player.classId);
    }
    this.enemy = this.createEnemy(data.targets[2] ?? data.targets[0]); // Default: Void Ferman
    this.dpsMetrics = this.createEmptyDpsMetrics(15);
  }

  private createPlayer(pack: ClassSkillPack): PlayerRuntime {
    return {
      x: 340,
      y: 390,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: 1,
      halfW: 22,
      halfY: 16,
      height: 96,
      classId: pack.classId,
      hp: pack.baseStats.maxHp,
      maxHp: pack.baseStats.maxHp,
      mp: pack.baseStats.maxMp,
      maxMp: pack.baseStats.maxMp,
      colorlessCubes: 999,
      state: 'idle',
      hitstopTicks: 0,
      hitstunTicks: 0,
      downedTicks: 0,
      quickReboundTicks: 0,
      quickReboundRecoveryTicks: 0,
      invulnTicks: 0,
      activeSkill: null,
      skillTick: 0,
      skillRawTotalTicks: 0,
      skillEffectiveTotalTicks: 0,
      firedHitIndices: new Set(),
      hasHitCurrentAction: false,
      lastCommandDiscount: null,
      cooldowns: {},
      buffs: [],
      lastHitEnemyTick: -999,
      comboCount: 0,
      comboTimerTicks: 0,
      activeHitboxes: [],
      statuses: [],
    };
  }

  private createEnemy(def: TargetDefinition): EnemyRuntime {
    return {
      def,
      race: def.race,
      x: 820,
      y: 390,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: -1,
      hp: def.maxHp,
      maxHp: def.maxHp,
      state: 'idle',
      hitstopTicks: 0,
      hitstunTicks: 0,
      downedTicks: 0,
      quickReboundTicks: 0,
      invulnTicks: 0,
      toughness: createToughnessState(
        def.toughnessMax,
        def.groggyDurationSec,
        def.groggyRefillLockSec,
        def.berserkThreshold
      ),
      statuses: [],
      comboDamageTaken: 0,
      standingComboDamage: 0,
      airHitsAfterCap: 0,
      floatingImmunityTicks: 0,
      aiState: 'idle',
      aiTick: 0,
      aiCooldownTicks: 75,
      aiMoveId: 'none',
      aiHitAlreadyLanded: false,
      activeHitboxes: [],
      statusBuildup: createBossStatusBuildupStateV34(),
      ccDiminish: {},
      aiConfusedWhiff: false,
    };
  }

  private createEmptyDpsMetrics(durationSec: number): DojoDpsMetrics {
    return {
      active: false,
      durationSec,
      elapsedTicks: 0,
      totalDamage: 0,
      dps: 0,
      hitCount: 0,
      critCount: 0,
      counterCount: 0,
      backAttackCount: 0,
      groggyBreaks: 0,
      commandCasts: 0,
      maxCombo: 0,
      lastBreakdown: null,
    };
  }

  // --- Dojo Control API ---

  public switchClass(classId: ClassId): void {
    this.mentor=undefined;
    this.control.clear();
    this.discipline.reset();
    this.technique.clear();
    this.professionActions.resetAll();
    this.drill=undefined;
    this.preBufferedSkill=null;
    this.voyageCharge.reset();
    this.phrase.clear();
    this.legacyRunners.length=0;
    this.meteors.clear();
    this.bladeContact.clear();
    this.queuedWeapon = null;
    this.kunChakraWindowUntil = 0;
    this.skillPrimitives.discardBloodSword(this.player.buffs);
    this.skillPrimitives.clearForRoomTransition(this.buildSkillPrimitiveAdapter());
    this.v35ClassSystems.reset();
    this.cancelGraph.reset(classId);
    this.transformBar.reset();
    this.classPassives.reset();
    this.v36ActiveTransformSlots = null;
    this.v36TransformSlotOverrides = null;
    this.v36DarkKnightChainBindings =
      this.weaponRules >= 36 && classId === 'dark_knight'
        ? this.cancelGraph.getActiveDarkKnightChainBindings('dark_knight')
        : [];
    this.v36ActiveCastAbsorbsLegacyExtraHit = false;
    this.v36ActiveCastAppliedPatchIds.clear();
    this.v35SuperArmorUntilTick = 0;
    this.stPowerFistArmorUntilTick = 0;
    this.stPowerFistArmorIcdUntilTick = 0;
    this.v35PrevSpaceHeld = false;
    this.v35PrevSkillZHeld = false;
    this.v35PrevQuickSlots = {};
    this.v36ActiveCastInputSource = null;
    this.v36PendingSecondaryTriggers = [];
    this.v36AirCastCounts = {};
    this.v36AirHoverRemainingTicks = 0;
    this.v36AirHoverGravityMult = 1.0;
    this.v36TransformCooldowns = {};
    this.roomHealUsedHp = 0;
    this.v36VoyageGuaranteedCritUntilTick = -1;
    this.v36VoyageDeathDefyCooldownUntilTick = -1;
    this.roomShieldAbsorbedHp = 0;
    this.lifeFountainUsedInRun = 0;
    this.playerShieldHp = 0;
    this.playerShieldTicks = 0;
    this.playerShieldGrantsSuperArmor = false;
    this.v36SlowHealRemainingTicks = 0;
    this.v36SlowHealNextPulseTick = 0;
    this.v36SlowHealStacks = 0;
    this.v36SlowHealBuffUntilTick = -1;
    this.v36HealingWindRemainingTicks = 0;
    this.v36HealingWindNextPulseTick = 0;
    this.activeHotbarPage = 0;
    this.prevHotbarPageToggle = false;
    this.primitiveCastSkills.clear();
    this.primitiveSuperArmorActive = false;
    this.classPack = this.resolvedDojoPack(classId);
    this.v36ActiveCastInputSource = null;
    this.v36PendingSecondaryTriggers = [];
    this.v36AirCastCounts = {};
    this.v36AirHoverRemainingTicks = 0;
    this.v36AirHoverGravityMult = 1.0;
    this.weapon = resolveWeaponForClass(this.data, classId, this.weapon);
    const prevX = this.player.x;
    const prevY = this.player.y;
    this.player = this.createPlayer(this.classPack);
    this.player.x = prevX;
    this.player.y = prevY;
    this.pendingEchoes = [];
    this.hitstopInput.clear();
    this.actionBuffer.clear();
    this.inputParser.reset();
  }

  public equipWeapon(weaponId: string): boolean {
    const found = this.data.weapons.find((w) => w.id === weaponId);
    if (!found) return false;
    if (found.requiresLightsabreMastery && !this.classPack.canUseLightsabre) {
      return false;
    }
    if (found.id === this.weapon.id) {
      this.queuedWeapon = null;
      return true;
    }
    this.queuedWeapon = found;
    this.applyQueuedWeapon();
    return true;
  }

  private applyQueuedWeapon(): void {
    if (this.queuedWeapon && this.player.hitstopTicks <= 0 &&
        (this.player.state !== 'skill' || this.skillPrimitives.finishSwordDance(this.queuedWeapon.weaponSubType))) {
      if (this.weapon.id !== this.queuedWeapon.id) {
        this.bladeContact.clear();
        this.kunChakraWindowUntil = 0;
      }
      this.weapon = this.queuedWeapon;
      this.queuedWeapon = null;
    }
  }

  /** Changing the paired weapon leaves the target, lane and current attack intact. */
  public startHandDrill(drill:HandDrill, reaction?:'light'|'anchor'):void {
    const setup=HAND_DRILLS[drill];
    this.switchClass(setup.job);
    this.resetDojo();
    this.spawnTarget(reaction==='light'?'dojo_goblin_light':'dojo_void_ferman');
    this.aiAttackEnabled=reaction==='anchor';
    this.emptyQuickSlots.delete('A');
    this.preBufferedSkill=null;
    this.equipWeapon(setup.weapons[reaction==='anchor'?1:0]);
    this.player.x=495;this.player.y=405;this.player.facing=1;
    this.enemy.x=reaction==='light'?556:reaction==='anchor'?577:drill==='pistols'?734:599;
    this.enemy.y=393;this.enemy.facing=-1;
  }

  public cycleDrillWeapon():boolean {
    const pair=Object.values(HAND_DRILLS).find(d=>d.job===this.player.classId);
    if(!pair||this.paused)return false;
    const current=this.queuedWeapon?.id??this.weapon.id;
    if(!pair.weapons.some(id=>id===current))return false;
    return this.equipWeapon(current===pair.weapons[0]?pair.weapons[1]:pair.weapons[0]);
  }

  public startCastingPractice(sub: 'staff'|'rod'|'totem'|'cross'): void {
    const item=this.data.weapons.find((w)=>w.weaponSubType===sub);
    if(!item)return;
    this.switchClass(sub==='staff'||sub==='rod'?'elementalist':'crusader');
    this.resetDojo();
    this.spawnTarget('dojo_void_ferman');
    this.aiAttackEnabled=false;
    this.equipWeapon(item.id);
    this.player.x=475;this.player.y=396;this.player.facing=1;
    this.enemy.x=568;this.enemy.y=396;this.enemy.facing=-1;
  }

  public startAwakeningDrill(job: AwakeningDrill): void {
    this.switchClass(job);
    this.resetDojo();
    this.spawnTarget('dojo_void_ferman');
    this.aiAttackEnabled = false;
    this.emptyQuickSlots.delete('R');
    this.preBufferedSkill = null;
    this.equipWeapon(AWAKENING_DRILLS[job].weapon);
    this.player.x = 480;
    this.player.y = 410;
    this.player.facing = 1;
    this.enemy.x = job === 'striker' && this.weaponRules >= 7 ? 600 : 724;
    this.enemy.y = 399;
    this.enemy.facing = -1;
  }

  public prepareAwakening(job: ClassId, slot: 'R'|'T'|'Y', miss=false): void {
    if (slot==='R' && Object.hasOwn(AWAKENING_DRILLS,job)) {
      this.startAwakeningDrill(job as AwakeningDrill);
    } else {
      this.switchClass(job);
      this.resetDojo();
      this.spawnTarget('dojo_void_ferman');
      this.aiAttackEnabled=false;
      this.preBufferedSkill=null;
      this.emptyQuickSlots.delete(slot);
      Object.assign(this.player,{x:460,y:408,facing:1});
      const distance=job==='rogue' && slot==='Y'?165:118;
      Object.assign(this.enemy,{x:this.player.x+distance,y:408,facing:-1});
    }
    if(miss) {this.player.x=135;this.enemy.x=1150;}
  }

  public spawnTarget(targetId: string): void {
    this.mentor=undefined;
    this.discipline.reset();
    this.technique.clear();
    this.professionActions.resetAll();
    this.drill=undefined;
    this.voyageCharge.reset();
    this.phrase.clear();
    const def = this.data.targets.find((t) => t.id === targetId);
    if (!def) return;
    if (this.player.tempestRoute || this.player.gauntletScale!==undefined) {
      this.player.tempestRoute=undefined;
      this.player.gauntletScale=undefined;
      this.player.activeSkill=null;
      this.player.state='idle';
    }
    this.legacyRunners.length=0;
    this.meteors.clear();
    this.bladeContact.clear();
    this.enemy = this.createEnemy(def);
    this.telegraphs = [];
    this.pendingEchoes = [];
    this.clearWarpGrabState();
    this.pendingBerserkPushes = [];
    this.castStatusOnceTargets.clear();
    this.skillPrimitives.discardBloodSword(this.player.buffs);
    this.skillPrimitives.clearForRoomTransition(this.buildSkillPrimitiveAdapter());
    this.v35ClassSystems.reset();
    this.cancelGraph.reset(this.player.classId);
    this.transformBar.reset();
    this.classPassives.reset();
    this.v36ActiveTransformSlots = null;
    this.v36TransformSlotOverrides = null;
    this.v36DarkKnightChainBindings =
      this.weaponRules >= 36 && this.player.classId === 'dark_knight' && !this.mentor
        ? this.cancelGraph.getActiveDarkKnightChainBindings('dark_knight')
        : [];
    this.v36ActiveCastAbsorbsLegacyExtraHit = false;
    this.v36ActiveCastAppliedPatchIds.clear();
    this.v35SuperArmorUntilTick = 0;
    this.stPowerFistArmorUntilTick = 0;
    this.stPowerFistArmorIcdUntilTick = 0;
    this.player.downedBounceTick = undefined;
    this.primitiveCastSkills.clear();
    this.primitiveSuperArmorActive = false;
  }

  public setTargetRace(race: RaceTag): void {
    this.enemy.race = race;
  }

  public toggleAccessory(accessoryId: string): void {
    if (this.enabledAccessories.has(accessoryId)) {
      this.enabledAccessories.delete(accessoryId);
    } else {
      this.enabledAccessories.add(accessoryId);
    }
  }

  public get usesPresetSlots(): boolean {
    return this.weaponRules >= 36 && Boolean(this.v36HotbarLayoutOverride ||
      this.v36ProfileHotbarPages?.[this.player.classId]?.[this.v36ProfilePresetIndex]);
  }

  public setEmptyQuickSlotCount(count: number): void {
    const slotOrder = ['A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E', 'R', 'T', 'Y'];
    this.emptyQuickSlots.clear();
    const clamped = clamp(count, 0, slotOrder.length);
    for (let i = 0; i < clamped; i++) {
      this.emptyQuickSlots.add(slotOrder[i]);
    }
  }

  public resetDojo(): void {
    this.mentor?.reset();
    this.control.clear();
    this.discipline.reset();
    this.technique.clear();
    this.professionActions.resetAll();
    this.drill?.reset();
    this.preBufferedSkill=null;
    this.hitstopInput.clear();
    this.actionBuffer.clear();
    this.inputParser.reset();
    this.voyageCharge.reset();
    this.phrase.clear();
    this.legacyRunners.length=0;
    this.meteors.clear();
    this.bladeContact.clear();
    this.skillPrimitives.discardBloodSword(this.player.buffs);
    this.skillPrimitives.clearForRoomTransition(this.buildSkillPrimitiveAdapter());
    this.v35ClassSystems.reset();
    this.cancelGraph.reset(this.player.classId);
    this.transformBar.reset();
    this.classPassives.reset();
    this.v36ActiveTransformSlots = null;
    this.v36TransformSlotOverrides = null;
    this.v36DarkKnightChainBindings =
      this.weaponRules >= 36 && this.player.classId === 'dark_knight' && !this.mentor
        ? this.cancelGraph.getActiveDarkKnightChainBindings('dark_knight')
        : [];
    this.v36ActiveCastAbsorbsLegacyExtraHit = false;
    this.v36ActiveCastAppliedPatchIds.clear();
    this.v35SuperArmorUntilTick = 0;
    this.stPowerFistArmorUntilTick = 0;
    this.stPowerFistArmorIcdUntilTick = 0;
    this.v35PrevSpaceHeld = false;
    this.v35PrevSkillZHeld = false;
    this.v35PrevQuickSlots = {};
    this.v36ActiveCastInputSource = null;
    this.v36PendingSecondaryTriggers = [];
    this.v36AirCastCounts = {};
    this.v36AirHoverRemainingTicks = 0;
    this.v36AirHoverGravityMult = 1.0;
    this.v36TransformCooldowns = {};
    this.roomHealUsedHp = 0;
    this.v36VoyageGuaranteedCritUntilTick = -1;
    this.v36VoyageDeathDefyCooldownUntilTick = -1;
    this.roomShieldAbsorbedHp = 0;
    this.lifeFountainUsedInRun = 0;
    this.playerShieldHp = 0;
    this.playerShieldTicks = 0;
    this.playerShieldGrantsSuperArmor = false;
    this.v36SlowHealRemainingTicks = 0;
    this.v36SlowHealNextPulseTick = 0;
    this.v36SlowHealStacks = 0;
    this.v36SlowHealBuffUntilTick = -1;
    this.v36HealingWindRemainingTicks = 0;
    this.v36HealingWindNextPulseTick = 0;
    this.activeHotbarPage = 0;
    this.prevHotbarPageToggle = false;
    this.primitiveCastSkills.clear();
    this.primitiveSuperArmorActive = false;
    this.player.hp = this.player.maxHp;
    this.player.mp = this.player.maxMp;
    this.player.cooldowns = {};
    this.player.buffs=this.player.buffs.filter(b=>!b.id.startsWith('form:'));
    this.player.statuses = [];
    this.kunChakraWindowUntil = 0;
    this.player.comboCount = 0;
    this.player.comboTimerTicks = 0;
    this.player.backstep=undefined;
    this.player.height = PLAYER_STAND_HEIGHT;
    this.player.backstepTicks = 0;
    this.player.backstepCutUsed = false;
    this.player.backstepCdTicks = 0;
    this.player.landingRecoveryTicks = 0;
    this.player.landingRecoveryFromBackstep = false;
    this.player.dashGraceTicks = 0;
    this.player.dashSlideVx = 0;
    this.player.airAttackCount = 0;
    this.player.airHoverUsed = 0;
    this.player.airZUsed = false;
    this.player.airZStartZ = 0;
    this.player.airZStompCount = 0;
    this.player.airZLandingTriggered = false;
    this.player.airZShotLiftedIndices = undefined;
    this.player.basicComboStep = 0;
    this.player.basicComboResetTick = -1;
    this.player.quickReboundCdTicks = 0;
    this.player.quickReboundRecoveryTicks = 0;
    this.player.guardTicks = 0;
    this.player.guardRecoveryTicks = 0;
    this.player.guardBlockStunTicks = 0;
    this.player.guardRequiresRelease = false;
    this.player.lastParryTick = undefined;
    this.player.parryCounterUntilTick = undefined;
    this.player.downedBounceTick = undefined;
    this.player.leapBuffTicks = 0;
    this.player.leapCooldownTicks = 0;
    this.player.monkStance = 'none';
    this.player.monkStanceTicks = 0;
    this.player.pendingMonkStance = undefined;
    this.player.state = 'idle';
    this.player.activeSkill = null;
    this.player.tempestRoute=undefined;
    this.player.gauntletScale=undefined;
    this.player.x = 340;
    this.player.y = 390;
    this.player.z = 0;
    this.player.facing = 1;
    this.enemy = this.createEnemy(this.enemy.def);
    this.floatingNumbers = [];
    this.telegraphs = [];
    this.pendingEchoes = [];
    this.clearWarpGrabState();
    this.pendingBerserkPushes = [];
    this.castStatusOnceTargets.clear();
    this.playerCcImmunityUntil = {};
    this.statusCleanseImmunityUntil = 0;
    this.worldToyStock = 3;
    this.worldToyCooldownTicks = 0;
    this.prevPlayerDirMask = 0;
    this.playerLastShatterTick = undefined;
    this.dpsMetrics = this.createEmptyDpsMetrics(this.dpsMetrics.durationSec);
  }

  public startDpsTimer(durationSec = 15): void {
    this.drill?.reset();
    this.enemy.hp = this.enemy.maxHp;
    this.enemy.toughness = createToughnessState(
      this.enemy.def.toughnessMax,
      this.enemy.def.groggyDurationSec,
      this.enemy.def.groggyRefillLockSec,
      this.enemy.def.berserkThreshold
    );
    this.enemy.statuses = [];
    this.enemy.statusBuildup = createBossStatusBuildupStateV34();
    this.enemy.ccDiminish = {};
    this.enemy.lastShatterTick = undefined;
    this.enemy.aiConfusedWhiff = false;
    this.player.cooldowns = {};
    this.dpsMetrics = {
      ...this.createEmptyDpsMetrics(durationSec),
      active: true,
    };
  }

  public setPaused(paused: boolean, reason: string | null = null): void {
    this.paused = paused;
    this.pauseReason = paused ? reason : null;
  }

  public getScreenShake(): { ticks: number; intensity: number } {
    return { ticks: this.screenShakeTicks, intensity: this.screenShakeIntensity };
  }

  // --- Computed Stats ---

  public getEffectiveAttackSpeedPct(): number {
    let total = this.weapon.attackSpeedPct;
    for (const b of this.player.buffs) total += b.attackSpeedPct;
    // Berserker Blood Awakening low-HP bonus (up to +30% AS at <= 25% HP)
    if (this.player.classId === 'berserker') {
      if (this.weaponRules >= 26) {
        total += computeBerserkerAwakening(this.player.hp, this.player.maxHp).attackSpeedBonusPct;
      } else {
        const missingRatio = clamp(1 - this.player.hp / this.player.maxHp, 0, 0.75);
        total += Math.round((missingRatio / 0.75) * 30);
      }
    }
    if (this.weaponRules >= 35) {
      total += this.v35ClassSystems.getVagabondQiBonuses(this.player.classId, this.weaponRules).attackSpeedPct;
    }
    if (this.weaponRules >= 36) {
      total += this.skillPrimitives.collectActiveAuraModsV36(
        this.player.x,
        this.player.y,
        this.enemy.x,
        this.enemy.y,
      ).atkSpdPct;
    }
    return total;
  }

  public getEffectiveMoveSpeedPct(): number {
    let total = 0;
    for (const b of this.player.buffs) total += b.moveSpeedPct;
    if (this.player.classId === 'berserker') {
      if (this.weaponRules >= 26) {
        total += computeBerserkerAwakening(this.player.hp, this.player.maxHp).moveSpeedBonusPct;
      } else {
        const missingRatio = clamp(1 - this.player.hp / this.player.maxHp, 0, 0.75);
        total += Math.round((missingRatio / 0.75) * 25);
      }
    }
    if (this.weaponRules >= 36) {
      total += this.skillPrimitives.collectActiveAuraModsV36(
        this.player.x,
        this.player.y,
        this.enemy.x,
        this.enemy.y,
      ).moveSpdPct;
    }
    return total;
  }

  public getEffectiveStr(): number {
    let str = this.classPack.baseStats.str + this.weapon.baseStats.str;
    for (const b of this.player.buffs) str += b.strBonus;
    return str;
  }

  /** V36 (WS-0 #2/#14): Read-only effective raw INT matching exact Dojo damage formula. */
  public getEffectiveInt(): number {
    if (this.weaponRules >= 36) {
      const buffInt = this.player.buffs.reduce((sum, b) => sum + (b.intBonus ?? b.strBonus), 0);
      if (magicSchoolForRules(this.player.classId, this.weaponRules)) {
        return voyageIntellect(
          this.classPack.baseStats.int,
          85,
          this.weapon.baseStats.int,
          buffInt + this.technique.intellect(this.player),
        );
      }
      return (
        this.classPack.baseStats.int +
        this.weapon.baseStats.int +
        buffInt +
        this.technique.intellect(this.player)
      );
    }
    return this.weaponRules >= 13 && magicSchool(this.player.classId)
      ? voyageIntellect(
          this.classPack.baseStats.int,
          85,
          this.weapon.baseStats.int,
          this.player.buffs.reduce((sum, b) => sum + b.strBonus, 0),
        )
      : this.classPack.baseStats.int +
        this.weapon.baseStats.int +
        this.technique.intellect(this.player);
  }

  public getActiveElements(): ElementType[] {
    const elems = new Set<ElementType>();
    if (this.weapon.innateElement) elems.add(this.weapon.innateElement);
    if (this.crystalElement) elems.add(this.crystalElement);
    return Array.from(elems);
  }

  public getStyleRank(): 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS' {
    const score =
      this.player.comboCount * 3 +
      this.dpsMetrics.counterCount * 12 +
      this.dpsMetrics.backAttackCount * 8 +
      this.dpsMetrics.groggyBreaks * 25;
    if (score >= 95) return 'SSS';
    if (score >= 65) return 'SS';
    if (score >= 40) return 'S';
    if (score >= 22) return 'A';
    if (score >= 10) return 'B';
    return 'C';
  }

  public getFrameTimeline(): FrameTimelineSnapshot {
    const p = this.player;
    const skill = p.activeSkill;
    const inCancelWindow=cancelOpen(p,this.weaponRules);
    return {
      tick: this.tick,
      actionName: skill ? skillName(skill) : p.state.toUpperCase(),
      state: p.state,
      currentTick: p.skillTick,
      totalTicks: Math.max(1, p.skillEffectiveTotalTicks),
      activeRanges: skill ? skill.timeline.hits.map((h) => h.activeTicks) : [],
      cancelWindow: cancelWindow(p,this.weaponRules),
      superArmorRange: skill?.timeline.superArmorTicks ?? null,
      invulnRange: skill?.timeline.invulnTicks ?? null,
      hitstopTicks: p.hitstopTicks,
      inCancelWindow,
      hasHitCurrentAction: p.hasHitCurrentAction,
      lastCommandBonusText: p.lastCommandDiscount?.label || null,
    };
  }

  // --- Main Fixed 60Hz Simulation Step ---

  public step(input: RawInputState): CombatEvent[] {
    this.events = [];
    if (this.paused) {
      return this.events;
    }

    this.applyQueuedWeapon();
    this.tick += 1;
    if(this.weaponRules>=13)this.discipline.tick(this.tick);
    if (this.screenShakeTicks > 0) this.screenShakeTicks -= 1;

    // 1. Update DPS timer
    if (this.dpsMetrics.active) {
      this.dpsMetrics.elapsedTicks += 1;
      const elapsedSec = this.dpsMetrics.elapsedTicks / FIXED_FPS;
      this.dpsMetrics.dps = elapsedSec > 0 ? Math.round(this.dpsMetrics.totalDamage / elapsedSec) : 0;
      if (this.dpsMetrics.elapsedTicks >= this.dpsMetrics.durationSec * FIXED_FPS) {
        this.dpsMetrics.active = false;
      }
    }

    // 2. Tick Player Cooldowns, Buffs & Combo Timer
    for (const [id, rem] of Object.entries(this.player.cooldowns)) {
      if (rem > 0) this.player.cooldowns[id] = rem - 1;
    }
    if (this.weaponRules >= 34) {
      if ((this.player.backstepCdTicks ?? 0) > 0) {
        this.player.backstepCdTicks = Math.max(0, (this.player.backstepCdTicks ?? 0) - 1);
      }
      if ((this.player.quickReboundCdTicks ?? 0) > 0) {
        this.player.quickReboundCdTicks = Math.max(0, (this.player.quickReboundCdTicks ?? 0) - 1);
      }
      if (!input.space) {
        this.player.guardRequiresRelease = false;
      }
    }
    if (this.weaponRules >= 35) {
      if ((this.player.leapBuffTicks ?? 0) > 0) {
        this.player.leapBuffTicks = Math.max(0, (this.player.leapBuffTicks ?? 0) - 1);
      }
      if ((this.player.leapCooldownTicks ?? 0) > 0) {
        this.player.leapCooldownTicks = Math.max(0, (this.player.leapCooldownTicks ?? 0) - 1);
      }
      if (this.worldToyCooldownTicks > 0) {
        this.worldToyCooldownTicks = Math.max(0, this.worldToyCooldownTicks - 1);
      }
      this.v35ClassSystems.stepTick(this.player.classId, this.weaponRules, this.player.buffs, this.tick);
      if (this.player.classId === 'kunoichi') {
        this.v35ClassSystems.syncKunoichiRuntime(
          this.skillPrimitives.getActiveChargeRatio(),
          this.skillPrimitives.getRecordedShadowSkillCount(),
          this.weaponRules,
        );
      }
    }
    for (let i = this.player.buffs.length - 1; i >= 0; i--) {
      this.player.buffs[i].remainingTicks -= 1;
      if (this.player.buffs[i].remainingTicks <= 0) {
        const expiredId = this.player.buffs[i].id;
        this.player.buffs.splice(i, 1);
        if (this.weaponRules >= 36 && expiredId === 'buff_spitfire') {
          this.professionActions.state.spitfireLoadedElem = null;
        }
      }
    }
    if (this.weaponRules >= 36) {
      for (const tk of Object.keys(this.v36TransformCooldowns)) {
        const rem = (this.v36TransformCooldowns[tk] ?? 0) - 1;
        if (rem <= 0) delete this.v36TransformCooldowns[tk];
        else this.v36TransformCooldowns[tk] = rem;
      }
      const cancelRegenMults = this.classPassives.getCancelPoolRegenMults({
        jobId: this.player.classId,
        weaponSubType: this.weapon.weaponSubType,
        awakeningTier: this.awakeningTier,
        weaponRules: this.weaponRules,
        includeAwakeningPassives: this.awakeningPassivesEnabledV36,
      });
      this.cancelGraph.stepTick(
        this.player.classId,
        this.weaponRules,
        cancelRegenMults,
        (sid) => this.classPack.skills.find((s) => s.id === sid)?.cooldownSec ?? 6,
      );
      const tfStep = this.transformBar.stepTick(this.player.buffs, this.weaponRules);
      if (tfStep.expiredTransformId && tfStep.autoFinisherSkill) {
        this.executeTransformFinisherSkillV36(tfStep.autoFinisherSkill);
      }
      if (tfStep.expiredTransformId) {
        this.syncV36HotbarDynamicOverlays();
      }
      this.classPassives.stepTick({
        jobId: this.player.classId,
        weaponSubType: this.weapon.weaponSubType,
        weaponRules: this.weaponRules,
        onAsuraSealRegen: () => {
          if (this.discipline.seals < 5) this.discipline.seals += 1;
        },
      });
      if (this.playerShieldTicks > 0) {
        this.playerShieldTicks -= 1;
        if (this.playerShieldTicks <= 0) {
          this.playerShieldHp = 0;
          this.playerShieldGrantsSuperArmor = false;
        }
      }
      if (this.v36SlowHealStacks > 0 && this.tick > this.v36SlowHealBuffUntilTick) {
        this.v36SlowHealStacks = 0;
      }
      if (this.v36SlowHealRemainingTicks > 0 && this.player.hp > 0) {
        this.v36SlowHealRemainingTicks -= 1;
        if (this.tick >= this.v36SlowHealNextPulseTick) {
          this.v36SlowHealNextPulseTick = this.tick + 30;
          this.applyV36RoomCappedHeal(Math.round(this.player.maxHp * 0.02), '渐愈');
        }
      }
      if (this.v36HealingWindRemainingTicks > 0 && this.player.hp > 0) {
        const windChannelActive =
          this.player.activeSkill?.id === 'crusader_healing_wind' &&
          this.skillPrimitives.isPlayerInsideActiveFieldV36(
            'crusader_healing_wind_dome',
            this.player.x,
            this.player.y,
          );
        if (!windChannelActive) {
          this.v36HealingWindRemainingTicks = 0;
          this.v36HealingWindNextPulseTick = 0;
          const bwIdx = this.player.buffs.findIndex((b) => b.id === 'buff_crusader_healing_wind');
          if (bwIdx >= 0) this.player.buffs.splice(bwIdx, 1);
        } else {
          this.v36HealingWindRemainingTicks -= 1;
          if (this.tick >= this.v36HealingWindNextPulseTick) {
            this.v36HealingWindNextPulseTick = this.tick + 30;
            this.applyV36RoomCappedHeal(Math.round(this.player.maxHp * 0.1), '回春之风');
            this.player.mp = Math.min(this.player.maxMp, this.player.mp + Math.round(this.player.maxMp * 0.06));
          }
        }
      }
    }
    if (this.player.comboTimerTicks > 0) {
      this.player.comboTimerTicks -= 1;
      if (this.player.comboTimerTicks <= 0) {
        this.player.comboCount = 0;
      }
    }
    // Passive MP regen in Dojo
    this.player.mp = Math.min(this.player.maxMp, this.player.mp + 25);

    // 3. Parse Input (20-tick ring buffer + longest prefix + dash)
    const isV34 = this.weaponRules >= 34;
    const isV35 = this.weaponRules >= 35;
    const isV36 = this.weaponRules >= 36;
    if (isV36) {
      this.v36CurrentStepConsumedKeys.clear();
      this.skillPrimitives.reserveCastControls(this.player.activeSkill,this.v36CurrentStepConsumedKeys);
      for (let i = this.v36PendingSecondaryTriggers.length - 1; i >= 0; i--) {
        if (this.tick > this.v36PendingSecondaryTriggers[i]!.expireTick) {
          this.v36PendingSecondaryTriggers.splice(i, 1);
        }
      }
      // P0-1: Same-tick hotbarPageToggle (bit 21) edge takes priority BEFORE hotbar resolution & cast parsing
      // unless active TransformBar locks hotbar page (e.g. Witch Furnace / Drill ride).
      const pageToggleDown = Boolean(input.hotbarPageToggle);
      if (pageToggleDown && !this.prevHotbarPageToggle) {
        const tfLocksPage = Boolean(
          this.transformBar.getActiveSpec(this.player.buffs, this.weaponRules)?.locksHotbarPage,
        );
        if (!tfLocksPage) {
          this.activeHotbarPage = this.activeHotbarPage === 0 ? 1 : 0;
        }
      }
      this.prevHotbarPageToggle = pageToggleDown;
    }
    const tickStartFacing = this.player.facing;
    const inMonkStanceV35 =
      isV35 &&
      Boolean(this.player.monkStance && this.player.monkStance !== 'none' && (this.player.monkStanceTicks ?? 0) > 0);
    const isAirborneForParser = isV34
      ? this.player.state === 'jump' ||
        (this.player.state === 'skill' &&
          (Boolean(this.player.activeSkill?.isAerial) ||
            (isV36 && this.player.z > 0)))
      : this.player.state === 'jump';
    const inDashOrGrace =
      (this.player.state === 'dash' && !inMonkStanceV35) || (this.player.dashGraceTicks ?? 0) > 0;
    // Hook point for Wave 2b/3 WS-C active primitive Space continuation priority.
    const primitiveSpaceActive = isV34 && this.skillPrimitives.isPrimitiveSpaceActive(this.weaponRules);
    this.lastStepInputDown = Boolean(input.down);
    if (this.player.classId === 'sable_mask') this.lastSinAspect = sinAspect(input);

    const lockedQuickSlotsForParser = isV36 ? new Set<string>() : this.emptyQuickSlots;
    const parserSkillsV36 = isV36
      ? this.classPack.skills.filter((s) => isSkillCastableBySpV36(this.training?.book, s, this.weaponRules))
      : this.classPack.skills;

    const intent = this.inputParser.step(
      this.tick,
      input,
      tickStartFacing,
      parserSkillsV36,
      lockedQuickSlotsForParser,
      this.weaponRules >= 18,
      this.weaponRules >= 24
        ? {
            airborne: isAirborneForParser,
            ground: isAirborneForParser
              ? undefined
              : groundAction(this.player.classId, parserSkillsV36, 85, this.weaponRules),
            ...(isV34
              ? {
                  v34: true,
                  isBackstep: Boolean(this.player.backstep),
                  inDashOrGrace,
                  primitiveSpaceActive,
                }
              : {}),
            ...(isV35
              ? {
                  v35: true,
                  lockedManualSkills: this.lockedManualSkills.size > 0 ? this.lockedManualSkills : undefined,
                  isMonkV35: this.player.classId === 'monk',
                }
              : {}),
            ...(isV36
              ? {
                  v36: true,
                  activeHotbarPage: this.activeHotbarPage,
                  resolveHotbar: () => this.getActiveHotbarSlotsV36(),
                  playerZ: this.player.z,
                  airCastCounts: this.v36AirCastCounts,
                  activeBuffIds: new Set(this.player.buffs.map((b) => b.id)),
                  consumedPhysicalKeys: this.v36CurrentStepConsumedKeys,
                  resolveAirCastSpec: (s) => resolveEffectiveAirCastSpec(s, s.formSpec, this.weaponRules, this.skillPrimitives.revisedCasts) ?? undefined,
                }
              : {}),
          }
        : undefined
    );
    this.v36CurrentStepIntent = isV36 ? intent : undefined;
    if (this.weaponRules >= 18 && this.player.state === 'downed' && input.jump) {
      this.preBufferedSkill = null;
      if (isV34) this.actionBuffer.clear();
      intent.type = 'jump';
    }

    const actionInput =
      this.weaponRules >= 20
        ? this.hitstopInput.read(this.player, intent, input, this.weaponRules)
        : input;

    if (isV34) {
      // V34 (WS-B B0.4): Unified 6-tick single-slot ActionInputBuffer (replaces preBufferedSkill; pauses aging in hitstop)
      this.preBufferedSkill = null;
      this.actionBuffer.tickAging(this.player.hitstopTicks > 0);
      const p = this.player;
      const inHardCc = Boolean(
        p.statuses?.some(
          (s) =>
            s.remainingTicks > 0 &&
            (s.type === 'petrify' || s.type === 'freeze' || s.type === 'stun' || s.type === 'sleep')
        )
      );
      const bufferBlocked =
        inHardCc ||
        inMonkStanceV35 ||
        p.state === 'downed' ||
        p.state === 'quick_rebound' ||
        p.state === 'hitstun' ||
        p.state === 'airborne' ||
        p.quickReboundRecoveryTicks > QUICK_REBOUND_BUFFER_OPEN_REMAINING_V34;

      if (bufferBlocked) {
        if (
          inMonkStanceV35 ||
          p.state === 'quick_rebound' ||
          p.quickReboundRecoveryTicks > QUICK_REBOUND_BUFFER_OPEN_REMAINING_V34
        ) {
          this.actionBuffer.clear();
        }
      } else {
        const dir = { left: input.left, right: input.right, up: input.up, down: input.down };
        const sourceId = p.activeSkill?.id ?? p.state;
        const isBusy =
          p.hitstopTicks > 0 ||
          p.state === 'skill' ||
          p.quickReboundRecoveryTicks > 0 ||
          (p.landingRecoveryTicks ?? 0) > 0 ||
          (p.guardRecoveryTicks ?? 0) > 0 ||
          (p.guardBlockStunTicks ?? 0) > 0;
        const isBackstepRequest = intent.type === 'jump' && actionInput.down && !actionInput.up;

        if (isBackstepRequest) {
          const allowOfferBackstep =
            (p.state !== 'skill' && ((p.backstepCdTicks ?? 0) <= 0 || isBusy)) ||
            canForceBackstepCancelV34(p, this.weaponRules) ||
            (p.hitstopTicks > 0 && p.hasHitCurrentAction);
          if (allowOfferBackstep) {
            this.actionBuffer.offer({
              kind: 'backstep',
              isCommand: false,
              rawButton: 'C',
              dir,
              sourceActionId: sourceId,
            });
          }
        } else if ((intent.type === 'skill_command' || intent.type === 'skill_quickslot') && intent.skill) {
          this.actionBuffer.offer({
            kind: intent.type,
            skill: intent.skill,
            isCommand: intent.type === 'skill_command',
            discount: intent.commandDiscount,
            rawButton: intent.inputSource?.physicalKey ?? intent.skill.slotKey,
            dir,
            sourceActionId: sourceId,
            ...(isV36 && intent.inputSource ? { inputSource: intent.inputSource } : {}),
          });
        } else if (intent.type === 'guard' && !p.guardRequiresRelease && p.state !== 'guard') {
          this.actionBuffer.offer({
            kind: 'guard',
            isCommand: false,
            rawButton: 'Space',
            dir,
            sourceActionId: sourceId,
          });
        } else if (intent.type === 'dash_attack' && (inDashOrGrace || intent.dashDirection !== 0)) {
          this.actionBuffer.offer({
            kind: 'derived_dash_attack',
            isCommand: false,
            rawButton: 'X',
            dir,
            sourceActionId: sourceId,
          });
        } else if (intent.type === 'backstep_attack' && p.hitstopTicks > 0) {
          this.actionBuffer.offer({
            kind: 'derived_backstep_attack',
            isCommand: false,
            rawButton: 'X',
            dir,
            sourceActionId: sourceId,
          });
        } else if (intent.type === 'air_z' && p.hitstopTicks > 0) {
          this.actionBuffer.offer({
            kind: 'derived_air_z',
            isCommand: false,
            rawButton: 'Z',
            dir,
            sourceActionId: sourceId,
          });
        } else if ((intent.type === 'basic_attack' || intent.type === 'air_attack') && intent.edges?.attack && isBusy) {
          this.actionBuffer.offer({
            kind: 'basic_attack',
            isCommand: false,
            rawButton: 'X',
            dir,
            sourceActionId: sourceId,
          });
        } else if (intent.type === 'jump' && intent.edges?.jump && isBusy) {
          this.actionBuffer.offer({
            kind: 'jump',
            isCommand: false,
            rawButton: 'C',
            dir,
            sourceActionId: sourceId,
          });
        }
      }
    } else {
      if (this.weaponRules >= 20 && this.player.hitstopTicks > 0 && this.preBufferedSkill)
        this.preBufferedSkill.expiresTick++;
      if (intent.type === 'skill_command' || intent.type === 'skill_quickslot') {
        if (intent.skill) {
          this.preBufferedSkill = {
            skill: intent.skill,
            isCommand: intent.type === 'skill_command',
            discount: intent.commandDiscount,
            expiresTick:
              this.tick +
              PRE_INPUT_BUFFER_TICKS +
              (this.weaponRules >= 20 && this.player.hitstopTicks > 0 ? 1 : 0),
          };
        }
      } else if (this.preBufferedSkill && this.tick > this.preBufferedSkill.expiresTick) {
        this.preBufferedSkill = null;
      }
    }

    // 4. Advance Player (respecting local Hitstop freeze)
    if(this.weaponRules>=13)this.control.read(this.player,input);
    if (this.player.hitstopTicks > 0) {
      if (this.weaponRules >= 27) this.professionActions.onHitstopTick(input, this.tick);
      if (isV34) this.skillPrimitives.onHitstopTick(input,isV36?intent:undefined,this.tick);
      if (isV35 && this.player.classId === 'monk' && (intent.type === 'monk_ducking' || intent.type === 'monk_swaying')) {
        this.player.pendingMonkStance = intent.type === 'monk_ducking' ? 'ducking' : 'swaying';
      }
      this.player.hitstopTicks -= 1;
    } else {
      const profInput =
        this.weaponRules >= 27
          ? this.professionActions.sampleEdges(input).effectiveInput
          : actionInput;
      if (isV34) this.skillPrimitives.sampleEdges(input);
      let stepIntent = intent;
      if (isV36) {
        // WS-2 §5.1 Step 3: Off-hand SecondaryTriggerSpec channel BEFORE stepPlayer (single-edge single-consumption)
        const secRes = this.skillPrimitives.stepSecondaryTriggers(
          this.buildSkillPrimitiveAdapter(),
          input,
          intent,
          this.v36CurrentStepConsumedKeys,
        );
        if (secRes.triggered) {
          if (secRes.consumedInput || secRes.interruptActiveAction) {
            this.actionBuffer.clear();
            this.preBufferedSkill = null;
          }
          if (secRes.interruptActiveAction && this.player.state === 'skill') {
            this.skillPrimitives.endActiveCast(this.buildSkillPrimitiveAdapter());
            this.primitiveSuperArmorActive = false;
            this.player.activeSkill = null;
            this.player.skillTick = 0;
            this.player.hasHitCurrentAction = false;
            this.player.state = this.player.z > 0 ? 'jump' : 'idle';
          }
          if(secRes.bloodSlam){
            const base=this.classPack.skills.find(s=>s.id===BLOOD_AWAKENING);
            if(base){
              this.control.clear();
              this.control.areaScale=secRes.bloodSlam.area;
              this.castTick=this.tick;
              this.castStatusOnceTargets.clear();
              this.v36ActiveCastInputSource=null;
              this.hitstopInput.clear();
              beginBloodSlam(this.player,base,secRes.bloodSlam);
            }
          }
          if (
            (secRes.consumedInput || secRes.interruptActiveAction) &&
            (intent.type === 'skill_quickslot' || intent.type === 'skill_command')
          ) {
            const pk = intent.inputSource?.commandFinalButton ?? intent.inputSource?.physicalKey;
            if (!pk || this.v36CurrentStepConsumedKeys.has(pk)) {
              stepIntent = { ...intent, type: 'none', skill: undefined };
              this.v36CurrentStepIntent = stepIntent;
            }
          }
        }
      }
      this.stepPlayer(actionInput, stepIntent, profInput);
    }
    if (isV35) {
      this.v35PrevSpaceHeld = Boolean(input.space);
      this.v35PrevSkillZHeld = Boolean(input.skillZ);
      this.v35PrevQuickSlots = { ...input.quickSlots };
      if (this.player.classId === 'kunoichi') {
        this.v35ClassSystems.syncKunoichiRuntime(
          this.skillPrimitives.getActiveChargeRatio(),
          this.skillPrimitives.getRecordedShadowSkillCount(),
          this.weaponRules,
        );
      }
    }

    // 4.5. Step V34/V36 independent skill-form projectiles, fields, and Step 8 Six Paths replay queue
    if (isV34) {
      const primAdapter = this.buildSkillPrimitiveAdapter();
      this.skillPrimitives.stepProjectiles(primAdapter);
      this.skillPrimitives.stepFields(primAdapter);
      if (isV36) {
        this.skillPrimitives.stepShadowReplayQueue(primAdapter);
      }
    }

    // 5. Process Pending CP Talisman Echo Hits
    this.processPendingEchoes();
    if (this.weaponRules >= 36) {
      // WS-0 #2/#3: legacyRunners retired permanently under weaponRules >= 36 (length === 0).
    } else if(this.weaponRules>=13){
      if(this.legacyRunners.length)advanceDevices(this.legacyRunners,[this.enemy],this.player,this.tick,this.events,
        (_target,amount,label)=>{
          this.applyDirectDamageToEnemy(amount,'crit',label);
          if (this.weaponRules >= 26) {
            const devTough = applyToughnessDamage(this.enemy.toughness, {
              basePoiseDamage: 0,
              weaponPoiseFactor: 1,
              isGrabCannon: false,
              isCounter: false,
            });
            if (devTough.triggeredBerserkPush) this.enqueueBerserkPush(0);
          }
        },
        cast=>this.phrase.contact('mechanic',this.classPack.skills.find(s=>s.id==='mechanic_f')!,this.tick,cast,this.player),
        this.technique.enabled&&this.player.buffs.some(b=>b.id==='buff_mechanic'),
        WALKABLE_X_MAX,
        undefined,
        this.weaponRules);
    }else for (let i = this.legacyRunners.length - 1; i >= 0; i--) {
      const bot = this.legacyRunners[i];
      bot.remainingTicks--;
      if (bot.remainingTicks <= 0) {
        this.legacyRunners.splice(i, 1);
        continue;
      }
      if (!advanceRunner(bot, this.enemy, true)) continue;
      const damage = inRunnerBurst(bot, this.enemy) ? bot.damageValue : 0;
      if (damage) this.applyDirectDamageToEnemy(damage, 'crit', '巡蜂 自爆!');
      this.events.push({ tick: this.tick, type: 'runner_burst', x: bot.x, y: bot.y, z: 12, value: damage });
      this.legacyRunners.splice(i, 1);
    }
    this.technique.tick(this.player,[this.enemy],this.tick,this.events,(_,amount,label)=>this.applyDirectDamageToEnemy(amount,'white',label));
    if (this.weaponRules >= 27) {
      this.professionActions.stepDerivedCombat(this.buildProfessionCallbacksV27());
    }
    this.meteors.step(this.tick, this.events, meteor => {
      const e = this.enemy;
      if (!withinMeteor(meteor, e)) return 0;
      if (this.weaponRules >= 34) {
        const preHitFrozen = hasActiveStatus(e.statuses, 'freeze');
        const preHitFreezeRem =
          e.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
        const preHitBurn = snapshotActiveBurnV34(e.statuses);
        const burn = igniteMeteor(
          meteor,
          e.statuses,
          e.def.level,
          resolveEnemyStatusResistV34(
            e.def,
            'burn',
            resolveBrawlerStatusModifierV36(this.technique.statusModifier(e), this.player, e, this.weaponRules),
            e.statuses,
            this.weaponRules
          ),
          e.race,
          e.def.anchored,
          e.toughness.phase === 'groggy',
          this.rng.combat,
          true
        );
        this.applyDirectDamageToEnemy(meteor.damage, 'white', '天外陨石');
        const shatter = resolveFreezeShatterV34({
          preHitFrozen,
          preHitFreezeRemainingTicks: preHitFreezeRem,
          preHitBurn,
          statuses: e.statuses,
          appliedOutcomes: [
            {
              type: 'burn',
              applied: burn.applied,
              convertedToToughnessChip: burn.convertedToToughnessChip,
              tickDamage: burn.appliedTickDamage,
              durationTicks: burn.appliedDurationTicks,
            },
          ],
          selectedElement: 'fire',
          triggerHitDamage: meteor.damage,
          basePoiseDamage: 0,
          tick: this.tick,
          targetUid: 0,
          x: e.x,
          y: e.y,
          z: e.z + 60,
          sourceLabel: '天外陨石',
          lastShatterTick: e.lastShatterTick,
          isTargetAnchored: e.def.anchored,
          isTargetGroggy: e.toughness.phase === 'groggy',
        });
        if (shatter.triggered) {
          e.lastShatterTick = this.tick;
          if (shatter.shatterDamage > 0) {
            this.applyDirectDamageToEnemy(shatter.shatterDamage, 'status', shatter.displayName);
          }
          if (shatter.event) this.events.push(shatter.event);
          if (shatter.toughnessBonus > 0) {
            const mOut = applyToughnessDamage(e.toughness, {
              basePoiseDamage: 0,
              weaponPoiseFactor: 1,
              isGrabCannon: false,
              isCounter: false,
              weaknessStatusBonus: shatter.toughnessBonus,
            });
            if (mOut.triggeredBreak) {
              this.cancelBerserkPush(0);
              e.state = 'groggy';
              e.aiState = 'idle';
              e.aiMoveId = 'none';
              this.dpsMetrics.groggyBreaks += 1;
              this.events.push({ tick: this.tick, type: 'groggy_break', targetUid: 0, x: e.x, y: e.y, z: e.z + 70 });
            } else if (mOut.triggeredBerserkPush) {
              this.enqueueBerserkPush(0);
            }
          }
          if (shatter.splashRadiusPx > 0) {
            // Single-dummy Dojo uses the shared 120px neighbor filter (empty neighbor set).
            collectShatterSplashVictims(
              { uid: 0, x: e.x, y: e.y },
              [{ uid: 0, x: e.x, y: e.y, hp: e.hp, invulnTicks: e.invulnTicks }],
              shatter.splashRadiusPx
            );
          }
          return meteor.damage + shatter.shatterDamage;
        }
        return meteor.damage;
      }
      const burn = igniteMeteor(meteor, e.statuses, e.def.level, e.def.statusResist,
        e.race, e.def.anchored, e.toughness.phase === 'groggy', this.rng.combat);
      this.applyDirectDamageToEnemy(meteor.damage, 'white', '天外陨石');
      if (burn.shatterDamage) this.applyDirectDamageToEnemy(burn.shatterDamage, 'status', burn.displayName);
      return meteor.damage + burn.shatterDamage;
    });

    // 6. Advance Enemy (respecting local Hitstop freeze)
    if (this.enemy.hitstopTicks > 0) {
      this.enemy.hitstopTicks -= 1;
    } else {
      this.stepEnemy();
    }

    if (this.weaponRules >= 26) {
      this.stepBerserkPushes();
      if (this.player.statuses && this.player.statuses.length > 0) {
        const prevHardCc = new Set(
          this.player.statuses.filter((s) => HARD_CC_STATUSES.has(s.type) && s.remainingTicks > 0).map((s) => s.type)
        );
        const pPulses = tickStatuses(this.player.statuses, this.player.maxHp, false);
        for (const cc of prevHardCc) {
          if (!hasActiveStatus(this.player.statuses, cc)) {
            this.playerCcImmunityUntil[cc] = this.tick + PLAYER_CC_IMMUNITY_TICKS;
          }
        }
        for (const pulse of pPulses) {
          this.player.hp = Math.max(Math.floor(this.player.maxHp * 0.05), this.player.hp - pulse.damage);
        }
      }
    }

    // 7. Tick Enemy Toughness, V34 Boss Status Buildup/DR & DoT Status Abnormalities (always tick on global clock)
    tickToughnessState(this.enemy.toughness);
    if (this.weaponRules >= 34) {
      if (this.enemy.statusBuildup) tickBossStatusBuildupV34(this.enemy.statusBuildup);
      if (this.enemy.ccDiminish) pruneExpiredCcDiminishV34(this.enemy.ccDiminish, this.tick);
    }
    if (this.enemy.toughness.phase !== 'groggy' && this.enemy.state === 'groggy') {
      this.enemy.state = 'idle';
    }
    const statusPulses = tickStatuses(
      this.enemy.statuses,
      this.enemy.maxHp,
      this.enemy.def.tier === 'boss',
      this.weaponRules >= 34 ? this.tick : undefined
    );
    for (const pulse of statusPulses) {
      this.applyDirectDamageToEnemy(pulse.damage, 'status', pulse.displayName, {
        source: 'status',
        targetUid: 1,
        statusType: pulse.type,
      });
    }

    // 8. Prune old floating damage numbers (> 55 ticks)
    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      if (this.tick - this.floatingNumbers[i].createdTick > 55) {
        this.floatingNumbers.splice(i, 1);
      }
    }

    // Dojo infinite dummy safeguard: auto-refill dummy HP if killed outside DPS test
    if (this.enemy.hp <= 0) {
      this.bladeContact.clear();
      if(this.weaponRules>=36)this.skillPrimitives.forgetTargetMarks(0);
      this.enemy.lastImpact=undefined;
      this.enemy.hp = this.enemy.maxHp;
      this.enemy.statuses = [];
      if (this.weaponRules >= 34) {
        this.enemy.statusBuildup = createBossStatusBuildupStateV34();
        this.enemy.ccDiminish = {};
        this.enemy.lastShatterTick = undefined;
        this.enemy.aiConfusedWhiff = false;
      }
    }

    this.syncEnemyWarning();
    this.drill?.update(this,this.castTick);
    if(this.mentor?.job===this.player.classId && this.enemy.def.id==='dojo_void_ferman'){
      const primCharge = isV34 ? this.skillPrimitives.getCastChargeTicks(this.castTick) : 0;
      this.mentor.record(this.castTick,this.classPack.skills,this.events,this.control,this.weapon.weaponSubType,primCharge,this.weaponRules);
      this.mentor.finishStep(this,input.left||input.right);
    }
    return this.events;
  }

  private stepPlayer(
    input: RawInputState,
    intent: ReturnType<CommandInputParser['step']>,
    profInput: RawInputState = input
  ): void {
    const p = this.player;
    const isV34 = this.weaponRules >= 34;
    const isV35 = this.weaponRules >= 35;
    const isV36 = this.weaponRules >= 36;
    const queuedMonkStance = isV35 ? p.pendingMonkStance : undefined;
    p.pendingMonkStance = undefined;
    const requestedMonkStance: 'ducking' | 'swaying' | undefined = isV35
      ? intent.type === 'monk_ducking'
        ? 'ducking'
        : intent.type === 'monk_swaying'
          ? 'swaying'
          : queuedMonkStance
      : undefined;

    if (isV35 && this.handleV35InputShortcuts(input, intent)) {
      return;
    }
    if (isV36 && this.tryConsumeSecondaryTriggerV36(input, intent)) {
      return;
    }
    p.activeHitboxes = [];
    if (p.invulnTicks > 0) p.invulnTicks -= 1;

    // A. Quick Rebound State (受身蹲伏 invulnerability)
    if (p.state !== 'jump') p.backstep = undefined;
    if (p.state === 'quick_rebound') {
      p.quickReboundTicks += 1;
      if (!input.jump || p.quickReboundTicks >= QUICK_REBOUND_MAX_INVULN_TICKS) {
        p.quickReboundRecoveryTicks = isV34
          ? QUICK_REBOUND_RECOVERY_TICKS_V34
          : QUICK_REBOUND_RECOVERY_TICKS;
        p.invulnTicks = 0;
        p.state = 'idle';
        if (isV34) this.actionBuffer.clear();
      } else {
        p.invulnTicks = 2;
      }
      return;
    }

    if (p.quickReboundRecoveryTicks > 0) {
      p.quickReboundRecoveryTicks -= 1;
      return;
    }

    // B. Downed State -> 30-tick window to hold C (jump) for Quick Rebound!
    if (p.state === 'downed') {
      p.downedTicks += 1;
      const qrCdReady = !isV34 || (p.quickReboundCdTicks ?? 0) <= 0;
      if (input.jump && p.downedTicks <= QUICK_REBOUND_TRIGGER_WINDOW_TICKS && qrCdReady) {
        p.state = 'quick_rebound';
        p.quickReboundTicks = 0;
        p.invulnTicks = QUICK_REBOUND_MAX_INVULN_TICKS;
        if (isV35) p.downedBounceTick = undefined;
        if (isV34) {
          p.quickReboundCdTicks = QUICK_REBOUND_CD_PVE_V34;
          this.actionBuffer.clear();
        }
        this.events.push({
          tick: this.tick,
          type: 'quick_rebound',
          text: '受身蹲伏!',
          x: p.x,
          y: p.y,
          z: 0,
        });
        return;
      }
      if (p.downedTicks >= 36) {
        p.state = 'idle';
        p.invulnTicks = 18;
      }
      return;
    }

    // B1-05 & B2-07 & V34 (A-2 / A-7): Player hard-CC disables actions; V34 adds 5-key struggle + single airborne gravity step
    let suppressStruggleAttackEdge = false;
    if (this.weaponRules >= 26 && p.statuses) {
      if (isV34) {
        const struggle = applyPlayerStatusStruggleV34(
          p.statuses,
          this.playerCcImmunityUntil,
          input,
          this.prevPlayerDirMask,
          this.tick
        );
        this.prevPlayerDirMask = struggle.nextMask;
        suppressStruggleAttackEdge = struggle.consumedAttackEdge;
        if (
          suppressStruggleAttackEdge &&
          intent.type === 'skill_command' &&
          intent.skill?.command.includes('X')
        ) {
          this.preBufferedSkill = null;
          this.actionBuffer.clear();
        }
        if (struggle.emitStrugglePulse) {
          this.events.push({
            tick: this.tick,
            type: 'status_struggle_pulse',
            playerHit: true,
            x: p.x,
            y: p.y,
            z: p.z + 50,
            text: struggle.struggledType ?? undefined,
          });
        }
      } else {
        const dirMask = (input.left ? 1 : 0) | (input.right ? 2 : 0) | (input.up ? 4 : 0) | (input.down ? 8 : 0);
        const newEdges = dirMask & ~this.prevPlayerDirMask;
        this.prevPlayerDirMask = dirMask;
        if (newEdges !== 0 && hasActiveStatus(p.statuses, 'stun')) {
          const bits = ((newEdges & 1) ? 1 : 0) + ((newEdges & 2) ? 1 : 0) + ((newEdges & 4) ? 1 : 0) + ((newEdges & 8) ? 1 : 0);
          applyPlayerStunDirectionalRecovery(p.statuses, this.playerCcImmunityUntil, bits, this.tick);
        }
      }
      if (
        p.statuses.some(
          (s) =>
            s.remainingTicks > 0 &&
            (s.type === 'petrify' || s.type === 'freeze' || s.type === 'stun' || s.type === 'sleep')
        )
      ) {
        if (this.weaponRules >= 27) this.professionActions.onPlayerInterrupted();
        if (isV34) {
          this.clearV34TransientOnInterrupt();
          if (p.state === 'guard') p.state = 'idle';
        }
        if (p.state === 'skill' && p.invulnTicks <= 0) {
          p.activeSkill = null;
          this.clearWarpGrabState();
          p.state = (isV34 ? (p.z > 0 || p.vz > 0) : p.z > 0) ? 'jump' : 'idle';
        }
        if (isV34) {
          const frozenOrPetrified = p.statuses.some(
            (s) => s.remainingTicks > 0 && (s.type === 'freeze' || s.type === 'petrify')
          );
          stepHardCcAirborneGravityV34(p, frozenOrPetrified, WALKABLE_X_MAX, 1.0);
        }
        return;
      }
    }

    // C. Hitstun / Airborne
    if (p.state === 'hitstun' || p.state === 'airborne') {
      if (this.weaponRules >= 27) this.professionActions.onPlayerInterrupted();
      if (isV34) this.clearV34TransientOnInterrupt();
      p.x = clamp(p.x + p.vx * FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX);
      p.y = clamp(p.y + p.vy * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
      if (p.z > 0 || p.vz > 0) {
        p.z += p.vz * FIXED_DT;
        p.vz -= BASE_GRAVITY * FIXED_DT;
        if (p.z <= 0) {
          p.z = 0;
          p.vz = 0;
          p.vx = 0;
          p.vy = 0;
          p.state = 'downed';
          p.downedTicks = 0;
        }
      } else {
        p.hitstunTicks -= 1;
        if (p.hitstunTicks <= 0) {
          p.state = 'idle';
          p.vx = 0;
        }
      }
      return;
    }

    // V34 Guard block stun / guard release recovery / active guard hold
    if (isV34) {
      if ((p.guardBlockStunTicks ?? 0) > 0) {
        p.guardBlockStunTicks = (p.guardBlockStunTicks ?? 0) - 1;
        if (p.guardBlockStunTicks <= 0 && p.state === 'guard' && !input.space) {
          p.state = 'idle';
          p.guardTicks = 0;
          p.guardRecoveryTicks = GUARD_RELEASE_RECOVERY_TICKS_V34;
        }
        return;
      }
      if ((p.guardRecoveryTicks ?? 0) > 0) {
        p.guardRecoveryTicks = (p.guardRecoveryTicks ?? 0) - 1;
        return;
      }
      if (p.state === 'guard') {
        const curGuard = p.guardTicks ?? 0;
        if (!input.space || curGuard >= GUARD_MAX_TICKS_V34) {
          p.state = 'idle';
          p.guardTicks = 0;
          p.guardRecoveryTicks = GUARD_RELEASE_RECOVERY_TICKS_V34;
          if (input.space) p.guardRequiresRelease = true;
          return;
        }
        p.guardTicks = curGuard + 1;
        p.vx = 0;
        p.vy = 0;
        return;
      }
      if ((p.landingRecoveryTicks ?? 0) > 0) {
        p.landingRecoveryTicks = (p.landingRecoveryTicks ?? 0) - 1;
        // Backstep 2t landing recovery may be cancelled by explicit skills!
        if (p.landingRecoveryFromBackstep) {
          const buf = this.actionBuffer.current;
          const skillCand =
            buf && (buf.kind === 'skill_command' || buf.kind === 'skill_quickslot') && buf.skill
              ? { skill: buf.skill, isCommand: buf.isCommand, discount: buf.discount, inputSource: buf.inputSource }
              : (intent.type === 'skill_command' || intent.type === 'skill_quickslot') && intent.skill
                ? { skill: intent.skill, isCommand: intent.type === 'skill_command', discount: intent.commandDiscount, inputSource: intent.inputSource }
                : null;
          if (skillCand && this.tryStartSkill(skillCand.skill, skillCand.isCommand, skillCand.discount, undefined, skillCand.inputSource)) {
            p.landingRecoveryTicks = 0;
            p.landingRecoveryFromBackstep = false;
            this.actionBuffer.clear();
            return;
          }
        }
        if ((p.landingRecoveryTicks ?? 0) <= 0) {
          p.landingRecoveryFromBackstep = false;
        }
        return;
      }
    }

    const playerImmob = this.weaponRules >= 26 && Boolean(p.statuses && hasActiveStatus(p.statuses, 'immobilize'));

    // V35 (Wave B1): Monk independent Ducking / Swaying stance state machine (18t, C cancel, 4-way X/Z/A/S branches)
    if (isV35 && p.monkStance && p.monkStance !== 'none' && (p.monkStanceTicks ?? 0) > 0) {
      if (playerImmob) {
        p.monkStance = 'none';
        p.monkStanceTicks = 0;
        p.vx = 0;
        p.vy = 0;
        p.state = 'idle';
        this.restorePlayerStandHeight();
        return;
      }
      // C immediately cancels stance back to idle (↓+C cancels into backstep if ready)
      if (intent.type === 'jump' && input.down && !input.up && (p.backstepCdTicks ?? 0) <= 0) {
        p.monkStance = 'none';
        p.monkStanceTicks = 0;
        p.vx = 0;
        p.vy = 0;
        this.restorePlayerStandHeight();
        this.actionBuffer.clear();
        launchBackstepV34(p);
        return;
      }
      if (intent.edges?.jump && !input.down) {
        p.monkStance = 'none';
        p.monkStanceTicks = 0;
        p.vx = 0;
        p.vy = 0;
        p.state = 'idle';
        this.restorePlayerStandHeight();
        this.actionBuffer.clear();
        return;
      }
      // 4-way stance follow-up branches: X Straight, Z Upper (launch), A Body Blow (stun), S Chopper (SA OTG)
      let branch: 'straight' | 'upper' | 'body_blow' | 'chopper' | null = null;
      if (intent.edges?.attack && !suppressStruggleAttackEdge) {
        branch = 'straight';
      } else if (intent.edges?.skillZ) {
        branch = 'upper';
      } else if (intent.type === 'skill_quickslot' && intent.skill?.slotKey === 'A') {
        branch = 'body_blow';
      } else if (intent.type === 'skill_quickslot' && intent.skill?.slotKey === 'S') {
        branch = 'chopper';
      }
      if (branch) {
        if (this.tryStartSkill(monkStanceBranchActionV35(branch), false)) {
          p.monkStance = 'none';
          p.monkStanceTicks = 0;
          p.vx = 0;
          p.vy = 0;
          this.actionBuffer.clear();
          return;
        }
      }
      // Advance stance glide motion + slight Y-axis steering
      p.x = clamp(p.x + p.vx * FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX);
      const dySteer = (input.down ? 1 : 0) - (input.up ? 1 : 0);
      if (dySteer !== 0) {
        p.y = clamp(p.y + dySteer * BASE_WALK_SPEED_Y * 0.75 * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
      }
      p.monkStanceTicks = (p.monkStanceTicks ?? 1) - 1;
      if (p.monkStanceTicks <= 0) {
        p.monkStance = 'none';
        p.monkStanceTicks = 0;
        p.vx = 0;
        p.vy = 0;
        p.state = 'idle';
        this.restorePlayerStandHeight();
      }
      return;
    }

    // B3-01: v27 exclusive profession input interception (after downed/hitstun/hard-CC/guard guards)
    if (this.weaponRules >= 27) {
      if (this.professionActions.tryInterceptInput(this.buildProfessionCallbacksV27(), profInput)) {
        this.preBufferedSkill = null;
        if (isV34) {
          this.actionBuffer.clear();
          this.restorePlayerStandHeight();
        }
        return;
      }
    }

    // D. Active Skill Execution + Hit-Confirmed Basic Cancel Window!
    if (p.state === 'skill' && p.activeSkill) {
      const skill = p.activeSkill;
      const window = cancelWindow(p, this.weaponRules);
      if (isV34) {
        const backstepWanted =
          (intent.type === 'jump' && input.down && !input.up) ||
          this.actionBuffer.current?.kind === 'backstep';
        if (
          backstepWanted &&
          !playerImmob &&
          p.z === 0 &&
          (p.backstepCdTicks ?? 0) <= 0 &&
          canForceBackstepCancelV34(p, this.weaponRules)
        ) {
          p.activeSkill = null;
          p.hasHitCurrentAction = false;
          p.skillTick = 0;
          p.dashSlideVx = 0;
          this.restorePlayerStandHeight();
          this.clearWarpGrabState();
          this.actionBuffer.clear();
          this.control.clear();
          launchBackstepV34(p);
          if (this.weaponRules >= 27) {
            const threat =
              this.enemy.hp > 0 &&
              (this.enemy.aiState === 'windup' || this.enemy.aiState === 'active_attack') &&
              Math.hypot(this.enemy.x - p.x, this.enemy.y - p.y) <= 260;
            this.professionActions.onBackstepTick(this.weaponRules, p.classId, this.tick, false, threat);
          }
          return;
        }
        // V35 (Wave B1): Monk hit-confirmed basic/skill cancel into independent Ducking/Swaying stance!
        if (
          isV35 &&
          p.classId === 'monk' &&
          requestedMonkStance &&
          p.z === 0 &&
          !playerImmob &&
          p.hasHitCurrentAction
        ) {
          const allowMonkCancel =
            cancelOpen(p, this.weaponRules) ||
            (skill.slotKey !== 'R' && skill.slotKey !== 'T' && skill.slotKey !== 'Y');
          if (allowMonkCancel) {
            if (skill.slotKey === 'X' && !isDerivedBasicSkill(skill)) {
              p.basicComboStep = ((p.basicComboStep ?? 0) + 1) % BASIC_COMBO_STEPS_V34;
              p.basicComboResetTick = this.tick + BASIC_COMBO_RESET_TICKS_V34;
            }
            this.enterMonkStanceV35(requestedMonkStance);
            return;
          }
        }
      } else if (
        this.weaponRules >= 18 &&
        intent.type === 'jump' &&
        input.down &&
        !input.up &&
        p.z === 0 &&
        skill.slotKey === 'X' &&
        cancelOpen(p, this.weaponRules)
      ) {
        p.activeSkill = null;
        p.hasHitCurrentAction = false;
        p.skillTick = 0;
        this.clearWarpGrabState();
        this.preBufferedSkill = null;
        this.control.clear();
        launchBackstep(p);
        return;
      }

      // Check Hit-Confirmed Cancel into buffered skill (V34 uses ActionInputBuffer, legacy uses preBufferedSkill)
      const bufferedSkillCand = isV34
        ? this.actionBuffer.current &&
          (this.actionBuffer.current.kind === 'skill_command' ||
            this.actionBuffer.current.kind === 'skill_quickslot') &&
          this.actionBuffer.current.skill
          ? {
              skill: this.actionBuffer.current.skill,
              isCommand: this.actionBuffer.current.isCommand,
              discount: this.actionBuffer.current.discount,
              inputSource: this.actionBuffer.current.inputSource,
            }
          : null
        : this.preBufferedSkill;

      const link =
        bufferedSkillCand &&
        this.discipline.mayLink(skill, bufferedSkillCand.skill, p.skillTick, p.skillEffectiveTotalTicks, this.weaponRules);
      // The launcher graph replaces the ordinary hit-cancel window only
      // while Concentrated Fire is active in a revision that supports it.
      const concentratedFire=isV36 && p.classId==='launcher' && this.skillPrimitives.revisedCasts &&
        p.buffs.some(b=>b.id==='buff_launcher_concentrated_fire'&&b.remainingTicks>0);
      const hasV36CancelGraph = isV36 && (p.classId==='launcher' ? concentratedFire : Boolean(V36_CANCEL_GRAPHS[p.classId]));
      const allowLegacyWindow = Boolean(
        window &&
          (!hasV36CancelGraph ||
            skill.slotKey === 'X' ||
            (p.classId === 'monk' && MONK_DUCK_SWAY_DERIVATIVE_IDS.has(skill.id))),
      );
      if (
        bufferedSkillCand &&
        (link || allowLegacyWindow) &&
        p.hasHitCurrentAction &&
        bufferedSkillCand.skill.id !== skill.id &&
        (link || bufferedSkillCand.skill.cancelFromBasicWindowTicks)
      ) {
        const [cStart, cEnd] = link ? [0, p.skillEffectiveTotalTicks] : window!;
        if (p.skillTick >= cStart && p.skillTick <= cEnd) {
          const prevWasStandingBasic = isV34 && skill.slotKey === 'X' && !isDerivedBasicSkill(skill);
          const prevWasAerial = isV34 && Boolean(skill.isAerial);
          const nextSkill = bufferedSkillCand.skill;
          const prevZ = p.z;
          const prevVz = p.vz;
          if (prevWasAerial && !nextSkill.isAerial) {
            p.z = 0;
            p.vz = 0;
          }
          if (this.tryStartSkill(nextSkill, bufferedSkillCand.isCommand, bufferedSkillCand.discount, undefined, 'inputSource' in bufferedSkillCand ? bufferedSkillCand.inputSource : undefined)) {
            if (skill.slotKey === 'X') this.drill?.cancelled(this.tick);
            if (prevWasStandingBasic) {
              p.basicComboStep = ((p.basicComboStep ?? 0) + 1) % BASIC_COMBO_STEPS_V34;
              p.basicComboResetTick = this.tick + BASIC_COMBO_RESET_TICKS_V34;
            }
            if (isV34 && skill.isBackstepAttack) {
              p.backstepCdTicks = Math.max(p.backstepCdTicks ?? 0, BACKSTEP_COOLDOWN_TICKS_V34);
            }
            this.preBufferedSkill = null;
            if (isV34) this.actionBuffer.clear();
            return;
          } else if (prevWasAerial && !nextSkill.isAerial) {
            p.z = prevZ;
            p.vz = prevVz;
          }
        }
      }

      // V36 (WS-4 §1): Unified 9-Class CancelGraph Arbitration (dryRun preview -> atomic commit inside tryStartSkill!)
      if (isV36) {
        const spaceEdgeForVanguard =
          p.classId === 'vanguard' &&
          Boolean(input.space) &&
          !this.v35PrevSpaceHeld &&
          !this.v36CurrentStepConsumedKeys.has('Space');
        const v36CancelCand = spaceEdgeForVanguard
          ? {
              skill: createVanguardImpactSmashSkillV36(),
              isCommand: false,
              discount: undefined,
              inputSource: undefined,
            }
          : bufferedSkillCand ??
            ((intent.type === 'skill_command' || intent.type === 'skill_quickslot') && intent.skill
              ? {
                  skill: intent.skill,
                  isCommand: intent.type === 'skill_command',
                  discount: intent.commandDiscount,
                  inputSource: intent.inputSource,
                }
              : null);
        if (v36CancelCand && v36CancelCand.skill.id !== skill.id) {
          const nextSk = v36CancelCand.skill;
          const isBypassCdSkill =
            nextSk.id === VANGUARD_IMPACT_SMASH_SKILL_ID ||
            (p.classId === 'elven_knight' && nextSk.id === 'ek_f');
          const cdOk = isBypassCdSkill || (p.cooldowns[nextSk.id] ?? 0) <= 0;
          if (cdOk) {
            const evalParams = {
              concentratedFire,
              jobId: p.classId,
              weaponRules: this.weaponRules,
              currentSkill: skill,
              nextSkill: nextSk,
              hasHitCurrentAction: p.hasHitCurrentAction,
              skillTick: p.skillTick,
              skillEffectiveTotalTicks: p.skillEffectiveTotalTicks,
              primitiveActive: this.tick > this.castTick && this.skillPrimitives.isActiveCastHandled(this.weaponRules),
              isAirborne: p.z > 0,
            };
            const evalRes = this.cancelGraph.tryEvaluateCancel({ ...evalParams, dryRun: true });
            if (evalRes.reason === 'elven_chain_miss') {
              if (p.mp >= nextSk.mpCostBase) {
                this.cancelGraph.tryEvaluateCancel({ ...evalParams, dryRun: false });
                this.floatingNumbers.push({
                  id: this.nextFloatingId++,
                  x: p.x,
                  y: p.y,
                  z: p.height + 16,
                  value: 0,
                  kind: 'status',
                  label: '剑盾断链!',
                  createdTick: this.tick,
                });
              }
              this.preBufferedSkill = null;
              this.actionBuffer.clear();
            } else if (evalRes.reason === 'elven_whiff_requires_hit') {
              this.floatingNumbers.push({
                id: this.nextFloatingId++,
                x: p.x,
                y: p.y,
                z: p.height + 16,
                value: 0,
                kind: 'status',
                label: '4C+ 需命中确认!',
                createdTick: this.tick,
              });
              this.preBufferedSkill = null;
              this.actionBuffer.clear();
            } else if (evalRes.allowed) {
              this.v36CurrentCastWasCancel = true;
              const started = this.tryStartSkill(
                nextSk,
                v36CancelCand.isCommand,
                v36CancelCand.discount,
                evalRes.bypassTargetCooldown ? 'elven_chain_rush' : undefined,
                'inputSource' in v36CancelCand ? v36CancelCand.inputSource : undefined,
                () => {
                  this.cancelGraph.tryEvaluateCancel({ ...evalParams, dryRun: false });
                  if (evalRes.edgeId === 'rf_sheathe_merge_cancel' && !this.legacyV36Playback) {
                    const raw = Math.round(p.skillTick * p.skillRawTotalTicks / Math.max(1, p.skillEffectiveTotalTicks));
                    const remaining = this.skillPrimitives.remainingSheathePower(skill, raw, p.firedHitIndices);
                    this.v35ClassSystems.bankSheathe(nextSk.id, this.tick, remaining);
                  }
                  if (spaceEdgeForVanguard) this.v36CurrentStepConsumedKeys.add('Space');
                  if (evalRes.spawnResidualClone?.enabled) {
                    this.spawnKunoichiResidualCloneV36(skill);
                  }
                  if (this.skillPrimitives.isActiveCastHandled()) {
                    this.skillPrimitives.endActiveCast(this.buildSkillPrimitiveAdapter());
                    this.primitiveSuperArmorActive = false;
                  }
                },
              );
              this.v36CurrentCastWasCancel = false;
              if (started) {
                if (evalRes.grantSuperArmorTicks > 0) {
                  this.v35SuperArmorUntilTick = Math.max(
                    this.v35SuperArmorUntilTick,
                    this.tick + evalRes.grantSuperArmorTicks,
                  );
                }
                if (evalRes.triggerMagicSwordMedley) {
                  this.spawnSwordMasterMedleySlashV36();
                }
                if (evalRes.vfxTag) {
                  this.events.push({
                    tick: this.tick,
                    type: 'skill_cast',
                    skillId: nextSk.id,
                    vfxType: evalRes.vfxTag,
                    text: `${evalRes.edgeId ?? 'cancel'}`,
                    x: p.x,
                    y: p.y,
                    z: p.z,
                    facing: p.facing,
                  });
                }
                this.events.push({
                  tick: this.tick,
                  type: 'cancel_chain_flash',
                  skillId: nextSk.id,
                  vfxType: evalRes.vfxTag ?? 'cancel_chain_flash',
                  text: `${evalRes.edgeId ?? 'cancel'}`,
                  x: p.x,
                  y: p.y,
                  z: p.z,
                  facing: p.facing,
                });
                this.preBufferedSkill = null;
                this.actionBuffer.clear();
                return;
              }
            }
          }
        }
      } else if (isV35) {
        const v35CancelCand =
          bufferedSkillCand ??
          ((intent.type === 'skill_command' || intent.type === 'skill_quickslot') && intent.skill
            ? { skill: intent.skill, isCommand: intent.type === 'skill_command', discount: intent.commandDiscount, inputSource: intent.inputSource }
            : null);
        if (v35CancelCand && v35CancelCand.skill.id !== skill.id) {
          const nextSk = v35CancelCand.skill;
          const isChargeCancelSkill =
            (p.classId === 'elven_knight' && nextSk.id === 'ek_f') ||
            (p.classId === 'vanguard' && (nextSk.id === 'van_h' || nextSk.id === 'van_s'));
          const cdOk = isChargeCancelSkill || (p.cooldowns[nextSk.id] ?? 0) <= 0;
          if (cdOk) {
            const v35Cancel = this.v35ClassSystems.tryConsumeCrossSkillCancel({
              jobId: p.classId,
              currentSkill: skill,
              nextSkill: nextSk,
              hasHitCurrentAction: p.hasHitCurrentAction,
              inRecoveryWindow: p.skillTick >= Math.floor(p.skillEffectiveTotalTicks * 0.55),
              weaponRules: this.weaponRules,
            });
            if (v35Cancel.reason === 'elven_chain_miss') {
              this.floatingNumbers.push({
                id: this.nextFloatingId++,
                x: p.x,
                y: p.y,
                z: p.height + 16,
                value: 0,
                kind: 'status',
                label: '剑盾断链!',
                createdTick: this.tick,
              });
              this.preBufferedSkill = null;
              this.actionBuffer.clear();
            } else if (v35Cancel.allowed) {
              if (this.skillPrimitives.isActiveCastHandled()) {
                this.skillPrimitives.endActiveCast(this.buildSkillPrimitiveAdapter());
                this.primitiveSuperArmorActive = false;
              }
              if (this.tryStartSkill(nextSk, v35CancelCand.isCommand, v35CancelCand.discount, v35Cancel.reason, 'inputSource' in v35CancelCand ? v35CancelCand.inputSource : undefined)) {
                if (v35Cancel.grantSuperArmorTicks > 0) {
                  this.v35SuperArmorUntilTick = Math.max(
                    this.v35SuperArmorUntilTick,
                    this.tick + v35Cancel.grantSuperArmorTicks,
                  );
                }
                const cancelLabel =
                  v35Cancel.reason === 'sword_master_cancel'
                    ? '驭剑术柔化 +15%'
                    : v35Cancel.reason === 'elven_chain_rush'
                      ? `盾剑追击 ${v35Cancel.chainStep ?? 1}C`
                      : v35Cancel.reason === 'dark_knight_combo'
                        ? `黑暗连击 ${v35Cancel.chainStep ?? 2}阶`
                        : '战戟猛攻 +15% · 霸体';
                if (v35Cancel.vfxTag) {
                  this.events.push({
                    tick: this.tick,
                    type: 'skill_cast',
                    skillId: nextSk.id,
                    vfxType: v35Cancel.vfxTag,
                    text: cancelLabel,
                    x: p.x,
                    y: p.y,
                    z: p.z,
                    facing: p.facing,
                  });
                }
                this.floatingNumbers.push({
                  id: this.nextFloatingId++,
                  x: p.x,
                  y: p.y,
                  z: p.height + 16,
                  value: 0,
                  kind: 'status',
                  label: cancelLabel,
                  createdTick: this.tick,
                });
                this.preBufferedSkill = null;
                this.actionBuffer.clear();
                return;
              }
            }
          }
        }
      }

      const before = p.skillTick;
      const primHandledActive = isV34 && this.skillPrimitives.isActiveCastHandled(this.weaponRules);
      const primGrabChargeHold =
        isV36 &&
        primHandledActive &&
        Boolean(this.control.options?.charge) &&
        this.skillPrimitives.isGrabOnlyActiveCast();
      const speed = primHandledActive && !primGrabChargeHold ? 1 : this.control.advance(p);
      if (!primHandledActive) {
        this.technique.charge(skill, p, this.control.charge);
        this.control.attract(p, this.enemy, this.enemy.toughness.phase === 'groggy' || this.enemy.floatingImmunityTicks > 0);
      }
      if (this.weaponRules >= 27) {
        const slowMult = p.statuses && hasActiveStatus(p.statuses, 'slow') ? SLOW_SPEED_MULTIPLIER : 1.0;
        this.professionActions.stepMobileCast(
          this.buildProfessionCallbacksV27(),
          input,
          this.control.charge,
          this.control.isReleased,
          BASE_WALK_SPEED_X,
          this.getEffectiveMoveSpeedPct(),
          slowMult,
        );
      }
      if (!speed) return;
      if (!primHandledActive) this.control.applyCharge();

      // V34 (WS-C): Step active primitive cast (Charge / Rekka / Channel / GrabSeq)
      let primStepSkipHits = isV36 && this.skillPrimitives.fieldReplacesTimeline(skill.id,this.weaponRules);
      let primStepSkipDash = false;
      this.primitiveSuperArmorActive = false;
      if (primHandledActive) {
        const rawForPrim = Math.round(
          ((p.skillTick + 1) / Math.max(1, p.skillEffectiveTotalTicks)) * p.skillRawTotalTicks
        );
        const primAdapter = this.buildSkillPrimitiveAdapter();
        const recastSkillIdV36 =
          isV36 &&
          (intent.type === 'skill_quickslot' || intent.type === 'skill_command') &&
          intent.skill
            ? intent.skill.id
            : null;
        const primStep = this.skillPrimitives.stepActiveCast(primAdapter, input, rawForPrim, recastSkillIdV36 ?? undefined);
        if (primStep.handled) {
          this.primitiveSuperArmorActive = primStep.superArmorActive;
          primStepSkipHits ||= primStep.skipLegacyHits;
          primStepSkipDash = primStep.skipLegacyDash;

          // Rekka hit-confirmed cancelOutWindow (5-9t -> backstep / Z / skill)
          if (primStep.inCancelOutWindow) {
            const backstepCancel =
              (intent.type === 'jump' && input.down && !input.up) ||
              this.actionBuffer.current?.kind === 'backstep';
            if (backstepCancel && !playerImmob && p.z === 0 && (p.backstepCdTicks ?? 0) <= 0) {
              this.skillPrimitives.endActiveCast(primAdapter);
              this.primitiveSuperArmorActive = false;
              p.activeSkill = null;
              p.hasHitCurrentAction = false;
              p.skillTick = 0;
              p.dashSlideVx = 0;
              this.restorePlayerStandHeight();
              this.clearWarpGrabState();
              this.actionBuffer.clear();
              this.control.clear();
              launchBackstepV34(p);
              return;
            }
            if (bufferedSkillCand && bufferedSkillCand.skill.id !== skill.id) {
              this.skillPrimitives.endActiveCast(primAdapter);
              this.primitiveSuperArmorActive = false;
              if (this.tryStartSkill(bufferedSkillCand.skill, bufferedSkillCand.isCommand, bufferedSkillCand.discount, undefined, 'inputSource' in bufferedSkillCand ? bufferedSkillCand.inputSource : undefined)) {
                this.preBufferedSkill = null;
                this.actionBuffer.clear();
                return;
              }
            }
          }

          if (primStep.finished) {
            if (
              this.weaponRules >= 13 &&
              p.hasHitCurrentAction &&
              !(this.weaponRules >= 36 && skill.id === 'wm_awakening2_myriad_swords')
            ) {
              const prevFormRem =
                this.weaponRules >= 36 && (skill.id === 'battle_mage_r' || skill.id === 'avenger_r')
                  ? (p.buffs.find((b) => b.id === 'form:' + skill.id)?.remainingTicks ?? 0)
                  : 0;
              finishForm(skill, p.buffs, this.weaponRules);
              if (prevFormRem > 0) {
                const f = p.buffs.find((b) => b.id === 'form:' + skill.id);
                if (f && f.remainingTicks < prevFormRem) f.remainingTicks = prevFormRem;
              }
            }
            p.tempestRoute = undefined;
            p.gauntletScale = undefined;
            if (!p.hasHitCurrentAction && skill.timeline.hits.length > 0 &&
                !(this.weaponRules>=36 && this.skillPrimitives.isDetachedCast(this.castTick,skill.id))) {
              this.events.push({ tick: this.tick, type: 'whiff', skillId: skill.id });
            }
            p.dashSlideVx = 0;
            p.activeSkill = null;
            this.primitiveSuperArmorActive = false;
            this.clearWarpGrabState();
            this.restorePlayerStandHeight();
            this.control.clear();
            if (isV35) this.v35ClassSystems.clearCastScopedBuffs();
        if (isV36) this.cancelGraph.clearCastScopedBuffs();
            if (isV36) {
              this.v36ActiveCastInputSource = null;
              if (skill.secondaryTrigger) {
                this.armSecondaryTriggerV36(skill, this.castTick);
              }
            }
            p.state = p.z > 0 ? 'jump' : 'idle';
            p.skillTick = 0;
            p.hasHitCurrentAction = false;
            return;
          }
          if (primStep.holdClock) {
            return;
          }
        }
      }

      p.skillTick += speed;
      if (this.weaponRules >= 26 && skill.isGrab && (!primStepSkipHits || this.skillPrimitives.isGrabAwaitingCheck())) {
        this.tryAcquireWarpGrabLock(skill);
      }

      // Normalize scaled tick back to raw timeline coordinate
      const previousRaw = Math.round((before / Math.max(1, p.skillEffectiveTotalTicks)) * p.skillRawTotalTicks);
      const rawTick = Math.round(
        (p.skillTick / Math.max(1, p.skillEffectiveTotalTicks)) * p.skillRawTotalTicks
      );

      if (p.tempestRoute) Object.assign(p, tempestFoot(p.tempestRoute, skill, rawTick));
      // Dash propulsion during skill (V34 dash_attack uses decaying dashSlideVx; suppressed when immobilized)
      const travel = ruptureStep(p, skill, rawTick, this.weaponRules, previousRaw);
      if(isV36 && this.skillPrimitives.revisedCasts)
        moveDuringStrike(skill,p,rawTick,input,!playerImmob,WALKABLE_X_MAX,previousRaw);
      if (primStepSkipDash) {
        // Primitive owns stage/channel dash propulsion.
      } else if (isV34 && skill.isDashAttack) {
        if (!playerImmob) {
          p.x = clamp(p.x + (p.dashSlideVx ?? 0) * FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX);
          p.dashSlideVx = (p.dashSlideVx ?? 0) * DASH_SLIDE_FRICTION_V34;
        } else {
          p.dashSlideVx = 0;
        }
      } else if (!playerImmob && skill.timeline.dashVelocityX !== 0 && rawTick <= p.skillRawTotalTicks * 0.7) {
        p.x = clamp(
          p.x + p.facing * skill.timeline.dashVelocityX * travel * FIXED_DT,
          WALKABLE_X_MIN,
          WALKABLE_X_MAX
        );
      }

      // Single gravity integration per tick for aerial skills (B0.5: landing impact fires BEFORE Landing Cancel!)
      let touchedGroundThisTick = false;
      const airSpecV36 = isV36 ? resolveEffectiveAirCastSpec(skill, skill.formSpec, this.weaponRules, this.skillPrimitives.revisedCasts) : null;
      const isV36MeteorScriptedZ = isV36 && skill.id === 'wm_meteor_fall' && !isStudioTimeline(skill);
      const isV36AirSkillActive =
        isV36 &&
        !isV36MeteorScriptedZ &&
        (Boolean(skill.isAerial) ||
          (p.z > 0 && Boolean(airSpecV36 && (airSpecV36.mode === 'air_only' || airSpecV36.mode === 'both'))));
      if (isV34 && !isV36MeteorScriptedZ && (skill.isAerial || isV36AirSkillActive)) {
        p.z += p.vz * FIXED_DT;
        if (isV36 && this.v36AirHoverRemainingTicks > 0) {
          p.vz -= BASE_GRAVITY * this.v36AirHoverGravityMult * FIXED_DT;
          this.v36AirHoverRemainingTicks -= 1;
          if (this.v36AirHoverRemainingTicks <= 0) this.v36AirHoverGravityMult = 1.0;
        } else {
          p.vz -= BASE_GRAVITY * FIXED_DT;
        }
        if (p.z <= 0) {
          p.z = 0;
          p.vz = 0;
          touchedGroundThisTick = true;
          if (isV36) {
            this.v36AirHoverRemainingTicks = 0;
            this.v36AirHoverGravityMult = 1.0;
          }
        }
      } else if (
        this.technique.enabled &&
        ((p.z > 0 && (skill.id === 'kun_a' || skill.id === 'nen_master_x')) ||
          (isAirAttack(skill) && (p.z > 0 || p.vz > 0)))
      ) {
        p.z = Math.max(0, p.z + p.vz * FIXED_DT);
        p.vz = p.z > 0 ? p.vz - BASE_GRAVITY * FIXED_DT : 0;
      }

      // Invulnerability window during skill (e.g., Grab / Awakening; primitive grabs grant confirm-only invuln!)
      if (skill.timeline.invulnTicks && !(primStepSkipHits && skill.isGrab)) {
        const [i0, i1] = skill.timeline.invulnTicks;
        if (rawTick >= i0 && rawTick <= i1) {
          p.invulnTicks = Math.max(p.invulnTicks, 2);
        }
      }

      // Evaluate Hit Events
      if (inKickWindup(skill, rawTick)) {
        drawKickTarget(this.enemy, p, rawTick, this.tick, this.enemy.floatingImmunityTicks > 0, this.control.kickRate, WALKABLE_X_MAX, this.control.areaScale);
      }
      emitSidearmShots(
        skill,
        this.weapon.weaponSubType,
        previousRaw,
        rawTick,
        p,
        this.tick,
        this.events,
      );

      const airZArchetype = isV34 && isAirZSkill(skill) ? getAirZArchetype(p.classId) : null;
      const isDiveLandingAirZ = airZArchetype === 'dive_slam' || airZArchetype === 'priest_slam';

      const landing = skill.bloodSlam && previousRaw < BLOOD_IMPACT && rawTick >= BLOOD_IMPACT
        ? this.skillPrimitives.landBloodSword(this.buildSkillPrimitiveAdapter(), skill.slotKey, skill.bloodSlam)
        : undefined;
      if(skill.roarPulses)this.control.extendRoar(skill,previousRaw,rawTick,this.professionActions.state);
      const evalHitsV36 =
        isV36
          ? (this.skillPrimitives.getCastLocalStaticHits(this.castTick) ?? skill.timeline.hits)
          : skill.timeline.hits;
      for (let idx = 0; idx < (primStepSkipHits ? 0 : evalHitsV36.length); idx++) {
        const hit = evalHitsV36[idx];
        const [a0, a1] = hit.activeTicks;
        let shouldEval = skill.bloodSlam ? !!landing : rawTick >= a0 && rawTick <= a1 && this.control.enabled(idx);

        if (isDiveLandingAirZ) {
          if (idx === 1) {
            // Landing shockwave triggers exclusively on the exact ground impact tick BEFORE Landing Cancel!
            shouldEval = touchedGroundThisTick && !p.airZLandingTriggered;
            if (shouldEval) p.airZLandingTriggered = true;
          } else if (idx === 0 && touchedGroundThisTick) {
            shouldEval = false;
          }
        }

        if (shouldEval) {
          // Gunner air_gun_fan: each shot beat lifts vz >= 135 once
          if (airZArchetype === 'air_gun_fan' && !touchedGroundThisTick) {
            if (!p.airZShotLiftedIndices) p.airZShotLiftedIndices = new Set();
            if (!p.airZShotLiftedIndices.has(idx)) {
              p.airZShotLiftedIndices.add(idx);
              p.vz = Math.max(p.vz, 135);
            }
          }

          const rangeMult = this.weaponRules >= 33
            ? this.control.scaledReach
            : this.control.reach * (p.gauntletScale ?? (this.talismanEnabled && skill.talismanOverride ? skill.talismanOverride.rangeMult : 1.0));
          const lockedAnchor = this.weaponRules >= 27 ? this.professionActions.getLockedCastAnchor(skill.id) : null;
          const worldBox = landing ?? transformSkillHitbox(
            lockedAnchor?.x ?? p.x,
            (lockedAnchor?.y ?? p.y) + this.control.lane,
            p.z,
            p.facing,
            hit.hitbox,
            this.weaponRules >= 3 && skill.id === 'wm_sst' ? 0 : this.weapon.yRangeBonusPct,
            rangeMult,
            this.weaponRules >= 33 && !p.gauntletScale && rangeMult > 1
          );
          // Short Sword SST extends X reach by +90px
          if (this.weaponRules < 3 && skill.id === 'wm_sst' && this.weapon.weaponSubType === 'short_sword') {
            if (p.facing === 1) worldBox.xMax += 90;
            else worldBox.xMin -= 90;
          }
          if (!landing && this.technique.enabled) {
            const rawBonus = this.technique.aimAssist(p, this.weapon.weaponSubType);
            const bonus =
              this.weaponRules >= 26 && p.statuses && hasActiveStatus(p.statuses, 'blind')
                ? rawBonus * BLIND_TARGET_RADIUS_MULT
                : rawBonus;
            worldBox.yMin -= bonus;
            worldBox.yMax += bonus;
          }
          if (skill.id === 'ds_q' && !this.technique.trackShadow(skill, idx, worldBox, [this.enemy])) continue;
          if (p.tempestRoute) sweepTempestBox(worldBox, p, p.tempestRoute, skill, previousRaw);
          if (hit.vfxType === FIST_IMPACT && (this.weaponRules < 36 || skill.id === 'mechanic_r')) {
            sweepGauntletBox(worldBox, p, rangeMult, skill, previousRaw, rawTick);
          }
          p.activeHitboxes.push(worldBox);
          if (skill.id === 'mechanic_r') {
            const offset = p.gauntletScale ? this.control.gauntletOffset(p.facing) : this.control.gateOffset;
            worldBox.xMin += offset;
            worldBox.xMax += offset;
          }
          emitAttackBeat(this.events, skill, idx, previousRaw, p, this.tick, worldBox, this.weaponRules);

          if (!p.firedHitIndices.has(idx)) {
            const silverRound = this.skillPrimitives.magazine.fire(p.buffs, skill.id, this.castTick, idx);
            const landed = this.resolvePlayerHitbox(skill, hit, worldBox, 1, undefined, undefined, silverRound);
            if (landed) {
              this.discipline.onContact(skill);
              p.firedHitIndices.add(idx);
              p.hasHitCurrentAction = true;
              p.lastHitEnemyTick = this.tick;

              // V34 Air Basic hover lift (hit-only, budget-capped!)
              if (isV34 && isAirAttack(skill) && !touchedGroundThisTick && p.z > 0) {
                if ((p.airHoverUsed ?? 0) < AIR_BASIC_HOVER_BUDGET_V34) {
                  p.vz = Math.max(p.vz, AIR_BASIC_HOVER_VZ_V34);
                  p.airHoverUsed = (p.airHoverUsed ?? 0) + AIR_BASIC_HOVER_STEP_V34;
                }
              }

              // V34 Eagle Stomp bounce (stomp 1 & 2 bounce vz=340; stomp 3 forces knockdown!)
              if (airZArchetype === 'eagle_stomp') {
                const nextStomp = (p.airZStompCount ?? 0) + 1;
                p.airZStompCount = nextStomp;
                if (nextStomp < 3) {
                  p.vz = 340;
                } else {
                  const e = this.enemy;
                  const superArmored = e.def.tier !== 'normal' && e.toughness.phase === 'active';
                  if (!e.def.anchored && !superArmored && e.state !== 'groggy' && e.invulnTicks <= 0) {
                    e.state = 'downed';
                    e.z = 0;
                    e.vz = 0;
                    e.vx = 0;
                    e.downedTicks = 0;
                    e.aiState = 'idle';
                    e.aiMoveId = 'none';
                  }
                }
              }

              // Queue CP Talisman delayed echo wave if enabled
              if (
                this.usesDemoStone &&
                skill.talismanOverride &&
                idx === (skill.id === 'wm_draw_sword' && this.control.options?.repeat ? 0 : skill.timeline.hits.length - 1) &&
                skill.talismanOverride.extraEchoRatio > 0
              ) {
                this.pendingEchoes.push({
                  triggerTick: this.tick + skill.talismanOverride.echoDelayTicks,
                  skill,
                  hit,
                  originX: p.x,
                  originY: p.y,
                  originZ: p.z,
                  facing: p.facing,
                  damageRatio: skill.talismanOverride.extraEchoRatio,
                  label: `护石·${skill.talismanOverride.name}`,
                });
              }
            }
          }
        }
      }

      // V34/V36 Landing Cancel for aerial actions (strictly AFTER landing impact evaluation!)
      if (
        isV34 &&
        (skill.isAerial || isV36AirSkillActive) &&
        touchedGroundThisTick &&
        !(isV36 && airSpecV36 && !airSpecV36.landingCancel)
      ) {
        if (!p.hasHitCurrentAction && skill.timeline.hits.length > 0 &&
                !(this.weaponRules>=36 && this.skillPrimitives.isDetachedCast(this.castTick,skill.id))) {
          this.events.push({ tick: this.tick, type: 'whiff', skillId: skill.id });
        }
        const wasBackstepCut = Boolean(skill.isBackstepAttack);
        p.activeSkill = null;
        this.clearWarpGrabState();
        this.restorePlayerStandHeight();
        p.state = 'idle';
        p.skillTick = 0;
        p.hasHitCurrentAction = false;
        p.z = 0;
        p.vz = 0;
        p.landingRecoveryTicks = AIR_LAND_RECOVERY_TICKS_V34;
        p.landingRecoveryFromBackstep = false;
        if (wasBackstepCut) {
          p.backstepCdTicks = Math.max(p.backstepCdTicks ?? 0, BACKSTEP_COOLDOWN_TICKS_V34);
        }
        p.airAttackCount = 0;
        p.airHoverUsed = 0;
        p.airZUsed = false;
        p.airZStompCount = 0;
        p.airZLandingTriggered = false;
        p.airZShotLiftedIndices = undefined;
        if (isV36) {
          this.v36ActiveCastInputSource = null;
          this.v36AirCastCounts = {};
          this.v36AirHoverRemainingTicks = 0;
          this.v36AirHoverGravityMult = 1.0;
        }
        this.actionBuffer.retainGroundLegalOnLand();
        return;
      }

      // V34 mid-air chaining (3-hit air basic & 3-stomp Eagle Stomp)
      if (isV34 && !touchedGroundThisTick && p.z > 0) {
        if (
          isAirAttack(skill) &&
          !suppressStruggleAttackEdge &&
          intent.type === 'air_attack' &&
          rawTick >= 8 &&
          (p.airAttackCount ?? 0) < maxAirAttacksForJob(p.classId)
        ) {
          p.airAttackCount = (p.airAttackCount ?? 0) + 1;
          this.tryStartSkill(airBasicActionV34(p.classId, this.weaponRules), false);
          return;
        }
        if (
          airZArchetype === 'eagle_stomp' &&
          intent.type === 'air_z' &&
          rawTick >= 5 &&
          p.hasHitCurrentAction &&
          (p.airZStompCount ?? 0) > 0 &&
          (p.airZStompCount ?? 0) < 3
        ) {
          const cont = airZActionV34(p.classId, p.z, this.weaponRules);
          cont.mpCostBase = 0;
          cont.cooldownSec = 0;
          this.tryStartSkill(cont, false);
          return;
        }
      }

      if (p.skillTick >= p.skillEffectiveTotalTicks) {
        if (
          this.weaponRules >= 13 &&
          p.hasHitCurrentAction &&
          !(this.weaponRules >= 36 && skill.id === 'wm_awakening2_myriad_swords')
        ) {
          const prevFormRem =
            this.weaponRules >= 36 && (skill.id === 'battle_mage_r' || skill.id === 'avenger_r')
              ? (p.buffs.find((b) => b.id === 'form:' + skill.id)?.remainingTicks ?? 0)
              : 0;
          finishForm(skill, p.buffs, this.weaponRules);
          if (prevFormRem > 0) {
            const f = p.buffs.find((b) => b.id === 'form:' + skill.id);
            if (f && f.remainingTicks < prevFormRem) f.remainingTicks = prevFormRem;
          }
        }
        if (isV35) this.v35ClassSystems.clearCastScopedBuffs();
        if (isV36) this.cancelGraph.clearCastScopedBuffs();
        p.tempestRoute = undefined;
        p.gauntletScale = undefined;
        if (!p.hasHitCurrentAction && skill.timeline.hits.length > 0 &&
                !(this.weaponRules>=36 && this.skillPrimitives.isDetachedCast(this.castTick,skill.id))) {
          this.events.push({ tick: this.tick, type: 'whiff', skillId: skill.id });
        }
        if (isV34 && airZArchetype === 'eagle_stomp' && !p.hasHitCurrentAction) {
          p.airZStompCount = 0;
        }
        if (isV34 && skill.slotKey === 'X' && !isDerivedBasicSkill(skill)) {
          p.basicComboStep = ((p.basicComboStep ?? 0) + 1) % BASIC_COMBO_STEPS_V34;
          p.basicComboResetTick = this.tick + BASIC_COMBO_RESET_TICKS_V34;
        }
        if (isV34 && skill.isBackstepAttack) {
          p.backstepCdTicks = Math.max(p.backstepCdTicks ?? 0, BACKSTEP_COOLDOWN_TICKS_V34);
        }
        p.dashSlideVx = 0;
        p.activeSkill = null;
        if (isV34) {
          this.skillPrimitives.endActiveCast(this.buildSkillPrimitiveAdapter());
          this.primitiveSuperArmorActive = false;
        }
        if (isV36) {
          this.v36ActiveCastInputSource = null;
          if (skill.secondaryTrigger) {
            this.armSecondaryTriggerV36(skill, this.castTick);
          }
        }
        this.clearWarpGrabState();
        this.restorePlayerStandHeight();
        p.state = p.z > 0 ? 'jump' : 'idle';
        p.skillTick = 0;
        p.hasHitCurrentAction = false;
      }
      return;
    }

    // E. Backstep & Jump physics
    if (isV34 && p.state === 'jump' && p.backstep) {
      const nextBsTick = (p.backstepTicks ?? 0) + 1;
      const cutWanted =
        !suppressStruggleAttackEdge &&
        (intent.type === 'backstep_attack' || this.actionBuffer.current?.kind === 'derived_backstep_attack');
      if (
        cutWanted &&
        !p.backstepCutUsed &&
        p.z > 0 &&
        nextBsTick >= BACKSTEP_CUT_MIN_TICK_V34 &&
        nextBsTick <= BACKSTEP_CUT_MAX_TICK_V34
      ) {
        p.backstepCutUsed = true;
        p.backstep = undefined;
        p.backstepTicks = 0;
        this.actionBuffer.clear();
        this.tryStartSkill(backstepAttackActionV34(p.classId, this.weaponRules, this.weapon.weaponSubType), false);
        return;
      }
      const bsRes = advanceBackstepV34(p, WALKABLE_X_MAX);
      if (bsRes.active) {
        if (bsRes.landed) {
          p.landingRecoveryFromBackstep = true;
          this.actionBuffer.retainGroundLegalOnLand();
        }
        if (this.weaponRules >= 27) {
          const threat =
            this.enemy.hp > 0 &&
            (this.enemy.aiState === 'windup' || this.enemy.aiState === 'active_attack') &&
            Math.hypot(this.enemy.x - p.x, this.enemy.y - p.y) <= 260;
          this.professionActions.onBackstepTick(this.weaponRules, p.classId, this.tick, !p.backstep, threat);
        }
        return;
      }
    } else if (!isV34 && advanceBackstep(p)) {
      if (this.weaponRules >= 27) {
        const threat =
          this.enemy.hp > 0 &&
          (this.enemy.aiState === 'windup' || this.enemy.aiState === 'active_attack') &&
          Math.hypot(this.enemy.x - p.x, this.enemy.y - p.y) <= 260;
        this.professionActions.onBackstepTick(this.weaponRules, p.classId, this.tick, !p.backstep, threat);
      }
      return;
    }

    if (p.state === 'jump') {
      if (isV34) {
        const buf = this.actionBuffer.current;
        const airSkillBuf =
          buf && (buf.kind === 'skill_command' || buf.kind === 'skill_quickslot') && buf.skill ? buf : null;
        if (isV36) {
          const airCand = airSkillBuf
            ? {
                skill: airSkillBuf.skill!,
                isCommand: airSkillBuf.isCommand,
                discount: airSkillBuf.discount,
                inputSource: airSkillBuf.inputSource,
              }
            : (intent.type === 'skill_command' || intent.type === 'skill_quickslot') && intent.skill
              ? {
                  skill: intent.skill,
                  isCommand: intent.type === 'skill_command',
                  discount: intent.commandDiscount,
                  inputSource: intent.inputSource,
                }
              : null;
          if (airCand) {
            const spec = resolveEffectiveAirCastSpec(
              airCand.skill,
              airCand.skill.formSpec,
              this.weaponRules,
              this.skillPrimitives.revisedCasts,
            );
            const isLegalAir =
              spec?.mode === 'air_only' ||
              spec?.mode === 'both' ||
              Boolean(airCand.skill.isAerial);
            const minZOk = spec?.minZ === undefined || p.z >= spec.minZ;
            const maxPerJumpOk =
              spec?.maxPerJump === undefined ||
              (this.v36AirCastCounts[airCand.skill.id] ?? 0) < spec.maxPerJump;
            const buffOk =
              !spec?.requiresBuff || p.buffs.some((b) => b.id === spec.requiresBuff);
            if (
              isLegalAir &&
              minZOk &&
              maxPerJumpOk &&
              buffOk &&
              this.tryStartSkill(
                airCand.skill,
                airCand.isCommand,
                airCand.discount,
                undefined,
                airCand.inputSource,
              )
            ) {
              this.v36AirCastCounts[airCand.skill.id] = (this.v36AirCastCounts[airCand.skill.id] ?? 0) + 1;
              if (spec) {
                // Once the action owns the air motion, use the authored
                // recoil. Carrying the jump impulse into hover launches
                // grounded attacks above their targets and reverses dives.
                if(this.skillPrimitives.revisedCasts)p.vz=spec.recoilVz??0;
                else if(spec.recoilVz)p.vz=Math.max(p.vz,spec.recoilVz);
                if (spec.recoilVx) {
                  p.x = clamp(p.x - p.facing * spec.recoilVx * FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX);
                }
                if (spec.maxHoverTicks > 0) {
                  this.v36AirHoverRemainingTicks = spec.maxHoverTicks;
                  this.v36AirHoverGravityMult = spec.hoverGravityMult;
                }
              }
              this.actionBuffer.clear();
              return;
            }
          }
        } else if (
          this.technique.enabled &&
          airSkillBuf &&
          (airSkillBuf.skill!.id === 'kun_a' ||
            (airSkillBuf.skill!.id === 'nen_master_x' && p.buffs.some((b) => b.id === 'form:tiger'))) &&
          this.tryStartSkill(airSkillBuf.skill!, airSkillBuf.isCommand, airSkillBuf.discount)
        ) {
          this.actionBuffer.clear();
          return;
        }
        // V34 Air Z (Eagle Stomp continuation OR fresh air_z at z >= 26, 210t CD)
        const wantAirZ = intent.type === 'air_z' || buf?.kind === 'derived_air_z';
        if (wantAirZ && p.z > 0) {
          const archetype = getAirZArchetype(p.classId);
          const isStompContinuation =
            archetype === 'eagle_stomp' && (p.airZStompCount ?? 0) > 0 && (p.airZStompCount ?? 0) < 3;
          const airZId = `air_z_${p.classId}`;
          if (isStompContinuation) {
            const cont = airZActionV34(p.classId, p.z, this.weaponRules);
            cont.mpCostBase = 0;
            cont.cooldownSec = 0;
            this.actionBuffer.clear();
            if (this.tryStartSkill(cont, false)) return;
          } else if (p.z >= AIR_Z_MIN_HEIGHT_V34 && !p.airZUsed && (p.cooldowns[airZId] ?? 0) <= 0) {
            const airZ = airZActionV34(p.classId, p.z, this.weaponRules);
            this.actionBuffer.clear();
            if (this.tryStartSkill(airZ, false)) {
              p.airZUsed = true;
              p.airZStartZ = p.z;
              p.airZStompCount = 0;
              p.airZLandingTriggered = false;
              p.airZShotLiftedIndices = new Set();
              p.cooldowns[airZId] = AIR_Z_COOLDOWN_TICKS_V34;
              if (archetype === 'dive_slam') p.vz = -720;
              else if (archetype === 'priest_slam') p.vz = -640;
              return;
            }
          }
        }
        // V34 Air Basic (3 hits for WM / Ranger / Spitfire, 1 hit others)
        if (
          !suppressStruggleAttackEdge &&
          intent.type === 'air_attack' &&
          (p.airAttackCount ?? 0) < maxAirAttacksForJob(p.classId)
        ) {
          if (this.technique.enabled && p.buffs.some((b) => b.id === 'form:tiger') && this.tryStartSkill(this.classPack.skills[0], false)) {
            return;
          }
          if (this.tryStartSkill(airBasicActionV34(p.classId, this.weaponRules), false)) {
            p.airAttackCount = (p.airAttackCount ?? 0) + 1;
            return;
          }
        }
      } else {
        const air = this.preBufferedSkill;
        if (
          this.technique.enabled &&
          air &&
          (air.skill.id === 'kun_a' || (air.skill.id === 'nen_master_x' && p.buffs.some((b) => b.id === 'form:tiger'))) &&
          this.tryStartSkill(air.skill, air.isCommand, air.discount)
        ) {
          this.preBufferedSkill = null;
          return;
        }
        if (
          this.technique.enabled &&
          !suppressStruggleAttackEdge &&
          intent.type === 'basic_attack' &&
          p.buffs.some((b) => b.id === 'form:tiger') &&
          this.tryStartSkill(this.classPack.skills[0], false)
        )
          return;
        if (
          this.weaponRules >= 24 &&
          !suppressStruggleAttackEdge &&
          intent.type === 'basic_attack' &&
          !this.airUsed &&
          this.tryStartSkill(basicActions(p.classId, this.weaponRules).air, false)
        ) {
          this.airUsed = true;
          this.preBufferedSkill = null;
          return;
        }
      }
      this.applyPlayerMovement(this.inputParser.movementInput(input, p.state, this.tick), false);
      p.z += p.vz * FIXED_DT;
      p.vz -= BASE_GRAVITY * FIXED_DT;
      if (p.z <= 0) {
        p.z = 0;
        p.vz = 0;
        p.state = 'idle';
        if (isV34) {
          p.airAttackCount = 0;
          p.airHoverUsed = 0;
          p.airZUsed = false;
          p.airZStompCount = 0;
          p.airZLandingTriggered = false;
          p.airZShotLiftedIndices = undefined;
          if (isV36) this.v36AirCastCounts = {};
          this.actionBuffer.retainGroundLegalOnLand();
        }
      }
      return;
    }

    // F. Neutral / Walk / Dash
    if (isV34) {
      const buf = this.actionBuffer.current;

      // 1. Backstep (↓+C)
      if (
        (buf?.kind === 'backstep' || (intent.type === 'jump' && input.down && !input.up)) &&
        p.z === 0 &&
        !playerImmob &&
        (p.backstepCdTicks ?? 0) <= 0
      ) {
        this.actionBuffer.clear();
        p.dashGraceTicks = 0;
        launchBackstepV34(p);
        if (this.weaponRules >= 27) {
          const threat =
            this.enemy.hp > 0 &&
            (this.enemy.aiState === 'windup' || this.enemy.aiState === 'active_attack') &&
            Math.hypot(this.enemy.x - p.x, this.enemy.y - p.y) <= 260;
          this.professionActions.onBackstepTick(this.weaponRules, p.classId, this.tick, false, threat);
        }
        if (isV36 && p.classId === 'rogue') {
          this.cancelGraph.onRogueMobilityStarGain('rogue', this.weaponRules);
        }
        return;
      }

      // 1.5 V36 (WS-4 §2): TransformBar manual dismount (Unicorn Space, Witch C jump-off with residual fire/ice)
      if (isV36) {
        const tfSpec = this.transformBar.getActiveSpec(p.buffs, this.weaponRules);
        if (tfSpec) {
          const spaceDismount =
            tfSpec.dismountKey === 'space' &&
            Boolean(input.space) &&
            !this.v35PrevSpaceHeld &&
            !input.left &&
            !input.right &&
            !input.up &&
            !input.down &&
            !this.v36CurrentStepConsumedKeys.has('Space');
          if (spaceDismount) {
            this.v36CurrentStepConsumedKeys.add('Space');
            const dis = this.transformBar.tryManualDismountOrFinish({
              triggerKind: 'space',
              buffs: p.buffs,
              weaponRules: this.weaponRules,
            });
            if (dis.exited) {
              if (dis.refundCooldownTicks > 0 && dis.refundSkillId) {
                p.cooldowns[dis.refundSkillId] = Math.max(
                  0,
                  (p.cooldowns[dis.refundSkillId] ?? 0) - dis.refundCooldownTicks,
                );
              }
              this.syncV36HotbarDynamicOverlays();
              this.actionBuffer.clear();
              return;
            }
          }
          const cDismount =
            tfSpec.dismountKey === 'jump_cancel' &&
            (intent.type === 'jump' || Boolean(intent.edges?.jump)) &&
            !input.down &&
            !this.v36CurrentStepConsumedKeys.has('C');
          if (cDismount) {
            this.v36CurrentStepConsumedKeys.add('C');
            const dis = this.transformBar.tryManualDismountOrFinish({
              triggerKind: 'jump_cancel',
              buffs: p.buffs,
              weaponRules: this.weaponRules,
            });
            if (dis.exited) {
              if (dis.finisherSkill) {
                this.executeTransformFinisherSkillV36(dis.finisherSkill);
              }
              if (dis.leaveResidualElement) {
                this.skillPrimitives.spawnUnifiedField(
                  this.buildSkillPrimitiveAdapter(),
                  tfSpec.triggerSkillId,
                  'H',
                  {
                    kind: 'hazard_zone',
                    shape: 'circle',
                    dedupeKey: `witch_ride_residual_${dis.leaveResidualElement}`,
                    maxInstancesSameKind: 1,
                    radiusPx: 145,
                    durationTicks: 120,
                    pulsePeriodTicks: 30,
                    spawnOffsetX: 40,
                    damageMode: 'magical_fixed',
                    perPulseFixed: 3600,
                    perPulsePoise: 6,
                    element: dis.leaveResidualElement,
                    clearOnRoomExit: true,
                    vfxType: dis.leaveResidualElement === 'fire' ? 'blood_eruption' : 'ice_shatter',
                  },
                  1.0,
                );
              }
              this.syncV36HotbarDynamicOverlays();
              this.actionBuffer.clear();
              return;
            }
          }
        }
      }

      // 2. Awakening / Explicit Skills (priority 4/3 beats guard 2, dash_attack 2, basic 1, jump 0)
      // + V36 TransformBar same_slot / altTriggerSkillIds / remapped-slot / manual-command dismount & finisher
      const skillCand =
        buf && (buf.kind === 'skill_command' || buf.kind === 'skill_quickslot') && buf.skill
          ? { skill: buf.skill, isCommand: buf.isCommand, discount: buf.discount, inputSource: buf.inputSource }
          : (intent.type === 'skill_command' || intent.type === 'skill_quickslot') && intent.skill
            ? { skill: intent.skill, isCommand: intent.type === 'skill_command', discount: intent.commandDiscount, inputSource: intent.inputSource }
            : null;
      if (skillCand) {
        if (isV36) {
          const tfSpec = this.transformBar.getActiveSpec(p.buffs, this.weaponRules);
          const isSameTrigger =
            tfSpec &&
            (skillCand.skill.id === tfSpec.triggerSkillId ||
              Boolean(tfSpec.altTriggerSkillIds?.includes(skillCand.skill.id)));
          if (isSameTrigger) {
            const dis = this.transformBar.tryManualDismountOrFinish({
              triggerKind: 'same_slot',
              buffs: p.buffs,
              weaponRules: this.weaponRules,
            });
            if (dis.exited) {
              if (dis.finisherSkill) {
                this.executeTransformFinisherSkillV36(dis.finisherSkill);
              }
              if (dis.refundSkillId && dis.refundCooldownTicks > 0) {
                p.cooldowns[dis.refundSkillId] = Math.max(
                  0,
                  (p.cooldowns[dis.refundSkillId] ?? 0) - dis.refundCooldownTicks,
                );
              }
              this.syncV36HotbarDynamicOverlays();
              this.actionBuffer.clear();
              return;
            }
          }
        }
        if (this.tryStartSkill(skillCand.skill, skillCand.isCommand, skillCand.discount, undefined, skillCand.inputSource)) {
          this.actionBuffer.clear();
          p.dashGraceTicks = 0;
          return;
        }
      }

      // 2.5 V35 Universal Leap (↑↑+Space) & Monk Independent Ducking/Swaying Stance
      if (isV35 && intent.type === 'leap' && p.z === 0 && !playerImmob) {
        if (this.tryActivateLeapV35()) {
          this.actionBuffer.clear();
          p.dashGraceTicks = 0;
          return;
        }
      }
      if (isV35 && p.classId === 'monk' && requestedMonkStance && p.z === 0 && !playerImmob) {
        this.enterMonkStanceV35(requestedMonkStance);
        return;
      }

      // 3. Ground Guard (Back + Space)
      if ((buf?.kind === 'guard' || intent.type === 'guard') && p.z === 0 && !p.guardRequiresRelease) {
        this.actionBuffer.clear();
        p.dashGraceTicks = 0;
        p.state = 'guard';
        p.guardTicks = 1;
        p.vx = 0;
        p.vy = 0;
        return;
      }

      // 4. Derived Dash Attack / Gunner Slide
      if (
        !suppressStruggleAttackEdge &&
        (buf?.kind === 'derived_dash_attack' || intent.type === 'dash_attack') &&
        p.z === 0 &&
        (p.state === 'dash' || (p.dashGraceTicks ?? 0) > 0 || intent.dashDirection !== 0)
      ) {
        const slowMult =
          p.statuses && hasActiveStatus(p.statuses, 'slow') ? SLOW_SPEED_MULTIPLIER : 1.0;
        const msMult = (1 + this.getEffectiveMoveSpeedPct() / 100) * slowMult;
        if (this.inputParser.preciseCommands && !playerImmob) p.facing = this.inputParser.dashHeading(p.facing);
        const slideVx = playerImmob ? 0 : p.facing * BASE_DASH_SPEED_X * msMult;
        if (this.tryStartSkill(dashAttackActionV34(p.classId, this.weaponRules, this.weapon.weaponSubType), false)) {
          p.dashSlideVx = slideVx;
          p.dashGraceTicks = 0;
          this.actionBuffer.clear();
          return;
        }
      }

      // 5. Standing Basic Attack X (4-step combo progression with 18t reset; TransformBar X override in V36!)
      if (!suppressStruggleAttackEdge && (buf?.kind === 'basic_attack' || intent.type === 'basic_attack')) {
        const tfX = isV36 ? this.transformBar.resolveSlotOverride('X', p.buffs, this.weaponRules) : null;
        if (tfX?.active && tfX.entry) {
          const tfSpec = this.transformBar.getActiveSpec(p.buffs, this.weaponRules);
          if (tfSpec?.modeKind === 'device_ride') {
            this.transformBar.noteRideTapAccel();
          }
          if (this.tryStartSkill(tfX.entry.skill, false)) {
            p.dashGraceTicks = 0;
            this.actionBuffer.clear();
            return;
          }
        }
        if (this.tick > (p.basicComboResetTick ?? -1)) {
          p.basicComboStep = 0;
        }
        const basic = this.classPack.skills[0];
        if (basic && this.tryStartSkill(basic, false)) {
          p.dashGraceTicks = 0;
          this.actionBuffer.clear();
          return;
        }
      }

      // 6. Jump (C) — never fall through from a CD-blocked ↓+C backstep press into a vertical jump!
      const isDownJump = input.down && !input.up;
      if ((buf?.kind === 'jump' || (intent.type === 'jump' && !isDownJump)) && p.z === 0 && !playerImmob) {
        this.airUsed = false;
        p.airAttackCount = 0;
        p.airHoverUsed = 0;
        p.airZUsed = false;
        p.airZStompCount = 0;
        p.airZLandingTriggered = false;
        p.airZShotLiftedIndices = undefined;
        if (isV36) this.v36AirCastCounts = {};
        p.dashGraceTicks = 0;
        p.state = 'jump';
        p.vz =
          isV35 && (p.leapBuffTicks ?? 0) > 0
            ? Math.round(BASE_JUMP_VZ * LEAP_JUMP_VZ_MULT_V35)
            : BASE_JUMP_VZ;
        this.actionBuffer.clear();
        return;
      }

      // 7. Movement + Dash Grace countdown (4 full ticks after releasing dash)
      const isDashing = intent.dashDirection !== 0;
      const travel = this.inputParser.movementInput(input, p.state, this.tick);
      this.applyPlayerMovement(travel, isDashing);
      // Let X start a dash attack even if Z could still complete a direction chord.
      if (travel !== input && intent.dashDirection && !playerImmob) p.state = 'dash';
      if (p.state === 'dash') {
        p.dashGraceTicks = DASH_GRACE_TICKS_V34;
      } else if ((p.dashGraceTicks ?? 0) > 0) {
        p.dashGraceTicks = (p.dashGraceTicks ?? 0) - 1;
      }
      return;
    }

    if (
      this.weaponRules >= 18 &&
      intent.type === 'jump' &&
      input.down &&
      !input.up &&
      p.z === 0 &&
      !this.preBufferedSkill
    ) {
      launchBackstep(p);
      if (this.weaponRules >= 27) {
        const threat =
          this.enemy.hp > 0 &&
          (this.enemy.aiState === 'windup' || this.enemy.aiState === 'active_attack') &&
          Math.hypot(this.enemy.x - p.x, this.enemy.y - p.y) <= 260;
        this.professionActions.onBackstepTick(this.weaponRules, p.classId, this.tick, false, threat);
      }
      return;
    }

    if (this.preBufferedSkill) {
      const buf = this.preBufferedSkill;
      if (this.tryStartSkill(buf.skill, buf.isCommand, buf.discount)) {
        this.preBufferedSkill = null;
        return;
      }
    }

    if (!suppressStruggleAttackEdge && intent.type === 'basic_attack') {
      const basic = this.classPack.skills[0];
      if (basic && this.tryStartSkill(basic, false)) {
        return;
      }
    }

    if (intent.type === 'jump' && p.z === 0) {
      this.airUsed = false;
      p.state = 'jump';
      p.vz = BASE_JUMP_VZ;
      return;
    }

    const isDashing = intent.dashDirection !== 0;
    this.applyPlayerMovement(input, isDashing);
  }

  private applyPlayerMovement(input: RawInputState, isDashing: boolean): void {
    const p = this.player;
    if (this.weaponRules >= 26 && p.statuses && hasActiveStatus(p.statuses, 'immobilize')) {
      p.vx = 0;
      p.vy = 0;
      if (p.state !== 'jump') p.state = 'idle';
      return;
    }
    const slowMult =
      this.weaponRules >= 26 && p.statuses && hasActiveStatus(p.statuses, 'slow')
        ? SLOW_SPEED_MULTIPLIER
        : 1.0;
    const msMult = (1 + this.getEffectiveMoveSpeedPct() / 100) * slowMult;
    const rawDx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const rawDy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const { dx, dy } =
      this.weaponRules >= 34 && p.statuses && hasActiveStatus(p.statuses, 'confusion')
        ? applyConfusionToMovementVectorV34(rawDx, rawDy, true)
        : { dx: rawDx, dy: rawDy };

    // Horizontal facing changes only on left/right input (vertical movement preserves facing)
    if (dx > 0) p.facing = 1;
    else if (dx < 0) p.facing = -1;

    const speedX = (isDashing ? BASE_DASH_SPEED_X : BASE_WALK_SPEED_X) * msMult;
    const speedY = (isDashing ? BASE_DASH_SPEED_Y : BASE_WALK_SPEED_Y) * msMult;

    let moveX = dx * speedX;
    let moveY = dy * speedY;
    if (dx !== 0 && dy !== 0) {
      const invSqrt2 = 0.70710678;
      moveX *= invSqrt2;
      moveY *= invSqrt2;
    }

    p.vx = moveX;
    p.vy = moveY;
    p.x = clamp(p.x + moveX * FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX);
    p.y = clamp(p.y + moveY * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);

    if (p.state !== 'jump') {
      p.state = dx !== 0 || dy !== 0 ? (isDashing ? 'dash' : 'walk') : 'idle';
    }
  }

  public tryStartSkill(
    skill: SkillDefinition,
    isCommand: boolean,
    discount?: CommandDiscount,
    v35CancelReason?: V35CrossSkillCancelResult['reason'],
    inputSource?: ResolvedCastInputSource,
    v36PendingCancelCommit?: () => void,
  ): boolean {
    const p = this.player;
    if (this.weaponRules >= 36 && !isSkillCastableBySpV36(this.training?.book, skill, this.weaponRules)) {
      return false;
    }
    // WS-C C0: Check Hitbox Studio WeakSet BEFORE any clone/wrapper can replace timeline identity!
    const rawIsStudio = isStudioTimeline(skill);
    // WS-4 §1.3 #9: Dark Knight dual-page chain slot read-only peek (committed ONLY after MP/cube/CD pass!)
    let dkChainCast = false;
    let dkChainIndexToCommit: 0 | 1 | 2 | undefined;
    if (
      this.weaponRules >= 36 &&
      p.classId === 'dark_knight' &&
      inputSource?.kind === 'dk_chain_slot' &&
      inputSource.physicalKey
    ) {
      const dkPeek = this.cancelGraph.peekDarkKnightChainPress({
        page: this.activeHotbarPage,
        slotKey: inputSource.physicalKey as HotbarSlotKey,
        weaponRules: this.weaponRules,
      });
      if (dkPeek.handled) {
        if (dkPeek.blockedBySharedCd) return false;
        if (dkPeek.stageSkillId) {
          const stageSk = this.classPack.skills.find((s) => s.id === dkPeek.stageSkillId);
          if (stageSk) {
            skill = stageSk;
            dkChainCast = true;
            dkChainIndexToCommit = dkPeek.chainIndex;
          }
        }
      }
    }
    const dkCanTimeJump =
      this.weaponRules >= 36 &&
      p.classId === 'dark_knight' &&
      !dkChainCast &&
      this.cancelGraph.canConsumeDarkKnightTimeEnergyJump('dark_knight', skill, false, this.weaponRules);
    let dkTimeJumpCast = false;
    // WS-4 §1.3 #8: Elven Knight ek_f rewrites to fast 11t single-hit chain-cut under rules >= 36
    if (this.weaponRules >= 36 && p.classId === 'elven_knight' && skill.id === 'ek_f' && !rawIsStudio) {
      skill = rewriteElvenChainRushSkillV36(skill);
    }
    const isTransformBarSubSkillV36 = Boolean(
      this.weaponRules >= 36 && skill.canonicalRefId?.startsWith('v36:transform:'),
    );
    // WS-4 §2.2: Enforce TransformBar unmappedSlotPolicy ('lock_all' / 'lock_non_buff') on all cast paths!
    if (this.weaponRules >= 36 && !isTransformBarSubSkillV36) {
      const activeTfSpec = this.transformBar.getActiveSpec(p.buffs, this.weaponRules);
      if (activeTfSpec) {
        const isExtendHookSkill = Boolean(
          activeTfSpec.extendHooks?.some((h) => h.trigger === 'cast_skill' && h.sourceSkillId === skill.id),
        );
        if (!isExtendHookSkill) {
          if (activeTfSpec.unmappedSlotPolicy === 'lock_all') {
            return false;
          }
          if (activeTfSpec.unmappedSlotPolicy === 'lock_non_buff' && !skill.buffEffect) {
            return false;
          }
        }
      }
    }
    const originalCooldownSkillId = skill.id;
    const slotTransform =
      this.weaponRules >= 34 && !isTransformBarSubSkillV36
        ? resolveTransformedSlotSkill(skill, p.classId, p.buffs, this.weaponRules, rawIsStudio)
        : null;
    if (slotTransform && !isTransformBarSubSkillV36) {
      skill = slotTransform.skill;
    }
    const preservedTransformFormSpec = slotTransform?.skill.formSpec;
    skill = heldWeaponSkill(skill, this.weapon.weaponSubType, this.weaponRules);
    skill = applyV34SkillDataCorrection(skill, this.weaponRules);
    skill = applyV36SkillDataCorrection(skill, this.weaponRules);
    if(!this.technique.accepts(skill,p))return false;
    skill=classTechnique(skill,p,this.weapon.weaponSubType,this.weaponRules);
    if (this.weaponRules >= 34) {
      skill = applyBasicSkillAdjustmentsV34(skill, this.weapon.weaponSubType, p.basicComboStep ?? 0, this.weaponRules);
    }
    if (preservedTransformFormSpec && !skill.formSpec) {
      skill = { ...skill, formSpec: preservedTransformFormSpec };
    }
    const canDetonateAny =
      (this.weaponRules < 36 && canDetonate(this.legacyRunners)) ||
      (this.weaponRules >= 35 && this.skillPrimitives.hasArmedUnifiedFields());
    if (this.weaponRules >= 13 && skill.id === 'mechanic_d' && !canDetonateAny) return false;
    const isEagleStompFollowup =
      this.weaponRules >= 34 &&
      Boolean(skill.isAirZ) &&
      skill.cooldownSec === 0 &&
      getAirZArchetype(p.classId) === 'eagle_stomp' &&
      (p.airZStompCount ?? 0) > 0 &&
      (p.airZStompCount ?? 0) < 3;
    const bypassCdForV35Cancel =
      this.weaponRules >= 35 &&
      (v35CancelReason === 'elven_chain_rush' || v35CancelReason === 'vanguard_impact_smash');
    const useTransformSubCdV36 = Boolean(this.weaponRules >= 36 && (slotTransform || isTransformBarSubSkillV36));
    const transformCdKeyV36 = isTransformBarSubSkillV36
      ? skill.id
      : (slotTransform?.transformedId ?? skill.id);
    const remCd =
      isEagleStompFollowup || bypassCdForV35Cancel || dkChainCast
        ? 0
        : useTransformSubCdV36
          ? Math.max(
              this.transformBar.getSubSkillCooldown(transformCdKeyV36),
              this.v36TransformCooldowns[transformCdKeyV36] ?? 0,
            )
          : (p.cooldowns[originalCooldownSkillId] ?? 0);
    if (remCd > 0) return false;

    // Gate 5: Strict Lv.85 True Awakening (Y) <-> Linked Awakening (R or T) cooldown lock!
    const linkedSlot = this.trueAwakeningLink === 'first' ? 'R' : 'T';
    const linkedAwakeningSkill = this.classPack.skills.find((s) => s.slotKey === linkedSlot);
    if (skill.slotKey === 'Y' && linkedAwakeningSkill) {
      if ((p.cooldowns[linkedAwakeningSkill.id] ?? 0) > 0) {
        return false;
      }
    }

    const isMag = (this.weaponRules>=13&&deviceOnly(skill.id)) ||
      skill.timeline.hits[0]?.damageMode === 'magical_percent' ||
      skill.timeline.hits[0]?.damageMode === 'magical_fixed';
    const weaponCdMod = 1 + (isMag ? this.weapon.magCdPct : this.weapon.physCdPct) / 100;
    const weaponMpMod = 1 + (isMag ? this.weapon.magMpPct : this.weapon.physMpPct) / 100;
    const shoulderCdr =
      this.weaponRules <= 25 && this.enabledAccessories.has('epic_shoulder_magic_cataclysm')
        ? 0.9
        : 1.0;

    const cmdCdMult = isCommand && discount ? discount.cdMult : 1.0;
    const cmdMpMult = isCommand && discount ? discount.mpMult : 1.0;

    const isChakra85V26 =
      this.weaponRules >= 26 && weaponIdentity(this.weapon.id) === 'm5_epic_chakra_85';
    const chakraSealDiscount = Boolean(
      isChakra85V26 &&
      KUNOICHI_SEAL_SKILL_IDS.has(skill.id) &&
      this.kunChakraWindowUntil > 0 &&
      this.tick <= this.kunChakraWindowUntil
    );
    const chakraCdMult = chakraSealDiscount ? KUNOICHI_CHAKRA_CD_MULT : 1.0;
    const passiveCastModsV36 =
      this.weaponRules >= 36
        ? this.classPassives.collectDamageModifiers({
            jobId: p.classId,
            weaponSubType: this.weapon.weaponSubType,
            awakeningTier: this.awakeningTier,
            weaponRules: this.weaponRules,
            optionalSpLevelsById: this.optionalPassiveSpLevelsV36,
            includeAwakeningPassives: this.awakeningPassivesEnabledV36,
            hpRatio: p.hp / Math.max(1, p.maxHp),
          })
        : null;
    const set=this.activeChronicle,stone=this.trainingStone(skill),runes=this.trainingRunes(skill);
    const buildCd=Math.max(.3,(1-((set?.cooldownReductionPct??0)+(stone?.cooldownReductionPct??0)+(passiveCastModsV36?.cooldownReductionPct??0))/100)*(runes?.cooldown??1));
    const stoneScalePre = this.usesDemoStone ? skill.talismanOverride?.rangeMult : stone?.rangeMult;
    const baseAreaScalePre = (set?.rangeMult ?? 1) * (stoneScalePre ?? 1) * (runes?.range ?? 1);
    const baseMpCost = Math.floor(skill.mpCostBase * weaponMpMod * cmdMpMult);
    const baseCdTicks = Math.round(
      skill.cooldownSec * FIXED_FPS * weaponCdMod * shoulderCdr * cmdCdMult * cooldownRate(this.training, skill) * chakraCdMult * buildCd
    );

    // WS-2 §2.1 P1-3: Compilation-forward BEFORE MP/cube verification, deduction, and cooldown commitment!
    let compiledPlanV36: CompiledCastPlan | null = null;
    if (this.weaponRules >= 36) {
      const { modifiers, chronicleRefundCube } = this.collectCastModifiersForSkillV36(skill);
      compiledPlanV36 = compileEffectiveCastSkill({
        updatedSkills: this.skillPrimitives.updatedSkills,
        revisedCasts: this.skillPrimitives.revisedCasts,
        detailedCasts: this.skillPrimitives.detailedCasts, revision5Casts: this.skillPrimitives.revision5Casts,
        revision6Casts: this.skillPrimitives.revision6Casts,
        skill,
        jobId: p.classId,
        weaponSubType: this.weapon.weaponSubType,
        weaponRules: this.weaponRules,
        buffs: p.buffs,
        isStudioOverride: rawIsStudio,
        isAirborne: p.z > 0,
        getResource: (key) =>
          key === 'asura_seals'
            ? this.discipline.seals
            : key === 'avenger_gauge'
              ? this.professionActions.state.avengerDemonGauge
              : 0,
        baseAreaScale: baseAreaScalePre,
        baseMpCost,
        baseCubeCost: skill.cubeCost,
        baseCooldownTicks: baseCdTicks,
        modifiers,
        chronicleRefundCube,
      });
      skill = compiledPlanV36.skill;
    }

    const mpCost = compiledPlanV36 ? compiledPlanV36.effectiveMpCost : baseMpCost;
    const cubeCost = compiledPlanV36 ? compiledPlanV36.effectiveCubeCost : skill.cubeCost;
    if (p.mp < mpCost) return false;
    if (p.colorlessCubes < cubeCost) return false;

    p.mp -= mpCost;
    if (this.weaponRules >= 36 && !this.legacyV36Playback) spendSkillLifeV36(p, skill);
    p.colorlessCubes -= cubeCost;
    // Commit V36 active-cast flags, pending cancel edge, and Dark Knight chain/energy ONLY AFTER resource checks succeed!
    if (compiledPlanV36) {
      this.v36ActiveCastAbsorbsLegacyExtraHit = compiledPlanV36.absorbsLegacyExtraHit;
      this.v36ActiveCastAppliedPatchIds = new Set(compiledPlanV36.appliedPatchIds);
    } else {
      this.v36ActiveCastAbsorbsLegacyExtraHit = false;
      this.v36ActiveCastAppliedPatchIds.clear();
    }
    v36PendingCancelCommit?.();
    this.v36CurrentCastWasDkChain = dkChainCast;
    if (dkChainCast && dkChainIndexToCommit !== undefined) {
      this.cancelGraph.commitDarkKnightChainPress({
        chainIndex: dkChainIndexToCommit,
        tick: this.tick,
        weaponRules: this.weaponRules,
        skillCooldownSecLookup: (sid) => this.classPack.skills.find((s) => s.id === sid)?.cooldownSec ?? 6,
      });
    } else if (dkCanTimeJump) {
      this.cancelGraph.commitDarkKnightTimeEnergyJump(this.weaponRules);
      dkTimeJumpCast = true;
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: p.x,
        y: p.y,
        z: p.height + 16,
        value: 0,
        kind: 'poise_break',
        label: '时间能量满格 · 6阶 200% 跳发!',
        createdTick: this.tick,
      });
    }

    // Berserker HP sacrifice skills (e.g., Thirst)
    if ((this.weaponRules < 36 || this.legacyV36Playback) && skill.hpCostPct && skill.hpCostPct > 0 && !(this.technique.enabled&&skill.id==='bz_thirst')) {
      const hpLoss = Math.floor((p.maxHp * skill.hpCostPct) / 100);
      p.hp = Math.max(Math.floor(p.maxHp * 0.15), p.hp - hpLoss);
    }

    const finalCdTicks = compiledPlanV36 ? compiledPlanV36.effectiveCooldownTicks : baseCdTicks;
    if (!isEagleStompFollowup && !bypassCdForV35Cancel && !dkChainCast) {
      if (useTransformSubCdV36) {
        this.v36TransformCooldowns[transformCdKeyV36] = finalCdTicks;
        this.transformBar.setSubSkillCooldown(transformCdKeyV36, finalCdTicks);
      } else {
        p.cooldowns[originalCooldownSkillId] = finalCdTicks;
        if (this.weaponRules >= 34) {
          for (const aliasId of getSharedAliasCooldownIds(originalCooldownSkillId, p.classId, this.classPack.skills)) {
            p.cooldowns[aliasId] = Math.max(p.cooldowns[aliasId] ?? 0, finalCdTicks);
          }
        }
      }
    }
    if (chakraSealDiscount) {
      this.kunChakraWindowUntil = 0;
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: p.x,
        y: p.y,
        z: 108,
        value: 0,
        kind: 'status',
        label: '烈焰苦无 · 结印冷却×0.8',
        createdTick: this.tick,
      });
    } else if (isChakra85V26 && skill.id === 'kun_h') {
      this.kunChakraWindowUntil = this.tick + KUNOICHI_CHAKRA_WINDOW_TICKS;
    }

    // Synchronize linked awakening cooldown when True Awakening (Y) fires
    if (skill.slotKey === 'Y' && linkedAwakeningSkill) {
      const linkedCdTicks = Math.round(
        linkedAwakeningSkill.cooldownSec * FIXED_FPS * weaponCdMod * shoulderCdr * buildCd
      );
      p.cooldowns[linkedAwakeningSkill.id] = Math.max(
        p.cooldowns[linkedAwakeningSkill.id] ?? 0,
        linkedCdTicks
      );
    }

    // Apply Buff immediately if skill grants one
    if (skill.buffEffect) {
      const switchingSins = this.weaponRules >= 36 && !this.legacyV36Playback && skill.buffEffect.id === SIN_AURA_ID;
      const bf = switchingSins ? sinAura(skill.buffEffect, this.lastSinAspect) : skill.buffEffect;
      const existing = p.buffs.find((b) => b.id === bf.id);
      const durTicks = buffDuration(skill,this.training);
      if (existing) {
        existing.remainingTicks = durTicks;
        if (switchingSins) {
          existing.name = bf.name;
          existing.skillAttackPct = bf.skillAttackPct ?? 0;
        }
        if(this.weaponRules>=33)existing.strBonus=chronicleStrength(set,skill,this.weaponRules);
        if (this.weaponRules >= 36) {
          if (bf.intBonus !== undefined) existing.intBonus = bf.intBonus;
          if (bf.magCritPct !== undefined) existing.magCritPct = bf.magCritPct;
          if (bf.critDmgPct !== undefined) existing.critDmgPct = bf.critDmgPct;
          if (bf.damageReductionPct !== undefined) existing.damageReductionPct = bf.damageReductionPct;
          existing.attackSpeedPct = bf.attackSpeedPct ?? existing.attackSpeedPct;
          existing.moveSpeedPct = bf.moveSpeedPct ?? existing.moveSpeedPct;
          existing.physCritPct = bf.physCritPct ?? existing.physCritPct;
        }
        if(this.technique.enabled&&skill.id==='bz_thirst')existing.skillAttackPct=bf.skillAttackPct??0;
      } else {
        p.buffs.push({
          id: bf.id,
          name: bf.name,
          remainingTicks: durTicks,
          strBonus: chronicleStrength(set,skill,this.weaponRules),
          ...(this.weaponRules >= 36 && bf.intBonus !== undefined ? { intBonus: bf.intBonus } : {}),
          attackSpeedPct: bf.attackSpeedPct ?? 0,
          moveSpeedPct: bf.moveSpeedPct ?? 0,
          skillAttackPct: bf.skillAttackPct ?? 0,
          physCritPct: bf.physCritPct ?? 0,
          ...(this.weaponRules >= 36 && bf.magCritPct !== undefined ? { magCritPct: bf.magCritPct } : {}),
          ...(this.weaponRules >= 36 && bf.critDmgPct !== undefined ? { critDmgPct: bf.critDmgPct } : {}),
          ...(this.weaponRules >= 36 && bf.damageReductionPct !== undefined
            ? { damageReductionPct: bf.damageReductionPct }
            : {}),
          bleedingTargetBonusPct: bf.bleedingTargetBonusPct ?? 0,
          ...(bf.statusTargetBonusPct ? { statusTargetBonusPct: bf.statusTargetBonusPct } : {}),
        });
      }
      if (bf.id === SILVER_BULLET_BUFF && this.weaponRules >= 36 && this.skillPrimitives.updatedSkills) {
        loadSilverRounds(existing ?? p.buffs[p.buffs.length - 1]!);
      }
    }

    // V34/V36: Grant transformation awakening form buff (under rules >= 36, TransformBarRuntime owns single-source form:* clock!)
    if (this.weaponRules >= 36 && !rawIsStudio) {
      const tfTrigger = this.transformBar.onTriggerSkillCast({
        jobId: p.classId,
        skillId: skill.id,
        buffs: p.buffs,
        tick: this.tick,
        weaponRules: this.weaponRules,
        triggerBaseCooldownTicks: finalCdTicks,
        witchSageStoneDetached: this.classPassives.hasWitchSageStoneDetached(
          p.classId,
          this.awakeningTier,
          this.weaponRules,
          this.awakeningPassivesEnabledV36,
        ),
      });
      if (tfTrigger.activated || tfTrigger.upgraded) {
        this.syncV36HotbarDynamicOverlays();
      } else {
        const formBuff = getTransformationAwakeningBuff(skill.id, this.weaponRules);
        if (formBuff) {
          const existingForm = p.buffs.find((b) => b.id === formBuff.id);
          if (existingForm) existingForm.remainingTicks = formBuff.durationTicks;
          else {
            p.buffs.push({
              id: formBuff.id,
              name: formBuff.name,
              remainingTicks: formBuff.durationTicks,
              strBonus: 0,
              attackSpeedPct: 8,
              moveSpeedPct: 8,
              skillAttackPct: 0,
              physCritPct: 0,
              bleedingTargetBonusPct: 0,
            });
          }
        }
      }
    } else if (this.weaponRules >= 34 && !rawIsStudio) {
      const formBuff = getTransformationAwakeningBuff(skill.id, this.weaponRules);
      if (formBuff) {
        const existingForm = p.buffs.find((b) => b.id === formBuff.id);
        if (existingForm) {
          existingForm.remainingTicks = formBuff.durationTicks;
        } else {
          p.buffs.push({
            id: formBuff.id,
            name: formBuff.name,
            remainingTicks: formBuff.durationTicks,
            strBonus: 0,
            attackSpeedPct: 8,
            moveSpeedPct: 8,
            skillAttackPct: 0,
            physCritPct: 0,
            bleedingTargetBonusPct: 0,
          });
        }
      }
    }

    const passiveSpeedV36 = !passiveCastModsV36
      ? 0
      : skill.scalingMode === 'cast_speed'
        ? passiveCastModsV36.castSpeedPct
        : skill.scalingMode === 'attack_speed'
          ? passiveCastModsV36.attackSpeedPct
          : 0;
    const speedPct =
      skill.scalingMode === 'attack_speed'
        ? this.getEffectiveAttackSpeedPct() + passiveSpeedV36 - (this.weaponRules >= 3 && skill.id === 'wm_sst' ? this.weapon.attackSpeedPct : 0)
        : skill.scalingMode === 'cast_speed'
          ? this.weapon.castSpeedPct +
            passiveSpeedV36 +
            (this.weaponRules >= 36
              ? this.skillPrimitives.collectActiveAuraModsV36(p.x, p.y, this.enemy.x, this.enemy.y).atkSpdPct
              : 0)
          : 0;
    const primSpec =
      compiledPlanV36
        ? compiledPlanV36.formSpec
        : this.weaponRules >= 34
          ? lookupSkillFormSpec(skill, p.classId, this.weaponRules, rawIsStudio)
          : null;
    const frustArmedForPrimitive = Boolean(
      this.weaponRules >= 34 &&
      primSpec &&
      p.classId === 'asura' &&
      skill.id === 'asura_h' &&
      this.professionActions.state.asuraFrustrationArmed
    );
    if (frustArmedForPrimitive) {
      this.professionActions.state.asuraFrustrationArmed = false;
    }
    if (this.weaponRules >= 27) {
      skill = this.professionActions.transformSkillOnCast(this.buildProfessionCallbacksV27(), skill);
    }
    const retainSealsOnDownV34 = Boolean(
      this.weaponRules >= 34 &&
      skill.id === 'asura_w' &&
      (this.professionActions.state.asuraRetainSealsOnW || this.lastStepInputDown)
    );
    if(this.weaponRules>=13){
      const retainSeals = this.weaponRules >= 27 && this.professionActions.state.asuraRetainSealsOnW ? 2 : 0;
      if (this.weaponRules >= 27) this.professionActions.state.asuraRetainSealsOnW = false;
      const skipAsuraWSealSpend = Boolean(this.weaponRules >= 34 && primSpec?.charge && skill.id === 'asura_w');
      skill=this.discipline.begin(skill,this.tick,!!p.activeSkill&&this.discipline.mayLink(p.activeSkill,skill,p.skillTick,p.skillEffectiveTotalTicks,this.weaponRules),retainSeals,skipAsuraWSealSpend,this.weaponRules);
    }
    let effectiveTotal = computeEffectiveTicks(
      skill.timeline.totalTicks,
      speedPct,
      skill.scalingMode
    );
    if (
      this.weaponRules >= 26 &&
      skill.scalingMode !== 'fixed' &&
      p.statuses &&
      hasActiveStatus(p.statuses, 'slow')
    ) {
      effectiveTotal = applySlowToScalableTicks(effectiveTotal, true);
    }

    p.state = 'skill';
    this.restorePlayerStandHeight();
    if (this.weaponRules >= 34 && skill.isDashAttack && isGunnerSlideJob(p.classId)) {
      p.height = PLAYER_SLIDE_HEIGHT;
    }
    if(this.weaponRules>=13){
      const delegateCharge = Boolean(primSpec?.delegation?.replacesLegacyCharge || primSpec?.charge);
      const delegateRepeat = Boolean(primSpec?.delegation?.replacesLegacyRepeat || primSpec?.rekka);
      const delegateGather = Boolean(primSpec?.channel?.pullStrength);
      skill=this.control.prepare(skill,this.weapon.weaponSubType,this.weaponRules>=25?p.classId:undefined,delegateCharge);
      if (preservedTransformFormSpec && !skill.formSpec) {
        skill = { ...skill, formSpec: preservedTransformFormSpec };
      }
      const stoneScale=this.usesDemoStone?skill.talismanOverride?.rangeMult:stone?.rangeMult;
      const effectiveControlAreaScale =
        compiledPlanV36
          ? compiledPlanV36.areaScaleMult
          : (set?.rangeMult??1)*(stoneScale??1)*(runes?.range??1);
      this.control.start(skill,this.weapon.weaponSubType,this.weaponRules,p.classId,
        effectiveControlAreaScale,
        primSpec ? { charge: delegateCharge, repeat: delegateRepeat, gather: delegateGather } : undefined,
        this.weaponRules >= 36 ? inputSource : undefined, this.skillPrimitives.revisedCasts);
    }
    if (this.weaponRules >= 36) {
      const cgCastRes = this.cancelGraph.onSkillCast({
        jobId: p.classId,
        skill,
        weaponRules: this.weaponRules,
        wasCancelCast: this.v36CurrentCastWasCancel,
        wasDkChainCast: this.v36CurrentCastWasDkChain,
        wasDkTimeJumpCast: dkTimeJumpCast,
      });
      if (cgCastRes.elvenFinisher && cgCastRes.elvenFinisher.consumedSteps > 0) {
        this.control.areaScale *= cgCastRes.elvenFinisher.bonusAreaMult;
        this.floatingNumbers.push({
          id: this.nextFloatingId++,
          x: p.x,
          y: p.y,
          z: p.height + 16,
          value: 0,
          kind: 'poise_break',
          label: `盾剑突袭消耗 ${cgCastRes.elvenFinisher.consumedSteps}C (×${cgCastRes.elvenFinisher.bonusDamageMult.toFixed(2)})`,
          createdTick: this.tick,
        });
      }
    }
    p.activeSkill = skill;
    if (this.weaponRules >= 36) {
      this.v36ActiveCastInputSource = inputSource ?? null;
    }
    this.hitstopInput.clear();
    this.castTick=this.tick;
    if (this.weaponRules >= 36 && skill.secondaryTrigger && !primSpec?.charge) {
      this.armSecondaryTriggerV36(skill, this.castTick);
    }
    if (this.weaponRules >= 35) {
      if (!v35CancelReason) {
        this.v35ClassSystems.clearCastScopedBuffs();
      }
      this.v35ClassSystems.onSkillCast({
        jobId: p.classId,
        skill,
        tick: this.tick,
        castTick: this.castTick,
        weaponRules: this.weaponRules,
        chargeRatio: 0,
      });
    }
    if (this.weaponRules >= 36 && skill.id === 'crusader_holy_shatter') {
      const walls = this.skillPrimitives.consumeProjectilesByTag('crusader_wall_target');
      if (walls.length > 0 && skill.timeline.hits.length > 0) {
        const baseHit = skill.timeline.hits[0]!;
        skill = {
          ...skill,
          timeline: {
            ...skill.timeline,
            hits: [
              {
                ...baseHit,
                hitbox: { x: [-360, 360], y: [-240, 240], z: [0, 200] },
                damageMode: 'magical_fixed',
                percentValue: 0,
                fixedValue: 51300,
                statusInflict: { type: 'blind', chance: 0.8, basePower: 0, durationTicks: 180 },
              },
            ],
          },
        };
        if(this.skillPrimitives.updatedSkills)this.control.adoptTimeline(p.activeSkill,skill);
        p.activeSkill = skill;
        this.floatingNumbers.push({
          id: this.nextFloatingId++,
          x: p.x,
          y: p.y,
          z: 122,
          value: 0,
          kind: 'poise_break',
          label: caption("碎晶圣光 · 碎盾核爆 51,300!"),
          createdTick: this.tick,
        });
      }
    }
    if (this.weaponRules >= 34) {
      const startedPrim = this.skillPrimitives.startCast(
        this.buildSkillPrimitiveAdapter(),
        skill,
        effectiveTotal,
        {
          frustrationActive: frustArmedForPrimitive,
          applyFrustrationDamageBonus: true,
          isStudioOverride: rawIsStudio,
          retainSealsOnDown: retainSealsOnDownV34,
          inputSource: this.weaponRules >= 36 ? inputSource : undefined,
          ...(compiledPlanV36 ? { compiledPlan: compiledPlanV36 } : {}),
        },
      );
      if (startedPrim) {
        this.primitiveCastSkills.set(startedPrim.castId, skill);
        if (this.primitiveCastSkills.size > 32) {
          const oldest = this.primitiveCastSkills.keys().next().value;
          if (oldest !== undefined) this.primitiveCastSkills.delete(oldest);
        }
      }
    }
    if (this.weaponRules >= 36) {
      if (skill.id === 'summoner_g') {
        this.skillPrimitives.applySummonFrenzy(360, 0.68, 1.3);
      } else if (skill.id === 'summoner_a') {
        this.skillPrimitives.applySummonWhipBuff(300, 0.8, 1.15);
      } else if (skill.id === 'summoner_mark_target') {
        if (this.enemy.hp > 0) {
          this.skillPrimitives.setFieldFocusTarget(0, this.tick + 720);
        }
      } else if (skill.id === 'summoner_spirit_sacrifice') {
        this.skillPrimitives.executeSpiritSacrifice(this.buildSkillPrimitiveAdapter(),undefined,skill);
      } else if (skill.id === 'summoner_wait_rally') {
        const nextHold = !this.skillPrimitives.isSummonsHoldFire();
        this.skillPrimitives.setSummonsHoldFire(nextHold, nextHold ? this.tick + 210 : 0);
      } else if (skill.id === 'asura_wave_burst') {
        this.discipline.seals = Math.min(5, this.discipline.seals + 2);
      } else if (skill.id === 'avenger_metamorphosis_drain') {
        if (this.legacyV36Playback) {
          const minHp = Math.max(1, Math.floor(p.maxHp * .1));
          if (p.hp > minHp) p.hp = Math.max(minHp, p.hp - Math.floor(p.maxHp * .08));
        }
        p.mp = Math.min(p.maxMp, p.mp + Math.round(p.maxMp * 0.18));
        this.professionActions.state.avengerDemonGauge = Math.min(
          5,
          this.professionActions.state.avengerDemonGauge + 3,
        );
      } else if (skill.id === 'crusader_slow_heal') {
        this.v36SlowHealRemainingTicks = 360;
        this.v36SlowHealNextPulseTick = this.tick + 30;
        if (this.tick > this.v36SlowHealBuffUntilTick) {
          this.v36SlowHealStacks = 0;
        }
        this.v36SlowHealStacks = Math.min(2, this.v36SlowHealStacks + 1);
        this.v36SlowHealBuffUntilTick = this.tick + 720;
        const slowBuff = p.buffs.find((b) => b.id === 'buff_crusader_slow_heal');
        const intVal = 180 * this.v36SlowHealStacks;
        if (slowBuff) {
          slowBuff.name = `渐愈 ×${this.v36SlowHealStacks}`;
          slowBuff.remainingTicks = 720;
          slowBuff.intBonus = intVal;
        } else {
          p.buffs.push({
            id: 'buff_crusader_slow_heal',
            name: `渐愈 ×${this.v36SlowHealStacks}`,
            remainingTicks: 720,
            strBonus: 0,
            intBonus: intVal,
            attackSpeedPct: 0,
            moveSpeedPct: 0,
            skillAttackPct: 0,
            physCritPct: 0,
            bleedingTargetBonusPct: 0,
          });
        }
      } else if (skill.id === 'crusader_life_fountain') {
        const lfBuff = p.buffs.find((b) => b.id === 'buff_crusader_life_fountain');
        if (lfBuff) {
          lfBuff.remainingTicks = 1800;
          lfBuff.attackSpeedPct = 16;
          lfBuff.moveSpeedPct = 16;
          lfBuff.skillAttackPct = 10;
        } else {
          p.buffs.push({
            id: 'buff_crusader_life_fountain',
            name: '灵泉复苏',
            remainingTicks: 1800,
            strBonus: 0,
            attackSpeedPct: 16,
            moveSpeedPct: 16,
            skillAttackPct: 10,
            physCritPct: 0,
            bleedingTargetBonusPct: 0,
          });
        }
      } else if (skill.id === 'crusader_healing_wind') {
        this.v36HealingWindRemainingTicks = 180;
        this.v36HealingWindNextPulseTick = this.tick + 30;
      } else if (skill.id === 'alt_lifeair') {
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.05), '生命之风');
      } else if (skill.id === 'ek_nature_guardian') {
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.25), 1200, true);
        const ngBuff = p.buffs.find((b) => b.id === 'buff_ek_nature_guardian');
        if (ngBuff) ngBuff.remainingTicks = 1200;
        else {
          p.buffs.push({
            id: 'buff_ek_nature_guardian',
            name: '森灵庇佑',
            remainingTicks: 1200,
            strBonus: 0,
            attackSpeedPct: 0,
            moveSpeedPct: 0,
            skillAttackPct: 0,
            physCritPct: 0,
            bleedingTargetBonusPct: 0,
          });
        }
      } else if (skill.id === 'nen_master_ultimate_guard') {
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.85), 360, false);
      } else if (skill.id === 'rog_double_jump') {
        if (p.z > 0) {
          p.vz = Math.max(p.vz, 440);
        } else {
          p.invulnTicks = Math.max(p.invulnTicks, 14);
          this.v35ClassSystems.grantRogueStarsV36(1, this.weaponRules);
        }
      } else {
        this.applyV36VoyageCastSupportEffects(skill);
      }
    }
    this.technique.begin(skill,p,this.tick,[this.enemy],
      this.enemy.def.aiArchetype==='mirror_slayer_apc',this.crystalElement,powerRate(this.training,skill),WALKABLE_X_MAX,this.control.areaScale);
    p.tempestRoute=planTempest(p,[this.enemy],skill,WALKABLE_X_MAX,this.control.areaScale);
    p.gauntletScale=skill.timeline.hits[0]?.vfxType===FIST_CHARGE
      ?(this.weaponRules>=33?this.control.areaScale:this.talismanEnabled&&skill.talismanOverride?skill.talismanOverride.rangeMult:1):undefined;
    p.skillTick = 0;
    p.skillRawTotalTicks = skill.timeline.totalTicks;
    p.skillEffectiveTotalTicks = effectiveTotal;
    if(set?.signatureSkillId===skill.id && set.id.endsWith('_A'))chronicleRecovery(p,skill);
    p.firedHitIndices = new Set();
    p.hasHitCurrentAction = false;
    p.lastCommandDiscount = isCommand && discount ? discount : null;
    this.clearWarpGrabState();
    this.castStatusOnceTargets.clear();
    if (this.weaponRules >= 26 && skill.isGrab) {
      this.tryAcquireWarpGrabLock(skill);
    }

    if (isCommand) {
      this.dpsMetrics.commandCasts += 1;
    }

    this.events.push({
      tick: this.tick,
      type: 'skill_cast',
      skillId: skill.id,
      castTick: this.castTick,
      awakeningTier: this.weaponRules >= 10 ? awakeningTier(skill) : undefined,
      ...(isHandBeat(skill.timeline.hits[0]?.vfxType)?{vfxType:skill.timeline.hits[0].vfxType}:{}),
      weaponSubType: this.weapon.weaponSubType,
      text: isCommand ? `手搓 ${skillName(skill)}` : skillName(skill),
      x: p.x,
      y: p.y,
      z: p.z,
    });
    if (this.weaponRules >= 36 && skill.id.startsWith('steal_')) {
      if (skill.id === 'steal_slayer_bremen') {
        placeStolenBremen(this.professionActions.state, p, this.tick, WALKABLE_X_MAX);
      } else {
        const field = stolenFieldV36(skill.id);
        if (field) {
          this.skillPrimitives.spawnUnifiedField(this.buildSkillPrimitiveAdapter(), skill.id, skill.slotKey, field, this.control.areaScale);
          this.events.push({ tick: this.tick, type: 'runner_deployed', skillId: skill.id, x: p.x, y: p.y, z: 0 });
        }
      }
    }
    if (this.weaponRules >= 36) {
      // Single-track V36: zero writes to legacyRunners; mechanic_a/s/d route solely through SkillPrimitiveRuntime!
      if (skill.id === 'mechanic_a' || skill.id === 'mechanic_s') {
        this.events.push({ type: 'runner_deployed', tick: this.tick, skillId: skill.id, x: p.x, y: p.y, z: 0 });
      } else if (skill.id === 'mechanic_d' && this.skillPrimitives.hasArmedUnifiedFields()) {
        this.skillPrimitives.detonateUnifiedFields(
          this.buildSkillPrimitiveAdapter(),
          skill.id,
          skill.slotKey,
          powerRate(this.training, skill),
        );
      }
    } else if(this.weaponRules>=13 && isFieldAction(skill.id) && !primSpec?.delegation?.replacesLegacyZone){
      this.placeFieldDevice(skill);
    }else if (this.weaponRules >= 35 && primSpec?.delegation?.replacesLegacyZone) {
      if (skill.id === 'mechanic_a' || skill.id === 'mechanic_s') {
        this.events.push({ type: 'runner_deployed', tick: this.tick, skillId: skill.id, x: p.x, y: p.y, z: 0 });
      } else if (skill.id === 'mechanic_d' && this.skillPrimitives.hasArmedUnifiedFields()) {
        const det = this.skillPrimitives.detonateUnifiedFields(
          this.buildSkillPrimitiveAdapter(),
          skill.id,
          skill.slotKey,
          powerRate(this.training, skill),
        );
        for (const blast of det.blasts) {
          this.events.push({
            tick: this.tick,
            type: 'runner_burst',
            skillId: skill.id,
            x: blast.x,
            y: blast.y,
            z: 12,
            value: blast.damage,
          });
        }
      }
    }else if (this.weaponRules >= 4 && this.weaponRules < 13 && skill.id === 'mechanic_a') {
      const bot = deployRunner(this.nextRunnerId++, p, runnerBaseDamage(this.weapon.baseStats.magAtk, 85));
      this.legacyRunners.push(bot);
      this.events.push({ type: 'runner_deployed', tick: this.tick, x: bot.x, y: bot.y, z: 0 });
    }

    return true;
  }

  private resolvePlayerHitbox(
    skill: SkillDefinition,
    hit: SkillHitEvent,
    worldBox: AABB3D,
    damageScaleOverride = 1.0,
    customLabel?: string,
    primitiveCtx?: {
      castId: number;
      castTick: number;
      poiseMult: number;
      isGrabCannon: boolean;
      isProjectile: boolean;
      isFieldPulse: boolean;
      elementOverride: ElementType | null;
      elementSnapshot?: ElementType | 'neutral' | null;
      overloadDamageMult?: number;
      overloadDefPenPct?: number;
      paramSnapshot?: EntityParamSnapshotV36;
      isShadowReplay?: boolean;
      contactOverride?: Vec3;
      silverRound?: boolean;
    },
    silverRound = primitiveCtx?.silverRound ?? false,
  ): boolean {
    const e = this.enemy;
    // F01: Re-validate & clear any stale startup warp-grab lock on the FIRST active hit tick
    // BEFORE early-returning on invulnerability or quick_rebound!
    let verifiedWarpGrab = false;
    if (!primitiveCtx && this.weaponRules >= 26 && skill.isGrab && this.warpGrabLock && !this.warpGrabLock.consumed) {
      if (
        this.warpGrabLock.castTick === this.castTick &&
        this.warpGrabLock.targetUid === 0 &&
        revalidateWarpGrabTarget(this.player, this.buildEnemyGrabInfo(), worldBox) &&
        this.technique.canConnect(e, skill, hit)
      ) {
        verifiedWarpGrab = true;
        this.warpGrabLock.consumed = true;
      } else {
        this.warpGrabLock = null;
      }
    }

    if (e.invulnTicks > 0 || e.state === 'quick_rebound') {
      return false;
    }

    const enemyHurtbox = buildHurtbox(
      e.x,
      e.y,
      e.z,
      e.state,
      e.def.hurtboxHalfW,
      e.def.hurtboxHalfY,
      e.def.hurtboxHeight
    );

    // Warp-Grab check (§1.4 / B1-02):
    let hitDetected = primitiveCtx ? true : aabbOverlap3D(worldBox, enemyHurtbox) &&
      (!hit.sweep || overlapsSweep(worldBox, enemyHurtbox));
    let isWarpGrab = false;
    const isGrabCannon = primitiveCtx
      ? primitiveCtx.isGrabCannon
      : this.weaponRules >= 26
        ? skill.isGrab && isGrabCannonTarget({
            anchored: e.def.anchored,
            tier: e.def.tier,
            toughnessPhase: e.toughness.phase,
            isSuperArmored: e.def.tier !== 'normal' && e.toughness.phase === 'active',
          })
        : skill.isGrab && (e.def.anchored || e.toughness.phase === 'active' && e.def.tier !== 'normal');

    if (!primitiveCtx && !hitDetected && skill.isGrab) {
      if (this.weaponRules >= 26) {
        if (verifiedWarpGrab) {
          hitDetected = true;
          isWarpGrab = true;
        }
      } else if (skill.warpGrabRangePx) {
        const dist = Math.hypot(e.x - this.player.x, e.y - this.player.y);
        if (this.tick - this.player.lastHitEnemyTick <= 8 && dist <= skill.warpGrabRangePx) {
          hitDetected = true;
          isWarpGrab = true;
        }
      }
    }

    if (!hitDetected||(!primitiveCtx&&!this.technique.canConnect(e,skill,hit))) return false;

    // V34 (WS-B B1): OTG admission gate (high standing basic zMin=26 / canHitDowned=false cannot connect on grounded downed targets!)
    if (this.weaponRules >= 34 && e.state === 'downed' && e.z === 0 && !skill.isGrab && !primitiveCtx?.isProjectile && !primitiveCtx?.isFieldPulse) {
      if (!canHitDownedTargetV34(hit, worldBox)) {
        return false;
      }
    }

    // B2-07: Blind hit-rate gate (-25 percentage points) rolled strictly BEFORE crit/status/wake!
    if (this.weaponRules >= 26 && this.player.statuses && hasActiveStatus(this.player.statuses, 'blind')) {
      if (!rollBlindHitCheck(true, this.rng.combat)) {
        this.floatingNumbers.push({
          id: this.nextFloatingId++,
          x: e.x,
          y: e.y,
          z: e.z + e.def.hurtboxHeight + 12,
          value: 0,
          kind: 'status',
          label: 'MISS (失明)',
          createdTick: this.tick,
        });
        return false;
      }
    }

    // Grab vs Grab-Cannon detection
    if (!primitiveCtx && skill.isGrab && !isGrabCannon) {
      if (this.weaponRules >= 26) {
        if (!this.grabSnappedTargets.has(0)) {
          const snap = computeGrabSnapPosition(this.player);
          e.x = snap.x;
          e.y = snap.y;
          this.grabSnappedTargets.add(0);
          if (this.weaponRules >= 36) {
            this.events.push({
              tick: this.tick,
              type: 'grab_confirm',
              skillId: skill.id,
              targetUid: 0,
              text: '抓取判定!',
              x: e.x,
              y: e.y,
              z: 40,
            });
          }
          if (isWarpGrab) {
            this.events.push({ tick: this.tick, type: 'hit', text: '扯技吸附!', x: e.x, y: e.y, z: 40 });
          }
        }
      } else {
        // Snap grabbable enemy to front anchor
        e.x = clamp(this.player.x + this.player.facing * 56, WALKABLE_X_MIN, WALKABLE_X_MAX);
        e.y = this.player.y;
        if (isWarpGrab) {
          this.events.push({ tick: this.tick, type: 'hit', text: '扯技吸附!', x: e.x, y: e.y, z: 40 });
        }
      }
    } else if (isGrabCannon && !(this.weaponRules >= 35 && primitiveCtx)) {
      if (this.weaponRules < 26 || !this.grabSnappedTargets.has(0)) {
        if (this.weaponRules >= 26) this.grabSnappedTargets.add(0);
        this.events.push({
          tick: this.tick,
          type: 'grab_cannon',
          text: '抓轰炮 ×1.8削韧!',
          x: e.x,
          y: e.y,
          z: 60,
        });
      }
    }

    // Counter & Back-Attack detection
    const isCounter = e.aiState === 'windup' || e.aiState === 'active_attack';
    const isBack = isBackAttackHit(this.player.x, e.x, e.facing);
    const isGroggy = e.toughness.phase === 'groggy';

    // Assemble 10-Multiplier Damage Inputs (Q11: v26 Launcher Hand Cannon & Kunoichi Chakra parity!)
    const wpnIdentityV26 = this.weaponRules >= 26 ? weaponIdentity(this.weapon.id) : null;
    const isHandCannon85V26 = wpnIdentityV26 === 'm3_epic_hand_cannon_85';
    const isChakra85V26 = wpnIdentityV26 === 'm5_epic_chakra_85';
    const skillAttackMults: number[] = isHandCannon85V26
      ? []
      : [...(this.weapon.modifiers.skillAttackMultipliers ?? [])];
    if (
      isHandCannon85V26 &&
      this.player.classId === 'launcher' &&
      LAUNCHER_HEAVY_SKILL_IDS.has(skill.id)
    ) {
      skillAttackMults.push(0.28);
    }
    const trainingGain =
      this.weaponRules >= 36 && primitiveCtx?.paramSnapshot
        ? primitiveCtx.paramSnapshot.trainingRateSnapshot - 1
        : powerRate(this.training, skill) - 1;
    if(trainingGain)skillAttackMults.push(trainingGain);
    const setPower=chroniclePower(this.activeChronicle,skill);
    if(setPower)skillAttackMults.push(setPower);
    const stone=this.trainingStone(skill),runes=this.trainingRunes(skill);
    if(stone)skillAttackMults.push(stone.skillAtkBonusPct/100);
    if(runes && runes.damage!==1)skillAttackMults.push(runes.damage-1);
    const extra=this.technique.attackBonus();
    if(extra)skillAttackMults.push(extra/100);
    const classPassiveModsV36 =
      this.weaponRules >= 36
        ? this.classPassives.collectDamageModifiers({
            jobId: this.player.classId,
            weaponSubType: this.weapon.weaponSubType,
            awakeningTier: this.awakeningTier,
            weaponRules: this.weaponRules,
            optionalSpLevelsById: this.optionalPassiveSpLevelsV36,
            includeAwakeningPassives: this.awakeningPassivesEnabledV36,
            hpRatio: this.player.hp / Math.max(1, this.player.maxHp),
          })
        : null;
    const univBonusesV36 =
      this.weaponRules >= 36
        ? computeUniversalRuntimeBonusesV36(this.universalSkillLevelsV36, this.weaponRules)
        : null;
    if (classPassiveModsV36 && classPassiveModsV36.skillAtkMults.length > 0) {
      skillAttackMults.push(...classPassiveModsV36.skillAtkMults);
    }
    for (const b of this.player.buffs) {
      if (b.skillAttackPct > 0) skillAttackMults.push(b.skillAttackPct / 100);
    }

    // Berserker Blood Awakening low-HP Skill Attack bonus (up to +32%, frozen pre-hit before frenzy heal!)
    if (this.player.classId === 'berserker') {
      const awakeBonus =
        this.weaponRules >= 26
          ? computeBerserkerAwakening(this.player.hp, this.player.maxHp).skillAttackBonusRatio
          : (clamp(1 - this.player.hp / this.player.maxHp, 0, 0.75) / 0.75) * 0.32;
      if (awakeBonus > 0) skillAttackMults.push(awakeBonus);
    }

    // Berserker Thirst & V34 general statusTargetBonusPct (also works on Machine translated Oil Leak / 10x Poison without double-counting!)
    const isBleeding = e.statuses.some((s) => s.type === 'bleeding');
    if (this.weaponRules >= 34) {
      const statusBonusRatios = collectStatusTargetBonusRatiosV34(e.statuses, this.player.buffs);
      for (const ratio of statusBonusRatios) {
        skillAttackMults.push(ratio);
      }
    } else if (isBleeding) {
      for (const b of this.player.buffs) {
        if (b.bleedingTargetBonusPct > 0) {
          skillAttackMults.push(b.bleedingTargetBonusPct / 100);
        }
      }
    }

    // Weapon Master 5-sword SST Zanbato multiplier
    if (this.weaponRules < 3 && skill.id === 'wm_sst' && this.weapon.weaponSubType === 'zanbato') {
      skillAttackMults.push(0.3);
    }

    const primaryYellows: number[] = [];
    const extraYellows: number[] = [];
    const whiteEntries: WhiteDamageEntry[] = isHandCannon85V26
      ? [{ valuePct: 20, element: 'fire', label: caption("雷台司令手炮 20% 火白字") }]
      : isChakra85V26
        ? [{ valuePct: 30, element: 'fire', label: '烈焰苦无 30% 火白字' }]
        : [...(this.weapon.modifiers.bonusWhiteDamage ?? [])];

    // Balmung empty quick-slot bonus (+5% per empty slot up to 60%; V36 uses ADR-6 resolveEffectiveEmptyShortcuts)
    if (this.weapon.modifiers.dynamicPrimaryYellowPerEmptySlotPct) {
      const emptyCount =
        this.weaponRules >= 36
          ? this.getBalmungEmptySummary().effectiveEmptyCount
          : this.emptyQuickSlots.size;
      const bonus = Math.min(
        this.weapon.modifiers.dynamicPrimaryYellowMaxPct ?? 60,
        emptyCount * this.weapon.modifiers.dynamicPrimaryYellowPerEmptySlotPct
      );
      if (bonus > 0) primaryYellows.push(bonus);
    }

    // Accessory toggles
    if (this.enabledAccessories.has('legendary_neck_vilmark_scream')) {
      primaryYellows.push(10);
    }
    const halgiBonus = this.enabledAccessories.has('unique_ring_halgi_bone') ? 40 : 0;
    const basicMult = this.enabledAccessories.has('epic_shoulder_magic_cataclysm') ? 2.5 : 1.0;

    const passiveElemV36 = classPassiveModsV36?.elemDamageBonus ?? 0;
    const attackerElems: Record<ElementType, number> = {
      fire:
        this.classPack.baseStats.elemStats.fire +
        passiveElemV36 +
        (isHandCannon85V26
          ? 26
          : isChakra85V26
            ? 60
            : (this.weapon.modifiers.fireDamageBonus ?? 0)),
      ice: this.classPack.baseStats.elemStats.ice + passiveElemV36 + (this.weapon.modifiers.iceDamageBonus ?? 0),
      light:
        this.classPack.baseStats.elemStats.light +
        passiveElemV36 +
        (isHandCannon85V26 ? 26 : (this.weapon.modifiers.lightDamageBonus ?? 0)),
      dark: this.classPack.baseStats.elemStats.dark + passiveElemV36 + (this.weapon.modifiers.darkDamageBonus ?? 0),
    };

    if (this.enabledAccessories.has('epic_set_elemental_dropper')) {
      extraYellows.push(12);
      // Elemental Dropper adds 15% elemental white of highest element
      const bestEl = (Object.keys(attackerElems) as ElementType[]).sort(
        (a, b) => attackerElems[b] - attackerElems[a]
      )[0];
      whiteEntries.push({ valuePct: 15, element: bestEl, label: caption("四象元素白字") });
    }

    let physCritRate =
      this.classPack.baseStats.physCritPct +
      this.weapon.baseStats.physCritPct +
      (isBack ? 10 : 0) +
      (classPassiveModsV36?.physCritPct ?? 0) +
      (univBonusesV36 ? univBonusesV36.physCritPct + (isBack ? univBonusesV36.physBackCritPct : 0) : 0);
    let magCritRate =
      this.classPack.baseStats.magCritPct +
      this.weapon.baseStats.magCritPct +
      (isBack ? 10 : 0) +
      (classPassiveModsV36?.magCritPct ?? 0) +
      (univBonusesV36 ? univBonusesV36.magCritPct + (isBack ? univBonusesV36.magBackCritPct : 0) : 0);
    for (const b of this.player.buffs) {
      physCritRate += b.physCritPct;
      magCritRate += this.weaponRules >= 36 ? (b.magCritPct ?? b.physCritPct) : b.physCritPct;
    }

    const preStatus = readPreHitStatusSnapshot(e.statuses, (e.brawlerNetVulnUntil ?? 0) > this.tick);
    const isSleeping = preStatus.isSleeping;
    const isPetrified = preStatus.isPetrified;
    if (this.weaponRules >= 26 && preStatus.hasBrawlerNetVuln) {
      skillAttackMults.push(BRAWLER_NET_VULN_RATIO);
    }

    let effectiveDamageMode = hit.damageMode;
    if (this.weaponRules >= 36 && this.player.classId === 'exorcist') {
      const chakra = this.professionActions.state.exorcistChakra;
      if (chakra === 'passion') effectiveDamageMode = 'physical_percent';
      else if (chakra === 'luminous') effectiveDamageMode = 'magical_percent';
    }

    const rawStr = this.getEffectiveStr() + this.technique.statBonus();
    const rawInt = this.getEffectiveInt();
    const colorlessBonus = this.weaponRules >= 29 && this.crystalContractMode === 'colorless';
    const rawPhysAtk = this.classPack.baseStats.physAtkBase + this.weapon.baseStats.physAtk + (colorlessBonus ? 45 : 0);
    const rawMagAtk = this.classPack.baseStats.magAtkBase + this.weapon.baseStats.magAtk + (colorlessBonus ? 45 : 0);
    const rawIndepAtk = this.classPack.baseStats.indepAtkBase + this.weapon.baseStats.indepAtk + (colorlessBonus ? 65 : 0);

    const profileV26 =
      this.weaponRules >= 26
        ? resolveAttackProfile({
            jobId: this.player.classId,
            damageMode: effectiveDamageMode,
            commonStr: rawStr,
            commonInt: rawInt,
            basePhysAtkNoEnchant: rawPhysAtk,
            baseMagAtkNoEnchant: rawMagAtk,
            indepAtk: rawIndepAtk,
            physCritPct: physCritRate,
            magCritPct: magCritRate,
          })
        : null;

    const modsV26 =
      this.weaponRules >= 26
        ? resolveDamageModifiersV26({
            skillId: skill.id,
            attackerLevel: 85,
            weaponTemplateId: this.weapon.id,
            terraniteBreakActive: (e.terraniteBreakUntil ?? 0) > this.tick,
            riftBreakActive: (e.riftBreakUntil ?? 0) > this.tick,
            accessories: [],
            extraHalgiBonusPct: halgiBonus,
          })
        : null;

    const playerCursed = this.weaponRules >= 26 && !!this.player.statuses && hasActiveStatus(this.player.statuses, 'curse');
    const projectedStats =
      this.weaponRules >= 26
        ? projectStatsWithCurseAndAura({
            baseStr: profileV26 ? profileV26.str : rawStr,
            baseInt: profileV26 ? profileV26.int : rawInt,
            baseDefense: e.def.defense,
            isCursed: playerCursed,
          })
        : null;
    const targetDefenseV26 =
      this.weaponRules >= 26 && preStatus.isCursed
        ? Math.floor(e.def.defense * 0.8)
        : e.def.defense;

    const hitIdxV27 = this.weaponRules >= 27 ? skill.timeline.hits.indexOf(hit) : 0;
    const profTargetV27 = this.weaponRules >= 27 ? this.asProfessionEnemyTarget() : null;
    const profModsV27 =
      this.weaponRules >= 27 && profTargetV27
        ? this.professionActions.collectDamageMods(
            this.buildProfessionCallbacksV27(),
            skill,
            hitIdxV27,
            profTargetV27,
          )
        : null;
    const useProjOverloadSnap =
      this.weaponRules >= 36 &&
      Boolean(primitiveCtx?.isProjectile && primitiveCtx.elementSnapshot !== undefined) &&
      this.player.classId === 'spitfire' &&
      SPITFIRE_OVERLOAD_SKILLS.has(skill.id);
    if (useProjOverloadSnap && profModsV27) {
      // V36 (WS-0 #8): In-flight projectile obeys its creation-time snapshot exclusively.
      profModsV27.forcedElement = undefined;
      profModsV27.extraPctDefPen = 0;
      profModsV27.extraSkillAtkMults = [];
      if (primitiveCtx!.elementSnapshot === 'neutral') {
        if ((primitiveCtx!.overloadDamageMult ?? 1) > 1.0001) {
          profModsV27.extraSkillAtkMults.push((primitiveCtx!.overloadDamageMult ?? 1) - 1);
        }
        profModsV27.extraPctDefPen = primitiveCtx!.overloadDefPenPct ?? SPITFIRE_NEUTRAL_DEF_PEN_PCT;
      } else if (
        primitiveCtx!.elementSnapshot === 'fire' ||
        primitiveCtx!.elementSnapshot === 'ice' ||
        primitiveCtx!.elementSnapshot === 'light'
      ) {
        profModsV27.forcedElement = primitiveCtx!.elementSnapshot;
      }
    }
    if (profModsV27 && profModsV27.extraSkillAtkMults.length > 0) {
      skillAttackMults.push(...profModsV27.extraSkillAtkMults);
    }
    if (
      this.weaponRules >= 34 &&
      this.player.parryCounterUntilTick !== undefined &&
      this.tick <= this.player.parryCounterUntilTick
    ) {
      skillAttackMults.push(univBonusesV36 ? univBonusesV36.parryCounterBonusRatio : 0.15);
      this.player.parryCounterUntilTick = undefined;
    }
    const v35ClassMult =
      this.weaponRules >= 35
        ? this.weaponRules >= 36 &&
          (this.player.classId === 'sword_master' ||
            this.player.classId === 'elven_knight' ||
            this.player.classId === 'dark_knight' ||
            this.player.classId === 'vanguard')
          ? 1.0
          : this.v35ClassSystems.getOutgoingDamageMultiplier({
              jobId: this.player.classId,
              skill,
              weaponRules: this.weaponRules,
              targetHasBleeding: preStatus.isBleeding,
              targetHasFreeze: preStatus.isFrozen,
              isBackAttack: isBack,
            })
        : 1.0;
    if (Math.abs(v35ClassMult - 1.0) > 1e-6) {
      skillAttackMults.push(v35ClassMult - 1.0);
    }
    if (this.weaponRules >= 36) {
      const cgMult = this.cancelGraph.getOutgoingDamageMultiplier(
        this.player.classId,
        skill,
        this.weaponRules,
      );
      if (Math.abs(cgMult - 1.0) > 1e-6) {
        skillAttackMults.push(cgMult - 1.0);
      }
    }
    if (this.weaponRules >= 35 && !primitiveCtx) {
      const alreadyScaledStatic =
        this.weaponRules >= 36 && this.skillPrimitives.isStaticHitsTierApplied(this.castTick);
      if (!alreadyScaledStatic) {
        const primChargeDmgMult = this.skillPrimitives.getActiveChargeDamageMult();
        if (primChargeDmgMult > 1.0001) {
          skillAttackMults.push(primChargeDmgMult - 1.0);
        }
      }
    }
    const v35VagQi =
      this.weaponRules >= 35
        ? this.v35ClassSystems.getVagabondQiBonuses(this.player.classId, this.weaponRules)
        : null;
    const auraModsV36 =
      this.weaponRules >= 36
        ? this.skillPrimitives.collectActiveAuraModsV36(
            this.player.x,
            this.player.y,
            e.x,
            e.y,
            skill.id,
          )
        : null;
    const auraModsV34 =
      auraModsV36 ??
      (this.weaponRules >= 34
        ? this.skillPrimitives.collectActiveAuraMods(this.player.x, this.player.y, e.x, e.y)
        : null);
    if (auraModsV36 && auraModsV36.skillAtkPct > 0) {
      skillAttackMults.push(auraModsV36.skillAtkPct / 100);
    }
    if (this.weaponRules >= 36 && skill.id === 'bz_blood_boom') {
      const missingRatio = Math.max(0, Math.min(1, 1 - this.player.hp / Math.max(1, this.player.maxHp)));
      const bonus = Math.min(0.35, missingRatio * 0.45);
      if (bonus > 0) skillAttackMults.push(bonus);
    }
    const baseStrV27 =
      (projectedStats ? projectedStats.str : (profileV26 ? profileV26.str : rawStr)) +
      (profModsV27?.extraFlatStrInt ?? 0) +
      (auraModsV34?.flatStrInt ?? 0);
    const baseIntV27 =
      (projectedStats ? projectedStats.int : (profileV26 ? profileV26.int : rawInt)) +
      (profModsV27?.extraFlatStrInt ?? 0) +
      (auraModsV34?.flatStrInt ?? 0);
    const mergedDefPen = Math.max(
      modsV26?.pctDefPen ?? 0,
      profModsV27?.extraPctDefPen ?? 0,
      auraModsV34?.defPenPct ?? 0,
      classPassiveModsV36?.extraPctDefPen ?? 0,
    );
    const effectivePctDefPenV27 = mergedDefPen > 0 ? mergedDefPen : modsV26?.pctDefPen;
    const totalElemShred = (profModsV27?.extraElemResShred ?? 0) + (auraModsV34?.elemResShred ?? 0);
    const effectiveTargetResistsV27 =
      totalElemShred > 0
        ? {
            fire: e.def.elemResist.fire - totalElemShred,
            ice: e.def.elemResist.ice - totalElemShred,
            light: e.def.elemResist.light - totalElemShred,
            dark: e.def.elemResist.dark - totalElemShred,
          }
        : e.def.elemResist;
    const baseElemsV27 =
      profModsV27?.forcedElement === 'neutral'
        ? []
        : profModsV27?.forcedElement
          ? [profModsV27.forcedElement]
          : this.technique.elements(this.player, skill, this.getActiveElements());
    const exorcistChakraExclusive =
      this.weaponRules >= 36 &&
      this.player.classId === 'exorcist' &&
      (this.professionActions.state.exorcistChakra === 'passion' ||
        this.professionActions.state.exorcistChakra === 'luminous');
    const preV35AppliedElems =
      !exorcistChakraExclusive &&
      primitiveCtx?.elementOverride &&
      !baseElemsV27.includes(primitiveCtx.elementOverride)
        ? [...baseElemsV27, primitiveCtx.elementOverride]
        : baseElemsV27;
    const v35InjectedElem =
      this.weaponRules >= 35
        ? this.v35ClassSystems.getActiveAttackElement(this.player.classId, this.weaponRules)
        : null;
    const finalAppliedElemsV27 = silverRound && !preV35AppliedElems.includes('light')
      ? [...preV35AppliedElems, 'light' as const] :
      v35InjectedElem && !preV35AppliedElems.includes(v35InjectedElem)
        ? [...preV35AppliedElems, v35InjectedElem]
        : preV35AppliedElems;

    const breakdown = calculateDamage(
      {
        damageMode: effectiveDamageMode,
        attackerLevel: 85,
        str: baseStrV27,
        int: baseIntV27,
        basePhysAtk: profileV26 ? profileV26.basePhysAtk : rawPhysAtk,
        baseMagAtk: profileV26 ? profileV26.baseMagAtk : rawMagAtk,
        indepAtk: profileV26 ? profileV26.indepAtk : rawIndepAtk,
        weaponMasteryPct: this.classPack.baseStats.weaponMasteryBonusPct,
        skillPercent: hit.percentValue * drawTargetRate(hit,e.state==='downed',!!e.def.anchored || e.def.tier==='boss') * damageScaleOverride +
              (this.weaponRules >= 36 && this.player.classId === 'red_ferry' && !primitiveCtx?.isShadowReplay
                ? this.v35ClassSystems.sheathePercent(skill.id, primitiveCtx?.castTick ?? this.castTick) : 0),
        skillFixedValue: hit.fixedValue * damageScaleOverride,
        isBasicTraining: skill.isBasicTraining,
        basicTrainingMultiplier: basicMult,
        skillAttackMultipliers: skillAttackMults,
        attackerElemStats: attackerElems,
        appliedElements: finalAppliedElemsV27,
        targetElemResists: effectiveTargetResistsV27,
        targetRace: e.race,
        applyRaceElemModifier: true,
        targetDefense: targetDefenseV26,
        flatDefPen: modsV26?.flatDefPen,
        pctDefPen: effectivePctDefPenV27,
        primaryYellowsPct: primaryYellows,
        extraYellowsPct: extraYellows,
        critRatePct:
          this.weaponRules >= 36 && this.v36VoyageGuaranteedCritUntilTick >= this.tick
            ? 100
            : profileV26
              ? profileV26.critRatePct
              : physCritRate,
        primaryCritDmgsPct: [this.technique.critDamage(this.player)],
        extraCritDmgsPct: [
          ...(v35VagQi && v35VagQi.critDamagePct > 0 ? [v35VagQi.critDamagePct] : []),
          ...(classPassiveModsV36 && classPassiveModsV36.critDmgPct > 0 ? [classPassiveModsV36.critDmgPct] : []),
          ...(this.weaponRules >= 36
            ? this.player.buffs
                .filter((b) => b.remainingTicks > 0 && (b.critDmgPct ?? 0) > 0)
                .map((b) => b.critDmgPct!)
            : []),
        ],
        isCounter,
        counterExtraBonusPct: modsV26?.counterExtraBonusPct,
        halgiCounterBaseAtkBonusPct: modsV26 ? modsV26.halgiCounterBaseAtkBonusPct : halgiBonus,
        isBackAttack: isBack,
        backAttackBonusPct:
          (modsV26?.backAttackBonusPct ?? 0) +
            (univBonusesV36
              ? effectiveDamageMode.startsWith('magical')
                ? univBonusesV36.magBackDmgPct
                : univBonusesV36.physBackDmgPct
              : 0) || undefined,
        isGroggy,
        finalDamageAdditivePct: this.weapon.modifiers.finalDamagePct ?? 0,
        whiteDamageEntries: silverRound ? withSilverRound(whiteEntries,e.race) : whiteEntries,
        isTargetSleeping: isSleeping,
        isTargetPetrified: isPetrified,
        isTargetCursed: preStatus.isCursed,
        weaponRules: this.weaponRules,
      },
      this.rng.combat
    );

    // Wake sleeping target strictly once on confirmed direct hit (before any new status infliction on this hit)
    if (isSleeping) {
      consumeSleepOnDirectHit(e.statuses);
    }

    // Apply damage + spawn Yellow & White numbers
    if (hit.sweep && !primitiveCtx) this.skillPrimitives.recordSweepContact(skill.id,this.castTick,0);
    const hpBeforeBreakdown = e.hp;
    this.recordAndApplyBreakdown(breakdown, customLabel);
    const actualDirectHpLost = Math.max(0, hpBeforeBreakdown - e.hp);
    const absorbedExtraHitV36 = Boolean(
      this.trainingTransforms(skill)?.absorbsLegacyExtraHit ||
        (this.weaponRules >= 36 && (this.skillPrimitives.revision6Casts
          ? skill.absorbsTalismanEcho : this.v36ActiveCastAbsorbsLegacyExtraHit)),
    );
    if (!customLabel && stone?.extraHitRatio && e.hp > 0 && !absorbedExtraHitV36) {
      this.applyDirectDamageToEnemy(Math.max(1, Math.floor(breakdown.mainDamage * stone.extraHitRatio)), 'white', stone.extraHitLabel ?? '残影追击');
    }
    if (this.weaponRules >= 36 && this.v36VoyageGuaranteedCritUntilTick >= this.tick) {
      this.v36VoyageGuaranteedCritUntilTick = -1;
    }
    const isEchoHitForCharge =
      this.weaponRules >= 36
        ? (customLabel !== undefined && !primitiveCtx) || Boolean(primitiveCtx?.isShadowReplay)
        : Boolean(customLabel);
    const charged = isEchoHitForCharge
      ? undefined
      : this.voyageCharge.hit(
          this.player.classId,
          skill.slotKey,
          this.tick,
          this.weaponRules >= 16 ? this.castTick : undefined,
          this.weaponRules >= 16 ? this.player : undefined,
          this.weaponRules,
          this.weaponRules >= 36
            ? { isBackAttack: isBack, hasActiveSummons: this.hasActiveV36Summons() }
            : undefined,
        );
    if (this.weaponRules >= 36 && charged) {
      this.applyV36VoyageChargeBonusEffects(charged);
    }
    const phrase=customLabel||this.weaponRules<11?undefined:this.phrase.contact(this.player.classId,skill,this.tick,this.castTick,this.player,this.weaponRules);
    if(phrase?.reward==='echo')this.applyDirectDamageToEnemy(Math.max(1,Math.floor(breakdown.mainDamage*.35)),'white',phrase.name);
    if(charged?.ratio)this.applyDirectDamageToEnemy(Math.max(1,Math.floor(breakdown.mainDamage*charged.ratio)),'white',charged.label);
    const signature =
      this.weaponRules >= 3 && !(customLabel && this.weapon.id.startsWith('relic_'))
        ? this.bladeContact.hit(
            this.weapon.id,
            skill.slotKey,
            0,
            this.tick,
            this.rng.combat,
            this.weapon.modifiers.freezeProcChance ?? 0,
            skill.timeline.hits.length>1 && hit===skill.timeline.hits.at(-1),
            this.weaponRules>=12 && isBleeding,
          )
        : undefined;
    if (signature) {
      const damage = Math.floor(breakdown.mainDamage * signature.ratio);
      if (damage > 0) this.applyDirectDamageToEnemy(damage, 'white', signature.label);
      this.events.push({
        tick: this.tick,
        type: signature.effect,
        relicId:signature.effect==='relic_echo'?this.weapon.id:undefined,
        x: e.x,
        y: e.y,
        z: e.z + 42,
        value: damage,
      });
    }

    // Electrocution proc on EVERY hit (main + each white line!)
    const elecProcs = 1 + breakdown.whiteHits.length;
    for (let k = 0; k < elecProcs; k++) {
      const elecDmg = triggerElectrocutionOnHit(e.statuses);
      if (elecDmg > 0) {
        this.applyDirectDamageToEnemy(elecDmg, 'status', '感电雷击', {
          source: 'status',
          targetUid: 1,
          statusType: 'electrocution',
        });
      }
    }

    // Berserker dual-blade heal vs Bleeding target (pre-hit status check, using pre-hit HP ratio above!)
    if (skill.id === 'bz_basic_frenzy' && (this.weaponRules >= 26 ? preStatus.isBleeding : isBleeding)) {
      const heal =
        this.weaponRules >= 26
          ? computeBerserkerFrenzyHeal(this.player.maxHp)
          : Math.floor(this.player.maxHp * 0.015);
      if (this.weaponRules >= 36) {
        this.applyV36RoomCappedHeal(heal, '双刀汲血');
      } else {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      }
    }

    // B3-01: Notify shared v27 profession controller AFTER frenzy heal & direct HP update!
    // WS-0 #14: Shadow replay hits never recursively trigger profession passives or re-record into Six Paths!
    const isShadowReplayHitV36 = Boolean(this.weaponRules >= 36 && primitiveCtx?.isShadowReplay);
    if (this.weaponRules >= 27 && !customLabel && !isShadowReplayHitV36 && breakdown.mainDamage > 0) {
      this.professionActions.onHitConfirmed(
        this.buildProfessionCallbacksV27(),
        skill,
        hitIdxV27,
        this.asProfessionEnemyTarget(),
        breakdown.mainDamage,
      );
    }
    if (this.weaponRules >= 36 && !customLabel && !isShadowReplayHitV36 && breakdown.mainDamage > 0) {
      if(this.player.classId==='berserker')this.skillPrimitives.feedBloodSword(
        this.player.buffs,skill.id,this.tick,preStatus.isBleeding);
      this.cancelGraph.onSkillHit({
        jobId: this.player.classId,
        skill,
        castTick: primitiveCtx?.castTick ?? this.castTick,
        weaponRules: this.weaponRules,
        physicalKey: this.v36ActiveCastInputSource?.physicalKey,
      });
      this.transformBar.extendOnHit(this.player.buffs, this.tick, this.weaponRules);
      const procStrikes = this.classPassives.onHitConfirmed({
        jobId: this.player.classId,
        awakeningTier: this.awakeningTier,
        weaponRules: this.weaponRules,
        mainDamage: breakdown.mainDamage,
        isCrit: breakdown.isCrit,
        isBackAttack: isBack,
        targetStatuses: e.statuses.filter((s) => s.remainingTicks > 0).map((s) => s.type),
        rng: this.rng.combat,
        includeAwakeningPassives: this.awakeningPassivesEnabledV36,
      });
      for (const ps of procStrikes) {
        if (e.hp <= 0) break;
        this.applyDirectDamageToEnemy(ps.damage, 'white', ps.passiveName);
        this.events.push({
          tick: this.tick,
          type: 'passive_proc',
          skillId: ps.passiveId,
          targetUid: 0,
          vfxType: ps.vfxType,
          value: ps.damage,
          text: ps.passiveName,
          x: e.x,
          y: e.y,
          z: e.z + 48,
        });
        if (ps.statusInflict && e.hp > 0) {
          const stInf = ps.statusInflict;
          if (stInf.chance >= 1 || this.rng.combat.chance(stInf.chance)) {
            const profCb = this.buildProfessionCallbacksV27();
            const tgt = profCb.enemies[0];
            if (tgt) {
              profCb.applyStatusToEnemy?.(
                tgt,
                stInf.type,
                stInf.durationTicks ?? 180,
                stInf.basePower,
                ps.passiveName,
              );
            }
          }
        }
      }
    }
    if (
      this.weaponRules >= 35 &&
      (!customLabel || (this.weaponRules >= 36 && (skill.id === 'rog_hurricane_rush' || skill.id === 'rog_shining_cut' ||
        (!this.legacyV36Playback && (this.player.classId === 'red_ferry' || this.player.classId === 'sable_mask'))))) &&
      !isShadowReplayHitV36 &&
      skill.id !== 'rogue_hit_end' &&
      breakdown.mainDamage > 0
    ) {
      this.v35ClassSystems.onSkillHit({
        jobId: this.player.classId,
        sinAuraActive: this.player.classId === 'sable_mask' && this.player.buffs.some(b => b.id === SIN_AURA_ID && b.remainingTicks > 0),
        skill,
        tick: this.tick,
        castTick: primitiveCtx?.castTick ?? this.castTick,
        weaponRules: this.weaponRules,
        targetHasBleeding: preStatus.isBleeding,
        targetHasFreeze: preStatus.isFrozen,
        isBackAttack: isBack,
        physicalKey: this.weaponRules >= 36 ? this.v36ActiveCastInputSource?.physicalKey : undefined,
      });
      if (this.weaponRules >= 36 && this.v35ClassSystems.consumeMuseScoreCompletedV36(this.weaponRules)) {
        this.applyV36RoomCappedHeal(Math.round(this.player.maxHp * 0.14), '简谱合奏回血');
        this.grantV36RoomCappedShield(Math.round(this.player.maxHp * 0.18), 240, true);
      }
      const dsPullPx = this.v35ClassSystems.getDemonSlayerPullBonusPx(
        this.player.classId,
        preStatus.isBleeding,
        this.weaponRules,
      );
      if (dsPullPx > 0 && !e.def.anchored && !isTargetFrozenOrPetrified(e.statuses) && e.hp > 0) {
        const dx = this.player.x - e.x;
        const dist = Math.abs(dx);
        const minSweetSpot = 110;
        if (dist > minSweetSpot) {
          const stepPull = Math.sign(dx) * Math.min(dist - minSweetSpot, dsPullPx);
          e.x = clamp(e.x + stepPull, WALKABLE_X_MIN, WALKABLE_X_MAX);
        }
      }
    }

    // Weapon Status & Special Procs (Meteor Katana, Bludgeon Stun, Glacier Freeze, Lightsabre Electrocute)
    const isEchoHit = customLabel !== undefined && !primitiveCtx;
    const poiseBonusPre =
      (this.weaponRules < 3 && skill.id === 'wm_sst' && this.weapon.weaponSubType === 'bludgeon' ? 1.4 : 1.0) *
      (primitiveCtx?.poiseMult ?? 1.0);
    let statusToughnessBonus = 0;
    let v34ShatterHitstunTicks = 0;
    let v34GrabBrokeFreeze = false;
    if (this.weaponRules >= 34) {
      const preHitFrozen = preStatus.isFrozen;
      const preHitFreezeRem =
        e.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
      const preHitBurn = snapshotActiveBurnV34(e.statuses);
      const grabBreaksFreeze = Boolean(!primitiveCtx && skill.isGrab && !isGrabCannon && preHitFrozen);
      if (!e.statusBuildup) e.statusBuildup = createBossStatusBuildupStateV34();
      if (!e.ccDiminish) e.ccDiminish = {};

      const collected = collectHitStatusRequestsV34({
        skillId: skill.id,
        hitIndex: Math.max(0, skill.timeline.hits.indexOf(hit)),
        hitStatusInflict: hit.statusInflict,
        weaponId: this.weapon.id,
        weaponModifiers: this.weapon.modifiers,
        glacierFractureTriggered: signature?.effect === 'glacier_fracture',
        castTick: primitiveCtx?.castTick ?? this.castTick,
        targetUid: 0,
        castStatusOnceTargets: this.castStatusOnceTargets,
      });
      if (collected.triggeredBrawlerNetVuln) {
        e.brawlerNetVulnUntil = this.tick + BRAWLER_NET_DURATION_TICKS;
      }
      if (this.weaponRules >= 35) {
        const v35BonusStatus = this.v35ClassSystems.getBonusStatusInflict(this.player.classId, this.weaponRules);
        if (v35BonusStatus) {
          const onceKey = `${primitiveCtx?.castTick ?? this.castTick}:v35sm:${v35BonusStatus.type}:0`;
          if (!this.castStatusOnceTargets.has(onceKey)) {
            this.castStatusOnceTargets.add(onceKey);
            collected.requests.push({
              type: v35BonusStatus.type,
              chance: v35BonusStatus.chance,
              basePower: v35BonusStatus.basePower,
            });
          }
        }
      }
      if (
        this.weaponRules >= 36 &&
        !primitiveCtx?.isFieldPulse &&
        this.player.buffs.some((b) => b.id === 'buff_brawler' && b.remainingTicks > 0)
      ) {
        collected.requests.push({ type: 'poison', chance: 0.38, basePower: 175 });
      }
      if (
        this.weaponRules >= 36 &&
        this.player.classId === 'spitfire' &&
        (skill.id === 'spitfire_f' || skill.id === 'spitfire_q' || skill.id === 'spitfire_w')
      ) {
        const loaded = useProjOverloadSnap
          ? primitiveCtx!.elementSnapshot
          : this.professionActions.state.spitfireActiveCastId === this.professionActions.getCurrentCastId()
            ? this.professionActions.state.spitfireActiveCastElem
            : this.professionActions.state.spitfireLoadedElem;
        if (loaded === 'fire') collected.requests.push({ type: 'burn', chance: 0.45, basePower: 175 });
        else if (loaded === 'ice') collected.requests.push({ type: 'freeze', chance: 0.45, basePower: 0 });
        else if (loaded === 'light') collected.requests.push({ type: 'electrocution', chance: 0.45, basePower: 175 });
      }
      const appliedOutcomes: AppliedStatusOutcomeV34[] = [];
      const pendingProcEvents: Array<{ statusType: import('./types').StatusType; text: string }> = [];
      for (const req of collected.requests) {
        const wouldBreakWithHardCc =
          e.def.anchored &&
          e.toughness.phase === 'active' &&
          willToughnessBreakWithChip(e.toughness, {
            basePoiseDamage: hit.basePoiseDamage * poiseBonusPre,
            weaponPoiseFactor: this.weapon.poiseFactor,
            isGrabCannon,
            isCounter,
            weaknessStatusBonus: statusToughnessBonus + BOSS_UNCONTROLLABLE_SHRED,
          });
        const res = applyEnemyStatusV34(
          e.statuses,
          {
            type: req.type,
            baseChance: req.chance,
            statusLevel: 85,
            targetLevel: e.def.level,
            targetStatusResist: resolveEnemyStatusResistV34(
              e.def,
              req.type,
              resolveBrawlerStatusModifierV36(this.technique.statusModifier(e), this.player, e, this.weaponRules),
              e.statuses,
              this.weaponRules
            ),
            targetRace: e.race,
            targetAnchored: e.def.anchored,
            targetToughnessPhase: e.toughness.phase,
            targetInvuln: e.invulnTicks > 0,
            basePower: req.basePower,
            durationTicks: req.durationTicks,
            indepAtk: this.classPack.baseStats.indepAtkBase + this.weapon.baseStats.indepAtk,
            mainStat: this.getEffectiveStr(),
            sourceLabel: skill.name,
            currentTick: this.tick,
            targetFacing: e.facing,
            targetActionState: e.state,
            ccDiminish: e.ccDiminish,
            bossBuildup: e.statusBuildup,
            wouldBreakToughness: wouldBreakWithHardCc,
            maxPoisonInstances: MAX_POISON_INSTANCES_V34,
          },
          this.rng.combat
        );
        appliedOutcomes.push({
          type: req.type,
          applied: res.applied,
          convertedToToughnessChip: res.convertedToToughnessChip,
          tickDamage: res.appliedTickDamage,
          durationTicks: res.appliedDurationTicks,
        });
        if (res.applied) {
          statusToughnessBonus += res.toughnessChipFromControl;
          pendingProcEvents.push({
            statusType: req.type,
            text: res.translatedForMachine ? `${res.displayName}(机械转译)` : res.displayName,
          });
        }
      }
      const shatter = resolveFreezeShatterV34({
        preHitFrozen,
        preHitFreezeRemainingTicks: preHitFreezeRem,
        preHitBurn,
        statuses: e.statuses,
        appliedOutcomes,
        selectedElement: breakdown.selectedElement,
        triggerHitDamage: breakdown.mainDamage,
        basePoiseDamage: hit.basePoiseDamage,
        tick: this.tick,
        targetUid: 0,
        x: e.x,
        y: e.y,
        z: e.z + 60,
        sourceLabel: skill.name,
        skillId: skill.id,
        lastShatterTick: e.lastShatterTick,
        grabBreaksFreeze,
        countsAsPrimaryHit: !isEchoHit,
        isTargetAnchored: e.def.anchored,
        isTargetGroggy: isGroggy,
      });
      v34GrabBrokeFreeze = Boolean(shatter.grabBrokeFreeze);
      if (shatter.triggered) {
        e.lastShatterTick = this.tick;
        statusToughnessBonus += shatter.toughnessBonus;
        v34ShatterHitstunTicks = shatter.extraHitstunTicks;
        if (shatter.shatterDamage > 0) {
          this.applyDirectDamageToEnemy(shatter.shatterDamage, 'status', shatter.displayName);
        }
        if (shatter.event) {
          this.events.push(shatter.event);
        }
        if (shatter.splashRadiusPx > 0) {
          // Single-dummy Dojo runs the shared 120px neighbor filter (empty neighbor set).
          collectShatterSplashVictims(
            { uid: 0, x: e.x, y: e.y },
            [{ uid: 0, x: e.x, y: e.y, hp: e.hp, invulnTicks: e.invulnTicks }],
            shatter.splashRadiusPx
          );
        }
        for (const pe of pendingProcEvents) {
          if (shatter.clearedStatuses.includes(pe.statusType)) continue;
          this.events.push({ tick: this.tick, type: 'status_proc', text: pe.text, x: e.x, y: e.y, z: 80 });
        }
      } else {
        for (const pe of pendingProcEvents) {
          this.events.push({ tick: this.tick, type: 'status_proc', text: pe.text, x: e.x, y: e.y, z: 80 });
        }
      }
      // D0 #4: Death clears freeze/status locks immediately.
      if (e.hp <= 0) {
        e.statuses = [];
      }
    } else {
      const statusRequests: Array<{ type: NonNullable<SkillHitEvent['statusInflict']>['type']; chance: number; power: number; durationTicks?:number }> = [];
      if (hit.statusInflict) {
        statusRequests.push({
          type: hit.statusInflict.type,
          chance: hit.statusInflict.chance,
          power: hit.statusInflict.basePower,
        });
      }
      if (this.weapon.modifiers.bleedProcChance) {
        statusRequests.push({ type: 'bleeding', chance: this.weapon.modifiers.bleedProcChance, power: 1600 });
      }
      if (this.weapon.modifiers.stunProcChance) {
        statusRequests.push({ type: 'stun', chance: this.weapon.modifiers.stunProcChance, power: 0 });
      }
      const freezeChance =
        this.weaponRules >= 3 && this.weapon.id === 'unique_wpn_glacier_55'
          ? signature?.effect === 'glacier_fracture'
            ? 1
            : 0
          : this.weapon.modifiers.freezeProcChance;
      if (freezeChance) {
        statusRequests.push({
          type: 'freeze',
          chance: freezeChance,
          power: 0,
          durationTicks: signature?.effect === 'glacier_fracture' ? 150 : undefined,
        });
      }
      if (this.weapon.modifiers.electrocuteProcChance) {
        statusRequests.push({
          type: 'electrocution',
          chance: this.weapon.modifiers.electrocuteProcChance,
          power: 1200,
        });
      }
      if (this.weaponRules >= 26) {
        const additions = V26_SKILL_STATUS_ADDITIONS[skill.id];
        const hitIdx = skill.timeline.hits.indexOf(hit);
        if (additions) {
          for (const add of additions) {
            if (add.firstHitOnly && hitIdx > 0) continue;
            if (add.oncePerCastTarget) {
              const key = `${this.castTick}:${skill.id}:${add.type}:0`;
              if (this.castStatusOnceTargets.has(key)) continue;
              this.castStatusOnceTargets.add(key);
            }
            if (add.brawlerNetVuln) {
              e.brawlerNetVulnUntil = this.tick + BRAWLER_NET_DURATION_TICKS;
            }
            statusRequests.push({
              type: add.type,
              chance: add.chance,
              power: add.basePower,
              durationTicks: add.durationTicks,
            });
          }
        }
      }

      for (const req of statusRequests) {
        const res =
          this.weaponRules >= 26
            ? applyEnemyStatusV26(
                e.statuses,
                {
                  type: req.type,
                  baseChance: req.chance,
                  statusLevel: 85,
                  targetLevel: e.def.level,
                  targetStatusResist: e.def.statusResist + this.technique.statusModifier(e),
                  targetRace: e.race,
                  targetAnchored: e.def.anchored,
                  targetIsGroggy: isGroggy,
                  basePower: req.power,
                  durationTicks: req.durationTicks,
                  indepAtk: this.classPack.baseStats.indepAtkBase + this.weapon.baseStats.indepAtk,
                  mainStat: this.getEffectiveStr(),
                  sourceLabel: skill.name,
                  currentTick: this.tick,
                },
                this.rng.combat
              )
            : applyStatusEffect(
                e.statuses,
                {
                  type: req.type,
                  baseChance: req.chance,
                  statusLevel: 85,
                  targetLevel: e.def.level,
                  targetStatusResist: e.def.statusResist+this.technique.statusModifier(e),
                  targetRace: e.race,
                  targetAnchored: e.def.anchored,
                  targetIsGroggy: isGroggy,
                  basePower: req.power,
                  durationTicks:req.durationTicks,
                  indepAtk: this.classPack.baseStats.indepAtkBase + this.weapon.baseStats.indepAtk,
                  mainStat: this.getEffectiveStr(),
                },
                this.rng.combat
              );
        if (res.applied) {
          statusToughnessBonus += res.toughnessChipFromControl;
          if (res.shatterDamage > 0) {
            this.applyDirectDamageToEnemy(res.shatterDamage, 'status', '破冰融化 ×1.25');
            this.events.push({ tick: this.tick, type: 'shatter_reaction', value: res.shatterDamage, x: e.x, y: e.y, z: 60 });
          } else {
            this.events.push({
              tick: this.tick,
              type: 'status_proc',
              text: res.translatedForMachine ? `${res.displayName}(机械转译)` : res.displayName,
              x: e.x,
              y: e.y,
              z: 80,
            });
          }
        }
      }
    }

    if (this.weapon.modifiers.meteorProcChance) {
      if (this.weaponRules === 1) {
        // Recorded dojo tapes originally settled the 14% proc on contact.
        if (this.rng.combat.chance(0.14)) this.applyDirectDamageToEnemy(Math.floor(breakdown.mainDamage * 0.42), 'white', '天外陨石');
      } else {
        this.meteors.roll(this.weapon.modifiers.meteorProcChance, this.rng.combat, this.tick, this.events, e,
          breakdown.mainDamage, 85, this.classPack.baseStats.indepAtkBase + this.weapon.baseStats.indepAtk, this.getEffectiveStr());
      }
    }

    // Toughness Chip & Groggy Break + Berserk Pushback
    const poiseBonus =
      (this.weaponRules < 3 && skill.id === 'wm_sst' && this.weapon.weaponSubType === 'bludgeon' ? 1.4 : 1.0) *
      (primitiveCtx?.poiseMult ?? 1.0);
    const tOut = applyToughnessDamage(e.toughness, {
      basePoiseDamage: hit.basePoiseDamage * poiseBonus,
      weaponPoiseFactor: this.weapon.poiseFactor,
      isGrabCannon: primitiveCtx ? false : isGrabCannon,
      isCounter,
      weaknessStatusBonus: statusToughnessBonus,
    });

    if (tOut.triggeredBreak) {
      if (this.weaponRules >= 26) this.cancelBerserkPush(0);
      e.state = 'groggy';
      e.aiState = 'idle';
      e.aiMoveId = 'none';
      this.telegraphs = [];
      this.player.hitstopTicks = Math.max(this.player.hitstopTicks, 5);
      e.hitstopTicks = Math.max(e.hitstopTicks, 5);
      this.screenShakeTicks = 12;
      this.screenShakeIntensity = 8;
      this.dpsMetrics.groggyBreaks += 1;
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: e.x,
        y: e.y,
        z: e.def.hurtboxHeight + 25,
        value: 0,
        kind: 'poise_break',
        label: '破韧! 3.5s 虚弱 ×1.25',
        createdTick: this.tick,
      });
      this.events.push({ tick: this.tick, type: 'groggy_break', targetUid:0, x: e.x, y: e.y, z: e.z + 70 });
    } else if (tOut.triggeredBerserkPush) {
      if (this.weaponRules >= 26) {
        this.enqueueBerserkPush(0);
      } else {
        // Boss Berserk pushback resets neutral without oneshotting
        this.player.x = clamp(
          this.player.x - this.player.facing * 180,
          WALKABLE_X_MIN,
          WALKABLE_X_MAX
        );
        e.invulnTicks = 30;
        this.events.push({ tick: this.tick, type: 'berserk_push', text: '狂暴震退!', x: e.x, y: e.y, z: 50 });
      }
    }

    // Hitstop (Weapon Weight Graded)
    const isEcho = customLabel !== undefined && !primitiveCtx;
    const isDetachedPrim = Boolean(primitiveCtx?.isProjectile || primitiveCtx?.isFieldPulse);
    const stop = computeHitstopTicks(
      this.weapon.baseHitstopTicks,
      hit.hitstopMult,
      breakdown.isCrit,
      isEcho || isDetachedPrim || isSidearmShot(hit.vfxType) || hit.vfxType==='focus_wand'
    );
    if (!isEcho && !isDetachedPrim) {
      this.player.hitstopTicks = Math.max(this.player.hitstopTicks, stop.attackerTicks);
    }
    e.hitstopTicks = Math.max(e.hitstopTicks, stop.defenderTicks);
    const awakeningShake = isEcho && this.weaponRules >= 10 ? undefined : skillContactShake(skill,hit,this.weaponRules);
    if(awakeningShake) {
      this.screenShakeTicks=Math.max(this.screenShakeTicks,awakeningShake[0]);
      this.screenShakeIntensity=Math.max(this.screenShakeIntensity,awakeningShake[1]);
    }
    if (stop.defenderTicks >= 7) {
      this.screenShakeTicks = Math.max(this.screenShakeTicks, 5);
      this.screenShakeIntensity = Math.max(this.screenShakeIntensity, stop.defenderTicks >= 9 ? 6 : 3);
    }

    // Hitstun, Launch & APC 3-Stage Protection
    const finishingKick = hit.vfxType === KICK_RELEASE;
    const finisher=finishingKick || hit.vfxType===TEMPEST_FINISH || hit.vfxType===FIST_IMPACT;
    const liftWhileBroken = finisher && e.state === 'groggy' && e.floatingImmunityTicks <= 0;
    if (!e.def.anchored && !(finishingKick && kickResistant(e)) && (e.state !== 'groggy' || liftWhileBroken)) {
      if (!isEcho) e.lastHitstunByPlayerTick = this.tick;
      const stunTicks = computeHitstunTicks(
        Math.round(hit.hitstunTicks*this.technique.stagger(this.player)),
        this.weapon.hitstunBonusPct,
        e.def.hitRecovery
      );
      if (this.weaponRules >= 34) {
        const preHitState = e.state;
        const wasDowned = preHitState === 'downed' && e.z === 0;
        const wasAirborne = e.z > 0 || preHitState === 'airborne';
        const targetFrozenOrPetrified = isTargetFrozenOrPetrified(e.statuses);
        const canLaunch = hit.launch.z > 0 && e.floatingImmunityTicks <= 0;

        if (targetFrozenOrPetrified && e.z === 0 && !v34GrabBrokeFreeze) {
          // D0 #4/#5: Grounded non-shattering hit on frozen/petrified target blocks knockback/launch/hitstun overwrite.
          e.vx = 0;
          e.aiState = 'idle';
          e.aiMoveId = 'none';
        } else if (targetFrozenOrPetrified && e.z > 0 && !v34GrabBrokeFreeze) {
          // D0 #5: Airborne frozen/petrified target keeps falling vertically with 0 horizontal push.
          e.vx = 0;
          e.aiState = 'idle';
          e.aiMoveId = 'none';
        } else if (wasDowned) {
          // V34 (WS-B B1): Downed OTG protection (12% maxHP or 4 OTG hits -> 18t invincible wakeup BEFORE next bounce!)
          e.otgHitCount = (e.otgHitCount ?? 0) + 1;
          e.otgDamageTaken = (e.otgDamageTaken ?? 0) + actualDirectHpLost;
          e.downedBounceTick = this.tick;
          const trigDownedProtect =
            e.def.hasProtectionSystem &&
            (e.otgDamageTaken / Math.max(1, e.maxHp) >= DOWNED_PROTECT_HP_RATIO_V34 ||
              e.otgHitCount >= DOWNED_PROTECT_MAX_HITS_V34);
          if (trigDownedProtect) {
            e.state = 'idle';
            e.z = 0;
            e.vz = 0;
            e.vx = 0;
            e.downedTicks = 0;
            e.invulnTicks = DOWNED_PROTECT_WAKEUP_INVULN_V34;
            e.otgHitCount = 0;
            e.otgBounceCount = 0;
            e.otgDamageTaken = 0;
            e.totalAirHits = 0;
            e.comboDamageTaken = 0;
            e.standingComboDamage = 0;
            e.airHitsAfterCap = 0;
            e.forcedKnockdownActive = false;
            e.aiState = 'idle';
            e.aiMoveId = 'none';
          } else {
            const effLaunchZ = hit.downedLaunchZ ?? hit.launch.z;
            const bounceVz =
              effLaunchZ > 0 && e.floatingImmunityTicks <= 0
                ? computeOtgBounceVzV34(effLaunchZ, e.def.weight, e.otgBounceCount ?? 0)
                : 0;
            if (bounceVz > 0) {
              e.otgBounceCount = (e.otgBounceCount ?? 0) + 1;
              e.state = liftWhileBroken ? 'groggy' : 'airborne';
              e.finisherFlight = finisher;
              e.vx = this.player.facing * hit.launch.x;
              e.vz = bounceVz;
              e.airJuggleHits = 0;
              e.aiState = 'idle';
              e.aiMoveId = 'none';
            } else {
              // V34 (A-3 / WS-B): Zero launch or 2-bounce cap reached -> stays downed!
              e.state = 'downed';
              e.vx = 0;
              e.vz = 0;
              e.aiState = 'idle';
              e.aiMoveId = 'none';
            }
          }
        } else if (canLaunch || wasAirborne) {
          if (e.z === 0) {
            e.standingComboDamage = 0;
            e.airJuggleHits = 0;
          }
          if (wasAirborne) {
            e.totalAirHits = (e.totalAirHits ?? 0) + 1;
          }
          e.comboDamageTaken += actualDirectHpLost;
          if (e.def.hasProtectionSystem && e.comboDamageTaken / e.maxHp >= APC_FLOATING_PROTECT_HP_RATIO) {
            e.airHitsAfterCap += 1;
          }
          e.state = liftWhileBroken ? 'groggy' : 'airborne';
          e.finisherFlight = finisher;
          e.vx = this.player.facing * hit.launch.x;
          const juggleHits = e.airJuggleHits ?? 0;
          e.vz = computeAirLiftVzV34(hit.launch.z, e.def.weight, juggleHits);
          if (hit.launch.z <= 0) {
            e.airJuggleHits = juggleHits + 1;
          }
          e.aiState = 'idle';
          e.aiMoveId = 'none';
        } else {
          e.airJuggleHits = 0;
          e.standingComboDamage += actualDirectHpLost;
          if (
            e.def.hasProtectionSystem &&
            e.standingComboDamage / e.maxHp >= APC_STANDING_PROTECT_HP_RATIO &&
            !e.forcedKnockdownActive
          ) {
            e.state = 'airborne';
            e.vx = this.player.facing * 260;
            e.vz = 320;
            e.standingComboDamage = 0;
            e.comboDamageTaken = 0;
            e.airHitsAfterCap = 0;
            e.forcedKnockdownActive = true;
          } else {
            e.state = 'hitstun';
            e.hitstunTicks = Math.max(stunTicks, v34ShatterHitstunTicks);
            e.vx = this.player.facing * hit.launch.x * 0.55;
          }
          e.aiState = 'idle';
          e.aiMoveId = 'none';
        }
      } else if (this.weaponRules >= 26) {
        const canLaunch = hit.launch.z > 0 && e.floatingImmunityTicks <= 0;
        if (canLaunch || e.z > 0) {
          if (e.z === 0) e.standingComboDamage = 0;
          e.comboDamageTaken += actualDirectHpLost;
          if (e.def.hasProtectionSystem && e.comboDamageTaken / e.maxHp >= APC_FLOATING_PROTECT_HP_RATIO) {
            e.airHitsAfterCap += 1;
          }
          e.state = liftWhileBroken ? 'groggy' : 'airborne';
          e.finisherFlight = finisher;
          e.vx = this.player.facing * hit.launch.x;
          e.vz = Math.max(hit.launch.z, 210) / e.def.weight;
          e.aiState = 'idle';
          e.aiMoveId = 'none';
        } else {
          e.standingComboDamage += actualDirectHpLost;
          if (
            e.def.hasProtectionSystem &&
            e.standingComboDamage / e.maxHp >= APC_STANDING_PROTECT_HP_RATIO &&
            !e.forcedKnockdownActive
          ) {
            e.state = 'airborne';
            e.vx = this.player.facing * 260;
            e.vz = 320;
            e.standingComboDamage = 0;
            e.comboDamageTaken = 0;
            e.airHitsAfterCap = 0;
            e.forcedKnockdownActive = true;
          } else {
            e.state = 'hitstun';
            e.hitstunTicks = stunTicks;
            e.vx = this.player.facing * hit.launch.x * 0.55;
          }
          e.aiState = 'idle';
          e.aiMoveId = 'none';
        }
      } else {
        e.comboDamageTaken += breakdown.totalDamage;
        const canLaunch = hit.launch.z > 0 && e.floatingImmunityTicks <= 0;

        if (canLaunch || e.z > 0) {
          if (e.def.hasProtectionSystem && e.comboDamageTaken / e.maxHp >= 0.28) {
            e.airHitsAfterCap += 1;
          }
          e.state = liftWhileBroken ? 'groggy' : 'airborne';
          e.finisherFlight = finisher;
          e.vx = this.player.facing * hit.launch.x;
          e.vz = Math.max(hit.launch.z, 210) / e.def.weight;
          e.aiState = 'idle';
          e.aiMoveId = 'none';
        } else {
          // Standing protection check for APC
          e.standingComboDamage += breakdown.totalDamage;
          if (e.def.hasProtectionSystem && e.standingComboDamage / e.maxHp >= APC_STANDING_PROTECT_HP_RATIO) {
            e.state = 'airborne';
            e.vx = this.player.facing * 260;
            e.vz = 320;
            e.standingComboDamage = 0;
          } else {
            e.state = 'hitstun';
            e.hitstunTicks = stunTicks;
            e.vx = this.player.facing * hit.launch.x * 0.55;
          }
          e.aiState = 'idle';
          e.aiMoveId = 'none';
        }
      }
    }

    if(!isEcho)this.technique.confirm(this.player,e,skill,hit,this.tick,this.castTick,breakdown.mainDamage,
      this.enemy.def.aiArchetype==='mirror_slayer_apc',this.weaponRules>=26&&skill.isGrab?isGrabCannon:undefined);
    if(!isEcho || this.weaponRules<20)e.lastImpact=confirmedImpact(this.tick,this.player.facing,stop.defenderTicks,
      this.weaponRules<20?undefined:tOut.triggeredBreak?'break':isCounter?'counter':undefined);
    this.events.push({
      tick: this.tick,
      type: isCounter ? 'counter' : 'hit',
      targetUid:0,
      ...(isEcho?{secondary:true}:{}),
      ...(primitiveCtx ? { castId: primitiveCtx.castId, castTick: primitiveCtx.castTick } : { castTick: this.castTick }),
      finalBeat:hit===skill.timeline.hits.at(-1),
      awakeningTier: this.weaponRules >= 10 && !isEcho ? awakeningTier(skill) : undefined,
      facing: this.player.facing,
      skillId: skill.id,
      vfxType: hit.vfxType,
      hitIndex: skill.timeline.hits.indexOf(hit),
      contact:
        primitiveCtx?.contactOverride ??
        hitContact(worldBox, skill.isGrab && !isGrabCannon
          ? buildHurtbox(e.x,e.y,e.z,e.state,e.def.hurtboxHalfW,e.def.hurtboxHalfY,e.def.hurtboxHeight)
          : enemyHurtbox, this.player.facing, awakeningContactZ(skill,hit,this.player.z,this.player.gauntletScale)),
      weaponSubType: this.weapon.weaponSubType,
      value: breakdown.totalDamage,
      x: e.x,
      y: e.y,
      z: e.z + 55,
      ...(primitiveCtx?.isShadowReplay ? { isShadowReplay: true } : {}),
    });

    return true;
  }

  private recordAndApplyBreakdown(breakdown: DamageBreakdown, customLabel?: string): void {
    const e = this.enemy;
    e.hp = Math.max(0, e.hp - breakdown.totalDamage);

    const hitDelta = 1 + breakdown.whiteHits.length;
    this.player.comboCount += hitDelta;
    this.player.comboTimerTicks = 180; // 3.0s combo retention

    this.dpsMetrics.lastBreakdown = breakdown;
    if (this.dpsMetrics.active || true) {
      this.dpsMetrics.totalDamage += breakdown.totalDamage;
      this.dpsMetrics.hitCount += hitDelta;
      if (breakdown.isCrit) this.dpsMetrics.critCount += 1;
      if (breakdown.isCounter) this.dpsMetrics.counterCount += 1;
      if (breakdown.isBackAttack) this.dpsMetrics.backAttackCount += 1;
      this.dpsMetrics.maxCombo = Math.max(this.dpsMetrics.maxCombo, this.player.comboCount);
    }

    // Use VFX stream for visual offset jitter ONLY (never touches CombatPRNG!)
    const jitterX = (this.rng.vfx.nextFloat() - 0.5) * 34;
    const jitterZ = this.rng.vfx.nextFloat() * 18;

    const mainId = this.nextFloatingId++;
    this.floatingNumbers.push({
      id: mainId,
      x: e.x + jitterX,
      y: e.y,
      z: e.z + e.def.hurtboxHeight * 0.78 + jitterZ,
      value: breakdown.mainDamage,
      kind: breakdown.isCrit ? 'crit' : 'yellow',
      label: customLabel,
      createdTick: this.tick,
      isCounter: breakdown.isCounter,
      isBack: breakdown.isBackAttack,
      source: 'main',
      groupId: mainId,
      targetUid: 1,
      partIndex: 0,
    });

    breakdown.whiteHits.forEach((w, idx) => {
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: e.x + jitterX + 18 + idx * 14,
        y: e.y,
        z: e.z + e.def.hurtboxHeight * 0.52 - idx * 20,
        value: w.damage,
        kind: 'white',
        label: w.label,
        createdTick: this.tick,
        source: 'bonus',
        groupId: mainId,
        targetUid: 1,
        partIndex: idx + 1,
      });
    });
  }

  private applyDirectDamageToEnemy(
    damage: number,
    kind: FloatingDamageNumber['kind'],
    label?: string,
    meta?: Pick<FloatingDamageNumber, 'source' | 'groupId' | 'targetUid' | 'partIndex' | 'statusType'>
  ): void {
    const e = this.enemy;
    e.hp = Math.max(0, e.hp - damage);
    this.dpsMetrics.totalDamage += damage;
    this.dpsMetrics.hitCount += 1;
    const jitterX = (this.rng.vfx.nextFloat() - 0.5) * 44;
    this.floatingNumbers.push({
      id: this.nextFloatingId++,
      x: e.x + jitterX,
      y: e.y,
      z: e.z + e.def.hurtboxHeight * 0.65,
      value: damage,
      kind,
      label,
      createdTick: this.tick,
      ...meta,
    });
  }

  private processPendingEchoes(): void {
    for (let i = this.pendingEchoes.length - 1; i >= 0; i--) {
      const echo = this.pendingEchoes[i];
      if (this.tick >= echo.triggerTick) {
        const rangeMult = echo.skill.talismanOverride?.rangeMult ?? 1.2;
        const box = transformSkillHitbox(
          echo.originX,
          echo.originY,
          echo.originZ,
          echo.facing,
          echo.hit.hitbox,
          this.weapon.yRangeBonusPct,
          rangeMult
        );
        this.resolvePlayerHitbox(echo.skill, echo.hit, box, echo.damageRatio, echo.label);
        this.pendingEchoes.splice(i, 1);
      }
    }
  }

  // --- Enemy Physics, 3-Stage Protection & Dojo Target AI ---

  private stepEnemy(): void {
    const e = this.enemy;
    e.activeHitboxes = [];
    if (e.invulnTicks > 0) e.invulnTicks -= 1;
    if (e.floatingImmunityTicks > 0) e.floatingImmunityTicks -= 1;

    // V34 (WS-C): Grabbed target trajectory is owned by SkillPrimitiveRuntime; skip free AI & gravity.
    if (this.weaponRules >= 34 && e.state === 'grabbed') {
      e.aiState = 'idle';
      e.vx = 0;
      e.vy = 0;
      e.vz = 0;
      return;
    }

    // Hard control lock (Freeze / Stun / Petrify / Sleep): V34 includes anchored boss buildup/groggy controls
    const isHardControlled =
      (this.weaponRules >= 34 || !e.def.anchored) &&
      e.statuses.some(
        (s) =>
          s.remainingTicks > 0 &&
          (s.type === 'freeze' || s.type === 'stun' || s.type === 'petrify' || s.type === 'sleep')
      );
    const brokenInAir = this.weaponRules >= 5 && e.state==='groggy' &&
      (e.z>0 || (e.finisherFlight && e.vz>0));
    const isAirborneOrRising = e.state === 'airborne' || e.z > 0 || brokenInAir;
    if (isHardControlled && (this.weaponRules >= 26 ? !isAirborneOrRising : e.z === 0 && !brokenInAir)) {
      e.aiState = 'idle';
      e.aiSlowedAttack = false;
      e.aiWindupDuration = undefined;
      e.aiRecoverDuration = undefined;
      e.aiConfusedWhiff = false;
      return;
    }

    // Groggy state
    if (e.state === 'groggy' && !brokenInAir) {
      e.vx = 0;
      e.vy = 0;
      return;
    }

    // APC Quick Rebound invulnerability state
    if (e.state === 'quick_rebound') {
      e.quickReboundTicks += 1;
      e.invulnTicks = 2;
      if (e.quickReboundTicks >= 45) {
        e.state = 'idle';
        e.invulnTicks = 6;
        e.aiCooldownTicks = 12; // Immediate counter-attack after rising!
      }
      return;
    }

    // Airborne physics with dynamic APC floating gravity protection / V34 normal-mob 12th air-hit gravity ramp
    if (e.state === 'airborne' || e.z > 0 || brokenInAir) {
      const frozenOrPetrifiedAir = this.weaponRules >= 34 && isTargetFrozenOrPetrified(e.statuses);
      if (frozenOrPetrifiedAir) e.vx = 0;
      const gravMult =
        this.weaponRules >= 34 && !e.def.hasProtectionSystem
          ? computeNormalMobGravityMultiplierV34(e.totalAirHits ?? 0)
          : computeFloatingGravityMultiplier(
              e.def.hasProtectionSystem,
              e.comboDamageTaken,
              e.maxHp,
              e.airHitsAfterCap
            );
      e.x = clamp(e.x + e.vx * FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX);
      e.z += e.vz * FIXED_DT;
      e.vz -= BASE_GRAVITY * e.def.weight * gravMult * FIXED_DT;
      if (e.z <= 0) {
        this.events.push({type:'enemy_landed',tick:this.tick,targetUid:0,x:e.x,y:e.y,z:0,value:Math.max(0,-e.vz)*e.def.weight});
        e.z = 0;
        e.vz = 0;
        e.vx = 0;
        if (this.weaponRules >= 34 && isHardControlled && !brokenInAir) {
          // D0 #5: Airborne hard-CC lands locked on ground without triggering downed / downed protection.
          e.state = 'idle';
          e.finisherFlight = false;
          e.downedTicks = 0;
          e.airJuggleHits = 0;
        } else {
          e.state = brokenInAir ? 'groggy' : 'downed';
          e.finisherFlight = false;
          e.downedTicks = 0;
          if (e.airHitsAfterCap > 0) {
            e.floatingImmunityTicks = 72; // 1.2s float immunity after protection drop
          }
          if (this.weaponRules >= 26) {
            e.comboDamageTaken = 0;
            e.standingComboDamage = 0;
            e.airHitsAfterCap = 0;
            e.forcedKnockdownActive = false;
          }
          if (this.weaponRules >= 34) {
            e.airJuggleHits = 0;
          }
        }
      }
      return;
    }

    // Downed state
    if (e.state === 'downed') {
      e.downedTicks += 1;
      // Mirror APC triggers Quick Rebound if player is nearby during ground window!
      if (
        e.def.aiArchetype === 'mirror_slayer_apc' &&
        this.aiAttackEnabled &&
        e.downedTicks === 10 &&
        Math.abs(this.player.x - e.x) < 220
      ) {
        e.state = 'quick_rebound';
        e.quickReboundTicks = 0;
        e.invulnTicks = 45;
        e.comboDamageTaken = 0;
        e.standingComboDamage = 0;
        e.airHitsAfterCap = 0;
        e.forcedKnockdownActive = false;
        e.otgHitCount = 0;
        e.otgBounceCount = 0;
        e.otgDamageTaken = 0;
        e.totalAirHits = 0;
        this.events.push({
          tick: this.tick,
          type: 'quick_rebound',
          text: 'APC 受身蹲伏!',
          x: e.x,
          y: e.y,
          z: 20,
        });
        return;
      }
      const naturalWakeupTicks = this.weaponRules >= 26 ? APC_NATURAL_WAKEUP_TICKS : 34;
      if (e.downedTicks >= naturalWakeupTicks) {
        e.state = 'idle';
        e.comboDamageTaken = 0;
        e.standingComboDamage = 0;
        e.airHitsAfterCap = 0;
        e.forcedKnockdownActive = false;
        e.otgHitCount = 0;
        e.otgBounceCount = 0;
        e.otgDamageTaken = 0;
        e.totalAirHits = 0;
        e.invulnTicks = APC_NATURAL_WAKEUP_INVULN_TICKS;
      }
      return;
    }

    // Hitstun recovery
    if (e.state === 'hitstun') {
      e.x = clamp(e.x + e.vx * FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX);
      e.vx *= 0.85;
      e.hitstunTicks -= 1;
      if (e.hitstunTicks <= 0) {
        e.state = 'idle';
        e.vx = 0;
        e.comboDamageTaken = 0;
        e.standingComboDamage = 0;
        e.airHitsAfterCap = 0;
        e.forcedKnockdownActive = false;
        e.otgHitCount = 0;
        e.otgBounceCount = 0;
        e.otgDamageTaken = 0;
        e.totalAirHits = 0;
      }
      return;
    }

    if (!this.aiAttackEnabled) {
      e.aiState = 'idle';
      return;
    }

    // Active AI Behavior Machine (with 3-channel telegraphs & readable Counter windows!)
    this.stepEnemyAI();
  }

  private stepEnemyAI(): void {
    const e = this.enemy;
    const p = this.player;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    // Q10: Immobilize locks voluntary approach movement under v26 (in-range attacks & knockback remain functional).
    const enemyImmobilized = this.weaponRules >= 26 && hasActiveStatus(e.statuses, 'immobilize');
    const slowMult = enemyImmobilized
      ? 0
      : e.statuses.some((s) => s.type === 'slow')
        ? SLOW_SPEED_MULTIPLIER
        : 1.0;

    if (e.aiState === 'idle' || e.aiState === 'approach_flank') {
      if (e.aiCooldownTicks > 0) e.aiCooldownTicks -= 1;
      e.facing = dx >= 0 ? 1 : -1;

      // Q08: Under v26, Blind shrinks enemy new-target acquisition radius to 30%.
      const enemyBlinded = this.weaponRules >= 26 && hasActiveStatus(e.statuses, 'blind');
      const blindMult = enemyBlinded ? BLIND_TARGET_RADIUS_MULT : 1.0;
      const desiredGap = (e.def.aiArchetype === 'ferman_boss' ? 165 : 115) * blindMult;
      const dyLimit = 26 * blindMult;
      if (Math.abs(dx) > desiredGap || Math.abs(dy) > dyLimit) {
        e.aiState = 'approach_flank';
        if (e.kickDraw?.tick === this.tick && !e.kickDraw.resisted) return;
        // Y-axis approach bias: align Y before rushing straight on X
        const stepX = Math.sign(dx) * e.def.moveSpeedX * slowMult * FIXED_DT;
        const stepY = Math.sign(dy) * e.def.moveSpeedY * slowMult * FIXED_DT;
        if (Math.abs(dx) > desiredGap) {
          e.x = clamp(e.x + stepX, WALKABLE_X_MIN, WALKABLE_X_MAX);
        }
        if (Math.abs(dy) > 12) {
          e.y = clamp(e.y + stepY, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
        }
      } else if (e.aiCooldownTicks <= 0) {
        // Choose readable signature attack
        e.aiState = 'windup';
        e.aiTick = 0;
        e.aiHitAlreadyLanded = false;
        // V34 (D4): Single combat RNG whiff roll per attack decision when enemy is confused (0 PRNG if not confused!)
        e.aiConfusedWhiff =
          this.weaponRules >= 34
            ? rollConfusedEnemyWhiffV34(hasActiveStatus(e.statuses, 'confusion'), this.rng.combat)
            : false;
        if (e.def.aiArchetype === 'goblin_flanker') {
          e.aiMoveId = 'low_sweep';
        } else if (e.def.aiArchetype === 'mirror_slayer_apc') {
          e.aiMoveId = 'apc_draw_slash';
        } else {
          // Ferman alternates Heavy Counterable Fist & Jumpable Ground Shockwave
          e.aiMoveId = this.rng.combat.chance(0.55) ? 'ferman_heavy_fist' : 'ferman_shockwave';
        }
        // F04: Snapshot Slow (0.65x) attack timing at cast start for normal scalable attacks
        // (excludes fixed shockwave mechanic; already-emitted telegraphs never shorten mid-cast).
        const startSpec = this.getEnemyMoveSpec(e.aiMoveId);
        const isFixedMove = e.aiMoveId === 'ferman_shockwave';
        const slowedAtStart = this.weaponRules >= 26 && !isFixedMove && hasActiveStatus(e.statuses, 'slow');
        e.aiSlowedAttack = slowedAtStart;
        e.aiWindupDuration = slowedAtStart
          ? applySlowToScalableTicks(startSpec.windupTicks, true)
          : startSpec.windupTicks;
        e.aiRecoverDuration = slowedAtStart
          ? applySlowToScalableTicks(startSpec.recoverTicks, true)
          : startSpec.recoverTicks;
      }
      return;
    }

    e.aiTick += 1;

    const moveSpec = this.getEnemyMoveSpec(e.aiMoveId);
    const effWindup = e.aiWindupDuration ?? moveSpec.windupTicks;
    const effRecover = e.aiRecoverDuration ?? moveSpec.recoverTicks;
    if (e.aiState === 'windup') {
      if (e.aiTick >= effWindup) {
        e.aiState = 'active_attack';
        e.aiTick = 0;
      }
      return;
    }

    if (e.aiState === 'active_attack') {
      const box = enemyAttackBox(e,e.aiMoveId==='ferman_shockwave'?'ring':'rect',
        moveSpec.offsetX,moveSpec.halfW,moveSpec.halfY,moveSpec.zMax);
      e.activeHitboxes.push(box);

      if (!e.aiHitAlreadyLanded && p.invulnTicks <= 0 && p.state !== 'quick_rebound') {
        const pHurt = buildPlayerHurtbox(p);
        if (aabbOverlap3D(box, pHurt)) {
          e.aiHitAlreadyLanded = true;
          if (this.weaponRules >= 34 && e.aiConfusedWhiff) {
            e.aiConfusedWhiff = false;
            this.floatingNumbers.push({
              id: this.nextFloatingId++,
              x: p.x,
              y: p.y,
              z: p.height + 10,
              value: 0,
              kind: 'status',
              label: '闪避 (敌混乱)',
              createdTick: this.tick,
            });
          } else {
            this.applyEnemyHitToPlayer(moveSpec.damage, moveSpec.knocksDown, moveSpec.label, false, moveSpec.zMax <= 20);
          }
        }
      }

      if (e.aiTick >= moveSpec.activeTicks) {
        e.aiState = 'recover';
        e.aiTick = 0;
      }
      return;
    }

    if (e.aiState === 'recover') {
      if (e.aiTick >= effRecover) {
        e.aiState = 'idle';
        e.aiMoveId = 'none';
        e.aiSlowedAttack = false;
        e.aiWindupDuration = undefined;
        e.aiRecoverDuration = undefined;
        e.aiCooldownTicks = e.def.aiArchetype === 'ferman_boss' ? 95 : 80;
      }
    }
  }

  private syncEnemyWarning():void {
    const e=this.enemy, primed=e.aiState==='active_attack'&&e.aiTick===0;
    this.telegraphs=[];
    if(!this.aiAttackEnabled||e.aiMoveId==='none'||(e.aiState!=='windup'&&!primed)||
      e.state==='groggy'||e.state==='airborne'||e.state==='downed'||e.state==='hitstun'||e.state==='quick_rebound')return;
    const spec=this.getEnemyMoveSpec(e.aiMoveId),shape=e.aiMoveId==='ferman_shockwave'?'ring':'rect';
    const box=enemyAttackBox(e,shape,spec.offsetX,spec.halfW,spec.halfY,spec.zMax);
    const windupTotal=e.aiWindupDuration ?? spec.windupTicks;
    this.telegraphs.push(attackTell(box,0,shape,spec.icon,spec.label,primed?1:e.aiTick/windupTotal,e.facing));
  }

  private getEnemyMoveSpec(moveId: EnemyRuntime['aiMoveId']): {
    windupTicks: number;
    activeTicks: number;
    recoverTicks: number;
    offsetX: number;
    halfW: number;
    halfY: number;
    zMax: number;
    damage: number;
    knocksDown: boolean;
    icon: ActiveTelegraph['icon'];
    label: string;
  } {
    switch (moveId) {
      case 'low_sweep':
        return {
          windupTicks: 42, // 0.70s clear telegraph
          activeTicks: 8,
          recoverTicks: 36,
          offsetX: 85,
          halfW: 75,
          halfY: 28,
          zMax: 16, // Jump (Z >= 18) cleanly clears low spear sweep!
          damage: 2400,
          knocksDown: true,
          icon: 'spear',
          label: '炭爪低扫 · 可起跳',
        };
      case 'apc_draw_slash':
        return {
          windupTicks: 38,
          activeTicks: 8,
          recoverTicks: 42,
          offsetX: 110,
          halfW: 115,
          halfY: 64,
          zMax: 105,
          damage: 4200,
          knocksDown: true,
          icon: 'slash',
          label: '镜像拔刀 (可破招/Y轴躲避)',
        };
      case 'ferman_shockwave':
        return {
          windupTicks: 54, // 0.90s Borodin/Ferman quake telegraph
          activeTicks: 10,
          recoverTicks: 50,
          offsetX: 0,
          halfW: 360,
          halfY: 160,
          zMax: 18, // Jump or Quick-Rebound avoids ground shockwave!
          damage: 5800,
          knocksDown: true,
          icon: 'shockwave',
          label: '虚空震地波 · 起跳或倒地受身',
        };
      case 'ferman_heavy_fist':
      default:
        return {
          windupTicks: 46, // 0.76s huge Counter Window!
          activeTicks: 10,
          recoverTicks: 48,
          offsetX: 130,
          halfW: 110,
          halfY: 56,
          zMax: 120,
          damage: 6500,
          knocksDown: true,
          icon: 'fist',
          label: '霸体重拳 (黄光破招窗口!)',
        };
    }
  }

  private applyEnemyHitToPlayer(
    damage: number,
    knocksDown: boolean,
    moveLabel: string,
    isGrab = false,
    isGroundOtg = false,
  ): void {
    const p = this.player;
    if(this.technique.redirected(this.enemy)||this.technique.taunted(this.enemy)&&this.rng.combat.chance(.2))return;
    if (this.weaponRules >= 26 && hasActiveStatus(this.enemy.statuses, 'blind')) {
      if (!rollBlindHitCheck(true, this.rng.combat)) {
        this.floatingNumbers.push({
          id: this.nextFloatingId++,
          x: p.x,
          y: p.y,
          z: p.height + 10,
          value: 0,
          kind: 'status',
          label: '闪避 (敌失明)',
          createdTick: this.tick,
        });
        return;
      }
    }
    if (this.weaponRules >= 27 && this.professionActions.tryConsumeDivineGrace(this.tick)) {
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: p.x,
        y: p.y,
        z: p.height + 14,
        value: 0,
        kind: 'poise_break',
        label: '圣佑护盾 · 抵挡直击!',
        createdTick: this.tick,
      });
      return;
    }
    // V35 (Wave B1): Monk Swaying first-4-tick low-profile graze-evade (non-grab attacks only)
    if (
      this.weaponRules >= 35 &&
      !isGrab &&
      p.monkStance === 'swaying' &&
      (p.monkStanceTicks ?? 0) > 0 &&
      MONK_STANCE_DURATION_TICKS_V35 - (p.monkStanceTicks ?? 0) < MONK_SWAY_EVADE_TICKS_V35
    ) {
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: p.x,
        y: p.y,
        z: p.height + 12,
        value: 0,
        kind: 'status',
        label: '摆动闪避!',
        createdTick: this.tick,
      });
      return;
    }
    const iceCover=this.weaponRules>=36 && !isGrab && this.skillPrimitives.insideIceWall(p.x,p.y);
    // Q10: Under v26, Cursed enemy outgoing attack scales by ×0.8 once (restoring immediately on expiry).
    if (this.weaponRules >= 26 && hasActiveStatus(this.enemy.statuses, 'curse')) {
      damage = Math.max(1, Math.round(damage * CURSE_STAT_MULTIPLIER));
    }
    if (this.weaponRules >= 27) {
      const hasG2 =
        this.weaponRules < 36 &&
        this.runners.some((b) => b.kind === 'g_series_drone' && b.droneForm === 2 && b.remainingTicks > 0);
      const profDr = this.professionActions.getPlayerDamageReductionRatio(this.tick, hasG2);
      const auraDr =
        this.weaponRules >= 36
          ? this.skillPrimitives.collectActiveAuraMods(p.x, p.y, this.enemy.x, this.enemy.y).drRatio +
            (p.buffs.some((b) => b.id === 'buff_ek_nature_guardian' && b.remainingTicks > 0) ? 0.2 : 0)
          : 0;
      const tfDr =
        this.weaponRules >= 36 ? this.transformBar.getDamageReductionRatio(p.buffs, this.weaponRules) : 0;
      const buffDrV36 =
        this.weaponRules >= 36
          ? Math.min(
              0.5,
              p.buffs.reduce(
                (acc, b) =>
                  acc + (b.remainingTicks > 0 && (b.damageReductionPct ?? 0) > 0 ? b.damageReductionPct! / 100 : 0),
                0,
              ),
            )
          : 0;
      const dr = this.weaponRules >= 36 ? Math.min(0.85, profDr + auraDr + tfDr + buffDrV36 + (iceCover?.25:0)) : profDr;
      if (dr > 0) damage = Math.max(1, Math.round(damage * (1 - dr)));
    }
    if (this.weaponRules >= 36 && p.classId === 'nen_master' &&
        this.skillPrimitives.absorbUltimateGuard(this.buildSkillPrimitiveAdapter(),damage)) return;
    damage=this.technique.damageTaken(p,damage);
    if(!damage)return;

    // V34 (WS-B B2): Ground Guard & Perfect Parry (frontal, non-grab, direct hits ONLY)
    if (
      this.weaponRules >= 34 &&
      p.state === 'guard' &&
      !isGrab &&
      !isBackAttackHit(this.enemy.x, p.x, p.facing)
    ) {
      const guardTickNow = p.guardTicks ?? 1;
      if (guardTickNow <= GUARD_PARRY_WINDOW_TICKS_V34) {
        const parryDmg = Math.max(1, Math.round(damage * GUARD_PARRY_DAMAGE_MULT_V34));
        p.hp = Math.max(Math.floor(p.maxHp * 0.05), p.hp - parryDmg);
        p.hitstopTicks = Math.max(p.hitstopTicks, GUARD_PARRY_HITSTOP_TICKS_V34);
        this.enemy.hitstopTicks = Math.max(this.enemy.hitstopTicks, GUARD_PARRY_HITSTOP_TICKS_V34);
        p.lastParryTick = this.tick;
        p.state = 'idle';
        p.guardTicks = 0;
        p.guardRecoveryTicks = 0;
        p.guardRequiresRelease = true;

        const tOut = applyToughnessDamage(this.enemy.toughness, {
          basePoiseDamage: GUARD_PARRY_TOUGHNESS_CHIP_V34,
          weaponPoiseFactor: 1,
          isGrabCannon: false,
          isCounter: false,
        });
        if (tOut.triggeredBreak) {
          this.cancelBerserkPush(0);
          this.enemy.state = 'groggy';
          this.enemy.aiState = 'idle';
          this.enemy.aiMoveId = 'none';
          this.telegraphs = [];
          this.dpsMetrics.groggyBreaks += 1;
          this.events.push({
            tick: this.tick,
            type: 'groggy_break',
            targetUid: 0,
            x: this.enemy.x,
            y: this.enemy.y,
            z: this.enemy.z + 70,
          });
        } else if (!this.enemy.def.anchored && this.enemy.state !== 'groggy') {
          this.enemy.state = 'hitstun';
          this.enemy.hitstunTicks = Math.max(this.enemy.hitstunTicks, GUARD_PARRY_STAGGER_TICKS_V34);
          this.enemy.aiState = 'idle';
          this.enemy.aiMoveId = 'none';
          this.enemy.activeHitboxes = [];
        }

        // Profession linkages on Perfect Parry (Asura / Weapon Master / Elven Knight)
        if (p.classId === 'asura') {
          this.discipline.seals = Math.min(5, this.discipline.seals + 1);
          this.professionActions.state.asuraFrustrationWindowUntil =
            this.tick + GUARD_PARRY_HITSTOP_TICKS_V34 + 10;
        } else if (p.classId === 'weapon_master') {
          this.professionActions.state.wmFlowEntryFrom = this.tick + 1;
          this.professionActions.state.wmFlowEntryUntil =
            this.tick + GUARD_PARRY_HITSTOP_TICKS_V34 + 14;
          p.parryCounterUntilTick = this.tick + GUARD_PARRY_HITSTOP_TICKS_V34 + 30;
        } else if (p.classId === 'elven_knight') {
          p.parryCounterUntilTick = this.tick + GUARD_PARRY_HITSTOP_TICKS_V34 + 60;
        }

        this.floatingNumbers.push({
          id: this.nextFloatingId++,
          x: p.x,
          y: p.y,
          z: p.height + 16,
          value: parryDmg,
          kind: 'poise_break',
          label: '完美招架!',
          createdTick: this.tick,
        });
        this.events.push({
          tick: this.tick,
          type: 'parry_success',
          targetUid: 0,
          value: parryDmg,
          text: '完美招架!',
          x: p.x,
          y: p.y,
          z: 54,
        });
        return;
      }

      // Normal Guard Block (tick > 8): 30% direct damage (V36 Universal Guard Lv.1-5 -> 70%..85% DR!), 36px pushback, 8t block stun
      const guardMult =
        this.weaponRules >= 36
          ? computeUniversalRuntimeBonusesV36(this.universalSkillLevelsV36, this.weaponRules).guardDamageTakenMult
          : GUARD_BLOCK_DAMAGE_MULT_V34;
      const blockDmg = Math.max(1, Math.round(damage * guardMult));
      p.hp = Math.max(Math.floor(p.maxHp * 0.05), p.hp - blockDmg);
      p.x = clamp(p.x - p.facing * GUARD_BLOCK_PUSH_PX_V34, WALKABLE_X_MIN, WALKABLE_X_MAX);
      p.guardBlockStunTicks = GUARD_BLOCK_STUN_TICKS_V34;
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: p.x,
        y: p.y,
        z: p.height + 10,
        value: blockDmg,
        kind: 'status',
        label: '格挡',
        createdTick: this.tick,
      });
      this.events.push({
        tick: this.tick,
        type: 'guard_block',
        targetUid: 0,
        value: blockDmg,
        text: '格挡成功',
        x: p.x,
        y: p.y,
        z: 48,
      });
      return;
    }

    const isSuperArmored =
      iceCover || this.primitiveSuperArmorActive ||
      (this.weaponRules >= 35 && this.tick < this.v35SuperArmorUntilTick) ||
      (this.weaponRules >= 36 && !isGrab && this.transformBar.grantsSuperArmor(p.buffs, this.weaponRules)) ||
      (this.weaponRules >= 36 && !isGrab && this.playerShieldHp > 0 && this.playerShieldTicks > 0 && this.playerShieldGrantsSuperArmor) ||
      (this.weaponRules >= 36 &&
        !isGrab &&
        p.state === 'skill' &&
        (p.activeSkill?.scalingMode === 'cast_speed' ||
          Boolean(p.activeSkill?.formSpec?.charge) ||
          this.skillPrimitives.getActiveChargeRatio() > 0) &&
        p.buffs.some((b) => b.id === 'buff_univ_indomitable_spirit' && b.remainingTicks > 0)) ||
      (this.weaponRules >= 36 &&
        !isGrab &&
        p.buffs.some((b) => b.id === 'buff_power_fist' && b.remainingTicks > 0)) ||
      (this.technique.enabled?guardFrame(p):
      p.state === 'skill' &&
      p.activeSkill?.timeline.superArmorTicks !== null &&
      p.activeSkill?.timeline.superArmorTicks !== undefined);

    if (this.weaponRules >= 36 && this.playerShieldHp > 0 && this.playerShieldTicks > 0) {
      const shieldCap = Math.round(p.maxHp * 1.2);
      const remShield = Math.max(0, shieldCap - this.roomShieldAbsorbedHp);
      const absorbed = Math.min(damage, this.playerShieldHp, remShield);
      if (absorbed > 0) {
        this.playerShieldHp -= absorbed;
        this.roomShieldAbsorbedHp += absorbed;
        damage = Math.max(0, damage - absorbed);
        if (this.playerShieldHp <= 0) {
          this.playerShieldHp = 0;
          this.playerShieldTicks = 0;
          this.playerShieldGrantsSuperArmor = false;
        }
      }
    }
    p.hp = Math.max(Math.floor(p.maxHp * 0.05), p.hp - damage); // Dojo never hard-kills player
    // Q04: Player Electrocution bonus damage on confirmed direct hit in Dojo as well.
    if (this.weaponRules >= 26 && p.statuses) {
      const elecDmg = triggerElectrocutionOnHit(p.statuses);
      if (elecDmg > 0) {
        p.hp = Math.max(Math.floor(p.maxHp * 0.05), p.hp - elecDmg);
        this.floatingNumbers.push({
          id: this.nextFloatingId++,
          x: p.x,
          y: p.y,
          z: p.height + 18,
          value: elecDmg,
          kind: 'status',
          label: '感电',
          createdTick: this.tick,
        });
      }
    }
    this.screenShakeTicks = 6;
    this.screenShakeIntensity = 5;

    this.floatingNumbers.push({
      id: this.nextFloatingId++,
      x: p.x,
      y: p.y,
      z: p.height + 10,
      value: damage,
      kind: 'status',
      label: isSuperArmored ? '霸体硬抗' : moveLabel,
      createdTick: this.tick,
    });

    if (!isSuperArmored) {
      const wasDowned = p.state === 'downed' && p.z === 0;
      p.activeSkill = null;
      this.clearWarpGrabState();
      if (this.weaponRules >= 34) this.clearV34TransientOnInterrupt();
      p.tempestRoute=undefined;
      p.gauntletScale=undefined;
      if (this.weaponRules >= 35 && wasDowned && (!knocksDown || isGroundOtg)) {
        // V35: Grounded/OTG hit on an already-downed player records downedBounceTick & keeps downed state.
        p.downedBounceTick = this.tick;
        p.state = 'downed';
      } else if (knocksDown) {
        p.state = 'airborne';
        p.vx = -p.facing * 140;
        p.vz = 280;
      } else {
        p.state = 'hitstun';
        p.hitstunTicks = this.technique.enabled&&p.buffs.some(b=>b.id==='buff_derange')?9:16;
      }
    }

    this.events.push({
      tick: this.tick,
      type: 'player_damaged',
      value: damage,
      text: moveLabel,
      x: p.x,
      y: p.y,
      z: 40,
    });
  }

  /**
   * P0-09 / G5-L Invariant: True Awakening link cannot be re-bound mid-combat while any awakening skill
   * (R / T / Y) is on cooldown! Reset cooldowns/match first before switching link.
   */
  private clearWarpGrabState(): void {
    this.warpGrabLock = null;
    this.grabSnappedTargets.clear();
  }

  private buildEnemyGrabInfo(): GrabTargetInfo {
    const e = this.enemy;
    return {
      uid: 0,
      x: e.x,
      y: e.y,
      z: e.z,
      hp: e.hp,
      invulnTicks: e.invulnTicks,
      state: e.state,
      hurtboxHeight: e.def.hurtboxHeight,
      anchored: e.def.anchored,
      tier: e.def.tier,
      toughnessPhase: e.toughness.phase,
      isSuperArmored: e.def.tier !== 'normal' && e.toughness.phase === 'active',
      lastHitstunByPlayerTick: e.lastHitstunByPlayerTick,
    };
  }

  private tryAcquireWarpGrabLock(skill: SkillDefinition): void {
    if (this.weaponRules < 26 || !skill.isGrab || this.warpGrabLock) return;
    const skillTickInt = Math.floor(this.player.skillTick);
    if (skillTickInt > WARP_GRAB_STARTUP_MAX_TICK) return;
    const zRange: readonly [number, number] = skill.timeline.hits[0]?.hitbox.z ?? [0, 105];
    const targetUid = selectWarpGrabCandidate(
      this.player,
      [this.buildEnemyGrabInfo()],
      zRange,
      this.tick
    );
    if (targetUid !== null) {
      this.warpGrabLock = {
        castTick: this.castTick,
        targetUid,
        lockedAtSkillTick: skillTickInt,
        consumed: false,
      };
    }
  }

  private enqueueBerserkPush(sourceUid: number): void {
    if (this.weaponRules < 26) return;
    const e = this.enemy;
    if (e.hp <= 0 || e.toughness.phase === 'groggy') return;
    if (this.pendingBerserkPushes.some((entry) => entry.sourceUid === sourceUid)) return;
    this.pendingBerserkPushes.push({
      sourceUid,
      createdTick: this.tick,
      remainingTicks: BERSERK_PUSH_TELEGRAPH_TICKS,
      maxTicks: BERSERK_PUSH_TELEGRAPH_TICKS,
      radiusPx: BERSERK_PUSH_RADIUS_PX,
      pushDistancePx: BERSERK_PUSH_DISTANCE_PX,
    });
    e.berserkTelegraphTicks = BERSERK_PUSH_TELEGRAPH_TICKS;
    this.events.push({
      tick: this.tick,
      type: 'berserk_push',
      targetUid: sourceUid,
      text: '狂暴蓄力 · 即将震退!',
      x: e.x,
      y: e.y,
      z: 50,
    });
  }

  private cancelBerserkPush(sourceUid: number): void {
    for (let i = this.pendingBerserkPushes.length - 1; i >= 0; i--) {
      if (this.pendingBerserkPushes[i].sourceUid === sourceUid) {
        this.pendingBerserkPushes.splice(i, 1);
      }
    }
    this.enemy.berserkTelegraphTicks = 0;
  }

  private stepBerserkPushes(): void {
    const e = this.enemy;
    for (let i = this.pendingBerserkPushes.length - 1; i >= 0; i--) {
      const entry = this.pendingBerserkPushes[i];
      if (e.hp <= 0 || e.toughness.phase === 'groggy') {
        this.pendingBerserkPushes.splice(i, 1);
        e.berserkTelegraphTicks = 0;
        continue;
      }
      if (entry.createdTick >= this.tick) continue;
      entry.remainingTicks -= 1;
      if (entry.remainingTicks > 0) {
        e.berserkTelegraphTicks = entry.remainingTicks;
        continue;
      }
      this.pendingBerserkPushes.splice(i, 1);
      e.berserkTelegraphTicks = 0;
      const push = computeBerserkPushDestination(
        this.player,
        e,
        entry.radiusPx,
        entry.pushDistancePx
      );
      if (push.pushed) {
        this.player.x = push.nextX;
        this.player.y = push.nextY;
        this.events.push({
          tick: this.tick,
          type: 'berserk_push',
          targetUid: entry.sourceUid,
          text: '狂暴震退!',
          x: e.x,
          y: e.y,
          z: 50,
        });
      }
    }
  }

  public canChangeTrueAwakeningLink(): boolean {
    for (const sk of this.classPack.skills) {
      if (sk.slotKey === 'R' || sk.slotKey === 'T' || sk.slotKey === 'Y') {
        if ((this.player.cooldowns[sk.id] ?? 0) > 0) return false;
      }
    }
    return true;
  }

  public setTrueAwakeningLink(link: 'first' | 'second'): boolean {
    if (!this.canChangeTrueAwakeningLink()) return false;
    this.trueAwakeningLink = link;
    return true;
  }

  /**
   * Bit-exact state hash used by Gate 1 cross-refresh determinism verification (fixes P2-01 / G1-H1 & G1-H2):
   * Encodes high-precision coordinates (1e6), raw uint32 PRNG states (no *1000 truncation),
   * cooldowns, buffs, statuses (including electrocution charges), enemy vz, hitstop, and toughness stage!
   */
  public computeStateHash(): string {
    const encStr = (s: string): number => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    const words: number[] = [
      this.tick >>> 0,
      Math.round(this.player.x * 1_000_000) | 0,
      Math.round(this.player.y * 1_000_000) | 0,
      Math.round(this.player.z * 1_000_000) | 0,
      Math.round(this.player.vx * 10_000) | 0,
      Math.round(this.player.vy * 10_000) | 0,
      Math.round(this.player.vz * 10_000) | 0,
      this.player.hp | 0,
      this.player.mp | 0,
      this.player.comboCount | 0,
      this.player.hitstopTicks | 0,
      this.player.hitstunTicks | 0,
      this.player.invulnTicks | 0,
      this.player.quickReboundRecoveryTicks | 0,
      this.trueAwakeningLink === 'first' ? 1 : 2,
      Math.round(this.enemy.x * 1_000_000) | 0,
      Math.round(this.enemy.y * 1_000_000) | 0,
      Math.round(this.enemy.z * 1_000_000) | 0,
      Math.round(this.enemy.vx * 10_000) | 0,
      Math.round(this.enemy.vy * 10_000) | 0,
      Math.round(this.enemy.vz * 10_000) | 0,
      this.enemy.hp | 0,
      this.enemy.hitstopTicks | 0,
      this.enemy.hitstunTicks | 0,
      this.enemy.toughness.current | 0,
      this.enemy.toughness.breakCount | 0,
      this.enemy.toughness.phase === 'groggy' ? 2 : this.enemy.toughness.phase === 'refill_lock' ? 1 : 0,
      this.enemy.toughness.phaseRemainingTicks | 0,
      this.dpsMetrics.totalDamage | 0,
      this.dpsMetrics.hitCount | 0,
      this.rng.combat.getState() >>> 0,
    ];

    const cdKeys = Object.keys(this.player.cooldowns).sort();
    for (const k of cdKeys) {
      const rem = this.player.cooldowns[k] ?? 0;
      if (rem > 0) {
        words.push(encStr(k), rem >>> 0);
      }
    }
    for (const b of this.player.buffs) {
      if (b.silverRounds !== undefined) words.push(0x51A7, b.silverRounds);
      words.push(
        encStr(b.id),
        b.remainingTicks >>> 0,
        Math.round(b.skillAttackPct * 100) | 0,
        Math.round(b.strBonus) | 0
      );
    }
    for (const st of this.enemy.statuses) {
      words.push(
        encStr(st.type),
        st.remainingTicks >>> 0,
        st.remainingTriggers >>> 0,
        st.stacks >>> 0,
        Math.round(st.damagePerTick * 100) | 0
      );
    }
    appendTempestHash(words,this.player.tempestRoute);
    if(this.weaponRules>=16)this.voyageCharge.appendHash(words, this.weaponRules);
    if (this.weaponRules >= 27) {
      this.professionActions.appendHash(words);
      words.push(this.legacyRunners.length >>> 0);
      for (const b of this.legacyRunners) {
        words.push(
          b.id | 0,
          (b.droneForm ?? 1) | 0,
          b.remainingTicks | 0,
          b.fireCooldownTicks | 0,
          b.damageValue | 0,
        );
      }
    }
    if (this.weaponRules >= 34) {
      const pStatuses = this.player.statuses ?? [];
      words.push(pStatuses.length >>> 0);
      for (const st of pStatuses) {
        words.push(
          encStr(st.type),
          st.remainingTicks >>> 0,
          st.tickTimer | 0,
          st.stacks >>> 0,
          st.remainingTriggers >>> 0,
          Math.round(st.damagePerTick * 100) | 0,
          st.inflictedTick ?? -1,
          encStr(st.sourceElem ?? ''),
          st.frozenAtTick ?? -1,
          st.frozenFacing ?? 0,
          encStr(st.frozenSourceState ?? ''),
          st.freezeHitCount ?? 0,
          st.freezeBreakThreshold ?? 0,
        );
      }
      const ccKeys = Object.keys(this.playerCcImmunityUntil).sort();
      words.push(ccKeys.length >>> 0);
      for (const k of ccKeys) {
        const until = this.playerCcImmunityUntil[k as import('./types').StatusType] ?? 0;
        if (until > 0) {
          words.push(encStr(k), until | 0);
        }
      }
      words.push(
        this.prevPlayerDirMask | 0,
        this.playerLastShatterTick ?? -1,
        this.statusCleanseImmunityUntil | 0,
        this.enemy.airJuggleHits ?? 0,
        this.enemy.lastShatterTick ?? -1,
        // V34 (WS-B): basic actions, input buffer, air/backstep/slide, combo, quick rebound CD, guard & OTG
        encStr(this.player.state),
        Math.round(this.player.height * 100) | 0,
        (this.player.backstep ?? 0) | 0,
        (this.player.backstepTicks ?? 0) | 0,
        this.player.backstepCutUsed ? 1 : 0,
        (this.player.backstepCdTicks ?? 0) | 0,
        (this.player.landingRecoveryTicks ?? 0) | 0,
        this.player.landingRecoveryFromBackstep ? 1 : 0,
        (this.player.dashGraceTicks ?? 0) | 0,
        Math.round((this.player.dashSlideVx ?? 0) * 100) | 0,
        (this.player.airAttackCount ?? 0) | 0,
        (this.player.airHoverUsed ?? 0) | 0,
        this.player.airZUsed ? 1 : 0,
        Math.round((this.player.airZStartZ ?? 0) * 100) | 0,
        (this.player.airZStompCount ?? 0) | 0,
        (this.player.basicComboStep ?? 0) | 0,
        (this.player.basicComboResetTick ?? -1) | 0,
        (this.player.quickReboundCdTicks ?? 0) | 0,
        (this.player.guardTicks ?? 0) | 0,
        (this.player.guardRecoveryTicks ?? 0) | 0,
        (this.player.guardBlockStunTicks ?? 0) | 0,
        this.player.guardRequiresRelease ? 1 : 0,
        (this.player.lastParryTick ?? -1) | 0,
        (this.player.parryCounterUntilTick ?? -1) | 0,
        (this.enemy.otgHitCount ?? 0) | 0,
        (this.enemy.otgBounceCount ?? 0) | 0,
        (this.enemy.otgDamageTaken ?? 0) | 0,
        (this.enemy.totalAirHits ?? 0) | 0,
      );
      this.inputParser.appendHashV34(words);
      this.actionBuffer.appendHash(words);
      words.push(this.enemy.statuses.length >>> 0);
      for (const st of this.enemy.statuses) {
        words.push(
          st.tickTimer | 0,
          st.inflictedTick ?? -1,
          statusSourceWord(st.sourceLabel,encStr),
          encStr(st.sourceElem ?? ''),
          st.frozenAtTick ?? -1,
          st.frozenFacing ?? 0,
          encStr(st.frozenSourceState ?? ''),
          st.freezeHitCount ?? 0,
          st.freezeBreakThreshold ?? 0,
        );
      }
      const onceKeys = [...this.castStatusOnceTargets].sort();
      words.push(onceKeys.length >>> 0);
      for (const ok of onceKeys) words.push(encStr(ok));
      appendEnemyStatusV34HashWords(
        words,
        encStr,
        this.enemy.statusBuildup,
        this.enemy.ccDiminish,
        this.enemy.aiConfusedWhiff,
      );
      this.skillPrimitives.appendHash(words);
    }
    if (this.weaponRules >= 35) {
      const monkOrd = this.player.monkStance === 'ducking' ? 1 : this.player.monkStance === 'swaying' ? 2 : 0;
      const pendingMonkOrd =
        this.player.pendingMonkStance === 'ducking' ? 1 : this.player.pendingMonkStance === 'swaying' ? 2 : 0;
      words.push(
        (this.player.leapBuffTicks ?? 0) | 0,
        (this.player.leapCooldownTicks ?? 0) | 0,
        monkOrd | 0,
        (this.player.monkStanceTicks ?? 0) | 0,
        pendingMonkOrd | 0,
        this.worldToyStock | 0,
        this.worldToyCooldownTicks | 0,
        Math.max(0, this.v35SuperArmorUntilTick - this.tick) | 0,
        (this.player.downedBounceTick ?? -1) | 0,
      );
      this.v35ClassSystems.appendHash(words, this.weaponRules);
    }
    if (this.weaponRules >= 36) {
      words.push(
        this.stPowerFistArmorUntilTick | 0,
        this.stPowerFistArmorIcdUntilTick | 0,
      );
      for (const b of this.player.buffs) {
        words.push((b.intBonus ?? 0) | 0, (b.magCritPct ?? 0) | 0);
        const stEntries = b.statusTargetBonusPct
          ? Object.entries(b.statusTargetBonusPct).sort(([ka], [kb]) => ka.localeCompare(kb))
          : [];
        words.push(stEntries.length >>> 0);
        for (const [sk, sv] of stEntries) {
          words.push(encStr(sk), Math.round((sv ?? 0) * 100) | 0);
        }
      }
      const sortedLockedV36 = [...this.lockedManualSkills].sort();
      words.push(
        this.activeHotbarPage | 0,
        this.prevHotbarPageToggle ? 1 : 0,
        sortedLockedV36.length >>> 0,
      );
      for (const lid of sortedLockedV36) {
        words.push(encStr(lid));
      }
      // WS-2 §5.3: SkillPrimitiveRuntime V36 delta, AirCast state, transform sub-CDs, and room heal/shield/fountain caps
      this.skillPrimitives.appendHashV36(words, this.tick);
      const airCountKeys = Object.keys(this.v36AirCastCounts).sort();
      words.push(
        this.v36AirHoverRemainingTicks | 0,
        Math.round(this.v36AirHoverGravityMult * 1000) | 0,
        airCountKeys.length >>> 0,
      );
      for (const ak of airCountKeys) {
        words.push(encStr(ak), (this.v36AirCastCounts[ak] ?? 0) | 0);
      }
      const tfCdKeys = Object.keys(this.v36TransformCooldowns).sort();
      words.push(tfCdKeys.length >>> 0);
      for (const tk of tfCdKeys) {
        words.push(encStr(tk), (this.v36TransformCooldowns[tk] ?? 0) | 0);
      }
      words.push(
        this.roomHealUsedHp | 0,
        this.roomShieldAbsorbedHp | 0,
        this.lifeFountainUsedInRun | 0,
        this.v36VoyageGuaranteedCritUntilTick | 0,
      );
      this.cancelGraph.appendHash(words, this.weaponRules);
      this.transformBar.appendHash(words, this.player.buffs, this.weaponRules);
      this.classPassives.appendHash(words, this.weaponRules);
    }
    return fnv1aHashRawU32(words);
  }

  private handleV35InputShortcuts(input: RawInputState, intent: ParsedActionIntent): boolean {
    if (this.weaponRules < 35) return false;
    const isV36 = this.weaponRules >= 36;
    const p = this.player;
    const spaceEdge = Boolean(input.space) && !this.v35PrevSpaceHeld;
    const skillZEdge = Boolean(input.skillZ) && !this.v35PrevSkillZHeld;
    let pressedSlotKey: string | null = null;
    if (isV36) {
      for (const k of FIXED_SHORTCUT_SCAN_ORDER) {
        if (input.quickSlots[k] && !this.v35PrevQuickSlots[k] && !this.v36CurrentStepConsumedKeys.has(k)) {
          pressedSlotKey = k;
          break;
        }
      }
    } else {
      for (const [k, v] of Object.entries(input.quickSlots)) {
        if (v && !this.v35PrevQuickSlots[k]) {
          pressedSlotKey = k;
          break;
        }
      }
    }

    // 1. Sword Master ↓+Space active 4-element switch (never collides with Leap or primitive Space)
    if (
      p.classId === 'sword_master' &&
      spaceEdge &&
      input.down &&
      !input.up &&
      intent.type !== 'leap' &&
      !(isV36 && this.skillPrimitives.revisedCasts && intent.type === 'skill_command') &&
      !this.skillPrimitives.isPrimitiveSpaceActive(this.weaponRules)
    ) {
      if (isV36) this.v36CurrentStepConsumedKeys.add('Space');
      const nextElem = this.v35ClassSystems.cycleSwordMasterElement(this.weaponRules);
      const elemCn = nextElem === 'ice' ? '冰霜' : nextElem === 'fire' ? '烈焰' : nextElem === 'light' ? '雷光' : '暗蚀';
      this.events.push({
        tick: this.tick,
        type: 'skill_cast',
        skillId: 'sm_elem_switch',
        vfxType: 'sm_elemental_blades',
        text: `灵刃召来 · ${elemCn}`,
        x: p.x,
        y: p.y,
        z: p.z,
        facing: p.facing,
      });
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: p.x,
        y: p.y,
        z: p.height + 16,
        value: 0,
        kind: 'status',
        label: `灵刃召来 · ${elemCn}`,
        createdTick: this.tick,
      });
      this.actionBuffer.clear();
      return true;
    }

    // 2. Rogue Hit End trigger (Z or re-press parent slot/skill during 24t finisher window)
    if (p.classId === 'rogue' && (isV36 ? this.cancelGraph.isRogueHitEndReady() : this.v35ClassSystems.isRogueHitEndWindowOpen())) {
      const canTrigger =
        p.state !== 'skill' ||
        (p.hasHitCurrentAction && p.skillTick >= Math.floor(p.skillEffectiveTotalTicks * 0.4));
      const activeSlots = isV36 ? this.getActiveHotbarSlotsV36().slotSkills : null;
      const pressedSkillId =
        isV36
          ? (pressedSlotKey
              ? activeSlots?.[pressedSlotKey as HotbarSlotKey]?.id ?? null
              : (intent.type === 'skill_command' || intent.type === 'skill_quickslot')
                ? intent.skill?.id ?? null
                : null)
          : null;
      if (canTrigger && (skillZEdge || pressedSlotKey !== null || (isV36 && pressedSkillId !== null))) {
        if (isV36) {
          const heV36 = this.cancelGraph.tryTriggerRogueHitEndV36({
            jobId: 'rogue',
            pressedSlotKey,
            pressedSkillId,
            pressedSkillZ: skillZEdge && !this.v36CurrentStepConsumedKeys.has('Z'),
            isAirborne: p.z > 0,
            weaponRules: this.weaponRules,
          });
          if (heV36.triggered && heV36.variant) {
            if (pressedSlotKey) this.v36CurrentStepConsumedKeys.add(pressedSlotKey);
            else if (skillZEdge) this.v36CurrentStepConsumedKeys.add('Z');
            this.executeRogueHitEndV36(heV36.variant.sourceSkillId, heV36.starsSpent, heV36.damageMult);
            this.preBufferedSkill = null;
            this.actionBuffer.clear();
            return true;
          }
        } else {
          const he = this.v35ClassSystems.tryTriggerRogueHitEnd({
            jobId: 'rogue',
            pressedSlotKey,
            pressedSkillId,
            pressedSkillZ: skillZEdge,
            weaponRules: this.weaponRules,
          });
          if (he.triggered) {
            this.executeRogueHitEndV35(he);
            this.preBufferedSkill = null;
            this.actionBuffer.clear();
            return true;
          }
        }
      }
    }
    return false;
  }

  private executeRogueHitEndV36(sourceSkillId: string, starsSpent: number, damageMult: number): void {
    const p = this.player;
    const variant = getRogueHitEndVariantV36(sourceSkillId);
    p.x = clamp(p.x + p.facing * variant.dashVx * FIXED_DT * 3, WALKABLE_X_MIN, WALKABLE_X_MAX);
    const scaledHits: SkillHitEvent[] = variant.hits.map((h) => ({
      activeTicks: [...h.activeTicks],
      hitbox: {
        x: [...h.hitbox.x],
        y: [...h.hitbox.y],
        z: [...h.hitbox.z],
      },
      damageMode: h.damageMode,
      percentValue: Math.round(h.percentValue * damageMult),
      fixedValue: h.fixedValue,
      basePoiseDamage: h.basePoiseDamage + starsSpent * 2,
      hitstopMult: h.hitstopMult,
      hitstunTicks: h.hitstunTicks,
      launch: { ...h.launch },
      statusInflict: h.statusInflict,
      vfxType: h.vfxType,
    }));
    const syntheticSkill: SkillDefinition = {
      ...(this.classPack.skills[0]!),
      id: 'rogue_hit_end',
      name: `${variant.label} · ${starsSpent}星`,
      slotKey: 'Z',
      isBasicTraining: false,
      timeline: {
        totalTicks: variant.totalTicks,
        superArmorTicks: [0, variant.totalTicks],
        invulnTicks: null,
        dashVelocityX: variant.dashVx,
        hits: scaledHits,
      },
    };
    this.events.push({
      tick: this.tick,
      type: 'skill_cast',
      skillId: 'rogue_hit_end',
      vfxType: variant.vfxType,
      text: `${variant.label} · ${starsSpent}星 ×${damageMult.toFixed(2)}`,
      x: p.x,
      y: p.y,
      z: p.z,
      facing: p.facing,
    });
    for (const h of scaledHits) {
      const worldBox = transformSkillHitbox(p.x, p.y, p.z, p.facing, h.hitbox, 0, this.control.scaledReach);
      this.resolvePlayerHitbox(
        syntheticSkill,
        h,
        worldBox,
        1.0,
        `${variant.label} · ${starsSpent}星`,
      );
    }
  }

  private executeTransformFinisherSkillV36(finisher: SkillDefinition): void {
    const p = this.player;
    this.events.push({
      tick: this.tick,
      type: 'skill_cast',
      skillId: finisher.id,
      vfxType: finisher.timeline.hits[0]?.vfxType ?? 'nova_burst',
      text: finisher.name,
      x: p.x,
      y: p.y,
      z: p.z,
      facing: p.facing,
    });
    for (const h of finisher.timeline.hits) {
      const worldBox = transformSkillHitbox(p.x, p.y, p.z, p.facing, h.hitbox, 0, 1.0);
      this.resolvePlayerHitbox(finisher, h, worldBox, 1.0, finisher.name);
    }
  }

  private spawnSwordMasterMedleySlashV36(): void {
    const p = this.player;
    const elem = this.v35ClassSystems.getActiveAttackElement('sword_master', this.weaponRules) ?? 'ice';
    const hit: SkillHitEvent = {
      activeTicks: [0, 2],
      hitbox: { x: [-24, 240], y: [-84, 84], z: [0, 140] },
      damageMode: 'physical_percent',
      percentValue: 420,
      fixedValue: 0,
      basePoiseDamage: 12,
      hitstopMult: 0.4,
      hitstunTicks: 16,
      launch: { x: 40, y: 0, z: 20 },
      statusInflict: this.v35ClassSystems.getBonusStatusInflict('sword_master', this.weaponRules),
      vfxType: 'sm_elemental_blades',
    };
    const synthetic: SkillDefinition = {
      ...(this.classPack.skills[0]!),
      id: 'sm_magic_sword_medley_proc',
      name: '魔剑奥义',
      slotKey: 'G',
      isBasicTraining: false,
      timeline: { totalTicks: 8, superArmorTicks: null, invulnTicks: null, dashVelocityX: 0, hits: [hit] },
    };
    const worldBox = transformSkillHitbox(p.x, p.y, p.z, p.facing, hit.hitbox, 0, 1.0);
    this.events.push({
      tick: this.tick,
      type: 'passive_proc',
      skillId: 'sm_magic_sword_medley_proc',
      vfxType: 'sm_elemental_blades',
      text: `魔剑奥义 · ${elem}`,
      x: p.x,
      y: p.y,
      z: p.z,
      facing: p.facing,
    });
    this.resolvePlayerHitbox(synthetic, hit, worldBox, 1.0, `魔剑奥义 (${elem})`);
  }

  private spawnKunoichiResidualCloneV36(interruptedSkill: SkillDefinition): void {
    const p = this.player;
    const autoFullSeal =
      this.v36KunoichiSecondAwakening ||
      this.classPassives.hasKunoichiAutoFullSeal(
        p.classId,
        this.awakeningTier,
        this.weaponRules,
        this.awakeningPassivesEnabledV36,
      );
    const chargeTierIndex = autoFullSeal ? 2 : Math.round(this.skillPrimitives.getActiveChargeRatio() * 2);
    const areaScale = autoFullSeal
      ? Math.max(1.25, this.control.areaScale)
      : Math.max(1.0, this.control.areaScale);
    const totalPct = interruptedSkill.timeline.hits.reduce((sum, h) => sum + h.percentValue, 0);
    const totalFix = interruptedSkill.timeline.hits.reduce((sum, h) => sum + h.fixedValue, 0);
    const totalPoise = interruptedSkill.timeline.hits.reduce((sum, h) => sum + h.basePoiseDamage, 0);
    const pulses = 3;
    const durationTicks = 54;
    const pulsePeriodTicks = 18;
    const dmgMode = interruptedSkill.timeline.hits[0]?.damageMode ?? 'magical_percent';
    this.cancelGraph.registerResidualClone({
      sourceSkillId: interruptedSkill.id,
      remainingTicks: durationTicks,
      totalTicks: durationTicks,
      x: p.x,
      y: p.y,
      chargeTierIndex,
      areaScale,
      remainingBudgetPct: totalPct,
      remainingBudgetFixed: totalFix,
    });
    this.skillPrimitives.spawnShadowCloneFinish(
      this.buildSkillPrimitiveAdapter(),
      interruptedSkill.id,
      interruptedSkill.slotKey,
      {
        shape: 'circle',
        dedupeKey: 'kun_residual_clone',
        maxInstancesSameKind: 4,
        radiusPx: Math.round(165 * areaScale),
        durationTicks,
        pulsePeriodTicks,
        spawnOffsetX: 0,
        damageMode: dmgMode,
        perPulsePercent: totalPct > 0 ? Math.max(1, Math.round(totalPct / pulses)) : 0,
        perPulseFixed: totalFix > 0 ? Math.max(1, Math.round(totalFix / pulses)) : 0,
        perPulsePoise: Math.max(2, Math.round(totalPoise / pulses)),
        element: 'fire',
        clearOnRoomExit: true,
        vfxType: 'kun_fire_shadow_clone',
      },
      {
        areaScale,
        damageScaleOverride: autoFullSeal ? 1.2 : 1.0,
        originOverride: { x: p.x, y: p.y },
        maxPulsesBudget: pulses,
      },
    );
  }

  private executeRogueHitEndV35(res: V35RogueHitEndResult): void {
    const p = this.player;
    const hit: SkillHitEvent = {
      activeTicks: [0, 1],
      hitbox: { x: [-12, 185], y: [-68, 68], z: [0, 128] },
      damageMode: 'physical_percent',
      percentValue: Math.round(440 * res.damageMult),
      fixedValue: 0,
      basePoiseDamage: 14 + res.starsSpent * 3,
      hitstopMult: 1.0,
      hitstunTicks: 22,
      launch: { x: 110, y: 0, z: 165 },
      statusInflict: null,
      vfxType: res.vfxType ?? 'dagger_flash',
    };
    const syntheticSkill: SkillDefinition = {
      ...(this.classPack.skills[0]!),
      id: 'rogue_hit_end',
      name: `终结追击 · ${res.starsSpent}星`,
      slotKey: 'Z',
      isBasicTraining: false,
      timeline: { totalTicks: 10, superArmorTicks: null, invulnTicks: null, dashVelocityX: 0, hits: [hit] },
    };
    const worldBox = transformSkillHitbox(p.x, p.y, p.z, p.facing, hit.hitbox, 0, this.control.scaledReach);
    this.events.push({
      tick: this.tick,
      type: 'skill_cast',
      skillId: 'rogue_hit_end',
      vfxType: res.vfxType ?? 'dagger_flash',
      text: `终结追击 · ${res.starsSpent}星 ×${res.damageMult.toFixed(2)}`,
      x: p.x,
      y: p.y,
      z: p.z,
      facing: p.facing,
    });
    this.resolvePlayerHitbox(
      syntheticSkill,
      hit,
      worldBox,
      1.0,
      `终结追击 · ${res.starsSpent}星 ×${res.damageMult.toFixed(2)}`,
    );
  }

  private buildSkillPrimitiveAdapter(): SkillPrimitiveEngineAdapter {
    const p = this.player;
    const e = this.enemy;
    const getMovePct = () => this.getEffectiveMoveSpeedPct() / 100;
    const playerRef: PrimitiveActorRef = {
      get activeSkill() { return p.activeSkill; },
      get rawSkillTick() { return Math.round(p.skillTick*p.skillRawTotalTicks/Math.max(1,p.skillEffectiveTotalTicks)); },
      get x() { return p.x; },
      set x(v: number) { p.x = v; },
      get y() { return p.y; },
      set y(v: number) { p.y = v; },
      get z() { return p.z; },
      set z(v: number) { p.z = v; },
      get facing() { return p.facing; },
      set facing(v: Facing) { p.facing = v; },
      get state() { return p.state; },
      set state(v: ActionState) { p.state = v; },
      get hp() { return p.hp; },
      set hp(v: number) { p.hp = v; },
      get maxHp() { return p.maxHp; },
      set maxHp(v: number) { p.maxHp = v; },
      get invulnTicks() { return p.invulnTicks; },
      set invulnTicks(v: number) { p.invulnTicks = v; },
      get vx() { return p.vx; },
      set vx(v: number) { p.vx = v; },
      get vy() { return p.vy; },
      set vy(v: number) { p.vy = v; },
      get vz() { return p.vz; },
      set vz(v: number) { p.vz = v; },
      get buffs() { return p.buffs; },
      get immobilized() {
        return Boolean(p.statuses && hasActiveStatus(p.statuses, 'immobilize'));
      },
      get moveSpeedPxPerSec() {
        const slowMult = p.statuses && hasActiveStatus(p.statuses, 'slow') ? SLOW_SPEED_MULTIPLIER : 1.0;
        return BASE_WALK_SPEED_X * (1 + getMovePct()) * slowMult;
      },
    };

    const enemyRef: PrimitiveTargetRef = {
      uid: 0,
      get x() { return e.x; },
      set x(v: number) { e.x = v; },
      get y() { return e.y; },
      set y(v: number) { e.y = v; },
      get z() { return e.z; },
      set z(v: number) { e.z = v; },
      get hp() { return e.hp; },
      set hp(v: number) { e.hp = v; },
      get maxHp() { return e.maxHp; },
      get invulnTicks() { return e.invulnTicks; },
      set invulnTicks(v: number) { e.invulnTicks = v; },
      get state() { return e.state; },
      set state(v: ActionState) { e.state = v; },
      get facing() { return e.facing; },
      set facing(v: Facing) { e.facing = v; },
      get vx() { return e.vx; },
      set vx(v: number) { e.vx = v; },
      get vy() { return e.vy; },
      set vy(v: number) { e.vy = v; },
      get vz() { return e.vz; },
      set vz(v: number) { e.vz = v; },
      get hitstunTicks() { return e.hitstunTicks; },
      set hitstunTicks(v: number) { e.hitstunTicks = v; },
      get hurtboxHalfW() { return e.def.hurtboxHalfW; },
      get hurtboxHalfY() { return e.def.hurtboxHalfY; },
      get hurtboxHeight() { return e.def.hurtboxHeight; },
      get weight() { return e.def.weight; },
      get anchored() { return e.def.anchored; },
      get tier() { return e.def.tier; },
      get toughnessPhase() { return e.toughness.phase; },
      get isSuperArmored() { return e.def.tier !== 'normal' && e.toughness.phase === 'active'; },
      get lastHitstunByPlayerTick() { return e.lastHitstunByPlayerTick; },
      get isFrozen() { return hasActiveStatus(e.statuses, 'freeze'); },
      get grabAnchor() { return e.grabAnchor ?? null; },
      set grabAnchor(v: GrabAnchorSnapshot | null | undefined) { e.grabAnchor = v ?? null; },
    };

    return {
      tick: this.tick,
      weaponRules: this.weaponRules,
      walkXMax: WALKABLE_X_MAX,
      jobId: p.classId,
      weaponSubType: this.weapon.weaponSubType,
      player: playerRef,
      enemies: [enemyRef],
      getAreaScale: () =>
        this.control.scaledReach *
        this.v35ClassSystems.getKunoichiSealAreaMultiplier(p.classId, this.weaponRules),
      getResource: (key) => {
        if (key === 'asura_seals') return this.discipline.seals;
        if (key === 'avenger_gauge') return this.professionActions.state.avengerDemonGauge;
        return 0;
      },
      consumeResource: (key, count) => {
        if (key === 'asura_seals') {
          const taken = Math.min(this.discipline.seals, Math.max(0, count));
          this.discipline.seals -= taken;
          return taken;
        }
        return 0;
      },
      breakFreezeOnGrab: () => {
        const preHitFreezeRem =
          e.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
        const shatter = resolveFreezeShatterV34({
          preHitFrozen: preHitFreezeRem > 0,
          preHitFreezeRemainingTicks: preHitFreezeRem,
          preHitBurn: snapshotActiveBurnV34(e.statuses),
          statuses: e.statuses,
          appliedOutcomes: [],
          selectedElement: null,
          triggerHitDamage: 0,
          basePoiseDamage: 0,
          tick: this.tick,
          targetUid: 0,
          x: e.x,
          y: e.y,
          z: e.z + 60,
          sourceLabel: '抓取解冰',
          lastShatterTick: e.lastShatterTick,
          grabBreaksFreeze: true,
          countsAsPrimaryHit: false,
          isTargetAnchored: e.def.anchored,
          isTargetGroggy: e.toughness.phase === 'groggy',
        });
        return Boolean(shatter.grabBrokeFreeze);
      },
      resolvePrimitiveHit: (req: PrimitiveHitRequest) => {
        // A detonator consumes an older field. Its hit belongs to the
        // triggering action, even if the field's original cast is still cached.
        const cached=this.primitiveCastSkills.get(req.castId);
        const strict=this.weaponRules>=36 && this.skillPrimitives.updatedSkills;
        let sourceSkill =
          (!strict || cached?.id===req.sourceSkillId ? cached : undefined) ??
          this.classPack.skills.find((s) => s.id === req.sourceSkillId) ??
          (!strict || p.activeSkill?.id===req.sourceSkillId ? p.activeSkill : undefined);
        if (!sourceSkill && this.weaponRules >= 36 && req.paramSnapshot) {
          // EntityParamSnapshotV36 guarantees long-lived fields survive >32 casts and cross-room transitions!
          const baseTemplate = this.classPack.skills[0]!;
          sourceSkill = {
            ...baseTemplate,
            id: req.paramSnapshot.sourceSkillId,
            slotKey: req.paramSnapshot.sourceSlotKey,
            name: req.paramSnapshot.sourceSkillId,
            isBasicTraining: false,
            timeline: { ...baseTemplate.timeline, hits: [req.hit] },
          };
        }
        if (!sourceSkill) return { landed: false, mainDamage: 0 };
        const hpBefore = e.hp;
        const landed = this.resolvePlayerHitbox(
          sourceSkill,
          req.hit,
          req.worldBox,
          req.damageScaleOverride,
          req.label,
          {
            castId: req.castId,
            castTick: req.castTick,
            poiseMult: req.poiseMult,
            isGrabCannon: req.isGrabCannon,
            isProjectile: req.isProjectile,
            silverRound: req.silverRound,
            isFieldPulse: req.isFieldPulse,
            elementOverride: req.element ?? req.paramSnapshot?.elementSnapshot ?? null,
            elementSnapshot: req.elementSnapshot,
            overloadDamageMult: req.overloadDamageMult ?? req.paramSnapshot?.overloadDamageMult,
            overloadDefPenPct: req.overloadDefPenPct,
            paramSnapshot: req.paramSnapshot,
            isShadowReplay: req.isShadowReplay,
            contactOverride: req.contact,
          },
        );
        if (landed && req.isPrimaryDirect && p.activeSkill?.id === sourceSkill.id && this.castTick === req.castTick) {
          p.hasHitCurrentAction = true;
          p.lastHitEnemyTick = this.tick;
        }
        return { landed, mainDamage: Math.max(0, hpBefore - e.hp), targetDied: e.hp <= 0 };
      },
      emitEvent: (ev: PrimitiveCombatEvent) => {
        if (
          ev.type === 'charge_tier_up' ||
          ev.type === 'rekka_stage' ||
          ev.type === 'grab_confirm' ||
          ev.type === 'grab_cannon'
        ) {
          this.events.push({
            tick: ev.tick,
            type: ev.type,
            castId: ev.castId,
            skillId: ev.skillId,
            targetUid: ev.targetUid,
            x: ev.x,
            y: ev.y,
            z: ev.z,
            facing: ev.facing,
            vfxType: ev.vfxType,
            radiusPx: ev.radiusPx,
            text: ev.text,
          });
        } else if (this.weaponRules >= 36 && ev.type === 'shadow_replay_cast') {
          this.events.push({
            tick: ev.tick,
            type: 'skill_cast',
            castId: ev.castId,
            skillId: ev.skillId,
            x: ev.x,
            y: ev.y,
            z: ev.z,
            facing: ev.facing,
            vfxType: ev.vfxType,
            text: '六道残影',
            isShadowReplay: true,
          });
        }
      },
      onPrimarySkillContact: (castId, skillId) => {
        this.discipline.onCastContact(castId, skillId);
        if(this.weaponRules>=36 && this.skillPrimitives.revisedCasts && skillId==='crusader_s')grantCrossSpeed(p.buffs);
      },
      replayRecordedSkill: (skillId, x, y, facing, areaScale) => {
        const recSkill = this.classPack.skills.find((s) => s.id === skillId);
        if (!recSkill) return;
        const hit = recSkill.timeline.hits[0];
        if (!hit) return;
        const box = transformSkillHitbox(x, y, 0, facing, hit.hitbox, 0, areaScale);
        this.resolvePlayerHitbox(recSkill, hit, box, 0.45, '六道残影', {
          castId: 0,
          castTick: this.tick,
          poiseMult: 0.45,
          isGrabCannon: false,
          isProjectile: false,
          isFieldPulse: true,
          elementOverride: 'fire',
        });
      },
      onActiveHitbox: (box) => {
        p.activeHitboxes.push(box);
      },
      consumeWarpGrabLock: (checkBox, grabSkill, grabHit) => {
        if (this.weaponRules < 26 || !this.warpGrabLock || this.warpGrabLock.consumed) return null;
        const lock = this.warpGrabLock;
        if (
          lock.castTick === this.castTick &&
          lock.targetUid === 0 &&
          revalidateWarpGrabTarget(p, this.buildEnemyGrabInfo(), checkBox) &&
          this.technique.canConnect(e, grabSkill, grabSkill.timeline.hits[0] ?? grabHit)
        ) {
          lock.consumed = true;
          const snap = computeGrabSnapPosition(p);
          return { targetUid: 0, snapX: snap.x, snapY: snap.y };
        }
        this.warpGrabLock = null;
        return null;
      },
      onWarpGrabSnap: (_targetUid, snapX, snapY) => {
        this.events.push({ tick: this.tick, type: 'hit', text: '扯技吸附!', x: snapX, y: snapY, z: 40 });
      },
      getCastOverloadSnapshot: (skillId) => {
        if (this.weaponRules < 36 || p.classId !== 'spitfire' || !SPITFIRE_OVERLOAD_SKILLS.has(skillId)) {
          return null;
        }
        const hasBuff = p.buffs.some((b) => b.id === 'buff_spitfire' && b.remainingTicks > 0);
        const elem = hasBuff ? this.professionActions.state.spitfireLoadedElem : null;
        return {
          elementSnapshot: elem,
          overloadDamageMult: elem === 'neutral' ? 1 + SPITFIRE_NEUTRAL_OVERLOAD_BONUS : 1.0,
          overloadDefPenPct: elem === 'neutral' ? SPITFIRE_NEUTRAL_DEF_PEN_PCT : 0,
        };
      },
      nextCombatRandom: () => this.rng.combat.nextFloat(),
      viewport: { left: WALKABLE_X_MIN, right: WALKABLE_X_MAX },
      captureEntityParamSnapshot: (sk, meta) => {
        const matched = this.classPack.skills.find((s) => s.id === sk.id);
        return {
          sourceSkillId: sk.id,
          sourceSlotKey: sk.slotKey,
          damageMode: meta.damageMode,
          trainingRateSnapshot: matched ? powerRate(this.training, matched) : 1.0,
          areaScale: meta.areaScale,
          poiseScale: meta.poiseScale,
          elementSnapshot: meta.element,
          overloadDamageMult: 1.0,
          isShadowReplay: meta.isShadowReplay,
          damageScaleOverride: meta.damageScaleOverride,
        };
      },
      hasKunoichiSecondAwakening: () =>
        this.v36KunoichiSecondAwakening ||
        this.classPassives.hasKunoichiAutoFullSeal(
          this.player.classId,
          this.awakeningTier,
          this.weaponRules,
          this.awakeningPassivesEnabledV36,
        ) ||
        Boolean((this.training?.book?.skillSpLevels?.['kun_2a_passive'] ?? 0) > 0),
      lookupSkillById: (id) => this.classPack.skills.find((s) => s.id === id),
      onMechanicDroneFormSync: (form, extendedOnce) => {
        this.professionActions.state.mechanicDroneForm = form;
        this.professionActions.state.mechanicDroneExtendedOnce = extendedOnce;
      },
      onFieldDetonated: (ev) => {
        this.events.push({
          tick: this.tick,
          type: 'runner_burst',
          skillId: ev.skillId,
          x: ev.x,
          y: ev.y,
          z: 12,
          value: ev.damage,
        });
      },
      onSecondaryTriggerConsumed: (ev) => {
        if (!this.legacyV36Playback && (this.skillPrimitives.updatedSkills || ev.specId === 'lf_strengthen_throw_toggle' || ev.specId === 'iw_phantom_swap')) {
          this.events.push({ tick: this.tick, type: 'secondary_trigger_fired', skillId: ev.sourceSkillId,
            text: ev.text, x: ev.x, y: ev.y, vfxType: ev.vfxType, facing: ev.facing });
        }
        if (ev.sourceSkillId === 'wm_awakening2_myriad_swords' && ev.effect === 'fire_volley') {
          const myriad = this.classPack.skills.find((s) => s.id === 'wm_awakening2_myriad_swords');
          if (myriad) finishForm(myriad, p.buffs, this.weaponRules);
        }
      },
    };
  }

  private hasActiveV36Summons(): boolean {
    if (this.skillPrimitives.getFieldSnapshots().some((f) => f.kind === 'summon_ai')) return true;
    if (this.runners.some((r) => r.remainingTicks > 0)) return true;
    return false;
  }

  private grantV36VoyageDeathDefyBuff(name: string, durationTicks = 1800): boolean {
    const VOYAGE_DEATH_DEFY_ICD_TICKS = 2700;
    if (this.tick < this.v36VoyageDeathDefyCooldownUntilTick) return false;
    const p = this.player;
    const clampedDur = Math.min(durationTicks, 1800);
    const existing = p.buffs.find((b) => b.id === 'buff_voyage_death_defy');
    if (existing) {
      existing.name = name;
      existing.remainingTicks = Math.max(existing.remainingTicks, clampedDur);
    } else {
      p.buffs.push({
        id: 'buff_voyage_death_defy',
        name,
        remainingTicks: clampedDur,
        strBonus: 0,
        attackSpeedPct: 8,
        moveSpeedPct: 8,
        skillAttackPct: 8,
        physCritPct: 0,
        bleedingTargetBonusPct: 0,
      });
    }
    this.v36VoyageDeathDefyCooldownUntilTick = this.tick + VOYAGE_DEATH_DEFY_ICD_TICKS;
    return true;
  }

  private applyV36VoyageCastSupportEffects(skill: SkillDefinition): void {
    const p = this.player;
    switch (skill.id) {
      case 'voy_shell_saint_F':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.18), '复苏之光');
        this.grantV36VoyageDeathDefyBuff('复苏之光', 1800);
        break;
      case 'voy_shell_saint_Q':
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.2), 360, true);
        break;
      case 'voy_shell_saint_R':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.22), '返生颂歌');
        break;
      case 'voy_violet_thread_F': {
        const hadDoll = this.v35ClassSystems.consumeVioletDollV36(this.weaponRules);
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * (hadDoll ? 0.19 : 0.15)), '紧急召令');
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.18), 300, false);
        break;
      }
      case 'voy_violet_thread_H':
        p.invulnTicks = Math.max(p.invulnTicks, 36);
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.24), 240, true);
        break;
      case 'voy_violet_thread_R':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.2), '人偶剧场');
        this.grantV36VoyageDeathDefyBuff('人偶剧场庇护', 1800);
        break;
      case 'voy_tide_lyre_S':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.12), '可爱节拍');
        break;
      case 'voy_tide_lyre_D':
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.2), 360, true);
        break;
      case 'voy_tide_lyre_R':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.2), '唯我璀璨');
        this.grantV36VoyageDeathDefyBuff('神兽乐章庇护', 1800);
        break;
      case 'voy_moon_shield_D': {
        const wings = this.v35ClassSystems.consumeMoonSeraphWingsV36(this.weaponRules);
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * (0.12 + wings * 0.01)), '六翼圣使拍地');
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.25), 360, true);
        break;
      }
      case 'voy_moon_shield_F':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.1), '月盾庇佑');
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.22), 300, true);
        break;
      case 'voy_wing_commander_F':
      case 'voy_wing_commander_Q':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.08), '协战模件');
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.15), 240, false);
        break;
      case 'voy_rime_sail_G':
        this.grantV36VoyageDeathDefyBuff('不死之身', 1800);
        break;
      default:
        break;
    }
  }

  private applyV36VoyageChargeBonusEffects(charged: ReturnType<VoyageCharge['hit']>): void {
    if (!charged) return;
    const p = this.player;
    if (charged.tacticalEffect === 'chorus_heal_shield') {
      this.applyV36RoomCappedHeal(Math.round(p.maxHp * (charged.healPct ?? 0.08)), '协奏庇护');
      this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.12), charged.shieldTicks ?? 180, true);
    } else if (charged.tacticalEffect === 'mark_backstep_crit') {
      this.v36VoyageGuaranteedCritUntilTick = this.tick + (charged.guaranteedCritTicks ?? 180);
      p.x = clamp(this.enemy.x - this.enemy.facing * 52, WALKABLE_X_MIN + 20, WALKABLE_X_MAX - 20);
      p.facing = p.x <= this.enemy.x ? 1 : -1;
    }
    if (charged.releaseTeamAtkPct && charged.releaseTeamDurationTicks) {
      const ex = p.buffs.find((b) => b.id === 'buff_voyage_chorus_release');
      if (ex) {
        ex.remainingTicks = Math.max(ex.remainingTicks, charged.releaseTeamDurationTicks);
      } else {
        p.buffs.push({
          id: 'buff_voyage_chorus_release',
          name: '协奏解放',
          remainingTicks: charged.releaseTeamDurationTicks,
          strBonus: 0,
          attackSpeedPct: 0,
          moveSpeedPct: 0,
          skillAttackPct: charged.releaseTeamAtkPct,
          physCritPct: 0,
          bleedingTargetBonusPct: 0,
        });
      }
    }
    if (charged.releaseStatus && this.enemy.hp > 0) {
      this.buildProfessionCallbacksV27().applyStatusToEnemy?.(
        this.enemy as never,
        charged.releaseStatus,
        180,
        Math.max(120, Math.round(p.maxHp * 0.01)),
        charged.label,
      );
    }
  }

  /** V36 (ADR-5): Dojo parity room-capped player heal helper (full HP counts as 0, capped at 200% MaxHP). */
  public applyV36RoomCappedHeal(rawHealHp: number, label?: string): number {
    const p = this.player;
    if (this.weaponRules < 36 || rawHealHp <= 0 || p.hp <= 0) return 0;
    const missingHp = Math.max(0, p.maxHp - p.hp);
    if (missingHp <= 0) return 0;
    const capHp = Math.round(p.maxHp * 2.0);
    const remainingBudget = Math.max(0, capHp - this.roomHealUsedHp);
    const actualHeal = Math.min(missingHp, Math.round(rawHealHp), remainingBudget);
    if (actualHeal <= 0) return 0;
    p.hp = Math.min(p.maxHp, p.hp + actualHeal);
    this.roomHealUsedHp += actualHeal;
    if (label) {
      this.floatingNumbers.push({
        id: this.nextFloatingId++,
        x: p.x,
        y: p.y,
        z: 108,
        value: actualHeal,
        kind: 'heal',
        label,
        createdTick: this.tick,
      });
    }
    return actualHeal;
  }

  /** V36 (ADR-5): Dojo parity room-capped player shield helper (capped at 120% MaxHP). */
  public grantV36RoomCappedShield(rawShieldHp: number, durationTicks: number, grantsSuperArmor = false): number {
    if (this.weaponRules < 36 || rawShieldHp <= 0 || durationTicks <= 0) return 0;
    const capHp = Math.round(this.player.maxHp * 1.2);
    const remainingBudget = Math.max(0, capHp - this.roomShieldAbsorbedHp);
    const granted = Math.min(Math.round(rawShieldHp), remainingBudget);
    if (granted <= 0) return 0;
    this.playerShieldHp = Math.max(this.playerShieldHp, granted);
    this.playerShieldTicks = Math.max(this.playerShieldTicks, durationTicks);
    if (grantsSuperArmor) this.playerShieldGrantsSuperArmor = true;
    return granted;
  }

  private asProfessionEnemyTarget(): ProfessionTarget {
    const e = this.enemy;
    return {
      uid: 1,
      x: e.x,
      y: e.y,
      z: e.z,
      hp: e.hp,
      maxHp: e.maxHp,
      invulnTicks: e.invulnTicks,
      state: e.state,
      statuses: e.statuses,
      def: e.def,
      toughness: e.toughness,
    };
  }

  private buildProfessionCallbacksV27(): ProfessionEngineCallbacks {
    const target = this.asProfessionEnemyTarget();
    const dealDerivedDamage = (strike: ProfessionPendingStrike, _tgt: ProfessionTarget): boolean => {
      if (this.enemy.hp <= 0 || this.enemy.invulnTicks > 0 || this.enemy.state === 'quick_rebound') return false;
      this.applyDirectDamageToEnemy(
        strike.damage,
        strike.countsAsDirectHit ? 'yellow' : 'white',
        strike.label,
      );
      if (strike.poiseDamage > 0) {
        const tOut = applyToughnessDamage(this.enemy.toughness, {
          basePoiseDamage: strike.poiseDamage,
          weaponPoiseFactor: this.weapon.poiseFactor,
          isGrabCannon: false,
          isCounter: false,
        });
        if (tOut.triggeredBreak) {
          this.enemy.state = 'groggy';
          this.enemy.aiState = 'idle';
          this.dpsMetrics.groggyBreaks += 1;
          this.events.push({ tick: this.tick, type: 'groggy_break', x: this.enemy.x, y: this.enemy.y, z: 60 });
        }
      }
      if (!this.enemy.def.anchored && this.enemy.state !== 'groggy' && strike.launchZ && strike.launchZ > 0) {
        this.enemy.state = 'airborne';
        this.enemy.vz = Math.max(this.enemy.vz, strike.launchZ / this.enemy.def.weight);
        this.enemy.vx = strike.facing * (strike.launchX ?? 40);
      }
      this.events.push({
        tick: this.tick,
        type: 'hit',
        skillId: strike.sourceSkillId,
        value: strike.damage,
        x: this.enemy.x,
        y: this.enemy.y,
        z: this.enemy.z + 42,
        secondary: !strike.countsAsDirectHit,
        contact: strike.countsAsDirectHit ? { x: this.enemy.x, y: this.enemy.y, z: this.enemy.z + 42 } : undefined,
        text: strike.label,
      });
      if (this.enemy.hp > 0) {
        if (this.weaponRules >= 34) {
          const preHitFrozen = hasActiveStatus(this.enemy.statuses, 'freeze');
          if (strike.statusInflict || (strike.countsAsDirectHit && preHitFrozen)) {
            if (!this.enemy.statusBuildup) this.enemy.statusBuildup = createBossStatusBuildupStateV34();
            if (!this.enemy.ccDiminish) this.enemy.ccDiminish = {};
            const preHitFreezeRem =
              this.enemy.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
            const preHitBurn = snapshotActiveBurnV34(this.enemy.statuses);
            const appliedOutcomes: AppliedStatusOutcomeV34[] = [];
            let statusToughnessChip = 0;
            if (strike.statusInflict) {
              const wouldBreakWithHardCc =
                this.enemy.def.anchored &&
                this.enemy.toughness.phase === 'active' &&
                willToughnessBreakWithChip(this.enemy.toughness, {
                  basePoiseDamage: 0,
                  weaponPoiseFactor: 1,
                  isGrabCannon: false,
                  isCounter: false,
                  weaknessStatusBonus: BOSS_UNCONTROLLABLE_SHRED,
                });
              const dRes = applyEnemyStatusV34(
                this.enemy.statuses,
                {
                  type: strike.statusInflict.type,
                  baseChance: 1.0,
                  statusLevel: 85,
                  targetLevel: this.enemy.def.level,
                  targetStatusResist: resolveEnemyStatusResistV34(
                    this.enemy.def,
                    strike.statusInflict.type,
                    resolveBrawlerStatusModifierV36(this.technique.statusModifier(this.enemy), this.player, this.enemy, this.weaponRules),
                    this.enemy.statuses,
                    this.weaponRules
                  ),
                  targetRace: this.enemy.race,
                  targetAnchored: this.enemy.def.anchored,
                  targetToughnessPhase: this.enemy.toughness.phase,
                  targetInvuln: this.enemy.invulnTicks > 0,
                  basePower: strike.statusInflict.basePower,
                  durationTicks: strike.statusInflict.durationTicks,
                  indepAtk: 900,
                  mainStat: 1200,
                  sourceLabel: strike.label,
                  currentTick: this.tick,
                  targetFacing: this.enemy.facing,
                  targetActionState: this.enemy.state,
                  ccDiminish: this.enemy.ccDiminish,
                  bossBuildup: this.enemy.statusBuildup,
                  wouldBreakToughness: wouldBreakWithHardCc,
                  maxPoisonInstances: MAX_POISON_INSTANCES_V34,
                },
                this.rng.combat,
              );
              statusToughnessChip += dRes.toughnessChipFromControl;
              appliedOutcomes.push({
                type: strike.statusInflict.type,
                applied: dRes.applied,
                convertedToToughnessChip: dRes.convertedToToughnessChip,
                tickDamage: dRes.appliedTickDamage,
                durationTicks: dRes.appliedDurationTicks,
              });
            }
            const shatter = resolveFreezeShatterV34({
              preHitFrozen,
              preHitFreezeRemainingTicks: preHitFreezeRem,
              preHitBurn,
              statuses: this.enemy.statuses,
              appliedOutcomes,
              selectedElement: strike.element ?? null,
              triggerHitDamage: strike.damage,
              basePoiseDamage: strike.poiseDamage,
              tick: this.tick,
              targetUid: 0,
              x: this.enemy.x,
              y: this.enemy.y,
              z: this.enemy.z + 60,
              sourceLabel: strike.label,
              skillId: strike.sourceSkillId,
              lastShatterTick: this.enemy.lastShatterTick,
              countsAsPrimaryHit: strike.countsAsDirectHit,
              isTargetAnchored: this.enemy.def.anchored,
              isTargetGroggy: this.enemy.toughness.phase === 'groggy',
            });
            if (shatter.triggered) {
              this.enemy.lastShatterTick = this.tick;
              statusToughnessChip += shatter.toughnessBonus;
              if (shatter.shatterDamage > 0) {
                this.applyDirectDamageToEnemy(shatter.shatterDamage, 'status', shatter.displayName);
              }
              if (shatter.event) this.events.push(shatter.event);
              if (shatter.splashRadiusPx > 0) {
                collectShatterSplashVictims(
                  { uid: 0, x: this.enemy.x, y: this.enemy.y },
                  [{ uid: 0, x: this.enemy.x, y: this.enemy.y, hp: this.enemy.hp, invulnTicks: this.enemy.invulnTicks }],
                  shatter.splashRadiusPx,
                );
              }
              if (shatter.extraHitstunTicks > 0 && !this.enemy.def.anchored && this.enemy.state !== 'groggy') {
                this.enemy.state = 'hitstun';
                this.enemy.hitstunTicks = Math.max(this.enemy.hitstunTicks, shatter.extraHitstunTicks);
              }
            }
            if (statusToughnessChip > 0) {
              const tExtra = applyToughnessDamage(this.enemy.toughness, {
                basePoiseDamage: 0,
                weaponPoiseFactor: 1,
                isGrabCannon: false,
                isCounter: false,
                weaknessStatusBonus: statusToughnessChip,
              });
              if (tExtra.triggeredBreak) {
                this.enemy.state = 'groggy';
                this.enemy.aiState = 'idle';
                this.dpsMetrics.groggyBreaks += 1;
                this.events.push({ tick: this.tick, type: 'groggy_break', x: this.enemy.x, y: this.enemy.y, z: 60 });
              }
            }
            if (this.enemy.hp <= 0) {
              this.enemy.statuses = [];
            }
          }
        } else if (strike.statusInflict) {
          applyEnemyStatusV26(
            this.enemy.statuses,
            {
              type: strike.statusInflict.type,
              baseChance: 1.0,
              statusLevel: 85,
              targetLevel: this.enemy.def.level,
              targetStatusResist: this.enemy.def.statusResist,
              targetRace: this.enemy.race,
              targetAnchored: this.enemy.def.anchored,
              targetIsGroggy: this.enemy.toughness.phase === 'groggy',
              basePower: strike.statusInflict.basePower,
              durationTicks: strike.statusInflict.durationTicks,
              indepAtk: 900,
              mainStat: 1200,
              sourceLabel: strike.label,
              currentTick: this.tick,
            },
            this.rng.combat,
          );
        }
      }
      return true;
    };

    return {
      weaponRules: this.weaponRules,
      tick: this.tick,
      jobId: this.player.classId,
      behaviorJobId:
        this.weaponRules >= 36 ? resolveBehaviorJobIdV36(this.player.classId, this.weaponRules) : this.player.classId,
      isArenaMatch: false,
      weaponSubType: this.weapon.weaponSubType,
      castAreaScale:this.control.areaScale,
      chronicle:this.activeChronicle,
      presetChoice: this.presetChoice,
      activeTransformsForSkill: (skillId: string): BuildTransformId[] => {
        const sk = this.classPack.skills.find((s) => s.id === skillId);
        if (!sk) return [];
        const active = this.trainingTransforms(sk)?.active ?? [];
        if (this.weaponRules >= 36) {
          // WS-4 §5.4: Any transform already applied declaratively by SkillModifierPipeline is NOT re-run in legacy V27!
          return active
            .filter((a) => !this.v36ActiveCastAppliedPatchIds.has(a.itemId))
            .map((a) => a.id);
        }
        return active.map((a) => a.id);
      },
      isPipelinePatchApplied: (itemId: string): boolean =>
        this.weaponRules >= 36 && this.v36ActiveCastAppliedPatchIds.has(itemId),
      player: this.player,
      enemies: [target],
      skills: this.classPack.skills,
      events: this.events,
      note: () => {},
      pushFloat: (x, y, z, value, kind, label) => {
        this.floatingNumbers.push({
          id: this.nextFloatingId++,
          x,
          y,
          z,
          value,
          kind,
          label,
          createdTick: this.tick,
        });
      },
      tryStartSkill: (sk, isCmd) => this.tryStartSkill(sk, isCmd),
      clearCommandHistory: () => this.inputParser.clearDirectionBuffer(),
      applyRoomCappedHealV36: (rawHealHp, label) => this.applyV36RoomCappedHeal(rawHealHp, label),
      dealDerivedDamage,
      applyStatusToEnemy: (_tgt, type, durationTicks, basePower, label) => {
        if (this.enemy.hp <= 0) return;
        if (this.weaponRules >= 34) {
          if (!this.enemy.statusBuildup) this.enemy.statusBuildup = createBossStatusBuildupStateV34();
          if (!this.enemy.ccDiminish) this.enemy.ccDiminish = {};
          const preHitFrozen = hasActiveStatus(this.enemy.statuses, 'freeze');
          const preHitFreezeRem =
            this.enemy.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
          const preHitBurn = snapshotActiveBurnV34(this.enemy.statuses);
          const wouldBreakWithHardCc =
            this.enemy.def.anchored &&
            this.enemy.toughness.phase === 'active' &&
            willToughnessBreakWithChip(this.enemy.toughness, {
              basePoiseDamage: 0,
              weaponPoiseFactor: 1,
              isGrabCannon: false,
              isCounter: false,
              weaknessStatusBonus: BOSS_UNCONTROLLABLE_SHRED,
            });
          const res = applyEnemyStatusV34(
            this.enemy.statuses,
            {
              type,
              baseChance: 1.0,
              statusLevel: 85,
              targetLevel: this.enemy.def.level,
              targetStatusResist: resolveEnemyStatusResistV34(
                this.enemy.def,
                type,
                resolveBrawlerStatusModifierV36(this.technique.statusModifier(this.enemy), this.player, this.enemy, this.weaponRules),
                this.enemy.statuses,
                this.weaponRules
              ),
              targetRace: this.enemy.race,
              targetAnchored: this.enemy.def.anchored,
              targetToughnessPhase: this.enemy.toughness.phase,
              targetInvuln: this.enemy.invulnTicks > 0,
              basePower,
              durationTicks,
              indepAtk: 900,
              mainStat: 1200,
              sourceLabel: label,
              currentTick: this.tick,
              targetFacing: this.enemy.facing,
              targetActionState: this.enemy.state,
              ccDiminish: this.enemy.ccDiminish,
              bossBuildup: this.enemy.statusBuildup,
              wouldBreakToughness: wouldBreakWithHardCc,
              maxPoisonInstances: MAX_POISON_INSTANCES_V34,
            },
            this.rng.combat,
          );
          const shatter = resolveFreezeShatterV34({
            preHitFrozen,
            preHitFreezeRemainingTicks: preHitFreezeRem,
            preHitBurn,
            statuses: this.enemy.statuses,
            appliedOutcomes: [
              {
                type,
                applied: res.applied,
                convertedToToughnessChip: res.convertedToToughnessChip,
                tickDamage: res.appliedTickDamage,
                durationTicks: res.appliedDurationTicks,
              },
            ],
            selectedElement: null,
            triggerHitDamage: 0,
            basePoiseDamage: 0,
            tick: this.tick,
            targetUid: 0,
            x: this.enemy.x,
            y: this.enemy.y,
            z: this.enemy.z + 60,
            sourceLabel: label,
            lastShatterTick: this.enemy.lastShatterTick,
            countsAsPrimaryHit: false,
            isTargetAnchored: this.enemy.def.anchored,
            isTargetGroggy: this.enemy.toughness.phase === 'groggy',
          });
          let extraToughness = res.toughnessChipFromControl;
          if (shatter.triggered) {
            this.enemy.lastShatterTick = this.tick;
            extraToughness += shatter.toughnessBonus;
            if (shatter.shatterDamage > 0) {
              this.applyDirectDamageToEnemy(shatter.shatterDamage, 'status', shatter.displayName);
            }
            if (shatter.event) this.events.push(shatter.event);
            if (shatter.splashRadiusPx > 0) {
              collectShatterSplashVictims(
                { uid: 0, x: this.enemy.x, y: this.enemy.y },
                [{ uid: 0, x: this.enemy.x, y: this.enemy.y, hp: this.enemy.hp, invulnTicks: this.enemy.invulnTicks }],
                shatter.splashRadiusPx,
              );
            }
          }
          if (extraToughness > 0) {
            const tExtra = applyToughnessDamage(this.enemy.toughness, {
              basePoiseDamage: 0,
              weaponPoiseFactor: 1,
              isGrabCannon: false,
              isCounter: false,
              weaknessStatusBonus: extraToughness,
            });
            if (tExtra.triggeredBreak) {
              this.enemy.state = 'groggy';
              this.enemy.aiState = 'idle';
              this.dpsMetrics.groggyBreaks += 1;
              this.events.push({ tick: this.tick, type: 'groggy_break', x: this.enemy.x, y: this.enemy.y, z: 60 });
            }
          }
          if (this.enemy.hp <= 0) {
            this.enemy.statuses = [];
          }
          return;
        }
        applyEnemyStatusV26(
          this.enemy.statuses,
          {
            type,
            baseChance: 1.0,
            statusLevel: 85,
            targetLevel: this.enemy.def.level,
            targetStatusResist: this.enemy.def.statusResist,
            targetRace: this.enemy.race,
            targetAnchored: this.enemy.def.anchored,
            targetIsGroggy: this.enemy.toughness.phase === 'groggy',
            basePower,
            durationTicks,
            indepAtk: 900,
            mainStat: 1200,
            sourceLabel: label,
            currentTick: this.tick,
          },
          this.rng.combat,
        );
      },
      getElementalLights: () => [...this.technique.lights],
      consumeElementalLights: () => {
        const n = this.technique.lights.length;
        this.technique.lights = [];
        return n;
      },
      getAsuraSeals: () => this.discipline.seals,
      consumeAsuraSeals: (keepMax: number) => {
        const spent = Math.max(0, this.discipline.seals - keepMax);
        this.discipline.seals = Math.min(this.discipline.seals, keepMax);
        return spent;
      },
      boostNenBarrier: (extraRatio: number) => {
        if (!this.technique.barrier) return false;
        const add = Math.round(this.player.maxHp * extraRatio);
        this.technique.barrier.capacity += add;
        this.technique.barrier.durability += add;
        return true;
      },
      morphMechanicDrone: () => {
        if (this.weaponRules >= 36) {
          const res = this.skillPrimitives.morphMechanicDroneFieldV36(this.buildSkillPrimitiveAdapter());
          if (!res) return { morphed: false, formLabel: '' };
          const drone = this.runners.find((b) => b.kind === 'g_series_drone');
          return { morphed: true, formLabel: DRONE_FORMS[res.form].name, deviceId: drone?.id, form: res.form };
        }
        const drone = this.runners.find((b) => b.kind === 'g_series_drone' && b.remainingTicks > 0);
        if (!drone) return { morphed: false, formLabel: '' };
        const forms: readonly ['浮游炮台', '环雷炮台', '猎击炮台'] = ['浮游炮台', '环雷炮台', '猎击炮台'];
        const curForm = drone.droneForm ?? 1;
        const nextForm = ((curForm % 3) + 1) as 1 | 2 | 3;
        drone.droneForm = nextForm;
        drone.label = forms[nextForm - 1]!;
        drone.fireCooldownTicks = Math.min(drone.fireCooldownTicks, nextForm === 3 ? 12 : nextForm === 2 ? 20 : 18);
        this.professionActions.state.mechanicDroneForm = nextForm;
        if (!this.professionActions.state.mechanicDroneExtendedOnce) {
          this.professionActions.state.mechanicDroneExtendedOnce = true;
          if (drone.projectedFromUnifiedField) {
            this.skillPrimitives.extendMechanicDroneField(90, 600);
          } else {
            drone.remainingTicks = Math.min(600, drone.remainingTicks + 90);
          }
        }
        return { morphed: true, formLabel: drone.label, deviceId: drone.id, form: nextForm };
      },
      deployMechanicAssistant: (slot: 'A' | 'S') => {
        const skillId = slot === 'A' ? 'mechanic_a' : 'mechanic_s';
        const sk = this.classPack.skills.find((s) => s.id === skillId);
        if (!sk) return false;
        if (this.weaponRules >= 36) {
          if ((this.player.cooldowns[sk.id] ?? 0) > 0) return false;
          const plan = this.previewCompiledCastPlan(sk);
          if (this.player.mp < plan.effectiveMpCost || this.player.colorlessCubes < plan.effectiveCubeCost) {
            return false;
          }
          if (!plan.formSpec?.field) return false;
          this.player.mp -= plan.effectiveMpCost;
          this.player.colorlessCubes -= plan.effectiveCubeCost;
          this.player.cooldowns[sk.id] = plan.effectiveCooldownTicks;
          this.skillPrimitives.spawnUnifiedField(
            this.buildSkillPrimitiveAdapter(),
            plan.skill.id,
            plan.skill.slotKey,
            plan.formSpec.field,
            plan.areaScaleMult,
          );
          this.events.push({ type: 'runner_deployed', tick: this.tick, skillId: sk.id, x: this.player.x, y: this.player.y, z: 0 });
          return true;
        }
        if ((this.player.cooldowns[sk.id] ?? 0) > 0) return false;
        if (this.player.mp < sk.mpCostBase) return false;
        this.player.mp -= sk.mpCostBase;
        this.player.cooldowns[sk.id] = secondaryCooldown(sk,this.activeChronicle);
        this.placeFieldDevice(sk,true);
        return true;
      },
      summonRingPair: (skillIds: [string, string]) => {
        const avail = this.classPack.skills;
        const gSkill = avail.find((s) => s.id === 'summoner_g');
        const s1 = avail.find((s) => s.id === skillIds[0]);
        const s2 = avail.find((s) => s.id === skillIds[1]);
        if (!gSkill || !s1 || !s2) return false;
        if (this.weaponRules >= 36) {
          // WS-0 #3 Atomic pre-check: ZERO partial MP/cube/CD deduction or half-summon if ANY requirement fails!
          if ((this.player.cooldowns[s1.id] ?? 0) > 0 || (this.player.cooldowns[s2.id] ?? 0) > 0) return false;
          const needChargeG = (this.player.cooldowns[gSkill.id] ?? 0) <= 0;
          const planG = needChargeG ? this.previewCompiledCastPlan(gSkill) : null;
          const plan1 = this.previewCompiledCastPlan(s1);
          const plan2 = this.previewCompiledCastPlan(s2);
          if (!plan1.formSpec?.field || !plan2.formSpec?.field) return false;
          const totalMp = plan1.effectiveMpCost + plan2.effectiveMpCost + (planG ? planG.effectiveMpCost : 0);
          const totalCubes = plan1.effectiveCubeCost + plan2.effectiveCubeCost + (planG ? planG.effectiveCubeCost : 0);
          if (this.player.mp < totalMp || this.player.colorlessCubes < totalCubes) return false;
          this.player.mp -= totalMp;
          this.player.colorlessCubes -= totalCubes;
          if (planG) {
            this.player.cooldowns[gSkill.id] = planG.effectiveCooldownTicks;
          }
          this.player.cooldowns[s1.id] = plan1.effectiveCooldownTicks;
          this.player.cooldowns[s2.id] = plan2.effectiveCooldownTicks;
          const primAdapter = this.buildSkillPrimitiveAdapter();
          this.skillPrimitives.spawnUnifiedField(primAdapter, plan1.skill.id, plan1.skill.slotKey, plan1.formSpec.field, plan1.areaScaleMult);
          this.skillPrimitives.spawnUnifiedField(primAdapter, plan2.skill.id, plan2.skill.slotKey, plan2.formSpec.field, plan2.areaScaleMult);
          return true;
        }
        if ((this.player.cooldowns[s1.id] ?? 0) > 0 || (this.player.cooldowns[s2.id] ?? 0) > 0) return false;
        const needChargeG = (this.player.cooldowns[gSkill.id] ?? 0) <= 0;
        const totalMp = s1.mpCostBase + s2.mpCostBase + (needChargeG ? gSkill.mpCostBase : 0);
        if (this.player.mp < totalMp) return false;
        this.player.mp -= totalMp;
        if (needChargeG) {
          this.player.cooldowns[gSkill.id] = secondaryCooldown(gSkill,this.activeChronicle);
        }
        this.player.cooldowns[s1.id] = secondaryCooldown(s1,this.activeChronicle);
        this.player.cooldowns[s2.id] = secondaryCooldown(s2,this.activeChronicle);
        this.placeFieldDevice(s1,true);
        this.placeFieldDevice(s2,true);
        return true;
      },
      hasSummonedFamiliars: () =>
        (this.weaponRules >= 36 ? this.skillPrimitives.projectUnifiedFieldDevices() : this.runners).filter(
          (b) => b.kind === 'familiar' && b.remainingTicks > 0,
        ).length,
      rollChance: (prob: number) => this.rng.combat.chance(prob),
      emptyQuickSlots: this.weaponRules >= 36 ? new Set<string>() : this.emptyQuickSlots,
      estimateSkillDamage: (sk: SkillDefinition) => {
        const hit = sk.timeline.hits[0];
        if (!hit) return 1;
        const est = calculateDamage(
          {
            damageMode: hit.damageMode,
            attackerLevel: 85,
            str: this.classPack.baseStats.str + this.weapon.baseStats.str,
            int: this.classPack.baseStats.int + this.weapon.baseStats.int,
            basePhysAtk: this.weapon.baseStats.physAtk,
            baseMagAtk: this.weapon.baseStats.magAtk,
            indepAtk: this.weapon.baseStats.indepAtk,
            weaponMasteryPct: this.classPack.baseStats.weaponMasteryBonusPct,
            skillPercent: hit.percentValue,
            skillFixedValue: hit.fixedValue,
            skillAttackMultipliers: this.activeChronicle ? [chroniclePower(this.activeChronicle,sk)] : [],
            attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0 },
            appliedElements: [],
            targetElemResists: this.enemy.def.elemResist,
            targetRace: this.enemy.race,
            applyRaceElemModifier: false,
            targetDefense: this.enemy.def.defense,
            primaryYellowsPct: [],
            extraYellowsPct: [],
            critRatePct: 0,
            primaryCritDmgsPct: [0],
            extraCritDmgsPct: [],
            isCounter: false,
            isBackAttack: false,
            isGroggy: false,
            finalDamageAdditivePct: 0,
            whiteDamageEntries: [],
            isTargetCursed: hasActiveStatus(this.enemy.statuses, 'curse'),
            weaponRules: this.weaponRules,
          },
          new SeededPRNG(1),
        );
        return Math.max(1, est.mainDamage);
      },
      getAbsorbedExtraHitRatio: (id) => {
        const skill=this.classPack.skills.find(s=>s.id===id);
        return skill?this.trainingStone(skill)?.extraHitRatio??0:0;
      },
      spawnUnifiedCircle: (kind, sourceSkillId, slotKey) => {
        this.skillPrimitives.spawnUnifiedField(
          this.buildSkillPrimitiveAdapter(),
          sourceSkillId,
          slotKey,
          SOUL_BENDER_CIRCLE_SPECS[kind],
          this.control.areaScale,
        );
        return true;
      },
      ...(this.weaponRules >= 36
        ? {
            resolvedProfessionInput: this.skillPrimitives.updatedSkills,
            revisedCasts: this.skillPrimitives.revisedCasts,
            activeCastInputSource: this.v36ActiveCastInputSource,
            findPhysicalSlotsForSkillId: (skillId: string): HotbarSlotKey[] => {
              const slots = this.getActiveHotbarSlotsV36().slotSkills;
              const matches: HotbarSlotKey[] = [];
              for (const k of FIXED_SHORTCUT_SCAN_ORDER) {
                if (slots[k]?.id === skillId) matches.push(k);
              }
              return matches;
            },
            activeIntent: this.v36CurrentStepIntent,
            consumedPhysicalKeys: this.v36CurrentStepConsumedKeys,
          }
        : {}),
    };
  }

  /** F12: Active v27 profession HUD prompt (read-only snapshot for Dojo HUD). */
  public getProfessionPrompt() {
    if (this.weaponRules < 27) return null;
    return this.professionActions.getPrompt(this.tick, this.player.classId,
      this.weaponRules>=36?()=>this.getActiveHotbarSlotsV36():undefined);
  }
}

/**
 * Simulates a variable display refresh loop (30Hz / 60Hz / 120Hz / 144Hz) accumulating dt
 * into fixed 1/60s CombatSimulation ticks, proving Gate 1 bit-exact determinism.
 */
export function runFixedStepReplayAtRefreshRate(
  data: SimulationConfigData,
  seed: number,
  scriptedTicks: Array<{ tick: number; input: RawInputState }>,
  totalSimTicks: number,
  displayRefreshHz: 30 | 60 | 120 | 144,
  v36CombatRevision?: import('./v36Combat').CombatRevisionV36,
): { finalHash: string; totalDamage: number; enemyHp: number; combatRngState: number } {
  const sim = new CombatSimulation(data, seed, CURRENT_WEAPON_RULES, false, v36CombatRevision);
  const scriptMap = new Map<number, RawInputState>();
  for (const item of scriptedTicks) {
    scriptMap.set(item.tick, item.input);
  }

  const frameDt = 1 / displayRefreshHz;
  let accumulator = 0;
  const empty = createEmptyRawInput();

  while (sim.tick < totalSimTicks) {
    accumulator += frameDt;
    while (accumulator >= FIXED_DT - 1e-9 && sim.tick < totalSimTicks) {
      const nextTick = sim.tick + 1;
      sim.step(scriptMap.get(nextTick) ?? empty);
      accumulator -= FIXED_DT;
    }
  }

  return {
    finalHash: sim.computeStateHash(),
    totalDamage: sim.dpsMetrics.totalDamage,
    enemyHp: sim.enemy.hp,
    combatRngState: sim.rng.combat.getState(),
  };
}
