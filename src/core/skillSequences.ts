import { caption } from './displayNames';
// Timings are local 60 Hz simulation frames, before speed, pause or hitstop.
// A phase is (first frame, contact count, interval, share of the old total).
// Range, element and visual identity come from the actual class timeline.
// Never expand a summon, projectile or channel by copying its startup hit.
import type {SkillDefinition,SkillHitEvent} from './types';
import type {SkillFormSpecV36,UnifiedFieldSpecV36} from './skillPrimitives';

type Phase = readonly [number,number,number,number];
type Sequence = readonly [number,...Phase[]];
const schedule:Readonly<Record<string,Sequence>>={
  // Slash and impact are different parts of the attack.
  nv_mountain_wheel:[37,[13,3,3,48],[24,1,0,52]],
  bz_mountain_wheel:[37,[13,3,3,48],[24,1,0,52]],
  bz_outrage_break:[69,[18,1,0,13],[21,1,0,22],[26,6,5,65]],
  st_rising_dragon:[44,[8,4,4,54],[29,1,0,46]],
  st_rising_dragon_ex:[44,[8,4,4,54],[29,1,0,46]],
  rg_triple_tap:[38,[5,1,0,14],[12,2,5,34],[25,1,0,52]],
  spitfire_f:[28,[7,3,4,100]],
  nen_master_e:[62,[8,11,4,100]],
  avenger_w:[55,[9,8,4,100]],
  vag_z:[24,[6,3,4,100]],
  ds_f:[59,[10,12,3,100]],
  ds_h:[62,[11,3,5,58],[33,2,7,42]],
  ds_e:[79,[13,1,0,21],[22,4,7,47],[58,1,0,32]],
  rog_f:[61,[7,10,4,81],[49,1,0,19]],
  rog_e:[56,[8,10,3,82],[41,1,0,18]],
  kun_a:[92,[10,12,6,72],[78,1,0,28]],
  dk_a:[48,[7,1,0,22],[11,12,2,78]],
  dk_f:[56,[9,1,0,18],[12,7,4,48],[40,1,0,21],[44,1,0,13]],
  van_e:[78,[16,1,0,80],[23,10,4,20]],

  // Awakenings use a distinct windup, moving or sustained phases and a
  // visible recovery. Long-lived fields are configured independently.
  wm_true_awakening:[204,[22,1,0,13],[42,1,0,17],[66,6,6,14],[114,5,7,16],[173,1,0,40]],
  bsk_true_awakening:[199,[23,4,10,24],[84,2,6,12],[110,1,0,20],[129,8,6,44]],
  el_awakening2_sixth_element:[158,[18,20,5,56],[134,1,0,44]],
  elm_true_awakening:[183,[52,1,0,60],[80,7,12,40]],
  mk_awakening2_wrath_of_god:[156,[13,19,5,46],[116,2,6,9],[135,1,0,45]],
  asura_t:[134,[23,1,0,40],[52,5,14,60]],
  asura_true_awakening:[185,[20,1,0,24],[40,6,11,27],[115,2,12,25],[157,1,0,24]],
  sb_true_awakening:[202,[19,1,0,12],[31,8,5,18],[84,1,0,18],[102,1,0,23],[119,15,4,29]],
  nen_true_awakening:[200,[24,5,8,23],[70,5,8,23],[121,2,15,20],[169,1,0,34]],
  brw_true_awakening:[180,[17,1,0,13],[34,1,0,10],[54,1,0,15],[78,8,8,27],[155,1,0,35]],
  grp_true_awakening:[186,[17,1,0,9],[37,1,0,13],[68,2,10,31],[121,6,8,47]],
  launcher_t:[142,[28,10,8,65],[119,1,0,35]],
  lch_true_awakening:[196,[18,5,8,19],[80,1,0,36],[103,10,7,45]],
  mechanic_t:[143,[22,9,12,100]],
  mec_true_awakening:[201,[20,1,0,13],[38,7,7,20],[105,1,0,25],[122,14,4,42]],
  spt_true_awakening:[204,[15,12,6,30],[95,3,8,16],[123,2,14,23],[154,4,9,31]],
  witch_r:[155,[20,21,5,78],[135,1,0,22]],
  witch_t:[237,[13,20,5,37],[115,20,5,37],[219,1,0,26]],
  wtc_true_awakening:[185,[22,4,10,25],[65,4,10,25],[119,1,0,18],[135,4,9,32]],
  crs_true_awakening:[167,[37,8,14,100]],
  exorcist_r:[153,[16,20,5,58],[132,1,0,42]],
  exo_true_awakening:[194,[18,5,8,20],[71,1,0,15],[102,1,0,25],[118,10,6,40]],
  avenger_t:[155,[18,1,0,13],[30,12,6,48],[115,1,0,17],[126,2,9,22]],
  sm_y:[191,[22,4,12,27],[90,1,0,28],[106,15,4,45]],
  vag_r:[143,[12,1,0,12],[25,13,6,46],[119,1,0,42]],
  vag_t:[182,[13,1,0,4],[22,18,5,38],[118,4,10,13],[161,1,0,45]],
  ds_r:[158,[16,7,5,18],[56,7,6,23],[106,2,10,27],[137,1,0,32]],
  ds_t:[162,[14,10,7,28],[95,3,10,32],[142,1,0,40]],
  ds_y:[195,[30,15,8,40],[170,1,0,60]],
  rog_y:[178,[21,13,9,69],[156,1,0,31]],
  kun_r:[148,[14,3,11,24],[49,10,6,41],[119,2,9,35]],
  kun_y:[198,[18,12,5,33],[93,14,5,37],[175,1,0,30]],
  dk_t:[148,[17,19,5,55],[127,1,0,45]],
  ek_t:[156,[19,3,18,24],[85,1,0,48],[96,5,9,28]],
};

