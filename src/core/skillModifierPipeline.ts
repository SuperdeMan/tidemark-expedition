import { caption } from './displayNames';
// src/core/skillModifierPipeline.ts — WS-4 §5 Compilation-Forward Data-Driven TP / CP / Chronicle Pipeline (weaponRules >= 36)
// Single-pass, non-recursive, cast-local cloning only; never mutates shared skill templates or historical JSON.

import type { BuildTransformId, BuildTransformMode } from './buildTransforms';
import { applyTimelineTp, extendBloodPillar, genericTpPatch } from './skillTpForms';
import { FIXED_FPS } from './physics';
import type { PlayableJobId } from './progression';
import {
  validateSkillFormSpecV36, detachedFormV36,
  type CompositePhaseSpec,
  type SecondaryTriggerSpec,
  type SkillCastModifierHookV36,
  type SkillFormSpecV36,
  type UnifiedFieldSpecV36,
  type WeaponAndStanceMorphPatchV36,
} from './skillPrimitives';
import type { WeaponRulesV36 } from './skillRoster';
import type { ClassId, SkillDefinition, SkillHitEvent } from './types';

export interface SkillModifierPatch extends WeaponAndStanceMorphPatchV36 {
  areaScaleMult?: number;
  chargeTicksMult?: number;
  chainCountDelta?: number;
  barrageWavesDelta?: number;
  maxHitsPerTargetDelta?: number;
  fieldMaxInstancesDelta?: number;
  fieldSplitSpawnCount?: number;
  convertToDetachedField?: UnifiedFieldSpecV36;
  secondaryTriggerOverride?: SecondaryTriggerSpec | null;
  instantBurstOnFirstHit?: boolean;
  cooldownMult?: number;
  refundColorlessCube?: number;
  compositePhasesOverride?: readonly CompositePhaseSpec[];
}

export interface TpMorphSpec {
  skillId: string;
  perLevelDamagePct?: number;
  milestones: readonly {
    minTpLevel: 1 | 2 | 3 | 4 | 5;
    patch: SkillModifierPatch;
    summary: string;
  }[];
}

export interface BuildMorphRegistryEntry {
  itemId: string;
  sourceKind: 'cp' | 'ov9';
  jobId: PlayableJobId;
  targetSkillId: string;
  legacyTransformId?: BuildTransformId;
  allowedModes: readonly ('campaign' | 'dojo_real')[];
  absorbsLegacyExtraHit: boolean;
  budgetConservationMode: 'strict_sum' | 'bounded_bonus';
  maxTotalBudgetMult: number;
  patch: SkillModifierPatch;
  summary: string;
}

export interface CompiledSkillModifierResult {
  skill: SkillDefinition;
  formSpec: SkillFormSpecV36 | null;
  appliedPatchIds: string[];
  disabledReasons: Array<{ itemId: string; reason: string }>;
  areaScaleMult: number;
  cooldownMult: number;
  /** Pre-deduction colorless cube refund settled BEFORE resource validation & deduction. */
  refundColorlessCube: number;
  effectiveCubeCost: number;
  effectiveMpCost: number;
  effectiveCooldownTicks: number;
  absorbsLegacyExtraHit: boolean;
}

export interface SkillModifierPipelineInput {
  weaponRules: WeaponRulesV36;
  mode: BuildTransformMode;
  jobId: PlayableJobId;
  skill: SkillDefinition;
  baseFormSpec: SkillFormSpecV36 | null;
  tpLevel: number;
  activeChronicleId: string | null;
  equippedTalismanIds: readonly string[];
  disabledTransformIds?: readonly string[];
  bloodInstantMode?: 'legacy_q' | 'blood_sword_h';
  passiveFormPatches?: readonly { id: string; patch: WeaponAndStanceMorphPatchV36 }[];
  isStudioTimeline: boolean;
  /** Optional pre-computed base costs for engines passing weapon/buff-adjusted costs. */
  baseMpCost?: number;
  baseCubeCost?: number;
  baseCooldownTicks?: number;
  baseAreaScale?: number;
}

export interface SkillModifierPipeline {
  readonly tpMorphs: Readonly<Record<string, TpMorphSpec>>;
  readonly buildMorphs: readonly BuildMorphRegistryEntry[];
  compile(params: SkillModifierPipelineInput): CompiledSkillModifierResult;
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

// ============================================================================
// Stage 2 · TP Lv.1–5 Data-Driven Morph Milestones (Active in ALL modes incl. Arena)
// ============================================================================

export const V36_TP_MORPHS: Readonly<Record<string, TpMorphSpec>> = Object.freeze({
  wm_draw_sword_ex: {
    skillId: 'wm_draw_sword_ex',
    perLevelDamagePct: 10,
    milestones: [
      {
        minTpLevel: 3,
        patch: { areaScaleMult: 1.15 },
        summary: caption("TP Lv.3：月弧拔刀近斩与剑气范围 +15%"),
      },
      {
        minTpLevel: 5,
        patch: { chargeTicksMult: 0.72 },
        summary: caption("TP Lv.5：月弧拔刀蓄力所需帧数缩减至 72%"),
      },
    ],
  },
  voy_bell_keeper_W: {
    skillId: 'voy_bell_keeper_W',
    perLevelDamagePct: 10,
    milestones: [
      {
        minTpLevel: 3,
        patch: { areaScaleMult: 1.12 },
        summary: caption("TP Lv.3：原晶压缩炮爆裂范围 +12%"),
      },
      {
        minTpLevel: 5,
        patch: { chargeTicksMult: 0.75 },
        summary: caption("TP Lv.5：原晶压缩炮蓄力耗时缩减至 75%"),
      },
    ],
  },
  wm_draw_sword: {
    skillId: 'wm_draw_sword',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：拔刀式范围 +15%") },
      { minTpLevel: 5, patch: { chargeTicksMult: 0.72, areaScaleMult: 1.08 }, summary: 'TP Lv.5：拔刀蓄力耗时 ×0.72，剑气再扩 +8%' },
    ],
  },
  wm_illusion_sword_dance: {
    skillId: 'wm_illusion_sword_dance',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：残像剑舞斩击范围 +15%") },
      { minTpLevel: 5, patch: { channel: { tapSpeedupCap: 2.15 } }, summary: caption("TP Lv.5：残像剑舞连按加速上限 +0.35") },
    ],
  },
  wm_meteor_fall: {
    skillId: 'wm_meteor_fall',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：星雨剑范围 +15%") },
      { minTpLevel: 5, patch: { barrageWavesDelta: 1 }, summary: caption("TP Lv.5：星雨剑波次 +1") },
    ],
  },
  bz_blood_sword: {
    skillId: 'bz_blood_sword',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：赤潮血剑爆炸范围 +15%") },
      { minTpLevel: 5, patch: { cooldownMult: 0.92 }, summary: caption("TP Lv.5：赤潮血剑冷却 -8%") },
    ],
  },
  bz_outrage_break: {
    skillId: 'bz_outrage_break',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：震地崩裂血柱范围 +15%") },
      { minTpLevel: 5, patch: { field: { durationTicks: 112 } }, summary: 'TP Lv.5：延长岩浆喷发间隔，厄运血柱持续 112 帧（保持五次喷发）' },
    ],
  },
  asura_a: {
    skillId: 'asura_a',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15, maxHitsPerTargetDelta: 1 }, summary: caption("TP Lv.3：地裂潮刃范围 +15%、命中上限 +1") },
      { minTpLevel: 5, patch: { cooldownMult: 0.9 }, summary: caption("TP Lv.5：地裂潮刃冷却 -10%") },
    ],
  },
  asura_d: {
    skillId: 'asura_d',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { chainCountDelta: 1, areaScaleMult: 1.12 }, summary: caption("TP Lv.3：冰刃潮刃冰柱段数 +1、范围 +12%") },
      { minTpLevel: 5, patch: { chainCountDelta: 1 }, summary: caption("TP Lv.5：冰刃潮刃冰柱再 +1") },
    ],
  },
  asura_w: {
    skillId: 'asura_w',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：悬印珠范围 +15%") },
      { minTpLevel: 5, patch: { chargeTicksMult: 0.72 }, summary: caption("TP Lv.5：悬印珠蓄力耗时缩减至 72%") },
    ],
  },
  mechanic_a: {
    skillId: 'mechanic_a',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { fieldMaxInstancesDelta: 1 }, summary: caption("TP Lv.3：巡蜂 追击者同屏上限 +1") },
      { minTpLevel: 5, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.5：巡蜂 自爆范围 +15%") },
    ],
  },
  mechanic_s: {
    skillId: 'mechanic_s',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { fieldMaxInstancesDelta: 1 }, summary: caption("TP Lv.3：火种机 自爆者同屏上限 +1") },
      { minTpLevel: 5, patch: { areaScaleMult: 1.18 }, summary: caption("TP Lv.5：火种机 引爆半径 +18%") },
    ],
  },
  grappler_a: {
    skillId: 'grappler_a',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.25 }, summary: 'TP Lv.3：抓取冲击波半径 ×1.25' },
      { minTpLevel: 5, patch: { cooldownMult: 0.92 }, summary: 'TP Lv.5：抓取收招冷却 -8%' },
    ],
  },
  summoner_s: {
    skillId: 'summoner_s',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { fieldMaxInstancesDelta: 1 }, summary: 'TP Lv.3：召唤实例上限 +1' },
      { minTpLevel: 5, patch: { areaScaleMult: 1.15 }, summary: 'TP Lv.5：召唤攻击范围 +15%' },
    ],
  },
  summoner_d: {
    skillId: 'summoner_d',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { fieldMaxInstancesDelta: 1 }, summary: 'TP Lv.3：召唤实例上限 +1' },
      { minTpLevel: 5, patch: { areaScaleMult: 1.15 }, summary: 'TP Lv.5：召唤攻击范围 +15%' },
    ],
  },
  el_black_hole: {
    skillId: 'el_black_hole',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：暗涡坍缩吸附半径 +15%") },
      { minTpLevel: 5, patch: { chargeTicksMult: 0.72 }, summary: caption("TP Lv.5：暗涡坍缩蓄力耗时缩减至 72%") },
    ],
  },
  st_crushing_fist: {
    skillId: 'st_crushing_fist',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption('TP Lv.3：直冲拳冲击范围 +15%') },
      { minTpLevel: 5, patch: { cooldownMult: 0.9 }, summary: caption('TP Lv.5：直冲拳冷却 -10%') },
    ],
  },
  rg_headshot: {
    skillId: 'rg_headshot',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：定点重射贯通范围 +15%") },
      { minTpLevel: 5, patch: { cooldownMult: 0.9 }, summary: caption("TP Lv.5：定点重射冷却 -10%") },
    ],
  },
  mk_ducking_straight: {
    skillId: 'mk_ducking_straight',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：俯冲刺拳打击范围 +15%") },
      { minTpLevel: 5, patch: { cooldownMult: 0.9 }, summary: caption("TP Lv.5：俯冲刺拳冷却 -10%") },
    ],
  },
  kun_a: {
    skillId: 'kun_a',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：焰术忍术范围 +15%") },
      { minTpLevel: 5, patch: { chargeTicksMult: 0.72 }, summary: 'TP Lv.5：豪火球结印前摇缩短至 72%' },
    ],
  },
  ek_e: {
    skillId: 'ek_e',
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: { areaScaleMult: 1.15 }, summary: caption("TP Lv.3：盾剑突袭范围 +15%") },
      { minTpLevel: 5, patch: { cooldownMult: 0.92 }, summary: caption("TP Lv.5：盾剑突袭冷却 -8%") },
    ],
  },
});

