import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CURRENT_WEAPON_RULES,
  CombatSimulation,
  DualSlotSaveManager,
  DungeonRunEngine,
  LocalDuelEngine,
  MAX_SUPPORTED_WEAPON_RULES,
  MemoryStorageAdapter,
  ProfessionActionController,
  applyPlayerStatusStruggleV34,
  applyStudioSkillOverride,
  applyV34SkillDataCorrection,
  buildArenaMatchDungeon,
  buildFairDuelFighterTemplate,
  buildSampleArenaReplay,
  cloneSkillDefinition,
  collectHitStatusRequestsV34,
  collectShatterSplashVictims,
  createEmptyDuelInput,
  createEmptyRawInput,
  createStarterProfile,
  encodeDuelInputMask,
  loadM1CampaignData,
  loadValidatedGameData,
  mirrorLocalDuelReplayInputs,
  readWorkshop,
  recordLocalDuelMatch,
  resolveArenaReplayPlan,
  resolveEnemyStatusResistV34,
  resolveFreezeShatterV34,
  switchActiveLineageClass,
  validateLocalDuelReplay,
  verifyArenaReplayDeterminism,
  verifyLocalDuelReplay,
  type ActiveStatusInstance,
  type ClassId,
  type CombatEvent,
  type RawInputState,
  type WeaponRules,
} from '@core/index';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();
const DUEL_EMPTY = createEmptyDuelInput();

function runDojoScenario(
  job: ClassId,
  targetId: string,
  seed: number,
  rules: WeaponRules,
  ticks: number,
  script: (t: number) => RawInputState,
) {
  const sim = new CombatSimulation(core, seed, rules);
  sim.switchClass(job);
  sim.spawnTarget(targetId);
  sim.aiAttackEnabled = targetId === 'dojo_mirror_apc';
  for (let t = 0; t < ticks; t++) {
    sim.step(script(t));
  }
  return {
    hash: sim.computeStateHash(),
    enemyHp: sim.enemy.hp,
    totalDamage: sim.dpsMetrics.totalDamage,
    maxCombo: sim.dpsMetrics.maxCombo,
    px: Math.round(sim.player.x * 100) / 100,
    py: Math.round(sim.player.y * 100) / 100,
    pz: Math.round(sim.player.z * 100) / 100,
    statuses: sim.enemy.statuses.map((s) => s.type),
  };
}

function runDungeonAsuraScenario(rules: WeaponRules) {
  const p = createStarterProfile(world.gearPool, 'asura');
  p.level = 85;
  p.awakeningTier = 2;
  p.materials.colorlessCubes = 999;
  const r = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile: p,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: 34021,
    weaponRules: rules,
  });
  for (let t = 0; t < 180 && r.status === 'playing'; t++) {
    const input = createEmptyRawInput();
    const e = r.enemies.find((en) => en.hp > 0) ?? r.enemies[0];
    if (e) {
      input.left = r.player.x > e.x + 55;
      input.right = r.player.x < e.x - 55;
      input.up = r.player.y > e.y + 10;
      input.down = r.player.y < e.y - 10;
    }
    if (t === 15) input.quickSlots.D = true;
    else if (t === 55) input.quickSlots.F = true;
    else if (t === 95) input.quickSlots.H = true;
    else if (t === 135) input.quickSlots.A = true;
    else if (t % 7 === 0) input.attack = true;
    r.step(input);
  }
  return {
    hash: r.computeArenaStateHash(),
    playerHp: r.player.hp,
    playerMp: r.player.mp,
    tick: r.tick,
    enemyHps: r.enemies.map((e) => e.hp),
    maxCombo: r.maxCombo,
  };
}

function runArenaElementalist(rules: WeaponRules) {
  const p = createStarterProfile(world.gearPool);
  p.level = 85;
  p.jobId = 'weapon_master';
  p.awakeningTier = 3;
  switchActiveLineageClass(p, 'elementalist', world.gearPool);
  p.assistMode = true;
  p.awakeningTier = 2;
  p.workshopLevels = readWorkshop({ enchanter: 8 });
  p.equipped.weapon!.enchantCardId = 'card_ferman_grandine';
  const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
  const r = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile: p,
    dungeon: buildArenaMatchDungeon(1),
    difficulty: 'normal',
    seed: 81400,
    weaponRules: rules,
    isArenaMatch: true,
    arenaTier: 1,
    saveManager: sm,
  });
  for (let tick = 0; tick < 2800 && r.status === 'playing'; tick++) {
    const input = createEmptyRawInput();
    const e = r.enemies[0];
    const a = r.player;
    input.left = a.x > e.x + 60;
    input.right = a.x < e.x - 60;
    input.up = a.y > e.y + 12;
    input.down = a.y < e.y - 12;
    if (tick % 5 === 0) input.quickSlots[['A', 'S', 'D', 'R', 'E', 'H', 'T'][Math.floor(tick / 5) % 7]] = true;
    input.attack = tick % 5 === 1;
    r.step(input);
  }
  const rec = r.arenaLastReplay!;
  const out = verifyArenaReplayDeterminism(core, rec, world);
  return {
    status: out.status,
    hash: out.hash60Hz,
    totalDamage: out.totalDamage,
    maxCombo: out.maxCombo,
    durationTicks: rec.durationTicks,
  };
}

