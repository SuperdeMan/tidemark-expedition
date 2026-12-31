import type { Graphics } from 'pixi.js';
import type { CombatEvent, Facing } from '@core/types';
import type { LorienBlade } from '@core/lorienArsenal';

interface Impact {
  x: number; y: number; tick: number; direction: Facing;
  color: number; size: number; upper: boolean; seed: number;
}

export class LorienImpactLayer {
  private hits: Impact[] = [];

  clear(): void { this.hits.length = 0; }

  add(event: CombatEvent, facing: Facing, weapon: LorienBlade): void {
    const point = event.contact;
    if (!point) return;
    const shade = event.vfxType === 'ghost_slash';
    const upper = event.vfxType === 'upper_arc';
    this.hits.push({
      x: point.x, y: point.y - point.z, tick: event.tick, direction: facing, upper,
      color: shade ? 0xd69aff : upper ? 0x9ae8fd : weapon === 'heavy' ? 0xffb857 : 0xffdb91,
      size: shade || weapon === 'heavy' ? 1.27 : 0.92,
      seed: Math.round(point.x + point.y) % 17,
    });
    if (this.hits.length > 28) this.hits.shift();
  }

  draw(g: Graphics, tick: number): void {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const hit = this.hits[i];
      const t = tick - hit.tick;
      if (t >= 16) { this.hits.splice(i, 1); continue; }
      const fade = 1 - t / 16;
      const { x, y, size, direction: dir } = hit;
      if (t < 5) {
        const r = (25 - t * 3) * size;
        g.poly([x - r, y + 3, x - 4, y - 3, x + 1, y - r, x + 4, y - 5,
          x + r * 0.88, y - r * 0.45, x + 5, y + 3, x + 2, y + r * 0.65, x - 4, y + 5])
          .fill({ color: hit.color, alpha: fade });
        g.circle(x, y, 5 * size * fade).fill(0xfff9dc);
      }
      for (let j = 0; j < 8; j++) {
        const a = j * 0.82 + hit.seed * 0.21 + (hit.upper ? -0.8 : 0);
        const d = (5 + t * (1.85 + (j % 3) * 0.84)) * size;
        const dx = Math.cos(a) * dir, dy = Math.sin(a);
        const xx = x + dx * d + dir * t * 0.48, yy = y + dy * d - (hit.upper ? t * 1.2 : 0) + t * t * 0.035;
        const len = (4 + j % 4) * size * fade;
        g.moveTo(xx - dx * len, yy - dy * len).lineTo(xx + dx * len, yy + dy * len)
          .stroke({ color: j % 3 ? hit.color : 0xfff7df, width: j % 3 ? 2 : 3, alpha: fade });
      }
    }
  }
}
