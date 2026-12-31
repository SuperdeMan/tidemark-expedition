import type { Graphics } from 'pixi.js';
import type { ActionState, Facing } from '@core/types';
import { clamp } from '@core/physics';
import {getAirZArchetype} from '@core/basicActions';
import type { ArtJob } from './worldLooks';
import {
  getActionExtEntry,
  type ActionExtActionKey,
  type ActionExtJobEntry,
} from './v34SheetLoader';

export type BasicPoseCueKind =
  | 'none'
  | 'backstep_dust'
  | 'backstep_cut'
  | 'air_z_dive'
  | 'air_z_impact'
  | 'air_z_eagle_dive'
  | 'air_z_gun_fan'
  | 'slide_friction'
  | 'dash_slash'
  | 'guard_shield'
  | 'parry_flash'
  | 'charge_aura'
  | 'channel_loop'
  | 'rekka_turn'
  | 'downed_bounce';

export interface ProtectionVisualSnapshot {
  readonly airbornePct: number;
  readonly standingPct: number;
  readonly downedPct: number;
  readonly airborneTriggered?: boolean;
  readonly standingTriggered?: boolean;
  readonly downedTriggered?: boolean;
  readonly quickReboundCdTicks?: number;
  readonly quickReboundMaxCdTicks?: number;
  readonly quickReboundInvulnRemainingTicks?: number;
  readonly quickReboundInvulnMaxTicks?: number;
}

export interface BasicPoseFallbackInput {
  readonly job: ArtJob;
  readonly state: ActionState | 'guard';
  readonly facing: Facing;
  readonly z: number;
  readonly vz: number;
  readonly tick: number;
  readonly actionId?: string | null;
  readonly rawTick?: number;
  readonly totalTicks?: number;
  readonly hasHit?: boolean;
  readonly basicComboStep?: number;
  readonly startZ?: number;
  readonly isBackstep?: boolean;
  readonly isGunnerSlide?: boolean;
  readonly airVolleyActive?: boolean;
  readonly monkStance?: 'none' | 'ducking' | 'swaying';
  readonly guardActive?: boolean;
  readonly guardTicks?: number;
  readonly parryActive?: boolean;
  readonly parryAgeTicks?: number;
  readonly chargeRatio?: number;
  readonly chargeTier?: number;
  readonly channelState?: { readonly active: boolean; readonly phase?: string; readonly stage?: string } | null;
  readonly rekkaStage?: number;
  readonly rekkaTurned?: boolean;
  readonly rekkaTurnAgeTicks?: number;
  readonly rekkaStageTick?: number;
  readonly downedBounceAgeTicks?: number;
  readonly simplifiedEffects?: boolean;
  readonly highContrast?: boolean;
}

export interface ResolvedBasicPose {
  readonly matched: boolean;
  readonly actionKey: ActionExtActionKey | null;
  readonly extFrameIndex: number;
  readonly useActionExtSheet: boolean;
  readonly fallbackLegacyClip: number;
  readonly fallbackLocomotionFrame: number;
  /** Local right-facing body rotation in radians (caller mirrors by facing ONCE). */
  readonly bodyRotationRad: number;
  /** Local Y offset in logical pixels (positive = lower crouch, negative = OTG micro-bounce). */
  readonly bodyOffsetY: number;
  readonly bodyScaleX: number;
  readonly bodyScaleY: number;
  readonly weaponVisible: boolean;
  /** Local right-facing weapon angle in radians (caller mirrors via parent body scale). */
  readonly weaponAngleRad: number;
  readonly gripLocal?: readonly [number, number];
  readonly offHandLocal?: readonly [number, number];
  readonly proceduralCue: BasicPoseCueKind;
  readonly cueProgress: number;
  readonly impactRadiusScale: number;
  readonly visualHeightPx: number;
}

const GUNNER_JOBS = new Set<string>(['ranger', 'launcher', 'mechanic', 'spitfire']);

const UNMATCHED_POSE: ResolvedBasicPose = Object.freeze({
  matched: false,
  actionKey: null,
  extFrameIndex: -1,
  useActionExtSheet: false,
  fallbackLegacyClip: 0,
  fallbackLocomotionFrame: -1,
  bodyRotationRad: 0,
  bodyOffsetY: 0,
  bodyScaleX: 1,
  bodyScaleY: 1,
  weaponVisible: true,
  weaponAngleRad: -0.45,
  proceduralCue: 'none',
  cueProgress: 0,
  impactRadiusScale: 1,
  visualHeightPx: 96,
});

export function isGunnerSlideJob(job: ArtJob | string): boolean {
  return GUNNER_JOBS.has(job);
}

