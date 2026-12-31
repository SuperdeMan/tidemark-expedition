import rawSoloData from '../../../data/encounters/otherverse-and-anton.json';
import rawRegionData from '../../../data/encounters/regions.json';
import type { WeaponRules } from '../types';
import {
  supportsV28Encounters,
  type RegionalEnvDef,
  type RegionalEnvKind,
  type SoloEncounterDef,
} from './types';

const SOLO_ENCOUNTERS: readonly SoloEncounterDef[] = (
  rawSoloData as unknown as { encounters: SoloEncounterDef[] }
).encounters;

const REGIONAL_ENVS: readonly RegionalEnvDef[] = (
  rawRegionData as unknown as { regions: RegionalEnvDef[] }
).regions;

const soloByKey = new Map<string, SoloEncounterDef>();
for (const def of SOLO_ENCOUNTERS) {
  const key = `${def.dungeonId}@${def.coord}`;
  if (soloByKey.has(key)) {
    throw new Error(`Duplicate solo encounter definition for ${key}`);
  }
  soloByKey.set(key, Object.freeze(def));
}

const regionByKey = new Map<string, RegionalEnvDef>();
for (const def of REGIONAL_ENVS) {
  const key = `${def.dungeonId}@${def.coord}`;
  if (regionByKey.has(key)) {
    throw new Error(`Duplicate regional environment definition for ${key}`);
  }
  regionByKey.set(key, Object.freeze(def));
}

export function listSoloEncounterDefs(): readonly SoloEncounterDef[] {
  return SOLO_ENCOUNTERS;
}

export function listRegionalEnvDefs(): readonly RegionalEnvDef[] {
  return REGIONAL_ENVS;
}

export function patrolEnvironment(dungeonId:string,coord:string,kind?:RegionalEnvKind):RegionalEnvDef|null {
  const base=kind && REGIONAL_ENVS.find(def=>def.kind===kind);
  if(!base)return null;
  const title=kind==='sniper_crates'?'狙击锁线 · 躲在木箱后':
    kind==='deck_tilt_quake'?dungeonId.startsWith('oc_')?'地面震荡 · 起跳避震':
      dungeonId.startsWith('anton_')?'熔脉震荡 · 起跳避震':'鲸背起伏 · 起跳避震':
    kind==='shield_generator'?'供盾机组':kind==='totem_delay'?'警戒图腾':
    kind==='puppet_strings'?'牵引锚点':base.title;
  return {...base,dungeonId,coord,title};
}

export function findSoloEncounterDef(
  dungeonId: string,
  coord: string,
  rules: WeaponRules,
  isFixedSpecialMode = false,
): SoloEncounterDef | null {
  if (!supportsV28Encounters(rules, isFixedSpecialMode)) return null;
  return soloByKey.get(`${dungeonId}@${coord}`) ?? null;
}

export function findRegionalEnvDef(
  dungeonId: string,
  coord: string,
  rules: WeaponRules,
  isFixedSpecialMode = false,
): RegionalEnvDef | null {
  if (!supportsV28Encounters(rules, isFixedSpecialMode)) return null;
  return regionByKey.get(`${dungeonId}@${coord}`) ?? null;
}
