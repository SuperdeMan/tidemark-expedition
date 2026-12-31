import {formChoices,shapeSkill} from './skillForms';
import {V36_EXORCIST_NAMES} from './v36Combat';
import { lookupSkillFormSpec } from './skillPrimitives';
import { applyCommandBindings, applyCommandBindingsV36, voyageCommands, type CommandBindings } from './commands';
import { isStudioTimeline } from './hitboxStudio';
import { projectClassSkillsForRules, type SkillDefinitionV36 } from './skillRoster';
import {
  CURRENT_WEAPON_RULES,
  type SkillStatusInflict,
  type StatusType,
  type WeaponRules,
} from './types';
import { resolveVoyagePackForRules } from './voyages';
import options from '@data/skills/signature-options.json';
import type { ClassSkillPack, SkillDefinition } from './types';
import { SkillDefinitionSchema } from './schema';

export { projectClassSkillsForRules };

// V34 (A-8): TS runtime clone layer for T0-Extended status & false-grab corrections.
// Zero mutation of shared JSON data; isolated WeakMap cache per canonical SkillDefinition;
// Hitbox Studio timelines always take priority.
const V34_SKILL_STATUS_CORRECTIONS: Readonly<Record<string, StatusType>> = {
  asura_d: 'freeze',
  witch_q: 'freeze',
  asura_f: 'burn',
  spitfire_h: 'burn',
  witch_e: 'electrocution',
};

const V34_FALSE_GRAB_VFX_CORRECTIONS: Readonly<Record<string, string>> = {
  brawler_s: 'charge_impact',
  battle_mage_s: 'sonic_burst',
  exorcist_s: 'ground_slam',
};

const v34CorrectedSkillCache = new WeakMap<SkillDefinition, SkillDefinition>();
const v34BaselinePackCache = new WeakMap<
  readonly SkillDefinition[],
  { sourceSnapshot: SkillDefinition[]; corrected: SkillDefinition[] }
>();

// V36 (WS-0 §1.2): Isolated TS runtime clone layer for V36 static skill corrections.
// Strictly separate WeakMap caches (`v36CorrectedSkillCache` & `v36BaselinePackCache`),
// zero mutation of historical JSON, Hitbox Studio timelines always take priority.
export interface V36SkillDataCorrectionSpec {
  readonly name?: string;
  readonly scalingMode?: SkillDefinition['scalingMode'];
  readonly isGrab?: boolean;
  readonly clearInvuln?: boolean;
  readonly replaceGrabVfx?: string;
  readonly buffIntBonus?: number;
  readonly buffMagCritPct?: number;
  /** Override existing hit.statusInflict.type on all hits that already have a statusInflict. */
  readonly statusType?: StatusType;
  /** Set explicit statusInflict on all hits. */
  readonly statusInflict?: SkillStatusInflict;
  /** Set explicit statusInflict on the last hit only. */
  readonly lastHitStatusInflict?: SkillStatusInflict;
  /** Set explicit statusInflict on the last N hits. */
  readonly lastNHitsStatusInflict?: { readonly count: number; readonly status: SkillStatusInflict };
  /** Clear hit.statusInflict to null on all hits. */
  readonly clearStatusInflict?: boolean;
  /** V36 full cast-local timeline replacement (e.g. remade Myriad Swords / Meteor Fall; never mutates JSON). */
  readonly timelineOverride?: SkillDefinition['timeline'];
}

