import { CLASSIC_T0_JOBS, type PlayableJobId } from '@core/progression';
import type { ActionState, Facing } from '@core/types';
import rawSockets from '@data/art/locomotion-sockets.json';
import extendedSockets from '@data/art/extended-locomotion.json';
import identities from '@data/art/identity-sockets.json';
import { resolveJobLocomotionUrls } from './artRegistry';

export const LOCOMOTION_SHEET_SPEC = {
  cols: 4,
  rows: 5,
  frameCount: 20,
  cellWidth: 192,
  cellHeight: 136,
  sheetWidth: 768,
  sheetHeight: 680,
  footX: 96,
  footY: 126,
  safeBorderPx: 2,
  maxFootJitterPx: 1,
  maxGripErrorPx: 2,
} as const;

export type LocomotionPhaseKind = 'walk' | 'run' | 'jump' | 'fall' | 'getup';

export interface LocomotionFrameSocket {
  readonly index: number;
  readonly phase: LocomotionPhaseKind;
  readonly foot: readonly [number, number];
  readonly grip: readonly [number, number];
  readonly offHand?: readonly [number, number];
  readonly weaponAngle: number;
  readonly coat: boolean;
  readonly bounds: readonly [number, number, number, number]; // [xMin, yMin, xMax, yMax] inside 192x136
}

export interface LocomotionJobSheet {
  readonly job: PlayableJobId;
  readonly sheet: string;
  readonly coatSheet: string;
  readonly twoHanded: boolean;
  readonly frames: readonly LocomotionFrameSocket[];
}

export interface LocomotionValidationIssue {
  readonly job: string;
  readonly frameIndex?: number;
  readonly code:
    | 'wrong_frame_count'
    | 'wrong_index_order'
    | 'wrong_phase_slot'
    | 'foot_drift'
    | 'bounds_clipped'
    | 'missing_offhand'
    | 'duplicate_frame';
  readonly message: string;
}

export interface LocomotionValidationResult {
  readonly valid: boolean;
  readonly issues: readonly LocomotionValidationIssue[];
}

const EXPECTED_PHASE_BY_INDEX: readonly LocomotionPhaseKind[] = [
  'walk', 'walk', 'walk', 'walk', 'walk', 'walk', // 0-5
  'run', 'run', 'run', 'run', 'run', 'run',       // 6-11
  'jump', 'jump',                                  // 12-13
  'fall', 'fall',                                  // 14-15
  'getup', 'getup', 'getup', 'getup',              // 16-19
];

