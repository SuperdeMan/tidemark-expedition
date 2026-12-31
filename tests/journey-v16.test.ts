import {describe,expect,it} from 'vitest';
import {
  createEmptyRawInput,createStarterProfile,DungeonRunEngine,loadM1CampaignData,loadValidatedGameData,
  MemoryStorageAdapter,DualSlotSaveManager,type DungeonDifficulty,
  type PendingClearSettlement,type PlayerCampaignProfile, type WeaponRules,
} from '@core/index';
import {bestFor,formatTicks,qualifies,sealPay,type FieldRecord} from '@core/journeyBook';
import {branchReward} from '@core/sideRoutes';
import {VoyageCharge,voyageIds,voyages} from '@core/voyages';

const world=loadM1CampaignData(),core=loadValidatedGameData();
const profile=()=>Object.assign(createStarterProfile(world.gearPool),{jobId:'weapon_master' as const,level:85});
const meet:FieldRecord={job:'weapon_master',ticks:3000,combo:8,taken:8,counters:1,hpPercent:70,side:'breach',assisted:false};
const stage='sky_golem_tower';
function clear(p:PlayerCampaignProfile,sm:DualSlotSaveManager,opts:{
  side?:boolean;hits?:number;difficulty?:DungeonDifficulty;ticks?:number;hell?:boolean;raid?:boolean;rules?:WeaponRules
}={}){
  const dungeon=world.dungeonById[stage];
  const r=new DungeonRunEngine({coreData:core,m1Data:world,dungeon,difficulty:opts.difficulty??'normal',profile:p,
    saveManager:sm,hellMode:opts.hell,isAntonRaid:opts.raid,seed:14145,weaponRules:opts.rules});
  if(opts.side)r.clearedRoomCoords.add(dungeon.rooms.find(m=>m.side)!.coord);
  r.enterRoom(dungeon.rooms.find(m=>m.type==='boss')!.coord,'west');
  r.enemies.length=0;
  r.hitsTaken=opts.hits??0;
  r.tick=(opts.ticks??3000)-1;
  r.step(createEmptyRawInput());
  expect(r.status).toBe('cleared');
  return r.clearSettlement!;
}

describe('v16 journey ledger',()=>{
  it('has four inclusive goals attached to the seventeen branch rooms including the new early route',()=>{
    const routes=world.dungeons.filter(d=>d.rooms.some(r=>r.side));
    expect(routes).toHaveLength(17);
    for(const d of routes)expect(branchReward(d.id)).toBe(d.rooms.find(m=>m.side)?.side?.reward);
    for (const side of ['camp','cache','scout','breach'] as const){
      expect(qualifies({...meet,side})).toBe(true);
      expect(qualifies({...meet,side,hpPercent:69,counters:0,taken:9,combo:7})).toBe(false);
    }
    expect(qualifies({...meet,side:undefined})).toBe(false);
    expect(formatTicks(3661)).toBe('1:01.01');
  });
  it('records the finishing character and pays one seal after a failed claim, save reload and retry',()=>{
    const p=profile(),store=new MemoryStorageAdapter(),sm=new DualSlotSaveManager(store);
    const pending=clear(p,sm,{side:true,hits:8});
    const {furnaceCoals,bossCatalysts}=p.materials;
    expect(p.journey).toBeUndefined();
    store.simulateDiskFull=true;
    expect(sm.redeemPendingSettlement(p,false).redeemedNow).toBe(false);
    expect(p.journey).toBeUndefined();
    expect(p.materials.furnaceCoals).toBe(furnaceCoals);
    store.simulateDiskFull=false;
    const cold=new DualSlotSaveManager(store),restored=cold.loadProfile().data!;
    restored.jobId='berserker';
    expect(cold.redeemPendingSettlement(restored,false).redeemedNow).toBe(true);
    expect(restored.journey?.recent[0]).toMatchObject({job:'weapon_master',taken:8,firstSeal:true});
    expect(restored.materials.furnaceCoals).toBe(furnaceCoals+pending.coalsGain+sealPay.furnaceCoals);
    expect(restored.materials.bossCatalysts).toBe(bossCatalysts+sealPay.bossCatalysts);
    expect(cold.redeemPendingSettlement(restored,false).redeemedNow).toBe(false);
    const again=new DualSlotSaveManager(store).loadProfile().data!;
    expect(again.journey?.runs).toBe(1);
    clear(again,cold,{side:true});
    const old=again.materials.bossCatalysts;
    cold.redeemPendingSettlement(again,false);
    expect(again.journey?.trails[stage]).toEqual({sealed:true,visits:2});
    expect(again.materials.bossCatalysts).toBe(old);
  });
  it('separates direct, branch and difficulty records, excludes assisted times and caps visible history',()=>{
    const p=profile(),sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    for(const [ticks,side,assisted,difficulty] of [[7400,false,false,'normal'],[6600,false,false,'normal'],
      [4100,true,false,'normal'],[3600,true,false,'king'],[2400,true,true,'normal']] as const){
      p.assistMode=assisted;
      clear(p,sm,{ticks,side,hits:9,difficulty});
      expect(sm.redeemPendingSettlement(p,false).redeemedNow).toBe(true);
    }
    expect(bestFor(p,stage,'normal',false)?.ticks).toBe(6600);
    expect(bestFor(p,stage,'normal',true)?.ticks).toBe(4100);
    expect(bestFor(p,stage,'king',true)?.ticks).toBe(3600);
    expect(p.journey?.trails[stage]).toEqual({visits:3,sealed:false});
    expect(p.journey?.ticks).toBe(24100);
    for(let n=0;n<5;n++){clear(p,sm);sm.redeemPendingSettlement(p,false);}
    expect(p.journey?.recent).toHaveLength(8);
    expect(p.journey?.runs).toBe(10);
  });
  it('never invents old times or credits a contract from a raid or a hell run',()=>{
    for(const opts of [{hell:true},{raid:true}]){
      const p=profile(),sm=new DualSlotSaveManager(new MemoryStorageAdapter());
      const result=clear(p,sm,{...opts,side:true});
      expect(result.field).toBeUndefined();
      sm.redeemPendingSettlement(p,false);
      expect(p.journey).toBeUndefined();
    }
    const old=profile(),sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    const saved=clear(old,sm);
    const prior:PendingClearSettlement={...saved,field:undefined};
    const hero=profile();
    hero.pendingSettlement=prior;
    expect(sm.redeemPendingSettlement(hero,false).redeemedNow).toBe(true);
    expect(hero.journey).toBeUndefined();
  });
});

