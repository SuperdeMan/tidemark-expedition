import {describe,it,expect} from 'vitest';
import {
  EPIC_UPGRADES,EPIC_UPGRADE_COST,JOB_LABELS_CN,prepareGearUpgrade,upgradedGear,
  createStarterProfile,equipGearToExtendedSlot,instantiateGear,loadM1CampaignData,
  DualSlotSaveManager,MemoryStorageAdapter,registerSecondaryWeapon,upgradeEpicWeapon,upgradeElenoireToGreat,
  type PlayableJobId,type PlayerCampaignProfile,
} from '@core/index';
import {savePlan} from '@core/equipmentPlans';
import {relicTypes} from '@core/relics';
import {gearGoal} from '@core/gearGoal';
import {itemStory} from '@ui/gearLore';
import {resolveFavorites,searchTown} from '@ui/townDirectory';

const world=loadM1CampaignData(),pool=world.gearPool;
const lookup=(id:string)=>pool.find(g=>g.id===id)!;
const make=(id:string,uid:string)=>instantiateGear(lookup(id),uid);
const jobs=Object.keys(JOB_LABELS_CN) as PlayableJobId[];
const choose=(type:string)=>EPIC_UPGRADES.find(r=>r.type===type)!;
function ready(job:PlayableJobId){
  const p=createStarterProfile(pool,job);
  p.level=85;p.materials.gold=300000;p.materials.uniqueSouls=65;
  p.epicFragments=Object.fromEntries(EPIC_UPGRADES.map(r=>[r.targetTemplateId,74]));
  return p;
}

