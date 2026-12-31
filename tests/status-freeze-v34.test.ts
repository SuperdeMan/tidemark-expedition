import { describe, expect, it } from 'vitest';
import {
  ALL_THIRTEEN_STATUS_TYPES_V34,
  ALL_TWELVE_STATUS_TYPES,
  ANCHORED_BOSS_ACTIVE_CC_CAP_TICKS_V34,
  ANCHORED_BOSS_GROGGY_CC_CAP_TICKS_V34,
  CONFUSION_ENEMY_DURATION_TICKS_V34,
  CONFUSION_PLAYER_DURATION_TICKS_V34,
  CombatSimulation,
  DungeonRunEngine,
  FIXED_DT,
  MAX_POISON_INSTANCES_V34,
  STATUS_DEFAULT_DURATION_TICKS,
  STATUS_DISPLAY_NAMES,
  STATUS_DISPLAY_NAMES_CN,
  SeededPRNG,
  TargetDefinitionSchema,
  accumulateBossStatusBuildupV34,
  applyCleanseImmunityV34,
  applyConfusionToMovementVectorV34,
  applyEnemyStatusV34,
  applyPlayerStatusStruggleV34,
  applyStatusToPlayerV26,
  buildArenaMatchDungeon,
  collectShatterSplashVictims,
  collectStatusTargetBonusRatiosV34,
  computePlayerStatusResistV34,
  computeStatusTargetBonusPctV34,
  createBossStatusBuildupStateV34,
  createEmptyRawInput,
  createStarterProfile,
  createToughnessState,
  deriveMonsterStatusResistV34,
  derivePlayerStruggleHintV34,
  getEffectiveCcDiminishStageV34,
  insertPoisonInstanceWithCapV34,
  isPlayerCleanseImmuneV34,
  isTargetFrozenOrPetrified,
  loadM1CampaignData,
  loadValidatedGameData,
  lookupEnemyConfusionSourceV34,
  resolveEnemyStatusResistV34,
  resolveFreezeShatterV34,
  rollConfusedEnemyWhiffV34,
  scaleDurationByCcDiminishV34,
  tickBossStatusBuildupV34,
  tickToughnessState,
  willToughnessBreakWithChip,
  type ActiveStatusInstance,
  type CcDiminishMapV34,
  type CombatEvent,
  type RawInputState,
} from '@core/index';
import {
  ALL_TWELVE_STATUS_TYPES as VISUAL_TWELVE_STATUS_TYPES,
  STATUS_VISUAL_CATALOG,
} from '../src/render/statusVisuals';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function makeFrozenStatus(remTicks = 180, overrides: Partial<ActiveStatusInstance> = {}): ActiveStatusInstance {
  return {
    type: 'freeze',
    displayName: '冰冻',
    remainingTicks: remTicks,
    tickTimer: 30,
    stacks: 1,
    damagePerTick: 0,
    remainingTriggers: 0,
    sourceElem: 'ice',
    frozenAtTick: 1,
    frozenFacing: -1,
    frozenSourceState: 'walk',
    freezeHitCount: 0,
    freezeBreakThreshold: 5,
    ...overrides,
  };
}

function makeDungeonSingleEnemy(job: 'weapon_master' | 'asura' | 'berserker' | 'elementalist', seed = 34901) {
  const p = createStarterProfile(world.gearPool, job);
  p.level = 85;
  p.awakeningTier = 2;
  p.materials.colorlessCubes = 999;
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile: p,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed,
    weaponRules: 34,
  });
  run.enemies.splice(1);
  const e = run.enemies[0]!;
  e.x = 510;
  e.y = 390;
  e.z = 0;
  e.hp = 50_000_000;
  e.maxHp = 50_000_000;
  e.aiCooldownTicks = 9999;
  run.player.x = 460;
  run.player.y = 390;
  run.player.facing = 1;
  return { run, enemy: e };
}

function makeDojoDummy(
  job: 'weapon_master' | 'asura' | 'berserker' | 'elementalist',
  targetId: 'dojo_goblin_light' | 'dojo_mirror_apc' | 'dojo_void_ferman' = 'dojo_goblin_light',
  seed = 34901
) {
  const sim = new CombatSimulation(core, seed, 34);
  sim.switchClass(job);
  sim.spawnTarget(targetId);
  sim.aiAttackEnabled = false;
  sim.player.x = 460;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.enemy.x = 510;
  sim.enemy.y = 390;
  sim.enemy.z = 0;
  sim.enemy.hp = 50_000_000;
  sim.enemy.maxHp = 50_000_000;
  return sim;
}

