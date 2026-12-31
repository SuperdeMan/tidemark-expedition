import { labels, caption } from './displayNames';
import {
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  clamp,
} from './physics';
import type { DoorDirection, DungeonRoomDef } from './m1Data';
import type { DungeonDifficulty } from './progression';
import type { Facing, WeaponRules } from './types';

/** Largest gap between the render camera and the logical viewport in a wide room. */
export const CAMERA_FOLLOW_MARGIN = 24;

export type RoomGeometryMode =
  | 'campaign'
  | 'ancient'
  | 'otherverse'
  | 'anton_raid'
  | 'dojo'
  | 'dojo_wide_preview'
  | 'arena'
  | 'tower'
  | 'trial'
  | 'albert'
  | 'duel';

export interface DoorZoneRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface LogicalViewport {
  readonly left: number;
  readonly right: number;
  readonly width: number;
}

export interface RoomGeometry {
  readonly mode: RoomGeometryMode;
  readonly rules: WeaponRules;
  readonly roomType: DungeonRoomDef['type'] | 'fixed';
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly maxCameraLeft: number;
  readonly walkXMin: number;
  readonly walkXMax: number;
  readonly walkYMin: number;
  readonly walkYMax: number;
  readonly doors: Readonly<Record<DoorDirection, DoorZoneRect>>;
  readonly entryPoints: Readonly<Record<DoorDirection, { readonly x: number; readonly y: number; readonly facing?: Facing }>>;
  logicalViewport(playerX: number): LogicalViewport;
  mapLegacyX(oldX: number, halfW?: number): number;
  isFullyInViewport(viewport: LogicalViewport, x: number, halfW: number): boolean;
}

export interface GiantBossProfile {
  readonly dungeonId: string;
  readonly bossCoord: string;
  readonly bossId: string;
  readonly scaleMult: number;
  readonly label: string;
  readonly leftApproachX: number;
  readonly rightApproachX: number;
  readonly silhouetteParts: readonly string[];
}

export const GIANT_BOSS_PROFILES: readonly GiantBossProfile[] = [
  {
    dungeonId: 'snow_skasa_lair',
    bossCoord: '3_0',
    bossId: 'boss_skasa_dragon',
    scaleMult: 2.9,
    label: caption("冰龙皑牙 · 龙爪与冰息"),
    leftApproachX: 740,
    rightApproachX: 1620,
    silhouetteParts: ['龙爪拍击区', '吐息冰带', '背景巨翼'],
  },
  {
    dungeonId: 'beh_second_spine',
    bossCoord: '3_0',
    bossId: 'boss_lotus_apostle',
    scaleMult: 3.1,
    label: labels['monster/boss_lotus_apostle/shortName']+' · 四触须与本体头颅',
    leftApproachX: 720,
    rightApproachX: 1660,
    silhouetteParts: ['四根活动触须', '本体暴露头部', '背景深海巨躯'],
  },
  {
    dungeonId: 'anton_heart',
    bossCoord: '1_0',
    bossId: 'boss_anton_heart',
    scaleMult: 2.6,
    label: caption("烬背之心 · 脉动核心"),
    leftApproachX: 760,
    rightApproachX: 1600,
    silhouetteParts: ['中央核心弱点', '脉冲冲击环', '背景巨兽胸腔'],
  },
];

export function getGiantBossProfile(dungeonId: string, coord: string): GiantBossProfile | null {
  return GIANT_BOSS_PROFILES.find((p) => p.dungeonId === dungeonId && p.bossCoord === coord) ?? null;
}

const WIDE_ELIGIBLE_MODES: ReadonlySet<RoomGeometryMode> = new Set([
  'campaign',
  'ancient',
  'otherverse',
  'anton_raid',
]);

export function resolveRoomWidth(
  mode: RoomGeometryMode,
  rules: WeaponRules,
  room?: Pick<DungeonRoomDef, 'type'> | null,
): number {
  if (mode === 'dojo_wide_preview') {
    return room?.type === 'boss' ? 2000 : 1400;
  }
  if (rules < 28 || !WIDE_ELIGIBLE_MODES.has(mode) || !room) {
    return WORLD_WIDTH; // 1280 fixed
  }
  return room.type === 'boss' ? 2000 : 1400;
}

