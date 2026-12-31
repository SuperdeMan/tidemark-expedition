import type {ExtendedGearSlot as Slot, MonsterCardDef, OwnedGearInstance} from './progression';
import {gearSlot} from './expeditionGear';

// Keep the original primary application and grant-element channel. Only
// numeric bonuses travel to jewelry and support slots.
const secondary:Partial<Record<string,readonly Slot[]>>={
  card_sieghart_light:['bracelet','necklace','ring'],
  card_lotus_apostle:['bracelet','necklace','ring'],
  card_skasa_ice:['bracelet','necklace','ring'],
  card_delezie_dark:['bracelet','necklace','ring'],
  card_ferman_grandine:['subEquip','magicStone','earring'],
  card_anton_heart:['subEquip','magicStone','earring'],
};
export function canEnchant(item:OwnedGearInstance,card:MonsterCardDef){
  const slot=gearSlot(item);
  if(slot==='weapon')return item.slot==='weapon' && card.targetSlot==='weapon';
  if(item.slot==='armor')return card.targetSlot==='armor' && ['top','bottom','shoulder','belt','shoes'].includes(slot);
  return item.slot==='accessory' && !!secondary[card.id]?.includes(slot);
}
