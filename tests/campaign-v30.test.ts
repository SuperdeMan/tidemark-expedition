import {describe,expect,it} from 'vitest';
import {
  bossRoute,campaignPressure,COMBAT_TWELVE_SLOTS,createEmptyRawInput,createStarterProfile,
  CURRENT_WEAPON_RULES,DualSlotSaveManager,DungeonRunEngine,gearSlot,instantiateGear,JOB_LABELS_CN,
  loadM1CampaignData,loadValidatedGameData,MemoryStorageAdapter,resolveNeighborCoord,SeededPRNG,
  type DungeonDifficulty,type GearTemplate,
} from '@core/index';
import {catalogForRules,fieldGearPool,flipGearPools,pickCampaignGear,slotWeights} from '@core/gearSources';
import {campaignLayout} from '@core/sideRoutes';
import {emptySlotCandidates} from '@core/equipmentPlans';
import {expeditionFocus,preferredDifficulty} from '@ui/expeditionFocus';
import {campaignMaps} from '@core/journey';

const m1Data=loadM1CampaignData(), coreData=loadValidatedGameData();
const {dungeonById,gearPool}=m1Data;
const hero=()=>createStarterProfile(gearPool,'ranger');

describe('V30 expedition',()=>{
  it('has reachable, two-way rooms, an optional armory and unbroken legacy anchors on every route',()=>{
    expect(CURRENT_WEAPON_RULES).toBeGreaterThanOrEqual(30);
    const shapes=new Set<string>();
    for(const d of m1Data.dungeons){
      const old=campaignLayout(d,29);
      expect(old.rooms).toEqual(d.legacyRooms);
      const graph=new Map(d.rooms.map(r=>[r.coord,r]));
      expect(graph.size).toBe(d.rooms.length);
      const path=bossRoute(d);
      expect(path.length+1,d.id).toBeGreaterThanOrEqual(5);
      shapes.add(path.join(','));
      let at=d.rooms[0].coord;
      for(const dir of path){
        at=resolveNeighborCoord(at,dir);
        expect(graph.get(at)?.patrol?.formation).not.toBe('cache');
      }
      expect(graph.get(at)?.type).toBe('boss');
      expect(old.rooms.at(-1)?.coord).toBe(at);
      expect(d.rooms.filter(r=>r.patrol?.formation==='cache')).toHaveLength(d.id==='lorien_1'?0:1);
      for(const r of d.rooms){
        if(r.type!=='boss')expect(bossRoute(d,r.coord).length,d.id+'@'+r.coord).toBeGreaterThan(0);
        expect(new Set(r.doors).size).toBe(r.doors.length);
        for(const dir of r.doors){
          const other=graph.get(resolveNeighborCoord(r.coord,dir));
          expect(other?.doors).toContain(({north:'south',south:'north',west:'east',east:'west'})[dir]);
        }
      }
    }
    expect(shapes.size).toBeGreaterThan(12);
  });

  it('holds the door through an ambush, commits a cache only once and resumes inside it',()=>{
    const dungeon=dungeonById.gh_outskirts, saveManager=new DualSlotSaveManager(new MemoryStorageAdapter());
    const params={coreData,m1Data,dungeon,difficulty:'normal' as const,seed:199,saveManager};
    const run=new DungeonRunEngine({...params,profile:hero()});
    const relay=dungeon.rooms.find(r=>r.patrol?.reinforcements)!;
    run.enterRoom(relay.coord,'west');
    run.enemies.length=0;
    run.step(createEmptyRawInput());
    expect(run.clearedRoomCoords.has(relay.coord)).toBe(false);
    expect(run.enemies).toHaveLength(3);
    run.enemies.length=0;
    run.step(createEmptyRawInput());
    expect(run.clearedRoomCoords.has(relay.coord)).toBe(true);
    const cache=dungeon.rooms.find(r=>r.patrol?.formation==='cache')!;
    run.enterRoom(cache.coord,'east');
    run.enemies.length=0;
    run.step(createEmptyRawInput());
    expect(run.profile.inventory).toHaveLength(1);
    expect(run.profile.inventory[0].slot).not.toBe('weapon');
    const profile=saveManager.loadProfile().data!;
    const resumed=new DungeonRunEngine({...params,profile,resumeSnapshot:profile.activeRun});
    expect(resumed.currentRoomCoord).toBe(cache.coord);
    resumed.enterRoom(cache.coord,'north');
    resumed.retryCurrentRoomFromGate();
    resumed.step(createEmptyRawInput());
    expect(resumed.enemies).toHaveLength(0);
    expect(profile.inventory).toHaveLength(1);
  });

  it('scales veteran stages in the engine independent of equipment, without inflating introductory rooms or old saves',()=>{
    const hp=(id:string,difficulty:DungeonDifficulty,weaponRules:29|30)=>{
      const dungeon=dungeonById[id];
      const run=new DungeonRunEngine({coreData,m1Data,dungeon,profile:hero(),difficulty,weaponRules,seed:199});
      run.enterRoom(dungeon.rooms.at(-1)!.coord,'west');
      expect(run.dungeon.bossId).toBe(dungeon.v30!.bossId);
      return run.enemies.find(e=>e.def.id===run.dungeon.bossId)!.maxHp;
    };
    expect(hp('lorien_1','slayer',30)).toBe(hp('lorien_1','slayer',29));
    expect(hp('ps_grandine','normal',30)).toBe(hp('ps_grandine','normal',29));
    for(const id of ['myre_village_of_confusion','gh_supply_line','ps_grandine']){
      const curve=(['normal','expert','master','king','slayer'] as const).map(diff=>hp(id,diff,30));
      expect(curve.every((n,i)=>!i||n>curve[i-1])).toBe(true);
      expect(curve[4]).toBeGreaterThan(hp(id,'slayer',29)*4);
      expect(campaignPressure(dungeonById[id],'slayer','normal',30).hp)
        .toBeLessThan(campaignPressure(dungeonById[id],'slayer','boss',30).hp);
    }
    expect(hp('ps_grandine','slayer',30)).toBeGreaterThan(50_000_000);
  });
  it('gives a full warning on entering a sniper lane late in the run, then stops firing on clear',()=>{
    const dungeon=dungeonById.oc_arden_highlands;
    const run=new DungeonRunEngine({m1Data,coreData,dungeon,profile:hero(),difficulty:'normal',seed:771});
    run.tick=89;
    run.enterRoom('1_0','west');
    for(const e of run.enemies)e.aiCooldownTicks=9999;
    const shots=run.regionalEnv!;
    const warnings=Array.from({length:89},()=>run.step(createEmptyRawInput())).flat().filter(e=>e.text==='sniper_lock');
    expect(warnings).toHaveLength(1);
    expect(shots.sniperShotCount).toBe(0);
    run.step(createEmptyRawInput());
    expect(shots.sniperShotCount).toBe(1);
    expect(shots.sniperLastBlockedByCrate).toBe(true);
    run.enemies.length=0;
    for(let i=0;i<100;i++)run.step(createEmptyRawInput());
    expect(shots.sniperShotCount).toBe(1);
  });
});

