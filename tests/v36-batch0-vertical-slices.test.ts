import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BATCH0_BELL_KEEPER_OVERRIDES,
  BATCH0_WM_DRAW_SWORD_EX,
  CombatSimulation,
  CURRENT_WEAPON_RULES,
  DungeonRunEngine,
  FIXED_DT,
  MAX_SUPPORTED_WEAPON_RULES,
  SKILL_MODIFIER_PIPELINE_V36,
  allocateUniversalSkillSp,
  assignSkillToHotbarSlotV36,
  compileSkillModifierPipelineV36,
  createEmptyHotbarPageMap,
  createEmptyRawInput,
  createStarterProfile,
  deriveSisterClassPack,
  getSkillBuildBudgetUsage,
  getUniversalSkillSpLevel,
  getVisibleSkillCatalog,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  migrateProfileToHotbarLayoutV36,
  projectClassPackForRules,
  resolveEffectiveEmptyShortcuts,
  resolveEffectiveHotbarLayout,
  switchActiveLineageClass,
  validateSkillFormSpecV36,
  validateV36SkillFormsRegistry,
  type ClassId,
  type CombatEvent,
  type DoorDirection,
  type HotbarLayoutV36,
  type PlayerCampaignProfile,
  type RawInputState,
  type SkillFormSpecV36,
  type SimulationConfigData,
  type WeaponSubType,
} from '@core/index';
import { basicActions } from '@core/basicActions';
import { CombatPhrase } from '@core/combatPhrases';
import { measureEquipment } from '@core/gearReview';
import { castOptions } from '@core/skillRhythm';
import { cooldownRate, playLevel, powerRate, resetTraining, trainingSpent } from '@core/skillTraining';
import { DELIVERED_V36_SKILL_ICONS, V36_SKILL_ICON_FALLBACK_MAP, iconURL } from '@render/worldLooks';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function emptyLayout(): HotbarLayoutV36 {
  return {
    layoutVersion: 1,
    pageA: createEmptyHotbarPageMap(),
    pageB: createEmptyHotbarPageMap(),
    followActiveOptions: false,
  };
}

function stepInput(slot?: string, extra?: Partial<RawInputState>): RawInputState {
  return {
    ...EMPTY,
    ...(extra ?? {}),
    quickSlots: slot ? { [slot]: true, ...(extra?.quickSlots ?? {}) } : (extra?.quickSlots ?? {}),
  };
}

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

function findWeaponBySubType(sub: WeaponSubType) {
  const w = coreData.weapons.find((item) => item.weaponSubType === sub);
  if (!w) throw new Error(`Missing weapon for subtype ${sub}`);
  return w;
}

function makeDojoSim(
  job: ClassId,
  rules: 35 | 36 = 36,
  seed = 20263690,
  opts?: { targetId?: string; weaponSubType?: WeaponSubType; zeroCrit?: boolean; data?: SimulationConfigData; revision?: 2 | 3 | 4 },
): CombatSimulation {
  const sim = new CombatSimulation(opts?.data ?? coreData, seed, rules, false, opts?.revision);
  sim.switchClass(job);
  if (opts?.targetId) sim.spawnTarget(opts.targetId);
  if (opts?.weaponSubType) {
    sim.weapon = findWeaponBySubType(opts.weaponSubType);
  }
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
  sim.aiAttackEnabled = false;
  sim.player.x = 400;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.player.mp = sim.player.maxMp;
  sim.player.colorlessCubes = 500;
  sim.enemy.x = 520;
  sim.enemy.y = 390;
  sim.enemy.hp = 18_000_000;
  sim.enemy.maxHp = 18_000_000;
  return sim;
}

function makeDungeonEngine(
  profile: PlayerCampaignProfile,
  rules: 35 | 36 = 36,
  extra?: Partial<ConstructorParameters<typeof DungeonRunEngine>[0]>,
  preserveEnemies = false,
): DungeonRunEngine {
  const eng = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    dungeon: m1Data.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: 20263691,
    weaponRules: rules,
    ...extra,
  });
  if (!preserveEnemies && eng.enemies.length > 0) {
    const foe = eng.enemies[0]!;
    eng.enemies.splice(1);
    foe.hp = 18_000_000;
    foe.maxHp = 18_000_000;
    foe.x = eng.player.x + 120;
    foe.y = eng.player.y;
    foe.aiCooldownTicks = 99999;
    foe.def = { ...foe.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  }
  eng.player.mp = eng.player.maxMp;
  return eng;
}

function stepUntilIdle(
  engine: { player: { state: string }; step: (i: RawInputState) => CombatEvent[] },
  maxTicks = 180,
): CombatEvent[] {
  const all: CombatEvent[] = [];
  for (let i = 0; i < maxTicks; i++) {
    all.push(...engine.step(EMPTY));
    if (engine.player.state === 'idle') break;
  }
  return all;
}

function feedManualCommand(
  engine: { step: (i: RawInputState) => CombatEvent[] },
  dirs: Array<'left' | 'right' | 'up' | 'down'>,
  finalBtn: 'attack' | 'skillZ' | 'jump' | 'space',
  holdFinalTicks = 1,
): CombatEvent[] {
  const evs: CombatEvent[] = [];
  for (const d of dirs) {
    evs.push(...engine.step({ ...EMPTY, [d]: true }));
    evs.push(...engine.step(EMPTY));
  }
  for (let t = 0; t < holdFinalTicks; t++) {
    evs.push(...engine.step({ ...EMPTY, [finalBtn]: true }));
  }
  return evs;
}

// ============================================================================
// SLICE A · 剑岚 (weapon_master) — A-1 .. A-5
// ============================================================================

