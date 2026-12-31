import type {WeaponDefinition,WeaponSubType} from './types';

// Only named relics override the weapon family's normal handling.
export function hitstopBase(sub:WeaponSubType, relic?:WeaponDefinition):number {
  if (relic) return relic.baseHitstopTicks;
  if (sub === 'lightsabre' || sub === 'knuckle' || sub === 'auto_gun' || sub === 'dagger') return 3;
  if (
    sub === 'boxing_glove' ||
    sub === 'revolver' ||
    sub === 'staff' ||
    sub === 'rod' ||
    sub === 'bowgun' ||
    sub === 'broomstick' ||
    sub === 'chakra_weapon'
  )
    return 4;
  if (sub === 'zanbato' || sub === 'battle_axe' || sub === 'halberd') return 9;
  if (sub === 'bludgeon' || sub === 'gauntlet' || sub === 'hand_cannon') return 7;
  if (sub === 'totem' || sub === 'spear' || sub === 'long_lance') return 6;
  return 5;
}

export function poiseFactor(sub:WeaponSubType, relic?:WeaponDefinition):number {
  if (relic) return relic.poiseFactor;
  if (sub === 'halberd') return 1.32;
  if (sub === 'battle_axe') return 1.3;
  if (sub === 'bludgeon' || sub === 'gauntlet' || sub === 'hand_cannon') return 1.25;
  if (sub === 'zanbato') return 1.2;
  if (sub === 'totem' || sub === 'spear' || sub === 'long_lance') return 1.18;
  if (sub === 'boxing_glove') return 1.12;
  if (sub === 'lightsabre' || sub === 'dagger') return 0.9;
  return 1.0;
}
