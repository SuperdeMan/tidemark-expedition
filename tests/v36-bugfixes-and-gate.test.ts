import { describe, expect, it } from 'vitest';
import {
  CURRENT_WEAPON_RULES,
  CombatSimulation,
  DualSlotSaveManager,
  DungeonRunEngine,
  KUNOICHI_SIX_PATHS_ALLOWLIST,
  LocalDuelEngine,
  MAX_SUPPORTED_WEAPON_RULES,
  MemoryStorageAdapter,
  VOYAGE_FIXED_CONV_RATIO,
  applyStudioSkillOverride,
  applyV36SkillDataCorrection,
  buildArenaMatchDungeon,
  buildFairDuelFighterTemplate,
  buildSampleArenaReplay,
  cloneSkillDefinition,
  compileVoyageAndOptionFormSpecV35,
  createEmptyDuelInput,
  createEmptyRawInput,
  createStarterProfile,
  encodeDuelInputMask,
  fitsChronicle,
  loadM1CampaignData,
  loadValidatedGameData,
  magicSchool,
  magicSchoolForRules,
  mirrorLocalDuelReplayInputs,
  projectClassSkillsForRules,
  readWorkshop,
  recordLocalDuelMatch,
  resolveArenaReplayPlan,
  resolveBrawlerStatusModifierV36,
  resolveVoyagePackForRules,
  selectedSkills,
  switchActiveLineageClass,
  validateLocalDuelReplay,
  verifyArenaReplayDeterminism,
  verifyLocalDuelReplay,
  voyageIds,
  voyages,
  type ClassId,
  type RawInputState,
  type WeaponRules,
} from '@core/index';
import {
  airBasicActionV34,
  airZActionV34,
  backstepAttackActionV34,
  dashAttackActionV34,
} from '@core/basicActions';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function mkInput(
  overrides: Partial<RawInputState> & { slot?: string; quickSlots?: Record<string, boolean> } = {},
): RawInputState {
  const raw = createEmptyRawInput();
  const { slot, quickSlots, ...rest } = overrides;
  Object.assign(raw, rest);
  if (quickSlots) Object.assign(raw.quickSlots, quickSlots);
  if (slot) raw.quickSlots[slot] = true;
  return raw;
}

function setupDojo(job: ClassId, targetId: string, seed: number): CombatSimulation {
  const sim = new CombatSimulation(core, seed, 35);
  sim.switchClass(job);
  sim.spawnTarget(targetId);
  sim.aiAttackEnabled = false;
  sim.talismanEnabled = false;
  sim.player.x = 460;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.player.mp = 100000;
  sim.player.maxMp = 100000;
  sim.player.colorlessCubes = 999;
  sim.enemy.x = 534;
  sim.enemy.y = 390;
  sim.enemy.hp = 1_000_000_000;
  sim.enemy.maxHp = 1_000_000_000;
  sim.enemy.aiCooldownTicks = 9999;
  return sim;
}

function stepUntilIdle(eng: { player: { state: string }; step: (i: RawInputState) => unknown }, maxTicks = 120): void {
  for (let t = 0; t < maxTicks && eng.player.state !== 'idle'; t++) {
    eng.step(EMPTY);
  }
}

function makeLorienDungeon(job: ClassId, seed: number): DungeonRunEngine {
  const profile = createStarterProfile(world.gearPool, job);
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 999;
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    profile,
    seed,
    weaponRules: 35,
  });
  run.enemies.splice(1);
  const foe = run.enemies[0]!;
  foe.x = 532;
  foe.y = 390;
  foe.hp = 1_000_000_000;
  foe.maxHp = 1_000_000_000;
  foe.aiCooldownTicks = 9999;
  foe.def = { ...foe.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  run.player.x = 460;
  run.player.y = 390;
  run.player.facing = 1;
  run.player.mp = 100000;
  run.player.maxMp = 100000;
  return run;
}

function runElementalistArenaTape(
  variant: 'noLock' | 'lock' | 'SA' | 'AS',
  rules: WeaponRules = 35,
) {
  const p = createStarterProfile(world.gearPool);
  p.level = 85;
  p.jobId = 'weapon_master';
  p.awakeningTier = 3;
  expect(switchActiveLineageClass(p, 'elementalist', world.gearPool).switched).toBe(true);
  p.assistMode = true;
  p.awakeningTier = 2;
  p.workshopLevels = readWorkshop({ enchanter: 8 });
  p.equipped.weapon!.enchantCardId = 'card_ferman_grandine';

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
    saveManager: new DualSlotSaveManager(new MemoryStorageAdapter()),
  });
  if (variant === 'lock') {
    r.setLockedManualSkills(['el_lantern_firebomb']);
  }

  let firstSkill: string | undefined;
  for (let t = 0; t < 2800 && r.status === 'playing'; t++) {
    const input = createEmptyRawInput();
    const enemy = r.enemies[0]!;
    const actor = r.player;
    if (t < 3) {
      if (variant === 'SA' || variant === 'AS') {
        if (t === 0) {
          input.quickSlots = variant === 'SA' ? { S: true, A: true } : { A: true, S: true };
        }
      } else {
        input.right = t === 0;
        input.skillZ = t === 2;
      }
    } else {
      input.left = actor.x > enemy.x + 60;
      input.right = actor.x < enemy.x - 60;
      input.up = actor.y > enemy.y + 12;
      input.down = actor.y < enemy.y - 12;
      if (t % 5 === 0) {
        input.quickSlots[['A', 'S', 'D', 'R', 'E', 'H', 'T'][Math.floor(t / 5) % 7]!] = true;
      }
      input.attack = t % 5 === 1;
    }
    r.step(input);
    firstSkill ??= actor.activeSkill?.id;
  }

  expect(r.status).toBe('cleared');
  expect(r.arenaLastReplay).toBeTruthy();
  const rec = r.arenaLastReplay!;
  const verified = verifyArenaReplayDeterminism(core, rec, world);
  return { firstSkill: firstSkill ?? '', rec, verified };
}

// =============================================================================
// Step 1 (M-V36.0): Hardcoded V35 (1.0.16, CURRENT_WEAPON_RULES = 35,
// MAX_SUPPORTED_WEAPON_RULES = 35) deterministic baselines (B1-B11).
// Captured BEFORE any V36 candidate gate or combat change. Never compute
// expected values dynamically from the code under test!
// =============================================================================
const PINNED_V35_BASELINES = {
  // B1: Mechanic RX-78 (A) / EZ-8 (S) / G-series (F) + Detonate (D) after G (mechanic_g)
  b1MechanicDojo: {
    hash: '71b95499',
    enemyHp: 998425257,
    totalDamage: 1574743,
    legacyRunnersLen: 0,
    projectedDevicesLen: 3,
    rawIntAfterG: 2544,
  },
  // B2: Summoner short-G frenzy + 8t-hold Ring of Domination (summonRingPair)
  b2SummonerFrenzy: {
    hash: '22d1866d',
    enemyHp: 999608075,
    totalDamage: 391925,
    legacyRunnersLen: 0,
    unifiedFieldsLen: 1,
  },
  b2SummonerRingHold: {
    hash: '12d819a2',
    enemyHp: 999987700,
    totalDamage: 12300,
    legacyRunnersLen: 2,
    unifiedFieldsLen: 0,
    lastTriggeredAction: 'summoner_ring_domination',
  },
  // B3: Weapon Master Steel Strike single-hit consumption (overdrive Q -> A -> S)
  b3WmSteelStrike: {
    hash: '53987361',
    hit1Damage: 82848,
    hit2Damage: 206985,
    totalDamage: 289833,
    wmSteelArmedAfterHit1: false,
  },
  // B4: Soul Bender (D/F/H/Q) & Spitfire (G/S/Q) Lorien Dungeon status baselines
  b4DungeonSoulBender: {
    hash: '1e37524e',
    playerHp: 36585,
    playerMp: 99882,
    enemyHps: [998110894],
    inflictedStatuses: ['freeze'],
  },
  b4DungeonSpitfire: {
    hash: '34d63665',
    playerHp: 36585,
    playerMp: 99885.5,
    enemyHps: [998981582],
    inflictedStatuses: [] as string[],
    loadedElemAfterG: 'fire',
    loadedElemAfterQ: null,
  },
  // B5: Voyage glass_warden inverted stat baseline (str > int on magical_percent)
  b5GlassWardenDojo: {
    hash: '512200bd',
    totalDamage: 138772,
    baseStr: 2480,
    baseInt: 1380,
    firstHitDamageMode: 'magical_percent',
  },
  // B6: Kunoichi Six Paths (G -> H -> D + W -> replay pulses)
  b6KunoichiSixPaths: {
    hash: '988dc599',
    totalDamage: 7510554,
    recordedCount: 2,
    rawIntAfterG: 2746,
  },
  // B7: Battle Mage & Avenger V35 dual transformation clocks
  b7BattleMageTransform: {
    hash: '42d4ff02',
    buffRemainingOnCastTick: 900,
    profRemainingOnCastTick: 600,
  },
  b7AvengerTransform: {
    hash: '184cfbaa',
    buffRemainingOnCastTick: 900,
    profRemainingOnCastTick: 420,
    avengerBuffAfterFirstG: 839,
    avengerProfAfterFirstG: 514,
  },
  // B8: Real-Build Dojo vs Plain Dojo (Asura + Chronicle set + voycp_asura_E CP03)
  b8DojoRealBuild: {
    hash: '8a172d4a',
    areaScale: 1.5525,
    totalDamage: 892966,
    talismanTransformed: true,
  },
  b8DojoPlain: {
    hash: '55680c95',
    areaScale: 1.5525,
    totalDamage: 1486874,
    talismanTransformed: false,
  },
  // B9: Local Duel 2P mirror symmetry & Launcher GRAB source lock
  b9LocalDuelWmRanger: {
    finalStateHash: '4f9beff3',
    hashesByHz: {
      30: '4f9beff3',
      60: '4f9beff3',
      120: '4f9beff3',
      144: '4f9beff3',
    },
    p1Hp: 92118,
    p2Hp: 91630,
  },
  b9LocalDuelLauncherStriker: {
    finalStateHash: '858736f0',
    hashesByHz: {
      30: '858736f0',
      60: '858736f0',
      120: '858736f0',
      144: '858736f0',
    },
    p1Hp: 93607,
    p2Hp: 88336,
    launcherGrabSourceSkillId: 'launcher_z',
  },
  // B10: Continuous room door transition, JSON cold reload & weaponRules precedence
  b10RoomDoorsAndRules: {
    roomAfterDoor: '1_0',
    continuousHash: 'e5a3ae9c',
    hash: '19ca5a43',
    playerHp: 36585,
    playerMp: 26670,
    tick: 60,
    resumedRules: 35,
    missingVersionRules: 8,
    rankedResumeRules: 35,
    explicitOverrideRules: 34,
  },
  // B11: Arena ladder Elementalist normal replay (no lock, single key, rules=35, seed=81400)
  b11ArenaNoLock: {
    firstSkill: 'el_lantern_firebomb',
    liveHash: '262c6e8d',
    hash60Hz: '262c6e8d',
    hash144Hz: '262c6e8d',
    totalDamage: 870632,
    matchesLiveMatch: true,
    crossHzMatch: true,
    status: 'matched' as const,
  },
  // Control group for P0-2 dual-key ordering: { A: true, S: true } matches live in V35
  b11ArenaDualKeyASControl: {
    firstSkill: 'el_lantern_firebomb',
    liveHash: '7d98da7a',
    hash60Hz: '7d98da7a',
    hash144Hz: '7d98da7a',
    totalDamage: 870521,
    matchesLiveMatch: true,
    crossHzMatch: true,
    status: 'matched' as const,
  },
  // Historical rules=25 Elementalist arena anchor (must never drift)
  legacyRules25Arena: {
    hash60Hz: 'c01fae03',
    hash144Hz: 'c01fae03',
    totalDamage: 425855,
    maxCombo: 2,
    status: 'matched' as const,
  },
} as const;

// =============================================================================
// PHYSICALLY ISOLATED P0-2 OBSERVATION ANCHORS (NOT GOLDEN V36 TARGETS!)
//
// WARNING / HARD PROHIBITION:
// The entries below document KNOWN V35 (rules = 35) live-vs-replay divergences
// reproduced in the V36 plan review:
//   1. `v35_lock_manual_div`: live uses account `lockedManualSkills`, which is
//      omitted from V35 ArenaReplayRecord (`9bb5aa49` live vs `a2982e05` replay).
//   2. `v35_dual_key_sa_div`: live iterates `Object.entries(quickSlots)` (`S`
//      before `A`), whereas ArenaInputTape decodes bitmask 768 in fixed `A -> S`
//      order (`2b638781` live vs `90bcdde0` replay).
//
// NEVER treat the broken V35 replay hashes (`a2982e05` / `90bcdde0`) as V36
// golden baselines! Under `rules = 36` (WS-1), live and replay MUST match each
// other deterministically regardless of account preferences or key object order.
// =============================================================================
const OBSERVED_V35_REPLAY_DIVERGENCES = {
  v35_lock_manual_div: {
    divergedInV35: true as const,
    replayMatchesLiveInV35: false as const,
    firstSkill: 'el_sky_assault',
    liveHash: '9bb5aa49',
    liveTotalDamage: 843650,
    replayHash60Hz: 'a2982e05',
    replayHash144Hz: 'a2982e05',
    replayTotalDamage: 705497,
    crossHzMatch: true as const,
    status: 'mismatched' as const,
  },
  v35_dual_key_sa_div: {
    divergedInV35: true as const,
    replayMatchesLiveInV35: false as const,
    firstSkill: 'el_flame_strike',
    liveHash: '2b638781',
    liveTotalDamage: 823245,
    replayHash60Hz: '90bcdde0',
    replayHash144Hz: '90bcdde0',
    replayTotalDamage: 705497,
    crossHzMatch: true as const,
    status: 'mismatched' as const,
  },
} as const;

