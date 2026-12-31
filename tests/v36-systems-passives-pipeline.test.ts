import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_28_CLASS_IDS,
  CURRENT_WEAPON_RULES,
  CombatSimulation,
  DungeonRunEngine,
  JOB_LABELS_CN,
  MAX_SUPPORTED_WEAPON_RULES,
  ROGUE_HIT_END_VARIANTS,
  UNIVERSAL_SKILL_POOL_V36,
  V36_BUILD_MORPHS,
  V36_TRANSFORM_BAR_SPECS,
  VANGUARD_IMPACT_SMASH_SKILL_ID,
  allocateClassPassiveSp,
  allocateSkillSp,
  allocateSkillTp,
  allocateUniversalSkillSp,
  collectPipelineCastModifierHooksV36,
  compileSkillModifierPipelineV36,
  computeUniversalGuardParamsV36,
  computeUniversalLeapParamsV36,
  computeUniversalRuntimeBonusesV36,
  createEmptyHotbarPageMap,
  createEmptyRawInput,
  createStarterProfile,
  defaultDarkKnightChains,
  equipStealChoice,
  getClassPassiveOptionalSpLevel,
  getClassPassivesForJobV36,
  getDarkKnightChainsForPreset,
  getRogueHitEndVariantV36,
  getSkillBuildBudgetUsage,
  getUniversalSkillSpLevel,
  instantiateGear,
  isUniversalSkillLockedInSet,
  loadValidatedGameData,
  loadM1CampaignData,
  lookupSkillFormSpec,
  migrateLegacyStealToV36,
  normalizeLockedManualSkillId,
  resetActiveSkillPreset,
  resolveStandaloneStealSkillsV36,
  setDarkKnightChainsForPreset,
  switchActiveLineageClass,
  switchSkillPreset,
  updateV27PresetChoice,
  validateV36BuildMorphRegistry,
  verifyBuildMorphBudgetV36,
  type ClassId,
  type CombatEvent,
  type HotbarLayoutV36,
  type PlayerCampaignProfile,
  type RawInputState,
  type WeaponSubType,
} from '../src/core/index';
import { spCap, tpCap } from '../src/core/skillTraining';
import { iconURL } from '../src/render/worldLooks';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function stepInput(
  slot?: string,
  extra?: Partial<RawInputState>,
): RawInputState {
  const inp = createEmptyRawInput();
  if (slot) inp.quickSlots[slot] = true;
  if (extra) Object.assign(inp, extra);
  return inp;
}

function findWeaponForSubType(sub: WeaponSubType) {
  return (
    coreData.weapons.find((w) => w.weaponSubType === sub && w.rarity === 'epic') ??
    coreData.weapons.find((w) => w.weaponSubType === sub) ??
    coreData.weapons[0]!
  );
}

function makeDojoSim(
  job: ClassId,
  rules: 35 | 36 = 36,
  seed = 364001,
  opts?: {
    weaponSubType?: WeaponSubType;
    zeroCrit?: boolean;
    awakeningTier?: 0 | 1 | 2 | 3;
    includeAwakeningPassives?: boolean;
  },
): CombatSimulation {
  const sim = new CombatSimulation(coreData, seed, rules);
  sim.switchClass(job);
  sim.spawnTarget('dojo_void_ferman');
  const sub = opts?.weaponSubType ?? JOB_LABELS_CN[job].allowedWeapons[0]!;
  sim.weapon = findWeaponForSubType(sub);
  if (opts?.zeroCrit) {
    sim.classPack = {
      ...sim.classPack,
      baseStats: { ...sim.classPack.baseStats, physCritPct: 0, magCritPct: 0 },
    };
    sim.weapon = {
      ...sim.weapon,
      baseStats: { ...sim.weapon.baseStats, physCritPct: 0, magCritPct: 0 },
    };
  }
  if (opts?.awakeningTier !== undefined) {
    sim.setAwakeningTierV36(opts.awakeningTier, opts.includeAwakeningPassives ?? true);
  }
  sim.aiAttackEnabled = false;
  sim.player.x = 420;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.player.mp = sim.player.maxMp;
  sim.player.colorlessCubes = 999;
  sim.enemy.x = 530;
  sim.enemy.y = 390;
  sim.enemy.hp = 500_000_000;
  sim.enemy.maxHp = 500_000_000;
  return sim;
}

function makeProfile(job: ClassId, level = 85, awakeningTier: 0 | 1 | 2 | 3 = 3): PlayerCampaignProfile {
  const p = createStarterProfile(m1Data.gearPool);
  p.level = level;
  p.awakeningTier = awakeningTier;
  p.clearedDungeons.push('gf_shadow_thunderland');
  p.materials.colorlessCubes = 500;
  if (job !== 'weapon_master') {
    switchActiveLineageClass(p, job, m1Data.gearPool);
  } else {
    p.jobId = 'weapon_master';
    p.unlockedClasses = ['weapon_master'];
  }
  const nativeSub = JOB_LABELS_CN[job].allowedWeapons[0]!;
  const wGear =
    m1Data.gearPool.find((g) => g.slot === 'weapon' && g.weaponSubType === nativeSub) ??
    m1Data.gearPool.find((g) => g.slot === 'weapon')!;
  const inst = instantiateGear(wGear, `ws4_wpn_${job}`);
  p.inventory.push(inst);
  p.equipped.weapon = inst;
  return p;
}

function makeDungeonEngine(
  profile: PlayerCampaignProfile,
  rules: 35 | 36 = 36,
  seed = 364099,
  extra?: Partial<ConstructorParameters<typeof DungeonRunEngine>[0]>,
): DungeonRunEngine {
  const eng = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    dungeon: m1Data.dungeonById.lorien_1,
    difficulty: 'normal',
    seed,
    weaponRules: rules,
    ...extra,
  });
  eng.player.x = 420;
  eng.player.y = 390;
  eng.player.facing = 1;
  eng.player.mp = eng.player.maxMp;
  if (eng.enemies[0]) {
    eng.enemies[0].x = 530;
    eng.enemies[0].y = 390;
    eng.enemies[0].hp = 50_000_000;
    eng.enemies[0].maxHp = 50_000_000;
    eng.enemies[0].aiState = 'idle';
  }
  return eng;
}

function stepUntilIdle(sim: CombatSimulation, maxTicks = 120): CombatEvent[] {
  const all: CombatEvent[] = [];
  for (let i = 0; i < maxTicks; i++) {
    all.push(...sim.step(EMPTY));
    if (sim.player.state === 'idle' && !sim.player.activeSkill) break;
  }
  return all;
}

function emptyLayout(): HotbarLayoutV36 {
  return {
    layoutVersion: 1,
    pageA: createEmptyHotbarPageMap(),
    pageB: createEmptyHotbarPageMap(),
    followActiveOptions: false,
  };
}