describe('WS-D D0 & D1 · Three-Path Freeze Shatter, Pose Lock & Dual-Engine Parity', () => {
  it('enforces strict D1 priority (ice_fire_melt > fire_melt > heavy_shatter), exact formulas (250/160/200), poise 11/12, 4->5 hits, grab-break & non-recursive guards', () => {
    // Path 1: burnRemainTotal=100, triggerHitDamage=1000 -> max(floor(125), floor(250)) = 250, radiusPx=120, +15 shred
    const s1: ActiveStatusInstance[] = [
      makeFrozenStatus(150),
      { type: 'burn', displayName: '灼烧', remainingTicks: 60, tickTimer: 30, stacks: 1, damagePerTick: 50, remainingTriggers: 0, sourceElem: 'fire' },
    ];
    const r1 = resolveFreezeShatterV34({
      preHitFrozen: true,
      preHitBurn: null,
      statuses: s1,
      appliedOutcomes: [{ type: 'burn', applied: true, tickDamage: 50, durationTicks: 60 }],
      selectedElement: 'fire',
      triggerHitDamage: 1000,
      basePoiseDamage: 20, // Path 1 beats Path 2 & Path 3!
      tick: 10,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
    });
    expect(r1).toMatchObject({
      triggered: true,
      kind: 'ice_fire_melt',
      shatterDamage: 250,
      toughnessBonus: 15,
      extraHitstunTicks: 0,
      splashRadiusPx: 120,
    });
    expect(r1.event).toMatchObject({ type: 'shatter_reaction', vfxType: 'ice_fire_melt', radiusPx: 120, value: 250 });
    expect(s1).toHaveLength(0);

    // Path 1 reverse (preHitBurn + appliedFreeze): burn 100*3=300, hit=100 -> max(375, 25) = 375
    const s1Rev: ActiveStatusInstance[] = [
      { type: 'burn', displayName: '灼烧', remainingTicks: 61, tickTimer: 30, stacks: 1, damagePerTick: 100, remainingTriggers: 0, sourceElem: 'fire' },
      makeFrozenStatus(180),
    ];
    const r1Rev = resolveFreezeShatterV34({
      preHitFrozen: false,
      preHitBurn: { damagePerTick: 100, remainingTicks: 61 },
      statuses: s1Rev,
      appliedOutcomes: [{ type: 'freeze', applied: true }],
      selectedElement: 'ice',
      triggerHitDamage: 100,
      basePoiseDamage: 18,
      tick: 11,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
    });
    expect(r1Rev).toMatchObject({ triggered: true, kind: 'ice_fire_melt', shatterDamage: 375, splashRadiusPx: 120 });
    expect(s1Rev).toHaveLength(0);

    // Path 2: Pure fire-element melt (no burn applied!), main=1000, rem=90 -> 160, radiusPx=0, +10 shred, keeps other statuses!
    const s2: ActiveStatusInstance[] = [
      makeFrozenStatus(90),
      { type: 'bleeding', displayName: '出血', remainingTicks: 200, tickTimer: 30, stacks: 2, damagePerTick: 25, remainingTriggers: 0, sourceElem: null },
    ];
    const r2 = resolveFreezeShatterV34({
      preHitFrozen: true,
      preHitFreezeRemainingTicks: 90,
      preHitBurn: null,
      statuses: s2,
      appliedOutcomes: [],
      selectedElement: 'fire',
      triggerHitDamage: 1000,
      basePoiseDamage: 15, // Path 2 beats Path 3!
      tick: 20,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
    });
    expect(r2).toMatchObject({
      triggered: true,
      kind: 'fire_melt',
      shatterDamage: 160,
      toughnessBonus: 10,
      extraHitstunTicks: 0,
      splashRadiusPx: 0,
    });
    expect(r2.event).toMatchObject({ type: 'shatter_reaction', vfxType: 'fire_melt', radiusPx: 0, value: 160 });
    expect(s2.map((s) => s.type)).toEqual(['bleeding']);

    // Path 3 poise 11 vs 12 boundary & 4 -> 5 cumulative hits
    const s3Cum: ActiveStatusInstance[] = [makeFrozenStatus(180)];
    for (let hitNo = 1; hitNo <= 4; hitNo++) {
      const r = resolveFreezeShatterV34({
        preHitFrozen: true,
        preHitBurn: null,
        statuses: s3Cum,
        appliedOutcomes: [],
        selectedElement: null,
        triggerHitDamage: 1000,
        basePoiseDamage: 11,
        tick: 30 + hitNo,
        targetUid: 1,
        x: 500,
        y: 390,
        z: 60,
      });
      expect(r.triggered, `hit ${hitNo} poise 11`).toBe(false);
      expect(r.freezeHitCount).toBe(hitNo);
    }
    const r3Fifth = resolveFreezeShatterV34({
      preHitFrozen: true,
      preHitBurn: null,
      statuses: s3Cum,
      appliedOutcomes: [],
      selectedElement: null,
      triggerHitDamage: 1000,
      basePoiseDamage: 11,
      tick: 35,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
    });
    expect(r3Fifth).toMatchObject({
      triggered: true,
      kind: 'heavy_shatter',
      shatterDamage: 200,
      toughnessBonus: 8,
      extraHitstunTicks: 14,
      splashRadiusPx: 0,
    });
    expect(r3Fifth.event).toMatchObject({ type: 'shatter_reaction', vfxType: 'heavy_shatter', radiusPx: 0, value: 200 });

    // Poise 12 immediate break on normal vs anchored vs groggy
    const s3Imm: ActiveStatusInstance[] = [makeFrozenStatus(180)];
    const r3Imm = resolveFreezeShatterV34({
      preHitFrozen: true,
      preHitBurn: null,
      statuses: s3Imm,
      appliedOutcomes: [],
      selectedElement: null,
      triggerHitDamage: 1000,
      basePoiseDamage: 12,
      tick: 40,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
    });
    expect(r3Imm).toMatchObject({ triggered: true, kind: 'heavy_shatter', shatterDamage: 200, extraHitstunTicks: 14 });

    for (const flag of ['anchored', 'groggy'] as const) {
      const stFlag: ActiveStatusInstance[] = [makeFrozenStatus(75)];
      const rFlag = resolveFreezeShatterV34({
        preHitFrozen: true,
        preHitBurn: null,
        statuses: stFlag,
        appliedOutcomes: [],
        selectedElement: null,
        triggerHitDamage: 1000,
        basePoiseDamage: 12,
        tick: 45,
        targetUid: 1,
        x: 500,
        y: 390,
        z: 60,
        isTargetAnchored: flag === 'anchored',
        isTargetGroggy: flag === 'groggy',
      });
      expect(rFlag.triggered).toBe(true);
      expect(rFlag.extraHitstunTicks, `${flag} must not get 14t hitstun`).toBe(0);
    }

    // Newly applied freeze (preHitFrozen=false) with poise >= 12 NEVER self-shatters!
    const sFresh: ActiveStatusInstance[] = [makeFrozenStatus(180)];
    const rFresh = resolveFreezeShatterV34({
      preHitFrozen: false,
      preHitBurn: null,
      statuses: sFresh,
      appliedOutcomes: [{ type: 'freeze', applied: true }],
      selectedElement: 'ice',
      triggerHitDamage: 1000,
      basePoiseDamage: 18,
      tick: 50,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
    });
    expect(rFresh.triggered).toBe(false);
    expect(sFresh).toHaveLength(1);

    // Non-primary hit (white/DoT/echo/splash) NEVER shatters or increments hit count; confirmed true grab breaks cleanly!
    const sGrab: ActiveStatusInstance[] = [makeFrozenStatus(180)];
    const rWhite = resolveFreezeShatterV34({
      preHitFrozen: true,
      preHitBurn: null,
      statuses: sGrab,
      appliedOutcomes: [],
      selectedElement: 'fire',
      triggerHitDamage: 1000,
      basePoiseDamage: 30,
      tick: 60,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
      countsAsPrimaryHit: false,
    });
    expect(rWhite.triggered).toBe(false);
    expect(sGrab[0]!.freezeHitCount).toBe(0);

    const rGrab = resolveFreezeShatterV34({
      preHitFrozen: true,
      preHitBurn: null,
      statuses: sGrab,
      appliedOutcomes: [],
      selectedElement: null,
      triggerHitDamage: 1000,
      basePoiseDamage: 20,
      tick: 61,
      targetUid: 1,
      x: 500,
      y: 390,
      z: 60,
      grabBreaksFreeze: true,
    });
    expect(rGrab).toMatchObject({ triggered: false, grabBrokeFreeze: true, shatterDamage: 0, extraHitstunTicks: 0 });
    expect(sGrab).toHaveLength(0);

    // 119/120/121px neighbor splash filter
    const splash = collectShatterSplashVictims(
      { uid: 1, x: 500, y: 390 },
      [
        { uid: 1, x: 500, y: 390, hp: 1000, invulnTicks: 0 },
        { uid: 2, x: 619, y: 390, hp: 1000, invulnTicks: 0 },
        { uid: 3, x: 620, y: 390, hp: 1000, invulnTicks: 0 },
        { uid: 4, x: 621, y: 390, hp: 1000, invulnTicks: 0 },
        { uid: 5, x: 550, y: 390, hp: 0, invulnTicks: 0 },
        { uid: 6, x: 550, y: 390, hp: 1000, invulnTicks: 3 },
      ],
      120
    );
    expect(splash.map((v) => v.uid)).toEqual([2, 3]);
  });

  it('blocks displacement/overwrite on grounded frozen/petrified targets, preserves frozen pose on refresh, drops airborne frozen targets vertically without downed protection, and runs pure-fire/heavy shatter in BOTH Dojo and Dungeon', () => {
    // 1. Both Dojo & Dungeon: grounded frozen enemy hit by non-shattering low-poise basic X stays grounded & non-displaced, increments freezeHitCount, and shatters on 5th hit!
    for (const mode of ['dojo', 'dungeon'] as const) {
      const dojo = mode === 'dojo' ? makeDojoDummy('weapon_master', 'dojo_goblin_light', 34902) : null;
      const dung = mode === 'dungeon' ? makeDungeonSingleEnemy('weapon_master', 34902) : null;
      const eng = dojo ?? dung!.run;
      const enemy = dojo ? dojo.enemy : dung!.enemy;

      enemy.statuses = [makeFrozenStatus(240, { frozenAtTick: 5, frozenFacing: -1, frozenSourceState: 'walk' })];
      enemy.state = 'idle';
      const startX = enemy.x;

      const allEvents: CombatEvent[] = [];
      for (let hitNo = 1; hitNo <= 5; hitNo++) {
        eng.player.state = 'idle';
        eng.player.activeSkill = null;
        eng.player.hitstopTicks = 0;
        eng.player.x = enemy.x - 45;
        eng.player.y = enemy.y;
        enemy.hitstopTicks = 0;
        const hpBefore = enemy.hp;
        eng.step({ ...EMPTY, attack: true });
        allEvents.push(...eng.events);
        for (let t = 0; t < 16 && enemy.hp === hpBefore; t++) {
          eng.step(EMPTY);
          allEvents.push(...eng.events);
        }
        expect(enemy.hp, `${mode} hit ${hitNo} dealt damage`).toBeLessThan(hpBefore);
        if (hitNo < 5) {
          expect(isTargetFrozenOrPetrified(enemy.statuses), `${mode} still frozen after hit ${hitNo}`).toBe(true);
          expect(enemy.x, `${mode} zero knockback while frozen`).toBe(startX);
          expect(enemy.z, `${mode} zero launch while frozen`).toBe(0);
          expect(enemy.state, `${mode} state not overwritten to hitstun`).toBe('idle');
          expect(enemy.statuses[0]!.freezeHitCount, `${mode} hitCount`).toBe(hitNo);
        }
      }
      expect(isTargetFrozenOrPetrified(enemy.statuses), `${mode} shattered on 5th hit`).toBe(false);
      const shatters = allEvents.filter((ev) => ev.type === 'shatter_reaction');
      expect(shatters).toHaveLength(1);
      expect(shatters[0]).toMatchObject({ vfxType: 'heavy_shatter', radiusPx: 0 });
      expect(enemy.state, `${mode} enters hitstun after heavy shatter`).toBe('hitstun');
      expect(enemy.hitstunTicks, `${mode} >= 14t heavy shatter hitstun`).toBeGreaterThanOrEqual(14);
    }

    // 2. Both Dojo & Dungeon: Pure Fire-Element attack (fire contract, NO burn statusInflict) melts frozen target with fire_melt & radiusPx=0!
    for (const mode of ['dojo', 'dungeon'] as const) {
      const dojo = mode === 'dojo' ? makeDojoDummy('weapon_master', 'dojo_goblin_light', 34903) : null;
      const dung = mode === 'dungeon' ? makeDungeonSingleEnemy('weapon_master', 34903) : null;
      if (dojo) {
        // Use neutral weapon (Balmung defaults to innate light+16 which would outscore fire)
        dojo.equipWeapon('epic_wpn_elenoire_50');
        dojo.crystalElement = 'fire';
        dojo.crystalContractMode = 'fire';
      } else {
        dung!.run.profile.crystalElement = 'fire';
        (dung!.run as unknown as { frozenContract: { element: 'fire'; active: true } }).frozenContract = {
          element: 'fire',
          active: true,
        };
      }
      const eng = dojo ?? dung!.run;
      const enemy = dojo ? dojo.enemy : dung!.enemy;
      enemy.statuses = [makeFrozenStatus(90)];
      const events: CombatEvent[] = [];
      eng.step({ ...EMPTY, attack: true });
      events.push(...eng.events);
      for (let t = 0; t < 16 && isTargetFrozenOrPetrified(enemy.statuses); t++) {
        eng.step(EMPTY);
        events.push(...eng.events);
      }
      const melts = events.filter((ev) => ev.type === 'shatter_reaction');
      expect(melts, `${mode} fire_melt`).toHaveLength(1);
      expect(melts[0]).toMatchObject({ vfxType: 'fire_melt', radiusPx: 0 });
      expect(isTargetFrozenOrPetrified(enemy.statuses)).toBe(false);
    }

    // 3. Airborne frozen enemy stops vx and lands locked in 'idle' (NOT 'downed', 0 downedTicks, 0 floatingImmunityTicks) in BOTH engines!
    for (const mode of ['dojo', 'dungeon'] as const) {
      const dojo = mode === 'dojo' ? makeDojoDummy('weapon_master', 'dojo_mirror_apc', 34904) : null;
      const dung = mode === 'dungeon' ? makeDungeonSingleEnemy('weapon_master', 34904) : null;
      const eng = dojo ?? dung!.run;
      const enemy = dojo ? dojo.enemy : dung!.enemy;
      enemy.state = 'airborne';
      enemy.z = 60;
      enemy.vz = -120;
      enemy.vx = 240;
      enemy.x = 600;
      enemy.statuses = [makeFrozenStatus(120)];
      eng.step(EMPTY);
      expect(enemy.vx, `${mode} airborne freeze zeros vx`).toBe(0);
      expect(enemy.x, `${mode} airborne freeze drops straight`).toBe(600);
      for (let t = 0; t < 30 && enemy.z > 0; t++) eng.step(EMPTY);
      expect(enemy.z).toBe(0);
      expect(enemy.state, `${mode} lands locked in idle, not downed`).toBe('idle');
      expect(enemy.downedTicks).toBe(0);
      expect(enemy.floatingImmunityTicks ?? 0).toBe(0);
    }

    // 4. Refreshing freeze preserves original frozenAtTick / frozenFacing / frozenSourceState / freezeHitCount
    const statuses: ActiveStatusInstance[] = [];
    const dr: CcDiminishMapV34 = {};
    const rng = new SeededPRNG(123);
    applyEnemyStatusV34(statuses, {
      type: 'freeze', baseChance: 1, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
      targetRace: 'humanoid', targetAnchored: false, targetToughnessPhase: 'active', basePower: 0,
      indepAtk: 1000, mainStat: 1000, currentTick: 10, targetFacing: -1, targetActionState: 'walk', ccDiminish: dr,
    }, rng);
    statuses[0]!.freezeHitCount = 2;
    applyEnemyStatusV34(statuses, {
      type: 'freeze', baseChance: 1, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
      targetRace: 'humanoid', targetAnchored: false, targetToughnessPhase: 'active', basePower: 0,
      indepAtk: 1000, mainStat: 1000, currentTick: 40, targetFacing: 1, targetActionState: 'idle', ccDiminish: dr,
    }, rng);
    expect(statuses[0]).toMatchObject({
      frozenAtTick: 10,
      frozenFacing: -1,
      frozenSourceState: 'walk',
      freezeHitCount: 2,
      freezeBreakThreshold: 5,
    });
  });
});

