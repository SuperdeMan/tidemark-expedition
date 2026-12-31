import {clamp,WALKABLE_X_MIN,WALKABLE_Y_MIN,WALKABLE_Y_MAX} from './physics';
import type {ActiveBuffInstance, RawInputState, SkillDefinition, SkillHitEvent} from './types';
import type {AirCastSpec, ChannelLoopSpec, ProjectileWaveSpecV36, SkillFormSpecV36} from './skillPrimitives';

// Optional air entries are evaluated by both the input parser and the actual
// launch gate. "Both" is distinct from an air-only grab and from jumping X/Z.
const additionalAir = new Set([
  'brawler_e','brawler_r','brw_true_awakening','vag_h','ds_w',
  'rog_h','rog_r','rog_t','rog_y','rog_shining_cut','kun_fuma_shuriken','ek_d',
  'voy_rope_tide_H','voy_rope_tide_R','voy_rain_scribe_A','voy_rain_scribe_E',
  'voy_coral_wing_D','voy_coral_wing_R','voy_north_pike_E',
]);
export function extraAirCast(id:string):AirCastSpec|null {
  if(!additionalAir.has(id))return null;
  return {mode:'both',minZ:id==='vag_h'||id==='voy_coral_wing_R'?28:1,maxPerJump:1,
    hoverGravityMult:.55,maxHoverTicks:8,recoilVz:0,landingCancel:false};
}

// Each footprint is [forward offset, half-width, half-depth]. Several older
// moves inherited a narrow frontal hit from the slot they were first put in.
const area:Readonly<Record<string,readonly [number,number,number]>>={
  nen_master_h:[0,260,122],rog_f:[0,174,86],brawler_w:[0,215,112],
  dk_a:[0,193,97],dk_f:[65,209,100],avenger_s:[20,178,87],
  exorcist_s:[0,171,86],ek_d:[0,216,105],battle_mage_e:[72,190,103],
  asura_wave_burst:[0,195,115],
};
const still={x:0,y:0,z:0};
function cover(h:SkillHitEvent,offset:number,half:number,depth:number) {
  h.hitbox={...h.hitbox,x:[offset-half,offset+half],y:[-depth,depth]};
  h.sweep=true;
}
const share=(n:number,i:number,total:number)=>Math.round(n*(i+1)/total)-Math.round(n*i/total);

// Keep the cast's attack/poise budget even when replacing placeholder
// timings. Separate the finishing strike so speed-up never repeats it.
function beats(ch:ChannelLoopSpec,n:number,period:number,minimum=n){
  const old=Math.ceil(ch.maxLoopTicks/ch.loopPeriodTicks);
  const loop=ch.loopHit,last=ch.finisherHit;
  for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const){
    const budget=old*loop[k];
    loop[k]=last?Math.floor(budget/n):Math.round(budget/n);
    if(last)last[k]+=budget-loop[k]*n;
  }
  ch.loopPeriodTicks=period;
  ch.minLoopTicks=minimum*period;ch.maxLoopTicks=n*period;
  ch.tapAttackFires=true;
  if(n>old)loop.hitstopMult=Math.min(loop.hitstopMult,.21);
  loop.launch=still;
}
function splitStage(stage: import('./skillPrimitives').RekkaStageSpec, at:number){
  stage.secondContactTick=at;
  stage.hit.hitstopMult*=.5;
  for(const stat of ['percentValue','fixedValue','basePoiseDamage'] as const)
    stage.hit[stat]=Math.round(stage.hit[stat]/2);
}

// Count rotations, bullets and repeated strikes separately from the
// finishing hit. Reuse the per-cast budget in beats(), including poise.
// Repeated contacts inside one stage keep the original input windows and
// follow-up choice. Apply equipment to the stage total before dividing it.
const contacts:Readonly<Record<string,readonly number[]>>={
  rog_h:[6,2],
  avenger_annihilation_strike:[1,1,6],
  voy_red_ferry_D:[1,5],
  voy_moon_shield_A:[10,1],
  voy_coral_wing_A:[7,1],
  voy_letter_runner_S:[9,9],
  voy_north_pike_A:[1,4,4],
  voy_dusk_compass_S:[4,4],
};
function spreadStage(stage:import('./skillPrimitives').RekkaStageSpec,n:number,id:string){
  if(n<2)return;
  const h=stage.hit,start=h.activeTicks[0];
  const original=stage.totalTicks;
  const gap=id==='rog_h'?3:id==='avenger_annihilation_strike'?5:3;
  stage.contacts={count:n,gap};
  h.activeTicks=[start,start+(n-1)*gap+2];
  stage.totalTicks=Math.max(original,h.activeTicks[1]+3);
  // Match travel to the longer animation, even on a retreating stage.
  stage.dashVx*=Math.ceil(original*.78)/Math.ceil(stage.totalTicks*.78);
  if(stage.totalTicks>original){
    stage.inputWindow[1]+=stage.totalTicks-original;
    if(stage.superArmorTicks)stage.superArmorTicks[1]+=stage.totalTicks-original;
    if(stage.cancelOutWindow)stage.cancelOutWindow[1]+=stage.totalTicks-original;
  }
  if(id==='voy_moon_shield_A')cover(h,0,178,114);
  if(id==='voy_north_pike_A')cover(h,55,161,82);
  if(id==='voy_coral_wing_A')h.hitbox.x=[-55,199];
  if(id==='voy_letter_runner_S')h.hitbox.x=[-92,215];
  if(id==='voy_dusk_compass_S')h.hitbox.z=[-140,161];
}
export function stageContact(stage:import('./skillPrimitives').RekkaStageSpec,time:number){
  const plan=stage.contacts,base=stage.hit;
  if(!plan)return base;
  const idx=Math.floor((time-base.activeTicks[0])/plan.gap);
  if(idx<0||idx>=plan.count)return;
  const end=idx===plan.count-1;
  const hit={...base,hitstopMult:end?base.hitstopMult:.12,launch:end?base.launch:still,
    statusInflict:end?base.statusInflict:null};
  for(const stat of ['percentValue','fixedValue','basePoiseDamage'] as const)
    hit[stat]=share(base[stat],idx,plan.count);
  return hit;
}

