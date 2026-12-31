import type {ClearMaterials} from './clearMaterials';
import type {ChallengeStage} from './challengePressure';
import {antonRecipes,newAntonGear} from './antonEquipment';
import {newEpicPieces} from './epicSets';
import {classEpics,elementalEpics} from './abyssWeapons';
import {wishWeapons} from './wishWeapons';
import { ABYSS_ESCORTS } from './abyss';
import { withSideRoute, type TrailReward } from './sideRoutes';
import {withCommander} from './campaignCaptains';
import { expandCampaign, reviseRoute, type Patrol } from './campaignRoutes';
import rawNoviceSkills from '@data/skills/slayer_novice.json';
import rawNoviceV36Ext from '@data/skills/v36-extensions/slayer-novice.json';
import rawGrandFloresMonsters from '@data/monsters/grand-flores-monsters.json';
import rawClassicMonsters from '@data/monsters/frontier-monsters.json';
import rawAct2Monsters from '@data/monsters/act2-celestial-monsters.json';
import rawAntonMonsters from '@data/monsters/anton-raid-monsters.json';
import rawGrandFloresDungeons from '@data/dungeons/grand-flores.json';
import rawClassicDungeons from '@data/dungeons/frontier.json';
import rawAct2Dungeons from '@data/dungeons/act2-celestial.json';
import rawAntonDungeons from '@data/dungeons/anton-raid.json';
import rawM1Loot from '@data/items/m1-loot-pool.json';
import rawM2Loot from '@data/items/m2-classic-loot.json';
import rawM3Loot from '@data/items/m3-endgame-loot.json';
import rawM4Loot from '@data/items/m4-anton-loot.json';
import rawM5Loot from '@data/items/m5-expansion-loot.json';
import workshopWeapons from '@data/weapons/workshop-weapons.json';
import { dawnWeapons, fieldWeapons, forestWeapons, startingWeapons, workshopStock } from './harborWorkshop';
import { fieldOutfits, gearSlot, honorGear } from './expeditionGear';
import { relicWeapons, toGear } from './relics';
import { assignGearSources } from './gearSources';
import { classBuilds } from './classBuilds';
import slayerCatalog from '@data/weapons/slayer-weapons.json';
import classCatalog from '@data/weapons/classic-class-weapons.json';
import { validateSkillPackExtension, validateWeaponCatalog } from './schema';
import type {
  AncientCraftRecipe,
  AntonCraftRecipe,
  ChronicleSetDef,
  CpTalismanDef,
  GearTemplate,
  MonsterCardDef,
  SupportDollDef,
  TavernMealDef,
} from './progression';
import type { ElementType, RaceTag, SkillDefinition, StatusType } from './types';

export type DoorDirection = 'north' | 'south' | 'east' | 'west';
export type FairyType = 'fire_atk' | 'ice_cd' | 'wind_speed' | 'heal_holy';

export interface DungeonRoomDef {
  coord: string;
  type: 'entry' | 'normal' | 'fairy_shrine' | 'boss';
  doors: DoorDirection[];
  spawns: string[]; // format: "monster_id:count"
  fairyType?: FairyType;
  side?: {name:string; reward:TrailReward};
  patrol?: Patrol;
}

export interface OtherversePuzzleObjective {
  name: string;
  switches: Array<{ id: string; x: number; y: number; label: string }>;
  resetWheel: { x: number; y: number; label: string };
  windowSec: number;
}

export interface DungeonDefinition {
  id: string;
  region: string;
  regionCn: string;
  name: string;
  recommendedLevel: [number, number];
  firstClearExp: number;
  repeatExp: number;
  goldReward: number;
  theme: string;
  unlockAfter: string | null;
  milestoneTag: string | null;
  featuredDrops: string[];
  clearMaterials?:ClearMaterials;
  bossId: string;
  puzzleObjective?: OtherversePuzzleObjective;
  rooms: DungeonRoomDef[];
  /** Fixed one-room challenge, reconstructed from the saved floor or rank. */
  challenge?: ChallengeStage;
  /** Entry, boss and encounter coordinates are shared. V29 and earlier retain their own exits. */
  legacyRooms?: DungeonRoomDef[];
  /** Unmodified V30 data for in-flight saves, never serialized into a profile. */
  v30?:{ rooms:DungeonRoomDef[]; bossId:string };
  endTier?: RegionalMonsterDef['tier'];
}

