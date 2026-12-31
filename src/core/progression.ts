import { labels, caption, displayText } from './displayNames';
import {EPIC_UPGRADE_COST,EPIC_FRAGMENT_CRAFT,epicUpgradeFor,epicUpgradePrice,validEpicPair} from './epicUpgrade';
import {
  defaultDarkKnightChains,
  validateDarkKnightChains,
  type DarkKnightChainDef,
} from './cancelGraph';
import {
  AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
  AWAKENING_PASSIVE_OPTIONAL_SP_COST,
  getClassPassiveByIdV36,
  getClassPassivesForJobV36,
} from './classPassives';
import {
  suggestTraining,
  changeTrainingJob,
  resetTraining,
  spCost,
  tpCost,
  spCap,
  tpCap,
  foundation,
  skillLock,
  getSkillEffectiveSpLevel,
  getSkillFreeBaseLevel,
  getSkillPaidSpLevels,
  isSkillCastableBySpV36,
  isPureBuffTrainingSkill,
  trainingCatalog,
  trainingIssue,
  trainingSpent,
  type SkillPoint,
} from './skillTraining';
import { FIXED_SHORTCUT_SCAN_ORDER } from './input';
import { optionById } from './skillOptions';
import {
  UNIVERSAL_SKILL_BY_ID,
  UNIVERSAL_SKILL_CATALOG_V36,
  getVisibleSkillCatalog,
  isSkillAssignableToHotbar,
  type HotbarSlotKey,
  type SkillDefinitionV36,
  type WeaponRulesV36,
} from './skillRoster';
import type { M1CampaignData } from './m1Data';
import type { SimulationConfigData } from './simulation';
import {antonFirstReward,antonPrices,avariceUpgrades,legacyShengyao,upgradeCost} from './antonEquipment';
import {canEnchant} from './enchanting';
import { voyages, withVoyages } from './voyages';
import { gearSlot, honorGear } from './expeditionGear';
import type { AccountWorkshopLevels, ActiveRunSnapshot } from './persistence';
import { workshopBonus, workshopLevel } from './workshop';
import type { JourneyBook, FieldRecord } from './journeyBook';
import { SeededPRNG } from './rng';
import { CURRENT_WEAPON_RULES, type ArmorMaterial, type ClassId, type ElementType, type WeaponRules, type WeaponSubType } from './types';
import { abyssWeights, canReceiveHellFragments, isSelectorWeapon, endgameWeights, slotWeights, catalogForRules, pickWeighted, type GearDropSource } from './gearSources';
import { SET_EXCHANGE, setExchangeReason } from './epicSets';

export type DungeonDifficulty = 'normal' | 'expert' | 'master' | 'king' | 'slayer';
export type PlayableJobId = 'slayer_novice' | ClassId;
export type GearSlot = 'weapon' | 'armor' | 'accessory';
/** Full 12 Combat Slots + 4 Honor Slots per FINAL-DESIGN.md §4.1! */
export type ExtendedGearSlot =
  | 'weapon'
  | 'top'
  | 'bottom'
  | 'shoulder'
  | 'belt'
  | 'shoes'
  | 'bracelet'
  | 'necklace'
  | 'ring'
  | 'subEquip'
  | 'magicStone'
  | 'earring'
  | 'title'
  | 'creature'
  | 'aura'
  | 'avatar';

export const ARMOR_FIVE_SLOTS: ExtendedGearSlot[] = ['top', 'bottom', 'shoulder', 'belt', 'shoes'];
export const COMBAT_TWELVE_SLOTS: ExtendedGearSlot[] = [
  'weapon',
  'top',
  'bottom',
  'shoulder',
  'belt',
  'shoes',
  'bracelet',
  'necklace',
  'ring',
  'subEquip',
  'magicStone',
  'earring',
];
export const HONOR_FOUR_SLOTS: ExtendedGearSlot[] = ['title', 'creature', 'aura', 'avatar'];
export const ALL_SIXTEEN_GEAR_SLOTS: ExtendedGearSlot[] = [
  ...COMBAT_TWELVE_SLOTS,
  ...HONOR_FOUR_SLOTS,
];

export type GearRarity = 'common' | 'uncommon' | 'rare' | 'unique' | 'legendary' | 'epic';

export type SkillRuneColor = 'red' | 'purple' | 'blue' | 'green' | 'yellow';

export interface SkillRuneInstance {
  id: string;
  color: SkillRuneColor;
  targetSkillId: string;
  name: string;
  damagePct: number;
  cooldownPct: number;
  rangePct: number;
}

export interface SkillBuildPreset {
  name: string;
  skillSpLevels: Record<string, number>;
  skillTpLevels: Record<string, number>;
  /** V36 (WS-4 §1.3 #9): Dark Knight dual-page chain definitions (2-3 chains, 4-6 stages each). */
  dkChains?: DarkKnightChainDef[];
}

export interface PendingRewardEvent {
  rewardId: string;
  runId: string;
  kind: 'hell_drop' | 'boss_clear' | 'anton_raid_flip';
  createdAtIso: string;
  dungeonId?: string;
  dungeonName?: string;
  epicGear?: OwnedGearInstance | null;
  fragments?: Record<string, number>;
  goldGain?: number;
  antonSoulFragments?: number;
  bonusCardId?: string | null;
  summary?: string;
  settlement?: PendingClearSettlement;
  antonZoneId?: string | null;
  antonElapsedSec?: number;
  status: 'pending' | 'redeemed';
}

export interface GearTemplate {
  id: string;
  dropSource?: GearDropSource;
  name: string;
  slot: GearSlot;
  subSlot?: ExtendedGearSlot;
  weaponSubType?: WeaponSubType;
  armorMaterial?: ArmorMaterial;
  chronicleSetId?: string;
  rarity: GearRarity;
  levelReq: number;
  physAtk: number;
  magAtk: number;
  indepAtk: number;
  str: number;
  critPct: number;
  hpBonus?: number;
  counterBonusPct?: number;
  innateElement: ElementType | null;
  specialText: string;
}

export interface OwnedGearInstance {
  uid: string;
  templateId: string;
  name: string;
  slot: GearSlot;
  subSlot?: ExtendedGearSlot;
  weaponSubType?: WeaponSubType;
  armorMaterial?: ArmorMaterial;
  chronicleSetId?: string;
  rarity: GearRarity;
  levelReq: number;
  physAtk: number;
  magAtk: number;
  indepAtk: number;
  str: number;
  critPct: number;
  hpBonus: number;
  counterBonusPct: number;
  innateElement: ElementType | null;
  specialText: string;
  reinforceLevel: number; // +0 .. +15 (never breaks!)
  peakReinforceLevel?: number;
  soulPityPct: number;    // 0 .. 100 (100 => guaranteed success toward next new peak!)
  refineLevel?: number;   // 0 .. 8 (Jun Fixed-Damage Refining, max +46% IndepAtk!)
  refinePityPct?: number; // 0 .. 100 furnace heat pity
  enchantCardId: string | null;
}

export interface AncientCraftRecipe {
  id: string;
  targetGearId: string;
  materialType: 'borodinSeals' | 'terraniteOres' | 'screamingEyes' | 'trueAncientStones';
  materialLabel: string;
  materialCost: number;
  goldCost: number;
  sourceDungeonId: string;
}

export interface AntonCraftRecipe {
  id: string;
  targetGearId: string;
  name: string;
  materialCost: number;
  goldCost: number;
}

export interface ExplorerAssistDef {
  classId: ClassId;
  name: string;
  skillName: string;
  cooldownSec: number;
  effectType: 'hold_burst' | 'def_shred' | 'invuln_shield' | 'party_buff';
  holdSeconds?: number;
  poise?: number;
  damageMult: number;
  summary: string;
}

export interface ArenaReplayRecord {
  id: string;
  recordedAtIso: string;
  seed: number;
  tier: number;
  opponentName: string;
  playerClassId: ClassId;
  won: boolean;
  durationTicks: number;
  finalStateHash: string;
  /** Compact input frames: [tick, mask] for bit-exact deterministic playback! */
  inputFrames: Array<[number, number]>;
  resumeSnapshot?:ActiveRunSnapshot;
  /** Exact engine replay context so real Arena matches reproduce 100% identical live damage & hash! */
  replayMode?: 'arena_dungeon' | 'dojo_sim';
  weaponRules?: WeaponRules;
  difficulty?: DungeonDifficulty;
  profileSnapshot?: PlayerCampaignProfile;
  liveTotalDamage?: number;
  liveMaxCombo?: number;
  /** V36 (WS-1 P0-2): Match-start frozen manual lock set (normalized, immutable during match/replay). */
  effectiveLockedManualSkills?: readonly string[];
  /** V36 (WS-1 P0-2): Match-start active hotbar page (0=Page A, 1=Page B). */
  initialHotbarPage?: 0 | 1;
  /** V36 (WS-1 P0-2): Optional explicit hotbar layout snapshot (used for Dojo showcase / trial replays). */
  hotbarLayoutSnapshot?: HotbarLayoutV36;
  /** Missing on 1.0.17 tapes, whose original command/cost semantics are retained. */
  v36CombatRevision?: import('./v36Combat').CombatRevisionV36;
}

export interface ChronicleSetDef {
  classId?:ClassId;
  id: string;
  name: string;
  lineage: 'slayer' | 'fighter' | 'gunner' | 'mage' | 'priest' | 'f_slayer' | 'thief' | 'dark_knight' | 'lancer' | 'knight';
  fragmentCost: number;
  goldCost: number;
  skillAtkBonusPct: number;
  signatureSkillId?: string;
  signatureSkillAtkBonusPct?: number;
  cooldownReductionPct: number;
  rangeMult: number;
  summary: string;
}

export interface CpTalismanDef {
  classId?:ClassId;
  id: string;
  name: string;
  targetSlotKey: string;
  targetSkillId?: string;
  skillAtkBonusPct: number;
  cooldownReductionPct: number;
  rangeMult: number;
  extraHitRatio?: number;
  extraHitLabel?: string;
  summary: string;
}

export interface SupportDollDef {
  id: string;
  name: string;
  craftGold: number;
  craftCubes: number;
  cooldownSec: number;
  skillLabel: string;
  effectType: 'shield_heal' | 'burst_poise' | 'buff_superarmor';
  damageMult: number;
}

export interface MonsterCardDef {
  id: string;
  name: string;
  sourceBossId: string;
  targetSlot: 'weapon' | 'armor';
  grantElement: ElementType | null;
  physAtkBonus?: number;
  magAtkBonus?: number;
  indepAtkBonus?: number;
  intBonus?: number;
  strBonus?: number;
  elemDamageBonus?: Partial<Record<ElementType, number>>;
  summary: string;
}

export interface TavernMealDef {
  id: string;
  name: string;
  costGold: number;
  strBonus?: number;
  hpPctBonus?: number;
  cooldownReductionPct?: number;
  speedBonusPct?: number;
  dropRateBonusPct?: number;
  critPctBonus?: number;
  summary: string;
}

export interface MaterialBank {
  gold: number;
  colorlessCubes: number;
  coloredCubes: number;
  furnaceCoals: number;
  rareSouls: number;
  uniqueSouls: number;
  hellInvitations: number;
  bossCatalysts: number;
  powerfulEnergies?: number;       // 强烈的气息 (小铁柱锻造)
  borodinSeals?: number;           // 波罗丁的印章 (王的遗迹)
  terraniteOres?: number;          // 泰拉石精矿 (比尔马克机械牛)
  screamingEyes?: number;          // 戮蛊的眼睛 (悲鸣洞穴)
  trueAncientStones?: number;      // 镇魂石 (真远古三图)
  interdimensionalFragments?: number; // 异次元碎片 (异界六图勇者9件套)
  antonSoulFragments?: number;     // 烬背灵魂碎片/红豆 (20片必兑任意初烬武器)
  despairSeals?: number;           // 绝望之塔印章
}

export interface ConsumableBelt {
  remiKiss: number;       // 雷米之吻: 35% HP/MP + cleanse [1]
  warlordPotion: number;  // 斗神之吼秘药: +12% skill dmg 60s [2]
  fateCoin: number;       // 命运硬币: 50% lightning or 50% heal+STR [3]
  mindStimulant?: number; // 精神刺激灵药: -20% CD 10min [4]
  superArmorPotion?: number; // 霸体护甲药水: 30s Super Armor [5]
  sacredBlessing?: number;   // 神圣祝福药水: auto-revive on fatal blow!
  worldToy?: number;         // 神秘世界玩具: V35 cleanse + 10s status immunity [6]
}

export interface EquipmentPlan {
  name:string;
  // Only identities and labels are saved. A saved plan never owns an item.
  slots:Partial<Record<ExtendedGearSlot,{uid:string;name:string}>>;
}
export interface V27PresetChoice {
  /** B3-02: Weapon Master Q stance branch ('default' | 'iron_strike' | 'steel_strike'). */
  wmStance?: 'default' | 'iron_strike' | 'steel_strike';
  /** B3-13: Berserker cp_blood_instant mode ('legacy_q' preserves old Q slot; 'blood_sword_h' enables H instant burst). */
  bloodInstantMode?: 'legacy_q' | 'blood_sword_h';
  /** B3-15: Equipped Lv.35 Albert Steal Skill for this preset (slot D or F). */
  equippedSteal?: { slot: 'D' | 'F'; stealId: string } | null;
  /** B3-13: Opt-out transform IDs (e.g. 'CP01', 'OV01') so players can revert to legacy behavior. */
  disabledTransforms?: string[];
}

export type HotbarPageMap = Record<HotbarSlotKey, string | null>;

export interface HotbarLayoutV36 {
  /** Page A 12 shortcut slots (A..Y) -> bound skill.id or null (empty). */
  pageA: HotbarPageMap;
  /** Page B 12 shortcut slots (A..Y) -> bound skill.id or null (empty). */
  pageB: HotbarPageMap;
  /** When true (default), core14 slot bindings automatically follow active signature-option technique variants. */
  followActiveOptions?: boolean;
  layoutVersion: 1;
}

export interface PlayerCampaignProfileV36Fields {
  /** Dual-page hotbar layouts isolated by jobId + skill preset index (0..2). */
  hotbarPages?: Partial<Record<PlayableJobId, Record<number, HotbarLayoutV36>>>;
  /** Universal skill SP levels isolated by jobId + skill preset index (never pollutes cross-job SkillBuildPreset!). */
  universalSpLevelsByJob?: Partial<Record<PlayableJobId, Record<number, Record<string, number>>>>;
}

export type PlayerCampaignProfileV36 = PlayerCampaignProfile & PlayerCampaignProfileV36Fields;

export interface PlayerCampaignProfile extends PlayerCampaignProfileV36Fields {
  equipmentPlans?:Partial<Record<PlayableJobId,(EquipmentPlan|null)[]>>;
  journey?: JourneyBook;
  expeditionDifficulty?: DungeonDifficulty;
  lastExpedition?: {stageId:string;replay:boolean};
  /** Include cards exchanged for materials, even though they never enter the bag. */
  recentFreeCards?: {id:string;slot:ExtendedGearSlot}[];
  trackedGearId?: string;
  /** Undefined means an older character may still have a separate room file. Null closes it. */
  activeRun?: ActiveRunSnapshot | null;
  vaultRevision?: number;
  workshopRevision?: number;
  /** Runtime projection from the account, also frozen in arena replay snapshots. */
  workshopLevels?: AccountWorkshopLevels;
  schemaVersion: number;
  characterId: string;
  characterName: string;
  jobId: PlayableJobId;
  level: number;
  exp: number;
  awakeningTier?: 0 | 1 | 2 | 3; // 1 => 一觉(R), 2 => 二觉(T), 3 => Lv.85 真·觉醒(Y)!
  trueAwakeningLink?: 'first' | 'second'; // 进图前锁定：真觉(Y)关联一觉(R)或二觉(T)
  stealSkillLearned?: boolean;
  /** B3-15: Persisted proof of defeating Albert in the dedicated Lv.35 Steal Skill challenge. */
  albertChallengePassed?: boolean;
  /** B3-15: Learned same-lineage Albert Steal Skills grouped by jobId (max 2 per job). */
  learnedStealSkillsByJob?: Partial<Record<PlayableJobId, string[]>>;
  /** B3-02/13/15: Per-job & per-preset v27 choices (WM stance, blood instant mode, equipped steal, opt-outs). */
  v27PresetChoices?: Partial<Record<PlayableJobId, Record<number, V27PresetChoice>>>; // Lv.35 Albert Steal Skill
  purchasedSwapLevel?: number;
  buffSwapBonusLevel?: number; // 0 .. 10 Registered Buff Swap (+2.5% skill atk per level!)
  equippedTalismans?: string[]; // Up to 3 active CP Talismans
  selectedTechniques?: string[];
  ownedChronicleSets?: string[];
  activeChronicleSetId?: string | null;
  ownedDolls?: Record<string, number>;
  activeSupportDollId?: string | null;
  // M4: Tower of Despair 100F, Anton Raid, Explorer Club Assists & Fengzhen Arena 10-Tier Ladder
  despairTowerHighestFloor?: number; // 0 .. 100
  despairTowerActiveFloor?: number;  // 1 .. 100
  despairF100BoxClaimed?: boolean;
  epic85WeaponSelectorBoxes?: number;
  antonRaidClears?: number;
  explorerAssists?: ClassId[];       // Up to 3 registered account assist classes
  activeExplorerAssist?: ClassId | null;
  explorerGarrisonSquad?: ClassId[]; // Up to 2 account classes defending Anton Garrison lanes
  /** R10: Up to 2 real OTHER account characterIds assigned as live battle companions! */
  companionCharacterIds?: string[];
  arenaTier?: number;                // 1 .. 10 (1段 青铜新秀 -> 10段 至尊斗神)
  arenaBestTier?: number;
  arenaWins?: number;
  arenaReplays?: ArenaReplayRecord[];
  // M5: 71-Branch Combat Curriculum Completion & Audit Remediation Extensions
  completedCurriculum71?: string[];
  verifiedCurriculumDrills?: string[];
  emptiedQuickSlots?: string[];
  commandBindings?: Record<string, import('./types').CommandToken[]>;
  unlockedClasses?: ClassId[];
  trueAwakeningTrialCleared?: boolean;
  illusionTowerHighestFloor?: number;
  stealSkillId?: string | null;
  skillPresets?: SkillBuildPreset[];
  activeSkillPresetIndex?: number;
  mentorTarget?:ClassId;
  jobFocus?:Partial<Record<ClassId,import('./professions').FocusChoice>>;
  /** References into the bag, never copies of equipment. */
  jobWeaponUids?: Partial<Record<PlayableJobId,string>>;
  jobPresetIndices?:Partial<Record<PlayableJobId,number>>;
  jobEmptySlots?:Partial<Record<PlayableJobId,string[]>>;
  equippedRunes?: SkillRuneInstance[];
  buffSwapRegisteredUids?: string[];
  extendedEquipped?: Partial<Record<ExtendedGearSlot, OwnedGearInstance | null>>;
  activeAntonRaid?: import('./antonRaid').AntonRaidSession | null;
  vitality: number;       // 0 .. 156 (refills free at Seria Tavern)
  maxVitality: number;
  reviveCoins: number;
  assistMode: boolean;
  crystalElement: ElementType | null;
  crystalContractMode?: import('./crystalContract').CrystalContractMode;
  secondaryWeaponUid?: string | null;
  activeMealId: string | null;
  clearedDungeons: string[];
  worldMilestones: string[];
  keepsakes?: string[]; // C4-26: Narrative keepsakes claimed from town evolutions (never occupy gear slots!)
  gabrielMissStreak?: number; // C4-29: Consecutive main-story clears without Gabriel (7 -> 8th guaranteed!)
  gabrielOffer?: import('./market').GabrielShopOfferSession | null;
  danjinState?: { pullSeq: number; rareStreakBySlot: Partial<Record<ExtendedGearSlot, number>> };
  pendingAccountEvents?: import('./adventureClub').PendingAccountSyncEvent[];
  /** C01: Durable `${targetCharacterId}:${receiptId}` delivery credentials persisted atomically with granted dispatch materials. */
  claimedDispatchReceiptIds?: string[];
  accountSyncSeq?: number;
  hellRiftGauge?: number; // 0 .. 100 (100 => free Very Hard Hell Party intrusion!)
  hellWishMode?: 'auto' | 'manual';
  hellWishlist?: string[]; // Up to 5 epic templateIds (2.5x weight!)
  epicFragments?: Record<string, number>; // 100 fragments => 100% direct craft!
  epicEncyclopediaUnlocked?: string[];
  towerHighestFloor?: number; // 0 .. 45 Death Tower record
  towerActiveFloor?: number;  // 1 .. 45 resume checkpoint
  equipped: Record<GearSlot, OwnedGearInstance | null>;
  inventory: OwnedGearInstance[];
  ownedCards: Record<string, number>;
  materials: MaterialBank;
  consumables: ConsumableBelt;
  redeemedRunIds: string[];
  redeemedRewardIds?: string[];
  pendingSettlement: PendingClearSettlement | null;
  pendingRewards?: PendingRewardEvent[];
}

export interface PendingClearSettlement {
  field?: FieldRecord;
  characterId?: string;
  raidId?: string;
  runId: string;
  rewardId: string;
  dungeonId: string;
  dungeonName: string;
  difficulty: DungeonDifficulty;
  styleRank: 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';
  expGain: number;
  goldGain: number;
  coalsGain: number;
  isFirstClear: boolean;
  milestoneTag: string | null;
  freeCardGear: OwnedGearInstance;
  bonusGoldCardCost: number;
  bonusGoldCardGear: OwnedGearInstance;
  bonusCardDropId: string | null;
  // M2 Hell Party, Ancient Materials & Refining Energy rewards
  hellInvitationsGain?: number;
  powerfulEnergiesGain?: number;
  ancientMaterialKey?: 'borodinSeals' | 'terraniteOres' | 'screamingEyes' | 'trueAncientStones';
  ancientMaterialGain?: number;
  interdimensionalFragmentsGain?: number;
  bossCatalystsGain?:number;
  antonSoulFragmentsGain?: number;
  hellRiftCleared?: boolean;
  hellDroppedEpic?: OwnedGearInstance | null;
  hellWishlistHit?: boolean;
  hellCollectedName?: string;
  hellFragmentsGained?: Record<string, number>;
  /** P0-06: Deterministically pre-rolled Anton Heart raid flip reward (never re-rolled via Date.now() on redeem!). */
  antonZoneId?: string | null;
  antonElapsedSec?: number;
  weaponRules?: WeaponRules;
  clearedRoomCoords?: string[];
  isEligibleMainCampaign?: boolean;
  frozenAltExpBonusPct?: number;
  preRolledAntonFlip?: {
    antonSoulFragments: number;
    goldGain: number;
    bonusEpic: OwnedGearInstance | null;
    bonusCardId: string | null;
    summary: string;
  } | null;
  status: 'pending' | 'redeemed';
}

export const DIFFICULTY_PARAMS: Record<
  DungeonDifficulty,
  {
    labelCn: string;
    hpMult: number;
    atkMult: number;
    lootMult: number;
    expMult: number;
    reviveLimit: number;
    affixCount: number;
  }
> = {
  normal: {
    labelCn: '普通',
    hpMult: 1.0,
    atkMult: 1.0,
    lootMult: 1.0,
    expMult: 1.0,
    reviveLimit: 99,
    affixCount: 0,
  },
  expert: {
    labelCn: '冒险',
    hpMult: 1.55,
    atkMult: 1.2,
    lootMult: 1.15,
    expMult: 1.15,
    reviveLimit: 5,
    affixCount: 1,
  },
  master: {
    labelCn: '勇士',
    hpMult: 2.3,
    atkMult: 1.45,
    lootMult: 1.35,
    expMult: 1.3,
    reviveLimit: 4,
    affixCount: 1,
  },
  king: {
    labelCn: '王者',
    hpMult: 3.4,
    atkMult: 1.75,
    lootMult: 1.65,
    expMult: 1.5,
    reviveLimit: 3,
    affixCount: 2,
  },
  slayer: {
    labelCn: '噩梦',
    hpMult: 5.2,
    atkMult: 2.2,
    lootMult: 2.2,
    expMult: 1.8,
    reviveLimit: 1,
    affixCount: 2,
  },
};

/** Exact 4-Segment Experience Curve per FINAL-DESIGN.md §5.1. */
export function expRequiredForLevel(level: number): number {
  const L = Math.max(1, Math.floor(level));
  if (L < 18) return Math.round(400 * Math.pow(L, 1.85));
  if (L < 50) return Math.round(1200 * Math.pow(L, 2.25));
  if (L < 75) return Math.round(2800 * Math.pow(L, 2.45));
  return Math.round(5500 * Math.pow(L, 2.6));
}

export function baseMaxHpForLevel(level: number): number {
  return Math.round(450 + 185 * level + 2.8 * level * level);
}

export function baseMaxMpForLevel(level: number): number {
  return Math.round(320 + 140 * level + 2.0 * level * level);
}

export function baseStatForLevel(level: number): number {
  return Math.round(28 + 9.5 * level);
}

