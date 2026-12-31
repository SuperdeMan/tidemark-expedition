import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CombatSimulation, createStarterProfile, DungeonRunEngine, createEmptyRawInput, loadCurriculum71, loadM1CampaignData,
  loadValidatedGameData, switchActiveLineageClass, type ClassId, type WeaponRules } from '@core/index';
import { APPARITION_SCORE,cueAt,sceneBySkill } from '@render/apparitionScore';
import { selectedSkills,techniques,toggleTechnique } from '@core/skillOptions';
import { relics,RelicChain } from '@core/relics';
import { VoyageCharge,isVoyage,voyages } from '@core/voyages';
import { gearURL } from '@render/worldLooks';
import { GROWTH_GEAR } from '@core/harborWorkshop';
import { ENEMY_ATLASES,REGIONAL_POSES } from '@render/enemyMotion';
import { awakeningForm,awakeningTier } from '@core/awakening';
import { VFX_CATALOG } from '@render/vfxCatalog';
import archive from '@data/art/relic-archive.json';
import { fieldGearPool } from '@core/gearSources';
import { CombatPhrase,phrases } from '@core/combatPhrases';

const world=loadM1CampaignData(),core=loadValidatedGameData();
const jobs=Object.keys(core.classPacks) as ClassId[];
describe('independent release artwork and pose tracks',()=>{
  it('binds exactly one original track and a packed subject to every formerly shared awakening',()=>{
    const skills=jobs.filter(j=>!isVoyage(j)).flatMap(j=>core.classPacks[j].skills)
      .filter(s=>awakeningTier(s)&&!awakeningForm(s.id));
    expect(skills).toHaveLength(81);
    expect(new Set(APPARITION_SCORE.map(s=>s.id))).toEqual(new Set(skills.map(s=>s.id)));
    expect(new Set(APPARITION_SCORE.map(s=>JSON.stringify(s.points))).size).toBe(81);
    expect(new Set(APPARITION_SCORE.map(s=>s.poses.join(','))).size).toBe(81);
    for(const skill of skills){
      expect(fs.existsSync('public/art/world/apparitions/'+skill.id+'.webp')).toBe(true);
      const [first,last]=[skill.timeline.hits[0],skill.timeline.hits.at(-1)!];
      const wind=cueAt(skill,1,1)!,release=cueAt(skill,first.activeTicks[0],1)!,finish=cueAt(skill,last.activeTicks[0],-1)!;
      expect(wind.phase).toBeLessThan(1);expect(release.phase).toBe(1);expect(finish.phase).toBe(3);
      expect(finish.x).toBe(finish.scene.points[3][0]);expect(finish.facing).toBe(-1);
      expect(cueAt(skill,skill.timeline.totalTicks,1)?.opacity).toBe(0);
    }
  });
  it('loads all extra enemy actions and maps the flight and fallen poses to separate cels',()=>{
    const regional=world.monsters.filter(m=>!ENEMY_ATLASES[m.id]);
    expect(regional).toHaveLength(69);
    expect(REGIONAL_POSES.down).not.toBe(REGIONAL_POSES.lift);
    for(const m of regional)expect(fs.existsSync('public/art/world/reactions/'+m.id+'.webp'),m.id).toBe(true);
  });
});

