// src/core/transformBar.ts — WS-4 §2 Single-Source Timer Independent Skill-Table Transform / Mount Engine (weaponRules >= 36)
// Single source of truth: active duration lives 100% in `player.buffs[activeBuffId].remainingTicks` (0t drift).
// Zero DOM, 60Hz deterministic, shared identically by CombatSimulation (Dojo) and DungeonRunEngine (Dungeon).

import { FIXED_SHORTCUT_SCAN_ORDER } from './input';
import { FIXED_FPS } from './physics';
import type { PlayableJobId } from './progression';
import type { PrimitiveResourceKey } from './skillPrimitives';
import type { HotbarSlotKey } from './skillRoster';
import type { ActiveBuffInstance, ElementType, SkillDefinition, SkillHitEvent } from './types';

export type TransformModeKind =
  | 'awakening_form'
  | 'quasi_permanent'
  | 'mount_ride'
  | 'device_ride';

export interface TransformSubSkillEntry {
  slotKey: string;
  skill: SkillDefinition;
  independentCooldownSec: number;
  iconKey: string;
}

export interface TransformExtendHook {
  trigger: 'cast_skill' | 'spend_resource' | 'on_hit';
  sourceSkillId?: string;
  upgradeToTransformId?: string;
  resourceKey?: PrimitiveResourceKey;
  resourceCost?: number;
  addTicks: number; // 直接单源写入 player.buffs[activeBuffId].remainingTicks
  icdTicks?: number;
}

export interface TransformBarSpec {
  transformId: string;
  jobId: PlayableJobId;
  modeKind: TransformModeKind;
  triggerSkillId: string;
  /** Optional alternate trigger skill IDs (e.g. `ek_t` also activates `form:elven_unicorn`). */
  altTriggerSkillIds?: readonly string[];
  /** 唯一单源计时器键（与 player.buffs[].id 严格 1:1）。 */
  buffId: string;
  displayName: string;
  baseDurationTicks: number;
  maxDurationTicks: number;
  unmappedSlotPolicy: 'keep_base' | 'lock_non_buff' | 'lock_all';
  locksHotbarPage?: boolean;
  dismountKey?: 'same_slot' | 'jump_cancel' | 'space';
  /** Incoming damage share/reduction ratio while active (e.g. 0.35 for Elven Unicorn). */
  damageReductionRatio?: number;
  grantsFullSuperArmor?: boolean;
  finisherSkill?: SkillDefinition;
  statAura: Omit<ActiveBuffInstance, 'id' | 'name' | 'remainingTicks'>;
  actorVisualKey:
    | 'asura_eye'
    | 'bm_teana'
    | 'bm_apostle'
    | 'avenger_demon'
    | 'ek_unicorn'
    | 'br_flame_walk'
    | 'smk_seven_sins'
    | 'ds_regent'
    | 'cw_astra_mount'
    | 'witch_furnace'
    | 'witch_drill';
  extendHooks?: readonly TransformExtendHook[];
  slots: readonly TransformSubSkillEntry[];
}

/** HUD & Render 唯一消费的实时快捷栏投影（纯表现，严禁入哈希）。 */
export interface HotbarSlotProjectionV36 {
  page: 0 | 1;
  slotKey: string;
  baseSkillId: string | null;
  displaySkillId: string | null;
  displayName: string;
  iconKey: string;
  cooldownRemainingTicks: number;
  cooldownMaxTicks: number;
  isTransformedSlot: boolean;
  isLockedByTransform: boolean;
}

/** Read-only visual snapshot for renderers (never mutates core state or enters hash). */
export interface ActiveTransformVisualSnapshot {
  readonly active: boolean;
  readonly transformId: string;
  readonly buffId: string;
  readonly displayName: string;
  readonly modeKind: TransformModeKind;
  readonly actorVisualKey: TransformBarSpec['actorVisualKey'];
  readonly remainingTicks: number;
  readonly maxDurationTicks: number;
  readonly totalTicks: number;
  readonly tapAccelLevel: number;
  readonly locksHotbarPage: boolean;
  readonly slotOverrides: Readonly<Record<string, HotbarSlotProjectionV36>>;
}

export interface TransformBarCrossRoomSnapshot {
  activeTransformId: string | null;
  activeBuffId: string | null;
  transformCooldowns: Record<string, number>;
  lastHitExtendTick: number;
  lastTriggerSkillId: string | null;
  lastTriggerBaseCdTicks: number;
}

// ============================================================================
// Helper Builders for Transform Sub-Skills (Zero DOM, Clean Budgets)
// ============================================================================

function makeTransformSubSkill(params: {
  id: string;
  name: string;
  slotKey: string;
  cooldownSec: number;
  totalTicks: number;
  dashVelocityX?: number;
  damageMode: SkillHitEvent['damageMode'];
  hits: Array<{
    activeTicks: [number, number];
    x: [number, number];
    y: [number, number];
    z?: [number, number];
    percentValue?: number;
    fixedValue?: number;
    poise: number;
    vfxType: string;
    launch?: { x: number; y: number; z: number };
    element?: ElementType | null;
  }>;
  superArmorTicks?: [number, number] | null;
}): SkillDefinition {
  return {
    id: params.id,
    canonicalRefId: `v36:transform:${params.id}`,
    referenceUse: 'original',
    name: params.name,
    slotKey: params.slotKey,
    unlockLevel: 1,
    spCost: 0,
    cubeCost: 0,
    mpCostBase: 0,
    cooldownSec: params.cooldownSec,
    command: [],
    scalingMode: 'attack_speed',
    isBasicTraining: false,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: [Math.max(4, params.totalTicks - 6), params.totalTicks - 1],
    isGrab: false,
    buffEffect: null,
    minWeaponRules: 36,
    skillOrigin: 'v36_active',
    assignableToHotbar: false,
    timeline: {
      totalTicks: params.totalTicks,
      superArmorTicks: params.superArmorTicks ?? null,
      invulnTicks: null,
      dashVelocityX: params.dashVelocityX ?? 0,
      hits: params.hits.map((h) => ({
        activeTicks: h.activeTicks,
        hitbox: { x: h.x, y: h.y, z: h.z ?? [0, 128] },
        damageMode: params.damageMode,
        percentValue: h.percentValue ?? 0,
        fixedValue: h.fixedValue ?? 0,
        basePoiseDamage: h.poise,
        hitstopMult: 0.78,
        hitstunTicks: 20,
        launch: h.launch ?? { x: 65, y: 0, z: 25 },
        statusInflict: null,
        vfxType: h.vfxType,
      })),
    },
  };
}

// ============================================================================
// Five Transform / Mount Specifications (WS-4 §2.3)
// ============================================================================

const ASURA_EYE_FINISHER = makeTransformSubSkill({
  id: 'asura_eye_finisher',
  name: '澜眼终结·开眼',
  slotKey: 'R',
  cooldownSec: 0,
  totalTicks: 24,
  damageMode: 'magical_fixed',
  superArmorTicks: [0, 24],
  hits: [
    {
      activeTicks: [6, 14],
      x: [-220, 380],
      y: [-160, 160],
      z: [0, 180],
      fixedValue: 38000,
      poise: 32,
      vfxType: 'nova_burst',
      launch: { x: 140, y: 0, z: 180 },
    },
  ],
});

