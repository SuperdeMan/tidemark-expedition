import { describe, expect, it } from 'vitest';
import {
  BASE_JUMP_VZ,
  CURRENT_WEAPON_RULES,
  CommandInputParser,
  CombatSimulation,
  DungeonRunEngine,
  LEAP_BUFF_TICKS_V35,
  LEAP_COOLDOWN_TICKS_V35,
  LEAP_JUMP_VZ_MULT_V35,
  MONK_DUCKING_VX_V35,
  MONK_DUCK_HEIGHT_V35,
  MONK_STANCE_DURATION_TICKS_V35,
  MONK_SWAYING_VX_V35,
  MONK_SWAY_EVADE_TICKS_V35,
  PLAYER_STAND_HEIGHT,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  normalizeLockedManualSkills,
  normalizePlayOptions,
  runFixedStepReplayAtRefreshRate,
  type ClassId,
  type CombatEvent,
  type RawInputState,
  type WeaponRules,
} from '@core/index';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function inp(overrides: Partial<RawInputState> & { slot?: string } = {}): RawInputState {
  const r = createEmptyRawInput();
  const { slot, quickSlots, ...rest } = overrides;
  Object.assign(r, rest);
  if (quickSlots) Object.assign(r.quickSlots, quickSlots);
  if (slot) r.quickSlots[slot] = true;
  return r;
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
  target?: 'goblin' | 'boss';
  seed?: number;
}): DualRig[] {
  const rules = opts.rules ?? CURRENT_WEAPON_RULES;
  const seed = opts.seed ?? 35101;

  // 1. Dojo rig
  const sim = new CombatSimulation(core, seed, rules);
  sim.switchClass(opts.job);
  sim.spawnTarget(opts.target === 'boss' ? 'dojo_void_ferman' : 'dojo_goblin_light');
  sim.aiAttackEnabled = false;
  sim.enabledAccessories.clear();
  sim.talismanEnabled = false;
  sim.resetDojo();
  sim.player.x = 460;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.enemy.x = 530;
  sim.enemy.y = 390;
  sim.enemy.facing = -1;
  sim.enemy.hp = 500_000_000;
  sim.enemy.maxHp = 500_000_000;

  // 2. Dungeon rig
  const profile = createStarterProfile(world.gearPool, opts.job);
  profile.level = 85;
  profile.awakeningTier = 2;
  profile.materials.colorlessCubes = 999;
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed,
    weaponRules: rules,
  });
  run.player.x = 460;
  run.player.y = 390;
  run.player.facing = 1;
  run.player.mp = run.player.maxMp;
  const baseEnemy = run.enemies[0]!;
  run.enemies = [baseEnemy];
  if (opts.target === 'boss') {
    baseEnemy.def = {
      ...baseEnemy.def,
      tier: 'boss',
      anchored: true,
      weight: 1.4,
      hurtboxHalfW: 48,
      hurtboxHalfY: 28,
      hurtboxHeight: 130,
    };
  } else {
    baseEnemy.def = {
      ...baseEnemy.def,
      tier: 'normal',
      anchored: false,
      weight: 1.0,
      hurtboxHalfW: 24,
      hurtboxHalfY: 18,
      hurtboxHeight: 90,
    };
  }
  baseEnemy.x = 530;
  baseEnemy.y = 390;
  baseEnemy.z = 0;
  baseEnemy.facing = -1;
  baseEnemy.hp = 500_000_000;
  baseEnemy.maxHp = 500_000_000;
  baseEnemy.toughness.max = 1000;
  baseEnemy.toughness.current = 1000;
  baseEnemy.toughness.phase = 'active';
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

/** Input sequence for ↑↑+Space (Universal Leap). */
function triggerLeap(rig: DualRig): CombatEvent[] {
  rig.step(inp({ up: true }));
  rig.step(EMPTY);
  rig.step(inp({ up: true }));
  rig.step(EMPTY);
  return rig.step(inp({ space: true }));
}

