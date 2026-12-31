import { caption } from '@core/displayNames';
import { createEmptyRawInput } from '../input';
import {
  clamp,
  FIXED_DT,
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
} from '../physics';
import { hasActiveStatus } from '../statusRules';
import type { PlayableJobId, ResolvedHotbarLayoutResult } from '../progression';
import type { RawInputState, SkillDefinition } from '../types';
import {
  collectFighterDamageMods,
  onFighterHitConfirmed,
  tickFighterState,
  transformFighterSkillOnCast,
  tryInterceptFighterInput,
} from './fighter';
import {
  collectGunnerDamageMods,
  onGunnerHitConfirmed,
  tickGunnerState,
  transformGunnerSkillOnCast,
  tryInterceptGunnerInput,
} from './gunner';
import {
  collectMageDamageMods,
  EL_MOBILE_CAST_SKILLS,
  EL_MOBILE_CAST_SPEED_MULT,
  onMageHitConfirmed,
  tickMageState,
  transformMageSkillOnCast,
  tryInterceptMageInput,
} from './mage';
import {
  collectPriestDamageMods,
  onPriestHitConfirmed,
  tickPriestState,
  transformPriestSkillOnCast,
  tryInterceptPriestInput,
} from './priest';
import {
  ASURA_FRUSTRATION_WINDOW,
  BZ_DIEHARD_DR_RATIO,
  collectSlayerDamageMods,
  onSlayerHitConfirmed,
  tickSlayerState,
  transformSlayerSkillOnCast,
  tryInterceptSlayerInput,
} from './slayer';
import {
  createInitialProfessionState,
  exportCrossRoomSnapshot,
  resetRoomLocalState,
  restoreCrossRoomSnapshot,
  type ProfessionRuntimeState,
} from './state';
import {
  computeRisingEdges,
  isProfessionTargetAttackable,
  type ProfessionActionPrompt,
  type ProfessionCrossRoomSnapshot,
  type ProfessionDamageMods,
  type ProfessionEdgeSnapshot,
  type ProfessionEngineCallbacks,
  type ProfessionTarget,
} from './types';

function hashStr32(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Distance from point P to segment AB in 2D. */
function distPointToSegment2D(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

/** Returns true iff moving from P->Q genuinely crosses segment AB (works for horizontal, vertical, diagonal, and same-point!). */
function crossedWhiteTigerLine(
  px: number,
  py: number,
  qx: number,
  qy: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): boolean {
  const moveDist = Math.hypot(qx - px, qy - py);
  if (moveDist < 0.5) return false; // Stationary targets NEVER trigger!

  const lineLen = Math.hypot(bx - ax, by - ay);
  if (lineLen < 12) {
    // Degenerate same-point endpoints: require entering from outside (> 28px) into <= 28px!
    const startDist = Math.hypot(px - ax, py - ay);
    if (startDist <= 28) return false;
    return distPointToSegment2D(ax, ay, px, py, qx, qy) <= 28;
  }

  // 1. Strict transverse 2D segment intersection (handles fast sweeps and diagonal lines cleanly!)
  const cross = (ux: number, uy: number, vx: number, vy: number) => ux * vy - uy * vx;
  const d1 = cross(bx - ax, by - ay, px - ax, py - ay);
  const d2 = cross(bx - ax, by - ay, qx - ax, qy - ay);
  const d3 = cross(qx - px, qy - py, ax - px, ay - py);
  const d4 = cross(qx - px, qy - py, bx - px, by - py);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 >= 0 && d4 <= 0) || (d3 <= 0 && d4 >= 0))) {
    return true;
  }

  // 2. Band entry from strictly outside (> 18px) into the lightning line (<= 18px) — e.g. walking onto the line or collinear entry
  const band = 18;
  const distPrev = distPointToSegment2D(px, py, ax, ay, bx, by);
  const distCurr = distPointToSegment2D(qx, qy, ax, ay, bx, by);
  if (distPrev > band && distCurr <= band) {
    return true;
  }
  return false;
}

export class ProfessionActionController {
  public readonly state: ProfessionRuntimeState = createInitialProfessionState();
  private lastEdges: ProfessionEdgeSnapshot = {
    left: false,
    right: false,
    up: false,
    down: false,
    attack: false,
    skillZ: false,
    jump: false,
    space: false,
    slots: {},
  };
  private bufferedHitstopEdges: ProfessionEdgeSnapshot | null = null;
  private bufferedHitstopInput: RawInputState | null = null;
  private currentCastId = 0;

  public resetAll(): void {
    Object.assign(this.state, createInitialProfessionState());
    this.bufferedHitstopEdges = null;
    this.bufferedHitstopInput = null;
    this.currentCastId = 0;
  }

  public resetRoom(weaponRules = 27): void {
    resetRoomLocalState(this.state);
    if (weaponRules >= 36) {
      this.state.prevInput = createEmptyRawInput();
    }
    this.bufferedHitstopEdges = null;
    this.bufferedHitstopInput = null;
  }

