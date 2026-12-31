import fs from 'node:fs';
import path from 'node:path';
import { closeSync, openSync, readSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Graphics, Sprite, Texture, TextureSource } from 'pixi.js';
import {
  CADENCE_PROFILES_V36,
  CURRENT_WEAPON_RULES,
  CombatSimulation,
  DEFAULT_KEYBINDINGS,
  DEFAULT_PLAY_OPTIONS,
  DualSlotSaveManager,
  DungeonRunEngine,
  MAX_SUPPORTED_WEAPON_RULES,
  MemoryStorageAdapter,
  RESOURCE_V36_NAMES,
  RESOURCE_V36_TAGS,
  V36_CANCEL_GRAPHS,
  V36_TRANSFORM_BAR_SPECS,
  V36_VOYAGE_DERIVATIVE_OVERRIDES,
  V36_VOYAGE_GRAB_SLOTS,
  V36_VOYAGE_T1_IDS,
  V36_VOYAGE_T2_IDS,
  V36_VOYAGE_T3_IDS,
  V36_VOYAGE_T4_IDS,
  VOYAGE_FIXED_CONV_RATIO,
  VoyageCharge,
  allocateUniversalSkillSp,
  assignSkillToHotbarSlotV36,
  buildArenaMatchDungeon,
  buildDeathTowerFloorDungeon,
  compileVoyageAndOptionFormSpecV35,
  createDefaultAccountState,
  createEmptyRawInput,
  createStarterProfile,
  deriveSisterClassPack,
  formatVoyageClassTitle,
  formatVoyageSkillTitle,
  getClassPassivesForJobV36,
  getUniversalSkillSpLevel,
  getVisibleSkillCatalog,
  getVoyageResourceForRules,
  getVoyageTierV36,
  hydrateProfileDefaults,
  isBackAttackHit,
  isVoyageGrabSlotV36,
  listAllVoyageGrabSkillIdsV36,
  loadM1CampaignData,
  loadValidatedGameData,
  lookupSkillFormSpec,
  magicSchool,
  magicSchoolForRules,
  type ActiveTelegraph,
  type ClassId,
  type CombatEvent,
  migrateProfileToHotbarLayoutV36,
  normalizePlayOptions,
  projectClassPackForRules,
  resolveBehaviorJobIdV36,
  resolveEffectiveHotbarLayout,
  resolveVoyagePackForRules,
  switchActiveLineageClass,
  validateV36SkillFormsRegistry,
  voyageIds,
  voyages,
  type DisplayTitleMode,
  type RawInputState,
  type VoyageId,
  type WeaponRules,
} from '@core/index';
import { airBasicActionV34, backstepAttackActionV34, basicActions } from '@core/basicActions';
import { resetTraining } from '@core/skillTraining';
import { iconURL } from '@render/worldLooks';
import { buildDungeonHudModel } from '@ui/dungeonHudModel';
import { buildV35ClassHudModel } from '@ui/V35ClassHud';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

const FIXED_VOYAGE_IDS = new Set<VoyageId>([
  'shell_saint',
  'rift_surveyor',
  'violet_thread',
  'coral_wing',
  'tide_lyre',
]);

function mkInput(
  overrides: Partial<RawInputState> & { slot?: string; quickSlots?: Record<string, boolean> } = {},
): RawInputState {
  const { slot, quickSlots, ...rest } = overrides;
  return {
    ...createEmptyRawInput(),
    ...rest,
    quickSlots: {
      ...(slot ? { [slot]: true } : {}),
      ...(quickSlots ?? {}),
    },
  };
}

function makeDojo(
  jobId: VoyageId,
  rules: WeaponRules = 36,
  seed = 365001,
  targetId: 'dojo_goblin_light' | 'dojo_void_ferman' = 'dojo_goblin_light',
): CombatSimulation {
  const sim = new CombatSimulation(core, seed, rules);
  sim.switchClass(jobId);
  sim.spawnTarget(targetId);
  sim.aiAttackEnabled = false;
  sim.talismanEnabled = false;
  sim.player.x = 360;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.enemy.x = 450;
  sim.enemy.y = 390;
  sim.enemy.facing = -1;
  return sim;
}

function makeDungeon(
  jobId: VoyageId,
  rules: WeaponRules = 36,
  seed = 365002,
  opts?: { dungeonId?: string; isDeathTower?: boolean; isArena?: boolean },
): DungeonRunEngine {
  const profile = createStarterProfile(world.gearPool, jobId);
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 999;
  profile.consumables.sacredBlessing = 2;
  hydrateProfileDefaults(profile);

  const dungeon = opts?.isDeathTower
    ? buildDeathTowerFloorDungeon(1)
    : opts?.isArena
      ? buildArenaMatchDungeon(1)
      : world.dungeonById[opts?.dungeonId ?? 'lorien_1']!;
  const eng = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile,
    dungeon,
    difficulty: 'normal',
    seed,
    weaponRules: rules,
    isDeathTower: Boolean(opts?.isDeathTower),
    isArenaMatch: Boolean(opts?.isArena),
  });
  if (eng.enemies[0]) {
    eng.player.x = 360;
    eng.player.y = 390;
    eng.player.facing = 1;
    eng.enemies[0].x = 450;
    eng.enemies[0].y = 390;
    eng.enemies[0].facing = -1;
  }
  return eng;
}

function stepIdle(eng: CombatSimulation | DungeonRunEngine, maxTicks = 80): void {
  for (let t = 0; t < maxTicks; t++) {
    eng.step(EMPTY);
    if (eng.player.state === 'idle' && !eng.player.activeSkill && eng.player.hitstopTicks <= 0) break;
  }
}

// ============================================================================
// WS-5A · Layer 0 · 全 43 职止血、28 职能力标签与精确 18 抓槽
// ============================================================================

describe('WS-5A Layer 0 · 43 Voyages Panel Alignment, 5 Fixed Classes, 28 Tags & Exact 18 Grab Slots', () => {
  it('enforces CURRENT_WEAPON_RULES === 36, zero mutation of coreData, 43/43 zero stat inversion, 38 percent & 5 fixed (skipping G)', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);
    expect(VOYAGE_FIXED_CONV_RATIO).toBe(12);
    expect(voyageIds).toHaveLength(43);

    const beforeRaw = JSON.stringify(core.classPacks);
    let percentCount = 0;
    let fixedCount = 0;

    for (const id of voyageIds) {
      const raw = core.classPacks[id];
      const p35 = projectClassPackForRules(raw, 35);
      const p36 = projectClassPackForRules(raw, 36);
      expect(p35).toBe(raw);
      expect(resolveVoyagePackForRules(raw, 36)).toBe(p36);

      const isMag = magicSchoolForRules(id, 36);
      expect(isMag).toBe(voyages[id].damageTrack === 'magical');
      if (isMag) {
        expect(p36.baseStats.int, `${id} magical int >= str`).toBeGreaterThanOrEqual(p36.baseStats.str);
        expect(p36.baseStats.magAtkBase, `${id} magAtk >= physAtk`).toBeGreaterThanOrEqual(
          p36.baseStats.physAtkBase,
        );
        expect(p36.baseStats.magCritPct, `${id} magCrit >= physCrit`).toBeGreaterThanOrEqual(
          p36.baseStats.physCritPct,
        );
      } else {
        expect(p36.baseStats.str, `${id} physical str >= int`).toBeGreaterThanOrEqual(p36.baseStats.int);
        expect(p36.baseStats.physAtkBase, `${id} physAtk >= magAtk`).toBeGreaterThanOrEqual(
          p36.baseStats.magAtkBase,
        );
        expect(p36.baseStats.physCritPct, `${id} physCrit >= magCrit`).toBeGreaterThanOrEqual(
          p36.baseStats.magCritPct,
        );
      }

      const isFixed = FIXED_VOYAGE_IDS.has(id);
      if (isFixed) fixedCount++;
      else percentCount++;

      const expectedMode = isMag
        ? isFixed
          ? 'magical_fixed'
          : 'magical_percent'
        : isFixed
          ? 'physical_fixed'
          : 'physical_percent';

      for (const sk of p36.skills) {
        if (sk.slotKey === 'G') {
          expect(sk.timeline.hits, `${id} G slot skipped`).toHaveLength(0);
          continue;
        }
        expect(sk.timeline.hits.length, `${id} ${sk.id} non-empty hits`).toBeGreaterThan(0);
        for (const h of sk.timeline.hits) {
          expect(h.damageMode, `${id} ${sk.id} damageMode`).toBe(expectedMode);
          if (isFixed) {
            expect(h.fixedValue, `${id} ${sk.id} fixedValue > 0`).toBeGreaterThan(0);
            expect(h.percentValue, `${id} ${sk.id} percentValue === 0`).toBe(0);
          } else {
            expect(h.percentValue, `${id} ${sk.id} percentValue > 0`).toBeGreaterThan(0);
          }
        }
      }
    }

    expect(percentCount).toBe(38);
    expect(fixedCount).toBe(5);
    expect(JSON.stringify(core.classPacks)).toBe(beforeRaw);
  });

  it('verifies exact 28 distinct tagged classes (9 grab / 8 summon / 5 support / 5 aerial / 3 back_attack / 5 transform) and non-hardcoded slot assignment', () => {
    const byTag: Record<string, VoyageId[]> = {
      grab: [],
      summon: [],
      support: [],
      aerial: [],
      back_attack: [],
      transform: [],
    };
    const taggedUnion = new Set<VoyageId>();

    for (const id of voyageIds) {
      for (const t of voyages[id].tags) {
        byTag[t]!.push(id);
        taggedUnion.add(id);
      }
    }

    expect(taggedUnion.size).toBe(28);
    expect(byTag.grab).toHaveLength(9);
    expect(byTag.summon).toHaveLength(8);
    expect(byTag.support).toHaveLength(5);
    expect(byTag.aerial).toHaveLength(5);
    expect(byTag.back_attack).toHaveLength(3);
    expect(byTag.transform).toHaveLength(5);

    // Tags express permission only — never hardcode-override slot positions (e.g. echo_pact summon on S/H vs wild_horn on F/Q)
    expect(voyages.echo_pact.slotForms.S).toBe('summon_ai');
    expect(voyages.echo_pact.slotForms.H).toBe('summon_ai');
    expect(voyages.echo_pact.slotForms.F).not.toBe('summon_ai');
    expect(voyages.wild_horn.slotForms.F).toBe('summon_ai');
    expect(voyages.wild_horn.slotForms.Q).toBe('summon_ai');
    expect(voyages.wild_horn.slotForms.S).not.toBe('summon_ai');
  });

  it('enforces exact 18 grab slots under rules=36 (existing voy_rope_tide_A + 17 new), lifting reach<=190 limit & attaching GrabSequenceSpec', () => {
    const expected18 = new Set([
      'voy_rope_tide_A',
      'voy_rope_tide_S',
      'voy_rope_tide_D',
      'voy_rope_tide_E',
      'voy_glass_warden_A',
      'voy_glass_warden_D',
      'voy_silent_keel_A',
      'voy_silent_keel_F',
      'voy_silent_keel_E',
      'voy_letter_runner_D',
      'voy_letter_runner_E',
      'voy_sable_mask_A',
      'voy_sable_mask_F',
      'voy_lime_fang_D',
      'voy_scarlet_judge_S',
      'voy_glass_boxer_A',
      'voy_coral_anchor_A',
      'voy_coral_anchor_D',
    ]);
    expect(expected18.size).toBe(18);
    expect(new Set(listAllVoyageGrabSkillIdsV36())).toEqual(expected18);
    expect(Object.keys(V36_VOYAGE_GRAB_SLOTS)).toHaveLength(9);

    const foundGrabIds: string[] = [];
    for (const id of voyageIds) {
      const p36 = resolveVoyagePackForRules(core.classPacks[id], 36);
      const p35 = resolveVoyagePackForRules(core.classPacks[id], 35);
      for (const sk35 of p35.skills) {
        expect(sk35.isGrab, `${id} ${sk35.id} rules=35 untouched`).toBe(false);
      }
      for (const sk of p36.skills) {
        const shouldGrab = expected18.has(sk.id);
        expect(sk.isGrab, `${id} ${sk.id} isGrab`).toBe(shouldGrab);
        if (sk.isGrab) {
          foundGrabIds.push(sk.id);
          const form = lookupSkillFormSpec(sk, id, 36);
          expect(form?.grabSeq, `${sk.id} must have GrabSequenceSpec`).toBeDefined();
          expect(form!.grabSeq!.onGrabInvulnTicks).toBeGreaterThanOrEqual(20);
          expect(form!.grabSeq!.grabCannonFallback).toBeDefined();
          expect(form!.grabSeq!.grabCannonPoiseMult).toBeGreaterThanOrEqual(1.5);
        }
      }
    }
    expect(foundGrabIds).toHaveLength(18);
    expect(new Set(foundGrabIds)).toEqual(expected18);

    // Specifically confirm reach > 190 grab slots (glass_warden A, coral_anchor A) now compile to GrabSequenceSpec at rules=36!
    const caA36 = resolveVoyagePackForRules(core.classPacks.coral_anchor, 36).skills.find((s) => s.slotKey === 'A')!;
    const caA35 = core.classPacks.coral_anchor.skills.find((s) => s.slotKey === 'A')!;
    expect(compileVoyageAndOptionFormSpecV35(caA35, 'coral_anchor', 35)?.grabSeq).toBeUndefined();
    expect(compileVoyageAndOptionFormSpecV35(caA36, 'coral_anchor', 36)?.grabSeq).toBeDefined();
    expect(isVoyageGrabSlotV36('coral_anchor', 'A')).toBe(true);
  });

  it('verifies glass_warden and rope_tide controlled main-track damage & derived basics alignment vs rules=35 zero-drift', () => {
    expect(magicSchool('rope_tide')).toBe(true);
    expect(magicSchoolForRules('rope_tide', 36)).toBe(false);
    expect(airBasicActionV34('rope_tide', 35).timeline.hits[0]!.damageMode).toBe('magical_percent');
    expect(airBasicActionV34('rope_tide', 36).timeline.hits[0]!.damageMode).toBe('physical_percent');
    expect(backstepAttackActionV34('glass_warden', 36).timeline.hits[0]!.damageMode).toBe('magical_percent');
    expect(basicActions('bell_keeper', 36).ground.timeline.hits[0]!.damageMode).toBe('physical_percent');

    const measure = (job: 'glass_warden' | 'rope_tide', rules: WeaponRules) => {
      const sim = makeDojo(job, rules, 365100, 'dojo_void_ferman');
      sim.classPack = {
        ...sim.classPack,
        baseStats: { ...sim.classPack.baseStats, physCritPct: 0, magCritPct: 0 },
      };
      sim.weapon = {
        ...sim.weapon,
        baseStats: { ...sim.weapon.baseStats, physCritPct: 0, magCritPct: 0 },
      };
      sim.step(mkInput({ slot: 'A' }));
      stepIdle(sim);
      for (let t = 0; t < 30; t++) sim.step(EMPTY);
      return sim.dpsMetrics.totalDamage;
    };

    expect(measure('glass_warden', 36)).toBeGreaterThan(measure('glass_warden', 35));
    expect(measure('rope_tide', 36)).toBeGreaterThan(measure('rope_tide', 35));
  });
});

