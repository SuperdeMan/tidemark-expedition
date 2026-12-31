import type { WeaponSubType } from '@core/types';
import { isSwordForm } from '@core/weaponCombat';
import { handProp, type ArtJob } from './worldLooks';
import { swordGrip, swordWidth } from './swordForms';
import { trainingGrip } from './silhouettes';
import { bladeGripY } from './weaponFinish';

const fists = new Set<WeaponSubType>(['boxing_glove', 'gauntlet', 'claw', 'knuckle', 'tonfa']);
const guns = new Set<WeaponSubType>(['revolver', 'auto_gun', 'hand_cannon', 'bowgun', 'musket']);
const longWeapons = new Set<WeaponSubType>([
  'staff', 'spear', 'pole', 'halberd', 'long_lance', 'broomstick', 'scythe', 'cross', 'totem', 'battle_axe',
]);

// Pixi and the two-seat canvas must agree on the dimensions and the point
// where the handle meets the palm. Apply facing and stature only afterwards.
export function fitWeapon(job: ArtJob, sub: WeaponSubType, id: string, frame?: {width:number;height:number}) {
  const hand = handProp(sub, id);
  const form = isSwordForm(sub) ? sub : null;
  const firing = guns.has(sub), fist = fists.has(sub), long = longWeapons.has(sub);
  const ring = job === 'kunoichi' && sub === 'chakra_weapon';
  // Bound the cross-section as well as length. Never squash the artwork.
  const nominal=hand?.width ?? (form ? swordWidth(form,id) : trainingGrip[sub][0]);
  const limit=trainingGrip[sub][5];
  const width=frame && frame.height>0 && frame.width>0 && hand?.painted
    ? Math.min(nominal,limit*frame.width/frame.height) : nominal;
  const anchorX = hand?.gripX ?? (fist ? .44 : long ? .35 : form ? swordGrip(id) : .18);
  const anchorY = hand?.gripY ?? (firing ? .68 : form ? bladeGripY(id) : .53);
  return { hand, form, firing, fist, long, ring, width, anchorX, anchorY };
}

export function ringCarry(ring: boolean, handX: number, extended: boolean, pose: number) {
  return ring && handX < 0 && (extended || pose === 2) ? Math.PI - .15 : undefined;
}
