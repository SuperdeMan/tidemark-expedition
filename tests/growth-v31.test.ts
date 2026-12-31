import {describe,expect,it} from 'vitest';
import {
  attemptJunRefine,attemptKiriReinforce,autoTrain,baseMaxHpForLevel,createEmptyRawInput,createStarterProfile,DEFAULT_KEYBINDINGS,disassemblyYield,
  DualSlotSaveManager,DungeonRunEngine,equipGearToExtendedSlot,expRequiredForLevel,gearSlot,
  getAwakeningTitleForJob,grantCharacterExp,inheritEnhancementLossless,instantiateGear,JOB_LABELS_CN,loadM1CampaignData,loadValidatedGameData,
  MemoryStorageAdapter,openDanjinPotOnCandidate,resolveHellWishes,rollVeryHardHellDrop,SeededPRNG,
  switchActiveLineageClass,type ClassId,type PlayerCampaignProfile,
} from '@core/index';
import {gearBonuses,wornStats} from '@core/gearBonuses';
import {batchProtected} from '@core/gearRecycle';
import {measureEquipment,statChanges,wornAt} from '@core/gearReview';
import {catalogForRules,flipGearPools,pickCampaignGear} from '@core/gearSources';
import {campaignMaps} from '@core/journey';
import {equippedPieces} from '@core/weaponAttack';
import {spCap} from '@core/skillTraining';
import {buildDungeonHudModel} from '@ui/dungeonHudModel';

const m1Data=loadM1CampaignData(),coreData=loadValidatedGameData();
const {gearPool,epicPool,dungeonById}=m1Data;
const profile=(job:ClassId='weapon_master',level=85)=>{
  const p=createStarterProfile(gearPool,job);
  p.level=level;
  if(level>=18)p.clearedDungeons.push('gf_shadow_thunderland');
  return p;
};
const item=(id:string,uid=id)=>instantiateGear(gearPool.find(g=>g.id===id)!,uid);
function equip(p:PlayerCampaignProfile,id:string,uid=id){
  p.inventory.push(item(id,uid));
  expect(equipGearToExtendedSlot(p,uid).success,id).toBe(true);
}
const start=(p:PlayerCampaignProfile,weaponRules:30|31=31)=>new DungeonRunEngine({
  coreData,m1Data,profile:p,weaponRules,seed:743,dungeon:dungeonById.lorien_1,difficulty:'normal',
});

