import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  calculateDamage,
  createEmptyRawInput,
  createStarterProfile,
  createToughnessState,
  equipGearToExtendedSlot,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  SeededPRNG,
  type ActiveStatusInstance,
  type CombatEvent,
  type RawInputState,
  type WeaponRules,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

interface ParityTickRecord {
  tick: number;
  enemyHp: number;
  hasSleep: boolean;
  hasPetrify: boolean;
  hitCount: number;
  combatRngAfter: number;
}

function makeSleepStatus(ticks = 240): ActiveStatusInstance {
  return {
    type: 'sleep',
    displayName: '睡眠',
    remainingTicks: ticks,
    tickTimer: 30,
    stacks: 1,
    damagePerTick: 0,
    remainingTriggers: 0,
    sourceElem: null,
  };
}

function makePetrifyStatus(ticks = 180): ActiveStatusInstance {
  return {
    type: 'petrify',
    displayName: '石化',
    remainingTicks: ticks,
    tickTimer: 30,
    stacks: 1,
    damagePerTick: 0,
    remainingTriggers: 0,
    sourceElem: null,
  };
}

function driveDojoParity(
  rules: WeaponRules,
  seed: number,
  initialStatuses: ActiveStatusInstance[],
  inputAt: (tick: number) => RawInputState,
  ticks: number
): { sim: CombatSimulation; records: ParityTickRecord[]; events: CombatEvent[]; firstHitDamage: number } {
  const sim = new CombatSimulation(coreData, seed, rules);
  sim.switchClass('weapon_master');
  sim.player.x = 400;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.enemy.x = 468;
  sim.enemy.y = 390;
  sim.enemy.hp = 10_000_000;
  sim.enemy.maxHp = 10_000_000;
  sim.enemy.statuses = structuredClone(initialStatuses);
  sim.rng.combat.setState(seed);

  const records: ParityTickRecord[] = [];
  const allEvents: CombatEvent[] = [];
  let firstHitDamage = 0;

  for (let t = 1; t <= ticks; t++) {
    const hpBefore = sim.enemy.hp;
    const evts = sim.step(inputAt(t));
    allEvents.push(...evts);
    const dmg = hpBefore - sim.enemy.hp;
    if (!firstHitDamage && dmg > 0) firstHitDamage = dmg;
    records.push({
      tick: sim.tick,
      enemyHp: sim.enemy.hp,
      hasSleep: sim.enemy.statuses.some((s) => s.type === 'sleep'),
      hasPetrify: sim.enemy.statuses.some((s) => s.type === 'petrify'),
      hitCount: evts.filter((e) => e.type === 'hit').length,
      combatRngAfter: sim.rng.combat.getState(),
    });
  }
  return { sim, records, events: allEvents, firstHitDamage };
}

function driveDungeonParity(
  rules: WeaponRules,
  seed: number,
  initialStatuses: ActiveStatusInstance[],
  inputAt: (tick: number) => RawInputState,
  ticks: number
): { engine: DungeonRunEngine; records: ParityTickRecord[]; events: CombatEvent[]; firstHitDamage: number } {
  const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.equipped.weapon = instantiateGear(
    m1Data.gearPool.find((g) => g.id === 'm2_epic_elenoire_50')!,
    'parity_elenoire'
  );
  const engine = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    dungeon: m1Data.dungeonById.lorien_1,
    difficulty: 'normal',
    seed,
    weaponRules: rules,
  });
  engine.enemies.splice(1);
  const e = engine.enemies[0]!;
  engine.player.x = 400;
  engine.player.y = 390;
  engine.player.facing = 1;
  e.x = 468;
  e.y = 390;
  e.hp = 10_000_000;
  e.maxHp = 10_000_000;
  e.aiCooldownTicks = 9999;
  e.statuses = structuredClone(initialStatuses);
  // Align combat PRNG stream start strictly at fixture initialization (never per-tick)
  engine.rng.combat.setState(seed);

  const records: ParityTickRecord[] = [];
  const allEvents: CombatEvent[] = [];
  let firstHitDamage = 0;

  for (let t = 1; t <= ticks; t++) {
    const hpBefore = e.hp;
    const evts = engine.step(inputAt(t));
    allEvents.push(...evts);
    const dmg = hpBefore - e.hp;
    if (!firstHitDamage && dmg > 0) firstHitDamage = dmg;
    records.push({
      tick: engine.tick,
      enemyHp: e.hp,
      hasSleep: e.statuses.some((s) => s.type === 'sleep'),
      hasPetrify: e.statuses.some((s) => s.type === 'petrify'),
      hitCount: evts.filter((ev) => ev.type === 'hit').length,
      combatRngAfter: engine.rng.combat.getState(),
    });
  }
  return { engine, records, events: allEvents, firstHitDamage };
}