const ASURA_EYE_SPEC: TransformBarSpec = {
  transformId: 'form:asura_r',
  jobId: 'asura',
  modeKind: 'awakening_form',
  triggerSkillId: 'asura_r',
  buffId: 'form:asura_r',
  displayName: '澜眼开阖',
  baseDurationTicks: 1800, // 30s
  maxDurationTicks: 1800,
  unmappedSlotPolicy: 'keep_base',
  dismountKey: 'same_slot',
  finisherSkill: ASURA_EYE_FINISHER,
  statAura: {
    strBonus: 0,
    attackSpeedPct: 12,
    moveSpeedPct: 10,
    skillAttackPct: 12,
    physCritPct: 0,
    magCritPct: 8,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'asura_eye',
  slots: [
    {
      slotKey: 'X',
      iconKey: 'asura_r',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'asura_eye_wheel_x',
        name: '澜眼·车轮斩',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 20,
        damageMode: 'magical_fixed',
        hits: [
          { activeTicks: [4, 7], x: [0, 190], y: [-58, 58], fixedValue: 3200, poise: 6, vfxType: 'wave_burst' },
          { activeTicks: [9, 12], x: [0, 210], y: [-62, 62], fixedValue: 3400, poise: 6, vfxType: 'wave_burst' },
          { activeTicks: [14, 18], x: [0, 235], y: [-68, 68], fixedValue: 4100, poise: 9, vfxType: 'asura_wave_crescent' },
        ],
      }),
    },
    {
      slotKey: 'A',
      iconKey: 'asura_a',
      independentCooldownSec: 3,
      skill: makeTransformSubSkill({
        id: 'asura_eye_wing',
        name: '澜眼·光翼',
        slotKey: 'A',
        cooldownSec: 3,
        totalTicks: 18,
        damageMode: 'magical_fixed',
        hits: [
          { activeTicks: [5, 11], x: [-24, 245], y: [-78, 78], fixedValue: 11200, poise: 14, vfxType: 'asura_wave_crescent' },
        ],
      }),
    },
    {
      slotKey: 'S',
      iconKey: 'asura_s',
      independentCooldownSec: 4,
      skill: makeTransformSubSkill({
        id: 'asura_eye_thorn',
        name: '澜眼·刺轮',
        slotKey: 'S',
        cooldownSec: 4,
        totalTicks: 20,
        damageMode: 'magical_fixed',
        hits: [
          { activeTicks: [5, 13], x: [0, 260], y: [-74, 74], fixedValue: 13800, poise: 16, vfxType: 'wave_burst' },
        ],
      }),
    },
    {
      slotKey: 'D',
      iconKey: 'asura_d',
      independentCooldownSec: 5,
      skill: makeTransformSubSkill({
        id: 'asura_eye_spear',
        name: '澜眼·闪枪',
        slotKey: 'D',
        cooldownSec: 5,
        totalTicks: 19,
        damageMode: 'magical_fixed',
        hits: [
          { activeTicks: [5, 12], x: [0, 310], y: [-64, 64], fixedValue: 16400, poise: 18, vfxType: 'laser_beam_sheet' },
        ],
      }),
    },
    {
      slotKey: 'F',
      iconKey: 'asura_f',
      independentCooldownSec: 6,
      skill: makeTransformSubSkill({
        id: 'asura_eye_glare',
        name: '澜眼·日环',
        slotKey: 'F',
        cooldownSec: 6,
        totalTicks: 22,
        damageMode: 'magical_fixed',
        hits: [
          { activeTicks: [6, 15], x: [-30, 320], y: [-92, 92], fixedValue: 21000, poise: 22, vfxType: 'nova_burst' },
        ],
      }),
    },
  ],
};

const BM_SHARED_SLOTS: readonly TransformSubSkillEntry[] = [
  {
    slotKey: 'X',
    iconKey: 'battle_mage_x',
    independentCooldownSec: 0,
    skill: makeTransformSubSkill({
      id: 'bm_teana_combo',
      name: '苍天连击',
      slotKey: 'X',
      cooldownSec: 0,
      totalTicks: 18,
      dashVelocityX: 90,
      damageMode: 'physical_percent',
      hits: [
        { activeTicks: [4, 8], x: [0, 185], y: [-54, 54], percentValue: 540, poise: 8, vfxType: 'slash_arc' },
        { activeTicks: [10, 15], x: [0, 210], y: [-58, 58], percentValue: 680, poise: 10, vfxType: 'thrust_dash' },
      ],
    }),
  },
  {
    slotKey: 'A',
    iconKey: 'battle_mage_a',
    independentCooldownSec: 2.5,
    skill: makeTransformSubSkill({
      id: 'bm_teana_strike',
      name: '苍天击',
      slotKey: 'A',
      cooldownSec: 2.5,
      totalTicks: 16,
      dashVelocityX: 210,
      damageMode: 'physical_percent',
      hits: [
        { activeTicks: [4, 10], x: [0, 225], y: [-60, 60], percentValue: 1480, poise: 15, vfxType: 'thrust_dash' },
      ],
    }),
  },
  {
    slotKey: 'S',
    iconKey: 'battle_mage_s',
    independentCooldownSec: 4,
    skill: makeTransformSubSkill({
      id: 'bm_chaser_press',
      name: '星纹重压',
      slotKey: 'S',
      cooldownSec: 4,
      totalTicks: 20,
      damageMode: 'magical_percent',
      hits: [
        { activeTicks: [6, 13], x: [-40, 240], y: [-88, 88], percentValue: 2150, poise: 18, vfxType: 'nova_burst' },
      ],
    }),
  },
  {
    slotKey: 'D',
    iconKey: 'battle_mage_d',
    independentCooldownSec: 6,
    skill: makeTransformSubSkill({
      id: 'bm_teana_shatter',
      name: '天地裂星',
      slotKey: 'D',
      cooldownSec: 6,
      totalTicks: 22,
      dashVelocityX: 160,
      damageMode: 'physical_percent',
      hits: [
        { activeTicks: [6, 14], x: [-20, 260], y: [-82, 82], percentValue: 2850, poise: 24, vfxType: 'upper_arc' },
      ],
    }),
  },
];