const keys=['percentValue','fixedValue','basePoiseDamage'] as const;
const fromRest={x:0,y:0,z:0};
const project=(a:number,b:number,r:number)=>Math.round(a+(b-a)*r);

function sequence(skill:SkillDefinition,[length,...phases]:Sequence){
  const {timeline:t,id}=skill,base=t.hits;
  if(!base.length)return;
  const first=base[0]!,last=base.at(-1)!;
  const sums=keys.map(k=>base.reduce((n,h)=>n+h[k],0));
  const count=phases.reduce((s,group)=>s+group[1],0);
  const hits:SkillHitEvent[]=[];
  let used=0;
  for(const [at,n,gap,weight] of phases){
    for(let i=0;i<n;i++){
      const time=at+gap*i,idx=hits.length;
      const end=idx===count-1;
      const model=base[project(0,base.length-1,idx/(count-1))]!;
      const strike:SkillHitEvent={...model,hitbox:{...model.hitbox},
        activeTicks:[time,time+(end?4:n>1?Math.min(3,gap-1):2)],
        launch:end?last.launch:fromRest,
        hitstunTicks:end?last.hitstunTicks:Math.max(16,gap+4),
        hitstopMult:end?Math.max(.62,last.hitstopMult):n>3?.12:Math.min(.46,model.hitstopMult),
        statusInflict:end?last.statusInflict:idx===0?first.statusInflict:null};
      for(const [k,stat] of keys.entries()){
        const total=sums[k]!;
        const fraction=(num:number)=>Math.round(total*(used+weight*num/n)/100);
        strike[stat]=fraction(i+1)-fraction(i);
      }
      hits.push(strike);
    }
    used+=weight;
  }
  if(used!==100||hits.at(-1)!.activeTicks[1]>=length)throw Error('Invalid phase timing: '+id);
  const scale=length/t.totalTicks;
  t.dashVelocityX/=scale;
  if(t.invulnTicks)t.invulnTicks=[t.invulnTicks[0],Math.round(t.invulnTicks[1]*scale)];
  if(t.superArmorTicks)t.superArmorTicks=[t.superArmorTicks[0],Math.round(t.superArmorTicks[1]*scale)];
  t.totalTicks=length;
  t.hits=hits;
  skill.stagedSequence=true;
}

