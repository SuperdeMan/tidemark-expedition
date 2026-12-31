import { describe, expect, it } from 'vitest';
import {
  createAdditionalCharacterProfile, createDefaultAccountState, createStarterProfile, createAntonRaidSession,
  buildDeathTowerFloorDungeon, buildIllusionTowerFloorDungeon, buildDespairTowerFloorDungeon,
  buildTrueAwakeningTrialDungeon, buildArenaMatchDungeon, canStartRaid,
  loadM1CampaignData, loadValidatedGameData, instantiateGear, DungeonRunEngine,
  DualSlotSaveManager, MemoryStorageAdapter, createEmptyRawInput, verifyArenaReplayDeterminism,
  type ClassId, type PlayerCampaignProfile,
} from '@core/index';
import { TauriAuthoritativeStorageAdapter } from '@platform/storageAdapters';

const coreData = loadValidatedGameData(), m1Data = loadM1CampaignData();
const starter = (jobId: ClassId = 'elementalist') =>
  Object.assign(createStarterProfile(m1Data.gearPool), {level:85,jobId,awakeningTier:2 as const});
const storage = () => new DualSlotSaveManager(new MemoryStorageAdapter());
type Params = ConstructorParameters<typeof DungeonRunEngine>[0];
const run = (profile:PlayerCampaignProfile,saveManager:DualSlotSaveManager,params:Partial<Params> = {}) =>
  new DungeonRunEngine({coreData,m1Data,profile,saveManager,
    dungeon:m1Data.dungeonById.lorien_1,difficulty:'normal',seed:80523,...params});
function win(r:DungeonRunEngine) {
  if (r.getCurrentRoomDef().type !== 'boss') r.enterRoom(r.dungeon.rooms.find(room => room.type === 'boss')!.coord,'west');
  r.enemies.length = 0;
  r.step(createEmptyRawInput());
}

