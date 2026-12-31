import type { Graphics } from 'pixi.js';

export type VfxShape =
  | 'slash_arc'
  | 'crescent_wave'
  | 'ring_shockwave'
  | 'pillar'
  | 'vortex'
  | 'meteor'
  | 'lightning_chain'
  | 'laser_beam'
  | 'barrage'
  | 'whip_arc'
  | 'bloom'
  | 'dragon_charge'
  | 'cross_slash'
  | 'shield_burst'
  | 'shatter';

export interface VfxVisualSpec {
  shape: VfxShape;
  primary: number;
  secondary: number;
  radius: number;
  durationTicks: number;
}

/**
 * Exhaustive procedural VFX catalog covering all 90 skill `vfxType` entries across
 * all 20 classes (M0-M5) so every skill archetype renders distinct, readable feedback
 * using pooled Graphics (zero per-frame allocations).
 */
export const VFX_CATALOG: Record<string, VfxVisualSpec> = {
  focus_wand: { shape:'laser_beam',primary:0x8adbeb,secondary:0xe6ffff,radius:47,durationTicks:7 },
  focus_staff: { shape:'crescent_wave',primary:0x99a8dc,secondary:0xe5dfbc,radius:78,durationTicks:13 },
  focus_totem: { shape:'ring_shockwave',primary:0xcfa272,secondary:0xffdaa9,radius:83,durationTicks:14 },
  focus_cross_near: { shape:'shield_burst',primary:0xafbdaf,secondary:0xf1ebc2,radius:47,durationTicks:8 },
  focus_cross_far: { shape:'cross_slash',primary:0xe5c885,secondary:0xffedbd,radius:65,durationTicks:10 },
  // Slayer / Swordsmanship
  slash_arc: { shape: 'slash_arc', primary: 0x70e4ff, secondary: 0xffffff, radius: 92, durationTicks: 12 },
  upper_slash: { shape: 'slash_arc', primary: 0x8cf0ff, secondary: 0xd9faff, radius: 96, durationTicks: 13 },
  upper_arc: { shape: 'slash_arc', primary: 0x99e8ff, secondary: 0xffffff, radius: 98, durationTicks: 13 },
  dash_slash: { shape: 'crescent_wave', primary: 0x62d4ff, secondary: 0xffffff, radius: 112, durationTicks: 14 },
  thrust_dash: { shape: 'laser_beam', primary: 0x80ecff, secondary: 0xffffff, radius: 120, durationTicks: 13 },
  sst_wave: { shape: 'crescent_wave', primary: 0x52c8ff, secondary: 0xe6f9ff, radius: 108, durationTicks: 13 },
  blade_wave: { shape: 'crescent_wave', primary: 0x5cdbff, secondary: 0xffffff, radius: 136, durationTicks: 16 },
  crescent_slash: { shape: 'crescent_wave', primary: 0x99d6ff, secondary: 0xffffff, radius: 128, durationTicks: 15 },
  cherry_slash: { shape: 'bloom', primary: 0xff85c0, secondary: 0xffe6f2, radius: 130, durationTicks: 18 },
  dual_flash: { shape: 'cross_slash', primary: 0xffb8e6, secondary: 0x7df9ff, radius: 132, durationTicks: 16 },
  draw_sword_flash: { shape: 'crescent_wave', primary: 0x70f8ff, secondary: 0xffffff, radius: 182, durationTicks: 18 },
  draw_sword_ring: { shape: 'ring_shockwave', primary: 0x62e8ff, secondary: 0xffffff, radius: 175, durationTicks: 19 },
  isd_flurry: { shape: 'cross_slash', primary: 0x62d8ff, secondary: 0xffffff, radius: 145, durationTicks: 15 },
  isd_wave_finale: { shape: 'crescent_wave', primary: 0x45c8ff, secondary: 0xfff08a, radius: 195, durationTicks: 22 },
  sword_dance_slash: { shape: 'cross_slash', primary: 0x70e8ff, secondary: 0xffffff, radius: 150, durationTicks: 16 },
  sword_dance_finisher: { shape: 'crescent_wave', primary: 0x8cf4ff, secondary: 0xffe875, radius: 198, durationTicks: 22 },
  dimension_slash: { shape: 'cross_slash', primary: 0xc270ff, secondary: 0x7df9ff, radius: 175, durationTicks: 20 },
  wind_crescent: { shape: 'crescent_wave', primary: 0x6ef5c8, secondary: 0xe6fff5, radius: 138, durationTicks: 16 },
  hurricane_spin: { shape: 'vortex', primary: 0x62e8ff, secondary: 0xffffff, radius: 150, durationTicks: 20 },
  awakening_storm: { shape: 'vortex', primary: 0x52d4ff, secondary: 0xffe46b, radius: 200, durationTicks: 26 },
  tempest_crossing: {shape:'slash_arc',primary:0x69d7ce,secondary:0xe2fcf0,radius:108,durationTicks:8},
  tempest_return: {shape:'cross_slash',primary:0xf5c772,secondary:0xfff1c9,radius:145,durationTicks:13},
  gauntlet_induction: {shape:'ring_shockwave',primary:0x69c8c0,secondary:0xf0c980,radius:86,durationTicks:12},
  gauntlet_knuckles: {shape:'shield_burst',primary:0xf2b662,secondary:0xc3f0df,radius:140,durationTicks:16},
  awakening_tempest: { shape: 'vortex', primary: 0x62d4ff, secondary: 0xffffff, radius: 210, durationTicks: 28 },
  kick_gather_stamp: { shape: 'ring_shockwave', primary: 0xdba871, secondary: 0xf2d5a6, radius: 74, durationTicks: 12 },
  kick_gather_release: { shape: 'crescent_wave', primary: 0xc05b34, secondary: 0xffdfa0, radius: 195, durationTicks: 15 },
  awakening_finale: { shape: 'shatter', primary: 0x8cf0ff, secondary: 0xffd43b, radius: 225, durationTicks: 28 },

  // Berserker / Blood / Demon
  blood_slash: { shape: 'slash_arc', primary: 0xe81e3a, secondary: 0xff8a9e, radius: 105, durationTicks: 14 },
  blood_slash_mega: { shape: 'crescent_wave', primary: 0xd91430, secondary: 0xff6b82, radius: 178, durationTicks: 20 },
  gore_cross: { shape: 'cross_slash', primary: 0xe61c38, secondary: 0xff94a6, radius: 122, durationTicks: 16 },
  blood_grab: { shape: 'ring_shockwave', primary: 0xc91632, secondary: 0xff5c70, radius: 100, durationTicks: 15 },
  blood_shockwave: { shape: 'ring_shockwave', primary: 0xd91c36, secondary: 0xff7042, radius: 148, durationTicks: 18 },
  blood_aura_pulse: { shape: 'ring_shockwave', primary: 0xff2b4c, secondary: 0xffb3c1, radius: 120, durationTicks: 16 },
  blood_eruption: { shape: 'pillar', primary: 0xd91632, secondary: 0xff7b42, radius: 155, durationTicks: 22 },
  blood_sword_detonate: { shape: 'pillar', primary: 0xff2442, secondary: 0xffd166, radius: 168, durationTicks: 22 },
  blood_vortex: { shape: 'vortex', primary: 0xb8102a, secondary: 0xff5c75, radius: 165, durationTicks: 22 },
  blood_tempest: { shape: 'vortex', primary: 0xd91430, secondary: 0xff9466, radius: 195, durationTicks: 26 },
  lava_outrage: { shape: 'pillar', primary: 0xff4524, secondary: 0xffd43b, radius: 185, durationTicks: 24 },
  awakening_blood_sword: { shape: 'pillar', primary: 0xe81430, secondary: 0xffc857, radius: 205, durationTicks: 26 },
  awakening_blood_finale: { shape: 'shatter', primary: 0xff1e3c, secondary: 0xffd43b, radius: 230, durationTicks: 28 },
  crimson_cleave: { shape: 'crescent_wave', primary: 0xd9264a, secondary: 0xff99b0, radius: 155, durationTicks: 18 },
  whip_lash: { shape: 'whip_arc', primary: 0xe62e5c, secondary: 0xffb3c6, radius: 170, durationTicks: 16 },
  demon_claw: { shape: 'cross_slash', primary: 0x9926d9, secondary: 0xff4570, radius: 135, durationTicks: 16 },
  abyss_cleave: { shape: 'crescent_wave', primary: 0x7a1fd9, secondary: 0xd48cff, radius: 160, durationTicks: 18 },
  ghost_slash: { shape: 'crescent_wave', primary: 0x7052ff, secondary: 0xb8a3ff, radius: 135, durationTicks: 16 },
  dark_wave: { shape: 'vortex', primary: 0x5c24b8, secondary: 0xb47cff, radius: 145, durationTicks: 18 },
  shadow_cross: { shape: 'cross_slash', primary: 0x6b29d9, secondary: 0xe099ff, radius: 140, durationTicks: 17 },
  void_vortex: { shape: 'vortex', primary: 0x541ca6, secondary: 0xc47cff, radius: 170, durationTicks: 22 },

  // Fighter / Lancer / Knight / Thief
  charge_dragon: { shape: 'dragon_charge', primary: 0xff702b, secondary: 0xffe46b, radius: 140, durationTicks: 18 },
  charge_impact: { shape: 'ring_shockwave', primary: 0xff8a2b, secondary: 0xfff0a3, radius: 130, durationTicks: 16 },
  dragon_dash: { shape: 'dragon_charge', primary: 0xff6224, secondary: 0xffd43b, radius: 155, durationTicks: 18 },
  dragon_impact: { shape: 'pillar', primary: 0xff5a24, secondary: 0xffe875, radius: 170, durationTicks: 22 },
  ground_slam: { shape: 'ring_shockwave', primary: 0xd98c36, secondary: 0xffe08a, radius: 145, durationTicks: 18 },
  seismic_slam: { shape: 'ring_shockwave', primary: 0xe87b24, secondary: 0xffdf66, radius: 168, durationTicks: 20 },
  sonic_burst: { shape: 'ring_shockwave', primary: 0x66e8ff, secondary: 0xffffff, radius: 135, durationTicks: 15 },
  grab_wave: { shape: 'ring_shockwave', primary: 0xffa638, secondary: 0xfff0b3, radius: 125, durationTicks: 16 },
  halberd_cleave: { shape: 'crescent_wave', primary: 0xff8533, secondary: 0xffe08a, radius: 175, durationTicks: 18 },
  warlord_sweep: { shape: 'crescent_wave', primary: 0xe85a24, secondary: 0xffcc4d, radius: 192, durationTicks: 20 },
  dagger_flash: { shape: 'cross_slash', primary: 0xb870ff, secondary: 0x99f2ff, radius: 118, durationTicks: 13 },
  fire_ninjutsu: { shape: 'pillar', primary: 0xff5424, secondary: 0xffe066, radius: 155, durationTicks: 20 },
  flame_pillar: { shape: 'pillar', primary: 0xff4d1f, secondary: 0xffd43b, radius: 162, durationTicks: 21 },
  phoenix_flare: { shape: 'bloom', primary: 0xff6224, secondary: 0xffe875, radius: 188, durationTicks: 24 },
  shield_bash: { shape: 'shield_burst', primary: 0x6df59a, secondary: 0xfff099, radius: 120, durationTicks: 15 },
  pegasus_charge: { shape: 'dragon_charge', primary: 0x70f5a8, secondary: 0xffffff, radius: 168, durationTicks: 20 },
  nature_shockwave: { shape: 'bloom', primary: 0x52e68a, secondary: 0xd4ff99, radius: 158, durationTicks: 20 },
  gaia_bloom: { shape: 'bloom', primary: 0x62f594, secondary: 0xffe48a, radius: 190, durationTicks: 24 },

  // Gunner / Mage / Priest
  gatling_barrage: { shape: 'barrage', primary: 0xffd43b, secondary: 0xff702b, radius: 165, durationTicks: 16 },
  robot_deploy_blast: { shape: 'ring_shockwave', primary: 0x52d4ff, secondary: 0xffa838, radius: 145, durationTicks: 18 },
  elem_burst: { shape: 'bloom', primary: 0xc47cff, secondary: 0x70f8ff, radius: 150, durationTicks: 19 },
  wave_burst: { shape: 'ring_shockwave', primary: 0x70c8ff, secondary: 0xffe875, radius: 148, durationTicks: 18 },
  wave_wheel: { shape: 'vortex', primary: 0x66c4ff, secondary: 0xffffff, radius: 128, durationTicks: 17 },
  lotus_storm: { shape: 'bloom', primary: 0xff94d4, secondary: 0x8cf0ff, radius: 172, durationTicks: 22 },
  meteor_blades: { shape: 'meteor', primary: 0xff702b, secondary: 0xffe066, radius: 155, durationTicks: 20 },
  meteor_rain: { shape: 'meteor', primary: 0xff5a24, secondary: 0xffd43b, radius: 178, durationTicks: 22 },
  meteor_main_explosion: { shape: 'meteor', primary: 0xff3b1f, secondary: 0xfff08a, radius: 205, durationTicks: 26 },

  // V34 Derived Basic Actions (stylized safety net if any event ever queries getVfxSpec)
  slide_friction: { shape: 'slash_arc', primary: 0xffcf6b, secondary: 0xfff5d6, radius: 74, durationTicks: 10 },
  air_z_impact: { shape: 'ring_shockwave', primary: 0x62d8ff, secondary: 0xfff7d6, radius: 112, durationTicks: 14 },
  air_z_dive: { shape: 'slash_arc', primary: 0x80ecff, secondary: 0xffffff, radius: 84, durationTicks: 11 },
  air_z_eagle_dive: { shape: 'ring_shockwave', primary: 0xffb347, secondary: 0xfff5c2, radius: 96, durationTicks: 13 },
  air_z_gun_fan: { shape: 'barrage', primary: 0xffe07d, secondary: 0xffffff, radius: 92, durationTicks: 11 },
  gun_shot: { shape: 'barrage', primary: 0xffd466, secondary: 0xfff5d6, radius: 68, durationTicks: 9 },
  punch: { shape: 'ring_shockwave', primary: 0xffa652, secondary: 0xfff2cc, radius: 78, durationTicks: 11 },
  magic_orb: { shape: 'bloom', primary: 0xb880ff, secondary: 0xe6f8ff, radius: 86, durationTicks: 13 },

  // True Awakenings (all 20 classes)
  true_awaken_slash: { shape: 'shatter', primary: 0x62e8ff, secondary: 0xffe46b, radius: 235, durationTicks: 30 },
  true_awaken_blood: { shape: 'shatter', primary: 0xff1e3c, secondary: 0xffd43b, radius: 240, durationTicks: 30 },
  true_awaken_thunder: { shape: 'lightning_chain', primary: 0x70e4ff, secondary: 0xffe866, radius: 235, durationTicks: 30 },
  true_awaken_dark: { shape: 'vortex', primary: 0x7024d9, secondary: 0xff70d4, radius: 235, durationTicks: 30 },
  true_awaken_dragon: { shape: 'dragon_charge', primary: 0xff6a24, secondary: 0xfff08a, radius: 230, durationTicks: 30 },
  true_awaken_light: { shape: 'bloom', primary: 0xffe866, secondary: 0x8cf4ff, radius: 230, durationTicks: 30 },
  true_awaken_poison: { shape: 'vortex', primary: 0x70e645, secondary: 0xc26bff, radius: 225, durationTicks: 28 },
  true_awaken_slam: { shape: 'ring_shockwave', primary: 0xff8a2b, secondary: 0xffe46b, radius: 230, durationTicks: 30 },
  true_awaken_gun: { shape: 'barrage', primary: 0xffe066, secondary: 0xff455b, radius: 235, durationTicks: 28 },
  true_awaken_laser: { shape: 'laser_beam', primary: 0x52e8ff, secondary: 0xff6b38, radius: 250, durationTicks: 30 },
  true_awaken_mech: { shape: 'laser_beam', primary: 0x62d4ff, secondary: 0xffd43b, radius: 240, durationTicks: 30 },
  true_awaken_sniper: { shape: 'cross_slash', primary: 0xff5a36, secondary: 0xffe875, radius: 235, durationTicks: 28 },
  true_awaken_cosmos: { shape: 'bloom', primary: 0xb870ff, secondary: 0x70f8ff, radius: 245, durationTicks: 32 },
  true_awaken_moon: { shape: 'bloom', primary: 0x99ccff, secondary: 0xffe499, radius: 235, durationTicks: 30 },
  true_awaken_chaser: { shape: 'bloom', primary: 0xff70d4, secondary: 0x62f5ff, radius: 235, durationTicks: 30 },
  true_awaken_candy: { shape: 'meteor', primary: 0xff8ad4, secondary: 0xffe46b, radius: 235, durationTicks: 30 },
  true_awaken_holy: { shape: 'pillar', primary: 0xffe46b, secondary: 0xffffff, radius: 240, durationTicks: 30 },
  true_awaken_cross: { shape: 'cross_slash', primary: 0xffdf5a, secondary: 0x70e8ff, radius: 235, durationTicks: 30 },
  true_awaken_meteor: { shape: 'meteor', primary: 0xff6224, secondary: 0xffe875, radius: 245, durationTicks: 32 },
  true_awaken_demon: { shape: 'vortex', primary: 0x8f1fd9, secondary: 0xff2b4c, radius: 240, durationTicks: 30 },
};

