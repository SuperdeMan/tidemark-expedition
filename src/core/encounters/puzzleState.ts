import { SeededPRNG } from '../rng';
import { WALKABLE_X_MIN, WALKABLE_Y_MAX, WALKABLE_Y_MIN, clamp } from '../physics';
import {
  deriveEncounterSeed,
  isWithinSoloBudget,
  type EncounterHashWords,
  type EncounterLifecycleState,
  type EncounterRewardClaim,
  type RhythmDirection,
  type SoloEncounterDef,
  type TileColor,
} from './types';

export interface VoidRailTile {
  readonly id: string;
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly color: TileColor;
  readonly shape: '▲' | '◆' | '★' | '●';
  readonly orderIndex: number; // 0..3
  stepped: boolean;
}

export interface CarryCorpseEntity {
  readonly id: string;
  x: number;
  y: number;
  carried: boolean;
  placedAltarId: string | null;
}

export interface DecoyPuppetEntity {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  spearTicksRemaining: number;
  hitBySpear: boolean;
}

export interface EncounterStepInput {
  readonly tick: number;
  readonly playerX: number;
  readonly playerY: number;
  readonly playerZ: number;
  readonly interactHeld: boolean;
  readonly interactEdge: boolean;
  readonly attackEdge: boolean;
  readonly facing: 1 | -1;
  readonly dirEdge?: RhythmDirection | null;
  readonly inInnerWorld?: boolean;
  readonly companionGuardPoint?: { x: number; y: number } | null;
  readonly walkXMax?: number;
}

export interface EncounterStepOutcome {
  readonly state: EncounterLifecycleState;
  readonly solvedNow: boolean;
  readonly failedNow: boolean;
  readonly rewardClaim: EncounterRewardClaim | null;
  readonly banner?: string;
  readonly spentTicks: number;
  readonly withinBudget: boolean;
}

const TILE_COLORS: readonly { color: TileColor; shape: '▲' | '◆' | '★' | '●' }[] = [
  { color: 'red', shape: '▲' },
  { color: 'blue', shape: '◆' },
  { color: 'yellow', shape: '★' },
  { color: 'purple', shape: '●' },
];

const RHYTHM_DIRS: readonly RhythmDirection[] = ['left', 'right', 'up', 'down'];

/**
 * C3-14 / C3-15 / C3-18 / C3-19:
 * Unified solo-adapted encounter runtime covering all 6 Otherverse 1_0 rooms & Anton Leg 1_0 corpse carry.
 * - Deterministic per-seed puzzle sequence (retrying after fail/reset keeps exact same challenge — never rerolls!).
 * - Strict last-legal-tick ordering: evaluates success BEFORE timeout on `remainingTicks === 0`.
 * - F1/LB reset completes within `<= 60` ticks (`resetCooldownTicks <= 45`) without reverting killed mobs, loot, CDs, or RNG!
 * - Zero-speed player can always solve strictly under 55% (`20 * spent < 11 * window`).
 */
export class SoloEncounterRuntime {
  public state: EncounterLifecycleState = 'ready';
  public attempt = 0;
  public stage = 0; // For 2-stage encounters (void_rail_colors: 0=rail, 1=four_color; bakal_rhythm: 0=crystals, 1=rhythm)
  public remainingTicks: number;
  public activeWindowTicks: number;
  public stageStartTick = 0;
  public stageSpentTicks = 0;
  public stage1SpentTicks = 0;
  public stage2SpentTicks = 0;
  public resetRemainingTicks = 0;
  public progress = 0;
  public solved = false;
  public rewarded = false;
  public abandoned = false;

  // Void Rift Pilot 1 (rail + 4-color memory tiles)
  public railChargeTicks = 0;
  public railSlideTicks = 0;
  public crateX = 240;
  public crateY = 390;
  public crateSocketed = false;
  public previewRemainingTicks = 0;
  public voidTiles: VoidRailTile[] = [];
  public tileDwellTicks = 0;
  public activeTileIndex = -1;

