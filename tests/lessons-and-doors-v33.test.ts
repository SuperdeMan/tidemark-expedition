import {describe,expect,it} from 'vitest';
import {
  CombatSimulation, DungeonRunEngine, createEmptyRawInput, createStarterProfile, geometryFor,
  JOB_LABELS_CN, loadCurriculum71, loadM1CampaignData, loadValidatedGameData,
  resolveNeighborCoord, type ClassId, type DoorDirection, type WeaponRules,
} from '@core/index';
import {actionHint,startMentor,verifyLesson} from '@core/mentor';
import {beginLesson} from '@core/professions';
import {drillMoves} from '@core/curriculum71';
import {townArrivalRoute} from '@ui/townRoutes';
import {actorScale} from '@render/actorScale';
import {shotMuzzle} from '@render/handForms';
import {actorGrips} from '@render/worldArt';
import handSockets from '@data/art/hand-sockets.json';

const core=loadValidatedGameData(),world=loadM1CampaignData(),input=createEmptyRawInput;
const jobs=Object.keys(core.classPacks) as ClassId[];
const mode=(rules:WeaponRules=33)=>new DungeonRunEngine({
  coreData:core,m1Data:world,dungeon:world.dungeonById.lorien_1,difficulty:'normal',
  seed:80523,weaponRules:rules,profile:createStarterProfile(world.gearPool,'ranger'),
});

describe('V33 · traversable door geometry',()=>{
  it('widens all four approaches without catching a player standing still at any arrival',()=>{
    const covered=new Set<DoorDirection>();
    for(const dungeon of world.dungeons)for(const room of dungeon.rooms){
      const g=geometryFor('campaign',33,room),old=geometryFor('campaign',32,room);
      for(const dir of room.doors){
        covered.add(dir);
        const gate=g.doors[dir],before=old.doors[dir],entry=g.entryPoints[dir];
        expect(gate.w).toBeGreaterThan(before.w);
        expect(gate.h).toBeGreaterThan(before.h);
        expect(gate.x-gate.w/2).toBeGreaterThanOrEqual(g.walkXMin);
        expect(gate.x+gate.w/2).toBeLessThanOrEqual(g.walkXMax);
        expect(gate.y-gate.h/2).toBeGreaterThanOrEqual(g.walkYMin);
        expect(gate.y+gate.h/2).toBeLessThanOrEqual(g.walkYMax);
        expect(Math.abs(entry.x-gate.x)>gate.w/2||Math.abs(entry.y-gate.y)>gate.h/2).toBe(true);
      }
    }
    expect(covered.size).toBe(4);
  });

  it.each(['east','west','north','south'] as const)('allows off-center walking through the cleared %s doorway only',dir=>{
    const run=mode();
    const from=run.dungeon.rooms.find(r=>r.doors.includes(dir)&&r.type!=='boss')!;
    run.enterRoom(from.coord,'west');
    const z=run.roomGeometry.doors[dir],side=dir==='east'||dir==='west';
    Object.assign(run.player,{x:z.x+(side?0:76),y:z.y+(side?65:0)});
    for(let n=0;n<40;n++)run.step(input());
    expect(run.currentRoomCoord).toBe(from.coord);
    run.enemies.length=0;
    for(let n=0;n<60&&run.currentRoomCoord===from.coord;n++)run.step(input());
    const destination=resolveNeighborCoord(from.coord,dir);
    expect(run.currentRoomCoord).toBe(destination);
    for(let n=0;n<60;n++)run.step(input());
    expect(run.currentRoomCoord).toBe(destination);
  });

  it('resumes the old east door exactly, including the previous tolerance',()=>{
    const legacy=mode(32),snap=legacy.buildRoomSnapshot();
    const resumed=new DungeonRunEngine({coreData:core,m1Data:world,profile:legacy.profile,
      dungeon:legacy.dungeon,difficulty:'normal',seed:80523,resumeSnapshot:snap});
    expect(resumed.weaponRules).toBe(32);
    expect(resumed.roomGeometry.doors.east).toEqual({x:1326,y:390,w:36,h:96});
    resumed.enemies.length=0;
    Object.assign(resumed.player,{x:1326,y:455});
    for(let n=0;n<60;n++)resumed.step(input());
    expect(resumed.currentRoomCoord).toBe('0_0');
    resumed.player.y=390;resumed.step(input());
    expect(resumed.currentRoomCoord).toBe('1_0');
  });
});

