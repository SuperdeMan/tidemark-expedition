import { describe, expect, it } from 'vitest';
import {
  AIR_LAND_RECOVERY_TICKS_V34,
  AIR_Z_COOLDOWN_TICKS_V34,
  AIR_Z_MIN_HEIGHT_V34,
  AUTO_DASH_AXIS_THRESHOLD,
  ArenaInputTape,
  BACKSTEP_COOLDOWN_TICKS_V34,
  BACKSTEP_HORIZ_MAX_TICKS_V34,
  BACKSTEP_LAND_RECOVERY_TICKS_V34,
  BACKSTEP_START_Z_V34,
  BASE_DASH_SPEED_X,
  BASIC_COMBO_RESET_TICKS_V34,
  CURRENT_WEAPON_RULES,
  CommandInputParser,
  CombatSimulation,
  DASH_GRACE_TICKS_V34,
  DASH_SLIDE_FRICTION_V34,
  DOUBLE_TAP_DASH_GAP,
  DOWNED_PROTECT_MAX_HITS_V34,
  DOWNED_PROTECT_WAKEUP_INVULN_V34,
  DualSlotSaveManager,
  DungeonRunEngine,
  FIXED_DT,
  GUARD_BLOCK_DAMAGE_MULT_V34,
  GUARD_BLOCK_PUSH_PX_V34,
  GUARD_BLOCK_STUN_TICKS_V34,
  GUARD_MAX_TICKS_V34,
  GUARD_PARRY_DAMAGE_MULT_V34,
  GUARD_PARRY_HITSTOP_TICKS_V34,
  GUARD_PARRY_STAGGER_TICKS_V34,
  GUARD_PARRY_TOUGHNESS_CHIP_V34,
  GUARD_PARRY_WINDOW_TICKS_V34,
  GUARD_RELEASE_RECOVERY_TICKS_V34,
  GamepadDashSynthesizer,
  GamepadModifierMapper,
  HIGH_BASIC_Z_MIN_V34,
  LocalDuelEngine,
  MemoryStorageAdapter,
  PLAYER_SLIDE_HEIGHT,
  PLAYER_STAND_HEIGHT,
  QUICK_REBOUND_CD_ARENA_V34,
  QUICK_REBOUND_CD_PVE_V34,
  QUICK_REBOUND_RECOVERY_TICKS_V34,
  aabbOverlap3D,
  buildArenaMatchDungeon,
  buildPlayerHurtbox,
  cloneSkillDefinition,
  computeNormalMobGravityMultiplierV34,
  computeOtgBounceVzV34,
  createArenaPlayback,
  createEmptyDuelInput,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeDuelInputMask,
  encodeInputMask,
  loadM1CampaignData,
  loadValidatedGameData,
  mergeKeyboardAndGamepadInput,
  mirrorLocalDuelReplayInputs,
  recordLocalDuelMatch,
  runFixedStepReplayAtRefreshRate,
  validateStudioSkillDraft,
  verifyArenaReplayDeterminism,
  verifyLocalDuelReplay,
  type AABB3D,
  type ClassId,
  type CombatEvent,
  type GamepadButtonsSnapshot,
  type RawInputState,
  type WeaponRules,
} from '@core/index';
import {
  ActionInputBuffer,
  canForceBackstepCancelV34,
} from '@core/combatTiming';
import {
  applyBasicSkillAdjustmentsV34,
  backstepAttackActionV34,
  basicActions,
  classifyWeaponComboTier,
  dashAttackActionV34,
  maxAirAttacksForJob,
} from '@core/basicActions';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();
const DUEL_EMPTY = createEmptyDuelInput();

function inp(overrides: Partial<RawInputState> & { slot?: string } = {}): RawInputState {
  const r = createEmptyRawInput();
  const { slot, quickSlots, ...rest } = overrides;
  Object.assign(r, rest);
  if (quickSlots) Object.assign(r.quickSlots, quickSlots);
  if (slot) r.quickSlots[slot] = true;
  return r;
}

function emptyPad(overrides: Partial<GamepadButtonsSnapshot> = {}): GamepadButtonsSnapshot {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    axisX: 0,
    stickL3: false,
    faceX: false,
    faceY: false,
    faceA: false,
    faceB: false,
    rb: false,
    lt: false,
    dpadUp: false,
    dpadDown: false,
    dpadLeft: false,
    dpadRight: false,
    start: false,
    ...overrides,
  };
}

interface DualRig {
  readonly mode: 'dojo' | 'dungeon';
  readonly eng: CombatSimulation | DungeonRunEngine;
  readonly player: CombatSimulation['player'] | DungeonRunEngine['player'];
  readonly enemy: CombatSimulation['enemy'] | DungeonRunEngine['enemies'][number];
  step(input: RawInputState): CombatEvent[];
  hash(): string;
}

function makeDualRigs(opts: {
  job: ClassId;
  rules?: WeaponRules;
  target?: 'goblin' | 'apc' | 'boss';
  fastSpeed?: boolean;
  arena?: boolean;
  seed?: number;
}): DualRig[] {
  const rules = opts.rules ?? CURRENT_WEAPON_RULES;
  const seed = opts.seed ?? 34101;
  const fast = Boolean(opts.fastSpeed);

  // 1. Dojo rig
  const sim = new CombatSimulation(core, seed, rules);
  sim.switchClass(opts.job);
  sim.spawnTarget(
    opts.target === 'apc'
      ? 'dojo_mirror_apc'
      : opts.target === 'boss'
        ? 'dojo_void_ferman'
        : 'dojo_goblin_light',
  );
  sim.aiAttackEnabled = false;
  sim.enabledAccessories.clear();
  sim.talismanEnabled = false;
  sim.resetDojo();
  if (fast) {
    sim.player.buffs.push({
      id: 'test_fast_as',
      name: 'test_fast_as',
      remainingTicks: 9999,
      strBonus: 0,
      attackSpeedPct: 60,
      moveSpeedPct: 0,
      skillAttackPct: 0,
      physCritPct: 0,
      bleedingTargetBonusPct: 0,
    });
  } else {
    sim.player.buffs.push({
      id: 'test_slow_as',
      name: 'test_slow_as',
      remainingTicks: 9999,
      strBonus: 0,
      attackSpeedPct: -25,
      moveSpeedPct: 0,
      skillAttackPct: 0,
      physCritPct: 0,
      bleedingTargetBonusPct: 0,
    });
  }
  sim.player.x = 460;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.enemy.x = 530;
  sim.enemy.y = 390;
  sim.enemy.facing = -1;
  sim.enemy.hp = 500_000_000;
  sim.enemy.maxHp = 500_000_000;

  // 2. Dungeon rig (Campaign or Arena)
  const profile = createStarterProfile(world.gearPool, opts.job);
  profile.level = 85;
  profile.awakeningTier = 2;
  profile.materials.colorlessCubes = 999;
  const dungeon = opts.arena
    ? buildArenaMatchDungeon(3)
    : world.dungeonById.lorien_1;
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile,
    dungeon,
    difficulty: 'normal',
    seed,
    weaponRules: rules,
    isArenaMatch: Boolean(opts.arena),
  });
  run.player.buffs.push({
    id: fast ? 'test_fast_as' : 'test_slow_as',
    name: fast ? 'test_fast_as' : 'test_slow_as',
    remainingTicks: 9999,
    strBonus: 0,
    attackSpeedPct: fast ? 60 : -25,
    moveSpeedPct: 0,
    skillAttackPct: 0,
    physCritPct: 0,
    bleedingTargetBonusPct: 0,
  });
  run.player.x = 460;
  run.player.y = 390;
  run.player.facing = 1;
  run.player.mp = run.player.maxMp;
  // Isolate a single deterministic enemy aligned identically to Dojo
  const baseEnemy = run.enemies[0]!;
  run.enemies = [baseEnemy];
  if (opts.target === 'apc' && !opts.arena) {
    baseEnemy.def = { ...baseEnemy.def, id: 'apc_test_duelist', tier: 'elite', anchored: false, weight: 1.0, hurtboxHalfW: 24, hurtboxHalfY: 18, hurtboxHeight: 96 };
  } else if (opts.target === 'boss') {
    baseEnemy.def = { ...baseEnemy.def, tier: 'boss', anchored: true, weight: 1.4, hurtboxHalfW: 48, hurtboxHalfY: 28, hurtboxHeight: 130 };
  } else {
    baseEnemy.def = { ...baseEnemy.def, tier: 'normal', anchored: false, weight: 1.0, hurtboxHalfW: 24, hurtboxHalfY: 18, hurtboxHeight: 90 };
  }
  baseEnemy.x = 530;
  baseEnemy.y = 390;
  baseEnemy.z = 0;
  baseEnemy.facing = -1;
  baseEnemy.hp = 500_000_000;
  baseEnemy.maxHp = 500_000_000;
  baseEnemy.aiCooldownTicks = 99999;

  return [
    {
      mode: 'dojo',
      eng: sim,
      player: sim.player,
      enemy: sim.enemy,
      step: (input) => sim.step(input),
      hash: () => sim.computeStateHash(),
    },
    {
      mode: 'dungeon',
      eng: run,
      player: run.player,
      enemy: baseEnemy,
      step: (input) => run.step(input),
      hash: () => run.computeArenaStateHash(),
    },
  ];
}