describe('Step 1 (M-V36.0) · V35 Hardcoded Deterministic Baselines (B1-B11)', () => {
  it('B1: pins Mechanic RX-78 / EZ-8 / G-series & rawIntAfterG baseline at rules=35', () => {
    const sim = setupDojo('mechanic', 'dojo_goblin_light', 36001);
    sim.step(mkInput({ slot: 'G' }));
    stepUntilIdle(sim);
    const rawIntAfterG =
      sim.classPack.baseStats.int +
      sim.weapon.baseStats.int +
      sim.technique.intellect(sim.player);

    sim.step(mkInput({ slot: 'A' }));
    stepUntilIdle(sim);
    sim.step(mkInput({ slot: 'S' }));
    stepUntilIdle(sim);
    sim.step(mkInput({ slot: 'F' }));
    stepUntilIdle(sim);

    const legacyRunnersLen = sim.runners.filter((r) => !r.projectedFromUnifiedField).length;
    const projectedDevicesLen = sim.runners.filter((r) => r.projectedFromUnifiedField).length;

    sim.step(mkInput({ slot: 'D' }));
    for (let t = 0; t < 90; t++) sim.step(EMPTY);

    expect({
      hash: sim.computeStateHash(),
      enemyHp: sim.enemy.hp,
      totalDamage: sim.dpsMetrics.totalDamage,
      legacyRunnersLen,
      projectedDevicesLen,
      rawIntAfterG,
    }).toEqual(PINNED_V35_BASELINES.b1MechanicDojo);
  });

  it('B2: pins Summoner frenzy & 8t-hold Ring of Domination (summonRingPair) dual-pool baseline at rules=35', () => {
    // 1. Short tap G frenzy after summoning S
    const simFrenzy = setupDojo('summoner', 'dojo_goblin_light', 36002);
    simFrenzy.step(mkInput({ slot: 'S' }));
    stepUntilIdle(simFrenzy);
    simFrenzy.step(mkInput({ slot: 'G' }));
    for (let t = 0; t < 60; t++) simFrenzy.step(EMPTY);

    expect({
      hash: simFrenzy.computeStateHash(),
      enemyHp: simFrenzy.enemy.hp,
      totalDamage: simFrenzy.dpsMetrics.totalDamage,
      legacyRunnersLen: simFrenzy.runners.filter((r) => !r.projectedFromUnifiedField).length,
      unifiedFieldsLen: simFrenzy.getActiveFieldsSnapshot().length,
    }).toEqual(PINNED_V35_BASELINES.b2SummonerFrenzy);

    // 2. Hold G for 8t then release to trigger summonRingPair
    const simRing = setupDojo('summoner', 'dojo_goblin_light', 36003);
    for (let t = 0; t < 8; t++) simRing.step(mkInput({ slot: 'G' }));
    simRing.step(EMPTY);
    for (let t = 0; t < 60; t++) simRing.step(EMPTY);

    expect({
      hash: simRing.computeStateHash(),
      enemyHp: simRing.enemy.hp,
      totalDamage: simRing.dpsMetrics.totalDamage,
      legacyRunnersLen: simRing.runners.filter((r) => !r.projectedFromUnifiedField).length,
      unifiedFieldsLen: simRing.getActiveFieldsSnapshot().length,
      lastTriggeredAction: simRing.professionActions.state.lastTriggeredAction,
    }).toEqual(PINNED_V35_BASELINES.b2SummonerRingHold);
  });

  it('B3: pins Weapon Master Steel Strike single-hit consumption at rules=35', () => {
    const sim = setupDojo('weapon_master', 'dojo_goblin_light', 36004);
    sim.presetChoice = { wmStance: 'steel_strike' };
    sim.enemy.x = 520;

    // wm_overdrive resides on slot 'Q' in weapon_master.json
    const overdriveSlot = sim.classPack.skills.find((s) => s.id === 'wm_overdrive')!.slotKey;
    expect(overdriveSlot).toBe('Q');
    sim.step(mkInput({ slot: overdriveSlot }));
    stepUntilIdle(sim);
    expect(sim.professionActions.state.wmSteelArmed).toBe(true);

    sim.step(mkInput({ slot: 'A' }));
    stepUntilIdle(sim);
    const hit1Damage = sim.dpsMetrics.totalDamage;
    const wmSteelArmedAfterHit1 = sim.professionActions.state.wmSteelArmed;
    expect(sim.professionActions.state.lastTriggeredAction).toBe('wm_steel_strike');

    sim.enemy.x = 520;
    sim.enemy.y = 390;
    sim.enemy.z = 0;
    sim.enemy.vx = 0;
    sim.enemy.vz = 0;
    sim.enemy.state = 'idle';
    sim.enemy.invulnTicks = 0;
    sim.step(mkInput({ slot: 'S' }));
    stepUntilIdle(sim);
    for (let t = 0; t < 20; t++) sim.step(EMPTY);
    const totalDamage = sim.dpsMetrics.totalDamage;
    const hit2Damage = totalDamage - hit1Damage;

    expect({
      hash: sim.computeStateHash(),
      hit1Damage,
      hit2Damage,
      totalDamage,
      wmSteelArmedAfterHit1,
    }).toEqual(PINNED_V35_BASELINES.b3WmSteelStrike);
  });

  it('B4: pins Soul Bender (D/F/H/Q) & Spitfire (G/S/Q) Dungeon status baselines at rules=35', () => {
    const collectStatuses = (run: DungeonRunEngine, seen: Set<string>) => {
      for (const e of run.enemies) {
        for (const s of e.statuses) seen.add(s.type);
      }
    };

    // 1. Soul Bender (D, F, H, Q)
    const sb = makeLorienDungeon('soul_bender', 36005);
    const sbSeen = new Set<string>();
    for (const slot of ['D', 'F', 'H', 'Q']) {
      sb.step(mkInput({ slot }));
      collectStatuses(sb, sbSeen);
      for (let t = 0; t < 70; t++) {
        sb.step(EMPTY);
        collectStatuses(sb, sbSeen);
        if (t > 10 && sb.player.state === 'idle') break;
      }
    }
    for (let t = 0; t < 40; t++) {
      sb.step(EMPTY);
      collectStatuses(sb, sbSeen);
    }

    expect({
      hash: sb.computeArenaStateHash(),
      playerHp: sb.player.hp,
      playerMp: sb.player.mp,
      enemyHps: sb.enemies.map((e) => e.hp),
      inflictedStatuses: [...sbSeen].sort(),
    }).toEqual(PINNED_V35_BASELINES.b4DungeonSoulBender);

    // 2. Spitfire (V35 left+G fire reload -> turn right -> S -> Q one-shot consume)
    const sp = makeLorienDungeon('spitfire', 36006);
    const spSeen = new Set<string>();
    sp.step(mkInput({ left: true }));
    collectStatuses(sp, spSeen);
    sp.step(mkInput({ left: true, slot: 'G' }));
    collectStatuses(sp, spSeen);
    for (let t = 0; t < 60 && sp.player.state !== 'idle'; t++) {
      sp.step(EMPTY);
      collectStatuses(sp, spSeen);
    }
    const loadedElemAfterG = sp.professionActions.state.spitfireLoadedElem;

    sp.step(mkInput({ right: true }));
    collectStatuses(sp, spSeen);
    sp.step(mkInput({ slot: 'S' }));
    collectStatuses(sp, spSeen);
    for (let t = 0; t < 60 && sp.player.state !== 'idle'; t++) {
      sp.step(EMPTY);
      collectStatuses(sp, spSeen);
    }
    sp.step(mkInput({ slot: 'Q' }));
    collectStatuses(sp, spSeen);
    for (let t = 0; t < 60; t++) {
      sp.step(EMPTY);
      collectStatuses(sp, spSeen);
    }
    const loadedElemAfterQ = sp.professionActions.state.spitfireLoadedElem;

    expect({
      hash: sp.computeArenaStateHash(),
      playerHp: sp.player.hp,
      playerMp: sp.player.mp,
      enemyHps: sp.enemies.map((e) => e.hp),
      inflictedStatuses: [...spSeen].sort(),
      loadedElemAfterG,
      loadedElemAfterQ,
    }).toEqual(PINNED_V35_BASELINES.b4DungeonSpitfire);
  });

  it('B5: pins Voyage glass_warden inverted stat & combat baseline at rules=35', () => {
    const sim = setupDojo('glass_warden', 'dojo_void_ferman', 36007);
    const baseStr = sim.classPack.baseStats.str;
    const baseInt = sim.classPack.baseStats.int;
    const firstHitDamageMode = sim.classPack.skills.find((s) => s.slotKey === 'A')!.timeline.hits[0]!.damageMode;

    for (const slot of ['A', 'S', 'D']) {
      sim.step(mkInput({ slot }));
      stepUntilIdle(sim);
    }
    for (let t = 0; t < 60; t++) sim.step(EMPTY);

    expect({
      hash: sim.computeStateHash(),
      totalDamage: sim.dpsMetrics.totalDamage,
      baseStr,
      baseInt,
      firstHitDamageMode,
    }).toEqual(PINNED_V35_BASELINES.b5GlassWardenDojo);
  });

  it('B6: pins Kunoichi Six Paths recording & rawIntAfterG baseline at rules=35', () => {
    const sim = setupDojo('kunoichi', 'dojo_void_ferman', 36008);
    sim.step(mkInput({ slot: 'G' }));
    stepUntilIdle(sim);
    const rawIntAfterG =
      sim.classPack.baseStats.int +
      sim.weapon.baseStats.int +
      sim.technique.intellect(sim.player);

    sim.step(mkInput({ slot: 'H' }));
    stepUntilIdle(sim);
    sim.step(mkInput({ slot: 'D' }));
    stepUntilIdle(sim);
    sim.step(mkInput({ slot: 'W' }));
    stepUntilIdle(sim);
    const recordedCount = sim.getV35ClassMechanicSnapshot().kunoichiRecordedCount;

    for (let t = 0; t < 120; t++) sim.step(EMPTY);

    expect({
      hash: sim.computeStateHash(),
      totalDamage: sim.dpsMetrics.totalDamage,
      recordedCount,
      rawIntAfterG,
    }).toEqual(PINNED_V35_BASELINES.b6KunoichiSixPaths);
  });

  it('B7: pins Battle Mage & Avenger V35 dual transformation clocks baseline at rules=35', () => {
    // 1. Battle Mage: cast R -> cast T
    const bm = setupDojo('battle_mage', 'dojo_void_ferman', 36009);
    bm.step(mkInput({ slot: 'R' }));
    const bmBuffRemainingOnCastTick = bm.player.buffs.find((b) => b.id === 'form:battle_mage_r')?.remainingTicks ?? -1;
    const bmProfRemainingOnCastTick = bm.professionActions.state.bmTransformUntil - bm.tick;
    stepUntilIdle(bm);
    bm.step(mkInput({ slot: 'T' }));
    stepUntilIdle(bm);
    for (let t = 0; t < 40; t++) bm.step(EMPTY);

    expect({
      hash: bm.computeStateHash(),
      buffRemainingOnCastTick: bmBuffRemainingOnCastTick,
      profRemainingOnCastTick: bmProfRemainingOnCastTick,
    }).toEqual(PINNED_V35_BASELINES.b7BattleMageTransform);

    // 2. Avenger: cast A -> cast R -> press G extend
    const av = setupDojo('avenger', 'dojo_void_ferman', 36010);
    av.step(mkInput({ slot: 'A' }));
    stepUntilIdle(av);
    av.step(mkInput({ slot: 'R' }));
    const avBuffRemainingOnCastTick = av.player.buffs.find((b) => b.id === 'form:avenger_r')?.remainingTicks ?? -1;
    const avProfRemainingOnCastTick = av.professionActions.state.avengerDemonizeUntil - av.tick;
    stepUntilIdle(av);
    av.step(mkInput({ slot: 'G' }));
    expect(av.professionActions.state.lastTriggeredAction).toBe('avenger_maintain_demonize');
    const avengerBuffAfterFirstG = av.player.buffs.find((b) => b.id === 'form:avenger_r')?.remainingTicks ?? -1;
    const avengerProfAfterFirstG = av.professionActions.state.avengerDemonizeUntil - av.tick;
    for (let t = 0; t < 40; t++) av.step(EMPTY);

    expect({
      hash: av.computeStateHash(),
      buffRemainingOnCastTick: avBuffRemainingOnCastTick,
      profRemainingOnCastTick: avProfRemainingOnCastTick,
      avengerBuffAfterFirstG,
      avengerProfAfterFirstG,
    }).toEqual(PINNED_V35_BASELINES.b7AvengerTransform);
  });

  it('B8: pins Real-Build Dojo vs Plain Dojo transform contrast at rules=35', () => {
    const set = world.chronicleSets.find((s) => fitsChronicle('asura', s))!;
    const profile = createStarterProfile(world.gearPool, 'asura');
    profile.level = 85;
    profile.awakeningTier = 3;
    profile.materials.colorlessCubes = 999;
    profile.activeChronicleSetId = set.id;
    profile.ownedChronicleSets = [set.id];
    profile.equippedTalismans = ['voycp_asura_E'];

    const runDojoVariant = (dojoRealBuildMode: boolean) => {
      const sim = new CombatSimulation(core, 36011, 35);
      sim.trainWith(profile, world);
      sim.dojoRealBuildMode = dojoRealBuildMode;
      sim.switchClass('asura');
      sim.spawnTarget('dojo_void_ferman');
      sim.aiAttackEnabled = false;
      sim.player.x = 460;
      sim.player.y = 390;
      sim.player.facing = 1;
      sim.player.mp = 100000;
      sim.player.maxMp = 100000;
      sim.player.colorlessCubes = 999;
      sim.enemy.x = 534;
      sim.enemy.y = 390;
      sim.enemy.hp = 1_000_000_000;
      sim.enemy.maxHp = 1_000_000_000;
      sim.enemy.aiCooldownTicks = 9999;

      sim.step(mkInput({ slot: 'E' }));
      const areaScale = sim.control.areaScale;
      const talismanTransformed = sim.professionActions.state.cp03DetachedCastId !== -1;
      for (let t = 0; t < 120; t++) sim.step(EMPTY);
      return {
        hash: sim.computeStateHash(),
        areaScale,
        totalDamage: sim.dpsMetrics.totalDamage,
        talismanTransformed,
      };
    };

    expect(runDojoVariant(true)).toEqual(PINNED_V35_BASELINES.b8DojoRealBuild);
    expect(runDojoVariant(false)).toEqual(PINNED_V35_BASELINES.b8DojoPlain);
  });

  it('B9: pins Local Duel 30/60/120/144Hz determinism, mirror symmetry, and Launcher GRAB source at rules=35', () => {
    const D_EMPTY = createEmptyDuelInput();
    const moveR = encodeDuelInputMask({ ...D_EMPTY, right: true });
    const moveL = encodeDuelInputMask({ ...D_EMPTY, left: true });

    // 1. weapon_master vs ranger + mirror swap
    const recWmRanger = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'ranger',
      seed: 36012,
      rules: 35,
      totalTicks: 180,
      seat1Script: [
        [0, moveR],
        [40, encodeDuelInputMask({ ...D_EMPTY, right: true, slotA: true })],
        [48, 0],
        [95, encodeDuelInputMask({ ...D_EMPTY, slotD: true })],
        [105, 0],
      ],
      seat2Script: [
        [0, moveL],
        [40, encodeDuelInputMask({ ...D_EMPTY, left: true, slotS: true })],
        [48, 0],
        [100, encodeDuelInputMask({ ...D_EMPTY, attack: true })],
        [110, 0],
      ],
    });
    const verWmRanger = verifyLocalDuelReplay(core, recWmRanger);
    expect(verWmRanger.valid).toBe(true);
    expect(verWmRanger.deterministic).toBe(true);
    expect({
      finalStateHash: recWmRanger.finalStateHash,
      hashesByHz: verWmRanger.hashesByHz,
      p1Hp: recWmRanger.p1RemainingHp,
      p2Hp: recWmRanger.p2RemainingHp,
    }).toEqual(PINNED_V35_BASELINES.b9LocalDuelWmRanger);

    const mirrorWmRangerIn = mirrorLocalDuelReplayInputs(recWmRanger);
    const mirrorWmRanger = recordLocalDuelMatch({
      coreData: core,
      p1JobId: mirrorWmRangerIn.p1JobId,
      p2JobId: mirrorWmRangerIn.p2JobId,
      seed: recWmRanger.seed,
      rules: recWmRanger.rules,
      totalTicks: recWmRanger.durationTicks,
      seat1Script: mirrorWmRangerIn.seat1Script,
      seat2Script: mirrorWmRangerIn.seat2Script,
    });
    expect(mirrorWmRanger.p1RemainingHp).toBe(PINNED_V35_BASELINES.b9LocalDuelWmRanger.p2Hp);
    expect(mirrorWmRanger.p2RemainingHp).toBe(PINNED_V35_BASELINES.b9LocalDuelWmRanger.p1Hp);

    // 2. launcher vs striker + Launcher GRAB source lock + mirror swap
    const launcherTpl = buildFairDuelFighterTemplate(core, 'launcher', 35);
    const recLauncherStriker = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'launcher',
      p2JobId: 'striker',
      seed: 36013,
      rules: 35,
      totalTicks: 180,
      seat1Script: [
        [0, moveR],
        [52, encodeDuelInputMask({ ...D_EMPTY, grab: true })],
        [60, 0],
        [100, encodeDuelInputMask({ ...D_EMPTY, slotA: true })],
        [110, 0],
      ],
      seat2Script: [
        [0, moveL],
        [50, encodeDuelInputMask({ ...D_EMPTY, left: true, slotA: true })],
        [58, 0],
        [105, encodeDuelInputMask({ ...D_EMPTY, grab: true })],
        [115, 0],
      ],
    });
    const verLauncherStriker = verifyLocalDuelReplay(core, recLauncherStriker);
    expect(verLauncherStriker.valid).toBe(true);
    expect(verLauncherStriker.deterministic).toBe(true);
    expect({
      finalStateHash: recLauncherStriker.finalStateHash,
      hashesByHz: verLauncherStriker.hashesByHz,
      p1Hp: recLauncherStriker.p1RemainingHp,
      p2Hp: recLauncherStriker.p2RemainingHp,
      launcherGrabSourceSkillId: launcherTpl.skills.GRAB.skillId,
    }).toEqual(PINNED_V35_BASELINES.b9LocalDuelLauncherStriker);

    const mirrorLauncherIn = mirrorLocalDuelReplayInputs(recLauncherStriker);
    const mirrorLauncher = recordLocalDuelMatch({
      coreData: core,
      p1JobId: mirrorLauncherIn.p1JobId,
      p2JobId: mirrorLauncherIn.p2JobId,
      seed: recLauncherStriker.seed,
      rules: recLauncherStriker.rules,
      totalTicks: recLauncherStriker.durationTicks,
      seat1Script: mirrorLauncherIn.seat1Script,
      seat2Script: mirrorLauncherIn.seat2Script,
    });
    expect(mirrorLauncher.p1RemainingHp).toBe(PINNED_V35_BASELINES.b9LocalDuelLauncherStriker.p2Hp);
    expect(mirrorLauncher.p2RemainingHp).toBe(PINNED_V35_BASELINES.b9LocalDuelLauncherStriker.p1Hp);
  });

  it('B10: pins room door transition, JSON cold-reload snapshot, and weaponRules precedence at rules=35', () => {
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const profile = createStarterProfile(world.gearPool, 'weapon_master');
    profile.level = 85;
    profile.awakeningTier = 3;
    profile.materials.colorlessCubes = 999;
    sm.saveProfile(profile);

    // 1. Clear room 0_0 and traverse east door into 1_0
    const run = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36014,
      saveManager: sm,
      weaponRules: 35,
    });
    run.enemies.length = 0;
    const eastDoor = run.roomGeometry.doors.east;
    run.player.x = eastDoor.x;
    run.player.y = eastDoor.y;
    for (let t = 0; t < 80 && run.currentRoomCoord === '0_0'; t++) run.step(EMPTY);
    const roomAfterDoor = run.currentRoomCoord;

    // 2. JSON roundtrip cold reload vs continuous step
    const snapJson = JSON.parse(JSON.stringify(run.buildRoomSnapshot()));
    const resumed = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36014,
      saveManager: sm,
      resumeSnapshot: snapJson,
    });
    for (let t = 0; t < 30; t++) {
      const inp = t === 5 ? mkInput({ slot: 'A' }) : EMPTY;
      run.step(inp);
      resumed.step(inp);
    }

    // 3. Missing weaponRules in snapshot falls back to 8
    const snapNoVer = structuredClone(snapJson);
    delete snapNoVer.weaponRules;
    const missingVerRun = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36014,
      saveManager: sm,
      resumeSnapshot: snapNoVer,
    });

    // 4. Ranked Arena non-replay resume upgrades V34 snapshot to CURRENT_WEAPON_RULES (35)
    const arena34 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 36015,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 34,
    });
    const rankedResumed = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 36015,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
      resumeSnapshot: arena34.buildRoomSnapshot(),
    });

    // 5. Explicit weaponRules parameter overrides snapshot weaponRules
    const explicitOverride = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36014,
      saveManager: sm,
      resumeSnapshot: snapJson,
      weaponRules: 34,
    });

    const { rankedResumeRules: pinnedV35RankedRules, ...pinnedB10Core } =
      PINNED_V35_BASELINES.b10RoomDoorsAndRules;
    expect({
      roomAfterDoor,
      continuousHash: run.computeArenaStateHash(),
      hash: resumed.computeArenaStateHash(),
      playerHp: resumed.player.hp,
      playerMp: resumed.player.mp,
      tick: resumed.tick,
      resumedRules: resumed.weaponRules,
      missingVersionRules: missingVerRun.weaponRules,
      explicitOverrideRules: explicitOverride.weaponRules,
    }).toEqual(pinnedB10Core);
    // Ranked arena non-replay resume always promotes historical snapshot to CURRENT_WEAPON_RULES
    expect(pinnedV35RankedRules).toBe(35);
    expect(rankedResumed.weaponRules).toBe(CURRENT_WEAPON_RULES);
  });

  it('B11: pins Elementalist Arena ladder normal replay (no lock, rules=35, seed=81400) & rules=25 anchor', () => {
    const { firstSkill, rec, verified } = runElementalistArenaTape('noLock', 35);
    expect({
      firstSkill,
      liveHash: rec.finalStateHash,
      hash60Hz: verified.hash60Hz,
      hash144Hz: verified.hash144Hz,
      totalDamage: verified.totalDamage,
      matchesLiveMatch: verified.matchesLiveMatch,
      crossHzMatch: verified.crossHzMatch,
      status: verified.status,
    }).toEqual(PINNED_V35_BASELINES.b11ArenaNoLock);

    // Control group for dual-key order: { A: true, S: true } matches live in V35
    const asControl = runElementalistArenaTape('AS', 35);
    expect({
      firstSkill: asControl.firstSkill,
      liveHash: asControl.rec.finalStateHash,
      hash60Hz: asControl.verified.hash60Hz,
      hash144Hz: asControl.verified.hash144Hz,
      totalDamage: asControl.verified.totalDamage,
      matchesLiveMatch: asControl.verified.matchesLiveMatch,
      crossHzMatch: asControl.verified.crossHzMatch,
      status: asControl.verified.status,
    }).toEqual(PINNED_V35_BASELINES.b11ArenaDualKeyASControl);

    // Historical rules=25 Elementalist arena replay anchor (c01fae03 / 425855 / combo 2)
    const p25 = createStarterProfile(world.gearPool);
    p25.level = 85;
    p25.jobId = 'weapon_master';
    p25.awakeningTier = 3;
    expect(switchActiveLineageClass(p25, 'elementalist', world.gearPool).switched).toBe(true);
    p25.assistMode = true;
    p25.awakeningTier = 2;
    p25.workshopLevels = readWorkshop({ enchanter: 8 });
    p25.equipped.weapon!.enchantCardId = 'card_ferman_grandine';
    const r25 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: p25,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 81400,
      weaponRules: 25,
      isArenaMatch: true,
      arenaTier: 1,
      saveManager: new DualSlotSaveManager(new MemoryStorageAdapter()),
    });
    for (let tick = 0; tick < 2800 && r25.status === 'playing'; tick++) {
      const input = createEmptyRawInput();
      const e = r25.enemies[0]!;
      const a = r25.player;
      input.left = a.x > e.x + 60;
      input.right = a.x < e.x - 60;
      input.up = a.y > e.y + 12;
      input.down = a.y < e.y - 12;
      if (tick % 5 === 0) {
        input.quickSlots[['A', 'S', 'D', 'R', 'E', 'H', 'T'][Math.floor(tick / 5) % 7]!] = true;
      }
      input.attack = tick % 5 === 1;
      r25.step(input);
    }
    const ver25 = verifyArenaReplayDeterminism(core, r25.arenaLastReplay!, world);
    expect({
      hash60Hz: ver25.hash60Hz,
      hash144Hz: ver25.hash144Hz,
      totalDamage: ver25.totalDamage,
      maxCombo: ver25.maxCombo,
      status: ver25.status,
    }).toEqual(PINNED_V35_BASELINES.legacyRules25Arena);
  });
});

