import {
  FREEZE_BREAK_HIT_THRESHOLD_V34,
  MAX_POISON_INSTANCES_V34,
  STATUS_DEFAULT_DURATION_TICKS,
  STATUS_DISPLAY_NAMES,
  applyStatusEffect,
  computeStatusProcChance,
  insertPoisonInstanceWithCapV34,
  isHardControlStatus,
  type StatusApplyResult,
} from './damage';
import type { SeededPRNG } from './rng';
import {
  ANCHORED_BOSS_BUILDUP_GAIN_V34,
  ANCHORED_BOSS_BUILDUP_THRESHOLD_V34,
  accumulateBossStatusBuildupV34,
  type BossStatusBuildupStateV34,
  type ToughnessPhase,
} from './toughness';
import type {
  ActionState,
  ActiveStatusInstance,
  CombatEvent,
  ElementType,
  EnemyStatusBuildupEntry,
  Facing,
  RaceTag,
  RawInputState,
  SkillHitEvent,
  StatusType,
  WeaponModifiers,
  WeaponRules,
} from './types';

export interface PreHitStatusSnapshot {
  isSleeping: boolean;
  isPetrified: boolean;
  isBleeding: boolean;
  isPoisoned: boolean;
  isFrozen: boolean;
  isSlowed: boolean;
  isBlinded: boolean;
  isCursed: boolean;
  isImmobilized: boolean;
  isStunned: boolean;
  isConfused: boolean;
  hasBrawlerNetVuln: boolean;
}

export const SLOW_SPEED_MULTIPLIER = 0.65;
export const PLAYER_HARD_CC_MAX_TICKS = 45;
export const PLAYER_CC_IMMUNITY_TICKS = 120;
export const PLAYER_STUN_DIR_RECOVERY_TICKS = 3;
export const BOSS_UNCONTROLLABLE_SHRED = 20;
export const SHATTER_SPLASH_RADIUS_PX = 120;
export const SHATTER_MAIN_SHRED = 15;
export const BLIND_HIT_RATE_PENALTY_PCT = 25;
export const BLIND_TARGET_RADIUS_MULT = 0.3;
export const CURSE_STAT_MULTIPLIER = 0.8;
export const BRAWLER_NET_VULN_RATIO = 0.25;
export const BRAWLER_NET_DURATION_TICKS = 210;

export const HARD_CC_STATUSES: ReadonlySet<StatusType> = new Set<StatusType>([
  'freeze',
  'stun',
  'petrify',
  'sleep',
]);

export const ALL_TWELVE_STATUS_TYPES: readonly StatusType[] = [
  'bleeding',
  'poison',
  'burn',
  'electrocution',
  'freeze',
  'stun',
  'petrify',
  'sleep',
  'immobilize',
  'blind',
  'slow',
  'curse',
];

export const STATUS_DISPLAY_NAMES_CN: Record<StatusType, string> = {
  bleeding: '出血',
  poison: '中毒',
  burn: '灼烧',
  electrocution: '感电',
  freeze: '冰冻',
  stun: '眩晕',
  petrify: '石化',
  sleep: '睡眠',
  immobilize: '束缚',
  blind: '失明',
  slow: '减速',
  curse: '诅咒',
  confusion: '混乱',
};

export interface V26SkillStatusAddition {
  type: StatusType;
  chance: number;
  basePower: number;
  durationTicks: number;
  firstHitOnly?: boolean;
  oncePerCastTarget?: boolean;
  brawlerNetVuln?: boolean;
}

/**
 * v26 skill-side status additions stored in TS (never mutating shared historical JSON!).
 * Covers the 4 missing player status sources: petrify (asura_q), sleep (witch_s),
 * immobilize + independent 25% vuln (brawler_f), and blind (brawler_a).
 */
export const V26_SKILL_STATUS_ADDITIONS: Readonly<Record<string, readonly V26SkillStatusAddition[]>> = {
  asura_q: [{ type: 'petrify', chance: 0.25, basePower: 0, durationTicks: 180 }],
  witch_s: [{ type: 'sleep', chance: 0.35, basePower: 0, durationTicks: 240, firstHitOnly: true, oncePerCastTarget: true }],
  brawler_f: [{ type: 'immobilize', chance: 1.0, basePower: 0, durationTicks: BRAWLER_NET_DURATION_TICKS, brawlerNetVuln: true }],
  brawler_a: [{ type: 'blind', chance: 0.6, basePower: 0, durationTicks: 300 }],
};

export interface V26EnemyStatusSourceSpec {
  monsterId: string;
  dungeonId: string;
  attackKind: 'melee' | 'frost_lane' | 'heavy_charge' | 'dominance_wave' | 'shadow_strike';
  statusType: StatusType;
  durationTicks: number;
  baseChance: number;
  sourceLabel: string;
}

/**
 * Reachable campaign enemy status bindings (B2-07).
 * Strictly whitelisted by monsterId and excluded from Arena matches!
 */
export const V26_ENEMY_STATUS_SOURCES: Readonly<Record<string, V26EnemyStatusSourceSpec>> = {
  mob_lugaru_cat: {
    monsterId: 'mob_lugaru_cat',
    dungeonId: 'gf_mirkwood',
    attackKind: 'melee',
    statusType: 'bleeding',
    durationTicks: 240,
    baseChance: 1.0,
    sourceLabel: '幽暗猫妖·撕裂扑击',
  },
  mob_poison_cat: {
    monsterId: 'mob_poison_cat',
    dungeonId: 'gf_poison_thunderland',
    attackKind: 'melee',
    statusType: 'poison',
    durationTicks: 300,
    baseChance: 1.0,
    sourceLabel: '剧毒荧光猫妖·毒爪扑击',
  },
  elite_frost_keraha: {
    monsterId: 'elite_frost_keraha',
    dungeonId: 'gf_frost_mirkwood',
    attackKind: 'frost_lane',
    statusType: 'freeze',
    durationTicks: 180,
    baseChance: 1.0,
    sourceLabel: '霜庭女巫·寒冰路径',
  },
  mob_tau_guard: {
    monsterId: 'mob_tau_guard',
    dungeonId: 'lorien_deep',
    attackKind: 'heavy_charge',
    statusType: 'stun',
    durationTicks: 150,
    baseChance: 1.0,
    sourceLabel: '牛头护卫兵·重撞冲击',
  },
  mob_stone_golem: {
    monsterId: 'mob_stone_golem',
    dungeonId: 'sky_dragonoid_tower',
    attackKind: 'heavy_charge',
    statusType: 'petrify',
    durationTicks: 180,
    baseChance: 1.0,
    sourceLabel: '黄金石巨人·石化重击',
  },
  boss_lotus_apostle: {
    monsterId: 'boss_lotus_apostle',
    dungeonId: 'beh_second_spine',
    attackKind: 'dominance_wave',
    statusType: 'sleep',
    durationTicks: 240,
    baseChance: 1.0,
    sourceLabel: '潮壳守卫·精神支配波',
  },
  boss_shadow_kage: {
    monsterId: 'boss_shadow_kage',
    dungeonId: 'und_shadow_labyrinth',
    attackKind: 'shadow_strike',
    statusType: 'curse',
    durationTicks: 600,
    baseChance: 1.0,
    sourceLabel: '暗影剑士断影卫·暗月咒击',
  },
};

export function lookupEnemyStatusSourceV26(
  monsterId: string,
  isArenaMatch: boolean
): V26EnemyStatusSourceSpec | null {
  if (isArenaMatch) return null;
  return V26_ENEMY_STATUS_SOURCES[monsterId] ?? null;
}

export function hasActiveStatus(
  statuses: readonly ActiveStatusInstance[],
  type: StatusType
): boolean {
  return statuses.some((s) => s.type === type && s.remainingTicks > 0);
}

/**
 * Freeze all target status flags BEFORE damage calculation and BEFORE any new status
 * from the current hit is written (B1-01 invariant).
 */
export function readPreHitStatusSnapshot(
  statuses: readonly ActiveStatusInstance[],
  brawlerNetVulnActive = false
): PreHitStatusSnapshot {
  let isSleeping = false;
  let isPetrified = false;
  let isBleeding = false;
  let isPoisoned = false;
  let isFrozen = false;
  let isSlowed = false;
  let isBlinded = false;
  let isCursed = false;
  let isImmobilized = false;
  let isStunned = false;
  let isConfused = false;
  // Both combat engines set the timer at the actual net hit; a generic bind has no bonus.
  const hasBrawlerNetVuln = brawlerNetVulnActive;

  for (const s of statuses) {
    if (s.remainingTicks <= 0) continue;
    switch (s.type) {
      case 'sleep':
        isSleeping = true;
        break;
      case 'petrify':
        isPetrified = true;
        break;
      case 'bleeding':
        isBleeding = true;
        break;
      case 'poison':
        isPoisoned = true;
        break;
      case 'freeze':
        isFrozen = true;
        break;
      case 'slow':
        isSlowed = true;
        break;
      case 'blind':
        isBlinded = true;
        break;
      case 'curse':
        isCursed = true;
        break;
      case 'immobilize':
        isImmobilized = true;
        break;
      case 'stun':
        isStunned = true;
        break;
      case 'confusion':
        isConfused = true;
        break;
    }
  }

  return {
    isSleeping,
    isPetrified,
    isBleeding,
    isPoisoned,
    isFrozen,
    isSlowed,
    isBlinded,
    isCursed,
    isImmobilized,
    isStunned,
    isConfused,
    hasBrawlerNetVuln,
  };
}

/**
 * Consume sleep strictly once after a real direct hit connects (B1-01).
 * Never called for invulnerable targets, misses, whiffs, DoT pulses, white hits, or procs.
 */
export function consumeSleepOnDirectHit(statuses: ActiveStatusInstance[]): boolean {
  const idx = statuses.findIndex((s) => s.type === 'sleep');
  if (idx === -1) return false;
  statuses.splice(idx, 1);
  return true;
}

/**
 * Compute scalable action duration under Slow (0.65x speed -> ceil(base / 0.65)).
 * Fixed-mode skills, invulnerability windows, and already-emitted telegraphs are unaffected.
 */
export function applySlowToScalableTicks(baseTicks: number, isSlowed: boolean): number {
  if (!isSlowed) return baseTicks;
  return Math.max(1, Math.ceil(baseTicks / SLOW_SPEED_MULTIPLIER));
}

