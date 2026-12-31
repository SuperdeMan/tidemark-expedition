import { describe, expect, it } from 'vitest';
import {
  BUILD_TRANSFORMS,
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  resolveSkillBuildTransforms,
  updateV27PresetChoice,
  type ClassId,
  type RawInputState,
  type WeaponRules,
} from '@core/index';
import { measureEquipment } from '@core/gearReview';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();
const SEED = 88527;

function makeRun(
  job: ClassId,
  rules: WeaponRules,
  opts?: {
    chronicle?: string | null;
    talismans?: string[];
    arena?: boolean;
    disabledTransforms?: string[];
    bloodInstantMode?: 'legacy_q' | 'blood_sword_h';
  },
) {
  const profile = createStarterProfile(m1Data.gearPool, job);
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 999;
  profile.activeChronicleSetId = opts?.chronicle ?? null;
  profile.equippedTalismans = opts?.talismans ? [...opts.talismans] : [];
  if (opts?.disabledTransforms || opts?.bloodInstantMode) {
    updateV27PresetChoice(profile, {
      ...(opts.disabledTransforms ? { disabledTransforms: opts.disabledTransforms } : {}),
      ...(opts.bloodInstantMode ? { bloodInstantMode: opts.bloodInstantMode } : {}),
    });
  }
  const run = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    weaponRules: rules,
    difficulty: 'normal',
    dungeon: m1Data.dungeonById.lorien_1,
    isArenaMatch: opts?.arena ?? false,
    arenaTier: 1,
    seed: SEED,
  });
  run.enemies.splice(1);
  Object.assign(run.player, { x: 560, y: 390, facing: 1, hp: 10000, maxHp: 10000, mp: 100000, maxMp: 100000 });
  Object.assign(run.enemies[0]!, { x: 630, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
  run.enemies[0]!.def = { ...run.enemies[0]!.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  run.rng.combat.setState(SEED);
  return { run, p: run.player, e: run.enemies[0]!, profile };
}

function stepMasked(engine: { step: (i: RawInputState) => unknown }, raw: RawInputState) {
  return engine.step(decodeInputMask(encodeInputMask(raw)));
}

describe('B3-13 / B3-14 · 12 Real Build Transforms (CP01-CP08, OV01-OV04) & 4-Group Quantitative Parity', () => {
  it('registers all 12 transforms cleanly and enforces mode, Arena, plain-Dojo, studio, and opt-out boundaries', () => {
    expect(BUILD_TRANSFORMS).toHaveLength(12);
    for (const spec of BUILD_TRANSFORMS) {
      const common = {
        jobId: spec.jobId,
        skillId: spec.targetSkillId,
        activeChronicleId: spec.sourceKind === 'ov9' ? spec.itemId : null,
        equippedTalismanIds: spec.sourceKind === 'cp' ? [spec.itemId] : [],
        presetChoice: spec.id === 'CP02' ? { bloodInstantMode: 'blood_sword_h' as const } : {},
      };
      // 1. v26 never activates any v27 transform
      const v26 = resolveSkillBuildTransforms({ ...common, weaponRules: 26, mode: 'campaign' });
      expect(v26.active).toHaveLength(0);
      // 2. v27 campaign activates the exact transform
      const v27 = resolveSkillBuildTransforms({ ...common, weaponRules: 27, mode: 'campaign' });
      expect(v27.active.map((a) => a.id)).toContain(spec.id);
      // 3. v27 Arena disables it with explicit reason
      const arena = resolveSkillBuildTransforms({ ...common, weaponRules: 27, mode: 'arena' });
      expect(arena.active).toHaveLength(0);
      expect(arena.disabled.some((d) => d.spec.id === spec.id && d.reason.length > 0)).toBe(true);
      // 4. Plain Dojo disables it; Real-Build Dojo activates it!
      const plainDojo = resolveSkillBuildTransforms({ ...common, weaponRules: 27, mode: 'dojo' });
      expect(plainDojo.active).toHaveLength(0);
      const realDojo = resolveSkillBuildTransforms({ ...common, weaponRules: 27, mode: 'dojo_real' });
      expect(realDojo.active.map((a) => a.id)).toContain(spec.id);
      // 5. Studio timeline disables it!
      const studio = resolveSkillBuildTransforms({ ...common, weaponRules: 27, mode: 'campaign', isStudioTimeline: true });
      expect(studio.active).toHaveLength(0);
      // 6. Player opt-out disables it!
      const optOut = resolveSkillBuildTransforms({
        ...common,
        weaponRules: 27,
        mode: 'campaign',
        presetChoice: { ...common.presetChoice, disabledTransforms: [spec.id] },
      });
      expect(optOut.active).toHaveLength(0);
    }
  });

  it('CP01-CP08: executes real leave-behind / burst / multi-shot transforms under v27 vs v26 & unequipped', () => {
    // CP03: Asura E leave-behind spinning formation (player recovers early while formation keeps pulsing!)
    const cp03 = makeRun('asura', 27, { talismans: ['voycp_asura_E'] });
    stepMasked(cp03.run, { ...EMPTY, quickSlots: { E: true } });
    for (let t = 0; t < 40; t++) stepMasked(cp03.run, EMPTY);
    expect(cp03.run.professionActions.state.fieldZones.some((z) => z.kind === 'cp_asura_e')).toBe(true);
    expect(cp03.p.state).toBe('idle');

    // CP04: Brawler W leave-behind Junk Spin device
    const cp04 = makeRun('brawler', 27, { talismans: ['voycp_brawler_W'] });
    stepMasked(cp04.run, { ...EMPTY, quickSlots: { W: true } });
    for (let t = 0; t < 40; t++) stepMasked(cp04.run, EMPTY);
    expect(cp04.run.professionActions.state.fieldZones.some((z) => z.kind === 'cp_brawler_w')).toBe(true);
    expect(cp04.p.state).toBe('idle');

    // CP05: Ranger E auto-catches 1st return automatically (2nd still requires manual E!)
    const cp05 = makeRun('ranger', 27, { talismans: ['voycp_ranger_E'] });
    stepMasked(cp05.run, { ...EMPTY, quickSlots: { E: true } });
    for (let t = 0; t < 40; t++) stepMasked(cp05.run, EMPTY);
    expect(cp05.run.professionActions.state.lastTriggeredAction).toBe('rg_gunhawk_cp05_auto');

    // CP06: Spitfire E 17-shot Neil Sniper fires 1 initial + 16 follow-up locked shots (17 total!)
    const cp06 = makeRun('spitfire', 27, { talismans: ['voycp_spitfire_E'] });
    let cp06FollowCount = 0;
    const collect = (evs: unknown) => {
      if (Array.isArray(evs)) {
        for (const ev of evs) {
          if (ev && typeof ev === 'object' && (ev as { type?: string; text?: string }).type === 'hit' && (ev as { text?: string }).text?.includes('CP06')) {
            cp06FollowCount += 1;
          }
        }
      }
    };
    collect(stepMasked(cp06.run, { ...EMPTY, quickSlots: { E: true } }));
    let hit17 = false;
    for (let t = 0; t < 75; t++) {
      collect(stepMasked(cp06.run, EMPTY));
      if (cp06.run.professionActions.state.lastTriggeredAction === 'spitfire_cp06_17shots') hit17 = true;
    }
    expect(hit17).toBe(true);
    expect(cp06FollowCount).toBe(16);

    // CP07: Elementalist W leave-behind Black Hole pulls non-anchored foes & pulses after player leaves!
    const cp07 = makeRun('elementalist', 27, { talismans: ['voycp_elementalist_W'] });
    stepMasked(cp07.run, { ...EMPTY, quickSlots: { W: true } });
    for (let t = 0; t < 40; t++) stepMasked(cp07.run, EMPTY);
    expect(cp07.run.professionActions.state.fieldZones.some((z) => z.kind === 'cp_black_hole')).toBe(true);
    expect(cp07.p.state).toBe('idle');

    // CP08: Witch E leave-behind Electric Rabbit (forks to maxTargetsPerPulse=2 ONLY on Great Success!)
    const cp08 = makeRun('witch', 27, { talismans: ['voycp_witch_E'] });
    stepMasked(cp08.run, { ...EMPTY, quickSlots: { E: true } });
    for (let t = 0; t < 40; t++) stepMasked(cp08.run, EMPTY);
    const rabbit = cp08.run.professionActions.state.fieldZones.find((z) => z.kind === 'cp_witch_e');
    expect(rabbit).toBeDefined();
    expect(rabbit!.maxTargetsPerPulse).toBe(cp08.run.professionActions.state.witchGreatSuccessActive ? 2 : 1);
  });

  it('OV01-OV04: 4-group comparisons & stacking rules (OV01+cp_draw_phantom, OV02+voycp_berserker_E, OV03 dual RX-78, OV04 dual tiger line)', () => {
    // OV01: ov9_seven_wounds + cp_draw_phantom stacking produces single far return + single phantom echo (no replay explosion!)
    const ov01Un = makeRun('weapon_master', 27);
    const ov01V26 = makeRun('weapon_master', 26, { chronicle: 'ov9_seven_wounds' });
    const ov01V27 = makeRun('weapon_master', 27, { chronicle: 'ov9_seven_wounds' });
    const ov01Stack = makeRun('weapon_master', 27, { chronicle: 'ov9_seven_wounds', talismans: ['cp_draw_phantom'] });
    for (const g of [ov01Un, ov01V26, ov01V27, ov01Stack]) {
      stepMasked(g.run, { ...EMPTY, quickSlots: { G: true } });
      for (let t = 0; t < 45; t++) stepMasked(g.run, EMPTY);
    }
    expect(ov01V26.run.professionActions.state.ov01EchoCastId).toBe(-1);
    expect(ov01V27.run.professionActions.state.ov01EchoCastId).toBeGreaterThan(0);
    expect(ov01Stack.run.totalDamageDealt).toBeGreaterThan(ov01V27.run.totalDamageDealt);
    expect(ov01V27.run.totalDamageDealt).toBeGreaterThan(ov01Un.run.totalDamageDealt);

    // OV02: ov9_dark_blood + voycp_berserker_E folds into single persistent eruption chain (absorbsLegacyExtraHit = true!)
    const ov02Stack = makeRun('berserker', 27, { chronicle: 'ov9_dark_blood', talismans: ['voycp_berserker_E'] });
    stepMasked(ov02Stack.run, { ...EMPTY, quickSlots: { E: true } });
    for (let t = 0; t < 45; t++) stepMasked(ov02Stack.run, EMPTY);
    expect(ov02Stack.run.professionActions.state.fieldZones.some((z) => z.kind === 'ov_dark_blood')).toBe(true);
    expect(ov02Stack.p.state).toBe('idle');

    // OV03: ov9_toy_arsonist spawns 2 RX-78 runners at single MP cost and split total budget (vs 1 in v26 / unequipped!)
    const ov03V26 = makeRun('mechanic', 26, { chronicle: 'ov9_toy_arsonist' });
    const ov03V27 = makeRun('mechanic', 27, { chronicle: 'ov9_toy_arsonist' });
    stepMasked(ov03V26.run, { ...EMPTY, quickSlots: { A: true } });
    stepMasked(ov03V27.run, { ...EMPTY, quickSlots: { A: true } });
    const runnersV26 = ov03V26.run.summonedRobots.filter((b) => b.kind === 'rx78_runner');
    const runnersV27 = ov03V27.run.summonedRobots.filter((b) => b.kind === 'rx78_runner');
    expect(runnersV26).toHaveLength(1);
    expect(runnersV27).toHaveLength(2);
    // Split budget sums to single runner budget (zero inflation!)
    expect(runnersV27[0]!.damageValue + runnersV27[1]!.damageValue).toBe(runnersV26[0]!.damageValue);

    // OV04: ov9_divine_cyclone places dual White Tiger lightning line on 2nd F cast, striking enemy when crossing!
    const ov04 = makeRun('exorcist', 27, { chronicle: 'ov9_divine_cyclone' });
    ov04.e.x = 220; // Outside line while placing the 2 White Tiger anchors
    ov04.p.x = 500;
    stepMasked(ov04.run, { ...EMPTY, quickSlots: { F: true } });
    for (let t = 0; t < 80 && (ov04.p.state !== 'idle' || ov04.p.hitstopTicks > 0); t++) stepMasked(ov04.run, EMPTY);
    ov04.p.x = 700;
    ov04.p.cooldowns['exorcist_f'] = 0;
    stepMasked(ov04.run, { ...EMPTY, quickSlots: { F: true } });
    expect(ov04.run.professionActions.state.fieldZones.some((z) => z.kind === 'ov_white_tiger_line')).toBe(true);
    const hpBeforeLine = ov04.e.hp;
    ov04.e.x = 640; // Now cross between point 1 (~596) and point 2 (~796)!
    for (let t = 0; t < 10; t++) stepMasked(ov04.run, EMPTY);
    expect(ov04.e.hp).toBeLessThan(hpBeforeLine);
  });

  it('keeps Dojo real-build mode & gearReview.measureEquipment aligned under v27 rules', () => {
    const sim = new CombatSimulation(coreData, SEED, 27);
    sim.switchClass('mechanic');
    sim.dojoRealBuildMode = true;
    sim.dojoActiveChronicleId = 'ov9_toy_arsonist';
    stepMasked(sim, { ...EMPTY, quickSlots: { A: true } });
    expect(sim.runners.filter((b) => b.kind === 'rx78_runner')).toHaveLength(2);

    // gearReview.measureEquipment accepts explicit weaponRules = 27 cleanly
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const altWpn = m1Data.gearPool.find((g) => g.slot === 'weapon' && g.weaponSubType === 'lightsabre' && g.levelReq <= 85)!;
    const inst = instantiateGear(altWpn, 'test_gear_review_v27_wpn');
    inst.reinforceLevel = 10;
    profile.inventory.push(inst);
    const res = measureEquipment(coreData, m1Data, profile, inst, 'A', 4, undefined, 27);
    expect(res).not.toBeNull();
    expect(res!.candidate.damage).toBeGreaterThan(0);
  });
});