// =============================================================================
// A0 · Hardcoded Authentic V33 Baseline Pinning (Captured BEFORE Upgrading to V34)
// =============================================================================
describe('WS-A A0 · Frozen V25/V26/V29/V33 Baseline Outputs (Zero Drift)', () => {
  it('matches exact Dojo baseline outputs for explicit rules 25, 26, 29, 33', () => {
    const expectedWm: Record<25 | 26 | 29 | 33, ReturnType<typeof runDojoScenario>> = {
      25: { hash: '613ffac0', enemyHp: 2268255, totalDamage: 131745, maxCombo: 7, px: 596.6, py: 390, pz: 0, statuses: ['electrocution'] },
      26: { hash: '613ffac0', enemyHp: 2268255, totalDamage: 131745, maxCombo: 7, px: 596.6, py: 390, pz: 0, statuses: ['electrocution'] },
      29: { hash: '2584a795', enemyHp: 2268255, totalDamage: 131745, maxCombo: 7, px: 596.6, py: 390, pz: 0, statuses: ['electrocution'] },
      33: { hash: '2584a795', enemyHp: 2268255, totalDamage: 131745, maxCombo: 7, px: 596.6, py: 390, pz: 0, statuses: ['electrocution'] },
    };
    const expectedAsura: Record<25 | 26 | 29 | 33, ReturnType<typeof runDojoScenario>> = {
      25: { hash: 'ae95ab9b', enemyHp: 17657172, totalDamage: 342828, maxCombo: 8, px: 395, py: 390, pz: 0, statuses: ['electrocution'] },
      26: { hash: 'fdcc9fb4', enemyHp: 17640102, totalDamage: 359898, maxCombo: 8, px: 395, py: 390, pz: 0, statuses: ['electrocution'] },
      29: { hash: '3fec595d', enemyHp: 17640102, totalDamage: 359898, maxCombo: 8, px: 395, py: 390, pz: 0, statuses: ['electrocution'] },
      33: { hash: '3fec595d', enemyHp: 17640102, totalDamage: 359898, maxCombo: 8, px: 395, py: 390, pz: 0, statuses: ['electrocution'] },
    };

    for (const r of [25, 26, 29, 33] as const) {
      const wm = runDojoScenario('weapon_master', 'dojo_mirror_apc', 34011, r, 160, (t) => {
        if (t < 20) return { ...EMPTY, right: true };
        if (t === 22) return { ...EMPTY, attack: true };
        if (t === 40) return { ...EMPTY, skillZ: true };
        if (t === 65) return { ...EMPTY, quickSlots: { A: true } };
        if (t === 95) return { ...EMPTY, quickSlots: { D: true } };
        if (t === 130) return { ...EMPTY, jump: true };
        return EMPTY;
      });
      expect(wm, `dojo wm rules=${r}`).toEqual(expectedWm[r]);

      const asura = runDojoScenario('asura', 'dojo_void_ferman', 34012, r, 160, (t) => {
        if (t < 15) return { ...EMPTY, right: true };
        if (t === 20) return { ...EMPTY, quickSlots: { D: true } };
        if (t === 65) return { ...EMPTY, quickSlots: { F: true } };
        if (t === 110) return { ...EMPTY, quickSlots: { H: true } };
        return EMPTY;
      });
      expect(asura, `dojo asura rules=${r}`).toEqual(expectedAsura[r]);
    }
  });

  it('matches exact Dungeon & Arena baseline outputs for explicit rules 25, 26, 29, 33', () => {
    const expectedDungeon: Record<25 | 26 | 29 | 33, ReturnType<typeof runDungeonAsuraScenario>> = {
      25: { hash: '9878481a', playerHp: 36585, playerMp: 26670, tick: 180, enemyHps: [558], maxCombo: 1 },
      26: { hash: '0ac7cd40', playerHp: 36585, playerMp: 26670, tick: 180, enemyHps: [558], maxCombo: 1 },
      29: { hash: '643c4f0d', playerHp: 36585, playerMp: 26670, tick: 180, enemyHps: [558], maxCombo: 1 },
      33: { hash: '643c4f0d', playerHp: 36585, playerMp: 26670, tick: 180, enemyHps: [558], maxCombo: 1 },
    };
    const expectedArena: Record<25 | 26 | 29 | 33, ReturnType<typeof runArenaElementalist>> = {
      25: { status: 'matched', hash: 'c01fae03', totalDamage: 425855, maxCombo: 2, durationTicks: 56 },
      26: { status: 'matched', hash: '503adf1e', totalDamage: 519254, maxCombo: 2, durationTicks: 57 },
      29: { status: 'matched', hash: '7143d0b5', totalDamage: 519254, maxCombo: 2, durationTicks: 57 },
      33: { status: 'matched', hash: '00ee4666', totalDamage: 871155, maxCombo: 5, durationTicks: 267 },
    };

    for (const r of [25, 26, 29, 33] as const) {
      expect(runDungeonAsuraScenario(r), `dungeon asura rules=${r}`).toEqual(expectedDungeon[r]);
      expect(runArenaElementalist(r), `arena elem rules=${r}`).toEqual(expectedArena[r]);
    }
  });

  it('matches exact LocalDuel baseline outputs for explicit rules 29 and 33, and missing-version replay fallback to v1', () => {
    const duelScript1: Array<[number, number]> = [
      [0, encodeDuelInputMask({ ...DUEL_EMPTY, right: true })],
      [20, encodeDuelInputMask({ ...DUEL_EMPTY, jump: true })],
      [22, encodeDuelInputMask({ ...DUEL_EMPTY, right: true })],
      [50, encodeDuelInputMask({ ...DUEL_EMPTY, right: true, skillZ: true })],
      [58, 0],
      [90, encodeDuelInputMask({ ...DUEL_EMPTY, slotS: true })],
      [100, 0],
      [130, encodeDuelInputMask({ ...DUEL_EMPTY, slotA: true })],
      [140, 0],
    ];
    const duelScript2: Array<[number, number]> = [
      [0, encodeDuelInputMask({ ...DUEL_EMPTY, left: true })],
      [48, encodeDuelInputMask({ ...DUEL_EMPTY, left: true, slotA: true })],
      [56, 0],
      [100, encodeDuelInputMask({ ...DUEL_EMPTY, attack: true })],
      [110, 0],
    ];

    for (const r of [29, 33] as const) {
      const rec = recordLocalDuelMatch({
        coreData: core,
        p1JobId: 'weapon_master',
        p2JobId: 'striker',
        seed: 34031,
        totalTicks: 180,
        seat1Script: duelScript1,
        seat2Script: duelScript2,
        rules: r,
      });
      expect(rec.finalStateHash, `duel rules=${r}`).toBe('c42974d2');
      expect(rec.winner).toBeNull();
      expect(rec.p1RemainingHp).toBe(93576);
      expect(rec.p2RemainingHp).toBe(92306);
      expect(verifyLocalDuelReplay(core, rec).deterministic).toBe(true);
    }

    // Missing weaponRules on legacy single-player dojo replay falls back to weaponRules = 1!
    const missingVerSample = buildSampleArenaReplay(core, 'striker', 1, 20261209);
    delete (missingVerSample as { weaponRules?: WeaponRules }).weaponRules;
    missingVerSample.finalStateHash = '201a8c53';
    missingVerSample.liveTotalDamage = 1635336;
    missingVerSample.liveMaxCombo = 4;
    const missingVerVerify = verifyArenaReplayDeterminism(core, missingVerSample);
    expect(missingVerVerify.status).toBe('matched');
    expect(missingVerVerify.hash60Hz).toBe('201a8c53');
    expect(missingVerVerify.hash144Hz).toBe('201a8c53');
    expect(missingVerVerify.totalDamage).toBe(1635336);
    expect(missingVerVerify.maxCombo).toBe(4);
  });
});

// =============================================================================
// A1 · Version Gate, Door Precedence, Future Rejection & Frozen Shared Interfaces
// =============================================================================
describe('WS-A A1 · Version Gate, Room-Door Precedence & Future Rejection', () => {
  it('promotes CURRENT/MAX_SUPPORTED_WEAPON_RULES (>=34) and enforces door precedence & >MAX rejection', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);

    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const profile = createStarterProfile(world.gearPool, 'weapon_master');
    profile.level = 85;
    sm.saveProfile(profile);

    // 1. Fresh run defaults to CURRENT_WEAPON_RULES
    const fresh = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 34100,
    });
    expect(fresh.weaponRules).toBe(CURRENT_WEAPON_RULES);

    // 2. Explicit param overrides snapshot version on non-ranked resume
    const r33 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 34101,
      saveManager: sm,
      weaponRules: 33,
    });
    const snap33 = r33.buildRoomSnapshot();
    expect(snap33.weaponRules).toBe(33);
    const resumed33 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 34101,
      saveManager: sm,
      resumeSnapshot: snap33,
    });
    expect(resumed33.weaponRules).toBe(33);

    const explicitOverride = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 34101,
      saveManager: sm,
      resumeSnapshot: snap33,
      weaponRules: 29,
    });
    expect(explicitOverride.weaponRules).toBe(29);

    // 3. Legacy snapshot missing weaponRules defaults to 8
    const snapNoVer = structuredClone(snap33);
    delete snapNoVer.weaponRules;
    const resumedLegacy = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 34101,
      saveManager: sm,
      resumeSnapshot: snapNoVer,
    });
    expect(resumedLegacy.weaponRules).toBe(8);

    // 4. Ranked arena non-replay resume ALWAYS upgrades to CURRENT_WEAPON_RULES
    const arena33 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 34102,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 33,
    });
    const arenaSnap = arena33.buildRoomSnapshot();
    const rankedResumed = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 34102,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
      resumeSnapshot: arenaSnap,
    });
    expect(rankedResumed.weaponRules).toBe(CURRENT_WEAPON_RULES);

    // 5. Reject future versions > MAX_SUPPORTED_WEAPON_RULES across DungeonRunEngine, ArenaReplay, and LocalDuelReplay
    const futureRule = (MAX_SUPPORTED_WEAPON_RULES + 1) as unknown as WeaponRules;
    const futureSnap = { ...snap33, weaponRules: futureRule };
    expect(
      () =>
        new DungeonRunEngine({
          coreData: core,
          m1Data: world,
          profile,
          dungeon: world.dungeonById.lorien_1,
          difficulty: 'normal',
          seed: 34101,
          saveManager: sm,
          resumeSnapshot: futureSnap,
        }),
    ).toThrow(new RegExp(`v${MAX_SUPPORTED_WEAPON_RULES + 1}`));

    const sample = buildSampleArenaReplay(core, 'weapon_master', 1, 34103);
    const futureArena = { ...sample, weaponRules: futureRule };
    expect(resolveArenaReplayPlan(futureArena, world, core).canPlay).toBe(false);
    expect(verifyArenaReplayDeterminism(core, futureArena, world).status).toBe('unverifiable');

    const duelRec = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 34104,
      totalTicks: 30,
      seat1Script: [[0, 0]],
      seat2Script: [[0, 0]],
    });
    expect(duelRec.rules).toBe(CURRENT_WEAPON_RULES);
    expect(validateLocalDuelReplay(duelRec, core).valid).toBe(true);
    expect(validateLocalDuelReplay({ ...duelRec, rules: MAX_SUPPORTED_WEAPON_RULES + 1 }, core).valid).toBe(false);
    expect(validateLocalDuelReplay({ ...duelRec, rules: 28 }, core).valid).toBe(false);

    // 6. Compile-time + runtime check on frozen V34 shared types
    const st: ActiveStatusInstance = {
      type: 'freeze',
      displayName: '冰冻',
      translatedFrom: undefined,
      remainingTicks: 180,
      tickTimer: 30,
      stacks: 1,
      damagePerTick: 0,
      remainingTriggers: 0,
      sourceElem: 'ice',
      frozenAtTick: 10,
      frozenFacing: 1,
      frozenSourceState: 'walk',
      freezeHitCount: 0,
      freezeBreakThreshold: 5,
    };
    const evs: CombatEvent[] = [
      { tick: 1, type: 'charge_tier_up' },
      { tick: 2, type: 'rekka_stage' },
      { tick: 3, type: 'grab_confirm' },
      { tick: 4, type: 'grab_cannon' },
      { tick: 5, type: 'status_struggle_pulse' },
      { tick: 6, type: 'guard_block' },
      { tick: 7, type: 'parry_success' },
      { tick: 8, type: 'shatter_reaction', radiusPx: 120, value: 500 },
    ];
    expect(st.freezeBreakThreshold).toBe(5);
    expect(evs.find((e) => e.type === 'shatter_reaction')?.radiusPx).toBe(120);
  });
});

