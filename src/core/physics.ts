import type { AABB3D, ActionState, Facing, RelativeHitbox, SkillHitEvent } from './types';

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const WALKABLE_X_MIN = 56;
export const WALKABLE_X_MAX = 1224;
export const WALKABLE_Y_MIN = 220;
export const WALKABLE_Y_MAX = 560; // 340px depth walk lane per FINAL-DESIGN.md §1.1

export const FIXED_FPS = 60;
export const FIXED_DT = 1 / FIXED_FPS;

export const BASE_GRAVITY = 1350; // px/s^2
export const BASE_WALK_SPEED_X = 220;
export const BASE_WALK_SPEED_Y = 145;
export const BASE_DASH_SPEED_X = 410;
export const BASE_DASH_SPEED_Y = 210;
export const BASE_JUMP_VZ = 540;

export const PLAYER_STAND_HEIGHT = 96;
export const PLAYER_SLIDE_HEIGHT = 46;

export const BACKSTEP_START_Z_V34 = 18;
export const BACKSTEP_VZ_V34 = 270;
export const BACKSTEP_VX_V34 = 300;
export const BACKSTEP_HORIZ_MAX_TICKS_V34 = 24;
export const BACKSTEP_CUT_MIN_TICK_V34 = 2;
export const BACKSTEP_CUT_MAX_TICK_V34 = 18;
export const BACKSTEP_LAND_RECOVERY_TICKS_V34 = 2;
export const BACKSTEP_COOLDOWN_TICKS_V34 = 12;

export const AIR_LAND_RECOVERY_TICKS_V34 = 3;
export const AIR_Z_MIN_HEIGHT_V34 = 26;
export const AIR_Z_COOLDOWN_TICKS_V34 = 210;
export const AIR_BASIC_HOVER_VZ_V34 = 140;
export const AIR_BASIC_HOVER_STEP_V34 = 12;
export const AIR_BASIC_HOVER_BUDGET_V34 = 36;

export const DASH_GRACE_TICKS_V34 = 4;
export const DASH_SLIDE_FRICTION_V34 = 0.9;

export const BASIC_COMBO_STEPS_V34 = 4;
export const BASIC_COMBO_RESET_TICKS_V34 = 18;
export const HIGH_BASIC_Z_MIN_V34 = 26;

export const DOWNED_PROTECT_HP_RATIO_V34 = 0.12;
export const DOWNED_PROTECT_MAX_HITS_V34 = 4;
export const DOWNED_PROTECT_WAKEUP_INVULN_V34 = 18;
export const OTG_MAX_BOUNCES_V34 = 2;
export const OTG_BOUNCE_DECAY_V34 = 0.75;
export const NORMAL_MOB_GRAVITY_START_HIT_V34 = 12;
export const NORMAL_MOB_GRAVITY_STEP_V34 = 0.1;
export const NORMAL_MOB_GRAVITY_CAP_V34 = 2.0;

export const GUARD_MAX_TICKS_V34 = 90;
export const GUARD_PARRY_WINDOW_TICKS_V34 = 8;
export const GUARD_RELEASE_RECOVERY_TICKS_V34 = 6;
export const GUARD_BLOCK_STUN_TICKS_V34 = 8;
export const GUARD_BLOCK_PUSH_PX_V34 = 36;
export const GUARD_PARRY_HITSTOP_TICKS_V34 = 6;
export const GUARD_PARRY_STAGGER_TICKS_V34 = 18;
export const GUARD_PARRY_TOUGHNESS_CHIP_V34 = 18;
export const GUARD_PARRY_DAMAGE_MULT_V34 = 0.05;
export const GUARD_BLOCK_DAMAGE_MULT_V34 = 0.3;

