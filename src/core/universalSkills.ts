// src/core/universalSkills.ts — WS-4 §3.1 Job- & Preset-Isolated Universal Skill Pool (weaponRules >= 36)
// Persisted strictly inside `profile.universalSpLevelsByJob[jobId][presetIndex]`; NEVER touches shared `skillSpLevels`.

import { FIXED_FPS, GUARD_BLOCK_DAMAGE_MULT_V34, LEAP_BUFF_TICKS_V35, LEAP_COOLDOWN_TICKS_V35 } from './physics';
import {
  UNIVERSAL_ACTIVE_SKILLS_V36,
  UNIVERSAL_SKILL_CATALOG_V36,
  type SkillDefinitionV36,
} from './skillRoster';

export interface UniversalSkillEntry {
  readonly skillId: string;
  readonly name: string;
  readonly category: 'passive' | 'active_buff' | 'active_basic';
  readonly unlockLevel: number;
  readonly spCostPerLevel: number;
  readonly maxLevel: number;
  readonly freeBaseLevel: 0 | 1;
  readonly assignableToHotbar: boolean;
  readonly defaultCommand?: readonly string[];
  readonly cooldownSec?: number;
  /** 历史手搓锁表兼容别名（如 univ_leap ↔ universal_leap）。 */
  readonly legacyLockAliases?: readonly string[];
}

export interface UniversalSkillPool {
  readonly minWeaponRules: 36;
  readonly entries: readonly UniversalSkillEntry[];
}

/** Authoritative WS-4 §3.1 9-skill universal pool (max total SP = 1,495: 4*200 + 2*250 + 9*15 + 4*15). */
export const UNIVERSAL_SKILL_POOL_V36: UniversalSkillPool = Object.freeze({
  minWeaponRules: 36,
  entries: Object.freeze(
    UNIVERSAL_SKILL_CATALOG_V36.map((e) => ({
      skillId: e.skillId,
      name: e.name,
      category: e.category,
      unlockLevel: e.unlockLevel,
      spCostPerLevel: e.spCostPerLevel,
      maxLevel: e.maxLevel,
      freeBaseLevel: e.freeBaseLevel,
      assignableToHotbar: e.assignableToHotbar,
      ...(e.defaultCommand ? { defaultCommand: [...e.defaultCommand] } : {}),
      ...(e.cooldownSec !== undefined ? { cooldownSec: e.cooldownSec } : {}),
      ...(e.legacyLockAliases ? { legacyLockAliases: [...e.legacyLockAliases] } : {}),
    })),
  ),
});

export const UNIVERSAL_SKILL_ENTRY_BY_ID: ReadonlyMap<string, UniversalSkillEntry> = new Map(
  UNIVERSAL_SKILL_POOL_V36.entries.map((e) => [e.skillId, e]),
);

/** Total SP required to max all 9 universal skills (1,495 SP per WS-4 §3.1). */
export function getUniversalPoolMaxSpTotal(): number {
  let sum = 0;
  for (const e of UNIVERSAL_SKILL_POOL_V36.entries) {
    sum += (e.maxLevel - e.freeBaseLevel) * e.spCostPerLevel;
  }
  return sum;
}

/** Bidirectional normalization for universal_leap <-> univ_leap manual lock compatibility. */
export function normalizeUniversalSkillId(skillId: string): string {
  return skillId === 'universal_leap' ? 'univ_leap' : skillId;
}

export function isUniversalSkillLockedInSet(
  skillId: string,
  lockedSet: ReadonlySet<string> | undefined,
): boolean {
  if (!lockedSet || lockedSet.size === 0) return false;
  if (lockedSet.has(skillId)) return true;
  const norm = normalizeUniversalSkillId(skillId);
  if (lockedSet.has(norm)) return true;
  const entry = UNIVERSAL_SKILL_ENTRY_BY_ID.get(norm);
  if (entry?.legacyLockAliases) {
    for (const alias of entry.legacyLockAliases) {
      if (lockedSet.has(alias)) return true;
    }
  }
  return false;
}