describe('WS-D D2 · Per-Type Resistance, Anchored Boss Buildup, Phase Boundaries & 4-Stage DR', () => {
  it('derives exact per-type monster resistances (Keraha 55 / Skasa 70 / negative clamp / explicit 0 / schema partialRecord)', () => {
    const keraha = world.monsterById.elite_frost_keraha!;
    const skasa = world.monsterById.boss_skasa_dragon!;
    const binoche = world.monsterById.boss_flame_binoche!;
    const lava = world.monsterById.mob_lava_titan!; // elite, ice: -30 -> clamped -25 -> 10 - 25 = -15
    const ferman = core.targets.find((t) => t.id === 'dojo_void_ferman')!;

    expect(deriveMonsterStatusResistV34(keraha, 'freeze')).toBe(55);
    expect(deriveMonsterStatusResistV34(skasa, 'freeze')).toBe(70);
    expect(deriveMonsterStatusResistV34(binoche, 'freeze')).toBe(0); // boss 25 + (-25) = 0
    expect(deriveMonsterStatusResistV34(lava, 'freeze')).toBe(-15);   // elite 10 + clamp(-30, -25, 45) = -15
    expect(deriveMonsterStatusResistV34({ ...skasa, statusResistByType: { freeze: 0 } }, 'freeze')).toBe(0);
    expect(resolveEnemyStatusResistV34(skasa, 'freeze', -35)).toBe(35);
    expect(deriveMonsterStatusResistV34(ferman, 'freeze')).toBe(42);  // statusResist 20 + ice 22
    expect(deriveMonsterStatusResistV34(ferman, 'electrocution')).toBe(5); // 20 + (-15)
    expect(deriveMonsterStatusResistV34(ferman, 'stun')).toBe(20);    // unmapped -> 20

    // TargetDefinitionSchema accepts partial statusResistByType (including confusion!)
    expect(
      TargetDefinitionSchema.safeParse({
        ...ferman,
        statusResistByType: { freeze: 0, confusion: 30 },
      }).success
    ).toBe(true);
  });

  it('enforces anchored boss buildup (+40, -4/60t, >=100 -> 75t launch-refusing), refill_lock (0 PRNG, 0 buildup), groggy (<=90t), same-hit break priority, and non-anchored super-armor interrupt', () => {
    const buildup = createBossStatusBuildupStateV34();
    const dr: CcDiminishMapV34 = {};
    const statuses: ActiveStatusInstance[] = [];
    const rng = new SeededPRNG(777);

    // Active hit 1 & 2 -> +40, +40 = 80 (shred +20 each, 0 CC, 0 DR advance!)
    const h1 = applyEnemyStatusV34(statuses, {
      type: 'freeze', baseChance: 1, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
      targetRace: 'demon', targetAnchored: true, targetToughnessPhase: 'active', basePower: 0,
      indepAtk: 1000, mainStat: 1000, currentTick: 100, ccDiminish: dr, bossBuildup: buildup,
      targetFacing: -1, targetActionState: 'idle',
    }, rng);
    expect(h1).toMatchObject({ applied: true, convertedToToughnessChip: true, toughnessChipFromControl: 20, buildupMeter: 40, buildupTriggered: false });
    expect(statuses).toHaveLength(0);
    expect(dr.freeze).toBeUndefined();

    const h2 = applyEnemyStatusV34(statuses, {
      type: 'freeze', baseChance: 1, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
      targetRace: 'demon', targetAnchored: true, targetToughnessPhase: 'active', basePower: 0,
      indepAtk: 1000, mainStat: 1000, currentTick: 101, ccDiminish: dr, bossBuildup: buildup,
    }, rng);
    expect(h2.buildupMeter).toBe(80);
    expect(dr.freeze).toBeUndefined();

    // 59t decay -> still 80; 60th tick -> 76!
    for (let t = 0; t < 59; t++) tickBossStatusBuildupV34(buildup);
    expect(buildup.meters.freeze).toBe(80);
    tickBossStatusBuildupV34(buildup);
    expect(buildup.meters.freeze).toBe(76);

    // Hit 3: 76 + 40 = 116 >= 100 -> clears slot, applies 75t freeze, advances DR to stage 1, shred stays single 20!
    const h3 = applyEnemyStatusV34(statuses, {
      type: 'freeze', baseChance: 1, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
      targetRace: 'demon', targetAnchored: true, targetToughnessPhase: 'active', basePower: 0,
      indepAtk: 1000, mainStat: 1000, currentTick: 162, ccDiminish: dr, bossBuildup: buildup,
      targetFacing: -1, targetActionState: 'idle',
    }, rng);
    expect(h3).toMatchObject({
      applied: true,
      convertedToToughnessChip: false,
      toughnessChipFromControl: 20,
      buildupMeter: 0,
      buildupTriggered: true,
      refuseLaunch: true,
    });
    expect(buildup.meters.freeze).toBeUndefined();
    expect(statuses[0]!.remainingTicks).toBe(ANCHORED_BOSS_ACTIVE_CC_CAP_TICKS_V34);
    expect(dr.freeze).toEqual({ stage: 1, resetTick: 162 + 720 });

    // Anchored immobilize in active: single +20 shred, NO double deduct, NO buildup, NO DR!
    const immRes = applyEnemyStatusV34([], {
      type: 'immobilize', baseChance: 1, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
      targetRace: 'demon', targetAnchored: true, targetToughnessPhase: 'active', basePower: 0,
      indepAtk: 1000, mainStat: 1000, currentTick: 170, ccDiminish: dr, bossBuildup: buildup,
    }, rng);
    expect(immRes).toMatchObject({ applied: true, convertedToToughnessChip: true, toughnessChipFromControl: 20 });
    expect(dr.immobilize).toBeUndefined();

    // Same-hit break vs meter-full -> break wins, commits ONLY once!
    const tough = createToughnessState(20, 3.5, 2.0, 100);
    const wouldBreak = willToughnessBreakWithChip(tough, {
      basePoiseDamage: 0, weaponPoiseFactor: 1, isGrabCannon: false, isCounter: false, weaknessStatusBonus: 20,
    });
    expect(wouldBreak).toBe(true);
    buildup.meters.stun = 80;
    const sameHitOut = accumulateBossStatusBuildupV34(buildup, 'active', 'stun', 40, wouldBreak);
    expect(sameHitOut).toMatchObject({ breakSupersededBuildup: true, triggeredControl: false, nextMeter: 0 });
    expect(buildup.meters.stun).toBeUndefined();

    // Phase boundary ±1t: groggy (rem=1 -> direct <=90t without extending groggy) -> next tick refill_lock (blocked, 0 PRNG, 0 buildup) -> active
    tough.phase = 'groggy';
    tough.phaseRemainingTicks = 1;
    const gSt: ActiveStatusInstance[] = [];
    const gOut = applyEnemyStatusV34(gSt, {
      type: 'freeze', baseChance: 1, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
      targetRace: 'demon', targetAnchored: true, targetToughnessPhase: tough.phase, basePower: 0,
      indepAtk: 1000, mainStat: 1000, currentTick: 200,
    }, rng);
    expect(gOut.applied).toBe(true);
    expect(gSt[0]!.remainingTicks).toBe(ANCHORED_BOSS_GROGGY_CC_CAP_TICKS_V34);
    expect(tough.phaseRemainingTicks).toBe(1);

    tickToughnessState(tough);
    expect(tough.phase).toBe('refill_lock');
    tough.phaseRemainingTicks = 1;
    const rngRefill = rng.getState();
    const lockOut = applyEnemyStatusV34([], {
      type: 'freeze', baseChance: 0.5, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
      targetRace: 'demon', targetAnchored: true, targetToughnessPhase: tough.phase, basePower: 0,
      indepAtk: 1000, mainStat: 1000, currentTick: 201, bossBuildup: buildup,
    }, rng);
    expect(lockOut.blockedReason).toBe('refill_lock');
    expect(rng.getState()).toBe(rngRefill); // 0 PRNG consumed!
    expect(buildup.meters.freeze).toBeUndefined();

    tickToughnessState(tough);
    expect(tough.phase).toBe('active');

    // Non-anchored fortified super-armor mob IS interrupted by hard-CC in Dungeon!
    const { run, enemy } = makeDungeonSingleEnemy('asura', 34905);
    enemy.def = { ...enemy.def, anchored: false };
    enemy.affixes = ['fortified'];
    enemy.aiState = 'windup';
    enemy.aiTick = 10;
    run.step({ ...EMPTY, quickSlots: { D: true } }); // asura_d -> V34 freeze
    for (let t = 0; t < 35 && !enemy.statuses.some((s) => s.type === 'freeze'); t++) run.step(EMPTY);
    expect(enemy.statuses.some((s) => s.type === 'freeze')).toBe(true);
    expect(enemy.aiState).toBe('idle');
  });

  it('enforces 4-stage DR (1 / 0.5 / 0.25 / 0, min 1t), exact 719/720 reset boundary, and 0 PRNG on immune/invuln/zero-chance', () => {
    const dr: CcDiminishMapV34 = {};
    const statuses: ActiveStatusInstance[] = [];
    const rng = new SeededPRNG(909);

    // Min 1t floor check on tiny duration
    expect(scaleDurationByCcDiminishV34(2, 2)).toBe(1); // floor(2 * 0.25) = 0 -> clamped to 1t
    expect(scaleDurationByCcDiminishV34(180, 3)).toBe(0);

    const applyAt = (tick: number, chance = 1, invuln = false) => {
      statuses.length = 0;
      return applyEnemyStatusV34(statuses, {
        type: 'stun', baseChance: chance, statusLevel: 85, targetLevel: 85, targetStatusResist: 0,
        targetRace: 'humanoid', targetAnchored: false, targetToughnessPhase: 'active', targetInvuln: invuln,
        basePower: 0, durationTicks: 150, indepAtk: 1000, mainStat: 1000, currentTick: tick, ccDiminish: dr,
      }, rng);
    };

    // Invuln & zero-chance consume 0 PRNG
    const s0 = rng.getState();
    expect(applyAt(50, 0.5, true).blockedReason).toBe('invuln');
    expect(applyAt(51, 0, false).blockedReason).toBe('zero_chance');
    expect(rng.getState()).toBe(s0);

    // Stage 0 -> 150t (opens 720t window [100, 820))
    expect(applyAt(100).appliedDurationTicks).toBe(150);
    // Stage 1 -> 75t
    expect(applyAt(200).appliedDurationTicks).toBe(75);
    // Stage 2 -> 37t
    expect(applyAt(300).appliedDurationTicks).toBe(37);
    // Stage 3 at tick 819 (719t elapsed) -> IMMUNE, 0 PRNG, does NOT refresh window!
    const sImm = rng.getState();
    const res719 = applyAt(819, 0.5);
    expect(res719.blockedReason).toBe('cc_diminish_immune');
    expect(rng.getState()).toBe(sImm);
    expect(getEffectiveCcDiminishStageV34(dr, 'stun', 819)).toBe(3);

    // Exact tick 820 (720t elapsed) -> resets BEFORE checking -> full 150t again!
    const res720 = applyAt(820);
    expect(res720.applied).toBe(true);
    expect(res720.appliedDurationTicks).toBe(150);
    expect(dr.stun).toEqual({ stage: 1, resetTick: 820 + 720 });
  });
});