/**
 * C1-01: Immutable room geometry factory.
 * - Legacy rules (<= 27) & fixed arenas/dojos/towers/trials/duel strictly stay 1280x720 (`[56, 1224]`).
 * - v28+ entry/normal/fairy rooms expand to 1400 (`[56, 1344]`, `maxCameraLeft = 120`).
 * - v28+ boss rooms expand to 2000 (`[56, 1944]`, `maxCameraLeft = 720`).
 * Never mutates shared module globals!
 */
export function geometryFor(
  mode: RoomGeometryMode,
  rules: WeaponRules,
  room?: Pick<DungeonRoomDef, 'type'> | null,
): RoomGeometry {
  const worldWidth = resolveRoomWidth(mode, rules, room);
  const walkXMin = WALKABLE_X_MIN; // 56
  const walkXMax = worldWidth - WALKABLE_X_MIN; // 1224 / 1344 / 1944
  const walkYMin = WALKABLE_Y_MIN; // 220
  const walkYMax = WALKABLE_Y_MAX; // 560
  const maxCameraLeft = Math.max(0, worldWidth - WORLD_WIDTH);

  const doors = roomDoors(worldWidth,rules);

  const entryPoints: Readonly<Record<DoorDirection, { readonly x: number; readonly y: number; readonly facing?: Facing }>> =
    Object.freeze({
      west: Object.freeze({ x: 145, y: 390, facing: 1 as Facing }),
      east: Object.freeze({ x: worldWidth - 145, y: 390, facing: -1 as Facing }), // 1135 / 1255 / 1855
      north: Object.freeze({ x: worldWidth / 2, y: walkYMin + 52 }), // y=272
      south: Object.freeze({ x: worldWidth / 2, y: walkYMax - 52 }), // y=508
    });

  const legacySpan = WALKABLE_X_MAX - WALKABLE_X_MIN; // 1168
  const newSpan = walkXMax - walkXMin;

  const geom: RoomGeometry = {
    mode,
    rules,
    roomType: room?.type ?? 'fixed',
    worldWidth,
    worldHeight: WORLD_HEIGHT,
    viewportWidth: WORLD_WIDTH,
    viewportHeight: WORLD_HEIGHT,
    maxCameraLeft,
    walkXMin,
    walkXMax,
    walkYMin,
    walkYMax,
    doors,
    entryPoints,
    logicalViewport(playerX: number): LogicalViewport {
      const left = maxCameraLeft > 0 ? clamp(playerX - WORLD_WIDTH / 2, 0, maxCameraLeft) : 0;
      return { left, right: left + WORLD_WIDTH, width: WORLD_WIDTH };
    },
    mapLegacyX(oldX: number, halfW = 0): number {
      if (worldWidth === WORLD_WIDTH) {
        return clamp(oldX, walkXMin + halfW, walkXMax - halfW);
      }
      const ratio = clamp((oldX - WALKABLE_X_MIN) / legacySpan, 0, 1);
      const mapped = walkXMin + ratio * newSpan;
      return clamp(Math.round(mapped), walkXMin + halfW, walkXMax - halfW);
    },
    isFullyInViewport(viewport: LogicalViewport, x: number, halfW: number): boolean {
      return x - halfW >= viewport.left && x + halfW <= viewport.right;
    },
  };
  return Object.freeze(geom);
}

// Keep the outer edge against the walking boundary. Leaving room between
// each trigger and its arrival point prevents stationary return trips.
export function roomDoors(worldWidth: number,rules: WeaponRules): Readonly<Record<DoorDirection, DoorZoneRect>> {
  const side=rules>=33?{w:60,h:156}:{w:36,h:96};
  const end=rules>=33?{w:176,h:44}:{w:112,h:36};
  const inset=rules>=33?end.h/2:16;
  return Object.freeze({
    west:Object.freeze({x:WALKABLE_X_MIN+side.w/2,y:390,...side}),
    east:Object.freeze({x:worldWidth-WALKABLE_X_MIN-side.w/2,y:390,...side}),
    north:Object.freeze({x:worldWidth/2,y:WALKABLE_Y_MIN+inset,...end}),
    south:Object.freeze({x:worldWidth/2,y:WALKABLE_Y_MAX-inset,...end}),
  });
}

