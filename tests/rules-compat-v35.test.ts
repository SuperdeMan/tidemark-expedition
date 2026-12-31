import { describe, expect, it } from 'vitest';
import {
  CURRENT_WEAPON_RULES,
  CombatSimulation,
  DEFAULT_PLAY_OPTIONS,
  DualSlotSaveManager,
  DungeonRunEngine,
  LocalDuelEngine,
  MAX_SUPPORTED_WEAPON_RULES,
  MemoryStorageAdapter,
  buildArenaMatchDungeon,
  buildSampleArenaReplay,
  createDefaultAccountState,
  createEmptyDuelInput,
  createEmptyRawInput,
  createStarterProfile,
  decodeDuelInputMask,
  encodeDuelInputMask,
  hydrateProfileDefaults,
  loadM1CampaignData,
  loadValidatedGameData,
  normalizeLockedManualSkills,
  normalizePlayOptions,
  recordLocalDuelMatch,
  resolveArenaReplayPlan,
  validateLocalDuelReplay,
  verifyArenaReplayDeterminism,
  verifyLocalDuelReplay,
  type EnemyStatusBuildupEntry,
  type RawInputState,
  type V35ClassMechanicSnapshot,
  type WeaponRules,
} from '@core/index';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function mkInput(overrides: Partial<RawInputState> & { quickSlots?: Record<string, boolean> } = {}): RawInputState {
  return {
    ...createEmptyRawInput(),
    ...overrides,
    quickSlots: { ...(overrides.quickSlots ?? {}) },
  };
}

// =============================================================================
// Hardcoded V34 (1.0.15 / commit 7f01dcc) deterministic baselines captured
// BEFORE promoting CURRENT_WEAPON_RULES from 34 -> 35. Never compute dynamically!
// =============================================================================
const PINNED_V34_BASELINES = {
  dojoAsuraCharge: {
    hash: '2131d168',
    enemyHp: 451910,
    totalDamage: 398090,
    maxCombo: 10,
    seals: 4,
  },
  dojoWmRekka: {
    hash: 'fe038b3d',
    enemyHp: 797338,
    totalDamage: 52662,
    maxCombo: 2,
    px: 436.17,
    facing: -1 as const,
  },
  dojoRangerSlide: {
    hash: 'b0b306a2',
    enemyHp: 831488,
    totalDamage: 18512,
    px: 391.36,
  },
  dojoFreezeShatter: {
    hash: '88199081',
    enemyHp: 615095,
    totalDamage: 234905,
    shatterEvents: 1,
    statuses: [] as string[],
  },
  dungeonAsura: {
    hash: '846df73e',
    playerHp: 36585,
    playerMp: 26670,
    tick: 180,
    enemyHps: [] as number[],
    maxCombo: 2,
  },
  arenaReplay: {
    status: 'matched' as const,
    hash60Hz: 'd083a0e2',
    hash144Hz: 'd083a0e2',
  },
  localDuel: {
    rules: 34 as const,
    finalStateHash: 'b6ceee2e',
    p1Hp: 100000,
    p2Hp: 100000,
    p1PeakZ: 103.5,
    p2PeakZ: 103.5,
  },
} as const;