describe('V30 loot',()=>{
  it('keeps an early usable weapon upgrade available for every starting job',()=>{
    const pool=fieldGearPool(gearPool,dungeonById.lorien_deep,false,30);
    for(const meta of Object.values(JOB_LABELS_CN)){
      expect(pool.some(g=>g.levelReq===2 && g.weaponSubType && meta.allowedWeapons.includes(g.weaponSubType)),meta.base).toBe(true);
    }
    expect(new Set(gearPool.map(g=>g.id)).size).toBe(gearPool.length);
  });
  it('offers a single wearable original for each open slot without touching the offhand, occupied items or honor slots',()=>{
    const p=hero();
    p.level=25;
    p.inventory=['outfit_1_shoes','outfit_8_shoes','outfit_55_shoes','outfit_8_top','honor_title','starter_revolver'].map((id,i)=>
      instantiateGear(gearPool.find(g=>g.id===id)!,'ref-'+i));
    p.secondaryWeaponUid='ref-5';
    p.equipped.weapon=p.extendedEquipped!.weapon=null;
    expect(emptySlotCandidates(p).map(g=>g.uid)).toEqual(['ref-1']);
    expect(p.inventory).toHaveLength(6);
  });
  it('fills the five armor and three jewelry slots at level one, then all combat slots by level 17 without reissuing bag pieces',()=>{
    const profile=hero(),rng=new SeededPRNG(5);
    const owned=()=>new Set([...Object.values(profile.extendedEquipped!),...profile.inventory].flatMap(g=>g?[gearSlot(g)]:[]));
    for(const [dungeon,level,count] of [[dungeonById.lorien_1,1,9],[dungeonById.gf_shadow_thunderland,17,12]] as const){
      profile.level=level;
      const ctx={profile,stageLevel:dungeon.recommendedLevel[1],allowed:JOB_LABELS_CN[profile.jobId].allowedWeapons};
      const {free}=flipGearPools(gearPool,dungeon,30);
      while(owned().size<count){
        const piece=pickCampaignGear(free,rng,ctx,'free');
        expect(owned().has(gearSlot(piece))).toBe(false);
        expect(piece.levelReq).toBeLessThanOrEqual(level);
        profile.inventory.push(instantiateGear(piece,'bag-'+profile.inventory.length));
      }
    }
    expect(owned().size).toBe(COMBAT_TWELVE_SLOTS.length);
  });

  it('reserves a category budget within each rarity and isolates legacy and exclusive sources',()=>{
    expect(catalogForRules(gearPool,29).some(g=>g.id.startsWith('outfit_'))).toBe(false);
    const d=dungeonById.ps_grandine;
    const pool=fieldGearPool(gearPool,d,false,30);
    expect(pool.some(g=>g.dropSource)).toBe(false);
    for(const tier of new Set(pool.map(g=>g.rarity))){
      const same=pool.filter(g=>g.rarity===tier);
      const weights=slotWeights(same,85);
      const sum=(match:(g:GearTemplate)=>boolean)=>same.reduce((n,g,i)=>n+(match(g)?weights[i]:0),0);
      expect(sum(g=>g.slot==='weapon'),tier).toBeCloseTo(18);
      expect(sum(g=>g.slot==='armor'),tier).toBeCloseTo(44);
      expect(sum(g=>g.slot==='accessory'),tier).toBeCloseTo(38);
    }
    const profile=hero(),rng=new SeededPRNG(450);
    profile.level=85;
    const ctx={profile,stageLevel:85,allowed:JOB_LABELS_CN.ranger.allowedWeapons};
    let weapons=0;
    for(let i=0;i<1500;i++){
      const piece=pickCampaignGear(pool,rng,ctx,'field');
      if(piece.weaponSubType){
        expect(ctx.allowed).toContain(piece.weaponSubType);
        weapons++;
      }
    }
    expect(weapons).toBeGreaterThan(10);
    expect(weapons).toBeLessThan(300);
  });
});