/** Deterministic archetype TP milestone fallback for any Lv.<=70 active skill without an explicit V36_TP_MORPHS entry. */
export function resolveTpMorphSpecForSkillV36(
  skill: SkillDefinition,
  baseFormSpec: SkillFormSpecV36 | null,
): TpMorphSpec | null {
  if (Object.hasOwn(V36_TP_MORPHS, skill.id)) {
    return V36_TP_MORPHS[skill.id]!;
  }
  if (skill.unlockLevel >= 75 || ['X', 'R', 'T', 'Y'].includes(skill.slotKey)) return null;
  if (skill.skillOrigin === 'passive' || skill.skillOrigin === 'universal') return null;
  if (skill.buffEffect && skill.timeline.hits.length === 0 && !baseFormSpec?.field) return null;

  const lv3Patch=genericTpPatch(skill,baseFormSpec,3);
  const lv5Patch=genericTpPatch(skill,baseFormSpec,5);

  return {
    skillId: skill.id,
    perLevelDamagePct: 10,
    milestones: [
      { minTpLevel: 3, patch: lv3Patch, summary: `TP Lv.3：${skill.name} 首形态里程碑强化` },
      { minTpLevel: 5, patch: lv5Patch, summary: `TP Lv.5：${skill.name} 满级形态质变` },
    ],
  };
}

// ============================================================================
// Stage 3 & 4 · Complete CP01–CP08, OV01–OV04 & 28 Base Jobs × 3 Slots (84) Registry
// ============================================================================

const CP06_SNIPER_HIT: SkillHitEvent = {
  activeTicks: [0, 2],
  hitbox: { x: [-20, 460], y: [-76, 76], z: [0, 145] },
  damageMode: 'physical_percent',
  percentValue: 300,
  fixedValue: 0,
  basePoiseDamage: 3,
  hitstopMult: 0.35,
  hitstunTicks: 16,
  launch: { x: 24, y: 0, z: 0 },
  statusInflict: null,
  vfxType: 'laser_beam_sheet',
};

const CP06_SNIPER_FINISHER: SkillHitEvent = {
  ...CP06_SNIPER_HIT,
  percentValue: 600,
  basePoiseDamage: 6,
  hitstopMult: 0.95,
  hitstunTicks: 24,
  launch: { x: 90, y: 0, z: 60 },
};

