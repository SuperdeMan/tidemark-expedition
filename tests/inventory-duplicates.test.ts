import {describe,expect,it} from 'vitest';
import {createDefaultAccountState,createStarterProfile,DualSlotSaveManager,MemoryStorageAdapter,
  honorGear,instantiateGear,loadM1CampaignData,disassembleGear,type OwnedGearInstance} from '@core/index';
import {gearKind,groupGear,previewDisassembly,previewVaultDeposit,spareGear,type BatchSelection} from '@core/gearRecycle';

const {gearPool}=loadM1CampaignData();
const item=(uid:string,id='trail_45_ring')=>instantiateGear(gearPool.find(g=>g.id===id)!,uid);
const ids=(items:readonly OwnedGearInstance[])=>items.map(i=>i.uid);
const profile=()=>createStarterProfile(gearPool);
function scope(...keys:string[]):BatchSelection {
  return {scope:new Set(keys),min:'',max:'',kept:new Set(),grades:new Set(['rare']),duplicatesOnly:true};
}

describe('same gear, independent instances',()=>{
  it('distinguishes identically named templates, levels, base stats, rarity and converted armor',()=>{
    const a=item('a','m3_epic_natural_guardian_85');
    const b={...a,uid:'b',reinforceLevel:8,refineLevel:4,enchantCardId:'card_fire_binoche'};
    expect(gearKind(b)).toBe(gearKind(a));
    const variants:OwnedGearInstance[]=[a,b,{...a,uid:'c',templateId:'other'},
      {...a,uid:'d',levelReq:a.levelReq-1},{...a,uid:'e',rarity:'common'},
      {...a,uid:'f',physAtk:a.physAtk+1},{...a,uid:'g',armorMaterial:a.armorMaterial==='light'?'heavy':'light'}];
    expect(groupGear(variants).size).toBe(6);
  });
  it('keeps the oldest unmodified piece, protects investments, plans and swap references, and never counts worn gear as a backup',()=>{
    const p=profile();
    p.inventory=[item('first'),item('second'),item('third')];
    const target=scope(...ids(p.inventory));
    target.kept=new Set(['second']);
    const before=structuredClone(p);
    expect(previewDisassembly(p,target).selected.map(g=>g.uid)).toEqual(['third']);
    expect(previewDisassembly(p,scope('first')).selected).toEqual([]);
    expect(p).toEqual(before);
    p.inventory.push({...item('forge'),reinforceLevel:1},{...item('pity'),soulPityPct:1},
      {...item('refine'),refinePityPct:12},{...item('card'),enchantCardId:'card_fire_binoche'},item('swap'),item('plan'));
    p.buffSwapRegisteredUids=['swap'];
    p.equipmentPlans={elementalist:[{name:'防守',slots:{ring:{name:'戒指',uid:'plan'}}}]};
    const query=scope(...ids(p.inventory)), result=previewDisassembly(p,query);
    expect(result.protectedCount).toBe(6);
    expect(ids(result.selected)).toEqual(['first','second','third']);
    for(const g of result.selected)disassembleGear(p,g.uid);
    expect(ids(p.inventory)).toEqual(['forge','pity','refine','card','swap','plan']);
    p.inventory=[{...p.equipped.weapon!,uid:'one'}];
    expect(spareGear(p).size).toBe(0);
  });
  it('does not treat a repeated instance ID as independent spare equipment',()=>{
    const p=profile();
    p.inventory=[item('same'),item('same')];
    expect(spareGear(p).size).toBe(0);
    p.inventory.pop();
    expect(spareGear(p,[item('same')]).size).toBe(0);
  });
  it('preserves the last copy after an earlier preview or inventory change',()=>{
    const p=profile();
    p.inventory=[item('a'),item('b')];
    const target=scope('a','b');
    expect(ids(previewDisassembly(p,target).selected)).toEqual(['b']);
    p.inventory.shift();
    expect(previewDisassembly(p,target).selected).toEqual([]);
    p.inventory.push(item('c'));
    expect(previewDisassembly(p,target).selected).toEqual([]);
  });
  it('only counts the vault as a keeper after opt-in and never selects its contents or protected gear',()=>{
    const p=profile(),vault=[item('stored'),item('vault-boots','trail_45_shoes')];
    p.inventory=[item('one'),{...item('boots','trail_45_shoes'),refineLevel:2}];
    const target=scope('one','boots','stored');
    expect(previewDisassembly(p,target,vault).selected).toHaveLength(0);
    const optedIn={...target,countVault:true};
    expect(ids(previewDisassembly(p,optedIn,vault).selected)).toEqual(['one']);
    expect(previewDisassembly(p,optedIn,[]).selected).toHaveLength(0);
    expect(ids(vault)).toEqual(['stored','vault-boots']);
  });

  it('limits new deposits to the filtered scope, prefers a spare, and leaves the existing vault untouched',()=>{
    const p=profile(),vault=[item('stored'),item('already')];
    p.inventory=[item('ring'),item('old','trail_45_shoes'),item('new','trail_45_shoes'),
      {...item('invested','trail_75_bottom'),reinforceLevel:4},instantiateGear(honorGear[0],'honor'),
      item('hidden','trail_75_subEquip')];
    const snapshot=structuredClone({p,vault});
    const preview=previewVaultDeposit(p,vault,new Set(ids(p.inventory).slice(0,-1)));
    expect(ids(preview.visible)).toEqual(['new']);
    expect(preview).toMatchObject({storedCount:1,extraCount:1,protectedCount:2});
    expect({p,vault}).toEqual(snapshot);
  });
});

