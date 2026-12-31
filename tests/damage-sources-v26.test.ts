import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  HYBRID_CLASS_IDS,
  SLOW_SPEED_MULTIPLIER,
  applySlowToScalableTicks,
  applyStatusEffect,
  calculateDamage,
  computeBerserkerAwakening,
  computeBerserkerFrenzyHeal,
  createEmptyRawInput,
  createStarterProfile,
  equipGearToExtendedSlot,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  resolveAttackProfile,
  resolveDamageModifiersV26,
  switchActiveLineageClass,
  tickStatuses,
  type ActiveStatusInstance,
  type ClassId,
  type DamageCalculationInput,
  type SkillHitEvent,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

function makeBaseFormulaInput(overrides: Partial<DamageCalculationInput> = {}): DamageCalculationInput {
  return {
    damageMode: 'physical_fixed',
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
    targetRace: 'humanoid',
    applyRaceElemModifier: false,
    targetDefense: 0,
    primaryYellowsPct: [],
    extraYellowsPct: [],
    critRatePct: 0,
    forceCrit: false,
    primaryCritDmgsPct: [],
    extraCritDmgsPct: [],
    isCounter: false,
    halgiCounterBaseAtkBonusPct: 0,
    isBackAttack: false,
    isGroggy: false,
    finalDamageAdditivePct: 0,
    whiteDamageEntries: [],
    ...overrides,
  };
}

