import { describe, expect, it } from 'vitest';
import {
  ArenaInputTape,
  CURRENT_WEAPON_RULES,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  buildArenaMatchDungeon,
  buildSampleArenaReplay,
  createArenaPlayback,
  createDojoPlayback,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  readWorkshop,
  resolveArenaReplayPlan,
  switchActiveLineageClass,
  verifyArenaReplayDeterminism,
  type ArenaReplayRecord,
  type ClassId,
  type WeaponRules,
} from '@core/index';

const core = loadValidatedGameData();
const world = loadM1CampaignData();

function makeHero(job: ClassId = 'elementalist') {
  const p = createStarterProfile(world.gearPool);
  p.level = 85;
  p.jobId = 'weapon_master';
  p.awakeningTier = 3;
  expect(switchActiveLineageClass(p, job, world.gearPool).switched).toBe(true);
  return p;
}

function recordElementalistMatch(rules: WeaponRules = CURRENT_WEAPON_RULES): ArenaReplayRecord {
  const p = makeHero('elementalist');
  p.assistMode = true;
  p.awakeningTier = 2;
  p.workshopLevels = readWorkshop({ enchanter: 8 });
  p.equipped.weapon!.enchantCardId = 'card_ferman_grandine';
  const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
  const r = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile: p,
    dungeon: buildArenaMatchDungeon(1),
    difficulty: 'normal',
    seed: 81400,
    weaponRules: rules,
    isArenaMatch: true,
    arenaTier: 1,
    saveManager: sm,
  });
  for (let tick = 0; tick < 2800 && r.status === 'playing'; tick++) {
    const input = createEmptyRawInput();
    const e = r.enemies[0];
    const a = r.player;
    input.left = a.x > e.x + 60;
    input.right = a.x < e.x - 60;
    input.up = a.y > e.y + 12;
    input.down = a.y < e.y - 12;
    if (tick % 5 === 0) input.quickSlots[['A', 'S', 'D', 'R', 'E', 'H', 'T'][Math.floor(tick / 5) % 7]] = true;
    input.attack = tick % 5 === 1;
    r.step(input);
  }
  expect(r.status).toBe('cleared');
  expect(r.arenaLastReplay).toBeTruthy();
  return r.arenaLastReplay!;
}

