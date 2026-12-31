import { caption } from './displayNames';
// src/core/cancelGraph.ts — WS-4 §1 Engine-Level Declarative Cancel Graph & Dark Knight Dual-Page Chain Scheduler (weaponRules >= 36)
// Zero DOM, 60Hz deterministic, shared identically by CombatSimulation (Dojo) and DungeonRunEngine (Dungeon).

import { FIXED_FPS } from './physics';
import { isHeavyWeapon } from './skillShapes';
import type { PlayableJobId } from './progression';
import type { HotbarSlotKey } from './skillRoster';
import type { ElementType, SkillDefinition, SkillHitEvent } from './types';

export type CancelSkillTag =
  | 'basic'
  | 'skill_z'
  | 'active_non_cube'
  | 'active_cube'
  | 'awakening'
  | 'air_skill'
  | 'grab'
  | 'heavy_weapon'
  | 'gunner_melee'       // 漫游全体术（滑铲/膝撞/回旋踢/瞬踢/踏射/浮空劫击）
  | 'gunner_ranged'      // 漫游全射术（爆头/回头/三重/移射/飞旋乱枪/多爆/双鹰/疾风骤雨）
  | 'vanguard_smash'     // 征战独立极速战戟猛攻动作（11t）
  | 'elven_chain_rush'   // 精灵极速剑盾猛攻切链动作（ek_f，11t）
  | 'elven_finisher'     // 精灵剑盾强袭（ek_e，耗 C 核爆）
  | 'kunoichi_ninjutsu'  // 忍者全部火遁/忍术
  | 'rogue_starter'      // 刺客可接 Hit End 的前置主动技
  | 'rogue_hit_end'      // 刺客差异化终结收招
  | 'dk_chain_skill'     // 黑暗武士连招链技能
  | 'buff';

export interface CancelChargePoolSpec {
  poolId: string;
  maxCharges: number;
  regenTicks: number; // 60Hz 回复间隔（受 ClassPassiveSpec 武器精通动态缩减）
  initialCharges: number;
  refillOnBuffSkillIds?: readonly string[];
}

export interface ResidualCloneCancelSpec {
  enabled: boolean;
  /** 留影在原地将原技能（含完整 SkillFormSpec 蓄力/弹道/火场）代放完毕。 */
  finishCurrentCast: boolean;
  damageRatio: number; // 忍者残影术 = 1.0（完整代放）
  element: ElementType | null;
  /** 同屏上限 4 具代放残影；触发第 5 具时当刻强制结算最老残影（id 最小）剩余预算伤害并腾位。 */
  maxConcurrentClones: number;
  overflowPolicy: 'settle_oldest_remaining_budget';
  vfxTag: string;
}

export interface RhythmMeterSpec {
  windowTicks: number; // 90t (1.5s)
  maxStep: number; // 6 (1C..6C)
  damageStepPct: number; // 0.15 (+15% .. +90%)
  /** 双绿区：[0.15..0.25, 0.56..0.68]，兼顾快招瞬接与慢招大招。 */
  sweetZones: readonly (readonly [number, number])[];
  /** 允许空挥叠链最高层数（精灵设为 3，4C~6C 仍须命中确认）。 */
  allowWhiffUpToStep: number;
  finisherConsume?: {
    targetSkillIds: readonly string[];
    bonusDamagePctPerStep: number;
    bonusAreaPctPerStep: number;
  };
}

export interface CancelEdgeRule {
  id: string;
  fromTags: readonly CancelSkillTag[];
  toTags: readonly CancelSkillTag[];
  forbidSameSkill: boolean;
  windowMode: 'on_hit' | 'recovery' | 'any_active' | 'rhythm_green_zone' | 'active_or_air';
  minTickRatio?: number;
  poolId?: string;
  poolCost?: number;
  maxChainsPerCombo?: number;
  bonusDamageMult: number;
  grantSuperArmorTicks?: number;
  bypassTargetCooldown?: boolean;
  spawnResidualClone?: ResidualCloneCancelSpec;
  vfxTag?: string;
}

export interface CancelGraphSpec {
  jobId: PlayableJobId;
  pools: readonly CancelChargePoolSpec[];
  edges: readonly CancelEdgeRule[];
  rhythmMeter?: RhythmMeterSpec;
}

export interface RogueHitEndVariantSpec {
  sourceSkillId: string;
  label: string;
  dashVx: number;
  aerialAllowed: boolean;
  totalTicks: number;
  hits: readonly SkillHitEvent[];
  vfxType: string;
}

/** 黑暗武士双页排链定义：显式绑定 (boundPage, boundSlotKey)，接入 ADR-6 巴鲁姆克占槽计算。 */
export interface DarkKnightChainDef {
  chainIndex: 0 | 1 | 2;
  boundPage: 0 | 1;
  boundSlotKey: HotbarSlotKey;
  stageSkillIds: readonly string[]; // 长度严格位于 [4, 6]
}

export interface DarkKnightChainRuntimeState {
  chains: Array<{
    chainIndex: 0 | 1 | 2;
    activeStageIndex: number;
    windowTicks: number;
    sharedCooldownTicks: number;
    lastCastTick: number;
  }>;
  timeEnergy: number; // 0..5，满 5 格供单槽大招直接 6 阶 200% 跳发
}

export interface ResidualCloneRuntimeEntry {
  id: number;
  sourceSkillId: string;
  remainingTicks: number;
  totalTicks: number;
  x: number;
  y: number;
  chargeTierIndex: number;
  areaScale: number;
  remainingBudgetPct: number;
  remainingBudgetFixed: number;
}

export interface CancelGraphCrossRoomSnapshot {
  pools: Record<string, { charges: number; regenTimer: number }>;
  dkTimeEnergy: number;
  dkChainSharedCooldowns: Record<number, number>;
  rogueStars: number;
}

// ============================================================================
// Constants & Dedicated Synthetic Actions
// ============================================================================

export const VANGUARD_IMPACT_SMASH_SKILL_ID = 'van_impact_smash_act';
export const ELVEN_CHAIN_RUSH_TICKS_V36 = 11;
export const DK_CHAIN_WINDOW_TICKS = 75;
export const DK_STAGE_MULTS_V36: readonly number[] = [1.0, 1.2, 1.4, 1.6, 1.8, 2.0];
export const DK_MAX_TIME_ENERGY = 5;
export const ROGUE_MAX_STARS_V36 = 5;
export const ROGUE_HIT_END_WINDOW_TICKS_V36 = 42;
export const ROGUE_HIT_END_STAR_STEP_PCT_V36 = 0.15;

/** Standalone 11-tick Vanguard Impact Smash action (completely decoupled from van_s and van_h!). */
export function createVanguardImpactSmashSkillV36(): SkillDefinition {
  return {
    id: VANGUARD_IMPACT_SMASH_SKILL_ID,
    canonicalRefId: 'v36:vanguard:van_impact_smash_act',
    referenceUse: 'original',
    name: '战戟猛攻',
    slotKey: 'Space',
    unlockLevel: 15,
    spCost: 0,
    cubeCost: 0,
    mpCostBase: 0,
    cooldownSec: 0,
    command: ['Space'],
    scalingMode: 'fixed',
    isBasicTraining: false,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: [4, 10],
    isGrab: false,
    buffEffect: null,
    minWeaponRules: 36,
    skillOrigin: 'v36_active',
    assignableToHotbar: false,
    timeline: {
      totalTicks: 11,
      superArmorTicks: [0, 11],
      invulnTicks: null,
      dashVelocityX: 260,
      hits: [
        {
          activeTicks: [3, 7],
          hitbox: { x: [-12, 195], y: [-58, 58], z: [0, 124] },
          damageMode: 'physical_percent',
          percentValue: 480,
          fixedValue: 0,
          basePoiseDamage: 18,
          hitstopMult: 0.72,
          hitstunTicks: 20,
          launch: { x: 85, y: 0, z: 32 },
          statusInflict: null,
          vfxType: 'slash_arc',
        },
      ],
    },
  };
}

/** Fast 11t single-hit Elven Knight Chain Rush (`ek_f`) rewrite under weaponRules >= 36. */
export function rewriteElvenChainRushSkillV36(base: SkillDefinition): SkillDefinition {
  const firstHit = base.timeline.hits[0];
  const totalPct = base.timeline.hits.reduce((sum, h) => sum + h.percentValue, 0);
  const totalFix = base.timeline.hits.reduce((sum, h) => sum + h.fixedValue, 0);
  const totalPoise = base.timeline.hits.reduce((sum, h) => sum + h.basePoiseDamage, 0);
  const singleHit: SkillHitEvent = firstHit
    ? {
        ...firstHit,
        activeTicks: [3, 7],
        percentValue: totalPct,
        fixedValue: totalFix,
        basePoiseDamage: Math.max(12, totalPoise),
        hitstopMult: 0.68,
        vfxType: 'ek_chain_rush_burst',
      }
    : {
        activeTicks: [3, 7],
        hitbox: { x: [-12, 180], y: [-56, 56], z: [0, 120] },
        damageMode: 'physical_percent',
        percentValue: 620,
        fixedValue: 0,
        basePoiseDamage: 16,
        hitstopMult: 0.68,
        hitstunTicks: 18,
        launch: { x: 70, y: 0, z: 24 },
        statusInflict: null,
        vfxType: 'ek_chain_rush_burst',
      };
  return {
    ...base,
    timeline: {
      ...base.timeline,
      totalTicks: ELVEN_CHAIN_RUSH_TICKS_V36,
      superArmorTicks: [0, ELVEN_CHAIN_RUSH_TICKS_V36],
      hits: [singleHit],
    },
  };
}

