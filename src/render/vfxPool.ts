import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { CombatSimulation } from '@core/simulation';
import { WORLD_WIDTH, buildHurtbox, buildPlayerHurtbox } from '@core/physics';
import type { AABB3D, CombatEvent, SkillDefinition } from '@core/types';
import {
  layoutFloatingDamageNumbers,
  type DamageBoundsRect,
  type DamageDisplayTier,
  type DamageStarburstSpec,
} from './damagePresentation';
import { drawProceduralVfxBurst, getVfxSpec, type VfxVisualSpec } from './vfxCatalog';

interface ActiveBurstEffect {
  x: number;
  y: number;
  z: number;
  spec: VfxVisualSpec;
  createdTick: number;
}

const MAX_FREE_NUMBER_POOL = 48;

/**
 * Iconic Tidemark Floating Damage Numbers (reusable Text pool, zero churn)
 * + Tick-Driven 90-vfxType Skill Burst VFX (identical at 60Hz/144Hz & frozen on pause!)
 * + Toggleable 3D Wireframe Hitbox/Hurtbox/Footprint Visualizer.
 */
export class CombatVfxAndDebugLayer {
  public readonly vfxContainer = new Container();
  public readonly debugContainer = new Container();
  public readonly numbersContainer = new Container();

  private readonly burstGfx = new Graphics();
  private readonly starburstGfx = new Graphics();
  private readonly debugGfx = new Graphics();
  private readonly numberPool = new Map<number, Text>();
  private readonly freeNumberPool: Text[] = [];
  private readonly badgePool = new Map<number, Text>();
  private readonly freeBadgePool: Text[] = [];
  private readonly bursts: ActiveBurstEffect[] = [];
  public simplifiedEffects = false;

  private readonly badgeStyle = new TextStyle({
    fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
    fontSize: 13,
    fontWeight: 'bold',
    fill: '#FFE875',
    stroke: { color: '#291204', width: 3 },
  });

  private readonly styles: Record<DamageDisplayTier, TextStyle> = {
    yellow: new TextStyle({
      fontFamily: '"Impact", "Arial Black", sans-serif',
      fontSize: 24,
      fontWeight: 'bold',
      fill: '#FFD43B',
      stroke: { color: '#2B1500', width: 4 },
    }),
    crit: new TextStyle({
      fontFamily: '"Impact", "Arial Black", sans-serif',
      fontSize: 31,
      fontWeight: 'bold',
      fill: '#FF5A2B',
      stroke: { color: '#240500', width: 5 },
    }),
    counter: new TextStyle({
      fontFamily: '"Impact", "Arial Black", sans-serif',
      fontSize: 27,
      fontWeight: 'bold',
      fill: '#FFE854',
      stroke: { color: '#291504', width: 4 },
    }),
    back: new TextStyle({
      fontFamily: '"Impact", "Arial Black", sans-serif',
      fontSize: 25,
      fontWeight: 'bold',
      fill: '#FFDE68',
      stroke: { color: '#1A1108', width: 4 },
    }),
    white: new TextStyle({
      fontFamily: '"Impact", "Arial Black", sans-serif',
      fontSize: 18,
      fontWeight: 'bold',
      fill: '#F2F7FF',
      stroke: { color: '#142033', width: 3.5 },
    }),
    status: new TextStyle({
      fontFamily: 'system-ui, sans-serif',
      fontSize: 15,
      fontWeight: 'bold',
      fill: '#FF8AD4',
      stroke: { color: '#1A0515', width: 3 },
    }),
    status_bleeding: new TextStyle({
      fontFamily: 'system-ui, sans-serif',
      fontSize: 16,
      fontWeight: 'bold',
      fill: '#FF4D6D',
      stroke: { color: '#24050C', width: 3.5 },
    }),
    status_poison: new TextStyle({
      fontFamily: 'system-ui, sans-serif',
      fontSize: 16,
      fontWeight: 'bold',
      fill: '#C77DFF',
      stroke: { color: '#1C0829', width: 3.5 },
    }),
    status_burn: new TextStyle({
      fontFamily: 'system-ui, sans-serif',
      fontSize: 16,
      fontWeight: 'bold',
      fill: '#FF8C42',
      stroke: { color: '#291103', width: 3.5 },
    }),
    status_electrocution: new TextStyle({
      fontFamily: 'system-ui, sans-serif',
      fontSize: 17,
      fontWeight: 'bold',
      fill: '#FFE066',
      stroke: { color: '#291F00', width: 3.5 },
    }),
    heal: new TextStyle({
      fontFamily: '"Impact", sans-serif',
      fontSize: 20,
      fontWeight: 'bold',
      fill: '#4CFF88',
      stroke: { color: '#062611', width: 3 },
    }),
    poise_break: new TextStyle({
      fontFamily: 'system-ui, sans-serif',
      fontSize: 21,
      fontWeight: 'bold',
      fill: '#E5A3FF',
      stroke: { color: '#1F052E', width: 4 },
    }),
  };

