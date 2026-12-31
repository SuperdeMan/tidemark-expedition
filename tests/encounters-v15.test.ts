import {describe,it,expect} from 'vitest';
import {createEmptyRawInput,createStarterProfile,loadValidatedGameData,loadM1CampaignData,DIFFICULTY_PARAMS,
  DungeonRunEngine,MemoryStorageAdapter,DualSlotSaveManager,hellRange,buildArenaMatchDungeon,buildDeathTowerFloorDungeon,
  buildDespairTowerFloorDungeon,verifyArenaReplayDeterminism,rollVeryHardHellDrop,SeededPRNG,instantiateGear,
  type DungeonDefinition,type ClassId,type DungeonEnemyInstance} from '@core/index';
import {accessibleStage,nextStage} from '@core/journey';
import {chooseMentorTechnique} from '@core/combatChoices';
import {measureEquipment} from '@core/gearReview';
import {isReflectedProjectile} from '@core/encounterPatterns';
import {bossRoute} from '@core/campaignRoutes';
import {campaignLayout} from '@core/sideRoutes';

const coreData=loadValidatedGameData(),m1Data=loadM1CampaignData();
const fresh=()=>createStarterProfile(m1Data.gearPool);
type Options=Partial<ConstructorParameters<typeof DungeonRunEngine>[0]>;
const ready=(job:ClassId='weapon_master')=>{
  const p=fresh();
  p.level=85;p.jobId=job;p.awakeningTier=3;p.materials.colorlessCubes=999;
  return p;
};
const field=(dungeon:DungeonDefinition=m1Data.dungeonById.lorien_1, options:Options={})=>
  new DungeonRunEngine({coreData,m1Data,dungeon,profile:ready(),difficulty:'normal',seed:80523,...options});
function boss(id:string,options:Options={}) {
  const d=m1Data.dungeonById[id];
  const r=field(d,options);
  r.enterRoom(d.rooms.find(room=>room.type==='boss')!.coord,'west');
  const e=r.enemies.find(m=>m.def.id===d.bossId)!;
  Object.assign(r.player,{x:640,y:390,maxHp:1e8,hp:1e8});
  Object.assign(e,{x:732,y:390,aiCooldownTicks:0});
  return {r,e};
}
const tick=(r:DungeonRunEngine,n:number)=>{for(let i=0;i<n;i++)r.step(createEmptyRawInput());};
const save=()=>new DualSlotSaveManager(new MemoryStorageAdapter());

