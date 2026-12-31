import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  CURRENT_WEAPON_RULES,
  DungeonRunEngine,
  DEFAULT_KEYBINDINGS,
  FIXED_SHORTCUT_SCAN_ORDER,
  GamepadModifierMapper,
  MAX_SUPPORTED_WEAPON_RULES,
  UNIVERSAL_ACTIVE_SKILLS_V36,
  UNIVERSAL_SKILL_CATALOG_V36,
  allocateSkillSp,
  allocateUniversalSkillSp,
  applyCommandBindingsV36,
  buildArenaMatchDungeon,
  buildFairDuelFighterTemplate,
  commandBindingKeyV36,
  commandIssueBySkillId,
  createDefaultHotbarLayoutV36,
  createEmptyHotbarPageMap,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  getSkillBuildBudgetUsage,
  getUniversalSkillSpLevel,
  getVisibleSkillCatalog,
  instantiateGear,
  legacyCommandBindingKey,
  loadM1CampaignData,
  loadValidatedGameData,
  migrateProfileToHotbarLayoutV36,
  normalizeLockedManualSkillId,
  resetActiveSkillPreset,
  resolveCommandBindingsWithFallbacksV36,
  resolveEffectiveEmptyShortcuts,
  resolveEffectiveHotbarLayout,
  switchActiveLineageClass,
  verifyArenaReplayDeterminism,
  type ClassId,
  type GamepadButtonsSnapshot,
  type HotbarLayoutV36,
  type HotbarSlotKey,
  type PlayerCampaignProfile,
  type RawInputState,
  type SkillDefinition,
  type SkillDefinitionV36,
  type SimulationConfigData,
} from '@core/index';
import { measureEquipment } from '@core/gearReview';
import { PadActions } from '@core/padActions';
import { resetTraining } from '@core/skillTraining';
import { optionById, techniques } from '@core/skillOptions';
import { updateV27PresetChoice } from '@core/buildTransforms';
import { buildDungeonHudModel } from '../src/ui/dungeonHudModel';
import {
  DELIVERED_V36_SKILL_ICONS,
  V36_SKILL_ICON_FALLBACK_MAP,
  iconURL,
} from '../src/render/worldLooks';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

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

function makeDungeonEngine(
  data: SimulationConfigData,
  profile: PlayerCampaignProfile,
  rules: 35 | 36 = 36,
  extra?: Partial<ConstructorParameters<typeof DungeonRunEngine>[0]>,
): DungeonRunEngine {
  const eng = new DungeonRunEngine({
    coreData: data,
    m1Data,
    profile,
    dungeon: m1Data.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: 20263601,
    weaponRules: rules,
    ...extra,
  });
  const foe = eng.enemies[0]!;
  eng.enemies.splice(1);
  foe.hp = 5_000_000;
  foe.maxHp = 5_000_000;
  foe.x = eng.player.x + 70;
  foe.y = eng.player.y;
  foe.aiCooldownTicks = 99999;
  foe.def = { ...foe.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  eng.player.mp = eng.player.maxMp;
  return eng;
}

function makeDojoSim(
  data: SimulationConfigData,
  job: ClassId,
  rules: 35 | 36 = 36,
): CombatSimulation {
  const sim = new CombatSimulation(data, 20263601, rules);
  sim.switchClass(job);
  sim.aiAttackEnabled = false;
  sim.player.x = 400;
  sim.player.y = 390;
  sim.player.facing = 1;
  sim.enemy.x = 470;
  sim.enemy.y = 390;
  sim.enemy.hp = 5_000_000;
  sim.enemy.maxHp = 5_000_000;
  return sim;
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
    followActiveOptions: true,
  };
}

function makePadButtons(pressedIndices: readonly number[]): Array<{ pressed: boolean; value: number }> {
  const arr = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  for (const idx of pressedIndices) {
    arr[idx] = { pressed: true, value: 1 };
  }
  return arr;
}

function makePadSnapshot(overrides: Partial<GamepadButtonsSnapshot>): GamepadButtonsSnapshot {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    faceX: false,
    faceY: false,
    faceA: false,
    faceB: false,
    rb: false,
    lt: false,
    dpadUp: false,
    dpadDown: false,
    dpadLeft: false,
    dpadRight: false,
    start: false,
    utility: false,
    lb: false,
    ...overrides,
  };
}

describe('V36 WS-1 — Rule Gate Invariant', () => {
  it('promotes CURRENT_WEAPON_RULES=36 and MAX_SUPPORTED_WEAPON_RULES=36', () => {
    expect(CURRENT_WEAPON_RULES).toBe(36);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBe(36);
  });
});

