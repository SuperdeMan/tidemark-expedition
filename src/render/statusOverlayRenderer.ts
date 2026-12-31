import { Container, Graphics, Sprite, Text, TextStyle, type Texture } from 'pixi.js';
import type { ActionState, Facing, StatusType } from '@core/types';
import { clamp } from '@core/physics';
import type { PalettePresetId } from './paletteLut';
import { STATUS_VISUAL_CATALOG, type StatusVisualCategory, type StatusVisualSpec } from './statusVisuals';
import {
  getStatusBadgeIndex,
  getStatusOverlaySpec,
  type StatusOverlaySpec,
  type V34SheetLoader,
} from './v34SheetLoader';

export type V34StatusType = StatusType | 'confusion';

export const ALL_THIRTEEN_STATUS_TYPES: readonly V34StatusType[] = Object.freeze([
  'bleeding',
  'poison',
  'burn',
  'electrocution',
  'freeze',
  'stun',
  'petrify',
  'sleep',
  'immobilize',
  'blind',
  'slow',
  'curse',
  'confusion',
]);

export interface V34StatusVisualSpec {
  readonly type: V34StatusType;
  readonly label: string;
  readonly glyph: string;
  readonly category: StatusVisualCategory;
  readonly priority: number;
  readonly primaryColor: number;
  readonly accentColor: number;
  readonly neverOccludesCriticalOverlay: true;
}

const CONFUSION_SPEC: V34StatusVisualSpec = Object.freeze({
  type: 'confusion',
  label: '混乱',
  glyph: '?',
  category: 'debuff_icon',
  priority: 35,
  primaryColor: 0xe866d9,
  accentColor: 0xa6ff66,
  neverOccludesCriticalOverlay: true,
});

export function getV34StatusVisualSpec(type: V34StatusType): V34StatusVisualSpec {
  if (type === 'confusion') return CONFUSION_SPEC;
  return STATUS_VISUAL_CATALOG[type] as StatusVisualSpec;
}

export interface V34StatusInstanceInput {
  readonly type: V34StatusType;
  readonly remainingTicks: number;
  readonly stacks?: number;
  readonly remainingTriggers?: number;
  readonly translatedFrom?: StatusType;
  readonly frozenAtTick?: number;
  readonly frozenFacing?: Facing;
  readonly frozenSourceState?: ActionState;
  readonly freezeHitCount?: number;
  readonly freezeBreakThreshold?: number;
  readonly struggleHint?: string;
}

export interface StatusOverlayRenderContext {
  readonly entityUid: number | string;
  readonly tick: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly hurtboxHalfW: number;
  readonly hurtboxHeight: number;
  readonly statuses: readonly V34StatusInstanceInput[];
  readonly criticalTellActive?: boolean;
  readonly simplifiedEffects?: boolean;
  readonly highContrast?: boolean;
  readonly lastStrugglePulseTick?: number;
  readonly isPlayer?: boolean;
  readonly reduceShake?: boolean;
}

export interface FrozenVisualLockSnapshot<T = Texture> {
  readonly sessionKey: string;
  readonly entityUid: number | string;
  readonly statusType: 'freeze' | 'petrify';
  readonly frozenAtTick: number;
  readonly facing: Facing;
  readonly capturedTick: number;
  readonly bodyTexture?: T;
  readonly coatTexture?: T;
  readonly palmTexture?: T;
  readonly weaponTexture?: T;
  readonly weaponVisible?: boolean;
  readonly weaponRotation?: number;
  readonly weaponX?: number;
  readonly weaponY?: number;
  readonly bodyRotation?: number;
  readonly poseFrameIndex?: number;
}

/**
 * Pure render-side visual pose lock cache for `freeze` & `petrify`.
 * Keyed strictly by `(sessionKey, entityUid, frozenAtTick)` so duration refreshes keep
 * the original frozen frame while thaw, death, target change, room exit, or art swap clear it cleanly.
 */
export class FrozenVisualLockCache<T = Texture> {
  private readonly locks = new Map<string, FrozenVisualLockSnapshot<T>>();

  private keyOf(sessionKey: string, entityUid: number | string): string {
    return `${sessionKey}::${String(entityUid)}`;
  }

  public get size(): number {
    return this.locks.size;
  }

  public get(sessionKey: string, entityUid: number | string): FrozenVisualLockSnapshot<T> | undefined {
    return this.locks.get(this.keyOf(sessionKey, entityUid));
  }

  public acquireOrCapture(
    snapshot: FrozenVisualLockSnapshot<T>,
  ): FrozenVisualLockSnapshot<T> {
    const key = this.keyOf(snapshot.sessionKey, snapshot.entityUid);
    const existing = this.locks.get(key);
    if (
      existing &&
      existing.statusType === snapshot.statusType &&
      existing.frozenAtTick === snapshot.frozenAtTick
    ) {
      return existing;
    }
    this.locks.set(key, snapshot);
    return snapshot;
  }

  public release(sessionKey: string, entityUid: number | string): boolean {
    return this.locks.delete(this.keyOf(sessionKey, entityUid));
  }

  public clearSession(sessionKey: string): void {
    const prefix = `${sessionKey}::`;
    for (const key of this.locks.keys()) {
      if (key.startsWith(prefix)) {
        this.locks.delete(key);
      }
    }
  }

  public clearAll(): void {
    this.locks.clear();
  }
}

export interface ResolvedV34StatusEntry {
  readonly spec: V34StatusVisualSpec;
  readonly instance: V34StatusInstanceInput;
  readonly remainingTicks: number;
  readonly stacks: number;
  readonly remainingTriggers: number;
  readonly translatedFrom?: StatusType;
  readonly badgeIndex: number;
}

export interface ResolvedV34StatusStack {
  readonly primaryHardCc: ResolvedV34StatusEntry | null;
  readonly activeDots: readonly ResolvedV34StatusEntry[];
  readonly activeDebuffs: readonly ResolvedV34StatusEntry[];
  readonly allEntries: readonly ResolvedV34StatusEntry[];
  readonly effectiveLutPreset: PalettePresetId;
  readonly struggleHint: string | null;
}