describe('V35 Wave B1 · Universal Leap (↑↑+Space)', () => {
  it('activates on ground across classes with 1200t buff, 2400t CD, 0 MP, event emission, and 1.45x jump vz (783)', () => {
    const expectedLeapVz = Math.round(BASE_JUMP_VZ * LEAP_JUMP_VZ_MULT_V35);
    expect(expectedLeapVz).toBe(783);

    for (const job of ['weapon_master', 'berserker', 'monk'] as const) {
      for (const rig of makeDualRigs({ job, rules: 35 })) {
        const mpBefore = rig.player.mp;
        const hashBefore = rig.hash();
        const evs = triggerLeap(rig);
        const snap = rig.eng.getV35ClassMechanicSnapshot();

        expect(snap.leapRemainingTicks, `${job}:${rig.mode}`).toBe(LEAP_BUFF_TICKS_V35);
        expect(snap.leapCooldownTicks, `${job}:${rig.mode}`).toBe(LEAP_COOLDOWN_TICKS_V35);
        expect(rig.player.mp, `${job}:${rig.mode}`).toBeGreaterThanOrEqual(mpBefore);
        expect(rig.hash(), `${job}:${rig.mode}`).not.toBe(hashBefore);
        expect(
          evs.some((e) => e.type === 'skill_cast' && e.skillId === 'universal_leap' && e.vfxType === 'leap_and_toy_aura'),
          `${job}:${rig.mode} emits leap skill_cast`,
        ).toBe(true);

        // Active jump C uses boosted 783 vz and clears a much higher apex (>200px vs normal ~105px)
        rig.step(EMPTY);
        rig.step(inp({ jump: true }));
        expect(rig.player.state, `${job}:${rig.mode}`).toBe('jump');
        expect(rig.player.vz, `${job}:${rig.mode}`).toBe(expectedLeapVz);
        let peakZ = rig.player.z;
        for (let i = 0; i < 90; i++) {
          rig.step(EMPTY);
          if (rig.player.z > peakZ) peakZ = rig.player.z;
          if (rig.player.z === 0 && rig.player.state === 'idle') break;
        }
        expect(peakZ, `${job}:${rig.mode} leap apex`).toBeGreaterThan(200);

        // Backstep ↓+C must NOT be distorted by Leap (stays at exact 270 vz!)
        rig.step(inp({ down: true, jump: true }));
        expect(rig.player.backstep, `${job}:${rig.mode}`).toBeDefined();
        expect(rig.player.vz, `${job}:${rig.mode} backstep vz`).toBe(270);
      }
    }
  });

  it('amplifies aerial dive_slam (air_z) damage via higher startZ and respects 1200t expiry & 2400t CD boundary', () => {
    const measureAirZDamage = (useLeap: boolean): { peakStartZ: number; dmg: number } => {
      const sim = new CombatSimulation(core, 35110, 35);
      sim.switchClass('weapon_master');
      sim.spawnTarget('dojo_goblin_light');
      sim.aiAttackEnabled = false;
      sim.enabledAccessories.clear();
      sim.talismanEnabled = false;
      sim.resetDojo();
      sim.player.x = 460;
      sim.player.y = 390;
      sim.player.facing = 1;
      sim.enemy.x = 510;
      sim.enemy.y = 390;
      sim.enemy.hp = 500_000_000;
      sim.enemy.maxHp = 500_000_000;
      const rig: DualRig = {
        mode: 'dojo',
        eng: sim,
        player: sim.player,
        enemy: sim.enemy,
        step: (i) => sim.step(i),
        hash: () => sim.computeStateHash(),
      };
      if (useLeap) {
        triggerLeap(rig);
        sim.step(EMPTY);
      }
      sim.step(inp({ jump: true }));
      // Wait until near apex
      let prevZ = sim.player.z;
      for (let i = 0; i < 40; i++) {
        sim.step(EMPTY);
        if (sim.player.z <= prevZ) break;
        prevZ = sim.player.z;
      }
      const peakStartZ = sim.player.z;
      sim.step(inp({ skillZ: true }));
      for (let i = 0; i < 45; i++) sim.step(EMPTY);
      return { peakStartZ, dmg: sim.enemy.maxHp - sim.enemy.hp };
    };

    const normal = measureAirZDamage(false);
    const leaped = measureAirZDamage(true);
    expect(leaped.peakStartZ).toBeGreaterThan(normal.peakStartZ + 80);
    expect(leaped.dmg).toBeGreaterThan(normal.dmg);

    // Expiry & CD boundary on Dojo
    const [dojo] = makeDualRigs({ job: 'weapon_master', rules: 35 });
    triggerLeap(dojo);
    expect(dojo.eng.getV35ClassMechanicSnapshot().leapRemainingTicks).toBe(1200);
    expect(dojo.eng.getV35ClassMechanicSnapshot().leapCooldownTicks).toBe(2400);

    for (let i = 0; i < 1200; i++) dojo.step(EMPTY);
    expect(dojo.eng.getV35ClassMechanicSnapshot().leapRemainingTicks).toBe(0);
    expect(dojo.eng.getV35ClassMechanicSnapshot().leapCooldownTicks).toBe(1200);
    // Jump after buff expires uses normal BASE_JUMP_VZ (540)
    dojo.step(inp({ jump: true }));
    expect(dojo.player.vz).toBe(BASE_JUMP_VZ);
    for (let i = 0; i < 45; i++) dojo.step(EMPTY);

    // Advance until cooldown is 5 ticks away, then try ↑↑+Space early (blocked!)
    while (dojo.eng.getV35ClassMechanicSnapshot().leapCooldownTicks > 6) {
      dojo.step(EMPTY);
    }
    triggerLeap(dojo);
    expect(dojo.eng.getV35ClassMechanicSnapshot().leapRemainingTicks).toBe(0);
    expect(dojo.eng.getV35ClassMechanicSnapshot().leapCooldownTicks).toBeGreaterThan(0);

    // Wait remaining cooldown ticks -> now ↑↑+Space re-activates!
    while (dojo.eng.getV35ClassMechanicSnapshot().leapCooldownTicks > 0) {
      dojo.step(EMPTY);
    }
    triggerLeap(dojo);
    expect(dojo.eng.getV35ClassMechanicSnapshot().leapRemainingTicks).toBe(LEAP_BUFF_TICKS_V35);
    expect(dojo.eng.getV35ClassMechanicSnapshot().leapCooldownTicks).toBe(LEAP_COOLDOWN_TICKS_V35);
  });

  it('respects rules=34 gate, airborne/puzzle suppression, 5-token 2nd awakening priority, and cross-room Dungeon persistence', () => {
    // rules=34 must NOT activate Leap
    for (const rig of makeDualRigs({ job: 'weapon_master', rules: 34 })) {
      const evs = triggerLeap(rig);
      expect(rig.eng.getV35ClassMechanicSnapshot().leapRemainingTicks).toBe(0);
      expect(evs.some((e) => e.skillId === 'universal_leap')).toBe(false);
    }

    // Parser checks: airborne & puzzle suppress Leap; ↓↓↑↑+Space (5 tokens) beats 3-token Leap!
    const parser = new CommandInputParser();
    const monkSkills = core.classPacks.monk.skills;
    const feed = (tick: number, raw: RawInputState, opts: { airborne: boolean; puzzle?: boolean }) =>
      parser.step(tick, raw, 1, monkSkills, undefined, true, { v34: true, v35: true, ...opts });

    // Airborne suppression
    feed(1, inp({ up: true }), { airborne: true });
    feed(2, EMPTY, { airborne: true });
    feed(3, inp({ up: true }), { airborne: true });
    feed(4, EMPTY, { airborne: true });
    expect(feed(5, inp({ space: true }), { airborne: true }).type).not.toBe('leap');

    // Puzzle suppression
    parser.reset();
    feed(1, inp({ up: true }), { airborne: false, puzzle: true });
    feed(2, EMPTY, { airborne: false, puzzle: true });
    feed(3, inp({ up: true }), { airborne: false, puzzle: true });
    feed(4, EMPTY, { airborne: false, puzzle: true });
    expect(feed(5, inp({ space: true }), { airborne: false, puzzle: true }).type).not.toBe('leap');

    // 5-token Space command (↓↓↑↑+Space) strictly wins over 3-token Leap (↑↑+Space)!
    const space5Skills = [
      ...monkSkills,
      {
        ...monkSkills[0]!,
        id: 'test_5token_space_awk',
        name: '测试五键觉',
        slotKey: 'T' as const,
        command: ['Down' as const, 'Down' as const, 'Up' as const, 'Up' as const, 'Space' as const],
      },
    ];
    parser.reset();
    const feed5 = (tick: number, raw: RawInputState) =>
      parser.step(tick, raw, 1, space5Skills, undefined, true, { v34: true, v35: true, airborne: false });
    feed5(1, inp({ down: true }));
    feed5(2, EMPTY);
    feed5(3, inp({ down: true }));
    feed5(4, EMPTY);
    feed5(5, inp({ up: true }));
    feed5(6, EMPTY);
    feed5(7, inp({ up: true }));
    feed5(8, EMPTY);
    const awkIntent = feed5(9, inp({ space: true }));
    expect(awkIntent.type).toBe('skill_command');
    expect(awkIntent.skill?.id).toBe('test_5token_space_awk');

    // Live Dungeon room transition preserves Leap buff & cooldown; revive coin clears them
    const [, dungeonRig] = makeDualRigs({ job: 'weapon_master', rules: 35 });
    const run = dungeonRig.eng as DungeonRunEngine;
    triggerLeap(dungeonRig);
    for (let i = 0; i < 10; i++) dungeonRig.step(EMPTY);
    const beforeRoom = run.getV35ClassMechanicSnapshot();
    expect(beforeRoom.leapRemainingTicks).toBe(1190);
    expect(beforeRoom.leapCooldownTicks).toBe(2390);

    const nextRoomCoord = run.dungeon.rooms.find((r) => r.coord !== run.currentRoomCoord)?.coord ?? run.currentRoomCoord;
    run.enterRoom(nextRoomCoord, 'west', false);
    const afterRoom = run.getV35ClassMechanicSnapshot();
    expect(afterRoom.leapRemainingTicks).toBe(1190);
    expect(afterRoom.leapCooldownTicks).toBe(2390);

    // Revive resets Leap cleanly
    run.status = 'player_dead';
    run.revivesRemaining = 2;
    expect(run.useReviveCoin()).toBe(true);
    const afterRevive = run.getV35ClassMechanicSnapshot();
    expect(afterRevive.leapRemainingTicks).toBe(0);
    expect(afterRevive.leapCooldownTicks).toBe(0);
  });
});