/**
 * Blind hit-rate gate rolled strictly BEFORE crit and status rolls (B2-07).
 * - Non-blinded attackers consume ZERO PRNG and always connect.
 * - Blinded attackers lose 25 percentage points hit rate (75% hit chance).
 */
export function rollBlindHitCheck(isAttackerBlinded: boolean, rng?: SeededPRNG): boolean {
  if (!isAttackerBlinded) return true;
  if (!rng) return true;
  return rng.chance(1 - BLIND_HIT_RATE_PENALTY_PCT / 100);
}

/**
 * Shared Curse & VIT/SPR defense projection adapter (B2-07 & B2-15).
 * Recalculated per tick from raw/base values — never mutates saved stats!
 * - Cursed entity: STR/INT/VIT/SPR ×0.8 -> scales main stats & defense/atk by 0.8.
 * - Tactical Lord +600 VIT/SPR projects +1% direct physical/magical reduction per 100 pts (before Curse ×0.8).
 */
export function projectStatsWithCurseAndAura(params: {
  baseStr: number;
  baseInt: number;
  auraMainStatBonus?: number;
  baseDefense?: number;
  auraVitSprBonus?: number;
  isCursed: boolean;
}): {
  str: number;
  int: number;
  defense: number;
  vitSprDefenseReductionPct: number;
} {
  const rawStr = params.baseStr + (params.auraMainStatBonus ?? 0);
  const rawInt = params.baseInt + (params.auraMainStatBonus ?? 0);
  const rawDef = params.baseDefense ?? 0;
  const rawVitSpr = params.auraVitSprBonus ?? 0;
  const curseMult = params.isCursed ? CURSE_STAT_MULTIPLIER : 1.0;
  return {
    str: Math.floor(rawStr * curseMult),
    int: Math.floor(rawInt * curseMult),
    defense: Math.floor(rawDef * curseMult),
    // 1% per 100 VIT/SPR points, scaled by Curse ×0.8 (or -20% effective defense mitigation when cursed)
    vitSprDefenseReductionPct: (rawVitSpr / 100) * curseMult,
  };
}

/**
 * Apply status to an enemy under v26 rules:
 * - Uncontrollable/anchored non-groggy bosses convert hard-CC AND immobilize into +20 toughness shred (0 CC instance).
 * - Preserves existing freeze/burn shatter math & machine bleed/poison translations.
 */
export function applyEnemyStatusV26(
  statuses: ActiveStatusInstance[],
  params: {
    type: StatusType;
    baseChance: number;
    statusLevel: number;
    targetLevel: number;
    targetStatusResist: number;
    targetRace: RaceTag;
    targetAnchored: boolean;
    targetIsGroggy: boolean;
    basePower: number;
    durationTicks?: number;
    indepAtk: number;
    mainStat: number;
    sourceLabel?: string;
    currentTick: number;
    skipEmbeddedShatter?: boolean;
    targetFacing?: Facing;
    targetActionState?: ActionState;
    freezeBreakThreshold?: number;
    maxPoisonInstances?: number;
  },
  rng?: SeededPRNG
): StatusApplyResult {
  // v26: Anchored uncontrollable boss converts immobilize -> +20 toughness shred (0 immobilize instance)
  if (params.type === 'immobilize' && params.targetAnchored && !params.targetIsGroggy) {
    const lvFactor = Math.max(0, 1 + (params.statusLevel - params.targetLevel) / 50);
    const resFactor = Math.max(0, 1 - params.targetStatusResist / 100);
    const finalChance = Math.max(0, Math.min(1, params.baseChance * lvFactor * resFactor));
    const ok = rng ? rng.chance(finalChance) : finalChance >= 0.5;
    if (!ok) {
      return {
        applied: false,
        displayName: '',
        translatedForMachine: false,
        shatterDamage: 0,
        toughnessChipFromControl: 0,
      };
    }
    return {
      applied: true,
      displayName: '免控转削韧',
      translatedForMachine: false,
      shatterDamage: 0,
      toughnessChipFromControl: BOSS_UNCONTROLLABLE_SHRED,
      convertedToToughnessChip: true,
    };
  }

  const res = applyStatusEffect(statuses, params, rng);
  if (res.applied && res.shatterDamage <= 0) {
    const targetInst = [...statuses].reverse().find((s) => s.type === params.type);
    if (targetInst) {
      if (params.sourceLabel) targetInst.sourceLabel = params.sourceLabel;
      targetInst.inflictedTick = params.currentTick;
    }
  }
  return res;
}

export interface PlayerStatusApplyOutcome {
  applied: boolean;
  blockedReason?: 'invuln' | 'cc_immunity' | 'cleanse_immunity' | 'resisted';
  shatterDamage: number;
  displayName: string;
  appliedTickDamage?: number;
  appliedDurationTicks?: number;
}

/**
 * Bidirectional player status application (B2-07 & B2-09):
 * - Invulnerable, cleanse immunity, or same-type hard-CC immunity skips RNG roll completely.
 * - Caps hard-CC (freeze/stun/petrify/sleep) to 45 ticks on player.
 * - DoT tick damage defaults to max(1, floor(hitDamage * 0.05)).
 * - Handles bidirectional freeze <-> burn shatter on player too.
 */
export function applyStatusToPlayerV26(
  statuses: ActiveStatusInstance[],
  ccImmunityUntil: Partial<Record<StatusType, number>>,
  params: {
    type: StatusType;
    baseChance: number;
    sourceLevel: number;
    playerLevel: number;
    playerStatusResist: number;
    playerInvuln: boolean;
    hitDamage: number;
    durationTicks: number;
    sourceLabel: string;
    currentTick: number;
    skipEmbeddedShatter?: boolean;
    cleanseImmunityUntil?: number;
    targetFacing?: Facing;
    targetActionState?: ActionState;
    freezeBreakThreshold?: number;
    maxPoisonInstances?: number;
  },
  rng?: SeededPRNG
): PlayerStatusApplyOutcome {
  if (params.playerInvuln) {
    return { applied: false, blockedReason: 'invuln', shatterDamage: 0, displayName: '' };
  }
  if (params.cleanseImmunityUntil !== undefined && params.cleanseImmunityUntil > params.currentTick) {
    return { applied: false, blockedReason: 'cleanse_immunity', shatterDamage: 0, displayName: '' };
  }
  if (HARD_CC_STATUSES.has(params.type) && (ccImmunityUntil[params.type] ?? 0) > params.currentTick) {
    return { applied: false, blockedReason: 'cc_immunity', shatterDamage: 0, displayName: '' };
  }

  const lvFactor = Math.max(0, 1 + (params.sourceLevel - params.playerLevel) / 50);
  const resFactor = Math.max(0, 1 - params.playerStatusResist / 100);
  const finalChance = Math.max(0, Math.min(1, params.baseChance * lvFactor * resFactor));
  if (finalChance <= 0) {
    return { applied: false, blockedReason: 'resisted', shatterDamage: 0, displayName: '' };
  }
  const rolled = rng ? rng.chance(finalChance) : finalChance >= 0.5;
  if (!rolled) {
    return { applied: false, blockedReason: 'resisted', shatterDamage: 0, displayName: '' };
  }

  const effectiveDuration = HARD_CC_STATUSES.has(params.type)
    ? Math.min(params.durationTicks, PLAYER_HARD_CC_MAX_TICKS)
    : params.type === 'confusion'
      ? Math.min(params.durationTicks, CONFUSION_PLAYER_DURATION_TICKS_V34)
      : params.durationTicks;
  const dotTickDamage = Math.max(1, Math.floor(params.hitDamage * 0.05));
  const displayName = STATUS_DISPLAY_NAMES_CN[params.type];

  // Bidirectional Freeze <-> Burn shatter on player (bypassed in V34 when skipEmbeddedShatter is set)
  if (!params.skipEmbeddedShatter && params.type === 'burn') {
    const freezeIdx = statuses.findIndex((s) => s.type === 'freeze');
    if (freezeIdx !== -1) {
      statuses.splice(freezeIdx, 1);
      ccImmunityUntil.freeze = params.currentTick + PLAYER_CC_IMMUNITY_TICKS;
      const pulses = Math.max(1, Math.ceil(effectiveDuration / 30));
      return {
        applied: true,
        shatterDamage: Math.floor(dotTickDamage * pulses * 1.25),
        displayName: '破冰融化',
      };
    }
  } else if (!params.skipEmbeddedShatter && params.type === 'freeze') {
    const burnIdx = statuses.findIndex((s) => s.type === 'burn');
    if (burnIdx !== -1) {
      const existingBurn = statuses[burnIdx]!;
      const pulses = Math.max(1, Math.ceil(existingBurn.remainingTicks / 30));
      statuses.splice(burnIdx, 1);
      return {
        applied: true,
        shatterDamage: Math.floor(existingBurn.damagePerTick * pulses * 1.25),
        displayName: '破冰融化',
      };
    }
  }

  // Bleeding stacks up to 10x
  if (params.type === 'bleeding') {
    const ex = statuses.find((s) => s.type === 'bleeding');
    if (ex) {
      ex.stacks = Math.min(10, ex.stacks + 1);
      ex.remainingTicks = effectiveDuration;
      ex.damagePerTick = Math.max(ex.damagePerTick, dotTickDamage);
      ex.sourceLabel = params.sourceLabel;
      ex.inflictedTick = params.currentTick;
      return {
        applied: true,
        shatterDamage: 0,
        displayName,
        appliedTickDamage: dotTickDamage,
        appliedDurationTicks: effectiveDuration,
      };
    }
  }

  // Poison allows independent instances; all other statuses refresh in place
  if (params.type !== 'poison') {
    const ex = statuses.find((s) => s.type === params.type);
    if (ex) {
      ex.remainingTicks = Math.max(ex.remainingTicks, effectiveDuration);
      if (params.type === 'electrocution') {
        ex.remainingTriggers = 20;
        ex.damagePerTick = Math.max(ex.damagePerTick, dotTickDamage);
      } else if (params.type === 'burn') {
        ex.damagePerTick = Math.max(ex.damagePerTick, dotTickDamage);
      }
      ex.sourceLabel = params.sourceLabel;
      ex.inflictedTick = params.currentTick;
      return {
        applied: true,
        shatterDamage: 0,
        displayName,
        appliedTickDamage: dotTickDamage,
        appliedDurationTicks: effectiveDuration,
      };
    }
  }

  const captureFrozenPose =
    (params.type === 'freeze' || params.type === 'petrify') &&
    (params.targetFacing !== undefined || params.targetActionState !== undefined);

  const nextInst: ActiveStatusInstance = {
    type: params.type,
    displayName,
    remainingTicks: effectiveDuration,
    tickTimer: 30,
    stacks: 1,
    damagePerTick:
      params.type === 'bleeding' || params.type === 'poison' || params.type === 'burn' || params.type === 'electrocution'
        ? dotTickDamage
        : 0,
    remainingTriggers: params.type === 'electrocution' ? 20 : 0,
    sourceElem:
      params.type === 'burn'
        ? 'fire'
        : params.type === 'freeze'
          ? 'ice'
          : params.type === 'electrocution'
            ? 'light'
            : params.type === 'curse' || params.type === 'blind'
              ? 'dark'
              : null,
    sourceLabel: params.sourceLabel,
    inflictedTick: params.currentTick,
    ...(captureFrozenPose
      ? {
          frozenAtTick: params.currentTick,
          frozenFacing: params.targetFacing,
          frozenSourceState: params.targetActionState,
          ...(params.type === 'freeze'
            ? {
                freezeHitCount: 0,
                freezeBreakThreshold: params.freezeBreakThreshold ?? FREEZE_BREAK_HIT_THRESHOLD_V34,
              }
            : {}),
        }
      : {}),
  };

  if (params.type === 'poison' && params.maxPoisonInstances !== undefined) {
    insertPoisonInstanceWithCapV34(statuses, nextInst, params.maxPoisonInstances);
  } else {
    statuses.push(nextInst);
  }

  return {
    applied: true,
    shatterDamage: 0,
    displayName,
    appliedTickDamage: dotTickDamage,
    appliedDurationTicks: effectiveDuration,
  };
}

