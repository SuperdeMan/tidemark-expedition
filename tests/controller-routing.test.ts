import { describe, expect, it } from 'vitest';
import {
  createFocusInputMachineState,
  pickPrimaryGamepadSample,
  resetMachineOnLayerOrBlur,
  resolveActiveOwnershipLayer,
  stepFocusInputMachine,
  type GamepadSampleSnapshot,
  type InputOwnershipLayer,
} from '../src/ui/focusNavigation';
import {
  appendCodePointsSafe,
  backspaceCodePointSafe,
  decodeUnicodeHexCodePoint,
} from '../src/ui/VirtualKeyboardModal';

function pad(deviceId: string, overrides: Partial<GamepadSampleSnapshot> = {}): GamepadSampleSnapshot {
  return {
    deviceId,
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

describe('B4-24 & B4-27 · Input Ownership Priority, Multi-Gamepad Isolation & Offline VKB Text Rules', () => {
  it('routes input strictly to the highest visible ownership layer', () => {
    expect(resolveActiveOwnershipLayer(new Set<InputOwnershipLayer>(['active-menu', 'canvas']))).toBe('active-menu');
    expect(resolveActiveOwnershipLayer(new Set<InputOwnershipLayer>(['active-menu', 'pause-settings-replay']))).toBe(
      'pause-settings-replay',
    );
    expect(resolveActiveOwnershipLayer(new Set<InputOwnershipLayer>(['active-menu', 'modal-vkb']))).toBe('modal-vkb');
    expect(
      resolveActiveOwnershipLayer(new Set<InputOwnershipLayer>(['active-menu', 'modal-vkb', 'save-block'])),
    ).toBe('save-block');
  });

  it('suppresses held Confirm on device plug-in / layer entry, prevents repeat on Confirm/Back, and isolates 2 gamepads', () => {
    const st = createFocusInputMachineState();
    // Plugging in controller while holding Confirm NEVER triggers confirm!
    expect(stepFocusInputMachine(st, pad('0-xbox', { confirm: true }), 100, true)).toEqual([]);
    expect(stepFocusInputMachine(st, pad('0-xbox', { confirm: true }), 200, true)).toEqual([]);
    // Release clears entry gate
    expect(stepFocusInputMachine(st, pad('0-xbox', { confirm: false }), 250, true)).toEqual([]);
    // Fresh Confirm fires ONCE and NEVER repeats even when held for 1000ms!
    expect(stepFocusInputMachine(st, pad('0-xbox', { confirm: true }), 300, true)).toEqual([{ type: 'confirm' }]);
    expect(stepFocusInputMachine(st, pad('0-xbox', { confirm: true }), 900, true)).toEqual([]);
    expect(stepFocusInputMachine(st, pad('0-xbox', { confirm: true }), 1400, true)).toEqual([]);

    // Layer change / blur resets repeat and blocks held input until release
    resetMachineOnLayerOrBlur(st, true);
    expect(stepFocusInputMachine(st, pad('0-xbox', { confirm: true }), 1450, true)).toEqual([]);

    // Disconnect clears active device cleanly
    expect(stepFocusInputMachine(st, null, 1500, true)).toEqual([]);
    expect(st.activeDeviceId).toBeNull();

    // Two gamepads connected: picks explicitly active controller cleanly without mixing states!
    const p0 = pad('0-xbox', { axisX: 0.1 }); // minor stick drift
    const p1 = pad('1-dual', { confirm: true }); // explicit action on pad 1
    expect(pickPrimaryGamepadSample([p0, p1], '0-xbox')?.deviceId).toBe('1-dual');
  });

  it('supports offline Chinese & arbitrary Unicode hex text entry ("剑岚", "流光", "霜月7") + surrogate-pair-safe backspace', () => {
    let text = '';
    text = appendCodePointsSafe(text, '剑', 16);
    text = appendCodePointsSafe(text, '岚', 16);
    expect(text).toBe('剑岚');

    let name2 = appendCodePointsSafe('', '流光', 16);
    expect(name2).toBe('流光');
    name2 = backspaceCodePointSafe(name2);
    expect(name2).toBe('流');

    let name3 = appendCodePointsSafe('', '霜月7', 16);
    expect(name3).toBe('霜月7');

    // Arbitrary offline Unicode hex codepoint entry (e.g. 661F -> 星, 9F99 -> 龙, invalid rejected!)
    expect(decodeUnicodeHexCodePoint('661F')).toBe('星');
    expect(decodeUnicodeHexCodePoint('9f99')).toBe('龙');
    expect(decodeUnicodeHexCodePoint('D800')).toBeNull(); // rejects lone surrogate!
    expect(decodeUnicodeHexCodePoint('ZZZ')).toBeNull();

    // Surrogate-pair emoji backspace removes the entire codepoint cleanly (never leaves broken half-surrogate!)
    const emojiStr = appendCodePointsSafe('霜月', '🔥', 16);
    expect(backspaceCodePointSafe(emojiStr)).toBe('霜月');

    // Max length strictly capped at 16 code points
    const capped = appendCodePointsSafe('一二三四五六七八九十一二三四五', '六七八', 16);
    expect(Array.from(capped)).toHaveLength(16);
    expect(capped).toBe('一二三四五六七八九十一二三四五六');
  });
});
