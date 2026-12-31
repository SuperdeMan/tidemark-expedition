import {describe,expect,it} from 'vitest';
import {
  bossRoute,buildTrueAwakeningTrialDungeon,createEmptyRawInput,createStarterProfile,CURRENT_WEAPON_RULES,
  DualSlotSaveManager,DungeonRunEngine,evaluateDungeonStyleRank,loadM1CampaignData,loadValidatedGameData,
  MemoryStorageAdapter,resolveNeighborCoord,type DungeonDefinition,type DungeonDifficulty,
} from '@core/index';
import {campaignMaps} from '@core/journey';
import {campaignLayout} from '@core/sideRoutes';
import {planEncounter} from '@core/encounterPatterns';
import {captainOrder} from '@core/campaignCaptains';
import {TauriAuthoritativeStorageAdapter} from '@platform/storageAdapters';

const coreData=loadValidatedGameData(),m1Data=loadM1CampaignData(),maps=campaignMaps(m1Data);
const stage=(id:string)=>m1Data.dungeonById[id]!;
const hero=()=>createStarterProfile(m1Data.gearPool,'weapon_master');
function play(dungeon:DungeonDefinition,options:Partial<ConstructorParameters<typeof DungeonRunEngine>[0]>={}){
  return new DungeonRunEngine({coreData,m1Data,profile:hero(),dungeon,difficulty:'normal',seed:191,...options});
}
const step=(r:DungeonRunEngine)=>r.step(createEmptyRawInput());
const final=(d:DungeonDefinition)=>d.rooms.find(r=>r.type==='boss')!;
function atOrder(kind:string){
  const d=maps.find(d=>d.rooms.some(r=>r.patrol?.formation===kind))!;
  const run=play(d);
  run.enterRoom(d.rooms.find(r=>r.patrol?.formation===kind)!.coord,'west');
  return run;
}
describe('V31 routes and encounter objectives',()=>{
  it('retains all V30 room definitions, adds optional flanks and varies the last step',()=>{
    expect(CURRENT_WEAPON_RULES).toBeGreaterThanOrEqual(31);
    const approaches=new Set();
    for(const d of m1Data.dungeons){
      const old=campaignLayout(d,30);
      expect(old.rooms,d.id).toEqual(d.v30!.rooms);
      expect(old.bossId).toBe(d.v30!.bossId);
      expect(bossRoute(d).length).toBe(bossRoute(old).length);
      let room=d.rooms[0];
      for(const dir of bossRoute(d)){
        expect(room.patrol?.formation).not.toBe('outpost');
        const next=d.rooms.find(r=>r.coord===resolveNeighborCoord(room.coord,dir))!;
        if(next.type==='boss'&&maps.includes(d))approaches.add(room.patrol?.formation);
        room=next;
      }
      if(d.rooms.some(r=>r.patrol?.formation==='outpost'))expect(d.rooms.length).toBe(old.rooms.length+2);
      expect(m1Data.monsterById[d.bossId].tier).toBe(d.endTier);
      expect(d.endTier).not.toBe('normal');
    }
    expect(approaches).toEqual(new Set(['spring','pincer','duel','ward','hold','pursuit','raid','vanguard','relay']));
    expect(maps.filter(d=>d.rooms.some(r=>r.patrol?.formation==='outpost')).length).toBeGreaterThan(55);
    expect(new Set(maps.filter(d=>d.region==='ghent').map(d=>d.bossId)).size).toBe(8);
  });
  it('skips reinforcement only when the flagged runner dies first or the deadline is met',()=>{
    const intercept=atOrder('pursuit'),late=atOrder('pursuit');
    intercept.enemies.shift();step(intercept);
    late.enemies.pop();step(late);
    expect(intercept.fieldOrder?.result).toBe('success');
    expect(late.fieldOrder?.result).toBe('missed');
    for(const r of [intercept,late]){r.enemies.length=0;step(r);}
    expect(intercept.isRoomCleared()).toBe(true);
    expect(late.enemies.length).toBeGreaterThan(0);
    expect(late.isRoomCleared()).toBe(false);
    const fast=atOrder('raid'),slow=atOrder('raid');
    slow.fieldOrder!.elapsed=419;
    step(slow);
    for(const r of [fast,slow]){r.enemies.length=0;step(r);}
    expect(fast.isRoomCleared()).toBe(true);
    expect(slow.isRoomCleared()).toBe(false);
    expect(slow.fieldOrder?.result).toBe('missed');
    expect(fast.completedOrders).toBe(1);
    expect(slow.completedOrders).toBe(0);
    slow.enemies.length=0;step(slow);
    expect(slow.isRoomCleared()).toBe(true);
  });
  it('awards the flag recovery once, only after holding the area on the ground',()=>{
    const r=atOrder('hold'),p=r.player,order=r.fieldOrder!;
    Object.assign(p,{hp:100,mp:100,x:order.x,y:order.y,z:75});
    for(let i=0;i<12;i++)order.update(p,r.enemies);
    p.z=0;
    for(let i=0;i<71;i++)order.update(p,r.enemies);
    expect(p.hp).toBe(100);
    order.update(p,r.enemies);
    expect(order.result).toBe('success');
    for(let i=0;i<90;i++)order.update(p,r.enemies);
    expect(p.hp).toBe(100+Math.round(p.maxHp*.2));
    expect(p.mp).toBe(100+Math.round(p.maxMp*.2));
  });
  it('restores a cleared outpost from a cold gate and removes escorts on the same boss',()=>{
    const d=stage('gh_outskirts'),gate=final(d),side=d.rooms.find(r=>r.patrol?.formation==='outpost')!;
    const saveManager=new DualSlotSaveManager(new MemoryStorageAdapter());
    const direct=play(d),r=play(d,{saveManager});
    direct.enterRoom(gate.coord,'west');
    expect(direct.enemies.length).toBeGreaterThan(1);
    r.enterRoom(side.coord,'west');
    r.enemies.length=0;step(r);
    const profile=saveManager.loadProfile().data!;
    const resumed=play(d,{profile,saveManager,resumeSnapshot:profile.activeRun});
    expect(resumed.outpostTaken).toBe(true);
    expect(resumed.completedOrders).toBe(1);
    resumed.enterRoom(side.coord,'west');step(resumed);
    expect(resumed.completedOrders).toBe(1);
    resumed.enterRoom(gate.coord,'west');
    expect(resumed.enemies).toHaveLength(1);
    const captain=resumed.enemies[0]!;
    expect(captain.def.id).toBe(d.bossId);
    expect(captain.maxHp).toBe(direct.enemies[0].maxHp);
    expect(captain.toughness.current).toBeLessThan(direct.enemies[0].toughness.current);
    expect(captain.aiCooldownTicks).toBe(direct.enemies[0].aiCooldownTicks+54);
  });
  it('plays each attack order including the two-part counter without skipping the next order',()=>{
    const r=play(stage('gh_night_assault'));
    r.enterRoom(final(r.dungeon).coord,'west');
    const captain=r.enemies[0]!,names=new Set();
    for(let turn=1;turn<=3;turn++){
      planEncounter(captain,r.player,1);
      names.add(captain.aiMoveLabel);
      if(captainOrder(captain.def.id,turn,false)==='rebound')planEncounter(captain,r.player,2);
      expect(captain.attackNumber).toBe(turn);
      expect(captain.telegraphTicks).toBeGreaterThanOrEqual(36);
    }
    expect(names.size).toBe(3);
  });
  it('distinguishes normal, veteran and elite finales without scaling against the hero',()=>{
    const hp=(id:string,difficulty:DungeonDifficulty,weaponRules:30|31,level=85)=>{
      const profile=hero();profile.level=level;
      const r=play(stage(id),{profile,difficulty,weaponRules});
      r.enterRoom(final(r.dungeon).coord,'west');
      return r.enemies.find(e=>e.def.id===r.dungeon.bossId)!.maxHp;
    };
    for(const id of ['und_shallow_keep','snow_frozenheart','gh_supply_line','oc_kartel_hq','ps_grandine']){
      const curve=(['normal','expert','master','king','slayer'] as const).map(x=>hp(id,x,31));
      expect(curve[0],id).toBeGreaterThan(hp(id,'normal',30)*3);
      expect(curve[0]).toBe(hp(id,'normal',31,1));
      expect(curve.every((v,i)=>!i||v>curve[i-1])).toBe(true);
    }
    expect(hp('ps_grandine','slayer',31)).toBeLessThan(hp('ps_grandine','slayer',30));
    expect(hp('lorien_1','normal',31)).toBe(hp('lorien_1','normal',30));
    const pair=play(stage('snow_frozenheart'));
    pair.enterRoom(final(pair.dungeon).coord,'west');
    const [left,right]=pair.enemies;
    expect(right.x-left.x).toBeGreaterThan(400);
    expect(right.y-left.y).toBeGreaterThan(100);
  });
});

