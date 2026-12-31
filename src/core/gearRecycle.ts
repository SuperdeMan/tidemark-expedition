import {planReferences} from './equipmentPlans';
import { gearSlot } from './expeditionGear';
import { HONOR_FOUR_SLOTS, disassemblyYield,
  type GearRarity, type OwnedGearInstance, type PlayerCampaignProfile } from './progression';

export function gearFlags(profile: PlayerCampaignProfile, item: OwnedGearInstance) {
  return [
    item.reinforceLevel ? '+'+item.reinforceLevel : (item.soulPityPct || item.peakReinforceLevel) && '强化保底',
    item.refineLevel ? '锻造 '+item.refineLevel : item.refinePityPct && '锻造保底',
    item.enchantCardId && '已附魔',
    profile.secondaryWeaponUid === item.uid && '已登记副武器',
    Object.entries(profile.jobWeaponUids??{}).some(([job,id])=>job!==profile.jobId&&id===item.uid) && '转职保留',
    profile.buffSwapRegisteredUids?.includes(item.uid) && '已登记换装',
    planReferences(profile,item.uid).length && '配装保留',
  ].filter(Boolean).join(' · ');
}

export function validGearRange(min: string, max: string) {
  const low=Number(min || 1), high=Number(max || 85);
  return Number.isInteger(low) && Number.isInteger(high) && low>=1 && high<=85 && low<=high;
}

export interface BatchSelection {
  scope: ReadonlySet<string>;
  grades: ReadonlySet<GearRarity>;
  min: string;
  max: string;
  kept: ReadonlySet<string>;
  duplicatesOnly?: boolean;
  countVault?: boolean;
}

// Instance IDs identify ownership. Group only equivalent base items, keeping
// converted armor and old versions with different base stats separate.
export function gearKind(g: OwnedGearInstance) {
  return JSON.stringify([g.templateId, g.subSlot ?? gearSlot(g), g.rarity, g.levelReq, g.armorMaterial, g.weaponSubType,
    g.physAtk, g.magAtk, g.indepAtk, g.str, g.critPct, g.hpBonus ?? 0, g.counterBonusPct ?? 0,
    g.innateElement, g.chronicleSetId]);
}

export function batchProtected(profile:PlayerCampaignProfile, item:OwnedGearInstance) {
  return HONOR_FOUR_SLOTS.includes(gearSlot(item)) || !!gearFlags(profile,item);
}

export function groupGear(items:readonly OwnedGearInstance[]) {
  const groups=new Map<string,OwnedGearInstance[]>();
  for (const item of items) {
    const key=gearKind(item);
    const group=groups.get(key);
    if(group)group.push(item);
    else groups.set(key,[item]);
  }
  return groups;
}

// Decide before filtering. The optional vault may satisfy the one-copy
// minimum, but neither equipped pieces nor another character's bag ever do.
export function spareGear(profile:PlayerCampaignProfile, vault:readonly OwnedGearInstance[]=[],
  groups=groupGear(profile.inventory)) {
  const spare=new Set<string>();
  const stored=groupGear(vault);
  const known=new Set<string>();
  const ambiguous=new Set<string>();
  for(const item of [...profile.inventory,...vault]){
    if(known.has(item.uid))ambiguous.add(item.uid);
    known.add(item.uid);
  }
  for(const [key,group] of groups){
    // A duplicated identity cannot establish independent ownership.
    if(group.some(item=>ambiguous.has(item.uid)))continue;
    const backed=stored.has(key);
    if(group.length<2 && !backed)continue;
    const eligible=group.filter(item=>!batchProtected(profile,item));
    // If a protected original remains, we need not reserve a second plain copy.
    const first=!backed && eligible.length===group.length ? 1 : 0;
    for(const item of eligible.slice(first))spare.add(item.uid);
  }
  return spare;
}

export function previewVaultDeposit(profile:PlayerCampaignProfile,vault:readonly OwnedGearInstance[],scope:ReadonlySet<string>){
  const collected=new Set(groupGear(vault).keys());
  const visible:OwnedGearInstance[]=[];
  let protectedCount=0,storedCount=0,extraCount=0;
  const chosen=new Set<string>();
  // Prefer moving a spare, leaving an existing representative with this character.
  for(const item of [...profile.inventory].reverse()){
    if(!scope.has(item.uid))continue;
    const key=gearKind(item);
    if(collected.has(key))storedCount++;
    else if(batchProtected(profile,item))protectedCount++;
    else if(chosen.has(key))extraCount++;
    else {chosen.add(key);visible.push(item);}
  }
  return {visible,protectedCount,storedCount,extraCount};
}

export function previewDisassembly(profile: PlayerCampaignProfile, target: string | BatchSelection,
  vault:readonly OwnedGearInstance[]=[]) {
  const single=typeof target==='string';
  const valid=single || validGearRange(target.min,target.max);
  const visible: OwnedGearInstance[]=[];
  const selected: OwnedGearInstance[]=[];
  const counts = new Map<GearRarity,number>();
  const spare=!single && target.duplicatesOnly ? spareGear(profile,target.countVault?vault:[]) : null;
  let protectedCount=0, retainedCount=0;
  for (const item of profile.inventory) {
    if (single ? item.uid!==target : !target.scope.has(item.uid)) continue;
    if (
      HONOR_FOUR_SLOTS.includes(gearSlot(item)) ||
      profile.secondaryWeaponUid === item.uid ||
      (!single && gearFlags(profile,item))
    ) {
      protectedCount++;
      continue;
    }
    if (!single) {
      if(spare && !spare.has(item.uid)){retainedCount++;continue;}
      if (!valid || item.levelReq<Number(target.min || 1) || item.levelReq>Number(target.max || 85)) continue;
      counts.set(item.rarity,(counts.get(item.rarity) ?? 0)+1);
      if (!target.grades.has(item.rarity)) continue;
    }
    visible.push(item);
    if (single || !target.kept.has(item.uid)) selected.push(item);
  }
  const totals=selected.reduce((sum,item)=>{
    const reward=disassemblyYield(item,profile.workshopLevels);
    sum.colorlessCubes+=reward.colorlessCubes;
    sum.coloredCubes+=reward.coloredCubes;
    sum.furnaceCoals+=reward.furnaceCoals;
    sum.rareSouls+=reward.rareSouls;
    sum.uniqueSouls+=reward.uniqueSouls;
    return sum;
  },{colorlessCubes:0,coloredCubes:0,furnaceCoals:0,rareSouls:0,uniqueSouls:0});
  return {visible:visible.reverse(),selected,protectedCount,retainedCount,totals,valid,counts};
}