describe('1A-03 · unified arena replay routing and three-state verification', () => {
  const liveRecord = recordElementalistMatch(25);

  it('matches the rules-25 seed 81400 Elementalist arena replay across 60Hz and 144Hz', () => {
    const plan = resolveArenaReplayPlan(liveRecord, world, core);
    expect(plan).toMatchObject({
      mode: 'arena_dungeon',
      canPlay: true,
      canVerify: true,
      missingEvidence: [],
    });

    const out = verifyArenaReplayDeterminism(core, liveRecord, world);
    expect(out).toMatchObject({
      status: 'matched',
      mode: 'arena_dungeon',
      bitExactMatch: true,
      matchesLiveMatch: true,
      crossHzMatch: true,
      hash60Hz: 'c01fae03',
      hash144Hz: 'c01fae03',
      totalDamage: 425855,
      maxCombo: 2,
    });
  });

  it('rejects playback and returns unverifiable without dojo fallback when profileSnapshot or m1Data is missing', () => {
    const noSnapshot: ArenaReplayRecord = structuredClone(liveRecord);
    delete noSnapshot.profileSnapshot;

    const planNoSnapshot = resolveArenaReplayPlan(noSnapshot, world, core);
    expect(planNoSnapshot.mode).toBe('arena_dungeon');
    expect(planNoSnapshot.canPlay).toBe(false);
    expect(planNoSnapshot.canVerify).toBe(false);
    expect(planNoSnapshot.playReason).toContain('profileSnapshot');
    expect(() => createArenaPlayback(core, world, noSnapshot)).toThrow(/profileSnapshot/);

    const verifyNoSnapshot = verifyArenaReplayDeterminism(core, noSnapshot, world);
    expect(verifyNoSnapshot).toMatchObject({
      status: 'unverifiable',
      mode: 'arena_dungeon',
      bitExactMatch: false,
      matchesLiveMatch: false,
      crossHzMatch: false,
      hash60Hz: '',
      hash144Hz: '',
      totalDamage: 0,
      maxCombo: 0,
    });
    expect(verifyNoSnapshot.totalDamage).not.toBe(484800);

    const planNoM1 = resolveArenaReplayPlan(liveRecord, undefined, core);
    expect(planNoM1.mode).toBe('arena_dungeon');
    expect(planNoM1.canPlay).toBe(false);
    expect(planNoM1.canVerify).toBe(false);
    expect(planNoM1.playReason).toContain('m1Data');
    expect(planNoM1.playReason).not.toBe(planNoSnapshot.playReason);

    const verifyNoM1 = verifyArenaReplayDeterminism(core, liveRecord);
    expect(verifyNoM1).toMatchObject({
      status: 'unverifiable',
      mode: 'arena_dungeon',
      bitExactMatch: false,
      matchesLiveMatch: false,
      crossHzMatch: false,
      hash60Hz: '',
      hash144Hz: '',
      totalDamage: 0,
      maxCombo: 0,
    });
    expect(verifyNoM1.reason).toContain('m1Data');
    expect(verifyNoM1.reason).not.toBe(verifyNoSnapshot.reason);
  });

  it('rejects mismatched profileSnapshot job or resumeSnapshot metadata', () => {
    const wrongJob: ArenaReplayRecord = structuredClone(liveRecord);
    wrongJob.profileSnapshot!.jobId = 'berserker';
    const planJob = resolveArenaReplayPlan(wrongJob, world, core);
    expect(planJob.canPlay).toBe(false);
    expect(planJob.playReason).toContain('职业');
    const outJob = verifyArenaReplayDeterminism(core, wrongJob, world);
    expect(outJob.status).toBe('unverifiable');
    expect(outJob.matchesLiveMatch).toBe(false);

    const wrongResume: ArenaReplayRecord = structuredClone(liveRecord);
    wrongResume.resumeSnapshot = {
      schemaVersion: 2,
      runId: 'run_mismatch',
      seed: 99999,
      dungeonId: 'arena_tier_1',
      dungeonName: '岑岳武道馆',
      difficulty: 'normal',
      mode: 'arena',
      arenaTier: 3,
      currentRoomCoord: '0_0',
      clearedRoomCoords: [],
      playerHp: 1000,
      playerMp: 1000,
      revivesRemaining: 0,
      maxCombo: 0,
      counterCount: 0,
      backAttackCount: 0,
      groggyBreaks: 0,
      hitsTaken: 0,
      collectedGold: 0,
      collectedCoals: 0,
      collectedGear: [],
      rngState: { combat: 1, loot: 1, vfx: 1 },
      elapsedTicks: 10,
      savedAtIso: new Date().toISOString(),
    };
    const planResume = resolveArenaReplayPlan(wrongResume, world, core);
    expect(planResume.canPlay).toBe(false);
    expect(planResume.playReason).toContain('续玩快照');
  });

  it('rejects malformed profileSnapshot.inventory, null inputFrames entries, and mismatched resumeSnapshot dungeon/difficulty/character without throwing', () => {
    // 1. Missing profileSnapshot.inventory
    const noInventory = structuredClone(liveRecord);
    delete (noInventory.profileSnapshot as unknown as Record<string, unknown>).inventory;
    const planNoInv = resolveArenaReplayPlan(noInventory, world, core);
    expect(planNoInv.canPlay).toBe(false);
    expect(planNoInv.canVerify).toBe(false);
    expect(planNoInv.playReason).toContain('inventory');
    const verNoInv = verifyArenaReplayDeterminism(core, noInventory, world);
    expect(verNoInv).toMatchObject({
      status: 'unverifiable',
      bitExactMatch: false,
      matchesLiveMatch: false,
    });
    expect(verNoInv.reason).toContain('inventory');

    // 2. Corrupted inputFrames containing null / invalid tuples
    const nullFrame = structuredClone(liveRecord);
    (nullFrame as unknown as { inputFrames: unknown[] }).inputFrames = [null];
    const planNullFrame = resolveArenaReplayPlan(nullFrame, world, core);
    expect(planNullFrame.canPlay).toBe(false);
    expect(planNullFrame.canVerify).toBe(false);
    expect(planNullFrame.playReason).toContain('inputFrames[0]');
    expect(() => new ArenaInputTape(nullFrame)).toThrow(/inputFrames\[0\]/);
    const verNullFrame = verifyArenaReplayDeterminism(core, nullFrame, world);
    expect(verNullFrame).toMatchObject({
      status: 'unverifiable',
      bitExactMatch: false,
      matchesLiveMatch: false,
    });

    // 3. resumeSnapshot dungeonId / currentRoomCoord / difficulty / characterId mismatch
    const makeValidResume = () => ({
      schemaVersion: 2 as const,
      runId: 'run_resume_check',
      characterId: liveRecord.profileSnapshot!.characterId,
      jobId: liveRecord.profileSnapshot!.jobId,
      seed: liveRecord.seed,
      dungeonId: buildArenaMatchDungeon(liveRecord.tier).id,
      dungeonName: '岑岳武道馆',
      difficulty: liveRecord.difficulty ?? ('expert' as const),
      mode: 'arena' as const,
      arenaTier: liveRecord.tier,
      currentRoomCoord: '0_0',
      clearedRoomCoords: [] as string[],
      playerHp: 1000,
      playerMp: 1000,
      revivesRemaining: 0,
      maxCombo: 0,
      counterCount: 0,
      backAttackCount: 0,
      groggyBreaks: 0,
      hitsTaken: 0,
      collectedGold: 0,
      collectedCoals: 0,
      collectedGear: [],
      rngState: { combat: 1, loot: 1, vfx: 1 },
      elapsedTicks: 10,
      savedAtIso: new Date().toISOString(),
    });

    const badDungeon = structuredClone(liveRecord);
    badDungeon.resumeSnapshot = { ...makeValidResume(), dungeonId: 'lorien_1' };
    expect(resolveArenaReplayPlan(badDungeon, world, core).canPlay).toBe(false);
    const verBadDungeon = verifyArenaReplayDeterminism(core, badDungeon, world);
    expect(verBadDungeon.status).toBe('unverifiable');
    expect(verBadDungeon.reason).toContain('lorien_1');

    const badRoom = structuredClone(liveRecord);
    badRoom.resumeSnapshot = { ...makeValidResume(), currentRoomCoord: '9_9' };
    expect(verifyArenaReplayDeterminism(core, badRoom, world).status).toBe('unverifiable');

    const badDiff = structuredClone(liveRecord);
    badDiff.resumeSnapshot = { ...makeValidResume(), difficulty: 'king' };
    expect(verifyArenaReplayDeterminism(core, badDiff, world).status).toBe('unverifiable');

    const badChar = structuredClone(liveRecord);
    badChar.resumeSnapshot = { ...makeValidResume(), characterId: 'other_char_99' };
    expect(verifyArenaReplayDeterminism(core, badChar, world).status).toBe('unverifiable');
  });

  it('reports mismatched with exact diff fields when hash, damage, or maxCombo is altered', () => {
    const badHash = structuredClone(liveRecord);
    badHash.finalStateHash = 'deadbeef';
    const resHash = verifyArenaReplayDeterminism(core, badHash, world);
    expect(resHash.status).toBe('mismatched');
    expect(resHash.crossHzMatch).toBe(true);
    expect(resHash.matchesLiveMatch).toBe(false);
    expect(resHash.bitExactMatch).toBe(false);
    expect(resHash.diffs?.some((d) => d.includes('哈希'))).toBe(true);

    const badDmg = structuredClone(liveRecord);
    badDmg.liveTotalDamage = liveRecord.liveTotalDamage! + 1;
    const resDmg = verifyArenaReplayDeterminism(core, badDmg, world);
    expect(resDmg.status).toBe('mismatched');
    expect(resDmg.crossHzMatch).toBe(true);
    expect(resDmg.matchesLiveMatch).toBe(false);
    expect(resDmg.bitExactMatch).toBe(false);
    expect(resDmg.diffs?.some((d) => d.includes('伤害'))).toBe(true);

    const badCombo = structuredClone(liveRecord);
    badCombo.liveMaxCombo = liveRecord.liveMaxCombo! + 3;
    const resCombo = verifyArenaReplayDeterminism(core, badCombo, world);
    expect(resCombo.status).toBe('mismatched');
    expect(resCombo.crossHzMatch).toBe(true);
    expect(resCombo.matchesLiveMatch).toBe(false);
    expect(resCombo.bitExactMatch).toBe(false);
    expect(resCombo.diffs?.some((d) => d.includes('连击'))).toBe(true);
  });

  it('allows playback with an evidence notice but returns unverifiable when live comparison fields are missing', () => {
    const missingEvidenceCases: Array<{
      label: string;
      mutate: (r: ArenaReplayRecord) => void;
    }> = [
      { label: 'finalStateHash', mutate: (r) => { r.finalStateHash = ''; } },
      { label: 'liveTotalDamage', mutate: (r) => { delete r.liveTotalDamage; } },
      { label: 'liveMaxCombo', mutate: (r) => { delete r.liveMaxCombo; } },
    ];

    for (const c of missingEvidenceCases) {
      const rec = structuredClone(liveRecord);
      c.mutate(rec);
      const plan = resolveArenaReplayPlan(rec, world, core);
      expect(plan.mode).toBe('arena_dungeon');
      expect(plan.canPlay).toBe(true);
      expect(plan.canVerify).toBe(false);
      expect(plan.evidenceNotice).toContain(c.label);
      // Playback engine construction still succeeds
      const eng = createArenaPlayback(core, world, rec);
      expect(eng.isReplayPlayback).toBe(true);

      const verified = verifyArenaReplayDeterminism(core, rec, world);
      expect(verified.status).toBe('unverifiable');
      expect(verified.matchesLiveMatch).toBe(false);
      expect(verified.bitExactMatch).toBe(false);
      expect(verified.reason).toContain(c.label);
    }
  });

  it('treats legacy records without replayMode as ambiguous and unverifiable', () => {
    const legacy = structuredClone(liveRecord);
    delete legacy.replayMode;
    const plan = resolveArenaReplayPlan(legacy, world, core);
    expect(plan.mode).toBeNull();
    expect(plan.canPlay).toBe(false);
    expect(plan.canVerify).toBe(false);

    const out = verifyArenaReplayDeterminism(core, legacy, world);
    expect(out.status).toBe('unverifiable');
    expect(out.matchesLiveMatch).toBe(false);
    expect(out.bitExactMatch).toBe(false);
  });

  it('verifies dojo_sim demos across Hz without claiming live-match agreement and preserves backfill', () => {
    const sample = buildSampleArenaReplay(core, 'striker', 1, 20261209);
    expect(sample.finalStateHash).toBeTruthy();
    expect(sample.liveTotalDamage).toBeGreaterThan(0);

    const plan = resolveArenaReplayPlan(sample, world, core);
    expect(plan).toMatchObject({ mode: 'dojo_sim', canPlay: true, canVerify: true });
    expect(() => createDojoPlayback(core, sample)).not.toThrow();

    const verified = verifyArenaReplayDeterminism(core, sample);
    expect(verified).toMatchObject({
      status: 'matched',
      mode: 'dojo_sim',
      bitExactMatch: true,
      crossHzMatch: true,
      matchesLiveMatch: false,
      hash60Hz: sample.finalStateHash,
      hash144Hz: sample.finalStateHash,
      totalDamage: sample.liveTotalDamage,
      maxCombo: sample.liveMaxCombo,
    });

    const tamperedSample = structuredClone(sample);
    tamperedSample.finalStateHash = '00000000';
    const tamperedOut = verifyArenaReplayDeterminism(core, tamperedSample);
    expect(tamperedOut.status).toBe('mismatched');
    expect(tamperedOut.bitExactMatch).toBe(false);
    expect(tamperedOut.matchesLiveMatch).toBe(false);
  });

  it('never applies the 60..1800 dojo clamp to arena_dungeon input tapes', () => {
    const longArena = structuredClone(liveRecord);
    longArena.durationTicks = 2400;
    delete longArena.profileSnapshot;
    const arenaTape = new ArenaInputTape(longArena);
    expect(arenaTape.mode).toBe('arena_dungeon');
    expect(arenaTape.total).toBe(2400);

    const sample = buildSampleArenaReplay(core, 'weapon_master', 1, 20261209);
    sample.durationTicks = 2400;
    expect(new ArenaInputTape(sample).total).toBe(1800);
    sample.durationTicks = 20;
    expect(new ArenaInputTape(sample).total).toBe(60);
  });

  it('verifies historical and current arena replays on both sides of the rank rebalance', () => {
    for (const rules of [15, 16, 17, 31, 32] as const) {
      const rec = recordElementalistMatch(rules);
      const out = verifyArenaReplayDeterminism(core, rec, world);
      expect(out.status).toBe('matched');
      expect(out.matchesLiveMatch).toBe(true);
      expect(out.bitExactMatch).toBe(true);
    }
  });
});
