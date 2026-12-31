import type { Graphics } from 'pixi.js';
import type { KickDrawSample } from '@core/gatherKick';

/** Ground scuffs follow measured movement. Resistant bodies only show pressure at their planted feet. */
export function drawKickFootwork(
  g: Graphics,
  sample: KickDrawSample | undefined,
  tick: number,
  halfW: number,
) {
  if (!sample || tick - sample.tick > 3) return;
  const alpha = 1 - (tick - sample.tick) / 4;
  if (sample.resisted) {
    for (const side of [-1, 1]) {
      const x = side * (halfW * 0.7 + 2);
      g.moveTo(x, 0)
        .lineTo(x + side * 5, -2)
        .lineTo(x + side * 9, -1)
        .stroke({ color: 0xd6bd93, width: 1.65, alpha: alpha * 0.77 });
    }
    return;
  }
  const speed = Math.hypot(sample.dx, sample.dy);
  if (speed < 0.3) return;
  const dx = sample.dx / speed,
    dy = sample.dy / speed,
    reach = Math.min(28, 4 + speed * 2.4);
  for (const side of [-1, 1]) {
    const x = -dy * side * halfW * 0.52,
      y = dx * side * 3 + 2;
    g.moveTo(x, y)
      .quadraticCurveTo(
        x - dx * reach * 0.65,
        y - dy * reach * 0.65 + 1,
        x - dx * reach,
        y - dy * reach - 2,
      )
      .stroke({ color: 0xe2c192, width: 1.9, alpha: alpha * 0.84 });
    g.circle(x - dx * (reach + 4), y - dy * (reach + 4) - 2, 1.6).fill({
      color: 0xc49c71,
      alpha: alpha * 0.67,
    });
  }
}
