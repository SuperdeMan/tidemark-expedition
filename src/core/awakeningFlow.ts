import type {ActiveBuffInstance,SkillDefinition,SkillHitEvent} from './types';
import {isStudioTimeline} from './hitboxStudio';
import {voyages,isVoyage} from './voyages';

// Time-limited forms live in the normal buff list, so hitstop, saving, HUD
// and room boundaries have the same ownership as other timed effects.
export const afterforms:Record<string,[string,number,number,number,number]>={
  battle_mage_r:['星纹披覆',12,14,9,8],battle_mage_t:['星骑突阵',9,10,20,13],
  avenger_r:['夜铠解放',14,8,13,15],asura_r:['波动天眼',11,11,7,12],
  crusader_t:['羽翼庇护',15,8,16,6],kun_t:['焰刃分身',10,18,12,7],
  bz_awakening2_blood_rive:['血潮',9,15,15,9],rog_r:['月影',13,20,10,6],
  nen_master_r:['莲华护体',12,10,10,10],wm_awakening2_myriad_swords:['归锋',7,16,6,9],
};
const V36_TRANSFORM_BAR_OWNED_SKILLS = new Set(['asura_r', 'battle_mage_r', 'battle_mage_t', 'avenger_r']);

export function finishForm(skill:SkillDefinition,buffs:ActiveBuffInstance[],weaponRules=35){
  // WS-4 §2.1: Under weaponRules >= 36, single-source transform buffs are owned exclusively by TransformBarRuntime.
  if(weaponRules>=36 && V36_TRANSFORM_BAR_OWNED_SKILLS.has(skill.id))return;
  const form=afterforms[skill.id];
  if(!form)return;
  const [name,seconds,attackSpeedPct,moveSpeedPct,skillAttackPct]=form;
  const id='form:'+skill.id;
  const found=buffs.find(b=>b.id===id);
  if(found)found.remainingTicks=seconds*60;
  else buffs.push({id,name,remainingTicks:seconds*60,attackSpeedPct,moveSpeedPct,skillAttackPct,
    strBonus:0,physCritPct:0,bleedingTargetBonusPct:0});
}

// First beat opens the field, inner beats sustain it and the last beat
// releases the target. The three specialized moving actions keep their own clock.
export const releaseFrames:Record<string,number[]>={
  wm_awakening2_myriad_swords:[14,26,31,36,41,49],wm_true_awakening:[12,22,33,54,71],
  bz_extreme_overkill:[24,32,40,48,55],bz_awakening2_blood_rive:[13,26,51],bsk_true_awakening:[22,37,45,68],
  st_awakening2_empress_fist:[22,48],stk_true_awakening:[13,22,30,44,65],
  rg_awakening_scud_genocide:[10,15,20,25,32,39,46,54],rg_awakening2_seventh_flow:[9,15,23,31,40,49,61],
  rng_true_awakening:[12,20,29,38,47,56,72],
  el_awakening_astral_storm:[12,22,30,38,45,56],el_awakening2_sixth_element:[16,27,35,41,47,59],
  elm_true_awakening:[14,23,34,45,54,73],
  mk_awakening_big_bang_punch:[11,20,29,48],mk_awakening2_wrath_of_god:[12,18,24,30,41,56],
  mnk_true_awakening:[15,28,42,56,72],
  asura_r:[12,19,26,33,47],asura_t:[17,26,35,44,58],asura_true_awakening:[15,26,37,48,59,74],
  soul_bender_r:[19,41,53],soul_bender_t:[16,39,46,59],sb_true_awakening:[16,27,37,47,58,69],
  nen_master_r:[18,24,30,36,42,52],nen_master_t:[23,31,39,48,60],nen_true_awakening:[14,32,43,57,70],
  brawler_r:[10,21,32,43,54],brawler_t:[10,19,30,47],brw_true_awakening:[13,25,41,52,63,73],
  grappler_r:[12,20,28,36,44,55],grappler_t:[9,25,48,56],grp_true_awakening:[14,30,50,66],
  launcher_r:[14,20,26,32,38,44,50,56],launcher_t:[16,22,28,34,40,46,52,60],
  lch_true_awakening:[20,37,54,69],
  mechanic_t:[12,21,30,39,48,60],mec_true_awakening:[21,36,44,51,58,72],
  spitfire_r:[13,20,27,34,41,48,55],spitfire_t:[18,39,54],spt_true_awakening:[12,29,46,67],
  summoner_r:[16,25,40,53],summoner_t:[19,28,36,44,57],sum_true_awakening:[21,34,51,71],
  battle_mage_r:[12,18,24,30,36,50],battle_mage_t:[24,43,55],bm_true_awakening:[14,23,32,41,50,59,74],
  witch_r:[12,23,31,40,48,56],witch_t:[10,18,26,34,42,50,58],wtc_true_awakening:[16,29,39,49,59,74],
  crusader_r:[20,30,40,52],crusader_t:[14,32,56],crs_true_awakening:[18,38,61,70],
  exorcist_r:[15,23,31,39,52],exorcist_t:[16,24,33,41,55],exo_true_awakening:[15,28,39,55,69],
  avenger_r:[16,35,49],avenger_t:[11,18,29,42,56],avg_true_awakening:[18,29,39,50,71],
  sm_r:[17,29,37,45,56],sm_t:[22,49,60],sm_y:[15,28,41,54,67,76],
  vag_r:[11,19,27,35,43,54],vag_t:[13,21,32,42,51,60],vag_y:[14,25,38,52,63],
  ds_r:[12,19,26,33,40,47,54,61],ds_t:[18,37,53,66],ds_y:[18,34,47,62,76],
  rog_r:[9,15,21,27,33,39,50],rog_t:[11,17,24,32,43,53],rog_y:[10,16,23,30,39,51,64],
  kun_r:[15,22,29,36,44,53],kun_t:[17,32,47,61],kun_y:[17,28,39,50,61,75],
  dk_r:[13,20,27,34,45,56],dk_t:[17,31,45,58],dk_y:[12,25,48,54,60,73],
  van_r:[16,29,41,56],van_t:[18,34,49,61],van_y:[15,31,45,60,75],
  ek_r:[14,25,35,46,56],ek_t:[20,37,50,62],ek_y:[16,30,43,57,74],
};

