import {describe, expect, it} from 'vitest';
import {
  ALCHEMY_RECIPES, alchemyRecipe, craftAlchemyPotion, createAdditionalCharacterProfile,
  createDefaultAccountState, createStarterProfile, disassembleGear, disassemblyYield,
  DualSlotSaveManager, instantiateGear, loadM1CampaignData, MemoryStorageAdapter, readWorkshop,
  type AlchemyPotionKind, type PlayerCampaignProfile,
} from '@core/index';
import {previewDisassembly} from '@core/gearRecycle';
import {TauriAuthoritativeStorageAdapter} from '@platform/storageAdapters';

const world = loadM1CampaignData();
function hero() {
  const p = createStarterProfile(world.gearPool);
  Object.assign(p.materials, {gold:1_000_000, colorlessCubes:5000});
  return p;
}
class FaultDisk extends MemoryStorageAdapter {
  fail = '';
  override writeTextAtomic(key:string, value:string) {
    if (this.fail && key.startsWith(this.fail)) throw Error('ENOSPC');
    super.writeTextAtomic(key,value);
  }
}
function fixture() {
  const disk = new FaultDisk(), sm = new DualSlotSaveManager(disk);
  const p = hero(), a = createDefaultAccountState(p);
  sm.saveAccount(a); sm.saveProfile(p);
  return {disk, sm, p, a};
}
function balance(p:PlayerCampaignProfile) {
  return [p.materials.gold,p.materials.colorlessCubes,p.workshopLevels?.disassembler,p.workshopRevision ?? 0];
}