export function validateLocomotionJobSheet(entry: LocomotionJobSheet): LocomotionValidationResult {
  const issues: LocomotionValidationIssue[] = [];
  if (!Array.isArray(entry.frames) || entry.frames.length !== LOCOMOTION_SHEET_SPEC.frameCount) {
    issues.push({
      job: entry.job,
      code: 'wrong_frame_count',
      message: `Expected ${LOCOMOTION_SHEET_SPEC.frameCount} frames, got ${entry.frames?.length ?? 0}`,
    });
    return { valid: false, issues };
  }

  const seenFingerprints = new Map<string, number>();
  for (let i = 0; i < LOCOMOTION_SHEET_SPEC.frameCount; i++) {
    const f = entry.frames[i]!;
    if (f.index !== i) {
      issues.push({ job: entry.job, frameIndex: i, code: 'wrong_index_order', message: `Frame ${i} has index ${f.index}` });
    }
    if (f.phase !== EXPECTED_PHASE_BY_INDEX[i]) {
      issues.push({
        job: entry.job,
        frameIndex: i,
        code: 'wrong_phase_slot',
        message: `Frame ${i} expected phase ${EXPECTED_PHASE_BY_INDEX[i]}, got ${f.phase}`,
      });
    }
    const [fx, fy] = f.foot;
    if (
      Math.abs(fx - LOCOMOTION_SHEET_SPEC.footX) > LOCOMOTION_SHEET_SPEC.maxFootJitterPx ||
      Math.abs(fy - LOCOMOTION_SHEET_SPEC.footY) > LOCOMOTION_SHEET_SPEC.maxFootJitterPx
    ) {
      issues.push({
        job: entry.job,
        frameIndex: i,
        code: 'foot_drift',
        message: `Foot (${fx},${fy}) exceeds ±${LOCOMOTION_SHEET_SPEC.maxFootJitterPx}px of (${LOCOMOTION_SHEET_SPEC.footX},${LOCOMOTION_SHEET_SPEC.footY})`,
      });
    }
    const [x0, y0, x1, y1] = f.bounds;
    const pad = LOCOMOTION_SHEET_SPEC.safeBorderPx;
    if (
      x0 < pad ||
      y0 < pad ||
      x1 > LOCOMOTION_SHEET_SPEC.cellWidth - pad ||
      y1 > LOCOMOTION_SHEET_SPEC.cellHeight - pad ||
      x1 <= x0 ||
      y1 <= y0
    ) {
      issues.push({
        job: entry.job,
        frameIndex: i,
        code: 'bounds_clipped',
        message: `Bounds [${x0},${y0},${x1},${y1}] violate ${pad}px transparent border in ${LOCOMOTION_SHEET_SPEC.cellWidth}x${LOCOMOTION_SHEET_SPEC.cellHeight}`,
      });
    }
    // Verify mirrored bounds stay strictly inside cell too!
    const mirX0 = LOCOMOTION_SHEET_SPEC.cellWidth - x1;
    const mirX1 = LOCOMOTION_SHEET_SPEC.cellWidth - x0;
    if (mirX0 < pad || mirX1 > LOCOMOTION_SHEET_SPEC.cellWidth - pad) {
      issues.push({
        job: entry.job,
        frameIndex: i,
        code: 'bounds_clipped',
        message: `Mirrored bounds [${mirX0},${mirX1}] violate ${pad}px border`,
      });
    }
    if (entry.twoHanded && !f.offHand) {
      issues.push({
        job: entry.job,
        frameIndex: i,
        code: 'missing_offhand',
        message: `Two-handed job ${entry.job} missing offHand on frame ${i}`,
      });
    }
    const fp = `${f.phase}:${f.grip[0]},${f.grip[1]}:${f.weaponAngle}:${x0},${y0},${x1},${y1}`;
    const prevIdx = seenFingerprints.get(fp);
    if (prevIdx !== undefined && prevIdx === i - 1) {
      issues.push({
        job: entry.job,
        frameIndex: i,
        code: 'duplicate_frame',
        message: `Consecutive duplicate locomotion pose at frames ${prevIdx} and ${i}`,
      });
    }
    seenFingerprints.set(fp, i);
  }
  return { valid: issues.length === 0, issues };
}

export interface LocomotionTableSnapshot {
  readonly version: number;
  readonly sheets: Readonly<Record<string, LocomotionJobSheet>>;
}

const motionSources = { ...rawSockets.sheets, ...extendedSockets.sheets, ...identities.motion };
const parsedTable = {
  version: rawSockets.version,
  sheets:Object.fromEntries(Object.entries(motionSources).map(([id,record])=>{
    const urls=resolveJobLocomotionUrls(id as PlayableJobId);
    return [id,{...record,sheet:urls.body.slice(1),coatSheet:urls.coat.slice(1)}];
  })),
} as unknown as LocomotionTableSnapshot;
const fallbackReasonsLogged = new Map<string, string>();

export function getValidatedLocomotionSheet(
  job: string,
  customTable?: LocomotionTableSnapshot,
): { sheet: LocomotionJobSheet | null; fallbackReason: string | null } {
  const table = customTable ?? parsedTable;
  const entry = table.sheets[job];
  if (!entry) {
    return { sheet: null, fallbackReason: 'not_in_locomotion_table' };
  }
  const check = validateLocomotionJobSheet(entry);
  if (!check.valid) {
    const reason = check.issues.map((i) => `${i.code}@${i.frameIndex ?? 'all'}`).join(';');
    if (!fallbackReasonsLogged.has(job)) {
      fallbackReasonsLogged.set(job, reason);
    }
    return { sheet: null, fallbackReason: reason };
  }
  return { sheet: entry, fallbackReason: null };
}

export function getLoggedLocomotionFallbacks(): ReadonlyMap<string, string> {
  return fallbackReasonsLogged;
}

export function clearLoggedLocomotionFallbacks(): void {
  fallbackReasonsLogged.clear();
}

export function getClassicT0LocomotionCoverage(): {
  covered: PlayableJobId[];
  missing: PlayableJobId[];
  totalFrames: number;
} {
  const covered: PlayableJobId[] = [];
  const missing: PlayableJobId[] = [];
  for (const job of CLASSIC_T0_JOBS) {
    const res = getValidatedLocomotionSheet(job);
    if (res.sheet) covered.push(job);
    else missing.push(job);
  }
  return { covered, missing, totalFrames: covered.length * LOCOMOTION_SHEET_SPEC.frameCount };
}

