import { describe, expect, it } from 'vitest';
import {
  CombatSimulation, DungeonRunEngine, allocateSkillSp, allocateUniversalSkillSp,
  DualSlotSaveManager, MemoryStorageAdapter, instantiateGear,
  commandIssueBySkillId, createEmptyRawInput, createStarterProfile, getVisibleSkillCatalog,
  loadM1CampaignData, loadValidatedGameData, type ClassId, type PlayableJobId, type RawInputState,
} from '../src/core/index';
import { equipmentTrialMoves, measureEquipment } from '../src/core/gearReview';
import { townSkillLoadout } from '../src/core/townSkillLoadout';
import { activeTraining, powerRate, previewPoint, readTraining } from '../src/core/skillTraining';
import { SkillPrimitiveRuntime } from '../src/core/skillPrimitives';
import { round4Pose } from '../src/render/round4Art';
import { V35ClassSystemsRuntime } from '../src/core/v35ClassSystems';

const coreData=loadValidatedGameData(),m1Data=loadM1CampaignData();
const seed=3600;
function hero(job:PlayableJobId,level=85){
  const p=createStarterProfile(m1Data.gearPool,job);
  p.level=level;
  p.awakeningTier=level>=85?3:level>=75?2:level>=50?1:0;
  p.materials.colorlessCubes=999;
  return p;
}
function campaign(profile:ReturnType<typeof hero>){
  return new DungeonRunEngine({profile,coreData,m1Data,dungeon:m1Data.dungeonById.lorien_1!,
    difficulty:'normal',seed,weaponRules:36});
}
function dojo(job:ClassId){
  const e=new CombatSimulation(coreData,seed,36);
  e.switchClass(job);e.resetDojo();e.spawnTarget('dojo_void_ferman');e.aiAttackEnabled=false;
  return e;
}
type Engine=CombatSimulation|DungeonRunEngine;
function raw(e:Engine,extra:Partial<RawInputState>={}){
  return e.step({...createEmptyRawInput(),...extra});
}
function press(e:Engine,key:string,extra:Partial<RawInputState>={}){
  return raw(e,{quickSlots:{[key]:true},...extra});
}
function wait(e:Engine,ticks:number){
  for(let i=0;i<ticks;i++)raw(e);
}
function target(e:Engine){
  const foe=e instanceof DungeonRunEngine?e.enemies[0]!:e.enemy;
  foe.x=e.player.x+60;foe.y=e.player.y;foe.z=0;
  foe.hp=foe.maxHp=50_000_000;
  if(e instanceof DungeonRunEngine){
    e.enemies.splice(1);
    const t=e.enemies[0]!;
    t.aiCooldownTicks=9999;
    t.def={...t.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  }
}
function pageB(e:Engine,id:string){
  const map=e.getActiveHotbarSlotsV36().resolvedLayout.pageB;
  const slot=Object.keys(map).find(k=>map[k as keyof typeof map]===id);
  if(!slot)throw Error('Missing '+id);
  raw(e,{hotbarPageToggle:true});raw(e);
  return slot;
}
const metric=(e:Engine)=>e.getV35ClassMechanicSnapshot().voyageMeter;

describe('V36 actual town catalogue and saved layouts',()=>{
  it('projects every unlocked extension once in town and in both engines',()=>{
    let total=0;
    for(const job of ['slayer_novice',...Object.keys(coreData.classPacks)] as PlayableJobId[]){
      const p=hero(job);
      const deck=townSkillLoadout(p,coreData,m1Data);
      const catalog=getVisibleSkillCatalog(job,36,{coreData,m1Data});
      const ids=catalog.filter(s=>s.skillOrigin==='v36_active').map(s=>s.id);
      total+=ids.length;
      const assigned=Object.values(deck.layout.pageB).filter(Boolean);
      expect(assigned,job).toEqual([...new Set(assigned)]);
      expect(deck.selected.map(s=>s.id),job).toEqual(expect.arrayContaining(ids));
      expect(assigned,job).toEqual(expect.arrayContaining(ids));
      expect(deck.layout.pageB,job).toEqual(deck.recommended.pageB);
      const live=campaign(p).getActiveHotbarSlotsV36().resolvedLayout;
      expect(live.pageB,job).toEqual(deck.layout.pageB);
      if(job!=='slayer_novice')expect(dojo(job).getActiveHotbarSlotsV36().resolvedLayout.pageB,job).toEqual(live.pageB);
    }
    expect(total).toBe(95);
    const young=hero('weapon_master',8);
    expect(townSkillLoadout(young,coreData,m1Data).layout.pageA.D).toBe('nv_triple_slash');
    expect(campaign(young).getActiveHotbarSlotsV36().resolvedLayout.pageA.D).toBe('nv_triple_slash');
  });
  it('shows and charges a free relearn even with zero SP remaining',()=>{
    const p=hero('lime_fang'),id='lf_strengthen_throw';
    const s=townSkillLoadout(p,coreData,m1Data).byId.get(id)!;
    expect(powerRate(readTraining(p),s)).toBe(1);
    expect(allocateSkillSp(p,id,1).newLevel).toBe(2);
    expect(powerRate(readTraining(p),s)).toBeCloseTo(1.03);
    expect(allocateSkillSp(p,id,-2).newLevel).toBe(0);
    expect(townSkillLoadout(p,coreData,m1Data).byId.has(id)).toBe(false);
    expect(previewPoint(p,s,'sp',0)).toMatchObject({price:0,issue:'',more:1});
    expect(allocateSkillSp(p,id,1).ok).toBe(true);
    expect(activeTraining(p)!.skillSpLevels[id]).toBeUndefined();
    expect(powerRate(readTraining(p),s)).toBe(1);
  });
  it('keeps standalone stolen skills in training through switching, without leaking to another job',()=>{
    const p=hero('weapon_master'),id='steal_slayer_bremen';
    p.albertChallengePassed=true;p.learnedStealSkillsByJob={weapon_master:[id]};
    const l=townSkillLoadout(p,coreData,m1Data).layout;l.pageB.H=id;
    p.hotbarPages={weapon_master:{0:l}};
    const e=dojo('berserker');
    e.trainWith(p,m1Data);e.switchClass('weapon_master');e.resetDojo();
    const slot=pageB(e,id);
    expect(press(e,slot)).toContainEqual(expect.objectContaining({type:'skill_cast',skillId:id}));
    expect(e.professionActions.state.fieldZones.filter(z=>z.sourceSkillId===id)).toHaveLength(1);
    e.switchClass('berserker');
    expect(e.classPack.skills.some(s=>s.id===id)).toBe(false);
  });
  it('drops attack-only state but preserves independent protection when a long awakening crosses a door',()=>{
    for(const protection of [0,90]){
      const profile=hero('ranger'),e=campaign(profile);
      press(e,'R');wait(e,119);
      expect(e.player.activeSkill?.id).toBe('rg_awakening_scud_genocide');
      expect(e.player.invulnTicks).toBe(2);
      e.enemies.length=0;
      if(protection)e.player.invulnTicks=protection;
      raw(e);
      Object.assign(e.player,{x:e.roomGeometry.doors.east!.x,y:e.roomGeometry.doors.east!.y});
      raw(e,{right:true});
      expect(e.currentRoomCoord).toBe('1_0');
      expect(e.player.activeSkill).toBeNull();
      expect(e.player.invulnTicks).toBe(protection?88:0);
      expect(e.player.activeHitboxes).toHaveLength(0);
      const cold=new DungeonRunEngine({
        coreData,m1Data,profile:structuredClone(profile),dungeon:m1Data.dungeonById.lorien_1!,
        difficulty:'normal',seed,weaponRules:36,resumeSnapshot:JSON.parse(JSON.stringify(e.buildRoomSnapshot())),
      });
      for(let n=0;n<95;n++){
        expect(cold.computeArenaStateHash()).toBe(e.computeArenaStateHash());
        raw(e);raw(cold);
      }
    }
  });
  it('freezes only accessible account locks in the very first save and preserves them after resume',()=>{
    const p=hero('weapon_master');
    const l=townSkillLoadout(p,coreData,m1Data).layout;l.pageA.A=null;
    p.hotbarPages={weapon_master:{0:l}};
    const args={profile:p,coreData,m1Data,dungeon:m1Data.dungeonById.lorien_1!,
      difficulty:'normal' as const,seed,weaponRules:36 as const};
    const ids=['wm_sst','wm_draw_sword_ex','universal_leap','dk_h'];
    const e=new DungeonRunEngine({...args,requestedManualLocks:ids});
    const snapshot=JSON.parse(JSON.stringify(e.buildRoomSnapshot()));
    expect(snapshot.effectiveLockedManualSkills).toEqual(['wm_draw_sword_ex']);
    const reloaded=new DungeonRunEngine({...args,resumeSnapshot:snapshot,requestedManualLocks:[]});
    expect(reloaded.hasFrozenManualLocks).toBe(true);
    expect(reloaded.getLockedManualSkills()).toEqual(['wm_draw_sword_ex']);
    const sim=dojo('weapon_master');sim.trainWith(p,m1Data);
    expect(sim.resolveManualLockPreferences(ids)).toEqual(['wm_draw_sword_ex']);
    expect(dojo('dark_knight').resolveManualLockPreferences(['dk_a','dk_s','dk_d'])).toEqual([]);
  });
  it('replays the recorded B page even if the 15 second slice starts on a held toggle',()=>{
    const p=hero('weapon_master');
    const item=instantiateGear(m1Data.gearPool.find(t=>t.id==='m3_epic_balmung_85')!,'trial-b');
    p.inventory.push(item);
    const saveManager=new DualSlotSaveManager(new MemoryStorageAdapter());
    const e=new DungeonRunEngine({coreData,m1Data,profile:p,seed,weaponRules:36,difficulty:'normal',
      saveManager,dungeon:m1Data.dungeonById.lorien_1!,requestedManualLocks:['wm_draw_sword_ex']});
    target(e);
    raw(e,{hotbarPageToggle:true});
    press(e,'Q',{hotbarPageToggle:true});
    wait(e,899);
    const tape=e.recentTrial();
    expect(tape.frames).toHaveLength(901);
    expect(tape.effectiveLockedManualSkills).toEqual(['wm_draw_sword_ex']);
    const other=townSkillLoadout(p,coreData,m1Data).layout;
    other.pageB.Q=null;p.hotbarPages={weapon_master:{0:other}};
    for(const n of [15,30] as const){
      const result=measureEquipment(coreData,m1Data,p,item,'X',n,tape)!;
      for(const side of [result.current,result.candidate]){
        expect(side.firstCastId).toBe('wm_draw_sword_ex');
        expect(side.balmungEmptySummary.occupiedStaticB).toBe(4);
      }
    }
  });
  it('trials an off-bar air-only command without filling a slot or using the ground Z skill',()=>{
    const p=hero('grappler');p.emptiedQuickSlots=['A'];
    const item=instantiateGear(m1Data.gearPool.find(t=>t.id==='m3_epic_natural_guardian_85')!,'trial-air');
    p.inventory.push(item);
    const move=equipmentTrialMoves(p,coreData,m1Data).find(m=>m.skillId==='grappler_air_steiner')!;
    const result=measureEquipment(coreData,m1Data,p,item,move.slot,4,undefined,36,0,move.options)!;
    for(const side of [result.current,result.candidate]){
      expect(side.firstCastId).toBe(move.skillId);
      expect(side.balmungEmptySummary.effectiveEmptyCount).toBe(1);
    }
  });
  it('prevents class edits from taking learned universal commands',()=>{
    const p=hero('weapon_master');
    expect(allocateUniversalSkillSp(p,'univ_ancient_memory',1,36).ok).toBe(true);
    const deck=townSkillLoadout(p,coreData,m1Data);
    const memory=deck.universal.find(s=>s.id==='univ_ancient_memory')!;
    expect(commandIssueBySkillId(deck.commands,'wm_sst',memory.command)).toContain(memory.name);
  });
});

for(const where of ['campaign','dojo'] as const){
  const make=(job:ClassId):Engine=>where==='dojo'?dojo(job):campaign(hero(job));
  describe('V36 '+where+' input and actual cast costs',()=>{
    for(const facing of [1,-1] as const){
      it('does not re-interpret Back after turning, facing '+facing,()=>{
        const e=make('lime_fang');
        e.player.facing=facing;
        raw(e,facing===1?{left:true}:{right:true});raw(e);
        raw(e,{up:true});raw(e);
        const event=raw(e,{space:true}).find(x=>x.type==='skill_cast');
        expect(event?.skillId).toBe('lf_strengthen_throw');
      });
    }
    for(const [job,id,cost] of [['berserker','bz_blood_boom',1000],['avenger','avenger_metamorphosis_drain',800]] as const){
      it(id+' deducts once after admission and never heals a low-life caster',()=>{
        for(const hp of [10_000,100]){
          const e=make(job),k=pageB(e,id);
          // 化魔 costs no MP. An active cooldown is a real rejection for both jobs.
          e.player.maxHp=10_000;e.player.hp=hp;e.player.cooldowns[id]=30;
          expect(press(e,k).some(x=>x.type==='skill_cast')).toBe(false);
          expect(e.player.hp).toBe(hp);
          wait(e,32);e.player.mp=e.player.maxMp;
          expect(press(e,k)).toContainEqual(expect.objectContaining({type:'skill_cast',skillId:id}));
          expect(e.player.hp).toBe(hp===100?100:hp-cost);
          for(let i=0;i<24;i++)press(e,k);
          wait(e,60);
          expect(e.player.hp).toBe(hp===100?100:hp-cost);
        }
      });
    }
    it('expires a restored hold and cancels a second hold without resource or cooldown restart',()=>{
      const id='summoner_wait_rally',e=make('summoner'),key=pageB(e,id);
      press(e,key);wait(e,40);
      const snapshot=JSON.parse(JSON.stringify(e.skillPrimitives.exportCrossRoomStateV36(e.tick)));
      expect(snapshot.summonsHoldRemainingTicks).toBe(170);
      const cold=make('summoner');
      cold.skillPrimitives.importCrossRoomStateV36(snapshot,cold.tick);
      wait(cold,169);expect(cold.skillPrimitives.isSummonsHoldFire()).toBe(true);
      raw(cold);expect(cold.skillPrimitives.isSummonsHoldFire()).toBe(false);
      const old=new SkillPrimitiveRuntime();
      old.importCrossRoomStateV36({...snapshot,summonsHoldRemainingTicks:undefined},40);
      expect(old.isSummonsHoldFire()).toBe(false);
      const mp=e.player.mp,cd=e.player.cooldowns[id]!;
      expect(press(e,key)).toContainEqual(expect.objectContaining({type:'secondary_trigger_fired',skillId:id}));
      expect(e.player.mp).toBeGreaterThanOrEqual(mp);
      expect(e.player.cooldowns[id]).toBe(cd-1);
      expect(e.skillPrimitives.isSummonsHoldFire()).toBe(false);
    });
    it('does not credit a whiff and banks only unfired segments of a committed cancel',()=>{
      const e=make('red_ferry');
      if(e instanceof DungeonRunEngine)e.enemies.length=0;else e.enemy.x=1200;
      press(e,'E');wait(e,62);
      expect(metric(e)?.soulMetricValue).toBe(0);
      for(const [key,delay,power] of [['S',1,690],['S',8,380],['W',1,2360],['W',8,0],['E',1,3*740+1600]] as const){
        const a=make('red_ferry');target(a);press(a,key);wait(a,delay);
        const events=press(a,'D');
        expect(events.some(v=>v.type==='cancel_chain_flash'&&v.text==='rf_sheathe_merge_cancel')).toBe(true);
        const tick=a.tick;
        expect(a.v35ClassSystems.sheathePercent('voy_red_ferry_D',tick)).toBe(power);
        expect(a.v35ClassSystems.sheathePercent('voy_red_ferry_W',tick-1)).toBe(0);
        wait(a,30);
        expect(a.v35ClassSystems.sheathePercent('voy_red_ferry_D',tick)).toBe(0);
      }
      const b=make('red_ferry');press(b,'S');raw(b);b.player.mp=0;
      press(b,'D');expect(metric(b)?.soulMetricValue).toBe(0);
    });
    it('uses four ammunition states on one paid cast',()=>{
      const e=make('lime_fang'),id='lf_strengthen_throw',key=pageB(e,id);
      target(e);press(e,key);wait(e,22);
      for(const [ammo,count] of [['毒针',3],['砖块',2],['罗网',1]] as const){
        expect(metric(e)).toMatchObject({soulMetricLabel:'追投·'+ammo,soulMetricValue:count});
        const cd=e.player.cooldowns[id]!,mp=e.player.mp;
        const events=press(e,key);
        expect(events.some(v=>v.type==='skill_cast')).toBe(false);
        expect(events.find(v=>v.type==='secondary_trigger_fired')?.text).toBe('强化投掷·'+ammo);
        expect(e.player.cooldowns[id]).toBeLessThanOrEqual(cd);
        expect(e.player.mp).toBeGreaterThanOrEqual(mp);
        wait(e,17);
      }
      expect(metric(e)?.soulMetricValue).toBeUndefined();
    });
    it('selects one aura, charges once per hit-confirmed cast and consumes the stacks on F',()=>{
      const ids=new Set();
      for(const direction of [{},{up:true},{down:true},{left:true},{right:true}]){
        const e=make('sable_mask');
        press(e,'G',direction);
        const buff=e.player.buffs.filter(b=>b.id==='voy_sable_mask_G');
        expect(buff).toHaveLength(1);
        const a=buff[0]!;
        ids.add([a.skillAttackPct,a.magCritPct,a.damageReductionPct,a.attackSpeedPct].join('/'));
      }
      expect(ids.size).toBe(4);
      const e=make('sable_mask');
      press(e,'G');wait(e,60);
      for(const [slot,stacks] of [['D',1],['S',2],['F',0]] as const){
        target(e);press(e,slot);wait(e,60);
        expect(metric(e)?.soulMetricValue).toBe(stacks);
        if(stacks===2){
          const state=new V35ClassSystemsRuntime();
          state.importCrossRoomStateV36(JSON.parse(JSON.stringify(e.v35ClassSystems.exportCrossRoomStateV36())));
          expect(state.getOutgoingDamageMultiplier({weaponRules:36,jobId:'sable_mask',skill:{id:'voy_sable_mask_F',slotKey:'F'}})).toBeCloseTo(1.12);
        }
      }
    });
    it('advances the throw frames on a confirmed grab while the ordinary timeline is paused',()=>{
      const e=make('grappler');
      if(e instanceof CombatSimulation)e.spawnTarget('dojo_goblin_light');
      const t=e instanceof CombatSimulation?e.enemy:e.enemies[0]!;
      t.x=e.player.x+60;t.y=e.player.y;t.hp=t.maxHp=1e8;
      const held=new Set<number>();
      for(let n=0;n<36;n++){
        raw(e,{quickSlots:{A:n===0}});
        const visual=e.getActiveCastVisualSnapshot();
        if(visual.grabProgress===undefined)continue;
        const p=e.player;
        const tick=p.skillTick*p.skillRawTotalTicks/Math.max(1,p.skillEffectiveTotalTicks);
        const pose=round4Pose(p,undefined,tick,0,visual.grabProgress);
        if(pose?.id==='grappler_throws')held.add(pose.index);
      }
      expect([...held]).toEqual([0,1,2]);
      expect(e.getActiveCastVisualSnapshot().grabProgress).toBeUndefined();
    });
    it('synchronizes the ghost attack with the W finisher without duplicating its next pulse',()=>{
      const e=make('ink_walker');
      target(e);press(e,'F');wait(e,47);target(e);press(e,'W');
      const hits=[];
      for(let i=0;i<82;i++)hits.push(...raw(e).filter(v=>v.type==='hit'));
      const cuts=hits.filter(v=>v.skillId==='voy_ink_walker_W');
      expect(cuts).toHaveLength(4); // three channel pulses followed by the synchronized finisher
      const slash=cuts.at(-1)!;
      const times=hits.filter(v=>v.skillId==='voy_ink_walker_F').map(v=>v.tick);
      expect(times).toEqual([slash.tick,slash.tick+32]);
    });
    it('exchanges both positions with the phantom before autonomous pursuit resumes',()=>{
      const e=make('ink_walker');press(e,'F');wait(e,49);
      const ghost=()=>e.getActiveFieldsSnapshot().find(f=>f.dedupeKey==='iw_phantom')!;
      const before=ghost(),x=e.player.x,y=e.player.y;
      expect(Math.abs(before.x-x)).toBeGreaterThan(100);
      press(e,'F');
      expect(Math.hypot(e.player.x-before.x,e.player.y-before.y)).toBeLessThan(5);
      expect(Math.hypot(ghost().x-x,ghost().y-y)).toBeLessThan(6);
    });
    it('preserves the fourth drone through a cold restore while the base Mechanic stays three-state',()=>{
      for(const job of ['mechanic','tide_engineer'] as const){
        const e=make(job),forms=[];
        for(let n=0;n<5;n++){
          press(e,'F');wait(e,45);
          const drone=e.getActiveFieldsSnapshot().find(f=>f.droneForm)!;
          forms.push(drone.droneForm);
          if(n===3&&job==='tide_engineer'){
            const persisted=e.skillPrimitives.exportCrossRoomStateV36(e.tick);
            const fresh=new SkillPrimitiveRuntime();
            fresh.importCrossRoomStateV36(JSON.parse(JSON.stringify(persisted)),1);
            expect(fresh.getActiveMechanicDroneForm()).toMatchObject({form:4,extendedOnce:true});
            expect(drone.remainingTicks).toBeGreaterThan(1300);
          }
        }
        expect(forms).toEqual(job==='mechanic'?[1,2,3,1,2]:[1,2,3,4,1]);
      }
    });
  });
}
