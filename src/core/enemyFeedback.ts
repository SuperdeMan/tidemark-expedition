import type { AABB3D, ActiveTelegraph, Facing, Vec3 } from "./types";

/** Presentation data captured only after a primary hit passes invulnerability and boss guards. */
export interface EnemyImpact {
  tick: number;
  direction: Facing;
  weight: "light" | "heavy";
  stop: number;
  accent?: 'counter'|'break';
}

export function confirmedImpact(
  tick: number,
  direction: Facing,
  defenderStop: number,
  accent?: EnemyImpact['accent'],
): EnemyImpact {
  return {
    tick,
    direction,
    weight: defenderStop >= 7 || accent ? "heavy" : "light",
    ...(accent?{accent}:{}),
    stop: defenderStop,
  };
}

export interface DefeatedEnemy extends Vec3 {
  tick: number;
  uid: number;
  species: string;
  facing: Facing;
  height: number;
  weight: number;
  room: string;
  launch?: {vx:number; vz:number; stop:number};
}

/** Both the warning renderer and the active collision step use this same ground footprint. */
export function enemyAttackBox(
  origin: Vec3 & { facing: Facing },
  shape: ActiveTelegraph["shape"],
  offset: number,
  halfW: number,
  halfY: number,
  zMax: number,
): AABB3D {
  const cx = origin.x + (shape === "ring" ? 0 : origin.facing * offset);
  return {
    xMin: cx - halfW,
    xMax: cx + halfW,
    yMin: origin.y - halfY,
    yMax: origin.y + halfY,
    zMin: 0,
    zMax,
  };
}

export function attackTell(
  box: AABB3D,
  id: number,
  shape: ActiveTelegraph["shape"],
  icon: ActiveTelegraph["icon"],
  label: string,
  progress: number,
  facing: Facing,
): ActiveTelegraph {
  return {
    id,
    x: (box.xMin + box.xMax) / 2,
    y: (box.yMin + box.yMax) / 2,
    halfW: (box.xMax - box.xMin) / 2,
    halfY: (box.yMax - box.yMin) / 2,
    shape,
    style: "solid_danger",
    icon,
    label,
    progress: Math.min(1, Math.max(0, progress)),
    facing,
    zMax: box.zMax,
  };
}
