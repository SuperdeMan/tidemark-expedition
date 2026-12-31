import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type {
  AABB3D,
  ActiveTelegraph,
  ChargeAimVisualSnapshot,
  ElementType,
  Facing,
  SecondaryTriggerVisual,
} from '@core/types';
import { WORLD_HEIGHT, WORLD_WIDTH, clamp } from '@core/physics';
import { drawGroundWarning } from './groundWarning';
import type { DamageBoundsRect } from './damagePresentation';
import { classFrame, type ClassArtSnapshot } from './v35ClassArt';
import { getFieldSheetSpec } from './v34SheetLoader';
import { drawSwordWaveFrame, round4Field } from './round4Art';
import { fieldPaint, paintSwordPhantom, projectilePaint } from './paintedEntities';
import type { CombatSimulation } from '@core/simulation';
import type { DungeonRunEngine } from '@core/dungeonRun';
import type { WorldActor } from './worldActor';
import { paintKey, paintSprite, type SkillBank } from './skillAtlas';
import type { V34SheetLoader, VfxSheetSpec } from './v34SheetLoader';

export type ProjectileShapeKind =
  | 'rect'
  | 'crescent'
  | 'orb'
  | 'ground_column_chain'
  | 'falling_barrage'
  | 'floating_array';

export interface ProjectileColumnSnapshot {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly ageTicks: number;
  readonly durationTicks: number;
  readonly halfW?: number;
  readonly halfY?: number;
}

export interface BarrageDropSnapshot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly groundY: number;
  readonly phase: 'telegraph' | 'falling' | 'impact';
}

export interface ArraySatelliteSnapshot {
  readonly angleRad: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly mode: 'orbit' | 'volley';
}

export interface ShadowReplaySnapshot {
  readonly poseClip: number;
  readonly facing: Facing;
  readonly chargeTierIndex: number;
  readonly tintHex: number;
}

export interface ProjectileVisualSnapshot {
  readonly columnCount?: number;
  readonly columnIndex?: number;
  readonly id: number;
  readonly skillId?: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: Facing;
  /** Authoritative world-space bounds (already includes areaScale — never multiply set scale twice!). */
  readonly bounds: AABB3D;
  readonly shape: ProjectileShapeKind;
  readonly shapeV36?: ProjectileShapeKind;
  readonly vfxType: string;
  readonly tier?: number;
  readonly tierRow?: 'instant' | 'charged';
  readonly ageTicks: number;
  readonly totalTicks: number;
  readonly tint?: number;
  readonly columns?: readonly ProjectileColumnSnapshot[];
  readonly barrageDrops?: readonly BarrageDropSnapshot[];
  readonly arraySatellites?: readonly ArraySatelliteSnapshot[];
}

export type FieldKind =
  | 'aura_zone'
  | 'hazard_zone'
  | 'line_trap'
  | 'moving_orb'
  | 'turret'
  | 'summon_ai'
  | 'shadow_recorder'
  | 'shadow_clone_finish';

export interface FieldVisualSnapshot {
  readonly ridden?: boolean;
  readonly domeIntegrity?: number;
  readonly droneForm?: number;
  readonly isAttacking?: boolean;
  readonly id: number;
  readonly kind: FieldKind;
  readonly kindV36?: FieldKind;
  readonly shadowReplay?: ShadowReplaySnapshot;
  readonly shape?: 'circle' | 'ellipse' | 'rect';
  readonly x: number;
  readonly y: number;
  readonly x2?: number;
  readonly y2?: number;
  readonly z?: number;
  readonly radius: number;
  readonly halfW?: number;
  readonly halfY?: number;
  readonly bounds?: AABB3D;
  readonly team: 'player' | 'enemy';
  readonly dedupeKey?: string;
  readonly skillId?: string;
  readonly element?: ElementType | null;
  readonly vfxType?: string;
  readonly color?: number;
  readonly ageTicks: number;
  readonly remainingTicks: number;
  readonly totalTicks: number;
  readonly facing?: Facing;
}

export type CriticalActorTellKind =
  | 'counter_white_flash'
  | 'reflect_shield'
  | 'agnes_eye'
  | 'flame_shield'
  | 'spin_deflect'
  | 'exposed_head'
  | 'berserk_push';

export interface CriticalActorTell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly hurtboxHalfW: number;
  readonly hurtboxHeight: number;
  readonly kind: CriticalActorTellKind;
  readonly progress?: number;
  readonly radiusPx?: number;
}

export const BLIND_CLEAR_RADIUS_PX = 240;
export const BLIND_OUTER_ALPHA = 0.72;

/**
 * Dedicated charge VFX frame selector (e.g. `asura_wave_charge` 4 frames, `framePeriodTicks = 0`).
 * Maps tier 0..1 smoothly over frames 0..2 by `chargeRatio`, and maps full charge (`chargeTier >= 2`)
 * strictly to frame 3 (紫金满蓄星芒脉冲), clamped to `frameCount - 1`.
 */
export function selectChargeVfxFrameIndex(
  spec: Pick<VfxSheetSpec, 'frameCount' | 'framePeriodTicks'>,
  chargeRatio: number,
  chargeTier: number,
  ageTicks = 0,
): number {
  const maxIdx = Math.max(0, spec.frameCount - 1);
  if (spec.framePeriodTicks <= 0) {
    const raw = chargeTier >= 2 ? 3 : Math.min(2, Math.floor(clamp(chargeRatio, 0, 1) * 3));
    return clamp(raw, 0, maxIdx);
  }
  return Math.floor(Math.max(0, ageTicks) / spec.framePeriodTicks) % Math.max(1, spec.frameCount);
}

export function selectVfxSheetFrameIndex(
  spec: Pick<VfxSheetSpec, 'frameCount' | 'framePeriodTicks' | 'tierRows'>,
  ageTicks: number,
  tier = 0,
  options?: { readonly chargeRatio?: number; readonly tierRow?: 'instant' | 'charged' },
): number {
  let start = 0;
  let end = Math.max(0, spec.frameCount - 1);
  if (spec.tierRows) {
    const useCharged = options?.tierRow === 'charged' || (options?.tierRow === undefined && tier >= 1);
    const row = useCharged ? spec.tierRows.charged ?? spec.tierRows.instant : spec.tierRows.instant;
    if (row) {
      start = clamp(row[0], 0, end);
      end = clamp(row[1], start, end);
    }
  }
  const span = Math.max(1, end - start + 1);
  if (spec.framePeriodTicks <= 0) {
    if (options?.chargeRatio !== undefined) {
      return start + selectChargeVfxFrameIndex({ frameCount: span, framePeriodTicks: 0 }, options.chargeRatio, tier, ageTicks);
    }
    const raw = tier >= 2 && span >= 4 ? 3 : tier;
    return clamp(start + raw, start, end);
  }
  return start + (Math.floor(Math.max(0, ageTicks) / spec.framePeriodTicks) % span);
}

const FIELD_COLOR_BY_DEDUPE_KEY: Readonly<Record<string, number>> = Object.freeze({
  sb_kazan: 0xe83b4a,
  sb_bremen: 0x4fe37b,
  sb_saya: 0x62d8ff,
  sb_rhasa: 0xb166ff,
  asura_vajra: 0xffd875,
  kun_six_paths: 0xff7a3d,
  mechanic_viper: 0x69d8e8,
  summoner_kuruta: 0xb8e89a,
});

const FIELD_COLOR_BY_ELEMENT: Readonly<Record<ElementType, number>> = Object.freeze({
  fire: 0xff6e2b,
  ice: 0x62d8ff,
  light: 0xffe46b,
  dark: 0xb166ff,
});

/**
 * Resolve semantic tint for unified `activeFields[]` when snapshot omits explicit `color`.
 * Differentiates Soul Bender 4 ghost circles (red/green/ice/purple), Asura Vajra (gold-cyan),
 * elemental fields, summons, and shadow recorders before Pack 4 sheets are delivered.
 */
export function resolveFieldSemanticColor(
  f: Pick<FieldVisualSnapshot, 'color' | 'dedupeKey' | 'element' | 'vfxType' | 'skillId' | 'team' | 'kind'>,
): number {
  if (f.color !== undefined) return f.color;

  const dedupe = f.dedupeKey?.toLowerCase() ?? '';
  if (dedupe && Object.hasOwn(FIELD_COLOR_BY_DEDUPE_KEY, dedupe)) {
    return FIELD_COLOR_BY_DEDUPE_KEY[dedupe]!;
  }

  const tag = `${dedupe} ${f.skillId ?? ''} ${f.vfxType ?? ''}`.toLowerCase();
  if (tag.includes('kazan') || tag.includes('blood') || tag.includes('crimson')) return 0xe83b4a;
  if (tag.includes('bremen') || tag.includes('poison') || tag.includes('venom')) return 0x4fe37b;
  if (tag.includes('saya') || tag.includes('frost') || tag.includes('ice') || tag.includes('freeze')) return 0x62d8ff;
  if (tag.includes('rhasa') || tag.includes('curse') || tag.includes('shadow') || tag.includes('void') || tag.includes('ghost')) return 0xb166ff;
  if (tag.includes('vajra') || tag.includes('holy') || tag.includes('crusader') || tag.includes('nen')) return 0xffd875;
  if (tag.includes('six_paths') || f.kind === 'shadow_recorder') return 0xff7a3d;
  if (tag.includes('fire') || tag.includes('flame') || tag.includes('lava') || tag.includes('burn')) return 0xff6e2b;
  if (tag.includes('lightning') || tag.includes('thunder') || tag.includes('shock')) return 0xffe46b;

  if (f.element && Object.hasOwn(FIELD_COLOR_BY_ELEMENT, f.element)) {
    return FIELD_COLOR_BY_ELEMENT[f.element];
  }
  if (f.kind === 'turret') return 0x69d8e8;
  if (f.kind === 'summon_ai') return 0xb8e89a;
  return f.team === 'enemy' ? 0xff5a45 : 0x72dcff;
}

interface ProjectileNode {
  exit?: {x:number;y:number;facing:Facing};
  readonly bladeFrame?: number;
  readonly root: Container;
  readonly shadow: Graphics;
  readonly gfx: Graphics;
  readonly sprite: Sprite;
  readonly columnSprites: Sprite[];
}

function mapProjectileSheetKey(p: ProjectileVisualSnapshot): string | null {
  if (p.skillId === 'sm_w' && p.vfxType === 'blade_wave') return 'sm_elemental_blades';
  // A wheel is also an orb and Teana's spear is a crescent. Prefer the
  // explicit identity before falling back to the generic shape family.
  if (p.vfxType === 'asura_eye_skills' || p.vfxType === 'transform_aura_sheets') return p.vfxType;
  if (p.vfxType === 'asura_wave_crescent' || p.vfxType === 'wave_crescent' || p.shape === 'crescent') {
    return 'asura_wave_crescent';
  }
  if (p.vfxType === 'asura_ice_columns' || p.vfxType === 'ice_column_chain') return 'asura_ice_columns';
  if (p.vfxType === 'asura_fire_columns' || p.vfxType === 'fire_column_chain') return 'asura_fire_columns';
  if (p.vfxType === 'wm_triple_slash_arc') return 'wm_triple_slash_arc';
  if (p.vfxType === 'wm_lightsabre_arc') return 'wm_lightsabre_arc';
  if(p.vfxType==='wave_orb_burst')return null;
  if (p.shape === 'orb' || p.vfxType === 'wave_orb_loop') return 'wave_orb_loop';
  if (p.vfxType === 'laser_beam_sheet' || p.vfxType === 'laser_beam') return 'laser_beam_sheet';
  if (p.vfxType === 'flamethrower_cone') return 'flamethrower_cone';
  if (p.vfxType === 'suction_vortex_loop') return 'suction_vortex_loop';
  return null;
}

