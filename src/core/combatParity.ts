import {
  APC_FLOATING_PROTECT_HP_RATIO,
  APC_STANDING_PROTECT_HP_RATIO,
  ARENA_FLOATING_PROTECT_HP_RATIO,
  ARENA_STANDING_PROTECT_HP_RATIO,
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
  clamp,
} from './physics';
import type { ToughnessPhase } from './toughness';
import type { AABB3D, ActionState, ClassId, Facing, SkillHitEvent } from './types';

export const WARP_GRAB_MAX_RANGE_PX = 110;
export const WARP_GRAB_STARTUP_MAX_TICK = 3;
export const WARP_GRAB_HITSTUN_MAX_AGE_TICKS = 8;
export const WARP_GRAB_PULL_OFFSET_PX = 56;

export const BERSERK_PUSH_TELEGRAPH_TICKS = 30;
export const BERSERK_PUSH_RADIUS_PX = 180;
export const BERSERK_PUSH_DISTANCE_PX = 180;

export const APC_NATURAL_WAKEUP_TICKS = 30;
export const APC_NATURAL_WAKEUP_INVULN_TICKS = 12;

export interface WarpGrabLock {
  castTick: number;
  targetUid: number;
  lockedAtSkillTick: number;
  roomCoord?: string;
  consumed: boolean;
}

export interface PendingBerserkPush {
  sourceUid: number;
  createdTick: number;
  remainingTicks: number;
  maxTicks: number;
  radiusPx: number;
  pushDistancePx: number;
}

export interface GrabTargetInfo {
  uid: number;
  x: number;
  y: number;
  z: number;
  hp: number;
  invulnTicks: number;
  state: ActionState;
  hurtboxHeight: number;
  anchored: boolean;
  tier: 'normal' | 'elite' | 'apc' | 'boss';
  toughnessPhase: ToughnessPhase;
  isSuperArmored: boolean;
  lastHitstunByPlayerTick?: number;
}

export interface GrabCasterInfo {
  x: number;
  y: number;
  z: number;
  facing: Facing;
}

/**
 * B1-02 unified Grab-Cannon classification (weaponRules >= 26):
 * - Anchored buildings/bosses ALWAYS use Grab-Cannon.
 * - Movable enemies become grabbable while groggy (lost super-armor).
 * - Unbroken super-armored enemies (fortified / heavy armor / non-normal with active toughness) use Grab-Cannon.
 */
export function isGrabCannonTarget(params: {
  anchored: boolean;
  tier: 'normal' | 'elite' | 'apc' | 'boss';
  toughnessPhase: ToughnessPhase;
  isSuperArmored: boolean;
}): boolean {
  if (params.anchored) return true;
  if (params.toughnessPhase === 'groggy') return false;
  return params.isSuperArmored || (params.tier !== 'normal' && params.toughnessPhase === 'active');
}

/**
 * Check if a candidate qualifies for v26 Warp-Grab lock during action startup ticks 0..3.
 * Requires: alive, non-invuln, grabbable (not Grab-Cannon), in front of caster,
 * 2D plane distance <= 110px, Z-layer overlap with grab hitbox, and hitstunned by this caster <= 8 ticks ago.
 */
export function isWarpGrabCandidate(
  caster: GrabCasterInfo,
  target: GrabTargetInfo,
  grabZRange: readonly [number, number],
  currentTick: number
): { ok: boolean; dist: number } {
  if (target.hp <= 0 || target.invulnTicks > 0 || target.state === 'quick_rebound') {
    return { ok: false, dist: Infinity };
  }
  if (
    isGrabCannonTarget({
      anchored: target.anchored,
      tier: target.tier,
      toughnessPhase: target.toughnessPhase,
      isSuperArmored: target.isSuperArmored,
    })
  ) {
    return { ok: false, dist: Infinity };
  }
  // Must be in front of caster
  if ((target.x - caster.x) * caster.facing < 0) {
    return { ok: false, dist: Infinity };
  }
  // Plane distance <= 110px (unified across all 18 grabs in v26)
  const dist = Math.hypot(target.x - caster.x, target.y - caster.y);
  if (dist > WARP_GRAB_MAX_RANGE_PX) {
    return { ok: false, dist };
  }
  // Vertical Z-layer overlap check (rejects airborne/layer mismatch)
  const grabZMin = caster.z + grabZRange[0];
  const grabZMax = caster.z + grabZRange[1];
  const targetZMin = target.z;
  const targetZMax = target.z + (target.state === 'downed' ? 22 : target.hurtboxHeight);
  if (targetZMax < grabZMin || targetZMin > grabZMax) {
    return { ok: false, dist };
  }
  // Recent direct hitstun from this caster within <= 8 ticks
  const lastHitstun = target.lastHitstunByPlayerTick;
  if (lastHitstun === undefined || lastHitstun < 0) {
    return { ok: false, dist };
  }
  const age = currentTick - lastHitstun;
  if (age < 0 || age > WARP_GRAB_HITSTUN_MAX_AGE_TICKS) {
    return { ok: false, dist };
  }
  return { ok: true, dist };
}