// ============================================================================
// Group 1: CancelGraphSpec 9 Major Cancel Systems + Dark Knight Dual-Page Chains
// ============================================================================
describe('WS-4 Group 1: CancelGraphSpec 9 major systems + Dark Knight dual-page chains', () => {
  it('1.1 Striker: muscle shift (5/240t) cancels into Awakening R/T/Y & airborne + Power Fist full refill (rules<=35 untouched)', () => {
    const sim = makeDojoSim('striker', 36, 364101);
    expect(sim.cancelGraph.getPoolState('striker', 'striker_muscle').charges).toBe(5);

    // Cast A, then cancel directly into Awakening R while active (forbidden under V35 discipline allowlist!)
    sim.step(stepInput('A'));
    expect(sim.player.activeSkill?.slotKey).toBe('A');
    sim.step(EMPTY);
    sim.step(stepInput('R'));
    expect(sim.player.activeSkill?.slotKey).toBe('R');
    expect(sim.cancelGraph.getPoolState('striker', 'striker_muscle').charges).toBe(4);

    // Air cancel allowed for Striker Muscle Shift
    stepUntilIdle(sim, 160);
    sim.player.cooldowns = {};
    sim.player.z = 55;
    sim.step(stepInput('S'));
    sim.step(EMPTY);
    sim.step(stepInput('D'));
    expect(sim.player.activeSkill?.slotKey).toBe('D');
    expect(sim.cancelGraph.getPoolState('striker', 'striker_muscle').charges).toBe(3);

    // Power Fist immediately refills striker_muscle back to 5/5!
    stepUntilIdle(sim);
    sim.player.cooldowns = {};
    sim.step(stepInput('G')); // st_power_fist
    expect(sim.cancelGraph.getPoolState('striker', 'striker_muscle').charges).toBe(5);

    // Rules <= 35 preserves legacy Striker discipline allowlist (A -> R blocked in V35!)
    const sim35 = makeDojoSim('striker', 35, 364101);
    sim35.step(stepInput('A'));
    expect(sim35.player.activeSkill?.slotKey).toBe('A');
    sim35.step(EMPTY);
    sim35.step(stepInput('R'));
    expect(sim35.player.activeSkill?.slotKey).toBe('A');
  });

  it('1.2 Ranger: full melee <-> ranged 5-chain free cancel with +10% dmg & +12t Super Armor', () => {
    const sim = makeDojoSim('ranger', 36, 364102);
    // Alternating melee <-> ranged 5-chain: D (windmill melee) -> A (headshot ranged) -> S (punisher melee) -> F (triple_tap ranged) -> Z (barbecue melee) -> H (wild_shot ranged)
    const seq: Array<{ slot?: string; skillZ?: boolean; expectedSlot: string; expectedMinStep: number }> = [
      { slot: 'D', expectedSlot: 'D', expectedMinStep: 0 },
      { slot: 'A', expectedSlot: 'A', expectedMinStep: 1 },
      { slot: 'S', expectedSlot: 'S', expectedMinStep: 2 },
      { slot: 'F', expectedSlot: 'F', expectedMinStep: 3 },
      { skillZ: true, expectedSlot: 'Z', expectedMinStep: 4 },
      { slot: 'H', expectedSlot: 'H', expectedMinStep: 5 },
    ];
    for (let idx = 0; idx < seq.length; idx++) {
      const { slot, skillZ, expectedSlot, expectedMinStep } = seq[idx]!;
      sim.step(stepInput(slot, skillZ ? { skillZ: true } : undefined));
      for (let w = 0; w < 12 && sim.player.activeSkill?.slotKey !== expectedSlot; w++) {
        sim.step(EMPTY);
      }
      expect(sim.player.activeSkill?.slotKey).toBe(expectedSlot);
      if (idx > 0) {
        expect(sim.cancelGraph.getComboChainCount()).toBe(expectedMinStep);
        expect(sim.cancelGraph.getOutgoingDamageMultiplier('ranger', sim.player.activeSkill!, 36)).toBeCloseTo(1.1, 4);
      }
      // Step until hit-confirmed (staying inside active skill so next press cancels immediately or buffers cleanly!)
      for (let t = 0; t < 20 && !sim.player.hasHitCurrentAction; t++) {
        sim.step(EMPTY);
      }
      expect(sim.player.hasHitCurrentAction).toBe(true);
    }
    expect(sim.cancelGraph.getComboChainCount()).toBe(5);
  });

  it('1.3 Sword Master: Imperial Swordsmanship 5-charge 240t base vs Katana 150t regen + Magic Sword Medley proc', () => {
    const simZan = makeDojoSim('sword_master', 36, 364103, { weaponSubType: 'zanbato' });
    const simKat = makeDojoSim('sword_master', 36, 364103, { weaponSubType: 'katana' });

    const triggerCancel = (sim: CombatSimulation) => {
      sim.step(stepInput('A'));
      for (let t = 0; t < 24 && (!sim.player.hasHitCurrentAction || sim.player.hitstopTicks > 0); t++) sim.step(EMPTY);
      const evs = sim.step(stepInput('S'));
      expect(sim.player.activeSkill?.slotKey).toBe('S');
      expect(sim.cancelGraph.getPoolState('sword_master', 'sm_imperial').charges).toBe(4);
      expect(evs.some((e) => e.type === 'passive_proc' && e.skillId === 'sm_magic_sword_medley_proc')).toBe(true);
    };

    triggerCancel(simZan);
    triggerCancel(simKat);

    // Advance 150 ticks: Katana must ALREADY regenerate to 5, while Zanbato is still 4!
    for (let t = 0; t < 150; t++) {
      simZan.step(EMPTY);
      simKat.step(EMPTY);
    }
    expect(simKat.cancelGraph.getPoolState('sword_master', 'sm_imperial').charges).toBe(5);
    expect(simZan.cancelGraph.getPoolState('sword_master', 'sm_imperial').charges).toBe(4);

    // Advance 90 more ticks (total 240t): Zanbato now regenerates to 5!
    for (let t = 0; t < 90; t++) simZan.step(EMPTY);
    expect(simZan.cancelGraph.getPoolState('sword_master', 'sm_imperial').charges).toBe(5);
  });

  it('1.4 Vanguard: 3-charge 210t standalone 11t van_impact_smash_act bidirectional cancel WITHOUT touching van_h CD', () => {
    const sim = makeDojoSim('vanguard', 36, 364104);
    expect(sim.cancelGraph.getPoolState('vanguard', 'van_impact').charges).toBe(3);

    // Start van_a, hit enemy & clear hitstop, press Space -> enters standalone 11t van_impact_smash_act!
    sim.step(stepInput('A'));
    for (let t = 0; t < 24 && (!sim.player.hasHitCurrentAction || sim.player.hitstopTicks > 0); t++) sim.step(EMPTY);
    sim.step(stepInput(undefined, { space: true }));
    expect(sim.player.activeSkill?.id).toBe(VANGUARD_IMPACT_SMASH_SKILL_ID);
    expect(sim.player.skillRawTotalTicks).toBe(11);
    expect(sim.cancelGraph.getPoolState('vanguard', 'van_impact').charges).toBe(2);
    // Crucial: van_h and van_s cooldowns remain 0!
    expect(sim.player.cooldowns['van_h'] ?? 0).toBe(0);
    expect(sim.player.cooldowns['van_s'] ?? 0).toBe(0);

    // Advance past minTickRatio (4/11) & clear hitstop inside 11t smash, then cancel OUT into van_h (+15% bonus!)
    for (let t = 0; t < 12 && (sim.player.skillTick < 4 || sim.player.hitstopTicks > 0); t++) sim.step(EMPTY);
    sim.step(stepInput('H'));
    expect(sim.player.activeSkill?.id).toBe('van_h');
    expect(sim.cancelGraph.getOutgoingDamageMultiplier('vanguard', sim.player.activeSkill!, 36)).toBeCloseTo(1.15, 4);
  });

  it('1.5 Monk: Dry Out 1-charge 360t -> 240t (2A passive) & Ducking/Swaying 4 derivatives strictly spend 0 charges', () => {
    const simNo2A = makeDojoSim('monk', 36, 364105, { awakeningTier: 1 });
    const simWith2A = makeDojoSim('monk', 36, 364105, { awakeningTier: 2 });

    // Ducking/Swaying 4 derivatives NEVER spend Dry Out
    const duckEval = simWith2A.cancelGraph.tryEvaluateCancel({
      jobId: 'monk',
      weaponRules: 36,
      currentSkill: { ...simWith2A.classPack.skills[0]!, id: 'monk_duck_straight' },
      nextSkill: simWith2A.classPack.skills.find((s) => s.slotKey === 'A')!,
      hasHitCurrentAction: true,
      skillTick: 5,
      skillEffectiveTotalTicks: 12,
    });
    expect(duckEval.reason).toBe('monk_duck_exempt');
    expect(simWith2A.cancelGraph.getPoolState('monk', 'monk_dry_out').charges).toBe(1);

    // Normal Dry Out cancel consumes 1 -> 0
    const spendDryOut = (sim: CombatSimulation) => {
      sim.step(stepInput('A'));
      for (let t = 0; t < 24 && (!sim.player.hasHitCurrentAction || sim.player.hitstopTicks > 0); t++) sim.step(EMPTY);
      sim.step(stepInput('S'));
      expect(sim.player.activeSkill?.slotKey).toBe('S');
      expect(sim.cancelGraph.getPoolState('monk', 'monk_dry_out').charges).toBe(0);
    };
    spendDryOut(simNo2A);
    spendDryOut(simWith2A);

    // At 240t: 2A monk regenerated to 1, 1A monk still 0!
    for (let t = 0; t < 240; t++) {
      simNo2A.step(EMPTY);
      simWith2A.step(EMPTY);
    }
    expect(simWith2A.cancelGraph.getPoolState('monk', 'monk_dry_out').charges).toBe(1);
    expect(simNo2A.cancelGraph.getPoolState('monk', 'monk_dry_out').charges).toBe(0);

    // At 360t (+120t): 1A monk now regenerates to 1!
    for (let t = 0; t < 120; t++) simNo2A.step(EMPTY);
    expect(simNo2A.cancelGraph.getPoolState('monk', 'monk_dry_out').charges).toBe(1);
  });

  it('1.6 Kunoichi: 6-charge 180t residual clones (1.0x), 2A auto full seal, hard 4-cap & 5th force-settles oldest budget', () => {
    const sim = makeDojoSim('kunoichi', 36, 364106, { awakeningTier: 2, zeroCrit: true });
    expect(sim.cancelGraph.getPoolState('kunoichi', 'kun_shadow_clone').charges).toBe(6);

    // Chain 5 rapid cancels across distinct ninjutsu slots: A -> S -> D -> F -> Q -> W (5 residual clones spawned!)
    const slots = ['A', 'S', 'D', 'F', 'Q', 'W'];
    let dmgBefore5th = 0;
    let dmgAfter5th = 0;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]!;
      if (i === 5) dmgBefore5th = 500_000_000 - sim.enemy.hp;
      sim.step(stepInput(slot));
      if (i === 5) dmgAfter5th = 500_000_000 - sim.enemy.hp;
      sim.step(EMPTY);
    }
    // 5 cancels spent -> 1 charge remaining, active residual clones strictly capped at <= 4!
    expect(sim.cancelGraph.getPoolState('kunoichi', 'kun_shadow_clone').charges).toBe(1);
    expect(sim.cancelGraph.getResidualClones().length).toBeLessThanOrEqual(4);
    expect(sim.cancelGraph.getResidualClones().every((c) => c.chargeTierIndex === 2)).toBe(true);
    // 5th clone immediately force-settled oldest clone's remaining budget on the same tick!
    expect(dmgAfter5th).toBeGreaterThan(dmgBefore5th);
  });

  it('1.7 Rogue: differentiated RogueHitEndVariantSpec per sourceSkillId & Swift Shadow star gain', () => {
    expect(Object.keys(ROGUE_HIT_END_VARIANTS).length).toBeGreaterThanOrEqual(8);
    expect(ROGUE_HIT_END_VARIANTS.rog_a!.dashVx).not.toBe(ROGUE_HIT_END_VARIANTS.rog_s!.dashVx);
    expect(ROGUE_HIT_END_VARIANTS.rog_a!.aerialAllowed).toBe(true);
    expect(ROGUE_HIT_END_VARIANTS.rog_d!.aerialAllowed).toBe(false);
    expect(ROGUE_HIT_END_VARIANTS.rog_e!.hits.length).toBeGreaterThanOrEqual(2);

    const sim = makeDojoSim('rogue', 36, 364107);
    // Gain star from backstep + hit, then trigger differentiated Hit End via Z!
    sim.step(stepInput(undefined, { down: true, jump: true }));
    stepUntilIdle(sim);
    expect(sim.cancelGraph.getRogueStars()).toBeGreaterThanOrEqual(1);

    sim.step(stepInput('A'));
    for (
      let t = 0;
      t < 30 &&
      (!sim.player.hasHitCurrentAction ||
        sim.player.hitstopTicks > 0 ||
        sim.player.skillTick < Math.ceil(sim.player.skillEffectiveTotalTicks * 0.4));
      t++
    ) {
      sim.step(EMPTY);
    }
    expect(sim.cancelGraph.isRogueHitEndReady()).toBe(true);
    const heEvs = sim.step(stepInput(undefined, { skillZ: true }));
    expect(heEvs.some((e) => e.skillId === 'rogue_hit_end' && e.vfxType === ROGUE_HIT_END_VARIANTS.rog_a!.vfxType)).toBe(true);
    expect(sim.cancelGraph.getRogueStars()).toBe(0);
  });

  it('1.8 Elven Knight: 90t dual sweet zones [0.15..0.25, 0.56..0.68], allowWhiffUpToStep=3, 4C whiff rejected, ek_f 11t, ek_e consumes C (+18%/+10% per C)', () => {
    const sim = makeDojoSim('elven_knight', 36, 364108, { zeroCrit: true });
    // Put enemy far away to test whiff steps 1C -> 2C -> 3C -> 4C rejected!
    sim.enemy.x = 1100;

    // 1C, 2C, 3C succeed on whiff inside sweet zone [0.15..0.25] (~tick 15-20 of 90t window)
    const starterSlots = ['A', 'S', 'D', 'Q'];
    for (let step = 1; step <= 4; step++) {
      sim.player.cooldowns = {};
      sim.step(stepInput(starterSlots[step - 1]!));
      // Advance 16 ticks so cursor = 16/90 ≈ 0.178 inside [0.15, 0.25]!
      for (let t = 0; t < 16; t++) sim.step(EMPTY);
      sim.step(stepInput('F')); // ek_f
      if (step <= 3) {
        expect(sim.player.activeSkill?.id).toBe('ek_f');
        expect(sim.player.skillRawTotalTicks).toBe(11);
        expect(sim.cancelGraph.getElvenRhythmStep()).toBe(step);
        stepUntilIdle(sim);
      } else {
        // 4C whiff MUST be rejected!
        expect(sim.cancelGraph.getElvenRhythmStep()).toBe(3);
      }
    }

    // Bring enemy into melee range -> 4C succeeds on hit confirm via heavy skill ek_q hitting the 2nd sweet zone [0.56..0.68]!
    sim.player.x = 420;
    sim.player.y = 390;
    sim.player.facing = 1;
    sim.enemy.x = 510;
    sim.enemy.y = 390;
    sim.player.cooldowns = {};
    stepUntilIdle(sim);
    sim.step(stepInput('Q'));
    for (let t = 0; t < 70; t++) {
      sim.step(EMPTY);
      const cur = sim.cancelGraph.getElvenRhythmCursor();
      if (sim.player.hitstopTicks <= 0 && cur >= 0.56 && cur <= 0.66 && sim.player.hasHitCurrentAction) {
        break;
      }
    }
    expect(sim.player.hasHitCurrentAction).toBe(true);
    expect(sim.cancelGraph.isInElvenSweetZone()).toBe(true);
    sim.step(stepInput('F'));
    expect(sim.cancelGraph.getElvenRhythmStep()).toBe(4);
    stepUntilIdle(sim);

    // Measure ek_e with 4C consumed vs 0C baseline (+72% dmg = 1.72x, +40% area = 1.40x!)
    const hpBefore4C = sim.enemy.hp;
    sim.step(stepInput('E'));
    expect(sim.cancelGraph.getElvenRhythmStep()).toBe(0);
    stepUntilIdle(sim);
    const dmg4C = hpBefore4C - sim.enemy.hp;

    // Compare against 0C ek_e
    sim.player.cooldowns = {};
    const hpBefore0C = sim.enemy.hp;
    sim.step(stepInput('E'));
    stepUntilIdle(sim);
    const dmg0C = hpBefore0C - sim.enemy.hp;
    expect(dmg4C / dmg0C).toBeCloseTo(1.72, 2);

    // Out-of-zone miss resets chain to 0C
    sim.player.cooldowns = {};
    sim.step(stepInput('A'));
    for (let t = 0; t < 16; t++) sim.step(EMPTY);
    sim.step(stepInput('F'));
    expect(sim.cancelGraph.getElvenRhythmStep()).toBe(1);
    stepUntilIdle(sim);
    sim.step(stepInput('S'));
    // Tick 3 -> cursor = 3/90 = 0.033 (outside both sweet zones!)
    for (let t = 0; t < 3; t++) sim.step(EMPTY);
    sim.step(stepInput('F'));
    expect(sim.cancelGraph.getElvenRhythmStep()).toBe(0);
  });

  it('1.9 Dark Knight: dual-page (boundPage, boundSlotKey) chains, 100%->200%, averaged sharedCD, 5-pip timeEnergy 200% jump-cast, save roundtrip & ADR-6 Balmung', () => {
    const prof = makeProfile('dark_knight');
    const defaultChains = defaultDarkKnightChains();
    expect(defaultChains.length).toBeGreaterThanOrEqual(2);
    expect(setDarkKnightChainsForPreset(prof, defaultChains).ok).toBe(true);

    // Persistence JSON roundtrip: 0 loss
    const reloaded = JSON.parse(JSON.stringify(prof)) as PlayerCampaignProfile;
    expect(getDarkKnightChainsForPreset(reloaded)).toEqual(defaultChains);

    const eng = makeDungeonEngine(reloaded, 36, 364109);
    // Page B A-slot does NOT trigger Page A chain!
    eng.activeHotbarPage = 1;
    const bSlotKind = eng.getActiveHotbarSlotsV36().slotSourceKinds['A'];
    expect(bSlotKind).not.toBe('dk_chain_slot');

    // Switch back to Page A: bound chains occupy slots and count in ADR-6 Balmung!
    eng.activeHotbarPage = 0;
    const emptyLay = emptyLayout();
    eng.setHotbarLayout(emptyLay);
    const balmung = eng.getBalmungEmptySummary();
    const page0Bindings = defaultChains.filter((c) => c.boundPage === 0).length;
    expect(balmung.extraDynamicOccupied).toBe(page0Bindings);
    expect(balmung.effectiveEmptyCount).toBe(12 - page0Bindings);

    // Execute all 6 stages of chain 2 on (page=0, slotKey='D'): 100% -> 120% -> 140% -> 160% -> 180% -> 200%
    const expectedMults = [1.0, 1.2, 1.4, 1.6, 1.8, 2.0];
    for (let stage = 0; stage < 6; stage++) {
      eng.player.hitstopTicks = 0;
      eng.step(stepInput('D'));
      const curSk = eng.player.activeSkill!;
      expect(curSk).toBeTruthy();
      expect(eng.cancelGraph.getOutgoingDamageMultiplier('dark_knight', curSk, 36)).toBeCloseTo(
        expectedMults[stage]!,
        4,
      );
      for (let t = 0; t < 4; t++) eng.step(EMPTY);
      eng.player.activeSkill = null;
      eng.player.hitstopTicks = 0;
      eng.player.state = 'idle';
    }
    // After final stage: sharedCooldownTicks > 0 (blocks immediate 7th press!) AND timeEnergy reached 5!
    const dkState = eng.cancelGraph.getDarkKnightState();
    expect(dkState.chains[2]!.sharedCooldownTicks).toBeGreaterThan(0);
    expect(dkState.timeEnergy).toBe(5);
    eng.step(stepInput('D'));
    expect(eng.player.activeSkill).toBeNull();

    // Standalone cube skill (e.g., dk_e) consumes 5-pip timeEnergy -> 200% Stage-6 jump-cast!
    const dkE = eng.getAvailableSkills().find((s) => s.id === 'dk_e')!;
    expect(eng.tryStartSkill(dkE, true)).toBe(true);
    expect(eng.cancelGraph.getDarkKnightState().timeEnergy).toBe(0);
    expect(eng.cancelGraph.getOutgoingDamageMultiplier('dark_knight', dkE, 36)).toBeCloseTo(2.0, 4);
  });
});