describe('v15 campaign routes and tactical choices',()=>{
  it('finds a playable prerequisite from every district and never redirects a new player to a locked stage',()=>{
    const p=fresh();
    for (const d of m1Data.dungeons) {
      const reachable=accessibleStage(m1Data,p,d.id);
      expect(reachable?.unlockAfter,d.id).toBeFalsy();
    }
    expect(nextStage(m1Data,p)?.id).toBe('lorien_1');
    expect(accessibleStage(m1Data,p,'gf_shadow_thunderland')?.id).toBe('lorien_1');
    p.clearedDungeons.push('lorien_1');
    expect(nextStage(m1Data,p)?.id).toBe('lorien_deep');
    expect(accessibleStage(m1Data,p,'ps_grandine')?.id).toBe('lorien_deep');
  });
  it('pays a side-room reward once, persists it across a cold resume and permits the direct exit',()=>{
    const maps=m1Data.dungeons.filter(d=>d.rooms.some(r=>r.side));
    expect(maps.length).toBeGreaterThanOrEqual(16);
    for(const d of maps){
      const sm=save(),r=field(d,{saveManager:sm});
      const room=d.rooms.find(m=>m.side)!;
      const junction=d.rooms.find(m=>m.coord===room.coord.split('_')[0]+'_0')!;
      expect(campaignLayout(d,29).rooms.find(m=>m.coord===junction.coord)?.doors).toContain('east');
      expect(junction.doors).toContain(bossRoute(d,junction.coord)[0]);
      expect(bossRoute(d,junction.coord)[0]).not.toBe(room.coord.endsWith('_1')?'south':'north');
      expect(junction.doors).toContain(room.coord.endsWith('_1')?'south':'north');
      const expected=room.side!.reward;
      let n=0;
      const start=r.profile.materials.bossCatalysts;
      r.player.hp=10;
      r.enterRoom(room.coord,'south');
      r.enemies.length=0;
      r.step(createEmptyRawInput());
      expect(r.routeBonus).toBe(expected);
      if(expected==='camp')expect(r.player.hp).toBeGreaterThan(10);
      if(expected==='cache')n=1;
      const saved=sm.loadProfile().data!;
      const after=field(d,{profile:saved,saveManager:sm,resumeSnapshot:saved.activeRun});
      expect(after.routeBonus).toBe(expected);
      after.enterRoom(room.coord,'north');
      tick(after,2);
      expect(after.profile.materials.bossCatalysts).toBe(start+n);
      expect(after.enemies).toHaveLength(0);
      after.enterRoom(d.rooms.at(-1)!.coord,'west');
      const target=after.enemies.find(t=>t.def.id===d.bossId)!;
      if(expected==='breach')expect(target.toughness.current).toBe(Math.round(target.toughness.max*.8));
    }
  });
  it('requires a deliberate stop on switches, enforces order, and resets without charging items',()=>{
    const r=field(m1Data.dungeonById.ov_void_rift,{weaponRules:27});
    r.enterRoom('1_0','west');
    const puz=r.activePuzzle!,sw=puz.def.switches;
    const bag=structuredClone(r.profile.materials);
    Object.assign(r.player,{x:sw[0].x,y:sw[0].y});
    r.step({...createEmptyRawInput(),right:true});
    expect(puz.activatedSwitchIds).toHaveLength(0);
    Object.assign(r.player,{x:sw[1].x,y:sw[1].y});tick(r,1);
    expect(puz.activatedSwitchIds).toHaveLength(0);
    for (const tile of sw) {
      Object.assign(r.player,{x:tile.x,y:tile.y});tick(r,1);
    }
    expect(puz.solved).toBe(true);
    expect(r.profile.materials).toEqual(bag);
    expect(r.player.fairyAttackBonusPct).toBe(20);
  });
  it('carries the blessing and unfinished HP/MP before writing the next tower gate',()=>{
    const sm=save(),before=field(buildDeathTowerFloorDungeon(1),{isDeathTower:true});
    before.player.hp=120;before.player.mp=130;
    const d=buildDeathTowerFloorDungeon(2);
    const r=field(d,{towerFloor:2,isDeathTower:true,towerCubes:2,
      towerCarry:{player:before.player,blessing:'atk_18'},saveManager:sm});
    const snap=sm.loadRoomCheckpoint().data!;
    expect(snap.towerCubes).toBe(6);
    const cold=field(d,{profile:sm.loadProfile().data!,resumeSnapshot:snap});
    expect(cold.player.hp).toBe(r.player.hp);
    expect(cold.player.mp).toBe(r.player.mp);
    expect(cold.player.fairyAttackBonusPct).toBe(18);
  });
  it('unlocks a choice of hit-confirmed escape or resource banking, without free awards on a miss',()=>{
    const p=ready();
    expect(chooseMentorTechnique(p,'shift')).toBe(false);
    p.stealSkillLearned=true;
    chooseMentorTechnique(p,'shift');
    const r=field(undefined,{profile:p});
    const skill=r.getAvailableSkills().find(s=>s.slotKey==='A')!;
    expect(r.tryStartSkill(skill,false)).toBe(true);
    const y=r.player.y;
    r.step({...createEmptyRawInput(),jump:true,up:true});
    expect(r.player.y).toBe(y);
    tick(r,1);r.player.hasHitCurrentAction=true;
    r.step({...createEmptyRawInput(),jump:true,up:true});
    expect(r.player.y).toBe(y-72);
    expect(r.player.cooldowns.shift).toBe(180);
    chooseMentorTechnique(p,'reserve');
    const s=field(undefined,{profile:p});
    const skills=s.getAvailableSkills();
    const cube=skills.find(i=>i.cubeCost>0 && !['R','T','Y'].includes(i.slotKey))!;
    for (const [t,key] of ['A','A','Z','S'].entries()) s.choices.earn(skills.find(i=>i.slotKey===key)!,t,true);
    expect(s.choices.charges).toBe(3);
    p.materials.colorlessCubes=0;
    expect(s.tryStartSkill(cube,false)).toBe(true);
    expect(s.choices.charges).toBe(0);
    expect(p.materials.colorlessCubes).toBe(0);
  });
  it('compares two loadouts without touching the original character or its wallet',()=>{
    const p=ready(),g=instantiateGear(m1Data.gearPool.find(t=>t.id==='m3_epic_balmung_85')!,'comparison');
    p.inventory.push(g);
    const original=structuredClone(p);
    const result=measureEquipment(coreData,m1Data,p,g,'X');
    expect(result?.candidate.damage).toBeGreaterThan(result!.current.damage);
    expect(p).toEqual(original);
  });
});