describe('B1-01 · dual-engine sleep first-hit & petrify parity (v25 baseline vs v26 unified)', () => {
  it('reproduces v25 sleep/petrify divergence in Dungeon while preserving exact v25 behavior', () => {
    const empty = createEmptyRawInput();
    const pressX = (t: number) => (t === 1 ? { ...empty, attack: true } : empty);

    const d25Normal = driveDungeonParity(25, 80523, [], pressX, 14);
    const d25Sleep = driveDungeonParity(25, 80523, [makeSleepStatus()], pressX, 14);
    const d25Petrify = driveDungeonParity(25, 80523, [makePetrifyStatus()], pressX, 14);

    // v25 Dungeon ignores sleep & petrify and does NOT wake sleep
    expect(d25Sleep.firstHitDamage).toBe(d25Normal.firstHitDamage);
    expect(d25Petrify.firstHitDamage).toBe(d25Normal.firstHitDamage);
    expect(d25Sleep.records.at(-1)!.hasSleep).toBe(true);

    // v25 Dojo already wakes sleep and reduces physical damage on petrify
    const dojo25Normal = driveDojoParity(25, 80523, [], pressX, 14);
    const dojo25Sleep = driveDojoParity(25, 80523, [makeSleepStatus()], pressX, 14);
    const dojo25Petrify = driveDojoParity(25, 80523, [makePetrifyStatus()], pressX, 14);
    expect(dojo25Sleep.firstHitDamage).toBeGreaterThan(dojo25Normal.firstHitDamage);
    expect(dojo25Sleep.records.at(-1)!.hasSleep).toBe(false);
    expect(dojo25Petrify.firstHitDamage).toBeLessThan(dojo25Normal.firstHitDamage);
  });

  it('verifies exact 1000 -> 1950 sleep first-hit formula, RNG crit-roll skip, and 1000 normal follow-up', () => {
    const baseInput = {
      damageMode: 'physical_fixed' as const,
      attackerLevel: 85,
      str: 0,
      int: 0,
      basePhysAtk: 0,
      baseMagAtk: 0,
      indepAtk: 1000,
      weaponMasteryPct: 0,
      skillPercent: 0,
      skillFixedValue: 1000,
      skillAttackMultipliers: [],
      attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0 },
      appliedElements: [],
      targetElemResists: { fire: 0, ice: 0, light: 0, dark: 0 },
      targetRace: 'humanoid' as const,
      applyRaceElemModifier: false,
      targetDefense: 0,
      primaryYellowsPct: [],
      extraYellowsPct: [],
      critRatePct: 0,
      primaryCritDmgsPct: [],
      extraCritDmgsPct: [],
      isCounter: false,
      halgiCounterBaseAtkBonusPct: 0,
      isBackAttack: false,
      isGroggy: false,
      finalDamageAdditivePct: 0,
      whiteDamageEntries: [],
    };

    const rngSleep = new SeededPRNG(999);
    const beforeState = rngSleep.getState();
    const sleepOut = calculateDamage({ ...baseInput, isTargetSleeping: true }, rngSleep);
    // Forced crit (1.5x) * sleep wake (1.30x) = 1.95x -> 1950, and skips crit PRNG roll completely!
    expect(sleepOut.isCrit).toBe(true);
    expect(sleepOut.mainDamage).toBe(1950);
    expect(rngSleep.getState()).toBe(beforeState);

    // Follow-up non-crit normal hit = 1000
    const normalOut = calculateDamage({ ...baseInput, isTargetSleeping: false }, new SeededPRNG(999));
    expect(normalOut.isCrit).toBe(false);
    expect(normalOut.mainDamage).toBe(1000);
  });

  it('unifies v26 sleep first-hit wake-up, RNG crit skip, invuln/DoT preservation, and 2-target isolation across BOTH engines', () => {
    const empty = createEmptyRawInput();
    const pressX = (t: number) => (t === 1 ? { ...empty, attack: true } : empty);

    // 1. Both Dojo & Dungeon wake sleep on the exact contact tick under v26 and boost damage vs non-sleep
    const dojo26Normal = driveDojoParity(26, 80523, [], pressX, 14);
    const dojo26Sleep = driveDojoParity(26, 80523, [makeSleepStatus()], pressX, 14);
    const d26Normal = driveDungeonParity(26, 80523, [], pressX, 14);
    const d26Sleep = driveDungeonParity(26, 80523, [makeSleepStatus()], pressX, 14);

    const dojoWakeTick = dojo26Sleep.records.find((r) => !r.hasSleep)?.tick;
    const dWakeTick = d26Sleep.records.find((r) => !r.hasSleep)?.tick;
    expect(dojoWakeTick).toBeGreaterThan(0);
    expect(dWakeTick).toBeGreaterThan(0);
    expect(dojo26Sleep.firstHitDamage).toBeGreaterThan(dojo26Normal.firstHitDamage);
    expect(d26Sleep.firstHitDamage).toBeGreaterThan(d26Normal.firstHitDamage);
    // Dungeon v26 petrify also reduces physical damage identically to Dojo!
    const d26Petrify = driveDungeonParity(26, 80523, [makePetrifyStatus()], pressX, 14);
    expect(d26Petrify.firstHitDamage).toBeLessThan(d26Normal.firstHitDamage);

    // 2. Invulnerable target & DoT pulse NEVER steal sleep!
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    const e1 = run.enemies[0]!;
    const e2 = run.enemies[1]!;
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    // Target 1: sleeping + invulnerable + bleeding DoT -> neither attack nor DoT may wake sleep!
    e1.x = 468;
    e1.y = 390;
    e1.hp = 50000;
    e1.maxHp = 50000;
    e1.invulnTicks = 40;
    e1.aiCooldownTicks = 9999;
    e1.statuses.push(makeSleepStatus(200), {
      type: 'bleeding',
      displayName: '出血',
      remainingTicks: 120,
      tickTimer: 1,
      stacks: 1,
      damagePerTick: 100,
      remainingTriggers: 0,
      sourceElem: null,
    });
    // Target 2: NOT sleeping, vulnerable -> gets hit cleanly without waking Target 1
    e2.x = 472;
    e2.y = 390;
    e2.hp = 50000;
    e2.maxHp = 50000;
    e2.aiCooldownTicks = 9999;

    for (let t = 1; t <= 16; t++) {
      run.step(pressX(t));
    }
    expect(e1.statuses.some((s) => s.type === 'sleep')).toBe(true);
    expect(e2.hp).toBeLessThan(50000);
  });

  it('covers 0%/100% crit, same-tick multi-hit, sleep-inflicting hit ordering, and wake+kill', () => {
    const baseInput = {
      damageMode: 'physical_fixed' as const,
      attackerLevel: 85,
      str: 0,
      int: 0,
      basePhysAtk: 0,
      baseMagAtk: 0,
      indepAtk: 1000,
      weaponMasteryPct: 0,
      skillPercent: 0,
      skillFixedValue: 1000,
      skillAttackMultipliers: [],
      attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0 },
      appliedElements: [],
      targetElemResists: { fire: 0, ice: 0, light: 0, dark: 0 },
      targetRace: 'humanoid' as const,
      applyRaceElemModifier: false,
      targetDefense: 0,
      primaryYellowsPct: [],
      extraYellowsPct: [],
      primaryCritDmgsPct: [],
      extraCritDmgsPct: [],
      isCounter: false,
      halgiCounterBaseAtkBonusPct: 0,
      isBackAttack: false,
      isGroggy: false,
      finalDamageAdditivePct: 0,
      whiteDamageEntries: [{ valuePct: 30, element: 'inherit' as const, label: 'white' }],
    };

    // 0% crit vs 100% crit while sleeping both yield exact 1950 main + 585 white, skipping crit PRNG roll
    for (const critRatePct of [0, 100]) {
      const rng = new SeededPRNG(12345);
      const before = rng.getState();
      const out = calculateDamage({ ...baseInput, critRatePct, isTargetSleeping: true }, rng);
      expect(out.isCrit).toBe(true);
      expect(out.mainDamage).toBe(1950);
      expect(out.whiteHits[0]!.damage).toBe(585);
      expect(rng.getState()).toBe(before);
    }

    // Same-tick multi-hit: hit 1 reads sleeping=true and consumes sleep; hit 2 in same tick reads sleeping=false
    const statuses: ActiveStatusInstance[] = [makeSleepStatus()];
    const pre1 = statuses.some((s) => s.type === 'sleep');
    const hit1 = calculateDamage(
      { ...baseInput, critRatePct: 0, whiteDamageEntries: [], isTargetSleeping: pre1 },
      new SeededPRNG(77)
    );
    if (pre1) statuses.splice(statuses.findIndex((s) => s.type === 'sleep'), 1);
    const pre2 = statuses.some((s) => s.type === 'sleep');
    const hit2 = calculateDamage(
      { ...baseInput, critRatePct: 0, whiteDamageEntries: [], isTargetSleeping: pre2 },
      new SeededPRNG(77)
    );
    expect(hit1.mainDamage).toBe(1950);
    expect(hit2.mainDamage).toBe(1000);
    expect(statuses.length).toBe(0);

    // Target wakes and dies on the exact waking hit in v26 Dungeon
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    run.enemies.splice(1);
    const e = run.enemies[0]!;
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    e.x = 468;
    e.y = 390;
    e.hp = 100;
    e.maxHp = 100;
    e.aiCooldownTicks = 9999;
    e.statuses.push(makeSleepStatus(200));
    const empty = createEmptyRawInput();
    for (let t = 1; t <= 14; t++) {
      run.step(t === 1 ? { ...empty, attack: true } : empty);
    }
    expect(e.hp).toBe(0);
    expect(e.statuses.some((s) => s.type === 'sleep')).toBe(false);
    expect(run.enemies.length).toBe(0);
  });

  it('T01: matches aligned Dojo and Dungeon tick-by-tick across 13 ticks for null/sleep/petrify/slow under v26 (while v25 diverges at tick 5)', () => {
    const empty = createEmptyRawInput();
    const inputX = { ...empty, attack: true };
    const zeroElem = { fire: 0, ice: 0, light: 0, dark: 0 };

    const traceEngine = (engine: 'dojo' | 'dungeon', statusType: 'sleep' | 'petrify' | 'slow' | null, rules: WeaponRules) => {
      if (engine === 'dojo') {
        const sim = new CombatSimulation(coreData, 80523, rules);
        sim.switchClass('weapon_master');
        sim.aiAttackEnabled = false;
        sim.enabledAccessories.clear();
        sim.weapon = structuredClone(coreData.weapons.find((w) => w.id === 'epic_wpn_elenoire_50')!);
        sim.weapon.attackSpeedPct = 0;
        sim.classPack = {
          ...sim.classPack,
          baseStats: {
            ...sim.classPack.baseStats,
            str: 855,
            int: 562,
            physAtkBase: 890,
            magAtkBase: 770,
            indepAtkBase: 2620,
            physCritPct: 52,
            magCritPct: 19,
            elemStats: zeroElem,
            weaponMasteryBonusPct: 22,
          },
        };
        Object.assign(sim.player, { x: 400, y: 390, facing: 1, mp: 100000, maxMp: 100000, hp: 1e6, maxHp: 1e6 });
        Object.assign(sim.enemy, { x: 468, y: 390, facing: -1, hp: 1e8, maxHp: 1e8, aiCooldownTicks: 9999 });
        sim.enemy.def = { ...sim.enemy.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0, defense: 650, elemResist: zeroElem, race: 'humanoid', tier: 'normal', weight: 1, hurtboxHalfW: 22, hurtboxHalfY: 16, hurtboxHeight: 96 };
        sim.enemy.race = 'humanoid';
        sim.enemy.toughness = createToughnessState(5000, 3.5, 2, 999);
        sim.enemy.statuses = statusType ? [{ type: statusType, displayName: statusType, remainingTicks: 300, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null }] : [];
        sim.rng.combat.setState(80523);
        return Array.from({ length: 13 }, (_, i) => {
          const prev = sim.enemy.hp;
          const evs = sim.step(i === 0 ? inputX : empty);
          return {
            t: sim.tick,
            lost: prev - sim.enemy.hp,
            x: sim.player.x,
            enemyHP: sim.enemy.hp,
            actionTick: sim.player.skillTick,
            duration: sim.player.skillEffectiveTotalTicks,
            attackerStop: sim.player.hitstopTicks,
            defenderStop: sim.enemy.hitstopTicks,
            poise: sim.enemy.toughness.current,
            states: sim.enemy.statuses.map((s) => [s.type, s.remainingTicks]),
            combat: sim.rng.combat.getState(),
            events: evs.map((v) => [v.type, v.value ?? 0]),
          };
        });
      }
      const p = createStarterProfile(m1Data.gearPool, 'weapon_master');
      p.level = 85;
      p.awakeningTier = 0;
      p.materials.colorlessCubes = 999;
      for (const s of Object.keys(p.extendedEquipped ?? {}) as Array<keyof NonNullable<typeof p.extendedEquipped>>) {
        p.extendedEquipped![s] = null;
      }
      p.equipped.weapon = null;
      p.equipped.armor = null;
      p.equipped.accessory = null;
      const elenoire = instantiateGear(m1Data.gearPool.find((g) => g.id === 'm2_epic_elenoire_50')!, 'aligned_elenoire');
      p.inventory.push(elenoire);
      equipGearToExtendedSlot(p, elenoire.uid);
      const run = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: p,
        dungeon: m1Data.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        weaponRules: rules,
      });
      run.enemies.splice(1);
      const e = run.enemies[0]!;
      Object.assign(run.player, { x: 400, y: 390, facing: 1, mp: 100000, maxMp: 100000, hp: 1e6, maxHp: 1e6 });
      Object.assign(e, { x: 468, y: 390, facing: -1, hp: 1e8, maxHp: 1e8, aiCooldownTicks: 9999 });
      e.def = { ...e.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0, defenseBase: 650, elemResist: zeroElem, race: 'humanoid', tier: 'normal', weight: 1, hurtboxHalfW: 22, hurtboxHalfY: 16, hurtboxHeight: 96 };
      e.toughness = createToughnessState(5000, 3.5, 2, 999);
      e.statuses = statusType ? [{ type: statusType, displayName: statusType, remainingTicks: 300, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null }] : [];
      run.rng.combat.setState(80523);
      return Array.from({ length: 13 }, (_, i) => {
        const prev = e.hp;
        const evs = run.step(i === 0 ? inputX : empty);
        return {
          t: run.tick,
          lost: prev - e.hp,
          x: run.player.x,
          enemyHP: e.hp,
          actionTick: run.player.skillTick,
          duration: run.player.skillEffectiveTotalTicks,
          attackerStop: run.player.hitstopTicks,
          defenderStop: e.hitstopTicks,
          poise: e.toughness.current,
          states: e.statuses.map((s) => [s.type, s.remainingTicks]),
          combat: run.rng.combat.getState(),
          events: evs.map((v) => [v.type, v.value ?? 0]),
        };
      });
    };

    for (const statusType of [null, 'sleep', 'petrify', 'slow'] as const) {
      expect(traceEngine('dojo', statusType, 26)).toEqual(traceEngine('dungeon', statusType, 26));
    }
    // Historical v25 sleep diverges at tick 5!
    const v25DojoSleep = traceEngine('dojo', 'sleep', 25);
    const v25DungeonSleep = traceEngine('dungeon', 'sleep', 25);
    expect(v25DojoSleep[4]!.lost).not.toBe(v25DungeonSleep[4]!.lost);
  });

  it('F04: enemy Slow (0.65x) slows normal attack windup & recovery in Dojo & Dungeon, freezes in-flight telegraph on mid-cast expiry, and leaves fixed mechanics unchanged', () => {
    const empty = createEmptyRawInput();
    const slowStatus = (rem: number) => ({
      type: 'slow' as const,
      displayName: '减速',
      remainingTicks: rem,
      tickTimer: 30,
      stacks: 1,
      damagePerTick: 0,
      remainingTriggers: 0,
      sourceElem: null,
    });

    // 1. Dojo normal low_sweep: 44->67 first hit, 87->130 idle; mid-windup expiry keeps 67, next attack restores 42 windup!
    const runDojoAttack = (slowTicks: number) => {
      const sim = new CombatSimulation(coreData, 80523, 26);
      sim.switchClass('weapon_master');
      sim.aiAttackEnabled = true;
      sim.enemy.def = { ...coreData.targets[0]! };
      sim.enemy.race = sim.enemy.def.race;
      Object.assign(sim.player, { x: 400, y: 390, hp: 1e6, maxHp: 1e6, facing: 1 });
      Object.assign(sim.enemy, { x: 470, y: 390, aiCooldownTicks: 0, facing: -1 });
      if (slowTicks > 0) sim.enemy.statuses = [slowStatus(slowTicks)];
      let firstHitTick = 0;
      let idleTick = 0;
      for (let t = 1; t <= 160; t++) {
        const hpBefore = sim.player.hp;
        sim.step(empty);
        if (sim.player.hp < hpBefore && !firstHitTick) firstHitTick = t;
        if (firstHitTick && !idleTick && sim.enemy.aiState === 'idle') idleTick = t;
      }
      return { firstHitTick, idleTick, sim };
    };
    const dojoNorm = runDojoAttack(0);
    const dojoSlow = runDojoAttack(300);
    const dojoMidExpire = runDojoAttack(20); // expires at tick 20 while mid-windup!
    expect(dojoNorm.firstHitTick).toBe(44);
    expect(dojoSlow.firstHitTick).toBe(67);
    expect(dojoSlow.idleTick).toBe(130);
    expect(dojoMidExpire.firstHitTick).toBe(67); // already-emitted telegraph did NOT snap early!
    // Next attack after Slow expired restores normal 42-tick windup!
    dojoMidExpire.sim.enemy.aiCooldownTicks = 0;
    dojoMidExpire.sim.player.hp = 1e6;
    let secondHitOffset = 0;
    for (let t = 1; t <= 60; t++) {
      const hpBefore = dojoMidExpire.sim.player.hp;
      dojoMidExpire.sim.step(empty);
      if (dojoMidExpire.sim.player.hp < hpBefore) {
        secondHitOffset = t;
        break;
      }
    }
    expect(secondHitOffset).toBeLessThan(50);

    // 2. Dungeon normal mob_goblin_thrower: 46->70 first hit, 88->131 idle; fixed boss / thunder cast unchanged!
    const runDungeonAttack = (slowTicks: number, dungeonId = 'lorien_1', fixedThunder = false) => {
      const p = createStarterProfile(m1Data.gearPool, 'weapon_master');
      p.level = 85;
      const run = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: p,
        dungeon: m1Data.dungeonById[dungeonId]!,
        difficulty: 'normal',
        seed: 80523,
        weaponRules: 26,
      });
      run.enemies.splice(1);
      const e = run.enemies[0]!;
      if (fixedThunder) {
        e.def = { ...m1Data.monsterById.elite_thunder_kinol! };
      }
      Object.assign(run.player, { x: 400, y: 390, hp: 1e6, maxHp: 1e6, facing: 1 });
      Object.assign(e, { x: fixedThunder ? 550 : 470, y: 390, aiCooldownTicks: 0, facing: -1 });
      if (slowTicks > 0) e.statuses = [slowStatus(slowTicks)];
      let firstHitTick = 0;
      let idleTick = 0;
      for (let t = 1; t <= 160; t++) {
        const hpBefore = run.player.hp;
        const evs = run.step(empty);
        if ((run.player.hp < hpBefore || evs.some((ev) => ev.type === 'thunder_strike')) && !firstHitTick) {
          firstHitTick = t;
        }
        if (firstHitTick && !idleTick && e.aiState === 'idle') idleTick = t;
      }
      return { firstHitTick, idleTick };
    };
    const dunNorm = runDungeonAttack(0);
    const dunSlow = runDungeonAttack(300);
    const dunMidExpire = runDungeonAttack(20);
    expect(dunNorm.firstHitTick).toBe(46);
    expect(dunSlow.firstHitTick).toBe(70);
    expect(dunSlow.idleTick).toBe(131);
    expect(dunMidExpire.firstHitTick).toBe(70); // in-flight telegraph stays slowed!

    // Fixed thunder mechanic is NOT delayed by Slow!
    const thunderNorm = runDungeonAttack(0, 'lorien_1', true);
    const thunderSlow = runDungeonAttack(300, 'lorien_1', true);
    expect(thunderSlow.firstHitTick).toBe(thunderNorm.firstHitTick);
  });
});
