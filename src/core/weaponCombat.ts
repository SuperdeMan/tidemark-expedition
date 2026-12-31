import { isDerivedBasicSkill } from './basicActions';
import { applyStatusEffect } from './damage';
import { heldHandSkill } from './handCombat';
import { isStudioTimeline } from './hitboxStudio';
import {deviceOnly} from './fieldDevices';
import {skillRhythm} from './skillRhythm';
import {awakeningFlow} from './awakeningFlow';
import { RelicChain } from './relics';
import { legacyPowerKick } from './gatherKick';
import { legacyTempest } from './tempest';
import { legacyGauntlet } from './giantGauntlet';
import type { WeaponRules } from './types';
import type { SeededPRNG } from './rng';
import type {
  ActiveStatusInstance,
  CombatEvent,
  RaceTag,
  SkillDefinition,
  SkillHitEvent,
  SkillStatusInflict,
  WeaponSubType,
} from './types';

export const TERRANITE = {
  id: 'm2_wpn_terranite_zanbato_55',
  buff: 'terranite_rush',
  chance: 0.1,
  baseSpeed: 5,
  rushSpeed: 12,
  defenseReduction: 0.1,
  duration: 480,
} as const;

export const METEOR_FLIGHT = 14;
interface Meteor {
  x: number;
  y: number;
  landAt: number;
  damage: number;
  level: number;
  independentAtk: number;
  stat: number;
}

/** Weapon procs run on the simulation clock. Only the initial contact rolls the chance. */
export class WeaponMeteors {
  private pending: Meteor[] = [];

  roll(
    chance: number,
    rng: SeededPRNG,
    tick: number,
    events: CombatEvent[],
    target: { x: number; y: number },
    mainDamage: number,
    level: number,
    independentAtk: number,
    stat: number,
  ) {
    if (!rng.chance(chance)) return;
    const { x, y } = target;
    this.pending.push({
      x,
      y,
      landAt: tick + METEOR_FLIGHT,
      damage: Math.max(1, Math.floor(mainDamage * 0.42)),
      level,
      independentAtk,
      stat,
    });
    events.push({ type: 'meteor_proc', tick, x, y });
  }

  step(tick: number, events: CombatEvent[], land: (meteor: Meteor) => number) {
    while (this.pending.length && this.pending[0].landAt <= tick) {
      const meteor = this.pending.shift()!;
      events.push({ type: 'meteor_impact', tick, x: meteor.x, y: meteor.y, value: land(meteor) });
    }
  }

  clear() {
    this.pending.length = 0;
  }
}

export function withinMeteor(
  m: Meteor,
  e: { x: number; y: number; z: number; hp: number; invulnTicks: number },
) {
  return (
    e.hp > 0 && e.invulnTicks <= 0 && e.z < 155 && ((e.x - m.x) / 84) ** 2 + ((e.y - m.y) / 38) ** 2 <= 1
  );
}

export function igniteMeteor(
  m: Meteor,
  statuses: ActiveStatusInstance[],
  level: number,
  resist: number,
  race: RaceTag,
  anchored: boolean,
  groggy: boolean,
  rng: SeededPRNG,
  skipEmbeddedShatter = false,
) {
  return applyStatusEffect(
    statuses,
    {
      type: 'burn',
      baseChance: 1,
      basePower: 950,
      statusLevel: m.level,
      targetLevel: level,
      targetStatusResist: resist,
      targetRace: race,
      targetAnchored: anchored,
      targetIsGroggy: groggy,
      indepAtk: m.independentAtk,
      mainStat: m.stat,
      skipEmbeddedShatter,
    },
    rng,
  );
}

export type SwordForm = 'short_sword' | 'katana' | 'lightsabre' | 'zanbato' | 'bludgeon';
export function isSwordForm(sub: WeaponSubType): sub is SwordForm {
  return (
    sub === 'short_sword' ||
    sub === 'katana' ||
    sub === 'lightsabre' ||
    sub === 'zanbato' ||
    sub === 'bludgeon'
  );
}

