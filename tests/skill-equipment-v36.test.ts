import {describe,it,expect} from 'vitest';
import {
  BUILD_TRANSFORMS,CombatSimulation,DungeonRunEngine,createStarterProfile,createEmptyRawInput,loadM1CampaignData,
  loadValidatedGameData,toggleCpTalisman,updateV27PresetChoice,equipChronicleSet,type ClassId,
} from '../src/core/index';
import {talismanHint,chronicleHint} from '../src/core/skillEquipmentText';
import {V36_COMBAT_REVISION,type CombatRevisionV36} from '../src/core/v36Combat';

const data=loadValidatedGameData(),world=loadM1CampaignData();
function hero(job:ClassId){
  const p=createStarterProfile(world.gearPool,job);
  p.level=85;p.awakeningTier=3;p.materials.colorlessCubes=999;
  return p;
}
type Hero=ReturnType<typeof hero>;
type Mode='campaign'|'dojo';
function scene(mode:Mode,p:Hero,change?:string,revision:CombatRevisionV36=V36_COMBAT_REVISION){
  // Remove only the legacy white-damage packet in the control. Keep every
  // other stat, the item ID, timing, layout, target, seed and inputs equal.
  const m1Data=change?{...world,talismanById:{...world.talismanById,
    [change]:{...world.talismanById[change]!,extraHitRatio:0}}}:world;
  const e=mode==='campaign'?new DungeonRunEngine({coreData:data,m1Data,profile:p,seed:9627,
    weaponRules:36,dungeon:world.dungeonById.lorien_1!,difficulty:'normal',isReplayPlayback:revision!==V36_COMBAT_REVISION,v36CombatRevision:revision}):
    new CombatSimulation(data,9627,36,false,revision);
  if(e instanceof CombatSimulation){
    e.trainWith(p,m1Data);e.switchClass(p.jobId as ClassId);e.resetDojo();e.spawnTarget('dojo_void_ferman');e.aiAttackEnabled=false;
  }else e.enemies.splice(1);
  const t=e instanceof CombatSimulation?e.enemy:e.enemies[0]!;
  Object.assign(t,{x:570,y:390,z:0,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
  t.def={...t.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(e.player,{x:500,y:390,mp:70000,maxMp:70000,colorlessCubes:999,facing:1});
  const list=e instanceof CombatSimulation?e.classPack.skills:e.getAvailableSkills();
  const cast=(key?:string)=>e.step({...createEmptyRawInput(),quickSlots:key?{[key]:true}:{}});
  return {e,t,list,cast};
}

for(const mode of ['campaign','dojo'] as const)describe(mode+' gear ownership',()=>{
  it('checks all eight CP and four set opt-outs against the actual build',()=>{
    for(const spec of BUILD_TRANSFORMS){
      const p=hero(spec.jobId as ClassId);
      if(spec.sourceKind==='cp')expect(toggleCpTalisman(p,spec.itemId).equipped).toBe(true);
      else {p.ownedChronicleSets=[spec.itemId];expect(equipChronicleSet(p,spec.itemId)).toBeTruthy()}
      for(const off of [false,true]){
        updateV27PresetChoice(p,{bloodInstantMode:'blood_sword_h',disabledTransforms:off?[spec.id]:[]});
        const {e,list}=scene(mode,structuredClone(p));
        const plan=e.previewCompiledCastPlan(list.find(s=>s.id===spec.targetSkillId)!);
        expect(plan.appliedPatchIds.includes(spec.itemId),spec.id).toBe(!off);
      }
    }
  });
  it('merges the returning wave and suppresses the old 35% extra hit',()=>{
    const stone='cp_draw_phantom';
    function draw(mute:boolean,set:boolean){
      const p=hero('weapon_master');
      toggleCpTalisman(p,stone);
      if(set){p.ownedChronicleSets=['ov9_seven_wounds'];equipChronicleSet(p,'ov9_seven_wounds')}
      const {e,t,list,cast}=scene(mode,p,mute?stone:undefined);
      const plan=e.previewCompiledCastPlan(list.find(s=>s.id==='wm_draw_sword')!);
      expect(plan.absorbsLegacyExtraHit).toBe(true);
      const events=Array.from({length:125},(_,i)=>cast(i===0||i===5?'G':undefined)).flat();
      expect(events.filter(v=>v.type==='hit'&&v.skillId==='wm_draw_sword')).toHaveLength(3);
      return 1e9-t.hp;
    }
    for(const set of [true,false])expect(draw(false,set)).toBe(draw(true,set));
  });
  it('keeps the first skill’s own extra damage after a second skill replaces its own echo',()=>{
    for(const [job,first,next] of [['asura','W','E'],['witch','W','E'],['brawler','E','W']] as const){
      const stone='voycp_'+job+'_'+first;
      function probe(mute:boolean,rev:CombatRevisionV36){
        const p=hero(job);
        for(const key of [first,next])toggleCpTalisman(p,'voycp_'+job+'_'+key);
        const {e,t,cast}=scene(mode,p,mute?stone:undefined,rev);
        const source=world.talismanById[stone]!.targetSkillId;
        let sent=false;
        const late:number[]=[],casts:string[]=[];
        for(let i=0;i<340;i++){
          const send=!sent&&i>5&&!e.player.activeSkill&&!e.player.hitstopTicks;
          if(send)sent=true;
          const hp=t.hp;
          for(const evt of cast(!i?first:send?next:undefined)){
            if(evt.type==='skill_cast')casts.push(evt.skillId!);
            if(sent&&evt.type==='hit'&&evt.skillId===source)late.push(hp-t.hp);
          }
        }
        expect(casts).toEqual([source,world.talismanById['voycp_'+job+'_'+next]!.targetSkillId]);
        expect(late.length).toBeGreaterThan(1);
        return late;
      }
      const base=probe(true,V36_COMBAT_REVISION),boosted=probe(false,V36_COMBAT_REVISION);
      expect(boosted.length).toBe(base.length);
      expect(boosted.every((v,i)=>v>base[i]!),job).toBe(true);
      if(job==='asura')expect(probe(false,5)).toEqual(probe(true,5));
    }
  });
});

describe('Town gear hints are evaluated on the same selections as combat',()=>{
  it('resolves generic slots, blocked echoes and disabled transformations',()=>{
    const p=hero('weapon_master');
    const {list}=scene('campaign',p);
    const hint=(id:string)=>talismanHint(p,world.talismanById[id]!,list,world);
    expect(hint('cp_cube45_overdrive').details.join('')).not.toContain('残像剑舞');
    expect(hint('cp_storm_vortex').targets.some(s=>s.id==='wm_illusion_sword_dance')).toBe(true);
    toggleCpTalisman(p,'voycp_weapon_master_W');
    expect(hint('cp_storm_vortex').targets.some(s=>s.id==='wm_illusion_sword_dance')).toBe(false);
    expect(hint('voycp_weapon_master_W').details.join('')).not.toContain('命中追加');
    updateV27PresetChoice(p,{disabledTransforms:['CP01']});
    expect(hint('voycp_weapon_master_W').details.join('')).toContain('命中追加 21%');
    p.activeChronicleSetId='ov9_seven_wounds';
    expect(hint('cp_draw_phantom').details.join('')).toContain('不重复生成');
    expect(chronicleHint(p,world.chronicleById.ov9_seven_wounds!,list)).toContain('拔刀式');
  });
  it('switches the blood stone between the stance and the instant strike',()=>{
    const p=hero('berserker');
    const {list}=scene('campaign',p);
    const targets=()=>talismanHint(p,world.talismanById.cp_blood_instant!,list,world).targets.map(t=>t.id);
    expect(targets()).toContain('bz_derange');
    expect(targets()).toContain('bz_blood_eruption');
    updateV27PresetChoice(p,{bloodInstantMode:'blood_sword_h'});
    expect(targets()).toEqual(['bz_blood_sword']);
  });
});
