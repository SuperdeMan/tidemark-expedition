import {
  CURRENT_WEAPON_RULES,
  type CommandButton,
  type CommandToken,
  type Facing,
  type InputHistoryEntry,
  type RawInputState,
  type RelativeDirection,
  type SkillDefinition,
  type WeaponRules,
} from './types';
import type { HotbarSlotKey, SkillDefinitionV36, WeaponRulesV36 } from './skillRoster';

/** V36 (WS-1 / bit 21): Extended RawInputState including dual-page hotbar toggle signal. */
export interface RawInputStateV36 extends RawInputState {
  hotbarPageToggle?: boolean;
}

export type CastInputSourceKind =
  | 'hotbar'
  | 'command'
  | 'basic_button'
  | 'transform_slot'
  | 'dk_chain_slot'
  | 'system_followup';

export interface ResolvedCastInputSource {
  readonly kind: CastInputSourceKind;
  /** Authoritative skill identity for cooldowns, costs, secondary triggers & attribution. */
  readonly skillId: string;
  /** Original skill definition slotKey: compatibility lookup only; NEVER read live hold state from it! */
  readonly originSlotKey: string;
  /** Real physical key pressed at cast start ('A'..'Y' | 'X' | 'Z' | 'Space' | 'C'). */
  readonly physicalKey: string;
  /** Hotbar page active at cast start (valid for hotbar / transform_slot / dk_chain_slot). */
  readonly page: 0 | 1 | null;
  /** Trigger button that completed a manual command cast (tracks hold/release for charge/channel/rekka). */
  readonly commandFinalButton?: CommandButton;
}

/** Single fixed quick-slot scan order across the whole codebase (eliminates Object.entries order divergence!). */
export const FIXED_SHORTCUT_SCAN_ORDER: readonly HotbarSlotKey[] = Object.freeze([
  'A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E', 'R', 'T', 'Y',
]);

/** Single-ownership latch from LB rising edge until full physical release (prevents RT+LB -> release RT mis-toggle). */
export type LbPressOwnership = 'none' | 'hotbar_toggle' | 'reset_chord';

export function encodeInputMaskV36(raw: RawInputStateV36, rules: WeaponRulesV36): number {
  let mask = 0;
  if (raw.left) mask |= 1 << 0;
  if (raw.right) mask |= 1 << 1;
  if (raw.up) mask |= 1 << 2;
  if (raw.down) mask |= 1 << 3;
  if (raw.attack) mask |= 1 << 4;
  if (raw.skillZ) mask |= 1 << 5;
  if (raw.jump) mask |= 1 << 6;
  if (raw.space) mask |= 1 << 7;
  FIXED_SHORTCUT_SCAN_ORDER.forEach((slotKey, idx) => {
    if (raw.quickSlots[slotKey]) mask |= 1 << (8 + idx);
  });
  if (raw.weaponRelease) mask |= 1 << 20;
  if (rules >= 36 && raw.hotbarPageToggle) mask |= 1 << 21;
  return mask;
}

export function decodeInputMaskV36(mask: number, rules: WeaponRulesV36): RawInputStateV36 {
  const raw: RawInputStateV36 = createEmptyRawInput();
  raw.left = Boolean(mask & (1 << 0));
  raw.right = Boolean(mask & (1 << 1));
  raw.up = Boolean(mask & (1 << 2));
  raw.down = Boolean(mask & (1 << 3));
  raw.attack = Boolean(mask & (1 << 4));
  raw.skillZ = Boolean(mask & (1 << 5));
  raw.jump = Boolean(mask & (1 << 6));
  raw.space = Boolean(mask & (1 << 7));
  FIXED_SHORTCUT_SCAN_ORDER.forEach((slotKey, idx) => {
    if (mask & (1 << (8 + idx))) raw.quickSlots[slotKey] = true;
  });
  if (mask & (1 << 20)) raw.weaponRelease = true;
  if (rules >= 36 && (mask & (1 << 21))) raw.hotbarPageToggle = true;
  return raw;
}

/** Check whether a real physical key ('A'..'Y' | 'X' | 'Z' | 'C' | 'Space') is currently held down. */
export function isPhysicalKeyDown(input: RawInputState, physicalKey: string): boolean {
  if (physicalKey === 'X') return Boolean(input.attack);
  if (physicalKey === 'Z') return Boolean(input.skillZ);
  if (physicalKey === 'C') return Boolean(input.jump);
  if (physicalKey === 'Space') return Boolean(input.space);
  return Boolean(input.quickSlots[physicalKey]);
}

/** Check whether a real physical key ('A'..'Y' | 'X' | 'Z' | 'C' | 'Space') had a rising edge this tick. */
export function isPhysicalKeyEdge(
  edges: {
    attack: boolean;
    skillZ: boolean;
    jump: boolean;
    space: boolean;
    slots: Record<string, boolean>;
  },
  physicalKey: string,
): boolean {
  if (physicalKey === 'X') return edges.attack;
  if (physicalKey === 'Z') return edges.skillZ;
  if (physicalKey === 'C') return edges.jump;
  if (physicalKey === 'Space') return edges.space;
  return Boolean(edges.slots[physicalKey]);
}

/** Return the authoritative physical key to track for hold/charge/channel/release on an active cast. */
export function getHoldTrackingKey(
  inputSource: ResolvedCastInputSource | null | undefined,
  fallbackSlotKey: string,
): string {
  if (!inputSource) return fallbackSlotKey;
  if (inputSource.kind === 'command' && inputSource.commandFinalButton) {
    return inputSource.commandFinalButton;
  }
  return inputSource.physicalKey;
}

export const COMMAND_WINDOW_TICKS = 20;
export const ADJACENT_TOKEN_MAX_GAP = 10;
// Four directions and a trigger can span four legal gaps. Do not expire
// the beginning of a valid sequence while the player is still typing it.
const FULL_COMMAND_WINDOW = 4 * ADJACENT_TOKEN_MAX_GAP;
const DIRECTION_TAP_TICKS = 4;
export const DOUBLE_TAP_DASH_GAP = 14;
export const PRE_INPUT_BUFFER_TICKS = 6;
export const AUTO_DASH_AXIS_THRESHOLD = 0.85;

export interface CommandDiscount {
  cdMult: number;
  mpMult: number;
  label: string;
}

/**
 * Exact Command Input Bonus Formula (FINAL-DESIGN.md §1.2):
 * 2 tokens: -2% CD / -3% MP
 * 3 tokens: -4% CD / -5% MP
 * 4+ tokens: -5% CD / -8% MP
 */
export function computeCommandDiscount(commandLength: number): CommandDiscount {
  if (commandLength >= 4) {
    return { cdMult: 0.95, mpMult: 0.92, label: '手搓奖励 -5%CD / -8%MP' };
  }
  if (commandLength === 3) {
    return { cdMult: 0.96, mpMult: 0.95, label: '手搓奖励 -4%CD / -5%MP' };
  }
  if (commandLength === 2) {
    return { cdMult: 0.98, mpMult: 0.97, label: '手搓奖励 -2%CD / -3%MP' };
  }
  return { cdMult: 1.0, mpMult: 1.0, label: '' };
}