// =============================================================================
// A-1 · LocalDuel Gravity, Jump Integration, Juggle Floor, 18% Protection & Mirror
// =============================================================================
describe('WS-A A-1 · LocalDuel Gravity & Jump Fix (V34 vs V33 Counterexample)', () => {
  it('reproduces the V33 jump bug and fixes first-tick integration (z=8.625), full jump arc, and launchVz units under V34', () => {
    // V33 counterexample: tick 0 -> jump/0/540, tick 1 -> idle/0/540 (never leaves ground!)
    const duel33 = new LocalDuelEngine({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 34201,
      weaponRules: 33,
    });
    duel33.step({ ...DUEL_EMPTY, jump: true }, DUEL_EMPTY);
    expect({ action: duel33.p1.action, z: duel33.p1.z, vz: duel33.p1.vz }).toEqual({
      action: 'jump',
      z: 0,
      vz: 540,
    });
    duel33.step(DUEL_EMPTY, DUEL_EMPTY);
    expect({ action: duel33.p1.action, z: duel33.p1.z, vz: duel33.p1.vz }).toEqual({
      action: 'idle',
      z: 0,
      vz: 540,
    });

    // V34 fix: tick 0 sets jump/0/540, tick 1 integrates vz=517.5, z=8.625, stays 'jump' even while holding right!
    const duel34 = new LocalDuelEngine({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 34201,
      weaponRules: 34,
    });
    const tpl34 = buildFairDuelFighterTemplate(core, 'elementalist', 34);
    const tpl33 = buildFairDuelFighterTemplate(core, 'elementalist', 33);
    expect(tpl34.skills.Z.launchVz).toBe(420);
    expect(tpl34.skills.S.launchVz).toBe(460);
    expect(tpl34.skills.F.launchVz).toBe(460);
    expect(tpl33.skills.Z.launchVz).toBe(10.5);

    duel34.step({ ...DUEL_EMPTY, jump: true }, DUEL_EMPTY);
    expect(duel34.p1.action).toBe('jump');
    expect(duel34.p1.z).toBe(0);
    expect(duel34.p1.vz).toBe(540);

    duel34.step({ ...DUEL_EMPTY, right: true }, DUEL_EMPTY);
    expect(duel34.p1.action).toBe('jump'); // NOT overwritten by 'walk'!
    expect(duel34.p1.vz).toBeCloseTo(517.5, 6);
    expect(duel34.p1.z).toBeCloseTo(8.625, 6);

    let peakZ = duel34.p1.z;
    let landings = 0;
    let prevZ = duel34.p1.z;
    for (let t = 0; t < 70; t++) {
      duel34.step(DUEL_EMPTY, DUEL_EMPTY);
      if (duel34.p1.z > peakZ) peakZ = duel34.p1.z;
      if (prevZ > 0 && duel34.p1.z === 0) landings += 1;
      if (duel34.p1.z > 0) expect(duel34.p1.action).toBe('jump');
      prevZ = duel34.p1.z;
    }
    expect(peakZ).toBeGreaterThan(100);
    expect(landings).toBe(1);
    expect(duel34.p1.action).toBe('idle');
  });

  it('supports Z launch -> non-launching juggle, 18% floating protection, downed landing return, and seat-swap mirror symmetry', () => {
    // 1. Z launch -> airborne -> non-launching X follow-up juggles -> lands into downed cleanly!
    const duel = new LocalDuelEngine({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 34202,
      weaponRules: 34,
    });
    duel.p1.x = 600;
    duel.p2.x = 660;
    duel.step({ ...DUEL_EMPTY, skillZ: true }, DUEL_EMPTY);
    for (let t = 0; t < 6; t++) duel.step(DUEL_EMPTY, DUEL_EMPTY);
    expect(duel.p2.action).toBe('airborne');
    expect(duel.p2.vz).toBeGreaterThan(200);

    // Wait for Z recovery and follow up with non-launching X while P2 is still airborne!
    for (let t = 0; t < 13; t++) duel.step(DUEL_EMPTY, DUEL_EMPTY);
    expect(duel.p2.z).toBeGreaterThan(0);
    duel.p1.x = duel.p2.x - 45;
    duel.step({ ...DUEL_EMPTY, attack: true }, DUEL_EMPTY);
    for (let t = 0; t < 5; t++) duel.step(DUEL_EMPTY, DUEL_EMPTY);
    // Non-launching juggle re-lifts P2 using px/s floor (300 px/s), NOT 7.5 px/s!
    expect(duel.p2.action).toBe('airborne');
    expect(duel.p2.vz).toBeGreaterThan(150);

    // Let P2 fall to ground: enters 'downed' immediately (NOT overwritten by walk/idle even if P2 holds right!)
    let enteredDowned = false;
    for (let t = 0; t < 60; t++) {
      duel.step(DUEL_EMPTY, { ...DUEL_EMPTY, right: true });
      if (duel.p2.action === 'downed') {
        enteredDowned = true;
        break;
      }
    }
    expect(enteredDowned).toBe(true);
    expect(duel.p2.z).toBe(0);

    // 2. 18% floating protection accelerates drop & emits floating_protect
    const protDuel = new LocalDuelEngine({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 34203,
      weaponRules: 34,
    });
    protDuel.p1.x = 600;
    protDuel.p2.x = 655;
    protDuel.p2.action = 'airborne';
    protDuel.p2.z = 50;
    protDuel.p2.vz = 200;
    protDuel.p2.airComboDamage = 17_500; // Next hit crosses 18,000 (18% of 100,000)
    protDuel.step({ ...DUEL_EMPTY, attack: true }, DUEL_EMPTY);
    for (let t = 0; t < 6; t++) protDuel.step(DUEL_EMPTY, DUEL_EMPTY);
    expect(protDuel.events.some((e) => e.type === 'floating_protect')).toBe(true);
    expect(protDuel.p2.airHitsAfterCap).toBeGreaterThanOrEqual(1);
    expect(protDuel.p2.vz).toBeLessThanOrEqual(132);

    // 3. Seat-swap mirror symmetry replay under V34 (30/60/120/144 Hz bit-exact)
    const rec = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 34204,
      totalTicks: 180,
      rules: 34,
      seat1Script: [
        [0, encodeDuelInputMask({ ...DUEL_EMPTY, right: true })],
        [30, encodeDuelInputMask({ ...DUEL_EMPTY, jump: true })],
        [32, encodeDuelInputMask({ ...DUEL_EMPTY, right: true })],
        [82, encodeDuelInputMask({ ...DUEL_EMPTY, skillZ: true })],
        [90, 0],
        [105, encodeDuelInputMask({ ...DUEL_EMPTY, attack: true })],
        [112, 0],
      ],
      seat2Script: [
        [0, encodeDuelInputMask({ ...DUEL_EMPTY, left: true })],
        [75, encodeDuelInputMask({ ...DUEL_EMPTY, slotS: true })],
        [85, 0],
      ],
    });
    expect(verifyLocalDuelReplay(core, rec).deterministic).toBe(true);
    const mir = mirrorLocalDuelReplayInputs(rec);
    const mirRec = recordLocalDuelMatch({
      coreData: core,
      p1JobId: mir.p1JobId,
      p2JobId: mir.p2JobId,
      seed: rec.seed,
      totalTicks: rec.durationTicks,
      rules: 34,
      seat1Script: mir.seat1Script,
      seat2Script: mir.seat2Script,
    });
    expect(mirRec.p1RemainingHp).toBe(rec.p2RemainingHp);
    expect(mirRec.p2RemainingHp).toBe(rec.p1RemainingHp);
  });
});

