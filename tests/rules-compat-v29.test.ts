import { describe, expect, it } from 'vitest';
import {
  CURRENT_WEAPON_RULES,
  DEFAULT_KEYBINDINGS,
  DungeonRunEngine,
  MAX_SUPPORTED_WEAPON_RULES,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  registerSecondaryWeapon,
  validKeybindings,
  verifyArenaReplayDeterminism,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

describe('C4-36 · v29 Rules Freeze, Legacy v25..v28 Compatibility, Keybinding Preservation & Replay Safety', () => {
  it('retains the v29 contract and swap gates under the current rules', () => {
    expect(CURRENT_WEAPON_RULES).toBeGreaterThanOrEqual(29);
    expect(MAX_SUPPORTED_WEAPON_RULES).toBeGreaterThanOrEqual(CURRENT_WEAPON_RULES);

    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    profile.crystalContractMode = 'colorless';
    const katanaTpl = m1Data.gearPool.find((g) => g.slot === 'weapon' && g.weaponSubType === 'katana')!;
    const sec = instantiateGear(katanaTpl, 'compat_sec_katana');
    profile.inventory.push(sec);
    expect(registerSecondaryWeapon(profile, sec.uid).ok).toBe(true);

    const run27 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 29270,
      weaponRules: 27,
    });
    expect(run27.roomGeometry.worldWidth).toBe(1280);
    expect(run27.weaponSwap.allowedInThisRun).toBe(false);
    expect(run27.frozenContract.mode).toBe('off');

    const run28 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 29280,
      weaponRules: 28,
    });
    expect(run28.roomGeometry.worldWidth).toBe(1400);
    expect(run28.weaponSwap.allowedInThisRun).toBe(false);

    const runDefault = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 29290,
    });
    expect(runDefault.weaponRules).toBe(CURRENT_WEAPON_RULES);
    expect(runDefault.roomGeometry.worldWidth).toBe(1400);
    expect(runDefault.weaponSwap.allowedInThisRun).toBe(true);
    expect(runDefault.frozenContract.active).toBe(true);
  });

  it('preserves legacy 0..20 input mask round-trip, never steals existing user F2/M bindings, and rejects unknown future weaponRules', () => {
    const richInput = {
      ...EMPTY,
      right: true,
      attack: true,
      weaponRelease: true,
      quickSlots: { A: true, Q: true, R: true, Y: true },
    };
    const mask = encodeInputMask(richInput);
    const decoded = decodeInputMask(mask);
    expect(decoded.right).toBe(true);
    expect(decoded.attack).toBe(true);
    expect(decoded.weaponRelease).toBe(true);
    expect(decoded.quickSlots.A).toBe(true);
    expect(decoded.quickSlots.Y).toBe(true);

    // User already bound F2 to skill A and KeyM to dollTab -> new keys MUST NOT steal their bindings!
    const migrated = validKeybindings({
      ...DEFAULT_KEYBINDINGS,
      slotA: 'F2',
      dollTab: 'KeyM',
      tacticalWheel: undefined,
      weaponSwap: undefined,
    });
    expect(migrated.slotA).toBe('F2');
    expect(migrated.dollTab).toBe('KeyM');
    expect(migrated.weaponSwap).not.toBe('F2');
    expect(migrated.tacticalWheel).not.toBe('KeyM');

    // Unknown future weaponRules (> MAX_SUPPORTED_WEAPON_RULES) MUST fail replay verification!
    const profile = createStarterProfile(m1Data.gearPool, 'elementalist');
    const badVerify = verifyArenaReplayDeterminism(
      coreData,
      {
        id: 'future_replay_99',
        recordedAtIso: '2026-12-19T00:00:00Z',
        seed: 81400,
        tier: 1,
        opponentName: 'Tester',
        playerClassId: 'elementalist',
        won: true,
        durationTicks: 10,
        finalStateHash: '00000000',
        inputFrames: [[0, 0]],
        replayMode: 'arena_dungeon',
        weaponRules: 99 as unknown as 29,
        profileSnapshot: profile,
      },
      m1Data,
    );
    expect(badVerify.status).toBe('unverifiable');
    expect(badVerify.bitExactMatch).toBe(false);
  });
});