export function refineContactCounts(skill:SkillDefinition,form:SkillFormSpecV36|null,buffs:readonly ActiveBuffInstance[]){
  if(!form||skill.formId)return;
  const {id}=skill,ch=form.channel;
  if(id==='asura_d'&&form.projectile?.vfxType==='asura_ice_columns'){
    const p=form.projectile;
    // A wall can clamp the entire line to one X. A single target still
    // cannot take all 22 pillars. Split the former two-column budget.
    p.spawnOffsetX=14;p.chainCount=22;p.chainStepPx=16;p.chainIntervalTicks=2;
    p.halfW=52;p.lifeTicks=10;p.columnHitLimit=9;p.hitstopMult=.15;
    p.perHitFixed=Math.round(p.perHitFixed*2/p.columnHitLimit);
    p.perHitPoise=Math.round(p.perHitPoise*2/p.columnHitLimit);
    p.launch=still;
  }
  if(id==='brawler_e'&&form.projectile?.vfxType==='venom_bomb'){
    skill.stagedSequence=true;
    if(form.projectile.spawnAtRawTick!==undefined)form.projectile.spawnAtRawTick=13;
  }
  if(id==='voy_rime_sail_H'&&form.projectile&&skill.timeline.hits[0]){
    const p=form.projectile,hit=skill.timeline.hits[0],total=p.maxHitsPerTarget;
    // The ice drill travels with the character. A fixed target takes the
    // whole impact once. Only movable targets are carried through the rush.
    form.channel={startupTicks:7,loopPeriodTicks:2,minLoopTicks:44,maxLoopTicks:44,sustainMode:'timed',
      moveSpeedMult:0,allowTurn:false,tapAttackFires:false,tapSpeedupCap:1,cancelOnJump:false,
      glideSpeed:396,pullStrength:16,vfxType:'ice_shatter',loopHit:{...hit,activeTicks:[0,1],
        hitbox:{x:[-74,157],y:[-78,78],z:[0,150]},vfxType:'ice_shatter',hitstopMult:.07,
        damageMode:p.damageMode,fixedValue:p.perHitFixed*total,percentValue:p.perHitPercent*total,
        basePoiseDamage:p.perHitPoise*total,launch:still,statusInflict:p.statusInflict}};
    delete form.projectile;
    form.delegation={tier:'P1',replacesStaticHits:true,replacesLegacyRepeat:true};
    skill.timeline.dashVelocityX=0;
  }
  if(id==='nen_master_energy_cannon'&&form.projectile){
    const p=form.projectile;
    const count=p.maxHitsPerTarget;
    p.maxHitsPerTarget=5;p.perTargetHitIntervalTicks=2;
    p.perHitPercent=Math.round(p.perHitPercent*count/5);p.perHitPoise=Math.round(p.perHitPoise*count/5);
    p.pushVx=22;p.hitstopMult=.17;
  }
  if(id==='crusader_e'&&form.projectile&&form.secondaryTrigger?.followupHit){
    const p=form.projectile;
    p.perHitFixed=Math.round(p.perHitFixed*p.maxHitsPerTarget/15);p.perHitPoise=2;
    p.maxHitsPerTarget=15;p.perTargetHitIntervalTicks=3;p.hitstopMult=.12;
    form.secondaryTrigger.followupHit.statusInflict={type:'stun',chance:.9,basePower:0,durationTicks:180};
  }
  if(id==='voy_night_pike_H'||id==='voy_night_pike_W'||id==='voy_night_pike_A')skill.timeline.dashVelocityX=0;
  if(id==='voy_night_pike_W'&&form.projectile?.fallingBarrage){
    const p=form.projectile,b=p.fallingBarrage!;
    b.waveCount=5;b.waveIntervalTicks=7;b.projectilesPerWave=4;
    b.maxHitsPerTargetAcrossWaves=10;
    p.perHitPercent=Math.round(p.perHitPercent*.6);p.perHitPoise=Math.round(p.perHitPoise*.6);
  }
  if(id==='dk_s'&&form.projectile?.vfxType==='dark_wave'){
    const p=form.projectile;
    p.maxHitsPerTarget=4;p.perTargetHitIntervalTicks=3;
    p.hitstopMult=.18;p.launch=still;
  }
  if(ch)switch(id){
    case 'el_arctic_burst':beats(ch,7,10);break;
    case 'rg_wild_shot':
      beats(ch,29,3);
      // The thirtieth shot completes the volley, it is not an extra slam.
      ch.loopHit.hitbox.x=[-257,257];
      break;
    case 'mk_hurricane_roll':beats(ch,10,6,5);break;
    case 'battle_mage_h':beats(ch,20,4,10);break;
    case 'crusader_w':
      beats(ch,16,6);ch.sustainMode='timed';ch.cancelOnJump=false;ch.skipToFinisherOnJump=true;
      break;
    case 'avenger_h':{
      const demon=buffs.some(b=>b.id==='form:avenger_r'&&b.remainingTicks>0);
      // Keep the wheel's original full travel time near 42 frames. Eight
      // rolling beats plus the exit slash share the previous full budget.
      beats(ch,demon?5:8,5);ch.sustainMode='timed';ch.glideSpeed=demon?528:414;
      ch.moveSpeedMult=0;ch.allowTurn=false;ch.tapSpeedupCap=1;
      cover(ch.loopHit,0,136,88);cover(ch.finisherHit!,32,183,101);
      break;
    }
    case 'voy_rose_turn_R':beats(ch,25,4);ch.finisherTicks=13;break;
    case 'voy_rime_sail_E':
      beats(ch,45,3);ch.pullStrength=4;ch.finisherTicks=15;
      break;
    case 'voy_silent_keel_S':
      beats(ch,19,3);ch.skipToFinisherOnJump=true;ch.cancelOnJump=false;
      cover(ch.loopHit,0,162,99);cover(ch.finisherHit!,0,204,119);
      break;
    case 'voy_north_pike_W':beats(ch,15,4);ch.finisherTicks=14;break;
    case 'voy_tide_lyre_W':
      beats(ch,12,8);cover(ch.loopHit,0,266,163);cover(ch.finisherHit!,0,285,185);
      break;
    case 'ds_blood_feast':beats(ch,14,4,8);break;
    case 'van_q':beats(ch,12,5,7);break;
    case 'ek_twister_lance':beats(ch,10,6,6);break;
    case 'vag_q':
      beats(ch,10,6);
      ch.startupTicks=10;ch.moveSpeedMult=0;ch.allowTurn=false;
      ch.finisherTicks=16;
      break;
  }
  const chain=form.rekka;
  const profile=contacts[id];
  if(chain&&profile?.length===chain.stages.length){
    chain.stages.forEach((stage,i)=>spreadStage(stage,profile[i]!,id));
  }
  if(chain&&id==='vag_w'){
    chain.allowEarlyStop=true;
    chain.finishAfterSecond=true;
    splitStage(chain.stages.at(-1)!,8);
  }
  if(chain&&id==='vag_d'){
    chain.allowEarlyStop=false;
    splitStage(chain.stages[0]!,7);
    for(const stage of chain.stages)cover(stage.hit,0,138,79);
  }
  const wave=form.projectile;
  if(wave&&(id==='vag_h'||id==='sm_h')){
    // One collision per emitted blade even if its animation overlaps a
    // large target. Match animation and damage to independent flights.
    const dragon=id==='vag_h';
    wave.perHitPercent*=wave.maxHitsPerTarget;
    wave.perHitFixed*=wave.maxHitsPerTarget;
    wave.perHitPoise*=wave.maxHitsPerTarget;
    wave.maxHitsPerTarget=1;
    wave.salvo=dragon?10:3;
    wave.salvoPeriod=dragon?3:7;
    wave.spawnAtRawTick=dragon?7:10;
    wave.maxDistancePx=dragon?650:400;
    wave.lifeTicks=dragon?54:32;
    wave.speedX=dragon?774:840;
    wave.minSpeedX=wave.speedX;
    wave.accelX=0;
    wave.pushVx=0;wave.hitstopMult=dragon?.12:.27;
    wave.halfY=dragon?40:wave.halfY;
    skill.timeline.dashVelocityX=0;
  }
}

