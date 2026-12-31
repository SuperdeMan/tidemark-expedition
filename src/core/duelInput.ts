export type DuelSeatNumber = 1 | 2;
export type DuelDeviceKind = 'keyboard_zone_1' | 'keyboard_zone_2' | 'gamepad';

export interface DuelKeyZone {
  readonly left: string;
  readonly right: string;
  readonly up: string;
  readonly down: string;
  readonly attack: string;
  readonly skillZ: string;
  readonly jump: string;
  readonly grab: string;
  readonly quickRebound: string;
  readonly slotA: string;
  readonly slotS: string;
  readonly slotD: string;
  readonly slotF: string;
  readonly pause: string;
}

export const DUAL_KEYBOARD_P1_ZONE: DuelKeyZone = Object.freeze({
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyW',
  down: 'KeyS',
  attack: 'KeyF',
  skillZ: 'KeyG',
  jump: 'Space',
  grab: 'KeyH',
  quickRebound: 'KeyC',
  slotA: 'KeyQ',
  slotS: 'KeyE',
  slotD: 'KeyR',
  slotF: 'KeyT',
  pause: 'Escape',
});

export const DUAL_KEYBOARD_P2_ZONE: DuelKeyZone = Object.freeze({
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  attack: 'KeyJ',
  skillZ: 'KeyK',
  jump: 'Numpad0',
  grab: 'KeyL',
  quickRebound: 'KeyM',
  slotA: 'KeyU',
  slotS: 'KeyI',
  slotD: 'KeyO',
  slotF: 'KeyP',
  pause: 'Backspace',
});

export interface DualKeyboardValidationResult {
  readonly valid: boolean;
  readonly collisions: readonly string[];
  readonly duplicateWithinP1: readonly string[];
  readonly duplicateWithinP2: readonly string[];
}

/**
 * C4-37: Verify two same-keyboard zones have ZERO key overlap and zero internal duplicates.
 */
export function validateDualKeyboardZones(
  p1: DuelKeyZone = DUAL_KEYBOARD_P1_ZONE,
  p2: DuelKeyZone = DUAL_KEYBOARD_P2_ZONE,
): DualKeyboardValidationResult {
  const seen1 = new Set<string>();
  const dup1: string[] = [];
  for (const code of Object.values(p1)) {
    if (seen1.has(code)) dup1.push(code);
    seen1.add(code);
  }
  const seen2 = new Set<string>();
  const dup2: string[] = [];
  for (const code of Object.values(p2)) {
    if (seen2.has(code)) dup2.push(code);
    seen2.add(code);
  }
  const collisions: string[] = [];
  for (const code of seen1) {
    if (seen2.has(code)) collisions.push(code);
  }
  return {
    valid: dup1.length === 0 && dup2.length === 0 && collisions.length === 0,
    collisions,
    duplicateWithinP1: dup1,
    duplicateWithinP2: dup2,
  };
}

/**
 * Derive a per-connection session token for a physical gamepad so two identical controllers
 * (same vendor/product `id`) are distinguished by live connection token rather than name or permanent slot index!
 */
export function buildGamepadConnectionToken(params: {
  sessionNonce: number;
  connectedAtMs: number;
  deviceId: string;
}): string {
  return `pad_tok_${params.sessionNonce}_${Math.floor(params.connectedAtMs)}_${params.deviceId.slice(0, 24)}`;
}

export interface DuelSeatClaim {
  readonly seat: DuelSeatNumber;
  readonly deviceKind: DuelDeviceKind;
  /** Unique connection/zone token: identical gamepad models get distinct connection tokens! */
  readonly deviceToken: string;
  readonly label: string;
  confirmed: boolean;
  connected: boolean;
}

export interface DuelSeatActionResult {
  readonly ok: boolean;
  readonly reason?:
    | 'same_device_cannot_claim_both_seats'
    | 'seat_not_claimed'
    | 'device_mismatch'
    | 'seat_disconnected'
    | 'keyboard_zones_overlap';
  readonly message?: string;
}

export interface DuelFighterInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
  skillZ: boolean;
  jump: boolean;
  grab: boolean;
  quickRebound: boolean;
  slotA: boolean;
  slotS: boolean;
  slotD: boolean;
  slotF: boolean;
}

export function createEmptyDuelInput(): DuelFighterInput {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    attack: false,
    skillZ: false,
    jump: false,
    grab: false,
    quickRebound: false,
    slotA: false,
    slotS: false,
    slotD: false,
    slotF: false,
  };
}

/** Encode a single seat's duel input into a strict 13-bit mask (bits 0..12). */
export const MAX_DUEL_INPUT_MASK = (1 << 13) - 1;

