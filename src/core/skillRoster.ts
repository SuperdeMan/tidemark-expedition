// src/core/skillRoster.ts — V36 immutable skill catalog projection & extension contract (weaponRules >= 36)
import { loadValidatedGameData } from './gameData';
import { loadM1CampaignData, type M1CampaignData } from './m1Data';
import type { PlayableJobId } from './progression';
import type { SimulationConfigData } from './simulation';
import type { AirCastSpec, SecondaryTriggerSpec } from './skillPrimitives';
import {
  CURRENT_WEAPON_RULES,
  type ClassId,
  type ClassSkillPack,
  type CommandToken,
  type SkillAirCastMeta,
  type SkillDefinition,
  type SkillSecondaryTriggerMeta,
  type WeaponRules,
} from './types';
import { resolveVoyagePackForRules } from './voyages';
import { V36_EXORCIST_NAMES } from './v36Combat';
import { isStudioTimeline } from './hitboxStudio';

export type WeaponRulesV36 = WeaponRules | 36;
export type HotbarSlotKey = 'A' | 'S' | 'D' | 'F' | 'G' | 'H' | 'Q' | 'W' | 'E' | 'R' | 'T' | 'Y';
export type SkillOriginKind = 'core14' | 'v36_active' | 'steal' | 'universal' | 'passive';

export interface SkillDefinitionV36Meta {
  /** Minimum effective combat rules version; omitted defaults to 1 (core14). Invisible when rules < minWeaponRules. */
  minWeaponRules?: number;
  /** Skill origin classification (defaults to 'core14'). */
  skillOrigin?: SkillOriginKind;
  /** V36 initial hotbar placement hint: 0=Page A, 1=Page B, 'manual_only'=off-bar manual cast. */
  defaultHotbarPage?: 0 | 1 | 'manual_only';
  /** Recommended physical slot key (used only for initial default layout construction). */
  defaultHotbarSlot?: HotbarSlotKey;
  /** Whether this skill is allowed on a hotbar slot (false for passives, basic X, basic Z). */
  assignableToHotbar?: boolean;
  /** Parent behavior/primitive mapping ID (lets T3 Voyage preserve voy_<id>_<slot> persistent IDs). */
  behaviorTemplateId?: string;
  /** Optional aerial cast eligibility metadata. */
  airCast?: AirCastSpec | SkillAirCastMeta;
  /** Optional secondary trigger follow-up metadata. */
  secondaryTrigger?: SecondaryTriggerSpec | SkillSecondaryTriggerMeta;
}

export type SkillDefinitionV36 = SkillDefinition & SkillDefinitionV36Meta;

/** Standalone V36 skill pack extension: stored in data/skills/v36-extensions/*.json, never mutates historical 14-slot JSON. */
export interface SkillPackExtension {
  classId: ClassId | 'slayer_novice';
  minWeaponRules: 36;
  extraSkills: SkillDefinitionV36[];
}

export interface UniversalSkillCatalogEntry {
  readonly skillId: string;
  readonly name: string;
  readonly category: 'passive' | 'active_buff' | 'active_basic';
  readonly unlockLevel: number;
  readonly spCostPerLevel: number;
  readonly maxLevel: number;
  readonly freeBaseLevel: 0 | 1;
  readonly assignableToHotbar: boolean;
  readonly defaultCommand?: readonly CommandToken[];
  readonly cooldownSec?: number;
  readonly legacyLockAliases?: readonly string[];
  readonly summary: string;
}

