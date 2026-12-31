import {
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
  WORLD_WIDTH,
  clamp,
} from './physics';
import { hasActiveStatus } from './statusRules';
import type { ActiveStatusInstance, Facing } from './types';

export const AFFIX_CONSTANTS = {
  FIERY_BURN_TICKS: 120,
  FIERY_COOLDOWN_TICKS: 180,
  VAMPIRIC_LIFESTEAL_RATIO: 0.2,
  VAMPIRIC_REGEN_PERIOD_TICKS: 120,
  VAMPIRIC_REGEN_HP_RATIO: 0.01,
  EXPLOSIVE_FUSE_TICKS: 108,
  EXPLOSIVE_RADIUS_PX: 120,
  EXPLOSIVE_PUSH_PX: 160,
  EXPLOSIVE_MOB_PCT: 0.15,
  EXPLOSIVE_BOSS_PCT: 0.01,
  ICY_AURA_COOLDOWN_TICKS: 240,
  ICY_AURA_TELEGRAPH_TICKS: 45,
  ICY_AURA_RADIUS_PX: 150,
  ICY_AURA_SLOW_TICKS: 120,
  LIGHTNING_SHELL_HITS_REQUIRED: 3,
  LIGHTNING_SHELL_TELEGRAPH_TICKS: 45,
  LIGHTNING_SHELL_RADIUS_PX: 70,
  LIGHTNING_SHELL_COOLDOWN_TICKS: 180,
  LIGHTNING_SHELL_SHOCK_TICKS: 360,
  DARK_BLIND_TRIGGER_RANGE_PX: 240,
  DARK_BLIND_TELEGRAPH_TICKS: 36,
  DARK_BLIND_WIDTH_PX: 160,
  DARK_BLIND_HEIGHT_PX: 80,
  DARK_BLIND_DURATION_TICKS: 120,
  DARK_BLIND_COOLDOWN_TICKS: 300,
  BLINK_STEP_MIN_DIST_PX: 240,
  BLINK_STEP_MAX_DIST_PX: 420,
  BLINK_STEP_SIDE_OFFSET_PX: 90,
  BLINK_STEP_TELEGRAPH_TICKS: 36,
  BLINK_STEP_COOLDOWN_TICKS: 240,
  GRAVITY_WELL_COOLDOWN_TICKS: 360,
  GRAVITY_WELL_TELEGRAPH_TICKS: 48,
  GRAVITY_WELL_PULL_TICKS: 60,
  GRAVITY_WELL_RADIUS_PX: 160,
  GRAVITY_WELL_PULL_PX_PER_TICK: 2,
  GRAVITY_WELL_CENTER_IMMOB_RADIUS_PX: 40,
  GRAVITY_WELL_IMMOB_TICKS: 60,
  BOSS_MIN_TELEGRAPH_TICKS: 33,
} as const;

export type AffixHazardKind =
  | 'icy_aura'
  | 'lightning_shell'
  | 'dark_blind'
  | 'blink_step'
  | 'gravity_well';

export interface ActiveAffixHazard {
  id: number;
  kind: AffixHazardKind;
  sourceUid: number;
  sourceName: string;
  x: number;
  y: number;
  originX?: number;
  originY?: number;
  facing: Facing;
  radiusPx: number;
  halfW?: number;
  halfY?: number;
  phase: 'telegraph' | 'active';
  remainingTicks: number;
  maxTicks: number;
  damage: number;
  consumesToken: boolean;
  threatOwnerKey?: string;
}

export interface ExplosiveCorpseBomb {
  id: number;
  sourceUid: number;
  sourceName: string;
  x: number;
  y: number;
  createdTick?: number;
  deferred?: boolean;
  remainingTicks: number;
  maxTicks: number;
  radiusPx: number;
  playerDamage: number;
  pushed: boolean;
  threatOwnerKey?: string;
}

export interface EnemyAffixRuntimeState {
  fieryCooldownUntil: number;
  vampiricRegenTimer: number;
  vampiricBlocked: boolean;
  icyAuraCooldown: number;
  lightningShellCharges: number;
  lightningShellCooldown: number;
  darkBlindCooldown: number;
  blinkStepCooldown: number;
  gravityWellCooldown: number;
}

export function createEnemyAffixRuntimeState(): EnemyAffixRuntimeState {
  return {
    fieryCooldownUntil: 0,
    vampiricRegenTimer: AFFIX_CONSTANTS.VAMPIRIC_REGEN_PERIOD_TICKS,
    vampiricBlocked: false,
    icyAuraCooldown: 90,
    lightningShellCharges: 0,
    lightningShellCooldown: 0,
    darkBlindCooldown: 90,
    blinkStepCooldown: 90,
    gravityWellCooldown: 120,
  };
}

/** Check whether Vampiric healing is suppressed by active Bleeding or Poison. */
export function isVampiricHealingBlocked(statuses: readonly ActiveStatusInstance[]): boolean {
  return hasActiveStatus(statuses, 'bleeding') || hasActiveStatus(statuses, 'poison');
}

