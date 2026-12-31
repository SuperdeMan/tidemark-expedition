import { labels, skillName, gearName, monsterName, caption } from './displayNames';
import { ignitesPoisonFog, statusSourceWord } from './legacyNamingRules';
import { ABYSS_ESCORTS, ABYSS_GUARDIAN, PHASE_ADDS, hasAbyssEscort } from './abyss';
import {specialSets} from './specialSets';
import {conditionalBonus} from './epicSets';
import {hitstopBase,poiseFactor} from './weaponHandling';
import {gearOffense} from './gearOffense';
import {wishDamagePct} from './wishWeapons';
import {
  ActionInputBuffer,
  HitstopInput,
  canForceBackstepCancelV34,
  cancelOpen,
  cancelWindow,
} from './combatTiming';
import {campaignLayout} from './sideRoutes';
import {captainOrder} from './campaignCaptains';
import {FieldOrder,MirrorChallenge} from './fieldOrders';
import { campaignPressure, roomPressure, patrolLabel, roomTitle } from './campaignRoutes';
import { challengeRoster, challengePressure } from './challengePressure';
import {chroniclePower, chronicleRecovery, chronicleStrength, matchingTalisman, secondaryCooldown} from './skillEquipment';
import { patrolEnvironment } from './encounters/registry';
import {isNewTrailPiece} from './expeditionGear';
import {formById} from './skillForms';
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
  QUICK_REBOUND_CD_ARENA_V34,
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
import { dollEffect, workshopLevel } from './workshop';
import { isReflectedProjectile, opponentRoles, planEncounter, duelPlanFor,planRole,type DuelPlan,type DuelStyle } from './encounterPatterns';
import { CombatChoices, regularAction } from './combatChoices';
import { trailRewards, type TrailReward } from './sideRoutes';
import { VoyageCharge,isVoyage,magicSchoolForRules,resolveVoyagePackForRules,voyageIntellect } from './voyages';
import {CastControl} from './skillRhythm';
import {Discipline} from './discipline';
import {ClassEffects,classTechnique,guardFrame,resolveBrawlerStatusModifierV36,ruptureStep} from './classTechniques';
import {
  SPITFIRE_NEUTRAL_DEF_PEN_PCT,
  SPITFIRE_NEUTRAL_OVERLOAD_BONUS,
  SPITFIRE_OVERLOAD_SKILLS,
} from './professionActions/gunner';
import {pickFieldGear} from './relicRoutes';
import {finishForm} from './awakeningFlow';
import {
  CancelGraphRuntime,
  MONK_DUCK_SWAY_DERIVATIVE_IDS,
  V36_CANCEL_GRAPHS,
  VANGUARD_IMPACT_SMASH_SKILL_ID,
  createVanguardImpactSmashSkillV36,
  getRogueHitEndVariantV36,
  rewriteElvenChainRushSkillV36,
  type CancelGraphCrossRoomSnapshot,
} from './cancelGraph';
import {
  ClassPassivesRuntime,
  type ClassPassivesCrossRoomSnapshot,
} from './classPassives';
import {
  TransformBarRuntime,
  type ActiveTransformVisualSnapshot,
  type HotbarSlotProjectionV36,
  type TransformBarCrossRoomSnapshot,
} from './transformBar';
import {
  buildUniversalActiveSkillsForBucketV36,
  computeUniversalLeapParamsV36,
  computeUniversalRuntimeBonusesV36,
} from './universalSkills';
import {resolveBehaviorJobIdV36} from './voyageDerivatives';
import {collectPipelineCastModifierHooksV36} from './skillModifierPipeline';
import { DRONE_FORMS } from './droneForms';
import {advanceDevices,placeDevice,deviceOnly,canDetonate,isFieldAction,type FieldDevice} from './fieldDevices';
import { CombatPhrase } from './combatPhrases';
import { applyV34SkillDataCorrection, applyV36SkillDataCorrection, selectedSkills,optionById } from './skillOptions';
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
  type V36SkillPrimitiveCrossRoomSnapshot,
} from './skillPrimitives';
import {
  V35ClassSystemsRuntime,
  type V35CrossSkillCancelResult,
  type V35RogueHitEndResult,
} from './v35ClassSystems';
import { isStudioTimeline } from './hitboxStudio';
import {
  BLIND_TARGET_RADIUS_MULT,
  BOSS_UNCONTROLLABLE_SHRED,
  BRAWLER_NET_DURATION_TICKS,
  BRAWLER_NET_VULN_RATIO,
  CLEANSE_IMMUNITY_DEFAULT_TICKS_V34,
  HARD_CC_STATUSES,
  PLAYER_CC_IMMUNITY_TICKS,
  PLAYER_STRUGGLE_PRIORITY_V34,
  SHATTER_SPLASH_RADIUS_PX,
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
  applyStatusToPlayerV26,
  buildEnemyStatusBuildupSnapshotV35,
  collectHitStatusRequestsV34,
  collectShatterSplashVictims,
  computePlayerStatusResistV34,
  consumeSleepOnDirectHit,
  derivePlayerStruggleHintV34,
  hasActiveStatus,
  isTargetFrozenOrPetrified,
  lookupEnemyConfusionSourceV34,
  lookupEnemyStatusSourceV26,
  projectStatsWithCurseAndAura,
  pruneExpiredCcDiminishV34,
  readPreHitStatusSnapshot,
  resolveEnemyStatusResistV34,
  resolveFreezeShatterV34,
  rollBlindHitCheck,
  rollConfusedEnemyWhiffV34,
  snapshotActiveBurnV34,
  STATUS_DISPLAY_NAMES_CN,
  useWorldToyV35,
  type AppliedStatusOutcomeV34,
  type CcDiminishMapV34,
  type UseWorldToyResultV35,
} from './statusRules';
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
  type FormalAccessoryPiece,
  type GrabTargetInfo,
  type PendingBerserkPush,
  type WarpGrabLock,
  resolveEnemyProtectionConfig,
  resolvePlayerProtectionConfig,
} from './combatParity';
import {
  AFFIX_CONSTANTS,
  EXPLOSIVE_BOMB_PUSH_SKILLS,
  applyGravityWellPullTick,
  computeBlinkStepDestination,
  computeVampiricHitHeal,
  computeVampiricPeriodicHeal,
  createEnemyAffixRuntimeState,
  isEnemyOnScreenForHazard,
  isInsideDarkBlindRect,
  isVampiricHealingBlocked,
  pushExplosiveCorpseBomb,
  type ActiveAffixHazard,
  type EnemyAffixRuntimeState,
  type ExplosiveCorpseBomb,
} from './championAffixes';
import {
  CATACLYSM_RESET_PERIOD_TICKS,
  CATACLYSM_SLOT_ORDER,
  KUNOICHI_CHAKRA_CD_MULT,
  KUNOICHI_CHAKRA_WINDOW_TICKS,
  KUNOICHI_SEAL_SKILL_IDS,
  LAUNCHER_HEAVY_SKILL_IDS,
  NATURAL_GUARDIAN_SINGLE_CHANCE,
  NATURAL_GUARDIAN_SINGLE_DMG_RATIO,
  NATURAL_GUARDIAN_SINGLE_ICD_TICKS,
  NATURAL_GUARDIAN_SLOT_ELEMENT,
  NATURAL_GUARDIAN_STORM_CHANCE,
  NATURAL_GUARDIAN_STORM_ICD_TICKS,
  NATURAL_GUARDIAN_STORM_WAVES,
  NATURAL_GUARDIAN_STORM_WAVE_RATIO,
  REFINED_RING_ICD_TICKS,
  REFINED_RING_RESET_CHANCE,
  computeCompanionAuraAttack,
  resolveEquipmentEffects,
  type PendingNaturalGuardianWave,
  type ResolvedEquipmentEffects,
} from './equipmentEffects';
import { resolveArmorMastery, type ResolvedArmorMastery } from './armorMastery';
import {
  getV27PresetChoice,
  resolveSkillBuildTransforms,
  type BuildTransformId,
} from './buildTransforms';
import {
  placeStolenBremen,
  stolenFieldV36,
  ALBERT_CHALLENGE_DUNGEON_ID,
  completeAlbertChallenge,
  resolveStandaloneStealSkillsV36,
  resolveStealRuntimeSkill,
} from './albertSteal';
import {
  ThreatQuotaLedger,
  CAMERA_FOLLOW_MARGIN,
  canStartThreat,
  geometryFor,
  roomDoors,
  getGiantBossProfile,
  maxThreatSeatsForDifficulty,
  type LogicalViewport,
  type RoomGeometry,
  type RoomGeometryMode,
} from './roomGeometry';
import {
  EgeneWallChargeEncounter,
  MATEKA_ALTARS,
  MatekaVolcanoEncounter,
  RegionalEnvironmentRuntime,
  SoloEncounterRuntime,
  TogOrbEncounter,
  arbitrateCombatInput,
  findRegionalEnvDef,
  findSoloEncounterDef,
  type RhythmDirection,
} from './encounters';
import {
  TacticalWheelController,
  applyCompanionSharedAuraV36,
  mergeCompanionSharedAurasV36,
  validateAndFreezeCompanionRoster,
  type CompanionRosterSlot,
  type CompanionSharedAuraModsV36,
  type TacticalCommandKind,
} from './companions';
import {
  freezeCrystalContractForDeparture,
  type FrozenCrystalContract,
} from './crystalContract';
import {
  WeaponHotSwapController,
  resolveRegisteredSecondaryWeapon,
  type InFlightCastWeaponSnapshot,
} from './weaponSwap';
import { applyFrozenAltExpBonus, computeAltExpBonusPct } from './adventureClub';
import { campaignMaps } from './journey';
import {
  ProfessionActionController,
  type ProfessionEngineCallbacks,
  type ProfessionPendingStrike,
  type ProfessionTarget,
} from './professionActions';
import {
  MAX_POISON_INSTANCES_V34,
  applyStatusEffect,
  calculateDamage,
  collectStatusTargetBonusRatiosV34,
  tickStatuses,
  triggerElectrocutionOnHit,
} from './damage';
import {
  CommandInputParser,
  FIXED_SHORTCUT_SCAN_ORDER,
  PRE_INPUT_BUFFER_TICKS,
  isPhysicalKeyEdge,
  type CastInputSourceKind,
  type CommandDiscount,
  type ParsedActionIntent,
  type ResolvedCastInputSource,
} from './input';
import { applyCommandBindingsV36, normalizeLockedManualSkillId, reachableShortcutIds } from './commands';
import {
  getVisibleSkillCatalog,
  type HotbarSlotKey,
} from './skillRoster';
import {
  resolveNeighborCoord,
  type DoorDirection,
  type DungeonDefinition,
  type DungeonRoomDef,
  type FairyType,
  type M1CampaignData,
  type OtherversePuzzleObjective,
  type RegionalMonsterDef,
} from './m1Data';
import { normalizeLockedManualSkills, type ActiveRunSnapshot, type DualSlotSaveManager } from './persistence';
import { borrowLorienBlade, lorienBladeFor, type LorienRackSlot } from './lorienArsenal';
import { EpicBladeContact, GLACIER_CATALOG, heldWeaponSkill, igniteMeteor, TERRANITE, WeaponMeteors, withinMeteor } from './weaponCombat';
import {
  CURRENT_WEAPON_RULES,
  MAX_SUPPORTED_WEAPON_RULES,
  type AirCastVisualSnapshot,
  type ChargeAimVisualSnapshot,
  type SecondaryTriggerVisual,
  type Vec3,
  type WeaponRules,
} from './types';
import { awakeningContactZ, skillContactShake, awakeningTier, emitAttackBeat } from './awakening';
import { drawKickTarget, inKickWindup, kickResistant, KICK_RELEASE, type KickDrawSample } from './gatherKick';
import {appendTempestHash,planTempest,tempestFoot,sweepTempestBox,TEMPEST_PASS,TEMPEST_FINISH,type TempestRoute} from './tempest';
import {FIST_CHARGE,FIST_IMPACT,sweepGauntletBox} from './giantGauntlet';
import { THUNDER_CAST, thunderColumn, thunderHits, type ThunderCast } from './thunderCast';
import { FROST_LANE, layFrostLane, type FrostLane } from './frostLane';
import { emitSidearmShots, isHandBeat, isSidearmShot } from './handCombat';
import { weaponIdentity } from './weaponIdentity';
import {clearMaterials} from './clearMaterials';
import { resolveUniversalCommandsV36 } from './commands';
import {moveDuringStrike, grantCrossSpeed} from './skillShapes';
import {drawTargetRate, overlapsSweep} from './swordSkills';
import { BLOOD_AWAKENING, BLOOD_IMPACT, beginBloodSlam } from './bloodSword';
import { V36_COMBAT_REVISION, spendSkillLifeV36, sinAspect, sinAura, SIN_AURA_ID, loadSilverRounds, SILVER_BULLET_BUFF, withSilverRound } from './v36Combat';
import {readTraining,powerRate,cooldownRate,buffDuration,skillLock,isSkillCastableBySpV36,type TrainingLoadout} from './skillTraining';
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
  openingSkills,
} from './basicActions';
import {gearBonuses,wornStats} from './gearBonuses';
import { equippedPieces, weaponAttack } from './weaponAttack';
import { isHarborGear } from './harborWorkshop';
import { fieldGearPool, flipGearPools, pickCampaignGear, pickEndgameGear, catalogForRules } from './gearSources';
import { advanceRunner, deployRunner, inRunnerBurst, runnerBaseDamage } from './clockworkRunner';
import { attackTell, confirmedImpact, enemyAttackBox, type EnemyImpact } from './enemyFeedback';
import {
  APC_QUICK_REBOUND_DELAY_TICKS,
  APC_QUICK_REBOUND_INVULN_TICKS,
  APC_QUICK_REBOUND_RANGE_PX,
  ARENA_FLOATING_PROTECT_HP_RATIO,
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
  WORLD_WIDTH,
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
import {
  DIFFICULTY_PARAMS,
  EXPLORER_ASSIST_CATALOG,
  JOB_LABELS_CN,
  baseMaxHpForLevel,
  baseMaxMpForLevel,
  baseStatForLevel,
  computeBattleFervorBonusPct,
  evaluateDungeonStyleRank,
  runeFactors,
  emptyShortcuts,
  getAwakeningTitleForJob,
  getReinforceAtkBonusPct,
  hydrateProfileDefaults,
  instantiateGear,
  isSaviorWeapon,
  isShengyaoWeapon,
  getDarkKnightChainsForPreset,
  resolveEffectiveEmptyShortcuts,
  resolveEffectiveHotbarLayout,
  rollVeryHardHellDrop,
  type ArenaReplayRecord,
  type DungeonDifficulty,
  type EffectiveEmptyShortcutResult,
  type GearRarity,
  type GearTemplate,
  type HellDropResult,
  type HellTier,
  type HotbarLayoutV36,
  type OwnedGearInstance,
  type PendingClearSettlement,
  type PlayerCampaignProfile,
} from './progression';
import { getDeathTowerFloorMeta, nextTowerBonuses, type DeathTowerBlessing } from './deathTower';
import {
  SOLDOROS_SWORD_STANCES,
  applyDespairFloorClear,
  type DespairTowerFloorMeta,
} from './despairTower';
import { applyIllusionFloorClear, mirrorOpponent, MIRROR_REWARD, type IllusionTowerFloorMeta } from './illusionTower';
import {
  ARENA_AERIAL_GRAVITY_CAP_PCT,
  applyArenaVictory,
  encodeInputMask,
  getArenaTierMeta,
} from './arenaLadder';
import { isAntonZoneOpen, preRollAntonHeartFlip } from './antonRaid';

let nextRunNumber = 0;
import { SeededPRNG, TriStreamRNG, fnv1aHashRawU32 } from './rng';
import type { SimulationConfigData } from './simulation';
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
  ActionState,
  ActiveBuffInstance,
  ActiveStatusInstance,
  ActiveTelegraph,
  BasicActionRenderState,
  CombatEvent,
  ElementType,
  Facing,
  FloatingDamageNumber,
  ProtectionVisualSnapshot,
  RawInputState,
  SkillDefinition,
  SkillHitEvent,
  EnemyStatusBuildupEntry,
  V35ClassMechanicSnapshot,
  WeaponSubType,
  WeaponDefinition,
} from './types';

export type ChampionAffix =
  | 'fortified'
  | 'swift'
  | 'fiery'
  | 'vampiric'
  | 'explosive'
  | 'icy_aura'
  | 'lightning_shell'
  | 'dark_blind'
  | 'blink_step'
  | 'gravity_well';

export const ALL_TEN_CHAMPION_AFFIXES: ChampionAffix[] = [
  'fortified',
  'swift',
  'fiery',
  'vampiric',
  'explosive',
  'icy_aura',
  'lightning_shell',
  'dark_blind',
  'blink_step',
  'gravity_well',
];

function hardControlActive(status: ActiveStatusInstance): boolean {
  return status.remainingTicks > 0 &&
    (status.type === 'stun' || status.type === 'freeze' || status.type === 'petrify' || status.type === 'sleep');
}

export interface DungeonEnemyInstance {
  duelStyle?:DuelStyle;
  duelPlan?:DuelPlan;
  duelSequence?:number;
  telegraphTicks?:number;
  attackNumber?:number;
  overloadHits?:number;
  overloadLastCast?:number;
  followups?:number;
  lockPoint?:{x:number;y:number};
  repair?:{owner:number;tick:number};
  uid: number;
  lastImpact?: EnemyImpact;
  /** This timer cannot be shortened by a normal hit. Break state takes precedence. */
  supportHoldTicks?: number;
  kickDraw?: KickDrawSample;
  finisherFlight?: boolean;
  thunderCast?: ThunderCast;
  frostLane?: FrostLane;
  thunderInterruptedAt?: number;
  def: RegionalMonsterDef;
  affixes: ChampionAffix[];
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: Facing;
  hp: number;
  maxHp: number;
  atkPower: number;
  state: ActionState;
  hitstopTicks: number;
  hitstunTicks: number;
  downedTicks: number;
  invulnTicks: number;
  toughness: ToughnessState;
  statuses: ActiveStatusInstance[];
  aiState: 'idle' | 'approach_flank' | 'windup' | 'active_attack' | 'recover';
  aiTick: number;
  aiCooldownTicks: number;
  aiMoveLabel: string;
  chainBeat?:number;
  dashOrigin?:number;
  dashEnd?:number;
  aiMoveIcon: ActiveTelegraph['icon'];
  aiMoveShape: 'rect' | 'ring';
  aiMoveZMax: number;
  aiMoveHalfW: number;
  aiMoveHalfY: number;
  aiMoveOffsetX: number;
  aiHitLanded: boolean;
  // Boss-specific phase state (Binoche Flame Shield, Guardian Reflect, Nugol Spin, Lotus Head!)
  phase2Triggered: boolean;
  flameShieldActive: boolean;
  summonedAdds: number;
  reflectMode?: 'physical' | 'magical' | null;
  spinDeflectActive?: boolean;
  exposedHeadTicks?: number;
  borodinQuakeCount?: number;
  // M4 Anton Bosses, Soldoros F100 5-Sword & Arena PKC Floating Cap
  togAbsorbedElement?: ElementType | null;
  agnesEyeOpen?: boolean;
  egeneStunTicks?: number;
  matekaShieldActive?: boolean;
  matekaWhiteFlashTicks?: number;
  matekaCollectedKanji?: Array<'金' | '土' | '血' | '风'>;
  matekaBreakTicks?: number;
  soldorosStanceIndex?: number;
  arenaAirDamageAccum?: number;
  terraniteBreakUntil?: number;
  riftBreakUntil?: number;
  activeHitboxes: AABB3D[];
  lastHitstunByPlayerTick?: number;
  berserkTelegraphTicks?: number;
  airComboDamage?: number;
  standingComboDamage?: number;
  airHitsAfterCap?: number;
  floatingImmunityTicks?: number;
  quickReboundTicks?: number;
  forcedKnockdownActive?: boolean;
  brawlerNetVulnUntil?: number;
  affixOrigin?: 'champion' | 'scripted_guardian' | 'scripted_summon';
  affixState?: EnemyAffixRuntimeState;
  /** F04: Slowed attack timing snapshotted at windup start (excludes fixed mechanics). */
  aiSlowedWindup?: boolean;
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

export interface GroundLootEntity {
  id: number;
  x: number;
  y: number;
  kind: 'gold' | 'gear' | 'coal' | 'card';
  label: string;
  rarity: GearRarity;
  goldAmount?: number;
  coalAmount?: number;
  gear?: OwnedGearInstance;
  cardId?: string;
  createdTick: number;
}

export interface RoomFairyOrb {
  type: FairyType;
  x: number;
  y: number;
  collected: boolean;
  label: string;
}

export interface PlayerStatusSlotEntry {
  type: string;
  label?: string;
  stacks?: number;
  remainingTriggers?: number;
  source?: string;
  remainingTicks?: number;
  /** Pure display-only struggle prompt derived from active status (never enters hash). */
  struggleHint?: string;
}

const EMPTY_PLAYER_STATUSES: readonly PlayerStatusSlotEntry[] = Object.freeze([]);

export type DeathRecapAttackShape = 'rect' | 'ellipse' | 'lane' | 'charge' | 'ring';

export interface DeathRecapGeometrySnapshot {
  tick: number;
  shape: DeathRecapAttackShape;
  facing: Facing;
  attackerPos: { x: number; y: number; z: number };
  attackBox: AABB3D;
  telegraphBox?: AABB3D;
  ellipse?: { cx: number; cy: number; rx: number; ry: number };
  playerPos: { x: number; y: number; z: number };
  playerHurtbox: AABB3D;
  viewportLeft?: number;
  worldWidth?: number;
}

export interface DeathRecapInfo {
  attackerName: string;
  moveLabel: string;
  counterplayTip: string;
  lowAttack: boolean;
  roomCoord: string;
  revivesRemaining: number;
  geometry?: DeathRecapGeometrySnapshot;
}

export interface DungeonPlayerState {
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
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  state: ActionState;
  hitstopTicks: number;
  hitstunTicks: number;
  downedTicks: number;
  quickReboundTicks: number;
  quickReboundRecoveryTicks: number;
  invulnTicks: number;
  airComboDamage?: number;
  standingComboDamage?: number;
  airHitsAfterCap?: number;
  floatingImmunityTicks?: number;
  forcedKnockdownActive?: boolean;
  statuses?: ActiveStatusInstance[];
  activeSkill: SkillDefinition | null;
  skillTick: number;
  skillRawTotalTicks: number;
  skillEffectiveTotalTicks: number;
  firedHitIndices: Set<number>;
  hasHitCurrentAction: boolean;
  cooldowns: Record<string, number>;
  buffs: ActiveBuffInstance[];
  fairyAttackBonusPct: number;
  fairyCdReductionPct: number;
  fairySpeedBonusPct: number;
  comboCount: number;
  comboTimerTicks: number;
  activeHitboxes: AABB3D[];
  // V34 (WS-B): shared live hurtbox height + basic action / air / backstep / slide / combo / guard state
  height: number;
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

export interface ActivePuzzleState {
  def: OtherversePuzzleObjective;
  activatedSwitchIds: string[];
  ordered: boolean;
  precise: boolean;
  rejectedId?: string;
  remainingTicks: number;
  maxTicks: number;
  solved: boolean;
  failed: boolean;
}

/** P1-20 / S04: Persistent autonomous Mechanic robot entities (RX-78 Land Runner, EZ-8 Time Bomb, G-1/G-2/G-3 Drones). */
export type SummonedRobotEntity=FieldDevice;

/** P1-22 / S08: Active Explorer Club Companion APCs inheriting player gear attack power & fighting in real time! */
export interface CompanionApcStatsView {
  baseOwnerMainStat: number;
  auraStrIntBonus: number;
  auraVitSprBonus: number;
  vitSprDrPct: number;
  whitePct: number;
}

export interface CompanionApcEntity {
  id: number;
  classId: string;
  name: string;
  x: number;
  y: number;
  facing: Facing;
  attackCooldownTicks: number;
  inheritedAtk: number;
  /** Non-aura owner main stat snapshot for Tactical Lord 5/5 scaling (B2-15). */
  baseOwnerMainStat?: number;
  stats?: CompanionApcStatsView;
  /** V36 (ADR-5): Live shared attack / speed / DR aura modifiers projected from player & aura_zone fields. */
  sharedAura?: CompanionSharedAuraModsV36;
}

/** P1-09: Natural Guardian (四象天灾) 5pc Full-Screen Elemental Disaster Proc! */
export interface ElementalDisasterProc {
  id: number;
  element: ElementType | 'wind';
  x: number;
  y: number;
  remainingTicks: number;
  maxTicks: number;
  label: string;
}

/**
 * Gate 4 Quantitative Single-Player Walking Time Budget Verification:
 * Computes exact zero-speed-bonus pure walking time across all switches / windowSec.
 * Must always be <= 0.55 per FINAL-DESIGN.md §5.4 & §7.4 Gate 4!
 */
export function computePuzzleZeroSpeedWalkRatio(
  puzzle: OtherversePuzzleObjective,
  startX = 145,
  startY = 390
): { totalWalkSec: number; ratio: number } {
  let cx = startX;
  let cy = startY;
  let totalSec = 0;
  for (const sw of puzzle.switches) {
    const dx = Math.abs(sw.x - cx);
    const dy = Math.abs(sw.y - cy);
    // Chebyshev / diagonal-limited pure walk (no dash, zero MS gear!)
    const tx = dx / BASE_WALK_SPEED_X;
    const ty = dy / BASE_WALK_SPEED_Y;
    totalSec += Math.max(tx, ty) + 0.25; // +0.25s interaction margin per switch
    cx = sw.x;
    cy = sw.y;
  }
  return { totalWalkSec: Number(totalSec.toFixed(2)), ratio: totalSec / puzzle.windowSec };
}

export type DungeonRunStatus = 'playing' | 'player_dead' | 'cleared' | 'settlement_persist_failed';

export const DOOR_ZONES = roomDoors(WORLD_WIDTH, CURRENT_WEAPON_RULES);

/**
 * Multi-Enemy 2.5D Dungeon Run Simulation Engine (M1 Grand Flores Vertical Slice):
 * - Room Tactical Blackboard (Max 2~3 concurrent attackers + Off-screen Attack Ban!)
 * - Binoche P2 Flame Shield Counter-Break (-40 toughness!) & Ghoul Guis Boss AI
 * - Ground Loot Beams, Fairy Shrine Buffs, Room-Gate Atomic Checkpoints & Two-Phase Settlement
 * - Death Recap Card & Revive Coin Quota
 */
export class DungeonRunEngine {
  public readonly coreData: SimulationConfigData;
  public readonly m1Data: M1CampaignData;
  public readonly profile: PlayerCampaignProfile;
  public readonly dungeon: DungeonDefinition;
  public readonly difficulty: DungeonDifficulty;
  public readonly saveManager: DualSlotSaveManager | null;

  public readonly rng: TriStreamRNG;
  public readonly inputParser = new CommandInputParser();

  public readonly runId: string;
  public tick = 0;
  public paused = false;
  public waitingForPracticeInput = false;
  public pauseReason: string | null = null;
  public status: DungeonRunStatus = 'playing';

  public currentRoomCoord: string;
  public lorienRackSlot: LorienRackSlot = 'carried';
  public queuedLorienSlot: LorienRackSlot | null = null;
  private loanedBlade: OwnedGearInstance | null = null;
  private readonly meteors = new WeaponMeteors();
  private readonly meteorChance: number;
  public readonly weaponRules: WeaponRules;
  private readonly legacyV36Playback: boolean;
  private readonly lootGear: GearTemplate[];
  private readonly gearCatalog: ActiveRunSnapshot['gearCatalog'];
  private readonly bladeContact = new EpicBladeContact();
  readonly voyageCharge=new VoyageCharge();
  readonly control=new CastControl();
  readonly discipline=new Discipline();
  readonly technique:ClassEffects;
  public readonly professionActions = new ProfessionActionController();
  public roomGeometry: RoomGeometry = geometryFor('campaign', 27, null);
  public logicalViewport: LogicalViewport = { left: 0, right: WORLD_WIDTH, width: WORLD_WIDTH };
  public readonly threatLedger = new ThreatQuotaLedger();
  public readonly tacticalWheel = new TacticalWheelController();
  public soloEncounter: SoloEncounterRuntime | null = null;
  public regionalEnv: RegionalEnvironmentRuntime | null = null;
  public togEncounter: TogOrbEncounter | null = null;
  public egeneEncounter: EgeneWallChargeEncounter | null = null;
  public matekaEncounter: MatekaVolcanoEncounter | null = null;
  public kageSealBrokenThisRun = false;
  public roomGeneration = 0;
  private attackCycleCounter = 0;
  public recordThreatTrace = false;
  lastRelicTick?:number;
  readonly phrase=new CombatPhrase();
  readonly hitstopInput=new HitstopInput();
  private castTick=0;
  public warpGrabLock: WarpGrabLock | null = null;
  public pendingBerserkPushes: PendingBerserkPush[] = [];
  public activeAffixHazards: ActiveAffixHazard[] = [];
  public explosiveCorpseBombs: ExplosiveCorpseBomb[] = [];
  public pendingExplosiveBombs: ExplosiveCorpseBomb[] = [];
  private nextAffixHazardId = 1;
  private grabSnappedTargets = new Set<number>();
  private castStatusOnceTargets = new Set<string>();
  public playerCcImmunityUntil: Partial<Record<import('./types').StatusType, number>> = {};
  private prevPlayerDirMask = 0;
  get bladeCharges() {
    return this.bladeContact.charges;
  }
  get tideTarget() {
    const uid = this.bladeContact.marked(this.tick);
    return uid === null ? undefined : this.enemies.find((e) => e.uid === uid);
  }
  private readonly iceChance: number;
  private readonly catalogById: Map<string, WeaponDefinition>;
  private readonly catalogByIdentity: Map<string, WeaponDefinition>;
  private releaseSinceLastStep = false;
  public clearedRoomCoords = new Set<string>();
  public player: DungeonPlayerState;
  public enemies: DungeonEnemyInstance[] = [];
  public groundLoot: GroundLootEntity[] = [];
  public roomFairy: RoomFairyOrb | null = null;
  public telegraphs: ActiveTelegraph[] = [];
  public floatingNumbers: FloatingDamageNumber[] = [];
  public events: CombatEvent[] = [];

  public revivesRemaining: number;
  public maxCombo = 0;
  public counterCount = 0;
  public backAttackCount = 0;
  public groggyBreaks = 0;
  public hitsTaken = 0;
  public revivesUsed=0;
  public completedOrders=0;
  public readonly practice:boolean;
  public fieldOrder?:FieldOrder;
  public mirrorChallenge?:MirrorChallenge;
  public get outpostTaken(){
    return this.weaponRules>=31&&this.dungeon.rooms.some(r=>r.patrol?.formation==='outpost'&&this.clearedRoomCoords.has(r.coord));
  }
  public collectedGold = 0;
  public collectedCoals = 0;
  public collectedGear: OwnedGearInstance[] = [];
  public deathRecap: DeathRecapInfo | null = null;
  public clearSettlement: PendingClearSettlement | null = null;
  /** Live readonly player status list (strictly player statuses; empty in v25, real in v26). */
  public get playerStatuses(): readonly PlayerStatusSlotEntry[] {
    if (this.weaponRules < 26 || !this.player?.statuses || this.player.statuses.length === 0) {
      return EMPTY_PLAYER_STATUSES;
    }
    const active = this.player.statuses.filter((s) => s.remainingTicks > 0);
    const topHint = this.weaponRules >= 34 ? derivePlayerStruggleHintV34(active) : null;
    const hintOwnerType =
      topHint !== null
        ? PLAYER_STRUGGLE_PRIORITY_V34.find((t) => active.some((s) => s.type === t))
        : undefined;
    return active.map((s) => ({
      type: s.type,
      label: s.displayName || STATUS_DISPLAY_NAMES_CN[s.type],
      stacks: s.stacks > 1 ? s.stacks : undefined,
      remainingTriggers: s.type === 'electrocution' ? s.remainingTriggers : undefined,
      source: s.sourceLabel,
      remainingTicks: s.remainingTicks,
      ...(hintOwnerType === s.type && topHint ? { struggleHint: topHint } : {}),
    }));
  }

  /** Pure display-only HUD struggle hint (never enters hash). */
  public get playerStruggleHint(): string | null {
    if (this.weaponRules < 34) return null;
    return derivePlayerStruggleHintV34(this.player?.statuses);
  }

  /** V34 (D3): Cleanse all player statuses (safe petrify removal, 0% shatter) and grant 300-600t immunity (forbidden in Arena/Death Tower). */
  public useCleanseImmunityV34(immunityTicks = CLEANSE_IMMUNITY_DEFAULT_TICKS_V34): boolean {
    if (this.weaponRules < 34 || !this.player?.statuses) return false;
    const res = applyCleanseImmunityV34(this.player.statuses, this.tick, {
      isArenaMatch: this.isArenaMatch,
      isDeathTower: this.isDeathTower,
      immunityTicks,
    });
    if (!res.allowed) return false;
    this.prevPlayerDirMask = 0;
    this.statusCleanseImmunityUntil = res.immunityUntil;
    return true;
  }
  /** Total cooldown ticks applied when each skill was cast during this run (for HUD progress display only). */
  public readonly skillCooldownTotals: Record<string, number> = {};
  public settlementPersistError: string | null = null;
  public readonly choices = new CombatChoices();
  public trapped?:{ticks:number;last:number;edges:number};
  private playerLastShatterTick?: number;
  public statusCleanseImmunityUntil = 0;
  private lockedManualSkills = new Set<string>();
  /** V36 (WS-1): Dual-page hotbar runtime state (strictly gated on weaponRules >= 36). */
  public activeHotbarPage: 0 | 1 = 0;
  private prevHotbarPageToggle = false;
  private v36InitialHotbarPage: 0 | 1 = 0;
  private v36HotbarLayoutOverride: HotbarLayoutV36 | null = null;
  private v36FrozenHotbarLayout: HotbarLayoutV36 | null = null;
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
  private v36ArenaLocksFrozen = false;
  private v36ManualLocksFrozenFromSnap = false;
  /** V36 (WS-2): Declarative AirCastSpec hover state. */
  private v36AirHoverRemainingTicks = 0;
  private v36AirHoverGravityMult = 1.0;
  /** V36 (WS-2 P0-3): Independent cooldown table for transformed awakening sub-skills. */
  public v36TransformCooldowns: Record<string, number> = {};
  /** V36 (WS-2 P0-3): Per-room heal/shield cap trackers & per-run lethal save counter. */
  public roomHealUsedHp = 0;
  public roomShieldAbsorbedHp = 0;
  public lifeFountainUsedInRun = 0;
  /** V36 (WS-3 ADR-5): Same-tick multi-lethal single-settlement guard & player shield / HoT states. */
  private lethalResolvedTick = -1;
  private lethalResolvedRestoreHp = 0;
  public playerShieldHp = 0;
  public playerShieldTicks = 0;
  private playerShieldGrantsSuperArmor = false;
  private v36SlowHealRemainingTicks = 0;
  private v36SlowHealNextPulseTick = 0;
  private v36SlowHealStacks = 0;
  private v36SlowHealBuffUntilTick = -1;
  private v36SlowHealCompAuraUntilTick = -1;
  private v36HealingWindRemainingTicks = 0;
  private v36HealingWindNextPulseTick = 0;
  private v36VoyageSupportAuraUntilTick = -1;
  private v36VoyageSupportAuraAtkPct = 0;
  private v36VoyageSupportAuraSpdPct = 0;
  private v36VoyageSupportAuraDrRatio = 0;
  private v36VoyageGuaranteedCritUntilTick = -1;
  /** V36 (WS-5A ADR-5): Independent ICD (45s > 30s buff) & single-room limit for Voyage death-defy. */
  private v36VoyageDeathDefyCooldownUntilTick = -1;
  private v36VoyageDeathDefyRoomUsed = false;
  /** V36 (WS-2 P1-3): Registered cast compilation modifiers (class passive / TP / Chronicle / CP / weapon stance). */
  private v36CastModifiers: SkillCastModifierHookV36[] = [];
  /** V36 (WS-2 P1-4): Toggle for Kunoichi 2nd Awakening passive (0.75x + max-tier Six Paths replay). */
  public v36KunoichiSecondAwakening = false;
  /** V36 (WS-2 P0-3): Captured pre-room-spawn nextEnemyUid for 100% bit-exact cold resume monster UIDs. */
  private preRoomNextEnemyUid = 1;
  /** V36 (WS-2 P0-3): Stashed cold-resume cross-room payload applied at the strict post-clear, pre-first-tick anchor. */
  private pendingV36CrossRoomResume: {
    primitives: V36SkillPrimitiveCrossRoomSnapshot;
    transformCooldowns: Record<string, number>;
    roomGeneration: number;
    preRoomNextEnemyUid: number;
    totalDamageDealt: number;
    playerFacing: Facing;
    playerComboCount: number;
    playerComboTimerTicks: number;
    /** Protection earned independently of the cancelled room action. */
    playerProtectionTicks?: number;
    castTick: number;
    airHoverRemainingTicks: number;
    airHoverGravityMult: number;
    airCastCounts: Record<string, number>;
    leapBuffTicks: number;
    leapCooldownTicks: number;
    quickReboundCdTicks: number;
    backstepCdTicks: number;
    lastParryTick?: number;
    parryCounterUntilTick?: number;
    kunoichiSecondAwakening: boolean;
    nextAffixHazardId: number;
    attackCycleCounter: number;
    nextRobotId: number;
    professionMeta: {
      castCounter: number;
      nextStrikeId: number;
      nextZoneId: number;
      wmStanceBranch: 'default' | 'iron_strike' | 'steel_strike';
      wmSteelArmed: boolean;
      wmLastSwordDamage: number;
      elLastSpellDamage: number;
      nenBeads: number;
      nenLastHitDamage: number;
      grapplerThrowDamage: number;
      summonerHiveBaseDamage: number;
      strikerLastX: number;
    };
    v35ClassSystems: ReturnType<V35ClassSystemsRuntime['exportCrossRoomStateV36']>;
    cancelGraph?: CancelGraphCrossRoomSnapshot;
    transformBar?: TransformBarCrossRoomSnapshot;
    classPassives?: ClassPassivesCrossRoomSnapshot;
  } | null = null;

  /** V36 (WS-2): Register cast-compilation modifiers shared by resource checks, cooldowns, primitives, and HUD. */
  public registerCastModifiersV36(mods: readonly SkillCastModifierHookV36[]): void {
    this.v36CastModifiers = [...mods];
  }

  /** V36 (WS-2): Read-only inspection of active legacySummonedRobots count (guaranteed 0 under weaponRules >= 36). */
  public getLegacyRunnersCountV36(): number {
    return this.legacySummonedRobots.length;
  }

  private getUniversalSpBucketV36(): Readonly<Record<string, number>> | undefined {
    if (this.weaponRules < 36) return undefined;
    const idx = Math.max(0, Math.min(2, this.profile.activeSkillPresetIndex ?? 0));
    return this.profile.universalSpLevelsByJob?.[this.profile.jobId]?.[idx];
  }

  private collectCastModifiersForSkillV36(skill: SkillDefinition): {
    modifiers: SkillCastModifierHookV36[];
    chronicleRefundCube: number;
  } {
    const mods: SkillCastModifierHookV36[] = [...this.v36CastModifiers];
    const tpLevel = this.training?.book?.skillTpLevels?.[skill.id] ?? 0;
    const presetChoice = getV27PresetChoice(this.profile);
    const rawStudio = isStudioTimeline(skill);
    const baseSpec = lookupSkillFormSpec(skill, this.profile.jobId, this.weaponRules, rawStudio);
    const passiveFormPatches = this.classPassives.collectCastFormPatches({
      jobId: this.profile.jobId,
      skillId: skill.id,
      weaponSubType: this.getEquippedWeaponSubType(),
      awakeningTier: this.profile.awakeningTier ?? 0,
      weaponRules: this.weaponRules,
      includeAwakeningPassives: this.awakeningPassivesEnabledV36,
    });
    const pipelineHooks = collectPipelineCastModifierHooksV36({
      revision6Casts:this.skillPrimitives.revision6Casts,
      weaponRules: this.weaponRules,
      mode: this.isArenaMatch ? 'arena' : 'campaign',
      jobId: this.profile.jobId,
      skillId: skill.id,
      skill,
      baseFormSpec: baseSpec,
      tpLevel,
      activeChronicleId: this.activeChronicle?.id ?? null,
      equippedTalismanIds: this.profile.equippedTalismans ?? [],
      disabledTransformIds: presetChoice.disabledTransforms,
      bloodInstantMode: presetChoice.bloodInstantMode,
      passiveFormPatches,
      isStudioTimeline: rawStudio,
    });
    for (const h of pipelineHooks) {
      if (!mods.some((existing) => existing.id === h.id)) {
        mods.push(h);
      }
    }
    if (
      skill.id === 'mechanic_a' &&
      !mods.some((m) => m.id === 'ov9_toy_arsonist' || m.id === 'OV03_dual_rx78') &&
      this.resolveBuildTransformsV27(skill).active.some((t) => t.id === 'OV03')
    ) {
      mods.push({
        id: 'OV03_dual_rx78',
        layer: 'chronicle_morph',
        targetSkillIds: ['mechanic_a'],
        formPatch: { field: { splitSpawnCount: 2 } },
      });
    }
    const activeChronicle = this.activeChronicle;
    const pipelineRefund = mods.reduce((sum, m) => sum + Math.max(0, Math.floor(m.refundColorlessCube ?? 0)), 0);
    const chronicleRefundCube =
      pipelineRefund === 0 &&
      activeChronicle?.signatureSkillId === skill.id &&
      activeChronicle.id.endsWith('_E') &&
      skill.cubeCost > 0 &&
      !this.isDeathTower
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
    const cmdCd = isCommand && discount ? discount.cdMult : 1.0;
    const cmdMp = isCommand && discount ? discount.mpMult : 1.0;
    const catalog = this.catalogWeapon;
    const magical = skill.timeline.hits[0]?.damageMode.startsWith('magical') ?? deviceOnly(skill.id);
    const mpFactor = 1 + (magical ? (catalog?.magMpPct ?? 0) : (catalog?.physMpPct ?? 0)) / 100;
    const cdFactor = 1 + (magical ? (catalog?.magCdPct ?? 0) : (catalog?.physCdPct ?? 0)) / 100;
    const release = this.mentor === 'reserve' && this.choices.canRedeem(skill);
    const baseMp = Math.floor(skill.mpCostBase * cmdMp * mpFactor * (release ? 0.5 : 1));
    const baseCube = release ? 0 : skill.cubeCost;
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const arm = this.profile.equipped.armor;
    const eqV26 = this.weaponRules >= 26 ? this.getEquipmentEffects() : null;
    const activeChronicle = this.activeChronicle;
    const activeTalisman = this.talismanFor(skill);
    const cataclysmCdr = eqV26
      ? eqV26.epicArmorCdrPct
      : arm?.templateId === 'm3_epic_magic_cataclysm_85'
        ? 32
        : 0;
    const refinedRingCdr = eqV26
      ? eqV26.refinedRingCdrPct
      : this.hasAccessory('m3_epic_refined_ring_85')
        ? 15
        : 0;
    const totalCdrPct =
      this.specialBonuses.cooldown +
      (meal?.cooldownReductionPct ?? 0) +
      p.fairyCdReductionPct +
      (this.mindStimulantTicks > 0 ? 20 : 0) +
      cataclysmCdr +
      refinedRingCdr +
      (this.hasAccessory('m4_avarice_ring_85') ? 10 : this.hasAccessory('m4_avarice_base_ring_85') ? 5 : 0) +
      (activeChronicle?.cooldownReductionPct ?? 0) +
      (activeTalisman?.cooldownReductionPct ?? 0);
    const runeCd = this.weaponRules >= 15 ? runeFactors(this.profile, skill.id).cooldown : 1;
    const cdr = Math.max(0.3, (1 - totalCdrPct / 100) * runeCd);
    const baseCdTicks = Math.round(
      skill.cooldownSec * FIXED_FPS * cdr * cmdCd * cdFactor * cooldownRate(this.training, skill),
    );
    const { modifiers, chronicleRefundCube } = this.collectCastModifiersForSkillV36(skill);
    return compileEffectiveCastSkill({
      updatedSkills: this.skillPrimitives.updatedSkills,
      revisedCasts: this.skillPrimitives.revisedCasts,
      detailedCasts: this.skillPrimitives.detailedCasts, revision5Casts: this.skillPrimitives.revision5Casts,
      revision6Casts: this.skillPrimitives.revision6Casts,
      skill,
      jobId: this.profile.jobId,
      weaponSubType: this.getEquippedWeaponSubType(),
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
      baseAreaScale: this.skillRangeMult(skill),
      baseMpCost: baseMp,
      baseCubeCost: baseCube,
      baseCooldownTicks: baseCdTicks,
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

  /** V36 (WS-1 P0-2): True when manual-command locks are frozen (Arena, Replay, or resumed V36 room checkpoint). */
  public get hasFrozenManualLocks(): boolean {
    return (
      this.weaponRules >= 36 &&
      (this.isArenaMatch || this.isReplayPlayback || this.v36ManualLocksFrozenFromSnap)
    );
  }

  /** V35/V36: Configure skill IDs whose direction-sequence manual commands are locked (quickslots remain active). */
  public setLockedManualSkills(ids: readonly string[]): void {
    if (this.weaponRules >= 36) {
      // P0-2: Frozen during V36 replay playback, resumed V36 room checkpoint, and after tick 0 in Arena matches.
      if (
        this.isReplayPlayback ||
        this.v36ManualLocksFrozenFromSnap ||
        (this.isArenaMatch && (this.v36ArenaLocksFrozen || this.tick > 0))
      ) {
        return;
      }
      this.lockedManualSkills = new Set(normalizeLockedManualSkills(ids).map(normalizeLockedManualSkillId));
      return;
    }
    this.lockedManualSkills = new Set(normalizeLockedManualSkills(ids));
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
    if (this.weaponRules >= 36 && (this.isReplayPlayback || (this.isArenaMatch && (this.v36ArenaLocksFrozen || this.tick > 0)))) {
      return;
    }
    this.v36HotbarLayoutOverride = layout ? structuredClone(layout) : null;
    if (this.weaponRules >= 36 && this.isArenaMatch && !this.isReplayPlayback && layout) {
      this.v36FrozenHotbarLayout = structuredClone(layout);
    }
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
    if (this.profile.jobId === 'dark_knight') {
      this.v36DarkKnightChainBindings = this.cancelGraph.getActiveDarkKnightChainBindings('dark_knight');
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
      baseCooldownTotals: this.skillCooldownTotals,
      buffs: this.player.buffs,
      weaponRules: this.weaponRules,
    });
  }

  /** WS-4 §2.4: Read-only active transform visual snapshot for renderers (NEVER enters state hash!). */
  public getActiveTransformVisualSnapshot(): ActiveTransformVisualSnapshot | null {
    return this.transformBar.getVisualSnapshot(this.player.buffs, this.weaponRules);
  }

  /** V36: Resolve current active hotbar page physical slots with TransformBar > DKChain > Page A/B priority. */
  public getActiveHotbarSlotsV36(availableOverride?: readonly SkillDefinition[]): {
    page: 0 | 1;
    slotSkills: Partial<Record<HotbarSlotKey, SkillDefinition>>;
    slotSourceKinds: Partial<Record<HotbarSlotKey, CastInputSourceKind>>;
    resolvedLayout: ReturnType<typeof resolveEffectiveHotbarLayout>;
    isTransformActive: boolean;
    universalSkills: SkillDefinition[];
  } {
    this.syncV36HotbarDynamicOverlays();
    const baseAvail = availableOverride ?? this.getAvailableSkills();
    const universalPool = this.weaponRules < 36 ? [] : resolveUniversalCommandsV36(
      baseAvail, buildUniversalActiveSkillsForBucketV36(this.getUniversalSpBucketV36()),
      this.profile.jobId, this.profile.commandBindings, this.legacyV36Playback);
    const availableSkills = [...baseAvail, ...universalPool];
    const baseVisibleCatalog = getVisibleSkillCatalog(this.profile.jobId, this.weaponRules, {
      coreData: this.coreData,
      m1Data: this.m1Data,
    });
    // Only the native catalogue provides default bindings. The other lists
    // provide the active definitions (including options and learned steals).
    const allCatalogSkills = baseVisibleCatalog;
    const effectiveOverride =
      this.weaponRules >= 36
        ? (this.v36HotbarLayoutOverride ?? this.v36FrozenHotbarLayout)
        : null;
    const resolvedLayout = resolveEffectiveHotbarLayout({
      profile: this.profile,
      rules: this.weaponRules,
      availableSkills,
      allCatalogSkills,
      layoutOverride: effectiveOverride,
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
            availableSkills.find((s) => s.id === bind.skillId)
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

  /** ADR-6: Single pure function Balmung empty shortcut calculation for dungeon damage & HUD. */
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
      profile: this.profile,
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
    const jobId = this.profile.jobId;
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
      worldToyCount: this.profile.consumables.worldToy ?? 0,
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
  public getEnemyStatusBuildupSnapshot(enemyUid?: number): EnemyStatusBuildupEntry[] {
    const target =
      enemyUid !== undefined
        ? this.enemies.find((en) => en.uid === enemyUid && en.hp > 0)
        : (this.enemies.find((en) => en.hp > 0 && en.def.tier === 'boss') ??
          this.enemies.find((en) => en.hp > 0 && en.def.anchored) ??
          this.enemies.find((en) => en.hp > 0));
    return buildEnemyStatusBuildupSnapshotV35(target?.statusBuildup);
  }

  /** V35 (WS-D P2): Standalone Mysterious World Toy cleanser (safe petrify removal, 10s immunity, 15s CD; forbidden in Arena/DeathTower). */
  public useWorldToy(): UseWorldToyResultV35 {
    const res = useWorldToyV35({
      statuses: this.player?.statuses ?? [],
      stock: this.profile.consumables.worldToy ?? 0,
      cooldownTicks: this.worldToyCooldownTicks,
      currentTick: this.tick,
      weaponRules: this.weaponRules,
      isArenaMatch: this.isArenaMatch,
      isDeathTower: this.isDeathTower,
      x: this.player?.x ?? 0,
      y: this.player?.y ?? 0,
      z: this.player?.z ?? 0,
    });
    if (res.used) {
      this.profile.consumables.worldToy = res.remainingStock;
      this.worldToyCooldownTicks = res.nextCooldownTicks;
      this.prevPlayerDirMask = 0;
      this.statusCleanseImmunityUntil = Math.max(this.statusCleanseImmunityUntil, res.immunityUntil);
      if (res.event) this.events.push(res.event);
      this.pushFloat(
        this.player.x,
        this.player.y,
        this.player.height + 16,
        0,
        'status',
        res.cleansedCount > 0 ? '净化铃 · 净化免疫10s' : '净化铃 · 免疫10s',
      );
    }
    return res;
  }

  private tryActivateLeapV35(): boolean {
    if (this.weaponRules < 35) return false;
    const p = this.player;
    if ((p.leapCooldownTicks ?? 0) > 0) return false;
    const leapParams =
      this.weaponRules >= 36
        ? computeUniversalLeapParamsV36(
            computeUniversalRuntimeBonusesV36(this.getUniversalSpBucketV36(), this.weaponRules).leapLevel,
          )
        : null;
    const durTicks = leapParams ? leapParams.durationTicks : LEAP_BUFF_TICKS_V35;
    const cdTicks = leapParams ? leapParams.cooldownTicks : LEAP_COOLDOWN_TICKS_V35;
    p.leapBuffTicks = durTicks;
    p.leapCooldownTicks = cdTicks;
    if (this.weaponRules >= 36) {
      p.cooldowns['univ_leap'] = cdTicks;
      this.skillCooldownTotals['univ_leap'] = cdTicks;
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
    this.pushFloat(p.x, p.y, p.height + 12, 0, 'status', '跃翔 · 跳跃力↑');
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
      this.pushFloat(p.x, p.y, 116, 0, 'status', '解除停火令');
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
      const secLabel = secMeta?.label ?? `${trig.skill.name}·二段`;
      if (baseHit) {
        const secHit: SkillHitEvent = {
          ...baseHit,
          percentValue: Math.round(baseHit.percentValue * mult),
          fixedValue: Math.round(baseHit.fixedValue * mult),
          basePoiseDamage: Math.round(baseHit.basePoiseDamage * mult),
          vfxType: secMeta?.vfxType ?? baseHit.vfxType,
        };
        const worldBox = transformSkillHitbox(p.x, p.y, p.z, p.facing, secHit.hitbox, 0, this.control.areaScale);
        for (const foe of [...this.enemies].sort((a, b) => a.uid - b.uid)) {
          if (foe.hp <= 0 || foe.invulnTicks > 0) continue;
          const hurt = buildHurtbox(
            foe.x,
            foe.y,
            foe.z,
            foe.state,
            foe.def.hurtboxHalfW,
            foe.def.hurtboxHalfY,
            foe.def.hurtboxHeight,
          );
          if (!aabbOverlap3D(worldBox, hurt)) continue;
          this.resolveHitAgainstAllEnemies(trig.skill, secHit, worldBox, undefined, {
            targetUid: foe.uid,
            castId: 0,
            castTick: trig.castTick,
            damageScaleOverride: 1.0,
            poiseMult: 1.0,
            isGrabCannon: false,
            isProjectile: false,
            isFieldPulse: false,
            elementOverride: null,
            label: secLabel,
          });
        }
      }
      this.events.push({
        tick: this.tick,
        type: 'skill_cast',
        skillId: trig.skillId,
        castTick: trig.castTick,
        text: secLabel,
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

  private handleV35InputShortcuts(
    input: RawInputState,
    intent: ParsedActionIntent,
    skills: readonly SkillDefinition[],
  ): boolean {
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
      this.profile.jobId === 'sword_master' &&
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
      this.pushFloat(p.x, p.y, p.height + 16, 0, 'status', `${caption("灵刃召来 · ")}${elemCn}`);
      this.actionBuffer.clear();
      return true;
    }

    // 2. Rogue Hit End trigger (Z or re-press parent slot/skill during finisher window)
    if (this.profile.jobId === 'rogue' && (isV36 ? this.cancelGraph.isRogueHitEndReady() : this.v35ClassSystems.isRogueHitEndWindowOpen())) {
      const canTrigger =
        p.state !== 'skill' ||
        (p.hasHitCurrentAction && p.skillTick >= Math.floor(p.skillEffectiveTotalTicks * 0.4));
      const activeSlots = isV36 ? this.getActiveHotbarSlotsV36(skills).slotSkills : null;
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
            this.executeRogueHitEndV36(heV36.starsSpent, heV36.damageMult, heV36.variant, skills);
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
            this.executeRogueHitEndV35(he, skills);
            this.preBufferedSkill = null;
            this.actionBuffer.clear();
            return true;
          }
        }
      }
    }
    return false;
  }

  private executeRogueHitEndV36(
    starsSpent: number,
    damageMult: number,
    variant: ReturnType<typeof getRogueHitEndVariantV36>,
    skills: readonly SkillDefinition[],
  ): void {
    const p = this.player;
    p.x = clamp(p.x + p.facing * variant.dashVx * FIXED_DT * 3, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
    const scaledHits = variant.hits.map((h) => ({
      ...h,
      percentValue: Math.round(h.percentValue * damageMult),
      basePoiseDamage: h.basePoiseDamage + starsSpent * 2,
    }));
    const syntheticSkill: SkillDefinition = {
      ...(skills[0]!),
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
      this.resolveHitAgainstAllEnemies(syntheticSkill, h, worldBox);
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
      this.resolveHitAgainstAllEnemies(finisher, h, worldBox);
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
    const skills = this.getAvailableSkills();
    if (skills.length === 0) return;
    const synthetic: SkillDefinition = {
      ...(skills[0]!),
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
    this.resolveHitAgainstAllEnemies(synthetic, hit, worldBox);
  }

  private spawnKunoichiResidualCloneV36(interruptedSkill: SkillDefinition): void {
    const p = this.player;
    const autoFullSeal =
      this.v36KunoichiSecondAwakening ||
      this.classPassives.hasKunoichiAutoFullSeal(
        this.profile.jobId,
        this.profile.awakeningTier ?? 0,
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

  private executeRogueHitEndV35(res: V35RogueHitEndResult, skills: readonly SkillDefinition[]): void {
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
      ...(skills[0]!),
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
    for (const foe of [...this.enemies].sort((a, b) => a.uid - b.uid)) {
      if (foe.hp <= 0 || foe.invulnTicks > 0) continue;
      const hurt = buildHurtbox(
        foe.x,
        foe.y,
        foe.z,
        foe.state,
        foe.def.hurtboxHalfW,
        foe.def.hurtboxHalfY,
        foe.def.hurtboxHeight,
      );
      if (!aabbOverlap3D(worldBox, hurt)) continue;
      this.resolveHitAgainstAllEnemies(syntheticSkill, hit, worldBox, undefined, {
        targetUid: foe.uid,
        castId: 0,
        castTick: this.tick,
        damageScaleOverride: 1.0,
        poiseMult: 1.0,
        isGrabCannon: false,
        isProjectile: false,
        isFieldPulse: false,
        elementOverride: null,
        label: `终结追击 · ${res.starsSpent}星 ×${res.damageMult.toFixed(2)}`,
      });
    }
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
  public actionNote?: {text:string;until:number};
  private retryWrite: (() => void) | null = null;
  private entryDirection: DoorDirection = 'west';
  public readonly collectedFairies = new Set<string>();
  public readonly raidId?: string;
  public get waitingForSave() { return this.saveManager?.saving ?? false; }
  private preRoomRngState: { combat: number; loot: number; vfx: number } | null = null;
  public roomTransitionBanner: { text: string; ticksLeft: number } | null = null;
  public awakeningCutInBanner: { title: string; skillName: string; ticksLeft: number } | null = null;

  // M2 Hell Party & Death Tower Runtime Flags
  private readonly mealId:string|null;
  public get activeMealId(): string | null {
    return this.mealId;
  }
  public getStyleRank(): 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS' {
    return evaluateDungeonStyleRank({
      maxCombo: this.maxCombo,
      counterCount: this.counterCount,
      backAttackCount: this.backAttackCount,
      groggyBreaks: this.groggyBreaks,
      hitsTaken: this.hitsTaken,
      journey:this.weaponRules>=31 && this.dungeon.legacyRooms ? {
        rooms:this.clearedRoomCoords.size+Number(!this.clearedRoomCoords.has(this.currentRoomCoord)),
        difficulty:this.difficulty,revives:this.revivesUsed,orders:this.completedOrders,ticks:this.tick}:undefined,
    });
  }
  public readonly hellMode: boolean;
  public readonly hellTier: HellTier;
  public readonly isFreeHellRift: boolean;
  public hellPillarSpawned = false;
  public hellIntrusionCleared = false;
  public hellDropResult: HellDropResult | null = null;
  public readonly isDeathTower: boolean;
  public readonly towerFloor: number;
  public towerCubes: number;
  public towerFloorCleared = false;

  // M3 Otherverse Puzzle, Reset Wheel, Support Doll, Mind Stimulant & Super Armor Potion
  public activePuzzle: ActivePuzzleState | null = null;
  public puzzleSolvedBonus = false;
  public supportDollCooldownTicks = 0;
  public mindStimulantTicks = 0;
  public superArmorPotionTicks = 0;
  public worldToyCooldownTicks = 0;
  public delezieWindDir: 1 | -1 = 1;

  // M4 Despair 100F, Anton Raid, Arena 10-Tier + Replay, True Awakening Lock, Savior Energy & Explorer Assist
  public readonly isDespairTower: boolean;
  public readonly despairFloor: number;
  public despairClearResult: {
    meta: DespairTowerFloorMeta;
    nextFloor: number | null;
    awardedF100Box: boolean;
    antonBonusFrags: number;
  } | null = null;
  public readonly isIllusionTower: boolean;
  public readonly illusionFloor: number;
  public illusionClearResult: {
    meta: IllusionTowerFloorMeta;
    nextFloor: number | null;
  } | null = null;
  public readonly isTrueAwakeningTrial: boolean;
  public trueAwakeningTrialWon = false;
  public readonly isAlbertChallenge: boolean;
  public albertChallengeWon = false;
  private legacySummonedRobots: SummonedRobotEntity[] = [];
  /** Public compatibility view: legacy devices + read-only V35 unified summon/robot projection (never double-ticked). */
  public get summonedRobots(): SummonedRobotEntity[] {
    if (this.weaponRules >= 35 && this.skillPrimitives.hasProjectedUnifiedDevices()) {
      return [
        ...this.legacySummonedRobots,
        ...this.skillPrimitives.projectUnifiedFieldDevices(this.professionActions.state.mechanicDroneForm),
      ];
    }
    return this.legacySummonedRobots;
  }
  public set summonedRobots(value: SummonedRobotEntity[]) {
    this.legacySummonedRobots = value;
  }
  public companionApcs: CompanionApcEntity[] = [];
  public elementalDisasters: ElementalDisasterProc[] = [];
  private nextRobotId = 1;
  private nextDisasterId = 1;
  public readonly isAntonRaid: boolean;
  public readonly antonDamageBonusPct: number;
  private readonly training?:TrainingLoadout;
  public gearBonus:ReturnType<typeof gearBonuses>;
  public readonly specialBonuses:ReturnType<typeof specialSets>;
  public frozenContract: FrozenCrystalContract;
  public readonly weaponSwap: WeaponHotSwapController;
  public readonly clubFourStatBonus: number;
  private readonly frozenAltExpBonusPct: number;
  private readonly solvedSoloEncounterRooms = new Set<string>();
  private egeneThreatOwnerKey: string | null = null;
  public lastCastWeaponSnapshot: InFlightCastWeaponSnapshot | null = null;
  private readonly accountRosterById?: Readonly<Record<string, PlayerCampaignProfile>>;
  private readonly companionRosterSlots?: readonly CompanionRosterSlot[];
  private readonly dispatchedCharacterIds?: ReadonlySet<string>;
  /** C04: Frozen departure companion entities + inherited stats persisted across doors and checkpoint resume! */
  private frozenRunCompanions: import('./persistence').FrozenCompanionRunSnapshot[] | null = null;
  private prevSpaceHeld = false;
  private prevAttackHeld = false;
  private prevDirHeld = { left: false, right: false, up: false, down: false };
  private kageSealBrokenInRun = false;
  public lastTacticalWheelNotice: string | null = null;
  public readonly isArenaMatch: boolean;
  public readonly isArenaPractice: boolean;
  public readonly assistActive: boolean;
  private readonly assisted: boolean;
  private readonly priorAssistUnknown: boolean;
  public readonly arenaTier: number;
  public readonly isReplayPlayback: boolean;
  public readonly runSeed: number;
  public totalDamageDealt = 0;
  public arenaRecordedFrames: Array<[number, number]> = [];
  public arenaLastReplay: ArenaReplayRecord | null = null;
  private arenaInitialProfileSnapshot: PlayerCampaignProfile | null = null;
  private readonly arenaResume?:ActiveRunSnapshot;
  private arenaLastMask = -1;
  public readonly lockedTrueAwakeningLink: 'first' | 'second';
  public saviorEnergy = 0; // 0 .. 100
  public saviorLiberationTicks = 0; // 20s (1200 ticks) Golden Apostle Wings (+20% / +22% independent Skill Atk!)
  public explorerAssistCooldownTicks = 0;
  /** v26 B2-12/14 runtime timers (cross-door persisted for cataclysm/refined ring/Y-link lock; room-cleared for chakra window). */
  public cataclysmResetTimerTicks = 0;
  public refinedRingIcdTicks = 0;
  public linkedAwakeningLockUntil: Record<string, number> = {};
  public kunChakraWindowUntil = 0;
  public refinedRingResetCount = 0;
  public cataclysmResetCount = 0;
  public naturalGuardianSingleProcs = 0;
  public naturalGuardianStormProcs = 0;
  public naturalGuardianSingleDamageTotal = 0;
  public naturalGuardianStormDamageTotal = 0;
  public naturalGuardianSlotIcdUntil: Partial<Record<'top' | 'bottom' | 'shoulder' | 'belt' | 'shoes', number>> = {};
  public naturalGuardianFullIcdUntil = 0;
  public pendingStormWaves: PendingNaturalGuardianWave[] = [];
  private guardianSweptEvaluated = new WeakSet<Set<number>>();
  /** Optional external dark resistance source for tests/buffs (0 by default). */
  public extraPlayerDarkResist = 0;

  private nextEnemyUid = 1;
  private readonly sweepTargets = new Map<SkillHitEvent,Set<number>>();
  private nextLootId = 1;
  private reinforcements?: string[];
  private nextFloatId = 1;
  // Rolling combat input only, held in memory. Excludes loading, pauses and non-combat screens.
  private readonly recentInputs=new Uint32Array(1800);
  // Trial history shares the same ring as the input masks. A 15 s slice can
  // begin halfway through page B or on a held toggle, long after a page edge.
  private readonly recentPageState=new Uint8Array(this.recentInputs.length);
  private recordedLayout?: HotbarLayoutV36;
  private recordedTicks=0;
  recentTrial(){
    const frames=this.recentCommands();
    const start=this.recordedTicks-frames.length;
    return {
      frames, weaponRules:this.weaponRules,
      pageState:frames.map((_,i)=>this.recentPageState[(start+i)%this.recentPageState.length]!),
      hotbarLayout:this.recordedLayout && structuredClone(this.recordedLayout),
      effectiveLockedManualSkills:this.getLockedManualSkills(),
    };
  }
  recentCommands():number[] {
    const start=Math.max(0,this.recordedTicks-this.recentInputs.length);
    return Array.from({length:this.recordedTicks-start},(_,i)=>this.recentInputs[(start+i)%this.recentInputs.length]);
  }

  private preBufferedSkill: {
    skill: SkillDefinition;
    isCommand: boolean;
    discount?: CommandDiscount;
    expiresTick: number;
  } | null = null;
  public readonly actionBuffer = new ActionInputBuffer();
  public readonly skillPrimitives = new SkillPrimitiveRuntime();
  public readonly v35ClassSystems = new V35ClassSystemsRuntime();
  /** V36 (WS-4): Unified 9-class CancelGraph, Single-Source TransformBar, and 28-class Passive Tree runtimes. */
  public readonly cancelGraph = new CancelGraphRuntime();
  public readonly transformBar = new TransformBarRuntime();
  public readonly classPassives = new ClassPassivesRuntime();
  public awakeningPassivesEnabledV36 = true;
  private v36ActiveCastAbsorbsLegacyExtraHit = false;
  private v36ActiveCastAppliedPatchIds = new Set<string>();
  private v36CurrentCastWasCancel = false;
  private v36CurrentCastWasDkChain = false;
  private primitiveCastSkills = new Map<number, SkillDefinition>();
  private primitiveSuperArmorActive = false;
  private v35SuperArmorUntilTick = 0;
  /** V36 (WS-0 #4): Striker Power Fist Arena 20s super-armor window & independent 30s re-trigger ICD. */
  public stPowerFistArmorUntilTick = 0;
  public stPowerFistArmorIcdUntilTick = 0;
  private v35PrevSpaceHeld = false;
  private v35PrevSkillZHeld = false;
  private v35PrevQuickSlots: Partial<Record<string, boolean>> = {};
  private lastStepInputDown = false;
  private lastSinAspect: ReturnType<typeof sinAspect> = '贪婪';
  private doorCooldownTicks = 0;
  private screenShakeTicks = 0;
  private screenShakeIntensity = 0;

  constructor(params: {
    coreData: SimulationConfigData;
    m1Data: M1CampaignData;
    profile: PlayerCampaignProfile;
    dungeon: DungeonDefinition;
    difficulty: DungeonDifficulty;
    saveManager?: DualSlotSaveManager | null;
    seed?: number;
    resumeSnapshot?: ActiveRunSnapshot | null;
    hellMode?: boolean;
    hellTier?: HellTier;
    isFreeHellRift?: boolean;
    isDeathTower?: boolean;
    towerFloor?: number;
    towerCubes?: number;
    towerCarry?: { player: DungeonPlayerState; blessing: DeathTowerBlessing['id'] };
    isDespairTower?: boolean;
    despairFloor?: number;
    isIllusionTower?: boolean;
    illusionFloor?: number;
    isTrueAwakeningTrial?: boolean;
    isAlbertChallenge?: boolean;
    isAntonRaid?: boolean;
    antonDamageBonusPct?: number;
    isArenaMatch?: boolean;
    arenaPractice?: boolean;
    arenaTier?: number;
    isReplayPlayback?: boolean;
    weaponRules?: WeaponRules;
    chargeCrystalContract?: boolean;
    practice?:boolean;
    alreadyChargedContractRaidId?: string | null;
    clubFourStatBonus?: number;
    altExpBonusPct?: number;
    accountRosterById?: Readonly<Record<string, PlayerCampaignProfile>>;
    companionRosterSlots?: readonly CompanionRosterSlot[];
    dispatchedCharacterIds?: ReadonlySet<string>;
    /** V36 (WS-1 P0-2): Frozen initial hotbar page, manual lock set, and hotbar layout override. */
    initialHotbarPage?: 0 | 1;
    initialHotbarToggleHeld?: boolean;
    legacyV36Playback?: boolean;
    v36CombatRevision?: import('./v36Combat').CombatRevisionV36;
    effectiveLockedManualSkills?: readonly string[];
    /** Fresh entry only. Replays and existing gates supply frozen effective IDs instead. */
    requestedManualLocks?: readonly string[];
    hotbarLayoutOverride?: HotbarLayoutV36 | null;
  }) {
    this.coreData = params.coreData;
    const snap = params.resumeSnapshot ?? null;
    if (snap) {
      const {profile,dungeon} = params;
      if ((snap.characterId && snap.characterId !== profile.characterId) ||
          (!snap.characterId && profile.characterId !== 'char_arad_01') ||
          snap.dungeonId !== dungeon.id || !dungeon.rooms.some(r => r.coord === snap.currentRoomCoord) ||
          (snap.jobId && snap.jobId !== profile.jobId) || snap.difficulty !== params.difficulty) {
        throw Error('房门与当前角色、职业或地下城不匹配。');
      }
      if (profile.redeemedRunIds.includes(snap.runId) ||
          profile.pendingRewards?.some(r => r.runId === snap.runId && r.kind === 'boss_clear') ||
          (snap.checkpointGeneration !== undefined &&
            (profile.activeRun?.runId !== snap.runId || profile.activeRun.checkpointGeneration !== snap.checkpointGeneration))) {
        throw Error('该出征已结算或房门已更新。');
      }
    }
    // A resumed ranked duel starts at the entrance. Only recordings keep pre-v17 assisted duels.
    const rankedResume = snap?.mode === 'arena' && !params.isReplayPlayback;
    const resolvedWeaponRules = rankedResume
      ? CURRENT_WEAPON_RULES
      : params.weaponRules ?? snap?.weaponRules ?? (snap ? 8 : CURRENT_WEAPON_RULES);
    if (
      !Number.isInteger(resolvedWeaponRules) ||
      resolvedWeaponRules < 1 ||
      resolvedWeaponRules > MAX_SUPPORTED_WEAPON_RULES
    ) {
      throw new Error(
        `不支持的战斗规则版本 (v${String(resolvedWeaponRules)})，超出当前支持范围 (1..${MAX_SUPPORTED_WEAPON_RULES})。`
      );
    }
    this.weaponRules = resolvedWeaponRules as WeaponRules;
    this.legacyV36Playback = this.weaponRules === 36 && !!params.isReplayPlayback && !!params.legacyV36Playback;
    this.skillPrimitives.legacyV36Playback = this.legacyV36Playback;
    if (params.isReplayPlayback && params.v36CombatRevision) this.skillPrimitives.combatRevision = params.v36CombatRevision;
    this.inputParser.preciseCommands = this.weaponRules >= 36 && this.skillPrimitives.revisedCasts;
    this.classPassives.stackRevision = this.skillPrimitives.legacyV36Playback ? 0 : this.skillPrimitives.combatRevision;
    this.inputParser.legacyV36Playback = this.legacyV36Playback;
    this.v35ClassSystems.legacyV36Playback = this.legacyV36Playback;
    this.cancelGraph.legacyV36Playback = this.legacyV36Playback;
    this.isArenaPractice = !!(params.arenaPractice && params.isArenaMatch);
    this.technique=new ClassEffects(this.weaponRules>=14, this.weaponRules>=26, this.weaponRules>=36);
    this.gearCatalog = this.weaponRules < 35 ? undefined : snap ? snap.gearCatalog : this.weaponRules >= 36 ? 3 : 2;
    const catalog=catalogForRules(params.m1Data.gearPool,this.weaponRules,this.gearCatalog??1);
    this.lootGear = this.weaponRules>=19 ? catalog :
      this.weaponRules>=15 ? catalog.filter(item=>!isNewTrailPiece(item.id)) :
      catalog.filter(item =>
      !item.id.startsWith('trail_') && item.dropSource?.kind!=='honor' &&
      (this.weaponRules >= 11 || (!item.id.startsWith('relic_') && !item.id.startsWith('voyage_'))) &&
      (this.weaponRules >= 9 || !isHarborGear(item.id)));
    this.iceChance =
      params.coreData.weapons.find((w) => w.id === GLACIER_CATALOG)?.modifiers.freezeProcChance ?? 0;
    this.catalogById = new Map(params.coreData.weapons.map((w) => [w.id, w]));
    this.catalogByIdentity=new Map(params.coreData.weapons.map(w=>[weaponIdentity(w.id),w]));
    this.meteorChance =
      params.coreData.weapons.find((w) => w.id === 'unique_wpn_meteor_50')?.modifiers.meteorProcChance ?? 0;
    this.m1Data = params.m1Data;
    this.profile = hydrateProfileDefaults(this.isArenaPractice ? JSON.parse(JSON.stringify(params.profile)) : params.profile);
    this.dungeon = campaignLayout(params.dungeon,this.weaponRules);
    this.difficulty = params.difficulty;
    this.saveManager = this.isArenaPractice ? null : params.saveManager ?? null;
    this.saviorEnergy = clamp(snap?.saviorEnergy ?? 0, 0, 100);
    this.saviorLiberationTicks = clamp(snap?.saviorLiberationTicks ?? 0, 0, 20 * FIXED_FPS);
    this.hellMode = Boolean(snap?.hellMode ?? params.hellMode);
    this.hellTier = snap?.hellTier ?? params.hellTier ?? 'crimson';
    this.practice=!!params.practice;
    this.revivesUsed=snap?.revivesUsed??0;
    this.completedOrders=snap?.completedOrders??0;
    this.isFreeHellRift = Boolean(snap?.isFreeHellRift ?? params.isFreeHellRift);
    if (snap?.hellIntrusionCleared) this.hellIntrusionCleared = true;
    this.isDeathTower = Boolean(snap?.mode === 'death_tower' || params.isDeathTower);
    this.towerFloor = snap?.towerFloor ?? params.towerFloor ?? 1;
    this.towerCubes = snap?.towerCubes ?? params.towerCubes ?? 0;
    this.isDespairTower = Boolean(snap?.mode === 'despair_tower' || params.isDespairTower);
    this.despairFloor = snap?.despairFloor ?? params.despairFloor ?? 1;
    this.isIllusionTower = Boolean(snap?.mode === 'illusion_tower' || params.isIllusionTower);
    this.illusionFloor = snap?.illusionFloor ?? params.illusionFloor ?? 1;
    this.isTrueAwakeningTrial = Boolean(
      snap?.mode === 'true_awakening_trial' ||
      params.isTrueAwakeningTrial ||
      params.dungeon.id === 'trial_true_awakening_inner_demon',
    );
    this.isAlbertChallenge = Boolean(
      params.isAlbertChallenge ||
      params.dungeon.id === ALBERT_CHALLENGE_DUNGEON_ID,
    );
    this.isAntonRaid = Boolean(
      snap ? snap.mode === 'anton_raid' : params.isAntonRaid,
    );
    this.antonDamageBonusPct = snap?.antonDamageBonusPct ?? params.antonDamageBonusPct ?? 0;
    this.isArenaMatch = Boolean(snap?.mode === 'arena' || params.isArenaMatch);
    this.isReplayPlayback = Boolean(params.isReplayPlayback);
    if(this.weaponRules>=25)this.training=readTraining(this.profile);
    this.clubFourStatBonus =
      this.weaponRules >= 29 && !this.isArenaMatch
        ? Math.max(0, Math.floor(snap?.frozenClubFourStatBonus ?? params.clubFourStatBonus ?? 0))
        : 0;
    if (this.weaponRules >= 29 && !this.isArenaMatch) {
      if (snap?.frozenAltExpBonusPct !== undefined) {
        this.frozenAltExpBonusPct = Math.max(0, Math.floor(snap.frozenAltExpBonusPct));
      } else if (params.altExpBonusPct !== undefined) {
        this.frozenAltExpBonusPct = Math.max(0, Math.floor(params.altExpBonusPct));
      } else if (this.saveManager) {
        const accChars = this.saveManager.loadAccount().data?.characters ?? [];
        this.frozenAltExpBonusPct = computeAltExpBonusPct(this.profile, accChars);
      } else {
        this.frozenAltExpBonusPct = 0;
      }
    } else {
      this.frozenAltExpBonusPct = 0;
    }
    if (snap?.solvedSoloEncounterRooms) {
      for (const coord of snap.solvedSoloEncounterRooms) this.solvedSoloEncounterRooms.add(coord);
    }
    if (snap?.kageSealBrokenInRun) {
      this.kageSealBrokenInRun = true;
    }
    this.accountRosterById = params.accountRosterById;
    this.companionRosterSlots = params.companionRosterSlots;
    this.dispatchedCharacterIds = params.dispatchedCharacterIds;
    const isContractDisallowed = this.isArenaMatch || this.isArenaPractice || this.isReplayPlayback;
    const isSwapDisallowed =
      isContractDisallowed ||
      this.isDeathTower ||
      this.isDespairTower ||
      this.isIllusionTower ||
      this.isTrueAwakeningTrial ||
      this.isAlbertChallenge;
    if (this.weaponRules >= 29) {
      if (snap?.frozenContract) {
        this.frozenContract = { ...snap.frozenContract };
      } else if (this.isAntonRaid && this.profile.activeAntonRaid?.frozenContract) {
        // R17: Raid-scoped frozen contract persists on activeAntonRaid across zone switches, reloads, and preference changes!
        this.frozenContract = { ...this.profile.activeAntonRaid.frozenContract };
      } else {
        this.frozenContract = freezeCrystalContractForDeparture({
          candidate: this.profile,
          rules: this.weaponRules,
          isDisallowedMode: isContractDisallowed,
          chargeCubes: params.chargeCrystalContract ?? !isContractDisallowed,
          raidId: snap?.raidId ?? this.profile.activeAntonRaid?.raidId ?? null,
          alreadyChargedRaidId: params.alreadyChargedContractRaidId ?? null,
        });
        if (this.isAntonRaid && this.profile.activeAntonRaid) {
          this.profile.activeAntonRaid.frozenContract = { ...this.frozenContract };
        }
      }
    } else {
      const legacyElem = this.profile.crystalElement ?? null;
      this.frozenContract = {
        mode: legacyElem ?? 'off',
        active: Boolean(legacyElem),
        element: legacyElem,
        bonusPhysAtk: 0,
        bonusMagAtk: 0,
        bonusIndepAtk: 0,
      };
    }
    const resolvedSecondary =
      this.weaponRules >= 29 ? resolveRegisteredSecondaryWeapon(this.profile).weapon : null;
    this.weaponSwap = new WeaponHotSwapController({
      rules: this.weaponRules,
      isDisallowedMode: isSwapDisallowed,
      primaryWeapon: this.profile.equipped.weapon ?? null,
      secondaryWeapon: resolvedSecondary,
      resume: this.weaponRules >= 29 ? (snap?.weaponSwapSnapshot ?? null) : null,
      initialTick: snap?.elapsedTicks ?? 0,
    });
    if (this.weaponRules >= 29) {
      const initWpn = this.weaponSwap.getActiveWeapon();
      if (snap?.weaponSwapSnapshot && this.weaponSwap.allowedInThisRun) {
        const restoredSavior = this.weaponSwap.getSaviorStateForUid(initWpn?.uid);
        this.saviorEnergy = restoredSavior.energy;
        this.saviorLiberationTicks = restoredSavior.liberationTicks;
      } else if (initWpn?.uid) {
        this.weaponSwap.setSaviorStateForUid(initWpn.uid, this.saviorEnergy, this.saviorLiberationTicks);
      }
    }
    this.gearBonus=gearBonuses(equippedPieces(this.profile,this.combatWeapon,this.weaponRules),this.weaponRules>=23 && !this.isArenaMatch);
    this.specialBonuses=specialSets(this.weaponRules>=21 && !this.isArenaMatch ? this.profile : {},undefined,this.weaponRules>=22);
    this.assistActive = this.isArenaPractice || (this.profile.assistMode && (!this.isArenaMatch || this.weaponRules < 17));
    this.assisted = !!(snap?.assisted || this.assistActive);
    this.priorAssistUnknown = !!snap && (snap.priorAssistUnknown ?? (snap.assisted === undefined &&
      (!!snap.elapsedTicks || snap.clearedRoomCoords.length > 0 || snap.currentRoomCoord !== this.dungeon.rooms[0].coord)));
    this.arenaTier = snap?.arenaTier ?? params.arenaTier ?? 1;
    this.mealId=this.weaponRules>=15 && this.isArenaMatch ? null :
      snap?.mealId!==undefined ? snap.mealId : this.profile.activeMealId;
    if (!snap && this.weaponRules>=15 && !this.isArenaMatch && !this.isAlbertChallenge && !this.isReplayPlayback && this.saveManager)
      this.profile.activeMealId=null;

    this.runSeed = snap?.seed ?? params.seed ?? 20261209;
    this.lockedTrueAwakeningLink = snap?.trueAwakeningLink ?? this.profile.trueAwakeningLink ?? 'first';

    // Capture exact immutable pre-match profile snapshot for 100% bit-exact Arena replay!
    if (this.isArenaMatch && !this.isReplayPlayback) {
      const snapProfile = JSON.parse(JSON.stringify(this.profile)) as PlayerCampaignProfile;
      snapProfile.activeRun = null;
      snapProfile.journey = undefined; // Personal bests never participate in combat playback.
      snapProfile.arenaReplays = []; // avoid recursive nesting inside replay snapshots
      this.arenaInitialProfileSnapshot = snapProfile;
      if (snap && this.weaponRules>=15) {
        this.arenaResume={...snap,checkpointGeneration:undefined};
      }
    }

    this.runId = snap?.runId ?? `run_${params.dungeon.id}_${Date.now()}_${this.runSeed}_${++nextRunNumber}`;
    const raid = this.profile.activeAntonRaid;
    if (this.isAntonRaid && raid?.activeZoneId === this.dungeon.id && isAntonZoneOpen(raid,raid.activeZoneId).open) {
      if (!snap) {
        raid.activeRunId = this.runId;
        this.raidId = raid.raidId;
      } else if (snap.raidId === raid.raidId && raid.activeRunId === this.runId) {
        this.raidId = snap.raidId;
      }
      if (this.raidId) raid.activeDamageBonusPct = this.antonDamageBonusPct;
    }
    if (snap?.raidId && !this.raidId) throw Error('原攻坚已结束或分区已变化。');
    this.rng = new TriStreamRNG(this.runSeed);
    if (snap) {
      // P0-05: Restore PRE-room-spawn RNG state so enterRoom reproduces bit-exact monster spawns & CombatPRNG!
      this.rng.restore(snap.clearedRoomCoords.includes(snap.currentRoomCoord)
        ? snap.rngState : snap.preRoomRngState ?? snap.rngState);
    }

    const diffParams = DIFFICULTY_PARAMS[params.difficulty];
    this.revivesRemaining = snap
      ? snap.revivesRemaining
      : this.isArenaMatch || this.isAlbertChallenge
        ? 0 // Fair 1v1 martial duel: zero revive coins!
        : this.isDeathTower || this.isDespairTower
          ? 1 // Authentic Death / Despair Tower: max 1 revive
          : Math.min(params.profile.reviveCoins, diffParams.reviveLimit);

    this.player = this.createDungeonPlayer(snap);
    // C04: Freeze departure companion roster & effective stats once per run (and restore verbatim on checkpoint resume)!
    if (this.weaponRules >= 29) {
      if (Array.isArray(snap?.frozenCompanions)) {
        this.frozenRunCompanions = snap.frozenCompanions.map((c) => ({ ...c }));
      } else if (!snap) {
        const isFixedSpecialModeAtStart =
          this.isArenaMatch ||
          this.isDeathTower ||
          this.isDespairTower ||
          this.isIllusionTower ||
          this.isTrueAwakeningTrial ||
          this.isAlbertChallenge;
        const shouldFreezeCompanions =
          this.isAntonRaid ||
          (!isFixedSpecialModeAtStart && Boolean(this.companionRosterSlots?.length));
        if (shouldFreezeCompanions) {
          const frozenList: import('./persistence').FrozenCompanionRunSnapshot[] = [];
          if (this.companionRosterSlots?.length && this.accountRosterById) {
            const validated = validateAndFreezeCompanionRoster({
              mainCharacterId: this.profile.characterId,
              requestedSlots: this.companionRosterSlots,
              rosterById: this.accountRosterById,
              dispatchedCharacterIds: this.dispatchedCharacterIds,
            });
            for (const fc of validated.frozen) {
              frozenList.push({
                classId: fc.jobId,
                name: `${fc.displayName} · 同行副官`,
                inheritedAtk: fc.inheritedAtk,
                baseOwnerMainStat: this.computeOwnerBaseMainStatV26(fc.jobId),
                characterId: fc.sourceKind === 'account_character' ? fc.sourceId : undefined,
                weaponTemplateId: fc.weaponTemplateId,
              });
            }
          } else if (this.isAntonRaid) {
            const assists = (this.profile.explorerAssists ?? []).slice(0, 2);
            const wpnAtk =
              (this.combatWeapon?.physAtk ?? 120) *
              (1 + getReinforceAtkBonusPct(this.combatWeapon?.reinforceLevel ?? 0) / 100);
            for (const cid of assists) {
              const meta = JOB_LABELS_CN[cid];
              frozenList.push({
                classId: cid,
                name: `${meta.base} · 同行副官`,
                inheritedAtk: Math.round(Math.max(400, wpnAtk * 1.35 + this.profile.level * 22)),
                baseOwnerMainStat: this.computeOwnerBaseMainStatV26(cid),
              });
            }
          }
          this.frozenRunCompanions = frozenList;
        } else {
          this.frozenRunCompanions = [];
        }
      }
    }
    if (!snap && this.isDeathTower && params.towerCarry) {
      const {player,blessing} = params.towerCarry;
      this.player.hp = Math.min(this.player.maxHp, player.hp);
      this.player.mp = Math.min(this.player.maxMp, player.mp);
      this.player.fairyAttackBonusPct = player.fairyAttackBonusPct;
      this.player.fairyCdReductionPct = player.fairyCdReductionPct;
      this.player.fairySpeedBonusPct = player.fairySpeedBonusPct;
      this.applyTowerBlessing(blessing);
    }
    this.currentRoomCoord = snap ? snap.currentRoomCoord : params.dungeon.rooms[0].coord;
    if (snap) {
      for (const c of snap.clearedRoomCoords) this.clearedRoomCoords.add(c);
      this.maxCombo = snap.maxCombo;
      this.counterCount = snap.counterCount;
      this.backAttackCount = snap.backAttackCount;
      this.groggyBreaks = snap.groggyBreaks;
      this.hitsTaken = snap.hitsTaken;
      this.collectedGold = snap.collectedGold;
      this.collectedCoals = snap.collectedCoals;
      this.collectedGear = [...snap.collectedGear];
      // collectedGear is a combat summary, never proof of present ownership.
      this.nextLootId = snap.nextLootId ?? 1;
      this.puzzleSolvedBonus = snap.puzzleSolvedBonus ?? false;
      for (const coord of snap.collectedFairies ?? []) this.collectedFairies.add(coord);
      this.mindStimulantTicks = snap.mindStimulantTicks ?? 0;
      this.superArmorPotionTicks = snap.superArmorPotionTicks ?? 0;
      this.supportDollCooldownTicks = snap.supportDollCooldownTicks ?? 0;
      this.explorerAssistCooldownTicks = snap.explorerAssistCooldownTicks ?? 0;
      this.tick = snap.elapsedTicks ?? 0;
      if (this.weaponRules >= 26) {
        this.cataclysmResetTimerTicks = snap.cataclysmResetTimerTicks ?? 0;
        this.refinedRingIcdTicks = snap.refinedRingIcdTicks ?? 0;
        this.linkedAwakeningLockUntil = snap.linkedAwakeningLockUntil
          ? { ...snap.linkedAwakeningLockUntil }
          : {};
      }
      if (this.weaponRules >= 27) {
        this.professionActions.restoreCrossRoomState(snap.professionCrossRoomState, this.tick);
      }
      if (this.weaponRules >= 35) {
        this.worldToyCooldownTicks = snap.worldToyCooldownTicks ?? 0;
      }
      if (this.weaponRules >= 36) {
        this.stPowerFistArmorUntilTick = snap.stPowerFistArmorUntilTick ?? 0;
        this.stPowerFistArmorIcdUntilTick = snap.stPowerFistArmorIcdUntilTick ?? 0;
        this.activeHotbarPage = snap.activeHotbarPage ?? params.initialHotbarPage ?? 0;
        this.prevHotbarPageToggle = Boolean(snap.prevHotbarPageToggle);
        this.roomHealUsedHp = snap.roomHealUsedHp ?? 0;
        this.roomShieldAbsorbedHp = snap.roomShieldAbsorbedHp ?? 0;
        this.lifeFountainUsedInRun = snap.lifeFountainUsedInRun ?? 0;
        if (snap.v36RuntimeCrossRoom && typeof snap.v36RuntimeCrossRoom === 'object') {
          const payload = snap.v36RuntimeCrossRoom as NonNullable<typeof this.pendingV36CrossRoomResume>;
          this.pendingV36CrossRoomResume = JSON.parse(JSON.stringify(payload));
          if (typeof payload.roomGeneration === 'number' && payload.roomGeneration >= 1) {
            this.roomGeneration = Math.max(0, (payload.roomGeneration | 0) - 1);
          }
          if (typeof payload.preRoomNextEnemyUid === 'number' && payload.preRoomNextEnemyUid >= 1) {
            this.nextEnemyUid = payload.preRoomNextEnemyUid | 0;
          }
          if (typeof payload.totalDamageDealt === 'number') {
            this.totalDamageDealt = payload.totalDamageDealt;
          }
          if (payload.playerFacing === 1 || payload.playerFacing === -1) {
            this.player.facing = payload.playerFacing;
          }
          if (typeof payload.playerComboCount === 'number') {
            this.player.comboCount = payload.playerComboCount;
          }
          if(this.skillPrimitives.revisedCasts && Number.isFinite(payload.playerProtectionTicks)){
            this.player.invulnTicks=clamp(Math.trunc(payload.playerProtectionTicks!),0,300);
          }
          if (typeof payload.playerComboTimerTicks === 'number') {
            this.player.comboTimerTicks = payload.playerComboTimerTicks;
          }
          if (typeof payload.nextAffixHazardId === 'number' && payload.nextAffixHazardId >= 1) {
            this.nextAffixHazardId = payload.nextAffixHazardId | 0;
          }
          if (typeof payload.attackCycleCounter === 'number') {
            this.attackCycleCounter = payload.attackCycleCounter | 0;
          }
          if (typeof payload.nextRobotId === 'number' && payload.nextRobotId >= 1) {
            this.nextRobotId = payload.nextRobotId | 0;
          }
        }
      }
    } else if (this.weaponRules >= 36) {
      this.activeHotbarPage = params.initialHotbarPage ?? 0;
      this.prevHotbarPageToggle = Boolean(params.initialHotbarToggleHeld);
    }
    if (this.weaponRules >= 36) {
      this.cancelGraph.initPoolsForJob(this.profile.jobId);
      if (this.profile.jobId === 'dark_knight') {
        this.cancelGraph.configureDarkKnightChains(getDarkKnightChainsForPreset(this.profile));
        this.v36DarkKnightChainBindings = this.cancelGraph.getActiveDarkKnightChainBindings('dark_knight');
      }
      this.v36KunoichiSecondAwakening = this.classPassives.hasKunoichiAutoFullSeal(
        this.profile.jobId,
        this.profile.awakeningTier ?? 0,
        this.weaponRules,
        this.awakeningPassivesEnabledV36,
      );
    }
    if (this.weaponRules >= 36) {
      this.v36InitialHotbarPage = this.activeHotbarPage;
      if (params.hotbarLayoutOverride) {
        this.v36HotbarLayoutOverride = structuredClone(params.hotbarLayoutOverride);
      }
      if (params.effectiveLockedManualSkills !== undefined) {
        this.lockedManualSkills = new Set(
          normalizeLockedManualSkills(params.effectiveLockedManualSkills).map(normalizeLockedManualSkillId),
        );
      } else if (snap?.effectiveLockedManualSkills !== undefined) {
        this.lockedManualSkills = new Set(
          normalizeLockedManualSkills(snap.effectiveLockedManualSkills).map(normalizeLockedManualSkillId),
        );
        this.v36ManualLocksFrozenFromSnap = true;
      } else if (!snap && !this.isReplayPlayback && params.requestedManualLocks?.length) {
        this.lockedManualSkills = new Set(this.resolveManualLockPreferences(params.requestedManualLocks));
      }
      if (this.isArenaMatch && this.isReplayPlayback) {
        this.v36ArenaLocksFrozen = true;
      }
      if (this.isArenaMatch && !this.isReplayPlayback) {
        const snapResolved = this.getActiveHotbarSlotsV36().resolvedLayout;
        this.v36FrozenHotbarLayout = {
          layoutVersion: 1,
          pageA: { ...snapResolved.pageA },
          pageB: { ...snapResolved.pageB },
          followActiveOptions:
            (this.v36HotbarLayoutOverride ??
              this.profile.hotbarPages?.[this.profile.jobId]?.[this.profile.activeSkillPresetIndex ?? 0])
              ?.followActiveOptions ?? true,
        };
      }
    }
    if(!snap&&!this.isArenaMatch&&this.profile.jobId==='nen_master'&&this.getAvailableSkills().some(s=>s.id==='nen_master_w'))
      this.technique.enterTiger(this.player);
    this.enterRoom(this.currentRoomCoord, snap?.enteredFrom ?? 'west', Boolean(snap));
    // Mark an assisted resume even when the player leaves before reaching the next door.
    if (snap && !this.isArenaMatch && this.assisted && !snap.assisted && this.saveManager && !this.isReplayPlayback) {
      this.commitProgress(() => this.saveManager!.saveRoomGateLinked(this.profile,
        {...snap, assisted:true, priorAssistUnknown:this.priorAssistUnknown}));
    }
  }

  private hasAccessory(id:string) {
    const other=this.profile.extendedEquipped;
    return this.profile.equipped.accessory?.templateId===id ||
      (this.weaponRules>=15 && (other?.necklace?.templateId===id || other?.ring?.templateId===id));
  }

  private createDungeonPlayer(snap: ActiveRunSnapshot | null): DungeonPlayerState {
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const armorHp = this.weaponRules >= 9
      ? wornStats(equippedPieces(this.profile, this.combatWeapon, this.weaponRules),this.gearBonus,this.specialBonuses).hp
      : (this.profile.equipped.armor?.hpBonus ?? 0) + this.gearBonus.hp + this.specialBonuses.hp;
    const mealHpMult = meal?.hpPctBonus ? 1 + meal.hpPctBonus / 100 : 1.0;
    const mastery = this.getArmorMastery();
    const masteryHpMult = mastery && mastery.maxHpPct > 0 ? 1 + mastery.maxHpPct / 100 : 1.0;
    const maxHp = Math.round(
      (baseMaxHpForLevel(this.profile.level) + armorHp) *
        mealHpMult *
        masteryHpMult,
    );
    const maxMp = baseMaxMpForLevel(this.profile.level);

    return {
      x: 160,
      y: 390,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: 1,
      // P0-05 / G8-Dhp: Preserve EXACT snap.playerHp on room-gate cold resume (no phantom +35% heal!)
      hp: snap ? Math.max(1, Math.min(maxHp, snap.playerHp)) : maxHp,
      maxHp,
      mp: snap ? Math.max(0, Math.min(maxMp, snap.playerMp)) : maxMp,
      maxMp,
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
      cooldowns: snap?.cooldowns ? { ...snap.cooldowns } : {},
      buffs: snap?.buffs
        ? snap.buffs.map((b) => ({
            id: b.id,
            name: b.name,
            remainingTicks: b.remainingTicks,
            strBonus: b.strBonus ?? 0,
            ...(b.intBonus !== undefined ? { intBonus: b.intBonus } : {}),
            ...(b.critDmgPct !== undefined ? { critDmgPct: b.critDmgPct } : {}),
            ...(b.damageReductionPct !== undefined ? { damageReductionPct: b.damageReductionPct } : {}),
            ...(b.silverRounds !== undefined ? { silverRounds:b.silverRounds } : {}),
            attackSpeedPct: b.speedBonusPct,
            moveSpeedPct: b.moveSpeedPct ?? b.speedBonusPct,
            skillAttackPct: b.atkBonusPct,
            physCritPct: b.critBonusPct,
            ...(b.magCritPct !== undefined ? { magCritPct: b.magCritPct } : {}),
            bleedingTargetBonusPct: b.bleedingTargetBonusPct ?? 0,
            ...(b.statusTargetBonusPct ? { statusTargetBonusPct: { ...b.statusTargetBonusPct } } : {}),
          }))
        : [],
      fairyAttackBonusPct: snap?.fairyAttackBonusPct ?? 0,
      fairyCdReductionPct: snap?.fairyCdReductionPct ?? 0,
      fairySpeedBonusPct: snap?.fairySpeedBonusPct ?? 0,
      comboCount: 0,
      comboTimerTicks: 0,
      activeHitboxes: [],
      statuses: [],
      height: PLAYER_STAND_HEIGHT,
    };
  }

  /** Bit-exact raw-u32 FNV-1a state hash for Arena 60Hz/144Hz replay verification (fixes P2-01!). */
  public computeArenaStateHash(legacyV26PreQ12 = false): string {
    const p = this.player;
    const rngState = this.rng.snapshot();
    const words: number[] = [
      this.tick >>> 0,
      Math.round(p.x * 1_000_000) | 0,
      Math.round(p.y * 1_000_000) | 0,
      Math.round(p.z * 1_000_000) | 0,
      p.hp | 0,
      p.mp | 0,
      p.hitstopTicks | 0,
      this.totalDamageDealt | 0,
      this.maxCombo | 0,
      this.enemies.length >>> 0,
      rngState.combat >>> 0,
      rngState.loot >>> 0,
    ];
    for (const k of Object.keys(p.cooldowns).sort()) {
      const rem = p.cooldowns[k] ?? 0;
      if (rem > 0) words.push(rem >>> 0);
    }
    for (const e of this.enemies) {
      words.push(
        e.hp | 0,
        Math.round(e.x * 1_000_000) | 0,
        Math.round(e.y * 1_000_000) | 0,
        Math.round(e.vz * 10_000) | 0,
        e.toughness.current | 0,
      );
      if (e.thunderCast) {
        words.push(e.uid, e.aiTick, Number(e.thunderCast.locked),
          Math.round(e.thunderCast.x * 1_000_000), Math.round(e.thunderCast.y * 1_000_000));
      }
      if (e.frostLane) {
        const b = e.frostLane.bounds;
        words.push(e.uid, e.aiTick, ...[b.xMin,b.xMax,b.yMin,b.yMax].map(n=>Math.round(n*1_000_000)));
      }
    }
    appendTempestHash(words,p.tempestRoute);
    if(this.weaponRules>=16)this.voyageCharge.appendHash(words, this.weaponRules);
    if(p.activeSkill&&(p.tempestRoute||p.activeSkill.timeline.hits[0]?.vfxType===FIST_CHARGE)){
      for(const [hit,uids] of this.sweepTargets)words.push(p.activeSkill.timeline.hits.indexOf(hit),uids.size,...uids);
    }
    // F06: Strictly under weaponRules >= 26, include all v26 next-tick state in deterministic hash
    // (preserves v25 and earlier historical hashes 100% bit-identical!).
    if (this.weaponRules >= 26) {
      const pushStr = (s: string) => {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < s.length; i++) {
          h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
        }
        words.push(h >>> 0);
      };
      const pushStatuses = (list?: readonly ActiveStatusInstance[]) => {
        const arr = list ?? [];
        words.push(arr.length >>> 0);
        for (const st of arr) {
          pushStr(st.type);
          if (legacyV26PreQ12 && this.weaponRules === 26) {
            words.push(st.remainingTicks | 0, st.tickTimer | 0, st.stacks | 0, st.remainingTriggers | 0);
          } else {
            words.push(
              st.remainingTicks | 0,
              st.tickTimer | 0,
              st.stacks | 0,
              st.remainingTriggers | 0,
              Math.round(st.damagePerTick) | 0,
              st.inflictedTick ?? -1,
            );
            pushStr(st.sourceElem ?? '');
          }
        }
      };
      // Player v26 protection, invuln, quick rebound, and statuses
      words.push(
        p.invulnTicks | 0,
        p.quickReboundTicks | 0,
        p.airComboDamage ?? 0,
        p.standingComboDamage ?? 0,
        p.airHitsAfterCap ?? 0,
        p.forcedKnockdownActive ? 1 : 0,
        p.floatingImmunityTicks ?? 0,
      );
      pushStatuses(p.statuses);
      // Warp-grab lock state
      if (this.warpGrabLock) {
        words.push(
          1,
          this.warpGrabLock.targetUid | 0,
          this.warpGrabLock.castTick | 0,
          this.warpGrabLock.consumed ? 1 : 0,
        );
      } else {
        words.push(0);
      }
      // Pending 30-tick berserk pushes (fixed sorted order)
      const pushes = [...this.pendingBerserkPushes].sort(
        (a, b) => a.sourceUid - b.sourceUid || a.createdTick - b.createdTick,
      );
      words.push(pushes.length >>> 0);
      for (const pb of pushes) {
        words.push(pb.sourceUid | 0, pb.remainingTicks | 0, pb.createdTick | 0, pb.radiusPx | 0, pb.pushDistancePx | 0);
      }
      // Per-enemy v26 combat state
      for (const e of this.enemies) {
        words.push(
          e.uid | 0,
          e.invulnTicks | 0,
          e.berserkTelegraphTicks ?? 0,
          e.lastHitstunByPlayerTick ?? -1,
          e.airComboDamage ?? 0,
          e.standingComboDamage ?? 0,
          e.airHitsAfterCap ?? 0,
          e.forcedKnockdownActive ? 1 : 0,
          e.floatingImmunityTicks ?? 0,
          e.quickReboundTicks ?? 0,
          e.aiSlowedWindup ? 1 : 0,
        );
        pushStatuses(e.statuses);
      }
      if (legacyV26PreQ12 && this.weaponRules === 26) {
        // H01: Exact pre-Q12 (7272d0f) v26 trailing word layout for historical tape verification.
        words.push(
          this.cataclysmResetTimerTicks | 0,
          this.refinedRingIcdTicks | 0,
          this.kunChakraWindowUntil | 0,
          this.activeAffixHazards.length >>> 0,
          this.explosiveCorpseBombs.length >>> 0,
          this.pendingStormWaves.length >>> 0,
        );
      } else {
        // v26 equipment/affix runtime clocks & active/queued hazard details (Q12)
        words.push(
          this.cataclysmResetTimerTicks | 0,
          this.refinedRingIcdTicks | 0,
          this.kunChakraWindowUntil | 0,
        );
        words.push(this.activeAffixHazards.length >>> 0);
        for (const h of this.activeAffixHazards) {
          pushStr(h.kind);
          pushStr(h.phase);
          words.push(
            h.id | 0,
            h.sourceUid | 0,
            Math.round(h.x * 1_000) | 0,
            Math.round(h.y * 1_000) | 0,
            h.remainingTicks | 0,
            h.damage | 0,
            h.consumesToken ? 1 : 0,
          );
        }
        words.push(this.explosiveCorpseBombs.length >>> 0);
        for (const b of this.explosiveCorpseBombs) {
          words.push(
            b.id | 0,
            b.sourceUid | 0,
            Math.round(b.x * 1_000) | 0,
            Math.round(b.y * 1_000) | 0,
            b.remainingTicks | 0,
            b.playerDamage | 0,
            b.pushed ? 1 : 0,
          );
        }
        words.push(this.pendingExplosiveBombs.length >>> 0);
        for (const b of this.pendingExplosiveBombs) {
          words.push(
            b.id | 0,
            b.sourceUid | 0,
            Math.round(b.x * 1_000) | 0,
            Math.round(b.y * 1_000) | 0,
            b.remainingTicks | 0,
            b.playerDamage | 0,
          );
        }
        words.push(this.pendingStormWaves.length >>> 0);
        for (const w of this.pendingStormWaves) {
          pushStr(w.element);
          pushStr(w.effectiveElement ?? '');
          words.push(w.executeTick | 0, Math.round(w.preDefMain) | 0);
        }
        const ccKeys = Object.keys(this.playerCcImmunityUntil).sort();
        words.push(ccKeys.length >>> 0);
        for (const k of ccKeys) {
          const until = this.playerCcImmunityUntil[k as import('./types').StatusType] ?? 0;
          if (until > 0) {
            pushStr(k);
            words.push(until | 0);
          }
        }
      }
    }
    if (this.weaponRules >= 27) {
      this.professionActions.appendHash(words);
      words.push(this.legacySummonedRobots.length >>> 0);
      for (const b of this.legacySummonedRobots) {
        words.push(
          b.id | 0,
          (b.droneForm ?? 1) | 0,
          b.remainingTicks | 0,
          b.fireCooldownTicks | 0,
          b.damageValue | 0,
        );
      }
    }
    if (this.weaponRules >= 28) {
      words.push(
        this.roomGeometry.worldWidth | 0,
        Math.round(this.logicalViewport.left) | 0,
        this.roomGeneration | 0,
        this.threatLedger.activeCount() | 0,
      );
      if (this.soloEncounter) {
        const eh = this.soloEncounter.snapshotHashWords();
        words.push(eh.attempt | 0, eh.stage | 0, eh.remainingTicks | 0, eh.progress | 0, (eh.solved ? 1 : 0) | ((eh.rewarded ? 1 : 0) << 1));
      }
      words.push(this.tacticalWheel.activeOrder ? this.tacticalWheel.activeOrder.expiresTick | 0 : 0);
    }
    if (this.weaponRules >= 29) {
      words.push(
        this.weaponSwap.activeIndex | 0,
        this.weaponSwap.getRemainingCooldownTicks(this.tick) | 0,
        this.frozenContract.active ? 1 : 0,
        this.frozenContract.bonusPhysAtk | 0,
        this.frozenContract.bonusIndepAtk | 0,
      );
      // F12: Include upcoming-divergence encounter & tactical wheel states under v29 (preserves <=v28 hashes bit-exact!)
      const hashStr29 = (s: string) => {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
        words.push(h >>> 0);
      };
      if (this.soloEncounter) {
        words.push(...this.soloEncounter.snapshotDetailedV29Words());
      } else {
        words.push(0);
      }
      if (this.togEncounter) {
        words.push(1, this.togEncounter.cycleTicks | 0, this.togEncounter.absorbedUntilTick | 0);
        hashStr29(this.togEncounter.absorbedElement ?? '');
        hashStr29(this.togEncounter.temporaryNeutralMark ?? '');
        words.push(this.togEncounter.orbs.length >>> 0);
        for (const o of this.togEncounter.orbs) {
          words.push((o.alive ? 1 : 0) | ((o.absorbed ? 1 : 0) << 1), Math.round(o.x * 100) | 0, Math.round(o.y * 100) | 0);
          hashStr29(o.id);
        }
      } else {
        words.push(0);
      }
      if (this.egeneEncounter) {
        words.push(
          1,
          this.egeneEncounter.phaseTicks | 0,
          this.egeneEncounter.chargeDir | 0,
          this.egeneEncounter.groggyRemainingTicks | 0,
        );
        hashStr29(this.egeneEncounter.phase);
      } else {
        words.push(0);
      }
      if (this.matekaEncounter) {
        words.push(
          1,
          this.matekaEncounter.phaseTicks | 0,
          this.matekaEncounter.whiteFlashTicks | 0,
          this.matekaEncounter.kneelRemainingTicks | 0,
          this.matekaEncounter.activeElite?.uid ?? 0,
          this.matekaEncounter.defeatedChars.length >>> 0,
        );
        hashStr29(this.matekaEncounter.phase);
        hashStr29(this.matekaEncounter.currentOrb?.char ?? '');
      } else {
        words.push(0);
      }
      if (this.regionalEnv) {
        words.push(
          1,
          this.regionalEnv.destroyed ? 1 : 0,
          this.regionalEnv.objectHp | 0,
          Math.round(this.regionalEnv.chillMeter * 100) | 0,
          this.regionalEnv.mechMounted ? 1 : 0,
          this.regionalEnv.cocoonTicksRemaining | 0,
          this.regionalEnv.crateHp | 0,
        );
      } else {
        words.push(0);
      }
      words.push(
        this.tacticalWheel.wheelOpen ? 1 : 0,
        this.tacticalWheel.shieldUntilTick | 0,
        this.tacticalWheel.activeOrder?.targetUid ?? 0,
        this.tacticalWheel.activeOrder?.expiresTick ?? 0,
      );
      hashStr29(this.tacticalWheel.activeOrder?.kind ?? '');
    }
    // V34 (A-6): Append V34-only state WITHOUT duplicating v26 player statuses or playerCcImmunityUntil!
    if (this.weaponRules >= 34) {
      const hashStr34Value = (s: string): number => {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
        return h >>> 0;
      };
      const hashStr34 = (s: string) => {
        words.push(hashStr34Value(s));
      };
      words.push(
        this.prevPlayerDirMask | 0,
        this.playerLastShatterTick ?? -1,
        this.statusCleanseImmunityUntil | 0,
        // V34 (WS-B): basic actions, input buffer, air/backstep/slide, combo, quick rebound CD, guard & OTG
        hashStr34Value(p.state),
        Math.round(p.height * 100) | 0,
        (p.backstep ?? 0) | 0,
        (p.backstepTicks ?? 0) | 0,
        p.backstepCutUsed ? 1 : 0,
        (p.backstepCdTicks ?? 0) | 0,
        (p.landingRecoveryTicks ?? 0) | 0,
        p.landingRecoveryFromBackstep ? 1 : 0,
        (p.dashGraceTicks ?? 0) | 0,
        Math.round((p.dashSlideVx ?? 0) * 100) | 0,
        (p.airAttackCount ?? 0) | 0,
        (p.airHoverUsed ?? 0) | 0,
        p.airZUsed ? 1 : 0,
        Math.round((p.airZStartZ ?? 0) * 100) | 0,
        (p.airZStompCount ?? 0) | 0,
        (p.basicComboStep ?? 0) | 0,
        (p.basicComboResetTick ?? -1) | 0,
        (p.quickReboundCdTicks ?? 0) | 0,
        p.quickReboundRecoveryTicks | 0,
        (p.guardTicks ?? 0) | 0,
        (p.guardRecoveryTicks ?? 0) | 0,
        (p.guardBlockStunTicks ?? 0) | 0,
        p.guardRequiresRelease ? 1 : 0,
        (p.lastParryTick ?? -1) | 0,
        (p.parryCounterUntilTick ?? -1) | 0,
      );
      this.inputParser.appendHashV34(words);
      this.actionBuffer.appendHash(words);
      const pSt = p.statuses ?? [];
      words.push(pSt.length >>> 0);
      for (const st of pSt) {
        words.push(
          st.frozenAtTick ?? -1,
          st.frozenFacing ?? 0,
          st.freezeHitCount ?? 0,
          st.freezeBreakThreshold ?? 0,
        );
        hashStr34(st.frozenSourceState ?? '');
        words.push(statusSourceWord(st.sourceLabel,hashStr34Value));
      }
      const onceKeys34 = [...this.castStatusOnceTargets].sort();
      words.push(onceKeys34.length >>> 0);
      for (const ok of onceKeys34) hashStr34(ok);
      words.push(this.enemies.length >>> 0);
      for (const e of this.enemies) {
        words.push(
          e.uid | 0,
          e.airJuggleHits ?? 0,
          e.lastShatterTick ?? -1,
          e.otgHitCount ?? 0,
          e.otgBounceCount ?? 0,
          e.otgDamageTaken ?? 0,
          e.totalAirHits ?? 0,
          e.statuses.length >>> 0,
        );
        for (const st of e.statuses) {
          words.push(
            st.frozenAtTick ?? -1,
            st.frozenFacing ?? 0,
            st.freezeHitCount ?? 0,
            st.freezeBreakThreshold ?? 0,
          );
          hashStr34(st.frozenSourceState ?? '');
          words.push(statusSourceWord(st.sourceLabel,hashStr34Value));
        }
        appendEnemyStatusV34HashWords(
          words,
          hashStr34Value,
          e.statusBuildup,
          e.ccDiminish,
          e.aiConfusedWhiff,
        );
      }
      this.skillPrimitives.appendHash(words);
    }
    if (this.weaponRules >= 35) {
      const monkOrd = p.monkStance === 'ducking' ? 1 : p.monkStance === 'swaying' ? 2 : 0;
      const pendingMonkOrd = p.pendingMonkStance === 'ducking' ? 1 : p.pendingMonkStance === 'swaying' ? 2 : 0;
      words.push(
        (p.leapBuffTicks ?? 0) | 0,
        (p.leapCooldownTicks ?? 0) | 0,
        monkOrd | 0,
        (p.monkStanceTicks ?? 0) | 0,
        pendingMonkOrd | 0,
        (this.profile.consumables.worldToy ?? 0) | 0,
        this.worldToyCooldownTicks | 0,
        Math.max(0, this.v35SuperArmorUntilTick - this.tick) | 0,
        (p.downedBounceTick ?? -1) | 0,
      );
      this.v35ClassSystems.appendHash(words, this.weaponRules);
    }
    if (this.weaponRules >= 36) {
      const hashStr36 = (s: string): number => {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
        return h >>> 0;
      };
      words.push(
        this.stPowerFistArmorUntilTick | 0,
        this.stPowerFistArmorIcdUntilTick | 0,
      );
      for (const b of p.buffs) {
        if (b.silverRounds !== undefined) words.push(0x51A7, b.silverRounds);
        words.push((b.intBonus ?? 0) | 0, (b.magCritPct ?? 0) | 0);
        const stEntries = b.statusTargetBonusPct
          ? Object.entries(b.statusTargetBonusPct).sort(([ka], [kb]) => ka.localeCompare(kb))
          : [];
        words.push(stEntries.length >>> 0);
        for (const [sk, sv] of stEntries) {
          words.push(hashStr36(sk), Math.round((sv ?? 0) * 100) | 0);
        }
      }
      const sortedLockedV36 = [...this.lockedManualSkills].sort();
      words.push(
        this.activeHotbarPage | 0,
        this.prevHotbarPageToggle ? 1 : 0,
        sortedLockedV36.length >>> 0,
      );
      for (const lid of sortedLockedV36) {
        words.push(hashStr36(lid));
      }
      // WS-2 §5.3: Symmetric V36 state hash words (SkillPrimitiveRuntime V36 delta, AirCast, transformCooldowns, heal/shield/fountain)
      this.skillPrimitives.appendHashV36(words, this.tick);
      const airCountKeys = Object.keys(this.v36AirCastCounts).sort();
      words.push(
        this.v36AirHoverRemainingTicks | 0,
        Math.round(this.v36AirHoverGravityMult * 1000) | 0,
        airCountKeys.length >>> 0,
      );
      for (const ak of airCountKeys) {
        words.push(hashStr36(ak), (this.v36AirCastCounts[ak] ?? 0) | 0);
      }
      const tfCdKeys = Object.keys(this.v36TransformCooldowns).sort();
      words.push(tfCdKeys.length >>> 0);
      for (const tk of tfCdKeys) {
        words.push(hashStr36(tk), (this.v36TransformCooldowns[tk] ?? 0) | 0);
      }
      words.push(
        this.roomHealUsedHp | 0,
        this.roomShieldAbsorbedHp | 0,
        this.lifeFountainUsedInRun | 0,
        this.v36VoyageSupportAuraUntilTick | 0,
        this.v36VoyageGuaranteedCritUntilTick | 0,
      );
      // WS-4: Unified CancelGraph, Single-Source TransformBar, and ClassPassives deterministic state hash
      this.cancelGraph.appendHash(words, this.weaponRules);
      this.transformBar.appendHash(words, p.buffs, this.weaponRules);
      this.classPassives.appendHash(words, this.weaponRules);
    }
    return fnv1aHashRawU32(words);
  }

  public resolveGeometryMode(): RoomGeometryMode {
    if (this.isArenaMatch) return 'arena';
    if (this.isDeathTower || this.isDespairTower || this.isIllusionTower) return 'tower';
    if (this.isTrueAwakeningTrial) return 'trial';
    if (this.isAlbertChallenge) return 'albert';
    if (this.isAntonRaid || this.dungeon.region === 'anton_raid') return 'anton_raid';
    if (this.dungeon.region === 'otherverse') return 'otherverse';
    if (this.dungeon.region === 'ancient' || this.dungeon.region === 'true_ancient') return 'ancient';
    return 'campaign';
  }

  public refreshLogicalViewport(): LogicalViewport {
    this.logicalViewport = this.roomGeometry.logicalViewport(this.player.x);
    return this.logicalViewport;
  }

  public getCurrentRoomDef(): DungeonRoomDef {
    return this.dungeon.rooms.find((r) => r.coord === this.currentRoomCoord) ?? this.dungeon.rooms[0];
  }

  private airUsed=false;
  public getAvailableSkills(): SkillDefinition[] {
    const list = openingSkills(this.profile.jobId,this.profile.level,this.unlockedSkills(),this.m1Data.novicePack.skills,this.weaponRules);
    if (this.weaponRules >= 36 && !this.legacyV36Playback && this.profile.jobId === 'slayer_novice') {
      return applyCommandBindingsV36(list,this.profile.jobId,this.profile.commandBindings,this.weaponRules);
    }
    return list;
  }

  /** F11 / WS-1 P0-4 / WS-4 §3.2: Shared steal-skill rule. Under rules <= 35 replaces D/F; under rules >= 36 appends ALL 1-2 learned steal skills as standalone skillOrigin:'steal' without overwriting D/F! */
  private applyStealSkillToList(skills: SkillDefinition[]): SkillDefinition[] {
    if (this.weaponRules < 27 || this.profile.jobId === 'slayer_novice') return skills;
    if (this.weaponRules >= 36) {
      const standalone = resolveStandaloneStealSkillsV36(this.profile, this.coreData, {
        weaponRules: this.weaponRules,
        isArenaMatch: this.isArenaMatch,
      });
      if (standalone.skills.length === 0) return skills;
      const existingIds = new Set(skills.map((s) => s.id));
      const toAppend = standalone.skills.filter((s) => !existingIds.has(s.id));
      if (toAppend.length === 0) return skills;
      return applyCommandBindingsV36(
        [...skills, ...toAppend],
        this.profile.jobId,
        this.profile.commandBindings,
        this.weaponRules,
      );
    }
    const steal = resolveStealRuntimeSkill(this.profile, this.coreData, {
      weaponRules: this.weaponRules,
      isArenaMatch: this.isArenaMatch,
    });
    if (steal.skill && steal.slot) {
      const idx = skills.findIndex((s) => s.slotKey === steal.slot);
      if (idx >= 0) {
        const copy = [...skills];
        copy[idx] = {
          ...steal.skill,
          command: [...skills[idx]!.command],
        };
        return copy;
      }
    }
    return skills;
  }

  /** Readonly full class skill list (including locked skills) for 2x6 HUD slot classification. */
  public getAllClassSkills(): SkillDefinition[] {
    if (this.profile.jobId === 'slayer_novice') {
      return this.weaponRules >= 36
        ? [...getVisibleSkillCatalog('slayer_novice', this.weaponRules, { m1Data: this.m1Data })]
        : this.m1Data.novicePack.skills;
    }
    const pack = resolveVoyagePackForRules(this.coreData.classPacks[this.profile.jobId], this.weaponRules);
    const tier = this.profile.awakeningTier ?? 0;
    const realLevel = this.profile.level;
    const selected = this.profile.selectedTechniques?.filter((id) => {
      if (this.weaponRules >= 18 && formById.has(id)) return true;
      const entry = optionById.get(id);
      return entry && entry.level <= realLevel && (entry.level < 50 || tier >= 1);
    });
    const ext = this.weaponRules >= 36 ? this.coreData.v36SkillExtensions?.[this.profile.jobId] : undefined;
    const list = selectedSkills(pack, selected, this.weaponRules, this.profile.commandBindings, ext, this.skillPrimitives.updatedSkills);
    return this.applyStealSkillToList(list);
  }

  public get stealSkillBlockedReason(): string | null {
    if (this.weaponRules < 27) return null;
    if (this.weaponRules >= 36) {
      return resolveStandaloneStealSkillsV36(this.profile, this.coreData, {
        weaponRules: this.weaponRules,
        isArenaMatch: this.isArenaMatch,
      }).blockedReason;
    }
    return resolveStealRuntimeSkill(this.profile, this.coreData, {
      weaponRules: this.weaponRules,
      isArenaMatch: this.isArenaMatch,
    }).blockedReason;
  }

  private unlockedSkills():SkillDefinition[] {
    const activePreset = this.profile.skillPresets?.[this.profile.activeSkillPresetIndex ?? 0];
    if (this.profile.jobId === 'slayer_novice') {
      const noviceList =
        this.weaponRules >= 36
          ? getVisibleSkillCatalog('slayer_novice', this.weaponRules, { m1Data: this.m1Data })
          : this.m1Data.novicePack.skills;
      return noviceList.filter(
        (s) =>
          s.unlockLevel <= this.profile.level &&
          (this.weaponRules < 36 || isSkillCastableBySpV36(activePreset, s, this.weaponRules)),
      );
    }
    const pack = resolveVoyagePackForRules(this.coreData.classPacks[this.profile.jobId], this.weaponRules);
    const tier = this.profile.awakeningTier ?? 0;
    // P0-10 Invariant: Strictly respect real character level in campaign (no artificial Lv.35 floor!)
    const realLevel = this.profile.level;
    const selected=this.profile.selectedTechniques?.filter(id=>{
      if(this.weaponRules>=18 && formById.has(id))return true;
      const entry=optionById.get(id);
      return entry && entry.level<=realLevel && (entry.level<50||tier>=1);
    });
    const ext = this.weaponRules >= 36 ? this.coreData.v36SkillExtensions?.[this.profile.jobId] : undefined;
    const base = selectedSkills(pack,selected,this.weaponRules,this.profile.commandBindings,ext,this.skillPrimitives.updatedSkills).filter((s) => {
      if (this.weaponRules >= 36 && !isSkillCastableBySpV36(activePreset, s, this.weaponRules)) {
        return false;
      }
      if(this.weaponRules>=25)return !skillLock(this.profile,s,this.weaponRules);
      if (s.slotKey === 'Y' || s.unlockLevel >= 85) {
        return tier >= 3;
      }
      if (s.slotKey === 'T' || s.unlockLevel >= 75) {
        return tier >= 2;
      }
      if (s.slotKey === 'R' || s.unlockLevel >= 50) {
        return tier >= 1;
      }
      return s.unlockLevel <= realLevel;
    });
    return this.applyStealSkillToList(base);
  }

  public get isLorienEntry(): boolean {
    return this.dungeon.id === 'lorien_1' && this.currentRoomCoord === '0_0';
  }

  public get canUseLorienArsenal(): boolean {
    return this.isLorienEntry && this.profile.jobId === 'slayer_novice';
  }

  public get combatWeapon(): OwnedGearInstance | null {
    if (this.loanedBlade) return this.loanedBlade;
    if (this.weaponRules >= 29 && (this.weaponSwap?.allowedInThisRun || this.weaponSwap?.restoredFromWeaponSnapshot)) {
      return this.weaponSwap.getActiveWeapon() ?? this.profile.equipped.weapon ?? null;
    }
    return this.profile.equipped.weapon ?? null;
  }

  /** C4-35/36: Hot-swap between frozen primary & secondary weapons (F2 / R3), strictly gated & 300-tick CD! */
  public tryHotSwapWeapon(options?: { wheelOrModalOpen?: boolean }): {
    swapped: boolean;
    reason?: string;
    activeWeapon: OwnedGearInstance | null;
    activeIndex: 0 | 1;
  } {
    if (this.paused || this.status !== 'playing' || this.waitingForSave) {
      return {
        swapped: false,
        reason: '暂停、存盘或非战斗状态下无法热切武器。',
        activeWeapon: this.combatWeapon,
        activeIndex: this.weaponSwap.activeIndex,
      };
    }
    const prevWeapon = this.combatWeapon;
    if (this.weaponRules >= 29 && prevWeapon?.uid) {
      this.weaponSwap.setSaviorStateForUid(prevWeapon.uid, this.saviorEnergy, this.saviorLiberationTicks);
    }
    const p = this.player;
    const hardCcActive =
      Boolean(this.trapped && this.trapped.ticks > 0) ||
      Boolean(
        p.statuses?.some(
          (st) =>
            st.remainingTicks > 0 &&
            (st.type === 'stun' ||
              st.type === 'freeze' ||
              st.type === 'petrify' ||
              st.type === 'sleep' ||
              st.type === 'immobilize'),
        ),
      );
    const res = this.weaponSwap.trySwap({
      tick: this.tick,
      playerState: p.state,
      playerZ: p.z,
      hasActiveSkill: Boolean(p.activeSkill),
      finishSwordDance: this.skillPrimitives.canFinishSwordDance,
      hasHardCc: hardCcActive,
      mountedOrCarryingOrInteracting: Boolean(this.soloEncounter?.corpses.some((c) => c.carried)),
      wheelOrModalOrSaving: Boolean(options?.wheelOrModalOpen || this.waitingForSave || this.tacticalWheel.wheelOpen),
    });
    if (!res.swapped) return res;
    this.skillPrimitives.finishSwordDance(this.getEquippedWeaponSubType());

    // Refresh cached gear bonuses & clamp HP/MP cleanly without healing!
    this.gearBonus = gearBonuses(
      equippedPieces(this.profile, this.combatWeapon, this.weaponRules),
      this.weaponRules >= 23 && !this.isArenaMatch,
    );
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const armorHp = this.weaponRules >= 9
      ? wornStats(equippedPieces(this.profile, this.combatWeapon, this.weaponRules),this.gearBonus,this.specialBonuses).hp
      : (this.profile.equipped.armor?.hpBonus ?? 0) + this.gearBonus.hp + this.specialBonuses.hp;
    const mealHpMult = meal?.hpPctBonus ? 1 + meal.hpPctBonus / 100 : 1.0;
    const mastery = this.getArmorMastery();
    const masteryHpMult = mastery && mastery.maxHpPct > 0 ? 1 + mastery.maxHpPct / 100 : 1.0;
    const nextMaxHp = Math.round(
      (baseMaxHpForLevel(this.profile.level) + armorHp) *
        mealHpMult *
        masteryHpMult,
    );
    const clamped = WeaponHotSwapController.clampVitalsAfterSwap(p.hp, p.mp, nextMaxHp, p.maxMp);
    p.maxHp = nextMaxHp;
    p.hp = clamped.hp;
    p.mp = clamped.mp;

    // Restore per-UID Savior Apostle energy & liberation state for newly active weapon!
    const nextSavior = this.weaponSwap.getSaviorStateForUid(res.activeWeapon?.uid);
    this.saviorEnergy = nextSavior.energy;
    this.saviorLiberationTicks = nextSavior.liberationTicks;
    this.bladeContact.clear();

    this.pushFloat(
      p.x,
      p.y,
      118,
      0,
      'poise_break',
      `⚔ 武器热切：${res.activeWeapon?.name ?? '主武器'} (5.0s CD)`,
    );
    return res;
  }

  private get catalogWeapon() {
    const held = this.combatWeapon;
    return this.weaponRules >= 3 && held ? this.catalogById.get(held.templateId) : undefined;
  }

  private handlingWeapon(effect:string|undefined) {
    const id=this.combatWeapon?.templateId;
    return id && isHandBeat(effect)?this.catalogByIdentity.get(weaponIdentity(id)):this.catalogWeapon;
  }

  public selectLorienWeapon(slot: LorienRackSlot): void {
    if (!this.canUseLorienArsenal || this.paused || this.status !== 'playing') return;
    // Keep the same blade for every hit in a swing, including its hitstop.
    this.queuedLorienSlot = slot === this.lorienRackSlot ? null : slot;
    this.applyQueuedLorienWeapon();
  }

  private applyQueuedLorienWeapon(): void {
    const slot = this.queuedLorienSlot;
    if (!slot || this.player.hitstopTicks > 0 || !['idle', 'walk', 'dash'].includes(this.player.state))
      return;
    if (slot !== this.lorienRackSlot) this.bladeContact.clear();
    this.loanedBlade = slot === 'carried' ? null : borrowLorienBlade(slot, this.m1Data.gearPool);
    this.lorienRackSlot = slot;
    this.queuedLorienSlot = null;
  }

  public getEquippedWeaponSubType(): WeaponSubType {
    return this.combatWeapon?.weaponSubType ?? 'katana';
  }

  public getWeaponHitstopBase(): number {
    return hitstopBase(this.getEquippedWeaponSubType(),this.combatWeapon?.templateId.startsWith('relic_')?this.catalogWeapon:undefined);
  }

  public getWeaponPoiseFactor(): number {
    return poiseFactor(this.getEquippedWeaponSubType(),this.combatWeapon?.templateId.startsWith('relic_')?this.catalogWeapon:undefined);
  }

  /** Activate Dimensional Reset Wheel (F1) inside Puzzle Room OR Liberate Savior Energy (荒古魔能解放)! */
  public triggerDimensionalResetWheel(): boolean {
    // P1-04 Invariant: Never mutate active puzzle or liberation while paused!
    if (this.paused || this.status !== 'playing') return false;
    const hasSoloResettable = Boolean(this.weaponRules >= 28 && this.soloEncounter && !this.soloEncounter.solved);
    const hasLegacyResettable = Boolean(this.activePuzzle && !this.activePuzzle.solved);
    const decision = arbitrateCombatInput({
      pausedOrSavingOrDead: false,
      resetEdge: true,
      hasResettableEncounter: hasSoloResettable || hasLegacyResettable,
      encounterClaimsInteract: false,
      interactPressed: false,
      encounterClaimsDirectionQte: false,
      directionEdge: false,
      tacticalWheelOpenOrEdge: false,
      weaponSwapEdge: false,
    });
    if (decision.triggerReset && hasSoloResettable && this.soloEncounter) {
      const res = this.soloEncounter.requestReset();
      if (res.ok) {
        this.pushFloat(
          this.player.x,
          this.player.y,
          108,
          0,
          'poise_break',
          '⚙ 次元复位手轮：单人机关 1 秒无损复位！',
        );
        return true;
      }
      return false;
    }
    if (decision.triggerReset && this.activePuzzle && !this.activePuzzle.solved) {
      this.activePuzzle.activatedSwitchIds = [];
      this.activePuzzle.remainingTicks = this.activePuzzle.maxTicks;
      this.activePuzzle.failed = false;
      this.activePuzzle.rejectedId = undefined;
      this.pushFloat(
        this.player.x,
        this.player.y,
        108,
        0,
        'poise_break',
        '⚙ 次元复位手轮：机关已 1 秒无损重置！',
      );
      return true;
    }
    if (decision.allowSaviorReleaseOnResetEdge) {
      return this.triggerSaviorLiberation();
    }
    return false;
  }

  /** F11: Toggle Tactical Companion Wheel cleanly (rejects 0 companions without leaving wheelOpen stuck!). */
  public toggleTacticalWheel(): { ok: boolean; open: boolean; reason?: string } {
    if (this.paused || this.status !== 'playing') {
      this.tacticalWheel.closeWheel();
      return { ok: false, open: false, reason: '当前状态不可打开战术轮盘。' };
    }
    if (this.tacticalWheel.wheelOpen) {
      this.tacticalWheel.closeWheel();
      this.lastTacticalWheelNotice = null;
      return { ok: true, open: false };
    }
    const res = this.tacticalWheel.openWheel(this.companionApcs.length);
    if (!res.ok) {
      this.lastTacticalWheelNotice = res.reason ?? '当前没有同行副官。';
      this.pushFloat(this.player.x, this.player.y, 118, 0, 'status', this.lastTacticalWheelNotice);
      return { ok: false, open: false, reason: res.reason };
    }
    this.lastTacticalWheelNotice = '战术轮盘已展开：↑集火 / →守机关 / ↓强控 / ←护盾';
    return { ok: true, open: true };
  }

  /** F11: Execute an actionable companion tactical command (focus_fire / guard_mechanism / hard_control / shield). */
  public issueTacticalCommand(
    kind: TacticalCommandKind,
    seatIndex = 0,
  ): { ok: boolean; reason?: string } {
    if (this.paused || this.status !== 'playing') {
      return { ok: false, reason: '战斗暂停中，无法下达战术指令。' };
    }
    const vp = this.logicalViewport;
    const visibleEnemy =
      this.enemies
        .filter((en) => en.hp > 0 && en.x + en.def.hurtboxHalfW >= vp.left && en.x - en.def.hurtboxHalfW <= vp.right)
        .sort((a, b) => Math.hypot(a.x - this.player.x, a.y - this.player.y) - Math.hypot(b.x - this.player.x, b.y - this.player.y))[0] ??
      null;
    const guardPoint =
      this.soloEncounter && !this.soloEncounter.solved
        ? { x: this.soloEncounter.crateX || this.player.x, y: this.soloEncounter.crateY || this.player.y }
        : { x: this.player.x, y: this.player.y };
    const isBossCcImmune = Boolean(
      visibleEnemy &&
        (visibleEnemy.invulnTicks > 0 ||
          visibleEnemy.def.anchored ||
          (visibleEnemy.def.tier === 'boss' && visibleEnemy.toughness.phase === 'active')),
    );
    const res = this.tacticalWheel.issueCommand({
      kind,
      tick: this.tick,
      companionCount: this.companionApcs.length,
      seatIndex,
      target: visibleEnemy
        ? { uid: visibleEnemy.uid, visibleInViewport: true, hp: visibleEnemy.hp, isBossCcImmune }
        : null,
      guardPoint,
    });
    if (!res.ok) {
      this.lastTacticalWheelNotice = res.reason ?? '指令无效。';
      this.pushFloat(this.player.x, this.player.y, 118, 0, 'status', this.lastTacticalWheelNotice);
      return { ok: false, reason: res.reason };
    }
    const labels: Record<TacticalCommandKind, string> = {
      focus_fire: `🎯 副官集火：${visibleEnemy?monsterName(visibleEnemy.def):'目标'} (3s)`,
      guard_mechanism: '🛡 副官守机关点位 (3s)',
      hard_control: `⛓ 副官强控：${visibleEnemy?monsterName(visibleEnemy.def):'目标'}`,
      shield: '✦ 副官护盾：减伤 25% (2s)',
    };
    if (kind === 'hard_control' && visibleEnemy) {
      visibleEnemy.hitstunTicks = Math.max(visibleEnemy.hitstunTicks, 75);
      visibleEnemy.aiState = 'idle';
      visibleEnemy.state = 'hitstun';
    }
    this.lastTacticalWheelNotice = labels[kind];
    this.pushFloat(this.player.x, this.player.y, 122, 0, 'poise_break', labels[kind]);
    return { ok: true };
  }

  /** Liberate Savior / Shengyao Apostle Energy at 100% (or anytime on Shengyao): +20% / +22% independent Skill Atk for 20s! */
  public triggerSaviorLiberation(): boolean {
    if (this.status !== 'playing' || this.paused) return false;
    const wpn = this.combatWeapon;
    if (!isSaviorWeapon(wpn)) return false;
    const shengyao = isShengyaoWeapon(wpn);
    if (!shengyao && this.saviorEnergy < 100) return false;
    this.saviorEnergy = shengyao ? 100 : 0;
    this.saviorLiberationTicks = 20 * FIXED_FPS;
    if (this.weaponRules >= 29 && wpn?.uid) {
      this.weaponSwap.setSaviorStateForUid(wpn.uid, this.saviorEnergy, this.saviorLiberationTicks);
    }
    this.releaseSinceLastStep = true;
    this.screenShakeTicks = 12;
    this.screenShakeIntensity = 6;
    this.pushFloat(
      this.player.x,
      this.player.y,
      126,
      0,
      'poise_break',
      shengyao
        ? '✦ 曜心魔能解放 (+22% 独立技攻 · 总1.708×)!'
        : '✦ 初烬魔能解放 (+20% 独立技攻 · 总1.62×)!',
    );
    return true;
  }

  private supportBreak(e: DungeonEnemyInstance) {
    this.interruptRangedCast(e);
    e.state = 'groggy';
    e.aiState = 'idle';
    e.aiTick = 0;
    e.activeHitboxes = [];
    e.repair = undefined;
    e.supportHoldTicks = e.hitstunTicks = 0;
    this.groggyBreaks++;
    this.events.push({ tick: this.tick, type: 'groggy_break', targetUid:e.uid, x:e.x, y:e.y, z:e.z+60 });
    this.pushFloat(e.x,e.y,e.def.hurtboxHeight+18,0,'poise_break','支援破韧');
  }

  private supportShielded(e: DungeonEnemyInstance) {
    return e.invulnTicks > 0 || e.agnesEyeOpen || (e.matekaShieldActive && (e.matekaBreakTicks ?? 0) <= 0);
  }

  /** Summon Registered Account Explorer Club Assist Character (冒险团支援兵)! */
  public summonExplorerAssist(): string | null {
    if (this.status !== 'playing' || this.paused) return null;
    if (this.isArenaMatch) return caption("岑岳武道馆公平天梯禁用外部支援兵！");
    if (this.explorerAssistCooldownTicks > 0) return null;
    const assistClassId = this.profile.activeExplorerAssist;
    if (!assistClassId || (this.weaponRules >= 17 && !this.profile.explorerAssists?.includes(assistClassId))) return '请先在城镇【冒险团支援兵】中登记并启用一名支援角色！';
    const def = EXPLORER_ASSIST_CATALOG[assistClassId];
    if (!def) return null;

    this.explorerAssistCooldownTicks = def.cooldownSec * FIXED_FPS;
    this.screenShakeTicks = 10;
    this.screenShakeIntensity = 6;

    if (def.effectType === 'invuln_shield') {
      this.player.invulnTicks = Math.max(this.player.invulnTicks, 300);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.35));
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + Math.round(this.player.maxMp * 0.35));
      this.pushFloat(
        this.player.x,
        this.player.y,
        124,
        0,
        'heal',
        `★ 支援兵 ${def.name}: ${def.skillName}!`,
      );
    } else if (def.effectType === 'party_buff') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.4));
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + Math.round(this.player.maxMp * 0.4));
      this.player.buffs.push({
        id: `buff_assist_${assistClassId}`,
        name: `${def.skillName}`,
        remainingTicks: 20 * FIXED_FPS,
        strBonus: 220,
        attackSpeedPct: 12,
        moveSpeedPct: 12,
        skillAttackPct: 22,
        physCritPct: 10,
        bleedingTargetBonusPct: 0,
      });
      this.pushFloat(
        this.player.x,
        this.player.y,
        124,
        0,
        'poise_break',
        `★ 支援兵 ${def.name}: +22%技攻!`,
      );
    } else {
      if (def.effectType === 'def_shred') {
        this.player.buffs.push({
          id: `buff_assist_${assistClassId}`,
          name: `${def.skillName}增伤`,
          remainingTicks: 15 * FIXED_FPS,
          strBonus: 0,
          attackSpeedPct: 0,
          moveSpeedPct: 0,
          skillAttackPct: 18,
          physCritPct: 0,
          bleedingTargetBonusPct: 0,
        });
      }
      const dmg = Math.round((650 + this.profile.level * 220) * def.damageMult);
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (this.weaponRules >= 17 && this.supportShielded(e)) {
          this.pushFloat(e.x,e.y,96,0,'status','护盾免疫');
          continue;
        }
        e.hp = Math.max(0, e.hp - dmg);
        const legacy = this.weaponRules < 17;
        const hold = def.effectType === 'hold_burst' ? (def.holdSeconds ?? 1.5) * FIXED_FPS : 0;
        const immune = e.def.anchored || this.isSuperArmoredEnemy(e);
        if (legacy) e.hitstunTicks = Math.max(e.hitstunTicks, 90);
        const tOut = applyToughnessDamage(e.toughness, {
          basePoiseDamage: legacy ? 65 : def.poise ?? 65,
          weaponPoiseFactor: legacy ? 1.1 : 1,
          isGrabCannon: legacy,
          isCounter: false,
          weaknessStatusBonus: !legacy && hold && immune ? 20 : 0,
        });
        if (tOut.triggeredBreak) {
          if (this.weaponRules >= 26) this.cancelBerserkPush(e.uid);
          if (!legacy) this.supportBreak(e);
          else { e.state = 'groggy'; this.groggyBreaks++; }
        } else {
          if (this.weaponRules >= 26 && tOut.triggeredBerserkPush) {
            this.enqueueBerserkPush(e);
          }
          if (!legacy && hold && e.hp > 0 && e.toughness.phase === 'active') {
            if (immune) {
              this.pushFloat(e.x,e.y,122,0,'status','免控 · 额外削韧 20');
            } else {
              this.interruptRangedCast(e);
              e.aiState = 'idle';
              e.aiTick = 0;
              e.repair = undefined;
              e.activeHitboxes = [];
              e.vx = e.vy = 0;
              e.supportHoldTicks = Math.max(e.supportHoldTicks ?? 0, hold);
              if (e.z <= 0) {
                e.state = 'hitstun';
                e.hitstunTicks = Math.max(e.hitstunTicks, hold);
              }
              this.pushFloat(e.x,e.y,122,0,'status','定身 ' + hold/FIXED_FPS + ' 秒');
            }
          }
        }
        this.pushFloat(e.x, e.y, 96, dmg, 'crit', `★支援兵 ${def.skillName}!`);
        if (e.hp <= 0) {
          this.handleEnemyKilled(e);
          this.enemies.splice(i, 1);
        }
      }
    }
    return `${def.name} · ${def.skillName}`;
  }

  /** Summon Equipped Legendary Support Doll (Tab: 28号 / 戴恩 / 赤砾). */
  public summonSupportDoll(): string | null {
    if (this.isArenaMatch && this.weaponRules >= 15) return '公平天梯禁用人偶';
    if (this.status !== 'playing' || this.paused) return null;
    if (this.supportDollCooldownTicks > 0) return null;
    const dollId = this.profile.activeSupportDollId;
    if (!dollId) return null;
    const owned = this.profile.ownedDolls?.[dollId] ?? 0;
    const doll = this.m1Data.dollById[dollId];
    if (!doll || owned <= 0) return '未持有该传奇支援人偶，请在控偶契约堂制作！';

    const level = this.weaponRules >= 17 ? workshopLevel(this.profile.workshopLevels, 'animator') : 1;
    const effect = dollEffect(doll, this.profile.level, level);
    this.profile.ownedDolls![dollId] = owned - 1;
    this.supportDollCooldownTicks = doll.cooldownSec * FIXED_FPS;
    this.screenShakeTicks = 10;
    this.screenShakeIntensity = 5;

    if (doll.effectType === 'shield_heal') {
      this.player.invulnTicks = Math.max(this.player.invulnTicks, effect.guardTicks);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * effect.healingPct / 100));
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + Math.round(this.player.maxMp * effect.healingPct / 100));
      this.pushFloat(this.player.x, this.player.y, 118, 0, 'heal', caption("★ 28号护身气罩 · ") + effect.guardTicks/FIXED_FPS + 's无敌 +' + effect.healingPct + '%双回');
    } else if (doll.effectType === 'burst_poise') {
      const dmg = effect.damage;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (this.weaponRules >= 17 && this.supportShielded(e)) continue;
        e.hp = Math.max(0, e.hp - dmg);
        const outcome = applyToughnessDamage(e.toughness, {
          basePoiseDamage: effect.poise,
          weaponPoiseFactor: 1.0,
          isGrabCannon: false,
          isCounter: false,
          weaknessStatusBonus: 0,
        });
        if (this.weaponRules >= 17 && outcome.triggeredBreak) {
          if (this.weaponRules >= 26) this.cancelBerserkPush(e.uid);
          this.supportBreak(e);
        } else if (this.weaponRules >= 26 && outcome.triggeredBerserkPush) {
          this.enqueueBerserkPush(e);
        }
        this.pushFloat(e.x, e.y, 90, dmg, 'crit', caption("戴恩·暴风剑舞!"));
        if (e.hp <= 0) {
          this.handleEnemyKilled(e);
          this.enemies.splice(i, 1);
        }
      }
    } else if (doll.effectType === 'buff_superarmor') {
      this.superArmorPotionTicks = Math.max(this.superArmorPotionTicks, effect.buffSeconds * FIXED_FPS);
      this.player.buffs.push({
        id: 'buff_doll_vaughn',
        name: '赤砾帝国剑阵',
        remainingTicks: effect.buffSeconds * FIXED_FPS,
        strBonus: effect.strength,
        attackSpeedPct: 10,
        moveSpeedPct: 10,
        skillAttackPct: effect.skillPct,
        physCritPct: 10,
        bleedingTargetBonusPct: 0,
      });
      this.pushFloat(this.player.x, this.player.y, 118, 0, 'poise_break', caption("★ 赤砾登场 · ") + effect.buffSeconds + 's霸体 +' + effect.skillPct + '%技攻');
    }
    return doll.name + ' · ' + effect.description;
  }

  /** Apply between-floor Death Tower Roguelite Blessing & replenish +4 cubes. */
  public applyTowerBlessing(blessingId: DeathTowerBlessing['id']): void {
    this.towerCubes += 4;
    if (blessingId === 'heal_50') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.5));
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + Math.round(this.player.maxMp * 0.5));
    }
    if (this.weaponRules >= 32) {
      Object.assign(this.player, nextTowerBonuses(this.player, blessingId));
    } else if (blessingId === 'atk_18') {
      this.player.fairyAttackBonusPct += 18;
    } else if (blessingId === 'cd_15') {
      this.player.fairyCdReductionPct = Math.min(45, this.player.fairyCdReductionPct + 15);
      this.player.fairySpeedBonusPct += 15;
    }
  }

  get fieldRecord():import('./journeyBook').FieldRecord {
    const p=this.player;
    return {job:this.profile.jobId,ticks:this.tick,combo:this.maxCombo,counters:this.counterCount,
      taken:this.hitsTaken,hpPercent:Math.floor(p.hp*100/Math.max(1,p.maxHp)),side:this.routeBonus,
      assisted:this.assisted, ...(this.priorAssistUnknown ? {priorAssistUnknown:true} : {})};
  }

  public breakerReady=false;
  public overloadCounters=0;
  public breakerTrips=0;

  private cutOverload(e:DungeonEnemyInstance,automatic:boolean) {
    if(automatic){this.breakerReady=false;this.breakerTrips++;}
    else this.overloadCounters++;
    e.aiState='recover';
    e.aiTick=0;
    e.overloadHits=undefined;
    e.lockPoint=undefined;
    e.activeHitboxes=[];
    const message=automatic?'备用机房跳闸 · 已消耗保险':this.weaponRules>=20?'过载中断 · 额外削韧 20':'过载中断 · 额外削韧 35';
    this.pushFloat(e.x,e.y,e.def.hurtboxHeight+20,0,'poise_break',message);
    this.note(message);
  }

  get routeBonus(): TrailReward | undefined {
    return this.dungeon.rooms.find(r=>r.side && this.clearedRoomCoords.has(r.coord))?.side?.reward;
  }

  private rewardDetour(reward:TrailReward) {
    const p=this.player;
    if(reward==='camp') {
      p.hp=Math.min(p.maxHp,p.hp+Math.round(p.maxHp*.35));
      p.mp=Math.min(p.maxMp,p.mp+Math.round(p.maxMp*.35));
    }
    if(reward==='cache'){
      this.profile.materials.bossCatalysts++;
      this.profile.materials.furnaceCoals+=5;
      this.collectedCoals+=5;
    }
    this.roomTransitionBanner={text:trailRewards[reward],ticksLeft:170};
  }

  public isRoomCleared(): boolean {
    return this.enemies.length === 0;
  }

  public getScreenShake(): { ticks: number; intensity: number } {
    return { ticks: this.screenShakeTicks, intensity: this.screenShakeIntensity };
  }

  public setPaused(paused: boolean, reason: string | null = null): void {
    this.paused = paused;
    this.pauseReason = paused ? reason : null;
  }

  /** Export exact Room-Gate Checkpoint snapshot for Gate 8 lossless crash/suspend recovery (P0-05). */
  public buildRoomSnapshot(): ActiveRunSnapshot {
    const mode = this.isArenaMatch
      ? 'arena'
      : this.isDeathTower
        ? 'death_tower'
        : this.isDespairTower
          ? 'despair_tower'
          : this.isIllusionTower
            ? 'illusion_tower'
            : this.isTrueAwakeningTrial
              ? 'true_awakening_trial'
              : this.isAntonRaid
                ? 'anton_raid'
                : 'campaign';
    return {
      schemaVersion: 2,
      characterId: this.profile.characterId,
      jobId: this.profile.jobId,
      seed: this.runSeed,
      enteredFrom: this.entryDirection,
      elapsedTicks: this.tick,
      assisted: this.assisted,
      priorAssistUnknown: this.priorAssistUnknown,
      nextLootId: this.nextLootId,
      mealId: this.mealId,
      puzzleSolvedBonus: this.puzzleSolvedBonus,
      collectedFairies: [...this.collectedFairies],
      mindStimulantTicks: this.mindStimulantTicks,
      superArmorPotionTicks: this.superArmorPotionTicks,
      ...(this.weaponRules >= 35 ? { worldToyCooldownTicks: this.worldToyCooldownTicks } : {}),
      ...(this.weaponRules >= 36
        ? {
            stPowerFistArmorUntilTick: this.stPowerFistArmorUntilTick,
            stPowerFistArmorIcdUntilTick: this.stPowerFistArmorIcdUntilTick,
            activeHotbarPage: this.activeHotbarPage,
            prevHotbarPageToggle: this.prevHotbarPageToggle,
            effectiveLockedManualSkills: Array.from(this.lockedManualSkills),
            roomHealUsedHp: this.roomHealUsedHp,
            roomShieldAbsorbedHp: this.roomShieldAbsorbedHp,
            lifeFountainUsedInRun: this.lifeFountainUsedInRun,
            v36RuntimeCrossRoom: {
              primitives: this.skillPrimitives.exportCrossRoomStateV36(this.tick),
              transformCooldowns: { ...this.v36TransformCooldowns },
              roomGeneration: this.roomGeneration,
              preRoomNextEnemyUid: this.preRoomNextEnemyUid,
              totalDamageDealt: this.totalDamageDealt,
              playerFacing: this.player.facing,
              playerComboCount: this.player.comboCount,
              playerComboTimerTicks: this.player.comboTimerTicks,
              ...(this.skillPrimitives.revisedCasts && this.player.invulnTicks>0
                ? {playerProtectionTicks:this.player.invulnTicks}:{}),
              castTick: this.castTick,
              airHoverRemainingTicks: this.v36AirHoverRemainingTicks,
              airHoverGravityMult: this.v36AirHoverGravityMult,
              airCastCounts: { ...this.v36AirCastCounts },
              leapBuffTicks: this.player.leapBuffTicks ?? 0,
              leapCooldownTicks: this.player.leapCooldownTicks ?? 0,
              quickReboundCdTicks: this.player.quickReboundCdTicks ?? 0,
              backstepCdTicks: this.player.backstepCdTicks ?? 0,
              ...(this.player.lastParryTick !== undefined ? { lastParryTick: this.player.lastParryTick } : {}),
              ...(this.player.parryCounterUntilTick !== undefined
                ? { parryCounterUntilTick: this.player.parryCounterUntilTick }
                : {}),
              kunoichiSecondAwakening: this.v36KunoichiSecondAwakening,
              nextAffixHazardId: this.nextAffixHazardId,
              attackCycleCounter: this.attackCycleCounter,
              nextRobotId: this.nextRobotId,
              professionMeta: {
                castCounter: this.professionActions.state.castCounter,
                nextStrikeId: this.professionActions.state.nextStrikeId,
                nextZoneId: this.professionActions.state.nextZoneId,
                wmStanceBranch: this.professionActions.state.wmStanceBranch,
                wmSteelArmed: this.professionActions.state.wmSteelArmed,
                wmLastSwordDamage: this.professionActions.state.wmLastSwordDamage,
                elLastSpellDamage: this.professionActions.state.elLastSpellDamage,
                nenBeads: this.professionActions.state.nenBeads,
                nenLastHitDamage: this.professionActions.state.nenLastHitDamage,
                grapplerThrowDamage: this.professionActions.state.grapplerThrowDamage,
                summonerHiveBaseDamage: this.professionActions.state.summonerHiveBaseDamage,
                strikerLastX: this.professionActions.state.strikerLastX,
              },
              v35ClassSystems: this.v35ClassSystems.exportCrossRoomStateV36(),
              cancelGraph: this.cancelGraph.exportCrossRoomStateV36(),
              transformBar: this.transformBar.exportCrossRoomStateV36(),
              classPassives: this.classPassives.exportCrossRoomStateV36(),
            },
          }
        : {}),
      supportDollCooldownTicks: this.supportDollCooldownTicks,
      explorerAssistCooldownTicks: this.explorerAssistCooldownTicks,
      raidId: this.raidId,
      weaponRules: this.weaponRules,
      ...(this.gearCatalog ? {gearCatalog:this.gearCatalog} : {}),
      runId: this.runId,
      dungeonId: this.dungeon.id,
      dungeonName: this.dungeon.name,
      difficulty: this.difficulty,
      mode,
      hellMode: this.hellMode,
      hellTier: this.hellTier,
      isFreeHellRift: this.isFreeHellRift,
      hellIntrusionCleared: this.hellIntrusionCleared,
      towerFloor: this.towerFloor,
      towerCubes: this.towerCubes,
      despairFloor: this.despairFloor,
      illusionFloor: this.illusionFloor,
      antonZoneId: this.isAntonRaid ? this.dungeon.id : null,
      antonDamageBonusPct: this.antonDamageBonusPct,
      arenaTier: this.arenaTier,
      trueAwakeningLink: this.lockedTrueAwakeningLink,
      saviorEnergy: this.saviorEnergy,
      saviorLiberationTicks: this.saviorLiberationTicks,
      ...(this.weaponRules >= 26
        ? {
            cataclysmResetTimerTicks: this.cataclysmResetTimerTicks,
            refinedRingIcdTicks: this.refinedRingIcdTicks,
            linkedAwakeningLockUntil: { ...this.linkedAwakeningLockUntil },
          }
        : {}),
      ...(this.weaponRules >= 27
        ? {
            professionCrossRoomState: this.professionActions.exportCrossRoomState(this.tick),
          }
        : {}),
      ...(this.weaponRules >= 29
        ? (() => {
            if (this.combatWeapon?.uid) {
              this.weaponSwap.setSaviorStateForUid(
                this.combatWeapon.uid,
                this.saviorEnergy,
                this.saviorLiberationTicks,
              );
            }
            return {
              frozenContract: { ...this.frozenContract },
              weaponSwapSnapshot: this.weaponSwap.exportCrossRoomSnapshot(this.tick),
              frozenClubFourStatBonus: this.clubFourStatBonus,
              frozenAltExpBonusPct: this.frozenAltExpBonusPct,
              solvedSoloEncounterRooms: Array.from(this.solvedSoloEncounterRooms),
              ...(this.weaponRules>=31?{revivesUsed:this.revivesUsed,completedOrders:this.completedOrders}:{}),
              kageSealBrokenInRun: this.kageSealBrokenInRun,
              ...(this.frozenRunCompanions !== null
                ? { frozenCompanions: this.frozenRunCompanions.map((c) => ({ ...c })) }
                : {}),
            };
          })()
        : {}),
      currentRoomCoord: this.currentRoomCoord,
      clearedRoomCoords: Array.from(this.clearedRoomCoords),
      playerHp: this.player.hp,
      playerMp: this.player.mp,
      revivesRemaining: this.revivesRemaining,
      cooldowns: { ...this.player.cooldowns },
      buffs: this.player.buffs.map((b) => ({
        id: b.id,
        name: b.name,
        remainingTicks: b.remainingTicks,
        ...(this.weaponRules >= 36 && b.critDmgPct !== undefined ? {critDmgPct:b.critDmgPct} : {}),
        ...(this.weaponRules >= 36 && b.damageReductionPct !== undefined ? {damageReductionPct:b.damageReductionPct} : {}),
        ...(b.silverRounds !== undefined ? {silverRounds:b.silverRounds} : {}),
        atkBonusPct: b.skillAttackPct,
        critBonusPct: b.physCritPct,
        speedBonusPct: b.attackSpeedPct,
        strBonus: b.strBonus,
        ...(this.weaponRules >= 36 && b.intBonus !== undefined ? { intBonus: b.intBonus } : {}),
        ...(this.weaponRules >= 36 && b.magCritPct !== undefined ? { magCritPct: b.magCritPct } : {}),
        moveSpeedPct: b.moveSpeedPct,
        bleedingTargetBonusPct: b.bleedingTargetBonusPct,
        ...(this.weaponRules >= 36 && b.statusTargetBonusPct
          ? { statusTargetBonusPct: { ...b.statusTargetBonusPct } }
          : {}),
      })),
      fairyAttackBonusPct: this.player.fairyAttackBonusPct,
      fairyCdReductionPct: this.player.fairyCdReductionPct,
      fairySpeedBonusPct: this.player.fairySpeedBonusPct,
      maxCombo: this.maxCombo,
      counterCount: this.counterCount,
      backAttackCount: this.backAttackCount,
      groggyBreaks: this.groggyBreaks,
      hitsTaken: this.hitsTaken,
      collectedGold: this.collectedGold,
      collectedCoals: this.collectedCoals,
      collectedGear: [...this.collectedGear],
      rngState: this.rng.snapshot(),
      preRoomRngState: this.preRoomRngState ?? this.rng.snapshot(),
      savedAtIso: new Date().toISOString(),
    };
  }

  /** Enter a room, spawn enemies if uncleared, deduct 1 vitality, and write linked Room-Gate snapshot! */
  public enterRoom(coord: string, enteredFrom: DoorDirection, isResume = false): void {
    this.sweepTargets.clear();
    this.clearWarpGrabState();
    this.pendingBerserkPushes = [];
    this.activeAffixHazards = [];
    this.explosiveCorpseBombs = [];
    this.pendingExplosiveBombs = [];
    if (this.weaponRules >= 27) this.professionActions.resetRoom(this.weaponRules);
    this.kunChakraWindowUntil = 0;
    this.resetPlayerProtection();
    if (this.weaponRules >= 26 && this.player.statuses) {
      this.player.statuses = [];
      this.playerCcImmunityUntil = {};
      this.prevPlayerDirMask = 0;
      this.playerLastShatterTick = undefined;
      this.statusCleanseImmunityUntil = 0;
    }
    this.castStatusOnceTargets.clear();
    this.player.tempestRoute=undefined;
    this.player.gauntletScale=undefined;
    this.meteors.clear();
    this.bladeContact.clear();
    this.voyageCharge.reset();
    this.phrase.clear();
    this.lorienRackSlot = 'carried';
    this.queuedLorienSlot = null;
    this.loanedBlade = null;
    this.choices.clear();
    this.trapped=undefined;
    this.actionNote=undefined;
    this.deathRecap=null;
    if(this.weaponRules>=20){
      this.preBufferedSkill=null;
      this.hitstopInput.clear();
      this.actionBuffer.clear();
      this.inputParser.reset();
    }
    this.clearV34TransientOnInterrupt();
    this.skillPrimitives.clearForRoomTransition(this.buildSkillPrimitiveAdapter(), this.weaponRules);
    this.v35ClassSystems.resetRoomTransient();
    if (this.weaponRules >= 36) {
      this.cancelGraph.resetRoomTransient();
      this.classPassives.resetRoomTransient();
      this.v36VoyageGuaranteedCritUntilTick = -1;
      this.v36VoyageSupportAuraUntilTick = -1;
      this.v36VoyageSupportAuraAtkPct = 0;
      this.v36VoyageSupportAuraSpdPct = 0;
      this.v36VoyageSupportAuraDrRatio = 0;
    }
    this.v35SuperArmorUntilTick = 0;
    this.player.downedBounceTick = undefined;
    this.v35PrevSpaceHeld = false;
    this.v35PrevSkillZHeld = false;
    this.v35PrevQuickSlots = {};
    this.v36ActiveCastInputSource = null;
    this.v36PendingSecondaryTriggers = [];
    this.v36AirCastCounts = {};
    this.v36AirHoverRemainingTicks = 0;
    this.v36AirHoverGravityMult = 1.0;
    if (this.weaponRules >= 36 && !isResume) {
      this.roomHealUsedHp = 0;
      this.roomShieldAbsorbedHp = 0;
      this.v36VoyageDeathDefyRoomUsed = false;
      this.v36VoyageDeathDefyCooldownUntilTick = -1;
    }
    if (this.weaponRules >= 36) {
      this.lethalResolvedTick = -1;
      this.lethalResolvedRestoreHp = 0;
      this.playerShieldHp = 0;
      this.playerShieldTicks = 0;
      this.playerShieldGrantsSuperArmor = false;
      this.v36SlowHealRemainingTicks = 0;
      this.v36SlowHealNextPulseTick = 0;
      this.v36SlowHealStacks = 0;
      this.v36SlowHealBuffUntilTick = -1;
      this.v36SlowHealCompAuraUntilTick = -1;
      this.v36HealingWindRemainingTicks = 0;
      this.v36HealingWindNextPulseTick = 0;
    }
    this.v36CurrentStepConsumedKeys.clear();
    this.v36CurrentStepIntent = undefined;
    this.primitiveCastSkills.clear();
    this.primitiveSuperArmorActive = false;
    this.player.basicComboStep = 0;
    this.player.basicComboResetTick = -1;
    this.player.guardRequiresRelease = false;
    this.entryDirection = enteredFrom;
    this.currentRoomCoord = coord;
    const room = this.getCurrentRoomDef();
    this.roomGeneration += 1;
    this.roomGeometry = geometryFor(this.resolveGeometryMode(), this.weaponRules, room);
    this.threatLedger.reset(this.roomGeneration);
    this.egeneThreatOwnerKey = null;
    this.tacticalWheel.resetRoom();
    this.prevSpaceHeld = false;
    this.prevAttackHeld = false;
    this.prevDirHeld = { left: false, right: false, up: false, down: false };
    this.regionalEnv?.clearOnRoomExit();
    this.togEncounter?.clearOnRoomExit();
    this.soloEncounter = null;
    this.regionalEnv = null;
    this.togEncounter = null;
    this.egeneEncounter = null;
    this.matekaEncounter = null;
    const isFixedSpecialMode =
      this.isArenaMatch ||
      this.isDeathTower ||
      this.isDespairTower ||
      this.isIllusionTower ||
      this.isTrueAwakeningTrial ||
      this.isAlbertChallenge;
    const soloDef = findSoloEncounterDef(this.dungeon.id, coord, this.weaponRules, isFixedSpecialMode);
    if (soloDef) {
      if (soloDef.kind === 'tog_orbs') this.togEncounter = new TogOrbEncounter(700, 390);
      else if (soloDef.kind === 'egene_wall_charge') this.egeneEncounter = new EgeneWallChargeEncounter();
      else if (soloDef.kind === 'mateka_volcano') this.matekaEncounter = new MatekaVolcanoEncounter();
      else {
        this.soloEncounter = new SoloEncounterRuntime(soloDef, this.runSeed, this.roomGeneration);
        if (this.solvedSoloEncounterRooms.has(coord) || (this.puzzleSolvedBonus && coord === '1_0')) {
          this.soloEncounter.markAlreadySolved();
        }
      }
    }
    const envDef = findRegionalEnvDef(this.dungeon.id, coord, this.weaponRules, isFixedSpecialMode)
      ?? (this.weaponRules>=30 && !isFixedSpecialMode && !this.clearedRoomCoords.has(coord)
        ? patrolEnvironment(this.dungeon.id,coord,room.patrol?.device) : null);
    if (envDef) {
      // A single charge on Slayer could destroy the walker before its first
      // volley. Adjust armour using the map difficulty, never the hero's HP.
      const attack=DIFFICULTY_PARAMS[this.difficulty].atkMult;
      this.regionalEnv = new RegionalEnvironmentRuntime(this.weaponRules>=31&&envDef.kind==='at5t_mech'
        ? {...envDef,mechHp:Math.round((envDef.mechHp??2500)*(1+1.5*(attack-1)))} : envDef);
    }

    // P0-05 & P0-3: Capture exact RNG + nextEnemyUid boundaries IMMEDIATELY BEFORE spawning room enemies!
    this.preRoomRngState = this.rng.snapshot();
    this.preRoomNextEnemyUid = this.nextEnemyUid;

    // Position player cleanly inside entry door using room-local geometry (1280 / 1400 / 2000)
    const entryPt = this.roomGeometry.entryPoints[enteredFrom];
    this.player.x = entryPt.x;
    this.player.y = entryPt.y;
    if (entryPt.facing !== undefined) {
      this.player.facing = entryPt.facing;
    }
    this.refreshLogicalViewport();

    // WS-2 §5.2 Strict Restoration Anchor: AFTER clearForRoomTransition() & player entryPt, BEFORE spawnRoomMonsters & first tick!
    if (isResume && this.weaponRules >= 36 && this.pendingV36CrossRoomResume) {
      const payload = this.pendingV36CrossRoomResume;
      this.pendingV36CrossRoomResume = null;
      if (payload.primitives) {
        this.skillPrimitives.importCrossRoomStateV36(payload.primitives, this.tick);
      }
      this.v36TransformCooldowns = payload.transformCooldowns ? { ...payload.transformCooldowns } : {};
      if (payload.v35ClassSystems) {
        this.v35ClassSystems.importCrossRoomStateV36(payload.v35ClassSystems);
      }
      if (payload.cancelGraph) {
        this.cancelGraph.importCrossRoomStateV36(payload.cancelGraph);
      }
      if (payload.transformBar) {
        this.transformBar.importCrossRoomStateV36(payload.transformBar);
      }
      if (payload.classPassives) {
        this.classPassives.importCrossRoomStateV36(payload.classPassives);
      }
      if (payload.professionMeta) {
        const pm = payload.professionMeta;
        const ps = this.professionActions.state;
        ps.castCounter = pm.castCounter | 0;
        ps.nextStrikeId = Math.max(1, pm.nextStrikeId | 0);
        ps.nextZoneId = Math.max(1, pm.nextZoneId | 0);
        ps.wmStanceBranch = pm.wmStanceBranch ?? 'default';
        ps.wmSteelArmed = Boolean(pm.wmSteelArmed);
        ps.wmLastSwordDamage = pm.wmLastSwordDamage ?? 12000;
        ps.elLastSpellDamage = pm.elLastSpellDamage ?? 15000;
        ps.nenBeads = pm.nenBeads | 0;
        ps.nenLastHitDamage = pm.nenLastHitDamage ?? 10000;
        ps.grapplerThrowDamage = pm.grapplerThrowDamage ?? 12000;
        ps.summonerHiveBaseDamage = pm.summonerHiveBaseDamage ?? 0;
        ps.strikerLastX = pm.strikerLastX ?? 0;
      }
      this.castTick = payload.castTick | 0;
      this.v36AirHoverRemainingTicks = payload.airHoverRemainingTicks | 0;
      this.v36AirHoverGravityMult = payload.airHoverGravityMult ?? 1.0;
      this.v36AirCastCounts = payload.airCastCounts ? { ...payload.airCastCounts } : {};
      this.v36KunoichiSecondAwakening = Boolean(payload.kunoichiSecondAwakening);
      this.player.leapBuffTicks = payload.leapBuffTicks | 0;
      this.player.leapCooldownTicks = payload.leapCooldownTicks | 0;
      this.player.quickReboundCdTicks = payload.quickReboundCdTicks | 0;
      this.player.backstepCdTicks = payload.backstepCdTicks | 0;
      if (payload.lastParryTick !== undefined) this.player.lastParryTick = payload.lastParryTick;
      if (payload.parryCounterUntilTick !== undefined) {
        this.player.parryCounterUntilTick = payload.parryCounterUntilTick;
      }
    }

    // WS-2 §5.2 Shared Room-Entry Repositioning & Drone Form Sync (IDENTICAL across continuous door-crossing & JSON cold resume!)
    if (this.weaponRules >= 36) {
      this.skillPrimitives.repositionPersistedFieldsForRoomEntry(
        entryPt,
        this.player.facing,
        this.roomGeometry.walkXMax,
        this.tick,
      );
      const activeDrone = this.skillPrimitives.getActiveMechanicDroneForm();
      if (activeDrone) {
        this.professionActions.state.mechanicDroneForm = activeDrone.form;
        this.professionActions.state.mechanicDroneExtendedOnce = activeDrone.extendedOnce;
      }
    }
    this.player.z = 0;
    this.player.vz = 0;
    if(this.weaponRules>=36 && this.skillPrimitives.revisedCasts){
      // Crossing a door cancels the current attack. Clear its hitstop,
      // contact state and the two-frame immunity renewed by the timeline.
      // Longer item and revival protection survives through the checkpoint.
      const p=this.player;
      if(p.activeSkill && p.invulnTicks<=2)p.invulnTicks=0;
      p.hitstopTicks=0;
      p.skillTick=p.skillRawTotalTicks=p.skillEffectiveTotalTicks=0;
      p.firedHitIndices.clear();
      p.hasHitCurrentAction=false;
      p.activeHitboxes=[];
    }
    this.player.activeSkill = null;
    this.player.backstep=undefined;
    this.player.state = 'idle';
    this.breakerReady=this.weaponRules>=18 && this.dungeon.id==='ps_grandine' &&
      room.type==='boss' && this.routeBonus==='breach';
    this.doorCooldownTicks = 30;
    this.groundLoot = [];
    this.telegraphs = [];
    // P2-10: Immediately clear previous room's floating damage numbers so zero ghosts carry across doors!
    this.floatingNumbers = [];
    this.legacySummonedRobots = [];
    this.control.clear();
    this.discipline.reset();
    this.technique.clear();
    this.elementalDisasters = [];
    this.pendingStormWaves = [];
    this.naturalGuardianSlotIcdUntil = {};
    this.naturalGuardianFullIcdUntil = 0;
    this.roomFairy = null;

    // P1-22 / S08 & F11 & C04: Spawn up to 2 Companion APCs from frozen departure snapshot (never drifting on resume!)
    this.companionApcs = [];
    const shouldSpawnCompanions =
      this.frozenRunCompanions !== null
        ? this.frozenRunCompanions.length > 0 && !isFixedSpecialMode
        : this.isAntonRaid ||
          (this.weaponRules >= 28 && !isFixedSpecialMode && Boolean(this.companionRosterSlots?.length));
    if (shouldSpawnCompanions) {
      const eqOnSpawn = this.weaponRules >= 26 ? this.getEquipmentEffects() : null;
      if (this.frozenRunCompanions !== null) {
        this.frozenRunCompanions.slice(0, 2).forEach((fc, idx) => {
          const baseOwnerMainStat =
            fc.baseOwnerMainStat ??
            (this.weaponRules >= 26 ? this.computeOwnerBaseMainStatV26(fc.classId) : undefined);
          const preview =
            this.weaponRules >= 26 && baseOwnerMainStat !== undefined
              ? computeCompanionAuraAttack(
                  fc.inheritedAtk,
                  baseOwnerMainStat,
                  Boolean(eqOnSpawn?.tacticalFullAuraActive),
                )
              : null;
          this.companionApcs.push({
            id: idx + 1,
            classId: fc.classId,
            name: fc.name,
            x: this.player.x - 45 - idx * 36,
            y: clamp(this.player.y + (idx === 0 ? -42 : 42), WALKABLE_Y_MIN + 20, WALKABLE_Y_MAX - 20),
            facing: 1,
            attackCooldownTicks: 40 + idx * 25,
            inheritedAtk: fc.inheritedAtk,
            ...(baseOwnerMainStat !== undefined ? { baseOwnerMainStat } : {}),
            ...(preview
              ? {
                  stats: {
                    baseOwnerMainStat: baseOwnerMainStat!,
                    auraStrIntBonus: preview.auraStrIntBonus,
                    auraVitSprBonus: preview.auraVitSprBonus,
                    vitSprDrPct: preview.vitSprDrPct,
                    whitePct: preview.whitePct,
                  },
                }
              : {}),
          });
        });
      } else if (this.weaponRules >= 28 && this.companionRosterSlots?.length && this.accountRosterById) {
        const validated = validateAndFreezeCompanionRoster({
          mainCharacterId: this.profile.characterId,
          requestedSlots: this.companionRosterSlots,
          rosterById: this.accountRosterById,
          dispatchedCharacterIds: this.dispatchedCharacterIds,
        });
        validated.frozen.forEach((fc, idx) => {
          const baseOwnerMainStat = this.computeOwnerBaseMainStatV26(fc.jobId);
          const preview = computeCompanionAuraAttack(
            fc.inheritedAtk,
            baseOwnerMainStat,
            Boolean(eqOnSpawn?.tacticalFullAuraActive),
          );
          this.companionApcs.push({
            id: idx + 1,
            classId: fc.jobId,
            name: `${fc.displayName} · 同行副官`,
            x: this.player.x - 45 - idx * 36,
            y: clamp(this.player.y + (idx === 0 ? -42 : 42), WALKABLE_Y_MIN + 20, WALKABLE_Y_MAX - 20),
            facing: 1,
            attackCooldownTicks: 40 + idx * 25,
            inheritedAtk: fc.inheritedAtk,
            baseOwnerMainStat,
            stats: {
              baseOwnerMainStat,
              auraStrIntBonus: preview.auraStrIntBonus,
              auraVitSprBonus: preview.auraVitSprBonus,
              vitSprDrPct: preview.vitSprDrPct,
              whitePct: preview.whitePct,
            },
          });
        });
      } else {
        const assists = (this.profile.explorerAssists ?? []).slice(0, 2);
        const wpnAtk =
          (this.combatWeapon?.physAtk ?? 120) *
          (1 + getReinforceAtkBonusPct(this.combatWeapon?.reinforceLevel ?? 0) / 100);
        assists.forEach((cid, idx) => {
          const meta = JOB_LABELS_CN[cid];
          const baseOwnerMainStat = this.weaponRules >= 26 ? this.computeOwnerBaseMainStatV26(cid) : undefined;
          const inheritedAtk = Math.round(Math.max(400, wpnAtk * 1.35 + this.profile.level * 22));
          const preview =
            this.weaponRules >= 26 && baseOwnerMainStat !== undefined
              ? computeCompanionAuraAttack(inheritedAtk, baseOwnerMainStat, Boolean(eqOnSpawn?.tacticalFullAuraActive))
              : null;
          this.companionApcs.push({
            id: idx + 1,
            classId: cid,
            name: `${meta.base} · 同行副官`,
            x: this.player.x - 45 - idx * 36,
            y: clamp(this.player.y + (idx === 0 ? -42 : 42), WALKABLE_Y_MIN + 20, WALKABLE_Y_MAX - 20),
            facing: 1,
            attackCooldownTicks: 40 + idx * 25,
            inheritedAtk,
            ...(baseOwnerMainStat !== undefined ? { baseOwnerMainStat } : {}),
            ...(preview
              ? {
                  stats: {
                    baseOwnerMainStat: baseOwnerMainStat!,
                    auraStrIntBonus: preview.auraStrIntBonus,
                    auraVitSprBonus: preview.auraVitSprBonus,
                    vitSprDrPct: preview.vitSprDrPct,
                    whitePct: preview.whitePct,
                  },
                }
              : {}),
          });
        });
      }
    }

    if (!isResume && !this.clearedRoomCoords.has(coord) && !this.isDeathTower && !this.isAlbertChallenge &&
        (!this.isArenaMatch || this.weaponRules < 15)) {
      this.profile.vitality = Math.max(0, this.profile.vitality - 1);
    }

    // Spawn enemies if room is not cleared yet
    this.enemies = [];
    this.fieldOrder=undefined;
    this.mirrorChallenge=this.weaponRules>=31&&this.isTrueAwakeningTrial?new MirrorChallenge():undefined;
    this.reinforcements = undefined;
    if (!this.clearedRoomCoords.has(coord)) {
      this.reinforcements = room.patrol?.reinforcements;
      const outflanked=room.type==='boss'&&this.outpostTaken;
      this.spawnRoomMonsters(outflanked?{...room,spawns:room.spawns.filter(s=>s.split(':')[0]===this.dungeon.bossId)}:room);
      if(this.weaponRules>=31)this.fieldOrder=FieldOrder.enter(room,this.enemies);
      if(outflanked)for(const e of this.enemies){
        e.aiCooldownTicks+=54;
        e.toughness.current=Math.max(1,Math.round(e.toughness.max*.65));
      }
      if (room.type==='boss' && (this.routeBonus==='breach' ||
          (this.dungeon.id==='anton_leg_pillar' && this.puzzleSolvedBonus))) {
        for(const e of this.enemies) if(e.def.id===this.dungeon.bossId)
          e.toughness.current=Math.max(1,Math.round(e.toughness.current*.8));
      }
      // M2 Very Hard Hell Party Crimson Pillar Intrusion (spawns in pre-boss room or boss room!)
      const isHellTargetRoom =
        this.hellMode &&
        !this.hellPillarSpawned &&
        !this.hellIntrusionCleared &&
        (room.type === 'fairy_shrine' ||
          (room.type === 'boss' && !this.dungeon.rooms.some((r) => r.type === 'fairy_shrine')));
      if (isHellTargetRoom) {
        this.hellPillarSpawned = true;
        this.spawnHellPartyGuardian();
        if (hasAbyssEscort(this)) this.spawnHellEscort();
      }
      if (room.fairyType && !this.collectedFairies.has(coord)) {
        const labels: Record<FairyType, string> = {
          fire_atk: '火精灵 (攻击+20%)',
          ice_cd: '冰精灵 (冷却-25%)',
          wind_speed: '风精灵 (三速+25%)',
          heal_holy: '圣光精灵 (回复50%血蓝)',
        };
        this.roomFairy = {
          type: room.fairyType,
          x: this.roomGeometry.worldWidth / 2,
          y: 285,
          collected: false,
          label: labels[room.fairyType],
        };
      }
    }

    // M3 Otherverse Single-Player Puzzle Activation in room 1_0:
    // F06: Strictly legacy `< v28`! Under `v28+`, SoloEncounterRuntime replaces legacy switch pads completely!
    if (this.weaponRules < 28 && this.dungeon.puzzleObjective && coord === '1_0' && !this.puzzleSolvedBonus) {
      const maxTicks = Math.round(this.dungeon.puzzleObjective.windowSec * FIXED_FPS);
      this.activePuzzle = {
        def: this.dungeon.puzzleObjective,
        activatedSwitchIds: [],
        ordered: this.dungeon.id==='ov_void_rift' || (this.weaponRules>=15 && this.dungeon.id==='anton_leg_pillar'),
        precise: this.weaponRules>=15,
        remainingTicks: maxTicks,
        maxTicks,
        solved: false,
        failed: false,
      };
    } else {
      this.activePuzzle = null;
    }

    this.roomTransitionBanner = {
      text:
        this.hellMode &&
        this.hellPillarSpawned &&
        !this.hellIntrusionCleared &&
        this.enemies.some((e) => e.def.id === ABYSS_GUARDIAN)
          ? this.hellTier==='blue' ? '蓝柱深渊 · 守卫出现'
            : hasAbyssEscort(this) ? '红柱深渊 · 守卫与四名援军' : '红柱深渊 · 守卫出现'
          : room.side ? room.side.name + ' · ' + trailRewards[room.side.reward]
          : room.patrol ? room.patrol.name + ' · ' + (envDef?.title ?? patrolLabel[room.patrol.formation])
          : roomTitle(this.dungeon,room)+(room.type==='boss'&&this.outpostTaken?' · 侧翼已破':''),
      ticksLeft: 95,
    };

    if (!isResume) this.saveGate();
  }

  private saveGate() {
    if (!this.saveManager || this.isReplayPlayback || this.isAlbertChallenge) return;
    const snapshot = this.buildRoomSnapshot();
    this.commitProgress(() => this.saveManager!.saveRoomGateLinked(this.profile, snapshot));
  }

  private commitProgress(write: () => {ok:boolean; error?:string}, done: () => void = () => {}) {
    const result = write();
    if (!result.ok) {
      this.retryWrite = () => this.commitProgress(write, done);
      this.settlementPersistError = result.error ?? '无法保存进度';
      this.status = 'settlement_persist_failed';
      return;
    }
    this.retryWrite = null;
    this.settlementPersistError = null;
    if (this.saveManager) this.saveManager.afterCommit(done);
    else done();
  }

  private spawnHellPartyGuardian(): void {
    const hellDef = this.m1Data.monsterById[ABYSS_GUARDIAN];
    if (!hellDef) return;
    const diff = DIFFICULTY_PARAMS[this.difficulty];
    const stageLv = Math.max(50, this.dungeon.recommendedLevel[1]);
    const baseMobHp = Math.round(280 + stageLv * 115 + stageLv * stageLv * 12);
    const baseMobAtk = Math.round(35 + stageLv * 14);
    const pressure = campaignPressure(this.dungeon,this.difficulty,'elite',this.weaponRules);
    const maxHp = Math.round(baseMobHp * hellDef.hpMult * diff.hpMult * (this.hellTier==='blue' ? .54 : .72) * pressure.hp);
    const atkPower = Math.round(
      baseMobAtk * hellDef.atkMult * diff.atkMult * (this.assistActive ? 0.65 : 1.0),
    );
    this.enemies.push({
      uid: this.nextEnemyUid++,
      def: hellDef,
      affixes: ['fiery'],
      affixOrigin: 'scripted_guardian',
      x: 920,
      y: 380,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: -1,
      hp: maxHp,
      maxHp,
      atkPower,
      state: 'idle',
      hitstopTicks: 0,
      hitstunTicks: 0,
      downedTicks: 0,
      invulnTicks: 0,
      toughness: createToughnessState(hellDef.toughnessMax, 3.5, 2.0, 110),
      statuses: [],
      aiState: 'idle',
      aiTick: 0,
      aiCooldownTicks: 50,
      aiMoveLabel: hellDef.signatureMoveLabel,
      aiMoveIcon: 'fist',
      aiMoveShape: 'ring',
      aiMoveZMax: 110,
      aiMoveHalfW: 160,
      aiMoveHalfY: 85,
      aiMoveOffsetX: 0,
      aiHitLanded: false,
      phase2Triggered: false,
      flameShieldActive: false,
      summonedAdds: 0,
      activeHitboxes: [],
    });
  }

  private spawnHellEscort() {
    const guard=this.enemies.find(e=>e.def.id===ABYSS_GUARDIAN);
    if(!guard)return;
    for(const [i,escort] of ABYSS_ESCORTS.entries()) {
      const def=this.m1Data.monsterById[escort.id];
      const hp=Math.round(guard.maxHp*.12);
      this.enemies.push({...guard,uid:this.nextEnemyUid++,def,affixes:[],statuses:[],activeHitboxes:[],
        duelStyle:escort.style,duelSequence:i,aiCooldownTicks:65+i*23,
        x:660+i*118,y:i%2?472:302,hp,maxHp:hp,atkPower:Math.round(guard.atkPower*.48),
        aiMoveLabel:def.signatureMoveLabel,toughness:createToughnessState(70,2.5,1.5,85)});
    }
  }

  private spawnRoomMonsters(room: DungeonRoomDef): void {
    const diff = DIFFICULTY_PARAMS[this.difficulty];
    const roster = challengeRoster(this.dungeon, room, this.weaponRules);
    const stageLv = Math.round((this.dungeon.recommendedLevel[0] + this.dungeon.recommendedLevel[1]) / 2);
    const baseMobHp = Math.round(280 + stageLv * 115 + stageLv * stageLv * 12);
    const baseMobAtk = Math.round(35 + stageLv * 14);
    const affixPool: ChampionAffix[] = ALL_TEN_CHAMPION_AFFIXES;
    // Large silhouettes need headroom on entry. Keep the escorts in their
    // lanes and retain the original spawn coordinates for older recordings.
    const giant = this.weaponRules>=31 && room.type==='boss'
      ? getGiantBossProfile(this.dungeon.id,room.coord) : null;

    let slotIdx = 0;
    for (const entry of room.spawns) {
      const [monsterId, countStr] = entry.split(':');
      const count = Number(countStr ?? '1');
      const template = this.m1Data.monsterById[monsterId];
      if (!template) continue;
      // The trial and the tenth arena tier borrow the tower duelist's moves.
      // Give each encounter its own nameplate, hit log and death recap without
      // mutating the shared monster or changing older replay data.
      let def=template;
      if(this.weaponRules>=31 && monsterId==='boss_soldoros_f100'){
        if(this.isTrueAwakeningTrial){
          def={...template,name:'心魔 · '+mirrorOpponent(this.profile.jobId),shortName:'心魔'};
        }else if(this.isArenaMatch){
          def={...template,name:getArenaTierMeta(this.arenaTier).opponentName,shortName:'寂锋镜像'};
        }
      }

      for (let i = 0; i < count; i++) {
        const pairedGuards=this.weaponRules>=31 && room.type==='boss' && def.tier==='elite' &&
          def.id===this.dungeon.bossId && count>1;
        const pincer=pairedGuards || room.patrol?.formation==='pincer'||room.patrol?.formation==='hold' ||
          (room.patrol?.formation==='relay' && !this.reinforcements);
        const laneX=room.patrol?.formation==='pursuit'?(slotIdx===0?1005:475+slotIdx*115):
          pincer ? [300,990,455,840][slotIdx%4] : room.patrol ? 830+(slotIdx%3)*116 : 640+(slotIdx%3)*165;
        const rawSpawnX = clamp(
          laneX + (this.rng.combat.nextFloat() - 0.5) * 70,
          pincer ? 240 : 440,
          WALKABLE_X_MAX - 85,
        );
        let spawnX =
          this.roomGeometry.worldWidth > WORLD_WIDTH
            ? this.roomGeometry.mapLegacyX(rawSpawnX, Math.max(def.hurtboxHalfW, 45))
            : rawSpawnX;
        const spawnY = clamp(
          (giant?.bossId===def.id ? 398 : 290 + (slotIdx % 4) * (pairedGuards?155:65)) +
            (this.rng.combat.nextFloat() - 0.5) * 30,
          WALKABLE_Y_MIN + 24,
          WALKABLE_Y_MAX - 24,
        );
        if(this.weaponRules>=30 && this.dungeon.legacyRooms &&
          Math.abs(this.player.x-spawnX)<150 && Math.abs(this.player.y-spawnY)<100) {
          const dir=this.player.x<this.roomGeometry.worldWidth*.6?1:-1;
          spawnX=clamp(this.player.x+dir*(235+slotIdx*37),WALKABLE_X_MIN+60,this.roomGeometry.walkXMax-60);
        }
        slotIdx += 1;

        const affixes: ChampionAffix[] = [];
        if (def.tier === 'normal' && diff.affixCount > 0 && i === 0) {
          for (let a = 0; a < diff.affixCount; a++) {
            const pick = affixPool[this.rng.combat.nextInt(0, affixPool.length - 1)];
            if (!affixes.includes(pick)) affixes.push(pick);
          }
        }

        const champMult = affixes.length > 0 ? 1.45 : 1.0;
        const duel = this.weaponRules>=15 && this.isArenaMatch ? getArenaTierMeta(this.arenaTier) : null;
        const tower = this.weaponRules>=15 && this.isDespairTower && this.despairFloor%10!==0;
        const duelPlan = this.weaponRules>=16 ? duelPlanFor(duel?.tier??(tower?this.despairFloor:0),tower) : undefined;
        const pressure = roomPressure(this.dungeon,room,def,this.difficulty,this.weaponRules);
        const opponent = def.id === this.dungeon.bossId ? roster?.leader : roster?.escort;
        const role = this.mirrorChallenge ? 5.8 : 1;

        const maxHp = opponent?.hp ?? Math.round(baseMobHp * def.hpMult * diff.hpMult * champMult * (duel?.hpScale??1) * pressure.hp * role);
        const atkPower = opponent ? Math.round(opponent.attack * (this.assistActive ? .65 : 1)) : Math.round(
          baseMobAtk * def.atkMult * diff.atkMult * (this.assistActive ? 0.65 : 1.0) * (duel?.atkScale??1),
        );

        this.enemies.push({
          uid: this.nextEnemyUid++,
          def,
          affixes,
          affixOrigin: affixes.length > 0 ? 'champion' : undefined,
          duelPlan,
          duelStyle:duelPlan ? planRole(duelPlan) : duel && duel.tier<10 ? opponentRoles[duel.tier-1] :
            tower ? opponentRoles[(this.despairFloor+Math.floor(this.despairFloor/10))%10] : undefined,
          duelSequence:duel?.tier ?? (tower ? this.despairFloor : undefined),
          matekaShieldActive:this.weaponRules>=15 && def.aiStyle==='anton_mateka_boss'?true:undefined,
          x: spawnX,
          y: spawnY,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          facing: -1,
          hp: maxHp,
          maxHp,
          atkPower,
          state: 'idle',
          hitstopTicks: 0,
          hitstunTicks: 0,
          downedTicks: 0,
          invulnTicks: 0,
          toughness: createToughnessState(def.toughnessMax, 3.5, 2.0, def.tier === 'boss' ? 110 : 999),
          statuses: [],
          aiState: 'idle',
          aiTick: 0,
          aiCooldownTicks: Math.round((35 + slotIdx * 18) * (roster?.opening ?? pressure.opening)),
          aiMoveLabel: def.signatureMoveLabel,
          aiMoveIcon: def.tier === 'boss' ? 'fist' : 'spear',
          aiMoveShape: 'rect',
          aiMoveZMax: 95,
          aiMoveHalfW: 80,
          aiMoveHalfY: 36,
          aiMoveOffsetX: 85,
          aiHitLanded: false,
          phase2Triggered: false,
          flameShieldActive: false,
          summonedAdds: 0,
          activeHitboxes: [],
        });

        // R07: Align initial Tog 4-orb cluster strictly to the spawned Tog boss position!
        if (def.aiStyle === 'anton_tog_boss' && this.togEncounter) {
          this.togEncounter.spawnFourOrbs({ x: spawnX, y: spawnY });
        }

        // P1-16 / S09: Apostle Lotus spawns 4 real targetable Deep-Sea Tentacles that must be severed to expose its head!
        if (def.aiStyle === 'lotus_apostle_boss') {
          const tentacleDef = this.m1Data.monsterById[PHASE_ADDS.lotus_apostle_boss];
          if (tentacleDef) {
            const tentacleOffsets: Array<[number, number]> = [
              [-180, -72],
              [-140, 74],
              [-250, -34],
              [-220, 48],
            ];
            for (const [ox, oy] of tentacleOffsets) {
              const tMaxHp = Math.max(120, Math.round(maxHp * 0.16));
              this.enemies.push({
                uid: this.nextEnemyUid++,
                def: tentacleDef,
                affixes: [],
                x: clamp(spawnX + ox, 360, this.roomGeometry.walkXMax - 80),
                y: clamp(spawnY + oy, WALKABLE_Y_MIN + 24, WALKABLE_Y_MAX - 24),
                z: 0,
                vx: 0,
                vy: 0,
                vz: 0,
                facing: -1,
                hp: tMaxHp,
                maxHp: tMaxHp,
                atkPower: Math.round(atkPower * 0.55),
                state: 'idle',
                hitstopTicks: 0,
                hitstunTicks: 0,
                downedTicks: 0,
                invulnTicks: 0,
                toughness: createToughnessState(tentacleDef.toughnessMax, 3.0, 2.0, 999),
                statuses: [],
                aiState: 'idle',
                aiTick: 0,
                aiCooldownTicks: 80,
                aiMoveLabel: tentacleDef.signatureMoveLabel,
                aiMoveIcon: 'spear',
                aiMoveShape: 'rect',
                aiMoveZMax: 24,
                aiMoveHalfW: 72,
                aiMoveHalfY: 28,
                aiMoveOffsetX: 60,
                aiHitLanded: false,
                phase2Triggered: false,
                flameShieldActive: false,
                summonedAdds: 0,
                activeHitboxes: [],
              });
            }
          }
        }
      }
    }
  }

  /** Use consumable hotkeys 1 (Remi), 2 (Warlord), 3 (Fate Coin), 4 (Mind Stimulant), 5 (Super Armor), 6 (World Toy V35). */
  public useConsumable(slot: 1 | 2 | 3 | 4 | 5 | 6): string | null {
    if (this.status !== 'playing' || this.paused) return null;
    if (this.isArenaMatch && this.weaponRules >= 15) return '公平天梯禁用药水';
    if (this.isDeathTower) {
      this.pushFloat(this.player.x, this.player.y, 108, 0, 'status', caption("暮钟塔禁用外部药水!"));
      return caption("暮钟塔禁用外部药水（通关本层可选择死神祝福回复）");
    }
    if (slot === 6) {
      const res = this.useWorldToy();
      if (res.used) {
        return res.cleansedCount > 0
          ? '净化铃: 解除全部异常并免疫 10s'
          : '净化铃: 全异常状态免疫 10s';
      }
      if (res.blockedReason === 'on_cooldown') {
        return `${caption("净化铃冷却中 (")}${Math.ceil(res.nextCooldownTicks / FIXED_FPS)}s)`;
      }
      if (res.blockedReason === 'forbidden_mode') {
        return caption("公平天梯/暮钟塔禁用净化铃");
      }
      return null;
    }
    const c = this.profile.consumables;
    if (slot === 4 && (c.mindStimulant ?? 0) > 0) {
      c.mindStimulant = (c.mindStimulant ?? 0) - 1;
      this.mindStimulantTicks = 600 * FIXED_FPS; // 10 min -20% CD!
      this.pushFloat(this.player.x, this.player.y, 105, 0, 'poise_break', '精神刺激灵药 -20%CD!');
      return '精神刺激灵药生效：全技能冷却 -20% (10分钟)';
    }
    if (slot === 5 && (c.superArmorPotion ?? 0) > 0) {
      c.superArmorPotion = (c.superArmorPotion ?? 0) - 1;
      this.superArmorPotionTicks = 30 * FIXED_FPS;
      this.pushFloat(this.player.x, this.player.y, 105, 0, 'poise_break', '霸体护甲药水 30s金身!');
      return '霸体护甲药水生效：30秒全程金身霸体';
    }
    if (slot === 1 && c.remiKiss > 0) {
      c.remiKiss -= 1;
      const healHp = Math.round(this.player.maxHp * 0.35);
      const healMp = Math.round(this.player.maxMp * 0.35);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + healHp);
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + healMp);
      let cleansedCount = 0;
      if (this.weaponRules >= 34 && this.player.statuses) {
        const cl = applyCleanseImmunityV34(this.player.statuses, this.tick, {
          isArenaMatch: this.isArenaMatch,
          isDeathTower: this.isDeathTower,
        });
        if (cl.allowed) {
          cleansedCount = cl.cleansedCount;
          this.prevPlayerDirMask = 0;
          this.statusCleanseImmunityUntil = cl.immunityUntil;
        }
      } else if (this.weaponRules >= 26 && this.player.statuses && this.player.statuses.length > 0) {
        cleansedCount = this.player.statuses.length;
        this.player.statuses = [];
        this.prevPlayerDirMask = 0;
      }
      this.pushFloat(
        this.player.x,
        this.player.y,
        90,
        healHp,
        'heal',
        cleansedCount > 0 ? '旅者的甘露 · 净化异常' : '旅者的甘露',
      );
      return cleansedCount > 0
        ? '旅者的甘露: 恢复 35% 血蓝并解除异常状态'
        : '旅者的甘露: 恢复 35% 血蓝';
    }
    if (slot === 2 && c.warlordPotion > 0) {
      c.warlordPotion -= 1;
      this.player.buffs.push({
        id: 'buff_warlord',
        name: '斗神之吼',
        remainingTicks: 60 * FIXED_FPS,
        strBonus: 0,
        attackSpeedPct: 0,
        moveSpeedPct: 0,
        skillAttackPct: 12,
        physCritPct: 0,
        bleedingTargetBonusPct: 0,
      });
      this.pushFloat(this.player.x, this.player.y, 105, 0, 'poise_break', '斗神之吼 +12%技攻');
      return '斗神之吼秘药生效 (+12% 技攻 60s)';
    }
    if (slot === 3 && c.fateCoin > 0) {
      c.fateCoin -= 1;
      if (this.rng.combat.chance(0.5)) {
        const loss = Math.round(this.player.maxHp * 0.25);
        this.player.hp = Math.max(1, this.player.hp - loss);
        this.pushFloat(this.player.x, this.player.y, 105, loss, 'status', '命运硬币·天雷劈中!');
        return '命运硬币: 天雷劈中 -25% HP (压血唤醒!)';
      } else {
        const heal = Math.round(this.player.maxHp * 0.3);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
        this.player.buffs.push({
          id: 'buff_fate_coin',
          name: '命运祝福',
          remainingTicks: 30 * FIXED_FPS,
          strBonus: 150,
          attackSpeedPct: 8,
          moveSpeedPct: 8,
          skillAttackPct: 0,
          physCritPct: 0,
          bleedingTargetBonusPct: 0,
        });
        this.pushFloat(this.player.x, this.player.y, 105, heal, 'heal', '命运天赐 +150力量!');
        return '命运硬币: 天赐祝福 +30% HP & +150力量';
      }
    }
    return null;
  }

  /** Spend 1 Revive Coin to revive on the spot — resets ONLY normal skills, preserves Awakening CDs (P0-09 / G5-V)! */
  public useReviveCoin(): boolean {
    if (this.status !== 'player_dead' || this.revivesRemaining <= 0) return false;
    this.revivesRemaining -= 1;
    this.revivesUsed++;
    this.profile.reviveCoins = Math.max(0, this.profile.reviveCoins - 1);
    this.player.hp = this.player.maxHp;
    this.player.mp = this.player.maxMp;
    this.player.backstep=undefined;
    this.player.state = 'idle';
    this.player.activeSkill = null;
    this.player.skillTick = 0;
    this.player.hitstopTicks = this.player.hitstunTicks = 0;
    this.player.quickReboundTicks = this.player.quickReboundRecoveryTicks = 0;
    this.player.quickReboundCdTicks = 0;
    this.player.basicComboStep = 0;
    this.player.basicComboResetTick = -1;
    this.player.guardRequiresRelease = false;
    this.player.leapBuffTicks = 0;
    this.player.leapCooldownTicks = 0;
    this.worldToyCooldownTicks = 0;
    this.clearV34TransientOnInterrupt();
    this.skillPrimitives.clearForRoomTransition(this.buildSkillPrimitiveAdapter());
    this.v35ClassSystems.reset();
    if (this.weaponRules >= 36) {
      this.cancelGraph.resetRoomTransient();
      this.classPassives.resetRoomTransient();
      this.v36VoyageGuaranteedCritUntilTick = -1;
      this.v36VoyageSupportAuraUntilTick = -1;
      this.v36VoyageSupportAuraAtkPct = 0;
      this.v36VoyageSupportAuraSpdPct = 0;
      this.v36VoyageSupportAuraDrRatio = 0;
    }
    this.v35SuperArmorUntilTick = 0;
    this.player.downedBounceTick = undefined;
    this.v35PrevSpaceHeld = false;
    this.v35PrevSkillZHeld = false;
    this.v35PrevQuickSlots = {};
    this.v36ActiveCastInputSource = null;
    this.v36PendingSecondaryTriggers = [];
    this.v36AirCastCounts = {};
    this.v36CurrentStepConsumedKeys.clear();
    this.v36CurrentStepIntent = undefined;
    this.primitiveCastSkills.clear();
    this.primitiveSuperArmorActive = false;
    this.resetPlayerProtection();
    if (this.weaponRules >= 26 && this.player.statuses) {
      this.player.statuses = [];
      this.playerCcImmunityUntil = {};
      this.prevPlayerDirMask = 0;
      this.playerLastShatterTick = undefined;
      this.statusCleanseImmunityUntil = 0;
    }
    this.castStatusOnceTargets.clear();
    this.player.z = this.player.vx = this.player.vy = this.player.vz = 0;
    this.player.activeHitboxes = [];
    this.player.hasHitCurrentAction = false;
    this.trapped = undefined;
    this.preBufferedSkill = null;
    this.control.clear();
    this.hitstopInput.clear();
    this.inputParser.reset();
    this.player.invulnTicks = 120; // 2.0s revive protection
    // P0-09 Invariant: Preserve R (1st Awakening), T (2nd Awakening), Y (True Awakening) cooldowns across revive!
    const awakeningSkillIds = new Set(
      this.getAvailableSkills()
        .filter((s) => s.slotKey === 'R' || s.slotKey === 'T' || s.slotKey === 'Y')
        .map((s) => s.id),
    );
    const preservedAwakeningCds: Record<string, number> = {};
    for (const [sid, rem] of Object.entries(this.player.cooldowns)) {
      if (rem > 0 && awakeningSkillIds.has(sid)) {
        preservedAwakeningCds[sid] = rem;
      }
    }
    this.player.cooldowns = preservedAwakeningCds;
    for (const sid of Object.keys(this.skillCooldownTotals)) {
      if (!awakeningSkillIds.has(sid)) delete this.skillCooldownTotals[sid];
    }
    this.status = 'playing';
    this.deathRecap = null;
    // Push surrounding enemies back safely on revive burst
    for (const e of this.enemies) {
      const dir = e.x >= this.player.x ? 1 : -1;
      e.x = clamp(e.x + dir * 130, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
    }
    this.refreshLogicalViewport();
    this.pushFloat(this.player.x, this.player.y, 100, 0, 'poise_break', '复活币复活! 2s无敌 (觉醒CD保留)');
    return true;
  }

  /** Retry current room cleanly from room entrance (Gate 8 room-gate recovery). */
  public retryCurrentRoomFromGate(): void {
    if (this.weaponRules>=30 && this.clearedRoomCoords.has(this.currentRoomCoord)) return;
    this.status = 'playing';
    this.deathRecap = null;
    this.player.hp = Math.max(Math.round(this.player.maxHp * 0.7), this.player.hp);
    this.player.mp = this.player.maxMp;
    this.clearedRoomCoords.delete(this.currentRoomCoord);
    this.enterRoom(this.currentRoomCoord, 'west', true);
  }

  /** Main 60Hz Fixed-Step Simulation Loop for Multi-Enemy Dungeon Room. */
  public step(input: RawInputState): CombatEvent[] {
    this.events = [];
    if (this.paused || this.status !== 'playing' || this.waitingForSave) return this.events;
    if (this.waitingForPracticeInput) {
      if (!(input.left || input.right || input.up || input.down || input.attack || input.jump ||
            input.skillZ || input.space || Object.values(input.quickSlots).some(Boolean))) return this.events;
      this.waitingForPracticeInput = false;
    }

    if (this.queuedLorienSlot) this.applyQueuedLorienWeapon();
    if (input.weaponRelease) this.triggerSaviorLiberation();
    this.tick += 1;
    if(this.weaponRules>=13)this.discipline.tick(this.tick);
    if (this.screenShakeTicks > 0) this.screenShakeTicks -= 1;
    if (this.doorCooldownTicks > 0) this.doorCooldownTicks -= 1;
    if (this.roomTransitionBanner && this.roomTransitionBanner.ticksLeft > 0) {
      this.roomTransitionBanner.ticksLeft -= 1;
      if (this.roomTransitionBanner.ticksLeft <= 0) this.roomTransitionBanner = null;
    }
    if (this.awakeningCutInBanner && this.awakeningCutInBanner.ticksLeft > 0) {
      this.awakeningCutInBanner.ticksLeft -= 1;
      if (this.awakeningCutInBanner.ticksLeft <= 0) this.awakeningCutInBanner = null;
    }
    if (this.supportDollCooldownTicks > 0) this.supportDollCooldownTicks -= 1;
    if (this.explorerAssistCooldownTicks > 0) this.explorerAssistCooldownTicks -= 1;
    if (this.saviorLiberationTicks > 0) this.saviorLiberationTicks -= 1;
    if (this.weaponRules >= 29) {
      const activeUid = this.combatWeapon?.uid;
      if (activeUid) {
        this.weaponSwap.setSaviorStateForUid(activeUid, this.saviorEnergy, this.saviorLiberationTicks);
      }
      this.weaponSwap.tickStowedTimers(activeUid);
    }
    if (this.mindStimulantTicks > 0) this.mindStimulantTicks -= 1;
    if (this.superArmorPotionTicks > 0) this.superArmorPotionTicks -= 1;
    if (this.weaponRules >= 26 && this.refinedRingIcdTicks > 0) {
      this.refinedRingIcdTicks -= 1;
    }

    // Record compact deterministic input tape during Fengzhen Arena matches!
    if (this.isArenaMatch) {
      if (this.weaponRules >= 36 && !this.v36ArenaLocksFrozen) {
        this.v36ArenaLocksFrozen = true;
        if (this.v36HotbarLayoutOverride) {
          this.v36FrozenHotbarLayout = structuredClone(this.v36HotbarLayoutOverride);
        }
      }
      const mask = encodeInputMask(
        this.releaseSinceLastStep ? { ...input, weaponRelease: true } : input,
        this.weaponRules,
      );
      if (mask !== this.arenaLastMask) {
        this.arenaRecordedFrames.push([this.tick - 1, mask]);
        this.arenaLastMask = mask;
      }
    }

    if(this.weaponRules>=18 && !this.isArenaMatch && this.saveManager && this.enemies.length) {
      if(this.weaponRules>=36){
        const pos=this.recordedTicks%this.recentInputs.length;
        this.recentPageState[pos]=this.activeHotbarPage|(this.prevHotbarPageToggle?2:0)|(this.player.facing===-1?4:0);
        if(!this.recordedLayout){
          const layout=this.getActiveHotbarSlotsV36().resolvedLayout;
          this.recordedLayout={layoutVersion:1,pageA:{...layout.pageA},pageB:{...layout.pageB},followActiveOptions:false};
        }
      }
      this.recentInputs[this.recordedTicks++%this.recentInputs.length]=encodeInputMask(
        this.releaseSinceLastStep ? {...input,weaponRelease:true}:input,
        this.weaponRules,
      );
    }
    this.releaseSinceLastStep = false;
    const spaceEdge = Boolean(input.space && !this.prevSpaceHeld);
    const attackEdge = Boolean(input.attack && !this.prevAttackHeld);
    const dirEdge: RhythmDirection | null =
      input.left && !this.prevDirHeld.left
        ? 'left'
        : input.right && !this.prevDirHeld.right
          ? 'right'
          : input.up && !this.prevDirHeld.up
            ? 'up'
            : input.down && !this.prevDirHeld.down
              ? 'down'
              : null;
    this.prevSpaceHeld = Boolean(input.space);
    this.prevAttackHeld = Boolean(input.attack);
    this.prevDirHeld = {
      left: Boolean(input.left),
      right: Boolean(input.right),
      up: Boolean(input.up),
      down: Boolean(input.down),
    };

    // F11: Advance Tactical Wheel timers & clear expired/dead orders
    if (this.weaponRules >= 28) {
      this.tacticalWheel.tick(
        this.tick,
        new Set(this.enemies.filter((en) => en.hp > 0).map((en) => en.uid)),
      );
    }

    // R05: Compute pre-step interaction ownership BEFORE stepping solo/regional/tog mechanics so Space never leaks into combat skills!
    const preSoloInteract = Boolean(
      this.weaponRules >= 28 &&
        this.soloEncounter &&
        !this.soloEncounter.solved &&
        this.soloEncounter.isInteractInRange(this.player.x, this.player.y),
    );
    const preEnvInteract = Boolean(
      this.weaponRules >= 28 &&
        this.regionalEnv &&
        (this.regionalEnv.mechMounted ||
          (Math.hypot(this.player.x - this.regionalEnv.interactionPoint.x, this.player.y - this.regionalEnv.interactionPoint.y) <= 150 &&
            ((this.regionalEnv.def.kind === 'at5t_mech' && this.regionalEnv.mechHp>0) ||
              (this.regionalEnv.def.kind === 'poison_fog_flint' && this.regionalEnv.fogActive)))),
    );
    const preTogInteract = Boolean(
      this.weaponRules >= 28 &&
        this.togEncounter &&
        this.togEncounter.orbs.some((o) => o.alive && !o.absorbed),
    );
    const interactionConsumesSpace =
      (spaceEdge || Boolean(input.space)) && (preSoloInteract || preEnvInteract || preTogInteract);
    const mechMountedBeforeStep = Boolean(this.weaponRules >= 28 && this.regionalEnv?.mechMounted);

    // F06: Drive SoloEncounterRuntime live under v28+ (strictly replaces legacy switch bypass!)
    if (this.weaponRules >= 28 && this.soloEncounter) {
      const outcome = this.soloEncounter.step({
        tick: this.tick,
        playerX: this.player.x,
        playerY: this.player.y,
        playerZ: this.player.z,
        interactHeld: Boolean(input.space),
        interactEdge: spaceEdge,
        attackEdge,
        facing: this.player.facing,
        dirEdge,
        inInnerWorld: this.soloEncounter.def.kind === 'inner_world_pillars' ? true : undefined,
        companionGuardPoint: this.tacticalWheel.activeOrder?.guardPoint ?? null,
        walkXMax: this.roomGeometry.walkXMax,
      });
      if (outcome.solvedNow) {
        this.solvedSoloEncounterRooms.add(this.currentRoomCoord);
        if (outcome.rewardClaim && !this.puzzleSolvedBonus) {
          this.puzzleSolvedBonus = true;
          this.player.fairyAttackBonusPct += 20;
          this.pushFloat(
            this.player.x,
            this.player.y,
            126,
            0,
            'poise_break',
            outcome.banner ?? '★ 单人机关破解成功！本局攻击 +20%！',
          );
        }
        if (this.clearedRoomCoords.has(this.currentRoomCoord)) this.saveGate();
      } else if (outcome.failedNow) {
        this.pushFloat(
          this.player.x,
          this.player.y,
          120,
          0,
          'status',
          outcome.banner ?? '机关超时/失败，按 F1 / LB 一秒无损复位！',
        );
      }
    }

    // F07: Drive all 11 Regional Environment Mechanics live under v28+!
    if (this.weaponRules >= 28 && this.regionalEnv && (this.weaponRules<30 || !this.clearedRoomCoords.has(this.currentRoomCoord)
      || this.regionalEnv.mechMounted || this.regionalEnv.def.kind==='shadow_seal_pillar')) {
      const device=this.regionalEnv;
      if(this.weaponRules>=31)device.coolCannon();
      const heldStrike=this.weaponRules>=30&&input.attack&&this.tick-device.lastObjectHit>=15&&
        (!device.mechMounted||this.weaponRules>=31);
      if(attackEdge || heldStrike)device.lastObjectHit=this.tick;
      this.stepRegionalEnvironmentV28(spaceEdge, attackEdge || !!heldStrike);
    }

    // F08: Drive Black Smoke Tog 4-Orb player intercept / channel opening live under v28+!
    if (this.weaponRules >= 28 && this.togEncounter) {
      const liveOrbs = this.togEncounter.orbs.filter((o) => o.alive && !o.absorbed);
      if (liveOrbs.length > 0 && spaceEdge) {
        const nearest = [...liveOrbs].sort(
          (a, b) => Math.hypot(a.x - this.player.x, a.y - this.player.y) - Math.hypot(b.x - this.player.x, b.y - this.player.y),
        )[0]!;
        if (this.togEncounter.openChannelForOrb(nearest.element, true)) {
          this.pushFloat(
            nearest.x,
            nearest.y,
            72,
            0,
            'poise_break',
            `★ 引导【${nearest.element.toUpperCase()}】球直入吞噬口！`,
          );
        }
      } else if (liveOrbs.length > 0 && attackEdge) {
        const hitOrb = liveOrbs.find(
          (o) => Math.hypot(o.x - this.player.x, o.y - this.player.y) <= 130,
        );
        if (hitOrb && this.togEncounter.interceptOrb(hitOrb.id)) {
          this.pushFloat(hitOrb.x, hitOrb.y, 64, 0, 'status', `拦截【${hitOrb.element.toUpperCase()}】属性球`);
        }
      }
    }

    const mechMountedNow = Boolean(this.weaponRules >= 28 && this.regionalEnv?.mechMounted);
    const puzzleInput =
      (!!this.activePuzzle && !this.activePuzzle.solved) ||
      preSoloInteract ||
      interactionConsumesSpace ||
      mechMountedBeforeStep ||
      mechMountedNow;
    // Step Otherverse Single-Player Puzzle Switches (Gate 4: <=55% walk budget + F1 Reset Wheel + Void Rift Ordered 4-Color Sequence!)
    if (this.activePuzzle && !this.activePuzzle.solved && !this.activePuzzle.failed) {
      const puz = this.activePuzzle;
      const next = puz.def.switches[puz.activatedSwitchIds.length];
      const stopped = !input.left && !input.right && !input.up && !input.down;
      const canStep = !puz.precise || (this.player.z===0 && (stopped || input.space));
      const onPlate = puz.def.switches.find(sw => !puz.activatedSwitchIds.includes(sw.id) &&
        Math.hypot(this.player.x - sw.x, this.player.y - sw.y) <= (puz.precise ? 32 : 68));
      if (!onPlate) puz.rejectedId = undefined;
      if (canStep && onPlate) {
        if (!puz.ordered || onPlate===next) {
          puz.activatedSwitchIds.push(onPlate.id);
          this.pushFloat(onPlate.x,onPlate.y,48,0,'poise_break','✓ '+onPlate.label);
        } else if (puz.rejectedId!==onPlate.id && puz.precise) {
          puz.rejectedId=onPlate.id;
          this.pushFloat(onPlate.x,onPlate.y,48,0,'status','先去'+next.label);
        }
      }
      if (puz.activatedSwitchIds.length >= puz.def.switches.length) {
        puz.solved = true;
        this.puzzleSolvedBonus = true;
        this.player.fairyAttackBonusPct += 20;
        const bonus = this.dungeon.id==='anton_leg_pillar' ? '领主韧性降低 20%' :
          '通关可领裂隙碎片 ×'+clearMaterials(this.dungeon,DIFFICULTY_PARAMS[this.difficulty].lootMult,true,this.weaponRules).interdimensionalFragmentsGain;
        this.pushFloat(this.player.x, this.player.y, 110, 0, 'poise_break', '机关完成 · 攻击 +20%');
        this.roomTransitionBanner={text:'机关完成 · 攻击 +20% · '+bonus,ticksLeft:140};
        if (this.clearedRoomCoords.has(this.currentRoomCoord)) this.saveGate();
      } else {
        puz.remainingTicks -= 1;
        if (puz.remainingTicks <= 0) {
          puz.failed = true;
          this.pushFloat(
            this.player.x,
            this.player.y,
            108,
            0,
            'status',
            '机关超时 · 使用复位手轮重置',
          );
        }
      }
    }

    // 1. Cooldowns, Buffs & Combo Timer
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
      this.v35ClassSystems.stepTick(this.profile.jobId, this.weaponRules, this.player.buffs, this.tick);
      if (this.profile.jobId === 'kunoichi') {
        this.v35ClassSystems.syncKunoichiRuntime(
          this.skillPrimitives.getActiveChargeRatio(),
          this.skillPrimitives.getRecordedShadowSkillCount(),
          this.weaponRules,
        );
      }
    }
    // B2-14: Magic Cataclysm 5/5 periodic 600-active-combat-tick reset runs AFTER natural CD tick and BEFORE current-tick casts!
    if (this.weaponRules >= 26 && this.enemies.length > 0) {
      const eqTick = this.getEquipmentEffects();
      if (eqTick.cataclysmPeriodicResetActive) {
        this.cataclysmResetTimerTicks += 1;
        if (this.cataclysmResetTimerTicks >= CATACLYSM_RESET_PERIOD_TICKS) {
          this.cataclysmResetTimerTicks = 0;
          const avail = this.getAvailableSkills();
          const eligible = avail.filter(
            (s) =>
              s.slotKey !== 'X' &&
              s.slotKey !== 'R' &&
              s.slotKey !== 'T' &&
              s.slotKey !== 'Y' &&
              (this.player.cooldowns[s.id] ?? 0) > 0,
          );
          if (eligible.length > 0) {
            eligible.sort((a, b) => {
              const diff = (this.player.cooldowns[b.id] ?? 0) - (this.player.cooldowns[a.id] ?? 0);
              if (diff !== 0) return diff;
              const ai = CATACLYSM_SLOT_ORDER.indexOf(a.slotKey);
              const bi = CATACLYSM_SLOT_ORDER.indexOf(b.slotKey);
              return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
            });
            const chosen = eligible[0]!;
            this.player.cooldowns[chosen.id] = 0;
            delete this.skillCooldownTotals[chosen.id];
            this.cataclysmResetCount += 1;
            this.pushFloat(this.player.x, this.player.y, 118, 0, 'poise_break', `${caption("疾战重置 · ")}${chosen.name}`);
            this.events.push({
              tick: this.tick,
              type: 'equipment_proc',
              skillId: chosen.id,
              x: this.player.x,
              y: this.player.y,
              z: 96,
              text: `疾战周期重置: ${chosen.name}`,
            });
          }
        }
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
      const availForCd = this.getAvailableSkills();
      const cancelRegenMults = this.classPassives.getCancelPoolRegenMults({
        jobId: this.profile.jobId,
        weaponSubType: this.getEquippedWeaponSubType(),
        awakeningTier: this.profile.awakeningTier ?? 0,
        weaponRules: this.weaponRules,
        includeAwakeningPassives: this.awakeningPassivesEnabledV36,
      });
      this.cancelGraph.stepTick(
        this.profile.jobId,
        this.weaponRules,
        cancelRegenMults,
        (sid) => availForCd.find((s) => s.id === sid)?.cooldownSec ?? 6,
      );
      const tfStep = this.transformBar.stepTick(this.player.buffs, this.weaponRules);
      if (tfStep.expiredTransformId && tfStep.autoFinisherSkill) {
        this.executeTransformFinisherSkillV36(tfStep.autoFinisherSkill);
      }
      this.classPassives.stepTick({
        jobId: this.profile.jobId,
        weaponSubType: this.getEquippedWeaponSubType(),
        weaponRules: this.weaponRules,
        onAsuraSealRegen: () => {
          this.discipline.seals = Math.min(5, this.discipline.seals + 1);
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
      this.syncV36HotbarDynamicOverlays();
    }
    if (this.player.comboTimerTicks > 0) {
      this.player.comboTimerTicks -= 1;
      if (this.player.comboTimerTicks <= 0) this.player.comboCount = 0;
    }
    this.player.mp = Math.min(this.player.maxMp, this.player.mp + 1.5);

    // P1-18 / V36 P0-1 Invariant:
    // - rules <= 35: block quickslots emptied in profile.emptiedQuickSlots BEFORE parser.
    // - rules >= 36: ABOLISH emptiedQuickSlots pre-filter so Page B & TransformBar can bind ANY physical key!
    // R05: Suppress consumed Space interaction & block class skills while piloting AT-5T walker!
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
    const emptiedSet = isV36 ? new Set<string>() : new Set(emptyShortcuts(this.profile.emptiedQuickSlots));
    const baseFilteredInput: RawInputState =
      emptiedSet.size > 0
        ? {
            ...input,
            quickSlots: Object.fromEntries(
              Object.entries(input.quickSlots).filter(([k]) => !emptiedSet.has(k)),
            ),
          }
        : input;
    const effectiveInput: RawInputState =
      mechMountedNow || mechMountedBeforeStep
        ? {
            ...baseFilteredInput,
            space: false,
            attack: false,
            skillZ: false,
            quickSlots: {},
          }
        : interactionConsumesSpace
          ? {
              ...baseFilteredInput,
              space: false,
            }
          : baseFilteredInput;

    // 2. Parse Input
    const skills = this.getAvailableSkills();
    const isV34 = this.weaponRules >= 34;
    const isV35 = this.weaponRules >= 35;
    const tickStartFacing = this.player.facing;
    const inMonkStanceV35 =
      isV35 &&
      Boolean(this.player.monkStance && this.player.monkStance !== 'none' && (this.player.monkStanceTicks ?? 0) > 0);
    const airborne = isV34
      ? this.player.state === 'jump' ||
        (this.player.state === 'skill' &&
          (Boolean(this.player.activeSkill?.isAerial) ||
            (isV36 && this.player.z > 0)))
      : this.player.state === 'jump';
    const inDashOrGrace =
      (this.player.state === 'dash' && !inMonkStanceV35) || (this.player.dashGraceTicks ?? 0) > 0;
    // Hook point for Wave 2b/3 WS-C active primitive Space continuation priority.
    const primitiveSpaceActive = isV34 && this.skillPrimitives.isPrimitiveSpaceActive(this.weaponRules);
    this.lastStepInputDown = Boolean(effectiveInput.down);
    if (this.profile.jobId === 'sable_mask') this.lastSinAspect = sinAspect(effectiveInput);
    const ground = airborne || puzzleInput ? undefined : groundAction(this.profile.jobId, skills, this.profile.level, this.weaponRules);
    const intent = this.inputParser.step(
      this.tick,
      effectiveInput,
      tickStartFacing,
      skills,
      undefined,
      this.weaponRules >= 18,
      this.weaponRules >= 24
        ? {
            ground,
            airborne,
            puzzle: puzzleInput,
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
                  isMonkV35: this.profile.jobId === 'monk',
                }
              : {}),
            ...(isV36
              ? {
                  v36: true,
                  activeHotbarPage: this.activeHotbarPage,
                  resolveHotbar: () => this.getActiveHotbarSlotsV36(skills),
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
      const inHardCc = Boolean(p.statuses?.some(hardControlActive));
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
        const dir = {
          left: effectiveInput.left,
          right: effectiveInput.right,
          up: effectiveInput.up,
          down: effectiveInput.down,
        };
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
      // Count actionable ticks, not impact freeze, against the command buffer.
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

    // 3. Pickup Ground Loot (auto-magnet gold, X picks up gear/card within 76px)
    this.stepGroundLootAndFairy(intent.type === 'basic_attack');

    // Alternating horizontal inputs release the snare early. Never trap a fallen player (legacy <= v33).
    if (this.weaponRules < 34 && this.trapped) {
      const d=Number(input.right)-Number(input.left);
      if (d && d!==this.trapped.last) {this.trapped.last=d;this.trapped.edges++;}
      if (--this.trapped.ticks<=0 || this.trapped.edges>=3 || this.player.state==='downed') this.trapped=undefined;
    }

    // 4. Step Player
    if(this.weaponRules>=13)this.control.read(this.player,effectiveInput);
    if (this.player.hitstopTicks > 0) {
      if (this.weaponRules >= 27) this.professionActions.onHitstopTick(effectiveInput, this.tick);
      if (isV34) this.skillPrimitives.onHitstopTick(effectiveInput,isV36?intent:undefined,this.tick);
      if (isV35 && this.profile.jobId === 'monk' && (intent.type === 'monk_ducking' || intent.type === 'monk_swaying')) {
        this.player.pendingMonkStance = intent.type === 'monk_ducking' ? 'ducking' : 'swaying';
      }
      this.player.hitstopTicks -= 1;
    } else {
      const profInput =
        this.weaponRules >= 27
          ? this.professionActions.sampleEdges(effectiveInput).effectiveInput
          : actionInput;
      if (isV34) this.skillPrimitives.sampleEdges(effectiveInput);
      let stepIntent = intent;
      if (isV36) {
        // WS-2 §5.1 Step 3: Off-hand SecondaryTriggerSpec channel BEFORE stepPlayer (single-edge single-consumption)
        const secRes = this.skillPrimitives.stepSecondaryTriggers(
          this.buildSkillPrimitiveAdapter(),
          effectiveInput,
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
            const base=skills.find(s=>s.id===BLOOD_AWAKENING);
            if(base){
              this.control.clear();
              this.control.areaScale=secRes.bloodSlam.area;
              this.castTick=this.tick;
              this.castStatusOnceTargets.clear();
              this.v36ActiveCastInputSource=null;
              this.hitstopInput.clear();
              this.lastCastWeaponSnapshot = this.weaponSwap.snapshotCastWeapon(this.castTick);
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
      this.stepPlayer(actionInput, stepIntent, skills, profInput);
    }
    if (isV35) {
      this.v35PrevSpaceHeld = Boolean(effectiveInput.space);
      this.v35PrevSkillZHeld = Boolean(effectiveInput.skillZ);
      this.v35PrevQuickSlots = { ...effectiveInput.quickSlots };
      if (this.profile.jobId === 'kunoichi') {
        this.v35ClassSystems.syncKunoichiRuntime(
          this.skillPrimitives.getActiveChargeRatio(),
          this.skillPrimitives.getRecordedShadowSkillCount(),
          this.weaponRules,
        );
      }
    }

    // 4.2. Step V34/V36 independent skill-form projectiles, fields, and Step 8 Six Paths replay queue
    if (isV34) {
      const primAdapter = this.buildSkillPrimitiveAdapter();
      this.skillPrimitives.stepProjectiles(primAdapter);
      this.skillPrimitives.stepFields(primAdapter);
      if (isV36) {
        this.skillPrimitives.stepShadowReplayQueue(primAdapter);
      }
    }

    // 4.5. Refresh logical viewport AFTER player movement & forced displacement, strictly BEFORE enemy AI!
    this.refreshLogicalViewport();

    // 5. Step All Enemies via Room Tactical Blackboard + Autonomous Mechanic Robots, Companion APCs & Elemental Disasters
    this.technique.tick(this.player,this.enemies,this.tick,this.events,(target,n,label)=>{
      target.hp=Math.max(0,target.hp-n);this.totalDamageDealt+=n;
      this.pushFloat(target.x,target.y,68,n,'yellow',label);
      if(target.hp<=0){
        this.handleEnemyKilled(target);
        const at=this.enemies.indexOf(target);if(at>=0)this.enemies.splice(at,1);
      }
    });
    if (this.weaponRules >= 27) {
      this.professionActions.stepDerivedCombat(this.buildProfessionCallbacksV27());
    }
    this.stepSummonedRobotsAndCompanions();
    this.stepWeaponMeteors();
    this.stepEnemiesWithBlackboard();
    if (this.weaponRules >= 26) {
      this.stepPendingStormWavesV26();
      this.stepChampionAffixesV26();
      this.stepBerserkPushes();
      this.stepPlayerStatusesV26();
    }
    this.syncEnemyWarnings();

    if (this.waitingForSave || this.retryWrite) return this.events;

    if(this.fieldOrder&&this.status==='playing'&&this.player.hp>0&&!this.clearedRoomCoords.has(this.currentRoomCoord)){
      const order=this.fieldOrder,previous=order.result;
      order.update(this.player,this.enemies);
      if(order.result==='success')this.reinforcements=undefined;
      if(previous!==order.result)this.roomTransitionBanner={text:order.instruction,ticksLeft:110};
    }
    if(this.mirrorChallenge?.resolve()){
      for(const e of this.enemies){
        e.aiState='idle';e.aiCooldownTicks=165;e.hitstunTicks=0;
        this.threatLedger.releaseBySource(e.uid,'enemy_attack');
      }
      this.roomTransitionBanner={text:'心镜已碎 · 防御解除，趁机追击',ticksLeft:140};
    }
    // 6. Check Room Clear & Boss Victory Two-Phase Settlement
    // Q01: Player death & Sacred Blessing resolve strictly BEFORE room clear / boss victory!
    if (
      (this.weaponRules < 26 || (this.status === 'playing' && this.player.hp > 0)) &&
      this.enemies.length === 0 &&
      !this.clearedRoomCoords.has(this.currentRoomCoord)
    ) {
      const room = this.getCurrentRoomDef();
      if (this.reinforcements) {
        const spawns=this.reinforcements;
        this.reinforcements=undefined;
        this.spawnRoomMonsters({...room,spawns});
        this.roomTransitionBanner={text:'增援抵达 · 留意两翼',ticksLeft:70};
        return this.events;
      }
      this.clearedRoomCoords.add(this.currentRoomCoord);
      if(this.fieldOrder?.result==='success')this.completedOrders++;
      if (room.type === 'boss') {
        this.triggerBossVictoryTwoPhaseSettlement();
        // The native write completes asynchronously. A kill in a doorway
        // must never enqueue a room checkpoint after the clear receipt.
        return this.events;
      } else if (this.saveManager || room.side || room.patrol?.formation==='cache') {
        if (room.side && !this.practice) this.rewardDetour(room.side.reward);
        for (const item of this.groundLoot) this.collectLootItem(item);
        this.groundLoot = [];
        if(room.patrol?.formation==='cache'&&!this.practice){
          const pool=fieldGearPool(this.lootGear,this.dungeon,false,this.weaponRules)
            .filter(g=>g.slot!=='weapon' && g.rarity!=='epic');
          if(pool.length){
            const tpl=pickCampaignGear(pool,this.rng.loot,this.lootContext(),'cache');
            const id=this.nextLootId++, gear=instantiateGear(tpl,'cache_'+this.runId+'_'+id);
            this.collectLootItem({id,kind:'gear',gear,label:tpl.name,rarity:tpl.rarity,
              x:this.player.x,y:this.player.y,createdTick:this.tick});
            this.roomTransitionBanner={text:'密库开启 · '+tpl.name,ticksLeft:125};
          }
        }
        this.saveGate();
        if (this.waitingForSave || this.retryWrite) return this.events;
      }
    }

    // 7. Check Room Door Transitions once cleared
    if (this.enemies.length === 0 && this.doorCooldownTicks <= 0 && this.status === 'playing' && !this.player.tempestRoute) {
      this.checkDoorTransitions();
    }

    // 8. Prune old floating damage numbers
    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      if (this.tick - this.floatingNumbers[i].createdTick > 55) {
        this.floatingNumbers.splice(i, 1);
      }
    }

    return this.events;
  }

  private stepGroundLootAndFairy(pressedX: boolean): void {
    const p = this.player;
    // Collect Room Fairy Shrine Buff on proximity
    if (this.roomFairy && !this.roomFairy.collected) {
      if (Math.hypot(p.x - this.roomFairy.x, p.y - this.roomFairy.y) <= 58) {
        this.roomFairy.collected = true;
        this.collectedFairies.add(this.currentRoomCoord);
        if (this.roomFairy.type === 'fire_atk') p.fairyAttackBonusPct = 20;
        else if (this.roomFairy.type === 'ice_cd') p.fairyCdReductionPct = 25;
        else if (this.roomFairy.type === 'wind_speed') p.fairySpeedBonusPct = 25;
        else if (this.roomFairy.type === 'heal_holy') {
          p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.5));
          p.mp = Math.min(p.maxMp, p.mp + Math.round(p.maxMp * 0.5));
        }
        this.pushFloat(this.roomFairy.x, this.roomFairy.y, 45, 0, 'heal', this.roomFairy.label);
      }
    }

    for (let i = this.groundLoot.length - 1; i >= 0; i--) {
      const item = this.groundLoot[i];
      const dist = Math.hypot(p.x - item.x, p.y - item.y);
      const autoPick = item.kind === 'gold' || item.kind === 'coal';
      if ((autoPick && dist <= 82) || (!autoPick && (dist <= 48 || (pressedX && dist <= 86)))) {
        this.collectLootItem(item);
        this.groundLoot.splice(i, 1);
      }
    }
  }

  private lootContext(){
    return {profile:this.profile,stageLevel:this.dungeon.recommendedLevel[1],
      rules:this.weaponRules,mastery:JOB_LABELS_CN[this.profile.jobId].armorMastery,
      allowed:JOB_LABELS_CN[this.profile.jobId].allowedWeapons,
      pending:this.groundLoot.flatMap(item=>item.gear?[item.gear]:[])};
  }

  private collectLootItem(item: GroundLootEntity): void {
    if (item.kind === 'gold' && item.goldAmount) {
      this.collectedGold += item.goldAmount;
      this.profile.materials.gold += item.goldAmount;
      this.pushFloat(item.x, item.y, 35, item.goldAmount, 'yellow', '金币');
    } else if (item.kind === 'coal' && item.coalAmount) {
      this.collectedCoals += item.coalAmount;
      this.profile.materials.furnaceCoals += item.coalAmount;
      this.pushFloat(item.x, item.y, 35, item.coalAmount, 'white', '炉岩炭');
    } else if (item.kind === 'gear' && item.gear) {
      if (this.collectedGear.some(g => g.uid === item.gear!.uid)) return;
      this.collectedGear.push(item.gear);
      this.profile.inventory.push(item.gear);
      const receipt=this.profile.pendingRewards?.find(r=>r.kind==='hell_drop' && r.epicGear?.uid===item.gear!.uid);
      if (receipt) {
        receipt.epicGear=null;
        if (!this.profile.epicEncyclopediaUnlocked?.includes(item.gear.templateId))
          this.profile.epicEncyclopediaUnlocked!.push(item.gear.templateId);
      }
      this.pushFloat(item.x, item.y, 48, 0, 'poise_break', `拾取 ${item.gear.name}`);
    } else if (item.kind === 'card' && item.cardId) {
      this.profile.ownedCards[item.cardId] = (this.profile.ownedCards[item.cardId] ?? 0) + 1;
      this.pushFloat(item.x, item.y, 55, 0, 'poise_break', `★ 怪物卡片 ${item.label}`);
    }
  }

  private checkDoorTransitions(): void {
    const room = this.getCurrentRoomDef();
    const p = this.player;
    for (const dir of room.doors) {
      const z = this.roomGeometry.doors[dir];
      if (Math.abs(p.x - z.x) <= z.w / 2 && Math.abs(p.y - z.y) <= z.h / 2) {
        // Auto-collect any uncollected ground loot before transitioning room
        for (const item of this.groundLoot) this.collectLootItem(item);
        this.groundLoot = [];

        const nextCoord = resolveNeighborCoord(room.coord, dir);
        if (this.dungeon.rooms.some((r) => r.coord === nextCoord)) {
          const opp: Record<DoorDirection, DoorDirection> = {
            east: 'west',
            west: 'east',
            north: 'south',
            south: 'north',
          };
          this.enterRoom(nextCoord, opp[dir], false);
          return;
        }
      }
    }
  }

  private stepPlayer(
    input: RawInputState,
    intent: ReturnType<CommandInputParser['step']>,
    skills: SkillDefinition[],
    profInput: RawInputState = input,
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

    if (isV35 && this.handleV35InputShortcuts(input, intent, skills)) {
      return;
    }
    if (isV36 && this.tryConsumeSecondaryTriggerV36(input, intent)) {
      return;
    }
    p.activeHitboxes = [];
    if (p.invulnTicks > 0) p.invulnTicks -= 1;
    if ((p.floatingImmunityTicks ?? 0) > 0) p.floatingImmunityTicks = p.floatingImmunityTicks! - 1;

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

    if (p.state === 'downed') {
      p.downedTicks += 1;
      const qrCdReady = !isV34 || (p.quickReboundCdTicks ?? 0) <= 0;
      if (input.jump && p.downedTicks <= QUICK_REBOUND_TRIGGER_WINDOW_TICKS && qrCdReady) {
        p.state = 'quick_rebound';
        p.quickReboundTicks = 0;
        p.invulnTicks = QUICK_REBOUND_MAX_INVULN_TICKS;
        if (isV35) p.downedBounceTick = undefined;
        if (this.weaponRules >= 26) this.resetPlayerProtection();
        if (isV34) {
          p.quickReboundCdTicks = this.isArenaMatch
            ? QUICK_REBOUND_CD_ARENA_V34
            : QUICK_REBOUND_CD_PVE_V34;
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
      if (p.downedTicks >= 34) {
        p.state = 'idle';
        p.invulnTicks = 18;
        if (this.weaponRules >= 26) this.resetPlayerProtection();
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
      if (p.statuses.some(hardControlActive)) {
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
          const ccGravMult =
            p.state === 'airborne' && this.isArenaMatch
              ? computeFloatingGravityMultiplier(
                  true,
                  p.airComboDamage ?? 0,
                  p.maxHp,
                  p.airHitsAfterCap ?? 0,
                  ARENA_FLOATING_PROTECT_HP_RATIO
                )
              : 1.0;
          stepHardCcAirborneGravityV34(p, frozenOrPetrified, this.roomGeometry.walkXMax, ccGravMult);
        }
        return;
      }
    }

    if (p.state === 'hitstun' || p.state === 'airborne') {
      if (this.weaponRules >= 27) this.professionActions.onPlayerInterrupted();
      if (isV34) this.clearV34TransientOnInterrupt();
      p.x = clamp(p.x + p.vx * FIXED_DT, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
      p.y = clamp(p.y + p.vy * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
      if (p.z > 0 || p.vz > 0) {
        const playerGravMult =
          this.weaponRules >= 26 && this.isArenaMatch
            ? computeFloatingGravityMultiplier(
                true,
                p.airComboDamage ?? 0,
                p.maxHp,
                p.airHitsAfterCap ?? 0,
                ARENA_FLOATING_PROTECT_HP_RATIO
              )
            : 1.0;
        p.z += p.vz * FIXED_DT;
        p.vz -= BASE_GRAVITY * playerGravMult * FIXED_DT;
        if (p.z <= 0) {
          p.z = 0;
          p.vz = 0;
          p.vx = 0;
          p.state = 'downed';
          p.downedTicks = 0;
          if (this.weaponRules >= 26) {
            if ((p.airHitsAfterCap ?? 0) > 0) p.floatingImmunityTicks = 72;
            this.resetPlayerProtection();
          }
        }
      } else {
        p.hitstunTicks -= 1;
        if (p.hitstunTicks <= 0) {
          p.state = 'idle';
          p.vx = 0;
          if (this.weaponRules >= 26) this.resetPlayerProtection();
        }
      }
      return;
    }

    // V34 Guard block stun / guard release recovery / active guard hold / landing recovery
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
      if (playerImmob || this.trapped) {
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
      p.x = clamp(p.x + p.vx * FIXED_DT, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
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

    // B3-01: v27 exclusive profession input interception (after downed/hitstun/hard-CC/guard guards, before normal actions)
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

    if (p.state === 'skill' && p.activeSkill) {
      const skill = p.activeSkill;
      if (
        this.mentor === 'shift' &&
        regularAction(skill) &&
        p.hasHitCurrentAction &&
        !p.cooldowns.shift &&
        intent.type === 'jump' &&
        input.up !== input.down &&
        p.z === 0
      ) {
        p.y = clamp(p.y + (input.down ? 72 : -72), WALKABLE_Y_MIN, WALKABLE_Y_MAX);
        p.invulnTicks = 9;
        p.cooldowns.shift = 180;
        p.activeSkill = null;
        this.clearWarpGrabState();
        this.restorePlayerStandHeight();
        p.state = 'idle';
        this.preBufferedSkill = null;
        if (isV34) this.actionBuffer.clear();
        this.control.clear();
        this.note('折步 · 收招取消');
        return;
      }
      // Basic attack cancels must be confirmed. Never skip an awakening or a missed skill.
      const window = cancelWindow(p, this.weaponRules);
      if (isV34) {
        const backstepWanted =
          (intent.type === 'jump' && input.down && !input.up) ||
          this.actionBuffer.current?.kind === 'backstep';
        if (
          backstepWanted &&
          !this.trapped &&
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
            const threat = this.enemies.some(
              (en) => en.hp > 0 && (en.aiState === 'windup' || en.aiState === 'active_attack') && Math.hypot(en.x - p.x, en.y - p.y) <= 260,
            );
            this.professionActions.onBackstepTick(this.weaponRules, this.profile.jobId, this.tick, false, threat);
          }
          this.note('后跳 · 强制取消');
          return;
        }
        // V35 (Wave B1): Monk hit-confirmed basic/skill cancel into independent Ducking/Swaying stance!
        if (
          isV35 &&
          this.profile.jobId === 'monk' &&
          requestedMonkStance &&
          p.z === 0 &&
          !this.trapped &&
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
        !this.trapped &&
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
        this.note('后跳 · 普攻收招');
        return;
      }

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
        this.discipline.mayLink(
          skill,
          bufferedSkillCand.skill,
          p.skillTick,
          p.skillEffectiveTotalTicks,
          this.weaponRules,
        );
      // The launcher graph replaces the ordinary hit-cancel window only
      // while Concentrated Fire is active in a revision that supports it.
      const concentratedFire=isV36 && this.profile.jobId==='launcher' && this.skillPrimitives.revisedCasts &&
        p.buffs.some(b=>b.id==='buff_launcher_concentrated_fire'&&b.remainingTicks>0);
      const hasV36CancelGraph = isV36 && (this.profile.jobId==='launcher' ? concentratedFire : Boolean(V36_CANCEL_GRAPHS[this.profile.jobId]));
      const allowLegacyWindow = Boolean(
        window &&
          (!hasV36CancelGraph ||
            skill.slotKey === 'X' ||
            (this.profile.jobId === 'monk' && MONK_DUCK_SWAY_DERIVATIVE_IDS.has(skill.id))),
      );
      if (
        bufferedSkillCand &&
        (link || allowLegacyWindow) &&
        p.hasHitCurrentAction &&
        bufferedSkillCand.skill.id !== skill.id &&
        (link || bufferedSkillCand.skill.cancelFromBasicWindowTicks)
      ) {
        const [c0, c1] = link ? [0, p.skillEffectiveTotalTicks] : window!;
        if (p.skillTick >= c0 && p.skillTick <= c1) {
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
          this.profile.jobId === 'vanguard' &&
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
            (this.profile.jobId === 'elven_knight' && nextSk.id === 'ek_f');
          const cdOk = isBypassCdSkill || (p.cooldowns[nextSk.id] ?? 0) <= 0;
          if (cdOk) {
            const evalParams = {
              concentratedFire,
              jobId: this.profile.jobId,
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
                this.pushFloat(p.x, p.y, p.height + 16, 0, 'status', '剑盾断链!');
              }
              this.preBufferedSkill = null;
              this.actionBuffer.clear();
            } else if (evalRes.reason === 'elven_whiff_requires_hit') {
              this.pushFloat(p.x, p.y, p.height + 16, 0, 'status', '4C+ 需命中确认!');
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
            (this.profile.jobId === 'elven_knight' && nextSk.id === 'ek_f') ||
            (this.profile.jobId === 'vanguard' && (nextSk.id === 'van_h' || nextSk.id === 'van_s'));
          const cdOk = isChargeCancelSkill || (p.cooldowns[nextSk.id] ?? 0) <= 0;
          if (cdOk) {
            const v35Cancel = this.v35ClassSystems.tryConsumeCrossSkillCancel({
              jobId: this.profile.jobId,
              currentSkill: skill,
              nextSkill: nextSk,
              hasHitCurrentAction: p.hasHitCurrentAction,
              inRecoveryWindow: p.skillTick >= Math.floor(p.skillEffectiveTotalTicks * 0.55),
              weaponRules: this.weaponRules,
            });
            if (v35Cancel.reason === 'elven_chain_miss') {
              this.pushFloat(p.x, p.y, p.height + 16, 0, 'status', '剑盾断链!');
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
                this.pushFloat(p.x, p.y, p.height + 16, 0, 'status', cancelLabel);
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
        if (this.control.options?.gather) {
          for (const e of this.enemies) {
            this.control.attract(p, e, this.isSuperArmoredEnemy(e) || !!(e.agnesEyeOpen || e.spinDeflectActive || e.reflectMode || e.matekaShieldActive || e.flameShieldActive));
          }
        }
      }
      if (this.weaponRules >= 27) {
        const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
        const slowMult = p.statuses && hasActiveStatus(p.statuses, 'slow') ? SLOW_SPEED_MULTIPLIER : 1.0;
        const auraMoveV36 =
          this.weaponRules >= 36
            ? this.skillPrimitives.collectActiveAuraModsV36(p.x, p.y, p.x, p.y).moveSpdPct
            : 0;
        const movePct =
          p.fairySpeedBonusPct +
          (meal?.speedBonusPct ?? 0) +
          auraMoveV36 +
          p.buffs.reduce((sum, b) => sum + b.moveSpeedPct, 0);
        this.professionActions.stepMobileCast(
          this.buildProfessionCallbacksV27(),
          input,
          this.control.charge,
          this.control.isReleased,
          BASE_WALK_SPEED_X,
          movePct,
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
          ((p.skillTick + 1) / Math.max(1, p.skillEffectiveTotalTicks)) * p.skillRawTotalTicks,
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
            if (backstepCancel && !this.trapped && !playerImmob && p.z === 0 && (p.backstepCdTicks ?? 0) <= 0) {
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
            p.dashSlideVx = 0;
            p.tempestRoute = undefined;
            p.gauntletScale = undefined;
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
      const previousRaw = Math.round((before / Math.max(1, p.skillEffectiveTotalTicks)) * p.skillRawTotalTicks);
      const rawTick = Math.round(
        (p.skillTick / Math.max(1, p.skillEffectiveTotalTicks)) * p.skillRawTotalTicks,
      );
      if (p.tempestRoute) Object.assign(p, tempestFoot(p.tempestRoute, skill, rawTick));
      const travel = ruptureStep(p, skill, rawTick, this.weaponRules, previousRaw);
      if(isV36 && this.skillPrimitives.revisedCasts)
        moveDuringStrike(skill,p,rawTick,input,!playerImmob,this.roomGeometry.walkXMax,previousRaw);
      if (primStepSkipDash) {
        // Primitive owns stage/channel dash propulsion.
      } else if (isV34 && skill.isDashAttack) {
        if (!playerImmob) {
          p.x = clamp(p.x + (p.dashSlideVx ?? 0) * FIXED_DT, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
          p.dashSlideVx = (p.dashSlideVx ?? 0) * DASH_SLIDE_FRICTION_V34;
        } else {
          p.dashSlideVx = 0;
        }
      } else if (!playerImmob && skill.timeline.dashVelocityX !== 0 && rawTick <= p.skillRawTotalTicks * 0.7) {
        p.x = clamp(
          p.x + p.facing * skill.timeline.dashVelocityX * travel * FIXED_DT,
          WALKABLE_X_MIN,
          this.roomGeometry.walkXMax,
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

      if (skill.timeline.invulnTicks && !(primStepSkipHits && skill.isGrab)) {
        const [i0, i1] = skill.timeline.invulnTicks;
        if (rawTick >= i0 && rawTick <= i1) p.invulnTicks = Math.max(p.invulnTicks, 2);
      }

      if (inKickWindup(skill, rawTick)) {
        for (const e of this.enemies) {
          const protectedBody = this.isSuperArmoredEnemy(e) || Boolean(e.agnesEyeOpen || e.spinDeflectActive ||
            e.reflectMode === 'physical' || (e.matekaShieldActive && (e.matekaBreakTicks ?? 0) <= 0) || e.flameShieldActive);
          drawKickTarget(e, p, rawTick, this.tick, protectedBody, this.control.kickRate, this.roomGeometry.walkXMax, this.control.areaScale);
        }
      }
      emitSidearmShots(
        skill,
        this.getEquippedWeaponSubType(),
        previousRaw,
        rawTick,
        p,
        this.tick,
        this.events,
      );

      const airZArchetype = isV34 && isAirZSkill(skill) ? getAirZArchetype(this.profile.jobId) : null;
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
            shouldEval = touchedGroundThisTick && !p.airZLandingTriggered;
            if (shouldEval) p.airZLandingTriggered = true;
          } else if (idx === 0 && touchedGroundThisTick) {
            shouldEval = false;
          }
        }

        if (shouldEval) {
          if (airZArchetype === 'air_gun_fan' && !touchedGroundThisTick) {
            if (!p.airZShotLiftedIndices) p.airZShotLiftedIndices = new Set();
            if (!p.airZShotLiftedIndices.has(idx)) {
              p.airZShotLiftedIndices.add(idx);
              p.vz = Math.max(p.vz, 135);
            }
          }

          const rangeMult = this.weaponRules >= 33 ? this.control.scaledReach : this.control.reach * (p.gauntletScale ?? this.skillRangeMult(skill));
          const depthBonus = skill.id === 'wm_sst' ? 0 : (this.handlingWeapon(hit.vfxType)?.yRangeBonusPct ?? 0);
          const lockedAnchor = this.weaponRules >= 27 ? this.professionActions.getLockedCastAnchor(skill.id) : null;
          const worldBox = landing ?? transformSkillHitbox(
            lockedAnchor?.x ?? p.x,
            (lockedAnchor?.y ?? p.y) + this.control.lane,
            p.z,
            p.facing,
            hit.hitbox,
            depthBonus,
            rangeMult,
            this.weaponRules >= 33 && !p.gauntletScale && rangeMult > 1
          );
          if (!landing && this.technique.enabled) {
            const rawBonus = this.technique.aimAssist(p, this.getEquippedWeaponSubType());
            const bonus = this.weaponRules >= 26 && p.statuses && hasActiveStatus(p.statuses, 'blind')
              ? rawBonus * BLIND_TARGET_RADIUS_MULT
              : rawBonus;
            worldBox.yMin -= bonus;
            worldBox.yMax += bonus;
          }
          if (skill.id === 'ds_q' && !this.technique.trackShadow(skill, idx, worldBox, this.enemies)) continue;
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
          const sweep =
            hit.vfxType === KICK_RELEASE ||
            hit.vfxType === TEMPEST_PASS ||
            hit.vfxType === TEMPEST_FINISH ||
            (hit.vfxType === FIST_IMPACT && (this.weaponRules < 36 || skill.id === 'mechanic_r'));
          if (!p.firedHitIndices.has(idx) || sweep) {
            let settled = this.sweepTargets.get(hit);
            if (sweep && !settled) { settled = new Set<number>(); this.sweepTargets.set(hit, settled); }
            const silverRound = this.skillPrimitives.magazine.fire(p.buffs, skill.id, this.castTick, idx);
            const anyLanded = this.resolveHitAgainstAllEnemies(skill, hit, worldBox, settled, undefined, silverRound);
            if (anyLanded || (this.weaponRules >= 20 && this.blockedThisHit)) p.firedHitIndices.add(idx);
            if (anyLanded) {
              this.discipline.onContact(skill);
              this.choices.earn(skill, this.castTick, this.mentor === 'reserve');
              p.hasHitCurrentAction = true;

              if (isV34 && isAirAttack(skill) && !touchedGroundThisTick && p.z > 0) {
                if ((p.airHoverUsed ?? 0) < AIR_BASIC_HOVER_BUDGET_V34) {
                  p.vz = Math.max(p.vz, AIR_BASIC_HOVER_VZ_V34);
                  p.airHoverUsed = (p.airHoverUsed ?? 0) + AIR_BASIC_HOVER_STEP_V34;
                }
              }
              if (airZArchetype === 'eagle_stomp') {
                const nextStomp = (p.airZStompCount ?? 0) + 1;
                p.airZStompCount = nextStomp;
                if (nextStomp < 3) {
                  p.vz = 340;
                }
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
          (p.airAttackCount ?? 0) < maxAirAttacksForJob(this.profile.jobId)
        ) {
          p.airAttackCount = (p.airAttackCount ?? 0) + 1;
          this.tryStartSkill(airBasicActionV34(this.profile.jobId, this.weaponRules), false);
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
          const cont = airZActionV34(this.profile.jobId, p.z, this.weaponRules);
          cont.mpCostBase = 0;
          cont.cooldownSec = 0;
          this.tryStartSkill(cont, false);
          return;
        }
      }

      if (p.skillTick >= p.skillEffectiveTotalTicks) {
        if (isV34 && airZArchetype === 'eagle_stomp' && !p.hasHitCurrentAction) {
          p.airZStompCount = 0;
        }
        if (
          this.weaponRules >= 15 &&
          !p.hasHitCurrentAction &&
          skill.timeline.hits.length &&
          !skill.buffEffect &&
          !isFieldAction(skill.id) &&
          this.enemies.length &&
          !this.actionNoteActive
        ) {
          if (this.weaponRules >= 20) {
            const nearest = this.enemies.reduce((a, b) =>
              Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b
            );
            const cause = this.blockedStrike
              ? '被反制，等待护盾消失'
              : nearest.invulnTicks > 0
                ? '目标处于无敌时间'
                : (nearest.x - p.x) * p.facing < -nearest.def.hurtboxHalfW
                  ? '目标在身后，先转身'
                  : Math.abs(nearest.y - p.y) > 40
                    ? '上下移动，对齐脚下阴影'
                    : '未命中，调整距离';
            this.note(skillName(skill) + ' · ' + cause);
          } else this.note(skillName(skill) + ' · 未命中，检查纵向站位');
        }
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
        if (isV34 && skill.slotKey === 'X' && !isDerivedBasicSkill(skill)) {
          p.basicComboStep = ((p.basicComboStep ?? 0) + 1) % BASIC_COMBO_STEPS_V34;
          p.basicComboResetTick = this.tick + BASIC_COMBO_RESET_TICKS_V34;
        }
        if (isV34 && skill.isBackstepAttack) {
          p.backstepCdTicks = Math.max(p.backstepCdTicks ?? 0, BACKSTEP_COOLDOWN_TICKS_V34);
        }
        p.dashSlideVx = 0;
        p.tempestRoute = undefined;
        p.gauntletScale = undefined;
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
        this.tryStartSkill(backstepAttackActionV34(this.profile.jobId, this.weaponRules, this.getEquippedWeaponSubType()), false);
        return;
      }
      const bsRes = advanceBackstepV34(p, this.roomGeometry.walkXMax);
      if (bsRes.active) {
        if (bsRes.landed) {
          p.landingRecoveryFromBackstep = true;
          this.actionBuffer.retainGroundLegalOnLand();
        }
        if (this.weaponRules >= 27) {
          const threat = this.enemies.some(
            (e) => e.hp > 0 && (e.aiState === 'windup' || e.aiState === 'active_attack') && Math.hypot(e.x - p.x, e.y - p.y) <= 260,
          );
          this.professionActions.onBackstepTick(this.weaponRules, this.profile.jobId, this.tick, !p.backstep, threat);
        }
        return;
      }
    } else if (!isV34 && advanceBackstep(p, this.roomGeometry.walkXMax)) {
      if (this.weaponRules >= 27) {
        const threat = this.enemies.some(
          (e) => e.hp > 0 && (e.aiState === 'windup' || e.aiState === 'active_attack') && Math.hypot(e.x - p.x, e.y - p.y) <= 260,
        );
        this.professionActions.onBackstepTick(this.weaponRules, this.profile.jobId, this.tick, !p.backstep, threat);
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
                  p.x = clamp(p.x - p.facing * spec.recoilVx * FIXED_DT, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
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
        const wantAirZ = intent.type === 'air_z' || buf?.kind === 'derived_air_z';
        if (wantAirZ && p.z > 0) {
          const archetype = getAirZArchetype(this.profile.jobId);
          const isStompContinuation =
            archetype === 'eagle_stomp' && (p.airZStompCount ?? 0) > 0 && (p.airZStompCount ?? 0) < 3;
          const airZId = `air_z_${this.profile.jobId}`;
          if (isStompContinuation) {
            const cont = airZActionV34(this.profile.jobId, p.z, this.weaponRules);
            cont.mpCostBase = 0;
            cont.cooldownSec = 0;
            this.actionBuffer.clear();
            if (this.tryStartSkill(cont, false)) return;
          } else if (p.z >= AIR_Z_MIN_HEIGHT_V34 && !p.airZUsed && (p.cooldowns[airZId] ?? 0) <= 0) {
            const airZ = airZActionV34(this.profile.jobId, p.z, this.weaponRules);
            this.actionBuffer.clear();
            if (this.tryStartSkill(airZ, false)) {
              p.airZUsed = true;
              p.airZStartZ = p.z;
              p.airZStompCount = 0;
              p.airZLandingTriggered = false;
              p.airZShotLiftedIndices = new Set();
              p.cooldowns[airZId] = AIR_Z_COOLDOWN_TICKS_V34;
              this.skillCooldownTotals[airZId] = AIR_Z_COOLDOWN_TICKS_V34;
              if (archetype === 'dive_slam') p.vz = -720;
              else if (archetype === 'priest_slam') p.vz = -640;
              return;
            }
          }
        }
        if (
          !suppressStruggleAttackEdge &&
          intent.type === 'air_attack' &&
          (p.airAttackCount ?? 0) < maxAirAttacksForJob(this.profile.jobId)
        ) {
          if (this.technique.enabled && p.buffs.some((b) => b.id === 'form:tiger') && this.tryStartSkill(skills[0], false)) {
            return;
          }
          if (this.tryStartSkill(airBasicActionV34(this.profile.jobId, this.weaponRules), false)) {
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
          this.tryStartSkill(skills[0], false)
        )
          return;
        if (
          this.weaponRules >= 24 &&
          !suppressStruggleAttackEdge &&
          intent.type === 'basic_attack' &&
          !this.airUsed &&
          this.tryStartSkill(basicActions(this.profile.jobId, this.weaponRules).air, false)
        ) {
          this.airUsed = true;
          this.preBufferedSkill = null;
          return;
        }
      }
      this.movePlayer(this.inputParser.movementInput(input, p.state, this.tick), false);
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
          if (isV36) {
            this.v36AirCastCounts = {};
            this.v36AirHoverRemainingTicks = 0;
            this.v36AirHoverGravityMult = 1.0;
          }
          this.actionBuffer.retainGroundLegalOnLand();
        }
      }
      return;
    }

    if (isV34) {
      const buf = this.actionBuffer.current;

      // 1. Backstep (↓+C) — locks facing to tick-start facing!
      if (
        (buf?.kind === 'backstep' || (intent.type === 'jump' && input.down && !input.up)) &&
        p.z === 0 &&
        !this.trapped &&
        !playerImmob &&
        (p.backstepCdTicks ?? 0) <= 0
      ) {
        this.actionBuffer.clear();
        p.dashGraceTicks = 0;
        launchBackstepV34(p);
        if (isV36 && this.profile.jobId === 'rogue') {
          this.cancelGraph.onRogueMobilityStarGain('rogue', this.weaponRules);
        }
        if (this.weaponRules >= 27) {
          const threat = this.enemies.some(
            (en) => en.hp > 0 && (en.aiState === 'windup' || en.aiState === 'active_attack') && Math.hypot(en.x - p.x, en.y - p.y) <= 260,
          );
          this.professionActions.onBackstepTick(this.weaponRules, this.profile.jobId, this.tick, false, threat);
        }
        this.note('后跳 · 保持朝向');
        return;
      }

      // 2. Awakening / Explicit Skills (priority 4/3) + V36 TransformBar dismount/finisher
      if (isV36) {
        const tfSpec = this.transformBar.getActiveSpec(p.buffs, this.weaponRules);
        if (tfSpec) {
          // Witch Furnace/Drill jump_cancel (C) dismount -> leaves residual fire/ice!
          if (tfSpec.modeKind === 'device_ride' && intent.type === 'jump') {
            const dis = this.transformBar.tryManualDismountOrFinish({
              triggerKind: 'jump_cancel',
              buffs: p.buffs,
              weaponRules: this.weaponRules,
            });
            if (dis.exited) {
              this.syncV36HotbarDynamicOverlays();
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
              this.actionBuffer.clear();
              return;
            }
          }
          // Elven Unicorn Space zero-recovery dismount with proportional CD refund!
          if (
            tfSpec.transformId === 'form:elven_unicorn' &&
            Boolean(input.space) &&
            !this.v35PrevSpaceHeld &&
            !input.down &&
            !input.up &&
            !input.left &&
            !input.right
          ) {
            const dis = this.transformBar.tryManualDismountOrFinish({
              triggerKind: 'space',
              buffs: p.buffs,
              weaponRules: this.weaponRules,
            });
            if (dis.exited) {
              if (dis.refundSkillId && dis.refundCooldownTicks > 0) {
                p.cooldowns[dis.refundSkillId] = Math.max(
                  0,
                  (p.cooldowns[dis.refundSkillId] ?? 0) - dis.refundCooldownTicks,
                );
              }
              this.syncV36HotbarDynamicOverlays();
              this.pushFloat(p.x, p.y, p.height + 16, 0, 'status', '无硬直下马 · 返还冷却');
              this.actionBuffer.clear();
              return;
            }
          }
        }
      }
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
        if (!skillCand.isCommand && input.left !== input.right) {
          p.facing = input.right ? 1 : -1;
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
      if (isV35 && this.profile.jobId === 'monk' && requestedMonkStance && p.z === 0 && !this.trapped && !playerImmob) {
        this.enterMonkStanceV35(requestedMonkStance);
        return;
      }

      // 3. Ground Guard (Back + Space) — preserves tick-start facing!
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
        const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
        const berserkerMoveBonus =
          this.profile.jobId === 'berserker'
            ? computeBerserkerAwakening(p.hp, p.maxHp).moveSpeedBonusPct
            : 0;
        const slowMult = p.statuses && hasActiveStatus(p.statuses, 'slow') ? SLOW_SPEED_MULTIPLIER : 1.0;
        const masteryMoveBonus = this.getArmorMastery()?.moveSpeedPct ?? 0;
        const auraMoveV36 =
          this.weaponRules >= 36
            ? this.skillPrimitives.collectActiveAuraModsV36(p.x, p.y, p.x, p.y).moveSpdPct
            : 0;
        const speedBonus =
          (meal?.speedBonusPct ?? 0) +
          p.fairySpeedBonusPct +
          this.terraniteSpeed() +
          berserkerMoveBonus +
          masteryMoveBonus +
          auraMoveV36 +
          (this.technique.enabled ? p.buffs.reduce((a, b) => a + (b.id === TERRANITE.buff ? 0 : b.moveSpeedPct), 0) : 0);
        const msMult = (1 + speedBonus / 100) * (this.trapped ? 0.25 : 1) * slowMult;
        if (this.inputParser.preciseCommands && !playerImmob) p.facing = this.inputParser.dashHeading(p.facing);
        const slideVx = playerImmob ? 0 : p.facing * BASE_DASH_SPEED_X * msMult;
        if (this.tryStartSkill(dashAttackActionV34(this.profile.jobId, this.weaponRules, this.getEquippedWeaponSubType()), false)) {
          p.dashSlideVx = slideVx;
          p.dashGraceTicks = 0;
          this.actionBuffer.clear();
          return;
        }
      }

      // 5. Standing Basic Attack X (4-step combo progression with 18t reset + V36 TransformBar X override!)
      if (!suppressStruggleAttackEdge && (buf?.kind === 'basic_attack' || intent.type === 'basic_attack')) {
        if (input.left !== input.right) p.facing = input.right ? 1 : -1;
        if (this.tick > (p.basicComboResetTick ?? -1)) {
          p.basicComboStep = 0;
        }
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
        const basic = skills.find((s) => s.slotKey === 'X') ?? skills[0];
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
      const travel = this.inputParser.movementInput(input, p.state, this.tick);
      this.movePlayer(travel, intent.dashDirection !== 0);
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
      !this.trapped &&
      !this.preBufferedSkill
    ) {
      launchBackstep(p);
      if (this.weaponRules >= 27) {
        const threat = this.enemies.some(
          (en) => en.hp > 0 && (en.aiState === 'windup' || en.aiState === 'active_attack') && Math.hypot(en.x - p.x, en.y - p.y) <= 260,
        );
        this.professionActions.onBackstepTick(this.weaponRules, this.profile.jobId, this.tick, false, threat);
      }
      this.note('后跳 · 保持朝向');
      return;
    }

    // Resolve facing on the first actionable frame, before a fresh key can start an attack.
    // Command directions and active attacks keep the original cast facing.
    if (this.weaponRules >= 15 && input.left !== input.right && !this.preBufferedSkill?.isCommand)
      p.facing = input.right ? 1 : -1;

    if (this.preBufferedSkill) {
      const buf = this.preBufferedSkill;
      if (this.tryStartSkill(buf.skill, buf.isCommand, buf.discount)) {
        this.preBufferedSkill = null;
        return;
      }
    }

    if (!suppressStruggleAttackEdge && intent.type === 'basic_attack') {
      const basic = this.weaponRules >= 24 ? skills.find((s) => s.slotKey === 'X') : skills[0];
      if (basic && this.tryStartSkill(basic, false)) return;
    }
    if (intent.type === 'jump' && p.z === 0) {
      this.airUsed = false;
      p.state = 'jump';
      p.vz = BASE_JUMP_VZ;
      return;
    }
    this.movePlayer(input, intent.dashDirection !== 0);
  }

  private movePlayer(input: RawInputState, isDash: boolean): void {
    const p = this.player;
    if (this.weaponRules >= 26 && p.statuses && hasActiveStatus(p.statuses, 'immobilize')) {
      p.vx = 0;
      p.vy = 0;
      if (p.state !== 'jump') p.state = 'idle';
      return;
    }
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const berserkerMoveBonus =
      this.weaponRules >= 26 && this.profile.jobId === 'berserker'
        ? computeBerserkerAwakening(p.hp, p.maxHp).moveSpeedBonusPct
        : 0;
    const slowMult =
      this.weaponRules >= 26 && p.statuses && hasActiveStatus(p.statuses, 'slow')
        ? SLOW_SPEED_MULTIPLIER
        : 1.0;
    const masteryMoveBonus = this.getArmorMastery()?.moveSpeedPct ?? 0;
    const auraMoveV36 =
      this.weaponRules >= 36
        ? this.skillPrimitives.collectActiveAuraModsV36(p.x, p.y, p.x, p.y).moveSpdPct
        : 0;
    const speedBonus = (meal?.speedBonusPct ?? 0) + p.fairySpeedBonusPct + this.terraniteSpeed() + berserkerMoveBonus + masteryMoveBonus + auraMoveV36 +
      (this.technique.enabled?p.buffs.reduce((a,b)=>a+(b.id===TERRANITE.buff?0:b.moveSpeedPct),0):0);
    const mult = (1 + speedBonus / 100) * (this.trapped ? .25 : 1) * slowMult;
    const rawDx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const rawDy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const { dx, dy } =
      this.weaponRules >= 34 && p.statuses && hasActiveStatus(p.statuses, 'confusion')
        ? applyConfusionToMovementVectorV34(rawDx, rawDy, true)
        : { dx: rawDx, dy: rawDy };
    if (dx > 0) p.facing = 1;
    else if (dx < 0) p.facing = -1;

    let mx = dx * (isDash ? BASE_DASH_SPEED_X : BASE_WALK_SPEED_X) * mult;
    let my = dy * (isDash ? BASE_DASH_SPEED_Y : BASE_WALK_SPEED_Y) * mult;
    if (dx !== 0 && dy !== 0) {
      mx *= 0.70710678;
      my *= 0.70710678;
    }
    p.x = clamp(p.x + mx * FIXED_DT, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
    p.y = clamp(p.y + my * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
    if (p.state !== 'jump') {
      p.state = dx !== 0 || dy !== 0 ? (isDash ? 'dash' : 'walk') : 'idle';
    }
  }

  private get mentor() {
    return this.weaponRules>=15 && this.profile.stealSkillLearned && this.profile.level>=35
      ? this.profile.stealSkillId : null;
  }

  private blockedStrike=false;
  private blockedThisHit=false;
  public get bufferedSlot(){
    if (this.weaponRules >= 34) {
      return this.hitstopInput.queued ? '后跳 / 折步' : this.actionBuffer.displayLabel;
    }
    return this.hitstopInput.queued?'后跳 / 折步':this.preBufferedSkill?.skill.slotKey;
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

  private resetEnemyOtgAndAirCounters(e: DungeonEnemyInstance): void {
    e.otgHitCount = 0;
    e.otgBounceCount = 0;
    e.otgDamageTaken = 0;
    e.totalAirHits = 0;
  }

  /** Read-only V34 skill primitive snapshots for WS-E renderers (never hashed/saved). */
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
    const targets = this.enemies
      .filter((e) => e.hp > 0)
      .map((e) => ({ uid: e.uid, x: e.x, y: e.y, z: e.z }));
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
    const formSpec = lookupSkillFormSpec(sk, this.profile.jobId, this.weaponRules);
    const airSpec = resolveEffectiveAirCastSpec(sk, formSpec, this.weaponRules, this.skillPrimitives.revisedCasts);
    if (!airSpec || airSpec.mode === 'ground_only') return null;
    const id = sk.id;
    const sub = this.getEquippedWeaponSubType();
    const poseKind: AirCastVisualSnapshot['poseKind'] =
      this.profile.jobId === 'witch' || sub === 'broomstick' || id.includes('witch')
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

  /** Read-only protection & quick-rebound meter snapshot for WS-E HUD/renderers. */
  public getPlayerProtectionSnapshot(): ProtectionVisualSnapshot {
    const p = this.player;
    const prot = resolvePlayerProtectionConfig(this.isArenaMatch);
    const airRatio = prot.enabled
      ? clamp(((p.airComboDamage ?? 0) / Math.max(1, p.maxHp)) / prot.airThresholdRatio, 0, 1)
      : 0;
    const standRatio = prot.enabled
      ? clamp(((p.standingComboDamage ?? 0) / Math.max(1, p.maxHp)) / prot.groundThresholdRatio, 0, 1)
      : 0;
    const qrMax = this.isArenaMatch ? QUICK_REBOUND_CD_ARENA_V34 : QUICK_REBOUND_CD_PVE_V34;
    const qrInvRem = p.state === 'quick_rebound' ? Math.max(0, QUICK_REBOUND_MAX_INVULN_TICKS - p.quickReboundTicks) : 0;
    return {
      airbornePct: Math.round(airRatio * 100),
      standingPct: Math.round(standRatio * 100),
      downedPct: 0,
      airborneTriggered: (p.airHitsAfterCap ?? 0) > 0 || (p.floatingImmunityTicks ?? 0) > 0,
      standingTriggered: Boolean(p.forcedKnockdownActive),
      quickReboundCdTicks: p.quickReboundCdTicks ?? 0,
      quickReboundMaxCdTicks: qrMax,
      quickReboundInvulnRemainingTicks: qrInvRem,
      quickReboundInvulnMaxTicks: QUICK_REBOUND_MAX_INVULN_TICKS,
    };
  }

  /** Read-only enemy protection snapshot for WS-E HUD/renderers. */
  public getEnemyProtectionSnapshot(targetUid?: number): ProtectionVisualSnapshot {
    const e =
      (targetUid !== undefined ? this.enemies.find((m) => m.uid === targetUid) : undefined) ??
      this.enemies.find((m) => m.hp > 0);
    if (!e) {
      return { airbornePct: 0, standingPct: 0, downedPct: 0 };
    }
    const prot = resolveEnemyProtectionConfig({
      monsterId: e.def.id,
      anchored: e.def.anchored,
      isArenaMatch: this.isArenaMatch,
    });
    const airRatio = prot.enabled
      ? clamp(((e.airComboDamage ?? 0) / Math.max(1, e.maxHp)) / prot.airThresholdRatio, 0, 1)
      : clamp((e.totalAirHits ?? 0) / 21, 0, 1);
    const standRatio = prot.enabled
      ? clamp(((e.standingComboDamage ?? 0) / Math.max(1, e.maxHp)) / prot.groundThresholdRatio, 0, 1)
      : 0;
    const downedByHp = clamp(((e.otgDamageTaken ?? 0) / Math.max(1, e.maxHp)) / DOWNED_PROTECT_HP_RATIO_V34, 0, 1);
    const downedByHits = clamp((e.otgHitCount ?? 0) / DOWNED_PROTECT_MAX_HITS_V34, 0, 1);
    const downedRatio = prot.enabled ? Math.max(downedByHp, downedByHits) : 0;
    return {
      airbornePct: Math.round(airRatio * 100),
      standingPct: Math.round(standRatio * 100),
      downedPct: Math.round(downedRatio * 100),
      airborneTriggered: (e.airHitsAfterCap ?? 0) > 0 || (e.floatingImmunityTicks ?? 0) > 0,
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
      isGunnerSlide: Boolean(sk?.isDashAttack && isGunnerSlideJob(this.profile.jobId)),
      guardActive: p.state === 'guard',
      guardTicks: p.guardTicks ?? 0,
      parryActive: parryAge <= GUARD_PARRY_HITSTOP_TICKS_V34 + 6,
      parryAgeTicks: parryAge,
      downedBounceAgeTicks: bounceAge,
      hurtboxHeight: p.height,
    };
  }

  public get actionNoteActive() {
    return this.actionNote && this.actionNote.until>this.tick ? this.actionNote.text : '';
  }

  private note(text:string) {
    this.actionNote={text,until:this.tick+72};
  }

  private get activeChronicle() {
    const id=this.profile.activeChronicleSetId;
    const set=id ? this.m1Data.chronicleById[id] : undefined;
    if(set?.classId && set.classId!==this.profile.jobId)return;
    return this.weaponRules < 10 || set?.lineage===JOB_LABELS_CN[this.profile.jobId].lineage ? set : undefined;
  }
  private placeFieldDevice(skill:SkillDefinition,secondary=false){
    if (this.weaponRules >= 36) {
      this.spawnUnifiedFieldForSkillV36(skill);
      return;
    }
    const dual=skill.id==='mechanic_a' && (!secondary||this.weaponRules>=33) &&
      this.weaponRules>=27 && this.resolveBuildTransformsV27(skill).active.some(t=>t.id==='OV03');
    const id=this.nextRobotId++;
    const power=runnerBaseDamage(this.combatWeapon?.magAtk??150,this.profile.level);
    placeDevice(this.legacySummonedRobots,skill.id,dual?[id,this.nextRobotId++]:id,this.player,power,
      this.tick,this.events,skill.formId,powerRate(this.training,skill),this.roomGeometry.walkXMax,this.deviceChronicle,this.weaponRules);
  }

  private get deviceChronicle(){return this.weaponRules>=33?this.activeChronicle:undefined;}

  private talismanFor(skill:SkillDefinition, legacyMatch:'slot'|'damage'='slot') {
    const equipped=(this.profile.equippedTalismans??[]).map(id=>this.m1Data.talismanById[id])
      .filter(t=>t && (!t.classId || t.classId===this.profile.jobId));
    if (this.weaponRules<10) {
      return equipped.find(t=>legacyMatch==='damage' && t.targetSkillId
        ? t.targetSkillId===skill.id : t.targetSlotKey===skill.slotKey);
    }
    return matchingTalisman(equipped,skill,
      this.weaponRules>=27 && this.profile.jobId==='berserker'?getV27PresetChoice(this.profile):undefined,
      this.weaponRules>=36 && this.skillPrimitives.revision6Casts);
  }

  private skillRangeMult(skill:SkillDefinition){
    const chronicle=this.activeChronicle;
    const talisman=this.talismanFor(skill);
    const range = this.weaponRules >= 15 ? runeFactors(this.profile,skill.id).range : 1;
    return (chronicle?.rangeMult??1)*(talisman?.rangeMult??1)*range;
  }

  public tryStartSkill(
    skill: SkillDefinition,
    isCommand: boolean,
    discount?: CommandDiscount,
    v35CancelReason?: V35CrossSkillCancelResult['reason'],
    inputSource?: ResolvedCastInputSource,
    v36PendingCancelCommit?: () => void,
  ): boolean {
    const canDetonateAny =
      (this.weaponRules < 36 && canDetonate(this.legacySummonedRobots)) ||
      (this.weaponRules >= 35 && this.skillPrimitives.hasArmedUnifiedFields());
    if (this.weaponRules >= 13 && skill.id === 'mechanic_d' && !canDetonateAny) {
      this.note('先放置可引爆的装置');
      return false;
    }
    const p = this.player;
    if (this.weaponRules >= 36) {
      const activePresetCheck = this.profile.skillPresets?.[this.profile.activeSkillPresetIndex ?? 0];
      if (!isSkillCastableBySpV36(activePresetCheck, skill, this.weaponRules)) {
        this.note('技能已洗至 0 级，无法施放');
        return false;
      }
    }
    // WS-C C0: Check Hitbox Studio WeakSet BEFORE any wrapper/clone can replace timeline identity!
    const rawIsStudio = isStudioTimeline(skill);
    // WS-4 §1.3 #9: Dark Knight dual-page chain slot read-only peek (committed ONLY after MP/cube/CD pass!)
    let dkChainCast = false;
    let dkChainIndexToCommit: 0 | 1 | 2 | undefined;
    let availForDk: readonly SkillDefinition[] | null = null;
    if (
      this.weaponRules >= 36 &&
      this.profile.jobId === 'dark_knight' &&
      inputSource?.kind === 'dk_chain_slot' &&
      inputSource.physicalKey
    ) {
      availForDk = this.getAvailableSkills();
      const dkPeek = this.cancelGraph.peekDarkKnightChainPress({
        page: this.activeHotbarPage,
        slotKey: inputSource.physicalKey as HotbarSlotKey,
        weaponRules: this.weaponRules,
      });
      if (dkPeek.handled) {
        if (dkPeek.blockedBySharedCd) {
          this.note('连招链均摊冷却中');
          return false;
        }
        if (dkPeek.stageSkillId) {
          const stageSk = availForDk.find((s) => s.id === dkPeek.stageSkillId);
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
      this.profile.jobId === 'dark_knight' &&
      !dkChainCast &&
      this.cancelGraph.canConsumeDarkKnightTimeEnergyJump('dark_knight', skill, false, this.weaponRules);
    let dkTimeJumpCast = false;
    // WS-4 §1.3 #8: Elven Knight ek_f rewrites to fast 11t single-hit chain-cut under rules >= 36
    if (this.weaponRules >= 36 && this.profile.jobId === 'elven_knight' && skill.id === 'ek_f' && !rawIsStudio) {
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
        ? resolveTransformedSlotSkill(skill, this.profile.jobId, p.buffs, this.weaponRules, rawIsStudio)
        : null;
    if (slotTransform && !isTransformBarSubSkillV36) {
      skill = slotTransform.skill;
    }
    const preservedTransformFormSpec = slotTransform?.skill.formSpec;
    skill = heldWeaponSkill(skill, this.getEquippedWeaponSubType(), this.weaponRules);
    skill = applyV34SkillDataCorrection(skill, this.weaponRules);
    skill = applyV36SkillDataCorrection(skill, this.weaponRules);
    if(!this.technique.accepts(skill,p)){
      this.note(caption("先使用四系装填"));
      return false;
    }
    skill=classTechnique(skill,p,this.getEquippedWeaponSubType(),this.weaponRules);
    if (this.weaponRules >= 34) {
      skill = applyBasicSkillAdjustmentsV34(skill, this.getEquippedWeaponSubType(), p.basicComboStep ?? 0, this.weaponRules);
    }
    if (preservedTransformFormSpec && !skill.formSpec) {
      skill = { ...skill, formSpec: preservedTransformFormSpec };
    }
    const isEagleStompFollowup =
      this.weaponRules >= 34 &&
      Boolean(skill.isAirZ) &&
      skill.cooldownSec === 0 &&
      getAirZArchetype(this.profile.jobId) === 'eagle_stomp' &&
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

    // Gate 5: Strict True Awakening (Y) <-> Linked Awakening (R or T) cooldown lock (no bypass!)
    const availSkills = this.getAvailableSkills();
    const linkedSlot = this.lockedTrueAwakeningLink === 'first' ? 'R' : 'T';
    const linkedAwakening = availSkills.find((s) => s.slotKey === linkedSlot);
    if (skill.slotKey === 'Y' && linkedAwakening) {
      if ((p.cooldowns[linkedAwakening.id] ?? 0) > 0) {
        this.pushFloat(
          p.x,
          p.y,
          115,
          0,
          'status',
          `真觉受关联${linkedSlot === 'R' ? '一觉' : '二觉'}冷却锁定!`,
        );
        return false;
      }
    }

    const availableCubes = this.isDeathTower ? this.towerCubes : this.profile.materials.colorlessCubes;
    const release = this.mentor==='reserve' && this.choices.canRedeem(skill);
    const baseCubeCost = release ? 0 : skill.cubeCost;

    const cmdCd = isCommand && discount ? discount.cdMult : 1.0;
    const cmdMp = isCommand && discount ? discount.mpMult : 1.0;
    const catalog = this.catalogWeapon,
      magical = skill.timeline.hits[0]?.damageMode.startsWith('magical') ?? deviceOnly(skill.id);
    const mpFactor = 1 + (magical ? (catalog?.magMpPct ?? 0) : (catalog?.physMpPct ?? 0)) / 100;
    const cdFactor = 1 + (magical ? (catalog?.magCdPct ?? 0) : (catalog?.physCdPct ?? 0)) / 100;
    const baseMpCost = Math.floor(skill.mpCostBase * cmdMp * mpFactor * (release ? .5 : 1));

    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const arm = this.profile.equipped.armor;
    const hasAccessory = (id:string) => this.hasAccessory(id);
    const eqV26 = this.weaponRules >= 26 ? this.getEquipmentEffects() : null;
    const activeChronicle = this.activeChronicle;
    const activeTalisman = this.talismanFor(skill);
    const cataclysmCdr = eqV26
      ? eqV26.epicArmorCdrPct
      : (arm?.templateId === 'm3_epic_magic_cataclysm_85' ? 32 : 0);
    const refinedRingCdr = eqV26
      ? eqV26.refinedRingCdrPct
      : (hasAccessory('m3_epic_refined_ring_85') ? 15 : 0);
    const passiveCastModsV36 =
      this.weaponRules >= 36
        ? this.classPassives.collectDamageModifiers({
            jobId: this.profile.jobId,
            weaponSubType: this.getEquippedWeaponSubType(),
            awakeningTier: this.profile.awakeningTier ?? 0,
            weaponRules: this.weaponRules,
            optionalSpLevelsById: this.profile.skillPresets?.[this.profile.activeSkillPresetIndex ?? 0]?.skillSpLevels,
            includeAwakeningPassives: this.awakeningPassivesEnabledV36,
            hpRatio: p.hp / Math.max(1, p.maxHp),
          })
        : null;
    const totalCdrPct =
      this.specialBonuses.cooldown +
      (meal?.cooldownReductionPct ?? 0) +
      p.fairyCdReductionPct +
      (this.mindStimulantTicks > 0 ? 20 : 0) +
      cataclysmCdr +
      refinedRingCdr +
      (hasAccessory('m4_avarice_ring_85') ? 10 : hasAccessory('m4_avarice_base_ring_85') ? 5 : 0) +
      (activeChronicle?.cooldownReductionPct ?? 0) +
      (activeTalisman?.cooldownReductionPct ?? 0) +
      (passiveCastModsV36?.cooldownReductionPct ?? 0);
    const runeCd = this.weaponRules >= 15 ? runeFactors(this.profile,skill.id).cooldown : 1;
    const cdr = Math.max(0.3, (1 - totalCdrPct / 100)*runeCd);
    const chakraSealDiscount = Boolean(
      eqV26?.isChakra85 &&
      KUNOICHI_SEAL_SKILL_IDS.has(skill.id) &&
      this.kunChakraWindowUntil > 0 &&
      this.tick <= this.kunChakraWindowUntil,
    );
    const chakraCdMult = chakraSealDiscount ? KUNOICHI_CHAKRA_CD_MULT : 1.0;
    const baseCdTicks = Math.round(
      skill.cooldownSec * FIXED_FPS * cdr * cmdCd * cdFactor * cooldownRate(this.training, skill) * chakraCdMult,
    );

    // WS-2 §2.1 P1-3: Compilation-forward BEFORE MP/cube check, resource deduction, and cooldown commitment!
    let compiledPlanV36: CompiledCastPlan | null = null;
    if (this.weaponRules >= 36) {
      const { modifiers, chronicleRefundCube } = this.collectCastModifiersForSkillV36(skill);
      compiledPlanV36 = compileEffectiveCastSkill({
        updatedSkills: this.skillPrimitives.updatedSkills,
        revisedCasts: this.skillPrimitives.revisedCasts,
        detailedCasts: this.skillPrimitives.detailedCasts, revision5Casts: this.skillPrimitives.revision5Casts,
        revision6Casts: this.skillPrimitives.revision6Casts,
        skill,
        jobId: this.profile.jobId,
        weaponSubType: this.getEquippedWeaponSubType(),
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
        baseAreaScale: this.skillRangeMult(skill),
        baseMpCost,
        baseCubeCost,
        baseCooldownTicks: baseCdTicks,
        modifiers,
        chronicleRefundCube,
      });
      skill = compiledPlanV36.skill;
    }

    const cost = compiledPlanV36 ? compiledPlanV36.effectiveCubeCost : baseCubeCost;
    const mpCost = compiledPlanV36 ? compiledPlanV36.effectiveMpCost : baseMpCost;
    if (availableCubes < cost) {this.note('无色不足 · 需要 '+cost+' 枚');return false;}
    if (p.mp < mpCost) {this.note('魔力不足 · 需要 '+mpCost);return false;}
    this.actionNote=undefined;
    if (release) {
      this.choices.spend(this.tick);
      this.note('回流 · 无色免耗，魔力减半');
    }

    p.mp -= mpCost;
    if (this.weaponRules >= 36 && !this.legacyV36Playback) spendSkillLifeV36(p, skill);
    if (this.isDeathTower) {
      this.towerCubes -= cost;
    } else {
      this.profile.materials.colorlessCubes -= cost;
    }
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
      const dkList = availForDk ?? availSkills;
      this.cancelGraph.commitDarkKnightChainPress({
        chainIndex: dkChainIndexToCommit,
        tick: this.tick,
        weaponRules: this.weaponRules,
        skillCooldownSecLookup: (sid) => dkList.find((s) => s.id === sid)?.cooldownSec ?? 6,
      });
    } else if (dkCanTimeJump) {
      this.cancelGraph.commitDarkKnightTimeEnergyJump(this.weaponRules);
      dkTimeJumpCast = true;
      this.pushFloat(p.x, p.y, p.height + 16, 0, 'poise_break', '时间能量满格 · 6阶 200% 跳发!');
    }

    if (skill.slotKey === 'R' || skill.slotKey === 'T' || skill.slotKey === 'Y') {
      const is3rd = skill.slotKey === 'Y';
      const is2nd = skill.slotKey === 'T';
      this.awakeningCutInBanner = {
        title: is3rd
          ? `真·觉醒 (三次觉醒) · 极境巅峰`
          : `${is2nd ? '二次觉醒' : '一次觉醒'} · ${getAwakeningTitleForJob(
              this.profile.jobId,
              is2nd ? 2 : 1,
            )}`,
        skillName: skill.name,
        ticksLeft: is3rd ? 120 : 95,
      };
      const opening=skill.timeline.hits[0]?.vfxType;
      if(this.weaponRules < 10 && opening!==TEMPEST_PASS && opening!==FIST_CHARGE) {
        this.screenShakeTicks = is3rd ? 18 : 14;
        this.screenShakeIntensity = is3rd ? 11 : is2nd ? 9 : 7;
      }
    }

    const computedCdTicks = compiledPlanV36 ? compiledPlanV36.effectiveCooldownTicks : baseCdTicks;
    if (!isEagleStompFollowup && !bypassCdForV35Cancel && !dkChainCast) {
      if (useTransformSubCdV36) {
        this.v36TransformCooldowns[transformCdKeyV36] = computedCdTicks;
        this.transformBar.setSubSkillCooldown(transformCdKeyV36, computedCdTicks);
      } else {
        p.cooldowns[originalCooldownSkillId] = computedCdTicks;
        this.skillCooldownTotals[originalCooldownSkillId] = computedCdTicks;
        if (this.weaponRules >= 34) {
          for (const aliasId of getSharedAliasCooldownIds(originalCooldownSkillId, this.profile.jobId, availSkills)) {
            p.cooldowns[aliasId] = Math.max(p.cooldowns[aliasId] ?? 0, computedCdTicks);
            this.skillCooldownTotals[aliasId] = Math.max(this.skillCooldownTotals[aliasId] ?? 0, computedCdTicks);
          }
        }
      }
    }
    if (chakraSealDiscount) {
      this.kunChakraWindowUntil = 0;
      this.pushFloat(p.x, p.y, 108, 0, 'status', '烈焰苦无 · 结印冷却×0.8');
    } else if (eqV26?.isChakra85 && skill.id === 'kun_h') {
      this.kunChakraWindowUntil = this.tick + KUNOICHI_CHAKRA_WINDOW_TICKS;
    }

    // Synchronize linked awakening cooldown immediately when True Awakening (Y) fires!
    if (skill.slotKey === 'Y' && linkedAwakening) {
      const linkedTicks = Math.round(linkedAwakening.cooldownSec * FIXED_FPS * cdr);
      p.cooldowns[linkedAwakening.id] = Math.max(p.cooldowns[linkedAwakening.id] ?? 0, linkedTicks);
      this.skillCooldownTotals[linkedAwakening.id] = Math.max(
        this.skillCooldownTotals[linkedAwakening.id] ?? 0,
        linkedTicks
      );
      if (this.weaponRules >= 26) {
        this.linkedAwakeningLockUntil[linkedAwakening.id] = Math.max(
          this.linkedAwakeningLockUntil[linkedAwakening.id] ?? 0,
          this.tick + linkedTicks,
        );
      }
    }

    // B2-12: Refined Ring 5% non-awakening cast -> reset longest cooling eligible R/T awakening (1800-tick ICD, campaign only)
    if (
      eqV26?.refinedRingAwakeningResetActive &&
      this.refinedRingIcdTicks <= 0 &&
      skill.slotKey !== 'R' &&
      skill.slotKey !== 'T' &&
      skill.slotKey !== 'Y'
    ) {
      const candidates = availSkills.filter(
        (s) =>
          (s.slotKey === 'R' || s.slotKey === 'T') &&
          (p.cooldowns[s.id] ?? 0) > 0 &&
          (this.linkedAwakeningLockUntil[s.id] ?? 0) <= this.tick,
      );
      if (candidates.length > 0 && this.rng.combat.chance(REFINED_RING_RESET_CHANCE)) {
        candidates.sort((a, b) => {
          const diff = (p.cooldowns[b.id] ?? 0) - (p.cooldowns[a.id] ?? 0);
          if (diff !== 0) return diff;
          return a.slotKey === 'R' ? -1 : 1;
        });
        const chosen = candidates[0]!;
        p.cooldowns[chosen.id] = 0;
        delete this.skillCooldownTotals[chosen.id];
        this.refinedRingIcdTicks = REFINED_RING_ICD_TICKS;
        this.refinedRingResetCount += 1;
        this.pushFloat(p.x, p.y, 118, 0, 'poise_break', `${caption("棱界戒重置 · ")}${chosen.name}`);
        this.events.push({
          tick: this.tick,
          type: 'equipment_proc',
          skillId: chosen.id,
          x: p.x,
          y: p.y,
          z: 96,
          text: `棱界戒重置觉醒: ${chosen.name}`,
        });
      }
    }

    if (skill.buffEffect) {
      const switchingSins = this.weaponRules >= 36 && !this.legacyV36Playback && skill.buffEffect.id === SIN_AURA_ID;
      const bf = switchingSins ? sinAura(skill.buffEffect, this.lastSinAspect) : skill.buffEffect;
      const dur = buffDuration(skill,this.training);
      const buffSwapExtraPct = (this.profile.buffSwapBonusLevel ?? 0) * 2.5;
      const effSkillAtkPct = (bf.skillAttackPct ?? 0) + buffSwapExtraPct;
      const ex = p.buffs.find((b) => b.id === bf.id);
      if (ex) {
        ex.remainingTicks = dur;
        if (switchingSins) ex.name = buffSwapExtraPct > 0 ? `${bf.name} (换装+${this.profile.buffSwapBonusLevel})` : bf.name;
        ex.skillAttackPct = effSkillAtkPct;
        if(this.weaponRules>=33)ex.strBonus=chronicleStrength(activeChronicle,skill,this.weaponRules);
        if (this.weaponRules >= 36) {
          if (bf.intBonus !== undefined) ex.intBonus = bf.intBonus;
          if (bf.magCritPct !== undefined) ex.magCritPct = bf.magCritPct;
          if (bf.critDmgPct !== undefined) ex.critDmgPct = bf.critDmgPct;
          if (bf.damageReductionPct !== undefined) ex.damageReductionPct = bf.damageReductionPct;
          if (bf.statusTargetBonusPct) ex.statusTargetBonusPct = { ...bf.statusTargetBonusPct };
          ex.attackSpeedPct = bf.attackSpeedPct ?? ex.attackSpeedPct;
          ex.moveSpeedPct = bf.moveSpeedPct ?? ex.moveSpeedPct;
          ex.physCritPct = bf.physCritPct ?? ex.physCritPct;
          ex.bleedingTargetBonusPct = bf.bleedingTargetBonusPct ?? ex.bleedingTargetBonusPct;
        }
      } else {
        p.buffs.push({
          id: bf.id,
          name: buffSwapExtraPct > 0 ? `${bf.name} (换装+${this.profile.buffSwapBonusLevel})` : bf.name,
          remainingTicks: dur,
          strBonus: chronicleStrength(activeChronicle,skill,this.weaponRules),
          ...(this.weaponRules >= 36 && bf.intBonus !== undefined ? { intBonus: bf.intBonus } : {}),
          attackSpeedPct: bf.attackSpeedPct ?? 0,
          moveSpeedPct: bf.moveSpeedPct ?? 0,
          skillAttackPct: effSkillAtkPct,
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
        loadSilverRounds(ex ?? p.buffs[p.buffs.length - 1]!);
      }
      // V36 (WS-0 #4): Striker Power Fist Arena 20s (1200t) super-armor window with independent 30s (1800t) ICD.
      if (this.weaponRules >= 36 && skill.id === 'st_power_fist' && this.isArenaMatch) {
        if (this.tick >= this.stPowerFistArmorIcdUntilTick) {
          this.stPowerFistArmorUntilTick = this.tick + 1200;
          this.stPowerFistArmorIcdUntilTick = this.tick + 1800;
        }
      }
    }

    // V34/V36: Grant transformation awakening form buff (under rules >= 36, TransformBarRuntime owns single-source form:* clock!)
    if (this.weaponRules >= 36 && !rawIsStudio) {
      const tfTrigger = this.transformBar.onTriggerSkillCast({
        jobId: this.profile.jobId,
        skillId: skill.id,
        buffs: p.buffs,
        tick: this.tick,
        weaponRules: this.weaponRules,
        triggerBaseCooldownTicks: computedCdTicks,
        witchSageStoneDetached: this.classPassives.hasWitchSageStoneDetached(
          this.profile.jobId,
          this.profile.awakeningTier ?? 0,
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

    const blade = this.canUseLorienArsenal ? lorienBladeFor(this.combatWeapon) : null;
    const bladeSpeed = blade === 'heavy' ? -24 : blade === 'steel' ? 12 : 0;
    const techniqueSpeed =
      (this.technique.enabled&&skill.scalingMode==='attack_speed')||this.weaponRules >= 3 && (skill.id === 'wm_sst' || isHandBeat(skill.timeline.hits[0]?.vfxType))
        ? p.buffs.reduce((sum, b) => sum + (b.id === TERRANITE.buff ? 0 : b.attackSpeedPct), 0)
        : 0;
    const catalogSpeed =
      skill.id === 'wm_sst'
        ? 0
        : skill.scalingMode === 'cast_speed'
          ? (catalog?.castSpeedPct ?? 0)
          : (this.handlingWeapon(skill.timeline.hits[0]?.vfxType)?.attackSpeedPct ?? 0);
    const berserkerAtkSpeed =
      this.weaponRules >= 26 && this.profile.jobId === 'berserker' && skill.scalingMode === 'attack_speed'
        ? computeBerserkerAwakening(p.hp, p.maxHp).attackSpeedBonusPct
        : 0;
    const masteryForCast = this.getArmorMastery();
    const masteryCastOrAtkSpeed = !masteryForCast
      ? 0
      : skill.scalingMode === 'cast_speed'
        ? masteryForCast.castSpeedPct
        : skill.scalingMode === 'attack_speed'
          ? masteryForCast.attackSpeedPct
          : 0;
    const vagQiAtkSpeed =
      this.weaponRules >= 35 && skill.scalingMode === 'attack_speed'
        ? this.v35ClassSystems.getVagabondQiBonuses(this.profile.jobId, this.weaponRules).attackSpeedPct
        : 0;
    const passiveSpeedV36 = !passiveCastModsV36
      ? 0
      : skill.scalingMode === 'cast_speed'
        ? passiveCastModsV36.castSpeedPct
        : skill.scalingMode === 'attack_speed'
          ? passiveCastModsV36.attackSpeedPct
          : 0;
    const auraSpeedV36 =
      this.weaponRules >= 36 && skill.scalingMode !== 'fixed'
        ? this.skillPrimitives.collectActiveAuraModsV36(p.x, p.y, p.x, p.y).atkSpdPct
        : 0;
    const asBonus =
      p.fairySpeedBonusPct +
      (meal?.speedBonusPct ?? 0) +
      this.terraniteSpeed() +
      techniqueSpeed +
      catalogSpeed +
      berserkerAtkSpeed +
      masteryCastOrAtkSpeed +
      vagQiAtkSpeed +
      passiveSpeedV36 +
      auraSpeedV36 +
      (skill.scalingMode === 'attack_speed' ? bladeSpeed : 0);
    p.state = 'skill';
    this.restorePlayerStandHeight();
    if (this.weaponRules >= 34 && skill.isDashAttack && isGunnerSlideJob(this.profile.jobId)) {
      p.height = PLAYER_SLIDE_HEIGHT;
    }
    const primSpec =
      compiledPlanV36
        ? compiledPlanV36.formSpec
        : this.weaponRules >= 34
          ? lookupSkillFormSpec(skill, this.profile.jobId, this.weaponRules, rawIsStudio)
          : null;
    const frustArmedForPrimitive = Boolean(
      this.weaponRules >= 34 &&
      primSpec &&
      this.profile.jobId === 'asura' &&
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
      const delegateCharge = Boolean(primSpec?.delegation?.replacesLegacyCharge || primSpec?.charge);
      const delegateRepeat = Boolean(primSpec?.delegation?.replacesLegacyRepeat || primSpec?.rekka);
      const delegateGather = Boolean(primSpec?.channel?.pullStrength);
      skill=this.control.prepare(skill,this.getEquippedWeaponSubType(),this.weaponRules>=25?this.profile.jobId:undefined,delegateCharge);
      if (preservedTransformFormSpec && !skill.formSpec) {
        skill = { ...skill, formSpec: preservedTransformFormSpec };
      }
      this.control.start(skill,this.getEquippedWeaponSubType(),this.weaponRules,this.profile.jobId,
        compiledPlanV36 ? compiledPlanV36.areaScaleMult : (this.weaponRules>=33?this.skillRangeMult(skill):1),
        primSpec ? { charge: delegateCharge, repeat: delegateRepeat, gather: delegateGather } : undefined,
        this.weaponRules >= 36 ? inputSource : undefined, this.skillPrimitives.revisedCasts);
    }
    if (this.weaponRules >= 36) {
      const cgCastRes = this.cancelGraph.onSkillCast({
        jobId: this.profile.jobId,
        skill,
        weaponRules: this.weaponRules,
        wasCancelCast: this.v36CurrentCastWasCancel,
        wasDkChainCast: this.v36CurrentCastWasDkChain,
        wasDkTimeJumpCast: dkTimeJumpCast,
      });
      if (cgCastRes.elvenFinisher && cgCastRes.elvenFinisher.consumedSteps > 0) {
        this.control.areaScale *= cgCastRes.elvenFinisher.bonusAreaMult;
        this.pushFloat(
          p.x,
          p.y,
          p.height + 16,
          0,
          'poise_break',
          `盾剑突袭 ${cgCastRes.elvenFinisher.consumedSteps}C 核爆!`,
        );
      }
    }
    p.activeSkill = skill;
    if (this.weaponRules >= 36) {
      this.v36ActiveCastInputSource = inputSource ?? null;
    }
    this.hitstopInput.clear();
    this.blockedStrike=false;
    this.castTick=this.tick;
    if (this.weaponRules >= 36 && skill.secondaryTrigger && !primSpec?.charge) {
      this.armSecondaryTriggerV36(skill, this.castTick);
    }
    if (this.weaponRules >= 35) {
      if (!v35CancelReason) {
        this.v35ClassSystems.clearCastScopedBuffs();
      }
      this.v35ClassSystems.onSkillCast({
        jobId: this.profile.jobId,
        skill,
        tick: this.tick,
        castTick: this.castTick,
        weaponRules: this.weaponRules,
        chargeRatio: 0,
      });
    }
    if (this.weaponRules >= 29) {
      this.lastCastWeaponSnapshot = this.weaponSwap.snapshotCastWeapon(this.castTick);
    }
    const contractElem = this.weaponRules >= 29 ? this.frozenContract.element : this.profile.crystalElement;
    this.technique.begin(skill,p,this.tick,this.enemies,this.isArenaMatch,contractElem,powerRate(this.training,skill),this.roomGeometry.walkXMax,this.control.areaScale);
    p.tempestRoute=planTempest(p,this.enemies,skill,this.roomGeometry.walkXMax,this.control.areaScale);
    p.gauntletScale=skill.timeline.hits[0]?.vfxType===FIST_CHARGE?this.skillRangeMult(skill):undefined;
    p.skillTick = 0;
    p.skillRawTotalTicks = skill.timeline.totalTicks;
    let effectiveTotal = computeEffectiveTicks(
      skill.timeline.totalTicks,
      asBonus,
      skill.scalingMode,
    );
    if (
      this.weaponRules >= 26 &&
      skill.scalingMode !== 'fixed' &&
      p.statuses &&
      hasActiveStatus(p.statuses, 'slow')
    ) {
      effectiveTotal = applySlowToScalableTicks(effectiveTotal, true);
    }
    p.skillEffectiveTotalTicks = effectiveTotal;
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
        this.pushFloat(p.x, p.y, 122, 0, 'poise_break', caption("碎晶圣光 · 碎盾核爆 51,300!"));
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
        const nearest = [...this.enemies]
          .filter((en) => en.hp > 0)
          .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        if (nearest) {
          this.skillPrimitives.setFieldFocusTarget(nearest.uid, this.tick + 720);
          this.pushFloat(nearest.x, nearest.y, 118, 0, 'poise_break', caption("契印 · 集火 +15%!"));
        }
      } else if (skill.id === 'summoner_spirit_sacrifice') {
        const sac = this.skillPrimitives.executeSpiritSacrifice(this.buildSkillPrimitiveAdapter(),undefined,skill);
        if (sac.sacrificedCount > 0) {
          this.pushFloat(p.x, p.y, 118, sac.totalDamage, 'poise_break', `${caption("灵契献祭 · 引爆 ")}${sac.sacrificedCount} 体!`);
        }
      } else if (skill.id === 'summoner_wait_rally') {
        const nextHold = !this.skillPrimitives.isSummonsHoldFire();
        this.skillPrimitives.setSummonsHoldFire(nextHold, nextHold ? this.tick + 210 : 0);
        this.pushFloat(p.x, p.y, 116, 0, 'status', nextHold ? caption("集灵令停火 (3.5s)") : '解除停火令');
      } else if (skill.id === 'asura_wave_burst') {
        this.discipline.seals = Math.min(5, this.discipline.seals + 2);
        this.pushFloat(p.x, p.y, 114, 0, 'poise_break', `${caption("震潮 · 刻印 +2 (")}${this.discipline.seals}/5)`);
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
        this.pushFloat(p.x, p.y, 116, 0, 'poise_break', caption('魔躯化 · 回蓝18% / 恶魔力+3'));
      } else if (skill.id === 'crusader_slow_heal') {
        this.v36SlowHealRemainingTicks = 360;
        this.v36SlowHealNextPulseTick = this.tick + 30;
        if (this.tick > this.v36SlowHealBuffUntilTick) {
          this.v36SlowHealStacks = 0;
        }
        this.v36SlowHealStacks = Math.min(2, this.v36SlowHealStacks + 1);
        this.v36SlowHealBuffUntilTick = this.tick + 720;
        this.v36SlowHealCompAuraUntilTick = this.tick + 720;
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
        this.pushFloat(p.x, p.y, 116, 0, 'heal', `${caption("渐愈 · 6s回血24% / 智体+")}${intVal}`);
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
        this.pushFloat(p.x, p.y, 118, 0, 'heal', caption("灵泉复苏 · 30s双速+16% / 免死庇护!"));
      } else if (skill.id === 'crusader_healing_wind') {
        this.v36HealingWindRemainingTicks = 180;
        this.v36HealingWindNextPulseTick = this.tick + 30;
      } else if (skill.id === 'alt_lifeair') {
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.05), '生命之风');
      } else if (skill.id === 'ek_nature_guardian') {
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.25), 1200, true, '森灵庇佑');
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
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.85), 360, false, '极意气罩');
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
    if (this.weaponRules>=15 && activeChronicle?.signatureSkillId===skill.id) {
      if (activeChronicle.id.endsWith('_A')) {
        chronicleRecovery(p,skill);
      }
      if (this.weaponRules < 36 && activeChronicle.id.endsWith('_E') && cost>0 && !this.isDeathTower) {
        this.profile.materials.colorlessCubes+=1;
        this.note('归港 · 收回一枚无色');
      } else if (this.weaponRules >= 36 && compiledPlanV36 && compiledPlanV36.refundColorlessCube > 0) {
        this.note('归港 · 预减免无色消耗');
      }
    }
    p.firedHitIndices = new Set();
    this.sweepTargets.clear();
    this.clearWarpGrabState();
    this.castStatusOnceTargets.clear();
    if (this.weaponRules >= 26 && skill.isGrab) {
      this.tryAcquireWarpGrabLock(skill);
    }
    p.hasHitCurrentAction = false;
    this.events.push({
      tick: this.tick,
      type: 'skill_cast',
      skillId: skill.id,
      castTick: this.castTick,
      awakeningTier: this.weaponRules >= 10 ? awakeningTier(skill) : undefined,
      ...(isHandBeat(skill.timeline.hits[0]?.vfxType)?{vfxType:skill.timeline.hits[0].vfxType}:{}),
      weaponSubType: this.getEquippedWeaponSubType(),
      x: p.x,
      y: p.y,
      z: p.z,
    });

    // Albert's copied skills are independent of the donor's profession passives.
    if (this.weaponRules >= 27 && skill.id.startsWith('steal_')) {
      if (skill.id === 'steal_slayer_bremen') {
        placeStolenBremen(this.professionActions.state, p, this.tick, this.roomGeometry.walkXMax);
      } else if (this.weaponRules >= 36) {
        const field = stolenFieldV36(skill.id);
        if (field) {
          this.skillPrimitives.spawnUnifiedField(this.buildSkillPrimitiveAdapter(), skill.id, skill.slotKey, field, this.control.areaScale);
          this.events.push({ tick: this.tick, type: 'runner_deployed', skillId: skill.id, x: p.x, y: p.y, z: 0 });
        }
      } else if (skill.id === 'steal_gunner_rx78') {
        const power = runnerBaseDamage(this.combatWeapon?.magAtk ?? this.combatWeapon?.physAtk ?? 150, this.profile.level);
        const bot: FieldDevice = {
          ...deployRunner(this.nextRobotId++, p, power, 7, this.roomGeometry.walkXMax),
          summonedBy: 'steal_gunner_rx78',
        };
        this.legacySummonedRobots.push(bot);
        this.events.push({ tick: this.tick, type: 'runner_deployed', skillId: skill.id, x: bot.x, y: bot.y, z: bot.z });
      } else if (skill.id === 'steal_priest_white_tiger') {
        const prevIdx = this.legacySummonedRobots.findIndex((b) => b.summonedBy === 'steal_priest_white_tiger');
        if (prevIdx !== -1) this.legacySummonedRobots.splice(prevIdx, 1);
        const power = runnerBaseDamage(this.combatWeapon?.magAtk ?? this.combatWeapon?.physAtk ?? 150, this.profile.level);
        const tiger: FieldDevice = {
          id: this.nextRobotId++,
          kind: 'familiar',
          label: '偷师 · 白虎',
          x: clamp(p.x + p.facing * 44, WALKABLE_X_MIN + 20, this.roomGeometry.walkXMax - 20),
          y: p.y,
          z: 0,
          remainingTicks: 420,
          fireCooldownTicks: 32,
          damageValue: Math.round(power * 0.32),
          summonedBy: 'steal_priest_white_tiger',
        };
        this.legacySummonedRobots.push(tiger);
        this.events.push({ tick: this.tick, type: 'runner_deployed', skillId: skill.id, x: tiger.x, y: tiger.y, z: 0 });
      }
    }

    // P1-20 / S04 / OV03: Mechanic (HS-1) deploys persistent autonomous RX-78 Land Runner, EZ-8 Time Bomb & G-Series Orbiting Drones!
    if (this.weaponRules >= 36) {
      // Single-track V36: zero writes to legacySummonedRobots; mechanic_a/s/d route solely through SkillPrimitiveRuntime!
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
    }else if (this.weaponRules<13 && this.profile.jobId === 'mechanic') {
      const baseBotDmg = runnerBaseDamage(
        this.profile.equipped.weapon?.magAtk ?? this.profile.equipped.weapon?.physAtk ?? 150,
        this.profile.level,
      );
      if (skill.slotKey === 'A') {
        const bot = deployRunner(this.nextRobotId++, p, baseBotDmg, this.weaponRules >= 4 ? 7 : 18);
        this.legacySummonedRobots.push(bot);
        if (this.weaponRules >= 4)
          this.events.push({ type: 'runner_deployed', tick: this.tick, x: bot.x, y: bot.y, z: 0 });
      } else if (skill.slotKey === 'S') {
        this.legacySummonedRobots.push({
          id: this.nextRobotId++,
          kind: 'ez8_bomb',
          label: 'Ez-8 自爆者',
          x: clamp(p.x + p.facing * 60, WALKABLE_X_MIN + 20, WALKABLE_X_MAX - 20),
          y: p.y,
          z: 0,
          remainingTicks: 240,
          fireCooldownTicks: 48,
          damageValue: Math.round(baseBotDmg * 1.65),
        });
      } else if (skill.slotKey === 'D' || skill.slotKey === 'F') {
        this.legacySummonedRobots.push({
          id: this.nextRobotId++,
          kind: 'g_series_drone',
          label: skill.slotKey === 'D' ? '浮游炮台' : '猎击炮台',
          x: p.x,
          y: p.y,
          z: 88,
          remainingTicks: 420,
          fireCooldownTicks: 22,
          damageValue: Math.round(baseBotDmg * 0.65),
        });
      }
    }
    return true;
  }

  /** Step autonomous Mechanic robots, Anton Explorer Club Companion APCs & Natural Guardian full-screen storms! */
  private stepSummonedRobotsAndCompanions(): void {
    // 1. Decay Natural Guardian full-screen elemental disaster visuals
    for (let i = this.elementalDisasters.length - 1; i >= 0; i--) {
      this.elementalDisasters[i].remainingTicks -= 1;
      if (this.elementalDisasters[i].remainingTicks <= 0) {
        this.elementalDisasters.splice(i, 1);
      }
    }

    // 2. Step Mechanic persistent autonomous robots (HS-1 parallel combat while player moves/casts freely!)
    if (this.weaponRules >= 36) {
      // WS-0 #2/#3: legacySummonedRobots retired permanently under weaponRules >= 36 (length === 0).
    } else if(this.weaponRules>=13){
      advanceDevices(this.legacySummonedRobots,this.enemies,this.player,this.tick,this.events,(target,amount,label)=>{
        target.hp=Math.max(0,target.hp-amount);
        this.totalDamageDealt+=amount;
        this.pushFloat(target.x,target.y,68,amount,'yellow',label);
        if (this.weaponRules >= 26 && target.hp > 0) {
          const devTough = applyToughnessDamage(target.toughness, {
            basePoiseDamage: 0,
            weaponPoiseFactor: 1,
            isGrabCannon: false,
            isCounter: false,
          });
          if (devTough.triggeredBerserkPush) this.enqueueBerserkPush(target);
        }
        if(target.hp<=0){
          this.handleEnemyKilled(target);
          const i=this.enemies.indexOf(target);
          if(i>=0)this.enemies.splice(i,1);
        }
      },cast=>this.phrase.contact('mechanic',this.coreData.classPacks.mechanic.skills.find(s=>s.id==='mechanic_f')!,this.tick,cast,this.player),
        this.technique.enabled&&this.player.buffs.some(b=>b.id==='buff_mechanic'),
        this.roomGeometry.walkXMax,
        this.weaponRules >= 28 ? this.logicalViewport : undefined,
        this.weaponRules);
    }else for (let i = this.legacySummonedRobots.length - 1; i >= 0; i--) {
      const bot = this.legacySummonedRobots[i];
      bot.remainingTicks -= 1;
      if (bot.remainingTicks <= 0) {
        this.legacySummonedRobots.splice(i, 1);
        continue;
      }
      const target = this.enemies[0];
      if (bot.kind === 'g_series_drone') {
        const angle = this.tick * 0.08 + bot.id * 1.4;
        bot.x = clamp(this.player.x + Math.cos(angle) * 68, WALKABLE_X_MIN, WALKABLE_X_MAX);
        bot.y = clamp(this.player.y + Math.sin(angle) * 26, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
        bot.fireCooldownTicks -= 1;
        if (target && bot.fireCooldownTicks <= 0) {
          bot.fireCooldownTicks = 24;
          target.hp = Math.max(0, target.hp - bot.damageValue);
          this.totalDamageDealt += bot.damageValue;
          this.pushFloat(target.x, target.y, 76, bot.damageValue, 'yellow', bot.label);
          if (target.hp <= 0) {
            this.handleEnemyKilled(target);
            this.enemies.splice(0, 1);
          }
        }
      } else if (bot.kind === 'rx78_runner') {
        if (target) {
          if (advanceRunner(bot, target, this.weaponRules >= 4)) {
            // Detonate RX-78 runner against nearby enemies!
            let total = 0;
            for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
              const en = this.enemies[ei];
              const accepts =
                this.weaponRules >= 4
                  ? inRunnerBurst(bot, en) &&
                    !en.agnesEyeOpen &&
                    !en.spinDeflectActive &&
                    en.reflectMode !== 'magical' &&
                    !(en.matekaShieldActive && (en.matekaBreakTicks ?? 0) <= 0)
                  : Math.hypot(en.x - bot.x, en.y - bot.y) <= 135;
              if (accepts) {
                en.hp = Math.max(0, en.hp - bot.damageValue);
                this.totalDamageDealt += bot.damageValue;
                total += bot.damageValue;
                this.pushFloat(en.x, en.y, 68, bot.damageValue, 'crit', caption("巡蜂 自爆!"));
                if (en.hp <= 0) {
                  this.handleEnemyKilled(en);
                  this.enemies.splice(ei, 1);
                }
              }
            }
            if (this.weaponRules >= 4)
              this.events.push({
                type: 'runner_burst',
                tick: this.tick,
                x: bot.x,
                y: bot.y,
                z: 12,
                value: total,
              });
            this.legacySummonedRobots.splice(i, 1);
          }
        }
      } else if (bot.kind === 'ez8_bomb') {
        bot.fireCooldownTicks -= 1;
        if (bot.fireCooldownTicks <= 0) {
          for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
            const en = this.enemies[ei];
            if (Math.hypot(en.x - bot.x, en.y - bot.y) <= 185) {
              en.hp = Math.max(0, en.hp - bot.damageValue);
              this.totalDamageDealt += bot.damageValue;
              this.pushFloat(en.x, en.y, 78, bot.damageValue, 'crit', 'Ez-8 定时爆破!');
              if (en.hp <= 0) {
                this.handleEnemyKilled(en);
                this.enemies.splice(ei, 1);
              }
            }
          }
          this.legacySummonedRobots.splice(i, 1);
        }
      }
    }

    // 3. Step Anton Explorer Club Companion APCs inheriting player gear attack stats & F11 Tactical Wheel orders!
    const eqCompV26 = this.weaponRules >= 26 ? this.getEquipmentEffects() : null;
    const activeOrder = this.weaponRules >= 28 ? this.tacticalWheel.activeOrder : null;
    for (let compIdx = 0; compIdx < this.companionApcs.length; compIdx++) {
      const comp = this.companionApcs[compIdx]!;
      const sharedAuraV36 =
        this.weaponRules >= 36 ? this.getCompanionSharedAuraV36(compIdx) : null;
      if (sharedAuraV36) comp.sharedAura = sharedAuraV36;
      const moveScaleX = sharedAuraV36 ? 1 + sharedAuraV36.moveSpdPct / 100 : 1;
      const moveScaleY = sharedAuraV36 ? 1 + sharedAuraV36.moveSpdPct / 100 : 1;
      if (activeOrder?.kind === 'guard_mechanism' && activeOrder.guardPoint) {
        const gx = activeOrder.guardPoint.x - comp.x;
        const gy = activeOrder.guardPoint.y - comp.y;
        const gd = Math.hypot(gx, gy);
        if (gd > 24) {
          comp.facing = gx >= 0 ? 1 : -1;
          comp.x = clamp(comp.x + (gx / gd) * 210 * moveScaleX * FIXED_DT, WALKABLE_X_MIN + 20, this.roomGeometry.walkXMax - 20);
          comp.y = clamp(comp.y + (gy / gd) * 145 * moveScaleY * FIXED_DT, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
          continue;
        }
      }
      const focusTarget =
        activeOrder && activeOrder.targetUid !== null
          ? this.enemies.find((en) => en.uid === activeOrder.targetUid && en.hp > 0)
          : undefined;
      const target =
        focusTarget ??
        (this.weaponRules >= 26
          ? (this.enemies.find((en) => this.isEnemyVulnerableToCompanionV26(en)) ?? this.enemies[0])
          : this.enemies[0]);
      if (!target) continue;
      const dx = target.x - comp.x;
      const dy = target.y - comp.y;
      const dist = Math.hypot(dx, dy);
      comp.facing = dx >= 0 ? 1 : -1;
      if (this.weaponRules >= 26) {
        const baseMain = comp.baseOwnerMainStat ?? this.computeOwnerBaseMainStatV26(comp.classId);
        const view = computeCompanionAuraAttack(comp.inheritedAtk, baseMain, Boolean(eqCompV26?.tacticalFullAuraActive));
        comp.stats = {
          baseOwnerMainStat: baseMain,
          auraStrIntBonus: view.auraStrIntBonus,
          auraVitSprBonus: view.auraVitSprBonus,
          vitSprDrPct: view.vitSprDrPct,
          whitePct: view.whitePct,
        };
      }
      if (dist > 95) {
        comp.x = clamp(comp.x + (dx / dist) * 190 * moveScaleX * FIXED_DT, WALKABLE_X_MIN + 20, this.roomGeometry.walkXMax - 20);
        comp.y = clamp(comp.y + (dy / dist) * 130 * moveScaleY * FIXED_DT, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
      } else {
        comp.attackCooldownTicks -= 1;
        if (comp.attackCooldownTicks <= 0) {
          if (this.weaponRules >= 26) {
            // H01: Under v26, Companion APCs respect invulnerability, quick_rebound, Agnes Eye, Mateka Shield & spin deflect!
            if (!this.isEnemyVulnerableToCompanionV26(target)) {
              comp.attackCooldownTicks = 12;
              continue;
            }
            const baseMain = comp.baseOwnerMainStat ?? this.computeOwnerBaseMainStatV26(comp.classId);
            const atk = computeCompanionAuraAttack(comp.inheritedAtk, baseMain, Boolean(eqCompV26?.tacticalFullAuraActive));
            const auraApplied = sharedAuraV36
              ? applyCompanionSharedAuraV36(atk.mainDamage, 54, 190, 130, sharedAuraV36)
              : null;
            comp.attackCooldownTicks = auraApplied ? auraApplied.effectiveCooldownTicks : 54;
            const mainDmg = auraApplied ? auraApplied.effectiveAtk : atk.mainDamage;
            const whiteDmg = atk.whitePct > 0 ? Math.max(0, Math.floor(mainDmg * (atk.whitePct / 100) + 1e-9)) : atk.whiteDamage;
            const totalDmg = mainDmg + whiteDmg;
            target.hp = Math.max(0, target.hp - totalDmg);
            this.totalDamageDealt += totalDmg;
            const mainFloatId = this.pushFloat(target.x, target.y, 92, mainDmg, 'yellow', comp.name, undefined, undefined, {
              source: 'main',
              targetUid: target.uid,
              partIndex: 0,
            });
            if (whiteDmg > 0) {
              this.pushFloat(target.x + 16, target.y, 76, whiteDmg, 'white', '战术光环 45% 白字', undefined, undefined, {
                source: 'bonus',
                groupId: mainFloatId,
                targetUid: target.uid,
                partIndex: 1,
              });
            }
          } else {
            comp.attackCooldownTicks = 54;
            target.hp = Math.max(0, target.hp - comp.inheritedAtk);
            this.totalDamageDealt += comp.inheritedAtk;
            this.pushFloat(target.x, target.y, 92, comp.inheritedAtk, 'white', comp.name);
          }
          if (target.hp <= 0) {
            this.handleEnemyKilled(target);
            const tIdx = this.enemies.indexOf(target);
            if (tIdx >= 0) this.enemies.splice(tIdx, 1);
          }
        }
      }
    }
  }

  private isEnemyVulnerableToCompanionV26(e: DungeonEnemyInstance): boolean {
    if (e.hp <= 0) return false;
    if (e.invulnTicks > 0 || e.state === 'quick_rebound') return false;
    if (e.def.aiStyle === 'anton_agnes_boss' && e.agnesEyeOpen) return false;
    if (e.def.aiStyle === 'anton_mateka_boss' && e.matekaShieldActive && (e.matekaBreakTicks ?? 0) <= 0) return false;
    if (e.spinDeflectActive) return false;
    return true;
  }

  private resolveHitAgainstAllEnemies(
    skill: SkillDefinition,
    hit: SkillHitEvent,
    worldBox: AABB3D,
    settled?: Set<number>,
    primitiveCtx?: {
      targetUid: number;
      castId: number;
      castTick: number;
      damageScaleOverride: number;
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
      label?: string;
      silverRound?: boolean;
    },
    silverRound = primitiveCtx?.silverRound ?? false,
  ): boolean {
    const p = this.player;
    const wpn = this.combatWeapon;
    const arm = this.profile.equipped.armor;
    const hasAccessory = (id:string) => this.hasAccessory(id);
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    // P1-21: Aggregate stats across all 12 Combat + 4 Honor slots (excluding duplicate references to legacy 3 slots)
    const extSlots = this.profile.extendedEquipped ?? {};
    const allEquippedPieces = equippedPieces(this.profile, wpn, this.weaponRules);
    const {physAtk:basePhysAtk, magAtk:baseMagAtk, indepAtk, weaponCard:wpnCard, enchant} =
      weaponAttack(
        this.profile,
        this.m1Data,
        wpn,
        this.weaponRules,
        allEquippedPieces,
        this.gearBonus,
        this.weaponRules >= 29 ? this.frozenContract : null,
      );
    const {str:extraStr,crit:extraCritPct}=wornStats(allEquippedPieces,this.gearBonus,this.specialBonuses);

    let totalStr =
      baseStatForLevel(this.profile.level) + extraStr + (meal?.strBonus ?? 0) + this.clubFourStatBonus;
    // Equipment and buffs feed both stats. STR-only cards never leak into INT.
    let intBase = totalStr + enchant.int;
    totalStr += enchant.str;
    const catalog = this.catalogWeapon;
    const eqV26 = this.weaponRules >= 26 ? this.getEquipmentEffects() : null;
    let skillAtkMults: number[] =
      eqV26?.isHandCannon85
        ? []
        : [...(catalog?.modifiers.skillAttackMultipliers ?? [])];
    if (
      eqV26?.isHandCannon85 &&
      this.profile.jobId === 'launcher' &&
      LAUNCHER_HEAVY_SKILL_IDS.has(skill.id)
    ) {
      skillAtkMults.push(0.28);
    }
    if (this.specialBonuses.skill && skill.slotKey!=='X')skillAtkMults.push(this.specialBonuses.skill/100);
    if (wpn?.templateId.startsWith('voyage_65_') && skill.slotKey!=='X') skillAtkMults.push(.08);
    if (this.weaponRules <= 35) {
      if ((this.profile.awakeningTier ?? 0) >= 1) skillAtkMults.push(0.15); // Lv.50 1st Awakening Passive!
      if ((this.profile.awakeningTier ?? 0) >= 2) skillAtkMults.push(0.22); // Lv.75 2nd Awakening Passive!
      if ((this.profile.awakeningTier ?? 0) >= 3) skillAtkMults.push(0.3); // Lv.85 True Awakening Origin Passive!
    }
    const classPassiveModsV36 =
      this.weaponRules >= 36
        ? this.classPassives.collectDamageModifiers({
            jobId: this.profile.jobId,
            weaponSubType: this.getEquippedWeaponSubType(),
            awakeningTier: this.profile.awakeningTier ?? 0,
            weaponRules: this.weaponRules,
            optionalSpLevelsById: this.profile.skillPresets?.[this.profile.activeSkillPresetIndex ?? 0]?.skillSpLevels,
            includeAwakeningPassives: this.awakeningPassivesEnabledV36,
            hpRatio: p.hp / Math.max(1, p.maxHp),
          })
        : null;
    const univBonusesV36 =
      this.weaponRules >= 36
        ? computeUniversalRuntimeBonusesV36(this.getUniversalSpBucketV36(), this.weaponRules)
        : null;
    if (classPassiveModsV36 && classPassiveModsV36.skillAtkMults.length > 0) {
      skillAtkMults.push(...classPassiveModsV36.skillAtkMults);
    }
    if (this.antonDamageBonusPct > 0) skillAtkMults.push(this.antonDamageBonusPct / 100);
    // M4 Savior / Shengyao Apostle Weapon Independent Multipliers (+35% / +20% = 1.62×; Shengyao +40% / +22% = 1.708×)!
    if (isShengyaoWeapon(wpn)) {
      skillAtkMults.push(0.4);
      if (this.saviorLiberationTicks > 0) skillAtkMults.push(0.22);
    } else if (isSaviorWeapon(wpn)) {
      skillAtkMults.push(0.35);
      if (this.saviorLiberationTicks > 0) skillAtkMults.push(0.2);
    }
    if (this.profile.stealSkillLearned) skillAtkMults.push(0.06); // Lv.35 Albert Steal Bonus
    if (p.fairyAttackBonusPct > 0) skillAtkMults.push(p.fairyAttackBonusPct / 100);
    // P1-21 / G3-N Invariant: Full 5-Piece Native Armor Resonance (+20% STR/INT & +8% Skill Atk) ONLY activates when ALL 5 armor slots
    // (top, bottom, shoulder, belt, shoes) are equipped AND match the class's native armor mastery!
    const nativeArmor = JOB_LABELS_CN[this.profile.jobId].armorMastery;
    const armorFiveSlots: Array<OwnedGearInstance | null | undefined> = [
      extSlots.top ?? arm,
      extSlots.bottom,
      extSlots.shoulder,
      extSlots.belt,
      extSlots.shoes,
    ];
    const matchingArmorCount = armorFiveSlots.filter(
      (piece) => piece && piece.armorMaterial === nativeArmor,
    ).length;
    if (this.weaponRules <= 25 && matchingArmorCount === 5) {
      totalStr = Math.round(totalStr * 1.2);
      intBase = Math.round(intBase * 1.2);
      skillAtkMults.push(0.08);
    }
    const masteryV26 = this.getArmorMastery();
    // P1-17 / G3-G & G3-CP: Chronicle 9-Piece Set exact signature multiplier (e.g., Seven-Branch 9pc = +40% on wm_draw_sword!)
    const activeChronicle = this.activeChronicle;
    const setPower=chroniclePower(activeChronicle,skill);
    if(setPower)skillAtkMults.push(setPower);
    // P1-17 / G3-CP: Match CP Talisman by exact skill ID first (e.g. cp_draw_phantom -> wm_draw_sword on G), else targetSlotKey!
    const activeTalisman = this.talismanFor(skill,'damage');
    if (activeTalisman) {
      skillAtkMults.push(activeTalisman.skillAtkBonusPct / 100);
    }
    // P1-20: Apply SP/TP Skill Build scaling + 9-Rune Socket modifiers for this exact skill!
    if (this.weaponRules >= 36 && primitiveCtx?.paramSnapshot) {
      const snapGain = primitiveCtx.paramSnapshot.trainingRateSnapshot - 1;
      if (Math.abs(snapGain) > 1e-6) skillAtkMults.push(snapGain);
    } else if (this.weaponRules >= 36) {
      const activePreset = this.profile.skillPresets?.[this.profile.activeSkillPresetIndex ?? 0] ?? undefined;
      const rate = powerRate(
        {
          job: this.profile.jobId,
          book: activePreset ?? this.training?.book,
          form: this.training?.form,
          slot: this.training?.slot,
        },
        skill,
      );
      if (Math.abs(rate - 1) > 1e-6) skillAtkMults.push(rate - 1);
    } else {
      const activePreset = this.profile.skillPresets?.[this.profile.activeSkillPresetIndex ?? 0] ?? null;
      const spExtraLv = activePreset?.skillSpLevels?.[skill.id] ?? 0;
      const tpLv = activePreset?.skillTpLevels?.[skill.id] ?? 0;
      if (spExtraLv > 0) skillAtkMults.push(spExtraLv * 0.03);
      if (tpLv > 0) skillAtkMults.push(tpLv * 0.1);
      if(this.training?.form==='force' && this.training.slot===skill.slotKey)skillAtkMults.push(.1);
    }
    const matchingRunes = (this.profile.equippedRunes ?? []).filter((r) => r.targetSkillId === skill.id);
    for (const rn of matchingRunes) {
      if (rn.damagePct !== 0) skillAtkMults.push(rn.damagePct / 100);
    }
    // Magic Cataclysm 85 Epic: Basic Training ×2.5 (v25 top; v26 moves to shoulder via basicTrainingMultiplier in calculateDamage)
    if (this.weaponRules <= 25 && arm?.templateId === 'm3_epic_magic_cataclysm_85' && skill.isBasicTraining) {
      skillAtkMults.push(1.5);
    }
    for (const b of p.buffs) {
      totalStr += b.strBonus;
      intBase += this.weaponRules >= 36 ? (b.intBonus ?? b.strBonus) : b.strBonus;
      if (b.skillAttackPct > 0) skillAtkMults.push(b.skillAttackPct / 100);
    }
    // B1-04: Freeze Berserker Blood Awakening ratio ONCE at hit start (before any frenzy heal in this hit!)
    const berserkerAwakeV26 =
      this.weaponRules >= 26 && this.profile.jobId === 'berserker'
        ? computeBerserkerAwakening(p.hp, p.maxHp)
        : null;
    if (berserkerAwakeV26 && berserkerAwakeV26.skillAttackBonusRatio > 0) {
      skillAtkMults.push(berserkerAwakeV26.skillAttackBonusRatio);
    }
    if (
      this.weaponRules >= 34 &&
      p.parryCounterUntilTick !== undefined &&
      this.tick <= p.parryCounterUntilTick
    ) {
      skillAtkMults.push(univBonusesV36 ? univBonusesV36.parryCounterBonusRatio : 0.15);
      p.parryCounterUntilTick = undefined;
    }
    let frenzyHealedThisHit = false;
    const formalAccsV26 = this.weaponRules >= 26 ? this.getFormalAccessoriesV26() : null;

    const activeCrystalElem =
      this.weaponRules >= 29
        ? (this.frozenContract.active ? this.frozenContract.element : null)
        : this.profile.crystalElement;
    const epic = this.specialBonuses.epic;
    const {appliedElements,elemStats,whiteEntries,primaryYellows,wishWeapon} = gearOffense({
      wpn, arm, hasAccessory, wpnCard, enchant, allElement:this.gearBonus.element,
      passiveElemV36:classPassiveModsV36?.elemDamageBonus ?? 0,
      activeCrystalElem, catalog, eqV26, epic,
      countEmpty:()=>this.weaponRules>=36
        ? this.getBalmungEmptySummary().effectiveEmptyCount
        : emptyShortcuts(this.profile.emptiedQuickSlots).length,
    });

    const finishingKick=hit.vfxType===KICK_RELEASE;
    const finisher=finishingKick || hit.vfxType===TEMPEST_FINISH || hit.vfxType===FIST_IMPACT;
    let anyHit = false;
    this.blockedThisHit=false;
    // B2-08: Kick/push unpushed explosive corpse bombs 160px once via st_beat_drive or asura_h
    if (this.weaponRules >= 26 && EXPLOSIVE_BOMB_PUSH_SKILLS.has(skill.id) && this.explosiveCorpseBombs.length > 0) {
      for (const bomb of this.explosiveCorpseBombs) {
        if (bomb.pushed) continue;
        const bHurt = buildHurtbox(bomb.x, bomb.y, 0, 'downed', 42, 34, 48);
        if (aabbOverlap3D(worldBox, bHurt)) {
          if (pushExplosiveCorpseBomb(bomb, p.facing, this.roomGeometry.walkXMax)) {
            this.pushFloat(bomb.x, bomb.y, 64, 0, 'status', '击退爆裂体!');
          }
        }
      }
    }
    const deferredKillsV26 = new Set<number>();
    let guardianEvaluatedThisHit = Boolean(settled && this.guardianSweptEvaluated.has(settled));
    // F01: Re-validate & clear any stale startup warp-grab lock on the FIRST active hit evaluation
    // BEFORE skipping invulnerable, quick_rebound, or dead enemies!
    let verifiedWarpUid: number | null = null;
    if (!primitiveCtx && this.weaponRules >= 26 && skill.isGrab && this.warpGrabLock && !this.warpGrabLock.consumed) {
      const lock = this.warpGrabLock;
      const lockedTarget =
        lock.castTick === this.castTick && lock.roomCoord === this.currentRoomCoord
          ? this.enemies.find((m) => m.uid === lock.targetUid)
          : undefined;
      if (
        lockedTarget &&
        !settled?.has(lockedTarget.uid) &&
        revalidateWarpGrabTarget(p, this.buildEnemyGrabInfo(lockedTarget), worldBox) &&
        this.technique.canConnect(lockedTarget, skill, hit)
      ) {
        verifiedWarpUid = lockedTarget.uid;
        lock.consumed = true;
      } else {
        this.warpGrabLock = null;
      }
    }
    const enemiesSnapshot = this.weaponRules >= 26 ? [...this.enemies] : null;
    const loopLen = enemiesSnapshot ? enemiesSnapshot.length : this.enemies.length;
    for (let i = loopLen - 1; i >= 0; i--) {
      const e = enemiesSnapshot ? enemiesSnapshot[i]! : this.enemies[i];
      if (!e || e.hp <= 0) continue;
      if (primitiveCtx && e.uid !== primitiveCtx.targetUid) continue;
      if (settled?.has(e.uid)) continue;
      if (e.invulnTicks > 0 || (this.weaponRules >= 26 && e.state === 'quick_rebound')) continue;
      const hurt = buildHurtbox(
        e.x,
        e.y,
        e.z,
        e.state,
        e.def.hurtboxHalfW,
        e.def.hurtboxHalfY,
        e.def.hurtboxHeight,
      );
      let hitDetected = primitiveCtx ? true : aabbOverlap3D(worldBox, hurt) &&
        (!hit.sweep || overlapsSweep(worldBox, hurt));
      let isWarpGrab = false;
      const isGrabCannon = primitiveCtx
        ? primitiveCtx.isGrabCannon
        : this.weaponRules >= 26
          ? skill.isGrab && isGrabCannonTarget({
              anchored: e.def.anchored,
              tier: e.def.tier,
              toughnessPhase: e.toughness.phase,
              isSuperArmored: this.isSuperArmoredEnemy(e),
            })
          : skill.isGrab && (e.def.anchored || e.def.tier === 'boss');

      if (!primitiveCtx && !hitDetected && this.weaponRules >= 26 && skill.isGrab && verifiedWarpUid === e.uid) {
        hitDetected = true;
        isWarpGrab = true;
      }
      if (!hitDetected || (!primitiveCtx && !this.technique.canConnect(e,skill,hit))) continue;

      // V34 (WS-B B1): OTG admission gate (high standing basic zMin=26 / canHitDowned=false cannot hit grounded downed targets!)
      if (this.weaponRules >= 34 && e.state === 'downed' && e.z === 0 && !skill.isGrab && !primitiveCtx?.isProjectile && !primitiveCtx?.isFieldPulse) {
        if (!canHitDownedTargetV34(hit, worldBox)) {
          continue;
        }
      }

      // B2-07: Blind hit-rate gate (-25 pct pts) rolled strictly BEFORE crit/status/wake!
      if (this.weaponRules >= 26 && p.statuses && hasActiveStatus(p.statuses, 'blind')) {
        if (!rollBlindHitCheck(true, this.rng.combat)) {
          settled?.add(e.uid);
          this.pushFloat(e.x, e.y, e.z + e.def.hurtboxHeight + 12, 0, 'status', 'MISS (失明)');
          continue;
        }
      }

      settled?.add(e.uid);
      if(this.weaponRules<20)anyHit=true;
      const isCounter = e.aiState === 'windup' || e.aiState === 'active_attack';
      const isBack = isBackAttackHit(p.x, e.x, e.facing);
      const isGroggy = e.toughness.phase === 'groggy';

      // Special Boss Counterplay Mechanics (M1 Binoche + M2 Guardian/Nugol/Headless/Lotus!)
      let extraBossBreak = 0;
      if(e.aiState==='windup' && e.overloadHits!==undefined && !isGroggy &&
          (this.weaponRules<20 || e.overloadLastCast!==this.castTick)){
        e.overloadLastCast=this.castTick;
        e.overloadHits++;
        if(e.overloadHits>=2){
          this.cutOverload(e,false);
          extraBossBreak+=this.weaponRules>=20?20:35;
        }else e.aiMoveLabel=this.weaponRules>=20?'过载 · 再出一招或离开横线':'过载 · 再命中一次或离开横线';
      }
      const isPhysicalHit = hit.damageMode.startsWith('physical');
      if (
        (e.def.aiStyle === 'guardian_reflect_elite' || e.def.aiStyle === 'delezie_phantom_boss') &&
        e.reflectMode
      ) {
        if (
          (e.reflectMode === 'physical' && isPhysicalHit) ||
          (e.reflectMode === 'magical' && !isPhysicalHit)
        ) {
          const reflectDmg = Math.max(15, Math.round(p.maxHp * 0.08));
          p.hp = Math.max(1, p.hp - reflectDmg);
          this.pushFloat(
            p.x,
            p.y,
            108,
            reflectDmg,
            'status',
            e.reflectMode === 'physical' ? '💀反物理结界!' : '🪐反魔法结界!',
          );
          this.blockedStrike=this.blockedThisHit=true;
          continue;
        }
      }
      if (e.def.aiStyle === 'nugol_worm_boss' && e.spinDeflectActive) {
        const isRanged = this.weaponRules>=15 ? isReflectedProjectile(skill,hit) :
          Math.abs(p.x - e.x) > 180 || !isPhysicalHit;
        if (isRanged) {
          const bounceDmg = Math.max(18, Math.round(p.maxHp * 0.07));
          p.hp = Math.max(1, p.hp - bounceDmg);
          this.pushFloat(p.x, p.y, 108, bounceDmg, 'status', '🌀虫王陀螺弹反远程!');
          this.blockedStrike=this.blockedThisHit=true;
          continue;
        } else if (isCounter) {
          e.spinDeflectActive = false;
          extraBossBreak = 35;
          this.pushFloat(
            e.x,
            e.y,
            e.def.hurtboxHeight + 24,
            0,
            'poise_break',
            '近身破招打停虫王陀螺 -35韧!',
          );
        }
      }
      if (e.def.aiStyle === 'headless_knight_boss' && skill.isGrab && isCounter) {
        extraBossBreak = 45;
        e.chainBeat=undefined;
        e.dashOrigin=e.dashEnd=undefined;
        e.aiState = 'recover';
        e.aiTick=0;
        this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 24, 0, 'poise_break', '抓技扯下铁骑 -45韧!');
      }
      if (e.def.aiStyle === 'binoche_boss' && e.flameShieldActive && isCounter) {
        e.flameShieldActive = false;
        if (this.weaponRules>=15) {
          e.aiState='recover';
          e.aiTick=0;
          e.lockPoint=undefined;
        }
        extraBossBreak = 40;
        this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 22, 0, 'poise_break', '破招炸碎火盾 -40韧!');
      }

      // M4 Anton Boss Mechanics: Agnes Purple-Eye Reflect, Mateka 14-Tick Counter-Orb, Tog Elemental 300%, Egene Wall-Stun!
      let antonBossSkillBonus = 0;
      if (e.def.aiStyle === 'anton_agnes_boss') {
        if (e.agnesEyeOpen) {
          const refDmg = Math.max(25, Math.round(p.maxHp * 0.08));
          p.hp = Math.max(1, p.hp - refDmg);
          this.pushFloat(p.x, p.y, 114, refDmg, 'status', caption("👁 曜瞳紫眼反伤! 请停手等闭眼!"));
          this.blockedStrike=this.blockedThisHit=true;
          continue;
        } else {
          antonBossSkillBonus = 0.45; // Closed-eye 8s burst window!
        }
      }
      if (e.def.aiStyle === 'anton_mateka_boss' && this.weaponRules >= 28 && this.matekaEncounter) {
        // F10: Under v28+, Mateka counter-punch extracts ONE seal orb (金/土/血/风) to carry into an altar & spawn a real elite!
        const res = this.matekaEncounter.onHitAttempt({
          tick: this.castTick,
          source: 'player_direct',
          playerX: p.x,
          playerY: p.y,
        });
        if (res.extractedOrb) {
          e.matekaWhiteFlashTicks = 0;
          extraBossBreak = 35;
          this.pushFloat(
            e.x,
            e.y,
            e.def.hurtboxHeight + 34,
            0,
            'poise_break',
            `★ 14刻白光打出【${res.extractedOrb}】字球！请带入法阵召唤绿名 (${this.matekaEncounter.defeatedChars.length}/4 已破)!`,
          );
        } else if (res.reflected) {
          const refDmg = Math.max(25, Math.round(p.maxHp * 0.07));
          p.hp = Math.max(1, p.hp - refDmg);
          this.pushFloat(p.x, p.y, 114, refDmg, 'status', caption("🛡 诺焰蓝罩反伤! 等拳锋14刻白光破招打字!"));
          this.blockedStrike = this.blockedThisHit = true;
          continue;
        }
      } else if (e.def.aiStyle === 'anton_mateka_boss' && e.matekaShieldActive && (e.matekaBreakTicks ?? 0) <= 0) {
        if ((e.matekaWhiteFlashTicks ?? 0) > 0) {
          const kanjiPool: Array<'金' | '土' | '血' | '风'> = ['金', '土', '血', '风'];
          const collected = e.matekaCollectedKanji ?? [];
          const nextKanji = kanjiPool[collected.length % kanjiPool.length];
          collected.push(nextKanji);
          e.matekaCollectedKanji = collected;
          e.matekaWhiteFlashTicks = 0;
          extraBossBreak = 55;
          if (collected.length >= 4) {
            e.matekaShieldActive = false;
            e.matekaBreakTicks = 900; // 15s kneeling vulnerability!
            this.pushFloat(
              e.x,
              e.y,
              e.def.hurtboxHeight + 34,
              0,
              'poise_break',
              `★ 破招打字【${nextKanji}】金土血风四阵齐鸣! 诺焰 15s 跪地破防!`,
            );
          } else {
            this.pushFloat(
              e.x,
              e.y,
              e.def.hurtboxHeight + 30,
              0,
              'poise_break',
              `★ 14刻白光破招打出【${nextKanji}】球 (${collected.length}/4)!`,
            );
          }
        } else {
          const refDmg = Math.max(25, Math.round(p.maxHp * 0.07));
          p.hp = Math.max(1, p.hp - refDmg);
          this.pushFloat(p.x, p.y, 114, refDmg, 'status', caption("🛡 诺焰蓝罩反伤! 等拳锋14刻白光破招打字!"));
          this.blockedStrike=this.blockedThisHit=true;
          continue;
        }
      }
      if (e.def.aiStyle === 'anton_mateka_boss' && (e.matekaBreakTicks ?? 0) > 0) {
        antonBossSkillBonus = 0.65;
      }
      if (e.def.aiStyle === 'anton_egene_boss' && (e.egeneStunTicks ?? 0) > 0) {
        antonBossSkillBonus = 0.5;
      }
      if (e.def.aiStyle === 'anton_tog_boss' && this.weaponRules < 28 && e.togAbsorbedElement) {
        if (appliedElements.includes(e.togAbsorbedElement)) {
          antonBossSkillBonus = 2.0; // Authentic 300% (3.0×) elemental orb vulnerability!
        } else {
          antonBossSkillBonus = -0.65; // Heavy armor until matching elemental attack
        }
      }

      anyHit=true;
      if (!primitiveCtx && this.weaponRules >= 26 && skill.isGrab) {
        if (!isGrabCannon && !this.grabSnappedTargets.has(e.uid)) {
          const snap = computeGrabSnapPosition(p, this.roomGeometry.walkXMax);
          e.x = snap.x;
          e.y = snap.y;
          this.grabSnappedTargets.add(e.uid);
          if (this.weaponRules >= 36) {
            this.events.push({
              tick: this.tick,
              type: 'grab_confirm',
              skillId: skill.id,
              targetUid: e.uid,
              text: '抓取判定!',
              x: e.x,
              y: e.y,
              z: 40,
            });
          }
          if (isWarpGrab) {
            this.events.push({ tick: this.tick, type: 'hit', targetUid: e.uid, text: '扯技吸附!', x: e.x, y: e.y, z: 40 });
            this.pushFloat(e.x, e.y, 82, 0, 'status', '扯技吸附!');
          }
        } else if (isGrabCannon && !this.grabSnappedTargets.has(e.uid)) {
          this.grabSnappedTargets.add(e.uid);
          this.events.push({ tick: this.tick, type: 'grab_cannon', targetUid: e.uid, text: '抓轰炮 ×1.8削韧!', x: e.x, y: e.y, z: 60 });
        }
      }
      const lotusExposedBonus =
        e.def.aiStyle === 'lotus_apostle_boss' && (e.exposedHeadTicks ?? 0) > 0 ? 0.35 : 0;
      const hitSkillAtkMults = [...skillAtkMults];
      if(wishWeapon?.base){
        const gain=wishDamagePct(wishWeapon,skill.slotKey==='X',isCounter,e.statuses.some(s=>s.remainingTicks>0),
          e.hp/Math.max(1,e.maxHp),p.hp/Math.max(1,p.maxHp),p.mp/Math.max(1,p.maxMp));
        hitSkillAtkMults.push(gain/100);
      }
      if(epic.blood)hitSkillAtkMults.push((epic.blood+(p.hp*2<=p.maxHp?conditionalBonus:0))/100);
      if(epic.mana)hitSkillAtkMults.push((epic.mana+(p.mp*2>=p.maxMp?conditionalBonus:0))/100);
      if(epic.web)hitSkillAtkMults.push((epic.web+(e.statuses.some(s=>s.remainingTicks>0)?conditionalBonus:0))/100);
      if(this.mirrorChallenge)hitSkillAtkMults.push(this.mirrorChallenge.shattered ? .4 : -.53);
      if(this.weaponRules>=31&&this.regionalEnv?.def.kind==='at5t_mech'&&this.regionalEnv.mechHp>0&&
        !this.regionalEnv.mechMounted&&e.def.tier==='elite')hitSkillAtkMults.push(-.35);
      if (this.weaponRules>=15) {
        if (e.def.id==='boss_lotus_apostle' && this.enemies.some(t=>t.hp>0 && t.def.id==='boss_lotus_tentacle'))
          hitSkillAtkMults.push(-.35);
        if (e.def.id==='boss_shadow_kage' && e.aiState==='recover') hitSkillAtkMults.push(.25);
        if (e.def.id==='boss_delezie_phantom' && (e.x-p.x)*this.delezieWindDir>0) hitSkillAtkMults.push(.25);
        if (e.duelStyle==='reversal' && e.aiState==='windup' && !isBack) hitSkillAtkMults.push(-.4);
        if (e.def.aiStyle==='soldoros_f100_boss' && e.soldorosStanceIndex===4 && e.aiState==='recover')
          hitSkillAtkMults.push(.2);
      }
      const extra=this.technique.attackBonus();
      if(extra)hitSkillAtkMults.push(extra/100);
      if (this.weaponRules >= 34) {
        const statusBonusRatios = collectStatusTargetBonusRatiosV34(e.statuses, p.buffs);
        for (const ratio of statusBonusRatios) hitSkillAtkMults.push(ratio);
      } else if(this.weaponRules>=14&&e.statuses.some(b=>b.type==='bleeding'))
        for(const b of p.buffs)if(b.bleedingTargetBonusPct>0)hitSkillAtkMults.push(b.bleedingTargetBonusPct/100);
      if (lotusExposedBonus > 0) hitSkillAtkMults.push(lotusExposedBonus);
      if (antonBossSkillBonus !== 0) hitSkillAtkMults.push(antonBossSkillBonus);

      // Build Savior Apostle Energy (+10 per hit, capped at 100)
      if (isSaviorWeapon(wpn) && this.saviorLiberationTicks <= 0) {
        this.saviorEnergy = Math.min(100, this.saviorEnergy + 10);
        if (this.weaponRules >= 29 && wpn?.uid) {
          this.weaponSwap.setSaviorStateForUid(wpn.uid, this.saviorEnergy, this.saviorLiberationTicks);
        }
      }

      // P1-10 / S02: Hybrid & Magical class panel parity (magical classes boost INT; hybrid classes take max(STR,INT)!)
      const magicalJobs = new Set([
        'elementalist',
        'summoner',
        'witch',
        'nen_master',
        'asura',
        'soul_bender',
        'mechanic',
        'crusader',
        'kunoichi',
      ]);
      const hybridJobs = new Set([
        'brawler',
        'battle_mage',
        'spitfire',
        'exorcist',
        'avenger',
        'dark_knight',
        'elven_knight',
      ]);
      const projectedPack =
        this.profile.jobId !== 'slayer_novice'
          ? resolveVoyagePackForRules(this.coreData.classPacks[this.profile.jobId], this.weaponRules)
          : undefined;
      const effectiveInt =
        this.weaponRules >= 13 &&
        this.profile.jobId !== 'slayer_novice' &&
        magicSchoolForRules(this.profile.jobId, this.weaponRules)
          ? voyageIntellect(
              projectedPack!.baseStats.int,
              this.profile.level,
              catalog?.baseStats.int ?? wpn?.str ?? 0,
              intBase - baseStatForLevel(this.profile.level) - (wpn?.str ?? 0),
            )
          : magicalJobs.has(this.profile.jobId)
            ? Math.round(intBase * 1.15)
            : hybridJobs.has(this.profile.jobId)
              ? intBase
              : Math.round(intBase * 0.7);

      const hybrid = hybridJobs.has(this.profile.jobId);
      const hybridAttack = this.weaponRules >= 17 ? Math.max(basePhysAtk - enchant.phys, baseMagAtk - enchant.mag)
        : Math.max(basePhysAtk, baseMagAtk);
      const preStatus =
        this.weaponRules >= 26
          ? readPreHitStatusSnapshot(e.statuses, (e.brawlerNetVulnUntil ?? 0) > this.tick)
          : null;
      if (preStatus?.hasBrawlerNetVuln) {
        hitSkillAtkMults.push(BRAWLER_NET_VULN_RATIO);
      }
      // B2-12: Executioner Necklace grants independent +22% ONLY on non-counter hits when target pre-hit HP <= 30%
      // (counter hits already receive +22 counterExtraBonusPct via resolveDamageModifiersV26 — never stack both!).
      if (eqV26?.hasExecutionerNecklace && !isCounter && e.hp * 10 <= e.maxHp * 3) {
        hitSkillAtkMults.push(0.22);
      }

      let resolvedStr = totalStr + this.technique.statBonus();
      let resolvedInt = effectiveInt + this.technique.intellect(p);
      let resolvedPhysAtk = hybrid ? hybridAttack + (this.weaponRules >= 17 ? enchant.phys : 0) : basePhysAtk;
      let resolvedMagAtk = hybrid ? hybridAttack + (this.weaponRules >= 17 ? enchant.mag : 0) : baseMagAtk;
      let resolvedIndepAtk = indepAtk;
      let resolvedCritRate =
        12 +
        extraCritPct +
        (meal?.critPctBonus ?? 0) +
        (isBack ? 10 : 0) +
        (this.technique.enabled ? p.buffs.reduce((total, b) => total + b.physCritPct, 0) : 0);
      let resolvedFlatDefPen: number | undefined;
      let resolvedPctDefPen: number | undefined;
      let resolvedBackBonusPct: number | undefined;
      let resolvedCounterExtraPct: number | undefined;
      let resolvedHalgiPct = Math.max(
        this.profile.equipped.accessory?.counterBonusPct ?? 0,
        this.weaponRules >= 15 ? extSlots.ring?.counterBonusPct ?? 0 : 0,
      );
      let resolvedTargetDefense =
        e.def.defenseBase *
        (1 -
          Math.max(
            (e.terraniteBreakUntil ?? 0) > this.tick ? TERRANITE.defenseReduction : 0,
            (e.riftBreakUntil ?? 0) > this.tick ? 0.06 : 0,
          ));

      let effectiveDamageMode = hit.damageMode;
      if (this.weaponRules >= 36 && this.profile.jobId === 'exorcist') {
        const chakra = this.professionActions.state.exorcistChakra;
        if (chakra === 'passion') effectiveDamageMode = 'physical_percent';
        else if (chakra === 'luminous') effectiveDamageMode = 'magical_percent';
      }

      if (this.weaponRules >= 26) {
        const classBaseStats = projectedPack?.baseStats;
        const catalogPhysCrit = wpn && wpn.critPct > 0 ? 0 : (catalog?.baseStats.physCritPct ?? 0);
        const catalogMagCrit = wpn && wpn.critPct > 0 ? 0 : (catalog?.baseStats.magCritPct ?? 0);
        const basePhysCrit = (classBaseStats?.physCritPct ?? 12) + catalogPhysCrit;
        const baseMagCrit = (classBaseStats?.magCritPct ?? 12) + catalogMagCrit;
        const sharedCritExtras =
          extraCritPct +
          (meal?.critPctBonus ?? 0) +
          (isBack ? 10 : 0);
        const buffPhysCrit = this.technique.enabled ? p.buffs.reduce((total, b) => total + b.physCritPct, 0) : 0;
        const buffMagCrit = this.technique.enabled
          ? p.buffs.reduce((total, b) => total + (this.weaponRules >= 36 ? (b.magCritPct ?? b.physCritPct) : b.physCritPct), 0)
          : 0;

        const profV26 = resolveAttackProfile({
          jobId: this.profile.jobId === 'slayer_novice' ? 'weapon_master' : this.profile.jobId,
          damageMode: effectiveDamageMode,
          commonStr: totalStr - enchant.str + this.technique.statBonus(),
          commonInt: effectiveInt - enchant.int + this.technique.intellect(p),
          physOnlyStr: enchant.str,
          magOnlyInt: enchant.int,
          basePhysAtkNoEnchant: basePhysAtk - enchant.phys,
          baseMagAtkNoEnchant: baseMagAtk - enchant.mag,
          physEnchantAtk: enchant.phys,
          magEnchantAtk: enchant.mag,
          indepAtk,
          physCritPct:
            basePhysCrit +
            sharedCritExtras +
            buffPhysCrit +
            (masteryV26?.physCritPct ?? 0) +
            (classPassiveModsV36?.physCritPct ?? 0) +
            (univBonusesV36 ? univBonusesV36.physCritPct + (isBack ? univBonusesV36.physBackCritPct : 0) : 0),
          magCritPct:
            baseMagCrit +
            sharedCritExtras +
            buffMagCrit +
            (masteryV26?.magCritPct ?? 0) +
            (classPassiveModsV36?.magCritPct ?? 0) +
            (univBonusesV36 ? univBonusesV36.magCritPct + (isBack ? univBonusesV36.magBackCritPct : 0) : 0),
        });
        const playerCursed = !!p.statuses && hasActiveStatus(p.statuses, 'curse');
        const cursedProjected = projectStatsWithCurseAndAura({
          baseStr: profV26.str,
          baseInt: profV26.int,
          auraMainStatBonus: eqV26?.tacticalAuraMainStatBonus ?? 0,
          baseDefense: e.def.defenseBase,
          isCursed: playerCursed,
        });
        resolvedStr = cursedProjected.str;
        resolvedInt = cursedProjected.int;
        resolvedPhysAtk = profV26.basePhysAtk;
        resolvedMagAtk = profV26.baseMagAtk;
        resolvedIndepAtk = profV26.indepAtk;
        resolvedCritRate = profV26.critRatePct;

        const modsV26 = resolveDamageModifiersV26({
          skillId: skill.id,
          attackerLevel: this.profile.level,
          weaponTemplateId: wpn?.templateId,
          terraniteBreakActive: (e.terraniteBreakUntil ?? 0) > this.tick,
          riftBreakActive: (e.riftBreakUntil ?? 0) > this.tick,
          accessories: formalAccsV26 ?? [],
        });
        resolvedFlatDefPen = modsV26.flatDefPen;
        resolvedPctDefPen = Math.max(modsV26.pctDefPen ?? 0, classPassiveModsV36?.extraPctDefPen ?? 0) || modsV26.pctDefPen;
        const univBackDmgPct = univBonusesV36
          ? effectiveDamageMode.startsWith('magical')
            ? univBonusesV36.magBackDmgPct
            : univBonusesV36.physBackDmgPct
          : 0;
        resolvedBackBonusPct = (modsV26.backAttackBonusPct ?? 0) + univBackDmgPct || undefined;
        resolvedCounterExtraPct = modsV26.counterExtraBonusPct;
        resolvedHalgiPct = modsV26.halgiCounterBaseAtkBonusPct;
        resolvedTargetDefense = preStatus?.isCursed
          ? Math.floor(e.def.defenseBase * 0.8)
          : e.def.defenseBase;
      }

      const hitIdxV27 = this.weaponRules >= 27 ? skill.timeline.hits.indexOf(hit) : 0;
      const profModsV27 =
        this.weaponRules >= 27
          ? this.professionActions.collectDamageMods(
              this.buildProfessionCallbacksV27(),
              skill,
              hitIdxV27,
              e,
            )
          : null;
      const useProjOverloadSnap =
        this.weaponRules >= 36 &&
        Boolean(primitiveCtx?.isProjectile && primitiveCtx.elementSnapshot !== undefined) &&
        this.profile.jobId === 'spitfire' &&
        SPITFIRE_OVERLOAD_SKILLS.has(skill.id);
      if (useProjOverloadSnap && profModsV27) {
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
      if (profModsV27) {
        if (profModsV27.extraSkillAtkMults.length > 0) {
          hitSkillAtkMults.push(...profModsV27.extraSkillAtkMults);
        }
        resolvedPctDefPen = Math.max(resolvedPctDefPen ?? 0, profModsV27.extraPctDefPen) || resolvedPctDefPen;
        resolvedStr += profModsV27.extraFlatStrInt;
        resolvedInt += profModsV27.extraFlatStrInt;
      }
      const auraModsV36 =
        this.weaponRules >= 36
          ? this.skillPrimitives.collectActiveAuraModsV36(
              p.x,
              p.y,
              e.x,
              e.y,
              skill.id,
            )
          : null;
      const auraModsV34 =
        auraModsV36 ??
        (this.weaponRules >= 34
          ? this.skillPrimitives.collectActiveAuraMods(p.x, p.y, e.x, e.y)
          : null);
      if (auraModsV34) {
        resolvedStr += auraModsV34.flatStrInt;
        resolvedInt += auraModsV34.flatStrInt;
        if (auraModsV34.defPenPct > 0) {
          resolvedPctDefPen = Math.max(resolvedPctDefPen ?? 0, auraModsV34.defPenPct);
        }
      }
      if (auraModsV36 && auraModsV36.skillAtkPct > 0) {
        hitSkillAtkMults.push(auraModsV36.skillAtkPct / 100);
      }
      if (this.weaponRules >= 36 && skill.id === 'bz_blood_boom') {
        const missingRatio = Math.max(0, Math.min(1, 1 - p.hp / Math.max(1, p.maxHp)));
        const bonus = Math.min(0.35, missingRatio * 0.45);
        if (bonus > 0) hitSkillAtkMults.push(bonus);
      }
      if (
        this.weaponRules >= 36 &&
        this.profile.jobId === 'exorcist' &&
        this.professionActions.state.exorcistChakra === 'luminous'
      ) {
        resolvedInt = Math.max(resolvedStr, resolvedInt);
        resolvedMagAtk = Math.max(resolvedPhysAtk, resolvedMagAtk);
      }
      const totalElemShred = (profModsV27?.extraElemResShred ?? 0) + (auraModsV34?.elemResShred ?? 0);
      const effectiveTargetResists =
        totalElemShred > 0
          ? {
              fire: e.def.elemResist.fire - totalElemShred,
              ice: e.def.elemResist.ice - totalElemShred,
              light: e.def.elemResist.light - totalElemShred,
              dark: e.def.elemResist.dark - totalElemShred,
            }
          : e.def.elemResist;
      const baseAppliedElems = this.technique.elements(p, skill, appliedElements);
      const preOverrideElems =
        profModsV27?.forcedElement === 'neutral'
          ? []
          : profModsV27?.forcedElement
            ? [profModsV27.forcedElement]
            : baseAppliedElems;
      const exorcistChakraExclusive =
        this.weaponRules >= 36 &&
        this.profile.jobId === 'exorcist' &&
        (this.professionActions.state.exorcistChakra === 'passion' ||
          this.professionActions.state.exorcistChakra === 'luminous');
      const preV35AppliedElems =
        !exorcistChakraExclusive &&
        primitiveCtx?.elementOverride &&
        !preOverrideElems.includes(primitiveCtx.elementOverride)
          ? [...preOverrideElems, primitiveCtx.elementOverride]
          : preOverrideElems;
      const v35InjectedElem =
        this.weaponRules >= 35
          ? this.v35ClassSystems.getActiveAttackElement(this.profile.jobId, this.weaponRules)
          : null;
      const finalAppliedElems = silverRound && !preV35AppliedElems.includes('light')
        ? [...preV35AppliedElems, 'light' as const] :
        v35InjectedElem && !preV35AppliedElems.includes(v35InjectedElem)
          ? [...preV35AppliedElems, v35InjectedElem]
          : preV35AppliedElems;
      const v35ClassMult =
        this.weaponRules >= 35
          ? this.weaponRules >= 36 &&
            (this.profile.jobId === 'sword_master' ||
              this.profile.jobId === 'elven_knight' ||
              this.profile.jobId === 'dark_knight' ||
              this.profile.jobId === 'vanguard')
            ? 1.0
            : this.v35ClassSystems.getOutgoingDamageMultiplier({
                jobId: this.profile.jobId,
                skill,
                weaponRules: this.weaponRules,
                targetHasBleeding: Boolean(preStatus?.isBleeding),
                targetHasFreeze: Boolean(preStatus?.isFrozen),
                isBackAttack: isBack,
              })
          : 1.0;
      if (Math.abs(v35ClassMult - 1.0) > 1e-6) {
        hitSkillAtkMults.push(v35ClassMult - 1.0);
      }
      if (this.weaponRules >= 36) {
        const cgMult = this.cancelGraph.getOutgoingDamageMultiplier(
          this.profile.jobId,
          skill,
          this.weaponRules,
        );
        if (Math.abs(cgMult - 1.0) > 1e-6) {
          hitSkillAtkMults.push(cgMult - 1.0);
        }
      }
      if (this.weaponRules >= 35 && !primitiveCtx) {
        const alreadyScaledStatic =
          this.weaponRules >= 36 && this.skillPrimitives.isStaticHitsTierApplied(this.castTick);
        if (!alreadyScaledStatic) {
          const primChargeDmgMult = this.skillPrimitives.getActiveChargeDamageMult();
          if (primChargeDmgMult > 1.0001) {
            hitSkillAtkMults.push(primChargeDmgMult - 1.0);
          }
        }
      }
      const v35VagQi =
        this.weaponRules >= 35
          ? this.v35ClassSystems.getVagabondQiBonuses(this.profile.jobId, this.weaponRules)
          : null;
      // F08: Under v28+, Tog uses TogOrbEncounter.computeDamageMultiplier honoring absorbed orb & F04 explicit neutral + temporaryNeutralMark!
      if (e.def.aiStyle === 'anton_tog_boss' && this.weaponRules >= 28 && this.togEncounter) {
        const togMult = this.togEncounter.computeDamageMultiplier(
          finalAppliedElems,
          profModsV27?.forcedElement === 'neutral',
        );
        hitSkillAtkMults.push(togMult - 1);
      }
      // F07: Shadow Labyrinth broken seal pillar shreds Kage defense; Grandine active shield generator reduces incoming dmg
      if (this.weaponRules >= 28 && this.kageSealBrokenInRun && e.def.id === 'boss_shadow_kage') {
        resolvedTargetDefense = Math.floor(resolvedTargetDefense * 0.78);
      }
      if (this.weaponRules >= 28 && this.regionalEnv?.def.kind === 'shield_generator' && this.regionalEnv.roomShieldActive) {
        hitSkillAtkMults.push(-0.25);
      }

      const breakdown = calculateDamage(
        {
          damageMode: effectiveDamageMode,
          attackerLevel: this.profile.level,
          str: resolvedStr,
          int: resolvedInt,
          basePhysAtk: resolvedPhysAtk,
          baseMagAtk: resolvedMagAtk,
          indepAtk: resolvedIndepAtk,
          weaponMasteryPct: this.profile.jobId === 'slayer_novice' ? 5 : 22,
          skillPercent: hit.percentValue * drawTargetRate(hit,e.state==='downed',!!e.def.anchored || e.def.tier==='boss') * (primitiveCtx?.damageScaleOverride ?? 1.0) +
                (this.weaponRules >= 36 && this.profile.jobId === 'red_ferry' && !primitiveCtx?.isShadowReplay
                  ? this.v35ClassSystems.sheathePercent(skill.id, primitiveCtx?.castTick ?? this.castTick) : 0),
          skillFixedValue: hit.fixedValue * (primitiveCtx?.damageScaleOverride ?? 1.0),
          skillAttackMultipliers: hitSkillAtkMults,
          attackerElemStats: elemStats,
          appliedElements: finalAppliedElems,
          targetElemResists: effectiveTargetResists,
          targetRace: e.def.race,
          applyRaceElemModifier: true,
          targetDefense: resolvedTargetDefense,
          flatDefPen: resolvedFlatDefPen,
          pctDefPen: resolvedPctDefPen,
          primaryYellowsPct: primaryYellows,
          extraYellowsPct: [],
          critRatePct:
            this.weaponRules >= 36 && this.v36VoyageGuaranteedCritUntilTick >= this.tick
              ? 100
              : resolvedCritRate,
          primaryCritDmgsPct: [this.technique.critDamage(p)],
          extraCritDmgsPct: [
            ...(wishWeapon?.trait==='critical'?[wishWeapon.power]:[]),
            ...(epic.critDamage?[epic.critDamage]:[]),
            ...(hasAccessory('m4_avarice_bracelet_85') ? [30] : hasAccessory('m4_avarice_base_bracelet_85') ? [15] : []),
            ...(masteryV26 && masteryV26.critDmgPct > 0 ? [masteryV26.critDmgPct] : []),
            ...(v35VagQi && v35VagQi.critDamagePct > 0 ? [v35VagQi.critDamagePct] : []),
            ...(classPassiveModsV36 && classPassiveModsV36.critDmgPct > 0 ? [classPassiveModsV36.critDmgPct] : []),
            ...(this.weaponRules >= 36
              ? p.buffs
                  .filter((b) => b.remainingTicks > 0 && (b.critDmgPct ?? 0) > 0)
                  .map((b) => b.critDmgPct!)
              : []),
          ],
          lightCritExtraDmgPct: eqV26?.greatElenoireLightCritPct || undefined,
          isBasicTraining: this.weaponRules >= 26 ? skill.isBasicTraining : undefined,
          basicTrainingMultiplier:
            eqV26?.cataclysmBasicTrainingActive ? 2.5 : undefined,
          isCounter,
          counterExtraBonusPct: resolvedCounterExtraPct,
          halgiCounterBaseAtkBonusPct: resolvedHalgiPct,
          isBackAttack: isBack,
          backAttackBonusPct: resolvedBackBonusPct,
          isGroggy,
          finalDamageAdditivePct: 0,
          whiteDamageEntries: silverRound ? withSilverRound(whiteEntries, e.def.race) : whiteEntries,
          isTargetSleeping: preStatus?.isSleeping,
          isTargetPetrified: preStatus?.isPetrified,
          isTargetCursed: preStatus?.isCursed,
          weaponRules: this.weaponRules,
        },
        this.rng.combat,
      );

      // B1-01: Wake sleeping target strictly once on confirmed direct hit (before new status infliction)
      if (preStatus?.isSleeping) {
        consumeSleepOnDirectHit(e.statuses);
      }

      // B1-04: Berserker bz_basic_frenzy heals floor(maxHp * 0.015) ONCE per hitIndex if target was already bleeding
      if (
        this.weaponRules >= 26 &&
        !frenzyHealedThisHit &&
        skill.id === 'bz_basic_frenzy' &&
        preStatus?.isBleeding &&
        p.hp > 0
      ) {
        frenzyHealedThisHit = true;
        const heal = computeBerserkerFrenzyHeal(p.maxHp);
        if (heal > 0) {
          if (this.weaponRules >= 36) {
            this.applyV36RoomCappedHeal(heal, '双刀汲血');
          } else {
            p.hp = Math.min(p.maxHp, p.hp + heal);
            this.pushFloat(p.x, p.y, 96, heal, 'heal', '双刀汲血');
          }
        }
      }

      if (hit.sweep && !primitiveCtx) this.skillPrimitives.recordSweepContact(skill.id,this.castTick,e.uid);
      const hpBeforeDirect = e.hp;
      e.hp = Math.max(0, e.hp - breakdown.totalDamage);
      const actualDirectHpLost = Math.max(0, hpBeforeDirect - e.hp);
      if(actualDirectHpLost>0)this.mirrorChallenge?.hit(skill.id,isCounter);
      this.totalDamageDealt += breakdown.totalDamage;
      if (this.weaponRules >= 2 && wpn?.templateId === 'm2_wpn_meteor_katana_50') {
        this.meteors.roll(
          this.meteorChance,
          this.rng.combat,
          this.tick,
          this.events,
          e,
          breakdown.mainDamage,
          this.profile.level,
          indepAtk,
          totalStr,
        );
      }
      if (
        this.weaponRules >= 2 &&
        wpn?.templateId === TERRANITE.id &&
        this.rng.combat.chance(TERRANITE.chance)
      )
        this.triggerTerranite(e);
      if (this.weaponRules >= 36 && this.v36VoyageGuaranteedCritUntilTick >= this.tick) {
        this.v36VoyageGuaranteedCritUntilTick = -1;
      }
      const charged = this.voyageCharge.hit(
        this.profile.jobId,
        skill.slotKey,
        this.tick,
        this.weaponRules >= 16 ? this.castTick : undefined,
        this.weaponRules >= 16 ? p : undefined,
        this.weaponRules,
        this.weaponRules >= 36
          ? { isBackAttack: isBack, hasActiveSummons: this.hasActiveV36Summons() }
          : undefined,
      );
      if (this.weaponRules >= 36 && charged) {
        this.applyV36VoyageChargeBonusEffects(charged, e);
      }
      const phrase=this.weaponRules>=11 ? this.phrase.contact(this.profile.jobId,skill,this.tick,this.castTick,p,this.weaponRules):undefined;
      if(phrase) {
        const bonus=phrase.reward==='echo'?Math.floor(breakdown.mainDamage*.35):0;
        if (bonus) {e.hp=Math.max(0,e.hp-bonus);this.totalDamageDealt+=bonus;p.comboCount++;}
        this.pushFloat(p.x,p.y,p.z+102,bonus,bonus?'white':'status',phrase.name);
      }
      if(charged?.ratio===0)this.pushFloat(p.x,p.y,p.z+92,0,'status',charged.label);
      if(charged?.ratio) {
        const bonus=Math.max(1,Math.floor(breakdown.mainDamage*charged.ratio));
        e.hp=Math.max(0,e.hp-bonus);
        this.totalDamageDealt+=bonus;
        p.comboCount++;
        this.pushFloat(e.x,e.y,e.z+78,bonus,'white',charged.label);
      }
      const signature =
        this.weaponRules >= 3
          ? this.bladeContact.hit(
              wpn?.templateId,
              skill.slotKey,
              e.uid,
              this.tick,
              this.rng.combat,
              this.iceChance,
              skill.timeline.hits.length>1 && hit===skill.timeline.hits.at(-1),
              this.weaponRules>=12 && wpn?.templateId==='relic_red_reef' && e.statuses.some(status=>status.type==='bleeding'),
            )
          : undefined;
      if (signature) {
        if(signature.effect==='relic_echo')this.lastRelicTick=this.tick;
        if (signature.effect === 'violet_rift') {
          e.riftBreakUntil = this.tick + 180;
          const heal = Math.min(
            p.maxHp - p.hp,
            Math.floor(p.maxHp * 0.01),
            Math.floor(breakdown.mainDamage * 0.02),
          );
          if (heal > 0) {
            p.hp += heal;
            this.pushFloat(p.x, p.y, p.z + 84, heal, 'heal', '暗蚀汲取');
          }
        }
        const damage = Math.floor(breakdown.mainDamage * signature.ratio);
        if (damage > 0) {
          e.hp = Math.max(0, e.hp - damage);
          this.totalDamageDealt += damage;
          p.comboCount++;
          this.pushFloat(e.x, e.y, e.z + 70, damage, 'white', signature.label);
        }
        this.events.push({
          tick: this.tick,
          type: signature.effect,
          relicId:signature.effect==='relic_echo'?wpn?.templateId:undefined,
          x: e.x,
          y: e.y,
          z: e.z + 42,
          value: damage,
        });
      }
      p.comboCount += 1 + breakdown.whiteHits.length;
      p.comboTimerTicks = 180;
      this.maxCombo = Math.max(this.maxCombo, p.comboCount);
      if (isCounter) this.counterCount += 1;
      if (isBack) this.backAttackCount += 1;

      const mainId = this.pushFloat(
        e.x + (this.rng.vfx.nextFloat() - 0.5) * 28,
        e.y,
        e.z + e.def.hurtboxHeight * 0.75,
        breakdown.mainDamage,
        breakdown.isCrit ? 'crit' : 'yellow',
        undefined,
        isCounter,
        isBack,
        { source: 'main', targetUid: e.uid, partIndex: 0 },
      );
      const mainEntry = this.floatingNumbers[this.floatingNumbers.length - 1];
      if (mainEntry && mainEntry.id === mainId) mainEntry.groupId = mainId;
      breakdown.whiteHits.forEach((w, wIdx) => {
        this.pushFloat(
          e.x + 18,
          e.y,
          e.z + e.def.hurtboxHeight * 0.5,
          w.damage,
          'white',
          w.label,
          undefined,
          undefined,
          { source: 'bonus', groupId: mainId, targetUid: e.uid, partIndex: wIdx + 1 },
        );
      });

      // P1-17 / G3-CP / WS-4 §5.4: Trigger CP Talisman extra phantom slash hit (ZERO double-fire when v27 or V36 pipeline absorbsLegacyExtraHit!)
      const resolvedTransformsV27 = this.weaponRules >= 27 ? this.resolveBuildTransformsV27(skill) : null;
      const absorbedExtraHit = Boolean(
        resolvedTransformsV27?.absorbsLegacyExtraHit ||
          (this.weaponRules >= 36 && (this.skillPrimitives.revision6Casts
            ? skill.absorbsTalismanEcho : this.v36ActiveCastAbsorbsLegacyExtraHit)),
      );
      if (
        !absorbedExtraHit &&
        activeTalisman?.extraHitRatio &&
        activeTalisman.extraHitRatio > 0 &&
        e.hp > 0
      ) {
        const echoDmg = Math.max(1, Math.floor(breakdown.mainDamage * activeTalisman.extraHitRatio));
        e.hp = Math.max(0, e.hp - echoDmg);
        this.totalDamageDealt += echoDmg;
        p.comboCount += 1;
        this.maxCombo = Math.max(this.maxCombo, p.comboCount);
        this.pushFloat(
          e.x - 16,
          e.y,
          e.z + e.def.hurtboxHeight * 0.85,
          echoDmg,
          'crit',
          activeTalisman.extraHitLabel ?? '残影追击',
        );
      }

      // B3-01: Notify shared v27 profession controller AFTER frenzy heal & direct HP update!
      // WS-0 #14: Shadow replay hits never recursively trigger profession passives or re-record into Six Paths!
      const isShadowReplayHitV36 = Boolean(this.weaponRules >= 36 && primitiveCtx?.isShadowReplay);
      if (this.weaponRules >= 27 && !isShadowReplayHitV36 && breakdown.mainDamage > 0) {
        this.professionActions.onHitConfirmed(
          this.buildProfessionCallbacksV27(),
          skill,
          hitIdxV27,
          e,
          breakdown.mainDamage,
        );
      }
      if (this.weaponRules >= 36 && !isShadowReplayHitV36 && breakdown.mainDamage > 0) {
        if(this.profile.jobId==='berserker')this.skillPrimitives.feedBloodSword(
          this.player.buffs,skill.id,this.tick,!!preStatus?.isBleeding);
        this.cancelGraph.onSkillHit({
          jobId: this.profile.jobId,
          skill,
          castTick: primitiveCtx?.castTick ?? this.castTick,
          weaponRules: this.weaponRules,
          physicalKey: this.v36ActiveCastInputSource?.physicalKey,
        });
        this.transformBar.extendOnHit(p.buffs, this.tick, this.weaponRules);
        const procStrikes = this.classPassives.onHitConfirmed({
          jobId: this.profile.jobId,
          awakeningTier: this.profile.awakeningTier ?? 0,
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
          e.hp = Math.max(0, e.hp - ps.damage);
          this.totalDamageDealt += ps.damage;
          p.comboCount += 1;
          this.maxCombo = Math.max(this.maxCombo, p.comboCount);
          this.pushFloat(e.x, e.y, e.z + 64, ps.damage, 'white', ps.passiveName);
          this.events.push({
            tick: this.tick,
            type: 'passive_proc',
            skillId: ps.passiveId,
            targetUid: e.uid,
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
              this.buildProfessionCallbacksV27().applyStatusToEnemy?.(
                e,
                stInf.type,
                stInf.durationTicks ?? 180,
                stInf.basePower,
                ps.passiveName,
              );
            }
          }
        }
      }
      if (
        this.weaponRules >= 35 &&
        !isShadowReplayHitV36 &&
        skill.id !== 'rogue_hit_end' &&
        (!primitiveCtx?.label || (this.weaponRules >= 36 && (skill.id === 'rog_hurricane_rush' || skill.id === 'rog_shining_cut' ||
          (!this.legacyV36Playback && (this.profile.jobId === 'red_ferry' || this.profile.jobId === 'sable_mask'))))) &&
        breakdown.mainDamage > 0
      ) {
        this.v35ClassSystems.onSkillHit({
          jobId: this.profile.jobId,
          sinAuraActive: this.profile.jobId === 'sable_mask' && this.player.buffs.some(b => b.id === SIN_AURA_ID && b.remainingTicks > 0),
          skill,
          tick: this.tick,
          castTick: primitiveCtx?.castTick ?? this.castTick,
          weaponRules: this.weaponRules,
          targetHasBleeding: Boolean(preStatus?.isBleeding),
          targetHasFreeze: Boolean(preStatus?.isFrozen),
          isBackAttack: isBack,
          physicalKey: this.weaponRules >= 36 ? this.v36ActiveCastInputSource?.physicalKey : undefined,
        });
        if (this.weaponRules >= 36 && this.v35ClassSystems.consumeMuseScoreCompletedV36(this.weaponRules)) {
          this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.14), '简谱合奏回血');
          this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.18), 240, true, '简谱霸体护盾');
          this.activateV36VoyageCompanionAura(300, 20, 16, 0.25);
        }
        const dsPullPx = this.v35ClassSystems.getDemonSlayerPullBonusPx(
          this.profile.jobId,
          Boolean(preStatus?.isBleeding),
          this.weaponRules,
        );
        if (dsPullPx > 0 && !e.def.anchored && !isTargetFrozenOrPetrified(e.statuses) && e.hp > 0) {
          const dx = p.x - e.x;
          const dist = Math.abs(dx);
          const minSweetSpot = 110;
          if (dist > minSweetSpot) {
            const stepPull = Math.sign(dx) * Math.min(dist - minSweetSpot, dsPullPx);
            e.x = clamp(e.x + stepPull, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
          }
        }
      }

      // P1-10 / G3-E Invariant: Main hit AND every White Bonus hit independently triggers Electrocution charges!
      const totalElecTriggers = 1 + breakdown.whiteHits.length;
      for (let et = 0; et < totalElecTriggers; et++) {
        const elecDmg = triggerElectrocutionOnHit(e.statuses);
        if (elecDmg > 0) {
          e.hp = Math.max(0, e.hp - elecDmg);
          this.totalDamageDealt += elecDmg;
          this.pushFloat(
            e.x,
            e.y,
            e.z + 55 + et * 12,
            elecDmg,
            'status',
            '感电',
            undefined,
            undefined,
            { source: 'status', targetUid: e.uid, statusType: 'electrocution' },
          );
        }
      }

      // P1-10 / B11 / V34 (A-4, A-5 & WS-D D0-D2): Unified weapon+skill status collection, DR/buildup & 3-path shatter
      let v34ShatterHitstunTicks = 0;
      let v34GrabBrokeFreeze = false;
      const hitWeaponPoise = isHandBeat(hit.vfxType)
        ? this.handlingWeapon(hit.vfxType)?.poiseFactor ?? this.getWeaponPoiseFactor()
        : this.getWeaponPoiseFactor();
      if (this.weaponRules >= 34) {
        const preHitFrozen = Boolean(preStatus?.isFrozen);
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
          weaponId: catalog?.id ?? this.combatWeapon?.templateId ?? null,
          weaponModifiers: catalog?.modifiers ?? null,
          glacierFractureTriggered: signature?.effect === 'glacier_fracture',
          castTick: primitiveCtx?.castTick ?? this.castTick,
          targetUid: e.uid,
          castStatusOnceTargets: this.castStatusOnceTargets,
        });
        if (collected.triggeredBrawlerNetVuln) {
          e.brawlerNetVulnUntil = this.tick + BRAWLER_NET_DURATION_TICKS;
        }
        if (this.weaponRules >= 35) {
          const v35BonusStatus = this.v35ClassSystems.getBonusStatusInflict(this.profile.jobId, this.weaponRules);
          if (v35BonusStatus) {
            const onceKey = `${primitiveCtx?.castTick ?? this.castTick}:v35sm:${v35BonusStatus.type}:${e.uid}`;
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
          p.buffs.some((b) => b.id === 'buff_brawler' && b.remainingTicks > 0)
        ) {
          collected.requests.push({ type: 'poison', chance: 0.38, basePower: 175 });
        }
        if (
          this.weaponRules >= 36 &&
          this.profile.jobId === 'spitfire' &&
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
        for (const inflict of collected.requests) {
          const wouldBreakWithHardCc =
            e.def.anchored &&
            e.toughness.phase === 'active' &&
            willToughnessBreakWithChip(e.toughness, {
              basePoiseDamage: hit.basePoiseDamage,
              weaponPoiseFactor: hitWeaponPoise,
              isGrabCannon,
              isCounter,
              weaknessStatusBonus: extraBossBreak + BOSS_UNCONTROLLABLE_SHRED,
            });
          const stRes = applyEnemyStatusV34(
            e.statuses,
            {
              type: inflict.type,
              baseChance: inflict.chance,
              statusLevel: this.profile.level,
              targetLevel: this.dungeon.recommendedLevel[1],
              targetStatusResist: resolveEnemyStatusResistV34(
                e.def,
                inflict.type,
                resolveBrawlerStatusModifierV36(this.technique.statusModifier(e), p, e, this.weaponRules),
                e.statuses,
                this.weaponRules,
              ),
              targetRace: e.def.race,
              targetAnchored: e.def.anchored,
              targetToughnessPhase: e.toughness.phase,
              targetInvuln: e.invulnTicks > 0,
              basePower: inflict.basePower,
              durationTicks: inflict.durationTicks,
              indepAtk,
              mainStat: resolvedStr,
              sourceLabel: skill.name,
              currentTick: this.tick,
              targetFacing: e.facing,
              targetActionState: e.state,
              ccDiminish: e.ccDiminish,
              bossBuildup: e.statusBuildup,
              wouldBreakToughness: wouldBreakWithHardCc,
              maxPoisonInstances: MAX_POISON_INSTANCES_V34,
            },
            this.rng.combat,
          );
          appliedOutcomes.push({
            type: inflict.type,
            applied: stRes.applied,
            convertedToToughnessChip: stRes.convertedToToughnessChip,
            tickDamage: stRes.appliedTickDamage,
            durationTicks: stRes.appliedDurationTicks,
          });
          if (stRes.toughnessChipFromControl > 0) {
            extraBossBreak += stRes.toughnessChipFromControl;
          }
          if (
            inflict.type === 'freeze' &&
            stRes.applied &&
            !stRes.convertedToToughnessChip &&
            e.statuses.some((s) => s.type === 'freeze')
          ) {
            this.pushFloat(e.x, e.y, e.z + 84, 0, 'status', '冰冻');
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
          targetUid: e.uid,
          x: e.x,
          y: e.y,
          z: e.z + 60,
          sourceLabel: skill.name,
          skillId: skill.id,
          lastShatterTick: e.lastShatterTick,
          grabBreaksFreeze,
          countsAsPrimaryHit: true,
          isTargetAnchored: e.def.anchored,
          isTargetGroggy: isGroggy,
        });
        v34GrabBrokeFreeze = Boolean(shatter.grabBrokeFreeze);
        if (shatter.triggered) {
          e.lastShatterTick = this.tick;
          v34ShatterHitstunTicks = shatter.extraHitstunTicks;
          if (shatter.shatterDamage > 0) {
            e.hp = Math.max(0, e.hp - shatter.shatterDamage);
            this.totalDamageDealt += shatter.shatterDamage;
            this.pushFloat(
              e.x,
              e.y,
              e.z + 82,
              shatter.shatterDamage,
              'status',
              shatter.displayName || '破冰融化',
            );
            if (e.hp <= 0) deferredKillsV26.add(e.uid);
            if (shatter.splashRadiusPx > 0) {
              this.applyShatterSplashV26(e, shatter.shatterDamage, deferredKillsV26, shatter.splashRadiusPx);
            }
          }
          if (shatter.toughnessBonus > 0) {
            extraBossBreak += shatter.toughnessBonus;
          }
          if (shatter.event) {
            this.events.push(shatter.event);
          }
        }
        // D2: Non-anchored super-armored enemies are interrupted when any hard-CC takes hold.
        if (!e.def.anchored && e.statuses.some(hardControlActive)) {
          e.aiState = 'idle';
          e.aiSlowedWindup = false;
        }
        // D0 #4: Death clears freeze/status locks immediately; kill dispatch remains deferred.
        if (e.hp <= 0) {
          e.statuses = [];
          deferredKillsV26.add(e.uid);
        }
      } else {
        const statuses: Array<NonNullable<SkillHitEvent['statusInflict']> & { durationTicks?: number }> =
          hit.statusInflict ? [hit.statusInflict] : [];
        if (catalog?.modifiers.stunProcChance)
          statuses.push({ type: 'stun', chance: catalog.modifiers.stunProcChance, basePower: 0 });
        if (signature?.effect === 'glacier_fracture')
          statuses.push({ type: 'freeze', chance: 1, basePower: 0, durationTicks: 150 });
        if (this.weaponRules >= 26) {
          const additions = V26_SKILL_STATUS_ADDITIONS[skill.id];
          const hitIdx = skill.timeline.hits.indexOf(hit);
          if (additions) {
            for (const add of additions) {
              if (add.firstHitOnly && hitIdx > 0) continue;
              if (add.oncePerCastTarget) {
                const key = `${this.castTick}:${skill.id}:${add.type}:${e.uid}`;
                if (this.castStatusOnceTargets.has(key)) continue;
                this.castStatusOnceTargets.add(key);
              }
              if (add.brawlerNetVuln) {
                e.brawlerNetVulnUntil = this.tick + BRAWLER_NET_DURATION_TICKS;
              }
              statuses.push({
                type: add.type,
                chance: add.chance,
                basePower: add.basePower,
                durationTicks: add.durationTicks,
              });
            }
          }
        }
        for (const inflict of statuses) {
          const stRes =
            this.weaponRules >= 26
              ? applyEnemyStatusV26(
                  e.statuses,
                  {
                    type: inflict.type,
                    baseChance: inflict.chance,
                    statusLevel: this.profile.level,
                    targetLevel: this.dungeon.recommendedLevel[1],
                    targetStatusResist: (e.def.tier === 'boss' ? 15 : 0) + this.technique.statusModifier(e),
                    targetRace: e.def.race,
                    targetAnchored: e.def.anchored,
                    targetIsGroggy: isGroggy,
                    basePower: inflict.basePower,
                    durationTicks: inflict.durationTicks,
                    indepAtk,
                    mainStat: resolvedStr,
                    sourceLabel: skill.name,
                    currentTick: this.tick,
                  },
                  this.rng.combat,
                )
              : applyStatusEffect(
                  e.statuses,
                  {
                    type: inflict.type,
                    baseChance: inflict.chance,
                    statusLevel: this.profile.level,
                    targetLevel: this.dungeon.recommendedLevel[1],
                    targetStatusResist: (e.def.tier==='boss'?15:0)+this.technique.statusModifier(e),
                    targetRace: e.def.race,
                    targetAnchored: e.def.anchored,
                    targetIsGroggy: isGroggy,
                    basePower: inflict.basePower,
                    durationTicks: inflict.durationTicks,
                    indepAtk,
                    mainStat: totalStr,
                  },
                  this.rng.combat,
                );
          if (stRes.shatterDamage > 0) {
            e.hp = Math.max(0, e.hp - stRes.shatterDamage);
            this.totalDamageDealt += stRes.shatterDamage;
            this.pushFloat(
              e.x,
              e.y,
              e.z + 82,
              stRes.shatterDamage,
              'status',
              stRes.displayName || '破冰融化',
            );
            if (this.weaponRules >= 26) {
              this.applyShatterSplashV26(e, stRes.shatterDamage, deferredKillsV26);
            }
          }
          if (stRes.toughnessChipFromControl > 0) {
            extraBossBreak += stRes.toughnessChipFromControl;
          }
          if (inflict.type === 'freeze' && stRes.applied && e.statuses.some((s) => s.type === 'freeze')) {
            this.pushFloat(e.x, e.y, e.z + 84, 0, 'status', '冰冻');
          }
        }
      }

      // B2-14: v26 Nature's Guardian single-piece procs (10%, 120-tick per-slot ICD, 8% mainDamage) & full 5/5 5-hit room storm (15%, 300-tick ICD, 6% pre-def main per wave)
      if (eqV26 && !guardianEvaluatedThisHit) {
        guardianEvaluatedThisHit = true;
        if (settled) this.guardianSweptEvaluated.add(settled);

        // Single-piece procs in deterministic formal slot order: top -> bottom -> shoulder -> belt -> shoes
        for (const slot of eqV26.naturalGuardianSingleSlots) {
          if ((this.naturalGuardianSlotIcdUntil[slot] ?? 0) > this.tick) continue;
          if (this.rng.combat.chance(NATURAL_GUARDIAN_SINGLE_CHANCE)) {
            this.naturalGuardianSlotIcdUntil[slot] = this.tick + NATURAL_GUARDIAN_SINGLE_ICD_TICKS;
            this.naturalGuardianSingleProcs += 1;
            const meta = NATURAL_GUARDIAN_SLOT_ELEMENT[slot];
            this.pushVisualDisasterV26(meta.element, e.x, e.y, meta.label);
            const procDmg = Math.floor(breakdown.mainDamage * NATURAL_GUARDIAN_SINGLE_DMG_RATIO + 1e-9);
            if (procDmg > 0 && e.hp > 0) {
              e.hp = Math.max(0, e.hp - procDmg);
              this.totalDamageDealt += procDmg;
              this.naturalGuardianSingleDamageTotal += procDmg;
              p.comboCount += 1;
              this.maxCombo = Math.max(this.maxCombo, p.comboCount);
              this.pushFloat(e.x, e.y, e.z + 86, procDmg, 'white', meta.label, undefined, undefined, {
                source: 'other',
                targetUid: e.uid,
              });
              this.events.push({
                tick: this.tick,
                type: 'equipment_proc',
                targetUid: e.uid,
                value: procDmg,
                x: e.x,
                y: e.y,
                z: e.z + 60,
                text: meta.label,
              });
              if (e.hp <= 0) deferredKillsV26.add(e.uid);
            }
          }
        }

        // Full 5/5 room-wide 5-wave storm (0/4/8/12/16 ticks, 6% pre-defense mainDamage per wave)
        if (eqV26.naturalGuardianFullStormActive && this.naturalGuardianFullIcdUntil <= this.tick) {
          if (this.rng.combat.chance(NATURAL_GUARDIAN_STORM_CHANCE)) {
            this.naturalGuardianFullIcdUntil = this.tick + NATURAL_GUARDIAN_STORM_ICD_TICKS;
            this.naturalGuardianStormProcs += 1;
            const preDefMain =
              breakdown.baseDamage *
              breakdown.mSkill *
              breakdown.mElem *
              breakdown.mYellow *
              breakdown.mCrit *
              breakdown.mCounter *
              breakdown.mBack *
              breakdown.mGroggy *
              breakdown.mFinalAtk;
            for (const w of NATURAL_GUARDIAN_STORM_WAVES) {
              if (this.pendingStormWaves.length < 30) {
                this.pendingStormWaves.push({
                  executeTick: this.tick + w.delayTicks,
                  element: w.element,
                  effectiveElement: w.element === 'wind' ? breakdown.selectedElement : w.element,
                  label: w.label,
                  preDefMain,
                });
              }
            }
          }
        }
      }

      // P1-09: Legacy v25 Natural Guardian visual-only disaster roll (strictly <= 25; v26 uses B2-14 real proc queue!)
      const hasNaturalGuardian =
        this.weaponRules <= 25 &&
        (arm?.templateId === 'm3_epic_natural_guardian_85' ||
          Object.values(extSlots).some((g) => g?.templateId === 'm3_epic_natural_guardian_85'));
      if (hasNaturalGuardian && this.elementalDisasters.length < 18 && this.rng.combat.chance(0.45)) {
        const disasters: Array<{ element: ElementType | 'wind'; label: string }> = [
          { element: 'fire', label: caption("四象·炽炎陨石雨") },
          { element: 'ice', label: caption("四象·极寒冰柱暴") },
          { element: 'light', label: caption("四象·九霄落雷阵") },
          { element: 'dark', label: caption("四象·深渊黑洞漩") },
          { element: 'wind', label: caption("四象·苍穹飓风刃") },
        ];
        const chosen = disasters[this.rng.combat.nextInt(0, disasters.length - 1)];
        this.elementalDisasters.push({
          id: this.nextDisasterId++,
          element: chosen.element,
          x: e.x,
          y: e.y,
          remainingTicks: 42,
          maxTicks: 42,
          label: chosen.label,
        });
      }

      // Toughness Break
      const tOut = applyToughnessDamage(e.toughness, {
        basePoiseDamage: hit.basePoiseDamage * (primitiveCtx?.poiseMult ?? 1.0),
        weaponPoiseFactor: isHandBeat(hit.vfxType) ? this.handlingWeapon(hit.vfxType)?.poiseFactor ?? this.getWeaponPoiseFactor() : this.getWeaponPoiseFactor(),
        isGrabCannon: primitiveCtx ? false : isGrabCannon,
        isCounter,
        weaknessStatusBonus: extraBossBreak,
      });
      if (tOut.triggeredBreak) {
        if (this.weaponRules >= 26) {
          this.cancelBerserkPush(e.uid);
          this.cancelEnemyAffixHazardsV26(e.uid);
        }
        e.state = 'groggy';
        e.aiState = 'idle';
        this.groggyBreaks += 1;
        this.screenShakeTicks = 10;
        this.screenShakeIntensity = 7;
        this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 18, 0, 'poise_break', '破韧! 3.5s ×1.25');
        this.events.push({ tick: this.tick, type: 'groggy_break', targetUid:e.uid, x: e.x, y: e.y, z: e.z + 60 });
      } else if (this.weaponRules >= 26 && tOut.triggeredBerserkPush) {
        this.enqueueBerserkPush(e);
      }

      // Hitstop & Hitstun/Launch
      const isDetachedPrim = Boolean(primitiveCtx?.isProjectile || primitiveCtx?.isFieldPulse);
      const stop = computeHitstopTicks(
        this.getWeaponHitstopBase(),
        hit.hitstopMult,
        breakdown.isCrit,
        isDetachedPrim || isSidearmShot(hit.vfxType) || hit.vfxType==='focus_wand',
      );
      if (!isDetachedPrim) {
        p.hitstopTicks = Math.max(p.hitstopTicks, stop.attackerTicks);
      }
      e.hitstopTicks = Math.max(e.hitstopTicks, stop.defenderTicks);
      const awakeningShake=skillContactShake(skill,hit,this.weaponRules);
      if(awakeningShake){
        this.screenShakeTicks=Math.max(this.screenShakeTicks,awakeningShake[0]);
        this.screenShakeIntensity=Math.max(this.screenShakeIntensity,awakeningShake[1]);
      }

      const liftWhileBroken = finisher && e.state === 'groggy';
      if (!e.def.anchored && !(finishingKick && kickResistant(e)) && (e.state !== 'groggy' || liftWhileBroken)) {
        const superArmored = this.isSuperArmoredEnemy(e);
        if (!superArmored) {
          e.lastHitstunByPlayerTick = this.tick;
          if (this.weaponRules >= 34) {
            const prot = resolveEnemyProtectionConfig({
              monsterId: e.def.id,
              anchored: e.def.anchored,
              isArenaMatch: this.isArenaMatch,
            });
            const preHitState = e.state;
            const wasDowned = preHitState === 'downed' && e.z === 0;
            const wasAirborne = e.z > 0 || preHitState === 'airborne';
            const targetFrozenOrPetrified = isTargetFrozenOrPetrified(e.statuses);
            const isThirdEagleStomp =
              isAirZSkill(skill) &&
              getAirZArchetype(this.profile.jobId) === 'eagle_stomp' &&
              (p.airZStompCount ?? 0) >= 2;
            const canLaunch = hit.launch.z > 0 && (e.floatingImmunityTicks ?? 0) <= 0;

            if (targetFrozenOrPetrified && e.z === 0 && !v34GrabBrokeFreeze) {
              // D0 #4/#5: Grounded non-shattering hit on frozen/petrified target blocks displacement/state overwrite.
              e.vx = 0;
            } else if (targetFrozenOrPetrified && e.z > 0 && !v34GrabBrokeFreeze) {
              // D0 #5: Airborne frozen/petrified target keeps falling vertically without horizontal push.
              e.vx = 0;
            } else if (isThirdEagleStomp) {
              e.state = 'downed';
              e.z = 0;
              e.vz = 0;
              e.vx = 0;
              e.downedTicks = 0;
            } else if (wasDowned) {
              // V34 (WS-B B1): Downed OTG protection (12% maxHP or 4 OTG hits -> 18t invincible wakeup BEFORE next bounce!)
              e.otgHitCount = (e.otgHitCount ?? 0) + 1;
              e.otgDamageTaken = (e.otgDamageTaken ?? 0) + actualDirectHpLost;
              e.downedBounceTick = this.tick;
              const trigDownedProtect =
                prot.enabled &&
                (e.otgDamageTaken / Math.max(1, e.maxHp) >= DOWNED_PROTECT_HP_RATIO_V34 ||
                  e.otgHitCount >= DOWNED_PROTECT_MAX_HITS_V34);
              if (trigDownedProtect) {
                e.state = 'idle';
                e.z = 0;
                e.vz = 0;
                e.vx = 0;
                e.downedTicks = 0;
                e.invulnTicks = DOWNED_PROTECT_WAKEUP_INVULN_V34;
                this.resetEnemyProtection(e);
                this.resetEnemyOtgAndAirCounters(e);
              } else {
                const effLaunchZ = hit.downedLaunchZ ?? hit.launch.z;
                const bounceVz =
                  effLaunchZ > 0 && (e.floatingImmunityTicks ?? 0) <= 0
                    ? computeOtgBounceVzV34(effLaunchZ, e.def.weight, e.otgBounceCount ?? 0)
                    : 0;
                if (bounceVz > 0) {
                  e.otgBounceCount = (e.otgBounceCount ?? 0) + 1;
                  e.state = liftWhileBroken ? 'groggy' : 'airborne';
                  e.vx = p.facing * hit.launch.x;
                  e.finisherFlight = finisher;
                  e.vz = bounceVz;
                  e.airJuggleHits = 0;
                } else {
                  e.state = 'downed';
                  e.vx = 0;
                  e.vz = 0;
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
              e.airComboDamage = (e.airComboDamage ?? 0) + actualDirectHpLost;
              if (prot.enabled && e.airComboDamage / e.maxHp >= prot.airThresholdRatio) {
                e.airHitsAfterCap = (e.airHitsAfterCap ?? 0) + 1;
              }
              e.state = liftWhileBroken ? 'groggy' : 'airborne';
              e.vx = p.facing * hit.launch.x;
              e.finisherFlight = finisher;
              const juggleHits = e.airJuggleHits ?? 0;
              e.vz = computeAirLiftVzV34(hit.launch.z, e.def.weight, juggleHits);
              if (hit.launch.z <= 0) {
                e.airJuggleHits = juggleHits + 1;
              }
            } else {
              e.airJuggleHits = 0;
              e.standingComboDamage = (e.standingComboDamage ?? 0) + actualDirectHpLost;
              if (
                prot.enabled &&
                e.standingComboDamage / e.maxHp >= prot.groundThresholdRatio &&
                !e.forcedKnockdownActive
              ) {
                e.state = 'airborne';
                e.vx = p.facing * 260;
                e.vz = 320;
                e.standingComboDamage = 0;
                e.airComboDamage = 0;
                e.airHitsAfterCap = 0;
                e.forcedKnockdownActive = true;
              } else {
                e.state = 'hitstun';
                e.hitstunTicks = Math.max(
                  computeHitstunTicks(
                    Math.round(hit.hitstunTicks*this.technique.stagger(p)),
                    this.handlingWeapon(hit.vfxType)?.hitstunBonusPct ?? 0,
                    e.def.hitRecovery,
                  ),
                  v34ShatterHitstunTicks,
                );
                e.vx = p.facing * hit.launch.x * 0.5;
              }
            }
          } else if (this.weaponRules >= 26) {
            const prot = resolveEnemyProtectionConfig({
              monsterId: e.def.id,
              anchored: e.def.anchored,
              isArenaMatch: this.isArenaMatch,
            });
            const canLaunch = hit.launch.z > 0 && (e.floatingImmunityTicks ?? 0) <= 0;
            if (canLaunch || e.z > 0) {
              if (e.z === 0) e.standingComboDamage = 0;
              e.airComboDamage = (e.airComboDamage ?? 0) + actualDirectHpLost;
              if (prot.enabled && e.airComboDamage / e.maxHp >= prot.airThresholdRatio) {
                e.airHitsAfterCap = (e.airHitsAfterCap ?? 0) + 1;
              }
              e.state = liftWhileBroken ? 'groggy' : 'airborne';
              e.vx = p.facing * hit.launch.x;
              e.finisherFlight = finisher;
              e.vz = Math.max(hit.launch.z, 220) / e.def.weight;
            } else {
              e.standingComboDamage = (e.standingComboDamage ?? 0) + actualDirectHpLost;
              if (
                prot.enabled &&
                e.standingComboDamage / e.maxHp >= prot.groundThresholdRatio &&
                !e.forcedKnockdownActive
              ) {
                e.state = 'airborne';
                e.vx = p.facing * 260;
                e.vz = 320;
                e.standingComboDamage = 0;
                e.airComboDamage = 0;
                e.airHitsAfterCap = 0;
                e.forcedKnockdownActive = true;
              } else {
                e.state = 'hitstun';
                e.hitstunTicks = computeHitstunTicks(
                  Math.round(hit.hitstunTicks*this.technique.stagger(p)),
                  this.handlingWeapon(hit.vfxType)?.hitstunBonusPct ?? 0,
                  e.def.hitRecovery,
                );
                e.vx = p.facing * hit.launch.x * 0.5;
              }
            }
          } else if (hit.launch.z > 0 || e.z > 0) {
            e.state = liftWhileBroken ? 'groggy' : 'airborne';
            e.vx = p.facing * hit.launch.x;
            e.finisherFlight = finisher;
            // PKC Fair Balance: 18% aerial damage cap triggers rapid gravity drop!
            if (this.isArenaMatch) {
              e.arenaAirDamageAccum = (e.arenaAirDamageAccum ?? 0) + breakdown.totalDamage;
            }
            const arenaGravityMult =
              this.isArenaMatch && (e.arenaAirDamageAccum ?? 0) >= e.maxHp * ARENA_AERIAL_GRAVITY_CAP_PCT
                ? 3.2
                : 1.0;
            e.vz = Math.max(hit.launch.z, 220) / (e.def.weight * arenaGravityMult);
          } else {
            e.state = 'hitstun';
            e.hitstunTicks = computeHitstunTicks(
              Math.round(hit.hitstunTicks*this.technique.stagger(p)),
              this.handlingWeapon(hit.vfxType)?.hitstunBonusPct ?? 0,
              e.def.hitRecovery,
            );
            e.vx = p.facing * hit.launch.x * 0.5;
          }
          e.aiState = 'idle';
        }
      }

      this.technique.confirm(p,e,skill,hit,this.tick,this.castTick,breakdown.mainDamage,this.isArenaMatch,this.weaponRules>=26&&skill.isGrab?isGrabCannon:undefined,this.roomGeometry.walkXMax);
      e.lastImpact=confirmedImpact(this.tick,p.facing,stop.defenderTicks,
        this.weaponRules<20?undefined:tOut.triggeredBreak?'break':isCounter?'counter':undefined);
      this.events.push({
        tick: this.tick,
        type: isCounter ? 'counter' : 'hit',
        targetUid:e.uid,
        ...(primitiveCtx ? { castId: primitiveCtx.castId, castTick: primitiveCtx.castTick } : { castTick: this.castTick }),
        finalBeat:hit===skill.timeline.hits.at(-1),
        awakeningTier: this.weaponRules >= 10 ? awakeningTier(skill) : undefined,
        facing: p.facing,
        skillId: skill.id,
        vfxType: hit.vfxType,
        hitIndex: skill.timeline.hits.indexOf(hit),
        contact:
          primitiveCtx?.contactOverride ??
          hitContact(worldBox, hurt, p.facing, awakeningContactZ(skill,hit,p.z,p.gauntletScale)),
        weaponSubType: this.getEquippedWeaponSubType(),
        value: breakdown.totalDamage,
        x: e.x,
        y: e.y,
        z: e.z + 50,
        ...(primitiveCtx?.isShadowReplay ? { isShadowReplay: true } : {}),
      });

      // B2-08: Lightning Shell charges strictly on direct player hits (ignores DoT, reflect, white, storms!)
      if (
        this.weaponRules >= 26 &&
        e.hp > 0 &&
        e.toughness.phase !== 'groggy' &&
        e.affixes.includes('lightning_shell')
      ) {
        const st = this.ensureAffixStateV26(e);
        if (st.lightningShellCooldown <= 0) {
          st.lightningShellCharges = Math.min(
            AFFIX_CONSTANTS.LIGHTNING_SHELL_HITS_REQUIRED,
            st.lightningShellCharges + 1
          );
        }
      }

      // Handle Monster Death & Ground Loot Beam Spawning
      if (e.hp <= 0) {
        if (this.weaponRules >= 26) {
          deferredKillsV26.add(e.uid);
        } else {
          this.handleEnemyKilled(e);
          this.enemies.splice(i, 1);
        }
      }
    }
    if (this.weaponRules >= 26) {
      this.stepPendingStormWavesV26(deferredKillsV26);
      if (deferredKillsV26.size > 0) {
        this.flushKilledEnemiesV26(deferredKillsV26);
      }
    }

    return anyHit;
  }

  private terraniteSpeed(): number {
    if (this.weaponRules === 1) return 0;
    const base = this.combatWeapon?.templateId === TERRANITE.id ? TERRANITE.baseSpeed : 0;
    return base + (this.player.buffs.find((b) => b.id === TERRANITE.buff)?.attackSpeedPct ?? 0);
  }

  private triggerTerranite(enemy: DungeonEnemyInstance): void {
    const existing = this.player.buffs.find((b) => b.id === TERRANITE.buff);
    if (existing) existing.remainingTicks = TERRANITE.duration;
    else
      this.player.buffs.push({
        id: TERRANITE.buff,
        name: '泰拉狂暴',
        remainingTicks: TERRANITE.duration,
        attackSpeedPct: TERRANITE.rushSpeed,
        moveSpeedPct: TERRANITE.rushSpeed,
        strBonus: 0,
        skillAttackPct: 0,
        physCritPct: 0,
        bleedingTargetBonusPct: 0,
      });
    enemy.terraniteBreakUntil = this.tick + TERRANITE.duration;
    this.events.push({ type: 'terranite_rush', tick: this.tick, x: enemy.x, y: enemy.y, z: enemy.z + 37 });
    this.pushFloat(enemy.x, enemy.y, enemy.z + 83, 0, 'poise_break', '泰拉狂暴 · 破甲');
  }

  private stepWeaponMeteors(): void {
    const meteorKills = new Set<number>();
    this.meteors.step(this.tick, this.events, (meteor) => {
      let total = 0;
      const targets = this.weaponRules >= 26 ? [...this.enemies] : this.enemies;
      for (const e of targets) {
        if (this.weaponRules >= 26 && e.hp <= 0) continue;
        if (
          !withinMeteor(meteor, e) ||
          e.agnesEyeOpen ||
          e.spinDeflectActive ||
          (e.matekaShieldActive && (e.matekaBreakTicks ?? 0) <= 0) ||
          e.reflectMode === 'magical'
        )
          continue;
        if (this.weaponRules >= 34) {
          const preHitFrozen = hasActiveStatus(e.statuses, 'freeze');
          const preHitFreezeRem =
            e.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
          const preHitBurn = snapshotActiveBurnV34(e.statuses);
          const burn = igniteMeteor(
            meteor,
            e.statuses,
            this.dungeon.recommendedLevel[1],
            resolveEnemyStatusResistV34(
              e.def,
              'burn',
              resolveBrawlerStatusModifierV36(this.technique.statusModifier(e), this.player, e, this.weaponRules),
              e.statuses,
              this.weaponRules,
            ),
            e.def.race,
            e.def.anchored,
            e.toughness.phase === 'groggy',
            this.rng.combat,
            true,
          );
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
            targetUid: e.uid,
            x: e.x,
            y: e.y,
            z: e.z + 60,
            sourceLabel: '天外陨石',
            lastShatterTick: e.lastShatterTick,
            isTargetAnchored: e.def.anchored,
            isTargetGroggy: e.toughness.phase === 'groggy',
          });
          const shatterDmg = shatter.triggered ? shatter.shatterDamage : 0;
          const damage = meteor.damage + shatterDmg;
          e.hp = Math.max(0, e.hp - damage);
          this.totalDamageDealt += damage;
          this.player.comboCount++;
          this.player.comboTimerTicks = 180;
          this.maxCombo = Math.max(this.maxCombo, this.player.comboCount);
          this.pushFloat(e.x, e.y, e.z + 62, meteor.damage, 'white', '天外陨石');
          if (shatter.triggered) {
            e.lastShatterTick = this.tick;
            this.pushFloat(e.x, e.y, e.z + 82, shatter.shatterDamage, 'status', shatter.displayName);
            if (shatter.event) this.events.push(shatter.event);
            if (shatter.toughnessBonus > 0) {
              const tOut = applyToughnessDamage(e.toughness, {
                basePoiseDamage: 0,
                weaponPoiseFactor: 1,
                isGrabCannon: false,
                isCounter: false,
                weaknessStatusBonus: shatter.toughnessBonus,
              });
              if (tOut.triggeredBreak) {
                this.cancelBerserkPush(e.uid);
                e.state = 'groggy';
                e.aiState = 'idle';
                this.groggyBreaks += 1;
              } else if (tOut.triggeredBerserkPush) {
                this.enqueueBerserkPush(e);
              }
            }
            if (shatter.splashRadiusPx > 0) {
              this.applyShatterSplashV26(e, shatter.shatterDamage, meteorKills, shatter.splashRadiusPx);
            }
          }
          if (e.hp <= 0) {
            e.statuses = [];
            meteorKills.add(e.uid);
          }
          total += damage;
          continue;
        }
        const burn = igniteMeteor(
          meteor,
          e.statuses,
          this.dungeon.recommendedLevel[1],
          e.def.tier === 'boss' ? 15 : 0,
          e.def.race,
          e.def.anchored,
          e.toughness.phase === 'groggy',
          this.rng.combat,
        );
        const damage = meteor.damage + burn.shatterDamage;
        e.hp = Math.max(0, e.hp - damage);
        this.totalDamageDealt += damage;
        this.player.comboCount++;
        this.player.comboTimerTicks = 180;
        this.maxCombo = Math.max(this.maxCombo, this.player.comboCount);
        this.pushFloat(e.x, e.y, e.z + 62, meteor.damage, 'white', '天外陨石');
        if (burn.shatterDamage) {
          this.pushFloat(e.x, e.y, e.z + 82, burn.shatterDamage, 'status', burn.displayName);
          if (this.weaponRules >= 26) {
            if (burn.toughnessChipFromControl > 0) {
              const tOut = applyToughnessDamage(e.toughness, {
                basePoiseDamage: 0,
                weaponPoiseFactor: 1,
                isGrabCannon: false,
                isCounter: false,
                weaknessStatusBonus: burn.toughnessChipFromControl,
              });
              if (tOut.triggeredBreak) {
                this.cancelBerserkPush(e.uid);
                e.state = 'groggy';
                e.aiState = 'idle';
                this.groggyBreaks += 1;
              } else if (tOut.triggeredBerserkPush) {
                this.enqueueBerserkPush(e);
              }
            }
            this.applyShatterSplashV26(e, burn.shatterDamage, meteorKills);
          }
        }
        if (this.weaponRules >= 26 && e.hp <= 0) {
          meteorKills.add(e.uid);
        }
        total += damage;
      }
      return total;
    });
    if (this.weaponRules >= 26 && meteorKills.size > 0) {
      this.flushKilledEnemiesV26(meteorKills);
    }
  }

  private applyShatterSplashV26(
    center: DungeonEnemyInstance,
    shatterDamage: number,
    deferredKills: Set<number>,
    radiusPx = SHATTER_SPLASH_RADIUS_PX,
  ): void {
    const victims = collectShatterSplashVictims(center, this.enemies, radiusPx);
    for (const v of victims) {
      v.hp = Math.max(0, v.hp - shatterDamage);
      this.totalDamageDealt += shatterDamage;
      this.pushFloat(v.x, v.y, v.z + 78, shatterDamage, 'status', '破冰溅射', undefined, undefined, {
        source: 'status',
        targetUid: v.uid,
        statusType: 'burn',
      });
      if (v.hp <= 0) {
        deferredKills.add(v.uid);
      }
    }
  }

  private flushKilledEnemiesV26(killedUids: Set<number>): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      if (killedUids.has(en.uid) && en.hp <= 0) {
        this.handleEnemyKilled(en);
        this.enemies.splice(i, 1);
      }
    }
  }

  private isSuperArmoredEnemy(e: DungeonEnemyInstance): boolean {
    if (this.weaponRules >= 26 && e.toughness.phase === 'groggy') return false;
    return (e.def.tier==='boss' && e.aiState==='windup') || e.affixes.includes('fortified') ||
      (e.def.aiStyle==='soldoros_f100_boss' &&
        Boolean(SOLDOROS_SWORD_STANCES[(e.soldorosStanceIndex??0)%5]?.superArmor));
  }

  private clearWarpGrabState(): void {
    this.warpGrabLock = null;
    this.grabSnappedTargets.clear();
  }

  private buildEnemyGrabInfo(e: DungeonEnemyInstance): GrabTargetInfo {
    return {
      uid: e.uid,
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
      isSuperArmored: this.isSuperArmoredEnemy(e),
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
      this.enemies.map((en) => this.buildEnemyGrabInfo(en)),
      zRange,
      this.tick
    );
    if (targetUid !== null) {
      this.warpGrabLock = {
        castTick: this.castTick,
        targetUid,
        lockedAtSkillTick: skillTickInt,
        roomCoord: this.currentRoomCoord,
        consumed: false,
      };
    }
  }

  private enqueueBerserkPush(e: DungeonEnemyInstance): void {
    if (this.weaponRules < 26) return;
    if (e.hp <= 0 || e.toughness.phase === 'groggy') return;
    if (this.pendingBerserkPushes.some((entry) => entry.sourceUid === e.uid)) return;
    this.pendingBerserkPushes.push({
      sourceUid: e.uid,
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
      targetUid: e.uid,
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
    const target = this.enemies.find((en) => en.uid === sourceUid);
    if (target) target.berserkTelegraphTicks = 0;
  }

  private stepBerserkPushes(): void {
    for (let i = this.pendingBerserkPushes.length - 1; i >= 0; i--) {
      const entry = this.pendingBerserkPushes[i];
      const source = this.enemies.find((en) => en.uid === entry.sourceUid);
      if (!source || source.hp <= 0 || source.toughness.phase === 'groggy') {
        this.pendingBerserkPushes.splice(i, 1);
        if (source) source.berserkTelegraphTicks = 0;
        continue;
      }
      if (entry.createdTick >= this.tick) continue;
      entry.remainingTicks -= 1;
      if (entry.remainingTicks > 0) {
        source.berserkTelegraphTicks = entry.remainingTicks;
        continue;
      }
      this.pendingBerserkPushes.splice(i, 1);
      source.berserkTelegraphTicks = 0;
      const push = computeBerserkPushDestination(
        this.player,
        source,
        entry.radiusPx,
        entry.pushDistancePx,
        this.roomGeometry.walkXMax,
      );
      if (push.pushed) {
        this.player.x = push.nextX;
        this.player.y = push.nextY;
        this.refreshLogicalViewport();
        this.events.push({
          tick: this.tick,
          type: 'berserk_push',
          targetUid: entry.sourceUid,
          text: '狂暴震退!',
          x: source.x,
          y: source.y,
          z: 50,
        });
        this.pushFloat(source.x, source.y, 70, 0, 'status', '狂暴震退!');
      }
    }
  }

  private handleEnemyKilled(e: DungeonEnemyInstance, killedByExplosion = false): void {
    if (this.weaponRules >= 28) {
      this.threatLedger.releaseBySource(e.uid);
      if (this.matekaEncounter?.activeElite?.uid === e.uid) {
        const res = this.matekaEncounter.confirmEliteDefeated(e.uid);
        const boss = this.enemies.find((en) => en.def.aiStyle === 'anton_mateka_boss' && en.hp > 0);
        if (boss) {
          boss.matekaCollectedKanji = [...this.matekaEncounter.defeatedChars];
          if (res.allFourCleared) {
            boss.matekaShieldActive = false;
            boss.matekaBreakTicks = this.matekaEncounter.kneelRemainingTicks;
            this.pushFloat(
              boss.x,
              boss.y,
              boss.def.hurtboxHeight + 36,
              0,
              'poise_break',
              '★ 金土血风四大绿名全灭！诺焰 15 秒跪地破防！',
            );
          } else {
            this.pushFloat(
              e.x,
              e.y,
              110,
              0,
              'poise_break',
              `★ 击破绿名【${e.def.name}】(${this.matekaEncounter.defeatedChars.length}/4)！`,
            );
          }
        }
      }
    }
    if (this.weaponRules >= 26) {
      this.cancelBerserkPush(e.uid);
      this.cancelEnemyAffixHazardsV26(e.uid);
      if (
        !killedByExplosion &&
        e.affixes.includes('explosive') &&
        e.affixOrigin !== 'scripted_summon' &&
        e.affixOrigin !== 'scripted_guardian'
      ) {
        // Q07: Enqueue corpse bomb into shared room threat token queue; activates FIFO once token budget permits!
        this.pendingExplosiveBombs.push({
          id: this.nextAffixHazardId++,
          sourceUid: e.uid,
          sourceName: e.def.name,
          x: e.x,
          y: e.y,
          createdTick: this.tick,
          deferred: false,
          remainingTicks: AFFIX_CONSTANTS.EXPLOSIVE_FUSE_TICKS,
          maxTicks: AFFIX_CONSTANTS.EXPLOSIVE_FUSE_TICKS,
          radiusPx: AFFIX_CONSTANTS.EXPLOSIVE_RADIUS_PX,
          playerDamage: Math.max(1, e.atkPower),
          pushed: false,
        });
      }
    }
    this.interruptRangedCast(e);
    this.events.push({tick:this.tick,type:'enemy_defeated',targetUid:e.uid,defeat:{
      tick:this.tick,uid:e.uid,species:e.def.id,x:e.x,y:e.y,z:e.z,facing:e.facing,
      height:e.def.hurtboxHeight,weight:e.def.weight,room:this.currentRoomCoord,
      ...(e.finisherFlight && (e.z>0 || e.vz>0) ? {launch:{vx:e.vx,vz:e.vz,stop:e.hitstopTicks}} : {}),
    }});
    if(this.practice || this.mirrorChallenge)return;
    if (this.isAlbertChallenge) return; // F10: Albert trial never drops normal dungeon gold/coal/gear loot!
    // R08: Scripted Mateka seal elites (at_gold/at_earth/at_blood/at_wind) NEVER drop farmable gold/coal/gear loot!
    if (
      this.weaponRules >= 28 &&
      (e.affixOrigin === 'scripted_summon' || ['at_gold', 'at_earth', 'at_blood', 'at_wind'].includes(e.def.id))
    ) {
      return;
    }
    const diff = DIFFICULTY_PARAMS[this.difficulty];
    const fervorMult = 1 + computeBattleFervorBonusPct(this.profile.vitality) / 100;
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const dropRateMult = diff.lootMult * fervorMult * (1 + (meal?.dropRateBonusPct ?? 0) / 100);

    // Always drop Gold pile
    const goldAmt = Math.round(
      (e.def.tier === 'boss' ? 850 : e.def.tier === 'elite' ? 280 : 85) * diff.lootMult,
    );
    this.groundLoot.push({
      id: this.nextLootId++,
      x: e.x - 16,
      y: e.y,
      kind: 'gold',
      label: `${goldAmt} 金币`,
      rarity: 'common',
      goldAmount: goldAmt,
      createdTick: this.tick,
    });

    // Drop Furnace Coals on elite/boss or chance
    if (e.def.tier !== 'normal' || this.rng.loot.chance(0.28 * dropRateMult)) {
      const coals = e.def.tier === 'boss' ? 4 : e.def.tier === 'elite' ? 2 : 1;
      this.groundLoot.push({
        id: this.nextLootId++,
        x: e.x + 20,
        y: e.y + 8,
        kind: 'coal',
        label: `炉岩炭 ×${coals}`,
        rarity: 'uncommon',
        coalAmount: coals,
        createdTick: this.tick,
      });
    }

    // Gear drop with authentic rarity beam (Common -> Rare -> Boss Unique!)
    const extended=this.weaponRules>=30 && this.dungeon.legacyRooms && this.dungeon.recommendedLevel[0]>=18;
    const veteran = this.weaponRules>=31 && extended;
    const gearChance = (e.def.tier === 'boss' ? 0.95 : e.def.tier === 'elite' ? (veteran ? .23 : .55) :
      veteran ? .085 : extended ? .12 : .22) * dropRateMult;
    if (this.rng.loot.chance(Math.min(1, gearChance))) {
      const boss = this.getCurrentRoomDef().type === 'boss' && e.def.id === this.dungeon.bossId;
      const eligible = fieldGearPool(this.lootGear, this.dungeon, boss, this.weaponRules);
      if (eligible.length > 0) {
        const picked=pickFieldGear(eligible,this.dungeon.id,boss,this.weaponRules,this.rng.loot,
          this.profile.level>=85 && this.dungeon.recommendedLevel[1]===85,this.lootContext());
        const inst = instantiateGear(picked, `drop_${this.runId}_${this.nextLootId}`);
        this.groundLoot.push({
          id: this.nextLootId++,
          // P0-08 / B02 Invariant: Pickup coordinates MUST derive strictly from deterministic LootPRNG, NEVER VFXPRNG!
          x: e.x + (this.rng.loot.nextFloat() - 0.5) * 40,
          y: e.y - 6,
          kind: 'gear',
          label: inst.name,
          rarity: inst.rarity,
          gear: inst,
          createdTick: this.tick,
        });
      }
    }

    // Hell Party Guardian Defeated -> Roll Very Hard Hell Party Drop & IMMEDIATELY persist BEFORE flash (P0-02 / G8-H!)
    if (e.def.id === ABYSS_GUARDIAN && !this.hellIntrusionCleared) {
      this.hellIntrusionCleared = true;
      // Use the room's frozen catalog for fragments and full drops alike.
      const pool=this.lootGear.filter(item=>item.rarity==='epic');
      const hellRoll = rollVeryHardHellDrop(this.profile, pool, this.rng.loot, this.runId, this.weaponRules, this.hellTier, this.difficulty);
      const rewardId = `${this.runId}:hell_drop`;
      if (this.profile.redeemedRewardIds?.includes(rewardId) ||
          this.profile.pendingRewards?.some(r => r.rewardId === rewardId)) return;
      // Only persist the reward with the last committed gate. A forced exit during
      // this room must not also preserve partially collected ordinary drops.
      const saved = this.saveManager?.loadProfile(this.profile.characterId).data ?? this.profile;
      this.commitProgress(() => {
        if (!this.saveManager || this.isReplayPlayback) return {ok:true};
        return this.saveManager.persistPendingReward(saved, {
          rewardId: `${this.runId}:hell_drop`,
          runId: this.runId,
          kind: 'hell_drop',
          createdAtIso: new Date().toISOString(),
          dungeonId: this.dungeon.id,
          dungeonName: this.dungeon.name,
          epicGear: hellRoll.droppedEpic,
          fragments: hellRoll.fragmentsGained,
          summary: hellRoll.droppedEpic
            ? `深渊史诗闪光：${gearName(hellRoll.droppedEpic)} (+${hellRoll.totalFragments}碎片)`
            : `深渊碎片 +${hellRoll.totalFragments}`,
          status: 'pending',
        });
      }, () => {
        this.profile.pendingRewards = saved.pendingRewards;
        this.hellDropResult = hellRoll;
        if (hellRoll.droppedEpic) {
          this.groundLoot.push({
            id: this.nextLootId++,
            x: e.x,
            y: e.y - 12,
            kind: 'gear',
            label: hellRoll.wishlistHit
              ? `★心愿七彩史诗★ ${gearName(hellRoll.droppedEpic)}`
              : `★深渊史诗★ ${gearName(hellRoll.droppedEpic)}`,
            rarity: 'epic',
            gear: hellRoll.droppedEpic,
            createdTick: this.tick,
          });
          this.pushFloat(
            e.x,
            e.y,
            125,
            0,
            'poise_break',
            hellRoll.wishlistHit ? '🌈心愿单七彩大闪光!!' : '✨金色史诗闪光!',
          );
        } else {
          this.pushFloat(
            e.x,
            e.y,
            115,
            hellRoll.totalFragments,
            'poise_break',
            `深渊碎片 +${hellRoll.totalFragments} (100片直点亮)`,
          );
        }
      });
      return;
    }

    // Boss / Elite Monster Card drop (e.g., Flame Binoche Fire Card!)
    const source = e.def.id === this.dungeon.bossId ? (this.dungeon.v30?.bossId ?? e.def.id) : e.def.id;
    const matchingCard = this.m1Data.monsterCards.find((c) => c.sourceBossId === source);
    if (matchingCard && this.rng.loot.chance(Math.min(0.85, 0.32 * dropRateMult))) {
      this.groundLoot.push({
        id: this.nextLootId++,
        x: e.x,
        y: e.y + 14,
        kind: 'card',
        label: matchingCard.name,
        rarity: 'unique',
        cardId: matchingCard.id,
        createdTick: this.tick,
      });
    }
  }

  /**
   * Room Tactical Blackboard AI (Gate 6):
   * - Max 2 concurrent attackers in Normal/Expert/Master, max 3 in King/Slayer
   * - Off-screen enemies (outside visible viewport X [24..1256]) CANNOT attack
   * - Remaining enemies occupy Y-Axis flanking slots instead of clumping
   */
  private stepEnemiesWithBlackboard(): void {
    const maxTokens = maxThreatSeatsForDifficulty(this.difficulty);
    const walkXMax = this.roomGeometry.walkXMax;
    const worldW = this.roomGeometry.worldWidth;
    const vp = this.logicalViewport;
    if (this.weaponRules >= 28) {
      // Reconcile seats for enemies no longer in windup/active_attack
      for (const en of this.enemies) {
        if (en.aiState !== 'windup' && en.aiState !== 'active_attack') {
          this.threatLedger.releaseBySource(en.uid, 'enemy_attack');
        }
      }
    }
    let activeAttackers =
      this.weaponRules >= 28
        ? this.threatLedger.activeCount()
        : this.enemies.filter((e) => e.aiState === 'windup' || e.aiState === 'active_attack').length +
          (this.weaponRules >= 26
            ? this.activeAffixHazards.filter((h) => h.consumesToken).length + this.explosiveCorpseBombs.length
            : 0);

    const p = this.player;

    for (let idx = this.enemies.length - 1; idx >= 0; idx--) {
      const e = this.enemies[idx];
      e.activeHitboxes = [];
      if (e.repair && this.tick>=e.repair.tick && e.hp>0) {
        const owner=this.enemies.find(m=>m.uid===e.repair!.owner && m.hp>0);
        if (owner) {
          owner.hp=Math.min(owner.maxHp,owner.hp+Math.round(owner.maxHp*.06));
          this.pushFloat(owner.x,owner.y,118,0,'heal','抢修完成 · 恢复 6%');
        }
        e.repair=undefined;
      }
      if (e.invulnTicks > 0) e.invulnTicks -= 1;
      if ((e.floatingImmunityTicks ?? 0) > 0) e.floatingImmunityTicks = e.floatingImmunityTicks! - 1;

      tickToughnessState(e.toughness);
      if (this.weaponRules >= 34) {
        if (e.statusBuildup) tickBossStatusBuildupV34(e.statusBuildup);
        if (e.ccDiminish) pruneExpiredCcDiminishV34(e.ccDiminish, this.tick);
      }
      if (e.toughness.phase !== 'groggy' && e.state === 'groggy') {
        e.state = 'idle';
      }

      const pendingCast = e.thunderCast ?? e.frostLane;
      if (pendingCast && (e.hp < pendingCast.hpAfterStatuses || e.statuses.some(hardControlActive) ||
          e.state === 'groggy' || (e.aiState !== 'windup' && e.aiState !== 'active_attack'))) {
        this.interruptRangedCast(e);
      }
      // Tick status DoTs
      const pulses = tickStatuses(e.statuses, e.maxHp, e.def.tier === 'boss', this.weaponRules >= 34 ? this.tick : undefined);
      for (const pulse of pulses) {
        e.hp = Math.max(0, e.hp - pulse.damage);
        this.totalDamageDealt += pulse.damage;
        this.pushFloat(
          e.x,
          e.y,
          e.z + 55,
          pulse.damage,
          'status',
          pulse.displayName,
          undefined,
          undefined,
          { source: 'status', targetUid: e.uid, statusType: pulse.type },
        );
      }
      if (e.hp <= 0) {
        this.handleEnemyKilled(e);
        this.enemies.splice(idx, 1);
        continue;
      }
      if (pendingCast) pendingCast.hpAfterStatuses = e.hp;
      if (e.supportHoldTicks && e.supportHoldTicks > 0) {
        e.supportHoldTicks--;
        if (e.toughness.phase !== 'active') e.supportHoldTicks = 0;
        else if (e.z <= 0 && e.state !== 'airborne') {
          e.vx = e.vy = 0;
          e.hitstunTicks = Math.max(e.supportHoldTicks, e.hitstunTicks - 1);
          e.state = e.hitstunTicks > 0 ? 'hitstun' : 'idle';
          if (e.hitstopTicks > 0) e.hitstopTicks--;
          continue;
        }
      }

      if (e.hitstopTicks > 0) {
        e.hitstopTicks -= 1;
        continue;
      }
      // V34 (WS-C): Grabbed target trajectory is owned by SkillPrimitiveRuntime; skip free AI & gravity.
      if (this.weaponRules >= 34 && e.state === 'grabbed') {
        e.aiState = 'idle';
        e.vx = 0;
        e.vy = 0;
        e.vz = 0;
        continue;
      }
      const brokenInAir = this.weaponRules>=5 && e.state==='groggy' &&
        (e.z>0 || (e.finisherFlight && e.vz>0));
      if (e.state === 'groggy' && !brokenInAir) {
        e.aiSlowedWindup = false;
        continue;
      }
      // P1-10 / F02 / V34 (D0 #5): Hard CC locks ground actions/AI; airborne gravity continues & lands locked without downed protection!
      const isEnemyHardControlled = e.statuses.some(hardControlActive);
      const isAirborneOrRising = e.state === 'airborne' || e.z > 0 || brokenInAir;
      if (isEnemyHardControlled && (this.weaponRules >= 26 ? !isAirborneOrRising : !brokenInAir)) {
        e.aiState = 'idle';
        e.aiSlowedWindup = false;
        e.aiConfusedWhiff = false;
        continue;
      }

      // APC Quick Rebound invulnerability state (v26)
      if (this.weaponRules >= 26 && e.state === 'quick_rebound') {
        e.quickReboundTicks = (e.quickReboundTicks ?? 0) + 1;
        e.invulnTicks = 2;
        if (e.quickReboundTicks >= APC_QUICK_REBOUND_INVULN_TICKS) {
          e.state = 'idle';
          e.invulnTicks = 6;
          e.aiCooldownTicks = 12;
          this.resetEnemyProtection(e);
          this.resetEnemyOtgAndAirCounters(e);
        }
        continue;
      }

      // Airborne & Downed physics
      if (e.state === 'airborne' || e.z > 0 || brokenInAir) {
        if (this.weaponRules >= 34 && isTargetFrozenOrPetrified(e.statuses)) {
          e.vx = 0;
        }
        const prot =
          this.weaponRules >= 26
            ? resolveEnemyProtectionConfig({
                monsterId: e.def.id,
                anchored: e.def.anchored,
                isArenaMatch: this.isArenaMatch,
              })
            : null;
        const gravMult =
          this.weaponRules >= 34 && prot !== null && !prot.enabled
            ? computeNormalMobGravityMultiplierV34(e.totalAirHits ?? 0)
            : prot !== null
              ? computeFloatingGravityMultiplier(
                  prot.enabled,
                  e.airComboDamage ?? 0,
                  e.maxHp,
                  e.airHitsAfterCap ?? 0,
                  prot.airThresholdRatio
                )
              : 1.0;
        e.x = clamp(e.x + e.vx * FIXED_DT, WALKABLE_X_MIN, walkXMax);
        e.z += e.vz * FIXED_DT;
        e.vz -= BASE_GRAVITY * e.def.weight * gravMult * FIXED_DT;
        if (e.z <= 0) {
          this.events.push({type:'enemy_landed',tick:this.tick,targetUid:e.uid,x:e.x,y:e.y,z:0,value:Math.max(0,-e.vz)*e.def.weight});
          e.z = 0;
          e.vz = 0;
          e.vx = 0;
          if (this.weaponRules >= 34 && isEnemyHardControlled && !brokenInAir) {
            e.state = 'idle';
            e.finisherFlight = false;
            e.downedTicks = 0;
            e.airJuggleHits = 0;
          } else {
            e.state = brokenInAir ? 'groggy' : 'downed';
            e.finisherFlight = false;
            e.downedTicks = 0;
            if (this.weaponRules >= 26) {
              if ((e.airHitsAfterCap ?? 0) > 0) e.floatingImmunityTicks = 72;
              this.resetEnemyProtection(e);
            }
            if (this.weaponRules >= 34) {
              e.airJuggleHits = 0;
            }
          }
        }
        continue;
      }
      if (e.state === 'downed') {
        e.downedTicks += 1;
        e.arenaAirDamageAccum = 0;
        if (this.weaponRules >= 26) {
          const prot = resolveEnemyProtectionConfig({
            monsterId: e.def.id,
            anchored: e.def.anchored,
            isArenaMatch: this.isArenaMatch,
          });
          if (
            prot.allowsApcQuickRebound &&
            e.downedTicks === APC_QUICK_REBOUND_DELAY_TICKS &&
            Math.abs(p.x - e.x) < APC_QUICK_REBOUND_RANGE_PX
          ) {
            e.state = 'quick_rebound';
            e.quickReboundTicks = 0;
            e.invulnTicks = APC_QUICK_REBOUND_INVULN_TICKS;
            this.resetEnemyProtection(e);
            this.resetEnemyOtgAndAirCounters(e);
            this.events.push({
              tick: this.tick,
              type: 'quick_rebound',
              targetUid: e.uid,
              text: 'APC 受身蹲伏!',
              x: e.x,
              y: e.y,
              z: 20,
            });
            continue;
          }
        }
        if (e.downedTicks >= APC_NATURAL_WAKEUP_TICKS) {
          e.state = 'idle';
          if (this.weaponRules >= 26) {
            const prot = resolveEnemyProtectionConfig({
              monsterId: e.def.id,
              anchored: e.def.anchored,
              isArenaMatch: this.isArenaMatch,
            });
            if (prot.enabled) e.invulnTicks = Math.max(e.invulnTicks, APC_NATURAL_WAKEUP_INVULN_TICKS);
            this.resetEnemyProtection(e);
            this.resetEnemyOtgAndAirCounters(e);
          }
        }
        continue;
      }
      if (e.state === 'hitstun') {
        e.x = clamp(e.x + e.vx * FIXED_DT, WALKABLE_X_MIN, walkXMax);
        e.vx *= 0.85;
        e.hitstunTicks -= 1;
        if (e.hitstunTicks <= 0) {
          e.state = 'idle';
          if (this.weaponRules >= 26) {
            this.resetEnemyProtection(e);
            this.resetEnemyOtgAndAirCounters(e);
          }
        }
        continue;
      }

      // Boss Phase 2 & M2/M3/M4 Signature Mechanics
      if (e.exposedHeadTicks && e.exposedHeadTicks > 0) {
        e.exposedHeadTicks -= 1;
      }
      if (e.egeneStunTicks && e.egeneStunTicks > 0) {
        e.egeneStunTicks -= 1;
        continue;
      }
      if (e.matekaBreakTicks && e.matekaBreakTicks > 0) {
        e.matekaBreakTicks -= 1;
        if (e.matekaBreakTicks === 0 && !e.phase2Triggered) {
          e.matekaShieldActive = true;
          e.matekaCollectedKanji = [];
        }
        continue;
      }
      if (e.matekaWhiteFlashTicks && e.matekaWhiteFlashTicks > 0) {
        e.matekaWhiteFlashTicks -= 1;
      }

      if (e.def.aiStyle === 'anton_tog_boss') {
        if (this.weaponRules >= 28 && this.togEncounter) {
          // R07: Orbs always track & physically contact the live moving Tog boss coordinates!
          if (this.togEncounter.orbs.every((o) => !o.alive) && !this.togEncounter.absorbedElement && this.togEncounter.cycleTicks >= 180) {
            this.togEncounter.spawnFourOrbs({ x: e.x, y: e.y });
          }
          const orbRes = this.togEncounter.step(this.tick, 3.4, { x: e.x, y: e.y });
          e.togAbsorbedElement = this.togEncounter.absorbedElement ?? undefined;
          if (orbRes.absorbedNow) {
            this.pushFloat(
              e.x,
              e.y,
              e.def.hurtboxHeight + 28,
              0,
              'poise_break',
              `吞雾兽吸收【${orbRes.absorbedNow.toUpperCase()}】属性球 (同属 300% 易伤!)`,
            );
          }
        } else {
          const elemOrder: ElementType[] = ['fire', 'ice', 'light', 'dark'];
          if (!e.togAbsorbedElement) {
            e.togAbsorbedElement =
              this.combatWeapon?.innateElement ??
              (this.weaponRules >= 29 ? this.frozenContract.element : this.profile.crystalElement) ??
              'fire';
          } else if (this.tick > 0 && this.tick % 600 === 0) {
            const curIdx = elemOrder.indexOf(e.togAbsorbedElement);
            e.togAbsorbedElement = elemOrder[(curIdx + 1) % elemOrder.length];
            this.pushFloat(
              e.x,
              e.y,
              e.def.hurtboxHeight + 28,
              0,
              'poise_break',
              `吞雾兽吸收【${e.togAbsorbedElement.toUpperCase()}】属性球 (同属攻击 300% 易伤!)`,
            );
          }
        }
      }
      if (e.def.aiStyle === 'anton_agnes_boss') {
        const cyc = this.tick % 840;
        if (e.agnesEyeOpen === undefined) e.agnesEyeOpen = false;
        if (this.tick > 0 && cyc === 360) {
          e.agnesEyeOpen = true;
          this.pushFloat(
            e.x,
            e.y,
            e.def.hurtboxHeight + 30,
            0,
            'status',
            '👁 曜瞳开启紫眼 (反伤 6s 禁攻!)',
          );
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'agnes_purple_eye',
            x: e.x,
            y: e.y,
            z: 120,
          });
        } else if (cyc === 720) {
          e.agnesEyeOpen = false;
          this.pushFloat(
            e.x,
            e.y,
            e.def.hurtboxHeight + 30,
            0,
            'poise_break',
            '★ 曜瞳闭眼! 8s ×1.45 破防窗口!',
          );
        }
      }
      if (e.def.aiStyle === 'anton_egene_boss') {
        if (this.weaponRules >= 28 && this.egeneEncounter) {
          // F09 & R09: Enforce strict viewport visibility + threatLedger reservation for Egene charge lock/start!
          const egeneVisible = canStartThreat(vp, { x: e.x, halfW: e.def.hurtboxHalfW }, worldW).allowed;
          if (!egeneVisible && this.egeneEncounter.phase === 'lock') {
            this.egeneEncounter.cancelOffscreen();
            if (this.egeneThreatOwnerKey) {
              this.threatLedger.release(this.egeneThreatOwnerKey);
              this.egeneThreatOwnerKey = null;
            }
          }
          if (this.egeneEncounter.phase === 'interrupted') {
            if (this.egeneThreatOwnerKey) {
              this.threatLedger.release(this.egeneThreatOwnerKey);
              this.egeneThreatOwnerKey = null;
            }
            this.egeneEncounter.phaseTicks += 1;
            if (this.egeneEncounter.phaseTicks >= 30) {
              this.egeneEncounter.phase = 'idle';
              this.egeneEncounter.phaseTicks = 0;
            }
          }
          if (
            egeneVisible &&
            this.egeneEncounter.phase === 'idle' &&
            this.tick > 0 &&
            (this.tick % 120 === 30 || (Math.abs(p.y - e.y) <= 56 && this.tick % 60 === 30))
          ) {
            const seat = this.threatLedger.tryReserve({
              sourceUid: e.uid,
              attackCycle: ++this.attackCycleCounter,
              kind: 'stage_hazard',
              tick: this.tick,
              maxSeats: maxTokens,
              viewport: vp,
              body: { x: e.x, halfW: e.def.hurtboxHalfW },
              worldWidth: worldW,
            });
            if (seat.granted) {
              this.egeneThreatOwnerKey = seat.ownerKey;
              this.egeneEncounter.startLock(e.x, e.y, p.x);
              this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 26, 0, 'status', caption("⚠ 赫铠锁定冲锋！躲开并诱其撞墙！"));
              this.events.push({ tick: this.tick, type: 'boss_cue', text: 'egene_charge_lock', x: e.x, y: e.y, z: 90 });
            }
          }
          const res = this.egeneEncounter.step({
            egeneX: e.x,
            egeneY: e.y,
            egeneHalfW: e.def.hurtboxHalfW,
            playerX: p.x,
            playerY: p.y,
            walkXMax,
          });
          e.x = res.nextX;
          if (
            this.egeneThreatOwnerKey &&
            this.egeneEncounter.phase !== 'lock' &&
            this.egeneEncounter.phase !== 'charging'
          ) {
            this.threatLedger.release(this.egeneThreatOwnerKey);
            this.egeneThreatOwnerKey = null;
          }
          if (res.hitPlayer && p.invulnTicks <= 0) {
            const hugDmg = Math.max(30, Math.round(p.maxHp * 0.1));
            const reducedHug = Math.max(1, Math.round(hugDmg * (1 - this.tacticalWheel.getShieldDamageReductionRatio(this.tick))));
            const postMechHug = this.applyMountedAt5tAbsorption(reducedHug);
            if (postMechHug > 0) p.hp = Math.max(1, p.hp - postMechHug);
            this.pushFloat(p.x, p.y, 110, reducedHug, 'status', caption("💥 赫铠撞击命中！未撞墙，无破防！"));
          }
          if (res.hitHardWall) {
            e.egeneStunTicks = this.egeneEncounter.groggyDurationTicks;
            e.aiState = 'idle';
            this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 32, 0, 'poise_break', caption("💥 赫铠撞击硬墙! 10s ×1.5 破防输出!"));
            continue;
          }
        } else if (this.tick > 0 && this.tick % 420 === 0) {
          e.egeneStunTicks = 600; // 10s wall-crash vulnerability!
          e.aiState = 'idle';
          this.pushFloat(
            e.x,
            e.y,
            e.def.hurtboxHeight + 32,
            0,
            'poise_break',
            '💥 赫铠撞墙眩晕! 10s ×1.5 破防输出!',
          );
          continue;
        }
      }
      if (e.def.aiStyle === 'anton_mateka_boss') {
        if (e.matekaShieldActive === undefined) {
          e.matekaShieldActive = true;
          e.matekaCollectedKanji = [];
        }
        if (this.weaponRules >= 28 && this.matekaEncounter) {
          // F10: Drive real MatekaVolcanoEncounter (windup -> 14t white_flash -> orb_carry -> altar -> spawn named elite -> 4 defeats -> 900t kneel!)
          if (this.matekaEncounter.phase === 'shield' && this.tick > 0 && this.tick % 96 === 0) {
            this.matekaEncounter.beginPunchWindup();
          }
          const prevPhase = this.matekaEncounter.phase;
          const mRes = this.matekaEncounter.step({
            tick: this.tick,
            matekaHp: e.hp,
            matekaMaxHp: e.maxHp,
            playerX: p.x,
            playerY: p.y,
          });
          if (prevPhase !== 'white_flash' && this.matekaEncounter.phase === 'white_flash') {
            this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 30, 0, 'poise_break', caption("⚡ 诺焰拳锋白光 (14刻破招打字)!"));
            this.events.push({ tick: this.tick, type: 'boss_cue', text: 'mateka_white_flash', x: e.x, y: e.y, z: 120 });
          }
          e.matekaWhiteFlashTicks =
            this.matekaEncounter.phase === 'white_flash'
              ? Math.max(1, this.matekaEncounter.whiteFlashWindowTicks - this.matekaEncounter.whiteFlashTicks)
              : 0;
          e.matekaShieldActive = this.matekaEncounter.isReflectActive();
          e.matekaBreakTicks = this.matekaEncounter.kneelRemainingTicks;
          e.matekaCollectedKanji = [...this.matekaEncounter.defeatedChars];

          if (mRes.spawnedElite) {
            const se = mRes.spawnedElite;
            const altarPt = MATEKA_ALTARS[se.char === '土' ? 'mid' : se.char === '血' ? 'right' : 'left'];
            // R08: Distinct AI behavior & signature moves per seal elite (金/土/血/风)!
            const eliteStyleMap: Record<typeof se.id, { aiStyle: RegionalMonsterDef['aiStyle']; moveLabel: string }> = {
              at_gold: { aiStyle: 'lightning_caller', moveLabel: '金之追踪雷击' },
              at_earth: { aiStyle: 'heavy_charge', moveLabel: '土之震地重压' },
              at_blood: { aiStyle: 'frost_mage', moveLabel: '血之暗红漩涡' },
              at_wind: { aiStyle: 'fast_pounce', moveLabel: '风之疾影风刃' },
            };
            const eliteStyle = eliteStyleMap[se.id];
            const eliteDef: RegionalMonsterDef = {
              ...e.def,
              id: se.id,
              name: se.name,
              tier: 'elite',
              aiStyle: eliteStyle.aiStyle,
              signatureMoveLabel: eliteStyle.moveLabel,
              hurtboxHalfW: 44,
              hurtboxHeight: 112,
            };
            this.enemies.push({
              ...e,
              uid: se.uid,
              def: eliteDef,
              x: altarPt.x,
              y: altarPt.y,
              z: 0,
              vx: 0,
              vy: 0,
              vz: 0,
              facing: p.x >= altarPt.x ? 1 : -1,
              hp: se.maxHp,
              maxHp: se.maxHp,
              atkPower: Math.round(e.atkPower * 0.75),
              state: 'idle',
              hitstopTicks: 0,
              hitstunTicks: 0,
              downedTicks: 0,
              invulnTicks: 0,
              toughness: createToughnessState(Math.max(40, Math.round(e.toughness.max * 0.45)), 3.0, 2.0, 999),
              aiState: 'idle',
              aiTick: 0,
              aiCooldownTicks: 48,
              aiMoveLabel: se.name,
              matekaShieldActive: false,
              matekaWhiteFlashTicks: 0,
              matekaBreakTicks: 0,
              matekaCollectedKanji: [],
              lockPoint: undefined,
              lastImpact: undefined,
              kickDraw: undefined,
              finisherFlight: undefined,
              activeHitboxes: [],
              statuses: [],
              affixes: [],
              affixOrigin: 'scripted_summon',
            });
            this.pushFloat(altarPt.x, altarPt.y, 128, 0, 'poise_break', `⚔ 字球入阵！召唤绿名【${se.name}】！`);
          }
          if (mRes.enteredPhase2 && !e.phase2Triggered) {
            e.phase2Triggered = true;
            e.matekaShieldActive = false;
            e.matekaWhiteFlashTicks = 0;
            this.enemies = this.enemies.filter((en) => !['at_gold', 'at_earth', 'at_blood', 'at_wind'].includes(en.def.id));
            this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 36, 0, 'poise_break', caption("★ 诺焰碎盾进入 P2 四元素皇城决战!"));
          }
        } else {
          const crossedP2 = e.hp / e.maxHp <= 0.4;
          if (!e.phase2Triggered && crossedP2) {
            e.phase2Triggered = true;
            e.matekaShieldActive = false;
            e.matekaWhiteFlashTicks = 0;
            this.pushFloat(
              e.x,
              e.y,
              e.def.hurtboxHeight + 36,
              0,
              'poise_break',
              '★ 诺焰碎盾进入 P2 四元素皇城决战!',
            );
          } else if (e.matekaShieldActive && this.tick > 0 && this.tick % 120 === 0) {
            e.matekaWhiteFlashTicks = 14; // Authentic 14-tick white-flash counter punch window!
            this.pushFloat(
              e.x,
              e.y,
              e.def.hurtboxHeight + 30,
              0,
              'poise_break',
              '⚡ 诺焰拳锋白光 (14刻破招打字)!',
            );
            this.events.push({
              tick: this.tick,
              type: 'boss_cue',
              text: 'mateka_white_flash',
              x: e.x,
              y: e.y,
              z: 120,
            });
          }
        }
      }
      if (e.def.aiStyle === 'soldoros_f100_boss') {
        if (e.soldorosStanceIndex === undefined) e.soldorosStanceIndex = 0;
        if (this.tick > 0 && this.tick % 900 === 0) {
          e.soldorosStanceIndex = (e.soldorosStanceIndex + 1) % SOLDOROS_SWORD_STANCES.length;
          const stance = SOLDOROS_SWORD_STANCES[e.soldorosStanceIndex];
          this.pushFloat(
            e.x,
            e.y,
            e.def.hurtboxHeight + 32,
            0,
            'poise_break',
            `⚔ ${e.def.shortName}换剑 · ${stance.label}`,
          );
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'soldoros_swap',
            x: e.x,
            y: e.y,
            z: 120,
          });
        }
      }
      if (e.def.aiStyle === 'guardian_reflect_elite') {
        if (!e.reflectMode) e.reflectMode = 'physical';
        else if (this.tick > 0 && this.tick % 300 === 0) {
          e.reflectMode = e.reflectMode === 'physical' ? 'magical' : 'physical';
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'reflect_swap',
            x: e.x,
            y: e.y,
            z: 100,
          });
        }
      }
      if (e.def.aiStyle === 'delezie_phantom_boss') {
        if (!e.reflectMode) e.reflectMode = 'physical';
        else if (this.tick > 0 && this.tick % 900 === 0) {
          e.reflectMode = e.reflectMode === 'physical' ? 'magical' : 'physical';
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'reflect_swap',
            x: e.x,
            y: e.y,
            z: 100,
          });
        }
        this.delezieWindDir = Math.floor(this.tick / 600) % 2 === 0 ? 1 : -1;
      }
      if (e.def.aiStyle === 'nugol_worm_boss') {
        const mod = this.tick % 480;
        if (this.tick > 0 && mod === 240) {
          e.spinDeflectActive = true;
          this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 26, 0, 'status', '🌀虫王高速陀螺旋转 (弹反远程!)');
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'nugol_spin',
            x: e.x,
            y: e.y,
            z: 100,
          });
        } else if (mod === 420) {
          e.spinDeflectActive = false;
        }
      }
      // P1-16 / S09: Lotus exposes head ONLY after all 4 real targetable Deep-Sea Tentacles are severed!
      if (e.def.aiStyle === 'lotus_apostle_boss' && !e.phase2Triggered) {
        const remainingTentacles = this.enemies.filter(
          (other) => other.def.id === 'boss_lotus_tentacle' && other.hp > 0,
        ).length;
        if (remainingTentacles === 0) {
          e.phase2Triggered = true;
          e.exposedHeadTicks = 480; // 8.0s Exposed Head ×1.35!
          this.pushFloat(
            e.x,
            e.y,
            e.def.hurtboxHeight + 28,
            0,
            'poise_break',
            '四触手尽断! '+labels['monster/boss_lotus_apostle/shortName']+'低头 8s ×1.35易伤',
          );
        }
      }
      if (
        e.def.aiStyle === 'mecha_tau_boss' &&
        e.summonedAdds < 2 &&
        e.hp / e.maxHp <= (e.summonedAdds === 0 ? 0.75 : 0.45) &&
        this.enemies.length < 5
      ) {
        e.summonedAdds += 1;
        const addDef = this.m1Data.monsterById[PHASE_ADDS.mecha_tau_boss];
        if (addDef) {
          this.enemies.push({
            ...e,
            uid: this.nextEnemyUid++,
            def: addDef,
            repair:this.weaponRules>=15?{owner:e.uid,tick:this.tick+360}:undefined,
            lockPoint:undefined,
            lastImpact:undefined,
            kickDraw:undefined,
            finisherFlight:undefined,
            affixes: ['explosive'],
            affixOrigin: 'scripted_summon',
            x: clamp(e.x - 120, WALKABLE_X_MIN + 40, walkXMax - 40),
            y: clamp(e.y + 42, WALKABLE_Y_MIN + 20, WALKABLE_Y_MAX - 20),
            hp: Math.round(e.maxHp * 0.14),
            maxHp: Math.round(e.maxHp * 0.14),
            toughness: createToughnessState(45, 3.0, 2.0, 999),
            statuses: [],
            aiState: 'idle',
            aiCooldownTicks: 55,
            activeHitboxes: [],
          });
          this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 28, 0, 'status', this.weaponRules>=15?'抢修队抵达 · 6 秒内击破':caption("铁角机王空投自爆零件箱!"));
        }
      }
      if (e.def.aiStyle === 'binoche_boss' && !e.phase2Triggered && e.hp / e.maxHp <= 0.5) {
        e.phase2Triggered = true;
        e.flameShieldActive = true;
        this.pushFloat(e.x, e.y, e.def.hurtboxHeight + 26, 0, 'status', '烈焰护盾! 破招打断陨石可炸盾');
      }
      if (
        e.def.aiStyle === 'zombie_king_boss' &&
        e.summonedAdds < 1 &&
        e.hp / e.maxHp <= 0.6 &&
        this.enemies.length < 5
      ) {
        e.summonedAdds += 1;
        const ghoulDef = this.m1Data.monsterById[PHASE_ADDS.zombie_king_boss];
        if (ghoulDef) {
          this.enemies.push({
            ...e,
            uid: this.nextEnemyUid++,
            def: ghoulDef,
            lastImpact:undefined,
            kickDraw:undefined,
            finisherFlight:undefined,
            affixes: [],
            x: clamp(e.x - 110, WALKABLE_X_MIN + 40, walkXMax - 40),
            y: clamp(e.y + 40, WALKABLE_Y_MIN + 20, WALKABLE_Y_MAX - 20),
            hp: Math.round(e.maxHp * 0.16),
            maxHp: Math.round(e.maxHp * 0.16),
            toughness: createToughnessState(40, 3.0, 2.0, 999),
            statuses: [],
            aiState: 'idle',
            aiCooldownTicks: 50,
            activeHitboxes: [],
          });
        }
      }

      // P0-11 / B08 / C1-03 Invariant: Full enemy hurtbox MUST be completely inside logical viewport before attacking!
      const enemyHalfW = e.def.hurtboxHalfW;
      // A giant can straddle the trailing edge of the rendered camera even
      // after entering the logical view. Walk it far enough in to show the cue.
      const inset = this.weaponRules>=31 && e.def.tier==='boss' &&
        getGiantBossProfile(this.dungeon.id,this.currentRoomCoord)?.bossId===e.def.id
        ? CAMERA_FOLLOW_MARGIN : 0;
      const isOnScreen =
        this.weaponRules >= 28
          ? canStartThreat(vp, { x: e.x, halfW: enemyHalfW + inset }, worldW).allowed
          : e.x - enemyHalfW >= 0 && e.x + enemyHalfW <= WORLD_WIDTH;
      const stance = this.weaponRules>=15 && e.def.aiStyle==='soldoros_f100_boss'
        ? SOLDOROS_SWORD_STANCES[e.soldorosStanceIndex??0] : undefined;
      const slowMult =
        this.weaponRules >= 26 && hasActiveStatus(e.statuses, 'slow')
          ? SLOW_SPEED_MULTIPLIER
          : 1.0;
      const enemyImmobilized = this.weaponRules >= 26 && hasActiveStatus(e.statuses, 'immobilize');
      const swiftMult = enemyImmobilized
        ? 0
        : (e.affixes.includes('swift') ? 1.35 : 1.0) * (stance?.speedMult??1)
          * (e.duelStyle==='pressure' ? 1.25 : 1) * slowMult;

      if (e.aiState === 'idle' || e.aiState === 'approach_flank') {
        if (e.aiCooldownTicks > 0) e.aiCooldownTicks -= 1;
        const dx = p.x - e.x;
        e.facing = dx >= 0 ? 1 : -1;

        // Flanking Slot target: if token quota full, hover on upper/lower Y flank!
        const hasQuota = activeAttackers < maxTokens && isOnScreen;
        const flankOffsetY = hasQuota ? 0 : idx % 2 === 0 ? -68 : 68;
        const lightning = this.weaponRules >= 10 ? !e.duelStyle && e.def.aiStyle === 'lightning_caller'
          : this.weaponRules >= 6 && e.def.id === 'elite_thunder_kinol';
        const frost = this.weaponRules >= 10 && !e.duelStyle && e.def.aiStyle === 'frost_mage';
        const ranged = lightning ? THUNDER_CAST : frost ? FROST_LANE : undefined;
        // Q08: Under v26, Blind shrinks enemy new-target acquisition radius to 30% (already-started telegraphs unaffected).
        const enemyBlinded = this.weaponRules >= 26 && hasActiveStatus(e.statuses, 'blind');
        const blindMult = enemyBlinded ? BLIND_TARGET_RADIUS_MULT : 1.0;
        const order=captainOrder(e.def.id,(e.attackNumber??0)+1,e.hp/e.maxHp<.45);
        const shooter=order==='volley'||order==='charge'||order==='mark'||e.duelStyle==='distance' || (e.duelPlan?.id==='read' && Math.abs(dx)>125*blindMult && e.aiCooldownTicks<=0);
        const inCastingRange = isOnScreen && (ranged ? Math.abs(dx)<=ranged.reachX*blindMult && Math.abs(p.y-e.y)<=ranged.reachY*blindMult :
          shooter && Math.abs(dx)<=380*blindMult && Math.abs(p.y-e.y)<=35*blindMult && (Math.abs(dx)>=155*blindMult || e.aiCooldownTicks<=0));
        const baseAimDist = ranged || shooter ? 285 : hasQuota ? 92 : 145;
        const aimX = p.x - e.facing * (enemyBlinded ? baseAimDist * blindMult : baseAimDist);
        const desiredX =
          this.weaponRules >= 28
            ? clamp(
                aimX,
                // Aim past the visibility threshold. Otherwise a fractional
                // stride can alternate between flanking and attacking forever.
                Math.max(enemyHalfW, WALKABLE_X_MIN, vp.left + enemyHalfW + inset + 8),
                Math.min(worldW - enemyHalfW, walkXMax, vp.right - enemyHalfW - inset - 8),
              )
            : this.weaponRules >= 15
              ? clamp(aimX, Math.max(enemyHalfW, WALKABLE_X_MIN), Math.min(WORLD_WIDTH - enemyHalfW, WALKABLE_X_MAX))
              : aimX;
        const desiredY = clamp(p.y + flankOffsetY, WALKABLE_Y_MIN + 18, WALKABLE_Y_MAX - 18);

        const distX = desiredX - e.x;
        const distY = desiredY - e.y;
        const blindOutOfRange =
          enemyBlinded &&
          (ranged || shooter
            ? !inCastingRange
            : Math.abs(dx) > (92 + 22) * blindMult || Math.abs(p.y - e.y) > 18 * blindMult);
        if (
          blindOutOfRange ||
          (!inCastingRange && (Math.abs(distX) > 22 * blindMult || Math.abs(distY) > 18 * blindMult || (!isOnScreen && this.weaponRules>=15)))
        ) {
          e.aiState = 'approach_flank';
          if (e.kickDraw?.tick === this.tick && !e.kickDraw.resisted) continue;
          e.x = clamp(
            e.x + Math.sign(distX) * e.def.moveSpeedX * swiftMult * FIXED_DT,
            WALKABLE_X_MIN,
            walkXMax,
          );
          e.y = clamp(
            e.y + Math.sign(distY) * e.def.moveSpeedY * swiftMult * FIXED_DT,
            WALKABLE_Y_MIN,
            WALKABLE_Y_MAX,
          );
        } else if (hasQuota && e.aiCooldownTicks <= 0) {
          if (this.weaponRules >= 28) {
            const seat = this.threatLedger.tryReserve({
              sourceUid: e.uid,
              attackCycle: ++this.attackCycleCounter,
              kind: 'enemy_attack',
              tick: this.tick,
              maxSeats: maxTokens,
              viewport: vp,
              body: { x: e.x, halfW: enemyHalfW },
              worldWidth: worldW,
              recordTrace: this.recordThreatTrace,
            });
            if (seat.granted) {
              this.startEnemyWindup(e, lightning, frost);
              activeAttackers = this.threatLedger.activeCount();
            } else {
              e.aiState = 'approach_flank';
            }
          } else {
            this.startEnemyWindup(e, lightning, frost);
            activeAttackers += 1;
          }
        } else if (inCastingRange) {
          e.aiState = 'idle';
        }
      } else if (e.aiState === 'windup') {
        // C1-03: Leaving logical viewport during telegraph cancels windup and releases threat seat!
        if (this.weaponRules >= 28 && !isOnScreen) {
          e.aiState = 'approach_flank';
          e.aiTick = 0;
          e.thunderCast = undefined;
          e.frostLane = undefined;
          e.lockPoint = undefined;
          e.chainBeat = undefined;
          e.dashOrigin = e.dashEnd = undefined;
          e.aiSlowedWindup = false;
          this.threatLedger.releaseBySource(e.uid, 'enemy_attack');
          activeAttackers = this.threatLedger.activeCount();
          continue;
        }
        e.aiTick += 1;
        const cast = e.thunderCast;
        if (cast && !cast.locked) {
          cast.x = p.x;
          cast.y = p.y;
          if (e.aiTick >= THUNDER_CAST.trackingTicks) {
            cast.locked = true;
            this.events.push({type:'thunder_locked', tick:this.tick, targetUid:e.uid, x:cast.x, y:cast.y});
          }
        }
        if (e.aiTick >= this.windupDuration(e)) {
          if(e.overloadHits!==undefined && this.breakerReady && (this.weaponRules<20 ||
              aabbOverlap3D(this.attackBox(e),buildPlayerHurtbox(p)))) {
            this.cutOverload(e,true);
            continue;
          }
          e.aiState = 'active_attack';
          e.aiTick = 0;
        }
      } else if (e.aiState === 'active_attack') {
        e.aiTick += 1;
        if(e.dashOrigin!==undefined&&e.dashEnd!==undefined){
          e.x=e.dashOrigin+(e.dashEnd-e.dashOrigin)*Math.min(1,e.aiTick/9);
        }
        // Lightning releases once. Walking into its fading picture cannot hurt the player.
        const spentCast = (e.aiMoveIcon === 'lightning' && !e.thunderCast) ||
          (e.aiMoveIcon === 'frost' && !e.frostLane);
        if (!spentCast) {
          const cast = e.thunderCast;
          const lane = e.frostLane;
          const box = this.attackBox(e);
          e.activeHitboxes.push(box);
          if (!e.aiHitLanded && p.invulnTicks <= 0 && p.state !== 'quick_rebound') {
            const hurt = buildPlayerHurtbox(p);
            if (cast ? thunderHits(cast, box, hurt) : aabbOverlap3D(box, hurt)) {
              e.aiHitLanded = true;
              const isCharge = e.dashOrigin !== undefined && e.dashEnd !== undefined;
              const shape: DeathRecapAttackShape = cast
                ? 'ellipse'
                : lane
                  ? 'lane'
                  : isCharge
                    ? 'charge'
                    : e.aiMoveShape === 'ring'
                      ? 'ring'
                      : 'rect';
              const telegraphBox = isCharge
                ? enemyAttackBox(
                    { ...e, x: (e.dashOrigin! + e.dashEnd!) / 2 },
                    'rect',
                    0,
                    49 + Math.abs(e.dashEnd! - e.dashOrigin!) * 0.5,
                    42,
                    115
                  )
                : undefined;
              const geometry: DeathRecapGeometrySnapshot = {
                tick: this.tick,
                shape,
                facing: e.facing,
                attackerPos: { x: e.x, y: e.y, z: e.z },
                attackBox: { ...box },
                ...(telegraphBox ? { telegraphBox: { ...telegraphBox } } : {}),
                ...(cast
                  ? {
                      ellipse: {
                        cx: cast.x,
                        cy: cast.y,
                        rx: THUNDER_CAST.halfW,
                        ry: THUNDER_CAST.halfY,
                      },
                    }
                  : {}),
                playerPos: { x: p.x, y: p.y, z: p.z },
                playerHurtbox: { ...hurt },
                ...(this.weaponRules >= 28 ? { viewportLeft: vp.left, worldWidth: worldW } : {}),
              };
              this.damagePlayerFromEnemy(e, geometry);
            }
          }
          if (cast) {
            this.events.push({ type:'thunder_strike', tick:this.tick, targetUid:e.uid,
              x:cast.x, y:cast.y, playerHit:e.aiHitLanded });
            e.thunderCast = undefined;
          } else if (e.frostLane) {
            this.events.push({ type: 'frost_strike', tick: this.tick, targetUid:e.uid,
              attackBounds: box, facing: e.facing, playerHit:e.aiHitLanded });
            e.frostLane = undefined;
          }
        }

        if (e.aiTick >= 9) {
          if(this.mirrorChallenge&&!e.aiHitLanded)this.mirrorChallenge.answered=true;
          e.aiState = 'recover';
          e.aiTick = 0;
          if (this.weaponRules >= 28) {
            this.threatLedger.releaseBySource(e.uid, 'enemy_attack');
            activeAttackers = this.threatLedger.activeCount();
          }
        }
      } else if (e.aiState === 'recover') {
        e.aiTick += 1;
        if(e.chainBeat && e.chainBeat<(e.followups??3) && e.aiTick>=14 && isOnScreen && activeAttackers<maxTokens){
          if (this.weaponRules >= 28) {
            const seat = this.threatLedger.tryReserve({
              sourceUid: e.uid,
              attackCycle: ++this.attackCycleCounter,
              kind: 'enemy_attack',
              tick: this.tick,
              maxSeats: maxTokens,
              viewport: vp,
              body: { x: e.x, halfW: enemyHalfW },
              worldWidth: worldW,
              recordTrace: this.recordThreatTrace,
            });
            if (!seat.granted) continue;
            activeAttackers = this.threatLedger.activeCount();
          } else {
            activeAttackers++;
          }
          e.facing=p.x>=e.x?1:-1;
          this.startEnemyWindup(e,false,false,e.chainBeat+1);
          continue;
        }
        const baseRecovery=e.duelPlan?.recovery ?? (this.weaponRules>=15 && e.def.id==='boss_shadow_kage' ? 90 : 34);
        const recovery =
          this.weaponRules >= 26 && e.aiSlowedWindup
            ? applySlowToScalableTicks(baseRecovery, true)
            : baseRecovery;
        if (e.aiTick >= recovery) {
          e.aiState = 'idle';
          e.aiSlowedWindup = false;
          e.aiCooldownTicks = e.duelStyle==='pressure' ? 45 : e.duelStyle==='reversal' ? 62 :
            e.def.tier === 'boss' ? 70 : 95;
          if (this.weaponRules>=32 && this.dungeon.challenge)
            e.aiCooldownTicks=Math.round(e.aiCooldownTicks*challengePressure(this.dungeon.challenge).opening);
          else if (this.weaponRules>=30 && this.dungeon.legacyRooms)
            e.aiCooldownTicks=Math.round(e.aiCooldownTicks*campaignPressure(this.dungeon,this.difficulty,e.def.tier,this.weaponRules).opening);
        }
      }
    }
  }

  private lanternWarning(e:DungeonEnemyInstance) {
    return this.weaponRules>=19 && this.dungeon.id==='lorien_deep' && this.routeBonus==='camp' &&
      e.def.id===this.dungeon.bossId && e.attackNumber===1;
  }

  private windupDuration(e:DungeonEnemyInstance) {
    const scout = e.def.id===this.dungeon.bossId && this.routeBonus==='scout' ? 12 : 0;
    const lantern=this.lanternWarning(e)?24:0;
    if(e.telegraphTicks) return e.telegraphTicks + (this.assistActive?15:0) + scout + lantern;
    if (e.chainBeat && e.chainBeat > 1) {
      const followup = this.weaponRules >= 15 ? 36 : e.def.aiStyle === 'borodin_king_boss' ? 32 : 28;
      return followup + (this.assistActive ? 15 : 0) + scout;
    }
    const duration = e.thunderCast ? THUNDER_CAST.trackingTicks + THUNDER_CAST.lockedTicks
      : e.frostLane ? FROST_LANE.windupTicks : e.def.aiStyle==='binoche_boss' && e.flameShieldActive?72:44;
    const total = duration + (this.assistActive ? 15 : 0) + scout + lantern;
    return this.weaponRules >= 26 && e.aiSlowedWindup ? applySlowToScalableTicks(total, true) : total;
  }

  private attackBox(e:DungeonEnemyInstance) {
    if(e.dashOrigin!==undefined&&e.dashEnd!==undefined){
      if(e.aiState==='active_attack'&&e.aiTick>0){
        const prev=e.dashOrigin+(e.dashEnd-e.dashOrigin)*(e.aiTick-1)/9;
        return enemyAttackBox({...e,x:(prev+e.x)/2},'rect',0,49+Math.abs(e.x-prev)*.5,42,115);
      }
      return enemyAttackBox({...e,x:(e.dashOrigin+e.dashEnd)/2},'rect',0,49+Math.abs(e.dashEnd-e.dashOrigin)*.5,42,115);
    }
    if(e.lockPoint) return enemyAttackBox({...e,...e.lockPoint},e.aiMoveShape,0,e.aiMoveHalfW,e.aiMoveHalfY,e.aiMoveZMax);
    if (e.thunderCast) return thunderColumn(e.thunderCast);
    if (e.frostLane) return e.frostLane.bounds;
    return enemyAttackBox(e,e.aiMoveShape,e.aiMoveOffsetX,e.aiMoveHalfW,e.aiMoveHalfY,e.aiMoveZMax);
  }

  private syncEnemyWarnings() {
    this.telegraphs=[];
    for(const e of this.enemies){
      if ((e.thunderCast || e.frostLane) && this.status !== 'playing') {
        e.aiCooldownTicks = e.frostLane ? FROST_LANE.interruptRecovery : THUNDER_CAST.interruptRecovery;
        e.thunderCast = undefined;
        e.frostLane = undefined;
        e.aiState = 'idle';
        continue;
      }
      const primed=e.aiState==='active_attack' && e.aiTick===0;
      if((e.aiState!=='windup' && !primed)||e.state==='groggy'||e.state==='downed'||e.state==='airborne'||e.state==='hitstun')continue;
      const tell = attackTell(this.attackBox(e),e.uid,e.aiMoveShape,e.aiMoveIcon,e.aiMoveLabel,
        primed?1:e.aiTick/this.windupDuration(e),e.facing);
      if (e.thunderCast) {
        const locked = e.thunderCast.locked;
        tell.lightningPhase = locked ? 'locked' : 'tracking';
        tell.progress = primed ? 1 : locked
          ? (e.aiTick - THUNDER_CAST.trackingTicks) / (this.windupDuration(e) - THUNDER_CAST.trackingTicks)
          : e.aiTick / THUNDER_CAST.trackingTicks;
        tell.label = locked ? '落点已锁' : '引雷';
      }
      this.telegraphs.push(tell);
    }
  }

  private startEnemyWindup(e: DungeonEnemyInstance, lightning: boolean, frost: boolean,beat=1): void {
    e.aiState = 'windup';
    e.chainBeat=undefined;
    e.dashOrigin=e.dashEnd=undefined;
    e.aiTick = 0;
    e.aiHitLanded = false;
    // V34 (D4): Single combat RNG whiff roll per attack decision when enemy is confused (0 PRNG if not confused!)
    e.aiConfusedWhiff =
      this.weaponRules >= 34
        ? rollConfusedEnemyWhiffV34(hasActiveStatus(e.statuses, 'confusion'), this.rng.combat)
        : false;
    e.aiMoveLabel = e.def.signatureMoveLabel;

    if (lightning) {
      e.thunderCast = {x:this.player.x, y:this.player.y, locked:false, hpAfterStatuses:e.hp};
      e.aiMoveShape = 'ring';
      e.aiMoveIcon = 'lightning';
      e.aiMoveLabel = '引雷落印';
      e.aiMoveHalfW = THUNDER_CAST.halfW;
      e.aiMoveHalfY = THUNDER_CAST.halfY;
      e.aiMoveOffsetX = 0;
      e.aiMoveZMax = THUNDER_CAST.height;
    } else if (frost) {
      e.frostLane = layFrostLane(e.x,e.y,e.facing,e.hp,this.roomGeometry.worldWidth);
      e.aiMoveShape = 'rect';
      e.aiMoveIcon = 'frost';
      e.aiMoveLabel = '地面霜线';
      e.aiMoveOffsetX = FROST_LANE.reachX / 2;
      e.aiMoveHalfW = FROST_LANE.reachX / 2;
      e.aiMoveHalfY = FROST_LANE.reachY;
      e.aiMoveZMax = FROST_LANE.height;
    } else if (e.def.aiStyle === 'binoche_boss' && e.flameShieldActive) {
      e.aiMoveShape = 'ring';
      e.aiMoveIcon = 'shockwave';
      e.aiMoveHalfW = 240;
      e.aiMoveHalfY = 115;
      e.aiMoveOffsetX = 0;
      e.aiMoveZMax = 120;
    } else if (e.def.aiStyle === 'borodin_king_boss') {
      e.aiMoveLabel = '三连震地 · 分别起跳';
      if(this.weaponRules>=13){
        e.chainBeat=beat;
        e.aiMoveLabel='震地 '+beat+'/3 · 起跳规避';
      }
      e.aiMoveShape = 'ring';
      e.aiMoveIcon = 'shockwave';
      e.aiMoveHalfW = e.chainBeat?300+beat*80:540;
      e.aiMoveHalfY = 180;
      e.aiMoveOffsetX = 0;
      e.aiMoveZMax = 18; // Jumpable / Quick-Reboundable!
    } else if (e.def.aiStyle === 'skasa_dragon_boss') {
      const isBreath = e.hp / e.maxHp <= 0.55;
      e.aiMoveLabel = isBreath ? '极寒龙息冰刺 · 绕到背后' : '冰龙拍地极寒震波 (起跳躲避!)';
      e.aiMoveShape = 'ring';
      e.aiMoveIcon = 'shockwave';
      e.aiMoveHalfW = isBreath ? 420 : 290;
      e.aiMoveHalfY = 145;
      e.aiMoveOffsetX = 0;
      e.aiMoveZMax = isBreath ? 120 : 18;
    } else if (e.def.aiStyle === 'lotus_apostle_boss') {
      e.aiMoveLabel = '紫环精神支配波 (起跳规避!)';
      e.aiMoveShape = 'ring';
      e.aiMoveIcon = 'shockwave';
      e.aiMoveHalfW = 360;
      e.aiMoveHalfY = 140;
      e.aiMoveOffsetX = 0;
      e.aiMoveZMax = 20;
    } else if (e.def.aiStyle === 'sieghart_boss') {
      e.aiMoveShape = 'rect';
      e.aiMoveIcon = 'spear';
      e.aiMoveHalfW = 280;
      e.aiMoveHalfY = 38;
      e.aiMoveOffsetX = 160;
      e.aiMoveZMax = 110;
    } else if (e.def.aiStyle === 'headless_knight_boss') {
      e.aiMoveLabel = '三往返铁骑冲锋 (抓技扯下马破韧!)';
      if(this.weaponRules>=13){
        e.chainBeat=beat;
        e.aiMoveLabel='铁骑 '+beat+'/3 · 纵向避让或抓取';
        e.dashOrigin=e.x;
        e.dashEnd=clamp(e.x+e.facing*468,WALKABLE_X_MIN,this.roomGeometry.walkXMax);
      }
      e.aiMoveShape = 'rect';
      e.aiMoveIcon = 'spear';
      e.aiMoveHalfW = 220;
      e.aiMoveHalfY = 48;
      e.aiMoveOffsetX = 120;
      e.aiMoveZMax = 115;
    } else if (e.def.aiStyle === 'shadow_kage_boss') {
      // Smoke blink right behind player's back before vertical slash!
      e.x = clamp(this.player.x - this.player.facing * 95, WALKABLE_X_MIN + 40, this.roomGeometry.walkXMax - 40);
      e.y = this.player.y;
      e.facing = this.player.x >= e.x ? 1 : -1;
      e.aiMoveLabel = '黑烟瞬移一刀斩 (Y轴急跑躲避!)';
      e.aiMoveShape = 'rect';
      e.aiMoveIcon = 'slash';
      e.aiMoveHalfW = 120;
      e.aiMoveHalfY = 34;
      e.aiMoveOffsetX = 95;
      e.aiMoveZMax = 115;
    } else if (e.def.aiStyle === 'tau_king_boss' || e.def.aiStyle === 'mecha_tau_boss') {
      e.aiMoveShape = 'ring';
      e.aiMoveIcon = 'shockwave';
      e.aiMoveHalfW = 260;
      e.aiMoveHalfY = 120;
      e.aiMoveOffsetX = 0;
      e.aiMoveZMax = 18; // Jumpable shockwave!
    } else if (e.def.aiStyle === 'melee_low_sweep') {
      e.aiMoveShape = 'rect';
      e.aiMoveIcon = 'spear';
      e.aiMoveHalfW = 72;
      e.aiMoveHalfY = 26;
      e.aiMoveOffsetX = 76;
      e.aiMoveZMax = 16; // Jumpable low spear!
    } else {
      e.aiMoveShape = 'rect';
      e.aiMoveIcon = e.def.tier === 'boss' ? 'fist' : 'slash';
      e.aiMoveHalfW = 92;
      e.aiMoveHalfY = 42;
      e.aiMoveOffsetX = 88;
      e.aiMoveZMax = 110;
    }

    if (this.weaponRules>=15 && !lightning && !frost) planEncounter(e,this.player,beat,
      this.weaponRules>=18 && this.dungeon.id==='ps_grandine',
      this.roomGeometry.walkXMax,
      this.roomGeometry.worldWidth);

    if(this.weaponRules>=20 && e.overloadHits===0){
      e.overloadLastCast=undefined;
      e.aiMoveLabel='过载 · 两次出招命中或离开横线';
    }
    if(this.lanternWarning(e)) e.aiMoveLabel='灯火示警 · '+e.aiMoveLabel;
    // F04: Snapshot Slow (0.65x) attack timing at windup start for normal scalable attacks
    // (excludes fixed ranged/boss/overload/charge/chain mechanics; already-emitted telegraphs never shorten mid-cast).
    const isFixedMechanic =
      lightning ||
      frost ||
      e.def.tier === 'boss' ||
      e.overloadHits !== undefined ||
      e.dashOrigin !== undefined ||
      e.chainBeat !== undefined ||
      Boolean(e.telegraphTicks);
    e.aiSlowedWindup =
      this.weaponRules >= 26 && !isFixedMechanic && hasActiveStatus(e.statuses, 'slow');
    // P0-11 / B08 Gate 6 3-Channel Accessibility: Every enemy attack windup emits an independent audio/visual cue event!
    this.events.push({
      tick: this.tick,
      type: 'boss_cue',
      text: `windup:${e.def.id}:${e.aiMoveShape}:${e.aiMoveLabel}`,
      targetUid: e.uid,
      x: e.x,
      y: e.y,
      z: 0,
    });
  }

  private interruptRangedCast(e: DungeonEnemyInstance): void {
    const cast = e.thunderCast, lane = e.frostLane;
    if (!cast && !lane) return;
    e.thunderCast = undefined;
    e.frostLane = undefined;
    e.thunderInterruptedAt = this.tick;
    e.aiState = 'idle';
    e.aiTick = 0;
    e.aiCooldownTicks = lane ? FROST_LANE.interruptRecovery : THUNDER_CAST.interruptRecovery;
    this.events.push({type:lane ? 'frost_interrupted' : 'thunder_interrupted', tick:this.tick, targetUid:e.uid,
      x:cast?.x ?? e.x, y:cast?.y ?? e.y, castOrigin:{x:e.x, y:e.y, z:e.z + e.def.hurtboxHeight * .8}});
    if (e.hp > 0) this.pushFloat(e.x, e.y, e.z + e.def.hurtboxHeight + 18, 0, 'status', '施法打断');
  }

  private damagePlayerFromEnemy(
    e: DungeonEnemyInstance,
    geometry?: DeathRecapGeometrySnapshot,
    isGrab = false
  ): void {
    const p = this.player;
    if(this.technique.redirected(e)){
      const ally=this.enemies.filter(a=>a!==e&&a.hp>0&&a.invulnTicks<=0&&!a.agnesEyeOpen&&!a.matekaShieldActive&&
        !a.spinDeflectActive&&!a.reflectMode&&Math.hypot(a.x-e.x,a.y-e.y)<235)
        .sort((a,b)=>Math.hypot(a.x-e.x,a.y-e.y)-Math.hypot(b.x-e.x,b.y-e.y))[0];
      if(ally)this.technique.redirect(this.tick,e,ally,e.atkPower);
      return;
    }
    if(this.technique.taunted(e)&&this.rng.combat.chance(.2))return;
    // V34 (D4): Confused enemy 35% attack whiff resolved on windup start
    if (this.weaponRules >= 34 && e.aiConfusedWhiff) {
      e.aiConfusedWhiff = false;
      this.pushFloat(p.x, p.y, 102, 0, 'status', '闪避 (敌混乱)');
      return;
    }
    // B2-07: Blinded enemy rolls -25 pct pts miss BEFORE player damage & status!
    if (this.weaponRules >= 26 && hasActiveStatus(e.statuses, 'blind')) {
      if (!rollBlindHitCheck(true, this.rng.combat)) {
        this.pushFloat(p.x, p.y, 102, 0, 'status', '闪避 (敌失明)');
        return;
      }
    }
    const indomitableCastSaV36 =
      this.weaponRules >= 36 &&
      !isGrab &&
      p.buffs.some((b) => b.id === 'buff_univ_indomitable_spirit' && b.remainingTicks > 0) &&
      p.state === 'skill' &&
      (p.activeSkill?.scalingMode === 'cast_speed' ||
        Boolean(p.activeSkill?.formSpec?.charge) ||
        this.skillPrimitives.getActiveChargeRatio() > 0);
    const iceCover=this.weaponRules>=36 && !isGrab && this.skillPrimitives.insideIceWall(p.x,p.y);
    const isSuperArmored =
      iceCover || this.primitiveSuperArmorActive ||
      (this.weaponRules >= 35 && this.tick < this.v35SuperArmorUntilTick) ||
      (this.weaponRules >= 36 && !isGrab && this.transformBar.grantsSuperArmor(p.buffs, this.weaponRules)) ||
      (this.weaponRules >= 36 && !isGrab && this.playerShieldHp > 0 && this.playerShieldTicks > 0 && this.playerShieldGrantsSuperArmor) ||
      indomitableCastSaV36 ||
      (this.weaponRules >= 36 &&
        !isGrab &&
        p.buffs.some((b) => b.id === 'buff_power_fist' && b.remainingTicks > 0) &&
        (!this.isArenaMatch || this.tick < this.stPowerFistArmorUntilTick)) ||
      this.superArmorPotionTicks > 0 ||
      (this.technique.enabled?guardFrame(p):p.state === 'skill' &&
        p.activeSkill?.timeline.superArmorTicks !== null &&
        p.activeSkill?.timeline.superArmorTicks !== undefined);

    const scale=this.weaponRules>=15 && e.def.aiStyle==='soldoros_f100_boss'
      ? SOLDOROS_SWORD_STANCES[e.soldorosStanceIndex??0].atkMult : 1;
    // Use the same attack families as the visible telegraphs. Scripted reflects bypass both.
    const spell=e.aiMoveIcon==='lightning'||e.aiMoveIcon==='frost'||e.aiMoveIcon==='shockwave';
    const masteryDef = this.getArmorMastery();
    const eqDefV26 = this.weaponRules >= 26 ? this.getEquipmentEffects() : null;
    const rawDefense = spell ? this.gearBonus.magical : this.gearBonus.physical;
    const playerPreStatus = this.weaponRules >= 26 && p.statuses ? readPreHitStatusSnapshot(p.statuses) : null;
    const enemyCursedMult = this.weaponRules >= 26 && hasActiveStatus(e.statuses, 'curse') ? 0.8 : 1.0;
    const clubVitSprBonus = this.weaponRules >= 29 && !this.isArenaMatch ? this.clubFourStatBonus : 0;
    const defProjected =
      this.weaponRules >= 26
        ? projectStatsWithCurseAndAura({
            baseStr: 0,
            baseInt: 0,
            baseDefense: rawDefense,
            auraVitSprBonus: (eqDefV26?.tacticalAuraVitSprBonus ?? 0) + clubVitSprBonus,
            isCursed: Boolean(playerPreStatus?.isCursed),
          })
        : null;
    const defense = defProjected
      ? defProjected.defense
      : playerPreStatus?.isCursed
        ? Math.floor(rawDefense * 0.8)
        : rawDefense;
    if (this.weaponRules >= 27 && this.professionActions.tryConsumeDivineGrace(this.tick)) {
      this.pushFloat(p.x, p.y, 114, 0, 'poise_break', '圣佑护盾 · 抵挡直击!');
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
      this.pushFloat(p.x, p.y, p.height + 12, 0, 'status', '摆动闪避!');
      return;
    }
    const masteryPhysDrRatio = !spell && masteryDef ? masteryDef.physDamageReductionPct / 100 : 0;
    const vitSprDrRatio = defProjected ? defProjected.vitSprDefenseReductionPct / 100 : 0;
    const hasActiveG2Drone =
      this.weaponRules >= 27 &&
      this.weaponRules < 36 &&
      this.summonedRobots.some((b) => b.kind === 'g_series_drone' && b.droneForm === 2 && b.remainingTicks > 0);
    const profDrRatio =
      this.weaponRules >= 27 ? this.professionActions.getPlayerDamageReductionRatio(this.tick, hasActiveG2Drone) : 0;
    const auraDrRatio =
      this.weaponRules >= 36
        ? this.skillPrimitives.collectActiveAuraMods(p.x, p.y, e.x, e.y).drRatio +
          (p.buffs.some((b) => b.id === 'buff_ek_nature_guardian' && b.remainingTicks > 0) ? 0.2 : 0)
        : 0;
    const combinedDirectDr =
      this.weaponRules >= 26
        ? Math.min(0.85, defense / 1000 + masteryPhysDrRatio + vitSprDrRatio + profDrRatio + auraDrRatio + (iceCover?.25:0))
        : defense / 1000;
    let rawDmg =
      e.atkPower *
      enemyCursedMult *
      scale *
      (1 - this.specialBonuses.guard / 100) *
      (1 - combinedDirectDr);
    // R10: Apply live Companion Tactical Wheel Shield (25% DR) when active under v28+!
    const wheelShieldDr = this.weaponRules >= 28 ? this.tacticalWheel.getShieldDamageReductionRatio(this.tick) : 0;
    if (wheelShieldDr > 0) {
      rawDmg *= 1 - wheelShieldDr;
    }
    // WS-4 §2.3: Elven Unicorn mount 35% incoming damage share/reduction!
    const transformDrV36 =
      this.weaponRules >= 36 ? this.transformBar.getDamageReductionRatio(p.buffs, this.weaponRules) : 0;
    if (transformDrV36 > 0) {
      rawDmg *= 1 - transformDrV36;
    }
    // WS-5A §3.2: Tactical cadence G buff damage reduction (rules >= 36 only)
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
    if (buffDrV36 > 0) {
      rawDmg *= 1 - buffDrV36;
    }
    // B2-09 / B1-01/05: Player sleep first-hit (1.5 * 1.30) and petrify physical-only (0.75)
    if (playerPreStatus?.isPetrified && !spell) {
      rawDmg *= 0.75;
    }
    if (playerPreStatus?.isSleeping) {
      rawDmg *= 1.5 * 1.3;
    }
    const direct = Math.max(1, Math.round(rawDmg));
    if (this.weaponRules >= 36 && this.profile.jobId === 'nen_master' &&
        this.skillPrimitives.absorbUltimateGuard(this.buildSkillPrimitiveAdapter(),direct)) return;
    const dmg = this.technique.damageTaken(p,direct);
    if(!dmg)return;

    // V34 (WS-B B2): Ground Guard & Perfect Parry (frontal, non-grab, direct hits ONLY)
    if (
      this.weaponRules >= 34 &&
      p.state === 'guard' &&
      !isGrab &&
      !isBackAttackHit(e.x, p.x, p.facing)
    ) {
      const guardTickNow = p.guardTicks ?? 1;
      const buildGuardRecap = (): Omit<DeathRecapInfo, 'roomCoord' | 'revivesRemaining'> => ({
        attackerName: e.def.name,
        moveLabel: e.aiMoveLabel,
        lowAttack: e.aiMoveZMax <= 20,
        counterplayTip: '格挡减伤但仍承受部分直伤，低血量时优先 Y 轴规避或受身。',
        ...(geometry ? { geometry } : {}),
      });
      if (guardTickNow <= GUARD_PARRY_WINDOW_TICKS_V34) {
        const parryDmg = Math.max(1, Math.round(dmg * GUARD_PARRY_DAMAGE_MULT_V34));
        const postMechParry = this.applyMountedAt5tAbsorption(parryDmg);
        if (postMechParry > 0) p.hp = Math.max(0, p.hp - postMechParry);
        p.hitstopTicks = Math.max(p.hitstopTicks, GUARD_PARRY_HITSTOP_TICKS_V34);
        e.hitstopTicks = Math.max(e.hitstopTicks, GUARD_PARRY_HITSTOP_TICKS_V34);
        p.lastParryTick = this.tick;
        p.state = 'idle';
        p.guardTicks = 0;
        p.guardRecoveryTicks = 0;
        p.guardRequiresRelease = true;

        const tOut = applyToughnessDamage(e.toughness, {
          basePoiseDamage: GUARD_PARRY_TOUGHNESS_CHIP_V34,
          weaponPoiseFactor: 1,
          isGrabCannon: false,
          isCounter: false,
        });
        if (tOut.triggeredBreak) {
          this.cancelBerserkPush(e.uid);
          this.cancelEnemyAffixHazardsV26(e.uid);
          e.state = 'groggy';
          e.aiState = 'idle';
          this.groggyBreaks += 1;
          this.events.push({
            tick: this.tick,
            type: 'groggy_break',
            targetUid: e.uid,
            x: e.x,
            y: e.y,
            z: e.z + 60,
          });
        } else if (!e.def.anchored && e.state !== 'groggy') {
          e.state = 'hitstun';
          e.hitstunTicks = Math.max(e.hitstunTicks, GUARD_PARRY_STAGGER_TICKS_V34);
          e.aiState = 'idle';
          e.activeHitboxes = [];
          if (this.weaponRules >= 28) {
            this.threatLedger.releaseBySource(e.uid, 'enemy_attack');
          }
        }

        // Profession linkages on Perfect Parry (Asura / Weapon Master / Elven Knight)
        if (this.profile.jobId === 'asura') {
          this.discipline.seals = Math.min(5, this.discipline.seals + 1);
          this.professionActions.state.asuraFrustrationWindowUntil =
            this.tick + GUARD_PARRY_HITSTOP_TICKS_V34 + 10;
        } else if (this.profile.jobId === 'weapon_master') {
          this.professionActions.state.wmFlowEntryFrom = this.tick + 1;
          this.professionActions.state.wmFlowEntryUntil =
            this.tick + GUARD_PARRY_HITSTOP_TICKS_V34 + 14;
          p.parryCounterUntilTick = this.tick + GUARD_PARRY_HITSTOP_TICKS_V34 + 30;
        } else if (this.profile.jobId === 'elven_knight') {
          p.parryCounterUntilTick = this.tick + GUARD_PARRY_HITSTOP_TICKS_V34 + 60;
        }

        this.pushFloat(p.x, p.y, 114, parryDmg, 'poise_break', '完美招架!');
        this.events.push({
          tick: this.tick,
          type: 'parry_success',
          targetUid: e.uid,
          value: parryDmg,
          text: '完美招架!',
          x: p.x,
          y: p.y,
          z: 54,
        });
        if (p.hp <= 0) {
          this.resolvePlayerLethalV26(buildGuardRecap());
        }
        return;
      }

      // Normal Guard Block (tick > 8): V34 30% direct damage; V36 scales via univ_guard (70%->85% DR => 0.30->0.15 taken!)
      const guardTakenMult =
        this.weaponRules >= 36
          ? computeUniversalRuntimeBonusesV36(this.getUniversalSpBucketV36(), this.weaponRules)
              .guardDamageTakenMult
          : GUARD_BLOCK_DAMAGE_MULT_V34;
      const blockDmg = Math.max(1, Math.round(dmg * guardTakenMult));
      const postMechBlock = this.applyMountedAt5tAbsorption(blockDmg);
      if (postMechBlock > 0) p.hp = Math.max(0, p.hp - postMechBlock);
      p.x = clamp(p.x - p.facing * GUARD_BLOCK_PUSH_PX_V34, WALKABLE_X_MIN, this.roomGeometry.walkXMax);
      p.guardBlockStunTicks = GUARD_BLOCK_STUN_TICKS_V34;
      this.pushFloat(p.x, p.y, 106, blockDmg, 'status', '格挡');
      this.events.push({
        tick: this.tick,
        type: 'guard_block',
        targetUid: e.uid,
        value: blockDmg,
        text: '格挡成功',
        x: p.x,
        y: p.y,
        z: 48,
      });
      if (p.hp <= 0) {
        this.resolvePlayerLethalV26(buildGuardRecap());
      }
      return;
    }
    if (playerPreStatus?.isSleeping && p.statuses) {
      consumeSleepOnDirectHit(p.statuses);
      this.playerCcImmunityUntil.sleep = this.tick + PLAYER_CC_IMMUNITY_TICKS;
    }
    if (this.weaponRules>=15 && this.weaponRules<34 && e.def.id==='boss_ghoul_guis' && e.aiMoveZMax>22) {
      this.trapped={ticks:96,edges:0,last:0};
    }
    const playerHpBefore = p.hp;
    const postMechDmg = this.applyV36PlayerShieldAbsorption(this.applyMountedAt5tAbsorption(dmg));
    if (postMechDmg > 0) {
      p.hp = Math.max(0, p.hp - postMechDmg);
    }
    const actualPlayerHpLost = Math.max(0, playerHpBefore - p.hp);
    this.hitsTaken += 1;
    this.screenShakeTicks = 7;
    this.screenShakeIntensity = 5;
    this.pushFloat(p.x, p.y, 102, dmg, 'status', isSuperArmored ? '霸体' : undefined);

    const buildDirectHitRecap = (): Omit<DeathRecapInfo, 'roomCoord' | 'revivesRemaining'> => ({
      attackerName: e.def.name,
      moveLabel: e.aiMoveLabel,
      lowAttack: e.aiMoveZMax <= 20,
      counterplayTip:
        e.overloadHits !== undefined
          ? '向上或向下离开过载横线，或在蓄势时让两次出招分别命中。先清备用机房可抵消一次过载。'
          : e.def.id === 'boss_borodin'
            ? '三次震地要分别起跳。倒地后可按住跳跃键受身，最多保护 1.5 秒，留意最后一击。'
            : e.aiMoveIcon === 'lightning'
              ? '落点锁定后横移或侧移出圈。雷落下前命中施法者也能打断。'
              : e.aiMoveZMax <= 20
                ? '看准地面预警提前起跳。倒地后半秒内按住跳跃键可受身，最多保护 1.5 秒。'
                : '提示：观察红框预警向 Y 轴上下错位走位，或在首领蓄力前摇出招触发【破招 ×1.25】打断并大幅削韧！',
      ...(geometry ? { geometry } : {}),
    });

    if (p.hp <= 0) {
      this.resolvePlayerLethalV26(buildDirectHitRecap());
      return;
    }

    // Q04: Player Electrocution bonus damage triggers on subsequent confirmed direct hits
    // strictly BEFORE applying any new status from this same hit (never self-triggers!).
    if (this.weaponRules >= 26 && p.hp > 0 && p.statuses) {
      const elecInst = p.statuses.find((s) => s.type === 'electrocution' && s.remainingTriggers > 0);
      const elecSource = elecInst?.sourceLabel;
      const elecInflicted = elecInst?.inflictedTick;
      const elecDmg = triggerElectrocutionOnHit(p.statuses);
      if (elecDmg > 0) {
        p.hp = Math.max(0, p.hp - elecDmg);
        this.pushFloat(p.x, p.y, 108, elecDmg, 'status', '感电', undefined, undefined, {
          source: 'status',
          targetUid: 0,
          statusType: 'electrocution',
        });
        if (p.hp <= 0) {
          this.resolvePlayerLethalV26({
            attackerName: elecSource ?? e.def.name,
            moveLabel: `感电附加伤害 (施加刻 #${elecInflicted ?? 0} · 触发 #${this.tick})`,
            lowAttack: false,
            counterplayTip: '感电状态下每次直击都会追加感电伤害，使用旅者的甘露净化异常或规避后续直击。',
            ...(geometry ? { geometry } : {}),
          });
          return;
        }
      }
    }

    // B2-07 & V34 (A-5 / A-7): Reachable campaign enemy status infliction on confirmed player hit (excluded from Arena!)
    if (this.weaponRules >= 26 && p.hp > 0 && p.statuses) {
      // V34 (A-7 / D3): boss_ghoul_guis bite uses formal immobilize (96t) instead of legacy orphan this.trapped!
      if (this.weaponRules >= 34 && e.def.id === 'boss_ghoul_guis' && e.aiMoveZMax > 22) {
        const biteRes = applyStatusToPlayerV26(
          p.statuses,
          this.playerCcImmunityUntil,
          {
            type: 'immobilize',
            baseChance: 1.0,
            sourceLevel: Math.max(this.dungeon.recommendedLevel[1], this.profile.level),
            playerLevel: this.profile.level,
            playerStatusResist: computePlayerStatusResistV34(this.profile, this.gearBonus, p.buffs, 'immobilize'),
            playerInvuln: p.invulnTicks > 0 || p.state === 'quick_rebound',
            hitDamage: actualPlayerHpLost,
            durationTicks: 96,
            sourceLabel: `${e.def.name}·抱咬`,
            currentTick: this.tick,
            skipEmbeddedShatter: true,
            cleanseImmunityUntil: this.statusCleanseImmunityUntil,
            targetFacing: p.facing,
            targetActionState: p.state,
            maxPoisonInstances: MAX_POISON_INSTANCES_V34,
          },
          this.rng.combat
        );
        if (biteRes.applied) {
          this.pushFloat(p.x, p.y, 114, 0, 'status', biteRes.displayName);
        }
      }

      const src = lookupEnemyStatusSourceV26(e.def.id, this.isArenaMatch);
      const matchesAttack =
        src !== null &&
        (src.attackKind !== 'frost_lane' || e.aiMoveIcon === 'frost' || !!e.frostLane);
      if (src && matchesAttack) {
        const preHitFrozen = this.weaponRules >= 34 && hasActiveStatus(p.statuses, 'freeze');
        const preHitFreezeRem =
          this.weaponRules >= 34
            ? (p.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0)
            : 0;
        const preHitBurn = this.weaponRules >= 34 ? snapshotActiveBurnV34(p.statuses) : null;
        const res = applyStatusToPlayerV26(
          p.statuses,
          this.playerCcImmunityUntil,
          {
            type: src.statusType,
            baseChance: src.baseChance,
            sourceLevel: this.dungeon.recommendedLevel[1],
            playerLevel: this.profile.level,
            playerStatusResist:
              this.weaponRules >= 34
                ? computePlayerStatusResistV34(this.profile, this.gearBonus, p.buffs, src.statusType)
                : 0,
            playerInvuln: p.invulnTicks > 0 || p.state === 'quick_rebound',
            hitDamage: actualPlayerHpLost,
            durationTicks: src.durationTicks,
            sourceLabel: src.sourceLabel,
            currentTick: this.tick,
            skipEmbeddedShatter: this.weaponRules >= 34,
            cleanseImmunityUntil: this.weaponRules >= 34 ? this.statusCleanseImmunityUntil : undefined,
            targetFacing: this.weaponRules >= 34 ? p.facing : undefined,
            targetActionState: this.weaponRules >= 34 ? p.state : undefined,
            maxPoisonInstances: this.weaponRules >= 34 ? MAX_POISON_INSTANCES_V34 : undefined,
          },
          this.rng.combat
        );
        let shatterDamage = res.shatterDamage;
        let shatterLabel = res.displayName;
        if (this.weaponRules >= 34) {
          const shatter = resolveFreezeShatterV34({
            preHitFrozen,
            preHitFreezeRemainingTicks: preHitFreezeRem,
            preHitBurn,
            statuses: p.statuses,
            appliedOutcomes: [
              {
                type: src.statusType,
                applied: res.applied,
                tickDamage: res.appliedTickDamage,
                durationTicks: res.appliedDurationTicks,
              },
            ],
            selectedElement: null,
            triggerHitDamage: actualPlayerHpLost,
            basePoiseDamage: 0,
            tick: this.tick,
            targetUid: 0,
            playerHit: true,
            x: p.x,
            y: p.y,
            z: p.z + 60,
            sourceLabel: src.sourceLabel,
            lastShatterTick: this.playerLastShatterTick,
            playerCcImmunityUntil: this.playerCcImmunityUntil,
          });
          if (shatter.triggered) {
            this.playerLastShatterTick = this.tick;
            if (preHitFrozen) this.playerCcImmunityUntil.freeze = this.tick + PLAYER_CC_IMMUNITY_TICKS;
            shatterDamage = shatter.shatterDamage;
            shatterLabel = shatter.displayName;
            if (shatter.event) this.events.push(shatter.event);
          }
        }
        if (shatterDamage > 0) {
          p.hp = Math.max(0, p.hp - shatterDamage);
          this.pushFloat(p.x, p.y, 114, shatterDamage, 'status', shatterLabel);
          if (p.hp <= 0) {
            this.resolvePlayerLethalV26({
              attackerName: src.sourceLabel,
              moveLabel: `${shatterLabel} (触发 #${this.tick})`,
              lowAttack: false,
              counterplayTip: '避免冰冻与灼烧叠加触发破冰融化，或使用旅者的甘露净化异常。',
              ...(geometry ? { geometry } : {}),
            });
            return;
          }
        } else if (res.applied) {
          this.pushFloat(p.x, p.y, 114, 0, 'status', res.displayName);
        }
      }

      // V34 (D4): Classic confusion boss sources (Piper Pete / Lotus Apostle / Delezie Phantom, excluded from Arena!)
      if (this.weaponRules >= 34 && p.hp > 0) {
        const confSrc = lookupEnemyConfusionSourceV34(e.def.id, this.isArenaMatch);
        if (confSrc) {
          const cRes = applyStatusToPlayerV26(
            p.statuses,
            this.playerCcImmunityUntil,
            {
              type: 'confusion',
              baseChance: confSrc.baseChance,
              sourceLevel: this.dungeon.recommendedLevel[1],
              playerLevel: this.profile.level,
              playerStatusResist: computePlayerStatusResistV34(this.profile, this.gearBonus, p.buffs, 'confusion'),
              playerInvuln: p.invulnTicks > 0 || p.state === 'quick_rebound',
              hitDamage: actualPlayerHpLost,
              durationTicks: confSrc.durationTicks,
              sourceLabel: confSrc.sourceLabel,
              currentTick: this.tick,
              skipEmbeddedShatter: true,
              cleanseImmunityUntil: this.statusCleanseImmunityUntil,
            },
            this.rng.combat
          );
          if (cRes.applied) {
            this.pushFloat(p.x, p.y, 116, 0, 'status', cRes.displayName);
          }
        }
      }

      // B2-08: Fiery melee burn (120 ticks, 180-tick per-source CD; exclude scripted guardian/summon tags per §4.2!) & Vampiric 20% lifesteal
      if (
        !spell &&
        e.affixes.includes('fiery') &&
        e.affixOrigin !== 'scripted_guardian' &&
        e.affixOrigin !== 'scripted_summon'
      ) {
        const st = this.ensureAffixStateV26(e);
        if (this.tick >= st.fieryCooldownUntil) {
          st.fieryCooldownUntil = this.tick + AFFIX_CONSTANTS.FIERY_COOLDOWN_TICKS;
          const preHitFrozen = this.weaponRules >= 34 && hasActiveStatus(p.statuses, 'freeze');
          const preHitFreezeRem =
            this.weaponRules >= 34
              ? (p.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0)
              : 0;
          const preHitBurn = this.weaponRules >= 34 ? snapshotActiveBurnV34(p.statuses) : null;
          const bRes = applyStatusToPlayerV26(
            p.statuses,
            this.playerCcImmunityUntil,
            {
              type: 'burn',
              baseChance: 1.0,
              sourceLevel: this.dungeon.recommendedLevel[1],
              playerLevel: this.profile.level,
              playerStatusResist:
                this.weaponRules >= 34
                  ? computePlayerStatusResistV34(this.profile, this.gearBonus, p.buffs, 'burn')
                  : 0,
              playerInvuln: p.invulnTicks > 0 || p.state === 'quick_rebound',
              hitDamage: actualPlayerHpLost,
              durationTicks: AFFIX_CONSTANTS.FIERY_BURN_TICKS,
              sourceLabel: `${e.def.name}·灼热`,
              currentTick: this.tick,
              skipEmbeddedShatter: this.weaponRules >= 34,
              cleanseImmunityUntil: this.weaponRules >= 34 ? this.statusCleanseImmunityUntil : undefined,
            },
            this.rng.combat
          );
          let shatterDamage = bRes.shatterDamage;
          let shatterLabel = bRes.displayName;
          if (this.weaponRules >= 34) {
            const shatter = resolveFreezeShatterV34({
              preHitFrozen,
              preHitFreezeRemainingTicks: preHitFreezeRem,
              preHitBurn,
              statuses: p.statuses,
              appliedOutcomes: [
                {
                  type: 'burn',
                  applied: bRes.applied,
                  tickDamage: bRes.appliedTickDamage,
                  durationTicks: bRes.appliedDurationTicks,
                },
              ],
              selectedElement: 'fire',
              triggerHitDamage: actualPlayerHpLost,
              basePoiseDamage: 0,
              tick: this.tick,
              targetUid: 0,
              playerHit: true,
              x: p.x,
              y: p.y,
              z: p.z + 60,
              sourceLabel: `${e.def.name}·灼热`,
              lastShatterTick: this.playerLastShatterTick,
              playerCcImmunityUntil: this.playerCcImmunityUntil,
            });
            if (shatter.triggered) {
              this.playerLastShatterTick = this.tick;
              if (preHitFrozen) this.playerCcImmunityUntil.freeze = this.tick + PLAYER_CC_IMMUNITY_TICKS;
              shatterDamage = shatter.shatterDamage;
              shatterLabel = shatter.displayName;
              if (shatter.event) this.events.push(shatter.event);
            }
          }
          if (shatterDamage > 0) {
            p.hp = Math.max(0, p.hp - shatterDamage);
            this.pushFloat(p.x, p.y, 116, shatterDamage, 'status', shatterLabel);
            if (p.hp <= 0) {
              this.resolvePlayerLethalV26({
                attackerName: `${e.def.name}·灼热`,
                moveLabel: `${shatterLabel} (触发 #${this.tick})`,
                lowAttack: false,
                counterplayTip: '避免冰冻与灼烧叠加触发破冰融化，或使用旅者的甘露净化异常。',
                ...(geometry ? { geometry } : {}),
              });
              return;
            }
          } else if (bRes.applied) {
            this.pushFloat(p.x, p.y, 116, 0, 'status', '灼烧');
          }
        }
      }
      if (e.affixes.includes('vampiric')) {
        const st = this.ensureAffixStateV26(e);
        st.vampiricBlocked = isVampiricHealingBlocked(e.statuses);
        const heal = computeVampiricHitHeal(e.hp, e.maxHp, actualPlayerHpLost, e.statuses);
        if (heal > 0) {
          e.hp += heal;
          this.pushFloat(e.x, e.y, 94, heal, 'heal', '汲血');
        }
      }
    }

    if (!isSuperArmored) {
      const wasDowned = p.state === 'downed' && p.z === 0;
      if (this.weaponRules >= 26) {
        const playerProt = resolvePlayerProtectionConfig(this.isArenaMatch);
        const wantsLaunch = (e.def.tier === 'boss' || e.aiMoveShape === 'ring') && (p.floatingImmunityTicks ?? 0) <= 0;
        const nextStanding = (p.standingComboDamage ?? 0) + actualPlayerHpLost;
        const wouldForceKnockdown =
          playerProt.enabled &&
          nextStanding / p.maxHp >= playerProt.groundThresholdRatio &&
          !p.forcedKnockdownActive;
        const plateCastArmor = Boolean(
          masteryDef?.castHyperArmor &&
          p.state === 'skill' &&
          p.activeSkill?.scalingMode === 'cast_speed' &&
          !wantsLaunch &&
          p.z === 0 &&
          !wouldForceKnockdown &&
          !this.trapped &&
          !(this.weaponRules >= 34 && p.statuses && hasActiveStatus(p.statuses, 'immobilize')),
        );
        if (plateCastArmor) {
          p.standingComboDamage = nextStanding;
          this.pushFloat(p.x, p.y, 110, 0, 'status', '板甲施法霸体');
        } else {
          p.activeSkill = null;
          this.clearWarpGrabState();
          if (this.weaponRules >= 34) this.clearV34TransientOnInterrupt();
          p.tempestRoute=undefined;
          p.gauntletScale=undefined;
          const isGroundOtgHitV35 =
            this.weaponRules >= 35 &&
            wasDowned &&
            (!wantsLaunch || e.aiMoveZMax <= 20) &&
            !wouldForceKnockdown;
          if (isGroundOtgHitV35) {
            // V35: Grounded/OTG hit on an already-downed player records downedBounceTick & keeps downed state.
            p.downedBounceTick = this.tick;
            p.state = 'downed';
          } else if (wantsLaunch || p.z > 0) {
            if (p.z === 0) p.standingComboDamage = 0;
            p.airComboDamage = (p.airComboDamage ?? 0) + actualPlayerHpLost;
            if (playerProt.enabled && p.airComboDamage / p.maxHp >= playerProt.airThresholdRatio) {
              p.airHitsAfterCap = (p.airHitsAfterCap ?? 0) + 1;
            }
            p.state = 'airborne';
            p.vx = e.facing * 150;
            p.vz = 290;
          } else {
            p.standingComboDamage = nextStanding;
            if (wouldForceKnockdown) {
              p.state = 'airborne';
              p.vx = e.facing * 260;
              p.vz = 320;
              p.standingComboDamage = 0;
              p.airComboDamage = 0;
              p.airHitsAfterCap = 0;
              p.forcedKnockdownActive = true;
            } else {
              p.state = 'hitstun';
              const baseStun = this.technique.enabled && p.buffs.some((b) => b.id === 'buff_derange') ? 8 : 14;
              p.hitstunTicks =
                masteryDef && masteryDef.hitRecoveryBonus > 0
                  ? computeHitstunTicks(baseStun, 0, masteryDef.hitRecoveryBonus)
                  : baseStun;
            }
          }
        }
      } else {
        p.activeSkill = null;
        this.clearWarpGrabState();
        p.tempestRoute=undefined;
        p.gauntletScale=undefined;
        if (e.def.tier === 'boss' || e.aiMoveShape === 'ring') {
          p.state = 'airborne';
          p.vx = e.facing * 150;
          p.vz = 290;
        } else {
          p.state = 'hitstun';
          p.hitstunTicks = this.technique.enabled&&p.buffs.some(b=>b.id==='buff_derange')?8:14;
        }
      }
    }
  }

  private resetPlayerProtection(): void {
    this.player.airComboDamage = 0;
    this.player.standingComboDamage = 0;
    this.player.airHitsAfterCap = 0;
    this.player.forcedKnockdownActive = false;
  }

  private resetEnemyProtection(e: DungeonEnemyInstance): void {
    e.airComboDamage = 0;
    e.standingComboDamage = 0;
    e.airHitsAfterCap = 0;
    e.forcedKnockdownActive = false;
  }

  public getArmorMastery(): ResolvedArmorMastery | null {
    if (this.weaponRules < 26) return null;
    return resolveArmorMastery({
      jobId: this.profile.jobId,
      mode: this.isArenaMatch ? 'arena' : 'campaign',
      profile: this.profile,
    });
  }

  /** Recalculate maxHp after an armor swap without ever granting free HP healing. */
  public syncPlayerMaxHpAfterSwap(): void {
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const armorHp = this.weaponRules >= 9
      ? wornStats(equippedPieces(this.profile, this.combatWeapon, this.weaponRules),this.gearBonus,this.specialBonuses).hp
      : (this.profile.equipped.armor?.hpBonus ?? 0) + this.gearBonus.hp + this.specialBonuses.hp;
    const mealHpMult = meal?.hpPctBonus ? 1 + meal.hpPctBonus / 100 : 1.0;
    const mastery = this.getArmorMastery();
    const masteryHpMult = mastery && mastery.maxHpPct > 0 ? 1 + mastery.maxHpPct / 100 : 1.0;
    const nextMaxHp = Math.round(
      (baseMaxHpForLevel(this.profile.level) + armorHp) *
        mealHpMult *
        masteryHpMult,
    );
    this.player.maxHp = nextMaxHp;
    this.player.hp = Math.min(this.player.hp, nextMaxHp);
  }

  public getEquipmentEffects(extraDarkResist = this.extraPlayerDarkResist): ResolvedEquipmentEffects {
    return resolveEquipmentEffects({
      weaponRules: this.weaponRules,
      mode: this.isArenaMatch ? 'arena' : 'campaign',
      jobId: this.profile.jobId,
      profile: this.profile,
      activeWeapon: this.combatWeapon,
      m1Data: this.m1Data,
      extraDarkResist,
    });
  }

  public resolveBuildTransformsV27(skill: SkillDefinition) {
    return resolveSkillBuildTransforms({
      weaponRules: this.weaponRules,
      mode: this.isArenaMatch ? 'arena' : 'campaign',
      jobId: this.profile.jobId,
      skillId: skill.id,
      activeChronicleId: this.activeChronicle?.id ?? null,
      equippedTalismanIds: this.profile.equippedTalismans ?? [],
      presetChoice: getV27PresetChoice(this.profile),
      isStudioTimeline: Boolean(skill.weaponStyleNote?.includes('帧盒工坊')),
    });
  }

  private buildProfessionCallbacksV27(): ProfessionEngineCallbacks {
    const dealDerivedDamage = (strike: ProfessionPendingStrike, target: ProfessionTarget): boolean => {
      const live = this.enemies.find((en) => en.uid === target.uid);
      if (!live || live.hp <= 0) return false;
      live.hp = Math.max(0, live.hp - strike.damage);
      this.totalDamageDealt += strike.damage;
      this.player.comboCount += 1;
      this.player.comboTimerTicks = 180;
      this.maxCombo = Math.max(this.maxCombo, this.player.comboCount);
      this.pushFloat(
        live.x,
        live.y,
        live.z + live.def.hurtboxHeight * 0.72,
        strike.damage,
        strike.countsAsDirectHit ? 'yellow' : 'white',
        strike.label,
      );
      if (strike.poiseDamage > 0) {
        const tOut = applyToughnessDamage(live.toughness, {
          basePoiseDamage: strike.poiseDamage,
          weaponPoiseFactor: this.getWeaponPoiseFactor(),
          isGrabCannon: false,
          isCounter: false,
        });
        if (tOut.triggeredBreak) {
          this.cancelBerserkPush(live.uid);
          this.cancelEnemyAffixHazardsV26(live.uid);
          live.state = 'groggy';
          live.aiState = 'idle';
          this.groggyBreaks += 1;
          this.events.push({ tick: this.tick, type: 'groggy_break', targetUid: live.uid, x: live.x, y: live.y, z: live.z + 60 });
        }
      }
      if (!live.def.anchored && live.state !== 'groggy' && strike.launchZ && strike.launchZ > 0 && !this.isSuperArmoredEnemy(live)) {
        live.state = 'airborne';
        live.vz = Math.max(live.vz, strike.launchZ / live.def.weight);
        live.vx = strike.facing * (strike.launchX ?? 40);
      }
      this.events.push({
        tick: this.tick,
        type: 'hit',
        skillId: strike.sourceSkillId,
        targetUid: live.uid,
        value: strike.damage,
        x: live.x,
        y: live.y,
        z: live.z + 42,
        secondary: !strike.countsAsDirectHit,
        contact: strike.countsAsDirectHit ? { x: live.x, y: live.y, z: live.z + 42 } : undefined,
        text: strike.label,
      });
      if (live.hp > 0) {
        if (this.weaponRules >= 34) {
          const preHitFrozen = hasActiveStatus(live.statuses, 'freeze');
          if (strike.statusInflict || (strike.countsAsDirectHit && preHitFrozen)) {
            if (!live.statusBuildup) live.statusBuildup = createBossStatusBuildupStateV34();
            if (!live.ccDiminish) live.ccDiminish = {};
            const preHitFreezeRem =
              live.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
            const preHitBurn = snapshotActiveBurnV34(live.statuses);
            const appliedOutcomes: AppliedStatusOutcomeV34[] = [];
            let statusToughnessChip = 0;
            if (strike.statusInflict) {
              const wouldBreakWithHardCc =
                live.def.anchored &&
                live.toughness.phase === 'active' &&
                willToughnessBreakWithChip(live.toughness, {
                  basePoiseDamage: 0,
                  weaponPoiseFactor: 1,
                  isGrabCannon: false,
                  isCounter: false,
                  weaknessStatusBonus: BOSS_UNCONTROLLABLE_SHRED,
                });
              const dRes = applyEnemyStatusV34(
                live.statuses,
                {
                  type: strike.statusInflict.type,
                  baseChance: 1.0,
                  statusLevel: this.profile.level,
                  targetLevel: this.dungeon.recommendedLevel[1],
                  targetStatusResist: resolveEnemyStatusResistV34(
                    live.def,
                    strike.statusInflict.type,
                    resolveBrawlerStatusModifierV36(this.technique.statusModifier(live), this.player, live, this.weaponRules),
                    live.statuses,
                    this.weaponRules,
                  ),
                  targetRace: live.def.race,
                  targetAnchored: live.def.anchored,
                  targetToughnessPhase: live.toughness.phase,
                  targetInvuln: live.invulnTicks > 0,
                  basePower: strike.statusInflict.basePower,
                  durationTicks: strike.statusInflict.durationTicks,
                  indepAtk: 900,
                  mainStat: 1200,
                  sourceLabel: strike.label,
                  currentTick: this.tick,
                  targetFacing: live.facing,
                  targetActionState: live.state,
                  ccDiminish: live.ccDiminish,
                  bossBuildup: live.statusBuildup,
                  wouldBreakToughness: wouldBreakWithHardCc,
                  maxPoisonInstances: MAX_POISON_INSTANCES_V34,
                },
                this.rng.combat,
              );
              statusToughnessChip += dRes.toughnessChipFromControl;
              if (
                dRes.applied &&
                !dRes.convertedToToughnessChip &&
                !live.def.anchored &&
                HARD_CC_STATUSES.has(strike.statusInflict.type) &&
                this.isSuperArmoredEnemy(live)
              ) {
                live.aiState = 'idle';
                live.vx = 0;
              }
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
              statuses: live.statuses,
              appliedOutcomes,
              selectedElement: strike.element ?? null,
              triggerHitDamage: strike.damage,
              basePoiseDamage: strike.poiseDamage,
              tick: this.tick,
              targetUid: live.uid,
              x: live.x,
              y: live.y,
              z: live.z + 60,
              sourceLabel: strike.label,
              skillId: strike.sourceSkillId,
              lastShatterTick: live.lastShatterTick,
              countsAsPrimaryHit: strike.countsAsDirectHit,
              isTargetAnchored: live.def.anchored,
              isTargetGroggy: live.toughness.phase === 'groggy',
            });
            if (shatter.triggered) {
              live.lastShatterTick = this.tick;
              statusToughnessChip += shatter.toughnessBonus;
              if (shatter.shatterDamage > 0) {
                live.hp = Math.max(0, live.hp - shatter.shatterDamage);
                this.totalDamageDealt += shatter.shatterDamage;
                this.pushFloat(live.x, live.y, live.z + 82, shatter.shatterDamage, 'status', shatter.displayName);
                if (shatter.splashRadiusPx > 0) {
                  const dKills = new Set<number>();
                  this.applyShatterSplashV26(live, shatter.shatterDamage, dKills, shatter.splashRadiusPx);
                  if (dKills.size > 0) this.flushKilledEnemiesV26(dKills);
                }
              }
              if (shatter.event) this.events.push(shatter.event);
              if (shatter.extraHitstunTicks > 0 && !live.def.anchored && live.state !== 'groggy') {
                live.state = 'hitstun';
                live.hitstunTicks = Math.max(live.hitstunTicks, shatter.extraHitstunTicks);
              }
            }
            if (statusToughnessChip > 0) {
              const tExtra = applyToughnessDamage(live.toughness, {
                basePoiseDamage: 0,
                weaponPoiseFactor: 1,
                isGrabCannon: false,
                isCounter: false,
                weaknessStatusBonus: statusToughnessChip,
              });
              if (tExtra.triggeredBreak) {
                this.cancelBerserkPush(live.uid);
                this.cancelEnemyAffixHazardsV26(live.uid);
                live.state = 'groggy';
                live.aiState = 'idle';
                this.groggyBreaks += 1;
                this.events.push({ tick: this.tick, type: 'groggy_break', targetUid: live.uid, x: live.x, y: live.y, z: live.z + 60 });
              } else if (tExtra.triggeredBerserkPush) {
                this.enqueueBerserkPush(live);
              }
            }
            if (live.hp <= 0) {
              live.statuses = [];
            }
          }
        } else if (strike.statusInflict) {
          applyEnemyStatusV26(
            live.statuses,
            {
              type: strike.statusInflict.type,
              baseChance: 1.0,
              statusLevel: this.profile.level,
              targetLevel: this.dungeon.recommendedLevel[1],
              targetStatusResist: 0,
              targetRace: live.def.race,
              targetAnchored: live.def.anchored,
              targetIsGroggy: live.toughness.phase === 'groggy',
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
      if (live.hp <= 0) {
        this.handleEnemyKilled(live);
        const at = this.enemies.indexOf(live);
        if (at >= 0) this.enemies.splice(at, 1);
      }
      return true;
    };

    return {
      weaponRules: this.weaponRules,
      tick: this.tick,
      jobId: this.profile.jobId,
      behaviorJobId:
        this.weaponRules >= 36 ? resolveBehaviorJobIdV36(this.profile.jobId, this.weaponRules) : this.profile.jobId,
      isArenaMatch: this.isArenaMatch,
      weaponSubType: this.getEquippedWeaponSubType(),
      presetChoice: getV27PresetChoice(this.profile),
      castAreaScale:this.control.areaScale,
      chronicle:this.deviceChronicle,
      activeTransformsForSkill: (skillId: string): BuildTransformId[] => {
        const sk = this.getAvailableSkills().find((s) => s.id === skillId);
        if (!sk) return [];
        const active = this.resolveBuildTransformsV27(sk).active;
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
      enemies: this.enemies,
      skills: this.getAvailableSkills(),
      events: this.events,
      note: (msg: string) => this.note(msg),
      pushFloat: (x, y, z, val, kind, label) => {
        this.pushFloat(x, y, z, val, kind, label);
      },
      tryStartSkill: (sk, isCmd) => this.tryStartSkill(sk, isCmd),
      clearCommandHistory: () => this.inputParser.clearDirectionBuffer(),
      applyRoomCappedHealV36: (rawHealHp, label) => this.applyV36RoomCappedHeal(rawHealHp, label),
      dealDerivedDamage,
      applyStatusToEnemy: (target, type, durationTicks, basePower, label) => {
        const live = this.enemies.find((en) => en.uid === target.uid);
        if (!live || live.hp <= 0) return;
        if (this.weaponRules >= 34) {
          if (!live.statusBuildup) live.statusBuildup = createBossStatusBuildupStateV34();
          if (!live.ccDiminish) live.ccDiminish = {};
          const preHitFrozen = hasActiveStatus(live.statuses, 'freeze');
          const preHitFreezeRem =
            live.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
          const preHitBurn = snapshotActiveBurnV34(live.statuses);
          const wouldBreakWithHardCc =
            live.def.anchored &&
            live.toughness.phase === 'active' &&
            willToughnessBreakWithChip(live.toughness, {
              basePoiseDamage: 0,
              weaponPoiseFactor: 1,
              isGrabCannon: false,
              isCounter: false,
              weaknessStatusBonus: BOSS_UNCONTROLLABLE_SHRED,
            });
          const res = applyEnemyStatusV34(
            live.statuses,
            {
              type,
              baseChance: 1.0,
              statusLevel: this.profile.level,
              targetLevel: this.dungeon.recommendedLevel[1],
              targetStatusResist: resolveEnemyStatusResistV34(
                live.def,
                type,
                resolveBrawlerStatusModifierV36(this.technique.statusModifier(live), this.player, live, this.weaponRules),
                live.statuses,
                this.weaponRules,
              ),
              targetRace: live.def.race,
              targetAnchored: live.def.anchored,
              targetToughnessPhase: live.toughness.phase,
              targetInvuln: live.invulnTicks > 0,
              basePower,
              durationTicks,
              indepAtk: 900,
              mainStat: 1200,
              sourceLabel: label,
              currentTick: this.tick,
              targetFacing: live.facing,
              targetActionState: live.state,
              ccDiminish: live.ccDiminish,
              bossBuildup: live.statusBuildup,
              wouldBreakToughness: wouldBreakWithHardCc,
              maxPoisonInstances: MAX_POISON_INSTANCES_V34,
            },
            this.rng.combat,
          );
          if (
            res.applied &&
            !res.convertedToToughnessChip &&
            !live.def.anchored &&
            HARD_CC_STATUSES.has(type) &&
            this.isSuperArmoredEnemy(live)
          ) {
            live.aiState = 'idle';
            live.vx = 0;
          }
          const shatter = resolveFreezeShatterV34({
            preHitFrozen,
            preHitFreezeRemainingTicks: preHitFreezeRem,
            preHitBurn,
            statuses: live.statuses,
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
            targetUid: live.uid,
            x: live.x,
            y: live.y,
            z: live.z + 60,
            sourceLabel: label,
            lastShatterTick: live.lastShatterTick,
            countsAsPrimaryHit: false,
            isTargetAnchored: live.def.anchored,
            isTargetGroggy: live.toughness.phase === 'groggy',
          });
          let extraToughness = res.toughnessChipFromControl;
          const sKills = new Set<number>();
          if (shatter.triggered) {
            live.lastShatterTick = this.tick;
            extraToughness += shatter.toughnessBonus;
            if (shatter.shatterDamage > 0) {
              live.hp = Math.max(0, live.hp - shatter.shatterDamage);
              this.totalDamageDealt += shatter.shatterDamage;
              this.pushFloat(live.x, live.y, live.z + 82, shatter.shatterDamage, 'status', shatter.displayName);
              if (shatter.splashRadiusPx > 0) {
                this.applyShatterSplashV26(live, shatter.shatterDamage, sKills, shatter.splashRadiusPx);
              }
            }
            if (shatter.event) this.events.push(shatter.event);
          }
          if (extraToughness > 0) {
            const tExtra = applyToughnessDamage(live.toughness, {
              basePoiseDamage: 0,
              weaponPoiseFactor: 1,
              isGrabCannon: false,
              isCounter: false,
              weaknessStatusBonus: extraToughness,
            });
            if (tExtra.triggeredBreak) {
              this.cancelBerserkPush(live.uid);
              this.cancelEnemyAffixHazardsV26(live.uid);
              live.state = 'groggy';
              live.aiState = 'idle';
              this.groggyBreaks += 1;
              this.events.push({ tick: this.tick, type: 'groggy_break', targetUid: live.uid, x: live.x, y: live.y, z: live.z + 60 });
            } else if (tExtra.triggeredBerserkPush) {
              this.enqueueBerserkPush(live);
            }
          }
          if (live.hp <= 0) {
            live.statuses = [];
            sKills.add(live.uid);
          }
          if (sKills.size > 0) {
            this.flushKilledEnemiesV26(sKills);
          }
          return;
        }
        applyEnemyStatusV26(
          live.statuses,
          {
            type,
            baseChance: 1.0,
            statusLevel: this.profile.level,
            targetLevel: this.dungeon.recommendedLevel[1],
            targetStatusResist: 0,
            targetRace: live.def.race,
            targetAnchored: live.def.anchored,
            targetIsGroggy: live.toughness.phase === 'groggy',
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
          const drone = this.summonedRobots.find((b) => b.kind === 'g_series_drone');
          return { morphed: true, formLabel: DRONE_FORMS[res.form].name, deviceId: drone?.id, form: res.form };
        }
        const drone = this.summonedRobots.find((b) => b.kind === 'g_series_drone' && b.remainingTicks > 0);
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
        const sk = this.getAvailableSkills().find((s) => s.id === skillId);
        if (!sk) return false;
        if (this.weaponRules >= 36) {
          if ((this.player.cooldowns[sk.id] ?? 0) > 0) return false;
          const plan = this.previewCompiledCastPlan(sk);
          const availCubes = this.isDeathTower ? this.towerCubes : this.profile.materials.colorlessCubes;
          if (this.player.mp < plan.effectiveMpCost || availCubes < plan.effectiveCubeCost) {
            return false;
          }
          if (!plan.formSpec?.field) return false;
          this.player.mp -= plan.effectiveMpCost;
          if (this.isDeathTower) this.towerCubes -= plan.effectiveCubeCost;
          else this.profile.materials.colorlessCubes -= plan.effectiveCubeCost;
          this.player.cooldowns[sk.id] = plan.effectiveCooldownTicks;
          this.skillCooldownTotals[sk.id] = plan.effectiveCooldownTicks;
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
        this.player.cooldowns[sk.id] = secondaryCooldown(sk,this.deviceChronicle);
        this.placeFieldDevice(sk,true);
        return true;
      },
      summonRingPair: (skillIds: [string, string]) => {
        const avail = this.getAvailableSkills();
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
          const availCubes = this.isDeathTower ? this.towerCubes : this.profile.materials.colorlessCubes;
          if (this.player.mp < totalMp || availCubes < totalCubes) return false;
          this.player.mp -= totalMp;
          if (this.isDeathTower) this.towerCubes -= totalCubes;
          else this.profile.materials.colorlessCubes -= totalCubes;
          if (planG) {
            this.player.cooldowns[gSkill.id] = planG.effectiveCooldownTicks;
            this.skillCooldownTotals[gSkill.id] = planG.effectiveCooldownTicks;
          }
          this.player.cooldowns[s1.id] = plan1.effectiveCooldownTicks;
          this.skillCooldownTotals[s1.id] = plan1.effectiveCooldownTicks;
          this.player.cooldowns[s2.id] = plan2.effectiveCooldownTicks;
          this.skillCooldownTotals[s2.id] = plan2.effectiveCooldownTicks;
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
          this.player.cooldowns[gSkill.id] = secondaryCooldown(gSkill,this.deviceChronicle);
        }
        this.player.cooldowns[s1.id] = secondaryCooldown(s1,this.deviceChronicle);
        this.player.cooldowns[s2.id] = secondaryCooldown(s2,this.deviceChronicle);
        this.placeFieldDevice(s1,true);
        this.placeFieldDevice(s2,true);
        return true;
      },
      hasSummonedFamiliars: () =>
        (this.weaponRules >= 36 ? this.skillPrimitives.projectUnifiedFieldDevices() : this.summonedRobots).filter(
          (b) => b.kind === 'familiar' && b.remainingTicks > 0,
        ).length,
      rollChance: (prob: number) => this.rng.combat.chance(prob),
      emptyQuickSlots:
        this.weaponRules >= 36 ? new Set<string>() : new Set(emptyShortcuts(this.profile.emptiedQuickSlots)),
      walkXMax: this.roomGeometry.walkXMax,
      estimateSkillDamage: (sk: SkillDefinition) => {
        const hit = sk.timeline.hits[0];
        if (!hit) return 1;
        const wpn = this.combatWeapon;
        const allPieces = equippedPieces(this.profile, wpn, this.weaponRules);
        const { physAtk: basePhysAtk, magAtk: baseMagAtk, indepAtk, enchant } = weaponAttack(
          this.profile,
          this.m1Data,
          wpn,
          this.weaponRules,
          allPieces,
          this.gearBonus,
          this.weaponRules >= 29 ? this.frozenContract : null,
        );
        const extraStr = this.gearBonus.str + allPieces.reduce((sum, g) => sum + g.str, 0);
        const baseCommon = baseStatForLevel(this.profile.level) + extraStr;
        const refEnemy = this.enemies.find((en) => en.hp > 0);
        const est = calculateDamage(
          {
            damageMode: hit.damageMode,
            attackerLevel: this.profile.level,
            str: baseCommon + enchant.str,
            int: baseCommon + enchant.int,
            basePhysAtk,
            baseMagAtk,
            indepAtk,
            weaponMasteryPct: this.profile.jobId === 'slayer_novice' ? 5 : 22,
            skillPercent: hit.percentValue,
            skillFixedValue: hit.fixedValue,
            skillAttackMultipliers: this.deviceChronicle ? [chroniclePower(this.deviceChronicle,sk)] : [],
            attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0 },
            appliedElements: [],
            targetElemResists: refEnemy?.def.elemResist ?? { fire: 0, ice: 0, light: 0, dark: 0 },
            targetRace: refEnemy?.def.race,
            applyRaceElemModifier: false,
            targetDefense: refEnemy?.def.defenseBase ?? 220,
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
            isTargetCursed: refEnemy ? hasActiveStatus(refEnemy.statuses, 'curse') : false,
            weaponRules: this.weaponRules,
          },
          new SeededPRNG(1),
        );
        return Math.max(1, est.mainDamage);
      },
      getAbsorbedExtraHitRatio: (skillId: string) => {
        const sk = this.getAvailableSkills().find((s) => s.id === skillId);
        if (!sk) return 0;
        const resolved = this.resolveBuildTransformsV27(sk);
        if (!resolved.absorbsLegacyExtraHit) return 0;
        const tal = this.talismanFor(sk, 'damage');
        return tal?.extraHitRatio && tal.extraHitRatio > 0 ? tal.extraHitRatio : 0;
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

  private buildSkillPrimitiveAdapter(): SkillPrimitiveEngineAdapter {
    const p = this.player;
    const isTrapped = () => Boolean(this.trapped);
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const getMoveSpeed = () => {
      const slowMult = p.statuses && hasActiveStatus(p.statuses, 'slow') ? SLOW_SPEED_MULTIPLIER : 1.0;
      const movePct =
        p.fairySpeedBonusPct +
        (meal?.speedBonusPct ?? 0) +
        p.buffs.reduce((sum, b) => sum + b.moveSpeedPct, 0);
      return BASE_WALK_SPEED_X * (1 + movePct / 100) * slowMult;
    };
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
        return Boolean(isTrapped() || (p.statuses && hasActiveStatus(p.statuses, 'immobilize')));
      },
      get moveSpeedPxPerSec() { return getMoveSpeed(); },
    };

    const isSuper = (en: DungeonEnemyInstance) => this.isSuperArmoredEnemy(en);
    const enemyRefs: PrimitiveTargetRef[] = this.enemies.map((e) => ({
      uid: e.uid,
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
      get isSuperArmored() { return isSuper(e); },
      get lastHitstunByPlayerTick() { return e.lastHitstunByPlayerTick; },
      get isFrozen() { return hasActiveStatus(e.statuses, 'freeze'); },
      get grabAnchor() { return e.grabAnchor ?? null; },
      set grabAnchor(v: GrabAnchorSnapshot | null | undefined) { e.grabAnchor = v ?? null; },
      get untargetable() {
        return Boolean(
          e.agnesEyeOpen ||
          (e.matekaShieldActive && (e.matekaBreakTicks ?? 0) <= 0),
        );
      },
    }));

    return {
      tick: this.tick,
      weaponRules: this.weaponRules,
      walkXMax: this.roomGeometry.walkXMax,
      jobId: this.profile.jobId,
      weaponSubType: this.getEquippedWeaponSubType(),
      player: playerRef,
      enemies: enemyRefs,
      getAreaScale: () =>
        this.control.scaledReach *
        this.v35ClassSystems.getKunoichiSealAreaMultiplier(this.profile.jobId, this.weaponRules),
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
      isTargetReflective: (targetRef) => {
        const foe = this.enemies.find((en) => en.uid === targetRef.uid);
        if (!foe) return false;
        if (
          (foe.def.aiStyle === 'guardian_reflect_elite' || foe.def.aiStyle === 'delezie_phantom_boss') &&
          foe.reflectMode === 'magical'
        ) {
          return true;
        }
        if (foe.def.aiStyle === 'nugol_worm_boss' && foe.spinDeflectActive) return true;
        return false;
      },
      breakFreezeOnGrab: (targetRef) => {
        const foe = this.enemies.find((en) => en.uid === targetRef.uid);
        if (!foe) return false;
        const preHitFreezeRem =
          foe.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0;
        const shatter = resolveFreezeShatterV34({
          preHitFrozen: preHitFreezeRem > 0,
          preHitFreezeRemainingTicks: preHitFreezeRem,
          preHitBurn: snapshotActiveBurnV34(foe.statuses),
          statuses: foe.statuses,
          appliedOutcomes: [],
          selectedElement: null,
          triggerHitDamage: 0,
          basePoiseDamage: 0,
          tick: this.tick,
          targetUid: foe.uid,
          x: foe.x,
          y: foe.y,
          z: foe.z + 60,
          sourceLabel: '抓取解冰',
          lastShatterTick: foe.lastShatterTick,
          grabBreaksFreeze: true,
          countsAsPrimaryHit: false,
          isTargetAnchored: foe.def.anchored,
          isTargetGroggy: foe.toughness.phase === 'groggy',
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
          this.getAvailableSkills().find((s) => s.id === req.sourceSkillId) ??
          (!strict || p.activeSkill?.id===req.sourceSkillId ? p.activeSkill : undefined);
        if (!sourceSkill && this.weaponRules >= 36 && req.paramSnapshot) {
          // EntityParamSnapshotV36 guarantees long-lived fields survive >32 casts and cross-room transitions!
          const baseTemplate = this.getAvailableSkills()[0];
          if (baseTemplate) {
            sourceSkill = {
              ...baseTemplate,
              id: req.paramSnapshot.sourceSkillId,
              slotKey: req.paramSnapshot.sourceSlotKey,
              name: req.paramSnapshot.sourceSkillId,
              isBasicTraining: false,
              timeline: { ...baseTemplate.timeline, hits: [req.hit] },
            };
          }
        }
        const foe = this.enemies.find((en) => en.uid === req.targetUid);
        if (!sourceSkill || !foe) return { landed: false, mainDamage: 0 };
        const hpBefore = foe.hp;
        const landed = this.resolveHitAgainstAllEnemies(sourceSkill, req.hit, req.worldBox, undefined, {
          targetUid: req.targetUid,
          castId: req.castId,
          castTick: req.castTick,
          damageScaleOverride: req.damageScaleOverride,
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
          // WS-0 #14 / WS-2 §4.2 #6 FIX: explicitly forward req.isShadowReplay across dungeon adapter!
          isShadowReplay: req.isShadowReplay,
          contactOverride: req.contact,
          label: req.label,
        });
        if (landed && req.isPrimaryDirect && p.activeSkill?.id === sourceSkill.id && this.castTick === req.castTick) {
          p.hasHitCurrentAction = true;
        }
        return { landed, mainDamage: Math.max(0, hpBefore - foe.hp), targetDied: foe.hp <= 0 };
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
      onPrimarySkillContact: (castId, skillId, _slotKey, _targetUid, _contact, castTick) => {
        this.discipline.onCastContact(castId, skillId);
        if(this.weaponRules>=36 && this.skillPrimitives.revisedCasts && skillId==='crusader_s')grantCrossSpeed(p.buffs);
        const sk = this.primitiveCastSkills.get(castId) ?? this.getAvailableSkills().find((s) => s.id === skillId);
        if (sk) this.choices.earn(sk, castTick ?? this.castTick, this.mentor === 'reserve');
      },
      replayRecordedSkill: (skillId, x, y, facing, areaScale) => {
        const recSkill = this.getAvailableSkills().find((s) => s.id === skillId);
        if (!recSkill) return;
        const hit = recSkill.timeline.hits[0];
        if (!hit) return;
        const box = transformSkillHitbox(x, y, 0, facing, hit.hitbox, 0, areaScale);
        for (const foe of [...this.enemies].sort((a, b) => a.uid - b.uid)) {
          if (foe.hp <= 0 || foe.invulnTicks > 0) continue;
          const hurt = buildHurtbox(foe.x, foe.y, foe.z, foe.state, foe.def.hurtboxHalfW, foe.def.hurtboxHalfY, foe.def.hurtboxHeight);
          if (!aabbOverlap3D(box, hurt)) continue;
          this.resolveHitAgainstAllEnemies(recSkill, hit, box, undefined, {
            targetUid: foe.uid,
            castId: 0,
            castTick: this.tick,
            damageScaleOverride: 0.45,
            poiseMult: 0.45,
            isGrabCannon: false,
            isProjectile: false,
            isFieldPulse: true,
            elementOverride: 'fire',
            label: '六道残影',
          });
        }
      },
      onActiveHitbox: (box) => {
        p.activeHitboxes.push(box);
      },
      consumeWarpGrabLock: (checkBox, grabSkill, grabHit) => {
        if (this.weaponRules < 26 || !this.warpGrabLock || this.warpGrabLock.consumed) return null;
        const lock = this.warpGrabLock;
        const lockedTarget =
          lock.castTick === this.castTick && lock.roomCoord === this.currentRoomCoord
            ? this.enemies.find((m) => m.uid === lock.targetUid)
            : undefined;
        if (
          lockedTarget &&
          revalidateWarpGrabTarget(p, this.buildEnemyGrabInfo(lockedTarget), checkBox) &&
          this.technique.canConnect(lockedTarget, grabSkill, grabSkill.timeline.hits[0] ?? grabHit)
        ) {
          lock.consumed = true;
          const snap = computeGrabSnapPosition(p, this.roomGeometry.walkXMax);
          return { targetUid: lockedTarget.uid, snapX: snap.x, snapY: snap.y };
        }
        this.warpGrabLock = null;
        return null;
      },
      onWarpGrabSnap: (targetUid, snapX, snapY) => {
        this.events.push({ tick: this.tick, type: 'hit', targetUid, text: '扯技吸附!', x: snapX, y: snapY, z: 40 });
        this.pushFloat(snapX, snapY, 82, 0, 'status', '扯技吸附!');
      },
      onProjectileStep: (skillId, box, facing) => {
        if (EXPLOSIVE_BOMB_PUSH_SKILLS.has(skillId) && this.explosiveCorpseBombs.length > 0) {
          for (const bomb of this.explosiveCorpseBombs) {
            if (bomb.pushed) continue;
            const bHurt = buildHurtbox(bomb.x, bomb.y, 0, 'downed', 42, 34, 48);
            if (aabbOverlap3D(box, bHurt)) {
              if (pushExplosiveCorpseBomb(bomb, facing, this.roomGeometry.walkXMax)) {
                this.pushFloat(bomb.x, bomb.y, 64, 0, 'status', '击退爆裂体!');
              }
            }
          }
        }
      },
      getCastOverloadSnapshot: (skillId) => {
        if (
          this.weaponRules < 36 ||
          this.profile.jobId !== 'spitfire' ||
          !SPITFIRE_OVERLOAD_SKILLS.has(skillId)
        ) {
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
      viewport: { left: this.logicalViewport.left, right: this.logicalViewport.right },
      captureEntityParamSnapshot: (sk, meta) => {
        const activePreset = this.profile.skillPresets?.[this.profile.activeSkillPresetIndex ?? 0] ?? undefined;
        const matched = this.weaponRules >= 36 ? this.getAllClassSkills().find((s) => s.id === sk.id) : undefined;
        const trainingRate =
          this.weaponRules >= 36
            ? matched
              ? powerRate(
                  {
                    job: this.profile.jobId,
                    book: activePreset ?? this.training?.book,
                    form: this.training?.form,
                    slot: this.training?.slot,
                  },
                  matched,
                )
              : 1.0
            : (() => {
                const spExtraLv = activePreset?.skillSpLevels?.[sk.id] ?? 0;
                const tpLv = activePreset?.skillTpLevels?.[sk.id] ?? 0;
                const forceBonus = this.training?.form === 'force' && this.training.slot === sk.slotKey ? 0.1 : 0;
                return 1 + spExtraLv * 0.03 + tpLv * 0.1 + forceBonus;
              })();
        return {
          sourceSkillId: sk.id,
          sourceSlotKey: sk.slotKey,
          damageMode: meta.damageMode,
          trainingRateSnapshot: trainingRate,
          areaScale: meta.areaScale,
          poiseScale: meta.poiseScale,
          elementSnapshot: meta.element,
          overloadDamageMult: 1.0,
          isShadowReplay: meta.isShadowReplay,
          damageScaleOverride: meta.damageScaleOverride,
        };
      },
      hasKunoichiSecondAwakening: () => {
        if (this.v36KunoichiSecondAwakening) return true;
        if (
          this.classPassives.hasKunoichiAutoFullSeal(
            this.profile.jobId,
            this.profile.awakeningTier ?? 0,
            this.weaponRules,
            this.awakeningPassivesEnabledV36,
          )
        ) {
          return true;
        }
        const activePreset = this.profile.skillPresets?.[this.profile.activeSkillPresetIndex ?? 0] ?? null;
        return Boolean((activePreset?.skillSpLevels?.['kun_2a_passive'] ?? 0) > 0);
      },
      lookupSkillById: (id) => this.getAvailableSkills().find((s) => s.id === id),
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
          const myriad = this.getAvailableSkills().find((s) => s.id === 'wm_awakening2_myriad_swords');
          if (myriad) finishForm(myriad, p.buffs);
        }
      },
    };
  }

  /** F12: Active v27 profession HUD prompt (read-only snapshot for combat bar). */
  public getProfessionPrompt() {
    if (this.weaponRules < 27) return null;
    return this.professionActions.getPrompt(this.tick, this.profile.jobId,
      this.weaponRules>=36?()=>this.getActiveHotbarSlotsV36():undefined);
  }

  private computeOwnerBaseMainStatV26(companionClassId: string): number {
    const wpn = this.combatWeapon;
    const meal = this.mealId ? this.m1Data.mealById[this.mealId] : null;
    const allPieces = equippedPieces(this.profile, wpn, this.weaponRules);
    const { enchant } = weaponAttack(
      this.profile,
      this.m1Data,
      wpn,
      this.weaponRules,
      allPieces,
      this.gearBonus,
      this.weaponRules >= 29 ? this.frozenContract : null,
    );
    const extraStr = this.gearBonus.str + allPieces.reduce((sum, g) => sum + g.str, 0);
    const baseCommon = baseStatForLevel(this.profile.level) + extraStr + (meal?.strBonus ?? 0);
    const magicalJobs = new Set([
      'elementalist', 'summoner', 'witch', 'nen_master', 'asura',
      'soul_bender', 'mechanic', 'crusader', 'kunoichi',
    ]);
    return magicalJobs.has(companionClassId)
      ? Math.round((baseCommon + enchant.int) * 1.15)
      : baseCommon + enchant.str;
  }

  private pushVisualDisasterV26(element: ElementType | 'wind', x: number, y: number, label: string): void {
    if (this.elementalDisasters.length >= 18) {
      this.elementalDisasters.shift();
    }
    this.elementalDisasters.push({
      id: this.nextDisasterId++,
      element,
      x,
      y,
      remainingTicks: 42,
      maxTicks: 42,
      label,
    });
  }

  private stepPendingStormWavesV26(sharedDeferredKills?: Set<number>): void {
    if (this.pendingStormWaves.length === 0 || this.status !== 'playing') return;
    const ready: PendingNaturalGuardianWave[] = [];
    for (let i = this.pendingStormWaves.length - 1; i >= 0; i--) {
      if (this.pendingStormWaves[i]!.executeTick <= this.tick) {
        ready.push(this.pendingStormWaves[i]!);
        this.pendingStormWaves.splice(i, 1);
      }
    }
    if (ready.length === 0) return;
    ready.reverse(); // preserve enqueue order
    const localKills = sharedDeferredKills ?? new Set<number>();
    const orderedEnemies = [...this.enemies].sort((a, b) => a.uid - b.uid);
    for (const wave of ready) {
      const waveDmg = Math.max(0, Math.floor(wave.preDefMain * NATURAL_GUARDIAN_STORM_WAVE_RATIO + 1e-9));
      for (const e of orderedEnemies) {
        if (e.hp <= 0 || localKills.has(e.uid)) continue;
        if (e.invulnTicks > 0 || e.state === 'quick_rebound') continue;
        // Respect boss reflect / shield / deflect states cleanly
        if (e.def.aiStyle === 'anton_agnes_boss' && e.agnesEyeOpen) continue;
        if (e.def.aiStyle === 'anton_mateka_boss' && e.matekaShieldActive && (e.matekaBreakTicks ?? 0) <= 0) continue;
        if (e.spinDeflectActive || e.reflectMode === 'magical') continue;
        this.pushVisualDisasterV26(wave.element, e.x, e.y, wave.label);
        if (waveDmg > 0) {
          e.hp = Math.max(0, e.hp - waveDmg);
          this.totalDamageDealt += waveDmg;
          this.naturalGuardianStormDamageTotal += waveDmg;
          this.player.comboCount += 1;
          this.maxCombo = Math.max(this.maxCombo, this.player.comboCount);
          this.pushFloat(e.x, e.y, e.z + 78, waveDmg, 'white', wave.label, undefined, undefined, {
            source: 'other',
            targetUid: e.uid,
          });
          this.events.push({
            tick: this.tick,
            type: 'equipment_proc',
            targetUid: e.uid,
            value: waveDmg,
            x: e.x,
            y: e.y,
            z: e.z + 64,
            text: wave.label,
          });
          if (e.hp <= 0) localKills.add(e.uid);
        }
      }
    }
    if (!sharedDeferredKills && localKills.size > 0) {
      this.flushKilledEnemiesV26(localKills);
    }
  }

  private getFormalAccessoriesV26(): FormalAccessoryPiece[] {
    const formal = this.getEquipmentEffects().formalSlots;
    const out: FormalAccessoryPiece[] = [];
    for (const slot of ['bracelet', 'necklace', 'ring'] as const) {
      const item = formal[slot];
      if (!item) continue;
      out.push({
        uid: item.uid,
        slot,
        templateId: item.templateId,
        counterBonusPct: item.counterBonusPct,
      });
    }
    return out;
  }

  private ensureAffixStateV26(e: DungeonEnemyInstance): EnemyAffixRuntimeState {
    if (!e.affixState) e.affixState = createEnemyAffixRuntimeState();
    return e.affixState;
  }

  private cancelEnemyAffixHazardsV26(sourceUid: number): void {
    for (let i = this.activeAffixHazards.length - 1; i >= 0; i--) {
      if (this.activeAffixHazards[i]!.sourceUid === sourceUid) {
        this.activeAffixHazards.splice(i, 1);
      }
    }
  }

  /** V36 (ADR-5): Room-scoped player healing hard cap (Normal 200%, Boss 150%, Arena 60% MaxHP). */
  public getV36RoomHealCapHp(): number {
    if (this.isArenaMatch) return Math.round(this.player.maxHp * 0.6);
    const isBossRoom = this.getCurrentRoomDef().type === 'boss';
    return Math.round(this.player.maxHp * (isBossRoom ? 1.5 : 2.0));
  }

  /** V36 (ADR-5): Room-scoped player shield absorption cap (Normal 120%, Boss 100%, Arena 60% MaxHP). */
  public getV36RoomShieldCapHp(): number {
    if (this.isArenaMatch) return Math.round(this.player.maxHp * 0.6);
    const isBossRoom = this.getCurrentRoomDef().type === 'boss';
    return Math.round(this.player.maxHp * (isBossRoom ? 1.0 : 1.2));
  }

  /**
   * V36 (ADR-5): Apply room-capped healing to the player.
   * - Full HP strictly counts as 0 (does NOT burn room heal budget!).
   * - Arena applies 50% effectiveness conversion and hard-caps at 60% MaxHP.
   */
  public applyV36RoomCappedHeal(rawHealHp: number, label?: string): number {
    const p = this.player;
    if (this.weaponRules < 36 || rawHealHp <= 0 || p.hp <= 0) return 0;
    const missingHp = Math.max(0, p.maxHp - p.hp);
    if (missingHp <= 0) return 0;
    const effectiveRaw = this.isArenaMatch ? Math.floor(rawHealHp * 0.5) : Math.round(rawHealHp);
    const remainingBudget = Math.max(0, this.getV36RoomHealCapHp() - this.roomHealUsedHp);
    const actualHeal = Math.min(missingHp, effectiveRaw, remainingBudget);
    if (actualHeal <= 0) return 0;
    p.hp = Math.min(p.maxHp, p.hp + actualHeal);
    this.roomHealUsedHp += actualHeal;
    if (label) {
      this.pushFloat(p.x, p.y, 108, actualHeal, 'heal', label);
    }
    return actualHeal;
  }

  /** V36 (ADR-5): Grant a room-capped player damage shield (with optional super-armor while intact). */
  public grantV36RoomCappedShield(
    rawShieldHp: number,
    durationTicks: number,
    grantsSuperArmor = false,
    label?: string,
  ): number {
    if (this.weaponRules < 36 || rawShieldHp <= 0 || durationTicks <= 0) return 0;
    const effectiveRaw = this.isArenaMatch ? Math.floor(rawShieldHp * 0.5) : Math.round(rawShieldHp);
    const remainingBudget = Math.max(0, this.getV36RoomShieldCapHp() - this.roomShieldAbsorbedHp);
    const granted = Math.min(effectiveRaw, remainingBudget);
    if (granted <= 0) return 0;
    this.playerShieldHp = Math.max(this.playerShieldHp, granted);
    this.playerShieldTicks = Math.max(this.playerShieldTicks, durationTicks);
    if (grantsSuperArmor) this.playerShieldGrantsSuperArmor = true;
    if (label) {
      this.pushFloat(this.player.x, this.player.y, 114, granted, 'status', `${label} 护盾`);
    }
    return granted;
  }

  private applyV36PlayerShieldAbsorption(rawDamage: number): number {
    if (
      this.weaponRules < 36 ||
      rawDamage <= 0 ||
      this.playerShieldHp <= 0 ||
      this.playerShieldTicks <= 0
    ) {
      return rawDamage;
    }
    const remainingBudget = Math.max(0, this.getV36RoomShieldCapHp() - this.roomShieldAbsorbedHp);
    const absorbed = Math.min(rawDamage, this.playerShieldHp, remainingBudget);
    if (absorbed <= 0) return rawDamage;
    this.playerShieldHp -= absorbed;
    this.roomShieldAbsorbedHp += absorbed;
    if (this.playerShieldHp <= 0) {
      this.playerShieldHp = 0;
      this.playerShieldTicks = 0;
      this.playerShieldGrantsSuperArmor = false;
    }
    return Math.max(0, rawDamage - absorbed);
  }

  /** V36 (ADR-5): Compute active shared attack / dual-speed / DR aura modifiers for Companion APC `compIndex`. */
  public getCompanionSharedAuraV36(compIndex = 0): CompanionSharedAuraModsV36 {
    if (this.weaponRules < 36) {
      return { attackPct: 0, atkSpdPct: 0, moveSpdPct: 0, drRatio: 0, sources: [] };
    }
    const comp = this.companionApcs[compIndex];
    const cx = comp ? comp.x : this.player.x;
    const cy = comp ? comp.y : this.player.y;
    const fieldAura = this.skillPrimitives.collectCompanionSharedAuraV36(cx, cy);
    const parts: CompanionSharedAuraModsV36[] = [fieldAura];
    if (this.v36SlowHealCompAuraUntilTick >= this.tick && !fieldAura.sources.includes('crusader_slow_heal')) {
      parts.push({
        attackPct: 12,
        atkSpdPct: 0,
        moveSpdPct: 0,
        drRatio: 0,
        sources: ['crusader_slow_heal'],
      });
    }
    if (
      this.player.buffs.some((b) => b.id === 'buff_crusader_life_fountain' && b.remainingTicks > 0) &&
      !fieldAura.sources.includes('crusader_life_fountain')
    ) {
      parts.push({
        attackPct: 12,
        atkSpdPct: 16,
        moveSpdPct: 16,
        drRatio: 0,
        sources: ['crusader_life_fountain'],
      });
    }
    if (
      this.profile.jobId === 'crusader' &&
      this.profile.level >= 48 &&
      this.professionActions.state.crusaderMode === 'protection'
    ) {
      parts.push({
        attackPct: 25,
        atkSpdPct: 0,
        moveSpdPct: 0,
        drRatio: 0,
        sources: ['crusader_pass_belief_aura'],
      });
    }
    if (this.profile.jobId === 'nen_master' && this.profile.level >= 25) {
      parts.push({
        attackPct: 12,
        atkSpdPct: 0,
        moveSpdPct: 0,
        drRatio: 0,
        sources: ['nen_master_pass_solar_breath'],
      });
    }
    if (this.v36VoyageSupportAuraUntilTick >= this.tick) {
      parts.push({
        attackPct: this.v36VoyageSupportAuraAtkPct,
        atkSpdPct: this.v36VoyageSupportAuraSpdPct,
        moveSpdPct: this.v36VoyageSupportAuraSpdPct,
        drRatio: this.v36VoyageSupportAuraDrRatio,
        sources: ['voyage_support_aura'],
      });
    }
    return mergeCompanionSharedAurasV36(parts);
  }

  private activateV36VoyageCompanionAura(
    durationTicks: number,
    attackPct: number,
    spdPct: number,
    drRatio: number,
  ): void {
    this.v36VoyageSupportAuraUntilTick = Math.max(this.v36VoyageSupportAuraUntilTick, this.tick + durationTicks);
    this.v36VoyageSupportAuraAtkPct = Math.max(this.v36VoyageSupportAuraAtkPct, attackPct);
    this.v36VoyageSupportAuraSpdPct = Math.max(this.v36VoyageSupportAuraSpdPct, spdPct);
    this.v36VoyageSupportAuraDrRatio = Math.max(this.v36VoyageSupportAuraDrRatio, drRatio);
  }

  private hasActiveV36Summons(): boolean {
    if (this.skillPrimitives.getFieldSnapshots().some((f) => f.kind === 'summon_ai')) return true;
    if (this.summonedRobots.some((r) => r.remainingTicks > 0)) return true;
    return false;
  }

  private grantV36VoyageDeathDefyBuff(name: string, durationTicks = 1800): boolean {
    // ADR-5: Prevent seamless perpetual death-defy refresh (45s ICD > 30s buff, max 1 trigger per room).
    const VOYAGE_DEATH_DEFY_ICD_TICKS = 2700;
    if (this.v36VoyageDeathDefyRoomUsed || this.tick < this.v36VoyageDeathDefyCooldownUntilTick) {
      return false;
    }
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

  /** V36 (WS-5A ADR-5): Protagonist self-heal, shield, death-defy & companion aura hooks for support/immortal Voyages. */
  private applyV36VoyageCastSupportEffects(skill: SkillDefinition): void {
    const p = this.player;
    switch (skill.id) {
      case 'voy_shell_saint_G':
        this.activateV36VoyageCompanionAura(1800, 18, 12, 0.15);
        break;
      case 'voy_shell_saint_F':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.18), '复苏之光');
        this.grantV36VoyageDeathDefyBuff('复苏之光', 1800);
        this.activateV36VoyageCompanionAura(1080, 16, 12, 0.2);
        break;
      case 'voy_shell_saint_Q':
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.2), 360, true, '战意圣歌');
        this.activateV36VoyageCompanionAura(1080, 20, 14, 0.25);
        break;
      case 'voy_shell_saint_R':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.22), '返生颂歌');
        this.activateV36VoyageCompanionAura(1440, 24, 18, 0.25);
        break;
      case 'voy_violet_thread_G':
        this.activateV36VoyageCompanionAura(1800, 18, 10, 0.15);
        break;
      case 'voy_violet_thread_F': {
        const hadDoll = this.v35ClassSystems.consumeVioletDollV36(this.weaponRules);
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * (hadDoll ? 0.19 : 0.15)), '紧急召令');
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.18), 300, false, '人偶护盾');
        this.activateV36VoyageCompanionAura(960, 20, 12, 0.2);
        break;
      }
      case 'voy_violet_thread_H':
        p.invulnTicks = Math.max(p.invulnTicks, 36);
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.24), 240, true, '林中小屋');
        this.activateV36VoyageCompanionAura(720, 14, 10, 0.4);
        break;
      case 'voy_violet_thread_R':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.2), '人偶剧场');
        this.grantV36VoyageDeathDefyBuff('人偶剧场庇护', 1800);
        this.activateV36VoyageCompanionAura(1440, 24, 16, 0.25);
        break;
      case 'voy_tide_lyre_S':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.12), '可爱节拍');
        this.activateV36VoyageCompanionAura(960, 18, 16, 0.2);
        break;
      case 'voy_tide_lyre_D':
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.2), 360, true, '海弦鸣唱');
        this.activateV36VoyageCompanionAura(1080, 20, 16, 0.25);
        break;
      case 'voy_tide_lyre_R':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.2), '唯我璀璨');
        this.grantV36VoyageDeathDefyBuff('神兽乐章庇护', 1800);
        this.activateV36VoyageCompanionAura(1440, 24, 18, 0.25);
        break;
      case 'voy_moon_shield_D': {
        const wings = this.v35ClassSystems.consumeMoonSeraphWingsV36(this.weaponRules);
        const bonusHeal = 0.12 + wings * 0.01;
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * bonusHeal), '六翼圣使拍地');
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.25), 360, true, '六翼圣使护盾');
        this.activateV36VoyageCompanionAura(1200, 22, 30, 0.3);
        break;
      }
      case 'voy_moon_shield_F':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.1), '月盾庇佑');
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.22), 300, true, '神光壁垒');
        this.activateV36VoyageCompanionAura(960, 18, 20, 0.35);
        break;
      case 'voy_wing_commander_F':
      case 'voy_wing_commander_Q':
        this.applyV36RoomCappedHeal(Math.round(p.maxHp * 0.08), '协战模件');
        this.grantV36RoomCappedShield(Math.round(p.maxHp * 0.15), 240, false, '战术保护模件');
        this.activateV36VoyageCompanionAura(960, 16, 12, 0.2);
        break;
      case 'voy_rime_sail_G':
        this.grantV36VoyageDeathDefyBuff('不死之身', 1800);
        break;
      default:
        break;
    }
  }

  private applyV36VoyageChargeBonusEffects(
    charged: ReturnType<VoyageCharge['hit']>,
    target: DungeonEnemyInstance,
  ): void {
    if (!charged) return;
    const p = this.player;
    if (charged.tacticalEffect === 'chorus_heal_shield') {
      this.applyV36RoomCappedHeal(Math.round(p.maxHp * (charged.healPct ?? 0.08)), '协奏庇护');
      this.grantV36RoomCappedShield(
        Math.round(p.maxHp * 0.12),
        charged.shieldTicks ?? 180,
        true,
        '协奏霸体',
      );
      this.activateV36VoyageCompanionAura(charged.companionAuraTicks ?? 180, 12, 10, 0.18);
    } else if (charged.tacticalEffect === 'mark_backstep_crit') {
      this.v36VoyageGuaranteedCritUntilTick = this.tick + (charged.guaranteedCritTicks ?? 180);
      p.x = clamp(target.x - target.facing * 52, WALKABLE_X_MIN + 20, this.roomGeometry.walkXMax - 20);
      p.facing = p.x <= target.x ? 1 : -1;
    }
    if (charged.releaseTeamAtkPct && charged.releaseTeamDurationTicks) {
      this.activateV36VoyageCompanionAura(
        charged.releaseTeamDurationTicks,
        charged.releaseTeamAtkPct,
        10,
        0.12,
      );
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
    if (charged.releaseStatus && target.hp > 0) {
      this.buildProfessionCallbacksV27().applyStatusToEnemy?.(
        target,
        charged.releaseStatus,
        180,
        Math.max(120, Math.round(p.maxHp * 0.01)),
        charged.label,
      );
    }
  }

  /**
   * Unified player lethal adjudication (Q01 + Q02 + V36 ADR-5 Life Fountain):
   * - Under rules >= 36, Crusader Life Fountain resolves FIRST (before Sacred Blessing potion,
   *   zero potion deducted, restores 35% HP + 30t invuln, forbidden in Death Tower & Arena,
   *   single settlement per tick via `lethalResolvedTick === this.tick`).
   * - Falls back to Sacred Blessing auto-revive cleanly while preserving Death Tower & Arena exclusions.
   */
  private resolvePlayerLethalV26(
    recap: Omit<DeathRecapInfo, 'roomCoord' | 'revivesRemaining'>
  ): 'alive' | 'revived' | 'dead' {
    const p = this.player;
    if (this.weaponRules >= 36 && this.lethalResolvedTick === this.tick) {
      if (p.hp <= 0) p.hp = Math.max(1, this.lethalResolvedRestoreHp || Math.round(p.maxHp * 0.35));
      return 'revived';
    }
    if (p.hp > 0 || this.status !== 'playing') return 'alive';

    if (this.weaponRules >= 36 && !this.isDeathTower && !this.isArenaMatch) {
      const lfIdx = p.buffs.findIndex(
        (b) =>
          (b.id === 'buff_crusader_life_fountain' || b.id === 'buff_voyage_death_defy') &&
          b.remainingTicks > 0,
      );
      if (lfIdx >= 0) {
        const savedBuff = p.buffs[lfIdx]!;
        const reviveHp = Math.max(1, Math.round(p.maxHp * 0.35));
        this.lethalResolvedTick = this.tick;
        this.lethalResolvedRestoreHp = reviveHp;
        p.buffs.splice(lfIdx, 1);
        if (savedBuff.id === 'buff_voyage_death_defy') {
          this.v36VoyageDeathDefyRoomUsed = true;
          this.v36VoyageDeathDefyCooldownUntilTick = Math.max(
            this.v36VoyageDeathDefyCooldownUntilTick,
            this.tick + 2700,
          );
        }
        this.lifeFountainUsedInRun += 1;
        p.hp = reviveHp;
        p.invulnTicks = Math.max(p.invulnTicks, 30);
        if (p.state === 'downed' || p.state === 'hitstun') {
          p.state = 'idle';
          p.hitstunTicks = 0;
          p.downedTicks = 0;
        }
        const saveLabel = savedBuff.id === 'buff_crusader_life_fountain' ? '灵泉复苏免死' : `${savedBuff.name}免死`;
        this.pushFloat(p.x, p.y, 122, reviveHp, 'heal', `✨ ${saveLabel}触发：回血 35% + 30刻无敌!`);
        this.events.push({
          tick: this.tick,
          type: 'skill_cast',
          skillId: savedBuff.id === 'buff_crusader_life_fountain' ? 'crusader_life_fountain' : 'voyage_death_defy',
          x: p.x,
          y: p.y,
          z: 0,
          value: reviveHp,
          text: saveLabel,
        });
        return 'revived';
      }
    }

    const canAutoRevive =
      !this.isDeathTower &&
      !(this.isArenaMatch && this.weaponRules >= 15) &&
      (this.profile.consumables.sacredBlessing ?? 0) > 0;
    if (canAutoRevive) {
      this.lethalResolvedTick = this.tick;
      this.lethalResolvedRestoreHp = p.maxHp;
      this.profile.consumables.sacredBlessing = (this.profile.consumables.sacredBlessing ?? 0) - 1;
      p.hp = p.maxHp;
      p.mp = p.maxMp;
      p.invulnTicks = 120;
      if (this.weaponRules >= 26) {
        p.statuses = [];
        this.playerCcImmunityUntil = {};
        this.prevPlayerDirMask = 0;
        this.statusCleanseImmunityUntil = 0;
        this.worldToyCooldownTicks = 0;
        this.resetPlayerProtection();
      }
      if (this.weaponRules >= 34) {
        this.clearV34TransientOnInterrupt();
      }
      if (this.weaponRules >= 35) {
        this.v35ClassSystems.reset();
        this.v35SuperArmorUntilTick = 0;
        p.downedBounceTick = undefined;
      }
      this.pushFloat(p.x, p.y, 118, 0, 'heal', '✨ 神圣祝福药水触发：原地满血复活!');
      return 'revived';
    }

    this.status = 'player_dead';
    this.skillPrimitives.discardBloodSword(p.buffs);
    p.activeSkill = null;
    this.clearWarpGrabState();
    if (this.weaponRules >= 34) {
      this.clearV34TransientOnInterrupt();
    }
    p.activeHitboxes = [];
    p.tempestRoute = undefined;
    p.gauntletScale = undefined;
    p.state = 'downed';
    this.deathRecap = {
      ...recap,
      roomCoord: this.currentRoomCoord,
      revivesRemaining: this.revivesRemaining,
    };
    return 'dead';
  }

  private applyAffixDamageToPlayerV26(
    damage: number,
    sourceLabel: string,
    moveLabel: string,
    statusReq?: { type: import('./types').StatusType; durationTicks: number }
  ): void {
    const p = this.player;
    if (this.status !== 'playing' || p.hp <= 0) return;
    if (p.invulnTicks > 0 || p.state === 'quick_rebound') return;

    const hpBefore = p.hp;
    const wheelShieldDr = this.weaponRules >= 28 ? this.tacticalWheel.getShieldDamageReductionRatio(this.tick) : 0;
    const scaledDamage = damage > 0 ? Math.max(1, Math.round(damage * (1 - wheelShieldDr))) : 0;
    if (scaledDamage > 0) {
      const postMech = this.applyV36PlayerShieldAbsorption(this.applyMountedAt5tAbsorption(scaledDamage));
      if (postMech > 0) {
        p.hp = Math.max(0, p.hp - postMech);
      }
      this.hitsTaken += 1;
      this.screenShakeTicks = Math.max(this.screenShakeTicks, 6);
      this.screenShakeIntensity = Math.max(this.screenShakeIntensity, 5);
      this.pushFloat(p.x, p.y, 102, scaledDamage, 'status', moveLabel);
    }
    const actualLost = Math.max(0, hpBefore - p.hp);

    if (p.hp <= 0) {
      this.resolvePlayerLethalV26({
        attackerName: sourceLabel,
        moveLabel,
        lowAttack: false,
        counterplayTip: '留意词缀预警并及时移出危险区域或通过对应反制打断。',
      });
      return;
    }

    // Q04: Confirmed direct affix damage (>0) triggers existing player Electrocution
    // strictly BEFORE applying any new status from this same affix hit.
    if (damage > 0 && p.statuses) {
      const elecInst = p.statuses.find((s) => s.type === 'electrocution' && s.remainingTriggers > 0);
      const elecSource = elecInst?.sourceLabel;
      const elecInflicted = elecInst?.inflictedTick;
      const elecDmg = triggerElectrocutionOnHit(p.statuses);
      if (elecDmg > 0) {
        p.hp = Math.max(0, p.hp - elecDmg);
        this.pushFloat(p.x, p.y, 108, elecDmg, 'status', '感电', undefined, undefined, {
          source: 'status',
          targetUid: 0,
          statusType: 'electrocution',
        });
        if (p.hp <= 0) {
          this.resolvePlayerLethalV26({
            attackerName: elecSource ?? sourceLabel,
            moveLabel: `感电附加伤害 (施加刻 #${elecInflicted ?? 0} · 触发 #${this.tick})`,
            lowAttack: false,
            counterplayTip: '感电状态下每次直击都会追加感电伤害，使用旅者的甘露净化异常或规避后续直击。',
          });
          return;
        }
      }
    }

    if (statusReq && p.statuses) {
      const preHitFrozen = this.weaponRules >= 34 && hasActiveStatus(p.statuses, 'freeze');
      const preHitFreezeRem =
        this.weaponRules >= 34
          ? (p.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0)?.remainingTicks ?? 0)
          : 0;
      const preHitBurn = this.weaponRules >= 34 ? snapshotActiveBurnV34(p.statuses) : null;
      const res = applyStatusToPlayerV26(
        p.statuses,
        this.playerCcImmunityUntil,
        {
          type: statusReq.type,
          baseChance: 1.0,
          sourceLevel: this.dungeon.recommendedLevel[1],
          playerLevel: this.profile.level,
          playerStatusResist:
            this.weaponRules >= 34
              ? computePlayerStatusResistV34(this.profile, this.gearBonus, p.buffs, statusReq.type)
              : 0,
          playerInvuln: false,
          hitDamage: Math.max(1, actualLost || damage),
          durationTicks: statusReq.durationTicks,
          sourceLabel,
          currentTick: this.tick,
          skipEmbeddedShatter: this.weaponRules >= 34,
          cleanseImmunityUntil: this.weaponRules >= 34 ? this.statusCleanseImmunityUntil : undefined,
          targetFacing: this.weaponRules >= 34 ? p.facing : undefined,
          targetActionState: this.weaponRules >= 34 ? p.state : undefined,
          maxPoisonInstances: this.weaponRules >= 34 ? MAX_POISON_INSTANCES_V34 : undefined,
        },
        this.rng.combat
      );
      let shatterDamage = res.shatterDamage;
      let shatterLabel = res.displayName;
      if (this.weaponRules >= 34) {
        const shatter = resolveFreezeShatterV34({
          preHitFrozen,
          preHitFreezeRemainingTicks: preHitFreezeRem,
          preHitBurn,
          statuses: p.statuses,
          appliedOutcomes: [
            {
              type: statusReq.type,
              applied: res.applied,
              tickDamage: res.appliedTickDamage,
              durationTicks: res.appliedDurationTicks,
            },
          ],
          selectedElement: null,
          triggerHitDamage: Math.max(1, actualLost || damage),
          basePoiseDamage: 0,
          tick: this.tick,
          targetUid: 0,
          playerHit: true,
          x: p.x,
          y: p.y,
          z: p.z + 60,
          sourceLabel,
          lastShatterTick: this.playerLastShatterTick,
          playerCcImmunityUntil: this.playerCcImmunityUntil,
        });
        if (shatter.triggered) {
          this.playerLastShatterTick = this.tick;
          if (preHitFrozen) this.playerCcImmunityUntil.freeze = this.tick + PLAYER_CC_IMMUNITY_TICKS;
          shatterDamage = shatter.shatterDamage;
          shatterLabel = shatter.displayName;
          if (shatter.event) this.events.push(shatter.event);
        }
      }
      if (shatterDamage > 0) {
        p.hp = Math.max(0, p.hp - shatterDamage);
        this.pushFloat(p.x, p.y, 114, shatterDamage, 'status', shatterLabel);
        if (p.hp <= 0) {
          this.resolvePlayerLethalV26({
            attackerName: sourceLabel,
            moveLabel: `${shatterLabel} (触发 #${this.tick})`,
            lowAttack: false,
            counterplayTip: '避免冰冻与灼烧叠加触发破冰融化，或使用旅者的甘露净化异常。',
          });
          return;
        }
      } else if (res.applied) {
        this.pushFloat(p.x, p.y, 114, 0, 'status', res.displayName);
      }
    }
  }

  private stepChampionAffixesV26(): void {
    if (this.status !== 'playing') return;
    const p = this.player;
    const maxTokens = maxThreatSeatsForDifficulty(this.difficulty);
    const vp = this.logicalViewport;
    const walkXMax = this.roomGeometry.walkXMax;
    const worldW = this.roomGeometry.worldWidth;
    let activeAttackers =
      this.weaponRules >= 28
        ? this.threatLedger.activeCount()
        : this.enemies.filter((en) => en.aiState === 'windup' || en.aiState === 'active_attack').length +
          this.activeAffixHazards.filter((h) => h.consumesToken).length +
          this.explosiveCorpseBombs.length;

    // 0. Q06 + Q07 + C1-03: Promote queued explosive corpse bombs FIFO while room threat tokens remain (and in viewport under v28)!
    while (activeAttackers < maxTokens && this.pendingExplosiveBombs.length > 0) {
      const nextBomb = this.pendingExplosiveBombs[0]!;
      if (this.weaponRules >= 28) {
        const seat = this.threatLedger.tryReserve({
          sourceUid: nextBomb.sourceUid,
          attackCycle: ++this.attackCycleCounter,
          kind: 'corpse_bomb',
          tick: this.tick,
          maxSeats: maxTokens,
          viewport: vp,
          body: { x: nextBomb.x, halfW: 24 },
          worldWidth: worldW,
          recordTrace: this.recordThreatTrace,
        });
        if (!seat.granted) break;
        nextBomb.threatOwnerKey = seat.ownerKey;
      }
      const bomb = this.pendingExplosiveBombs.shift()!;
      if (bomb.deferred) {
        bomb.createdTick = this.tick;
        bomb.deferred = false;
      }
      this.explosiveCorpseBombs.push(bomb);
      activeAttackers = this.weaponRules >= 28 ? this.threatLedger.activeCount() : activeAttackers + 1;
      this.events.push({
        tick: this.tick,
        type: 'boss_cue',
        text: 'affix_explosive',
        targetUid: bomb.sourceUid,
        x: bomb.x,
        y: bomb.y,
        z: 0,
      });
    }
    for (const queued of this.pendingExplosiveBombs) {
      queued.deferred = true;
    }

    // 1. Tick per-enemy affix timers, vampiric regen, and hazard initiation
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.affixes.length === 0) continue;
      const st = this.ensureAffixStateV26(e);

      if (e.affixes.includes('vampiric')) {
        st.vampiricBlocked = isVampiricHealingBlocked(e.statuses);
        if (e.hp < e.maxHp) {
          st.vampiricRegenTimer -= 1;
          if (st.vampiricRegenTimer <= 0) {
            st.vampiricRegenTimer = AFFIX_CONSTANTS.VAMPIRIC_REGEN_PERIOD_TICKS;
            const heal = computeVampiricPeriodicHeal(e.hp, e.maxHp, e.statuses);
            if (heal > 0) {
              e.hp += heal;
              this.pushFloat(e.x, e.y, 94, heal, 'heal', '汲血再生');
            }
          }
        } else {
          st.vampiricRegenTimer = AFFIX_CONSTANTS.VAMPIRIC_REGEN_PERIOD_TICKS;
        }
      }

      if (st.icyAuraCooldown > 0) st.icyAuraCooldown -= 1;
      if (st.lightningShellCooldown > 0) st.lightningShellCooldown -= 1;
      if (st.darkBlindCooldown > 0) st.darkBlindCooldown -= 1;
      if (st.blinkStepCooldown > 0) st.blinkStepCooldown -= 1;
      if (st.gravityWellCooldown > 0) st.gravityWellCooldown -= 1;

      const hardIncapacitated =
        e.state === 'groggy' ||
        e.toughness.phase === 'groggy' ||
        e.statuses.some(hardControlActive);
      const onScreen = isEnemyOnScreenForHazard(e.x, e.def.hurtboxHalfW, vp.left, vp.right);
      if (!onScreen) continue;

      const hasPendingKind = (kind: ActiveAffixHazard['kind']) =>
        this.activeAffixHazards.some((h) => h.sourceUid === e.uid && h.kind === kind);

      // F02: Reserve persistent ThreatQuotaLedger seat under v28+ so cross-tick concurrency strictly obeys maxTokens!
      const reserveAffixSeat = (x: number, halfW: number): { granted: boolean; ownerKey?: string } => {
        if (this.weaponRules >= 28) {
          const seat = this.threatLedger.tryReserve({
            sourceUid: e.uid,
            attackCycle: ++this.attackCycleCounter,
            kind: 'affix_hazard',
            tick: this.tick,
            maxSeats: maxTokens,
            viewport: vp,
            body: { x, halfW },
            worldWidth: worldW,
            recordTrace: this.recordThreatTrace,
          });
          if (!seat.granted) return { granted: false };
          activeAttackers = this.threatLedger.activeCount();
          return { granted: true, ownerKey: seat.ownerKey };
        }
        if (activeAttackers >= maxTokens) return { granted: false };
        activeAttackers += 1;
        return { granted: true };
      };

      // Lightning Shell triggers on 3 direct hits even during hitstun (only groggy/death/hard-CC suppresses!)
      if (
        !hardIncapacitated &&
        e.affixes.includes('lightning_shell') &&
        st.lightningShellCharges >= AFFIX_CONSTANTS.LIGHTNING_SHELL_HITS_REQUIRED &&
        st.lightningShellCooldown <= 0 &&
        activeAttackers < maxTokens &&
        !hasPendingKind('lightning_shell')
      ) {
        const seat = reserveAffixSeat(e.x, e.def.hurtboxHalfW);
        if (seat.granted) {
          st.lightningShellCharges = 0;
          st.lightningShellCooldown = AFFIX_CONSTANTS.LIGHTNING_SHELL_COOLDOWN_TICKS;
          this.activeAffixHazards.push({
            id: this.nextAffixHazardId++,
            kind: 'lightning_shell',
            sourceUid: e.uid,
            sourceName: `${e.def.name}·雷壳`,
            x: p.x,
            y: p.y,
            facing: e.facing,
            radiusPx: AFFIX_CONSTANTS.LIGHTNING_SHELL_RADIUS_PX,
            phase: 'telegraph',
            remainingTicks: AFFIX_CONSTANTS.LIGHTNING_SHELL_TELEGRAPH_TICKS,
            maxTicks: AFFIX_CONSTANTS.LIGHTNING_SHELL_TELEGRAPH_TICKS,
            damage: Math.max(1, Math.round(e.atkPower * 0.9)),
            consumesToken: true,
            threatOwnerKey: seat.ownerKey,
          });
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'affix_lightning_shell',
            targetUid: e.uid,
            x: p.x,
            y: p.y,
            z: 0,
          });
        }
      }

      const incapacitated =
        hardIncapacitated ||
        e.state === 'airborne' ||
        e.state === 'downed' ||
        e.state === 'hitstun';
      if (incapacitated) continue;

      const distToPlayer = Math.hypot(p.x - e.x, p.y - e.y);

      if (
        e.affixes.includes('icy_aura') &&
        st.icyAuraCooldown <= 0 &&
        activeAttackers < maxTokens &&
        !hasPendingKind('icy_aura')
      ) {
        const seat = reserveAffixSeat(e.x, e.def.hurtboxHalfW);
        if (seat.granted) {
          st.icyAuraCooldown = AFFIX_CONSTANTS.ICY_AURA_COOLDOWN_TICKS;
          this.activeAffixHazards.push({
            id: this.nextAffixHazardId++,
            kind: 'icy_aura',
            sourceUid: e.uid,
            sourceName: `${e.def.name}·冰环`,
            x: e.x,
            y: e.y,
            facing: e.facing,
            radiusPx: AFFIX_CONSTANTS.ICY_AURA_RADIUS_PX,
            phase: 'telegraph',
            remainingTicks: AFFIX_CONSTANTS.ICY_AURA_TELEGRAPH_TICKS,
            maxTicks: AFFIX_CONSTANTS.ICY_AURA_TELEGRAPH_TICKS,
            damage: 0,
            consumesToken: true,
            threatOwnerKey: seat.ownerKey,
          });
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'affix_icy_aura',
            targetUid: e.uid,
            x: e.x,
            y: e.y,
            z: 0,
          });
        }
      }

      if (
        e.affixes.includes('dark_blind') &&
        st.darkBlindCooldown <= 0 &&
        distToPlayer <= AFFIX_CONSTANTS.DARK_BLIND_TRIGGER_RANGE_PX &&
        activeAttackers < maxTokens &&
        !hasPendingKind('dark_blind')
      ) {
        const seat = reserveAffixSeat(e.x, e.def.hurtboxHalfW);
        if (seat.granted) {
          st.darkBlindCooldown = AFFIX_CONSTANTS.DARK_BLIND_COOLDOWN_TICKS;
          this.activeAffixHazards.push({
            id: this.nextAffixHazardId++,
            kind: 'dark_blind',
            sourceUid: e.uid,
            sourceName: `${e.def.name}·暗幕`,
            x: e.x,
            y: e.y,
            facing: p.x >= e.x ? 1 : -1,
            radiusPx: AFFIX_CONSTANTS.DARK_BLIND_WIDTH_PX,
            halfW: AFFIX_CONSTANTS.DARK_BLIND_WIDTH_PX / 2,
            halfY: AFFIX_CONSTANTS.DARK_BLIND_HEIGHT_PX / 2,
            phase: 'telegraph',
            remainingTicks: AFFIX_CONSTANTS.DARK_BLIND_TELEGRAPH_TICKS,
            maxTicks: AFFIX_CONSTANTS.DARK_BLIND_TELEGRAPH_TICKS,
            damage: 0,
            consumesToken: true,
            threatOwnerKey: seat.ownerKey,
          });
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'affix_dark_blind',
            targetUid: e.uid,
            x: e.x,
            y: e.y,
            z: 0,
          });
        }
      }

      if (
        e.affixes.includes('gravity_well') &&
        st.gravityWellCooldown <= 0 &&
        activeAttackers < maxTokens &&
        !hasPendingKind('gravity_well')
      ) {
        const seat = reserveAffixSeat(e.x, e.def.hurtboxHalfW);
        if (seat.granted) {
          st.gravityWellCooldown = AFFIX_CONSTANTS.GRAVITY_WELL_COOLDOWN_TICKS;
          this.activeAffixHazards.push({
            id: this.nextAffixHazardId++,
            kind: 'gravity_well',
            sourceUid: e.uid,
            sourceName: `${e.def.name}·重力井`,
            x: p.x,
            y: p.y,
            facing: e.facing,
            radiusPx: AFFIX_CONSTANTS.GRAVITY_WELL_RADIUS_PX,
            phase: 'telegraph',
            remainingTicks: AFFIX_CONSTANTS.GRAVITY_WELL_TELEGRAPH_TICKS,
            maxTicks: AFFIX_CONSTANTS.GRAVITY_WELL_TELEGRAPH_TICKS,
            damage: 0,
            consumesToken: true,
            threatOwnerKey: seat.ownerKey,
          });
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'affix_gravity_well',
            targetUid: e.uid,
            x: p.x,
            y: p.y,
            z: 0,
          });
        }
      }

      if (
        e.affixes.includes('blink_step') &&
        st.blinkStepCooldown <= 0 &&
        !hasActiveStatus(e.statuses, 'immobilize') &&
        distToPlayer >= AFFIX_CONSTANTS.BLINK_STEP_MIN_DIST_PX &&
        distToPlayer <= AFFIX_CONSTANTS.BLINK_STEP_MAX_DIST_PX &&
        !hasPendingKind('blink_step')
      ) {
        const dest = computeBlinkStepDestination(e.x, p.x, p.y, walkXMax, worldW, vp.left, vp.right);
        if (dest) {
          st.blinkStepCooldown = AFFIX_CONSTANTS.BLINK_STEP_COOLDOWN_TICKS;
          this.activeAffixHazards.push({
            id: this.nextAffixHazardId++,
            kind: 'blink_step',
            sourceUid: e.uid,
            sourceName: `${e.def.name}·闪步`,
            x: dest.x,
            y: dest.y,
            originX: e.x,
            originY: e.y,
            facing: e.facing,
            radiusPx: 40,
            phase: 'telegraph',
            remainingTicks: AFFIX_CONSTANTS.BLINK_STEP_TELEGRAPH_TICKS,
            maxTicks: AFFIX_CONSTANTS.BLINK_STEP_TELEGRAPH_TICKS,
            damage: 0,
            consumesToken: false,
          });
          this.events.push({
            tick: this.tick,
            type: 'boss_cue',
            text: 'affix_blink_step',
            targetUid: e.uid,
            x: dest.x,
            y: dest.y,
            z: 0,
          });
        }
      }
    }

    // 2. Advance active affix hazards
    for (let i = this.activeAffixHazards.length - 1; i >= 0; i--) {
      const h = this.activeAffixHazards[i]!;
      const source = this.enemies.find((en) => en.uid === h.sourceUid);
      if (
        !source ||
        source.hp <= 0 ||
        source.state === 'groggy' ||
        source.statuses.some(hardControlActive)
      ) {
        if (this.weaponRules >= 28 && h.consumesToken) {
          if (h.threatOwnerKey) this.threatLedger.release(h.threatOwnerKey);
          else this.threatLedger.releaseBySource(h.sourceUid, 'affix_hazard');
        }
        this.activeAffixHazards.splice(i, 1);
        continue;
      }

      // C1-03 + F02: Offscreen ground hazard telegraph releases seat & resets full warning upon re-entry!
      if (this.weaponRules >= 28 && h.phase === 'telegraph' && (h.x + h.radiusPx < vp.left || h.x - h.radiusPx > vp.right)) {
        if (h.threatOwnerKey) {
          this.threatLedger.release(h.threatOwnerKey);
          h.threatOwnerKey = undefined;
        }
        h.remainingTicks = h.maxTicks;
        continue;
      }
      if (this.weaponRules >= 28 && h.consumesToken && !h.threatOwnerKey) {
        const reSeat = this.threatLedger.tryReserve({
          sourceUid: h.sourceUid,
          attackCycle: ++this.attackCycleCounter,
          kind: 'affix_hazard',
          tick: this.tick,
          maxSeats: maxTokens,
          viewport: vp,
          body: { x: h.x, halfW: 24 },
          worldWidth: worldW,
          recordTrace: this.recordThreatTrace,
        });
        if (!reSeat.granted) continue;
        h.threatOwnerKey = reSeat.ownerKey;
      }

      if (h.kind === 'icy_aura') {
        h.x = source.x;
        h.y = source.y;
      } else if (h.kind === 'dark_blind') {
        h.x = source.x;
        h.y = source.y;
      } else if (h.kind === 'gravity_well' && h.phase === 'active') {
        applyGravityWellPullTick(p, h, walkXMax);
      }

      h.remainingTicks -= 1;
      if (h.remainingTicks > 0) continue;

      if (h.kind === 'gravity_well' && h.phase === 'telegraph') {
        h.phase = 'active';
        h.remainingTicks = AFFIX_CONSTANTS.GRAVITY_WELL_PULL_TICKS;
        h.maxTicks = AFFIX_CONSTANTS.GRAVITY_WELL_PULL_TICKS;
        continue;
      }

      if (this.weaponRules >= 28 && h.consumesToken) {
        if (h.threatOwnerKey) this.threatLedger.release(h.threatOwnerKey);
        else this.threatLedger.releaseBySource(h.sourceUid, 'affix_hazard');
      }
      this.activeAffixHazards.splice(i, 1);

      if (h.kind === 'icy_aura') {
        if (Math.hypot(p.x - h.x, p.y - h.y) <= h.radiusPx) {
          this.applyAffixDamageToPlayerV26(0, h.sourceName, '冰环脉冲', {
            type: 'slow',
            durationTicks: AFFIX_CONSTANTS.ICY_AURA_SLOW_TICKS,
          });
        }
      } else if (h.kind === 'lightning_shell') {
        if (Math.hypot(p.x - h.x, p.y - h.y) <= h.radiusPx) {
          this.applyAffixDamageToPlayerV26(h.damage, h.sourceName, '雷壳放电', {
            type: 'electrocution',
            durationTicks: AFFIX_CONSTANTS.LIGHTNING_SHELL_SHOCK_TICKS,
          });
        }
      } else if (h.kind === 'dark_blind') {
        if (isInsideDarkBlindRect(h.x, h.y, h.facing, p.x, p.y)) {
          this.applyAffixDamageToPlayerV26(0, h.sourceName, '暗幕致盲', {
            type: 'blind',
            durationTicks: AFFIX_CONSTANTS.DARK_BLIND_DURATION_TICKS,
          });
        }
      } else if (h.kind === 'blink_step') {
        if (!hasActiveStatus(source.statuses, 'immobilize')) {
          source.x = clamp(h.x, WALKABLE_X_MIN + 24, walkXMax - 24);
          source.y = clamp(h.y, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
          source.facing = p.x >= source.x ? 1 : -1;
          source.aiState = 'idle';
          source.aiCooldownTicks = Math.max(source.aiCooldownTicks, 18);
          this.pushFloat(source.x, source.y, 72, 0, 'status', '闪步');
        }
      } else if (h.kind === 'gravity_well') {
        if (Math.hypot(p.x - h.x, p.y - h.y) <= AFFIX_CONSTANTS.GRAVITY_WELL_CENTER_IMMOB_RADIUS_PX) {
          this.applyAffixDamageToPlayerV26(0, h.sourceName, '重力收束', {
            type: 'immobilize',
            durationTicks: AFFIX_CONSTANTS.GRAVITY_WELL_IMMOB_TICKS,
          });
        }
      }
    }

    // 3. Advance independent explosive corpse bombs (108 ticks -> detonate ONCE, no infinite chain!)
    for (let i = this.explosiveCorpseBombs.length - 1; i >= 0; i--) {
      const bomb = this.explosiveCorpseBombs[i]!;
      if ((bomb.createdTick ?? -1) >= this.tick) continue;
      // C1-03: Offscreen ground bomb suspends & requires full warning after re-entering viewport!
      if (this.weaponRules >= 28 && (bomb.x + bomb.radiusPx < vp.left || bomb.x - bomb.radiusPx > vp.right)) {
        bomb.remainingTicks = AFFIX_CONSTANTS.EXPLOSIVE_FUSE_TICKS;
        continue;
      }
      bomb.remainingTicks -= 1;
      if (bomb.remainingTicks > 0) continue;
      if (this.weaponRules >= 28) {
        if (bomb.threatOwnerKey) this.threatLedger.release(bomb.threatOwnerKey);
        else this.threatLedger.releaseBySource(bomb.sourceUid, 'corpse_bomb');
      }
      this.explosiveCorpseBombs.splice(i, 1);

      if (Math.hypot(p.x - bomb.x, p.y - bomb.y) <= bomb.radiusPx) {
        this.applyAffixDamageToPlayerV26(bomb.playerDamage, `${bomb.sourceName}·爆裂`, '爆裂自爆');
      }
      const bombKills: DungeonEnemyInstance[] = [];
      for (const en of this.enemies) {
        if (en.hp <= 0 || en.invulnTicks > 0) continue;
        if (Math.hypot(en.x - bomb.x, en.y - bomb.y) <= bomb.radiusPx) {
          const ratio =
            en.def.tier === 'boss'
              ? AFFIX_CONSTANTS.EXPLOSIVE_BOSS_PCT
              : AFFIX_CONSTANTS.EXPLOSIVE_MOB_PCT;
          const dmg = Math.max(1, Math.floor(en.maxHp * ratio));
          en.hp = Math.max(0, en.hp - dmg);
          this.totalDamageDealt += dmg;
          this.pushFloat(en.x, en.y, en.z + 68, dmg, 'status', '爆裂溅伤');
          if (en.hp <= 0) bombKills.push(en);
        }
      }
      for (const dead of bombKills) {
        const idx = this.enemies.indexOf(dead);
        if (idx >= 0) {
          this.handleEnemyKilled(dead, true); // killedByExplosion=true -> NEVER triggers infinite chain!
          this.enemies.splice(idx, 1);
        }
      }
    }
  }

  /** F07: Advance all 11 Regional Environment Mechanics live under v28+! */
  private stepRegionalEnvironmentV28(spaceEdge: boolean, attackEdge: boolean): void {
    const env = this.regionalEnv;
    if (!env) return;
    const p = this.player;
    const nearObj = Math.hypot(p.x - env.interactionPoint.x, p.y - env.interactionPoint.y) <= 150;
    const kind = env.def.kind;

    if (kind === 'totem_delay' || kind === 'candelabra_veil' || kind === 'shadow_seal_pillar' || kind === 'puppet_strings' || kind === 'shield_generator') {
      if (!env.destroyed && nearObj && attackEdge) {
        const res = env.damageObject(80);
        if (res.destroyedNow) {
          if (kind === 'totem_delay') {
            for (const en of this.enemies) {
              en.aiCooldownTicks += Math.round(en.aiCooldownTicks * (env.goblinNextWindupDelayPct / 100) + 12);
            }
            this.pushFloat(env.def.x, env.def.y, 90, 0, 'poise_break', '★ 图腾击毁！敌人起手延缓 +20%！');
          } else if (kind === 'candelabra_veil') {
            this.pushFloat(env.def.x, env.def.y, 90, 0, 'poise_break', '★ 烛台点亮！暗幕散去！');
          } else if (kind === 'shadow_seal_pillar') {
            this.kageSealBrokenInRun = true;
            this.pushFloat(env.def.x, env.def.y, 90, 0, 'poise_break', '★ 暗影封印柱粉碎！领主防御削弱！');
          } else if (kind === 'puppet_strings') {
            for (const en of this.enemies) {
              if (en.aiState === 'windup') {
                en.aiState = 'idle';
                en.aiTick = 0;
              }
            }
            this.pushFloat(env.def.x, env.def.y, 90, 0, 'poise_break', '★ 傀儡丝切断！敌方蓄力中断！');
          } else if (kind === 'shield_generator') {
            this.pushFloat(env.def.x, env.def.y, 90, 0, 'poise_break', '★ 发电屏障摧毁！敌方减伤失效！');
          }
        }
      }
      return;
    }

    if (kind === 'poison_fog_flint') {
      const fireActive = Boolean(
        this.frozenContract.element === 'fire' ||
          this.combatWeapon?.innateElement === 'fire' ||
          (p.activeSkill && ignitesPoisonFog(p.activeSkill,this.weaponRules)),
      );
      if (env.fogActive && ((nearObj && spaceEdge) || (attackEdge && fireActive))) {
        if (env.ignitePoisonFog(true)) {
          this.pushFloat(env.def.x, env.def.y, 92, 0, 'poise_break', '🔥 燧石点火！毒雾已烧尽！');
        }
      }
      return;
    }

    if (kind === 'deck_tilt_quake') {
      const q = env.stepDeckQuake(p.z);
      if(this.weaponRules>=30 && env.quakeTelegraphTicks===(env.def.telegraphTicks??48))
        this.events.push({type:'boss_cue',text:'deck_quake',tick:this.tick,x:env.def.x,y:env.def.y,z:0});
      if (q.hitPlayer && p.invulnTicks <= 0) {
        const dmg = Math.max(15, Math.round(p.maxHp * 0.05));
        p.hp = Math.max(1, p.hp - dmg);
        this.pushFloat(p.x, p.y, 96, dmg, 'status', '⚠ 甲板震荡！(跳跃可规避)');
      }
      return;
    }

    if (kind === 'frost_chill_campfire') {
      const f = env.stepFrostChill(p.x, p.y, this.paused);
      if (f.triggeredFreeze && p.invulnTicks <= 0) {
        this.applyAffixDamageToPlayerV26(Math.max(15, Math.round(p.maxHp * 0.04)), '雪埋旧垒寒流', '寒意满溢冻结', {
          type: 'freeze',
          durationTicks: 75,
        });
      }
      return;
    }

    if (kind === 'blood_cocoon') {
      const hitDmg = nearObj && attackEdge ? 80 : 0;
      const c = env.stepBloodCocoon(hitDmg);
      if (c.broken) {
        this.pushFloat(env.def.x, env.def.y, 92, 0, 'poise_break', '★ 血茧击碎！阻止孵化！');
      } else if (c.hatched) {
        // R06: Actually spawn a real hatched blood-butterfly minion governed by threatLedger!
        const templateDef =
          this.m1Data.monsterById.mob_blood_butterfly ??
          this.enemies[0]?.def ??
          this.m1Data.monsters[0];
        if (templateDef) {
          const baseHp = Math.max(400, Math.round((this.enemies[0]?.maxHp ?? 2400) * 0.45));
          const baseAtk = Math.max(40, Math.round((this.enemies[0]?.atkPower ?? 120) * 0.85));
          this.enemies.push({
            uid: this.nextEnemyUid++,
            def: {
              ...templateDef,
              id: 'mob_blood_cocoon_hatchling',
              name: '血茧孵化蝶魔',
              tier: 'normal',
              aiStyle: 'fast_pounce',
            },
            affixes: [],
            affixOrigin: 'scripted_summon',
            x: clamp(env.def.x, WALKABLE_X_MIN + 40, this.roomGeometry.walkXMax - 40),
            y: clamp(env.def.y, WALKABLE_Y_MIN + 20, WALKABLE_Y_MAX - 20),
            z: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            facing: p.x >= env.def.x ? 1 : -1,
            hp: baseHp,
            maxHp: baseHp,
            atkPower: baseAtk,
            state: 'idle',
            hitstopTicks: 0,
            hitstunTicks: 0,
            downedTicks: 0,
            invulnTicks: 0,
            toughness: createToughnessState(40, 3.0, 2.0, 999),
            statuses: [],
            aiState: 'idle',
            aiTick: 0,
            aiCooldownTicks: 48,
            aiMoveLabel: '血翼突袭',
            aiMoveIcon: 'slash',
            aiMoveShape: 'rect',
            aiMoveZMax: 90,
            aiMoveHalfW: 68,
            aiMoveHalfY: 32,
            aiMoveOffsetX: 60,
            aiHitLanded: false,
            phase2Triggered: false,
            flameShieldActive: false,
            summonedAdds: 0,
            activeHitboxes: [],
          });
        }
        this.pushFloat(env.def.x, env.def.y, 92, 0, 'status', '⚠ 血茧已孵化！血蝶魔加入战场！');
      }
      return;
    }

    if (kind === 'at5t_mech') {
      if (spaceEdge && !env.mechMounted && nearObj) {
        if (
          env.mountAt5t({
            hp: p.hp,
            maxHp: p.maxHp,
            jobId: this.profile.jobId,
            cooldowns: p.cooldowns,
          },this.weaponRules>=31)
        ) {
          this.pushFloat(p.x, p.y, 118, 0, 'poise_break', '🤖 已登乘 AT-5T 步行者机甲！');
        }
      } else if (spaceEdge && env.mechMounted) {
        const restored = env.dismountAt5t(this.weaponRules>=31?p:undefined);
        if (restored) {
          // R05: NEVER roll back damage taken while mounted — strictly preserve min(current HP, pre-mount HP)!
          p.hp = Math.min(p.hp, restored.hp, p.maxHp);
          this.pushFloat(p.x, p.y, 118, 0, 'poise_break', '已脱离 AT-5T 机甲');
        }
      } else if (attackEdge && env.mechMounted) {
        const fire = env.fireAt5tCannon(this.weaponRules>=31);
        if (fire.fired) {
          for (const en of this.enemies) {
            if (en.hp > 0 && Math.abs(en.y - p.y) <= (this.weaponRules>=31?125:72) && (en.x - p.x) * p.facing >= 0 && Math.abs(en.x - p.x) <= (this.weaponRules>=31?730:420)) {
              const raw = Math.max(180, Math.round(en.maxHp * (this.weaponRules>=31 ? .34 : .14)));
              const dmg = this.weaponRules>=31 ? Math.min(raw,en.hp) : raw;
              en.hp = Math.max(0, en.hp - dmg);
              this.totalDamageDealt += dmg;
              this.pushFloat(en.x, en.y, 96, dmg, 'yellow', this.weaponRules>=31?undefined:'AT-5T 主炮');
            }
          }
        }
      }
      return;
    }

    if (kind === 'sniper_crates') {
      env.sniperCycle=this.weaponRules>=30?(env.sniperCycle+1)%90:this.tick%90;
      if(this.weaponRules>=30 && env.sniperCycle===90-(env.def.lockTicks??54))
        this.events.push({type:'boss_cue',text:'sniper_lock',tick:this.tick,x:env.def.x,y:env.def.y,z:0});
      if (this.tick > 0 && env.sniperCycle === 0) {
        const shot = env.resolveSniperRay(p.x, p.y, 80);
        if (shot.blockedByCrate) {
          this.pushFloat(env.def.crateX ?? 620, env.def.crateY ?? 390, 74, 0, 'poise_break', '🛡 掩体木箱挡下狙击！');
        } else if (shot.hitPlayer && p.invulnTicks <= 0) {
          const dmg = Math.max(25, Math.round(p.maxHp * 0.08));
          const postMech = this.applyMountedAt5tAbsorption(dmg);
          if (postMech > 0) p.hp = Math.max(1, p.hp - postMech);
          this.pushFloat(p.x, p.y, 108, dmg, 'status', '🎯 狙击命中！(躲到木箱后)');
        }
      }
    }
  }

  /** R05: Route damage taken while piloting AT-5T mech into mechHp first; overflow hits player HP, and dismount never heals! */
  private applyMountedAt5tAbsorption(rawDamage: number): number {
    if (rawDamage <= 0 || this.weaponRules < 28 || !this.regionalEnv?.mechMounted) {
      return rawDamage;
    }
    const absorbed = Math.min(this.regionalEnv.mechHp, rawDamage);
    const overflow = Math.max(0, rawDamage - absorbed);
    const ejected = this.regionalEnv.damageAt5t(absorbed);
    this.pushFloat(
      this.player.x,
      this.player.y,
      128,
      absorbed,
      'status',
      ejected ? '⚠ AT-5T 装甲损毁弹出！' : '🤖 AT-5T 装甲承伤',
    );
    return overflow;
  }

  private stepPlayerStatusesV26(): void {
    const p = this.player;
    if (!p.statuses || p.statuses.length === 0) return;
    if (this.status !== 'playing') return;
    const prevHardCc = new Set(
      p.statuses.filter((s) => HARD_CC_STATUSES.has(s.type) && s.remainingTicks > 0).map((s) => s.type)
    );
    const pulses = tickStatuses(p.statuses, p.maxHp, false, this.tick);
    for (const cc of prevHardCc) {
      if (!hasActiveStatus(p.statuses, cc)) {
        this.playerCcImmunityUntil[cc] = this.tick + PLAYER_CC_IMMUNITY_TICKS;
      }
    }
    for (const pulse of pulses) {
      if (pulse.damage <= 0) continue;
      p.hp = Math.max(0, p.hp - pulse.damage);
      this.pushFloat(p.x, p.y, 96, pulse.damage, 'status', pulse.displayName, undefined, undefined, {
        source: 'status',
        targetUid: 0,
        statusType: pulse.type,
      });
      if (p.hp <= 0) {
        // Q02 + Q09: Unified Sacred Blessing auto-revive & exact per-instance lethal attribution!
        this.resolvePlayerLethalV26({
          attackerName: pulse.sourceLabel ?? '异常状态',
          moveLabel: `${pulse.displayName} (施加刻 #${pulse.inflictedTick ?? 0} · 末跳 #${this.tick})`,
          lowAttack: false,
          counterplayTip: '使用净化或避开施加异常的攻击，避免持续伤害或石化到期崩裂致死。',
        });
        return;
      }
    }
  }

  private triggerBossVictoryTwoPhaseSettlement(): void {
    if (this.weaponRules >= 26 && (this.status !== 'playing' || this.player.hp <= 0)) {
      return;
    }
    // B2-08: Clear active & queued affix hazards and explosive corpse bombs on victory so nothing kills player post-clear!
    if (this.weaponRules >= 26) {
      this.activeAffixHazards = [];
      this.explosiveCorpseBombs = [];
      this.pendingExplosiveBombs = [];
      this.pendingStormWaves = [];
    }
    // Auto-collect any remaining floor loot before clearing
    for (const item of this.groundLoot) this.collectLootItem(item);
    this.groundLoot = [];

    if(this.practice){
      this.status='cleared';
      return;
    }
    const isFirstClear = !this.profile.clearedDungeons.includes(this.dungeon.id);
    const diff = DIFFICULTY_PARAMS[this.difficulty];
    const rank = this.getStyleRank();

    const candidate = this.isDeathTower || this.isIllusionTower || this.isDespairTower ||
      this.isTrueAwakeningTrial || this.isAlbertChallenge || this.isArenaMatch
      ? structuredClone(this.profile) : this.profile;
    // F09 / F10: Dedicated Lv.35 Albert Steal Trial clear (atomic persist on victory, zero gold-card/normal dungeon loot!)
    if (this.isAlbertChallenge) {
      this.albertChallengeWon = true;
      completeAlbertChallenge(candidate);
      this.commitSpecialVictory(candidate);
      return;
    }
    // Death Tower Floor Clear handling (no card flip modal — immediate floor blessing & progression!)
    if (this.isDeathTower) {
      this.towerFloorCleared = true;
      const meta = getDeathTowerFloorMeta(this.towerFloor);
      candidate.materials.gold += meta.goldReward;
      candidate.materials.hellInvitations += meta.hellInvitations;
      candidate.materials.powerfulEnergies =
        (candidate.materials.powerfulEnergies ?? 0) + meta.powerfulEnergies;
      candidate.towerHighestFloor = Math.max(candidate.towerHighestFloor ?? 0, this.towerFloor);
      candidate.towerActiveFloor = Math.min(45, this.towerFloor + 1);
      if (this.dungeon.milestoneTag && !candidate.worldMilestones.includes(this.dungeon.milestoneTag)) {
        candidate.worldMilestones.push(this.dungeon.milestoneTag);
      }
      this.commitSpecialVictory(candidate);
      return;
    }

    // M4 Tower of Despair 100F Clear Handling (Zero Daily Limit + F100 Lv.85 Epic Box!)
    if (this.isDespairTower) {
      this.despairClearResult = applyDespairFloorClear(candidate, this.despairFloor);
      this.commitSpecialVictory(candidate);
      return;
    }

    // P1-22: Tower of Illusion 25F Clear Handling
    if (this.isIllusionTower) {
      this.illusionClearResult = applyIllusionFloorClear(candidate, this.illusionFloor);
      this.commitSpecialVictory(candidate);
      return;
    }

    // P1-20: Lv.85 True Awakening Personal Inner-Demon Trial Clear Handling!
    if (this.isTrueAwakeningTrial) {
      this.trueAwakeningTrialWon = true;
      candidate.trueAwakeningTrialCleared = true;
      candidate.materials.gold += MIRROR_REWARD.gold;
      candidate.materials.colorlessCubes += MIRROR_REWARD.colorlessCubes;
      if (!candidate.worldMilestones.includes('true_awakening_trial_cleared')) {
        candidate.worldMilestones.push('true_awakening_trial_cleared');
      }
      this.commitSpecialVictory(candidate);
      return;
    }

    // M4 Fengzhen Arena 10-Tier Mirror Match Clear Handling + Exact Live-Match Replay Save!
    if (this.isArenaMatch) {
      if (this.isReplayPlayback || this.isArenaPractice) {
        this.status = 'cleared';
        return;
      }
      const tierMeta = getArenaTierMeta(this.arenaTier);
      const classId = candidate.jobId === 'slayer_novice' ? 'weapon_master' : candidate.jobId;
      const replay: ArenaReplayRecord = {
        id: `arena_${this.runId}`,
        recordedAtIso: new Date().toISOString(),
        seed: this.runSeed,
        tier: this.arenaTier,
        opponentName: tierMeta.opponentName,
        playerClassId: classId,
        won: true,
        durationTicks: Math.max(1, this.tick),
        finalStateHash: this.computeArenaStateHash(),
        inputFrames: this.arenaRecordedFrames.slice(),
        resumeSnapshot:this.arenaResume,
        replayMode: 'arena_dungeon',
        weaponRules: this.weaponRules,
        difficulty: this.difficulty,
        profileSnapshot: this.arenaInitialProfileSnapshot ?? undefined,
        liveTotalDamage: this.totalDamageDealt,
        liveMaxCombo: this.maxCombo,
        ...(this.weaponRules >= 36
          ? {
              effectiveLockedManualSkills: Array.from(this.lockedManualSkills),
              v36CombatRevision: V36_COMBAT_REVISION,
              initialHotbarPage: this.v36InitialHotbarPage,
              hotbarLayoutSnapshot: this.v36FrozenHotbarLayout
                ? structuredClone(this.v36FrozenHotbarLayout)
                : undefined,
            }
          : {}),
      };
      this.arenaLastReplay = replay;
      applyArenaVictory(candidate, this.arenaTier, replay);
      this.commitSpecialVictory(candidate);
      return;
    }

    const stageLv = this.dungeon.recommendedLevel[1];
    const {free,bonus} = flipGearPools(this.lootGear, this.dungeon, this.weaponRules);
    const endgame=this.weaponRules>=22 && this.profile.level>=85 && stageLv===85;
    const freeTpl = this.weaponRules>=30 ? pickCampaignGear(free,this.rng.loot,this.lootContext(),'free')
      : endgame ? pickEndgameGear(free,this.rng.loot) : free[this.rng.loot.nextInt(0, free.length - 1)];
    const bonusTpl = this.weaponRules>=30 ? pickCampaignGear(bonus,this.rng.loot,this.lootContext(),'gold',freeTpl)
      : endgame ? pickEndgameGear(bonus,this.rng.loot) : bonus[this.rng.loot.nextInt(0, bonus.length - 1)];

    const bossCard = this.m1Data.monsterCards.find((c) => c.sourceBossId === (this.dungeon.v30?.bossId??this.dungeon.bossId));
    const bonusCardDropId = bossCard && (isFirstClear || this.rng.loot.chance(0.45)) ? bossCard.id : null;

    const materials=clearMaterials(this.dungeon,diff.lootMult,this.puzzleSolvedBonus,this.weaponRules);
    const hellReceipt=this.profile.pendingRewards?.find(r=>r.kind==='hell_drop' && r.runId===this.runId);
    // Avoid duplicating ground-picked hell epic if already picked during room
    const pendingHellEpic =
      this.hellDropResult?.droppedEpic &&
      !this.collectedGear.some((g) => g.uid === this.hellDropResult?.droppedEpic?.uid)
        ? this.hellDropResult.droppedEpic
        : null;

    // P0-06: Deterministically pre-roll Anton Heart raid flip reward at victory time (ZERO Date.now() on redeem!)
    const preRolledAntonFlip =
      this.raidId && this.dungeon.id === 'anton_heart'
        ? preRollAntonHeartFlip(this.rng.loot, this.lootGear, this.runId, this.weaponRules)
        : null;

    const isEligibleMainCampaign = Boolean(
      this.weaponRules >= 29 &&
        !this.hellMode &&
        !this.isAntonRaid &&
        !this.isArenaMatch &&
        !this.isDeathTower &&
        !this.isDespairTower &&
        !this.isIllusionTower &&
        !this.isTrueAwakeningTrial &&
        !this.isAlbertChallenge &&
        !this.isReplayPlayback &&
        campaignMaps(this.m1Data).some((d) => d.id === this.dungeon.id),
    );
    const baseExpGain = Math.round(
      (isFirstClear ? this.dungeon.firstClearExp : this.dungeon.repeatExp) * diff.expMult,
    );
    const finalExpGain =
      isEligibleMainCampaign && this.frozenAltExpBonusPct > 0
        ? applyFrozenAltExpBonus(baseExpGain, this.frozenAltExpBonusPct)
        : baseExpGain;

    const settlement: PendingClearSettlement = {
      field:!this.hellMode && !this.isAntonRaid && this.saveManager && !this.isReplayPlayback ? this.fieldRecord : undefined,
      characterId:this.profile.characterId,
      raidId:this.raidId,
      runId: this.runId,
      rewardId: `reward_${this.runId}`,
      dungeonId: this.dungeon.id,
      dungeonName: this.dungeon.name,
      difficulty: this.difficulty,
      styleRank: rank,
      expGain: finalExpGain,
      goldGain: Math.round(this.dungeon.goldReward * diff.lootMult),
      ...materials,
      isFirstClear,
      milestoneTag: this.dungeon.milestoneTag,
      freeCardGear: instantiateGear(freeTpl, `card_free_${this.runId}`),
      bonusGoldCardCost: Math.round(800 + stageLv * 120),
      bonusGoldCardGear: instantiateGear(bonusTpl, `card_gold_${this.runId}`),
      bonusCardDropId,
      hellRiftCleared: this.hellIntrusionCleared && this.isFreeHellRift,
      hellDroppedEpic: pendingHellEpic ?? hellReceipt?.epicGear,
      hellCollectedName:this.hellDropResult?.droppedEpic?.name,
      hellWishlistHit: this.hellDropResult?.wishlistHit ?? false,
      hellFragmentsGained: this.hellDropResult?.fragmentsGained ?? hellReceipt?.fragments,
      antonZoneId: this.isAntonRaid ? this.dungeon.id : null,
      antonElapsedSec: Math.max(1, Math.ceil(this.tick / FIXED_FPS)),
      weaponRules: this.weaponRules,
      clearedRoomCoords: Array.from(this.clearedRoomCoords),
      isEligibleMainCampaign,
      frozenAltExpBonusPct: this.frozenAltExpBonusPct,
      preRolledAntonFlip,
      status: 'pending',
    };

    this.commitProgress(
      () => this.saveManager?.persistPendingSettlement(this.profile, settlement) ?? {ok:true},
      () => {
        this.clearSettlement = settlement;
        this.status = 'cleared';
      },
    );
  }

  private commitSpecialVictory(candidate: PlayerCampaignProfile) {
    if (this.isReplayPlayback) {
      this.status = 'cleared';
      return;
    }
    candidate.redeemedRunIds.push(this.runId);
    if (candidate.activeRun?.runId === this.runId || candidate.activeRun === undefined) candidate.activeRun = null;
    this.commitProgress(() => this.saveManager?.saveProfile(candidate) ?? {ok:true}, () => {
      Object.assign(this.profile, candidate);
      this.status = 'cleared';
    });
  }

  public retryPersistSettlement(): boolean {
    const retry = this.retryWrite;
    if (!retry) return false;
    this.status = 'playing';
    retry();
    return !this.retryWrite;
  }

  private pushFloat(
    x: number,
    y: number,
    z: number,
    value: number,
    kind: FloatingDamageNumber['kind'],
    label?: string,
    isCounter?: boolean,
    isBack?: boolean,
    meta?: Pick<FloatingDamageNumber, 'source' | 'groupId' | 'targetUid' | 'partIndex' | 'statusType'>,
  ): number {
    const id = this.nextFloatId++;
    this.floatingNumbers.push({
      id,
      x,
      y,
      z,
      value,
      kind,
      label,
      createdTick: this.tick,
      isCounter,
      isBack,
      ...meta,
    });
    return id;
  }
}
