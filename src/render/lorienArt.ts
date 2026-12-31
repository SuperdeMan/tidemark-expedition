import { Assets, Rectangle, Texture } from 'pixi.js';
import noviceGrips from '@data/art/novice-sockets.json';
import type { LorienBlade } from '@core/lorienArsenal';

export const LORIEN_ART = '/art/lorien/';
export const HERO_CELL = { w: 192, h: 136, foot: 126 };
export const ENEMY_CELL = { w: 160, h: 112, foot: 102 };
export const BLADE_GRIP = { iron: 0.16, steel: 0.15, heavy: 0.26 };

// Grip coordinates in the packed frames, relative to the character's ground anchor.
export const GRIPS = noviceGrips;

export interface LorienArt {
  background: Texture;
  hero: Texture[];
  fists: Texture[];
  enemy: Texture[];
  blades: Record<LorienBlade, Texture>;
}

function frame(sheet: Texture, i: number, w: number, h: number, x = 0, y = 0, rw = w, rh = h) {
  return new Texture({ source: sheet.source, frame: new Rectangle((i % 3) * w + x, Math.floor(i / 3) * h + y, rw, rh) });
}

let assets: Promise<LorienArt> | undefined;
export function loadLorienArt(): Promise<LorienArt> {
  if (assets) return assets;
  assets = Promise.all(['kiln-road', 'duelist', 'scavenger', 'iron', 'steel', 'heavy'].map(
    (name) => Assets.load<Texture>(LORIEN_ART + name + '.webp')
  )).then(([background, hero, enemy, iron, steel, heavy]) => {
    for (const tex of [hero, enemy, iron, steel, heavy]) tex.source.scaleMode = 'nearest';
    return {
      background,
      hero: GRIPS.map((_, i) => frame(hero, i, HERO_CELL.w, HERO_CELL.h)),
      fists: GRIPS.map(([x, y], i) => frame(hero, i, HERO_CELL.w, HERO_CELL.h, 96 + x - 4, HERO_CELL.foot + y - 4, 9, 9)),
      enemy: Array.from({ length: 6 }, (_, i) => frame(enemy, i, ENEMY_CELL.w, ENEMY_CELL.h)),
      blades: { iron, steel, heavy },
    };
  }).catch((err) => { assets = undefined; throw err; });
  return assets;
}