function barrage(skill:SkillDefinition,form:SkillFormSpecV36|null,count:number,period:number,kind:string) {
  const first=skill.timeline.hits[0]!,last=skill.timeline.hits.at(-1)!;
  const loopHit:SkillHitEvent={...first,activeTicks:[0,1],launch:still,statusInflict:null,hitstopMult:.18};
  const finisherHit:SkillHitEvent={...last,activeTicks:[2,5],hitstopMult:1};
  for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const){
    const value=skill.timeline.hits.reduce((s,h)=>s+h[k],0);
    loopHit[k]=Math.floor(value*.7/count);
    finisherHit[k]=value-loopHit[k]*count;
  }
  const channel:ChannelLoopSpec={
    startupTicks:8,minLoopTicks:count*period,maxLoopTicks:count*period,
    loopPeriodTicks:period,sustainMode:'timed',moveSpeedMult:0,allowTurn:false,
    tapAttackFires:true,tapSpeedupCap:1.65,cancelOnJump:false,loopHit,finisherHit,
    finisherTicks:18,vfxType:kind,
  };
  return {...form,delegation:{tier:'P1',replacesStaticHits:true,replacesLegacyRepeat:true},channel} satisfies SkillFormSpecV36;
}

function windup(start:number,max:number,size=1):NonNullable<SkillFormSpecV36['charge']>{
  return {holdAtRawTick:start,maxTicks:max,autoReleaseOnMax:true,moveSpeedMult:0,
    chargeVfxType:'asura_wave_charge',tiers:[0,1,2].map(i=>({
      minTicks:Math.round(max*i/2),tierId:['instant','partial','charged'][i]!,
      damageMult:1,scaleX:1+(size-1)*i/2,scaleY:1+(size-1)*i/2,
    }))};
}

function singleProjectile(skill:SkillDefinition,range:number,velocity:number,kind:string):ProjectileWaveSpecV36 {
  const h=skill.timeline.hits[0]!;
  return {shape:'rect',spawnOffsetX:35,spawnZ:18,spawnAtRawTick:h.activeTicks[0],
    speedX:velocity,accelX:0,minSpeedX:velocity,maxDistancePx:range,lifeTicks:Math.ceil(range*60/velocity)+6,
    halfW:33,halfY:40,height:95,pierce:false,perTargetHitIntervalTicks:1,maxHitsPerTarget:1,
    pushVx:0,pullStrength:0,reflectable:false,damageMode:h.damageMode,perHitPercent:h.percentValue,
    perHitFixed:h.fixedValue,perHitPoise:h.basePoiseDamage,hitstopMult:h.hitstopMult,
    hitstunTicks:h.hitstunTicks,launch:h.launch,element:null,statusInflict:h.statusInflict,vfxType:kind};
}
function volley(form:SkillFormSpecV36|null,projectile:ProjectileWaveSpecV36){
  return {...form,delegation:{tier:'P1',replacesStaticHits:true},projectile} satisfies SkillFormSpecV36;
}


// Build the two ground volleys and the airborne volley as individual
// contacts. Splitting an existing budget keeps weapon/training scaling intact.
function revolverAwakening(skill:SkillDefinition,air:boolean) {
  const t=skill.timeline,src=t.hits,first=src[0]!,last=src.at(-1)!;
  const n=air?96:14;
  const start=(i:number)=>air ? i===0?11:i<=35?20+(i-1)*2:i<=70?100+(i-36)*2:184+(i-71)*2
    : i<13?11+i*8:124;
  const lastTick=start(n-1);
  const perBlast=air?7:4;
  const weight=n-1+perBlast;
  const hits=Array.from({length:n},(_,i)=>{
    const end=i===n-1,stomp=air&&i===0;
    const a=start(i),b=air&&i>=71;
    const hit:SkillHitEvent={...(end?last:first),activeTicks:[a,a+(end?4:2)],
      hitbox:{x:stomp?[-252,252]:b?[-215,482]:air?[-30,524]:[-332,501],
        y:stomp?[-128,128]:[-136,136],z:[b?-200:0,214]},
      vfxType:stomp?'scud_stomp':end?'revolver_finale':'revolver_barrage',
      launch:end?last.launch:stomp?{x:0,y:0,z:128}:still,
      statusInflict:end?last.statusInflict:null,hitstunTicks:end?last.hitstunTicks:14,
      hitstopMult:end?.85:0};
    if(stomp)hit.sweep=true;
    return hit;
  });
  for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const){
    const budget=src.reduce((v,h)=>v+h[k],0);
    hits.forEach((h,i)=>h[k]=i===n-1?budget-Math.round(budget*i/weight):share(budget,i,weight));
  }
  t.hits=hits;t.totalTicks=lastTick+21;t.dashVelocityX=0;
  if(t.invulnTicks)t.invulnTicks=[t.invulnTicks[0],lastTick+5];
  if(t.superArmorTicks)t.superArmorTicks=[t.superArmorTicks[0],lastTick+5];
}