/**
 * Pure 13-status resolver supporting mechanical `translatedFrom`, stack/trigger aggregation,
 * hard-CC precedence, and key-based badge indexing.
 */
export function resolveV34StatusStack(
  statuses: readonly V34StatusInstanceInput[],
): ResolvedV34StatusStack {
  const active = statuses.filter((s) => s.remainingTicks > 0);
  if (active.length === 0) {
    return {
      primaryHardCc: null,
      activeDots: [],
      activeDebuffs: [],
      allEntries: [],
      effectiveLutPreset: 'normal',
      struggleHint: null,
    };
  }

  const byType = new Map<V34StatusType, ResolvedV34StatusEntry>();
  let struggleHint: string | null = null;

  for (const s of active) {
    const spec = getV34StatusVisualSpec(s.type);
    const prev = byType.get(s.type);
    const stacks = Math.max(1, s.stacks ?? 1);
    const triggers = Math.max(0, s.remainingTriggers ?? 0);
    if (!struggleHint && s.struggleHint) struggleHint = s.struggleHint;
    if (!prev) {
      byType.set(s.type, {
        spec,
        instance: s,
        remainingTicks: s.remainingTicks,
        stacks,
        remainingTriggers: triggers,
        translatedFrom: s.translatedFrom,
        badgeIndex: getStatusBadgeIndex(s.type),
      });
    } else {
      // Multi-instance poison stacks add up; single-instance statuses take max remaining/stacks.
      const combinedStacks = s.type === 'poison' ? prev.stacks + stacks : Math.max(prev.stacks, stacks);
      byType.set(s.type, {
        spec,
        instance: s.remainingTicks >= prev.remainingTicks ? s : prev.instance,
        remainingTicks: Math.max(prev.remainingTicks, s.remainingTicks),
        stacks: combinedStacks,
        remainingTriggers: Math.max(prev.remainingTriggers, triggers),
        translatedFrom: prev.translatedFrom ?? s.translatedFrom,
        badgeIndex: prev.badgeIndex,
      });
    }
  }

  let primaryHardCc: ResolvedV34StatusEntry | null = null;
  const activeDots: ResolvedV34StatusEntry[] = [];
  const activeDebuffs: ResolvedV34StatusEntry[] = [];
  const allEntries: ResolvedV34StatusEntry[] = [];

  for (const entry of byType.values()) {
    allEntries.push(entry);
    if (entry.spec.category === 'hard_cc_outline') {
      if (!primaryHardCc || entry.spec.priority > primaryHardCc.spec.priority) {
        primaryHardCc = entry;
      }
    } else if (entry.spec.category === 'dot_particles') {
      activeDots.push(entry);
    } else {
      activeDebuffs.push(entry);
    }
  }

  activeDots.sort((a, b) => b.spec.priority - a.spec.priority);
  activeDebuffs.sort((a, b) => b.spec.priority - a.spec.priority);
  allEntries.sort((a, b) => b.spec.priority - a.spec.priority);

  let effectiveLutPreset: PalettePresetId = 'normal';
  if (byType.has('freeze')) effectiveLutPreset = 'status_freeze';
  else if (byType.has('petrify')) effectiveLutPreset = 'status_petrify';
  else if (byType.has('burn')) effectiveLutPreset = 'status_burn';
  else if (byType.has('poison') && byType.get('poison')?.translatedFrom !== 'poison') effectiveLutPreset = 'status_poison';
  else if (byType.has('curse')) effectiveLutPreset = 'status_curse';

  return {
    primaryHardCc,
    activeDots,
    activeDebuffs,
    allEntries,
    effectiveLutPreset,
    struggleHint,
  };
}

/**
 * Logic-driven ice cage frame selector (framePeriodTicks === 0 -> never divide by 0!).
 * 0: initial freeze condensation; 1: intact ice block; 2: stage-1 cracks; 3: stage-2 deep cracks.
 */
export function resolveFreezeCageFrameIndex(
  instance: Pick<V34StatusInstanceInput, 'frozenAtTick' | 'freezeHitCount' | 'freezeBreakThreshold'>,
  tick: number,
): 0 | 1 | 2 | 3 {
  const hits = Math.max(0, instance.freezeHitCount ?? 0);
  const threshold = Math.max(1, instance.freezeBreakThreshold ?? 5);
  const age = instance.frozenAtTick !== undefined ? Math.max(0, tick - instance.frozenAtTick) : 6;
  if (hits === 0 && age < 6) return 0;
  const ratio = clamp(hits / threshold, 0, 1);
  if (ratio >= 0.7) return 3;
  if (ratio >= 0.34) return 2;
  return 1;
}

/**
 * Safe frame index selector for any status overlay spec.
 * Guarantees ZERO division-by-zero when `spec.framePeriodTicks <= 0`.
 */
export function resolveOverlayFrameIndex(
  spec: Pick<StatusOverlaySpec, 'frameCount' | 'framePeriodTicks'>,
  ageTicks: number,
  logicFrameOverride?: number,
): number {
  const maxIdx = Math.max(0, spec.frameCount - 1);
  if (spec.framePeriodTicks <= 0) {
    return clamp(Math.round(logicFrameOverride ?? 0), 0, maxIdx);
  }
  return Math.floor(Math.max(0, ageTicks) / spec.framePeriodTicks) % Math.max(1, spec.frameCount);
}

export function computeStatusOverlayAlpha(
  baseAlpha: number,
  criticalTellActive = false,
  maxAlphaDuringCritical = 0.35,
): number {
  const clamped = clamp(baseAlpha, 0, 1);
  return criticalTellActive ? Math.min(clamped, clamp(maxAlphaDuringCritical, 0, 0.35)) : clamped;
}