/**
 * 156 Expedition Vitality -> Battle Fervor (战意沸腾) drop rate bonus (0% -> +35%).
 */
export function computeBattleFervorBonusPct(vitality: number, maxVitality = 156): number {
  const ratioUsed = Math.max(0, Math.min(1, (maxVitality - vitality) / Math.max(1, maxVitality)));
  return Math.round(ratioUsed * 35);
}

export function instantiateGear(template: GearTemplate, uid: string): OwnedGearInstance {
  const defaultSubSlot = gearSlot(template);
  return {
    uid,
    templateId: template.id,
    name: template.name,
    slot: template.slot,
    subSlot: defaultSubSlot,
    weaponSubType: template.weaponSubType,
    armorMaterial: template.armorMaterial,
    chronicleSetId: template.chronicleSetId,
    rarity: template.rarity,
    levelReq: template.levelReq,
    physAtk: template.physAtk,
    magAtk: template.magAtk,
    indepAtk: template.indepAtk,
    str: template.str,
    critPct: template.critPct,
    hpBonus: template.hpBonus ?? 0,
    counterBonusPct: template.counterBonusPct ?? 0,
    innateElement: template.innateElement,
    specialText: template.specialText,
    reinforceLevel: 0,
    peakReinforceLevel: 0,
    soulPityPct: 0,
    refineLevel: 0,
    refinePityPct: 0,
    enchantCardId: null,
  };
}

export const SHORTCUT_SLOTS = ['A','S','D','F','G','H','Q','W','E','R','T','Y'];
export function emptyShortcuts(slots?:string[]) {
  return SHORTCUT_SLOTS.filter(key => slots?.includes(key));
}

export function createEmptyHotbarPageMap(): HotbarPageMap {
  return {
    A: null,
    S: null,
    D: null,
    F: null,
    G: null,
    H: null,
    Q: null,
    W: null,
    E: null,
    R: null,
    T: null,
    Y: null,
  };
}

export function createDefaultHotbarLayoutV36(
  catalog: readonly SkillDefinitionV36[],
  emptiedQuickSlots?: readonly string[],
  opts?: { followActiveOptions?: boolean; stealSkillId?: string | null },
): HotbarLayoutV36 {
  const pageA = createEmptyHotbarPageMap();
  const pageB = createEmptyHotbarPageMap();
  const emptiedSet = new Set(emptyShortcuts(emptiedQuickSlots ? [...emptiedQuickSlots] : undefined));
  const hasLegacyEmpty = emptiedSet.size > 0;

  // 1. Place core14 skills on Page A by their native slotKey (always restoring native D/F, never steal override!).
  for (const skill of catalog) {
    if (!isSkillAssignableToHotbar(skill)) continue;
    const origin = skill.skillOrigin ?? 'core14';
    if (origin === 'core14' && (SHORTCUT_SLOTS as readonly string[]).includes(skill.slotKey)) {
      const key = skill.slotKey as HotbarSlotKey;
      if (!emptiedSet.has(key) && pageA[key] === null) {
        pageA[key] = skill.id;
      }
    }
  }

  // 2. Place V36 extension active skills onto Page B only if player has zero legacy empty slots (Balmung protection).
  if (!hasLegacyEmpty) {
    const placed = new Set<string>();
    for (const skill of catalog) {
      if (!isSkillAssignableToHotbar(skill)) continue;
      if ((skill.skillOrigin ?? 'core14') !== 'v36_active') continue;
      if (skill.defaultHotbarPage === 'manual_only' || placed.has(skill.id)) continue;
      placed.add(skill.id);
      const targetPage = skill.defaultHotbarPage === 0 ? pageA : pageB;
      const preferred = skill.defaultHotbarSlot;
      if (preferred && targetPage[preferred] === null) {
        targetPage[preferred] = skill.id;
      } else {
        const freeKey = FIXED_SHORTCUT_SCAN_ORDER.find((k) => targetPage[k] === null);
        if (freeKey) targetPage[freeKey] = skill.id;
      }
    }
  }

  // 3. Steal skill migration (WS-1 P0-4): Page A D/F strictly stays native core14;
  //    steal enters Page B first empty slot when legacy emptiedQuickSlots === 0, else stays off-bar manual_only!
  if (opts?.stealSkillId && !hasLegacyEmpty) {
    const alreadyPlaced =
      FIXED_SHORTCUT_SCAN_ORDER.some((k) => pageA[k] === opts.stealSkillId || pageB[k] === opts.stealSkillId);
    if (!alreadyPlaced) {
      const firstEmptyB = FIXED_SHORTCUT_SCAN_ORDER.find((k) => pageB[k] === null);
      if (firstEmptyB) {
        pageB[firstEmptyB] = opts.stealSkillId;
      }
    }
  }

  return {
    pageA,
    pageB,
    followActiveOptions: opts?.followActiveOptions ?? true,
    layoutVersion: 1,
  };
}

/**
 * Idempotent V36 hotbar layout migration (WS-1 P0-4).
 * ONLY invoke when explicitly entering V36 editing/run; NEVER call when loading/resuming rules <= 35 saves or replays!
 */
export function migrateProfileToHotbarLayoutV36(
  profile: PlayerCampaignProfileV36,
  opts?: {
    coreData?: SimulationConfigData;
    m1Data?: M1CampaignData;
    presetIndex?: number;
    extraExtensions?: readonly SkillDefinitionV36[];
  },
): HotbarLayoutV36 {
  const jobId = profile.jobId;
  const presetIdx = Math.max(0, Math.min(2, opts?.presetIndex ?? profile.activeSkillPresetIndex ?? 0));
  const existing = profile.hotbarPages?.[jobId]?.[presetIdx];
  if (existing && existing.layoutVersion === 1) {
    return existing;
  }

  const catalog = getVisibleSkillCatalog(jobId, 36, {
    coreData: opts?.coreData,
    m1Data: opts?.m1Data,
    extraExtensions: opts?.extraExtensions,
  });
  const equippedStealId = profile.v27PresetChoices?.[jobId]?.[presetIdx]?.equippedSteal?.stealId ?? null;
  const learnedSteals = profile.learnedStealSkillsByJob?.[jobId] ?? [];
  const validStealId =
    equippedStealId && learnedSteals.includes(equippedStealId) ? equippedStealId : null;

  const migrated = createDefaultHotbarLayoutV36(catalog, profile.emptiedQuickSlots, {
    followActiveOptions: true,
    stealSkillId: validStealId,
  });

  if (!profile.hotbarPages) profile.hotbarPages = {};
  if (!profile.hotbarPages[jobId]) profile.hotbarPages[jobId] = {};
  profile.hotbarPages[jobId]![presetIdx] = migrated;
  return migrated;
}

export interface ResolveEffectiveHotbarLayoutParams {
  readonly profile: Pick<
    PlayerCampaignProfileV36,
    'jobId' | 'activeSkillPresetIndex' | 'emptiedQuickSlots' | 'hotbarPages' | 'selectedTechniques' | 'v27PresetChoices' | 'learnedStealSkillsByJob'
  > & {
    readonly skillPresets?: readonly SkillBuildPreset[];
  };
  readonly rules: WeaponRulesV36;
  readonly availableSkills: readonly SkillDefinitionV36[];
  readonly allCatalogSkills?: readonly SkillDefinitionV36[];
  readonly layoutOverride?: HotbarLayoutV36 | null;
  readonly presetIndex?: number;
}

export interface ResolvedHotbarLayoutResult {
  readonly pageA: HotbarPageMap;
  readonly pageB: HotbarPageMap;
  readonly skillById: ReadonlyMap<string, SkillDefinitionV36>;
  readonly validAssignableSkillIds: ReadonlySet<string>;
}

/**
 * Pure read-only runtime & HUD projection over HotbarLayoutV36:
 * - Resolves followActiveOptions (core14 slot auto-follows active signature-option technique variant, restores when off).
 * - Sanitizes explicit deactivated technique IDs / locked / washed-to-0 v36_active / invalid references to null (never counts as occupied).
 * - Smoothly projects Weapon Master Lv.8 borrowed `nv_triple_slash` onto Page A D until `wm_triple_slash` unlocks.
 */
export function resolveEffectiveHotbarLayout(
  params: ResolveEffectiveHotbarLayoutParams,
): ResolvedHotbarLayoutResult {
  const { profile, rules, availableSkills } = params;
  const presetIdx = Math.max(0, Math.min(2, params.presetIndex ?? profile.activeSkillPresetIndex ?? 0));
  const activePreset = profile.skillPresets?.[presetIdx];
  const skillById = new Map<string, SkillDefinitionV36>();
  const validAssignableSkillIds = new Set<string>();
  const activeOptionBySlot = new Map<string, SkillDefinitionV36>();

  for (const s of availableSkills) {
    if (rules >= 36 && !isSkillCastableBySpV36(activePreset, s, rules)) {
      continue;
    }
    skillById.set(s.id, s);
    if (isSkillAssignableToHotbar(s)) {
      validAssignableSkillIds.add(s.id);
    }
    if (optionById.has(s.id) && (SHORTCUT_SLOTS as readonly string[]).includes(s.slotKey)) {
      activeOptionBySlot.set(s.slotKey, s);
    }
  }

  // Build core14 id -> slotKey lookup so followActiveOptions knows which slot a stored core14 ID belongs to.
  const coreSlotBySkillId = new Map<string, HotbarSlotKey>();
  for (const s of params.allCatalogSkills ?? availableSkills) {
    if ((s.skillOrigin ?? 'core14') === 'core14' && (SHORTCUT_SLOTS as readonly string[]).includes(s.slotKey)) {
      coreSlotBySkillId.set(s.id, s.slotKey as HotbarSlotKey);
    }
  }

  if (rules < 36) {
    const pageA = createEmptyHotbarPageMap();
    const pageB = createEmptyHotbarPageMap();
    const emptied = new Set(emptyShortcuts(profile.emptiedQuickSlots));
    for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
      if (emptied.has(slotKey)) continue;
      const found = availableSkills.find((s) => s.slotKey === slotKey && isSkillAssignableToHotbar(s));
      if (found) pageA[slotKey] = found.id;
    }
    return { pageA, pageB, skillById, validAssignableSkillIds };
  }

  const storedLayout =
    params.layoutOverride ??
    profile.hotbarPages?.[profile.jobId]?.[presetIdx];

  const baseLayout: HotbarLayoutV36 =
    storedLayout ??
    createDefaultHotbarLayoutV36(
      params.allCatalogSkills ?? availableSkills,
      profile.emptiedQuickSlots,
      {
        followActiveOptions: true,
        stealSkillId: (() => {
          const stId = profile.v27PresetChoices?.[profile.jobId]?.[presetIdx]?.equippedSteal?.stealId;
          const learned = profile.learnedStealSkillsByJob?.[profile.jobId] ?? [];
          return stId && learned.includes(stId) ? stId : null;
        })(),
      },
    );

  const followActive = baseLayout.followActiveOptions !== false;
  const pageA = createEmptyHotbarPageMap();
  const pageB = createEmptyHotbarPageMap();

  const resolveBinding = (rawId: string | null, pageIdx: 0 | 1, slotKey: HotbarSlotKey): string | null => {
    if (!rawId) {
      // Weapon Master Lv.8 borrowed nv_triple_slash smooth projection when Page A D is not explicitly emptied
      if (
        pageIdx === 0 &&
        slotKey === 'D' &&
        profile.jobId === 'weapon_master' &&
        !storedLayout &&
        !skillById.has('wm_triple_slash') &&
        skillById.has('nv_triple_slash') &&
        !emptyShortcuts(profile.emptiedQuickSlots).includes('D')
      ) {
        return 'nv_triple_slash';
      }
      return null;
    }

    // Weapon Master Lv.8 borrowed nv_triple_slash projection when stored layout has wm_triple_slash on Page A D
    if (
      pageIdx === 0 &&
      slotKey === 'D' &&
      profile.jobId === 'weapon_master' &&
      rawId === 'wm_triple_slash' &&
      !skillById.has('wm_triple_slash') &&
      skillById.has('nv_triple_slash')
    ) {
      return 'nv_triple_slash';
    }
    // Seamless upgrade back to wm_triple_slash once unlocked
    if (
      pageIdx === 0 &&
      slotKey === 'D' &&
      profile.jobId === 'weapon_master' &&
      rawId === 'nv_triple_slash' &&
      skillById.has('wm_triple_slash')
    ) {
      return 'wm_triple_slash';
    }

    // If explicitly bound to a technique option ID: keep ONLY while active/available; clear to null when off.
    if (optionById.has(rawId)) {
      return validAssignableSkillIds.has(rawId) ? rawId : null;
    }

    // If bound to a core14 skill and followActiveOptions is enabled, follow active technique replacement for that slot.
    if (followActive) {
      const coreSlot = coreSlotBySkillId.get(rawId);
      if (coreSlot) {
        const activeVariant = activeOptionBySlot.get(coreSlot);
        if (activeVariant && validAssignableSkillIds.has(activeVariant.id)) {
          return activeVariant.id;
        }
      }
    }

    return validAssignableSkillIds.has(rawId) ? rawId : null;
  };

  for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
    pageA[slotKey] = resolveBinding(baseLayout.pageA[slotKey] ?? null, 0, slotKey);
    pageB[slotKey] = resolveBinding(baseLayout.pageB[slotKey] ?? null, 1, slotKey);
  }

  return { pageA, pageB, skillById, validAssignableSkillIds };
}

/** Assign a skill ID to a target page/slot, automatically deduplicating the same ID within that page. */
export function assignSkillToHotbarSlotV36(
  layout: HotbarLayoutV36,
  page: 0 | 1,
  slotKey: HotbarSlotKey,
  skillId: string | null,
): HotbarLayoutV36 {
  const nextA: HotbarPageMap = { ...layout.pageA };
  const nextB: HotbarPageMap = { ...layout.pageB };
  const target = page === 0 ? nextA : nextB;
  if (skillId !== null) {
    for (const k of FIXED_SHORTCUT_SCAN_ORDER) {
      if (target[k] === skillId && k !== slotKey) {
        target[k] = null;
      }
    }
  }
  target[slotKey] = skillId;
  return {
    ...layout,
    pageA: nextA,
    pageB: nextB,
    layoutVersion: 1,
  };
}

export interface EffectiveEmptyShortcutContext {
  readonly profile: Pick<
    PlayerCampaignProfileV36,
    'jobId' | 'activeSkillPresetIndex' | 'emptiedQuickSlots' | 'hotbarPages'
  >;
  readonly rules: WeaponRulesV36;
  /** Currently unlocked, assignable, valid-level skill IDs (invalid/0-level refs are sanitized and do NOT count as occupied). */
  readonly validAssignableSkillIds?: ReadonlySet<string>;
  /** Physical slots currently occupied by an active TransformBar overlay (prevents transform bar from cheesing empty slots). */
  readonly activeTransformOccupiedSlots?: ReadonlySet<HotbarSlotKey>;
  readonly activeHotbarPage?: 0 | 1;
  /** Active Dark Knight chain bindings (each unique physical (boundPage, boundSlotKey) counts as 1 occupied slot). */
  readonly activeDarkKnightChainBindings?: readonly {
    readonly boundPage: 0 | 1;
    readonly boundSlotKey: HotbarSlotKey;
  }[];
  /** Optional explicit layout override (e.g. Dojo or gearReview trial). */
  readonly layoutOverride?: HotbarLayoutV36 | null;
}

export interface EffectiveEmptyShortcutResult {
  readonly occupiedStaticA: number;
  readonly occupiedStaticB: number;
  readonly extraDynamicOccupied: number;
  readonly occupiedTotal: number;
  readonly effectiveEmptyCount: number;
  readonly balmungYellowPct: number;
}

/**
 * ADR-6 Single Pure Function shared by Input, HUD, SkillTree, Dual-Engine Damage, and gearReview.ts.
 * Enforces cross-page anti-cheese conservation `max(0, 12 - (occupiedA + occupiedB + extraDynamic))`,
 * capped at +60% Primary Yellow.
 */
export function resolveEffectiveEmptyShortcuts(
  ctx: EffectiveEmptyShortcutContext,
): EffectiveEmptyShortcutResult {
  if (ctx.rules < 36) {
    const emptyCount = emptyShortcuts(ctx.profile.emptiedQuickSlots).length;
    const occupiedTotal = Math.max(0, FIXED_SHORTCUT_SCAN_ORDER.length - emptyCount);
    return {
      occupiedStaticA: occupiedTotal,
      occupiedStaticB: 0,
      extraDynamicOccupied: 0,
      occupiedTotal,
      effectiveEmptyCount: emptyCount,
      balmungYellowPct: Math.min(60, emptyCount * 5),
    };
  }
  const presetIdx = ctx.profile.activeSkillPresetIndex ?? 0;
  const layout: HotbarLayoutV36 | undefined =
    ctx.layoutOverride ?? ctx.profile.hotbarPages?.[ctx.profile.jobId]?.[presetIdx];
  if (!layout) {
    const emptyCount = emptyShortcuts(ctx.profile.emptiedQuickSlots).length;
    const occupiedTotal = Math.max(0, FIXED_SHORTCUT_SCAN_ORDER.length - emptyCount);
    return {
      occupiedStaticA: occupiedTotal,
      occupiedStaticB: 0,
      extraDynamicOccupied: 0,
      occupiedTotal,
      effectiveEmptyCount: emptyCount,
      balmungYellowPct: Math.min(60, emptyCount * 5),
    };
  }

  const isValid = (id: string | null): boolean =>
    id !== null && (!ctx.validAssignableSkillIds || ctx.validAssignableSkillIds.has(id));

  const occupiedA = new Set<HotbarSlotKey>();
  const occupiedB = new Set<HotbarSlotKey>();
  for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
    if (isValid(layout.pageA[slotKey] ?? null)) occupiedA.add(slotKey);
    if (isValid(layout.pageB[slotKey] ?? null)) occupiedB.add(slotKey);
  }

  const dynamicA = new Set<HotbarSlotKey>();
  const dynamicB = new Set<HotbarSlotKey>();
  if (ctx.activeDarkKnightChainBindings) {
    for (const bind of ctx.activeDarkKnightChainBindings) {
      const staticSet = bind.boundPage === 0 ? occupiedA : occupiedB;
      const dynSet = bind.boundPage === 0 ? dynamicA : dynamicB;
      if (!staticSet.has(bind.boundSlotKey)) {
        dynSet.add(bind.boundSlotKey);
      }
    }
  }
  if (ctx.activeTransformOccupiedSlots) {
    const isPageA = (ctx.activeHotbarPage ?? 0) === 0;
    const curStatic = isPageA ? occupiedA : occupiedB;
    const curDyn = isPageA ? dynamicA : dynamicB;
    for (const slotKey of ctx.activeTransformOccupiedSlots) {
      if (!curStatic.has(slotKey)) {
        curDyn.add(slotKey);
      }
    }
  }

  const occupiedStaticA = occupiedA.size;
  const occupiedStaticB = occupiedB.size;
  const extraDynamicOccupied = dynamicA.size + dynamicB.size;
  const occupiedTotal = occupiedStaticA + occupiedStaticB + extraDynamicOccupied;
  const effectiveEmptyCount = Math.max(0, FIXED_SHORTCUT_SCAN_ORDER.length - occupiedTotal);
  return {
    occupiedStaticA,
    occupiedStaticB,
    extraDynamicOccupied,
    occupiedTotal,
    effectiveEmptyCount,
    balmungYellowPct: Math.min(60, effectiveEmptyCount * 5),
  };
}

/** Read universal skill level isolated strictly by jobId + presetIndex (returns freeBaseLevel if unallocated). */
export function getUniversalSkillSpLevel(
  profile: Pick<PlayerCampaignProfileV36, 'jobId' | 'activeSkillPresetIndex' | 'universalSpLevelsByJob'>,
  skillId: string,
  jobId: PlayableJobId = profile.jobId,
  presetIndex: number = profile.activeSkillPresetIndex ?? 0,
): number {
  const entry = UNIVERSAL_SKILL_BY_ID.get(skillId === 'universal_leap' ? 'univ_leap' : skillId);
  if (!entry) return 0;
  const stored = profile.universalSpLevelsByJob?.[jobId]?.[presetIndex]?.[entry.skillId];
  if (stored === undefined) return entry.freeBaseLevel;
  return Math.max(entry.freeBaseLevel, Math.min(entry.maxLevel, Math.floor(stored)));
}

/** Allocate or refund universal skill SP strictly inside profile.universalSpLevelsByJob[jobId][presetIndex]. */
export function allocateUniversalSkillSp(
  profile: PlayerCampaignProfileV36,
  skillId: string,
  delta: number,
  rules: WeaponRulesV36 = 36,
): { ok: boolean; newLevel: number; reason?: string } {
  hydrateProfileDefaults(profile);
  const entry = UNIVERSAL_SKILL_BY_ID.get(skillId === 'universal_leap' ? 'univ_leap' : skillId);
  if (!entry) return { ok: false, newLevel: 0, reason: '未知通用技能' };
  const jobId = profile.jobId;
  const presetIdx = Math.max(0, Math.min(2, profile.activeSkillPresetIndex ?? 0));
  const cur = getUniversalSkillSpLevel(profile, entry.skillId, jobId, presetIdx);
  if (!Number.isSafeInteger(delta) || delta === 0) {
    return { ok: false, newLevel: cur, reason: '无效加点变化' };
  }
  const next = cur + delta;
  if (next < entry.freeBaseLevel || next > entry.maxLevel) {
    return { ok: false, newLevel: cur, reason: '已达通用技能等级边界' };
  }
  if (delta > 0) {
    const budget = getSkillBuildBudgetUsage(profile, presetIdx, rules);
    const needed = delta * entry.spCostPerLevel;
    if (needed > budget.remainingSp) {
      return { ok: false, newLevel: cur, reason: `剩余 SP 不足，需 ${needed}，剩 ${budget.remainingSp}` };
    }
  }
  if (!profile.universalSpLevelsByJob) profile.universalSpLevelsByJob = {};
  if (!profile.universalSpLevelsByJob[jobId]) profile.universalSpLevelsByJob[jobId] = {};
  if (!profile.universalSpLevelsByJob[jobId]![presetIdx]) profile.universalSpLevelsByJob[jobId]![presetIdx] = {};
  const map = profile.universalSpLevelsByJob[jobId]![presetIdx]!;
  if (next <= entry.freeBaseLevel) {
    delete map[entry.skillId];
  } else {
    map[entry.skillId] = next;
  }
  return { ok: true, newLevel: next };
}

/** V36 (WS-4 §1.3 #9): Read Dark Knight dual-page chain defs for a preset (deterministic default when legacy undefined). */
export function getDarkKnightChainsForPreset(
  profile: Pick<PlayerCampaignProfile, 'skillPresets' | 'activeSkillPresetIndex'>,
  presetIndex?: number,
): DarkKnightChainDef[] {
  const idx = Math.max(0, Math.min(2, presetIndex ?? profile.activeSkillPresetIndex ?? 0));
  const saved = profile.skillPresets?.[idx]?.dkChains;
  if (saved && saved.length >= 2 && validateDarkKnightChains(saved).valid) {
    return saved.map((c) => ({ ...c, stageSkillIds: [...c.stageSkillIds] }));
  }
  return defaultDarkKnightChains();
}

/** V36 (WS-4 §1.3 #9): Persist validated Dark Knight dual-page chain defs into the specified preset. */
export function setDarkKnightChainsForPreset(
  profile: PlayerCampaignProfile,
  chains: readonly DarkKnightChainDef[],
  presetIndex?: number,
): { ok: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  const check = validateDarkKnightChains(chains);
  if (!check.valid) {
    return { ok: false, reason: check.errors.join('; ') };
  }
  const idx = Math.max(0, Math.min(2, presetIndex ?? profile.activeSkillPresetIndex ?? 0));
  profile.skillPresets![idx]!.dkChains = chains.map((c) => ({
    ...c,
    stageSkillIds: [...c.stageSkillIds],
  }));
  return { ok: true };
}

/** V36 (WS-4 §4.1): Read optional SP levels (0..5) invested into a ClassPassiveSpec on the current preset. */
export function getClassPassiveOptionalSpLevel(
  profile: Pick<PlayerCampaignProfile, 'jobId' | 'skillPresets' | 'activeSkillPresetIndex'>,
  passiveId: string,
  presetIndex?: number,
): number {
  const idx = Math.max(0, Math.min(2, presetIndex ?? profile.activeSkillPresetIndex ?? 0));
  const raw = profile.skillPresets?.[idx]?.skillSpLevels?.[passiveId] ?? 0;
  return Math.max(0, Math.min(AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS, Math.floor(raw)));
}

