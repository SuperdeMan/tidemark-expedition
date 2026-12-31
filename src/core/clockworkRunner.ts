import { caption } from './displayNames';
import { clamp, FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX, WALKABLE_Y_MIN, WALKABLE_Y_MAX } from './physics';
import type { Facing, Vec3 } from './types';

export interface ClockworkRunner extends Vec3 {
  id: number;
  kind: 'rx78_runner';
  label: string;
  remainingTicks: number;
  fireCooldownTicks: number;
  damageValue: number;
}
export function runnerBaseDamage(magicAttack: number, level: number) {
  return Math.max(280, Math.round(magicAttack * (1 + level * 0.08) * 2.2));
}
export const runnerDamage = (power: number) => Math.round(power * 1.15);
export function deployRunner(
  id: number,
  p: Vec3 & { facing: Facing },
  power: number,
  armingTicks = 7,
  walkXMax = WALKABLE_X_MAX,
): ClockworkRunner {
  return {
    id,
    kind: 'rx78_runner',
    label: caption("巡蜂 追击者"),
    x: clamp(p.x + p.facing * 42, WALKABLE_X_MIN + 20, walkXMax - 20),
    y: p.y,
    z: 0,
    remainingTicks: 300,
    fireCooldownTicks: armingTicks,
    damageValue: runnerDamage(power),
  };
}
export function advanceRunner(
  bot: Pick<ClockworkRunner, 'x' | 'y' | 'fireCooldownTicks'>,
  target: Vec3,
  usesArming: boolean,
  speed=1,
  walkXMax = WALKABLE_X_MAX,
) {
  if (usesArming && bot.fireCooldownTicks > 0) {
    bot.fireCooldownTicks--;
    return false;
  }
  const dx = target.x - bot.x,
    dy = target.y - bot.y,
    dist = Math.hypot(dx, dy);
  if (dist <= 44) return true;
  bot.x = clamp(bot.x + (dx / dist) * 240 * speed * FIXED_DT, WALKABLE_X_MIN, walkXMax);
  bot.y = clamp(bot.y + (dy / dist) * 165 * speed * FIXED_DT, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
  return false;
}
export function inRunnerBurst(
  bot: { x: number; y: number },
  target: Vec3 & { hp: number; invulnTicks: number },
) {
  return (
    target.hp > 0 &&
    target.invulnTicks <= 0 &&
    target.z <= 135 &&
    Math.hypot(target.x - bot.x, target.y - bot.y) <= 135
  );
}