export function createEmptyRawInput(): RawInputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    attack: false,
    skillZ: false,
    jump: false,
    space: false,
    quickSlots: {},
    gamepadRB: false,
    gamepadLT: false,
    pausePressed: false,
  };
}

export interface GamepadButtonsSnapshot {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  /** Optional analog stick X in [-1, 1] for single-player 60Hz auto-dash threshold. */
  axisX?: number;
  /** Optional single-player L3 (button 10) press to trigger dash sequence. */
  stickL3?: boolean;
  faceX: boolean; // Xbox X / PS Square
  faceY: boolean; // Xbox Y / PS Triangle
  faceA: boolean; // Xbox A / PS Cross
  faceB: boolean; // Xbox B / PS Circle
  utility?: boolean;
  /** Optional LB / L1 (button 4) state for V36 single-ownership latch vs RT+LB reset. */
  lb?: boolean;
  rb: boolean;
  lt: boolean;
  dpadLeft: boolean;
  dpadRight: boolean;
  dpadUp: boolean;
  dpadDown: boolean;
  start: boolean;
}

/** Merge keyboard and gamepad RawInputState cleanly without letting either erase the other's keys. */
export function mergeKeyboardAndGamepadInput(kb: RawInputState, gp: RawInputState): RawInputState {
  const quickSlots: Record<string, boolean> = { ...kb.quickSlots };
  for (const [k, v] of Object.entries(gp.quickSlots)) {
    if (v) quickSlots[k] = true;
  }
  const hotbarPageToggle = Boolean(kb.hotbarPageToggle || gp.hotbarPageToggle);
  return {
    weaponRelease: Boolean(kb.weaponRelease || gp.weaponRelease),
    ...(hotbarPageToggle ? { hotbarPageToggle: true } : {}),
    left: kb.left || gp.left,
    right: kb.right || gp.right,
    up: kb.up || gp.up,
    down: kb.down || gp.down,
    attack: kb.attack || gp.attack,
    skillZ: kb.skillZ || gp.skillZ,
    jump: kb.jump || gp.jump,
    space: kb.space || gp.space,
    quickSlots,
    gamepadRB: kb.gamepadRB || gp.gamepadRB,
    gamepadLT: kb.gamepadLT || gp.gamepadLT,
    pausePressed: kb.pausePressed || gp.pausePressed,
  };
}

export interface GamepadDashMeta {
  connected: boolean;
  blocked: boolean;
  axisX: number;
  stickL3: boolean;
  currentDashDir?: -1 | 0 | 1;
}

/**
 * V34 (ADR-1 / WS-B B0.1): Shared 60Hz single-player gamepad dash synthesizer.
 * Runs AFTER device merge and BEFORE replay mask recording so replays decode 21-bit masks directly
 * with zero secondary synthesis. Never overrides an active keyboard horizontal input.
 */
export class GamepadDashSynthesizer {
  private prevThreshDir: -1 | 0 | 1 = 0;
  private prevL3 = false;
  private prevOutDir: -1 | 0 | 1 = 0;
  private lastTapDir: -1 | 0 | 1 = 0;
  private lastTapTick = -999;
  private queue: Array<-1 | 0 | 1> = [];
  private queueDir: -1 | 0 | 1 = 0;

  public reset(): void {
    this.prevThreshDir = 0;
    this.prevL3 = false;
    this.prevOutDir = 0;
    this.lastTapDir = 0;
    this.lastTapTick = -999;
    this.queue = [];
    this.queueDir = 0;
  }

  public get pendingLength(): number {
    return this.queue.length;
  }

  public step(
    tick: number,
    kb: RawInputState,
    gp: RawInputState | null,
    meta?: GamepadDashMeta,
  ): RawInputState {
    const gpIn = gp ?? createEmptyRawInput();
    const merged = mergeKeyboardAndGamepadInput(kb, gpIn);
    if (!meta || !meta.connected || meta.blocked || !gp) {
      this.reset();
      return merged;
    }

    const kbConflict = kb.left && kb.right;
    const kbDir: -1 | 0 | 1 = kbConflict ? 0 : ((kb.right ? 1 : 0) - (kb.left ? 1 : 0)) as -1 | 0 | 1;
    const gpConflict = gpIn.left && gpIn.right;
    const gpDir: -1 | 0 | 1 = gpConflict ? 0 : ((gpIn.right ? 1 : 0) - (gpIn.left ? 1 : 0)) as -1 | 0 | 1;

    const threshDir: -1 | 0 | 1 =
      meta.axisX >= AUTO_DASH_AXIS_THRESHOLD
        ? 1
        : meta.axisX <= -AUTO_DASH_AXIS_THRESHOLD
          ? -1
          : 0;
    const crossedThreshold = threshDir !== 0 && threshDir !== this.prevThreshDir;
    const l3Edge = meta.stickL3 && !this.prevL3;
    this.prevThreshDir = threshDir;
    this.prevL3 = meta.stickL3;

    // Never override keyboard horizontal keys or opposing keyboard/pad conflicts.
    if (kbConflict || kbDir !== 0 || gpConflict) {
      this.queue = [];
      this.queueDir = 0;
      const outDir: -1 | 0 | 1 =
        merged.left && merged.right ? 0 : (((merged.right ? 1 : 0) - (merged.left ? 1 : 0)) as -1 | 0 | 1);
      if (outDir !== 0 && outDir !== this.prevOutDir) {
        this.lastTapDir = outDir;
        this.lastTapTick = tick;
      }
      this.prevOutDir = outDir;
      return merged;
    }

    // Cancel pending sequence if player reversed direction (even while holding L3) or released stick/dpad completely.
    if (
      this.queue.length > 0 &&
      (gpDir === -this.queueDir ||
        (gpDir !== this.queueDir && threshDir !== this.queueDir && !meta.stickL3))
    ) {
      this.queue = [];
      this.queueDir = 0;
    }

    const triggerDir: -1 | 0 | 1 = crossedThreshold
      ? threshDir
      : l3Edge
        ? gpDir !== 0
          ? gpDir
          : threshDir
        : 0;

    if (triggerDir !== 0 && meta.currentDashDir !== triggerDir) {
      if (this.queue.length === 0 || this.queueDir !== triggerDir) {
        const hasValidFirstTap =
          this.lastTapDir === triggerDir &&
          this.prevOutDir === triggerDir &&
          tick - this.lastTapTick <= DOUBLE_TAP_DASH_GAP - 2;
        if (hasValidFirstTap) {
          this.queue = [0, triggerDir];
        } else if (this.prevOutDir === triggerDir) {
          this.queue = [0, triggerDir, 0, triggerDir];
        } else {
          this.queue = [triggerDir, 0, triggerDir];
        }
        this.queueDir = triggerDir;
      }
    }

    let out = merged;
    if (this.queue.length > 0) {
      const stepDir = this.queue.shift()!;
      out = {
        ...merged,
        left: stepDir === -1,
        right: stepDir === 1,
      };
      if (this.queue.length === 0) {
        this.queueDir = 0;
      }
    }

    const outDir: -1 | 0 | 1 =
      out.left && out.right ? 0 : (((out.right ? 1 : 0) - (out.left ? 1 : 0)) as -1 | 0 | 1);
    if (outDir !== 0 && outDir !== this.prevOutDir) {
      this.lastTapDir = outDir;
      this.lastTapTick = tick;
    }
    this.prevOutDir = outDir;
    return out;
  }
}