describe('WS-D D3 · Player Struggle, Petrify Shatter Safety, Player Resist, Cleanse Immunity 1/0, Poison Cap 10/11 & Status Bonus', () => {
  it('emits status_struggle_pulse on freeze/petrify struggle, avoids 5% petrify shatter on struggle/cleanse vs natural expiry, and exposes HUD struggleHint', () => {
    // 1. Direct priority (freeze > petrify > stun > immobilize), no hold-repeat, prev tracked even while status-free
    const prioStatuses: ActiveStatusInstance[] = [
      { type: 'immobilize', displayName: '束缚', remainingTicks: 30, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null },
      { type: 'stun', displayName: '眩晕', remainingTicks: 30, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null },
      { type: 'petrify', displayName: '石化', remainingTicks: 30, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null },
      makeFrozenStatus(30),
    ];
    const ccImm: Partial<Record<import('@core/index').StatusType, number>> = {};
    // Pre-hold Left while status-free -> mask records bit 0
    const pre = applyPlayerStatusStruggleV34([], ccImm, { ...EMPTY, left: true }, 0, 10);
    expect(pre.nextMask).toBe(1);
    expect(pre.consumedEdges).toBe(0);
    // Still holding Left when frozen -> 0 fresh edges, 0 reduction!
    const holdRes = applyPlayerStatusStruggleV34(prioStatuses, ccImm, { ...EMPTY, left: true }, pre.nextMask, 11);
    expect(holdRes.consumedEdges).toBe(0);
    expect(holdRes.emitStrugglePulse).toBe(false);
    // Fresh Right + Attack (2 fresh edges -> -6t) hits ONLY highest-priority 'freeze', leaves others intact!
    const freshRes = applyPlayerStatusStruggleV34(prioStatuses, ccImm, { ...EMPTY, left: true, right: true, attack: true }, holdRes.nextMask, 12);
    expect(freshRes.struggledType).toBe('freeze');
    expect(freshRes.consumedEdges).toBe(2);
    expect(freshRes.emitStrugglePulse).toBe(true);
    expect(prioStatuses.find((s) => s.type === 'freeze')?.remainingTicks).toBe(24);
    expect(prioStatuses.find((s) => s.type === 'petrify')?.remainingTicks).toBe(30);
    expect(prioStatuses.find((s) => s.type === 'stun')?.remainingTicks).toBe(30);
    expect(prioStatuses.find((s) => s.type === 'immobilize')?.remainingTicks).toBe(30);

    // 2. Struggle clears petrify BEFORE natural expiry -> 0% shatter damage, emits status_struggle_pulse, and X edge does NOT leak into attack!
    const sim = makeDojoDummy('weapon_master', 'dojo_goblin_light', 34910);
    sim.player.hp = 10_000;
    sim.player.maxHp = 10_000;
    sim.player.statuses = [{
      type: 'petrify', displayName: '石化', remainingTicks: 3, tickTimer: 30,
      stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null,
    }];
    expect(sim.playerStruggleHint).toContain('破石');
    sim.step({ ...EMPTY, attack: true });
    expect(sim.events.some((ev) => ev.type === 'status_struggle_pulse')).toBe(true);
    expect(sim.player.statuses).toHaveLength(0);
    expect(sim.player.hp).toBe(10_000); // 0% petrify shatter!
    expect(sim.player.activeSkill).toBeNull(); // Attack edge consumed by struggle, does NOT leak into attack!
    expect(sim.playerCcImmunityUntil.petrify).toBe(sim.tick + 120);

    // 2. Natural expiry of petrify DOES deal 5% shatter damage
    const simNat = makeDojoDummy('weapon_master', 'dojo_goblin_light', 34911);
    simNat.player.hp = 10_000;
    simNat.player.maxHp = 10_000;
    simNat.player.statuses = [{
      type: 'petrify', displayName: '石化', remainingTicks: 1, tickTimer: 30,
      stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null,
    }];
    simNat.step(EMPTY);
    expect(simNat.player.hp).toBe(9_500); // exact 5% shatter!

    // 3. Dungeon HUD playerStatuses carries struggleHint on highest-priority struggle status (never on sleep!)
    const { run } = makeDungeonSingleEnemy('weapon_master', 34912);
    run.player.statuses = [
      { type: 'sleep', displayName: '睡眠', remainingTicks: 40, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null },
    ];
    expect(derivePlayerStruggleHintV34(run.player.statuses)).toBeNull();
    expect(run.playerStatuses[0]!.struggleHint).toBeUndefined();
    run.player.statuses.push(makeFrozenStatus(40));
    expect(run.playerStruggleHint).toContain('冰冻');
    expect(run.playerStatuses.find((s) => s.type === 'freeze')?.struggleHint).toContain('冰冻');
  });

  it('enforces player status resist, cleanse immunity 1/0 boundary (0 PRNG) and Arena/DeathTower cleanse ban', () => {
    expect(computePlayerStatusResistV34(null, null, null, 'freeze')).toBe(0);
    expect(
      computePlayerStatusResistV34(
        { extendedEquipped: { title: {}, aura: {}, top: { armorMaterial: 'plate' } } },
        { magical: 50, statusResist: 5 },
        [{ id: 'buff_fate_coin', remainingTicks: 60 }],
        'stun'
      )
    ).toBe(28); // 5 + 5 + 6 + 2 + 10 = 28

    // Cleanse removes petrify safely (0% shatter) and grants 360t immunity (1/0 boundary, 0 PRNG while immune!)
    const { run } = makeDungeonSingleEnemy('weapon_master', 34913);
    run.player.hp = 10_000;
    run.player.maxHp = 10_000;
    run.player.statuses = [{
      type: 'petrify', displayName: '石化', remainingTicks: 2, tickTimer: 30,
      stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null,
    }];
    run.profile.consumables.remiKiss = 1;
    expect(run.useConsumable(1)).toContain('解除异常');
    expect(run.player.statuses).toHaveLength(0);
    expect(run.statusCleanseImmunityUntil).toBe(run.tick + 360);
    run.step(EMPTY);
    expect(run.player.hp).toBe(10_000); // 0% petrify shatter!

    const until = run.statusCleanseImmunityUntil;
    expect(isPlayerCleanseImmuneV34(until, until - 1)).toBe(true);  // 1t left
    expect(isPlayerCleanseImmuneV34(until, until)).toBe(false);     // 0t left

    const rng = new SeededPRNG(55);
    const sBefore = rng.getState();
    const blocked = applyStatusToPlayerV26(run.player.statuses!, run.playerCcImmunityUntil, {
      type: 'burn', baseChance: 0.5, sourceLevel: 85, playerLevel: 85, playerStatusResist: 0,
      playerInvuln: false, hitDamage: 500, durationTicks: 240, sourceLabel: 'test',
      currentTick: until - 1, cleanseImmunityUntil: until,
    }, rng);
    expect(blocked.blockedReason).toBe('cleanse_immunity');
    expect(rng.getState()).toBe(sBefore); // 0 PRNG!

    const allowed = applyStatusToPlayerV26(run.player.statuses!, run.playerCcImmunityUntil, {
      type: 'burn', baseChance: 1.0, sourceLevel: 85, playerLevel: 85, playerStatusResist: 0,
      playerInvuln: false, hitDamage: 500, durationTicks: 240, sourceLabel: 'test',
      currentTick: until, cleanseImmunityUntil: until,
    }, rng);
    expect(allowed.applied).toBe(true);

    // Arena & DeathTower ban cleanse immunity
    const arenaProfile = createStarterProfile(world.gearPool, 'weapon_master');
    arenaProfile.level = 85;
    const arenaRun = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: arenaProfile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 34914,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 34,
    });
    expect(arenaRun.useCleanseImmunityV34()).toBe(false);
    expect(applyCleanseImmunityV34([], 10, { isDeathTower: true }).allowed).toBe(false);
  });

  it('caps Poison at 10 instances (10/11 eviction tie-breakers) and prevents double-counting statusTargetBonusPct vs bleedingTargetBonusPct', () => {
    const statuses: ActiveStatusInstance[] = [];
    for (let i = 0; i < MAX_POISON_INSTANCES_V34; i++) {
      insertPoisonInstanceWithCapV34(statuses, {
        type: 'poison', displayName: '中毒', remainingTicks: i === 3 ? 100 : 300,
        tickTimer: 30, stacks: 1, damagePerTick: 100 + i, remainingTriggers: 0, sourceElem: null, inflictedTick: i * 2,
      });
    }
    expect(statuses).toHaveLength(10);

    // 11th evicts shortest remaining (i=3 -> 100t, dmg 103)
    insertPoisonInstanceWithCapV34(statuses, {
      type: 'poison', displayName: '中毒', remainingTicks: 300, tickTimer: 30, stacks: 1,
      damagePerTick: 999, remainingTriggers: 0, sourceElem: null, inflictedTick: 50,
    });
    expect(statuses).toHaveLength(10);
    expect(statuses.some((s) => s.damagePerTick === 103)).toBe(false);

    // 12th ties on remaining=300 -> evicts earliest inflictedTick (i=0 -> tick 0, dmg 100)
    insertPoisonInstanceWithCapV34(statuses, {
      type: 'poison', displayName: '中毒', remainingTicks: 300, tickTimer: 30, stacks: 1,
      damagePerTick: 1000, remainingTriggers: 0, sourceElem: null, inflictedTick: 51,
    });
    expect(statuses).toHaveLength(10);
    expect(statuses.some((s) => s.damagePerTick === 100)).toBe(false);

    // 10 poison instances count ONCE; bleedingTargetBonusPct + statusTargetBonusPct.bleeding never double-count!
    statuses.push({
      type: 'bleeding', displayName: '出血', remainingTicks: 240, tickTimer: 30, stacks: 5,
      damagePerTick: 50, remainingTriggers: 0, sourceElem: null,
    });
    const buffs = [
      { bleedingTargetBonusPct: 25, statusTargetBonusPct: { bleeding: 25, poison: 18 } },
      { bleedingTargetBonusPct: 20 },
    ];
    expect(computeStatusTargetBonusPctV34(statuses, buffs)).toBe(43);
    expect(collectStatusTargetBonusRatiosV34(statuses, buffs)).toEqual([0.25, 0.18]);
  });
});

