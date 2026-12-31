import {clamp, WALKABLE_X_MIN} from './physics';
import type {Facing, RawInputState, SkillHitEvent} from './types';
import type {PrimitiveActorRef, PrimitiveTargetRef, RekkaChainSpec, RekkaStageSpec, SkillFormSpecV36} from './skillPrimitives';

const still={x:0,y:0,z:0};
export type FlowerCut='lotus'|'cherry';

// The chain clock runs while the ordinary skill clock is stopped. Use it
// for the outbound stroke, the decision to return and the sheathing beat.
export function configureFlowerCut(id:string,form:SkillFormSpecV36,air:boolean) {
  const chain=form.rekka;
  if(!chain)return;
  if(id==='vag_cherry_calamity'&&form.secondaryTrigger?.followupHit){
    const sec=form.secondaryTrigger;
    const end=sec.followupHit!;
    for(const stat of ['percentValue','fixedValue','basePoiseDamage'] as const){
      end[stat]=chain.stages.reduce((sum,s)=>sum+s.hit[stat],end[stat]*(sec.followupBurstCount??1));
    }
    sec.followupBurstCount=1;
    sec.windowTicks=[24,34];
    sec.hudHintText='落樱劫 · 收剑';
    end.hitbox={x:[-40,364],y:[-100,100],z:[0,175]};
    end.launch={x:96,y:0,z:95};
    end.hitstunTicks=34;
    chain.flower='cherry';
    chain.allowEarlyStop=false;
    chain.stages=chain.stages.map((s,i)=>{
      const duration=[12,9,26][i]!;
      return {...s,allowTurnOnStart:false,dashVx:0,totalTicks:duration,
        inputWindow:[1,duration-1],superArmorTicks:[1,duration],
        hit:{...s.hit,percentValue:0,fixedValue:0,basePoiseDamage:0,
          hitbox:{x:[-38,68],y:[-100,100],z:[0,175]},activeTicks:[2,Math.min(11,duration-1)]}};
    });
    return;
  }
  if(id!=='vag_lotus_dance')return;
  const last=chain.stages.at(-1)!.hit;
  const hits=chain.stages.map(s=>s.hit);
  const durations=[13,14,14,18];
  const ratios=air?[0,3,3,14]:[2,3,3,12];
  const parts:RekkaStageSpec[]=durations.map((length,i)=>{
    const base=hits[Math.min(i,hits.length-1)]!;
    const hit:SkillHitEvent={...base,activeTicks:[4,11],hitstopMult:i===3?.45:.18,hitstunTicks:i===3?36:22,
      hitbox:{x:i===3?[-244,325]:[-202,300],y:[-106,106],z:[air?-210:-106,177]},
      launch:i===3?last.launch:still};
    // Both contacts in each movement share the same effort. Move the
    // skipped opening's share to the last spin for an airborne start.
    for(const stat of ['percentValue','fixedValue','basePoiseDamage'] as const){
      const total=hits.reduce((n,h)=>n+h[stat],0);
      const prior=ratios.slice(0,i).reduce((a,b)=>a+b,0);
      hit[stat]=Math.round(total*(prior+ratios[i]!)/40)-Math.round(total*prior/40);
    }
    return {totalTicks:length,dashVx:0,dashVy:0,allowTurnOnStart:false,secondContactTick:9,
      inputWindow:[2,length-1],superArmorTicks:[1,length],hit};
  });
  chain.flower='lotus';
  chain.allowEarlyStop=false;
  chain.stages=air?parts.slice(1):parts;
}

export interface FlowerPath {
  kind:FlowerCut;
  start:number;
  facing:Facing;
  stay:boolean;
  marks:Set<number>;
  sheathed?:number;
}
export function beginFlowerPath(kind:FlowerCut,p:PrimitiveActorRef):FlowerPath {
  return {kind,start:p.x,facing:p.facing,stay:false,marks:new Set()};
}

function smooth(t:number){
  const v=clamp(t,0,1);
  return v*v*(3-2*v);
}

export function moveFlowerPath(path:FlowerPath,p:PrimitiveActorRef,chain:RekkaChainSpec,
  i:number,t:number,input:RawInputState,maxX:number){
  const forward=path.facing*(Number(input.right)-Number(input.left))>0;
  const cherry=path.kind==='cherry';
  // Never turn a direction tapped to complete a manual command into an
  // implicit stay. Only a direction held during the crossing counts.
  if(cherry&&i===0&&t>=5&&t<=12&&forward)path.stay=true;
  if(!cherry&&i===chain.stages.length-2&&t>=5&&forward)path.stay=true;
  if(cherry&&i<2)p.invulnTicks=Math.max(p.invulnTicks,2);
  if(p.immobilized)return;
  const leg=cherry?i:i+4-chain.stages.length;
  const stops=cherry?[0,292,path.stay?292:0,path.stay?292:0]:[0,85,188,136,path.stay?136:0];
  const from=clamp(path.start+path.facing*(i===0?0:stops[leg]!),WALKABLE_X_MIN,maxX);
  const to=clamp(path.start+path.facing*stops[leg+1]!,WALKABLE_X_MIN,maxX);
  p.x=from+(to-from)*smooth((t-(cherry&&i===0?2:0))/(cherry?8:6));
}

export function markCrossing(path:FlowerPath,t:PrimitiveTargetRef){
  path.marks.add(t.uid);
  // Bosses and immune targets still take the final hit. Do not rewrite
  // grab ownership or interrupt an uninterruptible action.
  if(t.anchored||t.isSuperArmored||t.tier==='boss'||t.state==='grabbed'||t.isFrozen)return;
  t.hitstunTicks=Math.max(t.hitstunTicks,34);
  t.state='hitstun';
  t.vx=t.vy=0;
}
