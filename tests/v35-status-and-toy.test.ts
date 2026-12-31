import { describe, expect, it } from 'vitest';
import {
  ALCHEMY_RECIPES,
  ANCHORED_BOSS_BUILDUP_THRESHOLD_V34,
  CONSUMABLE_SUPPLY_CATALOG,
  CURSE_ELEM_RESIST_SHRED_V35,
  CURSE_STATUS_RESIST_SHRED_V35,
  CombatSimulation,
  DungeonRunEngine,
  FIXED_DT,
  WORLD_TOY_COOLDOWN_TICKS_V35,
  WORLD_TOY_IMMUNITY_TICKS_V35,
  buildArenaMatchDungeon,
  buildEnemyStatusBuildupSnapshotV35,
  calculateDamage,
  craftAlchemyPotion,
  createBossStatusBuildupStateV34,
  createEmptyRawInput,
  createStarterProfile,
  createToughnessState,
  deriveMonsterStatusResistV34,
  getCurseResistShredV35,
  loadM1CampaignData,
  loadValidatedGameData,
  purchaseConsumableSupply,
  resolveEnemyStatusResistV34,
  useWorldToyV35,
  type ActiveStatusInstance,
  type DamageCalculationInput,
  type WeaponRules,
} from '@core/index';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function makeCurseStatus(remTicks = 600): ActiveStatusInstance {
  return {
    type: 'curse',
    displayName: '诅咒',
    remainingTicks: remTicks,
    tickTimer: 30,
    stacks: 1,
    damagePerTick: 0,
    remainingTriggers: 0,
    sourceElem: 'dark',
  };
}

function makePetrifyStatus(remTicks = 12): ActiveStatusInstance {
  return {
    type: 'petrify',
    displayName: '石化',
    remainingTicks: remTicks,
    tickTimer: 30,
    stacks: 1,
    damagePerTick: 0,
    remainingTriggers: 0,
    sourceElem: null,
  };
}

function makeDungeonSingleEnemy(
  jobId: 'weapon_master' | 'asura' | 'berserker' = 'weapon_master',
  seed = 35101,
  weaponRules: WeaponRules = 35,
) {
  const profile = createStarterProfile(world.gearPool, jobId);
  profile.level = 85;
  profile.materials.colorlessCubes = 999;
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed,
    weaponRules,
  });
  const proto = structuredClone(run.enemies[0]!);
  run.enemies.length = 0;
  const enemy = {
    ...proto,
    def: {
      ...proto.def,
      moveSpeedX: 0,
      moveSpeedY: 0,
      elemResist: { fire: 30, ice: 30, light: 30, dark: 30 },
    },
    uid: 901,
    x: 560,
    y: 390,
    z: 0,
    hp: 2_000_000,
    maxHp: 2_000_000,
    invulnTicks: 0,
    statuses: [] as ActiveStatusInstance[],
    toughness: createToughnessState(200, 3.5, 2.0, 9999),
  };
  run.enemies.push(enemy);
  run.player.x = 500;
  run.player.y = 390;
  run.player.z = 0;
  run.player.facing = 1;
  return { run, enemy, profile };
}

