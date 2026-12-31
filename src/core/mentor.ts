import { caption } from './displayNames';
import {profession,canBeginLesson,hasCertificate,knownJob} from './professions';
import {JOB_LABELS_CN,switchActiveLineageClass,instantiateGear,type GearTemplate,type PlayerCampaignProfile as Profile} from './progression';
import {CURRENT_WEAPON_RULES,type ClassId,type SkillDefinition,type CombatEvent,type WeaponSubType} from './types';
import type {CombatSimulation} from './simulation';
import {lookupSkillFormSpec} from './skillPrimitives';
import {castOptions,type CastControl} from './skillRhythm';

export function actionHint(job:ClassId,s:SkillDefinition,sub:WeaponSubType,weaponRules:number=CURRENT_WEAPON_RULES){
  if(s.id==='mechanic_s')return '部署爆破者，立即准备引爆';
  if(s.id==='mechanic_d')return '在爆炸范围内手动引爆';
  if(s.id==='asura_h')return '命中积印，观察剑气前沿';
  if(s.id==='rg_barbecue_launch')return caption("击空弹命中即可，固定靶不会升空");
  if(s.id==='asura_w')return '按住至蓄力 20% 后松开并命中，消耗刻印追击';
  if(s.buffEffect && !s.timeline.hits.length)return '成功施放';
  switch(lessonOperation(job,s,sub,weaponRules)){
    case 'charge':return '按住至蓄力 20% 后松开并命中';
    case 'repeat':return '出招中再按一次同键并命中';
    case 'aim':return '出招时按住上或下调整攻击线并命中';
    case 'gather':return '聚拢技命中，固定靶无需拉动';
    default:return '命中目标';
  }
}

function lessonOperation(job:ClassId,skill:SkillDefinition,sub:WeaponSubType,weaponRules:number=CURRENT_WEAPON_RULES){
  const plan=profession(job);
  if(plan.focus!==skill.slotKey)return;
  const opt=castOptions(skill,sub,job,weaponRules);
  let op: 'charge' | 'repeat' | 'aim' | 'gather' | undefined;
  if(plan.handling!=='detonate' && opt[plan.handling])op=plan.handling;
  else if(opt.charge)op='charge';
  else if(opt.repeat)op='repeat';
  // V36 (WS-5A): Voyage focus skills upgraded to non-charge channel/rekka primitives (e.g. rose_turn/gale_sail/night_courier D)
  // no longer hold a legacy charge clock; require a clean hit instead of an impossible 20% charge prompt.
  if(op==='charge' && weaponRules>=36){
    const form=lookupSkillFormSpec(skill,job,weaponRules);
    if(form && !form.charge && (form.channel || form.rekka))return undefined;
  }
  return op;
}

export class MentorLesson{
  readonly route:string;
  private progress=0;
  get step(){return this.progress;}
  private last=-1;
  private current=-1;
  private detonation=false;
  private touched=false;
  private performed=false;
  private faceTarget=false;
  feedback='';
  constructor(readonly owner:string,readonly job:ClassId,readonly review=false){
    this.route=profession(job).route;
  }
  get complete(){return this.progress===3;}
  reset(){this.progress=0;this.last=this.current=-1;this.detonation=this.performed=this.touched=this.faceTarget=false;this.feedback='';}
  finishStep(sim:CombatSimulation,steering:boolean){
    if(!this.faceTarget || sim.player.state!=='idle')return;
    this.faceTarget=false;
    // Some lunges finish behind the target. Turn once after recovery without
    // teleporting or overriding an explicit direction held by the player.
    if(!steering && sim.player.x!==sim.enemy.x)sim.player.facing=sim.player.x<sim.enemy.x?1:-1;
  }
  record(
    cast:number,
    skills:SkillDefinition[],
    events:CombatEvent[],
    control:CastControl,
    sub:WeaponSubType,
    primitiveChargeTicks = 0,
    weaponRules:number = CURRENT_WEAPON_RULES,
  ){
    if(this.complete)return;
    for(const event of events){
      if(event.secondary)continue;
      const s=skills.find(skill=>skill.id===event.skillId);
      if(event.type==='skill_cast' && s?.slotKey!==this.route[this.step]){
        this.feedback='顺序不符，先完成高亮的一步';
        continue;
      }
      if(!s||s.slotKey!==this.route[this.step])continue;
      if(event.type==='skill_cast'){
        this.feedback='尚未命中，靠近目标并对齐脚下阴影';
        this.current=event.castTick??cast;
        this.touched=false;this.performed=false;
        this.detonation=s.id==='mechanic_d';
      }
      const evCast = event.castTick ?? cast;
      if(this.current!==evCast || evCast===this.last)continue;
      const success=event.type==='runner_deployed' && s.id==='mechanic_s' ||
        event.type==='skill_cast' && !!s.buffEffect && !s.timeline.hits.length ||
        this.detonation && event.type==='runner_burst' && (event.value??0)>0 ||
        (event.type==='hit'||event.type==='counter') && !!event.contact;
      if(success)this.touched=true;
    }
    if(this.current<0 || this.current===this.last)return;
    const current=skills.find(s=>s.slotKey===this.route[this.step]);
    if(!current)return;
    const mode=lessonOperation(this.job,current,sub,weaponRules);
    const effectiveCharge = Math.max(control.charge, primitiveChargeTicks);
    if(mode==='charge'?effectiveCharge>=9:mode==='repeat'?control.taps>0:mode==='aim'?Math.abs(control.lane)>=6:true)
      this.performed=true;
    if(this.touched&&!this.performed)this.feedback=mode==='charge'?'蓄力不足，按住至 20% 再松开':
      mode==='repeat'?'已命中，出招期间还要再按一次同键':'已命中，出招期间还要按上或下调整攻击线';
    if(!this.touched||!this.performed)return;
    this.feedback='';
    this.last=this.current;
    this.progress++;
    this.faceTarget=!this.complete;
    this.current=-1;
  }
  get passed(){return this.complete && this.last>=0;}
}