/** V36 universal skill pool definitions (persisted isolated per jobId + presetIndex in universalSpLevelsByJob). */
export const UNIVERSAL_SKILL_CATALOG_V36: readonly UniversalSkillCatalogEntry[] = Object.freeze([
  {
    skillId: 'univ_phys_crit',
    name: '物理暴击',
    category: 'passive',
    unlockLevel: 1,
    spCostPerLevel: 20,
    maxLevel: 10,
    freeBaseLevel: 0,
    assignableToHotbar: false,
    summary: '物理暴击率 +1.0%/级（满级 +10%）',
  },
  {
    skillId: 'univ_mag_crit',
    name: '魔法暴击',
    category: 'passive',
    unlockLevel: 1,
    spCostPerLevel: 20,
    maxLevel: 10,
    freeBaseLevel: 0,
    assignableToHotbar: false,
    summary: '魔法暴击率 +1.0%/级（满级 +10%）',
  },
  {
    skillId: 'univ_phys_back_crit',
    name: '物理背击',
    category: 'passive',
    unlockLevel: 1,
    spCostPerLevel: 20,
    maxLevel: 10,
    freeBaseLevel: 0,
    assignableToHotbar: false,
    summary: '背击物理暴击率 +1.5%/级，背击增伤 +0.5%/级',
  },
  {
    skillId: 'univ_mag_back_crit',
    name: '魔法背击',
    category: 'passive',
    unlockLevel: 1,
    spCostPerLevel: 20,
    maxLevel: 10,
    freeBaseLevel: 0,
    assignableToHotbar: false,
    summary: '背击魔法暴击率 +1.5%/级，背击增伤 +0.5%/级',
  },
  {
    skillId: 'univ_indomitable_spirit',
    name: '不屈意志',
    category: 'active_buff',
    unlockLevel: 1,
    spCostPerLevel: 25,
    maxLevel: 10,
    freeBaseLevel: 0,
    assignableToHotbar: true,
    defaultCommand: ['Forward', 'Down', 'Space'],
    cooldownSec: 40,
    summary: '持续 30+3×Lv 秒，CD 40s，施法与蓄力期间获得防打断霸体',
  },
  {
    skillId: 'univ_ancient_memory',
    name: '远古记忆',
    category: 'active_buff',
    unlockLevel: 1,
    spCostPerLevel: 25,
    maxLevel: 10,
    freeBaseLevel: 0,
    assignableToHotbar: true,
    defaultCommand: ['Back', 'Down', 'Space'],
    cooldownSec: 40,
    summary: '持续 20s，CD 40s，智力 +15/级（满级 +150）',
  },
  {
    skillId: 'univ_leap',
    name: '跃翔',
    category: 'active_buff',
    unlockLevel: 1,
    spCostPerLevel: 15,
    maxLevel: 10,
    freeBaseLevel: 1,
    assignableToHotbar: true,
    defaultCommand: ['Down', 'Up', 'Space'],
    cooldownSec: 40,
    legacyLockAliases: ['universal_leap'],
    summary: 'Lv.1 持续 20s / CD 40s，每级 +1s 持续并缩减冷却至 24s',
  },
  {
    skillId: 'univ_quick_rebound',
    name: '受身蹲伏',
    category: 'active_basic',
    unlockLevel: 1,
    spCostPerLevel: 0,
    maxLevel: 1,
    freeBaseLevel: 1,
    assignableToHotbar: false,
    cooldownSec: 6,
    summary: '倒地按跳跃键无敌蹲伏（刷图 6s / 天梯 10s CD）',
  },
  {
    skillId: 'univ_guard',
    name: '通用格挡',
    category: 'active_basic',
    unlockLevel: 1,
    spCostPerLevel: 15,
    maxLevel: 5,
    freeBaseLevel: 1,
    assignableToHotbar: false,
    summary: '后方向+Space 格挡减伤 70%→85%，精准招架反击增伤 +4%/级',
  },
]);

export const UNIVERSAL_SKILL_BY_ID: ReadonlyMap<string, UniversalSkillCatalogEntry> = new Map(
  UNIVERSAL_SKILL_CATALOG_V36.map((e) => [e.skillId, e]),
);

export function getUniversalSkillEntry(skillId: string): UniversalSkillCatalogEntry | undefined {
  return UNIVERSAL_SKILL_BY_ID.get(skillId === 'universal_leap' ? 'univ_leap' : skillId);
}

