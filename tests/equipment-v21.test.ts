import {describe,it,expect} from 'vitest';
import {ALL_SIXTEEN_GEAR_SLOTS,createStarterProfile,createDefaultAccountState,loadValidatedGameData,loadM1CampaignData,
  createEmptyRawInput,DungeonRunEngine,buildArenaMatchDungeon,instantiateGear,equipGearToExtendedSlot,unequipExtendedSlot,
  MemoryStorageAdapter,DualSlotSaveManager,type WeaponRules,type PlayerCampaignProfile} from '@core/index';
import {currentPlans,applyPlan,savePlan,forgetPlan,planPreview} from '@core/equipmentPlans';
import {previewDisassembly} from '@core/gearRecycle';
import {measurePlan,measureEquipment} from '@core/gearReview';
import {specialSets,specialSlots} from '@core/specialSets';
import {FrameStats} from '../src/render/frameStats';
const world=loadM1CampaignData(),core=loadValidatedGameData();
const make=(id:string,uid=id)=>instantiateGear(world.gearPool.find(g=>g.id===id)!,uid);
function hero(){
  const p=createStarterProfile(world.gearPool);
  Object.assign(p,{level:85,jobId:'weapon_master',awakeningTier:3});return p;
}
function all(p:PlayerCampaignProfile){
  return [...p.inventory.map(i=>i.uid),...ALL_SIXTEEN_GEAR_SLOTS.flatMap(s=>p.extendedEquipped?.[s]?.uid??[])].sort();
}
function wear(p:PlayerCampaignProfile,id:string){
  let item=p.inventory.find(g=>g.uid===id);
  if(!item){item=make(id);p.inventory.push(item);}
  expect(equipGearToExtendedSlot(p,id).success).toBe(true);
}
function kit(p:PlayerCampaignProfile,levels:number[]){
  specialSlots.forEach((slot,i)=>wear(p,'trail_'+levels[i]+'_'+slot));
}
function run(p:PlayerCampaignProfile,rules:WeaponRules=21,arena=false){
  const r=new DungeonRunEngine({coreData:core,m1Data:world,seed:80523,profile:structuredClone(p),
    weaponRules:rules,dungeon:arena?buildArenaMatchDungeon(1):world.dungeonById.lorien_1,difficulty:'normal',isArenaMatch:arena});
  r.enemies.splice(1);
  const e=r.enemies[0];
  Object.assign(e,{x:668,y:390,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
  e.def={...e.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(r.player,{x:600,y:390,facing:1,invulnTicks:0});
  return r;
}
describe('V21 saved equipment',()=>{
  it('preserves identities, aliases, upgrade changes and empty slots over 30 swaps and cold loads',()=>{
    const p=hero(),sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    sm.saveAccount(createDefaultAccountState(p));
    savePlan(p,0,'起点');
    wear(p,'m3_epic_great_elenoire_85');wear(p,'trail_75_bracelet');wear(p,'honor_title');
    kit(p,[78,78,78]);savePlan(p,1,'坚守');
    kit(p,[80,80,80]);savePlan(p,2,'爆发');
    const ids=all(p);
    expect(savePlan(p,3,'无效')).toBe(false);
    expect(applyPlan(p,0).ok).toBe(true);
    p.inventory.find(g=>g.uid==='m3_epic_great_elenoire_85')!.reinforceLevel=12;
    for(let i=0;i<30;i++){
      const idx=i%3;
      expect(applyPlan(p,idx).ok).toBe(true);
      expect(all(p)).toEqual(ids);
      expect(p.equipped.weapon).toBe(p.extendedEquipped?.weapon);
      expect(p.equipped.accessory).toBe(p.extendedEquipped?.bracelet);
      if(idx)expect(p.equipped.weapon?.reinforceLevel).toBe(12);
      else expect(p.extendedEquipped?.title).toBeNull();
      expect(sm.saveProfile(p).ok).toBe(true);
      Object.assign(p,sm.loadProfile().data);
    }
    expect(currentPlans(p).map(v=>v?.name)).toEqual(['起点','坚守','爆发']);
    p.jobId='berserker';expect(currentPlans(p)).toHaveLength(0);
    expect(applyPlan(p,1).ok).toBe(false);
    p.jobId='weapon_master';
    expect(forgetPlan(p,1)).toBe(true);expect(all(p)).toEqual(ids);
  });
  it('does not substitute another identical copy or partially equip an incomplete plan',()=>{
    const p=hero();kit(p,[75,78,80]);savePlan(p,1,'混搭');
    kit(p,[78,80,75]);
    const item=p.inventory.find(g=>g.uid==='trail_75_subEquip')!;
    p.inventory=p.inventory.filter(g=>g!==item);p.inventory.push(make(item.templateId,'same-template'));
    const before=structuredClone(p);
    expect(applyPlan(p,1,[item])).toMatchObject({ok:false,message:expect.stringContaining('金库')});
    expect(planPreview(p,1).errors[0]).toContain('缺失');
    expect(applyPlan(p,1).ok).toBe(false);expect(p).toEqual(before);
    p.inventory.push(item);
    p.level=77;const low=structuredClone(p);
    expect(applyPlan(p,1).ok).toBe(false);expect(p).toEqual(low);
  });
  it('protects saved gear in batch recycling, even after switching jobs',()=>{
    const p=hero();kit(p,[75,75,75]);savePlan(p,0,'远航');
    unequipExtendedSlot(p,'earring');p.jobId='elementalist';
    const target={scope:new Set(['trail_75_earring']),grades:new Set(['legendary'] as const),kept:new Set<string>(),min:'',max:''};
    expect(previewDisassembly(p,target)).toMatchObject({protectedCount:1,selected:[]});
    expect(previewDisassembly(p,'trail_75_earring').selected).toHaveLength(1);
  });
  it('does not write any changes during comparison and reproduces an actual set swap',()=>{
    const p=hero();kit(p,[80,80,80]);savePlan(p,0,'逐浪');
    kit(p,[78,78,78]);const before=structuredClone(p);
    const result=measurePlan(core,world,p,0,15)!;
    expect(result.candidate.hp).toBeLessThan(result.current.hp);
    expect(result.candidate.damage).toBeGreaterThan(result.current.damage);
    expect(p).toEqual(before);
    expect(applyPlan(p,0).ok).toBe(true);
    expect(measurePlan(core,world,p,0,15)?.current).toEqual(result.candidate);
    expect(result.candidate.hp).toBe(run(p).player.maxHp);
  });
});
describe('V21 special-slot bonuses',()=>{
  it('combines only canonical slots, never applies gear bonuses to legacy or ranked matches',()=>{
    const p=hero();kit(p,[75,75,78]);expect(specialSets(p)).toMatchObject({hp:400,cooldown:0});
    const candidate=make('trail_80_subEquip');
    expect(specialSets(p,candidate)).toMatchObject({hp:300,cooldown:3,mixed:true});
    p.inventory.push(candidate);
    const swap=measureEquipment(core,world,p,candidate,'D')!;
    expect(swap.candidate.cooldown).toBeLessThan(swap.current.cooldown);
    expect(run(p,20).specialBonuses.labels).toHaveLength(0);
    expect(run(p,21,true).specialBonuses.labels).toHaveLength(0);
    expect(run(p).player.maxHp-run(p,20).player.maxHp).toBe(400);
  });
  it('reduces an actual enemy hit and preserves neutral HP when leaving the set',()=>{
    const p=hero();kit(p,[78,78,78]);
    for(const rules of [20,21] as const){
      const r=run(p,rules);const hp=r.player.hp;
      Object.assign(r.enemies[0],{atkPower:1000,aiState:'active_attack',aiTick:0,aiMoveShape:'rect',aiMoveZMax:145,aiMoveOffsetX:0,aiMoveHalfW:110,aiMoveHalfY:60});
      r.step(createEmptyRawInput());expect(hp-r.player.hp).toBe(rules===21?920:1000);
    }
    unequipExtendedSlot(p,'magicStone');expect(specialSets(p).guard).toBe(0);
  });
  it('compares the same action with and without all three set effects',()=>{
    for(const tier of [75,80]){
      const p=hero();kit(p,[tier,tier,tier]);
      const before=run(p,20),after=run(p,21);
      for(const sim of [before,after])for(let i=0;i<60;i++){
        const input=createEmptyRawInput();if(!i)input.quickSlots.D=true;sim.step(input);
      }
      if(tier===75)expect(after.player.cooldowns.wm_triple_slash).toBeLessThan(before.player.cooldowns.wm_triple_slash);
      else expect(after.totalDamageDealt).toBeGreaterThan(before.totalDamageDealt);
    }
  });
});
it('keeps unclamped isolated stalls, but expires their samples from the rolling percentiles',()=>{
  const stats=new FrameStats();
  stats.mark(8,100,0,false);stats.end(102);
  stats.mark(1825,1926,1,false,true);
  expect(stats.stalls[0]).toMatchObject({tick:1,frame:1825,callback:1826,work:2,waiting:true});
  for(let i=0;i<700;i++)stats.mark(8,1934+i*8,2+i,false);
  expect(stats.summary()).toEqual({fps:125,p95Ms:8,p99Ms:8});
  expect(stats.worst).toBe(1825);
  for(let i=0;i<14;i++)stats.mark(55,9000+i*55,900+i,true);
  expect(stats.stalls.length).toBe(12);
});
