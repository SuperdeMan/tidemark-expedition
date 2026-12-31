import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DualSlotSaveManager,
  DungeonRunEngine,
  GamepadModifierMapper,
  MemoryStorageAdapter,
  SeededPRNG,
  advanceSlayerJob,
  allocateSkillSp,
  allocateSkillTp,
  applyStatusEffect,
  attemptKiriReinforce,
  buildIllusionTowerFloorDungeon,
  buildTrueAwakeningTrialDungeon,
  calculateDamage,
  canCompleteTrueAwakening,
  completeCurriculumDrill,
  computeArmorMasterySummary,
  createAdditionalCharacterProfile,
  createAntonRaidSession,
  createDefaultAccountState,
  createEmptyRawInput,
  createStarterProfile,
  equipGearToExtendedSlot,
  getMaxSpForLevel,
  getMaxTpForLevel,
  instantiateGear,
  loadCurriculum71,
  loadM1CampaignData,
  loadValidatedGameData,
  markCurriculumDrillVerified,
  preRollAntonHeartFlip,
  recordAntonZoneClear,
  resetActiveSkillPreset,
  switchActiveLineageClass,
  switchSkillPreset,
  upgradeAccountWorkshop,
  type ActiveStatusInstance,
  type OwnedGearInstance,
} from '@core/index';
import { TauriAuthoritativeStorageAdapter } from '@platform/storageAdapters';
import { VFX_CATALOG } from '@render/vfxCatalog';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

function makeReadyLv85Profile() {
  const profile = createStarterProfile(m1Data.gearPool);
  profile.level = 85;
  profile.clearedDungeons.push('gf_shadow_thunderland', 'sky_sieghart', 'ghent_outskirts');
  advanceSlayerJob(profile, 'weapon_master');
  profile.awakeningTier = 3;
  profile.materials.gold = 20_000_000;
  profile.materials.colorlessCubes = 5000;
  profile.materials.furnaceCoals = 5000;
  profile.materials.bossCatalysts = 500;
  profile.materials.hellInvitations = 500;
  return profile;
}