const BM_TEANA_SPEC: TransformBarSpec = {
  transformId: 'form:battle_mage_r',
  jobId: 'battle_mage',
  modeKind: 'awakening_form',
  triggerSkillId: 'battle_mage_r',
  buffId: 'form:battle_mage_r',
  displayName: '星曜斗将',
  baseDurationTicks: 900, // 15s
  maxDurationTicks: 1800, // 30s on T upgrade
  unmappedSlotPolicy: 'keep_base',
  statAura: {
    strBonus: 0,
    attackSpeedPct: 14,
    moveSpeedPct: 12,
    skillAttackPct: 10,
    physCritPct: 8,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'bm_teana',
  extendHooks: [
    {
      trigger: 'cast_skill',
      sourceSkillId: 'battle_mage_t',
      upgradeToTransformId: 'form:battle_mage_t',
      addTicks: 900,
    },
  ],
  slots: BM_SHARED_SLOTS,
};

const BM_APOSTLE_SPEC: TransformBarSpec = {
  transformId: 'form:battle_mage_t',
  jobId: 'battle_mage',
  modeKind: 'awakening_form',
  triggerSkillId: 'battle_mage_t',
  buffId: 'form:battle_mage_t',
  displayName: '使徒化身',
  baseDurationTicks: 1800, // 30s
  maxDurationTicks: 1800,
  unmappedSlotPolicy: 'keep_base',
  statAura: {
    strBonus: 0,
    attackSpeedPct: 18,
    moveSpeedPct: 18,
    skillAttackPct: 15,
    physCritPct: 12,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'bm_apostle',
  slots: [
    ...BM_SHARED_SLOTS,
    {
      slotKey: 'F',
      iconKey: 'battle_mage_apostle_dance',
      independentCooldownSec: 8,
      skill: makeTransformSubSkill({
        id: 'bm_apostle_dance',
        name: '使者枪舞',
        slotKey: 'F',
        cooldownSec: 8,
        totalTicks: 24,
        dashVelocityX: 180,
        damageMode: 'physical_percent',
        superArmorTicks: [0, 24],
        hits: [
          { activeTicks: [4, 8], x: [-40, 240], y: [-86, 86], percentValue: 1650, poise: 12, vfxType: 'cross_slash' },
          { activeTicks: [10, 14], x: [-50, 255], y: [-90, 90], percentValue: 1850, poise: 14, vfxType: 'cross_slash' },
          { activeTicks: [16, 21], x: [-65, 280], y: [-98, 98], percentValue: 2450, poise: 20, vfxType: 'nova_burst' },
        ],
      }),
    },
  ],
};

const AVENGER_DEMON_SPEC: TransformBarSpec = {
  transformId: 'form:avenger_r',
  jobId: 'avenger',
  modeKind: 'quasi_permanent',
  triggerSkillId: 'avenger_r',
  buffId: 'form:avenger_r',
  displayName: '魔化·灰翼执刑官',
  baseDurationTicks: 1680, // 28s
  maxDurationTicks: 3600,  // 60s
  unmappedSlotPolicy: 'keep_base',
  statAura: {
    strBonus: 0,
    attackSpeedPct: 12,
    moveSpeedPct: 15,
    skillAttackPct: 15,
    physCritPct: 0,
    magCritPct: 10,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'avenger_demon',
  extendHooks: [
    { trigger: 'spend_resource', resourceKey: 'avenger_gauge', resourceCost: 1, addTicks: 180 },
    { trigger: 'cast_skill', sourceSkillId: 'avenger_metamorphosis_drain', addTicks: 240 },
    { trigger: 'cast_skill', sourceSkillId: 'avenger_immortal_roar', addTicks: 360 },
    { trigger: 'cast_skill', sourceSkillId: 'avenger_demon_roar', addTicks: 360 },
    { trigger: 'cast_skill', sourceSkillId: 'avenger_t', addTicks: 180 },
    { trigger: 'on_hit', addTicks: 18, icdTicks: 30 },
  ],
  slots: [
    {
      slotKey: 'X',
      iconKey: 'avenger_x',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'avenger_demon_rip',
        name: '恶魔撕裂',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 18,
        damageMode: 'magical_percent',
        hits: [
          { activeTicks: [4, 9], x: [0, 215], y: [-62, 62], percentValue: 680, poise: 10, vfxType: 'blood_slash_mega' },
        ],
      }),
    },
    {
      slotKey: 'A',
      iconKey: 'avenger_a',
      independentCooldownSec: 2.5,
      skill: makeTransformSubSkill({
        id: 'avenger_demon_claw',
        name: '深渊连爪',
        slotKey: 'A',
        cooldownSec: 2.5,
        totalTicks: 17,
        dashVelocityX: 160,
        damageMode: 'magical_percent',
        hits: [
          { activeTicks: [3, 7], x: [0, 220], y: [-64, 64], percentValue: 920, poise: 10, vfxType: 'abyss_cleave' },
          { activeTicks: [9, 14], x: [0, 235], y: [-68, 68], percentValue: 1120, poise: 12, vfxType: 'abyss_cleave' },
        ],
      }),
    },
    {
      slotKey: 'S',
      iconKey: 'avenger_s',
      independentCooldownSec: 5,
      skill: makeTransformSubSkill({
        id: 'avenger_dark_authority',
        name: '幽暗权柄',
        slotKey: 'S',
        cooldownSec: 5,
        totalTicks: 22,
        damageMode: 'magical_percent',
        superArmorTicks: [0, 22],
        hits: [
          { activeTicks: [5, 14], x: [-20, 240], y: [-76, 76], percentValue: 2640, poise: 24, vfxType: 'ground_slam' },
        ],
      }),
    },
    {
      slotKey: 'D',
      iconKey: 'avenger_d',
      independentCooldownSec: 6,
      skill: makeTransformSubSkill({
        id: 'avenger_demon_spin',
        name: '恶魔旋风',
        slotKey: 'D',
        cooldownSec: 6,
        totalTicks: 22,
        dashVelocityX: 180,
        damageMode: 'magical_percent',
        hits: [
          { activeTicks: [4, 9], x: [-60, 220], y: [-84, 84], percentValue: 1350, poise: 12, vfxType: 'suction_vortex_loop' },
          { activeTicks: [11, 17], x: [-60, 235], y: [-88, 88], percentValue: 1580, poise: 14, vfxType: 'suction_vortex_loop' },
        ],
      }),
    },
    {
      slotKey: 'F',
      iconKey: 'avenger_f',
      independentCooldownSec: 7,
      skill: makeTransformSubSkill({
        id: 'avenger_demon_execute',
        name: '处刑重击',
        slotKey: 'F',
        cooldownSec: 7,
        totalTicks: 22,
        damageMode: 'magical_percent',
        superArmorTicks: [0, 22],
        hits: [
          { activeTicks: [6, 15], x: [-20, 265], y: [-86, 86], percentValue: 3420, poise: 26, vfxType: 'ground_slam' },
        ],
      }),
    },
    {
      slotKey: 'H',
      iconKey: 'avenger_immortal_roar',
      independentCooldownSec: 12,
      skill: makeTransformSubSkill({
        id: 'avenger_demon_roar',
        name: '回魂长啸',
        slotKey: 'H',
        cooldownSec: 12,
        totalTicks: 20,
        damageMode: 'magical_percent',
        superArmorTicks: [0, 20],
        hits: [
          { activeTicks: [5, 13], x: [-140, 260], y: [-110, 110], percentValue: 2950, poise: 22, vfxType: 'nova_burst' },
        ],
      }),
    },
  ],
};

const ELVEN_UNICORN_SPEC: TransformBarSpec = {
  transformId: 'form:elven_unicorn',
  jobId: 'elven_knight',
  modeKind: 'mount_ride',
  triggerSkillId: 'ek_unicorn_mount',
  altTriggerSkillIds: ['ek_t'],
  buffId: 'form:elven_unicorn',
  displayName: '独角兽骑乘',
  baseDurationTicks: 1200, // 20s
  maxDurationTicks: 1200,
  unmappedSlotPolicy: 'keep_base',
  dismountKey: 'space',
  damageReductionRatio: 0.35,
  grantsFullSuperArmor: true,
  statAura: {
    strBonus: 0,
    attackSpeedPct: 10,
    moveSpeedPct: 30,
    skillAttackPct: 12,
    physCritPct: 6,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'ek_unicorn',
  slots: [
    {
      slotKey: 'X',
      iconKey: 'ek_x',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'ek_unicorn_thrust',
        name: '独角突刺',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 16,
        dashVelocityX: 140,
        damageMode: 'physical_percent',
        hits: [
          { activeTicks: [4, 9], x: [0, 210], y: [-58, 58], percentValue: 740, poise: 10, vfxType: 'thrust_dash' },
        ],
      }),
    },
    {
      slotKey: 'A',
      iconKey: 'ek_a',
      independentCooldownSec: 3,
      skill: makeTransformSubSkill({
        id: 'ek_unicorn_trample',
        name: '战马践踏',
        slotKey: 'A',
        cooldownSec: 3,
        totalTicks: 18,
        damageMode: 'physical_percent',
        hits: [
          { activeTicks: [5, 11], x: [-30, 215], y: [-76, 76], percentValue: 1620, poise: 18, vfxType: 'ground_slam' },
        ],
      }),
    },
    {
      slotKey: 'S',
      iconKey: 'ek_s',
      independentCooldownSec: 4.5,
      skill: makeTransformSubSkill({
        id: 'ek_unicorn_charge',
        name: '奔袭冲撞',
        slotKey: 'S',
        cooldownSec: 4.5,
        totalTicks: 20,
        dashVelocityX: 340,
        damageMode: 'physical_percent',
        hits: [
          { activeTicks: [4, 14], x: [-15, 240], y: [-72, 72], percentValue: 2180, poise: 20, vfxType: 'thrust_dash' },
        ],
      }),
    },
    {
      slotKey: 'D',
      iconKey: 'ek_d',
      independentCooldownSec: 6,
      skill: makeTransformSubSkill({
        id: 'ek_unicorn_leap_slam',
        name: '圣光跃砸',
        slotKey: 'D',
        cooldownSec: 6,
        totalTicks: 22,
        dashVelocityX: 200,
        damageMode: 'physical_percent',
        hits: [
          { activeTicks: [7, 16], x: [-55, 255], y: [-92, 92], percentValue: 2940, poise: 26, vfxType: 'nova_burst' },
        ],
      }),
    },
    {
      slotKey: 'F',
      iconKey: 'ek_f',
      independentCooldownSec: 5,
      skill: makeTransformSubSkill({
        id: 'ek_unicorn_sweep',
        name: '骑士横扫',
        slotKey: 'F',
        cooldownSec: 5,
        totalTicks: 18,
        damageMode: 'physical_percent',
        hits: [
          { activeTicks: [4, 11], x: [-40, 250], y: [-84, 84], percentValue: 2420, poise: 20, vfxType: 'slash_arc' },
        ],
      }),
    },
  ],
};

