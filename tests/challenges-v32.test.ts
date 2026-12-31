import {describe, expect, it} from 'vitest';
import {
  buildArenaMatchDungeon, buildDeathTowerFloorDungeon, buildDespairTowerFloorDungeon,
  buildIllusionTowerFloorDungeon, buildTrueAwakeningTrialDungeon, createStarterProfile,
  CURRENT_WEAPON_RULES, DungeonRunEngine, getDeathTowerFloorMeta, loadM1CampaignData,
  loadValidatedGameData, nextTowerBonuses, type DungeonDefinition,
} from '@core/index';
import {challengeDifficulty} from '@core/challengePressure';
import {midBackdropFrame, PARALLAX_FACTORS} from '@render/roomCamera';

const coreData=loadValidatedGameData(), m1Data=loadM1CampaignData();
type Options=Partial<ConstructorParameters<typeof DungeonRunEngine>[0]>;
function enter(dungeon:DungeonDefinition, options:Options={}) {
  const stage=dungeon.challenge!;
  const profile=createStarterProfile(m1Data.gearPool,'berserker');
  profile.level=85;
  return new DungeonRunEngine({coreData,m1Data,dungeon,profile,seed:1001,
    difficulty:stage?challengeDifficulty(stage.kind,stage.step):'king',
    isDeathTower:stage?.kind==='death',towerFloor:stage?.step,
    isDespairTower:stage?.kind==='despair',despairFloor:stage?.step,
    isIllusionTower:stage?.kind==='illusion',illusionFloor:stage?.step,
    isArenaMatch:stage?.kind==='arena',arenaTier:stage?.step,...options});
}
function stats(run:DungeonRunEngine) {
  return {
    hp:run.enemies.reduce((sum,e)=>sum+e.maxHp,0),
    attack:Math.max(...run.enemies.map(e=>e.atkPower)),
    opening:run.enemies[0].aiCooldownTicks,
  };
}

describe('V32 single-room challenges',()=>{
  it('covers both scroll limits with a uniform scene scale and aligns the painted floor',()=>{
    for(const width of [1280,1400,2000])for(const horizon of [232,249,260,308,343]){
      const {x,y,scale,floor}=midBackdropFrame(width,horizon);
      const travel=Math.round((width-1280)*PARALLAX_FACTORS.mid);
      const margin=travel?32:0;
      expect(x).toBeLessThanOrEqual(-margin);
      expect(x-travel+1280*scale).toBeGreaterThanOrEqual(1280+margin);
      expect(y).toBeLessThanOrEqual(0);
      expect(y+720*scale).toBeGreaterThanOrEqual(720-1e-8);
      expect(y+horizon*scale).toBeCloseTo(floor);
    }
  });
  it('keeps total HP and peak attack rising across all 170 floors and 10 ranks, even at roster and difficulty changes',()=>{
    expect(CURRENT_WEAPON_RULES).toBeGreaterThanOrEqual(32);
    for(const [build,limit] of [
      [buildIllusionTowerFloorDungeon,25],[buildDeathTowerFloorDungeon,45],
      [buildDespairTowerFloorDungeon,100],[buildArenaMatchDungeon,10],
    ] as const){
      let prior=stats(enter(build(1)));
      for(let n=2;n<=limit;n++){
        const d=build(n), run=enter(d), current=stats(run);
        expect(current.hp,d.id).toBeGreaterThan(prior.hp);
        expect(current.hp/prior.hp,d.id).toBeLessThan(1.5);
        expect(current.attack,d.id).toBeGreaterThan(prior.attack);
        expect(current.attack/prior.attack,d.id).toBeLessThan(1.3);
        expect(current.opening,d.id).toBeLessThanOrEqual(prior.opening);
        expect(run.enemies.map(e=>e.def.id)).toEqual(d.rooms[0].spawns.flatMap(row=>{
          const [id,count]=row.split(':');
          return Array(Number(count)).fill(id);
        }));
        prior=current;
      }
    }
    for(let n=2;n<=45;n++)expect(getDeathTowerFloorMeta(n).recommendedLv)
      .toBeGreaterThanOrEqual(getDeathTowerFloorMeta(n-1).recommendedLv);
  });

  it('keeps V31 checkpoints, the mirror and campaign finale on their own rules',()=>{
    for(const [d,hp,atk] of [
      [buildIllusionTowerFloorDungeon(25),443982,2021],
      [buildDeathTowerFloorDungeon(31),434397,1497],
      [buildDespairTowerFloorDungeon(100),6943139,6603],
      [buildArenaMatchDungeon(10),7011340,6771],
    ] as const){
      const old=enter(d,{weaponRules:31});
      expect(stats(old)).toEqual({hp,attack:atk,opening:53});
      if(!old.isArenaMatch){
        const cold=enter(d,{resumeSnapshot:old.buildRoomSnapshot()});
        expect(cold.weaponRules).toBe(31);
        expect(stats(cold)).toEqual(stats(old));
      }
      expect(stats(enter(d)).hp).not.toBe(hp);
    }
    const mirror=buildTrueAwakeningTrialDungeon('berserker');
    expect(stats(enter(mirror))).toEqual(stats(enter(mirror,{weaponRules:31})));
    for(const d of m1Data.dungeons){
      const boss=d.rooms.find(r=>r.type==='boss')!;
      const old=enter(d,{weaponRules:31}),current=enter(d);
      for(const r of [old,current])r.enterRoom(boss.coord,'west');
      expect(stats(current),d.id).toEqual(stats(old));
    }
  });

  it('keeps challenge stats independent of player level and gives practice its usual damage reduction',()=>{
    const d=buildArenaMatchDungeon(10);
    const ranked=stats(enter(d)),practice=stats(enter(d,{arenaPractice:true}));
    expect(stats(enter(d,{profile:createStarterProfile(m1Data.gearPool)}))).toEqual(ranked);
    expect(practice.hp).toBe(ranked.hp);
    expect(practice.attack).toBe(Math.round(ranked.attack*.65));
  });

  it('previews the next blessing, carries HP/MP and cubes once, and never decays a resumed gate twice',()=>{
    const run=enter(buildDeathTowerFloorDungeon(1));
    run.player.hp=100;
    run.player.mp=150;
    run.applyTowerBlessing('atk_18');
    const preview=nextTowerBonuses(run.player,'cd_15');
    expect(preview).toEqual({fairyAttackBonusPct:13,fairyCdReductionPct:15,fairySpeedBonusPct:15});
    const d=buildDeathTowerFloorDungeon(2);
    const next=enter(d,{towerCubes:run.towerCubes,towerCarry:{player:run.player,blessing:'cd_15'}});
    const resumed=enter(d,{resumeSnapshot:next.buildRoomSnapshot()});
    for(const r of [next,resumed]){
      expect(r.player).toMatchObject({...preview,hp:100,mp:150});
      expect(r.towerCubes).toBe(8);
    }
    for(let i=0;i<44;i++)run.applyTowerBlessing('atk_18');
    expect(run.player.fairyAttackBonusPct).toBeLessThanOrEqual(72);
    for(let i=0;i<44;i++)run.applyTowerBlessing('cd_15');
    expect(run.player.fairySpeedBonusPct).toBe(45);
    expect(run.player.fairyAttackBonusPct).toBe(0);
    const old=enter(d,{weaponRules:31});
    for(let i=0;i<10;i++)old.applyTowerBlessing('atk_18');
    expect(old.player.fairyAttackBonusPct).toBe(180);
  });
});