/** Executable SkillDefinitionV36 descriptors for active universal skills in V36 manual/hotbar resolution. */
export const UNIVERSAL_ACTIVE_SKILLS_V36: readonly SkillDefinitionV36[] = Object.freeze([
  {
    id: 'univ_leap',
    canonicalRefId: 'univ_leap_v36',
    referenceUse: 'original',
    name: '跃翔',
    slotKey: 'Space',
    unlockLevel: 1,
    spCost: 15,
    cubeCost: 0,
    mpCostBase: 18,
    cooldownSec: 40,
    command: ['Down', 'Up', 'Space'],
    scalingMode: 'fixed',
    isBasicTraining: false,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: null,
    isGrab: false,
    minWeaponRules: 36,
    skillOrigin: 'universal',
    defaultHotbarPage: 'manual_only',
    assignableToHotbar: true,
    buffEffect: {
      id: 'buff_univ_leap',
      name: '跃翔',
      durationSec: 20,
    },
    timeline: {
      totalTicks: 10,
      superArmorTicks: null,
      invulnTicks: null,
      dashVelocityX: 0,
      hits: [],
    },
  },
  {
    id: 'univ_indomitable_spirit',
    canonicalRefId: 'univ_indomitable_spirit_v36',
    referenceUse: 'original',
    name: '不屈意志',
    slotKey: 'Space',
    unlockLevel: 1,
    spCost: 25,
    cubeCost: 0,
    mpCostBase: 32,
    cooldownSec: 40,
    command: ['Forward', 'Down', 'Space'],
    scalingMode: 'cast_speed',
    isBasicTraining: false,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: null,
    isGrab: false,
    minWeaponRules: 36,
    skillOrigin: 'universal',
    defaultHotbarPage: 'manual_only',
    assignableToHotbar: true,
    buffEffect: {
      id: 'buff_univ_indomitable_spirit',
      name: '不屈意志',
      durationSec: 33,
    },
    timeline: {
      totalTicks: 12,
      superArmorTicks: [0, 12],
      invulnTicks: null,
      dashVelocityX: 0,
      hits: [],
    },
  },
  {
    id: 'univ_ancient_memory',
    canonicalRefId: 'univ_ancient_memory_v36',
    referenceUse: 'original',
    name: '远古记忆',
    slotKey: 'Space',
    unlockLevel: 1,
    spCost: 25,
    cubeCost: 0,
    mpCostBase: 36,
    cooldownSec: 40,
    command: ['Back', 'Down', 'Space'],
    scalingMode: 'cast_speed',
    isBasicTraining: false,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: null,
    isGrab: false,
    minWeaponRules: 36,
    skillOrigin: 'universal',
    defaultHotbarPage: 'manual_only',
    assignableToHotbar: true,
    buffEffect: {
      id: 'buff_univ_ancient_memory',
      name: '远古记忆',
      durationSec: 20,
      intBonus: 150,
    },
    timeline: {
      totalTicks: 12,
      superArmorTicks: null,
      invulnTicks: null,
      dashVelocityX: 0,
      hits: [],
    },
  },
]);

export function isSkillAssignableToHotbar(skill: SkillDefinitionV36): boolean {
  if (skill.assignableToHotbar === false) return false;
  if (skill.skillOrigin === 'passive') return false;
  if (skill.slotKey === 'X' || skill.slotKey === 'Z') return false;
  return true;
}

interface ProjectionCacheEntry {
  baseSnapshot: readonly SkillDefinition[];
  extSnapshot: readonly SkillDefinitionV36[];
  projected: readonly SkillDefinitionV36[];
}

const EMPTY_EXT: readonly SkillDefinitionV36[] = Object.freeze([]);
const projectionCacheByBase = new WeakMap<
  readonly SkillDefinition[],
  WeakMap<readonly SkillDefinitionV36[], Map<number, ProjectionCacheEntry>>
>();

