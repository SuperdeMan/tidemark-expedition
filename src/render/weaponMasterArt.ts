import type { ProfessionRuntimeState } from '@core/professionActions';
import type { SwordForm } from '@core/weaponCombat';
import type { PoseState } from './lorienDuelist';
import type { LocomotionPhaseKind } from './locomotionAtlas';

// Angles for the unarmed B2 draws. A real attack keeps the original skill's angle.
const carry: Record<SwordForm, {run: number; flow: number}> = {
  lightsabre: {run: .24, flow: -.12},
  zanbato: {run: .08, flow: -.30},
  katana: {run: .24, flow: -.21},
  short_sword: {run: .24, flow: -.12},
  bludgeon: {run: .21, flow: -.325},
};

export function masterCarryAngle(form: SwordForm, phase: LocomotionPhaseKind | 'legacy'): number | undefined {
  if (phase === 'run') return carry[form].run;
  if (phase === 'walk') return -.32;
  if (phase === 'getup') return -.16;
  return undefined;
}

export type FlowState = Pick<ProfessionRuntimeState, 'wmFlowStanceUntil' | 'lastTriggeredAction' | 'lastTriggeredTick'>;

// Flow has no active skill object. Map the existing stance window and its hit ticks to
// the same numbered poses on both viewports. Never hold a pose over another cast or hit.
export function flowingPose(
  state: FlowState | undefined,
  player: Pick<PoseState, 'state' | 'activeSkill'>,
  tick: number,
  form: SwordForm,
): {pose: number; angle: number} | undefined {
  if (!state || player.activeSkill || (player.state !== 'idle' && player.state !== 'walk')) return;
  if (state.wmFlowStanceUntil > 0 && tick <= state.wmFlowStanceUntil) return {pose: 2, angle: carry[form].flow};
  const age = tick - state.lastTriggeredTick;
  if (age < 0 || age >= 9) return;
  switch (state.lastTriggeredAction) {
    case 'wm_flowing_thrust': return {pose: age < 3 ? 3 : 14, angle: -.05};
    case 'wm_flowing_rise': return {pose: 22, angle: -1.04};
    case 'wm_flowing_clash': return {pose: 33, angle: -1.16};
    case 'wm_flowing_frenzy': return {pose: 38, angle: -1.07};
  }
}
