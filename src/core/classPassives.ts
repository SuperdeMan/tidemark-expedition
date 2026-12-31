import { caption } from './displayNames';
// src/core/classPassives.ts — WS-4 §4 All-28 Base-Class Mechanic Passive Tree, Weapon Mastery Branches & 3A Skill Upgrades (weaponRules >= 36)
// Retires hardcoded `dungeonRun.ts` 1A/2A/3A scalars under weaponRules >= 36 (rules <= 35 untouched!).
// Free Lv.1 base grant on awakening tier (1.10 * 1.14 * 1.20 = 1.5048 floor) + 0..5 optional SP levels (40 SP/lv, +1.0%/lv).
// Weapon Master Steel Strike shares single WS-0 #5 +8% source — NEVER double-stacks!

import type { PlayableJobId } from './progression';
import type { SeededPRNG } from './rng';
import { V36_COMBAT_REVISION, type CombatRevisionV36 } from './v36Combat';
import type { WeaponAndStanceMorphPatchV36 } from './skillPrimitives';
import type { ClassId, ElementType, SkillStatusInflict, StatusType, WeaponSubType } from './types';
import { getVoyageDerivativeOverrideV36 } from './voyageDerivatives';

export type ClassPassiveTier =
  | 'weapon_mastery'
  | 'class_core'
  | 'awakening_1'
  | 'awakening_2'
  | 'awakening_3';

export type PassiveTriggerCondition =
  | 'always'
  | 'on_hit'
  | 'on_crit'
  | 'on_back_attack'
  | 'on_dash_move'
  | 'on_status_target'
  | 'on_skill_cast'
  | 'on_parry_or_guard'
  | 'on_low_hp';

export interface PassiveStatModBlock {
  baseSkillAttackPct?: number;
  physCritPct?: number;
  magCritPct?: number;
  critDmgPct?: number;
  attackSpeedPct?: number;
  castSpeedPct?: number;
  cooldownReductionPct?: number;
  elemDamageBonus?: number;
  statusTargetBonusPct?: Partial<Record<StatusType, number>>;
}

export interface PassiveProcHookSpec {
  condition: PassiveTriggerCondition;
  requireTargetStatus?: StatusType;
  icdTicks: number;
  chance?: number;
  maxStacks?: number;
  stackDecayTicks?: number;
  effectKind:
    | 'extra_elemental_strike'
    | 'defense_shred_aura'
    | 'stacking_stat_buff'
    | 'cdr_or_charge_refund'
    | 'damage_mult_by_hp_loss';
  value: number;
  element?: ElementType;
  statusInflict?: SkillStatusInflict;
  vfxType?: string;
}

export interface WeaponMasteryBranchSpec {
  weaponSubTypes: readonly WeaponSubType[];
  statMods?: PassiveStatModBlock;
  cancelPoolRegenMult?: Readonly<Record<string, number>>;
  skillFormPatches?: Readonly<Record<string, WeaponAndStanceMorphPatchV36>>;
  summary: string;
}

export interface Awakening3SkillUpgradeSpec {
  targetSkillId: string;
  formPatch: WeaponAndStanceMorphPatchV36;
  summary: string;
}

export interface ClassPassiveSpec {
  id: string;
  jobId: PlayableJobId;
  tier: ClassPassiveTier;
  name: string;
  unlockLevel: number;
  /** 达到对应觉醒阶数免费赠 Lv.1 基础，另可选投 0..maxOptionalSpLevels 级 SP。 */
  autoGrantAtAwakeningTier?: 1 | 2 | 3;
  maxOptionalSpLevels?: number; // 觉醒被动默认 5（每级 40 SP）
  spCostPerLevel: number;
  maxLevel: number;
  baseStats?: PassiveStatModBlock;
  procHook?: PassiveProcHookSpec;
  weaponBranches?: readonly WeaponMasteryBranchSpec[];
  awakening3Upgrades?: readonly Awakening3SkillUpgradeSpec[];
  /** Optional cancel pool regen scaling granted by awakening passives (e.g. Monk 2A Dry Out 360t -> 240t). */
  cancelPoolRegenMult?: Readonly<Record<string, number>>;
  /** True for Weapon Master 1A Steel Strike (explicitly shares single WS-0 #5 +8% bonus source, never double-stacks!). */
  sharesWmSteelStrikeSource?: boolean;
  /** True for Kunoichi 2A (residual clones auto-upgrade to full seal). */
  unlocksKunoichiAutoFullSeal?: boolean;
  /** True for Witch 2A Sage Stone (furnace/drill/rabbit convert to detached devices). */
  unlocksWitchSageStoneDetached?: boolean;
  summary: string;
}

export const BASE_28_CLASS_IDS: readonly ClassId[] = [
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
  'sword_master',
  'vagabond',
  'demon_slayer',
  'rogue',
  'kunoichi',
  'dark_knight',
  'vanguard',
  'elven_knight',
] as const;

export const AWAKENING_PASSIVE_OPTIONAL_SP_COST = 40;
export const AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS = 5;
export const AWAKENING_PASSIVE_PER_OPTIONAL_LV_PCT = 1.0;

interface BaseJobPassiveRecipe {
  jobId: ClassId;
  masteryId: string;
  masteryName: string;
  masterySummary: string;
  weaponBranches: readonly WeaponMasteryBranchSpec[];
  coreId: string;
  coreName: string;
  coreSummary: string;
  coreStats?: PassiveStatModBlock;
  coreProc?: PassiveProcHookSpec;
  a1Id: string;
  a1Name: string;
  a1Summary: string;
  a1Proc: PassiveProcHookSpec;
  a1SharesWmSteel?: boolean;
  a2Id: string;
  a2Name: string;
  a2Summary: string;
  a2Proc: PassiveProcHookSpec;
  a2CancelPoolRegenMult?: Readonly<Record<string, number>>;
  a2KunoichiAutoFullSeal?: boolean;
  a2WitchSageStone?: boolean;
  a3Id: string;
  a3Name: string;
  a3Upgrades: readonly Awakening3SkillUpgradeSpec[];
}

function upg(targetSkillId: string, name: string): Awakening3SkillUpgradeSpec {
  return {
    targetSkillId,
    formPatch: { damageMult: 1.12, poiseMult: 1.1 },
    summary: name + ' 伤害 +12%，削韧 +10%',
  };
}

/** Standard calibrated 1A stacking buff (~+10.0% steady-state over 60s with realistic ramp). */
function stdA1Stack(
  condition: PassiveTriggerCondition,
  opts?: { icdTicks?: number; chance?: number; maxStacks?: number; perStackPct?: number; decay?: number; vfx?: string },
): PassiveProcHookSpec {
  return {
    condition,
    icdTicks: opts?.icdTicks ?? 18,
    chance: opts?.chance ?? 0.92,
    maxStacks: opts?.maxStacks ?? 5,
    stackDecayTicks: opts?.decay ?? 420,
    effectKind: 'stacking_stat_buff',
    value: opts?.perStackPct ?? 2.1,
    vfxType: opts?.vfx ?? 'passive_aura_pulse',
  };
}

/** Standard calibrated 1A defense shred aura (~+10.0% effective damage on Lv.85 dojo_void_ferman 68000 def). */
function stdA1Shred(
  condition: PassiveTriggerCondition,
  opts?: { icdTicks?: number; chance?: number; shredPct?: number; decay?: number; vfx?: string },
): PassiveProcHookSpec {
  return {
    condition,
    icdTicks: opts?.icdTicks ?? 24,
    chance: opts?.chance ?? 0.92,
    maxStacks: 1,
    stackDecayTicks: opts?.decay ?? 480,
    effectKind: 'defense_shred_aura',
    value: opts?.shredPct ?? 11.4,
    vfxType: opts?.vfx ?? 'def_shred_mark',
  };
}

/** Standard calibrated 2A extra elemental/kinetic strike (~+8.2% over 60s scaled cleanly by accumulated window damage). */
function stdA2Strike(
  element: ElementType | undefined,
  vfxType: string,
  opts?: { condition?: PassiveTriggerCondition; icdTicks?: number; chance?: number; value?: number; status?: SkillStatusInflict },
): PassiveProcHookSpec {
  return {
    condition: opts?.condition ?? 'on_hit',
    icdTicks: opts?.icdTicks ?? 42,
    chance: opts?.chance ?? 0.9,
    effectKind: 'extra_elemental_strike',
    value: opts?.value ?? 0.088,
    element,
    statusInflict: opts?.status,
    vfxType,
  };
}

