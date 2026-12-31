import {
  resolvePlayerProtectionConfig,
  type ProtectionConfig,
} from './combatParity';
import {
  DUEL_MOVE_SPEED_X_DEFAULT,
  DUEL_MOVE_SPEED_Y_DEFAULT,
  evaluateDuelProtection,
} from './localDuelHelpers';
import {
  BACKSTEP_COOLDOWN_TICKS_V34,
  BACKSTEP_HORIZ_MAX_TICKS_V34,
  BACKSTEP_LAND_RECOVERY_TICKS_V34,
  BACKSTEP_START_Z_V34,
  BACKSTEP_VX_V34,
  BACKSTEP_VZ_V34,
  BASE_DASH_SPEED_X,
  BASE_GRAVITY,
  BASE_JUMP_VZ,
  BASE_WALK_SPEED_X,
  FIXED_DT,
  FIXED_FPS,
  QUICK_REBOUND_BUFFER_OPEN_REMAINING_V34,
  QUICK_REBOUND_MAX_INVULN_TICKS,
  QUICK_REBOUND_RECOVERY_TICKS_V34,
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
  WORLD_WIDTH,
  clamp,
} from './physics';
import { DOUBLE_TAP_DASH_GAP } from './input';
import { SeededPRNG, fnv1aHashRawU32 } from './rng';
import { projectClassSkillsForRules } from './skillRoster';
import type { SimulationConfigData } from './simulation';
import {
  CURRENT_WEAPON_RULES,
  type ClassId,
  type Facing,
  type SkillDefinition,
  type WeaponRules,
} from './types';
import {
  createEmptyDuelInput,
  encodeDuelInputMask,
  type DuelFighterInput,
  type DuelSeatNumber,
} from './duelInput';

export const LOCAL_DUEL_WORLD_WIDTH = WORLD_WIDTH; // Fixed 1280x720 fair stage!
export const LOCAL_DUEL_MAX_HP = 100_000;
export const LOCAL_DUEL_MAX_MP = 10_000;
export const LOCAL_DUEL_ROUND_TICKS = 90 * FIXED_FPS; // 90s = 5400 ticks!
export const LOCAL_DUEL_P1_START_X = 340;
export const LOCAL_DUEL_P2_START_X = LOCAL_DUEL_WORLD_WIDTH - LOCAL_DUEL_P1_START_X; // 940 (exact mirror!)
export const LOCAL_DUEL_START_Y = 390;
export const LOCAL_DUEL_GRAB_CLASH_PUSH_PX = 72;
export const LOCAL_DUEL_GRAB_CLASH_RECOVERY_TICKS = 12;

export type DuelFighterAction =
  | 'idle'
  | 'walk'
  | 'dash'
  | 'jump'
  | 'attack'
  | 'skill'
  | 'grab'
  | 'hitstun'
  | 'airborne'
  | 'downed'
  | 'quick_rebound'
  | 'clash_recover';

export interface DuelSkillSlotSpec {
  readonly slot: 'X' | 'Z' | 'GRAB' | 'A' | 'S' | 'D' | 'F';
  readonly skillId: string;
  readonly name: string;
  readonly startupTicks: number;
  readonly activeTicks: number;
  readonly totalTicks: number;
  readonly cooldownTicks: number;
  readonly reachX: number;
  readonly reachY: number;
  readonly baseDamage: number;
  readonly launches: boolean;
  readonly launchVz: number;
  readonly isGrab: boolean;
  readonly hitstunTicks: number;
}

export interface FairDuelFighterTemplate {
  readonly jobId: ClassId;
  readonly displayName: string;
  readonly maxHp: number;
  readonly maxMp: number;
  readonly moveSpeedX: number;
  readonly moveSpeedY: number;
  readonly skills: Readonly<Record<DuelSkillSlotSpec['slot'], DuelSkillSlotSpec>>;
}

export interface DuelFighterState {
  readonly seat: DuelSeatNumber;
  readonly template: FairDuelFighterTemplate;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: Facing;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  action: DuelFighterAction;
  activeSkillSlot: DuelSkillSlotSpec['slot'] | null;
  actionTick: number;
  actionTotalTicks: number;
  actionHitFired: boolean;
  hitstunTicks: number;
  downedTicks: number;
  invulnTicks: number;
  quickReboundTicks: number;
  clashRecoverTicks: number;
  cooldowns: Record<string, number>;
  // Symmetric player-vs-player protection (18% floating / 22% standing)
  airComboDamage: number;
  standingComboDamage: number;
  airHitsAfterCap: number;
  forcedKnockdownActive: boolean;
  floatingImmunityTicks: number;
  comboCount: number;
  totalDamageDealt: number;
  // V34 (ADR-3): LocalDuel symmetric basic-action parity fields (dash, ↓+jump backstep, 6t QR recovery + last-3t buffer)
  prevLeft: boolean;
  prevRight: boolean;
  prevJump: boolean;
  lastTapLeftTick: number;
  lastTapRightTick: number;
  dashDir: -1 | 0 | 1;
  backstep?: Facing;
  backstepTicks: number;
  backstepCdTicks: number;
  backstepLandRecoveryTicks: number;
  quickReboundRecoveryTicks: number;
  quickReboundBufferSlot: DuelSkillSlotSpec['slot'] | null;
}

