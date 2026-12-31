import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  CURRENT_WEAPON_RULES,
  DungeonRunEngine,
  MAX_SUPPORTED_WEAPON_RULES,
  V36_SKILL_FORMS,
  compileEffectiveCastSkill,
  createEmptyHotbarPageMap,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  runFixedStepReplayAtRefreshRate,
  switchActiveLineageClass,
  validateSkillFormSpecV36,
  validateV36SkillFormsRegistry,
  type ClassId,
  type CombatEvent,
  type HotbarLayoutV36,
  type PlayerCampaignProfile,
  type RawInputState,
  type SkillCastModifierHookV36,
  type SkillDefinition,
  type SkillDefinitionV36,
  type SkillFormSpecV36,
  type SkillHitEvent,
  type SimulationConfigData,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function makeProfile(job: ClassId, level = 85): PlayerCampaignProfile {
  const p = createStarterProfile(m1Data.gearPool);
  p.level = level;
  p.awakeningTier = level >= 85 ? 3 : level >= 75 ? 2 : level >= 50 ? 1 : 0;
  p.clearedDungeons.push('gf_shadow_thunderland');
  p.materials.colorlessCubes = 500;
  if (job !== 'weapon_master') {
    switchActiveLineageClass(p, job, m1Data.gearPool);
  } else {
    p.jobId = 'weapon_master';
    p.unlockedClasses = ['weapon_master'];
  }
  return p;
}

function makeDojoSim(
  data: SimulationConfigData,
  job: ClassId,
  rules: 34 | 35 | 36 = 36,
  seed = 20263620,
): CombatSimulation {
  const sim = new CombatSimulation(data, seed, rules);
  sim.switchClass(job);
  sim.aiAttackEnabled = false;
  sim.player.x = 400;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.player.mp = sim.player.maxMp;
  sim.enemy.x = 480;
  sim.enemy.y = 390;
  sim.enemy.hp = 8_000_000;
  sim.enemy.maxHp = 8_000_000;
  return sim;
}