export type ThreatDenyReason =
  | 'ok'
  | 'offscreen_left'
  | 'offscreen_right'
  | 'outside_world'
  | 'quota_full';

export interface ThreatCheckResult {
  readonly allowed: boolean;
  readonly reason: ThreatDenyReason;
  readonly leftEdge: number;
  readonly rightEdge: number;
  readonly viewportLeft: number;
  readonly viewportRight: number;
}

/**
 * C1-03: Unified offscreen threat gate.
 * Full actor silhouette/hurtbox `[x - halfW, x + halfW]` MUST lie strictly inside `[viewport.left, viewport.right]`.
 * Exact boundary equality is permitted; even 1px protruding outside is denied!
 */
export function canStartThreat(
  viewport: LogicalViewport,
  body: { x: number; halfW: number },
  worldWidth = WORLD_WIDTH,
): ThreatCheckResult {
  const leftEdge = body.x - body.halfW;
  const rightEdge = body.x + body.halfW;
  if (leftEdge < 0 || rightEdge > worldWidth) {
    return {
      allowed: false,
      reason: 'outside_world',
      leftEdge,
      rightEdge,
      viewportLeft: viewport.left,
      viewportRight: viewport.right,
    };
  }
  if (leftEdge < viewport.left) {
    return {
      allowed: false,
      reason: 'offscreen_left',
      leftEdge,
      rightEdge,
      viewportLeft: viewport.left,
      viewportRight: viewport.right,
    };
  }
  if (rightEdge > viewport.right) {
    return {
      allowed: false,
      reason: 'offscreen_right',
      leftEdge,
      rightEdge,
      viewportLeft: viewport.left,
      viewportRight: viewport.right,
    };
  }
  return {
    allowed: true,
    reason: 'ok',
    leftEdge,
    rightEdge,
    viewportLeft: viewport.left,
    viewportRight: viewport.right,
  };
}

export type ThreatOwnerKind = 'enemy_attack' | 'affix_hazard' | 'corpse_bomb' | 'projectile_group' | 'stage_hazard';

export interface ThreatSeatRecord {
  readonly ownerKey: string;
  readonly roomGeneration: number;
  readonly sourceUid: number;
  readonly attackCycle: number;
  readonly kind: ThreatOwnerKind;
  readonly reservedTick: number;
}

export interface ThreatDecisionTrace {
  readonly tick: number;
  readonly viewportLeft: number;
  readonly viewportRight: number;
  readonly sourceUid: number;
  readonly kind: ThreatOwnerKind;
  readonly leftEdge: number;
  readonly rightEdge: number;
  readonly allowed: boolean;
  readonly reason: ThreatDenyReason;
  readonly activeSeats: number;
  readonly maxSeats: number;
}

export function maxThreatSeatsForDifficulty(difficulty: DungeonDifficulty): number {
  return difficulty === 'king' || difficulty === 'slayer' ? 3 : 2;
}

/**
 * C1-03: Unified room-level threat quota ledger.
 * Merges regular enemy attackers, champion affix hazards, corpse explosions, and stage/boss hazards
 * under `roomGeneration + sourceUid + attackCycle`.
 */
export class ThreatQuotaLedger {
  private roomGeneration = 0;
  private seats = new Map<string, ThreatSeatRecord>();
  private traces: ThreatDecisionTrace[] = [];

  public static buildOwnerKey(
    roomGeneration: number,
    sourceUid: number,
    attackCycle: number,
    kind: ThreatOwnerKind,
  ): string {
    return `${roomGeneration}:${sourceUid}:${attackCycle}:${kind}`;
  }

  public reset(newGeneration: number): void {
    this.roomGeneration = newGeneration;
    this.seats.clear();
    this.traces = [];
  }

  public get generation(): number {
    return this.roomGeneration;
  }