const WITCH_FURNACE_SPEC: TransformBarSpec = {
  transformId: 'form:witch_furnace',
  jobId: 'witch',
  modeKind: 'device_ride',
  triggerSkillId: 'witch_h',
  buffId: 'form:witch_furnace',
  displayName: '熔炉驾乘 · 骑乘',
  baseDurationTicks: 240, // 4.0s
  maxDurationTicks: 240,
  unmappedSlotPolicy: 'lock_all',
  locksHotbarPage: true,
  dismountKey: 'jump_cancel',
  grantsFullSuperArmor: true,
  statAura: {
    strBonus: 0,
    attackSpeedPct: 0,
    moveSpeedPct: 0,
    skillAttackPct: 0,
    physCritPct: 0,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'witch_furnace',
  slots: [
    {
      slotKey: 'X',
      iconKey: 'witch_h',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'witch_furnace_accel',
        name: '加速喷火',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 10,
        damageMode: 'magical_fixed',
        hits: [
          { activeTicks: [2, 6], x: [-80, 210], y: [-85, 85], fixedValue: 4400, poise: 6, vfxType: 'blood_eruption' },
        ],
      }),
    },
  ],
};

const WITCH_DRILL_SPEC: TransformBarSpec = {
  transformId: 'form:witch_drill',
  jobId: 'witch',
  modeKind: 'device_ride',
  triggerSkillId: 'witch_q',
  buffId: 'form:witch_drill',
  displayName: '寒钻驾乘 · 驾驶',
  baseDurationTicks: 300, // 5.0s
  maxDurationTicks: 300,
  unmappedSlotPolicy: 'lock_all',
  locksHotbarPage: true,
  dismountKey: 'jump_cancel',
  grantsFullSuperArmor: true,
  statAura: {
    strBonus: 0,
    attackSpeedPct: 0,
    moveSpeedPct: 25,
    skillAttackPct: 0,
    physCritPct: 0,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'witch_drill',
  slots: [
    {
      slotKey: 'X',
      iconKey: 'witch_q',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'witch_drill_boost',
        name: '冰车加速钻击',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 10,
        dashVelocityX: 280,
        damageMode: 'magical_fixed',
        hits: [
          { activeTicks: [2, 7], x: [-35, 195], y: [-76, 76], fixedValue: 4700, poise: 8, vfxType: 'ice_shatter' },
        ],
      }),
    },
  ],
};

// --- WS-5A Layer-1 Voyage Single-Source Transform Bars (sable_mask, dusk_scepter, blue_runner, coral_wing) ---

const SABLE_MASK_DEMON_SPEC: TransformBarSpec = {
  transformId: 'form:sable_mask_r',
  jobId: 'sable_mask',
  modeKind: 'quasi_permanent',
  triggerSkillId: 'voy_sable_mask_R',
  buffId: 'form:sable_mask_r',
  displayName: '原罪魔化·赦罪圣徒',
  baseDurationTicks: 1680,
  maxDurationTicks: 3600,
  unmappedSlotPolicy: 'keep_base',
  statAura: {
    strBonus: 0,
    attackSpeedPct: 14,
    moveSpeedPct: 16,
    skillAttackPct: 16,
    physCritPct: 0,
    magCritPct: 10,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'smk_seven_sins',
  extendHooks: [
    { trigger: 'cast_skill', sourceSkillId: 'voy_sable_mask_G', addTicks: 240 },
    { trigger: 'cast_skill', sourceSkillId: 'voy_sable_mask_T', addTicks: 360 },
    { trigger: 'on_hit', addTicks: 18, icdTicks: 30 },
  ],
  slots: [
    {
      slotKey: 'X',
      iconKey: 'voy_sable_mask_X',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'smk_sin_rip',
        name: '罪业撕裂',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 16,
        damageMode: 'magical_percent',
        hits: [
          { activeTicks: [3, 8], x: [0, 220], y: [-64, 64], percentValue: 680, poise: 10, vfxType: 'abyss_cleave' },
        ],
      }),
    },
    {
      slotKey: 'A',
      iconKey: 'voy_sable_mask_A',
      independentCooldownSec: 3,
      skill: makeTransformSubSkill({
        id: 'smk_sin_claw',
        name: '七重罪印·利爪',
        slotKey: 'A',
        cooldownSec: 3,
        totalTicks: 16,
        dashVelocityX: 180,
        damageMode: 'magical_percent',
        hits: [
          { activeTicks: [3, 7], x: [0, 225], y: [-64, 64], percentValue: 960, poise: 12, vfxType: 'shadow_cross' },
          { activeTicks: [9, 13], x: [0, 240], y: [-68, 68], percentValue: 1120, poise: 14, vfxType: 'shadow_cross' },
        ],
      }),
    },
    {
      slotKey: 'S',
      iconKey: 'voy_sable_mask_S',
      independentCooldownSec: 5,
      skill: makeTransformSubSkill({
        id: 'smk_sin_burst',
        name: '罪业引爆',
        slotKey: 'S',
        cooldownSec: 5,
        totalTicks: 20,
        damageMode: 'magical_percent',
        superArmorTicks: [0, 20],
        hits: [
          { activeTicks: [5, 13], x: [-30, 260], y: [-88, 88], percentValue: 2680, poise: 22, vfxType: 'nova_burst' },
        ],
      }),
    },
  ],
};