/**
 * World-space renderer for independent V34 `activeProjectiles[]`.
 * - Mounted inside `worldLayer` with `sortableChildren = true`, sorted by foot Y (`zIndex`).
 * - Completely isolated from `VfxPriorityPool(54)` so authoritative combat projectiles are NEVER evicted.
 * - Consumes world `bounds` directly without re-multiplying set bonuses; always draws `Z=0` shadow.
 */
export class ProjectileArtLayer {
  public readonly root = new Container();
  private readonly nodes = new Map<number, ProjectileNode>();

  constructor(private loader?: V34SheetLoader<Texture>) {
    this.root.sortableChildren = true;
  }

  public setSheetLoader(loader?: V34SheetLoader<Texture>): void {
    this.loader = loader;
  }

  public get activeNodeCount(): number {
    return this.nodes.size;
  }

  public sync(
    projectiles: readonly ProjectileVisualSnapshot[],
    tick: number,
    simplifiedEffects = false,
    muzzle?: { x: number; y: number; facing: Facing },
    mechanics?: ClassArtSnapshot,
    bank?: SkillBank,
  ): void {
    const aliveIds = new Set<number>();

    for (const p of projectiles) {
      aliveIds.add(p.id);
      let node = this.nodes.get(p.id);
      if (!node) {
        const root = new Container();
        const shadow = new Graphics();
        const gfx = new Graphics();
        const sprite = new Sprite();
        sprite.visible = false;
        root.addChild(shadow, sprite, gfx);
        this.root.addChild(root);
        // The travelling wave keeps the element it had at launch, even if
        // the next cast switches blades while this projectile is still alive.
        const bladeFrame = p.skillId === 'sm_w' && p.vfxType === 'blade_wave'
          ? classFrame('sm_elemental_blades',p.skillId,p.ageTicks,0,mechanics) : undefined;
        node = { root, shadow, gfx, sprite, columnSprites: [], bladeFrame };
        this.nodes.set(p.id, node);
      }

      const cx = (p.bounds.xMin + p.bounds.xMax) * 0.5;
      const cy = (p.bounds.yMin + p.bounds.yMax) * 0.5;
      const spanX = Math.max(24, p.bounds.xMax - p.bounds.xMin);
      const spanY = Math.max(16, p.bounds.yMax - p.bounds.yMin);
      const spanZ = Math.max(24, p.bounds.zMax - p.bounds.zMin);
      const lifeRatio = clamp(p.ageTicks / Math.max(1, p.totalTicks), 0, 1);
      const fadeOut = p.totalTicks - p.ageTicks <= 4 ? clamp((p.totalTicks - p.ageTicks) / 4, 0, 1) : 1;

      node.root.position.set(0, 0);
      node.root.zIndex = Math.round(cy);
      node.shadow.clear();
      node.gfx.clear();
      node.sprite.visible = false;
      node.sprite.label = 'Sprite';
      node.sprite.rotation=0;
      for (const cs of node.columnSprites) cs.visible = false;

      const effectiveShape = p.shapeV36 ?? p.shape;
      if (bank && mechanics?.round4) {
        if(p.skillId==='kun_fuma_shuriken'&&bank.has('star')&&
          (p.vfxType==='fuma_quartet'||p.vfxType==='fuma_return')){
          // Four distinct blades share one hit budget. Reuse the column
          // sprite pool; never spawn four independently damaging copies.
          for(let i=0;i<4;i++){
            let blade=node.columnSprites[i];
            if(!blade){blade=new Sprite();node.columnSprites[i]=blade;node.root.addChild(blade)}
            const home=p.vfxType==='fuma_return';
            const a=i*Math.PI/2+p.ageTicks*.17*(home?-1:1);
            const radius=(home?.24:.34)*spanX;
            const size=clamp(spanX*.41,49,92);
            paintSprite(blade,bank,'star',0,p.x+Math.cos(a)*radius,p.y-67+Math.sin(a)*radius*.72,
              size,size,p.facing,fadeOut*(simplifiedEffects?.78:1),.5,.5,p.ageTicks*.48+a);
          }
          continue;
        }
        // Only use an optional full-size sheet for the moves it illustrates.
        // Generic tags such as laser_beam_sheet are also used by bullets and mines.
        const native = p.skillId==='launcher_d' ? 'laser_beam_sheet'
          : p.skillId==='wm_draw_sword_ex' ? 'wm_draw_sword_ex'
          : p.skillId==='sm_w' && p.vfxType==='blade_wave' ? 'sm_elemental_blades'
          : ['asura_eye_skills','transform_aura_sheets'].includes(p.vfxType) ? p.vfxType
          : (p.skillId?.startsWith('asura_') ? mapProjectileSheetKey(p) : null);
        if (native && !simplifiedEffects && !this.loader?.getVfxSheet(native)) void this.loader?.loadVfxSheet(native);
        if ((!native || simplifiedEffects || !this.loader?.getVfxSheet(native)) &&
            projectilePaint(bank,node,p,fadeOut,simplifiedEffects,muzzle)) continue;
      }
      if (effectiveShape === 'falling_barrage') {
        this.drawFallingBarrage(node.gfx, node.shadow, p, fadeOut, tick);
        continue;
      }
      if (effectiveShape === 'floating_array') {
        this.drawFloatingArray(node.gfx, node.shadow, p, fadeOut, tick);
        continue;
      }

      const drawWave = mechanics?.round4 && p.skillId === 'wm_draw_sword_ex';
      const sheetKey = simplifiedEffects ? null : drawWave ? 'wm_draw_sword_ex' : mapProjectileSheetKey(p);
      const sheet = sheetKey ? this.loader?.getVfxSheet(sheetKey) : undefined;
      const eye = p.vfxType === 'asura_eye_skills';
      const transformed = p.vfxType === 'transform_aura_sheets';
      if (sheetKey && !sheet) void this.loader?.loadVfxSheet(sheetKey);

      // Ground-column chain (e.g. asura_d ice columns / asura_f fire columns) plays per-column independent age!
      if (p.shape === 'ground_column_chain' && p.columns && p.columns.length > 0) {
        const isFire = p.vfxType.includes('fire') || p.vfxType.includes('flame');
        const colW = Math.max(26, spanX / Math.max(1, p.columns.length));

        p.columns.forEach((col, i) => {
          if (col.ageTicks < 0 || col.ageTicks >= col.durationTicks) return;
          const cp = clamp(col.ageTicks / Math.max(1, col.durationTicks), 0, 1);
          const cf = 1 - cp * 0.55;
          const rw = Math.max(18, (col.halfW ?? colW * 0.45));
          const ry = Math.max(8, (col.halfY ?? spanY * 0.28));

          // On the dense ice trail, per-column guide rings accumulate
          // into an opaque row of overlapping circles. Keep a small shadow.
          if(p.skillId==='asura_d'&&(p.columnCount??0)>=22){
            node!.shadow.ellipse(col.x,col.y,18,4).fill({color:0x0b2138,alpha:.31*cf});
          }else node!.shadow
            .ellipse(col.x, col.y, rw, ry)
            .fill({ color: eye ? 0x26123b : isFire ? 0x451208 : 0x16385c, alpha: 0.34 * cf })
            .stroke({ color: eye ? 0xe4bbff : isFire ? 0xff8a3d : 0x86e4ff, width: 1.8, alpha: 0.78 * cf });

          if (sheet) {
            let spr = node!.columnSprites[i];
            if (!spr) {
              spr = new Sprite();
              node!.columnSprites[i] = spr;
              node!.root.addChild(spr);
            }
            const frameIdx = eye ? classFrame(p.vfxType, p.skillId ?? '', col.ageTicks, sheet.spec.framePeriodTicks)
              : selectVfxSheetFrameIndex(sheet.spec, col.ageTicks, p.tier ?? 0, { tierRow: p.tierRow });
            spr.texture = sheet.frames[frameIdx]!;
            spr.anchor.set(sheet.spec.anchor[0], sheet.spec.anchor[1]);
            spr.position.set(col.x, eye ? col.y - spanZ * (1 - sheet.spec.anchor[1]) : col.y);
            const scaleX = sheet.spec.bindHitboxScale ? (rw * (eye ? 2.65 : 2.2)) / sheet.spec.cellWidth : 1;
            const scaleY = sheet.spec.bindHitboxScale ? Math.max(0.7, spanZ / sheet.spec.cellHeight) : 1;
            spr.scale.set(p.facing * scaleX, scaleY);
            spr.blendMode = sheet.spec.blendMode;
            spr.tint = p.tint ?? 0xffffff;
            spr.alpha = cf;
            spr.visible = true;
          } else if (eye) {
            const spear = classFrame(p.vfxType, p.skillId ?? '', 0, 2) === 6;
            const x = col.x, y = col.y - spanZ * .5;
            const dx = spear ? rw * p.facing : 0, dy = spear ? 0 : spanZ * .5;
            node!.gfx.moveTo(x - dx, y - dy).lineTo(x + dx, y + dy)
              .stroke({ width: 7, color: 0xb47cff, alpha: .7 * cf })
              .moveTo(x - dx, y - dy).lineTo(x + dx, y + dy)
              .stroke({ width: 3, color: 0xffefae, alpha: cf });
          } else {
            this.drawProceduralColumn(node!.gfx, col.x, col.y, rw, spanZ, cp, isFire);
          }
        });
        continue;
      }

      // The EX wave travels upright. Its footprint is the thin cutting
      // edge, not the full depth of the combat lane.
      const waveOrb = p.skillId === 'asura_w' && p.vfxType === 'wave_orb_loop';
      const shadowW = waveOrb ? spanX * .32 : drawWave ? 19 : Math.max(18, spanX * .44);
      const shadowH = waveOrb ? shadowW * .34 : drawWave ? 5 : Math.max(7, spanY * .28);
      node.shadow.ellipse(cx, cy, shadowW, shadowH)
        .fill({ color: 0x0d121d, alpha: (waveOrb ? .28 : .35) * fadeOut });

      let bodyY = cy - p.z - spanZ * 0.45;
      // A travelling laser initially straddles the player. Crop its tail to the
      // barrel until the bolt separates, without extending the forward hit plane.
      const exit = muzzle && p.skillId === 'launcher_d' && p.shape === 'rect' && p.facing === muzzle.facing &&
        muzzle.x > p.bounds.xMin && muzzle.x < p.bounds.xMax ? muzzle : undefined;
      const tip = p.facing === 1 ? p.bounds.xMax : p.bounds.xMin;
      const length = exit ? Math.abs(tip - exit.x) : spanX;
      if (exit) bodyY += (exit.y - bodyY) * Math.min(1, (spanX - length) / 40);

      if (sheet) {
        const frameIdx = drawWave ? drawSwordWaveFrame(p.ageTicks) : node.bladeFrame ?? (eye || transformed ? classFrame(p.vfxType, p.skillId ?? '', p.ageTicks, sheet.spec.framePeriodTicks)
          : selectVfxSheetFrameIndex(sheet.spec, p.ageTicks, p.tier ?? 0, { tierRow: p.tierRow }));
        node.sprite.texture = sheet.frames[frameIdx]!;
        node.sprite.anchor.set(sheet.spec.anchor[0], sheet.spec.anchor[1]);
        // Rectangular streams are anchored at the muzzle, not the midpoint of their bounds.
        const offset = p.shape === 'rect' || node.bladeFrame !== undefined ? (sheet.spec.anchor[0] - .5) * spanX * p.facing : 0;
        node.sprite.position.set(exit?.x ?? cx + offset, bodyY);
        const sx = exit ? length / (sheet.spec.cellWidth * (1 - sheet.spec.anchor[0]))
          : sheet.spec.bindHitboxScale ? spanX / sheet.spec.cellWidth : 1;
        const sy = sheet.spec.bindHitboxScale ? Math.max(0.65, (spanY * 0.72 + spanZ * 0.55) / sheet.spec.cellHeight) : 1;
        node.sprite.scale.set(p.facing * (eye ? sy : exit ? sx : Math.max(0.45, sx)), Math.max(0.45, sy));
        node.sprite.blendMode = sheet.spec.blendMode;
        const isFireOrb =
          p.skillId === 'el_lantern_firebomb' ||
          p.skillId === 'kun_f' ||
          p.vfxType.includes('fire') ||
          p.vfxType.includes('flame') ||
          p.vfxType.includes('meteor');
        const orbTint = p.skillId === 'el_void' ? 0x9955ed : isFireOrb ? 0xff7a33 : 0x89caff;
        node.sprite.tint = p.tint ?? (sheetKey === 'wave_orb_loop' ? orbTint : 0xffffff);
        node.sprite.alpha = fadeOut;
        node.sprite.visible = true;
        if (waveOrb) {
          // Additive blending erases all four rotating lobes on sunlit
          // terrain. Keep a round silhouette, independent of lane depth.
          const size = clamp(spanX * 1.16, 85, 214) / sheet.spec.cellWidth;
          node.sprite.scale.set(p.facing * size, size);
          node.sprite.blendMode = 'normal';
          node.sprite.tint = 0x99c6ff;
          node.sprite.alpha *= .96;
        }
        if (drawWave && bank?.has('skyCrescent')) {
          // Keep the dedicated full-effects sheet as a trail. Both
          // quality levels use the same leading edge and travel clock.
          const front = node.columnSprites[0] ??= node.root.addChild(new Sprite());
          projectilePaint(bank, {sprite: front, shadow: node.shadow}, p, fadeOut, false);
          node.sprite.alpha *= .55;
          node.sprite.x -= 23 * p.facing;
        }

        // Subtle ground furrow under advancing crescent wave
        if (p.shape === 'crescent' && !drawWave && !transformed && node.bladeFrame === undefined) {
          node.shadow
            .ellipse(cx, cy, spanX * 0.48, spanY * 0.34)
            .stroke({ color: (p.tier ?? 0) >= 1 ? 0x8f92ff : 0x47c5fc, width: 2, alpha: 0.62 * fadeOut });
        }
        continue;
      }

      // Procedural fallback strictly matching world `bounds`
      this.drawProceduralProjectile(node.gfx, node.shadow, p, cx, cy, bodyY, length, spanY, spanZ, lifeRatio, fadeOut, tick);
    }

    for (const [id, node] of this.nodes.entries()) {
      if (!aliveIds.has(id)) {
        this.root.removeChild(node.root);
        node.root.destroy({ children: true });
        this.nodes.delete(id);
      }
    }
  }

