import { Container, Sprite } from 'pixi.js';
import type { CastVisualSnapshot } from '@core/skillPrimitives';
import type { SkillDefinition, WeaponSubType } from '@core/types';
import { isSwordForm } from '@core/weaponCombat';
import { gripRow } from '@core/handCombat';
import type { ActionCue } from './castScore';
import { paintSprite, type SkillBank } from './skillAtlas';
import { SWORD_LOOKS } from './swordForms';
import type { ArtJob } from './worldLooks';

const clamp=(n:number,min=0,max=1)=>Math.max(min,Math.min(max,n));
const gunStorm=new Set(['rg_wild_shot','rg_fast_draw_storm','voy_rose_turn_W','voy_rose_turn_R']);
const bladeDance=new Set(['wm_illusion_sword_dance','sm_w','sm_d','vag_q','dk_q','voy_ink_walker_W']);
const handToHand=new Set(['fist','spin','kick','rubble']);
const slashFamily=new Set(['slash','rise','blood','bloodcross','shade','petal','claw','wave','lash','thrust']);
const ground=new Set(['ice','wall','rubble','eruption','lava','phoenix','skyBeam','lightning','pillar','tornado','roots']);
const empower=new Set(['barrier','wings','aura','ward','heal']);
const physical=new Set(['needle','bottle','brick','barrel','hawkGun','star','crane','disk','anchor','rocket','talisman','photon']);
const units=new Set(['tiger','treeSpirit','fox','doll','mech','jet','hangar','spider','mine','turret','squad','fairy',
  'champion','moonQueen','bull','hawk','pumpkinPet','rabbit','oni','wraith','hydra','sparkBot','cloud','drone']);

