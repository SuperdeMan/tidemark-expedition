import type { AABB3D, CombatEvent, Facing, SkillDefinition, SkillHitEvent, Vec3, WeaponRules } from './types';
import { FIST_CHARGE, FIST_IMPACT, GAUNTLET } from './giantGauntlet';
import { TEMPEST_FINISH } from './tempest';
import { isCastingBeat } from './handCombat';

export function awakeningImpactShake(effect: string): readonly [number, number] | undefined {
  if (effect === FIST_IMPACT) return [7, 5];
  if (effect === TEMPEST_FINISH) return [5, 4];
}

export function skillContactShake(skill: SkillDefinition, hit: SkillHitEvent, rules: WeaponRules): readonly [number, number] | undefined {
  const specific = awakeningImpactShake(hit.vfxType);
  if (specific) return specific;
  const tier = awakeningTier(skill);
  if (rules >= 10 && tier && hit === skill.timeline.hits.at(-1)) return [4 + tier, 3 + tier];
}

export function awakeningTier(skill: Pick<SkillDefinition, 'slotKey'>): 0 | 1 | 2 | 3 {
  return skill.slotKey === 'R' ? 1 : skill.slotKey === 'T' ? 2 : skill.slotKey === 'Y' ? 3 : 0;
}

export const AWAKENING_DRILLS = {
  weapon_master: { skill: 'wm_storm_tempest', weapon: 'epic_wpn_balmung_85' },
  mechanic: { skill: 'mechanic_r', weapon: 'epic_wpn_mechanic_autogun_85' },
  striker: { skill: 'st_awakening_power_kick', weapon: 'epic_wpn_bates_glove_55' },
} as const;
export type AwakeningDrill = keyof typeof AWAKENING_DRILLS;

export function awakeningForm(id: string): AwakeningDrill | undefined {
  switch (id) {
    case AWAKENING_DRILLS.weapon_master.skill:
      return 'weapon_master';
    case AWAKENING_DRILLS.mechanic.skill:
      return 'mechanic';
    case AWAKENING_DRILLS.striker.skill:
      return 'striker';
  }
}

/** Desired contact height of the blade, stamping die or boot. hitContact clamps this to the actual overlap. */
export function awakeningContactZ(skill: SkillDefinition, hit: SkillHitEvent, originZ: number, scale = 1) {
  const final = hit === skill.timeline.hits.at(-1);
  switch (skill.id) {
    case AWAKENING_DRILLS.weapon_master.skill:
      return originZ + (final ? 45 : hit === skill.timeline.hits[0] ? 78 : 64);
    case AWAKENING_DRILLS.mechanic.skill:
      if (hit.vfxType === FIST_IMPACT) return originZ + GAUNTLET.height * scale;
      if (hit.vfxType === FIST_CHARGE) return originZ + 24;
      return originZ + (final ? 38 : 12);
    case AWAKENING_DRILLS.striker.skill:
      return originZ + (final ? 59 : 9);
  }
}

/** Called inside the active hit window, before collision resolution. A swing can miss or hit several foes. */
export function emitAttackBeat(
  events: CombatEvent[],
  skill: SkillDefinition,
  index: number,
  previousRaw: number,
  p: Vec3 & { facing: Facing },
  tick: number,
  bounds: AABB3D,
  rules: WeaponRules = 9,
) {
  if (previousRaw >= skill.timeline.hits[index].activeTicks[0]) return;
  const tier = awakeningTier(skill), effect = skill.timeline.hits[index].vfxType;
  if (!tier && (rules < 10 || !isCastingBeat(effect))) return;
  events.push({
    type: tier ? 'awakening_beat' : 'casting_release',
    vfxType: effect,
    tick,
    skillId: skill.id,
    hitIndex: index,
    x: p.x,
    y: p.y,
    z: p.z,
    facing: p.facing,
    attackBounds: bounds,
    awakeningTier: rules >= 10 ? tier : undefined,
    finalBeat: index === skill.timeline.hits.length - 1,
  });
}

export { emitAttackBeat as emitAwakeningBeat };