/** Exact migrated CP01–CP08 & OV01–OV04 entries (zero special-case switches!). */
const LEGACY_12_BUILD_MORPHS: readonly BuildMorphRegistryEntry[] = [
  // CP01: Weapon Master W (3 attached + 7 detached hits share 4,900%).
  {
    itemId: 'voycp_weapon_master_W',
    sourceKind: 'cp',
    jobId: 'weapon_master',
    targetSkillId: 'wm_illusion_sword_dance',
    legacyTransformId: 'CP01',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      convertToDetachedField: {
        kind: 'hazard_zone',
        shape: 'circle',
        dedupeKey: 'cp01_wm_sword_phantom',
        openingPulses: 3,
        maxInstancesSameKind: 1,
        radiusPx: 185,
        durationTicks: 84,
        pulsePeriodTicks: 12,
        spawnOffsetX: 88,
        damageMode: 'physical_percent',
        perPulsePercent: 700,
        perPulseFixed: 0,
        perPulsePoise: 8,
        element: null,
        clearOnRoomExit: true,
        vfxType: 'slash_arc',
      },
    },
    summary: caption("CP01 剑气离身：第 3 段后留剑影原地完成余下 7 段（4900% 严格守恒），吸收旧 extraHitRatio 防双发"),
  },
  // CP02: Berserker H (血气之刃 -> 首击瞬爆，受 bloodInstantMode === 'blood_sword_h' 门控)
  {
    itemId: 'cp_blood_instant',
    sourceKind: 'cp',
    jobId: 'berserker',
    targetSkillId: 'bz_blood_sword',
    legacyTransformId: 'CP02',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      secondaryTriggerOverride: null,
      instantBurstOnFirstHit: true,
    },
    summary: 'CP02 血剑瞬爆：首击命中当刻全额引爆并取消延迟二段，总预算严格守恒',
  },
  // CP03: Asura E (不动明王阵 -> 脱手原地旋转维持，6 段 × 15600 = 93600 严格守恒静态 48000 + 基础阵 45600)
  {
    itemId: 'voycp_asura_E',
    sourceKind: 'cp',
    jobId: 'asura',
    targetSkillId: 'asura_e',
    legacyTransformId: 'CP03',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      convertToDetachedField: {
        kind: 'hazard_zone',
        shape: 'circle',
        dedupeKey: 'cp03_asura_agni_detached',
        maxInstancesSameKind: 1,
        radiusPx: 195,
        durationTicks: 108,
        pulsePeriodTicks: 18,
        spawnOffsetX: 82,
        damageMode: 'magical_fixed',
        perPulsePercent: 0,
        perPulseFixed: 15600,
        perPulsePoise: 9,
        element: 'fire',
        clearOnRoomExit: true,
        vfxType: 'magic_circle_base',
      },
    },
    summary: caption("CP03 阵法脱手：镇海法阵脱手原地旋转维持（93600 严格守恒），刻印仅启动扣一次，过门清空"),
  },
  // CP04: Brawler W (街头风暴 -> 脱手投掷装置，6 段 × 5667 ≈ 34000 严格守恒)
  {
    itemId: 'voycp_brawler_W',
    sourceKind: 'cp',
    jobId: 'brawler',
    targetSkillId: 'brawler_w',
    legacyTransformId: 'CP04',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      convertToDetachedField: {
        kind: 'turret',
        shape: 'circle',
        dedupeKey: 'cp04_brawler_junk_spin',
        maxInstancesSameKind: 1,
        radiusPx: 180,
        durationTicks: 96,
        pulsePeriodTicks: 16,
        spawnOffsetX: 74,
        damageMode: 'physical_fixed',
        perPulsePercent: 0,
        perPulseFixed: 5667,
        perPulsePoise: 8,
        element: null,
        clearOnRoomExit: true,
        vfxType: 'ground_slam',
      },
    },
    summary: caption("CP04 独立投掷：巷战风暴改为脱手装置持续投掷，不触发伏虎或重复投放"),
  },
  // CP05: Ranger E (双鹰回旋 -> 首返自动接枪，二返仍须手接)
  {
    itemId: 'voycp_ranger_E',
    sourceKind: 'cp',
    jobId: 'ranger',
    targetSkillId: 'rg_double_gunhawk',
    legacyTransformId: 'CP05',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      secondaryTriggerOverride: {
        id: 'cp05_gunhawk_auto_first_catch',
        triggerKey: 'same_slot',
        windowTicks: [16, 44],
        autoTriggerOnExpire: true,
        allowDuringOtherAction: true,
        maxTriggers: 2,
        refreshWindowOnTrigger: true,
        bindEntityKind: 'projectile',
        effect: 'cast_followup_skill',
        vfxType: 'cross_slash',
        hudHintText: '双鹰首返自接 · 二返按E接枪',
      },
    },
    summary: 'CP05 首返自接：双鹰首返自动接枪进入二段，二返仍需手动按 E 接枪',
  },
  // CP06: Spitfire E (远程狙击 -> 17 发逐发锁敌狙击，16×300% + 600% = 5400% 严格守恒)
  {
    itemId: 'voycp_spitfire_E',
    sourceKind: 'cp',
    jobId: 'spitfire',
    targetSkillId: 'spitfire_e',
    legacyTransformId: 'CP06',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      channel: {
        startupTicks: 6,
        loopPeriodTicks: 5,
        minLoopTicks: 80,
        maxLoopTicks: 80,
        sustainMode: 'timed',
        moveSpeedMult: 0,
        allowTurn: true,
        tapAttackFires: true,
        tapSpeedupCap: 2.0,
        cancelOnJump: true,
        loopHit: CP06_SNIPER_HIT,
        finisherHit: CP06_SNIPER_FINISHER,
        finisherTicks: 8,
        vfxType: 'laser_beam_sheet',
      },
    },
    summary: caption('CP06 十七发狙击：远程狙击覆写为 17 发逐发锁敌狙击，17 发共享总伤预算'),
  },
  // CP07: Elementalist W (湮灭黑洞 -> 脱手黑洞留场吸附，5 段 × 1602% = 8010% 严格守恒静态 4370% + 基础场 3640%)
  {
    itemId: 'voycp_elementalist_W',
    sourceKind: 'cp',
    jobId: 'elementalist',
    targetSkillId: 'el_black_hole',
    legacyTransformId: 'CP07',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      convertToDetachedField: {
        kind: 'hazard_zone',
        shape: 'circle',
        dedupeKey: 'cp07_el_black_hole',
        maxInstancesSameKind: 1,
        radiusPx: 195,
        durationTicks: 120,
        pulsePeriodTicks: 24,
        spawnOffsetX: 110,
        pullPxPerTick: 2.2,
        damageMode: 'magical_percent',
        perPulsePercent: 1602,
        perPulseFixed: 0,
        perPulsePoise: 8,
        element: 'dark',
        clearOnRoomExit: true,
        vfxType: 'suction_vortex_loop',
      },
    },
    summary: caption("CP07 星核留场：暗涡坍缩脱手留场持续吸附输出（8010% 严格守恒），不可移动首领不重复拉扯"),
  },
  // CP08: Witch E (电鳗碰撞机 -> 首跳脱手 + 大成功分叉，6 段 × 15200 = 91200 严格守恒静态 48000 + 基础场 43200)
  {
    itemId: 'voycp_witch_E',
    sourceKind: 'cp',
    jobId: 'witch',
    targetSkillId: 'witch_e',
    legacyTransformId: 'CP08',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      convertToDetachedField: {
        kind: 'turret',
        shape: 'circle',
        dedupeKey: 'cp08_witch_electric_rabbit',
        maxInstancesSameKind: 1,
        radiusPx: 185,
        durationTicks: 96,
        pulsePeriodTicks: 16,
        spawnOffsetX: 90,
        damageMode: 'magical_fixed',
        perPulsePercent: 0,
        perPulseFixed: 15200,
        perPulsePoise: 7,
        element: 'light',
        clearOnRoomExit: true,
        vfxType: 'lightning_strike',
      },
    },
    summary: caption("CP08 脱手电鳗：电鳗线圈首跳脱手并支持大成功分叉（91200 严格守恒），不超支来源预算"),
  },
  // OV01: Seven Wounds 9pc (拔刀斩 -> 追加远端回斩波，与 cp_draw_phantom 去重)
  {
    itemId: 'ov9_seven_wounds',
    sourceKind: 'ov9',
    jobId: 'weapon_master',
    targetSkillId: 'wm_draw_sword',
    legacyTransformId: 'OV01',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: false,
    budgetConservationMode: 'bounded_bonus',
    maxTotalBudgetMult: 1.4,
    patch: {
      areaScaleMult: 1.18,
      projectile: {
        shape: 'crescent',
        spawnOffsetX: 60,
        spawnZ: 36,
        speedX: 540,
        accelX: -220,
        minSpeedX: 160,
        maxDistancePx: 420,
        lifeTicks: 34,
        halfW: 54,
        halfY: 64,
        height: 118,
        pierce: true,
        perTargetHitIntervalTicks: 14,
        maxHitsPerTarget: 1,
        pushVx: 55,
        pullStrength: 0,
        reflectable: false,
        damageMode: 'physical_percent',
        perHitPercent: 780,
        perHitFixed: 0,
        perHitPoise: 12,
        element: null,
        statusInflict: null,
        vfxType: 'wm_short_sword_wave',
      },
    },
    summary: caption("OV01 七弦剑气：拔刀式追加远端回斩波（与 cp_draw_phantom 自动去重），上限 1.40x"),
  },
  // Standalone CP: Draw Sword Phantom (deduped automatically when OV01 Seven Wounds is active)
  {
    itemId: 'cp_draw_phantom',
    sourceKind: 'cp',
    jobId: 'weapon_master',
    targetSkillId: 'wm_draw_sword',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'bounded_bonus',
    maxTotalBudgetMult: 1.35,
    patch: {
      areaScaleMult: 1.18,
      projectile: {
        spawnOffsetX: 60,
        spawnZ: 36,
        speedX: 540,
        accelX: -200,
        minSpeedX: 160,
        maxDistancePx: 380,
        lifeTicks: 30,
        halfW: 50,
        halfY: 60,
        height: 112,
        pierce: true,
        perTargetHitIntervalTicks: 14,
        maxHitsPerTarget: 1,
        pushVx: 50,
        pullStrength: 0,
        reflectable: false,
        damageMode: 'physical_percent',
        perHitPercent: 720,
        perHitFixed: 0,
        perHitPoise: 10,
        element: null,
        statusInflict: null,
        vfxType: 'wm_short_sword_wave',
      },
    },
    summary: caption("残影拔刀护石：拔刀式追加远端剑影残波（与 OV01 七弦 9 件套自动去重）"),
  },
  // OV02: Dark Blood 9pc (崩山裂地斩 -> 厄运血柱脱手原地喷发，5 段 × 11900 = 59500 严格守恒)
  {
    itemId: 'ov9_dark_blood',
    sourceKind: 'ov9',
    jobId: 'berserker',
    targetSkillId: 'bz_outrage_break',
    legacyTransformId: 'OV02',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: true,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      convertToDetachedField: {
        kind: 'hazard_zone',
        shape: 'circle',
        dedupeKey: 'ov02_bz_blood_pillar',
        maxInstancesSameKind: 1,
        radiusPx: 205,
        durationTicks: 90,
        pulsePeriodTicks: 18,
        spawnOffsetX: 95,
        damageMode: 'physical_fixed',
        perPulsePercent: 0,
        perPulseFixed: 11900,
        perPulsePoise: 11,
        element: null,
        clearOnRoomExit: true,
        vfxType: 'blood_eruption',
      },
    },
    summary: 'OV02 厄运血柱：崩山裂地血柱原地脱手喷发，提前收势并与 voycp_berserker_E 合为单链',
  },
  // OV03: Toy Arsonist 9pc (RX-78 追击者 -> 单轨双机 50%/50% 严格预算守恒)
  {
    itemId: 'ov9_toy_arsonist',
    sourceKind: 'ov9',
    jobId: 'mechanic',
    targetSkillId: 'mechanic_a',
    legacyTransformId: 'OV03',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: false,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: {
      fieldSplitSpawnCount: 2,
    },
    summary: caption("OV03 纵火 9 件套：主槽与 HS-1 助手统一走单轨 spawnUnifiedField 一次部署双 巡蜂（50%/50% 严格守恒）"),
  },
  // OV04: Divine Cyclone 9pc (式神白虎 -> 双虎雷线跨线触雷)
  {
    itemId: 'ov9_divine_cyclone',
    sourceKind: 'ov9',
    jobId: 'exorcist',
    targetSkillId: 'exorcist_f',
    legacyTransformId: 'OV04',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: false,
    budgetConservationMode: 'bounded_bonus',
    maxTotalBudgetMult: 1.35,
    patch: {
      field: {
        kind: 'line_trap',
        shape: 'line',
        dedupeKey: 'ov04_exorcist_tiger_line',
        maxInstancesSameKind: 2,
        radiusPx: 170,
        durationTicks: 240,
        pulsePeriodTicks: 24,
        damageMode: 'magical_percent',
        perPulsePercent: 410,
        perPulseFixed: 0,
        perPulsePoise: 8,
        element: 'light',
        clearOnRoomExit: true,
        vfxType: 'lightning_strike',
      },
    },
    summary: 'OV04 双虎雷线：白虎扩展为双点雷线（力/法驱继承物/魔轨），上限 1.35x',
  },
];