export interface SkillPose {pose:number;angle:number;lean:number;lift?:number}
export function liveSkillPose(job:ArtJob, skill:SkillDefinition, sub:WeaponSubType, effect:string,
  raw:number, cv?:CastVisualSnapshot|null, comboStart?:number, returnCut=false):SkillPose|undefined {
  const ch=cv?.channelState;
  const chan=ch?.active&&cv?.skillId===skill.id?ch:undefined;
  const id=skill.id;
  const age=chan?.pulseAge??99;
  const beat=chan?.pulses??0;
  const end=chan?.phase==='finisher';
  const windup=chan?.phase==='startup'||(chan?.phase==='loop'&&!beat);
  if(job==='striker'&&comboStart!==undefined){
    const leg=(i:number,lift=0)=>({pose:comboStart+i,lean:0,angle:[-.22,-.39,-.12,.12,-.17,.04][i]!,lift});
    if(chan&&id==='st_tornado_kick'){
      if(windup)return leg(chan.elapsedTicks<2?0:1);
      if(end)return leg(chan.elapsedTicks<2?3:chan.elapsedTicks<6?5:0,chan.elapsedTicks<2?12:0);
      // Contact opens the leg, then turn the back, recoil and load the knee.
      const t=age/Math.max(3,chan.period??12);
      if(t<.36)return beat%2?leg(2,6):leg(4,26);
      if(t<.65)return leg(3,18);
      return leg(1,6);
    }
    if(id==='st_beat_drive'&&chan){
      if(windup)return leg(1);
      if(end)return leg(chan.elapsedTicks<2?1:chan.elapsedTicks<8?4:0,chan.elapsedTicks<8?21:0);
      if(age<3)return beat%2?leg(2):leg(4,18);
      return beat%2?leg(3,14):leg(1);
    }
    if(id==='st_lightning_dance'){
      const t=raw-8;
      if(t<0)return leg(t< -4?0:1);
      if(t<32)return t%6<3?leg(2):leg(4,18);
    }
    if(id==='st_bone_crusher'||id==='st_lightning_dance'||id==='st_awakening_power_kick'){
      const beats=skill.timeline.hits;
      const low=id==='st_bone_crusher',power=id==='st_awakening_power_kick';
      let i=power?beats.length-1:0;
      while(i+1<beats.length && raw>=beats[i+1]!.activeTicks[0]-4)i++;
      const t=raw-beats[i]!.activeTicks[0];
      if(t< -4)return leg(0);
      if(t<0)return leg(1);
      if(t<(power?10:5))return low||power?leg(5):i%2?leg(4,24):leg(2);
      if(i+1<beats.length)return leg(3,12);
      if(t<(power?16:9))return leg(1);
      if(t<14)return leg(0);
    }
  }
  if(comboStart!==undefined&&job==='berserker'&&skill.bloodSword!==undefined){
    const frame=skill.bloodSword===0
      ?raw<6?0:raw<19?1:0
      :raw<6?2:raw<13?3:raw<19?4:raw<34?5:0;
    return {pose:comboStart+frame,angle:0,lean:0};
  }
  if(comboStart!==undefined&&job==='weapon_master'&&id==='wm_draw_sword_ex'&&skill.timeline.hits[0]?.sweep){
    // High draw and a rising two-handed follow-through. The normal draw
    // keeps its low unsheathing posture and horizontal reverse cut.
    const dt=raw-skill.timeline.hits[0].activeTicks[0];
    if(dt<-8)return {pose:comboStart+4,angle:-2.94,lean:.03};
    if(dt<-1)return {pose:comboStart,angle:-2.43+(dt+8)*.14,lean:-.06};
    if(dt<4)return {pose:comboStart+5,angle:-.12-.068*dt,lean:.05};
    if(dt<13)return {pose:comboStart+3,angle:-.57-.045*(dt-4),lean:-.025};
    if(isSwordForm(sub))return {pose:12+SWORD_LOOKS[sub].row*4,angle:SWORD_LOOKS[sub].angles[0],lean:0};
  }
  if(comboStart!==undefined && job==='weapon_master' && skill.timeline.hits[0]?.sweep){
    const first=skill.timeline.hits[0].activeTicks[0];
    const second=returnCut?skill.timeline.hits[1]?.activeTicks[0]:undefined;
    const back=second!==undefined&&raw>=second-4;
    const t=raw-(back?second:first);
    // Draw low across the body, extend the front hand on contact, and
    // plant both feet through the follow-through and optional reverse cut.
    if(t<-3)return {pose:comboStart+2,angle:-Math.PI+.05,lean:0};
    if(t<0)return {pose:comboStart+(back?3:4),angle:back?-.5:-2.9,lean:0};
    if(t<4)return {pose:comboStart+(back?5:1),angle:back?-.12+.055*t:.11-.055*t,lean:0};
    if(t<10)return {pose:comboStart+(back?1:5),angle:back?-.13:-.22,lean:0};
    if(isSwordForm(sub))return {pose:12+SWORD_LOOKS[sub].row*4,angle:SWORD_LOOKS[sub].angles[0],lean:0};
  }
  if(comboStart!==undefined&&job==='weapon_master'&&chan&&id==='wm_illusion_sword_dance'){
    if(end && sub==='bludgeon'){
      const t=chan.elapsedTicks;
      return {pose:comboStart+(t<4?0:t<8?1:2),angle:t<4?-2.12:t<8?-.6+.27*(t-4):.1,lean:0};
    }
    const rising=beat%2===0;
    const hold=clamp(Math.round((chan.period??5)*.6),2,6);
    const i=end?chan.elapsedTicks<3?4:chan.elapsedTicks>=18?1:5:windup?0:age>=hold?(rising?0:2):rising?3:1;
    const progress=clamp(age/hold);
    const angle=[-2.58,end?-.14:-.64+.85*progress,-.04,-.35-1.1*progress,-1.85,-.07][i]!;
    return {pose:comboStart+i,angle,lean:0};
  }
  if(comboStart!==undefined&&job==='ranger'&&(skill.timeline.hits[0]?.vfxType==='scud_stomp'||
      skill.timeline.hits[0]?.vfxType==='revolver_barrage')){
    const airborne=id==='rg_awakening_scud_genocide'&&raw>=173;
    const i=raw<10?0:airborne||raw%9<5?5:1;
    return {pose:comboStart+i,angle:airborne?.45:0,lean:0};
  }
  if(comboStart!==undefined&&job==='ranger'&&skill.formSpec?.rekka?.quickShotTicks&&cv?.skillId===id){
    const stage=skill.formSpec.rekka.stages[cv.rekkaStageIndex]!;
    const t=cv.rekkaStageTick-stage.hit.activeTicks[0];
    // Bring the same revolver level again after every visible recoil.
    const pose=t< -1||t>7?0:t<=1?1:2;
    return {pose:comboStart+pose,angle:pose===0?.17:pose===1?-.01:-.32,
      lean:pose===2?-.045:pose===1?.025:0};
  }
  if(comboStart!==undefined&&job==='ranger'&&(id==='rg_western_fire'||chan&&gunStorm.has(id))){
    const single=id==='rg_western_fire';
    const fast=id==='rg_fast_draw_storm';
    const i=single?raw<4?0:raw<=7?1:raw<12?2:0:
      windup?0:end?fast?5:3:fast?[5,5,1,2,5,1][beat%6]!:(beat%2===1?3:4);
    const angle=[.17,-.01,-.31,0,-.33,0][i]!;
    return {pose:comboStart+i,angle,lean:0};
  }
  if (job==='ranger'&&(chan||id==='rg_western_fire'||id==='rg_multi_headshot')){
    const row=gripRow(job,sub);
    const start=row===undefined?0:12+row*4;
    const shot=chan?end?chan.elapsedTicks-2:age:cv?.rekkaTotalStages?cv.rekkaStageTick-2:raw-5;
    const ready=shot<0||windup;
    const restore=!chan&&id==='rg_western_fire'&&raw>=12;
    const frame=restore?0:ready?1:shot<=2?2:3;
    const pose=row===undefined?[0,2,3,4][frame]!:start+frame;
    const recoil=shot<0?0:Math.sin(Math.PI*clamp(shot/5));
    const alternating=gunStorm.has(id)&&(beat&1)===0&&!end;
    const angle=restore?.16:ready?-.38:(alternating?-.16:0)-.24*recoil;
    return {pose,angle,lean:restore?0:ready?-.08:.045-.075*recoil};
  }
  if(cv?.skillId===id&&cv.grabProgress!==undefined){
    // Grabs hold the normal skill clock. Advance the job's own reach,
    // lift and release poses with the position of the held target.
    const progress=cv.grabProgress;
    const hold=skill.formSpec?.grabSeq,combo=hold?.holdStrikes;
    if(hold&&combo){
      const tick=Math.round(progress*hold.holdDurationTicks);
      const phase=(tick+combo.interval-3)%combo.interval;
      const strike=Math.floor((tick+combo.interval-3)/combo.interval);
      if(id==='rg_punisher'||id==='launcher_bbq'){
        const high=id==='launcher_bbq';
        if(strike<2)return {pose:8,angle:high?-.27:.46,lean:high?-.13:.12};
        return {pose:phase<2?3:4,angle:(high?-.93:.92)+(phase<2?-.08:0),lean:high?-.08:.13};
      }
      if(!id.startsWith('grappler_')){
        const firing=phase<Math.min(3,combo.interval*.58);
        return {pose:firing?strike%2?3:8:2,angle:firing?strike%2?-.19:-1.35:-1.76,lean:firing?.11:-.04};
      }
    }
    const shot=effect==='bullet'||effect==='muzzle';
    const pose=progress<.21?2:progress<.55?8:progress<.8?3:4;
    const angle=shot?-.28+progress*.31:progress<.55?-1.35+.6*progress:-.84+1.26*(progress-.55);
    return {pose,angle,lean:progress<.21?.06:progress<.55?-.075:.08};
  }
  if(!chan)return;
  if(bladeDance.has(id)){
    // Alternate actual load and cut cels, not the generic outstretched channel hand.
    const phase=clamp(age/Math.max(2,(chan.period??5)-1));
    const rising=beat%2===0;
    const load=windup||end&&chan.elapsedTicks<2;
    const recover=end&&chan.elapsedTicks>8;
    const dedicated=id==='wm_illusion_sword_dance'&&isSwordForm(sub);
    const base=dedicated?12+SWORD_LOOKS[sub].row*4:0;
    const frame=load?1:recover?0:end?2:phase>.8?1:rising?3:2;
    const pose=dedicated?base+frame:[0,2,3,4][frame]!;
    const angle=load?-1.95:recover?-.68:end?-.08:phase>.8?-1.8:rising?.11-1.69*phase:-1.16+1.44*phase;
    return {pose,angle,lean:load?-.09:recover?0:.055+.06*Math.sin(phase*Math.PI)};
  }
  if((effect==='muzzle'||effect==='bullet'||effect==='beam'||effect==='fire')&&
      ['launcher','spitfire','mechanic','bell_keeper','flag_scout','letter_runner'].includes(job)){
    return {pose:windup?2:age<3?3:8,angle:windup?-.37:chan.aimHigh?-.54:0,lean:windup?-.06:age<2?-.03:.04};
  }
  if(handToHand.has(effect)||slashFamily.has(effect)){
    const ready=windup||age>3;
    const pose=ready?2:end?3:beat%2?3:8;
    return {pose,angle:effect==='fist'||effect==='spin'?-.09:ready?-1.9:end?-.16:beat%2?-.15:-.92,
      lean:ready?-.05:beat%2?.09:-.015};
  }
  return;
}

