import { handActor } from '@core/handCombat';
import { comboAtlasURL, comboCells, skillAtlasURL } from './skillAtlas';
import {
  resolveClassSkillsForLoadout,
  resolveWeaponForClass,
  type CombatSimulation,
  type SimulationConfigData,
} from '@core/simulation';
import type { ClassId, WeaponRules } from '@core/types';
import { sceneBySkill } from './apparitionScore';
import {resolveJobActorUrl,resolveJobCoatUrl,resolveJobLocomotionUrls,resolveJobStanceUrl} from './artRegistry';
import { ENEMY_ATLASES, resolveEnemyArtId } from './enemyMotion';
import { BRUSHES, DOJO_SCENERY, artURL, gearURL, sceneURL } from './worldLooks';

export interface DojoLoadoutSpec {
  classId: ClassId;
  /** Deduplicated weapon IDs required (includes both current and queued weapon during mid-swing swaps). */
  weaponIds: string[];
  /** Assembled skill IDs for this class and selected forms (constrains apparition loading). */
  skillIds: string[];
  /** Dojo target enemy IDs. */
  enemyIds: string[];
  /** Scene keys (always ['dojo']). */
  scenes: string[];
}

export interface DojoLoadoutOverrides {
  classId?: ClassId;
  /** Replace/append specific weapon IDs; when swapping weapon on the SAME class, keep current weapon too for queuedWeapon safety. */
  weaponId?: string;
  extraWeaponIds?: readonly string[];
  selectedTechniques?: readonly string[];
  keepCurrentWeapon?: boolean;
}

/** Build a pure, side-effect-free Dojo asset loadout for a given class + weapon + skill assembly. */
export function buildDojoLoadout(
  data: SimulationConfigData,
  params: {
    classId: ClassId;
    weaponIds: readonly string[];
    skillIds: readonly string[];
  }
): DojoLoadoutSpec {
  const uniqueWeapons = [...new Set(params.weaponIds.filter(Boolean))].sort();
  const uniqueSkills = [...new Set(params.skillIds.filter(Boolean))].sort();
  const enemyIds = data.targets.map((t) => t.id);
  return {
    classId: params.classId,
    weaponIds: uniqueWeapons,
    skillIds: uniqueSkills,
    enemyIds,
    scenes: ['dojo'],
  };
}

/**
 * Pure side-effect-free loadout builder reading the live `CombatSimulation` instance
 * (works identically for normal Dojo, mentor trials, curriculum drills, studio return, and `dojo_sim` replay).
 */
export function buildDojoLoadoutFromSim(
  sim: CombatSimulation,
  overrides: DojoLoadoutOverrides = {}
): DojoLoadoutSpec {
  const targetClass: ClassId = overrides.classId ?? sim.player.classId;
  const sameClass = targetClass === sim.player.classId;
  const selectedTechniques = overrides.selectedTechniques ?? sim.selectedTechniques;
  const weaponRules: WeaponRules = sim.weaponRules;

  const skills =
    sameClass && overrides.selectedTechniques === undefined
      ? sim.classPack.skills
      : resolveClassSkillsForLoadout(
          sim.data,
          targetClass,
          selectedTechniques,
          weaponRules
        );

  const weapons = new Set<string>();
  if (overrides.weaponId) {
    weapons.add(overrides.weaponId);
    if (overrides.keepCurrentWeapon ?? sameClass) {
      weapons.add(sim.weapon.id);
      if (sim.queuedWeapon) weapons.add(sim.queuedWeapon.id);
    }
  } else if (sameClass) {
    weapons.add(sim.weapon.id);
    if (sim.queuedWeapon) weapons.add(sim.queuedWeapon.id);
  } else {
    const resolved = resolveWeaponForClass(sim.data, targetClass, sim.weapon);
    weapons.add(resolved.id);
  }

  for (const extra of overrides.extraWeaponIds ?? []) {
    if (extra) weapons.add(extra);
  }

  return buildDojoLoadout(sim.data, {
    classId: targetClass,
    weaponIds: [...weapons],
    skillIds: skills.map((s) => s.id),
  });
}

export function dojoLoadoutKey(spec: DojoLoadoutSpec): string {
  return `${spec.classId}|w:${spec.weaponIds.join(',')}|s:${spec.skillIds.join(',')}|e:${spec.enemyIds.join(',')}`;
}

/** Enumerate the exact deduplicated URLs acquired by `WorldArt.forDojoLoadout(spec)`. */
export function listDojoLoadoutUrls(spec: DojoLoadoutSpec): string[] {
  const urls = new Set<string>();
  const id = spec.classId;

  // Actor + stances + coats + marks + optional specialized motion/awakening sheets
  urls.add(resolveJobActorUrl(id));
  urls.add(skillAtlasURL(id));
  if(comboCells(id))urls.add(comboAtlasURL(id));
  urls.add(resolveJobStanceUrl(id));
  urls.add(resolveJobCoatUrl(id));
  urls.add(artURL('marks', id));
  const motion=resolveJobLocomotionUrls(id);
  urls.add(motion.body);
  urls.add(motion.coat);

  if (id === 'weapon_master') {
    urls.add(artURL('swordcraft', 'duelist'));
    urls.add(artURL('swordcraft', 'cloth'));
    urls.add(artURL('techniques', 'duelist'));
    urls.add(artURL('techniques', 'cloth'));
  } else if (handActor(id)) {
    urls.add(artURL('hand-forms', id));
    urls.add(artURL('hand-forms', `${id}-cloth`));
  }

  if (id === 'weapon_master' || id === 'mechanic' || id === 'striker') {
    urls.add(artURL('awakenings', id));
    urls.add(artURL('awakenings', `${id}-cloth`));
    if (id === 'mechanic') {
      urls.add(artURL('awakenings', 'press'));
      urls.add(artURL('shuttle-gauntlet', 'gauntlet'));
      urls.add(artURL('shuttle-gauntlet', 'gantry'));
    }
  }

  // Apparitions strictly filtered by spec.skillIds
  for (const skillId of spec.skillIds) {
    const appId = sceneBySkill.get(skillId)?.id;
    if (appId) urls.add(artURL('apparitions', appId));
  }

  // Dojo training targets
  for (const enemyId of spec.enemyIds) {
    const artId = resolveEnemyArtId(enemyId);
    const reaction = ENEMY_ATLASES[artId];
    if (reaction) {
      urls.add(artURL('enemy-motion', reaction));
    } else {
      urls.add(artURL('foes', artId));
      urls.add(artURL('reactions', artId));
    }
  }

  // Required weapons
  for (const wId of spec.weaponIds) {
    urls.add(gearURL(wId));
  }

  // Shared dojo stage, scenery, companions & effect brushes
  for (const scene of spec.scenes) {
    urls.add(sceneURL(scene));
  }
  for (const obj of DOJO_SCENERY) {
    urls.add(artURL('objects', obj));
  }
  urls.add(artURL('people', 'companion'));
  urls.add(artURL('people', 'doll'));
  for (const brush of BRUSHES) {
    urls.add(artURL('effects', brush));
  }

  return [...urls].sort();
}