/** A tucked far arm carries its prop behind the head, including in local duels. */
export function carriesBehindBody(job: ArtJob, frame: number): boolean {
  return (GUNNER_JOBS.has(job) && [0, 1, 10, 11].includes(frame)) ||
    (job === 'kunoichi' && [4,10,12,13].includes(frame)) ||
    (frame === 0 && ['soul_bender','elven_knight','vagabond','crusader','summoner'].includes(job)) ||
    (frame === 2 && ['weapon_master','asura','soul_bender'].includes(job)) ||
    (frame === 6 && ['weapon_master','asura','elementalist'].includes(job)) ||
    (frame === 4 && ['crusader','dark_knight','vanguard','exorcist','avenger','elven_knight',
      'weapon_master','berserker','asura','soul_bender','sword_master','vagabond'].includes(job)) ||
    (frame === 1 && ['demon_slayer','witch','battle_mage','elven_knight'].includes(job)) ||
    (frame === 10 && ['weapon_master','berserker','asura','soul_bender','crusader','exorcist',
      'avenger','witch','elementalist','vagabond','dark_knight','vanguard','elven_knight'].includes(job));
}

export function computeAirZImpactScale(startZ = 90): number {
  return clamp(startZ / 110, 0.85, 1.35);
}

function resolveWithSocket(
  base: Omit<ResolvedBasicPose, 'useActionExtSheet' | 'gripLocal' | 'offHandLocal' | 'weaponAngleRad' | 'weaponVisible'> & {
    readonly fallbackWeaponAngleRad: number;
    readonly fallbackWeaponVisible: boolean;
  },
  entry: ActionExtJobEntry | null | undefined,
  hasActionExtSheet: boolean,
  simplifiedEffects: boolean,
): ResolvedBasicPose {
  const socket = entry?.frames[base.extFrameIndex];
  const useSheet = Boolean(hasActionExtSheet && !simplifiedEffects && socket && base.extFrameIndex >= 0);
  // Frame 15 (downed_otg_bounce) MUST ALWAYS hide the weapon in both sheet and fallback modes.
  const forceHideWeapon = base.extFrameIndex === 15;
  return {
    matched: base.matched,
    actionKey: base.actionKey,
    extFrameIndex: base.extFrameIndex,
    useActionExtSheet: useSheet,
    fallbackLegacyClip: base.fallbackLegacyClip,
    fallbackLocomotionFrame: base.fallbackLocomotionFrame,
    bodyRotationRad: useSheet ? 0 : base.bodyRotationRad,
    bodyOffsetY: useSheet ? 0 : base.bodyOffsetY,
    bodyScaleX: useSheet ? 1 : base.bodyScaleX,
    bodyScaleY: useSheet ? 1 : base.bodyScaleY,
    weaponVisible: forceHideWeapon ? false : useSheet ? socket!.weaponVisible : base.fallbackWeaponVisible,
    weaponAngleRad: useSheet ? socket!.weaponAngle : base.fallbackWeaponAngleRad,
    gripLocal: useSheet ? socket!.grip : undefined,
    offHandLocal: useSheet ? socket!.offHand : undefined,
    proceduralCue: base.proceduralCue,
    cueProgress: base.cueProgress,
    impactRadiusScale: base.impactRadiusScale,
    visualHeightPx: base.visualHeightPx,
  };
}

/**
 * Pure V34 extended basic-action pose & procedural fallback resolver.
 * Maps all 16 `action-ext` slots (0..15) and produces clean procedural transforms
 * when the optional sheet is undelivered, failed, or disabled by `simplifiedEffects`.
 */