export function computeStatusTrembleDx(
  tick: number,
  lastStrugglePulseTick: number | undefined,
  reduceShake = false,
): number {
  if (reduceShake || lastStrugglePulseTick === undefined) return 0;
  const age = tick - lastStrugglePulseTick;
  if (age < 0 || age >= 4) return 0;
  return age % 2 === 0 ? 2 : -2;
}

export interface ShatterReactionVisualEvent {
  readonly tick: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vfxType?: string;
  readonly radiusPx?: number;
}

interface ActiveShatterBurst {
  readonly createdTick: number;
  readonly durationTicks: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly kind: 'ice_fire_melt' | 'fire_melt' | 'heavy_shatter';
  readonly radiusPx: number;
  readonly sprite?: Sprite;
}

const COUNTER_TEXT_STYLE = new TextStyle({
  fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
  fontSize: 10,
  fontWeight: 'bold',
  fill: '#FFF8D6',
  stroke: { color: '#140F1A', width: 2.5 },
});

const STRUGGLE_TEXT_STYLE = new TextStyle({
  fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
  fontSize: 11,
  fontWeight: 'bold',
  fill: '#FFE875',
  stroke: { color: '#1A0D1F', width: 3 },
});

const MAX_OVERHEAD_BADGES = 5;

/**
 * Per-entity V34 13-status visual renderer.
 * - Uses delivered VP8L status sheets & badge atlas when loaded & `!simplifiedEffects`.
 * - Falls back cleanly to rich, distinct procedural Pixi `Graphics` for every status + mechanical variant.
 * - Caps all overlay alpha to `<= 0.35` whenever `criticalTellActive` is true.
 */
export class StatusOverlayRenderer {
  public readonly root = new Container();
  private readonly backGfx = new Graphics();
  private readonly frontGfx = new Graphics();
  private readonly primarySprite = new Sprite();
  private readonly dotSprite = new Sprite();
  private readonly overheadSprite = new Sprite();
  private readonly badgeSprites: Sprite[] = [];
  private readonly badgeCounters: Text[] = [];
  private readonly struggleText: Text;

  constructor(private loader?: V34SheetLoader<Texture>) {
    this.primarySprite.visible = false;
    this.dotSprite.visible = false;
    this.overheadSprite.visible = false;

    this.root.addChild(
      this.backGfx,
      this.primarySprite,
      this.dotSprite,
      this.frontGfx,
      this.overheadSprite,
    );

    for (let i = 0; i < MAX_OVERHEAD_BADGES; i++) {
      const spr = new Sprite();
      spr.anchor.set(0.5);
      spr.visible = false;
      this.badgeSprites.push(spr);
      this.root.addChild(spr);

      const txt = new Text({ text: '', style: COUNTER_TEXT_STYLE });
      txt.anchor.set(0.5, 1);
      txt.visible = false;
      this.badgeCounters.push(txt);
      this.root.addChild(txt);
    }

    this.struggleText = new Text({ text: '', style: STRUGGLE_TEXT_STYLE });
    this.struggleText.anchor.set(0.5, 1);
    this.struggleText.visible = false;
    this.root.addChild(this.struggleText);
  }

  public setSheetLoader(loader?: V34SheetLoader<Texture>): void {
    this.loader = loader;
  }

  private showOverlay(
    sprite: Sprite, key: string, ctx: StatusOverlayRenderContext,
    x: number, y: number, sx: number, sy: number, opacity: number, stage?: number,
  ): boolean {
    if (ctx.simplifiedEffects) return false;
    const sheet = this.loader?.getStatusOverlay(key);
    if (!sheet) {
      void this.loader?.loadStatusOverlay(key);
      return false;
    }
    const { spec, frames } = sheet;
    sprite.texture = frames[resolveOverlayFrameIndex(spec, ctx.tick, stage)]!;
    sprite.anchor.set(...spec.anchor);
    sprite.position.set(x, y);
    sprite.scale.set(sx, sy);
    sprite.blendMode = spec.blendMode;
    sprite.alpha = computeStatusOverlayAlpha(opacity, ctx.criticalTellActive, spec.maxAlphaDuringCritical);
    sprite.visible = true;
    return true;
  }

  public hide(): void {
    this.backGfx.clear();
    this.frontGfx.clear();
    this.primarySprite.visible = false;
    this.dotSprite.visible = false;
    this.overheadSprite.visible = false;
    for (const s of this.badgeSprites) s.visible = false;
    for (const t of this.badgeCounters) t.visible = false;
    this.struggleText.visible = false;
    this.root.visible = false;
  }

