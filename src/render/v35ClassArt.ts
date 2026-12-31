import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { Facing, SkillDefinition } from '@core/types';
import type { CastVisualSnapshot } from '@core/skillPrimitives';
import { getVfxSheetSpec, type V34SheetLoader } from './v34SheetLoader';
import type { ArtJob } from './worldLooks';
import { round4Strike } from './round4Art';
import { paintSprite, type SkillBank } from './skillAtlas';

// The V34 replay viewer has no class-mechanics provider. Only consume signals
// the running simulation actually exposes, including in the campaign viewport.
export interface ClassArtSnapshot {
  readonly round4?: boolean;
  readonly mechanicDroneForm?: number;
  readonly exorcistChakra?: 'none'|'passion'|'luminous';
  readonly leapRemainingTicks: number;
  readonly cleanseImmunityTicks?: number;
  readonly monkStance: 'none' | 'ducking' | 'swaying';
  readonly monkStanceTicks: number;
  readonly swordMasterElement?: 'ice' | 'fire' | 'light' | 'dark';
  readonly elvenChainStep?: number;
  readonly elvenChainWindowTicks?: number;
  readonly elvenChainCursor?: number;
  readonly elvenDualSweetZones?: readonly (readonly [number, number])[];
}

export function readClassArt(engine: {
  readonly weaponRules: number;
  getV35ClassMechanicSnapshot?(): ClassArtSnapshot;
  readonly professionActions?: {readonly state: {readonly mechanicDroneForm?: number;readonly exorcistChakra?:'none'|'passion'|'luminous'}};
}): ClassArtSnapshot | undefined {
  const current = engine.weaponRules >= 35 ? engine.getV35ClassMechanicSnapshot?.() : undefined;
  if (!current || engine.weaponRules < 36) return current;
  return {...current, round4:true, mechanicDroneForm:engine.professionActions?.state.mechanicDroneForm,
    exorcistChakra:engine.professionActions?.state.exorcistChakra};
}

const elementFrames = { ice: 0, fire: 1, light: 2, dark: 3 } as const;
const elementalColors = [0x62d8ff, 0xff752a, 0xffe866, 0xb57bff];
export function bladeColor(state?: ClassArtSnapshot) {
  return state?.swordMasterElement ? elementalColors[elementFrames[state.swordMasterElement]] : undefined;
}
// A morph keeps its original slot ID for cooldowns. Only use these aliases
// after the dedicated vfxType has matched, never on a regular Asura cast.
const eyePairs: Readonly<Record<string, number>> = {
  asura_a: 0, asura_eye_wing: 0, asura_s: 2, asura_eye_wheel: 2, asura_eye_wheel_x: 2, asura_eye_thorn: 2,
  asura_f: 4, asura_eye_sky: 4, asura_eye_glare: 4, asura_d: 6, asura_eye_spear: 6,
};

export function classFrame(key: string, skill: string, age: number, period: number,
  state?: ClassArtSnapshot): number {
  if (key === 'sm_elemental_blades') return elementFrames[state?.swordMasterElement ?? 'ice'];
  const phase = period > 0 ? Math.floor(Math.max(age, 0) / period) : 0;
  if (key === 'asura_eye_skills') return (eyePairs[skill] ?? 0) + phase % 2;
  if (key === 'transform_aura_sheets') return (skill.startsWith('avenger_') ? 4 : 0) + phase % 4;
  if (key === 'leap_and_toy_aura') return (skill === 'world_toy' ? 2 : 0) + phase % 2;
  if (key === 'monk_duck_sway_trail') return (state?.monkStance === 'swaying' ? 2 : 0) + phase % 2;
  return Math.min(3, phase);
}

interface ClassArtInput {
  readonly state?: ClassArtSnapshot;
  readonly job: ArtJob;
  readonly skill?: SkillDefinition;
  readonly form?: string;
  readonly cast?: CastVisualSnapshot | null;
  readonly rawTick: number;
  readonly heldCharge?: number;
  readonly palms?: readonly [number,number];
  readonly tick: number;
  readonly facing: Facing;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly areaScale: number;
  readonly critical: boolean;
  readonly quiet: boolean;
  readonly painted?: boolean;
  readonly bank?: SkillBank;
}

interface Strike {
  sheet: string;
  age: number;
  reach: number;
  color: number;
  loop?: boolean;
  frame?: number;
  y?: number;
  x?: number;
  width?: number;
}

const rekkaColor: Readonly<Record<string,number>> = {
  vag_d:0xff9dcb, rog_h:0xc88bff, dk_h:0xbc60ff, van_h:0xff8f35,
};
export function hasRekkaTrail(skill?: string) {
  return Boolean(skill && getVfxSheetSpec('class_rekka_trails')?.sequences?.[skill]);
}

