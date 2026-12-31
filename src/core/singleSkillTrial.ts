import { displayText, skillName, caption } from './displayNames';
// Single-skill equipment comparisons use the campaign parser and real action
// clocks. Never write a cooldown, arm a mark or create a hit to finish a trial.
import type { DungeonRunEngine } from './dungeonRun';
import { createEmptyRawInput } from './input';
import { decodeInputMask, encodeInputMask } from './arenaLadder';
import type { CombatEvent, CommandToken, RawInputState, SkillDefinition } from './types';
import { castOptions } from './skillRhythm';
import { BLOOD_AWAKENING } from './bloodSword';
import { emptySlotPower, emptySlotYellow } from './wishWeapons';

export type SingleTrialMode = 'complete' | 'tap';
export interface TrialBinding {
  slot: string;
  command?: readonly CommandToken[];
  jumpFirst?: boolean;
}
export interface TrialSide {
  run: DungeonRunEngine;
  skill: SkillDefinition;
}
type Pair<T> = [T,T];
type Trigger = TrialBinding & {page?: 0 | 1};
const X = 'X';
const FLOOR = 4 * 60;
const LIMIT = 60 * 60; // includes TP 5 summons (40 s × 1.25) plus startup and recovery
const setupIds: Readonly<Record<string,readonly string[]>> = {
  mechanic_d: ['mechanic_s'],
  spitfire_q: ['spitfire_g'],
  summoner_spirit_sacrifice: ['summoner_s'],
  crusader_holy_shatter: ['crusader_h'],
  battle_mage_chaser_launch: ['battle_mage_g','battle_mage_a'],
  battle_mage_chaser_fusion: ['battle_mage_g','battle_mage_a'],
};

// Single command tokens use the same rising and falling edges as real input.
// Jump before the command, never between its directions and final button.
function keyInput(key:string, facing=1) {
  const f=createEmptyRawInput();
  switch(key){
    case X: f.attack=true;break;
    case 'Z': f.skillZ=true;break;
    case 'Space': f.space=true;break;
    case 'C': f.jump=true;break;
    case 'Up': f.up=true;break;
    case 'Down': f.down=true;break;
    case 'Forward': case 'Back':
      if((key==='Forward')===(facing===1))f.right=true;else f.left=true;
      break;
    default: f.quickSlots[key]=true;
  }
  return f;
}

export function trialTrigger(binding:TrialBinding,facing=1):RawInputState[]{
  const keys=binding.command?.length?binding.command:[binding.slot];
  const frames:RawInputState[]=[];
  if(binding.jumpFirst){
    frames.push(keyInput('C'));
    for(let i=1;i<7;i++)frames.push(createEmptyRawInput());
  }
  for(const token of keys){
    frames.push(keyInput(token,facing),createEmptyRawInput());
  }
  frames.pop();
  return frames;
}

function findSetup(run:DungeonRunEngine,id:string):Trigger|undefined {
  const bar=run.getActiveHotbarSlotsV36().resolvedLayout;
  const skill=bar.skillById.get(id);
  if(!skill)return;
  for(const page of [run.activeHotbarPage,(1-run.activeHotbarPage) as 0|1]){
    const slot=Object.entries(page===0?bar.pageA:bar.pageB).find(([,value])=>value===id)?.[0];
    if(slot)return {slot,page};
  }
  if(skill.command.length>1)return {slot:skill.slotKey,command:skill.command};
}

function tick(run:DungeonRunEngine,frame:RawInputState) {
  return run.step(decodeInputMask(encodeInputMask(frame,run.weaponRules),run.weaponRules));
}