  public sync(ctx: StatusOverlayRenderContext): ResolvedV34StatusStack {
    const stack = resolveV34StatusStack(ctx.statuses);
    if (stack.allEntries.length === 0) {
      this.hide();
      return stack;
    }

    this.root.visible = true;
    this.backGfx.clear();
    this.frontGfx.clear();
    this.primarySprite.visible = false;
    this.dotSprite.visible = false;
    this.overheadSprite.visible = false;
    for (const s of this.badgeSprites) s.visible = false;
    for (const t of this.badgeCounters) t.visible = false;
    this.struggleText.visible = false;

    const quiet = Boolean(ctx.simplifiedEffects);
    const critical = Boolean(ctx.criticalTellActive);
    const trembleDx = computeStatusTrembleDx(ctx.tick, ctx.lastStrugglePulseTick, ctx.reduceShake);
    const cx = ctx.x + trembleDx;
    const footY = ctx.y - ctx.z;
    const hw = Math.max(20, ctx.hurtboxHalfW);
    const h = Math.max(44, ctx.hurtboxHeight);
    const bodyMidY = footY - h * 0.5;

    // 1. Primary Hard-CC overlay (freeze / petrify / stun / sleep / immobilize)
    if (stack.primaryHardCc) {
      const hard = stack.primaryHardCc;
      const type = hard.spec.type;
      if (type === 'freeze') {
        const frameIdx = resolveFreezeCageFrameIndex(hard.instance, ctx.tick);
        const sheet = !quiet ? this.loader?.getStatusOverlay('freeze_cage') : undefined;
        if (!quiet && !sheet) void this.loader?.loadStatusOverlay('freeze_cage');
        if (!quiet && !this.loader?.getStatusOverlay('freeze_shatter')) {
          void this.loader?.loadStatusOverlay('freeze_shatter');
        }
        const spec = sheet?.spec ?? getStatusOverlaySpec('freeze_cage');
        const alpha = computeStatusOverlayAlpha(0.92, critical, spec?.maxAlphaDuringCritical ?? 0.35);
        if (sheet && sheet.frames[frameIdx]) {
          this.primarySprite.texture = sheet.frames[frameIdx]!;
          this.primarySprite.anchor.set(sheet.spec.anchor[0], sheet.spec.anchor[1]);
          this.primarySprite.position.set(cx, footY + 4);
          const scaleX = Math.max(0.75, (hw * 2.5) / sheet.spec.cellWidth);
          const scaleY = Math.max(0.75, (h * 1.24) / sheet.spec.cellHeight);
          this.primarySprite.scale.set(scaleX, scaleY);
          this.primarySprite.blendMode = sheet.spec.blendMode;
          this.primarySprite.alpha = alpha;
          this.primarySprite.visible = true;
        } else {
          this.drawProceduralIceCage(cx, footY, hw, h, frameIdx, alpha);
        }
      } else if (type === 'petrify') {
        const hits = hard.instance.freezeHitCount ?? 0;
        const thresh = Math.max(1, hard.instance.freezeBreakThreshold ?? 5);
        // Petrify normally receives no freeze hits. Let a timed shell form hairline cracks too.
        const stage = hard.remainingTicks <= 4 ? 3 : hits / thresh >= 0.66 || hard.remainingTicks <= 30 ? 2
          : hits > 0 || hard.remainingTicks <= 90 ? 1 : 0;
        const alpha = computeStatusOverlayAlpha(0.88, critical, 0.35);
        if (!this.showOverlay(this.primarySprite, 'petrify_shell', ctx, cx, footY + 3,
          Math.max(.75, hw * 2.5 / 128), Math.max(.75, h * 1.24 / 128), alpha, stage)) {
          this.drawProceduralPetrifyShell(cx, footY, hw, h, stage === 3 ? 2 : stage, alpha);
        }
      } else if (type === 'stun') {
        const sheet = !quiet ? this.loader?.getStatusOverlay('stun_stars') : undefined;
        if (!quiet && !sheet) void this.loader?.loadStatusOverlay('stun_stars');
        const alpha = computeStatusOverlayAlpha(0.95, critical, 0.35);
        if (sheet) {
          const idx = resolveOverlayFrameIndex(sheet.spec, ctx.tick);
          this.overheadSprite.texture = sheet.frames[idx]!;
          this.overheadSprite.anchor.set(sheet.spec.anchor[0], sheet.spec.anchor[1]);
          this.overheadSprite.position.set(cx, footY - h - 2);
          this.overheadSprite.scale.set(Math.max(0.65, hw / 36));
          this.overheadSprite.blendMode = sheet.spec.blendMode;
          this.overheadSprite.alpha = alpha;
          this.overheadSprite.visible = true;
        } else {
          this.drawProceduralStunStars(cx, footY - h - 10, Math.max(20, hw * 0.72), ctx.tick, alpha);
        }
      } else if (type === 'sleep') {
        const alpha = computeStatusOverlayAlpha(0.88, critical, 0.35);
        if (!this.showOverlay(this.overheadSprite, 'sleep_zzz', ctx, cx, footY - h - 6, .8, .8, alpha)) {
          this.drawProceduralSleepZzz(cx, footY - h - 6, ctx.tick, alpha);
        }
      } else if (type === 'immobilize') {
        const alpha = computeStatusOverlayAlpha(0.9, critical, 0.35);
        if (!this.showOverlay(this.primarySprite, 'immobilize_chains', ctx, cx, footY,
          Math.max(.75, hw / 34), h / 112, alpha)) {
          this.drawProceduralImmobilizeChains(cx, footY, hw, h, ctx.tick, alpha);
        }
      }
    }

    // 2. DoT particle/overlay visuals (electrocution / bleeding / burn / poison + mechanical variants)
    let dotSpriteUsed = false;
    for (const dot of stack.activeDots) {
      const type = dot.spec.type;
      const alpha = computeStatusOverlayAlpha(0.9, critical, 0.35);
      const isMechBleed = type === 'bleeding' && dot.translatedFrom === 'bleeding';
      const isMechPoison = type === 'poison' && dot.translatedFrom === 'poison';

      const sheetKey = type === 'electrocution' ? 'electrocution_arc'
        : type === 'bleeding' ? (isMechBleed ? 'oil_leak' : 'bleeding_drop')
        : type === 'poison' ? (isMechPoison ? 'spark_crack' : 'poison_bubble')
        : type === 'burn' ? 'burn_flame' : null;
      const scale = Math.max(.68, h * (isMechPoison || isMechBleed ? 1.42 : 1.08) / 128);
      if (!dotSpriteUsed && sheetKey && this.showOverlay(this.dotSprite, sheetKey, ctx, cx,
        type === 'burn' ? footY + 4 : bodyMidY, scale, scale, alpha)) {
        dotSpriteUsed = true;
        continue;
      }

      if (type === 'electrocution') {
        this.drawProceduralElectrocution(cx, bodyMidY, hw, h, ctx.tick, alpha, quiet);
      } else if (type === 'bleeding') {
        this.drawProceduralBleeding(cx, bodyMidY, hw, h, dot.stacks, ctx.tick, alpha, isMechBleed, quiet);
      } else if (type === 'burn') {
        this.drawProceduralBurn(cx, footY, hw, h, ctx.tick, alpha, quiet);
      } else if (type === 'poison') {
        this.drawProceduralPoison(cx, bodyMidY, hw, h, ctx.tick, alpha, isMechPoison, quiet);
      }
    }

    // 3. Debuffs (blind / slow / curse / confusion)
    for (const debuff of stack.activeDebuffs) {
      const type = debuff.spec.type;
      const alpha = computeStatusOverlayAlpha(0.86, critical, 0.35);
      if (type === 'confusion') {
        if (this.overheadSprite.visible ||
            !this.showOverlay(this.overheadSprite, 'confusion_swirl', ctx, cx, footY - h - 4, .8, .8, alpha)) {
          this.drawProceduralConfusion(cx, footY - h - 10, ctx.tick, alpha);
        }
      } else if (type === 'slow') {
        this.backGfx
          .ellipse(cx, ctx.y, hw + 10, 10)
          .stroke({ color: 0x6aa6ff, width: 2, alpha: alpha * 0.8 });
        if (!quiet) {
          const drop = (ctx.tick % 24) / 24;
          for (const side of [-1, 1]) {
            const ax = cx + side * (hw * 0.72);
            const ay = bodyMidY - 12 + drop * 28;
            this.frontGfx
              .moveTo(ax - 4, ay - 3)
              .lineTo(ax, ay + 3)
              .lineTo(ax + 4, ay - 3)
              .stroke({ color: 0xc2dbff, width: 1.8, alpha: alpha * (1 - drop) });
          }
        }
      } else if (type === 'curse') {
        this.backGfx
          .ellipse(cx, ctx.y, hw + 12, 11)
          .stroke({ color: 0xb166ff, width: 2.1, alpha: alpha * 0.8 });
        if (!quiet) {
          const a = -ctx.tick * 0.06;
          for (let i = 0; i < 3; i++) {
            const ang = a + (i * Math.PI * 2) / 3;
            const rx = cx + Math.cos(ang) * (hw + 6);
            const ry = bodyMidY + Math.sin(ang) * 16;
            this.frontGfx
              .poly([rx, ry - 5, rx + 4, ry, rx, ry + 5, rx - 4, ry])
              .fill({ color: 0xe3c2ff, alpha: alpha * 0.75 });
          }
        }
      } else if (type === 'blind' && !ctx.isPlayer) {
        this.frontGfx
          .ellipse(cx, footY - h * 0.82, 16, 7)
          .fill({ color: 0x3b2659, alpha: alpha * 0.65 })
          .stroke({ color: 0xcab8eb, width: 1.2, alpha: alpha * 0.75 });
      }
    }

    // 4. Overhead badges (lookup strictly by status key name!) + stack / shock counters
    const badgesSheet = !quiet ? this.loader?.getStatusBadges() : undefined;
    const shown = stack.allEntries.slice(0, MAX_OVERHEAD_BADGES);
    const badgeY = this.overheadSprite.visible
      ? this.overheadSprite.y - this.overheadSprite.height * this.overheadSprite.anchor.y * .65 - 8
      : footY - h - (stack.primaryHardCc?.spec.type === 'stun' ? 28 : 22);
    const badgeAlpha = computeStatusOverlayAlpha(0.95, critical, 0.35);

    shown.forEach((entry, idx) => {
      const bx = cx + (idx - (shown.length - 1) / 2) * 20;
      const badgeTex = badgesSheet?.byStatus.get(entry.spec.type);
      if (badgeTex) {
        const spr = this.badgeSprites[idx]!;
        spr.texture = badgeTex;
        spr.position.set(bx, badgeY);
        spr.scale.set(0.56);
        spr.alpha = badgeAlpha;
        spr.visible = true;
      } else {
        this.frontGfx
          .circle(bx, badgeY, 6.5)
          .fill({ color: entry.spec.primaryColor, alpha: badgeAlpha })
          .stroke({ color: entry.spec.accentColor, width: 1.3, alpha: badgeAlpha });
      }

      const counterLabel =
        entry.spec.type === 'electrocution' && entry.remainingTriggers > 0
          ? `⚡${entry.remainingTriggers}`
          : (entry.spec.type === 'bleeding' || entry.spec.type === 'poison') && entry.stacks > 1
            ? `×${entry.stacks}`
            : '';

      if (counterLabel) {
        const txt = this.badgeCounters[idx]!;
        if (txt.text !== counterLabel) txt.text = counterLabel;
        txt.position.set(bx, badgeY - 8);
        txt.alpha = badgeAlpha;
        txt.visible = true;
      }
    });

    // 5. Player struggle hint (code-drawn HUD prompt)
    if (ctx.isPlayer && stack.struggleHint) {
      if (this.struggleText.text !== stack.struggleHint) {
        this.struggleText.text = stack.struggleHint;
      }
      const blink = 0.7 + 0.3 * Math.sin(ctx.tick * 0.32);
      this.struggleText.position.set(cx, badgeY - 20);
      this.struggleText.alpha = computeStatusOverlayAlpha(blink, critical, 0.35);
      this.struggleText.visible = true;
    }

    return stack;
  }