// =============================================================================
// A-2 · Player Airborne Hard-CC Gravity (Dojo & Dungeon Parity)
// =============================================================================
describe('WS-A A-2 · Player Airborne Hard-CC Single Gravity Step & Ground Lock', () => {
  const hardCcs = ['freeze', 'stun', 'petrify', 'sleep'] as const;
  const phases = [
    { label: 'just_jumped', z: 0, vz: 540, state: 'jump' as const },
    { label: 'rising', z: 42, vz: 280, state: 'airborne' as const },
    { label: 'falling', z: 42, vz: -180, state: 'airborne' as const },
  ];

  it('reproduces V33 mid-air suspension and verifies V34 single gravity step + freeze/petrify horizontal stop + locked landing in Dojo & Dungeon', () => {
    // V33 counterexample: player frozen mid-air never falls!
    const sim33 = new CombatSimulation(core, 34301, 33);
    sim33.aiAttackEnabled = false;
    sim33.player.z = 42;
    sim33.player.vz = -180;
    sim33.player.state = 'airborne';
    sim33.player.statuses = [{
      type: 'freeze', displayName: '冰冻', remainingTicks: 40, tickTimer: 30,
      stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: 'ice',
    }];
    sim33.step(EMPTY);
    expect(sim33.player.z).toBe(42);

    // V34: all 4 hard CCs × all 3 airborne phases in BOTH Dojo and Dungeon
    for (const mode of ['dojo', 'dungeon'] as const) {
      for (const cc of hardCcs) {
        for (const phase of phases) {
          const p = createStarterProfile(world.gearPool, 'weapon_master');
          p.level = 85;
          const eng =
            mode === 'dojo'
              ? new CombatSimulation(core, 34302, 34)
              : new DungeonRunEngine({
                  coreData: core,
                  m1Data: world,
                  profile: p,
                  dungeon: world.dungeonById.lorien_1,
                  difficulty: 'normal',
                  seed: 34302,
                  weaponRules: 34,
                });
          if (eng instanceof CombatSimulation) {
            eng.aiAttackEnabled = false;
          } else {
            eng.enemies.length = 0;
          }
          eng.player.x = 500;
          eng.player.z = phase.z;
          eng.player.vz = phase.vz;
          eng.player.vx = 180;
          eng.player.state = phase.state;
          eng.player.invulnTicks = 0;
          eng.player.downedTicks = 0;
          eng.player.statuses = [{
            type: cc,
            displayName: cc,
            remainingTicks: 80,
            tickTimer: 30,
            stacks: 1,
            damagePerTick: 0,
            remainingTriggers: 0,
            sourceElem: null,
          }];

          const expectedZ1 = Math.max(0, phase.z + phase.vz / 60);
          const expectedVz1 = expectedZ1 <= 0 ? 0 : phase.vz - 1350 / 60;
          eng.step(EMPTY);
          expect(eng.player.z, `${mode}/${cc}/${phase.label} z1`).toBeCloseTo(expectedZ1, 5);
          expect(eng.player.vz, `${mode}/${cc}/${phase.label} vz1`).toBeCloseTo(expectedVz1, 5);
          if (cc === 'freeze' || cc === 'petrify') {
            expect(eng.player.vx, `${mode}/${cc}/${phase.label} stop vx`).toBe(0);
            expect(eng.player.x, `${mode}/${cc}/${phase.label} stop x`).toBe(500);
          }

          // Advance until landing while hard-CC is still active
          for (let t = 0; t < 60 && (eng.player.z > 0 || eng.player.vz > 0); t++) {
            eng.step(EMPTY);
          }
          expect(eng.player.z, `${mode}/${cc}/${phase.label} landed`).toBe(0);
          expect(eng.player.vz).toBe(0);
          // Control still active on landing -> stays grounded & locked, NEVER enters downed or gets invuln!
          expect(eng.player.statuses!.some((s) => s.type === cc && s.remainingTicks > 0)).toBe(true);
          expect(eng.player.state).not.toBe('downed');
          expect(eng.player.downedTicks).toBe(0);
          expect(eng.player.invulnTicks).toBe(0);
        }
      }
    }
  });
});

// =============================================================================
// A-3 · Downed Forced Stand-Up & Repeated Air Re-Lift Decay (Dojo & Dungeon)
// =============================================================================
describe('WS-A A-3 · Downed Keeps Downed & Smooth Air Lift Decay (V34 vs V33)', () => {
  it('keeps downed enemy downed on launch.z <= 0 and decays zero-launch air juggle vz in both Dojo and Dungeon', () => {
    const setupEngine = (mode: 'dojo' | 'dungeon', rules: WeaponRules) => {
      const p = createStarterProfile(world.gearPool, 'weapon_master');
      p.level = 85;
      if (mode === 'dojo') {
        const sim = new CombatSimulation(core, 34401, rules);
        sim.switchClass('weapon_master');
        sim.spawnTarget('dojo_goblin_light');
        sim.aiAttackEnabled = false;
        sim.player.x = 460;
        sim.player.y = 390;
        sim.player.facing = 1;
        sim.enemy.x = 510;
        sim.enemy.y = 390;
        sim.enemy.hp = 500_000_000;
        sim.enemy.maxHp = 500_000_000;
        return { eng: sim, enemy: sim.enemy };
      }
      const run = new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 34401,
        weaponRules: rules,
      });
      run.enemies.splice(1);
      const e = run.enemies[0]!;
      run.player.x = 460;
      run.player.y = 390;
      run.player.facing = 1;
      e.x = 510;
      e.y = 390;
      e.hp = 500_000_000;
      e.maxHp = 500_000_000;
      e.aiCooldownTicks = 9999;
      return { eng: run, enemy: e };
    };

    // 1. Downed target hit by basic X (launch.z = 0): V33 forces 'hitstun', V34 stays 'downed'
    for (const mode of ['dojo', 'dungeon'] as const) {
      const s33 = setupEngine(mode, 33);
      s33.enemy.state = 'downed';
      s33.enemy.z = 0;
      s33.enemy.downedTicks = 2;
      s33.eng.step({ ...EMPTY, attack: true });
      for (let t = 0; t < 12 && s33.enemy.hp === 500_000_000; t++) s33.eng.step(EMPTY);
      expect(s33.enemy.hp).toBeLessThan(500_000_000);
      expect(s33.enemy.state, `v33 ${mode} counterexample forces hitstun`).toBe('hitstun');

      const s34 = setupEngine(mode, 34);
      s34.enemy.state = 'downed';
      s34.enemy.z = 0;
      s34.enemy.downedTicks = 2;
      // Under WS-B, standing basic X is a high attack (zMin=26) that whiffs downed targets;
      // use explicit low OTG zero-launch skill (wm_triple_slash, slot D, z:[0,96], launch.z=0) to verify A-3 keeps downed!
      s34.eng.step({ ...EMPTY, quickSlots: { D: true } });
      for (let t = 0; t < 20 && s34.enemy.hp === 500_000_000; t++) s34.eng.step(EMPTY);
      expect(s34.enemy.hp).toBeLessThan(500_000_000);
      expect(s34.enemy.state, `v34 ${mode} keeps downed`).toBe('downed');
    }

    // 2. Airborne target hit repeatedly by launch.z = 0: V33 resets to 210/220/weight, V34 decays strictly
    for (const mode of ['dojo', 'dungeon'] as const) {
      const s34 = setupEngine(mode, 34);
      const s33 = setupEngine(mode, 33);
      const vz34: number[] = [];
      const vz33: number[] = [];

      for (const [label, ctx, out] of [['v33', s33, vz33], ['v34', s34, vz34]] as const) {
        ctx.enemy.state = 'airborne';
        ctx.enemy.z = 55;
        ctx.enemy.vz = 0;
        for (let hitNo = 0; hitNo < 3; hitNo++) {
          ctx.eng.player.state = 'idle';
          ctx.eng.player.activeSkill = null;
          ctx.eng.player.hitstopTicks = 0;
          ctx.enemy.hitstopTicks = 0;
          ctx.enemy.x = ctx.eng.player.x + 48;
          ctx.enemy.z = 55;
          ctx.enemy.vz = 0;
          const hpBefore = ctx.enemy.hp;
          ctx.eng.step({ ...EMPTY, attack: true });
          for (let t = 0; t < 12 && ctx.enemy.hp === hpBefore; t++) ctx.eng.step(EMPTY);
          expect(ctx.enemy.hp, `${mode} ${label} hit ${hitNo}`).toBeLessThan(hpBefore);
          out.push(ctx.enemy.vz);
        }
      }

      // V33 repeats the exact same hard reset (210/w or 220/w) every hit!
      expect(vz33[0]).toBeCloseTo(vz33[1]!, 4);
      expect(vz33[1]).toBeCloseTo(vz33[2]!, 4);
      // V34 decays smoothly on each consecutive zero-launch air hit!
      expect(vz34[0]!).toBeLessThan(vz33[0]!);
      expect(vz34[1]!).toBeLessThan(vz34[0]!);
      expect(vz34[2]!).toBeLessThan(vz34[1]!);
    }
  });
});