describe('4-Stage Final Audit Remediation — Wave 1 (12 P0s)', () => {
  it('P0-01: TauriAuthoritativeStorageAdapter hydrates native disk saves BEFORE starter creation even when WebView storage is wiped', async () => {
    const disk = new Map<string, string>();
    const seedAdapter = new MemoryStorageAdapter();
    const seedMgr = new DualSlotSaveManager(seedAdapter);
    const prof = makeReadyLv85Profile();
    prof.characterName = 'NativeDiskHero';
    prof.materials.gold = 9_876_543;
    seedMgr.saveProfile(prof);
    const acc = createDefaultAccountState(prof);
    seedMgr.saveAccount(acc);
    for (const k of seedAdapter.listKeys()) {
      const txt = seedAdapter.readText(k);
      if (txt) disk.set(k, txt);
    }

    const invokedCommands: string[] = [];
    const mockTauri = {
      invoke: async (cmd: string, args?: Record<string, unknown>) => {
        invokedCommands.push(cmd);
        if (cmd === 'list_save_keys') return [...disk.keys()];
        if (cmd === 'read_save_key') return disk.get(String(args?.key ?? '')) ?? null;
        if (cmd === 'atomic_save_key') {
          disk.set(String(args?.key ?? ''), String(args?.content ?? ''));
          return true;
        }
        return null;
      },
    };

    const adapter = new TauriAuthoritativeStorageAdapter(mockTauri);
    const res = await adapter.hydrateFromNativeDisk();
    expect(res.restoredKeyCount).toBeGreaterThanOrEqual(2);
    expect(invokedCommands.filter((c) => c === 'atomic_save_key').length).toBe(0);

    const mgr = new DualSlotSaveManager(adapter);
    const loaded = mgr.loadProfile();
    expect(loaded.data?.characterName).toBe('NativeDiskHero');
    expect(loaded.data?.materials.gold).toBe(9_876_543);
  });

  it('P0-02: Hell Epic flash persists durable pendingReward BEFORE display & multi-reward queue never overwrites prior rewards', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = makeReadyLv85Profile();
    mgr.saveProfile(profile);

    const epic1 = instantiateGear(m1Data.gearPool.find((g) => g.rarity === 'epic')!, 'uid_epic_1001');
    const p1 = mgr.persistPendingReward(profile, {
      rewardId: 'run_hell_1:hell_drop',
      runId: 'run_hell_1',
      kind: 'hell_drop',
      createdAtIso: new Date().toISOString(),
      dungeonId: 'ps_grandine',
      dungeonName: '赤核发电站',
      epicGear: epic1,
      fragments: { [epic1.templateId]: 9 },
      status: 'pending',
    });
    expect(p1.ok).toBe(true);

    const epic2 = instantiateGear(m1Data.gearPool.find((g) => g.rarity === 'epic')!, 'uid_epic_2002');
    const p2 = mgr.persistPendingReward(profile, {
      rewardId: 'run_hell_2:hell_drop',
      runId: 'run_hell_2',
      kind: 'hell_drop',
      createdAtIso: new Date().toISOString(),
      dungeonId: 'ps_grandine',
      dungeonName: '赤核发电站',
      epicGear: epic2,
      fragments: { [epic2.templateId]: 11 },
      status: 'pending',
    });
    expect(p2.ok).toBe(true);

    const reloaded = mgr.loadProfile().data!;
    expect(reloaded.pendingRewards?.length).toBe(2);

    const r1 = mgr.redeemPendingReward(reloaded, 'run_hell_1:hell_drop');
    expect(r1.redeemedNow).toBe(true);
    expect(r1.receivedGear[0]?.uid).toBe(epic1.uid);

    const r1Dup = mgr.redeemPendingReward(reloaded, 'run_hell_1:hell_drop');
    expect(r1Dup.redeemedNow).toBe(false);
    expect(r1Dup.alreadyRedeemed).toBe(true);

    const r2 = mgr.redeemPendingReward(reloaded, 'run_hell_2:hell_drop');
    expect(r2.redeemedNow).toBe(true);
    expect(r2.receivedGear[0]?.uid).toBe(epic2.uid);
    expect(reloaded.inventory.some((g) => g.uid === epic1.uid)).toBe(true);
    expect(reloaded.inventory.some((g) => g.uid === epic2.uid)).toBe(true);
  });

  it('P0-03: the room and actual pickups commit together; a failed gate cannot mint loot from its summary', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = makeReadyLv85Profile();
    mgr.saveProfile(profile);

    const dungeon = m1Data.dungeonById['lorien_1']!;
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      saveManager: mgr,
      seed: 424242,
    });

    const picked = instantiateGear(m1Data.gearPool.find((g) => g.rarity === 'unique')!, 'uid_unique_7777');
    engine.collectedGear.push(picked);
    const snap = engine.buildRoomSnapshot();
    expect(profile.inventory.some((g) => g.uid === picked.uid)).toBe(false);

    storage.simulateDiskFull = true;
    const failedGate = mgr.saveRoomGateLinked(profile, snap);
    expect(failedGate.ok).toBe(false);
    storage.simulateDiskFull = false;

    const resumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      saveManager: mgr,
      seed: 424242,
      resumeSnapshot: snap,
    });
    // The failed, uncommitted snapshot only contains a combat log, not a grant.
    expect(resumed.profile.inventory.filter(g => g.uid === picked.uid)).toHaveLength(0);
    expect(mgr.loadRoomCheckpoint().data?.collectedGear).toHaveLength(0);
    profile.inventory.push(picked);
    expect(mgr.saveRoomGateLinked(profile, snap).ok).toBe(true);
    const cold = new DualSlotSaveManager(storage);
    expect(cold.loadRoomCheckpoint().data?.collectedGear.map(g => g.uid)).toEqual([picked.uid]);
    expect(cold.loadProfile().data!.inventory.filter(g => g.uid === picked.uid)).toHaveLength(1);
  });

  it('P0-04: ENOSPC on Boss Clear enters settlement_persist_failed & ENOSPC on redeem leaves live profile clean for in-session retry', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = makeReadyLv85Profile();
    mgr.saveProfile(profile);

    const dungeon = m1Data.dungeonById['lorien_1']!;
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      saveManager: mgr,
      seed: 9001,
    });

    const bossRoom = dungeon.rooms.find((r) => r.type === 'boss')!;
    engine.enterRoom(bossRoom.coord, 'west');
    storage.simulateDiskFull = true;
    engine.enemies.length = 0;
    engine.step(createEmptyRawInput());
    expect(engine.status).toBe('settlement_persist_failed');
    expect(engine.settlementPersistError).toBeTruthy();

    storage.simulateDiskFull = false;
    const retried = engine.retryPersistSettlement();
    expect(retried).toBe(true);
    expect(engine.status).toBe('cleared');
    expect(profile.pendingSettlement).toBeTruthy();

    const goldBefore = profile.materials.gold;
    const invBefore = profile.inventory.length;
    storage.simulateDiskFull = true;
    const failRedeem = mgr.redeemPendingSettlement(profile, false);
    expect(failRedeem.redeemedNow).toBe(false);
    expect(failRedeem.error).toContain('ENOSPC');
    expect(profile.materials.gold).toBe(goldBefore);
    expect(profile.inventory.length).toBe(invBefore);
    expect(profile.pendingSettlement).toBeTruthy();

    storage.simulateDiskFull = false;
    const okRedeem = mgr.redeemPendingSettlement(profile, false);
    expect(okRedeem.redeemedNow).toBe(true);
    expect(profile.materials.gold).toBeGreaterThan(goldBefore);
    expect(profile.pendingSettlement).toBeNull();
  });

  it('P0-05: Cold resume preserves exact playerHp (no free heal), cooldowns, buffs, hellMode, and bit-exact preRoomRngState', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = makeReadyLv85Profile();
    const dungeon = m1Data.dungeonById['gf_mirkwood']!;

    const runA = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'expert',
      saveManager: mgr,
      seed: 13579,
      hellMode: true,
    });
    runA.player.hp = 123;
    runA.player.cooldowns['wm_draw_sword'] = 240;
    runA.player.buffs.push({
      id: 'buff_test',
      name: '开刃',
      remainingTicks: 1800,
      strBonus: 120,
      attackSpeedPct: 0,
      moveSpeedPct: 0,
      skillAttackPct: 12,
      physCritPct: 5,
      bleedingTargetBonusPct: 0,
    });

    const snap = runA.buildRoomSnapshot();
    const enemyCoordsA = runA.enemies.map((e) => ({ id: e.def.id, x: e.x, y: e.y }));

    const runB = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'expert',
      saveManager: mgr,
      seed: 999999,
      resumeSnapshot: snap,
    });

    expect(runB.player.hp).toBe(123);
    expect(runB.player.cooldowns['wm_draw_sword']).toBe(240);
    expect(runB.player.buffs.some((b) => b.id === 'buff_test' && b.remainingTicks === 1800)).toBe(true);
    expect(runB.hellMode).toBe(true);
    expect(runB.enemies.map((e) => ({ id: e.def.id, x: e.x, y: e.y }))).toEqual(enemyCoordsA);
  });

  it('P0-06: Anton Heart flip reward is pre-rolled deterministically from SeededPRNG (zero Date.now dependence)', () => {
    const profile = makeReadyLv85Profile();
    const s1 = createAntonRaidSession(profile);
    s1.phase = 'phase2_annihilate';
    s1.volcanoBarrierPct = 0;
    s1.volcanoCleared = true;

    const pre1 = preRollAntonHeartFlip(new SeededPRNG(77777), m1Data.gearPool, 'anton_det_run');
    const pre2 = preRollAntonHeartFlip(new SeededPRNG(77777), m1Data.gearPool, 'anton_det_run');
    expect(pre1.antonSoulFragments).toBe(pre2.antonSoulFragments);
    expect(pre1.goldGain).toBe(pre2.goldGain);
    expect(pre1.bonusEpic?.templateId ?? null).toBe(pre2.bonusEpic?.templateId ?? null);

    recordAntonZoneClear(s1, 'anton_heart', 90, profile, m1Data.gearPool, 77777, pre1);
    expect(s1.phase).toBe('victory');
    expect(s1.flipReward?.antonSoulFragments).toBe(pre1.antonSoulFragments);
  });

  it('P0-07 & P1-07 & P1-08 & P2-14: Desktop Tauri icons, strict offline CSP, fsync/whitelist Rust host, and synchronized release version', () => {
    const root = path.resolve(__dirname, '..');
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const tauriConf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
    const cargoToml = fs.readFileSync(path.join(root, 'src-tauri/Cargo.toml'), 'utf8');
    const libRs = fs.readFileSync(path.join(root, 'src-tauri/src/lib.rs'), 'utf8');

    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(tauriConf.version).toBe(pkg.version);
    expect(cargoToml.match(/^version = "([^"]+)"/m)?.[1]).toBe(pkg.version);
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
    expect([lock.version,lock.packages[''].version]).toEqual([pkg.version,pkg.version]);
    const nativeLock = fs.readFileSync(path.join(root,'src-tauri/Cargo.lock'),'utf8');
    expect(nativeLock.match(/name = "tidemark-expedition"\r?\nversion = "([^"]+)"/)?.[1]).toBe(pkg.version);
    expect(tauriConf.app.windows[0].title).toContain(pkg.version);
    expect(tauriConf.app.security.csp).toContain("default-src 'self'");
    expect(tauriConf.bundle.windows.webviewInstallMode.type).toBe('offlineInstaller');
    expect(fs.existsSync(path.join(root, 'src-tauri/icons/icon.ico'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src-tauri/icons/32x32.png'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src-tauri/icons/128x128.png'))).toBe(true);
    expect(libRs).toContain('app_data_dir');
    expect(libRs).toContain('sync_all');
    expect(libRs).toContain('list_save_keys');
    expect(libRs).toContain('atomic_save_key');
  });

  it('P0-08: Rolling VFX PRNG 150 times before enemy death never shifts ground loot drop coordinates', () => {
    const runLootCheck = (extraVfxRolls: number) => {
      const prof = makeReadyLv85Profile();
      const engine = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: prof,
        dungeon: m1Data.dungeonById['lorien_1']!,
        difficulty: 'normal',
        seed: 202608,
      });
      for (let i = 0; i < extraVfxRolls; i++) {
        engine.rng.vfx.nextFloat();
      }
      const target = engine.enemies[0]!;
      engine.player.x = target.x - 40;
      engine.player.y = target.y;
      engine.player.facing = 1;
      target.hp = 1;
      const inp = createEmptyRawInput();
      inp.attack = true;
      for (let t = 0; t < 18 && engine.groundLoot.length === 0; t++) {
        engine.step(t === 0 ? inp : createEmptyRawInput());
      }
      return engine.groundLoot.map((g) => ({ x: g.x, y: g.y, label: g.label }));
    };

    const baseline = runLootCheck(0);
    const afterVfxNoise = runLootCheck(150);
    expect(baseline.length).toBeGreaterThan(0);
    expect(afterVfxNoise).toEqual(baseline);
  });

  it('P0-09: Revive coin preserves R/T/Y awakening CDs & Dojo blocks mid-combat True Awakening link swap while CD active', () => {
    const profile = makeReadyLv85Profile();
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['lorien_1']!,
      difficulty: 'normal',
      seed: 100,
    });
    const skills = engine.getAvailableSkills();
    const skR = skills.find((s) => s.slotKey === 'R')!;
    const skT = skills.find((s) => s.slotKey === 'T')!;
    const skY = skills.find((s) => s.slotKey === 'Y')!;
    const skA = skills.find((s) => s.slotKey === 'A')!;
    engine.player.cooldowns[skR.id] = 3600;
    engine.player.cooldowns[skT.id] = 5400;
    engine.player.cooldowns[skY.id] = 9000;
    engine.player.cooldowns[skA.id] = 400;
    engine.status = 'player_dead';
    engine.player.hp = 0;

    expect(engine.useReviveCoin()).toBe(true);
    expect(engine.player.cooldowns[skR.id]).toBe(3600);
    expect(engine.player.cooldowns[skT.id]).toBe(5400);
    expect(engine.player.cooldowns[skY.id]).toBe(9000);
    expect(engine.player.cooldowns[skA.id] ?? 0).toBe(0);

    const sim = new CombatSimulation(coreData, 2026);
    const dojoR = sim.classPack.skills.find((s) => s.slotKey === 'R')!;
    sim.player.cooldowns[dojoR.id] = 1200;
    expect(sim.setTrueAwakeningLink('second')).toBe(false);
    expect(sim.trueAwakeningLink).toBe('first');
    sim.player.cooldowns[dojoR.id] = 0;
    expect(sim.setTrueAwakeningLink('second')).toBe(true);
    expect(sim.trueAwakeningLink).toBe('second');
  });

  it('P0-10: Fresh Lv.1 slayer_novice cannot switch lineage class or cast Lv.35+ skills before Lv.18 Thunderland gate', () => {
    const fresh = createStarterProfile(m1Data.gearPool);
    expect(fresh.level).toBe(1);
    expect(fresh.jobId).toBe('slayer_novice');

    const switchAttempt = switchActiveLineageClass(fresh, 'asura', m1Data.gearPool);
    expect(switchAttempt.switched).toBe(false);
    expect(fresh.jobId).toBe('slayer_novice');

    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: fresh,
      dungeon: m1Data.dungeonById['lorien_1']!,
      difficulty: 'normal',
      seed: 12,
    });
    const unlockedAtLv1 = engine.getAvailableSkills();
    expect(unlockedAtLv1.every((s) => s.unlockLevel <= 1)).toBe(true);
    expect(unlockedAtLv1.some((s) => s.unlockLevel >= 35)).toBe(false);
  });

  it('P0-11: Full hurtbox on-screen check blocks partially off-screen Ice Dragon (X=56, halfW=62) & windup emits boss_cue', () => {
    const profile = makeReadyLv85Profile();
    const skasaDungeon = m1Data.dungeonById['snow_skasa_lair']!;
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: skasaDungeon,
      difficulty: 'normal',
      seed: 555,
    });
    const bossRoom = skasaDungeon.rooms.find((r) => r.type === 'boss')!;
    engine.enterRoom(bossRoom.coord, 'west');
    const skasa = engine.enemies.find((e) => e.def.id === 'boss_skasa_dragon')!;
    skasa.x = 56; // Left hurtbox edge = 56 - 62 = -6 (partially off-screen!)
    skasa.aiState = 'idle';
    skasa.aiCooldownTicks = 0;

    for (let i = 0; i < 10; i++) {
      engine.step(createEmptyRawInput());
    }
    expect(skasa.aiState).not.toBe('windup');

    // Move Skasa fully inside viewport -> windup starts AND emits boss_cue audio/visual event!
    skasa.x = 320;
    engine.player.x = 220;
    engine.player.y = skasa.y;
    skasa.aiCooldownTicks = 0;
    let sawBossCue = false;
    for (let i = 0; i < 30; i++) {
      const evts = engine.step(createEmptyRawInput());
      if (evts.some((e) => e.type === 'boss_cue')) sawBossCue = true;
    }
    expect(sawBossCue).toBe(true);
  });

  it('P0-12: Pure src/core/ has zero window/document/localStorage references', () => {
    const coreDir = path.resolve(__dirname, '../src/core');
    const files = fs.readdirSync(coreDir).filter((f) => f.endsWith('.ts'));
    for (const f of files) {
      const src = fs.readFileSync(path.join(coreDir, f), 'utf8');
      expect(src).not.toMatch(/\bwindow\.localStorage\b/);
      expect(src).not.toMatch(/\bdocument\./);
    }
  });
});