const DUSK_SCEPTER_VALLACRE_SPEC: TransformBarSpec = {
  transformId: 'form:dusk_scepter_r',
  jobId: 'dusk_scepter',
  modeKind: 'quasi_permanent',
  triggerSkillId: 'voy_dusk_scepter_R',
  buffId: 'form:dusk_scepter_r',
  displayName: '降临·暴君冥冠',
  baseDurationTicks: 1800,
  maxDurationTicks: 3600,
  unmappedSlotPolicy: 'keep_base',
  statAura: {
    strBonus: 0,
    attackSpeedPct: 14,
    moveSpeedPct: 14,
    skillAttackPct: 16,
    physCritPct: 0,
    magCritPct: 10,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'ds_regent',
  extendHooks: [
    { trigger: 'cast_skill', sourceSkillId: 'voy_dusk_scepter_Q', addTicks: 240 },
    { trigger: 'on_hit', addTicks: 18, icdTicks: 30 },
  ],
  slots: [
    {
      slotKey: 'X',
      iconKey: 'voy_dusk_scepter_X',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'ds_vallacre_slash',
        name: '冥冠之爪',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 18,
        damageMode: 'magical_percent',
        hits: [
          { activeTicks: [4, 8], x: [0, 240], y: [-68, 68], percentValue: 640, poise: 10, vfxType: 'abyss_cleave' },
          { activeTicks: [10, 15], x: [0, 260], y: [-72, 72], percentValue: 780, poise: 12, vfxType: 'abyss_cleave' },
        ],
      }),
    },
    {
      slotKey: 'A',
      iconKey: 'voy_dusk_scepter_A',
      independentCooldownSec: 3.5,
      skill: makeTransformSubSkill({
        id: 'ds_vallacre_grasp',
        name: '暴君破袭',
        slotKey: 'A',
        cooldownSec: 3.5,
        totalTicks: 18,
        damageMode: 'magical_percent',
        hits: [
          { activeTicks: [4, 11], x: [0, 280], y: [-76, 76], percentValue: 1880, poise: 16, vfxType: 'shadow_cross' },
        ],
      }),
    },
  ],
};

const BLUE_RUNNER_FLAME_WALK_SPEC: TransformBarSpec = {
  transformId: 'form:blue_runner_r',
  jobId: 'blue_runner',
  modeKind: 'awakening_form',
  triggerSkillId: 'voy_blue_runner_R',
  buffId: 'form:blue_runner_r',
  displayName: '燃足',
  baseDurationTicks: 1800,
  maxDurationTicks: 1800,
  unmappedSlotPolicy: 'keep_base',
  statAura: {
    strBonus: 0,
    attackSpeedPct: 20,
    moveSpeedPct: 22,
    skillAttackPct: 16,
    physCritPct: 10,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'br_flame_walk',
  slots: [
    {
      slotKey: 'X',
      iconKey: 'voy_blue_runner_X',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'br_flame_kick_x',
        name: '烈焰连踢',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 14,
        dashVelocityX: 160,
        damageMode: 'physical_percent',
        hits: [
          { activeTicks: [3, 6], x: [0, 180], y: [-54, 54], percentValue: 560, poise: 8, vfxType: 'dual_flash' },
          { activeTicks: [8, 12], x: [0, 195], y: [-58, 58], percentValue: 680, poise: 10, vfxType: 'dual_flash' },
        ],
      }),
    },
    {
      slotKey: 'A',
      iconKey: 'voy_blue_runner_A',
      independentCooldownSec: 2,
      skill: makeTransformSubSkill({
        id: 'br_flame_knee_a',
        name: '炽焰冲膝',
        slotKey: 'A',
        cooldownSec: 2,
        totalTicks: 14,
        dashVelocityX: 260,
        damageMode: 'physical_percent',
        hits: [
          { activeTicks: [3, 9], x: [0, 210], y: [-62, 62], percentValue: 1640, poise: 16, vfxType: 'thrust_dash' },
        ],
      }),
    },
  ],
};

const CORAL_WING_DRAGON_RIDE_SPEC: TransformBarSpec = {
  transformId: 'form:coral_wing_r',
  jobId: 'coral_wing',
  modeKind: 'mount_ride',
  triggerSkillId: 'voy_coral_wing_R',
  buffId: 'form:coral_wing_r',
  displayName: '苍翼·魔龙骑乘',
  baseDurationTicks: 1200,
  maxDurationTicks: 1200,
  unmappedSlotPolicy: 'keep_base',
  dismountKey: 'space',
  damageReductionRatio: 0.3,
  grantsFullSuperArmor: true,
  statAura: {
    strBonus: 0,
    attackSpeedPct: 14,
    moveSpeedPct: 28,
    skillAttackPct: 14,
    physCritPct: 8,
    bleedingTargetBonusPct: 0,
  },
  actorVisualKey: 'cw_astra_mount',
  slots: [
    {
      slotKey: 'X',
      iconKey: 'voy_coral_wing_X',
      independentCooldownSec: 0,
      skill: makeTransformSubSkill({
        id: 'cw_astra_breath_x',
        name: '魔龙炽炎吐息',
        slotKey: 'X',
        cooldownSec: 0,
        totalTicks: 16,
        dashVelocityX: 140,
        damageMode: 'physical_fixed',
        hits: [
          { activeTicks: [4, 10], x: [0, 250], y: [-72, 72], fixedValue: 9600, poise: 12, vfxType: 'asura_fire_columns' },
        ],
      }),
    },
    {
      slotKey: 'A',
      iconKey: 'voy_coral_wing_A',
      independentCooldownSec: 3,
      skill: makeTransformSubSkill({
        id: 'cw_astra_charge_a',
        name: '魔龙俯冲撞击',
        slotKey: 'A',
        cooldownSec: 3,
        totalTicks: 18,
        dashVelocityX: 320,
        damageMode: 'physical_fixed',
        hits: [
          { activeTicks: [4, 12], x: [-20, 265], y: [-84, 84], fixedValue: 18400, poise: 18, vfxType: 'ground_slam' },
        ],
      }),
    },
  ],
};

export const V36_TRANSFORM_BAR_SPECS: readonly TransformBarSpec[] = Object.freeze([
  ASURA_EYE_SPEC,
  BM_TEANA_SPEC,
  BM_APOSTLE_SPEC,
  AVENGER_DEMON_SPEC,
  ELVEN_UNICORN_SPEC,
  WITCH_FURNACE_SPEC,
  WITCH_DRILL_SPEC,
  SABLE_MASK_DEMON_SPEC,
  DUSK_SCEPTER_VALLACRE_SPEC,
  BLUE_RUNNER_FLAME_WALK_SPEC,
  CORAL_WING_DRAGON_RIDE_SPEC,
]);

export const TRANSFORM_BAR_SPEC_BY_ID: Readonly<Record<string, TransformBarSpec>> = Object.freeze(
  Object.fromEntries(V36_TRANSFORM_BAR_SPECS.map((s) => [s.transformId, s])),
);

export function findTransformSpecByTriggerSkill(
  jobId: PlayableJobId,
  skillId: string,
): TransformBarSpec | null {
  for (const spec of V36_TRANSFORM_BAR_SPECS) {
    if (spec.jobId !== jobId) continue;
    if (spec.triggerSkillId === skillId || spec.altTriggerSkillIds?.includes(skillId)) {
      return spec;
    }
  }
  return null;
}

function hashStr32(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h | 0;
}

const HOTBAR_KEY_SET: ReadonlySet<string> = new Set(FIXED_SHORTCUT_SCAN_ORDER);

/**
 * Single-Source Timer Transform/Mount Bar Runtime (weaponRules >= 36).
 * Active timer lives EXCLUSIVELY in `player.buffs[activeBuffId].remainingTicks` (0t drift).
 */
