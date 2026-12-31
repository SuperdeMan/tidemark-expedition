import type { Graphics } from 'pixi.js';
import type { ActiveTelegraph } from '@core/types';
import { THUNDER_CAST } from '@core/thunderCast';

function arc(g: Graphics, x: number, y: number, rx: number, ry: number, start: number, extent: number) {
  g.moveTo(x + rx * Math.cos(start), y + ry * Math.sin(start));
  for (let i = 1; i <= 8; i++) {
    const a = start + (extent * i) / 8;
    g.lineTo(x + rx * Math.cos(a), y + ry * Math.sin(a));
  }
}

/** Open arcs track the target. A stationary, closed seal marks the damaging footprint. */
export function drawThunderTell(g: Graphics, t: ActiveTelegraph, contrast=false) {
  const { x, y, halfW: rx, halfY: ry, progress: p } = t;
  const locked = t.lightningPhase === 'locked';
  if(contrast)g.ellipse(x,y,rx,ry).stroke({color:0x10081a,width:9});
  g.ellipse(x, y, rx, ry).fill({
    color: locked ? 0xffba35 : 0x52cbd7,
    alpha: locked ? 0.12 + 0.12 * p : 0.075,
  });
  if (locked) {
    g.ellipse(x, y, rx, ry).stroke({ color: 0x302120, width: 5, alpha: 0.92 });
    g.ellipse(x, y, rx, ry).stroke({ color: contrast?0xfff675:0xffcc68, width: contrast?4.5:2.8, alpha: 1 });
    const inner = 1 - 0.84 * p;
    g.ellipse(x, y, rx * inner, ry * inner).stroke({ color: 0xffeeb5, width: 1.7, alpha: 0.88 });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    if (locked) {
      const dx = Math.cos(a),
        dy = Math.sin(a);
      g.moveTo(x + dx * (rx + 6), y + dy * (ry + 5))
        .lineTo(x + dx * (rx - 6), y + dy * (ry - 4))
        .stroke({ color: 0xffe9a5, width: 3, alpha: 0.97 });
    } else {
      arc(g, x, y, rx, ry, a + p * 0.9, 0.94);
      g.stroke({ color: 0x242e37, width: 4, alpha: 0.9 });
      arc(g, x, y, rx, ry, a + p * 0.9, 0.94);
      g.stroke({ color: 0x9ae8e8, width: contrast?4:1.8, alpha: 0.96 });
    }
    const angle=a+(locked?-p:p)*1.4;
    const ax=x+Math.cos(angle)*rx*.8,ay=y+Math.sin(angle)*ry*.8;
    g.moveTo(ax-2,ay).lineTo(ax+4,ay-7).lineTo(ax,ay-7).lineTo(ax+4,ay-13-p*13)
      .stroke({color:locked?0xffe995:0xc5ffff,width:1.6,alpha:.47+.46*p});
  }
  if (locked)
    g.moveTo(x + 3, y - 10)
      .lineTo(x - 5, y + 1)
      .lineTo(x + 3, y)
      .lineTo(x - 3, y + 9)
      .stroke({ color: 0xffffd5, width: 2.4 });
}

export interface ThunderFlash {
  tick: number;
  uid: number;
  x: number;
  y: number;
  interrupted: boolean;
}

/** Ceramic tip sockets in the two registered 224 x 164 cels, relative to their planted foot. */
export function drawConductorCharge(g: Graphics, tell: ActiveTelegraph, height: number) {
  const scale = height / 112,
    locked = tell.lightningPhase === 'locked';
  const x = (locked ? -23 : 44) * scale,
    y = (locked ? -130 : -52) * scale;
  const radius = (locked ? 7 + tell.progress * 3 : 4 + tell.progress * 2) * scale;
  const color = locked ? 0xffdb77 : 0x99e7ed;
  g.circle(x, y, radius + 2).fill({ color, alpha: 0.22 });
  g.circle(x, y, radius * 0.48).fill({ color: 0xfffae3, alpha: 0.98 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + tell.progress * 0.7,
      dx = Math.cos(a),
      dy = Math.sin(a);
    g.moveTo(x + dx * radius * 0.7, y + dy * radius * 0.7)
      .lineTo(x + dx * radius * 1.12 - dy * 2, y + dy * radius * 1.12 + dx * 2)
      .lineTo(x + dx * radius * 1.5, y + dy * radius * 1.5)
      .stroke({ color, width: 1.3, alpha: 0.93 });
  }
}
const trunk = [
  [-14, -242],
  [9, -192],
  [-6, -155],
  [14, -138],
  [-5, -92],
  [7, -78],
  [-7, -44],
  [0, 0],
];
const filaments = [
  [12, 0x7353c2, 0.48],
  [6, 0xffbc50, 0.86],
  [2.6, 0xfff9dc, 1],
];

export function drawThunderFlash(g: Graphics, flash: ThunderFlash, age: number) {
  const { x, y, uid } = flash;
  if (flash.interrupted) {
    const t = age / 14;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + t * 0.28,
        distance = 1 + t * 0.32;
      arc(
        g,
        x + Math.cos(a) * t * 9,
        y + Math.sin(a) * t * 5 - 4 * t,
        THUNDER_CAST.halfW * distance,
        THUNDER_CAST.halfY * distance,
        a + 0.2,
        1 - t * 0.8,
      );
      g.stroke({ color: 0x97dbd6, width: 2, alpha: 0.82 * (1 - t) });
    }
    return;
  }
  const fade = 1 - age / 16,
    sign = uid % 2 ? 1 : -1;
  if (age < 9) {
    for (const [width, color, opacity] of filaments) {
      trunk.forEach(([dx, dy], i) => {
        const jitter=i===trunk.length-1?0:Math.sin(i*23+Math.floor(age/2)*7+uid)*6;
        if (i === 0) g.moveTo(x + sign * dx+jitter, y + dy);
        else g.lineTo(x + sign * dx+jitter, y + dy);
      });
      g.stroke({ width, color, alpha: opacity * fade });
    }
    for (const side of [-1, 1]) {
      const h = side === 1 ? 138 : 92;
      g.moveTo(x + sign * (side === 1 ? 14 : -5), y - h)
        .lineTo(x + side * 25, y - h - 20)
        .lineTo(x + side * 22, y - h - 34)
        .lineTo(x + side * 43, y - h - 60)
        .stroke({ color: 0xffdf91, width: 2, alpha: fade * 0.84 });
      for(let i=0;i<3;i++){
        const mid=y-37-i*56, spread=side*(28+9*i);
        g.moveTo(x,mid).lineTo(x+spread*.55,mid+10).lineTo(x+spread*.4,mid+15)
          .lineTo(x+spread,mid+26).lineTo(x+spread*1.15,mid+36)
          .stroke({color:0xc6edff,width:2.1,alpha:fade*.83});
      }
    }
    g.star(x,y-4,8,Math.max(5,38-age*4),7,age*.1).fill({color:0xfff9d7,alpha:fade*.92});
  }
  const ring = Math.min(1, 0.3 + age * 0.12);
  g.ellipse(x, y, THUNDER_CAST.halfW * ring, THUNDER_CAST.halfY * ring)
    .fill({ color: 0xffdb87, alpha: fade * 0.16 })
    .stroke({ color: 0xffdc8c, width: 2.5, alpha: fade });
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.2,
      reach = 10 + age * 2.4;
    g.moveTo(x + Math.cos(a) * reach * 0.7, y + Math.sin(a) * reach * 0.32 - 4)
      .lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach * 0.45 - 4 - age * 0.32)
      .stroke({ color: 0xffe3a0, width: 2.1, alpha: fade });
  }
}