export function encodeDuelInputMask(inp: DuelFighterInput): number {
  let mask = 0;
  if (inp.left) mask |= 1 << 0;
  if (inp.right) mask |= 1 << 1;
  if (inp.up) mask |= 1 << 2;
  if (inp.down) mask |= 1 << 3;
  if (inp.attack) mask |= 1 << 4;
  if (inp.skillZ) mask |= 1 << 5;
  if (inp.jump) mask |= 1 << 6;
  if (inp.grab) mask |= 1 << 7;
  if (inp.quickRebound) mask |= 1 << 8;
  if (inp.slotA) mask |= 1 << 9;
  if (inp.slotS) mask |= 1 << 10;
  if (inp.slotD) mask |= 1 << 11;
  if (inp.slotF) mask |= 1 << 12;
  return mask;
}

export function decodeDuelInputMask(mask: number): DuelFighterInput {
  return {
    left: Boolean(mask & (1 << 0)),
    right: Boolean(mask & (1 << 1)),
    up: Boolean(mask & (1 << 2)),
    down: Boolean(mask & (1 << 3)),
    attack: Boolean(mask & (1 << 4)),
    skillZ: Boolean(mask & (1 << 5)),
    jump: Boolean(mask & (1 << 6)),
    grab: Boolean(mask & (1 << 7)),
    quickRebound: Boolean(mask & (1 << 8)),
    slotA: Boolean(mask & (1 << 9)),
    slotS: Boolean(mask & (1 << 10)),
    slotD: Boolean(mask & (1 << 11)),
    slotF: Boolean(mask & (1 << 12)),
  };
}

/** Mirror left <-> right bit for seat-swap symmetry verification! */
export function mirrorDuelInputMask(mask: number): number {
  const left = Boolean(mask & (1 << 0));
  const right = Boolean(mask & (1 << 1));
  let mirrored = mask & ~0b11;
  if (left) mirrored |= 1 << 1;
  if (right) mirrored |= 1 << 0;
  return mirrored;
}

/**
 * C4-37: Dual-seat device claim, anti-double-confirm, side-swap, and strict seat isolation controller.
 * - One person/device token can NEVER claim or confirm both seats!
 * - Third unassigned device, focus loss, keyboard takeover, or gamepad reorder NEVER leaks input to the other seat!
 * - Disconnecting either seat freezes BOTH seats until that exact seat reclaims & confirms!
 */
export class DuelSeatClaimManager {
  public seat1: DuelSeatClaim | null = null;
  public seat2: DuelSeatClaim | null = null;
  public frozenByDisconnectSeat: DuelSeatNumber | null = null;
  public frozenByFocusLoss = false;
  public p1Zone: DuelKeyZone = DUAL_KEYBOARD_P1_ZONE;
  public p2Zone: DuelKeyZone = DUAL_KEYBOARD_P2_ZONE;

  public claimSeat(
    seat: DuelSeatNumber,
    deviceKind: DuelDeviceKind,
    deviceToken: string,
    label: string,
  ): DuelSeatActionResult {
    const other = seat === 1 ? this.seat2 : this.seat1;
    if (other && other.deviceToken === deviceToken) {
      return {
        ok: false,
        reason: 'same_device_cannot_claim_both_seats',
        message: '同一设备不能同时认领 1P 与 2P 两个席位。',
      };
    }
    if (
      (deviceKind === 'keyboard_zone_1' && other?.deviceKind === 'keyboard_zone_2') ||
      (deviceKind === 'keyboard_zone_2' && other?.deviceKind === 'keyboard_zone_1')
    ) {
      const check = validateDualKeyboardZones(this.p1Zone, this.p2Zone);
      if (!check.valid) {
        return {
          ok: false,
          reason: 'keyboard_zones_overlap',
          message: `同键盘双区按键冲突：${check.collisions.join(', ')}`,
        };
      }
    }
    const claim: DuelSeatClaim = {
      seat,
      deviceKind,
      deviceToken,
      label,
      confirmed: false,
      connected: true,
    };
    if (seat === 1) this.seat1 = claim;
    else this.seat2 = claim;
    if (this.frozenByDisconnectSeat === seat) {
      this.frozenByDisconnectSeat = null;
    }
    return { ok: true };
  }

  public confirmSeat(seat: DuelSeatNumber, actorDeviceToken: string): DuelSeatActionResult {
    const claim = seat === 1 ? this.seat1 : this.seat2;
    const other = seat === 1 ? this.seat2 : this.seat1;
    if (!claim) {
      return { ok: false, reason: 'seat_not_claimed', message: `${seat}P 尚未认领输入设备。` };
    }
    if (!claim.connected) {
      return { ok: false, reason: 'seat_disconnected', message: `${seat}P 设备已断开，请先重新认领。` };
    }
    if (other && other.deviceToken === actorDeviceToken) {
      return {
        ok: false,
        reason: 'same_device_cannot_claim_both_seats',
        message: '单人或单一设备不能代为确认双席。',
      };
    }
    if (claim.deviceToken !== actorDeviceToken) {
      return {
        ok: false,
        reason: 'device_mismatch',
        message: `请使用已认领 ${seat}P 的输入设备按下确认键。`,
      };
    }
    claim.confirmed = true;
    return { ok: true };
  }