// V35 (Wave B1): Universal Leap active & Monk independent Ducking/Swaying stance constants
export const LEAP_BUFF_TICKS_V35 = 1200; // 20s @ 60Hz
export const LEAP_COOLDOWN_TICKS_V35 = 2400; // 40s @ 60Hz
export const LEAP_JUMP_VZ_MULT_V35 = 1.45; // 540 * 1.45 = 783 px/s
export const MONK_DUCKING_VX_V35 = 480;
export const MONK_SWAYING_VX_V35 = 440;
export const MONK_STANCE_DURATION_TICKS_V35 = 18;
export const MONK_SWAY_EVADE_TICKS_V35 = 4;
export const MONK_DUCK_HEIGHT_V35 = 62;

// Same ballistic arc in both simulators. Keep the launch facing even at a wall.
interface StepBody {
  x:number; z:number; vz:number; facing:Facing; state:ActionState; backstep?:Facing;
}
interface StepBodyV34 extends StepBody {
  backstepTicks?: number;
  backstepCutUsed?: boolean;
  backstepCdTicks?: number;
  landingRecoveryTicks?: number;
}
export function launchBackstep(body:StepBody) {
  body.backstep=body.facing;
  body.vz=270;
  body.state='jump';
}
export function advanceBackstep(body:StepBody, walkXMax = WALKABLE_X_MAX) {
  if(body.state!=='jump'||!body.backstep)return false;
  body.facing=body.backstep;
  body.x=clamp(body.x-body.backstep*300*FIXED_DT,WALKABLE_X_MIN,walkXMax);
  body.z+=body.vz*FIXED_DT;
  body.vz-=BASE_GRAVITY*FIXED_DT;
  if(body.z<=0) {
    body.z=body.vz=0;
    body.backstep=undefined;
    body.state='idle';
  }
  return true;
}

/**
 * V34 (WS-B B1): Enhanced backstep takeoff at z=18, vz=270, vx=-300 px/s.
 * Clears low sweeps immediately without full invulnerability.
 */
export function launchBackstepV34(body: StepBodyV34): void {
  body.backstep = body.facing;
  body.backstepTicks = 0;
  body.backstepCutUsed = false;
  body.z = BACKSTEP_START_Z_V34;
  body.vz = BACKSTEP_VZ_V34;
  body.state = 'jump';
}

/**
 * V34 (WS-B B1): Advance backstep with 24-tick horizontal cap; remaining descent falls straight down
 * without hard ground-snapping, then enters 2-tick landing recovery + 12-tick backstep cooldown.
 */
export function advanceBackstepV34(body: StepBodyV34, walkXMax = WALKABLE_X_MAX): { active: boolean; landed: boolean } {
  if (body.state !== 'jump' || !body.backstep) return { active: false, landed: false };
  body.facing = body.backstep;
  const nextTick = (body.backstepTicks ?? 0) + 1;
  body.backstepTicks = nextTick;
  if (nextTick <= BACKSTEP_HORIZ_MAX_TICKS_V34) {
    body.x = clamp(body.x - body.backstep * BACKSTEP_VX_V34 * FIXED_DT, WALKABLE_X_MIN, walkXMax);
  }
  body.z += body.vz * FIXED_DT;
  body.vz -= BASE_GRAVITY * FIXED_DT;
  if (body.z <= 0) {
    body.z = 0;
    body.vz = 0;
    body.backstep = undefined;
    body.backstepTicks = 0;
    body.backstepCutUsed = false;
    body.state = 'idle';
    body.landingRecoveryTicks = BACKSTEP_LAND_RECOVERY_TICKS_V34;
    body.backstepCdTicks = BACKSTEP_COOLDOWN_TICKS_V34;
    return { active: true, landed: true };
  }
  return { active: true, landed: false };
}

export const QUICK_REBOUND_TRIGGER_WINDOW_TICKS = 30;
export const QUICK_REBOUND_MAX_INVULN_TICKS = 90;
export const QUICK_REBOUND_RECOVERY_TICKS = 12;
export const QUICK_REBOUND_RECOVERY_TICKS_V34 = 6;
export const QUICK_REBOUND_BUFFER_OPEN_REMAINING_V34 = 3;
export const QUICK_REBOUND_CD_ARENA_V34 = 600;
export const QUICK_REBOUND_CD_PVE_V34 = 360;

