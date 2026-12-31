import {DungeonRunEngine} from './dungeonRun';
import type {CrystalContractMode} from './crystalContract';
import {createEmptyRawInput} from './input';
import type {M1CampaignData} from './m1Data';
import {isSaviorWeapon,isShengyaoWeapon,type OwnedGearInstance,type PlayerCampaignProfile} from './progression';
import type {SimulationConfigData} from './simulation';

export type WeaponTrialMode='cycle'|'burst'|'sustain';
export const trialSeeds=[80523,131241,21813,9117] as const;
export const weaponRotation={
  cycle:['X','A','S','D','Z','F','G','H','X','Q','E','W','X','A','R'],
  burst:['W','A','Q','H','R','T','Y','X','X','Z','G','F','D','S','E'],
} as const;
export type WeaponTrialResult={value:number;charge:number;attacks:number;hits:number;fullHits:number;empty:number};

// No saved state, assigned skills or equipment get modified. Both the release
// diagnostic and the player-facing trial drive the real engine with these inputs.
// Yield between short slices so the UI remains responsive and can abandon a trial.
export function* runWeaponTrial(
  coreData:SimulationConfigData,m1Data:M1CampaignData,source:PlayerCampaignProfile,
  weapon:OwnedGearInstance,mode:WeaponTrialMode,seed:number,liberate=true,clubFourStatBonus=0,
  contract:CrystalContractMode='off',
):Generator<number,WeaponTrialResult> {
  const profile=structuredClone({...source,activeRun:null,pendingSettlement:null,pendingRewards:[],arenaReplays:[],
    inventory:source.inventory.filter(item=>item.uid!==weapon.uid),secondaryWeaponUid:null});
  const item=structuredClone(weapon);
  profile.equipped.weapon=item;
  (profile.extendedEquipped??={}).weapon=item;
  profile.materials.colorlessCubes=999;
  profile.crystalContractMode=contract;
  const r=new DungeonRunEngine({coreData,m1Data,profile,dungeon:m1Data.dungeonById.lorien_1,difficulty:'normal',seed,clubFourStatBonus,chargeCrystalContract:false});
  r.roomFairy=null;
  const p=r.player,enemy=r.enemies[0]!;
  r.enemies.splice(1);
  Object.assign(p,{x:600,y:390,facing:1,mp:100_000,maxMp:100_000});
  Object.assign(enemy,{x:668,y:390,z:0,hp:1e11,maxHp:1e11,aiCooldownTicks:99999,defense:9600});
  enemy.def={...enemy.def,anchored:true,tier:'boss',moveSpeedX:0,moveSpeedY:0};
  Object.assign(enemy.toughness,{current:5000,max:5000});

  const ticks=mode==='sustain'?1800:900;
  const keys=mode==='burst'?weaponRotation.burst:weaponRotation.cycle;
  const raid=liberate && isSaviorWeapon(item);
  let charge=-1,hits=0,fullHits=0,attacks=0;
  const empty=r.getBalmungEmptySummary().effectiveEmptyCount;
  for(let t=0;t<ticks;t++){
    const input=createEmptyRawInput(),key=keys[Math.floor(t/60)%keys.length];
    if(raid && r.saviorLiberationTicks<=0 && (isShengyaoWeapon(item)||r.saviorEnergy>=100)){
      const activated=r.triggerSaviorLiberation();
      if(activated && charge<0)charge=t;
    }
    if(t%60===0 && p.state==='idle')Object.assign(p,{x:600,y:390,facing:1});
    // The same health timeline across weapons isolates execute and opening
    // effects. Only the input schedule is fixed. Hits, crits and procs are real.
    enemy.hp=enemy.maxHp*(mode==='burst'?1:1-t/ticks*.97);
    if(t%60<(key==='X'?40:key==='Z'?3:10)){
      if(key==='X')input.attack=true;
      else if(key==='Z')input.skillZ=true;
      else input.quickSlots[key]=true;
    }
    for(const event of r.step(input)){
      if(event.type==='skill_cast')attacks++;
      if((event.type==='hit'||event.type==='counter') && (event.value??0)>0){
        hits++;
        if(r.saviorLiberationTicks>0)fullHits++;
      }
    }
    if((t+1)%90===0 && t+1<ticks)yield (t+1)/ticks;
  }
  return {value:r.totalDamageDealt,charge,hits,attacks,fullHits,empty};
}