describe('vault collection writes',()=>{
  const setup=()=>{
    const disk=new MemoryStorageAdapter(),sm=new DualSlotSaveManager(disk);
    const p=profile(),a=createDefaultAccountState(p);
    p.inventory=[item('ring'),item('extra'),item('shoes','trail_45_shoes'),item('bottom','trail_75_bottom')];
    sm.saveAccount(a);sm.saveProfile(p);
    return {disk,sm,p,a};
  };
  it('rechecks ownership and collection on commit and permits deliberate manual duplicates only when opted out',async()=>{
    const {disk,sm,p,a}=setup();
    p.buffSwapRegisteredUids=['bottom'];
    const result=await sm.depositMissingGear(p,a,['ring','ring','extra','shoes','bottom','unknown']);
    expect(result).toMatchObject({deposited:2,skipped:4,remaining:0});
    const cold=new DualSlotSaveManager(disk);
    expect(ids(cold.loadAccount().data!.sharedVault)).toEqual(['ring','shoes']);
    expect(ids(cold.loadProfile().data!.inventory)).toEqual(['extra','bottom']);
    expect(sm.depositGearToSharedVault(p,a,'extra',true).ok).toBe(false);
    expect(sm.depositGearToSharedVault(p,a,'extra',false).ok).toBe(true);
    expect(ids(a.sharedVault)).toEqual(['ring','shoes','extra']);
  });
  it('stops at a rejected primary and leaves the rest in the bag',async()=>{
    const {disk,sm,p,a}=setup();
    let writes=0;
    disk.writeTextAtomic=(key,text)=>{
      if(key.startsWith('account_slot_')&&++writes===2)throw Error('no space');
      disk.store.set(key,text);
    };
    expect(await sm.depositMissingGear(p,a,['ring','shoes','bottom'])).toMatchObject({deposited:1,remaining:2,error:'no space'});
    const cold=new DualSlotSaveManager(disk);
    expect(ids(cold.loadProfile().data!.inventory)).toEqual(['extra','shoes','bottom']);
    expect(ids(cold.loadAccount().data!.sharedVault)).toEqual(['ring']);
  });
  it('recovers a failed character write without advancing to the next receipt',async()=>{
    const {disk,sm,p,a}=setup();
    disk.writeTextAtomic=(key,text)=>{
      if(key.startsWith('profile_slot_'))throw Error('disk full');
      disk.store.set(key,text);
    };
    const result=await sm.depositMissingGear(p,a,['ring','shoes','bottom']);
    expect(result).toMatchObject({deposited:1,remaining:2});
    expect(result.error).toBeTruthy();
    const cold=new DualSlotSaveManager(disk);
    expect(ids(cold.loadProfile().data!.inventory)).toEqual(['extra','shoes','bottom']);
    expect(ids(cold.loadAccount().data!.sharedVault)).toEqual(['ring']);
  });
});
