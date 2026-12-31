import { describe, expect, it } from 'vitest';
import { createEmptyRawInput, createStarterProfile, DungeonRunEngine, instantiateGear, loadM1CampaignData, loadValidatedGameData } from '@core/index';
import { epicFinds } from '@ui/epicFinds';

const world = loadM1CampaignData();
const coreData = loadValidatedGameData();
const epic = (uid: string) => instantiateGear(world.epicPool.find(item=>item.id==='m2_epic_elenoire_50')!,uid);

describe('epic drop feedback',()=>{
  it('reports a same-tick pickup and a floor drop once each, then shows both on clear',()=>{
    const held=epic('drop_first'), floor=epic('drop_second');
    const run=new DungeonRunEngine({profile:createStarterProfile(world.gearPool),coreData,m1Data:world,
      dungeon:world.dungeonById.lorien_1,difficulty:'normal',seed:44});
    run.collectedGear.push(held);
    run.groundLoot.push({kind:'gear',rarity:'epic',gear:floor,x:0,y:0,id:1,label:floor.name,createdTick:1});
    const seen=new Set<string>();
    expect(epicFinds(run,seen).map(find=>find.item.uid)).toEqual([held.uid,floor.uid]);
    run.groundLoot=[];
    run.collectedGear.push(floor);
    expect(epicFinds(run,seen)).toEqual([]);
    expect(epicFinds(run).map(find=>find.source)).toEqual(['怪物掉落','怪物掉落']);
  });

  it('distinguishes a picked-up guardian drop from a pending one and ignores pre-resume notices',()=>{
    const guardian=epic('hell_epic_saved'), other=epic('drop_other');
    const profile=createStarterProfile(world.gearPool);
    const run=new DungeonRunEngine({profile,coreData,m1Data:world,dungeon:world.dungeonById.lorien_1,
      difficulty:'normal',seed:87});
    run.collectedGear.push(other);
    const seen=new Set([other.uid]);
    run.enterRoom(run.dungeon.rooms.find(room=>room.type==='boss')!.coord,'west');
    run.enemies.length=0;
    run.step(createEmptyRawInput());
    run.clearSettlement!.hellDroppedEpic=guardian;
    run.clearSettlement!.hellWishlistHit=true;
    expect(epicFinds(run,seen)).toEqual([{item:guardian,source:'深渊守卫',wish:true}]);
    run.collectedGear.push(guardian);
    expect(epicFinds(run)).toHaveLength(2);
    run.clearSettlement!.hellDroppedEpic=null;
    expect(epicFinds(run).map(find=>find.source)).toEqual(['怪物掉落','深渊守卫']);
    expect(epicFinds(run,seen)).toEqual([]);
  });
});