const normalAttacks = {
  short_sword: { duration: 20, active: [4, 7], reach: 92, depth: 22, height: 76, step: 72 },
  katana: { duration: 24, active: [7, 10], reach: 125, depth: 32, height: 94, step: 54 },
  lightsabre: { duration: 19, active: [4, 7], reach: 112, depth: 25, height: 106, step: 62 },
  zanbato: { duration: 34, active: [12, 17], reach: 143, depth: 36, height: 113, step: 28 },
  bludgeon: { duration: 30, active: [10, 14], reach: 103, depth: 39, height: 83, step: 27 },
} satisfies Record<
  SwordForm,
  { duration: number; active: [number, number]; reach: number; depth: number; height: number; step: number }
>;

/** Preserve the skill ID and damage contract for basic training, cancels, telemetry and replay. */
export function heldSwordSkill(
  skill: SkillDefinition,
  sub: WeaponSubType,
  rules: WeaponRules,
): SkillDefinition {
  if (!isSwordForm(sub) || rules === 1 || (rules === 2 && sub === 'bludgeon')) return skill;
  if (rules >= 12 && (skill.id==='wm_draw_sword' || skill.id==='wm_illusion_sword_dance'))
    return swordPerformance(skill,sub);
  if (skill.id === 'wm_sst' && rules >= 3) return bladeTechnique(skill, sub);
  if (skill.id !== 'wm_basic_combo') return skill;
  const form = normalAttacks[sub],
    hit = skill.timeline.hits[0];
  return {
    ...skill,
    allowsBasicCancelOutTicks: [form.active[0], form.active[1] + 4],
    timeline: {
      ...skill.timeline,
      totalTicks: form.duration,
      dashVelocityX: form.step,
      hits: [
        {
          ...hit,
          activeTicks: form.active,
          hitbox: { x: [7, form.reach], y: [-form.depth, form.depth], z: [5, form.height] },
        },
      ],
    },
  };
}

// Release and contact use the same clock in both modes. Split the existing
// attack/poise budget, including uneven remainders, instead of multiplying it.
const swordCadences:Record<SwordForm,{draw:number[];dance:number[];waves:number[];reach:number}>={
  lightsabre:{draw:[11,19],dance:[6,10,14,18,22,26,30,34],waves:[43,48],reach:392},
  katana:{draw:[12,17,22],dance:[7,12,17,22,27,32,37],waves:[46],reach:364},
  short_sword:{draw:[13,21],dance:[7,13,19,25,31],waves:[39,44,49],reach:446},
  zanbato:{draw:[19],dance:[10,19,28,37],waves:[49],reach:353},
  bludgeon:{draw:[16,23],dance:[9,16,23,30,37],waves:[47],reach:292},
};
function swordPerformance(skill:SkillDefinition,sub:SwordForm):SkillDefinition {
  const draw=skill.id==='wm_draw_sword',timeline=skill.timeline,source=timeline.hits;
  // Hand-edited frame studio timelines take precedence over the preset.
  if(isStudioTimeline(skill) || source.length!==(draw?1:4) || source[0]?.vfxType!==(draw?'draw_sword_ring':'isd_flurry') ||
    timeline.totalTicks!==(draw?42:66) || source.some((beat,i)=>beat.activeTicks[0]!== (draw?14:[8,18,28,42][i])))return skill;
  const score=swordCadences[sub],beats=draw?score.draw:[...score.dance,...score.waves];
  const power=source.reduce((sum,h)=>sum+h.percentValue,0),poise=source.reduce((sum,h)=>sum+h.basePoiseDamage,0);
  function fraction(n:number) {
    if(!n || n===beats.length)return n ? 1 : 0;
    if(draw)return .72+.28*(n-1)/(beats.length-1);
    if(n<=score.dance.length)return .5*n/score.dance.length;
    return .5+.5*(n-score.dance.length)/score.waves.length;
  }
  const share=(total:number,i:number)=>Math.round(total*fraction(i+1))-Math.round(total*fraction(i));
  const hits=beats.map((start,i):SkillHitEvent=>{
    const last=i===beats.length-1,wind=!draw&&i>=score.dance.length;
    const ref=source[last||wind?source.length-1:0];
    const original=ref.hitbox;
    let hitbox=original;
    if(draw&&i>0){
      if(sub==='short_sword')hitbox={...original,x:[0,score.reach]};
      else if(sub==='bludgeon')hitbox={...original,z:[0,80]};
    } else if(wind){
      hitbox={...original,x:[-8,score.reach]};
    }else if(!draw){
      hitbox={...original,x:[-15,sub==='zanbato'?204:sub==='short_sword'?144:171]};
    }
    return {...ref,hitbox,activeTicks:[start,start+(last?4:2)],percentValue:share(power,i),
      basePoiseDamage:share(poise,i),hitstopMult:last?ref.hitstopMult:draw?.67:wind?.42:.31,
      launch:last?ref.launch:{x:0,y:0,z:0},statusInflict:last?ref.statusInflict:null,
      vfxType:draw?(i===0?'draw_sword_ring':'draw_sword_flash'):wind?'isd_wave_finale':'isd_flurry'};
  });
  return {...skill,timeline:{...timeline,dashVelocityX:0,hits}};
}

