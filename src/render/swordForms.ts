import type { SwordForm } from '@core/weaponCombat';
import { weaponIdentity } from '@core/weaponIdentity';
import type { Brush } from './worldLooks';
import type { SkillDefinition } from '@core/types';
import type { Graphics } from 'pixi.js';
import { ribbon } from './lorienDuelist';

interface SwordLook {
  row: number;
  width: number;
  angles: [number, number, number, number, number];
  tint: number;
  impact: Brush;
  impactSize: number;
  impactHeight: number;
}

// Angles are relative to the artist's right-facing grip: guard, load, contact start/end, recovery.
export const SWORD_LOOKS: Record<SwordForm, SwordLook> = {
  short_sword: {
    row: 0,
    width: 60,
    angles: [-0.48, -0.16, -0.06, 0.03, -0.57],
    tint: 0xb8e7ff,
    impact: 'shards',
    impactSize: 38,
    impactHeight: 0.6,
  },
  katana: {
    row: 1,
    width: 99,
    angles: [-0.25, -2.95, -0.62, 0.19, -2.55],
    tint: 0xffbd86,
    impact: 'cross',
    impactSize: 46,
    impactHeight: 0.57,
  },
  lightsabre: {
    row: 2,
    width: 91,
    angles: [-0.94, 0.55, 0.14, -1.19, -1.45],
    tint: 0x80f0ff,
    impact: 'lightning',
    impactSize: 44,
    impactHeight: 1.31,
  },
  zanbato: {
    row: 3,
    width: 125,
    angles: [-0.83, -2.52, -0.79, 0.69, 0.48],
    tint: 0xffcb84,
    impact: 'burst',
    impactSize: 66,
    impactHeight: 0.77,
  },
  bludgeon: {
    row: 4,
    width: 86,
    angles: [-2.22, -2.61, 0.45, 0.7, 0.22],
    tint: 0xf0c178,
    impact: 'shards',
    impactSize: 57,
    impactHeight: 0.62,
  },
};

export function swordWidth(sub: SwordForm, id: string) {
  if(weaponIdentity(id)==='m2_epic_elenoire_50')return 55;
  if(weaponIdentity(id)==='m2_wpn_terranite_zanbato_55')return 139;
  if (id === 'epic_wpn_daychord_85') return 109;
  if (id === 'epic_wpn_tidescript_85') return 108;
  return id === 'unique_wpn_meteor_50' || id === 'm2_wpn_meteor_katana_50' ? 118 : SWORD_LOOKS[sub].width;
}

export function swordGrip(id: string): number {
  if(weaponIdentity(id)==='m2_wpn_terranite_zanbato_55')return .136;
  if (id.includes('meteor') || id.includes('balmung') || id === 'm2_wpn_twin_dragon_50') return 0.12;
  if (id.includes('terranite')) return 0.22;
  if (id.includes('yang_bludgeon') || id.includes('apophis')) return 0.24;
  if (id.includes('daychord')) return 0.1;
  if (id.includes('tidescript')) return 0.18;
  return 0.16;
}

const beatPoses: Record<string, [number, number, number]> = {
  form_point: [14, -0.12, 0.03],
  form_wave: [32, 0.05, -0.1],
  form_draw: [18, -0.56, 0.22],
  form_rise: [33, 0.42, -1.16],
  form_glint: [38, 0.26, -1.03],
  form_cross: [34, -0.62, 0.22],
  form_wheel: [35, -0.32, 0.39],
  form_fall: [26, 0.24, 0.61],
  form_knock: [31, -0.19, 0.15],
  form_quake: [30, 0.56, 0.72],
};
export function techniqueGesture(sub: SwordForm, skill: SkillDefinition, raw: number) {
  const hits = skill.timeline.hits;
  let i = hits.findIndex(
    (h, j) => j === hits.length - 1 || raw < Math.ceil((h.activeTicks[1] + hits[j + 1].activeTicks[0]) / 2),
  );
  if (i < 0) i = hits.length - 1;
  const beat = hits[i],
    [a, b] = beat.activeTicks,
    look = SWORD_LOOKS[sub];
  const [frame, inAngle, outAngle] = beatPoses[beat.vfxType];
  const previous = i ? Math.ceil((hits[i - 1].activeTicks[1] + a) / 2) : 0;
  const next =
    i === hits.length - 1 ? skill.timeline.totalTicks : Math.ceil((b + hits[i + 1].activeTicks[0]) / 2);
  const gesture = swordGesture(sub, raw - previous, [a - previous, b - previous], next - previous);
  const base = 12 + look.row * 4;
  let pose = base + gesture.pose,
    angle = gesture.angle;
  if (raw >= a && raw <= b + 1) {
    pose = frame;
    angle = inAngle + (outAngle - inAngle) * Math.min(1, (raw - a) / Math.max(1, b - a));
  } else if (i > 0 && raw < a) {
    pose = sub === 'bludgeon' ? 39 : sub === 'katana' ? 37 : sub === 'short_sword' ? 36 : base + 1;
  } else if (raw > b) {
    pose = i === hits.length - 1 && gesture.pose === 0 ? base : sub === 'bludgeon' ? 39 : base + 3;
  }
  return { ...gesture, pose, angle, beat };
}