/** V36 (WS-4 §4.1 ADR-2): Allocate or refund optional 0..5 SP levels (40 SP/lv) on an awakening ClassPassiveSpec. */
export function allocateClassPassiveSp(
  profile: PlayerCampaignProfile,
  passiveId: string,
  delta: number,
  rules: WeaponRulesV36 = 36,
): { ok: boolean; newOptionalLevel: number; reason?: string } {
  hydrateProfileDefaults(profile);
  const spec = getClassPassiveByIdV36(profile.jobId, passiveId);
  if (!spec || spec.autoGrantAtAwakeningTier === undefined) {
    return { ok: false, newOptionalLevel: 0, reason: '仅觉醒机制被动支持 0~5 级可选 SP 投入' };
  }
  if ((profile.awakeningTier ?? 0) < spec.autoGrantAtAwakeningTier) {
    return { ok: false, newOptionalLevel: 0, reason: `尚未达到 ${spec.autoGrantAtAwakeningTier} 觉阶段` };
  }
  const idx = Math.max(0, Math.min(2, profile.activeSkillPresetIndex ?? 0));
  const preset = profile.skillPresets![idx]!;
  const cur = getClassPassiveOptionalSpLevel(profile, passiveId, idx);
  if (!Number.isSafeInteger(delta) || delta === 0) {
    return { ok: false, newOptionalLevel: cur, reason: '无效加点变化' };
  }
  const cap = spec.maxOptionalSpLevels ?? AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS;
  const next = cur + delta;
  if (next < 0 || next > cap) {
    return { ok: false, newOptionalLevel: cur, reason: `可选 SP 等级范围 0~${cap}` };
  }
  const costPerLv = spec.spCostPerLevel || AWAKENING_PASSIVE_OPTIONAL_SP_COST;
  if (delta > 0) {
    const budget = getSkillBuildBudgetUsage(profile, idx, rules);
    if (delta * costPerLv > budget.remainingSp) {
      return { ok: false, newOptionalLevel: cur, reason: `剩余 SP 不足` };
    }
  }
  if (next <= 0) delete preset.skillSpLevels[passiveId];
  else preset.skillSpLevels[passiveId] = next;
  return { ok: true, newOptionalLevel: next };
}

export function runeFactors(p:Pick<PlayerCampaignProfile,'equippedRunes'>, skillId:string) {
  let cooldown = 1, range = 1, damage = 1;
  for (const rune of p.equippedRunes ?? []) {
    if (rune.targetSkillId !== skillId) continue;
    cooldown *= 1 + (rune.cooldownPct ?? 0)/100;
    range *= 1 + (rune.rangePct ?? 0)/100;
    damage *= 1 + (rune.damagePct ?? 0)/100;
  }
  return {cooldown,range,damage};
}

// JSON saves carry both the original three slots and the full equipment grid. The
// forge writes to the grid. Take that instance as a whole, including downgrades,
// pity and cleared inheritance sources. Leave distinct items for restoreEquipment.
const WORN_ALIASES = [['weapon','weapon'],['armor','top'],['accessory','bracelet']] as const;
function linkWornEquipment(p:PlayerCampaignProfile, ...selected:OwnedGearInstance[]) {
  for(const [key,slot] of WORN_ALIASES){
    const old=p.equipped[key], current=p.extendedEquipped?.[slot];
    if(!old || !current || old===current || old.uid!==current.uid || old.templateId!==current.templateId)continue;
    p.equipped[key]=current;
    // Rebind a selection only if the caller held the original object, never a stale copy.
    for(let i=0;i<selected.length;i++)if(selected[i]===old)selected[i]=current;
  }
  return selected;
}

/** Hydrate M1 save profiles seamlessly with M2 default fields (zero save breakage). */
export function hydrateProfileDefaults(profile: PlayerCampaignProfile): PlayerCampaignProfile {
  if (profile.awakeningTier === undefined) profile.awakeningTier = 0;
  if (profile.stealSkillLearned === undefined) profile.stealSkillLearned = false;
  if (profile.hellRiftGauge === undefined) profile.hellRiftGauge = 0;
  if (!Array.isArray(profile.hellWishlist)) profile.hellWishlist = [];
  if (!profile.epicFragments) profile.epicFragments = {};
  if (!Array.isArray(profile.epicEncyclopediaUnlocked)) profile.epicEncyclopediaUnlocked = [];
  if (profile.towerHighestFloor === undefined) profile.towerHighestFloor = 0;
  if (profile.towerActiveFloor === undefined) profile.towerActiveFloor = 1;
  if (profile.materials.powerfulEnergies === undefined) profile.materials.powerfulEnergies = 12;
  if (profile.materials.borodinSeals === undefined) profile.materials.borodinSeals = 0;
  if (profile.materials.terraniteOres === undefined) profile.materials.terraniteOres = 0;
  if (profile.materials.screamingEyes === undefined) profile.materials.screamingEyes = 0;
  if (profile.materials.trueAncientStones === undefined) profile.materials.trueAncientStones = 0;
  if (profile.materials.interdimensionalFragments === undefined) {
    profile.materials.interdimensionalFragments = 0;
  }
  if (profile.buffSwapBonusLevel === undefined) profile.buffSwapBonusLevel = 0;
  if (!Array.isArray(profile.equippedTalismans)) profile.equippedTalismans = [];
  if (!Array.isArray(profile.ownedChronicleSets)) profile.ownedChronicleSets = [];
  if (profile.activeChronicleSetId === undefined) profile.activeChronicleSetId = null;
  if (!profile.ownedDolls) profile.ownedDolls = { doll_no28: 2 };
  if (profile.activeSupportDollId === undefined) profile.activeSupportDollId = 'doll_no28';
  if (profile.consumables.mindStimulant === undefined) profile.consumables.mindStimulant = 2;
  if (profile.consumables.superArmorPotion === undefined) profile.consumables.superArmorPotion = 2;
  if (profile.consumables.sacredBlessing === undefined) profile.consumables.sacredBlessing = 0;
  if (profile.consumables.worldToy === undefined) profile.consumables.worldToy = 3;
  // M4 backward-compatible defaults
  if (profile.trueAwakeningLink === undefined) profile.trueAwakeningLink = 'first';
  if (profile.materials.antonSoulFragments === undefined) profile.materials.antonSoulFragments = 0;
  if (profile.materials.despairSeals === undefined) profile.materials.despairSeals = 0;
  if (profile.despairTowerHighestFloor === undefined) profile.despairTowerHighestFloor = 0;
  if (profile.despairTowerActiveFloor === undefined) profile.despairTowerActiveFloor = 1;
  if (profile.despairF100BoxClaimed === undefined) profile.despairF100BoxClaimed = false;
  if (profile.epic85WeaponSelectorBoxes === undefined) profile.epic85WeaponSelectorBoxes = 0;
  if (profile.antonRaidClears === undefined) profile.antonRaidClears = 0;
  if (!Array.isArray(profile.explorerAssists)) profile.explorerAssists = ['asura', 'crusader'];
  if (profile.activeExplorerAssist === undefined) profile.activeExplorerAssist = 'asura';
  if (!Array.isArray(profile.explorerGarrisonSquad)) profile.explorerGarrisonSquad = ['soul_bender', 'nen_master'];
  if (profile.arenaTier === undefined) profile.arenaTier = 1;
  if (profile.arenaBestTier === undefined) profile.arenaBestTier = 1;
  if (profile.arenaWins === undefined) profile.arenaWins = 0;
  if (!Array.isArray(profile.arenaReplays)) profile.arenaReplays = [];
  if (!Array.isArray(profile.completedCurriculum71)) profile.completedCurriculum71 = [];
  if (!Array.isArray(profile.verifiedCurriculumDrills)) profile.verifiedCurriculumDrills = [];
  profile.emptiedQuickSlots = emptyShortcuts(profile.emptiedQuickSlots);
  if (!Array.isArray(profile.unlockedClasses)) {
    profile.unlockedClasses = profile.jobId !== 'slayer_novice' ? [profile.jobId] : [];
  }
  if (profile.trueAwakeningTrialCleared === undefined) profile.trueAwakeningTrialCleared = false;
  if (profile.illusionTowerHighestFloor === undefined) profile.illusionTowerHighestFloor = 0;
  if (profile.stealSkillId === undefined) profile.stealSkillId = null;
  if (!Array.isArray(profile.skillPresets) || profile.skillPresets.length < 3) {
    profile.skillPresets = [
      { name: '预设 1 · 主线刷图', skillSpLevels: {}, skillTpLevels: {} },
      { name: '预设 2 · 攻坚爆发', skillSpLevels: {}, skillTpLevels: {} },
      { name: '预设 3 · 决斗连招', skillSpLevels: {}, skillTpLevels: {} },
    ];
  }
  if(![0,1,2].includes(profile.activeSkillPresetIndex??-1))profile.activeSkillPresetIndex=0;
  if (!Array.isArray(profile.equippedRunes)) profile.equippedRunes = [];
  if (!Array.isArray(profile.buffSwapRegisteredUids)) profile.buffSwapRegisteredUids = [];
  if (!profile.extendedEquipped) {
    profile.extendedEquipped = {
      weapon: profile.equipped.weapon ?? null,
      top: profile.equipped.armor ?? null,
      bottom: null,
      shoulder: null,
      belt: null,
      shoes: null,
      bracelet: profile.equipped.accessory ?? null,
      necklace: null,
      ring: null,
      subEquip: null,
      magicStone: null,
      earring: null,
      title: null,
      creature: null,
      aura: null,
      avatar: null,
    };
  }
  if (!Array.isArray(profile.redeemedRewardIds)) profile.redeemedRewardIds = [];
  if (!Array.isArray(profile.claimedDispatchReceiptIds)) profile.claimedDispatchReceiptIds = [];
  if (!Array.isArray(profile.pendingRewards)) profile.pendingRewards = [];
  if (profile.activeAntonRaid === undefined) profile.activeAntonRaid = null;
  return profile;
}

export function initialWeapon(gear:GearTemplate[],job:PlayableJobId) {
  const sub=job==='slayer_novice'?'katana':JOB_LABELS_CN[job].allowedWeapons[0];
  return gear.find(g=>g.slot==='weapon' && g.weaponSubType===sub && g.levelReq===1 && g.rarity==='common');
}

export function createStarterProfile(starterGear: GearTemplate[],job:PlayableJobId='slayer_novice'): PlayerCampaignProfile {
  const ironBlade = initialWeapon(starterGear,job) ?? (job==='slayer_novice'?starterGear[0]:undefined);
  if(job!=='slayer_novice' && !ironBlade)throw Error('缺少该职业的入门武器');
  const noviceArmor = starterGear.find((g) => g.id === 'm1_arm_novice_cloth') ?? null;

  return hydrateProfileDefaults({
    schemaVersion: 2,
    characterId: 'char_arad_01',
    characterName: '星港守望者',
    jobId: job,
    level: 1,
    exp: 0,
    awakeningTier: 0,
    stealSkillLearned: false,
    vitality: 156,
    maxVitality: 156,
    reviveCoins: 5,
    assistMode: false,
    crystalElement: null,
    activeMealId: null,
    clearedDungeons: [],
    worldMilestones: job==='slayer_novice'?[]:['starting_job'],
    hellRiftGauge: 0,
    hellWishMode: 'auto',
    hellWishlist: [],
    epicFragments: {},
    epicEncyclopediaUnlocked: [],
    towerHighestFloor: 0,
    towerActiveFloor: 1,
    equipped: {
      weapon: ironBlade ? instantiateGear(ironBlade, 'gear_init_wpn') : null,
      armor: noviceArmor ? instantiateGear(noviceArmor, 'gear_init_arm') : null,
      accessory: null,
    },
    inventory: [],
    ownedCards: {},
    materials: {
      gold: 3500,
      colorlessCubes: 120,
      coloredCubes: 40,
      furnaceCoals: 25,
      rareSouls: 2,
      uniqueSouls: 0,
      hellInvitations: 18,
      bossCatalysts: 0,
      powerfulEnergies: 12,
      borodinSeals: 0,
      terraniteOres: 0,
      screamingEyes: 0,
    },
    consumables: {
      remiKiss: 8,
      warlordPotion: 3,
      fateCoin: 5,
    },
    redeemedRunIds: [],
    pendingSettlement: null,
  });
}

/** Add EXP and perform multi-level ups up to Lv.85 cap. */
export function grantCharacterExp(
  profile: PlayerCampaignProfile,
  expGain: number
): { levelsGained: number; newLevel: number } {
  const startLv = profile.level;
  // Preserve a legacy cap balance without growing a fictitious next level.
  if (startLv >= 85) return {levelsGained:0,newLevel:startLv};
  profile.exp += Math.max(0, Math.floor(expGain));
  while (profile.level < 85) {
    const req = expRequiredForLevel(profile.level);
    if (profile.exp >= req) {
      profile.exp -= req;
      profile.level += 1;
    } else {
      break;
    }
  }
  if (profile.level === 85) profile.exp = 0;
  return { levelsGained: profile.level - startLv, newLevel: profile.level };
}

/** Instant free rest at Seria Tavern (zero real-time fatigue lock). */
export function restAtSeriaTavern(profile: PlayerCampaignProfile): void {
  profile.vitality = profile.maxVitality;
  profile.reviveCoins = Math.max(profile.reviveCoins, 5);
  profile.consumables.remiKiss = Math.max(profile.consumables.remiKiss, 8);
}

/** Order Moonlight Tavern expedition meal buff. */
export function orderTavernMeal(profile: PlayerCampaignProfile, meal: TavernMealDef): boolean {
  if (profile.materials.gold < meal.costGold) return false;
  profile.materials.gold -= meal.costGold;
  profile.activeMealId = meal.id;
  return true;
}

/** Portable Disassembler (便携分解机): turns unwanted drops into cubes, coals & souls. */
export function disassembleGear(
  profile: PlayerCampaignProfile,
  uid: string
): {
  success: boolean;
  colorlessCubes: number;
  coloredCubes: number;
  furnaceCoals: number;
  rareSouls: number;
  uniqueSouls: number;
} {
  const idx = profile.inventory.findIndex((item) => item.uid === uid);
  if (idx === -1 || profile.secondaryWeaponUid === uid) {
    return {
      success: false,
      colorlessCubes: 0,
      coloredCubes: 0,
      furnaceCoals: 0,
      rareSouls: 0,
      uniqueSouls: 0,
    };
  }
  const [item] = profile.inventory.splice(idx, 1);
  const out = disassemblyYield(item, profile.workshopLevels);
  unregisterSwapItem(profile,uid);
  profile.materials.colorlessCubes += out.colorlessCubes;
  profile.materials.coloredCubes += out.coloredCubes;
  profile.materials.furnaceCoals += out.furnaceCoals;
  profile.materials.rareSouls += out.rareSouls;
  profile.materials.uniqueSouls += out.uniqueSouls;
  return {success:true,...out};
}

export function disassemblyYield(item:OwnedGearInstance, levels?:AccountWorkshopLevels) {
  let colorlessCubes = 0;
  let coloredCubes = 0;
  let furnaceCoals = 0;
  let rareSouls = 0;
  let uniqueSouls = 0;

  switch (item.rarity) {
    case 'common':
      colorlessCubes = 12;
      furnaceCoals = 2;
      break;
    case 'uncommon':
      colorlessCubes = 8;
      coloredCubes = 8;
      furnaceCoals = 3;
      break;
    case 'rare':
      colorlessCubes = 16;
      coloredCubes = 4;
      furnaceCoals = 6;
      rareSouls = 1;
      break;
    case 'unique':
    case 'legendary':
    case 'epic':
      colorlessCubes = 28;
      coloredCubes = 10;
      furnaceCoals = 10;
      uniqueSouls = 1;
      break;
  }

  const bonus = workshopBonus('disassembler', workshopLevel(levels, 'disassembler'));
  return {
    colorlessCubes: colorlessCubes + bonus,
    coloredCubes,
    furnaceCoals: furnaceCoals + bonus / 2,
    rareSouls,
    uniqueSouls,
  };
}

// --- Kiri Zero-Destruction Soul-Pity Reinforcement (+1 .. +15 per FINAL-DESIGN.md §4.5) ---

export interface ReinforceTierRule {
  nextLevel: number;
  atkBonusPct: number;
  baseSuccessChance: number;
  pityGainOnFail: number;
  failAnchorFloor: number;
  dropsOneLevelOnFail: boolean;
  goldCost: number;
  coalCost: number;
  catalystCost: number;
}

const REINFORCE_ATK_BONUS_PCT: number[] = [
  0, 3, 6, 9, 12, 16, 20, 24, 30, 37, 45, 56, 70, 86, 105, 130,
];

export function getReinforceAtkBonusPct(reinforceLevel: number): number {
  const lv = Math.max(0, Math.min(15, Math.floor(reinforceLevel)));
  return REINFORCE_ATK_BONUS_PCT[lv];
}

export function getReinforceTierRule(currentLevel: number): ReinforceTierRule | null {
  if (currentLevel >= 15 || currentLevel < 0) return null;
  const next = currentLevel + 1;
  if (next <= 7) {
    return {
      nextLevel: next,
      atkBonusPct: REINFORCE_ATK_BONUS_PCT[next],
      baseSuccessChance: Math.min(1, Math.max(0.8, 1.03 - next * 0.03)),
      pityGainOnFail: 35,
      failAnchorFloor: currentLevel,
      dropsOneLevelOnFail: false,
      goldCost: 600 + next * 350,
      coalCost: 2 + Math.floor(next / 2),
      catalystCost: 0,
    };
  }
  if (next <= 10) {
    const chances: Record<number, number> = { 8: 0.6, 9: 0.5, 10: 0.4 };
    return {
      nextLevel: next,
      atkBonusPct: REINFORCE_ATK_BONUS_PCT[next],
      baseSuccessChance: chances[next],
      pityGainOnFail: 25,
      failAnchorFloor: currentLevel,
      dropsOneLevelOnFail: false,
      goldCost: 3000 + (next - 7) * 1800,
      coalCost: 6 + (next - 7) * 2,
      catalystCost: 0,
    };
  }
  if (next <= 12) {
    return {
      nextLevel: next,
      atkBonusPct: REINFORCE_ATK_BONUS_PCT[next],
      baseSuccessChance: next === 11 ? 0.3 : 0.22,
      pityGainOnFail: 18,
      failAnchorFloor: 10, // Safe Anchor +10!
      dropsOneLevelOnFail: true,
      goldCost: next === 11 ? 9500 : 14000,
      coalCost: next === 11 ? 14 : 18,
      catalystCost: 0,
    };
  }
  // +13 .. +15: Safe Milestone Anchors (+12 and +13), requires Boss Catalysts, NEVER DESTROYS ITEM!
  const highChances: Record<number, number> = { 13: 0.15, 14: 0.1, 15: 0.08 };
  const highPity: Record<number, number> = { 13: 15, 14: 12, 15: 10 };
  const anchors: Record<number, number> = { 13: 12, 14: 13, 15: 13 };
  return {
    nextLevel: next,
    atkBonusPct: REINFORCE_ATK_BONUS_PCT[next],
    baseSuccessChance: highChances[next],
    pityGainOnFail: highPity[next],
    failAnchorFloor: anchors[next],
    dropsOneLevelOnFail: true,
    goldCost: 20000 + (next - 12) * 12000,
    coalCost: 24 + (next - 12) * 6,
    catalystCost: next === 15 ? 2 : 1,
  };
}

export interface ReinforceCost {
  key: 'gold' | 'furnaceCoals' | 'bossCatalysts';
  label: string;
  owned: number;
  required: number;
  missing: number;
}

/** Preview the next paid attempt without consuming materials or advancing the RNG. */
export function previewKiriReinforce(materials: MaterialBank, item: OwnedGearInstance) {
  if (!COMBAT_TWELVE_SLOTS.includes(gearSlot(item))) return null;
  const rule = getReinforceTierRule(item.reinforceLevel);
  if (!rule) return null;
  const cost = (key: ReinforceCost['key'], label: string, required: number): ReinforceCost => {
    const owned = materials[key] ?? 0;
    return { key, label, owned, required, missing: Math.max(0, required - owned) };
  };
  const costs = [
    cost('gold', '金币', rule.goldCost),
    cost('furnaceCoals', '炉岩炭', rule.coalCost),
    cost('bossCatalysts', '首领精髓', rule.catalystCost),
  ].filter(row => row.required > 0);

  const peak = Math.max(item.peakReinforceLevel ?? 0, item.reinforceLevel);
  const failurePity = Math.min(100, item.soulPityPct + rule.pityGainOnFail);
  // A new peak is guaranteed on the attempt that would fill pity. At an anchor
  // full pity can skip a level, but the fee is still based on the current level.
  const guaranteed = item.soulPityPct >= 100 || (rule.nextLevel > peak && failurePity >= 100);
  const target = guaranteed ? Math.min(15, peak + 1) : rule.nextLevel;
  return {
    costs, canPay: costs.every(row => row.missing === 0), peak, guaranteed, target,
    successChance: guaranteed ? 1 : rule.baseSuccessChance,
    atkBonusPct: item.slot==='weapon' ? getReinforceAtkBonusPct(target) : 0,
    failureLevel: rule.dropsOneLevelOnFail
      ? Math.max(rule.failAnchorFloor, item.reinforceLevel - 1)
      : item.reinforceLevel,
    failurePity,
  };
}

export interface ReinforceOutcome {
  executed: boolean;
  charged: ReinforceCost[];
  reason?: string;
  succeeded: boolean;
  wasPityGuaranteed: boolean;
  newLevel: number;
  newSoulPityPct: number;
}

/**
 * Kiri Zero-Destruction Reinforcement:
 * - Never destroys equipment
 * - 100% Soul Pity guarantees next upgrade
 * - Respects +10 / +12 / +13 safe anchor floors
 */
export function attemptKiriReinforce(
  profile: PlayerCampaignProfile,
  item: OwnedGearInstance,
  rng: SeededPRNG
): ReinforceOutcome {
  [item]=linkWornEquipment(profile,item);
  const slot=gearSlot(item);
  const worn=profile.extendedEquipped?.[slot];
  const legacy=slot==='weapon'?profile.equipped.weapon:slot==='top'?profile.equipped.armor:slot==='bracelet'?profile.equipped.accessory:null;
  if(item!==worn && item!==legacy && !profile.inventory.includes(item)){
    return {executed:false,charged:[],reason:'装备位置已变化，请重新选择',succeeded:false,wasPityGuaranteed:false,
      newLevel:item.reinforceLevel,newSoulPityPct:item.soulPityPct};
  }
  const preview = previewKiriReinforce(profile.materials, item);
  if (!preview || !preview.canPay) {
    const reason = preview
      ? preview.costs.filter(row => row.missing > 0)
          .map(row => `${row.label}不足（还缺 ${row.missing}，需 ${row.required}）`).join('、')
      : HONOR_FOUR_SLOTS.includes(gearSlot(item)) ? '荣誉装备无法强化' : '已达最大强化上限 +15';
    return {
      executed: false, charged: [], reason,
      succeeded: false, wasPityGuaranteed: false,
      newLevel: item.reinforceLevel, newSoulPityPct: item.soulPityPct,
    };
  }

  for (const { key, required } of preview.costs) profile.materials[key] -= required;
  const succeeded = preview.guaranteed || rng.chance(preview.successChance);
  if (succeeded) {
    item.reinforceLevel = preview.target;
    if (preview.target > preview.peak) {
      item.peakReinforceLevel = preview.target;
      item.soulPityPct = 0;
    }
  } else {
    item.soulPityPct = preview.failurePity;
    item.reinforceLevel = preview.failureLevel;
  }

  return {
    executed: true,
    charged: preview.costs,
    succeeded,
    wasPityGuaranteed: preview.guaranteed,
    newLevel: item.reinforceLevel,
    newSoulPityPct: item.soulPityPct,
  };
}

/** Linus Lossless Enhancement Inherit (托伦无损铭刻继承). */
export function inheritEnhancementLossless(
  profile: PlayerCampaignProfile,
  source: OwnedGearInstance,
  target: OwnedGearInstance,
  feeGold = 1500
): { success: boolean; reason?: string } {
  [source,target]=linkWornEquipment(profile,source,target);

  if (gearSlot(source) !== gearSlot(target)) {
    return { success: false, reason: '仅允许同部位装备无损铭刻继承' };
  }
  if (source.uid === target.uid) {
    return { success: false, reason: '源装备与目标装备相同' };
  }
  if (profile.materials.gold < feeGold) {
    return { success: false, reason: `铭刻费用不足 (需 ${feeGold} 金币)` };
  }
  profile.materials.gold -= feeGold;
  target.reinforceLevel = Math.max(target.reinforceLevel, source.reinforceLevel);
  target.peakReinforceLevel = Math.max(
    target.peakReinforceLevel ?? 0,
    source.peakReinforceLevel ?? source.reinforceLevel
  );
  target.soulPityPct = Math.max(target.soulPityPct, source.soulPityPct);
  target.refineLevel = Math.max(target.refineLevel ?? 0, source.refineLevel ?? 0);
  target.refinePityPct = Math.max(target.refinePityPct ?? 0, source.refinePityPct ?? 0);
  if (source.enchantCardId) {
    target.enchantCardId = source.enchantCardId;
  }
  source.reinforceLevel = 0;
  source.peakReinforceLevel = 0;
  source.soulPityPct = 0;
  source.refineLevel = 0;
  source.refinePityPct = 0;
  source.enchantCardId = null;
  return { success: true };
}

