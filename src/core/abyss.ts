import type { DuelStyle } from './encounterPatterns';
import type { DungeonDefinition, M1CampaignData, MonsterAiStyle } from './m1Data';
import type { HellTier } from './progression';
import type { WeaponRules } from './types';

// Retain the guardian's existing gameplay key for drops and old checkpoints.
export const ABYSS_GUARDIAN = 'boss_hell_steel_king';
export const ABYSS_ESCORTS = [
  {id:'abyss_cinder', shortName:'炽拳', style:'pressure', signatureMoveLabel:'双拳追击'},
  {id:'abyss_tide', shortName:'潮盾', style:'reversal', signatureMoveLabel:'转身反击'},
  {id:'abyss_aster', shortName:'占星使', style:'distance', signatureMoveLabel:'星轨封锁'},
  {id:'abyss_jackal', shortName:'赤巾猎影', style:'pressure', signatureMoveLabel:'追身二连'},
] as const satisfies readonly {id:string;shortName:string;style:DuelStyle;signatureMoveLabel:string}[];

export interface Intrusion {
  hellMode: boolean;
  hellTier: HellTier;
  weaponRules: WeaponRules;
}
export function hasAbyssEscort(run: Intrusion) {
  return run.hellMode && run.hellTier==='crimson' && run.weaponRules>=15;
}

// Phase adds are not necessarily listed in a room's spawn rows.
export const PHASE_ADDS = {
  mecha_tau_boss:'elite_goblin_captain',
  zombie_king_boss:'mob_zombie_ghoul',
  lotus_apostle_boss:'boss_lotus_tentacle',
} as const satisfies Partial<Record<MonsterAiStyle,string>>;

export function dungeonEnemyIds(dungeon:DungeonDefinition, data:M1CampaignData, run:Intrusion) {
  const ids=new Set(dungeon.rooms.flatMap(room=>[...room.spawns,...(room.patrol?.reinforcements??[])].map(row=>row.split(':')[0])));
  if(run.hellMode)ids.add(ABYSS_GUARDIAN);
  if(hasAbyssEscort(run))for(const escort of ABYSS_ESCORTS)ids.add(escort.id);
  const adds:Partial<Record<MonsterAiStyle,string>>=PHASE_ADDS;
  for(const id of ids){
    const def=data.monsterById[id];
    if(!def)throw Error('Missing enemy definition: '+id+' in '+dungeon.id);
    const summoned=adds[def.aiStyle];
    if(summoned)ids.add(summoned);
  }
  return [...ids];
}