  public activeCount(): number {
    return this.seats.size;
  }

  public activeSeats(): ThreatSeatRecord[] {
    return [...this.seats.values()].sort(
      (a, b) => a.reservedTick - b.reservedTick || a.sourceUid - b.sourceUid || a.ownerKey.localeCompare(b.ownerKey),
    );
  }

  public hasSeat(ownerKey: string): boolean {
    return this.seats.has(ownerKey);
  }

  public hasActiveSeatForSource(sourceUid: number, kind?: ThreatOwnerKind): boolean {
    for (const s of this.seats.values()) {
      if (s.sourceUid === sourceUid && (!kind || s.kind === kind)) return true;
    }
    return false;
  }

  public tryReserve(params: {
    sourceUid: number;
    attackCycle: number;
    kind: ThreatOwnerKind;
    tick: number;
    maxSeats: number;
    viewport: LogicalViewport;
    body: { x: number; halfW: number };
    worldWidth: number;
    recordTrace?: boolean;
  }): { granted: boolean; ownerKey: string; reason: ThreatDenyReason } {
    const ownerKey = ThreatQuotaLedger.buildOwnerKey(
      this.roomGeneration,
      params.sourceUid,
      params.attackCycle,
      params.kind,
    );

    const vis = canStartThreat(params.viewport, params.body, params.worldWidth);
    if (!vis.allowed) {
      if (params.recordTrace) {
        this.pushTrace({
          tick: params.tick,
          viewportLeft: vis.viewportLeft,
          viewportRight: vis.viewportRight,
          sourceUid: params.sourceUid,
          kind: params.kind,
          leftEdge: vis.leftEdge,
          rightEdge: vis.rightEdge,
          allowed: false,
          reason: vis.reason,
          activeSeats: this.seats.size,
          maxSeats: params.maxSeats,
        });
      }
      return { granted: false, ownerKey, reason: vis.reason };
    }

    if (this.seats.has(ownerKey)) {
      return { granted: true, ownerKey, reason: 'ok' };
    }

    if (this.seats.size >= params.maxSeats) {
      if (params.recordTrace) {
        this.pushTrace({
          tick: params.tick,
          viewportLeft: vis.viewportLeft,
          viewportRight: vis.viewportRight,
          sourceUid: params.sourceUid,
          kind: params.kind,
          leftEdge: vis.leftEdge,
          rightEdge: vis.rightEdge,
          allowed: false,
          reason: 'quota_full',
          activeSeats: this.seats.size,
          maxSeats: params.maxSeats,
        });
      }
      return { granted: false, ownerKey, reason: 'quota_full' };
    }

    this.seats.set(ownerKey, {
      ownerKey,
      roomGeneration: this.roomGeneration,
      sourceUid: params.sourceUid,
      attackCycle: params.attackCycle,
      kind: params.kind,
      reservedTick: params.tick,
    });
    if (params.recordTrace) {
      this.pushTrace({
        tick: params.tick,
        viewportLeft: vis.viewportLeft,
        viewportRight: vis.viewportRight,
        sourceUid: params.sourceUid,
        kind: params.kind,
        leftEdge: vis.leftEdge,
        rightEdge: vis.rightEdge,
        allowed: true,
        reason: 'ok',
        activeSeats: this.seats.size,
        maxSeats: params.maxSeats,
      });
    }
    return { granted: true, ownerKey, reason: 'ok' };
  }

  public release(ownerKey: string): boolean {
    return this.seats.delete(ownerKey);
  }

  public releaseBySource(sourceUid: number, kind?: ThreatOwnerKind): number {
    let removed = 0;
    for (const [k, v] of this.seats.entries()) {
      if (v.sourceUid === sourceUid && (!kind || v.kind === kind)) {
        this.seats.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  public getRecentTraces(): readonly ThreatDecisionTrace[] {
    return this.traces;
  }

  public clearTraces(): void {
    this.traces = [];
  }

  private pushTrace(trace: ThreatDecisionTrace): void {
    this.traces.push(trace);
    if (this.traces.length > 240) {
      this.traces.splice(0, this.traces.length - 240);
    }
  }
}