/** Enchant the exact owned instance. A card always stays with that item. */
export function applyMonsterCardEnchant(
  profile: PlayerCampaignProfile,
  item: OwnedGearInstance,
  card: MonsterCardDef
): { success: boolean; reason?: string } {
  [item]=linkWornEquipment(profile,item);
  const count = profile.ownedCards[card.id] ?? 0;
  if (count <= 0) {
    return { success: false, reason: `未持有【${card.name}】` };
  }
  if (!canEnchant(item,card)) return {success:false,reason:'此卡不能用于所选部位'};
  const slot=gearSlot(item);
  const worn=profile.extendedEquipped?.[slot];
  const legacy=slot==='weapon'?profile.equipped.weapon:slot==='top'?profile.equipped.armor:
    slot==='bracelet'?profile.equipped.accessory:null;
  if(item!==worn && item!==legacy && !profile.inventory.includes(item))
    return {success:false,reason:'装备位置已变化，请重新选择'};
  if(item.enchantCardId===card.id)return {success:false,reason:'此装备已附有同一张卡'};

  profile.ownedCards[card.id] = count - 1;
  if (profile.ownedCards[card.id] <= 0) {
    delete profile.ownedCards[card.id];
  }
  item.enchantCardId = card.id;
  if(worn?.uid===item.uid)worn.enchantCardId=card.id;
  if(legacy?.uid===item.uid)legacy.enchantCardId=card.id;
  return { success: true };
}

/** Check whether character qualifies for Lv.18 Job Advancement (Weapon Master / Berserker). */
export function canAdvanceSlayerJob(profile: PlayerCampaignProfile): boolean {
  return (
    profile.jobId === 'slayer_novice' &&
    profile.level >= 18 &&
    profile.clearedDungeons.includes('gf_shadow_thunderland')
  );
}

/** Complete Job Advancement at 盲剑师 into Weapon Master or Berserker. */
export function advanceSlayerJob(
  profile: PlayerCampaignProfile,
  chosenClass: ClassId,
  giftWeapon?: GearTemplate
): boolean {
  if (!canAdvanceSlayerJob(profile)) return false;
  hydrateProfileDefaults(profile);
  changeTrainingJob(profile,chosenClass);
  if (!profile.unlockedClasses!.includes(chosenClass)) {
    profile.unlockedClasses!.push(chosenClass);
  }
  if (!profile.worldMilestones.includes(`job_${chosenClass}`)) {
    profile.worldMilestones.push(`job_${chosenClass}`);
  }
  if (giftWeapon) {
    const inst = instantiateGear(giftWeapon, `gear_job_gift_${profile.characterId}_${chosenClass}`);
    profile.inventory.push(inst);
  }
  return true;
}

/** Classic Tidemark Style Evaluation Rank (C -> SSS). */
export function evaluateDungeonStyleRank(params: {
  maxCombo: number;
  counterCount: number;
  backAttackCount: number;
  groggyBreaks: number;
  hitsTaken: number;
  journey?: { rooms:number; ticks:number; difficulty:DungeonDifficulty; revives:number; orders?:number };
}): 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS' {
  if (params.journey) {
    if (!params.maxCombo && !params.counterCount && !params.backAttackCount && !params.groggyBreaks) return 'C';
    const {rooms, ticks, difficulty, revives} = params.journey;
    // Normalize by rooms actually visited. A short burst and a clean, quick
    // clear can both score well, but repeated hits or a revive cost top grades.
    const count = Math.max(1, rooms);
    const hits = params.hitsTaken / count;
    const precision = 24 / (1 + 1.8 * hits);
    const roomSeconds = ticks / (60 * count);
    const pace = Math.max(4, Math.min(21, 34 - roomSeconds * 2.6));
    const chain = Math.min(22, 9 + Math.sqrt(params.maxCombo) * 2.7);
    const maneuvers = params.counterCount + params.backAttackCount * .65 + params.groggyBreaks * 2;
    const tactics = Math.min(22, Math.sqrt(maneuvers / count) * 10);
    const challenge = {normal:0, expert:2, master:4, king:6, slayer:8}[difficulty];
    // Optional objectives can lift a borderline grade. Keep the effect small
    // enough that the direct route can still reach SSS in every chapter.
    const objectives = Math.min(2,params.journey.orders ?? 0) * 2;
    // A quick, untouched run can finish before the enemy has enough turns
    // to supply many counters. Keep this bonus bounded and job-independent.
    const clean = hits === 0 && !revives ? 5 + Math.min(4,Math.max(0,6-roomSeconds)*2) : 0;
    const score = 8 + precision + pace + chain + tactics + clean + objectives + challenge - 8 * revives;
    if (score >= 88 && !revives && hits <= .16) return 'SSS';
    if (score >= 79 && !revives && hits <= .5) return 'SS';
    if (score >= 72 && hits <= 1.25 && revives < 2) return 'S';
    if (score >= 48 && hits <= 2.3) return 'A';
    return score >= 31 ? 'B' : 'C';
  }

  const score =
    params.maxCombo * 3 +
    params.counterCount * 14 +
    params.backAttackCount * 10 +
    params.groggyBreaks * 24 -
    params.hitsTaken * 7;
  if (score >= 90 && params.hitsTaken <= 5) return 'SSS';
  if (score >= 65) return 'SS';
  if (score >= 42) return 'S';
  if (score >= 24) return 'A';
  if (score >= 10) return 'B';
  return 'C';
}

// --- M2: Jun 1~8 Fixed-Damage Refining (小铁柱固伤锻造), 1st Awakening, Hell Party & Ancient Crafting ---

const REFINE_INDEP_BONUS_PCT: number[] = [0, 4, 8, 13, 19, 25, 32, 39, 46];

export function getRefineIndepBonusPct(refineLevel = 0): number {
  const lv = Math.max(0, Math.min(8, Math.floor(refineLevel)));
  return REFINE_INDEP_BONUS_PCT[lv];
}

export interface RefineTierRule {
  nextLevel: number;
  indepBonusPct: number;
  baseSuccessChance: number;
  pityGainOnFail: number;
  energyCost: number;
}

export function getRefineTierRule(currentLevel = 0): RefineTierRule | null {
  if (currentLevel < 0 || currentLevel >= 8) return null;
  const next = currentLevel + 1;
  const chances = [0, 0.9, 0.8, 0.65, 0.5, 0.35, 0.25, 0.18, 0.12];
  const pity = [0, 50, 40, 34, 28, 25, 20, 17, 15];
  const costs = [0, 8, 12, 16, 22, 30, 40, 52, 68];
  return {
    nextLevel: next,
    indepBonusPct: REFINE_INDEP_BONUS_PCT[next],
    baseSuccessChance: chances[next],
    pityGainOnFail: pity[next],
    energyCost: costs[next],
  };
}

/** Small Iron Pillar (小铁柱) 1~8 Fixed-Damage Refining — zero regression, 100% furnace heat pity! */
export function attemptJunRefine(
  profile: PlayerCampaignProfile,
  item: OwnedGearInstance,
  rng: SeededPRNG
): {
  executed: boolean;
  reason?: string;
  succeeded: boolean;
  wasPityGuaranteed: boolean;
  newRefineLevel: number;
  newRefinePityPct: number;
} {
  hydrateProfileDefaults(profile);
  [item]=linkWornEquipment(profile,item);
  const curLv = item.refineLevel ?? 0;
  const curPity = item.refinePityPct ?? 0;
  if (item.slot !== 'weapon') {
    return {
      executed: false,
      reason: caption("仅武器可进行阿砧固伤锻造"),
      succeeded: false,
      wasPityGuaranteed: false,
      newRefineLevel: curLv,
      newRefinePityPct: curPity,
    };
  }
  const rule = getRefineTierRule(curLv);
  if (!rule) {
    return {
      executed: false,
      reason: '武器已达锻造上限 8 阶 (+46% 独立)',
      succeeded: false,
      wasPityGuaranteed: false,
      newRefineLevel: curLv,
      newRefinePityPct: curPity,
    };
  }
  if ((profile.materials.powerfulEnergies ?? 0) < rule.energyCost) {
    return {
      executed: false,
      reason: `强烈的气息不足 (需 ${rule.energyCost})`,
      succeeded: false,
      wasPityGuaranteed: false,
      newRefineLevel: curLv,
      newRefinePityPct: curPity,
    };
  }

  profile.materials.powerfulEnergies = (profile.materials.powerfulEnergies ?? 0) - rule.energyCost;
  const wasPityGuaranteed = curPity >= 100;
  const succeeded = wasPityGuaranteed || rng.chance(rule.baseSuccessChance);
  if (succeeded) {
    item.refineLevel = rule.nextLevel;
    item.refinePityPct = 0;
  } else {
    item.refinePityPct = Math.min(100, curPity + rule.pityGainOnFail);
  }
  return {
    executed: true,
    succeeded,
    wasPityGuaranteed,
    newRefineLevel: item.refineLevel ?? curLv,
    newRefinePityPct: item.refinePityPct ?? curPity,
  };
}

export interface JobClassMeta {
  base: string;
  firstAwakening: string;
  secondAwakening: string;
  lineage: 'slayer' | 'fighter' | 'gunner' | 'mage' | 'priest' | 'f_slayer' | 'thief' | 'dark_knight' | 'lancer' | 'knight';
  lineageCn: string;
  armorMastery: ArmorMaterial;
  allowedWeapons: WeaponSubType[];
}

export const JOB_LABELS_CN: Record<PlayableJobId, JobClassMeta> = {
  slayer_novice: { base: '缚刃者 (未转职)', firstAwakening: '缚刃者', secondAwakening: '缚刃者', lineage: 'slayer', lineageCn: '缚刃系', armorMastery: 'light', allowedWeapons: ['short_sword', 'katana', 'bludgeon', 'zanbato'] },
  ...withVoyages<JobClassMeta>({
  weapon_master: { base: '百兵剑士', firstAwakening: '白锋剑客 (一觉)', secondAwakening: '万刃宗师 (二觉)', lineage: 'slayer', lineageCn: '缚刃系', armorMastery: 'light', allowedWeapons: ['lightsabre', 'katana', 'short_sword', 'zanbato', 'bludgeon'] },
  berserker: { base: '赤刃狂徒', firstAwakening: '绯狱战鬼 (一觉)', secondAwakening: '沸血君王 (二觉)', lineage: 'slayer', lineageCn: '缚刃系', armorMastery: 'heavy', allowedWeapons: ['katana', 'zanbato', 'bludgeon', 'short_sword'] },
  asura: { base: '听澜剑士', firstAwakening: '寂潮行者 (一觉)', secondAwakening: '澄海天尊 (二觉)', lineage: 'slayer', lineageCn: '缚刃系', armorMastery: 'plate', allowedWeapons: ['short_sword', 'katana'] },
  soul_bender: { base: '御魂剑士', firstAwakening: '契灵者 (一觉)', secondAwakening: '幽域君主 (二觉)', lineage: 'slayer', lineageCn: '缚刃系', armorMastery: 'cloth', allowedWeapons: ['katana', 'short_sword'] },
  striker: { base: '破阵拳师', firstAwakening: '武魁 (一觉)', secondAwakening: '拳道极意 (二觉)', lineage: 'fighter', lineageCn: '武斗系', armorMastery: 'light', allowedWeapons: ['boxing_glove', 'gauntlet', 'tonfa'] },
  nen_master: { base: '御气师', firstAwakening: '千华掌门 (一觉)', secondAwakening: '灵息真君 (二觉)', lineage: 'fighter', lineageCn: '武斗系', armorMastery: 'cloth', allowedWeapons: ['knuckle', 'tonfa', 'boxing_glove'] },
  brawler: { base: '毒拳客', firstAwakening: '蚀心拳王 (一觉)', secondAwakening: '千毒宗师 (二觉)', lineage: 'fighter', lineageCn: '武斗系', armorMastery: 'heavy', allowedWeapons: ['claw', 'tonfa', 'boxing_glove'] },
  grappler: { base: '摔技家', firstAwakening: '风眼斗士 (一觉)', secondAwakening: '岚旋女皇 (二觉)', lineage: 'fighter', lineageCn: '武斗系', armorMastery: 'light', allowedWeapons: ['gauntlet', 'tonfa', 'boxing_glove'] },
  ranger: { base: '游枪客', firstAwakening: '快枪王 (一觉)', secondAwakening: '逆风双翼 (二觉)', lineage: 'gunner', lineageCn: '铳械系', armorMastery: 'leather', allowedWeapons: ['revolver', 'musket'] },
  launcher: { base: '重炮手', firstAwakening: '攻城炮手 (一觉)', secondAwakening: '雷台司令 (二觉)', lineage: 'gunner', lineageCn: '铳械系', armorMastery: 'heavy', allowedWeapons: ['hand_cannon', 'musket', 'revolver'] },
  mechanic: { base: '机巧师', firstAwakening: '机甲统帅 (一觉)', secondAwakening: '天工领主 (二觉)', lineage: 'gunner', lineageCn: '铳械系', armorMastery: 'cloth', allowedWeapons: ['auto_gun', 'musket', 'revolver'] },
  spitfire: { base: '爆弹手', firstAwakening: '阵线统领 (一觉)', secondAwakening: '全域火控官 (二觉)', lineage: 'gunner', lineageCn: '铳械系', armorMastery: 'leather', allowedWeapons: ['bowgun', 'musket', 'revolver'] },
  elementalist: { base: '四象术师', firstAwakening: '灵潮贤者 (一觉)', secondAwakening: '万象之灵 (二觉)', lineage: 'mage', lineageCn: '奥术系', armorMastery: 'cloth', allowedWeapons: ['staff', 'rod', 'pole'] },
  summoner: { base: '唤灵师', firstAwakening: '月契女王 (一觉)', secondAwakening: '月蚀领主 (二觉)', lineage: 'mage', lineageCn: '奥术系', armorMastery: 'cloth', allowedWeapons: ['rod', 'staff', 'pole'] },
  battle_mage: { base: '纹战师', firstAwakening: '星曜斗将 (一觉)', secondAwakening: '星轴武灵 (二觉)', lineage: 'mage', lineageCn: '奥术系', armorMastery: 'leather', allowedWeapons: ['spear', 'pole', 'staff'] },
  witch: { base: '炉术学者', firstAwakening: '奇术师 (一觉)', secondAwakening: '星炉巧匠 (二觉)', lineage: 'mage', lineageCn: '奥术系', armorMastery: 'leather', allowedWeapons: ['broomstick', 'pole', 'staff'] },
  monk: { base: '圣拳师', firstAwakening: '铁律之手 (一觉)', secondAwakening: '戒堂裁事 (二觉)', lineage: 'priest', lineageCn: '誓约系', armorMastery: 'light', allowedWeapons: ['totem', 'rosary'] },
  crusader: { base: '晨辉骑士', firstAwakening: '曙光宣誓者 (一觉)', secondAwakening: '圣坛先知 (二觉)', lineage: 'priest', lineageCn: '誓约系', armorMastery: 'plate', allowedWeapons: ['cross', 'rosary', 'totem'] },
  exorcist: { base: '符斧师', firstAwakening: '龙印武僧 (一觉)', secondAwakening: '云符真人 (二觉)', lineage: 'priest', lineageCn: '誓约系', armorMastery: 'plate', allowedWeapons: ['battle_axe', 'rosary', 'totem'] },
  avenger: { base: '逐罪者', firstAwakening: '灰翼执刑官 (一觉)', secondAwakening: '长夜不朽者 (二觉)', lineage: 'priest', lineageCn: '誓约系', armorMastery: 'heavy', allowedWeapons: ['scythe', 'rosary', 'totem'] },
  // M5 T1/T2 Expansion Season Classes (8 Flagship Branches)
  sword_master: { base: '织锋剑士', firstAwakening: '刃宗 (一觉)', secondAwakening: '剑术宗正 (二觉)', lineage: 'f_slayer', lineageCn: '灵锋系', armorMastery: 'light', allowedWeapons: ['short_sword', 'katana', 'zanbato', 'bludgeon'] },
  vagabond: { base: '花间剑客', firstAwakening: '飞花游侠 (一觉)', secondAwakening: '华庭剑尊 (二觉)', lineage: 'f_slayer', lineageCn: '灵锋系', armorMastery: 'leather', allowedWeapons: ['lightsabre', 'katana', 'zanbato'] },
  demon_slayer: { base: '链刃使', firstAwakening: '赤蛇剑将 (一觉)', secondAwakening: '断契之主 (二觉)', lineage: 'f_slayer', lineageCn: '灵锋系', armorMastery: 'heavy', allowedWeapons: ['zanbato', 'katana', 'bludgeon'] },
  rogue: { base: '夜刺客', firstAwakening: '弦月刃 (一觉)', secondAwakening: '星轨猎影 (二觉)', lineage: 'thief', lineageCn: '夜行者', armorMastery: 'leather', allowedWeapons: ['dagger', 'twin_blade'] },
  kunoichi: { base: '焰忍', firstAwakening: '绯羽使 (一觉)', secondAwakening: '炽鸦夜主 (二觉)', lineage: 'thief', lineageCn: '夜行者', armorMastery: 'cloth', allowedWeapons: ['chakra_weapon'] },
  dark_knight: { base: '隙时剑客', firstAwakening: '逆时行者 (一觉)', secondAwakening: '断界剑皇 (二觉)', lineage: 'dark_knight', lineageCn: '外传职业', armorMastery: 'light', allowedWeapons: ['lightsabre', 'katana', 'short_sword', 'zanbato', 'bludgeon'] },
  vanguard: { base: '陷阵戟士', firstAwakening: '破军之魂 (一觉)', secondAwakening: '无退战将 (二觉)', lineage: 'lancer', lineageCn: '长兵使', armorMastery: 'heavy', allowedWeapons: ['halberd', 'long_lance'] },
  elven_knight: { base: '森盾骑士', firstAwakening: '繁星护卫 (一觉)', secondAwakening: '森原女王 (二觉)', lineage: 'knight', lineageCn: '守护者', armorMastery: 'plate', allowedWeapons: ['zanbato', 'katana', 'short_sword'] },
  },(base,id)=>{
    const s=voyages[id];
    return {...base,base:s.name,firstAwakening:s.name+'行者',secondAwakening:s.name+'领航人',
      lineageCn:'远航 · '+s.name,allowedWeapons:[s.weapon]};
  }),
};

export function getAwakeningTitleForJob(jobId: PlayableJobId, awakeningTier = 0): string {
  const meta = JOB_LABELS_CN[jobId];
  const key='job/'+jobId+'/';
  const base=displayText(key+'name',meta.base);
  if (awakeningTier >= 3) return '真·'+base;
  if (awakeningTier >= 2) return displayText(key+'awakening2',meta.secondAwakening);
  if (awakeningTier >= 1) return displayText(key+'awakening1',meta.firstAwakening);
  return base;
}

export function canPickStartingJob(p:PlayerCampaignProfile){
  return p.jobId==='slayer_novice' && p.level===1 && p.exp===0 && !p.clearedDungeons.length &&
    !p.worldMilestones.includes('starting_job') && !p.unlockedClasses?.length &&
    !p.activeRun && !p.pendingSettlement && !p.pendingRewards?.length;
}

// A level-one character made before the chooser existed keeps every original item.
export function pickStartingJob(p:PlayerCampaignProfile,job:ClassId,gear:GearTemplate[]){
  if(!canPickStartingJob(p))return false;
  const template=initialWeapon(gear,job);
  if(!template)return false;
  const previous=p.equipped.weapon;
  if(previous?.templateId!==template.id){
    if(previous)p.inventory.push(previous);
    const item=instantiateGear(template,'start_'+p.characterId+'_'+job);
    p.equipped.weapon=item;
    (p.extendedEquipped??={}).weapon=item;
  }
  changeTrainingJob(p,job);
  p.unlockedClasses=[job];
  p.worldMilestones.push('starting_job');
  return true;
}

export function switchActiveLineageClass(
  profile: PlayerCampaignProfile,
  targetClass: ClassId,
  gearPool: GearTemplate[]
): { switched: boolean; equippedStarterName?: string; reused?: boolean; unarmed?: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  linkWornEquipment(profile);
  const alreadyUnlocked = profile.jobId === targetClass || profile.unlockedClasses!.includes(targetClass);
  if(profile.worldMilestones.includes('starting_job') && targetClass!==profile.jobId &&
     (profile.level<18 || !profile.clearedDungeons.includes('gf_shadow_thunderland'))){
    return {switched:false,reason:caption("达到 Lv.18 并通关夜幕雷墟后可切换职业。")};
  }
  if (profile.jobId === 'slayer_novice' && !alreadyUnlocked && !canAdvanceSlayerJob(profile)) {
    return {
      switched: false,
      reason: caption("需达到 Lv.18 并通关【夜幕雷墟】完成首次转职。可到修炼场免费试用所有流派。"),
    };
  }
  const from = profile.jobId;
  const memory = profile.jobWeaponUids ??= {};
  if(from!==targetClass && profile.equipped.weapon)memory[from]=profile.equipped.weapon.uid;
  changeTrainingJob(profile,targetClass);
  if(!profile.unlockedClasses!.includes(targetClass)){
    profile.unlockedClasses!.push(targetClass);
  }
  const allowed = JOB_LABELS_CN[targetClass].allowedWeapons;
  const curWpn = profile.equipped.weapon;
  const usable=(g:OwnedGearInstance)=>g.slot==='weapon' && g.uid!==profile.secondaryWeaponUid &&
    !equipReason(profile,g,'weapon');
  // A return to a job restores the actual instance, even across compatible branches.
  const remembered=from===targetClass?undefined:memory[targetClass];
  let invIdx=remembered?profile.inventory.findIndex(g=>g.uid===remembered && usable(g)):-1;
  if(invIdx<0){
    if(remembered && curWpn?.uid!==remembered)delete memory[targetClass];
    const keep=curWpn && !equipReason(profile,curWpn,'weapon');
    if(keep&&(!remembered||curWpn.uid===remembered))return {switched:true};
    const score=(g:OwnedGearInstance)=>{
      const hit=(45+12*profile.level+Math.max(g.physAtk,g.magAtk))*(1+getReinforceAtkBonusPct(g.reinforceLevel)/100);
      const fixed=(240+28*profile.level+g.indepAtk)*(1+getRefineIndepBonusPct(g.refineLevel)/100);
      return hit+fixed*.32+g.str+g.critPct*4+(g.enchantCardId?25:0);
    };
    for(let i=0;i<profile.inventory.length;i++){
      const g=profile.inventory[i];
      if(usable(g)&&(invIdx<0||score(g)>score(profile.inventory[invIdx])))invIdx=i;
    }
    if(keep&&(invIdx<0||score(curWpn)>=score(profile.inventory[invIdx])))return {switched:true};
  }

  if (invIdx !== -1) {
    const [picked] = profile.inventory.splice(invIdx, 1);
    if (curWpn) profile.inventory.push(curWpn);
    profile.equipped.weapon = picked;
    if (profile.extendedEquipped) profile.extendedEquipped.weapon = picked;
    return { switched: true, equippedStarterName: picked.name, reused: true };
  }
  // The first switch can issue a starter. A subsequent switch must not recreate a
  // weapon already deposited, transferred or dismantled, even when the bag is empty.
  const starter = !alreadyUnlocked && allowed.map(sub => gearPool.find(g =>
    g.slot === 'weapon' && g.dropSource?.kind!=='starter' && g.weaponSubType === sub && g.rarity === 'common' && g.levelReq <= profile.level
  )).find(g => g !== undefined);
  if (curWpn) profile.inventory.push(curWpn);
  const issued = starter ? instantiateGear(starter, `gear_lineage_${targetClass}_${profile.characterId}`) : null;
  profile.equipped.weapon = issued;
  profile.extendedEquipped!.weapon = issued;
  return issued ? { switched:true, equippedStarterName:issued.name } : { switched:true, unarmed:true };
}

/** Classic 5-lineage, 20 T0 jobs with dedicated Lv.35 Albert Steal challenge & cross-branch borrow pool. */
export const CLASSIC_T0_JOBS: readonly ClassId[] = [
  'weapon_master',
  'berserker',
  'asura',
  'soul_bender',
  'striker',
  'nen_master',
  'brawler',
  'grappler',
  'ranger',
  'launcher',
  'mechanic',
  'spitfire',
  'elementalist',
  'summoner',
  'battle_mage',
  'witch',
  'crusader',
  'monk',
  'exorcist',
  'avenger',
] as const;

const CLASSIC_T0_JOB_SET = new Set<string>(CLASSIC_T0_JOBS);

export function isClassicT0Job(jobId: PlayableJobId): jobId is ClassId {
  return CLASSIC_T0_JOB_SET.has(jobId);
}

/** Lv.35 Albert Steal Skill check & unlock (F08: classic 20 T0 jobs MUST pass Albert Challenge first!). */
export function canLearnStealSkill(profile: PlayerCampaignProfile): boolean {
  hydrateProfileDefaults(profile);
  if (profile.stealSkillLearned || profile.jobId === 'slayer_novice' || profile.level < 35) {
    return false;
  }
  if (isClassicT0Job(profile.jobId) && !profile.albertChallengePassed) {
    return false;
  }
  return true;
}