describe('V36 Batch 0 · Slice A: Weapon Master (weapon_master) End-to-End Vertical Slice', () => {
  it('A-0: preserves CURRENT_WEAPON_RULES=36 / MAX=36, loads 4 validated extensions invisibly to rules=35 without mutating historical pack', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);
    expect(() => validateV36SkillFormsRegistry()).not.toThrow();

    const rawPackRef = coreData.classPacks.weapon_master.skills;
    expect(rawPackRef).toHaveLength(14);
    expect(coreData.v36SkillExtensions?.weapon_master?.map((s) => s.id)).toEqual([
      'wm_flowing_stance',
      'wm_draw_sword_ex',
      'wm_heart_piercer',
      'wm_instant_flash',
    ]);

    const r35 = getVisibleSkillCatalog('weapon_master', 35);
    const r36 = getVisibleSkillCatalog('weapon_master', 36);
    const r35Again = getVisibleSkillCatalog('weapon_master', 35);
    expect(r35).toHaveLength(14);
    expect(r36).toHaveLength(18);
    expect(r35Again).toHaveLength(14);
    expect(r35.some((s) => s.id === 'wm_draw_sword_ex')).toBe(false);
    expect(r36.some((s) => s.id === 'wm_draw_sword_ex')).toBe(true);
    expect(coreData.classPacks.weapon_master.skills).toBe(rawPackRef);
    expect(coreData.classPacks.weapon_master.skills).toHaveLength(14);

    // Negative gate: undeclared compositePhases with keepStaticTimelineHits + charge + projectile must throw
    const badSpec: SkillFormSpecV36 = {
      ...BATCH0_WM_DRAW_SWORD_EX,
      compositePhases: undefined,
    };
    expect(() => validateSkillFormSpecV36('bad_draw_ex', badSpec)).toThrow(/compositePhases/);

    // V36 extension skills reusing legacy slotKeys ('G'/'A') MUST NOT collide with legacy core14 heuristics:
    const extFlow = r36.find((s) => s.id === 'wm_flowing_stance')!;
    const extDraw = r36.find((s) => s.id === 'wm_draw_sword_ex')!;
    expect(playLevel(extFlow, 36)).toBe(20); // Must stay Lv.20, NOT early-preview Lv.3!
    for (const sub of ['lightsabre', 'katana', 'short_sword', 'zanbato', 'bludgeon'] as const) {
      expect(castOptions(extDraw, sub, 'weapon_master', 36).repeat).toBe(false);
    }
    const forceLoadout = { job: 'weapon_master' as const, book: undefined, form: 'force' as const, slot: 'G' };
    const flowLoadout = { job: 'weapon_master' as const, book: undefined, form: 'flow' as const, slot: 'G' };
    expect(powerRate(forceLoadout, extDraw)).toBe(1);
    expect(cooldownRate(flowLoadout, extDraw)).toBe(1);
    const phrase = new CombatPhrase();
    const dummyActor = { hp: 1000, maxHp: 1000, mp: 1000, maxMp: 1000, cooldowns: {} };
    expect(phrase.contact('weapon_master', extFlow, 10, 10, dummyActor, 36)).toBeUndefined();
    expect(phrase.count(10)).toBe(0);
    expect(phrase.contact('weapon_master', extDraw, 20, 20, dummyActor, 36)).toBeUndefined();
    expect(phrase.count(20)).toBe(0);
  });

  it.each([2,3] as const)('A-1: Draw Sword EX contact ownership, charge and weapon traits (revision %i)', (revision) => {
    const legacy = revision===2;
    const closeHits = legacy?3:1;
    const extDrawEx = coreData.v36SkillExtensions!.weapon_master!.find((s) => s.id === 'wm_draw_sword_ex')!;
    const templateSnapBefore = JSON.stringify(extDrawEx);

    const layout = emptyLayout();
    layout.pageA.A = 'wm_draw_sword_ex';

    const runDojoDraw = (sub: WeaponSubType, holdTicks: number) => {
      const sim = makeDojoSim('weapon_master', 36, 360101, {
        targetId: 'dojo_void_ferman',
        weaponSubType: sub, revision,
        zeroCrit: true,
      });
      sim.setHotbarLayout(layout);
      const hp0 = sim.enemy.hp;
      const hitEvs: CombatEvent[] = [];
      let maxSaEnd = 0;
      for (let t = 0; t < holdTicks; t++) {
        hitEvs.push(...sim.step(stepInput('A')).filter((e) => e.type === 'hit' || e.type === 'counter'));
        if (sim.player.activeSkill?.timeline.superArmorTicks) {
          maxSaEnd = Math.max(maxSaEnd, sim.player.activeSkill.timeline.superArmorTicks[1]);
        }
      }
      for (let t = 0; t < 90; t++) {
        hitEvs.push(...sim.step(EMPTY).filter((e) => e.type === 'hit' || e.type === 'counter'));
        if (sim.player.activeSkill?.timeline.superArmorTicks) {
          maxSaEnd = Math.max(maxSaEnd, sim.player.activeSkill.timeline.superArmorTicks[1]);
        }
      }
      return {
        totalDmg: hp0 - sim.enemy.hp,
        hits: hitEvs.map((e) => e.value ?? 0),
        directHitSum: hitEvs.reduce((sum, e) => sum + (e.value ?? 0), 0),
        hitCount: hitEvs.length,
        statuses: sim.enemy.statuses.map((s) => s.type),
        maxSaEnd,
        poiseBrokenOrReduced: sim.enemy.toughness.max - sim.enemy.toughness.current,
      };
    };

    // The old 35/65 split hit one target three times. A revision 3 melee target takes the entire slash once.
    const baseInstant = runDojoDraw('katana', 1);
    expect(baseInstant.hitCount).toBe(closeHits);
    const meleeShare = baseInstant.hits[0]! / baseInstant.directHitSum;
    if(legacy){
      expect(meleeShare).toBeGreaterThan(0.34);
      expect(meleeShare).toBeLessThan(0.36);
    }else expect(meleeShare).toBe(1);
    expect(baseInstant.statuses).toContain('bleeding');
    expect(baseInstant.totalDmg).toBeGreaterThan(baseInstant.directHitSum); // Katana bleed DoT ticked!

    // 2. 12t charge (hold past rawTick 10 + 12t = ~24t): BOTH static melee AND sword wave amplify 1.24x!
    const baseCharged = runDojoDraw('katana', 25);
    expect(baseCharged.hitCount).toBe(closeHits);
    expect(baseCharged.hits[0]! / baseInstant.hits[0]!).toBeCloseTo(1.24, 1);
    expect(baseCharged.directHitSum / baseInstant.directHitSum).toBeCloseTo(1.24, 1);

    // 3. Zanbato: instant 1.05x vs 14t charged 1.38x (ratio 1.38/1.05 ≈ 1.314) + extraSuperArmor [1, 34]
    const zanInstant = runDojoDraw('zanbato', 1);
    const zanCharged = runDojoDraw('zanbato', 32);
    expect(zanInstant.hitCount).toBe(closeHits);
    expect(zanCharged.hitCount).toBe(closeHits);
    expect(zanCharged.maxSaEnd).toBe(34);
    expect(zanCharged.hits[0]! / zanInstant.hits[0]!).toBeCloseTo(1.38 / 1.05, 1);
    expect(zanCharged.directHitSum / zanInstant.directHitSum).toBeCloseTo(1.38 / 1.05, 1);
    expect(zanCharged.totalDmg / zanInstant.totalDmg).toBeCloseTo(1.38 / 1.05, 1);

    // Historical short sword emitted four extra hits, also excluded in revision 3.
    const ssRes = runDojoDraw('short_sword', 1);
    expect(ssRes.hitCount).toBe(legacy?5:1);

    // 5. Lightsabre: faster wave + electrocution status
    const lsRes = runDojoDraw('lightsabre', 1);
    expect(lsRes.hitCount).toBe(closeHits);
    expect(lsRes.statuses).toContain('electrocution');

    // 6. Bludgeon: stun + 1.3x poise damage (higher toughness shred than katana)
    const blRes = runDojoDraw('bludgeon', 1);
    expect(blRes.hitCount).toBe(closeHits);
    expect(blRes.poiseBrokenOrReduced).toBeGreaterThan(baseInstant.poiseBrokenOrReduced);

    // 7. Dual-Engine Parity on DungeonRunEngine: instant vs 12t charge (1.24x) & Zanbato 14t charge (1.38x)!
    const runDungeonDraw = (sub: WeaponSubType, holdTicks: number) => {
      const prof = makeProfile('weapon_master');
      const wGear = m1Data.gearPool.find((g) => g.slot === 'weapon' && g.weaponSubType === sub);
      if (wGear) {
        const inst = instantiateGear(wGear, `batch0_wm_${sub}`);
        prof.inventory.push(inst);
        prof.equipped.weapon = inst;
      }
      prof.hotbarPages = { weapon_master: { 0: layout } };
      const eng = makeDungeonEngine(prof, 36, {isReplayPlayback:legacy,v36CombatRevision:revision});
      eng.enemies[0]!.hp = 18_000_000;
      eng.enemies[0]!.maxHp = 18_000_000;
      const hits: number[] = [];
      for (let t = 0; t < holdTicks; t++) {
        for (const ev of eng.step(stepInput('A'))) {
          if (ev.type === 'hit' || ev.type === 'counter') hits.push(ev.value ?? 0);
        }
      }
      for (let t = 0; t < 90; t++) {
        for (const ev of eng.step(EMPTY)) {
          if (ev.type === 'hit' || ev.type === 'counter') hits.push(ev.value ?? 0);
        }
      }
      return { hits, directHitSum: hits.reduce((a, b) => a + b, 0) };
    };
    const engKatInstant = runDungeonDraw('katana', 1);
    const engKatCharged = runDungeonDraw('katana', 25);
    expect(engKatInstant.hits).toHaveLength(closeHits);
    expect(engKatCharged.hits).toHaveLength(closeHits);
    expect(engKatCharged.directHitSum / engKatInstant.directHitSum).toBeCloseTo(1.24, 1);

    const engZanInstant = runDungeonDraw('zanbato', 1);
    const engZanCharged = runDungeonDraw('zanbato', 32);
    expect(engZanInstant.hits).toHaveLength(closeHits);
    expect(engZanCharged.hits).toHaveLength(closeHits);
    expect(engZanCharged.directHitSum / engZanInstant.directHitSum).toBeCloseTo(1.38 / 1.05, 1);

    // Zero mutation of shared extension JSON template
    expect(JSON.stringify(extDrawEx)).toBe(templateSnapBefore);
  });

  for (const revision of [3,4] as const) it('A-2: heart piercer and instant flash budgets, reaction and trigger timing / '+revision, () => {
    const old=revision===3;
    // --- Part 1: Heart Piercer (wm_heart_piercer) ---
    const layoutHp = emptyLayout();
    layoutHp.pageB.W = 'wm_heart_piercer';

    const runHeartPiercer = (earlyTriggerAtTick: number | null, useManualTrigger = false) => {
      const sim = makeDojoSim('weapon_master', 36, 360201, {
        targetId: 'dojo_goblin_light',
        weaponSubType: 'katana',
        zeroCrit: true,revision,
      });
      sim.enemy.x = sim.player.x + 280; // inside [20, 440]
      sim.setHotbarLayout(layoutHp);
      // Switch to Page B
      sim.step(stepInput(undefined, { hotbarPageToggle: true }));
      sim.step(EMPTY);
      const hp0 = sim.enemy.hp;
      const hits: Array<{ tick: number; value: number }> = [];
      let immobDuration = 0;
      const ev0 = sim.step(stepInput('W'));
      for (const e of ev0) if (e.type === 'hit' || e.type === 'counter') hits.push({ tick: sim.tick, value: e.value ?? 0 });
      for (let t = 1; t <= 60; t++) {
        let evs: CombatEvent[];
        if (earlyTriggerAtTick !== null && t === earlyTriggerAtTick) {
          evs = useManualTrigger
            ? feedManualCommand(sim, ['up', 'right'], 'space')
            : sim.step(stepInput('W'));
        } else {
          evs = sim.step(EMPTY);
        }
        for (const e of evs) {
          if (e.type === 'hit' || e.type === 'counter') hits.push({ tick: sim.tick, value: e.value ?? 0 });
        }
        const imm = sim.enemy.statuses.find((s) => s.type === 'immobilize');
        if (imm && imm.remainingTicks > immobDuration) immobDuration = imm.remainingTicks;
      }
      return { totalDmg: hp0 - sim.enemy.hp, hits, immobDuration };
    };

    const hpAuto = runHeartPiercer(null);
    const hpEarlyKey = runHeartPiercer(old?22:31, false);
    const hpEarlyCmd = runHeartPiercer(old?22:31, true);

    const cuts=old?1:6;
    for(const run of [hpAuto,hpEarlyKey,hpEarlyCmd]){
      expect(run.hits).toHaveLength(cuts+1);
      expect(new Set(run.hits.map(h=>h.tick)).size).toBe(cuts+1);
    }
    const slashes=hpAuto.hits.slice(0,cuts).reduce((sum,h)=>sum+h.value,0);
    expect(hpAuto.totalDmg / slashes).toBeCloseTo(7100 / 2680, 1);
    expect(hpEarlyKey.totalDmg).toBe(hpAuto.totalDmg);
    expect(hpEarlyKey.hits[cuts]!.tick).toBeLessThan(hpAuto.hits[cuts]!.tick);
    expect(hpEarlyCmd.hits[cuts]!.tick).toBeLessThan(hpAuto.hits[cuts]!.tick);
    expect(hpAuto.immobDuration).toBeGreaterThanOrEqual(16);
    expect(hpAuto.immobDuration).toBeLessThanOrEqual(18);

    // --- Part 2: Instant Flash (wm_instant_flash) ---
    const layoutIf = emptyLayout();
    layoutIf.pageB.E = 'wm_instant_flash';

    const runInstantFlash = (earlyAt: number | null) => {
      const sim = makeDojoSim('weapon_master', 36, 360202, {
        targetId: 'dojo_goblin_light',
        weaponSubType: 'lightsabre',
        zeroCrit: true,revision,
      });
      const startX = 320;
      sim.player.x = startX;
      sim.enemy.x = startX + 415; // Exact 415px edge-of-path target!
      sim.setHotbarLayout(layoutIf);
      sim.step(stepInput(undefined, { hotbarPageToggle: true }));
      sim.step(EMPTY);
      const hp0 = sim.enemy.hp;
      const hits: Array<{ tick: number; value: number }> = [];
      let immobDuration = 0;
      sim.step(stepInput('E'));
      for (let t = 1; t <= 60; t++) {
        const evs = earlyAt !== null && t === earlyAt ? sim.step(stepInput('E')) : sim.step(EMPTY);
        for (const e of evs) {
          if (e.type === 'hit' || e.type === 'counter') hits.push({ tick: sim.tick, value: e.value ?? 0 });
        }
        const imm = sim.enemy.statuses.find((s) => s.type === 'immobilize');
        if (imm && imm.remainingTicks > immobDuration) immobDuration = imm.remainingTicks;
      }
      return {
        dashPx: sim.player.x - startX,
        totalDmg: hp0 - sim.enemy.hp,
        hits,
        immobDuration,
      };
    };

    const ifAuto = runInstantFlash(null);
    const ifEarly = runInstantFlash(old?24:34);
    expect(ifAuto.dashPx).toBeGreaterThanOrEqual(259);
    expect(ifAuto.dashPx).toBeLessThanOrEqual(263);
    // Keep the original 8000% total and 415 px coverage in both revisions.
    expect(ifAuto.hits).toHaveLength(old?4:7);
    expect(ifEarly.hits).toHaveLength(old?4:7);
    expect(ifAuto.totalDmg / ifAuto.hits[0]!.value).toBeCloseTo(8000 / 2240, 1);
    expect(ifEarly.totalDmg).toBe(ifAuto.totalDmg);
    expect(ifEarly.hits.at(-1)!.tick).toBeLessThan(ifAuto.hits.at(-1)!.tick);
    if(!old)expect(new Set(ifAuto.hits.map(h=>h.tick)).size).toBe(7);
    expect(ifAuto.immobDuration).toBeGreaterThanOrEqual(20);
    expect(ifAuto.immobDuration).toBeLessThanOrEqual(22);

    // Dual-engine parity for Instant Flash on DungeonRunEngine
    const profIf = makeProfile('weapon_master');
    profIf.hotbarPages = { weapon_master: { 0: layoutIf } };
    const engIf = makeDungeonEngine(profIf,36,{v36CombatRevision:revision,isReplayPlayback:old});
    engIf.player.x = 300;
    engIf.enemies[0]!.x = 715; // +415px
    engIf.step(stepInput(undefined, { hotbarPageToggle: true }));
    engIf.step(EMPTY);
    let engIfHits = 0;
    engIf.step(stepInput('E'));
    for (let t = 0; t < 60; t++) {
      engIfHits += engIf.step(EMPTY).filter((e) => e.type === 'hit' || e.type === 'counter').length;
    }
    expect(engIf.player.x - 300).toBeGreaterThanOrEqual(259);
    expect(engIf.player.x - 300).toBeLessThanOrEqual(263);
    expect(engIfHits).toBe(old?4:7);
  });

  it('A-2b: wm_flowing_stance independent 24t SA stance + legacy entry + X/C/Z/Space 4 branches & all 5 weapon traits', () => {
    const layout = emptyLayout();
    layout.pageA.A = 'wm_sst';
    layout.pageA.S = 'wm_flowing_stance';

    const runBranch = (
      sub: WeaponSubType,
      branchInput: Partial<RawInputState>,
      viaLegacyEntry = false,
      targetDist = 110,
    ) => {
      const sim = makeDojoSim('weapon_master', 36, 360250, {
        targetId: 'dojo_goblin_light',
        weaponSubType: sub,
        zeroCrit: true,
      });
      sim.enemy.x = sim.player.x + targetDist;
      sim.setHotbarLayout(layout);

      if (viaLegacyEntry) {
        // Hit with wm_sst, wait out hitstop inside the cancel window, then press neutral C to enter Flowing Stance
        sim.step(stepInput('A'));
        for (let t = 0; t < 35; t++) {
          sim.step(EMPTY);
          if (
            sim.player.hitstopTicks === 0 &&
            sim.professionActions.state.wmFlowEntryUntil >= sim.tick &&
            sim.tick >= sim.professionActions.state.wmFlowEntryFrom
          ) {
            break;
          }
        }
        sim.step({ ...EMPTY, jump: true });
      } else {
        sim.step(stepInput('S'));
      }
      expect(sim.professionActions.state.wmFlowStanceUntil).toBeGreaterThanOrEqual(sim.tick + 20);
      expect(sim.player.activeSkill?.timeline.superArmorTicks).toEqual([1, 24]);

      // Release entry button cleanly so same-button branch (e.g. legacy C entry -> C 跃) produces a fresh rising edge
      sim.step(EMPTY);

      const hpBefore = sim.enemy.hp;
      let maxZ = 0;
      const evs: CombatEvent[] = [];
      evs.push(...sim.step({ ...EMPTY, ...branchInput }));
      for (let t = 0; t < 35; t++) {
        evs.push(...sim.step(EMPTY));
        maxZ = Math.max(maxZ, sim.player.z);
      }
      return {
        action: sim.professionActions.state.lastTriggeredAction,
        hits: evs.filter((e) => e.type === 'hit' || e.type === 'counter'),
        dmg: hpBefore - sim.enemy.hp,
        maxZ,
        statuses: sim.enemy.statuses.map((s) => s.type),
        frenzyBuff: sim.player.buffs.find((b) => b.id === 'buff_wm_flowing_frenzy'),
        critDmgPct: sim.technique.critDamage(sim.player),
      };
    };

    // 1. X Thrust (short_sword wave hits at 290px; katana inflicts bleeding)
    const thrustSS = runBranch('short_sword', { attack: true }, false, 280);
    expect(thrustSS.action).toBe('wm_flowing_thrust');
    expect(thrustSS.hits.length).toBeGreaterThanOrEqual(2); // extended wave hits far target!
    const thrustKatana = runBranch('katana', { attack: true }, false, 110);
    expect(thrustKatana.hits.length).toBe(2);
    expect(thrustKatana.statuses).toContain('bleeding');

    // 2. C Rise (Z-axis leap: lightsabre 2 hits, bludgeon stun)
    const riseLS = runBranch('lightsabre', { jump: true }, false, 110);
    expect(riseLS.action).toBe('wm_flowing_rise');
    expect(riseLS.maxZ).toBeGreaterThan(20);
    expect(riseLS.hits.length).toBe(2);
    const riseBludg = runBranch('bludgeon', { jump: true }, true, 110); // via legacy entry!
    expect(riseBludg.action).toBe('wm_flowing_rise');
    expect(riseBludg.statuses).toContain('stun');

    // 3. Z Clash (zanbato adds 2nd downward cleave hit)
    const clashZan = runBranch('zanbato', { skillZ: true }, false, 110);
    expect(clashZan.action).toBe('wm_flowing_clash');
    expect(clashZan.hits.length).toBe(2);

    // 4. Space Frenzy (25s = 1500t buff: +12% physCrit, +15% critDmg)
    const frenzy = runBranch('lightsabre', { space: true }, false, 110);
    expect(frenzy.action).toBe('wm_flowing_frenzy');
    expect(frenzy.frenzyBuff?.physCritPct).toBe(12);
    expect(frenzy.frenzyBuff?.remainingTicks).toBeGreaterThan(1450);
    expect(frenzy.critDmgPct).toBeGreaterThanOrEqual(15);

    // 5. After natural 24t expiry OR backstep (↓+C) cancel, idle X/C/Z/Space MUST NOT be hijacked into Flowing branches!
    const simExpire = makeDojoSim('weapon_master', 36, 360255, { weaponSubType: 'lightsabre' });
    simExpire.setHotbarLayout(layout);
    simExpire.step(stepInput('S'));
    expect(simExpire.player.skillEffectiveTotalTicks).toBe(24); // Fixed 24t even on fast lightsabre!
    for (let t = 0; t < 26; t++) simExpire.step(EMPTY);
    expect(simExpire.player.state).toBe('idle');
    simExpire.step({ ...EMPTY, attack: true });
    expect(simExpire.professionActions.state.lastTriggeredAction).not.toBe('wm_flowing_thrust');
    expect(simExpire.player.activeSkill?.id).not.toBe('wm_flowing_thrust');

    const simCancel = makeDojoSim('weapon_master', 36, 360256, { weaponSubType: 'lightsabre' });
    simCancel.setHotbarLayout(layout);
    simCancel.step(stepInput('S'));
    simCancel.step(EMPTY);
    simCancel.step({ ...EMPTY, down: true, jump: true }); // Backstep cancels stance!
    for (let t = 0; t < 30; t++) simCancel.step(EMPTY);
    simCancel.step({ ...EMPTY, skillZ: true });
    expect(simCancel.professionActions.state.lastTriggeredAction).not.toBe('wm_flowing_clash');
    expect(simCancel.player.activeSkill?.id).not.toBe('wm_flowing_clash');

    // 6. Dual-Engine Parity on DungeonRunEngine: independent wm_flowing_stance + Space 狂 (+12% crit / +15% critDmg)
    const profFlow = makeProfile('weapon_master');
    profFlow.hotbarPages = { weapon_master: { 0: layout } };
    const engFlow = makeDungeonEngine(profFlow, 36);
    engFlow.step(stepInput('S'));
    expect(engFlow.player.activeSkill?.id).toBe('wm_flowing_stance');
    expect(engFlow.player.activeSkill?.timeline.superArmorTicks).toEqual([1, 24]);
    engFlow.step(EMPTY);
    engFlow.step({ ...EMPTY, space: true });
    expect(engFlow.professionActions.state.lastTriggeredAction).toBe('wm_flowing_frenzy');
    expect(engFlow.player.buffs.find((b) => b.id === 'buff_wm_flowing_frenzy')?.physCritPct).toBe(12);
    expect(engFlow.technique.critDamage(engFlow.player)).toBeGreaterThanOrEqual(15);
  });

  it('A-3: wm_awakening2_myriad_swords (34t startup, 60 blades / 20-hit cap, free action, Page B & off-bar T volley + 7s Guifeng buff) & wm_meteor_fall (AirCast + z=155 + 18 swords cap 6 + 2580% = 5100% + 30/60/120/144Hz determinism)', () => {
    // --- Part 1: Myriad Swords (wm_awakening2_myriad_swords) ---
    const layoutMyriad = emptyLayout();
    layoutMyriad.pageA.A = 'wm_draw_sword_ex';
    layoutMyriad.pageB.Q = 'wm_awakening2_myriad_swords'; // Moved to Page B slot Q!

    const sim = makeDojoSim('weapon_master', 36, 360301, {
      targetId: 'dojo_void_ferman',
      weaponSubType: 'lightsabre',
      zeroCrit: true,
    });
    sim.setHotbarLayout(layoutMyriad);
    sim.step(stepInput(undefined, { hotbarPageToggle: true }));
    sim.step(EMPTY);

    const startupEvs: CombatEvent[] = [];
    startupEvs.push(...sim.step(stepInput('Q')));
    expect(sim.player.activeSkill?.timeline.totalTicks).toBe(34);
    for (let t = 0; t < 44; t++) {
      startupEvs.push(...sim.step(EMPTY));
    }
    // Caster is free to act after 34t + Hit 0 hitstop (~4-5t), far below legacy 108t returnBlades freeze!
    expect(sim.player.state).toBe('idle');
    // Crucial §1.2.2 invariant: NO premature 7s Guifeng buff after 34t startup (only granted on finale volley!)
    expect(sim.player.buffs.find((b) => b.id === 'form:wm_awakening2_myriad_swords')).toBeUndefined();

    // Cast wm_draw_sword_ex freely on Page A while 12 orbiting swords remain active!
    sim.step(stepInput(undefined, { hotbarPageToggle: true }));
    sim.step(EMPTY);
    const freeCastEvs = sim.step(stepInput('A'));
    expect(freeCastEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_draw_sword_ex')).toBe(true);

    // Playback revision 2 retains its full 12s (720t) timeout. Continue to verify exact 60 blades fired, <=20 homing hits, + 4800% volley + 7s Guifeng buff
    const simFull = makeDojoSim('weapon_master', 36, 360302, {
      revision: 2,
      targetId: 'dojo_void_ferman',
      weaponSubType: 'katana',
      zeroCrit: true,
    });
    simFull.setHotbarLayout(layoutMyriad);
    simFull.step(stepInput(undefined, { hotbarPageToggle: true }));
    simFull.step(EMPTY);
    const myriadHits: CombatEvent[] = [];
    myriadHits.push(...simFull.step(stepInput('Q')).filter((e) => e.type === 'hit' || e.type === 'counter'));
    for (let t = 0; t < 740; t++) {
      myriadHits.push(...simFull.step(EMPTY).filter((e) => e.type === 'hit' || e.type === 'counter'));
    }
    expect(simFull.skillPrimitives.getArrayHomingFiredCountV36()).toBe(60);
    // 1 startup (2200%) + 20 capped homing blades (20x360%=7200%) + 1 finale volley (4800%) = 22 hits!
    expect(myriadHits).toHaveLength(22);
    const guifengBuff = simFull.player.buffs.find((b) => b.id === 'form:wm_awakening2_myriad_swords');
    expect(guifengBuff).toBeDefined();
    expect(guifengBuff!.remainingTicks).toBeGreaterThan(390); // 7s = 420t!

    // Revision 3 waits for offensive actions to launch blades. Forty seconds
    // later it must still converge once, including after an idle opening.
    const current = makeDojoSim('weapon_master',36,360302,{
      targetId:'dojo_void_ferman',weaponSubType:'katana',zeroCrit:true,
    });
    current.setHotbarLayout(layoutMyriad);
    current.step(stepInput(undefined,{hotbarPageToggle:true}));current.step(EMPTY);
    current.step(stepInput('Q'));
    const victim=current.enemy;
    let hits=0;
    for(let t=1;t<=2400;t++){
      victim.x=current.player.x+100;victim.y=current.player.y;victim.z=0;
      if(t===800)expect(current.skillPrimitives.getArrayHomingFiredCountV36()).toBe(0);
      const attack=t>=800 && t<2080 && current.player.state==='idle';
      const events=current.step(attack?stepInput(undefined,{attack:true}):EMPTY);
      hits+=events.filter(e=>e.type==='hit'&&e.skillId==='wm_awakening2_myriad_swords').length;
      if(t===2399)expect(current.player.buffs.some(b=>b.id==='form:wm_awakening2_myriad_swords')).toBe(false);
    }
    expect(hits).toBe(22);
    expect(current.skillPrimitives.getArrayHomingFiredCountV36()).toBe(60);
    expect(current.player.buffs.some(b=>b.id==='form:wm_awakening2_myriad_swords')).toBe(true);

    // Early re-press on Page B Q triggers volley + 7s Guifeng buff immediately!
    const simEarlyVolley = makeDojoSim('weapon_master', 36, 360303, {
      targetId: 'dojo_void_ferman',
      weaponSubType: 'katana',
      zeroCrit: true,
    });
    simEarlyVolley.setHotbarLayout(layoutMyriad);
    simEarlyVolley.step(stepInput(undefined, { hotbarPageToggle: true }));
    simEarlyVolley.step(EMPTY);
    simEarlyVolley.step(stepInput('Q'));
    for (let t = 0; t < 50; t++) simEarlyVolley.step(EMPTY);
    expect(simEarlyVolley.player.buffs.find((b) => b.id === 'form:wm_awakening2_myriad_swords')).toBeUndefined();
    const volleyEvs = simEarlyVolley.step(stepInput('Q'));
    expect(volleyEvs.some((e) => (e.type === 'hit' || e.type === 'counter') && e.skillId === 'wm_awakening2_myriad_swords')).toBe(true);
    expect(simEarlyVolley.player.buffs.some((b) => b.id === 'form:wm_awakening2_myriad_swords' && b.remainingTicks >= 415)).toBe(true);

    // Off-bar pure manual cast (↓↓↑↑Z) AND off-bar manual re-press (↓↓↑↑Z) triggers volley + 7s Guifeng buff!
    const simOffBarT = makeDojoSim('weapon_master', 36, 360304, {
      targetId: 'dojo_void_ferman',
      weaponSubType: 'katana',
      zeroCrit: true,
    });
    simOffBarT.setHotbarLayout(emptyLayout()); // Completely off-bar!
    const castManT = feedManualCommand(simOffBarT, ['down', 'down', 'up', 'up'], 'skillZ', 1);
    expect(castManT.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_awakening2_myriad_swords')).toBe(true);
    for (let t = 0; t < 50; t++) simOffBarT.step(EMPTY);
    expect(simOffBarT.player.buffs.find((b) => b.id === 'form:wm_awakening2_myriad_swords')).toBeUndefined();
    const volleyManT = feedManualCommand(simOffBarT, ['down', 'down', 'up', 'up'], 'skillZ', 1);
    expect(volleyManT.some((e) => (e.type === 'hit' || e.type === 'counter') && e.skillId === 'wm_awakening2_myriad_swords')).toBe(true);
    expect(simOffBarT.player.buffs.some((b) => b.id === 'form:wm_awakening2_myriad_swords' && b.remainingTicks >= 415)).toBe(true);

    // Dual-Engine Parity on DungeonRunEngine for wm_awakening2_myriad_swords (no premature Guifeng, volley grants 7s Guifeng!)
    const profMyr = makeProfile('weapon_master');
    profMyr.hotbarPages = { weapon_master: { 0: layoutMyriad } };
    const engMyr = makeDungeonEngine(profMyr, 36);
    engMyr.step(stepInput(undefined, { hotbarPageToggle: true }));
    engMyr.step(EMPTY);
    engMyr.step(stepInput('Q'));
    for (let t = 0; t < 50; t++) engMyr.step(EMPTY);
    expect(engMyr.player.state).toBe('idle');
    expect(engMyr.player.buffs.find((b) => b.id === 'form:wm_awakening2_myriad_swords')).toBeUndefined();
    const engVolleyEvs = engMyr.step(stepInput('Q'));
    expect(engVolleyEvs.some((e) => (e.type === 'hit' || e.type === 'counter') && e.skillId === 'wm_awakening2_myriad_swords')).toBe(true);
    expect(engMyr.player.buffs.some((b) => b.id === 'form:wm_awakening2_myriad_swords' && b.remainingTicks >= 415)).toBe(true);

    // --- Part 2: Meteor Fall (wm_meteor_fall) ---
    const layoutMet = emptyLayout();
    layoutMet.pageA.E = 'wm_meteor_fall';

    const runMeteor = (startAirborne: boolean) => {
      const simM = makeDojoSim('weapon_master', 36, 360310, {
        targetId: 'dojo_void_ferman',
        weaponSubType: 'katana',
        zeroCrit: true,
      });
      simM.enemy.x = simM.player.x + 140;
      simM.setHotbarLayout(layoutMet);
      if (startAirborne) {
        simM.step({ ...EMPTY, jump: true });
        for (let t = 0; t < 4; t++) simM.step(EMPTY);
        expect(simM.player.z).toBeGreaterThan(0);
      }
      const hp0 = simM.enemy.hp;
      let peakZ = 0;
      const hits: CombatEvent[] = [];
      hits.push(...simM.step(stepInput('E')).filter((e) => e.type === 'hit' || e.type === 'counter'));
      for (let t = 0; t < 80; t++) {
        hits.push(...simM.step(EMPTY).filter((e) => e.type === 'hit' || e.type === 'counter'));
        peakZ = Math.max(peakZ, simM.player.z);
      }
      return {
        peakZ,
        hitCount: hits.length,
        totalDmg: hp0 - simM.enemy.hp,
        lastHitDmg: hits[hits.length - 1]?.value ?? 0,
      };
    };

    const metGround = runMeteor(false);
    const metAir = runMeteor(true);
    expect(metGround.peakZ).toBe(155);
    expect(metAir.peakZ).toBe(155);
    // 6 capped barrage hits (6x420%=2520%) + 1 giant sword slam (2580%) = 7 hits (5100%)!
    expect(metGround.hitCount).toBe(7);
    expect(metAir.hitCount).toBe(7);
    expect(metGround.totalDmg / metGround.lastHitDmg).toBeCloseTo(5100 / 2580, 1);

    // ChargeAim test: holding E + right steers reticle +162px -> shifts both barrage drop X and giant sword slam onto distant target at +430px!
    const runMeteorFar = (steerRight: boolean) => {
      const simAim = makeDojoSim('weapon_master', 36, 360315, {
        targetId: 'dojo_void_ferman',
        weaponSubType: 'katana',
        zeroCrit: true,
      });
      simAim.enemy.x = simAim.player.x + 430;
      simAim.setHotbarLayout(layoutMet);
      let hits = 0;
      const seenProjIds = new Set<number>();
      const dropXs: number[] = [];
      const recordDrops = (evs: CombatEvent[]) => {
        for (const ev of evs) {
          if (ev.type === 'hit' || ev.type === 'counter') hits += 1;
        }
        for (const snap of simAim.skillPrimitives.getProjectileSnapshots()) {
          if (!seenProjIds.has(snap.id)) {
            seenProjIds.add(snap.id);
            dropXs.push(snap.x);
          }
        }
      };
      if (steerRight) {
        for (let t = 0; t < 44; t++) {
          recordDrops(simAim.step(stepInput('E', { right: true })));
        }
      } else {
        recordDrops(simAim.step(stepInput('E')));
      }
      for (let t = 0; t < 80; t++) {
        recordDrops(simAim.step(EMPTY));
      }
      const avgDropX = dropXs.length ? dropXs.reduce((a, b) => a + b, 0) / dropXs.length : 0;
      return { hits, avgDropX };
    };
    const farUnaimed = runMeteorFar(false);
    const farAimedRight = runMeteorFar(true);
    expect(farUnaimed.hits).toBe(0); // Without ChargeAim steering, neither sword rain nor giant slam reaches +430px!
    expect(farAimedRight.hits).toBe(7); // ChargeAim steering shifts BOTH sword rain AND giant slam onto +430px (6 + 1 = 7)!
    expect(farAimedRight.avgDropX - farUnaimed.avgDropX).toBeGreaterThan(100); // Barrage rain zone shifted right!

    // Dual-Engine Parity on DungeonRunEngine for wm_meteor_fall (air cast, z=155, 7 hits = 6 rain + 1 slam)
    const profMet = makeProfile('weapon_master');
    profMet.hotbarPages = { weapon_master: { 0: layoutMet } };
    const engMet = makeDungeonEngine(profMet, 36);
    engMet.enemies[0]!.x = engMet.player.x + 140;
    engMet.step({ ...EMPTY, jump: true });
    for (let t = 0; t < 4; t++) engMet.step(EMPTY);
    let engMetPeakZ = 0;
    let engMetHits = 0;
    engMetHits += engMet.step(stepInput('E')).filter((e) => e.type === 'hit' || e.type === 'counter').length;
    for (let t = 0; t < 80; t++) {
      engMetHits += engMet.step(EMPTY).filter((e) => e.type === 'hit' || e.type === 'counter').length;
      engMetPeakZ = Math.max(engMetPeakZ, engMet.player.z);
    }
    expect(engMetPeakZ).toBe(155);
    expect(engMetHits).toBe(7);

    // 30 / 60 / 120 / 144Hz cross-refresh-rate determinism for Meteor Fall!
    const script: RawInputState[] = [
      stepInput('E'),
      ...Array.from({ length: 75 }, () => EMPTY),
    ];
    const runSimAtHz = (sim: CombatSimulation, inputs: readonly RawInputState[], hz: 30 | 60 | 120 | 144): string => {
      const frameDt = 1 / hz;
      let acc = 0;
      let idx = 0;
      while (idx < inputs.length) {
        acc += frameDt;
        while (acc >= FIXED_DT - 1e-9 && idx < inputs.length) {
          sim.step(inputs[idx]!);
          idx += 1;
          acc -= FIXED_DT;
        }
      }
      return sim.computeStateHash();
    };
    const hashes = ([30, 60, 120, 144] as const).map((hz) => {
      const s = makeDojoSim('weapon_master', 36, 360399, { targetId: 'dojo_void_ferman' });
      s.setHotbarLayout(layoutMet);
      return runSimAtHz(s, script, hz);
    });
    expect(new Set(hashes).size).toBe(1);
  });

  it('A-4 & A-5: dual-page 24 slots, mid-charge bit-21 page flip, Balmung cross-page anti-cheese (+gearReview), Steel Strike sustained +8%, Lv.8 nv_triple_slash, zero-404 icons', () => {
    // 1. Page A slot A empty (with legacy emptiedQuickSlots:['A']) + Page B slot A = wm_draw_sword_ex
    const layout = emptyLayout();
    layout.pageB.A = 'wm_draw_sword_ex';
    const prof = makeProfile('weapon_master');
    prof.emptiedQuickSlots = ['A'];
    prof.hotbarPages = { weapon_master: { 0: layout } };

    const eng = makeDungeonEngine(prof, 36);
    const mp0 = eng.player.mp;
    const cubes0 = prof.materials.colorlessCubes;
    // Flip to Page B, press & hold A (starts charging wm_draw_sword_ex), flip back to Page A mid-charge, then release!
    eng.step(stepInput(undefined, { hotbarPageToggle: true }));
    eng.step(EMPTY);
    let casts = 0;
    for (let t = 0; t < 14; t++) {
      const evs = eng.step(stepInput('A', t === 12 ? { hotbarPageToggle: true } : undefined));
      casts += evs.filter((e) => e.type === 'skill_cast' && e.skillId === 'wm_draw_sword_ex').length;
    }
    expect(eng.activeHotbarPage).toBe(0); // Flipped back to Page A mid-charge!
    let hitsAfterRelease = 0;
    for (let t = 0; t < 75; t++) {
      hitsAfterRelease += eng.step(EMPTY).filter((e) => e.type === 'hit' || e.type === 'counter').length;
    }
    expect(casts).toBe(1);
    expect(hitsAfterRelease).toBe(1); // Page changes keep the original input and melee exclusion.
    expect(prof.materials.colorlessCubes).toBe(cubes0 - 2);
    expect(eng.player.mp).toBeLessThan(mp0);

    // 2. Balmung cross-page anti-cheese truth table (consistent across pure fn, engines, and gearReview)
    const wmCatalog = getVisibleSkillCatalog('weapon_master', 36);
    const validIds = new Set(wmCatalog.filter((s) => s.slotKey !== 'X' && s.slotKey !== 'Z').map((s) => s.id));
    const fullB = emptyLayout();
    const assignable = [...validIds];
    (['A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E', 'R', 'T', 'Y'] as const).forEach((k, i) => {
      fullB.pageB[k] = assignable[i % assignable.length]!;
    });
    expect(
      resolveEffectiveEmptyShortcuts({ profile: prof, rules: 36, validAssignableSkillIds: validIds, layoutOverride: fullB })
        .balmungYellowPct,
    ).toBe(0);
    expect(
      resolveEffectiveEmptyShortcuts({ profile: prof, rules: 36, validAssignableSkillIds: validIds, layoutOverride: emptyLayout() })
        .balmungYellowPct,
    ).toBe(60);

    const mixedLayout = emptyLayout();
    mixedLayout.pageA.A = 'wm_sst';
    mixedLayout.pageB.S = 'wm_draw_sword_ex';
    mixedLayout.pageB.D = 'nonexistent_locked_1';
    mixedLayout.pageB.F = 'nonexistent_locked_2';
    mixedLayout.pageB.G = 'nonexistent_locked_3';
    const mixedRes = resolveEffectiveEmptyShortcuts({
      profile: prof,
      rules: 36,
      validAssignableSkillIds: validIds,
      layoutOverride: mixedLayout,
    });
    expect(mixedRes).toMatchObject({ occupiedTotal: 2, effectiveEmptyCount: 10, balmungYellowPct: 50 });

    const balmungTpl = m1Data.gearPool.find((g) => g.id === 'm3_epic_balmung_85')!;
    const balmungInst = instantiateGear(balmungTpl, 'batch0_balmung_uid');
    prof.inventory.push(balmungInst);
    const trial = measureEquipment(coreData, m1Data, prof, balmungInst, 'A', 4, undefined, 36, 0, {
      hotbarLayout: mixedLayout,
      initialHotbarPage: 0,
    });
    expect(trial).not.toBeNull();
    expect(trial!.candidate.balmungEmptySummary.balmungYellowPct).toBe(50);

    // 3. Steel Strike sustained unique +8% across 1st, 2nd, 3rd consecutive skills within 60s
    const runSteelSequence = (stance: 'default' | 'steel_strike') => {
      const s = makeDojoSim('weapon_master', 36, 360501, { targetId: 'dojo_void_ferman', zeroCrit: true });
      s.weapon = { ...s.weapon, modifiers: { ...s.weapon.modifiers, electrocuteProcChance: 0 } };
      s.presetChoice = { wmStance: stance };
      s.step(stepInput('Q')); // wm_overdrive
      stepUntilIdle(s);
      const od = s.player.buffs.find((b) => b.id === 'buff_overdrive');
      if (od) od.physCritPct = 0;
      const dmgs: number[] = [];
      for (const slot of ['A', 'S', 'D']) {
        const hpB = s.enemy.hp;
        s.step(stepInput(slot));
        stepUntilIdle(s);
        dmgs.push(hpB - s.enemy.hp);
      }
      return dmgs;
    };
    const defDmgs = runSteelSequence('default');
    const steelDmgs = runSteelSequence('steel_strike');
    for (let i = 0; i < 3; i++) {
      expect(steelDmgs[i]! / defDmgs[i]!).toBeCloseTo(1.08, 2);
    }

    // 4. Lv.8 borrowed nv_triple_slash -> Lv.15 seamless wm_triple_slash
    const engLv8 = makeDungeonEngine(makeProfile('weapon_master', 8), 36);
    expect(engLv8.getActiveHotbarSlotsV36().slotSkills.D?.id).toBe('nv_triple_slash');
    const engLv15 = makeDungeonEngine(makeProfile('weapon_master', 15), 36);
    expect(engLv15.getActiveHotbarSlotsV36().slotSkills.D?.id).toBe('wm_triple_slash');

    // 5. All 4 new WM skill IDs resolve cleanly via iconURL() with ZERO 404 (both delivered & simplified fallback)
    for (const id of ['wm_flowing_stance', 'wm_draw_sword_ex', 'wm_heart_piercer', 'wm_instant_flash']) {
      expect(Object.hasOwn(V36_SKILL_ICON_FALLBACK_MAP, id)).toBe(true);
      expect(DELIVERED_V36_SKILL_ICONS.has(id)).toBe(true);
      const urlLive = iconURL(id, false);
      const urlFallback = iconURL(id, true);
      expect(existsSync('public' + urlLive)).toBe(true);
      expect(existsSync('public' + urlFallback)).toBe(true);
    }
  });
});