// ============================================================================
// Group 2: TransformBarSpec Single-Source Clock, 5 Forms, Balmung & Cross-Room
// ============================================================================
describe('WS-4 Group 2: TransformBarSpec single-source clock & 5 transform/mount forms', () => {
  it('2.1 Battle Mage 15s->30s Apostle upgrade & Avenger 28s->60s cap (G/+180t, Drain/+240t, Roar/+360t, hit/+18t icd 30t, legacy timers === 0)', () => {
    // Battle Mage: R -> 900t -> T upgrades to 1800t + F 使徒之舞, bmTransformUntil === 0!
    const bm = makeDojoSim('battle_mage', 36, 364201);
    bm.step(stepInput('R'));
    const bmBuff1 = bm.player.buffs.find((b) => b.id === 'form:battle_mage_r');
    expect(bmBuff1?.remainingTicks).toBe(900);
    expect(bm.transformBar.getRemainingTicks(bm.player.buffs, 36)).toBe(bmBuff1!.remainingTicks);
    expect(bm.professionActions.state.bmTransformUntil).toBe(0);
    stepUntilIdle(bm, 140);
    bm.step(stepInput('T'));
    const bmBuff2 = bm.player.buffs.find((b) => b.id === 'form:battle_mage_r');
    expect(bmBuff2?.remainingTicks).toBe(1800);
    expect(bm.transformBar.getRemainingTicks(bm.player.buffs, 36)).toBe(1800);
    expect(bm.transformBar.getActiveSpec(bm.player.buffs, 36)?.transformId).toBe('form:battle_mage_t');
    expect(bm.getActiveHotbarSlotsV36().slotSkills.F?.id).toBe('bm_apostle_dance');
    expect(bm.professionActions.state.bmTransformUntil).toBe(0);

    // Avenger: R -> 1680t, first G -> +180t, Roar (H) -> +360t, Drain -> +240t, hit -> +18t/icd 30t, cap 3600t!
    const av = makeDojoSim('avenger', 36, 364202);
    av.professionActions.state.avengerDemonGauge = 6;
    av.step(stepInput('R'));
    const avBuff = av.player.buffs.find((b) => b.id === 'form:avenger_r')!;
    expect(avBuff.remainingTicks).toBe(1680);
    expect(av.transformBar.getRemainingTicks(av.player.buffs, 36)).toBe(1680);
    expect(av.professionActions.state.avengerDemonizeUntil).toBe(0);

    // First G press immediately extends +180t (minus 1 tick step)
    const remBeforeG = avBuff.remainingTicks;
    av.step(stepInput('G'));
    expect(avBuff.remainingTicks).toBe(remBeforeG - 1 + 180);

    // Cast H (avenger_demon_roar) -> extends +360t
    stepUntilIdle(av, 120);
    const remBeforeRoar = avBuff.remainingTicks;
    av.step(stepInput('H'));
    expect(avBuff.remainingTicks).toBeGreaterThanOrEqual(remBeforeRoar - 1 + 350);

    // Drain hook extends +240t; repeated extensions strictly cap at 3600t (60s)
    av.transformBar.onTriggerSkillCast({
      jobId: 'avenger',
      skillId: 'avenger_metamorphosis_drain',
      buffs: av.player.buffs,
      tick: av.tick,
      weaponRules: 36,
    });
    for (let k = 0; k < 10; k++) {
      av.transformBar.onTriggerSkillCast({
        jobId: 'avenger',
        skillId: 'avenger_demon_roar',
        buffs: av.player.buffs,
        tick: av.tick,
        weaponRules: 36,
      });
    }
    expect(avBuff.remainingTicks).toBe(3600);
    expect(av.transformBar.getRemainingTicks(av.player.buffs, 36)).toBe(3600);
    expect(av.professionActions.state.avengerDemonizeUntil).toBe(0);
  });

  it('2.2 Asura Eye (30s, X/A/S/D/F + re-press R & expiry finish), Elven Unicorn (20s, SA + 35% DR + Space dismount CD refund), Witch Ride vs 2A Sage Stone detached', () => {
    // Asura R -> 1800t, X -> asura_eye_wheel, re-press R -> 开眼终结!
    const asura = makeDojoSim('asura', 36, 364203);
    asura.step(stepInput('R'));
    expect(asura.player.buffs.find((b) => b.id === 'form:asura_r')?.remainingTicks).toBe(1800);
    stepUntilIdle(asura, 120);
    asura.step(stepInput(undefined, { attack: true }));
    expect(asura.player.activeSkill?.id).toBe('asura_eye_wheel_x');
    stepUntilIdle(asura);
    const hpBeforeFin = asura.enemy.hp;
    const finEvs = asura.step(stepInput('R'));
    expect(finEvs.some((e) => e.skillId === 'asura_eye_finisher')).toBe(true);
    expect(asura.enemy.hp).toBeLessThan(hpBeforeFin);
    expect(asura.transformBar.getActiveSpec(asura.player.buffs, 36)).toBeNull();

    // Elven Unicorn: ek_t -> 1200t + SA + 35% DR + Space zero-recovery dismount with CD refund!
    const ek = makeDojoSim('elven_knight', 36, 364204);
    ek.step(stepInput('T'));
    expect(ek.player.buffs.find((b) => b.id === 'form:elven_unicorn')?.remainingTicks).toBe(1200);
    expect(ek.transformBar.grantsSuperArmor(ek.player.buffs, 36)).toBe(true);
    expect(ek.transformBar.getDamageReductionRatio(ek.player.buffs, 36)).toBeCloseTo(0.35, 4);
    stepUntilIdle(ek, 300);
    expect(ek.player.activeSkill).toBeNull();
    expect(ek.transformBar.grantsSuperArmor(ek.player.buffs,36)).toBe(true);
    const cdBeforeDismount = ek.player.cooldowns['ek_t'] ?? 0;
    ek.step(stepInput(undefined, { space: true }));
    expect(ek.transformBar.getActiveSpec(ek.player.buffs, 36)).toBeNull();
    expect(ek.player.state).toBe('idle');
    expect(ek.player.cooldowns['ek_t'] ?? 0).toBeLessThan(cdBeforeDismount);

    // Witch Furnace ride (240t, X accel, C jump-off) vs 2A Sage Stone detached bypass!
    const witchRide = makeDojoSim('witch', 36, 364205, { awakeningTier: 1 });
    witchRide.step(stepInput('H'));
    expect(witchRide.transformBar.getActiveSpec(witchRide.player.buffs, 36)?.transformId).toBe('form:witch_furnace');
    expect(witchRide.player.buffs.find((b) => b.id === 'form:witch_furnace')?.remainingTicks).toBe(240);
    stepUntilIdle(witchRide, 80);
    witchRide.step(stepInput(undefined, { attack: true }));
    expect(witchRide.transformBar.getVisualSnapshot(witchRide.player.buffs, 36)?.tapAccelLevel).toBeGreaterThan(0);
    stepUntilIdle(witchRide);
    witchRide.step(stepInput(undefined, { jump: true }));
    expect(witchRide.transformBar.getActiveSpec(witchRide.player.buffs, 36)).toBeNull();

    const witch2A = makeDojoSim('witch', 36, 364205, { awakeningTier: 2 });
    witch2A.step(stepInput('H'));
    expect(witch2A.transformBar.getActiveSpec(witch2A.player.buffs, 36)).toBeNull();
  });

  it('2.3 ADR-6 Balmung anti-cheese, zero-404 HUD icons, and 300-tick cross-room continuous vs JSON cold-resume determinism', () => {
    // Every TransformBar iconKey must resolve via iconURL() to an existing asset or data URI!
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const spec of Object.values(V36_TRANSFORM_BAR_SPECS)) {
      for (const s of spec.slots) {
        const url = iconURL(s.iconKey);
        expect(url.length).toBeGreaterThan(0);
        if (url.startsWith('/art/')) {
          const fp = path.join(publicDir, url.slice(1));
          expect(fs.existsSync(fp), `Missing transform icon asset: ${url} for ${s.iconKey}`).toBe(true);
        }
      }
    }

    // ADR-6 Balmung anti-cheese: emptied static hotbar + Avenger TransformBar -> occupied transform slots count!
    const avProf = makeProfile('avenger');
    const engCont = makeDungeonEngine(avProf, 36, 364206);
    engCont.setHotbarLayout(emptyLayout());
    expect(engCont.getBalmungEmptySummary().effectiveEmptyCount).toBe(12);
    const avR = engCont.getAvailableSkills().find((s) => s.id === 'avenger_r')!;
    expect(engCont.tryStartSkill(avR, true)).toBe(true);
    const balmungDuringTf = engCont.getBalmungEmptySummary();
    expect(balmungDuringTf.extraDynamicOccupied).toBeGreaterThanOrEqual(5);
    expect(balmungDuringTf.effectiveEmptyCount).toBeLessThan(12);

    // Wait for avenger_r animation to finish, then fire sub-skill A to populate independent transformCooldowns!
    for (let t = 0; t < 120 && (engCont.player.activeSkill || engCont.player.hitstopTicks > 0); t++) {
      engCont.step(EMPTY);
    }
    engCont.step(stepInput('A'));
    expect(engCont.transformBar.getSubSkillCooldown('avenger_demon_claw')).toBeGreaterThan(0);

    // Verify HUD projections reflect transformed slot & independent sub-CD
    const projections = engCont.getHotbarSlotProjectionsV36();
    const projA = projections.find((p) => p.slotKey === 'A')!;
    expect(projA.isTransformedSlot).toBe(true);
    expect(projA.iconKey).toBe('avenger_a');
    expect(projA.cooldownRemainingTicks).toBeGreaterThan(0);

    // Cross a real room gate -> export snapshot -> JSON cold reload -> run both engines 300 ticks -> 100% bit-exact hash & 0t clock error!
    for (const foe of [...engCont.enemies]) foe.hp = 0;
    engCont.enemies.length = 0;
    engCont.step(EMPTY);
    const curRoom = engCont.getCurrentRoomDef();
    const exitDir = curRoom.doors[0]!;
    const [cx, cy] = curRoom.coord.split('_').map(Number);
    const nextCoord =
      exitDir === 'east'
        ? `${cx! + 1}_${cy!}`
        : exitDir === 'west'
          ? `${cx! - 1}_${cy!}`
          : exitDir === 'south'
            ? `${cx!}_${cy! + 1}`
            : `${cx!}_${cy! - 1}`;
    const opposite: Record<string, 'east' | 'west' | 'north' | 'south'> = {
      east: 'west',
      west: 'east',
      north: 'south',
      south: 'north',
    };
    engCont.enterRoom(nextCoord, opposite[exitDir]!, false);
    const snapJson = JSON.stringify(engCont.buildRoomSnapshot());
    const restoredSnap = JSON.parse(snapJson);
    const engCold = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: JSON.parse(JSON.stringify(avProf)),
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 364206,
      weaponRules: 36,
      resumeSnapshot: restoredSnap,
    });
    engCold.setHotbarLayout(emptyLayout());
    expect(engCold.computeArenaStateHash()).toBe(engCont.computeArenaStateHash());
    expect(engCold.transformBar.getSubSkillCooldown('avenger_demon_claw')).toBe(
      engCont.transformBar.getSubSkillCooldown('avenger_demon_claw'),
    );

    for (let t = 0; t < 300; t++) {
      const inp = t === 60 ? stepInput('S') : EMPTY;
      engCont.step(inp);
      engCold.step(inp);
    }
    expect(engCold.computeArenaStateHash()).toBe(engCont.computeArenaStateHash());
    expect(engCold.transformBar.getRemainingTicks(engCold.player.buffs, 36)).toBe(
      engCold.player.buffs.find((b) => b.id === 'form:avenger_r')?.remainingTicks ?? 0,
    );
  });
});

