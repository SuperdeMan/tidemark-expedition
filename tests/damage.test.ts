import { describe, expect, it } from 'vitest';
import {
  applyStatusEffect,
  calculateDamage,
  computeStatusProcChance,
  tickStatuses,
  triggerElectrocutionOnHit,
  type DamageCalculationInput,
} from '@core/damage';
import type { ActiveStatusInstance } from '@core/types';
import { SeededPRNG } from '@core/rng';

function baseFixedInput(overrides: Partial<DamageCalculationInput> = {}): DamageCalculationInput {
  return {
    damageMode: 'physical_fixed',
    attackerLevel: 85,
    str: 2500,
    int: 750,
    basePhysAtk: 1000,
    baseMagAtk: 1000,
    indepAtk: 2000,
    weaponMasteryPct: 0,
    skillPercent: 0,
    skillFixedValue: 15000,
    skillAttackMultipliers: [],
    attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0 },
    appliedElements: [],
    targetElemResists: { fire: 0, ice: 0, light: 0, dark: 0 },
    targetDefense: 0,
    primaryYellowsPct: [],
    extraYellowsPct: [],
    critRatePct: 0,
    forceCrit: false,
    primaryCritDmgsPct: [],
    extraCritDmgsPct: [],
    isCounter: false,
    isBackAttack: false,
    isGroggy: false,
    finalDamageAdditivePct: 0,
    whiteDamageEntries: [],
    ...overrides,
  };
}

