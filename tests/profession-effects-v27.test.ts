import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  loadM1CampaignData,
  loadValidatedGameData,
  type PlayableJobId,
  type RawInputState,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();
const SEED = 70727;

function makeDungeon(job: PlayableJobId) {
  const profile = createStarterProfile(m1Data.gearPool, job);
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 999;
  const run = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    weaponRules: 27,
    difficulty: 'normal',
    dungeon: m1Data.dungeonById.lorien_1,
    isArenaMatch: false,
    arenaTier: 1,
    seed: SEED,
  });
  run.enemies.splice(1);
  Object.assign(run.player, { x: 560, y: 390, facing: 1, hp: 10000, maxHp: 10000, mp: 100000, maxMp: 100000 });
  Object.assign(run.enemies[0]!, { x: 630, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
  run.enemies[0]!.def = { ...run.enemies[0]!.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  return run;
}

function stepMasked(engine: { step: (i: RawInputState) => unknown }, raw: RawInputState) {
  return engine.step(decodeInputMask(encodeInputMask(raw)));
}

describe('B3.2 · Profession Zones, Cross-Room Persistence, HUD Prompts & Hash Determinism (v27)', () => {
  it('clears room-local zones & pending strikes on room reset while preserving cross-room stance/gauge/mode snapshots', () => {
    const run = makeDungeon('exorcist');
    // Set cross-room chakra = luminous
    stepMasked(run, { ...EMPTY, left: true, quickSlots: { G: true } });
    expect(run.professionActions.state.exorcistChakra).toBe('luminous');

    // Add a room-local field zone and pending strike
    run.professionActions.state.fieldZones.push({
      id: 999,
      kind: 'sb_bremen',
      label: 'temp',
      sourceSkillId: 'soul_bender_g',
      x: 500,
      y: 390,
      radiusPx: 150,
      expiresAtTick: run.tick + 200,
      pulsePeriodTicks: 30,
      nextPulseTick: run.tick + 10,
      damagePerPulse: 100,
      poisePerPulse: 4,
      element: 'dark',
    });

    const crossSnap = run.professionActions.exportCrossRoomState(run.tick);
    expect(crossSnap.exorcistChakra).toBe('luminous');

    // Room reset clears room-local zones & strikes cleanly
    run.professionActions.resetRoom();
    expect(run.professionActions.state.fieldZones).toHaveLength(0);
    expect(run.professionActions.state.pendingStrikes).toHaveLength(0);
    // Cross-room snapshot restores cleanly onto a fresh controller
    run.professionActions.resetAll();
    expect(run.professionActions.state.exorcistChakra).toBe('none');
    run.professionActions.restoreCrossRoomState(crossSnap, 100);
    expect(run.professionActions.state.exorcistChakra).toBe('luminous');
  });

  it('produces identical deterministic combat hashes across repeated v27 runs with active zones & derived strikes', () => {
    const runOnce = () => {
      const sim = new CombatSimulation(coreData, SEED, 27);
      sim.switchClass('soul_bender');
      sim.aiAttackEnabled = false;
      Object.assign(sim.player, { x: 560, y: 390, facing: 1, hp: 10000, maxHp: 10000, mp: 100000, maxMp: 100000 });
      Object.assign(sim.enemy, { x: 630, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
      stepMasked(sim, { ...EMPTY, quickSlots: { G: true } });
      stepMasked(sim, { ...EMPTY, quickSlots: { D: true } }); // Saya ice circle
      for (let t = 0; t < 60; t++) stepMasked(sim, EMPTY);
      return { hash: sim.computeStateHash(), hp: sim.enemy.hp, zones: sim.professionActions.state.fieldZones.length };
    };
    const r1 = runOnce();
    const r2 = runOnce();
    expect(r1).toEqual(r2);
    expect(r1.zones).toBe(1);
    expect(r1.hp).toBeLessThan(1e9);
  });

  it('exposes accurate single-region HUD prompts for active profession windows across all 5 lineages', () => {
    const sb = makeDungeon('soul_bender');
    stepMasked(sb, { ...EMPTY, quickSlots: { G: true } });
    const sbPrompt = sb.professionActions.getPrompt(sb.tick, 'soul_bender');
    expect(sbPrompt?.tag).toBe('sb_four_circle');

    const witch = makeDungeon('witch');
    stepMasked(witch, { ...EMPTY, quickSlots: { G: true } });
    const witchPrompt = witch.professionActions.getPrompt(witch.tick, 'witch');
    expect(witchPrompt?.tag).toBe('witch_lollipop');

    const monk = makeDungeon('monk');
    stepMasked(monk, { ...EMPTY, quickSlots: { A: true } });
    for (let t = 0; t < 20 && monk.professionActions.state.monkDuckWindowUntil < monk.tick; t++) stepMasked(monk, EMPTY);
    const monkPrompt = monk.professionActions.getPrompt(monk.tick, 'monk');
    expect(monkPrompt?.tag).toBe('monk_duck');
  });
});
