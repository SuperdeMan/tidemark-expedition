import {captainRigs} from '@core/campaignCaptains';
import { ABYSS_GUARDIAN } from '@core/abyss';
import type { Sprite, Texture } from "pixi.js";
import type { ActionState, ActiveTelegraph, Facing } from "@core/types";
import type { DefeatedEnemy, EnemyImpact } from "@core/enemyFeedback";
import type { ToughnessState } from "@core/toughness";
import { BASE_GRAVITY, FIXED_DT, WALKABLE_X_MIN, WALKABLE_X_MAX, clamp } from '@core/physics';
import type { KickDrawSample } from '@core/gatherKick';

export const REACTION_CELL = {
  width: 224,
  height: 164,
  foot: 150,
  standingHeight: 112,
} as const;
export const ENEMY_ATLASES: Readonly<Record<string, string>> = {
  [ABYSS_GUARDIAN]: "bell-warden",
  mob_goblin_thrower: "scavenger",
  dojo_goblin_light: "scavenger",
  elite_goblin_captain: "captain",
  mob_tau_guard: "tau-guard",
  boss_tau_beast: "kiln-beast",
  elite_thunder_kinol: "storm-conductor",
  dojo_mirror_apc: "mirror",
  dojo_void_ferman: "anchor",
};
/** Special trial encounter art aliases so dedicated encounters share existing packaged sprites with 0 404s. */
export const ENEMY_ART_ALIASES: Readonly<Record<string, string>> = {
  boss_albert_bernstein: 'apc_arena_duelist',
  // R08: Mateka's 4 distinct seal elites & R06 blood cocoon hatchling mapped to packaged sprites (0 404s!)
  at_gold: 'elite_thunder_kinol',
  at_earth: 'mob_lava_titan',
  at_blood: 'boss_ghoul_guis',
  at_wind: 'mob_time_wraith',
  mob_blood_cocoon_hatchling: 'mob_spider_stalker',
};
export function resolveEnemyArtId(id: string): string {
  return ENEMY_ART_ALIASES[id] ?? captainRigs[id] ?? id;
}
export const POSE_FRAME = {
  ready: 0,
  stride: 1,
  windup: 2,
  loaded: 3,
  strike: 4,
  recover: 5,
  flinch: 6,
  stagger: 7,
  lift: 8,
  fall: 9,
  down: 10,
  rise: 11,
  brace: 12,
  broken: 13,
  stirring: 14,
  defeated: 15,
} as const;
export type EnemyPose = keyof typeof POSE_FRAME;

const POSE_BY_INDEX: readonly EnemyPose[] = [
  'ready', 'stride', 'windup', 'loaded', 'strike', 'recover', 'flinch', 'stagger',
  'lift', 'fall', 'down', 'rise', 'brace', 'broken', 'stirring', 'defeated',
];

export function enemyPoseFromIndex(index: number | undefined): EnemyPose | undefined {
  if (index === undefined || index < 0 || index >= POSE_BY_INDEX.length) return undefined;
  return POSE_BY_INDEX[index];
}

interface MotionState {
  state: ActionState;
  aiState: string;
  aiTick: number;
  hitstopTicks: number;
  downedTicks: number;
  z: number;
  vz: number;
  toughness: ToughnessState;
  lastImpact?: EnemyImpact;
  kickDraw?: KickDrawSample;
  thunderInterruptedAt?: number;
  statuses: readonly { type: string; remainingTicks: number }[];
}

/** Pose precedence follows the simulation. Withstanding a hit cannot cancel an active warning visually. */
export function enemyPose(
  e: MotionState,
  tick: number,
  downDuration: number,
  tell?: ActiveTelegraph,
  lockedPose?: EnemyPose,
): EnemyPose {
  // V34: Active freeze/petrify pose lock runs BEFORE airborne lift/fall branches (while z continues to track!).
  if (lockedPose) return lockedPose;
  if (e.state === "grabbed") return e.z > 0 ? "lift" : "stagger";
  if (e.z > 0) return e.vz > 0 ? "lift" : "fall";
  if (e.toughness.phase === "groggy" || e.state === "groggy")
    return e.toughness.phaseRemainingTicks <= 10 ? "stirring" : "broken";
  if (e.state === "downed")
    return e.downedTicks >= downDuration - 9 ? "rise" : "down";
  if (e.state === "quick_rebound") return "rise";
  if (e.state === "airborne") return e.vz > 0 ? "lift" : "fall";
  if (e.thunderInterruptedAt !== undefined && tick-e.thunderInterruptedAt<12) return "stagger";
  if (e.state === "hitstun")
    return e.lastImpact?.weight === "heavy" ? "stagger" : "flinch";
  if (tell?.lightningPhase) return tell.lightningPhase === "locked" ? "loaded" : "windup";
  if (tell) return tell.progress >= 0.7 ? "loaded" : "windup";
  if (e.aiState === "active_attack") return "strike";
  if (e.aiState === "windup") return "windup";
  if (e.aiState === "recover") return "recover";
  if (e.aiState==='idle' && e.kickDraw?.resisted && tick-e.kickDraw.tick<3) return "brace";
  if (e.lastImpact && tick - e.lastImpact.tick <= e.lastImpact.stop + 3)
    return "brace";
  if (
    e.aiState === "approach_flank" &&
    !e.statuses.some(
      (s) =>
        s.remainingTicks > 0 &&
        ["freeze", "stun", "petrify", "sleep"].includes(s.type),
    )
  )
    return Math.floor(tick / 8) % 2 ? "stride" : "ready";
  return "ready";
}