function makeDungeonEngine(
  data: SimulationConfigData,
  profile: PlayerCampaignProfile,
  rules: 35 | 36 = 36,
  extra?: Partial<ConstructorParameters<typeof DungeonRunEngine>[0]>,
  preserveEnemies = false,
): DungeonRunEngine {
  const eng = new DungeonRunEngine({
    coreData: data,
    m1Data,
    profile,
    dungeon: m1Data.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: 20263621,
    weaponRules: rules,
    ...extra,
  });
  if (!preserveEnemies && eng.enemies.length > 0) {
    const foe = eng.enemies[0]!;
    eng.enemies.splice(1);
    foe.hp = 8_000_000;
    foe.maxHp = 8_000_000;
    foe.x = eng.player.x + 80;
    foe.y = eng.player.y;
    foe.aiCooldownTicks = 99999;
    foe.def = { ...foe.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  }
  eng.player.mp = eng.player.maxMp;
  return eng;
}

function withExtensions(
  classId: ClassId,
  extraSkills: readonly SkillDefinitionV36[],
): SimulationConfigData {
  return {
    ...coreData,
    v36SkillExtensions: {
      ...coreData.v36SkillExtensions,
      [classId]: extraSkills,
    },
  };
}

function makeSyntheticV36Skill(
  base: SkillDefinition,
  overrides: Partial<SkillDefinitionV36>,
): SkillDefinitionV36 {
  return {
    ...structuredClone(base),
    minWeaponRules: 36,
    skillOrigin: 'v36_active',
    assignableToHotbar: true,
    ...overrides,
  };
}

function emptyLayout(): HotbarLayoutV36 {
  return {
    layoutVersion: 1,
    pageA: createEmptyHotbarPageMap(),
    pageB: createEmptyHotbarPageMap(),
    followActiveOptions: false,
  };
}

function makeHit(percentValue: number, xMax = 180, active: [number, number] = [6, 12]): SkillHitEvent {
  return {
    activeTicks: active,
    hitbox: { x: [0, xMax], y: [-72, 72], z: [0, 120] },
    damageMode: 'physical_percent',
    percentValue,
    fixedValue: 0,
    basePoiseDamage: 16,
    hitstopMult: 0.7,
    hitstunTicks: 18,
    launch: { x: 120, y: 0, z: 40 },
    statusInflict: null,
    vfxType: 'sword_slash',
  };
}

function stepInput(slot?: string, extra?: Partial<RawInputState>): RawInputState {
  return {
    ...EMPTY,
    ...(extra ?? {}),
    quickSlots: slot ? { [slot]: true, ...(extra?.quickSlots ?? {}) } : (extra?.quickSlots ?? {}),
  };
}

function stepUntilIdle(engine: { player: { state: string }; step: (i: RawInputState) => CombatEvent[] }, maxTicks = 180): CombatEvent[] {
  const all: CombatEvent[] = [];
  for (let i = 0; i < maxTicks; i++) {
    all.push(...engine.step(EMPTY));
    if (engine.player.state === 'idle') break;
  }
  return all;
}

// ============================================================================
// Group 1 (P1-3): Composite Primitives, Load Validation, Multi-Grab, Compilation-Forward & EntityParamSnapshotV36
// ============================================================================

describe('V36 WS-2 Group 1 (P1-3): Composite Primitives, Validation, Multi-Grab & Compilation-Forward', () => {
  it('enforces M-V36.3 version guard (CURRENT_WEAPON_RULES=36, MAX_SUPPORTED_WEAPON_RULES=36) and validates V36 registry', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);
    expect(V36_SKILL_FORMS.mechanic_f.field?.behaviorMode).toBe('g_series_tri_form');
    expect(() => validateV36SkillFormsRegistry()).not.toThrow();
  });

  it('rejects illegal composite combinations, missing sub-specs, and budget drift at load time via validateSkillFormSpecV36', () => {
    // 1. Undeclared charge + channel without compositePhases -> throw
    const badNoComposite: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true },
      charge: {
        holdAtRawTick: 3,
        maxTicks: 24,
        autoReleaseOnMax: true,
        moveSpeedMult: 0,
        chargeVfxType: 'asura_wave_charge',
        tiers: [{ minTicks: 0, tierId: 't0', damageMult: 1, scaleX: 1, scaleY: 1 }],
      },
      channel: {
        startupTicks: 2,
        loopPeriodTicks: 6,
        minLoopTicks: 12,
        maxLoopTicks: 24,
        sustainMode: 'timed',
        moveSpeedMult: 0,
        allowTurn: false,
        tapAttackFires: false,
        tapSpeedupCap: 1,
        cancelOnJump: false,
        loopHit: makeHit(200),
        vfxType: 'sword_slash',
      },
    };
    expect(() => validateSkillFormSpecV36('bad_charge_channel_undeclared', badNoComposite)).toThrow(/compositePhases/);

    // 2. Budget shares sum != 1.0 ± 0.02 (0.35 + 0.50 = 0.85) -> throw
    const badBudget: SkillFormSpecV36 = {
      delegation: { tier: 'P2', keepStaticTimelineHits: true },
      keepStaticTimelineHits: true,
      compositePhases: [
        {
          id: 'p_charge',
          phaseKind: 'charge',
          startTrigger: 'cast_start',
          replacesStaticHits: false,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0,
          poiseBudgetRatio: 0,
        },
        {
          id: 'p_static',
          phaseKind: 'static_hits',
          startTrigger: 'on_charge_release',
          replacesStaticHits: false,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0.35,
          poiseBudgetRatio: 0.35,
        },
        {
          id: 'p_proj',
          phaseKind: 'projectile',
          startTrigger: 'on_charge_release',
          replacesStaticHits: false,
          onInterrupt: 'continue_detached',
          damageBudgetRatio: 0.5,
          poiseBudgetRatio: 0.5,
        },
      ],
      charge: badNoComposite.charge,
      projectile: {
        shape: 'crescent',
        spawnOffsetX: 30,
        spawnZ: 12,
        spawnAtRawTick: 4,
        speedX: 540,
        accelX: 0,
        minSpeedX: 540,
        maxDistancePx: 420,
        lifeTicks: 40,
        halfW: 52,
        halfY: 60,
        height: 110,
        pierce: true,
        perTargetHitIntervalTicks: 6,
        maxHitsPerTarget: 1,
        pushVx: 60,
        pullStrength: 0,
        reflectable: false,
        damageMode: 'physical_percent',
        perHitPercent: 1200,
        perHitFixed: 0,
        perHitPoise: 14,
        hitstopMult: 0.8,
        hitstunTicks: 20,
        launch: { x: 180, y: 0, z: 40 },
        element: null,
        statusInflict: null,
        vfxType: 'sword_slash',
      },
    };
    expect(() => validateSkillFormSpecV36('bad_budget_drift', badBudget)).toThrow(/damageBudgetRatio/);

    // 3. Unsupported rekka + grab combination -> throw
    const badUnsupported: SkillFormSpecV36 = {
      delegation: { tier: 'P2' },
      compositePhases: [
        {
          id: 'p_rekka',
          phaseKind: 'rekka',
          startTrigger: 'cast_start',
          replacesStaticHits: true,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0.5,
          poiseBudgetRatio: 0.5,
        },
        {
          id: 'p_grab',
          phaseKind: 'grab',
          startTrigger: 'at_raw_tick',
          replacesStaticHits: true,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0.5,
          poiseBudgetRatio: 0.5,
        },
      ],
    };
    expect(() => validateSkillFormSpecV36('bad_rekka_grab', badUnsupported)).toThrow(/unsupported|must match/i);

    // 4. falling_barrage missing fallingBarrage sub-spec -> throw
    const badBarrage: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true },
      projectile: {
        ...badBudget.projectile!,
        shape: 'falling_barrage',
      },
    };
    expect(() => validateSkillFormSpecV36('bad_barrage_missing', badBarrage)).toThrow(/fallingBarrage/);

    // 5. floating_array missing floatingArray sub-spec -> throw
    const badArray: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true },
      projectile: {
        ...badBudget.projectile!,
        shape: 'floating_array',
      },
    };
    expect(() => validateSkillFormSpecV36('bad_array_missing', badArray)).toThrow(/floatingArray/);
  });

  it('executes Combo 1 (wm_draw_sword_ex: keepStaticTimelineHits 35% + applyTierToStaticHits + 65% crescent wave) without double scaling or template mutation on BOTH engines', () => {
    const baseDraw = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_draw_sword')!;
    const drawExSpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesLegacyCharge: true, keepStaticTimelineHits: true },
      keepStaticTimelineHits: true,
      compositePhases: [
        {
          id: 'draw_charge',
          phaseKind: 'charge',
          startTrigger: 'cast_start',
          replacesStaticHits: false,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0,
          poiseBudgetRatio: 0,
        },
        {
          id: 'draw_melee',
          phaseKind: 'static_hits',
          startTrigger: 'on_charge_release',
          replacesStaticHits: false,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0.35,
          poiseBudgetRatio: 0.35,
        },
        {
          id: 'draw_wave',
          phaseKind: 'projectile',
          startTrigger: 'on_charge_release',
          replacesStaticHits: false,
          onInterrupt: 'continue_detached',
          damageBudgetRatio: 0.65,
          poiseBudgetRatio: 0.65,
        },
      ],
      charge: {
        holdAtRawTick: 4,
        maxTicks: 24,
        autoReleaseOnMax: true,
        moveSpeedMult: 0,
        chargeVfxType: 'asura_wave_charge',
        applyTierToStaticHits: true,
        tiers: [
          { minTicks: 0, tierId: 'instant', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
          { minTicks: 20, tierId: 'full', damageMult: 1.35, scaleX: 1.15, scaleY: 1.2 },
        ],
      },
      projectile: {
        shape: 'crescent',
        spawnOffsetX: 36,
        spawnZ: 0,
        spawnAtRawTick: 6,
        speedX: 620,
        accelX: 0,
        minSpeedX: 620,
        maxDistancePx: 420,
        lifeTicks: 38,
        halfW: 54,
        halfY: 66,
        height: 112,
        pierce: true,
        perTargetHitIntervalTicks: 6,
        maxHitsPerTarget: 1,
        pushVx: 60,
        pullStrength: 0,
        reflectable: false,
        damageMode: 'physical_percent',
        perHitPercent: 1850,
        perHitFixed: 0,
        perHitPoise: 18,
        hitstopMult: 0.85,
        hitstunTicks: 22,
        launch: { x: 180, y: 0, z: 40 },
        element: null,
        statusInflict: null,
        vfxType: 'draw_sword_wave',
      },
    };
    expect(() => validateSkillFormSpecV36('wm_draw_sword_ex', drawExSpec)).not.toThrow();

    const drawEx = makeSyntheticV36Skill(baseDraw, {
      id: 'wm_draw_sword_ex',
      name: '百兵剑诀（月弧拔刀）',
      slotKey: 'A',
      cooldownSec: 4,
      mpCostBase: 40,
      cubeCost: 0,
      timeline: {
        totalTicks: 24,
        superArmorTicks: [2, 14],
        invulnTicks: null,
        dashVelocityX: 0,
        hits: [makeHit(1000, 175, [6, 12])],
      },
      talismanOverride: undefined,
      formSpec: drawExSpec,
    });
    const templateSnapBefore = JSON.stringify(drawEx);
    const extData = withExtensions('weapon_master', [drawEx]);
    const layout = emptyLayout();
    layout.pageA.A = drawEx.id;

    const runDojo = (holdTicks: number) => {
      const sim = makeDojoSim(extData, 'weapon_master', 36, 991001);
      // Zero crit rate so static melee & crescent wave compare pure deterministic charge scaling (exact 1.35x!)
      sim.classPack = {
        ...sim.classPack,
        baseStats: { ...sim.classPack.baseStats, physCritPct: 0, magCritPct: 0 },
      };
      sim.weapon = {
        ...sim.weapon,
        baseStats: { ...sim.weapon.baseStats, physCritPct: 0, magCritPct: 0 },
      };
      sim.setHotbarLayout(layout);
      const hp0 = sim.enemy.hp;
      const hitEvs: CombatEvent[] = [];
      for (let t = 0; t < holdTicks; t++) {
        hitEvs.push(...sim.step(stepInput('A')).filter((e) => e.type === 'hit' || e.type === 'counter'));
      }
      for (let t = 0; t < 70; t++) {
        hitEvs.push(...sim.step(EMPTY).filter((e) => e.type === 'hit' || e.type === 'counter'));
      }
      return { totalDmg: hp0 - sim.enemy.hp, hitCount: hitEvs.length, hitValues: hitEvs.map((e) => e.value ?? 0) };
    };

    const instant = runDojo(1);
    const full = runDojo(28);
    // Both static melee (35%) AND crescent wave (65%) must land (2 hits total)!
    expect(instant.hitCount).toBe(2);
    expect(full.hitCount).toBe(2);
    // Full charge ratio must be exact ~1.35x (NOT 1.35*1.35 = 1.82x double-scaled!)
    const ratio = full.totalDmg / instant.totalDmg;
    expect(ratio).toBeGreaterThan(1.32);
    expect(ratio).toBeLessThan(1.38);

    // Verify DungeonRunEngine parity on same composite skill
    const prof = makeProfile('weapon_master');
    prof.hotbarPages = { weapon_master: { 0: layout } };
    const eng = makeDungeonEngine(extData, prof, 36);
    const hp0Eng = eng.enemies[0]!.hp;
    let engHits = 0;
    for (let t = 0; t < 28; t++) {
      engHits += eng.step(stepInput('A')).filter((e) => e.type === 'hit' || e.type === 'counter').length;
    }
    for (let t = 0; t < 70; t++) {
      engHits += eng.step(EMPTY).filter((e) => e.type === 'hit' || e.type === 'counter').length;
    }
    expect(engHits).toBe(2);
    expect(hp0Eng - eng.enemies[0]!.hp).toBeGreaterThan(0);

    // Zero mutation of shared SkillDefinition template!
    expect(JSON.stringify(drawEx)).toBe(templateSnapBefore);
  });

  it('executes Combos 2–5 (charge+aim+field, charge+channel, channel+field cancel on interrupt, channel+projectile), falling_barrage cap, floating_array volley, and AirCastSpec', () => {
    const baseSk = coreData.classPacks.elementalist.skills.find((s) => s.slotKey === 'A')!;

    // Charge(xy_reticle aim) + field (single-delivery ChargeAimSpec + field)
    const aimFieldSpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyCharge: true },
      charge: {
        holdAtRawTick: 2,
        maxTicks: 24,
        autoReleaseOnMax: false,
        moveSpeedMult: 0,
        chargeVfxType: 'asura_wave_charge',
        aim: {
          aimMode: 'xy_reticle',
          initialOffsetX: 120,
          minOffsetX: 40,
          maxOffsetX: 380,
          maxOffsetY: 90,
          cursorSpeedPxPerSec: 360,
          reticleRadiusPx: 110,
          clampToViewport: true,
        },
        tiers: [
          { minTicks: 0, tierId: 't0', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
          { minTicks: 12, tierId: 't1', damageMult: 1.25, scaleX: 1.15, scaleY: 1.15 },
        ],
      },
      field: {
        kind: 'hazard_zone',
        shape: 'circle',
        dedupeKey: 'test_aim_field',
        maxInstancesSameKind: 1,
        radiusPx: 110,
        durationTicks: 120,
        pulsePeriodTicks: 20,
        damageMode: 'magical_percent',
        perPulsePercent: 400,
        perPulsePoise: 6,
        element: 'fire',
        clearOnRoomExit: true,
        vfxType: 'fire_ninjutsu',
      },
    };
    validateSkillFormSpecV36('el_aim_field', aimFieldSpec);

    // Combo 2: rekka + projectile(on_rekka_stage_end)
    const rekkaProjSpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyRepeat: true },
      compositePhases: [
        {
          id: 'rekka_body',
          phaseKind: 'rekka',
          startTrigger: 'cast_start',
          replacesStaticHits: true,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0.6,
          poiseBudgetRatio: 0.6,
        },
        {
          id: 'rekka_finisher_wave',
          phaseKind: 'projectile',
          startTrigger: 'on_rekka_stage_end',
          triggerRekkaStageIndex: 1,
          replacesStaticHits: true,
          onInterrupt: 'continue_detached',
          damageBudgetRatio: 0.4,
          poiseBudgetRatio: 0.4,
        },
      ],
      rekka: {
        continueTrigger: 'same_slot',
        allowEarlyStop: true,
        stages: [
          { totalTicks: 12, dashVx: 100, dashVy: 0, allowTurnOnStart: true, inputWindow: [2, 11], hit: makeHit(320, 150, [2, 6]) },
          { totalTicks: 14, dashVx: 120, dashVy: 0, allowTurnOnStart: true, inputWindow: [0, 0], hit: makeHit(480, 170, [2, 7]) },
        ],
      },
      projectile: {
        shape: 'crescent',
        spawnOffsetX: 24,
        spawnZ: 12,
        spawnAtRawTick: 2,
        speedX: 600,
        accelX: 0,
        minSpeedX: 600,
        maxDistancePx: 360,
        lifeTicks: 32,
        halfW: 44,
        halfY: 56,
        height: 100,
        pierce: true,
        perTargetHitIntervalTicks: 6,
        maxHitsPerTarget: 1,
        pushVx: 40,
        pullStrength: 0,
        reflectable: false,
        damageMode: 'physical_percent',
        perHitPercent: 520,
        perHitFixed: 0,
        perHitPoise: 10,
        hitstopMult: 0.4,
        hitstunTicks: 14,
        launch: { x: 40, y: 0, z: 0 },
        element: null,
        statusInflict: null,
        vfxType: 'sword_slash',
      },
    };
    validateSkillFormSpecV36('el_rekka_proj', rekkaProjSpec);

    // Combo 3: charge + channel
    const chargeChanSpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyCharge: true },
      compositePhases: [
        {
          id: 'cc_charge',
          phaseKind: 'charge',
          startTrigger: 'cast_start',
          replacesStaticHits: true,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0,
          poiseBudgetRatio: 0,
        },
        {
          id: 'cc_channel',
          phaseKind: 'channel',
          startTrigger: 'on_charge_release',
          replacesStaticHits: true,
          onInterrupt: 'cancel',
          damageBudgetRatio: 1.0,
          poiseBudgetRatio: 1.0,
        },
      ],
      charge: {
        holdAtRawTick: 2,
        maxTicks: 14,
        autoReleaseOnMax: true,
        moveSpeedMult: 0,
        chargeVfxType: 'asura_wave_charge',
        tiers: [
          { minTicks: 0, tierId: 't0', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
          { minTicks: 10, tierId: 't1', damageMult: 1.4, scaleX: 1.0, scaleY: 1.0 },
        ],
      },
      channel: {
        startupTicks: 2,
        loopPeriodTicks: 5,
        minLoopTicks: 15,
        maxLoopTicks: 15,
        sustainMode: 'timed',
        moveSpeedMult: 0,
        allowTurn: false,
        tapAttackFires: false,
        tapSpeedupCap: 1,
        cancelOnJump: false,
        loopHit: makeHit(260, 220, [0, 2]),
        finisherHit: makeHit(520, 240, [0, 3]),
        finisherTicks: 6,
        vfxType: 'sword_slash',
      },
    };
    validateSkillFormSpecV36('el_charge_chan', chargeChanSpec);

    // Combo 4: channel + field(cast_start, onInterrupt: 'cancel')
    const chanFieldSpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true },
      compositePhases: [
        {
          id: 'cf_channel',
          phaseKind: 'channel',
          startTrigger: 'cast_start',
          replacesStaticHits: true,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0.5,
          poiseBudgetRatio: 0.5,
        },
        {
          id: 'cf_field',
          phaseKind: 'field',
          startTrigger: 'cast_start',
          replacesStaticHits: true,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0.5,
          poiseBudgetRatio: 0.5,
        },
      ],
      channel: { ...chargeChanSpec.channel!, minLoopTicks: 40, maxLoopTicks: 40 },
      field: { ...aimFieldSpec.field!, dedupeKey: 'test_chan_bound_field', durationTicks: 200 },
    };
    validateSkillFormSpecV36('el_chan_field', chanFieldSpec);

    // Combo 5: channel + projectile(on_channel_tick) + falling_barrage + floating_array
    const chanProjSpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true },
      compositePhases: [
        {
          id: 'cp_channel',
          phaseKind: 'channel',
          startTrigger: 'cast_start',
          replacesStaticHits: true,
          onInterrupt: 'cancel',
          damageBudgetRatio: 0.3,
          poiseBudgetRatio: 0.3,
        },
        {
          id: 'cp_proj',
          phaseKind: 'projectile',
          startTrigger: 'on_channel_tick',
          replacesStaticHits: true,
          onInterrupt: 'continue_detached',
          damageBudgetRatio: 0.7,
          poiseBudgetRatio: 0.7,
        },
      ],
      channel: { ...chargeChanSpec.channel!, minLoopTicks: 15, maxLoopTicks: 15, loopPeriodTicks: 5 },
      projectile: {
        shape: 'rect',
        spawnOffsetX: 24,
        spawnZ: 24,
        spawnAtRawTick: 1,
        speedX: 700,
        accelX: 0,
        minSpeedX: 700,
        maxDistancePx: 360,
        lifeTicks: 30,
        halfW: 36,
        halfY: 48,
        height: 90,
        pierce: true,
        perTargetHitIntervalTicks: 6,
        maxHitsPerTarget: 1,
        pushVx: 0,
        pullStrength: 0,
        reflectable: false,
        damageMode: 'magical_percent',
        perHitPercent: 300,
        perHitFixed: 0,
        perHitPoise: 5,
        hitstopMult: 0.3,
        hitstunTicks: 12,
        launch: { x: 0, y: 0, z: 0 },
        element: 'light',
        statusInflict: null,
        vfxType: 'laser_beam_sheet',
      },
    };
    validateSkillFormSpecV36('el_chan_proj', chanProjSpec);

    const barrageSpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true },
      projectile: {
        ...chanProjSpec.projectile!,
        shape: 'falling_barrage',
        lifeTicks: 40,
        fallingBarrage: {
          waveCount: 3,
          waveIntervalTicks: 6,
          projectilesPerWave: 4,
          zoneOffsetX: 80,
          zoneHalfW: 60,
          zoneHalfY: 36,
          spawnZ: 180,
          fallVz: 900,
          impactRadiusPx: 95,
          shadowLeadTicks: 4,
          pattern: 'target_biased',
          maxHitsPerTargetAcrossWaves: 3,
          detachedFromCaster: true,
        },
      },
    };
    validateSkillFormSpecV36('el_falling_barrage', barrageSpec);

    const arraySpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true },
      projectile: {
        ...chanProjSpec.projectile!,
        shape: 'floating_array',
        lifeTicks: 120,
        speedX: 640,
        floatingArray: {
          bladeCount: 4,
          formation: 'arc_overhead',
          orbitRadiusX: 70,
          orbitRadiusY: 28,
          hoverZ: 88,
          followHost: true,
          autoFireIntervalTicks: 18,
          autoFireCountPerPulse: 1,
          homingSpeedPxPerSec: 720,
          homingRangePx: 420,
          perTargetMaxHitsAcrossArray: 4,
          volleyOnSecondaryTrigger: true,
          volleyDamageShareRatio: 0.4,
          volleyConvergenceOffsetX: 120,
          volleyExplosionRadiusPx: 120,
        },
      },
      secondaryTrigger: {
        id: 'array_volley_trig',
        triggerKey: 'same_slot',
        windowTicks: [2, 110],
        autoTriggerOnExpire: false,
        allowDuringOtherAction: true,
        maxTriggers: 1,
        bindEntityKind: 'projectile',
        effect: 'fire_volley',
      },
    };
    validateSkillFormSpecV36('el_floating_array', arraySpec);

    const skills = [
      makeSyntheticV36Skill(baseSk, { id: 'el_aim_field', slotKey: 'A', cooldownSec: 2, cubeCost: 0, formSpec: aimFieldSpec }),
      makeSyntheticV36Skill(baseSk, { id: 'el_charge_chan', slotKey: 'S', cooldownSec: 2, cubeCost: 0, formSpec: chargeChanSpec }),
      makeSyntheticV36Skill(baseSk, { id: 'el_chan_field', slotKey: 'D', cooldownSec: 2, cubeCost: 0, formSpec: chanFieldSpec }),
      makeSyntheticV36Skill(baseSk, { id: 'el_chan_proj', slotKey: 'F', cooldownSec: 2, cubeCost: 0, formSpec: chanProjSpec }),
      makeSyntheticV36Skill(baseSk, { id: 'el_falling_barrage', slotKey: 'Q', cooldownSec: 2, cubeCost: 0, formSpec: barrageSpec }),
      makeSyntheticV36Skill(baseSk, { id: 'el_floating_array', slotKey: 'W', cooldownSec: 2, cubeCost: 0, formSpec: arraySpec }),
      makeSyntheticV36Skill(baseSk, { id: 'el_rekka_proj', slotKey: 'E', cooldownSec: 2, cubeCost: 0, formSpec: rekkaProjSpec }),
    ];
    const extData = withExtensions('elementalist', skills);
    const layout = emptyLayout();
    layout.pageA.A = 'el_aim_field';
    layout.pageA.S = 'el_charge_chan';
    layout.pageA.D = 'el_chan_field';
    layout.pageA.F = 'el_chan_proj';
    layout.pageA.Q = 'el_falling_barrage';
    layout.pageA.W = 'el_floating_array';
    layout.pageA.E = 'el_rekka_proj';

    // Test Combo 2: Rekka + projectile(on_rekka_stage_end) spawns projectile wave on stage 2 completion
    const simRP = makeDojoSim(extData, 'elementalist', 36);
    simRP.setHotbarLayout(layout);
    let rpProjSpawned = false;
    simRP.step(stepInput('E'));
    for (let t = 0; t < 5; t++) simRP.step(EMPTY);
    simRP.step(stepInput('E')); // Queue stage 2
    for (let t = 0; t < 35; t++) {
      simRP.step(EMPTY);
      if (simRP.skillPrimitives.getProjectileSnapshots().length > 0) rpProjSpawned = true;
    }
    expect(rpProjSpawned).toBe(true);

    // Test Combo 2: Aim cursor shifts right + down while charging and spawns field at shifted point
    const simAim = makeDojoSim(extData, 'elementalist', 36);
    simAim.setHotbarLayout(layout);
    for (let t = 0; t < 16; t++) simAim.step(stepInput('A', { right: true, down: true }));
    simAim.step(EMPTY);
    simAim.step(EMPTY);
    const aimFields = simAim.skillPrimitives.getActiveFieldsDebugV36();
    expect(aimFields.length).toBe(1);
    expect(aimFields[0]!.x).toBeGreaterThan(simAim.player.x + 150);
    expect(aimFields[0]!.y).toBeGreaterThan(simAim.player.y + 10);

    // Test Combo 3: Charge + Channel hits multiple loop pulses + finisher
    const simCC = makeDojoSim(extData, 'elementalist', 36);
    simCC.setHotbarLayout(layout);
    let ccHits = 0;
    for (let t = 0; t < 18; t++) ccHits += simCC.step(stepInput('S')).filter((e) => e.type === 'hit').length;
    for (let t = 0; t < 40; t++) ccHits += simCC.step(EMPTY).filter((e) => e.type === 'hit').length;
    expect(ccHits).toBeGreaterThanOrEqual(4);

    // Test Combo 4: Channel + cast_start Field cancels bound field when interrupted
    const simCF = makeDojoSim(extData, 'elementalist', 36);
    simCF.setHotbarLayout(layout);
    simCF.step(stepInput('D'));
    simCF.step(EMPTY);
    expect(simCF.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'test_chan_bound_field')).toBe(true);
    simCF.skillPrimitives.onCasterInterrupted(
      // Trigger host interruption via hitstun state
      (simCF as unknown as { buildSkillPrimitiveAdapter: () => Parameters<typeof simCF.skillPrimitives.onCasterInterrupted>[0] }).buildSkillPrimitiveAdapter(),
    );
    expect(simCF.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'test_chan_bound_field')).toBe(false);

    // Test Combo 5: Channel + on_channel_tick Projectile spawns wave per loop beat
    const simCP = makeDojoSim(extData, 'elementalist', 36);
    simCP.setHotbarLayout(layout);
    let maxProjSeen = 0;
    simCP.step(stepInput('F'));
    for (let t = 0; t < 35; t++) {
      simCP.step(EMPTY);
      maxProjSeen = Math.max(maxProjSeen, simCP.skillPrimitives.getProjectileSnapshots().length);
    }
    expect(maxProjSeen).toBeGreaterThanOrEqual(2);

    // Test falling_barrage: 3 waves x 4 drops = 12 drops, capped at strictly <= 3 hits per target
    const simBar = makeDojoSim(extData, 'elementalist', 36, 773601);
    simBar.setHotbarLayout(layout);
    let barrageHits = 0;
    barrageHits += simBar.step(stepInput('Q')).filter((e) => e.type === 'hit').length;
    for (let t = 0; t < 60; t++) barrageHits += simBar.step(EMPTY).filter((e) => e.type === 'hit').length;
    expect(barrageHits).toBeGreaterThanOrEqual(1);
    expect(barrageHits).toBeLessThanOrEqual(3);

    // Test floating_array + fire_volley secondary trigger capped at <= 4 hits per target
    const simArr = makeDojoSim(extData, 'elementalist', 36, 773602);
    simArr.setHotbarLayout(layout);
    let arrHits = 0;
    arrHits += simArr.step(stepInput('W')).filter((e) => e.type === 'hit').length;
    // Allow 1 homing auto-fire pulse (autoFireIntervalTicks = 18) before triggering fire_volley secondary!
    for (let t = 0; t < 24; t++) arrHits += simArr.step(EMPTY).filter((e) => e.type === 'hit').length;
    // Press W again to trigger fire_volley secondary!
    arrHits += simArr.step(stepInput('W')).filter((e) => e.type === 'hit').length;
    for (let t = 0; t < 50; t++) arrHits += simArr.step(EMPTY).filter((e) => e.type === 'hit').length;
    expect(arrHits).toBeGreaterThanOrEqual(2);
    expect(arrHits).toBeLessThanOrEqual(4);

    // Test AirCastSpec declaratively: Kunoichi kun_a casts mid-air with hover recoilVz & maxPerJump=2
    const simKun = makeDojoSim(coreData, 'kunoichi', 36);
    simKun.step({ ...EMPTY, jump: true });
    simKun.step(EMPTY);
    simKun.step(EMPTY);
    expect(simKun.player.z).toBeGreaterThan(10);
    const airCastEvs = simKun.step(stepInput('A'));
    expect(airCastEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'kun_a')).toBe(true);
    expect(simKun.player.vz).toBeGreaterThanOrEqual(100);
  });

  it('runs compileEffectiveCastSkill() BEFORE MP/cube/CD checks (refundColorlessCube & baseFormSpec===null convertToDetachedField) with zero JSON mutation on BOTH engines', () => {
    const wmSkill = coreData.classPacks.weapon_master.skills.find((s) => s.cubeCost > 0)!;
    const rawSnapshotBefore = JSON.stringify(wmSkill);

    const modRefund: SkillCastModifierHookV36 = {
      id: 'mod_refund_cube',
      layer: 'chronicle_morph',
      targetSkillIds: [wmSkill.id],
      refundColorlessCube: wmSkill.cubeCost,
      cooldownMult: 0.75,
      mpCostMult: 0.5,
      areaScaleMult: 1.25,
    };

    // 1. Pure compileEffectiveCastSkill unit check
    const plan = compileEffectiveCastSkill({
      skill: wmSkill,
      jobId: 'weapon_master',
      weaponSubType: 'katana',
      weaponRules: 36,
      buffs: [],
      modifiers: [modRefund],
    });
    expect(plan.refundColorlessCube).toBe(wmSkill.cubeCost);
    expect(plan.effectiveCubeCost).toBe(0);
    expect(plan.areaScaleMult).toBeCloseTo(1.25, 4);
    expect(JSON.stringify(wmSkill)).toBe(rawSnapshotBefore);

    // 2. CombatSimulation: player has ZERO colorless cubes -> STILL casts because compilation ran BEFORE cube check!
    const sim = makeDojoSim(coreData, 'weapon_master', 36);
    sim.registerCastModifiersV36([modRefund]);
    sim.player.colorlessCubes = 0;
    const okSim = sim.tryStartSkill(wmSkill, false);
    expect(okSim).toBe(true);
    expect(sim.player.colorlessCubes).toBe(0);
    expect(sim.player.cooldowns[wmSkill.id]).toBeGreaterThan(0);

    // 3. DungeonRunEngine: profile has ZERO colorless cubes -> STILL casts!
    const prof = makeProfile('weapon_master');
    prof.materials.colorlessCubes = 0;
    const eng = makeDungeonEngine(coreData, prof, 36);
    eng.registerCastModifiersV36([modRefund]);
    const okEng = eng.tryStartSkill(wmSkill, false);
    expect(okEng).toBe(true);
    expect(prof.materials.colorlessCubes).toBe(0);

    // 4. baseFormSpec === null skill gains convertToDetachedField via modifier -> spawns detached unified field!
    const plainBase = coreData.classPacks.weapon_master.skills.find((s) => s.slotKey === 'A')!;
    const noFormSkill = makeSyntheticV36Skill(plainBase, {
      id: 'wm_plain_no_form_v36',
      slotKey: 'A',
      cubeCost: 0,
      cooldownSec: 4,
      formSpec: undefined,
    });
    const noFormSnap = JSON.stringify(noFormSkill);
    const detachMod: SkillCastModifierHookV36 = {
      id: 'cp_convert_detached',
      layer: 'cp_talisman',
      targetSkillIds: [noFormSkill.id],
      convertToDetachedField: {
        kind: 'hazard_zone',
        shape: 'circle',
        dedupeKey: 'wm_detached_cp_field',
        maxInstancesSameKind: 1,
        radiusPx: 140,
        durationTicks: 120,
        pulsePeriodTicks: 20,
        damageMode: 'physical_percent',
        perPulsePercent: 520,
        perPulsePoise: 8,
        element: null,
        clearOnRoomExit: true,
        vfxType: 'sword_slash',
      },
    };
    const simDetach = makeDojoSim(withExtensions('weapon_master', [noFormSkill]), 'weapon_master', 36);
    simDetach.registerCastModifiersV36([detachMod]);
    expect(simDetach.tryStartSkill(noFormSkill, false)).toBe(true);
    expect(simDetach.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'wm_detached_cp_field')).toBe(true);
    expect(JSON.stringify(noFormSkill)).toBe(noFormSnap);
  });

  it('handles multi-target GrabSequenceSpecV36 (dist_then_uid, grab_cannon_side_hit, drop_dead_keep_others, ascending uid idempotent release)', () => {
    const baseGrab = coreData.classPacks.grappler.skills.find((s) => s.isGrab) ?? coreData.classPacks.grappler.skills[2]!;
    const multiGrabSpec: SkillFormSpecV36 = {
      delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacyGrab: true },
      grabSeq: {
        checkTicks: [1, 6],
        warpRangePx: 220,
        holdDurationTicks: 18,
        onGrabInvulnTicks: 22,
        targetPath: [
          { tick: 0, relX: 54, relY: 0, relZ: 12, angleDeg: 0 },
          { tick: 9, relX: 48, relY: 0, relZ: 70, angleDeg: -90 },
          { tick: 18, relX: 78, relY: 0, relZ: 0, angleDeg: -180 },
        ],
        releaseHit: makeHit(1400, 160, [0, 2]),
        grabCannonFallback: makeHit(1050, 160, [0, 2]),
        grabCannonPoiseMult: 1.8,
        shockwaveRadiusPx: 140,
        breaksFreezeOnGrab: false,
        maxGrabTargets: 4,
        multiTargetOrder: 'dist_then_uid',
        ungrabbablePolicy: 'grab_cannon_side_hit',
        onTargetDeathPolicy: 'drop_dead_keep_others',
      },
    };
    const multiGrabSkill = makeSyntheticV36Skill(baseGrab, {
      id: 'grappler_multi_cyclone_v36',
      slotKey: 'A',
      isGrab: true,
      cubeCost: 0,
      cooldownSec: 4,
      formSpec: multiGrabSpec,
    });
    const extData = withExtensions('grappler', [multiGrabSkill]);
    const layout = emptyLayout();
    layout.pageA.A = multiGrabSkill.id;
    const prof = makeProfile('grappler');
    prof.hotbarPages = { grappler: { 0: layout } };

    const eng = makeDungeonEngine(extData, prof, 36, undefined, true);
    // Construct 5 enemies: 4 normal grabbable at varied X + 1 anchored boss!
    const tpl = eng.enemies[0]!;
    eng.enemies.length = 0;
    const makeEnemy = (uid: number, dx: number, anchored: boolean) => ({
      ...structuredClone(tpl),
      uid,
      x: eng.player.x + dx,
      y: eng.player.y,
      z: 0,
      hp: 400_000,
      maxHp: 400_000,
      state: 'idle' as const,
      invulnTicks: 0,
      aiCooldownTicks: 99999,
      def: { ...tpl.def, anchored, tier: anchored ? ('boss' as const) : ('normal' as const), moveSpeedX: 0, moveSpeedY: 0 },
    });
    eng.enemies.push(
      makeEnemy(10, 110, false),
      makeEnemy(20, 60, false),
      makeEnemy(30, 85, true), // anchored -> must take grab_cannon_side_hit!
      makeEnemy(40, 60, false), // same dist as uid 20 -> uid 20 ordered before uid 40!
      makeEnemy(50, 130, false),
    );
    eng.player.facing = 1;

    // Trigger grab
    const evs1: CombatEvent[] = [];
    evs1.push(...eng.step(stepInput('A')));
    evs1.push(...eng.step(EMPTY));
    evs1.push(...eng.step(EMPTY));

    // Anchored uid 30 took grab_cannon_side_hit while all 4 grabbable targets entered 'grabbed'
    expect(evs1.some((e) => e.type === 'grab_cannon' && e.targetUid === 30)).toBe(true);
    expect(eng.enemies.find((e) => e.uid === 30)!.hp).toBeLessThan(400_000);
    const grabConfirms = evs1.filter((e) => e.type === 'grab_confirm').map((e) => e.targetUid);
    // dist_then_uid order: (60, 20), (60, 40), (110, 10), (130, 50)
    expect(grabConfirms).toEqual([20, 40, 10, 50]);

    // Kill uid 20 mid-hold -> drop_dead_keep_others drops uid 20 (never resurrected!) while 40, 10, 50 finish slam!
    const e20 = eng.enemies.find((e) => e.uid === 20)!;
    e20.hp = 0;
    const hp40BeforeSlam = eng.enemies.find((e) => e.uid === 40)!.hp;
    for (let t = 0; t < 26; t++) eng.step(EMPTY);
    expect(e20.hp).toBe(0);
    expect(eng.enemies.find((e) => e.uid === 40)!.hp).toBeLessThan(hp40BeforeSlam);
    expect(eng.enemies.find((e) => e.uid === 10)!.state).not.toBe('grabbed');
    expect(eng.enemies.find((e) => e.uid === 50)!.state).not.toBe('grabbed');

    // Test idempotent release on interruption mid-hold
    stepUntilIdle(eng);
    for (let t = 0; t < 12; t++) eng.step(EMPTY); // Drain any residual slam hitstop ticks
    eng.player.cooldowns = {};
    eng.player.mp = eng.player.maxMp;
    eng.enemies.length = 0;
    eng.enemies.push(makeEnemy(102, 70, false), makeEnemy(101, 70, false));
    eng.step(stepInput('A'));
    eng.step(EMPTY);
    eng.step(EMPTY);
    expect(eng.enemies.every((e) => e.state === 'grabbed')).toBe(true);
    const primAdapter = (eng as unknown as { buildSkillPrimitiveAdapter: () => Parameters<typeof eng.skillPrimitives.releaseGrab>[0] }).buildSkillPrimitiveAdapter();
    eng.skillPrimitives.releaseGrab(primAdapter, 'interrupted');
    eng.skillPrimitives.releaseGrab(primAdapter, 'interrupted'); // strictly idempotent!
    for (const e of eng.enemies) {
      expect(e.state).toBe('hitstun');
      expect(e.hitstunTicks).toBeGreaterThanOrEqual(4);
      expect(e.grabAnchor).toBeNull();
    }
  });

  it('preserves EntityParamSnapshotV36 damage/element/areaScale fidelity across >33 casts and room transition', () => {
    const prof = makeProfile('summoner');
    const eng = makeDungeonEngine(coreData, prof, 36);
    // Summon Hoder (2400t, persistAcrossRooms: true)
    const sumS = eng.getAvailableSkills().find((s) => s.id === 'summoner_s')!;
    expect(eng.tryStartSkill(sumS, false)).toBe(true);
    stepUntilIdle(eng);

    // Evict original castId from 32-entry primitiveCastSkills LRU by executing 35 other casts!
    const whip = eng.getAvailableSkills().find((s) => s.id === 'summoner_a')!;
    for (let i = 0; i < 36; i++) {
      eng.player.cooldowns[whip.id] = 0;
      eng.player.mp = eng.player.maxMp;
      eng.tryStartSkill(whip, false);
      eng.player.state = 'idle';
      eng.player.activeSkill = null;
      eng.skillPrimitives.endActiveCast();
    }

    // Cross into room 1_0 (also clears primitiveCastSkills map completely!)
    eng.enterRoom('1_0', 'west', false);
    expect(eng.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'summoner_hoder')).toBe(true);
    const foe = eng.enemies[0]!;
    foe.hp = 5_000_000;
    foe.maxHp = 5_000_000;
    foe.x = eng.player.x + 60;
    foe.y = eng.player.y;
    const hpBefore = foe.hp;
    for (let t = 0; t < 80; t++) eng.step(EMPTY);
    expect(foe.hp).toBeLessThan(hpBefore);
  });
});