/** Compute Vampiric lifesteal heal on player hit (0 if dead or blocked by bleed/poison). */
export function computeVampiricHitHeal(
  enemyHp: number,
  enemyMaxHp: number,
  actualPlayerHpLost: number,
  statuses: readonly ActiveStatusInstance[]
): number {
  if (enemyHp <= 0 || actualPlayerHpLost <= 0 || isVampiricHealingBlocked(statuses)) return 0;
  const raw = Math.floor(actualPlayerHpLost * AFFIX_CONSTANTS.VAMPIRIC_LIFESTEAL_RATIO);
  return Math.min(enemyMaxHp - enemyHp, Math.max(0, raw));
}

/** Compute Vampiric periodic 1% maxHP regen (0 if full HP, dead, or blocked by bleed/poison). */
export function computeVampiricPeriodicHeal(
  enemyHp: number,
  enemyMaxHp: number,
  statuses: readonly ActiveStatusInstance[]
): number {
  if (enemyHp <= 0 || enemyHp >= enemyMaxHp || isVampiricHealingBlocked(statuses)) return 0;
  const raw = Math.max(1, Math.floor(enemyMaxHp * AFFIX_CONSTANTS.VAMPIRIC_REGEN_HP_RATIO));
  return Math.min(enemyMaxHp - enemyHp, raw);
}

/**
 * Compute a legal Blink Step destination 90px to the side of the player,
 * strictly inside walkable bounds, on-screen, and never overlapping player coordinates.
 */
export function computeBlinkStepDestination(
  enemyX: number,
  playerX: number,
  playerY: number,
  walkXMax = WALKABLE_X_MAX,
  worldWidth = WORLD_WIDTH,
  viewportLeft = 0,
  viewportRight = worldWidth,
): { x: number; y: number } | null {
  const preferSide: Facing = enemyX <= playerX ? 1 : -1;
  const candidates: Array<{ x: number; y: number }> = [
    { x: playerX + preferSide * AFFIX_CONSTANTS.BLINK_STEP_SIDE_OFFSET_PX, y: playerY },
    { x: playerX - preferSide * AFFIX_CONSTANTS.BLINK_STEP_SIDE_OFFSET_PX, y: playerY },
  ];
  const minX = Math.max(WALKABLE_X_MIN + 24, viewportLeft + 80);
  const maxX = Math.min(walkXMax - 24, viewportRight - 80);
  const clampedY = clamp(playerY, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);

  for (const c of candidates) {
    if (c.x >= minX && c.x <= maxX && Math.abs(c.x - playerX) >= 48) {
      return { x: c.x, y: clampedY };
    }
  }
  return null;
}

/** Check if player position lies inside Dark Blind's frontal 160x80 rectangle. */
export function isInsideDarkBlindRect(
  originX: number,
  originY: number,
  facing: Facing,
  targetX: number,
  targetY: number
): boolean {
  const dx = (targetX - originX) * facing;
  const dy = Math.abs(targetY - originY);
  return dx >= 0 && dx <= AFFIX_CONSTANTS.DARK_BLIND_WIDTH_PX && dy <= AFFIX_CONSTANTS.DARK_BLIND_HEIGHT_PX / 2;
}

/** Skills explicitly authorized to kick/push an explosive corpse bomb 160px once (§4.2). */
export const EXPLOSIVE_BOMB_PUSH_SKILLS: ReadonlySet<string> = new Set([
  'st_beat_drive',
  'asura_h',
]);

/** Push an unpushed explosive corpse bomb 160px along attack direction, preserving remaining fuse ticks. */
export function pushExplosiveCorpseBomb(bomb: ExplosiveCorpseBomb, facing: Facing, walkXMax = WALKABLE_X_MAX): boolean {
  if (bomb.pushed || bomb.remainingTicks <= 0) return false;
  bomb.x = clamp(bomb.x + facing * AFFIX_CONSTANTS.EXPLOSIVE_PUSH_PX, WALKABLE_X_MIN, walkXMax);
  bomb.pushed = true;
  return true;
}

/** Pull player inward by at most 2px/tick toward gravity well center if inside radius and vulnerable. */
export function applyGravityWellPullTick(
  player: { x: number; y: number; invulnTicks: number; state: string },
  well: { x: number; y: number; radiusPx: number },
  walkXMax = WALKABLE_X_MAX,
): boolean {
  if (player.invulnTicks > 0 || player.state === 'quick_rebound') return false;
  const dx = well.x - player.x;
  const dy = well.y - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist > well.radiusPx || dist < 1e-3) return false;
  const step = Math.min(AFFIX_CONSTANTS.GRAVITY_WELL_PULL_PX_PER_TICK, dist);
  player.x = clamp(player.x + (dx / dist) * step, WALKABLE_X_MIN, walkXMax);
  player.y = clamp(player.y + (dy / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
  return true;
}

/** Check if an enemy's hurtbox is completely inside the visible viewport [viewportLeft, viewportRight]. */
export function isEnemyOnScreenForHazard(
  x: number,
  hurtboxHalfW: number,
  viewportLeft = 0,
  viewportRight = WORLD_WIDTH,
): boolean {
  return x - hurtboxHalfW >= viewportLeft && x + hurtboxHalfW <= viewportRight;
}
