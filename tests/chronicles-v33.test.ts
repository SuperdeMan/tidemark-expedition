import {describe,expect,it} from 'vitest';
import {
  CombatSimulation, DungeonRunEngine, createEmptyRawInput, createStarterProfile, fitsChronicle,
  loadM1CampaignData, loadValidatedGameData, type ClassId, type ChronicleSetDef, type WeaponRules,
} from '@core/index';
import {profession} from '@core/professions';
import {CURRENT_WEAPON_RULES} from '@core/types';
import {actionAt} from '@render/castScore';
import {zoneRange,advanceDevices,placeDevice,type FieldDevice} from '@core/fieldDevices';

const core=loadValidatedGameData(),world=loadM1CampaignData();
const jobs=Object.keys(core.classPacks) as ClassId[];
const dark=world.chronicleById.ov9_dark_fury;
const blank=createEmptyRawInput;

function ready(job:ClassId,set?:ChronicleSetDef){
  const p=createStarterProfile(world.gearPool,job);
  p.level=85;p.awakeningTier=3;p.materials.colorlessCubes=999;
  if(set){p.activeChronicleSetId=set.id;p.ownedChronicleSets=[set.id];}
  return p;
}

function stage(job:ClassId,set:ChronicleSetDef|undefined,mode:'field'|'dojo',dx=74,dy=0,version:WeaponRules=33){
  const profile=ready(job,set);
  const r=mode==='field'?new DungeonRunEngine({coreData:core,m1Data:world,dungeon:world.dungeonById.lorien_1,
    difficulty:'normal',profile,seed:80523,weaponRules:version}):new CombatSimulation(core,80523,version);
  if(r instanceof CombatSimulation){
    r.trainWith(profile,world);r.switchClass(job);r.spawnTarget('dojo_void_ferman');
    r.aiAttackEnabled=false;r.talismanEnabled=false;
  } else r.enemies.splice(1);
  const target=r instanceof CombatSimulation?r.enemy:r.enemies[0];
  Object.assign(target,{x:460+dx,y:390+dy,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
  target.def={...target.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(r.player,{x:460,y:390,facing:1,mp:100000,maxMp:100000});
  const list=r instanceof CombatSimulation?r.classPack.skills:r.getAvailableSkills();
  const bots=r instanceof CombatSimulation?r.runners:r.summonedRobots;
  return {r,target,list,bots};
}

function cast(job:ClassId,id:string,set:ChronicleSetDef|undefined,mode:'field'|'dojo',dx=74,dy=0,version:WeaponRules=33){
  const {r,target,list,bots}=stage(job,set,mode,dx,dy,version);
  const skill=list.find(s=>s.id===id)!;
  if(id==='spitfire_q'){
    const load=blank();load.quickSlots.G=true;r.step(load);
    for(let i=0;i<70;i++)r.step(blank());
  }
  const input=blank();input.quickSlots[skill.slotKey]=true;r.step(input);
  const live=r.player.activeSkill!;
  if(live?.id!==id)throw Error(mode+' '+job+' missed cast '+id);
  const sub=r instanceof CombatSimulation?r.weapon.weaponSubType:r.getEquippedWeaponSubType();
  const cue=actionAt(job,live,live.timeline.hits[0]?.activeTicks[0]??0,sub,0,r.control.scaledReach);
  const cd=r.player.cooldowns[id];
  const effects=r.professionActions.state;
  let width=0,depth=0,front=0;
  // Include detached blood pillars, fields and scheduled strikes after recovery.
  for(let i=0;i<180;i++){
    r.step(blank());
    const box=r.player.activeHitboxes[0];
    if(box&&!width){width=box.xMax-box.xMin;depth=box.yMax-box.yMin;front=box.xMax-r.player.x;}
    if(i>5 && r.player.state==='idle'&&!bots.length&&!effects.fieldZones.length&&!effects.pendingStrikes.length)break;
  }
  return {width,depth,front,cd,damage:1e9-target.hp,cue,str:r.player.buffs.find(b=>b.id==='buff_derange')?.strBonus};
}

describe('V33 · Chronicle ranges and borrowed builds',()=>{
  it('borrows only the current job’s stones, runes and set without changing campaign equipment',()=>{
    expect(CURRENT_WEAPON_RULES).toBe(36);
    const profile=ready('asura',dark);
    profile.equippedTalismans=['cp_blood_instant'];
    profile.equippedRunes=[{id:'range',color:'yellow',targetSkillId:'asura_q',name:'范围',damagePct:0,cooldownPct:0,rangePct:10}];
    const before=structuredClone(profile);
    const sim=new CombatSimulation(core,80523,33);
    sim.trainWith(profile,world);sim.switchClass('asura');
    const wave=sim.classPack.skills.find(s=>s.id==='asura_q')!;
    const measure=()=>{
      sim.resetDojo();
      expect(sim.tryStartSkill(wave,false)).toBe(true);
      return sim.control.areaScale;
    };
    expect(measure()).toBeCloseTo(1.55*1.22*1.10);
    sim.chronicleEnabled=false;
    expect(measure()).toBeCloseTo(1.22*1.10);
    sim.talismanEnabled=false;
    expect(measure()).toBeCloseTo(1.10);
    sim.chronicleEnabled=true;sim.switchClass('ranger');
    expect(sim.equippedChronicle).toBeUndefined();
    expect(sim.trainingStoneCount).toBeUndefined();
    expect(profile).toEqual(before);
  });

  it.each(['field','dojo'] as const)('honors equipped sets on indirect casts in %s',mode=>{
    const toy=world.chronicleById.ov9_toy_arsonist;
    const {r,list,bots}=stage('mechanic',toy,mode,650);
    const press=(key:'G'|'H'|'A'|'F')=>{const input=blank();input.quickSlots[key]=true;return input;};
    r.step(press('G'));
    for(let i=0;i<95;i++)r.step(blank());
    r.step(press('H'));
    for(let i=0;i<90 && r.player.skillTick<r.player.skillEffectiveTotalTicks*.55;i++)r.step(blank());
    r.step(press('A'));
    expect(r.professionActions.state.lastTriggeredAction).toBe('mechanic_assistant_A');
    const twins=bots.filter(b=>b.summonedBy==='mechanic_a');
    expect(twins).toHaveLength(2);
    expect(twins[0].id).not.toBe(twins[1].id);
    expect(twins.every(b=>b.areaScale===toy.rangeMult)).toBe(true);
    expect(r.player.cooldowns.mechanic_a).toBe(Math.round(list.find(s=>s.id==='mechanic_a')!.cooldownSec*60*.72));

    const ring=stage('summoner',world.chronicleById.ov9_elemental_amplifier,mode,650);
    for(let i=0;i<10;i++)ring.r.step(press('G'));
    ring.r.step(blank());
    expect(ring.r.professionActions.state.lastTriggeredAction).toBe('summoner_ring_domination');
    expect(ring.bots.filter(b=>b.kind==='familiar')).toHaveLength(2);
    for(const skill of ring.list.filter(s=>s.id==='summoner_s'||s.id==='summoner_d'))
      expect(ring.r.player.cooldowns[skill.id]).toBe(Math.round(skill.cooldownSec*60*.74));

    const air=stage('spitfire',toy,mode,650);
    air.r.step({...blank(),jump:true});air.r.step(blank());air.r.step(press('A'));
    const grenade=air.r.professionActions.state.pendingStrikes.find(s=>s.tag==='B3-09:air_grenade_A')!;
    expect(grenade.radiusPx).toBeCloseTo(140*1.35);
    expect(air.r.player.cooldowns[grenade.sourceSkillId]).toBe(Math.round(air.list.find(s=>s.id===grenade.sourceSkillId)!.cooldownSec*60*.72));

    const tiger=stage('exorcist',world.chronicleById.ov9_divine_cyclone,mode,650);
    tiger.r.step(press('F'));
    for(let i=0;i<90;i++)tiger.r.step(blank());
    tiger.r.player.x+=150;tiger.r.player.cooldowns.exorcist_f=0;
    tiger.r.step(press('F'));
    const line=tiger.r.professionActions.state.fieldZones.find(z=>z.kind==='ov_white_tiger_line')!;
    expect(line.damagePerPulse).toBeGreaterThan(1);
  });

  it.each(['field','dojo'] as const)('checks every eligible job/set pair in %s',mode=>{
    const covered=new Set<string>();
    for(const job of jobs){
      const skills=core.classPacks[job].skills;
      const focus=skills.find(s=>s.slotKey===profession(job).focus)!;
      const legacy:Record<string,string>={
        ov9_seven_wounds:'wm_draw_sword',ov9_dark_blood:'bz_outrage_break',
        ov9_dark_fury:job==='asura'?'asura_h':'soul_bender_q',
        ov9_toy_arsonist:'mechanic_a',ov9_divine_cyclone:'exorcist_f',
      };
      for(const set of world.chronicleSets.filter(s=>fitsChronicle(job,s))){
        const id=set.classId?set.signatureSkillId!:
          skills.find(s=>s.id===legacy[set.id])?.id??(focus.id==='mechanic_d'?'mechanic_a':focus.id);
        const label=job+'/'+set.id+'/'+id;
        const base=cast(job,id,undefined,mode),boost=cast(job,id,set,mode);
        expect(boost.cd,label).toBeLessThan(base.cd);
        expect(boost.damage,label).toBeGreaterThan(base.damage);
        expect(boost.cue.reach/base.cue.reach,label).toBeCloseTo(set.rangeMult);
        expect(boost.cue.depth/base.cue.depth,label).toBeCloseTo(set.rangeMult);
        if(base.width)expect(boost.width/base.width,label).toBeGreaterThanOrEqual(set.rangeMult-1e-6);
        if(base.depth)expect(boost.depth/base.depth,label).toBeCloseTo(set.rangeMult);
        covered.add(set.id);
      }
    }
    expect(covered.size).toBe(220);
  },30000);

  it.each(['field','dojo'] as const)('extends the wave, formation and tombstones beyond the old limit in %s',mode=>{
    for(const [job,id] of [['asura','asura_h'],['asura','asura_q'],['soul_bender','soul_bender_q']] as const){
      const base=cast(job,id,undefined,mode,540,150),boost=cast(job,id,dark,mode,540,150);
      expect(base.damage).toBe(0);
      expect(boost.damage).toBeGreaterThan(0);
      expect(boost.cue.reach).toBeCloseTo(604.5);
      expect(boost.front).toBeCloseTo(604.5);
      expect(boost.front-boost.width).toBeCloseTo(12);
      expect(boost.depth/base.depth).toBeCloseTo(1.55);
    }
    expect(cast('berserker','bz_derange',world.chronicleById.ov9_dark_blood,mode).str).toBe(845);
    expect(cast('berserker','bz_derange',world.chronicleById.ov9_dark_blood,mode,74,0,32).str).toBe(650);
  });

  it.each(['field','dojo'] as const)('preserves close hits and extends actual targeting in %s',mode=>{
    const toy=world.chronicleById.ov9_toy_arsonist,whip=world.chronicleById.voyset_demon_slayer_W;
    for(const [job,id,set] of [['mechanic','mechanic_r',toy],['demon_slayer','ds_a',whip]] as const){
      const base=cast(job,id,undefined,mode),boost=cast(job,id,set,mode);
      expect(base.damage).toBeGreaterThan(0);
      expect(boost.damage).toBeGreaterThan(base.damage*1.2);
    }
    expect(cast('demon_slayer','ds_q',undefined,mode,535).damage).toBe(0);
    expect(cast('demon_slayer','ds_q',whip,mode,535).damage).toBeGreaterThan(0);
    const {r}=stage('nen_master',world.chronicleById.ov9_lightning_shift,mode);
    const shield=blank();shield.quickSlots.S=true;r.step(shield);
    expect(r.technique.barrier?.radius).toBeCloseTo(134*1.3);
  });

  it('anchors field damage and displayed radius to the originating cast, including manual detonation',()=>{
    const p={x:120,y:390,z:0,facing:1 as const},list:FieldDevice[]=[];
    const foe={x:351,y:390,z:0,hp:100000,invulnTicks:0};
    placeDevice(list,'asura_w',1,p,1000,0,[],undefined,1,1224,dark);
    expect(zoneRange(list[0])).toBeCloseTo(103*1.55);
    list[0].fireCooldownTicks=1;
    let damage=0;
    advanceDevices(list,[foe],p,1,[],(_,n)=>{damage+=n;},()=>{});
    expect(damage).toBe(Math.round(1000*1.34*.16));
    const bomb:FieldDevice[]=[],toy=world.chronicleById.ov9_toy_arsonist;
    placeDevice(bomb,'mechanic_s',2,p,1000,2,[],undefined,1,1224,toy);
    placeDevice(bomb,'mechanic_d',3,p,1000,3,[],undefined,1,1224,toy);
    foe.x=bomb[0].x+225;
    advanceDevices(bomb,[foe],p,4,[],(_,n)=>{damage=n;},()=>{});
    expect(damage).toBe(Math.round(1000*1.36*1.65));
    expect(bomb).toHaveLength(0);
  });
});