// =============================================================================
// A-4 · Unified Weapon Status Collector & Per-Type Resist Entry (Dojo & Dungeon)
// =============================================================================
describe('WS-A A-4 · Shared Weapon Status Collection & Unified Per-Type Resist Entry', () => {
  it('collects weapon & skill statuses in fixed order without Glacier double-roll and respects 0/100%, firstHitOnly & per-target dedup', () => {
    const onceSet = new Set<string>();

    // 1. 0% chances emit zero requests
    const zeroRes = collectHitStatusRequestsV34({
      skillId: 'wm_basic',
      hitIndex: 0,
      hitStatusInflict: { type: 'burn', chance: 0, basePower: 100 },
      weaponId: 'wpn_test',
      weaponModifiers: { bleedProcChance: 0, stunProcChance: 0, freezeProcChance: 0, electrocuteProcChance: 0 },
      glacierFractureTriggered: false,
      castTick: 10,
      targetUid: 1,
      castStatusOnceTargets: onceSet,
    });
    expect(zeroRes.requests).toEqual([]);

    // 2. Glacier exclusivity: when fracture did NOT proc, never double-roll normal freezeProcChance!
    const glacierMiss = collectHitStatusRequestsV34({
      skillId: 'wm_basic',
      hitIndex: 0,
      hitStatusInflict: null,
      weaponId: 'unique_wpn_glacier_55',
      weaponModifiers: { freezeProcChance: 0.35, bleedProcChance: 0.2 },
      glacierFractureTriggered: false,
      castTick: 10,
      targetUid: 1,
      castStatusOnceTargets: onceSet,
    });
    expect(glacierMiss.requests.map((r) => r.type)).toEqual(['bleeding']);

    const glacierHit = collectHitStatusRequestsV34({
      skillId: 'wm_basic',
      hitIndex: 0,
      hitStatusInflict: null,
      weaponId: 'm2_wpn_glacier_zanbato_50',
      weaponModifiers: { freezeProcChance: 0.35 },
      glacierFractureTriggered: true,
      castTick: 10,
      targetUid: 1,
      castStatusOnceTargets: onceSet,
    });
    expect(glacierHit.requests).toEqual([{ type: 'freeze', chance: 1, basePower: 0, durationTicks: 150 }]);

    // 3. Non-glacier weapon emits fixed order: hit.statusInflict -> bleeding -> stun -> freeze -> electrocution -> V26 additions
    const full = collectHitStatusRequestsV34({
      skillId: 'witch_s',
      hitIndex: 0,
      hitStatusInflict: { type: 'burn', chance: 1, basePower: 200 },
      weaponId: 'custom_multi_wpn',
      weaponModifiers: {
        bleedProcChance: 1,
        stunProcChance: 1,
        freezeProcChance: 1,
        electrocuteProcChance: 1,
      },
      glacierFractureTriggered: false,
      castTick: 20,
      targetUid: 1,
      castStatusOnceTargets: onceSet,
    });
    expect(full.requests.map((r) => r.type)).toEqual([
      'burn',
      'bleeding',
      'stun',
      'freeze',
      'electrocution',
      'sleep',
    ]);

    // 4. witch_s has firstHitOnly + oncePerCastTarget: same target dedups, different target on hit 0 gets sleep, hit 1 skips
    const sameTargetRepeat = collectHitStatusRequestsV34({
      skillId: 'witch_s',
      hitIndex: 0,
      hitStatusInflict: null,
      weaponModifiers: null,
      glacierFractureTriggered: false,
      castTick: 20,
      targetUid: 1,
      castStatusOnceTargets: onceSet,
    });
    expect(sameTargetRepeat.requests).toEqual([]);

    const otherTargetHit0 = collectHitStatusRequestsV34({
      skillId: 'witch_s',
      hitIndex: 0,
      hitStatusInflict: null,
      weaponModifiers: null,
      glacierFractureTriggered: false,
      castTick: 20,
      targetUid: 2,
      castStatusOnceTargets: onceSet,
    });
    expect(otherTargetHit0.requests.map((r) => r.type)).toEqual(['sleep']);

    const otherTargetHit1 = collectHitStatusRequestsV34({
      skillId: 'witch_s',
      hitIndex: 1,
      hitStatusInflict: null,
      weaponModifiers: null,
      glacierFractureTriggered: false,
      castTick: 20,
      targetUid: 3,
      castStatusOnceTargets: onceSet,
    });
    expect(otherTargetHit1.requests).toEqual([]);
  });

  it('inflicts weapon bleedProcChance in Dungeon V34 (missing in V33) and routes derived callbacks through resolveEnemyStatusResistV34', () => {
    // Pick a real catalog weapon with bleedProcChance > 0 (e.g. blood/bleed katana or inject catalog modifier test)
    const bleedCatalogWpn = core.weapons.find((w) => (w.modifiers.bleedProcChance ?? 0) > 0);
    expect(bleedCatalogWpn).toBeTruthy();

    const runWithBleedWeapon = (rules: WeaponRules) => {
      const p = createStarterProfile(world.gearPool, 'weapon_master');
      p.level = 85;
      // Find matching campaign gear or assign templateId directly to match catalog weapon
      p.equipped.weapon!.templateId = bleedCatalogWpn!.id;
      const run = new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 34410,
        weaponRules: rules,
      });
      // Boost catalog bleed chance temporarily on a local clone? Instead force 100% by overriding on a local catalog copy on the engine!
      const clonedWpn = structuredClone(bleedCatalogWpn!);
      clonedWpn.modifiers.bleedProcChance = 1;
      (run as unknown as { catalogById: Map<string, typeof clonedWpn>; catalogByIdentity: Map<string, typeof clonedWpn> }).catalogById.set(clonedWpn.id, clonedWpn);
      (run as unknown as { catalogById: Map<string, typeof clonedWpn>; catalogByIdentity: Map<string, typeof clonedWpn> }).catalogByIdentity.set(clonedWpn.id, clonedWpn);
      run.enemies.splice(1);
      const e = run.enemies[0]!;
      e.hp = 50_000_000;
      e.maxHp = 50_000_000;
      e.aiCooldownTicks = 9999;
      run.player.x = 460;
      run.player.y = 390;
      run.player.facing = 1;
      e.x = 510;
      e.y = 390;
      run.step({ ...EMPTY, attack: true });
      for (let t = 0; t < 12 && e.hp === 50_000_000; t++) run.step(EMPTY);
      return e.statuses.map((s) => s.type);
    };

    // V33 counterexample: Dungeon dropped weapon bleedProcChance completely!
    expect(runWithBleedWeapon(33)).not.toContain('bleeding');
    // V34 fix: Dungeon applies weapon bleedProcChance identically to Dojo!
    expect(runWithBleedWeapon(34)).toContain('bleeding');

    // Unified per-type resistance entry check (D2: boss default base 25 + clamped elemResist)
    expect(resolveEnemyStatusResistV34({ tier: 'boss' }, 'freeze', 0)).toBe(25);
    expect(resolveEnemyStatusResistV34({ tier: 'boss', statusResistByType: { freeze: 100 } }, 'freeze', 0)).toBe(100);
    expect(resolveEnemyStatusResistV34({ tier: 'normal', statusResist: 20 }, 'burn', -10)).toBe(10);

    // Derived callback in Dungeon (8270) respects resolveEnemyStatusResistV34 under V34 (vs hardcoded 0 in V33)
    const p = createStarterProfile(world.gearPool, 'exorcist');
    p.level = 85;
    const run34 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: p,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 34411,
      weaponRules: 34,
    });
    run34.enemies.splice(1);
    const e = run34.enemies[0]!;
    (e.def as { statusResistByType?: Partial<Record<'immobilize', number>> }).statusResistByType = { immobilize: 100 };
    const callbacks = (run34 as unknown as {
      buildProfessionCallbacksV27: () => {
        applyStatusToEnemy: (t: typeof e, type: 'immobilize', dur: number, power: number, label: string) => void;
      };
    }).buildProfessionCallbacksV27();
    callbacks.applyStatusToEnemy(e, 'immobilize', 90, 0, '玄武擒拿');
    expect(e.statuses.some((s) => s.type === 'immobilize')).toBe(false);
  });
});

