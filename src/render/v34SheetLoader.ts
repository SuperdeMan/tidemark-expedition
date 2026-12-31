import { Assets, Rectangle, Texture } from 'pixi.js';
import statusOverlaysRaw from '@data/art/status-overlays.json';
import vfxSheetsRaw from '@data/art/vfx-sheets.json';
import fieldSheetsRaw from '@data/art/field-sheets.json';
import identities from '@data/art/identity-sockets.json';
import {
  BASE_FIELD_SHEETS,
  loadOptionalSheet,
  resolveActionExtUrls,
  resolveFieldSheetUrl,
  resolveStatusOverlayUrl,
  resolveVfxSheetUrl,
} from './artRegistry';
import { apparitionSheetId, getRound4SheetSpec, type Round4SheetSpec } from './round4Sheets';
import type { ArtJob } from './worldLooks';

export interface SheetGridSpec {
  readonly cols: number;
  readonly rows: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
}

export interface DecodableSheet {
  readonly width: number;
  readonly height: number;
  readonly source?: { scaleMode?: string };
}

export const ACTION_EXT_ORDER = [
  'backstep_takeoff',
  'backstep_air',
  'backstep_cut_windup',
  'backstep_cut_strike',
  'air_z_startup',
  'air_z_impact',
  'dash_atk_startup',
  'dash_atk_active',
  'dash_atk_follow',
  'dash_atk_recover',
  'guard_hold',
  'parry_deflect',
  'charge_hold',
  'channel_move',
  'rekka_turn_slash',
  'downed_otg_bounce',
] as const;

export type ActionExtActionKey = (typeof ACTION_EXT_ORDER)[number];

export const ACTION_EXT_SPEC = Object.freeze({
  cols: 4,
  rows: 4,
  frameCount: 16,
  cellWidth: 192,
  cellHeight: 136,
  sheetWidth: 768,
  sheetHeight: 544,
  footX: 96,
  footY: 126,
  safeBorderPx: 2,
  maxFootJitterPx: 1,
} as const);

export interface StatusBadgesSpec extends SheetGridSpec {
  readonly sheet: string;
  readonly order: readonly string[];
  readonly anchor: readonly [number, number];
  readonly layer: 'overhead' | 'front' | 'back';
  readonly blendMode: 'normal' | 'add';
  readonly maxAlphaDuringCritical: number;
}

export interface StatusOverlaySpec extends SheetGridSpec {
  readonly sheet: string;
  readonly frameCount: number;
  readonly anchor: readonly [number, number];
  readonly layer: 'front' | 'back' | 'overhead';
  readonly blendMode: 'normal' | 'add';
  /** `0` indicates strictly logic-driven frame selection (never divide by 0). */
  readonly framePeriodTicks: number;
  readonly maxAlphaDuringCritical: number;
  readonly centerMaxAlpha?: number;
}

export interface StatusOverlayManifest {
  readonly version: number;
  readonly badges: StatusBadgesSpec;
  readonly overlays: Readonly<Record<string, StatusOverlaySpec>>;
}

export interface VfxSheetSpec extends SheetGridSpec {
  readonly sheet: string;
  readonly frameCount: number;
  readonly anchor: readonly [number, number];
  readonly blendMode: 'normal' | 'add';
  readonly framePeriodTicks: number;
  readonly bindHitboxScale: boolean;
  readonly sequences?: Readonly<Record<string, readonly [number, number]>>;
  readonly tierRows?: Readonly<Record<string, readonly [number, number]>>;
}

export interface VfxSheetManifest {
  readonly version: number;
  readonly entries: Readonly<Record<string, VfxSheetSpec>>;
}

export interface ActionExtFrameSocket {
  readonly index: number;
  readonly action: ActionExtActionKey;
  readonly foot: readonly [number, number];
  readonly grip: readonly [number, number];
  readonly offHand?: readonly [number, number];
  readonly weaponAngle: number;
  readonly weaponVisible: boolean;
  readonly coat: boolean;
  readonly bounds: readonly [number, number, number, number];
}

export interface ActionExtJobEntry {
  readonly job: ArtJob;
  readonly sheet: string;
  readonly coatSheet: string;
  readonly twoHanded: boolean;
  readonly frames: readonly ActionExtFrameSocket[];
}

export interface ActionExtManifest extends SheetGridSpec {
  readonly version: number;
  readonly sheets: Readonly<Record<string, ActionExtJobEntry>>;
}