// Both engines compile the same equipped casts. Keep the launcher's set
// of cancellable attacks independent of their page or physical shortcut.
const artillery = new Set([
  'launcher_a','launcher_s','launcher_d','launcher_f','launcher_h',
  'launcher_q','launcher_w','launcher_e','launcher_plasma_booster',
]);
export function isHeavyWeapon(id:string){return artillery.has(id)}
const doubleThrows=new Set(['brawler_a','brawler_s','brawler_q','brawler_f']);
function applyStance(skill:SkillDefinition,form:SkillFormSpecV36|null,buffs:readonly ActiveBuffInstance[]){
  const {id}=skill;
  if(id==='brawler_double_throw'&&skill.buffEffect){
    // A second throw already has its own coefficients and status rolls.
    // Do not also grant the former global damage multipliers.
    skill.buffEffect.skillAttackPct=0;
    delete skill.buffEffect.statusTargetBonusPct;
  }
  if(doubleThrows.has(id)&&form?.projectile&&buffs.some(b=>b.id==='buff_brawler_double_throw'&&b.remainingTicks>0)){
    const p=form.projectile;
    p.salvo=2;
    p.perHitPercent=Math.round(p.perHitPercent*1.25);
    p.perHitFixed=Math.round(p.perHitFixed*1.25);
    if(p.statusInflict)p.statusInflict.chance=Math.min(1,p.statusInflict.chance*1.6);
  }
  if(!artillery.has(id)||!buffs.some(b=>b.id==='buff_launcher_concentrated_fire'&&b.remainingTicks>0))return;
  if(form?.channel){
    form.channel.recoilVx=0;
    form.channel.startupTicks=Math.max(1,Math.round(form.channel.startupTicks*.6));
    if(form.channel.finisherTicks)form.channel.finisherTicks=Math.max(form.channel.finisherHit?.activeTicks[1]??3,Math.round(form.channel.finisherTicks*.6));
  }
  // Preserve all charge tiers, emitted rounds and aim time. Only shorten
  // wind-up and recovery that are not already accelerated by the buff.
  const t=skill.timeline;
  const clock=skill.scalingMode==='fixed'?.6:.84;
  const proj=form?.projectile;
  if(proj?.spawnAtRawTick){
    const fire=Math.round(proj.spawnAtRawTick*clock);
    proj.spawnAtRawTick=Math.max(form?.charge?.holdAtRawTick??1,fire);
    const latest=proj.spawnAtRawTick+9*((proj.salvo??1)-1);
    t.totalTicks=Math.max(latest+5,Math.round(t.totalTicks*clock));
    for(const h of t.hits)h.activeTicks=[
      Math.min(t.totalTicks-2,Math.round(h.activeTicks[0]*clock)),
      Math.min(t.totalTicks-1,Math.round(h.activeTicks[1]*clock))];
    if(t.superArmorTicks)t.superArmorTicks[1]=Math.min(t.totalTicks-1,t.superArmorTicks[1]);
  }
}

