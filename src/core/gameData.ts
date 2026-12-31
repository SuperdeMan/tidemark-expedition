import { buildVoyage, withVoyages } from './voyages';
import rawWeapons from '@data/weapons/slayer-weapons.json';
import { relicWeapons } from './relics';
import rawClassWeapons from '@data/weapons/classic-class-weapons.json';
import workshopWeapons from '@data/weapons/workshop-weapons.json';
import rawWeaponMaster from '@data/skills/weapon_master.json';
import rawBerserker from '@data/skills/berserker.json';
import rawStriker from '@data/skills/striker.json';
import rawRanger from '@data/skills/ranger.json';
import rawElementalist from '@data/skills/elementalist.json';
import rawMonk from '@data/skills/monk.json';
import rawExtendedClasses from '@data/skills/t0-extended-classes.json';
import rawExpansionClasses from '@data/skills/t1-t2-expansion-classes.json';
import rawTargets from '@data/monsters/dojo-targets.json';
import rawWeaponMasterV36Ext from '@data/skills/v36-extensions/weapon-master.json';
import rawBatch1SlayersV36Ext from '@data/skills/v36-extensions/batch1-slayers.json';
import rawBatch2FighterGunnerV36Ext from '@data/skills/v36-extensions/batch2-fighter-gunner.json';
import rawBatch3MagePriestV36Ext from '@data/skills/v36-extensions/batch3-mage-priest.json';
import rawBatch4ThiefLancerKnightV36Ext from '@data/skills/v36-extensions/batch4-thief-lancer-knight.json';
import {
  validateClassSkillPack,
  validateDojoTargets,
  validateSkillPackExtension,
  validateWeaponCatalog,
} from './schema';
import type { SkillDefinitionV36 } from './skillRoster';
import type { SimulationConfigData } from './simulation';
import type { ClassId, ClassSkillPack } from './types';

let cachedData: SimulationConfigData | null = null;

/** Load & Zod-validate all M0/M2 runtime JSON tables once. */
export function loadValidatedGameData(): SimulationConfigData {
  if (cachedData) return cachedData;
  const slayerCatalog = validateWeaponCatalog(rawWeapons);
  const extraWeapons = validateWeaponCatalog({
    weapons: (rawClassWeapons as { weapons: unknown[] }).weapons,
    accessories: [],
  }).weapons;
  const weaponMaster = validateClassSkillPack(rawWeaponMaster);
  const berserker = validateClassSkillPack(rawBerserker);
  const striker = validateClassSkillPack(rawStriker);
  const ranger = validateClassSkillPack(rawRanger);
  const elementalist = validateClassSkillPack(rawElementalist);
  const monk = validateClassSkillPack(rawMonk);
  const extRaw = (rawExtendedClasses as { classes: Record<string, unknown> }).classes;
  const expRaw = (rawExpansionClasses as { classes: Record<string, unknown> }).classes;
  const classPacks: Record<ClassId, ClassSkillPack> = withVoyages<ClassSkillPack>({
    weapon_master: weaponMaster,
    berserker,
    striker,
    ranger,
    elementalist,
    monk,
    asura: validateClassSkillPack(extRaw.asura),
    soul_bender: validateClassSkillPack(extRaw.soul_bender),
    nen_master: validateClassSkillPack(extRaw.nen_master),
    brawler: validateClassSkillPack(extRaw.brawler),
    grappler: validateClassSkillPack(extRaw.grappler),
    launcher: validateClassSkillPack(extRaw.launcher),
    mechanic: validateClassSkillPack(extRaw.mechanic),
    spitfire: validateClassSkillPack(extRaw.spitfire),
    summoner: validateClassSkillPack(extRaw.summoner),
    battle_mage: validateClassSkillPack(extRaw.battle_mage),
    witch: validateClassSkillPack(extRaw.witch),
    crusader: validateClassSkillPack(extRaw.crusader),
    exorcist: validateClassSkillPack(extRaw.exorcist),
    avenger: validateClassSkillPack(extRaw.avenger),
    sword_master: validateClassSkillPack(expRaw.sword_master),
    vagabond: validateClassSkillPack(expRaw.vagabond),
    demon_slayer: validateClassSkillPack(expRaw.demon_slayer),
    rogue: validateClassSkillPack(expRaw.rogue),
    kunoichi: validateClassSkillPack(expRaw.kunoichi),
    dark_knight: validateClassSkillPack(expRaw.dark_knight),
    vanguard: validateClassSkillPack(expRaw.vanguard),
    elven_knight: validateClassSkillPack(expRaw.elven_knight),
  }, (base,id)=>validateClassSkillPack(buildVoyage(id,base)));
  const targets = validateDojoTargets(rawTargets);
  const rawExtensionPacks: unknown[] = [
    rawWeaponMasterV36Ext,
    ...(rawBatch1SlayersV36Ext as { packs: unknown[] }).packs,
    ...(rawBatch2FighterGunnerV36Ext as { packs: unknown[] }).packs,
    ...(rawBatch3MagePriestV36Ext as { packs: unknown[] }).packs,
    ...(rawBatch4ThiefLancerKnightV36Ext as { packs: unknown[] }).packs,
  ];
  const v36ExtensionsMap: Partial<Record<ClassId, readonly SkillDefinitionV36[]>> = {};
  for (const rawPack of rawExtensionPacks) {
    const ext = validateSkillPackExtension(rawPack);
    if (ext.classId === 'slayer_novice') {
      throw new Error('slayer_novice V36 extension belongs in m1Data.v36NoviceExtensions, not gameData.ts');
    }
    if (v36ExtensionsMap[ext.classId]) {
      throw new Error(`Duplicate V36 extension pack for classId "${ext.classId}"`);
    }
    v36ExtensionsMap[ext.classId] = Object.freeze(ext.extraSkills);
  }
  cachedData = {
    weapons: [...slayerCatalog.weapons, ...extraWeapons, ...validateWeaponCatalog(workshopWeapons).weapons,
      ...validateWeaponCatalog({weapons:relicWeapons,accessories:[]}).weapons],
    accessories: slayerCatalog.accessories,
    classPacks,
    v36SkillExtensions: Object.freeze(v36ExtensionsMap),
    targets,
  };
  return cachedData;
}
