import { describe, expect, it } from 'vitest';
import { createEmptyRawInput, createStarterProfile, DungeonRunEngine, loadM1CampaignData, loadValidatedGameData,
  CURRENT_WEAPON_RULES, type WeaponRules } from '@core/index';
import { ABYSS_ESCORTS, ABYSS_GUARDIAN, dungeonEnemyIds } from '@core/abyss';
const coreData=loadValidatedGameData(), m1Data=loadM1CampaignData();
function encounter(id:string, mode:'off'|'blue'|'crimson', weaponRules:WeaponRules=CURRENT_WEAPON_RULES){
  const profile=createStarterProfile(m1Data.gearPool);
  profile.level=85;
  const dungeon=m1Data.dungeonById[id];
  const run=new DungeonRunEngine({coreData,m1Data,dungeon,profile,hellMode:mode!=='off',hellTier:mode==='blue'?'blue':'crimson',
    difficulty:'normal',seed:917,weaponRules});
  const room=mode==='off'?undefined:dungeon.rooms.find(r=>r.type==='fairy_shrine');
  run.enterRoom((room??dungeon.rooms.find(r=>r.type==='boss')!).coord,'west');
  return run;
}
describe('late enemy spawns and art selection',()=>{
  it('uses distinct red escorts and keeps the same identities through defeat',()=>{
    const run=encounter('ps_grandine','crimson');
    const ids=dungeonEnemyIds(run.dungeon,m1Data,run);
    const escorts=run.enemies.filter(e=>e.duelStyle);
    expect(escorts.map(e=>e.duelStyle)).toEqual(['pressure','reversal','distance','pressure']);
    expect(new Set(escorts.map(e=>e.def.id)).size).toBe(4);
    expect(run.enemies.every(e=>ids.includes(e.def.id))).toBe(true);
    expect(run.enemies.some(e=>e.def.id===ABYSS_GUARDIAN)).toBe(true);
    for(const e of escorts)e.hp=0;
    const deaths=run.step(createEmptyRawInput()).flatMap(e=>e.defeat?[e.defeat.species]:[]);
    expect(deaths.sort()).toEqual(ABYSS_ESCORTS.map(e=>e.id).sort());
    expect(m1Data.monsterById.apc_arena_duelist.shortName).toBe('镜像斗士');
  });
  it('does not load or spawn escorts in blue, pre-v15 or regular rooms',()=>{
    for(const [mode,rules] of [['blue',21],['crimson',14],['off',21]] as const){
      const run=encounter('ps_grandine',mode,rules);
      const ids=dungeonEnemyIds(run.dungeon,m1Data,run);
      expect(ids.includes(ABYSS_GUARDIAN)).toBe(mode!=='off');
      expect(run.enemies.some(e=>e.def.id===ABYSS_GUARDIAN)).toBe(mode!=='off');
      expect(ABYSS_ESCORTS.some(e=>ids.includes(e.id))).toBe(false);
      expect(run.enemies.some(e=>e.duelStyle)).toBe(false);
    }
  });
  it('loads every mechanic summon even in rooms with no initial captain',()=>{
    let calls=0;
    for(const d of m1Data.dungeons){
      if(!d.rooms.some(room=>room.spawns.some(s=>m1Data.monsterById[s.split(':')[0]].aiStyle==='mecha_tau_boss')))continue;
      if(d.rooms.some(r=>r.spawns.some(s=>s.startsWith('elite_goblin_captain:'))))continue;
      const run=encounter(d.id,'off');
      const room=d.rooms.find(r=>r.spawns.some(s=>m1Data.monsterById[s.split(':')[0]].aiStyle==='mecha_tau_boss'))!;
      if(run.currentRoomCoord!==room.coord)run.enterRoom(room.coord,'west');
      const boss=run.enemies.find(e=>e.def.aiStyle==='mecha_tau_boss')!;
      run.enemies.splice(0,run.enemies.length,boss);
      boss.hp=Math.floor(boss.maxHp*.7);
      run.step(createEmptyRawInput());
      const repair=run.enemies.find(e=>e.repair);
      expect(repair?.def.id,d.id).toBe('elite_goblin_captain');
      expect(dungeonEnemyIds(run.dungeon,m1Data,run)).toContain(repair!.def.id);
      calls++;
    }
    expect(calls).toBeGreaterThan(0);
  });
});