  private drawProceduralColumn(
    g: Graphics,
    x: number,
    y: number,
    halfW: number,
    height: number,
    progress: number,
    isFire: boolean,
  ): void {
    const rise = Math.sin(Math.min(1, progress * 1.4) * Math.PI * 0.5);
    const fade = clamp((1 - progress) * 1.35, 0, 1);
    const h = height * (0.45 + 0.55 * rise);
    if (isFire) {
      g.poly([x - halfW * 0.85, y, x - halfW * 0.35, y - h * 0.72, x, y - h, x + halfW * 0.38, y - h * 0.7, x + halfW * 0.85, y])
        .fill({ color: 0xff5d21, alpha: 0.68 * fade })
        .poly([x - halfW * 0.42, y, x, y - h * 0.78, x + halfW * 0.42, y])
        .fill({ color: 0xffe07d, alpha: 0.9 * fade });
    } else {
      g.poly([x - halfW * 0.78, y, x - halfW * 0.25, y - h * 0.86, x + halfW * 0.08, y - h, x + halfW * 0.62, y - h * 0.6, x + halfW * 0.75, y])
        .fill({ color: 0x62d8ff, alpha: 0.72 * fade })
        .stroke({ color: 0xdff8ff, width: 2, alpha: fade });
    }
  }

  private drawProceduralProjectile(
    g: Graphics,
    shadow: Graphics,
    p: ProjectileVisualSnapshot,
    cx: number,
    cy: number,
    bodyY: number,
    spanX: number,
    spanY: number,
    spanZ: number,
    _lifeRatio: number,
    fade: number,
    tick: number,
  ): void {
    const dir = p.facing;
    const charged = (p.tier ?? 0) >= 1;
    const primary = p.tint ?? (p.vfxType === 'asura_eye_skills' ? 0xffd875
      : p.vfxType === 'transform_aura_sheets' ? 0xffe46b : charged ? 0x8f92ff : 0x47c5fc);

    if (p.shape === 'crescent') {
      const rx = Math.max(24, spanX * 0.52);
      const ry = Math.max(28, spanY * 0.55 + spanZ * 0.25);
      const leadX = cx + dir * rx * 0.45;
      const tailX = cx - dir * rx * 0.6;
      shadow
        .ellipse(cx, cy, rx, Math.max(10, spanY * 0.42))
        .stroke({ color: primary, width: 2.2, alpha: 0.65 * fade });
      g.moveTo(tailX, bodyY - ry)
        .quadraticCurveTo(leadX + dir * rx * 0.45, bodyY, tailX, bodyY + ry)
        .quadraticCurveTo(cx + dir * rx * 0.15, bodyY, tailX, bodyY - ry)
        .fill({ color: primary, alpha: 0.72 * fade })
        .stroke({ color: charged ? 0xffd875 : 0xfffede, width: charged ? 3.2 : 2.2, alpha: fade });
      return;
    }

    if (p.shape === 'orb') {
      const r = Math.max(16, Math.min(spanX, spanZ) * 0.45);
      const spin = tick * 0.22;
      g.circle(cx, bodyY, r)
        .fill({ color: primary, alpha: 0.42 * fade })
        .stroke({ color: 0xffffff, width: 2.2, alpha: fade });
      for (let i = 0; i < 3; i++) {
        const a = spin + (i * Math.PI * 2) / 3;
        g.moveTo(cx, bodyY)
          .lineTo(cx + Math.cos(a) * r, bodyY + Math.sin(a) * r)
          .stroke({ color: 0xdff8ff, width: 1.8, alpha: 0.8 * fade });
      }
      return;
    }

    // Stylized tapered beam / flame plume fallback (zero raw stacked engineering rectangles)
    const isFlame = p.vfxType.includes('flame') || p.vfxType.includes('fire');
    const thickness = Math.max(14, spanZ * (isFlame ? 0.55 : 0.35));
    const halfT = thickness * 0.5;
    const beamCol = p.tint ?? (isFlame ? 0xff6e2b : 0x52e8ff);
    const coreCol = isFlame ? 0xffe07d : 0xffffff;
    const tipX = dir === 1 ? p.bounds.xMax : p.bounds.xMin;
    const originX = tipX - dir * spanX;
    const shoulderX = tipX - dir * Math.min(28, spanX * 0.22);
    const tailHalf = isFlame ? halfT * 0.36 : halfT * 0.85;
    const leadHalf = isFlame ? halfT * 1.15 : halfT * 0.72;
    g.poly([
      originX, bodyY - tailHalf,
      shoulderX, bodyY - leadHalf,
      tipX, bodyY,
      shoulderX, bodyY + leadHalf,
      originX, bodyY + tailHalf,
    ]).fill({ color: beamCol, alpha: 0.55 * fade });
    g.poly([
      originX, bodyY - tailHalf * 0.42,
      shoulderX, bodyY - leadHalf * 0.36,
      tipX, bodyY,
      shoulderX, bodyY + leadHalf * 0.36,
      originX, bodyY + tailHalf * 0.42,
    ]).fill({ color: coreCol, alpha: 0.92 * fade });
    g.ellipse(originX, bodyY, Math.max(6, tailHalf * 0.7), Math.max(6, tailHalf * 1.15))
      .fill({ color: coreCol, alpha: 0.8 * fade });
  }

  /** WS-5B §2.2 #2: Procedural falling_barrage (Z=0 shadow + pre-impact spot + high-altitude stream + 2:1 impact ring). */
  private drawFallingBarrage(
    g: Graphics,
    shadow: Graphics,
    p: ProjectileVisualSnapshot,
    fade: number,
    tick: number,
  ): void {
    const drops: readonly BarrageDropSnapshot[] =
      p.barrageDrops && p.barrageDrops.length > 0
        ? p.barrageDrops
        : [
            {
              x: p.x,
              y: p.y,
              z: p.z,
              groundY: p.y,
              phase: p.z <= 12 ? 'impact' : 'falling',
            },
          ];
    const isTomb = p.vfxType.includes('tomb') || p.skillId?.includes('tombstone');
    const isFire = p.vfxType.includes('fire') || p.vfxType.includes('flame') || p.vfxType.includes('kun_');
    const mainCol = p.tint ?? (isTomb ? 0xb166ff : isFire ? 0xff7a33 : 0x72dcff);
    const coreCol = isTomb ? 0xefe0ff : isFire ? 0xffe48a : 0xffffff;

    for (const drop of drops) {
      const altRatio = clamp(drop.z / 320, 0, 1);
      const shadowScale = 0.45 + 0.55 * (1 - altRatio);
      const rx = 22 * shadowScale;
      const ry = 10 * shadowScale;

      // Mandatory Z=0 perspective ground shadow + pre-impact light spot
      shadow
        .ellipse(drop.x, drop.groundY, rx, ry)
        .fill({ color: 0x0d121d, alpha: 0.4 * fade })
        .ellipse(drop.x, drop.groundY, rx * 0.82, ry * 0.82)
        .stroke({ color: mainCol, width: 1.6, alpha: (0.45 + 0.45 * (1 - altRatio)) * fade });

      const tipY = drop.groundY - drop.z;
      if (drop.phase === 'impact' || drop.z <= 14) {
        const ringR = 26 + ((tick + p.id) % 8) * 3;
        g.ellipse(drop.x, drop.groundY, ringR, ringR * 0.48)
          .stroke({ color: mainCol, width: 2.6, alpha: 0.85 * fade })
          .ellipse(drop.x, drop.groundY, ringR * 0.55, ringR * 0.26)
          .stroke({ color: coreCol, width: 1.8, alpha: 0.9 * fade });
      }
      if (drop.phase !== 'telegraph') {
        const tailLen = Math.min(128, Math.max(46, 52 + drop.z * 0.32));
        const slant = p.facing * 14;
        g.poly([
          drop.x - slant - 4,
          tipY - tailLen,
          drop.x - slant + 4,
          tipY - tailLen,
          drop.x + 2,
          tipY,
          drop.x - 2,
          tipY,
        ])
          .fill({ color: mainCol, alpha: 0.68 * fade })
          .moveTo(drop.x - slant, tipY - tailLen * 0.85)
          .lineTo(drop.x, tipY)
          .stroke({ color: coreCol, width: 2.4, alpha: 0.92 * fade });
      }
    }
  }