function classStrike(input: ClassArtInput, state?: ClassArtSnapshot): Strike | undefined {
  const { skill, job, cast, rawTick, form } = input;
  if (!skill) return;
  const id = skill.id, key = skill.slotKey;
  let hit = skill.timeline.hits[0];
  for (const h of skill.timeline.hits) if (rawTick >= h.activeTicks[0] - 2) hit = h;
  const age = rawTick - (hit?.activeTicks[0] ?? 2) + 2;
  const reach = hit ? Math.max(62, hit.hitbox.x[1]) : 160;
  const invocation = getVfxSheetSpec('focus_and_invocations')?.sequences?.[id];
  if (invocation) {
    const elapsed = rawTick - (skill.timeline.hits[0]?.activeTicks[0] ?? 6);
    const released = elapsed >= 0;
    const furnace = id==='witch_h', gate = id==='avenger_w';
    const fixed = furnace || gate;
    const last = (skill.timeline.hits.at(-1)?.activeTicks[1] ?? 12);
    const tail = Math.max(0, rawTick-last);
    const charge = Math.min(1,input.heldCharge ?? 0);
    const width = fixed ? (furnace ? 184 : 215) * input.areaScale
      : released ? Math.min(reach*input.areaScale,282) : 65+charge*60;
    const x = fixed ? (gate ? 116 : 128) * input.areaScale
      : released ? width*.51+18 : input.palms?.[0] ?? 36;
    const y = fixed ? -Math.min(79, width*.3) : !released ? input.palms?.[1] ?? -69 : -62;
    return {sheet:'focus_and_invocations',frame:invocation[released?1:0],age:tail,reach,width,x,y,
      color:gate?0xbd57ef:id==='nen_master_a'?0x54ffbb:0xff8e27};
  }
  const spell = getVfxSheetSpec('smite_and_chasers')?.sequences?.[id];
  if (spell) {
    // The attack clock can be held on contact. Never advance a detached
    // wall-clock animation through the impact while the caster is frozen.
    const elapsed = rawTick - (skill.timeline.hits[0]?.activeTicks[0] ?? 6);
    const phase = elapsed < -3 ? 0 : elapsed < 0 ? 1 : elapsed < 4 ? 2 : 3;
    const hammer = id === 'crusader_q';
    const x = hammer ? [48,75,103,103][phase] : 91;
    return { sheet:'smite_and_chasers', frame:spell[0]+phase, age:Math.max(0,elapsed-2),
      reach:hammer ? 154 : 168, x:x * input.areaScale, y:hammer ? [-112,-81,-69,-69][phase] : -58,
      color:hammer ? 0xffcc68 : 0xff9cd6 };
  }
  const trail = getVfxSheetSpec('class_rekka_trails')?.sequences?.[id];
  if (trail && cast?.active && cast.rekkaTotalStages > 0 && cast.skillId === id) {
    return { sheet:'class_rekka_trails', frame:trail[cast.rekkaStageIndex % 2],
      age:Math.max(0,cast.rekkaStageTick-1), reach:Math.min(268,reach), color:rekkaColor[id] };
  }
  if (!state) return;
  // The W wave owns its own projectile node and the cast still needs its
  // charge cue. Do not replace awakening or ground effects with a basic slash.
  if (job === 'sword_master' && state.swordMasterElement && id.startsWith('sm_') &&
      !['W','Q','R','T','Y'].includes(key) && (id === 'sm_g' || (hit && !skill.buffEffect))) {
    return { sheet: 'sm_elemental_blades', age: id === 'sm_g' ? rawTick : age, reach, color: elementalColors[elementFrames[state.swordMasterElement]]! };
  }
  if (job === 'elven_knight' && id === 'ek_f') {
    // Direct F chains have their own clock. Cross-skill links can enter at
    // a higher chain step than the current cast's local stage.
    const rekka = cast?.skillId === id && cast.rekkaTotalStages > 0 ? cast : undefined;
    const step = Math.max(state.elvenChainStep ?? 0, rekka ? rekka.rekkaStageIndex + 1 : 0);
    if (step > 0) {
      const extra = Math.max(0, Math.min(6, step) - 3) * .055;
      return { sheet: 'ek_chain_rush_burst', age: rekka?.rekkaStageTick ?? age, reach: reach * (1 + extra), color: 0x62f594 };
    }
  }
  const channel = cast?.channelState;
  if (channel?.active && channel.vfxType === 'asura_eye_skills') {
    return { sheet: 'asura_eye_skills', age: channel.elapsedTicks, reach: channel.phase === 'finisher' ? 290 : 265, color: 0xffd875, loop: true };
  }
  // The other eye attacks and Teana D are independent projectiles. Demon S
  // is a throw: WorldSpells owns its release and its anchored-target fallback.
  const teana = job === 'battle_mage' && (form === 'form:battle_mage_r' || id.startsWith('bm_teana_'));
  const demon = job === 'avenger' && (form === 'form:avenger_r' || id.startsWith('avenger_demon_'));
  if ((teana && (key === 'X' || key === 'A')) || (demon && (key === 'X' || key === 'A' || key === 'D'))) {
    const stage = cast?.rekkaTotalStages ? cast.rekkaStageIndex : -1;
    return { sheet: 'transform_aura_sheets', age: stage >= 0 ? cast!.rekkaStageTick : age,
      reach: stage >= 0 ? (teana ? 178 : 168) + 14 * stage : reach, color: teana ? 0xffd76e : 0xd656ff };
  }
}

