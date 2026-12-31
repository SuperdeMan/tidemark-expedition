import {clamp,WALKABLE_X_MIN,WALKABLE_Y_MIN,WALKABLE_Y_MAX,FIXED_DT} from './physics';
import type {Facing,SkillHitEvent} from './types';
import type {PrimitiveActorRef,PrimitiveTargetRef,ProjectileWaveSpecV36,SkillFormSpecV36} from './skillPrimitives';

export type SpinFlight={
  phase:NonNullable<ProjectileWaveSpecV36['spin']>|'return'|'blast';
  start:number;
  homeX:number;
  homeY:number;
  air:boolean;
};
type Body={
  x:number;y:number;z:number;prevX:number;originX:number;originY:number;
  vx:number;traveledPx:number;maxDistancePx:number;ageTicks:number;lifeTicks:number;
  facing:Facing;spec:ProjectileWaveSpecV36;areaScale:number;
  halfW:number;halfY:number;height:number;
  hitCountByUid:Record<number,number>;lastHitTickByUid:Record<number,number>;
};

// Use one collision body for the four blades so the contact cap is shared.
// The per-hit values store the entire skill budget until release and include
// seal, equipment and shadow modifiers. Do not charge again on the return.
export function spinningAttack(id:string,form:SkillFormSpecV36|null,air:boolean,rollingPearl=false){
  const projectile=form?.projectile;
  if(!form||!projectile||projectile.spin)return;
  if(id==='kun_fuma_shuriken'&&form.secondaryTrigger?.id==='kun_fuma_split'&&form.secondaryTrigger.followupHit){
    const sec=form.secondaryTrigger,count=sec.followupBurstCount??1,hit=sec.followupHit!;
    const n=projectile.maxHitsPerTarget;
    projectile.perHitPercent=projectile.perHitPercent*n+hit.percentValue*count;
    projectile.perHitFixed=projectile.perHitFixed*n+hit.fixedValue*count;
    projectile.perHitPoise=projectile.perHitPoise*n+hit.basePoiseDamage*count;
    Object.assign(projectile,{spin:air?'giant':'quartet',vfxType:air?'fuma_giant':'fuma_quartet',
      maxDistancePx:air?480:354,lifeTicks:196,speedX:air?890:684,accelX:0,minSpeedX:0,
      maxHitsPerTarget:air?10:15,perTargetHitIntervalTicks:3,hitstopMult:.13,pushVx:0,launch:{x:0,y:0,z:0}});
    if(air){
      delete form.secondaryTrigger;
      delete form.charge;
      projectile.spawnAtRawTick=2;
    }else{
      delete sec.followupHit;delete sec.followupBurstCount;delete sec.detonateRadiusPx;
      sec.windowTicks=[16,132];sec.hudHintText='风魔手里剑 · 回收再投';sec.vfxType='fuma_return';
    }
  }else if(id==='voy_night_pike_H'||id==='voy_moon_shield_S'||id==='voy_night_pike_A'){
    const spear=id==='voy_night_pike_H',brand=id==='voy_night_pike_A';
    const n=projectile.maxHitsPerTarget;
    projectile.perHitPercent*=n;projectile.perHitFixed*=n;projectile.perHitPoise*=n;
    Object.assign(projectile,{spin:brand?'brand':spear?'spear':'light',lifeTicks:brand?242:177,
      maxHitsPerTarget:brand?7:spear?20:10,perTargetHitIntervalTicks:brand?30:3,hitstopMult:.11,
      pushVx:0,launch:{x:0,y:0,z:0}});
  }else if(id==='asura_w'&&projectile.vfxType==='wave_orb_loop'){
    const n=projectile.maxHitsPerTarget;
    projectile.perHitPercent*=n;projectile.perHitFixed*=n;projectile.perHitPoise*=n;
    // Older recordings stop and pull inward at the first body.
    if(rollingPearl)projectile.pullStrength=0;
    Object.assign(projectile,{spin:rollingPearl?'rolling_pearl':'pearl',lifeTicks:180,maxHitsPerTarget:18,perTargetHitIntervalTicks:3,
      speedX:390,minSpeedX:195,accelX:-86,hitstopMult:.14,launch:{x:0,y:0,z:0}});
  }
}

export function startSpin(stage:NonNullable<ProjectileWaveSpecV36['spin']>,x:number,y:number):SpinFlight {
  return {phase:stage,start:-1,homeX:x,homeY:y,air:stage==='giant'};
}

export function recallBlades(p:Body,spin:SpinFlight){
  if(spin.phase!=='quartet')return;
  spin.phase='return';spin.start=p.ageTicks;
  p.spec={...p.spec,vfxType:'fuma_return'};
}