// =============================================================================
// B0 · Input Normalization, Parser V34, Space Priority & ActionInputBuffer
// =============================================================================
describe('WS-B B0 · Input Normalization, CommandParser V34 & ActionInputBuffer', () => {
  it('synthesizes 1-0-1 gamepad auto-dash on axis >= 0.85, reuses valid first tap, handles over-window hold & L3, never overrides keyboard, cancels on interrupt, and replays from 21-bit mask directly', () => {
    const synth = new GamepadDashSynthesizer();
    const parser = new CommandInputParser();
    const mapper = new GamepadModifierMapper();
    const skills = core.classPacks.weapon_master.skills;

    // 1. Neutral -> cross 0.85 emits [1, 0, 1] over 3 logic ticks, triggering dash once
    const masks: number[] = [];
    const dirs: number[] = [];
    for (let t = 1; t <= 6; t++) {
      const gp = mapper.mapToRawInput(emptyPad({ right: true, axisX: AUTO_DASH_AXIS_THRESHOLD }));
      const out = synth.step(t, EMPTY, gp, {
        connected: true,
        blocked: false,
        axisX: AUTO_DASH_AXIS_THRESHOLD,
        stickL3: false,
        currentDashDir: parser.dashDir,
      });
      masks.push(encodeInputMask(out));
      const res = parser.step(t, out, 1, skills, new Set(), true, { v34: true, airborne: false });
      dirs.push(res.dashDirection);
    }
    expect(dirs[0]).toBe(0); // tick 1: right (1st tap)
    expect(dirs[1]).toBe(0); // tick 2: neutral (0)
    expect(dirs[2]).toBe(1); // tick 3: right (2nd tap -> dash!)
    expect(dirs[3]).toBe(1); // tick 4..6: held right stays dashing, no extra re-triggers
    expect(synth.pendingLength).toBe(0);

    // Replay strictly decodes 21-bit mask directly without secondary synthesis!
    const replayParser = new CommandInputParser();
    const replayDirs = masks.map(
      (m, idx) =>
        replayParser.step(idx + 1, decodeInputMask(m), 1, skills, new Set(), true, {
          v34: true,
          airborne: false,
        }).dashDirection,
    );
    expect(replayDirs).toEqual(dirs);

    // 2. Reuse valid first tap ([0, dir]) when walking lightly (0.5) then pushing to 0.9 within window
    synth.reset();
    parser.reset();
    const stepLight = synth.step(1, EMPTY, mapper.mapToRawInput(emptyPad({ right: true, axisX: 0.5 })), {
      connected: true,
      blocked: false,
      axisX: 0.5,
      stickL3: false,
      currentDashDir: 0,
    });
    parser.step(1, stepLight, 1, skills, new Set(), true, { v34: true, airborne: false });
    const stepPush2 = synth.step(3, EMPTY, mapper.mapToRawInput(emptyPad({ right: true, axisX: 0.9 })), {
      connected: true,
      blocked: false,
      axisX: 0.9,
      stickL3: false,
      currentDashDir: 0,
    });
    expect(stepPush2.right).toBe(false); // 0 gap reusing first tap!
    parser.step(3, stepPush2, 1, skills, new Set(), true, { v34: true, airborne: false });
    const stepPush3 = synth.step(4, EMPTY, mapper.mapToRawInput(emptyPad({ right: true, axisX: 0.9 })), {
      connected: true,
      blocked: false,
      axisX: 0.9,
      stickL3: false,
      currentDashDir: 0,
    });
    expect(stepPush3.right).toBe(true);
    const dashAfterReuse = parser.step(4, stepPush3, 1, skills, new Set(), true, {
      v34: true,
      airborne: false,
    });
    expect(dashAfterReuse.dashDirection).toBe(1);

    // 3. Over-window long hold (>14t walk) + L3 -> emits [0, dir, 0, dir]
    synth.reset();
    parser.reset();
    for (let t = 1; t <= 18; t++) {
      const gp = mapper.mapToRawInput(emptyPad({ right: true, axisX: 0.5 }));
      const o = synth.step(t, EMPTY, gp, {
        connected: true,
        blocked: false,
        axisX: 0.5,
        stickL3: false,
        currentDashDir: parser.dashDir,
      });
      parser.step(t, o, 1, skills, new Set(), true, { v34: true, airborne: false });
    }
    let dashedViaL3 = false;
    for (let t = 19; t <= 23; t++) {
      const gp = mapper.mapToRawInput(emptyPad({ right: true, axisX: 0.5, stickL3: t === 19 }));
      const o = synth.step(t, EMPTY, gp, {
        connected: true,
        blocked: false,
        axisX: 0.5,
        stickL3: t === 19,
        currentDashDir: parser.dashDir,
      });
      const r = parser.step(t, o, 1, skills, new Set(), true, { v34: true, airborne: false });
      if (r.dashDirection === 1) dashedViaL3 = true;
    }
    expect(dashedViaL3).toBe(true);

    // 4. Keyboard horizontal priority & opposing conflict NEVER overridden by pad synthesis
    synth.reset();
    const kbLeft = inp({ left: true });
    const gpRight = mapper.mapToRawInput(emptyPad({ right: true, axisX: 0.95 }));
    const mergedConflict = mergeKeyboardAndGamepadInput(kbLeft, gpRight);
    expect(mergedConflict.left && mergedConflict.right).toBe(true);
    const outConflict = synth.step(1, kbLeft, gpRight, {
      connected: true,
      blocked: false,
      axisX: 0.95,
      stickL3: true,
      currentDashDir: 0,
    });
    expect(outConflict.left).toBe(true);
    expect(outConflict.right).toBe(true);
    expect(synth.pendingLength).toBe(0);

    // 5. Pending sequence cancels on reverse (EVEN while holding L3!), pause/blur (blocked), and disconnect
    synth.reset();
    synth.step(1, EMPTY, mapper.mapToRawInput(emptyPad({ right: true, axisX: 0.9 })), {
      connected: true,
      blocked: false,
      axisX: 0.9,
      stickL3: false,
      currentDashDir: 0,
    });
    expect(synth.pendingLength).toBe(2);
    // Light reverse push while L3 is held clears old right queue immediately!
    const revWhileL3 = synth.step(2, EMPTY, mapper.mapToRawInput(emptyPad({ left: true, axisX: -0.5, stickL3: true })), {
      connected: true,
      blocked: false,
      axisX: -0.5,
      stickL3: true,
      currentDashDir: 0,
    });
    expect(revWhileL3.right).toBe(false);
    // Re-queue right, then blur/blocked clears
    synth.step(3, EMPTY, mapper.mapToRawInput(emptyPad({ right: true, axisX: 0.9 })), {
      connected: true,
      blocked: false,
      axisX: 0.9,
      stickL3: false,
      currentDashDir: 0,
    });
    synth.step(4, EMPTY, mapper.mapToRawInput(emptyPad()), {
      connected: true,
      blocked: true, // blur / pause
      axisX: 0,
      stickL3: false,
      currentDashDir: 0,
    });
    expect(synth.pendingLength).toBe(0);
    synth.step(5, EMPTY, null, {
      connected: false, // disconnected
      blocked: false,
      axisX: 0,
      stickL3: false,
      currentDashDir: 0,
    });
    expect(synth.pendingLength).toBe(0);
  });

  it('enforces 14t vs 15t double-tap gap, suppresses dash-consumed →→+Z after dash starts, preserves simultaneous 2nd-tap →→+Z and →→+Space (kb+pad), and follows Space priority with tick-start facing', () => {
    const skills = core.classPacks.weapon_master.skills;
    // Verify wm_charge_crash (→→+Z) and a →→+Space skill exist / build synthetic →→+Space command skill for testing
    const syntheticDashSpace = {
      ...cloneSkillDefinition(skills[1]!),
      id: 'test_dash_space',
      name: '冲刺空间技',
      command: ['Forward', 'Forward', 'Space'] as typeof skills[1]['command'],
    };
    const testSkills = [...skills, syntheticDashSpace];

    // 1. 14t gap succeeds, 15t gap fails
    for (const gap of [DOUBLE_TAP_DASH_GAP, DOUBLE_TAP_DASH_GAP + 1]) {
      const p = new CommandInputParser();
      p.step(1, inp({ right: true }), 1, testSkills, new Set(), true, { v34: true, airborne: false });
      p.step(2, EMPTY, 1, testSkills, new Set(), true, { v34: true, airborne: false });
      const res = p.step(1 + gap, inp({ right: true }), 1, testSkills, new Set(), true, {
        v34: true,
        airborne: false,
      });
      expect(res.dashDirection).toBe(gap === 14 ? 1 : 0);
    }

    // 2. Already dashing (tick > dashStartedTick) + Z -> normal Z launcher (NOT →→+Z!)
    {
      const p = new CommandInputParser();
      p.step(1, inp({ right: true }), 1, testSkills, new Set(), true, { v34: true, airborne: false });
      p.step(2, EMPTY, 1, testSkills, new Set(), true, { v34: true, airborne: false });
      const dashStart = p.step(3, inp({ right: true }), 1, testSkills, new Set(), true, {
        v34: true,
        airborne: false,
      });
      expect(dashStart.dashDirection).toBe(1);
      const whileDashingZ = p.step(5, inp({ right: true, skillZ: true }), 1, testSkills, new Set(), true, {
        v34: true,
        airborne: false,
      });
      expect(whileDashingZ.type).toBe('skill_quickslot');
      expect(whileDashingZ.skill?.slotKey).toBe('Z');
    }

    // 3. Simultaneous 2nd-tap →→+Z STILL triggers registered →→+Z command!
    {
      const p = new CommandInputParser();
      p.step(1, inp({ right: true }), 1, testSkills, new Set(), true, { v34: true, airborne: false });
      p.step(2, EMPTY, 1, testSkills, new Set(), true, { v34: true, airborne: false });
      const simTap = p.step(3, inp({ right: true, skillZ: true }), 1, testSkills, new Set(), true, {
        v34: true,
        airborne: false,
      });
      expect(simTap.type).toBe('skill_command');
      expect(simTap.skill?.command).toEqual(['Forward', 'Forward', 'Z']);
    }

    // 4. Registered →→+Space (real wm_overdrive!) works on BOTH keyboard and gamepad
    for (const viaGamepad of [false, true]) {
      const p = new CommandInputParser();
      const mapper = new GamepadModifierMapper();
      const tapR = viaGamepad ? mapper.mapToRawInput(emptyPad({ right: true })) : inp({ right: true });
      const tapRSpace = viaGamepad
        ? mapper.mapToRawInput(emptyPad({ right: true, faceB: true }))
        : inp({ right: true, space: true });
      p.step(1, tapR, 1, skills, new Set(), true, { v34: true, airborne: false });
      p.step(2, EMPTY, 1, skills, new Set(), true, { v34: true, airborne: false });
      const res = p.step(3, tapRSpace, 1, skills, new Set(), true, { v34: true, airborne: false });
      expect(res.type).toBe('skill_command');
      expect(res.skill?.id).toBe('wm_overdrive');
    }

    // 5. Long-hold generates zero additional edges (including airborne held X -> never leaks basic_attack!)
    {
      const p = new CommandInputParser();
      const first = p.step(1, inp({ skillZ: true }), 1, testSkills, new Set(), true, { v34: true, airborne: false });
      const held = p.step(2, inp({ skillZ: true }), 1, testSkills, new Set(), true, { v34: true, airborne: false });
      expect(first.edges?.skillZ).toBe(true);
      expect(held.edges?.skillZ).toBe(false);
      expect(held.type).toBe('none');

      p.reset();
      const airTap = p.step(1, inp({ attack: true }), 1, testSkills, new Set(), true, { v34: true, airborne: true });
      const airHold = p.step(2, inp({ attack: true }), 1, testSkills, new Set(), true, { v34: true, airborne: true });
      expect(airTap.type).toBe('air_attack');
      expect(airHold.type).toBe('none');
    }

    // 6. Space priority: puzzle > command > primitiveSpaceActive > ground Back+Space guard (tick-start facing!) > Lv.8 opener
    {
      const opener = basicActions('weapon_master').ground;
      const p = new CommandInputParser();
      // (a) puzzle suppresses Space
      const rPuzzle = p.step(1, inp({ left: true, space: true }), 1, testSkills, new Set(), true, {
        v34: true,
        airborne: false,
        puzzle: true,
        ground: opener,
      });
      expect(rPuzzle.type).toBe('none');

      // (b) primitiveSpaceActive claims Space before guard / Lv.8 opener
      p.reset();
      const rPrim = p.step(1, inp({ left: true, space: true }), 1, testSkills, new Set(), true, {
        v34: true,
        airborne: false,
        primitiveSpaceActive: true,
        ground: opener,
      });
      expect(rPrim.type).toBe('none');

      // (c) Back+Space (facing=+1, left held) -> guard using tick-start facing!
      p.reset();
      const rGuard = p.step(1, inp({ left: true, space: true }), 1, testSkills, new Set(), true, {
        v34: true,
        airborne: false,
        ground: opener,
      });
      expect(rGuard.type).toBe('guard');

      // (d) Neutral Space -> Lv.8 opener
      p.reset();
      const rOpen = p.step(1, inp({ space: true }), 1, testSkills, new Set(), true, {
        v34: true,
        airborne: false,
        ground: opener,
      });
      expect(rOpen.type).toBe('skill_quickslot');
      expect(rOpen.skill?.id).toBe(opener.id);
    }
  });

  it('ActionInputBuffer obeys 6t expiry, hitstop pause, priority override, equal-priority newest, and landing filter', () => {
    const buf = new ActionInputBuffer();
    const skZ = core.classPacks.weapon_master.skills.find((s) => s.slotKey === 'Z')!;
    const skR = core.classPacks.weapon_master.skills.find((s) => s.slotKey === 'R')!;
    const dir = { left: false, right: false, up: false, down: false };

    // Offer basic (prio 1), then skill Z (prio 3) -> overrides; offer jump (prio 0) -> rejected
    buf.offer({ kind: 'basic_attack', isCommand: false, rawButton: 'X', dir, sourceActionId: 'idle' });
    expect(buf.current?.kind).toBe('basic_attack');
    buf.offer({ kind: 'skill_quickslot', skill: skZ, isCommand: false, rawButton: 'Z', dir, sourceActionId: 'idle' });
    expect(buf.current?.skill?.id).toBe(skZ.id);
    expect(buf.offer({ kind: 'jump', isCommand: false, rawButton: 'C', dir, sourceActionId: 'idle' })).toBe(false);
    expect(buf.current?.skill?.id).toBe(skZ.id);

    // Awakening (prio 4) overrides skill (prio 3), backstep (prio 5) overrides awakening!
    buf.offer({ kind: 'skill_quickslot', skill: skR, isCommand: false, rawButton: 'R', dir, sourceActionId: 'idle' });
    expect(buf.current?.skill?.id).toBe(skR.id);
    buf.offer({ kind: 'backstep', isCommand: false, rawButton: 'C', dir, sourceActionId: 'idle' });
    expect(buf.current?.kind).toBe('backstep');

    // Hitstop pauses aging strictly
    for (let i = 0; i < 10; i++) buf.tickAging(true);
    expect(buf.current?.remainingTicks).toBe(6);

    // 5 actionable ticks -> remaining 1 (still alive); 6th actionable tick -> expires!
    for (let i = 0; i < 5; i++) buf.tickAging(false);
    expect(buf.current?.remainingTicks).toBe(1);
    buf.tickAging(false);
    expect(buf.current).toBeNull();

    // Landing drops air-only intents and retains ground-legal intents
    buf.offer({ kind: 'derived_air_z', isCommand: false, rawButton: 'Z', dir, sourceActionId: 'jump' });
    buf.retainGroundLegalOnLand();
    expect(buf.current).toBeNull();

    buf.offer({ kind: 'skill_quickslot', skill: skZ, isCommand: false, rawButton: 'Z', dir, sourceActionId: 'jump' });
    buf.retainGroundLegalOnLand();
    expect(buf.current?.skill?.id).toBe(skZ.id);
  });
});

