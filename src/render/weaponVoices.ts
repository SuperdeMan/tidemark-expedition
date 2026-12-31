import { WORLD_WIDTH } from '@core/physics';
import type { WeaponSubType } from '@core/types';

export type WeaponAcousticFamily =
  | 'blade'
  | 'heavy'
  | 'brawler'
  | 'firearm'
  | 'bow'
  | 'arcane'
  | 'polearm'
  | 'energy';

export interface VoiceOscLayer {
  type: OscillatorType;
  startHz: number;
  endHz: number;
  durationSec: number;
  gain: number;
  delaySec?: number;
}

export interface VoiceNoiseLayer {
  filterType: BiquadFilterType;
  startHz: number;
  endHz: number;
  q: number;
  durationSec: number;
  gain: number;
  delaySec?: number;
}

export interface WeaponVoiceProfile {
  subType: WeaponSubType;
  family: WeaponAcousticFamily;
  /** Distinct layered impact components (body + transient + optional harmonic tail). */
  hitOscs: readonly VoiceOscLayer[];
  hitNoise?: VoiceNoiseLayer;
  /** Distinct whiff/cast air or charge layers (e.g., gauntlet whiff has zero solid impact thump). */
  whiffOscs: readonly VoiceOscLayer[];
  whiffNoise?: VoiceNoiseLayer;
  /** Reverb send proportion routed to the effects reverb bus (0..0.45). */
  reverbSend: number;
  /** Total nominal peak budget used by audioSchedule for headroom calculation. */
  nominalPeak: number;
  /** Acoustic fingerprint tag for QA & regression checks. */
  timbreTag: string;
}

/**
 * Normalize a world contact X coordinate into a comfortable stereo pan value in [-0.78, 0.78].
 * Centered (0) when no spatial contact exists; alerts & UI always remain centered.
 */
export function computeStereoPan(contactX?: number, viewWidth = WORLD_WIDTH): number {
  if (typeof contactX !== 'number' || !Number.isFinite(contactX) || viewWidth <= 0) {
    return 0;
  }
  const normalized = (contactX - viewWidth * 0.5) / (viewWidth * 0.5);
  return Math.max(-0.78, Math.min(0.78, normalized * 0.78));
}

/**
 * Compile-time exhaustive voice registry covering all 43 WeaponSubTypes across 8 families.
 * 1B.1 spotlight voices: zanbato, lightsabre, gauntlet, revolver, staff.
 * All 43 subtypes carry distinct family-differentiated envelopes and frequencies.
 */