export const APC_FLOATING_PROTECT_HP_RATIO = 0.28;
export const APC_STANDING_PROTECT_HP_RATIO = 0.35;
export const ARENA_FLOATING_PROTECT_HP_RATIO = 0.18;
export const ARENA_STANDING_PROTECT_HP_RATIO = 0.22;
export const APC_QUICK_REBOUND_DELAY_TICKS = 10;
export const APC_QUICK_REBOUND_RANGE_PX = 220;
export const APC_QUICK_REBOUND_INVULN_TICKS = 45;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** A visual contact in the overlap. A snapped grab can instead land on the nearest face of the target. */
export function hitContact(attack: AABB3D, hurt: AABB3D, facing: Facing, preferredZ?: number) {
  const overlap = (value:number, aMin:number, aMax:number, hMin:number, hMax:number) => {
    const lo=Math.max(aMin,hMin), hi=Math.min(aMax,hMax);
    return lo<=hi ? clamp(value,lo,hi) : clamp((aMin+aMax)/2,hMin,hMax);
  };
  return {
    x: overlap((hurt.xMin+hurt.xMax)/2-facing*(hurt.xMax-hurt.xMin)*.36,attack.xMin,attack.xMax,hurt.xMin,hurt.xMax),
    y: overlap((Math.max(attack.yMin,hurt.yMin)+Math.min(attack.yMax,hurt.yMax))/2,attack.yMin,attack.yMax,hurt.yMin,hurt.yMax),
    z: overlap(preferredZ ?? hurt.zMin+(hurt.zMax-hurt.zMin)*.64,attack.zMin,attack.zMax,hurt.zMin,hurt.zMax),
  };
}


/** Strict 3-axis AABB intersection test (X, Y, Z must all overlap). */
export function aabbOverlap3D(a: AABB3D, b: AABB3D): boolean {
  return (
    a.xMin <= b.xMax &&
    a.xMax >= b.xMin &&
    a.yMin <= b.yMax &&
    a.yMax >= b.yMin &&
    a.zMin <= b.zMax &&
    a.zMax >= b.zMin
  );
}

/** Build entity 3D Hurtbox; grounded Downed state shrinks Z height to [0, 22]. */
export function buildHurtbox(
  x: number,
  y: number,
  z: number,
  state: ActionState,
  halfW: number,
  halfY: number,
  height: number
): AABB3D {
  if (state === 'downed') {
    return {
      xMin: x - Math.max(38, halfW),
      xMax: x + Math.max(38, halfW),
      yMin: y - halfY,
      yMax: y + halfY,
      zMin: z,
      zMax: z + 22,
    };
  }
  return {
    xMin: x - halfW,
    xMax: x + halfW,
    yMin: y - halfY,
    yMax: y + halfY,
    zMin: z,
    zMax: z + height,
  };
}

/** Build player 3D Hurtbox using shared live height (96 standing / 46 during V34 Gunner slide). */
export function buildPlayerHurtbox(p: {
  x: number;
  y: number;
  z: number;
  state: ActionState;
  halfW?: number;
  halfY?: number;
  height?: number;
}): AABB3D {
  return buildHurtbox(
    p.x,
    p.y,
    p.z,
    p.state,
    p.halfW ?? 22,
    p.halfY ?? 16,
    p.height ?? PLAYER_STAND_HEIGHT,
  );
}

/** V34 (WS-B B1): Determine whether an attack hit event is eligible to connect against a grounded downed target. */
export function canHitDownedTargetV34(hit: SkillHitEvent, worldBox: AABB3D): boolean {
  if (hit.canHitDowned === true) return true;
  if (hit.canHitDowned === false || hit.isHighBasic) return false;
  return hit.hitbox.z[0] <= 15 && worldBox.zMin <= 15;
}