/** Read effective level of a universal skill from a job+preset isolated bucket. */
export function readUniversalLevelFromBucket(
  bucket: Readonly<Record<string, number>> | undefined,
  skillId: string,
): number {
  const norm = normalizeUniversalSkillId(skillId);
  const entry = UNIVERSAL_SKILL_ENTRY_BY_ID.get(norm);
  if (!entry) return 0;
  const raw = bucket?.[norm];
  if (raw === undefined) return entry.freeBaseLevel;
  return Math.max(entry.freeBaseLevel, Math.min(entry.maxLevel, Math.floor(raw)));
}

/** WS-4 §3.1 Leap scaling: Lv.1 = 20s / 40s CD (V35 parity); Lv.10 = 29s / 24s CD. */
export function computeUniversalLeapParamsV36(level: number): {
  level: number;
  durationSec: number;
  cooldownSec: number;
  durationTicks: number;
  cooldownTicks: number;
} {
  const lv = Math.max(1, Math.min(10, Math.floor(level || 1)));
  const durationSec = 20 + (lv - 1);
  const cooldownSec = Math.max(24, 40 - Math.floor((lv - 1) * 1.8));
  return {
    level: lv,
    durationSec,
    cooldownSec,
    durationTicks: lv === 1 ? LEAP_BUFF_TICKS_V35 : durationSec * FIXED_FPS,
    cooldownTicks: lv === 1 ? LEAP_COOLDOWN_TICKS_V35 : cooldownSec * FIXED_FPS,
  };
}

/** WS-4 §3.1 Indomitable Spirit: duration 30 + 3*Lv sec, CD 40s, cast/charge anti-interrupt super armor. */
export function computeUniversalIndomitableParamsV36(level: number): {
  level: number;
  durationSec: number;
  cooldownSec: number;
  durationTicks: number;
  cooldownTicks: number;
} {
  const lv = Math.max(0, Math.min(10, Math.floor(level)));
  const durationSec = lv > 0 ? 30 + 3 * lv : 0;
  return {
    level: lv,
    durationSec,
    cooldownSec: 40,
    durationTicks: durationSec * FIXED_FPS,
    cooldownTicks: 40 * FIXED_FPS,
  };
}

/** WS-4 §3.1 Ancient Memory: duration 20s, CD 40s, INT +15/lv (max +150). */
export function computeUniversalAncientMemoryParamsV36(level: number): {
  level: number;
  durationSec: number;
  cooldownSec: number;
  intBonus: number;
  durationTicks: number;
  cooldownTicks: number;
} {
  const lv = Math.max(0, Math.min(10, Math.floor(level)));
  return {
    level: lv,
    durationSec: lv > 0 ? 20 : 0,
    cooldownSec: 40,
    intBonus: lv * 15,
    durationTicks: lv > 0 ? 20 * FIXED_FPS : 0,
    cooldownTicks: 40 * FIXED_FPS,
  };
}

/** WS-4 §3.1 Universal Guard: normal guard DR 70% (Lv.1) -> 85% (Lv.5), parry counter bonus +4%/lv. */
export function computeUniversalGuardParamsV36(level: number): {
  level: number;
  damageReductionRatio: number;
  damageTakenMult: number;
  parryCounterExtraPct: number;
} {
  const lv = Math.max(1, Math.min(5, Math.floor(level || 1)));
  // Lv.1: 0.70 -> taken 0.30 (exact V34 GUARD_BLOCK_DAMAGE_MULT_V34); Lv.5: 0.85 -> taken 0.15
  const dr = 0.7 + (lv - 1) * 0.0375;
  return {
    level: lv,
    damageReductionRatio: Number(dr.toFixed(4)),
    damageTakenMult: Number((1 - dr).toFixed(4)),
    parryCounterExtraPct: lv * 4,
  };
}

export interface UniversalPassiveRuntimeBonusesV36 {
  readonly physCritPct: number;
  readonly magCritPct: number;
  readonly physBackCritPct: number;
  readonly physBackDmgPct: number;
  readonly magBackCritPct: number;
  readonly magBackDmgPct: number;
  readonly guardDamageTakenMult: number;
  readonly parryCounterBonusRatio: number;
  readonly leapLevel: number;
  readonly indomitableLevel: number;
  readonly ancientMemoryLevel: number;
  readonly guardLevel: number;
}