export function configureSequence(skill:SkillDefinition,form:SkillFormSpecV36|null,air:boolean,
    buffs:readonly import('./types').ActiveBuffInstance[]=[]){
  const {timeline:t,id}=skill;
  if(skill.formId)return;
  const h=t.hits[0];
  if(h&&(id==='witch_furnace_accel'||id==='witch_drill_boost')){
    // Active driving locks ordinary skills. The additional X attack is
    // separate from the automatic device field and the Sage Stone version.
    h.fixedValue=Math.round(h.fixedValue*1.2);
    return;
  }
  if(h&&t.hits.length===1&&(id==='avenger_immortal_roar'||id==='avenger_demon_roar')){
    const demon=id==='avenger_demon_roar'||buffs.some(b=>b.id==='form:avenger_r'&&b.remainingTicks>0);
    // Keep the short H and the full spell's separate power budgets. Reserve
    // two beats in recovery for the optional echoes, without paying up front.
    skill.roarPulses=demon?5:3;
    sequence(skill,demon?[46,[7,5,5,100]]:[42,[9,3,6,100]]);
    const radius=id==='avenger_demon_roar'?215:260;
    for(const [i,hit] of t.hits.entries()){
      hit.sweep=true;hit.hitbox={x:[-radius,radius],y:[-143,143],z:[0,180]};
      if(i)hit.statusInflict=null;
      hit.hitstopMult=.18;
      hit.launch=fromRest;
    }
    return;
  }
  if(h&&id==='van_d'&&form?.charge&&form.projectile?.vfxType==='halberd_cleave'){
    // This is a rush with the polearm, not a detached projectile.
    delete form.projectile;
    // A melee charge already applies its tier to the local timeline. No
    // second delivery primitive remains after removing the detached lance.
    form.delegation={tier:'P1',replacesStaticHits:false,replacesLegacyCharge:true};
    form.charge.applyTierToStaticHits=true;
    sequence(skill,[46,[8,5,4,23],[28,1,0,77]]);
    t.dashVelocityX=0;
    for(const [i,hit] of t.hits.entries()){
      hit.hitbox={x:i===5?[-102,182]:[-8-i*16,133],y:[-73,73],z:[0,153]};
      hit.hitstopMult=i===5?1:.13;
      hit.statusInflict=i===5?{type:'stun',chance:1,basePower:0,durationTicks:120}:null;
    }
    return;
  }
  if(h&&t.hits.length===1&&(id==='ek_unicorn_thrust'||id==='ek_unicorn_charge'||id==='ek_unicorn_sweep')){
    const jab=id==='ek_unicorn_thrust',spin=id==='ek_unicorn_sweep';
    sequence(skill,jab?[16,[3,3,3,100]]:spin?[43,[4,10,3,100]]:[24,[4,4,4,100]]);
    for(const [i,hit] of t.hits.entries()){
      if(spin){hit.hitbox={x:[-168,193],y:[-93,93],z:[0,161]};hit.sweep=true}
      if(!jab&&!spin)hit.hitbox.x=[-50,187];
      if(i<t.hits.length-1)hit.hitstopMult=.12;
    }
    return;
  }
  if(h&&id==='sm_z'&&t.hits.length===1){
    sequence(skill,[32,[4,4,3,30],[17,1,0,70]]);
    t.dashVelocityX=0;
    for(const hit of t.hits.slice(0,4)){
      hit.hitbox={x:[-32,142],y:[-51,51],z:[0,118]};
      hit.hitstopMult=.14;
    }
    t.hits[4]!.hitbox.x=[-52,193];
    return;
  }
  if(h&&id==='rog_excel_strike'&&h.sweep&&t.hits.length===1){
    // Keep steering and the ring tied to touchdown, not to the earlier dive.
    const land=h.activeTicks[0];
    const dive:SkillHitEvent={...h,activeTicks:[land-5,land-2],hitstopMult:.18,
      hitbox:{x:[-85,92],y:[-72,72],z:[-123,155]},launch:fromRest,statusInflict:null};
    for(const k of keys){dive[k]=Math.round(h[k]/8);h[k]-=dive[k]}
    t.hits.unshift(dive);
    return;
  }
  if(id==='bz_blood_meteor'&&h&&form?.secondaryTrigger?.id==='bz_blood_meteor_detonate'){
    const sec=form.secondaryTrigger;
    // A pair of local strikes and a crossing finish. No hovering orb.
    delete form.projectile;
    form.delegation={tier:'P1',replacesLegacySecondary:true};
    t.dashVelocityX=0;
    t.hits=[{...h,fixedValue:Math.round(h.fixedValue*.5)}];
    sequence(skill,[48,[10,1,0,44],[20,1,0,56]]);
    t.hits.forEach((hit,i)=>{
      hit.launch=fromRest;hit.hitstopMult=.37;hit.vfxType=i?'blood_sweep':'blood_rise';
      hit.hitbox={x:[-42,304],y:[-98,98],z:[0,176]};
    });
    sec.bindEntityKind='none';delete sec.detonateRadiusPx;
    sec.windowTicks=[27,37];sec.hudHintText=caption("血星陨 · 交叉斩");
    sec.followupHit!.hitbox={x:[-40,414],y:[-125,125],z:[0,190]};
    return;
  }
  if(!h||!Object.hasOwn(schedule,id)||form?.channel||form?.rekka||form?.field||form?.projectile||form?.grabSeq)return;
  const plan:Sequence=id==='kun_a'&&air?[54,[4,12,3,72],[42,1,0,28]]:schedule[id]!;
  sequence(skill,plan);
  switch(id){
    case 'rg_triple_tap':
      t.hits[0]!.hitbox.x=[-14,149];
      break;
    case 'bz_outrage_break':
      t.dashVelocityX=160;
      t.hits.forEach((hit,i)=>{
        if(i)hit.hitbox={x:[-166,343],y:[-139,139],z:[0,260]};
      });
      break;
    case 'vag_t':
    case 'dk_t':
    case 'vag_r':
      t.dashVelocityX=0;
      t.hits.forEach((hit,i)=>{
        if(id!=='vag_r')hit.hitbox={x:[-223,381],y:[-132,132],z:[-195,193]};
        if(i===0&&id!=='vag_r')hit.statusInflict={type:'immobilize',chance:1,basePower:0,durationTicks:t.totalTicks-31};
      });
      break;
    case 'launcher_t':
      t.hits.forEach(hit=>{hit.hitbox.x=[-32,430];hit.hitbox.z=[-223,240]});
      break;
    case 'bsk_true_awakening':
      t.hits.forEach(hit=>hit.hitbox.z=[-202,240]);
      break;
    case 'ds_f':
      t.hits.forEach(hit=>hit.hitbox.x=[-215,360]);
      break;
    case 'st_rising_dragon':
    case 'st_rising_dragon_ex':
      t.hits.forEach(hit=>hit.hitbox.z=[-126,180]);
      break;
  }
}