export function learnAlbertStealSkill(profile: PlayerCampaignProfile): boolean {
  if (!canLearnStealSkill(profile)) return false;
  profile.stealSkillLearned = true;
  if (!profile.worldMilestones.includes('albert_steal_learned')) {
    profile.worldMilestones.push('albert_steal_learned');
  }
  return true;
}

/** Lv.50 First Awakening eligibility: Lv.50+, job advanced, + trial proof (Death Tower >=30F or Ancient/Skasa/Kage clear). */
export function canCompleteFirstAwakening(profile: PlayerCampaignProfile): boolean {
  hydrateProfileDefaults(profile);
  if ((profile.awakeningTier ?? 0) >= 1) return false;
  if (profile.jobId === 'slayer_novice' || profile.level < 50) return false;
  const hasTrialProof =
    (profile.towerHighestFloor ?? 0) >= 30 ||
    profile.clearedDungeons.includes('ancient_kings_ruin') ||
    profile.clearedDungeons.includes('ancient_vilmark') ||
    profile.clearedDungeons.includes('snow_skasa_lair') ||
    profile.clearedDungeons.includes('und_shadow_labyrinth');
  return hasTrialProof;
}

export function completeFirstAwakening(profile: PlayerCampaignProfile): boolean {
  if (!canCompleteFirstAwakening(profile)) return false;
  profile.awakeningTier = 1;
  if (!profile.worldMilestones.includes('first_awakening_unlocked')) {
    profile.worldMilestones.push('first_awakening_unlocked');
  }
  return true;
}

/** Resolve the current recommendation at draw time, so worn equipment, newly collected
 * drops, a class switch or a completed recipe cannot leave a stale default active. */
export function resolveHellWishes(p:PlayerCampaignProfile,pool:readonly GearTemplate[]){
  const chosen=p.hellWishlist??[];
  const owned=new Set([...p.inventory,...Object.values(p.extendedEquipped??{}),...Object.values(p.equipped)]
    .flatMap(g=>g?[g.templateId]:[]));
  const allowed=JOB_LABELS_CN[p.jobId].allowedWeapons;
  const fits=(g:GearTemplate)=>fitsJobWeapon(p.jobId,g);
  // The collection also records epics moved to the shared vault. Automatic
  // suggestions seek undiscovered pieces. An explicit wish may be a duplicate.
  const discovered=new Set([...owned,...p.epicEncyclopediaUnlocked??[]]);
  const automatic=p.hellWishMode==='auto'&&!chosen.length;
  // Legacy profiles did not record whether the preselected sword was intentional.
  // Pause just that stale default, keep it visible and allow explicit confirmation.
  const legacy=!p.hellWishMode && chosen.length===1 && chosen[0]==='m2_epic_elenoire_50';
  const paused=legacy&&(discovered.has(chosen[0])||!allowed.includes('short_sword')||p.level>=75);
  if(!automatic)return {active:paused?[]:chosen,paused,automatic,owned};
  const goal=Math.min(85,Math.max(50,p.level+5));
  const options=pool.filter(g=>g.rarity==='epic'&&!g.dropSource&&fits(g)&&!discovered.has(g.id)&&
    (p.epicFragments?.[g.id]??0)<100 && g.levelReq>=goal-12 && g.levelReq<=goal+5);
  function priority(g:GearTemplate){
    const old=p.extendedEquipped?.[gearSlot(g)];
    const need=old?Math.max(0,g.levelReq-old.levelReq):g.levelReq;
    // Stay on a partially funded target while it still fits this level band.
    return Number((p.epicFragments?.[g.id]??0)>0)*250 + (p.epicFragments?.[g.id]??0)*4 +
      need*2-Math.abs(g.levelReq-goal)+Number(g.weaponSubType===allowed[0])*12+
      Number(g.armorMaterial===JOB_LABELS_CN[p.jobId].armorMastery)*5;
  }
  const best=options.reduce<GearTemplate|undefined>((a,g)=>!a||priority(g)>priority(a)?g:a,undefined);
  return {active:best?[best.id]:[],paused:false,automatic,owned};
}

/** Grandis Hell Wishlist (max 5 epics => 2.5x weight & rainbow beam!). */
export function toggleHellWishlistItem(
  profile: PlayerCampaignProfile,
  epicTemplateId: string,
  suggestedId?:string
): { added: boolean; wishlist: string[]; reason?: string } {
  hydrateProfileDefaults(profile);
  const list = profile.hellWishlist!;
  const wasAutomatic=profile.hellWishMode==='auto' && !list.length;
  if(wasAutomatic && suggestedId===epicTemplateId){
    profile.hellWishMode='manual';
    return {added:false,wishlist:[]};
  }
  const idx = list.indexOf(epicTemplateId);
  if (idx !== -1) {
    profile.hellWishMode='manual';
    list.splice(idx, 1);
    return { added: false, wishlist: [...list] };
  }
  if (list.length >= 5) {
    return { added: false, wishlist: [...list], reason: caption("瑟琳心愿单最多锁定 5 件史诗") };
  }
  profile.hellWishMode='manual';
  list.push(epicTemplateId);
  return { added: true, wishlist: [...list] };
}

export type HellTier = 'blue'|'crimson';
export const HELL_RULES = {
  blue:{name:'蓝柱',tickets:10,base:.055,min:5,max:8},
  crimson:{name:'红柱',tickets:18,base:.105,min:10,max:15},
} as const;
export function hellEpicChance(profile: PlayerCampaignProfile, tier: HellTier) {
  const fervor = computeBattleFervorBonusPct(profile.vitality, profile.maxVitality);
  return Math.min(0.25, HELL_RULES[tier].base * (1 + fervor / 100));
}
export function hellRange(tier:HellTier,difficulty:DungeonDifficulty) {
  const {min,max}=HELL_RULES[tier], multiplier=DIFFICULTY_PARAMS[difficulty].lootMult;
  return [Math.round(min*multiplier),Math.round(max*multiplier)] as const;
}

export interface HellDropResult {
  droppedEpic: OwnedGearInstance | null;
  wishlistHit: boolean;
  fragmentsGained: Record<string, number>;
  totalFragments: number;
}

/**
 * Deterministic Very-Hard Hell Party Loot Roll (FINAL-DESIGN.md §4.5 & Gate 7):
 * - Base 10.5% Epic rate scaled by Battle Fervor (up to +35% relative => ~14.2%)
 * - Wishlist items enjoy exact 2.5x selection weight + Rainbow Beam flag
 * - Guaranteed 10..15 Epic Fragments per run (50% directed toward wishlist for transparent pity!)
 */
export function rollVeryHardHellDrop(
  profile: PlayerCampaignProfile,
  catalog: GearTemplate[],
  rng: SeededPRNG,
  runTag: string,
  rules: WeaponRules = CURRENT_WEAPON_RULES,
  tier: HellTier = 'crimson',
  difficulty: DungeonDifficulty = 'normal',
): HellDropResult {
  hydrateProfileDefaults(profile);
  const current=catalogForRules(catalog,rules);
  const epicPool = rules < 10 ? current : current.filter((item) => !item.dropSource);
  const fragmentPool = rules < 10 ? current : current.filter((item) => canReceiveHellFragments(item, profile.epicFragments?.[item.id] ?? 0));
  const endgame=rules>=22 && profile.level>=85;
  const wishlist = new Set(rules>=31?resolveHellWishes(profile,current).active:profile.hellWishlist??[]);
  const chosenTier = rules>=15 ? tier : 'crimson';
  const epicChance = hellEpicChance(profile, chosenTier);

  let droppedEpic: OwnedGearInstance | null = null;
  let wishlistHit = false;

  const weightsFor=(pool:GearTemplate[],wishes?:ReadonlySet<string>)=>{
    const level=Math.max(50,profile.level);
    if(rules>=32)return abyssWeights(pool,level,JOB_LABELS_CN[profile.jobId].allowedWeapons,wishes);
    if(rules>=30)return slotWeights(pool,level,wishes,rules>=31?JOB_LABELS_CN[profile.jobId].allowedWeapons:undefined);
    if(endgame)return endgameWeights(pool,wishes);
    return pool.map(item=>wishes?.has(item.id)?2.5:1);
  };

  if (epicPool.length > 0 && rng.chance(epicChance)) {
    const chosen = pickWeighted(epicPool,weightsFor(epicPool,wishlist),rng);
    droppedEpic = instantiateGear(chosen, `hell_epic_${runTag}_${chosen.id}`);
    wishlistHit = wishlist.has(chosen.id);
  }

  const level=HELL_RULES[chosenTier];
  const multiplier=rules>=15 ? DIFFICULTY_PARAMS[difficulty].lootMult : 1;
  const budget = fragmentPool.length ? Math.round(rng.nextInt(level.min,level.max)*multiplier) : 0;
  let totalFragments = 0;
  const fragmentsGained: Record<string, number> = {};
  const randomWeights=rules>=30||endgame?weightsFor(fragmentPool):[];
  // Only legacy exclusive stacks can leave the candidate pool during a roll.
  // Keep the old order and RNG usage, but don't rescan every epic for each fragment.
  const hasExclusive=rules>=10 && fragmentPool.some(item=>item.dropSource);
  const wished=wishlist.size?fragmentPool.filter(item=>wishlist.has(item.id)):[];
  for (let i = 0; i < budget; i++) {
    const available = !hasExclusive ? fragmentPool : fragmentPool.filter((item) => !item.dropSource ||
      (profile.epicFragments?.[item.id] ?? 0) + (fragmentsGained[item.id] ?? 0) < 100);
    if (!available.length) break;
    const wishCandidates = wished.filter((e) => (!hasExclusive || !e.dropSource || available.includes(e)) && (rules<31 || profile.hellWishMode!=='auto' ||
      (droppedEpic?.templateId!==e.id && (profile.epicFragments?.[e.id]??0)+(fragmentsGained[e.id]??0)<100)));
    let target: GearTemplate;
    if (wishCandidates.length > 0 && i < Math.ceil(budget * 0.5)) {
      target = wishCandidates[i % wishCandidates.length];
    } else {
      target = rules>=30||endgame ? pickWeighted(available,available.length===fragmentPool.length?randomWeights:weightsFor(available),rng)
        : available[rng.nextInt(0, available.length - 1)];
    }
    fragmentsGained[target.id] = (fragmentsGained[target.id] ?? 0) + 1;
    totalFragments++;
  }

  return {
    droppedEpic,
    wishlistHit,
    fragmentsGained,
    totalFragments,
  };
}

export function exchangeSetPiece(p:PlayerCampaignProfile,item:GearTemplate) {
  const reason=setExchangeReason(p,item);
  if(reason)return {success:false,reason};
  const gear=instantiateGear(item,'epic_set_'+crypto.randomUUID());
  p.materials.uniqueSouls-=SET_EXCHANGE.souls;
  p.materials.gold-=SET_EXCHANGE.gold;
  p.inventory.push(gear);
  const unlocked=p.epicEncyclopediaUnlocked??=[];
  if(!unlocked.includes(item.id))unlocked.push(item.id);
  return {success:true,item:gear};
}

/** Craft any Epic directly from the Encyclopedia once >= 100 fragments are collected! */
export function craftEpicFromFragments(
  profile: PlayerCampaignProfile,
  template: GearTemplate,
  goldCost:number = EPIC_FRAGMENT_CRAFT.gold
): { success: boolean; reason?: string; item?: OwnedGearInstance } {
  hydrateProfileDefaults(profile);
  if (template.rarity !== 'epic') {
    return { success: false, reason: '仅史诗装备支持图鉴 100 碎片点亮合成' };
  }
  const frags = profile.epicFragments![template.id] ?? 0;
  if (frags < EPIC_FRAGMENT_CRAFT.fragments) {
    return { success: false, reason: `史诗碎片不足 (${frags}/100)` };
  }
  if (profile.materials.gold < goldCost) {
    return { success: false, reason: `合成金币不足 (需 ${goldCost})` };
  }
  profile.epicFragments![template.id] = frags - EPIC_FRAGMENT_CRAFT.fragments;
  profile.materials.gold -= goldCost;
  const crafted = instantiateGear(template, `epic_craft_${template.id}_${Date.now()}`);
  profile.inventory.push(crafted);
  if (!profile.epicEncyclopediaUnlocked!.includes(template.id)) {
    profile.epicEncyclopediaUnlocked!.push(template.id);
  }
  return { success: true, item: crafted };
}

/** Deterministic Ancient Legendary Crafting Shop (王的遗迹/机械牛/悲鸣洞穴材料保底兑换). */
export function craftAncientGear(
  profile: PlayerCampaignProfile,
  recipe: AncientCraftRecipe,
  gearPool: GearTemplate[]
): { success: boolean; reason?: string; item?: OwnedGearInstance } {
  hydrateProfileDefaults(profile);
  const template = gearPool.find((g) => g.id === recipe.targetGearId);
  if (!template) {
    return { success: false, reason: '未找到目标远古传说配方装备' };
  }
  const ownedMat = profile.materials[recipe.materialType] ?? 0;
  if (ownedMat < recipe.materialCost) {
    return {
      success: false,
      reason: `${caption(recipe.materialLabel)}不足 (${ownedMat}/${recipe.materialCost})`,
    };
  }
  if (profile.materials.gold < recipe.goldCost) {
    return { success: false, reason: `金币不足 (需 ${recipe.goldCost})` };
  }
  profile.materials[recipe.materialType] = ownedMat - recipe.materialCost;
  profile.materials.gold -= recipe.goldCost;
  const item = instantiateGear(template, `ancient_craft_${template.id}_${Date.now()}`);
  profile.inventory.push(item);
  return { success: true, item };
}

// --- M3: Lv.75 2nd Awakening, Armor Retexture, Buff Swap, CP Talismans, Chronicle 9-Sets & Workshops ---

/** Lv.75 Second Awakening eligibility: Lv.75+, 1st Awakening completed, + Kartel HQ / Suju Tournament proof. */
export function canCompleteSecondAwakening(profile: PlayerCampaignProfile): boolean {
  hydrateProfileDefaults(profile);
  if ((profile.awakeningTier ?? 0) >= 2) return false;
  if ((profile.awakeningTier ?? 0) < 1 || profile.jobId === 'slayer_novice' || profile.level < 75) {
    return false;
  }
  return (
    profile.clearedDungeons.includes('oc_kartel_hq') ||
    profile.clearedDungeons.includes('tg_awakening_mystery') ||
    profile.worldMilestones.includes('suju_tournament_cleared')
  );
}

export function completeSecondAwakening(profile: PlayerCampaignProfile): boolean {
  if (!canCompleteSecondAwakening(profile)) return false;
  profile.awakeningTier = 2;
  if (!profile.worldMilestones.includes('second_awakening_unlocked')) {
    profile.worldMilestones.push('second_awakening_unlocked');
  }
  return true;
}

/** Armor Material Retexturing (罗杰/梅尔文护甲材质转换 — FINAL-DESIGN.md §4.3). */
export function convertArmorMaterial(
  profile: PlayerCampaignProfile,
  armor: OwnedGearInstance,
  targetMaterial: ArmorMaterial,
  goldCost = 5000,
  coloredCubeCost = 20
): { success: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  if (armor.slot !== 'armor') return { success: false, reason: '仅防具支持材质转换' };
  if (armor.levelReq < 70 || (armor.rarity !== 'legendary' && armor.rarity !== 'epic')) {
    return { success: false, reason: '仅 Lv.70 以上传说/史诗防具支持护甲材质转换' };
  }
  if (armor.armorMaterial === targetMaterial) {
    return { success: false, reason: '该防具已是目标护甲材质' };
  }
  if (profile.materials.gold < goldCost || profile.materials.coloredCubes < coloredCubeCost) {
    return { success: false, reason: `需 ${goldCost} 金币与 ${coloredCubeCost} 有色小晶块` };
  }
  profile.materials.gold -= goldCost;
  profile.materials.coloredCubes -= coloredCubeCost;
  armor.armorMaterial = targetMaterial;
  return { success: true };
}

/**
 * Atomic clone-commit 5-slot Armor Material Conversion by exact UID (B2-13).
 * Supports all 5 worn formal armor slots (top/bottom/shoulder/belt/shoes) AND bag armor instances,
 * rejects stale/vault/duplicate/wrong-slot/same-material/insufficient/write-failure with zero mutation.
 */
export function convertArmorMaterialByUid(
  profile: PlayerCampaignProfile,
  targetUid: string,
  targetMaterial: ArmorMaterial,
  commit?: (candidate: PlayerCampaignProfile) => { ok: boolean; error?: string },
  goldCost = 5000,
  coloredCubeCost = 20
): { success: boolean; reason?: string; converted?: OwnedGearInstance } {
  if (!targetUid) return { success: false, reason: '请选择要转换材质的防具原件' };
  const armorSlots: readonly ExtendedGearSlot[] = ['top', 'bottom', 'shoulder', 'belt', 'shoes'];

  // Locate exact UID across current character's 5 worn formal armor slots + bag (never vault!)
  let wornSlot: ExtendedGearSlot | null = null;
  let wornItem: OwnedGearInstance | null = null;
  let wornMatches = 0;
  for (const s of armorSlots) {
    const piece = profile.extendedEquipped?.[s] ?? (s === 'top' ? profile.equipped.armor : null);
    if (piece?.uid === targetUid) {
      wornMatches += 1;
      wornSlot = s;
      wornItem = piece;
    }
  }
  const bagMatches = profile.inventory.filter((g) => g.uid === targetUid);
  if (wornMatches + bagMatches.length === 0) {
    return { success: false, reason: '原件不在当前角色防具部位或行囊中（金库装备需先取回）' };
  }
  if (wornMatches > 1 || bagMatches.length > 1 || (wornMatches > 0 && bagMatches.length > 0)) {
    return { success: false, reason: '多处登记了同一件防具，无法转换材质' };
  }
  const sourceItem = wornItem ?? bagMatches[0]!;
  const formalSlot = gearSlot(sourceItem);
  if (sourceItem.slot !== 'armor' || !armorSlots.includes(formalSlot)) {
    return { success: false, reason: '仅五部位防具支持材质转换' };
  }
  if (wornSlot && formalSlot !== wornSlot) {
    return { success: false, reason: '防具处于错误部位，已拒绝材质转换' };
  }
  if (sourceItem.levelReq < 70 || (sourceItem.rarity !== 'legendary' && sourceItem.rarity !== 'epic')) {
    return { success: false, reason: '仅 Lv.70 以上传说/史诗防具支持护甲材质转换' };
  }
  if (sourceItem.armorMaterial === targetMaterial) {
    return { success: false, reason: '该防具已是目标护甲材质' };
  }
  if (profile.materials.gold < goldCost || profile.materials.coloredCubes < coloredCubeCost) {
    return { success: false, reason: `需 ${goldCost.toLocaleString('zh-CN')} 金币与 ${coloredCubeCost} 有色小晶块` };
  }

  const candidate = structuredClone(profile);
  hydrateProfileDefaults(candidate);
  const candItem = wornSlot
    ? (candidate.extendedEquipped?.[wornSlot]?.uid === targetUid
        ? candidate.extendedEquipped[wornSlot]!
        : candidate.equipped.armor!)
    : candidate.inventory.find((g) => g.uid === targetUid)!;

  candItem.armorMaterial = targetMaterial;
  if (wornSlot === 'top') {
    if (candidate.equipped.armor?.uid === targetUid) candidate.equipped.armor.armorMaterial = targetMaterial;
    if (candidate.extendedEquipped?.top?.uid === targetUid) candidate.extendedEquipped.top.armorMaterial = targetMaterial;
  }
  candidate.materials.gold -= goldCost;
  candidate.materials.coloredCubes -= coloredCubeCost;

  if (commit) {
    const res = commit(candidate);
    if (!res.ok) {
      return { success: false, reason: res.error ?? '存档写入失败，材质转换已回滚' };
    }
  }

  profile.materials.gold = candidate.materials.gold;
  profile.materials.coloredCubes = candidate.materials.coloredCubes;
  profile.inventory = candidate.inventory;
  profile.equipped = candidate.equipped;
  profile.extendedEquipped = candidate.extendedEquipped;

  const finalItem = wornSlot
    ? (profile.extendedEquipped?.[wornSlot] ?? profile.equipped.armor)!
    : profile.inventory.find((g) => g.uid === targetUid)!;
  return { success: true, converted: finalItem };
}

export interface BuffSwapSummary {
  purchasedLevel: number;
  registeredCount: number;
  effectiveLevel: number;
  maxLevel: number;
  canPurchase: boolean;
  fragCost: number;
  goldCost: number;
  skillAttackBonusPct: number;
}

const BUFF_SWAP_MAX_LEVEL = 10;

function clampSwapLevel(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(BUFF_SWAP_MAX_LEVEL, Math.floor(value)));
}

/**
 * Pure read-only summary shared by swapPrice, upgradeBuffSwapLevel,
 * registration mutations, and UI panels.
 * Legacy saves missing `purchasedSwapLevel` fall back to `buffSwapBonusLevel`
 * as their permanent floor; explicit `0` is preserved as valid data.
 */
export function getBuffSwapSummary(p: PlayerCampaignProfile): BuffSwapSummary {
  const purchasedLevel = clampSwapLevel(
    p.purchasedSwapLevel !== undefined ? p.purchasedSwapLevel : (p.buffSwapBonusLevel ?? 0)
  );
  const registeredCount = Array.isArray(p.buffSwapRegisteredUids)
    ? p.buffSwapRegisteredUids.length
    : 0;
  const effectiveLevel = Math.min(
    BUFF_SWAP_MAX_LEVEL,
    Math.max(purchasedLevel, Math.min(BUFF_SWAP_MAX_LEVEL, registeredCount))
  );
  const canPurchase = purchasedLevel < BUFF_SWAP_MAX_LEVEL;
  const fragCost = 15 + purchasedLevel * 5;
  const goldCost = 8000 + purchasedLevel * 4000;
  return {
    purchasedLevel,
    registeredCount,
    effectiveLevel,
    maxLevel: BUFF_SWAP_MAX_LEVEL,
    canPurchase,
    fragCost,
    goldCost,
    skillAttackBonusPct: effectiveLevel * 2.5,
  };
}

export function swapPrice(p: PlayerCampaignProfile) {
  const { fragCost, goldCost } = getBuffSwapSummary(p);
  return { fragCost, goldCost };
}

/** Buff Swap Registration Upgrade (+0 .. +10 permanent levels; effective = min(10, max(P, R))). */
export function upgradeBuffSwapLevel(
  profile: PlayerCampaignProfile
): {
  success: boolean;
  newLevel: number;
  purchasedLevel: number;
  effectiveLevel: number;
  reason?: string;
} {
  hydrateProfileDefaults(profile);
  const summary = getBuffSwapSummary(profile);
  if (!summary.canPurchase) {
    return {
      success: false,
      newLevel: summary.effectiveLevel,
      purchasedLevel: summary.purchasedLevel,
      effectiveLevel: summary.effectiveLevel,
      reason: 'Buff 换装永久登记已满级 (永久 Lv.+10 · +25%技攻)',
    };
  }
  const { fragCost, goldCost } = summary;
  if ((profile.materials.interdimensionalFragments ?? 0) < fragCost) {
    return {
      success: false,
      newLevel: summary.effectiveLevel,
      purchasedLevel: summary.purchasedLevel,
      effectiveLevel: summary.effectiveLevel,
      reason: `${caption("裂隙碎片不足 (需 ")}${fragCost})`,
    };
  }
  if (profile.materials.gold < goldCost) {
    return {
      success: false,
      newLevel: summary.effectiveLevel,
      purchasedLevel: summary.purchasedLevel,
      effectiveLevel: summary.effectiveLevel,
      reason: `金币不足 (需 ${goldCost})`,
    };
  }
  profile.materials.interdimensionalFragments =
    (profile.materials.interdimensionalFragments ?? 0) - fragCost;
  profile.materials.gold -= goldCost;
  profile.purchasedSwapLevel = summary.purchasedLevel + 1;
  const next = getBuffSwapSummary(profile);
  profile.buffSwapBonusLevel = next.effectiveLevel;
  return {
    success: true,
    newLevel: next.effectiveLevel,
    purchasedLevel: next.purchasedLevel,
    effectiveLevel: next.effectiveLevel,
  };
}

/** CP Talisman & Rune Slot Toggle (max 3 active slots!). */
export function toggleCpTalisman(
  profile: PlayerCampaignProfile,
  talismanId: string
): { equipped: boolean; activeList: string[]; reason?: string } {
  hydrateProfileDefaults(profile);
  const list = profile.equippedTalismans!;
  const idx = list.indexOf(talismanId);
  if (idx !== -1) {
    list.splice(idx, 1);
    return { equipped: false, activeList: [...list] };
  }
  if (list.length >= 3) {
    return { equipped: false, activeList: [...list], reason: 'CP 护石栏最多同时镶嵌 3 枚护石' };
  }
  list.push(talismanId);
  return { equipped: true, activeList: [...list] };
}