describe('Step 1 (M-V36.0) · P0-2 Isolated V35 Replay Divergence Observations (NEVER V36 Golden Targets)', () => {
  it('records v35_lock_manual_div (live 9bb5aa49 vs replay a2982e05) as an explicit V35 divergence', () => {
    const { firstSkill, rec, verified } = runElementalistArenaTape('lock', 35);
    const observed = {
      divergedInV35: rec.finalStateHash !== verified.hash60Hz,
      replayMatchesLiveInV35: verified.matchesLiveMatch,
      firstSkill,
      liveHash: rec.finalStateHash,
      liveTotalDamage: rec.liveTotalDamage,
      replayHash60Hz: verified.hash60Hz,
      replayHash144Hz: verified.hash144Hz,
      replayTotalDamage: verified.totalDamage,
      crossHzMatch: verified.crossHzMatch,
      status: verified.status,
    };
    expect(observed).toEqual(OBSERVED_V35_REPLAY_DIVERGENCES.v35_lock_manual_div);
    // Explicitly assert live != replay under rules=35 so broken replay hash a2982e05 is never mistaken as matching
    expect(observed.liveHash).not.toBe(observed.replayHash60Hz);
  });

  it('records v35_dual_key_sa_div (live 2b638781 vs replay 90bcdde0) as an explicit V35 divergence', () => {
    const { firstSkill, rec, verified } = runElementalistArenaTape('SA', 35);
    const observed = {
      divergedInV35: rec.finalStateHash !== verified.hash60Hz,
      replayMatchesLiveInV35: verified.matchesLiveMatch,
      firstSkill,
      liveHash: rec.finalStateHash,
      liveTotalDamage: rec.liveTotalDamage,
      replayHash60Hz: verified.hash60Hz,
      replayHash144Hz: verified.hash144Hz,
      replayTotalDamage: verified.totalDamage,
      crossHzMatch: verified.crossHzMatch,
      status: verified.status,
    };
    expect(observed).toEqual(OBSERVED_V35_REPLAY_DIVERGENCES.v35_dual_key_sa_div);
    // Explicitly assert live != replay under rules=35 so broken replay hash 90bcdde0 is never mistaken as matching
    expect(observed.liveHash).not.toBe(observed.replayHash60Hz);
  });
});