export const V36_SKILL_DATA_CORRECTIONS: Readonly<Record<string, V36SkillDataCorrectionSpec>> = {
  // #2 Mechanic: mechanic_g intellect bonus
  mechanic_g: { buffIntBonus: 290 },

  // #6 Soul Bender: clean 7 raw / 6 runtime freeze contaminations (only soul_bender_d keeps freeze)
  soul_bender_f: { statusType: 'curse' },
  soul_bender_h: { statusInflict: { type: 'immobilize', chance: 1.0, basePower: 0 } },
  soul_bender_q: { statusType: 'curse' },
  soul_bender_w: { statusType: 'burn' },
  soul_bender_e: { statusType: 'curse' },
  soul_bender_r: { statusType: 'curse' },
  soul_bender_t: { statusType: 'curse' },

  // #7 Brawler: Brick Buster stun, Explosive Hook burn, Venom Mine Needle (Q) bleeding; Net (F) keeps net + poison
  brawler_s: { lastHitStatusInflict: { type: 'stun', chance: 0.85, basePower: 220 } },
  brawler_d: { statusInflict: { type: 'burn', chance: 0.85, basePower: 195 } },
  brawler_q: { statusInflict: { type: 'bleeding', chance: 0.85, basePower: 210 } },

  // #8 Spitfire: ground S electrocution; clear false freeze on f/q/w/e/r/t (d keeps freeze, h already V34 burn)
  spitfire_s: { statusInflict: { type: 'electrocution', chance: 0.78, basePower: 210 } },
  spitfire_f: { clearStatusInflict: true },
  spitfire_q: { clearStatusInflict: true },
  spitfire_w: { clearStatusInflict: true },
  spitfire_e: { statusType: 'burn' },
  spitfire_r: { statusType: 'electrocution' },
  spitfire_t: { clearStatusInflict: true },

  // #11 Exorcist: A display name dual-chakra morph, W unique rename to 无双击 (alt_toll stays on D)
  exorcist_a: { name: V36_EXORCIST_NAMES.exorcist_a },
  exorcist_w: { name: V36_EXORCIST_NAMES.exorcist_w },

  // #12 Demon Slayer: frozen standard-slot bleeding IDs & hit segments (F=灭, H=碎魔剑)
  ds_a: { statusInflict: { type: 'bleeding', chance: 0.45, basePower: 185 } },
  ds_s: { lastNHitsStatusInflict: { count: 2, status: { type: 'bleeding', chance: 0.55, basePower: 195 } } },
  ds_f: { lastHitStatusInflict: { type: 'bleeding', chance: 0.65, basePower: 210 } },
  ds_h: { statusInflict: { type: 'bleeding', chance: 0.75, basePower: 225 } },
  ds_e: { lastHitStatusInflict: { type: 'bleeding', chance: 0.8, basePower: 240 } },
  ds_w: { lastHitStatusInflict: { type: 'bleeding', chance: 0.85, basePower: 255 } },

  // #13 Rogue: rog_s non-grab (clear false invuln/grab VFX); rog_d/q/w true grab
  rog_s: { isGrab: false, clearInvuln: true, replaceGrabVfx: 'sonic_burst' },
  rog_d: { isGrab: true },
  rog_q: { isGrab: true },
  rog_w: { isGrab: true },

  // #14 Kunoichi: cast_speed scaling on kun_a..e + kun_g intellect bonus
  kun_a: { scalingMode: 'cast_speed' },
  kun_s: { scalingMode: 'cast_speed' },
  kun_d: { scalingMode: 'cast_speed' },
  kun_f: { scalingMode: 'cast_speed' },
  kun_g: { buffIntBonus: 185 },
  kun_h: { scalingMode: 'cast_speed' },
  kun_q: { scalingMode: 'cast_speed' },
  kun_w: { scalingMode: 'cast_speed' },
  kun_e: { scalingMode: 'cast_speed' },

  // Batch 0 Slice A · Weapon Master V36 remakes (never mutates weapon_master.json; rules <= 35 untouched)
  wm_awakening2_myriad_swords: {
    scalingMode: 'fixed',
    timelineOverride: {
      totalTicks: 34,
      superArmorTicks: [1, 34],
      invulnTicks: [1, 28],
      dashVelocityX: 0,
      hits: [
        {
          activeTicks: [12, 18],
          hitbox: { x: [-360, 520], y: [-190, 190], z: [0, 210] },
          damageMode: 'physical_percent',
          percentValue: 2200,
          fixedValue: 0,
          basePoiseDamage: 32,
          hitstopMult: 1.1,
          hitstunTicks: 30,
          launch: { x: 40, y: 0, z: 160 },
          statusInflict: { type: 'electrocution', chance: 0.85, basePower: 260 },
          vfxType: 'awakening_tempest',
        },
      ],
    },
  },
  wm_meteor_fall: {
    scalingMode: 'fixed',
    timelineOverride: {
      totalTicks: 56,
      superArmorTicks: [1, 56],
      invulnTicks: [1, 14],
      dashVelocityX: 0,
      hits: [
        {
          activeTicks: [43, 50],
          hitbox: { x: [-160, 360], y: [-150, 150], z: [0, 200] },
          damageMode: 'physical_percent',
          percentValue: 2580,
          fixedValue: 0,
          basePoiseDamage: 38,
          hitstopMult: 1.35,
          hitstunTicks: 32,
          launch: { x: 180, y: 0, z: 360 },
          statusInflict: null,
          vfxType: 'meteor_main_explosion',
        },
      ],
    },
  },
};