describe('v15 character and run ownership', () => {
  it('keeps A and B independently resumable and cannot recreate gear from a pickup history after transfer',() => {
    const sm=storage(), a=starter(), account=createDefaultAccountState(a);
    const engine=run(a,sm);
    const item=instantiateGear(m1Data.gearPool[0],'one-uid');
    a.inventory.push(item);
    engine.collectedGear.push(item);
    engine.enterRoom('1_0','west');
    const snap=sm.loadRoomCheckpoint(a.characterId).data!;
    const b=createAdditionalCharacterProfile(account,'B',m1Data.gearPool);
    sm.saveAccount(account);
    expect(sm.loadRoomCheckpoint(b.characterId).data).toBeNull();
    expect(()=>run(b,sm,{resumeSnapshot:snap})).toThrow(/角色/);
    run(b,sm);
    expect(sm.depositGearToSharedVault(a,account,item.uid).ok).toBe(true);
    expect(sm.withdrawGearFromSharedVault(b,account,item.uid).ok).toBe(true);
    expect(sm.clearRoomCheckpoint(b).ok).toBe(true);
    const cold = new DualSlotSaveManager(sm.getStorage());
    const a2=cold.loadProfile(a.characterId).data!;
    expect(cold.loadRoomCheckpoint(b.characterId).data).toBeNull();
    expect(cold.loadRoomCheckpoint(a.characterId).data?.runId).toBe(engine.runId);
    expect(run(a2,cold,{resumeSnapshot:snap}).profile.inventory.some(g=>g.uid===item.uid)).toBe(false);
    expect(cold.loadProfile(b.characterId).data!.inventory.filter(g=>g.uid===item.uid)).toHaveLength(1);
    expect(cold.loadAccount().data!.sharedVault).toHaveLength(0);
  });

  it('will not reclaim a completed, replaced or abandoned run from a stale snapshot', () => {
    const sm=storage(), p=starter();
    run(p,sm);
    const old=sm.loadRoomCheckpoint().data!;
    const next=run(p,sm);
    expect(sm.clearRoomCheckpoint(p,old.runId).ok).toBe(false);
    expect(()=>run(p,sm,{resumeSnapshot:old})).toThrow();
    const current=sm.loadRoomCheckpoint().data!;
    expect(current.runId).toBe(next.runId);
    sm.clearRoomCheckpoint(p,current.runId);
    expect(()=>run(p,sm,{resumeSnapshot:current})).toThrow();
  });

  it('does not guess the owner of a legacy checkpoint with a multi-character roster',()=>{
    const sm=storage(), p=starter(), account=createDefaultAccountState(p);
    const old=run(p,storage()).buildRoomSnapshot();
    delete old.characterId;
    sm.saveRoomCheckpoint(old);
    expect(sm.loadRoomCheckpoint().data?.runId).toBe(old.runId);
    const b=createAdditionalCharacterProfile(account,'B',m1Data.gearPool);
    sm.saveAccount(account);
    for(const id of [p.characterId,b.characterId]) expect(sm.loadRoomCheckpoint(id).data).toBeNull();
  });

  it.each([
    {dungeon:buildTrueAwakeningTrialDungeon('elementalist'),isTrueAwakeningTrial:true},
    {dungeon:buildArenaMatchDungeon(1),isArenaMatch:true,arenaTier:1},
    {dungeon:buildIllusionTowerFloorDungeon(1),isIllusionTower:true,illusionFloor:1},
    {dungeon:buildDespairTowerFloorDungeon(100),isDespairTower:true,despairFloor:100},
    {dungeon:buildDeathTowerFloorDungeon(1),isDeathTower:true,towerFloor:1},
  ])('closes $dungeon.id and pays once, including a failed first write',params=>{
    const disk=new MemoryStorageAdapter(), sm=new DualSlotSaveManager(disk), p=starter();
    const r=run(p,sm,params), snap=sm.loadRoomCheckpoint().data!;
    const gold=p.materials.gold;
    disk.simulateDiskFull=true;
    win(r);
    expect(r.status).toBe('settlement_persist_failed');
    expect(p.materials.gold).toBe(gold);
    expect(sm.loadRoomCheckpoint().data?.runId).toBe(r.runId);
    disk.simulateDiskFull=false;
    expect(r.retryPersistSettlement()).toBe(true);
    expect(r.retryPersistSettlement()).toBe(false);
    expect(r.status).toBe('cleared');
    expect(p.materials.gold).toBeGreaterThan(gold);
    expect(sm.loadRoomCheckpoint().data).toBeNull();
    const saved=sm.loadProfile().data!;
    expect(saved.redeemedRunIds.filter(id=>id===r.runId)).toHaveLength(1);
    expect(()=>run(saved,sm,{...params,resumeSnapshot:snap})).toThrow();
    if(params.dungeon.id==='despair_tower_f100') expect(saved.epic85WeaponSelectorBoxes).toBe(1);
  });

  it('cannot advance a raid from ordinary stages, a previous session or a failed redemption',()=>{
    const p=starter(), sm=storage();
    expect(canStartRaid(p)).toBe(false);
    p.clearedDungeons.push('ps_grandine');
    expect(canStartRaid(p)).toBe(true);
    // Use an unmodified timer here. The default squad now includes a time-saving scout.
    p.explorerGarrisonSquad=[];
    p.activeAntonRaid=createAntonRaidSession(p);
    p.activeAntonRaid.activeZoneId='anton_black_smoke';
    const dungeon=m1Data.dungeonById.anton_black_smoke;
    run(p,sm,{dungeon,isAntonRaid:true});
    for (const d of [m1Data.dungeonById.lorien_1,dungeon]) {
      const stage=run(p,sm,{dungeon:d});
      expect(stage.isAntonRaid).toBe(false);
      win(stage);
      expect(sm.redeemPendingSettlement(p,false).redeemedNow).toBe(true);
      expect(p.activeAntonRaid.smokeClears).toBe(0);
      expect(p.activeAntonRaid.remainingSec).toBe(1200);
    }
    const stale=run(p,sm,{dungeon,isAntonRaid:true});
    win(stale);
    p.activeAntonRaid={...createAntonRaidSession(p),raidId:'new',activeZoneId:'anton_black_smoke'};
    sm.redeemPendingSettlement(p,false);
    expect(p.activeAntonRaid.smokeClears).toBe(0);
    const valid=run(p,sm,{dungeon,isAntonRaid:true});
    valid.tick=120;
    win(valid);
    const disk=sm.getStorage() as MemoryStorageAdapter;
    disk.simulateDiskFull=true;
    expect(sm.redeemPendingSettlement(p,false).redeemedNow).toBe(false);
    expect(p.activeAntonRaid.smokeClears).toBe(0);
    disk.simulateDiskFull=false;
    const cold=new DualSlotSaveManager(disk);
    const restored=cold.loadProfile().data!;
    expect(cold.redeemPendingSettlement(restored,false).redeemedNow).toBe(true);
    expect(cold.redeemPendingSettlement(restored,false).redeemedNow).toBe(false);
    expect(cold.loadProfile().data?.activeAntonRaid).toMatchObject({smokeClears:1,remainingSec:1197,activeRunId:null,activeZoneId:null});
  });

  it('keeps an unrelated open gate when collecting an older outstanding flip',()=>{
    const sm=storage(), p=starter();
    win(run(p,sm));
    const next=run(p,sm);
    expect(sm.redeemPendingSettlement(p,false).redeemedNow).toBe(true);
    expect(sm.loadRoomCheckpoint().data?.runId).toBe(next.runId);
  });
});