// =============================================================================
// A-5 · Unified Freeze Shatter, Meteor Event, 120px Neighbor Filter & Deferred Kill
// =============================================================================
describe('WS-A A-5 · resolveFreezeShatterV34 Symmetry, 119/120/121px Splash & Single Death Settle', () => {
  it('filters 119/120/121px neighbors, excludes self/dead/invuln, and guards same-tick re-entry', () => {
    const center = { uid: 1, x: 500, y: 390, hp: 1000, invulnTicks: 0 };
    const pool = [
      center,
      { uid: 2, x: 619, y: 390, hp: 1000, invulnTicks: 0 }, // 119px -> IN
      { uid: 3, x: 620, y: 390, hp: 1000, invulnTicks: 0 }, // 120px -> IN
      { uid: 4, x: 621, y: 390, hp: 1000, invulnTicks: 0 }, // 121px -> OUT
      { uid: 5, x: 550, y: 390, hp: 0, invulnTicks: 0 },    // dead  -> OUT
      { uid: 6, x: 550, y: 390, hp: 1000, invulnTicks: 5 }, // invuln -> OUT
    ];
    const victims = collectShatterSplashVictims(center, pool, 120);
    expect(victims.map((v) => v.uid)).toEqual([2, 3]);

    // Same-tick re-entry guard
    const statuses: ActiveStatusInstance[] = [{
      type: 'freeze', displayName: '冰冻', remainingTicks: 150, tickTimer: 30,
      stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: 'ice',
    }];
    const secondAttempt = resolveFreezeShatterV34({
      preHitFrozen: true,
      preHitBurn: null,
      statuses,
      appliedOutcomes: [{ type: 'burn', applied: true, tickDamage: 100, durationTicks: 240 }],
      selectedElement: 'fire',
      triggerHitDamage: 1000,
      basePoiseDamage: 5,
      tick: 50,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
      lastShatterTick: 50,
    });
    expect(secondAttempt.triggered).toBe(false);
  });

  it('emits shatter_reaction (radiusPx:120) on main hit AND meteor in both Dojo and Dungeon, splashes 119/120px, and settles splash kills once', () => {
    // 1. Dojo meteor shatter on frozen dummy -> single shatter, radiusPx=120, clears freeze+burn
    const dojo = new CombatSimulation(core, 34501, 34);
    dojo.switchClass('asura');
    dojo.spawnTarget('dojo_void_ferman');
    dojo.aiAttackEnabled = false;
    dojo.player.x = 460;
    dojo.player.y = 390;
    dojo.player.facing = 1;
    dojo.enemy.x = 520;
    dojo.enemy.y = 390;
    dojo.enemy.def = { ...dojo.enemy.def, statusResist: 0 };
    dojo.enemy.statuses.push({
      type: 'freeze', displayName: '冰冻', remainingTicks: 180, tickTimer: 30,
      stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: 'ice',
    });
    const meteorWpn = core.weapons.find((w) => (w.modifiers.meteorProcChance ?? 0) > 0)!;
    dojo.equipWeapon(meteorWpn.id);
    (dojo as unknown as {
      meteors: {
        roll: (chance: number, rng: unknown, tick: number, events: CombatEvent[], target: typeof dojo.enemy, mainDmg: number, lv: number, indep: number, stat: number) => void;
      };
    }).meteors.roll(1.0, dojo.rng.combat, dojo.tick, dojo.events, dojo.enemy, 10000, 85, 1000, 2000);
    const dojoAllEvents: CombatEvent[] = [];
    for (let t = 0; t < 40; t++) {
      dojo.step(EMPTY);
      dojoAllEvents.push(...dojo.events);
    }
    const dojoMeteorShatters = dojoAllEvents.filter((ev) => ev.type === 'shatter_reaction');
    expect(dojoMeteorShatters).toHaveLength(1);
    expect(dojoMeteorShatters[0]!.radiusPx).toBe(120);
    expect(dojoMeteorShatters[0]!.value).toBeGreaterThan(0);
    expect(dojo.enemy.statuses.some((s) => s.type === 'freeze' || s.type === 'burn')).toBe(false);

    // 1b. Dojo main-hit shatter (spitfire_h corrected to burn in V34, 4 hits x 50% -> deterministic shatter on frozen dummy)
    const dojoMain = new CombatSimulation(core, 34509, 34);
    dojoMain.switchClass('spitfire');
    dojoMain.spawnTarget('dojo_void_ferman');
    dojoMain.aiAttackEnabled = false;
    dojoMain.player.x = 460;
    dojoMain.player.y = 390;
    dojoMain.player.facing = 1;
    dojoMain.enemy.x = 540;
    dojoMain.enemy.y = 390;
    dojoMain.enemy.def = { ...dojoMain.enemy.def, statusResist: 0 };
    dojoMain.enemy.statuses.push({
      type: 'freeze', displayName: '冰冻', remainingTicks: 180, tickTimer: 30,
      stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: 'ice',
    });
    const dojoMainEvents: CombatEvent[] = [];
    dojoMain.step({ ...EMPTY, quickSlots: { H: true } });
    dojoMainEvents.push(...dojoMain.events);
    for (let t = 0; t < 50; t++) {
      dojoMain.step(EMPTY);
      dojoMainEvents.push(...dojoMain.events);
    }
    const dojoMainShatters = dojoMainEvents.filter((ev) => ev.type === 'shatter_reaction');
    expect(dojoMainShatters).toHaveLength(1);
    expect(dojoMainShatters[0]!.radiusPx).toBe(120);
    expect(dojoMainShatters[0]!.value).toBeGreaterThan(0);

    // 2. Dungeon meteor AND main-hit shatter: V33 emits 0 shatter_reaction events, V34 emits 1 with radiusPx=120 + 119/120px splash + single kill settle!
    const runDungeonShatter = (rules: WeaponRules, trigger: 'meteor' | 'main') => {
      const p = createStarterProfile(world.gearPool, 'asura');
      p.level = 85;
      p.materials.colorlessCubes = 999;
      const run = new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 34502,
        weaponRules: rules,
      });
      const proto = structuredClone(run.enemies[0]!);
      run.enemies.length = 0;
      const mkEnemy = (uid: number, x: number, hp: number) => ({
        ...structuredClone(proto),
        def: { ...proto.def, moveSpeedX: 0, moveSpeedY: 0 },
        uid,
        x,
        y: 390,
        z: 0,
        hp,
        maxHp: Math.max(hp, 100_000),
        aiCooldownTicks: 9999,
        statuses: [] as ActiveStatusInstance[],
      });
      const center = mkEnemy(101, 560, 50_000_000);
      center.statuses.push({
        type: 'freeze', displayName: '冰冻', remainingTicks: 180, tickTimer: 30,
        stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: 'ice',
      });
      // For main-hit test (asura_f, y:[-52,52]) place neighbors at y + 119/120/121px so direct hitbox hits ONLY center!
      const near119 = trigger === 'main' ? { ...mkEnemy(102, 560, 1), y: 390 + 119 } : mkEnemy(102, 560 + 119, 1);
      const near120 = trigger === 'main' ? { ...mkEnemy(103, 560, 50_000_000), y: 390 + 120 } : mkEnemy(103, 560 + 120, 50_000_000);
      const far121 = trigger === 'main' ? { ...mkEnemy(104, 560, 50_000_000), y: 390 + 121 } : mkEnemy(104, 560 + 121, 50_000_000);
      run.enemies.push(center, near119, near120, far121);
      run.player.x = 460;
      run.player.y = 390;
      run.player.facing = 1;

      const allEvents: CombatEvent[] = [];
      if (trigger === 'meteor') {
        (run as unknown as {
          meteors: {
            roll: (chance: number, rng: unknown, tick: number, events: CombatEvent[], target: typeof center, mainDmg: number, lv: number, indep: number, stat: number) => void;
          };
        }).meteors.roll(1.0, run.rng.combat, run.tick, run.events, center, 10000, 85, 1000, 2000);
      } else {
        // Cast asura_f (corrected to burn under V34!) — at Lv85 vs Lv3 lorien_1, lvFactor pushes 50% burn to 100%!
        run.step({ ...EMPTY, quickSlots: { F: true } });
        allEvents.push(...run.events);
      }
      for (let t = 0; t < 50; t++) {
        run.step(EMPTY);
        allEvents.push(...run.events);
      }
      return {
        shatterEvents: allEvents.filter((ev) => ev.type === 'shatter_reaction'),
        defeatEventsFor102: allEvents.filter((ev) => ev.type === 'enemy_defeated' && ev.targetUid === 102),
        alive102: run.enemies.some((e) => e.uid === 102),
        hp103: run.enemies.find((e) => e.uid === 103)?.hp,
        hp104: run.enemies.find((e) => e.uid === 104)?.hp,
        centerStatuses: center.statuses.map((s) => s.type),
      };
    };

    const d33 = runDungeonShatter(33, 'meteor');
    expect(d33.shatterEvents).toHaveLength(0); // V33 counterexample: no shatter_reaction event!

    for (const trigger of ['meteor', 'main'] as const) {
      const d34 = runDungeonShatter(34, trigger);
      expect(d34.shatterEvents, `dungeon ${trigger} shatter events`).toHaveLength(1);
      expect(d34.shatterEvents[0]!.radiusPx).toBe(120);
      expect(d34.shatterEvents[0]!.targetUid).toBe(101);
      expect(d34.alive102, `dungeon ${trigger} 119px killed`).toBe(false);
      expect(d34.defeatEventsFor102, `dungeon ${trigger} single defeat`).toHaveLength(1);
      expect(d34.hp103!, `dungeon ${trigger} 120px splashed`).toBeLessThan(50_000_000);
      expect(d34.hp104!, `dungeon ${trigger} 121px untouched`).toBe(50_000_000);
      expect(d34.centerStatuses, `dungeon ${trigger} cleared`).toEqual([]);
    }
  });
});