  constructor() {
    this.vfxContainer.addChild(this.burstGfx);
    this.numbersContainer.addChild(this.starburstGfx);
    this.debugContainer.addChild(this.debugGfx);
  }

  public clearNumbersAndBursts(): void {
    this.bursts.length = 0;
    this.burstGfx.clear();
    this.starburstGfx.clear();
    for (const [id, txt] of this.numberPool.entries()) {
      this.numberPool.delete(id);
      if (this.freeNumberPool.length < MAX_FREE_NUMBER_POOL) {
        txt.visible = false;
        this.freeNumberPool.push(txt);
      } else {
        this.numbersContainer.removeChild(txt);
        txt.destroy();
      }
    }
    for (const [id, bTxt] of this.badgePool.entries()) {
      this.badgePool.delete(id);
      if (this.freeBadgePool.length < MAX_FREE_NUMBER_POOL) {
        bTxt.visible = false;
        this.freeBadgePool.push(bTxt);
      } else {
        this.numbersContainer.removeChild(bTxt);
        bTxt.destroy();
      }
    }
  }

  public ingestEvents(
    events: CombatEvent[],
    activeSkills?: SkillDefinition[]
  ): void {
    for (const evt of events) {
      const x = evt.x ?? 640;
      const y = evt.y ?? 390;
      const z = evt.z ?? 40;
      if (evt.type === 'groggy_break') {
        this.bursts.push({
          x,
          y,
          z,
          spec: { shape: 'shatter', primary: 0xd47dff, secondary: 0xffe46b, radius: 165, durationTicks: 26 },
          createdTick: evt.tick,
        });
      } else if (evt.type === 'meteor_proc') {
        this.bursts.push({
          x,
          y,
          z,
          spec: getVfxSpec('meteor_rain'),
          createdTick: evt.tick,
        });
      } else if (evt.type === 'counter') {
        this.bursts.push({
          x,
          y,
          z,
          spec: { shape: 'ring_shockwave', primary: 0xffdf40, secondary: 0xffffff, radius: 92, durationTicks: 16 },
          createdTick: evt.tick,
        });
      } else if (evt.type === 'hit' || evt.type === 'skill_cast') {
        const skill = activeSkills?.find((s) => s.id === evt.skillId);
        const vfxType = evt.vfxType ?? skill?.timeline.hits[0]?.vfxType ?? evt.text;
        const spec = getVfxSpec(vfxType);
        this.bursts.push({
          x,
          y,
          z,
          spec,
          createdTick: evt.tick,
        });
      }
      if (this.bursts.length > 40) {
        this.bursts.shift();
      }
    }
  }

