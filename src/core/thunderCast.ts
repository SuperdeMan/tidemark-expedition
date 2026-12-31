import { aabbOverlap3D, clamp } from './physics';
import type { AABB3D } from './types';

// Measured in 60 Hz simulation ticks and world-space pixels.
export const THUNDER_CAST = {
  trackingTicks: 30,
  lockedTicks: 36,
  halfW: 55,
  halfY: 29,
  height: 720,
  reachX: 470,
  reachY: 150,
  interruptRecovery: 90,
} as const;

/** A cast belongs to its living caster until release. Ground marks never deal damage themselves. */
export interface ThunderCast {
  x: number;
  y: number;
  locked: boolean;
  hpAfterStatuses: number;
}

export function thunderColumn(cast: ThunderCast): AABB3D {
  return {
    xMin: cast.x - THUNDER_CAST.halfW,
    xMax: cast.x + THUNDER_CAST.halfW,
    yMin: cast.y - THUNDER_CAST.halfY,
    yMax: cast.y + THUNDER_CAST.halfY,
    zMin: 0,
    zMax: THUNDER_CAST.height,
  };
}

/** A hurtbox overlapping only the corner of the enclosing rectangle is outside the ellipse. */
export function thunderHits(cast: ThunderCast, bounds: AABB3D, hurt: AABB3D): boolean {
  if (!aabbOverlap3D(bounds, hurt)) return false;
  const dx = (clamp(cast.x, hurt.xMin, hurt.xMax) - cast.x) / THUNDER_CAST.halfW;
  const dy = (clamp(cast.y, hurt.yMin, hurt.yMax) - cast.y) / THUNDER_CAST.halfY;
  return dx * dx + dy * dy <= 1;
}