export type MonsterAiStyle =
  | 'melee_low_sweep'
  | 'heavy_charge'
  | 'fast_pounce'
  | 'zombie_bite'
  | 'lightning_caller'
  | 'frost_mage'
  | 'tau_king_boss'
  | 'binoche_boss'
  | 'zombie_king_boss'
  | 'sieghart_boss'
  | 'lotus_apostle_boss'
  | 'headless_knight_boss'
  | 'shadow_kage_boss'
  | 'skasa_dragon_boss'
  | 'guardian_reflect_elite'
  | 'borodin_king_boss'
  | 'mecha_tau_boss'
  | 'nugol_worm_boss'
  | 'delezie_phantom_boss'
  | 'anton_tog_boss'
  | 'anton_agnes_boss'
  | 'anton_egene_boss'
  | 'anton_mateka_boss'
  | 'anton_heart_boss'
  | 'soldoros_f100_boss'
  | 'arena_mirror_apc';

export interface RegionalMonsterDef {
  id: string;
  name: string;
  shortName: string;
  tier: 'normal' | 'elite' | 'boss';
  race: RaceTag;
  hpBars: number;
  hpMult: number;
  atkMult: number;
  defenseBase: number;
  hitRecovery: number;
  weight: number;
  anchored: boolean;
  toughnessMax: number;
  elemResist: Record<ElementType, number>;
  statusResist?: number;
  statusResistByType?: Partial<Record<StatusType, number>>;
  hurtboxHalfW: number;
  hurtboxHalfY: number;
  hurtboxHeight: number;
  moveSpeedX: number;
  moveSpeedY: number;
  palette: string;
  aiStyle: MonsterAiStyle;
  signatureMoveLabel: string;
}