describe('V35 WS-D P2 · Curse Dual Resist Shred (-15 Status & -15 All-Element Resist)', () => {
  it('applies exact -15 status resist & -15 all-element resist shred strictly under weaponRules >= 35 (0 drift at <= 34)', () => {
    const cursed = [makeCurseStatus(300)];
    expect(CURSE_STATUS_RESIST_SHRED_V35).toBe(15);
    expect(CURSE_ELEM_RESIST_SHRED_V35).toBe(15);

    expect(getCurseResistShredV35(cursed, 34)).toEqual({
      isCursed: false,
      statusResistShred: 0,
      elemResistShred: 0,
    });
    expect(getCurseResistShredV35(cursed, 35)).toEqual({
      isCursed: true,
      statusResistShred: 15,
      elemResistShred: 15,
    });
    expect(getCurseResistShredV35([makeCurseStatus(0)], 35).isCursed).toBe(false);

    const bossTarget = {
      tier: 'boss' as const,
      elemResist: { fire: 20, ice: 45, light: 0, dark: 10 },
    };
    // Default (rules omitted or 34): Skasa-like freeze resist = 25 + 45 = 70
    expect(deriveMonsterStatusResistV34(bossTarget, 'freeze')).toBe(70);
    expect(deriveMonsterStatusResistV34(bossTarget, 'freeze', cursed, 34)).toBe(70);
    expect(resolveEnemyStatusResistV34(bossTarget, 'freeze', 5, cursed, 34)).toBe(75);
    // V35 cursed: 70 - 15 = 55 (+5 techMod = 60), never double-subtracted!
    expect(deriveMonsterStatusResistV34(bossTarget, 'freeze', cursed, 35)).toBe(55);
    expect(resolveEnemyStatusResistV34(bossTarget, 'freeze', 5, cursed, 35)).toBe(60);

    // Explicit statusResistByType override also receives live -15 Curse shred under V35
    const explicitTarget = { statusResistByType: { freeze: 100 } };
    expect(resolveEnemyStatusResistV34(explicitTarget, 'freeze', 0, cursed, 34)).toBe(100);
    expect(resolveEnemyStatusResistV34(explicitTarget, 'freeze', 0, cursed, 35)).toBe(85);

    // calculateDamage: V34 ignores isTargetCursed; V35 drops all-element resist by 15 on main + elemental white
    const baseInput: DamageCalculationInput = {
      damageMode: 'physical_percent',
      attackerLevel: 85,
      str: 2000,
      int: 1000,
      basePhysAtk: 1000,
      baseMagAtk: 1000,
      indepAtk: 1000,
      weaponMasteryPct: 20,
      skillPercent: 1000,
      skillFixedValue: 0,
      skillAttackMultipliers: [],
      attackerElemStats: { fire: 100, ice: 100, light: 100, dark: 100 },
      appliedElements: ['fire'],
      targetElemResists: { fire: 30, ice: 30, light: 30, dark: 30 },
      targetDefense: 20000,
      primaryYellowsPct: [],
      extraYellowsPct: [],
      critRatePct: 0,
      forceCrit: false,
      primaryCritDmgsPct: [0],
      extraCritDmgsPct: [],
      isCounter: false,
      isBackAttack: false,
      isGroggy: false,
      finalDamageAdditivePct: 0,
      whiteDamageEntries: [{ valuePct: 20, element: 'fire', label: '火白字' }],
    };
    const uncursed35 = calculateDamage({ ...baseInput, isTargetCursed: false, weaponRules: 35 });
    const cursed34 = calculateDamage({ ...baseInput, isTargetCursed: true, weaponRules: 34 });
    const cursed35 = calculateDamage({ ...baseInput, isTargetCursed: true, weaponRules: 35 });

    expect(cursed34.effectiveElemStat).toBe(70);
    expect(cursed34.mainDamage).toBe(uncursed35.mainDamage);
    expect(cursed34.whiteHits[0]!.damage).toBe(uncursed35.whiteHits[0]!.damage);

    expect(cursed35.effectiveElemStat).toBe(85); // 100 - (30 - 15) = 85
    expect(cursed35.mElem).toBeCloseTo(1 + 85 / 220, 8);
    expect(cursed35.mainDamage).toBeGreaterThan(uncursed35.mainDamage);
    expect(cursed35.whiteHits[0]!.damage).toBeGreaterThan(uncursed35.whiteHits[0]!.damage);
  });

  it('wires Curse -15 all-element resist and -15 status resist into BOTH Dojo and Dungeon under V35 (zero drift under V34)', () => {
    // 1. Dojo elemental damage comparison (rules 34 vs 35, same seed, cursed vs uncursed)
    const runDojoHit = (rules: WeaponRules, withCurse: boolean) => {
      const sim = new CombatSimulation(core, 35201, rules);
      sim.switchClass('weapon_master');
      sim.equipWeapon('epic_wpn_elenoire_50');
      sim.crystalElement = 'fire';
      sim.crystalContractMode = 'fire';
      sim.spawnTarget('dojo_void_ferman');
      sim.aiAttackEnabled = false;
      sim.player.x = 460;
      sim.player.y = 390;
      sim.player.facing = 1;
      sim.enemy.x = 520;
      sim.enemy.y = 390;
      if (withCurse) sim.enemy.statuses.push(makeCurseStatus(600));
      sim.step({ ...EMPTY, attack: true });
      for (let t = 0; t < 12 && !sim.dpsMetrics.lastBreakdown; t++) sim.step(EMPTY);
      return sim.dpsMetrics.lastBreakdown!;
    };

    const d34Plain = runDojoHit(34, false);
    const d34Cursed = runDojoHit(34, true);
    const d35Plain = runDojoHit(35, false);
    const d35Cursed = runDojoHit(35, true);
    expect(d34Cursed.effectiveElemStat).toBe(d34Plain.effectiveElemStat);
    expect(d35Plain.effectiveElemStat).toBe(d34Plain.effectiveElemStat);
    expect(d35Cursed.effectiveElemStat).toBe(d35Plain.effectiveElemStat + 15);
    expect(d35Cursed.mainDamage).toBeGreaterThan(d34Cursed.mainDamage);

    // 2. Dojo status resist shred: explicit freeze resist 100 -> 0% at V34, 15% when cursed at V35!
    const testDojoStatusShred = (rules: WeaponRules) => {
      let procs = 0;
      for (let trial = 0; trial < 40; trial++) {
        const sim = new CombatSimulation(core, 35300 + trial, rules);
        sim.switchClass('asura');
        sim.spawnTarget('dojo_goblin_light');
        sim.aiAttackEnabled = false;
        sim.player.x = 460;
        sim.player.y = 390;
        sim.player.facing = 1;
        sim.enemy.x = 520;
        sim.enemy.y = 390;
        sim.enemy.def = { ...sim.enemy.def, statusResistByType: { freeze: 100 } };
        sim.enemy.statuses = [makeCurseStatus(600)];
        sim.step({ ...EMPTY, quickSlots: { D: true } });
        for (let t = 0; t < 35; t++) sim.step(EMPTY);
        if (sim.enemy.statuses.some((s) => s.type === 'freeze')) procs++;
      }
      return procs;
    };
    expect(testDojoStatusShred(34)).toBe(0);
    expect(testDojoStatusShred(35)).toBeGreaterThan(0);

    // 3. Dungeon elemental damage & status resist shred (V34 vs V35)
    const runDungeonElemHit = (rules: WeaponRules, withCurse: boolean) => {
      const { run, enemy } = makeDungeonSingleEnemy('weapon_master', 35202, rules);
      run.profile.crystalElement = 'fire';
      (run as unknown as { frozenContract: { element: 'fire'; active: true } }).frozenContract = {
        element: 'fire',
        active: true,
      };
      if (withCurse) enemy.statuses.push(makeCurseStatus(600));
      const hp0 = enemy.hp;
      run.step({ ...EMPTY, attack: true });
      for (let t = 0; t < 12 && enemy.hp === hp0; t++) run.step(EMPTY);
      return hp0 - enemy.hp;
    };
    const g34Cursed = runDungeonElemHit(34, true);
    const g35Cursed = runDungeonElemHit(35, true);
    const g34Plain = runDungeonElemHit(34, false);
    const g35Plain = runDungeonElemHit(35, false);
    expect(g35Plain).toBe(g34Plain);
    expect(g35Cursed).toBeGreaterThan(g34Cursed);

    const testDungeonStatusShred = (rules: WeaponRules) => {
      let procs = 0;
      for (let trial = 0; trial < 40; trial++) {
        const { run, enemy } = makeDungeonSingleEnemy('asura', 35400 + trial, rules);
        enemy.def = { ...enemy.def, statusResistByType: { freeze: 100 } };
        enemy.statuses = [makeCurseStatus(600)];
        run.step({ ...EMPTY, quickSlots: { D: true } });
        for (let t = 0; t < 35; t++) run.step(EMPTY);
        if (enemy.statuses.some((s) => s.type === 'freeze')) procs++;
      }
      return procs;
    };
    expect(testDungeonStatusShred(34)).toBe(0);
    expect(testDungeonStatusShred(35)).toBeGreaterThan(0);
  });
});