/**
 * Controller Modifier Layer with Release-Suppression (FINAL-DESIGN.md §1.2 & Gate 9):
 * Pressing face buttons while holding RB or LT maps them to quick slots A..H / Q..R
 * and suppresses them as basic Attack/Jump/Z/Space until physically released.
 */
export class GamepadModifierMapper {
  private consumedFaceX = false;
  private consumedFaceY = false;
  private consumedFaceA = false;
  private consumedFaceB = false;
  private prevLb = false;
  private lbPressOwnership: LbPressOwnership = 'none';

  private utilityButtons = new Set<'dpadUp'|'dpadDown'|'dpadLeft'|'dpadRight'|'faceX'|'faceY'|'faceA'|'faceB'>();

  public getLbPressOwnership(): LbPressOwnership {
    return this.lbPressOwnership;
  }

  public mapToRawInput(
    gp: GamepadButtonsSnapshot,
    weaponRules: WeaponRules = CURRENT_WEAPON_RULES,
  ): RawInputStateV36 {
    // Utility chords never bleed into a skill, direction token or a jump on trigger release.
    for (const key of ['dpadUp','dpadDown','dpadLeft','dpadRight','faceX','faceY','faceA','faceB'] as const) {
      if(!gp[key]) this.utilityButtons.delete(key);
      else if(gp.utility) this.utilityButtons.add(key);
      if(this.utilityButtons.has(key)) gp={...gp,[key]:false};
    }
    const raw: RawInputStateV36 = createEmptyRawInput();
    raw.left = gp.left || (!gp.rb && !gp.lt && gp.dpadLeft);
    raw.right = gp.right || (!gp.rb && !gp.lt && gp.dpadRight);
    raw.up = gp.up || (!gp.lt && !gp.rb && gp.dpadUp);
    raw.down = gp.down || (!gp.lt && !gp.rb && gp.dpadDown);
    raw.gamepadRB = gp.rb;
    raw.gamepadLT = gp.lt;
    raw.pausePressed = gp.start;

    // WS-1 / ADR-1: Single-ownership latch for LB (btn 4) vs RT+LB reset chord under weaponRules >= 36.
    if (weaponRules >= 36 && gp.lb !== undefined) {
      const lbNow = Boolean(gp.lb);
      const lbEdge = lbNow && !this.prevLb;
      if (!lbNow) {
        this.lbPressOwnership = 'none';
      } else if (lbEdge) {
        if (gp.utility) {
          this.lbPressOwnership = 'reset_chord';
        } else if (!gp.rb && !gp.lt) {
          this.lbPressOwnership = 'hotbar_toggle';
        } else {
          this.lbPressOwnership = 'none';
        }
      }
      this.prevLb = lbNow;
      raw.hotbarPageToggle = lbEdge && this.lbPressOwnership === 'hotbar_toggle';
    }

    // Release suppression clears only when physical button is actually released
    if (!gp.faceX) this.consumedFaceX = false;
    if (!gp.faceY) this.consumedFaceY = false;
    if (!gp.faceA) this.consumedFaceA = false;
    if (!gp.faceB) this.consumedFaceB = false;

    if(gp.utility)return raw;
    if (gp.rb) {
      // Layer 1 (RB + Face/DPad): A, S, D, F, G, H
      if (gp.faceX) {
        raw.quickSlots['A'] = true;
        this.consumedFaceX = true;
      }
      if (gp.faceY) {
        raw.quickSlots['S'] = true;
        this.consumedFaceY = true;
      }
      if (gp.faceA) {
        raw.quickSlots['D'] = true;
        this.consumedFaceA = true;
      }
      if (gp.faceB) {
        raw.quickSlots['F'] = true;
        this.consumedFaceB = true;
      }
      if (gp.dpadLeft) raw.quickSlots['G'] = true;
      if (gp.dpadRight) raw.quickSlots['H'] = true;
    } else if (gp.lt) {
      // Layer 2 (LT + Face/DPad): Q, W, E, R (1st Awakening), T (2nd Awakening), Y (True Awakening)
      if (gp.faceX) {
        raw.quickSlots['Q'] = true;
        this.consumedFaceX = true;
      }
      if (gp.faceY) {
        raw.quickSlots['W'] = true;
        this.consumedFaceY = true;
      }
      if (gp.faceA) {
        raw.quickSlots['E'] = true;
        this.consumedFaceA = true;
      }
      if (gp.faceB) {
        raw.quickSlots['R'] = true;
        this.consumedFaceB = true;
      }
      if (gp.dpadUp || gp.dpadLeft) raw.quickSlots['T'] = true;
      if (gp.dpadDown || gp.dpadRight) raw.quickSlots['Y'] = true;
    } else {
      // Normal un-modified face inputs only fire if NOT consumed during modifier hold
      raw.attack = gp.faceX && !this.consumedFaceX;
      raw.skillZ = gp.faceY && !this.consumedFaceY;
      raw.jump = gp.faceA && !this.consumedFaceA;
      raw.space = gp.faceB && !this.consumedFaceB;
    }

    return raw;
  }

  public reset(): void {
    this.utilityButtons.clear();
    this.consumedFaceX = false;
    this.consumedFaceY = false;
    this.consumedFaceA = false;
    this.consumedFaceB = false;
    this.prevLb = false;
    this.lbPressOwnership = 'none';
  }
}

/** Human-readable short keycap label for KeyboardEvent.code (zero-DOM pure core helper). */
export function formatKeyCodeLabel(code: string): string {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'Space') return 'SPC';
  if (code === 'Tab') return 'TAB';
  if (code === 'Backquote') return '~';
  if (code === 'Escape') return 'ESC';
  if (code === 'ShiftLeft') return 'L⇧';
  if (code === 'ShiftRight') return 'R⇧';
  if (/^Numpad[0-9]$/.test(code)) return 'Num' + code.slice(-1);
  if (Object.hasOwn(KEY_SYMBOLS, code)) return KEY_SYMBOLS[code];
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTL';
  return code.slice(0, 4).toUpperCase();
}

const KEY_SYMBOLS: Readonly<Record<string, string>> = {
  Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Enter: '↵',
  NumpadAdd: 'N+', NumpadSubtract: 'N−', NumpadMultiply: 'N×', NumpadDivide: 'N÷',
  NumpadDecimal: 'N.', NumpadEnter: 'N↵', Backspace: '退格', PageUp: 'PgUp', PageDown: 'PgDn',
};

interface BufferedToken {
  /** Orientation before the first direction in this command can turn the actor. */
  facingAtPress?: Facing;
  tick: number;
  rawDir?: 'Left' | 'Right' | 'Up' | 'Down';
  button?: CommandButton;
  /** V34 (WS-B B0.2): tick when this horizontal token pair initiated a dash. */
  dashPairTick?: number;
}