/** Batch 0 Bell Keeper frozen entries. */
const BATCH0_VOYAGE_MORPHS: readonly BuildMorphRegistryEntry[] = [
  {
    itemId: 'voyset_bell_keeper_W',
    sourceKind: 'ov9',
    jobId: 'bell_keeper',
    targetSkillId: 'voy_bell_keeper_W',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: false,
    budgetConservationMode: 'bounded_bonus',
    maxTotalBudgetMult: 1.4,
    patch: { chargeTicksMult: 0.88 },
    summary: caption("鸣炮·阔海九件套：保留 voy_bell_keeper_W 老 ID 映射，原晶压缩炮蓄力加快 12%"),
  },
  {
    itemId: 'voycp_bell_keeper_W',
    sourceKind: 'cp',
    jobId: 'bell_keeper',
    targetSkillId: 'voy_bell_keeper_W',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: false,
    budgetConservationMode: 'bounded_bonus',
    maxTotalBudgetMult: 1.4,
    patch: { chargeTicksMult: 0.85 },
    summary: caption("鸣炮·阔海追击石：绑定持久化 voy_bell_keeper_W，原晶压缩炮蓄力再加速 15%"),
  },
  {
    itemId: 'voyset_bell_keeper_E',
    sourceKind: 'ov9',
    jobId: 'bell_keeper',
    targetSkillId: 'voy_bell_keeper_E',
    allowedModes: ['campaign', 'dojo_real'],
    absorbsLegacyExtraHit: false,
    budgetConservationMode: 'strict_sum',
    maxTotalBudgetMult: 1.02,
    patch: { refundColorlessCube: 1 },
    summary: caption("鸣炮·归港九件套：编译前移预减免 1 枚无色晶屑消耗"),
  },
];

/** Exact 28 base job A/W/E target skill IDs & cube flags (matches classBuilds.ts 1:1). */
const BASE_28_CLASS_BUILD_TARGETS: readonly {
  jobId: ClassId;
  A: string;
  W: string;
  E: string;
  eCubeCost: number;
}[] = [
  { jobId: 'weapon_master', A: 'wm_sst', W: 'wm_illusion_sword_dance', E: 'wm_meteor_fall', eCubeCost: 3 },
  { jobId: 'berserker', A: 'bz_gore_cross', W: 'bz_thirst', E: 'bz_outrage_break', eCubeCost: 2 },
  { jobId: 'striker', A: 'st_crushing_fist', W: 'st_lightning_dance', E: 'st_beat_drive', eCubeCost: 2 },
  { jobId: 'ranger', A: 'rg_headshot', W: 'rg_multi_headshot', E: 'rg_double_gunhawk', eCubeCost: 2 },
  { jobId: 'elementalist', A: 'el_lantern_firebomb', W: 'el_black_hole', E: 'el_halloween_buster', eCubeCost: 2 },
  { jobId: 'monk', A: 'mk_ducking_straight', W: 'mk_heavenly_combination', E: 'mk_hurricane_roll', eCubeCost: 2 },
  { jobId: 'asura', A: 'asura_a', W: 'asura_w', E: 'asura_e', eCubeCost: 2 },
  { jobId: 'soul_bender', A: 'soul_bender_a', W: 'soul_bender_w', E: 'soul_bender_e', eCubeCost: 2 },
  { jobId: 'nen_master', A: 'nen_master_a', W: 'nen_master_w', E: 'nen_master_e', eCubeCost: 2 },
  { jobId: 'brawler', A: 'brawler_a', W: 'brawler_w', E: 'brawler_e', eCubeCost: 2 },
  { jobId: 'grappler', A: 'grappler_a', W: 'grappler_w', E: 'grappler_e', eCubeCost: 2 },
  { jobId: 'launcher', A: 'launcher_a', W: 'launcher_w', E: 'launcher_e', eCubeCost: 2 },
  { jobId: 'mechanic', A: 'mechanic_a', W: 'mechanic_w', E: 'mechanic_e', eCubeCost: 2 },
  { jobId: 'spitfire', A: 'spitfire_a', W: 'spitfire_w', E: 'spitfire_e', eCubeCost: 2 },
  { jobId: 'summoner', A: 'summoner_a', W: 'summoner_w', E: 'summoner_e', eCubeCost: 2 },
  { jobId: 'battle_mage', A: 'battle_mage_a', W: 'battle_mage_w', E: 'battle_mage_e', eCubeCost: 2 },
  { jobId: 'witch', A: 'witch_a', W: 'witch_w', E: 'witch_e', eCubeCost: 2 },
  { jobId: 'crusader', A: 'crusader_a', W: 'crusader_w', E: 'crusader_e', eCubeCost: 2 },
  { jobId: 'exorcist', A: 'exorcist_a', W: 'exorcist_w', E: 'exorcist_e', eCubeCost: 2 },
  { jobId: 'avenger', A: 'avenger_a', W: 'avenger_w', E: 'avenger_e', eCubeCost: 2 },
  { jobId: 'sword_master', A: 'sm_a', W: 'sm_w', E: 'sm_e', eCubeCost: 3 },
  { jobId: 'vagabond', A: 'vag_a', W: 'vag_w', E: 'vag_e', eCubeCost: 3 },
  { jobId: 'demon_slayer', A: 'ds_a', W: 'ds_w', E: 'ds_e', eCubeCost: 3 },
  { jobId: 'rogue', A: 'rog_a', W: 'rog_w', E: 'rog_e', eCubeCost: 3 },
  { jobId: 'kunoichi', A: 'kun_a', W: 'kun_w', E: 'kun_e', eCubeCost: 3 },
  { jobId: 'dark_knight', A: 'dk_a', W: 'dk_w', E: 'dk_e', eCubeCost: 3 },
  { jobId: 'vanguard', A: 'van_a', W: 'van_w', E: 'van_e', eCubeCost: 3 },
  { jobId: 'elven_knight', A: 'ek_a', W: 'ek_w', E: 'ek_e', eCubeCost: 3 },
];

