import type { CombatEvent, Facing, SkillDefinition, Vec3, WeaponRules, WeaponSubType } from './types';

export type HandWeapon = 'revolver' | 'auto_gun' | 'boxing_glove' | 'gauntlet';
export type GunHandWeapon = 'revolver' | 'auto_gun' | 'hand_cannon' | 'musket' | 'bowgun';
export type HandActor = 'mechanic' | 'ranger' | 'striker' | 'grappler';
export type HandDrill = 'pistols' | 'fists';

export const HAND_DRILLS = {
  pistols: {
    job: 'mechanic',
    weapons: ['epic_wpn_ranger_fate_55', 'epic_wpn_mechanic_autogun_85'],
    labels: ['左轮', '自动手枪'],
  },
  fists: {
    job: 'striker',
    weapons: ['epic_wpn_bates_glove_55', 'epic_wpn_grappler_gauntlet_85'],
    labels: ['拳套', '臂铠'],
  },
} as const;

export function handActor(job: string): job is HandActor {
  return job === 'mechanic' || job === 'ranger' || job === 'striker' || job === 'grappler';
}
export function gripRow(job: string, sub: WeaponSubType): 0 | 1 | undefined {
  if (job === 'mechanic' || job === 'ranger') {
    if (sub === 'revolver') return 0;
    if (sub === 'auto_gun') return 1;
  } else if (job === 'striker' || job === 'grappler') {
    if (sub === 'boxing_glove') return 0;
    if (sub === 'gauntlet') return 1;
  }
}

interface Beat {
  start: number;
  reach: number;
  depth: number;
  power: number;
  poise: number;
  stop: number;
  push: number;
  stun: number;
  effect: string;
}
interface Action {
  duration: number;
  movement: number;
  armor?: [number, number];
  hits: Beat[];
}

const basics: Record<HandWeapon, Action> = {
  revolver: {
    duration: 26,
    movement: 0,
    hits: [
      {
        start: 7,
        reach: 432,
        depth: 24,
        power: 1.27,
        poise: 1.2,
        stop: 1.2,
        push: 76,
        stun: 22,
        effect: 'hand_fire_wheel',
      },
    ],
  },
  auto_gun: {
    duration: 22,
    movement: 0,
    hits: [
      {
        start: 3,
        reach: 285,
        depth: 21,
        power: 0.32,
        poise: 0.32,
        stop: 0.5,
        push: 9,
        stun: 9,
        effect: 'hand_fire_slide',
      },
      {
        start: 8,
        reach: 285,
        depth: 21,
        power: 0.32,
        poise: 0.32,
        stop: 0.5,
        push: 9,
        stun: 9,
        effect: 'hand_fire_slide',
      },
      {
        start: 13,
        reach: 285,
        depth: 21,
        power: 0.4,
        poise: 0.44,
        stop: 0.75,
        push: 26,
        stun: 13,
        effect: 'hand_fire_slide',
      },
    ],
  },
  boxing_glove: {
    duration: 20,
    movement: 80,
    hits: [
      {
        start: 3,
        reach: 76,
        depth: 25,
        power: 0.46,
        poise: 0.44,
        stop: 0.65,
        push: 13,
        stun: 11,
        effect: 'hand_mitt_lead',
      },
      {
        start: 10,
        reach: 89,
        depth: 26,
        power: 0.58,
        poise: 0.65,
        stop: 0.88,
        push: 62,
        stun: 17,
        effect: 'hand_mitt_cross',
      },
    ],
  },
  gauntlet: {
    duration: 29,
    movement: 42,
    hits: [
      {
        start: 10,
        reach: 126,
        depth: 35,
        power: 1.4,
        poise: 1.45,
        stop: 1.22,
        push: 120,
        stun: 24,
        effect: 'hand_brace_drive',
      },
    ],
  },
};
const v36RangedGunBasics: Record<'hand_cannon' | 'musket' | 'bowgun', Action> = {
  hand_cannon: {
    duration: 30,
    movement: -36,
    hits: [
      {
        start: 9,
        reach: 345,
        depth: 28,
        power: 1.35,
        poise: 1.3,
        stop: 1.25,
        push: 96,
        stun: 24,
        effect: 'hand_fire_cannon',
      },
    ],
  },
  musket: {
    duration: 24,
    movement: -10,
    hits: [
      {
        start: 6,
        reach: 390,
        depth: 22,
        power: 1.18,
        poise: 1.1,
        stop: 1.05,
        push: 58,
        stun: 20,
        effect: 'hand_fire_musket',
      },
    ],
  },
  bowgun: {
    duration: 22,
    movement: 0,
    hits: [
      {
        start: 3,
        reach: 325,
        depth: 21,
        power: 0.36,
        poise: 0.34,
        stop: 0.5,
        push: 12,
        stun: 10,
        effect: 'hand_fire_bowgun',
      },
      {
        start: 8,
        reach: 325,
        depth: 21,
        power: 0.36,
        poise: 0.34,
        stop: 0.5,
        push: 12,
        stun: 10,
        effect: 'hand_fire_bowgun',
      },
      {
        start: 13,
        reach: 325,
        depth: 21,
        power: 0.42,
        poise: 0.44,
        stop: 0.75,
        push: 30,
        stun: 14,
        effect: 'hand_fire_bowgun',
      },
    ],
  },
};