/**
 * Reduce player Stun remainingTicks by 3 per fresh directional edge (no hold-repeat!).
 * Grants 120-tick stun immunity immediately if stun finishes.
 */
export function applyPlayerStunDirectionalRecovery(
  statuses: ActiveStatusInstance[],
  ccImmunityUntil: Partial<Record<StatusType, number>>,
  newDirectionalEdgesCount: number,
  currentTick: number
): boolean {
  if (newDirectionalEdgesCount <= 0) return false;
  const idx = statuses.findIndex((s) => s.type === 'stun' && s.remainingTicks > 0);
  if (idx === -1) return false;
  statuses[idx]!.remainingTicks -= newDirectionalEdgesCount * PLAYER_STUN_DIR_RECOVERY_TICKS;
  if (statuses[idx]!.remainingTicks <= 0) {
    statuses.splice(idx, 1);
    ccImmunityUntil.stun = currentTick + PLAYER_CC_IMMUNITY_TICKS;
    return true;
  }
  return false;
}

/**
 * Collect eligible same-faction freeze-burn shatter splash targets within <= 120px (B2-07).
 * Strictly excludes the center victim, dead targets, and invulnerable targets.
 */
export function collectShatterSplashVictims<
  T extends { uid: number; x: number; y: number; hp: number; invulnTicks: number }
>(
  center: { uid: number; x: number; y: number },
  sameFactionTargets: readonly T[],
  radiusPx = SHATTER_SPLASH_RADIUS_PX
): T[] {
  const victims: T[] = [];
  for (const t of sameFactionTargets) {
    if (t.uid === center.uid) continue;
    if (t.hp <= 0 || t.invulnTicks > 0) continue;
    if (Math.hypot(t.x - center.x, t.y - center.y) <= radiusPx) {
      victims.push(t);
    }
  }
  return victims;
}

// =============================================================================
// V34 Shared Helpers (WS-A A-4 / A-5 / A-7, designed as direct WS-D extensions)
// =============================================================================

export interface HitStatusRequestV34 {
  type: StatusType;
  chance: number;
  basePower: number;
  durationTicks?: number;
}

export interface CollectHitStatusRequestsInputV34 {
  skillId: string;
  hitIndex: number;
  hitStatusInflict: SkillHitEvent['statusInflict'];
  weaponId?: string | null;
  weaponModifiers?: WeaponModifiers | null;
  glacierFractureTriggered: boolean;
  castTick: number;
  targetUid: number;
  castStatusOnceTargets: Set<string>;
}

export interface CollectHitStatusRequestsResultV34 {
  requests: HitStatusRequestV34[];
  triggeredBrawlerNetVuln: boolean;
}

const GLACIER_WEAPON_IDS: ReadonlySet<string> = new Set([
  'unique_wpn_glacier_55',
  'm2_wpn_glacier_zanbato_50',
]);

/**
 * V34 (A-4): Unified weapon + skill status request collector shared by CombatSimulation and
 * DungeonRunEngine. Fixed deterministic order without double-rolling Glacier Zanbato:
 * 1. Skill hit.statusInflict (if chance > 0)
 * 2. Weapon bleedProcChance (if > 0)
 * 3. Weapon stunProcChance (if > 0)
 * 4. Weapon freeze: Glacier exclusive (only when glacierFractureTriggered -> 100%, 150t) else freezeProcChance (if > 0)
 * 5. Weapon electrocuteProcChance (if > 0)
 * 6. V26_SKILL_STATUS_ADDITIONS (firstHitOnly + per-cast/per-target dedup)
 */
export function collectHitStatusRequestsV34(
  input: CollectHitStatusRequestsInputV34
): CollectHitStatusRequestsResultV34 {
  const requests: HitStatusRequestV34[] = [];
  let triggeredBrawlerNetVuln = false;

  if (input.hitStatusInflict && input.hitStatusInflict.chance > 0) {
    requests.push({
      type: input.hitStatusInflict.type,
      chance: input.hitStatusInflict.chance,
      basePower: input.hitStatusInflict.basePower,
      ...(input.hitStatusInflict.durationTicks !== undefined
        ? { durationTicks: input.hitStatusInflict.durationTicks }
        : {}),
    });
  }

  const mods = input.weaponModifiers;
  if (mods?.bleedProcChance && mods.bleedProcChance > 0) {
    requests.push({
      type: 'bleeding',
      chance: mods.bleedProcChance,
      basePower: 1600,
    });
  }
  if (mods?.stunProcChance && mods.stunProcChance > 0) {
    requests.push({
      type: 'stun',
      chance: mods.stunProcChance,
      basePower: 0,
    });
  }

  const isGlacier = Boolean(input.weaponId && GLACIER_WEAPON_IDS.has(input.weaponId));
  if (isGlacier) {
    if (input.glacierFractureTriggered) {
      requests.push({
        type: 'freeze',
        chance: 1,
        basePower: 0,
        durationTicks: 150,
      });
    }
  } else if (mods?.freezeProcChance && mods.freezeProcChance > 0) {
    requests.push({
      type: 'freeze',
      chance: mods.freezeProcChance,
      basePower: 0,
    });
  }

  if (mods?.electrocuteProcChance && mods.electrocuteProcChance > 0) {
    requests.push({
      type: 'electrocution',
      chance: mods.electrocuteProcChance,
      basePower: 1200,
    });
  }

  const additions = V26_SKILL_STATUS_ADDITIONS[input.skillId];
  if (additions) {
    for (const add of additions) {
      if (add.firstHitOnly && input.hitIndex > 0) continue;
      if (add.oncePerCastTarget) {
        const key = `${input.castTick}:${input.skillId}:${add.type}:${input.targetUid}`;
        if (input.castStatusOnceTargets.has(key)) continue;
        input.castStatusOnceTargets.add(key);
      }
      if (add.brawlerNetVuln) {
        triggeredBrawlerNetVuln = true;
      }
      if (add.chance > 0) {
        requests.push({
          type: add.type,
          chance: add.chance,
          basePower: add.basePower,
          durationTicks: add.durationTicks,
        });
      }
    }
  }

  return { requests, triggeredBrawlerNetVuln };
}

export const HEAVY_SHATTER_POISE_THRESHOLD_V34 = 12;
export const HEAVY_SHATTER_HITSTUN_TICKS_V34 = 14;
export const HEAVY_SHATTER_TOUGHNESS_SHRED_V34 = 8;
export const FIRE_MELT_TOUGHNESS_SHRED_V34 = 10;

export const STATUS_TO_ELEMENT_RESIST_MAP_V34: Readonly<Partial<Record<StatusType, ElementType>>> = {
  freeze: 'ice',
  burn: 'fire',
  electrocution: 'light',
  curse: 'dark',
  blind: 'dark',
};

/** D0 #5: Returns true when target has an active freeze or petrify lock. */
export function isTargetFrozenOrPetrified(statuses: readonly ActiveStatusInstance[]): boolean {
  return statuses.some((s) => s.remainingTicks > 0 && (s.type === 'freeze' || s.type === 'petrify'));
}

/**
 * D0 #5: Capture freeze/petrify pose metadata strictly on first infliction.
 * Refreshing an already-active instance NEVER resamples pose or resets hit count.
 */
export function captureFrozenPoseOnApplyV34(
  inst: ActiveStatusInstance,
  currentTick: number,
  facing: Facing,
  sourceState: ActionState,
  breakThreshold = FREEZE_BREAK_HIT_THRESHOLD_V34
): void {
  if (inst.type !== 'freeze' && inst.type !== 'petrify') return;
  if (inst.frozenAtTick !== undefined) return;
  inst.frozenAtTick = currentTick;
  inst.frozenFacing = facing;
  inst.frozenSourceState = sourceState;
  if (inst.type === 'freeze') {
    inst.freezeHitCount = inst.freezeHitCount ?? 0;
    inst.freezeBreakThreshold = inst.freezeBreakThreshold ?? breakThreshold;
  }
}

/**
 * D0/D1: Increment cumulative primary-hit counter on an active freeze instance (by `delta`, default 1).
 * Never double-counts heavy poise strikes (>= 12 breaks immediately without calling this).
 */
export function incrementFreezeHitCountV34(
  statuses: ActiveStatusInstance[],
  delta = 1
): { hitCount: number; threshold: number; reached: boolean } {
  const inst = statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0);
  if (!inst) {
    return { hitCount: 0, threshold: FREEZE_BREAK_HIT_THRESHOLD_V34, reached: false };
  }
  const threshold = inst.freezeBreakThreshold ?? FREEZE_BREAK_HIT_THRESHOLD_V34;
  inst.freezeHitCount = (inst.freezeHitCount ?? 0) + Math.max(0, delta);
  return {
    hitCount: inst.freezeHitCount,
    threshold,
    reached: inst.freezeHitCount >= threshold,
  };
}