  public areBothSeatsReady(): boolean {
    return Boolean(
      this.seat1 &&
        this.seat2 &&
        this.seat1.connected &&
        this.seat2.connected &&
        this.seat1.confirmed &&
        this.seat2.confirmed &&
        this.seat1.deviceToken !== this.seat2.deviceToken &&
        this.frozenByDisconnectSeat === null &&
        !this.frozenByFocusLoss,
    );
  }

  public swapSides(): void {
    const prev1 = this.seat1;
    const prev2 = this.seat2;
    this.seat1 = prev2 ? { ...prev2, seat: 1 } : null;
    this.seat2 = prev1 ? { ...prev1, seat: 2 } : null;
    if (this.frozenByDisconnectSeat === 1) this.frozenByDisconnectSeat = 2;
    else if (this.frozenByDisconnectSeat === 2) this.frozenByDisconnectSeat = 1;
  }

  public handleDeviceDisconnect(deviceToken: string): DuelSeatNumber | null {
    if (this.seat1 && this.seat1.deviceToken === deviceToken) {
      this.seat1.connected = false;
      this.seat1.confirmed = false;
      // R18: Require BOTH seats to independently re-confirm after a disconnect recovery!
      if (this.seat2) this.seat2.confirmed = false;
      this.frozenByDisconnectSeat = 1;
      return 1;
    }
    if (this.seat2 && this.seat2.deviceToken === deviceToken) {
      this.seat2.connected = false;
      this.seat2.confirmed = false;
      // R18: Require BOTH seats to independently re-confirm after a disconnect recovery!
      if (this.seat1) this.seat1.confirmed = false;
      this.frozenByDisconnectSeat = 2;
      return 2;
    }
    return null;
  }

  public handleWindowBlur(): void {
    this.frozenByFocusLoss = true;
  }

  public handleWindowFocus(): void {
    this.frozenByFocusLoss = false;
  }

  /**
   * Route an incoming input packet strictly by owning `deviceToken`.
   * - Unassigned 3rd device / reordered slot / disconnected or unfocused state -> ignored (`seat: null`).
   * - NEVER leaks one seat's input into the other seat!
   */
  public routeInputByDeviceToken(
    deviceToken: string,
    input: DuelFighterInput,
  ): { seat: DuelSeatNumber | null; input: DuelFighterInput } {
    if (this.frozenByFocusLoss || this.frozenByDisconnectSeat !== null || !this.areBothSeatsReady()) {
      return { seat: null, input: createEmptyDuelInput() };
    }
    if (this.seat1 && this.seat1.connected && this.seat1.deviceToken === deviceToken) {
      return { seat: 1, input };
    }
    if (this.seat2 && this.seat2.connected && this.seat2.deviceToken === deviceToken) {
      return { seat: 2, input };
    }
    return { seat: null, input: createEmptyDuelInput() };
  }

  /** Read dual-keyboard held codes cleanly into isolated P1 & P2 DuelFighterInput snapshots. */
  public sampleDualKeyboard(pressedCodes: ReadonlySet<string>): {
    p1: DuelFighterInput;
    p2: DuelFighterInput;
  } {
    const readZone = (z: DuelKeyZone): DuelFighterInput => ({
      left: pressedCodes.has(z.left),
      right: pressedCodes.has(z.right),
      up: pressedCodes.has(z.up),
      down: pressedCodes.has(z.down),
      attack: pressedCodes.has(z.attack),
      skillZ: pressedCodes.has(z.skillZ),
      jump: pressedCodes.has(z.jump),
      grab: pressedCodes.has(z.grab),
      quickRebound: pressedCodes.has(z.quickRebound),
      slotA: pressedCodes.has(z.slotA),
      slotS: pressedCodes.has(z.slotS),
      slotD: pressedCodes.has(z.slotD),
      slotF: pressedCodes.has(z.slotF),
    });
    if (this.frozenByFocusLoss || this.frozenByDisconnectSeat !== null) {
      return { p1: createEmptyDuelInput(), p2: createEmptyDuelInput() };
    }
    return {
      p1: this.seat1?.deviceKind === 'keyboard_zone_1'
        ? readZone(this.p1Zone)
        : this.seat1?.deviceKind === 'keyboard_zone_2'
          ? readZone(this.p2Zone)
          : createEmptyDuelInput(),
      p2: this.seat2?.deviceKind === 'keyboard_zone_2'
        ? readZone(this.p2Zone)
        : this.seat2?.deviceKind === 'keyboard_zone_1'
          ? readZone(this.p1Zone)
          : createEmptyDuelInput(),
    };
  }
}
