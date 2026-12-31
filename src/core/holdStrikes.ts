import type {GrabSequenceSpec,PrimitiveActorRef,PrimitiveTargetRef,SkillPrimitiveEngineAdapter} from './skillPrimitives';
import type {RawInputState,SkillHitEvent} from './types';
import {clamp,WALKABLE_X_MIN,WALKABLE_Y_MIN,WALKABLE_Y_MAX} from './physics';

// Times are measured from confirmed attachment, never from key-down.
// The last contact releases the victim. An immune target still takes its
// own single fallback attack, with no invulnerability or air path.
const holds:Readonly<Record<string,readonly [number,number,number,number]>>={
  //             contacts, interval, release, share reserved for the release
  nv_wave_wheel:[7,5,36,18],wm_wave_wheel:[7,5,36,18],asura_s:[7,5,36,18],
  rg_punisher:[8,5,44,10],launcher_bbq:[13,4,56,8],
  mk_smasher:[6,5,36,47],brawler_h:[7,6,46,42],
  sm_f:[17,3,59,32],vag_s:[11,4,52,34],
  grappler_w:[6,10,57,46],grappler_e:[6,6,48,42],grappler_doomsday_cradle:[7,9,63,52],
  exorcist_seven_kills:[7,11,81,48],
  rog_q:[5,5,33,34],rog_w:[4,9,43,38],rog_hurricane_rush:[16,4,74,17],
  voy_rope_tide_A:[4,6,31,42],voy_silent_keel_E:[13,4,64,52],
};

export interface HoldStrikes {
  count:number;
  interval:number;
  releaseShare:number;
}

export function configureHold(id:string,g:GrabSequenceSpec){
  const timing=Object.hasOwn(holds,id)&&holds[id];
  if(!timing)return;
  const [count,interval,duration,releaseShare]=timing,old=g.holdDurationTicks;
  g.holdStrikes={count,interval,releaseShare};
  g.holdDurationTicks=duration;
  // Extended holds renew protection while attached. An early defeat must
  // not give the player the unused portion of an entire hold.
  g.onGrabInvulnTicks=Math.min(2,g.onGrabInvulnTicks);
  if(id==='grappler_w'||id==='grappler_doomsday_cradle'){
    // A continuous series of five or six rotations before the ground impact.
    const turns=count-1;
    g.targetPath=Array.from({length:turns*4+1},(_,i)=>{
      const f=i/(turns*4),a=f*turns*2*Math.PI;
      return {tick:Math.round(f*duration),relX:Math.round(52+32*Math.sin(a)),
        relY:0,relZ:Math.round(13+(1-Math.cos(a))*(id==='grappler_w'?43:58)),
        angleDeg:i*90};
    });
  }else{
    g.targetPath=g.targetPath.map(f=>({...f,tick:Math.round(f.tick*duration/old)}));
  }
}

export function holdStroke(g:GrabSequenceSpec,tick:number,id:string){
  const combo=g.holdStrikes;
  if(!combo)return null;
  const last=tick===g.holdDurationTicks;
  const index=last?combo.count-1:(tick-3)/combo.interval;
  if(!Number.isInteger(index)||index<0||!last&&index>=combo.count-1)return null;
  const hit:SkillHitEvent={...g.releaseHit};
  const count=combo.count-1;
  for(const key of ['percentValue','fixedValue','basePoiseDamage'] as const){
    const total=hit[key],release=Math.round(total*combo.releaseShare/100);
    // The stomp precedes seven equal shots. Each shot expends one silver
    // bullet at most, regardless of the number of targets attached.
    const before=(k:number)=>id==='rg_punisher'?Math.round(total*(k===0?0:1-(combo.count-k)/11))
      :Math.round((total-release)*k/count);
    hit[key]=last?total-before(count):before(index+1)-before(index);
  }
  if(!last){
    hit.hitstopMult=.14;hit.hitstunTicks=3;hit.launch={x:0,y:0,z:0};
    hit.statusInflict=null;
    if(id==='rg_punisher'||id==='launcher_bbq')hit.vfxType=index===0?'ground_slam':'hand_fire_aim';
  }
  return {hit,index};
}

export function advanceCarry(id:string,p:PrimitiveActorRef,input:RawInputState,maxX:number,progress:number){
  if(p.immobilized)return;
  if(id==='mk_smasher')p.x=clamp(p.x+p.facing*3.1,WALKABLE_X_MIN,maxX);
  if(id==='grappler_w'){
    const vx=Number(input.right)-Number(input.left),vy=Number(input.down)-Number(input.up);
    p.x=clamp(p.x+vx*2.4,WALKABLE_X_MIN,maxX);
    p.y=clamp(p.y+vy*1.65,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
  }
  if(id==='vag_s'||id==='sm_f'){
    p.z=4*progress*(1-progress)*(id==='sm_f'?67:82);
    p.vz=0;
  }
}

export function strikeHeldTarget(adapter:SkillPrimitiveEngineAdapter,foe:PrimitiveTargetRef,hit:SkillHitEvent,
    cast:{castId:number;castTick:number;skill:{id:string;slotKey:string};damageScaleOverride:number;isShadowReplay:boolean},
    silverRound:boolean){
  const {x,y,z}=foe,w=foe.hurtboxHalfW,d=foe.hurtboxHalfY,h=foe.hurtboxHeight;
  const worldBox={xMin:x-w,xMax:x+w,yMin:y-d,yMax:y+d,zMin:z,zMax:z+h};
  adapter.onActiveHitbox?.(worldBox);
  const result=adapter.resolvePrimitiveHit({
    castId:cast.castId,castTick:cast.castTick,sourceSkillId:cast.skill.id,sourceSlotKey:cast.skill.slotKey,
    targetUid:foe.uid,worldBox,hit,silverRound,contact:{x,y,z:z+h*.53},facing:adapter.player.facing,
    element:null,damageScaleOverride:cast.damageScaleOverride,poiseMult:1,
    isPrimaryDirect:true,isGrabCannon:false,isProjectile:false,isFieldPulse:false,isShadowReplay:cast.isShadowReplay,
  });
  if(foe.hp>0&&!result.targetDied){
    foe.state='grabbed';
    foe.x=x;foe.y=y;foe.z=z;
    foe.vx=foe.vy=foe.vz=0;
    return true;
  }
  foe.grabAnchor=null;
  return false;
}
