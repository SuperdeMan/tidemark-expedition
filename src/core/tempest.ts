import { clamp, WALKABLE_X_MIN, WALKABLE_X_MAX, WALKABLE_Y_MIN, WALKABLE_Y_MAX } from './physics';
import type { AABB3D, Facing, SkillDefinition, Vec3 } from './types';

export const TEMPEST_PASS = 'tempest_crossing';
export const TEMPEST_FINISH = 'tempest_return';
type Foot = Pick<Vec3, 'x' | 'y'>;
type Subject = Vec3 & { hp: number; invulnTicks: number };
export interface TempestRoute {
  origin: Foot;
  center: Foot;
  facing: Facing;
  gates: Foot[];
}
const depths = [-0.7, 0.65, -0.82, 0.92, -0.53, 0.68, -0.48];
const unit = (n: number) => Math.max(0, Math.min(1, n));
function between(a: Foot, b: Foot, t: number) {
  const k = unit(t),
    s = k * k * (3 - 2 * k);
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
}
export function planTempest(
  p: Foot & { facing: Facing },
  targets: readonly Subject[],
  skill: SkillDefinition,
  walkXMax = WALKABLE_X_MAX,
  areaScale = 1,
): TempestRoute | undefined {
  if (skill.timeline.hits[0]?.vfxType !== TEMPEST_PASS) return;
  let focus: Subject | undefined,
    nearest = Infinity;
  for (const e of targets) {
    const dx = (e.x - p.x) * p.facing,
      dy = Math.abs(e.y - p.y);
    if (e.hp <= 0 || e.invulnTicks > 0 || e.z > 160 || dx < 0 || dx > 320*areaScale || dy > 100*areaScale) continue;
    const distance = dx + dy * 1.45;
    if (distance < nearest) {
      focus = e;
      nearest = distance;
    }
  }
  const center = {
    x: clamp(focus?.x ?? p.x + p.facing * 165, WALKABLE_X_MIN, walkXMax),
    y: clamp(focus?.y ?? p.y, WALKABLE_Y_MIN, WALKABLE_Y_MAX),
  };
  const gates = Array.from({ length: skill.swordArray?7:skill.timeline.hits.length + 1 }, (_, i) => ({
    x: clamp(center.x + p.facing * (i % 2 ? 1 : -1) * (i === 0 ? 90 : 100), WALKABLE_X_MIN, walkXMax),
    y: clamp(center.y + depths[i % depths.length] * 33, WALKABLE_Y_MIN, WALKABLE_Y_MAX),
  }));
  return { origin: { x: p.x, y: p.y }, center, facing: p.facing, gates };
}

/** Interpolate between planted turns. The field is fixed at cast time, including on an empty lane. */
export function tempestFoot(
  route: TempestRoute,
  skill: SkillDefinition,
  raw: number,
): Foot & { facing: Facing } {
  if(skill.swordArray){
    const face=route.facing,back=face===1?-1:1;
    if(raw<21)return {...between(route.origin,route.gates[0]!, (raw-3)/13),facing:face};
    if(raw<165){
      const leg=Math.floor((raw-21)/24);
      return {...between(route.gates[leg]!,route.gates[leg+1]!,((raw-21)%24)/24),
        facing:leg%2?back:face};
    }
    if(raw<185)return {...between(route.gates[6]!,route.center,(raw-165)/16),facing:face};
    return {...between(route.center,route.origin,(raw-185)/(skill.timeline.totalTicks-185)),facing:face};
  }
  const hits = skill.timeline.hits,
    first = hits[0].activeTicks[0] - 3;
  if (raw < first)
    return {
      ...between(route.origin, route.gates[0], (raw - 3) / Math.max(1, first - 3)),
      facing: route.facing,
    };
  for (const [i, h] of hits.entries()) {
    const start = h.activeTicks[0] - 3,
      end = h.activeTicks[1] + 1;
    const dir: Facing = i % 2 ? (route.facing === 1 ? -1 : 1) : route.facing;
    if (raw <= end)
      return { ...between(route.gates[i], route.gates[i + 1], (raw - start) / (end - start)), facing: dir };
  }
  const recovery = hits.at(-1)!.activeTicks[1] + 3;
  const dir: Facing =
    hits.length % 2 === 0 && raw < recovery + 3 ? (route.facing === 1 ? -1 : 1) : route.facing;
  return {
    ...between(
      route.gates[hits.length],
      route.origin,
      (raw - recovery) / Math.max(1, skill.timeline.totalTicks - recovery),
    ),
    facing: dir,
  };
}

export function appendTempestHash(words: number[], route: TempestRoute | undefined) {
  if (route)
    words.push(
      route.facing,
      Math.round(route.origin.x * 1e6),
      Math.round(route.origin.y * 1e6),
      Math.round(route.center.x * 1e6),
      Math.round(route.center.y * 1e6),
    );
}

/** Include the piece of the path crossed since the preceding simulation tick in this blade sweep. */
export function sweepTempestBox(
  box: AABB3D,
  p: Foot,
  route: TempestRoute,
  skill: SkillDefinition,
  previousRaw: number,
): void {
  const previous = tempestFoot(route, skill, previousRaw),
    dx = previous.x - p.x,
    dy = previous.y - p.y;
  box.xMin += Math.min(0, dx);
  box.xMax += Math.max(0, dx);
  box.yMin += Math.min(0, dy);
  box.yMax += Math.max(0, dy);
}

export function legacyTempest(skill: SkillDefinition): SkillDefinition {
  const base = skill.timeline.hits[0];
  const beats = [
    { start: 16, end: 22, power: 1850, poise: 24, stop: 0.85, lift: 220, push: 0 },
    { start: 34, end: 40, power: 2150, poise: 26, stop: 0.9, lift: 240, push: 0 },
    { start: 54, end: 62, power: 4800, poise: 48, stop: 1.6, lift: 440, push: 300 },
  ];
  return {
    ...skill,
    timeline: {
      ...skill.timeline,
      totalTicks: 78,
      superArmorTicks: [1, 74],
      invulnTicks: [1, 66],
      hits: beats.map((b, i) => ({
        ...base,
        activeTicks: [b.start, b.end],
        hitbox:
          i === 2
            ? { x: [-320, 460], y: [-200, 200], z: [0, 240] }
            : { x: [-280, 420], y: [-180, 180], z: [0, 220] },
        percentValue: b.power,
        basePoiseDamage: b.poise,
        hitstopMult: b.stop,
        hitstunTicks: i === 2 ? 36 : 32,
        launch: { x: b.push, y: 0, z: b.lift },
        vfxType: i === 2 ? 'awakening_finale' : 'awakening_storm',
      })),
    },
  };
}