// ============================================================================
// WS-5A · Layer 1 · 10 T3 + 8 T1 + 10 T2 脱模、P0-4 稳定 ID 与 ADR-5 奶系边界
// ============================================================================

describe('WS-5A Layer 1 · 10 T3 + 8 T1 + 10 T2 + 15 T4 Exact 43 Closure, P0-4 Stable IDs & Soul Mechanics', () => {
  it('achieves exact 10 T3 + 8 T1 + 10 T2 + 15 T4 = 43 closure with 0 omissions/duplicates & valid V36 form registry', () => {
    expect(V36_VOYAGE_T3_IDS).toHaveLength(10);
    expect(V36_VOYAGE_T1_IDS).toHaveLength(8);
    expect(V36_VOYAGE_T2_IDS).toHaveLength(10);
    expect(V36_VOYAGE_T4_IDS).toHaveLength(15);

    const union = new Set<VoyageId>([
      ...V36_VOYAGE_T3_IDS,
      ...V36_VOYAGE_T1_IDS,
      ...V36_VOYAGE_T2_IDS,
      ...V36_VOYAGE_T4_IDS,
    ]);
    expect(union.size).toBe(43);
    expect(union).toEqual(new Set(voyageIds));

    // All 28 Layer-1 classes registered in V36_VOYAGE_DERIVATIVE_OVERRIDES
    expect(Object.keys(V36_VOYAGE_DERIVATIVE_OVERRIDES)).toHaveLength(28);
    for (const id of [...V36_VOYAGE_T3_IDS, ...V36_VOYAGE_T1_IDS, ...V36_VOYAGE_T2_IDS]) {
      expect(V36_VOYAGE_DERIVATIVE_OVERRIDES[id], `${id} registered`).toBeDefined();
    }
    for (const id of V36_VOYAGE_T4_IDS) {
      expect(V36_VOYAGE_DERIVATIVE_OVERRIDES[id], `T4 ${id} uses SchoolV36 template`).toBeUndefined();
      expect(getVoyageTierV36(id)).toBe('T4');
    }

    // All V36 skill form specs validate cleanly
    const regCheck = validateV36SkillFormsRegistry();
    expect(regCheck.errors).toEqual({});
    expect(regCheck.valid).toBe(true);
  });

  it('enforces P0-4 Iron Law: all 43 Voyages 100% retain voy_<id>_<slot> persistent IDs on all core 14 slots', () => {
    const core14Slots = ['X', 'Z', 'A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E', 'R', 'T', 'Y'];
    for (const id of voyageIds) {
      const p36 = resolveVoyagePackForRules(core.classPacks[id], 36);
      const ids = new Set(p36.skills.map((s) => s.id));
      for (const slot of core14Slots) {
        const expected = `voy_${id}_${slot}`;
        expect(ids.has(expected), `${id} must retain persistent ID ${expected}`).toBe(true);
      }
      // Only lime_fang & flag_scout append a 15th skill
      const expectedLen = id === 'lime_fang' || id === 'flag_scout' ? 15 : 14;
      expect(p36.skills, `${id} skill count`).toHaveLength(expectedLen);
    }

    // Attempting to rename a core14 slot throws P0-4 violation
    expect(() =>
      deriveSisterClassPack(
        core.classPacks.rope_tide,
        {
          ...V36_VOYAGE_DERIVATIVE_OVERRIDES.rope_tide!,
          skillOverrides: [
            {
              targetSlot: 'D',
              behaviorTemplateId: 'rt_elbow_shock',
              displayName: '非法改名',
              skillPatch: { id: 'rt_elbow_shock' },
            },
          ],
        },
        36,
      ),
    ).toThrow(/P0-4/);
  });

  it('verifies all 10 T3 mother-pack routing, passives, and APPEND skills (lf_strengthen_throw & fs_jetpack_dash) castable in both engines with zero-404 icons', () => {
    const expectedParents: Record<string, string> = {
      lime_fang: 'brawler',
      sun_palm: 'nen_master',
      rope_tide: 'grappler',
      bell_keeper: 'launcher',
      tide_engineer: 'mechanic',
      flag_scout: 'spitfire',
      scarlet_judge: 'exorcist',
      rain_scribe: 'exorcist',
      sable_mask: 'avenger',
      glass_boxer: 'monk',
    };
    for (const [id, parent] of Object.entries(expectedParents)) {
      expect(resolveBehaviorJobIdV36(id as VoyageId, 35)).toBe(id);
      expect(resolveBehaviorJobIdV36(id as VoyageId, 36)).toBe(parent);
      const passives = getClassPassivesForJobV36(id as VoyageId);
      expect(passives.some((p) => p.tier === 'class_core'), `${id} has core signaturePassive`).toBe(true);
    }

    // Zero-404 icon check for APPEND skills
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const appendId of ['lf_strengthen_throw', 'fs_jetpack_dash']) {
      const url = iconURL(appendId);
      expect(url.startsWith('/art/world/icons/')).toBe(true);
      expect(fs.existsSync(path.join(publicDir, url.slice(1))), `Icon exists for ${appendId}: ${url}`).toBe(true);
    }

    // Cast lf_strengthen_throw in Dojo & Dungeon
    const lfDojo = makeDojo('lime_fang', 36, 365201);
    const lfSkill = lfDojo.classPack.skills.find((s) => s.id === 'lf_strengthen_throw')!;
    expect(lfSkill).toBeDefined();
    expect(lfDojo.tryStartSkill(lfSkill, true)).toBe(true);
    stepIdle(lfDojo);
    expect(lfDojo.dpsMetrics.totalDamage).toBeGreaterThan(0);

    const lfDun = makeDungeon('lime_fang', 36, 365202);
    const lfDunSkill = lfDun.getAvailableSkills().find((s) => s.id === 'lf_strengthen_throw')!;
    expect(lfDunSkill).toBeDefined();
    expect(lfDun.tryStartSkill(lfDunSkill, true)).toBe(true);

    // Cast fs_jetpack_dash (ground & airborne!) in Dojo & Dungeon
    const fsDojo = makeDojo('flag_scout', 36, 365203);
    const fsSkill = fsDojo.classPack.skills.find((s) => s.id === 'fs_jetpack_dash')!;
    expect(fsSkill).toBeDefined();
    fsDojo.player.z = 48;
    expect(fsDojo.tryStartSkill(fsSkill, true)).toBe(true);

    const fsDun = makeDungeon('flag_scout', 36, 365204);
    const fsDunSkill = fsDun.getAvailableSkills().find((s) => s.id === 'fs_jetpack_dash')!;
    expect(fsDunSkill).toBeDefined();
    fsDun.player.z = 48;
    expect(fsDun.tryStartSkill(fsDunSkill, true)).toBe(true);

    // T3 sable_mask TransformBar single-source clock & glass_boxer Dry Out CancelGraph
    const smk = makeDojo('sable_mask', 36, 365205);
    const smkR = smk.classPack.skills.find((s) => s.id === 'voy_sable_mask_R')!;
    expect(smk.tryStartSkill(smkR, true)).toBe(true);
    expect(smk.transformBar.getActiveTransformId(smk.player.buffs, 36)).toBe('form:sable_mask_r');
    expect(smk.transformBar.getRemainingTicks(smk.player.buffs, 36)).toBe(
      smk.player.buffs.find((b) => b.id === 'form:sable_mask_r')!.remainingTicks,
    );

    expect(V36_CANCEL_GRAPHS.glass_boxer).toBeDefined();
    const gb = makeDojo('glass_boxer', 36, 365206);
    expect(gb.cancelGraph.getPoolCharges('glass_boxer', 'gb_dry_out')).toBe(1);
  });

  it('preserves full bell_keeper legacy save lifecycle across 3 presets, class switch, reset, reload & re-migration', () => {
    const p = createStarterProfile(world.gearPool, 'bell_keeper');
    p.level = 85;
    p.awakeningTier = 3;
    p.skillPresets = [
      { name: '预设1', skillSpLevels: { voy_bell_keeper_W: 10 }, skillTpLevels: { voy_bell_keeper_W: 4 } },
      { name: '预设2', skillSpLevels: { voy_bell_keeper_W: 5 }, skillTpLevels: { voy_bell_keeper_W: 2 } },
      { name: '预设3', skillSpLevels: {}, skillTpLevels: {} },
    ];
    p.equippedTalismans = ['voycp_bell_keeper_W'];
    p.ownedChronicleSets = ['voyset_bell_keeper_W'];
    p.activeChronicleSetId = 'voyset_bell_keeper_W';
    p.commandBindings = { 'bell_keeper:W': ['Forward', 'Down', 'Z'] };
    hydrateProfileDefaults(p);

    expect(allocateUniversalSkillSp(p, 'univ_phys_crit', 4, 36).ok).toBe(true);
    const mig0 = migrateProfileToHotbarLayoutV36(p, { coreData: core, m1Data: world, presetIndex: 0 });
    expect(mig0.pageA.W).toBe('voy_bell_keeper_W');

    // Preset switch + class switch round-trip
    switchActiveLineageClass(p, 'weapon_master', world.gearPool);
    switchActiveLineageClass(p, 'bell_keeper', world.gearPool);
    expect(p.skillPresets[0]!.skillSpLevels['voy_bell_keeper_W']).toBe(10);
    expect(getUniversalSkillSpLevel(p, 'univ_phys_crit', 'bell_keeper', 0)).toBe(4);

    // Reset + re-allocate + custom Page B slot + save/reload + re-migrate
    resetTraining('bell_keeper', p.skillPresets[0]!, 36, p.universalSpLevelsByJob?.bell_keeper?.[0]);
    p.skillPresets[0]!.skillSpLevels['voy_bell_keeper_W'] = 10;
    p.skillPresets[0]!.skillTpLevels['voy_bell_keeper_W'] = 4;
    p.hotbarPages!.bell_keeper![0] = assignSkillToHotbarSlotV36(
      p.hotbarPages!.bell_keeper![0]!,
      1,
      'Q',
      'voy_bell_keeper_W',
    );

    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    sm.saveProfile(p);
    const reloaded = sm.loadProfile(p.characterId).data!;
    const migAfter = migrateProfileToHotbarLayoutV36(reloaded, { coreData: core, m1Data: world, presetIndex: 0 });
    expect(migAfter.pageB.Q).toBe('voy_bell_keeper_W');
    expect(reloaded.equippedTalismans).toContain('voycp_bell_keeper_W');
    expect(reloaded.activeChronicleSetId).toBe('voyset_bell_keeper_W');

    const engReloaded = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: reloaded,
      dungeon: world.dungeonById.lorien_1!,
      difficulty: 'normal',
      seed: 365299,
      weaponRules: 36,
    });
    const resolved = resolveEffectiveHotbarLayout({
      profile: reloaded,
      rules: 36,
      availableSkills: engReloaded.getAvailableSkills(),
      allCatalogSkills: getVisibleSkillCatalog('bell_keeper', 36),
    });
    expect(resolved.pageB.Q).toBe('voy_bell_keeper_W');
  });

  it('executes T1/T2 soul mechanics (red_ferry, ink_walker, glass_warden, dusk_scepter, blue_runner, rift_surveyor, silent_keel, coral_wing, north_pike, night_pike, dusk_compass)', () => {
    // T1 TransformBars & CancelGraphs
    expect(V36_CANCEL_GRAPHS.red_ferry).toBeDefined();
    expect(V36_CANCEL_GRAPHS.blue_runner).toBeDefined();
    expect(V36_CANCEL_GRAPHS.rose_turn).toBeDefined();
    expect(V36_CANCEL_GRAPHS.north_pike).toBeDefined();
    expect(V36_TRANSFORM_BAR_SPECS.some((s) => s.jobId === 'dusk_scepter')).toBe(true);
    expect(V36_TRANSFORM_BAR_SPECS.some((s) => s.jobId === 'blue_runner')).toBe(true);
    expect(V36_TRANSFORM_BAR_SPECS.some((s) => s.jobId === 'coral_wing')).toBe(true);

    // glass_warden souls accumulation on G + hits
    const gw = makeDojo('glass_warden', 36, 365301);
    gw.step(mkInput({ slot: 'G' }));
    stepIdle(gw);
    expect(gw.getV35ClassMechanicSnapshot().voyageMeter?.soulMetricValue).toBeGreaterThanOrEqual(5);

    // dusk_scepter Nicholas summon + Vallacre TransformBar
    const ds = makeDojo('dusk_scepter', 36, 365302);
    ds.step(mkInput({ slot: 'S' }));
    stepIdle(ds);
    expect(ds.getActiveFieldsSnapshot().some((f) => f.dedupeKey === 'ds_nicholas')).toBe(true);
    const dsR = ds.classPack.skills.find((s) => s.id === 'voy_dusk_scepter_R')!;
    expect(ds.tryStartSkill(dsR, true)).toBe(true);
    expect(ds.transformBar.getActiveTransformId(ds.player.buffs, 36)).toBe('form:dusk_scepter_r');

    // rift_surveyor Dimension Stones + Nyarly summon (fixed damage!)
    const rfv = makeDojo('rift_surveyor', 36, 365303);
    rfv.step(mkInput({ slot: 'G' }));
    stepIdle(rfv);
    rfv.step(mkInput({ slot: 'S' }));
    stepIdle(rfv);
    expect(rfv.getActiveFieldsSnapshot().some((f) => f.dedupeKey === 'rfv_nyarly')).toBe(true);
    expect(rfv.getV35ClassMechanicSnapshot().voyageMeter?.soulMetricValue).toBeGreaterThanOrEqual(1);

    // silent_keel back-attack +30% bonus
    const sk = makeDojo('silent_keel', 36, 365304);
    const skMultFront = sk.v35ClassSystems.getOutgoingDamageMultiplier({
      jobId: 'silent_keel',
      skill: sk.classPack.skills.find((s) => s.slotKey === 'W')!,
      weaponRules: 36,
      isBackAttack: false,
    });
    const skMultBack = sk.v35ClassSystems.getOutgoingDamageMultiplier({
      jobId: 'silent_keel',
      skill: sk.classPack.skills.find((s) => s.slotKey === 'W')!,
      weaponRules: 36,
      isBackAttack: true,
    });
    expect(skMultBack).toBeCloseTo(skMultFront * 1.3, 4);

    // coral_wing Astra summon + Dragon Ride TransformBar
    const cw = makeDojo('coral_wing', 36, 365305);
    cw.step(mkInput({ slot: 'D' }));
    stepIdle(cw);
    expect(cw.getActiveFieldsSnapshot().some((f) => f.dedupeKey === 'cw_astra')).toBe(true);
    const cwR = cw.classPack.skills.find((s) => s.id === 'voy_coral_wing_R')!;
    expect(cw.tryStartSkill(cwR, true)).toBe(true);
    expect(cw.transformBar.getActiveTransformId(cw.player.buffs, 36)).toBe('form:coral_wing_r');

    // rime_sail Immortal Body campaign lethal-save (forbidden in Death Tower & Arena!)
    const rmDun = makeDungeon('rime_sail', 36, 365306);
    const rmG = rmDun.getAvailableSkills().find((s) => s.id === 'voy_rime_sail_G')!;
    expect(rmDun.tryStartSkill(rmG, true)).toBe(true);
    expect(rmDun.player.buffs.some((b) => b.id === 'buff_voyage_death_defy')).toBe(true);

    // ink_walker phantom summon_ai + dusk_compass Mist Gear floating_array + night_pike encroachment
    const iw = makeDojo('ink_walker', 36, 365307);
    iw.step(mkInput({ slot: 'F' }));
    stepIdle(iw);
    expect(iw.getActiveFieldsSnapshot().some((f) => f.dedupeKey === 'iw_phantom')).toBe(true);

    const dc = makeDojo('dusk_compass', 36, 365308);
    dc.step(mkInput({ slot: 'Q' }));
    stepIdle(dc);
    expect(dc.dpsMetrics.totalDamage).toBeGreaterThan(0);

    const nk = makeDojo('night_pike', 36, 365309);
    nk.step(mkInput({ slot: 'A' }));
    stepIdle(nk);
    expect(nk.getV35ClassMechanicSnapshot().voyageMeter?.soulMetricValue).toBeGreaterThanOrEqual(1);

    // tide_lyre 3-note score A -> S -> D triggers Muse finale heal + shield
    const tl = makeDungeon('tide_lyre', 36, 365310);
    tl.player.hp = Math.round(tl.player.maxHp * 0.4);
    const tlHp0 = tl.player.hp;
    for (const slot of ['A', 'S', 'D']) {
      const sk = tl.getAvailableSkills().find((s) => s.slotKey === slot)!;
      tl.tryStartSkill(sk, true);
      stepIdle(tl);
    }
    expect(tl.player.hp).toBeGreaterThan(tlHp0);
    expect(tl.playerShieldHp).toBeGreaterThan(0);

    // rain_scribe (T3 pure magical Exorcist) stays magical_percent even after G chakra cast
    const rs = makeDojo('rain_scribe', 36, 365311);
    rs.step(mkInput({ right: true, slot: 'G' }));
    stepIdle(rs);
    const rsA = rs.classPack.skills.find((s) => s.slotKey === 'A')!;
    expect(rsA.timeline.hits[0]!.damageMode).toBe('magical_percent');
    expect(rs.classPack.baseStats.int).toBeGreaterThan(rs.classPack.baseStats.str);
  });

  it('verifies ADR-5 support boundary for shell_saint, violet_thread, tide_lyre, moon_shield, wing_commander (protagonist self-heal + room caps + death-defy + companion shared aura; NO companion-heal gate)', () => {
    const supportJobs: Array<{ id: VoyageId; healSlot: string; shieldSlot: string; defySlot?: string }> = [
      { id: 'shell_saint', healSlot: 'F', shieldSlot: 'Q', defySlot: 'F' },
      { id: 'violet_thread', healSlot: 'F', shieldSlot: 'H', defySlot: 'R' },
      { id: 'tide_lyre', healSlot: 'S', shieldSlot: 'D', defySlot: 'R' },
      { id: 'moon_shield', healSlot: 'D', shieldSlot: 'F' },
      { id: 'wing_commander', healSlot: 'F', shieldSlot: 'Q' },
    ];

    for (const cfg of supportJobs) {
      const dun = makeDungeon(cfg.id, 36, 365400);
      const maxHp = dun.player.maxHp;

      // 1. Protagonist self-heal when wounded (full HP never burns budget)
      dun.player.hp = Math.round(maxHp * 0.5);
      const hpBefore = dun.player.hp;
      const healSkill = dun.getAvailableSkills().find((s) => s.slotKey === cfg.healSlot)!;
      expect(dun.tryStartSkill(healSkill, true), `${cfg.id} cast ${cfg.healSlot}`).toBe(true);
      expect(dun.player.hp, `${cfg.id} protagonist self-heal`).toBeGreaterThan(hpBefore);
      expect(dun.roomHealUsedHp).toBeGreaterThan(0);
      stepIdle(dun);

      // 2. Protagonist room-capped shield
      const shieldSkill = dun.getAvailableSkills().find((s) => s.slotKey === cfg.shieldSlot)!;
      expect(dun.tryStartSkill(shieldSkill, true), `${cfg.id} cast ${cfg.shieldSlot}`).toBe(true);
      expect(dun.playerShieldHp, `${cfg.id} protagonist shield`).toBeGreaterThan(0);

      // 3. Companion APC shared attack / speed / DR aura (ADR-5)
      const compAura = dun.getCompanionSharedAuraV36(0);
      expect(
        compAura.attackPct + compAura.atkSpdPct + compAura.drRatio,
        `${cfg.id} companion shared aura active`,
      ).toBeGreaterThan(0);
    }

    // 4. Room heal hard cap: Normal 200%, Arena 50% conversion capped at 60% MaxHP
    const ssNorm = makeDungeon('shell_saint', 36, 365410);
    expect(ssNorm.getV36RoomHealCapHp()).toBe(Math.round(ssNorm.player.maxHp * 2.0));
    ssNorm.player.hp = 100;
    expect(ssNorm.applyV36RoomCappedHeal(ssNorm.player.maxHp * 5)).toBeLessThanOrEqual(ssNorm.player.maxHp);

    const ssArena = makeDungeon('shell_saint', 36, 365411, { isArena: true });
    expect(ssArena.getV36RoomHealCapHp()).toBe(Math.round(ssArena.player.maxHp * 0.6));
    ssArena.player.hp = 1;
    const arenaHealed = ssArena.applyV36RoomCappedHeal(ssArena.player.maxHp * 4);
    expect(arenaHealed).toBe(Math.round(ssArena.player.maxHp * 0.6));

    // 5. Campaign death-defy triggers cleanly (0 Sacred Blessing deducted) vs Death Tower & Arena forbidden!
    const ssCamp = makeDungeon('shell_saint', 36, 365412);
    const ssF = ssCamp.getAvailableSkills().find((s) => s.id === 'voy_shell_saint_F')!;
    expect(ssCamp.tryStartSkill(ssF, true)).toBe(true);
    expect(ssCamp.player.buffs.some((b) => b.id === 'buff_voyage_death_defy')).toBe(true);
    const blessingsBefore = ssCamp.profile.consumables.sacredBlessing;
    ssCamp.player.hp = 0;
    const campRes = (ssCamp as unknown as { resolvePlayerLethalV26: (r: unknown) => string }).resolvePlayerLethalV26({
      attackerName: 'test',
      moveLabel: 'lethal',
      lowAttack: false,
      counterplayTip: '',
    });
    expect(campRes).toBe('revived');
    expect(ssCamp.player.hp).toBe(Math.round(ssCamp.player.maxHp * 0.35));
    expect(ssCamp.player.invulnTicks).toBeGreaterThanOrEqual(30);
    expect(ssCamp.profile.consumables.sacredBlessing).toBe(blessingsBefore);

    const ssTower = makeDungeon('shell_saint', 36, 365413, { isDeathTower: true });
    const ssTowerF = ssTower.getAvailableSkills().find((s) => s.id === 'voy_shell_saint_F')!;
    expect(ssTower.tryStartSkill(ssTowerF, true)).toBe(true);
    ssTower.player.hp = 0;
    const towerRes = (ssTower as unknown as { resolvePlayerLethalV26: (r: unknown) => string }).resolvePlayerLethalV26({
      attackerName: 'test',
      moveLabel: 'lethal',
      lowAttack: false,
      counterplayTip: '',
    });
    expect(towerRes).toBe('dead');

    // 6. ADR-5 anti-exploit: Voyage death-defy cannot be looped perpetually (45s ICD > 30s buff + max 1 trigger per room)
    const rmLoop = makeDungeon('rime_sail', 36, 365414);
    rmLoop.profile.consumables.sacredBlessing = 0;
    const rmLoopG = rmLoop.getAvailableSkills().find((s) => s.id === 'voy_rime_sail_G')!;
    expect(rmLoop.tryStartSkill(rmLoopG, true)).toBe(true);
    expect(rmLoop.player.buffs.some((b) => b.id === 'buff_voyage_death_defy')).toBe(true);
    stepIdle(rmLoop, 60);
    // First lethal hit revives via buff_voyage_death_defy
    rmLoop.player.hp = 0;
    const lethal1 = (rmLoop as unknown as { resolvePlayerLethalV26: (r: unknown) => string }).resolvePlayerLethalV26({
      attackerName: 'test',
      moveLabel: 'lethal1',
      lowAttack: false,
      counterplayTip: '',
    });
    expect(lethal1).toBe('revived');
    expect(rmLoop.player.buffs.some((b) => b.id === 'buff_voyage_death_defy')).toBe(false);
    // Advance past G CD (24s = 1440t) and re-cast G in the same room -> single-room cap blocks re-grant!
    for (let t = 0; t < 1500; t++) rmLoop.step(EMPTY);
    expect(rmLoop.tryStartSkill(rmLoopG, true)).toBe(true);
    expect(rmLoop.player.buffs.some((b) => b.id === 'buff_voyage_death_defy')).toBe(false);

    // Without lethal pop, shell_saint F (9s CD) still cannot seamlessly refresh buff_voyage_death_defy past 30s (45s ICD!)
    const ssGap = makeDojo('shell_saint', 36, 365415);
    const ssGapF = ssGap.classPack.skills.find((s) => s.id === 'voy_shell_saint_F')!;
    expect(ssGap.tryStartSkill(ssGapF, true)).toBe(true);
    expect(ssGap.player.buffs.some((b) => b.id === 'buff_voyage_death_defy')).toBe(true);
    // Advance 20s (1200t): F CD (9s) is ready, re-cast F -> ICD (45s) blocks refresh so remainingTicks does NOT reset to 1800
    for (let t = 0; t < 1200; t++) ssGap.step(EMPTY);
    const remBeforeRecast = ssGap.player.buffs.find((b) => b.id === 'buff_voyage_death_defy')!.remainingTicks;
    expect(remBeforeRecast).toBeLessThan(700);
    expect(ssGap.tryStartSkill(ssGapF, true)).toBe(true);
    const remAfterRecast = ssGap.player.buffs.find((b) => b.id === 'buff_voyage_death_defy')?.remainingTicks ?? 0;
    expect(remAfterRecast).toBeLessThanOrEqual(remBeforeRecast);
    // Advance 12s more (past 30s total): mandatory gap with NO death-defy buff!
    for (let t = 0; t < 720; t++) ssGap.step(EMPTY);
    expect(ssGap.player.buffs.some((b) => b.id === 'buff_voyage_death_defy')).toBe(false);
  });
});