  public sync(sim: CombatSimulation, showHitboxes: boolean, companions: readonly DamageBoundsRect[] = []): void {
    // 1. Update & Draw Skill VFX Bursts strictly by simulation ticks (P2-11: identical at 60Hz & 144Hz!)
    this.burstGfx.clear();
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      const age = Math.max(0, sim.tick - b.createdTick);
      if (age >= b.spec.durationTicks) {
        this.bursts.splice(i, 1);
        continue;
      }
      const p = age / Math.max(1, b.spec.durationTicks);
      drawProceduralVfxBurst(this.burstGfx, b.spec, b.x, b.y, b.z, p);
    }

    // 2. Sync Floating Damage Numbers via shared layout engine (reusing pooled Text nodes!)
    const activeIds = new Set<number>();
    const { x, y, z } = sim.player;
    const layouts = layoutFloatingDamageNumbers(sim.floatingNumbers, sim.tick, {
      simplifiedEffects: this.simplifiedEffects,
      companionCount: companions.length,
      reserved:[{left:x-42,right:x+48,top:y-z-122,bottom:y-z-42},...companions],
    });
    this.starburstGfx.clear();
    for (const num of sim.floatingNumbers) {
      activeIds.add(num.id);
      const layout = layouts.get(num.id);
      if (!layout) continue;
      let txt = this.numberPool.get(num.id);
      if (!txt) {
        txt = this.freeNumberPool.pop();
        if (txt) {
          txt.text = layout.text;
          txt.style = this.styles[layout.tier];
          txt.tint = 0xffffff;
          txt.rotation = 0;
          txt.alpha = 1;
          txt.anchor.set(0.5);
          txt.scale.set(layout.scale);
          txt.visible = true;
        } else {
          txt = new Text({ text: layout.text, style: this.styles[layout.tier] });
          txt.anchor.set(0.5);
          this.numbersContainer.addChild(txt);
        }
        this.numberPool.set(num.id, txt);
      }
      txt.scale.set(layout.scale);
      const safeHalfW = Math.max(0, txt.width * 0.5) + 8;
      const clampedX = Math.max(safeHalfW, Math.min(WORLD_WIDTH - safeHalfW, layout.x));
      txt.position.set(clampedX, layout.y);
      txt.alpha = layout.alpha;

      if (layout.badgeText) {
        let bTxt = this.badgePool.get(num.id);
        if (!bTxt) {
          bTxt = this.freeBadgePool.pop();
          if (bTxt) {
            bTxt.text = layout.badgeText;
            bTxt.style = this.badgeStyle;
            bTxt.anchor.set(0.5);
            bTxt.visible = true;
          } else {
            bTxt = new Text({ text: layout.badgeText, style: this.badgeStyle });
            bTxt.anchor.set(0.5);
            this.numbersContainer.addChild(bTxt);
          }
          this.badgePool.set(num.id, bTxt);
        }
        const badgeHalfW = Math.max(0, bTxt.width * 0.5) + 8;
        const clampedBadgeX = Math.max(badgeHalfW, Math.min(WORLD_WIDTH - badgeHalfW, clampedX));
        bTxt.position.set(clampedBadgeX, layout.badgeY);
        bTxt.alpha = layout.alpha;
      }

      if (layout.starburst) {
        drawCritStarburst(this.starburstGfx, { ...layout.starburst, x: clampedX });
      }
    }

    for (const [id, txt] of this.numberPool.entries()) {
      if (!activeIds.has(id)) {
        this.numberPool.delete(id);
        if (this.freeNumberPool.length < MAX_FREE_NUMBER_POOL) {
          txt.visible = false;
          this.freeNumberPool.push(txt);
        } else {
          this.numbersContainer.removeChild(txt);
          txt.destroy();
        }
      }
    }
    for (const [id, bTxt] of this.badgePool.entries()) {
      if (!activeIds.has(id)) {
        this.badgePool.delete(id);
        if (this.freeBadgePool.length < MAX_FREE_NUMBER_POOL) {
          bTxt.visible = false;
          this.freeBadgePool.push(bTxt);
        } else {
          this.numbersContainer.removeChild(bTxt);
          bTxt.destroy();
        }
      }
    }