const v36CorrectedSkillCache = new WeakMap<SkillDefinition, SkillDefinition>();
const v36BaselinePackCache = new WeakMap<
  readonly SkillDefinition[],
  { sourceSnapshot: SkillDefinition[]; corrected: SkillDefinition[] }
>();

export function hasV36SkillDataCorrection(skill: SkillDefinition): boolean {
  return Object.hasOwn(V36_SKILL_DATA_CORRECTIONS, skill.id);
}

/**
 * V36 (WS-0 §1.2): Return a cached deep-cloned SkillDefinition with V36 data corrections
 * when `rules >= 36` and the skill has NOT been customized in Hitbox Studio.
 * Under `rules <= 35`, returns the original skill untouched (zero cross-version cache pollution).
 */
export function applyV36SkillDataCorrection(
  skill: SkillDefinition,
  rules: WeaponRules = CURRENT_WEAPON_RULES,
): SkillDefinition {
  if (rules < 36 || isStudioTimeline(skill) || !hasV36SkillDataCorrection(skill)) {
    return skill;
  }
  const cached = v36CorrectedSkillCache.get(skill);
  if (cached) return cached;

  const spec = V36_SKILL_DATA_CORRECTIONS[skill.id]!;
  if (spec.timelineOverride) {
    const ov = spec.timelineOverride;
    const next: SkillDefinition = {
      ...skill,
      ...(spec.name !== undefined ? { name: spec.name } : {}),
      ...(spec.scalingMode !== undefined ? { scalingMode: spec.scalingMode } : {}),
      command: [...skill.command],
      timeline: {
        totalTicks: ov.totalTicks,
        superArmorTicks: ov.superArmorTicks ? ([...ov.superArmorTicks] as [number, number]) : null,
        invulnTicks: ov.invulnTicks ? ([...ov.invulnTicks] as [number, number]) : null,
        dashVelocityX: ov.dashVelocityX,
        hits: ov.hits.map((h) => ({
          ...h,
          activeTicks: [...h.activeTicks] as [number, number],
          hitbox: {
            x: [...h.hitbox.x] as [number, number],
            y: [...h.hitbox.y] as [number, number],
            z: [...h.hitbox.z] as [number, number],
          },
          launch: { ...h.launch },
          statusInflict: h.statusInflict ? { ...h.statusInflict } : null,
        })),
      },
    };
    v36CorrectedSkillCache.set(skill, next);
    v36CorrectedSkillCache.set(next, next);
    return next;
  }
  const totalHits = skill.timeline.hits.length;
  const clonedHits = skill.timeline.hits.map((h, idx) => {
    let nextStatus = h.statusInflict ? { ...h.statusInflict } : null;
    if (spec.clearStatusInflict) {
      nextStatus = null;
    } else if (spec.statusInflict) {
      nextStatus = { ...spec.statusInflict };
    } else if (spec.lastHitStatusInflict) {
      if (idx === totalHits - 1) nextStatus = { ...spec.lastHitStatusInflict };
    } else if (spec.lastNHitsStatusInflict) {
      if (idx >= Math.max(0, totalHits - spec.lastNHitsStatusInflict.count)) {
        nextStatus = { ...spec.lastNHitsStatusInflict.status };
      }
    } else if (spec.statusType && nextStatus) {
      nextStatus = { ...nextStatus, type: spec.statusType };
    }

    const nextVfx =
      spec.replaceGrabVfx && h.vfxType === 'grab_wave' ? spec.replaceGrabVfx : h.vfxType;

    return {
      ...h,
      activeTicks: [...h.activeTicks] as [number, number],
      hitbox: {
        x: [...h.hitbox.x] as [number, number],
        y: [...h.hitbox.y] as [number, number],
        z: [...h.hitbox.z] as [number, number],
      },
      launch: { ...h.launch },
      statusInflict: nextStatus,
      vfxType: nextVfx,
    };
  });

  const nextBuff =
    skill.buffEffect && (spec.buffIntBonus !== undefined || spec.buffMagCritPct !== undefined)
      ? {
          ...skill.buffEffect,
          ...(spec.buffIntBonus !== undefined ? { intBonus: spec.buffIntBonus } : {}),
          ...(spec.buffMagCritPct !== undefined ? { magCritPct: spec.buffMagCritPct } : {}),
        }
      : skill.buffEffect;

  const next: SkillDefinition = {
    ...skill,
    ...(spec.name !== undefined ? { name: spec.name } : {}),
    ...(spec.scalingMode !== undefined ? { scalingMode: spec.scalingMode } : {}),
    ...(spec.isGrab !== undefined
      ? {
          isGrab: spec.isGrab,
          ...(spec.isGrab ? {} : { warpGrabRangePx: undefined }),
        }
      : {}),
    command: [...skill.command],
    buffEffect: nextBuff,
    timeline: {
      ...skill.timeline,
      superArmorTicks: skill.timeline.superArmorTicks
        ? ([...skill.timeline.superArmorTicks] as [number, number])
        : null,
      invulnTicks: spec.clearInvuln
        ? null
        : skill.timeline.invulnTicks
          ? ([...skill.timeline.invulnTicks] as [number, number])
          : null,
      hits: clonedHits,
    },
  };

  v36CorrectedSkillCache.set(skill, next);
  v36CorrectedSkillCache.set(next, next);
  return next;
}