export function resolveBasicActionPose(
  input: BasicPoseFallbackInput,
  options: {
    readonly actionExtEntry?: ActionExtJobEntry | null;
    readonly hasActionExtSheet?: boolean;
  } = {},
): ResolvedBasicPose {
  const simplified = Boolean(input.simplifiedEffects);
  const hasSheet = Boolean(options.hasActionExtSheet) && !simplified;
  const entry = options.actionExtEntry ?? (hasSheet ? getActionExtEntry(input.job) : null);
  const actionId = input.actionId ?? '';
  const rawTick = Math.max(0, input.rawTick ?? 0);
  const totalTicks = Math.max(1, input.totalTicks ?? 18);
  const progress = clamp(rawTick / totalTicks, 0, 1);

  // 1. Downed OTG micro-bounce (slot 15) — never stands target up, strictly hides weapon!
  if (
    input.state === 'downed' &&
    input.downedBounceAgeTicks !== undefined &&
    input.downedBounceAgeTicks >= 0 &&
    input.downedBounceAgeTicks <= 7
  ) {
    const bounceP = clamp(input.downedBounceAgeTicks / 7, 0, 1);
    const lift = Math.sin(bounceP * Math.PI) * 6;
    return resolveWithSocket(
      {
        matched: true,
        actionKey: 'downed_otg_bounce',
        extFrameIndex: 15,
        fallbackLegacyClip: 7,
        fallbackLocomotionFrame: 16,
        bodyRotationRad: -0.05 * Math.sin(bounceP * Math.PI),
        bodyOffsetY: -lift,
        bodyScaleX: 1.03,
        bodyScaleY: 0.94,
        fallbackWeaponVisible: false,
        fallbackWeaponAngleRad: 0,
        proceduralCue: 'downed_bounce',
        cueProgress: bounceP,
        impactRadiusScale: 1,
        visualHeightPx: 22,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  // 2. Guard / Precision Parry (slots 10..11)
  if (input.state === 'guard' || input.guardActive || input.parryActive) {
    const isParryFlash =
      Boolean(input.parryActive) ||
      (input.parryAgeTicks !== undefined && input.parryAgeTicks >= 0 && input.parryAgeTicks <= 8);
    if (isParryFlash) {
      const pAge = clamp((input.parryAgeTicks ?? 0) / 8, 0, 1);
      return resolveWithSocket(
        {
          matched: true,
          actionKey: 'parry_deflect',
          extFrameIndex: 11,
          fallbackLegacyClip: 4,
          fallbackLocomotionFrame: -1,
          bodyRotationRad: -0.08 * (1 - pAge),
          bodyOffsetY: 2,
          bodyScaleX: 1,
          bodyScaleY: 1,
          fallbackWeaponVisible: true,
          fallbackWeaponAngleRad: -0.75,
          proceduralCue: 'parry_flash',
          cueProgress: pAge,
          impactRadiusScale: 1,
          visualHeightPx: 94,
        },
        entry,
        hasSheet,
        simplified,
      );
    }
    return resolveWithSocket(
      {
        matched: true,
        actionKey: 'guard_hold',
        extFrameIndex: 10,
        fallbackLegacyClip: 2,
        fallbackLocomotionFrame: -1,
        bodyRotationRad: -0.06,
        bodyOffsetY: 5,
        bodyScaleX: 1,
        bodyScaleY: 0.96,
        fallbackWeaponVisible: true,
        fallbackWeaponAngleRad: -1.26,
        proceduralCue: 'guard_shield',
        cueProgress: clamp(((input.guardTicks ?? 0) % 24) / 24, 0, 1),
        impactRadiusScale: 1,
        visualHeightPx: 90,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  if (input.job === 'monk' && input.state === 'dash' && input.monkStance && input.monkStance !== 'none') {
    // The stance is evasive. Keep the fists tucked until a real follow-up starts.
    const duck = input.monkStance === 'ducking';
    return resolveWithSocket({
      matched: true, actionKey: duck ? 'dash_atk_startup' : 'backstep_takeoff',
      extFrameIndex: duck ? 6 : 0, fallbackLegacyClip: 2, fallbackLocomotionFrame: -1,
      bodyRotationRad: duck ? .15 : -.18, bodyOffsetY: 0, bodyScaleX: 1, bodyScaleY: .72,
      fallbackWeaponVisible: false, fallbackWeaponAngleRad: 0, proceduralCue: 'none',
      cueProgress: 0, impactRadiusScale: 1, visualHeightPx: 62,
    }, entry, hasSheet, simplified);
  }

  // 3. Backstep Cut (`backstep_attack_*`, slots 2..3)
  if (actionId.startsWith('backstep_attack_')) {
    const isWindup = rawTick < 4;
    return resolveWithSocket(
      {
        matched: true,
        actionKey: isWindup ? 'backstep_cut_windup' : 'backstep_cut_strike',
        extFrameIndex: isWindup ? 2 : 3,
        fallbackLegacyClip: isWindup ? 2 : 3,
        fallbackLocomotionFrame: -1,
        bodyRotationRad: isWindup ? -0.14 : 0.16,
        bodyOffsetY: isWindup ? 2 : 6,
        bodyScaleX: 1,
        bodyScaleY: 0.96,
        fallbackWeaponVisible: true,
        fallbackWeaponAngleRad: isWindup ? -1.74 : 0.4,
        proceduralCue: isWindup ? 'backstep_dust' : 'backstep_cut',
        cueProgress: progress,
        impactRadiusScale: 1,
        visualHeightPx: 88,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  // 4. Backstep (`backstep`, slots 0..1)
  if (input.isBackstep || actionId === 'backstep') {
    // A normal jump has no active skill clock. Its rawTick stays at zero through the apex.
    const isTakeoff = input.vz > 120 || (input.z <= 0 && input.vz >= 0);
    return resolveWithSocket(
      {
        matched: true,
        actionKey: isTakeoff ? 'backstep_takeoff' : 'backstep_air',
        extFrameIndex: isTakeoff ? 0 : 1,
        fallbackLegacyClip: isTakeoff ? 6 : 5,
        fallbackLocomotionFrame: isTakeoff ? 12 : 14,
        bodyRotationRad: -0.18,
        bodyOffsetY: isTakeoff ? 4 : 0,
        bodyScaleX: 1,
        bodyScaleY: 0.96,
        fallbackWeaponVisible: true,
        fallbackWeaponAngleRad: isTakeoff ? -0.65 : -0.86,
        proceduralCue: 'backstep_dust',
        cueProgress: progress,
        impactRadiusScale: 1,
        visualHeightPx: 90,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  // 5. Air Z (`air_z_*`, slots 4..5)
  if (actionId.startsWith('air_z_')) {
    const family=getAirZArchetype(input.job);
    const isGunner=family==='air_gun_fan';
    const isFighter=family==='eagle_stomp';
    const isMage=family==='mage_burst';
    const isImpact = isGunner
      ? (input.airVolleyActive ?? Boolean(input.hasHit))
      : input.z <= 2 || (isFighter && input.hasHit) || rawTick >= Math.max(4, totalTicks * 0.52);
    const impactScale = computeAirZImpactScale(input.startZ ?? Math.max(60, input.z));
    const cue: BasicPoseCueKind = isGunner
      ? 'air_z_gun_fan'
      : isFighter
        ? isImpact
          ? 'air_z_eagle_dive'
          : 'air_z_dive'
        : isImpact
          ? 'air_z_impact'
          : 'air_z_dive';
    return resolveWithSocket(
      {
        matched: true,
        actionKey: isImpact ? 'air_z_impact' : 'air_z_startup',
        extFrameIndex: isImpact ? 5 : 4,
        fallbackLegacyClip: isImpact ? 8 : 6,
        fallbackLocomotionFrame: isImpact ? -1 : 15,
        bodyRotationRad: isImpact ? (isMage ? 0.08 : 0.22) : isGunner ? -0.12 : 0.14,
        bodyOffsetY: isImpact ? 14 : -2,
        bodyScaleX: 1,
        bodyScaleY: isImpact ? 0.88 : 1,
        fallbackWeaponVisible: true,
        fallbackWeaponAngleRad: isGunner ? 0.42 : 1.54,
        proceduralCue: cue,
        cueProgress: progress,
        impactRadiusScale: impactScale,
        visualHeightPx: isImpact ? 76 : 92,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  // 6. Dash Attack & Gunner Low Slide (`dash_attack_*`, slots 6..9)
  if (actionId.startsWith('dash_attack_') || input.isGunnerSlide) {
    const isSlide = Boolean(input.isGunnerSlide) || isGunnerSlideJob(input.job);
    let extIdx: 6 | 7 | 8 | 9 = 7;
    let actionKey: ActionExtActionKey = 'dash_atk_active';
    if (rawTick < 3) {
      extIdx = 6;
      actionKey = 'dash_atk_startup';
    } else if (rawTick <= 10) {
      extIdx = 7;
      actionKey = 'dash_atk_active';
    } else if (rawTick <= 15) {
      extIdx = 8;
      actionKey = 'dash_atk_follow';
    } else {
      extIdx = 9;
      actionKey = 'dash_atk_recover';
    }
    const lowSlideActive = isSlide && (extIdx === 7 || extIdx === 8);
    return resolveWithSocket(
      {
        matched: true,
        actionKey,
        extFrameIndex: extIdx,
        fallbackLegacyClip: lowSlideActive ? 7 : extIdx === 6 ? 2 : extIdx === 9 ? 4 : 3,
        fallbackLocomotionFrame: lowSlideActive ? 17 : -1,
        bodyRotationRad: lowSlideActive ? -0.24 : extIdx === 7 ? 0.2 : 0.08,
        bodyOffsetY: lowSlideActive ? 22 : extIdx === 6 ? 10 : 4,
        bodyScaleX: lowSlideActive ? 1.12 : 1,
        bodyScaleY: lowSlideActive ? 0.56 : 0.94,
        fallbackWeaponVisible: true,
        fallbackWeaponAngleRad: lowSlideActive ? -0.08 : extIdx === 6 ? -0.52 : extIdx === 8 ? 0.32 : -0.06,
        proceduralCue: isSlide ? 'slide_friction' : extIdx === 7 || extIdx === 8 ? 'dash_slash' : 'none',
        cueProgress: progress,
        impactRadiusScale: 1,
        visualHeightPx: lowSlideActive ? 46 : 86,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  // 7. Rekka turn slash (slot 14) — accepts either `rekkaTurnAgeTicks` or `CastVisualSnapshot.rekkaStageTick` directly
  const rekkaTurnAge = Math.max(0, input.rekkaTurnAgeTicks ?? input.rekkaStageTick ?? 0);
  if (input.rekkaTurned && rekkaTurnAge <= 6) {
    const turnP = clamp(rekkaTurnAge / 6, 0, 1);
    return resolveWithSocket(
      {
        matched: true,
        actionKey: 'rekka_turn_slash',
        extFrameIndex: 14,
        fallbackLegacyClip: 3,
        fallbackLocomotionFrame: -1,
        bodyRotationRad: 0.14 * (1 - turnP * 0.5),
        bodyOffsetY: 3,
        bodyScaleX: 1,
        bodyScaleY: 0.97,
        fallbackWeaponVisible: true,
        fallbackWeaponAngleRad: -0.32,
        proceduralCue: 'rekka_turn',
        cueProgress: turnP,
        impactRadiusScale: 1,
        visualHeightPx: 92,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  // 8. Charge hold (slot 12)
  if ((input.chargeRatio ?? 0) > 0) {
    const ratio = clamp(input.chargeRatio ?? 0, 0, 1);
    return resolveWithSocket(
      {
        matched: true,
        actionKey: 'charge_hold',
        extFrameIndex: 12,
        fallbackLegacyClip: 2,
        fallbackLocomotionFrame: -1,
        bodyRotationRad: -0.08 - ratio * 0.04,
        bodyOffsetY: 4,
        bodyScaleX: 1,
        bodyScaleY: 0.97,
        fallbackWeaponVisible: true,
        fallbackWeaponAngleRad: -1.51,
        proceduralCue: 'charge_aura',
        cueProgress: ratio,
        impactRadiusScale: 1,
        visualHeightPx: 92,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  // 9. Channel / move-cast loop (slot 13)
  if (input.channelState?.active) {
    return resolveWithSocket(
      {
        matched: true,
        actionKey: 'channel_move',
        extFrameIndex: 13,
        fallbackLegacyClip: 3,
        fallbackLocomotionFrame: -1,
        bodyRotationRad: 0.06,
        bodyOffsetY: 2,
        bodyScaleX: 1,
        bodyScaleY: 0.98,
        fallbackWeaponVisible: true,
        fallbackWeaponAngleRad: -0.24,
        proceduralCue: 'channel_loop',
        cueProgress: ((input.tick % 18) / 18),
        impactRadiusScale: 1,
        visualHeightPx: 94,
      },
      entry,
      hasSheet,
      simplified,
    );
  }

  return UNMATCHED_POSE;
}

/**
 * Pure Canvas2D transform adapter for `LocalDuelView` (WS-B ADR-3 scope:
 * backstep, dash, downed OTG micro-bounce, guard if enabled).
 * Keeps facing mirror single-pass so X and rotation are never double-flipped.
 */
export interface DuelCanvasPoseTransform {
  readonly useActionExtSheet: boolean;
  readonly extFrameIndex: number;
  readonly rotationRad: number;
  readonly offsetY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly weaponVisible: boolean;
  readonly weaponAngleRad: number;
  readonly gripLocal?: readonly [number, number];
}

export function computeDuelCanvasBasicPoseTransform(
  input: BasicPoseFallbackInput,
  options: {
    readonly actionExtEntry?: ActionExtJobEntry | null;
    readonly hasActionExtSheet?: boolean;
  } = {},
): DuelCanvasPoseTransform | null {
  const resolved = resolveBasicActionPose(input, options);
  if (!resolved.matched) return null;
  return {
    useActionExtSheet: resolved.useActionExtSheet,
    extFrameIndex: resolved.extFrameIndex,
    rotationRad: resolved.bodyRotationRad,
    offsetY: resolved.bodyOffsetY,
    scaleX: resolved.bodyScaleX,
    scaleY: resolved.bodyScaleY,
    weaponVisible: resolved.weaponVisible,
    weaponAngleRad: resolved.weaponAngleRad,
    gripLocal: resolved.gripLocal,
  };
}

/**
 * Stateless Pixi `Graphics` procedural fallback VFX for V34 basic actions.
 * Coordinates are right-facing actor-local (`x = 0, y = 0` at elevated feet; ground is `y = +z`).
 */
export function drawBasicPoseFallbackVfx(
  backGfx: Graphics,
  frontGfx: Graphics,
  pose: ResolvedBasicPose,
  input: Pick<BasicPoseFallbackInput, 'z' | 'tick' | 'chargeTier' | 'highContrast' | 'simplifiedEffects'> & {
    muzzle?: { x: number; y: number; angle: number };
  },
): void {
  if (!pose.matched || pose.proceduralCue === 'none') return;
  const p = clamp(pose.cueProgress, 0, 1);
  const fade = Math.max(0, 1 - p);
  const groundY = Math.max(0, input.z);
  const hc = Boolean(input.highContrast);
  const quiet = Boolean(input.simplifiedEffects);
  const strokeBoost = hc ? 1.45 : 1;

  switch (pose.proceduralCue) {
    case 'backstep_dust': {
      for (let i = 0; i < (quiet ? 2 : 4); i++) {
        const dx = 8 + i * 11 + p * 18;
        const dy = groundY - 2 - (i % 2) * 5 - p * 6;
        backGfx
          .circle(dx, dy, Math.max(2, (6 - i) * fade))
          .fill({ color: 0xdec8a4, alpha: 0.55 * fade });
      }
      break;
    }

    case 'backstep_cut': {
      const r = 96;
      const alpha = Math.max(0.18, 1 - p * 0.85);
      frontGfx
        .arc(14, -22, r, -0.35, 0.55)
        .stroke({ color: 0x70e4ff, width: 10 * strokeBoost, alpha: alpha * 0.58 })
        .arc(14, -22, r - 6, -0.28, 0.48)
        .stroke({ color: 0xfff8dc, width: 3 * strokeBoost, alpha });
      // Low OTG sweep cue near Z=0
      backGfx
        .moveTo(6, groundY - 4)
        .lineTo(108, groundY - 4)
        .stroke({ color: 0x8ef2ff, width: 2.2 * strokeBoost, alpha: alpha * 0.72 });
      break;
    }

    case 'air_z_dive': {
      const len = 54 + p * 32;
      for (const ox of quiet ? [0] : [-12, 0, 12]) {
        backGfx
          .moveTo(ox, -88 - len * 0.35)
          .lineTo(ox, -18)
          .stroke({ color: 0x80ecff, width: (ox === 0 ? 3.2 : 1.6) * strokeBoost, alpha: 0.72 });
      }
      if (!pose.useActionExtSheet) {
        frontGfx
          .arc(0, -14, 24, 0.25, Math.PI - 0.25)
          .stroke({ color: 0x70e4ff, width: 4 * strokeBoost, alpha: 0.55 })
          .arc(0, -10, 16, 0.35, Math.PI - 0.35)
          .stroke({ color: 0xffffff, width: 1.8 * strokeBoost, alpha: 0.8 });
      }
      break;
    }

    case 'air_z_impact': {
      const rx = 112 * pose.impactRadiusScale * (0.35 + p * 0.7);
      const ry = 34 * pose.impactRadiusScale * (0.35 + p * 0.7);
      backGfx
        .ellipse(8, groundY, rx, ry)
        .fill({ color: 0x62d8ff, alpha: 0.16 * fade })
        .stroke({ color: 0x8cf4ff, width: 4 * strokeBoost, alpha: fade });
      frontGfx
        .ellipse(8, groundY, rx * 0.68, ry * 0.68)
        .stroke({ color: 0xfff7d6, width: 2.4 * strokeBoost, alpha: fade * 0.95 });
      break;
    }

    case 'air_z_eagle_dive': {
      const r = 24 + p * 22;
      frontGfx
        .star(12, -8, 6, r, r * 0.42, p * 0.9)
        .fill({ color: 0xffb347, alpha: 0.55 * fade })
        .stroke({ color: 0xfff5c2, width: 2 * strokeBoost, alpha: fade });
      break;
    }

    case 'air_z_gun_fan': {
      const exit = input.muzzle;
      if (!exit || pose.extFrameIndex !== 5) break;
      const { x, y, angle } = exit;
      frontGfx.star(x, y, 6, quiet ? 6 : 11, 3.3, angle)
        .fill({ color: 0xfff3b8, alpha: .96 });
      for (const offset of quiet ? [0] : [-.18, 0, .18]) {
        const ang = angle + offset, len = offset ? 93 : 126;
        const dx = Math.cos(ang), dy = Math.sin(ang);
        frontGfx
          .poly([x-dy*3,y+dx*3,x+dx*len,y+dy*len,x+dy*3,y-dx*3])
          .fill({color:0xffb242,alpha:.55})
          .moveTo(x, y).lineTo(x+dx*len*.82, y+dy*len*.82)
          .stroke({ color: 0xfff6ce, width: 1.35 * strokeBoost, alpha: .88 });
      }
      break;
    }

    case 'slide_friction': {
      // Continuous low heel-drag dust & sparks along Z=0 ground (zero solid geometric wedge/box overlay).
      const sparkCount = quiet ? 2 : pose.useActionExtSheet ? 3 : 4;
      for (let i = 0; i < sparkCount; i++) {
        const phase = ((input.tick + i * 3) % 12) / 12;
        const dx = -12 - phase * 44;
        const dy = groundY - 2 - i * 2.2;
        const life = 1 - phase;
        backGfx
          .moveTo(dx, dy)
          .lineTo(dx - (12 + i * 2), dy - 2.5)
          .stroke({ color: i % 2 === 0 ? 0xe5c899 : 0xffcf6b, width: 2 * strokeBoost, alpha: life * 0.82 });
        if (!quiet && i < 2) {
          backGfx
            .circle(dx - 8, dy - 3 - phase * 5, Math.max(1.5, 4.2 * life))
            .fill({ color: 0xdcc49c, alpha: 0.32 * life });
        }
      }
      if (!pose.useActionExtSheet) {
        // Subtle low wind-streak cue for non-action-ext gunners (mechanic/spitfire) without any polygon box.
        const trailA = Math.max(0.18, 0.72 * fade);
        frontGfx
          .moveTo(10, groundY - 8)
          .quadraticCurveTo(44, groundY - 14, 76, groundY - 6)
          .stroke({ color: 0x99ecff, width: 2.6 * strokeBoost, alpha: trailA })
          .moveTo(18, groundY - 14)
          .quadraticCurveTo(48, groundY - 18, 68, groundY - 11)
          .stroke({ color: 0xe6fbff, width: 1.4 * strokeBoost, alpha: trailA * 0.85 });
      }
      break;
    }

    case 'dash_slash': {
      const alpha = Math.max(0.2, fade);
      if (pose.useActionExtSheet) {
        // Subtle motion wind-lines trailing behind delivered action-ext dash attack frames.
        for (const [oy, len] of [[-46, 48], [-32, 36]] as const) {
          backGfx
            .moveTo(-18, oy)
            .lineTo(-18 - len, oy + 2)
            .stroke({ color: 0x99ecff, width: 2 * strokeBoost, alpha: alpha * 0.65 });
        }
      } else {
        frontGfx
          .arc(10, -44, 86, -0.45, 0.35)
          .stroke({ color: 0x70e4ff, width: 7 * strokeBoost, alpha: alpha * 0.55 })
          .arc(10, -44, 82, -0.38, 0.28)
          .stroke({ color: 0xffffff, width: 2.4 * strokeBoost, alpha });
      }
      break;
    }

    case 'guard_shield': {
      const pulse = 0.78 + 0.14 * Math.sin(input.tick * 0.22);
      frontGfx
        .arc(24, -48, 34, -1.15, 1.15)
        .stroke({ color: 0x52c8ff, width: 6 * strokeBoost, alpha: 0.45 * pulse })
        .arc(24, -48, 32, -1.05, 1.05)
        .stroke({ color: 0xdff8ff, width: 2.2 * strokeBoost, alpha: 0.9 * pulse });
      break;
    }

    case 'parry_flash': {
      // Unmistakable high-contrast gold-white burst (distinct from blue guard shield, readable muted/simplified!)
      const rad = 26 + p * 46;
      frontGfx
        .circle(26, -50, rad)
        .stroke({ color: 0xffe875, width: 4.5 * strokeBoost, alpha: fade })
        .star(26, -50, 4, rad * 1.15, rad * 0.24, 0)
        .fill({ color: 0xfff8cc, alpha: 0.88 * fade })
        .stroke({ color: 0xffc83b, width: 2 * strokeBoost, alpha: fade });
      break;
    }

    case 'charge_aura': {
      const tier = input.chargeTier ?? 0;
      const color = tier >= 2 ? 0xffd875 : tier === 1 ? 0x8f92ff : 0x47c5fc;
      const rad = 24 + p * 26;
      backGfx
        .ellipse(0, groundY, rad, rad * 0.3)
        .stroke({ color, width: (2.2 + tier * 0.8) * strokeBoost, alpha: 0.72 });
      frontGfx
        .arc(0, -52, 22 + (1 - p) * 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p)
        .stroke({ color, width: 3.2 * strokeBoost, alpha: 0.9 });
      if (tier >= 2) {
        frontGfx
          .star(16, -64, 4, 14 + Math.sin(input.tick * 0.35) * 4, 4, 0)
          .fill({ color: 0xfffede, alpha: 0.92 });
      }
      break;
    }

    case 'channel_loop': {
      const pulse = 0.65 + 0.35 * Math.sin(input.tick * 0.28);
      backGfx
        .ellipse(0, groundY, 34 + pulse * 6, 11)
        .stroke({ color: 0x70e4ff, width: 2 * strokeBoost, alpha: 0.65 * pulse });
      break;
    }

    case 'rekka_turn': {
      frontGfx
        .arc(0, -48, 52, -0.9, 0.9)
        .stroke({ color: 0x80f0ff, width: 4 * strokeBoost, alpha: 0.75 * fade });
      break;
    }

    case 'downed_bounce': {
      backGfx
        .ellipse(0, groundY, 22 + p * 18, 7 + p * 5)
        .stroke({ color: 0xd9c29e, width: 2 * strokeBoost, alpha: 0.72 * fade });
      break;
    }
  }
}

/**
 * Pure procedural code-drawn protection bars (blue airborne / yellow standing / red downed)
 * and Quick Rebound ground invuln countdown ring (always code-drawn per WS-E).
 */
export function drawProtectionAndReboundIndicators(
  gfx: Graphics,
  snapshot: ProtectionVisualSnapshot | undefined,
  x: number,
  y: number,
  z: number,
  highContrast = false,
): void {
  if (!snapshot) return;
  const strokeBoost = highContrast ? 1.5 : 1;

  // Quick Rebound invulnerability countdown ring on Z=0 ground
  const invulnRem = snapshot.quickReboundInvulnRemainingTicks ?? 0;
  const cdRem = snapshot.quickReboundCdTicks ?? 0;
  if (invulnRem > 0) {
    const ratio = clamp(invulnRem / Math.max(1, snapshot.quickReboundInvulnMaxTicks ?? 90), 0, 1);
    gfx
      .ellipse(x, y, 36, 12)
      .stroke({ color: 0x45e3ff, width: 2.2 * strokeBoost, alpha: 0.38 })
      .arc(x, y, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      .stroke({ color: 0xb8f8ff, width: 3 * strokeBoost, alpha: 0.92 });
  } else if (cdRem > 0) {
    // Compact cool slate-blue Quick Rebound cooldown arc at feet (readable even under simplifiedEffects)
    const cdRatio = clamp(cdRem / Math.max(1, snapshot.quickReboundMaxCdTicks ?? 360), 0, 1);
    gfx
      .circle(x, y - 4, 15)
      .stroke({ color: 0x3b485c, width: 2 * strokeBoost, alpha: 0.45 })
      .arc(x, y - 4, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cdRatio)
      .stroke({ color: 0x8fb8e6, width: 2.6 * strokeBoost, alpha: 0.85 });
  }

  // Protection gauge strips above head (only shown when > 0 to avoid clutter; accepts 0..1 ratio or 0..100 pct)
  const normalizePct = (v: number): number => clamp(v > 1 ? v / 100 : v, 0, 1);
  const bars: Array<{ readonly pct: number; readonly color: number; readonly flash: boolean }> = [
    { pct: normalizePct(snapshot.airbornePct), color: 0x4db8ff, flash: Boolean(snapshot.airborneTriggered) },
    { pct: normalizePct(snapshot.standingPct), color: 0xffe054, flash: Boolean(snapshot.standingTriggered) },
    { pct: normalizePct(snapshot.downedPct), color: 0xff4d5e, flash: Boolean(snapshot.downedTriggered) },
  ].filter((b) => b.pct > 0.01 || b.flash);

  if (bars.length === 0) return;
  const barW = 44;
  const baseY = y - z - 116;
  bars.forEach((bar, idx) => {
    const by = baseY - idx * 6;
    const fillPct = clamp(bar.pct, 0, 1);
    gfx
      .roundRect(x - barW / 2, by, barW, 4, 2)
      .fill({ color: 0x140f1a, alpha: 0.78 })
      .stroke({ color: 0x3b3248, width: 1, alpha: 0.85 });
    if (fillPct > 0.01) {
      gfx.roundRect(x - barW / 2, by, Math.max(3, barW * fillPct), 4, 2).fill({
        color: bar.flash ? 0xffffff : bar.color,
        alpha: 0.95,
      });
    }
  });
}
