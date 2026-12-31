import { describe, expect, it } from 'vitest';
import { createStarterProfile, disassembleGear, honorGear, instantiateGear, loadM1CampaignData } from '@core/index';
import { previewDisassembly, type BatchSelection } from '@core/gearRecycle';

const {gearPool}=loadM1CampaignData();
const rare=(uid:string)=>instantiateGear(gearPool.find(item=>item.id==='trail_45_ring')!,uid);
const batch=(...ids:string[]):BatchSelection=>({
  scope:new Set(ids),grades:new Set(['rare']),min:'45',max:'45',kept:new Set(),
});

describe('filtered disassembly',()=>{
  it('counts each owned instance within the inclusive range and pays only for checked items',()=>{
    const profile=createStarterProfile(gearPool);
    profile.workshopLevels={disassembler:5,enchanter:1,alchemist:1,animator:1};
    profile.inventory=[rare('first'),rare('keep'),rare('hidden'),{...rare('other'),levelReq:46},
      instantiateGear(gearPool.find(item=>item.id==='m2_epic_elenoire_50')!,'epic')];
    const filter=batch('first','keep','other','epic','absent');
    filter.kept=new Set(['keep']);
    const original=structuredClone(profile);
    const preview=previewDisassembly(profile,filter);
    expect(preview.visible.map(item=>item.uid)).toEqual(['keep','first']);
    expect(preview.selected.map(item=>item.uid)).toEqual(['first']);
    expect(profile).toEqual(original);
    const mixed=previewDisassembly(profile,{...filter,max:'50',grades:new Set(['rare','epic'])});
    expect(mixed.selected.map(item=>item.uid)).toEqual(['first','other','epic']);
    for (const item of mixed.selected) disassembleGear(profile,item.uid);
    expect(profile.inventory.map(item=>item.uid)).toEqual(['keep','hidden']);
    for (const key of Object.keys(mixed.totals) as (keyof typeof mixed.totals)[]) {
      expect(profile.materials[key]-original.materials[key]).toBe(mixed.totals[key]);
    }
    expect(previewDisassembly(profile,filter).selected).toEqual([]);
  });

  it('keeps invested, registered and honor gear out of batches even when all their grades are selected',()=>{
    const profile=createStarterProfile(gearPool);
    profile.inventory=[
      {...rare('forge'),reinforceLevel:1},{...rare('refine'),refineLevel:2},{...rare('pity'),soulPityPct:5},
      {...rare('card'),enchantCardId:'card_mecha_tau_fire'},rare('swap'),instantiateGear(honorGear[0],'honor'),
    ];
    profile.buffSwapRegisteredUids=['swap'];
    const query=batch(...profile.inventory.map(item=>item.uid));
    const preview=previewDisassembly(profile,{...query,min:'',max:'',grades:new Set(['rare','unique'])});
    expect(preview.protectedCount).toBe(6);
    expect(preview.selected).toHaveLength(0);
    expect(previewDisassembly(profile,'honor').selected).toHaveLength(0);
    expect(previewDisassembly(profile,'card').selected.map(item=>item.uid)).toEqual(['card']);
  });

  it('does not broaden invalid, reversed or empty grade selections',()=>{
    const profile=createStarterProfile(gearPool);
    profile.inventory=[rare('ring')];
    for (const [min,max] of [['46','45'],['0','85'],['1','86'],['1.5','60']]) {
      expect(previewDisassembly(profile,{...batch('ring'),min,max})).toMatchObject({valid:false,selected:[]});
    }
    expect(previewDisassembly(profile,{...batch('ring'),grades:new Set()}).selected).toEqual([]);
  });
});