  public onPlayerInterrupted(): void {
    // Hard-CC / hitstun / downed cancels short-lived stance & active catch chains cleanly
    this.state.wmFlowEntryFrom = 0;
    this.state.wmFlowEntryUntil = 0;
    this.state.wmFlowStanceUntil = 0;
    this.state.rgStylishWindowFrom = 0;
    this.state.rgStylishWindowUntil = 0;
    this.state.rgStylishChainCount = 0;
    this.state.rgGunhawk = null;
    this.state.rgFlight = undefined;
    this.state.elLockedCastPoint = null;
    this.state.sbFourCircleWindowUntil = 0;
    this.state.strikerLightningDance = null;
    this.state.monkDuckWindowUntil = 0;
    this.state.monkDuckCancelWindowUntil = 0;
    this.state.asuraBackstepDodgeCastTick = -1;
    this.state.asuraFrustrationWindowUntil = 0;
    this.state.summonerRingArmed = false;
    this.state.summonerRingHoldTicks = 0;
    this.state.summonerRingHoldKey = null;
    this.state.summonerRingIsCommand = false;
  }

  /** B3-07: Track Asura backstep-dodge against an enemy windup/active attack and open Frustration window on landing. */
  public onBackstepTick(
    weaponRules: number,
    jobId: PlayableJobId,
    tick: number,
    landed: boolean,
    threatNearby: boolean,
  ): void {
    if (weaponRules < 27 || jobId !== 'asura') return;
    if (threatNearby && this.state.asuraBackstepDodgeCastTick < 0) {
      this.state.asuraBackstepDodgeCastTick = tick;
    }
    if (landed && this.state.asuraBackstepDodgeCastTick >= 0) {
      this.state.asuraBackstepDodgeCastTick = -1;
      this.state.asuraFrustrationWindowUntil = tick + ASURA_FRUSTRATION_WINDOW;
    }
  }

  public exportCrossRoomState(currentTick: number): ProfessionCrossRoomSnapshot {
    return exportCrossRoomSnapshot(this.state, currentTick);
  }

  public restoreCrossRoomState(snap: ProfessionCrossRoomSnapshot | undefined, currentTick: number): void {
    restoreCrossRoomSnapshot(this.state, snap, currentTick);
  }

  /**
   * B3 §2.3: During attacker hitstop freeze, buffer at most ONE rising edge without advancing actionable windows!
   * Actionable windows extend by +1 tick per frozen tick so hitstop never eats window frames.
   */
  public onHitstopTick(input: RawInputState, tick: number): void {
    const edges = computeRisingEdges(input, this.state.prevInput);
    this.state.prevInput = {
      ...input,
      quickSlots: { ...input.quickSlots },
    };
    const st = this.state;
    // Freeze actionable windows during hitstop (+1 tick each)
    if (st.wmFlowEntryUntil >= tick) st.wmFlowEntryUntil += 1;
    if (st.wmFlowStanceUntil >= tick) st.wmFlowStanceUntil += 1;
    if (st.bzDiehardWindowUntil >= tick) st.bzDiehardWindowUntil += 1;
    if (st.rgStylishWindowUntil >= tick) st.rgStylishWindowUntil += 1;
    if (st.asuraFrustrationWindowUntil >= tick) st.asuraFrustrationWindowUntil += 1;
    if (st.sbFourCircleWindowUntil >= tick) st.sbFourCircleWindowUntil += 1;
    if (st.nenBeadReleaseWindowUntil >= tick) st.nenBeadReleaseWindowUntil += 1;
    if (st.brawlerVenomWindowUntil >= tick) st.brawlerVenomWindowUntil += 1;
    if (st.grapplerThrowWindowUntil >= tick) st.grapplerThrowWindowUntil += 1;
    if (st.summonerHiveWindowUntil >= tick) st.summonerHiveWindowUntil += 1;
    if (st.crusaderGraceWindowUntil >= tick) st.crusaderGraceWindowUntil += 1;
    if (st.monkDuckWindowUntil >= tick) st.monkDuckWindowUntil += 1;
    if (st.monkDuckCancelWindowUntil >= tick) st.monkDuckCancelWindowUntil += 1;
    if (st.exorcistTortoiseWindowUntil >= tick) st.exorcistTortoiseWindowUntil += 1;
    if (st.avengerStrikeWindowUntil >= tick) st.avengerStrikeWindowUntil += 1;

    const hasAnyEdge =
      edges.attack ||
      edges.skillZ ||
      edges.jump ||
      edges.space ||
      Object.values(edges.slots).some(Boolean);
    // Keep at most ONE buffered edge during hitstop (first fresh press wins, never queues multiple!)
    if (hasAnyEdge && !this.bufferedHitstopEdges) {
      this.bufferedHitstopEdges = edges;
      this.bufferedHitstopInput = { ...input, quickSlots: { ...input.quickSlots } };
    }
  }

  /** Capture rising edges ONCE per actionable simulation tick (flushing any single hitstop-buffered edge). */
  public sampleEdges(input: RawInputState): { edges: ProfessionEdgeSnapshot; effectiveInput: RawInputState } {
    const fresh = computeRisingEdges(input, this.state.prevInput);
    this.state.prevInput = {
      ...input,
      quickSlots: { ...input.quickSlots },
    };
    if (this.bufferedHitstopEdges) {
      const b = this.bufferedHitstopEdges;
      const mergedSlots: Record<string, boolean> = { ...fresh.slots };
      for (const [k, v] of Object.entries(b.slots)) {
        if (v) mergedSlots[k] = true;
      }
      this.lastEdges = {
        left: fresh.left || b.left,
        right: fresh.right || b.right,
        up: fresh.up || b.up,
        down: fresh.down || b.down,
        attack: fresh.attack || b.attack,
        skillZ: fresh.skillZ || b.skillZ,
        jump: fresh.jump || b.jump,
        space: fresh.space || b.space,
        slots: mergedSlots,
      };
      const effInput = this.bufferedHitstopInput ?? input;
      this.bufferedHitstopEdges = null;
      this.bufferedHitstopInput = null;
      return { edges: this.lastEdges, effectiveInput: effInput };
    }
    this.lastEdges = fresh;
    return { edges: this.lastEdges, effectiveInput: input };
  }