// ============================================================================
// WS-5A · Layer 2 · T4 15 职 SchoolV36、8 资源、V35ClassHud 43 职与 ADR-4 双轨命名
// ============================================================================

describe('WS-5A Layer 2 · 15 T4 SchoolV36 (5-Form / 4 Cadence / 8 Resources), V35ClassHud 43 Voyages & ADR-4 Dual-Track Naming', () => {
  it('verifies all 15 T4 classes 5-Form compilation, 4 CadenceProfile differentiation & highSlotTitles', () => {
    // 1. New FormV36 forms compile cleanly at rules=36
    const echoPack = resolveVoyagePackForRules(core.classPacks.echo_pact, 36);
    const echoS = echoPack.skills.find((s) => s.slotKey === 'S')!;
    expect(compileVoyageAndOptionFormSpecV35(echoS, 'echo_pact', 36)?.field?.kind).toBe('summon_ai');

    const wingPack = resolveVoyagePackForRules(core.classPacks.wing_commander, 36);
    const wingF = wingPack.skills.find((s) => s.slotKey === 'F')!;
    const wingForm = compileVoyageAndOptionFormSpecV35(wingF, 'wing_commander', 36);
    expect(wingForm?.field?.kind).toBe('aura_zone');
    expect((wingForm?.field?.auraMods as { shareWithCompanions?: boolean } | undefined)?.shareWithCompanions).toBe(true);

    const ncPack = resolveVoyagePackForRules(core.classPacks.night_courier, 36);
    const ncD = ncPack.skills.find((s) => s.slotKey === 'D')!;
    expect(compileVoyageAndOptionFormSpecV35(ncD, 'night_courier', 36)?.rekka).toBeDefined();

    const crPack = resolveVoyagePackForRules(core.classPacks.clock_rivet, 36);
    const crF = crPack.skills.find((s) => s.slotKey === 'F')!;
    expect(compileVoyageAndOptionFormSpecV35(crF, 'clock_rivet', 36)?.channel).toBeDefined();

    // 2. CadenceProfile differences: agile (gale_sail) vs heavy (breakwater) vs tactical (mapwright)
    expect(CADENCE_PROFILES_V36.agile.cdMult).toBe(0.75);
    expect(CADENCE_PROFILES_V36.heavy.cdMult).toBe(1.25);
    expect(CADENCE_PROFILES_V36.tactical.fieldDurationMult).toBe(1.35);

    const agileA35 = core.classPacks.gale_sail.skills.find((s) => s.slotKey === 'A')!;
    const agileA36 = resolveVoyagePackForRules(core.classPacks.gale_sail, 36).skills.find((s) => s.slotKey === 'A')!;
    expect(agileA36.cooldownSec).toBeLessThan(agileA35.cooldownSec);
    expect(agileA36.timeline.totalTicks).toBeLessThan(agileA35.timeline.totalTicks);

    const heavyA35 = core.classPacks.breakwater.skills.find((s) => s.slotKey === 'A')!;
    const heavyA36 = resolveVoyagePackForRules(core.classPacks.breakwater, 36).skills.find((s) => s.slotKey === 'A')!;
    expect(heavyA36.cooldownSec).toBeGreaterThan(heavyA35.cooldownSec);
    expect(heavyA36.timeline.hits[0]!.percentValue).toBeGreaterThan(heavyA35.timeline.hits[0]!.percentValue);
    expect(heavyA36.timeline.superArmorTicks).not.toBeNull();

    const tacticalG36 = resolveVoyagePackForRules(core.classPacks.mapwright, 36).skills.find((s) => s.slotKey === 'G')!;
    expect(tacticalG36.buffEffect?.durationSec).toBe(28);
    expect(tacticalG36.timeline.hits).toHaveLength(0);

    // 3. All 15 T4 classes carry non-empty highSlotTitles on Q/W/E/R/T/Y
    for (const id of V36_VOYAGE_T4_IDS) {
      const sh = voyages[id];
      expect(sh.classicAliasCn.length).toBeGreaterThan(0);
      for (const slot of ['Q', 'W', 'E', 'R', 'T', 'Y'] as const) {
        expect(sh.highSlotTitles[slot].length, `${id}.${slot} highSlotTitle`).toBeGreaterThan(0);
      }
    }
  });

  it('verifies 8 ResourceV36 behaviors, VoyageCharge rules<=35 zero hash pollution vs rules=36 resourceV36Tag', () => {
    expect(Object.keys(RESOURCE_V36_NAMES)).toHaveLength(8);
    expect(Object.keys(RESOURCE_V36_TAGS)).toHaveLength(8);

    // Rules <= 35: appendHash emits 0 words when untouched and exactly 4 words after hit (zero resourceV36Tag!)
    const c35 = new VoyageCharge();
    const w35Empty: number[] = [];
    c35.appendHash(w35Empty, 35);
    expect(w35Empty).toHaveLength(0);
    c35.hit('clock_rivet', 'A', 10, 8, undefined, 35);
    const w35Hit: number[] = [];
    c35.appendHash(w35Hit, 35);
    expect(w35Hit).toHaveLength(4);

    // Rules = 36: appendHash adds 1 word resourceV36Tag (overheat === 8)
    const c36 = new VoyageCharge();
    c36.hit('clock_rivet', 'A', 10, 8, undefined, 36);
    const w36Hit: number[] = [];
    c36.appendHash(w36Hit, 36);
    expect(w36Hit).toHaveLength(5);
    expect(w36Hit[4]).toBe(RESOURCE_V36_TAGS.overheat);

    // Test all 4 new ResourceV36 tactical D spends & E release multipliers
    // 1. overheat (clock_rivet): D reduces A/S/H/Q CD by 90t (1.5s); E releases capacity * 16% + burn
    const oh = new VoyageCharge();
    oh.value = voyages.clock_rivet.capacity;
    const pilot = {
      hp: 5000,
      maxHp: 10000,
      mp: 5000,
      maxMp: 10000,
      invulnTicks: 0,
      cooldowns: { voy_clock_rivet_A: 180, voy_clock_rivet_Q: 240 },
    };
    const ohD = oh.hit('clock_rivet', 'D', 20, 18, pilot, 36);
    expect(ohD?.tacticalEffect).toBe('overheat_vent');
    expect(pilot.cooldowns.voy_clock_rivet_A).toBe(90);
    expect(pilot.cooldowns.voy_clock_rivet_Q).toBe(150);
    oh.value = voyages.clock_rivet.capacity;
    const ohE = oh.hit('clock_rivet', 'E', 40, 38, pilot, 36);
    expect(ohE?.ratio).toBeCloseTo(voyages.clock_rivet.capacity * 0.16, 4);
    expect(ohE?.releaseStatus).toBe('burn');

    // 2. swarm (echo_pact): D requires active summons on field (false -> preserved, true -> 65% synergy rush)
    const sw = new VoyageCharge();
    sw.value = voyages.echo_pact.capacity;
    const swNoSummon = sw.hit('echo_pact', 'D', 15, 13, pilot, 36, { hasActiveSummons: false });
    expect(swNoSummon).toBeUndefined();
    expect(sw.value).toBe(voyages.echo_pact.capacity);
    const swD = sw.hit('echo_pact', 'D', 20, 18, pilot, 36, { hasActiveSummons: true });
    expect(swD?.tacticalEffect).toBe('swarm_rush');
    expect(swD?.ratio).toBeCloseTo(0.65, 4);

    // Runtime dual-engine check: mark full-meter D teleports BEHIND enemy (isBackAttackHit === true)
    for (const enemyFacing of [-1, 1] as const) {
      const ncDojo = makeDojo('night_courier', 36, 365520 + (enemyFacing === 1 ? 1 : 0), 'dojo_void_ferman');
      ncDojo.enemy.x = 450;
      ncDojo.enemy.facing = enemyFacing;
      ncDojo.player.x = 390;
      ncDojo.player.facing = 1;
      ncDojo.voyageCharge.value = voyages.night_courier.capacity;
      ncDojo.step(mkInput({ slot: 'D' }));
      for (let t = 0; t < 30 && ncDojo.voyageCharge.value > 0; t++) {
        ncDojo.step(EMPTY);
      }
      expect(ncDojo.voyageCharge.value, `Dojo mark D consumed charge (facing=${enemyFacing})`).toBe(0);
      expect(
        isBackAttackHit(ncDojo.player.x, ncDojo.enemy.x, ncDojo.enemy.facing),
        `Dojo mark D backstep behind enemy (facing=${enemyFacing})`,
      ).toBe(true);

      const ncDun = makeDungeon('night_courier', 36, 365530 + (enemyFacing === 1 ? 1 : 0));
      const e0 = ncDun.enemies[0]!;
      e0.x = 450;
      e0.y = ncDun.player.y;
      e0.facing = enemyFacing;
      ncDun.player.x = 390;
      ncDun.player.facing = 1;
      ncDun.voyageCharge.value = voyages.night_courier.capacity;
      ncDun.step(mkInput({ slot: 'D' }));
      for (let t = 0; t < 30 && ncDun.voyageCharge.value > 0; t++) {
        ncDun.step(EMPTY);
      }
      expect(ncDun.voyageCharge.value, `Dungeon mark D consumed charge (facing=${enemyFacing})`).toBe(0);
      expect(
        isBackAttackHit(ncDun.player.x, e0.x, e0.facing),
        `Dungeon mark D backstep behind enemy (facing=${enemyFacing})`,
      ).toBe(true);
    }

    // Runtime dual-engine check: Cadence G Buff balanced (+12% critDmgPct) & tactical (12% damageReductionPct)
    const fp35 = resolveVoyagePackForRules(core.classPacks.flare_pike, 35).skills.find((s) => s.slotKey === 'G')!;
    const fp36 = resolveVoyagePackForRules(core.classPacks.flare_pike, 36).skills.find((s) => s.slotKey === 'G')!;
    expect(fp35.buffEffect?.critDmgPct).toBeUndefined();
    expect(fp36.buffEffect?.critDmgPct).toBe(12);

    const critProbeBuff = {
      id: 'test_100_crit',
      name: 'test_100_crit',
      remainingTicks: 600,
      strBonus: 0,
      attackSpeedPct: 0,
      moveSpeedPct: 0,
      skillAttackPct: 0,
      physCritPct: 100,
      magCritPct: 100,
      bleedingTargetBonusPct: 0,
    };
    const fpNoBuff = makeDojo('flare_pike', 36, 365540, 'dojo_void_ferman');
    fpNoBuff.player.buffs.push({ ...critProbeBuff });
    fpNoBuff.step(mkInput({ slot: 'A' }));
    stepIdle(fpNoBuff);
    const dmgNoG = fpNoBuff.dpsMetrics.totalDamage;

    const fpWithBuff = makeDojo('flare_pike', 36, 365540, 'dojo_void_ferman');
    fpWithBuff.player.buffs.push({ ...critProbeBuff });
    fpWithBuff.step(mkInput({ slot: 'G' }));
    stepIdle(fpWithBuff);
    const activeFpBuff = fpWithBuff.player.buffs.find((b) => b.critDmgPct === 12);
    expect(activeFpBuff).toBeDefined();
    // Isolate critDmgPct (+12%) by zeroing skillAttackPct / stat bonuses on the same buff
    activeFpBuff!.skillAttackPct = 0;
    activeFpBuff!.strBonus = 0;
    activeFpBuff!.intBonus = 0;
    fpWithBuff.step(mkInput({ slot: 'A' }));
    stepIdle(fpWithBuff);
    expect(fpWithBuff.dpsMetrics.totalDamage).toBeGreaterThan(dmgNoG);

    const mw35 = resolveVoyagePackForRules(core.classPacks.mapwright, 35).skills.find((s) => s.slotKey === 'G')!;
    const mw36 = resolveVoyagePackForRules(core.classPacks.mapwright, 36).skills.find((s) => s.slotKey === 'G')!;
    expect(mw35.buffEffect?.damageReductionPct).toBeUndefined();
    expect(mw36.buffEffect?.damageReductionPct).toBe(12);

    // Tactical 12% DR verified in both Dojo & DungeonRun incoming damage
    const mwDojoNoG = makeDojo('mapwright', 36, 365550);
    const dojoHpBefore0 = mwDojoNoG.player.hp;
    (mwDojoNoG as unknown as { applyEnemyHitToPlayer: (d: number, kd: boolean, l: string) => void }).applyEnemyHitToPlayer(
      1000,
      false,
      'probe',
    );
    const dojoTakenNoG = dojoHpBefore0 - mwDojoNoG.player.hp;

    const mwDojoWithG = makeDojo('mapwright', 36, 365550);
    mwDojoWithG.step(mkInput({ slot: 'G' }));
    stepIdle(mwDojoWithG);
    expect(mwDojoWithG.player.buffs.some((b) => b.damageReductionPct === 12)).toBe(true);
    const dojoHpBefore1 = mwDojoWithG.player.hp;
    (mwDojoWithG as unknown as { applyEnemyHitToPlayer: (d: number, kd: boolean, l: string) => void }).applyEnemyHitToPlayer(
      1000,
      false,
      'probe',
    );
    const dojoTakenWithG = dojoHpBefore1 - mwDojoWithG.player.hp;
    expect(dojoTakenWithG).toBeLessThan(dojoTakenNoG);
    expect(dojoTakenWithG).toBe(Math.round(dojoTakenNoG * 0.88));

    const mwDunNoG = makeDungeon('mapwright', 36, 365551);
    const mwEnemy0 = mwDunNoG.enemies[0]!;
    mwEnemy0.atkPower = 1200;
    const dunHpBefore0 = mwDunNoG.player.hp;
    (mwDunNoG as unknown as { damagePlayerFromEnemy: (e: unknown) => void }).damagePlayerFromEnemy(mwEnemy0);
    const dunTakenNoG = dunHpBefore0 - mwDunNoG.player.hp;

    const mwDunWithG = makeDungeon('mapwright', 36, 365551);
    mwDunWithG.step(mkInput({ slot: 'G' }));
    stepIdle(mwDunWithG);
    expect(mwDunWithG.player.buffs.some((b) => b.damageReductionPct === 12)).toBe(true);
    const mwEnemy1 = mwDunWithG.enemies[0]!;
    mwEnemy1.atkPower = 1200;
    const dunHpBefore1 = mwDunWithG.player.hp;
    (mwDunWithG as unknown as { damagePlayerFromEnemy: (e: unknown) => void }).damagePlayerFromEnemy(mwEnemy1);
    const dunTakenWithG = dunHpBefore1 - mwDunWithG.player.hp;
    expect(dunTakenWithG).toBeLessThan(dunTakenNoG);
    expect(Math.abs(dunTakenWithG - Math.round(dunTakenNoG * 0.88))).toBeLessThanOrEqual(2);

    // 3. chorus (wing_commander): D returns protagonist heal/shield + companion aura; E returns team +15%
    const ch = new VoyageCharge();
    ch.value = voyages.wing_commander.capacity;
    const chD = ch.hit('wing_commander', 'D', 20, 18, pilot, 36);
    expect(chD?.tacticalEffect).toBe('chorus_heal_shield');
    expect(chD?.healPct).toBeCloseTo(0.08, 4);
    ch.value = voyages.wing_commander.capacity;
    const chE = ch.hit('wing_commander', 'E', 40, 38, pilot, 36);
    expect(chE?.releaseTeamAtkPct).toBe(15);

    // 4. mark (night_courier): D returns backstep + guaranteed crit; E returns capacity * 15% + bleeding
    const mk = new VoyageCharge();
    mk.value = voyages.night_courier.capacity;
    const mkD = mk.hit('night_courier', 'D', 20, 18, pilot, 36);
    expect(mkD?.tacticalEffect).toBe('mark_backstep_crit');
    expect(mkD?.guaranteedCritTicks).toBe(180);
    mk.value = voyages.night_courier.capacity;
    const mkE = mk.hit('night_courier', 'E', 40, 38, pilot, 36);
    expect(mkE?.ratio).toBeCloseTo(voyages.night_courier.capacity * 0.15, 4);
    expect(mkE?.releaseStatus).toBe('bleeding');
    expect(getVoyageResourceForRules('clock_rivet', 35)).toBe('spark');
    expect(getVoyageResourceForRules('clock_rivet', 36)).toBe('overheat');
  });

  it('projects V35ClassHud resource bar across ALL 43 Voyages (including full-meter D tactical & E/R/T/Y release hints)', () => {
    for (const id of voyageIds) {
      const sh = voyages[id];
      const sim = makeDojo(id, 36, 365500);
      sim.voyageCharge.value = sh.capacity;
      const snap = sim.getV35ClassMechanicSnapshot();
      expect(snap.voyageMeter, `${id} Dojo voyageMeter`).toBeDefined();
      expect(snap.voyageMeter!.resource).toBe(sh.resourceV36);

      const hud = buildV35ClassHudModel({ jobId: id, mechanic: snap });
      expect(hud.hasVisibleContent).toBe(true);
      expect(hud.classWidget?.kind).toBe('voyage');
      if (hud.classWidget?.kind === 'voyage') {
        expect(hud.classWidget.capacity).toBe(sh.capacity);
        expect(hud.classWidget.value).toBe(sh.capacity);
        expect(hud.classWidget.isFull).toBe(true);
        expect(hud.classWidget.tacticHint).toContain('D ');
        expect(hud.classWidget.releaseHint).toContain('E/R/T/Y');
      }
    }

    // Dungeon snapshot parity check
    const dun = makeDungeon('clock_rivet', 36, 365501);
    dun.voyageCharge.value = voyages.clock_rivet.capacity;
    const dunHud = buildV35ClassHudModel({
      jobId: 'clock_rivet',
      mechanic: dun.getV35ClassMechanicSnapshot(),
    });
    expect(dunHud.classWidget?.kind).toBe('voyage');
    if (dunHud.classWidget?.kind === 'voyage') {
      expect(dunHud.classWidget.resource).toBe('overheat');
      expect(dunHud.classWidget.label).toBe('过热弹仓');
      expect(dunHud.classWidget.isFull).toBe(true);
    }
  });

  it('enforces ADR-4 dual-track naming: default dual, 3 modes produce 100% bit-identical combat hashes, and zero private reference leaks', () => {
    expect(DEFAULT_PLAY_OPTIONS.displayTitleMode).toBe('dual');
    expect(normalizePlayOptions({}).displayTitleMode).toBe('dual');
    expect(normalizePlayOptions({ displayTitleMode: 'voyage' }).displayTitleMode).toBe('voyage');
    expect(normalizePlayOptions({ displayTitleMode: 'classic_alias' }).displayTitleMode).toBe('classic_alias');

    expect(formatVoyageClassTitle('clock_rivet', 'dual')).toBe('铆星 · 钢躯游侠');
    expect(formatVoyageClassTitle('clock_rivet', 'voyage')).toBe('铆星');
    expect(formatVoyageClassTitle('clock_rivet', 'classic_alias')).toBe('钢躯游侠');

    const crQ = resolveVoyagePackForRules(core.classPacks.clock_rivet, 36).skills.find((s) => s.slotKey === 'Q')!;
    expect(formatVoyageSkillTitle(crQ, 'clock_rivet', 'classic_alias')).toBe('雷达扫射');
    expect(formatVoyageSkillTitle(crQ, 'clock_rivet', 'voyage')).toBe(crQ.name);

    // Persistence round-trip + 3 modes produce bit-identical combat hashes
    const modes: DisplayTitleMode[] = ['dual', 'voyage', 'classic_alias'];
    const dojoHashes: string[] = [];
    const dungeonHashes: string[] = [];
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());

    for (const mode of modes) {
      const acct = createDefaultAccountState(createStarterProfile(world.gearPool, 'clock_rivet'));
      acct.playOptions = normalizePlayOptions({ ...DEFAULT_PLAY_OPTIONS, displayTitleMode: mode });
      sm.saveAccount(acct);
      expect(sm.loadAccount().data?.playOptions?.displayTitleMode).toBe(mode);

      // Display formatting propagates to real UI HUD view models without affecting simulation hash
      const dun = makeDungeon('clock_rivet', 36, 365600);
      const hudModel = buildDungeonHudModel(dun, DEFAULT_KEYBINDINGS, null, { displayTitleMode: mode });
      const qSlot = [...hudModel.skillRows[0], ...hudModel.skillRows[1]].find((s) => s.skill?.slotKey === 'Q')!;
      expect(qSlot).toBeDefined();
      if (mode === 'voyage') {
        expect(qSlot.tooltipName).toBe(crQ.name);
      } else if (mode === 'classic_alias') {
        expect(qSlot.tooltipName).toBe('雷达扫射');
      } else {
        expect(qSlot.tooltipName).toBe(`${crQ.name} · 雷达扫射`);
      }

      const clsHud = buildV35ClassHudModel({
        jobId: 'clock_rivet',
        mechanic: dun.getV35ClassMechanicSnapshot(),
        displayTitleMode: mode,
      });
      expect(clsHud.classWidget?.kind).toBe('voyage');
      if (clsHud.classWidget?.kind === 'voyage') {
        expect(clsHud.classWidget.classTitle).toBe(formatVoyageClassTitle('clock_rivet', mode));
      }

      const sim = makeDojo('clock_rivet', 36, 365600);
      sim.step(mkInput({ slot: 'A' }));
      stepIdle(sim);
      sim.step(mkInput({ slot: 'Q' }));
      stepIdle(sim);
      dojoHashes.push(sim.computeStateHash());

      dun.step(mkInput({ slot: 'A' }));
      stepIdle(dun);
      dungeonHashes.push(dun.computeArenaStateHash());
    }

    expect(new Set(dojoHashes).size).toBe(1);
    expect(new Set(dungeonHashes).size).toBe(1);

    // Zero private reference path strings in voyages/voyageDerivatives/voyageTierSpecs/V35ClassHud
    const forbiddenPath = ['docs', 'reference'].join('/') + '/';
    for (const rel of [
      'src/core/voyages.ts',
      'src/core/voyageDerivatives.ts',
      'src/core/voyageTierSpecs.ts',
      'src/ui/V35ClassHud.tsx',
      'src/ui/PlaySettings.tsx',
    ]) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(content.includes(forbiddenPath), `${rel} must not contain private reference paths`).toBe(false);
    }
  });
});