// Distinct phrases for the independent schools: resource and opening form
// determine the attack grouping, weapon reach controls the recovery.
function schoolBeats(skill:SkillDefinition) {
  if(!skill.id.startsWith('voy_'))return;
  const name=skill.id.slice(4,-2);
  if(!isVoyage(name))return;
  const tier='RTY'.indexOf(skill.slotKey);
  if(tier<0)return;
  const v=voyages[name];
  const start=9+tier*3+v.capacity+(v.resource==='guard'?4:0);
  const duration=32+tier*9+Math.round(v.reach/34);
  const shape=[v.opener,v.middle,v.finish][tier];
  const accents:Record<typeof shape,number[]>={
    rush:[0,.31,.64,1],wave:[0,.44,.72,1],snare:[0,.55,.72,.86,1],
    arc:[0,.34,.78,1],pounce:[0,.53,1],salvo:[0,.16,.32,.48,.64,.80,1],
    ward:[0,.66,1],blink:[0,.2,.42,.74,1],storm:[0,.18,.36,.54,.72,1],
    break:[0,.29,1],beam:[0,.24,.48,.72,1],fall:[0,.52,.83,1],
  };
  return accents[shape].map(x=>start+Math.round(duration*x));
}

// The original 20 awakenings used a much smaller Lv.85 budget than their
// Lv.75 moves, despite occupying a linked cooldown and allowing only one SP
// rank. School and expansion packs have different authored base coefficients.
export function awakeningFlow(skill:SkillDefinition,rules=30){
  if(!['R','T','Y'].includes(skill.slotKey)||isStudioTimeline(skill))return skill;
  // V36 (Batch 0 Slice A): Myriad Swords uses 34t startup + floating_array + secondary volley, bypassing legacy 6-beat rewrite.
  if(rules>=36 && skill.id==='wm_awakening2_myriad_swords')return skill;
  const frames=releaseFrames[skill.id]??schoolBeats(skill);
  const src=skill.timeline.hits;
  if(!frames||!src.length)return skill;
  const weights=frames.map((_,i)=>i===frames.length-1?Math.max(2,frames.length*.72):1);
  const total=weights.reduce((a,b)=>a+b,0);
  const ultimate=rules>=31&&skill.slotKey==='Y';
  const multiplier=!ultimate?1:skill.id.startsWith('voy_')?1.16:
    skill.id.endsWith('_y')?1.64:skill.id==='stk_true_awakening'?2.25:2.96;
  const share=(key:'percentValue'|'fixedValue'|'basePoiseDamage',i:number)=>{
    const budget=Math.round(src.reduce((sum,h)=>sum+h[key],0)*(key==='basePoiseDamage'?1:multiplier));
    const start=weights.slice(0,i).reduce((a,b)=>a+b,0);
    return Math.round(budget*(start+weights[i])/total)-Math.round(budget*start/total);
  };
  const last=frames.at(-1)!;
  const totalTicks=last+Math.max(14,Math.min(24,skill.timeline.totalTicks-src.at(-1)!.activeTicks[1]));
  const hits=frames.map((frame,i):SkillHitEvent=>{
    const end=i===frames.length-1;
    const orig=end?src.at(-1)!:src[Math.min(src.length-1,Math.floor(i*(src.length-1)/(frames.length-1)))];
    // Fast forward lunges need to cover the already traversed part of the
    // blade's path. Otherwise a point-blank cast walks past its last hit.
    const rear=ultimate?Math.min(orig.hitbox.x[0],-Math.ceil(Math.max(0,skill.timeline.dashVelocityX)*skill.timeline.totalTicks/60)):orig.hitbox.x[0];
    return {...orig,hitbox:{...orig.hitbox,x:[rear,orig.hitbox.x[1]]},activeTicks:[frame,frame+(end?4:2)],hitstopMult:end?orig.hitstopMult:.34,
      percentValue:share('percentValue',i),fixedValue:share('fixedValue',i),basePoiseDamage:share('basePoiseDamage',i),
      statusInflict:end?orig.statusInflict:null,launch:end?orig.launch:{x:0,y:0,z:0}};
  });
  const fit=(pair:[number,number]|null):[number,number]|null=>pair&&[Math.min(pair[0],totalTicks-1),
    Math.min(totalTicks-1,pair[1]>=src.at(-1)!.activeTicks[0]?last+4:pair[1])];
  return {...skill,timeline:{...skill.timeline,totalTicks,hits,
    dashVelocityX:skill.timeline.dashVelocityX*skill.timeline.totalTicks/totalTicks,
    superArmorTicks:fit(skill.timeline.superArmorTicks),invulnTicks:fit(skill.timeline.invulnTicks)}};
}
