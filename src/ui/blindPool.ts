import { JOB_LABELS_CN } from './jobNames';
import { caption, gearName, displayText } from '@core/displayNames';
import type {ClassId,GearTemplate,M1CampaignData,SimulationConfigData} from '@core/index';

import {toGear,weaponTypeName} from '@core/relics';
import {weaponIdentity} from '@core/weaponIdentity';
import {isJourneyWeapon} from '@core/harborWorkshop';
import {archiveName,weaponSearchKey} from './weaponReference';

export const series={
  five:'原有五剑种', light:'光剑同类', curved:'太刀同类', classic:'经典名器 46',
  rare:'全等级神器与史诗',
};
export type Group=keyof typeof series;
export interface Question {item:GearTemplate;type:string;job:ClassId;reference?:string}
export interface Answer {
  itemId:string; name:string; reference?:string;type:string;choice:string;guessedName:string;
  landed:boolean;historic:boolean;project:boolean;
  alias?:boolean;
  stage?:'静态'|'交手'|'词条触发';
  initialGuess?:string;
  firstChoiceMs?:number;
  initialStage?:'静态'|'交手'|'词条触发';
  initialType?:string;
  initialCorrect?:boolean;
  elapsedMs?:number;
  retries?:number;
}
const shortNames:Record<string,string[]>={
  relic_heliograph:[caption('日珥剑'),caption('焚昼')],relic_refraction:[caption('折镜剑'),caption('破障')],
  relic_thunder_rim:[caption('雷轮剑'),caption('断弦')],relic_cinder:[caption('夜燃刀'),caption('残魂')],relic_plum:[caption('白梅刀'),caption('白梅观心')],
  relic_red_reef:[caption('赤脊')],relic_lunette:[caption('月盈'),caption('月盈太刀')],relic_kiln:[caption('西陲剑王'),caption('西陲五焰')],
  relic_meridian:[caption('七宿')],relic_verdigris:[caption('龙纹剑')],relic_sunken_slab:[displayText('caption/blindPool/a7642fa460aa','初烬巨剑')],
  relic_sunken_shard:[displayText('caption/blindPool/f01dec092f75','初烬短剑')],relic_basalt:[caption('地火炮')],relic_quill:[caption("卫林"),caption("卫林法杖")],
  relic_grin:[caption('弯月猫')],relic_soul_hook:[caption('苍骨镰')],relic_chalk:[caption('虹彩笔')],
  m2_epic_elenoire_50:[caption("空痕剑"),caption('空痕'),caption("黯星")],m2_wpn_terranite_zanbato_55:[caption('陨晶巨'),caption("陨晶大剑")],
  m2_wpn_meteor_katana_50:[caption("流萤落")],m3_epic_balmung_85:[caption("弧月"),caption("空槽光剑")],epic_wpn_yang_bludgeon_85:[caption("凌岳")],
};
const initial=['m2_epic_elenoire_50','m2_wpn_terranite_zanbato_55','m2_wpn_meteor_katana_50','m3_epic_balmung_85','epic_wpn_yang_bludgeon_85'];
const shortName=(s:string)=>s.split(/[（(]/)[0].trim();

export function candidates(world:M1CampaignData,data:SimulationConfigData,group:Group){
  const all=new Map<string,GearTemplate>();
  for(const item of [...world.gearPool,...data.weapons.map(toGear)]){
    // Keep the named-weapon quiz independent of the starter and field tiers.
    if(isJourneyWeapon(item.id))continue;
    const id=weaponIdentity(item.id);
    if(item.slot==='weapon'&&!all.has(id))all.set(id,item);
  }
  const items:Question[]=[];
  for(const [id,item] of all){
    const type=item.weaponSubType,reference=archiveName(id);
    if(!type)continue;
    const needle=group==='five'?initial.includes(id):group==='classic'?!!reference:
      group==='light'?type==='lightsabre'&&(!!reference||initial.includes(id)):
      group==='curved'?type==='katana'&&(!!reference||initial.includes(id)):
      item.rarity==='unique'||item.rarity==='epic';
    if(!needle)continue;
    const job=(Object.keys(data.classPacks) as ClassId[]).find(k=>JOB_LABELS_CN[k].allowedWeapons.includes(type));
    if(!job)throw Error('No playable class for '+id);
    items.push({item,job,type:weaponTypeName(type),reference});
  }
  return items;
}
export function shuffled(pool:Question[]){
  const copy=pool.slice();
  for(let i=copy.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}
export function score(q:Question,choice:string,guess:string,landed:boolean):Answer {
  const typed=weaponSearchKey(guess),name=shortName(gearName(q.item));
  const historic=!!typed&&!!q.reference&&typed===weaponSearchKey(q.reference);
  const project=!!typed&&typed===weaponSearchKey(name);
  const alias=!!typed&&!historic&&!project&&(shortNames[weaponIdentity(q.item.id)]??[]).includes(typed);
  return {itemId:q.item.id,name,reference:q.reference,type:q.type,choice,guessedName:guess.trim(),landed,historic,project,alias};
}
