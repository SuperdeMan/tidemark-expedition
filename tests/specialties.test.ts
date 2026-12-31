import {describe,it,expect} from 'vitest';
import {createEmptyRawInput,CombatSimulation,createStarterProfile,DungeonRunEngine,instantiateGear,loadValidatedGameData,
  loadM1CampaignData,type ClassId,type WeaponRules, type CombatEvent} from '@core/index';
import {guardFrame} from '@core/classTechniques';

const core=loadValidatedGameData(),world=loadM1CampaignData();
const setup=(job:ClassId,field:boolean,rules:WeaponRules=14)=>{
  const p=createStarterProfile(world.gearPool);
  p.level=85;p.awakeningTier=3;p.jobId=job;p.materials.colorlessCubes=500;
  const dojo=new CombatSimulation(core,80471,rules);
  dojo.switchClass(job);dojo.spawnTarget('dojo_void_ferman');dojo.resetDojo();dojo.aiAttackEnabled=false;
  const gear=world.gearPool.find(g=>g.weaponSubType===dojo.weapon.weaponSubType)!;
  p.equipped.weapon=instantiateGear(gear,'test');p.extendedEquipped!.weapon=p.equipped.weapon;
  const run=new DungeonRunEngine({profile:p,coreData:core,m1Data:world,dungeon:world.dungeonById.lorien_1,
    difficulty:'normal',seed:80471,weaponRules:rules});
  run.enemies.splice(1);
  const sim=field?run:dojo,foe=field?run.enemies[0]:dojo.enemy;
  foe.def={...foe.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(foe,{x:668,y:388,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
  Object.assign(sim.player,{x:600,y:388,facing:1});
  const step=(n:number,slot?:string)=>{
    const events:CombatEvent[]=[];
    for(let i=0;i<n;i++){
      const keys=createEmptyRawInput();
      if(i===0&&slot){
        if(slot==='X')keys.attack=true;
        else if(slot==='Z')keys.skillZ=true;
        else if(slot==='C')keys.jump=true;
        else keys.quickSlots[slot]=true;
      }
      events.push(...sim.step(keys));
    }
    return events;
  };
  return {step,foe,sim,run,dojo,p:sim.player,effects:sim.technique};
};

for(const field of [true,false])describe('v14 '+(field?'campaign':'dojo'),()=>{
  it('leaves the barrier on the ground, consumes durability and clears it on room change',()=>{
    const {sim,p,step,effects,foe,run,dojo}=setup('nen_master',field);
    expect(p.buffs.some(b=>b.id==='form:tiger')).toBe(field);
    step(33,'S');
    expect(foe.hp).toBe(foe.maxHp);
    const cap=effects.barrier!.capacity;
    p.x+=190;
    expect(effects.damageTaken(p,300)).toBeGreaterThan(0);
    expect(effects.barrier!.durability).toBe(cap);
    p.x-=190;
    expect(effects.damageTaken(p,cap)).toBe(0);
    expect(effects.damageTaken(p,300)).toBeGreaterThan(0);
    p.cooldowns.nen_master_s=0;
    step(40,'S');
    expect(effects.barrier).toBeDefined();
    if(field)run.enterRoom(run.currentRoomCoord,'west',true);else dojo.resetDojo();
    expect(sim.technique.barrier).toBeUndefined();
  });
  it('expires on its own and does not permanently modify the normal attack',()=>{
    const {step,effects,p}=setup('nen_master',field);
    step(365,'S');
    expect(effects.barrier).toBeUndefined();
    step(70,'W');
    step(1,'X');
    expect(p.activeSkill!.timeline.hits).toHaveLength(5);
    expect(p.activeSkill!.timeline.hits[4].statusInflict?.type).toBe('electrocution');
    const tiger=p.buffs.find(b=>b.id==='form:tiger')!;
    tiger.remainingTicks=1;
    step(65);step(1,'X');
    expect(p.activeSkill!.timeline.hits).toHaveLength(1);
  });
  it('lights a new element only once and clears the benefit at expiry',()=>{
    const {p,step,effects}=setup('elementalist',field);
    for(const key of 'GASDFH')step(74,key);
    expect(effects.lights).toEqual(['fire','ice','dark','light']);
    expect(effects.statBonus()).toBe(180);
    p.buffs.find(b=>b.id==='buff_elemental_burn')!.remainingTicks=1;
    step(2);
    expect(effects.attackBonus()).toBe(0);
  });
  it('sends one chaser only after contact and grants resonance when it connects',()=>{
    const {p,foe,step,effects}=setup('battle_mage',field);
    const x=foe.x;foe.x=1140;
    step(30,'G');expect(effects.chasers).toBe(2);
    expect(step(60,'X').some(e=>e.text==='星纹追击')).toBe(false);
    expect(p.buffs.some(b=>b.id==='form:chaser')).toBe(false);
    foe.x=x;
    const chase=step(80,'X').filter(e=>e.type==='runner_burst'&&e.text==='星纹追击');
    expect(chase).toHaveLength(1);expect(chase[0].value).toBeGreaterThan(0);
    expect(p.buffs.some(b=>b.id==='form:chaser')).toBe(true);
  });
  it('refuses an unloaded shot without charging mana and remembers the loaded crystal',()=>{
    const {p,step,dojo,run,effects}=setup('spitfire',field);
    const mp=p.mp;
    step(8,'Q');
    expect(p.activeSkill).toBeNull();expect(p.mp).toBe(mp);
    if(field)run.profile.crystalElement='ice';else dojo.crystalElement='ice';
    step(45,'G');
    if(field)run.profile.crystalElement='dark';else dojo.crystalElement='dark';
    step(1,'Q');
    expect(effects.elements(p,p.activeSkill!,['dark'])).toEqual(['ice']);
    expect(p.activeSkill!.timeline.hits).toHaveLength(3);
  });
  it('casts a shorter fire attack while jumping and comes back to ground',()=>{
    const {p,step}=setup('kunoichi',field);
    step(7,'C');expect(p.z).toBeGreaterThan(0);
    step(1,'A');
    expect(p.activeSkill?.timeline.hits).toHaveLength(2);
    expect(p.activeSkill!.timeline.hits[0].activeTicks[0]).toBe(1);
    step(75);expect(p.z).toBe(0);expect(p.state).toBe('idle');
  });
  it('does not release a wave after missing the opener',()=>{
    const {p,foe,step}=setup('asura',field);
    foe.x=1120;step(14,'S');
    foe.x=p.x+63;step(48);expect(foe.hp).toBe(foe.maxHp);
  });
  it('keeps guard local to the uppercut startup and active frames',()=>{
    const {p,step,foe}=setup('striker',field);
    foe.x=1090;step(4,'Z');expect(guardFrame(p)).toBe(true);
    step(12);expect(p.activeSkill).toBeTruthy();expect(guardFrame(p)).toBe(false);
  });
  it('moves and locks the actual impact box with the gate',()=>{
    const cast=(sign:number)=>{
      const {p,step,foe,sim}=setup('mechanic',field);foe.x=1150;
      step(1,'R');
      for(let n=0;n<90;n++){
        const input=createEmptyRawInput();
        input.left=n<26?sign<0:sign>0;input.right=!input.left;
        sim.step(input);
        if(p.skillTick>32&&p.activeHitboxes.length)return [sim.control.gateOffset,p.activeHitboxes[0].xMin];
      }
      throw Error('No impact');
    };
    const left=cast(-1),right=cast(1);
    expect(right[0]).toBeGreaterThan(75);
    expect(left[0]).toBe(-right[0]);
    expect(right[1]-left[1]).toBeCloseTo(right[0]-left[0]);
  });
  it('leaves v13 tapes on the old hit and loading rules',()=>{
    const legacy=setup('nen_master',field,13);
    legacy.step(42,'S');expect(legacy.foe.hp).toBeLessThan(legacy.foe.maxHp);
    expect(legacy.effects.barrier).toBeUndefined();
    const old=setup('spitfire',field,13);old.step(1,'Q');
    expect(old.p.activeSkill?.timeline.hits).toHaveLength(1);
  });
});

describe('moving and grouped campaign enemies',()=>{
  it('tracks two separated enemies over four beats, skipping an invulnerable bystander',()=>{
    const {run,step,effects}=setup('demon_slayer',true);
    const first=run.enemies[0],other={...structuredClone(first),uid:first.uid+100,x:922,y:320};
    const bystander={...structuredClone(first),uid:first.uid+101,invulnTicks:180};
    run.enemies.push(other,bystander);
    step(1,'Q');
    expect(effects.pendingShadows().map(e=>e.x)).toEqual([first.x,other.x,first.x,other.x]);
    first.x=330;other.x=1012;
    const contacts=step(98).filter(e=>e.skillId==='ds_q'&&e.contact);
    expect(contacts).toHaveLength(4);
    expect(other.hp).toBeLessThan(other.maxHp);expect(first.hp).toBeLessThan(first.maxHp);
    expect(bystander.hp).toBe(bystander.maxHp);
    expect(effects.pendingShadows()).toHaveLength(0);
  });
  it('slams the captured target behind the player, splashes only its neighbor',()=>{
    const {p,run,step}=setup('grappler',true);
    const first=run.enemies[0];
    first.def={...first.def,anchored:false,tier:'normal'};
    const other={...structuredClone(first),uid:first.uid+100,x:p.x-76};
    run.enemies.push(other);
    const contact=step(40,'A').find(e=>e.type==='runner_burst'&&e.text==='背摔震波');
    expect(first.x).toBeLessThan(p.x);expect(other.hp).toBeLessThan(other.maxHp);
    expect(contact?.value).toBe(other.maxHp-other.hp);
  });
  it('keeps an embedded explosion in its room',()=>{
    const {step,run,effects}=setup('launcher',true);
    step(10,'S');expect(effects.effects()).toHaveLength(1);
    run.enterRoom(run.currentRoomCoord,'west',true);
    expect(step(40).some(e=>e.text==='延时爆裂')).toBe(false);
  });
});
