import {it,describe,expect} from 'vitest';
import {loadM1CampaignData,loadValidatedGameData,createStarterProfile,createAdditionalCharacterProfile,
  createDefaultAccountState,CombatSimulation,DungeonRunEngine,MemoryStorageAdapter,DualSlotSaveManager,
  allocateSkillSp,allocateSkillTp,getSkillBuildBudgetUsage,resetActiveSkillPreset,autoTrain,switchSkillPreset,
  createEmptyRawInput,equipReason,type ClassId,type WeaponRules,type PlayerCampaignProfile as Profile} from '@core/index';
import {beginLesson,profession,chooseFocus,statusOf} from '@core/professions';
import {startMentor,verifyLesson,positionMentor,enterProfession,actionHint} from '@core/mentor';
import {activeTraining,spCost,foundation,suggestTraining} from '@core/skillTraining';
import {castOptions} from '@core/skillRhythm';

const core=loadValidatedGameData(),world=loadM1CampaignData(),pool=world.gearPool;
const jobs=Object.keys(core.classPacks) as ClassId[];
const input=createEmptyRawInput;
function hero(job:ClassId='weapon_master'){
  const p=createStarterProfile(pool,job);
  p.level=85;p.awakeningTier=3;p.clearedDungeons=['gf_shadow_thunderland'];
  return p;
}
function trial(p:Profile,id:ClassId){
  const sim=new CombatSimulation(core,71);
  expect(beginLesson(p,id)).toBe(true);
  expect(startMentor(sim,p,id)).toBe(true);
  const lesson=sim.mentor!;
  for(const slot of lesson.route){
    if(sim.getActiveTransformVisualSnapshot()?.modeKind==='device_ride'){
      sim.step({...input(),jump:true});
      for(let d=0;d<6;d++)sim.step(input());
    }
    const skill=sim.classPack.skills.find(t=>t.slotKey===slot)!;
    const hint=actionHint(id,skill,sim.weapon.weaponSubType);
    const before=lesson.step;
    positionMentor(sim);
    for(let i=0;i<190;i++){
      const keys=input();
      if(i===0 || hint.includes('蓄力') && i<36 || hint.includes('再按') && i===3){
        if(slot==='X')keys.attack=true;
        else if(slot==='Z')keys.skillZ=true;
        else keys.quickSlots[slot]=true;
      }
      if(hint.includes('调整') && i>0 && i<5)keys.up=true;
      sim.step(keys);
      if(i>3 && sim.player.state==='idle' && lesson.step>before)break;
    }
    expect(lesson.step,id+' '+slot+' '+hint).toBe(before+1);
  }
  return lesson;
}
function field(p:Profile,rules:WeaponRules=25){
  const r=new DungeonRunEngine({profile:p,coreData:core,m1Data:world,weaponRules:rules,
    dungeon:world.dungeonById.lorien_1,difficulty:'normal',seed:491});
  r.enemies.splice(1);
  Object.assign(r.enemies[0],{x:668,y:390,hp:1e8,maxHp:1e8,aiCooldownTicks:9999});
  r.enemies[0].def={...r.enemies[0].def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(r.player,{x:600,y:390,facing:1});
  return r;
}
function cast(r:CombatSimulation|DungeonRunEngine,slot:string){
  const keys=input();keys.quickSlots[slot]=true;r.step(keys);
  expect(r.player.activeSkill?.slotKey).toBe(slot);
  return r.player.cooldowns[r.player.activeSkill!.id];
}

describe('Mentor certification and class operations',()=>{
  it('validates 71 distinct borrowed loadouts and 213 actual steps, then awards once and preserves qualification',()=>{
    expect(jobs).toHaveLength(71);
    for(const id of jobs){
      const p=createStarterProfile(pool);p.level=18;p.clearedDungeons=['gf_shadow_thunderland'];
      const initial=structuredClone(p.materials),old=p.equipped.weapon!.uid;
      const lesson=trial(p,id);
      expect(p.jobId).toBe('slayer_novice');expect(p.materials).toEqual(initial);
      expect(p.equipped.weapon?.uid).toBe(old);
      expect(verifyLesson(p,lesson)).toBe(true);
      expect(verifyLesson(p,lesson)).toBe(false);
      const manager=new DualSlotSaveManager(new MemoryStorageAdapter());
      manager.saveProfile(p);
      const fresh=manager.loadProfile().data!;
      expect(statusOf(fresh,id)).toBe('待交付');
      expect(enterProfession(fresh,id,pool,true).ok,id).toBe(true);
      expect(fresh.jobId).toBe(id);
      expect(equipReason(fresh,fresh.equipped.weapon!),id).toBe('');
      expect(fresh.equipped.weapon).toBe(fresh.extendedEquipped!.weapon);
      const stash=structuredClone(fresh.inventory);
      expect(enterProfession(fresh,id,pool,true).ok).toBe(false);
      expect(fresh.inventory).toEqual(stash);
      expect(fresh.jobFocus?.[id]).toBe('force');
      expect(chooseFocus(fresh,'flow')).toBe(true);
      manager.saveProfile(fresh);
      expect(manager.loadProfile().data?.jobFocus?.[id]).toBe('flow');
    }
  });
  it('rejects stale, foreign, unearned and in-progress transfers and retains the old active job',()=>{
    const p=hero();p.level=17;expect(beginLesson(p,'monk')).toBe(false);
    p.level=18;p.clearedDungeons=[];expect(beginLesson(p,'monk')).toBe(false);
    p.clearedDungeons=['gf_shadow_thunderland'];p.unlockedClasses=[];
    expect(enterProfession(p,'monk',pool).ok).toBe(false);
    expect(enterProfession(p,'monk',pool,true).ok).toBe(false);
    const other=createAdditionalCharacterProfile(createDefaultAccountState(p),'同名',pool,'monk');
    other.level=18;other.clearedDungeons=p.clearedDungeons;
    const lesson=trial(p,'monk');
    beginLesson(other,'monk');
    expect(verifyLesson(other,lesson)).toBe(false);
    beginLesson(p,'striker');expect(verifyLesson(p,lesson)).toBe(false);
    beginLesson(p,'monk');expect(verifyLesson(p,lesson)).toBe(true);
    const before=p.equipped.weapon!;
    p.activeRun=field(p).buildRoomSnapshot();
    expect(enterProfession(p,'monk',pool,true).ok).toBe(false);
    p.activeRun=null;
    expect(enterProfession(p,'monk',pool,true).ok).toBe(true);
    expect(enterProfession(p,'weapon_master',pool).ok).toBe(true);
    expect(p.equipped.weapon?.uid).toBe(before.uid);
  });
  it('requires the specified action, ignores an uncharged hit and cannot carry attempts across class switches',()=>{
    const p=hero('launcher'),sim=new CombatSimulation(core);
    beginLesson(p,'launcher');startMentor(sim,p,'launcher');
    for(const slot of ['A','F','D']){
      positionMentor(sim);
      cast(sim,slot);
      for(let i=0;i<180 && sim.player.state!=='idle';i++)sim.step(input());
    }
    expect(sim.mentor!.step).toBe(2);
    expect(verifyLesson(p,sim.mentor!)).toBe(false);
    sim.switchClass('striker');
    expect(sim.mentor).toBeUndefined();
  });
  it('uses the selected operation on every signature slot in both engines and leaves old recordings alone',()=>{
    for(const job of jobs){
      const p=hero(job),s=profession(job);
      const r=field(p),sim=new CombatSimulation(core);
      sim.switchClass(job);
      const step=r.getAvailableSkills().find(g=>g.slotKey===s.focus)!;
      if(job==='mechanic')continue;
      if(job==='spitfire'){
        cast(r,'G');cast(sim,'G');
        for(let i=0;i<100;i++){r.step(input());sim.step(input());}
      }
      cast(r,s.focus);cast(sim,s.focus);
      const actual=castOptions(step,p.equipped.weapon!.weaponSubType!,job);
      for(const target of [r,sim]){
        expect(target.control.options?.[s.handling as 'charge'|'repeat'|'aim'|'gather'],job).toBe(true);
      }
      expect(actual[s.handling as 'charge'|'repeat'|'aim'|'gather'],job).toBe(true);
    }
    const old=field(hero('launcher'),24);cast(old,'D');
    expect(old.control.options?.charge).toBe(false);
  });
});

describe('Training points, dependencies and real effects',()=>{
  it('uses per-skill SP costs, level, awakening, rank caps, TP and parent prerequisites',()=>{
    const p=hero();p.level=20;p.awakeningTier=0;
    const draw='wm_draw_sword';
    for(const id of [draw,'mechanic_f','unknown','wm_basic_combo'])expect(allocateSkillSp(p,id,1,35).ok).toBe(false);
    for(const delta of [NaN,Infinity,.5,40])expect(allocateSkillSp(p,'wm_sst',delta,35).ok).toBe(false);
    expect(allocateSkillSp(p,'wm_sst',3,35).ok).toBe(true);
    expect(getSkillBuildBudgetUsage(p,undefined,35).spentSp).toBe(75);
    expect(allocateSkillSp(p,'wm_sst',1,35).ok).toBe(false);
    expect(allocateSkillTp(p,'wm_sst',1,35).ok).toBe(false);
    p.level=85;
    const awakening=core.classPacks.weapon_master.skills.find(s=>s.slotKey==='R')!;
    expect(allocateSkillSp(p,awakening.id,1,35).ok).toBe(false);
    p.awakeningTier=1;
    expect(allocateSkillSp(p,awakening.id,1,35).ok).toBe(true);
    expect(allocateSkillTp(p,awakening.id,1,35).ok).toBe(false);
    expect(allocateSkillSp(p,'wm_sst',-1,35).ok).toBe(true);
    expect(allocateSkillSp(p,draw,11,35).ok).toBe(false);
    expect(allocateSkillSp(p,'wm_sst',1,35).ok).toBe(true);
    expect(allocateSkillSp(p,draw,11,35).ok).toBe(true);
    expect(allocateSkillSp(p,'wm_sst',-1,35).ok).toBe(false);
    expect(allocateSkillTp(p,draw,5,35).ok).toBe(true);
    expect(allocateSkillSp(p,draw,-2,35).ok).toBe(false);
    expect(allocateSkillTp(p,draw,-1,35).ok).toBe(true);
    expect(allocateSkillSp(p,draw,-2,35).ok).toBe(true);
  });
  it('makes the first TP usable at level 50 without permitting higher-level skills',()=>{
    const p=hero('striker');p.level=50;p.awakeningTier=0;
    const z=core.classPacks.striker.skills.find(s=>s.slotKey==='Z')!;
    expect(allocateSkillSp(p,z.id,2,35).ok).toBe(true);
    expect(allocateSkillTp(p,z.id,1,35).ok).toBe(true);
    expect(getSkillBuildBudgetUsage(p,undefined,35).remainingTp).toBe(0);
    expect(allocateSkillSp(p,z.id,-1,35).ok).toBe(false);
    expect(allocateSkillTp(p,z.id,-1,35).ok).toBe(true);
    expect(getSkillBuildBudgetUsage(p,undefined,35).remainingTp).toBe(1);
  });
  it('previews every recommended build without spending and respects budgets on every branch',()=>{
    for(const job of jobs){
      const p=hero(job),skills=core.classPacks[job].skills;
      const before=structuredClone(activeTraining(p)),plan=suggestTraining(p,skills,getSkillBuildBudgetUsage(p));
      expect(activeTraining(p)).toEqual(before);
      expect(autoTrain(p,skills),job).toBe(true);
      expect(activeTraining(p)).toEqual(plan.next);
      const budget=getSkillBuildBudgetUsage(p);
      expect(budget.spentSp).toBeLessThanOrEqual(budget.maxSp);
      expect(budget.spentTp).toBeLessThanOrEqual(budget.maxTp);
      expect(budget.spentSp).toBe(plan.sp);
      for(const s of skills){
        const rank=plan.next.skillSpLevels[s.id]??0,tp=plan.next.skillTpLevels[s.id]??0;
        if(s.slotKey!=='X')expect(spCost(s)).toBeGreaterThan(0);
        expect(tp*2).toBeLessThanOrEqual(rank);
        const parent=foundation(job,s);
        if(rank>10 && parent)expect(plan.next.skillSpLevels[parent.id]).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('isolates three presets and empty shortcuts per job and preserves legacy mixed allocations',()=>{
    const p=hero();p.unlockedClasses=['weapon_master','striker'];
    activeTraining(p)!.skillSpLevels={wm_draw_sword:14,st_crushing_fist:2};
    expect(getSkillBuildBudgetUsage(p).spentSp).toBe(560);
    p.emptiedQuickSlots=['A'];switchSkillPreset(p,2);
    allocateSkillSp(p,'wm_draw_sword',5);
    enterProfession(p,'striker',pool);
    expect(p.activeSkillPresetIndex).toBe(0);
    expect(p.emptiedQuickSlots).toEqual([]);
    expect(getSkillBuildBudgetUsage(p).spentSp).toBe(40);
    resetActiveSkillPreset(p);
    p.emptiedQuickSlots=['D'];
    enterProfession(p,'weapon_master',pool);
    expect(p.emptiedQuickSlots).toEqual(['A']);
    expect(p.activeSkillPresetIndex).toBe(2);
    expect(activeTraining(p)?.skillSpLevels.wm_draw_sword).toBe(5);
    switchSkillPreset(p,0);
    expect(activeTraining(p)?.skillSpLevels).toEqual({wm_draw_sword:14});
    expect(allocateSkillSp(p,'wm_draw_sword',-1).ok).toBe(true);
  });
  it('scales actual damage, cooldown, device power, barrier and buff duration, including practice',()=>{
    const p=hero('launcher');p.worldMilestones.push('license_launcher');
    const attack=(ctx:CombatSimulation|DungeonRunEngine)=>{
      const cd=cast(ctx,'D');
      for(let i=0;i<110;i++)ctx.step(input());
      return {cd,damage:ctx instanceof DungeonRunEngine?ctx.totalDamageDealt:ctx.dpsMetrics.totalDamage};
    };
    const force=attack(field(p));
    chooseFocus(p,'flow');const flow=attack(field(p));
    expect(flow.cd).toBeLessThan(force.cd);expect(force.damage).toBeGreaterThan(flow.damage);
    const dojo=()=>{const sim=new CombatSimulation(core,71);sim.trainWith(p);sim.switchClass('launcher');sim.aiAttackEnabled=false;
      Object.assign(sim.enemy,{x:415,y:390});sim.startDpsTimer(15);return attack(sim);};
    const base=dojo();
    allocateSkillSp(p,'launcher_d',10);
    expect(dojo().damage).toBeGreaterThan(base.damage);
    expect(attack(field(p)).damage).toBeGreaterThan(flow.damage);
    const nen=hero('nen_master');allocateSkillSp(nen,'nen_master_s',5);
    const shield=field(nen);cast(shield,'S');
    expect(shield.technique.barrier?.capacity).toBe(Math.round(shield.player.maxHp*.42*1.15));
    const mech=hero('mechanic');allocateSkillSp(mech,'mechanic_s',6);
    const old=field(mech,24),now=field(mech);
    cast(old,'S');cast(now,'S');
    expect(now.summonedRobots[0].damageValue).toBeGreaterThan(old.summonedRobots[0].damageValue);
    const g=hero('striker');allocateSkillSp(g,'st_power_fist',3);
    const v24=field(g,24),v25=field(g);
    cast(v24,'G');cast(v25,'G');
    expect(v25.player.buffs[0].remainingTicks/v24.player.buffs[0].remainingTicks).toBeCloseTo(1.09);
  });
});