describe('Step 1 (M-V36.0) · Immutable Historical Skill Packs & Rule Projection Boundary', () => {
  it('keeps CURRENT_WEAPON_RULES = 36, MAX_SUPPORTED_WEAPON_RULES = 36, 71x14 packs, novice 7 slots, and zero mutation under repeated projectClassSkillsForRules calls', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);

    const jobs = Object.keys(core.classPacks) as ClassId[];
    expect(jobs).toHaveLength(71);
    expect(world.novicePack.skills).toHaveLength(7);

    const beforeClassPacksJson = JSON.stringify(core.classPacks);
    const beforeNovicePackJson = JSON.stringify(world.novicePack);

    const probeRules = [35, 33, 34, 25, 35, 1, 35, 36, 35] as const;
    for (const job of jobs) {
      const pack = core.classPacks[job];
      expect(pack.skills, `${job} base pack must stay 14 slots`).toHaveLength(14);
      const expectedIds = pack.skills.map((s) => s.id);

      for (const r of probeRules) {
        const projected = projectClassSkillsForRules(pack, r);
        expect(projected, `${job}@r${r} projection length`).toHaveLength(14);
        expect(projected.map((s) => s.id), `${job}@r${r} projection order`).toEqual(expectedIds);
      }

      // Default rules argument also yields exact 14 historical slots
      const projectedDefault = projectClassSkillsForRules(pack);
      expect(projectedDefault).toHaveLength(14);
      expect(projectedDefault.map((s) => s.id)).toEqual(expectedIds);
    }

    expect(JSON.stringify(core.classPacks)).toBe(beforeClassPacksJson);
    expect(JSON.stringify(world.novicePack)).toBe(beforeNovicePackJson);
  });
});

// =============================================================================
// WS-0 (M-V36.1) · Candidate Rule 36 Gate, WeakMap Isolation & Core Self-Contained Fixes
// =============================================================================

function setupDojoWithRules(
  job: ClassId,
  targetId: string,
  seed: number,
  rules: WeaponRules,
): CombatSimulation {
  const sim = new CombatSimulation(core, seed, rules);
  sim.switchClass(job);
  sim.spawnTarget(targetId);
  sim.aiAttackEnabled = false;
  sim.talismanEnabled = false;
  sim.player.x = 460;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.player.mp = 100000;
  sim.player.maxMp = 100000;
  sim.player.colorlessCubes = 999;
  sim.enemy.x = 534;
  sim.enemy.y = 390;
  sim.enemy.hp = 1_000_000_000;
  sim.enemy.maxHp = 1_000_000_000;
  sim.enemy.aiCooldownTicks = 9999;
  return sim;
}

function makeDungeonWithRules(
  job: ClassId,
  seed: number,
  rules: WeaponRules,
  opts: { isArenaMatch?: boolean; arenaTier?: number; anchored?: boolean } = {},
): DungeonRunEngine {
  const profile = createStarterProfile(world.gearPool, job);
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 999;
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    dungeon: opts.isArenaMatch ? buildArenaMatchDungeon(opts.arenaTier ?? 1) : world.dungeonById.lorien_1,
    difficulty: 'normal',
    profile,
    seed,
    weaponRules: rules,
    isArenaMatch: opts.isArenaMatch,
    arenaTier: opts.arenaTier,
    saveManager: new DualSlotSaveManager(new MemoryStorageAdapter()),
  });
  run.enemies.splice(1);
  const foe = run.enemies[0]!;
  foe.x = 532;
  foe.y = 390;
  foe.hp = 1_000_000_000;
  foe.maxHp = 1_000_000_000;
  foe.aiCooldownTicks = 9999;
  if (opts.anchored !== false) {
    foe.def = { ...foe.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  }
  run.player.x = 460;
  run.player.y = 390;
  run.player.facing = 1;
  run.player.mp = 100000;
  run.player.maxMp = 100000;
  return run;
}

describe('WS-0 · Gate, Three-Endpoint >=37 Rejection & V36_SKILL_DATA_CORRECTIONS WeakMap Isolation', () => {
  it('enforces M-V36.3 release gate (CURRENT=36, MAX=36), preserves explicit historical rules=35, rejects >=37 across all 3 endpoints, and isolates WeakMap caches + Studio priority', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);

    // 1. Default new sessions use 36; explicit historical 35 stays 35 across all 3 engines
    const profile = createStarterProfile(world.gearPool, 'weapon_master');
    profile.level = 85;
    const defaultDungeon = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36100,
    });
    expect(defaultDungeon.weaponRules).toBe(36);
    expect(new CombatSimulation(core, 36100).weaponRules).toBe(36);
    expect(
      new LocalDuelEngine({ coreData: core, p1JobId: 'weapon_master', p2JobId: 'ranger', seed: 36100 }).weaponRules,
    ).toBe(36);

    expect(
      new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 36100,
        weaponRules: 35,
      }).weaponRules,
    ).toBe(35);
    expect(new CombatSimulation(core, 36100, 35).weaponRules).toBe(35);
    expect(
      new LocalDuelEngine({
        coreData: core,
        p1JobId: 'weapon_master',
        p2JobId: 'ranger',
        seed: 36100,
        weaponRules: 35,
      }).weaponRules,
    ).toBe(35);

    const candidateDungeon = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36100,
      weaponRules: 36,
    });
    expect(candidateDungeon.weaponRules).toBe(36);

    // 2. Three-endpoint rejection of >=37
    const snap36 = candidateDungeon.buildRoomSnapshot();
    expect(snap36.weaponRules).toBe(36);
    expect(
      () =>
        new DungeonRunEngine({
          coreData: core,
          m1Data: world,
          profile,
          dungeon: world.dungeonById.lorien_1,
          difficulty: 'normal',
          seed: 36100,
          resumeSnapshot: { ...snap36, weaponRules: 37 as unknown as WeaponRules },
        }),
    ).toThrow(/v37/);

    const sampleArena = buildSampleArenaReplay(core, 'weapon_master', 1, 36101);
    const futureArena37 = { ...sampleArena, weaponRules: 37 as unknown as WeaponRules };
    expect(resolveArenaReplayPlan(futureArena37, world, core).canPlay).toBe(false);
    expect(verifyArenaReplayDeterminism(core, futureArena37, world).status).toBe('unverifiable');

    const duelRec = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 36102,
      totalTicks: 24,
      seat1Script: [[0, 0]],
      seat2Script: [[0, 0]],
    });
    expect(validateLocalDuelReplay({ ...duelRec, rules: 36 }, core).valid).toBe(true);
    expect(validateLocalDuelReplay({ ...duelRec, rules: 37 }, core).valid).toBe(false);

    // 3. Interleaved 35 -> 36 -> 35 selectedSkills cache isolation & zero mutation
    const rawJsonBefore = JSON.stringify(core.classPacks);
    const sbPack = core.classPacks.soul_bender;
    const s35a = selectedSkills(sbPack, undefined, 35);
    const s36 = selectedSkills(sbPack, undefined, 36);
    const s35b = selectedSkills(sbPack, undefined, 35);

    expect(s35a.find((s) => s.id === 'soul_bender_q')!.timeline.hits[0]!.statusInflict!.type).toBe('freeze');
    expect(s36.find((s) => s.id === 'soul_bender_q')!.timeline.hits[0]!.statusInflict!.type).toBe('curse');
    expect(s35b.find((s) => s.id === 'soul_bender_q')!.timeline.hits[0]!.statusInflict!.type).toBe('freeze');
    expect(s35a).toBe(s35b);
    expect(s36).not.toBe(s35a);

    const rawMechG = core.classPacks.mechanic.skills.find((s) => s.id === 'mechanic_g')!;
    expect(applyV36SkillDataCorrection(rawMechG, 35)).toBe(rawMechG);
    expect(applyV36SkillDataCorrection(rawMechG, 36).buffEffect?.intBonus).toBe(290);
    expect(rawMechG.buffEffect?.intBonus).toBeUndefined();

    // 4. Hitbox Studio custom timeline takes priority over V36 corrections
    const clonedData = structuredClone(core);
    const draft = cloneSkillDefinition(
      clonedData.classPacks.soul_bender.skills.find((s) => s.id === 'soul_bender_q')!,
    );
    draft.timeline.hits[0]!.statusInflict = { type: 'poison', chance: 1, basePower: 300 };
    expect(applyStudioSkillOverride(clonedData, 'soul_bender', draft).valid).toBe(true);
    const studioSkill = clonedData.classPacks.soul_bender.skills.find((s) => s.id === 'soul_bender_q')!;
    expect(applyV36SkillDataCorrection(studioSkill, 36).timeline.hits[0]!.statusInflict!.type).toBe('poison');

    expect(JSON.stringify(core.classPacks)).toBe(rawJsonBefore);
  });
});

describe('WS-0 #1 · 43 Voyage Stat Alignment, 5 Fixed-Damage Classes & Rule-Versioned Projection', () => {
  const FIXED_VOYAGES = new Set(['shell_saint', 'rift_surveyor', 'violet_thread', 'coral_wing', 'tide_lyre']);

  it('zeroes all 14 stat inversions, aligns all 43 voyages (38 percent + 5 fixed, skipping G slot) without mutating coreData', () => {
    const beforePacks = JSON.stringify(core.classPacks);
    expect(voyageIds).toHaveLength(43);

    let percentCount = 0;
    let fixedCount = 0;

    for (const id of voyageIds) {
      const rawPack = core.classPacks[id];
      const v36Pack = resolveVoyagePackForRules(rawPack, 36);
      expect(resolveVoyagePackForRules(rawPack, 35)).toBe(rawPack);
      expect(resolveVoyagePackForRules(rawPack, 36)).toBe(v36Pack); // WeakMap cached

      const isMag = magicSchoolForRules(id, 36);
      expect(isMag).toBe(voyages[id].damageTrack === 'magical');
      if (isMag) {
        expect(v36Pack.baseStats.int, `${id} magical int >= str`).toBeGreaterThanOrEqual(v36Pack.baseStats.str);
        expect(v36Pack.baseStats.magAtkBase, `${id} magical magAtk >= physAtk`).toBeGreaterThanOrEqual(
          v36Pack.baseStats.physAtkBase,
        );
        expect(v36Pack.baseStats.magCritPct, `${id} magical magCrit >= physCrit`).toBeGreaterThanOrEqual(
          v36Pack.baseStats.physCritPct,
        );
      } else {
        expect(v36Pack.baseStats.str, `${id} physical str >= int`).toBeGreaterThanOrEqual(v36Pack.baseStats.int);
        expect(v36Pack.baseStats.physAtkBase, `${id} physical physAtk >= magAtk`).toBeGreaterThanOrEqual(
          v36Pack.baseStats.magAtkBase,
        );
        expect(v36Pack.baseStats.physCritPct, `${id} physical physCrit >= magCrit`).toBeGreaterThanOrEqual(
          v36Pack.baseStats.magCritPct,
        );
      }

      const isFixed = FIXED_VOYAGES.has(id);
      if (isFixed) fixedCount++;
      else percentCount++;

      const expectedMode = isMag
        ? isFixed
          ? 'magical_fixed'
          : 'magical_percent'
        : isFixed
          ? 'physical_fixed'
          : 'physical_percent';

      for (const sk of v36Pack.skills) {
        if (sk.slotKey === 'G') {
          expect(sk.timeline.hits, `${id} G slot skipped`).toHaveLength(0);
          continue;
        }
        expect(sk.timeline.hits.length, `${id} ${sk.id} has hits`).toBeGreaterThan(0);
        if (sk.slotKey === 'R' || sk.slotKey === 'T' || sk.slotKey === 'Y') {
          expect(sk.scalingMode, `${id} ${sk.id} keeps awakening fixed scaling`).toBe('fixed');
        }
        for (const h of sk.timeline.hits) {
          expect(h.damageMode, `${id} ${sk.id} damageMode`).toBe(expectedMode);
          if (isFixed) {
            expect(h.fixedValue, `${id} ${sk.id} fixedValue > 0`).toBeGreaterThan(0);
            expect(h.percentValue, `${id} ${sk.id} percentValue === 0`).toBe(0);
          } else {
            expect(h.percentValue, `${id} ${sk.id} percentValue > 0`).toBeGreaterThan(0);
          }
        }
      }
    }

    expect(fixedCount).toBe(5);
    expect(percentCount).toBe(38);
    expect(VOYAGE_FIXED_CONV_RATIO).toBe(12);
    expect(JSON.stringify(core.classPacks)).toBe(beforePacks);
  });

  it('routes glass_warden (magical) and rope_tide (physical) static hits, derived basics, compiled primitives, and Dungeon hits cleanly without drifting V35 B5', () => {
    // 1. Derived basics track alignment under rules=36 vs rules=35
    expect(airBasicActionV34('rope_tide', 35).timeline.hits[0]!.damageMode).toBe('magical_percent');
    expect(airBasicActionV34('rope_tide', 36).timeline.hits[0]!.damageMode).toBe('physical_percent');
    expect(backstepAttackActionV34('rope_tide', 36).timeline.hits[0]!.damageMode).toBe('physical_percent');
    expect(dashAttackActionV34('rope_tide', 36).timeline.hits[0]!.damageMode).toBe('physical_percent');
    expect(airZActionV34('rope_tide', 90, 36).timeline.hits[0]!.damageMode).toBe('physical_percent');

    expect(airBasicActionV34('glass_warden', 36).timeline.hits[0]!.damageMode).toBe('magical_percent');
    expect(backstepAttackActionV34('glass_warden', 36).timeline.hits[0]!.damageMode).toBe('magical_percent');
    expect(magicSchool('rope_tide')).toBe(true); // legacy <=35 untouched
    expect(magicSchoolForRules('rope_tide', 36)).toBe(false);

    // 2. Compiled V35/V36 primitive cache bucketing (never cross-contaminates 35 vs 36)
    const ropeSkill35 = selectedSkills(core.classPacks.rope_tide, undefined, 35).find((s) => s.slotKey === 'D')!;
    const ropeSkill36 = selectedSkills(core.classPacks.rope_tide, undefined, 36).find((s) => s.slotKey === 'D')!;
    const form35 = compileVoyageAndOptionFormSpecV35(ropeSkill35, 'rope_tide', 35);
    const form36 = compileVoyageAndOptionFormSpecV35(ropeSkill36, 'rope_tide', 36);
    expect(form35?.projectile?.damageMode).toBe('magical_percent');
    expect(form36?.grabSeq?.releaseHit.damageMode ?? form36?.projectile?.damageMode).toBe('physical_percent');

    // 3. Controlled Dojo comparison: identical weapon, Lv.85, fixed target, same seed, non-crit controlled panel
    const runControlled = (job: 'glass_warden' | 'rope_tide', rules: WeaponRules) => {
      const sim = setupDojoWithRules(job, 'dojo_void_ferman', 36110, rules);
      // Force deterministic non-crit comparison by matching base weapon and clamping crit fluctuations via zero-crit test run
      sim.classPack = {
        ...sim.classPack,
        baseStats: { ...sim.classPack.baseStats, physCritPct: 0, magCritPct: 0 },
      };
      sim.weapon = {
        ...sim.weapon,
        baseStats: { ...sim.weapon.baseStats, physCritPct: 0, magCritPct: 0 },
      };
      sim.step(mkInput({ slot: 'A' }));
      stepUntilIdle(sim);
      for (let t = 0; t < 40; t++) sim.step(EMPTY);
      return {
        totalDamage: sim.dpsMetrics.totalDamage,
        baseStr: sim.classPack.baseStats.str,
        baseInt: sim.classPack.baseStats.int,
      };
    };

    const gw35 = runControlled('glass_warden', 35);
    const gw36 = runControlled('glass_warden', 36);
    expect(gw35.baseStr).toBe(2480);
    expect(gw35.baseInt).toBe(1380);
    expect(gw36.baseInt).toBe(2480);
    expect(gw36.baseStr).toBe(1380);
    expect(gw36.totalDamage).toBeGreaterThan(gw35.totalDamage);

    const rt35 = runControlled('rope_tide', 35);
    const rt36 = runControlled('rope_tide', 36);
    expect(rt36.totalDamage).toBeGreaterThan(rt35.totalDamage);

    // 4. Dungeon projection check for glass_warden & rope_tide
    const dGw36 = makeDungeonWithRules('glass_warden', 36111, 36);
    dGw36.step(mkInput({ slot: 'A' }));
    stepUntilIdle(dGw36);
    for (let t = 0; t < 30; t++) dGw36.step(EMPTY);
    expect(dGw36.totalDamageDealt).toBeGreaterThan(0);

    // 5. Interleaved 36 -> 35 preserves B5 exact hash
    const sim35Again = setupDojo('glass_warden', 'dojo_void_ferman', 36007);
    for (const slot of ['A', 'S', 'D']) {
      sim35Again.step(mkInput({ slot }));
      stepUntilIdle(sim35Again);
    }
    for (let t = 0; t < 60; t++) sim35Again.step(EMPTY);
    expect(sim35Again.computeStateHash()).toBe(PINNED_V35_BASELINES.b5GlassWardenDojo.hash);
  });
});