// ============================================================================
// Rogue Differentiated Hit End Variants Table (WS-4 §1.3 #7)
// ============================================================================

function makeHitEndEvent(
  activeTicks: [number, number],
  x: [number, number],
  y: [number, number],
  z: [number, number],
  percentValue: number,
  basePoiseDamage: number,
  launch: { x: number; y: number; z: number },
  vfxType: string,
): SkillHitEvent {
  return {
    activeTicks,
    hitbox: { x, y, z },
    damageMode: 'physical_percent',
    percentValue,
    fixedValue: 0,
    basePoiseDamage,
    hitstopMult: 0.92,
    hitstunTicks: 22,
    launch,
    statusInflict: null,
    vfxType,
  };
}

export const ROGUE_HIT_END_VARIANTS: Readonly<Record<string, RogueHitEndVariantSpec>> = Object.freeze({
  rog_a: {
    sourceSkillId: 'rog_a',
    label: '终结 · 翔击穿刺',
    dashVx: 240,
    aerialAllowed: true,
    totalTicks: 12,
    hits: [
      makeHitEndEvent([2, 6], [-10, 195], [-54, 54], [0, 145], 480, 16, { x: 95, y: 0, z: 210 }, 'dagger_flash'),
    ],
    vfxType: 'dagger_flash',
  },
  rog_s: {
    sourceSkillId: 'rog_s',
    label: '终结 · 弧光双闪',
    dashVx: 360,
    aerialAllowed: true,
    totalTicks: 14,
    hits: [
      makeHitEndEvent([2, 5], [-16, 215], [-60, 60], [0, 128], 260, 10, { x: 75, y: 0, z: 40 }, 'cross_slash'),
      makeHitEndEvent([7, 10], [-16, 235], [-64, 64], [0, 132], 300, 12, { x: 135, y: 0, z: 95 }, 'cross_slash'),
    ],
    vfxType: 'cross_slash',
  },
  rog_d: {
    sourceSkillId: 'rog_d',
    label: caption("终结 · 刃风暴回旋"),
    dashVx: 140,
    aerialAllowed: false,
    totalTicks: 16,
    hits: [
      makeHitEndEvent([2, 5], [-95, 165], [-86, 86], [0, 136], 290, 11, { x: 40, y: 0, z: 75 }, 'suction_vortex_loop'),
      makeHitEndEvent([8, 12], [-105, 185], [-92, 92], [0, 142], 350, 14, { x: 120, y: 0, z: 160 }, 'suction_vortex_loop'),
    ],
    vfxType: 'suction_vortex_loop',
  },
  rog_f: {
    sourceSkillId: 'rog_f',
    label: caption("终结 · 逐风连舞追斩"),
    dashVx: 290,
    aerialAllowed: true,
    totalTicks: 15,
    hits: [
      makeHitEndEvent([2, 6], [-12, 220], [-62, 62], [0, 140], 310, 12, { x: 80, y: 0, z: 110 }, 'blade_storm'),
      makeHitEndEvent([8, 12], [-12, 240], [-68, 68], [0, 148], 370, 15, { x: 150, y: 0, z: 185 }, 'blade_storm'),
    ],
    vfxType: 'blade_storm',
  },
  rog_h: {
    sourceSkillId: 'rog_h',
    label: '终结 · 飓风坠击',
    dashVx: 190,
    aerialAllowed: true,
    totalTicks: 16,
    hits: [
      makeHitEndEvent([3, 8], [-65, 210], [-82, 82], [-80, 150], 640, 22, { x: 140, y: 0, z: -120 }, 'ground_slam'),
    ],
    vfxType: 'ground_slam',
  },
  rog_q: {
    sourceSkillId: 'rog_q',
    label: '终结 · 绝杀斩裂',
    dashVx: 320,
    aerialAllowed: false,
    totalTicks: 15,
    hits: [
      makeHitEndEvent([3, 7], [-18, 250], [-74, 74], [0, 145], 680, 20, { x: 165, y: 0, z: 130 }, 'blood_slash_mega'),
    ],
    vfxType: 'blood_slash_mega',
  },
  rog_w: {
    sourceSkillId: 'rog_w',
    label: caption("终结 · 闪切连切"),
    dashVx: 280,
    aerialAllowed: true,
    totalTicks: 18,
    hits: [
      makeHitEndEvent([2, 5], [-20, 230], [-72, 72], [0, 150], 240, 10, { x: 45, y: 0, z: 95 }, 'lightning_strike'),
      makeHitEndEvent([7, 10], [-20, 245], [-76, 76], [0, 155], 250, 10, { x: 55, y: 0, z: 120 }, 'lightning_strike'),
      makeHitEndEvent([12, 16], [-30, 265], [-84, 84], [0, 160], 340, 16, { x: 160, y: 0, z: 210 }, 'lightning_strike'),
    ],
    vfxType: 'lightning_strike',
  },
  rog_e: {
    sourceSkillId: 'rog_e',
    label: '终结 · 陨落螺旋星爆',
    dashVx: 210,
    aerialAllowed: true,
    totalTicks: 20,
    hits: [
      makeHitEndEvent([3, 8], [-90, 250], [-96, 96], [0, 165], 420, 16, { x: 90, y: 0, z: 150 }, 'nova_burst'),
      makeHitEndEvent([11, 16], [-110, 275], [-108, 108], [0, 175], 540, 22, { x: 180, y: 0, z: 225 }, 'nova_burst'),
    ],
    vfxType: 'nova_burst',
  },
  rog_shining_cut: {
    sourceSkillId: 'rog_shining_cut',
    label: '终结 · 弧光疾闪回切',
    dashVx: 390,
    aerialAllowed: true,
    totalTicks: 13,
    hits: [
      makeHitEndEvent([2, 6], [-24, 245], [-66, 66], [0, 136], 520, 16, { x: 145, y: 0, z: 85 }, 'cross_slash'),
    ],
    vfxType: 'cross_slash',
  },
  rog_hurricane_rush: {
    sourceSkillId: 'rog_hurricane_rush',
    label: '终结 · 疾风旋刃落斩',
    dashVx: 175,
    aerialAllowed: true,
    totalTicks: 16,
    hits: [
      makeHitEndEvent([3, 9], [-85, 225], [-92, 92], [0, 155], 660, 20, { x: 130, y: 0, z: 170 }, 'suction_vortex_loop'),
    ],
    vfxType: 'suction_vortex_loop',
  },
  rog_excel_strike: {
    sourceSkillId: 'rog_excel_strike',
    label: '终结 · 极速星芒终焉',
    dashVx: 340,
    aerialAllowed: true,
    totalTicks: 20,
    hits: [
      makeHitEndEvent([3, 7], [-40, 260], [-88, 88], [0, 160], 390, 14, { x: 75, y: 0, z: 130 }, 'nova_burst'),
      makeHitEndEvent([11, 16], [-60, 290], [-102, 102], [0, 170], 590, 24, { x: 195, y: 0, z: 240 }, 'nova_burst'),
    ],
    vfxType: 'nova_burst',
  },
});

export function getRogueHitEndVariantV36(sourceSkillId: string): RogueHitEndVariantSpec {
  if (Object.hasOwn(ROGUE_HIT_END_VARIANTS, sourceSkillId)) {
    return ROGUE_HIT_END_VARIANTS[sourceSkillId]!;
  }
  return ROGUE_HIT_END_VARIANTS.rog_a!;
}

// ============================================================================
// Dark Knight Dual-Page Chain Scheduler Defaults & Validation (WS-4 §1.3 #9)
// ============================================================================

export function defaultDarkKnightChains(): DarkKnightChainDef[] {
  return [
    {
      chainIndex: 0,
      boundPage: 0,
      boundSlotKey: 'A',
      stageSkillIds: ['dk_z', 'dk_a', 'dk_s', 'dk_d', 'dk_h'],
    },
    {
      chainIndex: 1,
      boundPage: 0,
      boundSlotKey: 'S',
      stageSkillIds: ['dk_a', 'dk_f', 'dk_d', 'dk_q', 'dk_w'],
    },
    {
      chainIndex: 2,
      boundPage: 0,
      boundSlotKey: 'D',
      stageSkillIds: ['dk_s', 'dk_f', 'dk_h', 'dk_q', 'dk_w', 'dk_e'],
    },
  ];
}

export function validateDarkKnightChains(chains: readonly DarkKnightChainDef[]): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (chains.length < 2 || chains.length > 3) {
    errors.push(`Dark Knight chains count must be in [2, 3], got ${chains.length}`);
  }
  const seenSlots = new Set<string>();
  const seenIndices = new Set<number>();
  for (const ch of chains) {
    if (seenIndices.has(ch.chainIndex)) {
      errors.push(`Duplicate Dark Knight chainIndex ${ch.chainIndex}`);
    }
    seenIndices.add(ch.chainIndex);
    const key = `${ch.boundPage}:${ch.boundSlotKey}`;
    if (seenSlots.has(key)) {
      errors.push(`Duplicate Dark Knight chain binding (${key})`);
    }
    seenSlots.add(key);
    if (ch.stageSkillIds.length < 4 || ch.stageSkillIds.length > 6) {
      errors.push(
        `Dark Knight chain ${ch.chainIndex} stageSkillIds length must be in [4, 6], got ${ch.stageSkillIds.length}`,
      );
    }
  }
  return { valid: errors.length === 0, errors };
}