export interface FieldSheetSpec extends SheetGridSpec {
  readonly sheet: string;
  readonly frameCount: number;
  readonly anchor: readonly [number, number];
  readonly blendMode: 'normal' | 'add';
  readonly framePeriodTicks: number;
  readonly bindFieldRadius: boolean;
  readonly frameByField?: Readonly<Record<string, number>>;
}

export interface FieldSheetManifest {
  readonly version: number;
  readonly entries: Readonly<Record<string, FieldSheetSpec>>;
}

export const STATUS_OVERLAY_MANIFEST = statusOverlaysRaw as unknown as StatusOverlayManifest;
export const VFX_SHEET_MANIFEST = vfxSheetsRaw as unknown as VfxSheetManifest;
export const ACTION_EXT_MANIFEST = identities.actions as unknown as ActionExtManifest;
export const FIELD_SHEET_MANIFEST = fieldSheetsRaw as unknown as FieldSheetManifest;
export const DEFAULT_FIELD_SHEET_MANIFEST = FIELD_SHEET_MANIFEST;

const BADGE_INDEX_BY_STATUS: ReadonlyMap<string, number> = new Map(
  STATUS_OVERLAY_MANIFEST.badges.order.map((statusKey, index) => [statusKey, index]),
);

const ACTION_INDEX_BY_KEY: ReadonlyMap<ActionExtActionKey, number> = new Map(
  ACTION_EXT_ORDER.map((action, index) => [action, index]),
);

/** Resolve badge sprite index strictly by status key name (never by enum numeric position). */
export function getStatusBadgeIndex(
  statusKey: string,
  badges: StatusBadgesSpec = STATUS_OVERLAY_MANIFEST.badges,
): number {
  if (badges === STATUS_OVERLAY_MANIFEST.badges) {
    return BADGE_INDEX_BY_STATUS.get(statusKey) ?? -1;
  }
  return badges.order.indexOf(statusKey);
}

export function getActionExtIndex(action: ActionExtActionKey): number {
  return ACTION_INDEX_BY_KEY.get(action) ?? -1;
}

export function getStatusOverlaySpec(
  id: string,
  manifest: StatusOverlayManifest = STATUS_OVERLAY_MANIFEST,
): StatusOverlaySpec | undefined {
  return Object.hasOwn(manifest.overlays, id) ? manifest.overlays[id] : undefined;
}

export function getVfxSheetSpec(
  id: string,
  manifest: VfxSheetManifest = VFX_SHEET_MANIFEST,
): VfxSheetSpec | undefined {
  return Object.hasOwn(manifest.entries, id) ? manifest.entries[id] : undefined;
}

export function getActionExtEntry(
  job: ArtJob | string,
  manifest: ActionExtManifest = ACTION_EXT_MANIFEST,
): ActionExtJobEntry | undefined {
  return Object.hasOwn(manifest.sheets, job) ? manifest.sheets[job] : undefined;
}

export function getFieldSheetSpec(
  id: string,
  manifest: FieldSheetManifest = DEFAULT_FIELD_SHEET_MANIFEST,
): FieldSheetSpec | undefined {
  return Object.hasOwn(manifest.entries, id) ? manifest.entries[id] : undefined;
}

export interface ActionExtValidationResult {
  readonly valid: boolean;
  readonly reason: string | null;
}

export function validateActionExtJobEntry(entry: ActionExtJobEntry | undefined): ActionExtValidationResult {
  if (!entry || !Array.isArray(entry.frames) || entry.frames.length !== ACTION_EXT_SPEC.frameCount) {
    return { valid: false, reason: 'wrong_frame_count' };
  }
  const pad = ACTION_EXT_SPEC.safeBorderPx;
  for (let i = 0; i < ACTION_EXT_SPEC.frameCount; i++) {
    const f = entry.frames[i];
    if (!f || f.index !== i) return { valid: false, reason: `wrong_index@${i}` };
    if (f.action !== ACTION_EXT_ORDER[i]) return { valid: false, reason: `wrong_action@${i}` };
    const [fx, fy] = f.foot;
    if (
      Math.abs(fx - ACTION_EXT_SPEC.footX) > ACTION_EXT_SPEC.maxFootJitterPx ||
      Math.abs(fy - ACTION_EXT_SPEC.footY) > ACTION_EXT_SPEC.maxFootJitterPx
    ) {
      return { valid: false, reason: `foot_drift@${i}` };
    }
    const [l, t, r, b] = f.bounds;
    if (
      l < pad ||
      t < pad ||
      r > ACTION_EXT_SPEC.cellWidth - pad ||
      b > ACTION_EXT_SPEC.cellHeight - pad ||
      r <= l ||
      b <= t
    ) {
      return { valid: false, reason: `bounds_clipped@${i}` };
    }
    const mirL = ACTION_EXT_SPEC.cellWidth - r;
    const mirR = ACTION_EXT_SPEC.cellWidth - l;
    if (mirL < pad || mirR > ACTION_EXT_SPEC.cellWidth - pad) {
      return { valid: false, reason: `mirrored_bounds_clipped@${i}` };
    }
    if (entry.twoHanded && !f.offHand) {
      return { valid: false, reason: `missing_offhand@${i}` };
    }
    if (i === 15 && f.weaponVisible) {
      return { valid: false, reason: 'downed_bounce_must_hide_weapon@15' };
    }
  }
  return { valid: true, reason: null };
}

