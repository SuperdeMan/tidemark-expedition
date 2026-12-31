import {giantSet} from './antonEquipment';
import {epicSetBonuses} from './epicSets';
import {gearSlot} from './expeditionGear';
import type {OwnedGearInstance as Item,PlayerCampaignProfile as Profile} from './progression';

export const specialSlots=['subEquip','magicStone','earring'] as const;
export const sets=[
  {id:75,title:'星港',pair:'生命 +400',full:'技能冷却 −5%'},
  {id:78,title:'守灯',pair:'生命 +800',full:'敌方攻击减伤 8%'},
  {id:80,title:'逐浪',pair:'暴击 +3%',full:'非普攻技能伤害 +6%'},
] as const;
export function specialSets(
  p: Pick<Profile, 'extendedEquipped'> & { equipped?: Profile['equipped'] },
  candidate?: Item,
  includeEpic = true,
){
  const replacing=candidate && gearSlot(candidate);
  const counts=sets.map(set=>specialSlots.filter(slot=>{
    const piece=slot===replacing?candidate:p.extendedEquipped?.[slot];
    return piece?.templateId==='trail_'+set.id+'_'+slot;
  }).length);
  const [harbor,guard,rush]=counts;
  const mixed=counts.every(n=>n===1);
  const labels=sets.flatMap((set,i)=>counts[i]===3?[set.title+' 3/3 · '+set.pair+'、'+set.full]:
    counts[i]===2?[set.title+' 2/3 · '+set.pair]:[]);
  if(mixed)labels.push('协奏 · 生命 +300、技能冷却 −3%');
  const giant=(['bracelet','necklace','ring'] as const).every(slot=>{
    const g=slot===replacing?candidate:p.extendedEquipped?.[slot];
    return !!g && gearSlot(g)===slot && giantSet.has(g.templateId);
  });
  if(giant)labels.push('岩魄 3/3 · 非普攻技能伤害 +10%、技能冷却 −10%');
  const epic=epicSetBonuses(includeEpic?p:{},includeEpic?candidate:undefined,replacing);
  return {counts,mixed,labels:[...labels,...epic.labels],epic,
    hp:epic.hp+(guard>=2?800:harbor>=2?400:mixed?300:0),
    cooldown:epic.cooldown+(giant?10:0)+(harbor===3?5:mixed?3:0),guard:epic.guard+(guard===3?8:0),
    crit:epic.crit+(rush>=2?3:0),skill:epic.skill+(giant?10:0)+(rush===3?6:0)};
}