/** Character-local sheets. No independent clocks, physics writes or simulation timers. */
export class V35ClassArt {
  private round4StrikeActive = false;
  get ownsRound4Strike() { return this.round4StrikeActive; }
  get showingStrike() { return this.strike.visible; }
  readonly back = new Container();
  readonly front = new Container();
  private readonly wind = new Sprite();
  private readonly ward = new Sprite();
  private readonly trail = new Sprite();
  private readonly strike = new Sprite();
  private readonly ground = new Graphics();
  private readonly arc = new Graphics();
  private previousElement?: ClassArtSnapshot['swordMasterElement'];
  private switchTick = -Infinity;

  constructor() {
    this.back.addChild(this.ground, this.wind, this.ward, this.trail);
    this.front.addChild(this.arc, this.strike);
    this.clear();
  }

  clear() {
    this.previousElement = undefined;
    this.switchTick = -Infinity;
    this.hide();
  }

  private hide() {
    this.round4StrikeActive = false;
    this.wind.visible = this.ward.visible = this.trail.visible = this.strike.visible = false;
    this.ground.clear();
    this.arc.clear();
  }

  sync(loader: V34SheetLoader<Texture>, input: ClassArtInput): boolean {
    this.hide();
    const { state, tick, facing, skill } = input;
    const ch=input.cast?.skillId===skill?.id ? input.cast?.channelState : undefined;
    const cyclone=skill?.id==='exorcist_a'&&state?.exorcistChakra==='passion';
    const owned=input.painted&&(
      skill?.bloodSword!==undefined ||
      skill?.stagedSequence&&(skill.id==='sm_z'||skill.id==='van_d') ||
      skill?.formSpec?.field?.dedupeKey==='spitfire_sensor_arc' ||
      skill?.id==='nen_master_h'&&skill.timeline.hits[0]?.sweep ||
      skill?.id==='vag_e'&&skill.formSpec?.projectile?.vfxType==='lotus_palm');
    const extra=state?.round4&&!input.quiet&&skill&&!cyclone&&!owned
      ?round4Strike(loader,skill,input.rawTick,ch,input.cast?.sheathe):undefined;
    this.round4StrikeActive = Boolean(extra);
    // A dedicated sheet uses the channel clock and has priority over the
    // compact bank. A generic channel brush never replaces either.
    const strike=extra??(owned||input.painted&&ch?.active&&skill?.id!=='asura_eye_glare'
      ?undefined:classStrike(input,state));
    if (!state && !strike) {
      this.previousElement = undefined;
      this.switchTick = -Infinity;
      return false;
    }
    this.back.position.set(input.x, input.y - input.z);
    this.front.position.copyFrom(this.back.position);
    this.back.scale.set(facing, 1);
    this.front.scale.set(facing, 1);
    this.back.alpha = input.critical ? .35 : .85;
    this.front.alpha = input.critical ? .46 : .92;
    const draw = (sprite: Sprite, sheet: string, id: string, age: number, x: number, y: number, width: number, frame?: number) => {
      if (input.quiet || loader.simplifiedEffects) return false;
      const loaded = loader.getVfxSheet(sheet);
      if (!loaded) {
        void loader.loadVfxSheet(sheet);
        return false;
      }
      const { spec, frames } = loaded;
      sprite.texture = frames[frame ?? classFrame(sheet, id, age, spec.framePeriodTicks, state)]!;
      sprite.label=sheet;
      sprite.alpha=1;
      sprite.tint=0xffffff;
      sprite.rotation=0;
      sprite.anchor.set(...spec.anchor);
      sprite.blendMode = spec.blendMode;
      sprite.position.set(x, y);
      sprite.scale.set(width / spec.cellWidth);
      sprite.visible = true;
      return true;
    };
    const windup = 1 + Math.floor(tick / 6) % 2;
    const bank = input.bank;
    if (state && state.leapRemainingTicks > 0 && !draw(this.wind, 'leap_and_toy_aura', 'leap', tick, 0, 4, 118)
        && !(bank && paintSprite(this.wind,bank,'wings',windup,0,3,132,64,1,.85,.5,1))) {
      this.ground.ellipse(0, -2, 42, 9).stroke({ width: 2, color: 0x8cf4ff, alpha: .83 });
    }
    if ((state?.cleanseImmunityTicks ?? 0) > 0 && !draw(this.ward, 'leap_and_toy_aura', 'world_toy', tick, 0, 3, 144)
        && !(bank && paintSprite(this.ward,bank,'ward',windup,0,-52,112,115,1,.68))) {
      this.ground.ellipse(0, -50, 49, 56).stroke({ width: 2, color: 0xffe475, alpha: .75 });
    }
    if (state && input.job === 'monk' && state.monkStance !== 'none' && state.monkStanceTicks > 0) {
      const dir = state.monkStance === 'swaying' ? -1 : 1;
      if (draw(this.trail, 'monk_duck_sway_trail', '', tick, -dir * 31, -24, 142)) {
        this.trail.scale.x *= dir;
      } else if (!(bank && paintSprite(this.trail,bank,'spin',windup,-dir*31,-23,126,67,dir,.78))) {
        this.ground.moveTo(-dir * 86, -15).quadraticCurveTo(-dir * 42, 3, dir * 16, -28)
          .stroke({ width: 4, color: 0x66cfff, alpha: .83 });
      }
    }
    const element = state?.swordMasterElement;
    if (!element || !this.previousElement || this.switchTick > tick) this.switchTick = -Infinity;
    else if (element !== this.previousElement) this.switchTick = tick;
    this.previousElement = element;
    // Down + Space is an instantaneous switch with no active skill timeline.
    const cue: Strike | undefined = !skill && element && tick - this.switchTick < 8
      ? { sheet:'sm_elemental_blades', age:tick - this.switchTick, reach:136, color:elementalColors[elementFrames[element]]!, loop:false }
      : strike;
    if (!cue) return false;
    // Return ownership during anticipation and recovery too, so a legacy
    // cast brush cannot reappear between the stages of a multi-hit attack.
    if (cue.age < 0 || (!cue.loop && cue.age >= 8)) return true;
    const shield = cue.sheet === 'ek_chain_rush_burst';
    const blade = cue.sheet === 'sm_elemental_blades';
    // Reserve the floor and face. The shield's ink takes most of its square
    // cell, unlike the horizontal blade sheets. Apply the chain bonus once.
    const width = cue.width ?? (shield ? Math.min(260, cue.reach * .65 * input.areaScale)
      : Math.min(338, Math.max(128, cue.reach * 1.04 * input.areaScale)));
    const x = cue.x ?? (shield ? 58 : width * .32);
    if (draw(this.strike, cue.sheet, skill?.id ?? 'sm_elem_switch', cue.age, x, cue.y ?? -60, width, cue.frame)) {
      this.strike.height = Math.min(this.strike.height, shield ? 177 : blade ? 157 : 178);
      this.strike.alpha = cue.loop ? .88 : Math.min(1, (8 - cue.age) * .38);
    } else if (!skill && blade && bank) {
      paintSprite(this.strike,bank,'rise',Math.floor(cue.age/2),x,-55,width,130,1,.88,.5,.5,0,cue.color);
    } else if (input.painted) {
      // A real first-frame sprite is available. Never flicker a vector
      // stand-in while the higher-resolution strip is being decoded.
      return false;
    } else if (cue.sheet === 'focus_and_invocations') {
      const cy=cue.y??-64, r=Math.min(52,width*.22);
      this.arc.ellipse(x,cy,r,r*.88).stroke({width:3,color:cue.color,alpha:.83});
      this.arc.star(x,cy,5,r*.86,r*.4,tick*.038).fill({color:cue.color,alpha:.43});
    } else if (cue.sheet === 'smite_and_chasers') {
      const cy = cue.y ?? -60;
      this.arc.star(x,cy,6,34,10,tick*.08).fill({color:cue.color,alpha:.64})
        .ellipse(x,cy,50,33).stroke({width:2,color:cue.color,alpha:.86});
      if (cue.frame! < 4) this.arc.moveTo(x,cy-57).lineTo(x,cy+41).stroke({width:4,color:0xfff0bc});
    } else {
      const radius = Math.min(79, width * .39);
      this.arc.arc(x - 8, -54, radius, -1.06, 1.05).stroke({ width: 5, color: cue.color, alpha: .8 });
      this.arc.arc(x - 8, -54, radius - 3, -.86, .78).stroke({ width: 1.6, color: 0xfff8de, alpha: .92 });
    }
    return true;
  }
}
