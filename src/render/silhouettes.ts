import type {WeaponSubType} from '@core/types';

// Dimensions in actor-local pixels, before facing or stature. The two widths
// represent the start and end of the progression. The height budget is for a
// single frame (important for twin blades). Oversize sprites scale uniformly.
export type Grip = readonly [width:number, gripX:number, gripY:number, angle:number];
type Family = readonly [...Grip, startingWidth:number, maxHeight:number];
export const trainingGrip:Record<WeaponSubType,Family>={
  //                      end   x    y   angle  start  height
  short_sword:          [ 81, .14, .50, -0.45,   71,  37],
  katana:               [138, .13, .50, -0.24,  114,  29],
  zanbato:              [142, .13, .50, -0.79,  122,  56],
  bludgeon:             [ 92, .21, .50, -1.86,   78,  44],
  lightsabre:           [119, .13, .50, -0.83,  102,  30],

  knuckle:              [ 33, .35, .50, -0.20,   29,  27],
  gauntlet:             [ 46, .34, .52, -0.12,   39,  33],
  claw:                 [ 56, .23, .50, -0.23,   49,  28],
  boxing_glove:         [ 34, .33, .52, -0.10,   29,  28],
  tonfa:                [ 67, .24, .70, -0.32,   59,  32],

  revolver:             [ 51, .20, .70, -0.21,   44,  34],
  auto_gun:             [ 41, .20, .70, -0.09,   36,  28],
  musket:               [100, .24, .50, -0.12,   86,  40],
  hand_cannon:          [ 85, .21, .50, -0.28,   74,  46],
  bowgun:               [ 68, .25, .58, -0.21,   59,  40],

  spear:                [149, .24, .50, -0.92,  127,  43],
  pole:                 [127, .24, .50, -0.84,  108,  35],
  rod:                  [ 71, .21, .50, -1.05,   61,  34],
  staff:                [124, .23, .50, -1.03,  107,  48],
  broomstick:           [106, .23, .50, -0.69,   92,  43],

  cross:                [102, .23, .50, -1.14,   89,  54],
  rosary:               [ 43, .40, .12, -0.09,   36,  40],
  totem:                [ 98, .23, .50, -1.11,   86,  53],
  scythe:               [127, .25, .50, -0.98,  108,  53],
  battle_axe:           [111, .23, .50, -0.96,   98,  53],

  dagger:               [ 55, .15, .50, -0.43,   45,  25],
  twin_blade:           [ 64, .14, .50, -0.50,   54,  26],
  cane:                 [ 92, .23, .50, -1.06,   79,  41],
  chakra_weapon:        [ 54, .25, .50, -0.27,   44,  41],

  long_lance:           [154, .17, .50, -0.72,  132,  46],
  halberd:              [146, .25, .50, -0.69,  127,  53],
  sun_lance:            [146, .24, .50, -0.95,  126,  46],
  shade_lance:          [142, .24, .50, -0.88,  122,  44],

  court_blade:          [ 80, .14, .50, -0.39,   70,  30],
  long_sabre:           [125, .13, .50, -0.26,  108,  32],
  maul_blade:           [133, .14, .50, -0.80,  115,  55],
  flux_blade:           [113, .13, .50, -0.84,   99,  40],

  harp_bow:             [ 90, .50, .50, -0.75,   79,  43],
  pulley_bow:           [ 99, .50, .50, -0.81,   86,  46],
  heavy_bow:            [ 94, .23, .50, -0.22,   83,  51],
  spirit_bow:           [ 95, .50, .50, -0.76,   82,  42],
  lattice_bow:          [101, .50, .50, -0.74,   87,  48],
  anchor:               [121, .23, .50, -0.71,  107,  56],
};

// Size never depends on a character's current level, damage or reinforcement.
export function progressionWidth(sub:WeaponSubType,requiredLevel:number) {
  const [end,,,,start]=trainingGrip[sub];
  const progress=Math.max(0,Math.min(1,(requiredLevel-1)/84));
  return Math.round(start+(end-start)*progress);
}

// Named weapons keep their individual size and stance. Never route by name.
export const cutSteel:Record<string,readonly [number,number]>={
  relic_heliograph:[122,-.91],relic_carillon:[118,-1.05],
  relic_forked_sky:[119,-.92],relic_blue_wake:[124,-.77],
  relic_refraction:[115,-.94],relic_bequest:[113,-.68],
  relic_thunder_rim:[121,-.93],relic_cinder:[134,-.27],
  relic_vermilion:[127,-.33],relic_plum:[141,-.18],
  relic_red_reef:[128,-.34],relic_dusk:[132,-.26],relic_lunette:[139,-.205],
  m2_wpn_meteor_katana_50:[140,-.21],
};

// Individual presentation widths and resting angles for early weapons.
// The grip itself is always measured on the final cutout.
export const namedFit:Record<string,readonly [number,number]>={
  ...cutSteel,
  m1_wpn_iron_katana:[114,-.26],m1_wpn_steel_katana:[115,-.25],
  lorien_kiln_cleaver:[124,-.79],m1_wpn_kinol_shortsword:[73,-.48],
  m1_wpn_shauta_zanbato:[129,-.8],m1_wpn_guis_frost_lightsabre:[106,-.86],
  m2_wpn_sky_lightsabre:[109,-.86],m2_wpn_twin_dragon_50:[117,-.78],
  m2_wpn_sky_glove:[31,-.12],m2_wpn_behemoth_revolver:[48,-.2],
  m2_wpn_behemoth_staff:[116,-1.02],m2_wpn_underfoot_totem:[92,-1.06],
  unique_wpn_glacier_55:[139,-.83],m2_wpn_terranite_zanbato_55:[139,-.83],
  m2_epic_apophis_55:[144,-.8],m2_epic_elenoire_50:[76,-.45],
  m2_epic_bates_glove_55:[33,-.11],m2_epic_ranger_fate_55:[50,-.2],
  m2_epic_forbidden_staff_55:[121,-1.04],m2_epic_heavenly_totem_55:[95,-1.06],
  m5_wpn_starter_dagger_18:[49,-.43],m5_wpn_starter_chakra_18:[47,-.35],
  m5_wpn_starter_halberd_18:[131,-.71],m3_epic_great_elenoire_85:[87,-.42],
  m1_wpn_lorien_rare_katana:[116,-.25],
  m1_wpn_mirkwood_blade:[117,-.25],
  m1_wpn_blazing_sun_katana:[119,-.25],
  m1_wpn_guis_blood_katana:[120,-.25],
  m3_leg_liberation_katana_85:[135,-.22],
  m4_shengyao_triumph_85:[138,-.22],
  epic_wpn_tidescript_85:[137,-.26],
};