  public getCurrentCastId(): number {
    return this.currentCastId;
  }

  /** Intercept exclusive profession inputs before normal skill/jump/attack processing. */
  public tryInterceptInput(ctx: ProfessionEngineCallbacks, input: RawInputState): boolean {
    if (ctx.weaponRules < 27) return false;
    const edges = this.lastEdges;
    if (tryInterceptSlayerInput(this.state, ctx, input, edges)) return true;
    if (tryInterceptFighterInput(this.state, ctx, input, edges)) return true;
    if (tryInterceptGunnerInput(this.state, ctx, input, edges)) return true;
    if (tryInterceptMageInput(this.state, ctx, input, edges)) return true;
    if (tryInterceptPriestInput(this.state, ctx, input, edges)) return true;
    return false;
  }

  /**
   * Elementalist Mobile Cast (B3-05):
   * During H/W charge hold, Left/Right moves player at 45% walk speed (respecting immobilize & single slow).
   * When charge releases, locks cast point ONCE so later movement never drags active hitboxes!
   */
  public stepMobileCast(
    ctx: ProfessionEngineCallbacks,
    input: RawInputState,
    chargeTicks: number,
    released: boolean,
    baseWalkSpeedX: number,
    moveSpeedPct: number,
    slowMult: number,
  ): void {
    if (ctx.weaponRules < 27 || ctx.jobId !== 'elementalist') return;
    const p = ctx.player;
    const active = p.activeSkill;
    if (!active || !EL_MOBILE_CAST_SKILLS.has(active.id)) return;

    if (chargeTicks > 0 && !released) {
      const immob = Boolean(p.statuses && hasActiveStatus(p.statuses, 'immobilize'));
      if (!immob) {
        const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        if (dx !== 0) {
          const ms = baseWalkSpeedX * (1 + moveSpeedPct / 100) * slowMult * EL_MOBILE_CAST_SPEED_MULT;
          p.x = clamp(p.x + dx * ms * FIXED_DT, WALKABLE_X_MIN, ctx.walkXMax ?? WALKABLE_X_MAX);
          this.state.lastTriggeredAction = 'el_mobile_cast';
          this.state.lastTriggeredTick = ctx.tick;
        }
      }
    } else if (released && chargeTicks > 0 && (!this.state.elLockedCastPoint || this.state.elLockedCastPoint.castId !== this.currentCastId)) {
      this.state.elLockedCastPoint = { x: p.x, y: p.y, castId: this.currentCastId };
      this.state.lastTriggeredAction = 'el_mobile_cast_lock';
      this.state.lastTriggeredTick = ctx.tick;
    }
  }

  /** Return locked Elementalist cast anchor if active for this cast, else null. */
  public getLockedCastAnchor(skillId: string): { x: number; y: number } | null {
    if (!EL_MOBILE_CAST_SKILLS.has(skillId)) return null;
    if (this.state.elLockedCastPoint && this.state.elLockedCastPoint.castId === this.currentCastId) {
      return { x: this.state.elLockedCastPoint.x, y: this.state.elLockedCastPoint.y };
    }
    return null;
  }

  /** Apply per-cast skill transformations (strictly returns a cast-local copy!). */
  public transformSkillOnCast(ctx: ProfessionEngineCallbacks, skill: SkillDefinition): SkillDefinition {
    if (ctx.weaponRules < 27) return skill;
    const castId = ++this.state.castCounter;
    this.currentCastId = castId;
    let out = transformSlayerSkillOnCast(this.state, ctx, skill, castId);
    out = transformFighterSkillOnCast(this.state, ctx, out, castId);
    out = transformGunnerSkillOnCast(this.state, ctx, out, castId);
    out = transformMageSkillOnCast(this.state, ctx, out, castId);
    out = transformPriestSkillOnCast(this.state, ctx, out, castId);
    return out;
  }