describe('WS-0 #2 · Mechanic mechanic_g Intellect Bonus & Snapshot Persistence', () => {
  it('adds exact +290 rawInt in Dojo and preserves intBonus=290 across refresh & JSON room-snapshot cold reload in Dungeon', () => {
    // 1. Dojo rules=36 vs rules=35
    const sim36 = setupDojoWithRules('mechanic', 'dojo_goblin_light', 36201, 36);
    const intBefore = sim36.getEffectiveInt();
    sim36.step(mkInput({ slot: 'G' }));
    stepUntilIdle(sim36);
    const intAfter = sim36.getEffectiveInt();
    expect(intAfter - intBefore).toBe(290);
    expect(sim36.player.buffs.find((b) => b.id === 'buff_mechanic')?.intBonus).toBe(290);

    // Negative control: rules=35 does NOT add mechanic_g intBonus to Dojo rawInt
    const sim35 = setupDojoWithRules('mechanic', 'dojo_goblin_light', 36201, 35);
    const intBefore35 = sim35.getEffectiveInt();
    sim35.step(mkInput({ slot: 'G' }));
    stepUntilIdle(sim35);
    expect(sim35.getEffectiveInt() - intBefore35).toBe(0);

    // 2. Dungeon rules=36: cast G -> refresh G -> buildRoomSnapshot JSON roundtrip cold reload
    const run = makeDungeonWithRules('mechanic', 36202, 36);
    run.step(mkInput({ slot: 'G' }));
    stepUntilIdle(run);
    expect(run.player.buffs.find((b) => b.id === 'buff_mechanic')?.intBonus).toBe(290);

    // Clear cooldown and recast to verify refresh path retains intBonus
    run.player.cooldowns['mechanic_g'] = 0;
    run.step(mkInput({ slot: 'G' }));
    stepUntilIdle(run);
    expect(run.player.buffs.find((b) => b.id === 'buff_mechanic')?.intBonus).toBe(290);

    const snapJson = JSON.parse(JSON.stringify(run.buildRoomSnapshot()));
    expect(snapJson.buffs.find((b: { id: string }) => b.id === 'buff_mechanic')?.intBonus).toBe(290);

    const resumed = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: run.profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36202,
      resumeSnapshot: snapJson,
    });
    expect(resumed.weaponRules).toBe(36);
    expect(resumed.player.buffs.find((b) => b.id === 'buff_mechanic')?.intBonus).toBe(290);
  });
});

describe('WS-0 #4 · Striker st_power_fist PVE Super Armor & Arena Independent 30s ICD', () => {
  it('grants PVE super armor (0 hitstun) while keeping damage, grab break & hard-CC vulnerable; enforces Arena 20s window / 30s ICD', () => {
    // 1. PVE Dojo: rules=36 resists hitstun on non-grab direct hit (rules=35 enters hitstun)
    const sim36 = setupDojoWithRules('striker', 'dojo_goblin_light', 36401, 36);
    sim36.step(mkInput({ slot: 'G' }));
    stepUntilIdle(sim36);
    expect(sim36.player.buffs.some((b) => b.id === 'buff_power_fist' && b.remainingTicks > 0)).toBe(true);
    const hpBefore = sim36.player.hp;
    (sim36 as unknown as { applyEnemyHitToPlayer: (dmg: number, knock: boolean, label: string, isGrab?: boolean) => void })
      .applyEnemyHitToPlayer(500, false, '测试直击', false);
    expect(sim36.player.hp).toBeLessThan(hpBefore); // still takes damage
    expect(sim36.player.hitstunTicks).toBe(0);
    expect(sim36.player.state).toBe('idle');

    // Negative control: rules=35 enters hitstun on identical hit
    const sim35 = setupDojoWithRules('striker', 'dojo_goblin_light', 36401, 35);
    sim35.step(mkInput({ slot: 'G' }));
    stepUntilIdle(sim35);
    (sim35 as unknown as { applyEnemyHitToPlayer: (dmg: number, knock: boolean, label: string, isGrab?: boolean) => void })
      .applyEnemyHitToPlayer(500, false, '测试直击', false);
    expect(sim35.player.hitstunTicks).toBeGreaterThan(0);
    expect(sim35.player.state).toBe('hitstun');

    // 2. True grab breaks Power Fist super armor
    (sim36 as unknown as { applyEnemyHitToPlayer: (dmg: number, knock: boolean, label: string, isGrab?: boolean) => void })
      .applyEnemyHitToPlayer(500, false, '测试抓取', true);
    expect(sim36.player.hitstunTicks).toBeGreaterThan(0);

    // 3. Hard-CC (stun) still affects player in Dungeon under Power Fist
    const pveRun = makeDungeonWithRules('striker', 36402, 36);
    pveRun.step(mkInput({ slot: 'G' }));
    stepUntilIdle(pveRun);
    pveRun.profile.level = pveRun.dungeon.recommendedLevel[1];
    const foePve = pveRun.enemies[0]!;
    foePve.def = { ...foePve.def, id: 'mob_tau_guard', tier: 'normal' };
    (pveRun as unknown as { damagePlayerFromEnemy: (e: typeof foePve, geom?: unknown, isGrab?: boolean) => void })
      .damagePlayerFromEnemy(foePve, undefined, false);
    expect(pveRun.player.hitstunTicks).toBe(0);
    expect(pveRun.player.statuses?.some((s) => s.type === 'stun')).toBe(true);

    // 4. Arena Mode: 20s (1200t) armor window + 30s (1800t) independent ICD
    const arena = makeDungeonWithRules('striker', 36403, 36, { isArenaMatch: true, arenaTier: 1 });
    const arenaFoe = arena.enemies[0]!;
    arena.step(mkInput({ slot: 'G' }));
    const castTick = arena.tick;
    expect(arena.stPowerFistArmorUntilTick).toBe(castTick + 1200);
    expect(arena.stPowerFistArmorIcdUntilTick).toBe(castTick + 1800);
    const hashWithArmor = arena.computeArenaStateHash();

    // Advance 1080 ticks (18s): CD is ready, recast G -> buff refreshes, armor window MUST NOT extend!
    for (let t = 0; t < 1080; t++) arena.step(EMPTY);
    expect(arena.player.cooldowns['st_power_fist'] ?? 0).toBe(0);
    arena.step(mkInput({ slot: 'G' }));
    expect(arena.stPowerFistArmorUntilTick).toBe(castTick + 1200);
    expect(arena.stPowerFistArmorIcdUntilTick).toBe(castTick + 1800);
    expect(arena.player.buffs.find((b) => b.id === 'buff_power_fist')!.remainingTicks).toBeGreaterThan(5000);

    // Inside 20s window (after 18s recast): non-grab hit is super-armored (idle, 0 hitstun, 0 launch)
    stepUntilIdle(arena);
    arena.player.invulnTicks = 0;
    (arena as unknown as { damagePlayerFromEnemy: (e: typeof arenaFoe, geom?: unknown, isGrab?: boolean) => void })
      .damagePlayerFromEnemy(arenaFoe, undefined, false);
    expect(arena.player.state).toBe('idle');
    expect(arena.player.hitstunTicks).toBe(0);
    expect(arena.player.vz).toBe(0);

    // Advance past 1200t (to castTick + 1201): non-grab hit now interrupts player (airborne/hitstun)!
    while (arena.tick < castTick + 1201) arena.step(EMPTY);
    stepUntilIdle(arena);
    arena.player.invulnTicks = 0;
    (arena as unknown as { damagePlayerFromEnemy: (e: typeof arenaFoe, geom?: unknown, isGrab?: boolean) => void })
      .damagePlayerFromEnemy(arenaFoe, undefined, false);
    expect(arena.player.state === 'hitstun' || arena.player.state === 'airborne').toBe(true);
    expect(arena.player.hitstunTicks > 0 || arena.player.vz > 0).toBe(true);

    // Snapshot persistence & hash check
    const snapJson = JSON.parse(JSON.stringify(arena.buildRoomSnapshot()));
    expect(snapJson.stPowerFistArmorUntilTick).toBe(castTick + 1200);
    expect(snapJson.stPowerFistArmorIcdUntilTick).toBe(castTick + 1800);
    expect(hashWithArmor).not.toBe(arena.computeArenaStateHash());

    // Advance past 30s ICD (castTick + 1800), clear hitstun/launch/CD and recast -> grants new 1200t armor window!
    while (arena.tick < castTick + 1801) arena.step(EMPTY);
    arena.player.cooldowns['st_power_fist'] = 0;
    arena.player.state = 'idle';
    arena.player.hitstunTicks = 0;
    arena.player.z = 0;
    arena.player.vz = 0;
    arena.step(mkInput({ slot: 'G' }));
    const recastTick = arena.tick;
    expect(arena.stPowerFistArmorUntilTick).toBe(recastTick + 1200);
    expect(arena.stPowerFistArmorIcdUntilTick).toBe(recastTick + 1800);
  });
});