describe('V31 combat and settlement boundaries',()=>{
  it.each(['west','east'] as const)('walks the dragon clear of the %s camera edge before its first tell',door=>{
    const d=stage('snow_skasa_lair'),r=play(d);
    r.enterRoom(final(d).coord,door);
    const dragon=r.enemies[0],west=door==='west';
    const edge=west?0:r.roomGeometry.worldWidth;
    dragon.x=edge+(west?56:-56);
    r.player.x=edge+(west?160:-160);
    r.player.y=dragon.y;
    dragon.aiCooldownTicks=0;
    let warned=false;
    for(let tick=0;tick<100&&!warned;tick++){
      const cue=step(r).some(e=>e.type==='boss_cue');
      if(cue)expect(Math.abs(edge-dragon.x)-dragon.def.hurtboxHalfW).toBeGreaterThanOrEqual(24);
      warned ||= cue;
    }
    expect(warned).toBe(true);
  });

  it('stays in the boss room when the killing hit lands inside the return door during a native save',async()=>{
    let full=false;
    const disk=new Map<string,string>();
    const adapter=new TauriAuthoritativeStorageAdapter({invoke:async(cmd,args)=>{
      if(cmd==='list_save_keys')return [];
      if(full)throw Error('ENOSPC');
      disk.set(String(args!.key),String(args!.content));
      return true;
    }});
    await adapter.hydrateFromNativeDisk();
    const saveManager=new DualSlotSaveManager(adapter);
    const d=stage('und_shadow_labyrinth'),r=play(d,{saveManager});
    await adapter.flushNativeWrites();
    const end=final(d);
    r.enterRoom(end.coord,'east');
    await adapter.flushNativeWrites();
    r.enemies.forEach(e=>e.aiCooldownTicks=9999);
    for(let i=0;i<32;i++)step(r);
    const exit=r.roomGeometry.doors.east!;
    Object.assign(r.player,{x:exit.x,y:exit.y});
    full=true;
    r.enemies.forEach(e=>e.hp=0);
    step(r);
    expect(r.currentRoomCoord).toBe(end.coord);
    expect(r.waitingForSave).toBe(true);
    expect(r.clearSettlement).toBeNull();
    await expect(adapter.flushNativeWrites()).rejects.toThrow('ENOSPC');
    const tick=r.tick;step(r);
    expect(r.tick).toBe(tick);
    full=false;adapter.retry();await adapter.flushNativeWrites();
    expect(r.status).toBe('cleared');
    expect(r.currentRoomCoord).toBe(end.coord);
    expect(r.profile.activeRun).toBeNull();
    expect(saveManager.loadProfile().data?.pendingSettlement?.runId).toBe(r.runId);
    expect(saveManager.redeemPendingSettlement(r.profile,false).redeemedNow).toBe(true);
    await adapter.flushNativeWrites();
    expect(saveManager.redeemPendingSettlement(r.profile,false).redeemedNow).toBe(false);
  });

  it('vents AT-5T between volleys, including a dismount and remount during recovery',()=>{
    const r=play(stage('gh_south_gate'));
    r.enterRoom('1_0','west');
    const env=r.regionalEnv!,p=r.player;
    expect(env.def.kind).toBe('at5t_mech');
    Object.assign(p,{x:env.def.x,y:env.def.y,facing:1});
    for(const e of r.enemies)Object.assign(e,{x:p.x-125,y:p.y,aiCooldownTicks:9999});
    const fire=()=>r.step({...createEmptyRawInput(),attack:true});
    const board=()=>r.step({...createEmptyRawInput(),space:true});
    board();step(r);
    for(let i=0;i<4;i++){fire();if(i<3)step(r);}
    expect(env.mechOverheated).toBe(true);
    expect(env.mechRecoveryTicks).toBe(108);
    step(r);board();step(r);board();
    expect(env.mechMounted).toBe(true);
    expect(env.mechOverheated).toBe(true);
    for(let i=0;i<104;i++)step(r);
    expect(env.mechHeat).toBe(0);
    Object.assign(r.enemies[0],{x:p.x+150,y:p.y});
    const hp=r.enemies[0].hp;
    fire();
    expect(r.enemies[0].hp).toBeLessThan(hp);
    expect(env.mechHeat).toBe(25);
    expect(p.activeSkill).toBeNull();
  });
  it('parks the walker where the player exits and keeps heat and armour after reboarding',()=>{
    const r=play(stage('gh_south_gate'),{difficulty:'slayer'});
    r.enterRoom('1_0','west');
    const env=r.regionalEnv!,p=r.player;
    expect(env.mechHp).toBeGreaterThan(3000);
    Object.assign(p,{x:env.def.x,y:env.def.y});
    r.enemies.forEach(e=>{e.aiCooldownTicks=9999;e.x=p.x-100;});
    const board=()=>r.step({...createEmptyRawInput(),space:true});
    board();step(r);
    r.step({...createEmptyRawInput(),attack:true});
    env.damageAt5t(3000);const hp=env.mechHp;
    p.x+=320;const parked=p.x;
    board();step(r);
    expect(env.mechMounted).toBe(false);
    expect(env.interactionPoint.x).toBe(parked);
    board();
    expect(env.mechMounted).toBe(true);
    expect(env.mechHp).toBe(hp);
    expect(env.mechHeat).toBe(25);
  });
  it('keeps the mirror intact until a response plus three different moves and resets at the gate',()=>{
    const profile=hero();profile.level=85;profile.awakeningTier=2;
    const r=play(buildTrueAwakeningTrialDungeon('weapon_master'),{profile,difficulty:'king'});
    const mirror=r.mirrorChallenge!;
    expect(r.enemies[0].def.name).toBe('心魔 · 万刃宗师之影');
    expect(r.enemies[0].def.shortName).toBe('心魔');
    expect(m1Data.monsterById.boss_soldoros_f100.name).toContain('100层');
    mirror.hit('A',false);mirror.hit('A',false);mirror.hit('Z',false);
    step(r);expect(mirror.hits.size).toBe(2);
    mirror.hit('D',false);step(r);
    expect(mirror.shattered).toBe(false);
    mirror.hit('A',true);step(r);
    expect(mirror.shattered).toBe(true);
    expect(r.enemies[0].aiCooldownTicks).toBe(165);
    step(r);expect(r.enemies[0].aiCooldownTicks).toBeLessThan(165);
    r.retryCurrentRoomFromGate();
    expect(r.mirrorChallenge!.hits.size).toBe(0);
    expect(r.mirrorChallenge!.shattered).toBe(false);
  });
  it('ends a practice kill without creating loot, escrow, or a clear receipt',()=>{
    const d=stage('ps_grandine'),profile=hero();
    const r=play({...d,rooms:[{...final(d),doors:[]}]},{profile,practice:true});
    const before=structuredClone(profile.materials);
    r.enemies.forEach(e=>e.hp=0);step(r);
    expect(r.status).toBe('cleared');
    expect(r.collectedGold).toBe(0);
    expect(r.collectedGear).toHaveLength(0);
    expect(r.groundLoot).toHaveLength(0);
    expect(r.clearSettlement).toBeNull();
    expect(profile.pendingSettlement).toBeFalsy();
    expect(profile.materials).toEqual(before);
    expect(profile.clearedDungeons).not.toContain(d.id);
  });
  it('recognizes a short, clean ranged clear without turning every quick kill into a top rank',()=>{
    // Nine rooms of the elemental caster's Black Crusade run: 41.62 s with no hits.
    const actions={maxCombo:13,counterCount:11,backAttackCount:0,groggyBreaks:0,hitsTaken:0};
    const journey={rooms:9,ticks:2497,revives:0,difficulty:'normal' as const};
    expect(evaluateDungeonStyleRank({...actions,journey})).toBe('SSS');
    expect(evaluateDungeonStyleRank({...actions,journey:{...journey,ticks:4200}})).toBe('SS');
    expect(evaluateDungeonStyleRank({...actions,journey,hitsTaken:2})).not.toBe('SSS');
    expect(evaluateDungeonStyleRank({...actions,journey,maxCombo:2,counterCount:0})).not.toBe('SSS');
  });
  it('caps rank for taking hits or reviving and leaves the legacy formula intact',()=>{
    const actions={maxCombo:30,counterCount:10,backAttackCount:6,groggyBreaks:4,hitsTaken:0};
    const journey={rooms:8,ticks:2200,revives:0,difficulty:'normal' as const};
    expect(evaluateDungeonStyleRank({...actions,journey})).toBe('SSS');
    expect(evaluateDungeonStyleRank({...actions,journey:{...journey,revives:1}})).toBe('S');
    expect(evaluateDungeonStyleRank({...actions,journey,hitsTaken:18})).toBe('A');
    expect(evaluateDungeonStyleRank({...actions,journey,hitsTaken:24})).toBe('B');
    expect(evaluateDungeonStyleRank({...actions,hitsTaken:5})).toBe('SSS');
  });
});