  /** Gather pre-hit damage/penetration/element modifiers for calculateDamage. */
  public collectDamageMods(
    ctx: ProfessionEngineCallbacks,
    skill: SkillDefinition,
    hitIndex: number,
    target: ProfessionTarget,
  ): ProfessionDamageMods {
    const mods: ProfessionDamageMods = {
      extraSkillAtkMults: [],
      extraPctDefPen: 0,
      extraElemResShred: 0,
      extraFlatStrInt: 0,
    };
    if (ctx.weaponRules < 27) return mods;

    // Zone buffs/debuffs (Soul Bender 4 circles, Witch Acid/Lava)
    for (const z of this.state.fieldZones) {
      if (z.expiresAtTick < ctx.tick) continue;
      if (z.kind === 'sb_kazan' && Math.hypot(ctx.player.x - z.x, ctx.player.y - z.y) <= z.radiusPx) {
        mods.extraFlatStrInt += 220;
      } else if (z.kind === 'sb_bremen' && Math.hypot(target.x - z.x, target.y - z.y) <= z.radiusPx) {
        mods.extraPctDefPen = Math.max(mods.extraPctDefPen, 12);
        mods.extraElemResShred = Math.max(mods.extraElemResShred, 20);
      } else if (z.kind === 'witch_acid' && Math.hypot(target.x - z.x, target.y - z.y) <= z.radiusPx) {
        mods.extraPctDefPen = Math.max(mods.extraPctDefPen, 10);
      } else if (z.kind === 'witch_lava' && Math.hypot(target.x - z.x, target.y - z.y) <= z.radiusPx) {
        mods.extraElemResShred = Math.max(mods.extraElemResShred, 22);
      }
    }

    collectSlayerDamageMods(this.state, ctx, skill, hitIndex, target, this.currentCastId, mods);
    collectFighterDamageMods(this.state, ctx, skill, hitIndex, target, this.currentCastId, mods);
    collectGunnerDamageMods(this.state, ctx, skill, hitIndex, target, this.currentCastId, mods);
    collectMageDamageMods(this.state, ctx, skill, hitIndex, target, this.currentCastId, mods);
    collectPriestDamageMods(this.state, ctx, skill, hitIndex, target, this.currentCastId, mods);
    return mods;
  }

  /** Notify controller after a real direct hit connects (never called on whiffs/invuln/white-only). */
  public onHitConfirmed(
    ctx: ProfessionEngineCallbacks,
    skill: SkillDefinition,
    hitIndex: number,
    target: ProfessionTarget,
    mainDamage: number,
  ): void {
    if (ctx.weaponRules < 27) return;
    onSlayerHitConfirmed(this.state, ctx, skill, hitIndex, target, mainDamage, this.currentCastId);
    onFighterHitConfirmed(this.state, ctx, skill, hitIndex, target, mainDamage, this.currentCastId);
    onGunnerHitConfirmed(this.state, ctx, skill, hitIndex, target, mainDamage, this.currentCastId);
    onMageHitConfirmed(this.state, ctx, skill, hitIndex, target, mainDamage, this.currentCastId);
    onPriestHitConfirmed(this.state, ctx, skill, hitIndex, target, mainDamage, this.currentCastId);
  }

  /** Player direct-hit DR from v27 profession buffs (Berserker Diehard 10% DR + Mechanic G-2 Guard 10% DR). */
  public getPlayerDamageReductionRatio(tick: number, hasActiveG2Drone = false): number {
    let dr = 0;
    if (this.state.bzDiehardDrUntil > 0 && this.state.bzDiehardDrUntil >= tick) {
      dr += BZ_DIEHARD_DR_RATIO;
    }
    if (hasActiveG2Drone) {
      dr += 0.10;
    }
    return dr;
  }

  /** Consume Crusader Divine Grace 1-hit barrier if active (blocks 1 confirmed direct hit!). */
  public tryConsumeDivineGrace(tick: number): boolean {
    if (this.state.crusaderGraceShieldUntil > 0 && this.state.crusaderGraceShieldUntil >= tick && this.state.crusaderGraceCharges > 0) {
      this.state.crusaderGraceCharges -= 1;
      if (this.state.crusaderGraceCharges <= 0) this.state.crusaderGraceShieldUntil = 0;
      return true;
    }
    return false;
  }