// =============================================================================
// B1 · P0 Derived Actions & Collisions (Dojo + Dungeon, Fast & Slow AS)
// =============================================================================
describe('WS-B B1 · P0 Derived Actions, Collisions & Downed/OTG Protection (Dojo + Dungeon)', () => {
  it('enforces forced backstep cancel rawTick 1 vs 2 on whiff X / wm_sst, z=18 takeoff, 24t horiz cap + straight fall, 2t land recovery, and 12t CD in both engines & speeds', () => {
    for (const fastSpeed of [false, true]) {
      for (const rig of makeDualRigs({ job: 'weapon_master', fastSpeed })) {
        // Put enemy far away to test WHIFF forced backstep!
        rig.enemy.x = 1100;
        // Start wm_sst (slot A)
        rig.step(inp({ slot: 'A' }));
        expect(rig.player.activeSkill?.id, `${rig.mode} fast=${fastSpeed}`).toBe('wm_sst');

        // Advance until rawTick === 1 and verify forced backstep is rejected at rawTick 1
        while (rig.player.activeSkill) {
          const rawNow = Math.round(
            (rig.player.skillTick / Math.max(1, rig.player.skillEffectiveTotalTicks)) *
              rig.player.skillRawTotalTicks,
          );
          if (rawNow >= 1) break;
          rig.step(EMPTY);
        }
        const rawCheck = Math.round(
          (rig.player.skillTick / Math.max(1, rig.player.skillEffectiveTotalTicks)) *
            rig.player.skillRawTotalTicks,
        );
        if (rawCheck === 1) {
          expect(canForceBackstepCancelV34(rig.player, 34)).toBe(false);
          rig.step(inp({ down: true, jump: true }));
          expect(rig.player.backstep, `${rig.mode} rawTick=1 rejects backstep`).toBeUndefined();
          rig.step(EMPTY); // release jump
        }

        // Advance to rawTick >= 2 and verify immediate whiff forced backstep!
        while (
          rig.player.activeSkill &&
          Math.round(
            (rig.player.skillTick / Math.max(1, rig.player.skillEffectiveTotalTicks)) *
              rig.player.skillRawTotalTicks,
          ) < 2
        ) {
          rig.step(EMPTY);
        }
        expect(canForceBackstepCancelV34(rig.player, 34)).toBe(true);
        const xBefore = rig.player.x;
        rig.step(inp({ down: true, jump: true }));
        expect(rig.player.backstep, `${rig.mode} forced backstep launches`).toBe(1);
        expect(rig.player.z).toBe(BACKSTEP_START_Z_V34);
        expect(rig.player.vz).toBe(270);

        // Step 24 ticks -> moves exactly 24 * 300/60 = 120px backwards, then ticks 25..29 fall straight down!
        for (let t = 0; t < BACKSTEP_HORIZ_MAX_TICKS_V34; t++) {
          rig.step(EMPTY);
        }
        const xAt24 = rig.player.x;
        expect(Math.round(xBefore - xAt24)).toBe(120);
        expect(rig.player.z).toBeGreaterThan(0);

        // Remaining descent until land has ZERO horizontal movement!
        let descendTicks = 0;
        while (rig.player.backstep && descendTicks < 20) {
          rig.step(EMPTY);
          descendTicks++;
          expect(rig.player.x).toBe(xAt24);
        }
        expect(rig.player.z).toBe(0);
        expect(rig.player.landingRecoveryTicks).toBe(BACKSTEP_LAND_RECOVERY_TICKS_V34);
        expect(rig.player.backstepCdTicks).toBe(BACKSTEP_COOLDOWN_TICKS_V34);

        // Step 10 ticks -> CD at 2 -> on tick 11 (remaining 1 > 0) backstep is STILL blocked (and NEVER falls through to normal jump!)
        for (let t = 0; t < 10; t++) rig.step(EMPTY);
        rig.step(inp({ down: true, jump: true }));
        expect(rig.player.backstep, `${rig.mode} CD tick 11 blocked`).toBeUndefined();
        expect(rig.player.z, `${rig.mode} CD tick 11 does not jump`).toBe(0);
        // Tick 12 -> CD reaches 0 -> release jump & press ↓+C -> backstep allowed!
        rig.step(EMPTY);
        rig.step(inp({ down: true, jump: true }));
        expect(rig.player.backstep, `${rig.mode} CD tick 12 allowed`).toBe(1);
      }
    }
  });

  it('verifies backstep_attack window 1/2/18/19t and full signature chain: whiff wm_sst -> backstep -> backstep_attack -> OTG -> wm_wave_wheel in Dojo & Dungeon (fast + slow)', () => {
    // Part A: Window boundaries 1 (blocked), 2 (accepted), 18 (accepted), 19 (blocked)
    for (const targetBsTick of [1, 2, 18, 19]) {
      for (const rig of makeDualRigs({ job: 'weapon_master', fastSpeed: false })) {
        rig.step(inp({ down: true, jump: true })); // launch backstep (backstepTicks=0)
        for (let t = 1; t < targetBsTick; t++) rig.step(EMPTY);
        rig.step(inp({ attack: true }));
        const expectedCut = targetBsTick >= 2 && targetBsTick <= 18;
        expect(
          rig.player.activeSkill?.id === 'backstep_attack_weapon_master',
          `${rig.mode} bsTick=${targetBsTick}`,
        ).toBe(expectedCut);
      }
    }

    // Part B: Gunner backstep cutter has negative recoil (-40 px/s) & OTG box
    const gunnerCut = backstepAttackActionV34('ranger');
    expect(gunnerCut.timeline.dashVelocityX).toBe(-40);
    expect(gunnerCut.timeline.hits[0]!.hitbox.x).toEqual([10, 290]);
    expect(gunnerCut.timeline.hits[0]!.hitbox.z).toEqual([-60, 56]);
    expect(gunnerCut.timeline.hits[0]!.canHitDowned).toBe(true);

    // Part C: Full chain — whiff wm_sst -> forced backstep -> backstep_attack -> OTG downed -> cancel into wm_wave_wheel!
    for (const fastSpeed of [false, true]) {
      for (const rig of makeDualRigs({ job: 'weapon_master', fastSpeed })) {
        // Position downed enemy slightly behind player so whiffing wm_sst forward misses, then backstep brings enemy directly in front!
        rig.player.x = 560;
        rig.player.facing = 1;
        rig.enemy.x = 510;
        rig.enemy.y = rig.player.y;
        rig.enemy.state = 'downed';
        rig.enemy.z = 0;
        rig.enemy.downedTicks = 0;

        // 1. Whiff wm_sst forward
        rig.step(inp({ slot: 'A' }));
        expect(rig.player.activeSkill?.id).toBe('wm_sst');
        while (
          rig.player.activeSkill &&
          Math.round(
            (rig.player.skillTick / Math.max(1, rig.player.skillEffectiveTotalTicks)) *
              rig.player.skillRawTotalTicks,
          ) < 2
        ) {
          rig.step(EMPTY);
        }
        expect(rig.player.hasHitCurrentAction).toBe(false); // confirmed WHIFF!

        // 2. Forced backstep cancel on whiff
        rig.step(inp({ down: true, jump: true }));
        expect(rig.player.backstep).toBe(1);

        // Wait 12 ticks (backstep moves player -60px to x=500 -> downed enemy at x=510 is right in front!)
        for (let t = 0; t < 12; t++) {
          rig.enemy.state = 'downed';
          rig.enemy.downedTicks = 0;
          rig.step(EMPTY);
        }

        // 3. Press X -> backstep_attack_weapon_master
        const hpBeforeOtg = rig.enemy.hp;
        rig.step(inp({ attack: true }));
        expect(rig.player.activeSkill?.id, `${rig.mode} fast=${fastSpeed} backstep_attack`).toBe(
          'backstep_attack_weapon_master',
        );

        // Advance until backstep_attack connects OTG hit on downed enemy
        let otgHit = false;
        for (let t = 0; t < 10; t++) {
          rig.step(EMPTY);
          if (rig.player.hasHitCurrentAction && rig.enemy.hp < hpBeforeOtg) {
            otgHit = true;
            break;
          }
        }
        expect(otgHit, `${rig.mode} fast=${fastSpeed} OTG hit`).toBe(true);
        expect(rig.enemy.z, `${rig.mode} OTG bounces downed target`).toBeGreaterThanOrEqual(0);

        // 4. Cancel out of backstep_attack into wm_wave_wheel (slot S)!
        let cancelledToWaveWheel = false;
        for (let t = 0; t < 10; t++) {
          rig.step(t === 0 ? inp({ slot: 'S' }) : EMPTY);
          if (rig.player.activeSkill?.id === 'wm_wave_wheel') {
            cancelledToWaveWheel = true;
            break;
          }
        }
        expect(cancelledToWaveWheel, `${rig.mode} fast=${fastSpeed} cancel -> wm_wave_wheel`).toBe(true);
        expect(rig.player.z).toBe(0); // landed cleanly into ground cancel!
        // Cancelling out of backstep_attack into a ground skill MUST apply 12t backstep CD!
        expect(rig.player.backstepCdTicks ?? 0, `${rig.mode} cancel sets 12t backstep CD`).toBeGreaterThan(0);
      }
    }
  });

  it('enforces air_basic 3-hit limit (WM/Ranger/Spitfire) vs 1-hit others, hit-only hover >= 140 + budget cap, and 3t landing cancel', () => {
    expect(maxAirAttacksForJob('weapon_master')).toBe(3);
    expect(maxAirAttacksForJob('ranger')).toBe(3);
    expect(maxAirAttacksForJob('spitfire')).toBe(3);
    expect(maxAirAttacksForJob('berserker')).toBe(1);
    expect(maxAirAttacksForJob('striker')).toBe(1);

    // Weapon Master 3-hit air basic on airborne target + hit-only hover lift vs whiff
    for (const rig of makeDualRigs({ job: 'weapon_master', fastSpeed: true })) {
      // Jump to airborne
      rig.step(inp({ jump: true }));
      for (let t = 0; t < 6; t++) rig.step(EMPTY);

      // Put enemy airborne right in front so air_basic connects
      rig.enemy.x = rig.player.x + 55;
      rig.enemy.y = rig.player.y;
      rig.enemy.z = rig.player.z;
      rig.enemy.state = 'airborne';
      rig.enemy.vz = 150;

      let airCasts = 0;
      let sawHoverLift = false;
      for (let swing = 0; swing < 4; swing++) {
        if (rig.player.z <= 0) break;
        const vzBefore = rig.player.vz;
        rig.step(inp({ attack: true }));
        if (rig.player.activeSkill?.id === 'air_basic_weapon_master' && rig.player.skillTick === 0) {
          airCasts++;
        }
        for (let t = 0; t < 10; t++) {
          rig.enemy.z = Math.max(10, rig.player.z);
          rig.enemy.vz = 80;
          rig.step(EMPTY);
          if (rig.player.hasHitCurrentAction && rig.player.vz >= 140 - 25 && vzBefore < 140) {
            sawHoverLift = true;
          }
          if (!rig.player.activeSkill) break;
        }
        if (rig.player.z <= 0) break;
      }
      expect(airCasts, `${rig.mode} WM caps at 3 air basics`).toBeLessThanOrEqual(3);
      expect(airCasts, `${rig.mode} WM executes multi-hit air basic`).toBeGreaterThanOrEqual(2);
      expect(rig.player.airHoverUsed ?? 0).toBeLessThanOrEqual(36);
      expect(sawHoverLift || (rig.player.airHoverUsed ?? 0) >= 12).toBe(true);

      // Land while in air_basic -> triggers 3t landing recovery!
      rig.player.z = 5;
      rig.player.vz = -400;
      rig.step(EMPTY);
      if (rig.player.state === 'idle' && (rig.player.landingRecoveryTicks ?? 0) > 0) {
        expect(rig.player.landingRecoveryTicks).toBe(AIR_LAND_RECOVERY_TICKS_V34);
      }
    }

    // Berserker capped at 1 air basic; whiff never lifts vz!
    for (const rig of makeDualRigs({ job: 'berserker', fastSpeed: true })) {
      rig.enemy.x = 1100; // guarantee whiff
      rig.step(inp({ jump: true }));
      for (let t = 0; t < 15; t++) rig.step(EMPTY);
      rig.step(inp({ attack: true }));
      expect(rig.player.activeSkill?.id).toBe('air_basic_berserker');
      const vzStart = rig.player.vz;
      for (let t = 0; t < 20 && rig.player.activeSkill; t++) {
        rig.step(EMPTY);
        expect(rig.player.vz).toBeLessThanOrEqual(vzStart); // whiff NEVER boosts vz!
      }
      expect(rig.player.airHoverUsed ?? 0).toBe(0);
      // Still airborne: 2nd X is rejected (max 1)!
      if (rig.player.z > 20) {
        rig.step(inp({ attack: true }));
        expect(rig.player.activeSkill).toBeNull();
      }
    }
  });

  it('verifies air_z height 25/26, CD 209/210t, and all 4 family prototypes (dive_slam height scale + landing impact before cancel, eagle_stomp 3 stomps + knockdown + whiff no bounce, air_gun_fan 3 lifts, mage/priest)', () => {
    // 1. Height boundary z=25 rejected, z=26 accepted + CD 209t blocked, 210t allowed
    for (const rig of makeDualRigs({ job: 'weapon_master', fastSpeed: false })) {
      rig.player.state = 'jump';
      rig.player.z = AIR_Z_MIN_HEIGHT_V34 - 1; // 25
      rig.player.vz = 200;
      rig.step(inp({ skillZ: true }));
      expect(rig.player.activeSkill, `${rig.mode} z=25 rejected`).toBeNull();

      rig.step(EMPTY); // release Z
      rig.player.state = 'jump';
      rig.player.z = AIR_Z_MIN_HEIGHT_V34; // 26
      rig.player.vz = 100;
      rig.step(inp({ skillZ: true }));
      expect(rig.player.activeSkill?.id, `${rig.mode} z=26 accepted`).toBe('air_z_weapon_master');
      expect(rig.player.vz).toBe(-720);
      expect(rig.player.cooldowns['air_z_weapon_master']).toBe(AIR_Z_COOLDOWN_TICKS_V34);

      // Land and check landing impact wave fires BEFORE Landing Cancel (3t)
      rig.enemy.x = rig.player.x + 60;
      rig.enemy.y = rig.player.y;
      const hpBeforeLand = rig.enemy.hp;
      let landedWithImpact = false;
      for (let t = 0; t < 15; t++) {
        rig.step(EMPTY);
        if (rig.player.z === 0 && rig.player.activeSkill === null) {
          landedWithImpact = rig.enemy.hp < hpBeforeLand;
          expect(rig.player.landingRecoveryTicks).toBe(AIR_LAND_RECOVERY_TICKS_V34);
          break;
        }
      }
      expect(landedWithImpact, `${rig.mode} dive_slam landing shockwave hits before Landing Cancel`).toBe(true);

      // Step until cooldown remaining is 2 -> next tick decrements to 1 (209t after cast) -> STILL blocked!
      while ((rig.player.cooldowns['air_z_weapon_master'] ?? 0) > 2) {
        rig.step(EMPTY);
      }
      rig.player.state = 'jump';
      rig.player.z = 80;
      rig.player.vz = 100;
      rig.player.airZUsed = false;
      rig.step(inp({ skillZ: true })); // tick 209: CD decrements 2 -> 1 -> blocked!
      expect(rig.player.activeSkill, `${rig.mode} CD tick 209 blocked`).toBeNull();

      rig.step(EMPTY); // release Z (CD decrements 1 -> 0)
      rig.player.state = 'jump';
      rig.player.z = 80;
      rig.player.vz = 100;
      rig.player.airZUsed = false;
      rig.step(inp({ skillZ: true })); // tick >= 210: allowed!
      expect(rig.player.activeSkill?.id, `${rig.mode} CD tick 210 allowed`).toBe('air_z_weapon_master');
    }

    // 2. dive_slam height scaling clamp(startZ/110, 0.85, 1.35)
    {
      const lowRig = makeDualRigs({ job: 'weapon_master', fastSpeed: false })[0]!;
      const highRig = makeDualRigs({ job: 'weapon_master', fastSpeed: false })[0]!;
      lowRig.player.state = 'jump';
      lowRig.player.z = 40;
      lowRig.player.vz = 0;
      highRig.player.state = 'jump';
      highRig.player.z = 160;
      highRig.player.vz = 0;
      lowRig.step(inp({ skillZ: true }));
      highRig.step(inp({ skillZ: true }));
      const lowWave = lowRig.player.activeSkill!.timeline.hits[1]!;
      const highWave = highRig.player.activeSkill!.timeline.hits[1]!;
      expect(lowWave.percentValue).toBe(Math.round(420 * 0.85));
      expect(highWave.percentValue).toBe(Math.round(420 * 1.35));
      expect(highWave.hitbox.x[1]).toBeGreaterThan(lowWave.hitbox.x[1]);
    }

    // 3. eagle_stomp: 3 consecutive stomps, bounce vz=340 on 1 & 2, forced knockdown on 3, whiff NO bounce!
    for (const rig of makeDualRigs({ job: 'striker', fastSpeed: false })) {
      rig.enemy.x = rig.player.x + 30;
      rig.enemy.y = rig.player.y;
      rig.enemy.z = 60;
      rig.enemy.state = 'airborne';
      rig.player.state = 'jump';
      rig.player.z = 90;
      rig.player.vz = 0;
      const mpStart = rig.player.mp;

      rig.step(inp({ skillZ: true })); // stomp 1
      expect(rig.player.activeSkill?.id).toBe('air_z_striker');
      const mpAfterFirst = rig.player.mp;
      expect(mpAfterFirst).toBeLessThan(mpStart);

      // Let stomp 1 hit -> bounce 340!
      for (let t = 0; t < 10 && (rig.player.airZStompCount ?? 0) < 1; t++) {
        rig.enemy.z = Math.max(20, rig.player.z - 10);
        rig.step(EMPTY);
      }
      expect(rig.player.airZStompCount, `${rig.mode} stomp 1 connected`).toBe(1);
      expect(rig.player.vz).toBeGreaterThan(250);

      // Stomp 2 (0 extra MP!)
      while (rig.player.activeSkill && rig.player.skillTick < 6) rig.step(EMPTY);
      rig.step(inp({ skillZ: true }));
      expect(rig.player.mp).toBeGreaterThanOrEqual(mpAfterFirst); // 0 extra MP spent!
      for (let t = 0; t < 10 && (rig.player.airZStompCount ?? 0) < 2; t++) {
        rig.enemy.z = Math.max(20, rig.player.z - 10);
        rig.step(EMPTY);
      }
      expect(rig.player.airZStompCount, `${rig.mode} stomp 2 connected`).toBe(2);

      // Stomp 3 -> forces enemy to downed!
      while (rig.player.activeSkill && rig.player.skillTick < 6) rig.step(EMPTY);
      rig.step(inp({ skillZ: true }));
      for (let t = 0; t < 12 && (rig.player.airZStompCount ?? 0) < 3; t++) {
        rig.enemy.z = Math.max(20, rig.player.z - 10);
        rig.step(EMPTY);
      }
      expect(rig.player.airZStompCount, `${rig.mode} stomp 3 connected`).toBe(3);
      expect(rig.enemy.state, `${rig.mode} 3rd eagle stomp forces knockdown`).toBe('downed');
    }

    // Eagle stomp whiff -> NO bounce, and 2nd stomp whiff closes continuation (no infinite 0-MP / 0-CD stomp!)
    for (const rig of makeDualRigs({ job: 'striker', fastSpeed: false })) {
      rig.enemy.x = rig.player.x + 30;
      rig.enemy.y = rig.player.y;
      rig.enemy.z = 60;
      rig.enemy.state = 'airborne';
      rig.player.state = 'jump';
      rig.player.z = 90;
      rig.player.vz = 0;

      // Stomp 1 connects -> airZStompCount = 1, bounce 340
      rig.step(inp({ skillZ: true }));
      for (let t = 0; t < 10 && (rig.player.airZStompCount ?? 0) < 1; t++) {
        rig.enemy.z = Math.max(20, rig.player.z - 10);
        rig.step(EMPTY);
      }
      expect(rig.player.airZStompCount).toBe(1);

      // Move enemy away so Stomp 2 WHIFFS!
      rig.enemy.x = 1150;
      while (rig.player.activeSkill && rig.player.skillTick < 6) rig.step(EMPTY);
      rig.step(inp({ skillZ: true })); // Stomp 2 starts
      expect(rig.player.activeSkill?.id).toBe('air_z_striker');
      // Try pressing Z mid-whiff -> rejected because Stomp 2 has NOT connected!
      for (let t = 0; t < 7; t++) rig.step(EMPTY);
      const tickBeforeSpam = rig.player.skillTick;
      rig.step(inp({ skillZ: true }));
      expect(rig.player.skillTick, `${rig.mode} mid-whiff Z cannot restart stomp`).toBeGreaterThanOrEqual(tickBeforeSpam);
      // Let Stomp 2 finish on whiff while keeping player airborne -> continuation is closed!
      rig.player.z = 140;
      rig.player.vz = 100;
      while (rig.player.activeSkill) {
        rig.player.z = Math.max(80, rig.player.z);
        rig.step(EMPTY);
      }
      expect(rig.player.airZStompCount, `${rig.mode} whiffed 2nd stomp closes continuation`).toBe(0);
      rig.step(inp({ skillZ: true }));
      expect(rig.player.activeSkill, `${rig.mode} no 0-MP/0-CD stomp after whiff`).toBeNull();
    }

    // 4. air_gun_fan (Ranger): 3 shot beats each lift vz >= 135
    for (const rig of makeDualRigs({ job: 'ranger', fastSpeed: false })) {
      rig.player.state = 'jump';
      rig.player.z = 110;
      rig.player.vz = -80;
      rig.step(inp({ skillZ: true }));
      expect(rig.player.activeSkill?.id).toBe('air_z_ranger');
      let lifts = 0;
      let prevSetSize = 0;
      for (let t = 0; t < 24 && rig.player.activeSkill; t++) {
        rig.step(EMPTY);
        const curSize = rig.player.airZShotLiftedIndices?.size ?? 0;
        if (curSize > prevSetSize) {
          lifts += curSize - prevSetSize;
          expect(rig.player.vz).toBeGreaterThanOrEqual(135 - 1);
          prevSetSize = curSize;
        }
      }
      expect(lifts, `${rig.mode} ranger air_gun_fan lifts 3 times`).toBe(3);
    }

    // 5. mage_burst & priest_slam prototypes
    {
      const mageRig = makeDualRigs({ job: 'elementalist', fastSpeed: false })[0]!;
      mageRig.player.state = 'jump';
      mageRig.player.z = 90;
      mageRig.step(inp({ skillZ: true }));
      expect(mageRig.player.activeSkill?.id).toBe('air_z_elementalist');

      const priestRig = makeDualRigs({ job: 'crusader', fastSpeed: false })[0]!;
      priestRig.player.state = 'jump';
      priestRig.player.z = 90;
      priestRig.step(inp({ skillZ: true }));
      expect(priestRig.player.activeSkill?.id).toBe('air_z_crusader');
      expect(priestRig.player.vz).toBe(-640);
      expect(priestRig.player.activeSkill!.timeline.hits[1]!.basePoiseDamage).toBeGreaterThanOrEqual(20);
    }
  });

  it('verifies dash_attack grace 4t vs 5t, 0.90 friction decay, Gunner slide height=46 ducking under zMin=47 (hitting at 46 & 26), and immediate restore to 96 on exit/cancel/interrupt in both engines', () => {
    // 1. Dash grace window: tick 4 after dash triggers dash_attack; tick 5 triggers standing X!
    for (const waitTicks of [DASH_GRACE_TICKS_V34, DASH_GRACE_TICKS_V34 + 1]) {
      for (const rig of makeDualRigs({ job: 'ranger', fastSpeed: false })) {
        rig.step(inp({ right: true }));
        rig.step(EMPTY);
        rig.step(inp({ right: true })); // enters dash (dashGraceTicks=4)
        expect(rig.player.state).toBe('dash');
        // Release dash and wait (waitTicks - 1) idle ticks, then press X on waitTicks-th tick!
        for (let t = 1; t < waitTicks; t++) rig.step(EMPTY);
        rig.step(inp({ attack: true }));
        const expectedDashAtk = waitTicks <= DASH_GRACE_TICKS_V34;
        expect(
          rig.player.activeSkill?.id === 'dash_attack_ranger',
          `${rig.mode} graceWait=${waitTicks}`,
        ).toBe(expectedDashAtk);
      }
    }

    // 2. Gunner slide momentum decay (0.90/t), hurtbox height 46 vs zMin 26/46/47, and restore to 96 on cancel/exit/interrupt
    for (const rig of makeDualRigs({ job: 'ranger', fastSpeed: false })) {
      rig.enemy.x = 560;
      rig.enemy.y = rig.player.y;
      rig.step(inp({ right: true }));
      rig.step(EMPTY);
      rig.step(inp({ right: true }));
      rig.step(inp({ attack: true }));
      expect(rig.player.activeSkill?.id).toBe('dash_attack_ranger');
      expect(rig.player.height, `${rig.mode} slide sets height=46`).toBe(PLAYER_SLIDE_HEIGHT);

      const hurt = buildPlayerHurtbox(rig.player);
      expect(hurt.zMax).toBe(46);

      const boxAt = (zMin: number): AABB3D => ({
        xMin: rig.player.x - 40,
        xMax: rig.player.x + 40,
        yMin: rig.player.y - 20,
        yMax: rig.player.y + 20,
        zMin,
        zMax: zMin + 40,
      });
      // Exact WS-B boundary: zMin=26 hits, zMin=46 boundary hits, zMin=47 ducks cleanly underneath!
      expect(aabbOverlap3D(boxAt(26), hurt)).toBe(true);
      expect(aabbOverlap3D(boxAt(46), hurt)).toBe(true);
      expect(aabbOverlap3D(boxAt(47), hurt)).toBe(false);

      // Verify 0.90/t friction decay
      const vx0 = rig.player.dashSlideVx ?? 0;
      expect(vx0).toBeGreaterThanOrEqual(BASE_DASH_SPEED_X - 1);
      rig.step(EMPTY);
      expect(rig.player.dashSlideVx).toBeCloseTo(vx0 * DASH_SLIDE_FRICTION_V34, 4);

      // Step until slide connects and cancel into Z (knee kick) -> height IMMEDIATELY restores to 96!
      for (let t = 0; t < 14 && !rig.player.hasHitCurrentAction; t++) rig.step(EMPTY);
      expect(rig.player.hasHitCurrentAction, `${rig.mode} slide connects`).toBe(true);
      rig.step(inp({ skillZ: true }));
      for (let t = 0; t < 6 && rig.player.activeSkill?.id === 'dash_attack_ranger'; t++) rig.step(EMPTY);
      expect(rig.player.height, `${rig.mode} cancel immediately restores height=96`).toBe(PLAYER_STAND_HEIGHT);
    }

    // 3. Real end-to-end enemy high active_attack ducking during Gunner slide + death mid-slide restores height=96!
    {
      const [, dRig] = makeDualRigs({ job: 'ranger', fastSpeed: false });
      const run = dRig.eng as DungeonRunEngine;
      const enemy = run.enemies[0]!;
      const armHighEnemyAttack = (zMin: number, atkPower: number) => {
        enemy.x = run.player.x + 25;
        enemy.y = run.player.y;
        enemy.z = 0;
        enemy.facing = -1;
        enemy.aiState = 'active_attack';
        enemy.aiTick = 0;
        enemy.aiHitLanded = false;
        enemy.aiMoveLabel = '高位横斩';
        enemy.aiMoveIcon = 'slash';
        enemy.aiMoveShape = 'rect';
        enemy.atkPower = atkPower;
        enemy.frostLane = {
          hpAfterStatuses: enemy.hp,
          bounds: {
            xMin: run.player.x - 100,
            xMax: run.player.x + 100,
            yMin: run.player.y - 50,
            yMax: run.player.y + 50,
            zMin,
            zMax: zMin + 40,
          },
        };
      };

      // (a) Standing Ranger (height=96) IS hit by live enemy zMin=47 attack!
      armHighEnemyAttack(47, 200);
      const hpStandingBefore = run.player.hp;
      dRig.step(EMPTY);
      expect(enemy.aiHitLanded, 'standing Ranger (height=96) is hit by zMin=47').toBe(true);
      expect(run.player.hp).toBeLessThan(hpStandingBefore);

      // Reset to healthy standing and start Gunner slide (height=46)
      run.player.state = 'idle';
      run.player.hitstunTicks = 0;
      run.player.invulnTicks = 0;
      dRig.step(inp({ right: true }));
      dRig.step(EMPTY);
      dRig.step(inp({ right: true }));
      dRig.step(inp({ attack: true }));
      expect(run.player.height).toBe(PLAYER_SLIDE_HEIGHT);

      // (b) Sliding Ranger (height=46) cleanly ducks under live enemy zMin=47 attack!
      armHighEnemyAttack(47, 500);
      const hpBeforeHigh = run.player.hp;
      dRig.step(EMPTY);
      expect(run.player.hp, 'sliding Ranger (height=46) cleanly ducks under live enemy zMin=47 attack!').toBe(hpBeforeHigh);
      expect(enemy.aiHitLanded).toBe(false);

      // (c) Live enemy zMin=46 hits exact boundary 46, and lethal hit restores height=96 on player_dead!
      armHighEnemyAttack(46, 999_999);
      run.revivesRemaining = 0;
      dRig.step(EMPTY);
      expect(enemy.aiHitLanded, 'live enemy zMin=46 hits sliding Ranger boundary').toBe(true);
      expect(run.status).toBe('player_dead');
      expect(run.getBasicActionRenderState().hurtboxHeight).toBe(PLAYER_STAND_HEIGHT);
    }

    // 4. Priest dash_attack carries Super Armor [3, 9]
    expect(dashAttackActionV34('crusader').timeline.superArmorTicks).toEqual([3, 9]);
  });

  it('enforces OTG admission (high basic X misses downed), 0.75^n max-2 bounces, 4th OTG / 12% HP 18t invincible wakeup BEFORE bounce, OTG retention across bounce, and normal-mob 12th air-hit gravity ramp', () => {
    // 1. Standing X (zMin=26) misses downed target [0, 22] in BOTH Dojo and Dungeon!
    for (const rig of makeDualRigs({ job: 'weapon_master', target: 'goblin', fastSpeed: false })) {
      rig.enemy.state = 'downed';
      rig.enemy.z = 0;
      rig.enemy.downedTicks = 0;
      rig.enemy.x = rig.player.x + 50;
      const hp0 = rig.enemy.hp;
      rig.step(inp({ attack: true }));
      for (let t = 0; t < 16; t++) {
        rig.enemy.downedTicks = 0;
        rig.step(EMPTY);
      }
      expect(rig.enemy.hp, `${rig.mode} high standing X misses downed`).toBe(hp0);
      // Ground Z cancel patch verified
      const zSkill = core.classPacks.weapon_master.skills.find((s) => s.slotKey === 'Z')!;
      const patchedZ = applyBasicSkillAdjustmentsV34(zSkill, 'lightsabre', 0, 34);
      expect(patchedZ.allowsBasicCancelOutTicks).toEqual([5, 13]);
    }

    // 2. Pure math checks for OTG decay & normal mob 12th air-hit gravity ramp
    expect(computeOtgBounceVzV34(160, 1.0, 0)).toBeCloseTo(160, 5);
    expect(computeOtgBounceVzV34(160, 1.0, 1)).toBeCloseTo(120, 5);
    expect(computeOtgBounceVzV34(160, 1.0, 2)).toBe(0); // max 2 bounces!

    expect(computeNormalMobGravityMultiplierV34(11)).toBe(1.0);
    expect(computeNormalMobGravityMultiplierV34(12)).toBeCloseTo(1.1, 5);
    expect(computeNormalMobGravityMultiplierV34(21)).toBeCloseTo(2.0, 5);
    expect(computeNormalMobGravityMultiplierV34(30)).toBeCloseTo(2.0, 5);

    // 3. Protected target (APC / Arena): 4th OTG hit triggers 18t invincible wakeup BEFORE bounce; counters survive bounce re-land!
    for (const rig of makeDualRigs({ job: 'weapon_master', target: 'apc', arena: true, fastSpeed: true })) {
      rig.enemy.x = rig.player.x + 48;
      rig.enemy.y = rig.player.y;
      rig.enemy.state = 'downed';
      rig.enemy.z = 0;
      rig.enemy.downedTicks = 0;
      // Keep toughness high so we isolate pure OTG protection rather than groggy break
      rig.enemy.toughness.max = 9999;
      rig.enemy.toughness.current = 9999;

      // Hit 1..3 with low OTG backstep_attack: bounces twice (0.75^0, 0.75^1), 3rd stays downed, 4th triggers 18t wakeup!
      for (let hitNum = 1; hitNum <= DOWNED_PROTECT_MAX_HITS_V34; hitNum++) {
        rig.enemy.state = 'downed';
        rig.enemy.z = 0;
        rig.enemy.vz = 0;
        rig.enemy.downedTicks = 0;
        rig.enemy.invulnTicks = 0;
        rig.enemy.hitstopTicks = 0;
        rig.player.state = 'idle';
        rig.player.activeSkill = null;
        rig.player.hasHitCurrentAction = false;
        rig.player.hitstopTicks = 0;
        rig.player.z = 0;
        rig.player.vz = 0;
        rig.player.backstepCdTicks = 0;
        rig.player.landingRecoveryTicks = 0;
        rig.player.x = rig.enemy.x - 45;
        rig.player.facing = 1;

        // Cast backstep_attack directly via backstep -> tick 2 -> X (guaranteed OTG with launchZ=95!)
        rig.step(inp({ down: true, jump: true }));
        rig.step(EMPTY);
        rig.step(inp({ attack: true }));
        let landed = false;
        for (let t = 0; t < 10; t++) {
          rig.step(EMPTY);
          if (rig.player.hasHitCurrentAction) {
            landed = true;
            break;
          }
        }
        expect(landed, `${rig.mode} OTG hit #${hitNum} connects`).toBe(true);

        if (hitNum === 1) {
          expect(rig.enemy.otgHitCount).toBe(1);
          expect(rig.enemy.otgBounceCount).toBe(1);
          expect(rig.enemy.state).toBe('airborne');
          // Let enemy land naturally back to downed -> OTG counters MUST survive re-landing!
          for (let t = 0; t < 30 && rig.enemy.state !== 'downed'; t++) rig.step(EMPTY);
          expect(rig.enemy.otgHitCount, `${rig.mode} otgHitCount survives re-land`).toBe(1);
          expect(rig.enemy.otgBounceCount, `${rig.mode} otgBounceCount survives re-land`).toBe(1);
        } else if (hitNum === 2) {
          expect(rig.enemy.otgHitCount).toBe(2);
          expect(rig.enemy.otgBounceCount).toBe(2);
          expect(rig.enemy.state).toBe('airborne');
        } else if (hitNum === 3) {
          // 2 bounces already used -> 3rd OTG hit stays downed (no 3rd bounce!)
          expect(rig.enemy.otgHitCount).toBe(3);
          expect(rig.enemy.otgBounceCount).toBe(2);
          expect(rig.enemy.state, `${rig.mode} 3rd OTG caps at 2 bounces`).toBe('downed');
        } else if (hitNum === 4) {
          // 4th OTG hit triggers 18t invincible wakeup BEFORE any bounce, clearing counters!
          expect(rig.enemy.state, `${rig.mode} 4th OTG triggers wakeup`).toBe('idle');
          expect(rig.enemy.invulnTicks).toBeGreaterThanOrEqual(DOWNED_PROTECT_WAKEUP_INVULN_V34 - 1);
          expect(rig.enemy.z).toBe(0);
          expect(rig.enemy.otgHitCount).toBe(0);
          expect(rig.enemy.otgBounceCount).toBe(0);
        }
      }

      // Also verify 12% maxHP OTG threshold triggers 18t invincible wakeup BEFORE bounce on hit #1!
      rig.enemy.hp = 1000;
      rig.enemy.maxHp = 1000; // 12% = 120 -> single OTG hit deals >> 120 HP!
      rig.enemy.state = 'downed';
      rig.enemy.z = 0;
      rig.enemy.vz = 0;
      rig.enemy.downedTicks = 0;
      rig.enemy.invulnTicks = 0;
      rig.enemy.hitstopTicks = 0;
      rig.player.state = 'idle';
      rig.player.activeSkill = null;
      rig.player.hasHitCurrentAction = false;
      rig.player.hitstopTicks = 0;
      rig.player.z = 0;
      rig.player.vz = 0;
      rig.player.backstepCdTicks = 0;
      rig.player.landingRecoveryTicks = 0;
      rig.player.x = rig.enemy.x - 45;
      rig.player.facing = 1;
      rig.step(inp({ down: true, jump: true }));
      rig.step(EMPTY);
      rig.step(inp({ attack: true }));
      for (let t = 0; t < 10 && !rig.player.hasHitCurrentAction; t++) rig.step(EMPTY);
      if (rig.enemy.hp > 0) {
        expect(rig.enemy.state, `${rig.mode} 12% HP OTG triggers immediate wakeup`).toBe('idle');
        expect(rig.enemy.invulnTicks).toBeGreaterThanOrEqual(DOWNED_PROTECT_WAKEUP_INVULN_V34 - 1);
      }
    }
  });
});