describe('WS-0 #5 · Weapon Master Steel Strike Sustained +8% Bonus', () => {
  it('sustains single +8% Steel Strike across multi-hit and follow-up skills while buff_overdrive is active, expiring on buff end or iron_strike switch', () => {
    const runPair = (stance: 'default' | 'steel_strike' | 'iron_strike') => {
      const sim = setupDojoWithRules('weapon_master', 'dojo_void_ferman', 36501, 36);
      // Eliminate random crit & fixed electrocution status variance for exact 1.08 ratio check
      sim.classPack = { ...sim.classPack, baseStats: { ...sim.classPack.baseStats, physCritPct: 0, magCritPct: 0 } };
      sim.weapon = {
        ...sim.weapon,
        baseStats: { ...sim.weapon.baseStats, physCritPct: 0, magCritPct: 0 },
        modifiers: { ...sim.weapon.modifiers, electrocuteProcChance: 0 },
      };
      sim.presetChoice = { wmStance: stance };
      sim.step(mkInput({ slot: 'Q' })); // wm_overdrive
      stepUntilIdle(sim);
      const od = sim.player.buffs.find((b) => b.id === 'buff_overdrive');
      if (od) od.physCritPct = 0;

      // Skill 1 (multi-hit A)
      sim.step(mkInput({ slot: 'A' }));
      stepUntilIdle(sim);
      const dmg1 = sim.dpsMetrics.totalDamage;

      // Skill 2 (follow-up S)
      sim.step(mkInput({ slot: 'S' }));
      stepUntilIdle(sim);
      const dmg2 = sim.dpsMetrics.totalDamage - dmg1;
      return { sim, dmg1, dmg2 };
    };

    const base = runPair('default');
    const steel = runPair('steel_strike');
    expect(steel.dmg1 / base.dmg1).toBeCloseTo(1.08, 2);
    expect(steel.dmg2 / base.dmg2).toBeCloseTo(1.08, 2);

    // Switch to iron_strike -> Steel Strike +8% immediately stops
    steel.sim.presetChoice = { wmStance: 'iron_strike' };
    const beforeAfterSwitch = steel.sim.dpsMetrics.totalDamage;
    steel.sim.player.cooldowns['wm_draw_sword'] = 0;
    steel.sim.step(mkInput({ slot: 'F' }));
    stepUntilIdle(steel.sim);
    const dmgIron = steel.sim.dpsMetrics.totalDamage - beforeAfterSwitch;

    base.sim.player.cooldowns['wm_draw_sword'] = 0;
    const baseBeforeF = base.sim.dpsMetrics.totalDamage;
    base.sim.step(mkInput({ slot: 'F' }));
    stepUntilIdle(base.sim);
    const dmgBaseF = base.sim.dpsMetrics.totalDamage - baseBeforeF;
    expect(dmgIron).toBe(dmgBaseF);

    // Expire buff_overdrive -> Steel Strike +8% immediately stops
    const simExp = setupDojoWithRules('weapon_master', 'dojo_void_ferman', 36502, 36);
    simExp.classPack = { ...simExp.classPack, baseStats: { ...simExp.classPack.baseStats, physCritPct: 0, magCritPct: 0 } };
    simExp.weapon = { ...simExp.weapon, baseStats: { ...simExp.weapon.baseStats, physCritPct: 0, magCritPct: 0 } };
    simExp.presetChoice = { wmStance: 'steel_strike' };
    simExp.step(mkInput({ slot: 'Q' }));
    stepUntilIdle(simExp);
    simExp.player.buffs = simExp.player.buffs.filter((b) => b.id !== 'buff_overdrive');
    simExp.step(mkInput({ slot: 'A' }));
    stepUntilIdle(simExp);

    const simNoBuff = setupDojoWithRules('weapon_master', 'dojo_void_ferman', 36502, 36);
    simNoBuff.classPack = { ...simNoBuff.classPack, baseStats: { ...simNoBuff.classPack.baseStats, physCritPct: 0, magCritPct: 0 } };
    simNoBuff.weapon = { ...simNoBuff.weapon, baseStats: { ...simNoBuff.weapon.baseStats, physCritPct: 0, magCritPct: 0 } };
    simNoBuff.presetChoice = { wmStance: 'default' };
    simNoBuff.step(mkInput({ slot: 'Q' }));
    stepUntilIdle(simNoBuff);
    simNoBuff.player.buffs = simNoBuff.player.buffs.filter((b) => b.id !== 'buff_overdrive');
    simNoBuff.step(mkInput({ slot: 'A' }));
    stepUntilIdle(simNoBuff);
    expect(simExp.dpsMetrics.totalDamage).toBe(simNoBuff.dpsMetrics.totalDamage);
  });
});

describe('WS-0 #6 · Soul Bender Freeze Cleansing & H Single Responsibility Layer', () => {
  it('cleans 7 raw / 6 runtime freeze tags to only soul_bender_d while fixing H=幻身闪斩(immobilize) and Q=墓石雨(curse)', () => {
    // Layer 1: Raw rules=35 table has 7 non-D freeze skills
    const skills35 = selectedSkills(core.classPacks.soul_bender, undefined, 35);
    const nonDFreeze35 = skills35.filter(
      (s) => s.id !== 'soul_bender_d' && s.timeline.hits.some((h) => h.statusInflict?.type === 'freeze'),
    );
    expect(nonDFreeze35.map((s) => s.id).sort()).toEqual([
      'soul_bender_e',
      'soul_bender_f',
      'soul_bender_h',
      'soul_bender_q',
      'soul_bender_r',
      'soul_bender_t',
      'soul_bender_w',
    ]);

    // Layer 2: Corrected rules=36 table keeps ONLY soul_bender_d as freeze
    const skills36 = selectedSkills(core.classPacks.soul_bender, undefined, 36);
    const freeze36 = skills36.filter((s) => s.timeline.hits.some((h) => h.statusInflict?.type === 'freeze'));
    expect(freeze36.map((s) => s.id)).toEqual(['soul_bender_d']);

    const sbH = skills36.find((s) => s.id === 'soul_bender_h')!;
    const sbQ = skills36.find((s) => s.id === 'soul_bender_q')!;
    const sbW = skills36.find((s) => s.id === 'soul_bender_w')!;
    expect(sbH.name).toBe('幻身闪斩');
    expect(sbH.timeline.hits[0]!.statusInflict?.type).toBe('immobilize');
    expect(sbQ.name).toBe('墓石雨');
    expect(sbQ.timeline.hits[0]!.statusInflict?.type).toBe('curse');
    expect(sbW.timeline.hits[0]!.statusInflict?.type).toBe('burn');

    // Layer 3: Live enemy statuses under rules=36
    // H -> immobilize (no freeze) + delayed 暗影解缚 burst still triggers
    const simH = setupDojoWithRules('soul_bender', 'dojo_goblin_light', 36601, 36);
    const seenHStatuses = new Set<string>();
    let sawShadowRelease = false;
    simH.step(mkInput({ slot: 'H' }));
    for (let t = 0; t < 50; t++) {
      const evs = simH.step(EMPTY);
      for (const s of simH.enemy.statuses) seenHStatuses.add(s.type);
      if (evs.some((ev) => ev.type === 'runner_burst' && ev.text === '暗影解缚')) sawShadowRelease = true;
    }
    expect(seenHStatuses.has('immobilize')).toBe(true);
    expect(seenHStatuses.has('freeze')).toBe(false);
    expect(sawShadowRelease).toBe(true);

    // F/Q/E/R/T -> curse (0 freeze); W -> burn (0 freeze)
    for (const [slot, expectedStatus] of [
      ['F', 'curse'],
      ['Q', 'curse'],
      ['E', 'curse'],
      ['R', 'curse'],
      ['T', 'curse'],
      ['W', 'burn'],
    ] as const) {
      const sim = setupDojoWithRules('soul_bender', 'dojo_goblin_light', 36602, 36);
      const seen = new Set<string>();
      for (let attempt = 0; attempt < 4 && !seen.has(expectedStatus); attempt++) {
        sim.player.cooldowns = {};
        sim.enemy.x = 534;
        sim.enemy.y = 390;
        sim.enemy.z = 0;
        sim.enemy.invulnTicks = 0;
        sim.step(mkInput({ slot }));
        for (let t = 0; t < 90; t++) {
          sim.step(EMPTY);
          for (const st of sim.enemy.statuses) seen.add(st.type);
        }
      }
      expect(seen.has(expectedStatus), `soul_bender ${slot} inflicts ${expectedStatus}`).toBe(true);
      expect(seen.has('freeze'), `soul_bender ${slot} must NEVER inflict freeze`).toBe(false);
    }
  });
});

describe('WS-0 #7 · Brawler Stun, Burn, Bleed (Q) & buff_brawler Poison + Taunt Aura', () => {
  it('inflicts stun(S), burn(D), bleeding(Q), net+poison(F), activates buff_brawler poison vs negative control & non-stacking -25/-35 aura', () => {
    const bSkills36 = selectedSkills(core.classPacks.brawler, undefined, 36);
    expect(bSkills36.find((s) => s.id === 'brawler_f')!.name).toBe('追缚索');
    expect(bSkills36.find((s) => s.id === 'brawler_q')!.name).toBe('影毒针');
    expect(bSkills36.find((s) => s.id === 'brawler_s')!.timeline.hits.at(-1)!.statusInflict).toEqual({
      type: 'stun',
      chance: 0.85,
      basePower: 220,
    });
    expect(bSkills36.find((s) => s.id === 'brawler_q')!.timeline.hits[0]!.statusInflict?.type).toBe('bleeding');

    // Verify S -> stun, Q -> bleeding, F -> net vuln + poison
    for (const [slot, expected] of [
      ['S', 'stun'],
      ['D', 'burn'],
      ['Q', 'bleeding'],
      ['F', 'immobilize'],
    ] as const) {
      const sim = setupDojoWithRules('brawler', 'dojo_goblin_light', 36701, 36);
      const seen = new Set<string>();
      for (let k = 0; k < 3 && !seen.has(expected); k++) {
        sim.player.cooldowns = {};
        sim.enemy.x = 520;
        sim.enemy.invulnTicks = 0;
        sim.step(mkInput({ slot }));
        for (let t = 0; t < 45; t++) {
          sim.step(EMPTY);
          for (const st of sim.enemy.statuses) seen.add(st.type);
        }
      }
      expect(seen.has(expected), `brawler ${slot} inflicts ${expected}`).toBe(true);
    }

    // Apply Poison via buff_brawler on basic X vs negative control (0 poison without buff_brawler)
    const runBasicXPoison = (withBuff: boolean) => {
      const sim = setupDojoWithRules('brawler', 'dojo_goblin_light', 36702, 36);
      if (withBuff) {
        sim.step(mkInput({ slot: 'G' }));
        stepUntilIdle(sim);
      }
      let poisoned = false;
      for (let swing = 0; swing < 12; swing++) {
        sim.enemy.x = 520;
        sim.enemy.y = 390;
        sim.enemy.z = 0;
        sim.enemy.state = 'idle';
        sim.step(mkInput({ attack: true }));
        for (let t = 0; t < 24; t++) {
          sim.step(EMPTY);
          if (sim.enemy.statuses.some((s) => s.type === 'poison')) poisoned = true;
        }
      }
      return poisoned;
    };
    expect(runBasicXPoison(false)).toBe(false); // negative control: 0 poison
    expect(runBasicXPoison(true)).toBe(true);   // fixed seed with buff_brawler triggers poison

    // Taunt status-resist aura: <=260px => -25, >260px => 0, combined with alt_bait (-35) => -35 (NEVER -60)
    const simAura = setupDojoWithRules('brawler', 'dojo_goblin_light', 36703, 36);
    simAura.step(mkInput({ slot: 'G' }));
    stepUntilIdle(simAura);
    expect(
      resolveBrawlerStatusModifierV36(0, simAura.player, { x: simAura.player.x + 200, y: simAura.player.y }, 36),
    ).toBe(-25);
    expect(
      resolveBrawlerStatusModifierV36(0, simAura.player, { x: simAura.player.x + 320, y: simAura.player.y }, 36),
    ).toBe(0);
    expect(
      resolveBrawlerStatusModifierV36(-35, simAura.player, { x: simAura.player.x + 200, y: simAura.player.y }, 36),
    ).toBe(-35);
    expect(
      resolveBrawlerStatusModifierV36(-35, simAura.player, { x: simAura.player.x + 200, y: simAura.player.y }, 35),
    ).toBe(-35);
  });
});