describe('B1-04 & B1-05 · Berserker, Hybrid Adaptive, 4 Damage Inputs, Petrify, and Slow (v26)', () => {
  it('computes exact Berserker Blood Awakening curve and heals once per bz_basic_frenzy hit using pre-hit HP ratio', () => {
    // Full HP, 62.5%, 25%, 1 HP, Dead (0 HP)
    expect(computeBerserkerAwakening(10000, 10000)).toEqual({
      ratio: 0,
      attackSpeedBonusPct: 0,
      moveSpeedBonusPct: 0,
      skillAttackBonusRatio: 0,
    });
    expect(computeBerserkerAwakening(6250, 10000)).toEqual({
      ratio: 0.5,
      attackSpeedBonusPct: 15,
      moveSpeedBonusPct: 13,
      skillAttackBonusRatio: 0.16,
    });
    expect(computeBerserkerAwakening(2500, 10000)).toEqual({
      ratio: 1,
      attackSpeedBonusPct: 30,
      moveSpeedBonusPct: 25,
      skillAttackBonusRatio: 0.32,
    });
    expect(computeBerserkerAwakening(1, 10000)).toEqual({
      ratio: 1,
      attackSpeedBonusPct: 30,
      moveSpeedBonusPct: 25,
      skillAttackBonusRatio: 0.32,
    });
    expect(computeBerserkerAwakening(0, 10000)).toEqual({
      ratio: 0,
      attackSpeedBonusPct: 0,
      moveSpeedBonusPct: 0,
      skillAttackBonusRatio: 0,
    });
    expect(computeBerserkerFrenzyHeal(10000)).toBe(150);

    // Live v26 Dungeon Berserker: 2 bleeding targets (one machine oil leak!) hit in one swing -> heals ONCE
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    switchActiveLineageClass(profile, 'berserker', m1Data.gearPool);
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
    run.enemies.splice(2);
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    run.player.maxHp = 10000;
    run.player.hp = 5000;
    for (const en of [e1, e2]) {
      en.x = 450;
      en.y = 390;
      en.hp = 500000;
      en.maxHp = 500000;
      en.aiCooldownTicks = 9999;
    }
    // e1 bleeding, e2 machine translated oil leak (type: 'bleeding', translatedFrom: 'bleeding')
    e1.statuses.push({
      type: 'bleeding',
      displayName: '出血',
      remainingTicks: 180,
      tickTimer: 30,
      stacks: 1,
      damagePerTick: 10,
      remainingTriggers: 0,
      sourceElem: null,
    });
    e2.statuses.push({
      type: 'bleeding',
      displayName: '机油泄漏',
      translatedFrom: 'bleeding',
      remainingTicks: 180,
      tickTimer: 30,
      stacks: 1,
      damagePerTick: 10,
      remainingTriggers: 0,
      sourceElem: null,
    });

    const frenzy = coreData.classPacks.berserker.skills.find((s) => s.id === 'bz_basic_frenzy')!;
    const empty = createEmptyRawInput();
    expect(run.tryStartSkill(frenzy, false)).toBe(true);
    let firstHitHealed = false;
    for (let t = 0; t < 12; t++) {
      run.step(empty);
      if (run.player.hp > 5000) {
        firstHitHealed = true;
        // Strictly ONCE for the first active hit across 2 targets = +150 HP (not +300)!
        expect(run.player.hp).toBe(5150);
        break;
      }
    }
    expect(firstHitHealed).toBe(true);
  });

  it('unifies all 7 hybrid classes with max(STR,INT), max(phys,mag), enchant isolation, and magCritPct', () => {
    const hybrids: ClassId[] = [
      'brawler',
      'battle_mage',
      'spitfire',
      'exorcist',
      'avenger',
      'dark_knight',
      'elven_knight',
    ];
    expect(hybrids.length).toBe(7);
    const modes: Array<SkillHitEvent['damageMode']> = ['physical_percent', 'physical_fixed', 'magical_percent', 'magical_fixed'];

    for (const jobId of hybrids) {
      expect(HYBRID_CLASS_IDS.has(jobId)).toBe(true);
      for (const damageMode of modes) {
        const a = resolveAttackProfile({
          jobId,
          damageMode,
          commonStr: 1500,
          commonInt: 900,
          physOnlyStr: 60,
          magOnlyInt: 40,
          basePhysAtkNoEnchant: 1200,
          baseMagAtkNoEnchant: 800,
          physEnchantAtk: 55,
          magEnchantAtk: 35,
          indepAtk: 1400,
          physCritPct: 45,
          magCritPct: 80,
        });
        const swapped = resolveAttackProfile({
          jobId,
          damageMode,
          commonStr: 900,
          commonInt: 1500,
          physOnlyStr: 60,
          magOnlyInt: 40,
          basePhysAtkNoEnchant: 800,
          baseMagAtkNoEnchant: 1200,
          physEnchantAtk: 55,
          magEnchantAtk: 35,
          indepAtk: 1400,
          physCritPct: 45,
          magCritPct: 80,
        });
        expect(a).toEqual(swapped);
        expect(a.str).toBe(1560); // max(1500, 900) + physOnlyStr(60)
        expect(a.int).toBe(1540); // max(1500, 900) + magOnlyInt(40)
        expect(a.basePhysAtk).toBe(1255); // max(1200, 800) + physEnchant(55)
        expect(a.baseMagAtk).toBe(1235); // max(1200, 800) + magEnchant(35)
        expect(a.indepAtk).toBe(1400);
        expect(a.critRatePct).toBe(damageMode.startsWith('physical') ? 45 : 80);
      }
    }

    // Non-hybrid class preserves separate STR/INT and Phys/Mag!
    const wm = resolveAttackProfile({
      jobId: 'weapon_master',
      damageMode: 'physical_percent',
      commonStr: 1500,
      commonInt: 900,
      basePhysAtkNoEnchant: 1200,
      baseMagAtkNoEnchant: 800,
      indepAtk: 1400,
      physCritPct: 60,
      magCritPct: 20,
    });
    expect(wm.isHybrid).toBe(false);
    expect(wm.str).toBe(1500);
    expect(wm.int).toBe(900);
    expect(wm.basePhysAtk).toBe(1200);
    expect(wm.baseMagAtk).toBe(800);
    expect(wm.critRatePct).toBe(60);
  });

  it('verifies all 4 B1-04 damage inputs against exact §3.4 formula targets and real v26 gear/skill sources', () => {
    // 1. Exact formula table verification
    expect(calculateDamage(makeBaseFormulaInput({ targetDefense: 18000 })).mainDamage).toBe(485);
    expect(calculateDamage(makeBaseFormulaInput({ targetDefense: 18000, flatDefPen: 1000 })).mainDamage).toBe(500);
    expect(calculateDamage(makeBaseFormulaInput({ targetDefense: 18000, pctDefPen: 20 })).mainDamage).toBe(541);
    expect(
      calculateDamage(makeBaseFormulaInput({ targetDefense: 18000, flatDefPen: 1000, pctDefPen: 20 })).mainDamage
    ).toBe(555);
    expect(calculateDamage(makeBaseFormulaInput({ isBackAttack: false, backAttackBonusPct: 10 })).mainDamage).toBe(1000);
    expect(calculateDamage(makeBaseFormulaInput({ isBackAttack: true, backAttackBonusPct: 10 })).mainDamage).toBe(1100);
    expect(calculateDamage(makeBaseFormulaInput({ isCounter: true })).mainDamage).toBe(1250);
    expect(calculateDamage(makeBaseFormulaInput({ isCounter: true, counterExtraBonusPct: 25 })).mainDamage).toBe(1562);
    expect(calculateDamage(makeBaseFormulaInput({ isCounter: true, counterExtraBonusPct: 47 })).mainDamage).toBe(1837);
    expect(calculateDamage(makeBaseFormulaInput({ isCounter: true, halgiCounterBaseAtkBonusPct: 40 })).mainDamage).toBe(1750);

    // 2. Source resolver deduplication & formal-slot routing
    const mods = resolveDamageModifiersV26({
      skillId: 'ek_d',
      attackerLevel: 85,
      weaponTemplateId: 'm5_wpn_starter_dagger_18',
      terraniteBreakActive: true,
      riftBreakActive: true,
      accessories: [
        { uid: 'r1', slot: 'ring', templateId: 'm3_epic_refined_ring_85', counterBonusPct: 25 },
        { uid: 'n1', slot: 'necklace', templateId: 'm2_epic_executioner_ring_55', counterBonusPct: 22 },
        { uid: 'b1', slot: 'bracelet', templateId: 'm3_epic_ice_princess_85', counterBonusPct: 18 },
      ],
    });
    expect(mods.flatDefPen).toBe(850);
    expect(mods.pctDefPen).toBe(10); // max(10, 6)
    expect(mods.backAttackBonusPct).toBe(10);
    expect(mods.counterExtraBonusPct).toBe(47); // refined(25) + executioner(22)
    expect(mods.halgiCounterBaseAtkBonusPct).toBe(18); // ice princess preserved; refined/executioner excluded!

    // 3. Real v26 Dungeon execution with Executioner Necklace + Refined Ring on counter hit
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const exec = instantiateGear(m1Data.gearPool.find((g) => g.id === 'm2_epic_executioner_ring_55')!, 'test_exec');
    const refined = instantiateGear(m1Data.gearPool.find((g) => g.id === 'm3_epic_refined_ring_85')!, 'test_refined');
    profile.inventory.push(exec, refined);
    expect(equipGearToExtendedSlot(profile, exec.uid).success).toBe(true);
    expect(equipGearToExtendedSlot(profile, refined.uid).success).toBe(true);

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
    e.x = 456;
    e.y = 390;
    e.hp = 10_000_000;
    e.maxHp = 10_000_000;
    e.aiState = 'windup'; // triggers counter!
    e.aiTick = 1;

    const empty = createEmptyRawInput();
    for (let t = 1; t <= 14; t++) {
      e.aiState = 'windup';
      run.step(t === 1 ? { ...empty, attack: true } : empty);
    }
    expect(run.counterCount).toBeGreaterThan(0);
    expect(run.totalDamageDealt).toBeGreaterThan(0);
  });

  it('verifies B1-05 Petrify physical-only 0.75x mitigation, natural expiry shatter cap, and Slow 0.65x scalable timing', () => {
    // Petrify: physical_percent & physical_fixed -> 750, magical_percent & magical_fixed -> 1000
    expect(
      calculateDamage(
        makeBaseFormulaInput({ damageMode: 'physical_fixed', isTargetPetrified: true })
      ).mainDamage
    ).toBe(750);
    expect(
      calculateDamage(
        makeBaseFormulaInput({
          damageMode: 'physical_percent',
          basePhysAtk: 1000,
          skillPercent: 100,
          skillFixedValue: 0,
          isTargetPetrified: true,
        })
      ).mainDamage
    ).toBe(750);
    expect(
      calculateDamage(
        makeBaseFormulaInput({ damageMode: 'magical_fixed', isTargetPetrified: true })
      ).mainDamage
    ).toBe(1000);
    expect(
      calculateDamage(
        makeBaseFormulaInput({
          damageMode: 'magical_percent',
          baseMagAtk: 1000,
          skillPercent: 100,
          skillFixedValue: 0,
          isTargetPetrified: true,
        })
      ).mainDamage
    ).toBe(1000);

    // Petrify natural expiry shatters min(150000, floor(maxHp * 0.05)); refresh does NOT double shatter
    const statuses: ActiveStatusInstance[] = [];
    applyStatusEffect(
      statuses,
      {
        type: 'petrify',
        baseChance: 1,
        statusLevel: 85,
        targetLevel: 85,
        targetStatusResist: 0,
        targetRace: 'humanoid',
        targetAnchored: false,
        targetIsGroggy: false,
        basePower: 0,
        durationTicks: 10,
        indepAtk: 1000,
        mainStat: 1000,
      }
    );
    // Refreshing petrify updates in place (length remains 1!)
    applyStatusEffect(
      statuses,
      {
        type: 'petrify',
        baseChance: 1,
        statusLevel: 85,
        targetLevel: 85,
        targetStatusResist: 0,
        targetRace: 'humanoid',
        targetAnchored: false,
        targetIsGroggy: false,
        basePower: 0,
        durationTicks: 5,
        indepAtk: 1000,
        mainStat: 1000,
      }
    );
    expect(statuses.length).toBe(1);
    let totalShatter = 0;
    for (let t = 0; t < 15; t++) {
      for (const p of tickStatuses(statuses, 10_000_000, true)) {
        totalShatter += p.damage;
      }
    }
    expect(totalShatter).toBe(150000); // Boss cap strictly once!

    // Slow 0.65x scalable tick formula: ceil(60 / 0.65) = 93
    expect(SLOW_SPEED_MULTIPLIER).toBe(0.65);
    expect(applySlowToScalableTicks(60, true)).toBe(93);
    expect(applySlowToScalableTicks(60, false)).toBe(60);

    // Live v26 Dojo Slow test: scalable skill freezes slowed duration at startup; mid-cast expiry keeps current cast slowed, next cast normal!
    const sim = new CombatSimulation(coreData, 80523, 26);
    sim.switchClass('weapon_master');
    sim.aiAttackEnabled = false;
    const scalableSkill = coreData.classPacks.weapon_master.skills.find(
      (s) => s.scalingMode === 'attack_speed' && s.slotKey === 'A'
    )!;
    // Normal cast duration
    expect(sim.tryStartSkill(scalableSkill, false)).toBe(true);
    const normalTicks = sim.player.skillEffectiveTotalTicks;
    sim.resetDojo();

    // Cast while slowed for only 2 ticks -> duration freezes at ceil(normalTicks / 0.65)!
    sim.player.statuses = [
      {
        type: 'slow',
        displayName: '减速',
        remainingTicks: 2,
        tickTimer: 30,
        stacks: 1,
        damagePerTick: 0,
        remainingTriggers: 0,
        sourceElem: null,
      },
    ];
    expect(sim.tryStartSkill(scalableSkill, false)).toBe(true);
    const slowedTicks = sim.player.skillEffectiveTotalTicks;
    expect(slowedTicks).toBe(Math.ceil(normalTicks / 0.65));

    // Step past slow expiry mid-cast -> current cast keeps slowedTicks; next cast returns to normalTicks!
    const empty = createEmptyRawInput();
    for (let t = 0; t < slowedTicks + 5; t++) sim.step(empty);
    expect(sim.player.statuses?.length ?? 0).toBe(0);
    sim.player.cooldowns[scalableSkill.id] = 0;
    expect(sim.tryStartSkill(scalableSkill, false)).toBe(true);
    expect(sim.player.skillEffectiveTotalTicks).toBe(normalTicks);

    // Petrify locks player actions in v26
    sim.resetDojo();
    const startX = sim.player.x;
    sim.player.statuses = [
      {
        type: 'petrify',
        displayName: '石化',
        remainingTicks: 10,
        tickTimer: 30,
        stacks: 1,
        damagePerTick: 0,
        remainingTriggers: 0,
        sourceElem: null,
      },
    ];
    sim.step({ ...empty, right: true });
    expect(sim.player.x).toBe(startX);
  });
});