function baseFrame(pose: EnemyPose, small: boolean) {
  switch (pose) {
    case "windup":
    case "loaded":
      return 1;
    case "strike":
      return 2;
    case "flinch":
    case "stagger":
    case "lift":
    case "fall":
    case "broken":
    case "stirring":
      return 3;
    case "down":
    case "rise":
    case "defeated":
      return small ? 5 : 3;
    case "stride":
      return small ? 4 : 0;
    default:
      return 0;
  }
}

// Original idle / anticipation / contact / flinch, plus the additional four drawn poses.
export const REGIONAL_POSES: Record<EnemyPose, number> = {
  ready:0,stride:4,windup:1,loaded:5,strike:2,recover:5,flinch:3,stagger:6,
  lift:6,fall:6,down:7,rise:5,brace:1,broken:5,stirring:4,defeated:7,
};

export interface HitFeedbackVisual {
  /** Deterministic ±3 logical px tremble ONLY during 0 <= age < stop when !reduceShake. */
  trembleDx: number;
  /** Additive bright hit-flash alpha during 0 <= age <= 2 (visible even on dark silhouettes). */
  flashAlpha: number;
  /** Tint for the additive highlight overlay (distinguishes counter / break / regular hit). */
  flashTint: number;
}

export const HITSTOP_TREMBLE_PX = 3;

/**
 * Pure deterministic hitstop tremble & bright-flash calculation keyed solely on
 * logic `tick` and `impact` (never display frames, never RNG).
 */
export function computeHitFeedback(
  tick: number,
  impact?: EnemyImpact,
  reduceShake = false,
): HitFeedbackVisual {
  if (!impact) {
    return { trembleDx: 0, flashAlpha: 0, flashTint: 0xffffff };
  }
  const age = tick - impact.tick;
  if (age < 0) {
    return { trembleDx: 0, flashAlpha: 0, flashTint: 0xffffff };
  }
  const inHitstop = impact.stop > 0 && age < impact.stop;
  const dir = impact.direction >= 0 ? 1 : -1;
  const trembleDx =
    inHitstop && !reduceShake
      ? (age % 2 === 0 ? 1 : -1) * dir * HITSTOP_TREMBLE_PX
      : 0;
  const flashAlpha = age === 0 ? 0.72 : age === 1 ? 0.5 : age === 2 ? 0.26 : 0;
  const flashTint =
    impact.accent === 'break'
      ? 0xe9ccff
      : impact.accent === 'counter'
        ? 0xfff3a0
        : 0xffffff;
  return { trembleDx, flashAlpha, flashTint };
}

/** A grab path specifies the target's foot position and a body angle.
 * Rotate around the centre of the standing silhouette, never the ground pin.
 * The flash must share the pivot or a second silhouette appears on impact. */
export function rotateGrabbedPose(pixel:Sprite, flash:Sprite, degrees:number, height:number){
  const angle=degrees*Math.PI/180;
  const radius=height*.5;
  pixel.position.set(pixel.x-Math.sin(angle)*radius,pixel.y+(Math.cos(angle)-1)*radius);
  pixel.rotation=angle;
  if(flash.visible){
    flash.position.copyFrom(pixel.position);
    flash.rotation=angle;
  }
}

