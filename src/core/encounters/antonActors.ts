import type { ElementType } from '../types';
import { WALKABLE_X_MIN, clamp } from '../physics';
import { ELEMENT_ORB_GLYPHS } from './types';

// ======================== Pilot 2: Anton Black Smoke — Tog 4-Orb Mechanism ========================

export interface TogElementOrb {
  readonly id: string;
  readonly element: ElementType;
  readonly shape: string;
  readonly dirLabel: string;
  x: number;
  y: number;
  alive: boolean;
  absorbed: boolean;
}

export class TogOrbEncounter {
  public orbs: TogElementOrb[] = [];
  public absorbedElement: ElementType | null = null;
  public absorbedUntilTick = 0;
  public temporaryNeutralMark: ElementType | null = null;
  public cycleTicks = 0;
  public togX: number;
  public togY: number;

  constructor(togX = 700, togY = 390) {
    this.togX = togX;
    this.togY = togY;
    this.spawnFourOrbs();
  }

  public syncBossPosition(x: number, y: number): void {
    this.togX = x;
    this.togY = y;
  }

  public spawnFourOrbs(livePos?: { x: number; y: number }): void {
    if (livePos) {
      this.togX = livePos.x;
      this.togY = livePos.y;
    }
    this.cycleTicks = 0;
    this.orbs = [
      { id: 'orb_fire', element: 'fire', shape: ELEMENT_ORB_GLYPHS.fire.shape, dirLabel: ELEMENT_ORB_GLYPHS.fire.dir, x: this.togX - 200, y: this.togY - 60, alive: true, absorbed: false },
      { id: 'orb_ice', element: 'ice', shape: ELEMENT_ORB_GLYPHS.ice.shape, dirLabel: ELEMENT_ORB_GLYPHS.ice.dir, x: this.togX + 200, y: this.togY - 60, alive: true, absorbed: false },
      { id: 'orb_light', element: 'light', shape: ELEMENT_ORB_GLYPHS.light.shape, dirLabel: ELEMENT_ORB_GLYPHS.light.dir, x: this.togX - 200, y: this.togY + 60, alive: true, absorbed: false },
      { id: 'orb_dark', element: 'dark', shape: ELEMENT_ORB_GLYPHS.dark.shape, dirLabel: ELEMENT_ORB_GLYPHS.dark.dir, x: this.togX + 200, y: this.togY + 60, alive: true, absorbed: false },
    ];
  }

  /** Destroy an unwanted orb on contact/attack so only the desired element reaches Tog's mouth! */
  public interceptOrb(orbId: string): boolean {
    const o = this.orbs.find((x) => x.id === orbId && x.alive);
    if (!o) return false;
    o.alive = false;
    return true;
  }

  /** Interact near chosen orb to open its channel (destroys the other 3 orbs, keeping chosen orb gliding into mouth!). */
  public openChannelForOrb(chosenElement: ElementType, grantNeutralTempMark = false): boolean {
    const chosen = this.orbs.find((x) => x.element === chosenElement && x.alive);
    if (!chosen) return false;
    for (const o of this.orbs) {
      if (o.element !== chosenElement) o.alive = false;
    }
    if (grantNeutralTempMark) {
      this.temporaryNeutralMark = chosenElement;
    }
    return true;
  }

  /**
   * Advance orbs toward Tog's devourer mouth.
   * - Idle waiting 600 ticks with all orbs destroyed or untouched NEVER auto-grants a matching free element!
   * - Real contact with devourer mouth sets `absorbedElement` (simultaneous multiple arrivals cancel cleanly and force re-guide!).
   */
  public step(
    tick: number,
    speedPxPerTick = 3.4,
    livePos?: { x: number; y: number },
  ): { absorbedNow: ElementType | null; conflictCanceled: boolean } {
    if (livePos) {
      this.togX = livePos.x;
      this.togY = livePos.y;
    }
    this.cycleTicks += 1;
    if (this.absorbedElement && tick > this.absorbedUntilTick) {
      this.absorbedElement = null;
      this.temporaryNeutralMark = null;
    }
    const arrived: TogElementOrb[] = [];
    for (const o of this.orbs) {
      if (!o.alive || o.absorbed) continue;
      const dx = this.togX - o.x;
      const dy = this.togY - o.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 24) {
        o.x = this.togX;
        o.y = this.togY;
        o.alive = false;
        o.absorbed = true;
        arrived.push(o);
      } else {
        o.x += (dx / dist) * speedPxPerTick;
        o.y += (dy / dist) * speedPxPerTick;
      }
    }
    if (arrived.length > 1) {
      // Simultaneous multi-orb arrival cancels cleanly — player must re-guide a single orb!
      return { absorbedNow: null, conflictCanceled: true };
    }
    if (arrived.length === 1) {
      this.absorbedElement = arrived[0]!.element;
      this.absorbedUntilTick = tick + 600;
      return { absorbedNow: this.absorbedElement, conflictCanceled: false };
    }
    return { absorbedNow: null, conflictCanceled: false };
  }

  /**
   * Compute Tog damage multiplier (×3 matching, ×0.35 non-matching).
   * - Respects explicit v29/v27 neutral ammo (`explicitNeutral === true` stays non-matching unless temp mark applies only to Tog!).
   */
  public computeDamageMultiplier(
    attackElements: readonly ElementType[],
    explicitNeutral = false,
  ): number {
    if (!this.absorbedElement) return 0.35;
    if (explicitNeutral) {
      // Explicit neutral attack does NOT inherit crystal/weapon element; only Tog's single-target temp mark can match if player chose it!
      return this.temporaryNeutralMark === this.absorbedElement ? 3.0 : 0.35;
    }
    if (attackElements.includes(this.absorbedElement)) return 3.0;
    if (attackElements.length === 0 && this.temporaryNeutralMark === this.absorbedElement) return 3.0;
    return 0.35;
  }

  public clearOnRoomExit(): void {
    this.absorbedElement = null;
    this.temporaryNeutralMark = null;
    this.orbs = [];
  }
}