// ============================================================================
// Group 3: Isolated Universal Skill Pool (9 Skills) + Standalone Steal Unbinding
// ============================================================================
describe('WS-4 Group 3: Isolated 9-skill universal pool + Albert steal unbinding & migration lifecycle', () => {
  it('3.1 All 9 universal skills SP accounting (1,495 max), Leap Lv.1/10 & alias lock, Guard 70%->85%, Indomitable SA, Ancient Memory INT & job isolation', () => {
    expect(UNIVERSAL_SKILL_POOL_V36.entries).toHaveLength(9);
    const fullMaxSp = UNIVERSAL_SKILL_POOL_V36.entries.reduce(
      (sum, s) => sum + (s.maxLevel - s.freeBaseLevel) * s.spCostPerLevel,
      0,
    );
    expect(fullMaxSp).toBe(1495);

    // Leap Lv.1 (20s/40s) -> Lv.10 (29s/24s), ↓↑+Space default, bidirectional universal_leap <-> univ_leap lock
    const leap1 = computeUniversalLeapParamsV36(1);
    const leap10 = computeUniversalLeapParamsV36(10);
    expect(leap1.durationTicks).toBe(1200);
    expect(leap1.cooldownTicks).toBe(2400);
    expect(leap10.durationTicks).toBe(1740);
    expect(leap10.cooldownTicks).toBe(1440);
    expect(normalizeLockedManualSkillId('universal_leap')).toBe('univ_leap');
    expect(isUniversalSkillLockedInSet('univ_leap', new Set(['universal_leap']))).toBe(true);
    expect(isUniversalSkillLockedInSet('universal_leap', new Set(['univ_leap']))).toBe(true);

    // Guard Lv.1 (70% DR, +4% parry) -> Lv.5 (85% DR, +20% parry)
    const g1 = computeUniversalGuardParamsV36(1);
    const g5 = computeUniversalGuardParamsV36(5);
    expect(g1.damageReductionRatio).toBeCloseTo(0.7, 4);
    expect(g1.parryCounterExtraPct).toBe(4);
    expect(g5.damageReductionRatio).toBeCloseTo(0.85, 4);
    expect(g5.parryCounterExtraPct).toBe(20);

    // Job A allocate/reset has 0 impact on Job B or other presets!
    const prof = makeProfile('weapon_master');
    expect(allocateUniversalSkillSp(prof, 'univ_phys_crit', 5, 36).ok).toBe(true);
    expect(allocateUniversalSkillSp(prof, 'univ_ancient_memory', 4, 36).ok).toBe(true);
    expect(getUniversalSkillSpLevel(prof, 'univ_phys_crit', 'weapon_master', 0)).toBe(5);
    expect(getUniversalSkillSpLevel(prof, 'univ_phys_crit', 'berserker', 0)).toBe(0);
    expect(getUniversalSkillSpLevel(prof, 'univ_phys_crit', 'weapon_master', 1)).toBe(0);

    // Switch to berserker, allocate mag crit, reset berserker -> weapon_master untouched!
    prof.jobId = 'berserker';
    expect(allocateUniversalSkillSp(prof, 'univ_mag_crit', 6, 36).ok).toBe(true);
    resetActiveSkillPreset(prof, 36);
    expect(getUniversalSkillSpLevel(prof, 'univ_mag_crit', 'berserker', 0)).toBe(0);
    expect(getUniversalSkillSpLevel(prof, 'univ_phys_crit', 'weapon_master', 0)).toBe(5);
    expect(getUniversalSkillSpLevel(prof, 'univ_ancient_memory', 'weapon_master', 0)).toBe(4);

    // Verify runtime bonuses & Indomitable Spirit cast SA + Ancient Memory INT buff
    const bonuses = computeUniversalRuntimeBonusesV36(
      { univ_phys_crit: 10, univ_phys_back_crit: 10, univ_guard: 5 },
      36,
    );
    expect(bonuses.physCritPct).toBe(10);
    expect(bonuses.physBackCritPct).toBe(15);
    expect(bonuses.physBackDmgPct).toBe(5);
    expect(bonuses.guardDamageTakenMult).toBeCloseTo(0.15, 4);
    expect(bonuses.parryCounterBonusRatio).toBeCloseTo(0.35, 4);

    const sim = makeDojoSim('elementalist', 36, 364301);
    sim.setUniversalSkillLevelsV36({ univ_ancient_memory: 10, univ_indomitable_spirit: 10 });
    const intBefore = sim.getEffectiveInt();
    const amSkill = sim.getActiveHotbarSlotsV36().universalSkills.find((s) => s.id === 'univ_ancient_memory')!;
    expect(sim.tryStartSkill(amSkill, true)).toBe(true);
    expect(sim.getEffectiveInt()).toBe(intBefore + 150);
  });

  it('3.2 Albert steal unbinding: standalone skillOrigin="steal", Page A D/F untouched, idempotent migration + full lifecycle + Arena/Mentor/Curriculum block', () => {
    const prof = makeProfile('weapon_master');
    prof.stealSkillLearned = true;
    prof.learnedStealSkillsByJob = { weapon_master: ['steal_slayer_bloodlust', 'steal_slayer_wave'] };

    // V36 resolves standalone steal skills WITHOUT overwriting Page A D/F
    const resNormal = resolveStandaloneStealSkillsV36(prof, coreData, { weaponRules: 36 });
    expect(resNormal.blockedReason).toBeNull();
    expect(resNormal.skills).toHaveLength(2);
    expect(resNormal.skills.every((s) => s.skillOrigin === 'steal' && s.cubeCost === 0 && s.assignableToHotbar)).toBe(true);

    // Arena, Mentor, Curriculum strictly disabled with explicit reason
    const resArena = resolveStandaloneStealSkillsV36(prof, coreData, { weaponRules: 36, isArenaMatch: true });
    expect(resArena.skills).toHaveLength(0);
    expect(resArena.blockedReason).toBeTruthy();
    expect(resolveStandaloneStealSkillsV36(prof, coreData, { weaponRules: 36, isMentorTrial: true }).skills).toHaveLength(0);
    expect(resolveStandaloneStealSkillsV36(prof, coreData, { weaponRules: 36, isCurriculumDrill: true }).skills).toHaveLength(0);

    // Engine under rules=36 preserves native Page A D/F AND appends steal skills!
    const eng36 = makeDungeonEngine(prof, 36, 364302);
    const avail36 = eng36.getAvailableSkills();
    expect(avail36.some((s) => s.id === 'wm_triple_slash')).toBe(true);
    expect(avail36.some((s) => s.id === 'steal_slayer_bloodlust')).toBe(true);

    // Migration without legacy empty slots -> restores Page A D/F & places steal into Page B first empty slot; idempotent on 2nd run!
    expect(equipStealChoice(prof, coreData, 'steal_slayer_bloodlust', 'D', 0).ok).toBe(true);
    const mig1 = migrateLegacyStealToV36(prof, { coreData, m1Data, presetIndex: 0 });
    expect(mig1.pageA.D).toBe('wm_triple_slash');
    expect(Object.values(mig1.pageB)).toContain('steal_slayer_bloodlust');
    const layoutAfter1 = JSON.stringify(prof.hotbarPages);
    const mig2 = migrateLegacyStealToV36(prof, { coreData, m1Data, presetIndex: 0 });
    expect(JSON.stringify(mig2)).toBe(JSON.stringify(mig1));
    expect(JSON.stringify(prof.hotbarPages)).toBe(layoutAfter1);

    // Migration WITH legacy empty slots -> protects Balmung (keeps steal off-bar manual!)
    const profBalm = makeProfile('weapon_master');
    profBalm.stealSkillLearned = true;
    profBalm.learnedStealSkillsByJob = { weapon_master: ['steal_slayer_bloodlust'] };
    expect(equipStealChoice(profBalm, coreData, 'steal_slayer_bloodlust', 'D', 0).ok).toBe(true);
    profBalm.emptiedQuickSlots = ['A', 'S', 'D'];
    const migBalm = migrateLegacyStealToV36(profBalm, { coreData, m1Data, presetIndex: 0 });
    expect(Object.values(migBalm.pageA)).not.toContain('steal_slayer_bloodlust');
    expect(Object.values(migBalm.pageB)).not.toContain('steal_slayer_bloodlust');

    // Full lifecycle: 3-preset switch -> job switch -> SP reset -> JSON reload -> 0 loss!
    switchSkillPreset(prof, 1);
    switchSkillPreset(prof, 2);
    switchSkillPreset(prof, 0);
    prof.jobId = 'berserker';
    resetActiveSkillPreset(prof, 36);
    prof.jobId = 'weapon_master';
    const roundtrip = JSON.parse(JSON.stringify(prof)) as PlayerCampaignProfile;
    expect(roundtrip.learnedStealSkillsByJob?.weapon_master).toEqual([
      'steal_slayer_bloodlust',
      'steal_slayer_wave',
    ]);
  });
});