  /** WS-5B §2.2 #2: Procedural floating_array (2:1 elliptical orbit sorted by Y + volley blade heading). */
  private drawFloatingArray(
    g: Graphics,
    shadow: Graphics,
    p: ProjectileVisualSnapshot,
    fade: number,
    tick: number,
  ): void {
    const sats: readonly ArraySatelliteSnapshot[] =
      p.arraySatellites && p.arraySatellites.length > 0
        ? p.arraySatellites
        : [{ angleRad: tick * 0.08, x: p.x, y: p.y, z: p.z, mode: 'orbit' }];
    const isBeads = p.skillId?.includes('exorcist') || p.vfxType.includes('bead');
    const col = p.tint ?? (isBeads ? 0xffe46b : 0x72dcff);

    for (const sat of sats) {
      const sy = sat.y - sat.z;
      shadow
        .ellipse(sat.x, sat.y, 11, 5)
        .fill({ color: 0x0d121d, alpha: 0.28 * fade });
      if (isBeads) {
        g.circle(sat.x, sy, sat.mode === 'volley' ? 9 : 7)
          .fill({ color: col, alpha: 0.85 * fade })
          .stroke({ color: 0xffffff, width: 1.8, alpha: 0.92 * fade });
      } else {
        const heading = sat.mode === 'volley' ? (p.facing === 1 ? 0.12 : Math.PI - 0.12) : sat.angleRad;
        const cos = Math.cos(heading);
        const sin = Math.sin(heading) * 0.45;
        const tipX = sat.x + cos * 26;
        const tipY = sy + sin * 26;
        const tailX = sat.x - cos * 22;
        const tailY = sy - sin * 22;
        const nx = -sin * 5;
        const ny = cos * 5;
        g.poly([tipX, tipY, sat.x + nx, sy + ny, tailX, tailY, sat.x - nx, sy - ny])
          .fill({ color: col, alpha: (sat.mode === 'volley' ? 0.92 : 0.78) * fade })
          .stroke({ color: 0xffffff, width: 1.5, alpha: 0.95 * fade });
        if (sat.mode === 'volley') {
          g.moveTo(tailX - cos * 18, tailY - sin * 18)
            .lineTo(tipX, tipY)
            .stroke({ color: 0xdff8ff, width: 2.2, alpha: 0.85 * fade });
        }
      }
    }
  }

  public clear(): void {
    for (const node of this.nodes.values()) {
      this.root.removeChild(node.root);
      node.root.destroy({ children: true });
    }
    this.nodes.clear();
  }

  public destroy(): void {
    this.clear();
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
    }
  }
}

interface FieldNode {
  device?: Sprite;
  phantom?: {body:Sprite;blade:Sprite};
  readonly root: Container;
  readonly gfx: Graphics;
  readonly sprite: Sprite;
}

function summonFrame(f: FieldVisualSnapshot): number {
  if (f.kind === 'shadow_recorder' || f.dedupeKey === 'kun_six_paths') return 3;
  // V35 gives both autonomous robots and spirit beasts the summon_ai kind.
  if (f.dedupeKey?.includes('ez8') || f.dedupeKey === 'mechanic_airdrop') return 1;
  if (f.dedupeKey?.startsWith('mechanic_')) return f.kind === 'turret' ? 0 : 1;
  if (f.kind === 'summon_ai' || f.dedupeKey === 'summoner_kuruta') return 2;
  return 0;
}

interface FieldOccluder { readonly x: number; readonly y: number; readonly hp?: number }

/** Keep the air lane clear of target bars. Blend the offset only on approach.
 * Damage, homing and the ground marker continue to use the actual field position. */
function allyPlacement(f: FieldVisualSnapshot, targets: readonly FieldOccluder[]) {
  if (f.team !== 'player' || !f.dedupeKey) return;
  const drone = f.dedupeKey === 'te_g_core' || f.dedupeKey === 'mechanic_g_series';
  const flying = drone || f.dedupeKey === 'te_gale_force';
  if (!flying && typeof getFieldSheetSpec('voyage_companions')?.frameByField?.[f.dedupeKey] !== 'number') return;
  let near = 0;
  for (const e of targets) {
    if ((e.hp ?? 1) <= 0) continue;
    near = Math.max(near,clamp((145 - Math.hypot(f.x-e.x,(f.y-e.y)*1.15))/90,0,1));
  }
  const tracking = drone && f.droneForm === 3;
  const nominal = (f.z ?? 0) + (drone ? (tracking?64:34) : 102);
  const baseline = Math.max(128, nominal);
  const lift = flying
    ? Math.max(0,baseline + ((tracking ? 196 : 182) - baseline) * near - nominal)
    : 31 * near;
  const retreat = tracking ? 92 : flying ? 38 : 20;
  const dx = -(f.facing ?? 1) * retreat * near;
  return {dx, lift, scale: flying ? 1 : 1-.16*near};
}

// Legacy V34 summons pursuing the same enemy can stack within a few pixels of
// one another. Only fan out true micro-overlaps (|dx|<24 && |dy|<18); dispersed
// V35 formation summons stay grounded at their authoritative (x, y) even when
// engaging a boss at close range or clamped near a wall.
function companionOffsets(fields: readonly FieldVisualSnapshot[], targets: readonly FieldOccluder[]) {
  const pending = fields.filter(f=>f.kind==='summon_ai' && f.dedupeKey?.startsWith('summoner_'))
    .sort((a,b)=>a.id-b.id);
  const layout = new Map<number, {dx:number; lift:number; scale:number}>();
  for(const first of pending) {
    if(layout.has(first.id)) continue;
    const cluster = pending.filter(f=>!layout.has(f.id) && Math.abs(f.x-first.x)<24 && Math.abs(f.y-first.y)<18);
    if (cluster.length <= 1) continue;
    // Blend through the last stretch of the pursuit instead of snapping up
    // on the tick that stacked silhouettes first overlap a target.
    let overlap = 0, center = first.x;
    for (const e of targets) if ((e.hp??1)>0) {
      const distance = Math.hypot(first.x-e.x,(first.y-e.y)*1.3);
      const amount = clamp((94-distance)/55,0,1);
      if(amount>overlap) {
        center=e.x;
        overlap=amount;
      }
    }
    const cols = Math.min(4,cluster.length);
    const cx = cluster.reduce((sum,f)=>sum+f.x,0)/cluster.length;
    cluster.forEach((f,i)=>{
      const row = Math.floor(i/cols);
      const count = Math.min(cols,cluster.length-row*cols);
      const wide = cluster.length>3;
      const rank = i%cols-(count-1)/2;
      const spacing = wide ? 69 : 85;
      const regular = cx+rank*spacing;
      // Leave a central gap for the boss silhouette and its health bar.
      const side = i%cols-Math.ceil(count/2);
      const flank = center+(side<0 ? -86+(side+1)*spacing : 86+side*spacing);
      const dx = regular+(flank-regular)*overlap-f.x;
      const lift = 24+58*overlap+row*70+Math.cos((i%cols)*Math.PI)*4;
      layout.set(f.id,{dx,lift,scale:wide ? .64 : .77});
    });
  }
  return layout;
}

/**
 * World-space renderer for unified V34 `activeFields[]` (ghost circles, traps, moving orbs, summons, shadow clones).
 * Completely independent of `VfxPriorityPool(54)`.
 */
export interface AimReticleDiagSnapshot {
  readonly active: boolean;
  readonly colorHex: string;
  readonly outerAlpha: number;
  readonly overlapsSolidDanger: boolean;
}

export class FieldArtLayer {
  public readonly root = new Container();
  public readonly companionBounds: DamageBoundsRect[] = [];
  public lastAimReticleDiag: AimReticleDiagSnapshot | null = null;
  private readonly nodes = new Map<number, FieldNode>();
  private objects?: ReadonlyMap<string, Texture>;
  private actorSheet?: { readonly frames: readonly Texture[]; readonly comboStart?:number };

  constructor(private loader?: V34SheetLoader<Texture>) {
    this.root.sortableChildren = true;
  }

  public setSheetLoader(loader?: V34SheetLoader<Texture>, objects?: ReadonlyMap<string, Texture>): void {
    this.loader = loader;
    this.objects = objects;
  }

  /** Supply current player ActorSheet so Kunoichi shadow_clone_finish replays 1:1 flame silhouettes (tint 0xff6e2b, alpha 0.68). */
  public setActorSheet(sheet?: { readonly frames: readonly Texture[]; readonly comboStart?:number }): void {
    this.actorSheet = sheet;
  }

  /** Mirror latest ChargeAim reticle diagnostic snapshot for QA inspection without mutating `root.children`. */
  public recordAimReticleDiag(diag: AimReticleDiagSnapshot | null): void {
    this.lastAimReticleDiag = diag;
  }

  public get activeNodeCount(): number {
    return this.nodes.size;
  }