  private drawProceduralIceCage(
    cx: number,
    footY: number,
    hw: number,
    h: number,
    stage: 0 | 1 | 2 | 3,
    alpha: number,
  ): void {
    const w = hw + 12;
    const topY = footY - h - 8;
    const bodyFillAlpha = Math.min(0.36, alpha * 0.36);
    const edgeAlpha = Math.min(0.92, alpha);

    // Z=0 frost base ring
    this.backGfx
      .ellipse(cx, footY, w * 1.08, 11)
      .fill({ color: 0x62d8ff, alpha: bodyFillAlpha * 0.85 })
      .stroke({ color: 0xdff8ff, width: 1.6, alpha: edgeAlpha * 0.85 });

    // Faceted translucent hexagonal ice block (center stays translucent so frozen pose is legible!)
    const pts = [
      cx - w * 0.65,
      topY,
      cx + w * 0.55,
      topY - 4,
      cx + w,
      footY - h * 0.52,
      cx + w * 0.85,
      footY + 2,
      cx - w * 0.88,
      footY + 2,
      cx - w,
      footY - h * 0.45,
    ];
    this.frontGfx
      .poly(pts)
      .fill({ color: 0x62d8ff, alpha: stage === 0 ? bodyFillAlpha * 0.65 : bodyFillAlpha })
      .stroke({ color: 0x1b4a7a, width: 2.6, alpha: edgeAlpha })
      .poly(pts)
      .stroke({ color: 0xdff8ff, width: 1.4, alpha: edgeAlpha * 0.92 });

    // Diagonal specular ice highlights
    this.frontGfx
      .moveTo(cx - w * 0.52, topY + 12)
      .lineTo(cx + w * 0.28, topY + h * 0.32)
      .moveTo(cx - w * 0.25, topY + h * 0.52)
      .lineTo(cx + w * 0.48, topY + h * 0.72)
      .stroke({ color: 0xffffff, width: 1.5, alpha: edgeAlpha * 0.68 });

    // Progressive cracks (stages 2..3)
    if (stage >= 2) {
      this.frontGfx
        .moveTo(cx - w * 0.45, topY + h * 0.22)
        .lineTo(cx - 4, topY + h * 0.44)
        .lineTo(cx + w * 0.34, topY + h * 0.38)
        .stroke({ color: 0xe6fbff, width: 1.8, alpha: edgeAlpha });
    }
    if (stage >= 3) {
      this.frontGfx
        .moveTo(cx - 4, topY + h * 0.44)
        .lineTo(cx - w * 0.22, topY + h * 0.76)
        .moveTo(cx - 4, topY + h * 0.44)
        .lineTo(cx + w * 0.44, topY + h * 0.7)
        .stroke({ color: 0xffffff, width: 2.1, alpha: edgeAlpha });
    }
  }