// ======================== Anton Energy Block — Egene Real Hard-Wall Charge ========================

export type EgeneChargePhase = 'idle' | 'lock' | 'charging' | 'wall_groggy' | 'interrupted';

export class EgeneWallChargeEncounter {
  public phase: EgeneChargePhase = 'idle';
  public phaseTicks = 0;
  public chargeDir: 1 | -1 = 1;
  public chargeY = 390;
  public groggyRemainingTicks = 0;
  public readonly lockDurationTicks = 30;
  public readonly chargeSpeedPxPerTick = 16;
  public readonly groggyDurationTicks = 600;
  public readonly groggyDamageMult = 1.5;

  public startLock(egeneX: number, egeneY: number, playerX: number): void {
    this.phase = 'lock';
    this.phaseTicks = 0;
    this.chargeDir = playerX >= egeneX ? 1 : -1;
    this.chargeY = egeneY;
  }

  public interrupt(): void {
    if (this.phase === 'lock' || this.phase === 'charging') {
      this.phase = 'interrupted';
      this.phaseTicks = 0;
    }
  }

  /** R09: Cancel lock cleanly when Egene scrolls offscreen before committing charge. */
  public cancelOffscreen(): void {
    if (this.phase === 'lock') {
      this.phase = 'idle';
      this.phaseTicks = 0;
    }
  }

  /**
   * C3-19: Egene MUST actually collide with the room's TRUE hard wall (`WALKABLE_X_MIN + halfW` or `walkXMax - halfW`).
   * - Idle waiting (420 ticks), being interrupted, hitting player first, crossing legacy `x=1224`, or touching camera edge NEVER triggers wall groggy!
   */
  public step(params: {
    egeneX: number;
    egeneY: number;
    egeneHalfW: number;
    playerX: number;
    playerY: number;
    walkXMax: number;
  }): { nextX: number; hitPlayer: boolean; hitHardWall: boolean; groggyActive: boolean } {
    if (this.phase === 'wall_groggy') {
      this.groggyRemainingTicks = Math.max(0, this.groggyRemainingTicks - 1);
      if (this.groggyRemainingTicks <= 0) {
        this.phase = 'idle';
      }
      return { nextX: params.egeneX, hitPlayer: false, hitHardWall: false, groggyActive: this.groggyRemainingTicks > 0 };
    }

    if (this.phase === 'lock') {
      this.phaseTicks += 1;
      if (this.phaseTicks >= this.lockDurationTicks) {
        this.phase = 'charging';
        this.phaseTicks = 0;
      }
      return { nextX: params.egeneX, hitPlayer: false, hitHardWall: false, groggyActive: false };
    }

    if (this.phase === 'charging') {
      this.phaseTicks += 1;
      const rawNextX = params.egeneX + this.chargeDir * this.chargeSpeedPxPerTick;
      const minWallX = WALKABLE_X_MIN + params.egeneHalfW;
      const maxWallX = params.walkXMax - params.egeneHalfW;
      const nextX = clamp(rawNextX, minWallX, maxWallX);

      // Check player collision FIRST: hitting player aborts wall crash!
      if (Math.abs(nextX - params.playerX) <= params.egeneHalfW + 24 && Math.abs(params.egeneY - params.playerY) <= 44) {
        this.phase = 'idle';
        return { nextX, hitPlayer: true, hitHardWall: false, groggyActive: false };
      }

      // Real room hard-wall collision (NOT x=1224 in 2000px room, NOT viewport edge!)
      const hitLeftWall = this.chargeDir === -1 && rawNextX <= minWallX;
      const hitRightWall = this.chargeDir === 1 && rawNextX >= maxWallX;
      if (hitLeftWall || hitRightWall) {
        this.phase = 'wall_groggy';
        this.groggyRemainingTicks = this.groggyDurationTicks;
        return { nextX, hitPlayer: false, hitHardWall: true, groggyActive: true };
      }
      return { nextX, hitPlayer: false, hitHardWall: false, groggyActive: false };
    }

    return { nextX: params.egeneX, hitPlayer: false, hitHardWall: false, groggyActive: false };
  }
}