export function hasV34SkillDataCorrection(skill: SkillDefinition): boolean {
  return (
    skill.id in V34_SKILL_STATUS_CORRECTIONS ||
    skill.id in V34_FALSE_GRAB_VFX_CORRECTIONS
  );
}

/**
 * V34 (A-8): Return a cached deep-cloned SkillDefinition with V34 status/false-grab corrections
 * when `rules >= 34` and the skill has NOT been customized in Hitbox Studio.
 * Under `rules <= 33`, returns the original skill untouched (zero cross-version cache pollution).
 */
export function applyV34SkillDataCorrection(
  skill: SkillDefinition,
  rules: WeaponRules = CURRENT_WEAPON_RULES
): SkillDefinition {
  if (rules < 34 || isStudioTimeline(skill) || !hasV34SkillDataCorrection(skill)) {
    return skill;
  }
  const cached = v34CorrectedSkillCache.get(skill);
  if (cached) return cached;

  const statusOverride = V34_SKILL_STATUS_CORRECTIONS[skill.id];
  const falseGrabVfx = V34_FALSE_GRAB_VFX_CORRECTIONS[skill.id];

  const clonedHits = skill.timeline.hits.map((h) => ({
    ...h,
    activeTicks: [...h.activeTicks] as [number, number],
    hitbox: {
      x: [...h.hitbox.x] as [number, number],
      y: [...h.hitbox.y] as [number, number],
      z: [...h.hitbox.z] as [number, number],
    },
    launch: { ...h.launch },
    statusInflict: h.statusInflict
      ? {
          ...h.statusInflict,
          type: statusOverride ?? h.statusInflict.type,
        }
      : null,
    vfxType: falseGrabVfx && h.vfxType === 'grab_wave' ? falseGrabVfx : h.vfxType,
  }));

  const next: SkillDefinition = {
    ...skill,
    command: [...skill.command],
    ...(falseGrabVfx ? { isGrab: false, warpGrabRangePx: undefined } : {}),
    timeline: {
      ...skill.timeline,
      superArmorTicks: skill.timeline.superArmorTicks
        ? ([...skill.timeline.superArmorTicks] as [number, number])
        : null,
      invulnTicks: falseGrabVfx
        ? null
        : skill.timeline.invulnTicks
          ? ([...skill.timeline.invulnTicks] as [number, number])
          : null,
      hits: clonedHits,
    },
  };

  v34CorrectedSkillCache.set(skill, next);
  v34CorrectedSkillCache.set(next, next);
  return next;
}

