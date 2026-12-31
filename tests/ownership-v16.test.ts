import {describe,it,expect} from 'vitest';
import {
  advanceSlayerJob, createAdditionalCharacterProfile, createDefaultAccountState,
  createStarterProfile, disassembleGear, DualSlotSaveManager, equipGearToExtendedSlot, equipReason,
  loadM1CampaignData, loadValidatedGameData, MemoryStorageAdapter,
  switchActiveLineageClass, unequipExtendedSlot, type ClassId, type PlayerCampaignProfile,
} from '@core/index';

const world=loadM1CampaignData();
const eligible=(p=createStarterProfile(world.gearPool))=>{
  p.level=18;
  p.clearedDungeons=['gf_shadow_thunderland'];
  return p;
};
const choose=(p:PlayerCampaignProfile,job:ClassId)=>switchActiveLineageClass(p,job,world.gearPool);
const pieces=(p:PlayerCampaignProfile)=>[...p.inventory,...Object.values(p.extendedEquipped??{})].filter(Boolean);

describe('v16 job changes and equipment ownership',()=>{
  it('offers all 71 jobs a legal first loadout without relabelling ineligible equipment',()=>{
    for(const job of Object.keys(loadValidatedGameData().classPacks) as ClassId[]){
      const p=eligible();
      expect(choose(p,job).switched).toBe(true);
      const held=p.equipped.weapon!;
      expect(held,job).toBeTruthy();
      expect(equipReason(p,held),job).toBe('');
      expect(held.levelReq).toBe(world.gearPool.find(g=>g.id===held.templateId)?.levelReq);
      expect(p.extendedEquipped!.weapon).toBe(held);
    }
  });

  it('does not replace a starter moved into the vault or to a second character',()=>{
    const p=eligible(),account=createDefaultAccountState(p),storage=new MemoryStorageAdapter();
    const sm=new DualSlotSaveManager(storage);
    const other=eligible(createAdditionalCharacterProfile(account,'乙',world.gearPool));
    choose(p,'elementalist');
    const wand=p.equipped.weapon!;
    wand.reinforceLevel=7;
    choose(p,'weapon_master');
    expect(sm.saveProfile(p).ok && sm.saveProfile(other).ok && sm.saveAccount(account).ok).toBe(true);
    expect(sm.depositGearToSharedVault(p,account,wand.uid).ok).toBe(true);
    const restored=new DualSlotSaveManager(storage).loadProfile(p.characterId).data!;
    expect(choose(restored,'elementalist').unarmed).toBe(true);
    expect(restored.extendedEquipped!.weapon).toBeNull();
    expect(restored.equipped.weapon).toBeNull();
    expect(sm.saveProfile(restored).ok).toBe(true);
    expect(sm.withdrawGearFromSharedVault(other,account,wand.uid).ok).toBe(true);
    expect(choose(other,'elementalist').reused).toBe(true);
    expect(other.equipped.weapon?.reinforceLevel).toBe(7);
    choose(restored,'weapon_master');
    choose(restored,'elementalist');
    expect([...pieces(restored),...pieces(other),...account.sharedVault].filter(g=>g?.uid===wand.uid)).toHaveLength(1);
    expect(choose(other,'weapon_master').switched).toBe(true);
    expect(sm.depositGearToSharedVault(other,account,wand.uid).ok).toBe(true);
    expect(sm.withdrawGearFromSharedVault(restored,account,wand.uid).ok).toBe(true);
    expect(equipGearToExtendedSlot(restored,wand.uid).success).toBe(true);
    expect(restored.equipped.weapon?.reinforceLevel).toBe(7);
  });

  it('cannot farm free dismantling resources by changing back to the same job',()=>{
    const p=eligible();
    choose(p,'elementalist');
    const uid=p.equipped.weapon!.uid;
    expect(unequipExtendedSlot(p,'weapon')).toBe(true);
    expect(disassembleGear(p,uid).success).toBe(true);
    const after=structuredClone(p.materials);
    for(let i=0;i<4;i++){
      choose(p,'weapon_master');
      expect(choose(p,'elementalist').unarmed).toBe(true);
      expect(disassembleGear(p,uid).success).toBe(false);
    }
    expect(p.materials).toEqual(after);
    expect(pieces(p).filter(g=>g?.uid===uid)).toHaveLength(0);
  });

  it('keeps the same job gift from two characters independently transferable',()=>{
    const a=eligible(),account=createDefaultAccountState(a);
    const b=eligible(createAdditionalCharacterProfile(account,'乙',world.gearPool));
    const gift=world.gearPool.find(g=>g.id==='m1_wpn_guis_frost_lightsabre')!;
    const sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    for(const hero of [a,b]){
      expect(advanceSlayerJob(hero,'weapon_master',gift)).toBe(true);
      expect(sm.depositGearToSharedVault(hero,account,hero.inventory.at(-1)!.uid).ok).toBe(true);
    }
    expect(account.sharedVault).toHaveLength(2);
    expect(new Set(account.sharedVault.map(g=>g.uid)).size).toBe(2);
  });
});