  private drawProceduralPetrifyShell(
    cx: number,
    footY: number,
    hw: number,
    h: number,
    stage: number,
    alpha: number,
  ): void {
    const w = hw + 9;
    const topY = footY - h - 4;
    this.frontGfx
      .poly([cx - w * 0.7, topY, cx + w * 0.7, topY + 4, cx + w, footY, cx - w, footY])
      .fill({ color: 0x9aa0ad, alpha: alpha * 0.28 })
      .stroke({ color: stage >= 2 ? 0xd95b8f : 0xd6d9e0, width: 2.2, alpha });
    if (stage >= 1) {
      this.frontGfx
        .moveTo(cx - w * 0.35, topY + h * 0.25)
        .lineTo(cx + 3, topY + h * 0.52)
        .lineTo(cx - w * 0.2, topY + h * 0.8)
        .stroke({ color: stage >= 2 ? 0xff78a8 : 0x2e3038, width: 1.9, alpha });
    }
  }

  private drawProceduralStunStars(
    cx: number,
    cy: number,
    rx: number,
    tick: number,
    alpha: number,
  ): void {
    // Strictly GOLD (#ffe44d) to stay unmistakably distinct from purple groggy (#d79bff)!
    this.frontGfx.ellipse(cx, cy, rx, 6.5).stroke({ color: 0xffe44d, width: 1.2, alpha: alpha * 0.42 });
    for (let i = 0; i < 3; i++) {
      const ang = tick * 0.14 + (i * Math.PI * 2) / 3;
      const sx = cx + Math.cos(ang) * rx;
      const sy = cy + Math.sin(ang) * 6.5;
      this.frontGfx
        .star(sx, sy, 5, 6.5, 2.8, ang)
        .fill({ color: 0xffe44d, alpha })
        .stroke({ color: 0xfff8bf, width: 1, alpha });
    }
  }

  private drawProceduralSleepZzz(cx: number, cy: number, tick: number, alpha: number): void {
    for (let i = 0; i < 3; i++) {
      const phase = ((tick + i * 24) % 72) / 72;
      const zx = cx + 8 + phase * 18 + Math.sin(phase * 6) * 3;
      const zy = cy - phase * 30;
      const sz = 4 + phase * 4;
      const a = alpha * Math.sin(phase * Math.PI);
      this.frontGfx
        .moveTo(zx - sz, zy - sz)
        .lineTo(zx + sz, zy - sz)
        .lineTo(zx - sz, zy + sz)
        .lineTo(zx + sz, zy + sz)
        .stroke({ color: 0xdad4ff, width: 1.8, alpha: a });
    }
  }

  private drawProceduralImmobilizeChains(
    cx: number,
    footY: number,
    hw: number,
    h: number,
    tick: number,
    alpha: number,
  ): void {
    // Strictly covers lower 45% + Z=0 ground ring so upper-body attack windups remain clear.
    const bandH = h * 0.42;
    const w = hw + 8;
    const sway = Math.sin(tick * 0.25) * 1.5;
    this.backGfx
      .ellipse(cx, footY, w + 4, 10)
      .stroke({ color: 0xd99b52, width: 2.4, alpha });
    for (let row = 0; row < 2; row++) {
      const y0 = footY - 8 - row * (bandH * 0.45);
      this.frontGfx
        .moveTo(cx - w, y0 + sway)
        .lineTo(cx + w, y0 - bandH * 0.35 - sway)
        .moveTo(cx + w, y0 + sway)
        .lineTo(cx - w, y0 - bandH * 0.35 - sway)
        .stroke({ color: 0xffd599, width: 2.2, alpha });
    }
  }