export function techniqueTrail(
  g: Graphics,
  effect: string,
  sub: SwordForm,
  x: number,
  y: number,
  edge: number,
  angle: number,
  u: number,
  fade: number,
  reach: number,
) {
  if (effect === 'form_wave') {
    const tip = reach - 10 + u * 10;
    for (const [inset, alpha] of [
      [0, 0.88],
      [22, 0.51],
      [39, 0.26],
    ]) {
      g.moveTo(tip - 21 - inset, y - 24)
        .quadraticCurveTo(tip + 12 - inset, y, tip - 18 - inset, y + 20)
        .quadraticCurveTo(tip - 1 - inset, y, tip - 21 - inset, y - 24)
        .fill({ color: 0xb3eaff, alpha: alpha * fade });
    }
    g.moveTo(x + 14, y)
      .lineTo(tip - 20, y)
      .stroke({ width: 2, color: 0xe9faff, alpha: 0.65 * fade });
    return;
  }
  if (effect === 'form_quake' || effect === 'form_knock' || sub === 'bludgeon') {
    const tipX = x + Math.cos(angle) * edge,
      tipY = y + Math.sin(angle) * edge;
    for (const offset of [-8, 0, 8])
      g.moveTo(tipX - 9 + offset, tipY - 38)
        .lineTo(tipX + offset, tipY)
        .stroke({ color: 0xf1b65f, width: offset ? 1 : 4, alpha: fade * (offset ? 0.48 : 0.86) });
    return;
  }
  if (effect === 'form_rise' || effect === 'form_wheel' || effect === 'form_cross') {
    const start = effect === 'form_rise' ? 1.23 : effect === 'form_cross' ? -1.5 : -2.85;
    const height = edge * (effect === 'form_rise' ? 0.94 : effect === 'form_cross' ? 0.76 : 0.47);
    ribbon(g, x, y, edge, height, start, angle, 12, SWORD_LOOKS[sub].tint, fade * 0.65);
    ribbon(g, x, y, edge + 2, height, start + 0.1, angle, 2.2, 0xfff4d9, fade);
    return;
  }
  swordTrail(g, sub, x, y, edge, angle, u, fade);
}

export function swordGesture(sub: SwordForm, raw: number, active: readonly number[], total: number) {
  const look = SWORD_LOOKS[sub],
    [guard, load, enter, leave, rest] = look.angles;
  const [a, b] = active;
  if (raw < a) {
    const u = Math.min(1, raw / Math.max(1, a - 1));
    return { pose: u < 0.22 ? 0 : 1, angle: guard + (load - guard) * u, progress: -1, fade: 0 };
  }
  if (raw <= b) {
    const u = (raw - a) / Math.max(1, b - a);
    return { pose: 2, angle: enter + (leave - enter) * u, progress: u, fade: 1 };
  }
  const u = Math.min(1, (raw - b) / Math.max(1, total - b));
  const angle =
    u < 0.48 ? leave + (rest - leave) * (u / 0.48) : rest + (guard - rest) * ((u - 0.48) / 0.52);
  return {
    pose: u < 0.21 ? 2 : u < 0.88 ? 3 : 0,
    angle,
    progress: 1,
    fade: Math.max(0, 1 - (raw - b) / 4),
  };
}

export function swordTrail(
  g: Graphics,
  sub: SwordForm,
  x: number,
  y: number,
  edge: number,
  angle: number,
  u: number,
  fade: number,
) {
  const color = SWORD_LOOKS[sub].tint;
  if (sub === 'short_sword') {
    const tip = x + Math.cos(angle) * edge + 13,
      h = y + Math.sin(angle) * edge;
    g.poly([tip - 53, h + 3, tip - 15, h - 3, tip + 6, h - 1, tip - 16, h + 2]).fill({
      color,
      alpha: fade * 0.85,
    });
    return;
  }
  const up = sub === 'lightsabre',
    heavy = sub === 'zanbato';
  const start = up ? 1.25 : heavy ? -2.22 : -1.7;
  const radiusY = edge * (heavy ? 0.94 : up ? 0.99 : 0.49);
  const cy = y + Math.sin(angle) * (edge - radiusY);
  const tail = start + (angle - start) * (0.1 + u * 0.19);
  const arc = angle - tail;
  ribbon(g, x, cy, edge, radiusY, tail, angle, heavy ? 26 : up ? 12 : 11, color, fade * 0.26);
  ribbon(g, x, cy, edge, radiusY, tail + arc * 0.12, angle, heavy ? 16 : up ? 7 : 5, color, fade * 0.69);
  ribbon(g, x, cy, edge + 1, radiusY + 1, tail + arc * 0.31, angle, 3.3, 0xfff6db, fade * 0.95);
  ribbon(
    g,
    x,
    cy,
    edge * 0.92,
    radiusY * 0.91,
    tail + arc * 0.21,
    tail + arc * 0.7,
    1.9,
    color,
    fade * 0.76,
  );
  if (up) ribbon(g, x, cy, edge * 0.77, radiusY * 0.77, tail + 0.1, angle, 3, color, fade * 0.73);
}