  // Goblin Feed (ov_goblin_kingdom)
  public fedInstanceIds = new Set<number>();
  public backupGoblinCount = 0;
  public feedEntities: Array<{ uid: number; x: number; y: number; fed: boolean; zeroDrop: boolean }> = [];

  // Charm Mirrors (ov_rangellus_dogs)
  public mirrors: Array<{ id: string; x: number; y: number; broken: boolean }> = [];
  public hitTrueBodyCount = 0;

  // Decoy Spears (ov_castle_nebula) — FREE wooden decoys, NEVER consumes Tab dolls!
  public decoys: DecoyPuppetEntity[] = [];
  public tabDollsConsumed = 0;

  // Inner World Twin Pillars (ov_dark_side)
  public pillars: Array<{ id: string; x: number; y: number; broken: boolean }> = [];
  public ozmaOpeningShieldCleared = false;

  // Bakal Opposite Crystals & 4-Beat Rhythm QTE (ov_bakal_castle)
  public bakalCrystals: Array<{ id: string; x: number; y: number; color: 'fire' | 'ice'; broken: boolean }> = [];
  public bakalRhythmSeq: RhythmDirection[] = [];
  public bakalBeatIndex = 0;
  public bakalBeatTick = 0;

  // Anton Leg Dual Corpse Carry (anton_leg_pillar)
  public corpses: CarryCorpseEntity[] = [];
  public carryActionTicks = 0;

  public lastPrompt = '';
  public lastError = '';

  constructor(
    public readonly def: SoloEncounterDef,
    public readonly runSeed: number,
    public readonly roomGeneration = 1,
  ) {
    this.activeWindowTicks = def.windowTicks;
    this.remainingTicks = def.windowTicks;
    this.initDeterministicLayout();
  }