export interface EnemyStatusResistTargetV34 {
  readonly tier?: 'normal' | 'elite' | 'apc' | 'boss';
  readonly statusResist?: number;
  readonly statusResistByType?: Partial<Record<StatusType, number>>;
  readonly elemResist?: Partial<Record<ElementType, number>>;
}

/**
 * V34 (WS-D D2) / V35 (WS-D P2): Derive static per-type monster status resistance before runtime modifiers.
 * - Explicit `statusResistByType[type]` (including 0) is authoritative final static resist.
 * - Otherwise `statusResist ?? (boss: 25 / elite: 10 / normal: 0)` + clamped element resist `[-25, 45]`
 *   for mapped statuses (freeze->ice, burn->fire, electrocution->light, curse/blind->dark).
 * - Verified: elite_frost_keraha (ice 50) -> 10 + 45 = 55; boss_skasa_dragon (ice 45) -> 25 + 45 = 70.
 * - Under `weaponRules >= 35`, active `curse` on `targetStatuses` reduces status resistance by 15 (`CURSE_STATUS_RESIST_SHRED_V35`).
 */
export function deriveMonsterStatusResistV34(
  target: EnemyStatusResistTargetV34,
  type: StatusType,
  targetStatuses?: readonly Pick<ActiveStatusInstance, 'type' | 'remainingTicks'>[] | null,
  weaponRules?: WeaponRules
): number {
  const curseShred =
    weaponRules !== undefined
      ? getCurseResistShredV35(targetStatuses, weaponRules).statusResistShred
      : 0;
  const explicitByType = target.statusResistByType?.[type];
  if (explicitByType !== undefined) {
    return explicitByType - curseShred;
  }
  const tierBase = target.tier === 'boss' ? 25 : target.tier === 'elite' ? 10 : 0;
  const baseStatic = target.statusResist !== undefined ? target.statusResist : tierBase;
  const elemKey = STATUS_TO_ELEMENT_RESIST_MAP_V34[type];
  if (!elemKey) return baseStatic - curseShred;
  const rawElem = target.elemResist?.[elemKey] ?? 0;
  const clampedElem = Math.max(-25, Math.min(45, rawElem));
  return baseStatic + clampedElem - curseShred;
}

/**
 * V34 (A-4 / D2) / V35 (WS-D P2): Unified per-type enemy status resistance entry point used identically by
 * main hits, meteors, and derived profession callbacks across both single-player engines.
 */
export function resolveEnemyStatusResistV34(
  target: EnemyStatusResistTargetV34,
  type: StatusType,
  techniqueModifier = 0,
  targetStatuses?: readonly Pick<ActiveStatusInstance, 'type' | 'remainingTicks'>[] | null,
  weaponRules?: WeaponRules
): number {
  return (
    deriveMonsterStatusResistV34(target, type, targetStatuses, weaponRules) +
    techniqueModifier
  );
}

// =============================================================================
// V34 (WS-D D2): 4-Stage Control Diminishing Returns (DR) & Anchored Boss Gate
// =============================================================================

export const CC_DIMINISH_WINDOW_TICKS_V34 = 720; // 12.0s
export const CC_DIMINISH_MULTIPLIERS_V34: readonly [number, number, number, number] = [1.0, 0.5, 0.25, 0];

export const DIMINISHING_CC_STATUSES_V34: ReadonlySet<StatusType> = new Set<StatusType>([
  'freeze',
  'stun',
  'petrify',
  'sleep',
  'immobilize',
]);

export type CcDiminishStageV34 = 0 | 1 | 2 | 3;

export interface CcDiminishEntryV34 {
  stage: CcDiminishStageV34;
  resetTick: number;
}

export type CcDiminishMapV34 = Partial<Record<StatusType, CcDiminishEntryV34>>;

/** Prune all expired DR windows (`currentTick >= resetTick`) before evaluating or hashing. */
export function pruneExpiredCcDiminishV34(map: CcDiminishMapV34, currentTick: number): void {
  for (const k of Object.keys(map) as StatusType[]) {
    const entry = map[k];
    if (!entry || currentTick >= entry.resetTick) {
      delete map[k];
    }
  }
}

/** Read effective DR stage in [0..3], resetting expired entries first (719 in-window, 720 reset). */
export function getEffectiveCcDiminishStageV34(
  map: CcDiminishMapV34 | undefined,
  type: StatusType,
  currentTick: number
): CcDiminishStageV34 {
  if (!map || !DIMINISHING_CC_STATUSES_V34.has(type)) return 0;
  const entry = map[type];
  if (!entry) return 0;
  if (currentTick >= entry.resetTick) {
    delete map[type];
    return 0;
  }
  return entry.stage;
}

/** Returns true when target is DR-immune (stage 3) for `type` at `currentTick`. */
export function isCcDiminishImmuneV34(
  map: CcDiminishMapV34 | undefined,
  type: StatusType,
  currentTick: number
): boolean {
  return getEffectiveCcDiminishStageV34(map, type, currentTick) >= 3;
}

/** Scale CC duration by DR stage (`×1 / ×0.5 / ×0.25 / ×0`); positive results floor to at least 1 tick. */
export function scaleDurationByCcDiminishV34(
  baseDurationTicks: number,
  stage: CcDiminishStageV34
): number {
  const mult = CC_DIMINISH_MULTIPLIERS_V34[stage];
  if (mult <= 0 || baseDurationTicks <= 0) return 0;
  return Math.max(1, Math.floor(baseDurationTicks * mult));
}

/**
 * Advance DR stage ONLY after a CC status actually takes effect.
 * First success opens a fixed 720t window; subsequent hits advance stage without extending `resetTick`.
 */
export function advanceCcDiminishOnApplyV34(
  map: CcDiminishMapV34 | undefined,
  type: StatusType,
  currentTick: number
): CcDiminishEntryV34 | null {
  if (!map || !DIMINISHING_CC_STATUSES_V34.has(type)) return null;
  const existing = map[type];
  if (!existing || currentTick >= existing.resetTick) {
    const created: CcDiminishEntryV34 = {
      stage: 1,
      resetTick: currentTick + CC_DIMINISH_WINDOW_TICKS_V34,
    };
    map[type] = created;
    return created;
  }
  existing.stage = Math.min(3, existing.stage + 1) as CcDiminishStageV34;
  return existing;
}

export interface ApplyEnemyStatusV34Params {
  type: StatusType;
  baseChance: number;
  statusLevel: number;
  targetLevel: number;
  targetStatusResist: number;
  targetRace: RaceTag;
  targetAnchored: boolean;
  targetToughnessPhase: ToughnessPhase;
  targetInvuln?: boolean;
  basePower: number;
  durationTicks?: number;
  indepAtk: number;
  mainStat: number;
  sourceLabel?: string;
  currentTick: number;
  targetFacing?: Facing;
  targetActionState?: ActionState;
  freezeBreakThreshold?: number;
  ccDiminish?: CcDiminishMapV34;
  bossBuildup?: BossStatusBuildupStateV34;
  /** True when this hit's toughness chip (including hard-CC shred) breaks toughness into groggy. */
  wouldBreakToughness?: boolean;
  maxPoisonInstances?: number;
}

export interface ApplyEnemyStatusV34Result extends StatusApplyResult {
  blockedReason?: 'invuln' | 'refill_lock' | 'cc_diminish_immune' | 'zero_chance' | 'resisted';
  buildupMeter?: number;
  buildupTriggered?: boolean;
  breakSupersededBuildup?: boolean;
  refuseLaunch?: boolean;
  diminishStageApplied?: CcDiminishStageV34;
}

/**
 * V34 (WS-D D2): Complete enemy status applicator integrating:
 * - Zero-PRNG early exits on invuln, anchored `refill_lock`, DR stage-3 immunity, and proc <= 0.
 * - Non-anchored & non-anchored super-armor enemies: direct hard-CC subject to 4-stage DR.
 * - Anchored Bosses:
 *   * `active` immobilize -> single +20 toughness shred (no double deduct, no buildup, no DR).
 *   * `active` hard-CC -> +20 toughness shred + buildup (+40, -4/60t, >=100 clears slot & grants <=75t
 *     launch-refusing control, advancing DR ONLY when threshold fires; same-hit groggy break takes priority).
 *   * `refill_lock` hard-CC/immobilize -> blocked, 0 buildup, 0 PRNG, never refreshes groggy.
 *   * `groggy` hard-CC -> direct control capped at <= 90t (scaled by DR), never extends groggy.
 * - Poison capped at 10 instances (evicting shortest remaining -> earliest inflicted -> stable FIFO).
 * - Embedded burn+freeze shatter bypassed (`skipEmbeddedShatter: true`) for single `resolveFreezeShatterV34`.
 */