function readCachedProjection(
  baseList: readonly SkillDefinition[],
  extensions: readonly SkillDefinitionV36[],
  rules: number,
): readonly SkillDefinitionV36[] | undefined {
  const byExt = projectionCacheByBase.get(baseList);
  const byRules = byExt?.get(extensions);
  const entry = byRules?.get(rules);
  if (
    entry &&
    entry.baseSnapshot.length === baseList.length &&
    entry.baseSnapshot.every((s, i) => s === baseList[i]) &&
    entry.extSnapshot.length === extensions.length &&
    entry.extSnapshot.every((s, i) => s === extensions[i])
  ) {
    return entry.projected;
  }
  return undefined;
}

function writeCachedProjection(
  baseList: readonly SkillDefinition[],
  extensions: readonly SkillDefinitionV36[],
  rules: number,
  projected: readonly SkillDefinitionV36[],
): void {
  let byExt = projectionCacheByBase.get(baseList);
  if (!byExt) {
    byExt = new WeakMap();
    projectionCacheByBase.set(baseList, byExt);
  }
  let byRules = byExt.get(extensions);
  if (!byRules) {
    byRules = new Map();
    byExt.set(extensions, byRules);
  }
  byRules.set(rules, {
    baseSnapshot: [...baseList],
    extSnapshot: [...extensions],
    projected,
  });
}

const basicTrainingAttacks = new Set([
  'asura_x','soul_bender_x','nen_master_x','brawler_x','grappler_x','launcher_x',
  'mechanic_x','spitfire_x','summoner_x','battle_mage_x','witch_x','crusader_x','exorcist_x',
  'avenger_x','sm_x','vag_x','ds_x','rog_x','kun_x','dk_x','van_x','ek_x'
]);

/**
 * Immutable rule-versioned projection over a ClassSkillPack's historical skills.
 * Supports both legacy 2-arg `(pack, rules?)` and WS-1 3-arg `(pack, extensions, rules)` signatures.
 * Strictly returns the read-only historical 14-slot array for `rules <= 35` without mutating `pack.skills`.
 */
export function projectClassSkillsForRules(
  pack: ClassSkillPack,
  rules?: number,
): readonly SkillDefinitionV36[];
export function projectClassSkillsForRules(
  pack: ClassSkillPack,
  extensions: readonly SkillDefinitionV36[],
  rules: WeaponRulesV36,
): readonly SkillDefinitionV36[];
export function projectClassSkillsForRules(
  pack: ClassSkillPack,
  extensionsOrRules?: readonly SkillDefinitionV36[] | number,
  explicitRules?: WeaponRulesV36,
): readonly SkillDefinitionV36[] {
  const hasExplicitExtensions = Array.isArray(extensionsOrRules);
  const extensions: readonly SkillDefinitionV36[] = hasExplicitExtensions
    ? extensionsOrRules
    : EMPTY_EXT;
  const rules: number = hasExplicitExtensions
    ? (explicitRules ?? CURRENT_WEAPON_RULES)
    : typeof extensionsOrRules === 'number'
      ? extensionsOrRules
      : CURRENT_WEAPON_RULES;

  // Historical pack.skills is permanently read-only; rules <= 35 strictly returns historical 14-slot projection.
  if (rules <= 35) {
    return pack.skills as readonly SkillDefinitionV36[];
  }

  const effectivePack = resolveVoyagePackForRules(pack, rules);
  const rawBaseList = effectivePack.skills as readonly SkillDefinitionV36[];
  // Legacy 2-arg projection without explicit extensions preserves the 14-slot historical contract across all 71 jobs;
  // 3-arg projection (with extensions, used by getVisibleSkillCatalog) exposes APPEND v36_active skills too.
  const baseList = hasExplicitExtensions
    ? rawBaseList
    : rawBaseList.filter((s) => (s.skillOrigin ?? 'core14') === 'core14');
  const cached = readCachedProjection(baseList, extensions, rules);
  if (cached) return cached;

  const extra = extensions.filter((s) => (s.minWeaponRules ?? 36) <= rules);
  let merged: readonly SkillDefinitionV36[];
  if (extra.length > 0) {
    const seen = new Set(baseList.map((s) => s.id));
    const uniqueExtra: SkillDefinitionV36[] = [];
    for (const item of extra) {
      if (seen.has(item.id)) {
        throw new Error(`Duplicate V36 extension skill id "${item.id}" in class "${pack.classId}"`);
      }
      seen.add(item.id);
      uniqueExtra.push(item);
    }
    merged = Object.freeze([...baseList, ...uniqueExtra]);
  } else {
    merged = baseList;
  }

  if (rules>=36 && (pack.classId==='exorcist'||merged.some(s=>s.slotKey==='X' && basicTrainingAttacks.has(s.id)))) {
    merged=Object.freeze(merged.map(s=>{
      if(isStudioTimeline(s))return s;
      if(s.slotKey==='X' && basicTrainingAttacks.has(s.id))return {...s,name:'普通攻击'};
      if(!Object.hasOwn(V36_EXORCIST_NAMES,s.id))return s;
      return {...s,name:V36_EXORCIST_NAMES[s.id as keyof typeof V36_EXORCIST_NAMES],
        ...(s.id==='exorcist_w'?{canonicalRefId:'local:exorcist_w'}:{})};
    }));
  }
  writeCachedProjection(baseList, extensions, rules, merged);
  return merged;
}

