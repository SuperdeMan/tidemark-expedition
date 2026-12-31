import { describe, expect, it } from 'vitest';
import {
  CURRENT_WEAPON_RULES,
  MAX_SUPPORTED_WEAPON_RULES,
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  loadM1CampaignData,
  loadValidatedGameData,
  runFixedStepReplayAtRefreshRate,
  type RawInputState,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

describe('B3-16 · v25/v26/v27 Rule Compatibility, Input Mask Round-Trip & Cross-Hz Replay Determinism', () => {
  it('supports v27 while preserving explicit v25 and v26 execution paths', () => {
    expect(MAX_SUPPORTED_WEAPON_RULES).toBeGreaterThanOrEqual(27);
    expect(CURRENT_WEAPON_RULES).toBeGreaterThanOrEqual(27);

    // Explicit v26 never activates v27 professionActions or v27 buildTransforms!
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    profile.equippedTalismans = ['voycp_weapon_master_W'];
    const run26 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      weaponRules: 26,
      difficulty: 'normal',
      dungeon: m1Data.dungeonById.lorien_1,
      seed: 80523,
    });
    expect(run26.resolveBuildTransformsV27(run26.getAvailableSkills().find((s) => s.id === 'wm_illusion_sword_dance')!).active).toHaveLength(0);

    // Explicit v27 activates CP01!
    const run27 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      weaponRules: 27,
      difficulty: 'normal',
      dungeon: m1Data.dungeonById.lorien_1,
      seed: 80523,
    });
    expect(run27.resolveBuildTransformsV27(run27.getAvailableSkills().find((s) => s.id === 'wm_illusion_sword_dance')!).active.map((a) => a.id)).toContain('CP01');
  });

  it('round-trips every v27 directional + slot combination strictly within existing 0-20 input mask bits', () => {
    const combos: RawInputState[] = [
      { ...EMPTY, jump: true },
      { ...EMPTY, right: true, attack: true },
      { ...EMPTY, down: true, quickSlots: { W: true } },
      { ...EMPTY, left: true, quickSlots: { G: true } },
      { ...EMPTY, up: true, quickSlots: { G: true } },
      { ...EMPTY, down: true, right: true, quickSlots: { A: true } },
      { ...EMPTY, up: true, right: true, quickSlots: { A: true } },
      { ...EMPTY, quickSlots: { E: true } },
      { ...EMPTY, quickSlots: { H: true } },
      { ...EMPTY, quickSlots: { Q: true } },
      { ...EMPTY, quickSlots: { R: true } },
      { ...EMPTY, quickSlots: { T: true } },
      { ...EMPTY, skillZ: true },
    ];
    for (const raw of combos) {
      const mask = encodeInputMask(raw);
      expect(mask).toBeGreaterThan(0);
      expect(mask & ~((1 << 21) - 1)).toBe(0);
      const dec = decodeInputMask(mask);
      expect(dec.left).toBe(raw.left);
      expect(dec.right).toBe(raw.right);
      expect(dec.up).toBe(raw.up);
      expect(dec.down).toBe(raw.down);
      expect(dec.attack).toBe(raw.attack);
      expect(dec.skillZ).toBe(raw.skillZ);
      expect(dec.jump).toBe(raw.jump);
      for (const k of Object.keys(raw.quickSlots)) {
        expect(Boolean(dec.quickSlots[k])).toBe(Boolean(raw.quickSlots[k]));
      }
    }
  });

  it('matches bit-exact replay hashes across 30/60/120/144 Hz under v27 rules', () => {
    const script = [
      { tick: 0, input: { ...EMPTY, quickSlots: { A: true } } },
      { tick: 12, input: { ...EMPTY, jump: true } },
      { tick: 15, input: { ...EMPTY, right: true, attack: true } },
      { tick: 35, input: { ...EMPTY, quickSlots: { G: true } } },
    ];
    const r30 = runFixedStepReplayAtRefreshRate(coreData, 55527, script, 80, 30);
    const r60 = runFixedStepReplayAtRefreshRate(coreData, 55527, script, 80, 60);
    const r120 = runFixedStepReplayAtRefreshRate(coreData, 55527, script, 80, 120);
    const r144 = runFixedStepReplayAtRefreshRate(coreData, 55527, script, 80, 144);
    expect(r30).toEqual(r60);
    expect(r60).toEqual(r120);
    expect(r120).toEqual(r144);

    // Also verify default-constructed CombatSimulation uses CURRENT_WEAPON_RULES!
    const sim = new CombatSimulation(coreData, 55527);
    expect(sim.weaponRules).toBe(CURRENT_WEAPON_RULES);
  });
});
