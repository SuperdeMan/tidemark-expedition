import { JOB_LABELS_CN } from './jobNames';
import { caption } from '@core/displayNames';
import {legacyShengyao} from '@core/antonEquipment';
import {epicSetByPiece,epicSets} from '@core/epicSets';
import {canReceiveHellFragments} from '@core/gearSources';
import {fitsJobWeapon,EXTENDED_SLOT_LABELS_CN,type GearTemplate,type PlayableJobId} from '@core/progression';
import {weaponSearchKey} from './weaponReference';
import {gearMatches} from './gearPresentation';
import {ARMOR_LABEL} from './CharacterChoice';

export const setGroups={...ARMOR_LABEL,jewelry:'首饰',special:'特殊'};
export function setGroup(set:typeof epicSets[number]){
  return set.material??(set.slots[0]==='bracelet'?'jewelry':'special');
}

export function epicMatches(item:GearTemplate,query:string){
  if(!query||gearMatches(item,query))return true;
  const set=epicSetByPiece.get(item.id);
  return [item.armorMaterial && ARMOR_LABEL[item.armorMaterial],set && caption(set.name),set&&setGroups[setGroup(set)],
    item.subSlot && EXTENDED_SLOT_LABELS_CN[item.subSlot],'Lv.'+item.levelReq]
    .some(label=>label && weaponSearchKey(label).includes(query));
}

export type WeaponJob=PlayableJobId|'all';
export function epicWeapons(pool:readonly GearTemplate[],job:WeaponJob,balances:Readonly<Record<string,number>>,
  capOnly:boolean,includeExclusive:boolean){
  const types=job==='all'?null:JOB_LABELS_CN[job].allowedWeapons;
  const priority=(g:GearTemplate)=>types?.indexOf(g.weaponSubType!)??0;
  const usable=(g:GearTemplate)=>!g.dropSource || (balances[g.id]??0)>0;
  const eligible=pool.filter(g=>g.slot==='weapon' && (job==='all'||fitsJobWeapon(job,g)) &&
    (!capOnly || g.levelReq===85) && (includeExclusive||usable(g)));
  // For the unfiltered list, interleave types within each level instead of
  // putting all the swords at the top. Preserve job preference for own gear.
  const ranks=new Map<string,number>(),counts=new Map<string,number>();
  if(!types)for(const g of eligible){
    const key=g.levelReq+'_'+g.weaponSubType;
    const index=counts.get(key)??0;
    ranks.set(g.id,index);
    counts.set(key,index+1);
  }
  return eligible.sort((a,b)=>Number(usable(b))-Number(usable(a)) || b.levelReq-a.levelReq ||
    (types?priority(a)-priority(b):ranks.get(a.id)!-ranks.get(b.id)!) || (balances[b.id]??0)-(balances[a.id]??0));
}

export function epicSource(item:GearTemplate,fragments:number){
  if(!item.dropSource)return '';
  if(fragments>=100)return '旧碎片可合成';
  if(canReceiveHellFragments(item,fragments))return '旧碎片可续攒';
  if(item.id===legacyShengyao)return caption("旧版通用武器 · 烬背巨兽兑换台可免费改型");
  return item.dropSource.kind==='raid'?caption("攻坚金牌或烬背巨兽兑换台"):caption("烬背巨兽兑换台 · 兑换或升阶");
}