/** Select the nearest eligible warp-grab target (tiebreak by lowest stable UID). */
export function selectWarpGrabCandidate(
  caster: GrabCasterInfo,
  targets: readonly GrabTargetInfo[],
  grabZRange: readonly [number, number],
  currentTick: number
): number | null {
  let bestUid: number | null = null;
  let bestDist = Infinity;
  for (const t of targets) {
    const res = isWarpGrabCandidate(caster, t, grabZRange, currentTick);
    if (!res.ok) continue;
    if (res.dist < bestDist - 1e-6 || (Math.abs(res.dist - bestDist) <= 1e-6 && (bestUid === null || t.uid < bestUid))) {
      bestDist = res.dist;
      bestUid = t.uid;
    }
  }
  return bestUid;
}

/**
 * Re-verify an already-locked warp-grab target on the first active hit tick.
 * Intentionally does NOT recompute the 0..3 startup window or <= 8 tick hitstun recency.
 */
export function revalidateWarpGrabTarget(
  caster: GrabCasterInfo,
  target: GrabTargetInfo,
  worldBox: AABB3D
): boolean {
  if (target.hp <= 0 || target.invulnTicks > 0 || target.state === 'quick_rebound') {
    return false;
  }
  if (
    isGrabCannonTarget({
      anchored: target.anchored,
      tier: target.tier,
      toughnessPhase: target.toughnessPhase,
      isSuperArmored: target.isSuperArmored,
    })
  ) {
    return false;
  }
  if ((target.x - caster.x) * caster.facing < 0) {
    return false;
  }
  const dist = Math.hypot(target.x - caster.x, target.y - caster.y);
  if (dist > WARP_GRAB_MAX_RANGE_PX) {
    return false;
  }
  const targetZMin = target.z;
  const targetZMax = target.z + (target.state === 'downed' ? 22 : target.hurtboxHeight);
  if (targetZMax < worldBox.zMin || targetZMin > worldBox.zMax) {
    return false;
  }
  return true;
}

/** Compute the front anchor position (56px in front, clamped in stage) when snapping a grabbed target. */
export function computeGrabSnapPosition(caster: GrabCasterInfo, walkXMax = WALKABLE_X_MAX): { x: number; y: number } {
  return {
    x: clamp(caster.x + caster.facing * WARP_GRAB_PULL_OFFSET_PX, WALKABLE_X_MIN, walkXMax),
    y: clamp(caster.y, WALKABLE_Y_MIN, WALKABLE_Y_MAX),
  };
}

/**
 * Compute B1-02 30-tick Berserk Push destination when the telegraph expires.
 * Only pushes if player is still within radiusPx; uses outward relative vector (or source facing if coincident).
 * Clamps inside walkable stage boundaries; deals 0 HP damage and adds 0 invulnerability.
 */
export function computeBerserkPushDestination(
  player: { x: number; y: number },
  source: { x: number; y: number; facing: Facing },
  radiusPx = BERSERK_PUSH_RADIUS_PX,
  pushDistancePx = BERSERK_PUSH_DISTANCE_PX,
  walkXMax = WALKABLE_X_MAX
): { pushed: boolean; nextX: number; nextY: number } {
  const dx = player.x - source.x;
  const dy = player.y - source.y;
  const dist = Math.hypot(dx, dy);
  if (dist > radiusPx) {
    return { pushed: false, nextX: player.x, nextY: player.y };
  }
  let ux: number;
  let uy: number;
  if (dist < 1e-6) {
    ux = source.facing;
    uy = 0;
  } else {
    ux = dx / dist;
    uy = dy / dist;
  }
  return {
    pushed: true,
    nextX: clamp(player.x + ux * pushDistancePx, WALKABLE_X_MIN, walkXMax),
    nextY: clamp(player.y + uy * pushDistancePx, WALKABLE_Y_MIN, WALKABLE_Y_MAX),
  };
}