describe('Gate 3: 10-Multiplier Dual-Track Damage Pipeline', () => {
  it('matches FINAL-DESIGN.md §2.2 hand-calculated Lv.85 Berserker benchmark within <= 1', () => {
    // Lv.85 Berserker: STR=2500 (11x), Indep=2000 (2x), Fire=132 vs Res=22 (net 110 -> 1.5x),
    // Fixed=15000, Savior+Liberation [0.35, 0.20] (1.62x), Yellow=20% (1.2x), Crit=1.5x,
    // Counter=1.25x, Def mitigation=80% -> Def = 4 * 85 * 200 = 68000 (mDef = 0.2), Elenore 30% white.
    const res = calculateDamage(
      baseFixedInput({
        str: 2500,
        indepAtk: 2000,
        skillFixedValue: 15000,
        skillAttackMultipliers: [0.35, 0.2],
        attackerElemStats: { fire: 132, ice: 0, light: 0, dark: 0 },
        appliedElements: ['fire'],
        targetElemResists: { fire: 22, ice: 0, light: 0, dark: 0 },
        targetDefense: 68000, // 68000 / (68000 + 17000) = 0.80 -> mDef = 0.20
        primaryYellowsPct: [20],
        forceCrit: true,
        isCounter: true,
        whiteDamageEntries: [{ valuePct: 30, element: 'inherit', label: '空痕剑 30%' }],
      })
    );

    expect(Math.abs(res.mainDamage - 360855)).toBeLessThanOrEqual(1);
    expect(Math.abs(res.whiteHits[0].damage - 108256)).toBeLessThanOrEqual(1);
    expect(Math.abs(res.totalDamage - 469111)).toBeLessThanOrEqual(1);
  });

  it('computes physical percent track accurately with weapon mastery & Magic Cataclysm basic training', () => {
    const res = calculateDamage(
      baseFixedInput({
        damageMode: 'physical_percent',
        str: 250, // 2.0x
        basePhysAtk: 1000,
        weaponMasteryPct: 20, // 1.2x
        skillPercent: 1000, // 10.0x
        isBasicTraining: true,
        basicTrainingMultiplier: 2.5,
      })
    );
    // 1000 * 2.0 * 1.2 * 10.0 * 2.5 = 60,000
    expect(res.mainDamage).toBe(60000);
  });

  it('computes magical percent track using INT & baseMagAtk', () => {
    const res = calculateDamage(
      baseFixedInput({
        damageMode: 'magical_percent',
        int: 500, // 3.0x
        baseMagAtk: 1200,
        weaponMasteryPct: 10,
        skillPercent: 500,
      })
    );
    expect(res.mainDamage).toBe(Math.floor(1200 * 3.0 * 1.1 * 5.0));
  });

  it('computes magical fixed track using INT & indepAtk', () => {
    const res = calculateDamage(
      baseFixedInput({
        damageMode: 'magical_fixed',
        int: 750, // 4.0x
        indepAtk: 1500, // 1.5x
        skillFixedValue: 10000,
      })
    );
    expect(res.mainDamage).toBe(60000);
  });

  it('multiplies Skill Attack items multiplicatively without dilution', () => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        skillAttackMultipliers: [0.35, 0.2, 0.25],
      })
    );
    expect(res.mSkill).toBeCloseTo(1.35 * 1.2 * 1.25, 6);
    expect(res.mainDamage).toBe(Math.floor(10000 * 1.35 * 1.2 * 1.25));
  });

  it('scales elemental damage by 1 + net/220 (22 = +10%, 220 = 2.0x) and picks best of multiple elements', () => {
    const res22 = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        attackerElemStats: { fire: 22, ice: 220, light: 0, dark: 0 },
        appliedElements: ['fire', 'ice'],
        targetElemResists: { fire: 0, ice: 0, light: 0, dark: 0 },
      })
    );
    expect(res22.selectedElement).toBe('ice');
    expect(res22.mElem).toBeCloseTo(2.0, 6);
    expect(res22.mainDamage).toBe(20000);
  });

  it('clamps net elemental stat at -110 floor (mElem >= 0.50)', () => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0 },
        appliedElements: ['fire'],
        targetElemResists: { fire: 300, ice: 0, light: 0, dark: 0 },
      })
    );
    expect(res.mElem).toBeCloseTo(0.5, 6);
    expect(res.mainDamage).toBe(5000);
  });

  it('applies racial elemental weaknesses (undead -25 light, insect -30 fire, machine -20 ice)', () => {
    const undeadRes = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 22000,
        attackerElemStats: { fire: 0, ice: 0, light: 85, dark: 0 },
        appliedElements: ['light'],
        targetRace: 'undead',
        applyRaceElemModifier: true,
      })
    );
    // net = 85 - (-25) = 110 -> 1.5x -> 33,000
    expect(undeadRes.mainDamage).toBe(33000);

    const insectRes = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 22000,
        attackerElemStats: { fire: 80, ice: 0, light: 0, dark: 0 },
        appliedElements: ['fire'],
        targetRace: 'insect',
        applyRaceElemModifier: true,
      })
    );
    // net = 80 - (-30) = 110 -> 1.5x -> 33,000
    expect(insectRes.mainDamage).toBe(33000);
  });

  it('applies Defense formula Def / (Def + Lv*200) with flat and pct shred', () => {
    const res = calculateDamage(
      baseFixedInput({
        attackerLevel: 85, // Lv*200 = 17000
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        targetDefense: 34000,
        flatDefPen: 0,
        pctDefPen: 50, // effDef = 17000 -> 50% mitigation -> mDef = 0.5
      })
    );
    expect(res.mDef).toBeCloseTo(0.5, 6);
    expect(res.mainDamage).toBe(5000);
  });

  it('enforces Primary Yellow conflict (max wins) while Extra Yellow adds cleanly', () => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        primaryYellowsPct: [10, 60, 25], // max = 60
        extraYellowsPct: [12, 8], // sum = 20 -> total yellow = +80%
      })
    );
    expect(res.mYellow).toBeCloseTo(1.8, 6);
    expect(res.mainDamage).toBe(18000);
  });

  it('enforces Primary Crit conflict + Extra Crit additive on 1.50x base crit', () => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        forceCrit: true,
        primaryCritDmgsPct: [15, 25], // max = 25
        extraCritDmgsPct: [10, 5], // sum = 15 -> 1.5 * 1.4 = 2.1
      })
    );
    expect(res.mCrit).toBeCloseTo(2.1, 6);
    expect(res.mainDamage).toBe(21000);
  });

  it('applies Halgi Bone Ring +40% base attack ONLY on Counter hits', () => {
    const nonCounter = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        isCounter: false,
        halgiCounterBaseAtkBonusPct: 40,
      })
    );
    expect(nonCounter.halgiBonusApplied).toBe(false);
    expect(nonCounter.mainDamage).toBe(10000);

    const counter = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        isCounter: true,
        halgiCounterBaseAtkBonusPct: 40,
      })
    );
    expect(counter.halgiBonusApplied).toBe(true);
    // 10000 * 1.4 (Halgi) * 1.25 (Counter) = 17,500
    expect(counter.mainDamage).toBe(17500);
  });

  it('multiplies Groggy 1.25x, Back Attack, and Final Damage independently', () => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        isGroggy: true,
        isBackAttack: true,
        backAttackBonusPct: 20,
        finalDamageAdditivePct: 25,
      })
    );
    // 10000 * 1.25 * 1.20 * 1.25 = 18,750
    expect(res.mainDamage).toBe(18750);
  });

  it('double-dips elemental multiplier on Elemental White lines while keeping Normal White linear', () => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        attackerElemStats: { fire: 0, ice: 0, light: 220, dark: 0 }, // 2.0x light
        appliedElements: ['light'],
        whiteDamageEntries: [
          { valuePct: 30, element: 'inherit', label: '常规白字 30%' },
          { valuePct: 15, element: 'light', label: '光属性白字 15%' },
        ],
      })
    );
    // Main = 10000 * 2.0 = 20,000
    // Normal white = 20000 * 0.30 = 6,000
    // Light white = 20000 * 0.15 * 2.0 = 6,000
    expect(res.mainDamage).toBe(20000);
    expect(res.whiteHits[0].damage).toBe(6000);
    expect(res.whiteHits[1].damage).toBe(6000);
    expect(res.totalDamage).toBe(32000);
  });

  it('forces crit + 1.30x wake bonus on Sleeping target and applies +25% phys mitigation on Petrified', () => {
    const sleepRes = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        forceCrit: false,
        critRatePct: 0,
        isTargetSleeping: true,
      })
    );
    expect(sleepRes.isCrit).toBe(true);
    expect(sleepRes.mainDamage).toBe(19500); // 10000 * 1.5 * 1.3

    const petrifyRes = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        isTargetPetrified: true,
      })
    );
    expect(petrifyRes.mainDamage).toBe(7500);
  });
});

