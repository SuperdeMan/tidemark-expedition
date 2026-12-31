import type { ElementType, WeaponRules } from '../types';

export type EncounterLifecycleState =
  | 'ready'
  | 'preview'
  | 'running'
  | 'resolved'
  | 'failed'
  | 'resetting';

export type SoloEncounterKind =
  | 'goblin_feed'
  | 'charm_mirrors'
  | 'decoy_spears'
  | 'void_rail_colors'
  | 'inner_world_pillars'
  | 'bakal_rhythm'
  | 'tog_orbs'
  | 'zombie_carry'
  | 'egene_wall_charge'
  | 'mateka_volcano';

export interface EncounterPointDef {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface SoloEncounterDef {
  readonly id: string;
  readonly dungeonId: string;
  readonly coord: string;
  readonly kind: SoloEncounterKind;
  readonly title: string;
  readonly windowTicks: number;
  readonly secondaryWindowTicks?: number;
  readonly resetCooldownTicks: number;
  readonly rewardKind: 'ov_bonus' | 'anton_leg_bonus' | 'boss_phase';
  readonly points: readonly EncounterPointDef[];
  readonly requiredCount?: number;
  readonly actionTicksPerStep?: number;
  readonly placeTicks?: number;
  readonly spearDelayTicks?: number;
  readonly chargeTicks?: number;
  readonly slideTicks?: number;
  readonly previewTicks?: number;
  readonly tileDwellTicks?: number;
  readonly rhythmBeats?: number;
  readonly beatWindowTicks?: number;
  readonly selectTicks?: number;
  readonly guideTicks?: number;
  readonly carryActionTicks?: number;
  readonly lockTicks?: number;
  readonly groggyTicks?: number;
  readonly whiteFlashTicks?: number;
  readonly kneelTicks?: number;
  readonly phase2HpRatio?: number;
}

export type RegionalEnvKind =
  | 'totem_delay'
  | 'poison_fog_flint'
  | 'candelabra_veil'
  | 'deck_tilt_quake'
  | 'shadow_seal_pillar'
  | 'frost_chill_campfire'
  | 'blood_cocoon'
  | 'at5t_mech'
  | 'sniper_crates'
  | 'puppet_strings'
  | 'shield_generator';

export interface RegionalEnvDef {
  readonly dungeonId: string;
  readonly coord: string;
  readonly kind: RegionalEnvKind;
  readonly title: string;
  readonly x: number;
  readonly y: number;
  readonly hp?: number;
  readonly delayPct?: number;
  readonly radiusPx?: number;
  readonly flintX?: number;
  readonly flintY?: number;
  readonly periodTicks?: number;
  readonly telegraphTicks?: number;
  readonly defShredPct?: number;
  readonly campfireRadiusPx?: number;
  readonly chillPerTick?: number;
  readonly warmPerTick?: number;
  readonly recoveryImmunityTicks?: number;
  readonly hatchTicks?: number;
  readonly mechHp?: number;
  readonly maxHeat?: number;
  readonly crateX?: number;
  readonly crateY?: number;
  readonly crateHp?: number;
  readonly lockTicks?: number;
}

export type TileColor = 'red' | 'blue' | 'yellow' | 'purple';
export type RhythmDirection = 'left' | 'right' | 'up' | 'down';

export interface EncounterRewardClaim {
  readonly encounterId: string;
  readonly rewardKind: SoloEncounterDef['rewardKind'];
  readonly atkBonusPct: number;
  readonly antonBossPoiseShredPct: number;
  readonly clearMaterialBonus: boolean;
}

export interface EncounterHashWords {
  readonly state: EncounterLifecycleState;
  readonly attempt: number;
  readonly stage: number;
  readonly remainingTicks: number;
  readonly progress: number;
  readonly solved: boolean;
  readonly rewarded: boolean;
}

/**
 * C3 §4.3 Strict Solo-Adapted Budget Law:
 * Integer check `20 * spentTicks < 11 * windowTicks` (< 55% strictly).
 * Example: 263 / 480 -> 5260 < 5280 (PASS); 264 / 480 -> 5280 < 5280 (FAIL).
 */
export function isWithinSoloBudget(spentTicks: number, windowTicks: number): boolean {
  if (windowTicks <= 0 || spentTicks < 0) return false;
  return 20 * spentTicks < 11 * windowTicks;
}

export function strictSoloBudgetMaxTicks(windowTicks: number): number {
  return Math.floor((11 * windowTicks - 1) / 20);
}

/** Pure deterministic encounter seed derivation isolated from combat & loot streams. */
export function deriveEncounterSeed(runSeed: number, dungeonId: string, coord: string, stage = 0): number {
  let h = (runSeed ^ 2166136261) >>> 0;
  const key = `${dungeonId}:${coord}:${stage}`;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  }
  return h === 0 ? 1 : h;
}

export function supportsV28Encounters(rules: WeaponRules, isArenaOrTowerOrTrial: boolean): boolean {
  return rules >= 28 && !isArenaOrTowerOrTrial;
}

export const ELEMENT_ORB_GLYPHS: Readonly<Record<ElementType, { label: string; shape: string; dir: string }>> =
  Object.freeze({
    fire: { label: '火球', shape: '▲', dir: '西北' },
    ice: { label: '冰球', shape: '◆', dir: '东北' },
    light: { label: '光球', shape: '★', dir: '西南' },
    dark: { label: '暗球', shape: '●', dir: '东南' },
  });
