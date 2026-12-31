import type {AABB3D,ActiveBuffInstance, SkillDefinition, SkillHitEvent, ElementType, Facing, Vec3, WeaponSubType, CombatEvent, WeaponRules} from './types';
import {clamp,WALKABLE_X_MIN,WALKABLE_X_MAX} from './physics';
import {splitBeats} from './skillRhythm';
import {isStudioTimeline} from './hitboxStudio';

type Actor=Vec3&{hp:number;maxHp:number;facing:Facing;buffs:ActiveBuffInstance[];activeSkill:SkillDefinition|null;
  skillTick:number;skillEffectiveTotalTicks:number;skillRawTotalTicks:number};
type Target=Vec3&{hp:number;invulnTicks:number;def:{anchored:boolean;tier:string;hurtboxHalfW:number};
  vx:number;vz:number;state:string;hitstunTicks:number;agnesEyeOpen?:boolean;spinDeflectActive?:boolean;
  reflectMode?:string|null;matekaShieldActive?:boolean;matekaBreakTicks?:number};
type Point={x:number;y:number};
type Area=Point&{ends:number;radius:number;durability:number;capacity:number};
type Pending={at:number;from:Vec3;target:Target;damage:number;source:string;radius:number;flavor:string;exclude?:boolean;chaser?:boolean};
const has=(p:Actor,id:string)=>p.buffs.some(b=>b.id===id&&b.remainingTicks>0);
const inside=(p:Point,q:Point,r:number)=>Math.hypot(p.x-q.x,(p.y-q.y)*1.55)<=r;
const open=(e:Target)=>e.hp>0&&e.invulnTicks<=0&&!(e.agnesEyeOpen||e.spinDeflectActive||e.reflectMode||
  e.matekaShieldActive&&!(e.matekaBreakTicks&&e.matekaBreakTicks>0));
const isHeavy=(e:Target)=>e.def.anchored||e.def.tier==='boss';
const elementByCast:Record<string,ElementType>={
  el_lantern_firebomb:'fire',el_halloween_buster:'fire',el_flame_strike:'fire',el_void:'dark',
  el_black_hole:'dark',el_lightning_strike:'light',el_sky_assault:'light',el_ice_wall:'ice',el_arctic_burst:'ice',
};
const uppercuts=new Set(['wm_upper_slash','nv_upper_slash','bz_upper_slash','soul_bender_z','asura_z',
  'grappler_z','st_uppercut','brawler_z','nen_master_z','ek_z']);
const wheels=new Set(['wm_wave_wheel','nv_wave_wheel','asura_s']);
const throws=new Set(['st_suplex','grappler_a']);
const chaserExclusions=new Set(['battle_mage_g','battle_mage_e','battle_mage_r','battle_mage_t','bm_true_awakening']);
export function guardFrame(p:Actor){
  const window=p.activeSkill?.timeline.superArmorTicks;
  if(!window)return false;
  const raw=Math.round(p.skillTick*p.skillRawTotalTicks/Math.max(1,p.skillEffectiveTotalTicks));
  return raw>=window[0]&&raw<=window[1];
}
function gain(p:Actor,id:string,name:string,duration:number,power=0,speed=0){
  const b=p.buffs.find(b=>b.id===id);
  if(b){b.remainingTicks=duration;return;}
  p.buffs.push({id,name,remainingTicks:duration,strBonus:0,attackSpeedPct:0,moveSpeedPct:speed,skillAttackPct:power,physCritPct:0,bleedingTargetBonusPct:0});
}
export const isTigerStrike=(s:SkillDefinition)=>s.id==='nen_master_x'&&s.timeline.hits.length===5;

// Timelines here are per-cast copies; editing one never changes the data tables or an older input tape.
/** A single ballistic arc ends at the first damage beat. Raw time scales
 * with attack speed, so the impact and the player's feet always coincide. */