describe('v15 gate consistency', () => {
  it('saves ground loot, fairy and cleared-room mark together and retries the same gate after ENOSPC',()=>{
    const disk=new MemoryStorageAdapter(), sm=new DualSlotSaveManager(disk), p=starter();
    const r=run(p,sm), gold=p.materials.gold;
    const item=instantiateGear(m1Data.gearPool[0],'floor');
    r.groundLoot.push({id:1,x:1100,y:460,kind:'gear',gear:item,label:'pickup',rarity:'common',createdTick:0},
      {id:2,x:1100,y:460,kind:'gold',goldAmount:85,label:'gold',rarity:'common',createdTick:0});
    disk.simulateDiskFull=true;
    r.enemies.length=0;
    r.step(createEmptyRawInput());
    expect(r.status).toBe('settlement_persist_failed');
    expect(sm.loadProfile().data?.materials.gold).toBe(gold);
    disk.simulateDiskFull=false;
    expect(r.retryPersistSettlement()).toBe(true);
    const saved=sm.loadProfile().data!;
    expect(saved.materials.gold).toBe(gold+85);
    expect(saved.inventory.filter(g=>g.uid==='floor')).toHaveLength(1);
    const again=run(saved,sm,{resumeSnapshot:saved.activeRun});
    expect(again.groundLoot).toHaveLength(0);
    expect(again.enemies).toHaveLength(0);
    expect(again.clearedRoomCoords.has('0_0')).toBe(true);
  });

  it('preserves all buff fields, potions, gate side, elapsed time and puzzle rewards',()=>{
    const sm=storage(), p=starter('striker'), dungeon=m1Data.dungeonById.ov_goblin_kingdom;
    const r=run(p,sm,{dungeon});
    r.step({...createEmptyRawInput(),quickSlots:{G:true}});
    r.mindStimulantTicks=71;
    r.superArmorPotionTicks=29;
    r.puzzleSolvedBonus=true;
    r.enterRoom(dungeon.rooms.at(-1)!.coord,'east');
    expect(r.player.buffs.find(b=>b.id==='buff_power_fist')?.strBonus).toBe(320);
    const restored=run(sm.loadProfile().data!,sm,{dungeon,resumeSnapshot:sm.loadRoomCheckpoint().data});
    expect(restored.player.buffs).toEqual(r.player.buffs);
    expect(restored.player.x).toBe(r.player.x);
    expect(restored.tick).toBe(r.tick);
    expect(restored.mindStimulantTicks).toBe(71);
    expect(restored.superArmorPotionTicks).toBe(29);
    win(restored);
    expect(restored.clearSettlement?.interdimensionalFragmentsGain).toBe(42);
  });

  it('initializes automatic forms before the first gate write',()=>{
    const p=starter('nen_master'), sm=storage();
    const r=run(p,sm);
    expect(r.player.buffs.some(b=>b.id==='form:tiger')).toBe(true);
    const cold=run(sm.loadProfile().data!,sm,{resumeSnapshot:sm.loadRoomCheckpoint().data});
    expect(cold.player.buffs).toEqual(r.player.buffs);
  });

  it('preserves the arena seed and full input tape, disables outside aid and spends no vitality',()=>{
    const p=starter(), sm=storage(), dungeon=buildArenaMatchDungeon(1);
    const r=run(p,sm,{dungeon,isArenaMatch:true,seed:81400});
    const potion=p.consumables.warlordPotion;
    r.useConsumable(2);
    expect(p.consumables.warlordPotion).toBe(potion);
    expect(p.vitality).toBe(156);
    const resumed=run(sm.loadProfile().data!,sm,{dungeon,resumeSnapshot:sm.loadRoomCheckpoint().data,seed:999});
    expect(resumed.runSeed).toBe(81400);
    expect(resumed.computeArenaStateHash()).toBe(r.computeArenaStateHash());
    // Avoid artificially killing the opponent for this check. Let the actual planner replay the frames.
    for (let tick=0;tick<2800 && resumed.status==='playing';tick++) {
      const input=createEmptyRawInput(),enemy=resumed.enemies[0],hero=resumed.player;
      input.left=hero.x>enemy.x+60; input.right=hero.x<enemy.x-60;
      input.up=hero.y>enemy.y+12; input.down=hero.y<enemy.y-12;
      if(tick%5===0)input.quickSlots[['A','S','D','R','E','H','T'][Math.floor(tick/5)%7]]=true;
      input.attack=tick%5===1;
      resumed.step(input);
    }
    expect(resumed.status).toBe('cleared');
    expect(verifyArenaReplayDeterminism(coreData,resumed.arenaLastReplay!,m1Data).matchesLiveMatch).toBe(true);
  });
});