export function startMentor(sim:CombatSimulation,p:Profile,job:ClassId,review=false){
  if(review){
    if(!hasCertificate(p,job)||p.activeRun||p.pendingSettlement||p.activeAntonRaid?.activeZoneId)return false;
  }else if(p.mentorTarget!==job||!canBeginLesson(p,job)||p.worldMilestones.includes('trial_'+job))return false;
  sim.prepareLesson(job,'dojo_void_ferman',false);
  sim.mentor=new MentorLesson(p.characterId,job,review);
  if (job === 'dark_knight') sim.setDarkKnightChainBindingsV36([]);
  positionMentor(sim);
  return true;
}
export function positionMentor(sim:CombatSimulation){
  if(!sim.mentor)return;
  Object.assign(sim.player,{x:510,y:390,z:0,vz:0,facing:1});
  Object.assign(sim.enemy,{x:584,y:390,z:0,facing:-1});
}
export function verifyLesson(p:Profile,lesson:MentorLesson){
  const key='trial_'+lesson.job;
  if(lesson.review||!lesson.passed||lesson.owner!==p.characterId||p.mentorTarget!==lesson.job||
    !canBeginLesson(p,lesson.job)||p.worldMilestones.includes(key))return false;
  p.worldMilestones.push(key);
  return true;
}

// New branches require a completed lesson. Existing jobs retain free switching.
export function enterProfession(p:Profile,job:ClassId,pool:GearTemplate[],graduate=false){
  const proven=p.worldMilestones.includes('trial_'+job);
  if(graduate && (!proven||!canBeginLesson(p,job)))return {ok:false,message:'先完成该职业的导师试炼，结业每职业一次。'};
  if(!graduate && !knownJob(p,job))return {ok:false,message:'先通过该职业的导师试炼。'};
  if(p.activeRun || p.pendingSettlement)return {ok:false,message:'请先结束出征并领取翻牌。'};
  const from=p.jobId;
  if(from===job && !p.unlockedClasses?.includes(job))(p.unlockedClasses??=[]).push(job);
  const remembered=p.jobWeaponUids?.[job];
  const result=switchActiveLineageClass(p,job,pool);
  if(!result.switched)return {ok:false,message:result.reason??'暂不能切换职业'};
  if(graduate){
    p.worldMilestones.push('license_'+job);
    if(!p.worldMilestones.includes('job_'+job))p.worldMilestones.push('job_'+job);
    if(p.mentorTarget===job)p.mentorTarget=undefined;
    (p.jobFocus??={})[job]='force';
    // Retain the two existing novice-exclusive graduation gifts.
    if(from==='slayer_novice' && (job==='weapon_master'||job==='berserker')){
      const gift=pool.find(g=>g.id===(job==='weapon_master'?'m1_wpn_guis_frost_lightsabre':'m1_wpn_guis_blood_katana'));
      if(gift)p.inventory.push(instantiateGear(gift,'gear_job_gift_'+p.characterId+'_'+job));
    }
  }
  const weapon=p.equipped.weapon;
  const gear=weapon?(' · '+(remembered===weapon.uid?'已找回 ':'已穿戴 ')+
    (weapon.reinforceLevel?'+'+weapon.reinforceLevel+' ':'')+weapon.name):' · 主武器为空，请查看背包与金库';
  return {ok:true,message:JOB_LABELS_CN[job].base+(graduate?' · 试炼结业，已解锁强攻与回转':' · 已切换')+
    (from!==job||result.equippedStarterName?gear:'')};
}
