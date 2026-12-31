// src/core/voyageDerivatives.ts — V36 T3 Voyage Sister-Class Derivative Factory (WS-5A §2.1 & Batch 0 Slice C)
// Preserves persistent core14 skill IDs (`voy_<id>_<slot>`) so SP/TP/CP/OV9/runes/bindings/Studio survive 100%.

import type { PlayableJobId } from './progression';
import type {
  SkillFormSpecV36,
} from './skillPrimitives';
import type { HotbarSlotKey, SkillDefinitionV36, WeaponRulesV36 } from './skillRoster';
import type {
  BaseClassId,
  ClassSkillPack,
  ElementType,
  SkillHitEvent,
  WeaponSubType,
} from './types';
import type { ClassBaseStats, VoyageId } from './voyages';

import {
  V36_T1_FLAGSHIP_OVERRIDES,
  V36_T2_REPRESENTATIVE_OVERRIDES,
  V36_T3_SISTER_OVERRIDES,
} from './voyageTierSpecs';

const VOYAGE_FIXED_CONV_RATIO_LOCAL = 12;

type FormSpecValidatorFn = (skillId: string, spec: SkillFormSpecV36, skill?: SkillDefinitionV36) => void;
let registeredFormSpecValidator: FormSpecValidatorFn | null = null;

/** Registered by skillPrimitives.ts at module init so voyageDerivatives.ts remains a zero-cycle leaf module. */
export function registerFormSpecValidatorV36(fn: FormSpecValidatorFn): void {
  registeredFormSpecValidator = fn;
}

function resolveBaseStatsLocal(
  templateStats: ClassBaseStats,
  targetTrack: 'physical' | 'magical',
  element: ElementType,
  weaponRules: number,
): ClassBaseStats {
  const base: ClassBaseStats = {
    ...templateStats,
    elemStats: { ...templateStats.elemStats, [element]: 115 },
  };
  if (weaponRules < 36) return base;
  const tplIsMagical = base.int > base.str;
  const needMirror = (targetTrack === 'magical') !== tplIsMagical;
  if (!needMirror) return base;
  return {
    ...base,
    str: base.int,
    int: base.str,
    physAtkBase: base.magAtkBase,
    magAtkBase: base.physAtkBase,
    physCritPct: base.magCritPct,
    magCritPct: base.physCritPct,
  };
}

function alignHitDamageModeLocal(
  hit: SkillHitEvent,
  damageTrack: 'physical' | 'magical',
  damageScaling: 'percent' | 'fixed',
): SkillHitEvent {
  if (damageScaling === 'fixed') {
    const fixedValue = hit.fixedValue > 0 ? hit.fixedValue : Math.round(hit.percentValue * VOYAGE_FIXED_CONV_RATIO_LOCAL);
    return {
      ...hit,
      activeTicks: [hit.activeTicks[0], hit.activeTicks[1]],
      hitbox: {
        x: [hit.hitbox.x[0], hit.hitbox.x[1]],
        y: [hit.hitbox.y[0], hit.hitbox.y[1]],
        z: [hit.hitbox.z[0], hit.hitbox.z[1]],
      },
      launch: { ...hit.launch },
      statusInflict: hit.statusInflict ? { ...hit.statusInflict } : null,
      damageMode: damageTrack === 'magical' ? 'magical_fixed' : 'physical_fixed',
      percentValue: 0,
      fixedValue,
    };
  }
  return {
    ...hit,
    activeTicks: [hit.activeTicks[0], hit.activeTicks[1]],
    hitbox: {
      x: [hit.hitbox.x[0], hit.hitbox.x[1]],
      y: [hit.hitbox.y[0], hit.hitbox.y[1]],
      z: [hit.hitbox.z[0], hit.hitbox.z[1]],
    },
    launch: { ...hit.launch },
    statusInflict: hit.statusInflict ? { ...hit.statusInflict } : null,
    damageMode: damageTrack === 'magical' ? 'magical_percent' : 'physical_percent',
  };
}

import type {
  Awakening3SkillUpgradeSpec,
  ClassPassiveSpec,
  ClassPassiveTier,
  PassiveProcHookSpec,
  PassiveStatModBlock,
  PassiveTriggerCondition,
  WeaponMasteryBranchSpec,
} from './classPassives';
export type {
  Awakening3SkillUpgradeSpec,
  ClassPassiveSpec,
  ClassPassiveTier,
  PassiveProcHookSpec,
  PassiveStatModBlock,
  PassiveTriggerCondition,
  WeaponMasteryBranchSpec,
};