/** Compute all deterministic universal passive & scaling bonuses for a job+preset bucket (no-op when rules < 36). */
export function computeUniversalRuntimeBonusesV36(
  bucket: Readonly<Record<string, number>> | undefined,
  weaponRules: number,
): UniversalPassiveRuntimeBonusesV36 {
  if (weaponRules < 36) {
    return {
      physCritPct: 0,
      magCritPct: 0,
      physBackCritPct: 0,
      physBackDmgPct: 0,
      magBackCritPct: 0,
      magBackDmgPct: 0,
      guardDamageTakenMult: GUARD_BLOCK_DAMAGE_MULT_V34,
      parryCounterBonusRatio: 0.15,
      leapLevel: 1,
      indomitableLevel: 0,
      ancientMemoryLevel: 0,
      guardLevel: 1,
    };
  }
  const physCritLv = readUniversalLevelFromBucket(bucket, 'univ_phys_crit');
  const magCritLv = readUniversalLevelFromBucket(bucket, 'univ_mag_crit');
  const physBackLv = readUniversalLevelFromBucket(bucket, 'univ_phys_back_crit');
  const magBackLv = readUniversalLevelFromBucket(bucket, 'univ_mag_back_crit');
  const leapLv = readUniversalLevelFromBucket(bucket, 'univ_leap');
  const indomLv = readUniversalLevelFromBucket(bucket, 'univ_indomitable_spirit');
  const ancientLv = readUniversalLevelFromBucket(bucket, 'univ_ancient_memory');
  const guardLv = readUniversalLevelFromBucket(bucket, 'univ_guard');
  const guard = computeUniversalGuardParamsV36(guardLv);

  return {
    physCritPct: physCritLv * 1.0,
    magCritPct: magCritLv * 1.0,
    physBackCritPct: physBackLv * 1.5,
    physBackDmgPct: physBackLv * 0.5,
    magBackCritPct: magBackLv * 1.5,
    magBackDmgPct: magBackLv * 0.5,
    guardDamageTakenMult: guard.damageTakenMult,
    parryCounterBonusRatio: 0.15 + guard.parryCounterExtraPct / 100,
    leapLevel: leapLv,
    indomitableLevel: indomLv,
    ancientMemoryLevel: ancientLv,
    guardLevel: guardLv,
  };
}

/**
 * Build level-adjusted executable universal active SkillDefinitionV36 list for combat engines under weaponRules >= 36.
 * Always clones safely (never mutates UNIVERSAL_ACTIVE_SKILLS_V36!).
 */
export function buildUniversalActiveSkillsForBucketV36(
  bucket: Readonly<Record<string, number>> | undefined,
  opts?: { includeUnallocatedPreview?: boolean },
): SkillDefinitionV36[] {
  const out: SkillDefinitionV36[] = [];
  for (const base of UNIVERSAL_ACTIVE_SKILLS_V36) {
    const lv = readUniversalLevelFromBucket(bucket, base.id);
    if (lv <= 0 && !opts?.includeUnallocatedPreview) continue;
    const effectiveLv = Math.max(1, lv);
    const cloned: SkillDefinitionV36 = JSON.parse(JSON.stringify(base));
    if (cloned.id === 'univ_leap') {
      const lp = computeUniversalLeapParamsV36(effectiveLv);
      cloned.cooldownSec = lp.cooldownSec;
      if (cloned.buffEffect) cloned.buffEffect.durationSec = lp.durationSec;
    } else if (cloned.id === 'univ_indomitable_spirit') {
      const ind = computeUniversalIndomitableParamsV36(effectiveLv);
      cloned.cooldownSec = ind.cooldownSec;
      if (cloned.buffEffect) cloned.buffEffect.durationSec = ind.durationSec;
    } else if (cloned.id === 'univ_ancient_memory') {
      const am = computeUniversalAncientMemoryParamsV36(effectiveLv);
      cloned.cooldownSec = am.cooldownSec;
      if (cloned.buffEffect) {
        cloned.buffEffect.durationSec = am.durationSec;
        cloned.buffEffect.intBonus = am.intBonus;
      }
    }
    out.push(cloned);
  }
  return out;
}