export interface ParsedInputEdges {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
  skillZ: boolean;
  jump: boolean;
  space: boolean;
}

export interface ParsedActionIntent {
  type:
    | 'skill_command'
    | 'skill_quickslot'
    | 'basic_attack'
    | 'jump'
    | 'air_attack'
    | 'air_z'
    | 'backstep_attack'
    | 'dash_attack'
    | 'guard'
    | 'leap'
    | 'monk_ducking'
    | 'monk_swaying'
    | 'none';
  skill?: SkillDefinition;
  commandDiscount?: CommandDiscount;
  dashDirection: -1 | 0 | 1;
  edges?: ParsedInputEdges;
  /** V36 (WS-1 P0-1): Authoritative input source captured at cast start. */
  inputSource?: ResolvedCastInputSource;
}

export interface BasicParserOptions {
  ground?: SkillDefinition;
  airborne: boolean;
  puzzle?: boolean;
  /** V34 (WS-B B0) switches. Strictly false/undefined for weaponRules < 34. */
  v34?: boolean;
  /** V35 (Wave B1) switches. Strictly false/undefined for weaponRules < 35. */
  v35?: boolean;
  /** V36 (WS-1) switches. Strictly false/undefined for weaponRules < 36. */
  v36?: boolean;
  isBackstep?: boolean;
  inDashOrGrace?: boolean;
  /** True when an active WS-C primitive claims the Space continuation edge before guard/Lv.8 opener. */
  primitiveSpaceActive?: boolean;
  /** V35/V36: Skill IDs whose direction-sequence manual commands are locked (hotkeys still work). */
  lockedManualSkills?: ReadonlySet<string>;
  /** V35: True when active job is Monk (enables Forward+Space ducking & Back+Space swaying). */
  isMonkV35?: boolean;
  /** V36: Active hotbar page (0=Page A, 1=Page B) after bit 21 toggle arbitration. */
  activeHotbarPage?: 0 | 1;
  /** V36: Resolved physical slot -> skill map on current page (TransformBar > DKChain > Page A/B). */
  hotbarSlotSkills?: Readonly<Partial<Record<HotbarSlotKey, SkillDefinition>>>;
  /** Resolve just once on an action edge. Directional input and release frames need no full layout. */
  resolveHotbar?: () => {
    slotSkills: Readonly<Partial<Record<HotbarSlotKey, SkillDefinition>>>;
    slotSourceKinds: Readonly<Partial<Record<HotbarSlotKey, CastInputSourceKind>>>;
    universalSkills: readonly SkillDefinitionV36[];
  };
  /** V36: Resolved physical slot -> source kind tag ('hotbar' | 'transform_slot' | 'dk_chain_slot'). */
  hotbarSlotSourceKinds?: Readonly<Partial<Record<HotbarSlotKey, CastInputSourceKind>>>;
  /** V36: Active universal skills participating in unified manual command parsing (e.g. univ_leap ↓↑+Space). */
  universalSkills?: readonly SkillDefinitionV36[];
  /** V36: Current player height Z (px) for AirCastSpec.minZ checks. */
  playerZ?: number;
  /** V36: Per-jump aerial skill cast counters for AirCastSpec.maxPerJump checks. */
  airCastCounts?: Readonly<Record<string, number>>;
  /** V36: Active player buff IDs for AirCastSpec.requiresBuff checks. */
  activeBuffIds?: ReadonlySet<string>;
  /** V36: Optional declarative AirCastSpec resolver (unifies JSON skill.airCast and V36_SKILL_FORMS.airCast). */
  resolveAirCastSpec?: (skill: SkillDefinition) => SkillDefinition['airCast'] | undefined;
  /** V36: Physical keys already consumed this tick by higher-priority consumers (single-edge single-consumption). */
  consumedPhysicalKeys?: ReadonlySet<string>;
}

const DIRECTION_GLYPHS: Record<string, string> = {
  Left: '←',
  Right: '→',
  Up: '↑',
  Down: '↓',
};

export class CommandInputParser {
  public legacyV36Playback = false;
  public preciseCommands = false;
  private allowDirectionTap = false;
  private prevInput: RawInputState = createEmptyRawInput();
  private ring: BufferedToken[] = [];
  private lastTapLeftTick = -999;
  private lastTapRightTick = -999;
  private dashStartedTick = -999;
  public dashDir: -1 | 0 | 1 = 0;
  public readonly history: InputHistoryEntry[] = [];

  public reset(): void {
    this.prevInput = createEmptyRawInput();
    this.ring = [];
    this.lastTapLeftTick = -999;
    this.lastTapRightTick = -999;
    this.dashStartedTick = -999;
    this.dashDir = 0;
    this.history.length = 0;
  }

  /**
   * Keep the original edges for commands, guards, jumps and skill aiming.
   * Only voluntary movement from rest waits for a tap to become a hold.
   * A moving character can turn or stop immediately.
   */
  public movementInput(input: RawInputState, state: string, tick: number): RawInputState {
    if (!this.allowDirectionTap || (state !== 'idle' && state !== 'jump' && !(state === 'dash' && this.dashDir))) return input;
    // A rolled command can leave two recent directions down together.
    // Delay travel only if *every* held key is still a fresh tap. A held
    // horizontal key with a new vertical one must continue moving.
    let held=Number(input.left)|Number(input.right)<<1|Number(input.up)<<2|Number(input.down)<<3;
    if(!held)return input;
    for(let i=this.ring.length-1;i>=0&&held;i--){
      const edge=this.ring[i]!;
      if(tick-edge.tick>=DIRECTION_TAP_TICKS)return input;
      if(!edge.rawDir)continue;
      held &= ~(edge.rawDir==='Left'?1:edge.rawDir==='Right'?2:edge.rawDir==='Up'?4:8);
    }
    if(held)return input;
    return { ...input, up: false, down: false, left: false, right: false };
  }

  public dashHeading(fallback: Facing): Facing {
    if (this.dashStartedTick < 0) return fallback;
    if (this.lastTapLeftTick === this.dashStartedTick) return -1;
    if (this.lastTapRightTick === this.dashStartedTick) return 1;
    return fallback;
  }

  /** B3-01: Clear consumed direction tokens after a stance/derived action fires. */
  public clearDirectionBuffer(): void {
    this.ring = [];
  }