// ============================================================================
// WS-5B · Render Fallback, Codex Round 4 Harmony, 3-Tier Cut-in, Budget & Rule 36 Switch
// ============================================================================

import {
  AWAKENING_TIER_SPECS,
  AwakeningPresentationController,
  computeAwakeningLayout,
  resolveAwakeningAsset,
} from '../src/render/awakeningPresentation';
import {
  CHARGE_AIM_CORE_HEX,
  CHARGE_AIM_PRIMARY_HEX,
  CHARGE_AIM_SOLID_DANGER_ALPHA_CAP,
  CHARGE_AIM_STROKE_HEX,
  ChargeAimReticleLayer,
  FieldArtLayer,
  ProjectileArtLayer,
  SecondaryTriggerMarkerLayer,
  computeChargeAimOuterAlpha,
  doesChargeAimOverlapSolidDanger,
  drawChargeAimReticle,
  drawSecondaryTriggerMarkers,
  type CriticalActorTell,
} from '../src/render/projectileFieldLayers';
import {
  CANCEL_AFTERIMAGE_DURATION_TICKS,
  ELVEN_RHYTHM_BAR_HEIGHT_PX,
  ELVEN_RHYTHM_BAR_WIDTH_PX,
  ELVEN_RHYTHM_DUAL_ZONES,
  WorldActor,
  drawElvenRhythmBar,
} from '../src/render/worldActor';
import {
  DELIVERED_V36_SKILL_ICONS,
  V36_SKILL_ICON_FALLBACK_MAP,
} from '../src/render/worldLooks';
import {
  resolveActionExtUrls,
  resolveFieldSheetUrl,
  resolveStatusOverlayUrl,
  resolveVfxSheetUrl,
} from '../src/render/artRegistry';
import {
  WorldArt,
  getActiveTexturePoolSize,
  vfxIdsForJob,
} from '../src/render/worldArt';
import {
  V34SheetLoader,
  createPixiV34SheetLoader,
  getFieldSheetSpec,
  getVfxSheetSpec,
} from '../src/render/v34SheetLoader';
import { buildDojoLoadoutFromSim, listDojoLoadoutUrls } from '../src/render/dojoLoadout';
import { readClassArt } from '../src/render/v35ClassArt';