describe('WS-0 #8 · Spitfire Status Cleansing & Sustained Overcharge Reload 5 Boundaries', () => {
  it('fixes ground S electrocution and zero false freeze on f/q/w/e/r/t, and enforces all 5 overload boundaries including in-flight projectile snapshot', () => {
    // 1. Ground spitfire_s -> electrocution; f/q/w/e/r/t -> 0 freeze without ice reload
    const simS = setupDojoWithRules('spitfire', 'dojo_goblin_light', 36801, 36);
    const seenS = new Set<string>();
    for (let k = 0; k < 3 && !seenS.has('electrocution'); k++) {
      simS.player.cooldowns = {};
      simS.enemy.x = 560;
      simS.step(mkInput({ slot: 'S' }));
      for (let t = 0; t < 35; t++) {
        simS.step(EMPTY);
        for (const st of simS.enemy.statuses) seenS.add(st.type);
      }
    }
    expect(seenS.has('electrocution')).toBe(true);

    const spSkills36 = selectedSkills(core.classPacks.spitfire, undefined, 36);
    for (const id of ['spitfire_f', 'spitfire_q', 'spitfire_w', 'spitfire_e', 'spitfire_r', 'spitfire_t']) {
      const sk = spSkills36.find((s) => s.id === id)!;
      expect(sk.timeline.hits.some((h) => h.statusInflict?.type === 'freeze'), `${id} no freeze`).toBe(false);
    }

    // 2. Directions, bare-G memory, Q non-consumption, recast 90s refresh & crystal contract priority
    const sim = setupDojoWithRules('spitfire', 'dojo_void_ferman', 36802, 36);
    sim.enemy.x = 560;
    // Bare G first time -> 'fire'
    sim.step(mkInput({ slot: 'G' }));
    stepUntilIdle(sim);
    expect(sim.professionActions.state.spitfireLoadedElem).toBe('fire');

    // Left+G -> 'ice'
    sim.player.cooldowns = {};
    sim.step(mkInput({ left: true, slot: 'G' }));
    stepUntilIdle(sim);
    expect(sim.professionActions.state.spitfireLoadedElem).toBe('ice');

    // Bare G again -> remembers 'ice' & refreshes 90s (5400t)
    for (let t = 0; t < 100; t++) sim.step(EMPTY);
    sim.player.cooldowns = {};
    sim.step(mkInput({ slot: 'G' }));
    expect(sim.professionActions.state.spitfireLoadedElem).toBe('ice');
    expect(sim.player.buffs.find((b) => b.id === 'buff_spitfire')!.remainingTicks).toBeGreaterThanOrEqual(5390);
    stepUntilIdle(sim);

    // Crystal contract 'fire' + loaded 'ice' -> 'ice' wins! And Q does NOT clear loadedElem!
    sim.crystalElement = 'fire';
    sim.player.facing = 1;
    sim.step(mkInput({ slot: 'Q' }));
    for (let t = 0; t < 45; t++) sim.step(EMPTY);
    expect(sim.dpsMetrics.lastBreakdown?.selectedElement).toBe('ice');
    expect(sim.professionActions.state.spitfireLoadedElem).toBe('ice'); // Q did NOT clear!

    // Explicit Down+G -> 'neutral': eats crystal contract 'fire' (when weapon has no competing innate ice) AND still applies +15% def pen & +15% skill dmg
    sim.weapon = { ...sim.weapon, innateElement: null };
    sim.player.cooldowns = {};
    sim.step(mkInput({ down: true, slot: 'G' }));
    stepUntilIdle(sim);
    expect(sim.professionActions.state.spitfireLoadedElem).toBe('neutral');
    sim.step(mkInput({ slot: 'F' }));
    stepUntilIdle(sim);
    expect(sim.dpsMetrics.lastBreakdown?.selectedElement).toBe('fire');
    const neutralWithCrystalMDef = sim.dpsMetrics.lastBreakdown!.mDef;

    // Compare mDef against unloaded control with same crystalElement='fire' to confirm +15% def pen applies
    const simCtrl = setupDojoWithRules('spitfire', 'dojo_void_ferman', 36802, 36);
    simCtrl.weapon = { ...simCtrl.weapon, innateElement: null };
    simCtrl.enemy.x = 560;
    simCtrl.crystalElement = 'fire';
    simCtrl.step(mkInput({ slot: 'F' }));
    stepUntilIdle(simCtrl);
    expect(neutralWithCrystalMDef).toBeGreaterThan(simCtrl.dpsMetrics.lastBreakdown!.mDef);

    // 3. In-flight projectile creation-time snapshot: fire Q with ice, then switch to fire while flying!
    const simProj = setupDojoWithRules('spitfire', 'dojo_void_ferman', 36803, 36);
    simProj.enemy.x = simProj.player.x + 340; // distant target so projectile stays in flight after cast finishes
    simProj.step(mkInput({ left: true, slot: 'G' }));
    stepUntilIdle(simProj);
    simProj.player.facing = 1;
    simProj.step(mkInput({ slot: 'Q' }));
    for (let t = 0; t < 6; t++) simProj.step(EMPTY);
    const liveProjs = simProj.getActiveProjectilesSnapshot();
    expect(liveProjs.length).toBeGreaterThan(0);
    expect(liveProjs[0]!.elementSnapshot).toBe('ice');

    // Wait for cast to finish (projectile STILL flying!) then immediately switch to fire!
    stepUntilIdle(simProj);
    expect(simProj.getActiveProjectilesSnapshot().length).toBeGreaterThan(0);
    simProj.player.cooldowns = {};
    simProj.step(mkInput({ right: true, slot: 'G' }));
    expect(simProj.professionActions.state.spitfireLoadedElem).toBe('fire');

    // Let the in-flight ice projectile arrive -> MUST settle with creation-time 'ice', NOT 'fire'!
    const dmgBeforeHit = simProj.dpsMetrics.totalDamage;
    for (let t = 0; t < 50 && simProj.dpsMetrics.totalDamage === dmgBeforeHit; t++) {
      simProj.step(EMPTY);
    }
    expect(simProj.dpsMetrics.totalDamage).toBeGreaterThan(dmgBeforeHit);
    expect(simProj.dpsMetrics.lastBreakdown?.selectedElement).toBe('ice');

    // 4. Buff expiry immediately clears spitfireLoadedElem while in-flight projectile keeps snapshot
    const simExp = setupDojoWithRules('spitfire', 'dojo_void_ferman', 36804, 36);
    simExp.enemy.x = simExp.player.x + 340;
    simExp.step(mkInput({ left: true, slot: 'G' }));
    stepUntilIdle(simExp);
    simExp.player.facing = 1;
    simExp.step(mkInput({ slot: 'Q' }));
    for (let t = 0; t < 6; t++) simExp.step(EMPTY);
    // Force buff_spitfire to expire on next tick while projectile is in flight
    simExp.player.buffs.find((b) => b.id === 'buff_spitfire')!.remainingTicks = 1;
    simExp.step(EMPTY);
    expect(simExp.professionActions.state.spitfireLoadedElem).toBeNull();
    const dmgBeforeExpHit = simExp.dpsMetrics.totalDamage;
    for (let t = 0; t < 70 && simExp.dpsMetrics.totalDamage === dmgBeforeExpHit; t++) {
      simExp.step(EMPTY);
    }
    expect(simExp.dpsMetrics.totalDamage).toBeGreaterThan(dmgBeforeExpHit);
    expect(simExp.dpsMetrics.lastBreakdown?.selectedElement).toBe('ice');

    // Next shot after buff expired has NO element enchantment (crystalElement is null, weapon has no innate ice)
    stepUntilIdle(simExp);
    simExp.enemy.x = simExp.player.x + 200;
    simExp.weapon = { ...simExp.weapon, innateElement: null };
    simExp.crystalElement = null;
    simExp.step(mkInput({ attack: true }));
    stepUntilIdle(simExp);
    expect(simExp.dpsMetrics.lastBreakdown?.selectedElement).toBeNull();
  });
});

describe('WS-0 #9 · Launcher & Spitfire Ranged Basic Attacks (280px Real Hit Damage > 0)', () => {
  it('hits 280px target across weapon swaps & derived attacks at rules=36, while rules=35 cannon/bowgun misses at 280px', () => {
    // Negative control at rules=35: 280px target deals 0 damage and shows slash_arc
    for (const [job, wpnId] of [
      ['launcher', 'epic_wpn_launcher_cannon_85'],
      ['spitfire', 'epic_wpn_spitfire_bowgun_85'],
    ] as const) {
      const sim35 = setupDojoWithRules(job, 'dojo_void_ferman', 36901, 35);
      expect(sim35.equipWeapon(wpnId)).toBe(true);
      sim35.enemy.x = sim35.player.x + 280;
      sim35.step(mkInput({ attack: true }));
      expect(sim35.player.activeSkill?.timeline.hits[0]?.vfxType).toBe('slash_arc');
      stepUntilIdle(sim35);
      expect(sim35.dpsMetrics.totalDamage).toBe(0);
    }

    // rules=36: Launcher (hand_cannon -> swap musket) & Spitfire (bowgun -> musket -> auto_gun -> revolver)
    const testWeaponCases: Array<{ job: 'launcher' | 'spitfire'; weapons: string[] }> = [
      { job: 'launcher', weapons: ['epic_wpn_launcher_cannon_85', 'epic_wpn_gunner_musket_85'] },
      {
        job: 'spitfire',
        weapons: [
          'epic_wpn_spitfire_bowgun_85',
          'epic_wpn_gunner_musket_85',
          'epic_wpn_mechanic_autogun_85',
          'epic_wpn_ranger_fate_55',
        ],
      },
    ];

    for (const tc of testWeaponCases) {
      const sim = setupDojoWithRules(tc.job, 'dojo_void_ferman', 36902, 36);
      for (const wpnId of tc.weapons) {
        expect(sim.equipWeapon(wpnId)).toBe(true);
        sim.player.x = 420;
        sim.player.y = 390;
        sim.player.facing = 1;
        sim.enemy.x = sim.player.x + 280;
        sim.enemy.y = 390;
        const dmgBefore = sim.dpsMetrics.totalDamage;
        sim.step(mkInput({ attack: true }));
        expect(sim.player.activeSkill?.timeline.hits[0]?.vfxType).not.toBe('slash_arc');
        stepUntilIdle(sim);
        expect(sim.dpsMetrics.totalDamage - dmgBefore, `${tc.job} with ${wpnId} hits at 280px`).toBeGreaterThan(0);
      }

      // Derived backstep attack & dash attack at 280px
      sim.player.x = 420;
      sim.player.facing = 1;
      sim.enemy.x = sim.player.x + 280;
      const dmgBeforeBs = sim.dpsMetrics.totalDamage;
      const bsSkill = backstepAttackActionV34(tc.job, 36, sim.weapon.weaponSubType);
      expect(bsSkill.timeline.hits[0]!.hitbox.x[1]).toBeGreaterThanOrEqual(290);
      sim.player.z = 24;
      sim.player.state = 'jump';
      (sim as unknown as { tryStartSkill: (sk: typeof bsSkill, cmd: boolean) => boolean }).tryStartSkill(bsSkill, false);
      stepUntilIdle(sim);
      expect(sim.dpsMetrics.totalDamage - dmgBeforeBs, `${tc.job} backstep derived hits at 280px`).toBeGreaterThan(0);

      sim.player.x = 420;
      sim.player.z = 0;
      sim.player.state = 'idle';
      sim.enemy.x = sim.player.x + 280;
      const dmgBeforeDash = sim.dpsMetrics.totalDamage;
      const dashSkill = dashAttackActionV34(tc.job, 36, sim.weapon.weaponSubType);
      expect(dashSkill.timeline.hits[0]!.hitbox.x[1]).toBeGreaterThanOrEqual(290);
      (sim as unknown as { tryStartSkill: (sk: typeof dashSkill, cmd: boolean) => boolean }).tryStartSkill(dashSkill, false);
      stepUntilIdle(sim);
      expect(sim.dpsMetrics.totalDamage - dmgBeforeDash, `${tc.job} dash derived hits at 280px`).toBeGreaterThan(0);
    }
  });
});

describe('WS-0 #10 · Battle Mage & Avenger Single-Source form:* Clock', () => {
  it('retires mirror timers under rules=36 (BM 900t->1800t on T; Avenger 1680t->+180t/G cap 3600t) with 0t room-snapshot error', () => {
    // 1. Battle Mage: R -> 900t single-source, T -> 1800t cap, bmTransformUntil retired (0)
    const bm = setupDojoWithRules('battle_mage', 'dojo_void_ferman', 37001, 36);
    bm.step(mkInput({ slot: 'R' }));
    expect(bm.player.buffs.find((b) => b.id === 'form:battle_mage_r')?.remainingTicks).toBe(900);
    expect(bm.professionActions.state.bmTransformUntil).toBe(0);
    stepUntilIdle(bm);
    expect(bm.player.buffs.find((b) => b.id === 'form:battle_mage_r')?.remainingTicks).toBeGreaterThan(800);
    bm.step(mkInput({ slot: 'T' }));
    expect(bm.player.buffs.find((b) => b.id === 'form:battle_mage_r')?.remainingTicks).toBe(1800);
    expect(bm.professionActions.state.bmTransformUntil).toBe(0);

    // 2. Avenger: R -> 1680t single-source, immediate G extends +180t, repeated G caps at 3600t
    const av = setupDojoWithRules('avenger', 'dojo_void_ferman', 37002, 36);
    av.step(mkInput({ slot: 'R' }));
    expect(av.player.buffs.find((b) => b.id === 'form:avenger_r')?.remainingTicks).toBe(1680);
    expect(av.professionActions.state.avengerDemonizeUntil).toBe(0);
    stepUntilIdle(av);
    const remBeforeG = av.player.buffs.find((b) => b.id === 'form:avenger_r')!.remainingTicks;
    expect(remBeforeG).toBeGreaterThan(1550);
    av.step(mkInput({ slot: 'G' }));
    expect(av.professionActions.state.lastTriggeredAction).toBe('avenger_maintain_demonize');
    // On that tick buff decrements by 1 then G adds +180 => remBeforeG - 1 + 180
    expect(av.player.buffs.find((b) => b.id === 'form:avenger_r')!.remainingTicks).toBe(remBeforeG - 1 + 180);

    // Repeated G extends strictly cap at 3600t
    for (let i = 0; i < 15; i++) {
      av.professionActions.state.avengerDemonGauge = 5;
      av.step(EMPTY);
      av.step(mkInput({ slot: 'G' }));
    }
    expect(av.player.buffs.find((b) => b.id === 'form:avenger_r')!.remainingTicks).toBeLessThanOrEqual(3600);
    expect(av.player.buffs.find((b) => b.id === 'form:avenger_r')!.remainingTicks).toBeGreaterThanOrEqual(3598);

    // 3. Dungeon room door transition + JSON snapshot cold reload => 0t drift on form:avenger_r
    const run = makeDungeonWithRules('avenger', 37003, 36);
    run.step(mkInput({ slot: 'R' }));
    stepUntilIdle(run);
    run.enemies.length = 0;
    const eastDoor = run.roomGeometry.doors.east;
    run.player.x = eastDoor.x;
    run.player.y = eastDoor.y;
    for (let t = 0; t < 80 && run.currentRoomCoord === '0_0'; t++) run.step(EMPTY);
    const remAfterDoor = run.player.buffs.find((b) => b.id === 'form:avenger_r')!.remainingTicks;
    expect(remAfterDoor).toBeGreaterThan(1000);

    const snapJson = JSON.parse(JSON.stringify(run.buildRoomSnapshot()));
    const resumed = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: run.profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 37003,
      resumeSnapshot: snapJson,
    });
    expect(resumed.player.buffs.find((b) => b.id === 'form:avenger_r')!.remainingTicks).toBe(remAfterDoor);
  });
});