  /** V34 (WS-B B2): Deterministic hash words for direction ring, dash clocks, and previous raw bits. */
  public appendHashV34(words: number[]): void {
    const p = this.prevInput;
    const prevBits =
      (p.left ? 1 : 0) |
      (p.right ? 2 : 0) |
      (p.up ? 4 : 0) |
      (p.down ? 8 : 0) |
      (p.attack ? 16 : 0) |
      (p.skillZ ? 32 : 0) |
      (p.jump ? 64 : 0) |
      (p.space ? 128 : 0);
    words.push(
      this.dashDir | 0,
      this.dashStartedTick | 0,
      this.lastTapLeftTick | 0,
      this.lastTapRightTick | 0,
      prevBits | 0,
      this.ring.length >>> 0,
    );
    for (const entry of this.ring) {
      const dirCode =
        entry.rawDir === 'Left'
          ? 1
          : entry.rawDir === 'Right'
            ? 2
            : entry.rawDir === 'Up'
              ? 3
              : entry.rawDir === 'Down'
                ? 4
                : 0;
      const btnCode =
        entry.button === 'X'
          ? 1
          : entry.button === 'Z'
            ? 2
            : entry.button === 'C'
              ? 3
              : entry.button === 'Space'
                ? 4
                : 0;
      words.push(entry.tick | 0, dirCode + (entry.facingAtPress === -1 ? 4 : 0), btnCode | 0, entry.dashPairTick ?? -1);
    }
  }

  private pushHistory(tick: number, label: string, isCommandSkill = false, slot?: string): void {
    this.history.unshift({ tick, label, isCommandSkill, slot });
    if (this.history.length > 14) {
      this.history.length = 14;
    }
  }

  /**
   * Process current tick raw input edges, normalize directions by facing,
   * detect double-tap Dash, and match longest-prefix command skills.
   */
  public step(
    tick: number,
    input: RawInputState,
    facing: Facing,
    skills: SkillDefinition[],
    lockedQuickSlots: Set<string> = new Set(),
    preferBackstep = false,
    basic?: BasicParserOptions,
  ): ParsedActionIntent {
    const prev = this.prevInput;
    const v34 = Boolean(basic?.v34);
    const v35 = Boolean(basic?.v35);
    const v36 = Boolean(basic?.v36);
    const consumedKeys = v36 ? basic?.consumedPhysicalKeys : undefined;

    const isLockedV36 = (lockedSet: ReadonlySet<string> | undefined, skillId: string): boolean => {
      if (!lockedSet || lockedSet.size === 0) return false;
      if (lockedSet.has(skillId)) return true;
      if (skillId === 'univ_leap' && lockedSet.has('universal_leap')) return true;
      if (skillId === 'universal_leap' && lockedSet.has('univ_leap')) return true;
      return false;
    };

    const getAirSpecV36 = (skill: SkillDefinition) => {
      const resolved = basic?.resolveAirCastSpec?.(skill);
      if (resolved) return resolved;
      const formAir = (skill.formSpec as { airCast?: SkillDefinition['airCast'] } | undefined)?.airCast;
      return skill.airCast ?? formAir;
    };

    const isAirManualLegalV36 = (skill: SkillDefinition): boolean => {
      const airSpec = getAirSpecV36(skill);
      const airAllowed = airSpec
        ? airSpec.mode === 'air_only' || airSpec.mode === 'both'
        : Boolean(skill.isAerial);
      if (!airAllowed) return false;
      if (airSpec?.minZ !== undefined && (basic?.playerZ ?? 0) < airSpec.minZ) return false;
      if (
        airSpec?.maxPerJump !== undefined &&
        (basic?.airCastCounts?.[skill.id] ?? 0) >= airSpec.maxPerJump
      ) {
        return false;
      }
      if (airSpec?.requiresBuff && !basic?.activeBuffIds?.has(airSpec.requiresBuff)) return false;
      return true;
    };

    const isGroundManualLegalV36 = (skill: SkillDefinition): boolean => {
      return getAirSpecV36(skill)?.mode !== 'air_only';
    };

    const precise = v36 && this.preciseCommands;
    this.allowDirectionTap = precise && !basic?.puzzle;
    const windowTicks = precise ? FULL_COMMAND_WINDOW : COMMAND_WINDOW_TICKS;
    while (this.ring.length > 0 && tick - this.ring[0].tick > windowTicks) {
      this.ring.shift();
    }

    const leftEdge = input.left && !prev.left;
    const rightEdge = input.right && !prev.right;
    const upEdge = input.up && !prev.up;
    const downEdge = input.down && !prev.down;
    const attackEdge = input.attack && !prev.attack && !consumedKeys?.has('X');
    const skillZEdge = input.skillZ && !prev.skillZ && !consumedKeys?.has('Z');
    const jumpEdge = input.jump && !prev.jump && !consumedKeys?.has('C');
    const spaceEdge = input.space && !prev.space && !consumedKeys?.has('Space');
    const edges: ParsedInputEdges = {
      left: leftEdge,
      right: rightEdge,
      up: upEdge,
      down: downEdge,
      attack: attackEdge,
      skillZ: skillZEdge,
      jump: jumpEdge,
      space: spaceEdge,
    };

    const facingAtPress = v36 && !this.legacyV36Playback ? facing : undefined;
    // 2. Rising edge detection for directions & double-tap dash (14-tick inclusive gap)
    if (leftEdge) {
      const token: BufferedToken = { tick, rawDir: 'Left', facingAtPress };
      this.ring.push(token);
      this.pushHistory(tick, DIRECTION_GLYPHS.Left);
      if (tick - this.lastTapLeftTick <= DOUBLE_TAP_DASH_GAP) {
        this.dashDir = -1;
        this.dashStartedTick = tick;
        if (v34) {
          token.dashPairTick = tick;
          for (let i = this.ring.length - 2; i >= 0; i--) {
            if (this.ring[i]!.rawDir === 'Left' && this.ring[i]!.tick === this.lastTapLeftTick) {
              this.ring[i]!.dashPairTick = tick;
              break;
            }
          }
        }
      }
      this.lastTapLeftTick = tick;
    }
    if (rightEdge) {
      const token: BufferedToken = { tick, rawDir: 'Right', facingAtPress };
      this.ring.push(token);
      this.pushHistory(tick, DIRECTION_GLYPHS.Right);
      if (tick - this.lastTapRightTick <= DOUBLE_TAP_DASH_GAP) {
        this.dashDir = 1;
        this.dashStartedTick = tick;
        if (v34) {
          token.dashPairTick = tick;
          for (let i = this.ring.length - 2; i >= 0; i--) {
            if (this.ring[i]!.rawDir === 'Right' && this.ring[i]!.tick === this.lastTapRightTick) {
              this.ring[i]!.dashPairTick = tick;
              break;
            }
          }
        }
      }
      this.lastTapRightTick = tick;
    }
    if (!input.left && this.dashDir === -1) this.dashDir = 0;
    if (!input.right && this.dashDir === 1) this.dashDir = 0;
    if (v34 && input.left && input.right) this.dashDir = 0;

    if (upEdge) {
      this.ring.push({ tick, rawDir: 'Up', facingAtPress });
      this.pushHistory(tick, DIRECTION_GLYPHS.Up);
    }
    if (downEdge) {
      this.ring.push({ tick, rawDir: 'Down', facingAtPress });
      this.pushHistory(tick, DIRECTION_GLYPHS.Down);
    }

    // 3. Check Quick Slots first (V36 uses fixed FIXED_SHORTCUT_SCAN_ORDER & active page; <=35 keeps legacy Object.entries)
    let quickSkill: SkillDefinition | undefined;
    let quickInputSource: ResolvedCastInputSource | undefined;
    let projected: ReturnType<NonNullable<BasicParserOptions['resolveHotbar']>> | undefined;
    if (v36) {
      for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
        if (
          input.quickSlots[slotKey] &&
          !prev.quickSlots[slotKey] &&
          !consumedKeys?.has(slotKey)
        ) {
          projected ??= basic?.resolveHotbar?.();
          const bound = projected?.slotSkills ?? basic?.hotbarSlotSkills;
          const found = bound
            ? bound[slotKey]
            : !lockedQuickSlots.has(slotKey)
              ? skills.find((s) => s.slotKey === slotKey)
              : undefined;
          if (found) {
            quickSkill = found;
            quickInputSource = {
              kind: projected?.slotSourceKinds[slotKey] ?? basic?.hotbarSlotSourceKinds?.[slotKey] ?? 'hotbar',
              skillId: found.id,
              originSlotKey: found.slotKey,
              physicalKey: slotKey,
              page: basic?.activeHotbarPage ?? 0,
            };
            this.pushHistory(tick, found.name, false, slotKey);
            break;
          }
        }
      }
    } else {
      for (const [slotKey, pressed] of Object.entries(input.quickSlots)) {
        if (pressed && !prev.quickSlots[slotKey] && !lockedQuickSlots.has(slotKey)) {
          const found = skills.find((s) => s.slotKey === slotKey);
          if (found) {
            quickSkill = found;
            this.pushHistory(tick, found.name, false, slotKey);
            break;
          }
        }
      }
    }