describe('V33 · current roster and reusable teaching sessions',()=>{
  it('binds all drills to playable names, real attacks, equipment-free trial loadouts and preserved IDs',()=>{
    const entries=loadCurriculum71(core).branches;
    expect(new Set(entries.map(b=>b.playableClassId))).toEqual(new Set(jobs));
    expect(new Set(entries.map(b=>b.id)).size).toBe(71);
    for(const b of entries){
      const sim=new CombatSimulation(core);
      const p=createStarterProfile(world.gearPool,b.playableClassId);
      p.activeChronicleSetId='voyset_'+b.playableClassId+'_A';
      sim.trainWith(p,world);sim.setPaused(true,'panel');
      sim.startDrill(b);
      expect(sim.paused).toBe(false);
      expect(sim.equippedChronicle).toBeUndefined();
      expect(sim.dojoActiveChronicleId).toBeNull();
      expect(sim.weapon.weaponSubType).toBe(JOB_LABELS_CN[b.playableClassId].allowedWeapons[0]);
      expect(b.profession).toBe(JOB_LABELS_CN[b.playableClassId].base);
      const moves=drillMoves(sim.classPack.skills,b.drillCategory);
      expect(moves.length).toBeGreaterThan(1);
      expect(b.signatureSkills).toEqual([...new Set(moves.map(s=>s.name))]);
      expect(moves.every(s=>sim.classPack.skills.includes(s))).toBe(true);
    }
    expect(townArrivalRoute('curriculum')).toEqual({primary:'skills',sub:'curriculum'});
  });

  it('plays all 213 mentor steps without teleporting between them and allows reward-free review',()=>{
    for(const job of jobs){
      const p=createStarterProfile(world.gearPool);
      p.level=18;p.clearedDungeons=['gf_shadow_thunderland'];
      expect(beginLesson(p,job)).toBe(true);
      const sim=new CombatSimulation(core,71);
      expect(startMentor(sim,p,job)).toBe(true);
      const lesson=sim.mentor!;
      for(const [index,slot] of [...lesson.route].entries()){
        if(sim.getActiveTransformVisualSnapshot()?.modeKind==='device_ride'){
          sim.step({...input(),jump:true});
          for(let d=0;d<6;d++)sim.step(input());
        }
        const skill=sim.classPack.skills.find(s=>s.slotKey===slot)!;
        const hint=actionHint(job,skill,sim.weapon.weaponSubType);
        for(let n=0;n<180;n++){
          const keys=input();
          if(!n||hint.includes('蓄力')&&n<36||hint.includes('再按')&&n===3){
            if(slot==='X')keys.attack=true;
            else if(slot==='Z')keys.skillZ=true;
            else keys.quickSlots[slot]=true;
          }
          if(hint.includes('调整')&&n>0&&n<5)keys.up=true;
          sim.step(keys);
          if(n>6&&sim.player.state==='idle'&&lesson.step>index)break;
        }
        expect(lesson.step,job+' '+slot).toBe(index+1);
        for(let n=0;n<14;n++)sim.step(input());
      }
      expect(verifyLesson(p,lesson)).toBe(true);
      p.worldMilestones.push('license_'+job);
      const original=structuredClone(p);
      expect(startMentor(sim,p,job,true)).toBe(true);
      expect(sim.mentor?.review).toBe(true);
      expect(verifyLesson(p,sim.mentor!)).toBe(false);
      expect(p).toEqual(original);
    }
  });

  it('keeps model scale out of gameplay, with symmetric barrel sockets for the taller ranger',()=>{
    for(const job of jobs){
      expect(actorScale(job)).toBeGreaterThan(.9);
      expect(actorScale(job)).toBeLessThan(1.2);
    }
    expect(actorScale('ranger')).toBeGreaterThan(actorScale('berserker'));
    expect(actorScale('ranger')).toBeGreaterThan(actorScale('elementalist'));
    const point={x:500,y:390,z:14};
    const grips=[...actorGrips.ranger,...actorGrips['ranger.special'],...handSockets.ranger];
    const shot=(face:1|-1)=>shotMuzzle('ranger','revolver','hand_fire_wheel',grips,.64,point,face);
    expect(shot(1).x+shot(-1).x).toBeCloseTo(point.x*2);
    expect(shot(1).y).toBeCloseTo(shot(-1).y);
    const sim=new CombatSimulation(core);
    for(const job of ['ranger','berserker','elementalist'] as const){
      sim.switchClass(job);
      expect(sim.player).toMatchObject({halfW:22,halfY:16,height:96});
    }
  });
});