function prepare(sides:Pair<TrialSide>,enabled:boolean) {
  const run=sides[0].run,page=run.activeHotbarPage,steps:string[]=[];
  const both=(input:RawInputState)=>sides.map(s=>tick(s.run,input));
  const select=(target:number)=>{
    if(target!==run.activeHotbarPage){
      both({...createEmptyRawInput(),hotbarPageToggle:true});
      both(createEmptyRawInput());
    }
  };
  let missing:string|undefined;
  if(enabled)for(const id of setupIds[sides[0].skill.id]??[]){
    const binding=findSetup(run,id);
    const name=displayText('skill/'+id+'/name',run.getAllClassSkills().find(s=>s.id===id)?.name??id);
    if(!binding){missing=name;break}
    if(binding.page!==undefined)select(binding.page);
    const fired=[false,false];
    for(const frame of trialTrigger(binding,run.player.facing)){
      both(frame).forEach((events,i)=>{
        if(events.some(e=>e.type==='skill_cast'&&e.skillId===id))fired[i]=true;
      });
    }
    if(!fired.every(Boolean)){missing=name;break}
    steps.push(name);
    both(createEmptyRawInput());
    for(let i=0;i<240 && sides.some(s=>s.run.player.activeSkill||s.run.player.hitstopTicks);i++)
      both(createEmptyRawInput());
  }
  select(page);
  return {steps,missing};
}

export function trialSupport(skill:SkillDefinition){
  return !!skill.buffEffect||['nen_master_s','wm_flowing_stance','alt_bait','steal_slayer_bremen',
    BLOOD_AWAKENING,'rg_moving_shot'].includes(skill.id);
}