    // 4. Check Command Trigger Buttons (X / Z / C / Space)
    const triggeredButtons: CommandButton[] = [];
    if (skillZEdge) triggeredButtons.push('Z');
    if (spaceEdge && !basic?.puzzle) triggeredButtons.push('Space');
    if (attackEdge) triggeredButtons.push('X');
    if (jumpEdge) triggeredButtons.push('C');

    // In the air:
    // - V36 (P1-1): FIRST match legal air_only/both manual command skills (e.g. ↓↑+Z); ONLY fall back to air_z / air_attack if none match!
    // - V34/V35: separate X / Z directly before ground command parsing.
    if (v36 && basic?.airborne && !quickSkill) {
      const lockedSet = basic.lockedManualSkills;
      let bestAirSkill: SkillDefinition | undefined;
      let bestAirLen = 0;
      let bestAirBtn: CommandButton | undefined;
      if (triggeredButtons.length > 0) {
        const airCandidates = skills.filter(
          (s) => isAirManualLegalV36(s) && !isLockedV36(lockedSet, s.id),
        );
        for (const btn of triggeredButtons) {
          this.ring.push({ tick, button: btn });
          const matched = this.matchLongestCommand(tick, btn, facing, airCandidates);
          if (matched && matched.command.length > bestAirLen) {
            bestAirSkill = matched;
            bestAirLen = matched.command.length;
            bestAirBtn = btn;
          }
        }
      }
      if (bestAirSkill && bestAirBtn) {
        this.prevInput = { ...input, quickSlots: { ...input.quickSlots } };
        const discount = computeCommandDiscount(bestAirSkill.command.length);
        this.pushHistory(tick, `★手搓 ${bestAirSkill.name}`, true);
        this.ring = [];
        return {
          type: 'skill_command',
          skill: bestAirSkill,
          commandDiscount: discount,
          dashDirection: this.dashDir,
          edges,
          inputSource: {
            kind: 'command',
            skillId: bestAirSkill.id,
            originSlotKey: bestAirSkill.slotKey,
            physicalKey: bestAirBtn,
            page: null,
            commandFinalButton: bestAirBtn,
          },
        };
      }
      if (skillZEdge) {
        this.prevInput = { ...input, quickSlots: { ...input.quickSlots } };
        this.pushHistory(tick, '空中派生', false, 'Z');
        this.ring = [];
        return {
          type: 'air_z',
          dashDirection: this.dashDir,
          edges,
          inputSource: {
            kind: 'basic_button',
            skillId: 'air_z',
            originSlotKey: 'Z',
            physicalKey: 'Z',
            page: null,
          },
        };
      }
      if (attackEdge) {
        this.prevInput = { ...input, quickSlots: { ...input.quickSlots } };
        this.pushHistory(tick, basic.isBackstep ? '后跳斩' : '空中攻击', false, 'X');
        this.ring = [];
        return {
          type: basic.isBackstep ? 'backstep_attack' : 'air_attack',
          dashDirection: this.dashDir,
          edges,
          inputSource: {
            kind: 'basic_button',
            skillId: basic.isBackstep ? 'backstep_attack' : 'air_attack',
            originSlotKey: 'X',
            physicalKey: 'X',
            page: null,
          },
        };
      }
    } else if (v34 && !v36 && basic?.airborne && !quickSkill) {
      if (skillZEdge) {
        this.prevInput = { ...input, quickSlots: { ...input.quickSlots } };
        this.pushHistory(tick, '空中派生', false, 'Z');
        this.ring = [];
        return { type: 'air_z', dashDirection: this.dashDir, edges };
      }
      if (attackEdge) {
        this.prevInput = { ...input, quickSlots: { ...input.quickSlots } };
        this.pushHistory(tick, basic.isBackstep ? '后跳斩' : '空中攻击', false, 'X');
        this.ring = [];
        return {
          type: basic.isBackstep ? 'backstep_attack' : 'air_attack',
          dashDirection: this.dashDir,
          edges,
        };
      }
    } else if (basic?.airborne && input.attack && !quickSkill && !input.skillZ && !input.space) {
      this.prevInput = { ...input, quickSlots: { ...input.quickSlots } };
      if (!prev.attack) this.pushHistory(tick, '空中攻击', false, 'X');
      this.ring = [];
      return { type: 'basic_attack', dashDirection: this.dashDir };
    }

    let bestCommandSkill: SkillDefinition | undefined;
    let bestCommandLen = 0;
    let bestCommandBtn: CommandButton | undefined;
    let bestUnivSkill: SkillDefinition | undefined;
    let bestUnivLen = 0;
    let bestUnivBtn: CommandButton | undefined;
    let matchedLeapV35 = false;