// ============================================================================
// Group 2 (WS-0 #2/#3): Retire legacyRunners & Single-Track Mechanic / Summoner
// ============================================================================

describe('V36 WS-2 Group 2 (WS-0 #2/#3): Single-Track Mechanic & Summoner with legacyRunners === 0', () => {
  it('Mechanic RX-78 enforces mutually exclusive single blast (contact <=48px / timeout / manual), HS-1 assistant & OV03 split with legacyRunners === 0', () => {
    // 1. Contact explosion <= 48px -> 1 blast & immediate destroy
    const simContact = makeDojoSim(coreData, 'mechanic', 36);
    simContact.enemy.x = simContact.player.x + 115;
    simContact.step(stepInput('A'));
    let bursts = 0;
    for (let t = 0; t < 90; t++) {
      bursts += simContact.step(EMPTY).filter((e) => e.type === 'runner_burst').length;
    }
    expect(bursts).toBe(1);
    expect(simContact.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);
    expect(simContact.getLegacyRunnersCountV36()).toBe(0);

    // 2. Manual detonate (mechanic_d) -> 1 blast & immediate destroy, zero second timeout blast
    const simManual = makeDojoSim(coreData, 'mechanic', 36);
    simManual.enemy.x = simManual.player.x + 260; // Beyond 48px contact distance until manual detonate
    simManual.step(stepInput('A'));
    stepUntilIdle(simManual, 25);
    expect(simManual.runners.every((r) => r.projectedFromUnifiedField === true)).toBe(true);
    expect(simManual.getLegacyRunnersCountV36()).toBe(0);
    let manualBursts = 0;
    manualBursts += simManual.step(stepInput('D')).filter((e) => e.type === 'runner_burst').length;
    for (let t = 0; t < 320; t++) {
      manualBursts += simManual.step(EMPTY).filter((e) => e.type === 'runner_burst').length;
    }
    expect(manualBursts).toBe(1);
    expect(simManual.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);

    // 3. Timeout explosion (enemy unreachable) -> 1 blast at 300t & destroy
    const simTimeout = makeDojoSim(coreData, 'mechanic', 36);
    simTimeout.enemy.invulnTicks = 9999;
    simTimeout.step(stepInput('A'));
    let timeoutBursts = 0;
    for (let t = 0; t < 320; t++) {
      timeoutBursts += simTimeout.step(EMPTY).filter((e) => e.type === 'runner_burst').length;
    }
    expect(timeoutBursts).toBe(1);
    expect(simTimeout.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);

    // 4. Mechanic Improvement (buff_mechanic) accelerates RX-78 speed by x1.40
    const measureReachTick = (withBuff: boolean) => {
      const sim = makeDojoSim(coreData, 'mechanic', 36);
      sim.enemy.x = sim.player.x + 310;
      if (withBuff) {
        sim.player.buffs.push({
          id: 'buff_mechanic',
          name: '机械超频',
          remainingTicks: 600,
          strBonus: 0,
          attackSpeedPct: 0,
          moveSpeedPct: 0,
          skillAttackPct: 0,
          physCritPct: 0,
          bleedingTargetBonusPct: 0,
        });
      }
      sim.step(stepInput('A'));
      for (let t = 1; t <= 120; t++) {
        if (sim.step(EMPTY).some((e) => e.type === 'runner_burst')) return t;
      }
      return 999;
    };
    expect(measureReachTick(true)).toBeLessThan(measureReachTick(false));

    // 5. HS-1 Assistant deploy routes through spawnUnifiedField -> legacyRunners === 0!
    const simAssist = makeDojoSim(coreData, 'mechanic', 36);
    simAssist.enemy.x = simAssist.player.x + 280; // Keep enemy beyond instant 48px contact radius
    simAssist.player.buffs.push({
      id: 'buff_mechanic',
      name: '机械超频',
      remainingTicks: 600,
      strBonus: 0,
      attackSpeedPct: 0,
      moveSpeedPct: 0,
      skillAttackPct: 0,
      physCritPct: 0,
      bleedingTargetBonusPct: 0,
    });
    simAssist.step(stepInput('Q')); // Cast another skill and step into its >=45% recovery window
    for (let t = 0; t < 40; t++) {
      if (
        simAssist.player.state === 'skill' &&
        simAssist.player.skillTick >= Math.ceil(simAssist.player.skillEffectiveTotalTicks * 0.5)
      ) {
        break;
      }
      simAssist.step(EMPTY);
    }
    expect(simAssist.player.state).toBe('skill');
    simAssist.step(stepInput('A')); // Assistant deploys RX-78 during recovery without interrupting!
    expect(simAssist.professionActions.state.lastTriggeredAction).toBe('mechanic_assistant_A');
    expect(simAssist.getLegacyRunnersCountV36()).toBe(0);
    expect(simAssist.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'mechanic_rx78')).toBe(true);

    // 6. OV03 splitSpawnCount=2 modifier spawns 2 RX-78 conserving single budget (50% + 50%)
    const simSplit = makeDojoSim(coreData, 'mechanic', 36);
    simSplit.enemy.x = simSplit.player.x + 360;
    simSplit.registerCastModifiersV36([
      { id: 'test_ov03', layer: 'chronicle_morph', targetSkillIds: ['mechanic_a'], formPatch: { field: { splitSpawnCount: 2 } } },
    ]);
    simSplit.step(stepInput('A'));
    const rxList = simSplit.skillPrimitives.getActiveFieldsDebugV36().filter((f) => f.dedupeKey === 'mechanic_rx78');
    expect(rxList).toHaveLength(2);
    expect(simSplit.getLegacyRunnersCountV36()).toBe(0);
  });

  it('Mechanic EZ-8 enforces 70t (improved 56t) silent 1.65x countdown blast and fly_to_cursor aimed detonation', () => {
    const runEz8 = (improved: boolean) => {
      const sim = makeDojoSim(coreData, 'mechanic', 36);
      sim.enemy.x = sim.player.x + 80;
      if (improved) {
        sim.player.buffs.push({
          id: 'buff_mechanic',
          name: '机械超频',
          remainingTicks: 600,
          strBonus: 0,
          attackSpeedPct: 0,
          moveSpeedPct: 0,
          skillAttackPct: 0,
          physCritPct: 0,
          bleedingTargetBonusPct: 0,
        });
      }
      sim.step(stepInput('S'));
      let burstTick = -1;
      let totalBursts = 0;
      for (let t = 1; t <= 100; t++) {
        const evs = sim.step(EMPTY);
        const b = evs.filter((e) => e.type === 'runner_burst');
        if (b.length > 0) {
          if (burstTick < 0) burstTick = sim.tick;
          totalBursts += b.length;
        }
      }
      return { burstTick, totalBursts, dmg: sim.dpsMetrics.totalDamage, legacyLen: sim.getLegacyRunnersCountV36() };
    };

    const base = runEz8(false);
    const imp = runEz8(true);
    expect(base.burstTick).toBe(70);
    expect(base.totalBursts).toBe(1);
    expect(base.dmg).toBeGreaterThan(0);
    expect(base.legacyLen).toBe(0);
    expect(imp.burstTick).toBe(56);
    expect(imp.totalBursts).toBe(1);

    // fly_to_cursor aimed detonation: glides to cursor then explodes ONCE (zero double blast!)
    const simFly = makeDojoSim(coreData, 'mechanic', 36);
    simFly.enemy.x = simFly.player.x + 260;
    simFly.step(stepInput('S'));
    simFly.step(EMPTY);
    const adapter = (simFly as unknown as { buildSkillPrimitiveAdapter: () => Parameters<typeof simFly.skillPrimitives.detonateUnifiedFields>[0] }).buildSkillPrimitiveAdapter();
    simFly.skillPrimitives.detonateUnifiedFields(adapter, 'mechanic_d', 'D', 1.0, {
      targetPoint: { x: simFly.enemy.x, y: simFly.enemy.y },
    });
    let flyBursts = 0;
    for (let t = 0; t < 100; t++) {
      flyBursts += simFly.step(EMPTY).filter((e) => e.type === 'runner_burst').length;
    }
    expect(flyBursts).toBe(1);
    expect(simFly.dpsMetrics.totalDamage).toBeGreaterThan(0);
    expect(simFly.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);
  });

  it('Mechanic G-1 (24t) / G-2 (30t + 0.12 DR) / G-3 (12t!) tri-form morph works single-track via SecondaryTriggerSpec', () => {
    const sim = makeDojoSim(coreData, 'mechanic', 36);
    sim.enemy.x = sim.player.x + 120;

    // 1. Cast mechanic_f -> G-1 (24t period)
    sim.step(stepInput('F'));
    expect(sim.getLegacyRunnersCountV36()).toBe(0);
    expect(sim.runners[0]?.projectedFromUnifiedField).toBe(true);
    expect(sim.runners[0]?.droneForm).toBe(1);

    const g1HitTicks: number[] = [];
    for (let t = 0; t < 75; t++) {
      const evs = sim.step(EMPTY);
      if (evs.some((e) => e.type === 'hit' && e.skillId === 'mechanic_f')) g1HitTicks.push(sim.tick);
    }
    expect(g1HitTicks.length).toBeGreaterThanOrEqual(2);
    expect(g1HitTicks[1]! - g1HitTicks[0]!).toBe(24);

    // 2. Press F again (even while mechanic_f is on CD!) -> G-2 (30t period + 0.12 DR + 90t extension)
    const remBeforeMorph = sim.skillPrimitives.getActiveFieldsDebugV36()[0]!.remainingTicks;
    sim.step(stepInput('F'));
    const g2Field = sim.skillPrimitives.getActiveFieldsDebugV36()[0]!;
    expect(g2Field.droneForm).toBe(2);
    expect(g2Field.remainingTicks).toBeGreaterThan(remBeforeMorph);
    expect(sim.skillPrimitives.collectActiveAuraMods(sim.player.x, sim.player.y, sim.enemy.x, sim.enemy.y).drRatio).toBeCloseTo(0.12, 4);

    const g2HitTicks: number[] = [];
    for (let t = 0; t < 80; t++) {
      const evs = sim.step(EMPTY);
      if (evs.some((e) => e.type === 'hit' && e.skillId === 'mechanic_f')) g2HitTicks.push(sim.tick);
    }
    expect(g2HitTicks.length).toBeGreaterThanOrEqual(2);
    expect(g2HitTicks[1]! - g2HitTicks[0]!).toBe(30);

    // 3. Press F again -> G-3 (strictly 12t period, abolishing legacy 14t!)
    sim.step(stepInput('F'));
    expect(sim.skillPrimitives.getActiveFieldsDebugV36()[0]!.droneForm).toBe(3);
    expect(sim.runners[0]?.droneForm).toBe(3);
    const g3HitTicks: number[] = [];
    for (let t = 0; t < 50; t++) {
      const evs = sim.step(EMPTY);
      if (evs.some((e) => e.type === 'hit' && e.skillId === 'mechanic_f')) g3HitTicks.push(sim.tick);
    }
    expect(g3HitTicks.length).toBeGreaterThanOrEqual(3);
    expect(g3HitTicks[2]! - g3HitTicks[1]!).toBe(12);
    expect(sim.getLegacyRunnersCountV36()).toBe(0);
  });

  it('Summoner single-track enforces 2400t duration, short-press frenzy (360t/x0.68/x1.30), 7t vs 8t hold, atomic zero-partial-deduction Ring of Domination, and whip/focus/hold-fire/sacrifice', () => {
    // 1. 2400t duration + short-press G frenzy (7t hold does NOT trigger Ring!)
    const sim = makeDojoSim(coreData, 'summoner', 36);
    sim.step(stepInput('S'));
    stepUntilIdle(sim);
    const hoder0 = sim.skillPrimitives.getActiveFieldsDebugV36().find((f) => f.dedupeKey === 'summoner_hoder')!;
    expect(hoder0.remainingTicks).toBeGreaterThan(2300);
    expect(sim.getLegacyRunnersCountV36()).toBe(0);
    expect(sim.runners[0]?.projectedFromUnifiedField).toBe(true);

    // Hold G for 7t then release -> Frenzy applied (360t), NO summonRingPair!
    for (let t = 0; t < 7; t++) sim.step(stepInput('G'));
    sim.step(EMPTY);
    const hoderFrenzy = sim.skillPrimitives.getActiveFieldsDebugV36().find((f) => f.dedupeKey === 'summoner_hoder')!;
    expect(hoderFrenzy.frenzyRemainingTicks).toBeGreaterThan(340);
    expect(sim.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'summoner_ador')).toBe(false);

    // 2. Hold G for 8t then release -> Ring of Domination spawns S + D via single-track UnifiedField!
    const simRing = makeDojoSim(coreData, 'summoner', 36);
    for (let t = 0; t < 8; t++) simRing.step(stepInput('G'));
    simRing.step(EMPTY);
    const fieldsRing = simRing.skillPrimitives.getActiveFieldsDebugV36();
    expect(fieldsRing.some((f) => f.dedupeKey === 'summoner_hoder')).toBe(true);
    expect(fieldsRing.some((f) => f.dedupeKey === 'summoner_ador')).toBe(true);
    expect(simRing.getLegacyRunnersCountV36()).toBe(0);

    // 3. Atomic pre-check failure: if summoner_d is on cooldown or MP insufficient -> 0 partial MP/CD deduction & 0 half-summons!
    const simAtomic = makeDojoSim(coreData, 'summoner', 36);
    simAtomic.player.cooldowns['summoner_d'] = 300;
    const mpBefore = simAtomic.player.mp;
    const cubesBefore = simAtomic.player.colorlessCubes;
    const cbs = (simAtomic as unknown as { buildProfessionCallbacksV27: () => { summonRingPair: (pair: [string, string]) => boolean } }).buildProfessionCallbacksV27();
    expect(cbs.summonRingPair(['summoner_s', 'summoner_d'])).toBe(false);
    expect(simAtomic.player.mp).toBe(mpBefore);
    expect(simAtomic.player.colorlessCubes).toBe(cubesBefore);
    expect(simAtomic.player.cooldowns['summoner_s'] ?? 0).toBe(0);
    expect(simAtomic.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);

    // Also verify MP shortfall atomic rejection (enough for G+S, short for D)
    simAtomic.player.cooldowns = {};
    const s1Cost = simAtomic.classPack.skills.find((s) => s.id === 'summoner_s')!.mpCostBase;
    const gCost = simAtomic.classPack.skills.find((s) => s.id === 'summoner_g')!.mpCostBase;
    simAtomic.player.mp = gCost + s1Cost + 1; // Not enough for g + s1 + s2!
    const mpSnap = simAtomic.player.mp;
    expect(cbs.summonRingPair(['summoner_s', 'summoner_d'])).toBe(false);
    expect(simAtomic.player.mp).toBe(mpSnap);
    expect(simAtomic.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);

    // 4. Whip (summoner_a), Hold-Fire, Focus Target & Spirit Sacrifice
    stepUntilIdle(simRing);
    simRing.step(stepInput('A'));
    expect(simRing.skillPrimitives.getActiveFieldsDebugV36()[0]!.whipBuffTicks).toBeGreaterThan(280);
    stepUntilIdle(simRing); // Finish player's own whip animation before testing summon Hold-Fire!
    simRing.skillPrimitives.setSummonsHoldFire(true);
    const dmgBeforeHold = simRing.dpsMetrics.totalDamage;
    for (let t = 0; t < 80; t++) simRing.step(EMPTY);
    expect(simRing.dpsMetrics.totalDamage).toBe(dmgBeforeHold);
    simRing.skillPrimitives.setSummonsHoldFire(false);
    // Let summons advance back into blast range after regrouping during hold-fire
    for (let t = 0; t < 45; t++) simRing.step(EMPTY);
    const adapter = (simRing as unknown as { buildSkillPrimitiveAdapter: () => Parameters<typeof simRing.skillPrimitives.executeSpiritSacrifice>[0] }).buildSkillPrimitiveAdapter();
    const sac = simRing.skillPrimitives.executeSpiritSacrifice(adapter);
    expect(sac.sacrificedCount).toBe(2);
    expect(sac.totalDamage).toBeGreaterThan(0);
    expect(simRing.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);
  });
});