type Option = (typeof options.techniques)[number];
function alternative(option:Option):SkillDefinition {
  const {id,slot,level,start,gap,beats,title,refId,reach,depth,motion,lift,effect,status,damageMode}=option;
  const last=start+(beats-1)*gap;
  const total=last+17;
  const power=level*52/beats;
  const hits=Array.from({length:beats},(_,i)=>{
    const enter=start+i*gap,final=i===beats-1;
    const draw=['alt_wellhook','alt_undertow','alt_converge'].includes(id);
    const returning=effect==='cherry_slash' || effect==='wind_crescent';
    return {
      activeTicks:[enter,enter+3],
      hitbox:{x:[returning?-reach*.6:draw?-56:2,reach],y:[-depth,depth],z:[0,final?152:102]},
      damageMode,percentValue:Math.round(power),fixedValue:Math.round(power*3.2),
      basePoiseDamage:Math.round((level+12)/beats),hitstopMult:final?1.25:.62,hitstunTicks:final?23:12,
      launch:{x:final?88:draw?-124:8,y:0,z:final?lift:0},vfxType:effect,
      statusInflict:status&&final?{type:status,chance:1,basePower:270}:null,
    };
  });
  return SkillDefinitionSchema.parse({
    id,name:title,canonicalRefId:refId,slotKey:slot,unlockLevel:level,spCost:35,cubeCost:1,mpCostBase:97,
    cooldownSec:level>=45?19:13,command:[],scalingMode:damageMode.startsWith('physical')?'attack_speed':'cast_speed',
    isBasicTraining:false,cancelFromBasicWindowTicks:[4,15],allowsBasicCancelOutTicks:null,isGrab:false,
    weaponStyleNote:'课题技 · '+option.referenceName,
    buffEffect:id==='alt_lifeair'?{id,name:title,durationSec:7,moveSpeedPct:18,skillAttackPct:7}:null,
    timeline:{totalTicks:total,superArmorTicks:id==='alt_breakline'||effect==='seismic_slam'?[1,last+4]:null,
      invulnTicks:id==='alt_ashdecoy'?[0,14]:null,dashVelocityX:motion,hits},
  });
}

export const techniques=options.techniques.map(item=>({...item,skill:alternative(item)}));
export const optionById=new Map(techniques.map(item=>[item.id,item]));
const byJob=new Map<string,typeof techniques>();
for(const item of techniques) {
  const list=byJob.get(item.job)??[];list.push(item);byJob.set(item.job,list);
}

// The selectable form owns its hit windows, movement, range and damage. Reusing
// the default channel, field, grab or projectile would discard those windows,
// or apply its damage a second time. Keep explicitly authored morphs (triple
// slash), air eligibility and non-damaging shadow recorders intact.
function applySelectedTimeline(skill: SkillDefinition, job: ClassSkillPack['classId']): SkillDefinition {
  if (!skill.formId || isStudioTimeline(skill)) return skill;
  const base = lookupSkillFormSpec(skill, job, 36);
  if (!base || base.morphs?.some(m => m.whenFormId === skill.formId)) return skill;
  if (skill.formId === 'drop_cover' && base.field) {
    return { ...skill, formSpec: { ...base, field: { ...base.field, durationTicks: 240 } } };
  }
  if (!base.delegation?.replacesStaticHits && !base.field) return skill;
  if (base.field?.kind === 'shadow_recorder') return skill;
  return {
    ...skill,
    isGrab: false,
    formSpec: { delegation: {
      ...base.delegation, tier: base.delegation?.tier ?? 'P2', replacesStaticHits: false,
      replacesLegacyCharge: true, replacesLegacyRepeat: true,
    } },
  };
}

const noExtensions: readonly SkillDefinitionV36[] = [];