const BASE_28_RECIPES: readonly BaseJobPassiveRecipe[] = [
  // 1. Weapon Master (百兵剑士) — WS-4 §4.3 + WS-0 #5 single +8% Steel Strike source!
  {
    jobId: 'weapon_master',
    masteryId: 'wm_weapon_mastery',
    masteryName: '武器奥义',
    masterySummary: '光剑 -10% CD & 五段斩；太刀出血；巨剑蓄力霸体 +22%；钝器末段眩晕；短剑追发剑气',
    weaponBranches: [
      { weaponSubTypes: ['lightsabre'], statMods: { cooldownReductionPct: 10, attackSpeedPct: 6 }, summary: '光剑精通：冷却 -10%，五段流光连斩' },
      { weaponSubTypes: ['katana'], statMods: { attackSpeedPct: 5, baseSkillAttackPct: 3 }, summary: '太刀精通：剑技附带出血与攻速 +5%' },
      { weaponSubTypes: ['zanbato'], statMods: { critDmgPct: 8 }, summary: '巨剑精通：蓄力霸体与蓄力增伤 +22%' },
      { weaponSubTypes: ['bludgeon'], statMods: { baseSkillAttackPct: 3 }, summary: '钝器精通：末段震地眩晕与高破韧' },
      { weaponSubTypes: ['short_sword'], statMods: { elemDamageBonus: 12 }, summary: '短剑精通：拔刀与剑舞追加独立剑气' },
    ],
    coreId: 'wm_core_overdrive_mastery',
    coreName: '开刃协同',
    coreSummary: caption("流锋与剑技衔接提升暴击伤害"),
    coreStats: { critDmgPct: 6 },
    a1Id: 'wm_steel_iron_strike',
    a1Name: '斩铁 / 斩钢式',
    a1Summary: '与 WS-0 #5 共享唯一破极 +8% 斩钢源（严禁双叠），命中叠加破甲斩铁印记',
    a1Proc: stdA1Shred('on_hit', { shredPct: 18.5, vfx: 'wm_steel_shred' }),
    a1SharesWmSteel: true,
    a2Id: 'wm_omnislay_mind',
    a2Name: '百兵剑诀',
    a2Summary: '剑技命中周期追发脱手无形剑气波，猛龙附感电龙卷风',
    a2Proc: stdA2Strike('light', 'wm_short_sword_wave', { icdTicks: 42, chance: 0.92, value: 0.135 }),
    a3Id: 'wm_formless_realm',
    a3Name: '无形之境',
    a3Upgrades: [
      upg('wm_charge_crash', '破军挑'),
      upg('wm_triple_slash', '三步斩'),
    ],
  },

  // 2. Berserker (赤刃狂徒)
  {
    jobId: 'berserker',
    masteryId: 'bz_blood_blade_mastery',
    masteryName: '血气武器掌握',
    masterySummary: caption("太刀攻速 +8% / 巨剑赤流迸发 +6% / 钝器震荡破韧"),
    weaponBranches: [
      { weaponSubTypes: ['katana'], statMods: { attackSpeedPct: 8, physCritPct: 4 }, summary: '太刀：高速血刃压制' },
      { weaponSubTypes: ['zanbato'], statMods: { critDmgPct: 6 }, summary: '巨剑：血爆暴伤提升' },
      { weaponSubTypes: ['bludgeon', 'short_sword'], statMods: { physCritPct: 3 }, summary: '钝器/短剑：震荡出血强化' },
    ],
    coreId: 'bz_core_blood_thirst',
    coreName: '血誓沸腾',
    coreSummary: '对出血目标稳定追加压制力',
    coreStats: { physCritPct: 4 },
    a1Id: 'bz_a1_blood_memory',
    a1Name: '血痕记忆',
    a1Summary: '血气激荡与低血量狂怒叠层增伤',
    a1Proc: {
      condition: 'on_hit',
      icdTicks: 18,
      chance: 0.94,
      maxStacks: 5,
      stackDecayTicks: 450,
      effectKind: 'damage_mult_by_hp_loss',
      value: 3.1,
      vfxType: 'blood_eruption',
    },
    a2Id: 'bz_a2_blood_incarnate',
    a2Name: '汲血之力',
    a2Summary: caption("赤流迸发命中周期引爆血矛追击"),
    a2Proc: stdA2Strike(undefined, 'blood_eruption', { icdTicks: 42, chance: 0.92, value: 0.125 }),
    a3Id: 'bz_a3_blood_origin',
    a3Name: '血魔之渊',
    a3Upgrades: [
      upg('bz_gore_cross', '交叉血斩'),
      upg('bz_mountain_wheel', '撼岳击'),
    ],
  },

  // 3. Asura (听澜剑士) — WS-4 §4.3
  {
    jobId: 'asura',
    masteryId: 'asura_wave_blade_mastery',
    masteryName: '潮刃剑术精通',
    masterySummary: caption("短剑/太刀魔攻暴击提升，且听潮刻印每 240t (4.0s) 自动回复 1 枚"),
    weaponBranches: [
      { weaponSubTypes: ['short_sword'], statMods: { magCritPct: 5, elemDamageBonus: 10 }, summary: '短剑：魔攻暴击 +5% 与刻印自动回复' },
      { weaponSubTypes: ['katana'], statMods: { castSpeedPct: 8, magCritPct: 4 }, summary: '太刀：施放速度 +8% 与刻印自动回复' },
    ],
    coreId: 'asura_core_wave_manifest',
    coreName: '听潮刻印 · 脉动',
    coreSummary: caption("每 240t 自动生成 1 枚听潮刻印"),
    coreStats: { magCritPct: 4 },
    a1Id: 'asura_a1_minds_eye',
    a1Name: '心眼',
    a1Summary: '招架/后跳与波动命中叠加心眼洞察增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'asura_wave_crescent' }),
    a2Id: 'asura_a2_thunder_god',
    a2Name: '雷神之息',
    a2Summary: '周期对目标落下感电天雷并转化为光感电追击',
    a2Proc: stdA2Strike('light', 'lightning_strike', {
      icdTicks: 42,
      chance: 0.9,
      value: 0.088,
      status: { type: 'electrocution', chance: 0.45, basePower: 220 },
    }),
    a3Id: 'asura_a3_wave_insight',
    a3Name: '潮汐灵眼',
    a3Upgrades: [
      upg('asura_a', '破土潮刃'),
      upg('asura_d', '冰棱潮刃'),
    ],
  },

  // 4. Soul Bender (鬼泣)
  {
    jobId: 'soul_bender',
    masteryId: 'sb_phantom_mastery',
    masteryName: '魂契剑术掌握',
    masterySummary: '太刀施放加速 +8% / 短剑暗强 +12',
    weaponBranches: [
      { weaponSubTypes: ['katana'], statMods: { castSpeedPct: 8, magCritPct: 4 }, summary: '太刀：高速布阵施法' },
      { weaponSubTypes: ['short_sword'], statMods: { elemDamageBonus: 12, magCritPct: 5 }, summary: '短剑：暗属性强压' },
    ],
    coreId: 'sb_core_ghost_step',
    coreName: '暮衣残影',
    coreSummary: caption("幽影步暗蚀共鸣"),
    coreStats: { magCritPct: 4 },
    a1Id: 'sb_a1_fear_darkness',
    a1Name: '恐惧光环',
    a1Summary: '暗蚀光环削弱目标防御与暗抗',
    a1Proc: stdA1Shred('on_hit', { shredPct: 10.2, vfx: 'magic_circle_base' }),
    a2Id: 'sb_a2_ghost_blade_unleash',
    a2Name: '御鬼之极',
    a2Summary: caption("鬼神技命中周期唤出冥炎幽火斩追击"),
    a2Proc: stdA2Strike('dark', 'abyss_cleave', { icdTicks: 42, chance: 0.92, value: 0.068 }),
    a3Id: 'sb_a3_nether_lord',
    a3Name: '冥渊鬼王',
    a3Upgrades: [
      upg('soul_bender_a', '幽火斩'),
      upg('soul_bender_s', '弯月斩'),
    ],
  },

  // 5. Striker (破阵拳师) — WS-4 §4.3
  {
    jobId: 'striker',
    masteryId: 'st_glove_mastery',
    masteryName: '拳套掌握',
    masterySummary: '拳套 -10% CD & 攻速 +8%；臂铠单击破韧 +25%',
    weaponBranches: [
      { weaponSubTypes: ['boxing_glove'], statMods: { cooldownReductionPct: 10, attackSpeedPct: 8 }, summary: '拳套：冷却 -10%，攻速 +8%' },
      { weaponSubTypes: ['gauntlet'], statMods: { critDmgPct: 8 }, summary: '臂铠：单击破韧 +25% 与高爆伤' },
      { weaponSubTypes: ['tonfa'], statMods: { cooldownReductionPct: 6 }, summary: '东方棍：技攻回转提升' },
    ],
    coreId: 'st_core_muscle_shift',
    coreName: '柔劲 · 精通',
    coreSummary: '5 层 240t 柔化充能，支持空柔与柔化进觉醒',
    coreStats: { physCritPct: 4 },
    a1Id: 'st_a1_martial_step',
    a1Name: '踏风步',
    a1Summary: '奔袭与连续拳技叠加武魁势能增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'striker_muscle_shift' }),
    a2Id: 'st_a2_limit_break',
    a2Name: '极限释放',
    a2Summary: '柔化连携触发极限拳风冲击追击并开放空柔',
    a2Proc: stdA2Strike(undefined, 'ground_slam', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'st_a3_martial_origin',
    a3Name: '返真 · 炎步拳师',
    a3Upgrades: [
      upg('st_crushing_fist', '直冲拳'),
      upg('st_iron_shoulder', '铁山靠'),
    ],
  },

  // 6. Nen Master (气功师)
  {
    jobId: 'nen_master',
    masteryId: 'nen_knuckle_mastery',
    masteryName: '灵息手套精通',
    masterySummary: '手套魔暴 +5%、施放 +8% / 东方棍冷却 -6%',
    weaponBranches: [
      { weaponSubTypes: ['knuckle'], statMods: { magCritPct: 5, castSpeedPct: 8 }, summary: '手套：光念施放加速' },
      { weaponSubTypes: ['tonfa', 'boxing_glove'], statMods: { cooldownReductionPct: 6 }, summary: caption("东方棍/拳套：灵息循环加速") },
    ],
    coreId: 'nen_core_spiral',
    coreName: '旋流气场',
    coreSummary: caption("光属性灵息共鸣"),
    coreStats: { elemDamageBonus: 10 },
    a1Id: 'nen_a1_heart_resonance',
    a1Name: '千华齐放 · 感应',
    a1Summary: caption("灵息命中叠加百花光辉增伤"),
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'lightning_strike' }),
    a2Id: 'nen_a2_empress_radiance',
    a2Name: '蓄念炮 · 圣光',
    a2Summary: caption("灵息技命中周期释放圣光雷鸣追击"),
    a2Proc: stdA2Strike('light', 'nova_burst', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'nen_a3_lotus_origin',
    a3Name: '返真 · 气功',
    a3Upgrades: [
      upg('nen_master_a', '灵息波'),
      upg('nen_master_d', '分身'),
    ],
  },

  // 7. Brawler (街霸)
  {
    jobId: 'brawler',
    masteryId: 'brw_claw_mastery',
    masteryName: '爪精通',
    masterySummary: '爪强化出血/中毒异常倍率与攻速 +6%',
    weaponBranches: [
      { weaponSubTypes: ['claw'], statMods: { attackSpeedPct: 6, physCritPct: 5 }, summary: '爪：异常施加与撕裂增伤' },
      { weaponSubTypes: ['tonfa', 'boxing_glove'], statMods: { cooldownReductionPct: 6 }, summary: '东方棍/拳套：投掷回转' },
    ],
    coreId: 'brw_core_apply_poison',
    coreName: '涂毒大师',
    coreSummary: '异常状态目标追加压制',
    coreStats: { physCritPct: 3 },
    a1Id: 'brw_a1_venom_mine_aura',
    a1Name: '猛毒之血',
    a1Summary: '剧毒侵蚀削弱目标护甲防御',
    a1Proc: stdA1Shred('on_hit', { shredPct: 16.0, vfx: 'poison_cloud' }),
    a2Id: 'brw_a2_venom_queen',
    a2Name: '千毒入骨',
    a2Summary: '攻击周期引爆猛毒侵蚀追击',
    a2Proc: stdA2Strike(undefined, 'poison_cloud', {
      icdTicks: 42,
      chance: 0.92,
      value: 0.115,
      status: { type: 'poison', chance: 0.45, basePower: 220 },
    }),
    a3Id: 'brw_a3_toxic_origin',
    a3Name: '返真 · 毒拳客',
    a3Upgrades: [
      upg('brawler_a', '抛沙'),
      upg('brawler_s', '飞砖'),
    ],
  },

  // 8. Grappler (柔道家)
  {
    jobId: 'grappler',
    masteryId: 'grp_gauntlet_mastery',
    masteryName: '臂铠抓取精通',
    masterySummary: '臂铠强化抓轰炮破韧与冲击波范围',
    weaponBranches: [
      { weaponSubTypes: ['gauntlet'], statMods: { critDmgPct: 8, physCritPct: 4 }, summary: '臂铠：抓取震波暴伤强化' },
      { weaponSubTypes: ['tonfa', 'boxing_glove'], statMods: { cooldownReductionPct: 8 }, summary: '东方棍/拳套：连抓冷却缩减' },
    ],
    coreId: 'grp_core_intense_takedown',
    coreName: '摔技强化',
    coreSummary: '抓取与抓轰炮冲击波扩幅',
    coreStats: { physCritPct: 4 },
    a1Id: 'grp_a1_chain_grab',
    a1Name: '抓取奥义',
    a1Summary: '暴力抓取与抓轰炮命中削弱目标防御',
    a1Proc: stdA1Shred('on_hit', { shredPct: 18.0, vfx: 'grab_slam_and_cannon' }),
    a2Id: 'grp_a2_cyclone_empress',
    a2Name: '链式抓取',
    a2Summary: '抓取与体术命中触发震地气爆追击',
    a2Proc: stdA2Strike(undefined, 'ground_slam', { icdTicks: 42, chance: 0.92, value: 0.125 }),
    a3Id: 'grp_a3_grab_origin',
    a3Name: '返真 · 柔道',
    a3Upgrades: [
      upg('grappler_a', '背摔'),
      upg('grappler_s', '抛投'),
    ],
  },

  // 9. Ranger (漫游枪手)
  {
    jobId: 'ranger',
    masteryId: 'rg_revolver_mastery',
    masteryName: '左轮奥义',
    masterySummary: '左轮暴击 +6%、拔枪穿刺；步枪射程提升',
    weaponBranches: [
      { weaponSubTypes: ['revolver'], statMods: { physCritPct: 6, critDmgPct: 8 }, summary: '左轮：致命爆头暴伤加成' },
      { weaponSubTypes: ['musket'], statMods: { cooldownReductionPct: 6 }, summary: '步枪：长距点射回转' },
    ],
    coreId: 'rg_core_stylish',
    coreName: '花式枪术 · 精通',
    coreSummary: '全体术↔全射术自由 5 连，+10% 伤 / +12t 霸体',
    coreStats: { physCritPct: 5 },
    a1Id: 'rg_a1_sudden_death',
    a1Name: '致死',
    a1Summary: '射术/体术连击叠层触发精准致死增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'rg_stylish_cancel' }),
    a2Id: 'rg_a2_enhanced_revolver',
    a2Name: '左轮强化',
    a2Summary: caption("射术命中周期追加穿透银芯弹追击"),
    a2Proc: stdA2Strike(undefined, 'cross_slash', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'rg_a3_desperado_origin',
    a3Name: '凌霄 · 游枪',
    a3Upgrades: [
      upg('rg_headshot', '定点重射'),
      upg('rg_windmill', '回旋瞬踢'),
    ],
  },

  // 10. Launcher (重炮手)
  {
    jobId: 'launcher',
    masteryId: 'lch_cannon_mastery',
    masteryName: '手炮精通',
    masterySummary: '手炮重火器拔击强化与远程普攻炮击',
    weaponBranches: [
      { weaponSubTypes: ['hand_cannon'], statMods: { critDmgPct: 8, physCritPct: 4 }, summary: '手炮：重火器爆发暴伤强化' },
      { weaponSubTypes: ['musket', 'revolver'], statMods: { attackSpeedPct: 8 }, summary: '步枪/左轮：轻量化速射' },
    ],
    coreId: 'lch_core_heavy_firearm',
    coreName: '重火器奥义',
    coreSummary: '重火器连射稳定后坐控制',
    coreStats: { physCritPct: 4 },
    a1Id: 'lch_a1_spectral_search',
    a1Name: '炮台标定 · 标定',
    a1Summary: '卫星标定叠加目标弱点增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'laser_beam_sheet' }),
    a2Id: 'lch_a2_concentrated_ordnance',
    a2Name: '重火器改造',
    a2Summary: '重火器命中周期追加高爆榴弹轰击',
    a2Proc: stdA2Strike('fire', 'blood_eruption', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'lch_a3_destroyer_origin',
    a3Name: '凌霄 · 枪炮',
    a3Upgrades: [
      upg('launcher_a', '旋管机枪'),
      upg('launcher_s', '破甲炮'),
    ],
  },

  // 11. Mechanic (机械师)
  {
    jobId: 'mechanic',
    masteryId: 'mec_autogun_mastery',
    masteryName: '自动手枪精通',
    masterySummary: '自动手枪 -8% CD & 机械装置部署加速',
    weaponBranches: [
      { weaponSubTypes: ['auto_gun'], statMods: { cooldownReductionPct: 8, castSpeedPct: 8 }, summary: '自动手枪：机械连铺冷却缩减' },
      { weaponSubTypes: ['musket', 'revolver'], statMods: { magCritPct: 4 }, summary: '步枪/左轮：远程引爆修正' },
    ],
    coreId: 'mec_core_hs1',
    coreName: 'HS-1 机械助手',
    coreSummary: '助手单轨同步部署与改良增伤',
    coreStats: { magCritPct: 4 },
    a1Id: 'mec_a1_fighting_spirit',
    a1Name: '斗志之歌',
    a1Summary: '机械爆破叠加斗志过载增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'summons_mech_atlas' }),
    a2Id: 'mec_a2_hs1_overclock',
    a2Name: 'HS-1 强化芯片',
    a2Summary: '机械攻击周期触发微型电弧轰击',
    a2Proc: stdA2Strike('fire', 'nova_burst', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'mec_a3_prime_origin',
    a3Name: '凌霄 · 机械',
    a3Upgrades: [
      upg('mechanic_a', '跟踪机'),
      upg('mechanic_s', '爆破机'),
    ],
  },

  // 12. Spitfire (弹药专家)
  {
    jobId: 'spitfire',
    masteryId: 'spt_bowgun_mastery',
    masteryName: '步枪 / 手弩精通',
    masterySummary: '手弩空射与高射速；步枪弹药穿刺增伤',
    weaponBranches: [
      { weaponSubTypes: ['bowgun'], statMods: { attackSpeedPct: 10, physCritPct: 4 }, summary: '手弩：空投速射与弹夹连发' },
      { weaponSubTypes: ['musket'], statMods: { critDmgPct: 8, magCritPct: 4 }, summary: '步枪：重弹贯穿暴伤强化' },
      { weaponSubTypes: ['revolver', 'auto_gun'], statMods: { cooldownReductionPct: 5 }, summary: '左轮/自动：战术灵活换弹' },
    ],
    coreId: 'spt_core_overcharge',
    coreName: '四系装填精通',
    coreSummary: '火/冰/光/无四轨装填强化',
    coreStats: { physCritPct: 3, magCritPct: 3 },
    a1Id: 'spt_a1_war_hero',
    a1Name: '战场英雄',
    a1Summary: '弹药与手雷命中叠加战术锁定增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.7, vfx: 'hand_fire_cannon' }),
    a2Id: 'spt_a2_tactical_salvo',
    a2Name: '兵器强化',
    a2Summary: '攻击周期触发高爆弹雨追击',
    a2Proc: stdA2Strike('fire', 'hand_fire_cannon', { icdTicks: 42, chance: 0.92, value: 0.115 }),
    a3Id: 'spt_a3_marshal_origin',
    a3Name: '凌霄 · 弹药',
    a3Upgrades: [
      upg('spitfire_a', '破片雷'),
      upg('spitfire_s', '雷弧手雷'),
    ],
  },

  // 13. Elementalist (元素师)
  {
    jobId: 'elementalist',
    masteryId: 'el_staff_mastery',
    masteryName: '元素法杖精通',
    masterySummary: '法杖魔攻与属强 +14；魔杖冷却 -8% & 施放 +10%',
    weaponBranches: [
      { weaponSubTypes: ['staff'], statMods: { elemDamageBonus: 14, magCritPct: 4 }, summary: '法杖：高魔攻四系元素增幅' },
      { weaponSubTypes: ['rod'], statMods: { cooldownReductionPct: 8, castSpeedPct: 10 }, summary: '魔杖：极速吟唱与冷却缩减' },
      { weaponSubTypes: ['pole'], statMods: { attackSpeedPct: 6 }, summary: '棍棒：机动施法修正' },
    ],
    coreId: 'el_core_memorize',
    coreName: '魔法记忆 · 移动施法',
    coreSummary: '缩短蓄力并开放四系大招移动施法',
    coreStats: { castSpeedPct: 10 },
    a1Id: 'el_a1_elemental_potential',
    a1Name: '元素集中',
    a1Summary: '元素命中叠加四系共鸣增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 1.9, vfx: 'nova_burst' }),
    a2Id: 'el_a2_transcendent_runes',
    a2Name: '圣灵符文',
    a2Summary: '魔法命中周期引爆星辰符文追击',
    a2Proc: stdA2Strike('ice', 'ice_shatter', { icdTicks: 42, chance: 0.92, value: 0.072 }),
    a3Id: 'el_a3_overmind_origin',
    a3Name: '溯源 · 元素',
    a3Upgrades: [
      upg('el_lantern_firebomb', '灯焰弹'),
      upg('el_flame_strike', '炎柱冲击'),
    ],
  },

  // 14. Summoner (召唤师)
  {
    jobId: 'summoner',
    masteryId: 'sum_rod_mastery',
    masteryName: '召唤魔杖精通',
    masterySummary: '魔杖冷却 -8% & 召唤协同；法杖魔攻强化',
    weaponBranches: [
      { weaponSubTypes: ['rod'], statMods: { cooldownReductionPct: 8, castSpeedPct: 8 }, summary: '魔杖：召唤冷却缩减与高速契约' },
      { weaponSubTypes: ['staff'], statMods: { elemDamageBonus: 12 }, summary: '法杖：精灵属强强化' },
      { weaponSubTypes: ['pole'], statMods: { magCritPct: 4 }, summary: '棍棒：召唤协同暴击' },
    ],
    coreId: 'sum_core_bond',
    coreName: '灵魂支配',
    coreSummary: '狂化与驭灵鞭增益全体单轨召唤物',
    coreStats: { magCritPct: 4 },
    a1Id: 'sum_a1_spirit_bond',
    a1Name: '精灵共鸣',
    a1Summary: '召唤物与本体命中叠加月蚀魔力增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'magic_circle_base' }),
    a2Id: 'sum_a2_eclipse_fall',
    a2Name: '蚀月之力',
    a2Summary: '契约攻击周期唤落月蚀暗雷追击',
    a2Proc: stdA2Strike('dark', 'nova_burst', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'sum_a3_eclipse_origin',
    a3Name: '溯源 · 召唤',
    a3Upgrades: [
      upg('summoner_a', '驭灵鞭'),
      upg('summoner_s', '铜盔斥候'),
    ],
  },

  // 15. Battle Mage (战斗法师)
  {
    jobId: 'battle_mage',
    masteryId: 'bm_spear_pole_mastery',
    masteryName: '矛 / 棍棒精通',
    masterySummary: '战矛高物攻爆伤；棍棒高攻速与冷却 -8%',
    weaponBranches: [
      { weaponSubTypes: ['spear'], statMods: { critDmgPct: 8, physCritPct: 5 }, summary: '战矛：高物攻穿刺与暴伤加成' },
      { weaponSubTypes: ['pole'], statMods: { attackSpeedPct: 10, cooldownReductionPct: 8 }, summary: caption("棍棒：极速连招与星纹连发") },
      { weaponSubTypes: ['staff'], statMods: { magCritPct: 5 }, summary: caption("法杖：星纹魔攻强化") },
    ],
    coreId: 'bm_core_chaser_evo',
    coreName: '星纹进化',
    coreSummary: caption("变身期自动生成五色星纹齐发"),
    coreStats: { physCritPct: 4, magCritPct: 4 },
    a1Id: 'bm_a1_battle_groove',
    a1Name: '星纹战意',
    a1Summary: '连击叠加斗神战意增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'cross_slash' }),
    a2Id: 'bm_a2_apostle_aura',
    a2Name: '文武双全 · 使徒',
    a2Summary: caption("连击周期发射五色星纹追击爆裂"),
    a2Proc: stdA2Strike('light', 'nova_burst', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'bm_a3_bellatrix_origin',
    a3Name: '溯源 · 纹战',
    a3Upgrades: [
      upg('battle_mage_a', '星牙'),
      upg('battle_mage_s', '飞花掌'),
    ],
  },

  // 16. Witch (魔道学者) — WS-4 §4.3
  {
    jobId: 'witch',
    masteryId: 'witch_broom_mastery',
    masteryName: '扫把掌握',
    masterySummary: '扫把解锁空中滑翔（AirCast）与移速 +10%、施放 +8%',
    weaponBranches: [
      { weaponSubTypes: ['broomstick'], statMods: { castSpeedPct: 8, magCritPct: 5 }, summary: '扫把：解锁空中滑翔与移速 +10%' },
      { weaponSubTypes: ['pole', 'staff', 'rod'], statMods: { magCritPct: 4 }, summary: '法杖/魔杖/棍：基础装置修正' },
    ],
    coreId: 'witch_core_befriend',
    coreName: '亲和电链 · 杰克',
    coreSummary: '全装置大成功几率与威力强化',
    coreStats: { magCritPct: 4 },
    a1Id: 'witch_a1_success_premonition',
    a1Name: '成功预感',
    a1Summary: '大成功叠层提升暴伤与技攻，失败保底转成功',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 1.3, vfx: 'lightning_strike' }),
    a2Id: 'witch_a2_sage_stone',
    a2Name: '贤者之石',
    a2Summary: '炉子/冰车/电鳗切脱手装置（不入乘骑栏），攻击周期触发元素魔偶追击',
    a2Proc: stdA2Strike('fire', 'nova_burst', { icdTicks: 42, chance: 0.92, value: 0.115 }),
    a2WitchSageStone: true,
    a3Id: 'witch_a3_supreme_witch',
    a3Name: '至高魔道',
    a3Upgrades: [
      upg('witch_a', '星尘弹'),
      upg('witch_s', '虚靶人偶'),
    ],
  },

  // 17. Crusader (圣骑士)
  {
    jobId: 'crusader',
    masteryId: 'crs_cross_mastery',
    masteryName: '十字架精通',
    masterySummary: '十字架强化审判圣光与体精守护，冷却 -6%',
    weaponBranches: [
      { weaponSubTypes: ['cross'], statMods: { cooldownReductionPct: 6, magCritPct: 5 }, summary: '十字架：圣光审判与护盾冷却缩减' },
      { weaponSubTypes: ['rosary', 'scythe'], statMods: { castSpeedPct: 8 }, summary: '念珠/镰刀：快速吟唱圣光' },
    ],
    coreId: 'crs_core_holy_ghost',
    coreName: '誓言之槌',
    coreSummary: '审判/守护双流派强化',
    coreStats: { elemDamageBonus: 12 },
    a1Id: 'crs_a1_belief_aura',
    a1Name: '信念光环',
    a1Summary: '圣光命中叠加神圣信念增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'nova_burst' }),
    a2Id: 'crs_a2_divine_flash',
    a2Name: '神圣惩戒',
    a2Summary: '审判技命中周期降下圣光神罚追击',
    a2Proc: stdA2Strike('light', 'lightning_strike', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'crs_a3_saint_origin',
    a3Name: '圣启 · 晨辉骑士',
    a3Upgrades: [
      upg('crusader_a', '洁白锋芒'),
      upg('crusader_s', '晨光十字'),
    ],
  },

  // 18. Monk (蓝拳圣使) — WS-4 §4.3
  {
    jobId: 'monk',
    masteryId: 'mk_totem_mastery',
    masteryName: '拳意驱动 · 图腾精通',
    masterySummary: '图腾插地半径扩至 320px / 30s 并覆盖赤手快拳帧表',
    weaponBranches: [
      { weaponSubTypes: ['totem'], statMods: { attackSpeedPct: 10, physCritPct: 5 }, summary: caption("图腾：320px 拳意驱动领域与高速赤手拳表") },
      { weaponSubTypes: ['battle_axe', 'scythe'], statMods: { critDmgPct: 6 }, summary: '战斧/镰刀：重拳暴伤补正' },
    ],
    coreId: 'mk_core_shadow_clone',
    coreName: '虚影驱动协同',
    coreSummary: '俯冲摆动四派生零消耗柔化，图腾领域增幅',
    coreStats: { attackSpeedPct: 6 },
    a1Id: 'mk_a1_dry_out',
    a1Name: '绝泉',
    a1Summary: '接入 CancelGraph 全拳技柔化 +15%，并叠层强化圣拳势能',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 3.4, vfx: 'monk_dry_out_flash' }),
    a2Id: 'mk_a2_divine_justice',
    a2Name: '正义惩戒',
    a2Summary: caption("绝泉回复缩至 240t (4s)，连击周期触发光属性圣拳追击"),
    a2Proc: stdA2Strike('light', 'lightning_strike', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a2CancelPoolRegenMult: { monk_dry_out: 2 / 3 },
    a3Id: 'mk_a3_justice_origin',
    a3Name: '圣启 · 正义',
    a3Upgrades: [
      upg('mk_ducking_straight', '俯冲刺拳'),
      upg('mk_gatling_punch', '速刺连拳'),
    ],
  },

  // 19. Exorcist (驱魔师)
  {
    jobId: 'exorcist',
    masteryId: 'exo_chakra_weapon_mastery',
    masteryName: '巨兵 / 念珠精通',
    masterySummary: '战斧力驱火暴伤强化；念珠法驱光冷却 -8% & 施放 +10%',
    weaponBranches: [
      { weaponSubTypes: ['battle_axe'], statMods: { critDmgPct: 8, physCritPct: 5 }, summary: '战斧：烈焰脉轮力驱重击暴伤' },
      { weaponSubTypes: ['rosary'], statMods: { cooldownReductionPct: 8, castSpeedPct: 10 }, summary: '念珠：圣光脉轮法驱式神速布' },
      { weaponSubTypes: ['totem', 'scythe'], statMods: { elemDamageBonus: 10 }, summary: '图腾/镰刀：脉轮属强均衡' },
    ],
    coreId: 'exo_core_dual_chakra',
    coreName: '双脉轮转轨',
    coreSummary: '烈焰/圣光双脉轮真物魔转轨与属强协同',
    coreStats: { elemDamageBonus: 10 },
    a1Id: 'exo_a1_battle_will',
    a1Name: '斗志散发',
    a1Summary: '式神与巨兵命中削弱目标护甲与抗性',
    a1Proc: stdA1Shred('on_hit', { shredPct: 11.4, vfx: 'magic_circle_base' }),
    a2Id: 'exo_a2_divine_chakra',
    a2Name: '大贤者脉轮',
    a2Summary: '式神与重击周期触发苍龙雷火追击',
    a2Proc: stdA2Strike('light', 'lightning_strike', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'exo_a3_exorcist_origin',
    a3Name: '圣启 · 符斧',
    a3Upgrades: [
      upg('exorcist_a', '裂风破符'),
      upg('exorcist_s', '凤落锤'),
    ],
  },

  // 20. Avenger (复仇者)
  {
    jobId: 'avenger',
    masteryId: 'avg_scythe_mastery',
    masteryName: '镰刀精通',
    masterySummary: caption("镰刀攻速 +10%、暗强 +12 与深渊之力回复加速"),
    weaponBranches: [
      { weaponSubTypes: ['scythe'], statMods: { attackSpeedPct: 10, elemDamageBonus: 12, magCritPct: 5 }, summary: '镰刀：暗影镰斩攻速与暗强加成' },
      { weaponSubTypes: ['cross', 'rosary', 'battle_axe'], statMods: { magCritPct: 4 }, summary: '其他巨兵：暗蚀魔力基础加成' },
    ],
    coreId: 'avg_core_demon_gauge',
    coreName: '深渊之力 · 永续',
    coreSummary: '魔化单源时钟命中续杯准常驻',
    coreStats: { elemDamageBonus: 10 },
    a1Id: 'avg_a1_evil_aura',
    a1Name: '恶魔之诅咒',
    a1Summary: '暗影撕裂叠加恶魔威压增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'abyss_cleave' }),
    a2Id: 'avg_a2_dark_howl',
    a2Name: '原罪之力',
    a2Summary: '魔化与恶魔技命中周期触发深渊暗棘追击',
    a2Proc: stdA2Strike('dark', 'abyss_cleave', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'avg_a3_immortal_origin',
    a3Name: '圣启 · 复仇',
    a3Upgrades: [
      upg('avenger_a', '渊爪'),
      upg('avenger_s', '撼地锤'),
    ],
  },

  // 21. Sword Master (剑宗) — WS-4 §4.3
  {
    jobId: 'sword_master',
    masteryId: 'sm_quad_sword_mastery',
    masteryName: '四剑精通',
    masterySummary: '短剑缩魔剑奥义 ICD 至 45t；太刀缩驭剑术至 150t；巨剑蓄力 +25%；钝器冲击波 +30%',
    weaponBranches: [
      { weaponSubTypes: ['short_sword'], statMods: { elemDamageBonus: 14, physCritPct: 4 }, summary: '短剑：魔剑奥义 ICD 缩至 45t 与属强 +14' },
      { weaponSubTypes: ['katana'], statMods: { attackSpeedPct: 8 }, cancelPoolRegenMult: { sm_imperial: 0.625 }, summary: '太刀：驭剑术充能回复缩至 150t (2.5s)' },
      { weaponSubTypes: ['zanbato'], statMods: { critDmgPct: 10 }, summary: '巨剑：蓄力剑技增伤 +25% 与高爆伤' },
      { weaponSubTypes: ['bludgeon'], statMods: { baseSkillAttackPct: 4 }, summary: '钝器：冲击波范围 +30% 与破韧强化' },
    ],
    coreId: 'sm_core_magic_medley',
    coreName: '魔剑奥义',
    coreSummary: '攻击与柔化触发脱手元素剑气（基础 ICD 90t，短剑 45t）',
    coreStats: { physCritPct: 4 },
    a1Id: 'sm_a1_soul_slash',
    a1Name: '斩魂术',
    a1Summary: caption("连击叠加百兵剑士斩意与暴伤增幅"),
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'sm_elemental_blades' }),
    a2Id: 'sm_a2_imperial_synergy',
    a2Name: '帝国剑法协同',
    a2Summary: '四属性剑技命中周期释放魔剑元素斩追击',
    a2Proc: stdA2Strike('ice', 'sm_elemental_blades', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'sm_a3_imperial_origin',
    a3Name: '极 · 驭剑之境',
    a3Upgrades: [
      upg('sm_a', '灵刃召来'),
      upg('sm_s', '疾风斩'),
    ],
  },

  // 22. Vagabond (剑豪 / 流浪武士)
  {
    jobId: 'vagabond',
    masteryId: 'vag_dual_blade_mastery',
    masteryName: '两仪功 · 光剑掌握',
    masterySummary: '光剑冷却 -10% & 攻速 +10%；巨剑高爆发',
    weaponBranches: [
      { weaponSubTypes: ['lightsabre'], statMods: { cooldownReductionPct: 10, attackSpeedPct: 10 }, summary: '光剑：双剑极速连斩冷却 -10%' },
      { weaponSubTypes: ['zanbato'], statMods: { critDmgPct: 10 }, summary: '巨剑：掌法剑气重击暴伤' },
      { weaponSubTypes: ['katana', 'short_sword', 'bludgeon'], statMods: { physCritPct: 4 }, summary: '太刀/短剑/钝器：双持均衡' },
    ],
    coreId: 'vag_core_quintuple',
    coreName: '五息归一精通',
    coreSummary: caption("五息归一 5 层攻速与暴伤协同"),
    coreStats: { attackSpeedPct: 6 },
    a1Id: 'vag_a1_sword_palm',
    a1Name: '返本归元',
    a1Summary: '双剑与掌法命中叠加元气增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'blade_storm' }),
    a2Id: 'vag_a2_cherry_blossom',
    a2Name: '落英惊鸿掌',
    a2Summary: '剑气命中周期绽放樱华剑瓣追击',
    a2Proc: stdA2Strike('light', 'blade_storm', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'vag_a3_vagabond_origin',
    a3Name: '极境 · 花间剑客',
    a3Upgrades: [
      upg('vag_a', '回环斩'),
      upg('vag_s', '樱落切'),
    ],
  },

  // 23. Demon Slayer (剑魔 / 契魔者)
  {
    jobId: 'demon_slayer',
    masteryId: 'ds_whip_mastery',
    masteryName: '链刃精通',
    masterySummary: '巨剑蛇腹鞭击增伤 +8%；太刀出血强化',
    weaponBranches: [
      { weaponSubTypes: ['zanbato'], statMods: { critDmgPct: 8, physCritPct: 4 }, summary: caption("巨剑：链刃重鞭暴伤强化") },
      { weaponSubTypes: ['katana', 'short_sword', 'bludgeon'], statMods: { attackSpeedPct: 6, physCritPct: 4 }, summary: '太刀/短剑/钝器：高频鞭击出血' },
    ],
    coreId: 'ds_core_bleed_whip',
    coreName: '狂暴魔人',
    coreSummary: '对出血目标强化牵引与魔刃连击',
    coreStats: { physCritPct: 4 },
    a1Id: 'ds_a1_greedy_demon',
    a1Name: '贪婪之手',
    a1Summary: caption("链刃击叠加狂暴魔威增伤"),
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'blood_slash_mega' }),
    a2Id: 'ds_a2_daios_wrath',
    a2Name: '魔人支配',
    a2Summary: caption("攻击周期唤出狱将魔刃追击"),
    a2Proc: stdA2Strike('dark', 'blood_slash_mega', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'ds_a3_deicide_origin',
    a3Name: '极境 · 链刃使',
    a3Upgrades: [
      upg('ds_a', '链刃·破'),
      upg('ds_s', '链刃·舞'),
    ],
  },

  // 24. Rogue (刺客)
  {
    jobId: 'rogue',
    masteryId: 'rog_dagger_twin_mastery',
    masteryName: '匕首 / 双剑精通',
    masterySummary: '匕首冷却 -10% & 攻速 +10%；双剑终结追击暴伤 +10%',
    weaponBranches: [
      { weaponSubTypes: ['dagger'], statMods: { cooldownReductionPct: 10, attackSpeedPct: 10 }, summary: '匕首：高速连击与终结冷却缩减' },
      { weaponSubTypes: ['twin_blade'], statMods: { critDmgPct: 10, physCritPct: 5 }, summary: '双剑：高倍率终结爆发暴伤' },
    ],
    coreId: 'rog_core_swift_shadow',
    coreName: '迅影 · 连击点精通',
    coreSummary: '无色技 +2 星、翻滚/空跃 +1 星，驱动差异化 Hit End',
    coreStats: { attackSpeedPct: 8, physCritPct: 5 },
    a1Id: 'rog_a1_moon_arc',
    a1Name: '月弧',
    a1Summary: '高速突袭叠加月影暗杀增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'dagger_flash' }),
    a2Id: 'rog_a2_hit_end_mastery',
    a2Name: '终结追击 · 极',
    a2Summary: '连击命中周期触发星芒残影切割追击',
    a2Proc: stdA2Strike(undefined, 'cross_slash', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'rog_a3_alcyone_origin',
    a3Name: '匿影 · 夜刺客',
    a3Upgrades: [
      upg('rog_a', '踏空击'),
      upg('rog_s', '绝脉击'),
    ],
  },

  // 25. Kunoichi (忍者)
  {
    jobId: 'kunoichi',
    masteryId: 'kun_chakra_mastery',
    masteryName: '苦无掌握',
    masterySummary: '苦无火强 +14、结印冷却 -8% 与残影术协同',
    weaponBranches: [
      { weaponSubTypes: ['chakra_weapon'], statMods: { elemDamageBonus: 14, cooldownReductionPct: 8, castSpeedPct: 8 }, summary: caption("苦无：焰术结印加速与火强 +14") },
      { weaponSubTypes: ['dagger', 'twin_blade'], statMods: { castSpeedPct: 6 }, summary: '匕首/双剑：忍术基础修正' },
    ],
    coreId: 'kun_core_shadow_clone',
    coreName: '影术 · 残影术',
    coreSummary: '6 层 180t 留影代放，上限 4 具第 5 具溢出全额结算',
    coreStats: { elemDamageBonus: 10 },
    a1Id: 'kun_a1_dark_shadow',
    a1Name: '残焰星',
    a1Summary: caption("焰术命中叠加暗炎印记增伤"),
    // Single-track fire fields and full-seal replays increase the weight of
    // upgraded ninjutsu in the 60-second rotation. Five stacks total 9.5%.
    a1Proc: stdA1Stack('on_hit', { perStackPct: 1.9, vfx: 'blood_eruption' }),
    a2Id: 'kun_a2_yasakani_mirror',
    a2Name: '月牙玉与日轮镜',
    a2Summary: caption("解锁残影自动满印，并周期触发焰术莲华爆裂追击"),
    a2Proc: stdA2Strike('fire', 'blood_eruption', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a2KunoichiAutoFullSeal: true,
    a3Id: 'kun_a3_shiranui_origin',
    a3Name: '匿影 · 焰忍',
    a3Upgrades: [
      upg('kun_a', '焰术·火球'),
      upg('kun_s', '焰术·旋风'),
    ],
  },

  // 26. Dark Knight (黑暗武士)
  {
    jobId: 'dark_knight',
    masteryId: 'dk_omni_sword_mastery',
    masteryName: '黑暗全剑精通',
    masterySummary: caption("光剑冷却 -10% / 太刀攻速 +8% / 巨剑暴伤 +8% / 短赤蛇剑将攻 +8%"),
    weaponBranches: [
      { weaponSubTypes: ['lightsabre'], statMods: { cooldownReductionPct: 10, attackSpeedPct: 8 }, summary: '光剑：双页排链冷却 -10%' },
      { weaponSubTypes: ['katana'], statMods: { attackSpeedPct: 8, physCritPct: 4 }, summary: '太刀：高速切链输出' },
      { weaponSubTypes: ['zanbato'], statMods: { critDmgPct: 8 }, summary: '巨剑：六阶 200% 终结暴伤' },
      { weaponSubTypes: ['short_sword', 'bludgeon'], statMods: { elemDamageBonus: 12 }, summary: '短剑/钝器：时空暗强增幅' },
    ],
    coreId: 'dk_core_time_energy',
    coreName: '时空断层',
    coreSummary: '双页排链积累 5 格时间能量驱动单槽 6 阶 200% 跳发',
    coreStats: { physCritPct: 4, magCritPct: 4 },
    a1Id: 'dk_a1_time_stop',
    a1Name: '时空自觉',
    a1Summary: '连招推进叠加时空增幅',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'abyss_cleave' }),
    a2Id: 'dk_a2_dimension_rift',
    a2Name: '次元融合',
    a2Summary: '时空连斩周期撕裂次元暗雷追击',
    a2Proc: stdA2Strike('dark', 'abyss_cleave', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'dk_a3_creator_origin',
    a3Name: '极境 · 隙时剑客',
    a3Upgrades: [
      upg('dk_a', '暗流迸发'),
      upg('dk_s', '影刃波'),
    ],
  },

  // 27. Vanguard (征战者)
  {
    jobId: 'vanguard',
    masteryId: 'van_halberd_mastery',
    masteryName: '战戟精通',
    masterySummary: '战戟高横扫范围、暴伤 +8% 与猛攻霸体协同',
    weaponBranches: [
      { weaponSubTypes: ['halberd'], statMods: { critDmgPct: 8, physCritPct: 5 }, summary: '战戟：重戟横扫与战戟猛攻暴伤加成' },
      { weaponSubTypes: ['long_lance'], statMods: { attackSpeedPct: 8 }, summary: '长枪：快速穿刺连招' },
    ],
    coreId: 'van_core_impact_smash',
    coreName: '战戟猛攻 · 精通',
    coreSummary: '3 层 210t 独立 11t 战戟猛攻双向柔化，完全解耦大招冷却',
    coreStats: { physCritPct: 4 },
    a1Id: 'van_a1_warlord_spirit',
    a1Name: '无退战戟',
    a1Summary: '战戟猛攻与横扫叠加斗魂战意增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'slash_arc' }),
    a2Id: 'van_a2_demonic_unleash',
    a2Name: '魔枪支配',
    a2Summary: '战戟重劈周期引发霸王血浪追击',
    a2Proc: stdA2Strike(undefined, 'blood_slash_mega', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'van_a3_warlord_origin',
    a3Name: '百战 · 陷阵戟士',
    a3Upgrades: [
      upg('van_a', '扫膛戟'),
      upg('van_s', '震山戟'),
    ],
  },

  // 28. Elven Knight (精灵骑士)
  {
    jobId: 'elven_knight',
    masteryId: 'ek_zanbato_shield_mastery',
    masteryName: '巨剑与盾牌精通',
    masterySummary: '巨剑高物攻与剑盾节奏格挡；独角兽骑乘霸体分伤 35%',
    weaponBranches: [
      { weaponSubTypes: ['zanbato'], statMods: { critDmgPct: 8, physCritPct: 4 }, summary: '巨剑：剑盾重斩与连锁暴伤加成' },
      { weaponSubTypes: ['katana', 'short_sword', 'bludgeon'], statMods: { attackSpeedPct: 6 }, summary: '太刀/短剑/钝器：轻快切链修正' },
    ],
    coreId: 'ek_core_chain_rush',
    coreName: '盾剑追击 · 节奏精通',
    coreSummary: caption("双绿区 [0.15..0.25, 0.56..0.68]、1C~3C 允许空挥、盾剑突袭耗 C 核爆"),
    coreStats: { physCritPct: 4 },
    a1Id: 'ek_a1_forest_oath',
    a1Name: '自然之契',
    a1Summary: '自然圣盾与剑盾连击叠加自然之力增伤',
    a1Proc: stdA1Stack('on_hit', { perStackPct: 2.1, vfx: 'ek_chain_rush_burst' }),
    a2Id: 'ek_a2_gaia_blessing',
    a2Name: '森林的赠礼',
    a2Summary: caption("盾剑突袭与骑乘突刺周期引发大地圣光追击"),
    a2Proc: stdA2Strike('light', 'nova_burst', { icdTicks: 42, chance: 0.9, value: 0.088 }),
    a3Id: 'ek_a3_gaia_origin',
    a3Name: '朝晖 · 森盾骑士',
    a3Upgrades: [
      upg('ek_a', '破兵轮'),
      upg('ek_s', '奔怒冲撞'),
    ],
  },
];

function compilePassiveTreeForRecipe(r: BaseJobPassiveRecipe): readonly ClassPassiveSpec[] {
  const list: ClassPassiveSpec[] = [
    {
      id: r.masteryId,
      jobId: r.jobId,
      tier: 'weapon_mastery',
      name: r.masteryName,
      unlockLevel: 15,
      spCostPerLevel: 20,
      maxLevel: 10,
      weaponBranches: r.weaponBranches,
      summary: r.masterySummary,
    },
    {
      id: r.coreId,
      jobId: r.jobId,
      tier: 'class_core',
      name: r.coreName,
      unlockLevel: 25,
      spCostPerLevel: 20,
      maxLevel: 10,
      baseStats: r.coreStats,
      procHook: r.coreProc,
      summary: r.coreSummary,
    },
    {
      id: r.a1Id,
      jobId: r.jobId,
      tier: 'awakening_1',
      name: r.a1Name,
      unlockLevel: 50,
      autoGrantAtAwakeningTier: 1,
      maxOptionalSpLevels: AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      spCostPerLevel: AWAKENING_PASSIVE_OPTIONAL_SP_COST,
      maxLevel: 1 + AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      baseStats: { baseSkillAttackPct: 10 },
      procHook: r.a1Proc,
      ...(r.a1SharesWmSteel ? { sharesWmSteelStrikeSource: true } : {}),
      summary: r.a1Summary,
    },
    {
      id: r.a2Id,
      jobId: r.jobId,
      tier: 'awakening_2',
      name: r.a2Name,
      unlockLevel: 75,
      autoGrantAtAwakeningTier: 2,
      maxOptionalSpLevels: AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      spCostPerLevel: AWAKENING_PASSIVE_OPTIONAL_SP_COST,
      maxLevel: 1 + AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      baseStats: { baseSkillAttackPct: 14 },
      procHook: r.a2Proc,
      ...(r.a2CancelPoolRegenMult ? { cancelPoolRegenMult: r.a2CancelPoolRegenMult } : {}),
      ...(r.a2KunoichiAutoFullSeal ? { unlocksKunoichiAutoFullSeal: true } : {}),
      ...(r.a2WitchSageStone ? { unlocksWitchSageStoneDetached: true } : {}),
      summary: r.a2Summary,
    },
    {
      id: r.a3Id,
      jobId: r.jobId,
      tier: 'awakening_3',
      name: r.a3Name,
      unlockLevel: 85,
      autoGrantAtAwakeningTier: 3,
      maxOptionalSpLevels: AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      spCostPerLevel: AWAKENING_PASSIVE_OPTIONAL_SP_COST,
      maxLevel: 1 + AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      baseStats: { baseSkillAttackPct: 20 },
      awakening3Upgrades: r.a3Upgrades,
      summary: '基础技能攻击力 +20%，以下招式另受强化',
    },
  ];
  return Object.freeze(list);
}

export const CLASS_PASSIVE_TREE_V36: Readonly<Partial<Record<PlayableJobId, readonly ClassPassiveSpec[]>>> =
  Object.freeze(
    Object.fromEntries(
      BASE_28_RECIPES.map((r) => [r.jobId, compilePassiveTreeForRecipe(r)]),
    ) as Partial<Record<PlayableJobId, readonly ClassPassiveSpec[]>>,
  );

const voyagePassiveCacheV36 = new Map<PlayableJobId, readonly ClassPassiveSpec[]>();

/** Retrieve full ClassPassiveSpec list for any playable job (Layer-1 Voyages include signaturePassive + T3 parent weapon mastery). */
export function getClassPassivesForJobV36(jobId: PlayableJobId): readonly ClassPassiveSpec[] {
  const exact = CLASS_PASSIVE_TREE_V36[jobId];
  if (exact) return exact;
  if (jobId === 'slayer_novice') return [];
  const cached = voyagePassiveCacheV36.get(jobId);
  if (cached) return cached;

  const list: ClassPassiveSpec[] = [];
  const ov = getVoyageDerivativeOverrideV36(jobId);
  if (ov) {
    if (ov.inheritProfessionHandlerFrom) {
      const parentTree = CLASS_PASSIVE_TREE_V36[ov.inheritProfessionHandlerFrom];
      const parentMastery = parentTree?.find((p) => p.tier === 'weapon_mastery');
      if (parentMastery) {
        list.push({
          ...parentMastery,
          id: `${jobId}_inherited_${parentMastery.id}`,
          jobId,
        });
      }
    }
    list.push(ov.signaturePassive);
  }

  // Voyage schools inherit deterministic 1A/2A/3A awakening passive baseline (1.10*1.14*1.20 + mechanism uplift)
  list.push(
    {
      id: `voy_${jobId}_a1`,
      jobId,
      tier: 'awakening_1',
      name: '流派一觉印记',
      unlockLevel: 50,
      autoGrantAtAwakeningTier: 1,
      maxOptionalSpLevels: AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      spCostPerLevel: AWAKENING_PASSIVE_OPTIONAL_SP_COST,
      maxLevel: 6,
      baseStats: { baseSkillAttackPct: 10 },
      procHook: stdA1Stack('on_hit', { perStackPct: 2.1 }),
      summary: '远航流派一次觉醒机制被动',
    },
    {
      id: `voy_${jobId}_a2`,
      jobId,
      tier: 'awakening_2',
      name: '流派二觉协同',
      unlockLevel: 75,
      autoGrantAtAwakeningTier: 2,
      maxOptionalSpLevels: AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      spCostPerLevel: AWAKENING_PASSIVE_OPTIONAL_SP_COST,
      maxLevel: 6,
      baseStats: { baseSkillAttackPct: 14 },
      procHook: stdA2Strike(undefined, 'nova_burst', { icdTicks: 42, chance: 0.9, value: 0.088 }),
      ...(jobId === 'glass_boxer' ? { cancelPoolRegenMult: { gb_dry_out: 2 / 3 } } : {}),
      summary: '远航流派二次觉醒机制被动',
    },
    {
      id: `voy_${jobId}_a3`,
      jobId,
      tier: 'awakening_3',
      name: '流派真觉极境',
      unlockLevel: 85,
      autoGrantAtAwakeningTier: 3,
      maxOptionalSpLevels: AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS,
      spCostPerLevel: AWAKENING_PASSIVE_OPTIONAL_SP_COST,
      maxLevel: 6,
      baseStats: { baseSkillAttackPct: 20 },
      summary: '远航流派三次觉醒被动',
    },
  );
  const frozen = Object.freeze(list);
  voyagePassiveCacheV36.set(jobId, frozen);
  return frozen;
}

export function getClassPassiveByIdV36(
  jobId: PlayableJobId,
  passiveId: string,
): ClassPassiveSpec | undefined {
  return getClassPassivesForJobV36(jobId).find((p) => p.id === passiveId);
}

/**
 * Compute effective level of a ClassPassiveSpec:
 * - Awakening passives auto-grant free Lv.1 once `awakeningTier >= autoGrantAtAwakeningTier`,
 *   plus 0..5 optional SP levels stored in `skillSpLevels[spec.id]`.
 */
export function getEffectiveClassPassiveLevelV36(
  spec: ClassPassiveSpec,
  awakeningTier: number,
  optionalSpLevelsById?: Readonly<Record<string, number>>,
): number {
  if (spec.autoGrantAtAwakeningTier !== undefined) {
    if (awakeningTier < spec.autoGrantAtAwakeningTier) return 0;
    const optCap = spec.maxOptionalSpLevels ?? AWAKENING_PASSIVE_MAX_OPTIONAL_LEVELS;
    const extra = Math.max(0, Math.min(optCap, Math.floor(optionalSpLevelsById?.[spec.id] ?? 0)));
    return 1 + extra;
  }
  const stored = optionalSpLevelsById?.[spec.id];
  return stored !== undefined ? Math.max(1, Math.min(spec.maxLevel, Math.floor(stored))) : 1;
}

export interface ClassPassiveProcStateEntry {
  stacks: number;
  decayRemainingTicks: number;
  icdRemainingTicks: number;
  accumulatedDamage: number;
}

export interface ClassPassiveDamageSnapshotV36 {
  /** Independent multiplicative skill attack ratios (pushed to `skillAttackMultipliers`). */
  skillAtkMults: number[];
  physCritPct: number;
  magCritPct: number;
  critDmgPct: number;
  attackSpeedPct: number;
  castSpeedPct: number;
  cooldownReductionPct: number;
  elemDamageBonus: number;
  extraPctDefPen: number;
}

export interface ClassPassiveProcStrikeEventV36 {
  passiveId: string;
  passiveName: string;
  damage: number;
  element: ElementType | null;
  statusInflict?: SkillStatusInflict;
  vfxType: string;
}

export interface ClassPassivesCrossRoomSnapshot {
  procStates: Record<string, ClassPassiveProcStateEntry>;
  asuraSealRegenTimer: number;
}

function hashStr32(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h | 0;
}

/**
 * Unified 60Hz deterministic ClassPassivesRuntime shared by CombatSimulation & DungeonRunEngine.
 * Strictly gated on `weaponRules >= 36` (rules <= 35 stays 100% untouched!).
 */
export class ClassPassivesRuntime {
  public stackRevision: 0 | CombatRevisionV36 = V36_COMBAT_REVISION;
  private procStates = new Map<string, ClassPassiveProcStateEntry>();
  private asuraSealRegenTimer = 0;

  public reset(): void {
    this.procStates.clear();
    this.asuraSealRegenTimer = 0;
  }

  public resetRoomTransient(): void {
    for (const st of this.procStates.values()) {
      st.accumulatedDamage = 0;
    }
  }

  private getOrCreateState(id: string): ClassPassiveProcStateEntry {
    let st = this.procStates.get(id);
    if (!st) {
      st = { stacks: 0, decayRemainingTicks: 0, icdRemainingTicks: 0, accumulatedDamage: 0 };
      this.procStates.set(id, st);
    }
    return st;
  }

  public getProcState(passiveId: string): Readonly<ClassPassiveProcStateEntry> | undefined {
    return this.procStates.get(passiveId);
  }

  /** Step 60Hz timers (proc ICDs, stack decays, and Asura 240t auto seal regen). */
  public stepTick(params: {
    jobId: PlayableJobId;
    weaponSubType: WeaponSubType;
    weaponRules: number;
    onAsuraSealRegen?: () => void;
  }): void {
    if (params.weaponRules < 36) return;
    for (const st of this.procStates.values()) {
      if (st.icdRemainingTicks > 0) st.icdRemainingTicks -= 1;
      if (st.decayRemainingTicks > 0) {
        st.decayRemainingTicks -= 1;
        if (st.decayRemainingTicks <= 0) {
          st.stacks = 0;
        }
      }
    }
    // Asura weapon mastery: auto-regenerate 1 Wave Manifestation Brand every 240t (4.0s)
    if (
      params.jobId === 'asura' &&
      (params.weaponSubType === 'short_sword' || params.weaponSubType === 'katana')
    ) {
      this.asuraSealRegenTimer += 1;
      if (this.asuraSealRegenTimer >= 240) {
        this.asuraSealRegenTimer = 0;
        params.onAsuraSealRegen?.();
      }
    }
  }

  /** Collect dynamic cancel pool regen multipliers (e.g. SM katana -> sm_imperial 0.625 = 150t; Monk 2A -> monk_dry_out 2/3 = 240t). */
  public getCancelPoolRegenMults(params: {
    jobId: PlayableJobId;
    weaponSubType: WeaponSubType;
    awakeningTier: number;
    weaponRules: number;
    includeAwakeningPassives?: boolean;
  }): Record<string, number> {
    const out: Record<string, number> = {};
    if (params.weaponRules < 36) return out;
    const includeAwk = params.includeAwakeningPassives !== false;
    const specs = getClassPassivesForJobV36(params.jobId);
    for (const spec of specs) {
      if (spec.autoGrantAtAwakeningTier !== undefined) {
        if (!includeAwk || params.awakeningTier < spec.autoGrantAtAwakeningTier) continue;
        if (spec.cancelPoolRegenMult) {
          for (const [poolId, m] of Object.entries(spec.cancelPoolRegenMult)) {
            out[poolId] = (out[poolId] ?? 1) * m;
          }
        }
      }
      if (spec.weaponBranches) {
        for (const br of spec.weaponBranches) {
          if (!br.weaponSubTypes.includes(params.weaponSubType) || !br.cancelPoolRegenMult) continue;
          for (const [poolId, m] of Object.entries(br.cancelPoolRegenMult)) {
            out[poolId] = (out[poolId] ?? 1) * m;
          }
        }
      }
    }
    return out;
  }

  /** True when Kunoichi 2A passive unlocks automatic full-seal on shadow clones. */
  public hasKunoichiAutoFullSeal(
    jobId: PlayableJobId,
    awakeningTier: number,
    weaponRules: number,
    includeAwakeningPassives = true,
  ): boolean {
    if (weaponRules < 36 || !includeAwakeningPassives || jobId !== 'kunoichi') return false;
    return getClassPassivesForJobV36(jobId).some(
      (s) => s.unlocksKunoichiAutoFullSeal && awakeningTier >= (s.autoGrantAtAwakeningTier ?? 2),
    );
  }

  /** True when Witch 2A Sage Stone converts furnace/drill to detached devices (bypassing mount ride bar). */
  public hasWitchSageStoneDetached(
    jobId: PlayableJobId,
    awakeningTier: number,
    weaponRules: number,
    includeAwakeningPassives = true,
  ): boolean {
    if (weaponRules < 36 || !includeAwakeningPassives || jobId !== 'witch') return false;
    return getClassPassivesForJobV36(jobId).some(
      (s) => s.unlocksWitchSageStoneDetached && awakeningTier >= (s.autoGrantAtAwakeningTier ?? 2),
    );
  }

  /** Collect Stage-1 `passiveFormPatches` for `SkillModifierPipeline` (weapon branches + 3A small-skill upgrades!). */
  public collectCastFormPatches(params: {
    jobId: PlayableJobId;
    skillId: string;
    weaponSubType: WeaponSubType;
    awakeningTier: number;
    weaponRules: number;
    includeAwakeningPassives?: boolean;
  }): Array<{ id: string; patch: WeaponAndStanceMorphPatchV36 }> {
    if (params.weaponRules < 36) return [];
    const includeAwk = params.includeAwakeningPassives !== false;
    const patches: Array<{ id: string; patch: WeaponAndStanceMorphPatchV36 }> = [];
    for (const spec of getClassPassivesForJobV36(params.jobId)) {
      if (spec.weaponBranches) {
        for (const br of spec.weaponBranches) {
          if (!br.weaponSubTypes.includes(params.weaponSubType) || !br.skillFormPatches) continue;
          const p = br.skillFormPatches[params.skillId];
          if (p) patches.push({ id: `${spec.id}:${params.weaponSubType}:${params.skillId}`, patch: p });
        }
      }
      if (
        includeAwk &&
        spec.awakening3Upgrades &&
        params.awakeningTier >= (spec.autoGrantAtAwakeningTier ?? 3)
      ) {
        for (const up of spec.awakening3Upgrades) {
          if (up.targetSkillId === params.skillId) {
            patches.push({ id: `${spec.id}:a3:${params.skillId}`, patch: up.formPatch });
          }
        }
      }
    }
    return patches;
  }

  /**
   * Collect current passive multipliers & stat bonuses for damage & cast calculations (weaponRules >= 36).
   * - Includes weapon mastery & class core when `includeCorePassives !== false`.
   * - Includes 1A/2A/3A passives ONLY when `includeAwakeningPassives !== false` AND `awakeningTier >= tier`.
   * - Weapon Master 1A Steel Strike NEVER adds a duplicate +8% on top of WS-0 #5!
   */
  public collectDamageModifiers(params: {
    jobId: PlayableJobId;
    weaponSubType: WeaponSubType;
    awakeningTier: number;
    weaponRules: number;
    optionalSpLevelsById?: Readonly<Record<string, number>>;
    includeAwakeningPassives?: boolean;
    includeCorePassives?: boolean;
    hpRatio?: number;
  }): ClassPassiveDamageSnapshotV36 {
    const out: ClassPassiveDamageSnapshotV36 = {
      skillAtkMults: [],
      physCritPct: 0,
      magCritPct: 0,
      critDmgPct: 0,
      attackSpeedPct: 0,
      castSpeedPct: 0,
      cooldownReductionPct: 0,
      elemDamageBonus: 0,
      extraPctDefPen: 0,
    };
    if (params.weaponRules < 36) return out;

    const includeAwk = params.includeAwakeningPassives !== false;
    const includeCore = params.includeCorePassives !== false;
    const specs = getClassPassivesForJobV36(params.jobId);

    const addBlock = (b: PassiveStatModBlock | undefined) => {
      if (!b) return;
      if (b.baseSkillAttackPct) out.skillAtkMults.push(b.baseSkillAttackPct / 100);
      if (b.physCritPct) out.physCritPct += b.physCritPct;
      if (b.magCritPct) out.magCritPct += b.magCritPct;
      if (b.critDmgPct) out.critDmgPct += b.critDmgPct;
      if (b.attackSpeedPct) out.attackSpeedPct += b.attackSpeedPct;
      if (b.castSpeedPct) out.castSpeedPct += b.castSpeedPct;
      if (b.cooldownReductionPct) out.cooldownReductionPct += b.cooldownReductionPct;
      if (b.elemDamageBonus) out.elemDamageBonus += b.elemDamageBonus;
    };

    for (const spec of specs) {
      const isAwakening = spec.autoGrantAtAwakeningTier !== undefined;
      if (isAwakening) {
        if (!includeAwk) continue;
        const effLv = getEffectiveClassPassiveLevelV36(
          spec,
          params.awakeningTier,
          params.optionalSpLevelsById,
        );
        if (effLv <= 0) continue;
        const optExtraLv = Math.max(0, effLv - 1);
        const basePct = (spec.baseStats?.baseSkillAttackPct ?? 0) + optExtraLv * AWAKENING_PASSIVE_PER_OPTIONAL_LV_PCT;
        if (basePct > 0) out.skillAtkMults.push(basePct / 100);
        if (spec.baseStats) {
          addBlock({ ...spec.baseStats, baseSkillAttackPct: 0 });
        }

        // Apply active procHook buffs/auras (real stack/decay state!)
        if (spec.procHook) {
          const st = this.procStates.get(spec.id);
          if (st && st.stacks > 0 && st.decayRemainingTicks > 0) {
            if (spec.procHook.effectKind === 'stacking_stat_buff') {
              // The spin and rapid-punch timings changed the 60 s rotation.
              // Replays retain the stack values that were live when recorded.
              let perStack=spec.procHook.value;
              if (this.stackRevision < 2 && spec.id === 'kun_a1_dark_shadow') perStack=2.1;
              if (this.stackRevision < 3 && spec.id === 'mk_a1_dry_out') perStack=2.1;
              if (this.stackRevision < 3 && spec.id === 'witch_a1_success_premonition') perStack=2.6;
              out.skillAtkMults.push((st.stacks * perStack) / 100);
            } else if (spec.procHook.effectKind === 'defense_shred_aura') {
              out.extraPctDefPen = Math.max(out.extraPctDefPen, spec.procHook.value);
            } else if (spec.procHook.effectKind === 'damage_mult_by_hp_loss') {
              const hpLossBonus = Math.max(0, Math.min(0.04, (1 - (params.hpRatio ?? 1)) * 0.06));
              out.skillAtkMults.push((st.stacks * spec.procHook.value) / 100 + hpLossBonus);
            }
          }
        }
      } else {
        if (!includeCore) continue;
        addBlock(spec.baseStats);
        if (spec.weaponBranches) {
          for (const br of spec.weaponBranches) {
            if (br.weaponSubTypes.includes(params.weaponSubType)) {
              addBlock(br.statMods);
            }
          }
        }
      }
    }

    return out;
  }

  /**
   * Evaluate passive proc hooks on confirmed hit (strictly using `rng.combat` for chance rolls,
   * obeying real `icdTicks`, `maxStacks`, `stackDecayTicks`, and returning any `extra_elemental_strike` bursts!).
   */
  public onHitConfirmed(params: {
    jobId: PlayableJobId;
    awakeningTier: number;
    weaponRules: number;
    mainDamage: number;
    isCrit: boolean;
    isBackAttack: boolean;
    targetStatuses: readonly StatusType[];
    rng: SeededPRNG;
    includeAwakeningPassives?: boolean;
  }): ClassPassiveProcStrikeEventV36[] {
    if (params.weaponRules < 36 || params.mainDamage <= 0) return [];
    const includeAwk = params.includeAwakeningPassives !== false;
    const strikes: ClassPassiveProcStrikeEventV36[] = [];
    const specs = getClassPassivesForJobV36(params.jobId);

    for (const spec of specs) {
      if (!spec.procHook) continue;
      if (spec.autoGrantAtAwakeningTier !== undefined) {
        if (!includeAwk || params.awakeningTier < spec.autoGrantAtAwakeningTier) continue;
      }
      const hook = spec.procHook;
      const condMatch =
        hook.condition === 'always' ||
        hook.condition === 'on_hit' ||
        (hook.condition === 'on_crit' && params.isCrit) ||
        (hook.condition === 'on_back_attack' && params.isBackAttack) ||
        (hook.condition === 'on_status_target' &&
          (!hook.requireTargetStatus || params.targetStatuses.includes(hook.requireTargetStatus)));
      if (!condMatch) continue;

      const st = this.getOrCreateState(spec.id);
      if (hook.effectKind === 'extra_elemental_strike') {
        st.accumulatedDamage += params.mainDamage;
      }
      if (st.icdRemainingTicks > 0) continue;

      const chance = hook.chance ?? 1.0;
      const rolled = chance >= 1.0 ? true : params.rng.chance(chance);
      if (!rolled) continue;

      st.icdRemainingTicks = Math.max(1, hook.icdTicks);
      if (
        hook.effectKind === 'stacking_stat_buff' ||
        hook.effectKind === 'defense_shred_aura' ||
        hook.effectKind === 'damage_mult_by_hp_loss'
      ) {
        const cap = Math.max(1, hook.maxStacks ?? 1);
        st.stacks = Math.min(cap, st.stacks + 1);
        st.decayRemainingTicks = Math.max(60, hook.stackDecayTicks ?? 360);
      } else if (hook.effectKind === 'extra_elemental_strike') {
        const windowDmg = Math.max(params.mainDamage, st.accumulatedDamage);
        st.accumulatedDamage = 0;
        const strikeDmg = Math.max(1, Math.round(windowDmg * hook.value));
        strikes.push({
          passiveId: spec.id,
          passiveName: spec.name,
          damage: strikeDmg,
          element: hook.element ?? null,
          statusInflict: hook.statusInflict,
          vfxType: hook.vfxType ?? 'nova_burst',
        });
      }
    }

    return strikes;
  }

  public exportCrossRoomStateV36(): ClassPassivesCrossRoomSnapshot {
    const out: Record<string, ClassPassiveProcStateEntry> = {};
    for (const [k, v] of this.procStates.entries()) {
      out[k] = { ...v };
    }
    return {
      procStates: out,
      asuraSealRegenTimer: this.asuraSealRegenTimer,
    };
  }

  public importCrossRoomStateV36(snap: ClassPassivesCrossRoomSnapshot | null | undefined): void {
    if (!snap) return;
    this.procStates.clear();
    if (snap.procStates) {
      for (const [k, v] of Object.entries(snap.procStates)) {
        this.procStates.set(k, {
          stacks: v.stacks | 0,
          decayRemainingTicks: v.decayRemainingTicks | 0,
          icdRemainingTicks: v.icdRemainingTicks | 0,
          accumulatedDamage: v.accumulatedDamage | 0,
        });
      }
    }
    if (typeof snap.asuraSealRegenTimer === 'number') {
      this.asuraSealRegenTimer = Math.max(0, snap.asuraSealRegenTimer | 0);
    }
  }

  public appendHash(words: number[], weaponRules: number): void {
    if (weaponRules < 36) return;
    const keys = Array.from(this.procStates.keys()).sort();
    words.push(this.asuraSealRegenTimer | 0, keys.length >>> 0);
    for (const k of keys) {
      const st = this.procStates.get(k)!;
      words.push(
        hashStr32(k),
        st.stacks | 0,
        st.decayRemainingTicks | 0,
        st.icdRemainingTicks | 0,
        st.accumulatedDamage | 0,
      );
    }
  }
}