  /** Tick all profession timers, field zones, and derived strikes deterministically! */
  public stepDerivedCombat(ctx: ProfessionEngineCallbacks): void {
    if (ctx.weaponRules < 27) return;

    tickSlayerState(this.state, ctx);
    tickFighterState(this.state, ctx);
    tickGunnerState(this.state, ctx);
    tickMageState(this.state, ctx);
    tickPriestState(this.state, ctx);

    const { tick, enemies } = ctx;

    // 1. Step field zones (pull non-anchored targets + periodic pulses + status procs)
    for (let i = this.state.fieldZones.length - 1; i >= 0; i--) {
      const z = this.state.fieldZones[i]!;
      if (tick > z.expiresAtTick) {
        this.state.fieldZones.splice(i, 1);
        continue;
      }
      if (z.pullPxPerTick && z.pullPxPerTick > 0) {
        for (const e of enemies) {
          if (e.hp <= 0 || e.def.anchored || e.invulnTicks > 0 || e.state === 'quick_rebound') continue;
          const dx = z.x - e.x;
          const dy = z.y - e.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6 && dist <= z.radiusPx) {
            const step = Math.min(z.pullPxPerTick, dist);
            e.x = clamp(e.x + (dx / dist) * step, WALKABLE_X_MIN, ctx.walkXMax ?? WALKABLE_X_MAX);
            e.y = clamp(e.y + (dy / dist) * step, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
          }
        }
      }
      if (z.kind === 'ov_white_tiger_line' && z.x2 !== undefined && z.y2 !== undefined) {
        // F07 / OV04: Require genuine 2D crossing of the White Tiger segment (stationary targets NEVER re-trigger!)
        if (!z.lastCrossedTickByUid) z.lastCrossedTickByUid = {};
        if (!z.prevEnemyPosByUid) z.prevEnemyPosByUid = {};
        for (const e of [...enemies].sort((a, b) => a.uid - b.uid)) {
          const prev = z.prevEnemyPosByUid[e.uid];
          z.prevEnemyPosByUid[e.uid] = { x: e.x, y: e.y };
          if (!prev) continue;
          if (!isProfessionTargetAttackable(e)) continue;
          const last = z.lastCrossedTickByUid[e.uid] ?? -999;
          if (tick - last < z.pulsePeriodTicks) continue;
          if (crossedWhiteTigerLine(prev.x, prev.y, e.x, e.y, z.x, z.y, z.x2, z.y2)) {
            z.lastCrossedTickByUid[e.uid] = tick;
            ctx.dealDerivedDamage(
              {
                id: this.state.nextStrikeId++,
                executeTick: tick,
                castId: this.currentCastId,
                sourceSkillId: z.sourceSkillId,
                segmentIndex: 0,
                label: z.label,
                targetUid: e.uid,
                x: e.x,
                y: e.y,
                z: 0,
                radiusPx: 60,
                damage: z.damagePerPulse,
                poiseDamage: z.poisePerPulse,
                element: z.element,
                countsAsDirectHit: false,
                facing: ctx.player.facing,
                tag: 'OV04',
              },
              e,
            );
          }
        }
        continue;
      }

      if (z.pulsePeriodTicks > 0 && tick >= z.nextPulseTick) {
        z.nextPulseTick = tick + z.pulsePeriodTicks;
        let hitCount = 0;
        const ordered = [...enemies].sort((a, b) => a.uid - b.uid);
        for (const e of ordered) {
          if (!isProfessionTargetAttackable(e)) continue;
          if (Math.hypot(e.x - z.x, e.y - z.y) > z.radiusPx) continue;
          if (z.maxTargetsPerPulse && hitCount >= z.maxTargetsPerPulse) break;
          hitCount += 1;
          if (z.damagePerPulse > 0) {
            ctx.dealDerivedDamage(
              {
                id: this.state.nextStrikeId++,
                executeTick: tick,
                castId: this.currentCastId,
                sourceSkillId: z.sourceSkillId,
                segmentIndex: hitCount - 1,
                label: z.label,
                targetUid: e.uid,
                x: z.x,
                y: z.y,
                z: 0,
                radiusPx: z.radiusPx,
                damage: z.damagePerPulse,
                poiseDamage: z.poisePerPulse,
                element: z.element,
                countsAsDirectHit: false,
                facing: ctx.player.facing,
                tag: z.kind,
              },
              e,
            );
          }
          if (z.statusType && z.statusDurationTicks) {
            const chance = z.statusChance ?? 1.0;
            const ok = chance >= 1.0 ? true : (ctx.rollChance?.(chance) ?? true);
            if (ok && e.hp > 0) {
              ctx.applyStatusToEnemy?.(e, z.statusType, z.statusDurationTicks, 220, z.label);
            }
          }
        }
      }
    }

    // 2. Execute due pending strikes (strictly ordered by executeTick, then id)
    if (this.state.pendingStrikes.length === 0) return;
    const due = this.state.pendingStrikes
      .filter((s) => s.executeTick <= tick)
      .sort((a, b) => a.executeTick - b.executeTick || a.id - b.id);
    if (due.length === 0) return;
    this.state.pendingStrikes = this.state.pendingStrikes.filter((s) => s.executeTick > tick);

    for (const strike of due) {
      if (strike.targetUid !== null) {
        let tgt = enemies.find((e) => e.uid === strike.targetUid);
        if ((!tgt || !isProfessionTargetAttackable(tgt)) && strike.retargetIfDead) {
          tgt = [...enemies]
            .filter((e) => isProfessionTargetAttackable(e))
            .sort((a, b) => a.uid - b.uid)[0];
        }
        if (tgt && isProfessionTargetAttackable(tgt)) {
          ctx.dealDerivedDamage(strike, tgt);
        }
      } else {
        const ordered = [...enemies].sort((a, b) => a.uid - b.uid);
        for (const e of ordered) {
          if (!isProfessionTargetAttackable(e)) continue;
          if (Math.hypot(e.x - strike.x, e.y - strike.y) <= strike.radiusPx) {
            ctx.dealDerivedDamage(strike, e);
          }
        }
      }
    }
  }