export class TransformBarRuntime {
  private activeTransformId: string | null = null;
  private activeBuffId: string | null = null;
  private transformCooldowns: Record<string, number> = {};
  private lastHitExtendTick = -9999;
  private lastTriggerSkillId: string | null = null;
  private lastTriggerBaseCdTicks = 0;
  private tapAccelLevel = 0;

  public reset(): void {
    this.activeTransformId = null;
    this.activeBuffId = null;
    this.transformCooldowns = {};
    this.lastHitExtendTick = -9999;
    this.lastTriggerSkillId = null;
    this.lastTriggerBaseCdTicks = 0;
    this.tapAccelLevel = 0;
  }

  public getActiveSpec(buffs: readonly ActiveBuffInstance[], weaponRules: number): TransformBarSpec | null {
    if (weaponRules < 36 || !this.activeTransformId || !this.activeBuffId) return null;
    const buff = buffs.find((b) => b.id === this.activeBuffId && b.remainingTicks > 0);
    if (!buff) return null;
    return TRANSFORM_BAR_SPEC_BY_ID[this.activeTransformId] ?? null;
  }

  public getActiveTransformId(buffs: readonly ActiveBuffInstance[], weaponRules: number): string | null {
    return this.getActiveSpec(buffs, weaponRules)?.transformId ?? null;
  }

  public getActiveBuffId(): string | null {
    return this.activeBuffId;
  }

  /** Single-source remaining ticks: reads directly from `player.buffs[activeBuffId].remainingTicks` (0t error!). */
  public getRemainingTicks(buffs: readonly ActiveBuffInstance[], weaponRules: number): number {
    if (weaponRules < 36 || !this.activeBuffId) return 0;
    const buff = buffs.find((b) => b.id === this.activeBuffId && b.remainingTicks > 0);
    return buff ? buff.remainingTicks : 0;
  }

  public getSubSkillCooldown(subSkillId: string): number {
    return Math.max(0, this.transformCooldowns[subSkillId] ?? 0);
  }

  public setSubSkillCooldown(subSkillId: string, ticks: number): void {
    if (ticks <= 0) delete this.transformCooldowns[subSkillId];
    else this.transformCooldowns[subSkillId] = Math.round(ticks);
  }

  public getAllSubSkillCooldowns(): Readonly<Record<string, number>> {
    return this.transformCooldowns;
  }

  /**
   * Activate or upgrade a transform/mount bar on skill cast (writing single-source `form:*` buff directly).
   * Returns `{ activated, upgraded, spec }` or `{ activated: false }` when Sage Stone detaches Witch rides.
   */
  public onTriggerSkillCast(params: {
    jobId: PlayableJobId;
    skillId: string;
    buffs: ActiveBuffInstance[];
    tick: number;
    weaponRules: number;
    triggerBaseCooldownTicks?: number;
    witchSageStoneDetached?: boolean;
  }): {
    activated: boolean;
    upgraded: boolean;
    extendedTicks: number;
    spec: TransformBarSpec | null;
  } {
    if (params.weaponRules < 36) {
      return { activated: false, upgraded: false, extendedTicks: 0, spec: null };
    }
    const { jobId, skillId, buffs, tick } = params;

    // 1. Check active transform extend/upgrade hooks first (e.g. Battle Mage R -> T, Avenger Drain / Roar / T)
    const curSpec = this.getActiveSpec(buffs, params.weaponRules);
    if (curSpec && curSpec.extendHooks) {
      const hook = curSpec.extendHooks.find(
        (h) => h.trigger === 'cast_skill' && h.sourceSkillId === skillId,
      );
      if (hook) {
        const buff = buffs.find((b) => b.id === this.activeBuffId && b.remainingTicks > 0);
        if (buff) {
          const prev = buff.remainingTicks;
          if (hook.upgradeToTransformId && TRANSFORM_BAR_SPEC_BY_ID[hook.upgradeToTransformId]) {
            const nextSpec = TRANSFORM_BAR_SPEC_BY_ID[hook.upgradeToTransformId]!;
            this.activeTransformId = nextSpec.transformId;
            // Keep single-source buffId intact (e.g. form:battle_mage_r upgraded to Apostle 1800t!)
            buff.name = nextSpec.displayName;
            buff.remainingTicks = Math.min(
              nextSpec.maxDurationTicks,
              Math.max(nextSpec.baseDurationTicks, buff.remainingTicks + hook.addTicks),
            );
            buff.attackSpeedPct = nextSpec.statAura.attackSpeedPct;
            buff.moveSpeedPct = nextSpec.statAura.moveSpeedPct;
            buff.skillAttackPct = nextSpec.statAura.skillAttackPct;
            buff.physCritPct = nextSpec.statAura.physCritPct;
            if (nextSpec.statAura.magCritPct !== undefined) buff.magCritPct = nextSpec.statAura.magCritPct;
            return {
              activated: true,
              upgraded: true,
              extendedTicks: Math.max(0, buff.remainingTicks - prev),
              spec: nextSpec,
            };
          }
          buff.remainingTicks = Math.min(curSpec.maxDurationTicks, buff.remainingTicks + hook.addTicks);
          return {
            activated: false,
            upgraded: false,
            extendedTicks: Math.max(0, buff.remainingTicks - prev),
            spec: curSpec,
          };
        }
      }
    }

    // 2. Check fresh transform/mount activation
    const spec = findTransformSpecByTriggerSkill(jobId, skillId);
    if (!spec) {
      return { activated: false, upgraded: false, extendedTicks: 0, spec: null };
    }
    // Witch Sage Stone / detached CP converts furnace & drill to detached devices (does NOT enter ride bar!)
    if (spec.modeKind === 'device_ride' && params.witchSageStoneDetached) {
      return { activated: false, upgraded: false, extendedTicks: 0, spec: null };
    }

    this.activeTransformId = spec.transformId;
    this.activeBuffId = spec.buffId;
    this.lastTriggerSkillId = skillId;
    this.lastTriggerBaseCdTicks = Math.max(0, Math.round(params.triggerBaseCooldownTicks ?? 0));
    this.lastHitExtendTick = tick - 999;
    this.tapAccelLevel = 0;

    const existing = buffs.find((b) => b.id === spec.buffId);
    if (existing) {
      existing.name = spec.displayName;
      existing.remainingTicks = spec.baseDurationTicks;
      existing.attackSpeedPct = spec.statAura.attackSpeedPct;
      existing.moveSpeedPct = spec.statAura.moveSpeedPct;
      existing.skillAttackPct = spec.statAura.skillAttackPct;
      existing.physCritPct = spec.statAura.physCritPct;
      if (spec.statAura.magCritPct !== undefined) existing.magCritPct = spec.statAura.magCritPct;
    } else {
      buffs.push({
        id: spec.buffId,
        name: spec.displayName,
        remainingTicks: spec.baseDurationTicks,
        strBonus: spec.statAura.strBonus,
        attackSpeedPct: spec.statAura.attackSpeedPct,
        moveSpeedPct: spec.statAura.moveSpeedPct,
        skillAttackPct: spec.statAura.skillAttackPct,
        physCritPct: spec.statAura.physCritPct,
        ...(spec.statAura.magCritPct !== undefined ? { magCritPct: spec.statAura.magCritPct } : {}),
        bleedingTargetBonusPct: spec.statAura.bleedingTargetBonusPct,
      });
    }
    return { activated: true, upgraded: false, extendedTicks: 0, spec };
  }