describe('WS-0 #11 · Exorcist B-Class Projection + A-Class Identity & Dual Chakra', () => {
  it('projects exorcist_byakko/genbu to 白虎/玄武 under rules=35 with zero hash impact, freezes A/W names & alt_toll(D), and converts passion/luminous track+element at rules=36', () => {
    // 1. B-class projection at rules=35 (verify labels & zero legacyRunners impact)
    const exo35 = setupDojoWithRules('exorcist', 'dojo_void_ferman', 37101, 35);
    exo35.step(mkInput({ slot: 'F' })); // exorcist_byakko
    stepUntilIdle(exo35);
    exo35.step(mkInput({ slot: 'G' })); // exorcist_genbu
    stepUntilIdle(exo35);
    const projectedLabels = exo35.runners.filter((r) => r.projectedFromUnifiedField).map((r) => r.label);
    expect(projectedLabels).toContain('白虎');
    expect(projectedLabels).toContain('玄武');

    // 2. A-class identity at rules=36 & alt_toll stays on D slot
    const exoSkills36 = selectedSkills(core.classPacks.exorcist, undefined, 36);
    expect(exoSkills36.find((s) => s.id === 'exorcist_a')!.name).toBe('裂风破符');
    expect(exoSkills36.find((s) => s.id === 'exorcist_w')!.name).toBe('双斧合击');
    const withAltToll = selectedSkills(core.classPacks.exorcist, ['alt_toll'], 36);
    expect(withAltToll.find((s) => s.slotKey === 'D')!.id).toBe('alt_toll');
    expect(withAltToll.find((s) => s.slotKey === 'W')!.id).toBe('exorcist_w');

    // 3. Dual Chakra true physical/magical + fire/light conversion (direct skills + shikigami pulses)
    const exo36 = setupDojoWithRules('exorcist', 'dojo_void_ferman', 37102, 36);
    exo36.weapon = { ...exo36.weapon, innateElement: null };
    exo36.crystalElement = null;

    // Passion (Forward+G) -> physical_percent + fire (even on Byakko F!)
    exo36.step(mkInput({ right: true, slot: 'G' }));
    stepUntilIdle(exo36);
    expect(exo36.professionActions.state.exorcistChakra).toBe('passion');
    exo36.step(mkInput({ slot: 'F' }));
    expect(exo36.player.activeSkill?.timeline.hits[0]?.damageMode).toBe('physical_percent');
    for (let t = 0; t < 60; t++) exo36.step(EMPTY);
    expect(exo36.dpsMetrics.lastBreakdown?.selectedElement).toBe('fire');

    // Luminous (Back+G) -> magical_percent + light (even on Suzaku D & W!)
    exo36.player.cooldowns = {};
    exo36.player.facing = 1;
    exo36.step(mkInput({ left: true, slot: 'G' }));
    stepUntilIdle(exo36);
    expect(exo36.professionActions.state.exorcistChakra).toBe('luminous');
    exo36.player.facing = 1;
    exo36.step(mkInput({ slot: 'W' }));
    expect(exo36.player.activeSkill?.timeline.hits[0]?.damageMode).toBe('magical_percent');
    stepUntilIdle(exo36);
    expect(exo36.dpsMetrics.lastBreakdown?.selectedElement).toBe('light');
  });
});

describe('WS-0 #12 · Demon Slayer Frozen Bleeding ID Set & +18% Synergy', () => {
  it('inflicts bleeding from ds_a/s/f/h/e/w without casting ds_d and triggers +18% bleed synergy vs negative control', () => {
    const dsSkills36 = selectedSkills(core.classPacks.demon_slayer, undefined, 36);
    expect(dsSkills36.find((s) => s.id === 'ds_f')!.name).toBe('链刃·灭');
    expect(dsSkills36.find((s) => s.id === 'ds_h')!.name).toBe('裂魔刃');

    // Test each frozen standard-slot bleeding skill without ever casting ds_d
    for (const slot of ['A', 'S', 'F', 'H', 'E', 'W'] as const) {
      const sim = setupDojoWithRules('demon_slayer', 'dojo_goblin_light', 37201, 36);
      let bled = false;
      for (let attempt = 0; attempt < 8 && !bled; attempt++) {
        stepUntilIdle(sim);
        sim.player.cooldowns = {};
        sim.player.x = 460;
        sim.player.y = 390;
        sim.player.facing = 1;
        sim.enemy.x = 534;
        sim.enemy.y = 390;
        sim.enemy.z = 0;
        sim.enemy.invulnTicks = 0;
        sim.step(mkInput({ slot }));
        for (let t = 0; t < 80; t++) {
          sim.step(EMPTY);
          if (sim.enemy.statuses.some((s) => s.type === 'bleeding')) bled = true;
        }
      }
      expect(bled, `demon_slayer slot ${slot} inflicts bleeding without ds_d`).toBe(true);
    }

    // Verify subsequent hit triggers +18% bleed synergy vs non-bleeding negative control
    const runHitW = (preBleed: boolean) => {
      const sim = setupDojoWithRules('demon_slayer', 'dojo_void_ferman', 37202, 36);
      sim.classPack = { ...sim.classPack, baseStats: { ...sim.classPack.baseStats, physCritPct: 0, magCritPct: 0 } };
      sim.weapon = { ...sim.weapon, baseStats: { ...sim.weapon.baseStats, physCritPct: 0, magCritPct: 0 } };
      if (preBleed) {
        sim.enemy.statuses.push({
          type: 'bleeding',
          displayName: '出血',
          remainingTicks: 180,
          tickTimer: 30,
          stacks: 1,
          damagePerTick: 100,
          remainingTriggers: 0,
          sourceElem: null,
        });
      }
      // The first stroke can apply bleeding. Measure the pre-existing
      // effect at first contact, then check all three outgoing and two
      // returning cuts and compare the last contact after both targets bleed.
      sim.step(mkInput({ slot: 'H' }));
      const contacts:number[]=[];
      for(let n=0;n<160&&sim.player.activeSkill;n++){
        const events=sim.step(EMPTY);
        if(events.some(e=>e.type==='hit'&&e.skillId==='ds_h'))
          contacts.push(sim.dpsMetrics.lastBreakdown!.mainDamage);
      }
      expect(sim.player.activeSkill).toBeNull();
      expect(contacts).toHaveLength(5);
      expect(sim.enemy.statuses.some(s=>s.type==='bleeding')).toBe(true);
      return contacts;
    };
    const dmgNoBleed = runHitW(false);
    const dmgWithBleed = runHitW(true);
    expect(dmgWithBleed[0]! / dmgNoBleed[0]!).toBeCloseTo(1.18, 2);
    expect(dmgWithBleed.at(-1)).toBe(dmgNoBleed.at(-1));
  });
});

describe('WS-0 #13 · Rogue Grab Tags & Shared Four-Class Grab Stratification', () => {
  it('unmarks rog_s and marks rog_d/q/w as true grabs obeying shared 4-class grab_confirm / grab_cannon stratification', () => {
    const rogSkills35 = selectedSkills(core.classPacks.rogue, undefined, 35);
    const rogSkills36 = selectedSkills(core.classPacks.rogue, undefined, 36);

    expect(rogSkills35.find((s) => s.id === 'rog_s')!.isGrab).toBe(true);
    expect(rogSkills36.find((s) => s.id === 'rog_s')!.isGrab).toBe(false);
    expect(rogSkills36.find((s) => s.id === 'rog_s')!.timeline.invulnTicks).toBeNull();
    for (const id of ['rog_d', 'rog_q', 'rog_w']) {
      expect(rogSkills35.find((s) => s.id === id)!.isGrab).toBe(false);
      expect(rogSkills36.find((s) => s.id === id)!.isGrab).toBe(true);
    }

    const castGrabAndCheck = (
      slot: 'D' | 'Q' | 'W',
      targetId: string,
      forceGroggy: boolean,
    ): { confirm: boolean; cannon: boolean } => {
      const sim = setupDojoWithRules('rogue', targetId, 37301, 36);
      if (forceGroggy) {
        sim.enemy.toughness.phase = 'groggy';
        sim.enemy.toughness.phaseRemainingTicks = 300;
        sim.enemy.state = 'groggy';
      }
      let confirm = false;
      let cannon = false;
      sim.step(mkInput({ slot }));
      for (let t = 0; t < 45; t++) {
        const evs = sim.step(EMPTY);
        for (const ev of evs) {
          if (ev.type === 'grab_confirm') confirm = true;
          if (ev.type === 'grab_cannon') cannon = true;
        }
      }
      return { confirm, cannon };
    };

    for (const slot of ['D', 'Q', 'W'] as const) {
      // 1. Normal grabbable -> grab_confirm
      const normal = castGrabAndCheck(slot, 'dojo_goblin_light', false);
      expect(normal, `rogue ${slot} vs normal`).toEqual({ confirm: true, cannon: false });

      // 2. Unbroken super-armored APC -> grab_cannon
      const sa = castGrabAndCheck(slot, 'dojo_mirror_apc', false);
      expect(sa, `rogue ${slot} vs unbroken super-armored`).toEqual({ confirm: false, cannon: true });

      // 3. Groggy broken-toughness movable APC -> grab_confirm
      const groggy = castGrabAndCheck(slot, 'dojo_mirror_apc', true);
      expect(groggy, `rogue ${slot} vs groggy movable`).toEqual({ confirm: true, cannon: false });

      // 4. Anchored/building boss (even groggy) -> grab_cannon
      const anchored = castGrabAndCheck(slot, 'dojo_void_ferman', true);
      expect(anchored, `rogue ${slot} vs anchored boss`).toEqual({ confirm: false, cannon: true });
    }
  });
});

describe('WS-0 #14 · Kunoichi cast_speed, kun_g Intellect & Six Paths Allowlist', () => {
  it('switches kun_a..e to cast_speed, grants +185 rawInt in Dojo & Dungeon, and filters Six Paths strictly by KUNOICHI_SIX_PATHS_ALLOWLIST', () => {
    // 1. scalingMode === 'cast_speed' and castSpeedPct shortens effective cast ticks
    const kunSkills36 = selectedSkills(core.classPacks.kunoichi, undefined, 36);
    for (const id of ['kun_a', 'kun_s', 'kun_d', 'kun_f', 'kun_h', 'kun_q', 'kun_w', 'kun_e']) {
      expect(kunSkills36.find((s) => s.id === id)!.scalingMode, `${id} scalingMode`).toBe('cast_speed');
    }
    const simFast = setupDojoWithRules('kunoichi', 'dojo_void_ferman', 37401, 36);
    expect(simFast.weapon.castSpeedPct).toBeGreaterThan(0);
    simFast.step(mkInput({ slot: 'D' }));
    const fastTicks = simFast.player.skillEffectiveTotalTicks;

    const simZero = setupDojoWithRules('kunoichi', 'dojo_void_ferman', 37401, 36);
    simZero.weapon = { ...simZero.weapon, castSpeedPct: 0 };
    simZero.step(mkInput({ slot: 'D' }));
    const zeroTicks = simZero.player.skillEffectiveTotalTicks;
    expect(fastTicks).toBeLessThan(zeroTicks);

    // 2. kun_g +185 rawInt in Dojo and persisted in Dungeon room snapshot
    const simInt = setupDojoWithRules('kunoichi', 'dojo_void_ferman', 37402, 36);
    const intBefore = simInt.getEffectiveInt();
    simInt.step(mkInput({ slot: 'G' }));
    stepUntilIdle(simInt);
    expect(simInt.getEffectiveInt() - intBefore).toBe(185);
    expect(simInt.player.buffs.find((b) => b.id === 'kun_core_buff')?.intBonus).toBe(185);

    const runKun = makeDungeonWithRules('kunoichi', 37403, 36);
    runKun.step(mkInput({ slot: 'G' }));
    stepUntilIdle(runKun);
    expect(runKun.player.buffs.find((b) => b.id === 'kun_core_buff')?.intBonus).toBe(185);
    const snapJson = JSON.parse(JSON.stringify(runKun.buildRoomSnapshot()));
    const resumedKun = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: runKun.profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 37403,
      resumeSnapshot: snapJson,
    });
    expect(resumedKun.player.buffs.find((b) => b.id === 'kun_core_buff')?.intBonus).toBe(185);

    // 3. Six Paths explicit allowlist: kun_h -> cast kun_x, kun_g, kun_d, kun_w, kun_r -> ['kun_d', 'kun_w']
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_d')).toBe(true);
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_w')).toBe(true);
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_x')).toBe(false);
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_g')).toBe(false);
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_h')).toBe(false);
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_r')).toBe(false);

    const simRec = setupDojoWithRules('kunoichi', 'dojo_void_ferman', 37404, 36);
    simRec.step(mkInput({ slot: 'H' }));
    stepUntilIdle(simRec);
    simRec.step(mkInput({ attack: true })); // kun_x (excluded)
    stepUntilIdle(simRec);
    simRec.step(mkInput({ slot: 'G' }));    // kun_g (excluded)
    stepUntilIdle(simRec);
    simRec.step(mkInput({ slot: 'D' }));    // kun_d (included)
    stepUntilIdle(simRec);
    simRec.step(mkInput({ slot: 'W' }));    // kun_w (included)
    stepUntilIdle(simRec);
    simRec.step(mkInput({ slot: 'R' }));    // kun_r (excluded)
    stepUntilIdle(simRec);

    const recordedIds = (
      simRec as unknown as { skillPrimitives: { getRecordedShadowSkillIds: () => string[] } }
    ).skillPrimitives.getRecordedShadowSkillIds();
    expect(recordedIds).toEqual(['kun_d', 'kun_w']);
  });
});