    if (triggeredButtons.length > 0) {
      // V34 B0.2: Once already dashing (tick > dashStartedTick), suppress dash-consumed horizontal
      // tokens for 'Z' commands so dashing + Z executes regular launcher instead of accidental →→+Z,
      // while preserving simultaneous 2nd-tap commands (tick === dashStartedTick) and →→+Space!
      const suppressDashPairTickForZ =
        v34 && this.dashDir !== 0 && tick - this.dashStartedTick >= (precise ? DIRECTION_TAP_TICKS : 1)
          ? this.dashStartedTick : undefined;
      const lockedSet = v35 || v36 ? basic?.lockedManualSkills : undefined;
      if (v36) {
        if (!basic?.airborne) {
          const classGroundCandidates = skills.filter(
            (s) => isGroundManualLegalV36(s) && !isLockedV36(lockedSet, s.id),
          );
          projected ??= basic?.resolveHotbar?.();
          const universal = projected?.universalSkills ?? basic?.universalSkills;
          const univSource: readonly SkillDefinition[] =
            universal?.length
              ? universal
              : [
                  {
                    id: 'univ_leap',
                    canonicalRefId: 'univ_leap_v36',
                    name: '跃翔',
                    slotKey: 'Space',
                    unlockLevel: 1,
                    spCost: 15,
                    cubeCost: 0,
                    mpCostBase: 18,
                    cooldownSec: 40,
                    command: ['Down', 'Up', 'Space'],
                    scalingMode: 'fixed',
                    isBasicTraining: false,
                    cancelFromBasicWindowTicks: null,
                    allowsBasicCancelOutTicks: null,
                    isGrab: false,
                    buffEffect: null,
                    timeline: { totalTicks: 10, superArmorTicks: null, invulnTicks: null, dashVelocityX: 0, hits: [] },
                  },
                ];
          const univGroundCandidates = univSource.filter(
            (s) =>
              !basic?.puzzle &&
              !(s.command.at(-1) === 'Space' && basic?.primitiveSpaceActive) &&
              !isLockedV36(lockedSet, s.id),
          );
          for (const btn of triggeredButtons) {
            this.ring.push({ tick, button: btn });
            const matchedClass = this.matchLongestCommand(
              tick,
              btn,
              facing,
              classGroundCandidates,
              btn === 'Z' ? suppressDashPairTickForZ : undefined,
            );
            if (matchedClass && matchedClass.command.length > bestCommandLen) {
              bestCommandSkill = matchedClass;
              bestCommandLen = matchedClass.command.length;
              bestCommandBtn = btn;
            }
            const matchedUniv = this.matchLongestCommand(
              tick,
              btn,
              facing,
              univGroundCandidates,
              btn === 'Z' ? suppressDashPairTickForZ : undefined,
            );
            if (matchedUniv && matchedUniv.command.length > bestUnivLen) {
              bestUnivSkill = matchedUniv;
              bestUnivLen = matchedUniv.command.length;
              bestUnivBtn = btn;
            }
          }
        }
      } else {
        for (const btn of triggeredButtons) {
          this.ring.push({ tick, button: btn });
          // Match longest prefix among all skills whose command ends with this button
          const matched = this.matchLongestCommand(
            tick,
            btn,
            facing,
            skills,
            btn === 'Z' ? suppressDashPairTickForZ : undefined,
            lockedSet,
          );
          if (matched && matched.command.length > bestCommandLen) {
            bestCommandSkill = matched;
            bestCommandLen = matched.command.length;
            bestCommandBtn = btn;
          }
          // V35 Universal Leap (↑↑+Space): ground-only, below puzzle/primitiveSpaceActive & longer (>=4) commands
          // like 2nd Awakening (↓↓↑↑+Space), above 3-token openers / generic Space fallbacks!
          if (
            v35 &&
            btn === 'Space' &&
            !basic?.airborne &&
            !basic?.puzzle &&
            !basic?.primitiveSpaceActive &&
            !lockedSet?.has('universal_leap') &&
            this.ringMatchesCommand(tick, ['Up', 'Up', 'Space'], facing)
          ) {
            matchedLeapV35 = true;
          }
        }
      }
    }

    this.prevInput = {
      ...input,
      quickSlots: { ...input.quickSlots },
    };

    // V36 hotbar slot priority strictly precedes manual commands (TransformBar > DKChain > Page A/B > Command > Basic)
    if (v36 && quickSkill && quickInputSource) {
      if (precise) this.ring = [];
      if (quickSkill.id === 'univ_leap') {
        return {
          type: 'leap',
          skill: quickSkill,
          dashDirection: this.dashDir,
          edges,
          inputSource: quickInputSource,
        };
      }
      return {
        type: 'skill_quickslot',
        skill: quickSkill,
        dashDirection: this.dashDir,
        edges,
        inputSource: quickInputSource,
      };
    }

    // V36 ground manual arbitration: at equal command length, class manual skill strictly beats universal manual skill!
    if (v36) {
      const useUniv =
        Boolean(bestUnivSkill && bestUnivBtn) &&
        (!bestCommandSkill || bestUnivLen > bestCommandLen);
      if (useUniv && bestUnivSkill && bestUnivBtn) {
        this.ring = [];
        const univSource: ResolvedCastInputSource = {
          kind: 'command',
          skillId: bestUnivSkill.id,
          originSlotKey: bestUnivSkill.slotKey,
          physicalKey: bestUnivBtn,
          page: null,
          commandFinalButton: bestUnivBtn,
        };
        if (bestUnivSkill.id === 'univ_leap') {
          this.pushHistory(tick, '★跃翔', true, bestUnivBtn);
          return {
            type: 'leap',
            skill: bestUnivSkill,
            dashDirection: this.dashDir,
            edges,
            inputSource: univSource,
          };
        }
        const discount = computeCommandDiscount(bestUnivSkill.command.length);
        this.pushHistory(tick, `★手搓 ${bestUnivSkill.name}`, true);
        return {
          type: 'skill_command',
          skill: bestUnivSkill,
          commandDiscount: discount,
          dashDirection: this.dashDir,
          edges,
          inputSource: univSource,
        };
      }
    }

    if (!v36 && matchedLeapV35 && bestCommandLen <= 3) {
      this.pushHistory(tick, '★跃翔', true, 'Space');
      this.ring = [];
      return {
        type: 'leap',
        dashDirection: this.dashDir,
        edges,
      };
    }

    if (bestCommandSkill) {
      const discount = computeCommandDiscount(bestCommandSkill.command.length);
      this.pushHistory(tick, `★手搓 ${bestCommandSkill.name}`, true);
      // Clear ring on successful command cast so trailing directions don't double-fire
      this.ring = [];
      return {
        type: 'skill_command',
        skill: bestCommandSkill,
        commandDiscount: discount,
        dashDirection: this.dashDir,
        ...(v34 ? { edges } : {}),
        ...(v36 && bestCommandBtn
          ? {
              inputSource: {
                kind: 'command',
                skillId: bestCommandSkill.id,
                originSlotKey: bestCommandSkill.slotKey,
                physicalKey: bestCommandBtn,
                page: null,
                commandFinalButton: bestCommandBtn,
              } satisfies ResolvedCastInputSource,
            }
          : {}),
      };
    }

    if (quickSkill) {
      return {
        type: 'skill_quickslot',
        skill: quickSkill,
        dashDirection: this.dashDir,
        ...(v34 ? { edges } : {}),
      };
    }

    // Fallback Z key -> default launcher (slotKey === 'Z')
    if (triggeredButtons.includes('Z')) {
      const zSkill = skills.find((s) => s.slotKey === 'Z');
      if (zSkill) {
        this.pushHistory(tick, zSkill.name, false, 'Z');
        return {
          type: 'skill_quickslot',
          skill: zSkill,
          dashDirection: this.dashDir,
          ...(v34 ? { edges } : {}),
          ...(v36
            ? {
                inputSource: {
                  kind: 'basic_button',
                  skillId: zSkill.id,
                  originSlotKey: zSkill.slotKey,
                  physicalKey: 'Z',
                  page: null,
                } satisfies ResolvedCastInputSource,
              }
            : {}),
        };
      }
    }