export interface LoadedSpriteSheet<T extends DecodableSheet = Texture> {
  readonly id: string;
  readonly url: string;
  readonly sheet: T;
  readonly frames: readonly T[];
  readonly spec: SheetGridSpec;
}

export interface LoadedStatusOverlay<T extends DecodableSheet = Texture> extends LoadedSpriteSheet<T> {
  readonly spec: StatusOverlaySpec;
}

export interface LoadedStatusBadges<T extends DecodableSheet = Texture> extends LoadedSpriteSheet<T> {
  readonly spec: StatusBadgesSpec;
  readonly byStatus: ReadonlyMap<string, T>;
}

export interface LoadedVfxSheet<T extends DecodableSheet = Texture> extends LoadedSpriteSheet<T> {
  readonly spec: VfxSheetSpec;
}

export interface LoadedFieldSheet<T extends DecodableSheet = Texture> extends LoadedSpriteSheet<T> {
  readonly spec: FieldSheetSpec;
}

export interface LoadedActionExtSheet<T extends DecodableSheet = Texture> {
  readonly job: ArtJob;
  readonly bodyUrl: string;
  readonly coatUrl: string;
  readonly bodySheet: T;
  readonly coatSheet: T;
  readonly entry: ActionExtJobEntry;
  readonly frames: readonly T[];
  readonly cuff: readonly T[];
  readonly palms: readonly T[];
  readonly grips: readonly (readonly [number, number])[];
  readonly offHands: readonly (readonly [number, number] | undefined)[];
}

export interface V34SheetLoaderOptions<T extends DecodableSheet> {
  readonly decode: (url: string) => Promise<T>;
  readonly prepareBody?: (job: ArtJob, original: T) => T;
  readonly sliceFrame?: (sheet: T, x: number, y: number, w: number, h: number) => T;
  readonly destroyFrame?: (frame: T) => void;
  readonly releaseUrl?: (url: string) => void;
  readonly setNearest?: (sheet: T) => void;
  readonly simplifiedEffects?: boolean;
  readonly statusManifest?: StatusOverlayManifest;
  readonly vfxManifest?: VfxSheetManifest;
  readonly actionExtManifest?: ActionExtManifest;
  readonly fieldManifest?: FieldSheetManifest;
  readonly resolvers?: {
    readonly statusOverlay?: (id: string, simplifiedEffects?: boolean) => string | undefined;
    readonly vfxSheet?: (id: string, simplifiedEffects?: boolean) => string | undefined;
    readonly actionExt?: (job: ArtJob, simplifiedEffects?: boolean) => { body: string; coat: string } | undefined;
    readonly fieldSheet?: (id: string, simplifiedEffects?: boolean) => string | undefined;
  };
}

export interface LoadedRound4Sheet<T> {
  readonly spec: Round4SheetSpec;
  readonly frames: readonly T[];
  readonly cuff: readonly T[];
  readonly palms: readonly T[];
}

export interface V34SheetLoaderDiagnostics {
  readonly generation: number;
  readonly disposed: boolean;
  readonly simplifiedEffects: boolean;
  readonly loadedStatusCount: number;
  readonly loadedVfxCount: number;
  readonly loadedActionExtCount: number;
  readonly loadedFieldCount: number;
  readonly failedCount: number;
  readonly inFlightCount: number;
  readonly staleDiscardedCount: number;
}