// =============================================================================
// A-6 · State Hash Coverage (Player Statuses, Immunity, Struggle Mask & VFX Isolation)
// =============================================================================
describe('WS-A A-6 · CombatSimulation & DungeonRunEngine V34 State Hash', () => {
  it('hashes player statuses, CC immunity, struggle mask & V34 fields in Dojo while staying invariant to rng.vfx', () => {
    // V33 counterexample: mutating player.statuses does NOT change Dojo hash!
    const sim33 = new CombatSimulation(core, 34601, 33);
    const h33Before = sim33.computeStateHash();
    sim33.player.statuses = [{
      type: 'burn', displayName: '灼烧', remainingTicks: 120, tickTimer: 30,
      stacks: 1, damagePerTick: 50, remainingTriggers: 0, sourceElem: 'fire',
    }];
    expect(sim33.computeStateHash()).toBe(h33Before);

    // V34: mutating each future-observable field changes the hash!
    const sim34 = new CombatSimulation(core, 34601, 34);
    const base = sim34.computeStateHash();

    // Perturbing rng.vfx MUST NOT change V34 hash!
    sim34.rng.vfx.nextFloat();
    sim34.rng.vfx.nextInt(1, 999);
    expect(sim34.computeStateHash()).toBe(base);

    // 1. player.statuses
    sim34.player.statuses = [{
      type: 'burn', displayName: '灼烧', remainingTicks: 120, tickTimer: 30,
      stacks: 1, damagePerTick: 50, remainingTriggers: 0, sourceElem: 'fire',
    }];
    const hStatus = sim34.computeStateHash();
    expect(hStatus).not.toBe(base);

    // 2. frozenAtTick optional V34 field
    sim34.player.statuses[0]!.frozenAtTick = 42;
    const hFrozenAt = sim34.computeStateHash();
    expect(hFrozenAt).not.toBe(hStatus);

    // 3. playerCcImmunityUntil
    sim34.playerCcImmunityUntil.stun = 240;
    const hImm = sim34.computeStateHash();
    expect(hImm).not.toBe(hFrozenAt);

    // 4. prevPlayerDirMask (struggle mask)
    (sim34 as unknown as { prevPlayerDirMask: number }).prevPlayerDirMask = 16;
    const hMask = sim34.computeStateHash();
    expect(hMask).not.toBe(hImm);

    // 5. enemy.airJuggleHits
    sim34.enemy.airJuggleHits = 2;
    const hJuggle = sim34.computeStateHash();
    expect(hJuggle).not.toBe(hMask);

    // DungeonRunEngine V34 hash also invariant to rng.vfx and sensitive to prevPlayerDirMask / frozenAtTick
    const p = createStarterProfile(world.gearPool, 'weapon_master');
    p.level = 85;
    const run34 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: p,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 34602,
      weaponRules: 34,
    });
    const dBase = run34.computeArenaStateHash();
    run34.rng.vfx.nextFloat();
    expect(run34.computeArenaStateHash()).toBe(dBase);
    (run34 as unknown as { prevPlayerDirMask: number }).prevPlayerDirMask = 1;
    expect(run34.computeArenaStateHash()).not.toBe(dBase);
  });
});

// =============================================================================
// A-7 · Zombie Boss Bite -> Formal immobilize (96t) & 5-Key Struggle
// =============================================================================
describe('WS-A A-7 · boss_ghoul_guis Bite Uses Formal immobilize (96t) & 5-Key Struggle in V34', () => {
  it('replaces orphan this.trapped with formal immobilize 96t in V34 while preserving V33 trapped', () => {
    const triggerGuisBite = (rules: WeaponRules) => {
      const p = createStarterProfile(world.gearPool, 'weapon_master');
      p.level = 20;
      const run = new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.gf_shadow_thunderland,
        difficulty: 'normal',
        seed: 34701,
        weaponRules: rules,
      });
      // Spawn boss_ghoul_guis directly in current room based on an existing valid DungeonEnemyInstance template
      const guisDef = world.monsterById.boss_ghoul_guis!;
      const proto = structuredClone(run.enemies[0]!);
      run.enemies.length = 0;
      const boss = {
        ...proto,
        uid: 901,
        def: guisDef,
        x: run.player.x + 20,
        y: run.player.y,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        facing: -1 as const,
        hp: 100_000,
        maxHp: 100_000,
        atkPower: 260,
        defense: 100,
        state: 'idle' as const,
        hitstopTicks: 0,
        hitstunTicks: 0,
        downedTicks: 0,
        invulnTicks: 0,
        statuses: [] as ActiveStatusInstance[],
        aiState: 'active_attack' as const,
        aiTick: 1,
        aiCooldownTicks: 0,
        aiMoveLabel: '死灵抱咬',
        aiMoveShape: 'rect' as const,
        aiMoveIcon: 'fist' as const,
        aiMoveZMax: 90,
        aiHitLanded: false,
        affixes: [],
        activeHitboxes: [],
      };
      run.enemies.push(boss);
      run.player.invulnTicks = 0;
      // Invoke damagePlayerFromEnemy directly via engine method
      (run as unknown as {
        damagePlayerFromEnemy: (e: typeof boss) => void;
      }).damagePlayerFromEnemy(boss);
      return run;
    };

    // V33 counterexample: sets orphan this.trapped (96t), NO immobilize in player.statuses, unlocks in 3 L/R edges!
    const run33 = triggerGuisBite(33);
    expect(run33.trapped?.ticks).toBe(96);
    expect(run33.player.statuses?.some((s) => s.type === 'immobilize')).toBe(false);

    // V34 fix: this.trapped stays undefined, exactly ONE formal immobilize (96t) in player.statuses!
    const run34 = triggerGuisBite(34);
    expect(run34.trapped).toBeUndefined();
    const immList = run34.player.statuses!.filter((s) => s.type === 'immobilize');
    expect(immList).toHaveLength(1);
    expect(immList[0]!.remainingTicks).toBe(96);

    // Clear enemy so player isn't attacked during struggle/movement tests
    run34.enemies.length = 0;
    run34.player.state = 'idle';
    run34.player.hitstunTicks = 0;
    run34.player.z = 0;

    // 1. Movement is fully rooted (NO legacy 0.25x slow creep), and backstep is blocked!
    const startX = run34.player.x;
    run34.step({ ...EMPTY, right: true });
    expect(run34.player.x).toBe(startX);
    run34.step({ ...EMPTY, down: true, jump: true });
    expect(run34.player.z).toBe(0);
    expect(run34.player.backstep).toBeUndefined();

    // 2. Old 3-edge toggle does NOT clear 96t immobilize; 5-key struggle reduces -3t per fresh edge & hold does not repeat!
    const remBefore = run34.player.statuses!.find((s) => s.type === 'immobilize')!.remainingTicks;
    run34.step({ ...EMPTY, left: true }); // +1 fresh edge (-3t struggle, -1t tick)
    const remAfterLeft = run34.player.statuses!.find((s) => s.type === 'immobilize')!.remainingTicks;
    expect(remAfterLeft).toBe(remBefore - 4);
    run34.step({ ...EMPTY, left: true }); // HELD left -> 0 new edges (only -1t tick!)
    const remAfterHold = run34.player.statuses!.find((s) => s.type === 'immobilize')!.remainingTicks;
    expect(remAfterHold).toBe(remAfterLeft - 1);

    // Fresh X edge struggles -3t and does NOT fire a basic attack on that struggle frame!
    run34.step({ ...EMPTY, attack: true });
    expect(run34.player.activeSkill).toBeNull();
    expect(run34.player.statuses!.find((s) => s.type === 'immobilize')!.remainingTicks).toBe(remAfterHold - 4);

    // 3. Direct unit check on applyPlayerStatusStruggleV34 priority (freeze > petrify > stun > immobilize, sleep ignored)
    const multi: ActiveStatusInstance[] = [
      { type: 'immobilize', displayName: '束缚', remainingTicks: 30, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null },
      { type: 'freeze', displayName: '冰冻', remainingTicks: 6, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: 'ice' },
    ];
    const immUntil: Partial<Record<'freeze' | 'stun', number>> = {};
    const s1 = applyPlayerStatusStruggleV34(multi, immUntil, { left: true, right: false, up: false, down: false, attack: true }, 0, 100);
    expect(s1.struggledType).toBe('freeze');
    expect(s1.clearedType).toBe('freeze'); // 2 edges * 3t = 6t -> cleared freeze ONLY!
    expect(immUntil.freeze).toBe(220);
    expect(multi.find((s) => s.type === 'immobilize')?.remainingTicks).toBe(30); // immobilize untouched on same tick!
  });
});

