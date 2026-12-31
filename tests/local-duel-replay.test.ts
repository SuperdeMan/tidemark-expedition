import { describe, expect, it } from 'vitest';
import {
  LOCAL_DUEL_REPLAY_FORMAT,
  createEmptyDuelInput,
  encodeDuelInputMask,
  loadM1CampaignData,
  loadValidatedGameData,
  mirrorLocalDuelReplayInputs,
  recordLocalDuelMatch,
  resolveArenaReplayPlan,
  validateLocalDuelReplay,
  verifyLocalDuelReplay,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyDuelInput();

describe('C4-39 · Local Duel Independent Replay Format (local_duel_v1), 30/60/120/144 Hz Determinism & Mirror Verification', () => {
  it('replays deterministically across 30/60/120/144 Hz, mirrors cleanly on seat swap, and is rejected by single-player Arena ladder', () => {
    const moveRight = encodeDuelInputMask({ ...EMPTY, right: true });
    const moveLeft = encodeDuelInputMask({ ...EMPTY, left: true });
    const rightAttack = encodeDuelInputMask({ ...EMPTY, right: true, slotA: true });
    const leftSkill = encodeDuelInputMask({ ...EMPTY, left: true, slotS: true });

    const rec = recordLocalDuelMatch({
      coreData,
      p1JobId: 'weapon_master',
      p2JobId: 'striker',
      seed: 43001,
      totalTicks: 180,
      seat1Script: [
        [0, moveRight],
        [45, rightAttack],
        [52, 0],
        [95, encodeDuelInputMask({ ...EMPTY, slotD: true })],
        [105, 0],
      ],
      seat2Script: [
        [0, moveLeft],
        [45, leftSkill],
        [54, 0],
        [100, encodeDuelInputMask({ ...EMPTY, attack: true })],
        [110, 0],
      ],
    });

    expect(rec.format).toBe(LOCAL_DUEL_REPLAY_FORMAT);
    expect(rec.segmentHashes.length).toBeGreaterThanOrEqual(2);

    // 1. Cross-Hz bit-exact determinism across 30 / 60 / 120 / 144 Hz!
    const verified = verifyLocalDuelReplay(coreData, rec);
    expect(verified.valid).toBe(true);
    expect(verified.deterministic).toBe(true);
    expect(verified.hashesByHz[30]).toBe(rec.finalStateHash);
    expect(verified.hashesByHz[60]).toBe(rec.finalStateHash);
    expect(verified.hashesByHz[120]).toBe(rec.finalStateHash);
    expect(verified.hashesByHz[144]).toBe(rec.finalStateHash);

    // 2. Seat-swap mirror verification yields exact swapped HP & winner!
    const mirroredInput = mirrorLocalDuelReplayInputs(rec);
    const mirroredRec = recordLocalDuelMatch({
      coreData,
      p1JobId: mirroredInput.p1JobId,
      p2JobId: mirroredInput.p2JobId,
      seed: rec.seed,
      totalTicks: rec.durationTicks,
      seat1Script: mirroredInput.seat1Script,
      seat2Script: mirroredInput.seat2Script,
      rules: rec.rules,
    });
    expect(mirroredRec.p1RemainingHp).toBe(rec.p2RemainingHp);
    expect(mirroredRec.p2RemainingHp).toBe(rec.p1RemainingHp);
    const expectedMirroredWinner =
      rec.winner === 'p1' ? 'p2' : rec.winner === 'p2' ? 'p1' : rec.winner;
    expect(mirroredRec.winner).toBe(expectedMirroredWinner);

    // 3. Single-player Arena replay loader STRICTLY REJECTS local_duel_v1!
    const ladderPlan = resolveArenaReplayPlan(rec as unknown as never, m1Data, coreData);
    expect(ladderPlan.canPlay).toBe(false);
    expect(ladderPlan.canVerify).toBe(false);
  });

  it('rejects missing seat, invalid mask, unknown rules version, non-monotonic ticks, and abnormal duration', () => {
    const validRec = recordLocalDuelMatch({
      coreData,
      p1JobId: 'ranger',
      p2JobId: 'ranger',
      seed: 43002,
      totalTicks: 60,
      seat1Script: [[0, 0]],
      seat2Script: [[0, 0]],
    });
    expect(validateLocalDuelReplay(validRec, coreData).valid).toBe(true);

    // Missing seat 2 inputs
    expect(validateLocalDuelReplay({ ...validRec, seat2Inputs: [] }, coreData).valid).toBe(false);
    // Out-of-range mask (bit 25)
    expect(validateLocalDuelReplay({ ...validRec, seat1Inputs: [[0, 1 << 25]] }, coreData).valid).toBe(false);
    // Unknown future rules version
    expect(validateLocalDuelReplay({ ...validRec, rules: 99 }, coreData).valid).toBe(false);
    // Abnormal duration (> 90s = 5400 ticks)
    expect(validateLocalDuelReplay({ ...validRec, durationTicks: 99999 }, coreData).valid).toBe(false);
    // Non-monotonic timestamps
    expect(
      validateLocalDuelReplay({ ...validRec, seat1Inputs: [[5, 0], [5, 1]] }, coreData).valid,
    ).toBe(false);
    // Bad format
    expect(validateLocalDuelReplay({ ...validRec, format: 'arena_dungeon' }, coreData).valid).toBe(false);
  });
});