// ============================================================================
// Group 3 (P1-4 & WS-0 #14): Six Paths Replay, 4->5 Clone Overflow & isShadowReplay
// ============================================================================

describe('V36 WS-2 Group 3 (P1-4 & WS-0 #14): Six Paths Full Replay, 4->5 Overflow & isShadowReplay Propagation', () => {
  it('enforces Six Paths allowlist, chargeTierIndex hash distinction, 4t stagger, 0.65 vs 0.75 (2A), and single-tick 4-step mutual exclusion', () => {
    // 1. Same recorded skill with different charge tiers produces distinct V36 state hash
    const baseD = coreData.classPacks.kunoichi.skills.find((s) => s.id === 'kun_d')!;
    const chargedFire = makeSyntheticV36Skill(baseD, {
      id: 'kun_flying_swallow',
      slotKey: 'D',
      cooldownSec: 1,
      cubeCost: 0,
      formSpec: {
        delegation: { tier: 'P2', replacesLegacyCharge: true },
        charge: {
          holdAtRawTick: 2,
          maxTicks: 16,
          autoReleaseOnMax: false,
          moveSpeedMult: 0,
          chargeVfxType: 'asura_wave_charge',
          applyTierToStaticHits: true,
          tiers: [
            { minTicks: 0, tierId: 't0', damageMult: 1.0, scaleX: 1.0, scaleY: 1.0 },
            { minTicks: 10, tierId: 't1', damageMult: 1.35, scaleX: 1.15, scaleY: 1.15 },
          ],
        },
      },
    });
    const extData = withExtensions('kunoichi', [chargedFire]);
    const layout = emptyLayout();
    layout.pageA.H = 'kun_h';
    layout.pageA.D = 'kun_flying_swallow';
    layout.pageA.W = 'kun_w';

    const recordWithHold = (holdTicks: number) => {
      const sim = makeDojoSim(extData, 'kunoichi', 36, 883601);
      sim.setHotbarLayout(layout);
      sim.step(stepInput('H'));
      stepUntilIdle(sim);
      for (let t = 0; t < holdTicks; t++) sim.step(stepInput('D'));
      for (let t = 0; t < 40; t++) sim.step(EMPTY);
      return sim.computeStateHash();
    };
    expect(recordWithHold(1)).not.toBe(recordWithHold(14));

    // 2. Manual H burst staggers recorded skills by strictly 4t & compares 0.65 vs 2A 0.75 damage
    const runBurst = (has2A: boolean) => {
      const sim = makeDojoSim(coreData, 'kunoichi', 36, 883602);
      sim.v36KunoichiSecondAwakening = has2A;
      sim.step(stepInput('H'));
      stepUntilIdle(sim);
      // Non-allowlisted kun_g / kun_r ignored; allowlisted kun_a, kun_s, kun_d recorded
      sim.step(stepInput('G'));
      stepUntilIdle(sim);
      sim.step(stepInput('A'));
      stepUntilIdle(sim);
      sim.step(stepInput('S'));
      stepUntilIdle(sim);
      sim.step(stepInput('D'));
      stepUntilIdle(sim);
      expect(sim.skillPrimitives.getRecordedShadowSkillIds()).toEqual(['kun_a', 'kun_s', 'kun_d']);

      const hpBeforeBurst = sim.enemy.hp;
      const replayCastTicks: number[] = [];
      const replayHitEvents: CombatEvent[] = [];
      // Manual H burst (Step 3 secondary trigger, even while kun_h is on CD!)
      for (let t = 0; t < 60; t++) {
        const evs = sim.step(t === 0 ? stepInput('H') : EMPTY);
        for (const e of evs) {
          if (e.type === 'skill_cast' && e.isShadowReplay) replayCastTicks.push(e.tick);
          if ((e.type === 'hit' || e.type === 'counter') && e.isShadowReplay) replayHitEvents.push(e);
        }
      }
      return {
        replayCastTicks,
        replayHitCount: replayHitEvents.length,
        burstDmg: hpBeforeBurst - sim.enemy.hp,
      };
    };

    const baseBurst = runBurst(false);
    const awakeBurst = runBurst(true);
    expect(baseBurst.replayCastTicks).toHaveLength(3);
    expect(baseBurst.replayCastTicks[1]! - baseBurst.replayCastTicks[0]!).toBe(4);
    expect(baseBurst.replayCastTicks[2]! - baseBurst.replayCastTicks[1]!).toBe(4);
    expect(baseBurst.replayHitCount).toBeGreaterThan(0);
    // 2A passive boosts 0.65 -> 0.75 (~1.1538x)
    expect(awakeBurst.burstDmg).toBeGreaterThan(baseBurst.burstDmg * 1.1);

    // 3. 6-skill auto burst (Step ②) & 480t timeout (Step ④) mutually exclusive (never double-burst!)
    const simSix = makeDojoSim(coreData, 'kunoichi', 36, 883603);
    simSix.step(stepInput('H'));
    stepUntilIdle(simSix);
    const sixSlots = ['A', 'S', 'D', 'F', 'Q', 'W'];
    let autoReplayCasts = 0;
    for (const sk of sixSlots) {
      for (const e of simSix.step(stepInput(sk))) {
        if (e.type === 'skill_cast' && e.isShadowReplay) autoReplayCasts += 1;
      }
      for (const e of stepUntilIdle(simSix)) {
        if (e.type === 'skill_cast' && e.isShadowReplay) autoReplayCasts += 1;
      }
    }
    for (let t = 0; t < 60; t++) {
      for (const e of simSix.step(EMPTY)) {
        if (e.type === 'skill_cast' && e.isShadowReplay) autoReplayCasts += 1;
      }
    }
    expect(autoReplayCasts).toBe(6); // Strictly 6, never 12!

    const simTimeout = makeDojoSim(coreData, 'kunoichi', 36, 883604);
    simTimeout.step(stepInput('H'));
    stepUntilIdle(simTimeout);
    simTimeout.step(stepInput('A'));
    stepUntilIdle(simTimeout);
    let timeoutReplays = 0;
    for (let t = 0; t < 520; t++) {
      for (const e of simTimeout.step(EMPTY)) {
        if (e.type === 'skill_cast' && e.isShadowReplay) timeoutReplays += 1;
      }
    }
    expect(timeoutReplays).toBe(1);
  });

  it('enforces 4->5 shadow_clone_finish overflow settlement (oldest force-settles remaining budget immediately; active clones <= 4)', () => {
    const sim = makeDojoSim(coreData, 'kunoichi', 36, 883610);
    const adapter = (sim as unknown as { buildSkillPrimitiveAdapter: () => Parameters<typeof sim.skillPrimitives.spawnShadowCloneFinish>[0] }).buildSkillPrimitiveAdapter();
    const cloneSpec = {
      shape: 'circle' as const,
      dedupeKey: 'kun_clone_finish',
      maxInstancesSameKind: 8,
      radiusPx: 180,
      durationTicks: 100,
      pulsePeriodTicks: 25,
      damageMode: 'magical_percent' as const,
      perPulsePercent: 300,
      perPulsePoise: 5,
      element: 'fire' as const,
      clearOnRoomExit: true,
      vfxType: 'fire_ninjutsu',
    };

    for (let i = 0; i < 4; i++) {
      sim.skillPrimitives.spawnShadowCloneFinish(adapter, 'kun_a', 'A', cloneSpec, { maxPulsesBudget: 4 });
    }
    expect(sim.skillPrimitives.getActiveFieldsDebugV36().filter((f) => f.kind === 'shadow_clone_finish')).toHaveLength(4);
    const oldestId = sim.skillPrimitives.getActiveFieldsDebugV36()[0]!.id;

    // Trigger 5th clone -> oldest immediately force-settles remaining 4 pulses (1200%) with isShadowReplay: true & is destroyed!
    const hpBeforeOverflow = sim.enemy.hp;
    sim.skillPrimitives.spawnShadowCloneFinish(adapter, 'kun_s', 'S', cloneSpec, { maxPulsesBudget: 4 });
    const clonesAfter = sim.skillPrimitives.getActiveFieldsDebugV36().filter((f) => f.kind === 'shadow_clone_finish');
    expect(clonesAfter).toHaveLength(4);
    expect(clonesAfter.some((c) => c.id === oldestId)).toBe(false);
    expect(sim.enemy.hp).toBeLessThan(hpBeforeOverflow);
  });

  it('distinguishes replay key-secondary prohibition vs allowAutoTimedFinishInReplay (Fuma Shuriken) and conserves fire field pulses under x0.75 lifetime', () => {
    const baseD = coreData.classPacks.kunoichi.skills.find((s) => s.id === 'kun_d')!;
    const fumaSkill = makeSyntheticV36Skill(baseD, {
      id: 'kun_fuma_shuriken',
      slotKey: 'D',
      cooldownSec: 2,
      cubeCost: 0,
      formSpec: {
        delegation: { tier: 'P2', replacesStaticHits: true },
        projectile: {
          shape: 'orb',
          spawnOffsetX: 28,
          spawnZ: 24,
          spawnAtRawTick: 3,
          speedX: 460,
          accelX: 0,
          minSpeedX: 460,
          maxDistancePx: 320,
          lifeTicks: 30,
          halfW: 48,
          halfY: 56,
          height: 96,
          pierce: true,
          perTargetHitIntervalTicks: 8,
          maxHitsPerTarget: 1,
          pushVx: 0,
          pullStrength: 0,
          reflectable: false,
          damageMode: 'magical_percent',
          perHitPercent: 1800,
          perHitFixed: 0,
          perHitPoise: 12,
          hitstopMult: 0.4,
          hitstunTicks: 14,
          launch: { x: 0, y: 0, z: 0 },
          element: 'fire',
          statusInflict: null,
          vfxType: 'fire_ninjutsu',
        },
        secondaryTrigger: {
          id: 'fuma_auto_split',
          triggerKey: 'same_slot',
          windowTicks: [2, 16],
          autoTriggerOnExpire: true,
          allowDuringOtherAction: true,
          allowAutoTimedFinishInReplay: true,
          maxTriggers: 1,
          bindEntityKind: 'projectile',
          effect: 'cast_followup_skill',
          detonateRadiusPx: 180,
          followupHit: {
            ...makeHit(2400, 180, [0, 1]),
            damageMode: 'magical_percent',
          },
        },
      },
    });
    const fireFieldSkill = makeSyntheticV36Skill(baseD, {
      id: 'kun_orochi',
      slotKey: 'Q',
      cooldownSec: 2,
      cubeCost: 0,
      formSpec: {
        delegation: { tier: 'P2', replacesStaticHits: true },
        field: {
          kind: 'hazard_zone',
          shape: 'circle',
          dedupeKey: 'kun_orochi_fire_field',
          maxInstancesSameKind: 1,
          radiusPx: 160,
          durationTicks: 180,
          pulsePeriodTicks: 20,
          damageMode: 'magical_percent',
          perPulsePercent: 350,
          perPulsePoise: 5,
          element: 'fire',
          clearOnRoomExit: true,
          vfxType: 'fire_ninjutsu',
        },
        secondaryTrigger: {
          id: 'orochi_manual_ban_in_replay',
          triggerKey: 'same_slot',
          windowTicks: [2, 80],
          autoTriggerOnExpire: false,
          allowDuringOtherAction: true,
          allowAutoTimedFinishInReplay: false,
          maxTriggers: 1,
          bindEntityKind: 'field',
          effect: 'detonate_fields',
        },
      },
    });

    const extData = withExtensions('kunoichi', [fumaSkill, fireFieldSkill]);
    const layout = emptyLayout();
    layout.pageA.H = 'kun_h';
    layout.pageA.D = 'kun_fuma_shuriken';
    layout.pageA.Q = 'kun_orochi';

    const sim = makeDojoSim(extData, 'kunoichi', 36, 883620);
    sim.setHotbarLayout(layout);
    sim.step(stepInput('H'));
    stepUntilIdle(sim);
    sim.step(stepInput('D'));
    stepUntilIdle(sim);
    // Clear first cast's field & trigger before recording Q
    sim.step(stepInput('Q'));
    stepUntilIdle(sim);

    // Burst via H!
    sim.step(stepInput('H'));
    let replayAutoTriggerSeen = false;
    let replayManualTriggerSeen = false;
    let replayOrochiHits = 0;
    let replayFumaHits = 0;
    let sawCoexistingTwoOrochiFields = false;
    let replayFieldPulses = 0;

    for (let t = 0; t < 200; t++) {
      const evs = sim.step(EMPTY);
      const pending = sim.skillPrimitives.getPendingSecondaryTriggersV36();
      if (pending.some((p) => p.specId === 'fuma_auto_split' && p.replayAutoOnly)) {
        replayAutoTriggerSeen = true;
      }
      if (pending.some((p) => p.specId === 'orochi_manual_ban_in_replay' && p.replayAutoOnly)) {
        replayManualTriggerSeen = true;
      }
      const orochiFields = sim.skillPrimitives.getActiveFieldsDebugV36().filter((f) => f.dedupeKey === 'kun_orochi_fire_field');
      if (orochiFields.length >= 2) sawCoexistingTwoOrochiFields = true;
      const repOrochi = orochiFields.find((f) => f.isShadowReplay);
      if (repOrochi) replayFieldPulses = Math.max(replayFieldPulses, repOrochi.pulsesDelivered);

      for (const e of evs) {
        if ((e.type === 'hit' || e.type === 'counter') && e.isShadowReplay) {
          if (e.skillId === 'kun_fuma_shuriken') replayFumaHits += 1;
          if (e.skillId === 'kun_orochi') replayOrochiHits += 1;
        }
      }
    }

    // 1. Fuma auto timed split armed as replayAutoOnly and delivered both projectile + timed split hit!
    expect(replayAutoTriggerSeen).toBe(true);
    expect(replayManualTriggerSeen).toBe(false);
    expect(replayFumaHits).toBeGreaterThanOrEqual(2);
    // 2. Replayed fire field exempted +1 same-kind cap AND delivered all 9 conserved pulses under x0.75 lifetime!
    expect(sawCoexistingTwoOrochiFields).toBe(true);
    expect(replayOrochiHits).toBe(9);
  });

  it('WS-0 #14: propagates isShadowReplay === true end-to-end through stepFields & DungeonRunEngine resolvePrimitiveHit with recursion depth <= 1', () => {
    const baseD = coreData.classPacks.kunoichi.skills.find((s) => s.id === 'kun_d')!;
    const fireZoneSkill = makeSyntheticV36Skill(baseD, {
      id: 'kun_orochi',
      slotKey: 'Q',
      cooldownSec: 1,
      cubeCost: 0,
      formSpec: {
        delegation: { tier: 'P2', replacesStaticHits: true },
        field: {
          kind: 'hazard_zone',
          shape: 'circle',
          dedupeKey: 'kun_orochi_ws0_14',
          maxInstancesSameKind: 1,
          radiusPx: 180,
          durationTicks: 120,
          pulsePeriodTicks: 20,
          damageMode: 'magical_percent',
          perPulsePercent: 320,
          perPulsePoise: 5,
          element: 'fire',
          clearOnRoomExit: true,
          vfxType: 'fire_ninjutsu',
        },
      },
    });
    const extData = withExtensions('kunoichi', [fireZoneSkill]);
    const layout = emptyLayout();
    layout.pageA.H = 'kun_h';
    layout.pageA.Q = 'kun_orochi';

    const prof = makeProfile('kunoichi');
    prof.hotbarPages = { kunoichi: { 0: layout } };
    const eng = makeDungeonEngine(extData, prof, 36);

    // Record kun_orochi into Six Paths, burst via H, then immediately open a NEW kun_h recorder to verify
    // replayed field pulses & hits NEVER re-record or recurse!
    eng.step(stepInput('H'));
    stepUntilIdle(eng);
    eng.step(stepInput('Q'));
    stepUntilIdle(eng);
    eng.step(stepInput('H')); // Trigger burst!
    // Reset kun_h CD and open a fresh recorder right after burst starts
    eng.player.cooldowns['kun_h'] = 0;
    eng.step(stepInput('H'));

    let shadowFieldHitCount = 0;
    for (let t = 0; t < 120; t++) {
      const evs = eng.step(EMPTY);
      for (const e of evs) {
        if ((e.type === 'hit' || e.type === 'counter') && e.skillId === 'kun_orochi' && e.isShadowReplay === true) {
          shadowFieldHitCount += 1;
        }
      }
    }
    expect(shadowFieldHitCount).toBeGreaterThanOrEqual(4);
    // Recursion depth <= 1: the fresh Six Paths recorder MUST have recorded ZERO replayed casts!
    expect(eng.skillPrimitives.getRecordedShadowSkillIds()).toEqual([]);
  });
});