const FALLBACK_SPEC: VfxVisualSpec = {
  shape: 'ring_shockwave',
  primary: 0x5ae6ff,
  secondary: 0xffffff,
  radius: 72,
  durationTicks: 14,
};

export function getVfxSpec(vfxType?: string | null): VfxVisualSpec {
  if (!vfxType) return FALLBACK_SPEC;
  return VFX_CATALOG[vfxType] ?? FALLBACK_SPEC;
}

/**
 * Stateless pooled-Graphics draw routine for any of the 15 procedural VFX shapes.
 * Progress `p` is strictly in `[0, 1]` driven by simulation tick delta (zero rAF drift).
 */
export function drawProceduralVfxBurst(
  g: Graphics,
  spec: VfxVisualSpec,
  x: number,
  y: number,
  z: number,
  p: number
): void {
  const alpha = Math.max(0, 1 - p);
  const sy = y - z;
  const r = spec.radius;

  switch (spec.shape) {
    case 'pillar': {
      // Stylized tapered energy spire instead of a hard engineering rectangle.
      const baseHalf = r * (0.34 - p * 0.08);
      const topHalf = baseHalf * 0.28;
      const h = 155 + r * 0.45;
      const topY = sy - h * (1 - p * 0.2);
      g.poly([
        x - baseHalf, sy + 6,
        x - topHalf, topY,
        x, topY - 18,
        x + topHalf, topY,
        x + baseHalf, sy + 6,
      ])
        .fill({ color: spec.primary, alpha: alpha * 0.4 })
        .stroke({ color: spec.secondary, width: 2.2, alpha: alpha * 0.85 });
      g.poly([
        x - baseHalf * 0.42, sy + 4,
        x, topY - 10,
        x + baseHalf * 0.42, sy + 4,
      ]).fill({ color: spec.secondary, alpha: alpha * 0.72 });
      g.ellipse(x, y, r * (0.4 + p * 0.6), r * 0.22 * (0.4 + p * 0.6)).stroke({
        color: spec.secondary,
        width: 3,
        alpha,
      });
      break;
    }
    case 'meteor': {
      const fallY = sy - (1 - p) * 210;
      g.circle(x, fallY, 18 + r * 0.08)
        .fill({ color: spec.primary, alpha })
        .stroke({ color: spec.secondary, width: 3, alpha });
      g.moveTo(x - 16, fallY - 38).lineTo(x, fallY).stroke({ color: spec.secondary, width: 5, alpha: alpha * 0.7 });
      g.ellipse(x, y, r * (0.25 + p * 0.85), r * 0.32 * (0.25 + p * 0.85)).stroke({
        color: spec.secondary,
        width: 4,
        alpha,
      });
      break;
    }
    case 'vortex': {
      const spin = p * Math.PI * 3.5;
      const rad = r * (0.35 + p * 0.65);
      g.ellipse(x, sy, rad, rad * 0.52)
        .fill({ color: spec.primary, alpha: alpha * 0.2 })
        .stroke({ color: spec.primary, width: 4, alpha });
      for (let i = 0; i < 4; i++) {
        const ang = spin + (i * Math.PI) / 2;
        g.moveTo(x, sy)
          .lineTo(x + Math.cos(ang) * rad, sy + Math.sin(ang) * rad * 0.55)
          .stroke({ color: spec.secondary, width: 2.5, alpha: alpha * 0.85 });
      }
      break;
    }
    case 'lightning_chain': {
      const topY = sy - 200;
      g.moveTo(x - 14, topY)
        .lineTo(x + 18, topY + 65)
        .lineTo(x - 16, topY + 130)
        .lineTo(x + 6, sy)
        .stroke({ color: spec.primary, width: 7, alpha: alpha * 0.55 });
      g.moveTo(x - 14, topY)
        .lineTo(x + 18, topY + 65)
        .lineTo(x - 16, topY + 130)
        .lineTo(x + 6, sy)
        .stroke({ color: spec.secondary, width: 2.5, alpha });
      g.ellipse(x, y, r * (0.3 + p * 0.7), r * 0.28 * (0.3 + p * 0.7)).stroke({
        color: spec.secondary,
        width: 3,
        alpha,
      });
      break;
    }
    case 'laser_beam': {
      // Stylized tapered plasma lance instead of stacked engineering rectangles.
      const halfLen = r * (0.7 + p * 0.4);
      const halfT = Math.max(2.5, (1 - p) * 12);
      const x0 = x - halfLen * 0.4;
      const x1 = x + halfLen;
      const shoulder = x1 - Math.min(26, halfLen * 0.25);
      g.poly([
        x0, sy - halfT * 0.85,
        shoulder, sy - halfT * 0.6,
        x1, sy,
        shoulder, sy + halfT * 0.6,
        x0, sy + halfT * 0.85,
      ]).fill({ color: spec.primary, alpha: alpha * 0.56 });
      g.poly([
        x0, sy - halfT * 0.35,
        shoulder, sy - halfT * 0.24,
        x1, sy,
        shoulder, sy + halfT * 0.24,
        x0, sy + halfT * 0.35,
      ]).fill({ color: spec.secondary, alpha });
      g.star(x0 + 4, sy, 4, halfT * 1.4, halfT * 0.4, 0).fill({ color: spec.secondary, alpha: alpha * 0.9 });
      break;
    }
    case 'barrage': {
      for (let i = 0; i < 5; i++) {
        const ox = ((i - 2) * r) * 0.26;
        const oy = ((i % 3) - 1) * 18;
        g.circle(x + ox, sy + oy, 6 + p * 12)
          .fill({ color: spec.primary, alpha: alpha * 0.4 })
          .stroke({ color: spec.secondary, width: 2, alpha });
      }
      break;
    }
    case 'whip_arc': {
      const span = r * (0.55 + p * 0.5);
      g.moveTo(x - span * 0.5, sy + 18)
        .bezierCurveTo(x, sy - 58, x + span * 0.35, sy + 42, x + span * 0.7, sy - 22)
        .stroke({ color: spec.primary, width: 7, alpha: alpha * 0.75 });
      g.moveTo(x - span * 0.5, sy + 18)
        .bezierCurveTo(x, sy - 58, x + span * 0.35, sy + 42, x + span * 0.7, sy - 22)
        .stroke({ color: spec.secondary, width: 2.5, alpha });
      break;
    }
    case 'bloom': {
      const rad = r * (0.35 + p * 0.65);
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 + p * 0.7;
        g.ellipse(
          x + Math.cos(ang) * rad * 0.42,
          sy + Math.sin(ang) * rad * 0.26,
          rad * 0.36,
          rad * 0.16
        )
          .fill({ color: spec.primary, alpha: alpha * 0.26 })
          .stroke({ color: spec.secondary, width: 2, alpha: alpha * 0.85 });
      }
      break;
    }
    case 'dragon_charge': {
      const rad = r * (0.4 + p * 0.65);
      g.poly([
        x - rad * 0.65, sy - 24,
        x + rad * 0.7, sy,
        x - rad * 0.65, sy + 24,
        x - rad * 0.35, sy,
      ])
        .fill({ color: spec.primary, alpha: alpha * 0.42 })
        .stroke({ color: spec.secondary, width: 3.5, alpha });
      break;
    }
    case 'cross_slash': {
      const len = r * (0.45 + p * 0.55);
      g.moveTo(x - len * 0.6, sy - len * 0.45)
        .lineTo(x + len * 0.6, sy + len * 0.45)
        .stroke({ color: spec.primary, width: 6, alpha });
      g.moveTo(x + len * 0.6, sy - len * 0.45)
        .lineTo(x - len * 0.6, sy + len * 0.45)
        .stroke({ color: spec.secondary, width: 4, alpha });
      break;
    }
    case 'shield_burst': {
      const rad = r * (0.35 + p * 0.6);
      g.poly([
        x, sy - rad * 0.6,
        x + rad * 0.55, sy - rad * 0.2,
        x + rad * 0.4, sy + rad * 0.45,
        x, sy + rad * 0.65,
        x - rad * 0.4, sy + rad * 0.45,
        x - rad * 0.55, sy - rad * 0.2,
      ])
        .fill({ color: spec.primary, alpha: alpha * 0.24 })
        .stroke({ color: spec.secondary, width: 3.5, alpha });
      break;
    }
    case 'crescent_wave':
    case 'slash_arc': {
      const rad = r * (0.45 + p * 0.65);
      g.arc(x, sy, rad, -1.15, 1.05).stroke({
        color: spec.primary,
        width: spec.shape === 'crescent_wave' ? 10 : 6,
        alpha: alpha * 0.72,
      });
      g.arc(x, sy, Math.max(8, rad - 8), -1.0, 0.9).stroke({
        color: spec.secondary,
        width: 3,
        alpha,
      });
      break;
    }
    case 'shatter': {
      const rad = r * (0.4 + p * 0.85);
      g.ellipse(x, sy, rad, rad * 0.55).stroke({ color: spec.primary, width: 7, alpha });
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + p * 0.35;
        g.moveTo(x + Math.cos(ang) * rad * 0.35, sy + Math.sin(ang) * rad * 0.2)
          .lineTo(x + Math.cos(ang) * rad * 1.05, sy + Math.sin(ang) * rad * 0.6)
          .stroke({ color: spec.secondary, width: 3, alpha });
      }
      break;
    }
    default: {
      const rad = r * (0.4 + p * 0.85);
      g.ellipse(x, sy, rad, rad * 0.52).stroke({ color: spec.primary, width: 4, alpha });
      g.ellipse(x, sy, rad * 0.65, rad * 0.34).stroke({ color: spec.secondary, width: 2, alpha: alpha * 0.8 });
      break;
    }
  }
}