export function fitsChronicle(job:PlayableJobId,set:ChronicleSetDef){
  return set.lineage===JOB_LABELS_CN[job].lineage && (!set.classId||set.classId===job);
}

/** Otherverse Chronicle 9-Piece Set Crafting & Equipping (100% deterministic via Interdimensional Fragments!). */
export function craftChronicleSet(
  profile: PlayerCampaignProfile,
  setDef: ChronicleSetDef
): { success: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  if(!fitsChronicle(profile.jobId,setDef))return {success:false,reason:'当前职业无法使用这套勇者装备'};
  if (profile.ownedChronicleSets!.includes(setDef.id)) {
    return { success: false, reason: `${caption("已拥有裂隙勇者套【")}${setDef.name}】` };
  }
  if ((profile.materials.interdimensionalFragments ?? 0) < setDef.fragmentCost) {
    return { success: false, reason: `${caption("裂隙碎片不足 (需 ")}${setDef.fragmentCost})` };
  }
  if (profile.materials.gold < setDef.goldCost) {
    return { success: false, reason: `金币不足 (需 ${setDef.goldCost})` };
  }
  profile.materials.interdimensionalFragments =
    (profile.materials.interdimensionalFragments ?? 0) - setDef.fragmentCost;
  profile.materials.gold -= setDef.goldCost;
  profile.ownedChronicleSets!.push(setDef.id);
  profile.activeChronicleSetId = setDef.id;
  return { success: true };
}

export function equipChronicleSet(profile: PlayerCampaignProfile, setId: string | null): boolean {
  hydrateProfileDefaults(profile);
  if (setId === null) {
    profile.activeChronicleSetId = null;
    return true;
  }
  if (!profile.ownedChronicleSets!.includes(setId)) return false;
  profile.activeChronicleSetId = setId;
  return true;
}

/** Account-Shared Alchemy Workshop (炼金术台量产经典秘药). */
export type AlchemyPotionKind =
  | 'remiKiss'
  | 'warlordPotion'
  | 'mindStimulant'
  | 'superArmorPotion'
  | 'sacredBlessing'
  | 'worldToy';

export const ALCHEMY_RECIPES: Record<
  AlchemyPotionKind,
  { name: string; batch: number; goldCost: number; cubeCost: number; desc: string }
> = {
  remiKiss: { name: '旅者的甘露 ×5', batch: 5, goldCost: 1500, cubeCost: 6, desc: '[1] 恢复35%血蓝并解除异常' },
  warlordPotion: { name: '斗神之吼秘药 ×3', batch: 3, goldCost: 3000, cubeCost: 10, desc: '[2] +12% 技能攻击力 60s' },
  mindStimulant: { name: '精神刺激灵药 ×2', batch: 2, goldCost: 4500, cubeCost: 12, desc: '[4] 冷却缩减 -20% 持续 10 分钟' },
  superArmorPotion: { name: '霸体护甲药水 ×2', batch: 2, goldCost: 4500, cubeCost: 12, desc: '[5] 获得 30s 全程金身霸体' },
  sacredBlessing: { name: '神圣祝福药水 ×1', batch: 1, goldCost: 8000, cubeCost: 20, desc: '被动生效：阵亡瞬间原地自动满血复活 1 次' },
  worldToy: { name: '净化铃 ×3', batch: 3, goldCost: 2400, cubeCost: 8, desc: '[6] 立即解除全部异常并免疫 10s (15s CD)' },
};

export function alchemyRecipe(kind: AlchemyPotionKind, levels?: AccountWorkshopLevels) {
  const base = ALCHEMY_RECIPES[kind];
  const discount = workshopBonus('alchemist', workshopLevel(levels, 'alchemist'));
  return { ...base, goldCost: Math.round(base.goldCost * (100 - discount) / 100) };
}

export function craftAlchemyPotion(
  profile: PlayerCampaignProfile,
  kind: AlchemyPotionKind
): { success: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  const rec = alchemyRecipe(kind, profile.workshopLevels);
  if (profile.materials.gold < rec.goldCost) return { success: false, reason: `金币不足 (需 ${rec.goldCost})` };
  if (profile.materials.colorlessCubes < rec.cubeCost) {
    return { success: false, reason: `${caption("无色晶屑不足 (需 ")}${rec.cubeCost})` };
  }
  profile.materials.gold -= rec.goldCost;
  profile.materials.colorlessCubes -= rec.cubeCost;
  profile.consumables[kind] = (profile.consumables[kind] ?? 0) + rec.batch;
  return { success: true };
}

/** Account-Shared Animator Workshop (控偶契约堂制作传奇人偶: 28号/戴恩/赤砾). */
export function craftSupportDoll(
  profile: PlayerCampaignProfile,
  doll: SupportDollDef
): { success: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  if (profile.materials.gold < doll.craftGold) {
    return { success: false, reason: `金币不足 (需 ${doll.craftGold})` };
  }
  if (profile.materials.colorlessCubes < doll.craftCubes) {
    return { success: false, reason: `${caption("无色晶屑不足 (需 ")}${doll.craftCubes})` };
  }
  profile.materials.gold -= doll.craftGold;
  profile.materials.colorlessCubes -= doll.craftCubes;
  profile.ownedDolls![doll.id] = (profile.ownedDolls![doll.id] ?? 0) + 2;
  if (!profile.activeSupportDollId) profile.activeSupportDollId = doll.id;
  return { success: true };
}

// --- M4: Lv.85 True Awakening (3A), Explorer Club Assists, Anton Savior/Shengyao Crafting & Despair Box ---

export const EXPLORER_ASSIST_CATALOG = withVoyages<ExplorerAssistDef>({
  weapon_master: { classId: 'weapon_master', name: '万刃宗师·极缚刃援护', skillName: caption("万刃回环·吊机强控"), cooldownSec: 28, effectType: 'hold_burst', damageMult: 2.2, poise: 55, summary: '强控全房并削减 55 点首领韧性' },
  berserker: { classId: 'berserker', name: '沸血君王·血爆援护', skillName: displayText('caption/progression/36a657cb564f','震地崩裂'), cooldownSec: 26, effectType: 'hold_burst', damageMult: 2.5, summary: '大范围高伤固伤爆发并附带出血' },
  asura: { classId: 'asura', name: '澄海天尊·扎热控场援护', skillName: caption("幽潮阵 (扎热)"), cooldownSec: 22, effectType: 'hold_burst', damageMult: 1.9, holdSeconds: 4, poise: 65, summary: '4s 硬控钉桩 + 削减 65 点韧性' },
  soul_bender: { classId: 'soul_bender', name: '幽域君主·紫绿阵援护', skillName: caption("冥甲降临·四阵削防"), cooldownSec: 24, effectType: 'def_shred', damageMult: 1.8, summary: '15s 全队技攻 +18% & 削韧' },
  striker: { classId: 'striker', name: '拳道极意·闪电聚怪援护', skillName: caption("电光步"), cooldownSec: 25, effectType: 'hold_burst', damageMult: 2.4, summary: '瞬移弹射清场并聚拢怪物' },
  nen_master: { classId: 'nen_master', name: '灵息真君·极意气罩援护', skillName: caption("极意气罩 + 光兵"), cooldownSec: 30, effectType: 'invuln_shield', damageMult: 1.4, summary: '5s 无敌护盾 + 回复 35% 血蓝' },
  brawler: { classId: 'brawler', name: '千毒宗师·巷战风暴援护', skillName: caption("巷战风暴 (垃圾风暴)"), cooldownSec: 24, effectType: 'hold_burst', damageMult: 2.0, summary: '超长眩晕强控 + '+labels['skill/brawler_f/name']+'易伤' },
  grappler: { classId: 'grappler', name: '岚旋女皇·风眼大摔援护', skillName: caption("风眼大摔"), cooldownSec: 25, effectType: 'hold_burst', damageMult: 2.1, poise: 75, summary: '真空卷聚全房 + 抓轰炮 75 削韧' },
  ranger: { classId: 'ranger', name: '逆风双翼·双鹰压制援护', skillName: caption("回旋双隼"), cooldownSec: 24, effectType: 'hold_burst', damageMult: 2.3, summary: '高频连续切割连击压制' },
  launcher: { classId: 'launcher', name: '雷台司令·卫星定位援护', skillName: caption("天轨光柱"), cooldownSec: 28, effectType: 'def_shred', damageMult: 2.35, summary: '持续激光覆盖并触发 15% 增伤' },
  mechanic: { classId: 'mechanic', name: '天工领主·苍穹机神援护', skillName: caption("巨机重拳"), cooldownSec: 26, effectType: 'hold_burst', damageMult: 2.6, summary: '全屏次元巨拳核爆清场' },
  spitfire: { classId: 'spitfire', name: '全域火控官·黑棘援护', skillName: '远程狙击齐射', cooldownSec: 25, effectType: 'hold_burst', damageMult: 2.25, summary: '7发眩晕穿甲弹强力破韧' },
  elementalist: { classId: 'elementalist', name: '万象之灵·黑洞聚怪援护', skillName: caption("暗涡坍缩"), cooldownSec: 24, effectType: 'hold_burst', damageMult: 2.2, summary: '全房重力吸附 + 全属抗削弱' },
  summoner: { classId: 'summoner', name: '月蚀·使徒埃沙援护', skillName: '必杀剑·千鬼杀', cooldownSec: 28, effectType: 'hold_burst', damageMult: 2.5, summary: '第四使徒横扫全屏斩击' },
  battle_mage: { classId: 'battle_mage', name: '星轴武灵·星纹风暴援护', skillName: caption("使者枪舞"), cooldownSec: 25, effectType: 'hold_burst', damageMult: 2.3, summary: '大范围聚怪强控并叠满三速' },
  witch: { classId: 'witch', name: '星炉巧匠·电塔控场援护', skillName: caption("电光兔 (超级电塔)"), cooldownSec: 22, effectType: 'hold_burst', damageMult: 1.85, holdSeconds: 5, poise: 70, summary: '5s 持续僵直电塔强控 + 70 削韧' },
  monk: { classId: 'monk', name: '戒堂裁事·洗衣机援护', skillName: displayText('caption/progression/794c903bb931','飓风拳'), cooldownSec: 24, effectType: 'hold_burst', damageMult: 2.35, summary: '真空旋风卷聚 40 连击' },
  crusader: { classId: 'crusader', name: '圣坛先知·荣誉天启援护', skillName: '荣誉祝福 + 天启之珠', cooldownSec: 32, effectType: 'party_buff', damageMult: 1.5, summary: '20s +22% 技攻 + 满额回复 40% HP/MP' },
  exorcist: { classId: 'exorcist', name: '烛龙星君·玄武压制援护', skillName: '式神·玄武扑咬', cooldownSec: 22, effectType: 'def_shred', damageMult: 1.9, summary: '玄武强控 + 20% 减防易伤' },
  avenger: { classId: 'avenger', name: '长夜不朽者·魔化厄运援护', skillName: caption("幽暗权柄"), cooldownSec: 24, effectType: 'hold_burst', damageMult: 2.4, summary: '暗影锁喉抽魂强控 + 巨额爆发' },
  sword_master: { classId: 'sword_master', name: '刃宗·魔剑裁恶斩援护', skillName: caption("裁恶斩"), cooldownSec: 24, effectType: 'hold_burst', damageMult: 2.5, summary: '冰火魔剑瞬间斩破全房并巨额削韧' },
  vagabond: { classId: 'vagabond', name: '华庭剑主·落樱劫援护', skillName: caption("千瓣剑舞"), cooldownSec: 24, effectType: 'hold_burst', damageMult: 2.55, summary: '双剑樱瓣瞬杀收割全屏敌群' },
  demon_slayer: { classId: 'demon_slayer', name: '赤蛇剑将·百影群舞援护', skillName: caption("百影群舞"), cooldownSec: 25, effectType: 'hold_burst', damageMult: 2.6, summary: caption("链刃五重分身狂轰压制") },
  rogue: { classId: 'rogue', name: '弦月刃·闪切援护', skillName: caption("闪切"), cooldownSec: 22, effectType: 'hold_burst', damageMult: 2.45, summary: '超高连击瞬狱抓取强控破韧' },
  kunoichi: { classId: 'kunoichi', name: '炽鸦夜主·六道焰术援护', skillName: caption("日环 · 六印轮转"), cooldownSec: 26, effectType: 'hold_burst', damageMult: 2.65, summary: caption("残影复刻漫天焰术焚烧全屏") },
  dark_knight: { classId: 'dark_knight', name: '隙时剑客·暮影剑舞援护', skillName: caption("裂时一击"), cooldownSec: 25, effectType: 'hold_burst', damageMult: 2.6, summary: '满阶段连招爆发收割' },
  vanguard: { classId: 'vanguard', name: '破军之魂·扫八方援护', skillName: caption("扫八方"), cooldownSec: 24, effectType: 'hold_burst', damageMult: 2.55, poise: 75, summary: caption("镇关战戟横扫 75 削韧重击") },
  elven_knight: { classId: 'elven_knight', name: '森原女王·天马流星援护', skillName: caption("藤木缠缚 + 盾剑突袭"), cooldownSec: 26, effectType: 'party_buff', damageMult: 2.1, summary: '藤蔓强控 + 全队战吼增伤回血' },
},(base,id)=>({...base,classId:id,name:voyages[id].name+'援护',skillName:voyages[id].power,summary:'以本流派的远航技提供支援'}));

export function isSaviorWeapon(gear: OwnedGearInstance | null | undefined): boolean {
  if (!gear) return false;
  return gear.templateId.startsWith('m4_savior_') || gear.templateId.startsWith('m4_shengyao_');
}

export function isShengyaoWeapon(gear: OwnedGearInstance | null | undefined): boolean {
  if (!gear) return false;
  return gear.templateId.startsWith('m4_shengyao_');
}

/** Lv.85 True Awakening (3A) eligibility per §3.2: Lv.85 + 2nd Awakening + Despair F100 cleared OR Personal Inner-Demon Trial cleared! */
export function canCompleteTrueAwakening(profile: PlayerCampaignProfile): boolean {
  hydrateProfileDefaults(profile);
  if ((profile.awakeningTier ?? 0) >= 3) return false;
  if ((profile.awakeningTier ?? 0) < 2 || profile.jobId === 'slayer_novice' || profile.level < 85) {
    return false;
  }
  return (
    (profile.despairTowerHighestFloor ?? 0) >= 100 ||
    Boolean(profile.trueAwakeningTrialCleared) ||
    profile.worldMilestones.includes('despair_f100_cleared')
  );
}

export function completeTrueAwakening(profile: PlayerCampaignProfile): boolean {
  if (!canCompleteTrueAwakening(profile)) return false;
  profile.awakeningTier = 3;
  if (!profile.worldMilestones.includes('true_awakening_unlocked')) {
    profile.worldMilestones.push('true_awakening_unlocked');
  }
  return true;
}

/** Configure True Awakening cooldown link (must be set before entering combat — Gate 5). */
export function setTrueAwakeningLink(
  profile: PlayerCampaignProfile,
  link: 'first' | 'second'
): void {
  hydrateProfileDefaults(profile);
  profile.trueAwakeningLink = link;
}

/** Register up to 3 Explorer Club Assist characters for Tab/Assist summon. */
export function toggleExplorerAssist(
  profile: PlayerCampaignProfile,
  classId: ClassId
): { registered: boolean; list: ClassId[]; reason?: string } {
  hydrateProfileDefaults(profile);
  const list = profile.explorerAssists!;
  const idx = list.indexOf(classId);
  if (idx !== -1) {
    list.splice(idx, 1);
    if (profile.activeExplorerAssist === classId) {
      profile.activeExplorerAssist = list[0] ?? null;
    }
    return { registered: false, list: [...list] };
  }
  if (list.length >= 3) {
    return { registered: false, list: [...list], reason: '冒险团支援兵最多登记 3 名角色' };
  }
  list.push(classId);
  if (!profile.activeExplorerAssist) profile.activeExplorerAssist = classId;
  return { registered: true, list: [...list] };
}

export function setActiveExplorerAssist(
  profile: PlayerCampaignProfile,
  classId: ClassId | null
): boolean {
  hydrateProfileDefaults(profile);
  if (classId === null) {
    profile.activeExplorerAssist = null;
    return true;
  }
  if (!profile.explorerAssists!.includes(classId)) return false;
  profile.activeExplorerAssist = classId;
  return true;
}

/** Assign up to 2 Explorer Club Garrison Squad members for Anton Dual-Squad Raid defense. */
export function toggleExplorerGarrison(
  profile: PlayerCampaignProfile,
  classId: ClassId
): { assigned: boolean; list: ClassId[]; reason?: string } {
  hydrateProfileDefaults(profile);
  const list = profile.explorerGarrisonSquad!;
  const idx = list.indexOf(classId);
  if (idx !== -1) {
    list.splice(idx, 1);
    return { assigned: false, list: [...list] };
  }
  if (list.length >= 2) {
    return { assigned: false, list: [...list], reason: caption("烬背巨兽AI守备副队最多编入 2 名账号角色") };
  }
  list.push(classId);
  return { assigned: true, list: [...list] };
}

export function canClaimAntonPiece(p:PlayerCampaignProfile) {
  return ((p.antonRaidClears??0)>0 || p.worldMilestones.includes('anton_raid_cleared')) && !p.worldMilestones.includes(antonFirstReward);
}

function registerAntonPiece(p:PlayerCampaignProfile,id:string) {
  const book=p.epicEncyclopediaUnlocked ??= [];
  if(!book.includes(id))book.push(id);
}

export function claimAntonPiece(p:PlayerCampaignProfile,id:string,gearPool:GearTemplate[]) {
  if(!canClaimAntonPiece(p) || !avariceUpgrades.has(id))return null;
  const template=gearPool.find(g=>g.id===id);
  if(!template)return null;
  const item=instantiateGear(template,'anton_clear_'+id+'_'+Date.now());
  p.inventory.push(item);
  p.worldMilestones.push(antonFirstReward);
  registerAntonPiece(p,id);
  return item;
}

/** Same inherited instance for the preview and the two upgrade paths. No spend or mutation. */
export function upgradedGear(item:OwnedGearInstance,target:GearTemplate):OwnedGearInstance {
  const {reinforceLevel,peakReinforceLevel,soulPityPct,refineLevel,refinePityPct,enchantCardId}=item;
  return {...item,...instantiateGear(target,item.uid),
    reinforceLevel,peakReinforceLevel,soulPityPct,refineLevel,refinePityPct,enchantCardId};
}

// Match the exact worn/bag instance. A stale dialog cannot spend on a different copy.
export function upgradeAntonPiece(p:PlayerCampaignProfile,item:OwnedGearInstance,gearPool:GearTemplate[],targetId?:string) {
  const cost=upgradeCost(item.templateId,targetId);
  const next=cost && gearPool.find(g=>g.id===cost.targetGearId);
  const slot=gearSlot(item);
  const worn=p.extendedEquipped?.[slot]??(slot==='weapon'?p.equipped.weapon:null);
  const copies=p.inventory.filter(g=>g.uid===item.uid).length+Number(worn?.uid===item.uid);
  if(!cost || !next || gearSlot(next)!==slot || copies!==1 || (!p.inventory.includes(item) && worn!==item))
    return {success:false,reason:'原件已变化，请重新选择'};
  if(slot==='weapon'){
    if(p.activeRun || p.pendingSettlement || p.pendingRewards?.some(r=>r.status==='pending'))
      return {success:false,reason:'请先完成出征并领取待领奖励'};
    const compatible=item.templateId===legacyShengyao ? fitsJobWeapon(p.jobId,next) : item.weaponSubType===next.weaponSubType;
    if(!compatible)
      return {success:false,reason:'请选择对应的武器类型'};
  }
  const balance=p.materials.antonSoulFragments??0;
  if(balance<cost.materialCost || p.materials.gold<cost.goldCost)
    return {success:false,reason:'红豆或金币不足'};
  const replacement=upgradedGear(item,next);
  p.materials.antonSoulFragments=balance-cost.materialCost;
  p.materials.gold-=cost.goldCost;
  Object.assign(item,replacement);
  if(slot==='weapon' && worn===item){
    p.equipped.weapon=item;
    (p.extendedEquipped??={}).weapon=item;
  }
  if(slot==='bracelet' && p.extendedEquipped?.bracelet===item)p.equipped.accessory=item;
  for(const plans of Object.values(p.equipmentPlans??{}))for(const plan of plans??[]){
    const ref=plan?.slots[slot];
    if(ref?.uid===item.uid)ref.name=item.name;
  }
  registerAntonPiece(p,next.id);
  return {success:true};
}

/** Resolve the selected object before copying. The native store may complete later,
 * so this path must not publish new stats or spend materials on the live profile. */
export function prepareGearUpgrade(
  p:PlayerCampaignProfile,source:OwnedGearInstance,target:GearTemplate,pool:GearTemplate[],
  cardById:Readonly<Record<string, MonsterCardDef>>,
) {
  const slot=gearSlot(source);
  const worn=p.extendedEquipped?.[slot]??(slot==='weapon'?p.equipped.weapon:null);
  const index=p.inventory.indexOf(source);
  const fail=(reason='原件有变化，请重新选择。')=>({ok:false as const,reason});
  if(worn!==source && index<0)return fail();
  const candidate=structuredClone(p);
  let upgraded:OwnedGearInstance;
  if(epicUpgradeFor(source.templateId)){
    const result=upgradeEpicWeapon(candidate,source.uid,target.id,pool,undefined,cardById);
    if(!result.success || !result.upgraded)return fail(result.reason);
    upgraded=result.upgraded;
  }else{
    const copy=index>=0?candidate.inventory[index]:candidate.extendedEquipped?.[slot]??candidate.equipped.weapon;
    if(!copy || copy.uid!==source.uid)return fail();
    const result=upgradeAntonPiece(candidate,copy,pool,target.id);
    if(!result.success)return fail(result.reason);
    upgraded=copy;
  }
  return {ok:true as const,candidate,upgraded};
}

/** Kept for callers that explicitly request the original short-sword recipe. */
export const GRANDI_ELENOIRE_UPGRADE = {
  ...EPIC_UPGRADE_COST,
  sourceTemplateId:'m2_epic_elenoire_50',
  targetTemplateId:epicUpgradeFor('m2_epic_elenoire_50')!.targetTemplateId,
} as const;

export interface EpicUpgradeResult {
  success: boolean;
  reason?: string;
  upgraded?: OwnedGearInstance;
}
export type ElenoireUpgradeResult = EpicUpgradeResult;
export function upgradeElenoireToGreat(
  profile: PlayerCampaignProfile,
  targetUid: string,
  gearPool: readonly GearTemplate[],
  commit?: (candidate: PlayerCampaignProfile) => { ok: boolean; error?: string },
  cardById?: Readonly<Record<string, MonsterCardDef>>
): ElenoireUpgradeResult {
  const weapon=profile.extendedEquipped?.weapon??profile.equipped.weapon;
  const input=weapon?.uid===targetUid?weapon:profile.inventory.find(g=>g.uid===targetUid);
  if(input&&input.templateId!==GRANDI_ELENOIRE_UPGRADE.sourceTemplateId)return {success:false,reason:caption("请选择空痕剑原件。")};
  return upgradeEpicWeapon(profile,targetUid,GRANDI_ELENOIRE_UPGRADE.targetTemplateId,gearPool,commit,cardById);
}

/** Resolve the exact selected instance and the displayed output again at commit.
 * A changed UID or recipe never falls back to another copy or a vault item. */
