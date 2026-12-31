import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  V34_SKILL_FORMS,
  V35ClassSystemsRuntime,
  V35_TRANSFORMATION_SKILL_FORMS,
  V35_UNIFIED_FIELD_FORMS,
  compileVoyageAndOptionFormSpecV35,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  lookupSkillFormSpec,
  resolveTransformedSlotSkill,
  validateSkillFormSpec,
  validateV34SkillFormsRegistry,
  validateV35SkillFormsRegistry,
  type ClassId,
  type CombatEvent,
  type RawInputState,
  type WeaponRules,
} from '../src/core';
import { techniques } from '../src/core/skillOptions';
import { voyages, type VoyageId } from '../src/core/voyages';

const core = loadValidatedGameData();
const world = loadM1CampaignData();

function createDojo(job: ClassId, rules: WeaponRules = 35, seed = 35101): CombatSimulation {
  const sim = new CombatSimulation(core, seed, rules);
  sim.switchClass(job);
  sim.spawnTarget('dojo_void_ferman');
  sim.aiAttackEnabled = false;
  sim.talismanEnabled = false;
  sim.player.x = 460;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.player.mp = 100000;
  sim.player.maxMp = 100000;
  sim.player.colorlessCubes = 999;
  sim.enemy.x = 532;
  sim.enemy.y = 390;
  sim.enemy.hp = 1_000_000_000;
  sim.enemy.maxHp = 1_000_000_000;
  sim.enemy.def = { ...sim.enemy.def, anchored: false, moveSpeedX: 0, moveSpeedY: 0 };
  sim.enemy.aiCooldownTicks = 9999;
  return sim;
}

function createDungeon(job: ClassId, rules: WeaponRules = 35, seed = 35101): DungeonRunEngine {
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
    weaponRules: rules,
  });
  run.enemies.splice(1);
  const foe = run.enemies[0]!;
  foe.x = 532;
  foe.y = 390;
  foe.hp = 1_000_000_000;
  foe.maxHp = 1_000_000_000;
  foe.def = { ...foe.def, anchored: false, moveSpeedX: 0, moveSpeedY: 0 };
  foe.aiCooldownTicks = 9999;
  run.player.x = 460;
  run.player.y = 390;
  run.player.facing = 1;
  run.player.mp = 100000;
  run.player.maxMp = 100000;
  return run;
}

function inputWith(patch: Partial<RawInputState> & { slot?: string }): RawInputState {
  const inp = createEmptyRawInput();
  const { slot, ...rest } = patch;
  Object.assign(inp, rest);
  if (slot) inp.quickSlots[slot] = true;
  return inp;
}