describe('V36 WS-1 §8.1 — P0-1 / P0-2 Mandatory Dual-Engine Exit Tests (T1–T6)', () => {
  it('T1: Page A slot A empty (with legacy emptiedQuickSlots:["A"]) + Page B slot A skill fires via bit 21 on BOTH engines', () => {
    const baseA = coreData.classPacks.weapon_master.skills.find((s) => s.slotKey === 'A')!;
    const pageBSkill = makeSyntheticV36Skill(baseA, {
      id: 'wm_v36_pageb_slash',
      name: '裂空斩(V36)',
      slotKey: 'A',
      defaultHotbarPage: 1,
      defaultHotbarSlot: 'A',
      mpCostBase: 40,
      cubeCost: 1,
      cooldownSec: 8,
      command: ['Back', 'Down', 'Z'],
    });
    const extData = withExtensions('weapon_master', [pageBSkill]);
    const layout = emptyLayout();
    layout.pageB.A = pageBSkill.id;

    // Verify bit 21 encode/decode round-trip under rules=36 and masking under rules=35
    const rawFlipAndA: RawInputState = {
      ...createEmptyRawInput(),
      hotbarPageToggle: true,
      quickSlots: { A: true },
    };
    const mask36 = encodeInputMask(rawFlipAndA, 36);
    expect((mask36 & (1 << 21)) !== 0).toBe(true);
    expect(decodeInputMask(mask36, 36).hotbarPageToggle).toBe(true);
    expect(Boolean(decodeInputMask(mask36, 35).hotbarPageToggle)).toBe(false);
    expect((encodeInputMask(rawFlipAndA, 35) & (1 << 21)) === 0).toBe(true);

    // 1. CombatSimulation (Dojo)
    const sim = makeDojoSim(extData, 'weapon_master', 36);
    sim.emptyQuickSlots.add('A');
    sim.setHotbarLayout(layout);
    const simMp0 = sim.player.mp;
    const simCubes0 = sim.player.colorlessCubes;
    const simHp0 = sim.enemy.hp;

    // Pressing A on Page A (where A is null) does NOT cast
    sim.step({ ...createEmptyRawInput(), quickSlots: { A: true } });
    expect(sim.player.activeSkill).toBeNull();
    expect(sim.player.cooldowns[pageBSkill.id] ?? 0).toBe(0);
    sim.step(createEmptyRawInput());

    // Same-tick bit 21 flip + press A flips to Page B FIRST and casts pageBSkill cleanly
    const evsSim = sim.step(decodeInputMask(mask36, 36));
    expect(sim.activeHotbarPage).toBe(1);
    expect(evsSim.filter((e) => e.type === 'skill_cast' && e.skillId === pageBSkill.id)).toHaveLength(1);
    expect(sim.player.colorlessCubes).toBe(simCubes0 - 1);
    expect(sim.player.mp).toBeLessThan(simMp0);
    expect((sim.player.cooldowns[pageBSkill.id] ?? 0) > 0).toBe(true);
    for (let t = 0; t < 25; t++) sim.step(createEmptyRawInput());
    expect(sim.enemy.hp).toBeLessThan(simHp0);

    // 2. DungeonRunEngine
    const profile = makeProfile('weapon_master');
    profile.emptiedQuickSlots = ['A'];
    profile.hotbarPages = { weapon_master: { 0: layout } };
    const eng = makeDungeonEngine(extData, profile, 36);
    const engMp0 = eng.player.mp;
    const engCubes0 = profile.materials.colorlessCubes;
    const engHp0 = eng.enemies[0]!.hp;

    eng.step({ ...createEmptyRawInput(), quickSlots: { A: true } });
    expect(eng.player.activeSkill).toBeNull();
    eng.step(createEmptyRawInput());

    const evsEng = eng.step(decodeInputMask(mask36, 36));
    expect(eng.activeHotbarPage).toBe(1);
    expect(evsEng.filter((e) => e.type === 'skill_cast' && e.skillId === pageBSkill.id)).toHaveLength(1);
    expect(profile.materials.colorlessCubes).toBe(engCubes0 - 1);
    expect(eng.player.mp).toBeLessThan(engMp0);
    expect((eng.player.cooldowns[pageBSkill.id] ?? 0) > 0).toBe(true);

    // HUD reflects Page B slot A on cooldown immediately
    const hud = buildDungeonHudModel(eng, DEFAULT_KEYBINDINGS);
    expect(hud.activeHotbarPage).toBe(1);
    const hudSlotA = hud.skillRows[0].find((s) => s.slotKey === 'A')!;
    expect(hudSlotA.skill?.id).toBe(pageBSkill.id);
    expect(hudSlotA.state).toBe('cooldown');

    for (let t = 0; t < 25; t++) eng.step(createEmptyRawInput());
    expect(eng.enemies[0]!.hp).toBeLessThan(engHp0);
  });

  it('T2: Page B charge hold -> flip to Page A mid-hold -> release original physical key finishes cast with zero Page A misfire on BOTH engines', () => {
    // Launcher W (Laser Rifle charge) placed on Page B slot A; Page A slot A holds launcher_a
    const layout = emptyLayout();
    layout.pageA.A = 'launcher_a';
    layout.pageB.A = 'launcher_w';

    // 1. CombatSimulation
    const sim = makeDojoSim(coreData, 'launcher', 36);
    sim.setHotbarLayout(layout);
    sim.step({ ...createEmptyRawInput(), hotbarPageToggle: true }); // flip to Page B
    expect(sim.activeHotbarPage).toBe(1);

    const castEventsSim: string[] = [];
    // Press & hold physical A on Page B ticks 1..6
    for (let t = 0; t < 6; t++) {
      for (const ev of sim.step({ ...createEmptyRawInput(), quickSlots: { A: true } })) {
        if (ev.type === 'skill_cast' && ev.skillId) castEventsSim.push(ev.skillId);
      }
    }
    expect(sim.player.activeSkill?.id).toBe('launcher_w');
    expect(sim.getActiveCastInputSource()).toMatchObject({
      kind: 'hotbar',
      skillId: 'launcher_w',
      physicalKey: 'A',
      page: 1,
    });
    // Tick 7: flip back to Page A while STILL holding physical A
    for (const ev of sim.step({ ...createEmptyRawInput(), hotbarPageToggle: true, quickSlots: { A: true } })) {
      if (ev.type === 'skill_cast' && ev.skillId) castEventsSim.push(ev.skillId);
    }
    expect(sim.activeHotbarPage).toBe(0);
    // Continue holding A ticks 8..13
    for (let t = 0; t < 6; t++) {
      for (const ev of sim.step({ ...createEmptyRawInput(), quickSlots: { A: true } })) {
        if (ev.type === 'skill_cast' && ev.skillId) castEventsSim.push(ev.skillId);
      }
    }
    // Tick 14: release A and let cast finish
    const simHpBeforeRelease = sim.enemy.hp;
    for (let t = 0; t < 40; t++) {
      for (const ev of sim.step(createEmptyRawInput())) {
        if (ev.type === 'skill_cast' && ev.skillId) castEventsSim.push(ev.skillId);
      }
    }
    expect(castEventsSim).toContain('launcher_w');
    expect(castEventsSim).not.toContain('launcher_a');
    expect(sim.player.cooldowns['launcher_a'] ?? 0).toBe(0);
    expect(sim.enemy.hp).toBeLessThan(simHpBeforeRelease);

    // 2. DungeonRunEngine
    const profile = makeProfile('launcher');
    profile.hotbarPages = { launcher: { 0: layout } };
    const eng = makeDungeonEngine(coreData, profile, 36);
    eng.step({ ...createEmptyRawInput(), hotbarPageToggle: true });
    expect(eng.activeHotbarPage).toBe(1);

    const castEventsEng: string[] = [];
    for (let t = 0; t < 6; t++) {
      for (const ev of eng.step({ ...createEmptyRawInput(), quickSlots: { A: true } })) {
        if (ev.type === 'skill_cast' && ev.skillId) castEventsEng.push(ev.skillId);
      }
    }
    expect(eng.player.activeSkill?.id).toBe('launcher_w');
    expect(eng.getActiveCastInputSource()).toMatchObject({
      kind: 'hotbar',
      skillId: 'launcher_w',
      physicalKey: 'A',
      page: 1,
    });
    for (const ev of eng.step({ ...createEmptyRawInput(), hotbarPageToggle: true, quickSlots: { A: true } })) {
      if (ev.type === 'skill_cast' && ev.skillId) castEventsEng.push(ev.skillId);
    }
    expect(eng.activeHotbarPage).toBe(0);
    for (let t = 0; t < 6; t++) {
      for (const ev of eng.step({ ...createEmptyRawInput(), quickSlots: { A: true } })) {
        if (ev.type === 'skill_cast' && ev.skillId) castEventsEng.push(ev.skillId);
      }
    }
    const engHpBeforeRelease = eng.enemies[0]!.hp;
    for (let t = 0; t < 40; t++) {
      for (const ev of eng.step(createEmptyRawInput())) {
        if (ev.type === 'skill_cast' && ev.skillId) castEventsEng.push(ev.skillId);
      }
    }
    expect(castEventsEng).toContain('launcher_w');
    expect(castEventsEng).not.toContain('launcher_a');
    expect(eng.player.cooldowns['launcher_a'] ?? 0).toBe(0);
    expect(eng.enemies[0]!.hp).toBeLessThan(engHpBeforeRelease);
  });

  it('T3: Off-bar pure manual charge hold + manual secondary trigger hits with single resource deduction on BOTH engines', () => {
    const baseW = coreData.classPacks.asura.skills.find((s) => s.id === 'asura_w')!;
    const manualChargeSec = makeSyntheticV36Skill(baseW, {
      id: 'asura_v36_manual_sec',
      name: '修罗裂波二段',
      slotKey: 'W',
      defaultHotbarPage: 'manual_only',
      command: ['Back', 'Down', 'Forward', 'Z'],
      mpCostBase: 60,
      cubeCost: 1,
      cooldownSec: 12,
      secondaryTrigger: {
        windowTicks: 60,
        damageMult: 0.75,
        label: '修罗裂波·二段爆裂',
      },
    });
    const extData = withExtensions('asura', [manualChargeSec]);
    const allEmpty = emptyLayout(); // completely off-bar on both Page A and Page B!

    const runManualSequence = (
      stepFn: (i: RawInputState) => Array<{ type: string; skillId?: string; text?: string }>,
      holdFinalTicks: number,
    ) => {
      const evs: Array<{ type: string; skillId?: string; text?: string }> = [];
      evs.push(...stepFn({ ...createEmptyRawInput(), left: true })); // Back (facing right)
      evs.push(...stepFn(createEmptyRawInput()));
      evs.push(...stepFn({ ...createEmptyRawInput(), down: true })); // Down
      evs.push(...stepFn(createEmptyRawInput()));
      evs.push(...stepFn({ ...createEmptyRawInput(), right: true })); // Forward
      evs.push(...stepFn(createEmptyRawInput()));
      for (let t = 0; t < holdFinalTicks; t++) {
        evs.push(...stepFn({ ...createEmptyRawInput(), skillZ: true })); // Hold Z
      }
      return evs;
    };

    // 1. CombatSimulation
    const sim = makeDojoSim(extData, 'asura', 36);
    sim.setHotbarLayout(allEmpty);
    const simCubes0 = sim.player.colorlessCubes;
    const simEvs1 = runManualSequence((inp) => sim.step(inp), 12);
    expect(simEvs1.some((e) => e.type === 'skill_cast' && e.skillId === manualChargeSec.id)).toBe(true);
    expect(sim.getActiveCastInputSource()).toMatchObject({
      kind: 'command',
      skillId: manualChargeSec.id,
      page: null,
      commandFinalButton: 'Z',
    });
    // Release Z and let first cast complete + arm secondary trigger
    for (let t = 0; t < 45; t++) sim.step(createEmptyRawInput());
    expect(sim.getPendingSecondaryTriggersV36().some((t) => t.skillId === manualChargeSec.id)).toBe(true);
    const hpBeforeSecSim = sim.enemy.hp;
    const simEvs2 = runManualSequence((inp) => sim.step(inp), 1);
    expect(simEvs2.some((e) => e.type === 'skill_cast' && e.text === '修罗裂波·二段爆裂')).toBe(true);
    expect(sim.enemy.hp).toBeLessThan(hpBeforeSecSim);
    expect(sim.player.colorlessCubes).toBe(simCubes0 - 1); // strictly single cube deduction!

    // 2. DungeonRunEngine
    const profile = makeProfile('asura');
    profile.hotbarPages = { asura: { 0: allEmpty } };
    const eng = makeDungeonEngine(extData, profile, 36);
    const engCubes0 = profile.materials.colorlessCubes;
    const engEvs1 = runManualSequence((inp) => eng.step(inp), 12);
    expect(engEvs1.some((e) => e.type === 'skill_cast' && e.skillId === manualChargeSec.id)).toBe(true);
    expect(eng.getActiveCastInputSource()).toMatchObject({
      kind: 'command',
      skillId: manualChargeSec.id,
      page: null,
      commandFinalButton: 'Z',
    });
    for (let t = 0; t < 45; t++) eng.step(createEmptyRawInput());
    expect(eng.getPendingSecondaryTriggersV36().some((t) => t.skillId === manualChargeSec.id)).toBe(true);
    const hpBeforeSecEng = eng.enemies[0]!.hp;
    const engEvs2 = runManualSequence((inp) => eng.step(inp), 1);
    expect(engEvs2.some((e) => e.type === 'skill_cast' && e.text === '修罗裂波·二段爆裂')).toBe(true);
    expect(eng.enemies[0]!.hp).toBeLessThan(hpBeforeSecEng);
    expect(profile.materials.colorlessCubes).toBe(engCubes0 - 1);
  });

  it('T4: Moving summoner_g & launcher_w to Page B prevents old physical G/W from misfiring on BOTH engines', () => {
    // Summoner: move summoner_g to Page B slot Q, leave Page A slot G empty
    const sumLayout = emptyLayout();
    sumLayout.pageA.A = 'summoner_a';
    sumLayout.pageA.S = 'summoner_s';
    sumLayout.pageB.Q = 'summoner_g';

    const simSum = makeDojoSim(coreData, 'summoner', 36);
    simSum.setHotbarLayout(sumLayout);
    for (let t = 0; t < 12; t++) {
      const evs = simSum.step({ ...createEmptyRawInput(), quickSlots: { G: true } });
      expect(evs.some((e) => e.skillId === 'summoner_g')).toBe(false);
    }
    expect(simSum.professionActions.state.summonerRingHoldTicks).toBe(0);

    const profSum = makeProfile('summoner');
    profSum.hotbarPages = { summoner: { 0: sumLayout } };
    const engSum = makeDungeonEngine(coreData, profSum, 36);
    for (let t = 0; t < 12; t++) {
      const evs = engSum.step({ ...createEmptyRawInput(), quickSlots: { G: true } });
      expect(evs.some((e) => e.skillId === 'summoner_g')).toBe(false);
    }
    expect(engSum.professionActions.state.summonerRingHoldTicks).toBe(0);

    // Launcher: move launcher_w to Page B slot Q, leave Page A slot W empty
    const lauLayout = emptyLayout();
    lauLayout.pageA.A = 'launcher_a';
    lauLayout.pageB.Q = 'launcher_w';

    const simLau = makeDojoSim(coreData, 'launcher', 36);
    simLau.setHotbarLayout(lauLayout);
    for (let t = 0; t < 12; t++) {
      const evs = simLau.step({ ...createEmptyRawInput(), quickSlots: { W: true } });
      expect(evs.some((e) => e.skillId === 'launcher_w')).toBe(false);
    }
    expect(simLau.player.activeSkill).toBeNull();

    const profLau = makeProfile('launcher');
    profLau.hotbarPages = { launcher: { 0: lauLayout } };
    const engLau = makeDungeonEngine(coreData, profLau, 36);
    for (let t = 0; t < 12; t++) {
      const evs = engLau.step({ ...createEmptyRawInput(), quickSlots: { W: true } });
      expect(evs.some((e) => e.skillId === 'launcher_w')).toBe(false);
    }
    expect(engLau.player.activeSkill).toBeNull();
  });

  it('T5: TransformBar / DK chain anti-cheese + V36 Arena replay & {S,A}/{A,S} closure immune to local preference switches', () => {
    // Part 1: TransformBar 5 slots & Dark Knight 2 chain bindings over empty dual-page hotbar
    const sim = makeDojoSim(coreData, 'weapon_master', 36);
    sim.setHotbarLayout(emptyLayout());
    const skA = sim.classPack.skills.find((s) => s.slotKey === 'A')!;
    sim.setActiveTransformSlotsV36(new Set<HotbarSlotKey>(['A', 'S', 'D', 'F', 'G']), { A: skA });
    expect(sim.getBalmungEmptySummary()).toMatchObject({
      occupiedStaticA: 0,
      occupiedStaticB: 0,
      extraDynamicOccupied: 5,
      occupiedTotal: 5,
      effectiveEmptyCount: 7,
      balmungYellowPct: 35,
    });
    const evsTransform = sim.step({ ...createEmptyRawInput(), quickSlots: { A: true } });
    expect(evsTransform.filter((e) => e.type === 'skill_cast')).toHaveLength(1);
    expect(sim.getActiveCastInputSource()?.kind).toBe('transform_slot');

    sim.setActiveTransformSlotsV36(null);
    sim.setDarkKnightChainBindingsV36([
      { boundPage: 0, boundSlotKey: 'Q', skillId: skA.id },
      { boundPage: 1, boundSlotKey: 'W', skillId: skA.id },
    ]);
    expect(sim.getBalmungEmptySummary()).toMatchObject({
      extraDynamicOccupied: 2,
      occupiedTotal: 2,
      effectiveEmptyCount: 10,
      balmungYellowPct: 50,
    });

    // Part 2: V36 simultaneous dual-key {S:true, A:true} === {A:true, S:true} determinism (FIXED_SHORTCUT_SCAN_ORDER)
    const runDualKey = (order: 'SA' | 'AS') => {
      const p = makeProfile('elementalist');
      const eng = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: p,
        dungeon: buildArenaMatchDungeon(1),
        difficulty: 'expert',
        seed: 20263655,
        isArenaMatch: true,
        arenaTier: 1,
        weaponRules: 36,
        effectiveLockedManualSkills: ['el_arctic_burst'],
      });
      const qs: Record<string, boolean> = order === 'SA' ? { S: true, A: true } : { A: true, S: true };
      const casts: string[] = [];
      for (let t = 0; t < 40; t++) {
        const inp = t === 2 ? { ...createEmptyRawInput(), quickSlots: qs } : createEmptyRawInput();
        for (const ev of eng.step(inp)) {
          if (ev.type === 'skill_cast' && ev.skillId) casts.push(ev.skillId);
        }
      }
      return { hash: eng.computeArenaStateHash(), casts };
    };
    const rSA = runDualKey('SA');
    const rAS = runDualKey('AS');
    expect(rSA.casts).toEqual(rAS.casts);
    expect(rSA.hash).toBe(rAS.hash);

    // Part 3: Full un-tampered Arena V36 replay verification after switching local lockedManualSkills preference!
    const arenaProfile = makeProfile('elementalist');
    arenaProfile.equipped.weapon!.enchantCardId = 'card_ferman_grandine';
    const arenaLayout = createDefaultHotbarLayoutV36(
      coreData.classPacks.elementalist.skills,
      [],
    );
    arenaLayout.pageB.A = 'el_flame_strike';
    arenaProfile.hotbarPages = { elementalist: { 0: arenaLayout } };
    const liveEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: arenaProfile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 20263699,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 36,
      effectiveLockedManualSkills: ['el_lantern_firebomb'],
      initialHotbarPage: 0,
    });
    // Drive genuine un-tampered combat with bit 21 toggle + dual-key {S, A} + manual lock to natural victory!
    for (let t = 0; t < 2800 && liveEng.status === 'playing'; t++) {
      const inp = createEmptyRawInput();
      const foe = liveEng.enemies[0]!;
      const actor = liveEng.player;
      if (t === 0) {
        inp.hotbarPageToggle = true; // flip to Page B
      } else if (t === 1) {
        inp.quickSlots = { S: true, A: true }; // simultaneous dual-key on Page B
      } else if (t === 4) {
        inp.hotbarPageToggle = true; // flip back to Page A
      } else {
        inp.left = actor.x > foe.x + 60;
        inp.right = actor.x < foe.x - 60;
        inp.up = actor.y > foe.y + 12;
        inp.down = actor.y < foe.y - 12;
        if (t % 5 === 0) {
          inp.quickSlots[['A', 'S', 'D', 'R', 'E', 'H', 'T'][Math.floor(t / 5) % 7]!] = true;
        }
        inp.attack = t % 5 === 1;
      }
      liveEng.step(inp);
    }
    expect(liveEng.status).toBe('cleared');
    const replay = liveEng.arenaLastReplay!;
    expect(replay).not.toBeNull();
    expect(replay.weaponRules).toBe(36);
    expect(replay.effectiveLockedManualSkills).toEqual(['el_lantern_firebomb']);
    expect(replay.initialHotbarPage).toBe(0);
    expect(replay.hotbarLayoutSnapshot?.pageB.A).toBe('el_flame_strike');

    // Attempt to tamper with profile after match (simulating local account preference change)
    arenaProfile.hotbarPages = { elementalist: { 0: emptyLayout() } };
    const verified = verifyArenaReplayDeterminism(coreData, replay, m1Data);
    expect(verified.status).toBe('matched');
    expect(verified.matchesLiveMatch).toBe(true);
    expect(verified.bitExactMatch).toBe(true);
    expect(verified.crossHzMatch).toBe(true);
  });

  it('T6: Gamepad RT+LB releasing RT first while holding LB never misfires page toggle (LbPressOwnership latch)', () => {
    const padActions = new PadActions();
    const mapper = new GamepadModifierMapper();
    const dev = 'pad-0-xbox';

    // Prime connected gamepad device baseline (anti-hotplug misfire)
    padActions.poll(dev, makePadButtons([]), false, 36);
    mapper.mapToRawInput(makePadSnapshot({}), 36);

    // Frame 0: RT(btn7) + LB(btn4) -> triggers reset once, 0 page toggle
    const p0 = padActions.poll(dev, makePadButtons([7, 4]), false, 36);
    const m0 = mapper.mapToRawInput(makePadSnapshot({ utility: true, lb: true }), 36);
    expect(p0.reset).toBe(true);
    expect(p0.hotbarPageToggle).toBe(false);
    expect(m0.hotbarPageToggle).toBe(false);
    expect(padActions.getLbPressOwnership()).toBe('reset_chord');

    // Frames 1..10: release RT while STILL holding LB -> strictly 0 page toggle & 0 reset!
    for (let f = 1; f <= 10; f++) {
      const pf = padActions.poll(dev, makePadButtons([4]), false, 36);
      const mf = mapper.mapToRawInput(makePadSnapshot({ utility: false, lb: true }), 36);
      expect(pf.reset).toBe(false);
      expect(pf.hotbarPageToggle).toBe(false);
      expect(mf.hotbarPageToggle).toBe(false);
    }

    // Frame 11: release LB -> returns to none, 0 page toggle
    const p11 = padActions.poll(dev, makePadButtons([]), false, 36);
    const m11 = mapper.mapToRawInput(makePadSnapshot({ utility: false, lb: false }), 36);
    expect(p11.hotbarPageToggle).toBe(false);
    expect(m11.hotbarPageToggle).toBe(false);
    expect(padActions.getLbPressOwnership()).toBe('none');

    // Frame 12: press standalone LB -> triggers 1 page toggle, 0 reset!
    const p12 = padActions.poll(dev, makePadButtons([4]), false, 36);
    const m12 = mapper.mapToRawInput(makePadSnapshot({ utility: false, lb: true }), 36);
    expect(p12.reset).toBe(false);
    expect(p12.hotbarPageToggle).toBe(true);
    expect(m12.hotbarPageToggle).toBe(true);
    expect(padActions.getLbPressOwnership()).toBe('hotbar_toggle');

    // Verify rules <= 35 preserves legacy standalone LB -> reset behavior
    const legacyPad = new PadActions();
    legacyPad.poll(dev, makePadButtons([]), false, 35);
    const leg = legacyPad.poll(dev, makePadButtons([4]), false, 35);
    expect(leg.reset).toBe(true);
    expect(leg.hotbarPageToggle).toBe(false);
  });
});