  /** Append ALL active v27 state fields into engine deterministic hash (never called when rules < 27!). */
  public appendHash(words: number[]): void {
    const st = this.state;
    const airFlags =
      (st.spitfireAirUsedA ? 1 : 0) |
      (st.spitfireAirUsedS ? 2 : 0) |
      (st.spitfireAirUsedD ? 4 : 0);
    words.push(
      st.castCounter | 0,
      st.wmFlowEntryFrom | 0,
      st.wmFlowEntryUntil | 0,
      st.wmFlowStanceUntil | 0,
      st.wmFrenzyUntil | 0,
      st.wmSteelArmed ? 1 : 0,
      hashStr32(st.wmStanceBranch),
      st.bzDiehardWindowUntil | 0,
      st.bzDiehardDrUntil | 0,
      st.bzDiehardIcdUntil | 0,
      st.bzBloodMark ? 1 : 0,
      st.bzBloodMark?.targetUid ?? -1,
      st.bzBloodMark?.explodeAtTick ?? 0,
      st.bzBloodMark?.damage ?? 0,
      st.rgStylishWindowUntil | 0,
      st.rgStylishChainCount | 0,
      st.rgGunhawk?.phase ?? 0,
      st.rgGunhawk?.returnTick ?? 0,
      st.rgGunhawk?.baseDamage ?? 0,
      st.elLockedCastPoint ? Math.round(st.elLockedCastPoint.x * 100) | 0 : 0,
      st.elLockedCastPoint ? Math.round(st.elLockedCastPoint.y * 100) | 0 : 0,
      st.elFourLanternCastId | 0,
      st.asuraRetainSealsOnW ? 1 : 0,
      st.asuraFrustrationWindowUntil | 0,
      st.asuraFrustrationArmed ? 1 : 0,
      st.sbFourCircleWindowUntil | 0,
      st.sbKeigaDashUntil | 0,
      st.strikerStepStacks | 0,
      st.strikerStepDashTicks | 0,
      st.strikerLightningDance?.remainingKicks ?? 0,
      st.nenBeads | 0,
      st.nenBeadReleaseWindowUntil | 0,
      st.brawlerVenomWindowUntil | 0,
      st.brawlerVenomTargetUid ?? -1,
      st.grapplerSlideTicks | 0,
      st.launcherSatelliteUid ?? -1,
      st.launcherSatelliteExpires | 0,
      st.launcherWChargeTicks | 0,
      st.mechanicDroneForm | 0,
      st.mechanicDroneExtendedOnce ? 1 : 0,
      st.mechanicAssistCooldownUntil | 0,
      airFlags | 0,
      st.spitfireAirHangTicksUsed | 0,
      hashStr32(st.spitfireLoadedElem ?? 'none'),
      hashStr32(st.spitfireActiveQElem ?? 'none'),
      st.spitfireActiveQCastId | 0,
      st.spitfireSniperRemaining | 0,
      st.spitfireSniperCastId | 0,
      st.summonerRingHoldTicks | 0,
      st.summonerRingArmed ? 1 : 0,
      st.summonerHiveWindowUntil | 0,
      st.summonerHiveTargetUid ?? -1,
      st.bmChaserQueue.length | 0,
      st.bmTransformUntil | 0,
      st.witchLollipopStacks | 0,
      st.witchGreatSuccessCastId | 0,
      st.witchGreatSuccessActive ? 1 : 0,
      hashStr32(st.crusaderMode),
      st.crusaderGraceWindowUntil | 0,
      st.crusaderGraceShieldUntil | 0,
      st.crusaderGraceCharges | 0,
      st.monkDuckWindowUntil | 0,
      st.monkDuckCancelWindowUntil | 0,
      st.monkDuckChainCount | 0,
      hashStr32(st.exorcistChakra),
      hashStr32(st.exorcistPendingChakra ?? 'none'),
      st.exorcistTortoiseWindowUntil | 0,
      st.exorcistTortoiseTargetUid ?? -1,
      st.avengerDemonGauge | 0,
      st.avengerStrikeWindowUntil | 0,
      st.avengerStrikeTargetUid ?? -1,
      st.avengerDemonizeUntil | 0,
      st.ov04TigerAnchor ? Math.round(st.ov04TigerAnchor.x * 100) | 0 : -1,
      st.ov04TigerAnchor ? Math.round(st.ov04TigerAnchor.y * 100) | 0 : -1,
      Math.round(st.detachedPulseRatio * 1000) | 0,
    );
    for (const c of st.bmChaserQueue) words.push(hashStr32(c));

    const ironKeys = Object.keys(st.wmIronMarkByUid).map(Number).sort((a, b) => a - b);
    words.push(ironKeys.length >>> 0);
    for (const k of ironKeys) words.push(k | 0, (st.wmIronMarkByUid[k] ?? 0) | 0);

    const tortKeys = Object.keys(st.exorcistTortoiseShredByUid).map(Number).sort((a, b) => a - b);
    words.push(tortKeys.length >>> 0);
    for (const k of tortKeys) words.push(k | 0, (st.exorcistTortoiseShredByUid[k] ?? 0) | 0);

    if (this.bufferedHitstopEdges) {
      const b = this.bufferedHitstopEdges;
      let mask =
        (b.attack ? 1 : 0) |
        (b.skillZ ? 2 : 0) |
        (b.jump ? 4 : 0) |
        (b.space ? 8 : 0) |
        (b.left ? 16 : 0) |
        (b.right ? 32 : 0) |
        (b.up ? 64 : 0) |
        (b.down ? 128 : 0);
      const slotKeys = Object.keys(b.slots).sort();
      words.push(1, mask | 0, slotKeys.length >>> 0);
      for (const sk of slotKeys) {
        if (b.slots[sk]) words.push(hashStr32(sk));
      }
    } else {
      words.push(0);
    }

    words.push(st.pendingStrikes.length >>> 0);
    for (const s of st.pendingStrikes) {
      words.push(
        s.id | 0,
        s.executeTick | 0,
        s.castId | 0,
        s.segmentIndex | 0,
        s.targetUid ?? -1,
        Math.round(s.x * 100) | 0,
        Math.round(s.y * 100) | 0,
        Math.round(s.radiusPx * 100) | 0,
        s.damage | 0,
        s.retargetIfDead ? 1 : 0,
        s.countsAsDirectHit ? 1 : 0,
        hashStr32(s.element ?? 'none'),
        hashStr32(s.statusInflict?.type ?? 'none'),
        hashStr32(s.sourceSkillId),
      );
    }

    words.push(st.fieldZones.length >>> 0);
    for (const z of st.fieldZones) {
      words.push(
        z.id | 0,
        hashStr32(z.kind),
        Math.round(z.x * 100) | 0,
        Math.round(z.y * 100) | 0,
        z.x2 !== undefined ? Math.round(z.x2 * 100) | 0 : -1,
        z.y2 !== undefined ? Math.round(z.y2 * 100) | 0 : -1,
        Math.round(z.radiusPx * 100) | 0,
        z.expiresAtTick | 0,
        z.nextPulseTick | 0,
        z.damagePerPulse | 0,
        Math.round((z.pullPxPerTick ?? 0) * 100) | 0,
        z.maxTargetsPerPulse ?? 0,
        hashStr32(z.element ?? 'none'),
        hashStr32(z.statusType ?? 'none'),
      );
    }
  }