describe('V17 account workshop receipts',()=>{
  it('leaves both slots and live balances untouched if the account rejects payment',()=>{
    const {disk,sm,p,a} = fixture();
    const before = new Map(disk.store);
    disk.fail = 'account_slot_';
    expect(sm.upgradeWorkshop(p,a,'disassembler',1).ok).toBe(false);
    expect(disk.store).toEqual(before);
    expect(a.workshopLevels.disassembler).toBe(1);
    expect(p.materials.gold).toBe(1_000_000);
    expect(balance(sm.loadProfile().data!)).toEqual([1_000_000,5000,1,0]);
    disk.fail = '';
    expect(sm.upgradeWorkshop(p,a,'disassembler',1).ok).toBe(true);
    expect(sm.upgradeWorkshop(p,a,'disassembler',1).ok).toBe(false);
    expect(balance(sm.loadProfile().data!)).toEqual([988000,4985,2,1]);
  });
  it('repairs a missing mirror before superseding it, even when the next mirror also fails',()=>{
    const {disk,sm,p,a} = fixture();
    disk.fail='profile_slot_';
    expect(sm.upgradeWorkshop(p,a,'disassembler',1).warning).toBeTruthy();
    const restart=new DualSlotSaveManager(disk);
    const role=restart.loadProfile().data!, owner=restart.loadAccount().data!;
    expect(balance(role)).toEqual([988000,4985,2,1]);
    expect(restart.upgradeWorkshop(role,owner,'disassembler',2).ok).toBe(false);
    expect(balance(restart.loadProfile().data!)).toEqual([988000,4985,2,1]);
    disk.fail='profile_slot_B'; // A repairs revision 1, B is the second purchase.
    expect(restart.upgradeWorkshop(role,owner,'disassembler',2).warning).toBeTruthy();
    const final = new DualSlotSaveManager(disk);
    expect(balance(final.loadProfile().data!)).toEqual([964000,4955,3,2]);
    disk.fail=''; final.saveProfile(final.loadProfile().data!);
    expect(balance(final.loadProfile().data!)).toEqual([964000,4955,3,2]);
  });
  it('projects legacy levels across characters and charges only the active payer',()=>{
    const {sm,a,p} = fixture();
    a.workshopLevels=readWorkshop({disassembler:10, alchemist:10, enchanter:10, animator:10});
    sm.saveAccount(a);
    const payer=sm.loadProfile().data!;
    expect(payer.workshopLevels).toEqual(a.workshopLevels);
    for(const branch of ['enchanter','alchemist','animator'] as const)
      expect(sm.upgradeWorkshop(payer,a,branch,10).ok).toBe(false);
    expect(sm.upgradeWorkshop(payer,a,'disassembler',10).ok).toBe(true);
    expect(sm.upgradeWorkshop(payer,a,'disassembler',11).ok).toBe(false);
    const alt=createAdditionalCharacterProfile(a,'B',world.gearPool);
    expect(alt.workshopLevels).toEqual(a.workshopLevels);
    alt.workshopLevels=readWorkshop();
    sm.saveProfile(alt); sm.saveAccount(a);
    expect(sm.upgradeWorkshop(payer,a,'disassembler',10).ok).toBe(false);
    expect(balance(sm.loadProfile(p.characterId).data!)).toEqual([880000,4850,11,1]);
    expect(balance(sm.loadProfile(alt.characterId).data!)).toEqual([3500,120,11,0]);
  });
  it('blocks queued double purchases and never announces a failed native primary',async()=>{
    let failure='',success=0;
    const {disk}=fixture();
    const a=new TauriAuthoritativeStorageAdapter({invoke:async(cmd,args)=>{
      if(cmd==='list_save_keys')return [...disk.store.keys()];
      const key=String(args!.key);
      if(cmd==='read_save_key')return disk.readText(key);
      if(failure && key.startsWith(failure))throw Error('ENOSPC');
      disk.writeTextAtomic(key,String(args!.content)); return true;
    }});
    await a.hydrateFromNativeDisk();
    const sm=new DualSlotSaveManager(a), p=sm.loadProfile().data!, owner=sm.loadAccount().data!;
    failure='account_slot_';
    expect(sm.upgradeWorkshop(p,owner,'disassembler',1).pending).toBe(true);
    sm.afterCommit(()=>success++);
    await expect(a.flushNativeWrites()).rejects.toThrow('ENOSPC');
    expect(success).toBe(0);
    expect(sm.upgradeWorkshop(p,owner,'disassembler',2).ok).toBe(false);
    expect(balance(sm.loadProfile().data!)).toEqual([1000000,5000,1,0]);
    failure='profile_slot_'; a.retry();
    await expect(a.flushNativeWrites()).rejects.toThrow('ENOSPC');
    expect(balance(new DualSlotSaveManager(disk).loadProfile().data!)).toEqual([988000,4985,2,1]);
    expect(success).toBe(0);
    failure=''; a.retry(); await a.flushNativeWrites();
    expect(success).toBe(1);
    expect(balance(sm.loadProfile().data!)).toEqual([988000,4985,2,1]);
  });
  it('blocks window shutdown while a workshop upgrade write is failed and commits once on retry', async () => {
    const {p:initial,a:ownerInit,sm:seedSm,disk}=fixture();
    initial.materials.gold=1000000; initial.materials.colorlessCubes=5000;
    seedSm.saveProfile(initial); seedSm.saveAccount(ownerInit);
    let failAccount=true;
    const adapter=new TauriAuthoritativeStorageAdapter({invoke:async(cmd,args)=>{
      if(cmd==='list_save_keys')return disk.listKeys();
      if(cmd==='read_save_key')return disk.readText(String(args!.key));
      const key=String(args!.key);
      if(failAccount && key.startsWith('account_slot_'))throw Error('ENOSPC');
      disk.writeTextAtomic(key,String(args!.content));
      return true;
    }});
    await adapter.hydrateFromNativeDisk();
    const sm=new DualSlotSaveManager(adapter), p=sm.loadProfile().data!, owner=sm.loadAccount().data!;
    const {CloseCoordinator}=await import('../src/platform/closeCoordinator');
    const confirmed:number[]=[];
    const coord=new CloseCoordinator({
      isNative:true,
      notifyReady:async()=>null,
      confirmClose:async(id)=>{confirmed.push(id);return true;},
      onCloseRequested:()=>()=>undefined,
    },{
      hasPendingWrites:()=>adapter.hasPendingWrites(),
      getLastError:()=>adapter.lastNativeError,
      flush:()=>adapter.flushNativeWrites(),
      retry:()=>adapter.retry(),
    });
    adapter.onChange=()=>coord.notifyStorageChange();
    expect(sm.upgradeWorkshop(p,owner,'disassembler',1).pending).toBe(true);
    await coord.requestClose(1);
    expect(coord.getSnapshot().phase).toBe('failed');
    expect(confirmed).toEqual([]);
    failAccount=false;
    await coord.retry();
    expect(coord.getSnapshot().phase).toBe('confirmed');
    expect(confirmed).toEqual([1]);
    expect(balance(new DualSlotSaveManager(disk).loadProfile().data!)).toEqual([988000,4985,2,1]);
    coord.dispose();
  });
  it('rejects stale or insufficient currency and still commits if only backups fail',()=>{
    const {p,a,sm,disk}=fixture();
    p.materials.gold++;
    expect(sm.upgradeWorkshop(p,a,'animator',1).ok).toBe(false);
    p.materials.colorlessCubes=14; sm.saveProfile(p);
    expect(sm.upgradeWorkshop(p,a,'animator',1).ok).toBe(false);
    p.materials.colorlessCubes=15; p.materials.gold=12000; sm.saveProfile(p);
    disk.fail='account_backup_';
    const result=sm.upgradeWorkshop(p,a,'animator',1);
    expect(result.ok && result.warning).toBeTruthy();
    expect(sm.loadProfile().data!.materials).toMatchObject({gold:0,colorlessCubes:0});
    expect(sm.loadAccount().data!.workshopLevels.animator).toBe(2);
  });
});