describe('Gate 3: 12 Status Abnormalities & Special Reactions', () => {
  it('computes status level suppression & resist attenuation accurately', () => {
    expect(computeStatusProcChance(0.5, 85, 85, 0)).toBeCloseTo(0.5, 5);
    expect(computeStatusProcChance(0.5, 95, 85, 0)).toBeCloseTo(0.6, 5);
    expect(computeStatusProcChance(0.5, 70, 85, 50)).toBeCloseTo(0.5 * 0.7 * 0.5, 5);
  });

  it('stacks Bleeding up to 10× and scales DoT by (1 + 0.15 * stacks)', () => {
    const statuses: ActiveStatusInstance[] = [];
    for (let i = 0; i < 14; i++) {
      applyStatusEffect(statuses, {
        type: 'bleeding',
        baseChance: 1,
        statusLevel: 85,
        targetLevel: 85,
        targetStatusResist: 0,
        targetRace: 'humanoid',
        targetAnchored: false,
        targetIsGroggy: false,
        basePower: 600,
        indepAtk: 1000,
        mainStat: 0,
      });
    }
    expect(statuses).toHaveLength(1);
    expect(statuses[0].stacks).toBe(10);
    // Advance 30 ticks -> 1 DoT pulse = floor(100 * (1 + 1.5)) = 250
    let pulseDmg = 0;
    for (let t = 0; t < 30; t++) {
      const pulses = tickStatuses(statuses, 100000, false);
      for (const p of pulses) pulseDmg += p.damage;
    }
    expect(pulseDmg).toBe(250);
  });

  it('translates Bleeding and Poison for Machine/Structure races into Oil Leak / Structural Fracture', () => {
    const statuses: ActiveStatusInstance[] = [];
    const bleedRes = applyStatusEffect(statuses, {
      type: 'bleeding',
      baseChance: 1,
      statusLevel: 85,
      targetLevel: 85,
      targetStatusResist: 0,
      targetRace: 'machine',
      targetAnchored: true,
      targetIsGroggy: false,
      basePower: 1200,
      indepAtk: 1000,
      mainStat: 250,
    });
    expect(bleedRes.applied).toBe(true);
    expect(bleedRes.translatedForMachine).toBe(true);
    expect(bleedRes.displayName).toBe('液压漏油');
    expect(statuses[0].type).toBe('bleeding'); // Keeps Berserker bleeding synergy intact!

    const poisonRes = applyStatusEffect(statuses, {
      type: 'poison',
      baseChance: 1,
      statusLevel: 85,
      targetLevel: 85,
      targetStatusResist: 0,
      targetRace: 'structure',
      targetAnchored: true,
      targetIsGroggy: false,
      basePower: 1200,
      indepAtk: 1000,
      mainStat: 250,
    });
    expect(poisonRes.translatedForMachine).toBe(true);
    expect(poisonRes.displayName).toBe('结构裂纹');
  });

  it('triggers Burn + Freeze Shatter Reaction (1.25x instant burst) in both orders', () => {
    // Order 1: Freeze -> Burn
    const s1: ActiveStatusInstance[] = [];
    applyStatusEffect(s1, {
      type: 'freeze',
      baseChance: 1,
      statusLevel: 85,
      targetLevel: 85,
      targetStatusResist: 0,
      targetRace: 'humanoid',
      targetAnchored: false,
      targetIsGroggy: false,
      basePower: 0,
      indepAtk: 1000,
      mainStat: 0,
    });
    const burnOnFreeze = applyStatusEffect(s1, {
      type: 'burn',
      baseChance: 1,
      statusLevel: 85,
      targetLevel: 85,
      targetStatusResist: 0,
      targetRace: 'humanoid',
      targetAnchored: false,
      targetIsGroggy: false,
      basePower: 600,
      indepAtk: 1000,
      mainStat: 0,
    });
    expect(burnOnFreeze.displayName).toBe('破冰融化');
    expect(burnOnFreeze.shatterDamage).toBe(1000); // 100 * 8 pulses * 1.25 = 1000
    expect(s1.find((x) => x.type === 'freeze')).toBeUndefined();

    // Order 2: Burn -> Freeze
    const s2: ActiveStatusInstance[] = [];
    applyStatusEffect(s2, {
      type: 'burn',
      baseChance: 1,
      statusLevel: 85,
      targetLevel: 85,
      targetStatusResist: 0,
      targetRace: 'humanoid',
      targetAnchored: false,
      targetIsGroggy: false,
      basePower: 600,
      indepAtk: 1000,
      mainStat: 0,
    });
    const freezeOnBurn = applyStatusEffect(s2, {
      type: 'freeze',
      baseChance: 1,
      statusLevel: 85,
      targetLevel: 85,
      targetStatusResist: 0,
      targetRace: 'humanoid',
      targetAnchored: false,
      targetIsGroggy: false,
      basePower: 0,
      indepAtk: 1000,
      mainStat: 0,
    });
    expect(freezeOnBurn.shatterDamage).toBe(1000);
    expect(s2.find((x) => x.type === 'burn')).toBeUndefined();
  });

  it('triggers Electrocution exactly 20 times on subsequent hits then expires', () => {
    const statuses: ActiveStatusInstance[] = [];
    applyStatusEffect(statuses, {
      type: 'electrocution',
      baseChance: 1,
      statusLevel: 85,
      targetLevel: 85,
      targetStatusResist: 0,
      targetRace: 'humanoid',
      targetAnchored: false,
      targetIsGroggy: false,
      basePower: 600,
      indepAtk: 1000,
      mainStat: 0,
    });

    let triggerCount = 0;
    let totalElecDmg = 0;
    for (let i = 0; i < 25; i++) {
      const d = triggerElectrocutionOnHit(statuses);
      if (d > 0) {
        triggerCount += 1;
        totalElecDmg += d;
      }
    }
    expect(triggerCount).toBe(20);
    expect(totalElecDmg).toBe(2000);
    expect(statuses).toHaveLength(0);
  });

  it('converts hard controls on non-groggy anchored bosses into +20 Toughness chip', () => {
    const statuses: ActiveStatusInstance[] = [];
    const res = applyStatusEffect(
      statuses,
      {
        type: 'stun',
        baseChance: 1,
        statusLevel: 85,
        targetLevel: 85,
        targetStatusResist: 0,
        targetRace: 'demon',
        targetAnchored: true,
        targetIsGroggy: false,
        basePower: 0,
        indepAtk: 1000,
        mainStat: 0,
      },
      new SeededPRNG(1)
    );
    expect(res.applied).toBe(true);
    expect(res.toughnessChipFromControl).toBe(20);
    expect(statuses).toHaveLength(0);
  });

  it('allows multiple independent Poison queues & triggers 5% Petrify end shatter', () => {
    const statuses: ActiveStatusInstance[] = [];
    for (let i = 0; i < 3; i++) {
      applyStatusEffect(statuses, {
        type: 'poison',
        baseChance: 1,
        statusLevel: 85,
        targetLevel: 85,
        targetStatusResist: 0,
        targetRace: 'humanoid',
        targetAnchored: false,
        targetIsGroggy: false,
        basePower: 600,
        indepAtk: 1000,
        mainStat: 0,
      });
    }
    expect(statuses.filter((s) => s.type === 'poison')).toHaveLength(3);

    const petStatuses: ActiveStatusInstance[] = [];
    applyStatusEffect(petStatuses, {
      type: 'petrify',
      baseChance: 1,
      statusLevel: 85,
      targetLevel: 85,
      targetStatusResist: 0,
      targetRace: 'humanoid',
      targetAnchored: false,
      targetIsGroggy: false,
      basePower: 0,
      indepAtk: 1000,
      mainStat: 0,
    });
    let shatterDmg = 0;
    for (let t = 0; t < 185; t++) {
      const pulses = tickStatuses(petStatuses, 100000, false);
      for (const p of pulses) shatterDmg += p.damage;
    }
    expect(shatterDmg).toBe(5000);
  });

  it('applies and tracks all remaining soft-control / debuff statuses (immobilize, blind, slow, curse, sleep, freeze)', () => {
    const types = ['immobilize', 'blind', 'slow', 'curse', 'sleep', 'freeze'] as const;
    for (const st of types) {
      const statuses: ActiveStatusInstance[] = [];
      const res = applyStatusEffect(statuses, {
        type: st,
        baseChance: 1,
        statusLevel: 85,
        targetLevel: 85,
        targetStatusResist: 0,
        targetRace: 'humanoid',
        targetAnchored: false,
        targetIsGroggy: false,
        basePower: 500,
        indepAtk: 1000,
        mainStat: 250,
      });
      expect(res.applied).toBe(true);
      expect(statuses[0].type).toBe(st);
      expect(statuses[0].remainingTicks).toBeGreaterThan(0);
    }
  });

  it('clamps Defense mitigation cleanly at 0 when flat penetration exceeds target defense', () => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        targetDefense: 5000,
        flatDefPen: 9000,
        pctDefPen: 30,
      })
    );
    expect(res.mDef).toBe(1.0);
    expect(res.mainDamage).toBe(10000);
  });

  it('keeps at least 1 damage floor even under extreme defense & elemental resist', () => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 100,
        skillFixedValue: 1,
        targetDefense: 99999999,
        appliedElements: ['fire'],
        targetElemResists: { fire: 500, ice: 0, light: 0, dark: 0 },
      })
    );
    expect(res.mainDamage).toBe(1);
  });

  it.each([
    ['fire', 22, 1.1],
    ['ice', 44, 1.2],
    ['light', 110, 1.5],
    ['dark', 220, 2.0],
    ['fire', 330, 2.5],
    ['light', -44, 0.8],
  ] as const)('verifies elemental scaling curve %s net=%i -> mElem=%f', (el, stat, expectedMult) => {
    const res = calculateDamage(
      baseFixedInput({
        str: 0,
        indepAtk: 1000,
        skillFixedValue: 10000,
        attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0, [el]: stat },
        appliedElements: [el],
      })
    );
    expect(res.mElem).toBeCloseTo(expectedMult, 5);
    expect(res.mainDamage).toBe(Math.floor(10000 * expectedMult + 1e-9));
  });
});