describe('Wave A · V34 (rules=34) Zero-Drift Hardcoded Baselines', () => {
  it('preserves exact bit-for-bit V34 Dojo behaviors (Asura H charge, WM 5-stage Rekka, Ranger slide, Freeze shatter)', () => {
    // 1. Asura H charged wave
    const simAsura = new CombatSimulation(core, 35001, 34);
    simAsura.switchClass('asura');
    simAsura.spawnTarget('dojo_goblin_light');
    simAsura.aiAttackEnabled = false;
    simAsura.discipline.seals = 3;
    simAsura.player.x = 320;
    simAsura.enemy.x = 540;
    for (let t = 0; t < 120; t++) {
      simAsura.step(t < 38 ? mkInput({ quickSlots: { H: true } }) : EMPTY);
    }
    expect({
      hash: simAsura.computeStateHash(),
      enemyHp: simAsura.enemy.hp,
      totalDamage: simAsura.dpsMetrics.totalDamage,
      maxCombo: simAsura.dpsMetrics.maxCombo,
      seals: simAsura.discipline.seals,
    }).toEqual(PINNED_V34_BASELINES.dojoAsuraCharge);

    // 2. Weapon Master D lightsabre 5-stage triple slash with turn
    const simWm = new CombatSimulation(core, 35002, 34);
    simWm.switchClass('weapon_master');
    simWm.equipWeapon(core.weapons.find((w) => w.weaponSubType === 'lightsabre')!.id);
    simWm.spawnTarget('dojo_goblin_light');
    simWm.aiAttackEnabled = false;
    simWm.player.x = 340;
    simWm.enemy.x = 460;
    for (let t = 0; t < 90; t++) {
      const tapD = t === 0 || t === 10 || t === 20 || t === 30 || t === 40;
      const turnLeft = t >= 20 && t < 30;
      simWm.step(mkInput({ left: turnLeft, quickSlots: tapD ? { D: true } : {} }));
    }
    expect({
      hash: simWm.computeStateHash(),
      enemyHp: simWm.enemy.hp,
      totalDamage: simWm.dpsMetrics.totalDamage,
      maxCombo: simWm.dpsMetrics.maxCombo,
      px: Math.round(simWm.player.x * 100) / 100,
      facing: simWm.player.facing,
    }).toEqual(PINNED_V34_BASELINES.dojoWmRekka);

    // 3. Ranger dash slide
    const simRanger = new CombatSimulation(core, 35003, 34);
    simRanger.switchClass('ranger');
    simRanger.spawnTarget('dojo_goblin_light');
    simRanger.aiAttackEnabled = false;
    simRanger.player.x = 320;
    simRanger.enemy.x = 440;
    for (let t = 0; t < 60; t++) {
      if (t === 0 || t === 2) simRanger.step(mkInput({ right: true }));
      else if (t === 1) simRanger.step(EMPTY);
      else if (t === 3 || t === 4) simRanger.step(mkInput({ right: true, attack: true }));
      else simRanger.step(EMPTY);
    }
    expect({
      hash: simRanger.computeStateHash(),
      enemyHp: simRanger.enemy.hp,
      totalDamage: simRanger.dpsMetrics.totalDamage,
      px: Math.round(simRanger.player.x * 100) / 100,
    }).toEqual(PINNED_V34_BASELINES.dojoRangerSlide);

    // 4. Freeze -> Fire shatter
    const simFreeze = new CombatSimulation(core, 35004, 34);
    simFreeze.switchClass('asura');
    simFreeze.spawnTarget('dojo_goblin_light');
    simFreeze.aiAttackEnabled = false;
    simFreeze.player.x = 350;
    simFreeze.enemy.x = 470;
    simFreeze.enemy.statuses.push({
      type: 'freeze',
      displayName: '冰冻',
      remainingTicks: 180,
      tickTimer: 30,
      stacks: 1,
      damagePerTick: 0,
      remainingTriggers: 0,
      sourceElem: 'ice',
    });
    let shatterEvents = 0;
    for (let t = 0; t < 70; t++) {
      const evs = simFreeze.step(t === 2 ? mkInput({ quickSlots: { F: true } }) : EMPTY);
      shatterEvents += evs.filter((e) => e.type === 'shatter_reaction').length;
    }
    expect({
      hash: simFreeze.computeStateHash(),
      enemyHp: simFreeze.enemy.hp,
      totalDamage: simFreeze.dpsMetrics.totalDamage,
      shatterEvents,
      statuses: simFreeze.enemy.statuses.map((s) => s.type),
    }).toEqual(PINNED_V34_BASELINES.dojoFreezeShatter);
  });

  it('preserves exact bit-for-bit V34 Dungeon, Arena Replay, and LocalDuel gravity outputs', () => {
    // 1. Dungeon Asura Lorien (rules=34)
    const pA = createStarterProfile(world.gearPool, 'asura');
    pA.level = 85;
    pA.awakeningTier = 2;
    pA.materials.colorlessCubes = 999;
    const runA = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: pA,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35021,
      weaponRules: 34,
    });
    for (let t = 0; t < 180 && runA.status === 'playing'; t++) {
      const input = createEmptyRawInput();
      const e = runA.enemies.find((en) => en.hp > 0) ?? runA.enemies[0];
      if (e) {
        input.left = runA.player.x > e.x + 55;
        input.right = runA.player.x < e.x - 55;
        input.up = runA.player.y > e.y + 10;
        input.down = runA.player.y < e.y - 10;
      }
      if (t === 15) input.quickSlots.D = true;
      else if (t === 55) input.quickSlots.F = true;
      else if (t >= 95 && t <= 115) input.quickSlots.H = true;
      else if (t === 145) input.quickSlots.A = true;
      else if (t % 7 === 0) input.attack = true;
      runA.step(input);
    }
    expect({
      hash: runA.computeArenaStateHash(),
      playerHp: runA.player.hp,
      playerMp: runA.player.mp,
      tick: runA.tick,
      enemyHps: runA.enemies.map((e) => e.hp),
      maxCombo: runA.maxCombo,
    }).toEqual(PINNED_V34_BASELINES.dungeonAsura);

    // 2. Arena Replay (explicit rules=34; pin V34 finalStateHash and clear V35-computed live totals)
    const arenaRec = {
      ...buildSampleArenaReplay(core, 'weapon_master', 1, 35031),
      weaponRules: 34 as WeaponRules,
      finalStateHash: PINNED_V34_BASELINES.arenaReplay.hash60Hz,
      liveTotalDamage: undefined,
      liveMaxCombo: undefined,
    };
    const arenaVer = verifyArenaReplayDeterminism(core, arenaRec, world);
    expect(arenaVer.status).toBe(PINNED_V34_BASELINES.arenaReplay.status);
    expect(arenaVer.bitExactMatch).toBe(true);
    expect(arenaVer.crossHzMatch).toBe(true);
    expect(arenaVer.hash60Hz).toBe(PINNED_V34_BASELINES.arenaReplay.hash60Hz);
    expect(arenaVer.hash144Hz).toBe(PINNED_V34_BASELINES.arenaReplay.hash144Hz);

    // 3. LocalDuel V34 Gravity + Dash + Backstep (explicit rules=34)
    const seat1Script: Array<[number, number]> = [
      [0, encodeDuelInputMask({ ...createEmptyDuelInput(), right: true })],
      [2, encodeDuelInputMask({ ...createEmptyDuelInput(), jump: true, right: true })],
      [10, encodeDuelInputMask({ ...createEmptyDuelInput(), attack: true })],
      [35, encodeDuelInputMask({ ...createEmptyDuelInput(), skillZ: true })],
      [60, encodeDuelInputMask({ ...createEmptyDuelInput(), slotA: true })],
      [90, 0],
    ];
    const seat2Script: Array<[number, number]> = [
      [0, encodeDuelInputMask({ ...createEmptyDuelInput(), left: true })],
      [4, encodeDuelInputMask({ ...createEmptyDuelInput(), down: true, jump: true })],
      [28, encodeDuelInputMask({ ...createEmptyDuelInput(), jump: true, left: true })],
      [50, encodeDuelInputMask({ ...createEmptyDuelInput(), attack: true })],
      [80, 0],
    ];
    const duelRec = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'ranger',
      seed: 35041,
      rules: 34,
      totalTicks: 120,
      seat1Script,
      seat2Script,
    });
    const duelVer = verifyLocalDuelReplay(core, duelRec);
    expect(duelVer.valid).toBe(true);
    expect(duelVer.deterministic).toBe(true);
    expect(duelRec.rules).toBe(PINNED_V34_BASELINES.localDuel.rules);
    expect(duelRec.finalStateHash).toBe(PINNED_V34_BASELINES.localDuel.finalStateHash);
    expect(duelVer.hashesByHz).toEqual({
      30: PINNED_V34_BASELINES.localDuel.finalStateHash,
      60: PINNED_V34_BASELINES.localDuel.finalStateHash,
      120: PINNED_V34_BASELINES.localDuel.finalStateHash,
      144: PINNED_V34_BASELINES.localDuel.finalStateHash,
    });

    const duelEng = new LocalDuelEngine({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'ranger',
      seed: 35041,
      weaponRules: 34,
    });
    let p1PeakZ = 0;
    let p2PeakZ = 0;
    for (let t = 0; t < 120; t++) {
      const m1 = t < 2 ? seat1Script[0]![1]
        : t < 10 ? seat1Script[1]![1]
        : t < 35 ? seat1Script[2]![1]
        : t < 60 ? seat1Script[3]![1]
        : t < 90 ? seat1Script[4]![1] : 0;
      const m2 = t < 4 ? seat2Script[0]![1]
        : t < 28 ? seat2Script[1]![1]
        : t < 50 ? seat2Script[2]![1]
        : t < 80 ? seat2Script[3]![1] : 0;
      duelEng.step(decodeDuelInputMask(m1), decodeDuelInputMask(m2));
      if (duelEng.p1.z > p1PeakZ) p1PeakZ = Math.round(duelEng.p1.z * 100) / 100;
      if (duelEng.p2.z > p2PeakZ) p2PeakZ = Math.round(duelEng.p2.z * 100) / 100;
    }
    expect(duelEng.computeStateHash()).toBe(PINNED_V34_BASELINES.localDuel.finalStateHash);
    expect(duelEng.p1.hp).toBe(PINNED_V34_BASELINES.localDuel.p1Hp);
    expect(duelEng.p2.hp).toBe(PINNED_V34_BASELINES.localDuel.p2Hp);
    expect(p1PeakZ).toBe(PINNED_V34_BASELINES.localDuel.p1PeakZ);
    expect(p2PeakZ).toBe(PINNED_V34_BASELINES.localDuel.p2PeakZ);
  });
});