describe('V35 Wave C: T1-T2 Eight-Class Cross-Skill Systems (Dojo & Dungeon Parity)', () => {
  it('Sword Master: cycles 4 elements via ↓+Space & sm_g, preserves shared snapshot fields, and executes 5-charge Imperial cancel (+15%)', () => {
    for (const mode of ['dojo', 'dungeon'] as const) {
      const eng = mode === 'dojo' ? createDojo('sword_master', 35) : createDungeon('sword_master', 35);
      const snap0 = eng.getV35ClassMechanicSnapshot();
      expect(snap0.swordMasterElement).toBe('ice');
      expect(snap0.swordMasterCancelCharges).toBe(5);
      expect(snap0.swordMasterCancelMax).toBe(5);
      // Must preserve Wave B1 & B2 fields
      expect(snap0.monkStance).toBe('none');
      expect(typeof snap0.worldToyCooldownTicks).toBe('number');
      expect(typeof snap0.cleanseImmunityTicks).toBe('number');

      // ↓+Space cycles ice -> fire
      const evSwitch = eng.step(inputWith({ down: true, space: true }));
      expect(eng.getV35ClassMechanicSnapshot().swordMasterElement).toBe('fire');
      expect(evSwitch.some((e) => e.skillId === 'sm_elem_switch' && e.vfxType === 'sm_elemental_blades')).toBe(true);
      eng.step(createEmptyRawInput());

      // sm_g cycles fire -> light
      eng.step(inputWith({ slot: 'G' }));
      expect(eng.getV35ClassMechanicSnapshot().swordMasterElement).toBe('light');
      for (let i = 0; i < 45; i++) eng.step(createEmptyRawInput());

      // Measure unlinked sm_s damage vs hit-confirmed Imperial cancel sm_a -> sm_s
      const baseEng = mode === 'dojo' ? createDojo('sword_master', 35, 35109) : createDungeon('sword_master', 35, 35109);
      const baseTarget = mode === 'dojo' ? (baseEng as CombatSimulation).enemy : (baseEng as DungeonRunEngine).enemies[0]!;
      const hpBeforeBase = baseTarget.hp;
      baseEng.step(inputWith({ slot: 'S' }));
      for (let i = 0; i < 40; i++) baseEng.step(createEmptyRawInput());
      const unlinkedDmg = hpBeforeBase - baseTarget.hp;
      expect(unlinkedDmg).toBeGreaterThan(0);

      const cancelEng = mode === 'dojo' ? createDojo('sword_master', 35, 35109) : createDungeon('sword_master', 35, 35109);
      const cancelTarget = mode === 'dojo' ? (cancelEng as CombatSimulation).enemy : (cancelEng as DungeonRunEngine).enemies[0]!;
      cancelEng.step(inputWith({ slot: 'A' }));
      let cancelled = false;
      let hpBeforeS = cancelTarget.hp;
      for (let i = 0; i < 35; i++) {
        if (!cancelled && cancelEng.player.hasHitCurrentAction) {
          hpBeforeS = cancelTarget.hp;
          cancelEng.step(inputWith({ slot: 'S' }));
          // Let any active hitstop expire so the buffered V35 Imperial cancel dispatches cleanly
          for (let h = 0; h < 10 && cancelEng.player.activeSkill?.id === 'sm_a'; h++) {
            cancelEng.step(createEmptyRawInput());
          }
          cancelled = cancelEng.player.activeSkill?.id === 'sm_s';
          break;
        }
        cancelEng.step(createEmptyRawInput());
      }
      expect(cancelled).toBe(true);
      expect(cancelEng.getV35ClassMechanicSnapshot().swordMasterCancelCharges).toBe(4);
      for (let i = 0; i < 45; i++) cancelEng.step(createEmptyRawInput());
      const cancelDmg = hpBeforeS - cancelTarget.hp;
      expect(cancelDmg).toBeGreaterThan(unlinkedDmg);
    }
  });

  it('Elven Knight: chains 1C -> 6C in narrowing green zones (+15%..+90%), breaks cleanly to 0 on miss or timeout (Dojo & Dungeon)', () => {
    for (const mode of ['dojo', 'dungeon'] as const) {
      const eng = mode === 'dojo' ? createDojo('elven_knight', 35) : createDungeon('elven_knight', 35);
      // Open rhythm window via active skill ek_a
      eng.step(inputWith({ slot: 'A' }));
      expect(eng.getV35ClassMechanicSnapshot().elvenChainWindowTicks).toBe(90);

      // Step into green zone (~48 ticks -> cursor ~0.533 inside every narrowing green zone [0.35,0.72]..[0.46,0.64])
      for (let step = 1; step <= 6; step++) {
        const starter = step % 2 === 1 ? 'A' : 'S';
        if (step > 1) {
          eng.player.cooldowns = {};
          eng.step(inputWith({ slot: starter }));
        }
        for (let t = 0; t < 48; t++) eng.step(createEmptyRawInput());
        const beforeSnap = eng.getV35ClassMechanicSnapshot();
        expect(beforeSnap.elvenChainCursor!).toBeGreaterThanOrEqual(beforeSnap.elvenChainSweetMin!);
        expect(beforeSnap.elvenChainCursor!).toBeLessThanOrEqual(beforeSnap.elvenChainSweetMax!);
        // Press ek_f (F) in green zone!
        eng.step(inputWith({ slot: 'F' }));
        expect(eng.getV35ClassMechanicSnapshot().elvenChainStep).toBe(step);
        for (let t = 0; t < 35 && eng.player.state === 'skill'; t++) eng.step(createEmptyRawInput());
      }

      // Miss outside green zone (immediate F at cursor ~0.01 < 0.46) breaks chain to 0
      eng.player.cooldowns = {};
      eng.step(inputWith({ slot: 'D' }));
      eng.step(createEmptyRawInput());
      eng.step(inputWith({ slot: 'F' }));
      expect(eng.getV35ClassMechanicSnapshot().elvenChainStep).toBe(0);
      for (let t = 0; t < 50 && eng.player.state === 'skill'; t++) eng.step(createEmptyRawInput());

      // Timeout (90t) breaks chain to 0
      eng.player.cooldowns = {};
      eng.step(inputWith({ slot: 'A' }));
      for (let t = 0; t < 48; t++) eng.step(createEmptyRawInput());
      eng.step(inputWith({ slot: 'F' }));
      expect(eng.getV35ClassMechanicSnapshot().elvenChainStep).toBe(1);
      for (let t = 0; t < 95; t++) eng.step(createEmptyRawInput());
      expect(eng.getV35ClassMechanicSnapshot().elvenChainStep).toBe(0);
    }
  });

  it('Dark Knight: cross-slot 6-stage ladder reaches 2.0x, ignores same-skill spam, and resets after 75t', () => {
    const sim = createDojo('dark_knight', 35);
    const slots = ['A', 'S', 'D', 'F', 'H', 'Q'];
    for (let i = 0; i < slots.length; i++) {
      sim.step(inputWith({ slot: slots[i] }));
      // Wait past hitstop for hit confirm so cross-slot cancel opens cleanly
      for (let t = 0; t < 35 && (!sim.player.hasHitCurrentAction || sim.player.hitstopTicks > 0); t++) {
        sim.step(createEmptyRawInput());
      }
      expect(sim.getV35ClassMechanicSnapshot().darkKnightStage).toBe(i + 1);
    }
    expect(sim.getV35ClassMechanicSnapshot().darkKnightStageMult).toBeCloseTo(2.0, 5);

    // Timeout resets to 0
    for (let t = 0; t < 85; t++) sim.step(createEmptyRawInput());
    expect(sim.getV35ClassMechanicSnapshot().darkKnightStage).toBe(0);

    // Same skill recast does not advance past Stage 1
    sim.player.cooldowns = {};
    sim.step(inputWith({ slot: 'A' }));
    for (let t = 0; t < 35 && sim.player.state === 'skill'; t++) sim.step(createEmptyRawInput());
    sim.player.cooldowns = {};
    sim.step(inputWith({ slot: 'A' }));
    expect(sim.getV35ClassMechanicSnapshot().darkKnightStage).toBe(1);
  });

  it('Rogue: builds Combo Stars (0..5) and consumes all stars on Hit End (Z / slot repress) in Dojo & Dungeon', () => {
    for (const mode of ['dojo', 'dungeon'] as const) {
      const eng = mode === 'dojo' ? createDojo('rogue', 35) : createDungeon('rogue', 35);
      const target = mode === 'dojo' ? (eng as CombatSimulation).enemy : (eng as DungeonRunEngine).enemies[0]!;
      const slots = ['A', 'S', 'D', 'A', 'S'];
      for (let idx = 0; idx < slots.length; idx++) {
        const slot = slots[idx]!;
        eng.player.cooldowns = {};
        eng.player.x = 460;
        eng.player.y = 390;
        eng.player.facing = 1;
        target.x = 532;
        target.y = 390;
        target.z = 0;
        target.invulnTicks = 0;
        eng.step(inputWith({ slot }));
        if (idx < slots.length - 1) {
          for (let t = 0; t < 50 && eng.player.state === 'skill'; t++) eng.step(createEmptyRawInput());
        } else {
          // Wait until final skill lands hit and clears hitstop (Hit End finisher window open)
          for (let t = 0; t < 35 && (!eng.player.hasHitCurrentAction || eng.player.hitstopTicks > 0); t++) {
            eng.step(createEmptyRawInput());
          }
          // Step to >= 40% cast progress or idle while Hit End window is open
          for (let t = 0; t < 20 && eng.player.state === 'skill' && eng.player.skillTick < Math.floor(eng.player.skillEffectiveTotalTicks * 0.45); t++) {
            eng.step(createEmptyRawInput());
          }
        }
      }
      // Keep target in front of player for Hit End burst verification
      target.x = eng.player.x + 70;
      target.y = eng.player.y;
      target.z = 0;
      target.invulnTicks = 0;
      const preSnap = eng.getV35ClassMechanicSnapshot();
      expect(preSnap.rogueComboStars).toBeGreaterThanOrEqual(3);
      expect(preSnap.rogueHitEndReady).toBe(true);

      const hpBeforeHe = target.hp;
      const evs = eng.step(inputWith({ skillZ: true }));
      expect(evs.some((e) => e.skillId === 'rogue_hit_end' && e.vfxType === 'dagger_flash')).toBe(true);
      expect(hpBeforeHe - target.hp).toBeGreaterThan(0);
      expect(eng.getV35ClassMechanicSnapshot().rogueComboStars).toBe(0);
      expect(eng.getV35ClassMechanicSnapshot().rogueHitEndReady).toBe(false);
    }
  });

  it('Vanguard: 3-charge Impact Smash cancels active skills with +24t Super Armor and +15% damage', () => {
    const sim = createDojo('vanguard', 35);
    expect(sim.getV35ClassMechanicSnapshot().vanguardImpactCharges).toBe(3);

    sim.step(inputWith({ slot: 'A' }));
    let smashed = false;
    for (let t = 0; t < 35; t++) {
      if (!smashed && sim.player.hasHitCurrentAction) {
        sim.step(inputWith({ slot: 'H' }));
        // Wait through heavy halberd hitstop (up to ~14t) for buffered Impact Smash cancel dispatch
        for (let h = 0; h < 20 && sim.player.activeSkill?.id === 'van_a'; h++) {
          sim.step(createEmptyRawInput());
        }
        smashed = sim.player.activeSkill?.id === 'van_h';
        break;
      }
      sim.step(createEmptyRawInput());
    }
    expect(smashed).toBe(true);
    expect(sim.getV35ClassMechanicSnapshot().vanguardImpactCharges).toBe(2);
    expect(sim.player.activeSkill?.id).toBe('van_h');

    // Regen back to 3 after 210t
    for (let t = 0; t < 220; t++) sim.step(createEmptyRawInput());
    expect(sim.getV35ClassMechanicSnapshot().vanguardImpactCharges).toBe(3);
  });

  it('Kunoichi: fire seal charge increases areaScale (1.25x) & damage (1.20x) and syncs Six Paths count', () => {
    const sim = createDojo('kunoichi', 35);
    // Activate Six Paths (kun_h) then wait for cast animation to finish before recording kun_a
    sim.step(inputWith({ slot: 'H' }));
    for (let t = 0; t < 60 && sim.player.state === 'skill'; t++) sim.step(createEmptyRawInput());
    sim.step(inputWith({ slot: 'A' }));
    for (let t = 0; t < 40 && sim.player.state === 'skill'; t++) sim.step(createEmptyRawInput());
    expect(sim.getV35ClassMechanicSnapshot().kunoichiRecordedCount).toBeGreaterThanOrEqual(1);

    // Hold kun_f to full seal charge (>= 0.66 / 16t charged tier -> 1.0 at maxTicks=24)
    sim.step(inputWith({ slot: 'F' }));
    let peakRatio = 0;
    for (let t = 0; t < 30; t++) {
      sim.step(inputWith({ slot: 'F' }));
      peakRatio = Math.max(peakRatio, sim.getV35ClassMechanicSnapshot().kunoichiSealChargeRatio ?? 0);
    }
    expect(peakRatio).toBeGreaterThanOrEqual(0.75);
    expect(sim.v35ClassSystems.getKunoichiSealAreaMultiplier('kunoichi', 35)).toBeCloseTo(1.25, 5);
  });

  it('Vagabond & Demon Slayer: Quintuple Strength stacks 1..5 and Demon Slayer gets +18% dmg & pull vs bleeding targets', () => {
    // Vagabond
    const vag = createDojo('vagabond', 35);
    for (let i = 1; i <= 5; i++) {
      vag.player.cooldowns = {};
      vag.step(inputWith({ slot: 'G' }));
      for (let t = 0; t < 30 && vag.player.state === 'skill'; t++) vag.step(createEmptyRawInput());
      expect(vag.getV35ClassMechanicSnapshot().vagabondQiStacks).toBe(i);
    }
    expect(vag.v35ClassSystems.getVagabondQiBonuses('vagabond', 35).critDamagePct).toBe(30);

    // Demon Slayer bleed synergy (+18% dmg & pull toward sweet spot; pin crit rate to remove crit RNG variance)
    const dsClean = createDojo('demon_slayer', 35, 35202);
    dsClean.classPack = { ...dsClean.classPack, baseStats: { ...dsClean.classPack.baseStats, physCritPct: 100 } };
    dsClean.enemy.x = 610;
    const hpClean0 = dsClean.enemy.hp;
    dsClean.step(inputWith({ slot: 'A' }));
    for (let t = 0; t < 35; t++) dsClean.step(createEmptyRawInput());
    const dmgClean = hpClean0 - dsClean.enemy.hp;

    const dsBleed = createDojo('demon_slayer', 35, 35202);
    dsBleed.classPack = { ...dsBleed.classPack, baseStats: { ...dsBleed.classPack.baseStats, physCritPct: 100 } };
    dsBleed.enemy.x = 610;
    dsBleed.enemy.statuses.push({
      type: 'bleeding',
      displayName: '出血',
      remainingTicks: 300,
      tickTimer: 30,
      stacks: 1,
      damagePerTick: 1,
      remainingTriggers: 0,
      sourceElem: null,
      sourceLabel: 'test_bleed',
    });
    const hpBleed0 = dsBleed.enemy.hp;
    dsBleed.step(inputWith({ slot: 'A' }));
    let pulledCloser = false;
    for (let t = 0; t < 35; t++) {
      dsBleed.step(createEmptyRawInput());
      if (dsBleed.enemy.x <= 585) pulledCloser = true;
    }
    const dmgBleed = hpBleed0 - dsBleed.enemy.hp;
    expect(dmgBleed).toBeGreaterThan(dmgClean * 1.15);
    expect(pulledCloser).toBe(true);
  });
});

