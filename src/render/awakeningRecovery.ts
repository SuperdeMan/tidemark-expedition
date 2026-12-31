import { tempestFoot } from '@core/tempest';
import type { Vec3 } from '@core/types';
import type { PoseState } from './lorienDuelist';

/** The encounter is already settled. Complete the actor's follow-through on the display clock only. */
export function awakeningRecovery(
  p: PoseState,
  pos: Vec3,
  elapsed: number,
): { pose: PoseState; pos: Vec3 } {
  const skill = p.activeSkill;
  if (!elapsed || p.state !== 'skill' || !skill || (!p.tempestRoute && p.gauntletScale === undefined))
    return { pose: p, pos };
  const skillTick = Math.min(
    p.skillEffectiveTotalTicks,
    p.skillTick + Math.max(0, elapsed - p.hitstopTicks),
  );
  const raw = Math.round((skillTick * p.skillRawTotalTicks) / Math.max(1, p.skillEffectiveTotalTicks));
  const foot = p.tempestRoute ? tempestFoot(p.tempestRoute, skill, raw) : undefined;
  const end = skillTick === p.skillEffectiveTotalTicks;
  return {
    pose: {
      ...p,
      skillTick,
      activeSkill: end ? null : skill,
      state: end ? 'idle' : 'skill',
      facing: foot?.facing ?? p.facing,
      invulnTicks: Math.max(0, p.invulnTicks - elapsed),
      hitstopTicks: Math.max(0, p.hitstopTicks - elapsed),
    },
    pos: foot ? { x: foot.x, y: foot.y, z: pos.z } : pos,
  };
}