export type ProtectionProfileId = 'none' | 'apc_pve' | 'arena_symmetric';

export interface ProtectionConfig {
  profile: ProtectionProfileId;
  enabled: boolean;
  airThresholdRatio: number;
  groundThresholdRatio: number;
  allowsApcQuickRebound: boolean;
}

/**
 * Explicit humanoid APC / Tower of Despair / Crimson Abyss Escort roster (B1-03).
 * Never inferred from name prefixes or applied blindly to all bosses.
 */
export const PROTECTED_HUMANOID_APC_IDS: ReadonlySet<string> = new Set([
  'apc_arena_duelist',
  'apc_tower_duelist',
  'boss_soldoros_f100',
  'abyss_cinder',
  'abyss_tide',
  'abyss_aster',
  'abyss_jackal',
]);

const NO_PROTECTION: ProtectionConfig = {
  profile: 'none',
  enabled: false,
  airThresholdRatio: Infinity,
  groundThresholdRatio: Infinity,
  allowsApcQuickRebound: false,
};

const APC_PVE_PROTECTION: ProtectionConfig = {
  profile: 'apc_pve',
  enabled: true,
  airThresholdRatio: APC_FLOATING_PROTECT_HP_RATIO,
  groundThresholdRatio: APC_STANDING_PROTECT_HP_RATIO,
  allowsApcQuickRebound: true,
};

const ARENA_SYMMETRIC_PROTECTION: ProtectionConfig = {
  profile: 'arena_symmetric',
  enabled: true,
  airThresholdRatio: ARENA_FLOATING_PROTECT_HP_RATIO,
  groundThresholdRatio: ARENA_STANDING_PROTECT_HP_RATIO,
  allowsApcQuickRebound: true,
};

export function resolveEnemyProtectionConfig(params: {
  monsterId?: string;
  anchored: boolean;
  isArenaMatch: boolean;
  hasProtectionSystem?: boolean;
}): ProtectionConfig {
  if (params.anchored) return NO_PROTECTION;
  if (params.isArenaMatch) return ARENA_SYMMETRIC_PROTECTION;
  if ((params.monsterId && PROTECTED_HUMANOID_APC_IDS.has(params.monsterId)) || params.hasProtectionSystem) {
    return APC_PVE_PROTECTION;
  }
  return NO_PROTECTION;
}

export function resolvePlayerProtectionConfig(isArenaMatch: boolean): ProtectionConfig {
  if (!isArenaMatch) return NO_PROTECTION;
  return {
    profile: 'arena_symmetric',
    enabled: true,
    airThresholdRatio: ARENA_FLOATING_PROTECT_HP_RATIO,
    groundThresholdRatio: ARENA_STANDING_PROTECT_HP_RATIO,
    allowsApcQuickRebound: false,
  };
}

// --- B1-04: Berserker, Hybrid Adaptive Profile, and 4 Damage Inputs (v26) ---

export interface BerserkerAwakeningBonuses {
  ratio: number;
  attackSpeedBonusPct: number;
  moveSpeedBonusPct: number;
  skillAttackBonusRatio: number;
}

/**
 * Shared Berserker Blood Awakening calculation (B1-04):
 * r = clamp(1 - hp / maxHp, 0, 0.75) / 0.75; dead (hp <= 0) yields 0.
 * +round(30r) atkSpd, +round(25r) moveSpd, 1 + 0.32r skill attack multiplier.
 */
export function computeBerserkerAwakening(hp: number, maxHp: number): BerserkerAwakeningBonuses {
  if (hp <= 0 || maxHp <= 0) {
    return { ratio: 0, attackSpeedBonusPct: 0, moveSpeedBonusPct: 0, skillAttackBonusRatio: 0 };
  }
  const missingRatio = clamp(1 - hp / maxHp, 0, 0.75);
  const ratio = missingRatio / 0.75;
  return {
    ratio,
    attackSpeedBonusPct: Math.round(30 * ratio),
    moveSpeedBonusPct: Math.round(25 * ratio),
    skillAttackBonusRatio: 0.32 * ratio,
  };
}