export interface LocalDuelEvent {
  readonly tick: number;
  readonly type:
    | 'hit'
    | 'mutual_trade'
    | 'grab_hit'
    | 'grab_clash'
    | 'floating_protect'
    | 'standing_protect'
    | 'quick_rebound'
    | 'ko'
    | 'time_up';
  readonly actorSeat?: DuelSeatNumber;
  readonly targetSeat?: DuelSeatNumber;
  readonly damage?: number;
  readonly text: string;
}

export type LocalDuelWinner = 'p1' | 'p2' | 'draw' | null;

interface ActionHitCandidate {
  readonly seat: DuelSeatNumber;
  readonly spec: DuelSkillSlotSpec;
  readonly boxXMin: number;
  readonly boxXMax: number;
  readonly boxYMin: number;
  readonly boxYMax: number;
  readonly boxZMax: number;
}

function deriveNormalizedSlotSpec(
  slot: DuelSkillSlotSpec['slot'],
  rawSkill: SkillDefinition | undefined,
  weaponRules: WeaponRules = CURRENT_WEAPON_RULES,
): DuelSkillSlotSpec {
  const isGrab = slot === 'GRAB' || Boolean(rawSkill?.isGrab);
  const firstHit = rawSkill?.timeline.hits[0];
  const rawPct = firstHit?.percentValue ?? 120;
  // Normalize fair PvP damage cleanly across all 71 jobs (no personal gear/sets/CP/four-stats!)
  const clampedPct = clamp(rawPct, 90, 480);
  const isV34 = weaponRules >= 34;
  const slotDefaults: Record<
    DuelSkillSlotSpec['slot'],
    { startup: number; active: number; total: number; cd: number; reachX: number; reachY: number; dmg: number; launch: boolean; vz: number; hitstun: number }
  > = {
    X: { startup: 4, active: 3, total: 14, cd: 0, reachX: 98, reachY: 42, dmg: 2600, launch: false, vz: 0, hitstun: 14 },
    Z: { startup: 5, active: 4, total: 18, cd: 120, reachX: 112, reachY: 46, dmg: 3800, launch: true, vz: isV34 ? 420 : 10.5, hitstun: 20 },
    GRAB: { startup: 4, active: 4, total: 22, cd: 360, reachX: 88, reachY: 44, dmg: 5200, launch: false, vz: 0, hitstun: 26 },
    A: { startup: 6, active: 4, total: 22, cd: 240, reachX: 138, reachY: 50, dmg: Math.round(3600 + clampedPct * 6), launch: false, vz: 0, hitstun: 18 },
    S: { startup: 7, active: 5, total: 26, cd: 360, reachX: 152, reachY: 54, dmg: Math.round(4400 + clampedPct * 7), launch: true, vz: isV34 ? 460 : 11.2, hitstun: 22 },
    D: { startup: 8, active: 5, total: 28, cd: 480, reachX: 168, reachY: 58, dmg: Math.round(5200 + clampedPct * 8), launch: false, vz: 0, hitstun: 24 },
    F: { startup: 9, active: 5, total: 32, cd: 600, reachX: 185, reachY: 62, dmg: Math.round(6200 + clampedPct * 9), launch: true, vz: isV34 ? 460 : 11.8, hitstun: 26 },
  };
  const d = slotDefaults[slot];
  return {
    slot,
    skillId: rawSkill?.id ?? `duel_${slot.toLowerCase()}`,
    name: rawSkill?.name ?? (slot === 'GRAB' ? '武道抓取' : slot === 'X' ? '普通攻击' : `武道招式 ${slot}`),
    startupTicks: d.startup,
    activeTicks: d.active,
    totalTicks: d.total,
    cooldownTicks: d.cd,
    reachX: d.reachX,
    reachY: d.reachY,
    baseDamage: d.dmg,
    launches: isGrab ? false : d.launch,
    launchVz: isGrab ? 0 : d.vz,
    isGrab,
    hitstunTicks: d.hitstun,
  };
}

/**
 * C4-38: Build a 100% fair, normalized PvP template for ANY of the 71 jobs in `coreData.classPacks`.
 * Strictly ZERO inheritance of personal gear, sets, CP, club four-stats, contract, weapon swap, potions, or assist!
 */