describe('playable specialization and weapon progression',()=>{
  it('gives every original launch job a reachable chain with one credit per cast, expiry and a concrete reward',()=>{
    const launch=loadCurriculum71().branches.filter(b=>b.tier==='T0');
    expect(launch).toHaveLength(20);
    for(const {playableClassId:id} of launch){
      if(isVoyage(id))throw Error('Unexpected expansion job');
      const rule=phrases[id]!,pack=core.classPacks[id],tracker=new CombatPhrase();
      const moves=rule.keys.map(key=>pack.skills.find(s=>s.slotKey===key)!);
      const player={hp:300,maxHp:1000,mp:100,maxMp:1000,cooldowns:{[moves[0].id]:100,[moves[1].id]:60}};
      expect(moves.every(m=>m?.timeline.hits.length),id).toBe(true);
      tracker.contact(id,moves[0],10,1,player);
      expect(tracker.count(11)).toBe(1);
      tracker.contact(id,moves[1],12,1,player);
      expect(tracker.count(12)).toBe(1);
      expect(tracker.count(371)).toBe(0);
      tracker.contact(id,moves[0],383,378,player);
      tracker.contact(id,moves[1],463,450,player);
      expect(tracker.contact(id,moves[2],519,500,player)?.reward).toBe(rule.reward);
      expect(tracker.count(520)).toBe(0);
      if(rule.reward==='surge')expect(player.cooldowns[moves[0].id]).toBe(50);
      if(rule.reward==='recover')expect(player.hp).toBe(330);
      if(rule.reward==='focus')expect(player.mp).toBe(180);
    }
  });
  it('keeps the seven published town scene paths in sync with the street picker',()=>{
    for(const id of ['elvengard','hendon_myre','west_coast','underfoot','ghent','shonan','noblesky']){
      expect(fs.existsSync('public/art/world/scenes/town-'+id+'.webp'),id).toBe(true);
    }
  });
  it('switches to the independent pack and can use the issued item with the matching base rig',()=>{
    for(const branch of loadCurriculum71().branches){
      const id=branch.playableClassId;
      if(!isVoyage(id))continue;
      const p=createStarterProfile(world.gearPool);
      p.level=18;p.clearedDungeons.push('gf_shadow_thunderland');
      expect(switchActiveLineageClass(p,id,world.gearPool).switched).toBe(true);
      expect(p.equipped.weapon?.weaponSubType).toBe(voyages[id].weapon);
      expect(p.equipped.weapon!.levelReq).toBeLessThanOrEqual(18);
      const pack=core.classPacks[id];
      expect(pack.classId).toBe(id);
      expect(pack.skills.every(s=>s.id.startsWith('voy_'+id+'_'))).toBe(true);
      expect(pack.skills.filter(s=>awakeningTier(s)).every(s=>sceneBySkill.has(s.id))).toBe(true);
      const tracker=new VoyageCharge();
      for(let i=0;i<8;i++)tracker.hit(id,'A',i);
      expect(tracker.value).toBe(voyages[id].capacity);
      expect(tracker.hit(id,'E',8)?.ratio).toBeGreaterThan(0);
      expect(tracker.value).toBe(0);expect(tracker.hit(id,'E',8)).toBeUndefined();
    }
  });
  it('keeps alternative moves local to the chosen profile and restores the original slot',()=>{
    expect(techniques.length).toBe(22);
    for(const t of techniques) {
      const job=t.job as ClassId;
      const sim=new CombatSimulation(core);sim.switchClass(job);
      const base=core.classPacks[job],orig=base.skills.find(s=>s.slotKey===t.slot)!;
      sim.toggleTechnique(t.id);
      expect(sim.classPack.skills.find(s=>s.slotKey===t.slot)?.id).toBe(t.id);
      expect(base.skills.find(s=>s.slotKey===t.slot)).toBe(orig);
      expect(selectedSkills(base,toggleTechnique([t.id],t.id),33)).toBe(base.skills);
      expect(selectedSkills(base,toggleTechnique([t.id],t.id))).toBe(selectedSkills(base,[]));
      expect(VFX_CATALOG[t.effect],t.id).toBeDefined();
      const profile=createStarterProfile(world.gearPool);
      profile.jobId=job;profile.level=18;profile.selectedTechniques=[t.id];
      const game=new DungeonRunEngine({coreData:core,m1Data:world,dungeon:world.dungeonById.lorien_1,profile,difficulty:'normal'});
      expect(game.getAvailableSkills().some(s=>s.id===t.id)).toBe(false);
    }
  });
  it('makes every progression item visible and every new relic obtainable in the appropriate modes',()=>{
    expect(Object.keys(archive)).toHaveLength(46);
    expect(relics).toHaveLength(58);
    for(const item of [...GROWTH_GEAR,...relics]){
      expect(fs.existsSync('public'+gearURL(item.id)),item.id).toBe(true);
      expect(world.gearPool.some(g=>g.id===item.id)).toBe(true);
    }
    expect(new Set(GROWTH_GEAR.filter(g=>g.levelReq===65).map(g=>g.weaponSubType)).size).toBe(43);
    for(const type of new Set(relics.map(r=>r.sub))){
      const choices=world.gearPool.filter(g=>g.weaponSubType===type);
      expect(choices.some(g=>g.rarity==='common' && g.levelReq<=18),type).toBe(true);
      expect(choices.some(g=>g.rarity==='uncommon' && g.levelReq<=26),type).toBe(true);
      expect(choices.some(g=>g.rarity==='rare' && g.levelReq<=36),type).toBe(true);
    }
  });
  it('does not carry charges across a target reset or an equipment change',()=>{
    const tracker=new RelicChain();
    const hit=(id:string,tick:number)=>tracker.contact('relic_'+id,'X',1,tick,false);
    expect(hit('heliograph',1)).toBeUndefined();expect(hit('heliograph',2)).toBeUndefined();
    tracker.clear();expect(hit('heliograph',3)).toBeUndefined();expect(hit('heliograph',4)).toBeUndefined();
    expect(hit('meridian',5)).toBeUndefined();expect(hit('meridian',6)).toBeUndefined();
    expect(hit('meridian',7)?.effect).toBe('relic_echo');
  });
  it('preserves pre-expansion pools across a saved room and does not expose new items during v10',()=>{
    const p=createStarterProfile(world.gearPool);
    const d=world.dungeonById.oc_pirates_train;
    const prior=world.gearPool.filter(g=>!g.id.startsWith('voyage_')&&!g.id.startsWith('relic_'));
    const roll=(rules:WeaponRules,old=false)=>{
      const run=new DungeonRunEngine({coreData:core,m1Data:old?{...world,gearPool:prior}:world,
        profile:structuredClone(p),dungeon:d,difficulty:'normal',seed:215,weaponRules:rules});
      const loaded=new DungeonRunEngine({coreData:core,m1Data:world,profile:structuredClone(p),dungeon:d,
        difficulty:'normal',seed:215,resumeSnapshot:run.buildRoomSnapshot()});
      expect(loaded.buildRoomSnapshot().weaponRules).toBe(rules);
      const foe=run.enemies[0];Object.assign(foe,{hp:1,x:run.player.x+40,y:run.player.y});
      for(let i=0;i<25;i++){const input=createEmptyRawInput();input.attack=i===0;run.step(input);}
      return run.groundLoot.map(l=>l.gear?.templateId);
    };
    expect(roll(10)).toEqual(roll(10,true));
    expect(fieldGearPool(world.gearPool,d,false,11).length).toBeGreaterThan(fieldGearPool(prior,d,false,10).length);
  });
});
