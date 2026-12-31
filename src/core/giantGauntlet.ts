import type { AABB3D, Facing, SkillDefinition } from './types';

export const FIST_CHARGE = 'gauntlet_induction';
export const FIST_IMPACT = 'gauntlet_knuckles';
export const GAUNTLET = { gateX: 91, reach: 424, height: 80, head: 100 } as const;
const unit = (n: number) => Math.max(0, Math.min(1, n));
function ease(n: number) {
  const t = unit(n);
  return t * t * (3 - 2 * t);
}

/** Local x of the leading knuckle. The mesh and the collision step sample the same function. */
export function gauntletFront(skill: SkillDefinition, raw: number): number {
  const charge = skill.timeline.hits[0].activeTicks[0],
    [start, end] = skill.timeline.hits.at(-1)!.activeTicks;
  const lip = GAUNTLET.gateX;
  if (raw < charge) return lip - 4;
  if (raw < start - 7) return lip - 4 + 72 * ease((raw - charge) / (start - 7 - charge));
  if (raw < start) return lip + 68 - 29 * ease((raw - start + 7) / 7);
  if (raw <= end)
    return lip + 39 + (GAUNTLET.reach - lip - 39) * ease((raw - start + 1) / Math.min(7, end - start + 1));
  return GAUNTLET.reach - (GAUNTLET.reach - lip + 5) * ease((raw - end) / 16);
}

export function sweepGauntletBox(
  box: AABB3D,
  p: { x: number; facing: Facing },
  scale: number,
  skill: SkillDefinition,
  prev: number,
  raw: number,
) {
  const a = gauntletFront(skill, prev),
    b = gauntletFront(skill, raw);
  const rear = Math.max(GAUNTLET.gateX, Math.min(a, b) - GAUNTLET.head);
  const x0 = p.x + p.facing * rear * scale,
    x1 = p.x + p.facing * Math.max(a, b) * scale;
  box.xMin = Math.min(x0, x1);
  box.xMax = Math.max(x0, x1);
}

export function legacyGauntlet(skill: SkillDefinition): SkillDefinition {
  const [start, finish] = skill.timeline.hits;
  return {
    ...skill,
    timeline: {
      ...skill.timeline,
      hits: [
        {
          ...start,
          activeTicks: [14, 22],
          hitbox: { x: [-180, 390], y: [-180, 180], z: [0, 180] },
          percentValue: 3344,
          basePoiseDamage: 23,
          hitstopMult: 1.1,
          hitstunTicks: 32,
          launch: { x: 60, y: 0, z: 160 },
          vfxType: 'awakening_tempest',
        },
        {
          ...finish,
          activeTicks: [40, 52],
          hitbox: { x: [-220, 450], y: [-180, 180], z: [0, 210] },
          percentValue: 5456,
          basePoiseDamage: 35,
          hitstopMult: 1.6,
          hitstunTicks: 46,
          launch: { x: 280, y: 0, z: 290 },
          vfxType: 'awakening_tempest',
        },
      ],
    },
  };
}