describe('v15 storage faults',()=>{
  it('fails closed when native files cannot be enumerated or read',async()=>{
    for (const listFails of [true,false]) {
      const calls:string[]=[];
      const a=new TauriAuthoritativeStorageAdapter({invoke:async cmd=>{
        calls.push(cmd);
        if (!listFails && cmd==='list_save_keys') return ['profile_slot_A'];
        throw Error('EACCES');
      }});
      await expect(a.hydrateFromNativeDisk()).rejects.toThrow('EACCES');
      expect(a.hydrated).toBe(false);
      expect(calls).not.toContain('atomic_save_key');
    }
  });

  it('holds the commit notification until the exact failed IPC primary has been retried',async()=>{
    let full=true, committed=0;
    const disk=new Map<string,string>();
    const a=new TauriAuthoritativeStorageAdapter({invoke:async (cmd,args)=>{
      if (cmd==='list_save_keys') return [];
      if (full) throw Error('ENOSPC');
      disk.set(String(args!.key),String(args!.content));
      return true;
    }});
    await a.hydrateFromNativeDisk();
    const sm=new DualSlotSaveManager(a);
    expect(sm.saveProfile(starter()).pending).toBe(true);
    sm.afterCommit(()=>committed++);
    await expect(a.flushNativeWrites()).rejects.toThrow('ENOSPC');
    expect(sm.loadProfile().data).toBeNull();
    expect(committed).toBe(0);
    expect(sm.saving).toBe(true);
    full=false; a.retry();
    await a.flushNativeWrites();
    expect(disk.size).toBe(2);
    expect(committed).toBe(1);
    expect(sm.loadProfile().data?.level).toBe(85);
    expect(a.lastNativeError).toBeNull();
  });

  it('drains follow-up writes queued inside afterCommit when flushNativeWrites is awaited', async () => {
    const disk = new Map<string, string>();
    const a = new TauriAuthoritativeStorageAdapter({
      invoke: async (cmd, args) => {
        if (cmd === 'list_save_keys') return [];
        disk.set(String(args!.key), String(args!.content));
        return true;
      },
    });
    await a.hydrateFromNativeDisk();
    const sm = new DualSlotSaveManager(a);
    const p = starter();
    const acct = createDefaultAccountState(p);
    sm.saveProfile(p);
    sm.afterCommit(() => {
      sm.saveAccount(acct);
    });
    await a.flushNativeWrites();
    expect(a.hasPendingWrites()).toBe(false);
    expect([...disk.keys()].some((k) => k.startsWith('account_slot_'))).toBe(true);
  });

  it('reports only backup degradation after primary success',()=>{
    const disk=new MemoryStorageAdapter(), sm=new DualSlotSaveManager(disk);
    disk.writeTextAtomic=(key,text)=>{
      if(key.includes('_backup_')) throw Error('backup failed');
      disk.store.set(key,text);
    };
    const result=sm.saveProfile(starter());
    expect(result.ok).toBe(true);
    expect(result.warning).toContain('backup failed');
    expect(new DualSlotSaveManager(disk).loadProfile().data?.level).toBe(85);
  });

  it('recovers either side of a vault transfer without minting it again on subsequent load',()=>{
    const disk=new MemoryStorageAdapter(), sm=new DualSlotSaveManager(disk);
    const a=starter('weapon_master'), account=createDefaultAccountState(a);
    const gear=instantiateGear(m1Data.gearPool[0],'unique-vault');
    a.inventory.push(gear);
    sm.saveProfile(a);
    const b=createAdditionalCharacterProfile(account,'B',m1Data.gearPool);
    sm.saveProfile(b); sm.saveAccount(account);
    disk.writeTextAtomic=(key,text)=>{
      if (key.startsWith('profile')) throw Error('power loss after account commit');
      disk.store.set(key,text);
    };
    expect(sm.depositGearToSharedVault(a,account,gear.uid).warning).toBeTruthy();
    const cold=new DualSlotSaveManager(disk);
    expect(cold.loadProfile(a.characterId).data?.inventory).toHaveLength(0);
    expect(cold.loadAccount().data?.sharedVault).toHaveLength(1);
    expect(cold.withdrawGearFromSharedVault(b,cold.loadAccount().data!,gear.uid).warning).toBeTruthy();
    const next=new DualSlotSaveManager(disk);
    expect(next.loadProfile(a.characterId).data?.inventory).toHaveLength(0);
    expect(next.loadAccount().data?.sharedVault).toHaveLength(0);
    const to=next.loadProfile(b.characterId).data!;
    expect(to.inventory.filter(i=>i.uid===gear.uid)).toHaveLength(1);
    disk.writeTextAtomic=(key,text)=>disk.store.set(key,text);
    to.inventory=[];
    next.saveProfile(to);
    expect(new DualSlotSaveManager(disk).loadProfile(b.characterId).data?.inventory).toHaveLength(0);
  });
});