  private initDeterministicLayout(): void {
    const rng = new SeededPRNG(deriveEncounterSeed(this.runSeed, this.def.dungeonId, this.def.coord, 0));
    this.stage = 0;
    this.progress = 0;
    this.activeWindowTicks = this.def.windowTicks;
    this.remainingTicks = this.def.windowTicks;
    this.stageSpentTicks = 0;
    this.railChargeTicks = 0;
    this.railSlideTicks = 0;
    this.crateSocketed = false;
    this.previewRemainingTicks = 0;
    this.tileDwellTicks = 0;
    this.activeTileIndex = -1;
    this.fedInstanceIds.clear();
    this.hitTrueBodyCount = 0;
    this.decoys = [];
    this.bakalBeatIndex = 0;
    this.bakalBeatTick = 0;
    this.carryActionTicks = 0;
    this.lastError = '';

    if (this.def.kind === 'void_rail_colors') {
      const pushPt = this.def.points.find((p) => p.id === 'rail_push') ?? { x: 240, y: 390 };
      this.crateX = pushPt.x;
      this.crateY = pushPt.y;
      // Deterministically assign 4 distinct colors/shapes to the 4 ordered near-to-far tiles!
      const pool = [...TILE_COLORS];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = rng.nextInt(0, i);
        [pool[i], pool[j]] = [pool[j]!, pool[i]!];
      }
      const tilePts = this.def.points.filter((p) => p.id.startsWith('tile_'));
      this.voidTiles = tilePts.map((pt, idx) => ({
        id: pt.id,
        index: idx,
        x: pt.x,
        y: pt.y,
        color: pool[idx]!.color,
        shape: pool[idx]!.shape,
        orderIndex: idx,
        stepped: false,
      }));
      this.lastPrompt = '靠近轨道 (240,390) 长按空格蓄力 36 刻推箱入槽';
    } else if (this.def.kind === 'goblin_feed') {
      this.feedEntities = [
        { uid: 101, x: 310, y: 390, fed: false, zeroDrop: false },
        { uid: 102, x: 500, y: 390, fed: false, zeroDrop: false },
      ];
      this.lastPrompt = '向右击退哥布林越过投料线 (x=650) 两次';
    } else if (this.def.kind === 'charm_mirrors') {
      this.mirrors = this.def.points.map((pt) => ({ id: pt.id, x: pt.x, y: pt.y, broken: false }));
      this.lastPrompt = '识别并击碎两面魅惑镜像（勿误击真身）';
    } else if (this.def.kind === 'decoy_spears') {
      this.lastPrompt = '按空格在光阵放置免费木偶诱饵（不消耗 Tab 人偶）';
    } else if (this.def.kind === 'inner_world_pillars') {
      this.pillars = this.def.points.map((pt) => ({ id: pt.id, x: pt.x, y: pt.y, broken: false }));
      this.lastPrompt = '进入里世界，5 秒内击破双心魔柱';
    } else if (this.def.kind === 'bakal_rhythm') {
      this.bakalCrystals = [
        { id: 'crystal_a', x: 345, y: 350, color: 'fire', broken: false },
        { id: 'crystal_b', x: 625, y: 430, color: 'ice', broken: false },
      ];
      this.bakalRhythmSeq = Array.from({ length: this.def.rhythmBeats ?? 4 }, () => RHYTHM_DIRS[rng.nextInt(0, 3)]!);
      this.lastPrompt = '先击碎异色双晶，再按龙吼节拍输入 4 次方向';
    } else if (this.def.kind === 'zombie_carry') {
      this.corpses = [
        { id: 'corpse_1', x: 265, y: 390, carried: false, placedAltarId: null },
        { id: 'corpse_2', x: 510, y: 430, carried: false, placedAltarId: null },
      ];
      this.lastPrompt = '按空格搬运两具僵尸分别压住两座阵眼';
    }
  }

  /** C3 §4.2: F1/LB reset handwheel — resets attempt cleanly within <= 60 ticks without touching combat/loot RNG! */
  public requestReset(): { ok: boolean; reason?: string } {
    if (this.solved) {
      return { ok: false, reason: '机关已完成，无需复位。' };
    }
    this.state = 'resetting';
    this.resetRemainingTicks = Math.min(60, Math.max(1, this.def.resetCooldownTicks));
    this.lastPrompt = '手轮复位中…';
    return { ok: true };
  }

  /** Replace killed feed goblin with a zero-EXP, zero-drop substitute so solo completion is never soft-locked! */
  public spawnZeroDropBackupGoblin(): { uid: number; x: number; y: number; zeroDrop: true } {
    this.backupGoblinCount += 1;
    const g = { uid: 900 + this.backupGoblinCount, x: 310, y: 390, fed: false, zeroDrop: true as const };
    this.feedEntities.push(g);
    return g;
  }

  public isInteractInRange(playerX: number, playerY: number): boolean {
    if (this.solved || this.state === 'resetting') return false;
    if (this.def.kind === 'void_rail_colors' && this.stage === 0) {
      return Math.hypot(playerX - this.crateX, playerY - this.crateY) <= 72;
    }
    if (this.def.kind === 'decoy_spears') {
      return this.def.points.some((pt) => Math.hypot(playerX - pt.x, playerY - pt.y) <= 72);
    }
    if (this.def.kind === 'zombie_carry') {
      const carrying = this.corpses.find((c) => c.carried);
      if (carrying) return true;
      return this.corpses.some((c) => !c.placedAltarId && Math.hypot(playerX - c.x, playerY - c.y) <= 72);
    }
    return false;
  }

  public isClaimingDirectionQte(): boolean {
    return this.def.kind === 'bakal_rhythm' && this.state === 'running' && this.stage === 1 && !this.solved;
  }

  public abandonOnRoomClear(): void {
    if (!this.solved) {
      this.abandoned = true;
      this.lastPrompt = '已放弃本房机关加成（不自动判成功）';
    }
  }

  /** R04: Restore already-solved room state on checkpoint resume or door re-entry without re-awarding or accepting F1 reset! */
  public markAlreadySolved(): void {
    this.solved = true;
    this.rewarded = true;
    this.state = 'resolved';
    this.remainingTicks = 0;
    this.resetRemainingTicks = 0;
    this.lastPrompt = '本房机关已完成';
  }

  private buildRewardClaim(): EncounterRewardClaim | null {
    if (this.rewarded) return null;
    this.rewarded = true;
    return {
      encounterId: this.def.id,
      rewardKind: this.def.rewardKind,
      atkBonusPct: this.def.rewardKind === 'ov_bonus' ? 20 : 0,
      antonBossPoiseShredPct: this.def.rewardKind === 'anton_leg_bonus' ? 25 : 0,
      clearMaterialBonus: this.def.rewardKind === 'ov_bonus' || this.def.rewardKind === 'anton_leg_bonus',
    };
  }

  private failAttempt(reason: string): EncounterStepOutcome {
    this.state = 'failed';
    this.lastError = reason;
    this.lastPrompt = `${reason} · 按 F1/LB 复位重试`;
    return {
      state: this.state,
      solvedNow: false,
      failedNow: true,
      rewardClaim: null,
      banner: reason,
      spentTicks: this.stageSpentTicks,
      withinBudget: false,
    };
  }

  private solveEncounter(): EncounterStepOutcome {
    this.solved = true;
    this.state = 'resolved';
    if (this.def.kind === 'inner_world_pillars') {
      this.ozmaOpeningShieldCleared = true;
    }
    if (this.def.kind === 'void_rail_colors') {
      this.stage2SpentTicks = this.stageSpentTicks;
    }
    const rewardClaim = this.buildRewardClaim();
    this.lastPrompt = `${this.def.title} · 机关破解成功!`;
    return {
      state: this.state,
      solvedNow: true,
      failedNow: false,
      rewardClaim,
      banner: this.lastPrompt,
      spentTicks: this.stageSpentTicks,
      withinBudget: isWithinSoloBudget(this.stageSpentTicks, this.activeWindowTicks),
    };
  }

  public step(input: EncounterStepInput): EncounterStepOutcome {
    if (this.solved) {
      return {
        state: 'resolved',
        solvedNow: false,
        failedNow: false,
        rewardClaim: null,
        spentTicks: this.stageSpentTicks,
        withinBudget: isWithinSoloBudget(this.stageSpentTicks, this.activeWindowTicks),
      };
    }

    if (this.state === 'resetting') {
      this.resetRemainingTicks -= 1;
      if (this.resetRemainingTicks <= 0) {
        this.initDeterministicLayout();
        this.state = 'ready';
      }
      return {
        state: this.state,
        solvedNow: false,
        failedNow: false,
        rewardClaim: null,
        spentTicks: 0,
        withinBudget: true,
      };
    }

    if (this.state === 'failed') {
      return {
        state: 'failed',
        solvedNow: false,
        failedNow: false,
        rewardClaim: null,
        spentTicks: this.stageSpentTicks,
        withinBudget: false,
      };
    }

    // Begin attempt automatically on first active tick from ready
    if (this.state === 'ready') {
      this.attempt += 1;
      this.stageStartTick = input.tick;
      this.state = 'running';
    }

    // Decrement active stage timer; last-legal-tick ordering checks success BEFORE timeout!
    if (this.state === 'running' || this.state === 'preview') {
      this.stageSpentTicks += 1;
      this.remainingTicks = Math.max(0, this.remainingTicks - 1);
    }

    let stageCompletedNow = false;
    let failedReason: string | null = null;

    if (this.def.kind === 'void_rail_colors') {
      const chargeNeed = this.def.chargeTicks ?? 36;
      const slideNeed = this.def.slideTicks ?? 48;
      const previewNeed = this.def.previewTicks ?? 24;
      const dwellNeed = this.def.tileDwellTicks ?? 4;
      const socketPt = this.def.points.find((p) => p.id === 'rail_socket') ?? { x: 480, y: 390 };
      const pushPt = this.def.points.find((p) => p.id === 'rail_push') ?? { x: 240, y: 390 };

      if (this.stage === 0) {
        if (this.railSlideTicks > 0) {
          this.railSlideTicks -= 1;
          const u = 1 - this.railSlideTicks / slideNeed;
          this.crateX = Math.round(pushPt.x + (socketPt.x - pushPt.x) * u);
          if (this.railSlideTicks <= 0) {
            this.crateX = socketPt.x;
            this.crateSocketed = true;
            this.stage1SpentTicks = this.stageSpentTicks;
            // Transition cleanly to independent Stage 2 (4-color memory tiles, 480t window!)
            this.stage = 1;
            this.state = 'preview';
            this.previewRemainingTicks = previewNeed;
            this.activeWindowTicks = this.def.secondaryWindowTicks ?? 480;
            this.remainingTicks = this.activeWindowTicks;
            this.stageSpentTicks = 0;
            this.lastPrompt = '记住四色顺序与图形…';
          }
        } else {
          const nearCrate = Math.hypot(input.playerX - this.crateX, input.playerY - this.crateY) <= 72;
          const pushingForward = input.facing === 1 && input.playerZ === 0;
          if (nearCrate && pushingForward && input.interactHeld) {
            this.railChargeTicks += 1;
          } else if (this.railChargeTicks > 0) {
            if (this.railChargeTicks >= chargeNeed && nearCrate && pushingForward) {
              this.railSlideTicks = slideNeed;
              this.railChargeTicks = 0;
              this.lastPrompt = '箱体沿滑轨滑行落槽中…';
            } else {
              // Early release or reverse push resets charge cleanly without auto-solving!
              this.railChargeTicks = 0;
              this.lastError = '蓄力不足或方向错误，箱体未滑动';
            }
          }
        }
      } else if (this.state === 'preview') {
        this.previewRemainingTicks -= 1;
        if (this.previewRemainingTicks <= 0) {
          this.state = 'running';
          this.lastPrompt = '按记忆顺序逐格站立确认四色格';
        }
      } else if (this.stage === 1) {
        if (input.playerZ <= 0) {
          const stood = this.voidTiles.find((t) => Math.hypot(input.playerX - t.x, input.playerY - t.y) <= 44);
          if (stood) {
            if (stood.stepped) {
              // Already confirmed tile — harmless
            } else if (stood.orderIndex === this.progress) {
              if (this.activeTileIndex === stood.index) {
                this.tileDwellTicks += 1;
              } else {
                this.activeTileIndex = stood.index;
                this.tileDwellTicks = 1;
              }
              if (this.tileDwellTicks >= dwellNeed) {
                stood.stepped = true;
                this.progress += 1;
                this.tileDwellTicks = 0;
                this.activeTileIndex = -1;
                if (this.progress >= this.voidTiles.length) {
                  stageCompletedNow = true;
                }
              }
            } else {
              failedReason = `踩错四色格顺序（误触 ${stood.shape}${stood.color}）`;
            }
          } else {
            this.tileDwellTicks = 0;
            this.activeTileIndex = -1;
          }
        }
      }
    } else if (this.def.kind === 'goblin_feed') {
      const feedPlaneX = this.def.points.find((p) => p.id === 'feed_plane')?.x ?? 650;
      const walkXMax = input.walkXMax ?? 1344;
      if (input.attackEdge && input.facing === 1) {
        for (const g of this.feedEntities) {
          if (g.fed) continue;
          if (Math.abs(g.x - input.playerX) <= 120 && Math.abs(g.y - input.playerY) <= 55 && g.x >= input.playerX - 10) {
            g.x = clamp(g.x + 190, WALKABLE_X_MIN, walkXMax);
          }
        }
      }
      for (const g of this.feedEntities) {
        if (!g.fed && g.x >= feedPlaneX && !this.fedInstanceIds.has(g.uid)) {
          g.fed = true;
          this.fedInstanceIds.add(g.uid);
          this.progress += 1;
          if (this.progress >= (this.def.requiredCount ?? 2)) {
            stageCompletedNow = true;
          }
        }
      }
    } else if (this.def.kind === 'charm_mirrors') {
      if (input.attackEdge) {
        for (const m of this.mirrors) {
          if (!m.broken && Math.hypot(input.playerX - m.x, input.playerY - m.y) <= 115) {
            m.broken = true;
            this.progress += 1;
          }
        }
        if (this.progress >= (this.def.requiredCount ?? 2)) {
          stageCompletedNow = true;
        }
      }
    } else if (this.def.kind === 'decoy_spears') {
      const spearDelay = this.def.spearDelayTicks ?? 36;
      if (input.interactEdge) {
        const pt = this.def.points.find(
          (p) =>
            Math.hypot(input.playerX - p.x, input.playerY - p.y) <= 72 &&
            !this.decoys.some((d) => d.id === p.id),
        );
        if (pt) {
          this.decoys.push({ id: pt.id, x: pt.x, y: pt.y, spearTicksRemaining: spearDelay, hitBySpear: false });
        }
      }
      // Companion guard_mechanism can also stand in on a decoy pad!
      if (input.companionGuardPoint) {
        const pt = this.def.points.find(
          (p) =>
            Math.hypot(input.companionGuardPoint!.x - p.x, input.companionGuardPoint!.y - p.y) <= 72 &&
            !this.decoys.some((d) => d.id === p.id),
        );
        if (pt) {
          this.decoys.push({ id: pt.id, x: pt.x, y: pt.y, spearTicksRemaining: spearDelay, hitBySpear: false });
        }
      }
      for (const d of this.decoys) {
        if (!d.hitBySpear) {
          d.spearTicksRemaining -= 1;
          if (d.spearTicksRemaining <= 0) {
            d.hitBySpear = true;
            this.progress += 1;
          }
        }
      }
      if (this.progress >= (this.def.requiredCount ?? 2)) {
        stageCompletedNow = true;
      }
    } else if (this.def.kind === 'inner_world_pillars') {
      // ONLY inner-world hits break mind-demon pillars!
      if (input.inInnerWorld && input.attackEdge) {
        for (const pil of this.pillars) {
          if (!pil.broken && Math.hypot(input.playerX - pil.x, input.playerY - pil.y) <= 115) {
            pil.broken = true;
            this.progress += 1;
          }
        }
        if (this.progress >= (this.def.requiredCount ?? 2)) {
          stageCompletedNow = true;
        }
      }
    } else if (this.def.kind === 'bakal_rhythm') {
      if (this.stage === 0) {
        if (input.attackEdge) {
          for (const c of this.bakalCrystals) {
            if (!c.broken && Math.hypot(input.playerX - c.x, input.playerY - c.y) <= 115) {
              c.broken = true;
              this.progress += 1;
            }
          }
          if (this.bakalCrystals.every((c) => c.broken)) {
            this.stage = 1;
            this.bakalBeatIndex = 0;
            this.bakalBeatTick = 0;
            this.lastPrompt = `龙吼节拍 1/${this.bakalRhythmSeq.length}：${this.bakalRhythmSeq[0]}`;
          }
        }
      } else {
        const beatWin = this.def.beatWindowTicks ?? 24;
        this.bakalBeatTick += 1;
        if (input.dirEdge) {
          const expected = this.bakalRhythmSeq[this.bakalBeatIndex];
          if (input.dirEdge === expected) {
            this.bakalBeatIndex += 1;
            this.bakalBeatTick = 0;
            if (this.bakalBeatIndex >= this.bakalRhythmSeq.length) {
              stageCompletedNow = true;
            } else {
              this.lastPrompt = `龙吼节拍 ${this.bakalBeatIndex + 1}/${this.bakalRhythmSeq.length}：${this.bakalRhythmSeq[this.bakalBeatIndex]}`;
            }
          } else {
            failedReason = `龙吼节拍方向错误（应按 ${expected}）`;
          }
        } else if (this.bakalBeatTick > beatWin) {
          failedReason = '龙吼节拍超时';
        }
      }
    } else if (this.def.kind === 'zombie_carry') {
      const altars = this.def.points.filter((p) => p.id.startsWith('altar_'));
      const carrying = this.corpses.find((c) => c.carried);
      if (carrying) {
        carrying.x = clamp(input.playerX, WALKABLE_X_MIN, input.walkXMax ?? 1344);
        carrying.y = clamp(input.playerY, WALKABLE_Y_MIN, WALKABLE_Y_MAX);
        if (input.interactEdge) {
          carrying.carried = false;
          const freeAltar = altars.find(
            (a) =>
              Math.hypot(carrying.x - a.x, carrying.y - a.y) <= 72 &&
              !this.corpses.some((other) => other.placedAltarId === a.id),
          );
          if (freeAltar) {
            carrying.x = freeAltar.x;
            carrying.y = freeAltar.y;
            carrying.placedAltarId = freeAltar.id;
            this.progress = this.corpses.filter((c) => c.placedAltarId !== null).length;
            if (this.progress >= altars.length) {
              stageCompletedNow = true;
            }
          }
        }
      } else if (input.interactEdge) {
        const pickup = this.corpses.find(
          (c) => !c.placedAltarId && Math.hypot(input.playerX - c.x, input.playerY - c.y) <= 72,
        );
        if (pickup) {
          pickup.carried = true;
        }
      }
    }

    // Last-legal-tick ordering: commit success BEFORE checking timeout!
    if (stageCompletedNow) {
      return this.solveEncounter();
    }
    if (failedReason) {
      return this.failAttempt(failedReason);
    }
    if (this.remainingTicks <= 0) {
      return this.failAttempt('机关倒计时结束');
    }

    return {
      state: this.state,
      solvedNow: false,
      failedNow: false,
      rewardClaim: null,
      spentTicks: this.stageSpentTicks,
      withinBudget: isWithinSoloBudget(this.stageSpentTicks, this.activeWindowTicks),
    };
  }

  public snapshotHashWords(): EncounterHashWords {
    return {
      state: this.state,
      attempt: this.attempt,
      stage: this.stage,
      remainingTicks: this.remainingTicks,
      progress: this.progress,
      solved: this.solved,
      rewarded: this.rewarded,
    };
  }

  /** R11: Detailed v29 sub-state hash words covering rail charge/slide, crateX, tiles, carry, mirrors, decoys, pillars & rhythm! */
  public snapshotDetailedV29Words(): number[] {
    const stateCode =
      this.state === 'ready'
        ? 0
        : this.state === 'preview'
          ? 1
          : this.state === 'running'
            ? 2
            : this.state === 'resolved'
              ? 3
              : this.state === 'failed'
                ? 4
                : 5;
    const carriedBits = this.corpses.reduce(
      (acc, c, idx) => acc | ((c.carried ? 1 : 0) << idx) | ((c.placedAltarId ? 1 : 0) << (idx + 4)),
      0,
    );
    const tileBits = this.voidTiles.reduce((acc, t, idx) => acc | ((t.stepped ? 1 : 0) << idx), 0);
    const mirrorBits = this.mirrors.reduce((acc, m, idx) => acc | ((m.broken ? 1 : 0) << idx), 0);
    const pillarBits = this.pillars.reduce((acc, p, idx) => acc | ((p.broken ? 1 : 0) << idx), 0);
    const decoyBits = this.decoys.reduce(
      (acc, d, idx) => acc | ((1 << idx) | ((d.hitBySpear ? 1 : 0) << (idx + 2))),
      0,
    );
    const feedBits = this.feedEntities.reduce((acc, f, idx) => acc | ((f.fed ? 1 : 0) << idx), 0);
    return [
      stateCode | 0,
      this.railChargeTicks | 0,
      this.railSlideTicks | 0,
      Math.round(this.crateX * 100) | 0,
      Math.round(this.crateY * 100) | 0,
      (this.crateSocketed ? 1 : 0) | ((this.previewRemainingTicks & 0x3ff) << 1) | ((this.resetRemainingTicks & 0x3ff) << 11),
      this.bakalBeatIndex | 0,
      (carriedBits | (tileBits << 8) | (mirrorBits << 12) | (pillarBits << 16) | (decoyBits << 20) | (feedBits << 24)) | 0,
    ];
  }
}
