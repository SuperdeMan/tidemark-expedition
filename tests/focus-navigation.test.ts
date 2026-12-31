import { describe, expect, it } from 'vitest';
import {
  REPEAT_INITIAL_DELAY_MS,
  REPEAT_INTERVAL_MS,
  STICK_ACTIVATE_THRESHOLD,
  STICK_RELEASE_THRESHOLD,
  createFocusInputMachineState,
  resolveFallbackFocusId,
  selectSpatialFocusCandidate,
  stepFocusInputMachine,
  type FocusCandidate,
  type GamepadSampleSnapshot,
} from '../src/ui/focusNavigation';

function pad(overrides: Partial<GamepadSampleSnapshot> = {}): GamepadSampleSnapshot {
  return {
    deviceId: '0-xbox',
    connected: true,
    axisX: 0,
    axisY: 0,
    dpadUp: false,
    dpadDown: false,
    dpadLeft: false,
    dpadRight: false,
    confirm: false,
    back: false,
    actionX: false,
    actionY: false,
    lb: false,
    rb: false,
    lt: false,
    rt: false,
    start: false,
    ...overrides,
  };
}

describe('B4-24 & B4-25 · Stick Deadzone, Repeat Cadence, 2D Spatial Focus & Fallback Recovery', () => {
  it('enforces exact 0.55 activate / 0.35 release deadzone hysteresis, opposing D-pad cancel, and diagonal axis lock', () => {
    const st = createFocusInputMachineState();
    // Initial connection sample + neutral release clears entry gate
    expect(stepFocusInputMachine(st, pad(), 0, true)).toEqual([]);
    expect(stepFocusInputMachine(st, pad(), 16, true)).toEqual([]);

    // 0.54 does NOT activate stick (< 0.55)
    expect(stepFocusInputMachine(st, pad({ axisX: 0.54 }), 32, true)).toEqual([]);
    expect(STICK_ACTIVATE_THRESHOLD).toBe(0.55);
    expect(STICK_RELEASE_THRESHOLD).toBe(0.35);

    // 0.55 activates right immediately!
    expect(stepFocusInputMachine(st, pad({ axisX: 0.55 }), 48, true)).toEqual([
      { type: 'move', dir: 'right', isRepeat: false },
    ]);

    // Stays locked to X axis at 0.35 even when slight diagonal Y = 0.40 appears!
    expect(stepFocusInputMachine(st, pad({ axisX: 0.35, axisY: 0.40 }), 100, true)).toEqual([]);
    expect(st.lockedAxis).toBe('x');

    // Drops below 0.35 (0.34) -> releases!
    expect(stepFocusInputMachine(st, pad({ axisX: 0.34 }), 120, true)).toEqual([]);
    expect(st.activeDir).toBeNull();
    expect(st.lockedAxis).toBeNull();

    // Opposing D-pad left + right cancels cleanly to zero movement!
    expect(stepFocusInputMachine(st, pad({ dpadLeft: true, dpadRight: true }), 140, true)).toEqual([]);
  });

  it('enforces 350ms initial repeat, 100ms interval, direction-reversal reset, and 1-step-per-sample stall cap', () => {
    const st = createFocusInputMachineState();
    stepFocusInputMachine(st, pad(), 0, true);
    stepFocusInputMachine(st, pad(), 10, true);

    // Press down at t = 1000
    expect(stepFocusInputMachine(st, pad({ dpadDown: true }), 1000, true)).toEqual([
      { type: 'move', dir: 'down', isRepeat: false },
    ]);
    // t = 1349 (349ms elapsed) -> NO repeat yet!
    expect(stepFocusInputMachine(st, pad({ dpadDown: true }), 1000 + REPEAT_INITIAL_DELAY_MS - 1, true)).toEqual([]);
    // t = 1350 (350ms elapsed) -> 1st repeat!
    expect(stepFocusInputMachine(st, pad({ dpadDown: true }), 1000 + REPEAT_INITIAL_DELAY_MS, true)).toEqual([
      { type: 'move', dir: 'down', isRepeat: true },
    ]);
    // t = 1450 (+100ms) -> 2nd repeat!
    expect(stepFocusInputMachine(st, pad({ dpadDown: true }), 1000 + REPEAT_INITIAL_DELAY_MS + REPEAT_INTERVAL_MS, true)).toEqual([
      { type: 'move', dir: 'down', isRepeat: true },
    ]);
    // Huge frame stall (+2500ms) -> strictly AT MOST ONE step per sample!
    expect(stepFocusInputMachine(st, pad({ dpadDown: true }), 4000, true)).toEqual([
      { type: 'move', dir: 'down', isRepeat: true },
    ]);
    // Reversal to up resets timer and fires immediately once (not repeat)!
    expect(stepFocusInputMachine(st, pad({ dpadUp: true }), 4050, true)).toEqual([
      { type: 'move', dir: 'up', isRepeat: false },
    ]);
    expect(stepFocusInputMachine(st, pad({ dpadUp: true }), 4399, true)).toEqual([]);
  });

  it('selects 2D spatial focus candidates by half-plane + orthogonal overlap + edge distance + danger guard', () => {
    const grid: FocusCandidate[] = [
      { id: 'r0c0', order: 0, zone: 'content', rect: { left: 100, top: 100, width: 100, height: 40 } },
      { id: 'r0c1', order: 1, zone: 'content', rect: { left: 220, top: 100, width: 100, height: 40 } },
      { id: 'r1c0', order: 2, zone: 'content', rect: { left: 100, top: 160, width: 100, height: 40 } },
      { id: 'r1c1', order: 3, zone: 'content', rect: { left: 220, top: 160, width: 100, height: 40 } },
      // Dangerous button offset diagonally off the end of row 0 (no vertical overlap with row 0!)
      { id: 'delete_btn', order: 4, zone: 'content', danger: true, rect: { left: 360, top: 240, width: 100, height: 40 } },
    ];

    expect(selectSpatialFocusCandidate(grid[0]!, grid, 'right')?.id).toBe('r0c1');
    expect(selectSpatialFocusCandidate(grid[0]!, grid, 'down')?.id).toBe('r1c0');
    expect(selectSpatialFocusCandidate(grid[3]!, grid, 'up')?.id).toBe('r0c1');
    expect(selectSpatialFocusCandidate(grid[3]!, grid, 'left')?.id).toBe('r1c0');
    // Pressing right from end of row 0 MUST NOT jump onto non-overlapping danger button -> stays in place (null)!
    expect(selectSpatialFocusCandidate(grid[1]!, grid, 'right')).toBeNull();
  });

  it('resolves deterministic fallback focus when the focused item is removed (next -> prev -> default)', () => {
    const prevOrder = ['item_1', 'item_2', 'item_3', 'item_4'];
    // Remove middle item_2 -> selects item_3 (same row next)
    expect(resolveFallbackFocusId(prevOrder, 'item_2', ['item_1', 'item_3', 'item_4'])).toBe('item_3');
    // Remove last item_4 -> falls back to item_3 (previous)
    expect(resolveFallbackFocusId(prevOrder, 'item_4', ['item_1', 'item_2', 'item_3'])).toBe('item_3');
    // Remove all old items -> falls back to container default / first available
    expect(resolveFallbackFocusId(prevOrder, 'item_1', ['header_btn', 'other_btn'], 'header_btn')).toBe('header_btn');
  });
});
