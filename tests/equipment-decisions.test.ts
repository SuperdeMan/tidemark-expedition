import {describe,it,expect} from 'vitest';
import {
  createStarterProfile,equipGearToExtendedSlot,gearSlot,instantiateGear,loadM1CampaignData,loadValidatedGameData,
  DualSlotSaveManager,MemoryStorageAdapter,registerSecondaryWeapon,
  type PendingClearSettlement,type OwnedGearInstance as Gear,type PlayerCampaignProfile,
} from '@core/index';
import {previewFlip} from '@ui/flipRewards';
import {compareOutfits,equipmentSeries,reviewItem,outfitStats,weaponMastery,seriesProgress} from '@core/gearInsights';
import {applyPlan,savePlan} from '@core/equipmentPlans';

const world=loadM1CampaignData(),core=loadValidatedGameData();
const make=(id:string,uid=id)=>instantiateGear(world.gearPool.find(g=>g.id===id)!,uid);
const hero=(level=85)=>Object.assign(createStarterProfile(world.gearPool,'weapon_master'),{level});
function wear(p:PlayerCampaignProfile,g:Gear){
  p.inventory.push(g);
  expect(equipGearToExtendedSlot(p,g.uid).success).toBe(true);
}
const receipt=(free:Gear,gold:Gear):PendingClearSettlement=>({
  runId:'one-run',rewardId:'one-clear',dungeonId:'lorien_1',dungeonName:'松灯林',difficulty:'normal',styleRank:'A',
  expGain:2200,goldGain:1400,coalsGain:5,isFirstClear:true,milestoneTag:null,status:'pending',weaponRules:36,
  freeCardGear:free,bonusGoldCardGear:gold,bonusGoldCardCost:1040,bonusCardDropId:null,
});
function pending(p:PlayerCampaignProfile,flip:PendingClearSettlement){
  const disk=new MemoryStorageAdapter(),sm=new DualSlotSaveManager(disk);
  expect(sm.persistPendingSettlement(p,flip).ok).toBe(true);
  return {disk,sm};
}

describe('settlement and real equipment changes',()=>{
  it('checks post-level requirements and persists both original IDs, including a legacy alias',()=>{
    const p=hero(1),old=make('outfit_1_top','old');old.reinforceLevel=4;wear(p,old);
    const free={...make('outfit_1_top','free'),levelReq:3,hpBonus:140};
    const gold={...make('trail_75_earring','gold'),levelReq:3};
    const flip=receipt(free,gold),{sm,disk}=pending(p,flip);
    const previous=structuredClone(p);
    const preview=previewFlip(p,flip,world,core);
    expect(preview.profile.level).toBe(3);
    expect(preview.freeReview.checkTrade).toBe(true);
    expect(preview.freeReview.offer).toBe(true);
    expect(p).toEqual(previous);
    disk.simulateDiskFull=true;
    expect(sm.redeemPendingSettlement(p,true,true,{equipBonus:true}).redeemedNow).toBe(false);
    expect(p).toEqual(previous);
    disk.simulateDiskFull=false;
    const success=sm.redeemPendingSettlement(p,true,true,{equipBonus:true});
    expect(success.wornGear?.map(s=>s.uid)).toEqual(['free','gold']);
    const restored=new DualSlotSaveManager(disk).loadProfile().data!;
    expect(restored.equipped.armor?.uid).toBe('free');
    expect(restored.extendedEquipped?.top?.uid).toBe('free');
    expect(restored.extendedEquipped?.earring?.uid).toBe('gold');
    expect(restored.inventory.filter(g=>g.uid==='old')).toEqual([expect.objectContaining({reinforceLevel:4})]);
    expect(restored.materials.gold).toBe(previous.materials.gold+360);
    expect(sm.redeemPendingSettlement(restored,true,true,{equipBonus:true}).redeemedNow).toBe(false);
    expect(restored.redeemedRunIds).toEqual(['one-run']);
  });
  it('refuses a bad second item, a choice without payment, or an incompatible free card without spending the receipt',()=>{
    const p=hero(),a=make('m3_epic_hand_cannon_85'),b=make('trail_75_necklace');
    const {disk,sm}=pending(p,receipt(b,a));
    const state=structuredClone(p),before=new Map(disk.store);
    for(const [paid,free,bonus,asMaterials] of [[true,true,true,false],[false,false,true,false],[true,true,false,true]]){
      const rejected=sm.redeemPendingSettlement(p,paid,free,{equipBonus:bonus,freeAsMaterials:asMaterials});
      expect(rejected.error).toBeTruthy();
      expect(rejected.redeemedNow).toBe(false);
      expect(p).toEqual(state);expect(disk.store).toEqual(before);
    }
    expect(sm.redeemPendingSettlement(p,false,true).redeemedNow).toBe(true);
    expect(p.extendedEquipped?.necklace?.uid).toBe(b.uid);
    const blocked=hero(1),m=pending(blocked,receipt(a,b));
    expect(m.sm.redeemPendingSettlement(blocked,false,true).redeemedNow).toBe(false);
    expect(blocked.pendingSettlement).toBeTruthy();
    expect(m.sm.redeemPendingSettlement(blocked,false).receivedGear[0].uid).toBe(a.uid);
  });
  it('rejects two cards for the same slot, allows just the paid card and retains the free one',()=>{
    const p=hero(),a=make('m3_epic_balmung_85'),b=make('m3_epic_great_elenoire_85');
    const {sm}=pending(p,receipt(a,b));
    expect(sm.redeemPendingSettlement(p,true,true,{equipBonus:true}).redeemedNow).toBe(false);
    const stored=p.materials.gold;
    p.materials.gold=0;p.pendingSettlement!.bonusGoldCardCost=2000;
    expect(sm.redeemPendingSettlement(p,true,false,{equipBonus:true}).redeemedNow).toBe(false);
    expect(p.materials.gold).toBe(0);
    p.materials.gold=stored;
    const r=sm.redeemPendingSettlement(p,true,false,{equipBonus:true});
    expect(r.wornGear?.map(g=>g.uid)).toEqual([b.uid]);
    expect(p.equipped.weapon?.uid).toBe(b.uid);
    expect(p.inventory.filter(g=>g.uid===a.uid)).toHaveLength(1);
    expect(p.inventory.some(g=>g.uid===b.uid)).toBe(false);
  });
  it('does not silently invalidate a registered secondary when equipping a whole plan or one item',()=>{
    const p=hero(),original=p.equipped.weapon!,a=make('m3_epic_balmung_85');
    wear(p,a);savePlan(p,0,'blade');equipGearToExtendedSlot(p,original.uid);
    expect(registerSecondaryWeapon(p,a.uid).ok).toBe(true);
    expect(applyPlan(p,0).ok).toBe(false);
    expect(equipGearToExtendedSlot(p,a.uid).success).toBe(false);
    expect(p.secondaryWeaponUid).toBe(a.uid);expect(p.equipped.weapon?.uid).toBe(original.uid);
  });
});