describe('V35 WS-D P2 · Mysterious World Toy (worldToy) Cleanse, Immunity, Shop & Room-Gate Lifecycle', () => {
  it('validates pure useWorldToyV35, Alchemy recipe, and gold-only supply shop without affecting Gabriel/Danjin', () => {
    const statuses: ActiveStatusInstance[] = [makePetrifyStatus(5), makeCurseStatus(300)];
    // Blocked under rules <= 34
    expect(useWorldToyV35({ statuses, stock: 3, cooldownTicks: 0, currentTick: 100, weaponRules: 34 })).toMatchObject({
      used: false,
      blockedReason: 'rules_locked',
      consumed: 0,
      remainingStock: 3,
    });
    // Blocked in Arena & Death Tower
    expect(
      useWorldToyV35({ statuses, stock: 3, cooldownTicks: 0, currentTick: 100, weaponRules: 35, isArenaMatch: true }),
    ).toMatchObject({ used: false, blockedReason: 'forbidden_mode', consumed: 0 });
    expect(
      useWorldToyV35({ statuses, stock: 3, cooldownTicks: 0, currentTick: 100, weaponRules: 35, isDeathTower: true }),
    ).toMatchObject({ used: false, blockedReason: 'forbidden_mode', consumed: 0 });
    // Blocked on 0 stock or active CD
    expect(useWorldToyV35({ statuses, stock: 0, cooldownTicks: 0, currentTick: 100, weaponRules: 35 })).toMatchObject({
      used: false,
      blockedReason: 'no_stock',
    });
    expect(useWorldToyV35({ statuses, stock: 3, cooldownTicks: 1, currentTick: 100, weaponRules: 35 })).toMatchObject({
      used: false,
      blockedReason: 'on_cooldown',
    });
    expect(statuses).toHaveLength(2);

    // Succeeds under V35
    const ok = useWorldToyV35({
      statuses,
      stock: 3,
      cooldownTicks: 0,
      currentTick: 100,
      weaponRules: 35,
      x: 400,
      y: 390,
      z: 0,
    });
    expect(ok).toMatchObject({
      used: true,
      consumed: 1,
      remainingStock: 2,
      cleansedCount: 2,
      immunityUntil: 100 + WORLD_TOY_IMMUNITY_TICKS_V35,
      nextCooldownTicks: WORLD_TOY_COOLDOWN_TICKS_V35,
    });
    expect(ok.event).toMatchObject({
      type: 'status_proc',
      vfxType: 'world_toy_cleanse',
      playerHit: true,
      value: 2,
    });
    expect(statuses).toHaveLength(0);

    // Alchemy Workshop recipe + gold-only Supply Shop
    const p = createStarterProfile(world.gearPool, 'weapon_master');
    expect(p.consumables.worldToy).toBe(3);
    expect(ALCHEMY_RECIPES.worldToy.batch).toBe(3);
    p.materials.gold = ALCHEMY_RECIPES.worldToy.goldCost;
    p.materials.colorlessCubes = ALCHEMY_RECIPES.worldToy.cubeCost;
    expect(craftAlchemyPotion(p, 'worldToy').success).toBe(true);
    expect(p.consumables.worldToy).toBe(6);

    const shopOffer = CONSUMABLE_SUPPLY_CATALOG.worldToy;
    p.materials.gold = shopOffer.priceGold - 1;
    expect(purchaseConsumableSupply({ candidate: p, itemId: 'worldToy' }).ok).toBe(false);
    expect(p.consumables.worldToy).toBe(6);
    expect(p.materials.gold).toBe(shopOffer.priceGold - 1);

    p.materials.gold = shopOffer.priceGold * 2;
    const bought = purchaseConsumableSupply({ candidate: p, itemId: 'worldToy', batches: 2 });
    expect(bought).toEqual({ ok: true, goldSpent: shopOffer.priceGold * 2, granted: shopOffer.batch * 2 });
    expect(p.consumables.worldToy).toBe(6 + shopOffer.batch * 2);
    expect(p.materials.gold).toBe(0);
  });

  it('cleanses petrify with 0% shatter, grants 600t immunity + 900t CD, enforces Arena/DeathTower ban, preserves CD across rooms/snapshots, resets on revive, and hashes deterministically', () => {
    // 1. Dojo useWorldToy() + safe petrify removal + 600t immunity + 900t CD + V35 hash sensitivity
    const dojo = new CombatSimulation(core, 35501, 35);
    dojo.player.hp = 10_000;
    dojo.player.maxHp = 10_000;
    dojo.player.statuses = [makePetrifyStatus(1)];
    const hashBefore = dojo.computeStateHash();
    const dRes = dojo.useWorldToy();
    expect(dRes.used).toBe(true);
    expect(dojo.worldToyStock).toBe(2);
    expect(dojo.worldToyCooldownTicks).toBe(900);
    expect(dojo.statusCleanseImmunityUntil).toBe(dojo.tick + 600);
    expect(dojo.events.some((ev) => ev.vfxType === 'world_toy_cleanse')).toBe(true);
    expect(dojo.computeStateHash()).not.toBe(hashBefore);
    expect(dojo.getV35ClassMechanicSnapshot()).toMatchObject({
      worldToyCount: 2,
      worldToyCooldownTicks: 900,
      cleanseImmunityTicks: 600,
    });
    // Step 1 tick: petrify was removed BEFORE tickStatuses -> 0% shatter damage, CD decrements to 899!
    dojo.step(EMPTY);
    expect(dojo.player.hp).toBe(10_000);
    expect(dojo.worldToyCooldownTicks).toBe(899);
    // Second immediate use blocked by cooldown
    expect(dojo.useWorldToy()).toMatchObject({ used: false, blockedReason: 'on_cooldown' });

    // V34 Dojo blocks World Toy cleanly
    const dojo34 = new CombatSimulation(core, 35501, 34);
    expect(dojo34.useWorldToy()).toMatchObject({ used: false, blockedReason: 'rules_locked' });

    // 2. Dungeon useConsumable(6) / useWorldToy() + Remy's Kiss untouched + Room-Gate Snapshot + enterRoom + useReviveCoin
    const { run, profile } = makeDungeonSingleEnemy('weapon_master', 35502, 35);
    run.player.hp = 10_000;
    run.player.maxHp = 10_000;
    run.player.statuses = [makePetrifyStatus(1)];
    const dHashBefore = run.computeArenaStateHash();
    const msg = run.useConsumable(6);
    expect(msg).toContain('净化铃');
    expect(profile.consumables.worldToy).toBe(2);
    expect(run.worldToyCooldownTicks).toBe(900);
    expect(run.statusCleanseImmunityUntil).toBe(run.tick + 600);
    expect(run.events.some((ev) => ev.vfxType === 'world_toy_cleanse')).toBe(true);
    expect(run.computeArenaStateHash()).not.toBe(dHashBefore);
    run.step(EMPTY);
    expect(run.player.hp).toBe(10_000); // 0% petrify shatter!
    expect(run.worldToyCooldownTicks).toBe(899);
    expect(run.getV35ClassMechanicSnapshot()).toMatchObject({
      worldToyCount: 2,
      worldToyCooldownTicks: 899,
      cleanseImmunityTicks: 599,
    });

    // Room-Gate Snapshot preserves worldToyCooldownTicks across suspend/resume
    const snap = run.buildRoomSnapshot();
    expect(snap.worldToyCooldownTicks).toBe(899);
    const restored = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: structuredClone(profile),
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35502,
      resumeSnapshot: snap,
      weaponRules: 35,
    });
    expect(restored.worldToyCooldownTicks).toBe(899);

    // enterRoom preserves worldToyCooldownTicks (while clearing statusCleanseImmunityUntil per A-6)
    const nextCoord = world.dungeonById.lorien_1.rooms[1]!.coord;
    restored.enterRoom(nextCoord, 'west');
    expect(restored.worldToyCooldownTicks).toBe(899);
    expect(restored.statusCleanseImmunityUntil).toBe(0);

    // useReviveCoin resets worldToyCooldownTicks to 0
    restored.status = 'player_dead';
    restored.revivesRemaining = 2;
    expect(restored.useReviveCoin()).toBe(true);
    expect(restored.worldToyCooldownTicks).toBe(0);

    // Remy's Kiss (slot 1) remains 35% heal + 360t cleanse immunity untouched
    restored.player.hp = 5_000;
    restored.player.maxHp = 10_000;
    restored.player.statuses = [makeCurseStatus(200)];
    const remiMsg = restored.useConsumable(1);
    expect(remiMsg).toContain('旅者的甘露');
    expect(restored.player.hp).toBe(8_500);
    expect(restored.statusCleanseImmunityUntil).toBe(restored.tick + 360);

    // 3. Arena & Death Tower forbid World Toy with zero consumption
    const arenaProfile = createStarterProfile(world.gearPool, 'weapon_master');
    arenaProfile.level = 85;
    const arenaRun = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: arenaProfile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 35503,
      isArenaMatch: true,
      weaponRules: 35,
    });
    expect(arenaRun.useWorldToy()).toMatchObject({ used: false, blockedReason: 'forbidden_mode', consumed: 0 });
    expect(arenaProfile.consumables.worldToy).toBe(3);

    const towerProfile = createStarterProfile(world.gearPool, 'weapon_master');
    towerProfile.level = 85;
    const towerRun = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: towerProfile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 35504,
      isDeathTower: true,
      towerFloor: 1,
      weaponRules: 35,
    });
    expect(towerRun.useWorldToy()).toMatchObject({ used: false, blockedReason: 'forbidden_mode', consumed: 0 });
    expect(towerRun.useConsumable(6)).toContain('暮钟塔禁用');
    expect(towerProfile.consumables.worldToy).toBe(3);
  });
});

