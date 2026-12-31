export type InputArbitrationOwner =
  | 'system_lock'
  | 'reset_handwheel'
  | 'exclusive_encounter'
  | 'tactical_or_swap'
  | 'normal_combat';

export interface InputArbitrationRequest {
  readonly pausedOrSavingOrDead: boolean;
  readonly resetEdge: boolean;
  readonly hasResettableEncounter: boolean;
  readonly encounterClaimsInteract: boolean;
  readonly interactPressed: boolean;
  readonly encounterClaimsDirectionQte: boolean;
  readonly directionEdge: boolean;
  readonly tacticalWheelOpenOrEdge: boolean;
  readonly weaponSwapEdge: boolean;
}

export interface InputArbitrationDecision {
  readonly owner: InputArbitrationOwner;
  readonly triggerReset: boolean;
  readonly allowSaviorReleaseOnResetEdge: boolean;
  readonly consumeInteract: boolean;
  readonly consumeDirectionsForQte: boolean;
  readonly allowCombatActions: boolean;
}

/**
 * C3 §4.2 Strict Input Priority Arbitration:
 * `pause/save/death -> reset handwheel -> exclusive encounter interact/QTE -> tactical wheel/weapon swap -> normal combat`.
 * - Reset handwheel edge NEVER double-triggers Savior Weapon Liberation on the same frame!
 * - Only captures interact/direction when player is inside an active prompt or explicit QTE phase.
 */
export function arbitrateCombatInput(req: InputArbitrationRequest): InputArbitrationDecision {
  if (req.pausedOrSavingOrDead) {
    return {
      owner: 'system_lock',
      triggerReset: false,
      allowSaviorReleaseOnResetEdge: false,
      consumeInteract: false,
      consumeDirectionsForQte: false,
      allowCombatActions: false,
    };
  }

  if (req.resetEdge) {
    if (req.hasResettableEncounter) {
      return {
        owner: 'reset_handwheel',
        triggerReset: true,
        allowSaviorReleaseOnResetEdge: false,
        consumeInteract: false,
        consumeDirectionsForQte: false,
        allowCombatActions: false,
      };
    }
    return {
      owner: 'normal_combat',
      triggerReset: false,
      allowSaviorReleaseOnResetEdge: true,
      consumeInteract: false,
      consumeDirectionsForQte: false,
      allowCombatActions: true,
    };
  }

  if ((req.encounterClaimsInteract && req.interactPressed) || (req.encounterClaimsDirectionQte && req.directionEdge)) {
    return {
      owner: 'exclusive_encounter',
      triggerReset: false,
      allowSaviorReleaseOnResetEdge: false,
      consumeInteract: req.encounterClaimsInteract && req.interactPressed,
      consumeDirectionsForQte: req.encounterClaimsDirectionQte && req.directionEdge,
      allowCombatActions: false,
    };
  }

  if (req.tacticalWheelOpenOrEdge || req.weaponSwapEdge) {
    return {
      owner: 'tactical_or_swap',
      triggerReset: false,
      allowSaviorReleaseOnResetEdge: false,
      consumeInteract: false,
      consumeDirectionsForQte: false,
      allowCombatActions: false,
    };
  }

  return {
    owner: 'normal_combat',
    triggerReset: false,
    allowSaviorReleaseOnResetEdge: false,
    consumeInteract: false,
    consumeDirectionsForQte: false,
    allowCombatActions: true,
  };
}
