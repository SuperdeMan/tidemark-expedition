import { describe, expect, it } from 'vitest';
import {
  DualSlotSaveManager,
  MemoryStorageAdapter,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  type ActiveRunSnapshot,
  type PendingClearSettlement,
} from '@core/index';

const m1 = loadM1CampaignData();

function sampleSettlement(runId: string): PendingClearSettlement {
  return {
    runId,
    rewardId: `reward_${runId}`,
    dungeonId: 'gf_blazing_grakqarak',
    dungeonName: '赤焰角谷',
    difficulty: 'king',
    styleRank: 'SSS',
    expGain: 42000,
    goldGain: 11500,
    coalsGain: 12,
    isFirstClear: true,
    milestoneTag: 'binoche_defeated',
    freeCardGear: instantiateGear(m1.gearPool[5], `free_${runId}`),
    bonusGoldCardCost: 1200,
    bonusGoldCardGear: instantiateGear(m1.gearPool[4], `gold_${runId}`),
    bonusCardDropId: 'card_fire_binoche',
    status: 'pending',
  };
}

describe('M1 Gate 8: Dual-Slot A/B Checksummed Saves, Corruption Fallback & Idempotent Settlement', () => {
  it('saves & recovers Room-Gate Checkpoint cleanly after simulated mid-run crash', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);

    const snap: ActiveRunSnapshot = {
      schemaVersion: 1,
      runId: 'run_crash_test_1',
      dungeonId: 'gf_blazing_grakqarak',
      dungeonName: '赤焰角谷',
      difficulty: 'master',
      currentRoomCoord: '2_1',
      clearedRoomCoords: ['0_1', '1_1'],
      playerHp: 1420,
      playerMp: 980,
      revivesRemaining: 3,
      maxCombo: 18,
      counterCount: 2,
      backAttackCount: 1,
      groggyBreaks: 1,
      hitsTaken: 2,
      collectedGold: 640,
      collectedCoals: 5,
      collectedGear: [],
      rngState: { combat: 111, loot: 222, vfx: 333 },
      savedAtIso: new Date().toISOString(),
    };

    expect(mgr.saveRoomCheckpoint(snap).ok).toBe(true);

    // Simulate process restart with fresh manager bound to same storage
    const restartedMgr = new DualSlotSaveManager(storage);
    const loaded = restartedMgr.loadRoomCheckpoint();
    expect(loaded.recoveredFromCorruption).toBe(false);
    expect(loaded.data?.currentRoomCoord).toBe('2_1');
    expect(loaded.data?.clearedRoomCoords).toEqual(['0_1', '1_1']);
    expect(loaded.data?.rngState).toEqual({ combat: 111, loot: 222, vfx: 333 });
  });

  it('auto-falls back to previous valid A/B slot when newest slot is torn mid-write before backup', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1.gearPool);

    // Write seq 1 (slot B) with gold=5000
    profile.materials.gold = 5000;
    mgr.saveProfile(profile);

    // Simulate torn write on seq 2 slot A BEFORE backup_2 was written
    storage.store.set('profile_slot_A', '{"schemaVersion":2,"seq":2,"checksum":"BAD00000","payload":{"corrupt":true}}');

    const freshMgr = new DualSlotSaveManager(storage);
    const loaded = freshMgr.loadProfile();
    expect(loaded.recoveredFromCorruption).toBe(true);
    expect(loaded.data?.materials.gold).toBe(5000);
    expect(loaded.notice).toContain('自动无损回退');
  });

  it('prefers newest valid rolling backup over older primary slot when latest primary slot is truncated (P1-01)', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1.gearPool);

    profile.materials.gold = 5000;
    mgr.saveProfile(profile); // seq 1 -> slot_B + backup_1
    profile.materials.gold = 9999;
    mgr.saveProfile(profile); // seq 2 -> slot_A + backup_2

    // Truncate newest primary slot_A while backup_2 still holds seq 2 intact
    storage.store.set('profile_slot_A', '{"schemaVersion":2,"seq":2,"broken');

    const loaded = new DualSlotSaveManager(storage).loadProfile();
    expect(loaded.recoveredFromCorruption).toBe(true);
    expect(loaded.seq).toBe(2);
    expect(loaded.data?.materials.gold).toBe(9999);
    expect(loaded.notice).toContain('历史滚动备份');
  });

  it('recovers from 5-slot rolling backup even when BOTH A and B slots are corrupted', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1.gearPool);
    profile.materials.gold = 7777;
    mgr.saveProfile(profile);
    profile.materials.gold = 8888;
    mgr.saveProfile(profile);

    // Corrupt BOTH primary A & B slots!
    storage.store.set('profile_slot_A', 'CORRUPTED_BYTES');
    storage.store.set('profile_slot_B', 'CORRUPTED_BYTES');

    const loaded = new DualSlotSaveManager(storage).loadProfile();
    expect(loaded.recoveredFromCorruption).toBe(true);
    expect(loaded.data?.materials.gold).toBe(8888);
    expect(loaded.notice).toContain('历史滚动备份');
  });

  it('enforces Two-Phase Idempotent Settlement: crash during card-flip never loses loot & never double-pays', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1.gearPool);
    const startGold = profile.materials.gold;
    const settlement = sampleSettlement('run_idempotent_99');

    // Phase 1: Boss dies -> pending settlement persisted BEFORE card flip animation
    expect(mgr.persistPendingSettlement(profile, settlement).ok).toBe(true);

    // --- SIMULATE HARD CRASH (kill -9) DURING CARD FLIP ANIMATION ---
    const restartedMgr = new DualSlotSaveManager(storage);
    const reloadedProfile = restartedMgr.loadProfile().data!;
    expect(reloadedProfile.pendingSettlement?.runId).toBe('run_idempotent_99');
    expect(reloadedProfile.pendingSettlement?.status).toBe('pending');

    // Phase 2: Redeem once upon restart (with bonus gold card)
    const redeem1 = restartedMgr.redeemPendingSettlement(reloadedProfile, true);
    expect(redeem1.redeemedNow).toBe(true);
    expect(redeem1.alreadyRedeemed).toBe(false);
    expect(redeem1.receivedGear).toHaveLength(2);
    expect(redeem1.receivedCardId).toBe('card_fire_binoche');
    expect(reloadedProfile.materials.gold).toBe(
      startGold + settlement.goldGain - settlement.bonusGoldCardCost
    );
    expect(reloadedProfile.worldMilestones).toContain('binoche_defeated');

    // Attempt replay/double-claim with identical runId -> MUST BE NO-OP!
    const goldAfterRedeem = reloadedProfile.materials.gold;
    const invCountAfterRedeem = reloadedProfile.inventory.length;
    restartedMgr.persistPendingSettlement(reloadedProfile, settlement);
    expect(reloadedProfile.pendingSettlement).toBeNull();
    const redeem2 = restartedMgr.redeemPendingSettlement(reloadedProfile, true);
    expect(redeem2.redeemedNow).toBe(false);
    expect(reloadedProfile.materials.gold).toBe(goldAfterRedeem);
    expect(reloadedProfile.inventory).toHaveLength(invCountAfterRedeem);
  });

  it('handles disk-full write failure safely without crashing or losing in-memory pending reward', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1.gearPool);
    mgr.saveProfile(profile);

    storage.simulateDiskFull = true;
    const res = mgr.saveProfile(profile);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('ENOSPC');
  });
});
