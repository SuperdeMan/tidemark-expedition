import { FIXED_DT } from './physics';
import type { SimulationConfigData } from './simulation';
import {
  MAX_SUPPORTED_WEAPON_RULES,
  type ClassId,
  type WeaponRules,
} from './types';
import {
  MAX_DUEL_INPUT_MASK,
  decodeDuelInputMask,
  mirrorDuelInputMask,
} from './duelInput';
import {
  LOCAL_DUEL_ROUND_TICKS,
  LocalDuelEngine,
  type LocalDuelWinner,
} from './localDuel';

export const LOCAL_DUEL_REPLAY_FORMAT = 'local_duel_v1' as const;

export interface LocalDuelReplayRecord {
  readonly format: typeof LOCAL_DUEL_REPLAY_FORMAT;
  readonly rules: WeaponRules;
  readonly seed: number;
  readonly durationTicks: number;
  readonly seat1Template: { readonly jobId: ClassId; readonly displayName: string };
  readonly seat2Template: { readonly jobId: ClassId; readonly displayName: string };
  readonly seat1Inputs: ReadonlyArray<readonly [number, number]>;
  readonly seat2Inputs: ReadonlyArray<readonly [number, number]>;
  readonly segmentHashes: ReadonlyArray<{ readonly tick: number; readonly hash: string }>;
  readonly finalStateHash: string;
  readonly winner: LocalDuelWinner;
  readonly p1RemainingHp: number;
  readonly p2RemainingHp: number;
}

export interface LocalDuelReplayValidation {
  readonly valid: boolean;
  readonly reason?: string;
}

export function validateLocalDuelReplay(
  record: unknown,
  coreData?: SimulationConfigData,
): LocalDuelReplayValidation {
  if (!record || typeof record !== 'object') {
    return { valid: false, reason: '双人对战录像为空或损坏。' };
  }
  const r = record as Partial<LocalDuelReplayRecord>;
  if (r.format !== LOCAL_DUEL_REPLAY_FORMAT) {
    return { valid: false, reason: `不支持的录像格式：${String(r.format)}（需要 ${LOCAL_DUEL_REPLAY_FORMAT}）。` };
  }
  if (
    typeof r.rules !== 'number' ||
    !Number.isInteger(r.rules) ||
    r.rules < 29 ||
    r.rules > MAX_SUPPORTED_WEAPON_RULES
  ) {
    return { valid: false, reason: `非法或不兼容的双人录像规则版本：v${String(r.rules)}。` };
  }
  if (
    typeof r.durationTicks !== 'number' ||
    !Number.isInteger(r.durationTicks) ||
    r.durationTicks <= 0 ||
    r.durationTicks > LOCAL_DUEL_ROUND_TICKS
  ) {
    return { valid: false, reason: `异常的双人录像时长：${String(r.durationTicks)} 刻。` };
  }
  if (!r.seat1Template?.jobId || !r.seat2Template?.jobId) {
    return { valid: false, reason: '双人录像缺少 1P 或 2P 开局职业模板。' };
  }
  if (coreData) {
    if (!coreData.classPacks[r.seat1Template.jobId] || !coreData.classPacks[r.seat2Template.jobId]) {
      return { valid: false, reason: '双人录像包含未知职业 ID。' };
    }
  }
  const checkStream = (
    frames: ReadonlyArray<readonly [number, number]> | undefined,
    seatLabel: string,
  ): string | null => {
    if (!Array.isArray(frames) || frames.length === 0) {
      return `${seatLabel} 输入流缺失。`;
    }
    let prevTick = -1;
    for (const pair of frames) {
      if (!Array.isArray(pair) || pair.length !== 2) return `${seatLabel} 输入帧格式错误。`;
      const [t, mask] = pair;
      if (!Number.isInteger(t) || t < 0 || t <= prevTick || t >= r.durationTicks!) {
        return `${seatLabel} 输入帧时间戳不合法或非严格递增 (${String(t)})。`;
      }
      if (!Number.isInteger(mask) || mask < 0 || mask > MAX_DUEL_INPUT_MASK) {
        return `${seatLabel} 输入掩码越界 (${String(mask)})。`;
      }
      prevTick = t;
    }
    return null;
  };
  const err1 = checkStream(r.seat1Inputs, '1P');
  if (err1) return { valid: false, reason: err1 };
  const err2 = checkStream(r.seat2Inputs, '2P');
  if (err2) return { valid: false, reason: err2 };
  if (typeof r.finalStateHash !== 'string' || r.finalStateHash.length === 0) {
    return { valid: false, reason: '缺少最终状态摘要。' };
  }
  return { valid: true };
}