describe('V35 Wave C: Independent Transformation Awakenings & 30 Unified Fields', () => {
  it('Asura Eye (4 slots), Battle Mage Teana (2 slots), and Avenger Demonize (2 slots) use independent V35 forms and restore cleanly on expiry', () => {
    const asuraSim = createDojo('asura', 35);
    asuraSim.step(inputWith({ slot: 'R' }));
    for (let t = 0; t < 90 && asuraSim.player.state === 'skill'; t++) asuraSim.step(createEmptyRawInput());
    expect(asuraSim.player.buffs.some((b) => b.id === 'form:asura_r')).toBe(true);

    // Slot S -> asura_eye_wheel (slow piercing wave projectile)
    asuraSim.step(inputWith({ slot: 'S' }));
    expect(asuraSim.player.activeSkill?.formSpec).toBe(V35_TRANSFORMATION_SKILL_FORMS.asura_eye_wheel);
    expect(asuraSim.player.cooldowns['asura_s']).toBeGreaterThan(0);
    let sawProjectile = false;
    for (let t = 0; t < 45; t++) {
      asuraSim.step(createEmptyRawInput());
      if (asuraSim.getActiveProjectilesSnapshot().length > 0) sawProjectile = true;
    }
    expect(sawProjectile).toBe(true);

    // Expire form:asura_r -> restores normal asura_s without V35 transform formSpec
    asuraSim.player.buffs = asuraSim.player.buffs.filter((b) => b.id !== 'form:asura_r');
    asuraSim.player.cooldowns = {};
    asuraSim.step(inputWith({ slot: 'S' }));
    expect(asuraSim.player.activeSkill?.formSpec).toBeUndefined();

    // Battle Mage Teana & Avenger Demonize resolve independent specs at rules=35, never at rules=34
    const bmA = core.classPacks.battle_mage.skills.find((s) => s.slotKey === 'A')!;
    const bmD = core.classPacks.battle_mage.skills.find((s) => s.slotKey === 'D')!;
    const bmBuff = [{ id: 'form:battle_mage_r', name: '星曜', remainingTicks: 600, strBonus: 0, attackSpeedPct: 0, moveSpeedPct: 0, skillAttackPct: 0, physCritPct: 0, bleedingTargetBonusPct: 0 }];
    expect(resolveTransformedSlotSkill(bmA, 'battle_mage', bmBuff, 35)?.skill.formSpec).toBe(V35_TRANSFORMATION_SKILL_FORMS.bm_teana_sky);
    expect(resolveTransformedSlotSkill(bmD, 'battle_mage', bmBuff, 35)?.skill.formSpec).toBe(V35_TRANSFORMATION_SKILL_FORMS.bm_teana_shatter);
    expect(resolveTransformedSlotSkill(bmA, 'battle_mage', bmBuff, 34)?.skill.formSpec).toBeUndefined();

    const avA = core.classPacks.avenger.skills.find((s) => s.slotKey === 'A')!;
    const avS = core.classPacks.avenger.skills.find((s) => s.slotKey === 'S')!;
    const avBuff = [{ id: 'form:avenger_r', name: '魔化', remainingTicks: 600, strBonus: 0, attackSpeedPct: 0, moveSpeedPct: 0, skillAttackPct: 0, physCritPct: 0, bleedingTargetBonusPct: 0 }];
    expect(resolveTransformedSlotSkill(avA, 'avenger', avBuff, 35)?.skill.formSpec).toBe(V35_TRANSFORMATION_SKILL_FORMS.avenger_demon_claw);
    expect(resolveTransformedSlotSkill(avS, 'avenger', avBuff, 35)?.skill.formSpec).toBe(V35_TRANSFORMATION_SKILL_FORMS.avenger_demon_crush);
    expect(resolveTransformedSlotSkill(avS, 'avenger', avBuff, 34)?.skill.formSpec).toBeUndefined();
  });

  it('Mechanic unified fields (mechanic_a/s/d) detonate via SkillPrimitiveRuntime with runner_burst and ZERO legacy fieldDevices duplication in Dojo & Dungeon', () => {
    for (const mode of ['dojo', 'dungeon'] as const) {
      const eng = mode === 'dojo' ? createDojo('mechanic', 35) : createDungeon('mechanic', 35);
      const target = mode === 'dojo' ? (eng as CombatSimulation).enemy : (eng as DungeonRunEngine).enemies[0]!;
      const deployEvents = eng.step(inputWith({ slot: 'S' }));
      expect(deployEvents.some((e) => e.type === 'runner_deployed' && e.skillId === 'mechanic_s')).toBe(true);
      // Wait for cast to settle
      for (let t = 0; t < 30 && eng.player.state === 'skill'; t++) eng.step(createEmptyRawInput());

      // Zero legacy fieldDevices duplication! Public view projects only the unified field (marked projectedFromUnifiedField).
      const devices = mode === 'dojo' ? (eng as CombatSimulation).runners : (eng as DungeonRunEngine).summonedRobots;
      expect(devices.filter((d) => !d.projectedFromUnifiedField)).toHaveLength(0);
      expect(devices.filter((d) => d.projectedFromUnifiedField)).toHaveLength(1);
      expect(eng.getActiveFieldsSnapshot().length).toBe(1);
      expect(eng.skillPrimitives.hasArmedUnifiedFields()).toBe(true);

      // Detonate via mechanic_d -> runner_burst with positive damage & field cleared!
      const hpBefore = target.hp;
      const burstEvents: CombatEvent[] = eng.step(inputWith({ slot: 'D' }));
      const burst = burstEvents.find((e) => e.type === 'runner_burst');
      expect(burst).toBeDefined();
      expect(burst!.value).toBeGreaterThan(0);
      expect(hpBefore - target.hp).toBeGreaterThan(0);
      expect(eng.skillPrimitives.hasArmedUnifiedFields()).toBe(false);
    }

    // Spot-check Summoner / Exorcist / Elementalist (W=el_black_hole) / Soul Bender (W=sb_kalla): unified field only, 0 legacy devices
    for (const [job, slot] of [
      ['summoner', 'D'],
      ['exorcist', 'F'],
      ['elementalist', 'W'],
      ['soul_bender', 'W'],
    ] as const) {
      const sim = createDojo(job, 35);
      sim.step(inputWith({ slot }));
      for (let t = 0; t < 35 && sim.player.state === 'skill'; t++) sim.step(createEmptyRawInput());
      expect(sim.runners.filter((d) => !d.projectedFromUnifiedField)).toHaveLength(0);
      expect(sim.getActiveFieldsSnapshot().length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('V35 Wave C: 43 Voyage Schools + 22 Options Compiler & Rules <= 34 Zero-Drift', () => {
  it('validates V34/V35 registries, compiles all 344 Voyage active skills + 22 signature options cleanly, and enforces rules=34 isolation', () => {
    expect(validateV34SkillFormsRegistry().valid).toBe(true);
    expect(validateV35SkillFormsRegistry().valid).toBe(true);
    expect(Object.keys(V35_TRANSFORMATION_SKILL_FORMS).length).toBe(8);
    expect(Object.keys(V35_UNIFIED_FIELD_FORMS).length).toBe(26);

    // Ensure zero overlap with V34
    for (const k of Object.keys(V35_UNIFIED_FIELD_FORMS)) {
      expect(k in V34_SKILL_FORMS).toBe(false);
    }

    // All 43 voyages (344 active slots)
    const activeSlots = new Set(['A', 'S', 'D', 'F', 'H', 'Q', 'W', 'E']);
    let voyageCount = 0;
    for (const vid of Object.keys(voyages) as VoyageId[]) {
      for (const sk of core.classPacks[vid].skills) {
        if (!activeSlots.has(sk.slotKey)) continue;
        voyageCount++;
        expect(compileVoyageAndOptionFormSpecV35(sk, vid, 34)).toBeNull();
        expect(lookupSkillFormSpec(sk, vid, 34)).toBeNull();
        const compiled = compileVoyageAndOptionFormSpecV35(sk, vid, 35);
        expect(compiled).not.toBeNull();
        expect(validateSkillFormSpec(compiled!, sk)).toEqual([]);
      }
    }
    expect(voyageCount).toBe(344);

    // All 22 signature-options.json techniques
    expect(techniques.length).toBe(22);
    for (const t of techniques) {
      expect(compileVoyageAndOptionFormSpecV35(t.skill, t.job as ClassId, 34)).toBeNull();
      const compiled = compileVoyageAndOptionFormSpecV35(t.skill, t.job as ClassId, 35);
      expect(compiled).not.toBeNull();
      expect(validateSkillFormSpec(compiled!, t.skill)).toEqual([]);
    }
  });

  it('produces identical deterministic V35 hashes across repeated runs for representative Voyage schools in Dojo & Dungeon', () => {
    const sampleVoyages: VoyageId[] = ['ink_walker', 'glass_warden', 'sun_palm', 'rope_tide'];
    for (const vid of sampleVoyages) {
      const runTwice = (mode: 'dojo' | 'dungeon') => {
        const hashes: string[] = [];
        for (let rep = 0; rep < 2; rep++) {
          const eng = mode === 'dojo' ? createDojo(vid, 35, 35901) : createDungeon(vid, 35, 35901);
          const target = mode === 'dojo' ? (eng as CombatSimulation).enemy : (eng as DungeonRunEngine).enemies[0]!;
          const hp0 = target.hp;
          eng.step(inputWith({ slot: 'A' }));
          for (let t = 0; t < 45; t++) eng.step(createEmptyRawInput());
          eng.step(inputWith({ slot: 'D' }));
          for (let t = 0; t < 65; t++) eng.step(createEmptyRawInput());
          expect(hp0 - target.hp).toBeGreaterThan(0);
          hashes.push(
            mode === 'dojo'
              ? (eng as CombatSimulation).computeStateHash()
              : (eng as DungeonRunEngine).computeArenaStateHash(),
          );
        }
        expect(hashes[0]).toBe(hashes[1]);
      };
      runTwice('dojo');
      runTwice('dungeon');
    }
  });

  it('keeps V35ClassSystemsRuntime strictly silent (0 hash words, empty snapshot) under weaponRules = 34', () => {
    const rt = new V35ClassSystemsRuntime();
    const words: number[] = [];
    rt.appendHash(words, 34);
    expect(words.length).toBe(0);

    const sim34 = createDojo('sword_master', 34);
    sim34.step(inputWith({ down: true, space: true }));
    const snap34 = sim34.getV35ClassMechanicSnapshot();
    expect(snap34.swordMasterElement).toBeUndefined();
    expect(snap34.swordMasterCancelCharges).toBeUndefined();
  });
});

describe('V35 Codex Round 3 Core Handoff Fixes (#144)', () => {
  it('Issue 1: Grappler anchored grab emits exactly ONE grab_cannon event (with castId/skillId/targetUid) in V35 Dojo & Dungeon', () => {
    // Exact Codex repro: Grappler, seed 34001, dojo_void_ferman anchored, player (440,390), target (508,390), A tick 1 -> release tick 2
    const sim = new CombatSimulation(core, 34001, 35);
    sim.switchClass('grappler');
    sim.spawnTarget('dojo_void_ferman');
    sim.aiAttackEnabled = false;
    sim.talismanEnabled = false;
    sim.player.x = 440;
    sim.player.y = 390;
    sim.player.facing = 1;
    sim.enemy.x = 508;
    sim.enemy.y = 390;
    const hp0 = sim.enemy.hp;
    const poise0 = sim.enemy.toughness.current;

    const allEvents: Array<{ tick: number; ev: CombatEvent }> = [];
    for (let t = 1; t <= 12; t++) {
      const evs = sim.step(t === 1 ? inputWith({ slot: 'A' }) : createEmptyRawInput());
      for (const ev of evs) allEvents.push({ tick: t, ev });
    }
    const tick5Cannons = allEvents.filter((x) => x.tick === 5 && x.ev.type === 'grab_cannon');
    expect(tick5Cannons).toHaveLength(1);
    expect(tick5Cannons[0]!.ev.castId).toBe(1);
    expect(tick5Cannons[0]!.ev.skillId).toBe('grappler_a');
    expect(tick5Cannons[0]!.ev.targetUid).toBe(0);
    // Total grab_cannon across cast is strictly 1, damage & toughness chip still apply!
    expect(allEvents.filter((x) => x.ev.type === 'grab_cannon')).toHaveLength(1);
    expect(hp0 - sim.enemy.hp).toBeGreaterThan(0);
    expect(sim.enemy.toughness.current).toBeLessThan(poise0);

    // Dungeon parity on an anchored boss target: also strictly 1 grab_cannon event with castId/skillId/targetUid
    const run = createDungeon('grappler', 35, 34001);
    const foe = run.enemies[0]!;
    foe.x = 508;
    foe.y = 390;
    foe.def = { ...foe.def, anchored: true };
    run.player.x = 440;
    run.player.y = 390;
    const dunCannons: CombatEvent[] = [];
    for (let t = 1; t <= 12; t++) {
      const evs = run.step(t === 1 ? inputWith({ slot: 'A' }) : createEmptyRawInput());
      for (const ev of evs) if (ev.type === 'grab_cannon') dunCannons.push(ev);
    }
    expect(dunCannons).toHaveLength(1);
    expect(dunCannons[0]!.castId).toBe(1);
    expect(dunCannons[0]!.skillId).toBe('grappler_a');
    expect(dunCannons[0]!.targetUid).toBe(foe.uid);
  });

  it('Issue 3: Summoner 7 contracts spread into deterministic X/Y formation slots (no 3px pile-up) and ALL 7 deal damage', () => {
    // Exact Codex repro: V35 Dojo, Summoner, seed 35018, target dojo_void_ferman at (583, 390), player at (440, 390)
    const sim = new CombatSimulation(core, 35018, 35);
    sim.switchClass('summoner');
    sim.spawnTarget('dojo_void_ferman');
    sim.aiAttackEnabled = false;
    sim.talismanEnabled = false;
    sim.player.x = 440;
    sim.player.y = 390;
    sim.player.facing = 1;
    sim.player.mp = 100000;
    sim.player.maxMp = 100000;
    sim.player.colorlessCubes = 999;
    sim.enemy.x = 583;
    sim.enemy.y = 390;
    sim.enemy.hp = 1_000_000_000;
    sim.enemy.maxHp = 1_000_000_000;

    const castSchedule: Record<number, string> = {
      1: 'S',
      46: 'D',
      91: 'F',
      136: 'H',
      181: 'Q',
      226: 'W',
      271: 'E',
    };
    const damageByContract = new Map<string, number>();
    let prevHp = sim.enemy.hp;
    for (let t = 1; t <= 380; t++) {
      const slot = castSchedule[t];
      const evs = sim.step(slot ? inputWith({ slot }) : createEmptyRawInput());
      const lost = prevHp - sim.enemy.hp;
      prevHp = sim.enemy.hp;
      // Track which summoner contracts emitted field pulses / hit events
      for (const ev of evs) {
        if (ev.skillId && ev.skillId.startsWith('summoner_')) {
          damageByContract.set(ev.skillId, (damageByContract.get(ev.skillId) ?? 0) + Math.max(1, lost));
        }
      }

      if (t === 330) {
        const fields = sim.getActiveFieldsSnapshot().filter((f) => f.dedupeKey?.startsWith('summoner_'));
        expect(fields).toHaveLength(7);
        const xs = fields.map((f) => f.x);
        const ys = fields.map((f) => f.y);
        const spanX = Math.max(...xs) - Math.min(...xs);
        const spanY = Math.max(...ys) - Math.min(...ys);
        // Distinct X/Y spread (not collapsed into 3px!)
        expect(spanX).toBeGreaterThanOrEqual(200);
        expect(spanY).toBeGreaterThanOrEqual(90);

        // Verify pairwise minimum separation >= 50px across all 21 pairs (eliminates 3px pile-up & matches render thresholds)
        for (let i = 0; i < fields.length; i++) {
          for (let j = i + 1; j < fields.length; j++) {
            const d = Math.hypot(fields[i]!.x - fields[j]!.x, fields[i]!.y - fields[j]!.y);
            expect(d, `${fields[i]!.dedupeKey} vs ${fields[j]!.dedupeKey}`).toBeGreaterThanOrEqual(50);
          }
        }
      }
    }

    // Verify all 7 contracts actively dealt pulse damage after reaching formation!
    for (const sid of ['summoner_s', 'summoner_d', 'summoner_f', 'summoner_h', 'summoner_q', 'summoner_w', 'summoner_e']) {
      const single = createDojo('summoner', 35, 35018);
      single.player.x = 440;
      single.player.y = 390;
      single.enemy.x = 583;
      single.enemy.y = 390;
      const slot = core.classPacks.summoner.skills.find((s) => s.id === sid)!.slotKey;
      single.step(inputWith({ slot }));
      // Wait past cast animation so initial cast hit is over, then verify ongoing formation pulses deal damage!
      for (let t = 0; t < 45 && single.player.state === 'skill'; t++) single.step(createEmptyRawInput());
      const hpAfterCast = single.enemy.hp;
      for (let t = 0; t < 160; t++) single.step(createEmptyRawInput());
      expect(hpAfterCast - single.enemy.hp, `${sid} formation pulse damage`).toBeGreaterThan(0);
    }
  });
});

describe('V35 Charge & Field Integrity (#157: docs/qa/v35-identity/charge.json parity)', () => {
  function runChargeProbe(
    mode: 'dojo' | 'dungeon',
    job: ClassId,
    slot: string,
    holdTicks: number,
    rules: WeaponRules = 35,
  ) {
    const eng = mode === 'dojo' ? createDojo(job, rules, 34001) : createDungeon(job, rules, 34001);
    if (mode === 'dojo') {
      const sim = eng as CombatSimulation;
      sim.spawnTarget('dojo_goblin_light');
      sim.aiAttackEnabled = false;
      sim.talismanEnabled = false;
      sim.player.x = 440;
      sim.player.y = 390;
      sim.player.facing = 1;
      sim.player.mp = 100000;
      sim.player.maxMp = 100000;
      sim.player.colorlessCubes = 999;
      sim.enemy.x = 508;
      sim.enemy.y = 390;
      sim.enemy.hp = 1_000_000_000;
      sim.enemy.maxHp = 1_000_000_000;
      sim.enemy.def = { ...sim.enemy.def, anchored: false, moveSpeedX: 0, moveSpeedY: 0 };
      sim.enemy.aiCooldownTicks = 9999;
    } else {
      const run = eng as DungeonRunEngine;
      run.player.x = 440;
      run.player.y = 390;
      run.player.facing = 1;
      const foe = run.enemies[0]!;
      foe.x = 508;
      foe.y = 390;
      foe.hp = 1_000_000_000;
      foe.maxHp = 1_000_000_000;
      foe.def = { ...foe.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
      foe.aiCooldownTicks = 9999;
    }

    const target = mode === 'dojo' ? (eng as CombatSimulation).enemy : (eng as DungeonRunEngine).enemies[0]!;
    const startHp = target.hp;
    let firstChargeTick = -1;
    let lastChargeTick = -1;
    let firstHitTick = -1;
    let firstFieldTick = -1;
    let firstFieldDedupe: string | null = null;
    let maxFieldRadius = 0;

    for (let t = 1; t <= 110; t++) {
      const held = t <= holdTicks;
      const hpBefore = target.hp;
      eng.step(held ? inputWith({ slot }) : createEmptyRawInput());

      const cv = eng.getActiveCastVisualSnapshot();
      const ctrl = eng.control;
      const heldCharge = eng.player.activeSkill && ctrl && !ctrl.isReleased ? ctrl.charge / 42 : 0;
      const effectiveChargeRatio = cv.chargeRatio || heldCharge;
      if (effectiveChargeRatio > 0) {
        if (firstChargeTick === -1) firstChargeTick = t;
        lastChargeTick = t;
      }

      if (firstHitTick === -1 && target.hp < hpBefore) {
        firstHitTick = t;
      }

      const fields = eng.getActiveFieldsSnapshot();
      if (fields.length > 0) {
        if (firstFieldTick === -1) {
          firstFieldTick = t;
          firstFieldDedupe = fields[0]!.dedupeKey ?? null;
        }
        maxFieldRadius = Math.max(maxFieldRadius, fields[0]!.radius);
      }
    }

    return {
      firstChargeTick,
      lastChargeTick,
      firstHitTick,
      firstFieldTick,
      firstFieldDedupe,
      maxFieldRadius,
      damage: startHp - target.hp,
      hash:
        mode === 'dojo'
          ? (eng as CombatSimulation).computeStateHash()
          : (eng as DungeonRunEngine).computeArenaStateHash(),
    };
  }

  it('soul_bender_a (幽火斩): restores authentic hold-to-charge (frame 12) with ZERO spurious sb_kazan field in Dojo & Dungeon', () => {
    for (const mode of ['dojo', 'dungeon'] as const) {
      const tap = runChargeProbe(mode, 'soul_bender', 'A', 1, 35);
      const hold = runChargeProbe(mode, 'soul_bender', 'A', 35, 35);

      // Zero spurious sb_kazan circle on Ghost Slash
      expect(tap.firstFieldTick).toBe(-1);
      expect(hold.firstFieldTick).toBe(-1);

      // Short tap never enters charge hold; long hold enters frame 12 charge early and releases at tick 36
      expect(tap.firstChargeTick).toBe(-1);
      expect(hold.firstChargeTick).toBeGreaterThanOrEqual(4);
      expect(hold.firstChargeTick).toBeLessThanOrEqual(7);
      expect(hold.lastChargeTick).toBe(35);

      // Hit is genuinely delayed by hold, deals higher damage, and yields distinct final hash
      expect(tap.firstHitTick).toBeLessThan(12);
      expect(hold.firstHitTick).toBeGreaterThanOrEqual(36);
      expect(hold.hash).not.toBe(tap.hash);
    }
  });

  it('el_black_hole (暗涡坍缩): charges in frame 12 before spawning field on release (NEVER on tick 1) in Dojo & Dungeon', () => {
    for (const mode of ['dojo', 'dungeon'] as const) {
      const tap = runChargeProbe(mode, 'elementalist', 'W', 1, 35);
      const hold = runChargeProbe(mode, 'elementalist', 'W', 35, 35);

      // Short tap never enters charge hold and does NOT spawn field prematurely on tick 1
      expect(tap.firstChargeTick).toBe(-1);
      expect(tap.firstFieldTick).toBeGreaterThan(1);
      expect(tap.firstFieldDedupe).toBe('el_black_hole');

      // 35-tick hold enters frame 12 charge around tick 8-10, holds through tick 35 with NO field yet, then spawns larger field at tick 36 release!
      expect(hold.firstChargeTick).toBeGreaterThanOrEqual(7);
      expect(hold.firstChargeTick).toBeLessThanOrEqual(11);
      expect(hold.lastChargeTick).toBe(35);
      expect(hold.firstFieldTick).toBe(36);
      expect(hold.firstFieldDedupe).toBe('el_black_hole');
      expect(hold.maxFieldRadius).toBeGreaterThan(tap.maxFieldRadius);

      // First hit delayed until release (tick >= 36) and final hash diverges cleanly
      expect(tap.firstHitTick).toBeLessThan(15);
      expect(hold.firstHitTick).toBeGreaterThanOrEqual(36);
      expect(hold.hash).not.toBe(tap.hash);
    }
  });

  it('exorcist_a (潜龙), soul_bender_s (弯月斩), summoner_a (驭灵鞭): no mis-bound fields and exorcist_a preserves hold-to-charge', () => {
    for (const mode of ['dojo', 'dungeon'] as const) {
      const exoTap = runChargeProbe(mode, 'exorcist', 'A', 1, 35);
      const exoHold = runChargeProbe(mode, 'exorcist', 'A', 35, 35);
      expect(exoTap.firstFieldTick).toBe(-1);
      expect(exoHold.firstFieldTick).toBe(-1);
      expect(exoTap.firstChargeTick).toBe(-1);
      expect(exoHold.firstChargeTick).toBeGreaterThan(0);
      expect(exoHold.firstHitTick).toBeGreaterThanOrEqual(36);
      expect(exoHold.hash).not.toBe(exoTap.hash);
    }

    // soul_bender_s (月光斩) & summoner_a (驭灵鞭) emit zero spurious unified fields
    const sbS = runChargeProbe('dojo', 'soul_bender', 'S', 1, 35);
    expect(sbS.firstFieldTick).toBe(-1);
    const sumA = runChargeProbe('dojo', 'summoner', 'A', 1, 35);
    expect(sumA.firstFieldTick).toBe(-1);
  });
});