function watch({run,skill}:TrialSide){
  const plan=run.previewCompiledCastPlan(skill);
  const form=plan.formSpec;
  const opts=castOptions(plan.skill,run.getEquippedWeaponSubType(),run.profile.jobId,run.weaponRules);
  const returnCut=skill.id==='wm_draw_sword'&&plan.skill.timeline.hits.some(h=>h.vfxType==='draw_sword_flash');
  const hold=!!form?.charge||form?.channel?.sustainMode==='hold'||!!plan.skill.roarPulses||
    (!form?.channel&&!form?.rekka&&opts.charge);
  const follow=returnCut||!!plan.skill.pullOnRepeat;
  const startDamage=run.totalDamageDealt,startingCubes=run.profile.materials.colorlessCubes;
  const started=run.tick;
  const id=skill.id;
  const drawn=run.getBalmungEmptySummary();
  const perSlot=emptySlotPower(run.profile.equipped.weapon?.templateId);
  const slotYellow=perSlot?emptySlotYellow(perSlot,drawn.effectiveEmptyCount):undefined;
  const subType=run.getEquippedWeaponSubType();
  const patches=plan.appliedPatchIds;
  const branch=()=>skill.id==='wm_draw_sword'
    ? returnCut?(returnHit?'追加回斩':'仅首斩'):subType==='zanbato'?(gauges.tier>0?'巨剑蓄力':'巨剑未蓄力'):subType==='short_sword'?'短剑剑气':
       subType==='bludgeon'?'钝器横扫':undefined
    : form?.field?.dedupeKey==='cp01_wm_sword_phantom'?caption("剑气离身"):undefined;
  const gauges={tier:-1,stages:0,volleys:0,releases:0,procs:0};
  let firstCastId:string|undefined,unexpected:string|undefined;
  let firstHit=0,firstTick=0,lastTick=0,cooldown=0,hits=0,extra=0,casts=0;
  let swordTier=0,waitedForCharge=false,returnHit=false;
  let supportZone:string|undefined;
  function observe(events:readonly CombatEvent[]){
    const active=run.player.activeSkill;
    if(!supportZone&&run.professionActions.state.fieldZones.length){
      supportZone=run.professionActions.state.fieldZones.find(zone=>
        zone.sourceSkillId===id&&!zone.damagePerPulse)?.kind;
    }
    if(active?.id===id&&active.bloodSword)swordTier=active.bloodSword;
    if(active?.id===id&&(run.control.charge>0||run.skillPrimitives.getActiveChargeRatio()>0))waitedForCharge=true;
    const cv=run.getActiveCastVisualSnapshot();
    if(cv?.active&&cv.skillId===id){
      if(form?.charge)gauges.tier=Math.max(gauges.tier,cv.chargeTier);
      if(cv.rekkaTotalStages)gauges.stages=Math.max(gauges.stages,cv.rekkaStageIndex+1);
    }
    if(id==='rg_double_gunhawk'){
      const st=run.professionActions.state;
      if(st.rgGunhawk)gauges.volleys=Math.max(gauges.volleys,st.rgGunhawk.phase);
      if(st.rgFlight)gauges.volleys=Math.max(gauges.volleys,st.rgFlight.phase);
    }
    for(const e of events){
      const owned=e.skillId===id||id==='wm_flowing_stance'&&e.skillId==='wm_flowing_thrust';
      if(e.type==='skill_cast'){
        firstCastId??=e.skillId;
        if(!owned)unexpected??=e.skillId;
        if(e.skillId===id)casts++;
      }
      if(e.type==='equipment_proc')gauges.procs++;
      if(!owned)continue;
      if(e.type==='secondary_trigger_fired')gauges.releases++;
      if((e.type==='hit'||e.type==='counter')&&(e.value??0)>0){
        if(!hits){firstHit=e.value??0;firstTick=run.tick-started}
        if(returnCut && (e.hitIndex===1||e.vfxType==='draw_sword_flash'))returnHit=true;
        lastTick=run.tick-started;
        hits++;
        if(e.secondary)extra++;
      }
    }
    cooldown=Math.max(cooldown,run.player.cooldowns[id]??0);
  }
  function active(){
    return run.player.activeSkill?.id===id;
  }
  function pending(){
    return run.skillPrimitives.getPendingSecondaryTriggersV36().find(t=>t.sourceSkillId===id);
  }
  function incomplete() {
    if(active() || run.player.hitstopTicks>0)return true;
    if(run.getActiveProjectilesSnapshot().some(p=>p.skillId===id))return true;
    if(run.getActiveFieldsSnapshot().some(f=>f.skillId===id))return true;
    if(form?.secondaryTrigger?.autoTriggerOnExpire && pending())return true;
    return run.professionActions.state.pendingStrikes.some(h=>h.sourceSkillId===id);
  }
  function finish(ticks:number,complete:boolean,missing?:string){
    const cast=!missing&&firstCastId===id&&!unexpected&&casts===1;
    const damage=cast?run.totalDamageDealt-startDamage:0;
    const support=!!supportZone||trialSupport(skill);
    const result=missing?'prerequisite':!cast?'unavailable':complete&&incomplete()?'limited':
      !hits&&support?'utility':
      !hits&&!damage?'miss':'hit';
    const utility=supportZone==='sb_bremen'?'已布置减防、减抗绿阵':
      id===BLOOD_AWAKENING?'已背剑，需再次施放下劈':
      id==='rg_moving_shot'?'已进入射击姿态，需按普攻开火':
      id==='wm_flowing_stance'?caption("已进入流锋，需接续攻击"):
      id==='nen_master_s'?'已展开防护罩':'已施放，无直接命中';
    const cubes=startingCubes-run.profile.materials.colorlessCubes;
    return {name:skillName(skill),firstCastId,hits,damage,cooldown,cast,hp:run.player.maxHp,
      bonuses:run.specialBonuses,casts,firstHit,firstTick,misses:result==='miss'?1:0,combo:run.maxCombo,
      dps:ticks?Math.round(damage*60/ticks):0,remaining:run.player.cooldowns[id]??0,balmungEmptySummary:drawn,
      detail:{result,unexpected,extra,lastTick,...gauges,swordTier,missing,branch:cast?branch():undefined,patches,cubes,waitedForCharge,
        supportZone,slotYellow,utility:result==='utility'?utility:undefined}};
  }
  return {run,id,form,hold,follow,active,pending,incomplete,finish,observe};
}

type View=ReturnType<typeof watch>;

