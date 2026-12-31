import type { ElementType, WeaponRules } from './types';
import type { PlayerCampaignProfile } from './progression';

export type CrystalContractMode = 'off' | ElementType | 'colorless';

export const COLORLESS_CONTRACT_BONUS = {
  physAtk: 45,
  magAtk: 45,
  indepAtk: 65,
} as const;

export interface CrystalContractProjection {
  readonly mode: CrystalContractMode;
  readonly element: ElementType | null;
  readonly bonusPhysAtk: number;
  readonly bonusMagAtk: number;
  readonly bonusIndepAtk: number;
  readonly cubeCostKind: 'coloredCubes' | 'colorlessCubes' | null;
  readonly cubeCostAmount: number;
  readonly label: string;
}

export interface FrozenCrystalContract {
  readonly mode: CrystalContractMode;
  readonly active: boolean;
  readonly element: ElementType | null;
  readonly bonusPhysAtk: number;
  readonly bonusMagAtk: number;
  readonly bonusIndepAtk: number;
  readonly chargedRaidId?: string | null;
  readonly disabledReason?: string;
}

const MODE_LABELS: Readonly<Record<CrystalContractMode, string>> = Object.freeze({
  off: '关闭契约',
  fire: '红晶契约（火属性）',
  ice: '蓝晶契约（冰属性）',
  light: '白晶契约（光属性）',
  dark: '黑晶契约（暗属性）',
  colorless: '无色契约（物攻+45 / 魔攻+45 / 独立+65）',
});

/**
 * C4-34: Resolve explicit 6-state contract choice.
 * - Legacy `crystalElement === null` ALWAYS maps to `'off'` (NEVER misread as `'colorless'`!).
 * - Legacy 4-element saves read their exact element cleanly.
 */
export function resolveCrystalContractMode(
  profile: Pick<PlayerCampaignProfile, 'crystalElement' | 'crystalContractMode'>,
): CrystalContractMode {
  const explicit = profile.crystalContractMode;
  if (
    explicit === 'off' ||
    explicit === 'fire' ||
    explicit === 'ice' ||
    explicit === 'light' ||
    explicit === 'dark' ||
    explicit === 'colorless'
  ) {
    return explicit;
  }
  if (profile.crystalElement) return profile.crystalElement;
  return 'off';
}

export function projectCrystalContract(mode: CrystalContractMode): CrystalContractProjection {
  if (mode === 'off') {
    return {
      mode: 'off',
      element: null,
      bonusPhysAtk: 0,
      bonusMagAtk: 0,
      bonusIndepAtk: 0,
      cubeCostKind: null,
      cubeCostAmount: 0,
      label: MODE_LABELS.off,
    };
  }
  if (mode === 'colorless') {
    return {
      mode: 'colorless',
      element: null,
      bonusPhysAtk: COLORLESS_CONTRACT_BONUS.physAtk,
      bonusMagAtk: COLORLESS_CONTRACT_BONUS.magAtk,
      bonusIndepAtk: COLORLESS_CONTRACT_BONUS.indepAtk,
      cubeCostKind: 'colorlessCubes',
      cubeCostAmount: 1,
      label: MODE_LABELS.colorless,
    };
  }
  return {
    mode,
    element: mode,
    bonusPhysAtk: 0,
    bonusMagAtk: 0,
    bonusIndepAtk: 0,
    cubeCostKind: 'coloredCubes',
    cubeCostAmount: 1,
    label: MODE_LABELS[mode],
  };
}

/**
 * C4-34: Freeze & optionally bill Crystal Contract on departure.
 * - Refused in arena / practice / replay / duel.
 * - Insufficient cubes disables ONLY this run without overwriting user's saved preference!
 * - Raid charges ONCE per `raidId` (switching zones or retrying within the same raid never double-charges!).
 * - Does NOT mutate cubes unless caller commits candidate!
 */
export function freezeCrystalContractForDeparture(params: {
  candidate: PlayerCampaignProfile;
  rules: WeaponRules;
  isDisallowedMode: boolean; // arena / practice / replay / duel
  chargeCubes?: boolean;
  raidId?: string | null;
  alreadyChargedRaidId?: string | null;
  isDojoPreview?: boolean;
}): FrozenCrystalContract {
  const mode = resolveCrystalContractMode(params.candidate);
  if (params.isDisallowedMode || mode === 'off') {
    return { mode: 'off', active: false, element: null, bonusPhysAtk: 0, bonusMagAtk: 0, bonusIndepAtk: 0 };
  }
  if (params.rules < 29 && mode === 'colorless') {
    return {
      mode: 'off',
      active: false,
      element: null,
      bonusPhysAtk: 0,
      bonusMagAtk: 0,
      bonusIndepAtk: 0,
      disabledReason: '旧规则版本不支持无色契约。',
    };
  }

  const proj = projectCrystalContract(mode);

  // Dojo preview shows exact projection without touching character materials or preference!
  if (params.isDojoPreview) {
    return {
      mode,
      active: true,
      element: proj.element,
      bonusPhysAtk: proj.bonusPhysAtk,
      bonusMagAtk: proj.bonusMagAtk,
      bonusIndepAtk: proj.bonusIndepAtk,
    };
  }

  const shouldCharge =
    Boolean(params.chargeCubes) &&
    proj.cubeCostKind !== null &&
    !(params.raidId && params.alreadyChargedRaidId === params.raidId);

  if (shouldCharge && proj.cubeCostKind) {
    const have = params.candidate.materials[proj.cubeCostKind] ?? 0;
    if (have < proj.cubeCostAmount) {
      return {
        mode,
        active: false,
        element: null,
        bonusPhysAtk: 0,
        bonusMagAtk: 0,
        bonusIndepAtk: 0,
        disabledReason: `${proj.cubeCostKind === 'colorlessCubes' ? '无色晶屑' : '有色小晶块'}不足，本局已自动停用契约（偏好已保留）。`,
      };
    }
    params.candidate.materials[proj.cubeCostKind] = have - proj.cubeCostAmount;
  }

  return {
    mode,
    active: true,
    element: proj.element,
    bonusPhysAtk: proj.bonusPhysAtk,
    bonusMagAtk: proj.bonusMagAtk,
    bonusIndepAtk: proj.bonusIndepAtk,
    chargedRaidId: params.raidId ?? null,
  };
}

/**
 * Deduplicate attack elements while strictly honoring explicit neutral choices (F04/F05)!
 * Explicit neutral attack NEVER inherits crystal contract element!
 */
export function resolveAttackElementsWithContract(
  baseElements: readonly ElementType[],
  frozenContract: FrozenCrystalContract | null | undefined,
  explicitNeutral = false,
): ElementType[] {
  if (explicitNeutral) return [];
  const out = new Set<ElementType>(baseElements);
  if (frozenContract?.active && frozenContract.element) {
    out.add(frozenContract.element);
  }
  return [...out];
}
