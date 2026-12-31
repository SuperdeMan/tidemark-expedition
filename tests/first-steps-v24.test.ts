import {describe,it,expect} from 'vitest';
import {createStarterProfile,createAdditionalCharacterProfile,createDefaultAccountState,loadValidatedGameData,
  loadM1CampaignData,createEmptyRawInput,CombatSimulation,DungeonRunEngine,MemoryStorageAdapter,DualSlotSaveManager,
  switchActiveLineageClass,equipReason,canPickStartingJob,pickStartingJob,JOB_LABELS_CN,craftChronicleSet,upgradeBuffSwapLevel,
  getBuffSwapSummary,toggleBuffSwapRegisteredGear,instantiateGear,
  DIFFICULTY_PARAMS,encodeInputMask,decodeInputMask,type PlayableJobId,type ClassId,type RawInputState,type DungeonDifficulty,
  type WeaponRules} from '@core/index';
import {clearMaterials} from '@core/clearMaterials';
import {gearURL,weaponArtId} from '@render/worldLooks';
import {basicActions,groundAction} from '@core/basicActions';
import {existsSync} from 'node:fs';

const coreData=loadValidatedGameData(),m1Data=loadM1CampaignData(),pool=m1Data.gearPool;
const roles=Object.keys(coreData.classPacks) as ClassId[];
const jobs:PlayableJobId[]=['slayer_novice',...roles];
const saves=()=>new DualSlotSaveManager(new MemoryStorageAdapter());
const input=(keys:Partial<RawInputState>={})=>({...createEmptyRawInput(),...keys});
function run(job:PlayableJobId,level=1,weaponRules:WeaponRules=24){
  const profile=createStarterProfile(pool,job);profile.level=level;
  const r=new DungeonRunEngine({coreData,m1Data,profile,dungeon:m1Data.dungeonById.lorien_1,seed:60,weaponRules,difficulty:'normal'});
  r.enemies.splice(1);
  const e=r.enemies[0];
  Object.assign(e,{x:668,y:390,aiCooldownTicks:10000,hp:1e8,maxHp:1e8});
  e.def={...e.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(r.player,{x:600,y:390,facing:1});
  return r;
}
const idle=(r:DungeonRunEngine|CombatSimulation,n=1)=>{
  for(let i=0;i<n;i++)r.step(input());
};

describe('First departure and basic actions · rule 24',()=>{
  it('starts every class with a wearable weapon, artwork and a working attack and launcher at level one',()=>{
    const account=createDefaultAccountState(),sm=saves();
    for(const job of jobs){
      const p=createAdditionalCharacterProfile(account,'旅人',pool,job);
      const w=p.equipped.weapon!;
      expect(equipReason(p,w),job).toBe('');
      expect(w,job).toBe(p.extendedEquipped!.weapon);
      expect(w.levelReq).toBe(1);
      expect(existsSync('public'+gearURL(weaponArtId(w.templateId,w.weaponSubType!))),job).toBe(true);
      expect(account.characters.at(-1)?.jobId).toBe(job);
      expect(sm.saveProfile(p).ok).toBe(true);
      const saved=sm.loadProfile(p.characterId).data!;
      expect(saved.jobId).toBe(job);
      expect(saved.equipped.weapon?.uid).toBe(w.uid);
      for(const key of ['attack','skillZ'] as const){
        const r=run(job);
        const learned=r.getAvailableSkills();
        expect(learned.every(s=>s.unlockLevel===1),job).toBe(true);
        r.step(input({[key]:true}));
        expect(r.player.activeSkill?.slotKey,job).toBe(key==='attack'?'X':'Z');
        idle(r,40);
        expect(r.totalDamageDealt,job+' '+key).toBeGreaterThan(0);
      }
    }
    expect(new Set(account.characters.map(ch=>ch.characterId)).size).toBe(72);
  });
  it('offers the legacy level-one choice once and preserves the old weapon, without bypassing the mentor gate',()=>{
    const p=createStarterProfile(pool),old=p.equipped.weapon!;
    old.reinforceLevel=7;
    expect(canPickStartingJob(p)).toBe(true);
    expect(pickStartingJob(p,'elementalist',pool)).toBe(true);
    expect(p.inventory).toContainEqual(old);
    expect(p.equipped.weapon?.weaponSubType).toBe('staff');
    expect(pickStartingJob(p,'monk',pool)).toBe(false);
    expect(switchActiveLineageClass(p,'monk',pool).switched).toBe(false);
    p.level=18;
    expect(switchActiveLineageClass(p,'monk',pool).switched).toBe(false);
    p.clearedDungeons.push('gf_shadow_thunderland');
    expect(switchActiveLineageClass(p,'monk',pool).switched).toBe(true);
    expect(switchActiveLineageClass(p,'elementalist',pool).reused).toBe(true);
    const oldSave=createStarterProfile(pool);oldSave.exp=5;
    expect(canPickStartingJob(oldSave)).toBe(false);
  });
  it('allows one airborne strike per jump for every job in both combat engines with natural landing',()=>{
    for(const job of jobs){
      const dojo=new CombatSimulation(coreData,661);
      for(const arena of [false,true]){
        if(arena && job==='slayer_novice')continue;
        if(arena)dojo.switchClass(job as ClassId);
        const r=arena?dojo:run(job);
        r.step(input({jump:true}));
        idle(r,10);
        expect(r.player.z,job).toBeGreaterThan(0);
        const action=basicActions(job).air;
        const events=r.step(input({attack:true,right:true}));
        expect(events.some(e=>e.skillId===action.id && e.type==='skill_cast'),job).toBe(true);
        for(let tick=0;tick<55;tick++){
          const next=r.step(input({attack:true}));
          expect(next.some(e=>e.type==='skill_cast' && e.skillId===action.id),job).toBe(false);
        }
        expect(r.player.z,job+' '+arena+' '+r.player.state).toBe(0);
        if(!arena)expect((r as DungeonRunEngine).totalDamageDealt,job).toBeGreaterThan(0);
      }
    }
  });
  it('uses a three-hit slash at level eight and keeps the original action and cooldown when the class version unlocks',()=>{
    for(const job of jobs){
      const r=run(job,8),expected=groundAction(job,r.getAvailableSkills(),8,24)!;
      r.step(decodeInputMask(encodeInputMask(input({space:true}))));
      expect(r.player.activeSkill?.id,job).toBe(expected.id);
      const landed=new Set<number>();
      for(let i=0;i<55;i++)for(const e of r.step(input()))if(e.contact && e.hitIndex!==undefined)landed.add(e.hitIndex);
      expect(landed.size,job).toBe(expected.timeline.hits.length);
      if(JOB_LABELS_CN[job].lineage==='slayer')expect(landed.size,job).toBe(3);
    }
    const r=run('weapon_master',85);r.step(input({space:true}));
    expect(r.player.activeSkill?.id).toBe('wm_triple_slash');
    idle(r,68);r.step(input({quickSlots:{D:true}}));
    expect(r.player.activeSkill).toBeNull();
    expect(r.player.cooldowns.wm_triple_slash).toBeGreaterThan(0);
    const novice=run('slayer_novice',8);novice.step(input({quickSlots:{D:true}}));
    expect(novice.player.activeSkill?.timeline.hits).toHaveLength(3);
  });
  it('preserves commands, backstep and legacy inputs without borrowing locked skills',()=>{
    const r=run('weapon_master',25);
    r.step(input({right:true}));r.step(input());r.step(input({right:true}));r.step(input({space:true,right:true}));
    expect(r.player.activeSkill?.slotKey).toBe('Q');
    const low=run('weapon_master',7);low.step(input({space:true}));expect(low.player.activeSkill).toBeNull();
    low.step(input({down:true,jump:true,attack:true}));idle(low,6);
    expect(low.player.x).toBeLessThan(600);
    expect(low.player.facing).toBe(1);
    expect(low.player.backstep).toBe(1);
    const old=run('slayer_novice',15,23);
    old.step(input({space:true}));expect(old.player.activeSkill).toBeNull();
    expect(old.getAvailableSkills().find(s=>s.slotKey==='D')?.timeline.hits.length).toBe(2);
    old.step(input({jump:true}));idle(old,5);old.step(input({attack:true}));
    expect(old.player.activeSkill).toBeNull();
  });
});

describe('Material settlement · rule 24',()=>{
  const maps=m1Data.dungeons.filter(d=>d.region==='otherverse');
  it('quotes each stage at every difficulty and pays the locked amount exactly once after a reload',()=>{
    expect(maps.map(d=>d.clearMaterials?.interdimensionalFragments)).toEqual([30,30,32,35,38,45]);
    for(const dungeon of maps)for(const difficulty of Object.keys(DIFFICULTY_PARAMS) as DungeonDifficulty[])for(const solved of [false,true]){
      const sm=saves(),profile=createStarterProfile(pool,'weapon_master');profile.level=85;
      profile.materials.interdimensionalFragments=17;
      const r=new DungeonRunEngine({coreData,m1Data,dungeon,difficulty,profile,saveManager:sm,seed:9144,weaponRules:24});
      r.enterRoom('1_0','west');
      if(solved)for(const plate of r.activePuzzle!.def.switches){
        Object.assign(r.player,{x:plate.x,y:plate.y});
        r.step(input({space:true}));r.step(input());
        expect(r.player.activeSkill).toBeNull();
      }
      expect(r.puzzleSolvedBonus).toBe(solved);
      r.enterRoom('2_0','west');r.enemies.length=0;r.step(input());
      const expected=Math.round((dungeon.clearMaterials!.interdimensionalFragments!+(solved?12:0))*DIFFICULTY_PARAMS[difficulty].lootMult);
      const p=sm.loadProfile().data!;
      expect(p.materials.interdimensionalFragments).toBe(17);
      const pending=p.pendingSettlement!;
      expect(pending.interdimensionalFragmentsGain).toBe(expected);
      expect(sm.redeemPendingSettlement(p,false).redeemedNow).toBe(true);
      expect(p.materials.interdimensionalFragments).toBe(17+expected);
      expect(p.journey?.recent[0].fragments).toBe(expected);
      expect(sm.redeemPendingReward(p,pending.rewardId!,false).redeemedNow).toBe(false);
      expect(sm.loadProfile().data?.materials.interdimensionalFragments).toBe(17+expected);
    }
  });
  it('preserves old staged rewards and binds each declared currency to an actual payout',()=>{
    const d=m1Data.dungeonById;
    expect(clearMaterials(d.ov_bakal_castle,1,true,23).interdimensionalFragmentsGain).toBe(42);
    expect(clearMaterials(d.ov_bakal_castle,1,true,24).interdimensionalFragmentsGain).toBe(57);
    expect(clearMaterials(d.ta_reshpon_delezie,1,false,24).ancientMaterialGain).toBe(20);
    expect(clearMaterials(d.ancient_screaming_cavern,1,false,24).bossCatalystsGain).toBe(3);
    expect(clearMaterials(d.ps_grandine,1,false,24).hellInvitationsGain).toBe(60);
    expect(clearMaterials(d.anton_leg_pillar,1,false,24).antonSoulFragmentsGain).toBe(5);
    const hero=createStarterProfile(pool,'ranger');
    Object.assign(hero.materials,{gold:60000,interdimensionalFragments:90});
    expect(craftChronicleSet(hero,m1Data.chronicleById.ov9_seven_wounds).success).toBe(false);
    expect(hero.materials.interdimensionalFragments).toBe(90);
    expect(upgradeBuffSwapLevel(hero)).toMatchObject({success:true,purchasedLevel:1,effectiveLevel:1});
    expect(hero.materials).toMatchObject({gold:52000,interdimensionalFragments:75});
    for(let i=0;i<10;i++){
      const g=instantiateGear(pool[i%pool.length],`swap_full_${i}`);
      hero.inventory.push(g);
      toggleBuffSwapRegisteredGear(hero,g.uid);
    }
    expect(getBuffSwapSummary(hero)).toMatchObject({
      purchasedLevel:1,registeredCount:10,effectiveLevel:10,canPurchase:true,fragCost:20,goldCost:12000,
    });
    expect(upgradeBuffSwapLevel(hero)).toMatchObject({success:true,purchasedLevel:2,effectiveLevel:10});
    expect(hero.materials).toMatchObject({gold:40000,interdimensionalFragments:55});
  });
});