  /** Single-source extension on resource spend (e.g. Avenger G -> +180t capped at 3600t). */
  public extendOnResourceSpend(params: {
    resourceKey: PrimitiveResourceKey;
    buffs: ActiveBuffInstance[];
    weaponRules: number;
    addTicksOverride?: number;
  }): number {
    if (params.weaponRules < 36) return 0;
    const spec = this.getActiveSpec(params.buffs, params.weaponRules);
    if (!spec?.extendHooks) return 0;
    const hook = spec.extendHooks.find(
      (h) => h.trigger === 'spend_resource' && h.resourceKey === params.resourceKey,
    );
    if (!hook) return 0;
    const buff = params.buffs.find((b) => b.id === this.activeBuffId && b.remainingTicks > 0);
    if (!buff) return 0;
    const add = params.addTicksOverride ?? hook.addTicks;
    const prev = buff.remainingTicks;
    buff.remainingTicks = Math.min(spec.maxDurationTicks, buff.remainingTicks + add);
    return Math.max(0, buff.remainingTicks - prev);
  }

  /** Single-source extension on hit (e.g. Avenger Demonize +18t with 30t ICD). */
  public extendOnHit(buffs: ActiveBuffInstance[], tick: number, weaponRules: number): number {
    if (weaponRules < 36) return 0;
    const spec = this.getActiveSpec(buffs, weaponRules);
    if (!spec?.extendHooks) return 0;
    const hook = spec.extendHooks.find((h) => h.trigger === 'on_hit');
    if (!hook) return 0;
    const icd = hook.icdTicks ?? 0;
    if (tick - this.lastHitExtendTick < icd) return 0;
    const buff = buffs.find((b) => b.id === this.activeBuffId && b.remainingTicks > 0);
    if (!buff) return 0;
    this.lastHitExtendTick = tick;
    const prev = buff.remainingTicks;
    buff.remainingTicks = Math.min(spec.maxDurationTicks, buff.remainingTicks + hook.addTicks);
    return Math.max(0, buff.remainingTicks - prev);
  }

  /**
   * Handle manual dismount / early exit / Asura R re-press finisher:
   * - Asura Eye (`same_slot` re-press): ends transform and returns `finisherSkill` (开眼终结).
   * - Elven Unicorn (`same_slot` or `space`): zero-recovery dismount and returns proportional cooldown refund!
   * - Witch Furnace / Drill (`jump_cancel` C): exits ride early and flags residual fire/ice drop!
   */
  public tryManualDismountOrFinish(params: {
    triggerKind: 'same_slot' | 'space' | 'jump_cancel';
    buffs: ActiveBuffInstance[];
    weaponRules: number;
  }): {
    exited: boolean;
    finisherSkill: SkillDefinition | null;
    refundSkillId: string | null;
    refundCooldownTicks: number;
    leaveResidualElement: ElementType | null;
  } {
    const noop = {
      exited: false,
      finisherSkill: null,
      refundSkillId: null,
      refundCooldownTicks: 0,
      leaveResidualElement: null,
    };
    if (params.weaponRules < 36) return noop;
    const spec = this.getActiveSpec(params.buffs, params.weaponRules);
    if (!spec || !this.activeBuffId) return noop;

    const matchesDismount =
      (spec.transformId === 'form:asura_r' && params.triggerKind === 'same_slot') ||
      (spec.transformId === 'form:elven_unicorn' &&
        (params.triggerKind === 'same_slot' || params.triggerKind === 'space')) ||
      (spec.modeKind === 'device_ride' && params.triggerKind === 'jump_cancel');

    if (!matchesDismount) return noop;

    const buffIdx = params.buffs.findIndex((b) => b.id === this.activeBuffId);
    const remTicks = buffIdx >= 0 ? Math.max(0, params.buffs[buffIdx]!.remainingTicks) : 0;
    if (buffIdx >= 0) {
      params.buffs.splice(buffIdx, 1);
    }

    let refundSkillId: string | null = null;
    let refundCooldownTicks = 0;
    if (spec.transformId === 'form:elven_unicorn' && this.lastTriggerSkillId && remTicks > 0) {
      refundSkillId = this.lastTriggerSkillId;
      const ratio = Math.min(1, remTicks / Math.max(1, spec.baseDurationTicks));
      refundCooldownTicks = Math.round(this.lastTriggerBaseCdTicks * ratio);
    }

    const leaveResidualElement: ElementType | null =
      spec.transformId === 'form:witch_furnace'
        ? 'fire'
        : spec.transformId === 'form:witch_drill'
          ? 'ice'
          : null;

    const finisherSkill = spec.finisherSkill ?? null;
    this.activeTransformId = null;
    this.activeBuffId = null;
    this.tapAccelLevel = 0;
    return {
      exited: true,
      finisherSkill,
      refundSkillId,
      refundCooldownTicks,
      leaveResidualElement,
    };
  }

  /** Step transform sub-skill cooldowns once per 60Hz tick & detect natural buff expiry finisher (e.g. Asura Eye). */
  public stepTick(
    buffs: readonly ActiveBuffInstance[],
    weaponRules: number,
  ): { expiredTransformId: string | null; autoFinisherSkill: SkillDefinition | null } {
    if (weaponRules < 36) return { expiredTransformId: null, autoFinisherSkill: null };
    for (const key of Object.keys(this.transformCooldowns)) {
      const next = (this.transformCooldowns[key] ?? 0) - 1;
      if (next <= 0) delete this.transformCooldowns[key];
      else this.transformCooldowns[key] = next;
    }

    if (this.activeTransformId && this.activeBuffId) {
      const alive = buffs.some((b) => b.id === this.activeBuffId && b.remainingTicks > 0);
      if (!alive) {
        const spec = TRANSFORM_BAR_SPEC_BY_ID[this.activeTransformId] ?? null;
        const expiredId = this.activeTransformId;
        this.activeTransformId = null;
        this.activeBuffId = null;
        this.tapAccelLevel = 0;
        return {
          expiredTransformId: expiredId,
          autoFinisherSkill: spec?.finisherSkill ?? null,
        };
      }
    }
    return { expiredTransformId: null, autoFinisherSkill: null };
  }

  public noteRideTapAccel(): void {
    this.tapAccelLevel = Math.min(5, this.tapAccelLevel + 1);
  }

  /** Resolve a physical key ('X' or 'A'..'Y') against the active TransformBar. */
  public resolveSlotOverride(
    slotKey: string,
    buffs: readonly ActiveBuffInstance[],
    weaponRules: number,
  ): {
    active: boolean;
    entry: TransformSubSkillEntry | null;
    lockedByTransform: boolean;
    cooldownRemainingTicks: number;
  } {
    const spec = this.getActiveSpec(buffs, weaponRules);
    if (!spec) {
      return { active: false, entry: null, lockedByTransform: false, cooldownRemainingTicks: 0 };
    }
    const found = spec.slots.find((s) => s.slotKey === slotKey) ?? null;
    if (found) {
      return {
        active: true,
        entry: found,
        lockedByTransform: false,
        cooldownRemainingTicks: this.getSubSkillCooldown(found.skill.id),
      };
    }
    const locked = spec.unmappedSlotPolicy === 'lock_all';
    return { active: true, entry: null, lockedByTransform: locked, cooldownRemainingTicks: 0 };
  }

  /** Return all shortcut slots (`A..Y`) currently overlaid by the active TransformBar for ADR-6 Balmung calculation! */
  public getOccupiedHotbarSlots(
    buffs: readonly ActiveBuffInstance[],
    weaponRules: number,
  ): ReadonlySet<HotbarSlotKey> {
    const out = new Set<HotbarSlotKey>();
    const spec = this.getActiveSpec(buffs, weaponRules);
    if (!spec) return out;
    for (const s of spec.slots) {
      if (HOTBAR_KEY_SET.has(s.slotKey)) {
        out.add(s.slotKey as HotbarSlotKey);
      }
    }
    return out;
  }

