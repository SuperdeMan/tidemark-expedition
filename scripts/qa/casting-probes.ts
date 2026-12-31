import { CombatSimulation, DungeonRunEngine, createEmptyRawInput, createStarterProfile, instantiateGear,
  loadM1CampaignData, loadValidatedGameData, type WeaponRules } from '../../src/core/index';

const data=loadValidatedGameData(),world=loadM1CampaignData();
export const castingTypes=['staff','rod','totem','cross'] as const;
type CastingType=typeof castingTypes[number];

export function castingProbe(sub:CastingType,mode:'campaign'|'dojo',distance:number,depth=0,rules:WeaponRules=10) {
  const profile=createStarterProfile(world.gearPool);
  profile.level=85;profile.jobId=sub==='staff'||sub==='rod'?'elementalist':'crusader';
  const item=world.gearPool.find(g=>g.weaponSubType===sub)!;
  profile.equipped.weapon=instantiateGear(item,'casting-probe');
  profile.extendedEquipped!.weapon=profile.equipped.weapon;
  const dungeon=new DungeonRunEngine({coreData:data,m1Data:world,profile,dungeon:world.dungeonById.lorien_1,difficulty:'normal',seed:1021,weaponRules:rules});
  dungeon.enemies.splice(1);
  const dojo=new CombatSimulation(data,1021,rules);dojo.startCastingPractice(sub);
  const engine=mode==='dojo'?dojo:dungeon,enemy=mode==='dojo'?dojo.enemy:dungeon.enemies[0];
  Object.assign(engine.player,{x:475,y:396,facing:1,mp:99999,maxMp:99999});
  Object.assign(enemy,{x:475+distance,y:396+depth,hp:1e9,maxHp:1e9,aiCooldownTicks:1000});
  enemy.def={...enemy.def,anchored:true,hurtboxHalfW:18,hurtboxHalfY:12,moveSpeedX:0,moveSpeedY:0};
  const releases:{stage:number;start:number;previous:number;raw:number}[]=[], contacts:{stage:number;attackerStop:number}[]=[];
  for(let i=0;i<90;i++){
    const input=createEmptyRawInput();input.attack=i===0;
    for(const e of engine.step(input)){
      if(e.type==='casting_release'){
        const player=engine.player,rate=player.skillRawTotalTicks/player.skillEffectiveTotalTicks,stage=e.hitIndex!;
        releases.push({stage,start:player.activeSkill!.timeline.hits[stage].activeTicks[0],
          previous:Math.round((player.skillTick-1)*rate),raw:Math.round(player.skillTick*rate)});
      }
      if(e.contact)contacts.push({stage:e.hitIndex!,attackerStop:engine.player.hitstopTicks});
    }
  }
  return {mode,sub,distance,depth,releases,contacts};
}
