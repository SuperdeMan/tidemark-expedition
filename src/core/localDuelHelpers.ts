import type { ProtectionConfig } from './combatParity';

export const DUEL_MOVE_SPEED_X_DEFAULT = 5.4;
export const DUEL_MOVE_SPEED_Y_DEFAULT = 3.2;

export interface DuelProtectionEvalInput {
  readonly wasAirborne: boolean;
  readonly launches: boolean;
  readonly damage: number;
  readonly maxHp: number;
  readonly airComboDamage: number;
  readonly standingComboDamage: number;
  readonly airHitsAfterCap: number;
  readonly config: ProtectionConfig;
}

export interface DuelProtectionEvalOutput {
  readonly airComboDamage: number;
  readonly standingComboDamage: number;
  readonly airHitsAfterCap: number;
  readonly triggeredFloatingGravity: boolean;
  readonly triggeredStandingKnockdown: boolean;
}

/**
 * Shared exact-integer threshold comparison for Local 2P Duel protection:
 * - Floating protection triggers at >= 18% maxHp (`airComboDamage >= Math.round(maxHp * 0.18)`), incrementing gravity by +0.35/hit (capped at 3.5x).
 * - Standing protection triggers at >= 22% maxHp (`standingComboDamage >= Math.round(maxHp * 0.22)`), forcing knockdown!
 * Tested for below-1, exact-equal, and above-1 parity!
 */
export function evaluateDuelProtection(input: DuelProtectionEvalInput): DuelProtectionEvalOutput {
  const airThreshold = Math.round(input.maxHp * input.config.airThresholdRatio);
  const standThreshold = Math.round(input.maxHp * input.config.groundThresholdRatio);

  if (input.wasAirborne) {
    const nextAir = input.airComboDamage + input.damage;
    const hitCap = input.config.enabled && nextAir >= airThreshold;
    return {
      airComboDamage: nextAir,
      standingComboDamage: input.standingComboDamage,
      airHitsAfterCap: hitCap ? input.airHitsAfterCap + 1 : input.airHitsAfterCap,
      triggeredFloatingGravity: hitCap,
      triggeredStandingKnockdown: false,
    };
  }

  if (input.launches) {
    const nextAir = input.airComboDamage + input.damage;
    const hitCap = input.config.enabled && nextAir >= airThreshold;
    return {
      airComboDamage: nextAir,
      standingComboDamage: input.standingComboDamage,
      airHitsAfterCap: hitCap ? input.airHitsAfterCap + 1 : input.airHitsAfterCap,
      triggeredFloatingGravity: hitCap,
      triggeredStandingKnockdown: false,
    };
  }

  const nextStand = input.standingComboDamage + input.damage;
  const hitStandCap = input.config.enabled && nextStand >= standThreshold;
  return {
    airComboDamage: input.airComboDamage,
    standingComboDamage: nextStand,
    airHitsAfterCap: input.airHitsAfterCap,
    triggeredFloatingGravity: false,
    triggeredStandingKnockdown: hitStandCap,
  };
}