function buildAllV36BuildMorphs(): readonly BuildMorphRegistryEntry[] {
  const entries: BuildMorphRegistryEntry[] = [...LEGACY_12_BUILD_MORPHS, ...BATCH0_VOYAGE_MORPHS];
  const existingItemIds = new Set(entries.map((e) => e.itemId));

  // Add all 28 base jobs × 3 slots = 84 CP talismans (7 already registered as CP01/03/04/05/06/07/08)
  // plus all 28 E-slot Chronicle 9pc sets carrying pre-deduction refundColorlessCube: 1!
  for (const row of BASE_28_CLASS_BUILD_TARGETS) {
    const slotDefs: ReadonlyArray<{ slot: 'A' | 'W' | 'E'; skillId: string; patch: SkillModifierPatch; label: string }> = [
      {
        slot: 'A',
        skillId: row.A,
        patch: { areaScaleMult: 1.08, cooldownMult: 0.94 },
        label: '逐波追击石：范围 +8%、冷却 -6%',
      },
      {
        slot: 'W',
        skillId: row.W,
        patch: { areaScaleMult: 1.14, chargeTicksMult: 0.85 },
        label: '阔海追击石：范围 +14%、蓄力加快 15%',
      },
      {
        slot: 'E',
        skillId: row.E,
        patch: { areaScaleMult: 1.15, cooldownMult: 0.96 },
        label: '归港追击石：范围 +15%、冷却 -4%',
      },
    ];
    for (const sd of slotDefs) {
      const cpId = `voycp_${row.jobId}_${sd.slot}`;
      if (!existingItemIds.has(cpId)) {
        existingItemIds.add(cpId);
        entries.push({
          itemId: cpId,
          sourceKind: 'cp',
          jobId: row.jobId,
          targetSkillId: sd.skillId,
          allowedModes: ['campaign', 'dojo_real'],
          absorbsLegacyExtraHit: false,
          budgetConservationMode: 'bounded_bonus',
          maxTotalBudgetMult: 1.4,
          patch: sd.patch,
          summary: `${row.jobId} ${sd.label}`,
        });
      }
    }
    const eSetId = `voyset_${row.jobId}_E`;
    if (row.eCubeCost > 0 && !existingItemIds.has(eSetId)) {
      existingItemIds.add(eSetId);
      entries.push({
        itemId: eSetId,
        sourceKind: 'ov9',
        jobId: row.jobId,
        targetSkillId: row.E,
        allowedModes: ['campaign', 'dojo_real'],
        absorbsLegacyExtraHit: false,
        budgetConservationMode: 'strict_sum',
        maxTotalBudgetMult: 1.02,
        patch: { refundColorlessCube: 1 },
        summary: `${row.jobId} 归港九件套：编译前移预减免 1 枚无色晶屑消耗`,
      });
    }
  }

  return Object.freeze(entries);
}

/** Complete WS-4 CP01–08, OV01–04, 28 base jobs × 3 slots (84) CP talismans & E-slot cube-refund chronicle registry. */
export const V36_BUILD_MORPHS: readonly BuildMorphRegistryEntry[] = buildAllV36BuildMorphs();

// ============================================================================
// Patch Application & Budget Conservation Verification
// ============================================================================

function computeEffectiveBudgetValue(
  skill: SkillDefinition,
  formSpec: SkillFormSpecV36 | null,
): number {
  const staticBudget = skill.timeline.hits.reduce(
    (sum, h) => sum + Math.max(0, h.percentValue) + Math.max(0, h.fixedValue),
    0,
  );
  if (!formSpec) return staticBudget;

  const fieldBudget = formSpec.field
    ? (Math.max(0, formSpec.field.perPulsePercent ?? 0) +
        Math.max(0, formSpec.field.perPulseFixed ?? 0)) *
      Math.max(1, Math.floor(formSpec.field.durationTicks / Math.max(1, formSpec.field.pulsePeriodTicks)))
    : 0;
  const projectileBudget = formSpec.projectile
    ? (Math.max(0, formSpec.projectile.perHitPercent ?? 0) +
        Math.max(0, formSpec.projectile.perHitFixed ?? 0)) *
      Math.max(1, formSpec.projectile.maxHitsPerTarget ?? 1) *
      Math.max(1, formSpec.projectile.fallingBarrage?.waveCount ?? 1)
    : 0;

  if (formSpec.field && formSpec.delegation?.replacesStaticHits) {
    const opening=formSpec.channel?.loopHit;
    if(formSpec.field.openingPulses&&opening){
      return fieldBudget+formSpec.field.openingPulses*(opening.percentValue+opening.fixedValue);
    }
    return fieldBudget;
  }
  if (formSpec.channel && formSpec.delegation?.replacesStaticHits) {
    const c = formSpec.channel;
    const loopCount = Math.max(1, Math.floor(c.maxLoopTicks / Math.max(1, c.loopPeriodTicks)));
    const loopPer = Math.max(0, c.loopHit.percentValue) + Math.max(0, c.loopHit.fixedValue);
    const fin = c.finisherHit
      ? Math.max(0, c.finisherHit.percentValue) + Math.max(0, c.finisherHit.fixedValue)
      : 0;
    return loopPer * loopCount + fin;
  }
  if (formSpec.projectile && formSpec.delegation?.replacesStaticHits) {
    return projectileBudget;
  }
  return staticBudget + fieldBudget + projectileBudget;
}