describe('V35 WS-D P2 · Anchored Boss Buildup Snapshot & 30/60/120/144Hz Determinism', () => {
  it('exposes deterministic Boss status buildup snapshots in fixed canonical order across BOTH Dojo and Dungeon', () => {
    // 1. Pure builder ignores 0 values and enforces fixed status order regardless of insertion order
    const st = createBossStatusBuildupStateV34();
    st.meters.stun = 40;
    st.meters.freeze = 80;
    st.meters.petrify = 0;
    expect(buildEnemyStatusBuildupSnapshotV35(st)).toEqual([
      { status: 'freeze', value: 80, threshold: ANCHORED_BOSS_BUILDUP_THRESHOLD_V34 },
      { status: 'stun', value: 40, threshold: ANCHORED_BOSS_BUILDUP_THRESHOLD_V34 },
    ]);
    expect(buildEnemyStatusBuildupSnapshotV35(undefined)).toEqual([]);

    // 2. Dojo live anchored Boss buildup -> 40 -> decays to 36 after 60t
    const dojo = new CombatSimulation(core, 35601, 35);
    dojo.switchClass('asura');
    dojo.spawnTarget('dojo_void_ferman');
    dojo.aiAttackEnabled = false;
    dojo.player.x = 460;
    dojo.player.y = 390;
    dojo.player.facing = 1;
    dojo.enemy.x = 520;
    dojo.enemy.y = 390;
    dojo.enemy.def = { ...dojo.enemy.def, statusResistByType: { freeze: 0 } };
    expect(dojo.getEnemyStatusBuildupSnapshot()).toEqual([]);
    dojo.step({ ...EMPTY, quickSlots: { D: true } });
    for (let t = 0; t < 25; t++) dojo.step(EMPTY);
    const dojoSnap = dojo.getEnemyStatusBuildupSnapshot();
    expect(dojoSnap.length).toBe(1);
    expect(dojoSnap[0]!.status).toBe('freeze');
    expect(dojoSnap[0]!.threshold).toBe(100);
    expect(dojoSnap[0]!.value).toBeGreaterThanOrEqual(40);

    // 3. Dungeon live anchored Boss buildup (default Boss selector + explicit enemyUid)
    const { run, enemy } = makeDungeonSingleEnemy('asura', 35602, 35);
    enemy.def = {
      ...enemy.def,
      tier: 'boss',
      anchored: true,
      statusResistByType: { freeze: 0 },
    };
    enemy.toughness = createToughnessState(200, 3.5, 2.0, 9999);
    expect(run.getEnemyStatusBuildupSnapshot()).toEqual([]);
    run.step({ ...EMPTY, quickSlots: { D: true } });
    for (let t = 0; t < 25; t++) run.step(EMPTY);
    const dungSnap = run.getEnemyStatusBuildupSnapshot();
    expect(dungSnap).toEqual(run.getEnemyStatusBuildupSnapshot(enemy.uid));
    expect(dungSnap.length).toBe(1);
    expect(dungSnap[0]!.status).toBe('freeze');
    expect(dungSnap[0]!.threshold).toBe(100);
    expect(dungSnap[0]!.value).toBeGreaterThanOrEqual(40);
    expect(run.getEnemyStatusBuildupSnapshot(999999)).toEqual([]);
  });

  it('maintains bit-exact 30/60/120/144Hz determinism across V35 Curse shred, World Toy, and Boss buildup', () => {
    const runDojoAtHz = (hz: 30 | 60 | 120 | 144) => {
      const sim = new CombatSimulation(core, 35701, 35);
      sim.switchClass('asura');
      sim.spawnTarget('dojo_void_ferman');
      sim.aiAttackEnabled = false;
      sim.player.x = 460;
      sim.player.y = 390;
      sim.player.facing = 1;
      sim.enemy.x = 520;
      sim.enemy.y = 390;
      sim.enemy.statuses.push(makeCurseStatus(600));
      sim.player.statuses = [makePetrifyStatus(15)];

      const frameDt = 1 / hz;
      let acc = 0;
      const hashes: string[] = [];
      while (sim.tick < 90) {
        acc += frameDt;
        while (acc >= FIXED_DT - 1e-9 && sim.tick < 90) {
          if (sim.tick === 3) sim.useWorldToy();
          const inp = sim.tick === 10 ? { ...EMPTY, quickSlots: { D: true } } : EMPTY;
          sim.step(inp);
          hashes.push(sim.computeStateHash());
          acc -= FIXED_DT;
        }
      }
      return {
        finalHash: sim.computeStateHash(),
        hashes,
        toyCd: sim.worldToyCooldownTicks,
        buildup: sim.getEnemyStatusBuildupSnapshot(),
      };
    };

    const ref60 = runDojoAtHz(60);
    expect(ref60.toyCd).toBe(900 - (90 - 3));
    for (const hz of [30, 120, 144] as const) {
      expect(runDojoAtHz(hz), `V35 Dojo ${hz}Hz`).toEqual(ref60);
    }
  });
});
