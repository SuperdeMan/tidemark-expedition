import {describe,expect,it} from 'vitest';
import {ALL_SIXTEEN_GEAR_SLOTS,computeArmorMasterySummary,createStarterProfile,equipGearToExtendedSlot,
  DungeonRunEngine,createEmptyRawInput,loadValidatedGameData,
  gearSlot,instantiateGear,loadM1CampaignData,type ExtendedGearSlot} from '@core/index';
import {gearComparison,nativeArmorCount} from '@core/gearReview';
import {gearEffect} from '@core/weaponAttack';

const world=loadM1CampaignData();
const {gearPool}=world;
const fresh=()=>Object.assign(createStarterProfile(gearPool),{level:85,jobId:'weapon_master' as const});
const make=(id:string)=>instantiateGear(gearPool.find(g=>g.id===id)!,id);

describe('gear previews',()=>{
  it('matches reinforcement and the separate Elenoire damage line against the same target',()=>{
    const profile=fresh();
    profile.level=61;
    const blade=make('m2_epic_elenoire_50');
    blade.enchantCardId='card_mecha_tau_fire';
    const enhanced={...blade,uid:'enhanced',reinforceLevel:13};
    profile.equipped.weapon=profile.extendedEquipped!.weapon=blade;
    const {rows}=gearComparison(profile,enhanced,world);
    const phys=rows.find(row=>row.label==='物攻')!;
    expect(phys.delta).toBe(1309);
    expect(rows.find(row=>row.label==='魔攻')?.delta).toBe(1378);
    expect(rows.find(row=>row.label==='独立')?.delta).toBe(0);
    const forged=gearComparison(profile,{...enhanced,refineLevel:6},world);
    expect(forged.candidate!.indepAtk-forged.equipped!.indepAtk).toBe(828);
    expect(forged.candidate!.physAtk).toBe(phys.after);
    expect(gearEffect(blade)).toContain('30%');
    const coreData=loadValidatedGameData();
    const strike=(weapon:typeof blade)=>{
      const hero=structuredClone(profile);
      hero.equipped.weapon=hero.extendedEquipped!.weapon=weapon;
      const run=new DungeonRunEngine({coreData,m1Data:world,profile:hero,dungeon:world.dungeonById.lorien_1,
        difficulty:'normal',seed:80523});
      run.enemies.splice(1);
      Object.assign(run.enemies[0],{x:668,y:390,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
      Object.assign(run.player,{x:600,y:390,facing:1});
      for(let tick=0;tick<30 && !run.totalDamageDealt;tick++)run.step({...createEmptyRawInput(),attack:tick===0});
      const main=run.floatingNumbers.find(line=>line.kind==='crit'||line.kind==='yellow')!.value;
      const white=run.floatingNumbers.filter(line=>line.kind==='white');
      expect(white.map(line=>line.value)).toEqual([Math.floor(main*30/100)]);
      return main;
    };
    expect(strike(enhanced)/strike(blade)).toBeCloseTo(phys.after/phys.before,3);
  });

  it('predicts the actual replacement in every slot without moving items or changing resonance',()=>{
    const profile=fresh();
    const ids=['m3_epic_balmung_85','m3_epic_natural_guardian_85',
      ...gearPool.filter(g=>g.id.startsWith('trail_75_') || g.id.startsWith('honor_')).map(g=>g.id)];
    const seen=new Set<ExtendedGearSlot>();
    for (const id of [...ids,'m3_epic_dark_gothic_85','m2_epic_executioner_ring_55','m2_acc_halgi_bone_ring_40']) {
      const candidate=make(id);
      profile.inventory.push(candidate);
      const untouched=structuredClone(profile);
      const {slot,current}=gearComparison(profile,candidate,world);
      const matches=nativeArmorCount(profile,candidate);
      expect(profile).toEqual(untouched);
      const result=equipGearToExtendedSlot(profile,candidate.uid);
      expect(result).toEqual({success:true,slot});
      expect(profile.extendedEquipped?.[slot]?.uid).toBe(candidate.uid);
      if(current)expect(profile.inventory).toContainEqual(current);
      expect(computeArmorMasterySummary(profile).matchingCount).toBe(matches);
      seen.add(slot);
    }
    expect(seen).toEqual(new Set(ALL_SIXTEEN_GEAR_SLOTS));
  });

  it('uses the canonical necklace slot even with a misleading template name and a stale subslot',()=>{
    const profile=fresh();
    profile.extendedEquipped!.necklace=make('trail_75_necklace');
    profile.extendedEquipped!.ring=make('m2_acc_halgi_bone_ring_40');
    const item=make('m2_epic_executioner_ring_55');
    item.subSlot='ring';
    expect(gearSlot(item)).toBe('necklace');
    const {current,rows}=gearComparison(profile,item,world);
    expect(current?.uid).toBe('trail_75_necklace');
    expect(rows.find(r=>r.label==='暴击')).toMatchObject({percent:true,before:1,after:item.critPct,delta:item.critPct-1});
  });
});
