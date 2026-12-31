import {describe,expect,it} from 'vitest';
import {weaponTracks} from '@core/gearInsights';
import {runWeaponTrial} from '@core/weaponTrial';
import {createStarterProfile,DungeonRunEngine,EPIC_UPGRADES,equipGearToExtendedSlot,instantiateGear,JOB_LABELS_CN,
  loadM1CampaignData,loadValidatedGameData,type PlayableJobId,type PlayerCampaignProfile} from '@core/index';
import {epicSets} from '@core/epicSets';

const world=loadM1CampaignData(),core=loadValidatedGameData();
const item=(id:string)=>instantiateGear(world.gearPool.find(g=>g.id===id)!,id);
const hero=(job:PlayableJobId)=>Object.assign(createStarterProfile(world.gearPool,job),{level:85,awakeningTier:3 as const});
function run(p:PlayerCampaignProfile,id:string,contract:'ice'|'off'='off',liberate=true){
  const iter=runWeaponTrial(core,world,p,item(id),'cycle',80523,liberate,0,contract);
  let next=iter.next();
  while(!next.done)next=iter.next();
  return next.value;
}

describe('weapon trial and comparison guidance',()=>{
  it('explains the live damage track, including converted voyage fixed and physical classes',()=>{
    for(const job of Object.keys(JOB_LABELS_CN) as PlayableJobId[]){
      const r=new DungeonRunEngine({coreData:core,m1Data:world,profile:hero(job),
        dungeon:world.dungeonById.lorien_1,difficulty:'normal',seed:80523});
      const live=new Set(r.getAvailableSkills().flatMap(s=>s.timeline.hits.map(h=>h.damageMode.endsWith('_fixed')?'indepAtk':
        h.damageMode==='physical_percent'?'physAtk':'magAtk')));
      const tracks=weaponTracks(job,core,world);
      for(const stat of live)expect(tracks.map(t=>t.key),job).toContain(stat);
      expect(tracks.flatMap(t=>t.examples).length).toBeGreaterThan(0);
    }
    expect(weaponTracks('tide_lyre',core,world)[0].key).toBe('indepAtk');
    expect(weaponTracks('breakwater',core,world)[0].key).toBe('physAtk');
    expect(weaponTracks('night_pike',core,world)[0].key).toBe('magAtk');
  },20_000);
  it('actually charges raid energy, unlocks Triumph at the start, and can stop mid-trial without a save change',()=>{
    const p=hero('ranger');
    p.crystalContractMode='fire';
    const old=structuredClone(p);
    const normal=run(p,'m4_savior_revolver_85','off',false);
    const active=run(p,'m4_savior_revolver_85');
    const top=run(p,'m4_shengyao_revolver_85');
    expect(normal.charge).toBe(-1);
    expect(active.charge).toBeGreaterThan(0);
    expect(active.fullHits).toBeGreaterThan(0);
    expect(top.charge).toBe(0);
    expect(active.value).toBeGreaterThan(normal.value);
    expect(top.value).toBeGreaterThan(active.value);
    const partial=runWeaponTrial(core,world,p,item('wish_85_2_revolver'),'sustain',131241);
    expect(partial.next().done).toBe(false);
    expect(p).toEqual(old);
  },20_000);
  it('shows how matching a crystal to an elemental set can reverse an apparently bad replacement',()=>{
    const p=hero('ranger');
    for(const id of epicSets.find(s=>s.key==='frost')!.ids){
      p.inventory.push(item(id));expect(equipGearToExtendedSlot(p,id).success).toBe(true);
    }
    p.materials.coloredCubes=0;
    const r=EPIC_UPGRADES.find(row=>row.type==='revolver')!;
    const origin='wish_50_3_revolver';
    const prior=structuredClone(p);
    const before=run(p,origin),after=run(p,r.targetTemplateId),matched=run(p,r.targetTemplateId,'ice');
    expect(after.value).toBeLessThan(before.value);
    expect(matched.value).toBeGreaterThan(before.value);
    expect(p).toEqual(prior);
  },20_000);
});