  private drawProceduralElectrocution(
    cx: number,
    midY: number,
    hw: number,
    h: number,
    tick: number,
    alpha: number,
    quiet: boolean,
  ): void {
    const step = Math.floor(tick / 6);
    const arcs = quiet ? 1 : 2;
    for (let i = 0; i < arcs; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const jitter = Math.sin(step * 17 + i * 9) * 9;
      const x0 = cx + side * (hw * 0.55);
      const y0 = midY - h * 0.34;
      const x1 = cx + side * (hw * 0.95) + jitter;
      const y1 = midY;
      const x2 = cx + side * (hw * 0.4) - jitter * 0.6;
      const y2 = midY + h * 0.32;
      this.frontGfx
        .moveTo(x0, y0)
        .lineTo(x1, y1)
        .lineTo(x2, y2)
        .stroke({ color: 0x5ccdff, width: 4, alpha: alpha * 0.65 })
        .moveTo(x0, y0)
        .lineTo(x1, y1)
        .lineTo(x2, y2)
        .stroke({ color: 0xfff08a, width: 1.6, alpha });
    }
  }

  private drawProceduralBleeding(
    cx: number,
    midY: number,
    hw: number,
    h: number,
    stacks: number,
    tick: number,
    alpha: number,
    mechanicalOil: boolean,
    quiet: boolean,
  ): void {
    const count = quiet ? 1 : Math.min(4, Math.max(2, Math.ceil(stacks / 2)));
    const fillCol = mechanicalOil ? 0x2c2419 : 0xff3b4d;
    const rimCol = mechanicalOil ? 0xe8b84b : 0xff9aa5;
    for (let i = 0; i < count; i++) {
      const phase = ((tick + i * 9) % 30) / 30;
      const dx = (i - (count - 1) / 2) * (hw * 0.55) + Math.sin(i * 4.3) * 6;
      const dy = -h * 0.12 + phase * (h * 0.52);
      const px = cx + dx;
      const py = midY + dy;
      this.frontGfx
        .poly([px, py - 5, px + 3.5, py + 1, px, py + 5, px - 3.5, py + 1])
        .fill({ color: fillCol, alpha: alpha * (1 - phase * 0.5) })
        .stroke({ color: rimCol, width: 1.1, alpha: alpha * (1 - phase * 0.4) });
    }
  }

  private drawProceduralBurn(
    cx: number,
    footY: number,
    hw: number,
    h: number,
    tick: number,
    alpha: number,
    quiet: boolean,
  ): void {
    const count = quiet ? 1 : 3;
    this.backGfx
      .ellipse(cx, footY, hw + 6, 8)
      .stroke({ color: 0xff6e2b, width: 1.8, alpha: alpha * 0.72 });
    for (let i = 0; i < count; i++) {
      const phase = ((tick + i * 7) % 21) / 21;
      const fx = cx + (i - (count - 1) / 2) * (hw * 0.65);
      const fy = footY - 6 - phase * (h * 0.55);
      const fh = 14 + Math.sin(phase * Math.PI) * 10;
      this.frontGfx
        .poly([fx - 6, fy, fx, fy - fh, fx + 6, fy, fx, fy + 3])
        .fill({ color: 0xff6e2b, alpha: alpha * (1 - phase * 0.45) })
        .poly([fx - 3, fy - 1, fx, fy - fh * 0.62, fx + 3, fy - 1])
        .fill({ color: 0xffe07d, alpha: alpha * (1 - phase * 0.35) });
    }
  }

  private drawProceduralPoison(
    cx: number,
    midY: number,
    hw: number,
    h: number,
    tick: number,
    alpha: number,
    mechanicalCrack: boolean,
    quiet: boolean,
  ): void {
    const count = quiet ? 1 : 3;
    if (mechanicalCrack) {
      for (let i = 0; i < count; i++) {
        const phase = ((tick + i * 10) % 24) / 24;
        const px = cx + (i - 1) * (hw * 0.5);
        const py = midY - h * 0.1 + i * 8;
        this.frontGfx
          .moveTo(px - 6, py - 4)
          .lineTo(px + 2, py)
          .lineTo(px + 7, py + 5)
          .stroke({ color: 0x6ee0d8, width: 2.2, alpha: alpha * (1 - phase * 0.4) })
          .circle(px + 2, py, 2.5 * (1 - phase * 0.5))
          .fill({ color: 0xe6f7ff, alpha });
      }
      return;
    }
    for (let i = 0; i < count; i++) {
      const phase = ((tick + i * 11) % 33) / 33;
      const px = cx + (i - 1) * (hw * 0.55) + Math.sin(phase * 6 + i) * 4;
      const py = midY + h * 0.25 - phase * (h * 0.6);
      const r = 3 + phase * 4.5;
      this.frontGfx
        .circle(px, py, r)
        .fill({ color: 0x76e043, alpha: alpha * 0.35 * (1 - phase * 0.5) })
        .stroke({ color: 0xcbff99, width: 1.4, alpha: alpha * (1 - phase * 0.4) });
    }
  }

  private drawProceduralConfusion(cx: number, cy: number, tick: number, alpha: number): void {
    const rx = 18;
    const phase = tick * 0.16;
    this.frontGfx
      .ellipse(cx, cy, rx, 6.5)
      .stroke({ color: 0xe866d9, width: 1.8, alpha })
      .ellipse(cx, cy - 3, rx * 0.72, 4.5)
      .stroke({ color: 0xa6ff66, width: 1.4, alpha });
    const sx = cx + Math.cos(phase) * rx;
    const sy = cy + Math.sin(phase) * 6.5;
    this.frontGfx.circle(sx, sy, 3.2).fill({ color: 0xa6ff66, alpha });
  }

  public destroy(): void {
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
    }
  }
}

/**
 * Pooled world-space burst renderer for `shatter_reaction` events.
 * - Uses delivered `freeze_shatter.webp` when loaded & `!simplifiedEffects`.
 * - Draws the splash damage boundary ring ONLY when `radiusPx > 0` (never fakes a ring for 0-radius paths!).
 */
export class StatusShatterLayer {
  public readonly root = new Container();
  private readonly gfx = new Graphics();
  private readonly bursts: ActiveShatterBurst[] = [];
  private readonly freeSprites: Sprite[] = [];