// ============================================================================
// SLICE B · 召唤师 (summoner) — B-1 .. B-4
// ============================================================================

describe('V36 Batch 0 · Slice B: Summoner (summoner) Physical Key, Atomic Ring, Single-Track Fields & 300-Tick Cross-Room Parity', () => {
  it('B-1 & B-2: remapped Page B Q isolates legacy G, mid-hold bit-21 page flip preserves Q, off-bar manual tracks commandFinalButton, 7t frenzy vs 8t Ring & atomic zero-partial-deduction failure on BOTH engines', () => {
    const remapLayout = emptyLayout();
    remapLayout.pageA.G = 'summoner_a';
    remapLayout.pageA.S = 'summoner_s';
    remapLayout.pageB.Q = 'summoner_g';

    // 1. Pressing physical G on Page A fires summoner_a, NEVER summoner_g frenzy or Ring!
    const simRemap = makeDojoSim('summoner', 36, 361001);
    simRemap.setHotbarLayout(remapLayout);
    for (let t = 0; t < 10; t++) {
      const evs = simRemap.step(stepInput('G'));
      expect(evs.some((e) => e.skillId === 'summoner_g')).toBe(false);
    }
    expect(simRemap.professionActions.state.summonerRingHoldTicks).toBe(0);

    // 2. Toggle to Page B, hold Q 4t, toggle bit-21 BACK to Page A mid-hold, hold 4t more (total 8t), release -> triggers Ring of Domination!
    const simMidFlip = makeDojoSim('summoner', 36, 361002);
    simMidFlip.setHotbarLayout(remapLayout);
    simMidFlip.step(stepInput(undefined, { hotbarPageToggle: true }));
    simMidFlip.step(EMPTY);
    for (let t = 0; t < 8; t++) {
      simMidFlip.step(stepInput('Q', t === 4 ? { hotbarPageToggle: true } : undefined));
    }
    expect(simMidFlip.activeHotbarPage).toBe(0); // Back on Page A mid-hold!
    simMidFlip.step(EMPTY); // Release Q -> Ring fires!
    const flipFields = simMidFlip.skillPrimitives.getActiveFieldsDebugV36();
    expect(flipFields.some((f) => f.dedupeKey === 'summoner_hoder')).toBe(true);
    expect(flipFields.some((f) => f.dedupeKey === 'summoner_ador')).toBe(true);
    expect(simMidFlip.getLegacyRunnersCountV36()).toBe(0);

    // 3. Off-bar manual cast tracks commandFinalButton for 7t short-press frenzy vs 8t Ring!
    const offBarLayout = emptyLayout();
    offBarLayout.pageA.S = 'summoner_s';
    const sumG = coreData.classPacks.summoner.skills.find((s) => s.id === 'summoner_g')!;
    expect(sumG.command.length).toBeGreaterThan(0);
    const cmdDirs = sumG.command.slice(0, -1).map((tok) =>
      tok === 'Up' ? 'up' : tok === 'Down' ? 'down' : tok === 'Forward' ? 'right' : 'left',
    ) as Array<'left' | 'right' | 'up' | 'down'>;
    const lastTok = sumG.command[sumG.command.length - 1]!;
    const cmdBtn =
      lastTok === 'Space' ? 'space' : lastTok === 'Z' ? 'skillZ' : lastTok === 'C' ? 'jump' : 'attack';

    const simManual7 = makeDojoSim('summoner', 36, 361003);
    simManual7.setHotbarLayout(offBarLayout);
    simManual7.step(stepInput('S'));
    stepUntilIdle(simManual7);
    feedManualCommand(simManual7, cmdDirs, cmdBtn, 7);
    simManual7.step(EMPTY);
    const hoderMan7 = simManual7.skillPrimitives.getActiveFieldsDebugV36().find((f) => f.dedupeKey === 'summoner_hoder')!;
    expect(hoderMan7.frenzyRemainingTicks).toBeGreaterThanOrEqual(358);
    expect(simManual7.skillPrimitives.getActiveFieldsDebugV36().some((f) => f.dedupeKey === 'summoner_ador')).toBe(false);

    const simManual8 = makeDojoSim('summoner', 36, 361004);
    simManual8.setHotbarLayout(offBarLayout);
    feedManualCommand(simManual8, cmdDirs, cmdBtn, 8);
    simManual8.step(EMPTY);
    expect(simManual8.skillPrimitives.getActiveFieldsDebugV36().length).toBe(2);

    // 4. TRUE end-to-end input-driven atomic zero-partial-deduction check on BOTH engines (hold 8t & release while 2nd summon is on CD OR MP insufficient!)
    const assertAtomicFailureDojo = (mode: 'cd' | 'mp') => {
      const simA = makeDojoSim('summoner', 36, 361005);
      if (mode === 'cd') {
        simA.player.cooldowns['summoner_d'] = 240;
      } else {
        const gCost = simA.classPack.skills.find((s) => s.id === 'summoner_g')!.mpCostBase;
        const sCost = simA.classPack.skills.find((s) => s.id === 'summoner_s')!.mpCostBase;
        // Cap maxMp so Dojo's +25/tick MP regen stays strictly below G+S+D total cost while holding 8t!
        simA.player.maxMp = gCost + sCost + 1;
        simA.player.mp = gCost + sCost + 1;
      }
      const mp0 = simA.player.mp;
      const cubes0 = simA.player.colorlessCubes;
      for (let t = 0; t < 8; t++) simA.step(stepInput('G'));
      simA.step(EMPTY);
      expect(simA.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);
      expect(simA.player.mp).toBe(mp0);
      expect(simA.player.colorlessCubes).toBe(cubes0);
      expect(simA.player.cooldowns['summoner_g'] ?? 0).toBe(0);
      expect(simA.player.cooldowns['summoner_s'] ?? 0).toBe(0);
    };
    assertAtomicFailureDojo('cd');
    assertAtomicFailureDojo('mp');

    const assertAtomicFailureDungeon = (mode: 'cd' | 'mp') => {
      const prof = makeProfile('summoner');
      const engA = makeDungeonEngine(prof, 36);
      if (mode === 'cd') {
        engA.player.cooldowns['summoner_d'] = 240;
      } else {
        const gCost = engA.getAvailableSkills().find((s) => s.id === 'summoner_g')!.mpCostBase;
        const sCost = engA.getAvailableSkills().find((s) => s.id === 'summoner_s')!.mpCostBase;
        engA.player.mp = gCost + sCost + 1;
      }
      const mp0 = engA.player.mp;
      const cubes0 = prof.materials.colorlessCubes;
      for (let t = 0; t < 8; t++) engA.step(stepInput('G'));
      const mpBeforeRelease = engA.player.mp;
      engA.step(EMPTY);
      expect(engA.skillPrimitives.getActiveFieldsDebugV36().length).toBe(0);
      expect(engA.player.mp).toBeGreaterThanOrEqual(mp0);
      expect(engA.player.mp).toBeGreaterThanOrEqual(mpBeforeRelease); // Zero MP deducted on atomic failure!
      expect(prof.materials.colorlessCubes).toBe(cubes0);
      expect(engA.player.cooldowns['summoner_g'] ?? 0).toBe(0);
      expect(engA.player.cooldowns['summoner_s'] ?? 0).toBe(0);
    };
    assertAtomicFailureDungeon('cd');
    assertAtomicFailureDungeon('mp');

    // 5. Dual-Engine Parity on DungeonRunEngine for B-1: remapped Page B Q isolates legacy G, mid-hold bit-21 flip tracks Q, off-bar manual 7t vs 8t, AND mid-skill summoner_g hold NEVER freezes active skill!
    const profRemap = makeProfile('summoner');
    profRemap.hotbarPages = { summoner: { 0: remapLayout } };
    const engRemap = makeDungeonEngine(profRemap, 36);
    for (let t = 0; t < 9; t++) {
      const evs = engRemap.step(stepInput('G'));
      expect(evs.some((e) => e.skillId === 'summoner_g')).toBe(false);
    }
    expect(engRemap.professionActions.state.summonerRingHoldTicks).toBe(0);
    stepUntilIdle(engRemap); // Finish Page A's remapped summoner_a before switching to Page B Q

    // Toggle to Page B, hold Q 4t, toggle bit-21 BACK to Page A mid-hold, hold 4t more (8t total), release -> Ring fires!
    engRemap.step(stepInput(undefined, { hotbarPageToggle: true }));
    engRemap.step(EMPTY);
    for (let t = 0; t < 8; t++) {
      engRemap.step(stepInput('Q', t === 4 ? { hotbarPageToggle: true } : undefined));
    }
    expect(engRemap.activeHotbarPage).toBe(0);
    engRemap.step(EMPTY);
    expect(engRemap.skillPrimitives.getActiveFieldsDebugV36().length).toBe(2);

    // Off-bar manual in DungeonRunEngine: 7t Frenzy vs 8t Ring
    const profOff7 = makeProfile('summoner');
    profOff7.hotbarPages = { summoner: { 0: offBarLayout } };
    const engOff7 = makeDungeonEngine(profOff7, 36);
    engOff7.step(stepInput('S'));
    stepUntilIdle(engOff7);
    feedManualCommand(engOff7, cmdDirs, cmdBtn, 7);
    engOff7.step(EMPTY);
    expect(engOff7.skillPrimitives.getActiveFieldsDebugV36()[0]!.frenzyRemainingTicks).toBeGreaterThanOrEqual(358);
    expect(engOff7.skillPrimitives.getActiveFieldsDebugV36().length).toBe(1);

    const profOff8 = makeProfile('summoner');
    profOff8.hotbarPages = { summoner: { 0: offBarLayout } };
    const engOff8 = makeDungeonEngine(profOff8, 36);
    feedManualCommand(engOff8, cmdDirs, cmdBtn, 8);
    engOff8.step(EMPTY);
    expect(engOff8.skillPrimitives.getActiveFieldsDebugV36().length).toBe(2);

    // Mid-skill press/hold of summoner_g MUST NOT freeze active skillTick (Dojo & Dungeon)!
    const simNoFreeze = makeDojoSim('summoner', 36, 361009);
    simNoFreeze.step(stepInput('A')); // start summoner_a skill
    expect(simNoFreeze.player.state).toBe('skill');
    for (let t = 0; t < 30; t++) {
      simNoFreeze.step(stepInput('G')); // Hold G continuously while mid-skill!
    }
    // Active skill MUST have advanced & completed cleanly (NOT frozen at skillTick 1!)
    expect(simNoFreeze.player.state).toBe('idle');
    expect(simNoFreeze.professionActions.state.summonerRingArmed).toBe(false);
  });

  it('B-3: single-track Frenzy (360t, period x0.68, speed x1.30, accurate expiry), legacyRunners===0 + UI projection, >32 casts LRU param snapshot retention', () => {
    const sim = makeDojoSim('summoner', 36, 361101, { targetId: 'dojo_void_ferman', zeroCrit: true });
    sim.enemy.x = sim.player.x + 80;
    sim.step(stepInput('S'));
    stepUntilIdle(sim);

    expect(sim.getLegacyRunnersCountV36()).toBe(0);
    const projected = sim.skillPrimitives.projectUnifiedFieldDevices();
    expect(projected.length).toBe(1);
    expect(projected[0]!.projectedFromUnifiedField).toBe(true);

    // Measure normal pulse period (summoner_s multiAttackCycle alternates 42t / 54t)
    const normalPulseTicks: number[] = [];
    for (let t = 0; t < 160; t++) {
      const evs = sim.step(EMPTY);
      if (evs.some((e) => e.type === 'hit' && e.skillId === 'summoner_s')) normalPulseTicks.push(sim.tick);
    }
    expect(normalPulseTicks.length).toBeGreaterThanOrEqual(3);
    const normalDelta = normalPulseTicks[1]! - normalPulseTicks[0]!;

    // Trigger short-press Frenzy (7t hold then release) -> period *= 0.68 for 360t!
    for (let t = 0; t < 7; t++) sim.step(stepInput('G'));
    sim.step(EMPTY);
    const fState = sim.skillPrimitives.getActiveFieldsDebugV36()[0]!;
    expect(fState.frenzyRemainingTicks).toBeGreaterThanOrEqual(358);

    const frenzyPulseTicks: number[] = [];
    for (let t = 0; t < 160; t++) {
      const evs = sim.step(EMPTY);
      if (evs.some((e) => e.type === 'hit' && e.skillId === 'summoner_s')) frenzyPulseTicks.push(sim.tick);
    }
    expect(frenzyPulseTicks.length).toBeGreaterThanOrEqual(3);
    const frenzyDelta = frenzyPulseTicks[2]! - frenzyPulseTicks[1]!;
    expect(frenzyDelta).toBeLessThan(normalDelta);
    expect([Math.round(42 * 0.68), Math.round(54 * 0.68)]).toContain(frenzyDelta);

    // Step past 360t frenzy expiry -> restores exact normal period!
    for (let t = 0; t < 240; t++) sim.step(EMPTY);
    expect(sim.skillPrimitives.getActiveFieldsDebugV36()[0]!.frenzyRemainingTicks).toBe(0);
    const postPulseTicks: number[] = [];
    for (let t = 0; t < 160; t++) {
      const evs = sim.step(EMPTY);
      if (evs.some((e) => e.type === 'hit' && e.skillId === 'summoner_s')) postPulseTicks.push(sim.tick);
    }
    expect(postPulseTicks.length).toBeGreaterThanOrEqual(2);
    expect([42, 54]).toContain(postPulseTicks[1]! - postPulseTicks[0]!);

    // Evict >32 primitiveCastSkills entries with 35 basic/active casts -> summon EntityParamSnapshotV36 remains intact!
    const preEvictHp = sim.enemy.hp;
    for (let k = 0; k < 35; k++) {
      sim.player.cooldowns['summoner_a'] = 0;
      sim.player.mp = sim.player.maxMp;
      sim.step(stepInput('A'));
      stepUntilIdle(sim, 30);
    }
    const snapAfter35 = sim.skillPrimitives.exportCrossRoomStateV36(sim.tick);
    expect(snapAfter35.activeFields[0]?.paramSnapshot?.sourceSkillId).toBe('summoner_s');
    expect(snapAfter35.activeFields[0]?.paramSnapshot?.trainingRateSnapshot).toBeGreaterThan(0);
    const beforePulseHp = sim.enemy.hp;
    let postEvictSummonHit = false;
    for (let t = 0; t < 80; t++) {
      const evs = sim.step(EMPTY);
      if (evs.some((e) => e.type === 'hit' && e.skillId === 'summoner_s')) postEvictSummonHit = true;
    }
    expect(postEvictSummonHit).toBe(true);
    expect(beforePulseHp - sim.enemy.hp).toBeGreaterThan(0);
    expect(preEvictHp - sim.enemy.hp).toBeGreaterThan(0);

    // Verify Frenzy 1.30x move speed boost on distant enemy + V36 Eclipse Hive (`hasSummonedFamiliars > 0` via unified projection!)
    const measureMoveSpeed = (withFrenzy: boolean) => {
      const s = makeDojoSim('summoner', 36, 361108);
      s.enemy.x = s.player.x + 420;
      s.step(stepInput('S'));
      stepUntilIdle(s);
      if (withFrenzy) {
        for (let t = 0; t < 7; t++) s.step(stepInput('G'));
        s.step(EMPTY);
      }
      const x0 = s.skillPrimitives.projectUnifiedFieldDevices()[0]!.x;
      for (let t = 0; t < 20; t++) s.step(EMPTY);
      const x1 = s.skillPrimitives.projectUnifiedFieldDevices()[0]!.x;
      return x1 - x0;
    };
    const normDist = measureMoveSpeed(false);
    const frenzyDist = measureMoveSpeed(true);
    expect(normDist).toBeGreaterThan(20);
    expect(frenzyDist / normDist).toBeCloseTo(1.3, 1);

    // V36 Eclipse Hive triggers cleanly with projected unified familiars (hasSummonedFamiliars() === 2)!
    const simHive = makeDojoSim('summoner', 36, 361109, { targetId: 'dojo_void_ferman' });
    simHive.enemy.x = simHive.player.x + 90;
    for (let t = 0; t < 8; t++) simHive.step(stepInput('G'));
    simHive.step(EMPTY);
    expect(simHive.skillPrimitives.projectUnifiedFieldDevices().filter((d) => d.kind === 'familiar')).toHaveLength(2);
    simHive.step(stepInput('A')); // Whip hits enemy -> opens Eclipse Hive window
    for (let t = 0; t < 20; t++) {
      simHive.step(EMPTY);
      if (simHive.player.hitstopTicks === 0 && simHive.professionActions.state.summonerHiveWindowUntil >= simHive.tick) {
        break;
      }
    }
    expect(simHive.professionActions.state.summonerHiveWindowUntil).toBeGreaterThanOrEqual(simHive.tick);
    const hiveEvs: CombatEvent[] = [...simHive.step(stepInput('A'))]; // Fresh A commands familiars -> Eclipse Hive!
    expect(simHive.professionActions.state.lastTriggeredAction).toBe('summoner_eclipse_hive');
    for (let t = 0; t < 12; t++) hiveEvs.push(...simHive.step(EMPTY));
    expect(hiveEvs.filter((e) => e.skillId === 'summoner_eclipse_hive').length).toBeGreaterThanOrEqual(2);
  });

  it('B-4: §2.2 cross-room fork (2 summons + 35 LRU casts + frenzy + mid-cycle phase): continuous door-crossing vs JSON cold-resume 300-tick 100% bit-exact hash & event stream', () => {
    const prof = makeProfile('summoner');
    prof.skillPresets![0]!.skillSpLevels['summoner_s'] = 10;
    prof.skillPresets![0]!.skillTpLevels['summoner_s'] = 3;
    prof.skillPresets![0]!.skillSpLevels['summoner_d'] = 8;

    const engA = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: structuredClone(prof),
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 20263699,
      weaponRules: 36,
    });
    engA.player.mp = engA.player.maxMp;
    // Keep a live tanky target in Room 1 so summons actively pulse and reach non-zero mid-cycle phase!
    const r1Target = engA.enemies[0]!;
    r1Target.hp = 5_000_000;
    r1Target.maxHp = 5_000_000;
    r1Target.x = engA.player.x + 110;
    r1Target.y = engA.player.y;

    // 1. Summon 2 cross-room summons (Hoder + Ador)
    engA.step(stepInput('S'));
    stepUntilIdle(engA);
    engA.step(stepInput('D'));
    stepUntilIdle(engA);
    expect(engA.skillPrimitives.getActiveFieldsDebugV36()).toHaveLength(2);
    expect(engA.getLegacyRunnersCountV36()).toBe(0);

    // 2. Cast 35 skills to flush 32-slot primitiveCastSkills LRU while keeping summons fresh!
    const whipSkill = engA.getAvailableSkills().find((s) => s.id === 'summoner_a')!;
    for (let i = 0; i < 35; i++) {
      engA.player.cooldowns[whipSkill.id] = 0;
      engA.player.mp = engA.player.maxMp;
      engA.tryStartSkill(whipSkill, false);
      engA.player.state = 'idle';
      engA.player.activeSkill = null;
      engA.skillPrimitives.endActiveCast();
    }

    // 3. Trigger short-press Frenzy & step until summon is strictly mid-cycle AND frenzy expires within Room 2's 300t window!
    for (let t = 0; t < 7; t++) engA.step(stepInput('G'));
    engA.step(EMPTY);
    for (let t = 0; t < 95; t++) engA.step(EMPTY); // Advance so frenzyRemainingTicks ~260t (< 300t window!)
    let midPhaseReached = false;
    for (let t = 0; t < 80; t++) {
      engA.step(EMPTY);
      const snap = engA.skillPrimitives.exportCrossRoomStateV36(engA.tick);
      if (snap.activeFields.some((f) => f.nextPulseRemainingTicks > 0 && f.nextPulseRemainingTicks < 25 && f.frenzyRemainingTicks > 120 && f.frenzyRemainingTicks < 280)) {
        midPhaseReached = true;
        break;
      }
    }
    expect(midPhaseReached).toBe(true);

    // 4. Clear room 1 cleanly and transition to next room
    for (const foe of [...engA.enemies]) foe.hp = 0;
    engA.enemies.length = 0;
    engA.step(EMPTY);
    const room0 = engA.getCurrentRoomDef();
    const exitDir = room0.doors[0]!;
    const [cx, cy] = room0.coord.split('_').map(Number);
    const nextCoord =
      exitDir === 'east'
        ? `${cx! + 1}_${cy!}`
        : exitDir === 'west'
          ? `${cx! - 1}_${cy!}`
          : exitDir === 'south'
            ? `${cx!}_${cy! + 1}`
            : `${cx!}_${cy! - 1}`;
    const opposite: Record<DoorDirection, DoorDirection> = {
      east: 'west',
      west: 'east',
      north: 'south',
      south: 'north',
    };

    // Branch A: Continuous room transition
    engA.enterRoom(nextCoord, opposite[exitDir], false);

    // Export snapshot immediately after entering Room 2 -> JSON round-trip -> cold-resume fresh DungeonRunEngine!
    const exportedJson = JSON.stringify(engA.buildRoomSnapshot());
    const parsedSnap = JSON.parse(exportedJson);
    const profB = structuredClone(prof);
    const engB = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: profB,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 20263699,
      weaponRules: 36,
      resumeSnapshot: parsedSnap,
    });

    // Entry tick parity (tick 0 in Room 2): relative pulse phase, frenzy, paramSnapshot 100% identical!
    expect(engB.computeArenaStateHash()).toBe(engA.computeArenaStateHash());
    expect(engB.skillPrimitives.exportCrossRoomStateV36(engB.tick)).toEqual(
      engA.skillPrimitives.exportCrossRoomStateV36(engA.tick),
    );

    // Step 300 ticks with identical fixed input script (including movement & subsequent skill cast!)
    const script300: RawInputState[] = Array.from({ length: 300 }, (_, i) => {
      if (i >= 10 && i < 25) return { ...EMPTY, right: true };
      if (i === 40) return stepInput('A');
      if (i === 180) return stepInput('H');
      return EMPTY;
    });

    const eventsA: CombatEvent[] = [];
    const eventsB: CombatEvent[] = [];
    let firstPulseTickA = -1;
    let firstPulseTickB = -1;
    let frenzyEndTickA = -1;
    let frenzyEndTickB = -1;

    for (let i = 0; i < 300; i++) {
      const evA = engA.step(script300[i]!);
      const evB = engB.step(script300[i]!);
      eventsA.push(...evA);
      eventsB.push(...evB);

      if (firstPulseTickA < 0 && evA.some((e) => e.type === 'hit' && (e.skillId === 'summoner_s' || e.skillId === 'summoner_d'))) {
        firstPulseTickA = engA.tick;
      }
      if (firstPulseTickB < 0 && evB.some((e) => e.type === 'hit' && (e.skillId === 'summoner_s' || e.skillId === 'summoner_d'))) {
        firstPulseTickB = engB.tick;
      }
      if (frenzyEndTickA < 0 && engA.skillPrimitives.getActiveFieldsDebugV36().every((f) => f.frenzyRemainingTicks === 0)) {
        frenzyEndTickA = engA.tick;
      }
      if (frenzyEndTickB < 0 && engB.skillPrimitives.getActiveFieldsDebugV36().every((f) => f.frenzyRemainingTicks === 0)) {
        frenzyEndTickB = engB.tick;
      }

      // Tick-by-tick bit-exact hash parity across all 300 ticks!
      expect(engB.computeArenaStateHash(), `Diverged at tick offset ${i}`).toBe(engA.computeArenaStateHash());
    }

    expect(firstPulseTickA).toBeGreaterThan(0);
    expect(firstPulseTickB).toBe(firstPulseTickA);
    expect(frenzyEndTickA).toBeGreaterThan(0);
    expect(frenzyEndTickB).toBe(frenzyEndTickA);
    expect(eventsB).toEqual(eventsA);
  });
});