/** Berserker bz_basic_frenzy heal on direct hit vs already-bleeding (or machine oil leak) target. */
export function computeBerserkerFrenzyHeal(maxHp: number): number {
  if (maxHp <= 0) return 0;
  return Math.floor(maxHp * 0.015);
}

export const HYBRID_CLASS_IDS: ReadonlySet<ClassId> = new Set<ClassId>([
  'brawler',
  'battle_mage',
  'spitfire',
  'exorcist',
  'avenger',
  'dark_knight',
  'elven_knight',
]);

export interface AttackProfileInput {
  jobId: ClassId;
  damageMode: SkillHitEvent['damageMode'];
  commonStr: number;
  commonInt: number;
  physOnlyStr?: number;
  magOnlyInt?: number;
  basePhysAtkNoEnchant: number;
  baseMagAtkNoEnchant: number;
  physEnchantAtk?: number;
  magEnchantAtk?: number;
  indepAtk: number;
  physCritPct: number;
  magCritPct: number;
}

export interface ResolvedAttackProfile {
  isHybrid: boolean;
  str: number;
  int: number;
  basePhysAtk: number;
  baseMagAtk: number;
  indepAtk: number;
  critRatePct: number;
}

/**
 * Shared v26 hybrid adaptive & physical/magical crit resolver (B1-04).
 * - Hybrid classes unify common STR/INT to max(STR, INT) and percent basePhysAtk/baseMagAtk to max,
 *   while strictly isolating physical-only vs magical-only enchants and damage-type crits.
 * - Fixed skills keep indepAtk untouched.
 */
export function resolveAttackProfile(input: AttackProfileInput): ResolvedAttackProfile {
  const isHybrid = HYBRID_CLASS_IDS.has(input.jobId);
  const isPhysical = input.damageMode.startsWith('physical');
  const physOnlyStr = input.physOnlyStr ?? 0;
  const magOnlyInt = input.magOnlyInt ?? 0;
  const physEnchantAtk = input.physEnchantAtk ?? 0;
  const magEnchantAtk = input.magEnchantAtk ?? 0;

  if (isHybrid) {
    const adaptiveMain = Math.max(input.commonStr, input.commonInt);
    const adaptiveAtk = Math.max(input.basePhysAtkNoEnchant, input.baseMagAtkNoEnchant);
    return {
      isHybrid: true,
      str: adaptiveMain + physOnlyStr,
      int: adaptiveMain + magOnlyInt,
      basePhysAtk: adaptiveAtk + physEnchantAtk,
      baseMagAtk: adaptiveAtk + magEnchantAtk,
      indepAtk: input.indepAtk,
      critRatePct: isPhysical ? input.physCritPct : input.magCritPct,
    };
  }

  return {
    isHybrid: false,
    str: input.commonStr + physOnlyStr,
    int: input.commonInt + magOnlyInt,
    basePhysAtk: input.basePhysAtkNoEnchant + physEnchantAtk,
    baseMagAtk: input.baseMagAtkNoEnchant + magEnchantAtk,
    indepAtk: input.indepAtk,
    critRatePct: isPhysical ? input.physCritPct : input.magCritPct,
  };
}

export interface FormalAccessoryPiece {
  uid?: string;
  slot: 'bracelet' | 'necklace' | 'ring';
  templateId: string;
  counterBonusPct?: number;
}

export interface DamageModifiersV26Input {
  skillId: string;
  attackerLevel: number;
  weaponTemplateId?: string | null;
  terraniteBreakActive: boolean;
  riftBreakActive: boolean;
  accessories: readonly FormalAccessoryPiece[];
  /** Optional explicit counter bonus override for Dojo/harness parity. */
  extraCounterBonusPct?: number;
  extraHalgiBonusPct?: number;
}

export interface ResolvedDamageModifiersV26 {
  flatDefPen: number;
  pctDefPen: number;
  backAttackBonusPct: number;
  counterExtraBonusPct: number;
  halgiCounterBaseAtkBonusPct: number;
  sources: {
    flatDefPen: string[];
    pctDefPen: string[];
    backAttackBonusPct: string[];
    counterExtraBonusPct: string[];
    halgiCounterBaseAtkBonusPct: string[];
  };
}