export function refineCastShape(skill:SkillDefinition,form:SkillFormSpecV36|null,airborne:boolean,buffs:readonly ActiveBuffInstance[]){
  const {id,timeline}=skill;
  if(skill.formId)return form; // authored short/long paths own their timing
  if((id==='rg_awakening_scud_genocide'||id==='rg_awakening2_seventh_flow')&&timeline.hits.length)
    revolverAwakening(skill,id==='rg_awakening_scud_genocide');
  if(id==='wm_awakening2_myriad_swords' && form?.projectile?.floatingArray && form.secondaryTrigger){
    form.projectile.lifeTicks=2406;
    form.projectile.floatingArray.followAttacks=true;
    form.secondaryTrigger.windowTicks=[35,2400];
  }
  if(id==='wm_meteor_fall'&&form?.projectile?.fallingBarrage){
    // Separate falling blades instead of landing the entire per-target cap
    // on the first frame. Later blades may still catch late arrivals.
    const rain=form.projectile.fallingBarrage;
    rain.waveCount=38;rain.projectilesPerWave=1;rain.waveIntervalTicks=3;
  }
  const air=extraAirCast(id);
  if(air)form={...form,airCast:air};
  const radius=area[id];
  if(radius){
    for(const hit of timeline.hits)cover(hit,...radius);
    timeline.dashVelocityX=0;
  }
  if(id==='nen_master_h'&&timeline.hits[0]){
    timeline.hits[0].statusInflict={type:'stun',chance:.7,basePower:0,durationTicks:90};
  }
  if(id==='nen_master_q'&&form?.field){
    form.field.spawnOffsetX=0;
    form.field.radiusPx=204;
  }
  if(id==='brawler_w'&&timeline.hits.length){
    form=barrage(skill,form,25,4,'street_storm');
    const ch=form.channel!;
    ch.loopHit.statusInflict={type:'immobilize',basePower:0,chance:1,durationTicks:18};
    ch.finisherHit!.statusInflict={type:'burn',basePower:430,chance:1,durationTicks:180};
    cover(ch.finisherHit!,0,251,129);
    ch.cancelOnJump=true;
  }
  if(id==='dk_q'&&timeline.hits.length){
    form=barrage(skill,form,13,6,'dark_wave');
    const ch=form.channel!;
    ch.swordWaves=3;
    ch.loopHit.hitbox={x:[-28,210],y:[-74,74],z:[0,140]};
    ch.finisherHit!.hitbox={x:[-18,446],y:[-82,82],z:[0,143]};
    ch.finisherTicks=21;
  }
  if(id==='dk_s'&&timeline.hits.length){
    const projectile=singleProjectile(skill,405,690,'dark_wave');
    Object.assign(projectile,{shape:'crescent',halfW:46,halfY:65,height:126,
      pierce:true,blastRadius:111,explodeAtEnd:true,element:'dark'});
    form=volley(form,projectile);
  }
  if(id==='launcher_s'&&timeline.hits.length){
    const projectile=singleProjectile(skill,554,1460,'launcher_shell');
    projectile.element='fire';
    form=volley(form,projectile);
  }
  if(id==='launcher_e'&&timeline.hits.length){
    const projectile=singleProjectile(skill,483,878,'fm31_shell');
    Object.assign(projectile,{element:'fire',blastRadius:119,salvo:3,halfW:23,halfY:26,hitstopMult:.35});
    form=volley(form,projectile);
  }
  if((id==='brawler_a'||id==='brawler_s')&&timeline.hits.length){
    const sand=id==='brawler_a';
    const p=singleProjectile(skill,sand?206:296,sand?726:866,sand?'sand_fan':'brick_throw');
    p.pierce=sand;p.halfW=sand?39:29;p.halfY=sand?62:42;p.spawnZ=sand?12:26;
    if(sand)p.statusInflict={type:'blind',chance:.64,basePower:0,durationTicks:140};
    timeline.dashVelocityX=0;
    form=volley(form,p);
  }
  if(id==='brawler_e'&&timeline.hits.length){
    const projectile=singleProjectile(skill,250,505,'venom_bomb');
    Object.assign(projectile,{blastRadius:144,halfW:18,halfY:38,height:94,
      statusInflict:{type:'poison',chance:1,basePower:280,durationTicks:180}});
    timeline.dashVelocityX=0;
    form=volley(form,projectile);
  }
  if(id==='el_ice_wall'&&form?.projectile){
    const wall=form.projectile;
    // Spawn once around the caster. Walking away must leave the wall behind.
    wall.spawnOffsetX=0;wall.speedX=wall.accelX=wall.minSpeedX=0;
    wall.halfW=184;wall.halfY=103;
    wall.perHitPercent*=wall.maxHitsPerTarget;wall.perHitPoise*=wall.maxHitsPerTarget;
    wall.maxHitsPerTarget=1;wall.pushVx=0;
    wall.statusInflict={type:'slow',chance:1,basePower:0,durationTicks:180};
    wall.lifeTicks=132;
  }
  if((id==='el_void'||id==='el_lantern_firebomb')&&form?.projectile){
    const ball=form.projectile,voidOrb=id==='el_void';
    const max=voidOrb?60:28;
    form.charge={holdAtRawTick:4,maxTicks:max,autoReleaseOnMax:true,moveSpeedMult:0,
      chargeVfxType:'asura_wave_charge',tiers:[
        {minTicks:0,tierId:'instant',damageMult:1,scaleX:1,scaleY:1},
        {minTicks:Math.round(max*.5),tierId:'partial',damageMult:1,scaleX:1.2,scaleY:1.2},
        {minTicks:max,tierId:'charged',damageMult:1,scaleX:1.5,scaleY:1.5},
      ]};
    if(voidOrb){
      ball.maxHitsPerTarget=8;ball.perTargetHitIntervalTicks=18;ball.perHitPercent=255;
      ball.lifeTicks=212;
    }else ball.blastRadius=99;
  }


  if(id==='st_bone_crusher'&&timeline.hits[0]){
    timeline.hits[0].statusInflict={type:'slow',chance:.74,basePower:0,durationTicks:135};
  }
  if(id==='st_lightning_dance'&&timeline.hits.length===3){
    // The first kick acquires the target. Eleven routed contacts already
    // exist in the profession controller; the old two static hits duplicated them.
    const h=timeline.hits[0];
    for(const k of ['percentValue','fixedValue'] as const){
      const old=timeline.hits.reduce((v,j)=>v+j[k],0)+11*.22*h[k];
      h[k]=Math.round(old/(1+11*.22));
    }
    timeline.hits=[h];timeline.dashVelocityX=0;
  }
  if(id==='rg_multi_headshot' && form?.rekka?.stages.length===6){
    const stages=[...form.rekka.stages];
    const [reserve]=stages.splice(4,1);
    form.rekka.stages=stages;
    for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const){
      for(let i=0;i<4;i++)stages[i]!.hit[k]+=share(reserve!.hit[k],i,4);
    }
    for(const stage of stages){
      stage.hit.hitbox.x=[0,590];
      stage.hit.vfxType='hand_fire_aim';
      stage.yShiftPx=19;
    }
  }
  if(id==='wm_heart_piercer'&&form?.secondaryTrigger){
    // Same single static delivery as a regular held melee strike.
    // Only the mark is independently triggerable.
    delete form.keepStaticTimelineHits;
    form.delegation={tier:'P0',replacesLegacyCharge:true,replacesLegacySecondary:true};
    form.charge=windup(7,48);
    form.charge.applyTierToStaticHits=true;
  }
  if(id==='crusader_s'&&timeline.hits.length){
    const cross=singleProjectile(skill,426,731,'holy_cross_shot');
    Object.assign(cross,{element:'light',blastRadius:130,halfW:35,halfY:50,height:132});
    timeline.dashVelocityX=0;
    form=volley(form,cross);
  }
  if(id==='vag_e'&&form?.charge&&timeline.hits.length){
    const palm=singleProjectile(skill,400,760,'lotus_palm');
    Object.assign(palm,{shape:'orb',spawnOffsetX:21,spawnZ:0,halfW:69,halfY:88,height:164,
      blastRadius:135,explodeAtEnd:true,pierce:true,pushVx:50,launch:still});
    timeline.dashVelocityX=0;
    delete form.charge.aim;
    form.charge.applyTierToStaticHits=false;
    form=volley(form,palm);
  }
  if(id==='ek_a'&&timeline.hits.length){
    const disc=singleProjectile(skill,422,806,'armor_wheel');
    Object.assign(disc,{shape:'orb',spawnZ:5,halfW:52,halfY:58,height:117,
      pierce:true,statusInflict:{type:'curse',chance:1,durationTicks:90,basePower:0}});
    timeline.dashVelocityX=0;
    form=volley(form,disc);
    form.charge=windup(5,32);
    for(const [i,t] of form.charge.tiers.entries())t.overrideProjectile={
      statusInflict:{type:'curse',chance:1,durationTicks:90+45*i,basePower:0}};
  }
  if(id==='ek_w'&&timeline.hits.length===1){
    const h=timeline.hits[0]!;
    timeline.hits=[10,24,44].map((t,i)=>{
      const hit={...h,activeTicks:[t,t+3] as [number,number],hitstopMult:i===2?1.25:.51,
        statusInflict:i===2?h.statusInflict:null,launch:i===0?still:i===1?{x:0,y:0,z:145}:h.launch};
      for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const)
        hit[k]=i===2?h[k]-2*Math.floor(h[k]*.24):Math.floor(h[k]*.24);
      if(i===0)cover(hit,0,193,89);
      else if(i===1)cover(hit,114,120,69);
      else cover(hit,126,198,93);
      return hit;
    });
  }
  if(id==='vag_a'&&timeline.hits.length){
    timeline.dashVelocityX=0;
    form=barrage(skill,form,10,4,'dual_flash');
    form.channel!.skipToFinisherOnJump=true;
    form.channel!.loopHit.hitbox.x=[-16,243];
    form.channel!.loopHit.hitstopMult=.08;
    form.channel!.startupTicks=6;
    form.channel!.finisherTicks=11;
  }
  if(id==='el_arctic_burst'&&form?.channel){
    form.charge=windup(5,48,1.4);
    const ch=form.channel;
    beats(ch,5,12);
    ch.tapSpeedupCap=1.9;ch.cancelOnJump=true;ch.moveSpeedMult=0;ch.sustainMode='timed';
  }
  if(id==='sm_hurricane_blade'&&form?.field){
    form.charge=windup(5,38);
  }
  if((id==='mechanic_s'||id==='mechanic_ez10')&&form?.field){
    form.charge=windup(4,36);
  }
  if(id==='voy_moon_shield_E'&&form?.channel){
    form.charge=windup(3,120);
  }
  if(id==='sm_d' && form?.channel){
    // A summoned sword image attacks after the owner recovers. The hit
    // values and final launch remain those of the original complete combo.
    const ch=form.channel;
    beats(ch,5,10);
    const h=ch.loopHit;
    timeline.totalTicks=19;
    timeline.hits=[{...timeline.hits[0]!,activeTicks:[5,8]}];
    timeline.dashVelocityX=0;
    form={delegation:{tier:'P1',replacesStaticHits:true,replacesLegacyRepeat:true},
      field:{kind:'hazard_zone',shape:'circle',dedupeKey:'sm_blade_phantom',
        maxInstancesSameKind:1,radiusPx:117,spawnOffsetX:113,durationTicks:60,pulsePeriodTicks:10,
        damageMode:h.damageMode,perPulsePercent:h.percentValue,perPulseFixed:h.fixedValue,
        perPulsePoise:h.basePoiseDamage,element:null,vfxType:'slash_arc',clearOnRoomExit:true,
        lastPulse:ch.finisherHit}};
  }
  if(id==='mk_instant_punch' && timeline.hits.length===1){
    const h=timeline.hits[0]!;
    timeline.dashVelocityX=0;
    h.hitbox={x:[0,306],y:[-67,67],z:[0,146]};
    h.launch={x:-76,y:0,z:0};h.hitstopMult=.83;
    // The second input recalls enemies with a spinning fist. The initial
    // straight punch still works on its own, even against an anchored boss.
    skill.pullOnRepeat=true;
    for(let i=0;i<4;i++){
      const extra={...h,activeTicks:[16+i*4,18+i*4] as [number,number],
        hitbox:{...h.hitbox},hitstopMult:i<3?.15:.88,statusInflict:null,
        launch:i<3?still:{x:130,y:0,z:135},vfxType:i<3?'hurricane_spin':'gauntlet_knuckles'};
      for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const)extra[k]=share(Math.round(h[k]*.4),i,4);
      timeline.hits.push(extra);
    }
  }
  if(id==='sm_s'){
    // Rush through the target, with an early slash on a fresh second press.
    timeline.dashVelocityX=670;skill.stopRushOnRepeat=true;
    for(const h of timeline.hits)h.hitbox.x=[-113,174];
  }
  if(id==='rog_a' && airborne && timeline.hits.length){
    form=barrage(skill,form,10,4,'talon_kick');
    const ch=form.channel!;
    ch.startupTicks=3;ch.finisherTicks=11;ch.cancelOnJump=true;
    ch.loopHit.hitbox={x:[-48,143],y:[-59,59],z:[-168,96]};
    cover(ch.finisherHit!,43,125,74);ch.finisherHit!.hitbox.z=[-202,124];
    timeline.dashVelocityX=0;
  }
  if(id==='rog_h' && form?.rekka?.stages.length===2){
    const [flight,dive]=form.rekka.stages;
    flight!.totalTicks=25;flight!.inputWindow=[4,24];flight!.dashVx=830;
    flight!.hit.activeTicks=[3,21];flight!.hit.hitbox={x:[-50,115],y:[-69,69],z:[-176,139]};
    dive!.totalTicks=13;dive!.hit.activeTicks=[5,8];dive!.dashVx=320;
    cover(dive!.hit,34,162,96);
    dive!.hit.hitbox.z=[-174,153];
    timeline.dashVelocityX=0;
  }
  if(id==='rog_excel_strike' && timeline.hits.length===1){
    timeline.dashVelocityX=0;
    timeline.hits[0]!.activeTicks=airborne?[8,12]:[17,21];
    cover(timeline.hits[0]!,0,186,105);
    timeline.hits[0]!.hitbox.z=[-210,150];
  }
  if(id==='rog_e'&&timeline.hits.length===2){
    const [open,end]=timeline.hits;
    timeline.hits=Array.from({length:7},(_,i)=>{
      const t=9+i*5;
      const h:SkillHitEvent={...(i===6?end!:open!),activeTicks:[t,t+2],
        hitbox:{x:[-86,196],y:[-74,74],z:[0,165]},launch:i===6?end!.launch:still};
      for(const key of ['percentValue','fixedValue','basePoiseDamage'] as const)h[key]=share(open![key]+end![key],i,7);
      if(i<6){h.hitstopMult=.18;h.statusInflict=null}
      return h;
    });
    timeline.dashVelocityX=278;
  }
  if(id==='exorcist_s' && timeline.hits[0]){
    timeline.totalTicks=37;
    timeline.hits[0].activeTicks=[18,22];
    timeline.superArmorTicks=[4,22];
  }
  if(id==='rog_f'){
    timeline.hits.forEach((h,i)=>{h.activeTicks=[8+i*7,10+i*7]});
    timeline.totalTicks=54;
  }
  if(id==='exorcist_e'&&timeline.hits.length===4){
    timeline.hits.forEach((h,i)=>{h.activeTicks=[10+i*13,14+i*13]});
    timeline.totalTicks=64;
  }
  if(id==='van_w'&&form?.rekka?.stages.length===2){
    const [first,last]=form.rekka.stages;
    const turns=Array.from({length:9},(_,i)=>{
      const hit:SkillHitEvent={...first!.hit,activeTicks:[2,4],launch:still,hitstopMult:.18,statusInflict:null};
      for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const)hit[k]=share(first!.hit[k],i,9);
      cover(hit,0,264,110);
      return {...first!,dashVx:0,totalTicks:7,hit,inputWindow:[1,6] as [number,number],superArmorTicks:[1,7] as [number,number]};
    });
    form.rekka.stages=[...turns,last!];
  }
  const ch=form?.channel;
  if(ch)switch(id){
    case 'launcher_a':
      beats(ch,59,2,10);
      ch.aimHigh=true;
      ch.tapSpeedupCap=1; // X lengthens the burst instead of increasing its fire rate.
      ch.loopHit.hitbox.x=[0,505];ch.loopHit.hitbox.y=[-30,30];
      if(ch.finisherHit)ch.finisherHit.hitbox.x=[0,505];
      break;
    case 'mk_gatling_punch':
      beats(ch,15,4,8);
      ch.finisherTicks=15;
      break;
    case 'rg_fast_draw_storm':
      beats(ch,17,4);
      ch.loopHit.hitbox.x=[-12,448];
      if(ch.finisherHit)ch.finisherHit.hitbox.x=[-12,510];
      break;
    case 'rg_moving_shot':
      ch.maxLoopTicks=1800;ch.shotLimit=45;ch.cancelOnJump=true;ch.allowTurn=false;
      break;
    case 'voy_rose_turn_W':
      beats(ch,28,3);ch.sustainMode='timed';ch.cancelOnJump=true;
      cover(ch.loopHit,0,246,115);if(ch.finisherHit)cover(ch.finisherHit,0,270,121);
      break;
    case 'st_tornado_kick':
      beats(ch,3,12,3);ch.pullStrength=0;ch.moveSpeedMult=0;ch.allowTurn=false;ch.glideSpeed=204;
      cover(ch.loopHit,0,143,80);if(ch.finisherHit)cover(ch.finisherHit,0,169,84);
      break;
    case 'st_beat_drive':
      beats(ch,16,5);ch.moveSpeedMult=.56;ch.finisherTicks=15;
      cover(ch.finisherHit!,121,159,86);
      break;
    case 'van_doom_pierce':
      beats(ch,2,16);ch.sustainMode='timed';ch.pullStrength=6;
      cover(ch.loopHit,0,258,122);
      break;
    case 'witch_f':{
      // Eight rotations then one landing shockwave. Keep a fifth of the
      // previous full-spin budget for the fall, cancelled if interrupted.
      const h=ch.loopHit,n=Math.ceil(ch.maxLoopTicks/ch.loopPeriodTicks);
      const landing={...h,hitstopMult:.8,launch:{x:95,y:0,z:120},statusInflict:null,vfxType:'ground_slam'};
      for(const k of ['percentValue','fixedValue','basePoiseDamage'] as const){
        const value=n*h[k];h[k]=Math.floor(value/10);landing[k]=value-8*h[k];
      }
      ch.loopPeriodTicks=5;ch.minLoopTicks=40;ch.maxLoopTicks=40;
      ch.sustainMode='timed';ch.tapAttackFires=true;ch.finisherHit=landing;ch.finisherTicks=13;
      h.launch=still;h.hitstopMult=.16;
      cover(h,0,156,84);cover(landing,0,185,97);
      if(airborne){h.hitbox.z=[-180,140];landing.hitbox.z=[-180,140]}
      break;
    }
    case 'vag_q':beats(ch,6,9);break;
    case 'voy_rime_sail_E':beats(ch,6,9);ch.pullStrength=4;break;
    case 'voy_ink_walker_W':beats(ch,3,11);break;
    case 'voy_blue_runner_W':beats(ch,4,10);cover(ch.loopHit,0,162,76);break;
    default:
      if(id.startsWith('voy_')&&skill.slotKey==='R'&&ch.maxLoopTicks<48&&ch.sustainMode==='timed'){
        const n=Math.ceil(ch.maxLoopTicks/ch.loopPeriodTicks);
        beats(ch,n,Math.ceil(72/n));
      }
  }
  if(form?.channel && form.charge && (id==='el_arctic_burst'||id==='voy_moon_shield_E')){
    form.compositePhases=[
      {id:id+'_windup',phaseKind:'charge',startTrigger:'cast_start',replacesStaticHits:true,
        onInterrupt:'cancel',damageBudgetRatio:0,poiseBudgetRatio:0},
      {id:id+'_burst',phaseKind:'channel',startTrigger:'on_charge_release',replacesStaticHits:true,
        onInterrupt:'cancel',damageBudgetRatio:1,poiseBudgetRatio:1}
    ];
  }
  if(airborne && (air||form?.airCast||id==='nen_master_x')){
    // Project the released attack down from the real altitude. Do not grant
    // ground grabs to air variants that are restricted to a kick.
    const floor=air||id==='van_rainbow_arc'||id==='st_rising_dragon_ex'?-200:-98;
    const lower=(hit?:SkillHitEvent)=>{if(hit)hit.hitbox.z=[Math.min(floor,hit.hitbox.z[0]),hit.hitbox.z[1]]};
    timeline.hits.forEach(lower);
    form?.rekka?.stages.forEach(s=>lower(s.hit));
    lower(ch?.loopHit);lower(ch?.finisherHit);
    if(id==='kun_fuma_shuriken'&&form?.projectile){
      delete form.charge;form.projectile.spawnAtRawTick=2;
    }
  }
  applyStance(skill,form,buffs);
  return form;
}