// ============================================================================
// 9-Class Declarative Cancel Graph Specs (WS-4 §1.3)
// ============================================================================

const RANGER_MELEE_SKILL_IDS = new Set([
  'rg_windmill',
  'rg_punisher',
  'rg_barbecue_launch',
  'dash_attack_ranger',
  'air_z_ranger',
  'rg_rising_shot',
  'rg_instant_kick',
  'rg_air_raid',
  'rg_steep_slide',
]);

const RANGER_RANGED_SKILL_IDS = new Set([
  'rg_headshot',
  'rg_triple_tap',
  'rg_wild_shot',
  'rg_moving_shot',
  'rg_multi_headshot',
  'rg_double_gunhawk',
  'rg_awakening_scud_genocide',
  'rg_awakening2_seventh_flow',
  'rng_true_awakening',
  'rg_western_fire',
  'rg_fast_draw_storm',
]);

export const MONK_DUCK_SWAY_DERIVATIVE_IDS = new Set([
  'monk_ducking_dash',
  'monk_sway',
  'monk_duck_cancel_d',
  'mk_duck_sway_step',
  'monk_stance_straight',
  'monk_stance_upper',
  'monk_stance_body_blow',
  'monk_stance_chopper',
  'monk_duck_straight',
  'monk_duck_upper',
  'monk_duck_body_blow',
  'monk_duck_chopper',
]);

/** Classify a skill into declarative CancelSkillTags for CancelGraph edge matching. */
export function classifyCancelSkillTags(
  jobId: PlayableJobId,
  skill: Pick<SkillDefinition, 'id' | 'slotKey' | 'cubeCost' | 'isGrab' | 'isAerial' | 'buffEffect'> & {
    timeline?: { hits: readonly unknown[] };
  },
  isAirborne = false,
): CancelSkillTag[] {
  const tags: CancelSkillTag[] = [];
  const isPureBuff = Boolean(skill.buffEffect && (skill.timeline?.hits.length ?? 0) === 0);

  if (skill.slotKey === 'X') {
    tags.push('basic');
  } else if (skill.slotKey === 'Z') {
    tags.push('skill_z');
  } else if (skill.slotKey === 'R' || skill.slotKey === 'T' || skill.slotKey === 'Y') {
    tags.push('awakening');
  } else if (isPureBuff) {
    tags.push('buff');
  } else if (skill.cubeCost > 0) {
    tags.push('active_cube');
  } else {
    tags.push('active_non_cube');
  }

  if (jobId==='launcher'&&isHeavyWeapon(skill.id))tags.push('heavy_weapon');
  if (skill.isGrab) tags.push('grab');
  if (skill.isAerial || isAirborne) tags.push('air_skill');

  if (jobId === 'ranger') {
    if (RANGER_MELEE_SKILL_IDS.has(skill.id)) tags.push('gunner_melee');
    else if (RANGER_RANGED_SKILL_IDS.has(skill.id)) tags.push('gunner_ranged');
    else if (skill.isGrab || skill.slotKey === 'Z') tags.push('gunner_melee');
    else if (!isPureBuff && skill.slotKey !== 'X') tags.push('gunner_ranged');
  } else if (jobId === 'vanguard') {
    if (skill.id === VANGUARD_IMPACT_SMASH_SKILL_ID) {
      return ['vanguard_smash'];
    }
  } else if (jobId === 'elven_knight') {
    if (skill.id === 'ek_f') tags.push('elven_chain_rush');
    if (skill.id === 'ek_e') tags.push('elven_finisher');
  } else if (jobId === 'kunoichi') {
    if (!isPureBuff && skill.slotKey !== 'X') {
      tags.push('kunoichi_ninjutsu');
    }
  } else if (jobId === 'rogue') {
    if (skill.id === 'rogue_hit_end') {
      return ['rogue_hit_end'];
    }
    if (!isPureBuff && skill.slotKey !== 'X') {
      tags.push('rogue_starter');
    }
  } else if (jobId === 'dark_knight') {
    if (!isPureBuff && skill.slotKey !== 'X') {
      tags.push('dk_chain_skill');
    }
  }

  return tags;
}