  public sync(
    fields: readonly FieldVisualSnapshot[],
    tick: number,
    simplifiedEffects = false,
    targets: readonly FieldOccluder[] = [],
    mechanics?: ClassArtSnapshot,
    bank?: SkillBank,
    deviceStartup?: string,
  ): void {
    const aliveIds = new Set<number>();
    this.companionBounds.length=0;
    const offsets = fields.length && (bank||!simplifiedEffects) ? companionOffsets(fields,targets) : undefined;

    for (const f of fields) {
      aliveIds.add(f.id);
      let node = this.nodes.get(f.id);
      if (!node) {
        const root = new Container();
        const sprite = new Sprite();
        const gfx = new Graphics();
        sprite.visible = false;
        root.addChild(sprite, gfx);
        this.root.addChild(root);
        node = { root, gfx, sprite };
        this.nodes.set(f.id, node);
      }

      const tail=['dk_spectral_array','kun_fire_whirl','witch_heated_stones','witch_drill_teeth','spitfire_sensor_arc'].includes(f.dedupeKey??'')?2:20;
      const fade=clamp(f.remainingTicks/tail,0,1);
      const color = resolveFieldSemanticColor(f);
      node.root.zIndex = Math.round(f.y) - 1;
      node.gfx.clear();
      node.sprite.visible = false;
      node.sprite.label = 'Sprite';
      node.sprite.rotation=0;
      if(node.phantom)node.phantom.body.visible=node.phantom.blade.visible=false;
      if(node.device)node.device.visible=false;
      if(bank&&f.dedupeKey==='spitfire_black_roses'&&f.totalTicks===300){
        const dir=f.facing??1;
        if(!node.device){node.device=new Sprite();node.root.addChildAt(node.device,0)}
        // Each frame has two gunners. Separate the two ranks in depth.
        paintSprite(node.device,bank,'squad',f.isAttacking?1:0,f.x-dir*44,f.y-18,
          139,101,dir,fade*(simplifiedEffects?.64:.91),.5,.92);
      }
      if(bank&&!f.ridden&&deviceStartup!==f.skillId&&(f.dedupeKey==='witch_heated_stones'||f.dedupeKey==='witch_drill_teeth')){
        const fire=f.dedupeKey==='witch_heated_stones',dir=f.facing??1;
        if(!node.device){node.device=new Sprite();node.root.addChildAt(node.device,0)}
        // A mounted device already lives on WorldActor. An independent one
        // needs its own base beneath the moving fire or ice, on both settings.
        paintSprite(node.device,bank,fire?'furnace':'drill',Math.floor(f.ageTicks/5)%2,
          f.x-dir*(fire?102:55),f.y+3,167,111,dir,fade,.5,1);
      }
      if(mechanics?.round4 && bank && this.actorSheet && (
         (this.actorSheet.comboStart!==undefined && f.dedupeKey==='cp01_wm_sword_phantom') ||
         f.dedupeKey==='sm_blade_phantom')){
        if(!node.phantom){
          const body=new Sprite(),blade=new Sprite();
          node.root.addChildAt(body,0);node.root.addChildAt(blade,1);
          node.phantom={body,blade};
        }
        paintSwordPhantom(bank,this.actorSheet,node.phantom.body,node.phantom.blade,f,fade,simplifiedEffects);
      }

      // WS-5B §2.2 #5: Kunoichi 1:1 ActorSheet flame replay (permanent procedural, zero independent art frames)
      const effectiveKind = f.kindV36 ?? f.kind;
      if (effectiveKind === 'shadow_clone_finish') {
        const sr = f.shadowReplay;
        const tintHex = sr?.tintHex ?? 0xff6e2b;
        const py = f.y - (f.z ?? 0);
        node.gfx
          .ellipse(f.x, f.y, 28, 10)
          .fill({ color: tintHex, alpha: 0.22 * fade })
          .stroke({ color: tintHex, width: 2.2, alpha: 0.88 * fade });
        if (!simplifiedEffects && this.actorSheet && this.actorSheet.frames.length > 0) {
          const clipIdx = clamp(sr?.poseClip ?? 3, 0, this.actorSheet.frames.length - 1);
          const spr = node.sprite;
          spr.texture = this.actorSheet.frames[clipIdx]!;
          spr.anchor.set(0.5, 126 / 136);
          spr.position.set(f.x, py);
          spr.scale.set(sr?.facing ?? f.facing ?? 1, 1);
          spr.blendMode = 'normal';
          spr.tint = tintHex;
          spr.alpha = 0.68 * fade;
          spr.visible = true;
        } else {
          node.gfx
            .poly([f.x, py - 62, f.x + 15, py - 30, f.x, py - 6, f.x - 15, py - 30])
            .fill({ color: tintHex, alpha: 0.68 * fade })
            .stroke({ color: 0xffdf99, width: 1.6, alpha: 0.9 * fade });
        }
        continue;
      }

      // Keep the previous sheet or geometry while an optional atlas is loading.
      // Reuse this node's sole sprite. Never tick or draw a second entity.
      const ally = mechanics?.round4 ? allyPlacement(f,targets) : undefined;
      const extra = !simplifiedEffects && mechanics?.round4 ? round4Field(f,mechanics.mechanicDroneForm) : undefined;
      const loaded = extra ? this.loader?.getFieldSheet(extra.sheet) : undefined;
      if (extra && !loaded) void this.loader?.loadFieldSheet(extra.sheet);
      // A contract changes only its texture on decode. Keep the static sprite's
      // ground pin, formation hover, tethers, tint and fade on both rows.
      const animatedContract = extra?.sheet === 'summoner_contracts_anim' ? extra : undefined;
      // Don't flash a generic green beast or a turret before an ally decodes.
      if (mechanics?.round4 && bank && !loaded &&
          fieldPaint(bank,node.sprite,node.gfx,f,fade,simplifiedEffects,this.actorSheet,ally??offsets?.get(f.id))) {
        const s=node.sprite;
        if(ally||f.kind==='summon_ai'||f.kind==='turret'){
          const left=s.x-s.width*.5,top=s.y-s.height*s.anchor.y;
          this.companionBounds.push({left,right:left+s.width,top,bottom:top+s.height});
        }
        continue;
      }
      if (ally && !loaded) {
        this.drawAllyMark(node.gfx,{...f,x:f.x+ally.dx,y:f.y-ally.lift},fade);
        continue;
      }
      if (extra && loaded && !animatedContract) {
        const s=node.sprite;
        const offset=ally??offsets?.get(f.id);
        const scale=extra.scale*(offset?.scale??1);
        const x=Math.round(f.x+(offset?.dx??0));
        const y=Math.round(f.y-(f.z??0)-extra.lift-(offset?.lift??0));
        s.texture=loaded.frames[extra.frame]!;
        s.anchor.set(...loaded.spec.anchor);
        s.position.set(x,y);
        s.scale.set((f.facing??1)*scale,scale);
        s.blendMode=loaded.spec.blendMode;
        s.tint=0xffffff;
        s.alpha=(extra.sheet==='sb_ghosts_atlas' ? .78 : .96)*fade;
        if(ally){
          const w=loaded.spec.cellWidth*scale*.40;
          const h=loaded.spec.cellHeight*scale;
          const foot=y+(1-loaded.spec.anchor[1])*h;
          this.companionBounds.push({left:x-w,right:x+w,top:foot-.90*h,bottom:foot});
          if(extra.sheet==='voyage_companions' && f.dedupeKey!=='te_gale_force'){
            node.gfx.ellipse(f.x,f.y,14,4).fill({color:0x111525,alpha:.38*fade});
          }
        }
        s.visible=true;
        continue;
      }
      // These devices already have dedicated, required art in the class bundle.
      // Their unified field owns the only sprite, including its ground anchor.
      const drone = f.dedupeKey === 'mechanic_g_series';
      const robot = f.dedupeKey === 'mechanic_rx78' || f.dedupeKey === 'mechanic_tempest';
      const device = drone || robot ? this.objects?.get(drone ? 'drone' : 'robot') : undefined;
      if (device && !simplifiedEffects) {
        const unit = node.sprite;
        unit.texture = device;
        unit.anchor.set(.5, 1);
        const h = f.dedupeKey === 'mechanic_tempest' ? 58 : 36;
        unit.scale.set((f.facing ?? 1) * h / device.height, h / device.height);
        unit.position.set(f.x, f.y - (f.z ?? 0) - (drone ? 42 + Math.sin(tick * .13) * 4 : 0));
        unit.tint = 0xffffff;
        unit.blendMode = 'normal';
        unit.alpha = fade;
        unit.visible = true;
        continue;
      }
      if (f.vfxType === 'suction_vortex_loop' && !simplifiedEffects) {
        // Black Hole is a stationary field, but its frames live in Pack 2.
        const vortex = this.loader?.getVfxSheet(f.vfxType);
        if (!vortex) void this.loader?.loadVfxSheet(f.vfxType);
        else {
          const {spec, frames} = vortex;
          const fx = node.sprite;
          fx.texture = frames[selectVfxSheetFrameIndex(spec, f.ageTicks)]!;
          fx.anchor.set(...spec.anchor);
          fx.position.set(f.x, f.y - (f.z ?? 0) - 35);
          fx.scale.set(f.radius * 2 / spec.cellWidth, f.radius * 1.22 / spec.cellHeight);
          fx.blendMode = spec.blendMode;
          fx.tint = 0xb166ff;
          fx.alpha = .8 * fade;
          fx.visible = true;
          continue;
        }
      }
      // Six Paths still carries the generic fire_ninjutsu tag in V34 snapshots.
      const useUnit = f.kind === 'shadow_recorder' || f.dedupeKey === 'kun_six_paths' || f.dedupeKey?.includes('ez8');
      const contract = animatedContract && loaded ? animatedContract.frame
        : f.dedupeKey && f.vfxType === 'summons_mech_atlas'
          ? getFieldSheetSpec('summoner_contracts')?.frameByField?.[f.dedupeKey] : undefined;
      const sheetKey = simplifiedEffects || f.vfxType === 'suction_vortex_loop' ? null
        : animatedContract && loaded ? animatedContract.sheet
        : contract !== undefined ? 'summoner_contracts' : useUnit ? 'summons_mech_atlas' : f.vfxType;
      const sheet = loaded ?? (sheetKey ? this.loader?.getFieldSheet(sheetKey) : undefined);
      if (sheetKey && !sheet) void this.loader?.loadFieldSheet(sheetKey);
      if (sheet) {
        const frameIdx = contract ?? (
          sheet.spec.framePeriodTicks <= 0
            ? summonFrame(f)
            : Math.floor(Math.max(0, f.ageTicks) / sheet.spec.framePeriodTicks) %
              Math.max(1, sheet.spec.frameCount));
        node.sprite.texture = sheet.frames[frameIdx]!;
        node.sprite.anchor.set(sheet.spec.anchor[0], sheet.spec.anchor[1]);
        node.sprite.position.set(f.x, f.y - (f.z ?? 0));
        if (sheet.spec.bindFieldRadius) {
          const sx = (f.radius * 2) / sheet.spec.cellWidth;
          node.sprite.scale.set(sx, sx);
        } else if (f.dedupeKey === 'mechanic_ez8') {
          const scale = 29 / 72;
          node.sprite.scale.set((f.facing ?? 1) * scale, scale);
        } else if (f.dedupeKey === 'mechanic_airdrop') {
          node.sprite.scale.set(.72);
          node.sprite.y -= 112 * (1 - (f.ageTicks % 28) / 28);
        } else {
          node.sprite.scale.set(f.facing ?? 1, 1);
        }
        node.sprite.blendMode = sheet.spec.blendMode;
        node.sprite.tint = sheetKey === 'magic_circle_base' ? color : 0xffffff;
        node.sprite.alpha = 0.85 * fade;
        const isSummonerContract = f.kind === 'summon_ai' && Boolean(f.dedupeKey?.startsWith('summoner_'));
        const offset = offsets?.get(f.id);
        const halfWidth = animatedContract ? 57 : contract === undefined ? 62 : 48;
        const height = animatedContract ? 110 : contract === undefined ? 123 : 102;
        if (offset) {
          const hover = Math.round(Math.sin(f.ageTicks*.09+f.id)*2);
          const left = Math.round(f.x+offset.dx);
          const foot = Math.round(f.y-(f.z??0)-offset.lift+hover);
          node.sprite.position.set(left,foot);
          node.sprite.scale.set((f.facing??1)*offset.scale,offset.scale);
          node.sprite.alpha=.95*fade;
          const half = halfWidth*offset.scale;
          this.companionBounds.push({left:left-half,right:left+half,top:foot-height*offset.scale,bottom:foot});
          node.gfx.ellipse(f.x,f.y,9,3).stroke({width:1,color,alpha:.56*fade})
            .moveTo(f.x,f.y).quadraticCurveTo(left,foot+26,left,foot)
            .stroke({width:1.2,color,alpha:.27*fade});
        } else if (isSummonerContract) {
          const left = Math.round(f.x);
          const foot = Math.round(f.y - (f.z ?? 0));
          this.companionBounds.push({
            left: left - halfWidth,
            right: left + halfWidth,
            top: foot - height,
            bottom: foot,
          });
        }
        node.sprite.visible = true;
        continue;
      }

      this.drawProceduralField(node.gfx, f, color, fade, tick, simplifiedEffects);
    }

    for (const [id, node] of this.nodes.entries()) {
      if (!aliveIds.has(id)) {
        this.root.removeChild(node.root);
        node.root.destroy({ children: true });
        this.nodes.delete(id);
      }
    }
  }