// Pick one input for BOTH players. Different speeds or transformed data must
// affect the result, not silently grant the faster side a second paid cast.
function operation(pair:Pair<View>,binding:TrialBinding){
  const [lead]=pair, id=lead.id;
  const held=binding.command?.at(-1)??binding.slot;
  const again=()=>trialTrigger({slot:binding.slot,command:binding.command},lead.run.player.facing);
  const delay=(binding.command?.length??1)*2-2;
  const release=lead.form?.secondaryTrigger;
  const multi=pair.some(a=>a.form?.rekka?.allowEarlyStop);
  // Use only continuations the cast actually accepts. Space is an explicit
  // triple-slash alias. Manual raging dragon requires an attack edge instead.
  const dashChain=id==='wm_triple_slash'||id==='nv_triple_slash'||id==='wm_raging_dragon';
  const dashKey=!binding.command?.length?binding.slot:lead.form?.rekka?.aliases?.includes('Space')?'Space':X;
  const attackTurn=dashChain&&dashKey===X;
  const turnLeft=(index:number)=>index%2===(id==='wm_raging_dragon'?0:1);
  const keep=pair.some(a=>a.hold);
  const follow=pair.some(a=>a.follow);
  const firing=lead.form?.channel?.shotLimit;
  const actions:string[]=[];
  if(binding.jumpFirst)actions.push('起跳');
  if(id===BLOOD_AWAKENING)actions.push('背剑后直接下劈（1 阶）');
  else if(firing)actions.push('按住普攻射击');
  else if(id==='rg_double_gunhawk')actions.push('回程接枪');
  else if(id==='wm_flowing_stance')actions.push(caption("流锋接刺"));
  else {
    if(keep)actions.push(lead.form?.channel?.sustainMode==='hold'?'按住引导':
      pair.some(a=>a.form?.charge?.autoReleaseOnMax)?'按住蓄力':'蓄力后释放');
    if(follow)actions.push(id==='wm_draw_sword'?'再按回斩':'普攻追加');
    if(multi)actions.push(dashChain?(dashKey==='Space'?'空格接续折返':'逐段折返'):'逐段接续');
  }
  const queued:RawInputState[]=[];
  const issued=[-1,-1];
  let previous=-10,holding=keep,finishedFollow=false;
  function reissue(when:number){
    previous=when+delay;
    queued.push(...again());
    return queued.shift()!;
  }
  function next(age:number):RawInputState{
    const idle=createEmptyRawInput();
    if(queued.length)return queued.shift()!;
    const active=pair.filter(a=>a.active());
    if(firing){
      if(active.length===2&&active.every(a=>a.run.getActiveCastVisualSnapshot().channelState?.phase==='loop'))
        return keyInput(X);
      return idle;
    }
    if(id==='wm_flowing_stance'&&age===18)return keyInput(X);
    if(id==='rg_double_gunhawk'){
      const flying=pair.map(a=>a.run.professionActions.state.rgGunhawk);
      if(flying.every((h,i)=>h&&!(h.phase===1&&h.autoCatchFirst)&&
        pair[i].run.tick+1+delay>=h.returnTick&&pair[i].run.tick+1+delay<=h.catchEndTick)&&age>previous+2)
        return reissue(age);
      return idle;
    }
    if(active.length&&follow&&!finishedFollow){
      // A light blade takes the second edge while a heavy blade still has
      // time to enter its charge hold on the same button.
      if(age<5)return idle;
      if(active.length===2){
        finishedFollow=true;
        return keyInput(id==='wm_draw_sword'?held:X);
      }
    }
    if(holding){
      holding=active.length>0&&active.some(a=>{
        if(!a.hold)return false;
        const cv=a.run.getActiveCastVisualSnapshot();
        if(a.form?.channel?.sustainMode==='hold'){
          // Holding to the natural finisher avoids truncating the beam
          // or charging the lunge again while the dragon is dissipating.
          return cv.channelState?.phase!=='finisher';
        }
        if(a.form?.charge){
          const ch=a.form.charge;
          return cv.chargeRatio<1&&age<=ch.maxTicks+ch.holdAtRawTick+18&&
            (cv.chargeRatio>0||a.run.player.skillTick<=ch.holdAtRawTick+1);
        }
        return age<100&&!a.run.control.isReleased;
      });
      if(holding)return keyInput(held);
      previous=age;
      return idle;
    }
    const canPress=age>previous+1;
    if(!canPress&&!attackTurn)return idle;
    if(multi&&active.length){
      const clocks=pair.map(a=>a.run.getActiveCastVisualSnapshot());
      const waiting=clocks.map((v,i)=>pair[i].active()&&v.rekkaStageIndex+1<v.rekkaTotalStages&&v.rekkaStageIndex>issued[i]);
      const tail=clocks.some((v,i)=>!pair[i].active()||v.rekkaStageIndex+1>=v.rekkaTotalStages);
      const same=!dashChain&&(tail||lead.form?.rekka?.continueTrigger==='same_slot');
      const leadIn=same?delay:0;
      const ready=clocks.map((v,i)=>waiting[i]&&v.rekkaWindowTicks>leadIn);
      // A bound skill (or its Space alias) is safe in either window, even
      // when the other side's shorter chain has ended. X could start a new
      // attack, so use a common window or the last possible overlap.
      const independent=dashChain&&!attackTurn;
      if(canPress&&ready.some(Boolean)&&(independent||waiting.every((need,i)=>!need||ready[i])||
          clocks.some((v,i)=>ready[i]&&v.rekkaWindowTicks===leadIn+1))){
        clocks.forEach((v,i)=>{if(ready[i])issued[i]=v.rekkaStageIndex});
        previous=age;
        const input=same?reissue(age):keyInput(dashChain?dashKey:X);
        if(dashChain){
          const stage=clocks[ready.findIndex(Boolean)].rekkaStageIndex;
          const left=turnLeft(stage);
          // Forward + X can match a different command. Never combine them.
          if(!attackTurn||pair.every(a=>a.run.player.facing===(left?1:-1))){
            input.left=left;
            input.right=!left;
          }
        }
        return input;
      }
      if(attackTurn){
        // A critical hit may extend hitstop by a frame or two. Continue
        // steering the slower side even after the faster one starts its
        // final stage. For staggered windows the earlier stage turns first.
        const end=clocks.filter((v,i)=>issued[i]===v.rekkaStageIndex&&v.rekkaWindowTicks>0)
          .sort((a,b)=>a.rekkaStageIndex-b.rekkaStageIndex)[0];
        if(end){
          const left=turnLeft(end.rekkaStageIndex);
          if(pair.some((a,i)=>clocks[i].rekkaStageIndex===end.rekkaStageIndex&&a.run.player.facing===(left?1:-1))){
            idle.left=left;
            idle.right=!left;
          }
        }
      }
    }
    if(!release||lead.form?.channel?.sustainMode==='hold'||
       release.effect==='toggle_entity_state'||release.effect==='teleport_to_entity')return idle;
    // A natural short fuse keeps its multihit budget. An early recast of a
    // returning shuriken, for example, would cut off the outward spin.
    if(release.autoTriggerOnExpire&&release.windowTicks[1]<=FLOOR)return idle;
    const need=pair.every(a=>{
      const armed=a.pending();
      if(!armed||a.run.player.hitstopTicks)return false;
      const when=a.run.tick+1+delay;
      const ready=release.windowTicks[0]+(id==='mk_divine_counter'?0:5);
      return when>=armed.armedTick+ready&&when<armed.expiresTick;
    });
    if(!need)return idle;
    if(id!==BLOOD_AWAKENING&&!actions.includes('再按收招'))actions.push('再按收招');
    return reissue(age);
  }
  return {actions,next};
}