function applyPatchToFormSpec(
  skill: SkillDefinition,
  current: SkillFormSpecV36 | null,
  patch: SkillModifierPatch | WeaponAndStanceMorphPatchV36,
): SkillFormSpecV36 | null {
  let formSpec = current;
  const fullPatch = patch as SkillModifierPatch;

  // Rule 2: Allow baseFormSpec === null to produce a valid detached-field SkillFormSpecV36,
  // clearing incompatible primary primitives unless compositePhasesOverride is explicitly declared.
  if (fullPatch.convertToDetachedField) {
    formSpec = detachedFormV36(formSpec, fullPatch.convertToDetachedField);
    skill.timeline.totalTicks = Math.min(skill.timeline.totalTicks, 20);
  }

  if (fullPatch.instantBurstOnFirstHit && skill.timeline.hits.length > 0) {
    const totalPct = skill.timeline.hits.reduce((sum, h) => sum + h.percentValue, 0);
    const totalFix = skill.timeline.hits.reduce((sum, h) => sum + h.fixedValue, 0);
    const totalPoise = skill.timeline.hits.reduce((sum, h) => sum + h.basePoiseDamage, 0);
    const firstHit = deepClone(skill.timeline.hits[0]!);
    firstHit.percentValue = totalPct;
    firstHit.fixedValue = totalFix;
    firstHit.basePoiseDamage = totalPoise;
    skill.timeline.hits = [firstHit];
    skill.timeline.totalTicks = Math.min(skill.timeline.totalTicks, 20);
  }

  if (patch.charge) {
    if (!formSpec) formSpec = { delegation: { tier: 'P2' } };
    formSpec.charge = formSpec.charge
      ? { ...formSpec.charge, ...deepClone(patch.charge) }
      : (deepClone(patch.charge) as SkillFormSpecV36['charge']);
  }
  if (patch.projectile) {
    if (!formSpec) formSpec = { delegation: { tier: 'P2' } };
    formSpec.projectile = formSpec.projectile
      ? { ...formSpec.projectile, ...deepClone(patch.projectile) }
      : (deepClone(patch.projectile) as SkillFormSpecV36['projectile']);
  }
  if (patch.rekka && formSpec?.rekka) {
    formSpec.rekka = { ...formSpec.rekka, ...deepClone(patch.rekka) };
  }
  if (patch.channel) {
    if (!formSpec) formSpec = { delegation: { tier: 'P2', replacesStaticHits: true } };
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
      ? { ...formSpec.channel, ...deepClone(patch.channel) }
      : (deepClone(patch.channel) as SkillFormSpecV36['channel']);
    formSpec.delegation = { tier: 'P2', ...(formSpec.delegation ?? {}), replacesStaticHits: true };
  }
  if (patch.grabSeq && formSpec?.grabSeq) {
    formSpec.grabSeq = { ...formSpec.grabSeq, ...deepClone(patch.grabSeq) };
  }
  if (patch.field) {
    if (!formSpec) formSpec = { delegation: { tier: 'P2' } };
    formSpec.field = formSpec.field
      ? { ...formSpec.field, ...deepClone(patch.field) }
      : (deepClone(patch.field) as SkillFormSpecV36['field']);
  }

  if (fullPatch.chargeTicksMult !== undefined && formSpec?.charge) {
    const m = Math.max(0.25, fullPatch.chargeTicksMult);
    formSpec.charge.maxTicks = Math.max(1, Math.round(formSpec.charge.maxTicks * m));
    formSpec.charge.tiers = formSpec.charge.tiers.map((t) => ({
      ...t,
      minTicks: t.minTicks <= 0 ? 0 : Math.max(1, Math.round(t.minTicks * m)),
    }));
  }
  if (fullPatch.chainCountDelta !== undefined && formSpec?.projectile?.chainCount !== undefined) {
    formSpec.projectile.chainCount = Math.max(1, formSpec.projectile.chainCount + fullPatch.chainCountDelta);
  }
  if (fullPatch.barrageWavesDelta !== undefined && formSpec?.projectile?.fallingBarrage) {
    formSpec.projectile.fallingBarrage.waveCount = Math.max(
      1,
      formSpec.projectile.fallingBarrage.waveCount + fullPatch.barrageWavesDelta,
    );
  }
  if (fullPatch.maxHitsPerTargetDelta !== undefined && formSpec?.projectile) {
    formSpec.projectile.maxHitsPerTarget = Math.max(
      1,
      formSpec.projectile.maxHitsPerTarget + fullPatch.maxHitsPerTargetDelta,
    );
  }
  if (fullPatch.fieldMaxInstancesDelta !== undefined && formSpec?.field) {
    formSpec.field.maxInstancesSameKind = Math.max(
      1,
      formSpec.field.maxInstancesSameKind + fullPatch.fieldMaxInstancesDelta,
    );
  }
  if (fullPatch.fieldSplitSpawnCount !== undefined && formSpec?.field) {
    formSpec.field.splitSpawnCount = Math.max(1, Math.floor(fullPatch.fieldSplitSpawnCount));
  }
  if (fullPatch.secondaryTriggerOverride !== undefined) {
    if (!formSpec && fullPatch.secondaryTriggerOverride) {
      formSpec = { delegation: { tier: 'P2' } };
    }
    if (formSpec) {
      if (fullPatch.secondaryTriggerOverride === null) {
        delete formSpec.secondaryTrigger;
        delete skill.secondaryTrigger;
      } else {
        formSpec.secondaryTrigger = deepClone(fullPatch.secondaryTriggerOverride);
      }
    }
  }
  if (fullPatch.compositePhasesOverride) {
    if (!formSpec) formSpec = { delegation: { tier: 'P2' } };
    formSpec.compositePhases = deepClone(fullPatch.compositePhasesOverride);
  }
  if (patch.damageMult && patch.damageMult !== 1) {
    if (formSpec?.projectile) {
      formSpec.projectile.perHitPercent = Math.round(formSpec.projectile.perHitPercent * patch.damageMult);
      formSpec.projectile.perHitFixed = Math.round(formSpec.projectile.perHitFixed * patch.damageMult);
    }
    if (formSpec?.field) {
      if (formSpec.field.perPulsePercent) {
        formSpec.field.perPulsePercent = Math.round(formSpec.field.perPulsePercent * patch.damageMult);
      }
      if (formSpec.field.perPulseFixed) {
        formSpec.field.perPulseFixed = Math.round(formSpec.field.perPulseFixed * patch.damageMult);
      }
    }
    if (!formSpec?.delegation?.replacesStaticHits) {
      for (const h of skill.timeline.hits) {
        h.percentValue = Math.round(h.percentValue * patch.damageMult);
        h.fixedValue = Math.round(h.fixedValue * patch.damageMult);
      }
    }
  }
  if (patch.poiseMult && patch.poiseMult !== 1) {
    if (formSpec?.projectile) {
      formSpec.projectile.perHitPoise = Math.round(formSpec.projectile.perHitPoise * patch.poiseMult);
    }
    if (formSpec?.field?.perPulsePoise) {
      formSpec.field.perPulsePoise = Math.round(formSpec.field.perPulsePoise * patch.poiseMult);
    }
  }

  return formSpec;
}

/**
 * Validate budget conservation for an applied build morph entry against base skill budget.
 * - strict_sum: total damage ratio must stay within [0.98, 1.02].
 * - bounded_bonus: total damage ratio must stay <= entry.maxTotalBudgetMult.
 */
export function verifyBuildMorphBudgetV36(
  entry: BuildMorphRegistryEntry,
  baseSkill: SkillDefinition,
  baseFormSpec: SkillFormSpecV36 | null,
  compiledSkill: SkillDefinition,
  compiledFormSpec: SkillFormSpecV36 | null,
): { ok: boolean; ratio: number; reason?: string } {
  const baseVal = computeEffectiveBudgetValue(baseSkill, baseFormSpec);
  const compVal = computeEffectiveBudgetValue(compiledSkill, compiledFormSpec);
  if (baseVal <= 0 || compVal <= 0) return { ok: true, ratio: 1.0 };
  const ratio = compVal / baseVal;
  if (entry.budgetConservationMode === 'strict_sum') {
    if (Math.abs(ratio - 1.0) > 0.021) {
      return {
        ok: false,
        ratio,
        reason: `${entry.itemId} strict_sum budget drift ${(ratio * 100).toFixed(2)}% exceeds ±2%`,
      };
    }
    return { ok: true, ratio };
  }
  if (ratio > entry.maxTotalBudgetMult + 1e-6) {
    return {
      ok: false,
      ratio,
      reason: `${entry.itemId} bounded_bonus ratio ${ratio.toFixed(3)} exceeds cap ${entry.maxTotalBudgetMult}`,
    };
  }
  return { ok: true, ratio };
}

/**
 * WS-4 §5.2 Compilation-Forward Data-Driven Skill Modifier Pipeline.
 * Order: 0 Base + nullable formSpec -> 1 ClassPassiveSpec -> 2 TpMorphSpec -> 3 OV9 -> 4 CP -> 5 Validate & Budget Check.
 */