class DuelTapeCursor {
  private idx = 0;
  private mask = 0;
  constructor(private readonly frames: ReadonlyArray<readonly [number, number]>) {}
  read(tick: number): number {
    while (this.idx < this.frames.length && this.frames[this.idx]![0] <= tick) {
      this.mask = this.frames[this.idx]![1];
      this.idx += 1;
    }
    return this.mask;
  }
}

export function recordLocalDuelMatch(params: {
  coreData: SimulationConfigData;
  p1JobId: ClassId;
  p2JobId: ClassId;
  seed: number;
  totalTicks: number;
  seat1Script: ReadonlyArray<readonly [number, number]>;
  seat2Script: ReadonlyArray<readonly [number, number]>;
  rules?: WeaponRules;
  segmentIntervalTicks?: number;
}): LocalDuelReplayRecord {
  const eng = new LocalDuelEngine({
    coreData: params.coreData,
    p1JobId: params.p1JobId,
    p2JobId: params.p2JobId,
    seed: params.seed,
    weaponRules: params.rules,
  });
  const c1 = new DuelTapeCursor(params.seat1Script);
  const c2 = new DuelTapeCursor(params.seat2Script);
  const segStep = params.segmentIntervalTicks ?? 60;
  const segmentHashes: Array<{ tick: number; hash: string }> = [];
  for (let t = 0; t < params.totalTicks && !eng.isMatchOver(); t++) {
    eng.step(decodeDuelInputMask(c1.read(t)), decodeDuelInputMask(c2.read(t)));
    if (eng.tick % segStep === 0 || eng.isMatchOver()) {
      segmentHashes.push({ tick: eng.tick, hash: eng.computeStateHash() });
    }
  }
  return {
    format: LOCAL_DUEL_REPLAY_FORMAT,
    rules: eng.weaponRules,
    seed: eng.seed,
    durationTicks: eng.tick,
    seat1Template: { jobId: eng.p1.template.jobId, displayName: eng.p1.template.displayName },
    seat2Template: { jobId: eng.p2.template.jobId, displayName: eng.p2.template.displayName },
    seat1Inputs: eng.recordedSeat1Frames.map(([t, m]) => [t, m] as const),
    seat2Inputs: eng.recordedSeat2Frames.map(([t, m]) => [t, m] as const),
    segmentHashes,
    finalStateHash: eng.computeStateHash(),
    winner: eng.winner,
    p1RemainingHp: eng.p1.hp,
    p2RemainingHp: eng.p2.hp,
  };
}

export function mirrorLocalDuelReplayInputs(
  record: LocalDuelReplayRecord,
): {
  p1JobId: ClassId;
  p2JobId: ClassId;
  seat1Script: Array<readonly [number, number]>;
  seat2Script: Array<readonly [number, number]>;
} {
  return {
    p1JobId: record.seat2Template.jobId,
    p2JobId: record.seat1Template.jobId,
    seat1Script: record.seat2Inputs.map(([t, m]) => [t, mirrorDuelInputMask(m)] as const),
    seat2Script: record.seat1Inputs.map(([t, m]) => [t, mirrorDuelInputMask(m)] as const),
  };
}