export interface CastPaintInput {
  job:ArtJob; skill:SkillDefinition; cue:ActionCue; bank:SkillBank; key:string;
  cast?:CastVisualSnapshot|null; x:number;y:number; handX:number;handY:number;
  facing:1|-1; stature:number; raw:number; pose?:number; quiet:boolean; critical:boolean;
  projectile:boolean; field:boolean; actorScale:number; grabStart?:number;
  returnCut?:boolean; weapon?:WeaponSubType;
  siege?:{x:number;y:number;floor:number};
  grabAnchor?:{x:number;y:number};
  muzzle?:{x:number;y:number;angle:number};
  secondMuzzle?:{x:number;y:number;angle:number;dir:number};
}

/** Character-local attacks. Travel and persistent units are drawn only at
 * their independent simulation coordinates by the two world layers. */
export class PaintedCast {
  readonly root=new Container();
  private readonly main=new Sprite();
  private readonly accent=new Sprite();
  private readonly second=new Sprite();

  constructor(){
    this.root.addChild(this.main,this.accent,this.second);
    this.hide();
  }
  hide(){
    this.root.visible=false;
    this.main.visible=this.accent.visible=this.second.visible=false;
  }
  sync(input:CastPaintInput){
    this.hide();
    const {bank,key,skill,cue,cast,raw,facing,stature,quiet,muzzle}=input;
    const id=skill.id;
    this.root.position.set(input.x,input.y);
    this.root.scale.set(facing,1);
    this.root.alpha=(input.critical?.48:1)*(quiet?.78:1);
    const cv=cast?.active&&cast.skillId===id?cast:undefined;
    const ch=cv?.channelState?.active?cv.channelState:undefined;
    const rekka=!!cv?.rekkaTotalStages;
    const first=skill.timeline.hits[0]?.activeTicks[0]??Math.ceil(skill.timeline.totalTicks*.32);
    const elapsed=raw-first;
    const end=ch?.phase==='finisher';
    // Grapple cannons resolve immediately on anchored targets. The template
    // release clock alone would hide every stroke if Hit End cancels early.
    const grip=input.grabStart!==undefined&&raw<input.grabStart+9&&raw<first;
    const held=cv?.grabProgress;
    const age=ch?end?ch.elapsedTicks-2:ch.pulseAge??-1:rekka?cv!.rekkaStageTick-1:
      held!==undefined?Math.round((held-.53)*20):grip?raw-input.grabStart!:cue.elapsed;
    const step=ch?ch.pulses??0:rekka?cv!.rekkaStageIndex:cue.idx;
    const length=ch?(end?9:clamp(ch.period??6,4,10)):rekka?10:clamp(skill.timeline.totalTicks*.46,7,18);
    const fraction=clamp((age+1)/length);
    const frame=clamp(Math.floor(fraction*4),0,3);
    const fade=age<0?0:clamp((length-age)/Math.min(4,length*.45));
    const reach=clamp(cue.reach,74,322);
    const size=input.actorScale;
    const at=(sprite:Sprite,name:string,n:number,x:number,y:number,w:number,h:number,alpha:number,
      ax=.5,ay=.5,angle=0,side=1,tint=0xffffff)=>{
      if(alpha<=.01||sprite!==this.main&&quiet)return;
      if(paintSprite(sprite,bank,name,n,x,y,w,h,side,alpha,ax,ay,angle,tint))this.root.visible=true;
    };
    const sequence=skill.formSpec?.grabSeq,combo=sequence?.holdStrikes;
    if(cv?.grabProgress!==undefined&&input.grabAnchor&&sequence&&combo){
      const t=Math.round(cv.grabProgress*sequence.holdDurationTicks);
      const phase=(t-3+combo.interval)%combo.interval;
      const i=Math.floor((t-3)/combo.interval);
      if(i<0||i>=combo.count-1||phase>=5)return;
      const {x:px,y:py}=input.grabAnchor;
      const alpha=clamp(1-phase/Math.min(5,combo.interval));
      const stage=clamp(1+Math.floor(phase),1,3);
      if(id==='rg_punisher'||id==='launcher_bbq'){
        if(!i){
          at(this.main,'rubble',stage,px,py+16,122,88,alpha);
        }else{
          const origin=muzzle??{x:input.handX,y:input.handY,angle:0};
          const angle=muzzle?.angle??Math.atan2(py-origin.y,px-origin.x);
          at(this.main,'muzzle',stage,origin.x,origin.y,76,48,alpha,.05,.5,angle);
          at(this.accent,'impact',stage,px,py,55,43,alpha*.86);
        }
      }else{
        const spin=key==='spin'||id==='grappler_doomsday_cradle';
        const effect=spin&&bank.has('spin')?'spin':id==='mk_smasher'?'fist':key;
        at(this.main,effect,stage,px,py,spin?196:142,spin?106:94,alpha,.5,.5,
          spin?t*.27:(i%2?.38:-.56),i%2&&slashFamily.has(key)?-1:1);
      }
      return;
    }
    if(input.siege){
      const {x,y,floor}=input.siege;
      const dx=287-x,dy=floor-8-y,d=Math.hypot(dx,dy),a=Math.atan2(dy,dx);
      if(raw<17){
        at(this.main,'charge',Math.min(3,Math.floor(raw/5)),x,y,89,81,clamp(raw/10));return;
      }
      if(raw<118){
        const width=clamp((raw-17)/10)*d;
        const k=raw<27?0:1+Math.floor(raw/4)%2;
        at(this.main,'beam',k,x,y,width,72,clamp((raw-17)/6),0,.5,a);
        if(this.main.visible)this.main.scale.x=width/this.main.texture.width;
        if(raw>=27)at(this.accent,'blast',1+Math.floor(raw/4)%2,287,floor,168,123,.86,.5,.89);
      }else{
        at(this.main,'blast',Math.min(3,Math.floor((raw-118)/4)),271,floor+3,322,184,
          clamp((140-raw)/10),.5,.92);
      }
      return;
    }
    if(id==='bz_blood_meteor'&&skill.stagedSequence){
      const up=raw<17;
      const phase=raw-(up?5:16);
      if(phase>=0&&phase<13){
        const k=Math.min(3,Math.floor(phase/3));
        at(this.main,'blood',k,86,-53,292,166,clamp((13-phase)/4),.45,.54,up?-.88:.18);
      }else if(raw>=29){
        at(this.main,'bloodcross',Math.min(3,Math.floor((raw-29)/3)),132,-60,301,183,
          clamp((raw-29)/3)*clamp((44-raw)/5));
      }
      return;
    }
    if(rekka&&skill.formSpec?.rekka?.flower){
      const cherry=!!cv!.sheathe;
      const n=cherry?step:step+4-cv!.rekkaTotalStages;
      const t=cv!.rekkaStageTick;
      if(cherry&&n===2){
        // The reduced atlas has its own sheathing cut. The larger paired
        // strokes take over when the optional sheet finishes loading.
        const slash=cv!.sheathe!;
        if(slash.age>=0&&slash.age<9){
          const f=clamp(slash.age/7);
          at(this.main,'petal',Math.min(3,1+Math.floor(f*3)),slash.offset,-58,335*size,178,1-f*.8,.5,.5,-.77);
          at(this.second,'petal',2,slash.offset,-60,305*size,174,clamp(f*3)*(1-f),.5,.5,.72);
        }
        return;
      }
      const reverse=cherry?n===1:n===2;
      const spin=n===3;
      const beat=cherry||t<8?t:t-6;
      const u=clamp(beat/(cherry?11:8));
      const a=spin?(t<8?-.55:.62):reverse?.49:n===1&&!cherry?-.89:-.22;
      const x=spin?24:cherry?(reverse?44:-40):reverse?-47:54;
      const w=(spin?363:cherry?254:228)*size;
      const f=clamp((beat-1)/2)*clamp((1-u)*3.5);
      at(this.main,'petal',Math.min(3,Math.floor(4*u)),x,-63,w,153,f,.5,.5,a,reverse?-1:1);
      at(this.accent,'petal',3,x+(reverse?56:-53),-63,145,102,f*.7,.5,.5,a-.17,reverse?-1:1);
      return;
    }
    if(skill.isAirZ){
      if(skill.timeline.hits[0]?.vfxType==='air_z_gun_fan'){
        const shot=skill.timeline.hits.findIndex(h=>raw>=h.activeTicks[0]-1&&raw<h.activeTicks[1]+2);
        if(shot<0)return;
        const origin=muzzle??{x:input.handX,y:input.handY,angle:.43};
        const dt=raw-skill.timeline.hits[shot]!.activeTicks[0];
        const aim=clamp(origin.angle,.16,.64)+(shot-1)*.17;
        const n=clamp(Math.floor(dt+1),0,3);
        const color=key==='muzzle'?'bullet':key;
        at(this.main,key==='muzzle'?'muzzle':color,n,origin.x,origin.y,107,63,1,.05,.5,aim);
        at(this.second,color,1,origin.x,origin.y,clamp(100+45*dt,76,215),75,.90,0,.5,aim);
        return;
      }
      const u=clamp(raw/Math.max(3,first+3));
      const n=clamp(Math.floor(u*3),0,3);
      if(key==='dive'||key==='talons'){
        at(this.main,key,n,key==='talons'?38:27,8+u*35,132,152,clamp((skill.timeline.totalTicks-raw)/4),.5,.88);
        return;
      }
      if(key==='rubble'){
        at(this.main,key,n,34,6+u*27,174,94,.91,.5,.90);
        return;
      }
    }
    if(key==='starcast'){
      const t=clamp((age+2)/6);
      at(this.main,key,frame,input.handX+(reach-input.handX)*t*.78,input.handY+(skill.isAerial?41*t:0),
        144,89,fade,.5,.5,skill.isAerial?.24:0);
      return;
    }
    if(cv?.chargeRatio){
      const r=cv.chargeRatio,h=48+48*r;
      at(this.main,'charge',Math.min(3,Math.floor(r*4)),input.handX,input.handY,h,h,.72,.5,.5,r*Math.PI);
      return;
    }
    if(id==='nen_master_h' && skill.timeline.hits[0]?.sweep){
      // Lift the head above the player. The outer sound waves span the
      // actual footprint, including the part behind the caster.
      if(elapsed>=-6&&elapsed<15){
        const n=elapsed<-3?0:elapsed<0?1:elapsed<8?2:3;
        const d=skill.timeline.hits[0].hitbox.x[1]*2*size;
        const a=clamp((elapsed+7)/5)*clamp((15-elapsed)/7);
        at(this.main,'lionRoar',n,0,-105,d,235,a*.91);
        if(this.main.visible&&n===2)this.main.scale.x=d*.83/this.main.texture.width;
        at(this.accent,'aura',n,0,-33,d*.53,119,a*.62);
      }
      return;
    }
    if(id==='rog_f'&&skill.timeline.hits[0]?.sweep){
      const n=clamp(Math.floor((elapsed+2)/7),0,5);
      const t=elapsed+2-n*7;
      if(t>=0&&t<11){
        const w=348*size;
        at(this.main,'knifeStorm',t<2?0:t<4?1:t<6?2:3,0,-56,w,185,clamp((11-t)/4),.5,.5,
          (n%2?.11:-.12)-.022*t,n%2?-1:1);
        at(this.accent,'spin',t<4?1:2,0,-24,w*.93,84,.54);
      }
      return;
    }
    if(ch && id==='brawler_w' && ch.phase!=='startup'){
      if(end){
        if(age>=0){
          at(this.main,'blast',clamp(Math.floor(age/3),0,3),0,-46,460*size,226,clamp((16-age)/7));
          at(this.accent,'barrel',0,0,-52,109,105,clamp((5-age)/4),.5,.5,.29*age);
        }
      }else if(step>0){
        const thrown=['brick','bottle','needle','barrel'];
        const fly=(spr:Sprite,k:number)=>{
          const i=step-1-k;
          if(i<0)return;
          const theta=i*2.4;
          const u=clamp((k*4+age+1)/12);
          const x=(1-u)*input.handX+Math.cos(theta)*209*u*size;
          const y=(1-u)*input.handY+(Math.sin(theta)*85-28)*u-63*Math.sin(u*Math.PI);
          at(spr,thrown[i%4]!,0,x,y,i%4===3?75:63,55,clamp((1-u)*4),.5,.5,theta+u*3.7);
        };
        fly(this.main,0);fly(this.second,1);fly(this.accent,2);
      }
      return;
    }
    if(id==='rog_h' && rekka && skill.formSpec?.rekka?.stages[0]?.totalTicks===25){
      const t=cv!.rekkaStageTick;
      if(step===0){
        at(this.main,'knifeStorm',Math.floor(t/2)%4,14,-59,179,135,.92,.5,.5,-t*.41);
        at(this.second,'thrust',1,-12,-55,132,66,.7);
      }else{
        at(this.main,'rubble',frame,39,4,281,140,fade,.5,.97);
      }
      return;
    }
    if(ch&&id==='voy_rime_sail_H'&&skill.formSpec?.channel?.glideSpeed){
      at(this.main,'frostWheel',2,18,-56,144,144,.93,.5,.5,ch.elapsedTicks*.28);
      at(this.accent,'ice',Math.floor(ch.elapsedTicks/3)%4,78,1,165,98,.73,.5,.98);
      return;
    }
    if(ch&&id==='voy_rime_sail_E'){
      const large=(ch.pulses??0)>35;
      const angle=ch.elapsedTicks*.31;
      const w=large?198:97;
      if(end)at(this.main,'frostWheel',3,129,-65,250,226,fade,.5,.5,.07*age);
      else if(large)at(this.main,'frostWheel',2,137,-74,w,w,.98,.5,.5,angle);
      else{
        const shift=62*Math.cos(angle),lift=27*Math.sin(angle);
        at(this.main,'frostWheel',1,125+shift,-62+lift,w*1.24,w*1.24,.97,.5,.5,angle);
        at(this.accent,'frostWheel',0,125-shift,-62-lift,w*1.5,w*1.5,.85,.5,.5,-angle);
      }
      return;
    }
    if(ch&&id==='crusader_w'){
      if(end){
        at(this.main,'lance',frame,172,-Math.max(34,152-age*26),220,224,fade,.5,.59,1.3);
        at(this.accent,'shatter',frame,170,-45,252,160,fade);
      }else if(age>=0){
        const d=[72,224,142,309][step%4]!;
        at(this.main,'lance',frame,d,-Math.max(32,152-age*27),152,221,fade,.5,.5,1.27);
        at(this.accent,'seal',frame,190,-3,382,132,.7);
      }
      return;
    }
    if(ch&&(id==='voy_north_pike_W'||id==='voy_silent_keel_S'||id==='voy_rose_turn_R')){
      const thrust=id==='voy_north_pike_W',dance=id==='voy_silent_keel_S';
      const f=clamp(Math.floor(age*1.4),0,3);
      if(age>=0)at(this.main,end?(thrust||dance?'slash':'lash'):thrust?'thrust':dance?'spin':'blood',end?frame:f,
        thrust?117:dance?0:97,-57,end?309:280,thrust&&!end?109:157,fade,.5,.5,
        (step%2?.16:-.16)*(thrust?.36:1),dance&&step%2?-1:1);
      return;
    }
    if(rekka&&skill.formSpec?.rekka?.stages[step]?.contacts){
      const stage=skill.formSpec.rekka.stages[step]!;
      const t=cv!.rekkaStageTick-stage.hit.activeTicks[0],gap=stage.contacts!.gap;
      const i=Math.floor(t/gap),f=clamp(Math.floor(t%gap*4/gap),0,3);
      if(t<0)return;
      const hero=id==='voy_letter_runner_S',arrow=id==='voy_dusk_compass_S',blades=id==='voy_red_ferry_D';
      const artwork=hero||blades?'slash':arrow?'arrows':id==='voy_moon_shield_A'?'spin':
        id==='avenger_annihilation_strike'?'eruption':id==='voy_coral_wing_A'?'thrust':'wave';
      const sign=i%2?-1:1;
      at(this.main,artwork,f,hero?72+sign*28:arrow?149:id==='voy_moon_shield_A'?0:88,-53+sign*6,
        arrow?250:281,arrow?99:147,1,.5,.5,sign*(arrow?.08:.17),hero||blades?sign:1);
      return;
    }
    if(skill.bloodSword!==undefined){
      if(skill.bloodSword===0){
        // The sword itself belongs to the persistent world marker layer.
        const life=clamp(raw/6)*clamp((24-raw)/7);
        at(this.main,'bloodOrb',Math.min(3,Math.floor(raw/5)),input.handX,input.handY,68,55,life*.85);
        at(this.accent,'seal',Math.min(3,Math.floor(raw/5)),0,0,153,43,life*.58,.5,.5,0,1,0xff4747);
      }else{
        const tier=skill.bloodSword;
        const t=raw-first,arc=clamp((raw-5)/15);
        const blade=136+tier*21;
        // Keep the weapon readable even while muting the arc for a boss telegraph.
        this.root.alpha=input.critical?.84:1;
        if(t< -1){
          const angle=raw<6?2.07:raw<13?2.07+(raw-6)*.142:3.064+(raw-13)*.374;
          at(this.main,'bloodBlade',tier,input.handX,input.handY,blade*.72,blade,1,.5,.127,angle);
        }else if(t<13){
          // Keep the hilt in the planted pose's grip. The exposed blade
          // ends at the eruption instead of snapping upright on impact.
          const dx=120-input.handX,dy=3-input.handY;
          const visible=Math.hypot(dx,dy)/.873;
          at(this.main,'bloodBlade',tier,input.handX,input.handY,visible,visible,
            clamp((13-t)/8),.5,.127,-Math.atan2(dx,dy));
        }
        if(t<0&&raw>=8)at(this.accent,'bloodArc',Math.floor(arc*3),46,-87,294,223,.91,.5,.5);
        else if(t>=0&&t<12)at(this.accent,'bloodArc',3,110,3,266,151,clamp((12-t)/7),.5,.95);
      }
      return;
    }
    if(skill.roarPulses){
      let i=skill.timeline.hits.length-1;
      while(i>=0&&skill.timeline.hits[i]!.activeTicks[0]>raw)i--;
      if(i<0)return;
      const h=skill.timeline.hits[i]!,dt=raw-h.activeTicks[0];
      const f=i===0&&dt<2?0:dt<2?1:dt<5?2:i===skill.timeline.hits.length-1?3:1;
      const a=clamp((11-dt)/6),w=h.hitbox.x[1]*2*size;
      at(this.main,'voidHowl',f,0,-121,w*.58,163,a*.94,.5,.63);
      at(this.accent,'vortex',Math.min(3,Math.floor(dt*.66)),0,-19,w*.83,109,.54*a);
      return;
    }
    if(skill.stagedSequence&&id==='ek_unicorn_sweep'){
      at(this.main,'spin',Math.floor(raw/2)%4,5,-52,338,148,clamp(raw/4)*clamp((40-raw)/7));
      return;
    }
    if(skill.stagedSequence&&id==='van_d'){
      const t=raw-skill.timeline.hits.at(-1)!.activeTicks[0];
      if(t<0)at(this.main,'thrust',Math.floor(raw/2)%4,48,-54,229,87,clamp((raw-4)/4));
      else at(this.main,'slash',Math.min(3,Math.floor(t/3)),42,-62,284,171,clamp((17-t)/7));
      return;
    }
    if(skill.stagedSequence&&id==='sm_z'){
      const t=raw-skill.timeline.hits.at(-1)!.activeTicks[0];
      if(t<0)at(this.main,'thrust',Math.floor(raw/2)%4,58,-48,168,82,clamp(raw/4));
      else at(this.main,'rise',Math.min(3,Math.floor(t/3)),62,-67,205,161,clamp((14-t)/5));
      return;
    }
    if(id==='rog_excel_strike'&&skill.timeline.hits[0]?.sweep){
      const t=raw-skill.timeline.hits.at(-1)!.activeTicks[0];
      if(t<0)at(this.main,'knifeStorm',Math.floor(raw/2)%4,0,-56,193,135,.8,.5,.5,raw*.37);
      else at(this.main,'rubble',Math.min(3,Math.floor(t/3)),0,2,360*size,162,clamp((16-t)/5),.5,.99);
      return;
    }
    if(input.projectile&&['brawler_a','brawler_s','brawler_q','brawler_f'].includes(id)){
      // Keep a visible release at point-blank range, even if the first
      // projectile has already collided by the time this frame is painted.
      const pr=skill.formSpec?.projectile;
      const pair=pr&&'salvo' in pr&&pr.salvo===2;
      const t=raw-(pr?.spawnAtRawTick??first);
      const local=t-(pair&&t>=5?9:0);
      if(local>=-5&&local<4){
        const x=input.handX+Math.max(0,local*7);
        const size=id==='brawler_f'?88:71;
        at(this.main,key,id==='brawler_a'?1:0,x,input.handY,size,69,
          clamp((local+6)/4)*clamp((4-local)/4),.5,.5,-.18+local*.05);
      }
      return;
    }
    if(input.projectile&&(id==='vag_e'||id==='ek_a'||id==='crusader_s')){
      const fx=id==='vag_e'?'lotusPalm':id==='ek_a'?'leafWheel':'sunCross';
      if(elapsed>=-7&&elapsed<3)at(this.main,fx,0,input.handX+11,input.handY,
        161,106,clamp((elapsed+8)/5)*clamp((3-elapsed)/3));
      return;
    }
    if(id==='mk_instant_punch'&&skill.pullOnRepeat){
      if(elapsed< -3)return;
      if(raw<16){
        const t=clamp((elapsed+4)/4)*clamp((16-raw)/4);
        at(this.main,'fist',elapsed<0?0:elapsed<3?1:2,17,-57,290*t,132,t,.05,.5);
      }else if(input.returnCut){
        const t=clamp((raw-16)/12),x=216-123*t;
        at(this.main,'fist',raw<29?1:2,x,-61,155,104,clamp((34-raw)/5),.53,.5,.24*(1-t));
        at(this.accent,'rubble',1+Math.floor(raw/3)%2,x,-9,137,70,.65,.5,1);
      }
      return;
    }
    if((id==='launcher_s'||id==='launcher_e'||id==='brawler_e')&&skill.formSpec?.projectile){
      const shell=id!=='brawler_e',projectile=skill.formSpec.projectile;
      const count='salvo' in projectile?projectile.salvo??1:1;
      const age=elapsed-clamp(Math.floor((elapsed+3)/9),0,count-1)*9;
      const o=muzzle??{x:input.handX,y:input.handY,angle:0};
      if(shell && age>=-2&&age<7){
        const f=clamp(Math.floor(age/1.6),0,3);
        at(this.main,'muzzle',f,o.x,o.y,100,74,clamp((7-age)/6),.1,.5,o.angle);
        at(this.accent,'rocket',0,o.x+12,o.y,63,43,clamp((3-age)/4),.2,.5,o.angle);
      }else if(!shell&&raw<(projectile.spawnAtRawTick??first))at(this.main,'bottle',0,o.x,o.y,54,49,clamp((elapsed+6)/3),.5,.5,elapsed*.2);
      return;
    }
    if((ch&&id==='van_doom_pierce'&&!end)||(id==='ek_w'&&skill.timeline.hits[0]?.sweep)){
      if(age<0)return;
      const slam=id==='ek_w'&&step===2;
      at(this.main,slam?'rubble':id==='ek_w'?'slash':'spin',frame,slam?120:0,slam?3:-47,
        (slam?386:476)*size,177,fade,.5,slam?.97:.5,slam?0:(step%2?-.11:.17),step%2?-1:1);
      return;
    }
    if((ch&&(id==='witch_f'||id==='st_tornado_kick'))||(rekka&&id==='van_w'&&cv!.rekkaStageIndex<9)){
      if(age<0)return;
      const witch=id==='witch_f',pole=id==='van_w';
      const w=(pole?528:witch?312:286)*size;
      if(witch&&end){
        at(this.main,'rubble',frame,0,4,365*size,125,fade,.5,.95);
        at(this.accent,'spin',frame,0,-3,w,75,fade*.73);
      }else{
        const kick=id==='st_tornado_kick';
        at(this.main,'spin',frame,0,kick?end?-14:-63:-51,w,pole?187:122,fade,.5,.5,step%2?.12:-.09,step%2?-1:1);
        if(kick)at(this.accent,'kick',frame,32,end?-16:-71,151,94,fade*.79,.15,.5);
        if(pole)at(this.accent,'slash',frame,step%2?-91:91,-67,w*.49,114,fade*.85,.5,.5,.06,step%2?-1:1);
      }
      return;
    }
    if((id==='exorcist_s'||id==='ek_d'||id==='dk_a'||id==='asura_wave_burst'||id==='avenger_s')&&skill.timeline.hits[0]?.sweep){
      const hit=skill.timeline.hits[0];
      const w=(hit.hitbox.x[1]-hit.hitbox.x[0])*size;
      const n=clamp(Math.floor(elapsed/3),0,3);
      const a=elapsed<0?0:clamp((16-elapsed)/6);
      const ground=id==='exorcist_s'||id==='ek_d';
      at(this.main,ground?'rubble':key,n,0,ground?6:-49,w,174,a,.5,ground?.95:.5);
      if(ground)at(this.accent,'seal',n,0,-7,w,92,a*.67);
      return;
    }
    if(id==='wm_draw_sword_ex'&&skill.timeline.hits[0]?.sweep&&bank.has('skySever')){
      const hit=skill.timeline.hits[0];
      const dt=raw-hit.activeTicks[0],power=cv?.chargeRatio??0;
      const tier=skill.formSpec?.charge?.tiers[cv?.chargeTier??0];
      const width=(hit.hitbox.x[1]-hit.hitbox.x[0])*size*(tier?.scaleX??1);
      if(dt<-3){
        at(this.main,'skyGlint',power>.66?2:dt<-10?0:1,input.handX,input.handY,
          139+164*power,112,.95);
      }else if(dt<15){
        const f=dt<-1?0:dt<1?1:dt<8?2:3;
        const opacity=clamp((15-dt)/9);
        at(this.main,'skySever',f,0,-54,width,166*size,opacity,.5,.59,-.035);
        if(f===2&&this.main.visible)this.main.scale.x=width/this.main.texture.width;
        at(this.accent,'skyGlint',dt<4?2:3,106,-60,width*.51,114,opacity*.78,.5,.5,.15);
      }
      return;
    }
    if(skill.timeline.hits[0]?.sweep && bank.has('drawCircle')){
      const follow=input.returnCut?skill.timeline.hits[1]:undefined;
      const back=!!follow&&raw>=follow.activeTicks[0]-3;
      const hit=back?follow:skill.timeline.hits[0];
      const t=raw-hit.activeTicks[0];
      const tier=skill.formSpec?.charge?.tiers[cv?.chargeTier??0];
      const width=(hit.hitbox.x[1]-hit.hitbox.x[0])*size*(tier?.scaleX??1);
      const scale=clamp(width/640,.7,1.35);
      if(t<-2){
        at(this.main,'drawCircle',0,input.handX,input.handY,102,48,clamp((t+12)/9)*.95);
      }else if(t<13){
        const frame=t<0?1:t<6?2:3;
        const alpha=t<0?.8:clamp((13-t)/7);
        at(this.main,'drawCircle',frame,0,-57,width,Math.min(182,166*scale),alpha,.5,.5,back?.024:-.024,back?-1:1,
          back?input.weapon==='katana'?0xffb8bd:0xcdedff:0xffffff);
        // Keep the width of the blade edge tied to the actual radial hit,
        // even when a charge or a set increases its reach.
        if(this.main.visible && frame===2)this.main.scale.x=(back?-1:1)*width/this.main.texture.width;
        if(frame===2)at(this.accent,'drawCircle',0,back?-57:69,-50,241,57,alpha*.74);
      }
      return;
    }
    if (id==='br_flame_kick_x'||id==='br_flame_knee_a'||id==='cw_astra_breath_x'){
      const flaming=id!=='cw_astra_breath_x',knee=id==='br_flame_knee_a',high=input.pose===3;
      const x=(flaming?knee?30:high?52:61:108)*stature;
      const y=(flaming?knee?-70:high?-96:-64:-56)*stature;
      const hit=skill.timeline.hits.find(h=>raw>=h.activeTicks[0]-1&&raw<=h.activeTicks[1]+1);
      if(hit){
        const r=clamp((raw-hit.activeTicks[0]+1)/(hit.activeTicks[1]-hit.activeTicks[0]+1));
        at(this.main,'fire',Math.min(3,1+Math.floor(r*3)),x,y,Math.max(75,hit.hitbox.x[1]-x),flaming?80:118,1,.03,.5,flaming?high?-.25:-.08:.08);
      }
      return;
    }
    if (id==='ds_vallacre_grasp'||id==='ds_vallacre_slash'||id.startsWith('smk_sin_')){
      at(this.main,'claw',frame,reach*.55,-70,reach,148,fade,.5,.5,step%2?-.7:0);
      return;
    }
    if(skill.timeline.hits[0]?.vfxType==='scud_stomp'||skill.timeline.hits[0]?.vfxType==='revolver_barrage'){
      let i=skill.timeline.hits.length-1;
      while(i>=0&&skill.timeline.hits[i]!.activeTicks[0]>raw)i--;
      const hit=skill.timeline.hits[i];
      if(!hit)return;
      const dt=raw-hit.activeTicks[0];
      if(hit.vfxType==='scud_stomp'){
        at(this.main,'rubble',Math.floor(dt/2),0,4,381,143,clamp((9-dt)/5),.5,1);
      }else if(dt<6){
        const shot=muzzle??{x:input.handX,y:input.handY,angle:0};
        const power=hit.vfxType==='revolver_finale',n=Math.min(3,Math.floor(dt+1)),alpha=clamp(1-dt/6);
        at(this.main,power?'crossfire':'muzzle',n,shot.x,shot.y,power?177:72,96,alpha,.07,.5,shot.angle);
        at(this.accent,'bullet',1,shot.x,shot.y,clamp(52+dt*33,60,172),36,alpha*.87,0,.5,shot.angle);
        const other=input.secondMuzzle;
        if(other)at(this.second,'muzzle',n,other.x,other.y,74,61,alpha,.04,.5,other.angle);
      }
      return;
    }
    if(rekka&&skill.formSpec?.rekka?.quickShotTicks){
      const stages=skill.formSpec.rekka.stages;
      const dt=cv!.rekkaStageTick-stages[step]!.hit.activeTicks[0];
      if(dt<0||dt>=6)return;
      const last=step===stages.length-1;
      const o=muzzle??{x:input.handX,y:input.handY,angle:0};
      const n=clamp(dt,0,3),alpha=clamp((6-dt)/5);
      at(this.main,'muzzle',n,o.x,o.y,last?143:109,92,alpha,.06,.5,o.angle);
      if(dt<2)at(this.accent,'bullet',1,o.x+dt*104,o.y,last?240:177,38,alpha,.03,.5,o.angle);
      return;
    }
    if(key==='muzzle'||key==='bullet'||(muzzle&&['rocket','beam','fire'].includes(key))){
      const o=muzzle??{x:input.handX,y:input.handY,angle:0};
      const shotId=id==='rg_western_fire';
      const shotAge=shotId?raw-5:age;
      if(shotAge<0)return;
      const storm=gunStorm.has(id);
      const continuous=ch&&(key==='fire'||key==='beam');
      const t=continuous?1:clamp(1-shotAge/(storm?6:7));
      const angle=o.angle;
      const volley=id==='rg_fast_draw_storm'&&(end||step%3===1);
      const width=volley?end?230:146:shotId?94:end?125:storm?73:54;
      const n=Math.min(3,Math.floor(shotAge*.73));
      at(this.main,continuous?key:volley?'crossfire':'muzzle',continuous?1+Math.floor(shotAge/2)%3:n,
        o.x,o.y,continuous?Math.max(reach-o.x,174):width,continuous?135:volley?133:76,t,volley?.12:.025,.5,angle);
      if(storm&&!quiet){
        const slope=(step%3-1)*.24;
        const other=input.secondMuzzle??(id==='rg_fast_draw_storm'?undefined:{x:-27,y:-56,angle:slope,dir:-1});
        if(other)at(this.second,'muzzle',n,other.x,other.y,72,56,t*.95,0,.5,other.angle,other.dir);
        at(this.accent,'bullet',1,o.x,o.y,Math.min(186,43+shotAge*26),36,t*.82,0,.5,o.angle);
      }
      return;
    }
    if(id==='st_awakening_power_kick'){
      const strike=skill.timeline.hits.at(-1)?.activeTicks[0]??40;
      const age=raw-strike;
      if(age<0){
        const u=clamp(raw/strike);
        at(this.main,'spin',1+Math.floor(raw/4)%2,61,-9,246-147*u,78,.73*clamp(u*4));
        at(this.accent,'charge',Math.floor(u*3),40,-25,32+47*u,34+42*u,u);
      }else if(age<16){
        at(this.main,'kick',Math.min(3,Math.floor(age/2)),22,-52,clamp(reach*1.2,205,355),165,clamp((16-age)/7),0,.6);
        at(this.accent,'rubble',Math.floor(age/3),91,0,191,85,clamp((12-age)/8),.5,1);
      }
      return;
    }
    if(input.projectile&&!ch&&!rekka){
      // A point-blank shot can be consumed before the next render. Show the
      // ammunition at the hand even when no in-flight node survives this step.
      if(['el_lantern_firebomb','summoner_mark_target','battle_mage_chaser_launch','witch_a'].includes(id)){
        if(elapsed>=-7&&elapsed<5)at(this.main,key,1,input.handX+9,input.handY,61,61,clamp((elapsed+8)/5)*clamp((5-elapsed)/5));
        return;
      }
      // A small departure glint rather than a duplicate full-size projectile.
      if(elapsed>=-6&&elapsed<4){
        const a=clamp((elapsed+7)/5)*clamp((4-elapsed)/5);
        at(this.main,'charge',elapsed<0?0:1,input.handX,input.handY,55,55,a*.7);
      }
      return;
    }
    if(input.field&&!ch&&!rekka){
      const t=clamp(raw/Math.max(1,first));
      const power=clamp((skill.timeline.totalTicks-raw)/6);
      at(this.main,'seal',Math.floor(t*3),0,2,100*stature,44,power*.7);
      return;
    }
    if(ch&&ch.phase==='startup'||ch&&age<0){
      if(id!=='rg_moving_shot')at(this.main,'charge',0,input.handX,input.handY,49,49,.75);
      return;
    }
    if(bladeDance.has(id)){
      const rising=step%2===0;
      const sword=id==='wm_illusion_sword_dance';
      const blade=sword||id==='sm_w'||id==='sm_d'?rising?'rise':'slash':key;
      if(end && sword && input.weapon==='bludgeon'){
        const t=ch!.elapsedTicks-4;
        if(t>=0)at(this.main,'bluntShock',t<2?0:t<4?1:t<10?2:3,95,4,366*size,172*size,clamp((17-t)/6),.5,.98);
      }else if(end&&sword){
        at(this.main,'slash',frame,77,-64,169,134,fade*.8,.5,.5,.05);
      }else{
        const w=clamp((end?282:218)*size,145,346);
        const angle=rising?-.14:-.13;
        at(this.main,blade,frame,20+w*.4,-65,w,Math.min(180,w*.77),fade,.5,.5,angle);
        if(!quiet&&!end)at(this.second,blade,Math.max(0,frame-1),w*.34,-72,w*.78,120,fade*.32,.5,.5,angle+.12);
      }
      return;
    }
    if(key==='frag'||key==='shock'||key==='frostGrenade'){
      const distance=clamp(reach*.42,76,148);
      if(elapsed<0){
        const u=clamp(raw/first);
        at(this.main,key,0,input.handX+(distance-input.handX)*u,input.handY*(1-u)-22*u-51*Math.sin(u*Math.PI),75,56,1,.5,.5,1.5*u);
      }else at(this.main,key,1+Math.floor(elapsed/4),distance,3,194,133,clamp((13-elapsed)/5),.5,.93);
      return;
    }
    if(key==='axeSlam'||key==='paperFan'){
      const slam=key==='axeSlam';
      const extent=slam?end?285:213:178;
      at(this.main,key,end||age>=3?1:0,slam?92:84,slam?4:-58,extent,slam?170:108,fade,.5,slam?.96:.5);
      return;
    }
    if(key==='grasp'){
      at(this.main,key,Math.floor(raw/5),105,3,168,158,clamp((23-raw)/5),.5,.96);
      return;
    }
    if(key==='dome'||key==='kazan'){
      // TechniqueArt owns the persistent world stamp, including its duration.
      at(this.main,key==='kazan'?'seal':'charge',frame,input.handX,input.handY,58,54,clamp((10-raw)/6)*.81);
      return;
    }
    if(key==='silver'||key==='revolver'||key==='overdrive'||key==='flow'){
      const blade=key==='overdrive',stance=key==='flow';
      const y=stance?-35:blade?-66:-89;
      const i=stance?Math.floor(raw/3)%4:Math.min(3,Math.floor(cue.fraction*4));
      at(this.main,key,i,stance?8:37,y,stance?132:blade?122:93,stance?82:blade?135:86,
        clamp((skill.timeline.totalTicks-raw)/4)*.92,.5,.5,stance?-.07*raw:0);
      return;
    }
    if(skill.buffEffect&&!skill.timeline.hits.length||empower.has(key)){
      const n=Math.min(3,Math.floor(4*cue.fraction));
      at(this.main,key,n,0,4,164*stature,144*stature,clamp((skill.timeline.totalTicks-raw)/5)*.8,.5,1);
      return;
    }
    if(key==='kick'||key==='roar'||key==='thunderTiger'){
      const y=key==='kick'?-43:-67;
      at(this.main,key,frame,17,y,clamp(reach,135,282),143,fade,.03,.6);
    }else if(ground.has(key)){
      at(this.main,key,frame,reach*.53,3,Math.min(340,reach*1.26),key==='lightning'||key==='pillar'?260:175,fade,.5,.99);
    }else if(key==='seal'||key==='vortex'){
      at(this.main,key,frame,reach*.36,2,reach*1.38,reach*.72,fade,.5,.8);
    }else if(key==='spin'||key==='tornado'){
      const high=key==='tornado';
      at(this.main,key,frame,high?62:21,-50,Math.max(180,reach*1.62),high?207:115,fade,.5,.5,high?0:(step%2?.17:-.13));
    }else if(key==='fist'||key==='thrust'||key==='lance'||key==='lash'){
      const x=key==='fist'?input.handX-22:12;
      const y=key==='fist'?input.handY:-59;
      at(this.main,key,frame,x,y,Math.max(106,reach-x),105,fade,.09,.5,step%2?-.08:.02);
    }else if(physical.has(key)){
      const x=rekka||ch?clamp((age+1)/5):clamp(raw/Math.max(1,first)),flight=x*reach;
      const y=input.handY-Math.sin(x*Math.PI)*54;
      const angle=['hawkGun','star','brick','disk'].includes(key)?(rekka||ch?age:raw)*.28:0;
      at(this.main,key,0,flight,y,key==='needle'?121:82,72,clamp(x*3)*clamp(1-age/8),.5,.5,angle);
    }else if(units.has(key)){
      at(this.main,key,age>=0?1:0,Math.max(50,reach*.44),0,220,160,age<0?clamp(raw/6)*.65:fade,.5,1);
    }else{
      const compact=skill.slotKey==='X'||skill.slotKey==='Z';
      const w=clamp(reach*1.13,compact?94:142,compact?184:352);
      const angle=key==='rise'?-.22:key==='blood'||key==='slash'?step%2?-.75:.12:0;
      at(this.main,key,frame,w*.43,-58,w,compact?102:166,fade,.5,.5,angle);
    }
  }
}