export function volleyRound(p:ProjectileWaveSpecV36,i:number):ProjectileWaveSpecV36 {
  const count=p.salvo??1;
  return {...p,perHitPercent:share(p.perHitPercent,i,count),perHitFixed:share(p.perHitFixed,i,count),
    perHitPoise:share(p.perHitPoise,i,count),launch:i===count-1?p.launch:still};
}

// The three charge stages of Swift Demon Slash trade individual hit power
// for a longer combo. The existing charge tier multiplies the result once.
export function setChargeRhythm(ch:ChannelLoopSpec,tier:number){
  beats(ch,[11,13,15][tier]??15,6);
}

export function grantCrossSpeed(buffs:ActiveBuffInstance[]){
  const id='holy_cross_haste',current=buffs.find(b=>b.id===id);
  if(current){current.remainingTicks=900;return}
  buffs.push({id,name:'晨光十字',remainingTicks:900,strBonus:0,attackSpeedPct:8,moveSpeedPct:8,
    physCritPct:0,skillAttackPct:0,bleedingTargetBonusPct:0});
}

export function steering(input:RawInputState){
  const dx=Number(input.right)-Number(input.left),dy=Number(input.down)-Number(input.up);
  const k=dx&&dy?Math.SQRT1_2:1;
  return {x:dx*k,y:dy*k};
}

