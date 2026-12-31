import { clamp, WORLD_WIDTH } from './physics';
import type { AABB3D, Facing } from './types';

export const FROST_LANE = {
  reachX: 336, reachY: 29, height: 26, windupTicks: 46, interruptRecovery: 78,
} as const;

export interface FrostLane {
  bounds: AABB3D;
  hpAfterStatuses: number;
}

/** The lane is fixed when the caster starts. Damage and the floor warning share this box. */
export function layFrostLane(x: number, y: number, facing: Facing, hp: number, worldWidth = WORLD_WIDTH): FrostLane {
  const tip = clamp(x + facing * FROST_LANE.reachX, 0, worldWidth);
  return {
    bounds: { xMin: Math.min(x,tip), xMax: Math.max(x,tip),
      yMin: y-FROST_LANE.reachY, yMax: y+FROST_LANE.reachY, zMin: 0, zMax: FROST_LANE.height },
    hpAfterStatuses: hp,
  };
}