export interface LocomotionSampleInput {
  readonly state: ActionState;
  readonly distanceTravelledPx: number;
  readonly facing: Facing;
  readonly vz: number;
  readonly z: number;
  readonly downedTicks: number;
  readonly downDurationTicks: number;
  readonly quickReboundTicks: number;
  readonly hitstopFrozen: boolean;
}

export interface LocomotionResolvedFrame {
  readonly useLocomotionSheet: boolean;
  readonly frameIndex: number;
  readonly phase: LocomotionPhaseKind | 'legacy';
  readonly gripWorldOffset: { readonly x: number; readonly y: number };
  readonly offHandWorldOffset?: { readonly x: number; readonly y: number };
  readonly weaponAngle: number;
  readonly fallbackReason: string | null;
}

/**
 * C2-08: Pure locomotion frame resolver.
 * - Walk (0..5) & Run (6..11) advance strictly by accumulated ground travel distance (keeps support foot across facing flips!).
 * - Jump (12..13) & Fall (14..15) derive from vertical velocity & altitude.
 * - Getup (16..19) maps to existing downed/quick_rebound wakeup progress (never adds invuln frames!).
 * - Falls back cleanly to legacy actor frames when `hasPackagedSheet === false` or table fails validation.
 */
export function resolveLocomotionFrame(
  job: string,
  sample: LocomotionSampleInput,
  hasPackagedSheet: boolean,
  customTable?: LocomotionTableSnapshot,
): LocomotionResolvedFrame {
  const { sheet, fallbackReason } = getValidatedLocomotionSheet(job, customTable);
  if (!sheet || !hasPackagedSheet) {
    return {
      useLocomotionSheet: false,
      frameIndex: -1,
      phase: 'legacy',
      gripWorldOffset: { x: 0, y: 0 },
      weaponAngle: 0,
      fallbackReason: !sheet ? fallbackReason : 'sheet_not_packaged',
    };
  }

  let frameIndex = -1;
  let phase: LocomotionPhaseKind | 'legacy' = 'legacy';

  if (sample.state === 'walk') {
    const stepIdx = Math.floor(Math.max(0, sample.distanceTravelledPx) / 28) % 6;
    frameIndex = stepIdx;
    phase = 'walk';
  } else if (sample.state === 'dash') {
    const stepIdx = Math.floor(Math.max(0, sample.distanceTravelledPx) / 36) % 6;
    frameIndex = 6 + stepIdx;
    phase = 'run';
  } else if (sample.state === 'jump' || sample.z > 0) {
    if (sample.vz > 140) {
      frameIndex = 12;
      phase = 'jump';
    } else if (sample.vz > 0) {
      frameIndex = 13;
      phase = 'jump';
    } else if (sample.z > 45) {
      frameIndex = 14;
      phase = 'fall';
    } else {
      frameIndex = 15;
      phase = 'fall';
    }
  } else if (sample.state === 'quick_rebound') {
    const prog = Math.min(3, Math.floor(sample.quickReboundTicks / 4));
    frameIndex = 16 + prog;
    phase = 'getup';
  } else if (sample.state === 'downed' && sample.downedTicks >= Math.max(1, sample.downDurationTicks - 12)) {
    const remain = Math.max(0, sample.downDurationTicks - sample.downedTicks);
    const prog = Math.min(3, Math.floor((12 - remain) / 3));
    frameIndex = 16 + prog;
    phase = 'getup';
  }

  if (frameIndex < 0) {
    return {
      useLocomotionSheet: false,
      frameIndex: -1,
      phase: 'legacy',
      gripWorldOffset: { x: 0, y: 0 },
      weaponAngle: 0,
      fallbackReason: null,
    };
  }

  const sock = sheet.frames[frameIndex]!;
  return {
    useLocomotionSheet: true,
    frameIndex,
    phase,
    gripWorldOffset: {
      x: sock.grip[0] * sample.facing,
      y: sock.grip[1],
    },
    ...(sock.offHand
      ? {
          offHandWorldOffset: {
            x: sock.offHand[0] * sample.facing,
            y: sock.offHand[1],
          },
        }
      : {}),
    weaponAngle: sock.weaponAngle * sample.facing,
    fallbackReason: null,
  };
}
