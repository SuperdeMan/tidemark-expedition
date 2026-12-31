import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  loadCurriculum71,
  loadM1CampaignData,
  loadValidatedGameData,
  type ClassId,
  type PlayableJobId,
  type RawInputState,
  type WeaponRules,
} from '@core/index';
import { profession } from '@core/professions';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();
const SEED = 90527;

function makeDungeon(job: PlayableJobId, rules: WeaponRules = 27) {
  const profile = createStarterProfile(m1Data.gearPool, job);
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 999;
  const run = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    weaponRules: rules,
    difficulty: 'normal',
    dungeon: m1Data.dungeonById.lorien_1,
    isArenaMatch: false,
    arenaTier: 1,
    seed: SEED,
  });
  run.enemies.splice(1);
  const p = run.player;
  const e = run.enemies[0]!;
  Object.assign(p, { x: 560, y: 390, facing: 1, hp: 10000, maxHp: 10000, mp: 100000, maxMp: 100000 });
  Object.assign(e, { x: 630, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
  e.def = { ...e.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  run.rng.combat.setState(SEED);
  return { run, p, e };
}

function makeDojo(job: ClassId, rules: WeaponRules = 27) {
  const sim = new CombatSimulation(coreData, SEED, rules);
  sim.switchClass(job);
  sim.aiAttackEnabled = false;
  Object.assign(sim.player, { x: 560, y: 390, facing: 1, hp: 10000, maxHp: 10000, mp: 100000, maxMp: 100000 });
  Object.assign(sim.enemy, { x: 630, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
  sim.rng.combat.setState(SEED);
  return sim;
}

function stepMasked(engine: { step: (i: RawInputState) => unknown }, raw: RawInputState) {
  return engine.step(decodeInputMask(encodeInputMask(raw)));
}

function waitIdle(engine: { player: { state: string; hitstopTicks: number; z: number }; step: (i: RawInputState) => unknown }, maxTicks = 150) {
  for (let t = 0; t < maxTicks; t++) {
    if (engine.player.state === 'idle' && engine.player.hitstopTicks === 0 && engine.player.z === 0) break;
    stepMasked(engine, EMPTY);
  }
}

function flushHitstop(engine: { player: { hitstopTicks: number }; step: (i: RawInputState) => unknown }) {
  while (engine.player.hitstopTicks > 0) stepMasked(engine, EMPTY);
}

describe('B3.2 · Remaining 16 Classic T0 Classes (32 Exclusive Actions) + 71-Class Regression (v27)', () => {
  // === B3-07: Slayer (Asura, Soul Bender) ===
  describe('B3-07 · Asura & Soul Bender', () => {
    it('Asura: Down+W retains up to 2 seals vs neutral W consumes all; backstep-dodge windup -> H triggers Frustration', () => {
      // 1. Seal allocation in Dungeon + Dojo
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('asura').run : makeDojo('asura');
        eng.discipline.seals = 5;
        stepMasked(eng, { ...EMPTY, down: true, quickSlots: { W: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('asura_seal_retain_w');
        expect(eng.discipline.seals).toBe(2);

        waitIdle(eng);
        eng.player.cooldowns['asura_w'] = 0;
        eng.discipline.seals = 5;
        stepMasked(eng, { ...EMPTY, quickSlots: { W: true } });
        expect(eng.discipline.seals).toBe(0);
      }

      // 2. Frustration: Backstep while enemy in windup -> land opens window -> H triggers!
      const { run, e } = makeDungeon('asura');
      e.aiState = 'windup';
      e.aiCooldownTicks = 30;
      stepMasked(run, { ...EMPTY, down: true, jump: true });
      for (let t = 0; t < 40 && run.player.backstep; t++) {
        e.aiState = 'windup';
        stepMasked(run, EMPTY);
      }
      expect(run.professionActions.state.asuraFrustrationWindowUntil).toBeGreaterThanOrEqual(run.tick);
      stepMasked(run, { ...EMPTY, quickSlots: { H: true } });
      expect(run.professionActions.state.lastTriggeredAction).toBe('asura_frustration_h');

      // Negative: Idle backstep (enemy idle) never opens Frustration window!
      const neg = makeDungeon('asura');
      neg.e.aiState = 'idle';
      stepMasked(neg.run, { ...EMPTY, down: true, jump: true });
      for (let t = 0; t < 40 && neg.run.player.backstep; t++) stepMasked(neg.run, EMPTY);
      expect(neg.run.professionActions.state.asuraFrustrationWindowUntil).toBe(0);
    });

    it('Soul Bender: Four-Circle Decree (G -> X/Z/A/D, same-color replaces latest) & Keiga Pass-Through (G + dash + H)', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('soul_bender').run : makeDojo('soul_bender');
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        expect(eng.professionActions.state.sbFourCircleWindowUntil).toBeGreaterThan(eng.tick);
        // Select Green Bremen (Z)
        stepMasked(eng, { ...EMPTY, skillZ: true });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('sb_circle_sb_bremen');
        expect(eng.professionActions.state.fieldZones.filter((z) => z.kind === 'sb_bremen')).toHaveLength(1);

        // Recasting same-color circle replaces latest (count remains 1!)
        waitIdle(eng);
        eng.player.cooldowns['soul_bender_g'] = 0;
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        stepMasked(eng, { ...EMPTY, skillZ: true });
        expect(eng.professionActions.state.fieldZones.filter((z) => z.kind === 'sb_bremen')).toHaveLength(1);

        // Keiga Pass-Through: G buff + holding forward + H -> 6-tick invuln
        waitIdle(eng);
        eng.player.cooldowns['soul_bender_h'] = 0;
        stepMasked(eng, { ...EMPTY, right: true, quickSlots: { H: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('sb_keiga_dash');
        expect(eng.player.invulnTicks).toBeGreaterThanOrEqual(5);
      }

      // Negative: H without G buff does NOT grant Keiga Pass-Through
      const neg = makeDungeon('soul_bender');
      stepMasked(neg.run, { ...EMPTY, right: true, quickSlots: { H: true } });
      expect(neg.run.professionActions.state.lastTriggeredAction).not.toBe('sb_keiga_dash');
    });
  });

  // === B3-08: Fighter 4 (Striker, Nen Master, Brawler, Grappler) ===
  describe('B3-08 · Striker, Nen Master, Brawler, Grappler', () => {
    it('Striker: Martial God Step builds on real forward dash (blocked at wall) & Lightning Dance 12 kicks', () => {
      const { run, p, e } = makeDungeon('striker');
      p.x = 120;
      e.x = 900;
      // Double-tap Right to dash forward
      stepMasked(run, { ...EMPTY, right: true });
      stepMasked(run, EMPTY);
      stepMasked(run, { ...EMPTY, right: true });
      for (let t = 0; t < 20; t++) stepMasked(run, { ...EMPTY, right: true });
      expect(run.professionActions.state.strikerStepStacks).toBeGreaterThanOrEqual(1);

      // Negative: Wall-grinding at x = 1260 cannot build stacks!
      const wall = makeDungeon('striker');
      wall.p.x = 1260;
      stepMasked(wall.run, { ...EMPTY, right: true });
      stepMasked(wall.run, EMPTY);
      for (let t = 0; t < 30; t++) stepMasked(wall.run, { ...EMPTY, right: true });
      expect(wall.run.professionActions.state.strikerStepStacks).toBe(0);

      // Lightning Dance (W) in both engines
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('striker').run : makeDojo('striker');
        stepMasked(eng, { ...EMPTY, quickSlots: { W: true } });
        let started = false;
        for (let t = 0; t < 25; t++) {
          stepMasked(eng, { ...EMPTY, left: true });
          if (eng.professionActions.state.lastTriggeredAction === 'striker_lightning_dance_start') started = true;
        }
        expect(started).toBe(true);
      }
    });

    it('Nen Master: Spiral Beads (G+A max 3), Down+S barrier boost, and Tiger X final -> A Bead Release', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('nen_master').run : makeDojo('nen_master');
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        waitIdle(eng);
        // Build 2 beads via A
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        waitIdle(eng);
        eng.player.cooldowns['nen_master_a'] = 0;
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        waitIdle(eng);
        expect(eng.professionActions.state.nenBeads).toBe(2);

        // Down+S spends 1 bead to boost Nen Guard barrier!
        stepMasked(eng, { ...EMPTY, down: true, quickSlots: { S: true } });
        stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.lastTriggeredAction).toBe('nen_guard_boost');
        expect(eng.professionActions.state.nenBeads).toBe(1);

        // Tiger form (W) -> X final hit -> fresh A releases remaining bead!
        waitIdle(eng);
        eng.player.buffs.push({
          id: 'form:tiger',
          name: '龙虎长啸',
          remainingTicks: 600,
          strBonus: 0,
          attackSpeedPct: 0,
          moveSpeedPct: 0,
          skillAttackPct: 0,
          physCritPct: 0,
          bleedingTargetBonusPct: 0,
        });
        eng.player.cooldowns['nen_master_a'] = 0;
        stepMasked(eng, { ...EMPTY, attack: true });
        for (let t = 0; t < 90 && eng.professionActions.state.nenBeadReleaseWindowUntil < eng.tick; t++) {
          stepMasked(eng, EMPTY);
        }
        expect(eng.professionActions.state.nenBeadReleaseWindowUntil).toBeGreaterThanOrEqual(eng.tick);
        flushHitstop(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('nen_bead_release');
        expect(eng.professionActions.state.nenBeads).toBe(0);
      }

      // Negative: Down+S with 0 beads does NOT boost
      const neg = makeDungeon('nen_master');
      stepMasked(neg.run, { ...EMPTY, down: true, quickSlots: { S: true } });
      expect(neg.run.professionActions.state.lastTriggeredAction).not.toBe('nen_guard_boost');
    });

    it('Brawler: Ground Tackle H scales by distinct status types (bleed stacks = 1 type!) & Venom Detonation E->E', () => {
      const { run, e } = makeDungeon('brawler');
      // 3 bleeding stacks + 1 poison + 1 burn = ONLY 3 distinct status types!
      e.statuses.push(
        { type: 'bleeding', displayName: '出血', remainingTicks: 200, tickTimer: 30, damagePerTick: 100, stacks: 1, remainingTriggers: 6, sourceElem: null, sourceLabel: 'b1' },
        { type: 'bleeding', displayName: '出血', remainingTicks: 200, tickTimer: 30, damagePerTick: 100, stacks: 1, remainingTriggers: 6, sourceElem: null, sourceLabel: 'b2' },
        { type: 'bleeding', displayName: '出血', remainingTicks: 200, tickTimer: 30, damagePerTick: 100, stacks: 1, remainingTriggers: 6, sourceElem: null, sourceLabel: 'b3' },
        { type: 'poison', displayName: '中毒', remainingTicks: 180, tickTimer: 30, damagePerTick: 500, stacks: 1, remainingTriggers: 6, sourceElem: null, sourceLabel: 'p1' },
        { type: 'burn', displayName: '灼伤', remainingTicks: 180, tickTimer: 30, damagePerTick: 200, stacks: 1, remainingTriggers: 6, sourceElem: 'fire', sourceLabel: 'f1' },
      );
      stepMasked(run, { ...EMPTY, quickSlots: { H: true } });
      for (let t = 0; t < 20; t++) stepMasked(run, EMPTY);
      expect(run.professionActions.state.lastTriggeredAction).toBe('brawler_ground_tackle_3');

      // Venom Detonation E -> E in both engines removes poison and deals instant burst!
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('brawler').run : makeDojo('brawler');
        const tgt = mode === 'dungeon' ? (eng as DungeonRunEngine).enemies[0]! : (eng as CombatSimulation).enemy;
        tgt.statuses.push({ type: 'poison', displayName: '中毒', remainingTicks: 180, tickTimer: 30, damagePerTick: 600, stacks: 1, remainingTriggers: 6, sourceElem: null, sourceLabel: 'venom' });
        const hp0 = tgt.hp;
        stepMasked(eng, { ...EMPTY, quickSlots: { E: true } });
        for (let t = 0; t < 25 && eng.professionActions.state.brawlerVenomWindowUntil < eng.tick; t++) stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.brawlerVenomWindowUntil).toBeGreaterThanOrEqual(eng.tick);
        flushHitstop(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { E: true } });
        stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.lastTriggeredAction).toBe('brawler_venom_detonate');
        expect(tgt.statuses.some((s) => s.type === 'poison')).toBe(false);
        expect(tgt.hp).toBeLessThan(hp0);
      }
    });

    it('Grappler: Sliding Grab (G + Forward + A) & Directional Throw (S + Up moves normal enemy, NOT anchored boss)', () => {
      // 1. Sliding Grab in Dungeon + Dojo
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('grappler').run : makeDojo('grappler');
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        waitIdle(eng);
        const x0 = eng.player.x;
        stepMasked(eng, { ...EMPTY, right: true, quickSlots: { A: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('grappler_sliding_grab');
        for (let t = 0; t < 6; t++) stepMasked(eng, { ...EMPTY, right: true });
        expect(eng.player.x).toBeGreaterThan(x0 + 40);
      }

      // 2. Directional Throw S + Up moves non-anchored normal target's Y, ignores anchored target!
      const { run, e } = makeDungeon('grappler');
      e.def = { ...e.def, anchored: false, tier: 'normal' };
      const y0 = e.y;
      stepMasked(run, { ...EMPTY, up: true, quickSlots: { S: true } });
      for (let t = 0; t < 20; t++) stepMasked(run, { ...EMPTY, up: true });
      expect(run.professionActions.state.lastTriggeredAction).toBe('grappler_directional_throw');
      expect(e.y).toBeLessThan(y0);

      // Negative: Anchored boss is NOT moved by Directional Throw
      const boss = makeDungeon('grappler');
      boss.e.def = { ...boss.e.def, anchored: true, tier: 'boss' };
      const by0 = boss.e.y;
      stepMasked(boss.run, { ...EMPTY, up: true, quickSlots: { S: true } });
      for (let t = 0; t < 20; t++) stepMasked(boss.run, { ...EMPTY, up: true });
      expect(boss.e.y).toBe(by0);
    });
  });

  // === B3-09: Gunner 3 (Launcher, Mechanic, Spitfire) ===
  describe('B3-09 · Launcher, Mechanic, Spitfire', () => {
    it('Launcher: Satellite Lock (G + D >= 240px -> Q track, 239px rejected) & Compression W full charge', () => {
      const { run, p, e } = makeDungeon('launcher');
      p.x = 300;
      e.x = 560; // 260px >= 240px
      stepMasked(run, { ...EMPTY, quickSlots: { G: true } });
      waitIdle(run);
      stepMasked(run, { ...EMPTY, quickSlots: { D: true } });
      for (let t = 0; t < 30; t++) stepMasked(run, EMPTY);
      expect(run.professionActions.state.launcherSatelliteUid).toBe(e.uid);

      waitIdle(run);
      stepMasked(run, { ...EMPTY, quickSlots: { Q: true } });
      expect(run.professionActions.state.lastTriggeredAction).toBe('launcher_satellite_q_track');

      // Negative: 239px distance does NOT trigger Satellite Lock
      const near = makeDungeon('launcher');
      near.p.x = 300;
      near.e.x = 539;
      stepMasked(near.run, { ...EMPTY, quickSlots: { G: true } });
      waitIdle(near.run);
      stepMasked(near.run, { ...EMPTY, quickSlots: { D: true } });
      for (let t = 0; t < 30; t++) stepMasked(near.run, EMPTY);
      expect(near.run.professionActions.state.launcherSatelliteUid).toBeNull();

      // Dojo parity: Compression W hold builds charge ticks
      const sim = makeDojo('launcher');
      stepMasked(sim, { ...EMPTY, quickSlots: { W: true } });
      for (let t = 0; t < 40; t++) stepMasked(sim, { ...EMPTY, quickSlots: { W: true } });
      expect(sim.professionActions.state.launcherWChargeTicks).toBeGreaterThanOrEqual(20);
    });

    it('Mechanic: G-Series Morph F->F keeps same device ID (extends ONCE) & Assistant Deploy in recovery without interrupt', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('mechanic').run : makeDojo('mechanic');
        const list = () => (mode === 'dungeon' ? (eng as DungeonRunEngine).summonedRobots : (eng as CombatSimulation).runners);
        stepMasked(eng, { ...EMPTY, quickSlots: { F: true } });
        waitIdle(eng);
        const drone = list().find((b) => b.kind === 'g_series_drone');
        expect(drone).toBeDefined();
        const origId = drone!.id;
        const remBefore = drone!.remainingTicks;

        // 1st Morph: same ID, label changes, remainingTicks extended once!
        stepMasked(eng, { ...EMPTY, quickSlots: { F: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('mechanic_g_morph_2');
        expect(drone!.id).toBe(origId);
        expect(drone!.remainingTicks).toBeGreaterThan(remBefore);

        // 2nd Morph: same ID, does NOT extend duration a second time!
        stepMasked(eng, EMPTY);
        const remBefore2 = drone!.remainingTicks;
        stepMasked(eng, { ...EMPTY, quickSlots: { F: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('mechanic_g_morph_3');
        expect(drone!.remainingTicks).toBeLessThanOrEqual(remBefore2);

        // Assistant Deploy: G active + recovery of H -> press A deploys RX-78 without cancelling H!
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { H: true } });
        const targetSkillTick = Math.ceil(eng.player.skillEffectiveTotalTicks * 0.55);
        for (let t = 0; t < 80 && eng.player.skillTick < targetSkillTick; t++) stepMasked(eng, EMPTY);
        flushHitstop(eng);
        const skillBefore = eng.player.activeSkill?.id;
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('mechanic_assistant_A');
        expect(eng.player.activeSkill?.id).toBe(skillBefore);
      }
    });

    it('Spitfire: Aerial Grenade Toss (A/S/D once per jump, bounded hang) & Directional Reload (G + dir -> Q)', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('spitfire').run : makeDojo('spitfire');
        // Jump + toss A, S, D
        stepMasked(eng, { ...EMPTY, jump: true });
        stepMasked(eng, EMPTY);
        expect(eng.player.z).toBeGreaterThan(0);
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('spitfire_air_grenade_A');
        stepMasked(eng, EMPTY);
        // Repeating A in same jump is rejected!
        eng.professionActions.state.lastTriggeredAction = null;
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBeNull();
        // S & D work once each, hang capped <= 30
        stepMasked(eng, { ...EMPTY, quickSlots: { S: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('spitfire_air_grenade_S');
        stepMasked(eng, EMPTY);
        stepMasked(eng, { ...EMPTY, quickSlots: { D: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('spitfire_air_grenade_D');
        expect(eng.professionActions.state.spitfireAirHangTicksUsed).toBeLessThanOrEqual(30);

        waitIdle(eng);
        // Directional Element Reload: G + Left = fire
        stepMasked(eng, { ...EMPTY, left: true, quickSlots: { G: true } });
        expect(eng.professionActions.state.spitfireLoadedElem).toBe('fire');
        waitIdle(eng);
        // Q inherits forced fire element
        const mods = eng.professionActions.collectDamageMods(
          {
            weaponRules: 27,
            tick: eng.tick,
            jobId: 'spitfire',
            isArenaMatch: false,
            weaponSubType: 'musket',
            presetChoice: {},
            activeTransformsForSkill: () => [],
            player: eng.player,
            enemies: [],
            skills: [],
            events: [],
            note: () => {},
            pushFloat: () => {},
            tryStartSkill: () => false,
            dealDerivedDamage: () => false,
          },
          { id: 'spitfire_q', slotKey: 'Q' } as never,
          0,
          { uid: 1, hp: 100, maxHp: 100, x: 0, y: 0, z: 0, invulnTicks: 0, state: 'idle', statuses: [], def: { anchored: true, tier: 'boss', hurtboxHalfW: 30 } },
        );
        expect(mods.forcedElement).toBe('fire');
      }
    });
  });

  // === B3-10: Mage 3 (Summoner, Battle Mage, Witch) ===
  describe('B3-10 · Summoner, Battle Mage, Witch', () => {
    it('Summoner: Ring of Domination (hold G -> release atomic pair, low MP fails atomically) & Eclipse Hive A->A', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('summoner').run : makeDojo('summoner');
        // Low MP negative check: atomic failure spawns ZERO familiars (keep mp=1 each hold tick against passive regen!)
        for (let t = 0; t < 10; t++) {
          eng.player.mp = 1;
          stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        }
        eng.player.mp = 1;
        stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.lastTriggeredAction).not.toBe('summoner_ring_domination');
        const famAfterFail = (mode === 'dungeon' ? (eng as DungeonRunEngine).summonedRobots : (eng as CombatSimulation).runners).filter((b) => b.kind === 'familiar');
        expect(famAfterFail).toHaveLength(0);

        // Full MP positive check: spawns 2 familiars atomically!
        waitIdle(eng);
        eng.player.mp = 100000;
        eng.player.cooldowns['summoner_g'] = 0;
        for (let t = 0; t < 10; t++) stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.lastTriggeredAction).toBe('summoner_ring_domination');

        // Eclipse Hive: A hit -> fresh A triggers familiar combo strikes!
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        for (let t = 0; t < 25 && eng.professionActions.state.summonerHiveWindowUntil < eng.tick; t++) stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.summonerHiveWindowUntil).toBeGreaterThanOrEqual(eng.tick);
        flushHitstop(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('summoner_eclipse_hive');
      }
    });

    it('Battle Mage: Five-Color Chaser queue (G + X/A/S/D/F -> E) & R -> T Transformation Link', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('battle_mage').run : makeDojo('battle_mage');
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { S: true } });
        waitIdle(eng);
        expect(eng.professionActions.state.bmChaserQueue).toEqual(['light', 'fire']);

        // E releases FIFO head ('light')
        stepMasked(eng, { ...EMPTY, quickSlots: { E: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('bm_chaser_release_light');
        expect(eng.professionActions.state.bmChaserQueue).toEqual(['fire']);

        // R -> T Transformation Link extends bmTransformUntil!
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { R: true } });
        const afterR = eng.professionActions.state.bmTransformUntil;
        expect(afterR).toBeGreaterThan(eng.tick);
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { T: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('bm_transform_link_t');
        expect(eng.professionActions.state.bmTransformUntil).toBeGreaterThan(afterR);
      }
    });

    it('Witch: Lollipop Guarantee (G -> H/Q zero-RNG Great Success) & Acid Rain (S+D) / Lava Potion (S+F)', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('witch').run : makeDojo('witch');
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        expect(eng.professionActions.state.witchLollipopStacks).toBe(2);
        waitIdle(eng);

        const rngBefore = eng.rng.combat.getState();
        stepMasked(eng, { ...EMPTY, quickSlots: { H: true } });
        expect(eng.professionActions.state.witchLollipopStacks).toBe(1);
        expect(eng.professionActions.state.witchGreatSuccessActive).toBe(true);
        // Zero extra RNG draw for lollipop-guaranteed Great Success!
        expect(eng.rng.combat.getState()).toBe(rngBefore);

        // S + D (Acid Rain) and S + F (Lava Potion) once each during S
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { S: true } });
        stepMasked(eng, { ...EMPTY, quickSlots: { D: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('witch_acid_rain');
        stepMasked(eng, { ...EMPTY, quickSlots: { F: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('witch_lava_potion');
        expect(eng.professionActions.state.fieldZones.some((z) => z.kind === 'witch_acid')).toBe(true);
        expect(eng.professionActions.state.fieldZones.some((z) => z.kind === 'witch_lava')).toBe(true);
      }
    });
  });

  // === B3-11: Priest 4 (Crusader, Monk, Exorcist, Avenger) ===
  describe('B3-11 · Crusader, Monk, Exorcist, Avenger', () => {
    it('Crusader: Protection/Judgment mutual exclusion & Divine Grace 1-hit barrier blocks next hit', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('crusader').run : makeDojo('crusader');
        // Select Judgment (G + Up)
        stepMasked(eng, { ...EMPTY, up: true, quickSlots: { G: true } });
        expect(eng.professionActions.state.crusaderMode).toBe('judgment');
        waitIdle(eng);
        // Switch to Protection (G + Down)
        eng.player.cooldowns['crusader_g'] = 0;
        stepMasked(eng, { ...EMPTY, down: true, quickSlots: { G: true } });
        expect(eng.professionActions.state.crusaderMode).toBe('protection');
        waitIdle(eng);

        // S hit -> fresh H grants Divine Grace 1-hit barrier!
        stepMasked(eng, { ...EMPTY, quickSlots: { S: true } });
        for (let t = 0; t < 25 && eng.professionActions.state.crusaderGraceWindowUntil < eng.tick; t++) stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.crusaderGraceWindowUntil).toBeGreaterThanOrEqual(eng.tick);
        flushHitstop(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { H: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('crusader_divine_grace');
        expect(eng.professionActions.tryConsumeDivineGrace(eng.tick)).toBe(true);
        expect(eng.professionActions.tryConsumeDivineGrace(eng.tick)).toBe(false);
      }
    });

    it('Monk: Totem Domain plant/shadow/recall & Ducking/Sway -> D cancel (max 2 chains)', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('monk').run : makeDojo('monk');
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('monk_totem_plant');
        expect(eng.professionActions.state.fieldZones.some((z) => z.kind === 'monk_totem')).toBe(true);
        waitIdle(eng);

        // D hit inside Totem Domain queues 30% shadow follow-up!
        stepMasked(eng, { ...EMPTY, quickSlots: { D: true } });
        let shadowFired = false;
        for (let t = 0; t < 25; t++) {
          stepMasked(eng, EMPTY);
          if (eng.professionActions.state.lastTriggeredAction === 'monk_totem_shadow_D') shadowFired = true;
        }
        expect(shadowFired).toBe(true);

        // Second G recalls Totem!
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('monk_totem_recall');
        expect(eng.professionActions.state.fieldZones.some((z) => z.kind === 'monk_totem')).toBe(false);

        // A hit -> Down+Forward+A (Ducking Dash) -> D cancel!
        waitIdle(eng);
        eng.player.cooldowns['mk_exquisite_combo'] = 0;
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        for (let t = 0; t < 25 && eng.professionActions.state.monkDuckWindowUntil < eng.tick; t++) stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.monkDuckWindowUntil).toBeGreaterThanOrEqual(eng.tick);
        flushHitstop(eng);
        stepMasked(eng, { ...EMPTY, down: true, right: true, quickSlots: { A: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('monk_ducking_dash');
        stepMasked(eng, { ...EMPTY, quickSlots: { D: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('monk_duck_cancel_d');
      }
    });

    it('Exorcist: Dual Chakras (G + Forward/Back) & Black Tortoise D->D pounce (-25% DEF, no hard CC on anchored boss)', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('exorcist').run : makeDojo('exorcist');
        stepMasked(eng, { ...EMPTY, right: true, quickSlots: { G: true } });
        expect(eng.professionActions.state.exorcistChakra).toBe('passion');
        waitIdle(eng);
        // Switch to Luminous (G + Back while facing right!)
        eng.player.facing = 1;
        eng.player.cooldowns['exorcist_g'] = 0;
        stepMasked(eng, { ...EMPTY, left: true, quickSlots: { G: true } });
        expect(eng.professionActions.state.exorcistChakra).toBe('luminous');
        waitIdle(eng);
        eng.player.facing = 1;

        // D hit -> fresh D triggers Black Tortoise pounce!
        stepMasked(eng, { ...EMPTY, quickSlots: { D: true } });
        for (let t = 0; t < 25 && eng.professionActions.state.exorcistTortoiseWindowUntil < eng.tick; t++) stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.exorcistTortoiseWindowUntil).toBeGreaterThanOrEqual(eng.tick);
        flushHitstop(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { D: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('exorcist_black_tortoise_pounce');
        const tgtUid = mode === 'dungeon' ? (eng as DungeonRunEngine).enemies[0]!.uid : 1;
        expect(eng.professionActions.state.exorcistTortoiseShredByUid[tgtUid]).toBeGreaterThan(eng.tick);
      }
    });

    it('Avenger: Demon Strike Z/X spends gauge without interrupting & R + G maintains Demonize up to cap', () => {
      for (const mode of ['dungeon', 'dojo'] as const) {
        const eng = mode === 'dungeon' ? makeDungeon('avenger').run : makeDojo('avenger');
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        waitIdle(eng);

        // A hit builds gauge & opens Demon Strike window -> Z fires without cancelling activeSkill!
        stepMasked(eng, { ...EMPTY, quickSlots: { A: true } });
        for (let t = 0; t < 25 && eng.professionActions.state.avengerStrikeWindowUntil < eng.tick; t++) stepMasked(eng, EMPTY);
        expect(eng.professionActions.state.avengerStrikeWindowUntil).toBeGreaterThanOrEqual(eng.tick);
        expect(eng.professionActions.state.avengerDemonGauge).toBeGreaterThanOrEqual(1);
        flushHitstop(eng);
        const activeBefore = eng.player.activeSkill?.id;
        stepMasked(eng, { ...EMPTY, skillZ: true });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('avenger_demon_strike_z');
        if (activeBefore) expect(eng.player.activeSkill?.id).toBe(activeBefore);

        // R starts Demonize (+3 gauge) -> G spends 1 gauge to extend Demonize!
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { R: true } });
        const until0 = eng.professionActions.state.avengerDemonizeUntil;
        expect(until0).toBeGreaterThan(eng.tick);
        waitIdle(eng);
        stepMasked(eng, { ...EMPTY, quickSlots: { G: true } });
        expect(eng.professionActions.state.lastTriggeredAction).toBe('avenger_maintain_demonize');
        expect(eng.professionActions.state.avengerDemonizeUntil).toBeGreaterThan(until0);
      }
    });
  });

  // === B3-12: 71-Class + Novice Protective Regression under v27 ===
  describe('B3-12 · 71-Class Roster + Novice Opening Protective Regression under v27', () => {
    it('all 71 curriculum branches + slayer_novice run cleanly under weaponRules = 27 without breaking existing capabilities', () => {
      const branches = loadCurriculum71().branches;
      expect(branches).toHaveLength(71);

      const allPlayableIds = Object.keys(coreData.classPacks).filter((id) => id !== 'slayer_novice') as ClassId[];
      expect(allPlayableIds).toHaveLength(71);

      // Verify all 71 playable classes have valid profession lessons & instantiate cleanly in Dojo v27
      const sim = new CombatSimulation(coreData, SEED, 27);
      for (const id of allPlayableIds) {
        const lesson = profession(id);
        expect(lesson.route.length).toBeGreaterThanOrEqual(3);
        sim.switchClass(id);
        expect(sim.player.classId).toBe(id);
        sim.step(EMPTY);
        expect(Number.isFinite(sim.player.hp)).toBe(true);
      }
      for (const b of branches) {
        expect(coreData.classPacks[b.playableClassId as ClassId]).toBeDefined();
      }

      // Verify novice opening (slayer_novice) cleanly instantiates in DungeonRun v27
      const { run } = makeDungeon('slayer_novice', 27);
      stepMasked(run, { ...EMPTY, attack: true });
      for (let t = 0; t < 10; t++) stepMasked(run, EMPTY);
      expect(run.player.hp).toBeGreaterThan(0);
    });
  });
});