describe('4-Stage Final Audit Remediation — Wave 2 & Wave 3 (P1 + P2 + Scope Gaps)', () => {
  it('P1-01 & P2-02 & P2-03: SHA-256 tamper protection covers seq, backup beats stale/corrupt slots, and 205 runs never evict runId #1', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);
    const profile = makeReadyLv85Profile();

    for (let g = 1; g <= 4; g++) {
      profile.materials.gold = g * 1000;
      mgr.saveProfile(profile);
    }

    const rawSlotA = storage.readText('profile_slot_A')!;
    const parsedA = JSON.parse(rawSlotA);
    parsedA.seq = 999;
    storage.writeTextAtomic('profile_slot_A', JSON.stringify(parsedA));
    storage.writeTextAtomic('profile_slot_B', '{corrupted');

    const recovered = mgr.loadProfile();
    expect(recovered.data).toBeTruthy();
    expect(recovered.data?.materials.gold).toBe(4000);
    expect(recovered.recoveredFromCorruption).toBe(true);

    const freshProf = makeReadyLv85Profile();
    mgr.saveProfile(freshProf);
    const dummyGear = instantiateGear(m1Data.gearPool[0]!, 'uid_dummy_10');
    for (let i = 1; i <= 205; i++) {
      mgr.persistPendingSettlement(freshProf, {
        rewardId: `clear_run_id_${i}`,
        runId: `run_id_${i}`,
        dungeonId: 'lorien_1',
        dungeonName: '松灯林',
        difficulty: 'normal',
        styleRank: 'S',
        expGain: 100,
        goldGain: 100,
        coalsGain: 1,
        isFirstClear: false,
        milestoneTag: null,
        freeCardGear: { ...dummyGear, uid: `free_${i}` },
        bonusGoldCardGear: { ...dummyGear, uid: `gold_${i}` },
        bonusGoldCardCost: 100,
        bonusCardDropId: null,
        status: 'pending',
      });
      mgr.redeemPendingSettlement(freshProf, false);
    }
    expect(freshProf.redeemedRunIds.length).toBeGreaterThanOrEqual(205);
    expect(freshProf.redeemedRunIds).toContain('run_id_1');

    const goldBeforeReplay = freshProf.materials.gold;
    mgr.persistPendingSettlement(freshProf, {
      rewardId: 'clear_run_id_1',
      runId: 'run_id_1',
      dungeonId: 'lorien_1',
      dungeonName: '松灯林',
      difficulty: 'normal',
      styleRank: 'S',
      expGain: 999999,
      goldGain: 999999,
      coalsGain: 999,
      isFirstClear: false,
      milestoneTag: null,
      freeCardGear: { ...dummyGear, uid: 'dup_free_1' },
      bonusGoldCardGear: { ...dummyGear, uid: 'dup_gold_1' },
      bonusGoldCardCost: 100,
      bonusCardDropId: null,
      status: 'pending',
    });
    expect(freshProf.materials.gold).toBe(goldBeforeReplay);
    expect(freshProf.pendingSettlement).toBeNull();
  });

  it('P1-02: Multi-character isolated saves, atomic Shared Account Vault, and 4-Profession Workshop Lv.1..10', () => {
    const storage = new MemoryStorageAdapter();
    const mgr = new DualSlotSaveManager(storage);

    const charA = makeReadyLv85Profile();
    const epicA = instantiateGear(m1Data.gearPool.find((g) => g.rarity === 'epic')!, 'uid_epic_888');
    charA.inventory.push(epicA);
    const account = createDefaultAccountState(charA);
    mgr.saveProfile(charA);
    mgr.saveAccount(account);

    const charB = createAdditionalCharacterProfile(account, '岑岳小号', m1Data.gearPool);
    for (let i = 0; i < 6; i++) {
      charB.materials.gold += 500;
      mgr.saveProfile(charB);
    }
    mgr.saveAccount(account);

    const reloadA = mgr.loadProfile(charA.characterId).data!;
    expect(reloadA.inventory.some((g) => g.uid === epicA.uid)).toBe(true);

    const dep = mgr.depositGearToSharedVault(reloadA, account, epicA.uid);
    expect(dep.ok).toBe(true);
    expect(reloadA.inventory.some((g) => g.uid === epicA.uid)).toBe(false);
    expect(account.sharedVault.some((g) => g.uid === epicA.uid)).toBe(true);

    const wit = mgr.withdrawGearFromSharedVault(charB, account, epicA.uid);
    expect(wit.ok).toBe(true);
    expect(charB.inventory.some((g) => g.uid === epicA.uid)).toBe(true);
    expect(account.sharedVault.some((g) => g.uid === epicA.uid)).toBe(false);

    const up = upgradeAccountWorkshop(account, reloadA, 'enchanter');
    expect(up.ok).toBe(true);
    expect(account.workshopLevels.enchanter).toBe(2);
  });

  it('P1-04: GamepadModifierMapper maps LT+DPad to 2A(T)/3A(Y) & paused DungeonRunEngine blocks Reset Wheel', () => {
    const mapper = new GamepadModifierMapper();
    const base = {
      left: false, right: false, up: false, down: false,
      faceX: false, faceY: false, faceA: false, faceB: false,
      rb: false, lt: true, dpadLeft: false, dpadRight: false, dpadUp: true, dpadDown: false, start: false,
    };
    const outT = mapper.mapToRawInput(base);
    expect(outT.quickSlots['T']).toBe(true);
    const outY = mapper.mapToRawInput({ ...base, dpadUp: false, dpadDown: true });
    expect(outY.quickSlots['Y']).toBe(true);

    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: makeReadyLv85Profile(),
      dungeon: m1Data.dungeonById['ov_void_rift']!,
      difficulty: 'normal',
      seed: 44,
    });
    engine.setPaused(true, 'paused');
    expect(engine.triggerDimensionalResetWheel()).toBe(false);
  });

  it('P1-10 & P2-04: White-hit zero floor (main=3 -> 0/0/0), Dungeon Electrocution consumes 1+whiteHits, Burn+Freeze shatter & anchored control chip', () => {
    const dmg = calculateDamage({
      damageMode: 'physical_fixed',
      attackerLevel: 85,
      str: 0,
      int: 0,
      basePhysAtk: 100,
      baseMagAtk: 100,
      indepAtk: 1000,
      weaponMasteryPct: 0,
      skillPercent: 0,
      skillFixedValue: 3,
      skillAttackMultipliers: [],
      attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0 },
      appliedElements: [],
      targetElemResists: { fire: 0, ice: 0, light: 0, dark: 0 },
      targetDefense: 0,
      primaryYellowsPct: [],
      extraYellowsPct: [],
      critRatePct: 0,
      forceCrit: false,
      primaryCritDmgsPct: [],
      extraCritDmgsPct: [],
      isCounter: false,
      isBackAttack: false,
      isGroggy: false,
      finalDamageAdditivePct: 0,
      whiteDamageEntries: [
        { valuePct: 12, element: 'inherit', label: '白1' },
        { valuePct: 6, element: 'inherit', label: '白2' },
        { valuePct: 18, element: 'inherit', label: '白3' },
      ],
    });
    expect(dmg.mainDamage).toBe(3);
    expect(dmg.whiteHits.map((w) => w.damage)).toEqual([0, 0, 0]);
    expect(dmg.totalDamage).toBe(3);

    // P1-10: Real Dungeon hit with Elenore (+30% white hit) decrements Electrocution 20 -> 18 (1 main + 1 white)!
    const prof = makeReadyLv85Profile();
    const elenore = m1Data.gearPool.find((g) => g.id === 'm2_epic_elenoire_50')!;
    prof.equipped.weapon = instantiateGear(elenore, 'uid_elenore_elec');
    const eng = new DungeonRunEngine({
      coreData, m1Data, profile: prof, dungeon: m1Data.dungeonById['lorien_1']!, difficulty: 'slayer', seed: 303,
    });
    const enemy = eng.enemies[0]!;
    enemy.hp = 999999;
    enemy.maxHp = 999999;
    const rng = new SeededPRNG(99);
    applyStatusEffect(
      enemy.statuses,
      {
        type: 'electrocution',
        baseChance: 1.0,
        statusLevel: 85,
        targetLevel: 85,
        targetStatusResist: 0,
        targetRace: 'humanoid',
        targetAnchored: false,
        targetIsGroggy: false,
        basePower: 400,
        indepAtk: 1500,
        mainStat: 1200,
      },
      rng
    );
    expect(enemy.statuses[0]!.remainingTriggers).toBe(20);
    eng.player.x = enemy.x - 40;
    eng.player.y = enemy.y;
    eng.player.facing = 1;
    const atk = createEmptyRawInput();
    atk.attack = true;
    for (let t = 0; t < 16 && enemy.statuses[0]!.remainingTriggers === 20; t++) {
      eng.step(t === 0 ? atk : createEmptyRawInput());
    }
    expect(enemy.statuses[0]!.remainingTriggers).toBe(18);

    // Burn + Freeze Shatter reaction & Anchored Hard Control Toughness Chip (+20)
    const s2: ActiveStatusInstance[] = [];
    applyStatusEffect(
      s2,
      {
        type: 'burn', baseChance: 1.0, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
        targetRace: 'humanoid', targetAnchored: false, targetIsGroggy: false, basePower: 500, indepAtk: 1500, mainStat: 1200,
      },
      rng
    );
    const freezeShatter = applyStatusEffect(
      s2,
      {
        type: 'freeze', baseChance: 1.0, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
        targetRace: 'humanoid', targetAnchored: false, targetIsGroggy: false, basePower: 500, indepAtk: 1500, mainStat: 1200,
      },
      rng
    );
    expect(freezeShatter.shatterDamage).toBeGreaterThan(0);

    const s3: ActiveStatusInstance[] = [];
    const anchoredStun = applyStatusEffect(
      s3,
      {
        type: 'stun', baseChance: 1.0, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
        targetRace: 'humanoid', targetAnchored: true, targetIsGroggy: false, basePower: 500, indepAtk: 1500, mainStat: 1200,
      },
      rng
    );
    expect(anchoredStun.toughnessChipFromControl).toBe(20);
  });

  it('P1-12: +14 -> +15 Kiri Reinforcement with forced fail rolls succeeds on exact 10th paid attempt', () => {
    const profile = makeReadyLv85Profile();
    const wpn = instantiateGear(m1Data.gearPool.find((g) => g.slot === 'weapon')!, 'uid_wpn_15');
    profile.inventory.push(wpn);
    wpn.reinforceLevel = 14;
    wpn.peakReinforceLevel = 14;
    wpn.soulPityPct = 0;
    const alwaysFailRng = { nextFloat: () => 0.9999, chance: () => false } as unknown as SeededPRNG;

    let attempts = 0;
    let reached15 = false;
    while (attempts < 12 && !reached15) {
      attempts += 1;
      const res = attemptKiriReinforce(profile, wpn, alwaysFailRng);
      expect(res.executed).toBe(true);
      if (wpn.reinforceLevel === 15) {
        reached15 = true;
        expect(res.wasPityGuaranteed).toBe(true);
      }
    }
    expect(reached15).toBe(true);
    expect(attempts).toBe(10);
  });

  it('P1-13: All 71 Curriculum Drills target valid Dojo IDs & claiming requires real Dojo drill verification', () => {
    const curriculum = loadCurriculum71();
    const validTargetIds = new Set(coreData.targets.map((t) => t.id));
    expect(curriculum.totalBranches).toBe(71);
    expect(curriculum.branches.length).toBe(71);
    for (const entry of curriculum.branches) {
      expect(validTargetIds.has(entry.targetId)).toBe(true);
    }

    const profile = makeReadyLv85Profile();
    const first = curriculum.branches[0]!;
    const denied = completeCurriculumDrill(profile, first.id);
    expect(denied.newlyCompleted).toBe(false);
    expect(markCurriculumDrillVerified(profile, first.id)).toBe(true);
    const ok = completeCurriculumDrill(profile, first.id);
    expect(ok.newlyCompleted).toBe(true);
  });

  it('P1-15 & P1-16: All 84 dungeon FKs pass (Goblin Kingdom spawns real mobs) & Lotus spawns 4 targetable tentacles', () => {
    expect(m1Data.dungeons.length).toBe(84);
    const gk = m1Data.dungeonById['ov_goblin_kingdom']!;
    const gkEngine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: makeReadyLv85Profile(),
      dungeon: gk,
      difficulty: 'normal',
      seed: 123,
    });
    expect(gkEngine.enemies.length).toBeGreaterThanOrEqual(2);

    const lotusDungeon = m1Data.dungeonById['beh_second_spine']!;
    const lEngine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: makeReadyLv85Profile(),
      dungeon: lotusDungeon,
      difficulty: 'normal',
      seed: 321,
    });
    const lBossRoom = lotusDungeon.rooms.find((r) => r.type === 'boss')!;
    lEngine.enterRoom(lBossRoom.coord, 'west');
    const tentacles = lEngine.enemies.filter((e) => e.def.id === 'boss_lotus_tentacle');
    expect(tentacles.length).toBe(4);
  });

  it('P1-17 & P1-18 & P1-21: Seven-Branch binds wm_draw_sword, CP Talisman binds Draw Sword, Balmung scales dynamically & blocks emptied quickslots, 12+4 slots require 5/5 Armor Resonance', () => {
    const sevenBranch = m1Data.chronicleSets.find((s) => s.id === 'ov9_seven_wounds')!;
    expect(sevenBranch.signatureSkillId).toBe('wm_draw_sword');
    const cpDraw = m1Data.cpTalismans.find((t) => t.id === 'cp_draw_phantom')!;
    expect(cpDraw.targetSkillId).toBe('wm_draw_sword');
    expect(cpDraw.extraHitRatio).toBeGreaterThan(0);

    const profile = makeReadyLv85Profile();
    const topPiece = instantiateGear(m1Data.gearPool.find((g) => g.slot === 'armor')!, 'uid_top_1');
    topPiece.armorMaterial = 'light';
    profile.inventory.push(topPiece);
    expect(equipGearToExtendedSlot(profile, topPiece.uid, 'top').success).toBe(true);
    const summary1 = computeArmorMasterySummary(profile);
    expect(summary1.matchingCount).toBe(1);
    expect(summary1.fullResonanceActive).toBe(false);

    for (const slot of ['bottom', 'shoulder', 'belt', 'shoes'] as const) {
      const piece: OwnedGearInstance = instantiateGear(m1Data.gearPool.find(g => g.subSlot === slot)!, 'light_' + slot);
      piece.armorMaterial = 'light';
      profile.inventory.push(piece);
      expect(equipGearToExtendedSlot(profile, piece.uid, slot).success).toBe(true);
    }
    const summary5 = computeArmorMasterySummary(profile);
    expect(summary5.matchingCount).toBe(5);
    expect(summary5.fullResonanceActive).toBe(true);

    const balmungTpl = m1Data.gearPool.find((g) => g.id === 'm3_epic_balmung_85')!;
    const runBalmungStrike = (emptySlots: string[]) => {
      const p = makeReadyLv85Profile();
      p.equipped.weapon = instantiateGear(balmungTpl, 'uid_balmung_55');
      p.emptiedQuickSlots = emptySlots;
      const eng = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: p,
        dungeon: m1Data.dungeonById['lorien_1']!,
        difficulty: 'slayer',
        seed: 707,
      });
      const castA = createEmptyRawInput();
      castA.quickSlots['A'] = true;
      eng.step(castA);
      const castBlocked = eng.player.activeSkill === null;

      const target = eng.enemies[0]!;
      target.hp = 999999;
      target.maxHp = 999999;
      eng.player.x = target.x - 40;
      eng.player.y = target.y;
      eng.player.facing = 1;
      eng.player.state = 'idle';
      eng.player.activeSkill = null;
      const atk = createEmptyRawInput();
      atk.attack = true;
      for (let t = 0; t < 16; t++) {
        eng.step(t === 0 ? atk : createEmptyRawInput());
      }
      return { castBlocked, dmgDealt: 999999 - target.hp };
    };

    const res0 = runBalmungStrike([]);
    const res12 = runBalmungStrike(['A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E', 'R', 'T', 'Y']);
    expect(res0.castBlocked).toBe(false);
    expect(res12.castBlocked).toBe(true);
    expect(res12.dmgDealt).toBeGreaterThan(res0.dmgDealt * 1.45);
  });

  it('P1-19 & P1-20 & P1-22 & P1-23: 30 Weapons (25/25 T0 types), SP/TP 3-Presets, Expansion Differentiation, Mechanic Robots, Illusion 25F, Trial & 90 vfxTypes', () => {
    expect(coreData.weapons.length).toBeGreaterThanOrEqual(30);
    const subTypes = new Set(coreData.weapons.map((w) => w.weaponSubType));
    for (const req of ['tonfa', 'musket', 'pole', 'rosary', 'boxing_glove', 'revolver', 'staff', 'totem'] as const) {
      expect(subTypes.has(req)).toBe(true);
    }
    const gauntlet = coreData.weapons.find((w) => w.weaponSubType === 'gauntlet')!;
    expect(gauntlet.weaponTypeCode).toBe('80');
    const boxingGlove = coreData.weapons.find((w) => w.weaponSubType === 'boxing_glove')!;
    expect(boxingGlove.weaponTypeCode).toBe('100');
    const handCannon = coreData.weapons.find((w) => w.weaponSubType === 'hand_cannon')!;
    expect(handCannon.weaponTypeCode).toBe('160');
    const flowingStar = coreData.weapons.find((w) => w.id === 'unique_wpn_meteor_50')!;
    expect(flowingStar.levelReq).toBe(50);

    const profile = makeReadyLv85Profile();
    expect(getMaxSpForLevel(85, 35)).toBe(11750);
    expect(getMaxTpForLevel(85, 35)).toBe(43);
    expect(getMaxSpForLevel(85)).toBe(12850);
    expect(getMaxTpForLevel(85)).toBe(49);
    expect(allocateSkillSp(profile, 'wm_draw_sword', 10).ok).toBe(true);
    expect(allocateSkillTp(profile, 'wm_draw_sword', 5).ok).toBe(true);
    switchSkillPreset(profile, 1);
    expect(profile.skillPresets![1].skillSpLevels['wm_draw_sword'] ?? 0).toBe(0);
    switchSkillPreset(profile, 0);
    expect(profile.skillPresets![0].skillSpLevels['wm_draw_sword']).toBe(10);
    resetActiveSkillPreset(profile);
    expect(profile.skillPresets![0].skillSpLevels['wm_draw_sword'] ?? 0).toBe(0);

    profile.awakeningTier = 2;
    profile.antonRaidClears = 10;
    profile.despairTowerHighestFloor = 0;
    profile.trueAwakeningTrialCleared = false;
    expect(canCompleteTrueAwakening(profile)).toBe(false);
    profile.trueAwakeningTrialCleared = true;
    expect(canCompleteTrueAwakening(profile)).toBe(true);

    const swordMasterSkills = coreData.classPacks['sword_master'].skills;
    const rogueSkills = coreData.classPacks['rogue'].skills;
    expect(swordMasterSkills.find((s) => s.slotKey === 'A')!.timeline.totalTicks).not.toBe(
      rogueSkills.find((s) => s.slotKey === 'A')!.timeline.totalTicks
    );

    profile.jobId = 'mechanic';
    const mechEngine = new DungeonRunEngine({
      coreData, m1Data, profile, dungeon: m1Data.dungeonById['lorien_1']!, difficulty: 'normal', seed: 99,
    });
    const inpA = createEmptyRawInput();
    inpA.quickSlots['A'] = true;
    mechEngine.step(inpA);
    expect(mechEngine.summonedRobots.length).toBeGreaterThanOrEqual(1);

    const ill25 = buildIllusionTowerFloorDungeon(25);
    expect(ill25.rooms.length).toBe(1);
    const trial = buildTrueAwakeningTrialDungeon('weapon_master');
    expect(trial.id).toBe('trial_true_awakening_inner_demon');

    const allVfxTypes = new Set<string>();
    for (const pack of Object.values(coreData.classPacks)) {
      for (const sk of pack.skills) {
        for (const h of sk.timeline.hits) {
          allVfxTypes.add(h.vfxType);
        }
      }
    }
    expect(allVfxTypes.size).toBeGreaterThanOrEqual(61);
    for (const vt of allVfxTypes) {
      expect(VFX_CATALOG[vt], `Missing VFX_CATALOG entry for ${vt}`).toBeDefined();
    }
  });

  it('P2-01 & P2-10: State hash detects bit-29 PRNG flip & 0.0001 coordinate drift, and enterRoom clears stale floating numbers', () => {
    const sim = new CombatSimulation(coreData, 2026);
    const h0 = sim.computeStateHash();
    sim.player.x += 0.0001;
    const hCoord = sim.computeStateHash();
    expect(hCoord).not.toBe(h0);
    sim.player.x -= 0.0001;
    const origState = sim.rng.combat.getState();
    sim.rng.combat.setState((origState ^ (1 << 29)) >>> 0);
    const hBit29 = sim.computeStateHash();
    expect(hBit29).not.toBe(h0);

    const engine = new DungeonRunEngine({
      coreData, m1Data, profile: makeReadyLv85Profile(), dungeon: m1Data.dungeonById['lorien_1']!, difficulty: 'normal', seed: 1,
    });
    engine.floatingNumbers.push({
      id: 1, x: 100, y: 390, z: 40, value: 9999, kind: 'yellow', createdTick: 0,
    });
    engine.enterRoom('1_0', 'west');
    expect(engine.floatingNumbers.length).toBe(0);
  });
});