export function moveDuringStrike(skill:SkillDefinition,p:{x:number;y:number;z:number;vz:number;facing:1|-1},raw:number,
    input:RawInputState,mobile:boolean,walkXMax:number,previous:number){
  if(skill.stagedSequence){
    const direction=(Number(input.right)-Number(input.left))*p.facing;
    const progress=(t:number,start:number,end:number)=>clamp((t-start)/(end-start),0,1);
    const shift=(a:number,b:number,d:number)=>{
      if(mobile)p.x=clamp(p.x+p.facing*d*(progress(raw,a,b)-progress(previous,a,b)),WALKABLE_X_MIN,walkXMax);
    };
    const arc=(a:number,b:number,height:number)=>{
      const u=progress(raw,a,b);
      p.z=4*u*(1-u)*height;p.vz=0;
    };
    switch(skill.id){
      case 'bz_extreme_overkill':
        if(skill.bloodSlam){
          arc(4,20,78);
          shift(4,19,72);
        }
        break;
      case 'brawler_e':
        if(!skill.isAerial&&raw<=25)arc(1,25,85);
        shift(1,13,direction>0?109:0);
        break;
      case 'van_d':{
        const delta=progress(raw,7,27)-progress(previous,7,27);
        shift(7,27,direction>0?242:147);
        if(mobile)p.y=clamp(p.y+(Number(input.down)-Number(input.up))*delta*88,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
        break;
      }
      case 'sm_z':
        shift(1,16,86);
        break;
      case 'bz_outrage_break':
        shift(3,18,direction>0?92:direction<0?-55:0);
        break;
      case 'bz_blood_meteor':
        shift(3,12,direction>0?137:46);
        break;
      case 'st_rising_dragon':
        arc(6,31,79);
        break;
      case 'bsk_true_awakening':
        arc(65,110,127);
        break;
      case 'vag_t':
        shift(105,123,direction<0?-107:125);
        arc(117,153,122);
        break;
      case 'launcher_t':
        arc(5,118,137);
        break;
      case 'witch_t':
        if(mobile&&raw>12&&raw<214){
          const move=steering(input);
          p.x=clamp(p.x+move.x*2.55,WALKABLE_X_MIN,walkXMax);
          p.y=clamp(p.y+move.y*1.83,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
        }
        break;
    }
  }
  if(skill.timeline.hits[0]?.vfxType==='revolver_barrage'){
    const path=(t:number)=>clamp(t/9,0,1)*clamp((134-t)/14,0,1)*Math.sin(Math.PI*t/18);
    if(mobile){
      const d=path(raw)-path(previous);
      p.x=clamp(p.x+d*p.facing*120,WALKABLE_X_MIN,walkXMax);
      p.y=clamp(p.y+d*29,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
    }
    return;
  }
  if(skill.timeline.hits[0]?.vfxType==='scud_stomp'){
    const t=clamp((raw-170)/76,0,1);
    p.z=4*t*(1-t)*129;p.vz=0;
    if(mobile && raw>=15 && raw<=232){
      const move=steering(input);
      p.x=clamp(p.x+move.x*1.75,WALKABLE_X_MIN,walkXMax);
      p.y=clamp(p.y+move.y*1.35,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
    }
    return;
  }
  if(!skill.timeline.hits[0]?.sweep)return;
  if(skill.id==='rog_excel_strike'){
    const landing=skill.timeline.hits.at(-1)!.activeTicks[0],t=clamp(raw/landing,0,1);
    p.z=landing===8?Math.max(0,p.z-23):4*t*(1-t)*103;
    p.vz=0;
    if(mobile&&raw<landing){
      const m=steering(input);
      p.x=clamp(p.x+(m.x||p.facing*.42)*9.5,WALKABLE_X_MIN,walkXMax);
      p.y=clamp(p.y+m.y*5.5,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
    }
    return;
  }
  if(skill.id==='exorcist_s'){
    const t=Math.min(1,raw/18);
    p.z=4*t*(1-t)*72;
    p.vz=t>=1?0:(1-2*t)*960;
  }
  if(!mobile)return;
  const speed=skill.id==='exorcist_s'&&raw<18?3.9:skill.id==='rog_f'&&raw>=7&&raw<46?2.65:0;
  if(!speed)return;
  const move=steering(input);
  p.x=clamp(p.x+move.x*speed,WALKABLE_X_MIN,walkXMax);
  p.y=clamp(p.y+move.y*speed*.66,WALKABLE_Y_MIN,WALKABLE_Y_MAX);
}