export function upgradeEpicWeapon(
  profile: PlayerCampaignProfile,
  targetUid: string,
  expectedOutput: string,
  gearPool: readonly GearTemplate[],
  commit?: (candidate: PlayerCampaignProfile) => { ok: boolean; error?: string },
  cardById?: Readonly<Record<string, MonsterCardDef>>
): EpicUpgradeResult {
  if (!targetUid) return { success:false,reason:'请选择要升阶的武器原件。' };

  // Locate exact UID strictly in current character's worn weapon or inventory (never vault!)
  const wornWeapon = profile.extendedEquipped?.weapon ?? profile.equipped.weapon;
  const inBagMatches = profile.inventory.filter((g) => g.uid === targetUid);
  const isWorn = wornWeapon?.uid === targetUid;
  if ((isWorn ? 1 : 0) + inBagMatches.length === 0) {
    return { success: false, reason: '原件不在当前角色身上或行囊中（金库物品需先取回）' };
  }
  if (inBagMatches.length > 1 || (isWorn && inBagMatches.length > 0)) {
    return { success: false, reason: '多处登记了同一件武器，未升阶或扣款' };
  }
  const sourceItem = isWorn ? wornWeapon! : inBagMatches[0]!;
  const targetTpl = gearPool.find(g=>g.id===expectedOutput);
  const original = gearPool.find(g=>g.id===sourceItem.templateId);
  if (!targetTpl || !original || original.dropSource || !validEpicPair(original,targetTpl) || !validEpicPair(sourceItem,targetTpl)) {
    return {success:false,reason:'原件与升阶路线不符，请重新选择。'};
  }
  if ((isWorn && !fitsJobWeapon(profile.jobId,targetTpl)) ||
      (profile.equipped.weapon?.uid===targetUid && !isWorn) ||
      Object.entries(profile.extendedEquipped??{}).some(([key,g])=>key!=='weapon' && g?.uid===targetUid)){
    return {success:false,reason:'原件的穿戴状态有变化，请重新选择。'};
  }
  const cost=epicUpgradePrice(profile,sourceItem.templateId);
  if(!cost || cost.route.targetTemplateId!==targetTpl.id)return {success:false,reason:'原件不符合当前升阶路线。'};
  if(cost.blocked)return {success:false,reason:cost.blocked};
  if (sourceItem.enchantCardId && cardById) {
    const card = cardById[sourceItem.enchantCardId];
    if (card && card.targetSlot !== 'weapon') {
      return { success: false, reason: '原件附魔与目标武器不兼容，已拒绝升阶' };
    }
  }
  // Construct complete candidate clone BEFORE mutating live profile!
  const candidate = structuredClone(profile);
  hydrateProfileDefaults(candidate);
  const candItem = isWorn
    ? (candidate.extendedEquipped?.weapon?.uid === targetUid
        ? candidate.extendedEquipped.weapon
        : candidate.equipped.weapon)!
    : candidate.inventory.find((g) => g.uid === targetUid)!;

  Object.assign(candItem,upgradedGear(candItem,targetTpl));
  if (isWorn) {
    if (candidate.equipped.weapon?.uid === targetUid) {
      Object.assign(candidate.equipped.weapon, candItem);
    }
    if (candidate.extendedEquipped?.weapon?.uid === targetUid) {
      Object.assign(candidate.extendedEquipped.weapon, candItem);
    }
  }
  candidate.materials.gold -= cost.goldCost;
  candidate.materials.uniqueSouls -= cost.uniqueSoulsCost;
  (candidate.epicFragments??={})[targetTpl.id]=cost.have-cost.fragments;

  // Sync cached names inside equipment plans while keeping UID references untouched
  for (const plans of Object.values(candidate.equipmentPlans ?? {})) {
    for (const plan of plans ?? []) {
      const ref = plan?.slots.weapon;
      if (ref?.uid === targetUid) {
        ref.name = candItem.name;
      }
    }
  }
  if (!candidate.epicEncyclopediaUnlocked) candidate.epicEncyclopediaUnlocked = [];
  if (!candidate.epicEncyclopediaUnlocked.includes(targetTpl.id)) {
    candidate.epicEncyclopediaUnlocked.push(targetTpl.id);
  }

  if (commit) {
    const res = commit(candidate);
    if (!res.ok) {
      return { success: false, reason: res.error ?? '存档写入失败，升阶已回滚，未扣除金币与材料' };
    }
  }

  // Atomic commit onto live profile
  profile.materials.gold = candidate.materials.gold;
  profile.materials.uniqueSouls = candidate.materials.uniqueSouls;
  profile.epicFragments = candidate.epicFragments;
  profile.inventory = candidate.inventory;
  profile.equipped = candidate.equipped;
  profile.extendedEquipped = candidate.extendedEquipped;
  profile.equipmentPlans = candidate.equipmentPlans;
  profile.epicEncyclopediaUnlocked = candidate.epicEncyclopediaUnlocked;

  const finalItem = isWorn
    ? (profile.extendedEquipped?.weapon ?? profile.equipped.weapon)!
    : profile.inventory.find((g) => g.uid === targetUid)!;
  return { success: true, upgraded: finalItem };
}

/** Direct exchange never consumes a worn item. */
export function craftAntonGear(
  profile: PlayerCampaignProfile,
  recipe: AntonCraftRecipe,
  gearPool: GearTemplate[]
): { success: boolean; reason?: string; item?: OwnedGearInstance } {
  hydrateProfileDefaults(profile);
  const price=antonPrices.get(recipe.targetGearId);
  if(!price || recipe.id!==price.id || recipe.materialCost!==price.materialCost || recipe.goldCost!==price.goldCost)
    return {success:false,reason:'兑换配方无效'};
  const template = gearPool.find((g) => g.id === recipe.targetGearId);
  if (!template) return { success: false, reason: caption("未找到目标烬背巨兽史诗模板") };
  const owned = profile.materials.antonSoulFragments ?? 0;
  if (owned < recipe.materialCost) {
    return { success: false, reason: `${caption("烬背巨兽灵魂碎片(红豆)不足 (")}${owned}/${recipe.materialCost})` };
  }
  if (profile.materials.gold < recipe.goldCost) {
    return { success: false, reason: `金币不足 (需 ${recipe.goldCost})` };
  }
  profile.materials.antonSoulFragments = owned - recipe.materialCost;
  profile.materials.gold -= recipe.goldCost;
  const uid='anton_craft_'+template.id+'_'+Date.now();
  const item=instantiateGear(template,profile.inventory.some(g=>g.uid===uid)?uid+'_'+profile.inventory.length:uid);
  profile.inventory.push(item);
  if(template.rarity==='epic')registerAntonPiece(profile,template.id);
  return { success: true, item };
}

/** Open Despair Tower F100 First-Clear Lv.85 Epic Weapon Selector Box! */
export function openEpic85WeaponSelectorBox(
  profile: PlayerCampaignProfile,
  weaponTemplateId: string,
  gearPool: GearTemplate[]
): { success: boolean; reason?: string; item?: OwnedGearInstance } {
  hydrateProfileDefaults(profile);
  const boxes = profile.epic85WeaponSelectorBoxes ?? 0;
  if (boxes <= 0) {
    return { success: false, reason: '没有可用的绝望100层自选85史诗武器礼盒' };
  }
  const tpl = gearPool.find(
    (g) => g.id === weaponTemplateId && isSelectorWeapon(g)
  );
  if (!tpl) {
    return { success: false, reason: caption("请选择一件礼盒内的 85 级史诗武器。曜心系列需通过攻坚获得。") };
  }
  profile.epic85WeaponSelectorBoxes = boxes - 1;
  const item = instantiateGear(tpl, `despair100_box_${tpl.id}_${Date.now()}`);
  profile.inventory.push(item);
  if (!profile.epicEncyclopediaUnlocked!.includes(tpl.id)) {
    profile.epicEncyclopediaUnlocked!.push(tpl.id);
  }
  return { success: true, item };
}

// --- Wave 3 Full Specification Modules: 12+4 Gear Slots, 5pc Armor Resonance, SP/TP/3 Presets, 9 Runes & Buff-Swap Gear ---

export const EXTENDED_SLOT_LABELS_CN: Record<ExtendedGearSlot, string> = {
  weapon: '主武器',
  top: '上衣',
  bottom: '下装',
  shoulder: '头肩',
  belt: '腰带',
  shoes: '鞋',
  bracelet: '手镯',
  necklace: '项链',
  ring: '戒指',
  subEquip: '辅助装备 (左槽)',
  magicStone: '魔法石 (右槽)',
  earring: '耳环',
  title: '荣誉称号',
  creature: '宠物',
  aura: '光环',
  avatar: '天空时装',
};

/** Inspect 5-piece Native Armor Mastery resonance status (full +20% stat & +8% skillAtk ONLY at 5/5!). */
export function computeArmorMasterySummary(profile: PlayerCampaignProfile): {
  nativeMaterial: ArmorMaterial;
  equippedCount: number;
  matchingCount: number;
  fullResonanceActive: boolean;
} {
  hydrateProfileDefaults(profile);
  const nativeMaterial = JOB_LABELS_CN[profile.jobId].armorMastery;
  const ext = profile.extendedEquipped ?? {};
  const pieces = [
    ext.top ?? profile.equipped.armor,
    ext.bottom ?? null,
    ext.shoulder ?? null,
    ext.belt ?? null,
    ext.shoes ?? null,
  ];
  const equippedCount = pieces.filter(Boolean).length;
  const matchingCount = pieces.filter((p) => p && p.armorMaterial === nativeMaterial).length;
  return {
    nativeMaterial,
    equippedCount,
    matchingCount,
    fullResonanceActive: matchingCount === 5,
  };
}

export function fitsJobWeapon(job:PlayableJobId,item:GearTemplate|OwnedGearInstance){
  if(item.slot!=='weapon')return true;
  const id='templateId' in item?item.templateId:item.id;
  return !!item.weaponSubType && (id===legacyShengyao || JOB_LABELS_CN[job].allowedWeapons.includes(item.weaponSubType));
}

export function equipReason(profile:PlayerCampaignProfile, item:OwnedGearInstance, target = gearSlot(item)) {
  const slot = gearSlot(item);
  if (target !== slot) return '该装备只能放入「' + EXTENDED_SLOT_LABELS_CN[slot] + '」';
  if (item.levelReq > profile.level) return '需 Lv.' + item.levelReq;
  if (!fitsJobWeapon(profile.jobId,item)) return '当前职业无法使用这种武器';
  return '';
}

/** Restore valid legacy aliases, return incompatible items intact, never derive a slot from a mutable save field. */
export function restoreEquipment(p:PlayerCampaignProfile) {
  linkWornEquipment(p);
  const ext = p.extendedEquipped!;
  const worn = new Set<string>();
  const displaced:OwnedGearInstance[] = [];
  for (const slot of ALL_SIXTEEN_GEAR_SLOTS) {
    const legacy = slot==='weapon' ? p.equipped.weapon : slot==='top' ? p.equipped.armor :
      slot==='bracelet' ? p.equipped.accessory : null;
    if (legacy && ext[slot] && legacy.uid!==ext[slot]!.uid) displaced.push(ext[slot]!);
    const item = legacy ?? ext[slot];
    if (!item) continue;
    item.subSlot=gearSlot(item);
    if (worn.has(item.uid) || equipReason(p,item,slot)) {
      displaced.push(item);
      ext[slot]=null;
    } else {
      ext[slot]=item;
      worn.add(item.uid);
    }
  }
  p.equipped = {weapon:ext.weapon??null,armor:ext.top??null,accessory:ext.bracelet??null};
  const seen = new Set(worn);
  p.inventory = [...p.inventory,...displaced].filter(item=>{
    item.subSlot=gearSlot(item);
    if (seen.has(item.uid)) return false;
    seen.add(item.uid);
    return true;
  });
  return displaced.filter(g=>!worn.has(g.uid)).length;
}

export function honorAvailable(p:PlayerCampaignProfile,item:GearTemplate){
  if(item.dropSource?.kind!=='honor')return false;
  const uid=p.characterId+'_'+item.id;
  return p.level>=item.levelReq && p.clearedDungeons.includes(item.dropSource.dungeonId) &&
    !p.worldMilestones.includes(item.id) && !p.inventory.some(g=>g.uid===uid) &&
    !Object.values(p.extendedEquipped??{}).some(g=>g?.uid===uid);
}

export function claimAvailableHonors(p:PlayerCampaignProfile, onlyId?:string) {
  let claimed=0,equipped=0;
  for(const item of honorGear){
    if(onlyId && item.id!==onlyId)continue;
    if(!claimHonor(p,item.id))continue;
    claimed++;
    const slot=gearSlot(item);
    if(!p.extendedEquipped?.[slot] && equipGearToExtendedSlot(p,p.characterId+'_'+item.id).success)equipped++;
  }
  return {claimed,equipped};
}

export function claimHonor(p:PlayerCampaignProfile, id:string) {
  const item=honorGear.find(g=>g.id===id);
  if (!item || !honorAvailable(p,item)) return false;
  p.inventory.push(instantiateGear(item,p.characterId+'_'+id));
  p.worldMilestones.push(id);
  return true;
}

/** Equip an inventory item into one of the 12 Combat + 4 Honor slots (syncs legacy equipped.weapon/armor/accessory). */
export function equipGearToExtendedSlot(
  profile: PlayerCampaignProfile,
  gearUid: string,
  explicitSlot?: ExtendedGearSlot
): { success: boolean; slot?: ExtendedGearSlot; reason?: string } {
  hydrateProfileDefaults(profile);
  const idx = profile.inventory.findIndex((i) => i.uid === gearUid);
  if (idx === -1) return { success: false, reason: '背包中未找到该装备' };
  const item = profile.inventory[idx];
  if (item.slot==='weapon' && profile.secondaryWeaponUid===item.uid) {
    return {success:false, reason:'已登记为副武器，请先解除登记。'};
  }
  const targetSlot = explicitSlot ?? gearSlot(item);
  const reason = equipReason(profile,item,targetSlot);
  if (reason) return {success:false, reason};

  profile.inventory.splice(idx, 1);
  const prev = profile.extendedEquipped![targetSlot] ?? null;
  if (prev) profile.inventory.push(prev);
  profile.extendedEquipped![targetSlot] = item;

  // Keep legacy 3-slot references synchronized for backward compatibility
  if (targetSlot === 'weapon') profile.equipped.weapon = item;
  else if (targetSlot === 'top') profile.equipped.armor = item;
  else if (targetSlot === 'bracelet') profile.equipped.accessory = item;

  return { success: true, slot: targetSlot };
}

/** Unequip an item from any of the 16 extended slots back into inventory. */
export function unequipExtendedSlot(
  profile: PlayerCampaignProfile,
  slot: ExtendedGearSlot
): boolean {
  hydrateProfileDefaults(profile);
  const cur = profile.extendedEquipped![slot];
  if (!cur) return false;
  profile.extendedEquipped![slot] = null;
  profile.inventory.push(cur);
  if (slot === 'weapon') profile.equipped.weapon = null;
  else if (slot === 'top') profile.equipped.armor = null;
  else if (slot === 'bracelet') profile.equipped.accessory = null;
  return true;
}

/**
 * Max SP budget:
 * - rules <= 35: strictly locked at 11,750 SP at Lv.85.
 * - rules >= 36 (ADR-2): +300 (1A) +400 (2A) +400 (3A) = 12,850 SP at Lv.85 + 3A.
 */
export function getMaxSpForLevel(
  level: number,
  rules: WeaponRulesV36 = CURRENT_WEAPON_RULES,
  awakeningTier?: 0 | 1 | 2 | 3,
): number {
  const lv = Math.max(1, Math.min(85, Math.floor(level)));
  const base = lv >= 85 ? 11750 : Math.round(250 + ((lv - 1) / 84) * 11500);
  if (rules < 36) return base;
  const tier =
    awakeningTier !== undefined
      ? awakeningTier
      : lv >= 85
        ? 3
        : lv >= 75
          ? 2
          : lv >= 50
            ? 1
            : 0;
  const awakeningBonus = (tier >= 1 ? 300 : 0) + (tier >= 2 ? 400 : 0) + (tier >= 3 ? 400 : 0);
  return base + awakeningBonus;
}

/**
 * Max TP budget:
 * - rules <= 35: strictly locked at 43 TP at Lv.85 (unlocks Lv.50).
 * - rules >= 36 (ADR-2): +2 TP at Lv.60 / Lv.70 / Lv.80 => 49 TP at Lv.85.
 */
export function getMaxTpForLevel(
  level: number,
  rules: WeaponRulesV36 = CURRENT_WEAPON_RULES,
): number {
  const lv = Math.max(1, Math.min(85, Math.floor(level)));
  if (lv < 50) return 0;
  const base = lv >= 85 ? 43 : Math.round(1 + ((lv - 50) / 35) * 42);
  if (rules < 36) return base;
  const v36Bonus = (lv >= 60 ? 2 : 0) + (lv >= 70 ? 2 : 0) + (lv >= 80 ? 2 : 0);
  return base + v36Bonus;
}

export function getSkillBuildBudgetUsage(
  profile: PlayerCampaignProfile,
  presetIndex = profile.activeSkillPresetIndex ?? 0,
  rules: WeaponRulesV36 = CURRENT_WEAPON_RULES,
): { maxSp: number; spentSp: number; remainingSp: number; maxTp: number; spentTp: number; remainingTp: number } {
  hydrateProfileDefaults(profile);
  const idx = Math.max(0, Math.min(2, presetIndex));
  const preset = profile.skillPresets![idx];
  const universalForJobPreset =
    rules >= 36 ? profile.universalSpLevelsByJob?.[profile.jobId]?.[idx] : undefined;
  const { spentSp, spentTp } = trainingSpent(profile.jobId, preset, rules, universalForJobPreset);
  const maxSp = getMaxSpForLevel(profile.level, rules, profile.awakeningTier ?? 0);
  const maxTp = getMaxTpForLevel(profile.level, rules);
  return {
    maxSp,
    spentSp,
    remainingSp: Math.max(0, maxSp - spentSp),
    maxTp,
    spentTp,
    remainingTp: Math.max(0, maxTp - spentTp),
  };
}

function removeSkillFromHotbarLayoutInPlace(layout: HotbarLayoutV36 | undefined, skillId: string): number {
  if (!layout) return 0;
  let removed = 0;
  for (const key of FIXED_SHORTCUT_SCAN_ORDER) {
    if (layout.pageA[key] === skillId) {
      layout.pageA[key] = null;
      removed += 1;
    }
    if (layout.pageB[key] === skillId) {
      layout.pageB[key] = null;
      removed += 1;
    }
  }
  return removed;
}

function train(
  profile:PlayerCampaignProfile,
  skillId:string,
  kind:SkillPoint,
  delta:number,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
){
  hydrateProfileDefaults(profile);
  const presetIdx = profile.activeSkillPresetIndex!;
  const preset=profile.skillPresets![presetIdx];
  const levels=kind==='sp'?preset.skillSpLevels:preset.skillTpLevels;
  const skill=trainingCatalog(profile.jobId, rules).get(skillId);
  const cur=skill?(kind==='sp'?getSkillEffectiveSpLevel(preset,skill,rules):(levels[skillId]??0)):0;
  const reject=(reason:string)=>({ok:false,newLevel:cur,reason});
  if(!skill)return reject('不属于当前职业的技能');
  const next=cur+delta;
  const issue=trainingIssue(profile,skill,kind,next,preset,rules);
  if(issue)return reject(issue);
  const budget=getSkillBuildBudgetUsage(profile,presetIdx,rules);
  const remaining=kind==='sp'?budget.remainingSp:budget.remainingTp;
  const cost=kind==='sp'
    ? (getSkillPaidSpLevels(next,skill,rules)-getSkillPaidSpLevels(cur,skill,rules))*spCost(skill)
    : delta*tpCost(skill);
  if(cost>0 && cost>remaining)return reject('剩余 '+kind.toUpperCase()+' 不足，需 '+cost+'，剩 '+remaining);
  if(kind==='sp' && rules>=36 && skill.skillOrigin==='v36_active'){
    if(next<=0){
      levels[skillId]=0;
      removeSkillFromHotbarLayoutInPlace(profile.hotbarPages?.[profile.jobId]?.[presetIdx],skillId);
    }else if(next===1){
      delete levels[skillId];
    }else{
      levels[skillId]=next;
    }
  }else{
    if(next)levels[skillId]=next;else delete levels[skillId];
  }
  return {ok:true,newLevel:next,reason:undefined};
}

export interface SanitizeTrainingPresetResultV36 {
  readonly sanitized: boolean;
  readonly changed: boolean;
  readonly refundedSp: number;
  readonly refundedTp: number;
  readonly removedHotbarSlots: number;
  readonly adjustedSkills: readonly string[];
  readonly spentSp: number;
  readonly maxSp: number;
  readonly spentTp: number;
  readonly maxTp: number;
}

/**
 * ADR-2 §1.2 #8: Idempotent V36 training preset sanitizer.
 * - Accepts FULL `profile` (level, awakeningTier, trial milestones, presets, universal pool, hotbar layout).
 * - Strictly NO-OP when `rules < 36` (NEVER touches rules <= 35 legacy saves, doors, or replays!).
 * - Explicitly enforces `spentSp <= maxSp && spentTp <= maxTp` without relying on clamped `remainingSp >= 0`.
 */