describe('v15 threat cues, matchups and campaign loot',()=>{
  it('telegraphs every beat and never exceeds two ordinary attack reservations',()=>{
    for(const id of ['gf_blazing_grakqarak','gf_shadow_thunderland','sky_castellan_chamber','beh_second_spine',
      'und_shadow_labyrinth','und_dark_elf_cemetery','snow_skasa_lair','ancient_vilmark','ancient_screaming_cavern',
      'ancient_kings_ruin','ta_reshpon_delezie','anton_black_volcano']){
      const {r,e}=boss(id);
      const windows:number[]=[];
      let start=0;
      for(let i=0;i<1200&&windows.length<3;i++) {
        const prior=e.aiState;
        const ev=r.step(createEmptyRawInput());
        if (e.aiState==='windup' && prior!=='windup'){
          start=r.tick;
          expect(ev.some(evt=>evt.type==='boss_cue'&&evt.targetUid===e.uid),id).toBe(true);
          expect(r.telegraphs.some(t=>t.id===e.uid),id).toBe(true);
        }
        if (prior==='windup' && e.aiState==='active_attack') windows.push(r.tick-start);
        if (r.enemies.filter(t=>['windup','active_attack'].includes(t.aiState)).length>2) throw Error(id+' quota');
      }
      expect(windows,id).toHaveLength(3);
      expect(Math.min(...windows),id).toBeGreaterThanOrEqual(33);
    }
  });

  it('changes the ice attack height and makes the 90-tick breath avoidable',()=>{
    const {r,e}=boss('snow_skasa_lair');
    e.hp=e.maxHp*.5;tick(r,1);
    expect(e.telegraphTicks).toBe(90);
    expect(e.aiMoveZMax).toBeGreaterThan(100);
    const hp=r.player.hp;
    for(let i=0;i<95;i++)r.step({...createEmptyRawInput(),down:true});
    expect(r.player.hp).toBe(hp);
  });

  it('uses the attack identity instead of the distance or magic damage mode for reflections',()=>{
    const reflect=(id:string)=>{
      const s=Object.values(coreData.classPacks).flatMap(pack=>pack.skills).find(sk=>sk.id===id)!;
      return isReflectedProjectile(s,s.timeline.hits[0]);
    };
    expect(reflect('asura_z')).toBe(false);
    expect(reflect('wm_draw_sword')).toBe(false);
    expect(reflect('el_lantern_firebomb')).toBe(true);
    expect(reflect('rg_headshot')).toBe(true);
  });

  it('applies one timed repair only if its carrier survives',()=>{
    for (const intercept of [false,true]) {
      const {r,e}=boss('ancient_vilmark');
      e.hp=Math.round(e.maxHp*.7);
      const hp=e.hp;
      tick(r,1);
      const helper=r.enemies.find(m=>m.repair)!;
      expect(helper.repair?.owner).toBe(e.uid);
      if(intercept)helper.hp=0;
      tick(r,390);
      expect(e.hp).toBe(intercept?hp:hp+Math.round(e.maxHp*.06));
    }
  });

  it('diversifies arena and tower decisions, keeps old replay behavior, and retains long input sequences',()=>{
    const matches=Array.from({length:9},(_,i)=>field(buildArenaMatchDungeon(i+1),{isArenaMatch:true,arenaTier:i+1}));
    expect(new Set(matches.map(r=>r.enemies[0].duelStyle)).size).toBe(3);
    expect(new Set(matches.map(r=>r.enemies[0].maxHp)).size).toBe(9);
    const tower=Array.from({length:9},(_,i)=>field(buildDespairTowerFloorDungeon(i+1),{isDespairTower:true,despairFloor:i+1}));
    expect(new Set(tower.map(r=>r.enemies[0].duelStyle)).size).toBe(3);
    const legacy=field(buildArenaMatchDungeon(1),{isArenaMatch:true,arenaTier:1,weaponRules:14});
    expect(legacy.enemies[0].duelStyle).toBeUndefined();
    const r=matches[0],e=r.enemies[0];
    // Keep the live character moving. These input edges are real physics frames.
    for (let t=0;t<1206;t++)r.step({...createEmptyRawInput(),up:t%2===0,down:t%2===1});
    expect(e.hp).toBe(e.maxHp);
    expect(r.arenaRecordedFrames.length).toBeGreaterThan(1200);
    for(let t=0;t<4000&&r.status==='playing';t++){
      const p=r.player, input=createEmptyRawInput();
      if(Math.abs(e.x-p.x)>65 || Math.sign(e.x-p.x)!==p.facing)input[e.x>p.x?'right':'left']=true;
      if(Math.abs(e.y-p.y)>12)input[e.y>p.y?'down':'up']=true;
      if(Math.abs(e.x-p.x)<110 && !p.activeSkill && t%4===0) input.quickSlots['RTEGWQFDA'[t/4%9]]=true;
      else if(t%3===1)input.attack=true;
      r.step(input);
    }
    expect(r.status).toBe('cleared');
    expect(r.arenaLastReplay!.inputFrames.length).toBeGreaterThan(1200);
    expect(verifyArenaReplayDeterminism(coreData,r.arenaLastReplay!,m1Data).bitExactMatch).toBe(true);
  });

  it('scales fragment guarantees exactly as advertised and preserves the prior tier in v14',()=>{
    for(const tier of ['blue','crimson'] as const){
      for (const difficulty of Object.keys(DIFFICULTY_PARAMS) as (keyof typeof DIFFICULTY_PARAMS)[]) {
        const [min,max]=hellRange(tier,difficulty);
        const seed=new SeededPRNG(254),p=ready();
        for(let i=0;i<36;i++) {
          const draw=rollVeryHardHellDrop(p,m1Data.epicPool,seed,'test',15,tier,difficulty);
          expect(draw.totalFragments).toBeGreaterThanOrEqual(min);
          expect(draw.totalFragments).toBeLessThanOrEqual(max);
          expect(Object.values(draw.fragmentsGained).reduce((a,b)=>a+b,0)).toBe(draw.totalFragments);
        }
      }
    }
    expect(hellRange('crimson','slayer')).toEqual([22,33]);
    const old=rollVeryHardHellDrop(ready(),m1Data.epicPool,new SeededPRNG(1),'old',14,'blue','slayer');
    expect(old.totalFragments).toBeLessThanOrEqual(15);
    expect(old.totalFragments).toBeGreaterThanOrEqual(10);
  });
  it('does not show a failed hell flash or reroll a queued reward after restarting',()=>{
    const d=m1Data.dungeonById.ps_grandine, sm=save(),r=field(d,{saveManager:sm,hellMode:true});
    const at=d.rooms.find(room=>room.type==='fairy_shrine')!;
    r.enterRoom(at.coord,'west');
    expect(r.enemies.filter(e=>e.duelStyle)).toHaveLength(4);
    const kill=(foes:DungeonEnemyInstance[])=>{foes.find(e=>e.def.id==='boss_hell_steel_king')!.hp=0;};
    const disk=sm.getStorage() as MemoryStorageAdapter;
    disk.simulateDiskFull=true;
    kill(r.enemies); tick(r,1);
    expect(r.status).toBe('settlement_persist_failed');
    expect(r.hellDropResult).toBeNull();
    disk.simulateDiskFull=false;
    r.retryPersistSettlement();
    const p=sm.loadProfile().data!,reward=p.pendingRewards![0];
    expect(reward.kind).toBe('hell_drop');
    expect(sm.redeemPendingReward(p,reward.rewardId).redeemedNow).toBe(true);
    const replay=field(d,{profile:p,saveManager:sm,resumeSnapshot:p.activeRun});
    kill(replay.enemies);tick(replay,1);
    expect(p.pendingRewards).toHaveLength(0);
    expect(p.redeemedRewardIds).toEqual([reward.rewardId]);
    expect(replay.hellDropResult).toBeNull();
  });
});