function readWebpDims(filePath: string): { width: number; height: number } {
  const buf = Buffer.alloc(32);
  const fd = openSync(filePath, 'r');
  try {
    readSync(fd, buf, 0, 32, 0);
  } finally {
    closeSync(fd);
  }
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return {
      width: 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16)),
      height: 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16)),
    };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ') {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  throw new Error(`Unsupported WebP chunk ${chunk} in ${filePath}`);
}

const webpMiBCache = new Map<string, number>();
function sumDecodedMiB(urls: Iterable<string>): number {
  let bytes = 0;
  for (const url of new Set(urls)) {
    let entry = webpMiBCache.get(url);
    if (entry === undefined) {
      const abs = path.resolve(process.cwd(), 'public', url.replace(/^\//, ''));
      expect(fs.existsSync(abs), `missing art file ${url}`).toBe(true);
      const { width, height } = readWebpDims(abs);
      entry = width * height * 4;
      webpMiBCache.set(url, entry);
    }
    bytes += entry;
  }
  return bytes / (1024 * 1024);
}

describe('WS-5B · Render Fallback, Round 4 Harmony, 3-Tier Cut-in, Budget & Rule 36 Switch', () => {
  it('§1: resolves all 104 V36 skill icons across 0-art fallback, partial, and delivered states with 0 404s', () => {
    const allIds = Object.keys(V36_SKILL_ICON_FALLBACK_MAP);
    expect(allIds).toHaveLength(104);
    expect(DELIVERED_V36_SKILL_ICONS.size).toBe(104);
    const displayed = new Set<string>();
    for (const id of allIds) {
      const active = iconURL(id);
      expect(active).toBe(`/art/world/icons/${id}.webp`);
      expect(iconURL(id, true)).toBe(active);
      expect(fs.existsSync(path.resolve(process.cwd(), 'public', active.slice(1)))).toBe(true);
      displayed.add(active);
      const fallback = V36_SKILL_ICON_FALLBACK_MAP[id];
      expect(fs.existsSync(path.resolve(process.cwd(), 'public/art/world/icons', fallback+'.webp'))).toBe(true);
    }
    expect(displayed.size).toBe(104);

    // Verify zero manual `/art/world/icons/${...}` concatenation anywhere in src/
    const walkTs = (dir: string, acc: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkTs(full, acc);
        else if (/\.(ts|tsx)$/.test(entry.name)) acc.push(full);
      }
      return acc;
    };
    for (const file of walkTs(path.resolve(process.cwd(), 'src'))) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content.includes('/art/world/icons/${'), `manual icon URL concat in ${file}`).toBe(false);
    }
  });

  it('§2: exposes zero-hash-pollution visual snapshots across both engines and renders all 6 V36 mechanics cleanly', () => {
    // 1. Read-only visual getters never alter state hash on either engine
    const dojo = new CombatSimulation(core, 369001, 36);
    dojo.switchClass('elven_knight');
    const dojoBefore = dojo.computeStateHash();
    expect(dojo.getPendingSecondaryTriggerVisuals()).toEqual([]);
    expect(dojo.getChargeAimVisualSnapshot()).toBeNull();
    expect(dojo.getAirCastVisualSnapshot()).toBeNull();
    expect(dojo.getActiveTransformVisualSnapshot()).toBeNull();
    expect(dojo.getActiveCastVisualSnapshot().active).toBe(false);
    expect(dojo.computeStateHash()).toBe(dojoBefore);

    const kunProfile = createStarterProfile(world.gearPool, 'kunoichi');
    const dun = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      profile: kunProfile,
      seed: 369001,
      weaponRules: 36,
    });
    const dunBefore = dun.computeArenaStateHash();
    expect(dun.getPendingSecondaryTriggerVisuals()).toEqual([]);
    expect(dun.getChargeAimVisualSnapshot()).toBeNull();
    expect(dun.getAirCastVisualSnapshot()).toBeNull();
    expect(dun.getActiveTransformVisualSnapshot()).toBeNull();
    expect(dun.computeArenaStateHash()).toBe(dunBefore);

    // 2. SecondaryTriggerMarkerLayer covers all 5 visual kinds without throwing
    const secLayer = new SecondaryTriggerMarkerLayer();
    const gSec = new Graphics();
    const triggers = [
      { id: 1, skillId: 'wm_awakening2_myriad_swords', kind: 'volley' as const, anchor: 'player' as const, x: 420, y: 360, z: 0, armedTick: 10, expireTick: 110, promptKey: 'T' },
      { id: 2, skillId: 'spitfire_w', kind: 'detonate' as const, anchor: 'enemy' as const, targetUid: 1, x: 520, y: 360, z: 0, armedTick: 10, expireTick: 110, promptKey: 'W' },
      { id: 3, skillId: 'wm_heart_piercer', kind: 'fissure' as const, anchor: 'ground' as const, x: 540, y: 360, z: 0, armedTick: 10, expireTick: 110, promptKey: 'A' },
      { id: 4, skillId: 'bz_extreme_overkill', kind: 'sword_charge' as const, anchor: 'player' as const, x: 420, y: 360, z: 0, armedTick: 10, expireTick: 110, stacks: 3, maxStacks: 3, promptKey: 'E' },
      { id: 5, skillId: 'nen_master_q', kind: 'bloom' as const, anchor: 'ground' as const, x: 500, y: 360, z: 0, armedTick: 10, expireTick: 110, promptKey: 'Q' },
    ];
    // Only the three positional countdown cues use geometry. Neither
    // a sword nor the volley may be replaced with blue polygons.
    expect(drawSecondaryTriggerMarkers(gSec, triggers, 90, false)).toBe(3);
    expect(drawSecondaryTriggerMarkers(gSec, [triggers[0]!, triggers[3]!], 90, true)).toBe(0);
    secLayer.sync(triggers, 90, false);
    expect(secLayer.root.visible).toBe(true);
    secLayer.destroy();
    gSec.destroy();

    // 3. ProjectileArtLayer renders falling_barrage & floating_array sorted by Y
    const projLayer = new ProjectileArtLayer();
    projLayer.sync(
      [
        {
          id: 101,
          skillId: 'wm_meteor_fall',
          x: 520,
          y: 350,
          z: 180,
          facing: 1,
          bounds: { xMin: 480, xMax: 560, yMin: 330, yMax: 370, zMin: 0, zMax: 220 },
          shape: 'falling_barrage',
          vfxType: 'meteor_rain',
          ageTicks: 10,
          totalTicks: 60,
          barrageDrops: [
            { x: 510, y: 350, z: 160, groundY: 350, phase: 'falling' },
            { x: 540, y: 360, z: 0, groundY: 360, phase: 'impact' },
          ],
        },
        {
          id: 102,
          skillId: 'wm_awakening2_myriad_swords',
          x: 440,
          y: 380,
          z: 90,
          facing: 1,
          bounds: { xMin: 410, xMax: 470, yMin: 360, yMax: 400, zMin: 60, zMax: 120 },
          shape: 'floating_array',
          vfxType: 'sword_array',
          ageTicks: 14,
          totalTicks: 720,
          arraySatellites: [
            { angleRad: 0.4, x: 440, y: 380, z: 90, mode: 'orbit' },
            { angleRad: 1.2, x: 470, y: 372, z: 95, mode: 'volley' },
          ],
        },
      ],
      14,
      false,
    );
    expect(projLayer.activeNodeCount).toBe(2);
    expect(projLayer.root.sortableChildren).toBe(true);
    projLayer.destroy();

    // 4. ChargeAimReticleLayer: #35F2A0 + white core + dark outline, solid_danger overlap <= 0.45
    expect(CHARGE_AIM_PRIMARY_HEX).toBe(0x35f2a0);
    expect(CHARGE_AIM_CORE_HEX).toBe(0xffffff);
    expect(CHARGE_AIM_STROKE_HEX).toBe(0x0b241a);
    expect(CHARGE_AIM_SOLID_DANGER_ALPHA_CAP).toBe(0.45);

    const reticle = {
      active: true,
      aimMode: 'xy_reticle' as const,
      x: 560,
      y: 380,
      radiusX: 72,
      radiusY: 36,
      chargeRatio: 0.85,
      chargeTier: 1,
      style: 'tactical_crosshair' as const,
      maxRangePx: 320,
      lockedPoints: [{ x: 520, y: 370 }],
    };
    const solidDanger: ActiveTelegraph = {
      id: 1,
      shape: 'rect',
      style: 'solid_danger',
      icon: 'shockwave',
      x: 580,
      y: 385,
      halfW: 90,
      halfY: 45,
      progress: 0.5,
      label: '高危',
    };
    const dashedFeint: ActiveTelegraph = { ...solidDanger, id: 2, style: 'dashed_feint' };

    expect(doesChargeAimOverlapSolidDanger(reticle, [])).toBe(false);
    expect(doesChargeAimOverlapSolidDanger(reticle, [dashedFeint])).toBe(false);
    expect(doesChargeAimOverlapSolidDanger(reticle, [solidDanger])).toBe(true);
    expect(computeChargeAimOuterAlpha(reticle, [])).toBeGreaterThan(0.75);
    expect(computeChargeAimOuterAlpha(reticle, [dashedFeint])).toBeGreaterThan(0.75);
    expect(computeChargeAimOuterAlpha(reticle, [solidDanger])).toBeLessThanOrEqual(0.45);

    const aimLayer = new ChargeAimReticleLayer();
    aimLayer.sync(reticle, [solidDanger], 20, false);
    expect(aimLayer.root.visible).toBe(true);
    expect(aimLayer.lastOverlapsSolidDanger).toBe(true);
    expect(aimLayer.lastOuterAlpha).toBeLessThanOrEqual(0.45);
    const gAim = new Graphics();
    expect(drawChargeAimReticle(gAim, reticle, [solidDanger], 20, true).outerAlpha).toBeLessThanOrEqual(0.45);
    gAim.destroy();
    aimLayer.destroy();

    // 5. Kunoichi 1:1 ActorSheet flame replay in FieldArtLayer (tint 0xff6e2b, alpha 0.68)
    const dummyTex = new Texture({ source: new TextureSource({ width: 192, height: 136 }) });
    const fieldLayer = new FieldArtLayer();
    fieldLayer.setActorSheet({ frames: [dummyTex, dummyTex, dummyTex, dummyTex] });
    fieldLayer.sync(
      [
        {
          id: 501,
          kind: 'shadow_clone_finish',
          x: 500,
          y: 360,
          radius: 165,
          team: 'player',
          ageTicks: 6,
          remainingTicks: 48,
          totalTicks: 54,
          facing: 1,
          shadowReplay: { poseClip: 3, facing: 1, chargeTierIndex: 2, tintHex: 0xff6e2b },
        },
      ],
      10,
      false,
    );
    const cloneSprites = fieldLayer.root.children[0]!.children.filter((c) => c instanceof Sprite && c.visible) as Sprite[];
    expect(cloneSprites).toHaveLength(1);
    expect(cloneSprites[0]!.texture).toBe(dummyTex);
    expect(cloneSprites[0]!.tint).toBe(0xff6e2b);
    expect(cloneSprites[0]!.alpha).toBeCloseTo(0.68, 4);
    fieldLayer.destroy();
    dummyTex.destroy(true);

    // 6. Elven Knight overhead 74×7px dual green-zone bar + criticalTellActive alpha <= 0.55
    expect(ELVEN_RHYTHM_BAR_WIDTH_PX).toBe(74);
    expect(ELVEN_RHYTHM_BAR_HEIGHT_PX).toBe(7);
    expect(ELVEN_RHYTHM_DUAL_ZONES).toEqual([
      [0.15, 0.25],
      [0.56, 0.68],
    ]);
    const gEk = new Graphics();
    const clearEk = drawElvenRhythmBar(gEk, { x: 0, y: -114, cursor: 0.2, step: 3, criticalTellActive: false });
    expect(clearEk.width).toBe(74);
    expect(clearEk.height).toBe(7);
    expect(clearEk.alpha).toBeGreaterThan(0.8);
    const critEk = drawElvenRhythmBar(gEk, { x: 0, y: -114, cursor: 0.6, step: 4, criticalTellActive: true });
    expect(critEk.alpha).toBeLessThanOrEqual(0.55);
    gEk.destroy();
  });

  it('§2.6: enforces TransformBar zero double-draw with Round 4 sheets and clean procedural fallback under simplifiedEffects', async () => {
    const dummyBody = new Texture({ source: new TextureSource({ width: 192, height: 136 }) });
    const dummyWpn = new Texture({ source: new TextureSource({ width: 64, height: 32 }) });
    const loader = createPixiV34SheetLoader({
      decode: async (url) => {
        const dims = readWebpDims(path.resolve(process.cwd(), 'public', url.slice(1)));
        return new Texture({ source: new TextureSource(dims) });
      },
    });
    const bmSheet = await loader.loadRound4Sheet('bm_teana');
    expect(bmSheet?.frames).toHaveLength(12);

    const fakeArt = {
      actors: new Map([
        [
          'battle_mage',
          {
            frames: Array.from({ length: 12 }, () => dummyBody),
            palms: Array.from({ length: 12 }, () => dummyBody),
            grips: Array.from({ length: 12 }, () => [12, -52] as const),
            cuff: Array.from({ length: 12 }, () => dummyBody),
          },
        ],
      ]),
      weapons: new Map([['epic_wpn_bm_spear_85', dummyWpn]]),
      twinBlades: new Map(),
      objects: new Map(),
      brushes: new Map([['guard', dummyWpn]]),
      apparitions: new Map(),
      marks: new Map(),
      v34Sheets: loader,
      item: () => dummyWpn,
      avatarWingAt: () => undefined,
    } as unknown as WorldArt;

    const actor = new WorldActor(fakeArt);
    const poseState = {
      state: 'idle' as const,
      facing: 1 as const,
      activeSkill: null,
      skillTick: 0,
      skillRawTotalTicks: 0,
      skillEffectiveTotalTicks: 0,
      hitstopTicks: 0,
      invulnTicks: 0,
      buffs: [
        {
          id: 'form:battle_mage_r',
          name: '星曜斗将',
          remainingTicks: 1800,
          strBonus: 0,
          attackSpeedPct: 0,
          moveSpeedPct: 0,
          skillAttackPct: 0.2,
          physCritPct: 0,
          bleedingTargetBonusPct: 0,
        },
      ],
    };
    const classArt = readClassArt({
      weaponRules: 36,
      getV35ClassMechanicSnapshot: () => ({ leapRemainingTicks: 0, monkStance: 'none' as const, monkStanceTicks: 0 }),
    });

    // Normal mode with Round 4 bm_teana delivered -> ZERO double-draw (mantle & buff aura MUST be hidden!)
    actor.sync(
      poseState,
      'battle_mage',
      'epic_wpn_bm_spear_85',
      'spear',
      20,
      { x: 400, y: 360, z: 0 },
      null,
      undefined,
      0,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      { classArt, cancelFlashTick: 15 },
    );
    const diagNormal = actor.getTransformRenderDiagnostic();
    expect(diagNormal.hasFormArt).toBe(true);
    expect(diagNormal.mantleVisible).toBe(false);
    expect(diagNormal.auraVisible).toBe(false);

    // Simplified mode -> clean procedural transform state without Round 4 sheet
    loader.setSimplifiedEffects(true);
    actor.sync(
      poseState,
      'battle_mage',
      'epic_wpn_bm_spear_85',
      'spear',
      20 + CANCEL_AFTERIMAGE_DURATION_TICKS,
      { x: 400, y: 360, z: 0 },
      null,
      undefined,
      0,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      true,
      { classArt, cancelFlashTick: 15 },
    );
    const diagSimplified = actor.getTransformRenderDiagnostic();
    expect(diagSimplified.hasFormArt).toBe(false);
    expect(diagSimplified.mantleVisible).toBe(true);

    loader.dispose();
    dummyBody.destroy(true);
    dummyWpn.destroy(true);
  });

  it('§3: enforces 3-tier Awakening Cut-in parameters and full 6-priority unique avoidance table', () => {
    // Verify exact §3.1 parameter ladder
    expect(AWAKENING_TIER_SPECS[1]).toMatchObject({
      durationMs: 950,
      backdropDurationMs: 400,
      backdropPeak: 0.34,
      backdropPeakHighContrast: 0.16,
      maxWidthPct: 42,
      maxHeightPct: 52,
      zoomStart: 1.0,
      zoomEnd: 1.0,
      slideOffsetPx: 136,
      defaultMode: 'full',
      theaterBars: false,
      emblemRing: false,
    });
    expect(AWAKENING_TIER_SPECS[2]).toMatchObject({
      durationMs: 1300,
      backdropDurationMs: 650,
      backdropPeak: 0.42,
      backdropPeakHighContrast: 0.20,
      maxWidthPct: 50,
      maxHeightPct: 58,
      zoomStart: 1.06,
      zoomEnd: 1.0,
      slideOffsetPx: 156,
      defaultMode: 'full',
      theaterBars: false,
      emblemRing: true,
    });
    expect(AWAKENING_TIER_SPECS[3]).toMatchObject({
      durationMs: 2000,
      backdropDurationMs: 1200,
      backdropPeak: 0.56,
      backdropPeakHighContrast: 0.24,
      maxWidthPct: 62,
      maxHeightPct: 68,
      zoomStart: 1.10,
      zoomEnd: 1.02,
      slideOffsetPx: 180,
      defaultMode: 'theater',
      theaterBars: true,
      emblemRing: true,
    });

    const wmPack = core.classPacks.weapon_master;
    const rSkill = wmPack.skills.find((s) => s.slotKey === 'R')!;
    const tSkill = wmPack.skills.find((s) => s.slotKey === 'T')!;
    const ySkill = wmPack.skills.find((s) => s.slotKey === 'Y')!;

    const makeBanner = (tier: 1 | 2 | 3, elapsedMs = 200) => {
      const sk = tier === 1 ? rSkill : tier === 2 ? tSkill : ySkill;
      const spec = AWAKENING_TIER_SPECS[tier];
      return {
        castKey: `s:${sk.id}:10`,
        sessionId: 's',
        castTick: 10,
        elapsedMs,
        durationMs: spec.durationMs,
        backdropDurationMs: spec.backdropDurationMs,
        asset: resolveAwakeningAsset('weapon_master', sk, tier)!,
        artworkFailed: false,
        preferredSide: 'left' as const,
      };
    };

    const solidTg: ActiveTelegraph = {
      id: 1,
      shape: 'rect',
      style: 'solid_danger',
      icon: 'shockwave',
      x: 240,
      y: 360,
      halfW: 120,
      halfY: 60,
      progress: 0.5,
      label: '高危',
    };
    const leftFeint: ActiveTelegraph = { ...solidTg, id: 2, style: 'dashed_feint', x: 240 };
    const rightFeint: ActiveTelegraph = { ...solidTg, id: 3, style: 'dashed_feint', x: 1040 };
    const critTell: CriticalActorTell = {
      x: 640,
      y: 360,
      z: 0,
      hurtboxHalfW: 40,
      hurtboxHeight: 110,
      kind: 'reflect_shield',
    };

    for (const tier of [1, 2, 3] as const) {
      const b = makeBanner(tier, Math.round(AWAKENING_TIER_SPECS[tier].backdropDurationMs * 0.4));

      // P1: victoryPlaying / cinematics=false / expired -> 'off'
      expect(computeAwakeningLayout(b, [], DEFAULT_PLAY_OPTIONS, 0, [], true).mode).toBe('off');
      expect(computeAwakeningLayout(b, [], { ...DEFAULT_PLAY_OPTIONS, cinematics: false }).mode).toBe('off');
      expect(computeAwakeningLayout({ ...b, elapsedMs: b.durationMs }, [], DEFAULT_PLAY_OPTIONS).mode).toBe('off');

      // P2: simplifiedEffects / artworkFailed -> 'compact', backdrop 0, theaterBars false, zoom 1.0
      const p2 = computeAwakeningLayout(b, [], { ...DEFAULT_PLAY_OPTIONS, simplifiedEffects: true });
      expect(p2).toMatchObject({ mode: 'compact', backdropAlpha: 0, theaterBars: false, zoomScale: 1.0 });

      // P3: solid_danger OR criticalTells -> ALL 3 tiers forced compact, backdrop 0, theaterBars false, zoom 1.0
      for (const state of [
        computeAwakeningLayout(b, [solidTg], DEFAULT_PLAY_OPTIONS),
        computeAwakeningLayout(b, [], DEFAULT_PLAY_OPTIONS, 0, [critTell]),
      ]) {
        expect(state.mode).toBe('compact');
        expect(state.backdropAlpha).toBe(0);
        expect(state.theaterBars).toBe(false);
        expect(state.zoomScale).toBe(1.0);
      }

      // P4: Dual-side feint OR highContrast + single feint -> compact, backdrop 0
      expect(computeAwakeningLayout(b, [leftFeint, rightFeint], DEFAULT_PLAY_OPTIONS)).toMatchObject({
        mode: 'compact',
        backdropAlpha: 0,
        theaterBars: false,
        zoomScale: 1.0,
      });
      expect(computeAwakeningLayout(b, [leftFeint], { ...DEFAULT_PLAY_OPTIONS, highContrast: true })).toMatchObject({
        mode: 'compact',
        backdropAlpha: 0,
        theaterBars: false,
        zoomScale: 1.0,
      });

      // P5: Single-sided dashed_feint only (0 solid_danger, 0 criticalTells)
      const p5 = computeAwakeningLayout(b, [leftFeint], DEFAULT_PLAY_OPTIONS);
      expect(p5.side).toBe('right');
      expect(p5.backdropAlpha).toBeLessThanOrEqual(0.20);
      expect(p5.theaterBars).toBe(false);
      expect(p5.mode).toBe(tier === 3 ? 'compact' : 'full');

      // P6: Clear stage -> Tier 1/2 'full', Tier 3 'theater'
      const p6 = computeAwakeningLayout(b, [], DEFAULT_PLAY_OPTIONS);
      expect(p6.mode).toBe(tier === 3 ? 'theater' : 'full');
      expect(p6.theaterBars).toBe(tier === 3);
      expect(p6.emblemRing).toBe(tier >= 2);
      expect(p6.backdropAlpha).toBeCloseTo(AWAKENING_TIER_SPECS[tier].backdropPeak, 4);

      // P6 highContrast cap
      const p6HC = computeAwakeningLayout(b, [], { ...DEFAULT_PLAY_OPTIONS, highContrast: true });
      expect(p6HC.backdropAlpha).toBeCloseTo(AWAKENING_TIER_SPECS[tier].backdropPeakHighContrast, 4);

      // P6 reduceShake disables zoom & slide completely
      const p6RS = computeAwakeningLayout(makeBanner(tier, 40), [], { ...DEFAULT_PLAY_OPTIONS, reduceShake: true });
      expect(p6RS.zoomScale).toBe(1.0);
      expect(p6RS.slideOffsetPx).toBe(0);
    }

    // Controller sets exact tier durations on ingestEvents
    const ctrl = new AwakeningPresentationController('t3_check');
    const evtY: CombatEvent = { tick: 5, type: 'skill_cast', skillId: ySkill.id, awakeningTier: 3 };
    const active = ctrl.ingestEvents([evtY], 'weapon_master', wmPack.skills, DEFAULT_PLAY_OPTIONS);
    expect(active?.durationMs).toBe(2000);
    expect(active?.backdropDurationMs).toBe(1200);
  });

  it('§4: guarantees all 71 jobs stay < 30 MiB (base + optional prewarm), switch sequence < 120 URLs, lazy unload and 0 simplified loads', async () => {
    const allClassIds = Object.keys(core.classPacks) as ClassId[];
    expect(allClassIds).toHaveLength(71);

    const sim = new CombatSimulation(core, 20261227, 36);
    const resolveOptionalPrewarmUrls = (cid: ClassId): string[] => {
      const urls: string[] = [];
      const badges = resolveStatusOverlayUrl('status_badges', false);
      if (badges) urls.push(badges);
      const parry = resolveStatusOverlayUrl('parry_guard_burst', false);
      if (parry) urls.push(parry);
      if (cid !== 'weapon_master') {
        const ext = resolveActionExtUrls(cid, false);
        if (ext) urls.push(ext.body, ext.coat);
      }
      if (cid === 'summoner') {
        const fUrl = resolveFieldSheetUrl('summoner_contracts', false);
        if (fUrl) urls.push(fUrl);
      }
      for (const vId of vfxIdsForJob(cid)) {
        if (vId === 'focus_and_invocations' || vId === 'smite_and_chasers' || vId === 'class_rekka_trails') {
          const vUrl = resolveVfxSheetUrl(vId, false);
          if (vUrl) urls.push(vUrl);
        }
      }
      return urls;
    };

    let worstMiB = 0;
    let worstJob: ClassId = 'weapon_master';
    for (const cid of allClassIds) {
      sim.switchClass(cid);
      const baseUrls = listDojoLoadoutUrls(buildDojoLoadoutFromSim(sim));
      const optUrls = resolveOptionalPrewarmUrls(cid);
      const totalMiB = sumDecodedMiB([...baseUrls, ...optUrls]);
      if (totalMiB > worstMiB) {
        worstMiB = totalMiB;
        worstJob = cid;
      }
      expect(totalMiB, `${cid} base+prewarm decoded VRAM (${totalMiB.toFixed(2)} MiB) must be < 30 MiB`).toBeLessThan(30);
    }
    expect(worstMiB, `max job ${worstJob}`).toBeLessThan(30);

    // weapon_master -> berserker -> striker cumulative distinct /art/ URLs strictly < 120
    const cumulativeUrls = new Set<string>();
    for (const cid of ['weapon_master', 'berserker', 'striker'] as const) {
      sim.switchClass(cid);
      for (const u of listDojoLoadoutUrls(buildDojoLoadoutFromSim(sim))) cumulativeUrls.add(u);
      for (const u of resolveOptionalPrewarmUrls(cid)) cumulativeUrls.add(u);
    }
    expect(cumulativeUrls.size).toBeLessThan(120);

    // Lazy release + simplifiedEffects = true triggers 0 optional loads
    const decoded: string[] = [];
    const released: string[] = [];
    const loader = new V34SheetLoader({
      decode: async (url) => {
        decoded.push(url);
        return readWebpDims(path.resolve(process.cwd(), 'public', url.slice(1)));
      },
      releaseUrl: (url) => released.push(url),
      simplifiedEffects: true,
    });
    loader.preloadCombatBasics('weapon_master', vfxIdsForJob('weapon_master'), { statusIds: ['parry_guard_burst'], fieldIds: [] });
    await Promise.resolve();
    expect(decoded).toHaveLength(0);
    expect(loader.getOwnedUrls()).toHaveLength(0);

    loader.setSimplifiedEffects(false);
    await loader.loadVfxSheet('wm_draw_sword_ex');
    expect(loader.getOwnedUrls()).toContain('/' + getVfxSheetSpec('wm_draw_sword_ex')!.sheet);
    await loader.loadFieldSheet('sb_ghosts_atlas');
    expect(loader.getOwnedUrls()).toContain('/' + getFieldSheetSpec('sb_ghosts_atlas')!.sheet);
    loader.dispose();
    expect(loader.getOwnedUrls()).toHaveLength(0);
    expect(released.length).toBeGreaterThanOrEqual(2);
    expect(getActiveTexturePoolSize()).toBeGreaterThanOrEqual(0);
  }, 20000);

  it('§5: switches default CURRENT_WEAPON_RULES to 36 while preserving explicit historical rules 25/34/35', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);

    const defaultDojo = new CombatSimulation(core, 360055);
    expect(defaultDojo.weaponRules).toBe(36);

    const p = createStarterProfile(world.gearPool, 'weapon_master');
    const defaultDun = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      profile: p,
      seed: 360055,
    });
    expect(defaultDun.weaponRules).toBe(36);

    for (const histRule of [25, 34, 35] as const) {
      const a = new CombatSimulation(core, 360055, histRule);
      const b = new CombatSimulation(core, 360055, histRule);
      expect(a.weaponRules).toBe(histRule);
      a.step(createEmptyRawInput());
      b.step(createEmptyRawInput());
      expect(a.computeStateHash()).toBe(b.computeStateHash());
    }
  });
});