describe('loading older saves and delayed awards',()=>{
  it('does not mistake the legacy profile sequence for a v15 gate revision',()=>{
    const p=starter('weapon_master'), sm=storage();
    const previous=run(p,storage(),{weaponRules:14}).buildRoomSnapshot();
    delete previous.characterId;
    delete previous.jobId;
    previous.checkpointGeneration=33;
    delete p.activeRun;
    sm.saveAccount(createDefaultAccountState(p));
    sm.saveProfile(p);
    sm.saveRoomCheckpoint(previous);
    const active=sm.loadProfile().data!;
    const r=run(active,sm,{resumeSnapshot:sm.loadRoomCheckpoint().data});
    expect(r.runId).toBe(previous.runId);
    expect(r.weaponRules).toBe(14);
    r.enterRoom('1_0','west');
    expect(sm.loadRoomCheckpoint().data?.currentRoomCoord).toBe('1_0');
  });

  it('preserves unrelated items if the old three-slot view disagrees with the worn item',()=>{
    const p=starter('weapon_master'),sm=storage();
    p.extendedEquipped!.weapon=instantiateGear(m1Data.gearPool[0],'replaced');
    sm.saveProfile(p);
    const cold=sm.loadProfile().data!;
    expect(cold.inventory.filter(g=>g.uid==='replaced')).toHaveLength(1);
    expect(cold.equipped.weapon?.uid).toBe('gear_init_wpn');
  });

  it('cannot replace a locked free card by submitting a second plan for the same run',()=>{
    const p=starter(),sm=storage(),r=run(p,sm);
    win(r);
    const award=p.pendingSettlement!;
    sm.persistPendingSettlement(p,{...award,goldGain:award.goldGain+999999});
    expect(sm.loadProfile().data?.pendingSettlement?.goldGain).toBe(award.goldGain);
  });
});