describe('normal epic weapon paths',()=>{
  it('offers one fixed non-raid product and four sources per type across every job',()=>{
    expect(EPIC_UPGRADES).toHaveLength(43);
    expect(new Set(EPIC_UPGRADES.map(r=>r.type))).toEqual(new Set(relicTypes));
    expect(new Set(EPIC_UPGRADES.flatMap(r=>[r.sourceTemplateId,r.targetTemplateId])).size).toBe(86);
    expect(new Set(EPIC_UPGRADES.flatMap(r=>r.sources)).size).toBe(172);
    for(const job of jobs)for(const type of JOB_LABELS_CN[job].allowedWeapons)expect(choose(type)).toBeTruthy();
    for(const r of EPIC_UPGRADES){
      const from=lookup(r.sourceTemplateId),to=lookup(r.targetTemplateId);
      expect([from.levelReq,to.levelReq]).toEqual([50,85]);
      expect(r.sources).toHaveLength(4);expect(r.sources[0]).toBe(r.sourceTemplateId);
      const peer=lookup(r.pursuit);
      expect(peer).toMatchObject({levelReq:85,weaponSubType:r.type,rarity:'epic'});
      expect(peer.id).not.toBe(to.id);
      for(const g of [from,to,peer]){
        expect(g.slot).toBe('weapon');expect(g.weaponSubType).toBe(r.type);expect(g.dropSource).toBeFalsy();
        expect(world.epicPool).toContain(g);expect(itemStory(g)).toBeTruthy();
      }
    }
    expect(searchTown('大空痕升阶',world)[0]).toMatchObject({section:'great',gearTemplate:'m2_epic_elenoire_50'});
    expect(searchTown('寒潮回响·左轮枪升阶',world)[0]).toMatchObject({section:'great',gearTemplate:'wish_50_3_revolver'});
    expect(searchTown('左轮枪升阶',world)[0]).toMatchObject({section:'great',gearTemplate:'wish_50_1_revolver'});
  });

  it('cold-loads every one of the 43 routes at the same price and keeps crafting, equipment plan and alias',()=>{
    for(const r of EPIC_UPGRADES){
      const job=jobs.find(j=>JOB_LABELS_CN[j].allowedWeapons.includes(r.type))!;
      const p=ready(job);
      const original=Object.assign(make(r.sourceTemplateId,'early'),{reinforceLevel:8,peakReinforceLevel:11,
        soulPityPct:35,refineLevel:4,refinePityPct:50,enchantCardId:'card_fire_binoche'});
      p.inventory.push(original);
      expect(equipGearToExtendedSlot(p,original.uid).success).toBe(true);
      expect(savePlan(p,0,'test')).toBe(true);
      const target=lookup(r.targetTemplateId),preview=upgradedGear(original,target),before=structuredClone(p);
      expect(gearGoal(p,[],world,target).path).toContain('史诗升阶');
      const result=prepareGearUpgrade(p,original,target,pool,world.cardById);
      expect(p).toEqual(before);
      if(!result.ok)throw Error(r.type+' '+result.reason);
      expect(result.upgraded).toEqual(preview);
      const disk=new MemoryStorageAdapter(),manager=new DualSlotSaveManager(disk);
      expect(manager.saveProfile(result.candidate).ok).toBe(true);
      const q=new DualSlotSaveManager(disk).loadProfile(p.characterId).data!;
      expect(q.equipped.weapon).toEqual(preview);
      expect(q.extendedEquipped?.weapon).toEqual(preview);
      expect(q.epicEncyclopediaUnlocked).toContain(target.id);
      expect(q.equipmentPlans?.[job]?.[0]?.slots.weapon).toMatchObject({uid:'early',name:target.name});
      expect(q.materials.gold).toBe(260000);expect(q.materials.uniqueSouls).toBe(57);
      expect(q.epicFragments?.[target.id]).toBe(34);
      expect(upgradeEpicWeapon(q,'early',target.id,pool).success).toBe(false);
      expect(q.materials.gold).toBe(260000);
    }
  });

  it('charges only destination fragments at each threshold and rejects a missing piece or interrupted write',()=>{
    for(const r of EPIC_UPGRADES){
      for(const [index,id] of r.sources.entries()){
        const p=ready('weapon_master'),item=make(id,'trial');
        p.inventory.push(item);
        const price=index===0?40:60;
        p.epicFragments={[r.targetTemplateId]:price-1,[id]:102,[r.pursuit]:100};
        const before=structuredClone(p);
        expect(upgradeEpicWeapon(p,item.uid,r.targetTemplateId,pool).success).toBe(false);
        expect(p).toEqual(before);
        p.epicFragments[r.targetTemplateId]=price;
        const readyState=structuredClone(p);
        let attempted=false;
        const reject=upgradeEpicWeapon(p,item.uid,r.targetTemplateId,pool,candidate=>{
          attempted=true;
          expect(candidate.epicFragments?.[r.targetTemplateId]).toBe(0);
          return {ok:false,error:'disk full'};
        });
        expect(attempted).toBe(true);expect(reject.success).toBe(false);
        expect(p).toEqual(readyState);
        const done=upgradeEpicWeapon(p,item.uid,r.targetTemplateId,pool);
        expect(done.upgraded?.templateId).toBe(r.targetTemplateId);
        expect(p.epicFragments).toEqual({[r.targetTemplateId]:0,[id]:102,[r.pursuit]:100});
        expect([p.materials.gold,p.materials.uniqueSouls]).toEqual([260000,57]);
      }
    }
  });
  it('prefers a separate craft at 100 fragments and resolves old pins to the same weapon type',()=>{
    const p=ready('weapon_master'),r=choose('zanbato');
    const old=make('wish_50_1_zanbato','old-pin');
    p.inventory.push(old);
    expect(resolveFavorites(['hell/great/'+old.templateId])).toHaveLength(1);
    expect(resolveFavorites(['hell/great/'+old.templateId])[0]).toMatchObject({gearTemplate:r.sourceTemplateId});
    expect(gearGoal(p,[],world,lookup(r.targetTemplateId)).costs[0].price).toBe(60);
    p.epicFragments![r.targetTemplateId]=100;
    expect(gearGoal(p,[],world,lookup(r.targetTemplateId)).path).toBe('碎片合成');
    expect(upgradeEpicWeapon(p,old.uid,'wish_85_2_zanbato',pool).success).toBe(false);
    expect(p.epicFragments![r.targetTemplateId]).toBe(100);
  });

  it('protects a second copy and the main weapon when upgrading an offhand, including on a rejected write',()=>{
    const p=ready('ranger'),route=choose('revolver');
    const first=make(route.sourceTemplateId,'a'),second=make(route.sourceTemplateId,'b');
    p.inventory.push(first,second);
    expect(registerSecondaryWeapon(p,second.uid).ok).toBe(true);
    const before=structuredClone(p);
    expect(upgradeEpicWeapon(p,'b',route.targetTemplateId,pool,()=>({ok:false,error:'storage full'})).success).toBe(false);
    expect(p).toEqual(before);
    expect(upgradeEpicWeapon(p,'b',route.targetTemplateId,pool).success).toBe(true);
    expect(p.inventory.find(i=>i.uid==='a')).toEqual(first);
    expect(p.inventory.find(i=>i.uid==='b')?.templateId).toBe(route.targetTemplateId);
    expect(p.secondaryWeaponUid).toBe('b');expect(p.equipped.weapon).toEqual(before.equipped.weapon);
  });

  it('cannot substitute spare, wrong recipe, same-family raid target, stale item, or ambiguous UID',()=>{
    const p=ready('ranger'),r=choose('revolver'),source=make(r.sourceTemplateId,'source');
    p.inventory.push(source);
    const before=structuredClone(p);
    const fail=(q:PlayerCampaignProfile,uid:string,id:string)=>expect(upgradeEpicWeapon(q,uid,id,pool).success).toBe(false);
    fail(p,'old',r.targetTemplateId);
    fail(p,'source',choose('knuckle').targetTemplateId);
    fail(p,'source','m4_shengyao_revolver_85');
    fail(p,'source','wish_85_1_revolver');
    fail(p,'source','m4_savior_revolver_85');
    expect(prepareGearUpgrade(p,{...source},lookup(r.targetTemplateId),pool,world.cardById).ok).toBe(false);
    expect(upgradeElenoireToGreat(p,source.uid,pool).success).toBe(false);
    expect(p).toEqual(before);
    p.inventory.push({...source});
    fail(p,'source',r.targetTemplateId);
    expect(p.materials.gold).toBe(300000);
    expect(p.materials.uniqueSouls).toBe(65);
    expect(EPIC_UPGRADE_COST).toEqual({minLevel:85,goldCost:40000,uniqueSoulsCost:8});
  });
});
