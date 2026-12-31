export type FocusDirection = 'up' | 'down' | 'left' | 'right';

/** B4-24: Authoritative input ownership priority stack (highest priority first!). */
export type InputOwnershipLayer =
  | 'save-block'
  | 'modal-vkb'
  | 'pause-settings-replay'
  | 'active-menu'
  | 'canvas'
  | 'background';

export const OWNERSHIP_PRIORITY: readonly InputOwnershipLayer[] = [
  'save-block',
  'modal-vkb',
  'pause-settings-replay',
  'active-menu',
  'canvas',
  'background',
] as const;

export const STICK_ACTIVATE_THRESHOLD = 0.55;
export const STICK_RELEASE_THRESHOLD = 0.35;
export const REPEAT_INITIAL_DELAY_MS = 350;
export const REPEAT_INTERVAL_MS = 100;

export interface Rect2D {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FocusCandidate {
  id: string;
  rect: Rect2D;
  order: number;
  /** True for destructive/confirm-delete buttons so grid end-of-row navigation won't jump onto them accidentally. */
  danger?: boolean;
  /** Optional explicit grid coordinates for regular grids. */
  row?: number;
  col?: number;
  /** Optional logical zone (e.g. 'nav' vs 'content'). */
  zone?: string;
}

export interface GamepadSampleSnapshot {
  deviceId: string;
  connected: boolean;
  /** Left stick X in [-1, 1], right positive. */
  axisX: number;
  /** Left stick Y in [-1, 1], down positive. */
  axisY: number;
  dpadUp: boolean;
  dpadDown: boolean;
  dpadLeft: boolean;
  dpadRight: boolean;
  confirm: boolean; // A / Cross
  back: boolean; // B / Circle
  actionX: boolean; // X / Square
  actionY: boolean; // Y / Triangle
  lb: boolean; // LB / L1
  rb: boolean; // RB / R1
  lt: boolean;
  rt: boolean;
  start: boolean;
}

export type MenuPadCommand =
  | { type: 'move'; dir: FocusDirection; isRepeat: boolean }
  | { type: 'confirm' }
  | { type: 'back' }
  | { type: 'actionX' }
  | { type: 'actionY' }
  | { type: 'pagePrev' }
  | { type: 'pageNext' }
  | { type: 'start' };

export interface FocusInputMachineState {
  activeDeviceId: string | null;
  lockedAxis: 'x' | 'y' | null;
  activeDir: FocusDirection | null;
  heldDir: FocusDirection | null;
  nextRepeatAtMs: number;
  waitingReleaseOnEntry: boolean;
  prevConfirm: boolean;
  prevBack: boolean;
  prevActionX: boolean;
  prevActionY: boolean;
  prevLb: boolean;
  prevRb: boolean;
  prevStart: boolean;
}

export function createFocusInputMachineState(): FocusInputMachineState {
  return {
    activeDeviceId: null,
    lockedAxis: null,
    activeDir: null,
    heldDir: null,
    nextRepeatAtMs: 0,
    waitingReleaseOnEntry: false,
    prevConfirm: false,
    prevBack: false,
    prevActionX: false,
    prevActionY: false,
    prevLb: false,
    prevRb: false,
    prevStart: false,
  };
}

/** Resolve which layer currently owns input from a set of active visible layers. */
export function resolveActiveOwnershipLayer(visibleLayers: ReadonlySet<InputOwnershipLayer>): InputOwnershipLayer {
  for (const layer of OWNERSHIP_PRIORITY) {
    if (visibleLayers.has(layer)) return layer;
  }
  return 'background';
}

/** Reset repeat timers & wait for physical release when entering a new layer, losing focus, or disconnecting. */
export function resetMachineOnLayerOrBlur(st: FocusInputMachineState, waitForRelease = true): void {
  st.heldDir = null;
  st.activeDir = null;
  st.lockedAxis = null;
  st.nextRepeatAtMs = 0;
  st.waitingReleaseOnEntry = waitForRelease;
}

/** Pick the active gamepad deterministically (never mixes buttons/modifiers across two controllers!). */
export function pickPrimaryGamepadSample(
  samples: readonly GamepadSampleSnapshot[],
  currentDeviceId: string | null,
): GamepadSampleSnapshot | null {
  const connected = samples.filter((s) => s.connected);
  if (connected.length === 0) return null;

  const hasExplicitInput = (s: GamepadSampleSnapshot) =>
    s.confirm ||
    s.back ||
    s.actionX ||
    s.actionY ||
    s.lb ||
    s.rb ||
    s.start ||
    s.dpadUp ||
    s.dpadDown ||
    s.dpadLeft ||
    s.dpadRight ||
    Math.abs(s.axisX) >= STICK_ACTIVATE_THRESHOLD ||
    Math.abs(s.axisY) >= STICK_ACTIVATE_THRESHOLD;

  // Any explicit press on another device promotes that device cleanly (no mixed inputs!)
  const explicitlyActive = connected.find((s) => s.deviceId !== currentDeviceId && hasExplicitInput(s));
  if (explicitlyActive) return explicitlyActive;

  if (currentDeviceId) {
    const existing = connected.find((s) => s.deviceId === currentDeviceId);
    if (existing) return existing;
  }
  return connected[0]!;
}

/**
 * Sample directional axis with D-pad priority, opposing-direction cancel, 0.55/0.35 deadzone hysteresis,
 * and diagonal axis lock (B4-24).
 */
export function resolveDirectionWithHysteresis(
  st: FocusInputMachineState,
  sample: GamepadSampleSnapshot,
): FocusDirection | null {
  // 1. D-pad strictly overrides left stick; opposing D-pad keys cancel cleanly!
  const dpX = (sample.dpadRight ? 1 : 0) - (sample.dpadLeft ? 1 : 0);
  const dpY = (sample.dpadDown ? 1 : 0) - (sample.dpadUp ? 1 : 0);
  if (dpX !== 0 || dpY !== 0) {
    if (dpY !== 0 && dpX === 0) return dpY < 0 ? 'up' : 'down';
    if (dpX !== 0 && dpY === 0) return dpX < 0 ? 'left' : 'right';
    // Diagonal D-pad keeps locked axis if present, else vertical
    if (st.lockedAxis === 'x') return dpX < 0 ? 'left' : 'right';
    return dpY < 0 ? 'up' : 'down';
  }
  if ((sample.dpadLeft && sample.dpadRight) || (sample.dpadUp && sample.dpadDown)) {
    return null;
  }

  // 2. Left stick with 0.55 activate / 0.35 release deadzone & axis hysteresis lock!
  const ax = sample.axisX;
  const ay = sample.axisY;
  const absX = Math.abs(ax);
  const absY = Math.abs(ay);

  if (st.activeDir !== null && st.lockedAxis !== null) {
    if (st.lockedAxis === 'x') {
      if (absX >= STICK_RELEASE_THRESHOLD) {
        return ax < 0 ? 'left' : 'right';
      }
      st.lockedAxis = null;
    } else {
      if (absY >= STICK_RELEASE_THRESHOLD) {
        return ay < 0 ? 'up' : 'down';
      }
      st.lockedAxis = null;
    }
  }

  if (absX < STICK_ACTIVATE_THRESHOLD && absY < STICK_ACTIVATE_THRESHOLD) {
    st.lockedAxis = null;
    return null;
  }

  if (absX >= absY) {
    st.lockedAxis = 'x';
    return ax < 0 ? 'left' : 'right';
  }
  st.lockedAxis = 'y';
  return ay < 0 ? 'up' : 'down';
}

/**
 * Step the menu gamepad state machine at fixed timestamp `nowMs`.
 * - Suppresses held buttons on initial connection or layer transition until physical release!
 * - Caps repeat to AT MOST ONE step per sample even after a multi-second frame stall!
 * - Confirm / Back / X / Y / LB / RB / Start NEVER repeat (rising-edge only!).
 */
export function stepFocusInputMachine(
  st: FocusInputMachineState,
  sample: GamepadSampleSnapshot | null,
  nowMs: number,
  allowDirRepeat: boolean,
): MenuPadCommand[] {
  const cmds: MenuPadCommand[] = [];
  if (!sample || !sample.connected) {
    st.activeDeviceId = null;
    resetMachineOnLayerOrBlur(st, true);
    st.prevConfirm = false;
    st.prevBack = false;
    st.prevActionX = false;
    st.prevActionY = false;
    st.prevLb = false;
    st.prevRb = false;
    st.prevStart = false;
    return cmds;
  }

  // First time seeing this device: record held state without firing rising edges (prevents held-A auto-create!)
  if (st.activeDeviceId !== sample.deviceId) {
    st.activeDeviceId = sample.deviceId;
    st.lockedAxis = null;
    st.activeDir = null;
    st.heldDir = null;
    st.nextRepeatAtMs = 0;
    st.waitingReleaseOnEntry = true;
    st.prevConfirm = sample.confirm;
    st.prevBack = sample.back;
    st.prevActionX = sample.actionX;
    st.prevActionY = sample.actionY;
    st.prevLb = sample.lb;
    st.prevRb = sample.rb;
    st.prevStart = sample.start;
    return cmds;
  }

  const dir = resolveDirectionWithHysteresis(st, sample);

  // Entry release gate: wait until confirm/back & direction return to neutral before accepting fresh presses!
  if (st.waitingReleaseOnEntry) {
    const anyHeld =
      sample.confirm ||
      sample.back ||
      sample.actionX ||
      sample.actionY ||
      sample.lb ||
      sample.rb ||
      sample.start ||
      dir !== null;
    st.prevConfirm = sample.confirm;
    st.prevBack = sample.back;
    st.prevActionX = sample.actionX;
    st.prevActionY = sample.actionY;
    st.prevLb = sample.lb;
    st.prevRb = sample.rb;
    st.prevStart = sample.start;
    if (!anyHeld) {
      st.waitingReleaseOnEntry = false;
    }
    return cmds;
  }

  // Rising-edge-only non-repeatable face & shoulder actions
  const edgeConfirm = sample.confirm && !st.prevConfirm;
  const edgeBack = sample.back && !st.prevBack;
  const edgeX = sample.actionX && !st.prevActionX;
  const edgeY = sample.actionY && !st.prevActionY;
  const edgeLb = sample.lb && !st.prevLb;
  const edgeRb = sample.rb && !st.prevRb;
  const edgeStart = sample.start && !st.prevStart;

  st.prevConfirm = sample.confirm;
  st.prevBack = sample.back;
  st.prevActionX = sample.actionX;
  st.prevActionY = sample.actionY;
  st.prevLb = sample.lb;
  st.prevRb = sample.rb;
  st.prevStart = sample.start;

  if (edgeBack) {
    cmds.push({ type: 'back' });
    return cmds;
  }
  if (edgeConfirm) {
    cmds.push({ type: 'confirm' });
    return cmds;
  }
  if (edgeX) cmds.push({ type: 'actionX' });
  if (edgeY) cmds.push({ type: 'actionY' });
  if (edgeLb && !edgeRb) cmds.push({ type: 'pagePrev' });
  if (edgeRb && !edgeLb) cmds.push({ type: 'pageNext' });
  if (edgeStart) cmds.push({ type: 'start' });

  // Directional navigation with 350ms initial delay, 100ms repeat, 1-step-per-sample stall cap!
  if (dir === null) {
    st.activeDir = null;
    st.heldDir = null;
    st.nextRepeatAtMs = 0;
  } else if (dir !== st.heldDir) {
    // Fresh direction press OR reversal resets hold timer and fires immediately once!
    st.activeDir = dir;
    st.heldDir = dir;
    st.nextRepeatAtMs = nowMs + REPEAT_INITIAL_DELAY_MS;
    cmds.push({ type: 'move', dir, isRepeat: false });
  } else if (allowDirRepeat && nowMs >= st.nextRepeatAtMs) {
    // Strictly ONE repeat step per sample even if a frame stalled for 2000ms!
    st.nextRepeatAtMs = nowMs + REPEAT_INTERVAL_MS;
    cmds.push({ type: 'move', dir, isRepeat: true });
  }

  return cmds;
}

/**
 * B4-25: 2D Spatial Focus Candidate Algorithm (pure, browserless, deterministic):
 * 1. Filters candidates strictly in the direction's half-plane.
 * 2. Strongly prioritizes candidates with perpendicular projection overlap.
 * 3. Compares forward edge distance, then lateral center offset, then non-danger safety, then stable order.
 * 4. Returns null if no valid candidate exists (stay in place — never jumps off-grid onto a danger button!).
 */
export function selectSpatialFocusCandidate(
  current: FocusCandidate,
  candidates: readonly FocusCandidate[],
  dir: FocusDirection,
): FocusCandidate | null {
  const curCx = current.rect.left + current.rect.width / 2;
  const curCy = current.rect.top + current.rect.height / 2;
  const curRight = current.rect.left + current.rect.width;
  const curBottom = current.rect.top + current.rect.height;

  interface Scored {
    cand: FocusCandidate;
    hasOverlap: boolean;
    forwardDist: number;
    lateralOffset: number;
    dangerPenalty: number;
  }

  const scored: Scored[] = [];
  for (const cand of candidates) {
    if (cand.id === current.id) continue;
    const r = cand.rect;
    if (r.width <= 0 || r.height <= 0) continue;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const right = r.left + r.width;
    const bottom = r.top + r.height;

    // 1. Half-plane filter (strict center progression along chosen direction!)
    let forwardDist = 0;
    let hasOverlap = false;
    let lateralOffset = 0;

    if (dir === 'right') {
      if (cx <= curCx + 1) continue;
      forwardDist = Math.max(0, r.left - curRight);
      const overlapStart = Math.max(current.rect.top, r.top);
      const overlapEnd = Math.min(curBottom, bottom);
      hasOverlap = overlapEnd > overlapStart;
      lateralOffset = Math.abs(cy - curCy);
    } else if (dir === 'left') {
      if (cx >= curCx - 1) continue;
      forwardDist = Math.max(0, current.rect.left - right);
      const overlapStart = Math.max(current.rect.top, r.top);
      const overlapEnd = Math.min(curBottom, bottom);
      hasOverlap = overlapEnd > overlapStart;
      lateralOffset = Math.abs(cy - curCy);
    } else if (dir === 'down') {
      if (cy <= curCy + 1) continue;
      forwardDist = Math.max(0, r.top - curBottom);
      const overlapStart = Math.max(current.rect.left, r.left);
      const overlapEnd = Math.min(curRight, right);
      hasOverlap = overlapEnd > overlapStart;
      lateralOffset = Math.abs(cx - curCx);
    } else {
      if (cy >= curCy - 1) continue;
      forwardDist = Math.max(0, current.rect.top - bottom);
      const overlapStart = Math.max(current.rect.left, r.left);
      const overlapEnd = Math.min(curRight, right);
      hasOverlap = overlapEnd > overlapStart;
      lateralOffset = Math.abs(cx - curCx);
    }

    // Prevent jumping sideways off the end of a non-danger grid directly onto a non-overlapping danger button!
    if (cand.danger && !hasOverlap && current.zone === cand.zone) {
      continue;
    }

    scored.push({
      cand,
      hasOverlap,
      forwardDist,
      lateralOffset,
      dangerPenalty: cand.danger ? 1 : 0,
    });
  }

  if (scored.length === 0) return null;

  scored.sort((a, b) => {
    if (a.hasOverlap !== b.hasOverlap) return a.hasOverlap ? -1 : 1;
    if (Math.abs(a.forwardDist - b.forwardDist) > 2) return a.forwardDist - b.forwardDist;
    if (Math.abs(a.lateralOffset - b.lateralOffset) > 2) return a.lateralOffset - b.lateralOffset;
    if (a.dangerPenalty !== b.dangerPenalty) return a.dangerPenalty - b.dangerPenalty;
    return a.cand.order - b.cand.order;
  });

  return scored[0]!.cand;
}

/**
 * B4-25: Resolve deterministic fallback focus ID when the previously focused item disappears
 * (e.g. dismantled item, closed dialog): same row next -> previous -> container default/first!
 */
export function resolveFallbackFocusId(
  previousOrderIds: readonly string[],
  removedId: string,
  currentAvailableIds: readonly string[],
  defaultId?: string,
): string | null {
  if (currentAvailableIds.length === 0) return null;
  const availSet = new Set(currentAvailableIds);
  if (availSet.has(removedId)) return removedId;

  const oldIdx = previousOrderIds.indexOf(removedId);
  if (oldIdx >= 0) {
    // 1. Prefer next available item in original order
    for (let i = oldIdx + 1; i < previousOrderIds.length; i++) {
      if (availSet.has(previousOrderIds[i]!)) return previousOrderIds[i]!;
    }
    // 2. Otherwise previous available item in original order
    for (let i = oldIdx - 1; i >= 0; i--) {
      if (availSet.has(previousOrderIds[i]!)) return previousOrderIds[i]!;
    }
  }
  if (defaultId && availSet.has(defaultId)) return defaultId;
  return currentAvailableIds[0]!;
}