function pulseTrain(f:UnifiedFieldSpecV36,count:number,period:number,start:number,
  percent:number,fixed:number,poise:number,last:SkillHitEvent,finishShare:number){
  f.initialDelayTicks=start;
  f.pulsePeriodTicks=period;
  f.durationTicks=start+(count-1)*period+2;
  const budget=(total:number)=>Math.floor(total*(1-finishShare)/(count-1));
  f.perPulsePercent=budget(percent);f.perPulseFixed=budget(fixed);f.perPulsePoise=budget(poise);
  f.lastPulse={...last,activeTicks:[0,1],damageMode:f.damageMode!,hitstopMult:.8,
    percentValue:percent-(count-1)*f.perPulsePercent,
    fixedValue:fixed-(count-1)*f.perPulseFixed,basePoiseDamage:poise-(count-1)*f.perPulsePoise};
}

export function configureField(skill:SkillDefinition,form:SkillFormSpecV36|null,sub:import('./types').WeaponSubType){
  const {id,timeline:t}=skill;
  const h=t.hits[0];
  if(!h||skill.formId)return form;
  if(id==='witch_h'||id==='witch_q'){
    const furnace=id==='witch_h';
    const zone:UnifiedFieldSpecV36={kind:'hazard_zone',shape:'circle',
      dedupeKey:furnace?'witch_heated_stones':'witch_drill_teeth',radiusPx:furnace?159:133,
      spawnOffsetX:furnace?147:98,maxInstancesSameKind:1,durationTicks:1,pulsePeriodTicks:1,
      damageMode:h.damageMode,element:furnace?'fire':'ice',clearOnRoomExit:true,
      vfxType:furnace?'blood_eruption':'ice_shatter'};
    // Furnace: 28 stones then the explosion. Drill: landing and 45 turns.
    // Both modes own a machine, even when the Sage Stone frees the rider.
    const sums=keys.map(k=>t.hits.reduce((sum,h)=>sum+h[k],0));
    pulseTrain(zone,furnace?29:46,furnace?10:7,furnace?18:14,
      sums[0]!,sums[1]!,sums[2]!,{...t.hits.at(-1)!,vfxType:zone.vfxType},furnace?.16:1/46);
    zone.lastPulse!.launch=furnace?{x:55,y:0,z:154}:fromRest;
    t.dashVelocityX=0;
    // Charge the device before placing it. A released tap deploys at once.
    // Both the field and the lesson consume this same physical hold clock.
    const charge={holdAtRawTick:1,maxTicks:42,autoReleaseOnMax:true,moveSpeedMult:0,
      chargeVfxType:zone.vfxType,
      tiers:[0,9,21,42].map(n=>({minTicks:n,tierId:n===42?'charged':n?'partial_'+n:'instant',
        damageMult:1+.25*n/42,scaleX:1+.28*n/42,scaleY:1+.28*n/42}))};
    return {...form,field:zone,charge,delegation:{tier:'P1',replacesStaticHits:true,
      replacesLegacyCharge:true,replacesLegacyZone:true}} satisfies SkillFormSpecV36;
  }
  if(id==='dk_r'||id==='kun_s'){
    const ghosts=id==='dk_r';
    const zone:UnifiedFieldSpecV36={kind:'hazard_zone',shape:'circle',
      dedupeKey:ghosts?'dk_spectral_array':'kun_fire_whirl',
      radiusPx:ghosts?217:158,spawnOffsetX:ghosts?131:163,maxInstancesSameKind:1,
      durationTicks:1,pulsePeriodTicks:1,damageMode:h.damageMode,element:ghosts?'dark':'fire',
      pullPxPerTick:ghosts?0:3.1,clearOnRoomExit:true,vfxType:ghosts?'abyss_cleave':'fire_ninjutsu'};
    const sums=keys.map(k=>t.hits.reduce((n,h)=>n+h[k],0));
    pulseTrain(zone,ghosts?34:25,ghosts?8:4,ghosts?1:9,sums[0]!,sums[1]!,sums[2]!,
      t.hits.at(-1)!,ghosts?.5:.27);
    t.dashVelocityX=0;
    return {...form,field:zone,delegation:{tier:'P1',replacesStaticHits:true,replacesLegacyZone:true}} satisfies SkillFormSpecV36;
  }
  const f=form?.field;
  if(!f)return form;
  const retime=(prior:number,count:number,gap:number,start:number,share=1/count)=>{
    pulseTrain(f,count,gap,start,(f.perPulsePercent??0)*prior,(f.perPulseFixed??0)*prior,
      (f.perPulsePoise??0)*prior,{...h,statusInflict:f.statusInflict??null,vfxType:f.vfxType},share);
  };
  switch(id){
    case 'spitfire_r':{
      // A finite five-second focus fire followed by the mortar salvo.
      // The old squad could land 13 rifle shots and 12 shells over 16 s.
      const rifle=f.multiAttackCycle?.[0],shell=f.multiAttackCycle?.[1];
      if(!rifle||!shell)break;
      f.durationTicks=300;f.initialDelayTicks=7;f.pulsePeriodTicks=4;
      // Black Roses hold the firing line. They never pursue enemies beyond
      // the assigned area or take unfinished volleys through the door.
      f.spawnOffsetX=142;
      delete f.moveSpeedPxPerSec;
      f.clearOnRoomExit=true;f.persistAcrossRooms=false;
      for(const entry of [rifle,shell]){
        entry.cooldownTicks=4;
        entry.hit.hitstopMult=.08;
        entry.hit.launch=fromRest;
      }
      break;
    }
    case 'kun_w':
      // Eight slashes, twenty-five flower contacts and the explosion.
      retime(6,34,4,5,.34);
      break;
    case 'sm_hurricane_blade':
      retime(10,32,5,4,.36);
      f.radiusPx=Math.max(f.radiusPx,149);
      f.spawnOffsetX=88;
      break;
    case 'spitfire_claymore':
      // Arm facing forward, then send three bursts through the sensor arc.
      // No EZ-8 timer or autonomous robot remains to settle a second hit.
      delete f.behaviorMode;delete f.countdownTicks;delete f.explodeDamageMult;delete f.explodeRadiusPx;
      f.dedupeKey='spitfire_sensor_arc';
      retime(1,3,4,289);
      f.lastPulse!.launch={x:202,y:0,z:80};
      f.statusInflict=null;
      break;
    case 'bz_raging_fury':
      f.spawnOffsetX=0;
      retime(4,11,4,5);
      f.lastPulse!.launch={x:0,y:0,z:280};
      break;
    case 'nen_master_q':retime(10,15,7,6);break;
    case 'el_elemental_gate':retime(4,10,10,8);break;
    case 'el_black_hole':{
      // Both the suction and the explosion belong to the orb. Do not leave
      // the explosion on the actor's shorter recovery timeline.
      const pct=t.hits.reduce((sum,h)=>sum+h.percentValue,7*(f.perPulsePercent??0));
      const poise=t.hits.reduce((sum,h)=>sum+h.basePoiseDamage,7*(f.perPulsePoise??0));
      pulseTrain(f,16,11,9,pct,0,poise,t.hits.at(-1)!,.34);
      form.delegation={...form.delegation,tier:'P2',replacesStaticHits:true};
      break;
    }
    case 'asura_e':
      // Retain the original impact. The attached beads hit fifteen times
      // before exploding once. A detached talisman owns its own pulse train.
      retime(6,16,7,12,.3);
      break;
    case 'asura_extreme_fire':retime(7,12,12,9,.16);break;
    case 'sm_q':{
      // Two sword hits; the field now supplies a single delayed explosion.
      sequence(skill,[52,[13,1,0,50],[24,1,0,50]]);
      f.initialDelayTicks=35;f.pulsePeriodTicks=40;f.durationTicks=40;
      f.perPulsePercent=(f.perPulsePercent??0)*5;
      f.perPulsePoise=(f.perPulsePoise??0)*5;
      if(sub==='bludgeon'){
        form.delegation={...form.delegation,tier:'P2',replacesStaticHits:true};
        for(const h of t.hits){f.perPulsePercent+=h.percentValue;f.perPulsePoise+=h.basePoiseDamage}
      }
      break;
    }
  }
  return form;
}