export type VisibleSkillCatalogLookup = (
  jobId: PlayableJobId,
  rules: WeaponRulesV36,
) => readonly SkillDefinitionV36[];

export interface VisibleSkillCatalogOptions {
  readonly coreData?: SimulationConfigData;
  readonly m1Data?: M1CampaignData;
  readonly extraExtensions?: readonly SkillDefinitionV36[];
}

/**
 * Single authoritative read-only skill catalog entry for all 71 jobs + slayer_novice.
 * Never mutates shared `coreData.classPacks[id].skills` or `m1Data.novicePack.skills`.
 */
export function getVisibleSkillCatalog(
  jobId: PlayableJobId,
  rules: WeaponRulesV36 = CURRENT_WEAPON_RULES,
  opts?: VisibleSkillCatalogOptions,
): readonly SkillDefinitionV36[] {
  if (jobId === 'slayer_novice') {
    const world = opts?.m1Data ?? loadM1CampaignData();
    const baseList = world.novicePack.skills as readonly SkillDefinitionV36[];
    if (rules <= 35) {
      return baseList;
    }
    const configured = world.v36NoviceExtensions ?? EMPTY_EXT;
    const extra = opts?.extraExtensions?.length
      ? [...configured, ...opts.extraExtensions]
      : configured;
    const cached = readCachedProjection(baseList, extra, rules);
    if (cached) return cached;
    const visibleExtra = extra.filter((s) => (s.minWeaponRules ?? 36) <= rules);
    let merged: readonly SkillDefinitionV36[];
    if (visibleExtra.length > 0) {
      const seen = new Set(baseList.map((s) => s.id));
      const uniqueExtra: SkillDefinitionV36[] = [];
      for (const item of visibleExtra) {
        if (seen.has(item.id)) {
          throw new Error(`Duplicate V36 novice extension skill id "${item.id}"`);
        }
        seen.add(item.id);
        uniqueExtra.push(item);
      }
      merged = Object.freeze([...baseList, ...uniqueExtra]);
    } else {
      merged = baseList;
    }
    writeCachedProjection(baseList, extra, rules, merged);
    return merged;
  }

  const core = opts?.coreData ?? loadValidatedGameData();
  const pack = core.classPacks[jobId];
  if (!pack) {
    throw new Error(`Unknown playable jobId in getVisibleSkillCatalog: ${String(jobId)}`);
  }
  const configured = core.v36SkillExtensions?.[jobId] ?? EMPTY_EXT;
  const extensions = opts?.extraExtensions?.length
    ? [...configured, ...opts.extraExtensions]
    : configured;
  return projectClassSkillsForRules(pack, extensions, rules);
}