export function buildFairDuelFighterTemplate(
  coreData: SimulationConfigData,
  jobId: ClassId,
  weaponRules: WeaponRules = CURRENT_WEAPON_RULES,
): FairDuelFighterTemplate {
  const pack = coreData.classPacks[jobId];
  if (!pack) {
    throw new Error(`Unknown duel jobId: ${String(jobId)}`);
  }
  // WS-1 P1-2: Local 2P Fair Duel strictly locks to historical rules=35 14-slot projection
  // so V36 extensions (e.g. launcher_bbq) NEVER change Launcher's GRAB source (launcher_z) or 13-bit duel symmetry!
  const historicalSkills = projectClassSkillsForRules(pack, [], 35);
  const bySlot = (slotKey: string) => historicalSkills.find((s) => s.slotKey === slotKey);
  const grabSkill = historicalSkills.find((s) => s.isGrab) ?? bySlot('Z');
  return {
    jobId,
    displayName: pack.classNameCn,
    maxHp: LOCAL_DUEL_MAX_HP,
    maxMp: LOCAL_DUEL_MAX_MP,
    moveSpeedX: DUEL_MOVE_SPEED_X_DEFAULT,
    moveSpeedY: DUEL_MOVE_SPEED_Y_DEFAULT,
    skills: {
      X: deriveNormalizedSlotSpec('X', bySlot('X'), weaponRules),
      Z: deriveNormalizedSlotSpec('Z', bySlot('Z'), weaponRules),
      GRAB: deriveNormalizedSlotSpec('GRAB', grabSkill, weaponRules),
      A: deriveNormalizedSlotSpec('A', bySlot('A'), weaponRules),
      S: deriveNormalizedSlotSpec('S', bySlot('S'), weaponRules),
      D: deriveNormalizedSlotSpec('D', bySlot('D'), weaponRules),
      F: deriveNormalizedSlotSpec('F', bySlot('F'), weaponRules),
    },
  };
}

/**
 * C4-38: Fengzhen Local 2P Fair Versus Engine.
 * - Fixed 1280×720 stage, symmetric fair templates for all 71 jobs.
 * - Strict 2-phase simultaneous adjudication per 60Hz tick:
 *   * Same-tick mutual hit trade (NEVER P1-first cancel!)
 *   * Simultaneous grab clash + symmetric pushback!
 * - Symmetric player protection (18% floating / 22% standing, gravity +0.35 cap 3.5, manual Quick Rebound max 90t, NO APC auto-rebound!).
 * - 90s timer commits same-tick damage BEFORE HP% tiebreak; double KO / equal HP% -> draw!
 * - ZERO save / campaign / account / vault / ladder mutation!
 */
export class LocalDuelEngine {
  public readonly weaponRules: WeaponRules;
  public readonly seed: number;
  public readonly protection: ProtectionConfig;
  public readonly p1: DuelFighterState;
  public readonly p2: DuelFighterState;
  public tick = 0;
  public remainingTicks = LOCAL_DUEL_ROUND_TICKS;
  public paused = false;
  public pauseReason: string | null = null;
  public winner: LocalDuelWinner = null;
  public events: LocalDuelEvent[] = [];
  public recordedSeat1Frames: Array<[number, number]> = [];
  public recordedSeat2Frames: Array<[number, number]> = [];
  private lastMask1 = -1;
  private lastMask2 = -1;
  private readonly rng1: SeededPRNG;
  private readonly rng2: SeededPRNG;

  constructor(params: {
    coreData: SimulationConfigData;
    p1JobId: ClassId;
    p2JobId: ClassId;
    seed?: number;
    weaponRules?: WeaponRules;
  }) {
    this.weaponRules = params.weaponRules ?? CURRENT_WEAPON_RULES;
    this.seed = params.seed ?? 20261219;
    // Symmetric player protection config (18% floating, 22% standing, allowsApcQuickRebound = false!)
    this.protection = resolvePlayerProtectionConfig(true);
    const tpl1 = buildFairDuelFighterTemplate(params.coreData, params.p1JobId, this.weaponRules);
    const tpl2 = buildFairDuelFighterTemplate(params.coreData, params.p2JobId, this.weaponRules);
    this.p1 = this.createFighter(1, tpl1, LOCAL_DUEL_P1_START_X, 1);
    this.p2 = this.createFighter(2, tpl2, LOCAL_DUEL_P2_START_X, -1);
    // Independent identical-seed streams per fighter guarantee 100% bit-exact mirror symmetry when seats swap!
    this.rng1 = new SeededPRNG(this.seed);
    this.rng2 = new SeededPRNG(this.seed);
  }

  private createFighter(
    seat: DuelSeatNumber,
    template: FairDuelFighterTemplate,
    startX: number,
    facing: Facing,
  ): DuelFighterState {
    return {
      seat,
      template,
      x: startX,
      y: LOCAL_DUEL_START_Y,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      facing,
      hp: template.maxHp,
      maxHp: template.maxHp,
      mp: template.maxMp,
      maxMp: template.maxMp,
      action: 'idle',
      activeSkillSlot: null,
      actionTick: 0,
      actionTotalTicks: 0,
      actionHitFired: false,
      hitstunTicks: 0,
      downedTicks: 0,
      invulnTicks: 0,
      quickReboundTicks: 0,
      clashRecoverTicks: 0,
      cooldowns: {},
      airComboDamage: 0,
      standingComboDamage: 0,
      airHitsAfterCap: 0,
      forcedKnockdownActive: false,
      floatingImmunityTicks: 0,
      comboCount: 0,
      totalDamageDealt: 0,
      prevLeft: false,
      prevRight: false,
      prevJump: false,
      lastTapLeftTick: -999,
      lastTapRightTick: -999,
      dashDir: 0,
      backstep: undefined,
      backstepTicks: 0,
      backstepCdTicks: 0,
      backstepLandRecoveryTicks: 0,
      quickReboundRecoveryTicks: 0,
      quickReboundBufferSlot: null,
    };
  }

  public setPaused(paused: boolean, reason: string | null = null): void {
    this.paused = paused;
    this.pauseReason = paused ? (reason ?? '对战暂停') : null;
  }

