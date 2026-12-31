import { caption } from './displayNames';
// Berserker's first awakening. Drawing the blade reserves exactly one
// finisher. Only the smash is an attack. Its eruption outlives the pose.
import type { AABB3D, ActiveBuffInstance, ActionState, SkillDefinition, SkillHitEvent } from './types';
import type { SkillFormSpecV36, UnifiedFieldSpecV36 } from './skillPrimitives';

export const BLOOD_AWAKENING = 'bz_extreme_overkill';
export const BLOOD_BUFF = 'bz_carried_sword';
export const BLOOD_FIELD = 'bz_overkill_eruption';
export const BLOOD_IMPACT = 20;
export const BLOOD_PULSES = 27;
export const BLOOD_LIFETIME = 25 * 60;
export const BLOOD_MAX = 6;
export type BladeTier = 1 | 2 | 3;

export interface BloodReserve {
  units: number;
  lastTick?: number;
  lastGain?: number;
  base: number;
  bonus: number;
}
export interface BloodSlam {
  tier: BladeTier;
  power: number;
  area: number;
}

export const bloodTier=(units:number):BladeTier=>units>=BLOOD_MAX?3:units>=3?2:1;
export const bladeLabel=(units:number)=>'血气之剑 · '+bloodTier(units)+'阶 '+units+'/'+BLOOD_MAX;
export function prepareBloodSword(skill:SkillDefinition,form:SkillFormSpecV36|null) {
  const sec=form?.secondaryTrigger,old=form?.projectile;
  if(skill.id!==BLOOD_AWAKENING||!form||!old?.floatingArray||sec?.id!=='bz_overkill_slam'||!sec.followupHit)return;
  // Reserve the previous follow-up budget. Charging earns the part that
  // used to be delivered by ten independently homing projectiles.
  const base=sec.followupHit.fixedValue;
  const bonus=(old.floatingArray.perTargetMaxHitsAcrossArray??0)*old.perHitFixed;
  delete form.projectile;
  form.secondaryTrigger={
    id:sec.id,triggerKey:'same_slot',windowTicks:[24,BLOOD_LIFETIME],autoTriggerOnExpire:true,
    allowDuringOtherAction:false,maxTriggers:1,bindEntityKind:'none',effect:'blood_slam',
    blood:{units:0,base,bonus},vfxType:'blood_sword_lift',hudHintText:caption("绯狱血刃 · 下劈"),
  };
  skill.bloodSword=0;
  skill.buffEffect={id:BLOOD_BUFF,name:bladeLabel(0),durationSec:25,attackSpeedPct:15,moveSpeedPct:15};
  skill.scalingMode='fixed';
  skill.timeline={...skill.timeline,totalTicks:24,dashVelocityX:0,superArmorTicks:[1,22],invulnTicks:[1,17],hits:[]};
}

export function releaseBloodSword(reserve:BloodReserve,area:number):BloodSlam {
  const tier=bloodTier(reserve.units);
  return {tier,area:area*(1+.08*(tier-1)),power:reserve.base+Math.round(reserve.bonus*(tier-1)/2)};
}

type Fighter={
  state:ActionState;activeSkill:SkillDefinition|null;skillTick:number;skillRawTotalTicks:number;
  skillEffectiveTotalTicks:number;firedHitIndices:Set<number>;hasHitCurrentAction:boolean;
  x:number;y:number;z:number;vx:number;vy:number;vz:number;invulnTicks:number;
  buffs:ActiveBuffInstance[];
};

// Use the original skill identity for equipment and damage reporting. The
// second stroke has no new MP, cube, cooldown or awakening-link transaction.
export function beginBloodSlam(p:Fighter,base:SkillDefinition,slam:BloodSlam){
  const buff=p.buffs.findIndex(b=>b.id===BLOOD_BUFF);
  if(buff!==-1)p.buffs.splice(buff,1);
  const hit:SkillHitEvent={
    activeTicks:[BLOOD_IMPACT,BLOOD_IMPACT+1],sweep:true,
    hitbox:{x:[-86,326],y:[-135,135],z:[0,228]},
    damageMode:'physical_fixed',percentValue:0,fixedValue:Math.round(slam.power*.21),
    basePoiseDamage:26,hitstopMult:.86,hitstunTicks:85,launch:{x:0,y:0,z:0},
    statusInflict:{type:'immobilize',chance:1,basePower:0,durationTicks:85},
    vfxType:'awakening_blood_sword',
  };
  p.state='skill';
  p.activeSkill={...base,bloodSword:slam.tier,bloodSlam:slam,stagedSequence:true,
    formSpec:undefined,secondaryTrigger:undefined,buffEffect:null,scalingMode:'fixed',
    timeline:{...base.timeline,totalTicks:44,dashVelocityX:0,superArmorTicks:[1,39],
      invulnTicks:[1,32],hits:[hit]}};
  p.vx=p.vy=p.vz=p.z=0;
  p.invulnTicks=Math.max(p.invulnTicks,2);
  p.skillTick=0;
  p.skillRawTotalTicks=p.skillEffectiveTotalTicks=p.activeSkill.timeline.totalTicks;
  p.firedHitIndices.clear();
  p.hasHitCurrentAction=false;
}

// The point of impact may be clipped against a wall. Reuse the actual
// field's origin and footprint for the landing and every later pulse.
export function eruptionBounds({x,y,radiusPx:r}:{x:number;y:number;radiusPx:number}): AABB3D {
  return { xMin:x-r, xMax:x+r, yMin:y-r*.65, yMax:y+r*.65, zMin:0, zMax:228 };
}

// First contact + 27 separate field pulses. Preserve the entire budget,
// including the integral remainder, once even when the actor moves away.
export function bloodEruption(slam:BloodSlam):UnifiedFieldSpecV36 {
  const remaining=slam.power-Math.round(slam.power*.21);
  const each=Math.floor(remaining/BLOOD_PULSES),period=3;
  return {
    kind:'hazard_zone',shape:'circle',dedupeKey:BLOOD_FIELD,maxInstancesSameKind:1,
    radiusPx:206,spawnOffsetX:120,durationTicks:BLOOD_PULSES*period+2,
    initialDelayTicks:period,pulsePeriodTicks:period,clearOnRoomExit:true,
    element:null,damageMode:'physical_fixed',perPulsePercent:0,perPulseFixed:each,perPulsePoise:2,
    vfxType:'blood_pillar',lastPulse:{
      activeTicks:[0,1],hitbox:{x:[-206,206],y:[-135,135],z:[0,248]},
      damageMode:'physical_fixed',percentValue:0,fixedValue:remaining-each*(BLOOD_PULSES-1),
      basePoiseDamage:12,hitstopMult:.9,hitstunTicks:28,launch:{x:126,y:0,z:340},
      statusInflict:{type:'bleeding',chance:1,basePower:2050},vfxType:'awakening_blood_finale',
    },
  };
}