  /** Compact single-region HUD prompt prioritizing expiring interactive windows (read-only!). */
  public getPrompt(tick: number, jobId: PlayableJobId,
    readBar?:()=>{page:0|1;resolvedLayout:ResolvedHotbarLayoutResult}): ProfessionActionPrompt | null {
    const prompt=this.originalPrompt(tick,jobId);
    if(!readBar||!prompt)return prompt;
    if(prompt.tag==='wm_flowing')return {...prompt,detail:'X 刺 · C 跃 · Z 升 · Space 狂'};
    if(prompt.tag==='wm_frenzy')return {...prompt,detail:'物理暴击率 +12% · 暴击伤害 +15%'};
    // Resolve hints with the same source skills as professionActionPressed.
    // Controller/keyboard glyph substitution is done later in the HUD.
    const slots=/(^|[\s·+/])([ASDFGHQWERTY])(?=$|[\s·+/]|[^\x00-\x7F])/g;
    if(!prompt.detail.match(slots))return prompt;
    const {page,resolvedLayout:layout}=readBar();
    const current=page?layout.pageB:layout.pageA,other=page?layout.pageA:layout.pageB;
    const detail=prompt.detail.replace(slots,(_all,prefix,slot)=>{
      const skill=[...layout.skillById.values()].find(s=>s.slotKey===slot&&
        (s.skillOrigin??'core14')==='core14'&&!s.id.startsWith('alt_'));
      if(!skill)return prefix+'未装备';
      const key=Object.keys(current).find(k=>current[k as keyof typeof current]===skill.id);
      if(key)return prefix+key;
      const alternate=Object.keys(other).find(k=>other[k as keyof typeof other]===skill.id);
      return prefix+(alternate?'换页后 '+alternate:skill.command?.length?'手搓「'+skill.name+'」':'未装备');
    });
    return {...prompt,detail};
  }