  public isMatchOver(): boolean {
    return this.winner !== null;
  }

  public step(rawP1: DuelFighterInput, rawP2: DuelFighterInput): void {
    if (this.paused || this.winner !== null) return;

    // Record compact input delta stream per seat
    const mask1 = encodeDuelInputMask(rawP1);
    const mask2 = encodeDuelInputMask(rawP2);
    if (mask1 !== this.lastMask1) {
      this.recordedSeat1Frames.push([this.tick, mask1]);
      this.lastMask1 = mask1;
    }
    if (mask2 !== this.lastMask2) {
      this.recordedSeat2Frames.push([this.tick, mask2]);
      this.lastMask2 = mask2;
    }

    this.tick += 1;
    this.remainingTicks = Math.max(0, this.remainingTicks - 1);

    // Phase A & B: Advance BOTH fighters independently and collect simultaneous hit/grab candidates!
    const cand1 = this.advanceFighterAndCollectHit(this.p1, rawP1);
    const cand2 = this.advanceFighterAndCollectHit(this.p2, rawP2);

    // Snapshot start-of-adjudication vulnerability & geometry BEFORE mutating either fighter!
    const p1Vuln = {
      x: this.p1.x,
      y: this.p1.y,
      z: this.p1.z,
      invuln: this.p1.invulnTicks > 0 || this.p1.action === 'quick_rebound',
      downed: this.p1.action === 'downed',
      canBeGrabbed:
        this.p1.invulnTicks <= 0 &&
        this.p1.action !== 'quick_rebound' &&
        this.p1.action !== 'downed' &&
        this.p1.z <= 28,
    };
    const p2Vuln = {
      x: this.p2.x,
      y: this.p2.y,
      z: this.p2.z,
      invuln: this.p2.invulnTicks > 0 || this.p2.action === 'quick_rebound',
      downed: this.p2.action === 'downed',
      canBeGrabbed:
        this.p2.invulnTicks <= 0 &&
        this.p2.action !== 'quick_rebound' &&
        this.p2.action !== 'downed' &&
        this.p2.z <= 28,
    };

    const overlaps = (cand: ActionHitCandidate | null, target: typeof p1Vuln): boolean => {
      if (!cand || target.invuln) return false;
      if (cand.spec.isGrab && !target.canBeGrabbed) return false;
      if (!cand.spec.isGrab && target.downed && !cand.spec.launches) return false;
      return (
        target.x >= cand.boxXMin - 24 &&
        target.x <= cand.boxXMax + 24 &&
        Math.abs(target.y - (cand.boxYMin + cand.boxYMax) * 0.5) <= (cand.boxYMax - cand.boxYMin) * 0.5 + 18 &&
        target.z <= cand.boxZMax
      );
    };

    const p1HitsP2 = overlaps(cand1, p2Vuln);
    const p2HitsP1 = overlaps(cand2, p1Vuln);

    // Phase C: Single Simultaneous Adjudication (ZERO P1-first advantage!)
    if (p1HitsP2 && p2HitsP1 && cand1!.spec.isGrab && cand2!.spec.isGrab) {
      // Simultaneous grab clash -> push both apart symmetrically, 0 damage, 12t recovery!
      const dir = this.p1.x <= this.p2.x ? -1 : 1;
      this.p1.x = clamp(this.p1.x + dir * LOCAL_DUEL_GRAB_CLASH_PUSH_PX, WALKABLE_X_MIN, WALKABLE_X_MAX);
      this.p2.x = clamp(this.p2.x - dir * LOCAL_DUEL_GRAB_CLASH_PUSH_PX, WALKABLE_X_MIN, WALKABLE_X_MAX);
      this.p1.action = 'clash_recover';
      this.p2.action = 'clash_recover';
      this.p1.activeSkillSlot = null;
      this.p2.activeSkillSlot = null;
      this.p1.clashRecoverTicks = LOCAL_DUEL_GRAB_CLASH_RECOVERY_TICKS;
      this.p2.clashRecoverTicks = LOCAL_DUEL_GRAB_CLASH_RECOVERY_TICKS;
      this.events.push({
        tick: this.tick,
        type: 'grab_clash',
        text: '⚔ 同刻抓投拆招！双方弹开！',
      });
    } else {
      // Compute both outcomes from frozen pre-mutation state BEFORE committing!
      const dmg1To2 = p1HitsP2 ? this.computeHitDamage(cand1!.spec, this.rng1) : 0;
      const dmg2To1 = p2HitsP1 ? this.computeHitDamage(cand2!.spec, this.rng2) : 0;

      if (p1HitsP2 && p2HitsP1) {
        this.events.push({
          tick: this.tick,
          type: 'mutual_trade',
          text: `⚡ 同帧相杀！1P -${dmg2To1} / 2P -${dmg1To2}`,
        });
      }
      if (p1HitsP2) {
        this.applyHitCommit(this.p1, this.p2, cand1!.spec, dmg1To2);
      }
      if (p2HitsP1) {
        this.applyHitCommit(this.p2, this.p1, cand2!.spec, dmg2To1);
      }
    }

    // Phase E: Same-tick damage already committed -> now resolve KO & 90s time-up tiebreak!
    const p1Dead = this.p1.hp <= 0;
    const p2Dead = this.p2.hp <= 0;
    if (p1Dead && p2Dead) {
      this.winner = 'draw';
      this.events.push({ tick: this.tick, type: 'ko', text: '双杀平局 (DOUBLE K.O.)' });
    } else if (p2Dead) {
      this.winner = 'p1';
      this.events.push({ tick: this.tick, type: 'ko', actorSeat: 1, targetSeat: 2, text: '1P 获胜 (K.O.)' });
    } else if (p1Dead) {
      this.winner = 'p2';
      this.events.push({ tick: this.tick, type: 'ko', actorSeat: 2, targetSeat: 1, text: '2P 获胜 (K.O.)' });
    } else if (this.remainingTicks <= 0) {
      // Exact integer ratio comparison: p1.hp * p2.maxHp vs p2.hp * p1.maxHp
      const lhs = this.p1.hp * this.p2.maxHp;
      const rhs = this.p2.hp * this.p1.maxHp;
      this.winner = lhs > rhs ? 'p1' : rhs > lhs ? 'p2' : 'draw';
      this.events.push({
        tick: this.tick,
        type: 'time_up',
        text: this.winner === 'draw' ? '时间到 · 同比例平局' : `时间到 · ${this.winner === 'p1' ? '1P' : '2P'} 胜出`,
      });
    }
  }