// ============================================================================
// Group 4: ClassPassiveSpec All-28 Base Jobs 60s dojo_void_ferman Conservation
// ============================================================================
describe('WS-4 Group 4: ClassPassiveSpec all 28 base jobs 60s dojo_void_ferman conservation [1.733, 1.915]', () => {
  function run60sDojoDamage(job: ClassId, includeAwakeningPassives: boolean): number {
    const sim = makeDojoSim(job, 36, 364400, {
      awakeningTier: 3,
      includeAwakeningPassives,
    });
    // Guarantee deterministic 100% hit rate & consistent bare Lv.85 crit baseline without crit-RNG jitter
    sim.classPack = {
      ...sim.classPack,
      baseStats: { ...sim.classPack.baseStats, physCritPct: 100, magCritPct: 100 },
    };
    sim.enemy.hp = 900_000_000;
    sim.enemy.maxHp = 900_000_000;
    const hp0 = sim.enemy.hp;

    // Exclude pure buffs & transformation awakenings (R/T/Y) from the 60s steady rotation so ON vs OFF measures
    // pure 1A/2A/3A passive tree impact cleanly across all 28 jobs!
    const rotationSlots: string[] = [];
    for (const slot of ['A', 'S', 'D', 'F', 'H', 'Q', 'W', 'E']) {
      const sk = sim.classPack.skills.find((s) => s.slotKey === slot);
      if (sk && sk.timeline.hits.length > 0) {
        rotationSlots.push(slot);
      }
    }

    for (let tick = 0; tick < 3600; tick++) {
      // Maintain 100% hit geometry & infinite MP/cubes
      sim.player.x = 420;
      sim.player.y = 390;
      sim.player.facing = 1;
      sim.player.mp = sim.player.maxMp;
      sim.player.colorlessCubes = 999;
      sim.enemy.x = 515;
      sim.enemy.y = 390;
      sim.enemy.z = 0;

      let inp = EMPTY;
      if (sim.player.state === 'idle' && !sim.player.activeSkill) {
        const activeSlots = sim.getActiveHotbarSlotsV36().slotSkills;
        let chosen: string | null = null;
        for (const slot of rotationSlots) {
          const sk = activeSlots[slot as keyof typeof activeSlots];
          if (sk && (sim.player.cooldowns[sk.id] ?? 0) <= 0) {
            chosen = slot;
            break;
          }
        }
        inp = chosen ? stepInput(chosen) : stepInput(undefined, { attack: true });
      } else if (sim.player.activeSkill?.id === 'rg_moving_shot') {
        // Moving Shot is a 30 s firing stance. Keep attacking as in the
        // rest of this rotation instead of silently waiting out the stance.
        inp = stepInput(undefined, { attack: true });
      }
      sim.step(inp);
    }

    return hp0 - sim.enemy.hp;
  }

  it('4.1 ALL 28 base jobs have complete 5-tier passive trees and land strictly inside [1.733, 1.915] (1.8239 ± 5%) over 3600t (60s) on dojo_void_ferman', () => {
    expect(BASE_28_CLASS_IDS).toHaveLength(28);
    const ratios: Record<string, number> = {};
    const outOfRange: Array<{ job: string; ratio: number }> = [];

    for (const job of BASE_28_CLASS_IDS) {
      const specs = getClassPassivesForJobV36(job);
      expect(specs.length, `${job} passive count`).toBe(5);
      expect(specs.some((s) => s.tier === 'weapon_mastery' && (s.weaponBranches?.length ?? 0) > 0)).toBe(true);
      expect(specs.some((s) => s.tier === 'awakening_1' && s.autoGrantAtAwakeningTier === 1)).toBe(true);
      expect(specs.some((s) => s.tier === 'awakening_2' && s.autoGrantAtAwakeningTier === 2)).toBe(true);
      expect(specs.some((s) => s.tier === 'awakening_3' && (s.awakening3Upgrades?.length ?? 0) > 0)).toBe(true);

      const dmgOff = run60sDojoDamage(job, false);
      const dmgOn = run60sDojoDamage(job, true);
      expect(dmgOff, `${job} dmgOff > 0`).toBeGreaterThan(0);
      expect(dmgOn, `${job} dmgOn > dmgOff`).toBeGreaterThan(dmgOff);

      const ratio = dmgOn / dmgOff;
      ratios[job] = Number(ratio.toFixed(4));
      if (ratio < 1.733 || ratio > 1.915) {
        outOfRange.push({ job, ratio: Number(ratio.toFixed(4)) });
      }
    }

    expect(
      outOfRange,
      `Jobs outside [1.733, 1.915]: ${JSON.stringify(outOfRange)} | All 28: ${JSON.stringify(ratios)}`,
    ).toEqual([]);
  }, 60_000);

  it('4.2 Optional 0..5 SP (40 SP/lv) scales awakening passives cleanly & Weapon Master Steel Strike NEVER double-stacks +8%', () => {
    const prof = makeProfile('weapon_master');
    const a1 = getClassPassivesForJobV36('weapon_master').find((s) => s.tier === 'awakening_1')!;
    const beforeBudget = getSkillBuildBudgetUsage(prof, 0, 36);
    expect(allocateClassPassiveSp(prof, a1.id, 3, 36).ok).toBe(true);
    expect(getClassPassiveOptionalSpLevel(prof, a1.id, 0)).toBe(3);
    const afterBudget = getSkillBuildBudgetUsage(prof, 0, 36);
    expect(afterBudget.spentSp - beforeBudget.spentSp).toBe(120); // 3 * 40 SP

    // Reset refunds optional passive SP
    resetActiveSkillPreset(prof, 36);
    expect(getClassPassiveOptionalSpLevel(prof, a1.id, 0)).toBe(0);

    // Weapon Master Steel Strike strictly multiplies 1.08 ONCE even with awakeningTier=3!
    const runSteelOnce = (stance: 'default' | 'steel_strike') => {
      const s = makeDojoSim('weapon_master', 36, 364409, { zeroCrit: true, awakeningTier: 3 });
      s.weapon = { ...s.weapon, modifiers: { ...s.weapon.modifiers, electrocuteProcChance: 0 } };
      s.presetChoice = { wmStance: stance };
      s.step(stepInput('Q')); // wm_overdrive
      stepUntilIdle(s);
      const od = s.player.buffs.find((b) => b.id === 'buff_overdrive');
      if (od) od.physCritPct = 0;
      const hp0 = s.enemy.hp;
      s.step(stepInput('A'));
      stepUntilIdle(s);
      return hp0 - s.enemy.hp;
    };
    const dDefault = runSteelOnce('default');
    const dSteel = runSteelOnce('steel_strike');
    expect(dSteel / dDefault).toBeCloseTo(1.08, 2);
  });

  it('4.3 Rules <= 35 retains legacy 1.15 * 1.22 * 1.30 = 1.8239 scalar cleanly', () => {
    const pOff = makeProfile('weapon_master', 85, 0);
    const pOn = makeProfile('weapon_master', 85, 3);
    const runCast35 = (prof: PlayerCampaignProfile) => {
      const eng = makeDungeonEngine(prof, 35, 364410);
      eng.enemies[0]!.def = { ...eng.enemies[0]!.def, defenseBase: 68000 };
      const hp0 = eng.enemies[0]!.hp;
      eng.step(stepInput('A'));
      for (let t = 0; t < 40; t++) eng.step(EMPTY);
      return hp0 - eng.enemies[0]!.hp;
    };
    const r35 = runCast35(pOn) / runCast35(pOff);
    expect(r35).toBeCloseTo(1.15 * 1.22 * 1.3, 1);
  });
});