// ======================== Anton Black Volcano — Mateka 4-Char / 3-Altar / 4-Elite ========================

export type MatekaPhase =
  | 'shield'
  | 'windup'
  | 'white_flash'
  | 'orb_carry'
  | 'elite_fight'
  | 'kneel_break'
  | 'phase2';

export type MatekaSealChar = '金' | '土' | '血' | '风';

export interface MatekaEliteInstance {
  readonly uid: number;
  readonly char: MatekaSealChar;
  readonly id: 'at_gold' | 'at_earth' | 'at_blood' | 'at_wind';
  readonly name: string;
  readonly mechanic: 'chase' | 'quake' | 'vortex' | 'windblade';
  hp: number;
  readonly maxHp: number;
  dead: boolean;
}

const SEAL_ORDER: readonly { char: MatekaSealChar; altarId: 'left' | 'mid' | 'right'; id: MatekaEliteInstance['id']; name: string; mechanic: MatekaEliteInstance['mechanic'] }[] = [
  { char: '金', altarId: 'left', id: 'at_gold', name: '火山主宰诺焰 · 金之守护', mechanic: 'chase' },
  { char: '土', altarId: 'mid', id: 'at_earth', name: '火山主宰诺焰 · 土之巨像', mechanic: 'quake' },
  { char: '血', altarId: 'right', id: 'at_blood', name: '火山主宰诺焰 · 血之领主', mechanic: 'vortex' },
  { char: '风', altarId: 'left', id: 'at_wind', name: '火山主宰诺焰 · 风之疾影', mechanic: 'windblade' }, // 4th reuses cleared 1st altar!
];

export const MATEKA_ALTARS: Readonly<Record<'left' | 'mid' | 'right', { x: number; y: number }>> = Object.freeze({
  left: { x: 640, y: 390 },
  mid: { x: 1000, y: 390 },
  right: { x: 1360, y: 390 },
});

export class MatekaVolcanoEncounter {
  public phase: MatekaPhase = 'shield';
  public phaseTicks = 0;
  public whiteFlashTicks = 0;
  public kneelRemainingTicks = 0;
  public currentOrb: { char: MatekaSealChar; targetAltar: 'left' | 'mid' | 'right'; remainingTicks: number; x: number; y: number } | null = null;
  public activeElite: MatekaEliteInstance | null = null;
  public defeatedChars: MatekaSealChar[] = [];
  private nextEliteUid = 8800;
  private extractedCastTick = -1;

  public readonly whiteFlashWindowTicks = 14; // Strict [0, 14)
  public readonly kneelDurationTicks = 900; // 15 seconds

  public isReflectActive(): boolean {
    return this.phase === 'shield' || this.phase === 'windup' || this.phase === 'orb_carry' || this.phase === 'elite_fight';
  }

  public beginPunchWindup(): void {
    if (this.phase !== 'shield') return;
    this.phase = 'windup';
    this.phaseTicks = 0;
  }