describe('v16 voyage decisions',()=>{
  it('gives each of the 43 schools only one resource change per cast and a choice at full charge',()=>{
    expect(voyageIds).toHaveLength(43);
    for(const id of voyageIds){
      const school=voyages[id],a='voy_'+id+'_A',s='voy_'+id+'_S';
      const actor={hp:450,maxHp:1000,mp:125,maxMp:1000,invulnTicks:0,cooldowns:{[a]:60,[s]:241}};
      const bank=new VoyageCharge();
      bank.hit(id,'A',1,1,actor);
      const held=bank.value;
      bank.hit(id,'A',2,1,actor);expect(bank.value).toBe(held);
      for(let i=3;i<10;i++)bank.hit(id,'X',i,i,actor);
      expect(bank.value).toBe(school.capacity);
      expect(bank.hit(id,'D',11,11,actor)?.ratio).toBe(0);
      expect(bank.value).toBe(0);
      if(school.resource==='tempo')expect(actor.cooldowns).toEqual({[a]:0,[s]:121});
      if(school.resource==='guard')expect(actor.invulnTicks).toBe(24);
      if(school.resource==='spark')expect(actor.hp).toBe(490);
      if(school.resource==='prism')expect(actor.mp).toBe(205);
      bank.hit(id,'D',12,11,actor);expect(bank.value).toBe(0);
      for(let i=13;i<23;i++)bank.hit(id,'A',i,i,actor);
      expect(bank.hit(id,'E',24,24,actor)?.ratio).toBeCloseTo(school.capacity*.14);
      bank.hit(id,'E',25,24,actor);
      expect(bank.value).toBe(0);
    }
  });
  it('leaves the meter charged for a useless action and preserves v15 per-hit behavior',()=>{
    const actor={hp:500,maxHp:500,mp:200,maxMp:200,invulnTicks:40,cooldowns:{}};
    for(const id of ['sun_palm','red_ferry','glass_warden','ink_walker'] as const){
      const bank=new VoyageCharge(),old=new VoyageCharge();
      bank.value=old.value=voyages[id].capacity;
      expect(bank.hit(id,'D',20,2,actor)).toBeUndefined();
      expect(bank.value).toBe(voyages[id].capacity);
      expect(old.hit(id,'D',20)).toBeUndefined();
      expect(old.hit(id,'E',21)?.ratio).toBeGreaterThan(0);
      old.hit(id,'E',22);
      expect(old.value).toBeGreaterThan(0);
    }
  });
});
