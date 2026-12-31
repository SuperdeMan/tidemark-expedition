import { describe, expect, it } from 'vitest';
import { V36_COMBAT_REVISION, type CombatRevisionV36 } from '../src/core/v36Combat';
import {
  CombatSimulation, DungeonRunEngine, createStarterProfile, createEmptyRawInput, instantiateGear, registerSecondaryWeapon,
  loadM1CampaignData, loadValidatedGameData, createDefaultHotbarLayoutV36, getVisibleSkillCatalog,
  type ClassId, type RawInputState,
} from '../src/core/index';

const coreData=loadValidatedGameData(),m1Data=loadM1CampaignData();
const seed=190362;
const profile=(job:ClassId)=>{
  const p=createStarterProfile(m1Data.gearPool,job);
  p.level=85;p.awakeningTier=3;p.materials.colorlessCubes=999;
  return p;
};
const runArgs=(job:ClassId)=>({profile:profile(job),coreData,m1Data,seed,dungeon:m1Data.dungeonById.lorien_1!,
  difficulty:'normal' as const,weaponRules:36 as const});
type Engine=CombatSimulation|DungeonRunEngine;
function scene(job:ClassId,mode:'campaign'|'dojo',revision:CombatRevisionV36=V36_COMBAT_REVISION){
 const e=mode==='campaign'?new DungeonRunEngine({...runArgs(job),v36CombatRevision:revision,isReplayPlayback:revision!==V36_COMBAT_REVISION}):
   new CombatSimulation(coreData,seed,36,false,revision);
 if(e instanceof CombatSimulation){
   e.switchClass(job);e.resetDojo();e.spawnTarget('dojo_void_ferman');e.aiAttackEnabled=false;
   e.talismanEnabled=false;
 }else e.enemies.splice(1);
 const t=e instanceof CombatSimulation?e.enemy:e.enemies[0]!;
 const p=e.player;
 Object.assign(p,{x:510,y:390,facing:1,maxMp:80000,mp:80000,colorlessCubes:999});
 Object.assign(t,{x:581,y:390,z:0,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
 t.def={...t.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
 return {e,p,t};
}
function step(e:Engine,extra:Partial<RawInputState>={}){return e.step({...createEmptyRawInput(),...extra})}
function flip(e:Engine){step(e,{hotbarPageToggle:true});step(e)}
function shoot(e:Engine,key:string,ticks=130,fast=false){
 const events=[],shapes=new Set<string>();
 for(let t=0;t<ticks;t++){
   const input=t?{attack:fast&&t%3===0&&e.getActiveCastVisualSnapshot()?.channelState?.phase==='loop'}:
     key==='X'?{attack:true}:{quickSlots:{[key]:true}};
   events.push(...step(e,input));
   for(const p of e.getActiveProjectilesSnapshot())shapes.add(p.shapeV36??p.shape);
   if(t>3&&!e.player.activeSkill&&!e.player.hitstopTicks&&!e.getActiveProjectilesSnapshot().length)break;
 }
 return {events,shapes,hits:events.filter(x=>x.type==='hit')};
}

it('cuts directly to the hammer finish only for a successful mid-dance swap',()=>{
  const args=runArgs('weapon_master');
  const club=instantiateGear(m1Data.gearPool.find(w=>w.weaponSubType==='bludgeon')!,'v36-alt');
  args.profile.inventory.push(club);
  expect(registerSecondaryWeapon(args.profile,club.uid).ok).toBe(true);
  const e=new DungeonRunEngine(args);
  e.enemies.splice(1);
  Object.assign(e.player,{x:510,y:390,mp:50000,maxMp:50000});
  Object.assign(e.enemies[0],{x:585,y:390,aiCooldownTicks:5000,hp:1e9,maxHp:1e9});
  step(e,{quickSlots:{W:true}});
  expect(e.tryHotSwapWeapon().swapped).toBe(false);
  for(let t=0;t<18;t++)step(e);
  expect(e.tryHotSwapWeapon({wheelOrModalOpen:true}).swapped).toBe(false);
  expect(e.getActiveCastVisualSnapshot()?.channelState?.phase).toBe('loop');
  expect(e.tryHotSwapWeapon().swapped).toBe(true);
  expect(e.getActiveCastVisualSnapshot()?.channelState?.phase).toBe('finisher');
  let waves=0;
  const events=Array.from({length:72},()=>{
    const ev=step(e);
    waves+=e.getActiveProjectilesSnapshot().filter(v=>v.skillId==='wm_illusion_sword_dance').length;
    return ev;
  }).flat();
  expect(events.filter(v=>v.type==='hit'&&v.vfxType==='wm_blunt_impact')).toHaveLength(1);
  expect(waves).toBe(0);
  expect(e.tryHotSwapWeapon().swapped).toBe(false);
});

it('sweeps to the rear, misses the corner and excludes each struck target from the forward wave',()=>{
  const args=runArgs('weapon_master'),e=new DungeonRunEngine(args);
  Object.assign(e.player,{x:480,y:390,facing:1,maxMp:80000,mp:80000,colorlessCubes:999});
  const foe=e.enemies[0]!;
  e.enemies.splice(0);
  for(const [uid,x,y] of [[11,-270,0],[12,100,0],[13,565,0],[14,-349,130]] as const){
    const f=structuredClone(foe);
    Object.assign(f,{uid,x:480+x,y:390+y,z:0,maxHp:1e9,hp:1e9,aiCooldownTicks:9999});
    f.def={...f.def,anchored:true,moveSpeedX:0,moveSpeedY:0,hurtboxHalfY:12,hurtboxHalfW:15};
    e.enemies.push(f);
  }
  flip(e);
  const {hits}=shoot(e,'Q',150);
  const real=hits.filter(v=>v.skillId==='wm_draw_sword_ex');
  expect(real.map(v=>v.targetUid).sort()).toEqual([11,12,13]);
  expect(real.find(v=>v.targetUid===13)!.tick).toBeGreaterThan(real.find(v=>v.targetUid===12)!.tick+12);
});

it('removes the carried blade on a dojo reset or class change',()=>{
  for(const reset of [true,false]){
    const {e,p}=scene('berserker','dojo');
    if(!(e instanceof CombatSimulation))throw Error('expected dojo');
    step(e,{quickSlots:{R:true}});
    for(let i=0;i<34;i++)step(e);
    expect(e.skillPrimitives.getCarriedBloodSword()?.tier).toBe(1);
    if(reset)e.resetDojo();else e.switchClass('weapon_master');
    expect(e.skillPrimitives.getCarriedBloodSword()).toBeNull();
    expect(e.player.buffs.some(b=>b.id==='bz_carried_sword')).toBe(false);
    expect(p.buffs.some(b=>b.id==='bz_carried_sword')).toBe(false);
  }
});

for(const mode of ['campaign','dojo'] as const)describe('V36 skill identities and cadence / '+mode,()=>{
 it('fires five headshots with one press and one fee, even if the key stays down',()=>{
   for(const hold of [false,true]){
     const {e,t}=scene('ranger',mode);
     const id='rg_multi_headshot';
     t.x=e.player.x+160;
     const cubes=()=>e instanceof CombatSimulation?e.player.colorlessCubes:e.profile.materials.colorlessCubes;
     const before=cubes();
     const events=Array.from({length:111},(_,i)=>step(e,{quickSlots:{W:hold||i===0}})).flat();
     expect(events.filter(v=>v.type==='skill_cast').map(x=>x.skillId)).toEqual([id]);
     expect(events.filter(v=>v.type==='hit'&&v.skillId===id).map(v=>v.tick)).toEqual([4,20,36,52,69]);
     expect(cubes()).toBe(before-1);
   }
   const {e}=scene('ranger',mode,4);
   expect(shoot(e,'W').hits).toHaveLength(1);
 });

 it('aims each shot separately and permits a faster follow-up without firing twice',()=>{
   const {e,p,t}=scene('ranger',mode);
   t.x+=65;
   const events=Array.from({length:90},(_,n)=>step(e,{quickSlots:{W:n===0},attack:[5,15,25,35].includes(n),
     left:n===6,right:n===24})).flat();
   expect(events.filter(v=>v.type==='rekka_stage').map(v=>v.facing)).toEqual([1,-1,-1,1,1]);
   expect(events.filter(v=>v.type==='hit'&&v.skillId==='rg_multi_headshot').map(v=>v.tick)).toEqual([4,34,45]);
   expect(p.activeSkill).toBeNull();
 });

 it('drives a free target forward until the wave orb explodes and preserves old replay behavior',()=>{
   for(const revision of [4,V36_COMBAT_REVISION] as const){
     const {e,p,t}=scene('asura',mode,revision);
     t.def={...t.def,tier:'normal',anchored:false};
     const x=t.x=p.x+100;
     const track:number[]=[],hits=[];
     for(let i=0;i<105;i++){
       const events=step(e,{quickSlots:{W:i===0}});
       const orb=e.getActiveProjectilesSnapshot().find(s=>s.skillId==='asura_w');
       if(orb)track.push(orb.x);
       for(const ev of events)if(ev.type==='hit'&&ev.skillId==='asura_w'){
         hits.push(ev);
         if(ev.vfxType==='wave_orb_burst'){
           if(revision===4)expect(t.x).toBeLessThanOrEqual(x);
           else expect(t.x-x).toBeCloseTo(175.5);
         }
       }
     }
     expect(hits).toHaveLength(19);
     expect(hits.at(-1)?.vfxType).toBe('wave_orb_burst');
     expect(track.at(-1)!-track[0]!).toBeCloseTo(revision===4?0:175.5);
   }
 });

 it('carries a blood sword on held R and separates the landing from 27 eruption pulses',()=>{
   const {e,p,t}=scene('berserker',mode);
   const id='bz_extreme_overkill',r={quickSlots:{R:true}};
   t.x=695;
   const events=Array.from({length:125},()=>step(e,r)).flat();
   expect(events.some(v=>v.type==='hit'||v.type==='secondary_trigger_fired')).toBe(false);
   expect(e.getActiveProjectilesSnapshot()).toHaveLength(0);
   expect(e.getPendingSecondaryTriggerVisuals()).toMatchObject([{skillId:id,kind:'sword_charge',stacks:1}]);
   expect(p.buffs.find(b=>b.id==='bz_carried_sword')).toMatchObject({attackSpeedPct:15,moveSpeedPct:15});
   step(e);
   const cubes=()=>e instanceof CombatSimulation?e.player.colorlessCubes:e.profile.materials.colorlessCubes;
   const first=cubes(),cd=p.cooldowns[id]!;
   p.mp=0;
   const trigger=step(e,r);
   expect(trigger.filter(v=>v.type==='secondary_trigger_fired')).toHaveLength(1);
   expect(trigger.some(v=>v.type==='hit'||v.type==='skill_cast')).toBe(false);
   expect(cubes()).toBe(first);
   expect(p.cooldowns[id]).toBe(cd-1);
   const x=p.x;
   let peak=0;
   const strokes=Array.from({length:175},(_,i)=>{
     const ev=step(e,i>66?{left:true}:{});
     peak=Math.max(peak,p.z);
     if(i===25)expect(p.x).toBeCloseTo(x+72);
     return ev;
   }).flat().filter(v=>v.type==='hit'&&v.skillId===id);
   expect(peak).toBeGreaterThan(70);
   expect(strokes).toHaveLength(28);
   expect(strokes[0]?.vfxType).toBe('awakening_blood_sword');
   expect(strokes.at(-1)?.vfxType).toBe('awakening_blood_finale');
   expect(strokes.map(v=>v.tick-strokes[0]!.tick)).toEqual(Array.from({length:28},(_,i)=>i*3));
   expect(e.getPendingSecondaryTriggerVisuals()).toHaveLength(0);
   expect(e.getActiveFieldsSnapshot()).toHaveLength(0);
   expect(p.buffs.some(b=>b.id==='bz_carried_sword')).toBe(false);
 });

 it('uses the actual hotbar binding, buffers hitstop input and gains blood only on contact',()=>{
   const {e,p}=scene('berserker',mode);
   const bar=createDefaultHotbarLayoutV36(getVisibleSkillCatalog('berserker',36));
   bar.pageB.Y=bar.pageA.R;bar.pageA.R=null;e.setHotbarLayout(bar);
   flip(e);
   step(e,{quickSlots:{Y:true}});
   for(let i=0;i<37;i++)step(e);
   flip(e);
   step(e,{quickSlots:{R:true}});
   expect(e.skillPrimitives.getCarriedBloodSword()).toMatchObject({units:0,queued:false});
   flip(e);
   step(e,{attack:true});
   for(let i=0;i<20&&!p.hitstopTicks;i++)step(e);
   expect(p.hitstopTicks).toBeGreaterThan(0);
   expect(e.skillPrimitives.getCarriedBloodSword()?.units).toBe(1);
   const events=step(e,{quickSlots:{Y:true}});
   for(let i=0;i<176;i++)events.push(...step(e));
   expect(events.filter(v=>v.type==='secondary_trigger_fired')).toHaveLength(1);
   expect(events.filter(v=>v.type==='hit'&&v.skillId==='bz_extreme_overkill')).toHaveLength(28);
 });

 it('plays the earlier homing-array rules only for older recordings',()=>{
   const {e}=scene('berserker',mode,4);
   step(e,{quickSlots:{R:true}});
   for(let i=0;i<45;i++)step(e);
   expect(e.getActiveProjectilesSnapshot().some(x=>x.skillId==='bz_extreme_overkill'&&
     (x.shapeV36??x.shape)==='floating_array')).toBe(true);
   expect(e.skillPrimitives.getCarriedBloodSword()).toBeNull();
 });

 it('keeps weapon-specific hits when speeding up, while playing the two old rhythms',()=>{
   for(const fast of [false,true]){
     const {e}=scene('weapon_master',mode);
     const {hits,shapes}=shoot(e,'W',230,fast);
     expect(hits.filter(v=>v.skillId==='wm_illusion_sword_dance')).toHaveLength(27);
     expect(shapes).toEqual(new Set(['crescent']));
   }
   const {e,t}=scene('weapon_master',mode);
   t.x=e.player.x+294;
   const {hits}=shoot(e,'W',240);
   expect(hits).toHaveLength(3);
   expect(hits[0]!.tick).toBeGreaterThan(100);
   expect(shoot(scene('weapon_master',mode,2).e,'W').hits).toHaveLength(8);
   const old=scene('weapon_master',mode,1);
   expect(shoot(old.e,'W').hits).toHaveLength(1);
 });
 it('fires Western Fire only behind the initial facing and never turns on a rejected cast',()=>{
   for(const dir of [1,-1] as const)for(const relative of [1,-1]){
     const {e,p,t}=scene('ranger',mode);
     flip(e);p.facing=dir;t.x=p.x+dir*relative*198;
     const {events,hits}=shoot(e,'A');
     expect(events.some(x=>x.type==='skill_cast'&&x.skillId==='rg_western_fire')).toBe(true);
     expect(p.facing).toBe(-dir);
     expect(hits.filter(v=>v.skillId==='rg_western_fire')).toHaveLength(relative<0?1:0);
     step(e,{quickSlots:{A:true}});
     expect(p.facing).toBe(-dir);
   }
   const old=scene('ranger',mode,1);
   flip(old.e);old.t.x=old.p.x+190;
   expect(shoot(old.e,'A').hits).toHaveLength(1);
   expect(old.p.facing).toBe(1);
 });
 it('lands the quantum bomb at its locked point, never sweeping downstream targets',()=>{
   for(const offset of [240,475]){
     const {e,p,t}=scene('launcher',mode);
     t.x=p.x+offset;
     const {hits,shapes}=shoot(e,'Q');
     expect(shapes).toEqual(new Set(['falling_barrage']));
     expect(hits.filter(h=>h.skillId==='launcher_q')).toHaveLength(offset===240?1:0);
   }
 });
 it('uses one of 24 light rounds per shot, including misses, and leaves kicks alone',()=>{
   const {e,p,t}=scene('ranger',mode);
   flip(e);shoot(e,'S');flip(e);
   const buff=()=>p.buffs.find(b=>b.id==='buff_rg_silver_bullet');
   expect(buff()?.silverRounds).toBe(24);
   expect(buff()?.skillAttackPct).toBe(0);
   expect(buff()?.physCritPct).toBe(0);
   shoot(e,'D');
   expect(buff()?.silverRounds).toBe(24);
   t.x=p.x+89;t.y=p.y;t.z=0;
   shoot(e,'A');
   expect(buff()?.silverRounds).toBe(23);
   expect(e.floatingNumbers.some(n=>n.kind==='white'&&n.label?.startsWith('银芯弹 '))).toBe(true);
   t.y=505;t.x=1200;
   shoot(e,'X');
   expect(buff()?.silverRounds).toBe(22);
 });
});
for(const mode of ['campaign','dojo'] as const)describe('Conditional V36 attacks / '+mode,()=>{
 it('allows a dragon lunge before the finisher, never a second one afterwards',()=>{
   const run=(revision:CombatRevisionV36,early:boolean)=>{
     const {e}=scene('nen_master',mode,revision);
     flip(e);
     const events=[];
     let first=-1;
     for(let t=0;t<165;t++){
       const pressed=t<74||(early?t===76:first>=0&&t===first+2);
       for(const evt of step(e,{quickSlots:{S:pressed}})){
         if(evt.skillId!=='nen_master_thunder_dragon')continue;
         if(evt.type==='hit'&&evt.vfxType==='laser_beam_sheet'&&first<0)first=t;
         events.push(evt);
       }
     }
     return [events.filter(v=>v.type==='hit'&&v.vfxType==='laser_beam_sheet').length,
       events.filter(v=>v.type==='secondary_trigger_fired').length];
   };
   expect(run(5,false)).toEqual([2,1]);
   expect(run(V36_COMBAT_REVISION,false)).toEqual([1,0]);
   expect(run(V36_COMBAT_REVISION,true)).toEqual([1,1]);
 });
 it('defers the sheathing strike and keeps the marked target even when it moves away',()=>{
   const trial=(escape:boolean,revision:3|4)=>{
     const {e,t,p}=scene('vagabond',mode,revision);
     flip(e);
     const start=p.x,hits:number[]=[],bursts:number[]=[],frames=new Set<number>();
     let farthest=0;
     for(let n=0;n<96;n++){
       t.x=start+((n<16)===escape?80:441);t.y=p.y;t.z=0;
       for(const ev of step(e,n?{}:{quickSlots:{D:true}})){
         if(ev.type==='hit'&&ev.skillId==='vag_cherry_calamity')hits.push(n);
         if(ev.type==='secondary_trigger_fired')bursts.push(n);
       }
       const elapsed=e.getActiveCastVisualSnapshot().sheathe?.age;
       if(elapsed!==undefined&&elapsed>=0)frames.add(elapsed);
       farthest=Math.max(farthest,p.x-start);
     }
     return {hits,bursts,frames,farthest,end:p.x-start};
   };
   const hit=trial(true,4);
   expect(hit.hits).toEqual([34]);
   expect(hit.hits).toEqual(hit.bursts);
   expect(hit.end).toBeCloseTo(0);
   expect(hit.farthest).toBeGreaterThan(240);
   expect(hit.frames.size).toBeGreaterThanOrEqual(7);
   expect(trial(false,4).hits).toEqual([]);
   expect(trial(true,3).end).toBeGreaterThan(40);
 });
 it('ends the fourth lotus stroke at the selected position and keeps a full eight contacts',()=>{
   for(const stay of [false,true]){
     const {e,t,p}=scene('vagabond',mode);
     const layout=e.getActiveHotbarSlotsV36().resolvedLayout;
     const key=Object.entries(layout.pageB).find(([,id])=>id==='vag_lotus_dance')![0];
     flip(e);
     const start=p.x,stages=new Set<number>(),hits=[];
     for(let n=0;n<154;n++){
       Object.assign(t,{x:start+80,y:p.y,z:0,vx:0,vy:0,vz:0});
       const state=e.getActiveCastVisualSnapshot();
       if(state.rekkaTotalStages)stages.add(state.rekkaStageIndex);
       const events=step(e,n?{right:stay&&state.rekkaStageIndex===2}:{quickSlots:{[key]:true}});
       hits.push(...events.filter(v=>v.type==='hit'&&v.skillId==='vag_lotus_dance'));
     }
     expect(stages.size).toBe(4);
     expect(hits).toHaveLength(8);
     expect(p.x-start).toBeCloseTo(stay?136:0);
   }
 });
 it('hands the sword field off only after three real slashes and continues while moving',()=>{
   const build=profile('weapon_master');
   build.equippedTalismans=['voycp_weapon_master_W'];
   const e=mode==='campaign'?new DungeonRunEngine({...runArgs('weapon_master'),profile:build}):
     new CombatSimulation(coreData,seed,36);
   if(e instanceof CombatSimulation){
     e.switchClass('weapon_master');e.resetDojo();e.spawnTarget('dojo_void_ferman');e.aiAttackEnabled=false;
     e.trainWith(build,m1Data);e.talismanEnabled=true;
   }else e.enemies.splice(1);
   const p=e.player,t=e instanceof CombatSimulation?e.enemy:e.enemies[0]!;
   Object.assign(p,{x:500,y:390,facing:1,mp:80000,maxMp:80000,colorlessCubes:999});
   Object.assign(t,{x:570,y:390,z:0,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
   t.def={...t.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
   let fieldX:number|undefined,first=0,rest=0;
   for(let n=0;n<147;n++){
     const events=step(e,n===0?{quickSlots:{W:true}}:fieldX!==undefined?{left:true}:{});
     const field=e.getActiveFieldsSnapshot().find(f=>f.dedupeKey==='cp01_wm_sword_phantom');
     if(field){
       expect(first).toBe(3);
       expect(p.activeSkill?.id).not.toBe('wm_illusion_sword_dance');
       if(fieldX===undefined)fieldX=field.x;
       expect(field.x).toBe(fieldX);
     }
     for(const v of events)if(v.type==='hit'&&v.skillId==='wm_illusion_sword_dance'){
       if(fieldX===undefined)first++;else rest++;
     }
   }
   expect(first).toBe(3);expect(rest).toBe(7);
   expect(p.x).toBeLessThan(450);
   expect(e.getActiveFieldsSnapshot()).toHaveLength(0);
 });
 it('shows the actual Flowing Stance branch keys and persistent frenzy boost',()=>{
   const {e,p}=scene('weapon_master',mode);
   flip(e);step(e,{quickSlots:{S:true}});
   expect(e.getProfessionPrompt()?.detail).toBe('X 刺 · C 跃 · Z 升 · Space 狂');
   step(e);step(e,{space:true});
   expect(p.buffs.find(x=>x.id==='buff_wm_flowing_frenzy')?.physCritPct).toBe(12);
   expect(e.getProfessionPrompt()?.detail).toContain('暴击伤害 +15%');
 });
 it('shows the customized return key on a moving Gunhawk',()=>{
   const {e}=scene('ranger',mode);
   const bar=createDefaultHotbarLayoutV36(getVisibleSkillCatalog('ranger',36,{coreData,m1Data}));
   bar.pageB.Y=bar.pageA.E;bar.pageA.E=null;e.setHotbarLayout(bar);
   flip(e);step(e,{quickSlots:{Y:true}});
   const labels=[];
   for(let n=0;n<90;n++){labels.push(e.getProfessionPrompt()?.detail);step(e)}
   expect(labels).toContain('新按 Y 接枪投出下一段');
   expect(labels).not.toContain('新按 E 接枪投出下一段');
 });
 it('binds follow-ups to a live enemy and rejects unearned, stale and excess presses',()=>{
   for(const [job,key,charges] of [['letter_runner','S',2],['silent_keel','F',1],['night_pike','A',1]] as const){
     for(const state of ['live','miss','dead']){
       const {e,p,t}=scene(job,mode);
       t.facing=1;
       if(state==='miss'){t.x=1210;t.y=495;}
       const fired=[];
       for(let n=0;n<60;n++){
         if(state==='dead'&&n===8)t.hp=0;
         const press=n===0||n>10&&n%5===0&&!p.hitstopTicks;
         const events=step(e,press?{quickSlots:{[key]:true}}:{});
         for(const ev of events)if(ev.type==='secondary_trigger_fired'){
           expect(ev.skillId).toBe('voy_'+job+'_'+key);
           expect(events.some(v=>v.skillId===ev.skillId&&(v.type==='hit'||v.type==='counter'))).toBe(true);
           fired.push(ev);
         }
       }
       expect(fired,job+' / '+state).toHaveLength(state==='live'?charges:0);
     }
   }
 });
 it('routes assistant deployment and acid rain by skill identity after switching pages',()=>{
   for(const [job,source,start,action] of [['mechanic','A','Q','mechanic_assistant_A'],['witch','D','S','witch_acid_rain']] as const){
     for(const rebound of [false,true]){
       const {e,p}=scene(job,mode);
       const bar=createDefaultHotbarLayoutV36(getVisibleSkillCatalog(job,36,{coreData,m1Data}));
       bar.pageB.Y=bar.pageA[source];bar.pageA[source]=null;
       e.setHotbarLayout(bar);
       if(job==='mechanic'){
         step(e,{quickSlots:{G:true}});
         for(let n=0;n<95;n++)step(e);
       }
       step(e,{quickSlots:{[start]:true}});
       for(let n=0;n<100&&p.activeSkill&&p.skillTick<p.skillEffectiveTotalTicks*.49;n++)step(e);
       flip(e);
       expect(p.activeSkill?.id).toBe(job+'_'+start.toLowerCase());
       const key=rebound?'Y':source;
       step(e,{quickSlots:{[key]:true}});
       const state=e.professionActions.state;
       expect(state.lastTriggeredAction===action,job+'/'+key).toBe(rebound);
       if(job==='witch')expect(state.fieldZones.some(f=>f.kind==='witch_acid')).toBe(rebound);
       else expect((p.cooldowns.mechanic_a??0)>0).toBe(rebound);
     }
   }
 });
 it('keeps the set radius after consuming a shield, including the newly covered targets',()=>{
   for(const equipped of [false,true]){
     const build=profile('crusader');
     if(equipped){build.activeChronicleSetId='voyset_crusader_W';build.ownedChronicleSets=['voyset_crusader_W']}
     const e=mode==='campaign'?new DungeonRunEngine({...runArgs('crusader'),profile:build}):
       new CombatSimulation(coreData,seed,36);
     if(e instanceof CombatSimulation){
       e.switchClass('crusader');e.spawnTarget('dojo_void_ferman');e.trainWith(build,m1Data);e.aiAttackEnabled=false;
     }else e.enemies.splice(1);
     const p=e.player,t=e instanceof CombatSimulation?e.enemy:e.enemies[0]!;
     Object.assign(p,{x:460,y:390,facing:1,maxMp:100000,mp:100000,colorlessCubes:999});
     Object.assign(t,{x:898,y:390,z:0,maxHp:1e9,hp:1e9,aiCooldownTicks:9999});
     t.def={...t.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
     step(e,{quickSlots:{H:true}});
     for(let n=0;n<80&&p.activeSkill;n++)step(e);
     step(e);flip(e);
     expect(e.skillPrimitives.findProjectilesByTag('crusader_wall_target')).toHaveLength(1);
     step(e,{quickSlots:{W:true}});
     expect(p.activeSkill?.timeline.hits[0]?.fixedValue).toBe(51300);
     const contacts=[];let width=0;
     for(let n=0;n<52;n++){
       contacts.push(...step(e).filter(v=>(v.type==='hit'||v.type==='counter')&&v.skillId==='crusader_holy_shatter'));
       for(const box of p.activeHitboxes)width=Math.max(width,box.xMax-box.xMin);
     }
     expect(width).toBeCloseTo(equipped?943.2:720,3);
     expect(contacts).toHaveLength(equipped?1:0);
   }
 });
 it('prevents a released thundercloud from repeating damage after the finisher',()=>{
   const {e}=scene('asura',mode);flip(e);
   const events=[];
   for(let n=0;n<115;n++)events.push(...step(e,n===0||n===26?{quickSlots:{F:true}}:{}));
   const burst=events.find(v=>v.type==='secondary_trigger_fired'&&v.skillId==='asura_thunder_vajra');
   expect(burst).toBeDefined();
   expect(e.getActiveFieldsSnapshot().some(f=>f.skillId==='asura_thunder_vajra')).toBe(false);
   expect(events.filter(v=>v.type==='hit'&&v.skillId==='asura_thunder_vajra'&&v.tick>burst!.tick)).toHaveLength(0);
 });
});

it('spends the actual Nen dome on damage, bursts on break and never bursts twice',()=>{
 const e=new DungeonRunEngine(runArgs('nen_master'));
 const p=e.player,foe=e.enemies[0]!;
 e.enemies.splice(1);
 Object.assign(p,{x:510,y:390,facing:1,maxMp:80000,mp:80000});
 Object.assign(foe,{x:550,y:p.y,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
 flip(e);
 step(e,{quickSlots:{A:true}});
 for(let n=0;n<40;n++)step(e);
 const damage=(amount:number)=>{
   Object.assign(foe,{x:p.x+25,y:p.y,z:0,facing:-1,aiState:'active_attack',aiTick:0,
     aiHitLanded:false,aiMoveLabel:'重击',aiMoveIcon:'slash',aiMoveShape:'rect',atkPower:amount,
     frostLane:{hpAfterStatuses:foe.hp,bounds:{xMin:p.x-100,xMax:p.x+100,yMin:p.y-50,yMax:p.y+50,zMin:0,zMax:150}}});
   return step(e);
 };
 const integrity=()=>e.getActiveFieldsSnapshot().find(f=>f.skillId==='nen_master_ultimate_guard')?.domeIntegrity;
 const hp=p.hp;
 expect(integrity()).toBe(1);
 damage(280);
 expect(integrity()).toBeLessThan(1);
 expect(p.hp).toBe(hp);
 const events=damage(1e6);
 expect(p.hp).toBe(hp);
 expect(integrity()).toBeUndefined();
 for(let n=0;n<380;n++)events.push(...step(e,n===12?{quickSlots:{A:true}}:{}));
 const blasts=events.filter(x=>x.type==='runner_burst'&&x.skillId==='nen_master_ultimate_guard');
 expect(blasts).toHaveLength(1);
 expect(blasts[0]!.value).toBeGreaterThan(0);
});

it('saves remaining silver rounds, crit damage and damage reduction through a JSON room reload',()=>{
 const e=new DungeonRunEngine(runArgs('ranger'));flip(e);shoot(e,'S');flip(e);shoot(e,'X');
 const b=e.player.buffs.find(a=>a.id==='buff_rg_silver_bullet')!;
 b.critDmgPct=15;b.damageReductionPct=12;
 const snap=JSON.parse(JSON.stringify(e.buildRoomSnapshot()));
 const reload=new DungeonRunEngine({...runArgs('ranger'),resumeSnapshot:snap});
 const restored=reload.player.buffs.find(a=>a.id===b.id);
 expect(restored?.silverRounds).toBe(23);
 expect(restored).toMatchObject({critDmgPct:15,damageReductionPct:12});
});