export const WEAPON_VOICE_PROFILES: Record<WeaponSubType, WeaponVoiceProfile> = {
  // --- 1. Short blades & cutting (6) ---
  // Note: katana keeps 1 tonal oscillator + filtered edge noise so 1A oscillator count contract remains exact.
  katana: {
    subType: 'katana',
    family: 'blade',
    hitOscs: [{ type: 'sawtooth', startHz: 620, endHz: 150, durationSec: 0.105, gain: 0.11 }],
    hitNoise: { filterType: 'bandpass', startHz: 3200, endHz: 1100, q: 1.4, durationSec: 0.085, gain: 0.08 },
    whiffOscs: [{ type: 'sine', startHz: 420, endHz: 780, durationSec: 0.075, gain: 0.04 }],
    whiffNoise: { filterType: 'bandpass', startHz: 1200, endHz: 3400, q: 1.6, durationSec: 0.08, gain: 0.07 },
    reverbSend: 0.12,
    nominalPeak: 0.14,
    timbreTag: 'blade_katana_slice',
  },
  short_sword: {
    subType: 'short_sword',
    family: 'blade',
    hitOscs: [
      { type: 'sine', startHz: 780, endHz: 310, durationSec: 0.08, gain: 0.10 },
      { type: 'triangle', startHz: 1480, endHz: 740, durationSec: 0.055, gain: 0.045 },
    ],
    hitNoise: { filterType: 'highpass', startHz: 3400, endHz: 1800, q: 1.2, durationSec: 0.055, gain: 0.06 },
    whiffOscs: [{ type: 'sine', startHz: 520, endHz: 910, durationSec: 0.055, gain: 0.035 }],
    whiffNoise: { filterType: 'bandpass', startHz: 1600, endHz: 4100, q: 1.8, durationSec: 0.06, gain: 0.06 },
    reverbSend: 0.10,
    nominalPeak: 0.14,
    timbreTag: 'blade_short_snap',
  },
  dagger: {
    subType: 'dagger',
    family: 'blade',
    hitOscs: [
      { type: 'triangle', startHz: 1120, endHz: 410, durationSec: 0.065, gain: 0.095 },
      { type: 'sine', startHz: 2240, endHz: 1180, durationSec: 0.045, gain: 0.04 },
    ],
    hitNoise: { filterType: 'highpass', startHz: 4200, endHz: 2400, q: 1.5, durationSec: 0.045, gain: 0.065 },
    whiffOscs: [{ type: 'sine', startHz: 680, endHz: 1320, durationSec: 0.045, gain: 0.03 }],
    whiffNoise: { filterType: 'bandpass', startHz: 2400, endHz: 5200, q: 1.9, durationSec: 0.05, gain: 0.055 },
    reverbSend: 0.08,
    nominalPeak: 0.13,
    timbreTag: 'blade_dagger_flick',
  },
  twin_blade: {
    subType: 'twin_blade',
    family: 'blade',
    hitOscs: [
      { type: 'sawtooth', startHz: 840, endHz: 270, durationSec: 0.075, gain: 0.085 },
      { type: 'triangle', startHz: 1260, endHz: 460, durationSec: 0.065, gain: 0.05, delaySec: 0.018 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3800, endHz: 1900, q: 1.4, durationSec: 0.07, gain: 0.06 },
    whiffOscs: [{ type: 'triangle', startHz: 560, endHz: 1120, durationSec: 0.06, gain: 0.035 }],
    whiffNoise: { filterType: 'bandpass', startHz: 1800, endHz: 4400, q: 1.5, durationSec: 0.065, gain: 0.06 },
    reverbSend: 0.11,
    nominalPeak: 0.14,
    timbreTag: 'blade_twin_double',
  },
  long_sabre: {
    subType: 'long_sabre',
    family: 'blade',
    hitOscs: [
      { type: 'sawtooth', startHz: 510, endHz: 128, durationSec: 0.145, gain: 0.11 },
      { type: 'sine', startHz: 1340, endHz: 690, durationSec: 0.13, gain: 0.045 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2600, endHz: 780, q: 1.1, durationSec: 0.14, gain: 0.095 },
    whiffOscs: [{ type: 'sine', startHz: 320, endHz: 640, durationSec: 0.11, gain: 0.045 }],
    whiffNoise: { filterType: 'bandpass', startHz: 850, endHz: 2800, q: 1.3, durationSec: 0.13, gain: 0.085 },
    reverbSend: 0.16,
    nominalPeak: 0.16,
    timbreTag: 'blade_long_sweep',
  },
  court_blade: {
    subType: 'court_blade',
    family: 'blade',
    hitOscs: [
      { type: 'triangle', startHz: 940, endHz: 290, durationSec: 0.095, gain: 0.10 },
      { type: 'sine', startHz: 1960, endHz: 1320, durationSec: 0.11, gain: 0.05 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3500, endHz: 1450, q: 1.6, durationSec: 0.085, gain: 0.065 },
    whiffOscs: [{ type: 'sine', startHz: 610, endHz: 1180, durationSec: 0.065, gain: 0.035 }],
    whiffNoise: { filterType: 'bandpass', startHz: 1700, endHz: 4200, q: 1.7, durationSec: 0.075, gain: 0.065 },
    reverbSend: 0.15,
    nominalPeak: 0.15,
    timbreTag: 'blade_court_ring',
  },

  // --- 2. Heavy impacts (6) ---
  // Spotlight 1B.1 representative: Zanbato (short air rush + deep sub impact + longer metallic ring tail)
  zanbato: {
    subType: 'zanbato',
    family: 'heavy',
    hitOscs: [
      { type: 'triangle', startHz: 168, endHz: 38, durationSec: 0.21, gain: 0.19 },
      { type: 'sawtooth', startHz: 440, endHz: 165, durationSec: 0.24, gain: 0.065, delaySec: 0.008 },
      { type: 'sine', startHz: 890, endHz: 640, durationSec: 0.26, gain: 0.042, delaySec: 0.012 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1850, endHz: 380, q: 0.75, durationSec: 0.16, gain: 0.11 },
    whiffOscs: [{ type: 'triangle', startHz: 190, endHz: 78, durationSec: 0.17, gain: 0.065 }],
    whiffNoise: { filterType: 'bandpass', startHz: 480, endHz: 1650, q: 0.9, durationSec: 0.18, gain: 0.11 },
    reverbSend: 0.28,
    nominalPeak: 0.24,
    timbreTag: 'heavy_zanbato_clang',
  },
  bludgeon: {
    subType: 'bludgeon',
    family: 'heavy',
    hitOscs: [
      { type: 'square', startHz: 215, endHz: 56, durationSec: 0.145, gain: 0.13 },
      { type: 'sine', startHz: 112, endHz: 42, durationSec: 0.16, gain: 0.11 },
    ],
    hitNoise: { filterType: 'lowpass', startHz: 1200, endHz: 310, q: 0.8, durationSec: 0.11, gain: 0.08 },
    whiffOscs: [{ type: 'triangle', startHz: 240, endHz: 95, durationSec: 0.12, gain: 0.055 }],
    whiffNoise: { filterType: 'lowpass', startHz: 980, endHz: 420, q: 0.9, durationSec: 0.12, gain: 0.08 },
    reverbSend: 0.18,
    nominalPeak: 0.20,
    timbreTag: 'heavy_bludgeon_thud',
  },
  battle_axe: {
    subType: 'battle_axe',
    family: 'heavy',
    hitOscs: [
      { type: 'sawtooth', startHz: 195, endHz: 46, durationSec: 0.19, gain: 0.16 },
      { type: 'square', startHz: 560, endHz: 185, durationSec: 0.14, gain: 0.055 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2100, endHz: 520, q: 0.85, durationSec: 0.13, gain: 0.10 },
    whiffOscs: [{ type: 'sawtooth', startHz: 210, endHz: 84, durationSec: 0.15, gain: 0.055 }],
    whiffNoise: { filterType: 'bandpass', startHz: 620, endHz: 1900, q: 1.0, durationSec: 0.16, gain: 0.095 },
    reverbSend: 0.24,
    nominalPeak: 0.22,
    timbreTag: 'heavy_axe_cleave',
  },
  maul_blade: {
    subType: 'maul_blade',
    family: 'heavy',
    hitOscs: [
      { type: 'triangle', startHz: 152, endHz: 36, durationSec: 0.22, gain: 0.18 },
      { type: 'sawtooth', startHz: 360, endHz: 118, durationSec: 0.18, gain: 0.06 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1500, endHz: 340, q: 0.8, durationSec: 0.15, gain: 0.095 },
    whiffOscs: [{ type: 'triangle', startHz: 175, endHz: 70, durationSec: 0.16, gain: 0.06 }],
    whiffNoise: { filterType: 'bandpass', startHz: 450, endHz: 1400, q: 0.9, durationSec: 0.17, gain: 0.10 },
    reverbSend: 0.25,
    nominalPeak: 0.22,
    timbreTag: 'heavy_maul_crush',
  },
  anchor: {
    subType: 'anchor',
    family: 'heavy',
    hitOscs: [
      { type: 'triangle', startHz: 126, endHz: 32, durationSec: 0.24, gain: 0.19 },
      { type: 'sine', startHz: 610, endHz: 430, durationSec: 0.29, gain: 0.055, delaySec: 0.01 },
      { type: 'sine', startHz: 1140, endHz: 870, durationSec: 0.24, gain: 0.032, delaySec: 0.015 },
    ],
    hitNoise: { filterType: 'lowpass', startHz: 1400, endHz: 290, q: 0.7, durationSec: 0.17, gain: 0.10 },
    whiffOscs: [{ type: 'sine', startHz: 145, endHz: 62, durationSec: 0.19, gain: 0.065 }],
    whiffNoise: { filterType: 'bandpass', startHz: 380, endHz: 1150, q: 0.8, durationSec: 0.19, gain: 0.10 },
    reverbSend: 0.30,
    nominalPeak: 0.24,
    timbreTag: 'heavy_anchor_toll',
  },
  totem: {
    subType: 'totem',
    family: 'heavy',
    hitOscs: [
      { type: 'sine', startHz: 185, endHz: 64, durationSec: 0.17, gain: 0.16 },
      { type: 'triangle', startHz: 315, endHz: 140, durationSec: 0.12, gain: 0.07 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 920, endHz: 360, q: 1.5, durationSec: 0.09, gain: 0.07 },
    whiffOscs: [{ type: 'sine', startHz: 205, endHz: 92, durationSec: 0.13, gain: 0.05 }],
    whiffNoise: { filterType: 'bandpass', startHz: 520, endHz: 1280, q: 1.2, durationSec: 0.12, gain: 0.075 },
    reverbSend: 0.20,
    nominalPeak: 0.20,
    timbreTag: 'heavy_totem_wood',
  },

  // --- 3. Close-quarters brawlers (5) ---
  // Spotlight 1B.1 representative: Gauntlet (leather/plate slap + tight low contact punch; whiff is PURE air, ZERO thump)
  gauntlet: {
    subType: 'gauntlet',
    family: 'brawler',
    hitOscs: [
      { type: 'triangle', startHz: 220, endHz: 48, durationSec: 0.135, gain: 0.17 },
      { type: 'sine', startHz: 98, endHz: 38, durationSec: 0.12, gain: 0.12 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1650, endHz: 540, q: 1.1, durationSec: 0.065, gain: 0.13 },
    // Whiff has NO solid impact oscillator — pure quick air sweep!
    whiffOscs: [],
    whiffNoise: { filterType: 'bandpass', startHz: 720, endHz: 2100, q: 1.4, durationSec: 0.075, gain: 0.095 },
    reverbSend: 0.12,
    nominalPeak: 0.22,
    timbreTag: 'brawler_gauntlet_impact',
  },
  boxing_glove: {
    subType: 'boxing_glove',
    family: 'brawler',
    hitOscs: [
      { type: 'sine', startHz: 255, endHz: 62, durationSec: 0.105, gain: 0.16 },
      { type: 'triangle', startHz: 125, endHz: 50, durationSec: 0.09, gain: 0.09 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1250, endHz: 480, q: 1.2, durationSec: 0.055, gain: 0.11 },
    whiffOscs: [],
    whiffNoise: { filterType: 'bandpass', startHz: 900, endHz: 2600, q: 1.6, durationSec: 0.06, gain: 0.08 },
    reverbSend: 0.09,
    nominalPeak: 0.19,
    timbreTag: 'brawler_glove_leather',
  },
  knuckle: {
    subType: 'knuckle',
    family: 'brawler',
    hitOscs: [
      { type: 'triangle', startHz: 310, endHz: 74, durationSec: 0.095, gain: 0.14 },
      { type: 'sine', startHz: 680, endHz: 290, durationSec: 0.08, gain: 0.06 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2100, endHz: 850, q: 1.3, durationSec: 0.05, gain: 0.085 },
    whiffOscs: [],
    whiffNoise: { filterType: 'bandpass', startHz: 1100, endHz: 3100, q: 1.6, durationSec: 0.055, gain: 0.075 },
    reverbSend: 0.14,
    nominalPeak: 0.18,
    timbreTag: 'brawler_knuckle_ki',
  },
  claw: {
    subType: 'claw',
    family: 'brawler',
    hitOscs: [
      { type: 'sawtooth', startHz: 920, endHz: 240, durationSec: 0.08, gain: 0.10 },
      { type: 'triangle', startHz: 340, endHz: 90, durationSec: 0.075, gain: 0.08 },
    ],
    hitNoise: { filterType: 'highpass', startHz: 3200, endHz: 1600, q: 1.5, durationSec: 0.07, gain: 0.115 },
    whiffOscs: [],
    whiffNoise: { filterType: 'highpass', startHz: 2400, endHz: 4800, q: 1.7, durationSec: 0.065, gain: 0.085 },
    reverbSend: 0.10,
    nominalPeak: 0.18,
    timbreTag: 'brawler_claw_rake',
  },
  tonfa: {
    subType: 'tonfa',
    family: 'brawler',
    hitOscs: [
      { type: 'square', startHz: 410, endHz: 120, durationSec: 0.085, gain: 0.12 },
      { type: 'triangle', startHz: 195, endHz: 75, durationSec: 0.095, gain: 0.09 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1850, endHz: 760, q: 1.8, durationSec: 0.045, gain: 0.085 },
    whiffOscs: [],
    whiffNoise: { filterType: 'bandpass', startHz: 960, endHz: 2400, q: 1.5, durationSec: 0.06, gain: 0.08 },
    reverbSend: 0.11,
    nominalPeak: 0.18,
    timbreTag: 'brawler_tonfa_crack',
  },

  // --- 4. Firearms (4) ---
  // Spotlight 1B.1 representative: Revolver (crisp mechanical click + target bullet impact separated from muzzle)
  revolver: {
    subType: 'revolver',
    family: 'firearm',
    hitOscs: [
      { type: 'triangle', startHz: 860, endHz: 165, durationSec: 0.065, gain: 0.11 },
      { type: 'sine', startHz: 1680, endHz: 620, durationSec: 0.045, gain: 0.045 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3400, endHz: 1150, q: 1.5, durationSec: 0.055, gain: 0.095 },
    whiffOscs: [{ type: 'square', startHz: 1420, endHz: 520, durationSec: 0.032, gain: 0.045 }],
    whiffNoise: { filterType: 'bandpass', startHz: 2800, endHz: 1600, q: 2.0, durationSec: 0.035, gain: 0.05 },
    reverbSend: 0.13,
    nominalPeak: 0.16,
    timbreTag: 'firearm_revolver_snap',
  },
  auto_gun: {
    subType: 'auto_gun',
    family: 'firearm',
    hitOscs: [{ type: 'sawtooth', startHz: 980, endHz: 210, durationSec: 0.048, gain: 0.10 }],
    hitNoise: { filterType: 'highpass', startHz: 3600, endHz: 1800, q: 1.2, durationSec: 0.04, gain: 0.085 },
    whiffOscs: [{ type: 'square', startHz: 1620, endHz: 780, durationSec: 0.025, gain: 0.035 }],
    reverbSend: 0.08,
    nominalPeak: 0.14,
    timbreTag: 'firearm_auto_zip',
  },
  hand_cannon: {
    subType: 'hand_cannon',
    family: 'firearm',
    hitOscs: [
      { type: 'sawtooth', startHz: 235, endHz: 36, durationSec: 0.21, gain: 0.18 },
      { type: 'sine', startHz: 110, endHz: 34, durationSec: 0.23, gain: 0.13 },
    ],
    hitNoise: { filterType: 'lowpass', startHz: 2200, endHz: 280, q: 0.7, durationSec: 0.18, gain: 0.12 },
    whiffOscs: [{ type: 'triangle', startHz: 280, endHz: 85, durationSec: 0.12, gain: 0.06 }],
    whiffNoise: { filterType: 'lowpass', startHz: 1400, endHz: 320, q: 0.8, durationSec: 0.11, gain: 0.08 },
    reverbSend: 0.28,
    nominalPeak: 0.23,
    timbreTag: 'firearm_cannon_boom',
  },
  musket: {
    subType: 'musket',
    family: 'firearm',
    hitOscs: [
      { type: 'sawtooth', startHz: 720, endHz: 115, durationSec: 0.115, gain: 0.125 },
      { type: 'sine', startHz: 1380, endHz: 390, durationSec: 0.09, gain: 0.05 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3200, endHz: 680, q: 1.0, durationSec: 0.12, gain: 0.10 },
    whiffOscs: [{ type: 'triangle', startHz: 940, endHz: 340, durationSec: 0.06, gain: 0.04 }],
    reverbSend: 0.22,
    nominalPeak: 0.18,
    timbreTag: 'firearm_musket_crack',
  },

  // --- 5. Bows & Crossbows (6) ---
  bowgun: {
    subType: 'bowgun',
    family: 'bow',
    hitOscs: [
      { type: 'triangle', startHz: 1050, endHz: 280, durationSec: 0.065, gain: 0.105 },
      { type: 'sine', startHz: 520, endHz: 190, durationSec: 0.07, gain: 0.05 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3100, endHz: 1500, q: 1.7, durationSec: 0.05, gain: 0.075 },
    whiffOscs: [{ type: 'triangle', startHz: 620, endHz: 320, durationSec: 0.05, gain: 0.045 }],
    reverbSend: 0.10,
    nominalPeak: 0.15,
    timbreTag: 'bow_bowgun_bolt',
  },
  harp_bow: {
    subType: 'harp_bow',
    family: 'bow',
    hitOscs: [
      { type: 'sine', startHz: 880, endHz: 440, durationSec: 0.14, gain: 0.10 },
      { type: 'triangle', startHz: 1320, endHz: 880, durationSec: 0.15, gain: 0.055 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2600, endHz: 1300, q: 1.9, durationSec: 0.06, gain: 0.05 },
    whiffOscs: [{ type: 'sine', startHz: 740, endHz: 1110, durationSec: 0.11, gain: 0.055 }],
    reverbSend: 0.24,
    nominalPeak: 0.16,
    timbreTag: 'bow_harp_string',
  },
  pulley_bow: {
    subType: 'pulley_bow',
    family: 'bow',
    hitOscs: [
      { type: 'sawtooth', startHz: 760, endHz: 210, durationSec: 0.085, gain: 0.105 },
      { type: 'square', startHz: 1440, endHz: 620, durationSec: 0.04, gain: 0.04 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2900, endHz: 1100, q: 1.6, durationSec: 0.06, gain: 0.075 },
    whiffOscs: [{ type: 'triangle', startHz: 480, endHz: 920, durationSec: 0.075, gain: 0.045 }],
    reverbSend: 0.13,
    nominalPeak: 0.16,
    timbreTag: 'bow_pulley_whir',
  },
  heavy_bow: {
    subType: 'heavy_bow',
    family: 'bow',
    hitOscs: [
      { type: 'triangle', startHz: 320, endHz: 78, durationSec: 0.155, gain: 0.15 },
      { type: 'sawtooth', startHz: 690, endHz: 220, durationSec: 0.10, gain: 0.06 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2200, endHz: 650, q: 1.1, durationSec: 0.095, gain: 0.095 },
    whiffOscs: [{ type: 'triangle', startHz: 310, endHz: 145, durationSec: 0.11, gain: 0.06 }],
    reverbSend: 0.20,
    nominalPeak: 0.19,
    timbreTag: 'bow_heavy_thrum',
  },
  spirit_bow: {
    subType: 'spirit_bow',
    family: 'bow',
    hitOscs: [
      { type: 'sine', startHz: 1020, endHz: 380, durationSec: 0.145, gain: 0.095 },
      { type: 'triangle', startHz: 1580, endHz: 940, durationSec: 0.16, gain: 0.055 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3400, endHz: 1900, q: 2.2, durationSec: 0.09, gain: 0.06 },
    whiffOscs: [{ type: 'sine', startHz: 540, endHz: 1260, durationSec: 0.11, gain: 0.05 }],
    reverbSend: 0.26,
    nominalPeak: 0.16,
    timbreTag: 'bow_spirit_wisp',
  },
  lattice_bow: {
    subType: 'lattice_bow',
    family: 'bow',
    hitOscs: [
      { type: 'triangle', startHz: 840, endHz: 250, durationSec: 0.095, gain: 0.105 },
      { type: 'sine', startHz: 1680, endHz: 840, durationSec: 0.08, gain: 0.048, delaySec: 0.015 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3000, endHz: 1200, q: 1.5, durationSec: 0.065, gain: 0.075 },
    whiffOscs: [{ type: 'triangle', startHz: 580, endHz: 1040, durationSec: 0.075, gain: 0.045 }],
    reverbSend: 0.16,
    nominalPeak: 0.16,
    timbreTag: 'bow_lattice_snap',
  },

  // --- 6. Arcane implements (6) ---
  // Spotlight 1B.1 representative: Staff (warm resonant arcane impact + distinct ethereal charge whiff, leaves alert band clean)
  staff: {
    subType: 'staff',
    family: 'arcane',
    hitOscs: [
      { type: 'sine', startHz: 390, endHz: 145, durationSec: 0.18, gain: 0.125 },
      { type: 'triangle', startHz: 585, endHz: 292, durationSec: 0.16, gain: 0.065, delaySec: 0.01 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1450, endHz: 620, q: 1.6, durationSec: 0.11, gain: 0.065 },
    whiffOscs: [
      { type: 'sine', startHz: 250, endHz: 520, durationSec: 0.14, gain: 0.065 },
      { type: 'triangle', startHz: 375, endHz: 750, durationSec: 0.12, gain: 0.035 },
    ],
    whiffNoise: { filterType: 'bandpass', startHz: 900, endHz: 1900, q: 2.0, durationSec: 0.12, gain: 0.05 },
    reverbSend: 0.30,
    nominalPeak: 0.18,
    timbreTag: 'arcane_staff_resonance',
  },
  rod: {
    subType: 'rod',
    family: 'arcane',
    hitOscs: [
      { type: 'sine', startHz: 680, endHz: 310, durationSec: 0.11, gain: 0.10 },
      { type: 'sine', startHz: 1360, endHz: 820, durationSec: 0.095, gain: 0.045 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2400, endHz: 1200, q: 2.0, durationSec: 0.065, gain: 0.05 },
    whiffOscs: [{ type: 'sine', startHz: 460, endHz: 920, durationSec: 0.08, gain: 0.05 }],
    reverbSend: 0.22,
    nominalPeak: 0.15,
    timbreTag: 'arcane_rod_spark',
  },
  broomstick: {
    subType: 'broomstick',
    family: 'arcane',
    hitOscs: [
      { type: 'triangle', startHz: 490, endHz: 185, durationSec: 0.11, gain: 0.095 },
      { type: 'sine', startHz: 980, endHz: 560, durationSec: 0.09, gain: 0.04 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1800, endHz: 950, q: 0.9, durationSec: 0.12, gain: 0.095 },
    whiffOscs: [{ type: 'sine', startHz: 340, endHz: 680, durationSec: 0.10, gain: 0.04 }],
    whiffNoise: { filterType: 'bandpass', startHz: 750, endHz: 2400, q: 0.9, durationSec: 0.13, gain: 0.09 },
    reverbSend: 0.20,
    nominalPeak: 0.16,
    timbreTag: 'arcane_broom_gust',
  },
  rosary: {
    subType: 'rosary',
    family: 'arcane',
    hitOscs: [
      { type: 'sine', startHz: 760, endHz: 510, durationSec: 0.16, gain: 0.095 },
      { type: 'sine', startHz: 1140, endHz: 760, durationSec: 0.14, gain: 0.05, delaySec: 0.016 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2100, endHz: 1300, q: 2.4, durationSec: 0.06, gain: 0.045 },
    whiffOscs: [{ type: 'sine', startHz: 510, endHz: 765, durationSec: 0.10, gain: 0.05 }],
    reverbSend: 0.28,
    nominalPeak: 0.15,
    timbreTag: 'arcane_rosary_beads',
  },
  cane: {
    subType: 'cane',
    family: 'arcane',
    hitOscs: [
      { type: 'triangle', startHz: 540, endHz: 210, durationSec: 0.125, gain: 0.105 },
      { type: 'sine', startHz: 1080, endHz: 620, durationSec: 0.10, gain: 0.045 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1900, endHz: 900, q: 1.8, durationSec: 0.06, gain: 0.055 },
    whiffOscs: [{ type: 'triangle', startHz: 390, endHz: 780, durationSec: 0.085, gain: 0.045 }],
    reverbSend: 0.22,
    nominalPeak: 0.15,
    timbreTag: 'arcane_cane_tap',
  },
  cross: {
    subType: 'cross',
    family: 'arcane',
    hitOscs: [
      { type: 'triangle', startHz: 260, endHz: 78, durationSec: 0.19, gain: 0.14 },
      { type: 'sine', startHz: 520, endHz: 390, durationSec: 0.22, gain: 0.065, delaySec: 0.01 },
    ],
    hitNoise: { filterType: 'lowpass', startHz: 1350, endHz: 420, q: 1.0, durationSec: 0.10, gain: 0.07 },
    whiffOscs: [{ type: 'sine', startHz: 330, endHz: 495, durationSec: 0.13, gain: 0.055 }],
    reverbSend: 0.30,
    nominalPeak: 0.19,
    timbreTag: 'arcane_cross_chime',
  },

  // --- 7. Polearms (7) ---
  spear: {
    subType: 'spear',
    family: 'polearm',
    hitOscs: [
      { type: 'sawtooth', startHz: 710, endHz: 180, durationSec: 0.095, gain: 0.11 },
      { type: 'triangle', startHz: 340, endHz: 110, durationSec: 0.09, gain: 0.065 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3100, endHz: 1200, q: 1.5, durationSec: 0.07, gain: 0.085 },
    whiffOscs: [{ type: 'sine', startHz: 480, endHz: 1050, durationSec: 0.07, gain: 0.04 }],
    whiffNoise: { filterType: 'bandpass', startHz: 1500, endHz: 3900, q: 1.6, durationSec: 0.075, gain: 0.075 },
    reverbSend: 0.14,
    nominalPeak: 0.16,
    timbreTag: 'polearm_spear_thrust',
  },
  pole: {
    subType: 'pole',
    family: 'polearm',
    hitOscs: [
      { type: 'triangle', startHz: 330, endHz: 105, durationSec: 0.115, gain: 0.13 },
      { type: 'sine', startHz: 175, endHz: 72, durationSec: 0.105, gain: 0.075 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 1400, endHz: 560, q: 1.2, durationSec: 0.075, gain: 0.075 },
    whiffOscs: [{ type: 'sine', startHz: 260, endHz: 560, durationSec: 0.09, gain: 0.045 }],
    whiffNoise: { filterType: 'bandpass', startHz: 780, endHz: 2100, q: 1.1, durationSec: 0.095, gain: 0.085 },
    reverbSend: 0.15,
    nominalPeak: 0.17,
    timbreTag: 'polearm_pole_sweep',
  },
  long_lance: {
    subType: 'long_lance',
    family: 'polearm',
    hitOscs: [
      { type: 'sawtooth', startHz: 560, endHz: 135, durationSec: 0.125, gain: 0.12 },
      { type: 'triangle', startHz: 240, endHz: 72, durationSec: 0.12, gain: 0.08 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2700, endHz: 950, q: 1.3, durationSec: 0.085, gain: 0.09 },
    whiffOscs: [{ type: 'sine', startHz: 390, endHz: 860, durationSec: 0.09, gain: 0.045 }],
    whiffNoise: { filterType: 'bandpass', startHz: 1100, endHz: 3100, q: 1.3, durationSec: 0.095, gain: 0.08 },
    reverbSend: 0.18,
    nominalPeak: 0.18,
    timbreTag: 'polearm_lance_pierce',
  },
  halberd: {
    subType: 'halberd',
    family: 'polearm',
    hitOscs: [
      { type: 'square', startHz: 245, endHz: 52, durationSec: 0.17, gain: 0.145 },
      { type: 'sawtooth', startHz: 520, endHz: 175, durationSec: 0.15, gain: 0.06 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2100, endHz: 580, q: 0.9, durationSec: 0.13, gain: 0.095 },
    whiffOscs: [{ type: 'triangle', startHz: 220, endHz: 95, durationSec: 0.13, gain: 0.055 }],
    whiffNoise: { filterType: 'bandpass', startHz: 650, endHz: 1950, q: 1.0, durationSec: 0.14, gain: 0.095 },
    reverbSend: 0.22,
    nominalPeak: 0.20,
    timbreTag: 'polearm_halberd_arc',
  },
  sun_lance: {
    subType: 'sun_lance',
    family: 'polearm',
    hitOscs: [
      { type: 'triangle', startHz: 820, endHz: 260, durationSec: 0.12, gain: 0.11 },
      { type: 'sine', startHz: 1640, endHz: 980, durationSec: 0.13, gain: 0.055 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3200, endHz: 1400, q: 1.6, durationSec: 0.08, gain: 0.07 },
    whiffOscs: [{ type: 'sine', startHz: 540, endHz: 1220, durationSec: 0.095, gain: 0.05 }],
    reverbSend: 0.24,
    nominalPeak: 0.17,
    timbreTag: 'polearm_sun_flare',
  },
  shade_lance: {
    subType: 'shade_lance',
    family: 'polearm',
    hitOscs: [
      { type: 'sawtooth', startHz: 420, endHz: 92, durationSec: 0.14, gain: 0.12 },
      { type: 'sine', startHz: 840, endHz: 310, durationSec: 0.15, gain: 0.05 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2000, endHz: 520, q: 1.4, durationSec: 0.11, gain: 0.08 },
    whiffOscs: [{ type: 'triangle', startHz: 310, endHz: 145, durationSec: 0.105, gain: 0.05 }],
    reverbSend: 0.25,
    nominalPeak: 0.17,
    timbreTag: 'polearm_shade_rend',
  },
  scythe: {
    subType: 'scythe',
    family: 'polearm',
    hitOscs: [
      { type: 'sawtooth', startHz: 480, endHz: 112, durationSec: 0.155, gain: 0.125 },
      { type: 'triangle', startHz: 960, endHz: 340, durationSec: 0.14, gain: 0.055 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 2600, endHz: 740, q: 1.1, durationSec: 0.13, gain: 0.095 },
    whiffOscs: [{ type: 'sawtooth', startHz: 350, endHz: 740, durationSec: 0.11, gain: 0.045 }],
    whiffNoise: { filterType: 'bandpass', startHz: 950, endHz: 2900, q: 1.2, durationSec: 0.12, gain: 0.09 },
    reverbSend: 0.22,
    nominalPeak: 0.18,
    timbreTag: 'polearm_scythe_reap',
  },

  // --- 8. High-frequency & energy (3) ---
  // Spotlight 1B.1 representative: Lightsabre (fast onset + short bright plasma overtone, crisp light weight vs Zanbato)
  lightsabre: {
    subType: 'lightsabre',
    family: 'energy',
    hitOscs: [
      { type: 'sawtooth', startHz: 1120, endHz: 320, durationSec: 0.095, gain: 0.095 },
      { type: 'sine', startHz: 2240, endHz: 1280, durationSec: 0.085, gain: 0.045 },
    ],
    hitNoise: { filterType: 'highpass', startHz: 3900, endHz: 2100, q: 1.8, durationSec: 0.065, gain: 0.075 },
    whiffOscs: [
      { type: 'sawtooth', startHz: 560, endHz: 1240, durationSec: 0.085, gain: 0.05 },
      { type: 'sine', startHz: 1120, endHz: 1860, durationSec: 0.07, gain: 0.025 },
    ],
    whiffNoise: { filterType: 'bandpass', startHz: 2200, endHz: 4800, q: 1.9, durationSec: 0.07, gain: 0.055 },
    reverbSend: 0.16,
    nominalPeak: 0.15,
    timbreTag: 'energy_lightsabre_beam',
  },
  flux_blade: {
    subType: 'flux_blade',
    family: 'energy',
    hitOscs: [
      { type: 'square', startHz: 890, endHz: 240, durationSec: 0.115, gain: 0.095 },
      { type: 'sine', startHz: 1780, endHz: 710, durationSec: 0.12, gain: 0.05, delaySec: 0.012 },
    ],
    hitNoise: { filterType: 'bandpass', startHz: 3400, endHz: 1300, q: 1.6, durationSec: 0.08, gain: 0.07 },
    whiffOscs: [{ type: 'square', startHz: 420, endHz: 960, durationSec: 0.09, gain: 0.045 }],
    reverbSend: 0.20,
    nominalPeak: 0.16,
    timbreTag: 'energy_flux_pulse',
  },
  chakra_weapon: {
    subType: 'chakra_weapon',
    family: 'energy',
    hitOscs: [
      { type: 'sine', startHz: 1280, endHz: 480, durationSec: 0.085, gain: 0.09 },
      { type: 'triangle', startHz: 1920, endHz: 960, durationSec: 0.095, gain: 0.045, delaySec: 0.014 },
    ],
    hitNoise: { filterType: 'highpass', startHz: 4100, endHz: 2200, q: 1.9, durationSec: 0.075, gain: 0.07 },
    whiffOscs: [{ type: 'sine', startHz: 780, endHz: 1560, durationSec: 0.075, gain: 0.04 }],
    whiffNoise: { filterType: 'bandpass', startHz: 2600, endHz: 5400, q: 2.0, durationSec: 0.075, gain: 0.065 },
    reverbSend: 0.18,
    nominalPeak: 0.15,
    timbreTag: 'energy_chakra_spin',
  },
};

export function getWeaponVoiceProfile(subType?: WeaponSubType): WeaponVoiceProfile {
  return WEAPON_VOICE_PROFILES[subType ?? 'katana'] ?? WEAPON_VOICE_PROFILES.katana;
}