export function applyEnemyStatusV34(
  statuses: ActiveStatusInstance[],
  params: ApplyEnemyStatusV34Params,
  rng?: SeededPRNG
): ApplyEnemyStatusV34Result {
  const isHardCc = isHardControlStatus(params.type);
  const isDiminishingCc = DIMINISHING_CC_STATUSES_V34.has(params.type);

  // Always prune expired DR windows at exact resetTick boundary first
  if (params.ccDiminish) {
    pruneExpiredCcDiminishV34(params.ccDiminish, params.currentTick);
  }

  // 1. Invulnerable early exit (0 PRNG)
  if (params.targetInvuln) {
    return {
      applied: false,
      blockedReason: 'invuln',
      displayName: '',
      translatedForMachine: false,
      shatterDamage: 0,
      toughnessChipFromControl: 0,
    };
  }

  // 2. Anchored boss in refill_lock blocks hard-CC & immobilize cleanly with 0 buildup & 0 PRNG
  if (
    params.targetAnchored &&
    params.targetToughnessPhase === 'refill_lock' &&
    (isHardCc || params.type === 'immobilize')
  ) {
    return {
      applied: false,
      blockedReason: 'refill_lock',
      displayName: '',
      translatedForMachine: false,
      shatterDamage: 0,
      toughnessChipFromControl: 0,
    };
  }

  // 3. DR stage 3 immune early exit (0 PRNG)
  const drStage = isDiminishingCc
    ? getEffectiveCcDiminishStageV34(params.ccDiminish, params.type, params.currentTick)
    : 0;
  if (isDiminishingCc && drStage >= 3) {
    return {
      applied: false,
      blockedReason: 'cc_diminish_immune',
      displayName: '',
      translatedForMachine: false,
      shatterDamage: 0,
      toughnessChipFromControl: 0,
    };
  }

  // 4. Proc chance <= 0 early exit (0 PRNG)
  const proc = computeStatusProcChance(
    params.baseChance,
    params.statusLevel,
    params.targetLevel,
    params.targetStatusResist
  );
  if (proc <= 0) {
    return {
      applied: false,
      blockedReason: 'zero_chance',
      displayName: STATUS_DISPLAY_NAMES[params.type],
      translatedForMachine: false,
      shatterDamage: 0,
      toughnessChipFromControl: 0,
    };
  }

  // 5. Single authoritative combat PRNG roll (failure NEVER refreshes DR!)
  const rolled = rng ? rng.chance(proc) : proc >= 1;
  if (!rolled) {
    return {
      applied: false,
      blockedReason: 'resisted',
      displayName: STATUS_DISPLAY_NAMES[params.type],
      translatedForMachine: false,
      shatterDamage: 0,
      toughnessChipFromControl: 0,
    };
  }

  const rawDuration = params.durationTicks ?? STATUS_DEFAULT_DURATION_TICKS[params.type];
  const poisonCap = params.maxPoisonInstances ?? MAX_POISON_INSTANCES_V34;

  // 6. Anchored boss immobilize in `active`: single +20 toughness shred, 0 immobilize instance, 0 buildup, 0 DR
  if (params.targetAnchored && params.targetToughnessPhase === 'active' && params.type === 'immobilize') {
    return {
      applied: true,
      displayName: '免控转削韧',
      translatedForMachine: false,
      shatterDamage: 0,
      toughnessChipFromControl: BOSS_UNCONTROLLABLE_SHRED,
      convertedToToughnessChip: true,
    };
  }

  // 7. Anchored boss hard-CC (`active` buildup or `groggy` capped direct control)
  if (params.targetAnchored && isHardCc) {
    const buildupOut = accumulateBossStatusBuildupV34(
      params.bossBuildup,
      params.targetToughnessPhase,
      params.type,
      ANCHORED_BOSS_BUILDUP_GAIN_V34,
      Boolean(params.wouldBreakToughness)
    );

    if (params.targetToughnessPhase === 'active') {
      if (!buildupOut.triggeredControl) {
        // Meter < 100 OR same-hit groggy break superseded full meter: +20 shred only, NO CC, NO DR!
        return {
          applied: true,
          displayName: '免控转削韧',
          translatedForMachine: false,
          shatterDamage: 0,
          toughnessChipFromControl: BOSS_UNCONTROLLABLE_SHRED,
          convertedToToughnessChip: true,
          buildupMeter: buildupOut.nextMeter,
          buildupTriggered: false,
          breakSupersededBuildup: buildupOut.breakSupersededBuildup,
          refuseLaunch: true,
        };
      }

      // Meter reached 100 without breaking toughness -> apply <= 75t DR-scaled control, refuse launch, advance DR!
      const capped = Math.min(rawDuration, buildupOut.capDurationTicks);
      const effDur = scaleDurationByCcDiminishV34(capped, drStage);
      const inner = applyStatusEffect(statuses, {
        type: params.type,
        baseChance: 1,
        statusLevel: params.statusLevel,
        targetLevel: params.statusLevel,
        targetStatusResist: 0,
        targetRace: params.targetRace,
        targetAnchored: false,
        targetIsGroggy: false,
        basePower: params.basePower,
        durationTicks: effDur,
        indepAtk: params.indepAtk,
        mainStat: params.mainStat,
        skipEmbeddedShatter: true,
        currentTick: params.currentTick,
        sourceLabel: params.sourceLabel,
        targetFacing: params.targetFacing,
        targetActionState: params.targetActionState,
        freezeBreakThreshold: params.freezeBreakThreshold,
        maxPoisonInstances: poisonCap,
      });
      advanceCcDiminishOnApplyV34(params.ccDiminish, params.type, params.currentTick);
      return {
        ...inner,
        toughnessChipFromControl: BOSS_UNCONTROLLABLE_SHRED,
        convertedToToughnessChip: false,
        buildupMeter: 0,
        buildupTriggered: true,
        breakSupersededBuildup: false,
        refuseLaunch: true,
        diminishStageApplied: drStage,
      };
    }

    // phase === 'groggy': direct control capped at 90t, scaled by DR, 0 toughness chip, does NOT extend groggy!
    const capped = Math.min(rawDuration, buildupOut.capDurationTicks);
    const effDur = scaleDurationByCcDiminishV34(capped, drStage);
    const inner = applyStatusEffect(statuses, {
      type: params.type,
      baseChance: 1,
      statusLevel: params.statusLevel,
      targetLevel: params.statusLevel,
      targetStatusResist: 0,
      targetRace: params.targetRace,
      targetAnchored: false,
      targetIsGroggy: true,
      basePower: params.basePower,
      durationTicks: effDur,
      indepAtk: params.indepAtk,
      mainStat: params.mainStat,
      skipEmbeddedShatter: true,
      currentTick: params.currentTick,
      sourceLabel: params.sourceLabel,
      targetFacing: params.targetFacing,
      targetActionState: params.targetActionState,
      freezeBreakThreshold: params.freezeBreakThreshold,
      maxPoisonInstances: poisonCap,
    });
    advanceCcDiminishOnApplyV34(params.ccDiminish, params.type, params.currentTick);
    return {
      ...inner,
      toughnessChipFromControl: 0,
      convertedToToughnessChip: false,
      refuseLaunch: true,
      diminishStageApplied: drStage,
    };
  }

  // 8. Non-anchored enemies (incl. non-anchored super-armor) & all non-CC statuses (DoT/debuff)
  const effectiveDuration = isDiminishingCc
    ? scaleDurationByCcDiminishV34(rawDuration, drStage)
    : rawDuration;

  const inner = applyStatusEffect(statuses, {
    type: params.type,
    baseChance: 1,
    statusLevel: params.statusLevel,
    targetLevel: params.statusLevel,
    targetStatusResist: 0,
    targetRace: params.targetRace,
    targetAnchored: false,
    targetIsGroggy: params.targetToughnessPhase === 'groggy',
    basePower: params.basePower,
    durationTicks: effectiveDuration,
    indepAtk: params.indepAtk,
    mainStat: params.mainStat,
    skipEmbeddedShatter: true,
    currentTick: params.currentTick,
    sourceLabel: params.sourceLabel,
    targetFacing: params.targetFacing,
    targetActionState: params.targetActionState,
    freezeBreakThreshold: params.freezeBreakThreshold,
    maxPoisonInstances: poisonCap,
  });

  if (isDiminishingCc && inner.applied) {
    advanceCcDiminishOnApplyV34(params.ccDiminish, params.type, params.currentTick);
  }

  return {
    ...inner,
    ...(isDiminishingCc ? { diminishStageApplied: drStage } : {}),
  };
}

export type FreezeShatterKindV34 = 'none' | 'ice_fire_melt' | 'fire_melt' | 'heavy_shatter';

export interface AppliedStatusOutcomeV34 {
  type: StatusType;
  applied: boolean;
  convertedToToughnessChip?: boolean;
  tickDamage?: number;
  durationTicks?: number;
}

export interface PreHitBurnSnapshotV34 {
  damagePerTick: number;
  remainingTicks: number;
}

export function snapshotActiveBurnV34(
  statuses: readonly ActiveStatusInstance[]
): PreHitBurnSnapshotV34 | null {
  const burn = statuses.find((s) => s.type === 'burn' && s.remainingTicks > 0);
  if (!burn) return null;
  return { damagePerTick: burn.damagePerTick, remainingTicks: burn.remainingTicks };
}

export interface ResolveFreezeShatterV34Params {
  preHitFrozen: boolean;
  preHitBurn: PreHitBurnSnapshotV34 | null;
  statuses: ActiveStatusInstance[];
  appliedOutcomes: readonly AppliedStatusOutcomeV34[];
  selectedElement: ElementType | null;
  triggerHitDamage: number;
  basePoiseDamage: number;
  tick: number;
  targetUid: number;
  x: number;
  y: number;
  z: number;
  sourceLabel?: string;
  skillId?: string;
  playerHit?: boolean;
  lastShatterTick?: number;
  grabBreaksFreeze?: boolean;
  /** Optional pre-hit remaining freeze ticks for exact Path 2 pure-fire melt scaling. */
  preHitFreezeRemainingTicks?: number;
  /** Set false for white bonus hits, DoTs, secondary procs, or splash to forbid recursive shatter. */
  countsAsPrimaryHit?: boolean;
  /** True for anchored bosses so Path 3 heavy shatter never overwrites their state with 14t hitstun. */
  isTargetAnchored?: boolean;
  /** True during groggy phase so Path 3 heavy shatter never overwrites groggy with 14t hitstun. */
  isTargetGroggy?: boolean;
  /** Optional player hard-CC immunity map updated to +120t freeze immunity when player freeze breaks. */
  playerCcImmunityUntil?: Partial<Record<StatusType, number>>;
}

export interface ResolveFreezeShatterV34Result {
  triggered: boolean;
  kind: FreezeShatterKindV34;
  clearedStatuses: StatusType[];
  shatterDamage: number;
  toughnessBonus: number;
  extraHitstunTicks: number;
  splashRadiusPx: number;
  displayName: string;
  event: CombatEvent | null;
  grabBrokeFreeze?: boolean;
  freezeHitCount?: number;
}

const NO_SHATTER_V34: ResolveFreezeShatterV34Result = {
  triggered: false,
  kind: 'none',
  clearedStatuses: [],
  shatterDamage: 0,
  toughnessBonus: 0,
  extraHitstunTicks: 0,
  splashRadiusPx: 0,
  displayName: '',
  event: null,
};

function removeStatusTypeInPlace(statuses: ActiveStatusInstance[], type: StatusType): boolean {
  let removed = false;
  for (let i = statuses.length - 1; i >= 0; i--) {
    if (statuses[i]!.type === type) {
      statuses.splice(i, 1);
      removed = true;
    }
  }
  return removed;
}