export function compileSkillModifierPipelineV36(
  params: SkillModifierPipelineInput,
): CompiledSkillModifierResult {
  const baseMp = Math.max(0, Math.floor(params.baseMpCost ?? params.skill.mpCostBase));
  const baseCubes = Math.max(0, Math.floor(params.baseCubeCost ?? params.skill.cubeCost));
  const baseCdTicks = Math.max(
    0,
    Math.round(params.baseCooldownTicks ?? params.skill.cooldownSec * FIXED_FPS),
  );
  const baseArea = params.baseAreaScale ?? 1.0;

  // Hitbox Studio priority & rules <= 35 passthrough
  if (params.isStudioTimeline || params.weaponRules < 36) {
    const disabledReasons: Array<{ itemId: string; reason: string }> = [];
    if (params.isStudioTimeline) {
      if (params.activeChronicleId) {
        disabledReasons.push({ itemId: params.activeChronicleId, reason: 'studio_timeline_bypass' });
      }
      for (const tid of params.equippedTalismanIds) {
        disabledReasons.push({ itemId: tid, reason: 'studio_timeline_bypass' });
      }
    }
    return {
      skill: params.skill,
      formSpec: params.baseFormSpec,
      appliedPatchIds: [],
      disabledReasons,
      areaScaleMult: baseArea,
      cooldownMult: 1.0,
      refundColorlessCube: 0,
      effectiveCubeCost: baseCubes,
      effectiveMpCost: baseMp,
      effectiveCooldownTicks: baseCdTicks,
      absorbsLegacyExtraHit: false,
    };
  }

  const skill = deepClone(params.skill);
  let formSpec: SkillFormSpecV36 | null = params.baseFormSpec ? deepClone(params.baseFormSpec) : null;
  const appliedPatchIds: string[] = [];
  const disabledReasons: Array<{ itemId: string; reason: string }> = [];
  const disabledSet = new Set(params.disabledTransformIds ?? []);
  const appliedBuildEntries: BuildMorphRegistryEntry[] = [];
  let areaScaleMult = baseArea;
  let cooldownMult = 1.0;
  let refundColorlessCube = 0;
  let absorbsLegacyExtraHit = false;

  // Stage 1: ClassPassiveSpec form patches (weapon mastery & 3A small-skill upgrades)
  for (const pp of params.passiveFormPatches ?? []) {
    formSpec = applyPatchToFormSpec(skill, formSpec, pp.patch);
    appliedPatchIds.push(pp.id);
  }

  // Stage 2: TpMorphSpec (active in ALL modes including Arena!)
  let pillarDuration:number|undefined;
  const tpSpec = resolveTpMorphSpecForSkillV36(skill, formSpec);
  if (tpSpec && params.tpLevel > 0) {
    for (const ms of tpSpec.milestones) {
      if (params.tpLevel < ms.minTpLevel) continue;
      if(skill.id==='bz_outrage_break'&&ms.patch.field)pillarDuration=ms.patch.field.durationTicks;
      formSpec = applyPatchToFormSpec(skill, formSpec, applyTimelineTp(skill,formSpec,ms.patch));
      if (ms.patch.areaScaleMult) areaScaleMult *= ms.patch.areaScaleMult;
      if (ms.patch.cooldownMult) cooldownMult *= ms.patch.cooldownMult;
      if (ms.patch.refundColorlessCube) refundColorlessCube += Math.floor(ms.patch.refundColorlessCube);
      appliedPatchIds.push(`tp:${skill.id}:lv${ms.minTpLevel}`);
    }
  }

  // Snapshot before build morphs for strict_sum / bounded_bonus conservation validation
  const preBuildSkill = deepClone(skill);
  const preBuildFormSpec = formSpec ? deepClone(formSpec) : null;

  // Helper for Stage 3 (Chronicle OV9) and Stage 4 (CP Talisman)
  let ov02Applied = false;
  let ov01Applied = false;
  const applyBuildMorphEntry = (entry: BuildMorphRegistryEntry) => {
    if (disabledSet.has(entry.itemId) || (entry.legacyTransformId && disabledSet.has(entry.legacyTransformId))) {
      disabledReasons.push({ itemId: entry.itemId, reason: 'explicitly_disabled' });
      return;
    }
    if (!entry.allowedModes.includes(params.mode as 'campaign' | 'dojo_real')) {
      disabledReasons.push({ itemId: entry.itemId, reason: `mode_disallowed:${params.mode}` });
      return;
    }
    if (
      entry.legacyTransformId === 'CP02' &&
      params.bloodInstantMode !== 'blood_sword_h'
    ) {
      disabledReasons.push({ itemId: entry.itemId, reason: 'blood_instant_mode_legacy_q' });
      return;
    }
    // OV02 + voycp_berserker_E single derived chain merge (no double-detach)
    if (entry.itemId === 'voycp_berserker_E' && ov02Applied) {
      if (entry.patch.areaScaleMult) areaScaleMult *= entry.patch.areaScaleMult;
      appliedPatchIds.push(`${entry.itemId}:merged_ov02`);
      return;
    }
    // OV01 + cp_draw_phantom dedupe (only append one phantom wave)
    if (entry.itemId === 'cp_draw_phantom' && ov01Applied) {
      // OV01 owns the single projectile, including the stone's old echo.
      absorbsLegacyExtraHit ||= entry.absorbsLegacyExtraHit;
      disabledReasons.push({ itemId: entry.itemId, reason: 'deduped_with_ov01' });
      return;
    }

    formSpec = applyPatchToFormSpec(skill, formSpec, entry.patch);
    if (entry.patch.areaScaleMult) areaScaleMult *= entry.patch.areaScaleMult;
    if (entry.patch.cooldownMult) cooldownMult *= entry.patch.cooldownMult;
    if (entry.patch.refundColorlessCube) {
      refundColorlessCube += Math.floor(entry.patch.refundColorlessCube);
    }
    if (entry.absorbsLegacyExtraHit) absorbsLegacyExtraHit = true;
    if (entry.legacyTransformId === 'OV02') {
      ov02Applied = true;
      extendBloodPillar(formSpec,pillarDuration);
    }
    if (entry.legacyTransformId === 'OV01') ov01Applied = true;
    appliedPatchIds.push(entry.itemId);
    appliedBuildEntries.push(entry);
  };

  // Stage 3: ChronicleMorphSpec (OV9)
  if (params.activeChronicleId) {
    const ovMatches = V36_BUILD_MORPHS.filter(
      (m) =>
        m.sourceKind === 'ov9' &&
        m.itemId === params.activeChronicleId &&
        m.jobId === params.jobId &&
        m.targetSkillId === skill.id,
    );
    for (const m of ovMatches) applyBuildMorphEntry(m);
  }

  // Stage 4: CpTalismanMorphSpec (CP)
  if (params.equippedTalismanIds.length > 0) {
    const equippedSet = new Set(params.equippedTalismanIds);
    const cpMatches = V36_BUILD_MORPHS.filter(
      (m) =>
        m.sourceKind === 'cp' &&
        equippedSet.has(m.itemId) &&
        m.jobId === params.jobId &&
        m.targetSkillId === skill.id,
    );
    for (const m of cpMatches) applyBuildMorphEntry(m);
  }

  // Stage 5/6: Validate merged formSpec against WS-2 composite gates & budget conservation
  if (formSpec) {
    validateSkillFormSpecV36(skill.id, formSpec, skill);
    skill.formSpec = formSpec;
  }
  for (const entry of appliedBuildEntries) {
    const check = verifyBuildMorphBudgetV36(entry, preBuildSkill, preBuildFormSpec, skill, formSpec);
    if (!check.ok) {
      throw new Error(`SkillModifierPipeline budget violation: ${check.reason}`);
    }
  }

  return {
    skill,
    formSpec,
    appliedPatchIds,
    disabledReasons,
    areaScaleMult,
    cooldownMult,
    refundColorlessCube,
    effectiveCubeCost: Math.max(0, baseCubes - refundColorlessCube),
    effectiveMpCost: baseMp,
    effectiveCooldownTicks: Math.max(0, Math.round(baseCdTicks * cooldownMult)),
    absorbsLegacyExtraHit,
  };
}