describe('V31 gear progression',()=>{
  it('uses the paid forge result in the next battle, after a clear, a job change and a cold start',()=>{
    const p=profile(),disk=new MemoryStorageAdapter(),saveManager=new DualSlotSaveManager(disk);
    equip(p,'road_82_lightsabre','blade');
    const dungeon=dungeonById.lorien_1;
    const r=new DungeonRunEngine({coreData,m1Data,dungeon,profile:p,difficulty:'normal',seed:773,saveManager});
    r.enterRoom(dungeon.rooms.at(-1)!.coord,'west');
    r.enemies.length=0;r.step(createEmptyRawInput());
    expect(saveManager.redeemPendingSettlement(p,false).redeemedNow).toBe(true);
    const sample=item('outfit_85_top');
    p.inventory.push(sample);
    const before=measureEquipment(coreData,m1Data,p,sample,'A',4)!.current.damage;
    const blade=wornAt(p,'weapon')!;
    const rng=new SeededPRNG(731);
    Object.assign(p.materials,{gold:2_000_000,furnaceCoals:1000,bossCatalysts:20});
    for(let i=0;i<50 && blade.reinforceLevel<10;i++){
      const out=attemptKiriReinforce(p,blade,rng);
      expect(out.executed).toBe(true);
      expect(p.equipped.weapon?.reinforceLevel).toBe(out.newLevel);
    }
    expect(blade.reinforceLevel).toBe(10);
    expect(p.equipped.weapon).toBe(blade);
    expect(start(p).combatWeapon).toMatchObject({uid:'blade',reinforceLevel:10});
    expect(measureEquipment(coreData,m1Data,p,sample,'A',4)!.current.damage).toBeGreaterThan(before);
    expect(switchActiveLineageClass(p,'ranger',gearPool).switched).toBe(true);
    expect(saveManager.saveProfile(p).ok).toBe(true);
    const loaded=new DualSlotSaveManager(disk).loadProfile().data!;
    expect(switchActiveLineageClass(loaded,'weapon_master',gearPool).switched).toBe(true);
    expect(start(loaded).combatWeapon).toMatchObject({uid:'blade',reinforceLevel:10});
    expect(loaded.inventory.some(g=>g.uid==='blade')).toBe(false);
  });
  it('recovers split save views from the forge slot, including a downgrade or a cleared inheritance source',()=>{
    const p=profile(),sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    equip(p,'road_82_lightsabre','blade');
    equip(p,'outfit_60_top','coat');
    equip(p,'outfit_60_bracelet','wrist');
    const raw:PlayerCampaignProfile=JSON.parse(JSON.stringify(p));
    Object.assign(raw.extendedEquipped!.weapon!,{reinforceLevel:10,peakReinforceLevel:11,soulPityPct:65,refineLevel:3,refinePityPct:100});
    raw.equipped.armor!.reinforceLevel=14;
    Object.assign(raw.extendedEquipped!.top!,{reinforceLevel:13,peakReinforceLevel:14,soulPityPct:32});
    raw.equipped.accessory!.reinforceLevel=11;
    expect(sm.saveProfile(raw).ok).toBe(true);
    const restored=sm.loadProfile().data!;
    expect(restored.materials).toEqual(p.materials);
    expect(restored.inventory).toEqual(raw.inventory);
    expect(restored.equipped.weapon).toMatchObject({uid:'blade',reinforceLevel:10,peakReinforceLevel:11,soulPityPct:65,refineLevel:3});
    expect(restored.equipped.armor).toMatchObject({uid:'coat',reinforceLevel:13,peakReinforceLevel:14,soulPityPct:32});
    expect(restored.equipped.accessory).toMatchObject({uid:'wrist',reinforceLevel:0});
    const blade=restored.equipped.weapon!,target=item('road_85_katana','target');
    restored.materials.powerfulEnergies=99;
    restored.inventory.push(target);
    expect(attemptJunRefine(restored,blade,new SeededPRNG(1)).newRefineLevel).toBe(4);
    expect(wornAt(restored,'weapon')!.refineLevel).toBe(4);
    expect(inheritEnhancementLossless(restored,blade,target).success).toBe(true);
    expect(sm.saveProfile(restored).ok).toBe(true);
    const cold=sm.loadProfile().data!;
    expect(cold.equipped.weapon).toMatchObject({uid:'blade',reinforceLevel:0,refineLevel:0,soulPityPct:0});
    expect(cold.inventory.filter(g=>g.uid==='target')).toEqual([expect.objectContaining({reinforceLevel:10,refineLevel:4})]);
  });
  it('offers usable level-band rewards, fills holes first and never includes reserved recipes',()=>{
    const rng=new SeededPRNG(420034);
    for(const job of ['weapon_master','ranger','elementalist'] as const){
      const allowed=JOB_LABELS_CN[job].allowedWeapons;
      for(const d of campaignMaps(m1Data)){
        const stageLevel=d.recommendedLevel[1],p=profile(job,Math.min(85,stageLevel));
        const {free}=flipGearPools(gearPool,d,31);
        for(let i=0;i<13;i++){
          const g=pickCampaignGear(free,rng,{profile:p,rules:31,allowed,stageLevel},'free');
          expect(g.levelReq,d.id).toBeGreaterThanOrEqual(p.level-9);
          expect(g.levelReq).toBeLessThanOrEqual(p.level);
          expect(g.dropSource).toBeFalsy();
          if(g.weaponSubType)expect(allowed).toContain(g.weaponSubType);
          p.inventory.push(instantiateGear(g,job+'_'+i));
        }
        const slots=new Set([...p.inventory,...equippedPieces(p,p.equipped.weapon,31)].map(gearSlot));
        if(stageLevel>=20)expect(slots.size,d.id).toBe(12);
      }
    }
  });
  it('upgrading the chest improves the actual fixed trial and sums base stats once per worn instance',()=>{
    const p=profile('weapon_master',75);
    const old=gearPool.find(g=>g.levelReq===12 && g.rarity==='rare' && gearSlot(g)==='top')!;
    equip(p,old.id);equip(p,'outfit_60_ring');equip(p,'outfit_60_bracelet');
    const fresh=item('outfit_60_top');p.inventory.push(fresh);
    const delta=statChanges(p,fresh,m1Data);
    expect(delta.every(change=>change.delta>0)).toBe(true);
    const stats=measureEquipment(coreData,m1Data,p,fresh,'A',4)!;
    expect(stats.candidate.damage).toBeGreaterThan(stats.current.damage);
    expect(stats.candidate.hp).toBeGreaterThan(stats.current.hp);
    expect(equipGearToExtendedSlot(p,fresh.uid).success).toBe(true);
    const pieces=equippedPieces(p,p.equipped.weapon,31);
    expect(pieces).toHaveLength(4);
    const r=start(p),bonus=gearBonuses(pieces),totals=wornStats(pieces,bonus,r.specialBonuses);
    expect(totals.hp).toBe(pieces.reduce((sum,g)=>sum+(g.hpBonus??0),0));
    const multiplier=1+(r.getArmorMastery()?.maxHpPct??0)/100;
    expect(r.player.maxHp).toBe(Math.round((baseMaxHpForLevel(p.level)+totals.hp)*multiplier));
    const oldPool=catalogForRules(gearPool,30);
    expect(oldPool.some(g=>g.id.startsWith('road_'))).toBe(false);
    expect(oldPool.find(g=>g.id===fresh.templateId)!.physAtk).toBeLessThan(fresh.physAtk);
  });
  it('redeems the free card as materials once across a failed write and restart',()=>{
    const p=profile('ranger',1),disk=new MemoryStorageAdapter(),saveManager=new DualSlotSaveManager(disk);
    const dungeon=dungeonById.lorien_1;
    const r=new DungeonRunEngine({coreData,m1Data,dungeon,profile:p,difficulty:'normal',seed:773,saveManager});
    r.enterRoom(dungeon.rooms.at(-1)!.coord,'west');
    r.enemies.length=0;r.step(createEmptyRawInput());
    const free=r.clearSettlement!.freeCardGear;
    const payout=disassemblyYield(free,p.workshopLevels);
    const starting=p.materials.colorlessCubes;
    disk.simulateDiskFull=true;
    expect(saveManager.redeemPendingSettlement(p,false,false,{freeAsMaterials:true}).redeemedNow).toBe(false);
    expect(p.materials.colorlessCubes).toBe(starting);
    expect(p.recentFreeCards).toBeUndefined();
    disk.simulateDiskFull=false;
    const cold=new DualSlotSaveManager(disk),actual=cold.loadProfile().data!;
    const normal=structuredClone(actual),control=new DualSlotSaveManager(new MemoryStorageAdapter());
    expect(control.redeemPendingSettlement(normal,false).receivedGear.some(g=>g.uid===free.uid)).toBe(true);
    expect(cold.redeemPendingSettlement(actual,false,false,{freeAsMaterials:true}).redeemedNow).toBe(true);
    const again=cold.loadProfile().data!;
    expect(cold.redeemPendingSettlement(again,false,false,{freeAsMaterials:true}).redeemedNow).toBe(false);
    expect(again.inventory.some(g=>g.uid===free.uid)).toBe(false);
    expect(again.recentFreeCards).toEqual([{id:free.templateId,slot:gearSlot(free)}]);
    for(const key of Object.keys(payout) as (keyof typeof payout)[])
      expect(again.materials[key]).toBe(normal.materials[key]+payout[key]);
  });
  it('rotates a converted free weapon even across a restart; a narrow pool can still pay out',()=>{
    const p=profile('weapon_master',70);
    const source=gearPool.filter(g=>['road_70_katana','road_70_lightsabre','outfit_68_ring'].includes(g.id));
    const ctx={profile:p,stageLevel:70,rules:31,allowed:JOB_LABELS_CN.weapon_master.allowedWeapons};
    equip(p,'outfit_68_ring');
    p.recentFreeCards=[{id:'road_70_katana',slot:'weapon'}];
    const rng=new SeededPRNG(703);
    expect(pickCampaignGear(source,rng,ctx,'free').id).toBe('road_70_lightsabre');
    p.recentFreeCards.unshift({id:'road_63_katana',slot:'weapon'});
    expect(pickCampaignGear(source,rng,ctx,'free').id).toBe('outfit_68_ring');
    expect(pickCampaignGear([source[0]],rng,ctx,'free')).toBe(source[0]);
  });
  it('retains a remembered weapon across compatible and incompatible switches and uses a fall back if lost',()=>{
    const p=profile();
    equip(p,'road_70_katana','first');
    p.equipped.weapon!.reinforceLevel=10;
    expect(switchActiveLineageClass(p,'berserker',gearPool).switched).toBe(true);
    equip(p,'road_77_katana','second');
    expect(switchActiveLineageClass(p,'ranger',gearPool).switched).toBe(true);
    const gun=p.equipped.weapon!.uid;
    expect(batchProtected(p,p.inventory.find(g=>g.uid==='second')!)).toBe(true);
    switchActiveLineageClass(p,'weapon_master',gearPool);
    expect(p.equipped.weapon?.uid).toBe('first');
    expect(p.equipped.weapon?.reinforceLevel).toBe(10);
    switchActiveLineageClass(p,'berserker',gearPool);
    expect(p.equipped.weapon?.uid).toBe('second');
    switchActiveLineageClass(p,'ranger',gearPool);
    expect(p.equipped.weapon?.uid).toBe(gun);
    p.inventory=p.inventory.filter(g=>g.uid!=='first');
    p.inventory.push(item('road_85_katana','reserve'));
    p.secondaryWeaponUid='reserve';
    switchActiveLineageClass(p,'weapon_master',gearPool);
    expect(p.extendedEquipped!.weapon?.uid).toBe('second');
    expect(p.inventory.filter(g=>g.uid===gun)).toHaveLength(1);
    expect(p.inventory.every(g=>g.uid!=='first')).toBe(true);
  });
  it('opens a pot after 160 items and honors an explicitly limited store',()=>{
    const p=profile();p.materials.gold=1_000_000;
    for(let i=0;i<163;i++)p.inventory.push(item('outfit_38_ring','spare'+i));
    const options={world:m1Data,candidate:p,slot:'ring' as const};
    expect(openDanjinPotOnCandidate({...options,maxInventorySize:160}).ok).toBe(false);
    expect(openDanjinPotOnCandidate(options).ok).toBe(true);
    expect(p.inventory).toHaveLength(164);
  });
  it('pauses only a stale historical sword, preserves a deliberate wish and advances automatic goals',()=>{
    const p=profile('ranger'),sword='m2_epic_elenoire_50';
    const first=resolveHellWishes(p,epicPool).active[0]!;
    const recommended=epicPool.find(g=>g.id===first)!;
    expect(recommended.levelReq).toBeGreaterThanOrEqual(73);
    if(recommended.weaponSubType)expect(JOB_LABELS_CN.ranger.allowedWeapons).toContain(recommended.weaponSubType);
    const draw=rollVeryHardHellDrop(p,epicPool,new SeededPRNG(901),'auto');
    expect(draw.fragmentsGained[first]).toBeGreaterThanOrEqual(Math.ceil(draw.totalFragments/2));
    p.epicFragments![first]=100;
    const next=resolveHellWishes(p,epicPool).active[0]!;
    expect(next).not.toBe(first);
    p.epicEncyclopediaUnlocked!.push(next);
    expect(resolveHellWishes(p,epicPool).active).not.toContain(next);
    delete p.hellWishMode;p.hellWishlist=[sword];p.inventory.push(item(sword));
    expect(resolveHellWishes(p,epicPool)).toMatchObject({active:[],paused:true});
    expect(p.hellWishlist).toEqual([sword]);
    p.hellWishMode='manual';
    expect(resolveHellWishes(p,epicPool).active).toEqual([sword]);
    const manual=rollVeryHardHellDrop(p,epicPool,new SeededPRNG(901),'manual');
    expect(manual.fragmentsGained[sword]).toBeGreaterThanOrEqual(Math.ceil(manual.totalFragments/2));
  });
});
describe('V31 class milestones',()=>{
  it('shows the correct preview level without opening SP advancement or changing recorded actions',()=>{
    for(const job of ['ranger','weapon_master','berserker'] as const){
      const p=profile(job,1),r=start(p);
      const model=buildDungeonHudModel(r,DEFAULT_KEYBINDINGS);
      expect(model.skillRows.flat().find(s=>s.slotKey==='A')!.lockHint).toBe('Lv.3');
      p.level=3;
      const preview=start(p).getAvailableSkills().find(s=>s.slotKey==='A')!;
      expect(spCap(p.level,preview)).toBe(0);
      expect(start(p,30).getAvailableSkills().some(s=>s.slotKey==='A')).toBe(false);
    }
    expect(start(profile('berserker',8)).getAvailableSkills().find(s=>s.slotKey==='X')?.id).toBe('bz_basic_frenzy');
  });
  it('stops at the cap, preserves legacy balances and uses the true title',()=>{
    const p=profile('weapon_master',84);
    grantCharacterExp(p,expRequiredForLevel(84)*2);
    expect([p.level,p.exp]).toEqual([85,0]);
    p.exp=12;grantCharacterExp(p,1_000_000);
    expect(p.exp).toBe(12);
    expect(buildDungeonHudModel(start(p),DEFAULT_KEYBINDINGS).exp).toMatchObject({isMaxLevel:true,pct:100,current:0});
    expect(getAwakeningTitleForJob(p.jobId,3)).toBe('真·百兵剑士');
  });
  it('lands the final awakening above both earlier awakenings in a four-second unboosted trial',()=>{
    for(const job of ['weapon_master','berserker','ranger','striker','elementalist'] as const){
      const p=profile(job),gear=item('outfit_85_top');
      p.awakeningTier=3;p.inventory.push(gear);
      autoTrain(p,coreData.classPacks[job].skills);
      // This is the uncharged 240-tick comparison, not a full charge or a
    // second input on a previously armed awakening.
    const [first,second,final]=['R','T','Y'].map(slot=>{
      const trial=measureEquipment(coreData,m1Data,p,gear,slot,4,undefined,36,0,{singleMode:'tap'})!;
      expect(trial.frameCount).toBe(240);
      return trial.current;
    });
      expect(final.damage,job).toBeGreaterThan(Math.max(first.damage,second.damage));
      expect(final.casts).toBe(1);
      expect(final.hits).toBeGreaterThan(1);
    }
  });
});