  /** Distinct silhouettes, facing and firing cues without any optional atlas requests. */
  private drawAllyMark(g: Graphics, f: FieldVisualSnapshot, fade: number): boolean {
    if (f.team !== 'player' || !f.dedupeKey) return false;
    const key = f.dedupeKey;
    const drone = key === 'te_g_core' || key === 'mechanic_g_series';
    const index = getFieldSheetSpec('voyage_companions')?.frameByField?.[key];
    if (!drone && typeof index !== 'number') return false;
    const form = f.droneForm ?? 1;
    const x = f.x, y = f.y - (f.z ?? 0) - (drone ? (form === 3 ? 64 : 34) : key === 'te_gale_force' ? 78 : 32);
    const tone = drone ? (form === 4 ? 0xffb461 : 0x6ae6fc)
      : [0x7bd5fb,0xc2a6ff,0xff8ea6,0x80ebdc,0xd6a1ef,0xff7350][index!]!;
    const edge = {color:tone, alpha:fade, width:1.8};
    const ink = {color:0x151c31, alpha:.94*fade};
    const X = (offset:number) => x+offset*(f.facing ?? 1);
    if (drone) {
      // G-1 gun, G-2 rotor, G-3 pursuit wing, G-4 double cannon.
      if (form===2) {
        g.ellipse(x,y-10,22,5).stroke(edge).moveTo(x,y-10).lineTo(x,y).stroke(edge);
      } else if (form===3) {
        for(const d of [-1,1]) g.poly([X(8),y,X(-17),y+d*17,X(-10),y+d*3]).fill(ink).stroke(edge);
      } else {
        for(const d of form===4?[-5,5]:[0]) g.moveTo(x,y+d).lineTo(X(form===4?23:18),y+d)
          .stroke({...edge,width:form===4?4:3});
      }
      g.poly([X(-11),y-6,X(5),y-9,X(11),y+3,X(-4),y+9,X(-12),y+3]).fill(ink).stroke(edge);
      g.circle(X(4),y-1,3.7).fill({color:tone,alpha:fade});
    } else {
      // Sword, spider, halo, gunship, bear and dragon.
      if (index===0) g.moveTo(X(-10),y+15).lineTo(X(23),y-15).stroke({...edge,width:3});
      if (index===1) for(const d of [-1,1]) for(const n of [0,8])
        g.moveTo(x,y+2).lineTo(x+d*(14+n),y-5+n).lineTo(x+d*(19+n),y+9+n).stroke(edge);
      if (index===2) g.ellipse(x,y-15,13,5).stroke(edge);
      if (index===3) g.poly([X(-24),y-12,X(24),y,X(-24),y+12,X(-16),y]).fill(ink).stroke(edge);
      if (index===4) for(const d of [-1,1])g.circle(x+d*9,y-10,6).fill(ink).stroke(edge);
      if (index===5) g.poly([X(-4),y,X(-24),y-21,X(-22),y-1,X(-12),y-5,X(-8),y+8]).fill(ink).stroke(edge);
      g.poly([x,y-13,X(12),y-4,X(10),y+9,x,y+17,X(-10),y+9,X(-12),y-4]).fill(ink).stroke(edge);
      g.moveTo(x,y-3).lineTo(X(9),y-1).stroke({...edge,width:3});
    }
    if (f.isAttacking) g.star(X(24),y,4,10,3).fill({color:0xfff1bc,alpha:fade});
    return true;
  }

  private drawProceduralField(
    g: Graphics,
    f: FieldVisualSnapshot,
    color: number,
    fade: number,
    tick: number,
    simplified: boolean,
  ): void {
    const rx = Math.max(16, f.halfW ?? f.radius);
    const ry = Math.max(10, f.halfY ?? f.radius * 0.46);
    const py = f.y - (f.z ?? 0);

    if (f.kind === 'line_trap' || f.shape === 'rect') {
      // Stylized energy lane / ground trap rail (no raw debug rectangle box)
      const skew = Math.min(18, rx * 0.14);
      g.poly([
        f.x - rx + skew, f.y - ry,
        f.x + rx - skew, f.y - ry,
        f.x + rx, f.y,
        f.x + rx - skew, f.y + ry,
        f.x - rx + skew, f.y + ry,
        f.x - rx, f.y,
      ])
        .fill({ color, alpha: 0.16 * fade })
        .stroke({ color, width: 2.2, alpha: 0.82 * fade });
      g.moveTo(f.x - rx * 0.82, f.y)
        .lineTo(f.x + rx * 0.82, f.y)
        .stroke({ color: 0xfff5d6, width: 1.4, alpha: 0.75 * fade });
      for (const side of [-1, 1]) {
        g.star(f.x + side * (rx * 0.86), f.y, 4, 6, 2.5, tick * 0.05)
          .fill({ color: 0xfff5d6, alpha: 0.85 * fade });
      }
      return;
    }

    if (f.kind === 'moving_orb') {
      g.ellipse(f.x, f.y, 18, 7).fill({ color: 0x0d121d, alpha: 0.35 * fade });
      g.circle(f.x, py - 36, Math.max(14, Math.min(42, f.radius * 0.45)))
        .fill({ color, alpha: 0.45 * fade })
        .stroke({ color: 0xffffff, width: 2, alpha: fade });
      return;
    }

    if (f.kind === 'turret' || f.kind === 'summon_ai' || f.kind === 'shadow_recorder') {
      g.ellipse(f.x, f.y, 20, 7).fill({ color: 0x0d121d, alpha: 0.38 * fade });
      const dir = f.facing ?? 1;
      if (f.kind === 'turret') {
        // Stylized tripod mech turret silhouette (no rectangular box placeholder)
        g.moveTo(f.x - 14, py).lineTo(f.x, py - 24).lineTo(f.x + 14, py)
          .stroke({ color: 0x8ba2b5, width: 3, alpha: 0.88 * fade });
        g.poly([f.x - 12, py - 22, f.x - 8, py - 38, f.x + 10, py - 38, f.x + 14, py - 22])
          .fill({ color, alpha: 0.82 * fade })
          .stroke({ color: 0xfff2c7, width: 1.5, alpha: fade });
        g.moveTo(f.x + dir * 6, py - 31).lineTo(f.x + dir * 24, py - 31)
          .stroke({ color: 0xfff2c7, width: 4, alpha: 0.9 * fade });
      } else if (f.kind === 'summon_ai') {
        // Floating crystalline spirit crest
        const hover = Math.sin(tick * 0.14) * 4;
        g.poly([f.x, py - 56 + hover, f.x + 16, py - 32 + hover, f.x, py - 12 + hover, f.x - 16, py - 32 + hover])
          .fill({ color, alpha: 0.72 * fade })
          .stroke({ color: 0xfff8dc, width: 1.8, alpha: fade });
        g.star(f.x, py - 34 + hover, 4, 9, 3.5, tick * 0.08).fill({ color: 0xffffff, alpha: 0.9 * fade });
      } else {
        // Shadow recorder: flame seal ring + ninja crest
        g.ellipse(f.x, f.y, 24, 9).stroke({ color, width: 2, alpha: 0.85 * fade });
        g.poly([f.x, py - 54, f.x + 12, py - 26, f.x, py - 8, f.x - 12, py - 26])
          .fill({ color, alpha: 0.45 * fade })
          .stroke({ color: 0xffdf99, width: 1.6, alpha: 0.88 * fade });
        g.star(f.x, py - 30, 6, 10, 4, tick * 0.06).fill({ color: 0xfff3c4, alpha: 0.85 * fade });
      }
      return;
    }

    // Default: aura_zone / hazard_zone ground magic circle (2:1 perspective)
    const isVajra =
      f.dedupeKey === 'asura_vajra' || (f.vfxType?.toLowerCase().includes('vajra') ?? false);
    const innerRingColor = isVajra ? 0x70e8ff : 0xfff5d6;
    g.ellipse(f.x, f.y, rx, ry)
      .fill({ color, alpha: 0.16 * fade })
      .stroke({ color, width: 2.4, alpha: 0.85 * fade })
      .ellipse(f.x, f.y, rx * 0.78, ry * 0.78)
      .stroke({ color: innerRingColor, width: isVajra ? 1.8 : 1.2, alpha: (isVajra ? 0.86 : 0.65) * fade });

    if (!simplified) {
      for (let i = 0; i < 8; i++) {
        const a = tick * 0.02 + (i * Math.PI) / 4;
        const dx = Math.cos(a) * rx;
        const dy = Math.sin(a) * ry;
        g.moveTo(f.x + dx * 0.78, f.y + dy * 0.78)
          .lineTo(f.x + dx, f.y + dy)
          .stroke({ color, width: 2, alpha: 0.78 * fade });
      }
    }
  }

  public clear(): void {
    this.companionBounds.length=0;
    for (const node of this.nodes.values()) {
      this.root.removeChild(node.root);
      node.root.destroy({ children: true });
    }
    this.nodes.clear();
  }

  public destroy(): void {
    this.clear();
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
    }
  }
}

export interface BlindVignetteSpec {
  readonly visible: boolean;
  readonly centerX: number;
  readonly centerY: number;
  readonly clearRadiusPx: number;
  readonly outerAlpha: number;
  readonly mode: 'off' | 'radial_cutout' | 'simplified_frame';
}

export function computeBlindVignetteSpec(params: {
  readonly active: boolean;
  readonly remainingTicks: number;
  readonly playerWorldX: number;
  readonly playerWorldY: number;
  readonly playerZ: number;
  readonly worldOffsetX?: number;
  readonly simplifiedEffects?: boolean;
}): BlindVignetteSpec {
  if (!params.active || params.remainingTicks <= 0) {
    return {
      visible: false,
      centerX: WORLD_WIDTH * 0.5,
      centerY: WORLD_HEIGHT * 0.5,
      clearRadiusPx: BLIND_CLEAR_RADIUS_PX,
      outerAlpha: 0,
      mode: 'off',
    };
  }
  const fade = params.remainingTicks < 12 ? clamp(params.remainingTicks / 12, 0, 1) : 1;
  const centerX = clamp(params.playerWorldX + (params.worldOffsetX ?? 0), 0, WORLD_WIDTH);
  const centerY = clamp(params.playerWorldY - params.playerZ - 44, 0, WORLD_HEIGHT);
  return {
    visible: true,
    centerX,
    centerY,
    clearRadiusPx: BLIND_CLEAR_RADIUS_PX,
    outerAlpha: BLIND_OUTER_ALPHA * fade,
    mode: params.simplifiedEffects ? 'simplified_frame' : 'radial_cutout',
  };
}