/** V34 (WS-B B1): Decaying OTG bounce velocity (launchZ * 0.75^n, up to 2 bounces). Returns 0 when cap reached. */
export function computeOtgBounceVzV34(
  rawLaunchZ: number,
  targetWeight: number,
  priorBounces: number,
): number {
  if (rawLaunchZ <= 0 || priorBounces >= OTG_MAX_BOUNCES_V34) return 0;
  const w = Math.max(0.4, targetWeight);
  return (rawLaunchZ * Math.pow(OTG_BOUNCE_DECAY_V34, priorBounces)) / w;
}

/** V34 (WS-B B1): Normal-mob gravity acceleration starting on the 12th airborne hit (+0.10/hit, capped at 2.0x). */
export function computeNormalMobGravityMultiplierV34(airHits: number): number {
  if (airHits < NORMAL_MOB_GRAVITY_START_HIT_V34) return 1.0;
  return clamp(
    1.0 + (airHits - NORMAL_MOB_GRAVITY_START_HIT_V34 + 1) * NORMAL_MOB_GRAVITY_STEP_V34,
    1.0,
    NORMAL_MOB_GRAVITY_CAP_V34,
  );
}

/** Transform local skill hitbox into world space, mirroring X when facing left. */
export function transformSkillHitbox(
  originX: number,
  originY: number,
  originZ: number,
  facing: Facing,
  local: RelativeHitbox,
  yRangeBonusPct = 0,
  rangeMult = 1.0,
  preserveNearEdge = false,
): AABB3D {
  const yScale = (1 + yRangeBonusPct / 100) * rangeMult;
  // A larger area must still cover the unmodified strike, including each
  // staggered fissure of a moving attack. Versioned callers opt into this.
  const x0 = local.x[0] * (preserveNearEdge && local.x[0]>0 ? 1 : rangeMult);
  const x1 = local.x[1] * (preserveNearEdge && local.x[1]<0 ? 1 : rangeMult);
  const xMin = facing === 1 ? originX + x0 : originX - x1;
  const xMax = facing === 1 ? originX + x1 : originX - x0;
  return {
    xMin,
    xMax,
    yMin: originY + local.y[0] * yScale,
    yMax: originY + local.y[1] * yScale,
    zMin: originZ + local.z[0],
    zMax: originZ + local.z[1] * rangeMult,
  };
}

/** Compute Hitstop ticks per FINAL-DESIGN.md §1.4 (weapon weight + crit bonus, clamped [0, 14]). */
export function computeHitstopTicks(
  weaponBaseStop: number,
  skillHitstopMult: number,
  isCrit: boolean,
  isProjectile = false
): { attackerTicks: number; defenderTicks: number } {
  const critMult = isCrit ? 1.25 : 1.0;
  const base = isProjectile ? 4 : weaponBaseStop;
  const raw = Math.round(base * skillHitstopMult * critMult);
  const attackerTicks = isProjectile ? 0 : clamp(raw, 0, 14);
  const heavyDefenderBoost = isProjectile
    ? 1.0
    : weaponBaseStop >= 9
      ? 1.25
      : weaponBaseStop >= 7
        ? 1.15
        : 1.0;
  const defenderTicks = clamp(Math.round(raw * heavyDefenderBoost), 0, 14);
  return { attackerTicks, defenderTicks };
}

/** Compute Hitstun ticks per FINAL-DESIGN.md §1.4: Base * (1200 / (1200 + HitRecovery)). */
export function computeHitstunTicks(
  baseStunTicks: number,
  weaponHitstunBonusPct: number,
  targetHitRecovery: number
): number {
  const adjusted = baseStunTicks * (1 + weaponHitstunBonusPct / 100);
  return Math.max(4, Math.round(adjusted * (1200 / (1200 + Math.max(0, targetHitRecovery)))));
}