/**
 * Authoritative v26 resolver for the 4 combat damage inputs (B1-04), deduplicated by formal slot/UID:
 * - flatDefPen: ek_d -> attackerLevel * 10 (850 at Lv.85)
 * - pctDefPen: max(terranite 10, rift 6)
 * - backAttackBonusPct: m5_wpn_starter_dagger_18 -> +10
 * - counterExtraBonusPct: m3_epic_refined_ring_85 (ring, +25) + m2_epic_executioner_ring_55 (necklace, +22),
 *   strictly excluded from halgiCounterBaseAtkBonusPct; Halgi/Bone/Ice Princess stay on halgiCounterBaseAtkBonusPct.
 */
export function resolveDamageModifiersV26(input: DamageModifiersV26Input): ResolvedDamageModifiersV26 {
  const sources: ResolvedDamageModifiersV26['sources'] = {
    flatDefPen: [],
    pctDefPen: [],
    backAttackBonusPct: [],
    counterExtraBonusPct: [],
    halgiCounterBaseAtkBonusPct: [],
  };

  let flatDefPen = 0;
  if (input.skillId === 'ek_d') {
    flatDefPen = Math.max(0, input.attackerLevel) * 10;
    sources.flatDefPen.push(`ek_d:${flatDefPen}`);
  }

  let pctDefPen = 0;
  if (input.terraniteBreakActive && 10 >= pctDefPen) {
    pctDefPen = 10;
    sources.pctDefPen.push('terranite:10');
  }
  if (input.riftBreakActive && 6 > pctDefPen) {
    pctDefPen = 6;
    sources.pctDefPen.push('rift:6');
  }

  let backAttackBonusPct = 0;
  if (input.weaponTemplateId === 'm5_wpn_starter_dagger_18') {
    backAttackBonusPct = 10;
    sources.backAttackBonusPct.push('m5_wpn_starter_dagger_18:10');
  }

  // Deduplicate formal slots (at most one piece per bracelet/necklace/ring and never double-count same UID)
  const seenUids = new Set<string>();
  const seenSlots = new Set<string>();
  let counterExtraBonusPct = input.extraCounterBonusPct ?? 0;
  let halgiCounterBaseAtkBonusPct = input.extraHalgiBonusPct ?? 0;
  if (counterExtraBonusPct > 0) sources.counterExtraBonusPct.push(`override:${counterExtraBonusPct}`);
  if (halgiCounterBaseAtkBonusPct > 0) sources.halgiCounterBaseAtkBonusPct.push(`override:${halgiCounterBaseAtkBonusPct}`);

  for (const acc of input.accessories) {
    if (seenSlots.has(acc.slot)) continue;
    if (acc.uid && seenUids.has(acc.uid)) continue;
    seenSlots.add(acc.slot);
    if (acc.uid) seenUids.add(acc.uid);

    if (acc.templateId === 'm3_epic_refined_ring_85' && acc.slot === 'ring') {
      counterExtraBonusPct += 25;
      sources.counterExtraBonusPct.push('m3_epic_refined_ring_85:25');
      continue;
    }
    if (acc.templateId === 'm2_epic_executioner_ring_55' && acc.slot === 'necklace') {
      counterExtraBonusPct += 22;
      sources.counterExtraBonusPct.push('m2_epic_executioner_ring_55:22');
      continue;
    }
    // Preserve v25 Halgi / Bone Ring / Ice Princess compatibility on halgiCounterBaseAtkBonusPct
    if (
      acc.templateId === 'm2_acc_halgi_bone_ring_40' ||
      acc.templateId === 'm1_acc_bone_ring_proto' ||
      acc.templateId === 'm3_epic_ice_princess_85'
    ) {
      const val = acc.counterBonusPct ?? 0;
      if (val > halgiCounterBaseAtkBonusPct) {
        halgiCounterBaseAtkBonusPct = val;
        sources.halgiCounterBaseAtkBonusPct.push(`${acc.templateId}:${val}`);
      }
    }
  }

  return {
    flatDefPen,
    pctDefPen,
    backAttackBonusPct,
    counterExtraBonusPct,
    halgiCounterBaseAtkBonusPct,
    sources,
  };
}