/**
 * Screen-space blind vignette mounted ABOVE `worldLayer`/`spells.root` and BELOW `CriticalOverlayLayer`.
 * Keeps a 240px radius clear spotlight centered on the player (using exact camera worldOffsetX)
 * and degrades cleanly to a lightweight dark frame in `simplifiedEffects`.
 */
export class BlindVignetteLayer {
  public readonly root = new Container();
  private readonly gfx = new Graphics();

  constructor() {
    this.root.addChild(this.gfx);
    this.root.visible = false;
  }

  public sync(params: {
    readonly active: boolean;
    readonly remainingTicks: number;
    readonly playerWorldX: number;
    readonly playerWorldY: number;
    readonly playerZ: number;
    readonly worldOffsetX?: number;
    readonly simplifiedEffects?: boolean;
  }): BlindVignetteSpec {
    const spec = computeBlindVignetteSpec(params);
    this.gfx.clear();
    this.root.visible = spec.visible;
    if (!spec.visible) return spec;

    if (spec.mode === 'simplified_frame') {
      const border = 92;
      this.gfx
        .rect(0, 0, WORLD_WIDTH, border)
        .rect(0, WORLD_HEIGHT - border, WORLD_WIDTH, border)
        .rect(0, border, border, WORLD_HEIGHT - border * 2)
        .rect(WORLD_WIDTH - border, border, border, WORLD_HEIGHT - border * 2)
        .fill({ color: 0x090512, alpha: spec.outerAlpha });
      return spec;
    }

    // Annular wedge mesh covering entire 1280x720 viewport outside the 240px spotlight
    // (works uniformly across WebGL, Canvas fallback, and headless tests without hole triangulation quirks).
    const cx = spec.centerX;
    const cy = spec.centerY;
    const rInner = spec.clearRadiusPx;
    const rOuter = Math.hypot(WORLD_WIDTH, WORLD_HEIGHT) + 64;
    const steps = 36;
    for (let i = 0; i < steps; i++) {
      const a0 = (i * Math.PI * 2) / steps;
      const a1 = ((i + 1) * Math.PI * 2) / steps;
      this.gfx
        .poly([
          cx + Math.cos(a0) * rInner,
          cy + Math.sin(a0) * rInner,
          cx + Math.cos(a0) * rOuter,
          cy + Math.sin(a0) * rOuter,
          cx + Math.cos(a1) * rOuter,
          cy + Math.sin(a1) * rOuter,
          cx + Math.cos(a1) * rInner,
          cy + Math.sin(a1) * rInner,
        ])
        .fill({ color: 0x090512, alpha: spec.outerAlpha });
    }

    // Soft feather bands just inside 240px rim for crisp arcade spotlight feel
    for (const [ratio, alphaMult] of [
      [0.92, 0.35],
      [0.82, 0.16],
    ] as const) {
      this.gfx
        .circle(cx, cy, rInner * ratio)
        .stroke({ color: 0x120a24, width: rInner * 0.14, alpha: spec.outerAlpha * alphaMult });
    }

    return spec;
  }

  public clear(): void {
    this.gfx.clear();
    this.root.visible = false;
  }

  public destroy(): void {
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
    }
  }
}

/**
 * Lightweight critical readability projection layer mounted ABOVE `BlindVignetteLayer` and BELOW `numbersLayer`.
 * Re-projects ONLY active high-danger telegraphs, reflect shields, and counter white-flashes using the exact
 * same camera `worldOffsetX`, guaranteeing 100% visibility even under player blind vignette.
 */
export class CriticalOverlayLayer {
  public readonly root = new Container();
  private readonly gfx = new Graphics();

  constructor() {
    this.root.addChild(this.gfx);
    this.root.visible = false;
  }

  public sync(params: {
    readonly active: boolean;
    readonly telegraphs: readonly ActiveTelegraph[];
    readonly actorTells: readonly CriticalActorTell[];
    readonly worldOffsetX: number;
    readonly tick: number;
    readonly highContrast?: boolean;
  }): void {
    this.gfx.clear();
    const hasContent = params.telegraphs.length > 0 || params.actorTells.length > 0;
    this.root.visible = params.active && hasContent;
    if (!this.root.visible) return;

    this.root.position.set(params.worldOffsetX, 0);
    const hc = Boolean(params.highContrast);

    // 1. Re-project exact ground warning outlines (preserves dashed feints vs solid corner brackets!)
    for (const tg of params.telegraphs) {
      drawGroundWarning(this.gfx, tg, hc);
    }

    // 2. Re-project critical Boss counter white-flashes, reflect shields, Agnes eye, berserk push
    for (const tell of params.actorTells) {
      const cy = tell.y - tell.z - tell.hurtboxHeight * 0.55;
      const rw = Math.max(28, tell.hurtboxHalfW + 14);
      const rh = Math.max(36, tell.hurtboxHeight * 0.56);
      const wMult = hc ? 1.5 : 1;

      switch (tell.kind) {
        case 'counter_white_flash': {
          const pulse = 0.8 + 0.2 * Math.sin(params.tick * 0.45);
          this.gfx
            .ellipse(tell.x, cy, rw, rh)
            .stroke({ color: 0xffffff, width: 3.5 * wMult, alpha: pulse })
            .star(tell.x, cy, 4, rw * 0.9, rw * 0.22, params.tick * 0.08)
            .fill({ color: 0xfff8cc, alpha: 0.72 * pulse });
          break;
        }
        case 'reflect_shield':
        case 'flame_shield':
        case 'spin_deflect': {
          const col =
            tell.kind === 'flame_shield'
              ? 0xff7b36
              : tell.kind === 'spin_deflect'
                ? 0xffdf66
                : 0x66c8ff;
          this.gfx
            .ellipse(tell.x, cy, rw + 4, rh + 4)
            .stroke({ color: col, width: 3.4 * wMult, alpha: 0.95 })
            .ellipse(tell.x, cy, rw - 2, rh - 2)
            .stroke({ color: 0xffffff, width: 1.5 * wMult, alpha: 0.85 });
          break;
        }
        case 'agnes_eye': {
          this.gfx
            .ellipse(tell.x, tell.y - tell.z - tell.hurtboxHeight - 16, 22, 11)
            .fill({ color: 0x2c1442, alpha: 0.9 })
            .stroke({ color: 0xd47aff, width: 2.6 * wMult, alpha: 0.98 })
            .circle(tell.x, tell.y - tell.z - tell.hurtboxHeight - 16, 6)
            .fill({ color: 0xff5a9e, alpha: 0.98 });
          break;
        }
        case 'exposed_head': {
          this.gfx
            .circle(tell.x, tell.y - tell.z - tell.hurtboxHeight * 0.85, 22)
            .stroke({ color: 0xffe44d, width: 3 * wMult, alpha: 0.96 });
          break;
        }
        case 'berserk_push': {
          const r = tell.radiusPx ?? 180;
          const prog = clamp(tell.progress ?? 0.5, 0, 1);
          this.gfx
            .circle(tell.x, tell.y, r)
            .stroke({ color: 0xffffff, width: 3 * wMult, alpha: 0.9 })
            .circle(tell.x, tell.y, Math.max(14, r * prog))
            .stroke({ color: 0xffe066, width: 2.6 * wMult, alpha: 0.92 });
          break;
        }
      }
    }
  }

  public clear(): void {
    this.gfx.clear();
    this.root.visible = false;
  }

  public destroy(): void {
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
    }
  }
}

// ============================================================================
// WS-5B §2.2 #1 & #3: ChargeAim Emerald Reticle Layer & SecondaryTrigger Layer
// Permanently isolated from VfxPriorityPool(54)
// ============================================================================

export const CHARGE_AIM_PRIMARY_HEX = 0x35f2a0; // 翡翠青绿 #35F2A0
export const CHARGE_AIM_CORE_HEX = 0xffffff;    // 纯白中心点 #FFFFFF
export const CHARGE_AIM_STROKE_HEX = 0x0b241a;  // 深墨绿描边 #0B241A
export const CHARGE_AIM_SOLID_DANGER_ALPHA_CAP = 0.45;

/** Check whether a ChargeAim reticle overlaps any active Boss `solid_danger` telegraph. */
export function doesChargeAimOverlapSolidDanger(
  reticle: Pick<ChargeAimVisualSnapshot, 'x' | 'y' | 'radiusX' | 'radiusY'>,
  telegraphs: readonly ActiveTelegraph[],
): boolean {
  for (const tg of telegraphs) {
    if (tg.style !== 'solid_danger') continue;
    const dx = Math.abs(reticle.x - tg.x);
    const dy = Math.abs(reticle.y - tg.y);
    if (dx <= reticle.radiusX + tg.halfW && dy <= reticle.radiusY + tg.halfY) {
      return true;
    }
  }
  return false;
}

/** Resolve outer ring alpha for ChargeAim reticle (auto-suppressed to <= 0.45 when overlapping solid_danger). */
export function computeChargeAimOuterAlpha(
  reticle: Pick<ChargeAimVisualSnapshot, 'x' | 'y' | 'radiusX' | 'radiusY' | 'chargeRatio'>,
  telegraphs: readonly ActiveTelegraph[],
): number {
  const base = 0.78 + 0.16 * clamp(reticle.chargeRatio, 0, 1);
  if (doesChargeAimOverlapSolidDanger(reticle, telegraphs)) {
    return Math.min(base, CHARGE_AIM_SOLID_DANGER_ALPHA_CAP);
  }
  return base;
}

/**
 * Pure procedural ChargeAim ground targeting reticle (WS-5B §2.2 #3):
 * - High-contrast emerald green `#35F2A0` + white core `#FFFFFF` + deep emerald outline `#0B241A`
 * - 2:1 perspective concentric double ellipses + 4-way gapped rotating crosshair (ZERO filled rectangles)
 * - Outer ring alpha automatically capped at <= 0.45 whenever overlapping a Boss `solid_danger` telegraph
 */