describe('campaign loadout projections',()=>{
  it('keeps class armor, set thresholds, weapon branches and the effects of a changed material distinct',()=>{
    const p=hero();
    const storm=equipmentSeries('tide85_storm_bottom')!;
    for(const id of storm.ids)wear(p,make(id));
    const now=outfitStats(p,world,core);
    expect(now.armor.resonanceActive).toBe(true);expect(now.stats.fireWhite).toBe(28);
    expect(now.stats.fire).toBe(48);
    const belt={...make('tide85_storm_belt','converted'),armorMaterial:'heavy' as const};
    const before=structuredClone(p);
    const change=reviewItem(p,belt,world,core);
    expect(change.resonanceLost).toBe(true);expect(change.series).toEqual([]);
    expect(change.after.gear.naturalGuardianFullStormActive).toBe(true);
    const mixed=reviewItem(p,{...make('tide85_moon_belt'),physAtk:9999},world,core);
    expect(mixed.offer && mixed.checkTrade).toBe(true);
    expect(mixed.losses).toContain('四象天灾 5 件');expect(mixed.losses).toContain('本命甲共鸣');
    expect(mixed.after.stats.fireWhite).toBe(0);
    expect(mixed.after.stats.dark-mixed.before.stats.dark).toBe(30);
    expect(p).toEqual(before);
    expect(weaponMastery('weapon_master','lightsabre')?.branch.statMods?.cooldownReductionPct).toBe(10);
  });
  it('reports a crossed set threshold once, distinguishes both types of counter and counts only worn items',()=>{
    const p=hero();
    wear(p,make('trail_75_magicStone'));
    wear(p,make('m2_acc_halgi_bone_ring_40'));
    const pair=[make('trail_75_subEquip'),make('trail_75_earring')];
    p.inventory.push(...pair);
    const change=compareOutfits(p,pair,world,core);
    expect(change.gains).toEqual(['星港 2 件','星港 3 件']);
    expect(change.after.stats.cooldown-change.before.stats.cooldown).toBe(5);
    expect(seriesProgress(p).find(s=>s.key==='trail_75')?.count).toBe(1);
    const ring=reviewItem(p,make('m3_epic_refined_ring_85'),world,core);
    expect(ring.before.stats.halgi).toBe(40);
    expect(ring.after.stats.halgi).toBe(0);expect(ring.after.stats.counter).toBe(25);
    const necklace=make('m2_epic_executioner_ring_55');necklace.subSlot='ring';
    expect(gearSlot(necklace)).toBe('necklace');
    expect(reviewItem(p,necklace,world,core).after.stats.counter).toBe(22);
  });
});