describe('Wave A · V35 Version Gate, Precedence, Future (>MAX) Rejection & Frozen Shared Interfaces', () => {
  it('promotes CURRENT_WEAPON_RULES to 36 (MAX_SUPPORTED_WEAPON_RULES 36), preserves <=35 precedence, and rejects >=37', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);

    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const profile = createStarterProfile(world.gearPool, 'weapon_master');
    profile.level = 85;
    sm.saveProfile(profile);

    // 1. Fresh runs default to V36
    const freshDungeon = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35100,
    });
    expect(freshDungeon.weaponRules).toBe(36);
    const freshDojo = new CombatSimulation(core, 35100);
    expect(freshDojo.weaponRules).toBe(36);
    const freshDuel = new LocalDuelEngine({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'ranger',
      seed: 35100,
    });
    expect(freshDuel.weaponRules).toBe(36);

    // 1b. Historical V35 explicit rules stay V35 on all three engines
    expect(
      new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 35100,
        weaponRules: 35,
      }).weaponRules,
    ).toBe(35);
    expect(new CombatSimulation(core, 35100, 35).weaponRules).toBe(35);
    expect(
      new LocalDuelEngine({
        coreData: core,
        p1JobId: 'weapon_master',
        p2JobId: 'ranger',
        seed: 35100,
        weaponRules: 35,
      }).weaponRules,
    ).toBe(35);

    // 2. V34 room snapshot resumes at V34; explicit param overrides snapshot; missing weaponRules -> 8
    const r34 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35101,
      saveManager: sm,
      weaponRules: 34,
    });
    const snap34 = r34.buildRoomSnapshot();
    expect(snap34.weaponRules).toBe(34);
    const resumed34 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35101,
      saveManager: sm,
      resumeSnapshot: snap34,
    });
    expect(resumed34.weaponRules).toBe(34);

    const overrideTo33 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35101,
      saveManager: sm,
      resumeSnapshot: snap34,
      weaponRules: 33,
    });
    expect(overrideTo33.weaponRules).toBe(33);

    const snapNoVersion = structuredClone(snap34);
    delete snapNoVersion.weaponRules;
    const resumedNoVer = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35101,
      saveManager: sm,
      resumeSnapshot: snapNoVersion,
    });
    expect(resumedNoVer.weaponRules).toBe(8);

    // 3. Ranked arena non-replay resume upgrades V34 snapshot to current V36
    const arena34 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 35102,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 34,
    });
    const arenaSnap34 = arena34.buildRoomSnapshot();
    const rankedResumed = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 35102,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
      resumeSnapshot: arenaSnap34,
    });
    expect(rankedResumed.weaponRules).toBe(36);

    // 4. Explicit weaponRules 36 is accepted; reject future version 37 across Dungeon, ArenaReplay, and LocalDuelReplay
    const candidate36 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35101,
      saveManager: sm,
      weaponRules: 36,
    });
    expect(candidate36.weaponRules).toBe(36);

    const futureSnap37 = { ...snap34, weaponRules: 37 as unknown as WeaponRules };
    expect(
      () =>
        new DungeonRunEngine({
          coreData: core,
          m1Data: world,
          profile,
          dungeon: world.dungeonById.lorien_1,
          difficulty: 'normal',
          seed: 35101,
          saveManager: sm,
          resumeSnapshot: futureSnap37,
        }),
    ).toThrow(/v37/);

    // Dungeon: explicit historical V35 snapshot resumes at V35 (still legal after the default switch)
    const snap35 = { ...snap34, weaponRules: 35 as WeaponRules };
    expect(
      new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 35101,
        saveManager: sm,
        resumeSnapshot: snap35,
      }).weaponRules,
    ).toBe(35);

    const sampleArena = buildSampleArenaReplay(core, 'weapon_master', 1, 35103);
    expect(sampleArena.weaponRules).toBe(36);
    const futureArena37 = { ...sampleArena, weaponRules: 37 as unknown as WeaponRules };
    expect(resolveArenaReplayPlan(futureArena37, world, core).canPlay).toBe(false);
    expect(verifyArenaReplayDeterminism(core, futureArena37, world).status).toBe('unverifiable');
    // ArenaReplay: a genuinely recorded historical rules=35 sample stays playable and bit-exact
    const draftArena35 = {
      ...sampleArena,
      id: `${sampleArena.id}_r35`,
      weaponRules: 35 as WeaponRules,
      finalStateHash: '',
      liveTotalDamage: undefined,
      liveMaxCombo: undefined,
    };
    const recordedArena35 = verifyArenaReplayDeterminism(core, draftArena35, world);
    const sampleArena35 = {
      ...draftArena35,
      finalStateHash: recordedArena35.hash60Hz,
      liveTotalDamage: recordedArena35.totalDamage,
      liveMaxCombo: recordedArena35.maxCombo,
    };
    expect(sampleArena35.weaponRules).toBe(35);
    expect(resolveArenaReplayPlan(sampleArena35, world, core).canPlay).toBe(true);
    const arena35Ver = verifyArenaReplayDeterminism(core, sampleArena35, world);
    expect(arena35Ver.status).toBe('matched');
    expect(arena35Ver.bitExactMatch).toBe(true);
    expect(arena35Ver.crossHzMatch).toBe(true);

    const duelRec36 = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 35104,
      totalTicks: 30,
      seat1Script: [[0, 0]],
      seat2Script: [[0, 0]],
    });
    expect(duelRec36.rules).toBe(36);
    expect(validateLocalDuelReplay(duelRec36, core).valid).toBe(true);
    expect(validateLocalDuelReplay({ ...duelRec36, rules: 37 }, core).valid).toBe(false);
    // LocalDuelReplay: a genuinely recorded historical rules=35 match stays valid and deterministic
    const duelRec35 = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 35104,
      rules: 35,
      totalTicks: 30,
      seat1Script: [[0, 0]],
      seat2Script: [[0, 0]],
    });
    expect(duelRec35.rules).toBe(35);
    expect(validateLocalDuelReplay(duelRec35, core).valid).toBe(true);
    expect(verifyLocalDuelReplay(core, duelRec35).deterministic).toBe(true);
  });

  it('freezes V35 shared read-only types and backward-compatible lockedManualSkills & worldToy persistence', () => {
    // 1. Compile-time + runtime validation of EnemyStatusBuildupEntry & V35ClassMechanicSnapshot
    const buildup: EnemyStatusBuildupEntry = {
      status: 'freeze',
      value: 64,
      threshold: 100,
    };
    expect(buildup).toEqual({ status: 'freeze', value: 64, threshold: 100 });

    const mech: V35ClassMechanicSnapshot = {
      leapRemainingTicks: 900,
      leapCooldownTicks: 1800,
      monkStance: 'ducking',
      monkStanceTicks: 18,
      swordMasterElement: 'ice',
      swordMasterCancelCharges: 3,
      swordMasterCancelMax: 5,
      elvenChainStep: 4,
      elvenChainWindowTicks: 42,
      elvenChainCursor: 0.62,
      elvenChainSweetMin: 0.45,
      elvenChainSweetMax: 0.72,
      darkKnightStage: 5,
      darkKnightStageMult: 1.8,
      darkKnightWindowTicks: 60,
      rogueComboStars: 5,
      rogueHitEndReady: true,
      vanguardImpactCharges: 2,
      vanguardImpactMax: 3,
      vagabondQiStacks: 5,
      kunoichiSealChargeRatio: 0.8,
      kunoichiRecordedCount: 4,
      worldToyCount: 3,
      worldToyCooldownTicks: 0,
      cleanseImmunityTicks: 360,
    };
    expect(mech.monkStance).toBe('ducking');
    expect(mech.elvenChainStep).toBe(4);
    expect(mech.rogueComboStars).toBe(5);

    // 2. lockedManualSkills normalization & backward-compatible account load/save
    // Omitted when empty so legacy PlayOptions shape stays exact; consumers default via ?? [].
    expect(DEFAULT_PLAY_OPTIONS.lockedManualSkills).toBeUndefined();
    expect(normalizeLockedManualSkills(undefined)).toEqual([]);
    expect(normalizeLockedManualSkills([' asura_h ', '', 42, 'wm_triple_slash', 'asura_h'])).toEqual([
      'asura_h',
      'wm_triple_slash',
    ]);
    const legacyOpts = normalizePlayOptions({ effects: 70 });
    expect(legacyOpts.lockedManualSkills).toBeUndefined();
    expect('lockedManualSkills' in legacyOpts).toBe(false);

    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const starter = createStarterProfile(world.gearPool, 'asura');
    expect(starter.consumables.worldToy).toBe(3);

    // Legacy account without playOptions.lockedManualSkills hydrates cleanly without injecting empty key
    const legacyAcct = createDefaultAccountState(starter);
    delete legacyAcct.playOptions;
    sm.saveAccount(legacyAcct);
    const loadedLegacyAcct = sm.loadAccount().data!;
    expect(loadedLegacyAcct.playOptions?.lockedManualSkills).toBeUndefined();

    // Custom lockedManualSkills persists cleanly across reload, and clearing back to [] omits the key
    loadedLegacyAcct.playOptions = normalizePlayOptions({
      ...loadedLegacyAcct.playOptions,
      lockedManualSkills: ['asura_h', 'wm_raging_dragon', 'asura_h'],
    });
    sm.saveAccount(loadedLegacyAcct);
    expect(sm.loadAccount().data?.playOptions?.lockedManualSkills).toEqual(['asura_h', 'wm_raging_dragon']);
    loadedLegacyAcct.playOptions = normalizePlayOptions({
      ...loadedLegacyAcct.playOptions,
      lockedManualSkills: [],
    });
    sm.saveAccount(loadedLegacyAcct);
    expect(sm.loadAccount().data?.playOptions?.lockedManualSkills).toBeUndefined();

    // 3. Legacy character profile without consumables.worldToy hydrates to 3; explicit 0 is preserved
    const legacyProfile = structuredClone(starter);
    delete legacyProfile.consumables.worldToy;
    hydrateProfileDefaults(legacyProfile);
    expect(legacyProfile.consumables.worldToy).toBe(3);

    const zeroToyProfile = structuredClone(starter);
    zeroToyProfile.consumables.worldToy = 0;
    sm.saveProfile(zeroToyProfile);
    const reloadedZero = sm.loadProfile(zeroToyProfile.characterId).data!;
    expect(reloadedZero.consumables.worldToy).toBe(0);
  });
});