export interface NoviceSkillPack {
  classId: 'slayer_novice';
  classNameCn: string;
  armorMastery: 'light';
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

export interface CampaignRegionMeta {
  id: string;
  act: 1 | 2;
  labelCn: string;
  levelRange: string;
}

export const ACT1_REGIONS: CampaignRegionMeta[] = [
  { id: 'lorien', act: 1, labelCn: '松灯林', levelRange: 'Lv.1~4' },
  { id: 'grand_flores', act: 1, labelCn: '苍荫林海', levelRange: 'Lv.4~18' },
  { id: 'sky_tower', act: 1, labelCn: '云阶之城', levelRange: 'Lv.18~30' },
  { id: 'behemoth', act: 1, labelCn: '云海巨鲸', levelRange: 'Lv.29~42' },
  { id: 'underfoot', act: 1, labelCn: '幽石城', levelRange: 'Lv.41~51' },
  { id: 'mount_thunderime', act: 1, labelCn: '长冬雪岭', levelRange: 'Lv.49~56' },
  { id: 'north_myre', act: 1, labelCn: '北沼旧城', levelRange: 'Lv.54~60' },
  { id: 'ancient_arad', act: 1, labelCn: '远古三遗址', levelRange: 'Lv.50~60' },
];

export const ACT2_REGIONS: CampaignRegionMeta[] = [
  { id: 'ghent', act: 2, labelCn: '云上界·岚京', levelRange: 'Lv.60~68' },
  { id: 'oceanic_express', act: 2, labelCn: '跨海铁道', levelRange: 'Lv.68~75' },
  { id: 'time_gate', act: 2, labelCn: '时隙之门', levelRange: 'Lv.75~80' },
  { id: 'power_station', act: 2, labelCn: '熔湾电站群', levelRange: 'Lv.80~85' },
  { id: 'true_ancient', act: 2, labelCn: '古迹深层', levelRange: 'Lv.78~85' },
  { id: 'otherverse', act: 2, labelCn: '裂隙六境', levelRange: 'Lv.70~85' },
  { id: 'anton_raid', act: 2, labelCn: '烬背攻坚', levelRange: 'Lv.85使徒' },
];

export const ALL_CAMPAIGN_REGIONS: CampaignRegionMeta[] = [...ACT1_REGIONS, ...ACT2_REGIONS];

export interface M1CampaignData {
  novicePack: NoviceSkillPack;
  /** V36 (WS-1 P1-2): Standalone read-only novice extension skills (never mutates novicePack.skills). */
  v36NoviceExtensions?: readonly import('./skillRoster').SkillDefinitionV36[];
  monsters: RegionalMonsterDef[];
  monsterById: Record<string, RegionalMonsterDef>;
  dungeons: DungeonDefinition[];
  dungeonById: Record<string, DungeonDefinition>;
  gearPool: GearTemplate[];
  epicPool: GearTemplate[];
  monsterCards: MonsterCardDef[];
  cardById: Record<string, MonsterCardDef>;
  tavernMeals: TavernMealDef[];
  mealById: Record<string, TavernMealDef>;
  ancientRecipes: AncientCraftRecipe[];
  antonRecipes: AntonCraftRecipe[];
  chronicleSets: ChronicleSetDef[];
  chronicleById: Record<string, ChronicleSetDef>;
  cpTalismans: CpTalismanDef[];
  talismanById: Record<string, CpTalismanDef>;
  supportDolls: SupportDollDef[];
  dollById: Record<string, SupportDollDef>;
}

let cachedM1: M1CampaignData | null = null;

function normalizeLaunch(skills: unknown[]): SkillDefinition[] {
  return (skills as Array<Record<string, unknown>>).map((s) => {
    const tl = s.timeline as Record<string, unknown>;
    const hits = (tl.hits as Array<Record<string, unknown>>).map((h) => {
      const l = h.launch as Record<string, number>;
      return {
        ...h,
        launch: 'x' in l ? l : { x: l.vx ?? 0, y: l.vy ?? 0, z: l.vz ?? 0 },
      };
    });
    return {
      ...s,
      timeline: { ...tl, hits },
    } as unknown as SkillDefinition;
  });
}

export function loadM1CampaignData(): M1CampaignData {
  if (cachedM1) return cachedM1;

  const noviceRaw = rawNoviceSkills as unknown as NoviceSkillPack;
  const novicePack: NoviceSkillPack = {
    ...noviceRaw,
    skills: normalizeLaunch(noviceRaw.skills as unknown[]),
  };

  const monsters = [
    ...(rawGrandFloresMonsters as { monsters: RegionalMonsterDef[] }).monsters,
    ...(rawClassicMonsters as { monsters: RegionalMonsterDef[] }).monsters,
    ...(rawAct2Monsters as { monsters: RegionalMonsterDef[] }).monsters,
    ...(rawAntonMonsters as { monsters: RegionalMonsterDef[] }).monsters,
  ];
  // Keep the original duelist's combat parameters. Give each escort its own
  // identity for names, attack feedback and defeat animation, even after a resume.
  const duelist = monsters.find(m => m.id === 'apc_arena_duelist')!;
  for (const { id, shortName, signatureMoveLabel } of ABYSS_ESCORTS) {
    monsters.push({ ...duelist, id, shortName, name: '深渊援军 · ' + shortName, signatureMoveLabel });
  }
  const monsterById: Record<string, RegionalMonsterDef> = {};
  for (const m of monsters) monsterById[m.id] = m;
  // F09: Dedicated martial challenger for the Lv.35 Albert Steal Skill trial (registered in monsterById
  // so regional monster art catalog stays strictly 69 while trial boss is distinct from Lorien Tau Beast!).
  monsterById['boss_albert_bernstein'] = {
    ...duelist,
    id: 'boss_albert_bernstein',
    shortName: '洛奇',
    name: '岑岳武道馆 · 洛奇',
    signatureMoveLabel: '武道连环 · 偷师斩击',
    hpMult: Math.max(1, +(duelist.hpMult * 0.65).toFixed(2)),
    atkMult: Math.max(0.6, +(duelist.atkMult * 0.72).toFixed(2)),
  };

  const dungeons = [
    ...(rawGrandFloresDungeons as { dungeons: DungeonDefinition[] }).dungeons,
    ...(rawClassicDungeons as { dungeons: DungeonDefinition[] }).dungeons,
    ...(rawAct2Dungeons as { dungeons: DungeonDefinition[] }).dungeons,
    ...(rawAntonDungeons as { dungeons: DungeonDefinition[] }).dungeons,
  ].map(withSideRoute).map(expandCampaign).map(v30=>{
    const stage=withCommander(reviseRoute(v30),monsterById);
    return {...stage,endTier:monsterById[stage.bossId]?.tier};
  });
  const dungeonById: Record<string, DungeonDefinition> = {};
  for (const d of dungeons) dungeonById[d.id] = d;

  const lootM1 = rawM1Loot as {
    gearPool: GearTemplate[];
    monsterCards: MonsterCardDef[];
    tavernMeals: TavernMealDef[];
  };
  const lootM2 = rawM2Loot as {
    gearPool: GearTemplate[];
    monsterCards: MonsterCardDef[];
    ancientRecipes: AncientCraftRecipe[];
  };
  const lootM3 = rawM3Loot as {
    gearPool: GearTemplate[];
    monsterCards: MonsterCardDef[];
    chronicleSets: ChronicleSetDef[];
    cpTalismans: CpTalismanDef[];
    supportDolls: SupportDollDef[];
    trueAncientRecipes: AncientCraftRecipe[];
  };
  const lootM4 = rawM4Loot as {
    gearPool: GearTemplate[];
    monsterCards: MonsterCardDef[];
    antonRecipes: AntonCraftRecipe[];
  };
  const lootM5 = rawM5Loot as {
    gearPool: GearTemplate[];
  };

  const regionalRecipes = [...lootM2.ancientRecipes, ...lootM3.trueAncientRecipes];
  const gearPool = assignGearSources([
    ...lootM1.gearPool,
    ...lootM2.gearPool,
    ...lootM3.gearPool,
    ...lootM4.gearPool,
    ...lootM5.gearPool,
    ...validateWeaponCatalog({
      weapons: [
        ...workshopWeapons.weapons,
        ...slayerCatalog.weapons.filter((w) => w.weaponSubType === 'bludgeon'),
        ...classCatalog.weapons.filter(
          (w) => w.weaponSubType === 'auto_gun' || w.weaponSubType === 'gauntlet',
        ),
      ],
      accessories: [],
    }).weapons.map(toGear),
    ...workshopStock,
    ...relicWeapons.map(toGear),
    ...honorGear,
    ...newEpicPieces,
    ...newAntonGear,
    ...startingWeapons,
    ...fieldOutfits,
    ...forestWeapons,
    ...fieldWeapons,
    ...dawnWeapons,
    ...classEpics,
    ...elementalEpics,
    ...wishWeapons,
  ], regionalRecipes, antonRecipes).map(g=>({...g,subSlot:gearSlot(g)}));
  const epicPool = gearPool.filter((g) => g.rarity === 'epic');
  const monsterCards = [
    ...lootM1.monsterCards,
    ...lootM2.monsterCards,
    ...lootM3.monsterCards,
    ...lootM4.monsterCards,
  ];

  const cardById: Record<string, MonsterCardDef> = {};
  for (const c of monsterCards) cardById[c.id] = c;

  const mealById: Record<string, TavernMealDef> = {};
  for (const m of lootM1.tavernMeals) mealById[m.id] = m;

  const specialized=classBuilds();
  const chronicleSets=[...lootM3.chronicleSets,...specialized.sets];
  const cpTalismans=[...lootM3.cpTalismans,...specialized.talismans];
  const chronicleById: Record<string, ChronicleSetDef> = {};
  for (const cs of chronicleSets) chronicleById[cs.id] = cs;

  const talismanById: Record<string, CpTalismanDef> = {};
  for (const t of cpTalismans) talismanById[t.id] = t;

  const dollById: Record<string, SupportDollDef> = {};
  for (const d of lootM3.supportDolls) dollById[d.id] = d;

  // P1-15 Startup Structural & Foreign-Key Validation for ALL 84 Campaign Dungeons, Spawns, Cards & Recipes!
  const gearById = new Set(gearPool.map((g) => g.id));
  for (const d of dungeons) {
    if (!monsterById[d.bossId]) {
      throw new Error(`Campaign FK error: dungeon "${d.id}" references missing bossId "${d.bossId}"`);
    }
    if (!Array.isArray(d.rooms) || d.rooms.length === 0) {
      throw new Error(`Campaign schema error: dungeon "${d.id}" has no rooms`);
    }
    for (const room of d.rooms) {
      for (const sp of [...room.spawns, ...(room.patrol?.reinforcements ?? [])]) {
        const [mid, countStr] = sp.split(':');
        const cnt = Number(countStr);
        if (!monsterById[mid]) {
          throw new Error(
            `Campaign FK error: dungeon "${d.id}" room "${room.coord}" references missing monsterId "${mid}"`
          );
        }
        if (!Number.isInteger(cnt) || cnt <= 0) {
          throw new Error(
            `Campaign schema error: dungeon "${d.id}" room "${room.coord}" has invalid spawn count "${sp}"`
          );
        }
      }
    }
  }
  for (const rec of regionalRecipes) {
    if (!dungeonById[rec.sourceDungeonId]) throw new Error('Unknown recipe source dungeon: ' + rec.sourceDungeonId);
    if (!gearById.has(rec.targetGearId)) {
      throw new Error(`Campaign FK error: ancient recipe "${rec.id}" references missing gear "${rec.targetGearId}"`);
    }
  }
  for (const rec of antonRecipes) {
    if (!gearById.has(rec.targetGearId)) {
      throw new Error(`Campaign FK error: anton recipe "${rec.id}" references missing gear "${rec.targetGearId}"`);
    }
  }

  const noviceV36Ext = validateSkillPackExtension(rawNoviceV36Ext);
  if (noviceV36Ext.classId !== 'slayer_novice') {
    throw new Error(`Expected slayer_novice V36 extension, got "${noviceV36Ext.classId}"`);
  }

  cachedM1 = {
    novicePack,
    v36NoviceExtensions: Object.freeze(noviceV36Ext.extraSkills),
    monsters,
    monsterById,
    dungeons,
    dungeonById,
    gearPool,
    epicPool,
    monsterCards,
    cardById,
    tavernMeals: lootM1.tavernMeals,
    mealById,
    ancientRecipes: regionalRecipes,
    antonRecipes,
    chronicleSets,
    chronicleById,
    cpTalismans,
    talismanById,
    supportDolls: lootM3.supportDolls,
    dollById,
  };
  return cachedM1;
}

/** Resolve neighbor coordinate from a door direction ("x_y" -> next "x_y"). */
export function resolveNeighborCoord(coord: string, dir: DoorDirection): string {
  const [cx, cy] = coord.split('_').map(Number);
  if (dir === 'east') return `${cx + 1}_${cy}`;
  if (dir === 'west') return `${cx - 1}_${cy}`;
  if (dir === 'north') return `${cx}_${cy - 1}`;
  return `${cx}_${cy + 1}`;
}
