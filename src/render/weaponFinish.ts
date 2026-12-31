import { weaponIdentity } from '@core/weaponIdentity';
import type { Facing, WeaponSubType } from '@core/types';
import {BlurFilter,ColorMatrixFilter,type Graphics,type Sprite} from 'pixi.js';

export type WeaponRenderGroup = 'blade' | 'fist' | 'gun' | 'bow' | 'polearm' | 'implement';

export interface WeaponGlowSpec {
  readonly subType: WeaponSubType;
  readonly group: WeaponRenderGroup;
  readonly gripOffset: readonly [number, number];
  readonly tipOffset: readonly [number, number];
  readonly glowBandWidth: number;
  readonly hasSlashTrail: boolean;
}

const GROUP_BASES: Record<
  WeaponRenderGroup,
  { gripOffset: readonly [number, number]; tipOffset: readonly [number, number]; glowBandWidth: number; hasSlashTrail: boolean }
> = {
  blade: { gripOffset: [6, 0], tipOffset: [68, -6], glowBandWidth: 8, hasSlashTrail: true },
  fist: { gripOffset: [0, 0], tipOffset: [22, -2], glowBandWidth: 11, hasSlashTrail: false },
  gun: { gripOffset: [4, -2], tipOffset: [42, -6], glowBandWidth: 6, hasSlashTrail: false },
  bow: { gripOffset: [2, 0], tipOffset: [38, -14], glowBandWidth: 7, hasSlashTrail: false },
  polearm: { gripOffset: [10, 0], tipOffset: [86, -8], glowBandWidth: 9, hasSlashTrail: true },
  implement: { gripOffset: [6, 0], tipOffset: [58, -10], glowBandWidth: 10, hasSlashTrail: false },
};

const GROUP_MEMBERS: Record<WeaponRenderGroup, readonly WeaponSubType[]> = {
  blade: [
    'lightsabre', 'katana', 'short_sword', 'zanbato', 'bludgeon',
    'dagger', 'court_blade', 'flux_blade', 'long_sabre', 'maul_blade', 'twin_blade',
  ],
  fist: ['boxing_glove', 'claw', 'gauntlet', 'knuckle', 'tonfa', 'chakra_weapon'],
  gun: ['auto_gun', 'bowgun', 'hand_cannon', 'musket', 'revolver'],
  bow: ['harp_bow', 'heavy_bow', 'lattice_bow', 'pulley_bow', 'spirit_bow'],
  polearm: ['battle_axe', 'halberd', 'long_lance', 'pole', 'scythe', 'shade_lance', 'spear', 'sun_lance'],
  implement: ['anchor', 'broomstick', 'cane', 'cross', 'rod', 'rosary', 'staff', 'totem'],
};

export const WEAPON_GLOW_SPECS: Readonly<Record<WeaponSubType, WeaponGlowSpec>> = Object.freeze(
  Object.fromEntries(
    (Object.entries(GROUP_MEMBERS) as Array<[WeaponRenderGroup, readonly WeaponSubType[]]>).flatMap(
      ([group, members]) =>
        members.map((subType) => [
          subType,
          Object.freeze({ subType, group, ...GROUP_BASES[group] }),
        ]),
    ),
  ) as Record<WeaponSubType, WeaponGlowSpec>,
);

export function getWeaponGlowSpec(subType: WeaponSubType): WeaponGlowSpec {
  return WEAPON_GLOW_SPECS[subType];
}

/** Resolve mirrored glow endpoints for any of the 43 weapon subclasses & reinforcement tier (+6..+15). */
export function resolveWeaponGlowGeometry(
  subType: WeaponSubType,
  reinforceLevel: number,
  facing: Facing,
): {
  group: WeaponRenderGroup;
  color: number;
  visible: boolean;
  grip: { x: number; y: number };
  tip: { x: number; y: number };
  bandWidth: number;
  hasSlashTrail: boolean;
} {
  const spec = WEAPON_GLOW_SPECS[subType];
  const color = reinforcementColor(reinforceLevel);
  return {
    group: spec.group,
    color,
    visible: color !== 0,
    grip: { x: spec.gripOffset[0] * facing, y: spec.gripOffset[1] },
    tip: { x: spec.tipOffset[0] * facing, y: spec.tipOffset[1] },
    bandWidth: spec.glowBandWidth + (reinforceLevel >= 15 ? 3 : reinforceLevel >= 12 ? 2 : 0),
    hasSlashTrail: spec.hasSlashTrail,
  };
}

export interface WeaponFinish {
  rarity?: string;
  reinforceLevel?: number;
}
export function reinforcementColor(level = 0) {
  if (level >= 15) return 0xff493b;
  if (level >= 12) return 0xff619b;
  if (level >= 10) return 0x60e6ff;
  if (level >= 7) return 0x9f95ff;
  return 0;
}