export function ruptureStep(
  p:{z:number;vz:number;skillRawTotalTicks?:number;skillEffectiveTotalTicks?:number},
  s:SkillDefinition,
  tick:number,
  rules:WeaponRules,
  prevTick = tick - 1,
){
  if(isStudioTimeline(s))return 1;
  // V36 (Batch 0 Slice A): wm_instant_flash telescopes exact 14 raw ticks (1120 * 14/60 = 261.33px) at ANY attack speed!
  if(rules>=36 && s.id==='wm_instant_flash'){
    return Math.max(0, Math.min(14, tick) - Math.min(14, Math.max(0, prevTick)));
  }
  // V36 (Batch 0 Slice A): wm_meteor_fall leaps to z=155 during [1,14], hovers [15,42], slams to z=0 across [43,50]!
  if(rules>=36 && s.id==='wm_meteor_fall'){
    if(tick<=14){
      const targetZ=Math.round((Math.max(1,tick)/14)*155);
      p.z=Math.max(p.z,Math.min(155,targetZ));
      p.vz=0;
      return 0;
    }
    if(tick<=42){
      p.z=155;
      p.vz=0;
      return 0;
    }
    if(tick<=50){
      const frac=Math.max(0,1-(tick-42)/8);
      p.z=Math.round(155*frac);
      p.vz=0;
      return 0;
    }
    p.z=0;
    p.vz=0;
    return 0;
  }
  if(rules<31||s.id!=='bz_outrage_break')return 1;
  const landing=s.timeline.hits[0]?.activeTicks[0]??18;
  if(tick>=landing){p.z=0;p.vz=0;return 0;}
  if(tick<3)return 0;
  const u=(tick-2)/(landing-2);
  const z=4*76*u*(1-u);
  p.vz=(z-p.z)*60;
  p.z=z;
  return 1.85;
}

export function classTechnique(s:SkillDefinition,p:Actor,sub:WeaponSubType,rules:WeaponRules){
  if(rules<14||isStudioTimeline(s))return s;
  const id=s.id;
  let result=s;
  const patch=(part:Partial<SkillDefinition['timeline']>)=>{result={...result,timeline:{...result.timeline,...part}};};
  const edit=(fn:(h:SkillHitEvent,i:number)=>SkillHitEvent)=>patch({hits:result.timeline.hits.map(fn)});
  if(uppercuts.has(id)){
    const h=s.timeline.hits[0];
    patch({superArmorTicks:[1,h.activeTicks[1]]});
    edit(b=>({...b,damageMode:id==='asura_z'?'magical_fixed':id==='grappler_z'?'physical_fixed':b.damageMode,
      hitbox:{...b.hitbox,x:[0,Math.min(152,b.hitbox.x[1])]},vfxType:id==='ek_z'?'shield_bash':b.vfxType}));
  }
  if(wheels.has(id)){
    if(s.timeline.hits.length===1)result=splitBeats(s,[0,15],12);
    patch({invulnTicks:[5,25],dashVelocityX:30});
    edit((h,i)=>({...h,damageMode:id==='asura_s'?'magical_fixed':h.damageMode,
      hitbox:{x:i?[-51,195]:[0,117],y:i?[-73,73]:[-36,36],z:[0,135]},
      launch:{x:i?132:0,y:0,z:i?339:0},vfxType:i?'wave_burst':'wave_wheel'}));
  }
  if(throws.has(id)){
    patch({invulnTicks:[4,Math.min(24,s.timeline.totalTicks-1)],dashVelocityX:85});
    edit(h=>({...h,hitbox:{x:[0,107],y:[-34,34],z:[0,123]},launch:{x:-92,y:0,z:274}}));
  }
  if(id==='avenger_a'){
    result=splitBeats(s,[0,9]);
    patch({dashVelocityX:0});
    edit((h,i)=>({...h,hitbox:{...h.hitbox,x:[0,202]},statusInflict:i?{type:'immobilize',chance:.72,basePower:1}:null}));
  }
  if(id==='avenger_s'){
    result={...s,isGrab:false};
    patch({invulnTicks:null,dashVelocityX:0});
    if(has(p,'form:avenger_r'))result=splitBeats(result,[0,7,15]);
    edit((h,i)=>({...h,hitbox:{x:[-46,216+31*i],y:[-72,72],z:[0,126]},vfxType:'ground_slam'}));
  }
  if((id==='avenger_s'||id==='avenger_a')&&has(p,'form:avenger_r')){
    result={...result,cooldownSec:s.cooldownSec*1.15};
    edit(h=>({...h,percentValue:Math.round(h.percentValue*1.23),fixedValue:Math.round(h.fixedValue*1.23)}));
  }
  if(id==='ds_a'){
    const origStatus=s.timeline.hits[0]?.statusInflict??null;
    result=splitBeats(s,[0,4,8,12,16,20]);
    patch({dashVelocityX:0});
    // Only two or three fissures overlap a standing target.
    // V36 (#12): Preserve ds_a bleeding on ALL fissures so close standing targets reliably roll bleeding.
    edit((h,i)=>({...h,percentValue:Math.round(h.percentValue*2.4),fixedValue:Math.round(h.fixedValue*2.4),
      hitbox:{...h.hitbox,x:[i*48,105+i*48]},
      ...(rules>=36&&origStatus?{statusInflict:{...origStatus}}:{}),
    }));
  }
  if(id==='ds_q'){
    result=splitBeats(s,[0,8,16,24]);
    patch({dashVelocityX:0});
  }
  if(id==='nen_master_s')patch({hits:[],dashVelocityX:0,invulnTicks:null});
  // Retain the initial wave used by the existing W talisman, then switch X.
  if(id==='nen_master_w')edit(h=>({...h,hitbox:{...h.hitbox,x:[-36,264]}}));
  if(id==='nen_master_x'&&has(p,'form:tiger')){
    result=splitBeats(s,[0,5,10,15,22],8);
    edit((h,i)=>({...h,hitbox:{...h.hitbox,x:[0,148+12*i],y:[-43,43]},
      statusInflict:i===4?{type:'electrocution',chance:1,basePower:850}:null}));
    patch({dashVelocityX:56});
  }
  if(id==='spitfire_q'){
    if(sub==='bowgun')result=splitBeats(s,[0,4,8]);
    edit((h,i)=>({...h,hitbox:{x:[6,sub==='bowgun'?277:435],y:sub==='bowgun'?[-70+20*i,30+20*i]:[-26,26],z:[0,110]},statusInflict:null}));
  }
  if(id==='kun_g')patch({invulnTicks:[1,11]});
  if(id==='kun_a'){
    const air=p.z>0;
    result=splitBeats(s,air?[0,5]:[0,5,10,15]);
    if(air)edit((h,i)=>({...h,activeTicks:[1+i*5,4+i*5],hitbox:{...h.hitbox,z:[-160,95]}}));
    patch({dashVelocityX:0,totalTicks:air?18:38});
  }
  if(id==='soul_bender_h'){
    patch({dashVelocityX:794,invulnTicks:[1,20]});
    edit(h=>({...h,hitbox:{x:[-135,283],y:[-58,58],z:[0,140]},...(rules>=36?{}:{statusInflict:null}),launch:{x:0,y:0,z:0}}));
  }
  if(id==='launcher_s')edit(h=>({...h,launch:{x:42,y:0,z:0},hitbox:{x:[0,437],y:[-33,33],z:[0,105]}}));
  if(id==='alt_bait')patch({hits:[],dashVelocityX:0});
  if(id==='grappler_g'||id==='battle_mage_g')patch({dashVelocityX:0});
  if(s.isGrab&&has(p,'buff_grappler'))patch({superArmorTicks:[1,result.timeline.hits.at(-1)?.activeTicks[1]??16],
    dashVelocityX:Math.max(212,result.timeline.dashVelocityX)});
  return result;
}