// =============================================================================
// A-8 · TS Runtime Clone Data Corrections, Cache Isolation, Studio Priority & Text Fix
// =============================================================================
describe('WS-A A-8 · Skill Status/False-Grab Runtime Clone Corrections & Controller Text', () => {
  it('corrects status types and false-grabs under V34 without mutating raw JSON or leaking into V33', () => {
    // 1. Raw JSON on disk MUST remain untouched!
    const rawJsonPath = path.resolve(process.cwd(), 'data/skills/t0-extended-classes.json');
    const rawJson = JSON.parse(fs.readFileSync(rawJsonPath, 'utf8')) as {
      classes: Record<string, { skills: Array<{ id: string; isGrab: boolean; timeline: { hits: Array<{ statusInflict: { type: string } | null }> } }> }>;
    };
    expect(rawJson.classes.asura.skills.find((s) => s.id === 'asura_d')!.timeline.hits[0]!.statusInflict!.type).toBe('electrocution');
    expect(rawJson.classes.brawler.skills.find((s) => s.id === 'brawler_s')!.isGrab).toBe(true);

    // 2. Interleaved V33 / V34 loading across Dojo & Dungeon NEVER shares mutated cache!
    const sim34 = new CombatSimulation(core, 34801, 34);
    const sim33 = new CombatSimulation(core, 34801, 33);

    const checkStatus = (job: ClassId, skillId: string, expected33: string, expected34: string) => {
      sim34.switchClass(job);
      sim33.switchClass(job);
      const s34 = sim34.classPack.skills.find((s) => s.id === skillId)!;
      const s33 = sim33.classPack.skills.find((s) => s.id === skillId)!;
      expect(s34.timeline.hits[0]!.statusInflict!.type, `${skillId} v34`).toBe(expected34);
      expect(s33.timeline.hits[0]!.statusInflict!.type, `${skillId} v33`).toBe(expected33);
      // Original coreData untouched
      expect(core.classPacks[job].skills.find((s) => s.id === skillId)!.timeline.hits[0]!.statusInflict!.type).toBe(expected33);
    };

    checkStatus('asura', 'asura_d', 'electrocution', 'freeze');
    checkStatus('witch', 'witch_q', 'burn', 'freeze');
    checkStatus('asura', 'asura_f', 'electrocution', 'burn');
    checkStatus('spitfire', 'spitfire_h', 'freeze', 'burn');
    checkStatus('witch', 'witch_e', 'burn', 'electrocution');

    // 3. False-grab corrections (brawler_s, battle_mage_s, exorcist_s) remove isGrab, warpGrabRangePx, invulnTicks, grab_wave
    for (const [job, skillId] of [
      ['brawler', 'brawler_s'],
      ['battle_mage', 'battle_mage_s'],
      ['exorcist', 'exorcist_s'],
    ] as const) {
      sim34.switchClass(job);
      sim33.switchClass(job);
      const s34 = sim34.classPack.skills.find((s) => s.id === skillId)!;
      const s33 = sim33.classPack.skills.find((s) => s.id === skillId)!;
      expect(s33.isGrab, `${skillId} v33`).toBe(true);
      expect(s33.timeline.invulnTicks, `${skillId} v33 invuln`).toEqual([4, 22]);
      expect(s34.isGrab, `${skillId} v34`).toBe(false);
      expect(s34.warpGrabRangePx, `${skillId} v34 warp`).toBeUndefined();
      expect(s34.timeline.invulnTicks, `${skillId} v34 invuln`).toBeNull();
      expect(s34.timeline.hits.every((h) => h.vfxType !== 'grab_wave'), `${skillId} v34 vfx`).toBe(true);
    }

    // 4. True-grab skills remain intact!
    sim34.switchClass('grappler');
    expect(sim34.classPack.skills.find((s) => s.id === 'grappler_a')!.isGrab).toBe(true);
    sim34.switchClass('asura');
    expect(sim34.classPack.skills.find((s) => s.id === 'asura_s')!.isGrab).toBe(true);
    sim34.switchClass('weapon_master');
    expect(sim34.classPack.skills.find((s) => s.id === 'wm_wave_wheel')!.isGrab).toBe(true);

    // 5. avenger_s final runtime result via classTechnique (already handled in classTechniques.ts:84)
    sim34.switchClass('avenger');
    sim34.resetDojo();
    const avengerS = sim34.classPack.skills.find((s) => s.id === 'avenger_s')!;
    expect(sim34.tryStartSkill(avengerS, false)).toBe(true);
    expect(sim34.player.activeSkill!.isGrab).toBe(false);
    expect(sim34.player.activeSkill!.timeline.invulnTicks).toBeNull();
    expect(sim34.player.activeSkill!.timeline.hits[0]!.vfxType).toBe('ground_slam');

    // 6. Hitbox Studio timeline priority beats V34 data corrections!
    const clonedData = structuredClone(core);
    const draft = cloneSkillDefinition(clonedData.classPacks.asura.skills.find((s) => s.id === 'asura_d')!);
    draft.timeline.hits[0]!.statusInflict = { type: 'poison', chance: 1, basePower: 300 };
    const applied = applyStudioSkillOverride(clonedData, 'asura', draft);
    expect(applied.valid).toBe(true);
    const studioSkill = clonedData.classPacks.asura.skills.find((s) => s.id === 'asura_d')!;
    const resolved = applyV34SkillDataCorrection(studioSkill, 34);
    expect(resolved.timeline.hits[0]!.statusInflict!.type).toBe('poison');

    // 7. Asura frustration HUD hint wording fix (controller.ts:790)
    const ctrl = new ProfessionActionController();
    ctrl.state.asuraFrustrationWindowUntil = 120;
    const banner = ctrl.getPrompt(100, 'asura');
    expect(banner?.detail).toBe('按 H 瞬蓄暮光斩 (+20%)');
  });
});
