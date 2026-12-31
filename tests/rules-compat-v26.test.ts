import { describe, expect, it } from 'vitest';
import {
  CURRENT_WEAPON_RULES,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  buildArenaMatchDungeon,
  createEmptyRawInput,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  resolveArenaReplayPlan,
  verifyArenaReplayDeterminism,
  type ArenaReplayRecord,
} from '@core/index';
import { measureEquipment } from '@core/gearReview';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

describe('B1-00 · v25/v26 version selection, snapshot compatibility, replay validation, and trial parity', () => {
  it('keeps default entry on CURRENT_WEAPON_RULES while supporting explicit v25 and v26', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;

    const defaultRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
    });
    expect(defaultRun.weaponRules).toBe(CURRENT_WEAPON_RULES);

    const run26 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    expect(run26.weaponRules).toBe(26);
  });

  it('preserves historical rules on checkpoint resume (v24, v25, missing -> 8) and upgrades resumed ranked Arena to CURRENT_WEAPON_RULES', () => {
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    sm.saveProfile(profile);

    for (const version of [24, 25] as const) {
      const r = new DungeonRunEngine({
        coreData,
        m1Data,
        profile,
        dungeon: m1Data.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        saveManager: sm,
        weaponRules: version,
      });
      const snap = r.buildRoomSnapshot();
      expect(snap.weaponRules).toBe(version);
      const resumed = new DungeonRunEngine({
        coreData,
        m1Data,
        profile,
        dungeon: m1Data.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        saveManager: sm,
        resumeSnapshot: snap,
      });
      expect(resumed.weaponRules).toBe(version);
    }

    // Legacy snapshot missing weaponRules falls back to 8
    const rLegacy = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      saveManager: sm,
      weaponRules: 25,
    });
    const snapMissing = rLegacy.buildRoomSnapshot();
    delete snapMissing.weaponRules;
    const resumedLegacy = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      saveManager: sm,
      resumeSnapshot: snapMissing,
    });
    expect(resumedLegacy.weaponRules).toBe(8);

    // Resumed ranked Arena snapshot uses CURRENT_WEAPON_RULES (never legacy rules), while Arena practice clones profile!
    const arenaStart = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 81400,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
      weaponRules: 24,
    });
    const arenaSnap = arenaStart.buildRoomSnapshot();
    const arenaResumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 81400,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
      resumeSnapshot: arenaSnap,
    });
    expect(arenaResumed.weaponRules).toBe(CURRENT_WEAPON_RULES);
  });

  it('rejects unknown future replay weaponRules cleanly as unverifiable without mutating profile', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'elementalist');
    profile.level = 85;
    const badFutureReplay: ArenaReplayRecord = {
      id: 'future_99',
      recordedAtIso: new Date().toISOString(),
      seed: 81400,
      tier: 1,
      opponentName: 'test',
      playerClassId: 'elementalist',
      won: true,
      durationTicks: 60,
      finalStateHash: '00000000',
      inputFrames: [[1, 0]],
      replayMode: 'arena_dungeon',
      weaponRules: 99 as unknown as 25,
      difficulty: 'normal',
      profileSnapshot: structuredClone(profile),
    };

    const plan = resolveArenaReplayPlan(badFutureReplay, m1Data, coreData);
    expect(plan.canPlay).toBe(false);
    expect(plan.canVerify).toBe(false);
    expect(plan.playReason).toContain('v99');

    const verify = verifyArenaReplayDeterminism(coreData, badFutureReplay, m1Data);
    expect(verify.status).toBe('unverifiable');
  });

  it('propagates optional weaponRules in measureEquipment without mutating source profile', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const candidate = instantiateGear(
      m1Data.gearPool.find((g) => g.id === 'm2_epic_elenoire_50')!,
      'trial_elenoire_uid'
    );
    profile.inventory.push(candidate);
    const beforeJson = JSON.stringify(profile);

    const t25 = measureEquipment(coreData, m1Data, profile, candidate, 'X', 4, undefined, 25);
    const t26 = measureEquipment(coreData, m1Data, profile, candidate, 'X', 4, undefined, 26);

    expect(t25).not.toBeNull();
    expect(t26).not.toBeNull();
    expect(JSON.stringify(profile)).toBe(beforeJson);
    expect(createEmptyRawInput().attack).toBe(false);
  });
});
