import type { Graphics } from 'pixi.js';
import { gripRow, isDevicePlacement, isHandBeat, isSidearmShot, type HandWeapon } from '@core/handCombat';
import type { Facing, Vec3, WeaponSubType } from '@core/types';
import { actorScale } from './actorScale';
import type { PlayableJobId } from '@core/progression';
import type { PoseState } from './lorienDuelist';
import { handProp } from './worldLooks';
import { fitWeapon } from './weaponFit';

const HAND_FRAME_START = 12;
const guardAngles = { revolver: 0.4, auto_gun: -0.14, boxing_glove: -0.43, gauntlet: 0.62 };
export function handGuard(job: string, sub: WeaponSubType) {
  const row = gripRow(job, sub);
  return row === undefined
    ? null
    : { row, angle: sub === 'gauntlet' && job === 'grappler' ? 2.45 : guardAngles[sub as HandWeapon] };
}
function contactPose(effect: string, row: number) {
  switch (effect) {
    case 'hand_mitt_cross':
      return 8;
    case 'hand_mitt_step':
      return 9;
    case 'hand_brace_press':
      return 10;
    default:
      return row * 4 + 2;
  }
}
function contactAngle(sub: WeaponSubType, effect: string) {
  if (effect === 'hand_mitt_step' || effect === 'hand_brace_press') return -0.19;
  if (sub === 'boxing_glove') return -0.04;
  return sub === 'gauntlet' ? 0.015 : sub === 'revolver' ? -0.035 : -0.01;
}
export function handMotion(job: string, sub: WeaponSubType, p: PoseState) {
  const guard = handGuard(job, sub);
  if (!guard) return null;
  const base = guard.row * 4,
    idle = { pose: HAND_FRAME_START + base, angle: guard.angle, hide: false, trail: 0, lean: 0 };
  if (p.state === 'idle') return idle;
  const skill = p.activeSkill;
  if (p.state !== 'skill' || !skill) return null;
  const raw = Math.round((p.skillTick * p.skillRawTotalTicks) / Math.max(1, p.skillEffectiveTotalTicks));
  if (job === 'mechanic' && isDevicePlacement(skill.id))
    return {
      ...idle,
      pose: HAND_FRAME_START + (raw < skill.timeline.totalTicks * 0.7 ? 10 : 11),
      hide: true,
    };
  const hits = skill.timeline.hits;
  const lift=skill.id==='rg_barbecue_launch' && (sub==='revolver'||sub==='auto_gun');
  if (!lift && !isHandBeat(hits[0]?.vfxType)) return null;
  if(!hits.length)return null;
  const stage = hits.findIndex((h, i) => i === hits.length - 1 || raw <= h.activeTicks[1] + 1);
  const beat = hits[stage],
    [start, end] = beat.activeTicks;
  const shot = lift || isSidearmShot(beat.vfxType);
  if (raw < start) {
    if (raw < 2) return idle;
    const angle =
      sub === 'revolver'
        ? -0.39
        : sub === 'auto_gun'
          ? -0.18
          : sub === 'gauntlet'
            ? job === 'grappler'
              ? -1.02
              : 0.62
            : -0.5;
    return { ...idle, pose: HAND_FRAME_START + base + 1, angle, lean: sub === 'gauntlet' ? -0.045 : 0 };
  }
  const active = contactPose(beat.vfxType, guard.row),
    angle = contactAngle(sub, beat.vfxType);
  if (raw <= end) {
    const recoil = shot ? Math.min(1, (raw - start) / 2) * (lift ? 0.5 : sub === 'revolver' ? 0.36 : 0.08) : 0;
    const lean = shot ? 0 : sub === 'gauntlet' ? 0.07 : beat.vfxType === 'hand_mitt_cross' ? 0.065 : 0.02;
    return { ...idle, pose: HAND_FRAME_START + active, angle: angle - recoil, lean, trail: shot ? 0 : 1 };
  }
  const remaining = skill.timeline.totalTicks - end;
  if (stage === hits.length - 1 && raw - end > remaining * 0.8) return idle;
  const follow = beat.vfxType === 'hand_fire_aim' ? 9 : beat.vfxType === 'hand_brace_press' ? 11 : base + 3;
  const u = Math.min(1, (raw - end) / Math.max(3, remaining * 0.65));
  const peak = sub === 'revolver' ? -0.6 : sub === 'auto_gun' ? -0.24 : sub === 'gauntlet' ? 0.7 : -0.57;
  return {
    ...idle,
    pose: HAND_FRAME_START + follow,
    angle: peak + (guard.angle - peak) * u,
    trail: shot ? 0 : Math.max(0, 1 - (raw - end) / 3),
  };
}

/** Barrel coordinates come from the same registered hand, equipment pivot and contact angle as the actor. */
export function shotMuzzle(
  job: PlayableJobId,
  sub: WeaponSubType,
  effect: string,
  grips: readonly (readonly number[])[],
  aspect: number,
  point: Vec3,
  facing: Facing,
  weaponId?: string,
) {
  const guard = handGuard(job, sub);
  const mount=weaponId ? fitWeapon(job,sub,weaponId,{width:1,height:aspect}) : undefined;
  const prop=mount?.hand??handProp(sub);
  const scale=actorScale(job);
  if (!guard || !prop) return { x: point.x + facing * 47*scale, y: point.y - point.z - 67*scale };
  const [gx, gy] = grips[HAND_FRAME_START + contactPose(effect, guard.row)],
    a = contactAngle(sub, effect);
  const width=mount?.width??prop.width;
  const dx = width * (0.99 - prop.gripX),
    dy = width * aspect * ((prop.muzzleY ?? (sub === 'revolver' ? 0.3 : 0.29)) - prop.gripY);
  return {
    x: point.x + facing * scale * (gx + dx * Math.cos(a) - dy * Math.sin(a)),
    y: point.y - point.z + scale * (gy + dx * Math.sin(a) + dy * Math.cos(a)),
  };
}

export function fistStreak(g: Graphics, sub: WeaponSubType, x: number, y: number, alpha: number) {
  const heavy = sub === 'gauntlet',
    length = heavy ? 39 : 27,
    color = heavy ? 0x93c8df : 0xffc389;
  for (const offset of [-5, 3]) {
    g.moveTo(x - length, y + offset + 3)
      .quadraticCurveTo(x - length * 0.43, y + offset + 1, x - 5, y + offset)
      .stroke({ color, width: heavy ? 2.8 : 1.6, alpha: alpha * (offset < 0 ? 0.72 : 0.46) });
  }
}