describe('V36 WS-1 §8.2 — Immutable Roster, Migration, P1-1 Priority, ADR-6 Truth Table & Zero-404 Icons', () => {
  it('Group 1 (P1-2): 35->36->35 zero pollution, localDuel launcher lock, WM Lv.8 nv_triple_slash projection, gearReview Page B trial', () => {
    const rawWmSkillsRef = coreData.classPacks.weapon_master.skills;
    const rawWmFirstRef = rawWmSkillsRef[0];
    const extraWm = makeSyntheticV36Skill(rawWmSkillsRef[2]!, {
      id: 'wm_v36_temp_probe',
      name: '幻影测试',
      slotKey: 'A',
    });
    const extData = withExtensions('weapon_master', [extraWm]);

    const r35a = getVisibleSkillCatalog('weapon_master', 35, { coreData: extData });
    const r36 = getVisibleSkillCatalog('weapon_master', 36, { coreData: extData });
    const r35b = getVisibleSkillCatalog('weapon_master', 35, { coreData: extData });
    expect(r35a).toHaveLength(14);
    expect(r36).toHaveLength(15);
    expect(r35b).toHaveLength(14);
    expect(coreData.classPacks.weapon_master.skills).toBe(rawWmSkillsRef);
    expect(coreData.classPacks.weapon_master.skills[0]).toBe(rawWmFirstRef);
    expect(coreData.classPacks.weapon_master.skills).toHaveLength(14);

    // localDuel locks rules=35 projection even when v36SkillExtensions has launcher_bbq
    const bbqExt = makeSyntheticV36Skill(coreData.classPacks.launcher.skills[1]!, {
      id: 'launcher_bbq',
      name: '膝顶追射',
      slotKey: 'Z',
      isGrab: true,
    });
    const duelData = withExtensions('launcher', [bbqExt]);
    const launcherDuelTpl = buildFairDuelFighterTemplate(duelData, 'launcher', 35);
    expect(launcherDuelTpl.skills.GRAB.skillId).toBe('launcher_z');

    // Weapon Master Lv.8 borrowed nv_triple_slash smooth projection -> Lv.15 seamless upgrade
    const wm8 = makeProfile('weapon_master', 8);
    const eng8 = makeDungeonEngine(coreData, wm8, 36);
    const slots8 = eng8.getActiveHotbarSlotsV36();
    expect(slots8.slotSkills.D?.id).toBe('nv_triple_slash');

    const wm15 = makeProfile('weapon_master', 15);
    const eng15 = makeDungeonEngine(coreData, wm15, 36);
    const slots15 = eng15.getActiveHotbarSlotsV36();
    expect(slots15.slotSkills.D?.id).toBe('wm_triple_slash');

    // gearReview.ts passes Page B layout & initialHotbarPage and resolves real cast + ADR-6 Balmung summary
    const pGear = makeProfile('weapon_master');
    const balmungTpl = m1Data.gearPool.find((g) => g.id === 'm3_epic_balmung_85')!;
    const balmungInst = instantiateGear(balmungTpl, 'test_balmung_v36_trial');
    pGear.inventory.push(balmungInst);
    const pageBLayout = emptyLayout();
    pageBLayout.pageB.A = 'wm_sst';
    const trial = measureEquipment(
      coreData,
      m1Data,
      pGear,
      balmungInst,
      'A',
      4,
      undefined,
      36,
      0,
      { hotbarLayout: pageBLayout, initialHotbarPage: 1 },
    );
    expect(trial).not.toBeNull();
    expect(trial!.candidate.cast).toBe(true);
    expect(trial!.candidate.name).toBe('里剑式');
    expect(trial!.candidate.balmungEmptySummary).toMatchObject({
      occupiedStaticA: 0,
      occupiedStaticB: 1,
      effectiveEmptyCount: 11,
      balmungYellowPct: 55,
    });
  });

  it('Group 2 (P0-4): Steal migration idempotency, followActiveOptions, universalSpLevelsByJob isolation, rules=35 room snapshot read-only', () => {
    // 1. Steal migration with 0 empty slots -> Page A D/F restored to native core14, steal enters Page B first empty slot ('A')
    const pStealFull = makeProfile('weapon_master');
    pStealFull.learnedStealSkillsByJob = { weapon_master: ['steal_slayer_bremen'] };
    updateV27PresetChoice(pStealFull, { equippedSteal: { slot: 'D', stealId: 'steal_slayer_bremen' } });
    const mig1 = migrateProfileToHotbarLayoutV36(pStealFull, { coreData, m1Data });
    expect(mig1.pageA.D).toBe('wm_triple_slash');
    expect(mig1.pageA.F).toBe('wm_charge_crash');
    expect(mig1.pageB.A).toBe('steal_slayer_bremen');
    // Idempotency on 2nd migration
    pStealFull.hotbarPages = { weapon_master: { 0: mig1 } };
    const mig2 = migrateProfileToHotbarLayoutV36(pStealFull, { coreData, m1Data });
    expect(mig2).toEqual(mig1);

    // 2. Steal migration with existing empty slots (Balmung protection) -> steal goes off-bar (manual_only), Page B stays empty!
    const pStealBalmung = makeProfile('weapon_master');
    pStealBalmung.emptiedQuickSlots = ['Q', 'W'];
    pStealBalmung.learnedStealSkillsByJob = { weapon_master: ['steal_slayer_bremen'] };
    updateV27PresetChoice(pStealBalmung, { equippedSteal: { slot: 'D', stealId: 'steal_slayer_bremen' } });
    const migBal = migrateProfileToHotbarLayoutV36(pStealBalmung, { coreData, m1Data });
    expect(migBal.pageA.D).toBe('wm_triple_slash');
    expect(Object.values(migBal.pageB).every((v) => v === null)).toBe(true);

    // 3. followActiveOptions: follows active technique option variant & clears explicit deactivated option ID
    const opt = techniques[0]!;
    const optJob = opt.job as ClassId;
    expect(optionById.has(opt.id)).toBe(true);
    const pOpt = makeProfile(optJob);
    pOpt.selectedTechniques = [opt.id];
    const basePack = coreData.classPacks[optJob].skills;
    const availWithOpt = basePack.map((s) => (s.slotKey === opt.slot ? opt.skill : s));
    const resFollow = resolveEffectiveHotbarLayout({
      profile: pOpt,
      rules: 36,
      availableSkills: availWithOpt,
      allCatalogSkills: basePack,
    });
    expect(resFollow.pageA[opt.slot as HotbarSlotKey]).toBe(opt.id);

    // Explicit deactivated technique ID clears to null (never counts as occupied)
    const explicitOptLayout = emptyLayout();
    explicitOptLayout.pageA[opt.slot as HotbarSlotKey] = opt.id;
    const resOff = resolveEffectiveHotbarLayout({
      profile: pOpt,
      rules: 36,
      availableSkills: basePack, // technique turned off!
      allCatalogSkills: basePack,
      layoutOverride: explicitOptLayout,
    });
    expect(resOff.pageA[opt.slot as HotbarSlotKey]).toBeNull();

    // 4. universalSpLevelsByJob isolation across jobs + resetTraining/resetActiveSkillPreset
    const pUniv = makeProfile('weapon_master');
    expect(allocateUniversalSkillSp(pUniv, 'univ_indomitable_spirit', 3, 36).ok).toBe(true);
    expect(getUniversalSkillSpLevel(pUniv, 'univ_indomitable_spirit', 'weapon_master', 0)).toBe(3);
    switchActiveLineageClass(pUniv, 'berserker', m1Data.gearPool);
    expect(allocateUniversalSkillSp(pUniv, 'univ_indomitable_spirit', 5, 36).ok).toBe(true);
    expect(getUniversalSkillSpLevel(pUniv, 'univ_indomitable_spirit', 'berserker', 0)).toBe(5);
    // Switch back to weapon_master and reset preset + training -> berserker universal SP 100% intact!
    switchActiveLineageClass(pUniv, 'weapon_master', m1Data.gearPool);
    resetActiveSkillPreset(pUniv, 36);
    resetTraining('weapon_master', pUniv.skillPresets![0]!, 36, pUniv.universalSpLevelsByJob?.weapon_master?.[0]);
    expect(getUniversalSkillSpLevel(pUniv, 'univ_indomitable_spirit', 'weapon_master', 0)).toBe(0);
    expect(getUniversalSkillSpLevel(pUniv, 'univ_indomitable_spirit', 'berserker', 0)).toBe(5);

    // 5. Loading a rules=35 room snapshot performs 0 refund and 0 hotbarPages mutation
    const p35 = makeProfile('weapon_master');
    const eng35 = makeDungeonEngine(coreData, p35, 35);
    const snap35 = eng35.buildRoomSnapshot();
    expect(snap35.weaponRules).toBe(35);
    expect(snap35.activeHotbarPage).toBeUndefined();
    const eng35Resumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: p35,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: snap35.seed,
      resumeSnapshot: snap35,
    });
    expect(eng35Resumed.weaponRules).toBe(35);
    expect(p35.hotbarPages).toBeUndefined();
  });

  it('Group 3 (P1-1): 70+ jobs G-slot ↑↑+Space beats leap, ↓↑+Space triggers univ_leap, universal_leap lock alias, airborne ↓↑+Z priority (both facings), dual-key migration', () => {
    // 1. Every class whose class skill uses ['Up', 'Up', 'Space'] (70 of 71 jobs) casts that class skill (NEVER leap) under rules=36!
    const allClassIds = Object.keys(coreData.classPacks) as ClassId[];
    let checkedUpUpSpaceJobs = 0;
    for (const cid of allClassIds) {
      const sim = makeDojoSim(coreData, cid, 36);
      const upUpSpaceSkill = sim.classPack.skills.find((s) => s.command.join('/') === 'Up/Up/Space');
      if (!upUpSpaceSkill) continue;
      checkedUpUpSpaceJobs += 1;
      sim.step({ ...createEmptyRawInput(), up: true });
      sim.step(createEmptyRawInput());
      sim.step({ ...createEmptyRawInput(), up: true });
      sim.step(createEmptyRawInput());
      const pressEvs = sim.step({ ...createEmptyRawInput(), space: true });
      const evs = pressEvs.some((e) => e.type === 'skill_cast')
        ? pressEvs
        : [...pressEvs, ...sim.step(createEmptyRawInput())];
      const cast = evs.find((e) => e.type === 'skill_cast');
      expect(cast?.skillId, `${cid} ↑↑+Space must cast ${upUpSpaceSkill.id}, not leap`).toBe(upUpSpaceSkill.id);
    }
    expect(checkedUpUpSpaceJobs).toBe(70);

    // 2. ↓↑+Space triggers univ_leap cleanly, and locking legacy 'universal_leap' blocks univ_leap
    const simLeap = makeDojoSim(coreData, 'weapon_master', 36);
    simLeap.step({ ...createEmptyRawInput(), down: true });
    simLeap.step(createEmptyRawInput());
    simLeap.step({ ...createEmptyRawInput(), up: true });
    simLeap.step(createEmptyRawInput());
    const leapEvs = simLeap.step({ ...createEmptyRawInput(), space: true });
    expect(leapEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'univ_leap')).toBe(true);

    const simLeapLocked = makeDojoSim(coreData, 'weapon_master', 36);
    expect(normalizeLockedManualSkillId('universal_leap')).toBe('univ_leap');
    simLeapLocked.setLockedManualSkills(['universal_leap']);
    simLeapLocked.step({ ...createEmptyRawInput(), down: true });
    simLeapLocked.step(createEmptyRawInput());
    simLeapLocked.step({ ...createEmptyRawInput(), up: true });
    simLeapLocked.step(createEmptyRawInput());
    const blockedEvs = simLeapLocked.step({ ...createEmptyRawInput(), space: true });
    expect(blockedEvs.some((e) => e.type === 'skill_cast' && (e.skillId === 'univ_leap' || e.skillId === 'universal_leap'))).toBe(false);

    // 3. Airborne ↓↑+Z matches legal air_only/both manual skill BEFORE falling back to air_z on BOTH facings (+1 and -1)!
    const baseAir = coreData.classPacks.grappler.skills.find((s) => s.slotKey === 'A')!;
    const airClutch = makeSyntheticV36Skill(baseAir, {
      id: 'grappler_air_clutch',
      name: '空旋锤',
      slotKey: 'A',
      command: ['Down', 'Up', 'Z'],
      isAerial: true,
      airCast: { mode: 'air_only', minZ: 10 },
    });
    const airData = withExtensions('grappler', [airClutch]);
    for (const facing of [1, -1] as const) {
      const simAir = makeDojoSim(airData, 'grappler', 36);
      simAir.player.facing = facing;
      // Jump into the air and climb above minZ=10
      simAir.step({ ...createEmptyRawInput(), jump: true });
      simAir.step(createEmptyRawInput());
      simAir.step(createEmptyRawInput());
      expect(simAir.player.state).toBe('jump');
      expect(simAir.player.z).toBeGreaterThan(10);
      // Input ↓↑+Z mid-air
      simAir.step({ ...createEmptyRawInput(), down: true });
      simAir.step(createEmptyRawInput());
      simAir.step({ ...createEmptyRawInput(), up: true });
      simAir.step(createEmptyRawInput());
      const airEvs = simAir.step({ ...createEmptyRawInput(), skillZ: true });
      expect(airEvs.some((e) => e.type === 'skill_cast' && e.skillId === 'grappler_air_clutch')).toBe(true);
    }

    // 4. Custom command migration keeps legacy job:slotKey untouched and resolves new-skill conflicts with fallback
    const legacyKey = legacyCommandBindingKey('weapon_master', 'A');
    const v36Key = commandBindingKeyV36('weapon_master', 'wm_v36_conflict');
    const conflictSkill = makeSyntheticV36Skill(coreData.classPacks.weapon_master.skills[2]!, {
      id: 'wm_v36_conflict',
      name: '冲突新招',
      slotKey: 'A',
      command: ['Back', 'Forward', 'Z'],
    });
    const bindings: Record<string, ('Forward' | 'Back' | 'Up' | 'Down' | 'Z' | 'Space' | 'X' | 'C')[]> = {
      [legacyKey]: ['Back', 'Forward', 'Z'],
    };
    const pool = [...coreData.classPacks.weapon_master.skills, conflictSkill];
    const resolved = resolveCommandBindingsWithFallbacksV36(pool, 'weapon_master', bindings, 36);
    expect(bindings[legacyKey]).toEqual(['Back', 'Forward', 'Z']); // legacy key never deleted!
    expect(bindings[v36Key]).toBeUndefined();
    const aResolved = resolved.skills.find((s) => s.slotKey === 'A' && s.id !== 'wm_v36_conflict')!;
    const newResolved = resolved.skills.find((s) => s.id === 'wm_v36_conflict')!;
    expect(aResolved.command).toEqual(['Back', 'Forward', 'Z']); // player custom command preserved!
    expect(newResolved.command.join('/')).not.toBe(aResolved.command.join('/')); // reassigned conflict-free!
    expect(commandIssueBySkillId(resolved.skills, newResolved.id, newResolved.command)).toBe('');
    // Verify applyCommandBindingsV36 matches
    expect(applyCommandBindingsV36(pool, 'weapon_master', bindings, 36).find((s) => s.id === 'wm_v36_conflict')!.command)
      .toEqual(newResolved.command);
  });

  it('Group 4 (ADR-6 & Zero-404 Icons): All 6 Balmung truth-table rows match across pure fn / HUD / engines, and all 104 V36 icon IDs resolve to existing files', () => {
    const validIds = new Set(
      coreData.classPacks.weapon_master.skills
        .filter((s) => (FIXED_SHORTCUT_SCAN_ORDER as readonly string[]).includes(s.slotKey))
        .map((s) => s.id),
    );
    const idList = Array.from(validIds);
    const makeProfileWithLayout = (layout: HotbarLayoutV36) => {
      const p = makeProfile('weapon_master');
      p.hotbarPages = { weapon_master: { 0: layout } };
      return p;
    };

    // Row 1: Legacy 12 full on Page A, 0 on Page B -> 0 empty, 0%
    const row1Layout = createDefaultHotbarLayoutV36(coreData.classPacks.weapon_master.skills, []);
    const r1 = resolveEffectiveEmptyShortcuts({
      profile: makeProfileWithLayout(row1Layout),
      rules: 36,
      validAssignableSkillIds: validIds,
    });
    expect(r1).toMatchObject({ occupiedStaticA: 12, occupiedStaticB: 0, extraDynamicOccupied: 0, occupiedTotal: 12, effectiveEmptyCount: 0, balmungYellowPct: 0 });

    // Row 2: Both pages completely empty -> 12 empty, +60%
    const r2 = resolveEffectiveEmptyShortcuts({
      profile: makeProfileWithLayout(emptyLayout()),
      rules: 36,
      validAssignableSkillIds: validIds,
    });
    expect(r2).toMatchObject({ occupiedStaticA: 0, occupiedStaticB: 0, extraDynamicOccupied: 0, occupiedTotal: 0, effectiveEmptyCount: 12, balmungYellowPct: 60 });

    // Row 3: Both pages empty + TransformBar 5 active slots -> 7 empty, +35%
    const r3 = resolveEffectiveEmptyShortcuts({
      profile: makeProfileWithLayout(emptyLayout()),
      rules: 36,
      validAssignableSkillIds: validIds,
      activeTransformOccupiedSlots: new Set<HotbarSlotKey>(['A', 'S', 'D', 'F', 'G']),
      activeHotbarPage: 0,
    });
    expect(r3).toMatchObject({ occupiedStaticA: 0, occupiedStaticB: 0, extraDynamicOccupied: 5, occupiedTotal: 5, effectiveEmptyCount: 7, balmungYellowPct: 35 });

    // Row 4: Both pages empty + Dark Knight 2 chain bindings -> 10 empty, +50%
    const r4 = resolveEffectiveEmptyShortcuts({
      profile: makeProfileWithLayout(emptyLayout()),
      rules: 36,
      validAssignableSkillIds: validIds,
      activeDarkKnightChainBindings: [
        { boundPage: 0, boundSlotKey: 'A' },
        { boundPage: 1, boundSlotKey: 'S' },
      ],
    });
    expect(r4).toMatchObject({ occupiedStaticA: 0, occupiedStaticB: 0, extraDynamicOccupied: 2, occupiedTotal: 2, effectiveEmptyCount: 10, balmungYellowPct: 50 });

    // Row 5: Page A has 3 ghost/invalid refs + 2 valid -> 10 empty, +50%
    const row5Layout = emptyLayout();
    row5Layout.pageA.A = idList[0]!;
    row5Layout.pageA.S = idList[1]!;
    row5Layout.pageA.D = 'ghost_unlearned_skill_1';
    row5Layout.pageA.F = 'ghost_unlearned_skill_2';
    row5Layout.pageA.G = 'ghost_unlearned_skill_3';
    const r5 = resolveEffectiveEmptyShortcuts({
      profile: makeProfileWithLayout(row5Layout),
      rules: 36,
      validAssignableSkillIds: validIds,
    });
    expect(r5).toMatchObject({ occupiedStaticA: 2, occupiedStaticB: 0, extraDynamicOccupied: 0, occupiedTotal: 2, effectiveEmptyCount: 10, balmungYellowPct: 50 });

    // Row 6: Cross-page anti-cheese (empty Page A, 12 skills on Page B) -> 0 empty, 0%!
    const row6Layout = emptyLayout();
    FIXED_SHORTCUT_SCAN_ORDER.forEach((slotKey, idx) => {
      row6Layout.pageB[slotKey] = idList[idx] ?? null;
    });
    const pRow6 = makeProfileWithLayout(row6Layout);
    const r6 = resolveEffectiveEmptyShortcuts({
      profile: pRow6,
      rules: 36,
      validAssignableSkillIds: validIds,
    });
    expect(r6).toMatchObject({ occupiedStaticA: 0, occupiedStaticB: 12, extraDynamicOccupied: 0, occupiedTotal: 12, effectiveEmptyCount: 0, balmungYellowPct: 0 });

    // Cross-verify HUD & DungeonRunEngine damage consistency for Row 6 (0% yellow) vs Row 2 (+60% yellow)
    const balmungTpl = m1Data.gearPool.find((g) => g.id === 'm3_epic_balmung_85')!;
    const runBalmungDamage = (layout: HotbarLayoutV36) => {
      const p = makeProfileWithLayout(layout);
      p.equipped.weapon = instantiateGear(balmungTpl, 'balmung_probe');
      if (p.extendedEquipped) p.extendedEquipped.weapon = p.equipped.weapon;
      const eng = makeDungeonEngine(coreData, p, 36);
      const hud = buildDungeonHudModel(eng, DEFAULT_KEYBINDINGS);
      const hp0 = eng.enemies[0]!.hp;
      eng.step({ ...createEmptyRawInput(), attack: true });
      for (let t = 0; t < 20; t++) eng.step(createEmptyRawInput());
      return { dmg: hp0 - eng.enemies[0]!.hp, hudSummary: hud.balmungEmptySummary };
    };
    const dmgEmpty12 = runBalmungDamage(emptyLayout());
    const dmgCheeseB12 = runBalmungDamage(row6Layout);
    expect(dmgEmpty12.hudSummary.balmungYellowPct).toBe(60);
    expect(dmgCheeseB12.hudSummary.balmungYellowPct).toBe(0);
    expect(dmgEmpty12.dmg).toBeGreaterThan(dmgCheeseB12.dmg * 1.45);

    // Zero-404 verification across all 104 V36 skill icon IDs (93 new active + 9 universal + 2 T3 APPEND)
    const all104Ids = Object.keys(V36_SKILL_ICON_FALLBACK_MAP);
    expect(all104Ids.length).toBe(104);
    for (const u of UNIVERSAL_SKILL_CATALOG_V36) {
      expect(all104Ids).toContain(u.skillId);
    }
    expect(DELIVERED_V36_SKILL_ICONS.size).toBeGreaterThan(0);
    const iconsDir = join(process.cwd(), 'public', 'art', 'world', 'icons');
    for (const id of all104Ids) {
      for (const simplified of [false, true]) {
        const url = iconURL(id, simplified);
        expect(url, `iconURL(${id}, ${simplified}) must point to /art/world/icons/*.webp`).toMatch(
          /^\/art\/world\/icons\/[a-zA-Z0-9_-]+\.webp$/,
        );
        const filename = url.split('/').pop()!;
        expect(existsSync(join(iconsDir, filename)), `missing icon asset on disk for ${id}: ${filename}`).toBe(true);
      }
    }
    // Also verify all 3 UNIVERSAL_ACTIVE_SKILLS_V36 have valid icon URLs
    for (const uAct of UNIVERSAL_ACTIVE_SKILLS_V36) {
      expect(iconURL(uAct.id)).toMatch(/^\/art\/world\/icons\/.+\.webp$/);
    }
  });
});

