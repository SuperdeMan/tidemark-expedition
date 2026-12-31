import {describe,it,expect} from 'vitest';
import {CombatSimulation,DungeonRunEngine,createEmptyRawInput,createStarterProfile,loadM1CampaignData,
  loadValidatedGameData,switchActiveLineageClass,createDefaultAccountState,MemoryStorageAdapter,
  DualSlotSaveManager,GamepadModifierMapper,encodeInputMask,instantiateGear,
  type ClassId,type WeaponRules,type GamepadButtonsSnapshot} from '@core/index';
import {PadActions,utilityKeys} from '@core/padActions';
import {formChoices} from '@core/skillForms';
import {toggleTechnique,selectedSkills} from '@core/skillOptions';
import {measureEquipment,trialInputs} from '@core/gearReview';

const core=loadValidatedGameData(),world=loadM1CampaignData(),idle=createEmptyRawInput;
const jump=()=>({...idle(),jump:true,down:true});
function hero(job:ClassId='weapon_master'){
  const p=createStarterProfile(world.gearPool);
  p.level=85;p.awakeningTier=3;p.jobId='weapon_master';
  switchActiveLineageClass(p,job,world.gearPool);
  return p;
}
function field(p=hero(),rules:WeaponRules=18,map='lorien_1',sm?:DualSlotSaveManager) {
  return new DungeonRunEngine({coreData:core,m1Data:world,profile:p,weaponRules:rules,
    seed:80523,difficulty:'normal',dungeon:world.dungeonById[map],saveManager:sm});
}
describe('V18 movement',()=>{
  for(const kind of ['field','dojo'])for(const facing of [1,-1] as const){
    it(kind+' steps away from facing '+facing+' and lands without turning or drifting',()=>{
      const sim=kind==='field'?field():new CombatSimulation(core,1337,18);
      if(sim instanceof CombatSimulation)sim.aiAttackEnabled=false;
      Object.assign(sim.player,{x:650,y:390,facing,invulnTicks:0});
      sim.step({...jump(),right:true});
      for(let i=0;i<24;i++)sim.step({...idle(),right:true});
      expect(sim.player.x).toBe(650-facing*120);
      expect(sim.player).toMatchObject({state:'jump',y:390,facing,invulnTicks:0});
      sim.step(idle());
      expect(sim.player).toMatchObject({x:650-facing*125,z:0,state:'idle',facing});
    });
  }
  it('keeps the old arc for V17, clamps at the wall and permits a normal jump after landing',()=>{
    const old=field(hero(),17);
    old.player.x=650;old.step(jump());for(let i=0;i<24;i++)old.step(idle());
    expect(old.player.x).toBe(650);expect(old.player.z).toBeGreaterThan(90);
    const sim=field();Object.assign(sim.player,{x:60,y:390,facing:1});
    sim.step(jump());for(let i=0;i<25;i++)sim.step(idle());
    expect(sim.player).toMatchObject({x:56,z:0,state:'idle'});
    sim.step({...idle(),jump:true});sim.step(idle());
    expect(sim.player.x).toBe(56);expect(sim.player.z).toBeGreaterThan(5);
  });
  it('gives an assigned Down+C command and a grounded recovery priority over backstep',()=>{
    const p=hero();p.commandBindings={'weapon_master:A':['Down','C']};
    const sim=field(p);sim.step(jump());
    expect(sim.player.activeSkill?.slotKey).toBe('A');
    const down=field(p);down.player.state='downed';down.step(jump());
    expect(down.player.state).toBe('quick_rebound');expect(down.player.backstep).toBeUndefined();
    down.step(idle());for(let i=0;i<20;i++)down.step(idle());
    expect(down.player.activeSkill).toBeFalsy();
  });
  it('only cancels confirmed basic attacks inside their window and preserves mentor shift',()=>{
    for(const hit of [false,true]){
      const sim=field(),p=sim.player;
      sim.step({...idle(),attack:true});
      p.skillTick=p.activeSkill!.allowsBasicCancelOutTicks![0];p.hasHitCurrentAction=hit;
      sim.step(jump());
      expect(p.state).toBe(hit?'jump':'skill');
      expect(!!p.backstep).toBe(hit);
    }
    const p=hero();p.stealSkillLearned=true;p.stealSkillId='shift';
    const r=field(p);r.player.y=390;r.step({...idle(),quickSlots:{D:true}});
    r.player.hasHitCurrentAction=true;r.step(jump());
    expect(r.player).toMatchObject({state:'idle',y:462});expect(r.player.cooldowns.shift).toBe(180);
  });
});
describe('V18 utility chords',()=>{
  it('accepts a short Start between frames once and leaves the other command edges intact',()=>{
    const pad=new PadActions();
    const poll=(held:number[])=>pad.poll('one',Array.from({length:17},(_,i)=>({pressed:held.includes(i),value:+held.includes(i)})),false);
    expect(pad.sampleStart('one',true)).toBe(false);
    expect(poll([9]).pause).toBe(false);
    pad.sampleStart('one',false);
    expect(pad.sampleStart('one',true)).toBe(true);
    expect(poll([9]).pause).toBe(false);
    expect(pad.sampleStart('two',true)).toBe(false);
    pad.sampleStart('one',false);
    expect(poll([9]).pause).toBe(true);
    expect(pad.sampleStart('one',true)).toBe(false);
    expect(poll([7,2]).action).toBe('1');
    expect(pad.sampleStart('one',true)).toBe(true);
    pad.sampleStart('one',false);
    expect(poll([7,2]).action).toBeUndefined();
    pad.reset();
    expect(pad.sampleStart('one',true)).toBe(false);
  });
  it('requires fresh edges, including after entering, pausing, disconnect and keyboard release',()=>{
    const pad=new PadActions();
    const poll=(keys:number[],blocked=false,device='first')=>pad.poll(device,
      Array.from({length:17},(_,i)=>({pressed:keys.includes(i),value:+keys.includes(i)})),blocked);
    expect(poll([7,2]).action).toBeUndefined();
    for(const [key,index] of Object.entries(utilityKeys)){
      poll([7]);expect(poll([7,index]).action).toBe(key);
      expect(poll([7,index]).action).toBeUndefined();
      poll([7]);expect(poll([7,index],true).action).toBeUndefined();
      expect(poll([7,index]).action).toBeUndefined();
    }
    expect(poll([7,0],false,'other').action).toBeUndefined();
    expect(poll([4,9],false,'other')).toMatchObject({pause:true,reset:false});
    const mapper=new GamepadModifierMapper();
    const snap={faceA:true,dpadDown:true,utility:true} as GamepadButtonsSnapshot;
    mapper.mapToRawInput(snap);
    const held=mapper.mapToRawInput({...snap,utility:false});
    expect(held.jump||held.down).toBeFalsy();
    mapper.mapToRawInput({...snap,utility:false,dpadDown:false,faceA:false});
    expect(mapper.mapToRawInput({...snap,utility:false})).toMatchObject({jump:true,down:true});
  });
});
function grid(bypass=false,version:WeaponRules=18){
  const r=field(hero(),version,'ps_grandine');
  if(bypass)r.clearedRoomCoords.add('1_-1');
  r.enterRoom('3_0','west');
  const e=r.enemies.find(e=>e.def.id===r.dungeon.bossId)!;
  r.enemies.splice(0,r.enemies.length,e);
  Object.assign(r.player,{x:580,y:390,facing:1,invulnTicks:0});
  Object.assign(e,{x:672,y:390,aiCooldownTicks:0,hp:1e8,maxHp:1e8});
  for(let i=0;i<80 && e.aiState!=='windup';i++)r.step(idle());
  return {r,e};
}
describe('Grandine overload',()=>{
  it('leaves the old pattern intact and freezes the new warning on its announced lane',()=>{
    const old=grid(false,17);expect(old.e.chainBeat).toBe(1);expect(old.e.aiMoveZMax).toBe(18);
    const {r,e}=grid();
    expect(e.overloadHits).toBe(0);expect(e.lockPoint?.y).toBe(390);
    for(let i=0;i<96;i++)r.step({...idle(),up:true});
    expect(r.hitsTaken).toBe(0);expect(r.breakerTrips).toBe(0);
    const direct=grid();for(let i=0;i<95;i++)direct.r.step(idle());
    expect(direct.r.hitsTaken).toBe(1);
  });
  it('awards exactly one failsafe to the detour and leaves it unused after a manual interruption',()=>{
    const {r}=grid(true);
    for(let i=0;i<96;i++)r.step(idle());
    expect([r.breakerReady,r.breakerTrips,r.hitsTaken]).toEqual([false,1,0]);
    for(let i=0;i<600;i++)r.step(idle());
    expect(r.breakerTrips).toBe(1);
    const manual=grid(true);
    for(let i=0;i<70;i++)manual.r.step({...idle(),attack:true});
    expect(manual.r.overloadCounters).toBe(1);
    expect(manual.r.breakerReady).toBe(true);
    expect(manual.e.activeHitboxes).toEqual([]);
  });
});
describe('Alternative skill shapes',()=>{
  for(const [id,group] of Object.entries(formChoices))it(id+' shares identity but not inputs, areas and cost between its alternatives',()=>{
    const job=id as ClassId,p=hero(job),pack=core.classPacks[job];
    const base=pack.skills.find(s=>s.id===group.skill)!;
    const sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    sm.saveAccount(createDefaultAccountState(p));
    const stats:number[][]=[];
    for(const form of group.options) {
      p.selectedTechniques=toggleTechnique(p.selectedTechniques??[],form.id);
      expect(p.selectedTechniques).toEqual([form.id]);
      sm.saveProfile(p);
      const sim=field(sm.loadProfile().data!,(group.since??18) as WeaponRules);
      const dojo=new CombatSimulation(core,1337,(group.since??18) as WeaponRules);dojo.switchClass(job);dojo.toggleTechnique(form.id);
      const skill=sim.getAvailableSkills().find(s=>s.id===base.id)!;
      expect(skill.formId).toBe(form.id);expect(skill.slotKey).toBe(base.slotKey);
      expect(dojo.classPack.skills.find(s=>s.id===base.id)?.timeline).toEqual(skill.timeline);
      if(group.since===25)expect(selectedSkills(pack,[form.id],24).find(s=>s.id===base.id)?.formId).toBeUndefined();
      if(group.since===20)expect(selectedSkills(pack,[form.id],19).find(s=>s.id===base.id)?.formId).toBeUndefined();
      expect(selectedSkills(pack,[form.id],17).find(s=>s.id===base.id)?.formId).toBeUndefined();
      const mp=sim.player.mp;
      sim.step({...idle(),quickSlots:{[skill.slotKey]:true}});
      expect(sim.player.activeSkill?.formId).toBe(form.id);
      if(job==='mechanic')expect(sim.summonedRobots.length).toBe(form.id==='drop_cover'?1:0);
      stats.push([skill.timeline.totalTicks,skill.timeline.hits.length,mp-sim.player.mp,sim.player.cooldowns[skill.id]]);
    }
    expect(stats[0].every((n,i)=>n<stats[1][i])).toBe(true);
    expect(toggleTechnique(p.selectedTechniques!,group.options[1].id)).toEqual([]);
  });
});
describe('input comparison',()=>{
  it('compares the same 15/30 second stream without writing the profile or adding extra actions',()=>{
    const p=hero(),sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    const item=instantiateGear(world.gearPool.find(g=>g.id==='m3_epic_great_elenoire_85')!,'test');
    p.inventory.push(item);sm.saveProfile(p);
    const r=field(p,18,'lorien_1',sm);
    r.enemies.splice(1);Object.assign(r.enemies[0],{hp:1e9,maxHp:1e9,aiCooldownTicks:9000});
    for(let i=0;i<1820;i++)r.step({...idle(),attack:i%30===0});
    const masks=r.recentCommands();
    expect(masks.length).toBe(1800);expect(masks[10]).toBe(encodeInputMask({...idle(),attack:true}));
    const before=structuredClone(p);
    for(const seconds of [15,30] as const) {
      expect(trialInputs('X',seconds,masks)).toEqual(masks.slice(-seconds*60));
      const result=measureEquipment(core,world,p,item,'X',seconds,masks,18)!;
      // Replay the actual inputs with their movement. Hitstop can reject the next press.
      const control=field(structuredClone(p));
      control.enemies.splice(1);
      const target=control.enemies[0];
      Object.assign(target,{x:668,y:390,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
      target.def={...target.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
      Object.assign(control.player,{x:600,y:390,facing:1,mp:100000,maxMp:100000});
      let casts=0;
      for(const mask of masks.slice(-seconds*60)){
        casts+=control.step({...idle(),attack:mask===16}).filter(e=>e.type==='skill_cast').length;
      }
      expect(result.current.casts).toBe(casts);
      expect(result.current.damage).toBe(control.totalDamageDealt);
      expect(result.candidate.damage).toBeGreaterThan(result.current.damage);
      expect(result.current.firstHit).toBeGreaterThan(0);
      expect(result.current.misses).toBeGreaterThan(0);
      const rotation=measureEquipment(core,world,p,item,'X',seconds,undefined,18)!;
      expect(rotation.current.hits).toBeGreaterThan(result.current.hits);
    }
    expect(trialInputs('X',15,[16]).filter(Boolean)).toEqual([16]);
    expect(p).toEqual(before);
  });
});