/**
 * V34 (A-5 / WS-D D0 & D1): Single authoritative 3-path freeze-shatter resolver shared by
 * CombatSimulation & DungeonRunEngine (main hit, meteor impact, and player hit).
 * - Non-primary hits (white bonus, DoT, procs, splash) and same-tick re-entry (`lastShatterTick`)
 *   strictly return NO_SHATTER_V34.
 * - Confirmed breakable true grabs (`grabBreaksFreeze`) clear freeze first with 0 shatter damage
 *   and 0 extra hitstun so the grab sequence takes over cleanly.
 * - Path 1 (`ice_fire_melt`): pre-hit Freeze + applied Burn OR pre-hit Burn + applied Freeze ->
 *   `max(floor(burnRemainTotal * 1.25), floor(triggerHitDamage * 0.25))`, clears both, +15 shred,
 *   120px splash (`radiusPx: 120`).
 * - Path 2 (`fire_melt`): pre-hit Freeze + `selectedElement === 'fire'` ->
 *   `floor(mainDamage * (0.12 + 0.08 * min(1, freezeRemTicks / 180)))`, clears freeze only, +10 shred,
 *   `radiusPx: 0`.
 * - Path 3 (`heavy_shatter`): pre-hit Freeze + (`basePoiseDamage >= 12` OR cumulative primary hits >= 5) ->
 *   `floor(mainDamage * 0.20)`, clears freeze only, +8 shred, 14t hitstun (normal non-anchored/non-groggy),
 *   `radiusPx: 0`. Newly applied freeze never self-shatters because `preHitFrozen` is false.
 */
export function resolveFreezeShatterV34(
  params: ResolveFreezeShatterV34Params
): ResolveFreezeShatterV34Result {
  if (params.lastShatterTick !== undefined && params.lastShatterTick === params.tick) {
    return NO_SHATTER_V34;
  }

  // Confirmed breakable true grab clears freeze cleanly without shatter bonus damage or 14t hitstun
  if (params.grabBreaksFreeze) {
    if (!params.preHitFrozen) return NO_SHATTER_V34;
    const removed = removeStatusTypeInPlace(params.statuses, 'freeze');
    if (removed && params.playerHit && params.playerCcImmunityUntil) {
      params.playerCcImmunityUntil.freeze = params.tick + PLAYER_CC_IMMUNITY_TICKS;
    }
    return {
      ...NO_SHATTER_V34,
      clearedStatuses: removed ? ['freeze'] : [],
      grabBrokeFreeze: removed,
    };
  }

  const hitDmg = Math.max(0, params.triggerHitDamage);

  // Path 1: Bidirectional Freeze <-> Burn Melt (always resolves when a status roll actually applied
  // burn/freeze onto the opposite status so skipEmbeddedShatter never leaves freeze+burn coexisting)
  const appliedBurn = params.appliedOutcomes.find(
    (o) => o.type === 'burn' && o.applied && !o.convertedToToughnessChip
  );
  const appliedFreeze = params.appliedOutcomes.find(
    (o) => o.type === 'freeze' && o.applied && !o.convertedToToughnessChip
  );

  let path1BurnTotal = -1;
  if (params.preHitFrozen && appliedBurn) {
    const liveBurn = params.statuses.find((s) => s.type === 'burn' && s.remainingTicks > 0);
    const tickDmg = appliedBurn.tickDamage ?? liveBurn?.damagePerTick ?? 1;
    const durTicks = appliedBurn.durationTicks ?? liveBurn?.remainingTicks ?? 240;
    const pulses = Math.max(1, Math.ceil(durTicks / 30));
    path1BurnTotal = tickDmg * pulses;
  } else if (params.preHitBurn && appliedFreeze) {
    const remainingPulses = Math.max(1, Math.ceil(params.preHitBurn.remainingTicks / 30));
    path1BurnTotal = params.preHitBurn.damagePerTick * remainingPulses;
  }

  if (path1BurnTotal >= 0) {
    const shatterDamage = Math.max(
      Math.floor(path1BurnTotal * 1.25 + 1e-9),
      Math.floor(hitDmg * 0.25 + 1e-9)
    );
    const clearedStatuses: StatusType[] = [];
    if (removeStatusTypeInPlace(params.statuses, 'freeze')) clearedStatuses.push('freeze');
    if (removeStatusTypeInPlace(params.statuses, 'burn')) clearedStatuses.push('burn');
    if (params.playerHit && params.playerCcImmunityUntil && clearedStatuses.includes('freeze')) {
      params.playerCcImmunityUntil.freeze = params.tick + PLAYER_CC_IMMUNITY_TICKS;
    }
    const event: CombatEvent = {
      tick: params.tick,
      type: 'shatter_reaction',
      vfxType: 'ice_fire_melt',
      targetUid: params.targetUid,
      ...(params.playerHit ? { playerHit: true } : {}),
      ...(params.skillId ? { skillId: params.skillId } : {}),
      value: shatterDamage,
      radiusPx: SHATTER_SPLASH_RADIUS_PX,
      text: '破冰融化',
      x: params.x,
      y: params.y,
      z: params.z,
    };
    return {
      triggered: true,
      kind: 'ice_fire_melt',
      clearedStatuses,
      shatterDamage,
      toughnessBonus: SHATTER_MAIN_SHRED,
      extraHitstunTicks: 0,
      splashRadiusPx: SHATTER_SPLASH_RADIUS_PX,
      displayName: '破冰融化',
      event,
    };
  }

  // Non-primary hits (white bonus, DoT, echoes without burn/freeze proc, splash) NEVER trigger
  // pure-fire melt, heavy poise shatter, or increment the cumulative freeze hit counter.
  if (params.countsAsPrimaryHit === false) {
    return NO_SHATTER_V34;
  }

  // Paths 2 & 3 require the target to have ALREADY been frozen before this hit
  // (prevents a high-poise ice skill from immediately shattering its own fresh freeze!)
  if (!params.preHitFrozen) {
    return NO_SHATTER_V34;
  }

  // Path 2: Pure Fire-Element Melt (clears freeze only, preserves all other statuses, radiusPx: 0)
  if (params.selectedElement === 'fire') {
    const liveFreeze = params.statuses.find((s) => s.type === 'freeze' && s.remainingTicks > 0);
    const freezeRemTicks = Math.max(0, params.preHitFreezeRemainingTicks ?? liveFreeze?.remainingTicks ?? 0);
    const ratio = 0.12 + 0.08 * Math.min(1, freezeRemTicks / 180);
    const shatterDamage = hitDmg > 0 ? Math.floor(hitDmg * ratio + 1e-9) : 0;
    const clearedStatuses: StatusType[] = [];
    if (removeStatusTypeInPlace(params.statuses, 'freeze')) clearedStatuses.push('freeze');
    if (params.playerHit && params.playerCcImmunityUntil && clearedStatuses.includes('freeze')) {
      params.playerCcImmunityUntil.freeze = params.tick + PLAYER_CC_IMMUNITY_TICKS;
    }
    const event: CombatEvent = {
      tick: params.tick,
      type: 'shatter_reaction',
      vfxType: 'fire_melt',
      targetUid: params.targetUid,
      ...(params.playerHit ? { playerHit: true } : {}),
      ...(params.skillId ? { skillId: params.skillId } : {}),
      value: shatterDamage,
      radiusPx: 0,
      text: '融冰',
      x: params.x,
      y: params.y,
      z: params.z,
    };
    return {
      triggered: true,
      kind: 'fire_melt',
      clearedStatuses,
      shatterDamage,
      toughnessBonus: FIRE_MELT_TOUGHNESS_SHRED_V34,
      extraHitstunTicks: 0,
      splashRadiusPx: 0,
      displayName: '融冰',
      event,
    };
  }

  // Path 3: Heavy Poise Strike (>= 12 immediate) OR Cumulative Primary Hits (default 5)
  const isHeavyStrike = params.basePoiseDamage >= HEAVY_SHATTER_POISE_THRESHOLD_V34;
  if (!isHeavyStrike) {
    const inc = incrementFreezeHitCountV34(params.statuses, 1);
    if (!inc.reached) {
      return {
        ...NO_SHATTER_V34,
        freezeHitCount: inc.hitCount,
      };
    }
  }

  const shatterDamage = hitDmg > 0 ? Math.floor(hitDmg * 0.2 + 1e-9) : 0;
  const clearedStatuses: StatusType[] = [];
  if (removeStatusTypeInPlace(params.statuses, 'freeze')) clearedStatuses.push('freeze');
  if (params.playerHit && params.playerCcImmunityUntil && clearedStatuses.includes('freeze')) {
    params.playerCcImmunityUntil.freeze = params.tick + PLAYER_CC_IMMUNITY_TICKS;
  }
  const canApplyHitstun = !params.isTargetAnchored && !params.isTargetGroggy;
  const extraHitstunTicks = canApplyHitstun ? HEAVY_SHATTER_HITSTUN_TICKS_V34 : 0;
  const event: CombatEvent = {
    tick: params.tick,
    type: 'shatter_reaction',
    vfxType: 'heavy_shatter',
    targetUid: params.targetUid,
    ...(params.playerHit ? { playerHit: true } : {}),
    ...(params.skillId ? { skillId: params.skillId } : {}),
    value: shatterDamage,
    radiusPx: 0,
    text: '碎冰',
    x: params.x,
    y: params.y,
    z: params.z,
  };
  return {
    triggered: true,
    kind: 'heavy_shatter',
    clearedStatuses,
    shatterDamage,
    toughnessBonus: HEAVY_SHATTER_TOUGHNESS_SHRED_V34,
    extraHitstunTicks,
    splashRadiusPx: 0,
    displayName: '碎冰',
    event,
  };
}

export const PLAYER_STRUGGLE_PRIORITY_V34: readonly StatusType[] = [
  'freeze',
  'petrify',
  'stun',
  'immobilize',
];

export interface PlayerStruggleResultV34 {
  nextMask: number;
  consumedEdges: number;
  struggled: boolean;
  struggledType: StatusType | null;
  clearedType: StatusType | null;
  consumedAttackEdge: boolean;
  /** True when freeze or petrify received valid struggle reduction (emits `status_struggle_pulse`). */
  emitStrugglePulse: boolean;
}