  constructor(private loader?: V34SheetLoader<Texture>) {
    this.root.addChild(this.gfx);
  }

  public setSheetLoader(loader?: V34SheetLoader<Texture>): void {
    this.loader = loader;
  }

  public get activeCount(): number {
    return this.bursts.length;
  }

  public ingest(events: readonly ShatterReactionVisualEvent[], simplifiedEffects = false): void {
    const sheet = !simplifiedEffects ? this.loader?.getStatusOverlay('freeze_shatter') : undefined;
    if (!simplifiedEffects && !sheet && events.length > 0) {
      void this.loader?.loadStatusOverlay('freeze_shatter');
    }
    for (const evt of events) {
      const kind: ActiveShatterBurst['kind'] =
        evt.vfxType === 'ice_fire_melt'
          ? 'ice_fire_melt'
          : evt.vfxType === 'fire_melt'
            ? 'fire_melt'
            : 'heavy_shatter';
      const radiusPx = typeof evt.radiusPx === 'number' && evt.radiusPx > 0 ? evt.radiusPx : 0;
      let sprite: Sprite | undefined;
      if (sheet) {
        sprite = this.freeSprites.pop() ?? new Sprite();
        sprite.anchor.set(sheet.spec.anchor[0], sheet.spec.anchor[1]);
        sprite.blendMode = sheet.spec.blendMode;
        sprite.visible = true;
        if (!sprite.parent) this.root.addChild(sprite);
      }
      this.bursts.push({
        createdTick: evt.tick,
        durationTicks: kind === 'heavy_shatter' ? 16 : 18,
        x: evt.x,
        y: evt.y,
        z: evt.z,
        kind,
        radiusPx,
        sprite,
      });
      if (this.bursts.length > 24) {
        this.recycleAt(0);
      }
    }
  }

  public sync(tick: number, simplifiedEffects = false): void {
    this.gfx.clear();
    const sheet = !simplifiedEffects ? this.loader?.getStatusOverlay('freeze_shatter') : undefined;
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i]!;
      const age = tick - b.createdTick;
      if (age < 0) continue;
      if (age >= b.durationTicks) {
        this.recycleAt(i);
        continue;
      }
      const p = clamp(age / b.durationTicks, 0, 1);
      const fade = 1 - p;
      const sy = b.y - b.z;

      const renderedSheet = Boolean(b.sprite && sheet && !simplifiedEffects);
      if (renderedSheet && b.sprite && sheet) {
        const idx = resolveOverlayFrameIndex(sheet.spec, age);
        b.sprite.texture = sheet.frames[idx]!;
        b.sprite.position.set(b.x, sy);
        const s = 0.85 + p * 0.45;
        b.sprite.scale.set(s);
        b.sprite.alpha = fade;
        b.sprite.visible = true;
      } else if (b.sprite) {
        b.sprite.visible = false;
      }

      // Splash damage boundary ring ONLY when actual radiusPx > 0!
      if (b.radiusPx > 0) {
        const rNow = b.radiusPx * (0.45 + p * 0.55);
        this.gfx
          .ellipse(b.x, b.y, rNow, rNow * 0.36)
          .fill({ color: 0xff8a3d, alpha: 0.14 * fade })
          .stroke({ color: 0xffd27a, width: 2.6, alpha: fade * 0.92 })
          .ellipse(b.x, b.y, rNow * 0.86, rNow * 0.3)
          .stroke({ color: 0x7ce8ff, width: 1.8, alpha: fade * 0.85 });
      }

      // Procedural fallback shards ONLY when `freeze_shatter.webp` is absent or `simplifiedEffects` is on (zero double-draw!)
      if (!renderedSheet) {
        if (b.kind === 'heavy_shatter') {
          const count = simplifiedEffects ? 4 : 10;
          for (let k = 0; k < count; k++) {
            const ang = (k * Math.PI * 2) / count + 0.25;
            const dist = (14 + (k % 3) * 10) + p * (58 + (k % 4) * 14);
            const sx = b.x + Math.cos(ang) * dist;
            const ssy = sy + Math.sin(ang) * dist * 0.72 + p * p * 26;
            this.gfx
              .poly([sx, ssy - 6, sx + 5, ssy, sx, ssy + 7, sx - 4, ssy + 1])
              .fill({ color: k % 2 === 0 ? 0xdff8ff : 0x62d8ff, alpha: fade * 0.92 });
          }
          this.gfx.ellipse(b.x, sy, 22 + p * 44, 14 + p * 24).stroke({ color: 0xffffff, width: 2.2, alpha: fade });
        } else {
          const rad = 26 + p * 54;
          this.gfx
            .ellipse(b.x, sy, rad, rad * 0.58)
            .stroke({ color: 0xff7b36, width: 3.4, alpha: fade })
            .ellipse(b.x, sy, rad * 0.75, rad * 0.44)
            .stroke({ color: 0x7ce8ff, width: 2.2, alpha: fade });
          if (!simplifiedEffects) {
            for (let k = 0; k < 5; k++) {
              const ang = (k * Math.PI * 2) / 5 + p * 0.4;
              this.gfx
                .circle(b.x + Math.cos(ang) * (rad * 0.75), sy - p * 26 + Math.sin(ang) * 12, 5 + p * 6)
                .fill({ color: 0xf0f8ff, alpha: 0.34 * fade });
            }
          }
        }
      }
    }
  }

  public clear(): void {
    this.gfx.clear();
    while (this.bursts.length > 0) {
      this.recycleAt(this.bursts.length - 1);
    }
  }

  public destroy(): void {
    this.clear();
    for (const s of this.freeSprites) {
      if (!s.destroyed) s.destroy();
    }
    this.freeSprites.length = 0;
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
    }
  }

  private recycleAt(idx: number): void {
    const [b] = this.bursts.splice(idx, 1);
    if (b?.sprite) {
      b.sprite.visible = false;
      this.freeSprites.push(b.sprite);
    }
  }
}