export interface LocalDuelReplayVerifyResult {
  readonly valid: boolean;
  readonly deterministic: boolean;
  readonly hashesByHz: Readonly<Record<30 | 60 | 120 | 144, string>>;
  readonly p1Hp: number;
  readonly p2Hp: number;
  readonly winner: LocalDuelWinner;
  readonly reason?: string;
}

/**
 * Replay a `local_duel_v1` tape at 30 / 60 / 120 / 144 Hz fixed-step accumulators
 * and verify 100% bit-exact agreement with `record.finalStateHash` and all segment hashes!
 */
export function verifyLocalDuelReplay(
  coreData: SimulationConfigData,
  record: unknown,
): LocalDuelReplayVerifyResult {
  const emptyHashes = { 30: '', 60: '', 120: '', 144: '' } as const;
  const check = validateLocalDuelReplay(record, coreData);
  if (!check.valid) {
    return {
      valid: false,
      deterministic: false,
      hashesByHz: emptyHashes,
      p1Hp: 0,
      p2Hp: 0,
      winner: null,
      reason: check.reason,
    };
  }
  const rec = record as LocalDuelReplayRecord;
  const runAtHz = (hz: 30 | 60 | 120 | 144) => {
    const eng = new LocalDuelEngine({
      coreData,
      p1JobId: rec.seat1Template.jobId,
      p2JobId: rec.seat2Template.jobId,
      seed: rec.seed,
      weaponRules: rec.rules,
    });
    const c1 = new DuelTapeCursor(rec.seat1Inputs);
    const c2 = new DuelTapeCursor(rec.seat2Inputs);
    const dt = 1 / hz;
    let acc = 0;
    const segLookup = new Map(rec.segmentHashes.map((s) => [s.tick, s.hash]));
    let firstSegMismatch: string | undefined;
    while (eng.tick < rec.durationTicks && !eng.isMatchOver()) {
      acc += dt;
      while (acc >= FIXED_DT - 1e-9 && eng.tick < rec.durationTicks && !eng.isMatchOver()) {
        const t = eng.tick;
        eng.step(decodeDuelInputMask(c1.read(t)), decodeDuelInputMask(c2.read(t)));
        acc -= FIXED_DT;
        const expectedSeg = segLookup.get(eng.tick);
        if (expectedSeg !== undefined) {
          const actualSeg = eng.computeStateHash();
          if (actualSeg !== expectedSeg && !firstSegMismatch) {
            firstSegMismatch = `${hz}Hz 第 ${eng.tick} 刻分段摘要不一致 (${actualSeg} != ${expectedSeg})`;
          }
        }
      }
    }
    return {
      hash: eng.computeStateHash(),
      p1Hp: eng.p1.hp,
      p2Hp: eng.p2.hp,
      winner: eng.winner,
      firstSegMismatch,
    };
  };

  const r30 = runAtHz(30);
  const r60 = runAtHz(60);
  const r120 = runAtHz(120);
  const r144 = runAtHz(144);
  const hashesByHz = { 30: r30.hash, 60: r60.hash, 120: r120.hash, 144: r144.hash } as const;
  const segErr = r30.firstSegMismatch || r60.firstSegMismatch || r120.firstSegMismatch || r144.firstSegMismatch;
  const allMatch =
    !segErr &&
    r30.hash === rec.finalStateHash &&
    r60.hash === rec.finalStateHash &&
    r120.hash === rec.finalStateHash &&
    r144.hash === rec.finalStateHash &&
    r60.p1Hp === rec.p1RemainingHp &&
    r60.p2Hp === rec.p2RemainingHp &&
    r60.winner === rec.winner;

  return {
    valid: true,
    deterministic: allMatch,
    hashesByHz,
    p1Hp: r60.p1Hp,
    p2Hp: r60.p2Hp,
    winner: r60.winner,
    ...(allMatch ? {} : { reason: segErr ?? `最终摘要不匹配 (${r60.hash} != ${rec.finalStateHash})` }),
  };
}
