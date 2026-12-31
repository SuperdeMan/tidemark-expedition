import { Graphics } from 'pixi.js';

/** Split the orbit at the character plane so its near half crosses the body. */
export class WeaponAura {
  readonly back = new Graphics();
  readonly front = new Graphics();
  private visible = false;

  sync(release: number, rushing: boolean, tick: number, x: number, y: number, facing: number) {
    if (!release && !rushing && !this.visible) return;
    this.visible = Boolean(release || rushing);
    this.back.clear();
    this.front.clear();
    this.back.visible = this.front.visible = this.visible;
    if (!this.visible) return;
    this.back.position.set(x, y);
    this.front.position.set(x, y);
    if (rushing) {
      for (let i = 0; i < 3; i++) {
        const u = ((tick + i * 8) % 24) / 24;
        const px = -facing * (12 + u * 44),
          py = -17 - i * 17 + u * 5;
        this.back
          .moveTo(px, py)
          .lineTo(px + facing * 18, py - 3)
          .stroke({ color: 0x65efdd, width: 3 - u, alpha: 0.8 * (1 - u) });
      }
    }
    if (!release) return;
    const flare = Math.max(0, 1 - (1200 - release) / 22);
    const fade = Math.min(1, release / 16);
    const radius = 43 + 16 * flare;
    for (let i = 0; i < 6; i++) {
      const a = tick * 0.054 + (i * Math.PI) / 3;
      const dx = Math.cos(a) * radius,
        dy = Math.sin(a) * 13 - 50 - dx * 0.55;
      const layer = Math.sin(a) > 0 ? this.front : this.back;
      const before = a - 0.42,
        bx = Math.cos(before) * radius;
      layer
        .moveTo(bx, Math.sin(before) * 13 - 50 - bx * 0.55)
        .lineTo(dx, dy)
        .stroke({ color: 0xb98be9, width: 2.2, alpha: 0.66 * fade });
      layer
        .poly([dx, dy - 10, dx + 4.5, dy, dx - 1, dy + 8, dx - 5, dy + 1])
        .fill({ color: 0x6c457f, alpha: fade });
      layer.poly([dx, dy - 9, dx + 3.6, dy, dx - 1, dy + 6]).fill({ color: 0xe9ab65, alpha: fade });
      layer
        .moveTo(dx - 4, dy)
        .lineTo(dx, dy - 8)
        .lineTo(dx + 2, dy - 2)
        .stroke({ color: 0xfff2c7, width: 1.4, alpha: fade });
      layer
        .circle(bx, Math.sin(before) * 13 - 50 - bx * 0.55, 1.7)
        .fill({ color: 0xf4c5f0, alpha: fade * 0.72 });
    }
    if (flare > 0) {
      const extent = 48 + (1 - flare) * 33;
      for (const sign of [-1, 1]) {
        this.back
          .moveTo(sign * 8, -20)
          .quadraticCurveTo(sign * extent, -49, sign * (extent + 3), -106)
          .quadraticCurveTo(sign * (extent - 10), -74, sign * 11, -37)
          .fill({ color: 0xbe88ec, alpha: flare * 0.62 });
        this.back
          .moveTo(sign * 13, -29)
          .quadraticCurveTo(sign * (extent - 2), -59, sign * extent, -98)
          .stroke({ color: 0xffe1a3, width: 2, alpha: flare });
      }
    }
  }
}