export interface SisterSkillOverride {
  /** Core 14 slots specify target slot (strictly preserves persistent `voy_<classId>_<slot>` ID); 15+ new slots use 'APPEND'. */
  targetSlot: HotbarSlotKey | 'X' | 'Z' | 'APPEND';
  /** Behavior & primitive mapping ID (attached as `skill.behaviorTemplateId` on core 14 slots; never renames `skill.id`). */
  behaviorTemplateId: string;
  /** Display name override (separate from persistent ID). */
  displayName: string;
  /** Optional compatible lookup aliases (e.g. `['bk_light_heat_grenade']`). */
  skillAliases?: readonly string[];
  skillPatch: Partial<SkillDefinitionV36>;
  formSpec?: SkillFormSpecV36;
  passivePatch?: Partial<ClassPassiveSpec>;
}

export interface SisterClassOverrides {
  tier?: 'T1' | 'T2' | 'T3';
  classId: VoyageId;
  classNameCn: string;
  classicAliasCn: string;
  awakeningTitles: [string, string, string];
  damageTrack: 'physical' | 'magical';
  damageScaling?: 'percent' | 'fixed';
  allowedWeapons?: readonly WeaponSubType[];
  defaultElement: ElementType;
  statDelta?: Partial<Pick<ClassBaseStats, 'maxHp' | 'physCritPct' | 'magCritPct'>>;
  /** Parent class whose professionActions handler owns this sister class's mechanics via `ctx.behaviorJobId` (T3 only). */
  inheritProfessionHandlerFrom?: BaseClassId;
  skillOverrides: readonly SisterSkillOverride[];
  signaturePassive: ClassPassiveSpec;
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

/**
 * Frozen WS-5A §2.1 T3 Sister-Class Derivative Factory.
 * - Under `weaponRules <= 35`: strict zero-mutation passthrough (`{ pack: basePack, formSpecs: {} }`).
 * - Under `weaponRules >= 36`: clones pack immutably, enforces Layer 0 track/scaling alignment,
 *   preserves all core 14 `voy_<classId>_<slot>` persistent IDs, injects `behaviorTemplateId` / `displayName` /
 *   `skillAliases` / `originJobId`, and validates & registers all derived `formSpecs`.
 */
export function deriveSisterClassPack(
  basePack: ClassSkillPack,
  overrides: SisterClassOverrides,
  weaponRules: WeaponRulesV36,
): { pack: ClassSkillPack; formSpecs: Record<string, SkillFormSpecV36> } {
  if (weaponRules <= 35) {
    return { pack: basePack, formSpecs: {} };
  }

  const targetScaling = overrides.damageScaling ?? 'percent';
  const resolvedStats = resolveBaseStatsLocal(
    basePack.baseStats,
    overrides.damageTrack,
    overrides.defaultElement,
    weaponRules,
  );
  const baseStats: ClassBaseStats = overrides.statDelta
    ? {
        ...resolvedStats,
        ...(overrides.statDelta.maxHp !== undefined
          ? { maxHp: resolvedStats.maxHp + overrides.statDelta.maxHp }
          : {}),
        ...(overrides.statDelta.physCritPct !== undefined
          ? { physCritPct: resolvedStats.physCritPct + overrides.statDelta.physCritPct }
          : {}),
        ...(overrides.statDelta.magCritPct !== undefined
          ? { magCritPct: resolvedStats.magCritPct + overrides.statDelta.magCritPct }
          : {}),
      }
    : resolvedStats;

  const formSpecs: Record<string, SkillFormSpecV36> = {};

  // Step 1: Deep-clone base core14 skills with Layer 0 track/scaling alignment (never mutating basePack.skills!)
  const skills: SkillDefinitionV36[] = basePack.skills.map((orig): SkillDefinitionV36 => {
    const isAwakening = orig.slotKey === 'R' || orig.slotKey === 'T' || orig.slotKey === 'Y';
    const scalingMode: SkillDefinitionV36['scalingMode'] = isAwakening
      ? 'fixed'
      : overrides.damageTrack === 'magical'
        ? 'cast_speed'
        : 'attack_speed';
    const clonedHits =
      orig.timeline.hits.length === 0
        ? []
        : orig.timeline.hits.map((h) => alignHitDamageModeLocal(h, overrides.damageTrack, targetScaling));
    return {
      ...deepClone(orig),
      scalingMode,
      ...(overrides.inheritProfessionHandlerFrom
        ? { originJobId: overrides.inheritProfessionHandlerFrom }
        : {}),
      timeline: {
        ...deepClone(orig.timeline),
        hits: clonedHits,
      },
    };
  });

  // Step 2: Apply declarative sister-class overrides while strictly protecting persistent `voy_<id>_<slot>` IDs.
  for (const ov of overrides.skillOverrides) {
    if (ov.targetSlot === 'APPEND') {
      const appendedId = ov.behaviorTemplateId;
      if (skills.some((s) => s.id === appendedId)) {
        throw new Error(`Duplicate APPEND skill id "${appendedId}" in deriveSisterClassPack("${overrides.classId}")`);
      }
      const patch = deepClone(ov.skillPatch);
      const appended: SkillDefinitionV36 = {
        id: appendedId,
        canonicalRefId: patch.canonicalRefId ?? `v36:${overrides.classId}:${appendedId}`,
        referenceUse: 'original',
        name: ov.displayName,
        displayName: ov.displayName,
        slotKey: patch.slotKey ?? 'A',
        unlockLevel: patch.unlockLevel ?? 30,
        spCost: patch.spCost ?? 30,
        cubeCost: patch.cubeCost ?? 0,
        mpCostBase: patch.mpCostBase ?? 60,
        cooldownSec: patch.cooldownSec ?? 10,
        command: patch.command ?? [],
        scalingMode:
          patch.scalingMode ?? (overrides.damageTrack === 'magical' ? 'cast_speed' : 'attack_speed'),
        isBasicTraining: patch.isBasicTraining ?? false,
        cancelFromBasicWindowTicks: patch.cancelFromBasicWindowTicks ?? [2, 10],
        allowsBasicCancelOutTicks: patch.allowsBasicCancelOutTicks ?? null,
        isGrab: patch.isGrab ?? false,
        buffEffect: patch.buffEffect ?? null,
        timeline: patch.timeline ?? {
          totalTicks: 24,
          superArmorTicks: null,
          invulnTicks: null,
          dashVelocityX: 0,
          hits: [],
        },
        ...patch,
        minWeaponRules: 36,
        skillOrigin: patch.skillOrigin ?? 'v36_active',
        assignableToHotbar: patch.assignableToHotbar ?? true,
        behaviorTemplateId: ov.behaviorTemplateId,
        ...(overrides.inheritProfessionHandlerFrom
          ? { originJobId: overrides.inheritProfessionHandlerFrom }
          : {}),
        ...(ov.skillAliases?.length ? { skillAliases: [...ov.skillAliases] } : {}),
      };
      if (ov.formSpec) {
        registeredFormSpecValidator?.(appendedId, ov.formSpec, appended);
        formSpecs[appendedId] = deepClone(ov.formSpec);
      }
      skills.push(appended);
      continue;
    }

    const idx = skills.findIndex((s) => s.slotKey === ov.targetSlot);
    if (idx < 0) {
      throw new Error(
        `deriveSisterClassPack("${overrides.classId}"): targetSlot "${ov.targetSlot}" not found in basePack`,
      );
    }
    const existing = skills[idx]!;
    const expectedPersistentId = `voy_${overrides.classId}_${ov.targetSlot}`;
    const persistentId = existing.id;
    if (persistentId !== expectedPersistentId) {
      throw new Error(
        `deriveSisterClassPack("${overrides.classId}"): expected persistent ID "${expectedPersistentId}", got "${persistentId}"`,
      );
    }
    if (ov.skillPatch.id && ov.skillPatch.id !== persistentId) {
      throw new Error(
        `P0-4 violation in deriveSisterClassPack("${overrides.classId}"): core14 slot "${ov.targetSlot}" must retain persistent ID "${persistentId}", cannot rename to "${ov.skillPatch.id}"`,
      );
    }

    const patch = deepClone(ov.skillPatch);
    const updated: SkillDefinitionV36 = {
      ...existing,
      ...patch,
      // P0-4 Iron Law: NEVER alter persistent core14 skill ID!
      id: persistentId,
      slotKey: existing.slotKey,
      name: ov.displayName,
      displayName: ov.displayName,
      behaviorTemplateId: ov.behaviorTemplateId,
      ...(overrides.inheritProfessionHandlerFrom
        ? { originJobId: overrides.inheritProfessionHandlerFrom }
        : {}),
      ...(ov.skillAliases?.length ? { skillAliases: [...ov.skillAliases] } : {}),
    };

    if (ov.formSpec) {
      registeredFormSpecValidator?.(persistentId, ov.formSpec, updated);
      const specCopy = deepClone(ov.formSpec);
      formSpecs[persistentId] = specCopy;
      formSpecs[ov.behaviorTemplateId] = specCopy;
    }

    skills[idx] = updated;
  }

  const pack: ClassSkillPack = {
    ...basePack,
    classNameCn: overrides.classNameCn,
    ...(overrides.inheritProfessionHandlerFrom
      ? { originJobId: overrides.inheritProfessionHandlerFrom }
      : {}),
    awakeningTitles: [...overrides.awakeningTitles],
    baseStats,
    skills,
  };

  return { pack, formSpecs };
}

// ============================================================================
// Batch 0 Slice C · 鸣炮 (bell_keeper · Female Launcher T3 Template)
// ============================================================================

const BK_FLAMETHROWER_EX_SPEC: SkillFormSpecV36 = {
  delegation: { tier: 'P2', replacesStaticHits: true },
  channel: {
    startupTicks: 4,
    loopPeriodTicks: 6,
    minLoopTicks: 24,
    maxLoopTicks: 42,
    sustainMode: 'hold',
    moveSpeedMult: 0.45,
    allowTurn: false,
    tapAttackFires: true,
    tapSpeedupCap: 1.35,
    cancelOnJump: true,
    recoilVx: -18,
    loopHit: {
      activeTicks: [0, 2],
      hitbox: { x: [12, 340], y: [-62, 62], z: [0, 118] },
      damageMode: 'physical_percent',
      percentValue: 180,
      fixedValue: 0,
      basePoiseDamage: 4,
      hitstopMult: 0.35,
      hitstunTicks: 14,
      launch: { x: 18, y: 0, z: 0 },
      statusInflict: { type: 'burn', chance: 0.35, basePower: 185 },
      vfxType: 'hand_fire_cannon',
    },
    finisherHit: {
      activeTicks: [0, 3],
      hitbox: { x: [12, 370], y: [-72, 72], z: [0, 128] },
      damageMode: 'physical_percent',
      percentValue: 225,
      fixedValue: 0,
      basePoiseDamage: 8,
      hitstopMult: 0.9,
      hitstunTicks: 20,
      launch: { x: 95, y: 0, z: 80 },
      statusInflict: { type: 'burn', chance: 0.65, basePower: 240 },
      vfxType: 'hand_fire_cannon',
    },
    finisherTicks: 8,
    vfxType: 'hand_fire_cannon',
  },
};

const BK_LIGHT_HEAT_GRENADE_SPEC: SkillFormSpecV36 = {
  delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyCharge: true },
  charge: {
    holdAtRawTick: 6,
    maxTicks: 36,
    autoReleaseOnMax: true,
    moveSpeedMult: 0,
    chargeVfxType: 'asura_wave_charge',
    tiers: [
      { minTicks: 0, tierId: 'instant', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
      {
        minTicks: 18,
        tierId: 'compressed',
        damageMult: 1.24,
        scaleX: 1.18,
        scaleY: 1.22,
        cueTag: 'bk_pt15_max',
      },
    ],
  },
  projectile: {
    shape: 'rect',
    spawnOffsetX: 48,
    spawnZ: 22,
    spawnAtRawTick: 8,
    speedX: 840,
    accelX: -120,
    minSpeedX: 460,
    maxDistancePx: 540,
    lifeTicks: 42,
    halfW: 96,
    halfY: 88,
    height: 140,
    pierce: true,
    perTargetHitIntervalTicks: 6,
    maxHitsPerTarget: 2,
    pushVx: 160,
    pullStrength: 24,
    reflectable: false,
    damageMode: 'physical_percent',
    perHitPercent: 1060,
    perHitFixed: 0,
    perHitPoise: 14,
    hitstopMult: 1.15,
    hitstunTicks: 24,
    launch: { x: 140, y: 0, z: 120 },
    element: 'light',
    statusInflict: { type: 'electrocution', chance: 0.45, basePower: 220 },
    vfxType: 'laser_beam_sheet',
  },
};

const BK_ANCIENT_TRIGGER_SPEC: SkillFormSpecV36 = {
  delegation: { tier: 'P2', replacesStaticHits: true },
  channel: {
    startupTicks: 8,
    loopPeriodTicks: 6,
    minLoopTicks: 30,
    maxLoopTicks: 42,
    sustainMode: 'timed',
    moveSpeedMult: 0,
    allowTurn: false,
    tapAttackFires: true,
    tapSpeedupCap: 1.4,
    cancelOnJump: false,
    loopHit: {
      activeTicks: [0, 2],
      hitbox: { x: [20, 560], y: [-110, 110], z: [0, 180] },
      damageMode: 'physical_percent',
      percentValue: 1000,
      fixedValue: 0,
      basePoiseDamage: 8,
      hitstopMult: 0.4,
      hitstunTicks: 20,
      launch: { x: 40, y: 0, z: 0 },
      statusInflict: { type: 'electrocution', chance: 0.4, basePower: 280 },
      vfxType: 'true_awaken_laser',
    },
    finisherHit: {
      activeTicks: [0, 4],
      hitbox: { x: [20, 600], y: [-130, 130], z: [0, 200] },
      damageMode: 'physical_percent',
      percentValue: 2400,
      fixedValue: 0,
      basePoiseDamage: 24,
      hitstopMult: 1.35,
      hitstunTicks: 30,
      launch: { x: 220, y: 0, z: 180 },
      statusInflict: { type: 'electrocution', chance: 0.8, basePower: 340 },
      vfxType: 'true_awaken_laser',
    },
    finisherTicks: 10,
    vfxType: 'true_awaken_laser',
  },
};

const BK_SUN_CANNON_SPEC: SkillFormSpecV36 = {
  delegation: { tier: 'P2', replacesStaticHits: true },
  projectile: {
    shape: 'rect',
    spawnOffsetX: 36,
    spawnZ: 28,
    spawnAtRawTick: 12,
    speedX: 780,
    accelX: 0,
    minSpeedX: 780,
    maxDistancePx: 660,
    lifeTicks: 48,
    halfW: 165,
    halfY: 130,
    height: 210,
    pierce: true,
    perTargetHitIntervalTicks: 5,
    maxHitsPerTarget: 4,
    pushVx: 120,
    pullStrength: 0,
    reflectable: false,
    damageMode: 'physical_percent',
    perHitPercent: 2825,
    perHitFixed: 0,
    perHitPoise: 14,
    hitstopMult: 0.9,
    hitstunTicks: 24,
    launch: { x: 180, y: 0, z: 140 },
    element: 'light',
    statusInflict: { type: 'electrocution', chance: 0.75, basePower: 360 },
    vfxType: 'true_awaken_laser',
  },
};

export const BATCH0_BELL_KEEPER_OVERRIDES: SisterClassOverrides = {
  tier: 'T3',
  classId: 'bell_keeper',
  classNameCn: '鸣炮',
  classicAliasCn: '炮台督军',
  awakeningTitles: ['重炮领班', '云骑先锋', '凌霄·重炮手'],
  damageTrack: 'physical',
  damageScaling: 'percent',
  allowedWeapons: ['hand_cannon', 'musket', 'auto_gun', 'bowgun', 'revolver'],
  defaultElement: 'light',
  inheritProfessionHandlerFrom: 'launcher',
  skillOverrides: [
    {
      targetSlot: 'F',
      // Persistent skill.id MUST remain 'voy_bell_keeper_F'
      behaviorTemplateId: 'bk_flamethrower_ex',
      displayName: '超温熔流',
      skillAliases: ['bk_flamethrower_ex'],
      skillPatch: { minWeaponRules: 1 },
      formSpec: BK_FLAMETHROWER_EX_SPEC,
    },
    {
      targetSlot: 'W',
      // Frozen P0-4 contract: persistent skill.id MUST remain 'voy_bell_keeper_W' (preserves voycp_bell_keeper_W & voyset_bell_keeper_W!)
      behaviorTemplateId: 'bk_light_heat_grenade',
      displayName: '原晶压缩炮',
      skillAliases: ['bk_light_heat_grenade'],
      skillPatch: { minWeaponRules: 1 },
      formSpec: BK_LIGHT_HEAT_GRENADE_SPEC,
    },
    {
      targetSlot: 'R',
      // Persistent skill.id MUST remain 'voy_bell_keeper_R'
      behaviorTemplateId: 'bk_ancient_trigger',
      displayName: '重粒子炮',
      skillAliases: ['bk_ancient_trigger'],
      skillPatch: { minWeaponRules: 1 },
      formSpec: BK_ANCIENT_TRIGGER_SPEC,
    },
    {
      targetSlot: 'T',
      // Persistent skill.id MUST remain 'voy_bell_keeper_T'
      behaviorTemplateId: 'bk_sun_cannon',
      displayName: '日冕集束炮',
      skillAliases: ['bk_sun_cannon'],
      skillPatch: { minWeaponRules: 1 },
      formSpec: BK_SUN_CANNON_SPEC,
    },
  ],
  signaturePassive: {
    id: 'bk_overheat_heavy_firearms',
    jobId: 'bell_keeper',
    tier: 'class_core',
    name: '超温重火器',
    unlockLevel: 15,
    spCostPerLevel: 20,
    maxLevel: 10,
    baseStats: {
      baseSkillAttackPct: 12,
      attackSpeedPct: 6,
      physCritPct: 5,
    },
    summary: '重火器超温增幅物理技攻 +12%，攻速 +6%，物暴 +5%，并继承大枪母包重火器机制。',
  },
};

export const V36_VOYAGE_DERIVATIVE_OVERRIDES: Readonly<Partial<Record<VoyageId, SisterClassOverrides>>> =
  Object.freeze({
    ...V36_T3_SISTER_OVERRIDES,
    bell_keeper: BATCH0_BELL_KEEPER_OVERRIDES,
    ...V36_T1_FLAGSHIP_OVERRIDES,
    ...V36_T2_REPRESENTATIVE_OVERRIDES,
  });

const derivedPackCacheV36 = new WeakMap<
  ClassSkillPack,
  { pack: ClassSkillPack; formSpecs: Record<string, SkillFormSpecV36> }
>();

/** Resolve V36 T3 sister-class derivative pack & formSpecs (WeakMap-cached, passthrough for rules <= 35). */
export function resolveVoyageDerivativeForRules(
  basePack: ClassSkillPack,
  weaponRules: number,
): { pack: ClassSkillPack; formSpecs: Record<string, SkillFormSpecV36> } | null {
  if (weaponRules < 36) return null;
  const overrides = V36_VOYAGE_DERIVATIVE_OVERRIDES[basePack.classId as VoyageId];
  if (!overrides) return null;
  const cached = derivedPackCacheV36.get(basePack);
  if (cached) return cached;
  const derived = deriveSisterClassPack(basePack, overrides, 36);
  derivedPackCacheV36.set(basePack, derived);
  derivedPackCacheV36.set(derived.pack, derived);
  return derived;
}

/** Look up a V36 derived SkillFormSpecV36 by persistent skill.id or behaviorTemplateId (zero contamination on rules <= 35). */
export function getVoyageDerivedFormSpecV36(
  skill: Pick<SkillDefinitionV36, 'id' | 'behaviorTemplateId'>,
  jobId: PlayableJobId | undefined,
  weaponRules: number,
): SkillFormSpecV36 | null {
  if (weaponRules < 36) return null;
  const targetJob =
    jobId && Object.hasOwn(V36_VOYAGE_DERIVATIVE_OVERRIDES, jobId)
      ? (jobId as VoyageId)
      : skill.id.startsWith('voy_')
        ? (skill.id.slice(4, skill.id.lastIndexOf('_')) as VoyageId)
        : undefined;
  if (!targetJob) return null;
  const overrides = V36_VOYAGE_DERIVATIVE_OVERRIDES[targetJob];
  if (!overrides) return null;
  for (const ov of overrides.skillOverrides) {
    if (!ov.formSpec) continue;
    const persistentId = ov.targetSlot === 'APPEND' ? ov.behaviorTemplateId : `voy_${targetJob}_${ov.targetSlot}`;
    if (
      skill.id === persistentId ||
      skill.id === ov.behaviorTemplateId ||
      (skill.behaviorTemplateId && skill.behaviorTemplateId === ov.behaviorTemplateId)
    ) {
      return ov.formSpec;
    }
  }
  return null;
}

/**
 * Resolve effective professionActions handler jobId under V36.
 * E.g. `bell_keeper` routes to `'launcher'` at `weaponRules >= 36`, while keeping `'bell_keeper'` at `rules <= 35`.
 */
export function resolveBehaviorJobIdV36(
  jobId: PlayableJobId,
  weaponRules: number,
): PlayableJobId {
  if (weaponRules < 36) return jobId;
  const overrides = V36_VOYAGE_DERIVATIVE_OVERRIDES[jobId as VoyageId];
  return overrides?.inheritProfessionHandlerFrom ?? jobId;
}

/** Retrieve Layer-1 derivative override spec (T3 10 + T1 8 + T2 10 = 28 classes) by Voyage ID. */
export function getVoyageDerivativeOverrideV36(jobId: PlayableJobId): SisterClassOverrides | undefined {
  return V36_VOYAGE_DERIVATIVE_OVERRIDES[jobId as VoyageId];
}
