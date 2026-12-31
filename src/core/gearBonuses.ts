import {avariceElements} from './antonEquipment';
import {gearSlot,honorStats} from './expeditionGear';
import type {ExtendedGearSlot,OwnedGearInstance} from './progression';

// Add the contributions that are not part of the saved item rolls or card.
// Guard is in tenths of a percent to keep sums and comparisons exact.
export function reinforcement(slot:ExtendedGearSlot,level:number) {
  const n=Math.min(15,Math.max(0,Math.floor(level)));
  const steps=n+Math.max(0,n-10);
  const armor=['top','bottom','shoulder','belt','shoes'].includes(slot);
  const jewelry=['bracelet','necklace','ring'].includes(slot);
  return {
    physical:armor?2*steps:0, magical:jewelry?3*steps:0,
    str:slot==='subEquip'||slot==='magicStone'?3*steps:0,attack:slot==='earring'?4*steps:0,
  };
}

export function reinforcementText(slot:ExtendedGearSlot,level:number) {
  const r=reinforcement(slot,level);
  if (slot==='weapon')throw Error('Use weaponAttack for weapon reinforcement');
  if(slot==='earring')return '三攻 +'+r.attack;
  if(slot==='subEquip'||slot==='magicStone')return '力量 / 智力 +'+r.str;
  if(['bracelet','necklace','ring'].includes(slot))return '魔法减伤 +'+r.magical/10+'%';
  return '物理减伤 +'+r.physical/10+'%';
}

export function gearBonuses(pieces:readonly OwnedGearInstance[],enabled=true) {
  const bonus={physical:0,magical:0,str:0,attack:0,hp:0,crit:0,element:0};
  if(!enabled)return bonus;
  for(const piece of pieces){
    const r=reinforcement(gearSlot(piece),piece.reinforceLevel);
    const honor=honorStats[piece.templateId];
    bonus.physical+=r.physical;
    bonus.magical+=r.magical;
    bonus.str+=r.str+(honor?.str??0);
    bonus.attack+=r.attack+(honor?.attack??0);
    bonus.hp+=honor?.hp??0;
    bonus.crit+=honor?.crit??0;
    bonus.element+=(honor?.element??0)+(avariceElements.get(piece.templateId)??0);
  }
  return bonus;
}

/** Flat equipment stats before meals, temporary effects and percentage multipliers.
 * equippedPieces deduplicates legacy aliases before we sum these. */
export function wornStats(pieces:readonly OwnedGearInstance[],bonus:ReturnType<typeof gearBonuses>,sets:{crit:number;hp:number}){
  let str=bonus.str,crit=bonus.crit+sets.crit,hp=bonus.hp+sets.hp;
  for(const g of pieces){str+=g.str;crit+=g.critPct;hp+=g.hpBonus;}
  return {str,crit,hp};
}