export function selectedSkills(
  pack: ClassSkillPack,
  selected: readonly string[] | undefined,
  rules: WeaponRules = CURRENT_WEAPON_RULES,
  bindings?: CommandBindings,
  v36Extensions?: readonly SkillDefinitionV36[],
  updatedSkills = true,
) {
  const effectivePack = rules >= 36 ? resolveVoyagePackForRules(pack, rules) : pack;
  // A lesson may omit extension skills. Its core names and commands must
  // still be projected with the same corrections as the combat roster.
  const baseSkills = rules >= 36
    ? (projectClassSkillsForRules(pack, v36Extensions ?? noExtensions, rules) as SkillDefinition[])
    : effectivePack.skills;
  const list=byJob.get(effectivePack.classId);
  const variants=selected?.length ? list?.filter(item=>selected.includes(item.id)) : undefined;
  const voyage = rules>=15 && baseSkills[0]?.id.startsWith('voy_');
  const choice=rules>=18 && selected?.length ? formChoices[effectivePack.classId] : undefined;
  const form=choice && rules>=(choice.since??18) ? choice.options.find(f=>selected?.includes(f.id)) : undefined;
  const hasV34Fixes = rules>=34 && baseSkills.some(s=>hasV34SkillDataCorrection(s));
  const hasV36Fixes = rules>=36 && baseSkills.some(s=>hasV36SkillDataCorrection(s));
  if (!voyage && !variants?.length && !bindings && !form) {
    if (rules >= 36) {
      if (!hasV34Fixes && !hasV36Fixes) return baseSkills;
      const cached36 = v36BaselinePackCache.get(baseSkills);
      if (
        cached36 &&
        cached36.sourceSnapshot.length === baseSkills.length &&
        cached36.sourceSnapshot.every((s, i) => s === baseSkills[i])
      ) {
        return cached36.corrected;
      }
      const corrected36 = baseSkills.map(skill =>
        applyV36SkillDataCorrection(applyV34SkillDataCorrection(skill, rules), rules),
      );
      v36BaselinePackCache.set(baseSkills, { sourceSnapshot: [...baseSkills], corrected: corrected36 });
      return corrected36;
    }
    if (!hasV34Fixes) return baseSkills;
    const cached = v34BaselinePackCache.get(baseSkills);
    if (
      cached &&
      cached.sourceSnapshot.length === baseSkills.length &&
      cached.sourceSnapshot.every((s, i) => s === baseSkills[i])
    ) {
      return cached.corrected;
    }
    const corrected = baseSkills.map(skill => applyV34SkillDataCorrection(skill, rules));
    v34BaselinePackCache.set(baseSkills, { sourceSnapshot: [...baseSkills], corrected });
    return corrected;
  }
  const skills=baseSkills.map(skill=>{
    if(rules>=34)skill=applyV34SkillDataCorrection(skill,rules);
    if(rules>=36)skill=applyV36SkillDataCorrection(skill,rules);
    if (form && skill.id === choice?.skill) {
      skill = shapeSkill(skill, form);
      if (rules >= 36 && updatedSkills) skill = applySelectedTimeline(skill, effectivePack.classId);
    }
    const isCore14 = (skill.skillOrigin ?? 'core14') === 'core14';
    const replacement=isCore14 ? variants?.find(item=>item.slot===skill.slotKey)?.skill : undefined;
    if (rules<15) return replacement ?? skill;
    if (replacement) return {...replacement,command:skill.command};
    const command=voyage && isCore14 && voyageCommands[skill.slotKey];
    return command ? {...skill,command} : skill;
  });
  if (rules >= 36) {
    return applyCommandBindingsV36(skills, effectivePack.classId, bindings, rules);
  }
  return rules>=15 ? applyCommandBindings(skills,effectivePack.classId,bindings) : skills;
}
export function toggleTechnique(selected:readonly string[],id:string) {
  const choice=Object.values(formChoices).find(c=>c.options.some(f=>f.id===id));
  if(choice) {
    const rest=selected.filter(value=>!choice.options.some(f=>f.id===value));
    return selected.includes(id)?rest:[...rest,id];
  }
  const entry=optionById.get(id);
  if(!entry)return [...selected];
  const rest=selected.filter(candidate=>{
    const prior=optionById.get(candidate);
    return !prior || prior.job!==entry.job || prior.slot!==entry.slot;
  });
  return selected.includes(id)?rest:[...rest,id];
}