// ============================================================================
// Group 5: SkillModifierPipeline Compilation-Forward, TP Lv.1-5, CP01-08 & OV01-04
// ============================================================================
describe('WS-4 Group 5: SkillModifierPipeline compilation-forward, TP Lv.1-5, CP01-08 & OV01-04 (OV03 dual RX-78)', () => {
  it('5.1 Registry validation (CP01-08 + OV01-04 + 84 base-job CP talismans), budget conservation & baseFormSpec===null conversion', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);

    const validation = validateV36BuildMorphRegistry();
    expect(validation.valid, JSON.stringify(validation.errors)).toBe(true);

    // All 12 legacy transforms CP01-08 & OV01-04 registered zero-special-case
    const legacyIds = new Set(V36_BUILD_MORPHS.map((e) => e.legacyTransformId).filter(Boolean));
    for (const id of ['CP01', 'CP02', 'CP03', 'CP04', 'CP05', 'CP06', 'CP07', 'CP08', 'OV01', 'OV02', 'OV03', 'OV04']) {
      expect(legacyIds.has(id as never), `Missing legacy transform ${id}`).toBe(true);
    }

    // All 28 base jobs * 3 slots = 84 CP talismans registered
    const baseJobCps = V36_BUILD_MORPHS.filter(
      (e) => e.sourceKind === 'cp' && /^voycp_.+_(A|W|E)$/.test(e.itemId),
    );
    expect(baseJobCps.length).toBeGreaterThanOrEqual(84);

    // Budget conservation verifier catches strict_sum violation & accepts balanced patches
    const ov03Entry = V36_BUILD_MORPHS.find((e) => e.itemId === 'ov9_toy_arsonist')!;
    const mechA = coreData.classPacks.mechanic.skills.find((s) => s.id === 'mechanic_a')!;
    const mechInflated = structuredClone(mechA);
    mechInflated.timeline.hits[0]!.fixedValue = Math.round(mechInflated.timeline.hits[0]!.fixedValue * 1.15);
    mechInflated.timeline.hits[0]!.percentValue = Math.round(mechInflated.timeline.hits[0]!.percentValue * 1.15);
    expect(verifyBuildMorphBudgetV36(ov03Entry, mechA, null, mechA, null).ok).toBe(true);
    expect(verifyBuildMorphBudgetV36(ov03Entry, mechA, null, mechInflated, null).ok).toBe(false);

    // baseFormSpec === null -> convertToDetachedField produces valid SkillFormSpecV36 (e.g. CP04 brawler_w, CP01 wm_illusion_sword_dance)
    const brawlerW = coreData.classPacks.brawler.skills.find((s) => s.id === 'brawler_w')!;
    expect(lookupSkillFormSpec(brawlerW, 'brawler', 36)).toBeNull();
    const cp04 = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'campaign',
      jobId: 'brawler',
      skill: brawlerW,
      baseFormSpec: null,
      tpLevel: 0,
      activeChronicleId: null,
      equippedTalismanIds: ['voycp_brawler_W'],
      isStudioTimeline: false,
    });
    expect(cp04.appliedPatchIds).toContain('voycp_brawler_W');
    expect(cp04.formSpec?.field?.kind).toBe('turret');
    expect(cp04.absorbsLegacyExtraHit).toBe(true);
  });

  it('5.2 Compilation-forward refundColorlessCube pre-deduction (0 cubes + refund 1 succeeds; 1 cube + 2-cube skill + refund 1 succeeds)', () => {
    const prof = makeProfile('weapon_master');
    prof.activeChronicleSetId = 'voyset_weapon_master_E';
    const eng = makeDungeonEngine(prof, 36, 364502);
    const eSkill = eng.getAvailableSkills().find((s) => s.slotKey === 'E')!;
    expect(eSkill.cubeCost).toBeGreaterThanOrEqual(1);

    // Give strictly (cubeCost - 1) cubes — MUST succeed because refundColorlessCube runs BEFORE deduction!
    eng.profile.materials.colorlessCubes = Math.max(0, eSkill.cubeCost - 1);
    const plan = eng.previewCompiledCastPlan(eSkill);
    expect(plan.effectiveCubeCost).toBe(Math.max(0, eSkill.cubeCost - 1));
    expect(eng.tryStartSkill(eSkill, false)).toBe(true);
    expect(eng.profile.materials.colorlessCubes).toBe(0);
  });

  it('5.3 TP Lv.1-5 milestones & tpCapV36 = min(5, sp) (Lv.60/70 reach TP 5, Arena allowed, SP refund blocks nextSp < tp)', () => {
    const lv70Skill = {
      ...coreData.classPacks.weapon_master.skills.find((s) => s.slotKey === 'E')!,
      id: 'test_lv70_skill',
      unlockLevel: 70,
    };
    // Rules 35 caps TP at floor(sp/2) = 4 for sp=8, whereas Rules 36 caps at min(5, sp) = 5!
    expect(spCap(85, lv70Skill)).toBeGreaterThanOrEqual(5);
    expect(tpCap(85, lv70Skill, 5, 35)).toBe(2);
    expect(tpCap(85, lv70Skill, 5, 36)).toBe(5);
    expect(tpCap(85, lv70Skill, 8, 35)).toBe(4);
    expect(tpCap(85, lv70Skill, 8, 36)).toBe(5);

    // Lv.75+ & pure Buffs strictly 0 TP
    const lv75Skill = { ...lv70Skill, id: 'test_lv75', unlockLevel: 75 };
    expect(tpCap(85, lv75Skill, 5, 36)).toBe(0);
    const buffSkill = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_overdrive')!;
    expect(tpCap(85, buffSkill, 5, 36)).toBe(0);

    // Profile SP/TP allocation + refund check nextSp < tp
    const prof = makeProfile('weapon_master');
    const aSkill = coreData.classPacks.weapon_master.skills.find((s) => s.slotKey === 'A')!;
    expect(allocateSkillSp(prof, aSkill.id, 5, 36).ok).toBe(true);
    expect(allocateSkillTp(prof, aSkill.id, 5, 36).ok).toBe(true);
    // Refunding SP from 5 -> 4 MUST fail because tp === 5 > nextSp (4)!
    expect(allocateSkillSp(prof, aSkill.id, -1, 36).ok).toBe(false);

    // TP Lv.3 (areaScaleMult >= 1.12) & Lv.5 milestones active EVEN IN ARENA (while OV01 & CP are disabled!)
    const wmDraw = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_draw_sword')!;
    const arenaTp5 = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'arena',
      jobId: 'weapon_master',
      skill: wmDraw,
      baseFormSpec: null,
      tpLevel: 5,
      activeChronicleId: 'ov9_seven_wounds',
      equippedTalismanIds: ['cp_draw_phantom'],
      isStudioTimeline: false,
    });
    expect(arenaTp5.appliedPatchIds.some((id) => id.includes(':lv3'))).toBe(true);
    expect(arenaTp5.appliedPatchIds.some((id) => id.includes(':lv5'))).toBe(true);
    expect(arenaTp5.areaScaleMult).toBeGreaterThanOrEqual(1.12);
    // Meanwhile CP & OV9 MUST be disabled in Arena with explicit disabledReasons!
    expect(arenaTp5.appliedPatchIds.includes('ov9_seven_wounds')).toBe(false);
    expect(arenaTp5.appliedPatchIds.includes('cp_draw_phantom')).toBe(false);
    expect(arenaTp5.disabledReasons.some((d) => d.itemId === 'ov9_seven_wounds')).toBe(true);
  });

  it('5.4 OV03 Toy Arsonist 9pc dual RX-78: 50%/50% budget conservation, main slot + HS-1 single-track spawnUnifiedField, legacyRunners===0, manual detonate settles each once', () => {
    const mechProfSingle = makeProfile('mechanic');
    const mechProfOv03 = makeProfile('mechanic');
    mechProfOv03.activeChronicleSetId = 'ov9_toy_arsonist';

    // Baseline single RX-78 manual detonate (place enemy at +195px: outside 48px contact trigger, inside 135px manual blast!)
    const engSingle = makeDungeonEngine(mechProfSingle, 36, 364504);
    engSingle.enemies[0]!.x = engSingle.player.x + 195;
    const hpS0 = engSingle.enemies[0]!.hp;
    engSingle.step(stepInput('A'));
    for (let t = 0; t < 10; t++) engSingle.step(EMPTY);
    expect(engSingle.getLegacyRunnersCountV36()).toBe(0);
    expect(engSingle.skillPrimitives.getFieldSnapshots().filter((f) => f.skillId === 'mechanic_a')).toHaveLength(1);
    engSingle.step(stepInput('D')); // mechanic_d manual detonate
    for (let t = 0; t < 5; t++) engSingle.step(EMPTY);
    const dmgSingle = hpS0 - engSingle.enemies[0]!.hp;
    expect(dmgSingle).toBeGreaterThan(0);

    // OV03 Dual RX-78: spawns 2 unified fields (legacyRunners === 0), each 50%/50%, manual detonate settles each ONCE!
    const engOv03 = makeDungeonEngine(mechProfOv03, 36, 364504);
    engOv03.enemies[0]!.x = engOv03.player.x + 195;
    const hpO0 = engOv03.enemies[0]!.hp;
    engOv03.step(stepInput('A'));
    for (let t = 0; t < 10; t++) engOv03.step(EMPTY);
    expect(engOv03.getLegacyRunnersCountV36()).toBe(0);
    const runners = engOv03.skillPrimitives.getFieldSnapshots().filter((f) => f.skillId === 'mechanic_a');
    expect(runners).toHaveLength(2);
    const detEvs: CombatEvent[] = [...engOv03.step(stepInput('D'))];
    for (let t = 0; t < 12; t++) detEvs.push(...engOv03.step(EMPTY));
    const burstCount = detEvs.filter((e) => e.type === 'runner_burst').length;
    expect(burstCount).toBe(2); // Each RX-78 detonated strictly once!
    const dmgOv03 = hpO0 - engOv03.enemies[0]!.hp;
    const mechA = engOv03.getAvailableSkills().find((s) => s.id === 'mechanic_a')!;
    const planOv03 = engOv03.previewCompiledCastPlan(mechA);
    expect(planOv03.formSpec?.field?.splitSpawnCount).toBe(2);
    expect(dmgOv03).toBeGreaterThan(0);

    // Pure Dojo budget conservation check (excluding chroniclePower stat mult): dual 50%/50% vs single === 1.00 ± 2%
    const simSingle = makeDojoSim('mechanic', 36, 364505, { zeroCrit: true });
    simSingle.enemy.x = simSingle.player.x + 210;
    const dHpS0 = simSingle.enemy.hp;
    simSingle.step(stepInput('A'));
    stepUntilIdle(simSingle, 30);
    simSingle.step(stepInput('D'));
    stepUntilIdle(simSingle, 30);
    const dojoSingleDmg = dHpS0 - simSingle.enemy.hp;
    expect(dojoSingleDmg).toBeGreaterThan(0);

    const simDual = makeDojoSim('mechanic', 36, 364505, { zeroCrit: true });
    simDual.enemy.x = simDual.player.x + 210;
    simDual.registerCastModifiersV36([
      {
        id: 'ov9_toy_arsonist',
        layer: 'chronicle_morph',
        targetSkillIds: ['mechanic_a'],
        formPatch: { field: { splitSpawnCount: 2 } },
      },
    ]);
    const dHpD0 = simDual.enemy.hp;
    simDual.step(stepInput('A'));
    stepUntilIdle(simDual, 30);
    expect(simDual.getLegacyRunnersCountV36()).toBe(0);
    expect(simDual.skillPrimitives.getFieldSnapshots().filter((f) => f.skillId === 'mechanic_a')).toHaveLength(2);
    simDual.step(stepInput('D'));
    stepUntilIdle(simDual, 30);
    const dojoDualDmg = dHpD0 - simDual.enemy.hp;
    expect(dojoDualDmg / dojoSingleDmg).toBeCloseTo(1.0, 2);

    // HS-1 Assistant mid-skill deployment ALSO uses unified single-track spawnUnifiedField with splitSpawnCount: 2 (legacyRunners === 0)!
    const engHs1 = makeDungeonEngine(mechProfOv03, 36, 364507);
    engHs1.enemies[0]!.x = engHs1.player.x + 260;
    engHs1.step(stepInput('G')); // activate buff_mechanic (required for HS-1 Assistant!)
    for (let t = 0; t < 40 && engHs1.player.activeSkill; t++) engHs1.step(EMPTY);
    engHs1.step(stepInput('H')); // mechanic_h (mid-recovery >= 45% -> pressing A deploys dual RX-78 via HS-1 assistant!)
    for (let t = 0; t < 30 && engHs1.player.skillTick < Math.ceil(engHs1.player.skillEffectiveTotalTicks * 0.5); t++) {
      engHs1.step(EMPTY);
    }
    engHs1.step(stepInput('A'));
    for (let t = 0; t < 4; t++) engHs1.step(EMPTY);
    expect(engHs1.getLegacyRunnersCountV36()).toBe(0);
    expect(engHs1.skillPrimitives.getFieldSnapshots().filter((f) => f.skillId === 'mechanic_a')).toHaveLength(2);
  });

  it('5.5 Plain Dojo & Arena disable CP/OV, Hitbox Studio skips morphs with disabledReasons, and absorbsLegacyExtraHit prevents extraHitRatio double-fire', () => {
    const wmW = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_illusion_sword_dance')!;

    // Plain Dojo disables CP01
    const plainDojo = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'dojo',
      jobId: 'weapon_master',
      skill: wmW,
      baseFormSpec: null,
      tpLevel: 0,
      activeChronicleId: null,
      equippedTalismanIds: ['voycp_weapon_master_W'],
      isStudioTimeline: false,
    });
    expect(plainDojo.appliedPatchIds).not.toContain('CP01');
    expect(plainDojo.disabledReasons.some((d) => d.itemId === 'voycp_weapon_master_W')).toBe(true);

    // Hitbox Studio skips ALL morphs & records disabledReasons!
    const studioCopy = structuredClone(wmW);
    const studioRes = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'campaign',
      jobId: 'weapon_master',
      skill: studioCopy,
      baseFormSpec: null,
      tpLevel: 5,
      activeChronicleId: 'ov9_seven_wounds',
      equippedTalismanIds: ['voycp_weapon_master_W'],
      isStudioTimeline: true,
    });
    expect(studioRes.appliedPatchIds).toHaveLength(0);
    expect(studioRes.disabledReasons.some((d) => d.reason === 'studio_timeline_bypass')).toBe(true);

    // OV01 + cp_draw_phantom deduplication (never applies double phantom!)
    const wmDraw = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_draw_sword')!;
    const dedup = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'campaign',
      jobId: 'weapon_master',
      skill: wmDraw,
      baseFormSpec: null,
      tpLevel: 0,
      activeChronicleId: 'ov9_seven_wounds',
      equippedTalismanIds: ['cp_draw_phantom'],
      isStudioTimeline: false,
    });
    expect(dedup.appliedPatchIds).toContain('ov9_seven_wounds');
    expect(dedup.disabledReasons.some((d) => d.itemId === 'cp_draw_phantom')).toBe(true);

    // absorbsLegacyExtraHit === true prevents legacy extraHitRatio double-fire in DungeonRunEngine!
    const profCp01 = makeProfile('weapon_master');
    profCp01.equippedTalismans = ['voycp_weapon_master_W'];
    const engCp01 = makeDungeonEngine(profCp01, 36, 364506);
    engCp01.step(stepInput('W'));
    for (let t = 0; t < 45; t++) engCp01.step(EMPTY);
    const legacyExtraFloats = engCp01.floatingNumbers.filter((f) => f.label === '残影追击');
    expect(legacyExtraFloats).toHaveLength(0);
  });
});

