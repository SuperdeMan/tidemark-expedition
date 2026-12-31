import type { SkillModifierPatch } from './skillModifierPipeline';
import type { SkillFormSpecV36 } from './skillPrimitives';
import type { SkillDefinition } from './types';

/** Resolve generic milestones from the shape that actually attacks. Several
 * original channels are now movable fields or ordinary hit timelines. */
export function genericTpPatch(skill:SkillDefinition, form:SkillFormSpecV36|null, level:3|5):SkillModifierPatch {
  if(level===3){
    if(form?.grabSeq)return {areaScaleMult:1.15,
      grabSeq:{shockwaveRadiusPx:Math.round((form.grabSeq.shockwaveRadiusPx??110)*1.25)}};
    if(form?.projectile?.chainCount!==undefined)return {chainCountDelta:1,areaScaleMult:1.12};
    if(form?.field)return {fieldMaxInstancesDelta:1,areaScaleMult:1.12};
    return {areaScaleMult:1.15};
  }
  if(form?.charge)return {chargeTicksMult:.72};
  if(form?.channel)return {channel:{tapSpeedupCap:Number(((form.channel.tapSpeedupCap??1.6)+.35).toFixed(2))}};
  if(form?.projectile?.fallingBarrage)return {barrageWavesDelta:1};
  const field=form?.field;
  if(field){
    // 雷鸣千军破 has a single delayed explosion. Extending the original
    // field would repeat the entire combined blast, especially on a mace.
    if(skill.id==='sm_q'&&field.initialDelayTicks!==undefined)return {cooldownMult:.92};
    const durationTicks=Math.round(field.durationTicks*1.25);
    if(field.dedupeKey==='spitfire_sensor_arc'&&field.initialDelayTicks){
      // Extend the armed phase only. The sensor still fires three bursts.
      return {field:{durationTicks,initialDelayTicks:field.initialDelayTicks+durationTicks-field.durationTicks}};
    }
    return {field:{durationTicks}};
  }
  return {cooldownMult:.92};
}

/** Adapt the two named TP bonuses that moved to authored timeline strikes.
 * Both compilers pass a cast-local copy. A duration on its own is never a
 * field definition. Keep the number and damage of the authored beats. */
export function applyTimelineTp(skill:SkillDefinition, form:SkillFormSpecV36|null,
  patch:SkillModifierPatch):SkillModifierPatch {
  const t=skill.timeline;
  if(skill.id==='bz_outrage_break' && patch.field?.durationTicks && !form?.field){
    const first=t.hits[2]?.activeTicks[0];
    if(first!==undefined)for(const hit of t.hits.slice(2)){
      const [from,to]=hit.activeTicks;
      const offset=Math.round((from-first)*.25);
      hit.activeTicks=[from+offset,to+offset];
    }
    return {...patch,field:undefined};
  }
  if(skill.id==='kun_a'&&patch.chargeTicksMult&&!form?.charge&&t.hits.length){
    const first=t.hits[0]!.activeTicks[0];
    const saved=Math.max(0,first-Math.max(1,Math.round(first*patch.chargeTicksMult)));
    for(const h of t.hits)h.activeTicks=[h.activeTicks[0]-saved,h.activeTicks[1]-saved];
    t.totalTicks-=saved;
  }
  return patch;
}

/** OV02 replaces the entire eruption after TP. Spread its five equal pulses
 * over the extended duration without adding a sixth full-strength strike. */
export function extendBloodPillar(form:SkillFormSpecV36|null,duration:number|undefined){
  const f=form?.field;
  if(!duration||f?.dedupeKey!=='ov02_bz_blood_pillar')return;
  f.durationTicks=duration;
  f.pulsePeriodTicks=Math.round(duration/5);
}
