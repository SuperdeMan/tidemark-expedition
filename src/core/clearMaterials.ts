import type {DungeonDefinition} from './m1Data';
import type {PendingClearSettlement} from './progression';
import type {WeaponRules} from './types';

export const materialLabels={
  borodinSeals:'铸王印章',terraniteOres:'陨晶精矿',screamingEyes:'裂喉的眼睛',trueAncientStones:'镇魂石',
  interdimensionalFragments:'裂隙碎片',antonSoulFragments:'烬背巨兽红豆',bossCatalysts:'首领精髓',
  furnaceCoals:'炉岩炭',powerfulEnergies:'强烈的气息',hellInvitations:'深渊邀请函',
};
export type ClearMaterials=Partial<Record<keyof typeof materialLabels,number>>;

export function legacyCatalysts(id:string){
  return /^(ancient_|ta_|ov_|anton_)/.test(id) ||
    ['gf_blazing_grakqarak','gf_shadow_thunderland','myre_village_of_confusion','ps_grandine'].includes(id)?1:0;
}

// The same quote is used on the map and frozen into the pending reward.
// Special materials follow the stage table. Common supplies retain the
// previous level-based minimum. Raid fragments and cores have fixed counts.
export function clearMaterials(d:DungeonDefinition,mult:number,solved:boolean,rules:WeaponRules){
  const id=d.id,level=d.recommendedLevel[1],scale=(n:number)=>Math.round(n*mult);
  const base:ClearMaterials=rules>=24?d.clearMaterials??{}:{};
  const ancientMaterialKey:PendingClearSettlement['ancientMaterialKey']=
    id==='ancient_kings_ruin'?'borodinSeals':id==='ancient_vilmark'?'terraniteOres':
    id==='ancient_screaming_cavern'?'screamingEyes':id.startsWith('ta_')?'trueAncientStones':undefined;
  const ancientMaterialGain=ancientMaterialKey?scale(base[ancientMaterialKey]??(ancientMaterialKey==='trueAncientStones'?15:12)):0;
  const fragments=base.interdimensionalFragments??(id.startsWith('ov_')?30:0);
  const raid=id==='anton_heart'?8:id==='anton_black_volcano'?6:id.startsWith('anton_')?4:0;
  const energy=level>=35 || id.startsWith('ancient_') ? 6+level*.2 : 0;
  return {
    ancientMaterialKey,ancientMaterialGain,
    coalsGain:scale(Math.max(base.furnaceCoals??0,4+level*.5)),
    hellInvitationsGain:scale(Math.max(base.hellInvitations??0,level>=25?4+level*.25:0)),
    powerfulEnergiesGain:scale(Math.max(base.powerfulEnergies??0,energy)),
    interdimensionalFragmentsGain:fragments?scale(fragments+(solved?12:0)):0,
    antonSoulFragmentsGain:base.antonSoulFragments??raid,
    bossCatalystsGain:base.bossCatalysts??legacyCatalysts(id),
  };
}

export function rewardLines(reward:Partial<PendingClearSettlement>){
  const rows:[string,number][]=[];
  const add=(key:keyof typeof materialLabels,n?:number)=>{if(n)rows.push([materialLabels[key],n]);};
  add('interdimensionalFragments',reward.interdimensionalFragmentsGain);
  if(reward.ancientMaterialKey)add(reward.ancientMaterialKey,reward.ancientMaterialGain);
  add('antonSoulFragments',reward.antonSoulFragmentsGain);
  add('bossCatalysts',reward.bossCatalystsGain??legacyCatalysts(reward.dungeonId??''));
  add('hellInvitations',reward.hellInvitationsGain);
  add('powerfulEnergies',reward.powerfulEnergiesGain);
  add('furnaceCoals',reward.coalsGain);
  return rows.map(([label,n])=>label+' +'+n);
}