  private computeHitDamage(spec: DuelSkillSlotSpec, rng: SeededPRNG): number {
    // Small deterministic fair variance (0.98..1.02) using seat-independent symmetric RNG stream
    const roll = 0.98 + rng.nextFloat() * 0.04;
    return Math.max(1, Math.round(spec.baseDamage * roll));
  }

  private advanceFighterAndCollectHit(
    f: DuelFighterState,
    inp: DuelFighterInput,
  ): ActionHitCandidate | null {
    const isV34 = this.weaponRules >= 34;
    const prevLeft = f.prevLeft;
    const prevRight = f.prevRight;
    const prevJump = f.prevJump;
    const leftEdge = inp.left && !prevLeft && !inp.right;
    const rightEdge = inp.right && !prevRight && !inp.left;
    const jumpEdge = inp.jump && !prevJump;
    f.prevLeft = inp.left;
    f.prevRight = inp.right;
    f.prevJump = inp.jump;

    if (isV34) {
      if (f.backstepCdTicks > 0) f.backstepCdTicks = Math.max(0, f.backstepCdTicks - 1);
      if (inp.left && inp.right) {
        f.dashDir = 0;
      } else {
        if (leftEdge) {
          if (this.tick - f.lastTapLeftTick <= DOUBLE_TAP_DASH_GAP) {
            f.dashDir = -1;
          }
          f.lastTapLeftTick = this.tick;
        }
        if (rightEdge) {
          if (this.tick - f.lastTapRightTick <= DOUBLE_TAP_DASH_GAP) {
            f.dashDir = 1;
          }
          f.lastTapRightTick = this.tick;
        }
        if ((f.dashDir === -1 && !inp.left) || (f.dashDir === 1 && !inp.right)) {
          f.dashDir = 0;
        }
      }
    }

    // Cooldowns & temporary immunities
    for (const k of Object.keys(f.cooldowns)) {
      if ((f.cooldowns[k] ?? 0) > 0) f.cooldowns[k] = Math.max(0, f.cooldowns[k]! - 1);
    }
    if (f.invulnTicks > 0) f.invulnTicks -= 1;
    if (f.floatingImmunityTicks > 0) f.floatingImmunityTicks -= 1;

    // Clash recovery
    if (f.action === 'clash_recover') {
      f.dashDir = 0;
      f.clashRecoverTicks -= 1;
      if (f.clashRecoverTicks <= 0) f.action = 'idle';
      return null;
    }

    // Manual Quick Rebound (MAX 90 ticks; STRICTLY driven by player's own button — ZERO APC auto-rebound!)
    if (f.action === 'quick_rebound') {
      f.dashDir = 0;
      f.quickReboundTicks += 1;
      if (!inp.quickRebound || f.quickReboundTicks >= QUICK_REBOUND_MAX_INVULN_TICKS) {
        f.action = 'idle';
        f.quickReboundTicks = 0;
        f.invulnTicks = 0;
        if (isV34) {
          f.quickReboundRecoveryTicks = QUICK_REBOUND_RECOVERY_TICKS_V34;
          f.quickReboundBufferSlot = null;
        }
      }
      return null;
    }

    // V34 (ADR-3): 6-tick vulnerable Quick Rebound recovery; only final 3 ticks (remaining 3, 2, 1) accept 1 buffered action
    if (isV34 && f.quickReboundRecoveryTicks > 0) {
      f.dashDir = 0;
      if (f.quickReboundRecoveryTicks <= QUICK_REBOUND_BUFFER_OPEN_REMAINING_V34) {
        const req = this.pickRequestedSlot(f, inp);
        if (req) {
          f.quickReboundBufferSlot = req;
        }
      }
      f.quickReboundRecoveryTicks -= 1;
      return null;
    }

    // Downed state: manual Quick Rebound entry ONLY when player presses quickRebound!
    if (f.action === 'downed') {
      f.dashDir = 0;
      if (inp.quickRebound) {
        f.action = 'quick_rebound';
        f.quickReboundTicks = 1;
        f.downedTicks = 0;
        f.invulnTicks = QUICK_REBOUND_MAX_INVULN_TICKS;
        this.resetComboProtection(f);
        this.events.push({
          tick: this.tick,
          type: 'quick_rebound',
          actorSeat: f.seat,
          text: `${f.seat}P 手动受身蹲伏！`,
        });
        return null;
      }
      f.downedTicks -= 1;
      if (f.downedTicks <= 0) {
        f.action = 'idle';
        f.invulnTicks = 18;
        this.resetComboProtection(f);
      }
      return null;
    }

    // V34 (ADR-3): Active backstep ballistic arc (24t horiz cap + straight fall, 2t landing recovery, 12t CD)
    if (isV34 && f.action === 'jump' && f.backstep) {
      f.dashDir = 0;
      f.facing = f.backstep;
      const nextBsTick = f.backstepTicks + 1;
      f.backstepTicks = nextBsTick;
      if (nextBsTick <= BACKSTEP_HORIZ_MAX_TICKS_V34) {
        f.x = clamp(f.x - f.backstep * BACKSTEP_VX_V34 * FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX);
      }
      f.z += f.vz * FIXED_DT;
      f.vz -= BASE_GRAVITY * FIXED_DT;
      if (f.z <= 0) {
        f.z = 0;
        f.vz = 0;
        f.backstep = undefined;
        f.backstepTicks = 0;
        f.action = 'idle';
        f.backstepLandRecoveryTicks = BACKSTEP_LAND_RECOVERY_TICKS_V34;
        f.backstepCdTicks = BACKSTEP_COOLDOWN_TICKS_V34;
      }
      return null;
    }

    // V34 (ADR-3): Backstep 2-tick landing recovery (explicit skills Z/GRAB/A/S/D/F may cancel; walk/X/jump blocked)
    if (isV34 && f.backstepLandRecoveryTicks > 0) {
      f.backstepLandRecoveryTicks -= 1;
      const cancelSlot = this.pickRequestedSlot(f, inp);
      if (cancelSlot && cancelSlot !== 'X') {
        f.backstepLandRecoveryTicks = 0;
        const spec = f.template.skills[cancelSlot];
        f.activeSkillSlot = cancelSlot;
        f.action = spec.isGrab ? 'grab' : 'skill';
        f.actionTick = 0;
        f.actionTotalTicks = spec.totalTicks;
        f.actionHitFired = false;
        f.dashDir = 0;
        if (spec.cooldownTicks > 0) {
          f.cooldowns[cancelSlot] = spec.cooldownTicks;
        }
        return null;
      }
      return null;
    }

    // Airborne / hitstun physics
    if (isV34) {
      if (f.action === 'airborne' || f.action === 'jump' || f.z > 0 || f.vz > 0) {
        const gravMult = Math.min(3.5, 1 + f.airHitsAfterCap * 0.35);
        f.vz -= BASE_GRAVITY * gravMult * FIXED_DT;
        f.z += f.vz * FIXED_DT;
        f.x = clamp(f.x + f.vx, WALKABLE_X_MIN, WALKABLE_X_MAX);
        if (f.z <= 0) {
          f.z = 0;
          f.vz = 0;
          f.vx = 0;
          if (f.action === 'airborne') {
            f.action = 'downed';
            f.downedTicks = 28;
            f.forcedKnockdownActive = false;
            return null;
          } else if (f.action === 'jump') {
            f.action = 'idle';
          }
        }
        if (f.action === 'airborne') {
          f.dashDir = 0;
          return null;
        }
      }
    } else if (f.action === 'airborne' || f.z > 0) {
      const gravMult = Math.min(3.5, 1 + f.airHitsAfterCap * 0.35);
      f.vz -= BASE_GRAVITY * gravMult;
      f.z += f.vz;
      f.x = clamp(f.x + f.vx, WALKABLE_X_MIN, WALKABLE_X_MAX);
      if (f.z <= 0) {
        f.z = 0;
        f.vz = 0;
        f.vx = 0;
        if (f.action === 'airborne') {
          f.action = 'downed';
          f.downedTicks = 28;
          f.forcedKnockdownActive = false;
        } else if (f.action === 'jump') {
          f.action = 'idle';
        }
      }
      if (f.action === 'airborne') return null;
    }

    if (f.action === 'hitstun') {
      f.dashDir = 0;
      f.hitstunTicks -= 1;
      if (f.hitstunTicks <= 0) {
        f.action = 'idle';
        this.resetComboProtection(f);
      }
      return null;
    }

    // Active attack / skill / grab timeline
    if (f.activeSkillSlot) {
      f.dashDir = 0;
      const spec = f.template.skills[f.activeSkillSlot];
      f.actionTick += 1;
      let candidate: ActionHitCandidate | null = null;
      if (
        !f.actionHitFired &&
        f.actionTick >= spec.startupTicks &&
        f.actionTick < spec.startupTicks + spec.activeTicks
      ) {
        f.actionHitFired = true;
        const x1 = f.x;
        const x2 = f.x + f.facing * spec.reachX;
        candidate = {
          seat: f.seat,
          spec,
          boxXMin: Math.min(x1, x2),
          boxXMax: Math.max(x1, x2),
          boxYMin: f.y - spec.reachY,
          boxYMax: f.y + spec.reachY,
          boxZMax: f.z + 110,
        };
      }
      if (f.actionTick >= f.actionTotalTicks) {
        f.activeSkillSlot = null;
        f.action = isV34 && f.z > 0 ? 'jump' : 'idle';
        f.actionTick = 0;
      }
      return candidate;
    }

    // Grounded neutral/walk/dash: check V34 ↓+Jump Backstep before regular actions/jump
    if (isV34 && inp.down && !inp.up && jumpEdge && f.z === 0 && f.action !== 'jump' && f.backstepCdTicks <= 0) {
      f.backstep = f.facing;
      f.backstepTicks = 0;
      f.z = BACKSTEP_START_Z_V34;
      f.vz = BACKSTEP_VZ_V34;
      f.action = 'jump';
      f.dashDir = 0;
      f.quickReboundBufferSlot = null;
      return null;
    }

    // Grounded neutral/walk: check new action inputs (plus V34 Quick Rebound last-3t buffer)
    let requestedSlot = this.pickRequestedSlot(f, inp);
    if (isV34 && !requestedSlot && f.quickReboundBufferSlot) {
      const buffered = f.quickReboundBufferSlot;
      f.quickReboundBufferSlot = null;
      if ((f.cooldowns[buffered] ?? 0) <= 0) {
        requestedSlot = buffered;
      }
    } else if (isV34 && requestedSlot) {
      f.quickReboundBufferSlot = null;
    }
    if (requestedSlot) {
      const spec = f.template.skills[requestedSlot];
      f.activeSkillSlot = requestedSlot;
      f.action = spec.isGrab ? 'grab' : requestedSlot === 'X' ? 'attack' : 'skill';
      f.actionTick = 0;
      f.actionTotalTicks = spec.totalTicks;
      f.actionHitFired = false;
      f.dashDir = 0;
      if (spec.cooldownTicks > 0) {
        f.cooldowns[requestedSlot] = spec.cooldownTicks;
      }
      return null;
    }

    // Jump (never convert a CD-blocked V34 ↓+Jump backstep press into a vertical jump!)
    if (inp.jump && !(isV34 && inp.down && !inp.up) && f.z === 0 && (!isV34 || f.action !== 'jump')) {
      f.action = 'jump';
      f.vz = BASE_JUMP_VZ;
      f.dashDir = 0;
      return null;
    }

    // Walk / Dash / Facing
    const dx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const dy = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
    if (dx !== 0) f.facing = dx > 0 ? 1 : -1;
    const isDashing = isV34 && f.z === 0 && f.dashDir !== 0 && dx === f.dashDir;
    const speedX = isDashing
      ? f.template.moveSpeedX * (BASE_DASH_SPEED_X / BASE_WALK_SPEED_X)
      : f.template.moveSpeedX;
    f.x = clamp(f.x + dx * speedX, WALKABLE_X_MIN, WALKABLE_X_MAX);
    f.y = clamp(f.y + dy * f.template.moveSpeedY, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
    if (isV34 && (f.z > 0 || f.vz > 0)) {
      f.action = 'jump';
    } else if (isDashing) {
      f.action = 'dash';
    } else {
      f.action = dx !== 0 || dy !== 0 ? 'walk' : 'idle';
    }
    return null;
  }

  private pickRequestedSlot(
    f: DuelFighterState,
    inp: DuelFighterInput,
  ): DuelSkillSlotSpec['slot'] | null {
    const order: Array<[boolean, DuelSkillSlotSpec['slot']]> = [
      [inp.grab, 'GRAB'],
      [inp.slotF, 'F'],
      [inp.slotD, 'D'],
      [inp.slotS, 'S'],
      [inp.slotA, 'A'],
      [inp.skillZ, 'Z'],
      [inp.attack, 'X'],
    ];
    for (const [pressed, slot] of order) {
      if (pressed && (f.cooldowns[slot] ?? 0) <= 0) return slot;
    }
    return null;
  }

  private applyHitCommit(
    attacker: DuelFighterState,
    defender: DuelFighterState,
    spec: DuelSkillSlotSpec,
    damage: number,
  ): void {
    defender.hp = Math.max(0, defender.hp - damage);
    attacker.totalDamageDealt += damage;
    attacker.comboCount += 1;
    defender.activeSkillSlot = null;
    defender.actionTick = 0;
    defender.dashDir = 0;
    defender.backstep = undefined;
    defender.backstepTicks = 0;
    defender.backstepLandRecoveryTicks = 0;
    defender.quickReboundRecoveryTicks = 0;
    defender.quickReboundBufferSlot = null;

    const wasAirborne = defender.z > 0 || defender.action === 'airborne';
    if (spec.isGrab) {
      // Grab cleanly connects & puts defender downed for manual quick rebound opportunity
      defender.action = 'downed';
      defender.downedTicks = 28;
      defender.z = 0;
      defender.vz = 0;
      this.events.push({
        tick: this.tick,
        type: 'grab_hit',
        actorSeat: attacker.seat,
        targetSeat: defender.seat,
        damage,
        text: `${attacker.seat}P 抓取命中 -${damage}`,
      });
      return;
    }

    const prot = evaluateDuelProtection({
      wasAirborne,
      launches: spec.launches,
      damage,
      maxHp: defender.maxHp,
      airComboDamage: defender.airComboDamage,
      standingComboDamage: defender.standingComboDamage,
      airHitsAfterCap: defender.airHitsAfterCap,
      config: this.protection,
    });
    defender.airComboDamage = prot.airComboDamage;
    defender.standingComboDamage = prot.standingComboDamage;
    defender.airHitsAfterCap = prot.airHitsAfterCap;

    if (prot.triggeredStandingKnockdown) {
      defender.action = 'downed';
      defender.downedTicks = 30;
      defender.forcedKnockdownActive = true;
      this.events.push({
        tick: this.tick,
        type: 'standing_protect',
        actorSeat: attacker.seat,
        targetSeat: defender.seat,
        damage,
        text: `${defender.seat}P 站立保护 (22%) 强制倒地！`,
      });
    } else if (wasAirborne || (spec.launches && defender.floatingImmunityTicks <= 0)) {
      defender.action = 'airborne';
      if (this.weaponRules >= 34) {
        const airJuggleFloorVz = 300; // px/s (aligned with Z=420 from legacy 7.5/10.5)
        const protectMinVz = 132; // px/s (2.2 px/t * 60 fps)
        defender.vz = prot.triggeredFloatingGravity
          ? Math.max(protectMinVz, spec.launchVz * 0.55)
          : spec.launchVz || airJuggleFloorVz;
      } else {
        defender.vz = prot.triggeredFloatingGravity
          ? Math.max(2.2, spec.launchVz * 0.55)
          : spec.launchVz || 7.5;
      }
      defender.vx = attacker.facing * 2.4;
      if (prot.triggeredFloatingGravity) {
        this.events.push({
          tick: this.tick,
          type: 'floating_protect',
          actorSeat: attacker.seat,
          targetSeat: defender.seat,
          damage,
          text: `${defender.seat}P 浮空保护 (18%) 重力加速！`,
        });
      }
    } else {
      defender.action = 'hitstun';
      defender.hitstunTicks = spec.hitstunTicks;
      defender.x = clamp(defender.x + attacker.facing * 12, WALKABLE_X_MIN, WALKABLE_X_MAX);
    }

    this.events.push({
      tick: this.tick,
      type: 'hit',
      actorSeat: attacker.seat,
      targetSeat: defender.seat,
      damage,
      text: `${attacker.seat}P 命中 -${damage}`,
    });
  }

  private resetComboProtection(f: DuelFighterState): void {
    f.airComboDamage = 0;
    f.standingComboDamage = 0;
    f.airHitsAfterCap = 0;
    f.forcedKnockdownActive = false;
  }

  /** Bit-exact deterministic state hash for Local Duel Replay verification across 30/60/120/144 Hz! */
  public computeStateHash(): string {
    const words: number[] = [
      this.tick >>> 0,
      this.remainingTicks >>> 0,
      this.winner === 'p1' ? 1 : this.winner === 'p2' ? 2 : this.winner === 'draw' ? 3 : 0,
    ];
    for (const f of [this.p1, this.p2]) {
      words.push(
        Math.round(f.x * 1_000) | 0,
        Math.round(f.y * 1_000) | 0,
        Math.round(f.z * 1_000) | 0,
        f.facing | 0,
        f.hp | 0,
        f.mp | 0,
        f.hitstunTicks | 0,
        f.downedTicks | 0,
        f.invulnTicks | 0,
        f.quickReboundTicks | 0,
        f.airComboDamage | 0,
        f.standingComboDamage | 0,
        f.airHitsAfterCap | 0,
        f.totalDamageDealt | 0,
      );
      if (this.weaponRules >= 34) {
        const actionCode =
          f.action === 'idle' ? 0 :
          f.action === 'walk' ? 1 :
          f.action === 'dash' ? 2 :
          f.action === 'jump' ? 3 :
          f.action === 'attack' ? 4 :
          f.action === 'skill' ? 5 :
          f.action === 'grab' ? 6 :
          f.action === 'hitstun' ? 7 :
          f.action === 'airborne' ? 8 :
          f.action === 'downed' ? 9 :
          f.action === 'quick_rebound' ? 10 : 11;
        const bufCode =
          f.quickReboundBufferSlot === 'X' ? 1 :
          f.quickReboundBufferSlot === 'Z' ? 2 :
          f.quickReboundBufferSlot === 'GRAB' ? 3 :
          f.quickReboundBufferSlot === 'A' ? 4 :
          f.quickReboundBufferSlot === 'S' ? 5 :
          f.quickReboundBufferSlot === 'D' ? 6 :
          f.quickReboundBufferSlot === 'F' ? 7 : 0;
        words.push(
          actionCode,
          f.dashDir | 0,
          (f.backstep ?? 0) | 0,
          f.backstepTicks | 0,
          f.backstepCdTicks | 0,
          f.backstepLandRecoveryTicks | 0,
          f.quickReboundRecoveryTicks | 0,
          bufCode,
        );
      }
    }
    return fnv1aHashRawU32(words);
  }
}

export { createEmptyDuelInput };