export function heldWeaponSkill(skill:SkillDefinition,sub:WeaponSubType,rules:WeaponRules):SkillDefinition {
  if(isDerivedBasicSkill(skill))return skill;
  if(rules>=13)skill=awakeningFlow(skillRhythm(skill,rules),rules);
  if(rules>=13 && deviceOnly(skill.id) && !isStudioTimeline(skill))
    return {...skill,timeline:{...skill.timeline,hits:[]}};
  if (rules < 8 && skill.id==='wm_storm_tempest') return legacyTempest(skill);
  if (rules < 8 && skill.id==='mechanic_r') return legacyGauntlet(skill);
  if (rules < 7 && skill.id === 'st_awakening_power_kick') return legacyPowerKick(skill);
  if(rules>=4 && !isSwordForm(sub))return heldHandSkill(skill,sub,rules);
  return heldSwordSkill(skill,sub,rules);
}

interface TechniqueBeat {
  active: [number, number];
  reach: number;
  depth: number;
  height: number;
  power: number;
  poise: number;
  stop: number;
  lift: number;
  effect: string;
  status?: SkillStatusInflict;
}
interface Technique {
  ticks: number;
  step: number;
  armor: [number, number] | null;
  beats: TechniqueBeat[];
}
const techniques: Record<SwordForm, Technique> = {
  short_sword: {
    ticks: 29,
    step: 48,
    armor: null,
    beats: [
      {
        active: [4, 7],
        reach: 96,
        depth: 22,
        height: 83,
        power: 270,
        poise: 5,
        stop: 0.75,
        lift: 0,
        effect: 'form_point',
      },
      {
        active: [15, 19],
        reach: 234,
        depth: 34,
        height: 104,
        power: 410,
        poise: 8,
        stop: 0.78,
        lift: 75,
        effect: 'form_wave',
      },
    ],
  },
  katana: {
    ticks: 31,
    step: 77,
    armor: null,
    beats: [
      {
        active: [6, 9],
        reach: 122,
        depth: 29,
        height: 89,
        power: 300,
        poise: 6,
        stop: 0.85,
        lift: 60,
        effect: 'form_draw',
      },
      {
        active: [17, 21],
        reach: 127,
        depth: 32,
        height: 132,
        power: 380,
        poise: 8,
        stop: 1,
        lift: 270,
        effect: 'form_rise',
        status: { type: 'bleeding', chance: 0.75, basePower: 560 },
      },
    ],
  },
  lightsabre: {
    ticks: 32,
    step: 76,
    armor: null,
    beats: [
      {
        active: [3, 5],
        reach: 105,
        depth: 26,
        height: 100,
        power: 145,
        poise: 3,
        stop: 0.6,
        lift: 0,
        effect: 'form_glint',
      },
      {
        active: [9, 11],
        reach: 109,
        depth: 26,
        height: 92,
        power: 150,
        poise: 3,
        stop: 0.6,
        lift: 0,
        effect: 'form_cross',
      },
      {
        active: [16, 18],
        reach: 110,
        depth: 27,
        height: 109,
        power: 165,
        poise: 4,
        stop: 0.65,
        lift: 0,
        effect: 'form_glint',
      },
      {
        active: [23, 26],
        reach: 118,
        depth: 28,
        height: 112,
        power: 220,
        poise: 5,
        stop: 0.8,
        lift: 90,
        effect: 'form_cross',
        status: { type: 'electrocution', chance: 0.75, basePower: 650 },
      },
    ],
  },
  zanbato: {
    ticks: 44,
    step: 32,
    armor: [5, 17],
    beats: [
      {
        active: [13, 17],
        reach: 146,
        depth: 38,
        height: 101,
        power: 400,
        poise: 8,
        stop: 1.05,
        lift: 45,
        effect: 'form_wheel',
      },
      {
        active: [27, 31],
        reach: 155,
        depth: 43,
        height: 111,
        power: 484,
        poise: 11,
        stop: 1.18,
        lift: 110,
        effect: 'form_fall',
      },
    ],
  },
  bludgeon: {
    ticks: 37,
    step: 36,
    armor: [7, 13],
    beats: [
      {
        active: [9, 13],
        reach: 97,
        depth: 32,
        height: 85,
        power: 280,
        poise: 9,
        stop: 0.95,
        lift: 0,
        effect: 'form_knock',
      },
      {
        active: [23, 27],
        reach: 133,
        depth: 45,
        height: 92,
        power: 400,
        poise: 12,
        stop: 1.12,
        lift: 0,
        effect: 'form_quake',
        status: { type: 'stun', chance: 0.8, basePower: 0 },
      },
    ],
  },
};