// After the first hit the pearl slows down and pushes along its original
// lane. Move by the same distance each tick, even between damage pulses.
// An anchored or armored body blocks the push, not the remaining hits.
export function rollPearl(p:Body,targets:readonly PrimitiveTargetRef[],tick:number,maxX:number) {
  const held=targets.filter(t=>{
    const last=p.lastHitTickByUid[t.uid];
    return last!==undefined&&tick-last<=p.spec.perTargetHitIntervalTicks;
  });
  if(held.some(t=>t.anchored||t.isSuperArmored||t.state==='grabbed')){
    p.vx=0;
    return;
  }
  const left=p.maxDistancePx-(p.x-p.originX)*p.facing;
  const step=clamp(left,0,p.spec.minSpeedX*FIXED_DT);
  const x=clamp(p.x+p.facing*step,WALKABLE_X_MIN,maxX);
  const dx=x-p.x;
  p.x=x;
  p.vx=Math.abs(dx)/FIXED_DT;
  for(const foe of held)foe.x=clamp(foe.x+dx,WALKABLE_X_MIN,maxX);
}

// Return true when the projectile must not resolve a contact on this tick.
export function advanceSpin(p:Body,s:SpinFlight,owner:PrimitiveActorRef,shadow:boolean,
    maxX:number,touching:()=>boolean,scheduleReturn:()=>void):boolean {
  if(s.phase==='blast')return true;
  if(s.phase==='return'){
    const x=shadow?s.homeX:owner.x,y=shadow?s.homeY:owner.y;
    const distance=Math.hypot(x-p.x,y-p.y);
    const dt=p.ageTicks-s.start;
    const k=dt>=23?1:Math.min(.36,Math.min(1,26/Math.max(1,distance)));
    p.x+=(x-p.x)*k;p.y+=(y-p.y)*k;
    if(dt<6||distance>14&&dt<23)return true;
    s.phase='giant';s.start=-1;
    p.x=p.prevX=clamp(x,WALKABLE_X_MIN,maxX);p.y=clamp(y,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
    p.vx=894;p.traveledPx=0;p.maxDistancePx=480*p.areaScale;
    p.halfW*=1.14;p.halfY*=1.12;
    p.hitCountByUid={};p.lastHitTickByUid={};
    if(!shadow)p.facing=owner.facing;
    p.spec={...p.spec,vfxType:'fuma_giant',maxHitsPerTarget:10};
    return true;
  }
  if(s.start<0){
    p.vx=Math.max(p.spec.minSpeedX,p.vx+p.spec.accelX*FIXED_DT);
    const dx=s.phase==='rolling_pearl'?Math.min(p.vx*FIXED_DT,p.maxDistancePx-p.traveledPx):p.vx*FIXED_DT;
    p.x=clamp(p.x+p.facing*dx,WALKABLE_X_MIN,maxX);
    p.traveledPx+=dx;
    if(p.traveledPx<p.maxDistancePx&&p.x>WALKABLE_X_MIN&&p.x<maxX&&!touching())return false;
    s.start=p.ageTicks;p.vx=0;p.traveledPx=0;
    if(s.phase==='quartet')scheduleReturn();
    if(s.phase==='brand')p.lifeTicks=s.start+181;
    return false;
  }
  if(s.phase==='brand'||s.phase==='quartet'||p.ageTicks-s.start<p.spec.maxHitsPerTarget*3)return false;
  const fire=s.phase==='giant',spear=s.phase==='spear',light=s.phase==='light';
  s.phase='blast';
  p.spec={...p.spec,vfxType:fire?'fuma_burst':spear?'pike_burst':light?'shield_burst':'wave_orb_burst',reflectable:false,
    maxHitsPerTarget:1,hitstopMult:1.12,launch:{x:75,y:0,z:126}};
  p.halfW=Math.max(p.halfW,(fire?172:spear?156:light?198:117)*p.areaScale);
  p.halfY=Math.max(p.halfY,p.halfW*.7);p.z=0;p.height=171;
  p.hitCountByUid={};p.lastHitTickByUid={};p.ageTicks=0;p.lifeTicks=10;
  return false;
}

export function spinContact(h:SkillHitEvent,s:SpinFlight,index:number,id:string) {
  const fuma=id==='kun_fuma_shuriken';
  const total=s.phase==='quartet'?15:s.phase==='giant'||s.phase==='light'?10:s.phase==='spear'?20:18;
  for(const amount of ['percentValue','fixedValue','basePoiseDamage'] as const){
    const value=h[amount];
    if(s.phase==='brand'){
      const opening=Math.round(value*.4),rest=value-opening;
      h[amount]=index===0?opening:Math.round(rest*index/6)-Math.round(rest*(index-1)/6);
      continue;
    }
    const small=fuma&&!s.air?Math.round(value*.2):0;
    const last=Math.round(value*(fuma?s.air?.625:.50:id==='voy_night_pike_H'?.37:id==='voy_moon_shield_S'?.3:.25));
    if(s.phase==='blast'){h[amount]=last;continue}
    const budget=s.phase==='quartet'?small:value-small-last;
    h[amount]=Math.round(budget*(index+1)/total)-Math.round(budget*index/total);
  }
  if(s.phase!=='blast'&&index>0)h.statusInflict=null;
  if(s.phase==='brand'&&!index)h.statusInflict={type:'immobilize',chance:1,durationTicks:180,basePower:0};
  if((s.phase==='pearl'||s.phase==='rolling_pearl')&&!index)h.statusInflict={type:'slow',chance:1,durationTicks:60,basePower:0};
}