export function drawChargeAimReticle(
  g: Graphics,
  reticle: ChargeAimVisualSnapshot | null | undefined,
  telegraphs: readonly ActiveTelegraph[],
  tick: number,
  highContrast = false,
): { readonly visible: boolean; readonly outerAlpha: number; readonly overlapsSolidDanger: boolean } {
  if (!reticle || !reticle.active) {
    return { visible: false, outerAlpha: 0, overlapsSolidDanger: false };
  }
  const overlapsSolidDanger = doesChargeAimOverlapSolidDanger(reticle, telegraphs);
  const outerAlpha = computeChargeAimOuterAlpha(reticle, telegraphs);
  const rx = Math.max(20, reticle.radiusX);
  const ry = Math.max(10, reticle.radiusY);
  const strokeBoost = highContrast ? 1.35 : 1;
  const cx = reticle.x;
  const cy = reticle.y;

  // Deep emerald outline + primary emerald outer 2:1 ellipse
  g.ellipse(cx, cy, rx, ry)
    .stroke({ color: CHARGE_AIM_STROKE_HEX, width: 4.5 * strokeBoost, alpha: outerAlpha * 0.85 })
    .ellipse(cx, cy, rx, ry)
    .stroke({ color: CHARGE_AIM_PRIMARY_HEX, width: 2.4 * strokeBoost, alpha: outerAlpha });

  // Inner concentric 2:1 ellipse pulsing with chargeRatio
  const innerScale = 0.52 + 0.2 * clamp(reticle.chargeRatio, 0, 1);
  g.ellipse(cx, cy, rx * innerScale, ry * innerScale)
    .stroke({ color: CHARGE_AIM_PRIMARY_HEX, width: 1.8 * strokeBoost, alpha: Math.min(outerAlpha, 0.85) });

  // 4-way gapped rotating crosshair spokes (strictly non-rectangular, distinct from Boss corner brackets)
  const rot = tick * 0.045;
  for (let i = 0; i < 4; i++) {
    const a = rot + (i * Math.PI) / 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const x0 = cx + ca * rx * 0.28;
    const y0 = cy + sa * ry * 0.28;
    const x1 = cx + ca * rx * 1.16;
    const y1 = cy + sa * ry * 1.16;
    g.moveTo(x0, y0)
      .lineTo(x1, y1)
      .stroke({ color: CHARGE_AIM_STROKE_HEX, width: 4 * strokeBoost, alpha: outerAlpha * 0.8 })
      .moveTo(x0, y0)
      .lineTo(x1, y1)
      .stroke({ color: CHARGE_AIM_PRIMARY_HEX, width: 2 * strokeBoost, alpha: outerAlpha });
  }

  // Crisp pure white core dot + dark emerald rim
  g.circle(cx, cy, 4.5)
    .fill({ color: CHARGE_AIM_CORE_HEX, alpha: Math.min(0.95, outerAlpha + 0.2) })
    .stroke({ color: CHARGE_AIM_STROKE_HEX, width: 1.5, alpha: outerAlpha });

  // Multi-point lock beacons if present
  if (reticle.lockedPoints) {
    for (const pt of reticle.lockedPoints) {
      g.ellipse(pt.x, pt.y, 16, 8)
        .stroke({ color: CHARGE_AIM_PRIMARY_HEX, width: 2, alpha: outerAlpha })
        .circle(pt.x, pt.y, 3)
        .fill({ color: CHARGE_AIM_CORE_HEX, alpha: outerAlpha });
    }
  }

  return { visible: true, outerAlpha, overlapsSolidDanger };
}

/** Dedicated ground-layer container mounted strictly BELOW enemy `telegraphLayer`. */
export class ChargeAimReticleLayer {
  public readonly root = new Container();
  private readonly gfx = new Graphics();
  public lastOuterAlpha = 0;
  public lastOverlapsSolidDanger = false;

  constructor() {
    this.root.addChild(this.gfx);
  }

  public sync(
    reticle: ChargeAimVisualSnapshot | null | undefined,
    telegraphs: readonly ActiveTelegraph[],
    tick: number,
    highContrast = false,
  ): void {
    this.gfx.clear();
    const res = drawChargeAimReticle(this.gfx, reticle, telegraphs, tick, highContrast);
    this.root.visible = res.visible;
    this.lastOuterAlpha = res.outerAlpha;
    this.lastOverlapsSolidDanger = res.overlapsSolidDanger;
  }

  public clear(): void {
    this.gfx.clear();
    this.root.visible = false;
    this.lastOuterAlpha = 0;
    this.lastOverlapsSolidDanger = false;
  }

  public destroy(): void {
    if (!this.root.destroyed) this.root.destroy({ children: true });
  }
}

/** Countdown and targeting cues only. Weapon and projectile art needs a texture. */
export function drawSecondaryTriggerMarkers(
  g: Graphics,
  triggers: readonly SecondaryTriggerVisual[],
  tick: number,
  simplifiedEffects = false,
): number {
  let drawn = 0;
  for (const t of triggers) {
    const total = Math.max(1, t.expireTick - t.armedTick);
    const remaining = Math.max(0, t.expireTick - tick);
    const ratio = clamp(remaining / total, 0, 1);
    const urgent = ratio < 0.25;
    const py = t.y - t.z;
    if (t.kind === 'sword_charge' || t.kind === 'volley' || t.kind === 'salvo') continue;
    drawn += 1;
    switch (t.kind) {
      case 'detonate': {
        const cy = t.anchor === 'enemy' ? py - 52 : py - 14;
        const blinkCol = (simplifiedEffects ? urgent : urgent ? tick % 6 < 3 : tick % 14 < 7) ? 0xff4b4b : 0x45f28a;
        g.circle(t.x, cy, 16)
          .stroke({ color: 0x1a1e28, width: 3.5, alpha: 0.78 })
          .moveTo(t.x, cy - 16)
          .arc(t.x, cy, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
          .stroke({ color: blinkCol, width: 2.8, alpha: 0.95 })
          .circle(t.x, cy, 4.5)
          .fill({ color: blinkCol, alpha: 0.98 });
        break;
      }
      case 'fissure': {
        const cy = py - 48;
        const w = 44 + (1 - ratio) * 16;
        g.moveTo(t.x - w, cy - 12)
          .lineTo(t.x - w * 0.3, cy + 8)
          .lineTo(t.x + w * 0.25, cy - 10)
          .lineTo(t.x + w, cy + 12)
          .stroke({ color: 0xb166ff, width: 4.2, alpha: 0.82 })
          .moveTo(t.x - w * 0.9, cy - 10)
          .lineTo(t.x - w * 0.28, cy + 6)
          .lineTo(t.x + w * 0.24, cy - 8)
          .lineTo(t.x + w * 0.9, cy + 10)
          .stroke({ color: 0xebf8ff, width: 1.8, alpha: 0.96 });
        g.star(t.x, cy, 4, 15, 4, tick * 0.09)
          .fill({ color: 0xffe49e, alpha: 0.9 });
        break;
      }
      case 'bloom': {
        const pulse = 0.86 + 0.14 * Math.sin(tick * 0.16);
        for (let i = 0; i < 5; i++) {
          const a = tick * 0.02 + (i * Math.PI * 2) / 5;
          const bx = t.x + Math.cos(a) * 34 * pulse;
          const by = t.y + Math.sin(a) * 16 * pulse;
          g.ellipse(bx, by, 12 * pulse, 6 * pulse)
            .fill({ color: 0xffe478, alpha: 0.65 })
            .stroke({ color: 0xffffff, width: 1.4, alpha: 0.9 });
        }
        break;
      }
    }
  }
  return drawn;
}

/** World indicators that need textures use the same per-job atlas as the cast. */
export class SecondaryTriggerMarkerLayer {
  public readonly root = new Container();
  public readonly back = new Container();
  private readonly blade = new Sprite();
  private readonly signs: Sprite[] = [];
  private readonly gfx = new Graphics();

  constructor() {
    this.root.addChild(this.gfx);
    this.back.addChild(this.blade);
    this.root.zIndex = 9999;
    this.clear();
  }

  public sync(
    triggers: readonly SecondaryTriggerVisual[],
    tick: number,
    simplifiedEffects = false,
    bank?: SkillBank,
    facing: Facing = 1,
    position?: { x: number; y: number; z: number },
    projectiles: readonly ProjectileVisualSnapshot[] = [],
  ): void {
    this.clear();
    const count = drawSecondaryTriggerMarkers(this.gfx, triggers, tick, simplifiedEffects);
    let index = 0;
    if (bank) for (const t of triggers) {
      const { x, y, z } = position ?? t;
      const age = tick - t.armedTick;
      if (t.kind === 'sword_charge') {
        // The tip points toward the ground. Size, edge and hilt change
        // with the same reserve that powers the second press.
        const tier = clamp(t.stacks ?? 1, 1, 3);
        const height = 136 + 21 * tier;
        const rise = clamp((age + 1) / 11, 0, 1);
        this.back.zIndex = Math.round(y) - 1;
        this.back.visible = paintSprite(this.blade, bank, 'bloodBlade', age < 6 ? 0 : tier,
          x - facing * 55, y - z - height * .58 + (1 - rise) * 24,
          126, height, facing, rise, .5, .5, .34);
      } else if (t.kind === 'volley' || t.kind === 'salvo') {
        // The orbit itself is the cue once the projectiles are present.
        // Before spawn show one matching sprite instead of a second array.
        if (projectiles.some(p => p.skillId === t.skillId)) continue;
        const key = paintKey(t.skillId, 'flight');
        if (!key || !bank.has(key)) continue;
        const icon = this.signs[index] ??= this.root.addChild(new Sprite());
        const size = t.kind === 'volley' ? 44 : 32;
        paintSprite(icon, bank, key, 1, x, y - z - 130, size, size, facing, .9);
        index++;
      }
    }
    this.root.visible = count > 0 || index > 0;
  }

  public clear(): void {
    this.gfx.clear();
    this.root.visible = this.back.visible = this.blade.visible = false;
    for (const icon of this.signs) icon.visible = false;
  }

  public destroy(): void {
    if (!this.back.destroyed) this.back.destroy({ children: true });
    if (!this.root.destroyed) this.root.destroy({ children: true });
  }
}

interface SkillScene {
  field: FieldArtLayer;
  projectile: ProjectileArtLayer;
  secondary: SecondaryTriggerMarkerLayer;
  aim: ChargeAimReticleLayer;
  actor?: Pick<WorldActor, 'laserMuzzle' | 'deviceStartup'>;
  bank?: SkillBank;
}

// The two playable views and the gallery must project the same layers,
// including pending recasts that can remain long after the actor recovers.
export function syncSkillLayers(
  engine: CombatSimulation | DungeonRunEngine,
  {field, projectile, secondary, aim, actor, bank}: SkillScene,
  state: ClassArtSnapshot | undefined,
  position: { x: number; y: number; z: number },
  tick: number, quiet: boolean, highContrast: boolean,
) {
  const fields = engine.getActiveFieldsSnapshot();
  const projectiles = engine.getActiveProjectilesSnapshot();
  const triggers = engine.getPendingSecondaryTriggerVisuals();
  const reticle = engine.getChargeAimVisualSnapshot();
  field.sync(fields, tick, quiet, 'enemies' in engine ? engine.enemies : [engine.enemy], state, bank, actor?.deviceStartup);
  projectile.sync(projectiles, tick, quiet, actor?.laserMuzzle, state, bank);
  aim.sync(reticle, engine.telegraphs, tick, highContrast);
  field.recordAimReticleDiag(reticle?.active ? {
    active: true,
    colorHex: '#' + CHARGE_AIM_PRIMARY_HEX.toString(16).toUpperCase().padStart(6, '0'),
    outerAlpha: aim.lastOuterAlpha,
    overlapsSolidDanger: aim.lastOverlapsSolidDanger,
  } : null);
  secondary.sync(triggers, tick, quiet, bank, engine.player.facing, position, projectiles);
  return { fields, projectiles, triggers, reticle };
}