  /** Step boss cycle & check strict `< 40%` Phase 2 threshold! */
  public step(params: {
    tick: number;
    matekaHp: number;
    matekaMaxHp: number;
    playerX: number;
    playerY: number;
  }): { enteredPhase2: boolean; spawnedElite: MatekaEliteInstance | null } {
    // Strict `< 40%` (NOT `<= 40%`!) transitions to Phase 2 and clears all lingering orbs/elites/reflect!
    if (this.phase !== 'phase2' && params.matekaMaxHp > 0 && params.matekaHp * 100 < params.matekaMaxHp * 40) {
      this.phase = 'phase2';
      this.currentOrb = null;
      this.activeElite = null;
      this.kneelRemainingTicks = 0;
      this.whiteFlashTicks = 0;
      return { enteredPhase2: true, spawnedElite: null };
    }

    if (this.phase === 'windup') {
      this.phaseTicks += 1;
      if (this.phaseTicks >= 24) {
        this.phase = 'white_flash';
        this.whiteFlashTicks = 0;
      }
      return { enteredPhase2: false, spawnedElite: null };
    }

    if (this.phase === 'white_flash') {
      this.whiteFlashTicks += 1;
      if (this.whiteFlashTicks >= this.whiteFlashWindowTicks) {
        this.phase = 'shield';
        this.whiteFlashTicks = 0;
      }
      return { enteredPhase2: false, spawnedElite: null };
    }

    if (this.phase === 'orb_carry' && this.currentOrb) {
      this.currentOrb.x = params.playerX;
      this.currentOrb.y = params.playerY;
      this.currentOrb.remainingTicks -= 1;
      const altar = MATEKA_ALTARS[this.currentOrb.targetAltar];
      if (Math.hypot(params.playerX - altar.x, params.playerY - altar.y) <= 56) {
        const spec = SEAL_ORDER[this.defeatedChars.length]!;
        const elite: MatekaEliteInstance = {
          uid: this.nextEliteUid++,
          char: spec.char,
          id: spec.id,
          name: spec.name,
          mechanic: spec.mechanic,
          hp: Math.max(1000, Math.round(params.matekaMaxHp * 0.12)),
          maxHp: Math.max(1000, Math.round(params.matekaMaxHp * 0.12)),
          dead: false,
        };
        this.activeElite = elite;
        this.currentOrb = null;
        this.phase = 'elite_fight';
        return { enteredPhase2: false, spawnedElite: elite };
      }
      if (this.currentOrb.remainingTicks <= 0) {
        // Orb expired — clear orb ONLY, keep already defeated characters!
        this.currentOrb = null;
        this.phase = 'shield';
      }
      return { enteredPhase2: false, spawnedElite: null };
    }

    if (this.phase === 'kneel_break') {
      this.kneelRemainingTicks = Math.max(0, this.kneelRemainingTicks - 1);
      if (this.kneelRemainingTicks <= 0) {
        this.defeatedChars = [];
        this.phase = 'shield';
      }
    }

    return { enteredPhase2: false, spawnedElite: null };
  }

  /**
   * Attempt to extract 1 seal orb on counter hit during `white_flash` `[0, 14)`.
   * - ONLY direct player melee/skill hits allowed (`source === 'player_direct'`).
   * - Companions, dolls, DoTs, reflect, and late projectiles CANNOT extract orbs!
   * - Extra multi-hits from the SAME cast tick do NOT bounce into blue shield reflect!
   */
  public onHitAttempt(params: {
    tick: number;
    source: 'player_direct' | 'companion' | 'doll' | 'dot' | 'reflect' | 'late_projectile';
    playerX: number;
    playerY: number;
  }): { extractedOrb: MatekaSealChar | null; reflected: boolean } {
    if (this.phase === 'kneel_break' || this.phase === 'phase2') {
      return { extractedOrb: null, reflected: false };
    }
    // Same-tick residual hits from the successful counter cast are shielded from blue reflect!
    if (this.extractedCastTick === params.tick && params.source === 'player_direct') {
      return { extractedOrb: null, reflected: false };
    }
    if (
      this.phase === 'white_flash' &&
      this.whiteFlashTicks >= 0 &&
      this.whiteFlashTicks < this.whiteFlashWindowTicks &&
      params.source === 'player_direct' &&
      !this.currentOrb &&
      !this.activeElite
    ) {
      const spec = SEAL_ORDER[this.defeatedChars.length];
      if (!spec) return { extractedOrb: null, reflected: false };
      this.extractedCastTick = params.tick;
      this.currentOrb = {
        char: spec.char,
        targetAltar: spec.altarId,
        remainingTicks: 300,
        x: params.playerX,
        y: params.playerY,
      };
      this.phase = 'orb_carry';
      return { extractedOrb: spec.char, reflected: false };
    }
    return { extractedOrb: null, reflected: this.isReflectActive() };
  }

  /** Confirm active named elite defeat; defeating the 4th elite opens the 900-tick (15s) kneel window! */
  public confirmEliteDefeated(eliteUid: number): { allFourCleared: boolean } {
    if (!this.activeElite || this.activeElite.uid !== eliteUid) return { allFourCleared: false };
    this.activeElite.dead = true;
    this.defeatedChars.push(this.activeElite.char);
    this.activeElite = null;
    if (this.defeatedChars.length >= SEAL_ORDER.length) {
      this.phase = 'kneel_break';
      this.kneelRemainingTicks = this.kneelDurationTicks;
      return { allFourCleared: true };
    }
    this.phase = 'shield';
    return { allFourCleared: false };
  }
}
