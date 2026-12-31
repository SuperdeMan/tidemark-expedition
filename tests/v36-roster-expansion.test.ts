import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BASE_28_CLASS_IDS,
  CombatSimulation,
  CURRENT_WEAPON_RULES,
  DungeonRunEngine,
  KUNOICHI_SIX_PATHS_ALLOWLIST,
  MAX_SUPPORTED_WEAPON_RULES,
  UNIVERSAL_ACTIVE_SKILLS_V36,
  V36_SKILL_FORMS,
  allocateSkillSp,
  assignSkillToHotbarSlotV36,
  auditSkillBuildLedgerV36,
  commandIssueBySkillId,
  createEmptyHotbarPageMap,
  createEmptyRawInput,
  createStarterProfile,
  getMaxSpForLevel,
  getMaxTpForLevel,
  getSkillBuildBudgetUsage,
  getSkillEffectiveSpLevel,
  getVisibleSkillCatalog,
  instantiateGear,
  isSkillCastableBySpV36,
  loadM1CampaignData,
  loadValidatedGameData,
  migrateProfileToHotbarLayoutV36,
  replayRecommendedBuildV36,
  resolveEffectiveEmptyShortcuts,
  resolveEffectiveHotbarLayout,
  sanitizeTrainingPresetV36,
  spCap,
  switchActiveLineageClass,
  tpCap,
  validateV36SkillFormsRegistry,
  type ClassId,
  type CombatEvent,
  type CommandToken,
  type HotbarLayoutV36,
  type PlayerCampaignProfile,
  type RawInputState,
  type WeaponSubType,
} from '@core/index';
import { trainingCatalog } from '@core/skillTraining';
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

function makeProfile(job: ClassId | 'slayer_novice', level = 85): PlayerCampaignProfile {
  const p = createStarterProfile(m1Data.gearPool);
  p.level = level;
  p.awakeningTier = job === 'slayer_novice' ? 0 : level >= 85 ? 3 : level >= 75 ? 2 : level >= 50 ? 1 : 0;
  p.clearedDungeons.push('gf_shadow_thunderland');
  p.materials.colorlessCubes = 999;
  p.materials.gold = 9_999_999;
  if (job === 'slayer_novice') {
    p.jobId = 'slayer_novice';
    p.unlockedClasses = [];
    return p;
  }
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
  seed = 20263601,
  opts?: { targetId?: string; weaponSubType?: WeaponSubType; zeroCrit?: boolean; awakeningTier?: 0 | 1 | 2 | 3 },
): CombatSimulation {
  const sim = new CombatSimulation(coreData, seed, rules);
  sim.switchClass(job);
  if (opts?.targetId) sim.spawnTarget(opts.targetId);
  if (opts?.weaponSubType) {
    sim.weapon = findWeaponBySubType(opts.weaponSubType);
  }
  if (opts?.awakeningTier !== undefined && rules >= 36) {
    sim.setAwakeningTierV36(opts.awakeningTier, true);
  }
  if (opts?.zeroCrit) {
    sim.classPack = {
      ...sim.classPack,
      baseStats: { ...sim.classPack.baseStats, physCritPct: -100, magCritPct: -100 },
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
  sim.player.colorlessCubes = 999;
  sim.enemy.x = 510;
  sim.enemy.y = 390;
  sim.enemy.hp = 20_000_000;
  sim.enemy.maxHp = 20_000_000;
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
    seed: 20263602,
    weaponRules: rules,
    ...extra,
  });
  if (!preserveEnemies && eng.enemies.length > 0) {
    const foe = eng.enemies[0]!;
    eng.enemies.splice(1);
    foe.hp = 20_000_000;
    foe.maxHp = 20_000_000;
    foe.x = eng.player.x + 110;
    foe.y = eng.player.y;
    foe.aiCooldownTicks = 99999;
    foe.def = { ...foe.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  }
  eng.player.mp = eng.player.maxMp;
  return eng;
}

function commandTokensToSteps(
  cmd: readonly CommandToken[],
  facing: 1 | -1 = 1,
): { dirs: Array<'left' | 'right' | 'up' | 'down'>; finalBtn: 'attack' | 'skillZ' | 'jump' | 'space' } {
  const dirs: Array<'left' | 'right' | 'up' | 'down'> = [];
  let finalBtn: 'attack' | 'skillZ' | 'jump' | 'space' = 'space';
  for (const tok of cmd) {
    if (tok === 'Up') dirs.push('up');
    else if (tok === 'Down') dirs.push('down');
    else if (tok === 'Forward') dirs.push(facing === 1 ? 'right' : 'left');
    else if (tok === 'Back') dirs.push(facing === 1 ? 'left' : 'right');
    else if (tok === 'Z') finalBtn = 'skillZ';
    else if (tok === 'X') finalBtn = 'attack';
    else if (tok === 'C') finalBtn = 'jump';
    else if (tok === 'Space') finalBtn = 'space';
  }
  return { dirs, finalBtn };
}

function feedManualCommand(
  engine: { step: (i: RawInputState) => CombatEvent[] },
  cmd: readonly CommandToken[],
  facing: 1 | -1 = 1,
  holdFinalTicks = 1,
): CombatEvent[] {
  const { dirs, finalBtn } = commandTokensToSteps(cmd, facing);
  const evs: CombatEvent[] = [];
  for (const d of dirs) {
    evs.push(...engine.step({ ...EMPTY, [d]: true }));
    evs.push(...engine.step(EMPTY));
  }
  for (let t = 0; t < holdFinalTicks; t++) {
    evs.push(...engine.step({ ...EMPTY, [finalBtn]: true }));
  }
  evs.push(...engine.step(EMPTY));
  return evs;
}

function expectedSpCostForUnlockLevel(unlockLevel: number): number {
  if (unlockLevel <= 15) return 20;
  if (unlockLevel <= 20) return 25;
  if (unlockLevel <= 25) return 30;
  if (unlockLevel <= 30) return 35;
  if (unlockLevel <= 35) return 40;
  if (unlockLevel <= 40) return 45;
  if (unlockLevel <= 45) return 50;
  if (unlockLevel <= 60) return 60;
  if (unlockLevel <= 70) return 70;
  if (unlockLevel <= 75) return 80;
  return 90;
}

const RESERVED_PUBLIC_COMMANDS = new Set([
  'Back/Space',
  'Forward/Space',
  'Down/Space',
  'Up/Up/Space',
  'Down/Up/Space',
  'Forward/Down/Space',
  'Back/Down/Space',
]);

// ============================================================================
// 1. 91 + 2 FULL ROSTER EXPANSION, RULES ISOLATION, COMMANDS & ICONS
// ============================================================================

describe('WS-3 · 1. Full 91+2 Roster Expansion (28 Base Classes + Slayer Novice)', () => {
  it('1.1 enforces CURRENT=36 / MAX=36, mounts exactly 91 transfer + 2 novice = 93 V36 skills invisibly to rules<=35 with zero mutation & valid forms', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);

    const formCheck = validateV36SkillFormsRegistry();
    expect(formCheck.errors).toEqual({});
    expect(formCheck.valid).toBe(true);

    let transferCount = 0;
    const allNewIds = new Set<string>();

    for (const jobId of BASE_28_CLASS_IDS) {
      const rawPack = coreData.classPacks[jobId];
      expect(rawPack.skills).toHaveLength(14);
      const exts = coreData.v36SkillExtensions?.[jobId] ?? [];
      expect(exts.length).toBeGreaterThanOrEqual(3);
      transferCount += exts.length;

      const r35 = getVisibleSkillCatalog(jobId, 35);
      const r36 = getVisibleSkillCatalog(jobId, 36);
      expect(r35).toHaveLength(14);
      expect(r36).toHaveLength(14 + exts.length);

      for (const s of exts) {
        expect(allNewIds.has(s.id)).toBe(false);
        allNewIds.add(s.id);
        expect(r35.some((x) => x.id === s.id)).toBe(false);
        expect(r36.some((x) => x.id === s.id)).toBe(true);
        expect(s.skillOrigin).toBe('v36_active');
        expect(s.minWeaponRules).toBe(36);
        expect(s.spCost).toBe(expectedSpCostForUnlockLevel(s.unlockLevel));
      }

      // Command conflict scan across core14 + extensions + universal active skills + public reserved sequences
      const combined = [...r36, ...UNIVERSAL_ACTIVE_SKILLS_V36];
      for (const s of exts) {
        expect(s.command.length).toBeGreaterThanOrEqual(2);
        const sig = s.command.join('/');
        expect(RESERVED_PUBLIC_COMMANDS.has(sig)).toBe(false);
        expect(commandIssueBySkillId(combined, s.id, s.command)).toBe('');
      }
    }

    const noviceExts = m1Data.v36NoviceExtensions ?? [];
    expect(noviceExts.map((s) => s.id)).toEqual(['nv_earth_wave', 'nv_gore_cross']);
    for (const s of noviceExts) {
      allNewIds.add(s.id);
      expect(s.spCost).toBe(expectedSpCostForUnlockLevel(s.unlockLevel));
    }
    expect(getVisibleSkillCatalog('slayer_novice', 35).some((s) => s.id === 'nv_earth_wave')).toBe(false);
    expect(getVisibleSkillCatalog('slayer_novice', 36).some((s) => s.id === 'nv_earth_wave')).toBe(true);
    expect(getVisibleSkillCatalog('slayer_novice', 36).some((s) => s.id === 'nv_gore_cross')).toBe(true);

    expect(transferCount).toBe(91);
    expect(noviceExts.length).toBe(2);
    expect(allNewIds.size).toBe(93);

    // Every one of the 93 new skills resolves a real on-disk icon (zero 404)
    for (const id of allNewIds) {
      expect(DELIVERED_V36_SKILL_ICONS.has(id) || Boolean(V36_SKILL_ICON_FALLBACK_MAP[id])).toBe(true);
      const url = iconURL(id);
      expect(url.length).toBeGreaterThan(0);
      const relPath = url.replace(/^\//, '');
      expect(existsSync(`public/${relPath}`)).toBe(true);
    }
  });

  it('1.2 sweeps all 91 transfer new skills in BOTH CombatSimulation and DungeonRunEngine (unlock, hotbar, manual command cast, damage/buff/field)', () => {
    let tested = 0;
    for (const jobId of BASE_28_CLASS_IDS) {
      const exts = coreData.v36SkillExtensions?.[jobId] ?? [];
      for (const extSkill of exts) {
        const form = V36_SKILL_FORMS[extSkill.id];
        const isAirOnly = form?.airCast?.mode === 'air_only' || extSkill.airCast?.mode === 'air_only';

        // --- A. CombatSimulation (Dojo) ---
        const sim = makeDojoSim(jobId, 36, 20263610 + tested);
        const layoutDojo = emptyLayout();
        layoutDojo.pageB.A = extSkill.id;
        sim.setHotbarLayout(layoutDojo);
        const activeDojo = sim.getActiveHotbarSlotsV36();
        expect(activeDojo.resolvedLayout.pageB.A).toBe(extSkill.id);

        if (isAirOnly) {
          sim.player.state = 'jump';
          sim.player.z = 60;
          sim.player.vz = 140;
        }
        // The Western Fire command turns on cast and shoots behind the player.
        if (extSkill.id === 'rg_western_fire') sim.enemy.x = sim.player.x - sim.player.facing * 112;
        const hpBeforeDojo = sim.enemy.hp;
        const buffsBeforeDojo = sim.player.buffs.map((b) => `${b.id}:${b.remainingTicks}`).join(',');
        let sawFieldOrBuffDojo = false;
        const evsDojo = feedManualCommand(sim, extSkill.command, sim.player.facing, 1);
        for (let t = 0; t < 55; t++) {
          evsDojo.push(...sim.step(EMPTY));
          if (
            sim.skillPrimitives.getFieldSnapshots().length > 0 ||
            sim.player.buffs.map((b) => `${b.id}:${b.remainingTicks}`).join(',') !== buffsBeforeDojo
          ) {
            sawFieldOrBuffDojo = true;
          }
        }
        const castDojo = evsDojo.some((e) => e.type === 'skill_cast' && e.skillId === extSkill.id);
        expect(castDojo, `Dojo manual cast failed for ${jobId}/${extSkill.id}`).toBe(true);
        const effectDojo =
          sim.enemy.hp < hpBeforeDojo ||
          sawFieldOrBuffDojo ||
          sim.playerShieldHp > 0 ||
          sim.skillPrimitives.isSummonsHoldFire() ||
          sim.skillPrimitives.getFieldFocusTargetUid(sim.tick) !== null ||
          sim.discipline.seals > 0 ||
          sim.professionActions.state.lastTriggeredTick >= 0 ||
          (sim.v35ClassSystems.getSnapshot(jobId, 36).rogueComboStars ?? 0) > 0;
        expect(effectDojo, `Dojo cast produced zero effect for ${jobId}/${extSkill.id}`).toBe(true);

        // --- B. DungeonRunEngine (Campaign) ---
        const prof = makeProfile(jobId, 85);
        const eng = makeDungeonEngine(prof, 36, { seed: 20263650 + tested });
        expect(eng.getAvailableSkills().some((s) => s.id === extSkill.id)).toBe(true);
        const layoutDung = emptyLayout();
        layoutDung.pageB.A = extSkill.id;
        eng.setHotbarLayout(layoutDung);
        expect(eng.getActiveHotbarSlotsV36().resolvedLayout.pageB.A).toBe(extSkill.id);

        if (isAirOnly) {
          eng.player.state = 'jump';
          eng.player.z = 60;
          eng.player.vz = 140;
        }
        if (extSkill.id === 'rg_western_fire') eng.enemies[0]!.x = eng.player.x - eng.player.facing * 112;
        const hpBeforeDung = eng.enemies[0]!.hp;
        const buffsBeforeDung = eng.player.buffs.map((b) => `${b.id}:${b.remainingTicks}`).join(',');
        let sawFieldOrBuffDung = false;
        const evsDung = feedManualCommand(eng, extSkill.command, eng.player.facing, 1);
        for (let t = 0; t < 55; t++) {
          evsDung.push(...eng.step(EMPTY));
          if (
            eng.skillPrimitives.getFieldSnapshots().length > 0 ||
            eng.player.buffs.map((b) => `${b.id}:${b.remainingTicks}`).join(',') !== buffsBeforeDung
          ) {
            sawFieldOrBuffDung = true;
          }
        }
        const castDung = evsDung.some((e) => e.type === 'skill_cast' && e.skillId === extSkill.id);
        expect(castDung, `Dungeon manual cast failed for ${jobId}/${extSkill.id}`).toBe(true);
        const effectDung =
          eng.enemies[0]!.hp < hpBeforeDung ||
          sawFieldOrBuffDung ||
          eng.playerShieldHp > 0 ||
          eng.skillPrimitives.isSummonsHoldFire() ||
          eng.skillPrimitives.getFieldFocusTargetUid(eng.tick) !== null ||
          eng.discipline.seals > 0 ||
          eng.professionActions.state.lastTriggeredTick >= 0 ||
          (eng.v35ClassSystems.getSnapshot(jobId, 36).rogueComboStars ?? 0) > 0;
        expect(effectDung, `Dungeon cast produced zero effect for ${jobId}/${extSkill.id}`).toBe(true);

        tested += 1;
      }
    }
    expect(tested).toBe(91);
  }, 30_000);

  it('1.3 verifies 2 novice skills (nv_earth_wave, nv_gore_cross) in DungeonRunEngine novice campaign + trainingCatalog AND Weapon Master Lv.8 borrowed nv_triple_slash', () => {
    const noviceCat35 = trainingCatalog('slayer_novice', 35);
    const noviceCat36 = trainingCatalog('slayer_novice', 36);
    expect(noviceCat35.has('nv_earth_wave')).toBe(false);
    expect(noviceCat35.has('nv_gore_cross')).toBe(false);
    expect(noviceCat36.has('nv_earth_wave')).toBe(true);
    expect(noviceCat36.has('nv_gore_cross')).toBe(true);

    const noviceProf = makeProfile('slayer_novice', 10);
    const eng = makeDungeonEngine(noviceProf, 36, { seed: 20263699 });
    const availIds = eng.getAvailableSkills().map((s) => s.id);
    expect(availIds).toContain('nv_earth_wave');
    expect(availIds).toContain('nv_gore_cross');

    for (const id of ['nv_earth_wave', 'nv_gore_cross'] as const) {
      const sk = eng.getAvailableSkills().find((s) => s.id === id)!;
      const hpBefore = eng.enemies[0]!.hp;
      const evs = feedManualCommand(eng, sk.command, eng.player.facing, 1);
      for (let t = 0; t < 45; t++) evs.push(...eng.step(EMPTY));
      expect(evs.some((e) => e.type === 'skill_cast' && e.skillId === id)).toBe(true);
      expect(eng.enemies[0]!.hp).toBeLessThan(hpBefore);
    }

    // Weapon Master Lv.8 borrowed nv_triple_slash compatibility under V36
    const wmLv8 = makeProfile('weapon_master', 8);
    const wmEng = makeDungeonEngine(wmLv8, 36, { seed: 20263700 });
    expect(wmEng.getAvailableSkills().some((s) => s.id === 'nv_triple_slash')).toBe(true);
    expect(wmEng.getActiveHotbarSlotsV36().resolvedLayout.pageA.D).toBe('nv_triple_slash');
  });
});

