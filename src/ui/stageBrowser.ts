import { monsterName, stageName, regionName } from "@core/displayNames";
import type { M1CampaignData } from '@core/m1Data';
import type { DungeonDefinition } from '@core/index';

export const MAP_FILTERS = [
  ['near', '进度优先'], ['ready', '可挑战'], ['new', '待首通'], ['abyss', '深渊'], ['all', '全图'],
] as const;
export type MapFilter = typeof MAP_FILTERS[number][0];
export const normalizeTownSearch = (value:string) => value.normalize('NFKC').toLowerCase().replace(/[\s·()/]+/g,'');

/** Map search and the town menu should accept the same written and abbreviated boss names. */
export function stageAliases(world:M1CampaignData,stage:DungeonDefinition) {
  const boss = world.monsterById[stage.bossId];
  const names = [regionName(stage),boss && monsterName(boss),boss && monsterName(boss,true)];
  if (stage.id==='gf_frost_mirkwood') names.push('冰女');
  return names.filter((name):name is string=>!!name).map(normalizeTownSearch);
}

export function stageResults(world:M1CampaignData, ordered:DungeonDefinition[], cleared:readonly string[],
  region:string, filter:MapFilter, search:string) {
  const done = new Set(cleared);
  const term = normalizeTownSearch(search);
  const unlocked = (stage:DungeonDefinition) => !stage.unlockAfter || done.has(stage.unlockAfter);
  const matches = ordered.filter(stage=>{
    if (region !== 'all' && stage.region !== region) return false;
    if (term && !normalizeTownSearch(stageName(stage)).includes(term) &&
      !stageAliases(world,stage).some(alias=>alias.includes(term))) return false;
    if (filter==='ready') return unlocked(stage);
    if (filter==='new') return unlocked(stage) && !done.has(stage.id);
    if (filter==='abyss') return stage.recommendedLevel[1]>=45;
    return true;
  });
  if (term) matches.sort((a,b)=>Number(normalizeTownSearch(stageName(b))===term)-Number(normalizeTownSearch(stageName(a))===term));
  const stages = filter==='near' && !term && region==='all'
    ? [...matches.filter(unlocked), ...matches.filter(stage => !unlocked(stage)).slice(0,3)]
    : matches;
  return {stages,hidden:matches.length-stages.length};
}
