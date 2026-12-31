import {describe,it,expect} from 'vitest';
import {createEmptyRawInput,CombatSimulation,createStarterProfile,DungeonRunEngine,instantiateGear,loadValidatedGameData,
  loadM1CampaignData,loadCurriculum71,type ClassId,type WeaponRules, type CombatEvent} from '@core/index';
import {magicSchool,voyageIntellect,voyageIds} from '@core/voyages';
import {exchangeRelic,priorityPool,relicCost,relicSource} from '@core/relicRoutes';
import {fieldGearPool} from '@core/gearSources';
import {candidates,score} from '../src/ui/blindPool';
import {JOB_LABELS_CN} from '@core/progression';

const core=loadValidatedGameData(),world=loadM1CampaignData();
const setup=(job:ClassId,field:boolean,rules:WeaponRules=13)=>{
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
      if(!i&&slot)keys.quickSlots[slot]=true;
      events.push(...sim.step(keys));
    }
    return events;
  };
  return {step,foe,sim,run,dojo,devices:field?run.summonedRobots:dojo.runners};
};

describe('v13 practice',()=>{
  for(const id of ['boss_borodin','boss_headless_knight']){
    it(id+' signals each blow before impact and keeps one chain of three',()=>{
      const d=world.dungeons.find(d=>d.bossId===id)!;
      const profile=createStarterProfile(world.gearPool);profile.level=85;
      const run=new DungeonRunEngine({coreData:core,m1Data:world,profile,dungeon:d,difficulty:'normal',seed:4319});
      run.enterRoom(d.rooms.find(r=>r.type==='boss')!.coord,'west',true);
      const foe=run.enemies.find(e=>e.def.id===id)!;
      Object.assign(foe,{x:730,y:365,aiCooldownTicks:0});
      Object.assign(run.player,{x:640,y:365,invulnTicks:400});
      const warnings=new Set<number>(),attacks=new Set<number>(),positions:number[]=[];
      for(let i=0;i<260;i++){
        run.step(createEmptyRawInput());
        if(!foe.chainBeat)continue;
        if(foe.aiState==='windup'&&run.telegraphs.some(t=>t.id===foe.uid))warnings.add(foe.chainBeat);
        if(foe.activeHitboxes.length){
          expect(warnings.has(foe.chainBeat)).toBe(true);attacks.add(foe.chainBeat);
          positions.push(foe.x);
        }
        if(attacks.size===3&&foe.aiState==='recover')break;
      }
      expect([...attacks]).toEqual([1,2,3]);
      if(id==='boss_headless_knight')expect(Math.max(...positions)-Math.min(...positions)).toBeGreaterThan(300);
    });
  }
  it('makes every featured item eligible at its actual boss and guards the exchange',()=>{
    const list=world.gearPool.filter(g=>g.id.startsWith('relic_'));
    expect(list).toHaveLength(58);
    for(const g of list){
      const d=world.dungeonById[relicSource(g.id)!];
      expect(d,g.id).toBeDefined();
      expect(priorityPool(fieldGearPool(world.gearPool,d,true,13),d.id),g.id).toContain(g);
      const p=createStarterProfile(world.gearPool);
      p.jobId=(Object.keys(core.classPacks) as ClassId[]).find(j=>JOB_LABELS_CN[j].allowedWeapons.includes(g.weaponSubType!))!;
      const cost=relicCost(g);
      p.level=g.levelReq;Object.assign(p.materials,{gold:cost.gold,bossCatalysts:cost.cores});
      const before=p.inventory.length;
      expect(exchangeRelic(p,g).ok).toBe(false);
      p.clearedDungeons.push(d.id);
      expect(exchangeRelic(p,g).ok).toBe(true);
      expect(exchangeRelic(p,g).ok).toBe(false);
      expect(p.materials.gold+p.materials.bossCatalysts).toBe(0);
      expect(p.inventory.length).toBe(before+1);
    }
  });
  it('records an accepted short name separately from an exact name and rejects substrings',()=>{
    const q=candidates(world,core,'classic').find(x=>x.item.id==='relic_heliograph')!;
    expect(score(q,'光剑','日珥剑',true)).toMatchObject({alias:true,historic:false});
    expect(score(q,'光剑','日珥',false).alias).toBe(false);
  });
  it('rejects basic attacks, including four damage lines from a single input, and abandons stale objectives',()=>{
    const d=new CombatSimulation(core,80471);
    const b=loadCurriculum71().branches[2];d.startDrill(b);
    d.enemy.x=d.player.x+66;
    for(let i=0;i<120;i++){const k=createEmptyRawInput();k.attack=i%30===0;d.step(k);}
    expect(d.dpsMetrics.hitCount).toBeGreaterThanOrEqual(4);
    expect(d.drill?.completed).toBe(false);
    d.resetDojo();expect(d.drill?.stage).toBe(0);
    d.spawnTarget('dojo_void_ferman');expect(d.drill).toBeUndefined();
    d.startDrill(b);d.switchClass('asura');expect(d.drill).toBeUndefined();
  });
  it('identifies the magical schools and scales only the intrinsic stats',()=>{
    expect(voyageIds.filter(magicSchool)).toHaveLength(22);
    for(const job of voyageIds){
      const hit=core.classPacks[job].skills.find(s=>s.slotKey==='A')!.timeline.hits[0];
      expect(hit.damageMode.startsWith('magical')).toBe(magicSchool(job));
    }
    expect(voyageIntellect(620,85,90,11)).toBe(721);
    expect(voyageIntellect(620,20,90)-voyageIntellect(620,20,0)).toBe(90);
  });
  for(const field of [false,true]){
    const entry=field?'campaign':'dojo';
    it(entry+' builds seals once per successful cast and spends them on the next pearl',()=>{
      const {step,sim}=setup('asura',field);
      step(70,'G');step(70,'D');step(70,'F');
      expect(sim.discipline.seals).toBe(4);
      step(1,'W');
      expect(sim.player.activeSkill?.timeline.hits.length).toBe(5);
      expect(sim.discipline.seals).toBe(0);
    });
    it(entry+' supports deliberate return as well as timeout of the hovering blades',()=>{
      const play=(recast:boolean)=>{
        const {step,sim}=setup('weapon_master',field);
        const opening=step(29,'T');expect(sim.control.suspended).toBeGreaterThan(0);
        const rest=step(270,recast?'T':undefined);
        const beats=[...opening,...rest].filter(e=>e.type==='awakening_beat');
        expect(beats).toHaveLength(6);
        expect(sim.player.buffs.some(b=>b.id.startsWith('form:'))).toBe(true);
        return beats.at(-1)!.tick;
      };
      expect(play(true)).toBeLessThan(play(false));
    });
    it(entry+' an active power stance cancels a confirmed blow and spends only one charge',()=>{
      const {sim,step}=setup('striker',field);
      step(60,'G');expect(sim.discipline.links).toBe(5);
      step(1,'A');
      for(let i=0;i<30&&!sim.player.hasHitCurrentAction;i++)step(1);
      expect(sim.player.hasHitCurrentAction).toBe(true);
      const n=sim.player.hitstopTicks;
      if(n)step(n);
      step(1,'F');
      expect(sim.player.activeSkill?.slotKey).toBe('F');
      expect(sim.discipline.links).toBe(4);
      step(245);expect(sim.discipline.links).toBe(5);
    });
    it(entry+' reserves the light-blade return for a second input, while v12 remains automatic',()=>{
      for(const [rules,double,count] of [[13,false,1],[13,true,2],[12,false,2]] as const){
        const {step,sim}=setup('weapon_master',field,rules);
        const ev=[...step(6,'G'),...step(85,double?'G':undefined)];
        expect(sim.player.state).not.toBe('skill');
        expect(ev.filter(e=>e.contact&&!e.secondary).length).toBe(count);
      }
    });
    it(entry+' channels fire and preserves the melee follow-through on release',()=>{
      const {sim,step}=setup('launcher',field);
      const input=createEmptyRawInput();
      input.quickSlots.A=true;
      for(let i=0;i<26;i++)expect(sim.step(input).some(e=>e.contact)).toBe(false);
      expect(sim.control.charge).toBeGreaterThan(10);
      const hits=step(130).filter(e=>e.contact&&!e.secondary);
      expect(hits.map(e=>e.hitIndex)).toEqual([0,1,2,3,4,5,6,7]);
    });
    it(entry+' steers lane and speeds flurries without skipping attack indices',()=>{
      function play(mash:boolean){
        const {sim,foe}=setup('weapon_master',field);
        foe.y+=mash?45:0;
        const hits:number[]=[];let lane=0;
        for(let t=0;t<180;t++){
          const raw=createEmptyRawInput();
          raw.quickSlots.W=t===0;
          if(mash){raw.attack=t>0&&t%5===0;raw.down=t<16;}
          for(const ev of sim.step(raw))if(ev.contact&&!ev.secondary)hits.push(ev.hitIndex!);
          lane=Math.max(lane,sim.control.lane);
          if(!sim.player.activeSkill)return {hits,t,lane};
        }
        throw Error('did not recover');
      }
      const base=play(false),fast=play(true);
      expect(fast.lane).toBe(45);
      expect(fast.hits).toEqual(base.hits);expect(fast.t).toBeLessThan(base.t);
    });
    it(entry+' rejects empty detonation, consumes each bomb once, and leaves an orbiting drone',()=>{
      const {step,devices,sim}=setup('mechanic',field);
      const mp=sim.player.mp;
      expect(step(10,'D').some(e=>e.type==='skill_cast')).toBe(false);
      expect(sim.player.mp).toBe(mp);
      step(41,'F');expect(devices.map(b=>b.label)).toEqual(['浮游炮台']);
      step(40,'S');expect(devices.map(b=>b.kind)).toEqual(['g_series_drone','ez8_bomb']);
      const events=step(110,'D');
      expect(events.filter(e=>e.type==='runner_burst'&&e.skillId==='mechanic_d'&&e.value!>0)).toHaveLength(1);
      expect(events.filter(e=>e.type==='runner_burst'&&e.skillId==='mechanic_s')).toHaveLength(0);
      expect(devices).toHaveLength(1);
      step(330);expect(devices).toHaveLength(0);
    });
    it(entry+' credits the first actual drone pulse once and never an empty placement',()=>{
      const {step,foe}=setup('mechanic',field);
      foe.invulnTicks=55;
      expect(step(40,'F').some(e=>e.contact)).toBe(false);
      const pulses=step(120).filter(e=>e.skillId==='mechanic_f'&&e.type==='runner_burst');
      expect(pulses.length).toBeGreaterThan(2);
      expect(pulses.filter(e=>e.contact)).toHaveLength(1);
    });
    it(entry+' keeps the timed charge off invulnerable targets and respects its own fuse',()=>{
      const {step,devices,foe}=setup('mechanic',field);
      foe.invulnTicks=220;
      step(69,'S');expect(devices).toHaveLength(1);
      expect(step(1).find(e=>e.type==='runner_burst')?.value).toBe(0);
      expect(devices).toHaveLength(0);
    });
    it(entry+' summons persist after recovery and end at the room or practice boundary',()=>{
      const {step,devices,run,dojo}=setup('summoner',field);
      const hits=step(180,'S').filter(e=>e.type==='runner_burst'&&e.value!>0);
      expect(hits.length).toBeGreaterThan(1);
      expect(devices[0].summonedBy).toBe('summoner_s');
      if(field)run.enterRoom(run.dungeon.rooms[1].coord,'west',true);else dojo.resetDojo();
      expect(field?run.summonedRobots:dojo.runners).toHaveLength(0);
    });
  }
});
