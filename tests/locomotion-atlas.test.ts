import { describe, expect, it } from 'vitest';
import { CLASSIC_T0_JOBS } from '@core/index';
import {
  LOCOMOTION_SHEET_SPEC,
  clearLoggedLocomotionFallbacks,
  getClassicT0LocomotionCoverage,
  getLoggedLocomotionFallbacks,
  getValidatedLocomotionSheet,
  resolveLocomotionFrame,
  validateLocomotionJobSheet,
  type LocomotionTableSnapshot,
} from '@render/locomotionAtlas';

describe('C2a · Frozen Locomotion Frame Contract, Validation & Graceful Fallback', () => {
  it('validates all 20 classic T0 jobs (400 cells) with exact 4x5 layout, foot anchors, >=2px border, and mirror symmetry', () => {
    const cov = getClassicT0LocomotionCoverage();
    expect(cov.covered).toHaveLength(20);
    expect(cov.missing).toHaveLength(0);
    expect(cov.totalFrames).toBe(400);
    for (const job of CLASSIC_T0_JOBS) {
      const { sheet, fallbackReason } = getValidatedLocomotionSheet(job);
      expect(fallbackReason, job).toBeNull();
      expect(sheet, job).not.toBeNull();
      expect(validateLocomotionJobSheet(sheet!).valid).toBe(true);
    }
  });

  it('selects distance-driven walk/run frames, velocity-driven jump/fall frames, progress getup, and mirrored grips', () => {
    const walkR = resolveLocomotionFrame(
      'weapon_master',
      { state: 'walk', distanceTravelledPx: 56, facing: 1, vz: 0, z: 0, downedTicks: 0, downDurationTicks: 34, quickReboundTicks: 0, hitstopFrozen: false },
      true,
    );
    const walkL = resolveLocomotionFrame(
      'weapon_master',
      { state: 'walk', distanceTravelledPx: 56, facing: -1, vz: 0, z: 0, downedTicks: 0, downDurationTicks: 34, quickReboundTicks: 0, hitstopFrozen: false },
      true,
    );
    expect(walkR.useLocomotionSheet).toBe(true);
    expect(walkR.phase).toBe('walk');
    expect(walkR.frameIndex).toBe(2);
    expect(walkL.frameIndex).toBe(2); // Keeps support foot phase on facing flip!
    expect(walkL.gripWorldOffset.x).toBe(-walkR.gripWorldOffset.x);

    const runF = resolveLocomotionFrame(
      'striker',
      { state: 'dash', distanceTravelledPx: 72, facing: 1, vz: 0, z: 0, downedTicks: 0, downDurationTicks: 34, quickReboundTicks: 0, hitstopFrozen: false },
      true,
    );
    expect(runF.phase).toBe('run');
    expect(runF.frameIndex).toBe(8);
    expect(runF.offHandWorldOffset).toBeDefined();

    const jumpF = resolveLocomotionFrame(
      'ranger',
      { state: 'jump', distanceTravelledPx: 0, facing: 1, vz: 300, z: 20, downedTicks: 0, downDurationTicks: 34, quickReboundTicks: 0, hitstopFrozen: false },
      true,
    );
    expect(jumpF.phase).toBe('jump');
    expect(jumpF.frameIndex).toBe(12);

    const fallF = resolveLocomotionFrame(
      'elementalist',
      { state: 'jump', distanceTravelledPx: 0, facing: 1, vz: -120, z: 80, downedTicks: 0, downDurationTicks: 34, quickReboundTicks: 0, hitstopFrozen: false },
      true,
    );
    expect(fallF.phase).toBe('fall');
    expect(fallF.frameIndex).toBe(14);

    const getupF = resolveLocomotionFrame(
      'weapon_master',
      { state: 'quick_rebound', distanceTravelledPx: 0, facing: 1, vz: 0, z: 0, downedTicks: 0, downDurationTicks: 34, quickReboundTicks: 8, hitstopFrozen: false },
      true,
    );
    expect(getupF.phase).toBe('getup');
    expect(getupF.frameIndex).toBe(18);
  });

  it('falls back cleanly to legacy frames on corrupted socket tables or unpackaged sheets and logs once', () => {
    clearLoggedLocomotionFallbacks();
    const { sheet } = getValidatedLocomotionSheet('weapon_master');
    const broken = structuredClone(sheet!);
    // Corrupt bounds to violate 2px transparent border
    (broken.frames[0] as unknown as { bounds: number[] }).bounds = [0, 0, LOCOMOTION_SHEET_SPEC.cellWidth, 136];
    const badTable: LocomotionTableSnapshot = { version: 1, sheets: { weapon_master: broken } };

    const res1 = resolveLocomotionFrame(
      'weapon_master',
      { state: 'walk', distanceTravelledPx: 10, facing: 1, vz: 0, z: 0, downedTicks: 0, downDurationTicks: 34, quickReboundTicks: 0, hitstopFrozen: false },
      true,
      badTable,
    );
    expect(res1.useLocomotionSheet).toBe(false);
    expect(res1.phase).toBe('legacy');
    expect(res1.fallbackReason).toContain('bounds_clipped');
    expect(getLoggedLocomotionFallbacks().size).toBe(1);

    // Unpackaged sheet also falls back without throwing
    const resUnpackaged = resolveLocomotionFrame(
      'weapon_master',
      { state: 'walk', distanceTravelledPx: 10, facing: 1, vz: 0, z: 0, downedTicks: 0, downDurationTicks: 34, quickReboundTicks: 0, hitstopFrozen: false },
      false,
    );
    expect(resUnpackaged.useLocomotionSheet).toBe(false);
    expect(resUnpackaged.fallbackReason).toBe('sheet_not_packaged');
  });
});