export function paintEnemyPose(
  pixel: Sprite,
  frames: Texture[],
  pose: EnemyPose,
  height: number,
  facing: Facing,
  tick: number,
  impact?: EnemyImpact,
  frozen = false,
  reduceShake = false,
  flashOverlay?: Sprite,
) {
  const full = frames.length === 16,
    regional = frames.length === 8,
    small = frames.length === 6;
  const scale =
    height / (full ? REACTION_CELL.standingHeight : small ? 78 : 112);
  const age = impact ? Math.max(0, tick - impact.tick) : Infinity;
  const pulse = impact
    ? Math.max(0, 1 - Math.max(0, age - impact.stop + 1) / 6)
    : 0;
  let dx = 0,
    dy = 0,
    tilt = 0,
    width = 1,
    tall = 1;
  if (impact && (pose === "flinch" || pose === "stagger")) {
    const power = impact.weight === "heavy" ? 7 : 2.5;
    dx = impact.direction * power * pulse * scale;
    tilt =
      impact.direction * pulse * (impact.weight === "heavy" ? 0.055 : 0.025);
  }
  if (pose === "brace") {
    width += 0.024 * pulse;
    tall -= 0.036 * pulse;
  }
  if(regional) {
    if(pose==='fall') tilt=-facing*.16;
    if(pose==='stagger')dy-=3;
    if(pose==='down'||pose==='defeated')dy+=1;
  } else if (!full) {
    switch (pose) {
      case "loaded":
        tilt = -facing * 0.11;
        tall = 0.95;
        break;
      case "recover":
        tilt = facing * 0.13;
        tall = 0.9;
        break;
      case "broken":
        tilt = facing * 0.2;
        tall = 0.7;
        break;
      case "stirring":
        tall = 0.86;
        break;
      case "lift":
        tilt = -facing * 0.25;
        break;
      case "fall":
        tilt = -facing * 0.65;
        break;
      case "down":
      case "defeated":
        tilt = small ? 0 : -facing * 1.28;
        break;
      case "rise":
        tilt = small ? 0 : -facing * 0.63;
        tall = 0.83;
        break;
      case "stride":
        dy = -1.6 * scale;
        break;
    }
  }
  // Short compression and rebound on a confirmed counter. Never move the collision body.
  if(impact?.accent && !frozen && age<impact.stop+8 && !['windup','loaded','strike','down','rise','defeated'].includes(pose)){
    const breakHit=impact.accent==='break';
    const t=Math.max(0,age-impact.stop)/8;
    const kick=Math.cos(t*Math.PI*1.5)*(1-t)*(breakHit?1:.65);
    dx+=impact.direction*5*scale*kick;
    dy+=3*scale*kick;
    tilt+=impact.direction*.075*kick;
    width+=.055*kick;
    tall-=.07*kick;
  }
  const fb = computeHitFeedback(tick, impact, reduceShake);
  const frameTex =
    frames[full ? POSE_FRAME[pose] : regional ? REGIONAL_POSES[pose] : baseFrame(pose, small)];
  const anchorY = full
    ? REACTION_CELL.foot / REACTION_CELL.height
    : small
      ? 102 / 112
      : 138 / 148;
  pixel.texture = frameTex;
  pixel.anchor.set(0.5, anchorY);
  pixel.position.set(dx + fb.trembleDx, dy);
  pixel.rotation = tilt;
  pixel.scale.set(facing * scale * width, scale * tall);
  pixel.tint =
    age <= 2
      ? impact?.accent==='break'?0xcfabff:impact?.accent==='counter'?0xffef87:pose === "brace" || pose === "windup" || pose === "loaded"
        ? 0xffdfa1
        : 0xffffff
      : frozen
        ? 0xa2def3
        : 0xffffff;
  pixel.visible = true;

  if (flashOverlay) {
    if (fb.flashAlpha > 0) {
      flashOverlay.texture = frameTex;
      flashOverlay.anchor.set(0.5, anchorY);
      flashOverlay.position.set(dx + fb.trembleDx, dy);
      flashOverlay.rotation = tilt;
      flashOverlay.scale.set(facing * scale * width, scale * tall);
      flashOverlay.tint = fb.flashTint;
      flashOverlay.alpha = fb.flashAlpha;
      flashOverlay.blendMode = 'add';
      flashOverlay.visible = true;
    } else {
      flashOverlay.visible = false;
      flashOverlay.alpha = 0;
    }
  }
}

/** The body is a render-only afterimage. Loot, doors and the live target list are already settled. */
export function defeatMotion(death: DefeatedEnemy, tick: number) {
  const age = Math.max(0, tick - death.tick);
  if (death.launch) {
    const {vx,vz,stop}=death.launch;
    const gravity=BASE_GRAVITY*death.weight*FIXED_DT*FIXED_DT;
    const slope=vz*FIXED_DT+gravity/2;
    // Same z += vz*dt, vz -= g*dt integration and wall clamp as the living victim.
    const landing=Math.ceil((slope+Math.sqrt(slope*slope+2*gravity*death.z))/gravity);
    const elapsed=Math.max(0,age-Math.max(0,stop-1)), steps=Math.min(elapsed,landing);
    const x=clamp(death.x+vx*FIXED_DT*steps,WALKABLE_X_MIN,WALKABLE_X_MAX);
    const z=Math.max(0,death.z+slope*steps-gravity*steps*steps/2);
    const grounded=elapsed-landing;
    const pose:EnemyPose=z>0 ? (vz*FIXED_DT>gravity*steps?'lift':'fall') :
      grounded<0?'stagger':grounded<4?'down':'defeated';
    return {x,z,pose,alpha:clamp((25-grounded)/12,0,1),done:grounded>=25};
  }
  const drop =
    death.z > 0
      ? Math.min(
          30,
          Math.max(
            5,
            Math.ceil(Math.sqrt(death.z / Math.max(0.4, death.weight)) * 1.75),
          ),
        )
      : 0;
  const grounded = age - drop;
  const z = drop ? death.z * Math.max(0, 1 - (age / drop) ** 2) : 0;
  const pose: EnemyPose =
    z > 0 ? "fall" : grounded < 4 ? (drop ? "down" : "stagger") : "defeated";
  return {
    x: death.x,
    z,
    pose,
    alpha: Math.max(0, Math.min(1, (25 - grounded) / 12)),
    done: grounded >= 25,
  };
}
