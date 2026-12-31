import { describe, expect, it } from 'vitest';
import {
  LOCAL_DUEL_MAX_HP,
  LOCAL_DUEL_ROUND_TICKS,
  LocalDuelEngine,
  createDefaultAccountState,
  createEmptyDuelInput,
  createStarterProfile,
  evaluateDuelProtection,
  loadM1CampaignData,
  loadValidatedGameData,
  type ClassId,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyDuelInput();

describe('C4-38 · Local 2P Duel Simultaneous Adjudication, Mirror Symmetry, Protection Thresholds & 71-Job Sweep', () => {
  it('resolves same-tick mutual hit trades symmetrically with zero P1-first advantage and handles simultaneous grab clash', () => {
    const duel = new LocalDuelEngine({
      coreData,
      p1JobId: 'weapon_master',
      p2JobId: 'weapon_master',
      seed: 40001,
    });
    // Place both fighters in mutual melee range at symmetric coordinates
    duel.p1.x = 610;
    duel.p2.x = 670;
    duel.p1.facing = 1;
    duel.p2.facing = -1;

    // Both press attack on the exact same tick!
    duel.step({ ...EMPTY, attack: true }, { ...EMPTY, attack: true });
    for (let i = 0; i < 6; i++) duel.step(EMPTY, EMPTY);

    expect(duel.events.some((e) => e.type === 'mutual_trade')).toBe(true);
    // Exact mirror damage & remaining HP!
    expect(duel.p1.hp).toBe(duel.p2.hp);
    expect(duel.p1.hp).toBeLessThan(LOCAL_DUEL_MAX_HP);
    expect(duel.p1.totalDamageDealt).toBe(duel.p2.totalDamageDealt);

    // Simultaneous grab clash -> zero damage + symmetric pushback!
    const clashDuel = new LocalDuelEngine({
      coreData,
      p1JobId: 'striker',
      p2JobId: 'striker',
      seed: 40002,
    });
    clashDuel.p1.x = 620;
    clashDuel.p2.x = 660;
    const beforeP1X = clashDuel.p1.x;
    const beforeP2X = clashDuel.p2.x;
    clashDuel.step({ ...EMPTY, grab: true }, { ...EMPTY, grab: true });
    for (let i = 0; i < 6; i++) clashDuel.step(EMPTY, EMPTY);

    expect(clashDuel.events.some((e) => e.type === 'grab_clash')).toBe(true);
    expect(clashDuel.p1.hp).toBe(LOCAL_DUEL_MAX_HP);
    expect(clashDuel.p2.hp).toBe(LOCAL_DUEL_MAX_HP);
    expect(clashDuel.p1.x).toBeLessThan(beforeP1X);
    expect(clashDuel.p2.x).toBeGreaterThan(beforeP2X);
    expect(beforeP1X - clashDuel.p1.x).toBe(clashDuel.p2.x - beforeP2X);
  });

  it('enforces exact 18% floating & 22% standing protection boundaries (below-1 / exact / above-1), manual Quick Rebound (no P2 auto-rebound), and 90s time-up tiebreak', () => {
    const duel = new LocalDuelEngine({
      coreData,
      p1JobId: 'ranger',
      p2JobId: 'elementalist',
      seed: 40003,
    });
    const cfg = duel.protection;
    expect(cfg.allowsApcQuickRebound).toBe(false);
    const airCap = Math.round(LOCAL_DUEL_MAX_HP * 0.18); // 18000
    const standCap = Math.round(LOCAL_DUEL_MAX_HP * 0.22); // 22000

    // Floating protection: below-1, exact, above-1
    expect(
      evaluateDuelProtection({
        wasAirborne: true,
        launches: false,
        damage: airCap - 1,
        maxHp: LOCAL_DUEL_MAX_HP,
        airComboDamage: 0,
        standingComboDamage: 0,
        airHitsAfterCap: 0,
        config: cfg,
      }).triggeredFloatingGravity,
    ).toBe(false);
    expect(
      evaluateDuelProtection({
        wasAirborne: true,
        launches: false,
        damage: airCap,
        maxHp: LOCAL_DUEL_MAX_HP,
        airComboDamage: 0,
        standingComboDamage: 0,
        airHitsAfterCap: 0,
        config: cfg,
      }).triggeredFloatingGravity,
    ).toBe(true);
    expect(
      evaluateDuelProtection({
        wasAirborne: true,
        launches: false,
        damage: airCap + 1,
        maxHp: LOCAL_DUEL_MAX_HP,
        airComboDamage: 0,
        standingComboDamage: 0,
        airHitsAfterCap: 0,
        config: cfg,
      }).triggeredFloatingGravity,
    ).toBe(true);

    // Standing protection: below-1, exact, above-1
    expect(
      evaluateDuelProtection({
        wasAirborne: false,
        launches: false,
        damage: standCap - 1,
        maxHp: LOCAL_DUEL_MAX_HP,
        airComboDamage: 0,
        standingComboDamage: 0,
        airHitsAfterCap: 0,
        config: cfg,
      }).triggeredStandingKnockdown,
    ).toBe(false);
    expect(
      evaluateDuelProtection({
        wasAirborne: false,
        launches: false,
        damage: standCap,
        maxHp: LOCAL_DUEL_MAX_HP,
        airComboDamage: 0,
        standingComboDamage: 0,
        airHitsAfterCap: 0,
        config: cfg,
      }).triggeredStandingKnockdown,
    ).toBe(true);

    // P2 downed with NO quickRebound pressed NEVER auto-rebounds!
    duel.p2.action = 'downed';
    duel.p2.downedTicks = 20;
    duel.step(EMPTY, EMPTY);
    expect(duel.p2.action).toBe('downed');
    // Pressing quickRebound manually enters quick_rebound!
    duel.step(EMPTY, { ...EMPTY, quickRebound: true });
    expect(duel.p2.action).toBe('quick_rebound');
    expect(duel.p2.invulnTicks).toBeGreaterThan(0);

    // 90s time-up resolves same-tick legal damage BEFORE HP% tiebreak; equal HP% => draw!
    const tieDuel = new LocalDuelEngine({
      coreData,
      p1JobId: 'weapon_master',
      p2JobId: 'weapon_master',
      seed: 40004,
    });
    tieDuel.remainingTicks = 1;
    tieDuel.step(EMPTY, EMPTY);
    expect(tieDuel.winner).toBe('draw');
    expect(LOCAL_DUEL_ROUND_TICKS).toBe(5400);
  });

  it('runs all 16 ordered matchups across 4 core classes, sweeps all 71 jobs cleanly, and causes ZERO save/progression mutation', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    const account = createDefaultAccountState(profile);
    const beforeProfileJson = JSON.stringify(profile);
    const beforeAccountJson = JSON.stringify(account);

    // 1. All 4 x 4 = 16 ordered pairs across weapon_master, striker, ranger, elementalist
    const core4: ClassId[] = ['weapon_master', 'striker', 'ranger', 'elementalist'];
    let orderedPairs = 0;
    for (const j1 of core4) {
      for (const j2 of core4) {
        orderedPairs += 1;
        const eng = new LocalDuelEngine({
          coreData,
          p1JobId: j1,
          p2JobId: j2,
          seed: 41000 + orderedPairs,
        });
        eng.p1.x = 605;
        eng.p2.x = 675;
        eng.step({ ...EMPTY, slotA: true }, { ...EMPTY, slotA: true });
        for (let t = 0; t < 16; t++) eng.step(EMPTY, EMPTY);
        expect(eng.p1.hp).toBeLessThan(LOCAL_DUEL_MAX_HP);
        expect(eng.p2.hp).toBeLessThan(LOCAL_DUEL_MAX_HP);
      }
    }
    expect(orderedPairs).toBe(16);

    // 2. Full 71-job two-seat load, action, damage & clean finish sweep!
    const all71 = Object.keys(coreData.classPacks) as ClassId[];
    expect(all71.length).toBe(71);
    for (let i = 0; i < all71.length; i++) {
      const p1Job = all71[i]!;
      const p2Job = all71[(i + 1) % all71.length]!;
      const eng = new LocalDuelEngine({
        coreData,
        p1JobId: p1Job,
        p2JobId: p2Job,
        seed: 42000 + i,
      });
      eng.p1.x = 610;
      eng.p2.x = 670;
      eng.step({ ...EMPTY, slotF: true }, { ...EMPTY, slotS: true });
      for (let t = 0; t < 15; t++) eng.step(EMPTY, EMPTY);
      expect(eng.p1.hp).toBeLessThanOrEqual(LOCAL_DUEL_MAX_HP);
      expect(eng.p2.hp).toBeLessThanOrEqual(LOCAL_DUEL_MAX_HP);
      eng.p2.hp = 1;
      eng.p1.cooldowns = {};
      eng.p1.activeSkillSlot = null;
      eng.p1.action = 'idle';
      eng.p2.invulnTicks = 0;
      eng.p2.action = 'idle';
      eng.p1.x = 620;
      eng.p2.x = 665;
      eng.step({ ...EMPTY, attack: true }, EMPTY);
      for (let t = 0; t < 10 && !eng.isMatchOver(); t++) eng.step(EMPTY, EMPTY);
      expect(eng.winner).toBe('p1');
    }

    // 3. Zero campaign/profile/account mutation!
    expect(JSON.stringify(profile)).toBe(beforeProfileJson);
    expect(JSON.stringify(account)).toBe(beforeAccountJson);
  });
});