/** A 4-second sample is a minimum for the complete mode and a hard
 * boundary for the explicit tap mode. Both use one shared time window. */
export function measureSingleSkill(sides:Pair<TrialSide>,binding:TrialBinding,mode:SingleTrialMode,
   gap:number,movable:boolean) {
  const complete=mode==='complete';
  const {steps,missing}=prepare(sides,complete);
  const pair:Pair<View>=[watch(sides[0]),watch(sides[1])];
  const script=operation(pair,binding);
  const initial=trialTrigger(binding,pair[0].run.player.facing);
  let ticks=0;
  function apply(frame:RawInputState){
    for(const view of pair)view.observe(tick(view.run,frame));
    ticks++;
  }
  if(!missing)for(const frame of initial)apply(frame);
  for(let age=1;!missing&&ticks<LIMIT;age++){
    if(ticks>=FLOOR&&(!complete||!pair.some(s=>s.incomplete())))break;
    apply(complete?script.next(age):createEmptyRawInput());
  }
  const actions=missing?['前置未完成']:complete?script.actions:['点按一次'];
  if(!actions.length)actions.push('施放一次');
  return {
    current:pair[0].finish(ticks,complete,missing),candidate:pair[1].finish(ticks,complete,missing),
    seconds:4 as const,frameCount:ticks,
    single:{mode,steps,actions,gap,movable,preparationTicks:sides[0].run.tick-ticks},
  };
}