    // 3. Toggleable 3D Hitbox(Red) / Hurtbox(Green) / Footprint(Cyan) Wireframe Visualizer
    this.debugGfx.clear();
    if (!showHitboxes) return;

    const p = sim.player;
    const e = sim.enemy;

    this.drawFootprint(p.x, p.y, 18, 8, 0x36d8ff);
    this.drawFootprint(e.x, e.y, e.def.hurtboxHalfW * 0.8, e.def.hurtboxHalfY * 0.6, 0x36d8ff);

    this.debugGfx
      .moveTo(p.x, p.y)
      .lineTo(e.x, p.y)
      .stroke({ color: 0x36d8ff, width: 1, alpha: 0.45 });

    this.draw3DBox(buildPlayerHurtbox(p), 0x38f888);
    this.draw3DBox(
      buildHurtbox(e.x, e.y, e.z, e.state, e.def.hurtboxHalfW, e.def.hurtboxHalfY, e.def.hurtboxHeight),
      0x38f888
    );

    for (const box of p.activeHitboxes) {
      this.draw3DBox(box, 0xff3b4e, 0.2);
    }
    for (const box of e.activeHitboxes) {
      this.draw3DBox(box, 0xff9f1c, 0.25);
    }
  }

  /** P1-05: Destroy all active & pooled Text objects and Pixi containers. */
  public destroy(): void {
    for (const txt of this.numberPool.values()) {
      if (!txt.destroyed) txt.destroy();
    }
    this.numberPool.clear();
    for (const txt of this.freeNumberPool) {
      if (!txt.destroyed) txt.destroy();
    }
    this.freeNumberPool.length = 0;
    for (const bTxt of this.badgePool.values()) {
      if (!bTxt.destroyed) bTxt.destroy();
    }
    this.badgePool.clear();
    for (const bTxt of this.freeBadgePool) {
      if (!bTxt.destroyed) bTxt.destroy();
    }
    this.freeBadgePool.length = 0;
    this.bursts.length = 0;
    if (!this.vfxContainer.destroyed) this.vfxContainer.destroy({ children: true });
    if (!this.numbersContainer.destroyed) this.numbersContainer.destroy({ children: true });
    if (!this.debugContainer.destroyed) this.debugContainer.destroy({ children: true });
  }

  private drawFootprint(x: number, y: number, hw: number, hy: number, color: number): void {
    this.debugGfx
      .rect(x - hw, y - hy, hw * 2, hy * 2)
      .stroke({ color, width: 1.5, alpha: 0.85 });
  }

  private draw3DBox(box: AABB3D, color: number, fillAlpha = 0.08): void {
    const g = this.debugGfx;
    const w = box.xMax - box.xMin;
    const h = box.zMax - box.zMin;
    g.rect(box.xMin, box.yMin, w, box.yMax - box.yMin)
      .fill({ color, alpha: fillAlpha * 0.6 })
      .stroke({ color, width: 1, alpha: 0.55 });
    const yMid = (box.yMin + box.yMax) / 2;
    g.rect(box.xMin, yMid - box.zMax, w, h)
      .fill({ color, alpha: fillAlpha })
      .stroke({ color, width: 2, alpha: 0.92 });
  }
}

export function drawCritStarburst(gfx: Graphics, spec: DamageStarburstSpec): void {
  const spikes = 8;
  const pts: number[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i * Math.PI) / spikes;
    const r = i % 2 === 0 ? spec.radius : spec.radius * 0.42;
    pts.push(spec.x + Math.cos(angle) * r, spec.y + Math.sin(angle) * r);
  }
  gfx.poly(pts).fill({ color: spec.color, alpha: spec.alpha * 0.38 }).stroke({
    color: 0xfff3b0,
    width: 1.5,
    alpha: spec.alpha,
  });
}