  private originalPrompt(tick:number,jobId:PlayableJobId):ProfessionActionPrompt|null {
    const st = this.state;
    if (jobId === 'weapon_master') {
      if (st.wmFlowStanceUntil >= tick) {
        const rem = st.wmFlowStanceUntil - tick;
        return { tag: 'wm_flowing', title: '流锋架势', detail: '前+X 刺 · C 跃 · Z 升 · X 狂', remainingTicks: rem, expiresSoon: rem <= 6 };
      }
      if (st.wmFlowEntryUntil >= tick) {
        const rem = st.wmFlowEntryUntil - tick;
        return { tag: 'wm_flow_entry', title: '可切流锋', detail: caption("无方向按 C 进入流锋"), remainingTicks: rem, expiresSoon: rem <= 4 };
      }
      if (st.wmFrenzyUntil >= tick) {
        const rem = st.wmFrenzyUntil - tick;
        return { tag: 'wm_frenzy', title: '流锋·狂', detail: caption("下一次里剑末段 +22%"), remainingTicks: rem, expiresSoon: rem <= 30 };
      }
    }
    if (jobId === 'berserker') {
      if (st.bzBloodMark && tick <= st.bzBloodMark.explodeAtTick) {
        const rem = st.bzBloodMark.explodeAtTick - tick;
        return { tag: 'bz_blood_mark', title: '血剑引爆窗', detail: '再按 H 提前引爆剩余 40%', remainingTicks: rem, expiresSoon: rem <= 10 };
      }
      if (st.bzDiehardWindowUntil >= tick && tick >= st.bzDiehardIcdUntil) {
        const rem = st.bzDiehardWindowUntil - tick;
        return { tag: 'bz_diehard', title: '死亡抗拒就绪', detail: '按 Q 触发回血与减伤', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    if (jobId === 'ranger') {
      if (st.rgGunhawk && tick <= st.rgGunhawk.catchEndTick) {
        const rem = st.rgGunhawk.catchEndTick - tick;
        const inWin = tick >= st.rgGunhawk.catchStartTick;
        return {
          tag: 'rg_gunhawk',
          title: inWin ? `双鹰接枪 (${st.rgGunhawk.phase}/3)` : `双鹰飞行中 (${st.rgGunhawk.phase}/3)`,
          detail: inWin ? '新按 E 接枪投出下一段' : '返程中可穿插一次 A/D',
          remainingTicks: rem,
          expiresSoon: inWin && rem <= 4,
        };
      }
      if (st.rgStylishWindowUntil >= tick && st.rgStylishChainCount < 2) {
        const rem = st.rgStylishWindowUntil - tick;
        return {
          tag: 'rg_stylish',
          title: `花式枪术 (${st.rgStylishChainCount}/2)`,
          detail: st.rgStylishSourceCat === 'melee' ? '接 A/W 取消收招 +10%' : '接 D 取消收招 +10%',
          remainingTicks: rem,
          expiresSoon: rem <= 4,
        };
      }
    }
    if (jobId === 'elementalist') {
      if (st.elLockedCastPoint) {
        return { tag: 'el_mobile', title: '落点已锁', detail: '移动不拖动已发法术', remainingTicks: 10, expiresSoon: false };
      }
    }
    if (jobId === 'asura') {
      if (st.asuraFrustrationWindowUntil >= tick) {
        const rem = st.asuraFrustrationWindowUntil - tick;
        return { tag: 'asura_frustration', title: '挫折意志就绪', detail: caption("按 H 瞬蓄暮光斩 (+20%)"), remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    if (jobId === 'soul_bender') {
      if (st.sbFourCircleWindowUntil >= tick) {
        const rem = st.sbFourCircleWindowUntil - tick;
        return { tag: 'sb_four_circle', title: '四阵诏令', detail: 'X红 · Z绿 · A紫 · D冰', remainingTicks: rem, expiresSoon: rem <= 6 };
      }
    }
    if (jobId === 'striker') {
      if (st.strikerStepStacks > 0) {
        return { tag: 'striker_step', title: `踏风步 (${st.strikerStepStacks}/3)`, detail: `下次 A/H +${st.strikerStepStacks * 10}%`, remainingTicks: 60, expiresSoon: false };
      }
    }
    if (jobId === 'nen_master') {
      if (st.nenBeadReleaseWindowUntil >= tick && st.nenBeads > 0) {
        const rem = st.nenBeadReleaseWindowUntil - tick;
        return { tag: 'nen_bead_release', title: `念珠外放 (${st.nenBeads}珠)`, detail: '按 A 释放环绕念珠追击', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    if (jobId === 'brawler') {
      if (st.brawlerVenomWindowUntil >= tick) {
        const rem = st.brawlerVenomWindowUntil - tick;
        return { tag: 'brawler_venom', title: '引爆残毒就绪', detail: '再按 E 提前引爆剩余毒伤 ×1.15', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    if (jobId === 'launcher') {
      if (st.launcherSatelliteUid !== null && st.launcherSatelliteExpires >= tick) {
        const rem = st.launcherSatelliteExpires - tick;
        return { tag: 'launcher_satellite', title: '卫星标定锁定', detail: 'Q 落点将追踪标定目标一次', remainingTicks: rem, expiresSoon: rem <= 30 };
      }
    }
    if (jobId === 'summoner') {
      if (st.summonerHiveWindowUntil >= tick) {
        const rem = st.summonerHiveWindowUntil - tick;
        return { tag: 'summoner_hive', title: '蚀月附灵就绪', detail: '再按 A 召伙伴合击标记目标', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    if (jobId === 'battle_mage') {
      if (st.bmChaserQueue.length > 0) {
        return { tag: 'bm_chaser', title: `五色星纹 (${st.bmChaserQueue.length}/5)`, detail: caption("按 E 释放队首星纹"), remainingTicks: 60, expiresSoon: false };
      }
    }
    if (jobId === 'witch') {
      if (st.witchLollipopStacks > 0) {
        return { tag: 'witch_lollipop', title: `棒棒糖保底 ×${st.witchLollipopStacks}`, detail: '下一次 H/Q 必定大成功', remainingTicks: 60, expiresSoon: false };
      }
    }
    if (jobId === 'crusader') {
      if (st.crusaderGraceWindowUntil >= tick) {
        const rem = st.crusaderGraceWindowUntil - tick;
        return { tag: 'crusader_grace', title: '圣佑就绪', detail: '按 H 生成限时一次格挡护盾', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    if (jobId === 'monk') {
      if (st.monkDuckCancelWindowUntil >= tick) {
        const rem = st.monkDuckCancelWindowUntil - tick;
        return { tag: 'monk_duck_cancel', title: '俯冲衔接窗', detail: '按 D 取消收招连打', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
      if (st.monkDuckWindowUntil >= tick) {
        const rem = st.monkDuckWindowUntil - tick;
        return { tag: 'monk_duck', title: '俯冲 / 摆动', detail: '↓前+A 俯冲 · ↑前+A 摆动', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    if (jobId === 'exorcist') {
      if (st.exorcistTortoiseWindowUntil >= tick) {
        const rem = st.exorcistTortoiseWindowUntil - tick;
        return { tag: 'exorcist_tortoise', title: '玄武扑击就绪', detail: '再按 D 扑击并削防 25%', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    if (jobId === 'avenger') {
      if (st.avengerStrikeWindowUntil >= tick && st.avengerDemonGauge >= 1) {
        const rem = st.avengerStrikeWindowUntil - tick;
        return { tag: 'avenger_strike', title: `恶魔追击 (${st.avengerDemonGauge}/5)`, detail: '按 Z 上挑 · X 抓挠 (不打断本体)', remainingTicks: rem, expiresSoon: rem <= 4 };
      }
    }
    return null;
  }
}