  /** Build hotbar slot override map (`HotbarSlotKey -> SkillDefinition`) for engines' `getActiveHotbarSlotsV36()`. */
  public getSlotOverridesMap(
    buffs: readonly ActiveBuffInstance[],
    weaponRules: number,
  ): Partial<Record<HotbarSlotKey, SkillDefinition>> | null {
    const spec = this.getActiveSpec(buffs, weaponRules);
    if (!spec) return null;
    const map: Partial<Record<HotbarSlotKey, SkillDefinition>> = {};
    for (const s of spec.slots) {
      if (HOTBAR_KEY_SET.has(s.slotKey)) {
        map[s.slotKey as HotbarSlotKey] = s.skill;
      }
    }
    return map;
  }

  public getDamageReductionRatio(buffs: readonly ActiveBuffInstance[], weaponRules: number): number {
    return this.getActiveSpec(buffs, weaponRules)?.damageReductionRatio ?? 0;
  }

  public grantsSuperArmor(buffs: readonly ActiveBuffInstance[], weaponRules: number): boolean {
    return Boolean(this.getActiveSpec(buffs, weaponRules)?.grantsFullSuperArmor);
  }

  /** Pure read-only HUD projection (`HotbarSlotProjectionV36[]`, NEVER hashed!). */
  public projectHotbarSlots(params: {
    page: 0 | 1;
    baseSlotSkills: Partial<Record<HotbarSlotKey, SkillDefinition | null>>;
    baseCooldowns: Readonly<Record<string, number>>;
    baseCooldownTotals?: Readonly<Record<string, number>>;
    buffs: readonly ActiveBuffInstance[];
    weaponRules: number;
  }): HotbarSlotProjectionV36[] {
    const spec = this.getActiveSpec(params.buffs, params.weaponRules);
    return FIXED_SHORTCUT_SCAN_ORDER.map((slotKey) => {
      const base = params.baseSlotSkills[slotKey] ?? null;
      const tfEntry = spec?.slots.find((s) => s.slotKey === slotKey) ?? null;
      if (tfEntry) {
        const rem = this.getSubSkillCooldown(tfEntry.skill.id);
        const maxCd = Math.round(tfEntry.independentCooldownSec * FIXED_FPS);
        return {
          page: params.page,
          slotKey,
          baseSkillId: base?.id ?? null,
          displaySkillId: tfEntry.skill.id,
          displayName: tfEntry.skill.name,
          iconKey: tfEntry.iconKey,
          cooldownRemainingTicks: rem,
          cooldownMaxTicks: maxCd,
          isTransformedSlot: true,
          isLockedByTransform: false,
        };
      }
      const isLocked = Boolean(
        spec &&
          (spec.unmappedSlotPolicy === 'lock_all' ||
            (spec.unmappedSlotPolicy === 'lock_non_buff' && Boolean(base && !base.buffEffect))),
      );
      const baseRem = base ? Math.max(0, params.baseCooldowns[base.id] ?? 0) : 0;
      const baseMax = base
        ? Math.max(0, params.baseCooldownTotals?.[base.id] ?? Math.round(base.cooldownSec * FIXED_FPS))
        : 0;
      return {
        page: params.page,
        slotKey,
        baseSkillId: base?.id ?? null,
        displaySkillId: base?.id ?? null,
        displayName: base?.name ?? '空槽',
        iconKey: base?.id ?? '',
        cooldownRemainingTicks: baseRem,
        cooldownMaxTicks: baseMax,
        isTransformedSlot: false,
        isLockedByTransform: isLocked,
      };
    });
  }

  /** Pure read-only renderer snapshot (`ActiveTransformVisualSnapshot`, NEVER hashed!). */
  public getVisualSnapshot(
    buffs: readonly ActiveBuffInstance[],
    weaponRules: number,
  ): ActiveTransformVisualSnapshot | null {
    const spec = this.getActiveSpec(buffs, weaponRules);
    if (!spec || !this.activeBuffId) return null;
    const rem = this.getRemainingTicks(buffs, weaponRules);
    if (rem <= 0) return null;
    const slotOverrides: Record<string, HotbarSlotProjectionV36> = {};
    for (const entry of spec.slots) {
      const cdRem = Math.max(0, this.transformCooldowns[entry.skill.id] ?? 0);
      const cdMax = Math.max(0, Math.round(entry.independentCooldownSec * FIXED_FPS));
      slotOverrides[entry.slotKey] = {
        page: 0,
        slotKey: entry.slotKey,
        baseSkillId: null,
        displaySkillId: entry.skill.id,
        displayName: entry.skill.name,
        iconKey: entry.iconKey,
        cooldownRemainingTicks: cdRem,
        cooldownMaxTicks: cdMax,
        isTransformedSlot: true,
        isLockedByTransform: false,
      };
    }
    return {
      active: true,
      transformId: spec.transformId,
      buffId: this.activeBuffId,
      displayName: spec.displayName,
      modeKind: spec.modeKind,
      actorVisualKey: spec.actorVisualKey,
      remainingTicks: rem,
      maxDurationTicks: spec.maxDurationTicks,
      totalTicks: spec.maxDurationTicks,
      tapAccelLevel: this.tapAccelLevel,
      locksHotbarPage: Boolean(spec.locksHotbarPage),
      slotOverrides,
    };
  }

  /** Cross-room serialization (stored in ActiveRunSnapshot.v36RuntimeCrossRoom.transformBar). */
  public exportCrossRoomStateV36(): TransformBarCrossRoomSnapshot {
    return {
      activeTransformId: this.activeTransformId,
      activeBuffId: this.activeBuffId,
      transformCooldowns: { ...this.transformCooldowns },
      lastHitExtendTick: this.lastHitExtendTick,
      lastTriggerSkillId: this.lastTriggerSkillId,
      lastTriggerBaseCdTicks: this.lastTriggerBaseCdTicks,
    };
  }

  public importCrossRoomStateV36(snap: TransformBarCrossRoomSnapshot | null | undefined): void {
    if (!snap) return;
    this.activeTransformId = snap.activeTransformId ?? null;
    this.activeBuffId = snap.activeBuffId ?? null;
    this.transformCooldowns = { ...(snap.transformCooldowns ?? {}) };
    this.lastHitExtendTick = snap.lastHitExtendTick ?? -9999;
    this.lastTriggerSkillId = snap.lastTriggerSkillId ?? null;
    this.lastTriggerBaseCdTicks = snap.lastTriggerBaseCdTicks ?? 0;
  }

  /** WS-4 §2.4 Deterministic Hash Wiring (strictly gated on weaponRules >= 36). */
  public appendHash(
    words: number[],
    buffs: readonly ActiveBuffInstance[],
    weaponRules: number,
  ): void {
    if (weaponRules < 36) return;
    const activeId = this.getActiveTransformId(buffs, weaponRules) ?? '';
    const remTicks = this.getRemainingTicks(buffs, weaponRules);
    const cdKeys = Object.keys(this.transformCooldowns).sort();
    words.push(hashStr32(activeId), remTicks | 0, cdKeys.length >>> 0);
    for (const k of cdKeys) {
      words.push(hashStr32(k), (this.transformCooldowns[k] ?? 0) | 0);
    }
  }
}