describe('v15 simultaneous inputs and recovery at map edges',()=>{
  it('turns once before a fresh attack and can hit a target that is against the left boundary',()=>{
    const r=field(undefined,{profile:ready('spitfire')});
    const e=r.enemies[0];
    r.enemies.splice(1);
    Object.assign(r.player,{x:98,y:344,facing:1});
    Object.assign(e,{x:56,y:345,hp:1e6,maxHp:1e6});
    r.step({...createEmptyRawInput(),left:true,attack:true});
    expect(r.player.facing).toBe(-1);
    tick(r,40);
    expect(r.totalDamageDealt).toBeGreaterThan(0);
  });

  it('does not wait forever for an unreachable flank beyond the room boundary',()=>{
    const r=field(),e=r.enemies[0];
    r.enemies.splice(1);
    Object.assign(r.player,{x:98,y:344});
    Object.assign(e,{x:56,y:345,aiCooldownTicks:0});
    tick(r,2);
    expect(e.aiState).toBe('windup');
  });

  it.each([['mechanic','S'],['launcher','F']] as const)('clears the action when %s dies in the middle of a cast', (job,slot)=>{
    const r=field(undefined,{profile:ready(job)});
    const e=r.enemies[0];
    r.profile.consumables.sacredBlessing=0;
    r.player.hp=1;
    Object.assign(e,{x:r.player.x+50,y:r.player.y,facing:-1,aiTick:0,aiState:'active_attack',aiMoveOffsetX:50,aiMoveHalfW:80});
    r.step({...createEmptyRawInput(),quickSlots:{[slot]:true}});
    expect(r.status).toBe('player_dead');
    expect(r.useReviveCoin()).toBe(true);
    expect(r.player.activeSkill).toBeNull();
    r.step({...createEmptyRawInput(),attack:true});
    expect(r.player.activeSkill?.slotKey).toBe('X');
  });
});
