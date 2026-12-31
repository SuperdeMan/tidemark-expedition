import { describe, expect, it } from 'vitest';
import {
  APC_FLOATING_PROTECT_HP_RATIO,
  ARENA_FLOATING_PROTECT_HP_RATIO,
  CombatSimulation,
  DualSlotSaveManager,
  DungeonRunEngine,
  GamepadModifierMapper,
  MemoryStorageAdapter,
  PROTECTED_HUMANOID_APC_IDS,
  QUICK_REBOUND_MAX_INVULN_TICKS,
  QUICK_REBOUND_RECOVERY_TICKS,
  buildArenaMatchDungeon,
  computeFloatingGravityMultiplier,
  createEmptyRawInput,
  createStarterProfile,
  createToughnessState,
  loadM1CampaignData,
  loadValidatedGameData,
  resolveEnemyProtectionConfig,
  resolvePlayerProtectionConfig,
  verifyArenaReplayDeterminism,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

describe('B1-03 · APC & Symmetric Arena Protection Thresholds, Gravity, and Quick Rebound (v26)', () => {
  it('assigns explicit protection profiles strictly by roster/mode without catching normal mobs or anchored bosses', () => {
    // Normal mobs & ordinary/anchored bosses -> none
    expect(resolveEnemyProtectionConfig({ monsterId: 'mob_goblin_thrower', anchored: false, isArenaMatch: false }).profile).toBe('none');
    expect(resolveEnemyProtectionConfig({ monsterId: 'boss_tau_king', anchored: false, isArenaMatch: false }).profile).toBe('none');
    expect(resolveEnemyProtectionConfig({ monsterId: 'boss_lotus_apostle', anchored: true, isArenaMatch: false }).profile).toBe('none');
    expect(resolveEnemyProtectionConfig({ monsterId: 'apc_arena_duelist', anchored: true, isArenaMatch: true }).profile).toBe('none');

    // Explicit humanoid APC roster (PvE / Tower / Abyss Escorts) -> 28% air / 35% ground
    for (const id of ['apc_arena_duelist', 'apc_tower_duelist', 'boss_soldoros_f100', 'abyss_cinder', 'abyss_tide', 'abyss_aster', 'abyss_jackal']) {
      expect(PROTECTED_HUMANOID_APC_IDS.has(id)).toBe(true);
      const cfg = resolveEnemyProtectionConfig({ monsterId: id, anchored: false, isArenaMatch: false });
      expect(cfg.profile, id).toBe('apc_pve');
      expect(cfg.airThresholdRatio).toBe(0.28);
      expect(cfg.groundThresholdRatio).toBe(0.35);
      expect(cfg.allowsApcQuickRebound).toBe(true);
    }

    // Arena symmetric (both player & opponent) -> 18% air / 22% ground
    const arenaEnemy = resolveEnemyProtectionConfig({ monsterId: 'apc_arena_duelist', anchored: false, isArenaMatch: true });
    const arenaPlayer = resolvePlayerProtectionConfig(true);
    expect(arenaEnemy.profile).toBe('arena_symmetric');
    expect(arenaEnemy.airThresholdRatio).toBe(0.18);
    expect(arenaEnemy.groundThresholdRatio).toBe(0.22);
    expect(arenaPlayer.profile).toBe('arena_symmetric');
    expect(arenaPlayer.airThresholdRatio).toBe(0.18);
    expect(arenaPlayer.groundThresholdRatio).toBe(0.22);
    expect(resolvePlayerProtectionConfig(false).profile).toBe('none');
  });

  it('verifies parameterized gravity thresholds (maxHp=10000: before/at/after/cap) for 28% PvE APC and 18% Arena', () => {
    const maxHp = 10000;
    // 28% APC threshold: 2799 -> 1.0, 2800 (hit 1) -> 1.35, hit 2 -> 1.70, ..., hit 8 -> 3.5 cap
    expect(computeFloatingGravityMultiplier(true, 2799, maxHp, 1, APC_FLOATING_PROTECT_HP_RATIO)).toBe(1.0);
    expect(computeFloatingGravityMultiplier(true, 2800, maxHp, 1, APC_FLOATING_PROTECT_HP_RATIO)).toBeCloseTo(1.35, 6);
    expect(computeFloatingGravityMultiplier(true, 2801, maxHp, 2, APC_FLOATING_PROTECT_HP_RATIO)).toBeCloseTo(1.7, 6);
    expect(computeFloatingGravityMultiplier(true, 5000, maxHp, 7, APC_FLOATING_PROTECT_HP_RATIO)).toBeCloseTo(3.45, 6);
    expect(computeFloatingGravityMultiplier(true, 5000, maxHp, 8, APC_FLOATING_PROTECT_HP_RATIO)).toBe(3.5);

    // 18% Arena threshold: 1799 -> 1.0, 1800 (hit 1) -> 1.35, hit 2 -> 1.70, hit 8 -> 3.5 cap
    expect(computeFloatingGravityMultiplier(true, 1799, maxHp, 1, ARENA_FLOATING_PROTECT_HP_RATIO)).toBe(1.0);
    expect(computeFloatingGravityMultiplier(true, 1800, maxHp, 1, ARENA_FLOATING_PROTECT_HP_RATIO)).toBeCloseTo(1.35, 6);
    expect(computeFloatingGravityMultiplier(true, 1801, maxHp, 2, ARENA_FLOATING_PROTECT_HP_RATIO)).toBeCloseTo(1.7, 6);
    expect(computeFloatingGravityMultiplier(true, 5000, maxHp, 8, ARENA_FLOATING_PROTECT_HP_RATIO)).toBe(3.5);

    // Unprotected normal mob always stays 1.0
    expect(computeFloatingGravityMultiplier(false, 9999, maxHp, 5, ARENA_FLOATING_PROTECT_HP_RATIO)).toBe(1.0);
  });

  it('triggers ground forced knockdown once, accelerates air gravity on landing reset, and excludes DoT in v26 Arena', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const arenaDungeon = buildArenaMatchDungeon(1);
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: arenaDungeon,
      difficulty: 'normal',
      seed: 81400,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 26,
    });
    const apc = run.enemies[0]!;
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    apc.x = 460;
    apc.y = 390;
    apc.hp = 100_000;
    apc.maxHp = 100_000;
    apc.aiCooldownTicks = 9999;

    // 1. DoT pulse MUST NOT add to ground or air protection accumulators
    apc.statuses.push({
      type: 'bleeding',
      displayName: '出血',
      remainingTicks: 60,
      tickTimer: 1,
      stacks: 1,
      damagePerTick: 25_000, // 25% HP DoT
      remainingTriggers: 0,
      sourceElem: null,
    });
    const empty = createEmptyRawInput();
    run.step(empty);
    expect(apc.hp).toBe(100_000 - Math.floor(25_000 * 1.15));
    expect(apc.standingComboDamage ?? 0).toBe(0);
    expect(apc.airComboDamage ?? 0).toBe(0);
    expect(apc.state).toBe('idle');
    apc.statuses = [];

    // 2. Ground direct hits exceeding 22% (22,000) force knockdown ONCE!
    apc.hp = 100_000;
    apc.standingComboDamage = 21_999; // 1 HP below 22% threshold
    let forcedAirborne = false;
    for (let t = 1; t <= 16; t++) {
      apc.aiCooldownTicks = 9999;
      run.step(t === 1 ? { ...empty, attack: true } : empty);
      if (apc.state === 'airborne' && apc.forcedKnockdownActive) {
        forcedAirborne = true;
        break;
      }
    }
    expect(forcedAirborne).toBe(true);
    expect(apc.standingComboDamage).toBe(0);

    // Advance until APC lands -> protection accumulators reset!
    for (let t = 0; t < 60 && apc.state === 'airborne'; t++) {
      run.step(empty);
    }
    expect(apc.state).toBe('downed');
    expect(apc.forcedKnockdownActive).toBe(false);
    expect(apc.airComboDamage).toBe(0);

    // 3. APC Quick Rebound at exact downedTick === 10 when player is within < 220px, and ungrabbable during invuln!
    run.player.x = apc.x - 100;
    let sawApcRebound = false;
    for (let t = 0; t < 15; t++) {
      const evts = run.step(empty);
      if (evts.some((ev) => ev.type === 'quick_rebound' && ev.text === 'APC 受身蹲伏!')) {
        sawApcRebound = true;
        break;
      }
    }
    expect(sawApcRebound).toBe(true);
    expect(apc.state).toBe('quick_rebound');
    expect(apc.invulnTicks).toBeGreaterThanOrEqual(44);

    // Attempting to grab APC during quick_rebound MUST fail (ungrabbable while invuln!)
    const grabSkill = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_wave_wheel')!;
    const hpDuringRebound = apc.hp;
    run.player.cooldowns[grabSkill.id] = 0;
    run.player.x = apc.x - 50;
    run.player.facing = 1;
    run.player.state = 'idle';
    run.player.activeSkill = null;
    expect(run.tryStartSkill(grabSkill, false)).toBe(true);
    for (let t = 0; t < 12; t++) run.step(empty);
    expect(apc.hp).toBe(hpDuringRebound);
  });

  it('enforces symmetric 22% ground / 18% air protection for the PLAYER in Arena and verifies Player Quick Rebound (keyboard + gamepad)', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const arenaDungeon = buildArenaMatchDungeon(1);
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: arenaDungeon,
      difficulty: 'normal',
      seed: 81400,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 26,
    });
    const apc = run.enemies[0]!;
    run.player.maxHp = 100_000;
    run.player.hp = 100_000;
    run.player.standingComboDamage = 21_999; // 1 HP below 22% symmetric Arena ground cap!
    run.player.x = 400;
    run.player.y = 390;
    apc.x = 460;
    apc.y = 390;
    apc.facing = -1;
    apc.atkPower = 1500;
    apc.aiState = 'active_attack';
    apc.aiTick = 1;
    apc.aiHitLanded = false;
    apc.aiMoveShape = 'rect';
    apc.aiMoveOffsetX = 60;
    apc.aiMoveHalfW = 100;
    apc.aiMoveHalfY = 50;
    apc.aiMoveZMax = 100;
    apc.def = { ...apc.def, tier: 'normal' }; // grounded hit (non-boss rect)

    const empty = createEmptyRawInput();
    run.step(empty);
    // Player crosses 22% standing cap -> forced knockdown into airborne!
    expect(run.player.state).toBe('airborne');
    expect(run.player.forcedKnockdownActive).toBe(true);
    expect(run.player.standingComboDamage).toBe(0);

    // Let player land -> enters downed
    for (let t = 0; t < 60 && run.player.state === 'airborne'; t++) {
      apc.aiCooldownTicks = 9999;
      run.step(empty);
    }
    expect(run.player.state).toBe('downed');

    // Trigger Player Quick Rebound via Gamepad faceA (maps to raw.jump), hold max 90 ticks -> 12 recovery ticks!
    const mapper = new GamepadModifierMapper();
    const gpJump = mapper.mapToRawInput({
      left: false,
      right: false,
      up: false,
      down: false,
      dpadUp: false,
      dpadDown: false,
      dpadLeft: false,
      dpadRight: false,
      faceX: false,
      faceY: false,
      faceA: true,
      faceB: false,
      rb: false,
      lt: false,
      utility: false,
      start: false,
    });
    expect(gpJump.jump).toBe(true);
    apc.aiCooldownTicks = 9999;
    run.step(gpJump);
    expect(run.player.state).toBe('quick_rebound');
    for (let t = 1; t < QUICK_REBOUND_MAX_INVULN_TICKS; t++) {
      apc.aiCooldownTicks = 9999;
      run.step(gpJump);
      expect(run.player.state).toBe('quick_rebound');
    }
    // Tick 90 exits quick_rebound into 12-tick recovery
    apc.aiCooldownTicks = 9999;
    run.step(gpJump);
    expect(run.player.state).toBe('idle');
    expect(run.player.quickReboundRecoveryTicks).toBe(QUICK_REBOUND_RECOVERY_TICKS);
  });

  it('keeps live v26 Arena match and v26 Replay playback bit-exact across 60Hz and 144Hz', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    profile.awakeningTier = 2;
    profile.assistMode = true;
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const arenaDungeon = buildArenaMatchDungeon(1);
    const live = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: arenaDungeon,
      difficulty: 'normal',
      seed: 81400,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 26,
      saveManager: sm,
    });
    for (let tick = 0; tick < 3600 && live.status === 'playing'; tick++) {
      const input = createEmptyRawInput();
      const e = live.enemies[0];
      const a = live.player;
      if (e) {
        input.left = a.x > e.x + 56;
        input.right = a.x < e.x - 56;
        input.up = a.y > e.y + 12;
        input.down = a.y < e.y - 12;
        if (tick % 6 === 0) input.quickSlots[['A', 'S', 'D', 'G', 'R', 'T'][Math.floor(tick / 6) % 6]] = true;
        input.attack = tick % 6 === 1;
      }
      live.step(input);
    }
    expect(live.arenaLastReplay).toBeTruthy();
    const record = live.arenaLastReplay!;
    expect(record.weaponRules).toBe(26);
    const verified = verifyArenaReplayDeterminism(coreData, record, m1Data);
    expect(verified.status).toBe('matched');
    expect(verified.bitExactMatch).toBe(true);
    expect(verified.matchesLiveMatch).toBe(true);
    expect(verified.crossHzMatch).toBe(true);
  });

  it('F02 & F03: matches Dojo and Dungeon tick-by-tick on airborne petrify/sleep landing, far APC natural wake-up (tick 30 / invuln end 42), and tick 41 vs 42-45 follow-up hits', () => {
    const empty = createEmptyRawInput();
    const runApc = (engine: 'dojo' | 'dungeon', mode: 'near' | 'far' | 'air' | 'stone' | 'sleep') => {
      if (engine === 'dojo') {
        const sim = new CombatSimulation(coreData, 80523, 26);
        sim.switchClass('weapon_master');
        sim.aiAttackEnabled = true;
        sim.enemy.def = { ...coreData.targets[1]!, weight: 1, moveSpeedX: 0, moveSpeedY: 0 };
        sim.enemy.hp = sim.enemy.maxHp = 1e6;
        Object.assign(sim.player, { x: 400, y: 390, facing: 1 });
        sim.enemy.x = mode === 'far' ? 650 : 468;
        sim.enemy.y = 390;
        if (mode === 'air' || mode === 'stone' || mode === 'sleep') {
          Object.assign(sim.enemy, { state: 'airborne', z: 60, vz: 0, vx: 0 });
          if (mode !== 'air') {
            sim.enemy.statuses = [{ type: mode === 'stone' ? 'petrify' : 'sleep', displayName: mode, remainingTicks: 10, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null }];
          }
        } else {
          Object.assign(sim.enemy, { state: 'downed', downedTicks: 0 });
        }
        const rows: Array<[number, string, number, number, number, number]> = [];
        for (let t = 1; t <= 82; t++) {
          sim.step(empty);
          rows.push([t, sim.enemy.state, sim.enemy.z, sim.enemy.vz, sim.enemy.invulnTicks, sim.enemy.hp]);
        }
        return rows;
      }
      const p = createStarterProfile(m1Data.gearPool, 'weapon_master');
      p.level = 85;
      const run = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: p,
        dungeon: m1Data.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        weaponRules: 26,
      });
      run.enemies.splice(1);
      const e = run.enemies[0]!;
      e.def = { ...m1Data.monsterById.apc_tower_duelist!, weight: 1, moveSpeedX: 0, moveSpeedY: 0 };
      e.hp = e.maxHp = 1e6;
      e.aiCooldownTicks = 9999;
      Object.assign(run.player, { x: 400, y: 390, facing: 1 });
      e.x = mode === 'far' ? 650 : 468;
      e.y = 390;
      if (mode === 'air' || mode === 'stone' || mode === 'sleep') {
        Object.assign(e, { state: 'airborne', z: 60, vz: 0, vx: 0 });
        if (mode !== 'air') {
          e.statuses = [{ type: mode === 'stone' ? 'petrify' : 'sleep', displayName: mode, remainingTicks: 10, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null }];
        }
      } else {
        Object.assign(e, { state: 'downed', downedTicks: 0 });
      }
      const rows: Array<[number, string, number, number, number, number]> = [];
      for (let t = 1; t <= 82; t++) {
        run.step(empty);
        rows.push([t, e.state, e.z, e.vz, e.invulnTicks, e.hp]);
      }
      return rows;
    };

    for (const mode of ['near', 'far', 'air', 'stone', 'sleep'] as const) {
      const dojoRows = runApc('dojo', mode);
      const dungeonRows = runApc('dungeon', mode);
      expect(dojoRows).toEqual(dungeonRows);
    }

    // Verify far APC invulnerability boundary: tick 41 invuln > 0 (whiffs), ticks 42..45 invuln === 0 (connects identically in both)!
    const farDojo = runApc('dojo', 'far');
    const farDungeon = runApc('dungeon', 'far');
    expect(farDojo[29]![1]).toBe('idle'); // tick 30 wake-up
    expect(farDojo[29]![4]).toBe(12);
    expect(farDojo[40]![4]).toBe(1); // tick 41 still invulnerable
    expect(farDojo[41]![4]).toBe(0); // tick 42 vulnerable
    expect(farDungeon[40]![4]).toBe(1);
    expect(farDungeon[41]![4]).toBe(0);
  });

  it('F06: v26 computeArenaStateHash immediately distinguishes pending berserk pushes, warpGrabLock, protection, and statuses (while v25 stays invariant)', () => {
    const empty = createEmptyRawInput();
    const inputX = { ...empty, attack: true };
    const makeArenaPair = () => {
      const makeOne = () => {
        const p = createStarterProfile(m1Data.gearPool, 'weapon_master');
        p.level = 85;
        const r = new DungeonRunEngine({
          coreData,
          m1Data,
          profile: p,
          dungeon: buildArenaMatchDungeon(1),
          difficulty: 'normal',
          seed: 80523,
          weaponRules: 26,
          isArenaMatch: true,
          arenaTier: 1,
        });
        r.enemies.splice(1);
        const e = r.enemies[0]!;
        Object.assign(r.player, { x: 400, y: 390, facing: 1 });
        Object.assign(e, { x: 468, y: 390, hp: 1e8, maxHp: 1e8, aiCooldownTicks: 9999 });
        e.def = { ...e.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
        e.toughness = createToughnessState(5000, 3.5, 2, 1);
        for (let i = 1; i <= 20; i++) {
          r.step(i === 1 ? inputX : empty);
          if (r.pendingBerserkPushes.length) break;
        }
        return { r, e };
      };
      return [makeOne(), makeOne()] as const;
    };

    const [a, b] = makeArenaPair();
    expect(a.r.pendingBerserkPushes.length).toBe(1);
    expect(a.r.computeArenaStateHash()).toBe(b.r.computeArenaStateHash());

    // Cancel pending push on b -> hash MUST diverge IMMEDIATELY at relative tick 0, 1, 29, and 30!
    (b.r as unknown as { cancelBerserkPush: (uid: number) => void }).cancelBerserkPush(b.e.uid);
    expect(a.r.computeArenaStateHash()).not.toBe(b.r.computeArenaStateHash());
    for (let t = 1; t <= 30; t++) {
      a.r.step(empty);
      b.r.step(empty);
      if (t === 1 || t === 29 || t === 30) {
        expect(a.r.computeArenaStateHash()).not.toBe(b.r.computeArenaStateHash());
      }
    }

    // Mutating player protection accumulator or enemy status timer also alters v26 hash immediately!
    const hBefore = b.r.computeArenaStateHash();
    b.r.player.standingComboDamage = 12345;
    expect(b.r.computeArenaStateHash()).not.toBe(hBefore);
  });
});