    // Explicit skill commands win. A held auto-attack must not swallow the escape edge.
    if (preferBackstep && input.down && !input.up && triggeredButtons.includes('C')) {
      this.pushHistory(tick, '↓ + 跳跃', false, 'C');
      this.ring = [];
      return { type: 'jump', dashDirection: this.dashDir, ...(v34 ? { edges } : {}) };
    }

    // V34/V35 Space priority after interaction & registered commands:
    // 3) active WS-C primitive continuation -> 3.5) V35 Monk Forward+Space Ducking / Back+Space Swaying ->
    // 4) ground Back + Space guard (using tick-start facing!) -> 5) Lv.8 opener
    if (v34 && triggeredButtons.includes('Space')) {
      if (basic?.primitiveSpaceActive) {
        return { type: 'none', dashDirection: this.dashDir, edges };
      }
      const forwardHeld = facing === 1 ? input.right && !input.left : input.left && !input.right;
      const backHeld = facing === 1 ? input.left && !input.right : input.right && !input.left;
      if (v35 && basic?.isMonkV35 && !basic?.airborne && !basic?.puzzle) {
        if (forwardHeld) {
          this.pushHistory(tick, '俯冲', false, 'Space');
          this.ring = [];
          return { type: 'monk_ducking', dashDirection: this.dashDir, edges };
        }
        if (backHeld) {
          this.pushHistory(tick, '摆动', false, 'Space');
          this.ring = [];
          return { type: 'monk_swaying', dashDirection: this.dashDir, edges };
        }
      }
      if (!basic?.airborne && !basic?.puzzle && backHeld) {
        this.pushHistory(tick, '格挡', false, 'Space');
        this.ring = [];
        return { type: 'guard', dashDirection: this.dashDir, edges };
      }
    }

    if (basic?.ground && triggeredButtons.includes('Space')) {
      this.pushHistory(tick, basic.ground.name, false, 'Space');
      this.ring = [];
      return {
        type: 'skill_quickslot',
        skill: basic.ground,
        dashDirection: this.dashDir,
        ...(v34 ? { edges } : {}),
        ...(v36
          ? {
              inputSource: {
                kind: 'basic_button',
                skillId: basic.ground.id,
                originSlotKey: basic.ground.slotKey,
                physicalKey: 'Space',
                page: null,
              } satisfies ResolvedCastInputSource,
            }
          : {}),
      };
    }
    if (basic && triggeredButtons.includes('C')) {
      this.pushHistory(tick, '跳跃/受身', false, 'C');
      this.ring = [];
      return { type: 'jump', dashDirection: this.dashDir, ...(v34 ? { edges } : {}) };
    }

    // V34 Dash Attack (dash or 4t dash grace + fresh X edge)
    if (v34 && !basic?.airborne && (this.dashDir !== 0 || basic?.inDashOrGrace) && attackEdge) {
      this.pushHistory(tick, '前冲攻击', false, 'X');
      this.ring = [];
      return { type: 'dash_attack', dashDirection: this.dashDir, edges };
    }

    // Hold or tap X -> basic attack (V34 airborne X requires fresh edge handled above; never leak held X!)
    if (input.attack && !(v34 && basic?.airborne)) {
      if (triggeredButtons.includes('X')) {
        this.pushHistory(tick, '普攻', false, 'X');
      }
      return { type: 'basic_attack', dashDirection: this.dashDir, ...(v34 ? { edges } : {}) };
    }

    if (triggeredButtons.includes('C')) {
      this.pushHistory(tick, '跳跃/受身', false, 'C');
      return { type: 'jump', dashDirection: this.dashDir, ...(v34 ? { edges } : {}) };
    }

    return { type: 'none', dashDirection: this.dashDir, ...(v34 ? { edges } : {}) };
  }

  private normalizeDir(
    rawDir: 'Left' | 'Right' | 'Up' | 'Down',
    facing: Facing
  ): RelativeDirection {
    if (rawDir === 'Up') return 'Up';
    if (rawDir === 'Down') return 'Down';
    if (facing === 1) {
      return rawDir === 'Right' ? 'Forward' : 'Back';
    }
    return rawDir === 'Left' ? 'Forward' : 'Back';
  }

  private matchLongestCommand(
    tick: number,
    endButton: CommandButton,
    facing: Facing,
    skills: SkillDefinition[],
    suppressDashPairTick?: number,
    lockedManualSkills?: ReadonlySet<string>,
  ): SkillDefinition | undefined {
    // Sort candidates by command length DESC so ↓→→+Z strictly beats →+Z
    const candidates = skills
      .filter(
        (s) =>
          s.command.length >= 2 &&
          s.command[s.command.length - 1] === endButton &&
          !lockedManualSkills?.has(s.id),
      )
      .sort((a, b) => b.command.length - a.command.length);

    for (const skill of candidates) {
      if (this.ringMatchesCommand(tick, skill.command, facing, suppressDashPairTick)) {
        return skill;
      }
    }
    return undefined;
  }

  private ringMatchesCommand(
    currentTick: number,
    command: CommandToken[],
    facing: Facing,
    suppressDashPairTick?: number,
  ): boolean {
    if (this.matchesInOrientation(currentTick, command, facing, suppressDashPairTick)) return true;
    // Try the initial facing as well: on pressing Back the game turns
    // immediately, but the rest of that command still belongs to the old facing.
    return this.ring.some(t => t.facingAtPress !== undefined && t.facingAtPress !== facing) &&
      this.matchesInOrientation(currentTick, command, facing === 1 ? -1 : 1, suppressDashPairTick);
  }

  private matchesInOrientation(currentTick: number, command: CommandToken[], facing: Facing, suppressDashPairTick?: number) {
    let cmdIdx = command.length - 1;
    let lastMatchedTick = currentTick;

    for (let i = this.ring.length - 1; i >= 0 && cmdIdx >= 0; i--) {
      const entry = this.ring[i];
      if (lastMatchedTick - entry.tick > ADJACENT_TOKEN_MAX_GAP) {
        return false;
      }
      if (
        suppressDashPairTick !== undefined &&
        entry.dashPairTick === suppressDashPairTick &&
        entry.rawDir !== undefined
      ) {
        continue;
      }
      const wanted = command[cmdIdx];
      const tokenVal: CommandToken | null = entry.button
        ? entry.button
        : entry.rawDir
          ? this.normalizeDir(entry.rawDir, facing)
          : null;

      // A completed or unrelated input must not be spliced into this one.
      if (this.preciseCommands && tokenVal !== wanted) return false;
      if (tokenVal === wanted) {
        if (cmdIdx === 0 && entry.facingAtPress !== undefined && entry.facingAtPress !== facing) {
          if (this.preciseCommands) return false;
          continue;
        }
        lastMatchedTick = entry.tick;
        cmdIdx -= 1;
      }
    }

    return cmdIdx < 0;
  }
}