describe('V17 actual workshop yield',()=>{
  it('pays exactly the single and batch previews across quality tiers',()=>{
    const p=hero();
    p.workshopLevels=readWorkshop({disassembler:11});
    const items=['common','uncommon','rare','unique','epic'].map(q=>
      instantiateGear(world.gearPool.find(g=>g.rarity===q && g.slot==='weapon')!,q));
    p.inventory=items.slice();
    for(const g of items){
      const base=disassemblyYield(g);
      expect(previewDisassembly(p,g.uid).totals).toEqual({...base,colorlessCubes:base.colorlessCubes+20,furnaceCoals:base.furnaceCoals+10});
    }
    const batch=previewDisassembly(p,{scope:new Set(items.map(i=>i.uid)),grades:new Set(items.map(i=>i.rarity)),min:'',max:'',kept:new Set()});
    const before={...p.materials};
    for(const item of batch.selected)expect(disassembleGear(p,item.uid).success).toBe(true);
    expect(p.inventory).toHaveLength(0);
    for(const key of Object.keys(batch.totals) as (keyof typeof batch.totals)[])
      expect(p.materials[key]-before[key]).toBe(batch.totals[key]);
  });
  it('discounts all five recipes without changing batch size, cube price or allowing overdrafts',()=>{
    const p=hero(); p.workshopLevels=readWorkshop({alchemist:10});
    for(const key of Object.keys(ALCHEMY_RECIPES) as AlchemyPotionKind[]){
      const base=ALCHEMY_RECIPES[key], rec=alchemyRecipe(key,p.workshopLevels);
      const old=p.consumables[key]??0;
      expect(rec.goldCost).toBe(Math.round(base.goldCost*55/100));
      p.materials.gold=rec.goldCost-1; p.materials.colorlessCubes=base.cubeCost;
      expect(craftAlchemyPotion(p,key).success).toBe(false);
      p.materials.gold++;
      expect(craftAlchemyPotion(p,key).success).toBe(true);
      expect(p.consumables[key]).toBe(old+base.batch);
      expect(p.materials).toMatchObject({gold:0,colorlessCubes:0});
    }
  });
});