describe('V35 Wave B1 · Single-Skill Manual Command Lock (lockedManualSkills)', () => {
  it('normalizes legacy/dirty lockedManualSkills via persistence helpers and blocks only manual commands under rules>=35', () => {
    expect(normalizeLockedManualSkills(undefined)).toEqual([]);
    expect(normalizeLockedManualSkills(['  wm_wave_wheel ', '', 'wm_wave_wheel', 42 as unknown as string, 'wm_overdrive'])).toEqual([
      'wm_wave_wheel',
      'wm_overdrive',
    ]);
    expect(normalizePlayOptions(undefined).lockedManualSkills).toBeUndefined();
    expect(normalizePlayOptions({ lockedManualSkills: [' mk_smasher ', 'mk_smasher'] }).lockedManualSkills).toEqual([
      'mk_smasher',
    ]);

    // Weapon Master: wm_wave_wheel is slot S with command [Down, Forward, Z]
    for (const rig of makeDualRigs({ job: 'weapon_master', rules: 35 })) {
      rig.eng.setLockedManualSkills([' wm_wave_wheel ', 'wm_wave_wheel']);
      expect(rig.eng.getLockedManualSkills()).toEqual(['wm_wave_wheel']);

      // Manual ↓→+Z must NOT cast wm_wave_wheel (falls through to Z launcher wm_upper_slash)
      rig.step(inp({ down: true }));
      rig.step(EMPTY);
      rig.step(inp({ right: true }));
      rig.step(EMPTY);
      const manualEvs = rig.step(inp({ skillZ: true }));
      expect(manualEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_wave_wheel'), rig.mode).toBe(false);
      expect(manualEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_upper_slash'), rig.mode).toBe(true);

      // Wait for Z launcher to finish, then cast wm_wave_wheel via bound quickslot S -> MUST succeed!
      for (let i = 0; i < 40; i++) rig.step(EMPTY);
      const slotEvs = rig.step(inp({ slot: 'S' }));
      expect(slotEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_wave_wheel'), rig.mode).toBe(true);

      // Wait for full wm_wave_wheel cooldown (6.5s = 390t+ depending on weapon physCdPct) & unlock -> manual ↓→+Z works again!
      for (let i = 0; i < 460; i++) rig.step(EMPTY);
      rig.player.facing = 1;
      rig.eng.setLockedManualSkills([]);
      rig.step(inp({ down: true }));
      rig.step(EMPTY);
      rig.step(inp({ right: true }));
      rig.step(EMPTY);
      const unlockedEvs = rig.step(inp({ skillZ: true }));
      expect(unlockedEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_wave_wheel'), rig.mode).toBe(true);
    }

    // Locking 'universal_leap' suppresses Leap on ↑↑+Space and falls through to Monk's G buff (mk_shadow_clone)
    const [monkDojo] = makeDualRigs({ job: 'monk', rules: 35 });
    monkDojo.eng.setLockedManualSkills(['universal_leap']);
    const fallthroughEvs = triggerLeap(monkDojo);
    expect(monkDojo.eng.getV35ClassMechanicSnapshot().leapRemainingTicks).toBe(0);
    expect(fallthroughEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'mk_shadow_clone')).toBe(true);

    // rules=34 ignores lockedManualSkills completely (zero legacy drift)
    const [wmV34] = makeDualRigs({ job: 'weapon_master', rules: 34 });
    wmV34.eng.setLockedManualSkills(['wm_wave_wheel']);
    wmV34.step(inp({ down: true }));
    wmV34.step(EMPTY);
    wmV34.step(inp({ right: true }));
    wmV34.step(EMPTY);
    const v34Evs = wmV34.step(inp({ skillZ: true }));
    expect(v34Evs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_wave_wheel')).toBe(true);
  });
});

describe('V35 Wave B1 · Monk Independent Ducking & Swaying Stance', () => {
  it('strictly gates Ducking/Swaying to monk under rules>=35 and preserves non-Monk / V34 Guard', () => {
    // Non-Monk under rules=35 pressing Back+Space still guards
    for (const rig of makeDualRigs({ job: 'weapon_master', rules: 35 })) {
      rig.step(inp({ left: true, space: true }));
      expect(rig.player.state, rig.mode).toBe('guard');
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStance, rig.mode).toBe('none');
    }

    // Monk under rules=34 pressing Back+Space still guards
    for (const rig of makeDualRigs({ job: 'monk', rules: 34 })) {
      rig.step(inp({ left: true, space: true }));
      expect(rig.player.state, rig.mode).toBe('guard');
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStance, rig.mode).toBe('none');
    }
  });

  it('executes Ducking (Forward+Space) & Swaying (Back+Space) physics, 18t duration, C cancel, and height restoration', () => {
    for (const rig of makeDualRigs({ job: 'monk', rules: 35 })) {
      const startX = rig.player.x;
      const hashBefore = rig.hash();

      // Forward+Space -> Ducking
      const duckEvs = rig.step(inp({ right: true, space: true }));
      const snapDuck = rig.eng.getV35ClassMechanicSnapshot();
      expect(snapDuck.monkStance, rig.mode).toBe('ducking');
      expect(snapDuck.monkStanceTicks, rig.mode).toBe(MONK_STANCE_DURATION_TICKS_V35);
      expect(rig.player.vx, rig.mode).toBe(MONK_DUCKING_VX_V35);
      expect(rig.player.height, rig.mode).toBe(MONK_DUCK_HEIGHT_V35);
      expect(rig.hash(), rig.mode).not.toBe(hashBefore);
      expect(
        duckEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'monk_stance_ducking' && e.vfxType === 'monk_duck_sway_trail'),
        rig.mode,
      ).toBe(true);

      // Advance full 18 ticks -> glides forward then exits cleanly to idle & height=96
      for (let i = 0; i < MONK_STANCE_DURATION_TICKS_V35; i++) {
        rig.step(EMPTY);
      }
      expect(rig.player.x, rig.mode).toBeGreaterThan(startX + 100);
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStance, rig.mode).toBe('none');
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStanceTicks, rig.mode).toBe(0);
      expect(rig.player.state, rig.mode).toBe('idle');
      expect(rig.player.height, rig.mode).toBe(PLAYER_STAND_HEIGHT);

      // Back+Space -> Swaying (keeps tick-start facing === 1, moves backward!)
      const swayStartX = rig.player.x;
      const swayEvs = rig.step(inp({ left: true, space: true }));
      expect(rig.player.facing, rig.mode).toBe(1);
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStance, rig.mode).toBe('swaying');
      expect(rig.player.vx, rig.mode).toBe(-MONK_SWAYING_VX_V35);
      expect(rig.player.height, rig.mode).toBe(MONK_DUCK_HEIGHT_V35);
      expect(
        swayEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'monk_stance_swaying' && e.vfxType === 'monk_duck_sway_trail'),
        rig.mode,
      ).toBe(true);

      rig.step(EMPTY);
      rig.step(EMPTY);
      expect(rig.player.x, rig.mode).toBeLessThan(swayStartX);

      // C immediately cancels stance back to idle & restores height=96
      rig.step(inp({ jump: true }));
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStance, rig.mode).toBe('none');
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStanceTicks, rig.mode).toBe(0);
      expect(rig.player.state, rig.mode).toBe('idle');
      expect(rig.player.height, rig.mode).toBe(PLAYER_STAND_HEIGHT);
    }
  });

  it('supports all 4 branches (X straight, Z upper launch, A body blow stun, S chopper SA+OTG) without mutating 14-slot monk skills', () => {
    const originalSkillsSnapshot = JSON.stringify(core.classPacks.monk.skills);

    for (const rig of makeDualRigs({ job: 'monk', rules: 35, seed: 35202 })) {
      // Neutral A still casts mk_ducking_straight!
      const neutralA = rig.step(inp({ slot: 'A' }));
      expect(neutralA.some((e) => e.type === 'skill_cast' && e.skillId === 'mk_ducking_straight'), rig.mode).toBe(true);
      // Wait for mk_ducking_straight to finish (A stays on cooldown while we test stance A!)
      for (let i = 0; i < 32; i++) rig.step(EMPTY);
      expect((rig.player.cooldowns['mk_ducking_straight'] ?? 0) > 0, rig.mode).toBe(true);

      // 1. X -> monk_stance_straight
      rig.player.x = 460;
      rig.player.y = 390;
      rig.player.facing = 1;
      rig.enemy.x = 590;
      rig.enemy.y = 390;
      rig.enemy.z = 0;
      rig.enemy.vx = 0;
      rig.enemy.vy = 0;
      rig.enemy.vz = 0;
      rig.enemy.state = 'idle';
      rig.step(inp({ right: true, space: true }));
      const evX = rig.step(inp({ attack: true }));
      expect(evX.some((e) => e.type === 'skill_cast' && e.skillId === 'monk_stance_straight'), rig.mode).toBe(true);
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStance, rig.mode).toBe('none');
      expect(rig.player.height, rig.mode).toBe(PLAYER_STAND_HEIGHT);
      const hpBeforeX = rig.enemy.hp;
      for (let i = 0; i < 24; i++) rig.step(EMPTY);
      expect(rig.enemy.hp, `${rig.mode} straight hits`).toBeLessThan(hpBeforeX);

      // 2. Z -> monk_stance_upper (launches enemy airborne!)
      rig.player.x = 460;
      rig.player.y = 390;
      rig.player.facing = 1;
      rig.enemy.x = 530;
      rig.enemy.y = 390;
      rig.enemy.z = 0;
      rig.enemy.vx = 0;
      rig.enemy.vy = 0;
      rig.enemy.vz = 0;
      rig.enemy.invulnTicks = 0;
      rig.enemy.floatingImmunityTicks = 0;
      rig.enemy.state = 'idle';
      rig.step(inp({ right: true, space: true }));
      const evZ = rig.step(inp({ skillZ: true }));
      expect(evZ.some((e) => e.type === 'skill_cast' && e.skillId === 'monk_stance_upper'), rig.mode).toBe(true);
      let peakEnemyZ = 0;
      for (let i = 0; i < 30; i++) {
        rig.step(EMPTY);
        if (rig.enemy.z > peakEnemyZ) peakEnemyZ = rig.enemy.z;
      }
      expect(peakEnemyZ, `${rig.mode} upper launches`).toBeGreaterThan(20);

      // 3. A -> monk_stance_body_blow (works independently of mk_ducking_straight CD & inflicts stun!)
      rig.player.x = 460;
      rig.player.y = 390;
      rig.player.facing = 1;
      rig.enemy.x = 525;
      rig.enemy.y = 390;
      rig.enemy.z = 0;
      rig.enemy.vx = 0;
      rig.enemy.vy = 0;
      rig.enemy.vz = 0;
      rig.enemy.invulnTicks = 0;
      rig.enemy.state = 'idle';
      rig.enemy.statuses = [];
      rig.player.cooldowns['mk_ducking_straight'] = 120;
      rig.step(inp({ right: true, space: true }));
      const evA = rig.step(inp({ slot: 'A' }));
      expect(evA.some((e) => e.type === 'skill_cast' && e.skillId === 'monk_stance_body_blow'), rig.mode).toBe(true);
      let stunned = false;
      for (let i = 0; i < 24; i++) {
        rig.step(EMPTY);
        if (rig.enemy.statuses.some((s) => s.type === 'stun' && s.remainingTicks > 0)) stunned = true;
      }
      expect(stunned, `${rig.mode} body_blow stuns`).toBe(true);

      // 4. S -> monk_stance_chopper (Super Armor + OTG hits downed enemy!)
      rig.player.x = 460;
      rig.player.y = 390;
      rig.player.facing = 1;
      rig.enemy.x = 540;
      rig.enemy.y = 390;
      rig.enemy.z = 0;
      rig.enemy.vx = 0;
      rig.enemy.vy = 0;
      rig.enemy.vz = 0;
      rig.enemy.invulnTicks = 0;
      rig.enemy.state = 'downed';
      rig.enemy.downedTicks = 4;
      rig.enemy.statuses = [];
      rig.step(inp({ right: true, space: true }));
      const evS = rig.step(inp({ slot: 'S' }));
      expect(evS.some((e) => e.type === 'skill_cast' && e.skillId === 'monk_stance_chopper'), rig.mode).toBe(true);
      expect(rig.player.activeSkill?.timeline.superArmorTicks, `${rig.mode} chopper SA`).toEqual([2, 14]);
      const hpBeforeS = rig.enemy.hp;
      for (let i = 0; i < 28; i++) rig.step(EMPTY);
      expect(rig.enemy.hp, `${rig.mode} chopper OTG hits downed`).toBeLessThan(hpBeforeS);
    }

    expect(JSON.stringify(core.classPacks.monk.skills)).toBe(originalSkillsSnapshot);
  });

  it('allows hit-confirmed cancel from Monk basic X & skills into Ducking/Swaying and evades non-grab hits on Swaying ticks 0..3 only', () => {
    // 1. Hit-confirmed cancel from standing X and mk_ducking_straight into Ducking/Swaying
    for (const rig of makeDualRigs({ job: 'monk', rules: 35 })) {
      rig.player.x = 460;
      rig.enemy.x = 525;
      rig.step(inp({ attack: true }));
      let hitConfirmed = false;
      for (let i = 0; i < 12; i++) {
        rig.step(EMPTY);
        if (rig.player.hasHitCurrentAction) {
          hitConfirmed = true;
          break;
        }
      }
      expect(hitConfirmed, `${rig.mode} X hit`).toBe(true);
      // Cancel immediately (even if still in hitstop!) into Ducking
      rig.step(inp({ right: true, space: true }));
      for (let i = 0; i < 14 && rig.eng.getV35ClassMechanicSnapshot().monkStance === 'none'; i++) {
        rig.step(EMPTY);
      }
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStance, `${rig.mode} X -> ducking`).toBe('ducking');

      // Exit stance via C, cast A (mk_ducking_straight), hit confirm, cancel into Swaying
      rig.step(inp({ jump: true }));
      rig.player.x = 450;
      rig.enemy.x = 530;
      rig.step(inp({ slot: 'A' }));
      let aHit = false;
      for (let i = 0; i < 15; i++) {
        rig.step(EMPTY);
        if (rig.player.hasHitCurrentAction) {
          aHit = true;
          break;
        }
      }
      expect(aHit, `${rig.mode} A hit`).toBe(true);
      rig.step(inp({ left: true, space: true }));
      for (let i = 0; i < 14 && rig.eng.getV35ClassMechanicSnapshot().monkStance === 'none'; i++) {
        rig.step(EMPTY);
      }
      expect(rig.eng.getV35ClassMechanicSnapshot().monkStance, `${rig.mode} A -> swaying`).toBe('swaying');
    }

    // 2. Swaying first-4-tick graze-evade window vs tick 5 vulnerable & grab non-evadable (Dojo + Dungeon)
    // Helper to trigger enemy direct non-grab hit at a specific elapsed tick inside Swaying
    const testSwayEvadeAtElapsed = (elapsedTicks: number, isGrab: boolean): { dmg: number; evadedLabel: boolean } => {
      const sim = new CombatSimulation(core, 35301, 35);
      sim.switchClass('monk');
      sim.spawnTarget('dojo_goblin_light');
      sim.aiAttackEnabled = false;
      sim.resetDojo();
      sim.player.x = 460;
      sim.player.y = 390;
      sim.player.facing = 1;
      sim.enemy.x = 530;
      sim.enemy.y = 390;
      sim.step(inp({ left: true, space: true })); // entry tick: elapsed === 0
      for (let i = 0; i < elapsedTicks; i++) sim.step(EMPTY);
      const hpBefore = sim.player.hp;
      (sim as unknown as { applyEnemyHitToPlayer(d: number, k: boolean, l: string, g?: boolean): void }).applyEnemyHitToPlayer(
        4000,
        false,
        '测试横斩',
        isGrab,
      );
      const evadedLabel = sim.floatingNumbers.some((f) => f.label === '摆动闪避!');
      return { dmg: hpBefore - sim.player.hp, evadedLabel };
    };

    for (let t = 0; t < MONK_SWAY_EVADE_TICKS_V35; t++) {
      const res = testSwayEvadeAtElapsed(t, false);
      expect(res.dmg, `Dojo sway evade tick ${t}`).toBe(0);
      expect(res.evadedLabel, `Dojo sway evade label tick ${t}`).toBe(true);
    }
    const tick4Res = testSwayEvadeAtElapsed(MONK_SWAY_EVADE_TICKS_V35, false);
    expect(tick4Res.dmg, 'Dojo sway vulnerable on tick 5 (elapsed=4)').toBeGreaterThan(0);
    expect(tick4Res.evadedLabel).toBe(false);

    const grabRes = testSwayEvadeAtElapsed(1, true);
    expect(grabRes.dmg, 'Dojo sway does NOT evade grabs').toBeGreaterThan(0);

    // Same Swaying graze-evade verification in DungeonRunEngine
    const [, dRig] = makeDualRigs({ job: 'monk', rules: 35, seed: 35302 });
    const run = dRig.eng as DungeonRunEngine;
    const enemy = run.enemies[0]!;
    enemy.atkPower = 4000;
    run.step(inp({ left: true, space: true }));
    run.step(EMPTY); // elapsed = 1 (< 4)
    const hpEvadeBefore = run.player.hp;
    (run as unknown as { damagePlayerFromEnemy(e: typeof enemy, g?: unknown, isGrab?: boolean): void }).damagePlayerFromEnemy(
      enemy,
      undefined,
      false,
    );
    expect(run.player.hp).toBe(hpEvadeBefore);
    expect(run.floatingNumbers.some((f) => f.label === '摆动闪避!')).toBe(true);

    // Advance 3 more ticks -> elapsed = 4 (vulnerable!)
    run.step(EMPTY);
    run.step(EMPTY);
    run.step(EMPTY);
    const hpVulnBefore = run.player.hp;
    (run as unknown as { damagePlayerFromEnemy(e: typeof enemy, g?: unknown, isGrab?: boolean): void }).damagePlayerFromEnemy(
      enemy,
      undefined,
      false,
    );
    expect(run.player.hp).toBeLessThan(hpVulnBefore);
  });

  it('maintains read-only snapshot purity and bit-exact 30/60/120/144Hz determinism under V35 Leap + Monk Stance', () => {
    const [dojo] = makeDualRigs({ job: 'monk', rules: 35 });
    const h1 = dojo.hash();
    const s1 = dojo.eng.getV35ClassMechanicSnapshot();
    const h2 = dojo.hash();
    expect(h1).toBe(h2);
    expect(s1).toMatchObject({
      leapRemainingTicks: 0,
      leapCooldownTicks: 0,
      monkStance: 'none',
      monkStanceTicks: 0,
    });

    const script: Array<{ tick: number; input: RawInputState }> = [
      { tick: 2, input: inp({ up: true }) },
      { tick: 4, input: inp({ up: true }) },
      { tick: 6, input: inp({ space: true }) }, // Leap!
      { tick: 10, input: inp({ jump: true }) }, // Boosted Jump
      { tick: 20, input: inp({ skillZ: true }) }, // Air Z
      { tick: 70, input: inp({ right: true, space: true }) }, // Ducking (on WM: no-op; tests determinism)
      { tick: 75, input: inp({ attack: true }) },
    ];
    const r30 = runFixedStepReplayAtRefreshRate(core, 35999, script, 120, 30);
    const r60 = runFixedStepReplayAtRefreshRate(core, 35999, script, 120, 60);
    const r120 = runFixedStepReplayAtRefreshRate(core, 35999, script, 120, 120);
    const r144 = runFixedStepReplayAtRefreshRate(core, 35999, script, 120, 144);
    expect(r30).toEqual(r60);
    expect(r120).toEqual(r60);
    expect(r144).toEqual(r60);
  });

  it('Issue 2 (#144): records player downedBounceTick ONLY on real OTG hit while downed (ages 0..7, resets on room/reset/revive, zero drift at rules=34)', () => {
    // 1. Dojo (CombatSimulation) V35
    const dojo = new CombatSimulation(core, 35412, 35);
    dojo.switchClass('weapon_master');
    dojo.spawnTarget('dojo_void_ferman');
    dojo.aiAttackEnabled = false;
    dojo.player.x = 460;
    dojo.player.y = 390;
    dojo.enemy.x = 520;
    dojo.enemy.y = 390;

    // Normal knockdown -> lands in downed -> downedBounceAgeTicks MUST stay 999 (no false micro-bounce)
    dojo.player.state = 'downed';
    dojo.player.downedTicks = 2;
    dojo.player.z = 0;
    dojo.player.invulnTicks = 0;
    expect(dojo.getBasicActionRenderState().downedBounceAgeTicks).toBe(999);

    // Real enemy ground OTG hit (zMax <= 20, e.g. ferman_shockwave / low_sweep) -> stays downed, downedBounceAgeTicks === 0
    (dojo as unknown as {
      applyEnemyHitToPlayer(dmg: number, knocksDown: boolean, label: string, isGrab?: boolean, isGroundOtg?: boolean): void;
    }).applyEnemyHitToPlayer(1200, true, '虚空震地波', false, true);
    expect(dojo.player.state).toBe('downed');
    expect(dojo.getBasicActionRenderState().downedBounceAgeTicks).toBe(0);

    // Stepping 1..7 ticks increments downedBounceAgeTicks cleanly (1..7)
    for (let age = 1; age <= 7; age++) {
      dojo.step(EMPTY);
      expect(dojo.getBasicActionRenderState().downedBounceAgeTicks).toBe(age);
    }

    // High launcher (isGroundOtg=false, knocksDown=true) pops player airborne and does NOT overwrite downedBounceTick
    const tickBeforeLaunch = dojo.player.downedBounceTick;
    dojo.player.state = 'downed';
    dojo.player.downedTicks = 4;
    dojo.player.z = 0;
    dojo.player.invulnTicks = 0;
    (dojo as unknown as {
      applyEnemyHitToPlayer(dmg: number, knocksDown: boolean, label: string, isGrab?: boolean, isGroundOtg?: boolean): void;
    }).applyEnemyHitToPlayer(1200, true, '霸体重拳', false, false);
    expect(dojo.player.state).toBe('airborne');
    expect(dojo.player.downedBounceTick).toBe(tickBeforeLaunch);

    // Resetting Dojo clears downedBounceAgeTicks back to 999
    dojo.resetDojo();
    expect(dojo.getBasicActionRenderState().downedBounceAgeTicks).toBe(999);

    // 2. Dungeon (DungeonRunEngine) V35
    const [, dunRig] = makeDualRigs({ job: 'weapon_master', rules: 35, seed: 35412 });
    const run = dunRig.eng as DungeonRunEngine;
    const foe = run.enemies[0]!;
    foe.def = { ...foe.def, tier: 'normal' };
    foe.aiMoveShape = 'rect';
    foe.aiMoveZMax = 18;
    run.player.state = 'downed';
    run.player.downedTicks = 2;
    run.player.z = 0;
    run.player.invulnTicks = 0;
    expect(run.getBasicActionRenderState().downedBounceAgeTicks).toBe(999);

    (run as unknown as { damagePlayerFromEnemy(e: typeof foe, g?: unknown, isGrab?: boolean): void }).damagePlayerFromEnemy(
      foe,
      undefined,
      false,
    );
    expect(run.player.state).toBe('downed');
    expect(run.getBasicActionRenderState().downedBounceAgeTicks).toBe(0);
    for (let age = 1; age <= 7; age++) {
      run.step(EMPTY);
      expect(run.getBasicActionRenderState().downedBounceAgeTicks).toBe(age);
    }

    // Room transition resets downedBounceAgeTicks back to 999
    run.enterRoom(run.currentRoomCoord, 'west', true);
    expect(run.getBasicActionRenderState().downedBounceAgeTicks).toBe(999);

    // 3. Rules = 34 strict zero-drift check: downedBounceTick is NOT written at rules = 34
    const dojo34 = new CombatSimulation(core, 35412, 34);
    dojo34.switchClass('weapon_master');
    dojo34.aiAttackEnabled = false;
    dojo34.player.state = 'downed';
    dojo34.player.downedTicks = 2;
    dojo34.player.z = 0;
    dojo34.player.invulnTicks = 0;
    (dojo34 as unknown as {
      applyEnemyHitToPlayer(dmg: number, knocksDown: boolean, label: string, isGrab?: boolean, isGroundOtg?: boolean): void;
    }).applyEnemyHitToPlayer(1200, true, '虚空震地波', false, true);
    expect(dojo34.getBasicActionRenderState().downedBounceAgeTicks).toBe(999);
  });
});