/** Scale action tick duration by AttackSpeed or CastSpeed (fixed mode locks frame count). */
export function computeEffectiveTicks(
  baseTicks: number,
  speedPct: number,
  scalingMode: 'attack_speed' | 'cast_speed' | 'fixed'
): number {
  if (scalingMode === 'fixed') return baseTicks;
  const rate =
    scalingMode === 'attack_speed'
      ? 1 + clamp(speedPct / 100, -0.5, 1.5)
      : 1 + clamp(speedPct / 100, -0.5, 2.0);
  return Math.max(1, Math.ceil(baseTicks / rate));
}

/** Compute APC/Arena protection floating gravity acceleration factor once combo damage reaches threshold. */
export function computeFloatingGravityMultiplier(
  hasProtectionSystem: boolean,
  comboDamageTaken: number,
  maxHp: number,
  airHitsAfterCap: number,
  floatingThresholdRatio = APC_FLOATING_PROTECT_HP_RATIO
): number {
  if (!hasProtectionSystem || maxHp <= 0) return 1.0;
  if (comboDamageTaken / maxHp < floatingThresholdRatio) return 1.0;
  return clamp(1.0 + Math.max(1, airHitsAfterCap) * 0.35, 1.0, 3.5);
}

/** Determine whether an attack is a Back Attack (attack travel direction matches target facing). */
export function isBackAttackHit(attackerX: number, targetX: number, targetFacing: Facing): boolean {
  const attackDir: Facing = targetX >= attackerX ? 1 : -1;
  return attackDir === targetFacing;
}

/**
 * V34 (A-2): Step airborne gravity exactly once per tick while a player is locked in hard-CC
 * (freeze / stun / petrify / sleep), BEFORE the hard-CC early return.
 * - Freeze / petrify zeroes horizontal velocity (straight vertical fall).
 * - Landing while hard-CC is still active keeps the player grounded & locked without entering
 *   `downed` or granting downed invulnerability.
 */
export function stepHardCcAirborneGravityV34(
  body: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    state: ActionState;
    backstep?: Facing;
  },
  frozenOrPetrified: boolean,
  walkXMax = WALKABLE_X_MAX,
  gravMult = 1.0,
): boolean {
  if (frozenOrPetrified) {
    body.vx = 0;
    body.vy = 0;
    body.backstep = undefined;
  }
  if (body.z > 0 || body.vz > 0) {
    if (!frozenOrPetrified) {
      body.backstep = undefined;
      body.x = clamp(body.x + body.vx * FIXED_DT, WALKABLE_X_MIN, walkXMax);
      body.y = clamp(body.y + body.vy * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
    }
    body.z += body.vz * FIXED_DT;
    body.vz -= BASE_GRAVITY * gravMult * FIXED_DT;
    if (body.z <= 0) {
      body.z = 0;
      body.vz = 0;
      body.vx = 0;
      body.vy = 0;
      if (body.state === 'jump' || body.state === 'airborne') {
        body.state = 'idle';
      }
    }
    return true;
  }
  return false;
}

/**
 * V34 (A-3): Compute airborne juggle vertical velocity (`px/s`) on hit.
 * - Zero-launch (`launchZ <= 0`) hits against an already-airborne target apply a smooth
 *   exponentially decaying lift (200 -> 168 -> 141 -> ... -> floor 60 px/s) divided by weight,
 *   instead of hard-resetting to 210/220 px/s on every single hit.
 * - Positive launch (`launchZ > 0`) uses `launchZ / weight` (WS-B extends positive-launch decay here).
 */
export function computeAirLiftVzV34(
  launchZ: number,
  weight: number,
  airJuggleHits: number,
): number {
  const safeWeight = Math.max(0.1, weight);
  if (launchZ > 0) {
    return launchZ / safeWeight;
  }
  const n = Math.max(0, airJuggleHits);
  const decayedLift = Math.max(60, Math.round(200 * Math.pow(0.84, n)));
  return decayedLift / safeWeight;
}