describe('WS-D D4 · 13th Status (Confusion), Dual-Engine Reversal/Whiff & 30/60/120/144Hz Determinism', () => {
  it('registers confusion across all maps while keeping ALL_TWELVE_STATUS_TYPES untouched, reverses player movement only, and rolls 35% enemy whiff on combat RNG', () => {
    expect(ALL_TWELVE_STATUS_TYPES).toHaveLength(12);
    expect(VISUAL_TWELVE_STATUS_TYPES).toHaveLength(12);
    expect(ALL_THIRTEEN_STATUS_TYPES_V34).toHaveLength(13);
    expect(ALL_THIRTEEN_STATUS_TYPES_V34[12]).toBe('confusion');
    expect(STATUS_DEFAULT_DURATION_TICKS.confusion).toBe(CONFUSION_ENEMY_DURATION_TICKS_V34);
    expect(STATUS_DISPLAY_NAMES.confusion).toBe('混乱');
    expect(STATUS_DISPLAY_NAMES_CN.confusion).toBe('混乱');
    expect(STATUS_VISUAL_CATALOG.confusion.label).toBe('混乱');

    expect(lookupEnemyConfusionSourceV34('boss_piper_pete', false)?.durationTicks).toBe(CONFUSION_PLAYER_DURATION_TICKS_V34);
    expect(lookupEnemyConfusionSourceV34('boss_lotus_apostle', false)?.durationTicks).toBe(CONFUSION_PLAYER_DURATION_TICKS_V34);
    expect(lookupEnemyConfusionSourceV34('boss_delezie_phantom', false)?.durationTicks).toBe(CONFUSION_PLAYER_DURATION_TICKS_V34);
    expect(lookupEnemyConfusionSourceV34('boss_piper_pete', true)).toBeNull(); // excluded from Arena!

    expect(applyConfusionToMovementVectorV34(1, 1, true)).toEqual({ dx: -1, dy: -1 });
    const cRng = new SeededPRNG(12345);
    const s0 = cRng.getState();
    expect(rollConfusedEnemyWhiffV34(false, cRng)).toBe(false);
    expect(cRng.getState()).toBe(s0); // 0 PRNG when not confused!
    let whiffs = 0;
    for (let i = 0; i < 600; i++) if (rollConfusedEnemyWhiffV34(true, cRng)) whiffs++;
    expect(whiffs).toBeGreaterThan(165);
    expect(whiffs).toBeLessThan(255);

    // Live player movement reversal under confusion in BOTH Dojo & Dungeon (guard & struggle untouched!)
    for (const mode of ['dojo', 'dungeon'] as const) {
      const dojo = mode === 'dojo' ? makeDojoDummy('weapon_master', 'dojo_goblin_light', 34920) : null;
      const dung = mode === 'dungeon' ? makeDungeonSingleEnemy('weapon_master', 34920) : null;
      const eng = dojo ?? dung!.run;
      eng.player.x = 500;
      eng.player.y = 390;
      eng.player.facing = 1;
      eng.player.statuses = [{
        type: 'confusion', displayName: '混乱', remainingTicks: 60, tickTimer: 30,
        stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null,
      }];
      // Holding right moves LEFT under confusion!
      eng.step({ ...EMPTY, right: true, down: true });
      expect(eng.player.x, `${mode} right moves left`).toBeLessThan(500);
      expect(eng.player.y, `${mode} down moves up`).toBeLessThan(390);

      // Guard still uses real facing & raw back direction (not reversed!)
      eng.player.facing = 1;
      eng.step({ ...EMPTY, left: true, space: true });
      expect(eng.player.state, `${mode} back+space guard unaffected by confusion`).toBe('guard');
    }

    // Player confusion duration cap = 60t
    const pSt: ActiveStatusInstance[] = [];
    applyStatusToPlayerV26(pSt, {}, {
      type: 'confusion', baseChance: 1, sourceLevel: 85, playerLevel: 85, playerStatusResist: 0,
      playerInvuln: false, hitDamage: 100, durationTicks: 240, sourceLabel: '迷笛使', currentTick: 10,
    }, new SeededPRNG(1));
    expect(pSt[0]!.remainingTicks).toBe(CONFUSION_PLAYER_DURATION_TICKS_V34);
  });

  it('guarantees bit-exact 30/60/120/144Hz determinism across status/shatter/DR/buildup/confusion and 0-bit sensitivity to loot/vfx RNG perturbation', () => {
    const scriptAt = (tick: number): RawInputState => {
      if (tick === 2) return { ...EMPTY, quickSlots: { D: true } };  // asura_d -> freeze
      if (tick === 28) return { ...EMPTY, quickSlots: { F: true } }; // asura_f -> burn (shatter!)
      if (tick === 60) return { ...EMPTY, right: true };
      if (tick === 65) return { ...EMPTY, attack: true };
      if (tick === 80) return { ...EMPTY, quickSlots: { Q: true } }; // petrify
      return EMPTY;
    };

    const runDojoAtHz = (hz: 30 | 60 | 120 | 144, perturbAuxRng: boolean) => {
      const sim = makeDojoDummy('asura', 'dojo_void_ferman', 34999);
      sim.enemy.statuses.push({
        type: 'confusion', displayName: '混乱', remainingTicks: 240, tickTimer: 30,
        stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null,
      });
      const frameDt = 1 / hz;
      let acc = 0;
      const tickHashes: string[] = [];
      while (sim.tick < 120) {
        acc += frameDt;
        if (perturbAuxRng) {
          sim.rng.vfx.nextFloat();
          sim.rng.loot.nextInt(0, 9999);
        }
        while (acc >= FIXED_DT - 1e-9 && sim.tick < 120) {
          sim.step(scriptAt(sim.tick + 1));
          tickHashes.push(sim.computeStateHash());
          acc -= FIXED_DT;
        }
      }
      return {
        finalHash: sim.computeStateHash(),
        tickHashes,
        enemyHp: sim.enemy.hp,
        combatRng: sim.rng.combat.getState(),
      };
    };

    const base60 = runDojoAtHz(60, false);
    for (const hz of [30, 120, 144] as const) {
      expect(runDojoAtHz(hz, false), `dojo ${hz}Hz`).toEqual(base60);
    }
    // Perturbing rng.vfx AND rng.loot has 0-bit impact on Dojo combat state hash!
    expect(runDojoAtHz(60, true)).toEqual(base60);

    // Dungeon 30/60/120/144Hz determinism & vfx perturbation isolation
    const runDungeonAtHz = (hz: 30 | 60 | 120 | 144, perturbVfx: boolean) => {
      const { run, enemy } = makeDungeonSingleEnemy('asura', 34998);
      enemy.statuses.push(makeFrozenStatus(180));
      const frameDt = 1 / hz;
      let acc = 0;
      const tickHashes: string[] = [];
      while (run.tick < 100) {
        acc += frameDt;
        if (perturbVfx) run.rng.vfx.nextFloat();
        while (acc >= FIXED_DT - 1e-9 && run.tick < 100) {
          run.step(scriptAt(run.tick + 1));
          tickHashes.push(run.computeArenaStateHash());
          acc -= FIXED_DT;
        }
      }
      return {
        finalHash: run.computeArenaStateHash(),
        tickHashes,
        enemyHp: enemy.hp,
        combatRng: run.rng.combat.getState(),
      };
    };

    const d60 = runDungeonAtHz(60, false);
    for (const hz of [30, 120, 144] as const) {
      expect(runDungeonAtHz(hz, false), `dungeon ${hz}Hz`).toEqual(d60);
    }
    expect(runDungeonAtHz(60, true)).toEqual(d60);
  });

  it('routes profession callbacks applyStatusToEnemy & dealDerivedDamage through resolveFreezeShatterV34, splash/kill & toughness shred in BOTH Dojo and Dungeon', () => {
    // 1. Dojo applyStatusToEnemy: burn onto frozen target -> Path 1 ice_fire_melt (no freeze+burn coexistence!) +15 shred;
    //    immobilize onto anchored active boss -> +20 toughness shred (not dropped!)
    const dojo = makeDojoDummy('asura', 'dojo_void_ferman', 34950);
    dojo.enemy.def = { ...dojo.enemy.def, statusResist: 0, statusResistByType: { burn: 0, immobilize: 0 } };
    dojo.enemy.statuses = [makeFrozenStatus(150)];
    const dojoToughBeforeShatter = dojo.enemy.toughness.current;
    const dojoCb = (dojo as unknown as {
      buildProfessionCallbacksV27: () => {
        applyStatusToEnemy: (t: { uid: number }, type: string, dur: number, power: number, label: string) => void;
        dealDerivedDamage: (strike: Record<string, unknown>, t: { uid: number }) => boolean;
      };
    }).buildProfessionCallbacksV27();
    dojoCb.applyStatusToEnemy({ uid: 1 }, 'burn', 180, 120, '炎阵');
    expect(dojo.enemy.statuses.some((s) => s.type === 'freeze' || s.type === 'burn')).toBe(false);
    expect(dojo.events.some((ev) => ev.type === 'shatter_reaction' && ev.vfxType === 'ice_fire_melt' && ev.radiusPx === 120)).toBe(true);
    expect(dojo.enemy.toughness.current).toBe(dojoToughBeforeShatter - 15);

    const dojoToughBeforeImm = dojo.enemy.toughness.current;
    dojoCb.applyStatusToEnemy({ uid: 1 }, 'immobilize', 90, 0, '玄武擒拿');
    expect(dojo.enemy.statuses.some((s) => s.type === 'immobilize')).toBe(false);
    expect(dojo.enemy.toughness.current).toBe(dojoToughBeforeImm - 20);

    // Dojo dealDerivedDamage (pure fire direct hit without statusInflict) -> Path 2 fire_melt +10 shred!
    dojo.tick += 1;
    dojo.events.length = 0;
    dojo.enemy.statuses = [makeFrozenStatus(90)];
    const dojoToughBeforeFire = dojo.enemy.toughness.current;
    dojoCb.dealDerivedDamage(
      {
        sourceSkillId: 'exorcist_q',
        label: '炎符直击',
        damage: 1000,
        poiseDamage: 0,
        element: 'fire',
        facing: 1,
        countsAsDirectHit: true,
      },
      { uid: 1 },
    );
    expect(isTargetFrozenOrPetrified(dojo.enemy.statuses)).toBe(false);
    expect(dojo.events.some((ev) => ev.type === 'shatter_reaction' && ev.vfxType === 'fire_melt' && ev.radiusPx === 0)).toBe(true);
    expect(dojo.enemy.toughness.current).toBe(dojoToughBeforeFire - 10);

    // 2. Dungeon applyStatusToEnemy & dealDerivedDamage: ice_fire_melt + 120px splash kill + anchored boss +20 shred + pure-fire derived melt
    const { run, enemy } = makeDungeonSingleEnemy('asura', 34951);
    enemy.def = {
      ...enemy.def,
      tier: 'boss',
      anchored: true,
      statusResist: 0,
      statusResistByType: { burn: 0, immobilize: 0 },
    };
    enemy.toughness = createToughnessState(200, 3.5, 2.0, 100);
    enemy.statuses = [makeFrozenStatus(150)];
    const neighbor = {
      ...structuredClone(enemy),
      uid: enemy.uid + 1,
      x: enemy.x + 115,
      hp: 1,
      statuses: [],
      toughness: createToughnessState(80, 3.5, 2.0, 9999),
    };
    run.enemies.push(neighbor);

    const dungCb = (run as unknown as {
      buildProfessionCallbacksV27: () => {
        applyStatusToEnemy: (t: { uid: number }, type: string, dur: number, power: number, label: string) => void;
        dealDerivedDamage: (strike: Record<string, unknown>, t: { uid: number }) => boolean;
      };
    }).buildProfessionCallbacksV27();

    const dToughBefore = enemy.toughness.current;
    dungCb.applyStatusToEnemy(enemy, 'burn', 180, 120, '炎阵');
    expect(enemy.statuses.some((s) => s.type === 'freeze' || s.type === 'burn')).toBe(false);
    expect(run.events.some((ev) => ev.type === 'shatter_reaction' && ev.vfxType === 'ice_fire_melt' && ev.radiusPx === 120)).toBe(true);
    expect(enemy.toughness.current).toBe(dToughBefore - 15);
    expect(run.enemies.some((en) => en.uid === neighbor.uid)).toBe(false); // 115px splash killed & flushed cleanly!

    const dToughBeforeImm = enemy.toughness.current;
    dungCb.applyStatusToEnemy(enemy, 'immobilize', 90, 0, '玄武擒拿');
    expect(enemy.statuses.some((s) => s.type === 'immobilize')).toBe(false);
    expect(enemy.toughness.current).toBe(dToughBeforeImm - 20);

    run.tick += 1;
    run.events.length = 0;
    enemy.statuses = [makeFrozenStatus(90)];
    const dToughBeforeFire = enemy.toughness.current;
    dungCb.dealDerivedDamage(
      {
        sourceSkillId: 'exorcist_q',
        label: '炎符直击',
        damage: 1000,
        poiseDamage: 0,
        element: 'fire',
        facing: 1,
        countsAsDirectHit: true,
      },
      enemy,
    );
    expect(isTargetFrozenOrPetrified(enemy.statuses)).toBe(false);
    expect(run.events.some((ev) => ev.type === 'shatter_reaction' && ev.vfxType === 'fire_melt' && ev.radiusPx === 0)).toBe(true);
    expect(enemy.toughness.current).toBe(dToughBeforeFire - 10);
  });
});
