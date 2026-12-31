import { describe, it, expect } from 'vitest';
import { createEmptyRawInput, createStarterProfile, DungeonRunEngine, loadM1CampaignData, loadValidatedGameData,
  SeededPRNG, rollVeryHardHellDrop, type CombatEvent, type RawInputState, type WeaponRules } from '@core/index';
import { fieldGearPool, flipGearPools, isRaidFlipGear, isSelectorWeapon } from '@core/gearSources';
import {isTypedShengyao} from '@core/antonEquipment';

const world=loadM1CampaignData(),data=loadValidatedGameData();
const casters=world.monsters.filter(e=>e.aiStyle==='frost_mage' || (e.aiStyle==='lightning_caller' && e.id!=='elite_thunder_kinol'));
function encounter(id:string, rules:WeaponRules=10, facing:1|-1=1) {
  const d=world.dungeonById.lorien_1;
  const first={...d.rooms[0],spawns:[id+':1']};
  const profile=createStarterProfile(world.gearPool);
  profile.level=30;profile.assistMode=false;
  const engine=new DungeonRunEngine({coreData:data,m1Data:world,profile,dungeon:{...d, rooms:[first,...d.rooms.slice(1)]},difficulty:'normal',seed:411,weaponRules:rules});
  const enemy=engine.enemies[0],events:CombatEvent[]=[];
  Object.assign(enemy,{x:650,y:390,aiCooldownTicks:0});
  Object.assign(engine.player,{x:650+210*facing,y:390,facing:-facing});
  const step=(input:Partial<RawInputState>={})=>events.push(...engine.step({...createEmptyRawInput(),...input}));
  return {engine,enemy,events,step};
}

describe('data-driven ranged casting',()=>{
  it.each(casters)('$name warns from range and releases exactly one live collision frame',def=>{
    const {engine,enemy,events,step}=encounter(def.id);
    const frost=def.aiStyle==='frost_mage';
    step();
    const tell=engine.telegraphs.find(t=>t.id===enemy.uid)!;
    expect(tell.icon).toBe(frost?'frost':'lightning');
    let activeFrames=0;
    for(let i=0;i<95;i++) {
      step();
      activeFrames+=Number(enemy.activeHitboxes.length>0);
      if(enemy.activeHitboxes.length) {
        const b=enemy.activeHitboxes[0];
        expect(b.xMin).toBeCloseTo(tell.x-tell.halfW);
        expect(b.yMax).toBeCloseTo(tell.y+tell.halfY);
      }
    }
    expect(activeFrames).toBe(1);
    expect(events.filter(e=>e.type===(frost?'frost_strike':'thunder_strike'))).toHaveLength(1);
    expect(engine.hitsTaken).toBe(1);
  });
  it.each([1,-1] as const)('fixes the frost lane at start and permits a depth dodge facing %i',dir=>{
    const {engine,events,step}=encounter('elite_frost_keraha',10,dir);
    step(); const before=engine.telegraphs[0];
    for(let i=0;i<65;i++)step({down:true});
    const strike=events.find(e=>e.type==='frost_strike')!;
    expect(strike.facing).toBe(dir);
    expect(strike.attackBounds!.xMax).toBeCloseTo(before.x+before.halfW);
    expect(strike.playerHit).toBe(false);
    expect(engine.hitsTaken).toBe(0);
  });
  it('allows a jump over the frost lane and cancels a fortified cast when the caster takes a real hit',()=>{
    const a=encounter('elite_frost_keraha');
    for(let i=0;i<27;i++)a.step();
    a.step({jump:true});
    while(!a.events.some(e=>e.type==='frost_strike') && a.engine.tick<80)a.step();
    expect(a.events.find(e=>e.type==='frost_strike')?.playerHit).toBe(false);
    const b=encounter('elite_frost_keraha');b.step();
    b.enemy.affixes=['fortified'];
    Object.assign(b.engine.player,{x:b.enemy.x-45,y:b.enemy.y,facing:1});
    for(let i=0;i<65;i++)b.step({attack:i===0});
    expect(b.events.filter(e=>e.type==='frost_interrupted')).toHaveLength(1);
    expect(b.events.some(e=>e.type==='frost_strike')).toBe(false);
  });
  it('replays the original close-range behavior under v9',()=>{
    for(const def of casters) {
      const r=encounter(def.id,9);
      r.step();
      expect(r.engine.telegraphs).toEqual([]);
      expect(r.enemy.aiState).toBe('approach_flank');
    }
  });
});

describe('runtime equipment source rules',()=>{
  it('honors the declared boss, field and card pools for every static dungeon',()=>{
    const regional=world.gearPool.filter(g=>g.dropSource?.kind==='regional');
    const raid=world.gearPool.filter(g=>g.dropSource?.kind==='raid');
    expect(regional).toHaveLength(6);expect(raid).toHaveLength(53);
    const exclusive=world.gearPool.filter(g=>g.dropSource?.kind==='exchange');
    expect(exclusive.filter(g=>!isTypedShengyao(g.id))).toHaveLength(5);
    expect(exclusive.filter(g=>isTypedShengyao(g.id))).toHaveLength(43);
    for(const d of world.dungeons) {
      const field=fieldGearPool(world.gearPool,d,false,10);
      expect(field.every(g=>!g.dropSource)).toBe(true);
      const boss=fieldGearPool(world.gearPool,d,true,10);
      expect(boss.filter(g=>g.dropSource).map(g=>g.id).sort()).toEqual(
        world.ancientRecipes.filter(r=>r.sourceDungeonId===d.id).map(r=>r.targetGearId).sort());
      const {free,bonus}=flipGearPools(world.gearPool,d,10);
      expect(free.length).toBeGreaterThan(0);expect(bonus.length).toBeGreaterThan(0);
      expect([...free,...bonus].every(g=>!g.dropSource && g.rarity!=='epic')).toBe(true);
      expect(fieldGearPool(world.gearPool,d,false,9)).toEqual(world.gearPool.filter(g=>g.levelReq<=d.recommendedLevel[1]+2));
    }
    expect(raid.every(g=>isRaidFlipGear(g.id))).toBe(true);
    expect(raid.filter(isSelectorWeapon)).toHaveLength(43);
  });
  it('excludes reserved items from fresh hell loot and lets an old fragment stack finish without spilling over',()=>{
    const reserved=world.gearPool.find(g=>g.dropSource?.kind==='exchange')!;
    const regular=world.epicPool.find(g=>!g.dropSource)!;
    const profile=createStarterProfile(world.gearPool);
    profile.hellWishlist=[reserved.id];
    const rng=new SeededPRNG(39);
    let full=0;
    for(let i=0;i<160;i++){
      const roll=rollVeryHardHellDrop(profile,[reserved,regular],rng,'fresh');
      expect(Object.keys(roll.fragmentsGained)).toEqual([regular.id]);
      if(roll.droppedEpic) {full++;expect(roll.droppedEpic.templateId).toBe(regular.id);}
    }
    expect(full).toBeGreaterThan(0);
    profile.epicFragments![reserved.id]=99;
    const balance=rollVeryHardHellDrop(profile,[reserved,regular],rng,'old');
    expect(balance.fragmentsGained[reserved.id]).toBe(1);
    expect(Object.values(balance.fragmentsGained).reduce((a,b)=>a+b,0)).toBe(balance.totalFragments);
    const prior=rollVeryHardHellDrop(profile,[reserved],rng,'v9',9);
    expect(prior.fragmentsGained[reserved.id]).toBeGreaterThanOrEqual(10);
  });
});