// ============================================================================
// Group 4 (P0-3 & Class 1/2/3): 300-Tick Continuous Door-Crossing vs JSON Cold Resume Parity & Multi-Hz Determinism
// ============================================================================

describe('V36 WS-2 Group 4 (P0-3 & Class 1/2/3): 300-Tick Continuous vs JSON Cold Resume Parity & Determinism', () => {
  function runDoorParityScenario(opts: {
    job: ClassId;
    seed: number;
    setupRoom1: (eng: DungeonRunEngine) => void;
    room2Script: (relTick: number, eng: DungeonRunEngine) => RawInputState;
    assertRoom2Behavior: (engA: DungeonRunEngine, eventsA: CombatEvent[]) => void;
  }) {
    const profA = makeProfile(opts.job);
    const engA = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: profA,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: opts.seed,
      weaponRules: 36,
    });
    engA.player.mp = engA.player.maxMp;
    opts.setupRoom1(engA);

    // Clear Room 1 deterministically and walk into East door into Room 1_0
    engA.enemies.length = 0;
    engA.step(EMPTY); // Triggers room clear
    expect(engA.clearedRoomCoords.has('0_0')).toBe(true);
    const door = engA.roomGeometry.doors.east;
    engA.player.x = door.x;
    engA.player.y = door.y;
    engA.player.state = 'idle';
    engA.player.activeSkill = null;
    // Advance until continuous door-crossing enters Room 1_0!
    for (let t = 0; t < 40 && engA.currentRoomCoord === '0_0'; t++) {
      engA.step({ ...EMPTY, right: true });
    }
    expect(engA.currentRoomCoord).toBe('1_0');

    // Fork at Room 1_0 entry: serialize full JSON snapshot + profile for Cold Resume Branch B!
    const snapJson = JSON.stringify(engA.buildRoomSnapshot());
    const profB = JSON.parse(JSON.stringify(profA)) as PlayerCampaignProfile;
    const snapB = JSON.parse(snapJson);
    const engB = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: profB,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: opts.seed,
      weaponRules: 36,
      resumeSnapshot: snapB,
    });

    // Entry tick (tick 0 in Room 2) bit-exact equality!
    if (engB.computeArenaStateHash() !== engA.computeArenaStateHash()) {
      const pa: number[] = [];
      const pb: number[] = [];
      engA.professionActions.appendHash(pa);
      engB.professionActions.appendHash(pb);
      const sa: number[] = [];
      const sb: number[] = [];
      engA.skillPrimitives.appendHash(sa);
      engB.skillPrimitives.appendHash(sb);
      const s36a: number[] = [];
      const s36b: number[] = [];
      engA.skillPrimitives.appendHashV36(s36a, engA.tick);
      engB.skillPrimitives.appendHashV36(s36b, engB.tick);
      throw new Error(
        `Entry tick hash mismatch! ` +
          `rng=${JSON.stringify(engA.rng.snapshot())}/${JSON.stringify(engB.rng.snapshot())} ` +
          `profDiff=${JSON.stringify(pa.map((v, i) => (v !== pb[i] ? [i, v, pb[i]] : null)).filter(Boolean))} ` +
          `primDiff=${JSON.stringify(sa.map((v, i) => (v !== sb[i] ? [i, v, sb[i]] : null)).filter(Boolean))} ` +
          `prim36Diff=${JSON.stringify(s36a.map((v, i) => (v !== s36b[i] ? [i, v, s36b[i]] : null)).filter(Boolean))} ` +
          `hp=${engA.player.hp}/${engB.player.hp} mp=${engA.player.mp}/${engB.player.mp} dmg=${engA.totalDamageDealt}/${engB.totalDamageDealt} ` +
          `buffsA=${JSON.stringify(engA.player.buffs)} buffsB=${JSON.stringify(engB.player.buffs)} ` +
          `cdA=${JSON.stringify(engA.player.cooldowns)} cdB=${JSON.stringify(engB.player.cooldowns)}`,
      );
    }
    expect(engB.computeArenaStateHash()).toBe(engA.computeArenaStateHash());
    expect(engB.skillPrimitives.getActiveFieldsDebugV36()).toEqual(engA.skillPrimitives.getActiveFieldsDebugV36());

    const eventsA: CombatEvent[] = [];
    const eventsB: CombatEvent[] = [];
    for (let rel = 1; rel <= 300; rel++) {
      const inpA = opts.room2Script(rel, engA);
      const inpB = structuredClone(inpA);
      const evA = engA.step(inpA);
      const evB = engB.step(inpB);
      eventsA.push(...evA);
      eventsB.push(...evB);
      const hashA = engA.computeArenaStateHash();
      const hashB = engB.computeArenaStateHash();
      if (hashA !== hashB) {
        throw new Error(
          `Continuous vs Cold-Resume hash diverged at Room-2 tick ${rel} (global tick ${engA.tick}): A=${hashA} B=${hashB}`,
        );
      }
      expect(evB).toEqual(evA);
    }

    opts.assertRoom2Behavior(engA, eventsA);
  }

  it('Scenario A (P0-3): Frenzied Summons (Hoder + Ador + Frenzy + Whip) 300-tick continuous vs JSON cold-resume 100% bit-exact', () => {
    runDoorParityScenario({
      job: 'summoner',
      seed: 20263691,
      setupRoom1: (eng) => {
        eng.step(stepInput('S'));
        stepUntilIdle(eng);
        eng.step(stepInput('D'));
        stepUntilIdle(eng);
        eng.step(stepInput('G')); // Short-press Frenzy (360t / x0.68 / x1.30)
        stepUntilIdle(eng);
        eng.step(stepInput('A')); // Whip buff (300t)
        stepUntilIdle(eng);
        expect(eng.skillPrimitives.getActiveFieldsDebugV36().length).toBe(2);
      },
      room2Script: (rel) => {
        if (rel >= 10 && rel <= 35) return { ...EMPTY, right: true };
        if (rel === 80) return stepInput('A');
        return EMPTY;
      },
      assertRoom2Behavior: (eng, evs) => {
        expect(eng.getLegacyRunnersCountV36()).toBe(0);
        expect(eng.skillPrimitives.getActiveFieldsDebugV36().length).toBe(2);
        expect(evs.some((e) => e.type === 'hit' || e.type === 'counter')).toBe(true);
      },
    });
  });

  it('Scenario B (P0-3): Mechanic G-Series Drone + armed SecondaryTriggerSpec (G-2 -> G-3 morph in Room 2) 300-tick bit-exact', () => {
    runDoorParityScenario({
      job: 'mechanic',
      seed: 20263692,
      setupRoom1: (eng) => {
        eng.step(stepInput('F')); // Deploy G-1 + arm mechanic_g_morph
        stepUntilIdle(eng);
        eng.step(stepInput('F')); // Morph G-1 -> G-2 + 90t extend
        stepUntilIdle(eng);
        expect(eng.skillPrimitives.getActiveFieldsDebugV36()[0]?.droneForm).toBe(2);
        expect(eng.skillPrimitives.getPendingSecondaryTriggersV36().some((t) => t.specId === 'mechanic_g_morph')).toBe(true);
      },
      room2Script: (rel) => {
        if (rel === 15) return stepInput('F'); // Morph G-2 -> G-3 (12t!) in Room 2 via restored SecondaryTrigger!
        if (rel >= 20 && rel <= 55) return { ...EMPTY, right: true };
        return EMPTY;
      },
      assertRoom2Behavior: (eng, evs) => {
        expect(eng.getLegacyRunnersCountV36()).toBe(0);
        expect(eng.professionActions.state.mechanicDroneForm).toBe(3);
        expect(evs.some((e) => e.type === 'hit' && e.skillId === 'mechanic_f')).toBe(true);
      },
    });
  });

  it('Scenario C (P0-3): Single-Source Transform Buff + Independent Sub-CD + Extended intBonus/magCritPct Buff + lifeFountainUsedInRun 300-tick bit-exact', () => {
    runDoorParityScenario({
      job: 'battle_mage',
      seed: 20263693,
      setupRoom1: (eng) => {
        // Activate Battle Mage 1A transformation (single-source form:battle_mage_r)
        eng.step(stepInput('R'));
        stepUntilIdle(eng);
        expect(eng.player.buffs.some((b) => b.id === 'form:battle_mage_r')).toBe(true);
        // Cast transformed slot A skill -> writes independent sub-skill CD into v36TransformCooldowns!
        eng.step(stepInput('A'));
        stepUntilIdle(eng);
        expect(Object.keys(eng.v36TransformCooldowns).length).toBeGreaterThan(0);
        // Add extended buff with intBonus, magCritPct, and statusTargetBonusPct + run-level lifeFountainUsedInRun
        eng.player.buffs.push({
          id: 'test_ext_magic_buff',
          name: '远古魔法书',
          remainingTicks: 900,
          strBonus: 0,
          intBonus: 240,
          attackSpeedPct: 0,
          moveSpeedPct: 0,
          skillAttackPct: 12,
          physCritPct: 0,
          magCritPct: 18,
          bleedingTargetBonusPct: 0,
          statusTargetBonusPct: { burn: 15, freeze: 10 },
        });
        eng.lifeFountainUsedInRun = 1;
        eng.roomHealUsedHp = 1200; // Must reset to 0 on room entry!
      },
      room2Script: (rel) => {
        if (rel >= 5 && rel <= 30) return { ...EMPTY, right: true };
        if (rel === 60) return stepInput('S');
        return EMPTY;
      },
      assertRoom2Behavior: (eng) => {
        expect(eng.roomHealUsedHp).toBe(0);
        expect(eng.lifeFountainUsedInRun).toBe(1);
        const ext = eng.player.buffs.find((b) => b.id === 'test_ext_magic_buff')!;
        expect(ext.intBonus).toBe(240);
        expect(ext.magCritPct).toBe(18);
        expect(ext.statusTargetBonusPct).toEqual({ burn: 15, freeze: 10 });
      },
    });
  });

  it('Class 1 & Legacy Guard: 30/60/120/144Hz determinism yields 0-bit hash variance under V36 and rules=35 snapshots stay strictly read-only', () => {
    const scripted: Array<{ tick: number; input: RawInputState }> = [
      { tick: 2, input: stepInput('F') },
      { tick: 15, input: stepInput('A') },
      { tick: 32, input: stepInput('F') }, // Morph G-1 -> G-2
      { tick: 50, input: stepInput('S') },
      { tick: 70, input: stepInput('F') }, // Morph G-2 -> G-3
    ];
    const runAtHz = (hz: 30 | 60 | 120 | 144) => {
      const sim = new CombatSimulation(coreData, 20263688, 36);
      sim.switchClass('mechanic');
      sim.aiAttackEnabled = false;
      const scriptMap = new Map(scripted.map((s) => [s.tick, s.input]));
      const frameDt = 1 / hz;
      let acc = 0;
      while (sim.tick < 150) {
        acc += frameDt;
        while (acc >= 1 / 60 - 1e-9 && sim.tick < 150) {
          const next = sim.tick + 1;
          sim.step(scriptMap.get(next) ?? EMPTY);
          acc -= 1 / 60;
        }
      }
      return sim.computeStateHash();
    };
    const h60 = runAtHz(60);
    expect(runAtHz(30)).toBe(h60);
    expect(runAtHz(120)).toBe(h60);
    expect(runAtHz(144)).toBe(h60);

    // Also verify exported runFixedStepReplayAtRefreshRate stays bit-exact at default rules=35
    const r60 = runFixedStepReplayAtRefreshRate(coreData, 20263689, [{ tick: 3, input: stepInput('A') }], 60, 60);
    const r144 = runFixedStepReplayAtRefreshRate(coreData, 20263689, [{ tick: 3, input: stepInput('A') }], 60, 144);
    expect(r144.finalHash).toBe(r60.finalHash);

    // Legacy rules=35 room snapshot strictly read-only (zero v36RuntimeCrossRoom & zero mutation)
    const prof35 = makeProfile('summoner');
    const eng35 = makeDungeonEngine(coreData, prof35, 35);
    const snap35 = eng35.buildRoomSnapshot();
    expect(snap35.weaponRules).toBe(35);
    expect(snap35.v36RuntimeCrossRoom).toBeUndefined();
    const eng35Resumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: prof35,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: snap35.seed,
      resumeSnapshot: snap35,
    });
    expect(eng35Resumed.weaponRules).toBe(35);
    expect(eng35Resumed.buildRoomSnapshot().v36RuntimeCrossRoom).toBeUndefined();
  });

  it('Verifier regressions: rules=34 Dojo RX-78 advanceDevices args, G-2 actual 12% DR on BOTH engines, summoner_r/t single-track, and edge guards', () => {
    // 1. rules=34 Dojo RX-78 regression (must NOT clamp walkXMax to weaponRules=34!)
    const sim34 = makeDojoSim(coreData, 'mechanic', 34);
    sim34.player.x = 260;
    sim34.enemy.x = 460;
    sim34.enemy.y = sim34.player.y;
    sim34.step(stepInput('A'));
    expect(sim34.getLegacyRunnersCountV36()).toBe(1);
    let maxRunnerX = 0;
    for (let t = 0; t < 160; t++) {
      const r0 = sim34.runners[0];
      if (r0 && r0.x > maxRunnerX) maxRunnerX = r0.x;
      sim34.step(EMPTY);
      if (sim34.dpsMetrics.totalDamage > 0 && sim34.getLegacyRunnersCountV36() === 0) break;
    }
    expect(maxRunnerX).toBeGreaterThan(260);
    expect(sim34.dpsMetrics.totalDamage).toBeGreaterThan(0);
    expect(sim34.getLegacyRunnersCountV36()).toBe(0);

    // 2. G-2 actual player hit damage reduction = 12% (NO 0.10 legacy fallback, NO 0.10 + 0.12 double stack!) on BOTH engines
    const simG = makeDojoSim(coreData, 'mechanic', 36);
    simG.player.hp = simG.player.maxHp = 20000;
    simG.step(stepInput('F')); // G-1 (0% DR)
    stepUntilIdle(simG);
    const applyDojoHit = (
      simG as unknown as {
        applyEnemyHitToPlayer: (dmg: number, kd: boolean, label: string) => void;
      }
    ).applyEnemyHitToPlayer.bind(simG);
    const hpBeforeG1 = simG.player.hp;
    applyDojoHit(1000, false, 'G1对照组');
    const dmgG1 = hpBeforeG1 - simG.player.hp;
    expect(dmgG1).toBe(1000);

    // Clear hitstun/invuln, morph to G-2 (12% DR)
    simG.player.state = 'idle';
    simG.player.hitstunTicks = 0;
    simG.player.invulnTicks = 0;
    simG.step(stepInput('F')); // G-1 -> G-2
    expect(simG.skillPrimitives.getActiveFieldsDebugV36()[0]?.droneForm).toBe(2);
    const hpBeforeG2 = simG.player.hp;
    applyDojoHit(1000, false, 'G2减伤实测');
    const dmgG2 = hpBeforeG2 - simG.player.hp;
    expect(dmgG2).toBe(880); // Exact 12% DR (not 900 legacy 10%, not 780 double-stacked 22%!)

    // DungeonRunEngine G-1 vs G-2 exact 12% DR verification
    const profG1 = makeProfile('mechanic');
    const engG1 = makeDungeonEngine(coreData, profG1, 36);
    const profG2 = makeProfile('mechanic');
    const engG2 = makeDungeonEngine(coreData, profG2, 36);
    for (const eng of [engG1, engG2]) {
      eng.player.hp = eng.player.maxHp = 20000;
      eng.enemies[0]!.atkPower = 1000;
      eng.enemies[0]!.aiMoveIcon = 'slash';
      eng.enemies[0]!.aiConfusedWhiff = false;
      eng.step(stepInput('F')); // G-1
      eng.step(EMPTY);
      eng.step(EMPTY);
    }
    engG2.step(stepInput('F')); // Morph engG2 to G-2
    engG2.step(EMPTY);
    engG1.step(EMPTY);
    engG1.step(EMPTY);
    expect(engG1.skillPrimitives.getActiveFieldsDebugV36()[0]?.droneForm).toBe(1);
    expect(engG2.skillPrimitives.getActiveFieldsDebugV36()[0]?.droneForm).toBe(2);
    const dmgPlayerDung = (eng: DungeonRunEngine) => {
      eng.player.hp = 20000;
      eng.player.invulnTicks = 0;
      eng.player.state = 'idle';
      (eng as unknown as { damagePlayerFromEnemy: (e: DungeonRunEngine['enemies'][number]) => void }).damagePlayerFromEnemy(
        eng.enemies[0]!,
      );
      return 20000 - eng.player.hp;
    };
    const dDungG1 = dmgPlayerDung(engG1);
    const dDungG2 = dmgPlayerDung(engG2);
    expect(dDungG1).toBeGreaterThan(0);
    // Exact 12% additional direct DR ratio (clamped at 0.85) -> dDungG2 strictly smaller by ~12% of base pre-DR damage!
    expect(dDungG2).toBeLessThan(dDungG1);
    const ratioReduction = (dDungG1 - dDungG2) / 1000;
    expect(ratioReduction).toBeGreaterThanOrEqual(0.105);
    expect(ratioReduction).toBeLessThanOrEqual(0.135);

    // 3. summoner_r (契约守卫/卡西利亚斯) & summoner_t (逆月使者/拉莫斯) single-track summons under V36
    const simSumAwk = makeDojoSim(coreData, 'summoner', 36);
    simSumAwk.player.colorlessCubes = 50;
    simSumAwk.enemy.x = simSumAwk.player.x + 120;
    simSumAwk.step(stepInput('R'));
    stepUntilIdle(simSumAwk, 160);
    simSumAwk.step(stepInput('T'));
    stepUntilIdle(simSumAwk, 160);
    const awkFields = simSumAwk.skillPrimitives.getActiveFieldsDebugV36();
    expect(awkFields.some((f) => f.dedupeKey === 'summoner_kasijas' && f.remainingTicks > 2000)).toBe(true);
    expect(awkFields.some((f) => f.dedupeKey === 'summoner_lamos' && f.remainingTicks > 2000)).toBe(true);
    expect(simSumAwk.getLegacyRunnersCountV36()).toBe(0);
    const projDevs = simSumAwk.runners;
    expect(projDevs.some((d) => d.kind === 'familiar' && d.label === '契约守卫' && d.projectedFromUnifiedField)).toBe(true);
    expect(projDevs.some((d) => d.kind === 'familiar' && d.label === '逆月使者' && d.projectedFromUnifiedField)).toBe(true);
    const dmgAfterAwkSpawn = simSumAwk.dpsMetrics.totalDamage;
    for (let t = 0; t < 70; t++) simSumAwk.step(EMPTY);
    expect(simSumAwk.dpsMetrics.totalDamage).toBeGreaterThan(dmgAfterAwkSpawn);

    // 4a. channel + field with onInterrupt: 'continue_detached' survives interruption
    const baseA = coreData.classPacks.crusader.skills.find((s) => s.slotKey === 'A')!;
    const detachedChannelSkill = makeSyntheticV36Skill(baseA, {
      id: 'crusader_detached_sanctuary_v36',
      slotKey: 'A',
      cooldownSec: 4,
      formSpec: {
        delegation: { tier: 'P2', replacesStaticHits: true },
        compositePhases: [
          {
            id: 'chan',
            phaseKind: 'channel',
            startTrigger: 'cast_start',
            replacesStaticHits: true,
            onInterrupt: 'cancel',
            damageBudgetRatio: 0.4,
            poiseBudgetRatio: 0.4,
          },
          {
            id: 'aura',
            phaseKind: 'field',
            startTrigger: 'cast_start',
            replacesStaticHits: true,
            onInterrupt: 'continue_detached',
            damageBudgetRatio: 0.6,
            poiseBudgetRatio: 0.6,
          },
        ],
        channel: {
          startupTicks: 4,
          loopPeriodTicks: 10,
          minLoopTicks: 40,
          maxLoopTicks: 40,
          sustainMode: 'timed',
          moveSpeedMult: 0,
          allowTurn: false,
          tapAttackFires: false,
          tapSpeedupCap: 1,
          cancelOnJump: false,
          loopHit: makeHit(150, 120, [0, 1]),
          finisherHit: makeHit(220, 140, [0, 1]),
          finisherTicks: 4,
          vfxType: 'holy_aura',
        },
        field: {
          kind: 'aura_zone',
          shape: 'circle',
          dedupeKey: 'detached_sanctuary_aura',
          maxInstancesSameKind: 1,
          radiusPx: 220,
          durationTicks: 120,
          pulsePeriodTicks: 20,
          spawnOffsetX: 0,
          damageMode: 'magical_percent',
          perPulsePercent: 180,
          perPulsePoise: 4,
          element: 'light',
          clearOnRoomExit: true,
          vfxType: 'holy_aura',
        },
      },
    });
    const extDet = withExtensions('crusader', [detachedChannelSkill]);
    const simDet = makeDojoSim(extDet, 'crusader', 36);
    const detLayout = emptyLayout();
    detLayout.pageA.A = detachedChannelSkill.id;
    simDet.setHotbarLayout(detLayout);
    simDet.step(stepInput('A'));
    for (let t = 0; t < 8; t++) simDet.step(EMPTY);
    expect(simDet.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'detached_sanctuary_aura')).toBe(true);
    // Interrupt channel explicitly -> detached field MUST survive!
    simDet.skillPrimitives.onCasterInterrupted(
      (simDet as unknown as { buildSkillPrimitiveAdapter: () => Parameters<typeof simDet.skillPrimitives.onCasterInterrupted>[0] }).buildSkillPrimitiveAdapter(),
    );
    expect(simDet.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'detached_sanctuary_aura')).toBe(true);

    // 4b. floating_array volley respects perTargetMaxHitsAcrossArray after homing exhausts cap
    const baseS = coreData.classPacks.weapon_master.skills.find((s) => s.slotKey === 'S')!;
    const cappedArraySkill = makeSyntheticV36Skill(baseS, {
      id: 'wm_capped_array_volley_v36',
      slotKey: 'S',
      cooldownSec: 4,
      formSpec: {
        delegation: { tier: 'P2', replacesStaticHits: true, replacesLegacySecondary: true },
        projectile: {
          shape: 'floating_array',
          spawnOffsetX: 0,
          spawnZ: 80,
          spawnAtRawTick: 1,
          speedX: 0,
          accelX: 0,
          minSpeedX: 0,
          maxDistancePx: 500,
          lifeTicks: 180,
          halfW: 32,
          halfY: 32,
          height: 64,
          pierce: false,
          perTargetHitIntervalTicks: 4,
          maxHitsPerTarget: 1,
          pushVx: 0,
          pullStrength: 0,
          reflectable: false,
          damageMode: 'physical_percent',
          perHitPercent: 180,
          perHitFixed: 0,
          perHitPoise: 4,
          element: null,
          statusInflict: null,
          vfxType: 'slash_arc',
          floatingArray: {
            bladeCount: 4,
            formation: 'arc_overhead',
            orbitRadiusX: 48,
            orbitRadiusY: 20,
            hoverZ: 80,
            followHost: true,
            autoFireIntervalTicks: 8,
            autoFireCountPerPulse: 2,
            homingSpeedPxPerSec: 900,
            homingRangePx: 420,
            perTargetMaxHitsAcrossArray: 2,
            volleyOnSecondaryTrigger: true,
            volleyDamageShareRatio: 0.5,
            volleyConvergenceOffsetX: 120,
            volleyExplosionRadiusPx: 180,
          },
        },
        secondaryTrigger: {
          id: 'capped_array_volley',
          triggerKey: 'same_slot',
          windowTicks: [2, 160],
          autoTriggerOnExpire: false,
          allowDuringOtherAction: true,
          maxTriggers: 1,
          bindEntityKind: 'projectile',
          effect: 'fire_volley',
          vfxType: 'slash_arc',
        },
      },
    });
    const extCap = withExtensions('weapon_master', [cappedArraySkill]);
    const simCap = makeDojoSim(extCap, 'weapon_master', 36);
    const capLayout = emptyLayout();
    capLayout.pageA.S = cappedArraySkill.id;
    simCap.setHotbarLayout(capLayout);
    simCap.enemy.x = simCap.player.x + 120;
    simCap.enemy.y = simCap.player.y;
    simCap.step(stepInput('S'));
    let arrHits = 0;
    for (let t = 0; t < 45; t++) {
      const evs = simCap.step(EMPTY);
      arrHits += evs.filter((e) => e.type === 'hit' && e.skillId === cappedArraySkill.id).length;
    }
    expect(arrHits).toBe(2); // Exhausted perTargetMaxHitsAcrossArray = 2
    // Now fire volley via same_slot -> MUST NOT breach cap = 2!
    const volleyEvs = simCap.step(stepInput('S'));
    const volleyHits = volleyEvs.filter((e) => e.type === 'hit' && e.skillId === cappedArraySkill.id).length;
    expect(volleyHits).toBe(0);
    expect(arrHits + volleyHits).toBe(2);

    // 4c. autoTriggerOnExpire on same tick does NOT swallow simultaneous player skill input
    const baseQ = coreData.classPacks.weapon_master.skills.find((s) => s.slotKey === 'Q')!;
    const autoExpireSkill = makeSyntheticV36Skill(baseQ, {
      id: 'wm_auto_expire_sec_v36',
      slotKey: 'Q',
      cooldownSec: 4,
      formSpec: {
        delegation: { tier: 'P2', replacesLegacySecondary: true },
        secondaryTrigger: {
          id: 'auto_expire_ping',
          triggerKey: 'same_slot',
          windowTicks: [1, 12],
          autoTriggerOnExpire: true,
          allowDuringOtherAction: true,
          maxTriggers: 1,
          bindEntityKind: 'none',
          effect: 'cast_followup_skill',
          followupHit: makeHit(120, 140, [0, 1]),
          vfxType: 'slash_arc',
        },
      },
    });
    const extAuto = withExtensions('weapon_master', [autoExpireSkill]);
    const simAuto = makeDojoSim(extAuto, 'weapon_master', 36);
    const autoLayout = emptyLayout();
    autoLayout.pageA.Q = autoExpireSkill.id;
    autoLayout.pageA.A = coreData.classPacks.weapon_master.skills.find((s) => s.slotKey === 'A')!.id;
    simAuto.setHotbarLayout(autoLayout);
    simAuto.step(stepInput('Q'));
    // Wait until player finishes Q and 1 tick before autoExpire triggers (armedTick + 12)
    const expTick = simAuto.skillPrimitives.getPendingSecondaryTriggersV36()[0]!.expiresTick;
    while (simAuto.tick < expTick - 1) simAuto.step(EMPTY);
    // Ensure idle so slot A can fire on the exact expiry tick
    simAuto.player.state = 'idle';
    simAuto.player.activeSkill = null;
    const sameTickEvs = simAuto.step(stepInput('A'));
    expect(sameTickEvs.some((e) => e.type === 'hit' && e.skillId === autoExpireSkill.id)).toBe(true);
    const activeAfterAuto = simAuto.player.activeSkill as SkillDefinition | null;
    expect(activeAfterAuto?.id).toBe(autoLayout.pageA.A); // Player A skill was NOT swallowed!

    // 4d. deployMechanicAssistant / summonRingPair sync effectiveCooldownTicks & DungeonRunEngine skillCooldownTotals
    const profCd = makeProfile('summoner');
    const engCd = makeDungeonEngine(coreData, profCd, 36);
    const cbsDung = (
      engCd as unknown as {
        buildProfessionCallbacksV27: () => { summonRingPair: (pair: [string, string]) => boolean };
      }
    ).buildProfessionCallbacksV27();
    expect(cbsDung.summonRingPair(['summoner_s', 'summoner_d'])).toBe(true);
    expect(engCd.skillCooldownTotals['summoner_s']).toBe(engCd.player.cooldowns['summoner_s']);
    expect(engCd.skillCooldownTotals['summoner_d']).toBe(engCd.player.cooldowns['summoner_d']);
    expect(engCd.skillCooldownTotals['summoner_g']).toBe(engCd.player.cooldowns['summoner_g']);

    const profMechCd = makeProfile('mechanic');
    const engMechCd = makeDungeonEngine(coreData, profMechCd, 36);
    const cbsMechDung = (
      engMechCd as unknown as {
        buildProfessionCallbacksV27: () => { deployMechanicAssistant: (slot: 'A' | 'S') => boolean };
      }
    ).buildProfessionCallbacksV27();
    expect(cbsMechDung.deployMechanicAssistant('A')).toBe(true);
    expect(engMechCd.player.cooldowns['mechanic_a']).toBeGreaterThan(0);
    expect(engMechCd.skillCooldownTotals['mechanic_a']).toBe(engMechCd.player.cooldowns['mechanic_a']);
  });
});