/**
 * V34 (A-7 / WS-D D3): Five-key player status struggle (Left/Right/Up/Down/X).
 * - Samples raw 5-bit mask and always updates `nextMask` (even when no status is active) so
 *   held keys never generate repeat edges.
 * - Each fresh rising edge reduces remainingTicks by 3t on the single highest-priority active
 *   struggle-able status (`freeze > petrify > stun > immobilize`).
 * - Sleep is NEVER struggled (wakes only on direct hit).
 * - Grants 120t same-type immunity immediately if a hard-CC status is cleared via struggle.
 * - Removing `petrify` via struggle splices it BEFORE `tickStatuses`, preventing the 5% expiry shatter!
 */
export function applyPlayerStatusStruggleV34(
  statuses: ActiveStatusInstance[],
  ccImmunityUntil: Partial<Record<StatusType, number>>,
  input: Pick<RawInputState, 'left' | 'right' | 'up' | 'down' | 'attack'>,
  prevMask: number,
  currentTick: number
): PlayerStruggleResultV34 {
  const nowMask =
    (input.left ? 1 : 0) |
    (input.right ? 2 : 0) |
    (input.up ? 4 : 0) |
    (input.down ? 8 : 0) |
    (input.attack ? 16 : 0);
  const newEdges = nowMask & ~prevMask;
  if (newEdges === 0) {
    return {
      nextMask: nowMask,
      consumedEdges: 0,
      struggled: false,
      struggledType: null,
      clearedType: null,
      consumedAttackEdge: false,
      emitStrugglePulse: false,
    };
  }

  let targetIdx = -1;
  let targetType: StatusType | null = null;
  for (const stType of PLAYER_STRUGGLE_PRIORITY_V34) {
    const idx = statuses.findIndex((s) => s.type === stType && s.remainingTicks > 0);
    if (idx !== -1) {
      targetIdx = idx;
      targetType = stType;
      break;
    }
  }

  if (targetIdx === -1 || !targetType) {
    return {
      nextMask: nowMask,
      consumedEdges: 0,
      struggled: false,
      struggledType: null,
      clearedType: null,
      consumedAttackEdge: false,
      emitStrugglePulse: false,
    };
  }

  const bits =
    ((newEdges & 1) ? 1 : 0) +
    ((newEdges & 2) ? 1 : 0) +
    ((newEdges & 4) ? 1 : 0) +
    ((newEdges & 8) ? 1 : 0) +
    ((newEdges & 16) ? 1 : 0);

  statuses[targetIdx]!.remainingTicks -= bits * PLAYER_STUN_DIR_RECOVERY_TICKS;
  let clearedType: StatusType | null = null;
  if (statuses[targetIdx]!.remainingTicks <= 0) {
    statuses.splice(targetIdx, 1);
    clearedType = targetType;
    if (HARD_CC_STATUSES.has(targetType)) {
      ccImmunityUntil[targetType] = currentTick + PLAYER_CC_IMMUNITY_TICKS;
    }
  }

  return {
    nextMask: nowMask,
    consumedEdges: bits,
    struggled: true,
    struggledType: targetType,
    clearedType,
    consumedAttackEdge: (newEdges & 16) !== 0,
    emitStrugglePulse: targetType === 'freeze' || targetType === 'petrify',
  };
}

/** D3: Derive read-only HUD struggle hint from active player statuses (null if none or sleep-only). */
export function derivePlayerStruggleHintV34(
  statuses: readonly Pick<ActiveStatusInstance, 'type' | 'remainingTicks'>[] | undefined
): string | null {
  if (!statuses || statuses.length === 0) return null;
  for (const stType of PLAYER_STRUGGLE_PRIORITY_V34) {
    if (statuses.some((s) => s.type === stType && s.remainingTicks > 0)) {
      switch (stType) {
        case 'freeze':
          return '←→ / X 连打挣脱冰冻';
        case 'petrify':
          return '←→ / X 连打破石';
        case 'stun':
          return '←→ / X 连打挣脱眩晕';
        case 'immobilize':
          return '←→ / X 连打挣脱束缚';
      }
    }
  }
  return null;
}

// =============================================================================
// V34 (WS-D D3): Player Status Resist & Cleanse Immunity Helpers
// =============================================================================

export interface PlayerStatusResistProfileInputV34 {
  readonly level?: number;
  readonly equipped?: {
    readonly armor?: { readonly armorMaterial?: string; readonly reinforceLevel?: number } | null;
    readonly accessory?: { readonly reinforceLevel?: number } | null;
  };
  readonly extendedEquipped?: Partial<
    Record<string, { readonly armorMaterial?: string; readonly reinforceLevel?: number; readonly templateId?: string } | null>
  >;
}

export interface PlayerStatusResistGearBonusInputV34 {
  readonly physical?: number;
  readonly magical?: number;
  readonly element?: number;
  readonly statusResist?: number;
  readonly statusResistByType?: Partial<Record<StatusType, number>>;
}

export interface PlayerStatusResistBuffInputV34 {
  readonly id?: string;
  readonly remainingTicks?: number;
  readonly statusResistBonus?: number;
  readonly statusResistByType?: Partial<Record<StatusType, number>>;
}

const HONOR_RESIST_SLOTS: readonly string[] = ['title', 'creature', 'aura', 'avatar'];
const ARMOR_RESIST_SLOTS: readonly string[] = ['top', 'bottom', 'shoulder', 'belt', 'shoes'];

/**
 * V34 (WS-D D3): Compute player status resistance from profile gear, aggregated gear bonuses, and active buffs.
 * Returns 0 when called without equipment/buffs (Dojo default). Clamped to [0, 80].
 */
export function computePlayerStatusResistV34(
  profile: PlayerStatusResistProfileInputV34 | null | undefined,
  gearBonus: PlayerStatusResistGearBonusInputV34 | null | undefined,
  buffs: readonly PlayerStatusResistBuffInputV34[] | null | undefined,
  type: StatusType
): number {
  if (!profile && !gearBonus && (!buffs || buffs.length === 0)) {
    return 0;
  }

  let total = 0;

  // 1. Direct status resist bonuses from gearBonus + magical defense jewelry scaling (capped at +20)
  if (gearBonus) {
    total += gearBonus.statusResist ?? 0;
    total += gearBonus.statusResistByType?.[type] ?? 0;
    const jewelryDerived = Math.min(20, Math.floor(Math.max(0, gearBonus.magical ?? 0) / 10));
    total += jewelryDerived;
  }

  // 2. Profile honor slots (+3 per equipped title/creature/aura/avatar, max +12) & armor affinity
  if (profile) {
    const ext = profile.extendedEquipped;
    if (ext) {
      let honorBonus = 0;
      for (const slot of HONOR_RESIST_SLOTS) {
        if (ext[slot]) honorBonus += 3;
      }
      total += Math.min(12, honorBonus);

      let materialBonus = 0;
      for (const slot of ARMOR_RESIST_SLOTS) {
        const mat = ext[slot]?.armorMaterial;
        if (mat === 'plate' && (type === 'stun' || type === 'bleeding')) materialBonus += 2;
        else if (mat === 'cloth' && (type === 'curse' || type === 'sleep')) materialBonus += 2;
      }
      total += Math.min(10, materialBonus);
    } else if (profile.equipped?.armor?.armorMaterial) {
      const mat = profile.equipped.armor.armorMaterial;
      if (mat === 'plate' && (type === 'stun' || type === 'bleeding')) total += 4;
      else if (mat === 'cloth' && (type === 'curse' || type === 'sleep')) total += 4;
    }
  }

  // 3. Active buffs
  if (buffs) {
    for (const b of buffs) {
      if (b.remainingTicks !== undefined && b.remainingTicks <= 0) continue;
      total += b.statusResistBonus ?? 0;
      total += b.statusResistByType?.[type] ?? 0;
      if (b.id === 'buff_fate_coin') total += 10;
    }
  }

  return Math.max(0, Math.min(80, Math.round(total)));
}

export const CLEANSE_IMMUNITY_MIN_TICKS_V34 = 300;
export const CLEANSE_IMMUNITY_MAX_TICKS_V34 = 600;
export const CLEANSE_IMMUNITY_DEFAULT_TICKS_V34 = 360;

/** Cleanse consumables remain forbidden in Arena & Death Tower per single-player rules. */
export function canUseCleanseConsumableV34(options: {
  isArenaMatch?: boolean;
  isDeathTower?: boolean;
}): boolean {
  return !options.isArenaMatch && !options.isDeathTower;
}

/** Check if player cleanse immunity is active at `currentTick` (strict `until > currentTick` for 1/0 boundary). */
export function isPlayerCleanseImmuneV34(
  statusCleanseImmunityUntil: number | undefined,
  currentTick: number
): boolean {
  return statusCleanseImmunityUntil !== undefined && statusCleanseImmunityUntil > currentTick;
}

/**
 * D3: Cleanse all player statuses immediately (removing petrify before `tickStatuses` so 5% shatter
 * NEVER triggers) and compute clamped `statusCleanseImmunityUntil` (300–600t).
 */
export function applyCleanseImmunityV34(
  statuses: ActiveStatusInstance[],
  currentTick: number,
  options: {
    isArenaMatch?: boolean;
    isDeathTower?: boolean;
    immunityTicks?: number;
  } = {}
): { allowed: boolean; cleansedCount: number; immunityUntil: number } {
  if (!canUseCleanseConsumableV34(options)) {
    return { allowed: false, cleansedCount: 0, immunityUntil: 0 };
  }
  const cleansedCount = statuses.length;
  statuses.length = 0;
  const dur = Math.max(
    CLEANSE_IMMUNITY_MIN_TICKS_V34,
    Math.min(CLEANSE_IMMUNITY_MAX_TICKS_V34, Math.round(options.immunityTicks ?? CLEANSE_IMMUNITY_DEFAULT_TICKS_V34))
  );
  return {
    allowed: true,
    cleansedCount,
    immunityUntil: currentTick + dur,
  };
}

// =============================================================================
// V34 (WS-D D4): Confusion Pre-Wired Constants & Decision Helpers
// =============================================================================

export const CONFUSION_STATUS_KEY_V34 = 'confusion' as const;
export type StatusTypeV34 = StatusType | typeof CONFUSION_STATUS_KEY_V34;

/** V34 13-status roster (preserves `ALL_TWELVE_STATUS_TYPES` untouched in length and order). */
export const ALL_THIRTEEN_STATUS_TYPES_V34: readonly StatusTypeV34[] = Object.freeze([
  ...ALL_TWELVE_STATUS_TYPES,
  CONFUSION_STATUS_KEY_V34,
]);