function bladeTechnique(skill: SkillDefinition, sub: SwordForm): SkillDefinition {
  const form = techniques[sub],
    last = form.beats[form.beats.length - 1];
  const hits: SkillHitEvent[] = form.beats.map((b) => ({
    ...skill.timeline.hits[0],
    activeTicks: b.active,
    hitbox: { x: [5, b.reach], y: [-b.depth, b.depth], z: [0, b.height] },
    percentValue: b.power,
    basePoiseDamage: b.poise,
    hitstopMult: b.stop,
    launch: { x: b.lift ? 52 : 14, y: 0, z: b.lift },
    statusInflict: b.status ?? null,
    vfxType: b.effect,
  }));
  return {
    ...skill,
    allowsBasicCancelOutTicks: [last.active[0], last.active[1] + 3],
    timeline: {
      ...skill.timeline,
      totalTicks: form.ticks,
      dashVelocityX: form.step,
      superArmorTicks: form.armor,
      hits,
    },
  };
}

export const DAYCHORD = 'epic_wpn_daychord_85',
  TIDESCRIPT = 'epic_wpn_tidescript_85';
export const GLACIER_CATALOG = 'unique_wpn_glacier_55',
  GLACIER_CAMPAIGN = 'm2_wpn_glacier_zanbato_50';

/** Only confirmed primary hit events enter this tracker. A jump, whiff or white-damage line cannot charge it. */
export class EpicBladeContact {
  private readonly relic = new RelicChain();
  private charge = 0;
  private markedTarget: number | null = null;
  private markEnds = 0;
  get charges() {
    return this.charge;
  }
  marked(tick: number) {
    return tick <= this.markEnds ? this.markedTarget : null;
  }
  clear() {
    this.relic.clear();
    this.charge = 0;
    this.markedTarget = null;
    this.markEnds = 0;
  }
  hit(
    id: string | undefined,
    slot: string,
    target: number,
    tick: number,
    rng: SeededPRNG,
    iceChance: number,
    finalMulti=false,
    bleeding=false,
  ) {
    if (id?.startsWith('relic_')) return this.relic.contact(id,slot,target,tick,finalMulti,bleeding);
    if ((id === GLACIER_CATALOG || id === GLACIER_CAMPAIGN) && rng.chance(iceChance))
      return { effect: 'glacier_fracture' as const, ratio: 0.18, label: '冰河 · 寒刺合击' };
    if (id === 'm2_epic_apophis_55')
      return { effect: 'violet_rift' as const, ratio: 0, label: '魔剑 · 暗蚀' };
    if (id === DAYCHORD) {
      if (++this.charge < 3) return;
      this.charge = 0;
      return { effect: 'daychord_pulse' as const, ratio: 0.36, label: '昼弦 · 折光' };
    }
    if (id !== TIDESCRIPT) return;
    if (slot === 'X') {
      this.markedTarget = target;
      this.markEnds = tick + 90;
      return { effect: 'tide_mark' as const, ratio: 0, label: '潮签 · 留印' };
    }
    if (this.markedTarget !== target || tick > this.markEnds) return;
    this.markedTarget = null;
    return { effect: 'tide_return' as const, ratio: 0.42, label: '潮签 · 回斩' };
  }
}