export function sanitizeTrainingPresetV36(
  profile: PlayerCampaignProfile,
  opts?: {
    rules?: WeaponRulesV36;
    presetIndex?: number;
  },
): SanitizeTrainingPresetResultV36 {
  const rules = opts?.rules ?? 36;
  const presetIdx = Math.max(0, Math.min(2, opts?.presetIndex ?? profile.activeSkillPresetIndex ?? 0));
  if (rules < 36) {
    const preset = profile.skillPresets?.[presetIdx] ?? { name: '方案', skillSpLevels: {}, skillTpLevels: {} };
    const { spentSp, spentTp } = trainingSpent(profile.jobId, preset, rules);
    return {
      sanitized: false,
      changed: false,
      refundedSp: 0,
      refundedTp: 0,
      removedHotbarSlots: 0,
      adjustedSkills: [],
      spentSp,
      maxSp: getMaxSpForLevel(profile.level, rules, profile.awakeningTier ?? 0),
      spentTp,
      maxTp: getMaxTpForLevel(profile.level, rules),
    };
  }

  hydrateProfileDefaults(profile);
  const preset = profile.skillPresets![presetIdx]!;
  const univBucket = profile.universalSpLevelsByJob?.[profile.jobId]?.[presetIdx];
  const beforeSpent = trainingSpent(profile.jobId, preset, rules, univBucket);
  const maxSp = getMaxSpForLevel(profile.level, rules, profile.awakeningTier ?? 0);
  const maxTp = getMaxTpForLevel(profile.level, rules);
  const adjustedSet = new Set<string>();
  let changed = false;
  let removedHotbarSlots = 0;

  const catalog = trainingCatalog(profile.jobId, rules);
  const catalogList = [...catalog.values()];

  // 1. Clamp active/core skills against level, awakeningTier (via full profile skillLock), and V36 spCap.
  for (const s of catalogList) {
    const rawSp = preset.skillSpLevels[s.id];
    const effSp = getSkillEffectiveSpLevel(preset, s, rules);
    const locked = Boolean(skillLock(profile, s, rules)) || profile.level < s.unlockLevel;
    const cap = locked ? 0 : spCap(profile.level, s, rules);
    if (s.slotKey === 'X') {
      if (rawSp !== undefined) {
        delete preset.skillSpLevels[s.id];
        adjustedSet.add(s.id);
        changed = true;
      }
      if (preset.skillTpLevels[s.id]) {
        delete preset.skillTpLevels[s.id];
        adjustedSet.add(s.id);
        changed = true;
      }
      continue;
    }
    if (s.skillOrigin === 'v36_active') {
      if (locked) {
        if (rawSp !== undefined && rawSp !== 0) {
          delete preset.skillSpLevels[s.id];
          adjustedSet.add(s.id);
          changed = true;
        }
      } else if (rawSp !== undefined) {
        const clamped = Math.max(0, Math.min(cap, Math.floor(rawSp)));
        if (clamped !== rawSp) {
          if (clamped === 1) delete preset.skillSpLevels[s.id];
          else preset.skillSpLevels[s.id] = clamped;
          adjustedSet.add(s.id);
          changed = true;
        }
      }
    } else if (rawSp !== undefined) {
      const clamped = Math.max(0, Math.min(cap, Math.floor(rawSp)));
      if (clamped !== rawSp) {
        if (clamped <= 0) delete preset.skillSpLevels[s.id];
        else preset.skillSpLevels[s.id] = clamped;
        adjustedSet.add(s.id);
        changed = true;
      }
    }
    // 2. Clamp TP against V36 tpCap (zeros TP on Lv.75/80, pure buffs, R/T/Y, locked, or washed-to-0 skills).
    const postEffSp = locked ? 0 : getSkillEffectiveSpLevel(preset, s, rules);
    const rawTp = preset.skillTpLevels[s.id] ?? 0;
    const tCap = locked ? 0 : tpCap(profile.level, s, postEffSp, rules);
    const clampedTp = Math.max(0, Math.min(tCap, Math.floor(rawTp)));
    if (clampedTp !== rawTp) {
      if (clampedTp <= 0) delete preset.skillTpLevels[s.id];
      else preset.skillTpLevels[s.id] = clampedTp;
      adjustedSet.add(s.id);
      changed = true;
    }
    void effSp;
  }

  // 3. Enforce foundation prerequisites (>10 requires foundation >= 3).
  for (const s of catalogList) {
    const parent = foundation(profile.jobId, s, rules);
    if (!parent) continue;
    const effSp = getSkillEffectiveSpLevel(preset, s, rules);
    const parentSp = getSkillEffectiveSpLevel(preset, parent, rules);
    if (effSp > 10 && parentSp < 3) {
      preset.skillSpLevels[s.id] = 10;
      adjustedSet.add(s.id);
      changed = true;
      const curTp = preset.skillTpLevels[s.id] ?? 0;
      const tCap = tpCap(profile.level, s, 10, rules);
      if (curTp > tCap) {
        if (tCap <= 0) delete preset.skillTpLevels[s.id];
        else preset.skillTpLevels[s.id] = tCap;
      }
    }
  }

  // 4. Clamp awakening passive optional SP (0..5, 0 if awakeningTier not reached).
  const passives = getClassPassivesForJobV36(profile.jobId);
  for (const pas of passives) {
    if (pas.autoGrantAtAwakeningTier === undefined) continue;
    const rawOpt = preset.skillSpLevels[pas.id];
    if (rawOpt === undefined) continue;
    const unlocked = (profile.awakeningTier ?? 0) >= pas.autoGrantAtAwakeningTier;
    const cap = unlocked ? (pas.maxOptionalSpLevels ?? AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS) : 0;
    const clamped = Math.max(0, Math.min(cap, Math.floor(rawOpt)));
    if (clamped !== rawOpt) {
      if (clamped <= 0) delete preset.skillSpLevels[pas.id];
      else preset.skillSpLevels[pas.id] = clamped;
      adjustedSet.add(pas.id);
      changed = true;
    }
  }

  // 5. Clamp isolated universal SP levels.
  if (univBucket) {
    for (const key of Object.keys(univBucket)) {
      const entry = UNIVERSAL_SKILL_BY_ID.get(key);
      if (!entry) {
        delete univBucket[key];
        adjustedSet.add(key);
        changed = true;
        continue;
      }
      const raw = univBucket[key] ?? entry.freeBaseLevel;
      const clamped = Math.max(entry.freeBaseLevel, Math.min(entry.maxLevel, Math.floor(raw)));
      if (clamped <= entry.freeBaseLevel) {
        delete univBucket[key];
        if (raw !== entry.freeBaseLevel) {
          adjustedSet.add(key);
          changed = true;
        }
      } else if (clamped !== raw) {
        univBucket[key] = clamped;
        adjustedSet.add(key);
        changed = true;
      }
    }
  }

  // 6. Enforce explicit total TP budget (`spentTp <= maxTp`, never relying on clamped remaining!).
  let curSpent = trainingSpent(profile.jobId, preset, rules, univBucket);
  if (curSpent.spentTp > maxTp) {
    const tpOrdered = [...catalogList].sort((a, b) => a.unlockLevel - b.unlockLevel || a.id.localeCompare(b.id));
    while (curSpent.spentTp > maxTp) {
      let reduced = false;
      for (const s of tpOrdered) {
        const curTp = preset.skillTpLevels[s.id] ?? 0;
        if (curTp > 0) {
          const nextTp = curTp - 1;
          if (nextTp <= 0) delete preset.skillTpLevels[s.id];
          else preset.skillTpLevels[s.id] = nextTp;
          adjustedSet.add(s.id);
          changed = true;
          reduced = true;
          curSpent = trainingSpent(profile.jobId, preset, rules, univBucket);
          if (curSpent.spentTp <= maxTp) break;
        }
      }
      if (!reduced) break;
    }
  }

  // 7. Enforce explicit total SP budget (`spentSp <= maxSp`, never relying on clamped remaining!).
  if (curSpent.spentSp > maxSp) {
    // 7a. First trim optional awakening passive SP
    for (const pas of [...passives].reverse()) {
      if (pas.autoGrantAtAwakeningTier === undefined) continue;
      while (curSpent.spentSp > maxSp && (preset.skillSpLevels[pas.id] ?? 0) > 0) {
        const nextOpt = (preset.skillSpLevels[pas.id] ?? 0) - 1;
        if (nextOpt <= 0) delete preset.skillSpLevels[pas.id];
        else preset.skillSpLevels[pas.id] = nextOpt;
        adjustedSet.add(pas.id);
        changed = true;
        curSpent = trainingSpent(profile.jobId, preset, rules, univBucket);
      }
    }
    // 7b. Next trim isolated universal SP
    if (univBucket) {
      for (const entry of [...UNIVERSAL_SKILL_CATALOG_V36].reverse()) {
        while (curSpent.spentSp > maxSp && (univBucket[entry.skillId] ?? entry.freeBaseLevel) > entry.freeBaseLevel) {
          const nextU = (univBucket[entry.skillId] ?? entry.freeBaseLevel) - 1;
          if (nextU <= entry.freeBaseLevel) delete univBucket[entry.skillId];
          else univBucket[entry.skillId] = nextU;
          adjustedSet.add(entry.skillId);
          changed = true;
          curSpent = trainingSpent(profile.jobId, preset, rules, univBucket);
        }
      }
    }
    // 7c. Finally trim active skill SP (lowest unlock first, respecting foundation & tpCap)
    const spOrdered = [...catalogList].sort((a, b) => a.unlockLevel - b.unlockLevel || a.id.localeCompare(b.id));
    while (curSpent.spentSp > maxSp) {
      let reduced = false;
      for (const s of spOrdered) {
        const effSp = getSkillEffectiveSpLevel(preset, s, rules);
        const minFree = getSkillFreeBaseLevel(s, rules);
        if (effSp <= minFree) continue;
        const nextSp = effSp - 1;
        // If TP blocks lowering SP, reduce TP first so refund stays strictly legal
        const curTp = preset.skillTpLevels[s.id] ?? 0;
        if (curTp > nextSp) {
          if (nextSp <= 0) delete preset.skillTpLevels[s.id];
          else preset.skillTpLevels[s.id] = nextSp;
        }
        // Respect foundation children if any child > 10
        if (nextSp < 3 && ['A', 'S', 'Z'].includes(s.slotKey)) {
          const blockingChild = catalogList.find(
            (g) => getSkillEffectiveSpLevel(preset, g, rules) > 10 && foundation(profile.jobId, g, rules)?.id === s.id,
          );
          if (blockingChild) continue;
        }
        if (s.skillOrigin === 'v36_active' && nextSp === 1) delete preset.skillSpLevels[s.id];
        else if (nextSp <= 0) delete preset.skillSpLevels[s.id];
        else preset.skillSpLevels[s.id] = nextSp;
        adjustedSet.add(s.id);
        changed = true;
        reduced = true;
        curSpent = trainingSpent(profile.jobId, preset, rules, univBucket);
        if (curSpent.spentSp <= maxSp) break;
      }
      if (!reduced) break;
    }
  }

  // 8. Clean washed-to-0 or locked v36_active skills off stored Page A/B hotbar layout!
  const layout = profile.hotbarPages?.[profile.jobId]?.[presetIdx];
  if (layout) {
    for (const s of catalogList) {
      if (s.skillOrigin !== 'v36_active') continue;
      const locked = Boolean(skillLock(profile, s, rules)) || profile.level < s.unlockLevel;
      const uncastable = !isSkillCastableBySpV36(preset, s, rules);
      if (locked || uncastable) {
        const r = removeSkillFromHotbarLayoutInPlace(layout, s.id);
        if (r > 0) {
          removedHotbarSlots += r;
          adjustedSet.add(s.id);
          changed = true;
        }
      }
    }
  }

  const afterSpent = trainingSpent(profile.jobId, preset, rules, univBucket);
  return {
    sanitized: true,
    changed,
    refundedSp: Math.max(0, beforeSpent.spentSp - afterSpent.spentSp),
    refundedTp: Math.max(0, beforeSpent.spentTp - afterSpent.spentTp),
    removedHotbarSlots,
    adjustedSkills: [...adjustedSet].sort(),
    spentSp: afterSpent.spentSp,
    maxSp,
    spentTp: afterSpent.spentTp,
    maxTp,
  };
}

export interface SkillLedgerEntryV36 {
  readonly skillId: string;
  readonly name: string;
  readonly category: 'core14' | 'v36_active' | 'awakening_passive' | 'universal';
  readonly level: number;
  readonly tpLevel: number;
  readonly cost: number;
  readonly tpCostTotal: number;
  readonly cap: number;
  readonly tpCap: number;
  readonly prereq: string | null;
  readonly freeBase: number;
  readonly refund: string;
}

export interface ClassBuildLedgerAuditV36 {
  readonly jobId: PlayableJobId;
  readonly rules: WeaponRulesV36;
  readonly level: number;
  readonly awakeningTier: 0 | 1 | 2 | 3;
  readonly maxSp: number;
  readonly spentSp: number;
  readonly maxTp: number;
  readonly spentTp: number;
  readonly withinBudget: boolean;
  readonly entries: readonly SkillLedgerEntryV36[];
  readonly catalogFullSp: number;
  readonly singleSpecLegalFullSp: number;
}

const MAGICAL_BASE_JOBS_V36: ReadonlySet<PlayableJobId> = new Set([
  'asura',
  'soul_bender',
  'nen_master',
  'mechanic',
  'elementalist',
  'summoner',
  'battle_mage',
  'witch',
  'crusader',
  'avenger',
  'kunoichi',
]);

/**
 * ADR-2 Real-Allocator Per-Class SP/TP Ledger Audit:
 * Produces `{ skillId, level, cost, cap, prereq, freeBase, refund }` for every active skill,
 * awakening passive, and universal skill, and asserts explicit `spentSp <= maxSp && spentTp <= maxTp`
 * (NEVER relies on clamped `remainingSp >= 0`!).
 */
export function auditSkillBuildLedgerV36(
  profile: PlayerCampaignProfile,
  presetIndex = profile.activeSkillPresetIndex ?? 0,
  rules: WeaponRulesV36 = 36,
): ClassBuildLedgerAuditV36 {
  hydrateProfileDefaults(profile);
  const idx = Math.max(0, Math.min(2, presetIndex));
  const preset = profile.skillPresets![idx]!;
  const univBucket = rules >= 36 ? profile.universalSpLevelsByJob?.[profile.jobId]?.[idx] : undefined;
  const maxSp = getMaxSpForLevel(profile.level, rules, profile.awakeningTier ?? 0);
  const maxTp = getMaxTpForLevel(profile.level, rules);
  const entries: SkillLedgerEntryV36[] = [];
  let catalogFullSp = 0;
  let singleSpecLegalFullSp = 0;
  const isMagJob = MAGICAL_BASE_JOBS_V36.has(profile.jobId);

  const visibleCatalog = getVisibleSkillCatalog(profile.jobId, rules);
  for (const s of visibleCatalog) {
    if (s.slotKey === 'X') continue;
    const freeBase = getSkillFreeBaseLevel(s, rules);
    const level = getSkillEffectiveSpLevel(preset, s, rules);
    const tpLevel = preset.skillTpLevels[s.id] ?? 0;
    const cap = spCap(profile.level, s, rules);
    const tCap = tpCap(profile.level, s, level, rules);
    const paid = getSkillPaidSpLevels(level, s, rules);
    const cost = paid * spCost(s);
    const tpCostTotal = tpLevel * tpCost(s);
    const parent = foundation(profile.jobId, s, rules);
    const prereq = parent ? `${parent.id}>=3` : s.slotKey === 'Y' ? 'awakeningTier>=3' : s.slotKey === 'T' ? 'awakeningTier>=2' : s.slotKey === 'R' ? 'awakeningTier>=1' : null;
    const refund = trainingIssue(profile, s, 'sp', level - 1, preset, rules);
    const category: SkillLedgerEntryV36['category'] =
      s.skillOrigin === 'v36_active' ? 'v36_active' : 'core14';
    entries.push({
      skillId: s.id,
      name: s.name,
      category,
      level,
      tpLevel,
      cost,
      tpCostTotal,
      cap,
      tpCap: tCap,
      prereq,
      freeBase,
      refund,
    });
    const fullPaid = getSkillPaidSpLevels(cap, s, rules) * spCost(s);
    catalogFullSp += fullPaid;
    // Denominator 2: single-spec legal max excludes basic Z filler past Lv.1
    singleSpecLegalFullSp += s.slotKey === 'Z' ? 0 : fullPaid;
  }

  if (rules >= 36) {
    for (const pas of getClassPassivesForJobV36(profile.jobId)) {
      if (pas.autoGrantAtAwakeningTier === undefined) continue;
      const unlocked = (profile.awakeningTier ?? 0) >= pas.autoGrantAtAwakeningTier;
      const optLv = Math.max(
        0,
        Math.min(pas.maxOptionalSpLevels ?? AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS, Math.floor(preset.skillSpLevels[pas.id] ?? 0)),
      );
      const maxOpt = pas.maxOptionalSpLevels ?? AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS;
      const cost = optLv * pas.spCostPerLevel;
      const freeBase = unlocked ? 1 : 0;
      entries.push({
        skillId: pas.id,
        name: pas.name,
        category: 'awakening_passive',
        level: freeBase + optLv,
        tpLevel: 0,
        cost,
        tpCostTotal: 0,
        cap: freeBase + maxOpt,
        tpCap: 0,
        prereq: `awakeningTier>=${pas.autoGrantAtAwakeningTier}`,
        freeBase,
        refund: optLv > 0 ? '' : '已达等级边界',
      });
      const fullPas = maxOpt * pas.spCostPerLevel;
      catalogFullSp += fullPas;
      singleSpecLegalFullSp += fullPas;
    }

    for (const u of UNIVERSAL_SKILL_CATALOG_V36) {
      const level = getUniversalSkillSpLevel(profile, u.skillId, profile.jobId, idx);
      const paid = Math.max(0, level - u.freeBaseLevel);
      const cost = paid * u.spCostPerLevel;
      entries.push({
        skillId: u.skillId,
        name: u.name,
        category: 'universal',
        level,
        tpLevel: 0,
        cost,
        tpCostTotal: 0,
        cap: u.maxLevel,
        tpCap: 0,
        prereq: null,
        freeBase: u.freeBaseLevel,
        refund: level > u.freeBaseLevel ? '' : '已达等级边界',
      });
      const fullUniv = (u.maxLevel - u.freeBaseLevel) * u.spCostPerLevel;
      catalogFullSp += fullUniv;
      const matchesSpec =
        u.skillId === 'univ_leap' ||
        u.skillId === 'univ_guard' ||
        u.skillId === 'univ_quick_rebound' ||
        (isMagJob
          ? u.skillId === 'univ_mag_crit' || u.skillId === 'univ_ancient_memory' || u.skillId === 'univ_indomitable_spirit'
          : u.skillId === 'univ_phys_crit' || u.skillId === 'univ_phys_back_crit');
      if (matchesSpec) singleSpecLegalFullSp += fullUniv;
    }
  }

  const { spentSp, spentTp } = trainingSpent(profile.jobId, preset, rules, univBucket);
  return {
    jobId: profile.jobId,
    rules,
    level: profile.level,
    awakeningTier: (profile.awakeningTier ?? 0) as 0 | 1 | 2 | 3,
    maxSp,
    spentSp,
    maxTp,
    spentTp,
    withinBudget: spentSp <= maxSp && spentTp <= maxTp,
    entries,
    catalogFullSp,
    singleSpecLegalFullSp,
  };
}

/**
 * Replay a standard Lv.85 + 3A V36 recommended build exclusively through the real allocator APIs
 * (`resetActiveSkillPreset`, `allocateUniversalSkillSp`, `allocateClassPassiveSp`, `allocateSkillSp`, `allocateSkillTp`).
 * Guarantees every accepted step obeys real prerequisites, caps, and explicit `spentSp <= maxSp && spentTp <= maxTp`.
 */
export function replayRecommendedBuildV36(
  profile: PlayerCampaignProfile,
  opts?: { rules?: WeaponRulesV36 },
): {
  readonly ok: boolean;
  readonly stepsApplied: number;
  readonly ledger: ClassBuildLedgerAuditV36;
} {
  const rules = opts?.rules ?? 36;
  hydrateProfileDefaults(profile);
  resetActiveSkillPreset(profile, rules);
  let stepsApplied = 0;

  const isMagJob = MAGICAL_BASE_JOBS_V36.has(profile.jobId);
  const catalog = getVisibleSkillCatalog(profile.jobId, rules).filter(
    (s) => s.slotKey !== 'X' && !skillLock(profile, s, rules) && profile.level >= s.unlockLevel,
  );

  // 1. Universal pool (single-spec recommended ~450-650 SP)
  const univPlan: Array<[string, number]> = isMagJob
    ? [
        ['univ_mag_crit', 10],
        ['univ_ancient_memory', 10],
        ...(profile.jobId === 'crusader' ? ([['univ_indomitable_spirit', 4]] as Array<[string, number]>) : []),
      ]
    : [
        ['univ_phys_crit', 10],
        ['univ_phys_back_crit', 10],
      ];
  for (const [uid, targetLv] of univPlan) {
    while (getUniversalSkillSpLevel(profile, uid) < targetLv) {
      const r = allocateUniversalSkillSp(profile, uid, 1, rules);
      if (!r.ok) break;
      stepsApplied += 1;
    }
  }

  // 2. Foundation anchor prereqs (+3 SP) so high-tier skills can legally surpass +10 via real allocator!
  const anchors = catalog.filter((s) => (s.skillOrigin ?? 'core14') === 'core14' && ['A', 'S', 'Z'].includes(s.slotKey));
  for (const anchor of anchors) {
    for (let k = 0; k < 3; k++) {
      const r = allocateSkillSp(profile, anchor.id, 1, rules);
      if (!r.ok) break;
      stepsApplied += 1;
    }
  }

  const maxOutSkill = (s: SkillDefinitionV36): void => {
    const cap = spCap(profile.level, s, rules);
    while (getSkillEffectiveSpLevel(profile.skillPresets![profile.activeSkillPresetIndex!]!, s, rules) < cap) {
      const r = allocateSkillSp(profile, s.id, 1, rules);
      if (!r.ok) break;
      stepsApplied += 1;
    }
  };

  // 3. Core Buff (G/Q pure buff -> Lv.20 = 600 SP)
  for (const s of catalog.filter((sk) => isPureBuffTrainingSkill(sk) && (sk.skillOrigin ?? 'core14') === 'core14')) {
    maxOutSkill(s);
  }

  // 4. All 3 Awakening Actives (R / T / Y -> full cap = 1,660 SP)
  for (const slot of ['Y', 'T', 'R'] as const) {
    const awk = catalog.find((s) => s.slotKey === slot && (s.skillOrigin ?? 'core14') === 'core14');
    if (awk) maxOutSkill(awk);
  }

  // 5. All V36 New Active Skills (full cap, highest unlock first)
  const v36Actives = catalog
    .filter((s) => s.skillOrigin === 'v36_active')
    .sort((a, b) => b.unlockLevel - a.unlockLevel || a.id.localeCompare(b.id));
  for (const s of v36Actives) {
    maxOutSkill(s);
  }

  // 6. High-tier core14 cube skills (Lv.35..45 -> full cap)
  const coreHigh = catalog
    .filter(
      (s) =>
        (s.skillOrigin ?? 'core14') === 'core14' &&
        !isPureBuffTrainingSkill(s) &&
        !['R', 'T', 'Y'].includes(s.slotKey) &&
        s.unlockLevel >= 35,
    )
    .sort((a, b) => b.unlockLevel - a.unlockLevel || a.id.localeCompare(b.id));
  for (const s of coreHigh) {
    maxOutSkill(s);
  }

  // 7. Awakening passive optional SP levels (up to +5 each where budget allows)
  for (const pas of getClassPassivesForJobV36(profile.jobId)) {
    if (pas.autoGrantAtAwakeningTier === undefined) continue;
    for (let k = 0; k < (pas.maxOptionalSpLevels ?? AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS); k++) {
      const r = allocateClassPassiveSp(profile, pas.id, 1, rules);
      if (!r.ok) break;
      stepsApplied += 1;
    }
  }

  // 8. Remaining SP into low-tier core14 active skills (excluding Z filler until last)
  const coreLow = catalog
    .filter(
      (s) =>
        (s.skillOrigin ?? 'core14') === 'core14' &&
        !isPureBuffTrainingSkill(s) &&
        !['R', 'T', 'Y', 'Z'].includes(s.slotKey) &&
        s.unlockLevel < 35,
    )
    .sort((a, b) => b.unlockLevel - a.unlockLevel || a.id.localeCompare(b.id));
  for (const s of coreLow) {
    maxOutSkill(s);
  }

  // 9. TP allocation via real allocator: prioritize Lv.60/70 V36 actives (reaches TP 5!) -> core cube skills -> remaining
  const tpPriority = [
    ...v36Actives.filter((s) => s.unlockLevel >= 60 && s.unlockLevel <= 70),
    ...coreHigh,
    ...v36Actives.filter((s) => s.unlockLevel < 60),
    ...coreLow,
    ...catalog.filter((s) => s.slotKey === 'Z'),
  ];
  const seenTp = new Set<string>();
  for (const s of tpPriority) {
    if (seenTp.has(s.id)) continue;
    seenTp.add(s.id);
    for (let k = 0; k < 5; k++) {
      const r = allocateSkillTp(profile, s.id, 1, rules);
      if (!r.ok) break;
      stepsApplied += 1;
    }
  }

  const ledger = auditSkillBuildLedgerV36(profile, profile.activeSkillPresetIndex ?? 0, rules);
  return {
    ok: ledger.withinBudget,
    stepsApplied,
    ledger,
  };
}
export function autoTrain(
  p:PlayerCampaignProfile,
  skills:import('./types').SkillDefinition[],
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
){
  const catalog=trainingCatalog(p.jobId,rules);
  if(skills.some(s=>!catalog.has(s.id)))return false;
  const unique=[...new Set(skills.map(s=>s.id))].map(id=>catalog.get(id)!);
  const plan=suggestTraining(p,unique,getSkillBuildBudgetUsage(p,p.activeSkillPresetIndex,rules),rules);
  if(!plan.changes.length)return false;
  p.skillPresets![p.activeSkillPresetIndex!]=plan.next;
  return true;
}

export function allocateSkillSp(
  profile:PlayerCampaignProfile,
  skillId:string,
  delta:number,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
){
  return train(profile,skillId,'sp',delta,rules);
}
export function allocateSkillTp(
  profile:PlayerCampaignProfile,
  skillId:string,
  delta:number,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
){
  return train(profile,skillId,'tp',delta,rules);
}

/** Free full SP/TP skill build reset (无限免费洗点!). Strictly isolates universal SP to active job + preset. */
export function resetActiveSkillPreset(
  profile: PlayerCampaignProfile,
  rules: WeaponRulesV36 = CURRENT_WEAPON_RULES,
): void {
  hydrateProfileDefaults(profile);
  const idx = Math.max(0, Math.min(2, profile.activeSkillPresetIndex ?? 0));
  const univBucket = profile.universalSpLevelsByJob?.[profile.jobId]?.[idx];
  resetTraining(profile.jobId, profile.skillPresets![idx], rules, univBucket);
}

export function switchSkillPreset(profile: PlayerCampaignProfile, presetIndex: number): void {
  hydrateProfileDefaults(profile);
  if(Number.isInteger(presetIndex) && presetIndex>=0 && presetIndex<=2)profile.activeSkillPresetIndex=presetIndex;
}

/** Equip a skill rune into the 9-rune socket system (3 talismans × 3 runes). */
export function equipSkillRune(
  profile: PlayerCampaignProfile,
  rune: SkillRuneInstance
): { ok: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  const runes = profile.equippedRunes!;
  if (runes.some((r) => r.id === rune.id)) return { ok: false, reason: '该符文已镶嵌' };
  if (runes.length >= 9) return { ok: false, reason: '最多镶嵌 9 枚符文 (3护石×3孔)' };
  runes.push(rune);
  return { ok: true };
}

export function unequipSkillRune(profile: PlayerCampaignProfile, runeId: string): boolean {
  hydrateProfileDefaults(profile);
  const idx = profile.equippedRunes!.findIndex((r) => r.id === runeId);
  if (idx === -1) return false;
  profile.equippedRunes!.splice(idx, 1);
  return true;
}

// Legacy saves only stored the effective level. Preserve it as a floor until
// the first registration change or successful purchase, so an old paid upgrade
// is never lost on unequip while explicit 0 stays 0.
function recalculateSwapLevel(p: PlayerCampaignProfile) {
  if (p.purchasedSwapLevel === undefined) {
    p.purchasedSwapLevel = clampSwapLevel(p.buffSwapBonusLevel ?? 0);
  } else {
    p.purchasedSwapLevel = clampSwapLevel(p.purchasedSwapLevel);
  }
  const summary = getBuffSwapSummary(p);
  p.buffSwapBonusLevel = summary.effectiveLevel;
}
export function unregisterSwapItem(p:PlayerCampaignProfile,uid:string) {
  if(!p.buffSwapRegisteredUids?.includes(uid))return;
  p.buffSwapRegisteredUids=p.buffSwapRegisteredUids.filter(id=>id!==uid);
  recalculateSwapLevel(p);
}

/** Register/unregister owned equipment into the Buff-Swap UI book (derives real buffSwapBonusLevel!). */
export function toggleBuffSwapRegisteredGear(
  profile: PlayerCampaignProfile,
  gearUid: string
): {
  registered: boolean;
  newBonusLevel: number;
  purchasedLevel: number;
  registeredCount: number;
  effectiveLevel: number;
} {
  hydrateProfileDefaults(profile);
  const list = profile.buffSwapRegisteredUids!;
  const idx = list.indexOf(gearUid);
  if (idx !== -1) {
    list.splice(idx, 1);
  } else if (list.length < 10 && profile.inventory.some(g=>g.uid===gearUid)) {
    list.push(gearUid);
  }
  recalculateSwapLevel(profile);
  const summary = getBuffSwapSummary(profile);
  return {
    registered: list.includes(gearUid),
    newBonusLevel: summary.effectiveLevel,
    purchasedLevel: summary.purchasedLevel,
    registeredCount: summary.registeredCount,
    effectiveLevel: summary.effectiveLevel,
  };
}
