import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  createEmptyRawInput,
  loadValidatedGameData,
  runFixedStepReplayAtRefreshRate,
  type RawInputState,
} from '@core/index';

const data = loadValidatedGameData();

/** Build a rich 180-second (10,800 ticks) scripted fight with movement, skills, counters & groggy breaks. */
function build180SecondScript(): Array<{ tick: number; input: RawInputState }> {
  const script: Array<{ tick: number; input: RawInputState }> = [];

  // Walk right to engage Ferman
  for (let t = 1; t <= 140; t++) {
    script.push({ tick: t, input: { ...createEmptyRawInput(), right: true } });
  }

  // Periodic skill rotations across 10,800 ticks (180 seconds)
  for (let cycle = 0; cycle < 18; cycle++) {
    const base = 150 + cycle * 580;
    script.push({ tick: base + 0, input: { ...createEmptyRawInput(), quickSlots: { Q: true } } }); // Buff
    script.push({ tick: base + 30, input: { ...createEmptyRawInput(), attack: true } });
    script.push({ tick: base + 60, input: { ...createEmptyRawInput(), quickSlots: { S: true } } }); // Grab-Cannon
    script.push({ tick: base + 120, input: { ...createEmptyRawInput(), quickSlots: { F: true } } });
    script.push({ tick: base + 185, input: { ...createEmptyRawInput(), quickSlots: { G: true } } }); // Draw Sword
    script.push({ tick: base + 260, input: { ...createEmptyRawInput(), quickSlots: { A: true } } }); // SST
    script.push({ tick: base + 320, input: { ...createEmptyRawInput(), quickSlots: { W: true } } }); // Illusion Sword Dance
    script.push({ tick: base + 440, input: { ...createEmptyRawInput(), jump: true } }); // Jump test
    script.push({ tick: base + 490, input: { ...createEmptyRawInput(), quickSlots: { R: true } } }); // Awakening
  }

  return script;
}

describe('Gate 1: 180-Second Cross-Refresh Determinism & Tri-Stream RNG Isolation', () => {
  it('produces 100% bit-exact identical state hash across 30Hz, 60Hz, 120Hz, and 144Hz render loops', () => {
    const script = build180SecondScript();
    const totalTicks = 10800; // 180 seconds at 60 ticks/sec
    const seed = 20261209;

    const r30 = runFixedStepReplayAtRefreshRate(data, seed, script, totalTicks, 30);
    const r60 = runFixedStepReplayAtRefreshRate(data, seed, script, totalTicks, 60);
    const r120 = runFixedStepReplayAtRefreshRate(data, seed, script, totalTicks, 120);
    const r144 = runFixedStepReplayAtRefreshRate(data, seed, script, totalTicks, 144);

    // Ensure significant combat actually occurred
    expect(r60.totalDamage).toBeGreaterThan(100000);

    // Bit-exact match across all 4 display refresh rates!
    expect(r30).toEqual(r60);
    expect(r120).toEqual(r60);
    expect(r144).toEqual(r60);
  });

  it('isolates VFXParticlePRNG and LootPRNG from CombatPRNG (rolling VFX 5,000 times changes 0 combat bits)', () => {
    const script = build180SecondScript().slice(0, 60);
    const simA = new CombatSimulation(data, 7777);
    const simB = new CombatSimulation(data, 7777);
    const map = new Map(script.map((s) => [s.tick, s.input]));
    const empty = createEmptyRawInput();

    for (let t = 1; t <= 600; t++) {
      // Perturb ONLY VFX & Loot streams heavily in simB!
      if (t % 10 === 0) {
        for (let k = 0; k < 80; k++) {
          simB.rng.vfx.nextFloat();
          simB.rng.loot.nextFloat();
        }
      }
      simA.step(map.get(t) ?? empty);
      simB.step(map.get(t) ?? empty);
    }

    expect(simA.computeStateHash()).toBe(simB.computeStateHash());
    expect(simA.rng.combat.getState()).toBe(simB.rng.combat.getState());
  });
});