const headshots: Record<'revolver' | 'auto_gun', Action> = {
  revolver: {
    duration: 28,
    movement: -22,
    hits: [
      {
        start: 9,
        reach: 498,
        depth: 29,
        power: 1,
        poise: 1.1,
        stop: 1.5,
        push: 180,
        stun: 26,
        effect: 'hand_fire_aim',
      },
    ],
  },
  auto_gun: {
    duration: 25,
    movement: -10,
    hits: [
      {
        start: 5,
        reach: 362,
        depth: 27,
        power: 0.45,
        poise: 0.45,
        stop: 0.75,
        push: 20,
        stun: 14,
        effect: 'hand_fire_pair',
      },
      {
        start: 13,
        reach: 362,
        depth: 27,
        power: 0.55,
        poise: 0.55,
        stop: 1,
        push: 110,
        stun: 22,
        effect: 'hand_fire_pair',
      },
    ],
  },
};
const crushing: Record<'boxing_glove' | 'gauntlet', Action> = {
  boxing_glove: {
    duration: 23,
    movement: 340,
    hits: [
      {
        start: 5,
        reach: 132,
        depth: 30,
        power: 1,
        poise: 0.95,
        stop: 1.05,
        push: 150,
        stun: 21,
        effect: 'hand_mitt_step',
      },
    ],
  },
  gauntlet: {
    duration: 34,
    movement: 172,
    armor: [7, 14],
    hits: [
      {
        start: 13,
        reach: 156,
        depth: 40,
        power: 1.15,
        poise: 1.5,
        stop: 1.4,
        push: 207,
        stun: 29,
        effect: 'hand_brace_press',
      },
    ],
  },
};

const castingBasics: Partial<Record<WeaponSubType,Action>> = {
  rod:{duration:18,movement:0,hits:[
    {start:4,reach:315,depth:19,power:.86,poise:.70,stop:.65,push:12,stun:11,effect:'focus_wand'}]},
  staff:{duration:30,movement:0,hits:[
    {start:10,reach:215,depth:64,power:1.32,poise:1.24,stop:1.05,push:55,stun:19,effect:'focus_staff'}]},
  totem:{duration:32,movement:38,hits:[
    {start:12,reach:151,depth:54,power:1.46,poise:1.6,stop:1.4,push:80,stun:24,effect:'focus_totem'}]},
  cross:{duration:27,movement:20,hits:[
    {start:5,reach:91,depth:38,power:.43,poise:.5,stop:.72,push:10,stun:14,effect:'focus_cross_near'},
    {start:15,reach:157,depth:29,power:.73,poise:.87,stop:.94,push:42,stun:17,effect:'focus_cross_far'}]},
};

export function isCastingBeat(effect?:string) { return effect?.startsWith('focus_')===true; }