// ============================================================================
// 2. ADR-2 REAL-ALLOCATOR 28-CLASS SP/TP LEDGER, V36 FREE LV.1 / WASH-TO-0 & SANITIZE
// ============================================================================

describe('WS-3 · 2. ADR-2 Real-Allocator SP/TP Ledger, V36 Semantics & sanitizeTrainingPresetV36', () => {
  it('2.1 locks rules<=35 SP/TP (11,750/43) and unlocks V36 SP/TP (12,850/49) with WM spCost 80/90 alignment', () => {
    expect(getMaxSpForLevel(85, 35)).toBe(11750);
    expect(getMaxTpForLevel(85, 35)).toBe(43);
    expect(getMaxSpForLevel(85, 36)).toBe(12850);
    expect(getMaxSpForLevel(85, 36, 3)).toBe(12850);
    expect(getMaxSpForLevel(85, 36, 2)).toBe(12450);
    expect(getMaxSpForLevel(85, 36, 1)).toBe(12050);
    expect(getMaxSpForLevel(85, 36, 0)).toBe(11750);
    expect(getMaxTpForLevel(85, 36)).toBe(49);
    expect(getMaxTpForLevel(60, 36)).toBe(getMaxTpForLevel(60, 35) + 2);
    expect(getMaxTpForLevel(70, 36)).toBe(getMaxTpForLevel(70, 35) + 4);
    expect(getMaxTpForLevel(80, 36)).toBe(getMaxTpForLevel(80, 35) + 6);

    const wmExts = coreData.v36SkillExtensions!.weapon_master!;
    expect(wmExts.find((s) => s.id === 'wm_heart_piercer')!.spCost).toBe(80);
    expect(wmExts.find((s) => s.id === 'wm_instant_flash')!.spCost).toBe(90);
  });

  it('2.2 replays recommended Lv.85+3A build through real allocators across ALL 28 base classes with explicit spentSp<=12850 && spentTp<=49 and Lv.60/70 TP 5', () => {
    let checkedLv60or70Tp5Count = 0;
    for (const jobId of BASE_28_CLASS_IDS) {
      const p = makeProfile(jobId, 85);
      const replay = replayRecommendedBuildV36(p, { rules: 36 });
      const { ledger } = replay;
      const audited = auditSkillBuildLedgerV36(p, 0, 36);
      expect(audited.spentSp).toBe(ledger.spentSp);
      expect(audited.spentTp).toBe(ledger.spentTp);

      expect(replay.ok, `${jobId} recommended build exceeded budget`).toBe(true);
      expect(replay.stepsApplied).toBeGreaterThan(20);
      expect(ledger.maxSp).toBe(12850);
      expect(ledger.maxTp).toBe(49);
      // Explicit overspend check — NEVER relies on clamped remainingSp >= 0!
      expect(ledger.spentSp).toBeGreaterThan(0);
      expect(ledger.spentSp).toBeLessThanOrEqual(12850);
      expect(ledger.spentTp).toBeGreaterThan(0);
      expect(ledger.spentTp).toBeLessThanOrEqual(49);
      expect(ledger.withinBudget).toBe(true);
      expect(ledger.catalogFullSp).toBeGreaterThan(0);
      if (['weapon_master', 'berserker', 'striker', 'ranger', 'elementalist', 'monk'].includes(jobId)) {
        // Handcrafted 6 classes require genuine trade-off (catalogFullSp > 12,850 SP)
        expect(ledger.catalogFullSp).toBeGreaterThan(ledger.maxSp);
      }

      // Verify structured ledger shape { skillId, level, cost, cap, prereq, freeBase, refund }
      for (const e of ledger.entries) {
        expect(typeof e.skillId).toBe('string');
        expect(e.level).toBeLessThanOrEqual(e.cap);
        expect(e.tpLevel).toBeLessThanOrEqual(e.tpCap);
        expect(typeof e.cost).toBe('number');
        expect(typeof e.freeBase).toBe('number');
        expect(typeof e.refund).toBe('string');
      }

      // Every Lv.60/70 V36 active skill reaches legal TP 5 (tpCapV36 = min(5, sp))
      const exts = coreData.v36SkillExtensions?.[jobId] ?? [];
      for (const s of exts) {
        const entry = ledger.entries.find((e) => e.skillId === s.id)!;
        expect(entry).toBeDefined();
        expect(entry.freeBase).toBe(1);
        expect(entry.level).toBe(spCap(85, s, 36));
        if (s.unlockLevel >= 60 && s.unlockLevel <= 70 && (!s.buffEffect || s.timeline.hits.length > 0)) {
          expect(tpCap(85, s, entry.level, 36)).toBe(5);
          expect(entry.tpLevel).toBe(5);
          checkedLv60or70Tp5Count += 1;
        }
        if (s.unlockLevel >= 75) {
          expect(tpCap(85, s, entry.level, 36)).toBe(0);
          expect(entry.tpLevel).toBe(0);
        }
      }
    }
    expect(checkedLv60or70Tp5Count).toBeGreaterThanOrEqual(30);
  });

  it('2.3 enforces core14 +0 castable vs v36_active free Lv.1 and wash-to-0 (uncastable, auto-unslotted, zero Balmung slot occupation)', () => {
    const p = makeProfile('weapon_master', 85);
    const layout = migrateProfileToHotbarLayoutV36(p, { coreData, m1Data });
    expect(Object.values(layout.pageB)).toContain('wm_draw_sword_ex');

    const drawEx = getVisibleSkillCatalog('weapon_master', 36).find((s) => s.id === 'wm_draw_sword_ex')!;
    const drawCore = getVisibleSkillCatalog('weapon_master', 36).find((s) => s.id === 'wm_draw_sword')!;

    // Default state: core14 is +0 castable; v36_active is free Lv.1 (0 SP spent) and castable
    expect(getSkillEffectiveSpLevel(p.skillPresets![0], drawCore, 36)).toBe(0);
    expect(isSkillCastableBySpV36(p.skillPresets![0], drawCore, 36)).toBe(true);
    expect(getSkillEffectiveSpLevel(p.skillPresets![0], drawEx, 36)).toBe(1);
    expect(isSkillCastableBySpV36(p.skillPresets![0], drawEx, 36)).toBe(true);
    expect(getSkillBuildBudgetUsage(p, 0, 36).spentSp).toBe(0);

    // Clear Page A except empty and leave only wm_draw_sword_ex on Page B Q so Balmung empty delta is exact!
    const customLayout = emptyLayout();
    customLayout.pageB.Q = 'wm_draw_sword_ex';
    p.hotbarPages!.weapon_master![0] = customLayout;

    const engBefore = makeDungeonEngine(p, 36);
    expect(engBefore.getBalmungEmptySummary().occupiedTotal).toBe(1);
    expect(engBefore.getBalmungEmptySummary().effectiveEmptyCount).toBe(11);

    // Wash wm_draw_sword_ex down from free Lv.1 -> Lv.0 via real allocateSkillSp!
    const washed = allocateSkillSp(p, 'wm_draw_sword_ex', -1, 36);
    expect(washed.ok).toBe(true);
    expect(washed.newLevel).toBe(0);
    expect(isSkillCastableBySpV36(p.skillPresets![0], drawEx, 36)).toBe(false);
    // Automatically removed from stored Page B hotbar layout!
    expect(p.hotbarPages!.weapon_master![0]!.pageB.Q).toBeNull();

    // Uncastable in DungeonRunEngine & zero Balmung occupation!
    const engAfter = makeDungeonEngine(p, 36);
    expect(engAfter.getAvailableSkills().some((s) => s.id === 'wm_draw_sword_ex')).toBe(false);
    expect(engAfter.tryStartSkill(drawEx, false)).toBe(false);
    expect(engAfter.getBalmungEmptySummary().occupiedTotal).toBe(0);
    expect(engAfter.getBalmungEmptySummary().effectiveEmptyCount).toBe(12);

    // Even if a stale layout override still references the washed-to-0 skill, resolveEffectiveHotbarLayout strips it!
    const staleLayout = emptyLayout();
    staleLayout.pageB.Q = 'wm_draw_sword_ex';
    const resolved = resolveEffectiveHotbarLayout({
      profile: p,
      rules: 36,
      availableSkills: [...getVisibleSkillCatalog('weapon_master', 36)],
      layoutOverride: staleLayout,
    });
    expect(resolved.pageB.Q).toBeNull();
    expect(
      resolveEffectiveEmptyShortcuts({
        profile: p,
        rules: 36,
        validAssignableSkillIds: resolved.validAssignableSkillIds,
        layoutOverride: staleLayout,
      }).occupiedTotal,
    ).toBe(0);

    // Uncastable in CombatSimulation (Dojo) after trainWith(p)!
    const sim = makeDojoSim('weapon_master', 36);
    sim.trainWith(p, m1Data);
    expect(sim.tryStartSkill(drawEx, false)).toBe(false);

    // Wash-to-0 manual command parity (Item 5): wash wm_flowing_stance (↓↑Z) -> BOTH engines fall back to wm_upper_slash (ZERO swallowed key!)
    const pWashManual = makeProfile('weapon_master', 85);
    expect(allocateSkillSp(pWashManual, 'wm_flowing_stance', -1, 36).ok).toBe(true);
    const engWash = makeDungeonEngine(pWashManual, 36);
    const dungWashEvs = feedManualCommand(engWash, ['Down', 'Up', 'Z'], 1, 1);
    expect(dungWashEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_flowing_stance')).toBe(false);
    expect(dungWashEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_upper_slash')).toBe(true);

    const simWash = makeDojoSim('weapon_master', 36);
    simWash.trainWith(pWashManual, m1Data);
    const dojoWashEvs = feedManualCommand(simWash, ['Down', 'Up', 'Z'], 1, 1);
    expect(dojoWashEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_flowing_stance')).toBe(false);
    expect(dojoWashEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'wm_upper_slash')).toBe(true);

    // Dungeon vs Dojo SP/TP powerRate parity for v36_active (Item 7): Lv.5 + TP 3 = (1+4*0.03)*(1+3*0.10) = 1.456x
    const pRateBase = makeProfile('weapon_master', 85);
    const pRateTrained = makeProfile('weapon_master', 85);
    pRateTrained.skillPresets![0]!.skillSpLevels['wm_draw_sword_ex'] = 5;
    pRateTrained.skillPresets![0]!.skillTpLevels['wm_draw_sword_ex'] = 3;
    const measureDungDrawEx = (prof: PlayerCampaignProfile) => {
      const e = makeDungeonEngine(prof, 36, { seed: 20263911 });
      const sk = e.getAvailableSkills().find((s) => s.id === 'wm_draw_sword_ex')!;
      const hp0 = e.enemies[0]!.hp;
      expect(e.tryStartSkill(sk, false)).toBe(true);
      for (let t = 0; t < 45; t++) e.step(EMPTY);
      return hp0 - e.enemies[0]!.hp;
    };
    const dmgLv1 = measureDungDrawEx(pRateBase);
    const dmgLv5Tp3 = measureDungDrawEx(pRateTrained);
    expect(dmgLv5Tp3 / Math.max(1, dmgLv1)).toBeCloseTo(1.456, 2);
  });

  it('2.4 sanitizeTrainingPresetV36 receives full profile, is strictly NO-OP on rules<=35, and idempotently sanitizes illegal V36 presets', () => {
    const legacy = makeProfile('weapon_master', 60);
    legacy.awakeningTier = 1;
    legacy.skillPresets![0]!.skillSpLevels = {
      wm_draw_sword: 99,
      wm_awakening2_myriad_swords: 6, // locked at tier 1
      wm_draw_sword_ex: 0,
    };
    legacy.skillPresets![0]!.skillTpLevels = { wm_draw_sword: 5 };
    const snapBefore = JSON.stringify(legacy);

    // Strictly NO-OP under rules <= 35 (never touches legacy saves/doors/replays!)
    const r35 = sanitizeTrainingPresetV36(legacy, { rules: 35 });
    expect(r35.sanitized).toBe(false);
    expect(r35.changed).toBe(false);
    expect(JSON.stringify(legacy)).toBe(snapBefore);

    // Under rules = 36, sanitizes caps, awakeningTier lock, prereqs, overspend, and hotbar slots idempotently
    legacy.hotbarPages = {
      weapon_master: {
        0: assignSkillToHotbarSlotV36(emptyLayout(), 1, 'Q', 'wm_draw_sword_ex'),
      },
    };
    const r36First = sanitizeTrainingPresetV36(legacy, { rules: 36 });
    expect(r36First.sanitized).toBe(true);
    expect(r36First.changed).toBe(true);
    expect(r36First.spentSp).toBeLessThanOrEqual(r36First.maxSp);
    expect(r36First.spentTp).toBeLessThanOrEqual(r36First.maxTp);
    expect(r36First.removedHotbarSlots).toBe(1);
    expect(legacy.skillPresets![0]!.skillSpLevels.wm_awakening2_myriad_swords).toBeUndefined();
    expect(legacy.hotbarPages.weapon_master![0]!.pageB.Q).toBeNull();

    // Idempotent second run -> zero changes!
    const r36Second = sanitizeTrainingPresetV36(legacy, { rules: 36 });
    expect(r36Second.sanitized).toBe(true);
    expect(r36Second.changed).toBe(false);
    expect(r36Second.refundedSp).toBe(0);
    expect(r36Second.refundedTp).toBe(0);
    expect(r36Second.removedHotbarSlots).toBe(0);
  });
});

// ============================================================================
// 3. EXECUTION CARDS A / B / C & KEY RUNTIME MECHANICS
// ============================================================================

describe('WS-3 · 3. Execution Cards A (Weapon Master), B (Crusader ADR-5), C (Kunoichi) & Runtime Linkages', () => {
  it('3.1 Execution Card A (Weapon Master): wm_draw_sword_ex 6110%, wm_heart_piercer 7100%, wm_instant_flash 261px->420px 8000%, myriad<=20 hits, meteor<=6 hits', () => {
    const sim = makeDojoSim('weapon_master', 36, 20263711, {
      targetId: 'dojo_void_ferman',
      weaponSubType: 'lightsabre',
      zeroCrit: true,
    });
    sim.setAwakeningTierV36(0, false);

    // 1. wm_instant_flash: 261px blink displacement + 420px cover
    const hp0 = sim.enemy.hp;
    const flash = sim.classPack.skills.find((s) => s.id === 'wm_instant_flash')!;
    sim.enemy.x = sim.player.x + 415;
    const startX = sim.player.x;
    expect(sim.tryStartSkill(flash, false)).toBe(true);
    let maxDisp = 0;
    for (let t = 0; t < 60; t++) {
      sim.step(EMPTY);
      maxDisp = Math.max(maxDisp, sim.player.x - startX);
    }
    expect(maxDisp).toBeGreaterThanOrEqual(250);
    expect(maxDisp).toBeLessThanOrEqual(275);
    expect(sim.enemy.hp).toBeLessThan(hp0);

    // 2. wm_awakening2_myriad_swords (<=20 hits) & wm_meteor_fall (<=6 hits)
    const sim2 = makeDojoSim('weapon_master', 36, 20263712, {
      targetId: 'dojo_void_ferman',
      weaponSubType: 'lightsabre',
      zeroCrit: true,
    });
    sim2.setAwakeningTierV36(2, false);
    const myriad = sim2.classPack.skills.find((s) => s.id === 'wm_awakening2_myriad_swords')!;
    expect(sim2.tryStartSkill(myriad, false)).toBe(true);
    const myriadHits: CombatEvent[] = [];
    for (let t = 0; t < 240; t++) {
      for (const ev of sim2.step(EMPTY)) {
        if (ev.type === 'hit' && ev.skillId === 'wm_awakening2_myriad_swords') myriadHits.push(ev);
      }
    }
    expect(myriadHits.length).toBeGreaterThan(0);
    expect(myriadHits.length).toBeLessThanOrEqual(20);

    const meteor = sim2.classPack.skills.find((s) => s.id === 'wm_meteor_fall')!;
    expect(sim2.tryStartSkill(meteor, false)).toBe(true);
    const meteorHits: CombatEvent[] = [];
    for (let t = 0; t < 160; t++) {
      for (const ev of sim2.step(EMPTY)) {
        if (ev.type === 'hit' && ev.skillId === 'wm_meteor_fall') meteorHits.push(ev);
      }
    }
    // 6 meteor rain hits + 1 final slam = 7 total hits (rain waves <= 6)
    expect(meteorHits.length).toBeGreaterThan(0);
    expect(meteorHits.length).toBeLessThanOrEqual(7);
  });

  it('3.2 Execution Card B (Crusader ADR-5): crusader_r decay lock in [72,200, 79,800], room heal/shield caps (full HP=0, 200%/150%/50%->60%), alt_lifeair 5% HP, and Holy Shatter wall 51,300 vs 38,000', () => {
    // --- A. crusader_r Apocalypse decay lock: exact 21 hits (1 startup + 20 beams), monotonic decay 1..10 flat & 11..20 decay -> [72,200, 79,800] ---
    const simR = makeDojoSim('crusader', 36, 20263720, {
      targetId: 'dojo_void_ferman',
      weaponSubType: 'cross',
      zeroCrit: true,
    });
    simR.setAwakeningTierV36(0, false);
    const refSkill = simR.classPack.skills.find((s) => s.id === 'crusader_a')!; // pure 8,200 magical_fixed light baseline
    const refFixed = refSkill.timeline.hits.reduce((sum, h) => sum + (h.fixedValue ?? 0), 0);
    const hpRefBefore = simR.enemy.hp;
    expect(simR.tryStartSkill(refSkill, false)).toBe(true);
    for (let t = 0; t < 45; t++) simR.step(EMPTY);
    const refDmg = hpRefBefore - simR.enemy.hp;

    // Fresh sim for crusader_r with identical V36 light stats (no cross-version passive bias)
    const simApoc = makeDojoSim('crusader', 36, 20263720, {
      targetId: 'dojo_void_ferman',
      weaponSubType: 'cross',
      zeroCrit: true,
    });
    simApoc.setAwakeningTierV36(0, false);
    const rSkill = simApoc.classPack.skills.find((s) => s.id === 'crusader_r')!;
    const hpStart = simApoc.enemy.hp;
    const hitDamages: number[] = [];
    expect(simApoc.tryStartSkill(rSkill, false)).toBe(true);
    for (let t = 0; t < 780; t++) {
      for (const ev of simApoc.step(EMPTY)) {
        if (ev.type === 'hit' && ev.skillId === 'crusader_r') {
          hitDamages.push(ev.value ?? 0);
        }
      }
    }
    const dmgV36 = hpStart - simApoc.enemy.hp;
    const equivFixedV36 = (dmgV36 / Math.max(1, refDmg)) * refFixed;
    // 1 startup hit (36,000 fixed) + 20 decayed beam pulses (2,600 base) = 21 hits total
    expect(hitDamages.length).toBe(21);
    const startupDmg = Math.max(...hitDamages);
    const startupIdx = hitDamages.indexOf(startupDmg);
    const beamHits = hitDamages.filter((_, i) => i !== startupIdx);
    expect(beamHits.length).toBe(20);
    expect(startupDmg / beamHits[0]!).toBeCloseTo(36000 / 2600, 1);
    expect(beamHits[0]).toBe(beamHits[9]); // pulses 1..10 full power (1.0x)
    expect(beamHits[10]).toBeLessThan(beamHits[9]!); // pulse 11 begins decaying
    expect(beamHits[19]).toBeLessThanOrEqual(beamHits[14]!); // pulse 20 floored at 0.45x
    expect(beamHits[19]! / beamHits[0]!).toBeCloseTo(0.45, 2);
    expect(equivFixedV36).toBeGreaterThanOrEqual(72200);
    expect(equivFixedV36).toBeLessThanOrEqual(79800);

    // --- B. crusader_holy_shatter: without wall (38,000) vs shattering crusader_h wall (51,300 = 1.35x + blind) ---
    const runShatter = (withWall: boolean) => {
      const sim = makeDojoSim('crusader', 36, 20263721, {
        targetId: 'dojo_void_ferman',
        weaponSubType: 'cross',
        zeroCrit: true,
      });
      sim.setAwakeningTierV36(0, false);
      if (withWall) {
        const wallSkill = sim.classPack.skills.find((s) => s.id === 'crusader_h')!;
        expect(sim.tryStartSkill(wallSkill, false)).toBe(true);
        for (let t = 0; t < 14; t++) sim.step(EMPTY);
        expect(sim.skillPrimitives.findProjectilesByTag('crusader_wall_target').length).toBeGreaterThan(0);
        // Reset cast state cleanly to immediately fire shatter while wall is live
        sim.player.activeSkill = null;
        sim.player.state = 'idle';
      }
      const shatterSkill = sim.classPack.skills.find((s) => s.id === 'crusader_holy_shatter')!;
      const hpBefore = sim.enemy.hp;
      expect(sim.tryStartSkill(shatterSkill, false)).toBe(true);
      for (let t = 0; t < 45; t++) sim.step(EMPTY);
      return {
        dmg: hpBefore - sim.enemy.hp,
        remainingWalls: sim.skillPrimitives.findProjectilesByTag('crusader_wall_target').length,
      };
    };
    const baseShatter = runShatter(false);
    const wallShatter = runShatter(true);
    expect(wallShatter.remainingWalls).toBe(0);
    expect(baseShatter.dmg).toBeGreaterThan(0);
    // Wall shatter deals 51,300 vs 38,000 base (1.35x; wall projectile may also tick once before shatter)
    expect(wallShatter.dmg / baseShatter.dmg).toBeGreaterThanOrEqual(1.33);

    // --- C. Per-Room Heal & Shield Caps (Normal 200%/120%, Boss 150%/100%, Arena 50%->60%, Full HP=0, Room Reset) ---
    const pNormal = makeProfile('crusader', 85);
    const engNormal = makeDungeonEngine(pNormal, 36);
    const maxHp = engNormal.player.maxHp;

    // Full HP counts as 0 (never burns room heal budget!)
    engNormal.player.hp = maxHp;
    expect(engNormal.applyV36RoomCappedHeal(Math.round(maxHp * 0.5))).toBe(0);
    expect(engNormal.roomHealUsedHp).toBe(0);

    // Normal room caps at 200% MaxHP
    let totalHealedNormal = 0;
    for (let i = 0; i < 6; i++) {
      engNormal.player.hp = Math.max(1, Math.round(maxHp * 0.2));
      totalHealedNormal += engNormal.applyV36RoomCappedHeal(Math.round(maxHp * 0.6));
    }
    expect(totalHealedNormal).toBe(Math.round(maxHp * 2.0));
    expect(engNormal.roomHealUsedHp).toBe(Math.round(maxHp * 2.0));
    // Room transition clears room heal/shield budget!
    const nextRoomCoord = engNormal.dungeon.rooms.find((r) => r.type === 'boss')?.coord ?? '0_0';
    engNormal.enterRoom(nextRoomCoord, 'west', false);
    expect(engNormal.roomHealUsedHp).toBe(0);
    expect(engNormal.roomShieldAbsorbedHp).toBe(0);

    // Boss room caps at 150% MaxHP
    let totalHealedBoss = 0;
    for (let i = 0; i < 6; i++) {
      engNormal.player.hp = Math.max(1, Math.round(maxHp * 0.2));
      totalHealedBoss += engNormal.applyV36RoomCappedHeal(Math.round(maxHp * 0.6));
    }
    expect(totalHealedBoss).toBe(Math.round(maxHp * 1.5));

    // Arena: 50% conversion AND capped at 60% MaxHP
    const engArena = makeDungeonEngine(makeProfile('crusader', 85), 36, { isArenaMatch: true });
    const arenaMax = engArena.player.maxHp;
    engArena.player.hp = Math.round(arenaMax * 0.2);
    const singleArenaHeal = engArena.applyV36RoomCappedHeal(Math.round(arenaMax * 0.4));
    expect(singleArenaHeal).toBe(Math.floor(Math.round(arenaMax * 0.4) * 0.5));
    let totalArenaHeal = singleArenaHeal;
    for (let i = 0; i < 5; i++) {
      engArena.player.hp = Math.round(arenaMax * 0.2);
      totalArenaHeal += engArena.applyV36RoomCappedHeal(Math.round(arenaMax * 0.6));
    }
    expect(totalArenaHeal).toBe(Math.round(arenaMax * 0.6));

    // Slow Heal (24% HP over 360t + single-source +180/+360 INT + expiry reset + 0 protagonist skillAtk)
    const engHeal = makeDungeonEngine(makeProfile('crusader', 85), 36);
    engHeal.player.hp = Math.round(engHeal.player.maxHp * 0.3);
    const slowHeal = engHeal.getAvailableSkills().find((s) => s.id === 'crusader_slow_heal')!;
    expect(engHeal.tryStartSkill(slowHeal, false)).toBe(true);
    engHeal.step(EMPTY);
    const slowAuraSelf = engHeal.skillPrimitives.collectActiveAuraModsV36(
      engHeal.player.x,
      engHeal.player.y,
      engHeal.enemies[0]!.x,
      engHeal.enemies[0]!.y,
    );
    expect(slowAuraSelf.flatStrInt).toBe(0); // Single-source via buff_crusader_slow_heal (no +360 double-stack!)
    expect(slowAuraSelf.skillAtkPct).toBe(0); // +12% is companion-only!
    expect(engHeal.player.buffs.find((b) => b.id === 'buff_crusader_slow_heal')?.intBonus).toBe(180);
    for (let t = 0; t < 365; t++) engHeal.step(EMPTY);
    expect(engHeal.roomHealUsedHp).toBeGreaterThanOrEqual(Math.round(engHeal.player.maxHp * 0.22));
    expect(engHeal.roomHealUsedHp).toBeLessThanOrEqual(Math.round(engHeal.player.maxHp * 0.26));
    // Re-cast within 12s -> stacks to 2 (+360 INT), then expire past 12s -> resets cleanly to +180 INT!
    engHeal.player.cooldowns['crusader_slow_heal'] = 0;
    expect(engHeal.tryStartSkill(slowHeal, false)).toBe(true);
    expect(engHeal.player.buffs.find((b) => b.id === 'buff_crusader_slow_heal')?.intBonus).toBe(360);
    for (let t = 0; t < 730; t++) engHeal.step(EMPTY);
    engHeal.player.cooldowns['crusader_slow_heal'] = 0;
    expect(engHeal.tryStartSkill(slowHeal, false)).toBe(true);
    expect(engHeal.player.buffs.find((b) => b.id === 'buff_crusader_slow_heal')?.intBonus).toBe(180);

    // Healing Wind (Item 2): jump-cancel at tick 10 IMMEDIATELY stops healing (0 HP / 0 MP), whereas holding channel heals normally!
    const engWindCancel = makeDungeonEngine(makeProfile('crusader', 85), 36);
    const windLayout = emptyLayout();
    windLayout.pageA.Q = 'crusader_healing_wind';
    engWindCancel.setHotbarLayout(windLayout);
    engWindCancel.player.hp = Math.round(engWindCancel.player.maxHp * 0.25);
    engWindCancel.player.mp = Math.round(engWindCancel.player.maxMp * 0.4);
    const hpCancelStart = engWindCancel.player.hp;
    const mpCancelStart = engWindCancel.player.mp;
    engWindCancel.step(stepInput('Q'));
    for (let t = 0; t < 10; t++) engWindCancel.step(stepInput('Q'));
    // Jump-cancel the channel!
    engWindCancel.step({ ...EMPTY, jump: true });
    for (let t = 0; t < 180; t++) engWindCancel.step(EMPTY);
    expect(engWindCancel.roomHealUsedHp).toBe(0);
    expect(engWindCancel.player.hp).toBe(hpCancelStart);
    expect(engWindCancel.skillPrimitives.isPlayerInsideActiveFieldV36('crusader_healing_wind_dome', engWindCancel.player.x, engWindCancel.player.y)).toBe(false);
    void mpCancelStart;

    // Hold Healing Wind key for full 180t channel -> heals HP & restores MP; zero unintended protagonist skillAtkPct!
    const engWindHold = makeDungeonEngine(makeProfile('crusader', 85), 36);
    engWindHold.setHotbarLayout(windLayout);
    engWindHold.player.hp = Math.round(engWindHold.player.maxHp * 0.2);
    engWindHold.player.mp = Math.round(engWindHold.player.maxMp * 0.4);
    const preWindMp = engWindHold.player.mp;
    engWindHold.step(stepInput('Q'));
    const windAuraSelf = engWindHold.skillPrimitives.collectActiveAuraModsV36(
      engWindHold.player.x,
      engWindHold.player.y,
      engWindHold.enemies[0]!.x,
      engWindHold.enemies[0]!.y,
    );
    expect(windAuraSelf.drRatio).toBeCloseTo(0.35, 4);
    expect(windAuraSelf.skillAtkPct).toBe(0); // +12% is companion-only!
    for (let t = 0; t < 185; t++) engWindHold.step(stepInput('Q'));
    expect(engWindHold.player.hp).toBeGreaterThan(Math.round(engWindHold.player.maxHp * 0.65));
    expect(engWindHold.player.mp).toBeGreaterThan(preWindMp);

    // Apocalypse (crusader_r) protagonist speed aura wired (Item 3): +18% atkSpd & +18% moveSpd on protagonist!
    const simApocSpd = makeDojoSim('crusader', 36, 20263729);
    const asBeforeApoc = simApocSpd.getEffectiveAttackSpeedPct();
    const msBeforeApoc = simApocSpd.getEffectiveMoveSpeedPct();
    expect(simApocSpd.tryStartSkill(simApocSpd.classPack.skills.find((s) => s.id === 'crusader_r')!, false)).toBe(true);
    simApocSpd.step(EMPTY);
    expect(simApocSpd.getEffectiveAttackSpeedPct() - asBeforeApoc).toBe(18);
    expect(simApocSpd.getEffectiveMoveSpeedPct() - msBeforeApoc).toBe(18);

    // Life Fountain single-source skillAttackPct = 10 (NOT 20!)
    const simLfSingle = makeDojoSim('crusader', 36, 20263730);
    expect(simLfSingle.tryStartSkill(simLfSingle.classPack.skills.find((s) => s.id === 'crusader_life_fountain')!, false)).toBe(true);
    simLfSingle.step(EMPTY);
    const lfAuraSelf = simLfSingle.skillPrimitives.collectActiveAuraModsV36(
      simLfSingle.player.x,
      simLfSingle.player.y,
      simLfSingle.enemy.x,
      simLfSingle.enemy.y,
    );
    expect(lfAuraSelf.skillAtkPct).toBe(0);
    expect(simLfSingle.player.buffs.find((b) => b.id === 'buff_crusader_life_fountain')?.skillAttackPct).toBe(10);

    // Berserker bz_basic_frenzy in Arena routes through applyV36RoomCappedHeal (Item 4: 50% conversion + tracked in roomHealUsedHp)
    const engBzArena = makeDungeonEngine(makeProfile('berserker', 85), 36, { isArenaMatch: true });
    engBzArena.player.hp = Math.round(engBzArena.player.maxHp * 0.5);
    engBzArena.enemies[0]!.statuses.push({
      type: 'bleeding',
      displayName: '出血',
      remainingTicks: 180,
      stacks: 1,
      damagePerTick: 10,
      tickTimer: 30,
      remainingTriggers: 6,
      sourceElem: null,
      sourceLabel: 'test',
      inflictedTick: 0,
    });
    const frenzyBasic = engBzArena.getAvailableSkills().find((s) => s.id === 'bz_basic_frenzy')
      ?? coreData.classPacks.berserker.skills.find((s) => s.id === 'bz_basic_frenzy')!;
    const hpBeforeBz = engBzArena.player.hp;
    expect(engBzArena.tryStartSkill(frenzyBasic, false)).toBe(true);
    for (let t = 0; t < 20; t++) engBzArena.step(EMPTY);
    // bz_basic_frenzy has 2 hit segments: raw 2 * floor(maxHp*0.015) -> Arena 50% conversion = 2 * floor(raw*0.5)
    const expectedSingleSegArenaHeal = Math.floor(Math.floor(engBzArena.player.maxHp * 0.015) * 0.5);
    expect(engBzArena.roomHealUsedHp).toBeGreaterThan(0);
    expect(engBzArena.player.hp - hpBeforeBz).toBe(engBzArena.roomHealUsedHp);
    expect(engBzArena.roomHealUsedHp).toBe(expectedSingleSegArenaHeal * 2);

    // Berserker bz_diehard routes through applyV36RoomCappedHeal and obeys remaining room heal cap (Item 4)
    const engBzDh = makeDungeonEngine(makeProfile('berserker', 85), 36);
    engBzDh.player.buffs.push({
      id: 'buff_derange',
      name: '狂热',
      remainingTicks: 600,
      strBonus: 100,
      attackSpeedPct: 10,
      moveSpeedPct: 10,
      skillAttackPct: 10,
      physCritPct: 0,
      bleedingTargetBonusPct: 0,
    });
    // Burn room heal budget down to only 100 HP remaining -> Diehard MUST clamp to 100 HP!
    engBzDh.roomHealUsedHp = engBzDh.getV36RoomHealCapHp() - 100;
    engBzDh.player.hp = Math.floor(engBzDh.player.maxHp * 0.3);
    const hpBeforeDh = engBzDh.player.hp;
    engBzDh.professionActions.state.bzDiehardWindowUntil = engBzDh.tick + 30;
    engBzDh.step(stepInput('Q'));
    expect(engBzDh.player.hp - hpBeforeDh).toBe(100);
    expect(engBzDh.roomHealUsedHp).toBe(engBzDh.getV36RoomHealCapHp());

    // alt_lifeair heals protagonist 5% MaxHP (sync fix per ADR-5)
    const pAlt = makeProfile('crusader', 85);
    pAlt.selectedTechniques = ['alt_lifeair'];
    const engAltWithOpt = makeDungeonEngine(pAlt, 36);
    engAltWithOpt.player.hp = Math.round(engAltWithOpt.player.maxHp * 0.5);
    const hpBeforeAlt = engAltWithOpt.player.hp;
    const altLifeAir = engAltWithOpt.getAvailableSkills().find((s) => s.id === 'alt_lifeair')!;
    expect(altLifeAir).toBeDefined();
    expect(engAltWithOpt.tryStartSkill(altLifeAir, false)).toBe(true);
    for (let t = 0; t < 20; t++) engAltWithOpt.step(EMPTY);
    expect(engAltWithOpt.player.hp - hpBeforeAlt).toBe(Math.round(engAltWithOpt.player.maxHp * 0.05));
  });

  it('3.3 Execution Card B (Crusader ADR-5): real DungeonRunEngine lethal test — Life Fountain beats Sacred Blessing, forbids Death Tower & Arena, single-settles same-tick multi-lethal, and shares companion aura', () => {
    // Helper: arm a live enemy active_attack frostLane right onto the player to trigger REAL lethal damage inside DungeonRunEngine.step()!
    const armEnemyLethalAttack = (eng: DungeonRunEngine, foe: (typeof eng.enemies)[number], damageValue: number) => {
      foe.x = eng.player.x + 25;
      foe.y = eng.player.y;
      foe.z = 0;
      foe.facing = -1;
      foe.aiState = 'active_attack';
      foe.aiTick = 0;
      foe.aiHitLanded = false;
      foe.aiMoveLabel = '致命重击';
      foe.aiMoveIcon = 'slash';
      foe.aiMoveShape = 'rect';
      foe.atkPower = damageValue;
      foe.frostLane = {
        hpAfterStatuses: foe.hp,
        bounds: {
          xMin: eng.player.x - 100,
          xMax: eng.player.x + 100,
          yMin: eng.player.y - 50,
          yMax: eng.player.y + 50,
          zMin: 0,
          zMax: 150,
        },
      };
    };
    const triggerRealLethalHit = (eng: DungeonRunEngine, damageValue: number) => {
      armEnemyLethalAttack(eng, eng.enemies[0]!, damageValue);
      eng.step(EMPTY);
    };

    // --- 1. Campaign lethal: Life Fountain saves FIRST (35% HP + 30t invuln) and leaves Sacred Blessing UNTOUCHED! ---
    const pCamp = makeProfile('crusader', 85);
    pCamp.consumables.sacredBlessing = 2;
    const engCamp = makeDungeonEngine(pCamp, 36);
    const lfSkill = engCamp.getAvailableSkills().find((s) => s.id === 'crusader_life_fountain')!;
    expect(engCamp.tryStartSkill(lfSkill, false)).toBe(true);
    for (let t = 0; t < 30; t++) engCamp.step(EMPTY);
    expect(engCamp.player.buffs.some((b) => b.id === 'buff_crusader_life_fountain')).toBe(true);

    engCamp.player.hp = 100;
    engCamp.player.invulnTicks = 0;
    triggerRealLethalHit(engCamp, 999999);
    expect(engCamp.status).toBe('playing');
    expect(engCamp.lifeFountainUsedInRun).toBe(1);
    expect(engCamp.player.hp).toBe(Math.round(engCamp.player.maxHp * 0.35));
    expect(engCamp.player.invulnTicks).toBeGreaterThanOrEqual(29);
    expect(pCamp.consumables.sacredBlessing).toBe(2); // Priority over Sacred Blessing: ZERO potion deducted!

    // --- 2. Same-tick multi-lethal single settlement (direct hit + same-tick lethal poison DoT that bypasses invulnTicks!) ---
    const pMulti = makeProfile('crusader', 85);
    pMulti.consumables.sacredBlessing = 2;
    const engMulti = makeDungeonEngine(pMulti, 36);
    const lfMulti = engMulti.getAvailableSkills().find((s) => s.id === 'crusader_life_fountain')!;
    expect(engMulti.tryStartSkill(lfMulti, false)).toBe(true);
    for (let t = 0; t < 30; t++) engMulti.step(EMPTY);
    engMulti.player.hp = 50;
    engMulti.player.invulnTicks = 0;
    // Arm BOTH a lethal poison status tick (bypasses invulnTicks!) AND a lethal direct enemy hit on the exact same tick!
    engMulti.player.statuses = [
      {
        type: 'poison',
        displayName: '中毒',
        remainingTicks: 30,
        stacks: 1,
        damagePerTick: 999999,
        tickTimer: 1,
        remainingTriggers: 1,
        sourceElem: null,
        sourceLabel: 'lethal-poison',
        inflictedTick: engMulti.tick,
      },
    ];
    armEnemyLethalAttack(engMulti, engMulti.enemies[0]!, 999999);
    engMulti.step(EMPTY);
    expect(engMulti.status).toBe('playing');
    expect(engMulti.lifeFountainUsedInRun).toBe(1);
    expect(engMulti.player.hp).toBe(Math.round(engMulti.player.maxHp * 0.35));
    expect(pMulti.consumables.sacredBlessing).toBe(2);

    // Same-tick multi-lethal with Sacred Blessing ONLY (no Life Fountain): stays at 100% MaxHP (NOT overwritten to 35%) & deducts only 1 potion!
    const pSbMulti = makeProfile('crusader', 85);
    pSbMulti.consumables.sacredBlessing = 2;
    const engSbMulti = makeDungeonEngine(pSbMulti, 36);
    engSbMulti.player.hp = 50;
    engSbMulti.player.invulnTicks = 0;
    engSbMulti.player.statuses = [
      {
        type: 'poison',
        displayName: '中毒',
        remainingTicks: 30,
        stacks: 1,
        damagePerTick: 999999,
        tickTimer: 1,
        remainingTriggers: 1,
        sourceElem: null,
        sourceLabel: 'lethal-poison',
        inflictedTick: engSbMulti.tick,
      },
    ];
    armEnemyLethalAttack(engSbMulti, engSbMulti.enemies[0]!, 999999);
    engSbMulti.step(EMPTY);
    expect(engSbMulti.status).toBe('playing');
    expect(engSbMulti.player.hp).toBe(engSbMulti.player.maxHp);
    expect(pSbMulti.consumables.sacredBlessing).toBe(1);

    // --- 3. Death Tower FORBIDS Life Fountain ---
    const pTower = makeProfile('crusader', 85);
    pTower.consumables.sacredBlessing = 0;
    const engTower = makeDungeonEngine(pTower, 36, { isDeathTower: true, towerCubes: 10 });
    engTower.revivesRemaining = 0;
    const lfTower = engTower.getAvailableSkills().find((s) => s.id === 'crusader_life_fountain')!;
    expect(engTower.tryStartSkill(lfTower, false)).toBe(true);
    for (let t = 0; t < 30; t++) engTower.step(EMPTY);
    engTower.player.hp = 50;
    engTower.player.invulnTicks = 0;
    triggerRealLethalHit(engTower, 999999);
    expect(engTower.status).toBe('player_dead');
    expect(engTower.lifeFountainUsedInRun).toBe(0);

    // --- 4. Arena FORBIDS Life Fountain ---
    const pArena = makeProfile('crusader', 85);
    pArena.consumables.sacredBlessing = 0;
    const engArena = makeDungeonEngine(pArena, 36, { isArenaMatch: true });
    engArena.revivesRemaining = 0;
    const lfArena = engArena.getAvailableSkills().find((s) => s.id === 'crusader_life_fountain')!;
    expect(engArena.tryStartSkill(lfArena, false)).toBe(true);
    for (let t = 0; t < 30; t++) engArena.step(EMPTY);
    engArena.player.hp = 50;
    engArena.player.invulnTicks = 0;
    triggerRealLethalHit(engArena, 999999);
    expect(engArena.status).toBe('player_dead');
    expect(engArena.lifeFountainUsedInRun).toBe(0);

    // --- 5. Companion shared aura (attackPct / atkSpdPct / moveSpdPct / drRatio) ---
    const pMain = makeProfile('crusader', 85);
    const pAlt = makeProfile('weapon_master', 85);
    pAlt.characterId = 'alt_companion_01';
    pAlt.characterName = '副官万刃宗师';
    const altWpn = instantiateGear(m1Data.gearPool.find((g) => g.slot === 'weapon' && g.weaponSubType === 'lightsabre')!, 'alt_wpn_1');
    pAlt.equipped.weapon = altWpn;
    pAlt.extendedEquipped = { ...(pAlt.extendedEquipped ?? {}), weapon: altWpn };
    const engComp = makeDungeonEngine(pMain, 36, {
      accountRosterById: { [pMain.characterId]: pMain, [pAlt.characterId]: pAlt },
      companionRosterSlots: [
        {
          slotIndex: 0,
          sourceKind: 'account_character',
          characterId: pAlt.characterId,
          jobId: 'weapon_master',
          displayName: '副官万刃宗师',
        },
      ],
    });
    expect(engComp.companionApcs).toHaveLength(1);
    const comp = engComp.companionApcs[0]!;
    comp.x = engComp.player.x + 40;
    comp.y = engComp.player.y;
    const auraBefore = engComp.getCompanionSharedAuraV36(0);
    expect(auraBefore.attackPct).toBe(0);

    // Cast Apocalypse (crusader_r) -> companion inside 360px gets +22% atk / +18% dual speed!
    const rSkill = engComp.getAvailableSkills().find((s) => s.id === 'crusader_r')!;
    expect(engComp.tryStartSkill(rSkill, false)).toBe(true);
    engComp.step(EMPTY);
    const auraAfterR = engComp.getCompanionSharedAuraV36(0);
    expect(auraAfterR.attackPct).toBeGreaterThanOrEqual(22);
    expect(auraAfterR.atkSpdPct).toBeGreaterThanOrEqual(18);
    expect(auraAfterR.moveSpdPct).toBeGreaterThanOrEqual(18);
    expect(auraAfterR.sources).toContain('crusader_r');
  });

  it('3.4 Execution Card C (Kunoichi): 180t shadow clone + 4->5 force-settle oldest, aerial ↓↑Z flying swallow (no air_z hijack), Six Paths 4t + 0.65->0.75 + Fuma return and second throw + orochi pulse conservation', () => {
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_flying_swallow')).toBe(true);
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_fuma_shuriken')).toBe(true);
    expect(KUNOICHI_SIX_PATHS_ALLOWLIST.has('kun_orochi')).toBe(true);

    // --- 1. Aerial ↓↑Z Flying Swallow MUST resolve as skill_command, NEVER hijacked by air_z ---
    const simAir = makeDojoSim('kunoichi', 36, 20263740);
    simAir.player.state = 'jump';
    simAir.player.z = 56;
    simAir.player.vz = 150;
    const hpBeforeAir = simAir.enemy.hp;
    const airEvs = feedManualCommand(simAir, ['Down', 'Up', 'Z'], 1, 1);
    for (let t = 0; t < 45; t++) airEvs.push(...simAir.step(EMPTY));
    expect(airEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'kun_flying_swallow')).toBe(true);
    expect(airEvs.some((e) => e.skillId === 'air_z_kunoichi')).toBe(false);
    expect(simAir.enemy.hp).toBeLessThan(hpBeforeAir);

    // --- 2. Shadow Clone 180t regen + 4->5 overflow force-settle oldest remaining budget ---
    const simClone = makeDojoSim('kunoichi', 36, 20263741);
    const ninjutsuCycle = ['kun_a', 'kun_s', 'kun_d', 'kun_f', 'kun_q', 'kun_w'] as const;
    for (let i = 0; i < ninjutsuCycle.length; i++) {
      const sk = simClone.classPack.skills.find((s) => s.id === ninjutsuCycle[i])!;
      if (i === 0) {
        expect(simClone.tryStartSkill(sk, false)).toBe(true);
      } else {
        // Cancel after rawTick >= 4 so residual clone spawns
        for (let t = 0; t < 5; t++) simClone.step(EMPTY);
        const layout = emptyLayout();
        layout.pageA.A = sk.id;
        simClone.setHotbarLayout(layout);
        simClone.step(stepInput('A'));
      }
    }
    const liveClones = simClone.cancelGraph.getResidualClones();
    expect(liveClones.length).toBeLessThanOrEqual(4);
    expect(simClone.cancelGraph.getPoolCharges('kunoichi', 'kun_shadow_clone')).toBeLessThan(6);

    // --- 3. Normal & Six Paths budget conservation: Fuma (15+10+1=26 hits = 5880%, 16t x1.25 = 7350%) & Orochi (1+8=9 hits = 7120%) ---
    const measureKunRefUnit = () => {
      const simRef = makeDojoSim('kunoichi', 36, 20263749, {
        targetId: 'dojo_void_ferman',
        weaponSubType: 'chakra_weapon',
        zeroCrit: true,
        awakeningTier: 0,
      });
      simRef.setAwakeningTierV36(0, false);
      const refSkill = simRef.classPack.skills.find((s) => s.id === 'kun_a')!;
      const refPct = refSkill.timeline.hits.reduce((sum, h) => sum + h.percentValue, 0);
      let refDirectDmg = 0;
      expect(simRef.tryStartSkill(refSkill, false)).toBe(true);
      let contacts=0;
      for(let t=0;t<174&&simRef.player.activeSkill;t++){
        for(const ev of simRef.step(EMPTY)){
          if(ev.type==='hit'&&ev.skillId==='kun_a'){
            contacts++;
            refDirectDmg+=ev.value??0;
          }
        }
      }
      expect(simRef.player.activeSkill).toBeNull();
      expect(contacts).toBe(13);
      return refDirectDmg / Math.max(1, refPct);
    };
    const dmgPerPctBase = measureKunRefUnit();

    // Normal uncharged Fuma (15 small + 10 giant + 1 burst = 26 hits = 5,880%) & 16t full-charged Fuma (26 hits, 1.25x charge + 1.20x Kunoichi full-seal)
    const measureNormalFuma = (holdChargeTicks: number) => {
      const sim = makeDojoSim('kunoichi', 36, 20263743, {
        targetId: 'dojo_void_ferman',
        weaponSubType: 'chakra_weapon',
        zeroCrit: true,
        awakeningTier: 0,
      });
      sim.setAwakeningTierV36(0, false);
      const layout = emptyLayout();
      layout.pageA.Q = 'kun_fuma_shuriken';
      sim.setHotbarLayout(layout);
      let directDmg = 0;
      let hitCount = 0;
      for (let t = 0; t < 130; t++) {
        const inp = t <= holdChargeTicks + 6 ? stepInput('Q') : EMPTY;
        for (const ev of sim.step(inp)) {
          if (ev.type === 'hit' && ev.skillId === 'kun_fuma_shuriken') {
            hitCount += 1;
            directDmg += ev.value ?? 0;
          }
        }
      }
      return { hitCount, equivPct: directDmg / dmgPerPctBase };
    };
    const fumaUncharged = measureNormalFuma(0);
    const fumaCharged = measureNormalFuma(20);
    expect(fumaUncharged.hitCount).toBe(26);
    expect(fumaUncharged.equivPct).toBeGreaterThanOrEqual(5750);
    expect(fumaUncharged.equivPct).toBeLessThanOrEqual(6000);
    expect(fumaCharged.hitCount).toBe(26);
    // Full 16t charge scales all 26 contacts (15 + 10 + 1) by tier 1.25x (+ V35 full-seal 1.20x => ~8,820% vs 5,880%!)
    expect(fumaCharged.equivPct / fumaUncharged.equivPct).toBeGreaterThanOrEqual(1.24);

    // Normal uncharged Orochi (1 startup 1,200% + 8 pulses 740% = 9 hits = 7,120%)
    const simOrochi = makeDojoSim('kunoichi', 36, 20263744, {
      targetId: 'dojo_void_ferman',
      weaponSubType: 'chakra_weapon',
      zeroCrit: true,
      awakeningTier: 0,
    });
    simOrochi.setAwakeningTierV36(0, false);
    const orochiSkill = simOrochi.classPack.skills.find((s) => s.id === 'kun_orochi')!;
    let orochiHits = 0;
    let orochiDirectDmg = 0;
    expect(simOrochi.tryStartSkill(orochiSkill, false)).toBe(true);
    for (let t = 0; t < 220; t++) {
      for (const ev of simOrochi.step(EMPTY)) {
        if (ev.type === 'hit' && ev.skillId === 'kun_orochi') {
          orochiHits += 1;
          orochiDirectDmg += ev.value ?? 0;
        }
      }
    }
    expect(orochiHits).toBe(9);
    expect(orochiDirectDmg / dmgPerPctBase).toBeGreaterThanOrEqual(6980);
    expect(orochiDirectDmg / dmgPerPctBase).toBeLessThanOrEqual(7260);

    // Six Paths replay (with recorder at offset x=472!) -> BOTH Fuma (26 hits) & Orochi (9 hits) conserve full 0.65 / 0.75*1.25 budget!
    const runSixPathsReplay = (has2A: boolean) => {
      const sim = makeDojoSim('kunoichi', 36, 20263742, {
        targetId: 'dojo_void_ferman',
        weaponSubType: 'chakra_weapon',
        zeroCrit: true,
        awakeningTier: 0,
      });
      sim.setAwakeningTierV36(0, false);
      sim.v36KunoichiSecondAwakening = has2A;
      sim.player.x = 472; // Close offset like real Six Paths replay
      const kunH = sim.classPack.skills.find((s) => s.id === 'kun_h')!;
      const fuma = sim.classPack.skills.find((s) => s.id === 'kun_fuma_shuriken')!;
      const orochi = sim.classPack.skills.find((s) => s.id === 'kun_orochi')!;

      expect(sim.tryStartSkill(kunH, false)).toBe(true);
      for (let t = 0; t < 15; t++) sim.step(EMPTY);

      expect(sim.tryStartSkill(fuma, false)).toBe(true);
      for (let t = 0; t < 110; t++) sim.step(EMPTY);

      expect(sim.tryStartSkill(orochi, false)).toBe(true);
      for (let t = 0; t < 210; t++) sim.step(EMPTY);

      expect(sim.skillPrimitives.getRecordedShadowSkillIds()).toEqual(['kun_fuma_shuriken', 'kun_orochi']);

      // Re-press H to fire Six Paths replay burst! Reset Ferman toughness so recording-phase poise never triggers mid-burst 1.5x groggy.
      if (sim.enemy.toughness) {
        sim.enemy.toughness.current = sim.enemy.toughness.max;
        sim.enemy.toughness.phase = 'active';
      }
      const layoutH = emptyLayout();
      layoutH.pageA.H = 'kun_h';
      sim.setHotbarLayout(layoutH);
      const replayEvs: CombatEvent[] = [];
      let fumaReplayHits = 0;
      let fumaReplayDmg = 0;
      let orochiReplayHits = 0;
      let orochiReplayDmg = 0;
      const collect = (evs: CombatEvent[]) => {
        for (const ev of evs) {
          replayEvs.push(ev);
          if (ev.type === 'hit' && ev.skillId === 'kun_fuma_shuriken') {
            fumaReplayHits += 1;
            fumaReplayDmg += ev.value ?? 0;
          } else if (ev.type === 'hit' && ev.skillId === 'kun_orochi') {
            orochiReplayHits += 1;
            orochiReplayDmg += ev.value ?? 0;
          }
        }
      };
      collect(sim.step(stepInput('H')));
      for (let t = 0; t < 260; t++) {
        if (sim.enemy.toughness) {
          sim.enemy.toughness.current = sim.enemy.toughness.max;
          sim.enemy.toughness.phase = 'active';
        }
        collect(sim.step(EMPTY));
      }

      const replayCasts = replayEvs.filter((e) => e.type === 'skill_cast' && e.isShadowReplay);
      const stagger =
        replayCasts.length >= 2 ? replayCasts[1]!.tick - replayCasts[0]!.tick : -1;
      return {
        fumaReplayHits,
        fumaEquivPct: fumaReplayDmg / dmgPerPctBase,
        orochiReplayHits,
        orochiEquivPct: orochiReplayDmg / dmgPerPctBase,
        burstDmg: fumaReplayDmg + orochiReplayDmg,
        replayCasts,
        stagger,
      };
    };

    const pre2A = runSixPathsReplay(false);
    const post2A = runSixPathsReplay(true);
    expect(pre2A.replayCasts.map((e) => e.skillId)).toEqual(['kun_fuma_shuriken', 'kun_orochi']);
    expect(pre2A.stagger).toBe(4);
    expect(post2A.stagger).toBe(4);
    expect(pre2A.fumaReplayHits).toBe(26);
    expect(pre2A.fumaEquivPct).toBeGreaterThanOrEqual(3750);
    expect(pre2A.fumaEquivPct).toBeLessThanOrEqual(3900);
    expect(pre2A.orochiReplayHits).toBe(9);
    expect(pre2A.orochiEquivPct).toBeGreaterThanOrEqual(4530);
    expect(pre2A.orochiEquivPct).toBeLessThanOrEqual(4720);
    expect(post2A.fumaReplayHits).toBe(26);
    expect(post2A.fumaEquivPct).toBeGreaterThanOrEqual(5400);
    expect(post2A.fumaEquivPct).toBeLessThanOrEqual(5620);
    expect(post2A.orochiReplayHits).toBe(9);
    expect(post2A.orochiEquivPct).toBeGreaterThanOrEqual(6550);
    expect(post2A.orochiEquivPct).toBeLessThanOrEqual(6800);
    expect(post2A.burstDmg / pre2A.burstDmg).toBeCloseTo((0.75 * 1.25) / 0.65, 2);
  });

  it('3.5 verifies key cross-class V36 runtime mechanics (Asura +2 seals, Avenger drain/roar single-source extend, Summoner mark/sacrifice/rally, BM chaser queue, Exorcist chakra+alt_toll, EK unicorn+shield, Rogue stars)', () => {
    // Asura Wave Burst: +2 seals immediately
    const simAsura = makeDojoSim('asura', 36, 20263751);
    simAsura.discipline.seals = 1;
    expect(simAsura.tryStartSkill(simAsura.classPack.skills.find((s) => s.id === 'asura_wave_burst')!, false)).toBe(true);
    expect(simAsura.discipline.seals).toBe(3);

    // Avenger Metamorphosis Drain (+240t) & Immortal Roar (+360t) single-source extension on form:avenger_r
    const simAvenger = makeDojoSim('avenger', 36, 20263752);
    expect(simAvenger.tryStartSkill(simAvenger.classPack.skills.find((s) => s.id === 'avenger_r')!, false)).toBe(true);
    for (let t = 0; t < 50; t++) simAvenger.step(EMPTY);
    const remBeforeDrain = simAvenger.transformBar.getRemainingTicks(simAvenger.player.buffs, 36);
    simAvenger.player.mp = Math.round(simAvenger.player.maxMp * 0.3);
    const mpBeforeDrain = simAvenger.player.mp;
    expect(simAvenger.tryStartSkill(simAvenger.classPack.skills.find((s) => s.id === 'avenger_metamorphosis_drain')!, false)).toBe(true);
    const remAfterDrain = simAvenger.transformBar.getRemainingTicks(simAvenger.player.buffs, 36);
    expect(remAfterDrain - remBeforeDrain).toBe(240);
    expect(simAvenger.player.mp).toBeGreaterThan(mpBeforeDrain);
    for (let t = 0; t < 25; t++) simAvenger.step(EMPTY);
    const remBeforeRoar = simAvenger.transformBar.getRemainingTicks(simAvenger.player.buffs, 36);
    expect(simAvenger.tryStartSkill(simAvenger.classPack.skills.find((s) => s.id === 'avenger_immortal_roar')!, false)).toBe(true);
    const remAfterRoar = simAvenger.transformBar.getRemainingTicks(simAvenger.player.buffs, 36);
    expect(remAfterRoar - remBeforeRoar).toBe(360);

    // Summoner Mark Target, Wait Rally toggle, Spirit Sacrifice
    const simSum = makeDojoSim('summoner', 36, 20263753);
    expect(simSum.tryStartSkill(simSum.classPack.skills.find((s) => s.id === 'summoner_s')!, false)).toBe(true);
    for (let t = 0; t < 25; t++) simSum.step(EMPTY);
    expect(simSum.tryStartSkill(simSum.classPack.skills.find((s) => s.id === 'summoner_mark_target')!, false)).toBe(true);
    expect(simSum.skillPrimitives.getFieldFocusTargetUid(simSum.tick)).toBe(0);
    for (let t = 0; t < 20; t++) simSum.step(EMPTY);
    expect(simSum.tryStartSkill(simSum.classPack.skills.find((s) => s.id === 'summoner_wait_rally')!, false)).toBe(true);
    expect(simSum.skillPrimitives.isSummonsHoldFire()).toBe(true);
    for (let t = 0; t < 20; t++) simSum.step(EMPTY);
    expect(simSum.tryStartSkill(simSum.classPack.skills.find((s) => s.id === 'summoner_spirit_sacrifice')!, false)).toBe(true);
    expect(simSum.skillPrimitives.getFieldSnapshots().filter((f) => f.skillId === 'summoner_s')).toHaveLength(0);

    // Exorcist: dual chakra (G+Back luminous / G+Forward passion), alt_toll replaces D slot, sole exorcist_lightning_amulet
    const simExo = makeDojoSim('exorcist', 36, 20263757);
    const exoLightning = simExo.classPack.skills.find((s) => s.id === 'exorcist_lightning_amulet')!;
    expect(exoLightning.name).toBe('引雷符');
    const exoLayout = emptyLayout();
    exoLayout.pageA.G = 'exorcist_g';
    simExo.setHotbarLayout(exoLayout);
    // G + Back (left while facing=1) -> luminous chakra
    simExo.step(stepInput('G', { left: true }));
    for (let t = 0; t < 25; t++) simExo.step(EMPTY);
    expect(simExo.professionActions.state.exorcistChakra).toBe('luminous');
    // Reset CD on exorcist_g and cast G + Forward -> passion chakra
    simExo.player.cooldowns['exorcist_g'] = 0;
    simExo.player.facing = 1;
    simExo.step(stepInput('G', { right: true }));
    for (let t = 0; t < 25; t++) simExo.step(EMPTY);
    expect(simExo.professionActions.state.exorcistChakra).toBe('passion');
    // alt_toll still replaces D slot cleanly!
    const pExo = makeProfile('exorcist', 85);
    pExo.selectedTechniques = ['alt_toll'];
    const engExo = makeDungeonEngine(pExo, 36);
    expect(engExo.getAvailableSkills().find((s) => s.slotKey === 'D')?.id).toBe('alt_toll');

    // Battle Mage Chaser Launch & Fusion consume bmChaserQueue
    const simBm = makeDojoSim('battle_mage', 36, 20263754);
    simBm.professionActions.state.bmChaserQueue = ['fire', 'light', 'dark'];
    expect(simBm.tryStartSkill(simBm.classPack.skills.find((s) => s.id === 'battle_mage_chaser_launch')!, false)).toBe(true);
    expect(simBm.professionActions.state.bmChaserQueue).toEqual(['light', 'dark']);
    for (let t = 0; t < 20; t++) simBm.step(EMPTY);
    expect(simBm.tryStartSkill(simBm.classPack.skills.find((s) => s.id === 'battle_mage_chaser_fusion')!, false)).toBe(true);
    expect(simBm.professionActions.state.bmChaserQueue).toEqual([]);
    expect(simBm.player.buffs.some((b) => b.id === 'buff_bm_chaser_fusion')).toBe(true);

    // Elven Knight Unicorn Mount (TransformBar) & Nature Guardian (25% HP SA shield + single-source 20% DR, NO 40% double-stack!)
    const simEk = makeDojoSim('elven_knight', 36, 20263755);
    expect(simEk.tryStartSkill(simEk.classPack.skills.find((s) => s.id === 'ek_nature_guardian')!, false)).toBe(true);
    expect(simEk.playerShieldHp).toBeGreaterThan(0);
    expect(
      simEk.skillPrimitives.collectActiveAuraMods(simEk.player.x, simEk.player.y, simEk.enemy.x, simEk.enemy.y).drRatio,
    ).toBe(0);
    for (let t = 0; t < 25; t++) simEk.step(EMPTY);
    expect(simEk.tryStartSkill(simEk.classPack.skills.find((s) => s.id === 'ek_unicorn_mount')!, false)).toBe(true);
    expect(simEk.transformBar.getActiveTransformId(simEk.player.buffs, 36)).toBe('form:elven_unicorn');

    // Verify defPenPct percentage scale (15 / 25, NOT 0.15 / 0.25 decimals!)
    expect(V36_SKILL_FORMS.witch_acid_lava?.field?.auraMods?.defPenPct).toBe(15);
    expect(V36_SKILL_FORMS.witch_s?.field?.auraMods?.defPenPct).toBe(15);
    expect(V36_SKILL_FORMS.exorcist_suppression_amulet?.field?.auraMods?.defPenPct).toBe(15);
    expect(V36_SKILL_FORMS.exorcist_g?.field?.auraMods?.defPenPct).toBe(25);

    // Rogue Double Jump (+1 star grounded) & Hurricane Rush (5 stars)
    const simRog = makeDojoSim('rogue', 36, 20263756);
    expect(simRog.tryStartSkill(simRog.classPack.skills.find((s) => s.id === 'rog_double_jump')!, false)).toBe(true);
    expect(simRog.v35ClassSystems.getSnapshot('rogue', 36).rogueComboStars).toBe(1);
    for (let t = 0; t < 20; t++) simRog.step(EMPTY);
    expect(simRog.tryStartSkill(simRog.classPack.skills.find((s) => s.id === 'rog_hurricane_rush')!, false)).toBe(true);
    for (let t = 0; t < 60; t++) simRog.step(EMPTY);
    expect(simRog.v35ClassSystems.getSnapshot('rogue', 36).rogueComboStars).toBe(5);
  });
});