export function finishColor(finish?: WeaponFinish) {
  return reinforcementColor(finish?.reinforceLevel) ||
    (finish?.rarity === 'epic' ? 0xffcd78 : finish?.rarity === 'legendary' ? 0xf39958 : 0);
}

export function bladeGripY(id: string, fallback = 0.5) {
  return weaponIdentity(id) === 'm2_epic_elenoire_50' ? 0.325 : fallback;
}

export function paintBladeLight(
  surface: Graphics | CanvasRenderingContext2D, id: string, edge: number,
  level: number, tick: number, active = false,
) {
  const color = reinforcementColor(level);
  if (!color) return;
  const paint = (points: number[], tint: number, opacity: number) => {
    if ('poly' in surface) {
      surface.poly(points).fill({ color: tint, alpha: opacity });
    } else {
      surface.fillStyle = '#' + tint.toString(16).padStart(6, '0');
      surface.globalAlpha = opacity;
      surface.beginPath();
      surface.moveTo(points[0], points[1]);
      for (let index = 2; index < points.length; index += 2) surface.lineTo(points[index], points[index + 1]);
      surface.fill();
    }
  };
  const hollow = weaponIdentity(id) === 'm2_epic_elenoire_50';
  // The spectral blade is now stored at full length, including the faint tip.
  const guard = hollow ? 14 : edge * 0.17;
  const length = edge - guard;
  const pulse = 0.5 + Math.sin(tick * 0.087) * 0.5;
  const light = level >= 12 ? 0xffe39b : 0xd9fcff;
  const spread = (level >= 15 ? 5 : 3) + pulse + (active ? 2 : 0);
  // The full-length glow comes from the actual sprite. Keep only the moving
  // glints here. A fixed polygon would turn a thin curved blade into a wedge.
  const count = level >= 15 ? 5 : level >= 12 ? 3 : 1;
  for (let index = 0; index < count; index++) {
    const phase = (tick / 66 + index / count) % 1;
    const shine = Math.sin(phase * Math.PI);
    const along = guard + length * phase;
    const across = (index % 2 ? -1 : 1) * (1 - phase) * spread * (index ? 1.65 : 0.8);
    const size = (index ? 2.5 : 4) * shine;
    if (size < 1) continue;
    paint([along - size * 2.6, across, along, across - size, along + size, across, along, across + size], color, shine*(active ? 1 : .82));
    paint([along - size * 1.55, across, along - 0.8, across - 0.7, along, across - size,
      along + 0.8, across - 0.7, along + size, across, along + 0.8, across + 0.7,
      along, across + size, along - 0.8, across + 0.7], index ? light : 0xfffaff, shine);
  }
}

// Reuse the filters across frames. A solid color applied to the sampled
// alpha makes a dark blade and a pale one glow equally along their own edges.
const rims=new WeakMap<Sprite,{tint:ColorMatrixFilter;blur:BlurFilter;level:number}>();
function tintRim(halo:Sprite,level:number,color:number){
  let rim=rims.get(halo);
  if(level<7){
    if(rim&&rim.level){
      halo.filters=null;
      rim.level=0;
    }
    return;
  }
  if(!rim){
    const tint=new ColorMatrixFilter();
    const blur=new BlurFilter({strength:2,quality:1});
    halo.once('destroyed',()=>{tint.destroy();blur.destroy();});
    rim={tint,blur,level:0};
    rims.set(halo,rim);
  }
  if(rim.level===level)return;
  if(!rim.level)halo.filters=[rim.tint,rim.blur];
  rim.level=level;
  rim.blur.strength=level>=15?3:level>=12?2.5:level>=10?2:1.5;
  rim.tint.matrix=[
    0,0,0,0,((color>>16)&255)/255,
    0,0,0,0,((color>>8)&255)/255,
    0,0,0,0,(color&255)/255,
    0,0,0,1,0,
  ];
}

export function showWeaponFinish(
  halo: Sprite,
  weapon: Sprite,
  finish: WeaponFinish | undefined,
  tick: number,
) {
  const level = finish?.reinforceLevel ?? 0;
  const color = finishColor(finish);
  halo.visible = weapon.visible && Boolean(color);
  if (!halo.visible) return;
  halo.texture = weapon.texture;
  halo.anchor.copyFrom(weapon.anchor);
  halo.position.copyFrom(weapon.position);
  halo.rotation = weapon.rotation;
  const pulse = Math.sin(tick * 0.087);
  const boost=level>=7;
  tintRim(halo,level,color);
  halo.scale.set(weapon.scale.x*(boost?1.012:1.025),weapon.scale.y*(boost?1.08:1.16));
  halo.blendMode = 'add';
  halo.tint = boost ? 0xffffff : color;
  halo.alpha = boost ? 0.54 + Math.min(level,15)*.022 + pulse*.10 : 0.22 + Math.sin(tick * 0.15) * 0.065;
}
