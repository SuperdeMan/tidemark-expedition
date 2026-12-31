import { clamp, WALKABLE_X_MAX, WALKABLE_X_MIN, WALKABLE_Y_MAX, WALKABLE_Y_MIN } from './physics';
import type { ActionState, Facing, SkillDefinition, StatusType, Vec3 } from './types';

export const KICK_STAMP = 'kick_gather_stamp';
export const KICK_RELEASE = 'kick_gather_release';
export const KICK_DRAW = {
  start: 4,
  centerX: 40,
  radiusX: 335,
  radiusY: 148,
  pocketX: 92,
  pocketHalfW: 16,
  pocketHalfY: 16,
  heavyWeight: 1.4,
} as const;

export interface KickDrawSample {
  tick: number;
  dx: number;
  dy: number;
  resisted: boolean;
}
interface DrawTarget extends Vec3 {
  def: { weight: number; anchored: boolean };
  hp: number;
  state: ActionState;
  invulnTicks: number;
  hitstopTicks: number;
  statuses: readonly { type: StatusType; remainingTicks: number }[];
  kickDraw?: KickDrawSample;
}

export function kickResistant(target: DrawTarget): boolean {
  return (
    target.def.anchored ||
    target.def.weight >= KICK_DRAW.heavyWeight ||
    target.statuses.some((s) => s.remainingTicks > 0 && (s.type === 'freeze' || s.type === 'petrify'))
  );
}

export function inKickWindup(skill: SkillDefinition, raw: number): boolean {
  return (
    skill.timeline.hits[0]?.vfxType === KICK_STAMP &&
    raw >= KICK_DRAW.start &&
    raw < skill.timeline.hits[skill.timeline.hits.length - 1].activeTicks[0]
  );
}

/** One advancing skill tick. Pull in the ground plane toward the near edge of a small pocket. */
export function drawKickTarget(
  target: DrawTarget,
  p: Vec3 & { facing: Facing },
  raw: number,
  tick: number,
  armored = false,
  speed = 1,
  walkXMax = WALKABLE_X_MAX,
  areaScale = 1,
): void {
  if (
    target.hp <= 0 ||
    target.hitstopTicks > 0 ||
    target.invulnTicks > 0 ||
    target.z > 0 ||
    target.state === 'airborne' ||
    target.state === 'downed' ||
    target.state === 'quick_rebound' ||
    target.state === 'grabbed'
  )
    return;
  const offsetX = (target.x - p.x - p.facing * KICK_DRAW.centerX) / (KICK_DRAW.radiusX*areaScale);
  const offsetY = (target.y - p.y) / (KICK_DRAW.radiusY*areaScale);
  if (offsetX * offsetX + offsetY * offsetY > 1) return;
  if (armored || kickResistant(target)) {
    target.kickDraw = { tick, dx: 0, dy: 0, resisted: true };
    return;
  }
  const centerX = clamp(p.x + p.facing * KICK_DRAW.pocketX, WALKABLE_X_MIN, walkXMax);
  const destX = clamp(
    clamp(target.x, centerX - KICK_DRAW.pocketHalfW, centerX + KICK_DRAW.pocketHalfW),
    WALKABLE_X_MIN,
    walkXMax,
  );
  const destY = clamp(
    clamp(target.y, p.y - KICK_DRAW.pocketHalfY, p.y + KICK_DRAW.pocketHalfY),
    WALKABLE_Y_MIN,
    WALKABLE_Y_MAX,
  );
  const dx = destX - target.x,
    dy = destY - target.y;
  const distance = Math.hypot(dx, dy * 1.35);
  const maxStep = speed*(4.8 + Math.min(raw, 36) * 0.105) / Math.max(0.8, target.def.weight);
  const fraction = distance > maxStep ? maxStep / distance : 1;
  const stepX = dx * fraction,
    stepY = dy * fraction;
  target.x += stepX;
  target.y += stepY;
  target.kickDraw = { tick, dx: stepX, dy: stepY, resisted: false };
}

/** Rules 1–6 used the advancing two-wide-hit version of the first awakening. */
export function legacyPowerKick(skill: SkillDefinition): SkillDefinition {
  const [stamp, kick] = skill.timeline.hits;
  return {
    ...skill,
    timeline: {
      ...skill.timeline,
      dashVelocityX: 180,
      hits: [
        {
          ...stamp,
          vfxType: 'awakening_tempest',
          hitbox: { x: [-280, 420], y: [-160, 160], z: [0, 160] },
          launch: { x: -30, y: 0, z: 140 },
        },
        {
          ...kick,
          vfxType: 'awakening_tempest',
          hitbox: { x: [-180, 480], y: [-170, 170], z: [0, 190] },
          launch: { x: 360, y: 0, z: 300 },
        },
      ],
    },
  };
}