describe('Town destination',()=>{
  it('uses the current chapter, preserves reruns and restores a per-character preference with the gate',()=>{
    const profile=hero();
    const maps=campaignMaps(m1Data),i=maps.findIndex(d=>d.region==='ghent');
    profile.clearedDungeons=maps.slice(0,i).map(d=>d.id);
    profile.lastExpedition={stageId:maps[i-1].id,replay:false};
    expect(expeditionFocus(m1Data,profile).town).toBe('ghent');
    expect(expeditionFocus(m1Data,profile).ordered[0].id).toBe(maps[i].id);
    profile.lastExpedition={stageId:'sky_golem_tower',replay:true};
    expect(expeditionFocus(m1Data,profile).town).toBe('west_coast');
    expect(expeditionFocus(m1Data,profile).ordered[0].id).toBe('sky_golem_tower');
    profile.expeditionDifficulty='slayer';
    const saveManager=new DualSlotSaveManager(new MemoryStorageAdapter());
    new DungeonRunEngine({coreData,m1Data,profile,dungeon:maps[i],difficulty:'slayer',seed:951,saveManager});
    const cold=saveManager.loadProfile().data!;
    expect(expeditionFocus(m1Data,cold).ordered[0].id).toBe(maps[i].id);
    expect(preferredDifficulty(cold)).toBe('slayer');
    expect(preferredDifficulty(hero())).toBe('normal');
  });
});