function defaultSetNearest<T extends DecodableSheet>(sheet: T): void {
  if (sheet.source && typeof sheet.source === 'object') {
    sheet.source.scaleMode = 'nearest';
  }
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Optional V34 sprite sheet loader with:
 * - Strict Zero-404 gating via `artRegistry.ts` resolvers & simplifiedEffects bypass.
 * - Decoded pixel-dimension validation against Manifest `cols*cellWidth x rows*cellHeight` before `nearest` setup.
 * - Atomic body+coat pairing for `action-ext` sheets.
 * - Per-batch failure caching (zero per-frame retries) & generation-guarded stale async callback disposal.
 */
export class V34SheetLoader<T extends DecodableSheet = Texture> {
  private readonly decode: (url: string) => Promise<T>;
  private readonly prepareBody?: (job: ArtJob, original: T) => T;
  private readonly sliceFrame?: (sheet: T, x: number, y: number, w: number, h: number) => T;
  private readonly destroyFrame?: (frame: T) => void;
  private readonly releaseUrl?: (url: string) => void;
  private readonly setNearest: (sheet: T) => void;
  private readonly statusManifest: StatusOverlayManifest;
  private readonly vfxManifest: VfxSheetManifest;
  private readonly actionExtManifest: ActionExtManifest;
  private readonly fieldManifest: FieldSheetManifest;
  private readonly resolveStatusUrlFn: (id: string, simplifiedEffects?: boolean) => string | undefined;
  private readonly resolveVfxUrlFn: (id: string, simplifiedEffects?: boolean) => string | undefined;
  private readonly resolveActionExtUrlsFn: (
    job: ArtJob,
    simplifiedEffects?: boolean,
  ) => { body: string; coat: string } | undefined;
  private readonly resolveFieldUrlFn: (id: string, simplifiedEffects?: boolean) => string | undefined;

  private simplified: boolean;
  private generation = 1;
  private disposed = false;
  private staleDiscardedCount = 0;

  private readonly statusOverlays = new Map<string, LoadedStatusOverlay<T>>();
  private statusBadges: LoadedStatusBadges<T> | null = null;
  private readonly vfxSheets = new Map<string, LoadedVfxSheet<T>>();
  private readonly actionExts = new Map<ArtJob, LoadedActionExtSheet<T>>();
  private readonly fieldSheets = new Map<string, LoadedFieldSheet<T>>();
  private readonly round4Sheets = new Map<string, LoadedRound4Sheet<T>>();

  private readonly failedKeys = new Set<string>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly ownedUrls = new Set<string>();
  private readonly createdFrames: T[] = [];

  constructor(options: V34SheetLoaderOptions<T>) {
    this.decode = options.decode;
    this.prepareBody = options.prepareBody;
    this.sliceFrame = options.sliceFrame;
    this.destroyFrame = options.destroyFrame;
    this.releaseUrl = options.releaseUrl;
    this.setNearest = options.setNearest ?? defaultSetNearest;
    this.simplified = Boolean(options.simplifiedEffects);
    this.statusManifest = options.statusManifest ?? STATUS_OVERLAY_MANIFEST;
    this.vfxManifest = options.vfxManifest ?? VFX_SHEET_MANIFEST;
    this.actionExtManifest = options.actionExtManifest ?? ACTION_EXT_MANIFEST;
    this.fieldManifest = options.fieldManifest ?? DEFAULT_FIELD_SHEET_MANIFEST;
    this.resolveStatusUrlFn = options.resolvers?.statusOverlay ?? resolveStatusOverlayUrl;
    this.resolveVfxUrlFn = options.resolvers?.vfxSheet ?? resolveVfxSheetUrl;
    this.resolveActionExtUrlsFn = options.resolvers?.actionExt ?? resolveActionExtUrls;
    this.resolveFieldUrlFn = options.resolvers?.fieldSheet ?? resolveFieldSheetUrl;
  }

  public get simplifiedEffects(): boolean {
    return this.simplified;
  }

  /** Readonly diagnostic list of currently owned optional sheet URLs (WS-5B §4). */
  public getOwnedUrls(): readonly string[] {
    return [...this.ownedUrls].sort();
  }

  public setSimplifiedEffects(enabled: boolean): void {
    this.simplified = Boolean(enabled);
  }

  public get currentGeneration(): number {
    return this.generation;
  }

  public get isDisposed(): boolean {
    return this.disposed;
  }

  public getStatusOverlay(id: string): LoadedStatusOverlay<T> | undefined {
    if (this.simplified || this.disposed) return undefined;
    return this.statusOverlays.get(id);
  }

  public getStatusBadges(): LoadedStatusBadges<T> | undefined {
    if (this.simplified || this.disposed) return undefined;
    return this.statusBadges ?? undefined;
  }

  public getVfxSheet(id: string): LoadedVfxSheet<T> | undefined {
    if (this.simplified || this.disposed) return undefined;
    return this.vfxSheets.get(id);
  }

  public getActionExt(job: ArtJob): LoadedActionExtSheet<T> | undefined {
    if (this.simplified || this.disposed) return undefined;
    return this.actionExts.get(job);
  }

  public getFieldSheet(id: string): LoadedFieldSheet<T> | undefined {
    if (this.simplified || this.disposed) return undefined;
    return this.fieldSheets.get(id);
  }

  public hasFailed(cacheKey: string): boolean {
    return this.failedKeys.has(cacheKey);
  }

  public getDiagnostics(): V34SheetLoaderDiagnostics {
    return {
      generation: this.generation,
      disposed: this.disposed,
      simplifiedEffects: this.simplified,
      loadedStatusCount: this.statusOverlays.size + (this.statusBadges ? 1 : 0),
      loadedVfxCount: this.vfxSheets.size,
      loadedActionExtCount: this.actionExts.size,
      loadedFieldCount: this.fieldSheets.size,
      failedCount: this.failedKeys.size,
      inFlightCount: this.inFlight.size,
      staleDiscardedCount: this.staleDiscardedCount,
    };
  }

  private sliceGrid(sheet: T, grid: SheetGridSpec, frameCount: number): T[] {
    if (!this.sliceFrame) {
      return Array.from({ length: frameCount }, () => sheet);
    }
    const frames: T[] = [];
    for (let i = 0; i < frameCount; i++) {
      const col = i % grid.cols;
      const row = Math.floor(i / grid.cols);
      const frame = this.sliceFrame(
        sheet,
        col * grid.cellWidth,
        row * grid.cellHeight,
        grid.cellWidth,
        grid.cellHeight,
      );
      this.createdFrames.push(frame);
      frames.push(frame);
    }
    return frames;
  }

  private isStale(gen: number): boolean {
    return this.disposed || gen !== this.generation;
  }

  private markDiscarded(urls: readonly string[]): void {
    this.staleDiscardedCount += 1;
    if (this.releaseUrl) {
      for (const u of urls) {
        if (!this.ownedUrls.has(u)) {
          this.releaseUrl(u);
        }
      }
    }
  }

  public async loadStatusOverlay(id: string): Promise<LoadedStatusOverlay<T> | undefined> {
    if (this.disposed || this.simplified) return undefined;
    const ready = this.statusOverlays.get(id);
    if (ready) return ready;

    const spec = getStatusOverlaySpec(id, this.statusManifest);
    const url = spec ? this.resolveStatusUrlFn(id, this.simplified) : undefined;
    if (!spec || !url) return undefined;

    const cacheKey = `status:${id}`;
    if (this.failedKeys.has(cacheKey)) return undefined;
    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending as Promise<LoadedStatusOverlay<T> | undefined>;

    const gen = this.generation;
    const task = (async (): Promise<LoadedStatusOverlay<T> | undefined> => {
      const sheet = await loadOptionalSheet(url, spec, this.decode);
      if (this.isStale(gen)) {
        if (sheet) this.markDiscarded([url]);
        return undefined;
      }
      if (!sheet) {
        this.failedKeys.add(cacheKey);
        return undefined;
      }
      this.setNearest(sheet);
      this.ownedUrls.add(url);
      const frames = this.sliceGrid(sheet, spec, spec.frameCount);
      const loaded: LoadedStatusOverlay<T> = { id, url, sheet, frames, spec };
      this.statusOverlays.set(id, loaded);
      return loaded;
    })();

    this.inFlight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      if (this.inFlight.get(cacheKey) === task) this.inFlight.delete(cacheKey);
    }
  }

  public async loadStatusBadges(): Promise<LoadedStatusBadges<T> | undefined> {
    if (this.disposed || this.simplified) return undefined;
    if (this.statusBadges) return this.statusBadges;

    const spec = this.statusManifest.badges;
    const url = this.resolveStatusUrlFn('status_badges', this.simplified);
    if (!spec || !url) return undefined;

    const cacheKey = 'status:status_badges';
    if (this.failedKeys.has(cacheKey)) return undefined;
    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending as Promise<LoadedStatusBadges<T> | undefined>;

    const gen = this.generation;
    const task = (async (): Promise<LoadedStatusBadges<T> | undefined> => {
      const sheet = await loadOptionalSheet(url, spec, this.decode);
      if (this.isStale(gen)) {
        if (sheet) this.markDiscarded([url]);
        return undefined;
      }
      if (!sheet) {
        this.failedKeys.add(cacheKey);
        return undefined;
      }
      this.setNearest(sheet);
      this.ownedUrls.add(url);
      const frames = this.sliceGrid(sheet, spec, spec.order.length);
      const byStatus = new Map<string, T>();
      spec.order.forEach((statusKey, idx) => {
        const frame = frames[idx];
        if (frame) byStatus.set(statusKey, frame);
      });
      const loaded: LoadedStatusBadges<T> = {
        id: 'status_badges',
        url,
        sheet,
        frames,
        spec,
        byStatus,
      };
      this.statusBadges = loaded;
      return loaded;
    })();

    this.inFlight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      if (this.inFlight.get(cacheKey) === task) this.inFlight.delete(cacheKey);
    }
  }

  public async loadVfxSheet(id: string): Promise<LoadedVfxSheet<T> | undefined> {
    if (this.disposed || this.simplified) return undefined;
    const ready = this.vfxSheets.get(id);
    if (ready) return ready;

    const spec = getVfxSheetSpec(id, this.vfxManifest);
    const url = spec ? this.resolveVfxUrlFn(id, this.simplified) : undefined;
    if (!spec || !url) return undefined;

    const cacheKey = `vfx:${id}`;
    if (this.failedKeys.has(cacheKey)) return undefined;
    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending as Promise<LoadedVfxSheet<T> | undefined>;

    const gen = this.generation;
    const task = (async (): Promise<LoadedVfxSheet<T> | undefined> => {
      const sheet = await loadOptionalSheet(url, spec, this.decode);
      if (this.isStale(gen)) {
        if (sheet) this.markDiscarded([url]);
        return undefined;
      }
      if (!sheet) {
        this.failedKeys.add(cacheKey);
        return undefined;
      }
      this.setNearest(sheet);
      this.ownedUrls.add(url);
      const frames = this.sliceGrid(sheet, spec, spec.frameCount);
      const loaded: LoadedVfxSheet<T> = { id, url, sheet, frames, spec };
      this.vfxSheets.set(id, loaded);
      return loaded;
    })();

    this.inFlight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      if (this.inFlight.get(cacheKey) === task) this.inFlight.delete(cacheKey);
    }
  }

  public async loadFieldSheet(id: string): Promise<LoadedFieldSheet<T> | undefined> {
    if (this.disposed || this.simplified) return undefined;
    const ready = this.fieldSheets.get(id);
    if (ready) return ready;

    const spec = getFieldSheetSpec(id, this.fieldManifest);
    const url = spec ? this.resolveFieldUrlFn(id, this.simplified) : undefined;
    if (!spec || !url) return undefined;

    const cacheKey = `field:${id}`;
    if (this.failedKeys.has(cacheKey)) return undefined;
    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending as Promise<LoadedFieldSheet<T> | undefined>;

    const gen = this.generation;
    const task = (async (): Promise<LoadedFieldSheet<T> | undefined> => {
      const sheet = await loadOptionalSheet(url, spec, this.decode);
      if (this.isStale(gen)) {
        if (sheet) this.markDiscarded([url]);
        return undefined;
      }
      if (!sheet) {
        this.failedKeys.add(cacheKey);
        return undefined;
      }
      this.setNearest(sheet);
      this.ownedUrls.add(url);
      const frames = this.sliceGrid(sheet, spec, spec.frameCount);
      const loaded: LoadedFieldSheet<T> = { id, url, sheet, frames, spec };
      this.fieldSheets.set(id, loaded);
      return loaded;
    })();

    this.inFlight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      if (this.inFlight.get(cacheKey) === task) this.inFlight.delete(cacheKey);
    }
  }

  /**
   * Atomically loads and verifies `action-ext/<job>.webp` AND `action-ext/<job>-coat.webp`.
   * Both textures AND socket geometry must pass before enabling; partial failure cleans up cleanly.
   */
  public async loadActionExt(job: ArtJob): Promise<LoadedActionExtSheet<T> | undefined> {
    if (this.disposed || this.simplified) return undefined;
    const ready = this.actionExts.get(job);
    if (ready) return ready;

    const entry = getActionExtEntry(job, this.actionExtManifest);
    const urls = entry ? this.resolveActionExtUrlsFn(job, this.simplified) : undefined;
    if (!entry || !urls) return undefined;

    const cacheKey = `actionExt:${job}`;
    if (this.failedKeys.has(cacheKey)) return undefined;

    const validation = validateActionExtJobEntry(entry);
    if (!validation.valid) {
      this.failedKeys.add(cacheKey);
      return undefined;
    }

    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending as Promise<LoadedActionExtSheet<T> | undefined>;

    const gen = this.generation;
    const grid: SheetGridSpec = {
      cols: this.actionExtManifest.cols,
      rows: this.actionExtManifest.rows,
      cellWidth: this.actionExtManifest.cellWidth,
      cellHeight: this.actionExtManifest.cellHeight,
    };

    const task = (async (): Promise<LoadedActionExtSheet<T> | undefined> => {
      const [body, coatSheet] = await Promise.all([
        loadOptionalSheet(urls.body, grid, this.decode),
        loadOptionalSheet(urls.coat, grid, this.decode),
      ]);
      if (this.isStale(gen)) {
        const toRelease: string[] = [];
        if (body) toRelease.push(urls.body);
        if (coatSheet) toRelease.push(urls.coat);
        if (toRelease.length > 0) this.markDiscarded(toRelease);
        return undefined;
      }
      if (!body || !coatSheet) {
        if (body && this.releaseUrl && !this.ownedUrls.has(urls.body)) this.releaseUrl(urls.body);
        if (coatSheet && this.releaseUrl && !this.ownedUrls.has(urls.coat)) this.releaseUrl(urls.coat);
        this.failedKeys.add(cacheKey);
        return undefined;
      }

      const bodySheet = this.prepareBody?.(job, body) ?? body;
      this.setNearest(bodySheet);
      this.setNearest(coatSheet);
      this.ownedUrls.add(urls.body);
      this.ownedUrls.add(urls.coat);

      const frames = this.sliceGrid(bodySheet, grid, ACTION_EXT_SPEC.frameCount);
      const cuff = this.sliceGrid(coatSheet, grid, ACTION_EXT_SPEC.frameCount);
      const palms: T[] = [];
      for (let i = 0; i < entry.frames.length; i++) {
        const f = entry.frames[i]!;
        if (!this.sliceFrame) {
          palms.push(bodySheet);
          continue;
        }
        const col = i % grid.cols;
        const row = Math.floor(i / grid.cols);
        const px = col * grid.cellWidth + clampInt(f.foot[0] + f.grip[0] - 4, 0, grid.cellWidth - 9);
        const py = row * grid.cellHeight + clampInt(f.foot[1] + f.grip[1] - 4, 0, grid.cellHeight - 9);
        const palm = this.sliceFrame(bodySheet, px, py, 9, 9);
        this.createdFrames.push(palm);
        palms.push(palm);
      }

      const loaded: LoadedActionExtSheet<T> = {
        job,
        bodyUrl: urls.body,
        coatUrl: urls.coat,
        bodySheet,
        coatSheet,
        entry,
        frames,
        cuff,
        palms,
        grips: entry.frames.map((f) => f.grip),
        offHands: entry.frames.map((f) => f.offHand),
      };
      // Release the privately owned atlas after all its body and palm subtextures.
      if (bodySheet !== body) this.createdFrames.push(bodySheet);
      this.actionExts.set(job, loaded);
      return loaded;
    })();

    this.inFlight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      if (this.inFlight.get(cacheKey) === task) this.inFlight.delete(cacheKey);
    }
  }

  /** Trigger-only art. The base pose stays in use until both layers have been validated. */
  public round4(id: string): LoadedRound4Sheet<T> | undefined {
    if (this.disposed || this.simplified) return;
    const key = apparitionSheetId(id);
    const ready = this.round4Sheets.get(key);
    if (!ready && getRound4SheetSpec(key) && !this.inFlight.has('r4:'+key) && !this.failedKeys.has('r4:'+key)) {
      void this.loadRound4Sheet(key);
    }
    return ready;
  }

  public async loadRound4Sheet(id: string): Promise<LoadedRound4Sheet<T> | undefined> {
    if (this.disposed || this.simplified) return;
    const key = apparitionSheetId(id);
    const cacheKey = 'r4:'+key;
    const spec = getRound4SheetSpec(key);
    if (!spec || this.failedKeys.has(cacheKey)) return;
    const cached = this.round4Sheets.get(key);
    if (cached) return cached;
    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending as Promise<LoadedRound4Sheet<T> | undefined>;
    const gen = this.generation;
    const urls = ['/'+spec.sheet];
    if (spec.coatSheet) urls.push('/'+spec.coatSheet);
    const task = (async () => {
      const sheets = await Promise.all(urls.map(url => loadOptionalSheet(url, spec, this.decode)));
      if (this.isStale(gen)) {
        this.markDiscarded(urls);
        return;
      }
      const [body, coat] = sheets;
      if (!body || (spec.coatSheet && !coat)) {
        for (const url of urls) if (!this.ownedUrls.has(url)) this.releaseUrl?.(url);
        this.failedKeys.add(cacheKey);
        return;
      }
      this.setNearest(body);
      if (coat) this.setNearest(coat);
      for (const url of urls) this.ownedUrls.add(url);
      const frames = this.sliceGrid(body, spec, spec.frameCount);
      const cuff = coat ? this.sliceGrid(coat, spec, spec.frameCount) : [];
      const palms: T[] = [];
      for (const pose of spec.frames ?? []) {
        if (!pose.grip || !pose.weaponVisible || !this.sliceFrame) continue;
        const x = pose.index % spec.cols * spec.cellWidth + pose.foot[0] + pose.grip[0] - 4;
        const y = Math.floor(pose.index / spec.cols) * spec.cellHeight + pose.foot[1] + pose.grip[1] - 4;
        const palm = this.sliceFrame(body, x, y, 9, 9);
        this.createdFrames.push(palm);
        palms[pose.index] = palm;
      }
      const loaded = {spec, frames, cuff, palms};
      this.round4Sheets.set(key, loaded);
      return loaded;
    })();
    this.inFlight.set(cacheKey, task);
    try {
      return await task;
    } finally {
      if (this.inFlight.get(cacheKey) === task) this.inFlight.delete(cacheKey);
    }
  }

  /** Fire-and-forget convenience preload for a combat session (never throws). */
  public preloadCombatBasics(
    job: ArtJob,
    vfxIds: readonly string[] = [],
    opts?: { statusIds?: readonly string[]; fieldIds?: readonly string[]; deferPoses?: boolean },
  ): void {
    if (this.disposed || this.simplified) return;
    void this.loadStatusBadges();
    const statusList = opts?.statusIds ?? Object.keys(this.statusManifest.overlays);
    for (const id of statusList) {
      void this.loadStatusOverlay(id);
    }
    // A new registry entry must never change the common preload set.
    const fieldList = opts?.fieldIds ?? BASE_FIELD_SHEETS;
    for (const id of fieldList) {
      void this.loadFieldSheet(id);
    }
    if (!opts?.deferPoses) void this.loadActionExt(job);
    for (const id of vfxIds) {
      void this.loadVfxSheet(id);
    }
  }

  /**
   * Bump generation and clear cached sheets/failures (call on class switch or room transition).
   * In-flight promises from older generations are discarded automatically when they settle.
   */
  public resetBatch(): void {
    this.generation += 1;
    this.inFlight.clear();
    this.failedKeys.clear();
    this.statusOverlays.clear();
    this.statusBadges = null;
    this.vfxSheets.clear();
    this.actionExts.clear();
    this.fieldSheets.clear();
    this.round4Sheets.clear();
    this.destroyCreatedFrames();
    this.releaseOwnedUrls();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.generation += 1;
    this.inFlight.clear();
    this.failedKeys.clear();
    this.statusOverlays.clear();
    this.statusBadges = null;
    this.vfxSheets.clear();
    this.actionExts.clear();
    this.fieldSheets.clear();
    this.round4Sheets.clear();
    this.destroyCreatedFrames();
    this.releaseOwnedUrls();
  }

  private destroyCreatedFrames(): void {
    if (this.destroyFrame) {
      for (const frame of this.createdFrames) {
        this.destroyFrame(frame);
      }
    }
    this.createdFrames.length = 0;
  }

  private releaseOwnedUrls(): void {
    if (this.releaseUrl) {
      for (const url of this.ownedUrls) {
        this.releaseUrl(url);
      }
    }
    this.ownedUrls.clear();
  }
}

export function createPixiV34SheetLoader(
  options: {
    readonly simplifiedEffects?: boolean;
    readonly decode?: (url: string) => Promise<Texture>;
    readonly releaseUrl?: (url: string) => void;
    readonly statusManifest?: StatusOverlayManifest;
    readonly vfxManifest?: VfxSheetManifest;
    readonly actionExtManifest?: ActionExtManifest;
    readonly fieldManifest?: FieldSheetManifest;
  } = {},
): V34SheetLoader<Texture> {
  return new V34SheetLoader<Texture>({
    decode: options.decode ?? ((url: string) => Assets.load<Texture>(url)),
    sliceFrame: (sheet, x, y, w, h) =>
      new Texture({ source: sheet.source, frame: new Rectangle(x, y, w, h) }),
    destroyFrame: (frame) => {
      if (!frame.destroyed) frame.destroy(false);
    },
    releaseUrl: options.releaseUrl,
    simplifiedEffects: options.simplifiedEffects,
    statusManifest: options.statusManifest,
    vfxManifest: options.vfxManifest,
    actionExtManifest: options.actionExtManifest,
    fieldManifest: options.fieldManifest,
  });
}