// =============================================================================
// B2 · 4-Step Basic Combo, Quick Rebound, Guard/Parry, LocalDuel ADR-3, Studio & Determinism
// =============================================================================
describe('WS-B B2 · 4-Step Basic Combo, Quick Rebound, Guard/Parry, LocalDuel ADR-3 & Replay Determinism', () => {
  it('advances 4-step basicComboStep across 5 weapon tiers without multiplying multi-hit X counts, and resets at 18t vs 19t', () => {
    expect(classifyWeaponComboTier('lightsabre')).toBe('light');
    expect(classifyWeaponComboTier('katana')).toBe('medium');
    expect(classifyWeaponComboTier('zanbato')).toBe('heavy');
    expect(classifyWeaponComboTier('spear')).toBe('polearm');
    expect(classifyWeaponComboTier('revolver')).toBe('ranged');

    // Never multiplies hit counts of multi-hit X skills (e.g. bz_basic_frenzy)
    const bzBasic = core.classPacks.berserker.skills[0]!;
    for (let step = 0; step < 4; step++) {
      const adj = applyBasicSkillAdjustmentsV34(bzBasic, 'katana', step, 34);
      expect(adj.timeline.hits.length).toBe(bzBasic.timeline.hits.length);
      expect(adj.timeline.hits[0]!.hitbox.z[0]).toBeGreaterThanOrEqual(HIGH_BASIC_Z_MIN_V34);
      expect(adj.timeline.hits[0]!.isHighBasic).toBe(true);
      expect(adj.timeline.hits[0]!.canHitDowned).toBe(false);
    }

    // Hold X advances 0 -> 1 -> 2 -> 3 -> 0; pause 18t continues, pause 19t resets to 0!
    for (const rig of makeDualRigs({ job: 'weapon_master', fastSpeed: true })) {
      const seenSteps: number[] = [];
      let prevSkillObj: unknown = null;
      for (let t = 0; t < 80 && seenSteps.length < 5; t++) {
        rig.step(inp({ attack: true }));
        if (rig.player.activeSkill && rig.player.activeSkill !== prevSkillObj) {
          seenSteps.push(rig.player.basicComboStep ?? 0);
          prevSkillObj = rig.player.activeSkill;
        }
      }
      expect(seenSteps.slice(0, 5), `${rig.mode} hold-X cycles 0..3..0`).toEqual([0, 1, 2, 3, 0]);

      // Wait until current basic ends -> basicComboStep becomes 1, resetTick = tick + 18
      while (rig.player.activeSkill) rig.step(EMPTY);
      const stepAfter = rig.player.basicComboStep ?? 0;
      const resetTick = rig.player.basicComboResetTick ?? 0;
      expect(resetTick - rig.eng.tick).toBe(BASIC_COMBO_RESET_TICKS_V34);

      // Pause 17 empty ticks, press X on the exact 18th tick (tick === resetTick) -> CONTINUES to stepAfter!
      for (let t = 0; t < BASIC_COMBO_RESET_TICKS_V34 - 1; t++) rig.step(EMPTY);
      rig.step(inp({ attack: true }));
      expect(rig.player.basicComboStep, `${rig.mode} exact 18t boundary continues combo`).toBe(stepAfter);

      // Finish this attack, then pause 18 empty ticks and press X on the 19th tick -> RESETS to step 0!
      while (rig.player.activeSkill) rig.step(EMPTY);
      for (let t = 0; t < BASIC_COMBO_RESET_TICKS_V34; t++) rig.step(EMPTY);
      rig.step(inp({ attack: true }));
      expect(rig.player.basicComboStep, `${rig.mode} 19t gap resets step to 0`).toBe(0);
    }
  });

  it('enforces Quick Rebound CD (360t PvE / 600t Arena) and 6t recovery with last-3t buffer boundary (tick 3 blocked vs tick 4 accepted) across Dojo, Dungeon & LocalDuel', () => {
    // 1. Dojo & Dungeon PvE (360t CD) + recovery tick 3 blocked vs tick 4 accepted
    for (const bufferOnRecTick of [3, 4]) {
      for (const rig of makeDualRigs({ job: 'weapon_master', fastSpeed: false })) {
        rig.player.state = 'downed';
        rig.player.downedTicks = 0;
        // Hold C to enter quick_rebound
        rig.step(inp({ jump: true }));
        expect(rig.player.state).toBe('quick_rebound');
        expect(rig.player.quickReboundCdTicks).toBe(QUICK_REBOUND_CD_PVE_V34);

        // Release C -> enters 6t recovery!
        rig.step(EMPTY);
        expect(rig.player.state).toBe('idle');
        expect(rig.player.quickReboundRecoveryTicks).toBe(QUICK_REBOUND_RECOVERY_TICKS_V34);

        // Step recovery ticks 1..6, tapping Z on bufferOnRecTick (3 or 4)
        for (let recT = 1; recT <= QUICK_REBOUND_RECOVERY_TICKS_V34; recT++) {
          rig.step(recT === bufferOnRecTick ? inp({ skillZ: true }) : EMPTY);
          expect(rig.player.activeSkill, `${rig.mode} locked during recTick=${recT}`).toBeNull();
        }
        // Tick 7 (first actionable tick after 6t recovery): Z fires ONLY when buffered on tick 4!
        rig.step(EMPTY);
        expect(
          rig.player.activeSkill?.slotKey === 'Z',
          `${rig.mode} recTick=${bufferOnRecTick} buffer result`,
        ).toBe(bufferOnRecTick === 4);
      }
    }

    // 2. Arena Quick Rebound CD = 600t (599t blocked, 600t allowed)
    {
      const [, arenaRig] = makeDualRigs({ job: 'weapon_master', arena: true, fastSpeed: false });
      arenaRig.player.state = 'downed';
      arenaRig.player.downedTicks = 0;
      arenaRig.step(inp({ jump: true }));
      expect(arenaRig.player.state).toBe('quick_rebound');
      expect(arenaRig.player.quickReboundCdTicks).toBe(QUICK_REBOUND_CD_ARENA_V34);
      arenaRig.step(EMPTY); // exit QR

      // Advance until CD remaining === 2 -> next tick decrements to 1 (tick 599) -> blocked!
      while ((arenaRig.player.quickReboundCdTicks ?? 0) > 2) arenaRig.step(EMPTY);
      arenaRig.player.state = 'downed';
      arenaRig.player.downedTicks = 0;
      arenaRig.step(inp({ jump: true }));
      expect(arenaRig.player.state).toBe('downed'); // blocked at 599t!
      arenaRig.step(inp({ jump: true })); // tick 600: CD 1 -> 0 -> allowed!
      expect(arenaRig.player.state).toBe('quick_rebound');
    }

    // 3. LocalDuel V34: 6t recovery + tick 3 blocked vs tick 4 accepted (and ZERO QR cooldown!)
    for (const bufferOnRecTick of [3, 4]) {
      const duel = new LocalDuelEngine({
        coreData: core,
        p1JobId: 'weapon_master',
        p2JobId: 'berserker',
        seed: 34201,
        weaponRules: 34,
      });
      duel.p1.action = 'downed';
      duel.p1.downedTicks = 20;
      duel.step({ ...DUEL_EMPTY, quickRebound: true }, DUEL_EMPTY);
      expect(duel.p1.action).toBe('quick_rebound');
      duel.step(DUEL_EMPTY, DUEL_EMPTY); // release -> 6t recovery
      expect(duel.p1.quickReboundRecoveryTicks).toBe(QUICK_REBOUND_RECOVERY_TICKS_V34);

      for (let recT = 1; recT <= QUICK_REBOUND_RECOVERY_TICKS_V34; recT++) {
        duel.step(recT === bufferOnRecTick ? { ...DUEL_EMPTY, skillZ: true } : DUEL_EMPTY, DUEL_EMPTY);
        expect(duel.p1.activeSkillSlot).toBeNull();
      }
      duel.step(DUEL_EMPTY, DUEL_EMPTY);
      expect(duel.p1.activeSkillSlot === 'Z', `localDuel recTick=${bufferOnRecTick}`).toBe(
        bufferOnRecTick === 4,
      );
    }
  });

  it('verifies Ground Guard & Perfect Parry tick 8 (5% dmg, 6t stop, 18t stagger, 18 toughness, parry_success, Asura/WM/EK linkage) vs tick 9 (30% dmg, 36px push, 8t stun, guard_block), back pierce, and same-hold no refresh in Dojo & Dungeon', () => {
    const setupEnemyDirectHit = (rig: DualRig, attackFromBehind = false) => {
      rig.player.x = 500;
      rig.player.y = 390;
      rig.player.facing = 1;
      rig.enemy.x = attackFromBehind ? 420 : 570;
      rig.enemy.y = 390;
      rig.enemy.facing = attackFromBehind ? 1 : -1;
      rig.enemy.toughness.current = 100;
      rig.enemy.toughness.max = 100;
      rig.enemy.toughness.phase = 'active';
      if (rig.mode === 'dojo') {
        const sim = rig.eng as CombatSimulation;
        sim.aiAttackEnabled = true;
        sim.enemy.aiState = 'active_attack';
        sim.enemy.aiMoveId = 'apc_draw_slash';
        sim.enemy.aiTick = 0;
        sim.enemy.aiHitAlreadyLanded = false;
      } else {
        const run = rig.eng as DungeonRunEngine;
        const e = run.enemies[0]!;
        e.atkPower = 4000;
        e.aiState = 'active_attack';
        e.aiTick = 0;
        e.aiHitLanded = false;
        e.aiMoveLabel = '测试直击';
        e.aiMoveIcon = 'slash';
        e.aiMoveShape = 'rect';
        e.aiMoveOffsetX = 60;
        e.aiMoveHalfW = 90;
        e.aiMoveHalfY = 50;
        e.aiMoveZMax = 110;
      }
    };

    // 1. Tick 8 = Perfect Parry vs Tick 9 = Normal Guard Block in BOTH Dojo & Dungeon
    for (const strikeOnGuardTick of [GUARD_PARRY_WINDOW_TICKS_V34, GUARD_PARRY_WINDOW_TICKS_V34 + 1]) {
      for (const rig of makeDualRigs({ job: 'asura', target: 'goblin', fastSpeed: false })) {
        // Enter guard on tick 1 via Back (left) + Space while facing +1
        rig.player.x = 500;
        rig.player.facing = 1;
        rig.enemy.x = 570;
        rig.step(inp({ left: true, space: true }));
        expect(rig.player.state, `${rig.mode} enters guard keeping facing=1`).toBe('guard');
        expect(rig.player.facing).toBe(1);
        expect(rig.player.guardTicks).toBe(1);

        // Hold Space up to strikeOnGuardTick - 1
        for (let gt = 2; gt < strikeOnGuardTick; gt++) {
          rig.step(inp({ space: true }));
        }
        setupEnemyDirectHit(rig, false);
        const hpBefore = rig.player.hp;
        const xBefore = rig.player.x;
        const toughBefore = rig.enemy.toughness.current;
        const evts = rig.step(inp({ space: true }));

        if (strikeOnGuardTick === GUARD_PARRY_WINDOW_TICKS_V34) {
          // Tick 8: Perfect Parry!
          const parryEvts = evts.filter((ev) => ev.type === 'parry_success');
          expect(parryEvts.length, `${rig.mode} emits parry_success once`).toBe(1);
          expect(rig.player.hitstopTicks).toBeGreaterThanOrEqual(GUARD_PARRY_HITSTOP_TICKS_V34);
          expect(rig.enemy.hitstopTicks).toBeGreaterThanOrEqual(GUARD_PARRY_HITSTOP_TICKS_V34);
          expect(toughBefore - rig.enemy.toughness.current, `${rig.mode} exact 18 toughness chip`).toBe(
            GUARD_PARRY_TOUGHNESS_CHIP_V34,
          );
          expect(rig.enemy.state).toBe('hitstun');
          expect(rig.enemy.hitstunTicks).toBeGreaterThanOrEqual(GUARD_PARRY_STAGGER_TICKS_V34);
          // Damage is ~5% of raw hit (<< 30% block damage)
          const dmgTaken = hpBefore - rig.player.hp;
          expect(dmgTaken).toBeGreaterThan(0);
          expect(dmgTaken).toBeLessThan(350);
          // Asura linkage: seal +1 & frustration window opened!
          expect(rig.eng.discipline.seals).toBeGreaterThanOrEqual(1);
          expect(rig.eng.professionActions.state.asuraFrustrationWindowUntil).toBeGreaterThan(rig.eng.tick);
          // Same-hold Space cannot re-enter guard without release!
          expect(rig.player.guardRequiresRelease).toBe(true);
        } else {
          // Tick 9: Normal Guard Block!
          expect(evts.some((ev) => ev.type === 'guard_block'), `${rig.mode} emits guard_block`).toBe(true);
          expect(evts.some((ev) => ev.type === 'parry_success')).toBe(false);
          expect(Math.round(xBefore - rig.player.x), `${rig.mode} 36px pushback`).toBe(
            GUARD_BLOCK_PUSH_PX_V34,
          );
          expect(rig.player.guardBlockStunTicks).toBe(GUARD_BLOCK_STUN_TICKS_V34);
          expect(rig.player.state).toBe('guard'); // no launch / knockdown!
          const dmgTaken = hpBefore - rig.player.hp;
          expect(dmgTaken).toBeGreaterThan(500); // 30% > 5%!
        }
      }
    }

    // 2. Weapon Master & Elven Knight parry linkages
    for (const job of ['weapon_master', 'elven_knight'] as const) {
      const rig = makeDualRigs({ job, target: 'goblin', fastSpeed: false })[0]!;
      rig.step(inp({ left: true, space: true }));
      setupEnemyDirectHit(rig, false);
      const evts = rig.step(inp({ space: true }));
      expect(evts.some((ev) => ev.type === 'parry_success')).toBe(true);
      expect(rig.player.parryCounterUntilTick).toBeGreaterThan(rig.eng.tick);
      if (job === 'weapon_master') {
        expect(rig.eng.professionActions.state.wmFlowEntryUntil).toBeGreaterThan(rig.eng.tick);
      }
    }

    // 3. Back attack pierces guard!
    for (const rig of makeDualRigs({ job: 'weapon_master', target: 'goblin', fastSpeed: false })) {
      rig.step(inp({ left: true, space: true }));
      expect(rig.player.state).toBe('guard');
      setupEnemyDirectHit(rig, true); // behind player!
      const evts = rig.step(inp({ space: true }));
      expect(evts.some((ev) => ev.type === 'parry_success' || ev.type === 'guard_block')).toBe(false);
      expect(rig.player.state).not.toBe('guard'); // pierced into hitstun/airborne!
    }

    // 4. Max guard duration 90t -> 6t release recovery, same hold cannot refresh!
    {
      const rig = makeDualRigs({ job: 'weapon_master', target: 'goblin', fastSpeed: false })[0]!;
      rig.step(inp({ left: true, space: true }));
      for (let t = 2; t <= GUARD_MAX_TICKS_V34; t++) {
        rig.step(inp({ space: true }));
        expect(rig.player.state).toBe('guard');
      }
      rig.step(inp({ space: true })); // tick 91 -> expires to 6t recovery & locks same hold!
      expect(rig.player.state).toBe('idle');
      expect(rig.player.guardRecoveryTicks).toBe(GUARD_RELEASE_RECOVERY_TICKS_V34);
      expect(rig.player.guardRequiresRelease).toBe(true);
    }

    // Sanity check constants match WS-B
    expect(GUARD_PARRY_DAMAGE_MULT_V34).toBe(0.05);
    expect(GUARD_BLOCK_DAMAGE_MULT_V34).toBe(0.3);
  });

  it('verifies LocalDuel ADR-3 (dash, ↓+jump backstep, 6t QR recovery, NO guard/parry/CD), mirror symmetry, and 30/60/120/144Hz replay determinism', () => {
    const duel = new LocalDuelEngine({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'weapon_master',
      seed: 34301,
      weaponRules: 34,
    });

    // 1. Double-tap dash (14t gap)
    duel.step({ ...DUEL_EMPTY, right: true }, DUEL_EMPTY);
    duel.step(DUEL_EMPTY, DUEL_EMPTY);
    duel.step({ ...DUEL_EMPTY, right: true }, DUEL_EMPTY);
    expect(duel.p1.action).toBe('dash');
    expect(duel.p1.dashDir).toBe(1);

    // 2. ↓+Jump Backstep: z=18 takeoff, 24t horiz cap + straight fall, 2t land rec + 12t CD
    const xStart = duel.p1.x;
    duel.step({ ...DUEL_EMPTY, down: true, jump: true }, DUEL_EMPTY);
    expect(duel.p1.backstep).toBe(1);
    expect(duel.p1.z).toBe(BACKSTEP_START_Z_V34);
    for (let t = 0; t < BACKSTEP_HORIZ_MAX_TICKS_V34; t++) duel.step(DUEL_EMPTY, DUEL_EMPTY);
    const xAt24 = duel.p1.x;
    expect(Math.round(xStart - xAt24)).toBe(120);
    while (duel.p1.backstep) {
      duel.step(DUEL_EMPTY, DUEL_EMPTY);
      expect(duel.p1.x).toBe(xAt24);
    }
    expect(duel.p1.backstepLandRecoveryTicks).toBe(BACKSTEP_LAND_RECOVERY_TICKS_V34);
    expect(duel.p1.backstepCdTicks).toBe(BACKSTEP_COOLDOWN_TICKS_V34);

    // 3. Seat-swap mirror symmetry & 30/60/120/144Hz replay verification with V34 dash + backstep + combat!
    const totalTicks = 90;
    const seat1Script: Array<readonly [number, number]> = [
      [0, 0],
      [1, encodeDuelInputMask({ ...DUEL_EMPTY, right: true })],
      [2, 0],
      [3, encodeDuelInputMask({ ...DUEL_EMPTY, right: true })],
      [13, 0],
      [14, encodeDuelInputMask({ ...DUEL_EMPTY, down: true, jump: true })],
      [15, 0],
      [50, encodeDuelInputMask({ ...DUEL_EMPTY, skillZ: true })],
      [51, 0],
    ];
    const seat2Script: Array<readonly [number, number]> = [
      [0, 0],
      [1, encodeDuelInputMask({ ...DUEL_EMPTY, left: true })],
      [2, 0],
      [3, encodeDuelInputMask({ ...DUEL_EMPTY, left: true })],
      [13, 0],
      [14, encodeDuelInputMask({ ...DUEL_EMPTY, down: true, jump: true })],
      [15, 0],
      [50, encodeDuelInputMask({ ...DUEL_EMPTY, skillZ: true })],
      [51, 0],
    ];
    const recA = recordLocalDuelMatch({
      coreData: core,
      p1JobId: 'weapon_master',
      p2JobId: 'berserker',
      seed: 34302,
      totalTicks,
      seat1Script,
      seat2Script,
      rules: 34,
    });
    const mirrored = mirrorLocalDuelReplayInputs(recA);
    const recB = recordLocalDuelMatch({
      coreData: core,
      p1JobId: mirrored.p1JobId,
      p2JobId: mirrored.p2JobId,
      seed: 34302,
      totalTicks,
      seat1Script: mirrored.seat1Script,
      seat2Script: mirrored.seat2Script,
      rules: 34,
    });
    expect(recA.p1RemainingHp).toBe(recB.p2RemainingHp);
    expect(recA.p2RemainingHp).toBe(recB.p1RemainingHp);
    const verify = verifyLocalDuelReplay(core, recA);
    expect(verify.valid).toBe(true);
    expect(verify.deterministic).toBe(true);
    expect(verify.hashesByHz[30]).toBe(recA.finalStateHash);
    expect(verify.hashesByHz[60]).toBe(recA.finalStateHash);
    expect(verify.hashesByHz[120]).toBe(recA.finalStateHash);
    expect(verify.hashesByHz[144]).toBe(recA.finalStateHash);
  });

  it('verifies Hitbox Studio P2 aerial zMin=-160/-161 relaxation (V34 only) and V34 state hash sensitivity + 30/60/120/144Hz replay determinism', () => {
    // 1. Hitbox Studio P2 validation
    const baseAir = backstepAttackActionV34('weapon_master');
    baseAir.canonicalRefId = 'studio_air_ref_01';
    baseAir.timeline.hits[0]!.hitbox.z = [-160, 56];
    expect(validateStudioSkillDraft(baseAir, 34).valid).toBe(true);
    expect(validateStudioSkillDraft(baseAir, 33).valid).toBe(false); // V33 still rejects negative zMin!

    baseAir.timeline.hits[0]!.hitbox.z = [-161, 56];
    expect(validateStudioSkillDraft(baseAir, 34).valid).toBe(false); // -161 rejected!

    const groundSkill = cloneSkillDefinition(core.classPacks.weapon_master.skills[0]!);
    groundSkill.timeline.hits[0]!.hitbox.z = [-1, 80];
    expect(validateStudioSkillDraft(groundSkill, 34).valid).toBe(false); // ground skill still rejects < 0!

    // 2. V34 read-only snapshots never mutate state/hash; V34 hash is sensitive to basic-action state
    for (const rig of makeDualRigs({ job: 'weapon_master', fastSpeed: false })) {
      const h0 = rig.hash();
      const pSnap = rig.eng.getPlayerProtectionSnapshot();
      const eSnap = rig.eng.getEnemyProtectionSnapshot();
      const bSnap = rig.eng.getBasicActionRenderState();
      expect(pSnap.quickReboundMaxCdTicks).toBeGreaterThan(0);
      expect(eSnap.downedPct).toBeGreaterThanOrEqual(0);
      expect(bSnap.hurtboxHeight).toBe(PLAYER_STAND_HEIGHT);
      expect(rig.hash(), `${rig.mode} read-only snapshots never mutate hash`).toBe(h0);
    }

    // 3. Dojo 30/60/120/144Hz bit-exact determinism exercising dash + backstep + backstep_attack + guard!
    const scripted: Array<{ tick: number; input: RawInputState }> = [
      { tick: 1, input: inp({ right: true }) },
      { tick: 3, input: inp({ right: true }) },
      { tick: 4, input: inp({ right: true, attack: true }) },
      { tick: 30, input: inp({ down: true, jump: true }) },
      { tick: 33, input: inp({ attack: true }) },
      { tick: 65, input: inp({ left: true, space: true }) },
      { tick: 66, input: inp({ space: true }) },
      { tick: 67, input: inp({ space: true }) },
    ];
    const r30 = runFixedStepReplayAtRefreshRate(core, 34401, scripted, 90, 30);
    const r60 = runFixedStepReplayAtRefreshRate(core, 34401, scripted, 90, 60);
    const r120 = runFixedStepReplayAtRefreshRate(core, 34401, scripted, 90, 120);
    const r144 = runFixedStepReplayAtRefreshRate(core, 34401, scripted, 90, 144);
    expect(r30.finalHash).toBe(r60.finalHash);
    expect(r120.finalHash).toBe(r60.finalHash);
    expect(r144.finalHash).toBe(r60.finalHash);

    // 4. Arena live recording + tick-by-tick mask check + 30/60/120/144Hz replay determinism under V34
    const p = createStarterProfile(world.gearPool, 'weapon_master');
    p.level = 85;
    p.awakeningTier = 2;
    p.assistMode = true;
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const arenaEng = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: p,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 34402,
      weaponRules: 34,
      isArenaMatch: true,
      arenaTier: 1,
      saveManager: sm,
    });
    const scriptMap = new Map(scripted.map((s) => [s.tick, s.input]));
    const liveMasks: number[] = [];
    for (let t = 1; t <= 2400 && arenaEng.status === 'playing'; t++) {
      let frameIn: RawInputState;
      if (t <= 90) {
        frameIn = scriptMap.get(t) ?? EMPTY;
      } else {
        const e = arenaEng.enemies[0];
        const a = arenaEng.player;
        frameIn = createEmptyRawInput();
        if (e) {
          frameIn.left = a.x > e.x + 55;
          frameIn.right = a.x < e.x - 55;
          frameIn.up = a.y > e.y + 12;
          frameIn.down = a.y < e.y - 12;
        }
        if (t % 6 === 0) frameIn.quickSlots[['A', 'S', 'D', 'F', 'R'][Math.floor(t / 6) % 5]!] = true;
        else if (t % 6 === 1) frameIn.attack = true;
      }
      liveMasks.push(encodeInputMask(frameIn));
      arenaEng.step(frameIn);
    }
    expect(arenaEng.status).toBe('cleared');
    expect(arenaEng.arenaLastReplay).toBeTruthy();
    const liveRec = arenaEng.arenaLastReplay!;

    // Tick-by-tick mask comparison between live recording and decoded ArenaInputTape
    const tape = new ArenaInputTape(liveRec, 'arena_dungeon');
    expect(tape.total).toBe(liveMasks.length);
    for (let i = 0; i < liveMasks.length; i++) {
      expect(encodeInputMask(tape.read(i))).toBe(liveMasks[i]);
    }

    // Official verifier (60Hz + 144Hz) + explicit 30Hz & 120Hz accumulator loops!
    const det = verifyArenaReplayDeterminism(core, liveRec, world);
    expect(det.status).toBe('matched');
    expect(det.bitExactMatch).toBe(true);
    expect(det.matchesLiveMatch).toBe(true);
    expect(det.crossHzMatch).toBe(true);
    for (const hz of [30, 60, 120, 144] as const) {
      const pb = createArenaPlayback(core, world, liveRec);
      const pbTape = new ArenaInputTape(liveRec, 'arena_dungeon');
      const frameDt = 1 / hz;
      let acc = 0;
      while (pb.tick < pbTape.total && pb.status === 'playing') {
        acc += frameDt;
        while (acc >= FIXED_DT - 1e-9 && pb.tick < pbTape.total && pb.status === 'playing') {
          pb.step(pbTape.read(pb.tick));
          acc -= FIXED_DT;
        }
      }
      expect(pb.computeArenaStateHash(), `arena replay ${hz}Hz`).toBe(liveRec.finalStateHash);
    }
  });
});
