import {it,expect,describe} from 'vitest';
import {createStarterProfile,loadM1CampaignData,loadValidatedGameData,DungeonRunEngine,
  createEmptyRawInput,createDefaultAccountState,MemoryStorageAdapter,DualSlotSaveManager,
  equipGearToExtendedSlot,gearSlot,instantiateGear,createAntonRaidSession,recordAntonZoneClear,
  useAntonTacticalOrder,type WeaponRules,type ClassId} from '@core/index';
import {gearGoal} from '@core/gearGoal';
import {orderHarborGear} from '@core/harborWorkshop';
import {chapterLetter} from '@core/journey';

const world=loadM1CampaignData(),core=loadValidatedGameData(),dungeon=world.dungeonById.lorien_deep;
const hero=()=>createStarterProfile(world.gearPool);
describe('Lantern quest',()=>{
  it('keeps the old room exit while granting 24 extra ticks for the first warning only',()=>{
    function time(rules:WeaponRules,branch:boolean) {
      const r=new DungeonRunEngine({profile:hero(),coreData:core,m1Data:world,dungeon,difficulty:'normal',weaponRules:rules,seed:17});
      expect(r.dungeon.rooms[0].doors.includes('north')).toBe(rules>=19);
      if(branch)r.clearedRoomCoords.add('0_-1');
      r.enterRoom('3_0','west');
      const boss=r.enemies.find(e=>e.def.id===dungeon.bossId)!;
      r.enemies.splice(0,r.enemies.length,boss);
      Object.assign(r.player,{x:600,y:390,invulnTicks:9999});
      Object.assign(boss,{x:690,y:390,aiCooldownTicks:0});
      const ticks:number[]=[];
      let start=0;
      for(let i=0;i<900&&ticks.length<2;i++){
        const prev=String(boss.aiState);
        r.step(createEmptyRawInput());
        if(prev!=='windup' && boss.aiState==='windup')start=r.tick;
        if(prev==='windup' && boss.aiState==='active_attack')ticks.push(r.tick-start);
      }
      expect(ticks.length).toBe(2);return ticks;
    }
    const direct=time(19,false);
    expect(time(18,false)).toEqual(direct);
    expect(time(19,true)).toEqual([direct[0]+24,direct[1]]);
  });
  it('shows each chapter once and recognizes the sealed ferry',()=>{
    const p=hero();
    for(const d of world.dungeons.slice(0,10)){
      expect(chapterLetter(p,d.id)?.line).toBeTruthy();
      p.clearedDungeons.push(d.id);
      expect(chapterLetter(p,d.id)).toBeUndefined();
    }
    p.clearedDungeons=['lorien_1','lorien_deep'];
    p.journey={trails:{lorien_deep:{visits:1,sealed:true}},runs:1,ticks:50,recent:[],best:{}};
    expect(chapterLetter(p,'gf_mirkwood')?.line).toContain('双环');
  });
});
describe('Equipment goals',()=>{
  for(const slot of ['subEquip','magicStone','earring'] as const)it(slot+' keeps three workshop options and a separate epic item without double debit',()=>{
    const all=world.gearPool.filter(g=>gearSlot(g)===slot && !g.dropSource && !g.id.startsWith('outfit_'));
    const items=all.filter(g=>g.rarity==='legendary');
    const epic=all.filter(g=>g.rarity==='epic');
    expect(all).toHaveLength(4);
    expect(items).toHaveLength(3);
    expect(epic).toHaveLength(1);
    const p=hero();p.level=85;p.materials.gold=114000;
    expect(orderHarborGear(p,epic[0].id).success).toBe(false);
    expect(gearGoal(p,[],world,epic[0]).costs.map(c=>c.price)).toEqual([20,120000]);
    expect(new Set(items.map(g=>g.hpBonus)).size).toBe(3);
    for(const item of items){
      expect(orderHarborGear(p,item.id).success).toBe(true);
      expect(equipGearToExtendedSlot(p,p.inventory.at(-1)!.uid).success).toBe(true);
      expect(p.extendedEquipped?.[slot]?.templateId).toBe(item.id);
      expect(gearGoal(p,[],world,item).worn).toBe(1);
    }
    expect(p.materials.gold).toBe(0);
    expect(gearGoal(p,[],world,items[0]).bag).toBe(1);
  });
  it('round-trips per-character goals, counts a vault item once and never spends on query',()=>{
    const p=hero(),account=createDefaultAccountState(p),sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    const g=world.gearPool.find(i=>i.id==='trail_78_subEquip')!;
    p.trackedGearId=g.id;p.materials.gold=37999;
    account.sharedVault.push(instantiateGear(g,'vault'));
    sm.saveAccount(account);sm.saveProfile(p);
    const loaded=sm.loadProfile().data!,saved=sm.loadAccount().data!;
    const before=structuredClone([loaded,saved]);
    expect(loaded.trackedGearId).toBe(g.id);
    const goal=gearGoal(loaded,saved.sharedVault,world,g);
    expect(goal).toMatchObject({available:1,worn:0,bag:0,bank:1,status:'金库可取'});
    expect(goal.costs[0].missing).toBe(1);
    for(const rec of [...world.ancientRecipes,...world.antonRecipes]){
      const target=world.gearPool.find(i=>i.id===rec.targetGearId)!;
      const quote=gearGoal(loaded,saved.sharedVault,world,target);
      expect(quote.costs.map(row=>row.price)).toEqual([rec.materialCost,rec.goldCost]);
    }
    expect([loaded,saved]).toEqual(before);
  });
});
describe('Anton defensive choices',()=>{
  function team(jobs:ClassId[]){
    const p=hero();p.explorerGarrisonSquad=jobs;
    const s=createAntonRaidSession(p);
    p.explorerGarrisonSquad=[];
    const clear=(id:'anton_black_smoke'|'anton_leg_pillar')=>recordAntonZoneClear(s,id,60,p,world.gearPool);
    return {p,s,clear};
  }
  it('separates defense, time savings and access to the volcano even with the same headcount',()=>{
    const guard=team(['nen_master','crusader']),rush=team(['soul_bender','launcher']);
    for(const t of [guard,rush]){
      t.clear('anton_black_smoke');t.clear('anton_black_smoke');
      t.clear('anton_leg_pillar');t.clear('anton_leg_pillar');
      expect(t.s.phase).toBe('phase2_annihilate');
      useAntonTacticalOrder(t.s,'cannon_barrage');
    }
    expect(guard.s.garrisonStability).toBeGreaterThan(rush.s.garrisonStability);
    expect(rush.s.remainingSec-guard.s.remainingSec).toBe(32);
    expect([guard.s.volcanoBarrierPct,rush.s.volcanoBarrierPct]).toEqual([50,0]);
  });
  it('charges at least one second and applies the scout discount only on a successful claim',()=>{
    const {s,p}=team(['soul_bender','launcher']);
    const store=new MemoryStorageAdapter(),sm=new DualSlotSaveManager(store);
    s.activeZoneId='anton_black_smoke';p.activeAntonRaid=s;
    const map=world.dungeonById.anton_black_smoke;
    const r=new DungeonRunEngine({coreData:core,m1Data:world,profile:p,dungeon:map,difficulty:'normal',
      saveManager:sm,isAntonRaid:true,seed:17});
    r.enterRoom(map.rooms.at(-1)!.coord,'west');r.enemies.length=0;r.tick=120;
    r.step(createEmptyRawInput());
    store.simulateDiskFull=true;expect(sm.redeemPendingSettlement(p,false).redeemedNow).toBe(false);
    expect(s.remainingSec).toBe(1200);
    store.simulateDiskFull=false;
    const cold=new DualSlotSaveManager(store),loaded=cold.loadProfile().data!;
    expect(cold.redeemPendingSettlement(loaded,false).redeemedNow).toBe(true);
    expect(cold.redeemPendingSettlement(loaded,false).redeemedNow).toBe(false);
    expect(cold.loadProfile().data?.activeAntonRaid).toMatchObject({smokeClears:1,remainingSec:1199,activeRunId:null,activeZoneId:null});
  });
  it('saves a failing lane only once and preserves pre-V19 raids',()=>{
    const t=team(['crusader']);
    t.s.garrisonStability=12;t.clear('anton_black_smoke');
    expect(t.s.rescued).toBe(true);expect(t.s.garrisonStability).toBe(30);
    t.clear('anton_black_smoke');expect(t.s.garrisonStability).toBe(18);
    const old=team(['soul_bender','nen_master']);old.s.squad=undefined;
    old.clear('anton_black_smoke');
    expect([old.s.remainingSec,old.s.garrisonStability]).toEqual([1140,92]);
  });
});
