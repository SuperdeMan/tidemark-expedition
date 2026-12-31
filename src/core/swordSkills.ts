import type {AABB3D, SkillDefinition, SkillHitEvent, WeaponSubType} from './types';
import type {ChannelLoopSpec, ProjectileWaveSpecV36, SkillFormSpecV36} from './skillPrimitives';

// Only the cast-local copies pass through here. In particular, the old
// equipment timing tables remain available to recordings and the frame editor.
export function overlapsSweep(box: AABB3D, target: AABB3D): boolean {
  const cx = (box.xMin + box.xMax) / 2, cy = (box.yMin + box.yMax) / 2;
  const x = Math.max(0, target.xMin - cx, cx - target.xMax) / Math.max(1,box.xMax - cx);
  const y = Math.max(0, target.yMin - cy, cy - target.yMax) / Math.max(1,box.yMax - cy);
  return x*x + y*y <= 1;
}

const stationary = {x:0, y:0, z:0};

function slash(hit:SkillHitEvent, at:number, radius:number, depth:number):SkillHitEvent {
  return {...hit,activeTicks:[at,at+3],sweep:true,
    hitbox:{x:[-radius,radius],y:[-depth,depth],z:[0,hit.hitbox.z[1]]}};
}

export function drawSword(skill:SkillDefinition, sub:WeaponSubType,
    form:SkillFormSpecV36|null):SkillFormSpecV36|null {
  const opening = skill.timeline.hits[0];
  if (!opening) return form;
  if (skill.id==='wm_draw_sword_ex' && opening.vfxType==='wm_draw_ex_slash' &&
      form?.projectile && form.compositePhases?.some(p=>p.id==='wm_ex_sword_wave')) {
    // The wave is a continuation beyond the sweep. Each enemy receives one
    // of the two outcomes. Resolve the close hit before spawning the wave.
    const hit = slash(opening,15,350,134);
    hit.percentValue = 6110;
    hit.basePoiseDamage += 36;
    hit.statusInflict = form.projectile.statusInflict ?? hit.statusInflict;
    skill.timeline.hits=[hit];
    form.projectile={...form.projectile,shape:'crescent',spawnAtRawTick:20,spawnOffsetX:48,
      maxHitsPerTarget:1,perTargetHitIntervalTicks:1,perHitPercent:Math.round(hit.percentValue*.9),
      perHitPoise:hit.basePoiseDamage,excludeMelee:true,halfW:60,halfY:110,
      maxDistancePx:740,lifeTicks:84,speedX:Math.max(900,form.projectile.speedX),
      minSpeedX:780,growthPerTick:undefined};
    return form;
  }
  if (skill.id!=='wm_draw_sword'||opening.vfxType!=='draw_sword_ring') return form;
  const at = sub==='zanbato'?23:sub==='bludgeon'?21:sub==='short_sword'?19:17;
  const first = slash(opening,at,320,119);
  const power = skill.timeline.hits.reduce((sum,h)=>sum+h.percentValue,0);
  first.percentValue=power;
  first.basePoiseDamage=skill.timeline.hits.reduce((sum,h)=>sum+h.basePoiseDamage,0);
  first.statusInflict=null;
  const hits=[first];
  if(sub==='lightsabre'||sub==='katana'){
    const light=sub==='lightsabre';
    // The second hit stays gated by the actual button edge in CastControl.
    const second=slash(first,at+13,320,119);
    second.percentValue=Math.round(power*(light?.3:.25));
    second.basePoiseDamage=9;
    second.vfxType='draw_sword_flash';
    second.statusInflict=light?{type:'electrocution',chance:.65,basePower:950}
      :{type:'bleeding',chance:.85,basePower:1100};
    second.launch={x:190,y:0,z:96};
    first.launch=stationary;
    hits.push(second);
  }else if(sub==='bludgeon'){
    first.vfxType='draw_sword_crush';
    first.canHitDowned=true;
    first.launch={x:50,y:0,z:340};
  }else if(sub==='short_sword'){
    // Split the same attack between the draw and a real travelling edge.
    first.percentValue=Math.round(power/1.4);
    first.launch=stationary;
    form={...form,keepStaticTimelineHits:true,projectile:{
      shape:'crescent',spawnOffsetX:24,spawnAtRawTick:at+2,spawnZ:2,
      speedX:1050,minSpeedX:820,accelX:-200,maxDistancePx:476,lifeTicks:36,
      halfW:45,halfY:90,height:122,pierce:true,perTargetHitIntervalTicks:1,maxHitsPerTarget:1,
      pushVx:60,pullStrength:0,reflectable:false,damageMode:first.damageMode,
      perHitPercent:power-first.percentValue,perHitFixed:0,perHitPoise:9,hitstopMult:.52,
      hitstunTicks:20,launch:{x:170,y:0,z:96},element:null,statusInflict:null,vfxType:'wm_short_sword_wave',
    }};
  }else if(sub==='zanbato'){
    // A real charge also works with the return wave from a set or talisman.
    form={...form,charge:{
      holdAtRawTick:at-4,maxTicks:42,autoReleaseOnMax:true,moveSpeedMult:0,
      chargeVfxType:'asura_wave_charge',applyTierToStaticHits:true,
      tiers:[{minTicks:0,tierId:'instant',damageMult:1,scaleX:1,scaleY:1},
        {minTicks:20,tierId:'partial',damageMult:1.19,scaleX:1.14,scaleY:1.14},
        {minTicks:42,tierId:'charged',damageMult:1.38,scaleX:1.28,scaleY:1.28}],
    }};
  }
  skill.timeline={...skill.timeline,totalTicks:Math.max(44,at+22),dashVelocityX:0,hits};
  return form;
}