export class ClassEffects {
  private castScale=1;
  barrier?:Area;
  circle?:Area;
  private circleBuff?:ActiveBuffInstance;
  lights:ElementType[]=[];
  chasers=0;
  loadedElement?:ElementType;
  private nextOrb=0;
  private lastOrb=-1;
  private orbReadyAt=0;
  private marked=new Map<Target,number>();
  private repent=new Map<Target,number>();
  private pending:Pending[]=[];
  private shadows:Target[]=[];
  private duel=false;
  private primary?:Target;
  private lastPayment=0;
  private charged=false;
  constructor(readonly enabled:boolean, readonly v26 = false, readonly v36 = false){}
  enterTiger(p:Actor){if(this.enabled)gain(p,'form:tiger','龙虎长啸',1200,13,12);}
  pendingShadows(){return this.shadows;}
  trackShadow(s:SkillDefinition,i:number,box:AABB3D,enemies:Target[]){
    if(!this.enabled||s.id!=='ds_q'||isStudioTimeline(s))return true;
    let target=this.shadows[i];
    if(!target)return false;
    if(!open(target)||!enemies.includes(target)){
      const next=this.duel?undefined:enemies.find(e=>open(e)&&inside(e,target,240*this.castScale));
      if(!next)return false;
      target=this.shadows[i]=next;
    }
    // Keep the normal damage, hitstop and item pipeline. Each apparition owns one victim.
    box.xMin=target.x-42*this.castScale;box.xMax=target.x+42*this.castScale;
    box.yMin=target.y-28*this.castScale;box.yMax=target.y+28*this.castScale;
    box.zMin=target.z;box.zMax=target.z+112;
    return true;
  }
  effects(){return this.pending;}
  penitents(){return this.repent.keys();}
  provoked(){return this.marked.keys();}
  clear(){
    this.barrier=this.circle=this.primary=undefined;this.circleBuff=undefined;this.lights=[];this.chasers=0;this.nextOrb=0;this.loadedElement=undefined;
    this.lastOrb=-1;this.orbReadyAt=0;this.marked.clear();this.repent.clear();this.pending=[];this.shadows=[];this.lastPayment=0;this.charged=false;
  }
  accepts(s:SkillDefinition,p:Actor){
    return !this.enabled||s.id!=='spitfire_q'||has(p,'buff_spitfire');
  }
  begin(s:SkillDefinition,p:Actor,tick:number,enemies:Target[],arena=false,crystal?:ElementType|null,rate=1,walkXMax=WALKABLE_X_MAX,areaScale=1){
    if(!this.enabled||isStudioTimeline(s))return;
    this.castScale=areaScale;
    this.primary=undefined;this.lastPayment=0;this.charged=false;
    this.shadows=[];this.duel=arena;
    const id=s.id;
    if(id==='nen_master_s')this.barrier={x:p.x,y:p.y,radius:134*areaScale,ends:tick+360,
      capacity:Math.round(p.maxHp*.42*rate),durability:Math.round(p.maxHp*.42*rate)};
    if(id==='nen_master_w')this.enterTiger(p);
    if(id==='spitfire_g')this.loadedElement=crystal??undefined;
    if(id==='nv_kazan_circle'){
      const effect=p.buffs.find(b=>b.id==='buff_kazan');
      this.circleBuff=effect&&{...effect};
      this.circle={x:clamp(p.x+72*p.facing,WALKABLE_X_MIN,walkXMax),
        y:p.y,radius:156*areaScale,ends:tick+(effect?.remainingTicks??2700),durability:1,capacity:1};
    }
    if(id==='el_elemental_burn')this.lights=[];
    if(id==='battle_mage_g'){this.chasers=2;this.nextOrb=tick+90;}
    if(id==='alt_bait'){
      gain(p,'form:taunt','挑衅',Math.round(480*rate),12);
      for(const e of enemies)if(inside(p,e,(arena?163:244)*areaScale)&&open(e))this.marked.set(e,tick+Math.round(480*rate));
    }
    if(id==='ds_q'){
      const valid=enemies.filter(e=>open(e)&&inside(p,e,470*areaScale)).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x));
      if(valid.length)for(let i=0;i<(arena?Math.min(valid.length,4):4);i++){
        this.shadows.push(valid[i%valid.length]);
      }
    }
    const element=elementByCast[id];
    if(element&&has(p,'buff_elemental_burn')&&this.lights.at(-1)!==element)
      this.lights=[...this.lights.filter(x=>x!==element),element];
    if(id==='bz_thirst')this.pay(p,.06);
    if(id==='vag_g'){
      const b=p.buffs.find(v=>v.id==='vag_core_buff');
      if(b){b.attackSpeedPct=s.buffEffect?.attackSpeedPct??0;b.moveSpeedPct=s.buffEffect?.moveSpeedPct??0;}
    }
    if(id==='st_power_fist'&&arena){
      const b=p.buffs.find(v=>v.id==='buff_power_fist');
      if(b)b.attackSpeedPct=-8;
    }
  }
  private pay(p:Actor,ratio:number){
    const cost=Math.min(Math.floor(p.maxHp*ratio),Math.max(0,p.hp-Math.ceil(p.maxHp*.15)));
    p.hp-=cost;return cost;
  }
  charge(s:SkillDefinition,p:Actor,amount:number){
    if(!this.enabled||!amount)return;
    if(s.id==='bz_thirst'&&amount>=this.lastPayment+12){
      const b=p.buffs.find(v=>v.id==='buff_thirst');this.lastPayment=amount;
      if(b&&this.pay(p,.025))b.skillAttackPct+=4;
    }
    if(s.id==='vag_g'&&!this.charged&&amount>=30){
      const b=p.buffs.find(v=>v.id==='vag_core_buff');
      if(b){b.attackSpeedPct+=10;b.moveSpeedPct+=10;this.charged=true;}
    }
  }
  inCircle(p:Point){return !!this.circle&&inside(p,this.circle,this.circle.radius);}
  attackBonus(){
    if(!this.enabled)return 0;
    return this.lights.length*4;
  }
  statBonus(){return this.lights.length*45;}
  intellect(p:Actor){return this.statBonus()+(this.inCircle(p)?this.circleBuff?.strBonus??0:0);}
  critDamage(p:Actor){
    if(!this.enabled)return 0;
    return (has(p,'buff_power_fist')?16:0)+(has(p,'rog_core_buff')?26:0)+(has(p,'vag_core_buff')?17:0)+
      (has(p,'buff_death_by_revolver')?21:0)+(has(p,'sm_core_buff')?18:0)+
      (has(p,'buff_wm_flowing_frenzy')?15:0);
  }
  stagger(p:Actor){return this.enabled&&(has(p,'buff_power_fist')||has(p,'sm_core_buff'))?1.32:1;}
  aimAssist(p:Actor,sub:WeaponSubType){
    return this.enabled&&(has(p,'ek_core_buff')||has(p,'buff_launcher')||has(p,'buff_death_by_revolver')&&sub==='revolver')?18:0;
  }
  elements(p:Actor,skill:SkillDefinition,base:ElementType[]){
    if(!this.enabled)return base;
    const element=has(p,'buff_nen_master')?'light':has(p,'kun_core_buff')||skill.id==='launcher_s'||skill.id==='kun_a'?'fire':
      skill.id==='soul_bender_h'||skill.id==='avenger_s'?'dark':elementByCast[skill.id];
    if(!this.v36&&skill.id==='spitfire_q')return [this.loadedElement??base[0]??'fire'];
    return element?[...new Set([...base,element])]:base;
  }
  statusModifier(e:Target){return this.marked.has(e)?-35:0;}
  damageTaken(p:Actor,damage:number){
    if(!this.enabled)return damage;
    if(this.barrier&&inside(this.barrier,p,this.barrier.radius)){
      this.barrier.durability-=damage;
      if(this.barrier.durability<=0)this.barrier=undefined;
      return 0;
    }
    return Math.max(1,Math.round(damage*(has(p,'kun_core_buff')?.8:has(p,'buff_derange')?1.14:has(p,'form:tiger')?.9:1)));
  }
  taunted(e:Target){return this.marked.has(e);}
  redirected(e:Target){return this.repent.has(e);}
  redirect(tick:number,from:Target,to:Target,amount:number){
    this.queue(tick+1,from,to,amount,'crusader_q',0,'忏悔');
  }
  private queue(at:number,from:Vec3,target:Target,damage:number,source:string,radius:number,flavor:string,exclude=false,chaser=false){
    this.pending.push({at,from:{x:from.x,y:from.y,z:from.z},target,damage:Math.max(1,Math.round(damage)),source,radius,flavor,exclude,chaser});
  }
  canConnect(e:Target,s:SkillDefinition,h:SkillHitEvent){
    if(!this.enabled||isStudioTimeline(s))return true;
    if(s.id==='ds_q')return this.shadows[s.timeline.hits.indexOf(h)]===e&&open(e);
    if(wheels.has(s.id)&&s.timeline.hits[0]!==h)return !!this.primary;
    if(throws.has(s.id)||wheels.has(s.id)||s.id==='launcher_s')return !this.primary||this.primary===e;
    return true;
  }
  confirm(p:Actor,e:Target,s:SkillDefinition,h:SkillHitEvent,tick:number,cast:number,damage:number,arena:boolean,isGrabCannon?:boolean,walkXMax=WALKABLE_X_MAX){
    if(!this.enabled||isStudioTimeline(s))return;
    const id=s.id,heavy=this.v26 && isGrabCannon !== undefined ? isGrabCannon : isHeavy(e);
    if(!this.primary)this.primary=e;
    if(throws.has(id)&&!heavy){
      e.x=clamp(p.x-p.facing*62,WALKABLE_X_MIN,walkXMax);e.y=p.y;
      this.queue(tick+2,{...e,z:4},e,damage,id,(id==='grappler_a'?114+e.def.hurtboxHalfW:97)*this.castScale,'背摔震波',true);
    }
    if(!this.v26 && wheels.has(id)&&h===s.timeline.hits[0]&&!heavy){
      e.x=clamp(p.x+p.facing*55,WALKABLE_X_MIN,walkXMax);e.y=p.y;e.vx=0;
    }
    if(id==='crusader_q'&&!arena&&open(e))this.repent.set(e,tick+(heavy?64:214));
    if(id==='launcher_s')this.queue(tick+11,e,e,damage*.42,id,119*this.castScale,'延时爆裂');
    if(id==='soul_bender_h'){
      if(!this.v36&&!heavy){e.vx=e.vz=0;e.state='hitstun';e.hitstunTicks=24;}
      this.queue(tick+23,e,e,damage*.46,id,0,'暗影解缚');
    }
    if(has(p,'buff_battle_mage')&&this.lastOrb!==cast&&!chaserExclusions.has(id)){
      this.lastOrb=cast;
      this.chasers=Math.min(5,this.chasers+1);
      if(this.chasers&&tick>=this.orbReadyAt){
        this.chasers--;this.orbReadyAt=tick+18;
        this.queue(tick+10,{...p,z:78},e,damage*.31,id,0,'星纹追击',false,true);
      }
    }
  }
  tick<T extends Target>(p:Actor,targets:T[],tick:number,events:CombatEvent[],damage:(e:T,n:number,name:string)=>void){
    if(!this.enabled)return;
    if(p.activeSkill?.id!=='ds_q')this.shadows=[];
    if(this.barrier&&this.barrier.ends<=tick)this.barrier=undefined;
    if(this.circle&&this.circle.ends<=tick){this.circle=undefined;this.circleBuff=undefined;}
    const equipped=p.buffs.findIndex(b=>b.id==='buff_kazan');
    if(!this.inCircle(p)&&equipped!==-1)p.buffs.splice(equipped,1);
    else if(this.inCircle(p)&&equipped===-1&&this.circleBuff&&this.circle)
      p.buffs.push({...this.circleBuff,remainingTicks:this.circle.ends-tick});
    if(!has(p,'buff_elemental_burn'))this.lights=[];
    if(!has(p,'buff_spitfire'))this.loadedElement=undefined;
    if(!has(p,'buff_battle_mage'))this.chasers=0;
    else if(tick>=this.nextOrb){this.nextOrb=tick+90;this.chasers=Math.min(5,this.chasers+1);}
    for(const map of [this.marked,this.repent])for(const [e,end] of map)if(end<=tick||e.hp<=0||!targets.includes(e as T))map.delete(e);
    for(let i=this.pending.length-1;i>=0;i--){
      const b=this.pending[i];
      if(b.at>tick)continue;
      this.pending.splice(i,1);
      const target=b.target;
      if(!targets.includes(target as T)&&!b.radius)continue;
      const center=b.exclude?b.from:target;
      let amount=0;
      for(const e of [...targets]){
        if(!open(e)||e.z>150)continue;
        if(b.radius?(!inside(e,center,b.radius)||(b.exclude&&e===target)):target!==e)continue;
        damage(e,b.damage,b.flavor);amount+=b.damage;
      }
      if(amount&&b.chaser)gain(p,'form:chaser','星纹共鸣',270,8,6);
      events.push({tick,type:'runner_burst',secondary:true,skillId:b.source,x:center.x,y:center.y,z:b.radius?12:48,
        castOrigin:b.radius?undefined:b.from,value:amount,text:b.flavor});
    }
  }
}

/**
 * V36 (WS-0 #7): Brawler `buff_brawler` Taunt status-resist aura (-25 within 260px).
 * Takes `Math.min(techniqueMod, -25)` with `alt_bait` (-35) so they NEVER double-stack to -60.
 */
export function resolveBrawlerStatusModifierV36(
  techniqueMod: number,
  player: { x: number; y: number; buffs: readonly ActiveBuffInstance[] },
  target: { x: number; y: number },
  rules: number,
): number {
  if (rules < 36) return techniqueMod;
  const hasBrawler = player.buffs.some((b) => b.id === 'buff_brawler' && b.remainingTicks > 0);
  if (!hasBrawler) return techniqueMod;
  const dist = Math.hypot(target.x - player.x, target.y - player.y);
  return dist <= 260 ? Math.min(techniqueMod, -25) : techniqueMod;
}
