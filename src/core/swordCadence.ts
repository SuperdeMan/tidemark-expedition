import type {SkillDefinition,SkillHitEvent,WeaponSubType} from './types';
import type {SkillFormSpecV36,RekkaChainSpec} from './skillPrimitives';
import {TEMPEST_FINISH,TEMPEST_PASS} from './tempest';

const stop={x:0,y:0,z:0};
const amounts=['percentValue','fixedValue','basePoiseDamage'] as const;
function portion(total:number,i:number,n:number){
  return Math.round(total*(i+1)/n)-Math.round(total*i/n);
}

// Each blade gets its own collision window. Keep the budget of the original
// section, and postpone knockback and status effects until its final beat.
function series(base:SkillHitEvent,n:number,first:number,gap:number){
  return Array.from({length:n},(_,i):SkillHitEvent=>{
    const t=first+i*gap;
    const hit:SkillHitEvent={...base,activeTicks:[t,t+Math.min(3,gap-1)],
      hitbox:{...base.hitbox},hitstopMult:i===n-1?base.hitstopMult:.12,
      launch:i===n-1?base.launch:stop,statusInflict:i===n-1?base.statusInflict:null};
    for(const stat of amounts)hit[stat]=portion(base[stat],i,n);
    return hit;
  });
}

function extendDash(chain:RekkaChainSpec,n:number) {
  const old=chain.stages;
  if(!old.length||old.length>=n)return;
  const last=old.at(-1)!;
  const stages=Array.from({length:n},(_,i)=>{
    const end=i===n-1;
    const base=end?last:old[i%2]!;
    return {...base,hit:{...base.hit,launch:end?last.hit.launch:{x:68,y:0,z:0}}};
  });
  for(const stat of amounts){
    const value=old.reduce((v,s)=>v+s.hit[stat],0);
    const finish=Math.round(value*.27);
    stages.forEach((s,i)=>s.hit[stat]=i===n-1?finish:portion(value-finish,i,n-1));
    const low=chain.finisherChoices?.down;
    if(low)low.hit[stat]=Math.round(finish*.97);
  }
  chain.stages=stages;
}

function swordArray(skill:SkillDefinition){
  const tl=skill.timeline,first=tl.hits[0]!,last=tl.hits.at(-1)!;
  const start:SkillHitEvent={...first,activeTicks:[16,20],hitbox:{x:[-68,231],y:[-90,90],z:[0,185]},
    launch:stop,hitstopMult:.65,hitstunTicks:36};
  const through:SkillHitEvent={...first,hitbox:{x:[-125,152],y:[-88,88],z:[0,192]},
    launch:stop,hitstopMult:.17,hitstunTicks:25};
  const finish:SkillHitEvent={...last,vfxType:TEMPEST_FINISH,activeTicks:[176,181],
    hitbox:{x:[-110,218],y:[-102,102],z:[0,210]},launch:{x:50,y:0,z:430}};
  for(const stat of amounts){
    const total=tl.hits.reduce((sum,h)=>sum+h[stat],0);
    start[stat]=Math.round(total*.08);
    finish[stat]=Math.round(total*.18);
    through[stat]=total-start[stat]-finish[stat];
  }
  tl.hits=[start,...series(through,24,24,6),finish];
  tl.totalTicks=202;tl.superArmorTicks=[1,185];tl.invulnTicks=[9,182];
  skill.swordArray=true;
}

export function swordCadence(skill:SkillDefinition,form:SkillFormSpecV36|null,sub:WeaponSubType){
  if(skill.formId)return;
  const {id,timeline:tl}=skill,chain=form?.rekka,sec=form?.secondaryTrigger;
  const fast=sub==='katana'||sub==='lightsabre';
  if(chain){
    if(id==='nv_triple_slash'||id==='wm_triple_slash')extendDash(chain,id==='wm_triple_slash'&&fast?7:5);
    if(id==='wm_charge_crash'||id==='wm_raging_dragon'){
      for(const [i,stage] of chain.stages.entries()){
        if(id==='wm_charge_crash' && i!==0 && (sub!=='katana'||i!==1))continue;
        const hit=stage.hit;
        stage.secondContactTick=hit.activeTicks[1]-1;
        for(const stat of amounts)hit[stat]=Math.round(hit[stat]*.5);
        hit.hitstopMult*=.5;
      }
    }
  }
  if(!tl.hits.length)return;
  const hit=tl.hits[0]!;
  if(id==='wm_storm_tempest'&&hit.vfxType===TEMPEST_PASS)swordArray(skill);
  if(id==='wm_heart_piercer'&&sec&&form?.charge){
    const count=fast?6:5;
    tl.hits=series(hit,count,11,2);
    for(const [i,h] of tl.hits.entries()){
      h.hitstopMult=i===count-1?.65:.09;
      if(i===0)h.statusInflict=hit.statusInflict;
      if(i===count-1)h.statusInflict=null;
    }
    sec.windowTicks=[29,43];
    if(sub==='zanbato')form.charge.maxTicks+=6;
  }
  if(id==='wm_instant_flash'&&sec?.followupHit){
    // Split the former single-frame triple detonation into five travelling
    // cuts and one independently timed final cut across the same path.
    const final=sec.followupHit,blade={...hit,statusInflict:null,launch:stop,hitstopMult:.1};
    for(const stat of amounts){
      const share=final[stat]*(sec.followupBurstCount??1);
      blade[stat]=Math.round(share*.37);
      final[stat]=share-blade[stat];
    }
    hit.hitstopMult=.44;
    tl.hits=[hit,...series(blade,5,16,2)];
    sec.followupBurstCount=1;
    sec.windowTicks=[32,41];sec.hudHintText='瞬斩 · 终结斩';
  }
}