/** Resolve these stages after equipment effects are applied. */
export function registerDrawEdge(skill:SkillDefinition,form:SkillFormSpecV36) {
  const wave=form.projectile,hit=skill.timeline.hits[0];
  if (!wave || !hit) return;
  form.keepStaticTimelineHits=true;
  wave.spawnAtRawTick=hit.activeTicks[0]+2;
  const timed=form.charge?'on_charge_release':'at_raw_tick';
  const share=(part:number,extra:number)=>part/Math.max(1,part+extra);
  const damage=share(hit.percentValue,wave.perHitPercent*wave.maxHitsPerTarget);
  const poise=share(hit.basePoiseDamage,wave.perHitPoise*wave.maxHitsPerTarget);
  form.compositePhases=[
    {id:'draw_sweep',phaseKind:'static_hits',startTrigger:timed,triggerRawTick:hit.activeTicks[0],
     onInterrupt:'cancel',replacesStaticHits:false,damageBudgetRatio:damage,poiseBudgetRatio:poise},
    {id:'draw_edge',phaseKind:'projectile',startTrigger:timed,triggerRawTick:wave.spawnAtRawTick,
     onInterrupt:'continue_detached',replacesStaticHits:false,damageBudgetRatio:1-damage,poiseBudgetRatio:1-poise}
  ];
}

export function drawTargetRate(hit:SkillHitEvent,down:boolean,anchored:boolean):number {
  return hit.vfxType==='draw_sword_crush' && (down||anchored) ? 1.3 : 1;
}

export function danceRhythm(weapon:WeaponSubType) {
  // 4,900% total, including the entire finish. The heavy blade favours close
  // cuts, the short sword favours the moving waves. CP01 has its own handoff.
  switch(weapon){
    case 'katana': case 'lightsabre':return {count:24,period:4,cut:140,waves:3};
    case 'short_sword':return {count:12,period:9,cut:240,waves:4};
    case 'bludgeon':return {count:12,period:9,cut:265,waves:0};
    default:return {count:12,period:10,cut:310,waves:3};
  }
}

export function swordDanceTip(weapon:WeaponSubType,phantom:boolean):string {
  if(phantom)return '本人三斩后即可移动，剑影留在原地继续七斩';
  const {count,waves}=danceRhythm(weapon);
  return '原地连斩 '+count+' 次，'+(waves?'以 '+waves+' 道剑气收尾，↑↓ 控制方向':'以地面冲击波收尾')+
    '。连按技能键或普攻可加速，连斩中切换武器可提前收招';
}

export function swordDance(channel:ChannelLoopSpec,weapon:WeaponSubType){
  const profile=danceRhythm(weapon),f=channel.finisherHit;
  if(!f||channel.vfxType!=='sword_dance_slash')return;
  const duration=profile.count*profile.period;
  channel.startupTicks=9;
  channel.loopPeriodTicks=profile.period;
  channel.minLoopTicks=channel.maxLoopTicks=duration;
  channel.moveSpeedMult=0;
  channel.finisherTicks=24;
  channel.swordWaves=profile.waves;
  channel.loopHit={...channel.loopHit,percentValue:profile.cut,hitstopMult:.15,
    basePoiseDamage:profile.count===24?2:4,launch:stationary,
    statusInflict:weapon==='katana'?{type:'bleeding',chance:.04,basePower:270}:null};
  const shock=profile.waves===0;
  channel.finisherHit={...f,percentValue:4900-profile.cut*profile.count,
    vfxType:shock?'wm_blunt_impact':'blade_wave',
    hitbox:shock?{x:[-88,278],y:[-109,109],z:[0,138]}:
        {x:[-20,460],y:[-78,78],z:[0,155]}};
}

export function dancingWave(hit:SkillHitEvent,count:number,index:number,lane:number):ProjectileWaveSpecV36 {
  const share=(value:number)=>Math.round(value*(index+1)/count)-Math.round(value*index/count);
  const last=index===count-1;
  return {
    shape:'crescent',spawnOffsetX:18,spawnZ:0,speedX:1120,minSpeedX:1120,accelX:0,
    halfW:46,halfY:hit.hitbox.y[1],height:hit.hitbox.z[1],laneSpeed:lane*275,
    maxDistancePx:hit.hitbox.x[1]-64,lifeTicks:28,pierce:true,perTargetHitIntervalTicks:1,maxHitsPerTarget:1,
    pushVx:0,pullStrength:0,reflectable:false,damageMode:hit.damageMode,
    perHitPercent:share(hit.percentValue),perHitFixed:share(hit.fixedValue),perHitPoise:share(hit.basePoiseDamage),
    hitstopMult:last?hit.hitstopMult:.22,hitstunTicks:hit.hitstunTicks,launch:last?hit.launch:stationary,
    element:null,statusInflict:hit.statusInflict,vfxType:'isd_wave_finale',
  };
}
