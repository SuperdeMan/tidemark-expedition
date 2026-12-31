import type { SkillDefinition, RawInputState } from './types';
import {
  PRE_INPUT_BUFFER_TICKS,
  type CommandDiscount,
  type ParsedActionIntent,
  type ResolvedCastInputSource,
} from './input';

interface ActorTiming {
  state: string;
  activeSkill: SkillDefinition | null;
  skillTick: number;
  skillEffectiveTotalTicks: number;
  skillRawTotalTicks: number;
  hitstopTicks: number;
  hasHitCurrentAction: boolean;
}

// Attack frames are authored before attack speed. Use the same rounding as active hitboxes.
export function cancelWindow(p: ActorTiming, rules: number): [number, number] | null {
  const range = p.activeSkill?.allowsBasicCancelOutTicks;
  if (!range) return null;
  const total = p.skillEffectiveTotalTicks,
    raw = p.skillRawTotalTicks;
  if (rules < 20 || !total || !raw) return range;
  return [
    Math.max(0, Math.ceil(((range[0] - 0.5) * total) / raw)),
    Math.min(total - 1, Math.ceil(((range[1] + 0.5) * total) / raw) - 1),
  ];
}
export function cancelOpen(p: ActorTiming, rules: number) {
  const w = cancelWindow(p, rules);
  return !!(p.state === 'skill' && p.hasHitCurrentAction && w && p.skillTick >= w[0] && p.skillTick <= w[1]);
}

/**
 * V34 (WS-B B1): Forced backstep cancel eligibility.
 * Allows X basic attacks AND Weapon Master SST (`wm_sst`) to cancel into backstep starting at rawTick >= 2,
 * including on whiff and during hitstop!
 */
export function canForceBackstepCancelV34(p: ActorTiming, rules: number): boolean {
  if (rules < 34 || p.state !== 'skill' || !p.activeSkill) return false;
  const sk = p.activeSkill;
  if (sk.slotKey !== 'X' && sk.id !== 'wm_sst') return false;
  if (sk.isAerial || sk.isBackstepAttack) return false;
  const total = Math.max(1, p.skillEffectiveTotalTicks);
  const raw = Math.round((p.skillTick / total) * p.skillRawTotalTicks);
  return raw >= 2;
}

// Commands are parsed once, at press time. Replaying a captured direction through
// the parser would register a second command token and could turn the actor.
export class HitstopInput {
  private escape?: { source: SkillDefinition; up: boolean; down: boolean };
  clear() {
    this.escape = undefined;
  }
  get queued() {
    return !!this.escape;
  }
  read(p: ActorTiming, intent: ParsedActionIntent, input: RawInputState, rules = 20) {
    const skill = p.activeSkill;
    if (!skill || p.state !== 'skill' || this.escape?.source !== skill) this.clear();
    if (intent.skill) this.clear();
    const canCaptureEscape =
      rules >= 34
        ? Boolean(
            skill &&
              p.state === 'skill' &&
              p.hitstopTicks > 0 &&
              intent.type === 'jump' &&
              input.up !== input.down &&
              (p.hasHitCurrentAction || canForceBackstepCancelV34(p, rules)),
          )
        : Boolean(
            skill &&
              p.state === 'skill' &&
              p.hasHitCurrentAction &&
              p.hitstopTicks > 0 &&
              intent.type === 'jump' &&
              input.up !== input.down,
          );
    if (canCaptureEscape && skill) {
      this.escape = { source: skill, down: input.down, up: input.up };
    }
    if (!p.hitstopTicks && this.escape) {
      const { up, down } = this.escape;
      this.clear();
      intent.type = 'jump';
      return { ...input, up, down };
    }
    return input;
  }
}

export type BufferedActionKind =
  | 'backstep'
  | 'skill_command'
  | 'skill_quickslot'
  | 'derived_backstep_attack'
  | 'derived_air_z'
  | 'derived_dash_attack'
  | 'guard'
  | 'basic_attack'
  | 'jump';