export function heldHandSkill(skill: SkillDefinition, sub: WeaponSubType, rules:WeaponRules=4): SkillDefinition {
  if (skill.id.startsWith('backstep_attack_') || skill.id.startsWith('air_z_') || skill.id.startsWith('dash_attack_') || skill.id.startsWith('air_basic_') || skill.id.startsWith('step_basic_')) {
    return skill;
  }
  if (skill.id === 'mechanic_a') {
    return {
      ...skill,
      timeline: {
        ...skill.timeline,
        hits: skill.timeline.hits.map((h) => ({ ...h, hitbox: { x: [12, 82], y: [-33, 33], z: [0, 61] } })),
      },
    };
  }
  let action: Action | undefined;
  const legacyGun = sub === 'revolver' || sub === 'auto_gun';
  const v36RangedGun =
    rules >= 36 &&
    (sub === 'revolver' || sub === 'auto_gun' || sub === 'hand_cannon' || sub === 'musket' || sub === 'bowgun');
  const gun = legacyGun || v36RangedGun;
  if (v36RangedGun && (skill.id === 'launcher_x' || skill.id === 'spitfire_x')) {
    action =
      sub === 'revolver' || sub === 'auto_gun'
        ? basics[sub]
        : v36RangedGunBasics[sub as 'hand_cannon' | 'musket' | 'bowgun'];
  } else if (legacyGun) {
    if (skill.id === 'rg_basic_shot' || skill.id === 'mechanic_x') action = basics[sub];
    else if (skill.id === 'rg_headshot') action = headshots[sub];
  } else if (sub === 'boxing_glove' || sub === 'gauntlet') {
    if (skill.id === 'st_basic_combo' || skill.id === 'grappler_x') action = basics[sub];
    else if (skill.id === 'st_crushing_fist') action = crushing[sub];
  }
  const casting = rules>=10 && skill.slotKey==='X' && skill.timeline.hits.length===1 && !skill.isGrab && !skill.buffEffect
    ? castingBasics[sub] : undefined;
  action ??= casting;
  if (!action) return skill;
  const base = skill.timeline.hits[0],
    last = action.hits[action.hits.length - 1];
  return {
    ...skill,
    scalingMode: casting && (sub==='rod' || sub==='staff') ? 'cast_speed' : 'attack_speed',
    allowsBasicCancelOutTicks: skill.allowsBasicCancelOutTicks ? [last.start, last.start + 5] : null,
    timeline: {
      ...skill.timeline,
      totalTicks: action.duration,
      dashVelocityX: action.movement,
      superArmorTicks: action.armor ?? skill.timeline.superArmorTicks,
      hits: action.hits.map((b) => ({
        ...base,
        activeTicks: [b.start, b.start + 2],
        hitbox: { x: [gun ? 15 : 5, b.reach], y: [-b.depth, b.depth],
          z: b.effect==='focus_totem' ? [0,56] : [gun ? 13 : 4, gun ? 106 : 94] },
        percentValue: Math.round(base.percentValue * b.power),
        fixedValue: Math.round(base.fixedValue * b.power),
        basePoiseDamage: base.basePoiseDamage * b.poise,
        hitstopMult: b.stop,
        hitstunTicks: b.stun,
        launch: { x: b.push, y: 0, z: 0 },
        vfxType: b.effect,
      })),
    },
  };
}

export function isHandBeat(effect?: string) {
  return effect?.startsWith('hand_') === true;
}
export function isSidearmShot(effect?: string) {
  return effect?.startsWith('hand_fire_') === true;
}

/** Emission is clocked by the attack timeline. An empty lane still fires, and a held frame cannot fire twice. */
export function emitSidearmShots(
  skill: SkillDefinition,
  sub: WeaponSubType,
  previous: number,
  raw: number,
  p: Vec3 & { facing: Facing },
  tick: number,
  events: CombatEvent[],
) {
  if (!isSidearmShot(skill.timeline.hits[0]?.vfxType)) return;
  skill.timeline.hits.forEach((h, i) => {
    if (previous < h.activeTicks[0] && raw >= h.activeTicks[0])
      events.push({
        type: 'weapon_discharge',
        tick,
        skillId: skill.id,
        weaponSubType: sub,
        vfxType: h.vfxType,
        hitIndex: i,
        x: p.x,
        y: p.y,
        z: p.z,
      });
  });
}

export function isDevicePlacement(id: string) {
  return id === 'mechanic_a' || id === 'mechanic_s';
}
export function firesHeldGun(skill: SkillDefinition) {
  if (skill.isGrab || skill.buffEffect || skill.id === 'rg_windmill' || skill.id === 'rg_double_gunhawk')
    return false;
  if (skill.id.startsWith('mechanic_')) return skill.slotKey === 'X';
  return !['launcher_z', 'spitfire_z', 'spitfire_a'].includes(skill.id);
}