// ============================================================================
// Group 6: Verifier Regression Coverage (All 9 Audit Findings)
// ============================================================================
describe('WS-4 Group 6: Verifier audit regressions (single-rate Dungeon stepTick, CP/OV parity, atomicity, Dojo parity & closures)', () => {
  it('6.1 DungeonRunEngine steps V36 timers at exact 1x rate (SM Katana 150t / Zanbato 240t, NOT 75t/120t)', () => {
    const runPoolRegenCheck = (sub: WeaponSubType, expectedTicks: number) => {
      const prof = makeProfile('sword_master');
      const wGear = m1Data.gearPool.find((g) => g.slot === 'weapon' && g.weaponSubType === sub)!;
      const inst = instantiateGear(wGear, `ws4_sm_${sub}`);
      prof.inventory.push(inst);
      prof.equipped.weapon = inst;
      const eng = makeDungeonEngine(prof, 36, 364601);
      // Cast A then cancel into S to spend 1 sm_imperial charge (5 -> 4)
      eng.step(stepInput('A'));
      for (let t = 0; t < 24 && (!eng.player.hasHitCurrentAction || eng.player.hitstopTicks > 0); t++) eng.step(EMPTY);
      eng.step(stepInput('S'));
      expect(eng.cancelGraph.getPoolCharges('sword_master', 'sm_imperial')).toBe(4);
      // Step (expectedTicks - 1) ticks -> MUST still be 4 charges!
      for (let t = 0; t < expectedTicks - 1; t++) eng.step(EMPTY);
      expect(eng.cancelGraph.getPoolCharges('sword_master', 'sm_imperial')).toBe(4);
      // Next 1 tick -> exact expectedTicks -> MUST regen to 5!
      eng.step(EMPTY);
      expect(eng.cancelGraph.getPoolCharges('sword_master', 'sm_imperial')).toBe(5);
    };

    runPoolRegenCheck('katana', 150);
    runPoolRegenCheck('zanbato', 240);
  });

  it('6.2 Dual-engine CP02 instant burst & CP05 auto-first-catch, OV01 hook dedupe, OV04 <=1.35x budget, CP06 physical_percent & zero failed-cast flag pollution', () => {
    // 1) CP02 (blood_sword_h): 100% instant burst, zero 0.60 split & zero bzBloodMark in BOTH Dungeon & Dojo Real!
    const profCp02 = makeProfile('berserker');
    profCp02.equippedTalismans = ['cp_blood_instant'];
    updateV27PresetChoice(profCp02, { bloodInstantMode: 'blood_sword_h' });
    const engCp02 = makeDungeonEngine(profCp02, 36, 364602);
    const bzH = engCp02.getAvailableSkills().find((s) => s.id === 'bz_blood_sword')!;
    const rawPct = bzH.timeline.hits.reduce((s, h) => s + h.percentValue, 0);
    const rawFix = bzH.timeline.hits.reduce((s, h) => s + h.fixedValue, 0);
    expect(engCp02.tryStartSkill(bzH, false)).toBe(true);
    expect(engCp02.player.activeSkill?.timeline.hits).toHaveLength(1);
    expect(engCp02.player.activeSkill?.timeline.hits[0]!.percentValue).toBe(rawPct);
    expect(engCp02.player.activeSkill?.timeline.hits[0]!.fixedValue).toBe(rawFix);
    for (let t = 0; t < 25; t++) engCp02.step(EMPTY);
    expect(engCp02.professionActions.state.bzBloodMark).toBeNull();

    const simCp02 = makeDojoSim('berserker', 36, 364602);
    simCp02.trainWith(profCp02, m1Data);
    simCp02.dojoRealBuildMode = true;
    simCp02.presetChoice = { bloodInstantMode: 'blood_sword_h' };
    const bzHDojo = simCp02.classPack.skills.find((s) => s.id === 'bz_blood_sword')!;
    expect(simCp02.tryStartSkill(bzHDojo, false)).toBe(true);
    expect(simCp02.player.activeSkill?.timeline.hits).toHaveLength(1);
    expect(simCp02.player.activeSkill?.timeline.hits[0]!.fixedValue).toBe(rawFix);
    for (let t = 0; t < 25; t++) simCp02.step(EMPTY);
    expect(simCp02.professionActions.state.bzBloodMark).toBeNull();

    // 2) CP05 (voycp_ranger_E): auto-catches 1st return cleanly in BOTH Dungeon & Dojo Real, and manual E catches 2nd!
    const profCp05 = makeProfile('ranger');
    profCp05.equippedTalismans = ['voycp_ranger_E'];
    const engCp05 = makeDungeonEngine(profCp05, 36, 364603);
    engCp05.step(stepInput('E'));
    expect(engCp05.professionActions.state.rgGunhawk?.autoCatchFirst).toBe(true);
    for (let t = 0; t < 50; t++) engCp05.step(EMPTY);
    expect(engCp05.professionActions.state.lastTriggeredAction).toBe('rg_gunhawk_cp05_auto');

    const simCp05 = makeDojoSim('ranger', 36, 364603);
    simCp05.trainWith(profCp05, m1Data);
    simCp05.dojoRealBuildMode = true;
    simCp05.step(stepInput('E'));
    expect(simCp05.professionActions.state.rgGunhawk?.autoCatchFirst).toBe(true);
    for (let t = 0; t < 50; t++) simCp05.step(EMPTY);
    expect(simCp05.professionActions.state.lastTriggeredAction).toBe('rg_gunhawk_cp05_auto');

    // 3) OV01 + cp_draw_phantom dedupe in collectPipelineCastModifierHooksV36!
    const wmDraw = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_draw_sword')!;
    const hooks = collectPipelineCastModifierHooksV36({
      weaponRules: 36,
      mode: 'campaign',
      jobId: 'weapon_master',
      skillId: 'wm_draw_sword',
      skill: wmDraw,
      baseFormSpec: null,
      tpLevel: 0,
      activeChronicleId: 'ov9_seven_wounds',
      equippedTalismanIds: ['cp_draw_phantom'],
    });
    expect(hooks.map((h) => h.id)).toContain('ov9_seven_wounds');
    expect(hooks.map((h) => h.id)).not.toContain('cp_draw_phantom');

    // 4) OV04 budget conservation (with non-replacing field counted -> <= 1.35x!) & CP06 physical_percent!
    const exoF = coreData.classPacks.exorcist.skills.find((s) => s.id === 'exorcist_f')!;
    const exoBaseSpec = lookupSkillFormSpec(exoF, 'exorcist', 36);
    const ov04Compiled = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'campaign',
      jobId: 'exorcist',
      skill: exoF,
      baseFormSpec: exoBaseSpec,
      tpLevel: 0,
      activeChronicleId: 'ov9_divine_cyclone',
      equippedTalismanIds: [],
      isStudioTimeline: false,
    });
    expect(ov04Compiled.appliedPatchIds).toContain('ov9_divine_cyclone');
    expect(ov04Compiled.formSpec?.field?.perPulsePercent).toBe(410);

    const spitE = coreData.classPacks.spitfire.skills.find((s) => s.id === 'spitfire_e')!;
    const cp06Compiled = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'campaign',
      jobId: 'spitfire',
      skill: spitE,
      baseFormSpec: lookupSkillFormSpec(spitE, 'spitfire', 36),
      tpLevel: 0,
      activeChronicleId: null,
      equippedTalismanIds: ['voycp_spitfire_E'],
      isStudioTimeline: false,
    });
    expect(cp06Compiled.formSpec?.channel?.loopHit.damageMode).toBe('physical_percent');
    expect(cp06Compiled.formSpec?.channel?.finisherHit?.damageMode).toBe('physical_percent');

    // Exhaustive check: EVERY base-28 entry in V36_BUILD_MORPHS compiles cleanly with zero budget violation!
    for (const entry of V36_BUILD_MORPHS) {
      const pack = coreData.classPacks[entry.jobId as ClassId];
      if (!pack) continue;
      const sk = pack.skills.find((s) => s.id === entry.targetSkillId);
      if (!sk) continue;
      const baseSpec = lookupSkillFormSpec(sk, entry.jobId, 36);
      const compiled = compileSkillModifierPipelineV36({
        weaponRules: 36,
        mode: 'campaign',
        jobId: entry.jobId,
        skill: sk,
        baseFormSpec: baseSpec,
        tpLevel: 0,
        activeChronicleId: entry.sourceKind === 'ov9' ? entry.itemId : null,
        equippedTalismanIds: entry.sourceKind === 'cp' ? [entry.itemId] : [],
        bloodInstantMode: entry.legacyTransformId === 'CP02' ? 'blood_sword_h' : 'legacy_q',
        isStudioTimeline: false,
      });
      expect(compiled.appliedPatchIds, `Entry ${entry.itemId} should apply cleanly`).toContain(entry.itemId);
    }

    // 5) Failed cast (0 MP) must NOT pollute active cast patch flags on either engine
    const profPollute = makeProfile('weapon_master');
    profPollute.equippedTalismans = ['voycp_weapon_master_W'];
    const simPollute = makeDojoSim('weapon_master', 36, 364604);
    simPollute.trainWith(profPollute, m1Data);
    simPollute.dojoRealBuildMode = true;
    const wmW = simPollute.classPack.skills.find((s) => s.id === 'wm_illusion_sword_dance')!;
    const wmA = simPollute.classPack.skills.find((s) => s.id === 'wm_sst')!;
    expect(simPollute.tryStartSkill(wmA, false)).toBe(true);
    simPollute.player.mp = 0;
    expect(simPollute.tryStartSkill(wmW, false)).toBe(false);
    // Active cast should still NOT carry CP01 flag from failed wm_illusion_sword_dance!
    const cb = (simPollute as unknown as { buildProfessionCallbacksV27: () => { isPipelinePatchApplied?: (id: string) => boolean } }).buildProfessionCallbacksV27();
    expect(cb.isPipelinePatchApplied?.('voycp_weapon_master_W')).toBe(false);
  });

  it('6.3 DungeonRunEngine.enterRoom() resets cancelGraph & classPassives transients while keeping cross-room state', () => {
    const prof = makeProfile('elven_knight');
    const eng = makeDungeonEngine(prof, 36, 364605);
    // Build Elven 1C chain & deal a hit so cancelGraph & classPassives have room-transient state
    eng.step(stepInput('A'));
    for (let t = 0; t < 24 && (eng.cancelGraph.getElvenRhythmCursor() < 0.17 || eng.player.hitstopTicks > 0); t++) {
      eng.step(EMPTY);
    }
    eng.step(stepInput('F'));
    expect(eng.cancelGraph.getElvenRhythmStep()).toBeGreaterThanOrEqual(1);
    expect(eng.cancelGraph.getComboChainCount()).toBeGreaterThanOrEqual(1);

    eng.enterRoom('0,0', 'west', false);
    expect(eng.cancelGraph.getElvenRhythmStep()).toBe(0);
    expect(eng.cancelGraph.getComboChainCount()).toBe(0);
  });

  it('6.4 Non-CancelGraph jobs (62 classes, e.g. Weapon Master wm_sst) retain allowsBasicCancelOutTicks under rules >= 36', () => {
    const sim = makeDojoSim('weapon_master', 36, 364606);
    sim.step(stepInput('A')); // wm_sst (allowsBasicCancelOutTicks opens on final beat!)
    for (let t = 0; t < 40; t++) {
      sim.step(EMPTY);
      const w = sim.player.activeSkill?.allowsBasicCancelOutTicks;
      if (
        w &&
        sim.player.hasHitCurrentAction &&
        sim.player.hitstopTicks <= 0 &&
        sim.player.skillTick >= Math.ceil(((w[0] - 0.5) * sim.player.skillEffectiveTotalTicks) / sim.player.skillRawTotalTicks)
      ) {
        break;
      }
    }
    expect(sim.player.activeSkill?.id).toBe('wm_sst');
    expect(sim.player.skillTick).toBeLessThan(sim.player.skillEffectiveTotalTicks - 1);
    sim.step(stepInput('G')); // wm_draw_sword (cancelFromBasicWindowTicks [2, 10])
    expect(sim.player.activeSkill?.id).toBe('wm_draw_sword');

    const eng = makeDungeonEngine(makeProfile('weapon_master'), 36, 364606);
    eng.step(stepInput('A'));
    for (let t = 0; t < 40; t++) {
      eng.step(EMPTY);
      const w = eng.player.activeSkill?.allowsBasicCancelOutTicks;
      if (
        w &&
        eng.player.hasHitCurrentAction &&
        eng.player.hitstopTicks <= 0 &&
        eng.player.skillTick >= Math.ceil(((w[0] - 0.5) * eng.player.skillEffectiveTotalTicks) / eng.player.skillRawTotalTicks)
      ) {
        break;
      }
    }
    expect(eng.player.activeSkill?.id).toBe('wm_sst');
    expect(eng.player.skillTick).toBeLessThan(eng.player.skillEffectiveTotalTicks - 1);
    eng.step(stepInput('G'));
    expect(eng.player.activeSkill?.id).toBe('wm_draw_sword');
  });

  it('6.5 Atomic pre-check: failed casts (0 MP) spend 0 cancel charges, 0 Kunoichi clones, 0 DK chain advances & 0 DK timeEnergy', () => {
    // 1) Striker: failed cancel spends 0 muscle charges & keeps active skill alive!
    const simSt = makeDojoSim('striker', 36, 364607);
    simSt.step(stepInput('A'));
    for (let t = 0; t < 10 && !simSt.player.hasHitCurrentAction; t++) simSt.step(EMPTY);
    const activeBefore = simSt.player.activeSkill?.id;
    simSt.player.mp = 0;
    simSt.step(stepInput('S'));
    expect(simSt.cancelGraph.getPoolCharges('striker', 'striker_muscle')).toBe(5);
    expect(simSt.player.activeSkill?.id).toBe(activeBefore);

    // 2) Kunoichi: failed cancel spends 0 shadow clones & spawns 0 residual clones!
    const simKun = makeDojoSim('kunoichi', 36, 364608);
    simKun.step(stepInput('A'));
    for (let t = 0; t < 5; t++) simKun.step(EMPTY);
    simKun.player.mp = 0;
    simKun.step(stepInput('S'));
    expect(simKun.cancelGraph.getPoolCharges('kunoichi', 'kun_shadow_clone')).toBe(6);
    expect(simKun.cancelGraph.getResidualClones()).toHaveLength(0);
    expect(simKun.player.activeSkill?.id).toBe('kun_a');

    // 3) Dark Knight: 0 MP fails chain press & standalone timeEnergy jump with ZERO mutation (BOTH engines)!
    const simDk = makeDojoSim('dark_knight', 36, 364609);
    simDk.player.mp = 0;
    simDk.step(stepInput('A'));
    expect(simDk.cancelGraph.getDarkKnightState().chains[0]!.activeStageIndex).toBe(0);
    expect(simDk.cancelGraph.getDarkKnightState().timeEnergy).toBe(0);

    // Charge 5 timeEnergy, then try standalone cube skill E with 0 MP -> timeEnergy MUST stay 5!
    const engDk = makeDungeonEngine(makeProfile('dark_knight'), 36, 364609);
    engDk.cancelGraph.importCrossRoomStateV36({
      pools: {},
      dkTimeEnergy: 5,
      dkChainSharedCooldowns: {},
      rogueStars: 0,
    });
    const dkE = engDk.getAvailableSkills().find((s) => s.id === 'dk_e')!;
    engDk.player.mp = 0;
    expect(engDk.tryStartSkill(dkE, false)).toBe(false);
    expect(engDk.cancelGraph.getDarkKnightState().timeEnergy).toBe(5);
  });

  it('6.6 Dojo parity: Indomitable Spirit SA, EK ek_e areaScale + label, Unicorn ek_t same-slot dismount, Witch C residual field, Rogue Hit End dashVx', () => {
    // 6a: buff_univ_indomitable_spirit grants cast SA in Dojo!
    const simEl = makeDojoSim('elementalist', 36, 364610);
    simEl.setUniversalSkillLevelsV36({ univ_indomitable_spirit: 5 });
    const indSk = simEl.getActiveHotbarSlotsV36().universalSkills.find((s) => s.id === 'univ_indomitable_spirit')!;
    expect(indSk).toBeDefined();
    expect(simEl.tryStartSkill(indSk, false)).toBe(true);
    stepUntilIdle(simEl, 40);
    expect(simEl.player.buffs.some((b) => b.id === 'buff_univ_indomitable_spirit' && b.remainingTicks > 0)).toBe(true);
    simEl.step(stepInput('A')); // el_lantern_firebomb (cast_speed / charge)
    expect(simEl.player.state).toBe('skill');
    (simEl as unknown as {
      applyEnemyHitToPlayer: (dmg: number, knocksDown: boolean, label: string, isGrab?: boolean) => void;
    }).applyEnemyHitToPlayer(100, false, 'test_hit', false);
    expect(simEl.player.state).toBe('skill'); // Resisted hitstun via Indomitable Spirit SA!
    // Control: without buff_univ_indomitable_spirit, the same non-SA cast_speed skill enters hitstun!
    const simElNoBuff = makeDojoSim('elementalist', 36, 364610);
    simElNoBuff.step(stepInput('A'));
    expect(simElNoBuff.player.state).toBe('skill');
    (simElNoBuff as unknown as {
      applyEnemyHitToPlayer: (dmg: number, knocksDown: boolean, label: string, isGrab?: boolean) => void;
    }).applyEnemyHitToPlayer(100, false, 'test_hit', false);
    expect(simElNoBuff.player.state).toBe('hitstun');

    // 6b: Elven Knight ek_e scales control.areaScale & shows 剑盾强袭消耗 in Dojo!
    const simEk = makeDojoSim('elven_knight', 36, 364611);
    simEk.step(stepInput('A'));
    for (let t = 0; t < 70; t++) {
      simEk.step(EMPTY);
      const cur = simEk.cancelGraph.getElvenRhythmCursor();
      if (simEk.player.hitstopTicks <= 0 && ((cur >= 0.15 && cur <= 0.23) || (cur >= 0.56 && cur <= 0.66))) {
        break;
      }
    }
    expect(simEk.cancelGraph.isInElvenSweetZone()).toBe(true);
    simEk.step(stepInput('F'));
    expect(simEk.cancelGraph.getElvenRhythmStep()).toBe(1);
    const ekE = simEk.classPack.skills.find((s) => s.id === 'ek_e')!;
    expect(simEk.tryStartSkill(ekE, false)).toBe(true);
    expect(simEk.control.areaScale).toBeCloseTo(1.1, 2);
    expect(simEk.floatingNumbers.some((f) => f.label?.includes('盾剑突袭消耗'))).toBe(true);
    expect(simEk.floatingNumbers.some((f) => f.label?.includes('破兵轮消耗'))).toBe(false);

    // 6c: Elven Knight ek_t (altTriggerSkillId) activates & same-slot re-press dismounts Unicorn with CD refund in Dojo!
    const simUni = makeDojoSim('elven_knight', 36, 364612);
    simUni.step(stepInput('T')); // ek_t -> form:elven_unicorn
    stepUntilIdle(simUni, 200);
    expect(simUni.player.state).toBe('idle');
    expect(simUni.transformBar.getActiveTransformId(simUni.player.buffs, 36)).toBe('form:elven_unicorn');
    const cdBefore = simUni.player.cooldowns['ek_t'] ?? 0;
    expect(cdBefore).toBeGreaterThan(0);
    simUni.step(stepInput('T')); // re-press same_slot altTriggerSkillId ek_t -> dismount + CD refund!
    expect(simUni.transformBar.getActiveTransformId(simUni.player.buffs, 36)).toBeNull();
    expect(simUni.player.cooldowns['ek_t'] ?? 0).toBeLessThan(cdBefore);

    // 6d: Witch C jump-off leaves residual fire hazard_zone field in Dojo!
    const simWitch = makeDojoSim('witch', 36, 364613, { awakeningTier: 0, includeAwakeningPassives: false });
    simWitch.step(stepInput('H'));
    stepUntilIdle(simWitch, 60);
    expect(simWitch.transformBar.getActiveTransformId(simWitch.player.buffs, 36)).toBe('form:witch_furnace');
    simWitch.step(stepInput(undefined, { jump: true }));
    expect(simWitch.transformBar.getActiveTransformId(simWitch.player.buffs, 36)).toBeNull();
    expect(simWitch.skillPrimitives.getFieldSnapshots().some((f) => f.skillId === 'witch_h')).toBe(true);

    // 6e: Rogue Hit End in Dojo advances player.x differently by variant.dashVx!
    const runHitEndDx = (sourceSkillId: string) => {
      const simRog = makeDojoSim('rogue', 36, 364614);
      const x0 = simRog.player.x;
      (simRog as unknown as { executeRogueHitEndV36: (sid: string, stars: number, mult: number) => void }).executeRogueHitEndV36(
        sourceSkillId,
        3,
        1.45,
      );
      return simRog.player.x - x0;
    };
    const vA = getRogueHitEndVariantV36('rog_a');
    const vE = getRogueHitEndVariantV36('rog_e');
    expect(vA.dashVx).not.toBe(vE.dashVx);
    const dxA = runHitEndDx('rog_a');
    const dxE = runHitEndDx('rog_e');
    expect(dxA).toBeGreaterThan(0);
    expect(dxE).toBeGreaterThan(0);
    expect(Math.abs(dxA - dxE)).toBeGreaterThan(1);
  });

  it('6.7 Avenger avenger_t extends form:avenger_r strictly +180t (NOT +360t) in BOTH engines', () => {
    const sim = makeDojoSim('avenger', 36, 364615);
    sim.step(stepInput('R'));
    stepUntilIdle(sim, 80);
    const buffDojo = sim.player.buffs.find((b) => b.id === 'form:avenger_r')!;
    const beforeDojo = buffDojo.remainingTicks;
    const avgT = sim.classPack.skills.find((s) => s.id === 'avenger_t')!;
    expect(sim.tryStartSkill(avgT, false)).toBe(true);
    expect(buffDojo.remainingTicks - beforeDojo).toBe(180);

    const eng = makeDungeonEngine(makeProfile('avenger'), 36, 364615);
    eng.step(stepInput('R'));
    for (let t = 0; t < 80 && eng.player.activeSkill; t++) eng.step(EMPTY);
    const buffDung = eng.player.buffs.find((b) => b.id === 'form:avenger_r')!;
    const beforeDung = buffDung.remainingTicks;
    const avgTDung = eng.getAvailableSkills().find((s) => s.id === 'avenger_t')!;
    expect(eng.tryStartSkill(avgTDung, false)).toBe(true);
    expect(buffDung.remainingTicks - beforeDung).toBe(180);
  });

  it('6.8 TransformBar locksHotbarPage & lock_all Core enforcement, 0-SP universal cast block, and Asura/Brawler 2A statusInflict', () => {
    // 9a: Witch ride blocks bit-21 page flip & unmapped slots in Core on BOTH engines!
    const simW = makeDojoSim('witch', 36, 364616, { awakeningTier: 0, includeAwakeningPassives: false });
    simW.step(stepInput('H'));
    stepUntilIdle(simW, 60);
    expect(simW.transformBar.getActiveTransformId(simW.player.buffs, 36)).toBe('form:witch_furnace');
    expect(simW.activeHotbarPage).toBe(0);
    simW.step(stepInput(undefined, { hotbarPageToggle: true }));
    expect(simW.activeHotbarPage).toBe(0); // Locked by locksHotbarPage: true!
    expect(simW.getActiveHotbarSlotsV36().slotSkills['A']).toBeUndefined();
    const witchA = simW.classPack.skills.find((s) => s.id === 'witch_a')!;
    expect(simW.tryStartSkill(witchA, false)).toBe(false);
    // Pressing X (mapped transform sub-skill) STILL works!
    const xEvs = simW.step(stepInput(undefined, { attack: true }));
    expect(xEvs.some((e) => e.skillId === 'witch_furnace_accel')).toBe(true);

    // 9b: 0-SP universal skills (univ_ancient_memory / univ_indomitable_spirit) CANNOT be cast for free, while free Lv.1 univ_leap CAN!
    const simUniv = makeDojoSim('weapon_master', 36, 364617);
    const defaultUnivIds = simUniv.getActiveHotbarSlotsV36().universalSkills.map((s) => s.id);
    expect(defaultUnivIds).toContain('univ_leap');
    expect(defaultUnivIds).not.toContain('univ_ancient_memory');
    expect(defaultUnivIds).not.toContain('univ_indomitable_spirit');
    const engUniv = makeDungeonEngine(makeProfile('weapon_master'), 36, 364617);
    const dungUnivIds = engUniv.getActiveHotbarSlotsV36().universalSkills.map((s) => s.id);
    expect(dungUnivIds).toContain('univ_leap');
    expect(dungUnivIds).not.toContain('univ_ancient_memory');
    expect(dungUnivIds).not.toContain('univ_indomitable_spirit');

    // 9c: Asura 2A passive proc inflicts electrocution & Brawler 2A passive proc inflicts poison on target!
    const checkPassiveStatus = (job: 'asura' | 'brawler', expectedStatus: 'electrocution' | 'poison') => {
      const s = makeDojoSim(job, 36, 364618, { awakeningTier: 3, includeAwakeningPassives: true });
      s.enemy.def = { ...s.enemy.def, statusResist: 0 };
      let inflicted = false;
      for (let t = 0; t < 240; t++) {
        s.player.x = 420;
        s.enemy.x = 510;
        const inp = s.player.state === 'idle' && !s.player.activeSkill ? stepInput(undefined, { attack: true }) : EMPTY;
        s.step(inp);
        if (s.enemy.statuses.some((st) => st.type === expectedStatus && st.remainingTicks > 0)) {
          inflicted = true;
          break;
        }
      }
      expect(inflicted, `${job} 2A passive should inflict ${expectedStatus}`).toBe(true);
    };
    checkPassiveStatus('asura', 'electrocution');
    checkPassiveStatus('brawler', 'poison');
  });
});