export interface BufferedActionDir {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

export interface BufferedActionEntry {
  kind: BufferedActionKind;
  priority: number;
  skill?: SkillDefinition;
  isCommand: boolean;
  discount?: CommandDiscount;
  /** V36 (WS-1 P0-1): Authoritative input source preserved across buffer ticks. */
  inputSource?: ResolvedCastInputSource;
  rawButton: string;
  dir: BufferedActionDir;
  sourceActionId: string | null;
  remainingTicks: number;
}

export function actionBufferPriority(kind: BufferedActionKind, skill?: SkillDefinition): number {
  if (kind === 'backstep') return 5;
  if (kind === 'skill_command' || kind === 'skill_quickslot') {
    if (skill && (skill.slotKey === 'R' || skill.slotKey === 'T' || skill.slotKey === 'Y')) {
      return 4;
    }
    return 3;
  }
  if (
    kind === 'derived_backstep_attack' ||
    kind === 'derived_air_z' ||
    kind === 'derived_dash_attack' ||
    kind === 'guard'
  ) {
    return 2;
  }
  if (kind === 'basic_attack') return 1;
  return 0;
}

function hashStr32(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * V34 (WS-B B0.4): Unified single-slot 6-tick ActionInputBuffer.
 * - Pauses aging during attacker hitstop ticks.
 * - Higher priority overrides lower; equal priority replaces with newest.
 * - Never re-feeds captured directions into CommandInputParser.
 * - Cleared on interrupt / room transition / revive; landing retains only ground-legal intents.
 */
export class ActionInputBuffer {
  private slot: BufferedActionEntry | null = null;

  public get current(): BufferedActionEntry | null {
    return this.slot;
  }

  public get displayLabel(): string | undefined {
    if (!this.slot) return undefined;
    if (this.slot.kind === 'backstep') return '后跳 / 折步';
    if (this.slot.kind === 'guard') return '格挡';
    if (this.slot.skill) return this.slot.skill.slotKey;
    return this.slot.rawButton;
  }

  public clear(): void {
    this.slot = null;
  }

  /** Advance age by 1 actionable tick (strictly frozen while attacker hitstopTicks > 0). */
  public tickAging(inHitstop: boolean): void {
    if (inHitstop || !this.slot) return;
    this.slot.remainingTicks -= 1;
    if (this.slot.remainingTicks <= 0) {
      this.slot = null;
    }
  }

  /** Offer a newly parsed candidate into the single slot (higher priority or equal-priority newest wins). */
  public offer(candidate: Omit<BufferedActionEntry, 'remainingTicks' | 'priority'> & { priority?: number }): boolean {
    const prio = candidate.priority ?? actionBufferPriority(candidate.kind, candidate.skill);
    if (this.slot && prio < this.slot.priority) {
      return false;
    }
    this.slot = {
      ...candidate,
      priority: prio,
      dir: { ...candidate.dir },
      remainingTicks: PRE_INPUT_BUFFER_TICKS,
    };
    return true;
  }

  public consume(): BufferedActionEntry | null {
    const out = this.slot;
    this.slot = null;
    return out;
  }

  /** On landing from jump/backstep, drop air-only intents and retain only ground-legal intents. */
  public retainGroundLegalOnLand(): void {
    if (!this.slot) return;
    if (this.slot.kind === 'derived_backstep_attack' || this.slot.kind === 'derived_air_z') {
      this.slot = null;
    }
  }

  /** Deterministic hash contribution for V34 state hash (zero visual fields). */
  public appendHash(words: number[]): void {
    if (!this.slot) {
      words.push(0);
      return;
    }
    const dirMask =
      (this.slot.dir.left ? 1 : 0) |
      (this.slot.dir.right ? 2 : 0) |
      (this.slot.dir.up ? 4 : 0) |
      (this.slot.dir.down ? 8 : 0);
    words.push(
      1,
      hashStr32(this.slot.kind),
      this.slot.priority | 0,
      this.slot.remainingTicks | 0,
      this.slot.isCommand ? 1 : 0,
      dirMask | 0,
      hashStr32(this.slot.skill?.id ?? ''),
      hashStr32(this.slot.rawButton),
      hashStr32(this.slot.sourceActionId ?? ''),
    );
  }
}