describe('V36 WS-1 — Verifier Defect Regression Coverage (F1–F5)', () => {
  it('F1 (P1-1): Airborne input never falls through to ground class/universal commands (↑↑+Space / ↓↑+Space)', () => {
    const sim = makeDojoSim(coreData, 'elementalist', 36);
    // Jump and climb into air
    sim.step({ ...createEmptyRawInput(), jump: true });
    sim.step(createEmptyRawInput());
    sim.step(createEmptyRawInput());
    expect(sim.player.state).toBe('jump');
    expect(sim.player.z).toBeGreaterThan(10);

    // Input ground G-slot ↑↑+Space mid-air -> must NOT cast el_elemental_burn or leap
    sim.step({ ...createEmptyRawInput(), up: true });
    sim.step(createEmptyRawInput());
    sim.step({ ...createEmptyRawInput(), up: true });
    sim.step(createEmptyRawInput());
    const evsG = sim.step({ ...createEmptyRawInput(), space: true });
    expect(evsG.some((e) => e.type === 'skill_cast')).toBe(false);
    expect(sim.player.activeSkill).toBeNull();

    // Jump again if landed, then input ↓↑+Space (univ_leap) mid-air -> must NOT cast leap
    while (sim.player.state === 'jump') sim.step(createEmptyRawInput());
    sim.step({ ...createEmptyRawInput(), jump: true });
    sim.step(createEmptyRawInput());
    sim.step(createEmptyRawInput());
    expect(sim.player.state).toBe('jump');
    sim.step({ ...createEmptyRawInput(), down: true });
    sim.step(createEmptyRawInput());
    sim.step({ ...createEmptyRawInput(), up: true });
    sim.step(createEmptyRawInput());
    const evsLeap = sim.step({ ...createEmptyRawInput(), space: true });
    expect(evsLeap.some((e) => e.type === 'skill_cast')).toBe(false);
    expect(sim.player.leapBuffTicks ?? 0).toBe(0);
  });

  it('F2 (ADR-6): Active signature technique options and WM Lv.8 borrowed nv_triple_slash count as occupied (0 Balmung cheese) on BOTH engines & HUD', () => {
    const opt = techniques[0]!;
    const optJob = opt.job as ClassId;
    const p = makeProfile(optJob);
    p.selectedTechniques = [opt.id];
    const baseLayout = createDefaultHotbarLayoutV36(coreData.classPacks[optJob].skills, [], {
      followActiveOptions: true,
    });
    p.hotbarPages = { [optJob]: { 0: baseLayout } };

    // DungeonRunEngine + HUD
    const eng = makeDungeonEngine(coreData, p, 36);
    const engSum = eng.getBalmungEmptySummary();
    const hudSum = buildDungeonHudModel(eng, DEFAULT_KEYBINDINGS).balmungEmptySummary;
    expect(engSum).toMatchObject({ occupiedStaticA: 12, effectiveEmptyCount: 0, balmungYellowPct: 0 });
    expect(hudSum).toEqual(engSum);

    // CombatSimulation (Dojo)
    const sim = makeDojoSim(coreData, optJob, 36);
    sim.trainWith(p, m1Data);
    sim.setHotbarLayout(baseLayout);
    expect(sim.getBalmungEmptySummary()).toMatchObject({
      occupiedStaticA: 12,
      effectiveEmptyCount: 0,
      balmungYellowPct: 0,
    });

    // Weapon Master Lv.8 borrowed nv_triple_slash on Page A D counts as occupied (not empty!)
    const wm8 = makeProfile('weapon_master', 8);
    const wm8Layout = emptyLayout();
    wm8Layout.pageA.D = 'wm_triple_slash'; // locked at Lv.8 -> projected to nv_triple_slash
    wm8.hotbarPages = { weapon_master: { 0: wm8Layout } };
    const eng8 = makeDungeonEngine(coreData, wm8, 36);
    expect(eng8.getActiveHotbarSlotsV36().slotSkills.D?.id).toBe('nv_triple_slash');
    expect(eng8.getBalmungEmptySummary()).toMatchObject({
      occupiedStaticA: 1,
      effectiveEmptyCount: 11,
      balmungYellowPct: 55,
    });
  });

  it('F3 (P0-1): Spitfire aerial grenade toss respects V36 Page B remapping & abolished emptiedQuickSlots on BOTH engines', () => {
    // Layout 1: Page A slot A empty (with legacy emptiedQuickSlots:['A']), Page B slot Q has spitfire_a
    const layoutQ = emptyLayout();
    layoutQ.pageB.Q = 'spitfire_a';

    // 1. CombatSimulation
    const sim = makeDojoSim(coreData, 'spitfire', 36);
    sim.emptyQuickSlots.add('A');
    sim.setHotbarLayout(layoutQ);
    sim.step({ ...createEmptyRawInput(), jump: true });
    sim.step(createEmptyRawInput());
    expect(sim.player.z).toBeGreaterThan(0);
    // Pressing old physical A on Page A must NOT throw grenade
    sim.step({ ...createEmptyRawInput(), quickSlots: { A: true } });
    expect(sim.professionActions.state.spitfireAirUsedA).toBe(false);
    expect(sim.player.cooldowns['spitfire_a'] ?? 0).toBe(0);
    // Flip to Page B and press physical Q -> throws aerial grenade cleanly!
    sim.step({ ...createEmptyRawInput(), hotbarPageToggle: true, quickSlots: { Q: true } });
    expect(sim.activeHotbarPage).toBe(1);
    expect(sim.professionActions.state.spitfireAirUsedA).toBe(true);
    expect((sim.player.cooldowns['spitfire_a'] ?? 0) > 0).toBe(true);

    // 2. DungeonRunEngine (including Page B slot A with legacy emptiedQuickSlots:['A']!)
    const layoutA = emptyLayout();
    layoutA.pageB.A = 'spitfire_a';
    const prof = makeProfile('spitfire');
    prof.emptiedQuickSlots = ['A'];
    prof.hotbarPages = { spitfire: { 0: layoutA } };
    const eng = makeDungeonEngine(coreData, prof, 36);
    eng.step({ ...createEmptyRawInput(), jump: true });
    eng.step(createEmptyRawInput());
    expect(eng.player.z).toBeGreaterThan(0);
    // On Page A (A is null), pressing A does NOT throw grenade
    eng.step({ ...createEmptyRawInput(), quickSlots: { A: true } });
    expect(eng.professionActions.state.spitfireAirUsedA).toBe(false);
    eng.step(createEmptyRawInput());
    // Flip to Page B and press A -> throws aerial grenade despite legacy emptiedQuickSlots:['A']!
    eng.step({ ...createEmptyRawInput(), hotbarPageToggle: true, quickSlots: { A: true } });
    expect(eng.activeHotbarPage).toBe(1);
    expect(eng.professionActions.state.spitfireAirUsedA).toBe(true);
    expect((eng.player.cooldowns['spitfire_a'] ?? 0) > 0).toBe(true);
  });

  it('F4 (P0-4): V36 allocateSkillSp enforces shared SP budget after universalSpLevelsByJob spending', () => {
    // Lv.4 has tight SP budget (~661 SP) while wm_upper_slash (Lv.1) can still be ranked up
    const p = makeProfile('weapon_master', 4);
    const before = getSkillBuildBudgetUsage(p, 0, 36);
    expect(before.maxSp).toBeLessThan(800);

    // Spend universal SP until remainingSp(rules=36) < 15 SP
    let univSpent = 0;
    for (const [uid, cost] of [
      ['univ_phys_crit', 20],
      ['univ_indomitable_spirit', 25],
      ['univ_mag_crit', 20],
      ['univ_ancient_memory', 25],
      ['univ_leap', 15],
    ] as const) {
      while (allocateUniversalSkillSp(p, uid, 1, 36).ok) {
        univSpent += cost;
      }
    }
    expect(univSpent).toBeGreaterThanOrEqual(600);
    const afterUniv36 = getSkillBuildBudgetUsage(p, 0, 36);
    const afterUniv35 = getSkillBuildBudgetUsage(p, 0, 35);
    expect(afterUniv36.spentSp).toBe(before.spentSp + univSpent);
    expect(afterUniv36.remainingSp).toBeLessThan(15);
    expect(afterUniv35.remainingSp - afterUniv36.remainingSp).toBe(univSpent);

    // V36 allocateSkillSp MUST reject spending beyond shared universal+class SP budget!
    const denied36 = allocateSkillSp(p, 'wm_upper_slash', 1, 36);
    expect(denied36.ok).toBe(false);
    expect(denied36.reason).toContain('剩余 SP 不足');
    // Verify legacy rules=35 still sees its own budget unaffected by V36 universal pool
    expect(afterUniv35.remainingSp).toBeGreaterThanOrEqual(600);
  });

  it('F5 (P0-2): Resumed V36 room checkpoint freezes effectiveLockedManualSkills against live preference overwrite', () => {
    const p = makeProfile('weapon_master');
    const eng = makeDungeonEngine(coreData, p, 36);
    eng.setLockedManualSkills(['wm_draw_sword', 'universal_leap']);
    const snap = eng.buildRoomSnapshot();
    expect(snap.weaponRules).toBe(36);
    expect(snap.effectiveLockedManualSkills).toEqual(['wm_draw_sword', 'univ_leap']);

    const resumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: p,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: snap.seed,
      resumeSnapshot: snap,
    });
    expect(resumed.hasFrozenManualLocks).toBe(true);
    expect(resumed.getLockedManualSkills()).toEqual(['wm_draw_sword', 'univ_leap']);
    // Attempting to overwrite with changed local preferences is strictly ignored!
    resumed.setLockedManualSkills([]);
    expect(resumed.getLockedManualSkills()).toEqual(['wm_draw_sword', 'univ_leap']);
  });
});