export const CONFUSION_ENEMY_DURATION_TICKS_V34 = 240;
export const CONFUSION_PLAYER_DURATION_TICKS_V34 = 60;
export const CONFUSION_ENEMY_WHIFF_CHANCE_V34 = 0.35;
export const CONFUSION_DISPLAY_NAME_CN_V34 = '混乱';

export const V34_CONFUSION_ENEMY_SOURCE_IDS: ReadonlySet<string> = new Set([
  'boss_piper_pete',
  'boss_lotus_apostle',
  'boss_delezie_phantom',
]);

export interface V34EnemyConfusionSourceSpec {
  monsterId: string;
  durationTicks: number;
  baseChance: number;
  sourceLabel: string;
}

export const V34_ENEMY_CONFUSION_SOURCES: Readonly<Record<string, V34EnemyConfusionSourceSpec>> = {
  boss_piper_pete: {
    monsterId: 'boss_piper_pete',
    durationTicks: CONFUSION_PLAYER_DURATION_TICKS_V34,
    baseChance: 1.0,
    sourceLabel: '魔笛使者列欧·混乱魔笛',
  },
  boss_lotus_apostle: {
    monsterId: 'boss_lotus_apostle',
    durationTicks: CONFUSION_PLAYER_DURATION_TICKS_V34,
    baseChance: 1.0,
    sourceLabel: '潮壳守卫·精神混乱波',
  },
  boss_delezie_phantom: {
    monsterId: 'boss_delezie_phantom',
    durationTicks: CONFUSION_PLAYER_DURATION_TICKS_V34,
    baseChance: 1.0,
    sourceLabel: '芜疫幻影·瘟疫迷雾',
  },
};

export function lookupEnemyConfusionSourceV34(
  monsterId: string,
  isArenaMatch: boolean
): V34EnemyConfusionSourceSpec | null {
  if (isArenaMatch) return null;
  return V34_ENEMY_CONFUSION_SOURCES[monsterId] ?? null;
}

/**
 * D4: Canonical deterministic hash helper for V34 enemy status buildup & DR maps.
 * Sorts keys lexicographically so hash output is invariant to insertion order.
 */
export function appendEnemyStatusV34HashWords(
  words: number[],
  encStr: (s: string) => number,
  buildup: BossStatusBuildupStateV34 | undefined,
  ccDiminish: CcDiminishMapV34 | undefined,
  aiConfusedWhiff?: boolean
): void {
  words.push(aiConfusedWhiff ? 1 : 0);
  const bKeys = buildup ? (Object.keys(buildup.meters) as StatusType[]).sort() : [];
  words.push(bKeys.length >>> 0);
  for (const k of bKeys) {
    words.push(
      encStr(k),
      Math.round((buildup!.meters[k] ?? 0) * 100) | 0,
      (buildup!.decayRemainders[k] ?? 0) | 0
    );
  }
  const dKeys = ccDiminish ? (Object.keys(ccDiminish) as StatusType[]).sort() : [];
  words.push(dKeys.length >>> 0);
  for (const k of dKeys) {
    const entry = ccDiminish![k];
    if (!entry) continue;
    words.push(encStr(k), entry.stage | 0, entry.resetTick | 0);
  }
}

/**
 * D4: Reverse player movement vector ONLY during movement resolution when confused.
 * Raw input mask, command buffer, guard direction, and struggle remain untouched.
 */
export function applyConfusionToMovementVectorV34(
  dx: number,
  dy: number,
  isConfused: boolean
): { dx: number; dy: number } {
  return isConfused ? { dx: -dx, dy: -dy } : { dx, dy };
}

/**
 * D4: Confused enemy 35% attack whiff decision (single `rng.combat` roll per attack decision).
 * Non-confused enemies consume ZERO PRNG.
 */
export function rollConfusedEnemyWhiffV34(
  isEnemyConfused: boolean,
  rng?: SeededPRNG
): boolean {
  if (!isEnemyConfused) return false;
  if (!rng) return false;
  return rng.chance(CONFUSION_ENEMY_WHIFF_CHANCE_V34);
}

// =============================================================================
// V35 (WS-D P2): Curse Resist Shred, World Toy Cleanse & Boss Buildup Snapshot
// =============================================================================

export const CURSE_STATUS_RESIST_SHRED_V35 = 15;
export const CURSE_ELEM_RESIST_SHRED_V35 = 15;

export interface CurseResistShredV35 {
  readonly isCursed: boolean;
  readonly statusResistShred: number;
  readonly elemResistShred: number;
}

/**
 * V35 (WS-D P2): Under `weaponRules >= 35`, an active `curse` debuff synchronously reduces
 * the target's status resistance by 15 and all-element resistances by 15.
 * Returns zero shred for `weaponRules <= 34` (zero legacy drift).
 */
export function getCurseResistShredV35(
  statuses: readonly Pick<ActiveStatusInstance, 'type' | 'remainingTicks'>[] | null | undefined,
  weaponRules: WeaponRules
): CurseResistShredV35 {
  if (weaponRules < 35 || !statuses || statuses.length === 0) {
    return { isCursed: false, statusResistShred: 0, elemResistShred: 0 };
  }
  const isCursed = statuses.some((s) => s.type === 'curse' && s.remainingTicks > 0);
  if (!isCursed) {
    return { isCursed: false, statusResistShred: 0, elemResistShred: 0 };
  }
  return {
    isCursed: true,
    statusResistShred: CURSE_STATUS_RESIST_SHRED_V35,
    elemResistShred: CURSE_ELEM_RESIST_SHRED_V35,
  };
}

export const WORLD_TOY_IMMUNITY_TICKS_V35 = 600; // 10.0s full status immunity
export const WORLD_TOY_COOLDOWN_TICKS_V35 = 900; // 15.0s cooldown

export interface UseWorldToyParamsV35 {
  readonly statuses: ActiveStatusInstance[];
  readonly stock: number;
  readonly cooldownTicks: number;
  readonly currentTick: number;
  readonly weaponRules?: WeaponRules;
  readonly isArenaMatch?: boolean;
  readonly isDeathTower?: boolean;
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
}

export interface UseWorldToyResultV35 {
  readonly used: boolean;
  readonly blockedReason?: 'rules_locked' | 'forbidden_mode' | 'no_stock' | 'on_cooldown';
  readonly consumed: number;
  readonly remainingStock: number;
  readonly cleansedCount: number;
  readonly immunityUntil: number;
  readonly nextCooldownTicks: number;
  readonly event: CombatEvent | null;
}

/**
 * V35 (WS-D P2): Standalone Mysterious World Toy ("神秘世界玩具") cleanser.
 * - Requires `weaponRules >= 35` (when provided), non-Arena/non-DeathTower, stock > 0, and cooldown === 0.
 * - Clears all active player statuses immediately (removing petrify before `tickStatuses` so 5% shatter
 *   never fires), grants 600t (10s) full status immunity, starts 900t (15s) cooldown, and emits event metadata.
 * - Preserves Remy's Kiss (35% heal + 360t cleanse immunity) untouched.
 */
export function useWorldToyV35(params: UseWorldToyParamsV35): UseWorldToyResultV35 {
  const safeStock = Math.max(0, params.stock);
  const safeCd = Math.max(0, params.cooldownTicks);
  if (params.weaponRules !== undefined && params.weaponRules < 35) {
    return {
      used: false,
      blockedReason: 'rules_locked',
      consumed: 0,
      remainingStock: safeStock,
      cleansedCount: 0,
      immunityUntil: 0,
      nextCooldownTicks: safeCd,
      event: null,
    };
  }
  if (!canUseCleanseConsumableV34({ isArenaMatch: params.isArenaMatch, isDeathTower: params.isDeathTower })) {
    return {
      used: false,
      blockedReason: 'forbidden_mode',
      consumed: 0,
      remainingStock: safeStock,
      cleansedCount: 0,
      immunityUntil: 0,
      nextCooldownTicks: safeCd,
      event: null,
    };
  }
  if (safeStock <= 0) {
    return {
      used: false,
      blockedReason: 'no_stock',
      consumed: 0,
      remainingStock: 0,
      cleansedCount: 0,
      immunityUntil: 0,
      nextCooldownTicks: safeCd,
      event: null,
    };
  }
  if (safeCd > 0) {
    return {
      used: false,
      blockedReason: 'on_cooldown',
      consumed: 0,
      remainingStock: safeStock,
      cleansedCount: 0,
      immunityUntil: 0,
      nextCooldownTicks: safeCd,
      event: null,
    };
  }

  const cleanse = applyCleanseImmunityV34(params.statuses, params.currentTick, {
    isArenaMatch: params.isArenaMatch,
    isDeathTower: params.isDeathTower,
    immunityTicks: WORLD_TOY_IMMUNITY_TICKS_V35,
  });

  const event: CombatEvent = {
    tick: params.currentTick,
    type: 'status_proc',
    vfxType: 'world_toy_cleanse',
    playerHit: true,
    value: cleanse.cleansedCount,
    text: '净化铃 · 异常免疫10s',
    x: params.x ?? 0,
    y: params.y ?? 0,
    z: (params.z ?? 0) + 64,
  };

  return {
    used: true,
    consumed: 1,
    remainingStock: safeStock - 1,
    cleansedCount: cleanse.cleansedCount,
    immunityUntil: cleanse.immunityUntil,
    nextCooldownTicks: WORLD_TOY_COOLDOWN_TICKS_V35,
    event,
  };
}

/**
 * V35 (WS-D P2): Build a deterministic read-only snapshot of all positive (`value > 0`)
 * anchored Boss status buildup entries in fixed canonical status order for Boss HUD rendering.
 */
export function buildEnemyStatusBuildupSnapshotV35(
  buildup: Readonly<BossStatusBuildupStateV34> | null | undefined
): EnemyStatusBuildupEntry[] {
  if (!buildup) return [];
  const entries: EnemyStatusBuildupEntry[] = [];
  for (const status of ALL_THIRTEEN_STATUS_TYPES_V34) {
    const raw = buildup.meters[status];
    if (raw !== undefined && raw > 0) {
      entries.push({
        status,
        value: Math.min(ANCHORED_BOSS_BUILDUP_THRESHOLD_V34, raw),
        threshold: ANCHORED_BOSS_BUILDUP_THRESHOLD_V34,
      });
    }
  }
  return entries;
}