export const V36_CANCEL_GRAPHS: Readonly<Partial<Record<PlayableJobId, CancelGraphSpec>>> = Object.freeze({
  // 1. Striker: Muscle Shift 5 charges / 240t / Power Fist refill; opens cancel into R/T/Y awakenings AND aerial cancel!
  striker: {
    jobId: 'striker',
    pools: [
      {
        poolId: 'striker_muscle',
        maxCharges: 5,
        regenTicks: 240,
        initialCharges: 5,
        refillOnBuffSkillIds: ['st_power_fist'],
      },
    ],
    edges: [
      {
        id: 'striker_muscle_shift',
        fromTags: ['active_non_cube', 'active_cube', 'air_skill', 'skill_z'],
        toTags: ['active_non_cube', 'active_cube', 'awakening', 'air_skill', 'skill_z'],
        forbidSameSkill: true,
        windowMode: 'active_or_air',
        poolId: 'striker_muscle',
        poolCost: 1,
        bonusDamageMult: 1.15,
        vfxTag: 'striker_muscle_shift',
      },
    ],
  },

  launcher: {
    jobId:'launcher',pools:[],
    edges:[{
      id:'launcher_concentrated_chain',fromTags:['heavy_weapon'],toTags:['heavy_weapon'],
      forbidSameSkill:true,windowMode:'active_or_air',maxChainsPerCombo:5,bonusDamageMult:1,
    }],
  },

  // 2. Ranger: Full Melee <-> Full Ranged bidirectional 5-chain (+10% dmg, +12t super armor)
  ranger: {
    jobId: 'ranger',
    pools: [],
    edges: [
      {
        id: 'ranger_melee_to_ranged',
        fromTags: ['gunner_melee'],
        toTags: ['gunner_ranged'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        maxChainsPerCombo: 5,
        bonusDamageMult: 1.1,
        grantSuperArmorTicks: 12,
        vfxTag: 'rg_stylish_cancel',
      },
      {
        id: 'ranger_ranged_to_melee',
        fromTags: ['gunner_ranged'],
        toTags: ['gunner_melee'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        maxChainsPerCombo: 5,
        bonusDamageMult: 1.1,
        grantSuperArmorTicks: 12,
        vfxTag: 'rg_stylish_cancel',
      },
    ],
  },

  // 3. Sword Master: Imperial Swordsmanship 5 charges / 240t (Katana mastery x0.625 -> 150t) + Magic Sword Medley trigger
  sword_master: {
    jobId: 'sword_master',
    pools: [
      {
        poolId: 'sm_imperial',
        maxCharges: 5,
        regenTicks: 240,
        initialCharges: 5,
      },
    ],
    edges: [
      {
        id: 'sm_imperial_cancel',
        fromTags: ['active_non_cube', 'active_cube', 'skill_z'],
        toTags: ['active_non_cube', 'active_cube', 'skill_z', 'awakening'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        poolId: 'sm_imperial',
        poolCost: 1,
        bonusDamageMult: 1.15,
        vfxTag: 'sm_elemental_blades',
      },
    ],
  },

  // 4. Vanguard: Impact Smash 3 charges / 210t; standalone 11t `van_impact_smash_act` bidirectional cancel!
  vanguard: {
    jobId: 'vanguard',
    pools: [
      {
        poolId: 'van_impact',
        maxCharges: 3,
        regenTicks: 210,
        initialCharges: 3,
      },
    ],
    edges: [
      {
        id: 'van_into_smash',
        fromTags: ['active_non_cube', 'active_cube', 'skill_z', 'awakening'],
        toTags: ['vanguard_smash'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        poolId: 'van_impact',
        poolCost: 1,
        bonusDamageMult: 1.15,
        grantSuperArmorTicks: 24,
        bypassTargetCooldown: true,
        vfxTag: 'van_impact_smash',
      },
      {
        id: 'van_out_of_smash',
        fromTags: ['vanguard_smash'],
        toTags: ['active_non_cube', 'active_cube', 'awakening', 'skill_z'],
        forbidSameSkill: true,
        windowMode: 'any_active',
        minTickRatio: 4 / 11,
        bonusDamageMult: 1.15,
        vfxTag: 'van_impact_smash_out',
      },
    ],
  },

  // 5. Monk: Dry Out 1 charge / 360t (2nd Awakening passive -> 240t); Ducking/Sway 4 derivatives NEVER spend Dry Out!
  monk: {
    jobId: 'monk',
    pools: [
      {
        poolId: 'monk_dry_out',
        maxCharges: 1,
        regenTicks: 360,
        initialCharges: 1,
      },
    ],
    edges: [
      {
        id: 'monk_dry_out_cancel',
        fromTags: ['active_non_cube', 'active_cube', 'skill_z'],
        toTags: ['active_non_cube', 'active_cube', 'awakening', 'skill_z'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        poolId: 'monk_dry_out',
        poolCost: 1,
        bonusDamageMult: 1.15,
        vfxTag: 'monk_dry_out_flash',
      },
    ],
  },

  // 6. Kunoichi: Shadow Clone 6 charges / 180t, 1.0x residual clone finish, max 4 concurrent -> 5th force-settles oldest!
  kunoichi: {
    jobId: 'kunoichi',
    pools: [
      {
        poolId: 'kun_shadow_clone',
        maxCharges: 6,
        regenTicks: 180,
        initialCharges: 6,
      },
    ],
    edges: [
      {
        id: 'kunoichi_shadow_clone_cancel',
        fromTags: ['kunoichi_ninjutsu'],
        toTags: ['kunoichi_ninjutsu', 'awakening'],
        forbidSameSkill: true,
        windowMode: 'any_active',
        poolId: 'kun_shadow_clone',
        poolCost: 1,
        bonusDamageMult: 1.0,
        spawnResidualClone: {
          enabled: true,
          finishCurrentCast: true,
          damageRatio: 1.0,
          element: 'fire',
          maxConcurrentClones: 4,
          overflowPolicy: 'settle_oldest_remaining_budget',
          vfxTag: 'kun_fire_shadow_clone',
        },
        vfxTag: 'kun_fire_shadow_clone',
      },
    ],
  },

  // 7. Rogue: Differentiated Hit End -> starter chain
  rogue: {
    jobId: 'rogue',
    pools: [],
    edges: [
      {
        id: 'rogue_starter_to_hit_end',
        fromTags: ['rogue_starter'],
        toTags: ['rogue_hit_end'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        bonusDamageMult: 1.0,
        vfxTag: 'dagger_flash',
      },
      {
        id: 'rogue_hit_end_to_starter',
        fromTags: ['rogue_hit_end'],
        toTags: ['rogue_starter'],
        forbidSameSkill: true,
        windowMode: 'any_active',
        minTickRatio: 0.45,
        bonusDamageMult: 1.1,
        vfxTag: 'dagger_flash',
      },
    ],
  },

  // 8. Elven Knight: 1C-6C dual sweet zones [0.15..0.25, 0.56..0.68], whiff up to 3C, 4C-6C hit-confirmed, ek_e consumes C!
  elven_knight: {
    jobId: 'elven_knight',
    pools: [],
    edges: [
      {
        id: 'ek_chain_rush_cut',
        fromTags: ['active_non_cube', 'active_cube', 'skill_z'],
        toTags: ['elven_chain_rush'],
        forbidSameSkill: true,
        windowMode: 'rhythm_green_zone',
        bonusDamageMult: 1.15,
        grantSuperArmorTicks: 12,
        bypassTargetCooldown: true,
        vfxTag: 'ek_chain_rush_burst',
      },
      {
        id: 'ek_chain_rush_to_skill',
        fromTags: ['elven_chain_rush'],
        toTags: ['active_non_cube', 'active_cube', 'elven_finisher', 'awakening', 'skill_z'],
        forbidSameSkill: true,
        windowMode: 'any_active',
        minTickRatio: 4 / 11,
        bonusDamageMult: 1.0,
        vfxTag: 'ek_chain_rush_burst',
      },
    ],
    rhythmMeter: {
      windowTicks: 90,
      maxStep: 6,
      damageStepPct: 0.15,
      sweetZones: [
        [0.15, 0.25],
        [0.56, 0.68],
      ],
      allowWhiffUpToStep: 3,
      finisherConsume: {
        targetSkillIds: ['ek_e'],
        bonusDamagePctPerStep: 0.18,
        bonusAreaPctPerStep: 0.1,
      },
    },
  },

  // 9. Dark Knight: Dual-Page Chain Scheduler (2-3 chains, 4-6 stages, 100%->200%, 5-pip timeEnergy jump-cast)
  dark_knight: {
    jobId: 'dark_knight',
    pools: [],
    edges: [
      {
        id: 'dk_chain_stage_cancel',
        fromTags: ['dk_chain_skill'],
        toTags: ['dk_chain_skill'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        bonusDamageMult: 1.0,
        vfxTag: 'dark_knight_chain_link',
      },
    ],
  },

  // --- WS-5A Layer-1 Voyage Cancel Graphs (weaponRules >= 36) ---
  // T3 glass_boxer (女蓝拳): Dry Out cancel skeleton
  glass_boxer: {
    jobId: 'glass_boxer',
    pools: [
      {
        poolId: 'gb_dry_out',
        maxCharges: 1,
        regenTicks: 360,
        initialCharges: 1,
      },
    ],
    edges: [
      {
        id: 'gb_dry_out_cancel',
        fromTags: ['active_non_cube', 'active_cube', 'skill_z'],
        toTags: ['active_non_cube', 'active_cube', 'awakening', 'skill_z'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        poolId: 'gb_dry_out',
        poolCost: 1,
        bonusDamageMult: 1.15,
        vfxTag: 'monk_dry_out_flash',
      },
    ],
  },

  // T1 red_ferry (刃影): 1.0.17 tapes used a flat bonus. New casts transfer unspent hit segments.
  red_ferry: {
    jobId: 'red_ferry',
    pools: [
      {
        poolId: 'rf_sheathe',
        maxCharges: 4,
        regenTicks: 180,
        initialCharges: 4,
      },
    ],
    edges: [
      {
        id: 'rf_sheathe_merge_cancel',
        fromTags: ['active_non_cube', 'active_cube', 'air_skill', 'skill_z'],
        toTags: ['active_non_cube', 'active_cube', 'awakening', 'air_skill'],
        forbidSameSkill: true,
        windowMode: 'active_or_air',
        poolId: 'rf_sheathe',
        poolCost: 1,
        bonusDamageMult: 1.2,
        vfxTag: 'wm_draw_sword_ex',
      },
    ],
  },

  // T1 blue_runner (男破阵拳师): 5-charge Muscle Shift + Flame Walk double-cancel acceleration
  blue_runner: {
    jobId: 'blue_runner',
    pools: [
      {
        poolId: 'br_muscle_shift',
        maxCharges: 5,
        regenTicks: 240,
        initialCharges: 5,
        refillOnBuffSkillIds: ['voy_blue_runner_G'],
      },
    ],
    edges: [
      {
        id: 'br_muscle_shift_cancel',
        fromTags: ['active_non_cube', 'active_cube', 'air_skill', 'skill_z'],
        toTags: ['active_non_cube', 'active_cube', 'awakening', 'air_skill', 'skill_z'],
        forbidSameSkill: true,
        windowMode: 'active_or_air',
        poolId: 'br_muscle_shift',
        poolCost: 1,
        bonusDamageMult: 1.15,
        vfxTag: 'striker_muscle_shift',
      },
    ],
  },

  // T1 rose_turn (女漫游): Chain-Blade Glint 5-chain stylish cancel (+12% dmg, +12t super armor)
  rose_turn: {
    jobId: 'rose_turn',
    pools: [],
    edges: [
      {
        id: 'ros_chain_glint_cancel',
        fromTags: ['active_non_cube', 'active_cube', 'air_skill', 'skill_z'],
        toTags: ['active_non_cube', 'active_cube', 'awakening', 'air_skill'],
        forbidSameSkill: true,
        windowMode: 'on_hit',
        maxChainsPerCombo: 5,
        bonusDamageMult: 1.12,
        grantSuperArmorTicks: 12,
        vfxTag: 'rg_stylish_cancel',
      },
    ],
  },

  // T2 north_pike (决战者/赵云): Mirage Stance residual-clone cancel (4 charges / 160t)
  north_pike: {
    jobId: 'north_pike',
    pools: [
      {
        poolId: 'np_mirage_stance',
        maxCharges: 4,
        regenTicks: 160,
        initialCharges: 4,
      },
    ],
    edges: [
      {
        id: 'np_mirage_clone_cancel',
        fromTags: ['active_non_cube', 'active_cube', 'skill_z'],
        toTags: ['active_non_cube', 'active_cube', 'awakening', 'skill_z'],
        forbidSameSkill: true,
        windowMode: 'any_active',
        poolId: 'np_mirage_stance',
        poolCost: 1,
        bonusDamageMult: 1.15,
        spawnResidualClone: {
          enabled: true,
          finishCurrentCast: true,
          damageRatio: 1.0,
          element: 'ice',
          maxConcurrentClones: 4,
          overflowPolicy: 'settle_oldest_remaining_budget',
          vfxTag: 'thrust_dash',
        },
        vfxTag: 'thrust_dash',
      },
    ],
  },
});

export interface CancelEvaluationResult {
  allowed: boolean;
  edgeId: string | null;
  reason:
    | 'none'
    | 'edge_matched'
    | 'elven_chain_miss'
    | 'elven_whiff_requires_hit'
    | 'pool_empty'
    | 'combo_cap_reached'
    | 'monk_duck_exempt';
  bonusDamageMult: number;
  grantSuperArmorTicks: number;
  bypassTargetCooldown: boolean;
  spawnResidualClone?: ResidualCloneCancelSpec;
  triggerMagicSwordMedley?: boolean;
  chainStep?: number;
  vfxTag?: string;
}

export interface DarkKnightResolvedChainCast {
  handled: boolean;
  blockedBySharedCd?: boolean;
  chainIndex?: 0 | 1 | 2;
  stageIndex?: number;
  stageSkillId?: string;
  stageDamageMult: number;
  consumedFullTimeEnergy?: boolean;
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
 * Unified 60Hz deterministic CancelGraphRuntime shared identically by CombatSimulation & DungeonRunEngine.
 * Strictly gated to `weaponRules >= 36`; `rules <= 35` stays 100% untouched on legacy paths.
 */
export class CancelGraphRuntime {
  public legacyV36Playback = false;
  private pools = new Map<string, { charges: number; regenTimer: number }>();
  private activeCancelBonusMult = 1.0;
  private comboChainCount = 0;
  private residualClones: ResidualCloneRuntimeEntry[] = [];
  private nextCloneId = 1;

  // Elven Knight V36 Rhythm Meter
  private rhythmStep = 0;
  private rhythmWindowTicks = 0;
  private rhythmLastStarterId = '';
  private rhythmStarterHasHit = false;
  private elvenFinisherBonusMult = 1.0;
  private elvenFinisherAreaMult = 1.0;

  // Dark Knight V36 Dual-Page Chains + 5-pip Time Energy
  private dkDefs: DarkKnightChainDef[] = defaultDarkKnightChains();
  private dkState: DarkKnightChainRuntimeState = this.createInitialDkState(this.dkDefs);
  private activeDkStageMult = 1.0;

  // Rogue V36 Swift Shadow Stars & Hit End source tracking
  private rogueStars = 0;
  private rogueLastStarCastTick = -1;
  private rogueHitEndWindowTicks = 0;
  private rogueHitEndSourceSkillId = '';
  private rogueHitEndPhysicalKey = '';

  constructor(initialJobId?: PlayableJobId) {
    if (initialJobId) {
      this.initPoolsForJob(initialJobId);
    }
  }

  private createInitialDkState(defs: readonly DarkKnightChainDef[]): DarkKnightChainRuntimeState {
    return {
      chains: defs.map((d) => ({
        chainIndex: d.chainIndex,
        activeStageIndex: 0,
        windowTicks: 0,
        sharedCooldownTicks: 0,
        lastCastTick: -1,
      })),
      timeEnergy: 0,
    };
  }

  public initPoolsForJob(jobId: PlayableJobId): void {
    this.pools.clear();
    const spec = V36_CANCEL_GRAPHS[jobId];
    if (spec) {
      for (const p of spec.pools) {
        this.pools.set(p.poolId, { charges: p.initialCharges, regenTimer: 0 });
      }
    }
  }

  public reset(jobId?: PlayableJobId): void {
    this.pools.clear();
    this.activeCancelBonusMult = 1.0;
    this.comboChainCount = 0;
    this.residualClones = [];
    this.nextCloneId = 1;
    this.rhythmStep = 0;
    this.rhythmWindowTicks = 0;
    this.rhythmLastStarterId = '';
    this.rhythmStarterHasHit = false;
    this.elvenFinisherBonusMult = 1.0;
    this.elvenFinisherAreaMult = 1.0;
    this.dkState = this.createInitialDkState(this.dkDefs);
    this.activeDkStageMult = 1.0;
    this.rogueStars = 0;
    this.rogueLastStarCastTick = -1;
    this.rogueHitEndWindowTicks = 0;
    this.rogueHitEndSourceSkillId = '';
    this.rogueHitEndPhysicalKey = '';
    if (jobId) this.initPoolsForJob(jobId);
  }

  public resetRoomTransient(): void {
    this.activeCancelBonusMult = 1.0;
    this.comboChainCount = 0;
    this.residualClones = [];
    this.rhythmStep = 0;
    this.rhythmWindowTicks = 0;
    this.rhythmLastStarterId = '';
    this.rhythmStarterHasHit = false;
    this.elvenFinisherBonusMult = 1.0;
    this.elvenFinisherAreaMult = 1.0;
    this.activeDkStageMult = 1.0;
    for (const ch of this.dkState.chains) {
      ch.activeStageIndex = 0;
      ch.windowTicks = 0;
    }
    this.rogueHitEndWindowTicks = 0;
    this.rogueHitEndSourceSkillId = '';
    this.rogueHitEndPhysicalKey = '';
  }

  public configureDarkKnightChains(defs?: readonly DarkKnightChainDef[] | null): void {
    const next = defs && defs.length >= 2 ? defs.map((d) => ({ ...d, stageSkillIds: [...d.stageSkillIds] })) : defaultDarkKnightChains();
    const check = validateDarkKnightChains(next);
    this.dkDefs = check.valid ? next : defaultDarkKnightChains();
    const prevEnergy = this.dkState.timeEnergy;
    this.dkState = this.createInitialDkState(this.dkDefs);
    this.dkState.timeEnergy = prevEnergy;
  }

  public getDarkKnightChainDefs(): readonly DarkKnightChainDef[] {
    return this.dkDefs;
  }

  public getDarkKnightState(): DarkKnightChainRuntimeState {
    return this.dkState;
  }

  /** Return ADR-6 Balmung slot bindings for all active Dark Knight chains (prevents empty-slot cheesing!). */
  public getActiveDarkKnightChainBindings(jobId: PlayableJobId): Array<{
    boundPage: 0 | 1;
    boundSlotKey: HotbarSlotKey;
    skillId: string;
  }> {
    if (jobId !== 'dark_knight') return [];
    return this.dkDefs.map((def) => {
      const rt = this.dkState.chains.find((c) => c.chainIndex === def.chainIndex);
      const stageIdx = Math.max(0, Math.min(def.stageSkillIds.length - 1, rt?.activeStageIndex ?? 0));
      return {
        boundPage: def.boundPage,
        boundSlotKey: def.boundSlotKey,
        skillId: def.stageSkillIds[stageIdx] ?? def.stageSkillIds[0]!,
      };
    });
  }

  /** Read current charge count for a named cancel pool (auto-initializes pool from spec if needed). */
  public getPoolCharges(jobId: PlayableJobId, poolId: string): number {
    this.ensurePoolsInitialized(jobId);
    return this.pools.get(poolId)?.charges ?? 0;
  }

  public getPoolState(jobId: PlayableJobId, poolId: string): { charges: number; regenTimer: number } {
    this.ensurePoolsInitialized(jobId);
    const st = this.pools.get(poolId);
    return st ? { charges: st.charges, regenTimer: st.regenTimer } : { charges: 0, regenTimer: 0 };
  }

  private ensurePoolsInitialized(jobId: PlayableJobId): void {
    const spec = V36_CANCEL_GRAPHS[jobId];
    if (!spec) return;
    for (const p of spec.pools) {
      if (!this.pools.has(p.poolId)) {
        this.pools.set(p.poolId, { charges: p.initialCharges, regenTimer: 0 });
      }
    }
  }

  /** Step all 60Hz timers (pool regen with dynamic weapon/passive regen multipliers, rhythm meter, DK chains, clones). */
  public stepTick(
    jobId: PlayableJobId,
    weaponRules: number,
    cancelPoolRegenMults?: Readonly<Record<string, number>>,
    dkSkillCooldownSecLookup?: (skillId: string) => number,
  ): void {
    if (weaponRules < 36) return;
    this.ensurePoolsInitialized(jobId);
    const spec = V36_CANCEL_GRAPHS[jobId];

    // 1. Charge pool regeneration with dynamic ClassPassiveSpec regen multiplier
    if (spec) {
      for (const poolSpec of spec.pools) {
        const st = this.pools.get(poolSpec.poolId)!;
        if (st.charges < poolSpec.maxCharges) {
          const mult = Math.max(0.25, cancelPoolRegenMults?.[poolSpec.poolId] ?? 1.0);
          const effectiveRegenTicks = Math.max(1, Math.round(poolSpec.regenTicks * mult));
          st.regenTimer += 1;
          if (st.regenTimer >= effectiveRegenTicks) {
            st.regenTimer = 0;
            st.charges = Math.min(poolSpec.maxCharges, st.charges + 1);
          }
        } else {
          st.regenTimer = 0;
        }
      }
    }

    // 2. Residual clone timers (mirror of SkillPrimitiveRuntime shadow_clone_finish for deterministic hash)
    if (this.residualClones.length > 0) {
      for (const cl of this.residualClones) {
        cl.remainingTicks -= 1;
      }
      this.residualClones = this.residualClones.filter((cl) => cl.remainingTicks > 0);
    }

    // 3. Elven Knight rhythm meter countdown
    if (jobId === 'elven_knight' && this.rhythmWindowTicks > 0) {
      this.rhythmWindowTicks -= 1;
      if (this.rhythmWindowTicks <= 0) {
        this.rhythmStep = 0;
        this.rhythmLastStarterId = '';
        this.rhythmStarterHasHit = false;
      }
    }

    // 4. Dark Knight chain windows & shared cooldowns
    if (jobId === 'dark_knight') {
      for (const ch of this.dkState.chains) {
        if (ch.sharedCooldownTicks > 0) {
          ch.sharedCooldownTicks -= 1;
        }
        if (ch.windowTicks > 0) {
          ch.windowTicks -= 1;
          if (ch.windowTicks <= 0 && ch.activeStageIndex > 0) {
            // Broken/timed-out chain enters averaged sharedCooldownTicks across stages!
            const def = this.dkDefs.find((d) => d.chainIndex === ch.chainIndex);
            ch.sharedCooldownTicks = this.computeSharedChainCooldownTicks(def, dkSkillCooldownSecLookup);
            ch.activeStageIndex = 0;
          }
        }
      }
    }

    // 5. Rogue Hit End window countdown
    if (jobId === 'rogue' && this.rogueHitEndWindowTicks > 0) {
      this.rogueHitEndWindowTicks -= 1;
      if (this.rogueHitEndWindowTicks <= 0) {
        this.rogueHitEndSourceSkillId = '';
        this.rogueHitEndPhysicalKey = '';
      }
    }
  }

  private computeSharedChainCooldownTicks(
    def: DarkKnightChainDef | undefined,
    lookup?: (skillId: string) => number,
  ): number {
    if (!def || def.stageSkillIds.length === 0) return 6 * FIXED_FPS;
    let totalSec = 0;
    for (const sid of def.stageSkillIds) {
      totalSec += lookup ? Math.max(1, lookup(sid)) : 6;
    }
    const avgSec = totalSec / def.stageSkillIds.length;
    return Math.max(FIXED_FPS, Math.round(avgSec * FIXED_FPS));
  }

  /** Normalized Elven Knight rhythm cursor in [0, 1] (0 at open -> 1 at expiry). */
  public getElvenRhythmCursor(): number {
    const windowMax = V36_CANCEL_GRAPHS.elven_knight?.rhythmMeter?.windowTicks ?? 90;
    if (this.rhythmWindowTicks <= 0) return 0;
    return (windowMax - this.rhythmWindowTicks) / windowMax;
  }

  public isInElvenSweetZone(cursor = this.getElvenRhythmCursor()): boolean {
    const zones = V36_CANCEL_GRAPHS.elven_knight?.rhythmMeter?.sweetZones ?? [
      [0.15, 0.25],
      [0.56, 0.68],
    ];
    return zones.some(([lo, hi]) => cursor >= lo && cursor <= hi);
  }

  public getElvenRhythmStep(): number {
    return this.rhythmStep;
  }

  public getElvenRhythmWindowTicks(): number {
    return this.rhythmWindowTicks;
  }

  public getComboChainCount(): number {
    return this.comboChainCount;
  }

  public clearCastScopedBuffs(): void {
    this.activeCancelBonusMult = 1.0;
    this.elvenFinisherBonusMult = 1.0;
    this.elvenFinisherAreaMult = 1.0;
  }

  public resetComboChainOnIdle(): void {
    this.comboChainCount = 0;
    this.activeCancelBonusMult = 1.0;
    this.activeDkStageMult = 1.0;
  }

  /**
   * Evaluate (and optionally consume when `dryRun !== true`) a declarative cancel edge
   * from `currentSkill` into `nextSkill` (weaponRules >= 36).
   */
  public tryEvaluateCancel(params: {
    jobId: PlayableJobId;
    weaponRules: number;
    currentSkill: SkillDefinition | null;
    nextSkill: SkillDefinition;
    hasHitCurrentAction: boolean;
    skillTick: number;
    skillEffectiveTotalTicks: number;
    isAirborne?: boolean;
    /** Rekka and Channel advance their own clocks while the legacy timeline is paused. */
    primitiveActive?: boolean;
    concentratedFire?: boolean;
    isMonkDuckDerivative?: boolean;
    /** When true, evaluate eligibility without mutating pools, combo count, or rhythm state. */
    dryRun?: boolean;
  }): CancelEvaluationResult {
    const denied: CancelEvaluationResult = {
      allowed: false,
      edgeId: null,
      reason: 'none',
      bonusDamageMult: 1.0,
      grantSuperArmorTicks: 0,
      bypassTargetCooldown: false,
    };
    if (params.weaponRules < 36 || !params.currentSkill) return denied;
    if (params.jobId==='launcher'&&!params.concentratedFire)return denied;
    const { jobId, currentSkill, nextSkill, hasHitCurrentAction, skillTick, skillEffectiveTotalTicks } = params;
    const dryRun = Boolean(params.dryRun);
    this.ensurePoolsInitialized(jobId);

    // Monk Hard Boundary: Ducking/Sway 4 derivatives STRICTLY NEVER consume `monk_dry_out`!
    if (
      jobId === 'monk' &&
      (params.isMonkDuckDerivative ||
        MONK_DUCK_SWAY_DERIVATIVE_IDS.has(currentSkill.id) ||
        MONK_DUCK_SWAY_DERIVATIVE_IDS.has(nextSkill.id))
    ) {
      return { ...denied, reason: 'monk_duck_exempt' };
    }

    const spec = V36_CANCEL_GRAPHS[jobId];
    if (!spec) return denied;

    const fromTags = classifyCancelSkillTags(jobId, currentSkill, params.isAirborne);
    const toTags = classifyCancelSkillTags(jobId, nextSkill, params.isAirborne);
    const tickRatio = skillTick / Math.max(1, skillEffectiveTotalTicks);
    const inRecovery = tickRatio >= 0.55;

    for (const edge of spec.edges) {
      if (edge.forbidSameSkill && currentSkill.id === nextSkill.id) continue;
      if (!edge.fromTags.some((t) => fromTags.includes(t))) continue;
      if (!edge.toTags.some((t) => toTags.includes(t))) continue;
      if (edge.minTickRatio !== undefined && tickRatio < edge.minTickRatio) continue;

      // Window check
      if (edge.windowMode === 'on_hit') {
        const allowRecoveryAlso = jobId === 'vanguard' || jobId === 'monk';
        if (!hasHitCurrentAction && !(allowRecoveryAlso && inRecovery)) continue;
      } else if (edge.windowMode === 'recovery') {
        if (!inRecovery) continue;
      } else if (edge.windowMode === 'active_or_air') {
        const activeForm = params.primitiveActive &&
          ((!this.legacyV36Playback && edge.id === 'rf_sheathe_merge_cancel') ||
           (params.concentratedFire && edge.id === 'launcher_concentrated_chain'));
        if (!activeForm && (skillTick < 1 || skillTick >= skillEffectiveTotalTicks)) continue;
      } else if (edge.windowMode === 'any_active') {
        if (skillTick < 1) continue;
      } else if (edge.windowMode === 'rhythm_green_zone') {
        // Elven Knight dual sweet zone [0.15..0.25, 0.56..0.68] + allowWhiffUpToStep: 3!
        const meter = spec.rhythmMeter;
        if (!meter || this.rhythmWindowTicks <= 0) continue;
        const cursor = this.getElvenRhythmCursor();
        const inGreen = this.isInElvenSweetZone(cursor);
        if (!inGreen) {
          if (!dryRun) {
            this.rhythmStep = 0;
            this.rhythmWindowTicks = 0;
            this.rhythmLastStarterId = '';
            this.rhythmStarterHasHit = false;
          }
          return { ...denied, reason: 'elven_chain_miss', chainStep: 0 };
        }
        const nextStep = Math.min(meter.maxStep, this.rhythmStep + 1);
        const confirmedHit = hasHitCurrentAction || this.rhythmStarterHasHit;
        if (nextStep > meter.allowWhiffUpToStep && !confirmedHit) {
          return { ...denied, reason: 'elven_whiff_requires_hit', chainStep: this.rhythmStep };
        }
        const stepDmgMult = 1 + nextStep * meter.damageStepPct;
        if (!dryRun) {
          this.rhythmStep = nextStep;
          this.rhythmWindowTicks = meter.windowTicks;
          this.rhythmLastStarterId = nextSkill.id;
          this.rhythmStarterHasHit = false;
          this.activeCancelBonusMult = stepDmgMult;
          this.comboChainCount += 1;
        }
        return {
          allowed: true,
          edgeId: edge.id,
          reason: 'edge_matched',
          bonusDamageMult: stepDmgMult,
          grantSuperArmorTicks: edge.grantSuperArmorTicks ?? 0,
          bypassTargetCooldown: Boolean(edge.bypassTargetCooldown),
          chainStep: nextStep,
          vfxTag: edge.vfxTag,
        };
      }

      // Max chains per combo cap (e.g. Ranger 5-chain)
      if (edge.maxChainsPerCombo !== undefined && this.comboChainCount >= edge.maxChainsPerCombo) {
        return { ...denied, reason: 'combo_cap_reached' };
      }

      // Pool charge check & deduction
      if (edge.poolId && (edge.poolCost ?? 1) > 0) {
        const pool = this.pools.get(edge.poolId);
        const cost = edge.poolCost ?? 1;
        if (!pool || pool.charges < cost) {
          return { ...denied, reason: 'pool_empty' };
        }
        if (!dryRun) {
          pool.charges -= cost;
        }
      }

      const nextChainCount = this.comboChainCount + 1;
      const bonusDamageMult = !this.legacyV36Playback && edge.id === 'rf_sheathe_merge_cancel'
        ? 1 : edge.bonusDamageMult;
      if (!dryRun) {
        this.comboChainCount = nextChainCount;
        this.activeCancelBonusMult = bonusDamageMult;
      }

      return {
        allowed: true,
        edgeId: edge.id,
        reason: 'edge_matched',
        bonusDamageMult,
        grantSuperArmorTicks: edge.grantSuperArmorTicks ?? 0,
        bypassTargetCooldown: Boolean(edge.bypassTargetCooldown),
        spawnResidualClone: edge.spawnResidualClone,
        triggerMagicSwordMedley: jobId === 'sword_master' && edge.id === 'sm_imperial_cancel',
        chainStep: nextChainCount,
        vfxTag: edge.vfxTag,
      };
    }

    return denied;
  }

  /**
   * Register a Kunoichi shadow clone residual cast into CancelGraphRuntime (enforcing max 4 concurrent;
   * returns evicted oldest clone if 5th clone triggers `settle_oldest_remaining_budget`).
   */
  public registerResidualClone(entry: Omit<ResidualCloneRuntimeEntry, 'id'>): {
    cloneId: number;
    evictedOldest: ResidualCloneRuntimeEntry | null;
  } {
    const maxClones =
      V36_CANCEL_GRAPHS.kunoichi?.edges[0]?.spawnResidualClone?.maxConcurrentClones ?? 4;
    let evictedOldest: ResidualCloneRuntimeEntry | null = null;
    if (this.residualClones.length >= maxClones) {
      this.residualClones.sort((a, b) => a.id - b.id);
      evictedOldest = this.residualClones.shift() ?? null;
    }
    const id = this.nextCloneId++;
    this.residualClones.push({ id, ...entry });
    return { cloneId: id, evictedOldest };
  }

  public getResidualClones(): readonly ResidualCloneRuntimeEntry[] {
    return this.residualClones;
  }

  /**
   * Read-only lookup for Dark Knight physical (page, slotKey) chain press.
   * Does NOT advance stage, enter sharedCooldown, or touch timeEnergy until `commitDarkKnightChainPress` is called.
   */
  public peekDarkKnightChainPress(params: {
    page: 0 | 1;
    slotKey: HotbarSlotKey;
    weaponRules: number;
  }): DarkKnightResolvedChainCast {
    if (params.weaponRules < 36) return { handled: false, stageDamageMult: 1.0 };
    const def = this.dkDefs.find(
      (d) => d.boundPage === params.page && d.boundSlotKey === params.slotKey,
    );
    if (!def) return { handled: false, stageDamageMult: 1.0 };

    const rt = this.dkState.chains.find((c) => c.chainIndex === def.chainIndex)!;
    if (rt.sharedCooldownTicks > 0) {
      return {
        handled: true,
        blockedBySharedCd: true,
        chainIndex: def.chainIndex,
        stageIndex: 0,
        stageDamageMult: 1.0,
      };
    }

    const stageIdx = Math.max(0, Math.min(def.stageSkillIds.length - 1, rt.activeStageIndex));
    const stageSkillId = def.stageSkillIds[stageIdx]!;
    const mult = DK_STAGE_MULTS_V36[stageIdx] ?? 2.0;
    return {
      handled: true,
      chainIndex: def.chainIndex,
      stageIndex: stageIdx,
      stageSkillId,
      stageDamageMult: mult,
    };
  }

  /** Commit Dark Knight chain stage advance, timeEnergy +1, and sharedCooldown on cast confirmation. */
  public commitDarkKnightChainPress(params: {
    chainIndex: 0 | 1 | 2;
    tick: number;
    weaponRules: number;
    skillCooldownSecLookup?: (skillId: string) => number;
  }): void {
    if (params.weaponRules < 36) return;
    const def = this.dkDefs.find((d) => d.chainIndex === params.chainIndex);
    const rt = this.dkState.chains.find((c) => c.chainIndex === params.chainIndex);
    if (!def || !rt) return;

    const stageIdx = Math.max(0, Math.min(def.stageSkillIds.length - 1, rt.activeStageIndex));
    const mult = DK_STAGE_MULTS_V36[stageIdx] ?? 2.0;
    const nextIdx = stageIdx + 1;
    this.dkState.timeEnergy = Math.min(DK_MAX_TIME_ENERGY, this.dkState.timeEnergy + 1);
    rt.lastCastTick = params.tick;
    if (nextIdx >= def.stageSkillIds.length) {
      rt.activeStageIndex = 0;
      rt.windowTicks = 0;
      rt.sharedCooldownTicks = this.computeSharedChainCooldownTicks(def, params.skillCooldownSecLookup);
    } else {
      rt.activeStageIndex = nextIdx;
      rt.windowTicks = DK_CHAIN_WINDOW_TICKS;
    }
    this.activeDkStageMult = mult;
  }

  /**
   * Resolve and immediately commit Dark Knight physical (page, slotKey) chain press (used by direct unit callers).
   */
  public resolveDarkKnightChainPress(params: {
    page: 0 | 1;
    slotKey: HotbarSlotKey;
    tick: number;
    weaponRules: number;
    skillCooldownSecLookup?: (skillId: string) => number;
  }): DarkKnightResolvedChainCast {
    const peek = this.peekDarkKnightChainPress(params);
    if (!peek.handled || peek.blockedBySharedCd || peek.chainIndex === undefined) {
      return peek;
    }
    this.commitDarkKnightChainPress({
      chainIndex: peek.chainIndex,
      tick: params.tick,
      weaponRules: params.weaponRules,
      skillCooldownSecLookup: params.skillCooldownSecLookup,
    });
    return peek;
  }

  /** Read-only check for full 5-pip Dark Knight timeEnergy Stage-6 jump-cast eligibility. */
  public canConsumeDarkKnightTimeEnergyJump(
    jobId: PlayableJobId,
    skill: Pick<SkillDefinition, 'id' | 'cubeCost' | 'slotKey'>,
    isChainSlotCast: boolean,
    weaponRules: number,
  ): boolean {
    if (weaponRules < 36 || jobId !== 'dark_knight' || isChainSlotCast) return false;
    return (
      this.dkState.timeEnergy >= DK_MAX_TIME_ENERGY &&
      (skill.cubeCost > 0 || ['Q', 'W', 'E', 'H'].includes(skill.slotKey))
    );
  }

  /** Commit 5-pip Dark Knight timeEnergy consumption for 200% Stage-6 jump-cast after cast checks pass. */
  public commitDarkKnightTimeEnergyJump(weaponRules: number): void {
    if (weaponRules < 36) return;
    this.dkState.timeEnergy = 0;
    this.activeDkStageMult = 2.0;
  }

  /** Consume full 5-pip Dark Knight timeEnergy when casting a standalone non-chain cube skill -> 200% Stage-6 jump-cast! */
  public tryConsumeDarkKnightTimeEnergyJump(
    jobId: PlayableJobId,
    skill: Pick<SkillDefinition, 'id' | 'cubeCost' | 'slotKey'>,
    isChainSlotCast: boolean,
    weaponRules: number,
  ): { consumed: boolean; damageMult: number } {
    if (this.canConsumeDarkKnightTimeEnergyJump(jobId, skill, isChainSlotCast, weaponRules)) {
      this.commitDarkKnightTimeEnergyJump(weaponRules);
      return { consumed: true, damageMult: 2.0 };
    }
    return { consumed: false, damageMult: 1.0 };
  }

  /** Check & consume Elven Knight `ek_e` Chain Strike C-stack nuke (+18% dmg & +10% area per C!). */
  public consumeElvenFinisherIfApplicable(
    jobId: PlayableJobId,
    skillId: string,
    weaponRules: number,
  ): { consumedSteps: number; bonusDamageMult: number; bonusAreaMult: number } {
    if (weaponRules < 36 || jobId !== 'elven_knight') {
      return { consumedSteps: 0, bonusDamageMult: 1.0, bonusAreaMult: 1.0 };
    }
    const fin = V36_CANCEL_GRAPHS.elven_knight?.rhythmMeter?.finisherConsume;
    if (!fin || !fin.targetSkillIds.includes(skillId) || this.rhythmStep <= 0) {
      return { consumedSteps: 0, bonusDamageMult: 1.0, bonusAreaMult: 1.0 };
    }
    const steps = this.rhythmStep;
    this.rhythmStep = 0;
    this.rhythmWindowTicks = 0;
    this.rhythmLastStarterId = '';
    this.rhythmStarterHasHit = false;
    const bonusDamageMult = 1 + steps * fin.bonusDamagePctPerStep;
    const bonusAreaMult = 1 + steps * fin.bonusAreaPctPerStep;
    this.elvenFinisherBonusMult = bonusDamageMult;
    this.elvenFinisherAreaMult = bonusAreaMult;
    return { consumedSteps: steps, bonusDamageMult, bonusAreaMult };
  }

  /** Notify CancelGraphRuntime when a skill cast starts (pool refills on buff, EK rhythm window, etc.). */
  public onSkillCast(params: {
    jobId: PlayableJobId;
    skill: SkillDefinition;
    weaponRules: number;
    wasCancelCast: boolean;
    wasDkChainCast?: boolean;
    wasDkTimeJumpCast?: boolean;
  }): { elvenFinisher?: { consumedSteps: number; bonusDamageMult: number; bonusAreaMult: number } } {
    if (params.weaponRules < 36) return {};
    const { jobId, skill, wasCancelCast } = params;
    this.ensurePoolsInitialized(jobId);

    // Refill pools triggered by buff casts (e.g. Striker Power Fist -> striker_muscle = 5)
    const spec = V36_CANCEL_GRAPHS[jobId];
    if (spec) {
      for (const p of spec.pools) {
        if (p.refillOnBuffSkillIds?.includes(skill.id)) {
          const st = this.pools.get(p.poolId)!;
          st.charges = p.maxCharges;
          st.regenTimer = 0;
        }
      }
    }

    // Reset finisher bonus at start of every cast so it NEVER leaks into subsequent casts!
    this.elvenFinisherBonusMult = 1.0;
    this.elvenFinisherAreaMult = 1.0;

    if (!wasCancelCast) {
      this.activeCancelBonusMult = 1.0;
      if (jobId === 'ranger') {
        this.comboChainCount = 0;
      }
      if (jobId === 'dark_knight' && !params.wasDkChainCast && !params.wasDkTimeJumpCast) {
        this.activeDkStageMult = 1.0;
      }
    }

    // Elven Knight rhythm window opening & ek_e finisher consumption
    if (jobId === 'elven_knight') {
      const meter = spec?.rhythmMeter;
      if (meter) {
        if (meter.finisherConsume?.targetSkillIds.includes(skill.id)) {
          const consumed = this.consumeElvenFinisherIfApplicable(jobId, skill.id, params.weaponRules);
          return { elvenFinisher: consumed };
        }
        const isPureBuff = Boolean(skill.buffEffect && skill.timeline.hits.length === 0);
        if (skill.id === 'ek_f') {
          // Casting ek_f from idle while window open also evaluates sweet zone cleanly!
          if (!wasCancelCast && this.rhythmWindowTicks > 0 && this.rhythmLastStarterId !== 'ek_f') {
            const cursor = this.getElvenRhythmCursor();
            if (this.isInElvenSweetZone(cursor)) {
              const nextStep = Math.min(meter.maxStep, this.rhythmStep + 1);
              if (nextStep <= meter.allowWhiffUpToStep || this.rhythmStarterHasHit) {
                this.rhythmStep = nextStep;
                this.rhythmWindowTicks = meter.windowTicks;
                this.rhythmLastStarterId = 'ek_f';
                this.rhythmStarterHasHit = false;
              }
            } else {
              this.rhythmStep = 0;
              this.rhythmWindowTicks = 0;
              this.rhythmLastStarterId = '';
              this.rhythmStarterHasHit = false;
            }
          }
        } else if (skill.slotKey !== 'X' && !isPureBuff && skill.timeline.hits.length > 0) {
          this.rhythmWindowTicks = meter.windowTicks;
          this.rhythmLastStarterId = skill.id;
          this.rhythmStarterHasHit = false;
        }
      }
    }

    return {};
  }

  /** Notify CancelGraphRuntime on confirmed skill hit (Rogue Swift Shadow stars + EK hit confirmation). */
  public onSkillHit(params: {
    jobId: PlayableJobId;
    skill: Pick<SkillDefinition, 'id' | 'slotKey' | 'cubeCost'>;
    castTick: number;
    weaponRules: number;
    physicalKey?: string;
  }): void {
    if (params.weaponRules < 36) return;
    if (params.jobId === 'elven_knight') {
      this.rhythmStarterHasHit = true;
    }
    if (params.jobId === 'rogue' && params.skill.id !== 'rogue_hit_end') {
      if (this.rogueLastStarCastTick !== params.castTick) {
        this.rogueLastStarCastTick = params.castTick;
        // Swift Shadow passive: cube skills +2 stars, normal skills +1 star
        const gain = params.skill.cubeCost > 0 ? 2 : 1;
        this.rogueStars = Math.min(ROGUE_MAX_STARS_V36, this.rogueStars + gain);
      }
      if (params.skill.slotKey !== 'X' && this.rogueStars > 0) {
        this.rogueHitEndWindowTicks = ROGUE_HIT_END_WINDOW_TICKS_V36;
        this.rogueHitEndSourceSkillId = params.skill.id;
        this.rogueHitEndPhysicalKey = params.physicalKey ?? params.skill.slotKey;
      }
    }
  }

  /** Rogue Swift Shadow mobility star gain (roll / backstep / double-jump -> +1 star, max 5). */
  public onRogueMobilityStarGain(jobId: PlayableJobId, weaponRules: number): void {
    if (weaponRules < 36 || jobId !== 'rogue') return;
    this.rogueStars = Math.min(ROGUE_MAX_STARS_V36, this.rogueStars + 1);
  }

  public isRogueHitEndReady(): boolean {
    return this.rogueStars > 0 && this.rogueHitEndWindowTicks > 0;
  }

  public getRogueStars(): number {
    return this.rogueStars;
  }

  public tryTriggerRogueHitEndV36(params: {
    jobId: PlayableJobId;
    pressedSlotKey?: string | null;
    pressedSkillId?: string | null;
    pressedSkillZ?: boolean;
    isAirborne?: boolean;
    weaponRules: number;
  }): {
    triggered: boolean;
    starsSpent: number;
    damageMult: number;
    variant: RogueHitEndVariantSpec | null;
  } {
    if (
      params.weaponRules < 36 ||
      params.jobId !== 'rogue' ||
      this.rogueStars <= 0 ||
      this.rogueHitEndWindowTicks <= 0
    ) {
      return { triggered: false, starsSpent: 0, damageMult: 1.0, variant: null };
    }
    const matched =
      Boolean(params.pressedSkillZ) ||
      (Boolean(params.pressedSkillId) && params.pressedSkillId === this.rogueHitEndSourceSkillId) ||
      (Boolean(params.pressedSlotKey) &&
        !params.pressedSkillId &&
        params.pressedSlotKey === this.rogueHitEndPhysicalKey);
    if (!matched) {
      return { triggered: false, starsSpent: 0, damageMult: 1.0, variant: null };
    }
    const variant = getRogueHitEndVariantV36(this.rogueHitEndSourceSkillId);
    if (params.isAirborne && !variant.aerialAllowed) {
      return { triggered: false, starsSpent: 0, damageMult: 1.0, variant: null };
    }
    const starsSpent = this.rogueStars;
    this.rogueStars = 0;
    this.rogueHitEndWindowTicks = 0;
    this.rogueHitEndSourceSkillId = '';
    this.rogueHitEndPhysicalKey = '';
    return {
      triggered: true,
      starsSpent,
      damageMult: 1 + starsSpent * ROGUE_HIT_END_STAR_STEP_PCT_V36,
      variant,
    };
  }

  /** Outgoing damage multiplier contributed by V36 CancelGraphRuntime (1.0 when rules < 36). */
  public getOutgoingDamageMultiplier(
    jobId: PlayableJobId,
    skill: Pick<SkillDefinition, 'id' | 'slotKey'>,
    weaponRules: number,
  ): number {
    if (weaponRules < 36) return 1.0;
    let mult = this.activeCancelBonusMult;
    if (jobId === 'elven_knight') {
      if (this.elvenFinisherBonusMult > 1.0001 && skill.id === 'ek_e') {
        mult *= this.elvenFinisherBonusMult;
      } else if (this.rhythmStep > 0 && skill.slotKey !== 'X' && this.activeCancelBonusMult === 1.0) {
        const stepPct = V36_CANCEL_GRAPHS.elven_knight?.rhythmMeter?.damageStepPct ?? 0.15;
        mult *= 1 + this.rhythmStep * stepPct;
      }
    }
    if (jobId === 'dark_knight' && skill.slotKey !== 'X' && this.activeDkStageMult > 1.0001) {
      mult *= this.activeDkStageMult;
    }
    return mult;
  }

  public getActiveElvenAreaMultiplier(jobId: PlayableJobId, skillId: string, weaponRules: number): number {
    if (weaponRules < 36 || jobId !== 'elven_knight' || skillId !== 'ek_e') return 1.0;
    return this.elvenFinisherAreaMult;
  }

  /** Cross-room persistence payload (stored in ActiveRunSnapshot.v36RuntimeCrossRoom.cancelGraph). */
  public exportCrossRoomStateV36(): CancelGraphCrossRoomSnapshot {
    const poolsObj: Record<string, { charges: number; regenTimer: number }> = {};
    for (const [k, v] of this.pools.entries()) {
      poolsObj[k] = { charges: v.charges, regenTimer: v.regenTimer };
    }
    const sharedCds: Record<number, number> = {};
    for (const ch of this.dkState.chains) {
      sharedCds[ch.chainIndex] = ch.sharedCooldownTicks;
    }
    return {
      pools: poolsObj,
      dkTimeEnergy: this.dkState.timeEnergy,
      dkChainSharedCooldowns: sharedCds,
      rogueStars: this.rogueStars,
    };
  }

  public importCrossRoomStateV36(snap: CancelGraphCrossRoomSnapshot | null | undefined): void {
    if (!snap) return;
    if (snap.pools) {
      for (const [k, v] of Object.entries(snap.pools)) {
        this.pools.set(k, { charges: v.charges | 0, regenTimer: v.regenTimer | 0 });
      }
    }
    if (typeof snap.dkTimeEnergy === 'number') {
      this.dkState.timeEnergy = Math.max(0, Math.min(DK_MAX_TIME_ENERGY, snap.dkTimeEnergy | 0));
    }
    if (snap.dkChainSharedCooldowns) {
      for (const ch of this.dkState.chains) {
        const savedCd = snap.dkChainSharedCooldowns[ch.chainIndex];
        if (typeof savedCd === 'number') ch.sharedCooldownTicks = Math.max(0, savedCd | 0);
      }
    }
    if (typeof snap.rogueStars === 'number') {
      this.rogueStars = Math.max(0, Math.min(ROGUE_MAX_STARS_V36, snap.rogueStars | 0));
    }
  }

  /** WS-4 §1.4 Deterministic Hash Wiring (strictly gated on weaponRules >= 36). */
  public appendHash(words: number[], weaponRules: number): void {
    if (weaponRules < 36) return;
    const poolKeys = Array.from(this.pools.keys()).sort();
    words.push(poolKeys.length >>> 0);
    for (const k of poolKeys) {
      const st = this.pools.get(k)!;
      words.push(hashStr32(k), st.charges | 0, st.regenTimer | 0);
    }
    words.push(
      Math.round(this.activeCancelBonusMult * 1000) | 0,
      this.comboChainCount | 0,
    );
    const clones = [...this.residualClones].sort((a, b) => a.id - b.id);
    words.push(clones.length >>> 0);
    for (const cl of clones) {
      words.push(
        cl.id | 0,
        cl.remainingTicks | 0,
        Math.round(cl.x * 100) | 0,
        Math.round(cl.y * 100) | 0,
      );
    }
    words.push(
      this.rhythmStep | 0,
      this.rhythmWindowTicks | 0,
      this.rogueStars | 0,
      this.rogueHitEndWindowTicks | 0,
      this.dkState.timeEnergy | 0,
      this.dkState.chains.length >>> 0,
    );
    for (const ch of this.dkState.chains) {
      words.push(
        ch.chainIndex | 0,
        ch.activeStageIndex | 0,
        ch.windowTicks | 0,
        ch.sharedCooldownTicks | 0,
      );
    }
  }
}
