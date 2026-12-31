import { describe, expect, it } from 'vitest';
import {
  DUAL_KEYBOARD_P1_ZONE,
  DUAL_KEYBOARD_P2_ZONE,
  DuelSeatClaimManager,
  buildGamepadConnectionToken,
  createEmptyDuelInput,
  decodeDuelInputMask,
  encodeDuelInputMask,
  mirrorDuelInputMask,
  validateDualKeyboardZones,
} from '@core/index';

describe('C4-37 · Local 2P Duel Dual-Device Claim, Anti-Double-Confirm & Strict Seat Isolation', () => {
  it('validates default dual-keyboard zones as 100% disjoint and rejects overlapping key zones', () => {
    const ok = validateDualKeyboardZones(DUAL_KEYBOARD_P1_ZONE, DUAL_KEYBOARD_P2_ZONE);
    expect(ok.valid).toBe(true);
    expect(ok.collisions).toEqual([]);

    const bad = validateDualKeyboardZones(DUAL_KEYBOARD_P1_ZONE, {
      ...DUAL_KEYBOARD_P2_ZONE,
      attack: DUAL_KEYBOARD_P1_ZONE.attack,
    });
    expect(bad.valid).toBe(false);
    expect(bad.collisions).toContain(DUAL_KEYBOARD_P1_ZONE.attack);
  });

  it('distinguishes identical gamepad models by connection token, blocks single-device double-confirm, and supports side swap', () => {
    const padTokenA = buildGamepadConnectionToken({
      sessionNonce: 1,
      connectedAtMs: 1000,
      deviceId: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
    });
    const padTokenB = buildGamepadConnectionToken({
      sessionNonce: 2,
      connectedAtMs: 1050,
      deviceId: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
    });
    expect(padTokenA).not.toBe(padTokenB);

    const mgr = new DuelSeatClaimManager();
    expect(mgr.claimSeat(1, 'gamepad', padTokenA, '1P Xbox Pad').ok).toBe(true);
    // Same device CANNOT claim Seat 2!
    const dupClaim = mgr.claimSeat(2, 'gamepad', padTokenA, 'Sneaky P2');
    expect(dupClaim.ok).toBe(false);
    expect(dupClaim.reason).toBe('same_device_cannot_claim_both_seats');

    expect(mgr.claimSeat(2, 'gamepad', padTokenB, '2P Xbox Pad').ok).toBe(true);
    // Seat 1's device CANNOT confirm Seat 2!
    const cheatConfirm = mgr.confirmSeat(2, padTokenA);
    expect(cheatConfirm.ok).toBe(false);
    expect(cheatConfirm.reason).toBe('same_device_cannot_claim_both_seats');

    expect(mgr.confirmSeat(1, padTokenA).ok).toBe(true);
    expect(mgr.areBothSeatsReady()).toBe(false);
    expect(mgr.confirmSeat(2, padTokenB).ok).toBe(true);
    expect(mgr.areBothSeatsReady()).toBe(true);

    // Side swap swaps owning tokens cleanly
    mgr.swapSides();
    expect(mgr.seat1?.deviceToken).toBe(padTokenB);
    expect(mgr.seat2?.deviceToken).toBe(padTokenA);
  });

  it('strictly isolates seats on 3rd device plug-in, focus loss, and disconnect with zero cross-seat leakage', () => {
    const mgr = new DuelSeatClaimManager();
    mgr.claimSeat(1, 'gamepad', 'tok_p1', 'Pad 1');
    mgr.claimSeat(2, 'gamepad', 'tok_p2', 'Pad 2');
    mgr.confirmSeat(1, 'tok_p1');
    mgr.confirmSeat(2, 'tok_p2');

    const atkInput = { ...createEmptyDuelInput(), right: true, attack: true };
    expect(mgr.routeInputByDeviceToken('tok_p1', atkInput).seat).toBe(1);
    expect(mgr.routeInputByDeviceToken('tok_p2', atkInput).seat).toBe(2);
    // Unassigned 3rd gamepad NEVER leaks to either seat!
    expect(mgr.routeInputByDeviceToken('tok_third_pad', atkInput).seat).toBeNull();

    // Focus loss freezes both seats cleanly
    mgr.handleWindowBlur();
    expect(mgr.routeInputByDeviceToken('tok_p1', atkInput).seat).toBeNull();
    expect(mgr.routeInputByDeviceToken('tok_p2', atkInput).seat).toBeNull();
    mgr.handleWindowFocus();
    expect(mgr.routeInputByDeviceToken('tok_p1', atkInput).seat).toBe(1);

    // Disconnect P2 freezes BOTH seats until P2 reclaims & confirms!
    expect(mgr.handleDeviceDisconnect('tok_p2')).toBe(2);
    expect(mgr.areBothSeatsReady()).toBe(false);
    expect(mgr.routeInputByDeviceToken('tok_p1', atkInput).seat).toBeNull();

    // Round-trip & mirror check on 13-bit mask
    const mask = encodeDuelInputMask({ ...createEmptyDuelInput(), right: true, grab: true, slotF: true });
    expect(decodeDuelInputMask(mask).right).toBe(true);
    expect(decodeDuelInputMask(mask).grab).toBe(true);
    const mirrored = decodeDuelInputMask(mirrorDuelInputMask(mask));
    expect(mirrored.left).toBe(true);
    expect(mirrored.right).toBe(false);
    expect(mirrored.grab).toBe(true);
  });
});