// ============================================================================
// SLICE C · 鸣炮 (bell_keeper · T3 Voyage) — C-1 .. C-5
// ============================================================================

describe('V36 Batch 0 · Slice C: Bell Keeper (bell_keeper) Track Fix, Stable ID, Pipeline & Full Legacy Save Lifecycle', () => {
  function makeLegacyBellKeeperSaveV35(): PlayerCampaignProfile {
    const p = makeProfile('bell_keeper', 85);
    p.awakeningTier = 3;
    p.skillPresets = [
      { name: '预设 1', skillSpLevels: { voy_bell_keeper_W: 10 }, skillTpLevels: { voy_bell_keeper_W: 4 } },
      { name: '预设 2', skillSpLevels: { voy_bell_keeper_W: 5 }, skillTpLevels: { voy_bell_keeper_W: 2 } },
      { name: '预设 3', skillSpLevels: {}, skillTpLevels: {} },
    ];
    p.activeSkillPresetIndex = 0;
    p.equippedTalismans = ['voycp_bell_keeper_W'];
    p.ownedChronicleSets = ['voyset_bell_keeper_W'];
    p.activeChronicleSetId = 'voyset_bell_keeper_W';
    p.commandBindings = { 'bell_keeper:W': ['Forward', 'Down', 'Z'] };
    return p;
  }

  it('C-1: bell_keeper Layer 0 physical track alignment (str>=int, physCrit 54, empty G hits, derived basics) & 35->36->35 zero cache contamination', () => {
    const rawPack = coreData.classPacks.bell_keeper;
    const p35Before = projectClassPackForRules(rawPack, 35);
    const p36 = projectClassPackForRules(rawPack, 36);
    const p35After = projectClassPackForRules(rawPack, 35);

    expect(p35Before).toBe(rawPack);
    expect(p35After).toBe(rawPack);
    expect(p36).not.toBe(rawPack);

    // Physical track & stats verified
    expect(p36.baseStats.str).toBeGreaterThanOrEqual(p36.baseStats.int);
    expect(p36.baseStats.physAtkBase).toBeGreaterThanOrEqual(p36.baseStats.magAtkBase);
    expect(p36.baseStats.physCritPct).toBe(54);
    const gSlot = p36.skills.find((s) => s.slotKey === 'G')!;
    expect(gSlot.timeline.hits).toHaveLength(0);
    for (const sk of p36.skills) {
      for (const h of sk.timeline.hits) {
        expect(h.damageMode).toBe('physical_percent');
      }
    }
    // Derived basic attacks align to physical_percent at rules=36 and remain magical_percent at rules=35
    expect(basicActions('bell_keeper', 36).ground.timeline.hits[0]!.damageMode).toBe('physical_percent');
    expect(basicActions('bell_keeper', 35).ground.timeline.hits[0]!.damageMode).toBe('magical_percent');

    // Controlled 35 -> 36 -> 35 simulation hash & damage check (zero cross-version cache leak)
    const runControlled = (rules: 35 | 36) => {
      const sim = makeDojoSim('bell_keeper', rules, 362001, {
        targetId: 'dojo_void_ferman',
        weaponSubType: 'hand_cannon',
        zeroCrit: true,
      });
      const hp0 = sim.enemy.hp;
      sim.step(stepInput('A'));
      stepUntilIdle(sim, 90);
      return { hash: sim.computeStateHash(), dmg: hp0 - sim.enemy.hp };
    };
    const r35a = runControlled(35);
    const r36 = runControlled(36);
    const r35b = runControlled(35);
    expect(r35b).toEqual(r35a);
    expect(r36.dmg).toBeGreaterThan(r35a.dmg); // Physical STR/physAtk fixes V35 inverted magical panel!
  });

  it('C-2: deriveSisterClassPack enforces persistent voy_bell_keeper_W ID, parent launcher handler routing, voycp/voyset + skillModifierPipeline, custom bell_keeper:W command & universal_leap lock', () => {
    const rawPack = coreData.classPacks.bell_keeper;
    // Rules <= 35 passthrough
    expect(deriveSisterClassPack(rawPack, BATCH0_BELL_KEEPER_OVERRIDES, 35).pack).toBe(rawPack);
    // Reject illegal persistent ID rename on core14 slot
    expect(() =>
      deriveSisterClassPack(
        rawPack,
        {
          ...BATCH0_BELL_KEEPER_OVERRIDES,
          skillOverrides: [
            {
              targetSlot: 'W',
              behaviorTemplateId: 'bk_light_heat_grenade',
              displayName: 'PT-15',
              skillPatch: { id: 'bk_light_heat_grenade' },
            },
          ],
        },
        36,
      ),
    ).toThrow(/P0-4/);

    const derived = deriveSisterClassPack(rawPack, BATCH0_BELL_KEEPER_OVERRIDES, 36);
    const wSkill = derived.pack.skills.find((s) => s.slotKey === 'W')!;
    expect(wSkill.id).toBe('voy_bell_keeper_W');
    expect(wSkill.behaviorTemplateId).toBe('bk_light_heat_grenade');
    expect(wSkill.name).toBe('原晶压缩炮');
    expect(wSkill.skillAliases).toContain('bk_light_heat_grenade');
    expect(derived.pack.originJobId).toBe('launcher');
    expect(derived.formSpecs['voy_bell_keeper_W']).toBeDefined();
    expect(derived.formSpecs['bk_light_heat_grenade']).toBeDefined();

    // Verify skillModifierPipeline contract directly (campaign vs arena vs studio vs baseFormSpec===null vs cube refund)
    const pipeCamp = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'campaign',
      jobId: 'bell_keeper',
      skill: wSkill,
      baseFormSpec: derived.formSpecs['voy_bell_keeper_W']!,
      tpLevel: 5,
      activeChronicleId: 'voyset_bell_keeper_W',
      equippedTalismanIds: ['voycp_bell_keeper_W'],
      isStudioTimeline: false,
    });
    expect(pipeCamp.appliedPatchIds).toEqual(
      expect.arrayContaining(['tp:voy_bell_keeper_W:lv3', 'tp:voy_bell_keeper_W:lv5', 'voyset_bell_keeper_W', 'voycp_bell_keeper_W']),
    );
    expect(pipeCamp.areaScaleMult).toBeCloseTo(1.12, 3);

    const pipeArena = SKILL_MODIFIER_PIPELINE_V36.compile({
      weaponRules: 36,
      mode: 'arena',
      jobId: 'bell_keeper',
      skill: wSkill,
      baseFormSpec: derived.formSpecs['voy_bell_keeper_W']!,
      tpLevel: 3,
      activeChronicleId: 'voyset_bell_keeper_W',
      equippedTalismanIds: ['voycp_bell_keeper_W'],
      isStudioTimeline: false,
    });
    expect(pipeArena.appliedPatchIds).toContain('tp:voy_bell_keeper_W:lv3');
    expect(pipeArena.appliedPatchIds).not.toContain('voycp_bell_keeper_W');
    expect(pipeArena.disabledReasons.some((r) => r.itemId === 'voycp_bell_keeper_W')).toBe(true);

    // Pre-deduction cube refund on voyset_bell_keeper_E
    const eSkill = derived.pack.skills.find((s) => s.slotKey === 'E')!;
    const pipeRefund = compileSkillModifierPipelineV36({
      weaponRules: 36,
      mode: 'campaign',
      jobId: 'bell_keeper',
      skill: eSkill,
      baseFormSpec: null,
      tpLevel: 0,
      activeChronicleId: 'voyset_bell_keeper_E',
      equippedTalismanIds: [],
      isStudioTimeline: false,
      baseCubeCost: 1,
    });
    expect(pipeRefund.refundColorlessCube).toBe(1);
    expect(pipeRefund.effectiveCubeCost).toBe(0);

    // Load LEGACY_BELL_KEEPER_SAVE_V35 into DungeonRunEngine(rules=36):
    // 1) Custom command bell_keeper:W (→↓Z) triggers voy_bell_keeper_W
    // 2) Routes through gunner.ts Launcher compression handler (launcher_full_compression)
    // 3) voyset_bell_keeper_W + voycp_bell_keeper_W strictly boost damage over unequipped baseline
    // 4) lockedManualSkills:['universal_leap'] blocks univ_leap manual cast
    const legacySave = makeLegacyBellKeeperSaveV35();
    const engWithBuild = makeDungeonEngine(structuredClone(legacySave), 36, {
      effectiveLockedManualSkills: ['universal_leap'],
    });
    const plainSave = makeLegacyBellKeeperSaveV35();
    plainSave.equippedTalismans = [];
    plainSave.activeChronicleSetId = null;
    const engPlain = makeDungeonEngine(plainSave, 36);

    const hp0Build = engWithBuild.enemies[0]!.hp;
    const hp0Plain = engPlain.enemies[0]!.hp;

    // Trigger W via custom command Forward -> Down -> Z and hold Z for 20t (Launcher compression hold!)
    const castEvs = feedManualCommand(engWithBuild, ['right', 'down'], 'skillZ', 20);
    expect(castEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'voy_bell_keeper_W')).toBe(true);
    for (let t = 0; t < 70; t++) engWithBuild.step(EMPTY);
    expect(engWithBuild.professionActions.state.lastTriggeredAction).toBe('launcher_full_compression');

    feedManualCommand(engPlain, ['right', 'down'], 'skillZ', 20);
    for (let t = 0; t < 70; t++) engPlain.step(EMPTY);
    expect(hp0Build - engWithBuild.enemies[0]!.hp).toBeGreaterThan((hp0Plain - engPlain.enemies[0]!.hp) * 1.35);

    // Legacy lock 'universal_leap' automatically blocks V36 'univ_leap' manual command (↓↑Space)
    const leapEvs = feedManualCommand(engWithBuild, ['down', 'up'], 'space', 1);
    expect(leapEvs.some((e) => e.skillId === 'univ_leap' || e.skillId === 'universal_leap')).toBe(false);

    // Verify CombatSimulation Dojo mode isolation: normal Dojo (realBuildActive=false) disables CP/OV9 vs Real-Build Dojo (realBuildActive=true) enables them!
    const simDojo = makeDojoSim('bell_keeper', 36, 362201);
    const wSkillDojo = simDojo.classPack.skills.find((s) => s.id === 'voy_bell_keeper_W')!;
    const planNormal = simDojo.previewCompiledCastPlan(wSkillDojo);
    expect(planNormal.appliedPatchIds).not.toContain('voycp_bell_keeper_W');
    expect(planNormal.appliedPatchIds).not.toContain('voyset_bell_keeper_W');

    simDojo.trainWith(structuredClone(legacySave), m1Data);
    simDojo.switchClass('bell_keeper');
    const wSkillReal = simDojo.classPack.skills.find((s) => s.id === 'voy_bell_keeper_W')!;
    const planReal = simDojo.previewCompiledCastPlan(wSkillReal);
    expect(planReal.appliedPatchIds).toContain('voycp_bell_keeper_W');
    expect(planReal.appliedPatchIds).toContain('voyset_bell_keeper_W');
  });

  it('C-3, C-4 & C-5: full 6-step legacy save lifecycle (rules=35 room-gate read-only -> V36 migration -> 3-preset 0->1->2->0 -> switch WM alloc/reset -> switch back & reset/re-alloc W -> JSON cold restart & double-migration strict idempotency)', () => {
    const save = makeLegacyBellKeeperSaveV35();

    // Step 1 (C-3a): rules=35 room-gate snapshot resume stays strictly read-only (0 hotbarPages mutation, 0 SP/TP refund!)
    const eng35 = makeDungeonEngine(save, 35);
    const snap35 = JSON.parse(JSON.stringify(eng35.buildRoomSnapshot()));
    const eng35Resumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: save,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 20263691,
      weaponRules: 35,
      resumeSnapshot: snap35,
    });
    expect(eng35Resumed.weaponRules).toBe(35);
    expect(save.hotbarPages).toBeUndefined();
    expect(save.skillPresets![0]!.skillSpLevels['voy_bell_keeper_W']).toBe(10);
    expect(save.skillPresets![0]!.skillTpLevels['voy_bell_keeper_W']).toBe(4);

    // Step 2 (C-3b): First V36 migration + 3-preset switching 0 -> 1 -> 2 -> 0 isolation
    const mig0 = migrateProfileToHotbarLayoutV36(save, { coreData, m1Data, presetIndex: 0 });
    expect(mig0.pageA.W).toBe('voy_bell_keeper_W');
    expect(allocateUniversalSkillSp(save, 'univ_phys_crit', 4, 36).ok).toBe(true);

    save.activeSkillPresetIndex = 1;
    migrateProfileToHotbarLayoutV36(save, { coreData, m1Data, presetIndex: 1 });
    expect(allocateUniversalSkillSp(save, 'univ_phys_crit', 2, 36).ok).toBe(true);
    expect(save.skillPresets![1]!.skillSpLevels['voy_bell_keeper_W']).toBe(5);
    expect(save.skillPresets![1]!.skillTpLevels['voy_bell_keeper_W']).toBe(2);

    save.activeSkillPresetIndex = 2;
    migrateProfileToHotbarLayoutV36(save, { coreData, m1Data, presetIndex: 2 });
    expect(save.skillPresets![2]!.skillSpLevels['voy_bell_keeper_W'] ?? 0).toBe(0);

    save.activeSkillPresetIndex = 0;
    expect(save.skillPresets![0]!.skillSpLevels['voy_bell_keeper_W']).toBe(10);
    expect(save.skillPresets![0]!.skillTpLevels['voy_bell_keeper_W']).toBe(4);
    expect(getUniversalSkillSpLevel(save, 'univ_phys_crit', 'bell_keeper', 0)).toBe(4);
    expect(getUniversalSkillSpLevel(save, 'univ_phys_crit', 'bell_keeper', 1)).toBe(2);
    expect(getUniversalSkillSpLevel(save, 'univ_phys_crit', 'bell_keeper', 2)).toBe(0);

    // Step 3 (C-4): Switch to weapon_master -> alloc universal SP & reset WM -> switch back to bell_keeper (zero cross-job drift!)
    switchActiveLineageClass(save, 'weapon_master', m1Data.gearPool);
    expect(allocateUniversalSkillSp(save, 'univ_phys_crit', 6, 36).ok).toBe(true);
    resetTraining('weapon_master', save.skillPresets![0]!, 36, save.universalSpLevelsByJob?.weapon_master?.[0]);
    expect(getUniversalSkillSpLevel(save, 'univ_phys_crit', 'weapon_master', 0)).toBe(0);
    // bell_keeper 100% untouched!
    expect(getUniversalSkillSpLevel(save, 'univ_phys_crit', 'bell_keeper', 0)).toBe(4);
    expect(save.skillPresets![0]!.skillSpLevels['voy_bell_keeper_W']).toBe(10);

    // Switch back to bell_keeper -> reset bell_keeper Preset 0 -> re-allocate voy_bell_keeper_W -> voycp/voyset immediately active!
    switchActiveLineageClass(save, 'bell_keeper', m1Data.gearPool);
    resetTraining('bell_keeper', save.skillPresets![0]!, 36, save.universalSpLevelsByJob?.bell_keeper?.[0]);
    expect(save.skillPresets![0]!.skillSpLevels['voy_bell_keeper_W']).toBeUndefined();
    expect(getUniversalSkillSpLevel(save, 'univ_phys_crit', 'bell_keeper', 0)).toBe(0);

    save.skillPresets![0]!.skillSpLevels['voy_bell_keeper_W'] = 10;
    save.skillPresets![0]!.skillTpLevels['voy_bell_keeper_W'] = 4;

    // Step 4 (C-5): Player customizes hotbar layout -> JSON.stringify -> JSON.parse cold restart -> double migration strict idempotency!
    const customLayout = assignSkillToHotbarSlotV36(save.hotbarPages!.bell_keeper![0]!, 1, 'Q', 'voy_bell_keeper_W');
    save.hotbarPages!.bell_keeper![0] = customLayout;

    const restarted: PlayerCampaignProfile = JSON.parse(JSON.stringify(save));
    const spentBefore = trainingSpent(
      'bell_keeper',
      restarted.skillPresets![0]!,
      36,
      restarted.universalSpLevelsByJob?.bell_keeper?.[0],
    );
    const budgetBefore = getSkillBuildBudgetUsage(restarted, 0, 36);

    const migA = migrateProfileToHotbarLayoutV36(restarted, { coreData, m1Data, presetIndex: 0 });
    const migB = migrateProfileToHotbarLayoutV36(restarted, { coreData, m1Data, presetIndex: 0 });
    expect(migA).toEqual(customLayout);
    expect(migB).toEqual(customLayout);
    expect(migB.pageB.Q).toBe('voy_bell_keeper_W');
    expect(restarted.commandBindings?.['bell_keeper:W']).toEqual(['Forward', 'Down', 'Z']);
    expect(restarted.equippedTalismans).toContain('voycp_bell_keeper_W');
    expect(restarted.activeChronicleSetId).toBe('voyset_bell_keeper_W');

    const spentAfter = trainingSpent(
      'bell_keeper',
      restarted.skillPresets![0]!,
      36,
      restarted.universalSpLevelsByJob?.bell_keeper?.[0],
    );
    expect(spentAfter).toEqual(spentBefore);
    expect(getSkillBuildBudgetUsage(restarted, 0, 36)).toEqual(budgetBefore);

    // Cold-restarted profile resolves full derived pack + hotbar layout + build hooks cleanly
    const engRestarted = makeDungeonEngine(restarted, 36);
    const wResolved = engRestarted.getAvailableSkills().find((s) => s.id === 'voy_bell_keeper_W')!;
    expect(wResolved.behaviorTemplateId).toBe('bk_light_heat_grenade');
    const planW = engRestarted.previewCompiledCastPlan(wResolved);
    expect(planW.appliedPatchIds).toEqual(expect.arrayContaining(['voycp_bell_keeper_W', 'voyset_bell_keeper_W']));

    // Also verify resolveEffectiveHotbarLayout preserves Page B custom slot Q
    const resolvedHotbar = resolveEffectiveHotbarLayout({
      profile: restarted,
      rules: 36,
      availableSkills: engRestarted.getAvailableSkills(),
      allCatalogSkills: getVisibleSkillCatalog('bell_keeper', 36),
    });
    expect(resolvedHotbar.pageB.Q).toBe('voy_bell_keeper_W');
  });
});