/**
 * Adapter translating matching V36_BUILD_MORPHS & V36_TP_MORPHS entries into `SkillCastModifierHookV36[]`
 * consumed cleanly by `compileEffectiveCastSkill()` in `skillPrimitives.ts`.
 */
export function collectPipelineCastModifierHooksV36(params: {
  revision6Casts?: boolean;
  weaponRules: number;
  mode: BuildTransformMode;
  jobId: PlayableJobId;
  skillId: string;
  skill?: SkillDefinition;
  baseFormSpec?: SkillFormSpecV36 | null;
  tpLevel: number;
  activeChronicleId: string | null;
  equippedTalismanIds: readonly string[];
  disabledTransformIds?: readonly string[];
  bloodInstantMode?: 'legacy_q' | 'blood_sword_h';
  passiveFormPatches?: readonly { id: string; patch: WeaponAndStanceMorphPatchV36 }[];
  isStudioTimeline?: boolean;
}): SkillCastModifierHookV36[] {
  if (params.weaponRules < 36 || params.isStudioTimeline) return [];
  const hooks: SkillCastModifierHookV36[] = [];
  const disabledSet = new Set(params.disabledTransformIds ?? []);

  // Stage 1: ClassPassiveSpec patches
  for (const pp of params.passiveFormPatches ?? []) {
    hooks.push({
      id: pp.id,
      layer: 'class_passive',
      targetSkillIds: [params.skillId],
      damageMult: pp.patch.damageMult,
      poiseMult: pp.patch.poiseMult,
      formPatch: pp.patch,
    });
  }

  // Stage 2: TpMorphSpec (active in all modes including Arena)
  const tpSpec = Object.hasOwn(V36_TP_MORPHS, params.skillId)
    ? V36_TP_MORPHS[params.skillId]!
    : params.skill
      ? resolveTpMorphSpecForSkillV36(params.skill, params.baseFormSpec ?? null)
      : null;
  if (tpSpec && params.tpLevel > 0) {
    for (const ms of tpSpec.milestones) {
      if (params.tpLevel < ms.minTpLevel) continue;
      hooks.push({
        id: `tp:${params.skillId}:lv${ms.minTpLevel}`,
        layer: 'tp_morph',
        ...(!Object.hasOwn(V36_TP_MORPHS,params.skillId) ? {genericTpLevel:ms.minTpLevel===3?3 as const:5 as const} : {}),
        targetSkillIds: [params.skillId],
        areaScaleMult: ms.patch.areaScaleMult,
        cooldownMult: ms.patch.cooldownMult,
        refundColorlessCube: ms.patch.refundColorlessCube,
        convertToDetachedField: ms.patch.convertToDetachedField,
        fieldSplitSpawnCount: ms.patch.fieldSplitSpawnCount,
        fieldMaxInstancesDelta: ms.patch.fieldMaxInstancesDelta,
        chainCountDelta: ms.patch.chainCountDelta,
        barrageWavesDelta: ms.patch.barrageWavesDelta,
        maxHitsPerTargetDelta: ms.patch.maxHitsPerTargetDelta,
        formPatch: ms.patch,
      });
    }
  }

  // Stage 3 (OV9 Chronicle) -> Stage 4 (CP Talismans), strictly ordered for OV01/OV02 dedupe & merge!
  // Disallowed in Arena and plain Dojo.
  const equippedSet = new Set(params.equippedTalismanIds);
  let hasOv01 = false;
  let hasOv02 = false;
  const stageOrdered = [
    ...V36_BUILD_MORPHS.filter((e) => e.sourceKind === 'ov9'),
    ...V36_BUILD_MORPHS.filter((e) => e.sourceKind === 'cp'),
  ];
  for (const entry of stageOrdered) {
    if (entry.jobId !== params.jobId || entry.targetSkillId !== params.skillId) continue;
    if (!entry.allowedModes.includes(params.mode as 'campaign' | 'dojo_real')) continue;
    if (disabledSet.has(entry.itemId) || (entry.legacyTransformId && disabledSet.has(entry.legacyTransformId))) {
      continue;
    }
    if (entry.legacyTransformId === 'CP02' && params.bloodInstantMode !== 'blood_sword_h') {
      continue;
    }
    const active =
      entry.sourceKind === 'ov9'
        ? params.activeChronicleId === entry.itemId
        : equippedSet.has(entry.itemId);
    if (!active) continue;
    if (entry.itemId === 'cp_draw_phantom' && hasOv01) {
      continue;
    }
    if (entry.itemId === 'voycp_berserker_E' && hasOv02) {
      hooks.push({
        id: `${entry.itemId}:merged_ov02`,
        layer: 'cp_talisman',
        targetSkillIds: [entry.targetSkillId],
        areaScaleMult: entry.patch.areaScaleMult,
      });
      continue;
    }
    if (entry.legacyTransformId === 'OV01') hasOv01 = true;
    if (entry.legacyTransformId === 'OV02') hasOv02 = true;
    hooks.push({
      id: entry.itemId,
      layer: entry.sourceKind === 'ov9' ? 'chronicle_morph' : 'cp_talisman',
      targetSkillIds: [entry.targetSkillId],
      areaScaleMult: entry.patch.areaScaleMult,
      cooldownMult: entry.patch.cooldownMult,
      refundColorlessCube: entry.patch.refundColorlessCube,
      absorbsLegacyExtraHit: entry.absorbsLegacyExtraHit ||
        (params.revision6Casts!==false && entry.legacyTransformId==='OV01' &&
         equippedSet.has('cp_draw_phantom') && !disabledSet.has('cp_draw_phantom')),
      convertToDetachedField: entry.patch.convertToDetachedField,
      secondaryTriggerOverride: entry.patch.secondaryTriggerOverride,
      instantBurstOnFirstHit: entry.patch.instantBurstOnFirstHit,
      fieldSplitSpawnCount: entry.patch.fieldSplitSpawnCount,
      fieldMaxInstancesDelta: entry.patch.fieldMaxInstancesDelta,
      chainCountDelta: entry.patch.chainCountDelta,
      barrageWavesDelta: entry.patch.barrageWavesDelta,
      maxHitsPerTargetDelta: entry.patch.maxHitsPerTargetDelta,
      compositePhasesOverride: entry.patch.compositePhasesOverride,
      formPatch: {
        ...entry.patch,
        ...(entry.patch.fieldSplitSpawnCount !== undefined
          ? { field: { ...(entry.patch.field ?? {}), splitSpawnCount: entry.patch.fieldSplitSpawnCount } }
          : {}),
      },
    });
  }

  return hooks;
}

/** Validate all registered BuildMorphRegistryEntry items statically (load-time / test gate). */
export function validateV36BuildMorphRegistry(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const entry of V36_BUILD_MORPHS) {
    if (seen.has(entry.itemId)) errors.push(`Duplicate build morph itemId "${entry.itemId}"`);
    seen.add(entry.itemId);
    if (entry.allowedModes.some((m) => (m as string) === 'arena' || (m as string) === 'dojo')) {
      errors.push(`${entry.itemId}: arena/plain dojo must never be in allowedModes`);
    }
    if (entry.patch.convertToDetachedField) {
      try {
        validateSkillFormSpecV36(entry.targetSkillId, {
          delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyZone: true },
          field: entry.patch.convertToDetachedField,
        });
      } catch (err) {
        errors.push(`${entry.itemId}: ${(err as Error).message}`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export const SKILL_MODIFIER_PIPELINE_V36: SkillModifierPipeline = {
  tpMorphs: V36_TP_MORPHS,
  buildMorphs: V36_BUILD_MORPHS,
  compile: compileSkillModifierPipelineV36,
};
