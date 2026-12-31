import { skillName } from "./displayNames";
import { measureSingleSkill, trialTrigger, trialSupport, type SingleTrialMode, type TrialSide } from './singleSkillTrial';
import {gearBonuses} from './gearBonuses';
import {applyPlan} from './equipmentPlans';
import {deviceOnly} from './fieldDevices';
import {decodeInputMask,encodeInputMask} from './arenaLadder';
import { DungeonRunEngine } from './dungeonRun';
import { createEmptyRawInput, FIXED_SHORTCUT_SCAN_ORDER } from './input';
import { townSkillLoadout } from './townSkillLoadout';
import { resolveEffectiveAirCastSpec } from './skillPrimitives';
import { CURRENT_WEAPON_RULES, type CommandToken } from './types';
import { gearSlot } from './expeditionGear';
import { enchantStats, workshopLevel } from './workshop';
import { weaponAttack } from './weaponAttack';
import { ARMOR_FIVE_SLOTS, JOB_LABELS_CN, equipGearToExtendedSlot, equipReason,
  type EffectiveEmptyShortcutResult, type ExtendedGearSlot, type HotbarLayoutV36, type OwnedGearInstance, type PlayerCampaignProfile } from './progression';
import type { HotbarSlotKey } from './skillRoster';
import type { M1CampaignData } from './m1Data';
import type { SimulationConfigData } from './simulation';

export type TrialRecording = ReturnType<DungeonRunEngine['recentTrial']>;
type TrialInputs = readonly number[] | TrialRecording;
export interface GearTrialV36Options {
  /** Manual-only selections use real commands without filling a slot. */
  readonly manualSkillId?: string;
  readonly singleMode?: SingleTrialMode;
  readonly movableTarget?: boolean;
  readonly command?: readonly CommandToken[];
  readonly jumpFirst?: boolean;
  readonly hotbarLayout?: HotbarLayoutV36 | null;
  readonly initialHotbarPage?: 0 | 1;
  readonly effectiveLockedManualSkills?: readonly string[];
}

const baseStats = [['physAtk','物攻'],['magAtk','魔攻'],['indepAtk','独立'],['str','力量'],
  ['critPct','暴击'],['hpBonus','生命'],['counterBonusPct','破招']] as const;

export function wornAt(p:PlayerCampaignProfile,slot:ExtendedGearSlot) {
  if (p.extendedEquipped) return p.extendedEquipped[slot] ?? null;
  // Reading a legacy profile must not hydrate it or move an accessory to a different slot.
  const item = slot==='weapon' ? p.equipped.weapon : slot==='top' ? p.equipped.armor : p.equipped.accessory;
  return item && gearSlot(item)===slot ? item : null;
}

export function nativeArmorCount(p:PlayerCampaignProfile, candidate?:OwnedGearInstance) {
  const target=candidate && gearSlot(candidate);
  const material=JOB_LABELS_CN[p.jobId].armorMastery;
  return ARMOR_FIVE_SLOTS.filter(s=>(s===target ? candidate : wornAt(p,s))?.armorMaterial===material).length;
}

// No engine ticks or profile writes on pointer movement. Equipment rolls are in percentage points.
export function gearComparison(p:PlayerCampaignProfile, item:OwnedGearInstance, world:M1CampaignData) {
  const slot=gearSlot(item);
  const current=wornAt(p,slot);
  const equipped=slot==='weapon' ? weaponAttack(p,world,current) : null;
  const candidate=slot==='weapon' ? weaponAttack(p,world,item) : null;
  const cardStats = (g:OwnedGearInstance|null)=>enchantStats(g?.enchantCardId ? world.cardById[g.enchantCardId] : null,
    workshopLevel(p.workshopLevels,'enchanter'));
  const beforeCard=cardStats(current), afterCard=cardStats(item);
  const old=gearBonuses(current?[current]:[]),next=gearBonuses([item]);
  const rows: {label:string;before:number;after:number;delta:number;percent:boolean;panel:boolean;baseDelta:number|null}[]=baseStats.map(([key,label])=>{
    const attack=key==='physAtk' || key==='magAtk' || key==='indepAtk';
    const bonus = (card:typeof beforeCard) => key==='str' ? card.str : key==='physAtk' ? card.phys :
      key==='magAtk' ? card.mag : key==='indepAtk' ? card.independent : 0;
    const gained=(b:typeof old)=>attack ? b.attack : key==='hpBonus'?b.hp:key==='critPct'?b.crit:key==='str'?b.str:0;
    const before=attack && equipped ? equipped[key] : (current?.[key]??0)+bonus(beforeCard)+gained(old);
    const after=attack && candidate ? candidate[key] : (item[key]??0)+bonus(afterCard)+gained(next);
    return {label,before,after,delta:Number((after-before).toFixed(6)),percent:key.endsWith('Pct'),
      panel:attack && !!candidate, baseDelta:attack && candidate && current ? item[key]-current[key] : null};
  });
  const extra = [['int','智力'],['fire','火强'],['ice','冰强'],['light','光强'],['dark','暗强']] as const;
  for(const [key,label] of extra){
    // Equipment STR feeds both stats. Only card bonuses are stat-specific.
    const before=beforeCard[key]+(key==='int'?(current?.str??0)+old.str:old.element);
    const after=afterCard[key]+(key==='int'?item.str+next.str:next.element);
    if(before || after)rows.push({label,before,after,delta:after-before,percent:false,panel:false,baseDelta:null});
  }
  for(const [key,label] of [['physical','物理减伤'],['magical','魔法减伤']] as const){
    if(old[key] || next[key])rows.push({label,before:old[key]/10,after:next[key]/10,delta:(next[key]-old[key])/10,
      percent:true,panel:false,baseDelta:null});
  }
  return {slot,current,rows,equipped,candidate};
}

export function statChanges(p:PlayerCampaignProfile,item:OwnedGearInstance,world:M1CampaignData) {
  return gearComparison(p,item,world).rows.filter(r=>r.delta!==0);
}

// 4 selects a one-skill comparison. Current V36 runs finish the selected
// move unless explicitly set to tap. Older rules always use the original 240 ticks.
export type TrialSpan = 4|15|30;

/** A/B keys can have the same slotKey but refer to completely different skills. */
export function equipmentTrialMoves(profile:PlayerCampaignProfile,core:SimulationConfigData,world:M1CampaignData){
  const {layout,byId,chains,available}=townSkillLoadout(profile,core,world);
  const moves:{key:string;slot:string;name:string;skillId:string;options:GearTrialV36Options}[]=[];
  for(const s of available)if(s.slotKey==='X'||s.slotKey==='Z')
    moves.push({key:s.slotKey,slot:s.slotKey,skillId:s.id,name:skillName(s),options:{}});
  for(const initialHotbarPage of [0,1] as const){
    const slots=initialHotbarPage===0?layout.pageA:layout.pageB;
    for(const slot of FIXED_SHORTCUT_SCAN_ORDER){
      const chain=chains.find(d=>d.boundPage===initialHotbarPage&&d.boundSlotKey===slot);
      const id=chain?.stageSkillIds[0]??slots[slot];
      const s=id?byId.get(id):undefined;
      if(!s)continue;
      moves.push({key:initialHotbarPage===0?slot:'B:'+slot,slot,skillId:s.id,
        name:'['+(initialHotbarPage===0?'A':'B')+'·'+slot+'] '+skillName(s)+(chain?' · 排链首招':''),
        options:{initialHotbarPage}});
    }
  }
  for(const s of available){
    if(s.command.length<2||moves.some(m=>m.skillId===s.id))continue;
    moves.push({key:'manual:'+s.id,slot:s.slotKey,name:'[手搓] '+skillName(s),skillId:s.id,
      options:{manualSkillId:s.id,command:s.command}});
  }
  for(const move of moves){
    const ability=byId.get(move.skillId);
    if(ability && resolveEffectiveAirCastSpec(ability)?.mode==='air_only'){
      move.options={...move.options,jumpFirst:true};
      move.name+=' · 空中';
    }
  }
  return moves;
}

export function trialInputs(
  slot:string,
  seconds:TrialSpan,
  recorded?:readonly number[],
  weaponRules?:import('./types').WeaponRules,
  command?:readonly CommandToken[],
  jumpFirst=false,
) {
  const duration=seconds*60;
  if(seconds!==4 && recorded?.length) {
    const tail=recorded.slice(-duration);
    return [...tail,...Array<number>(duration-tail.length).fill(0)];
  }
  const buttons=[slot,'X','Z','A','S','X'];
  const first=trialTrigger({slot,command,jumpFirst}).map(f=>encodeInputMask(f,weaponRules));
  return Array.from({length:duration},(_,tick)=>{
    const position=tick%(buttons.length*60);
    if(position<first.length)return first[position]!;
    if(tick && (seconds===4 || tick%60))return 0;
    const button=buttons[(tick/60)%buttons.length];
    const input=createEmptyRawInput();
    if(button==='X')input.attack=true;
    else if(button==='Z')input.skillZ=true;
    else input.quickSlots[button]=true;
    return encodeInputMask(input, weaponRules);
  });
}

// Both sides replay the exact same masks, even when the new item changes cast speed.
export function measureEquipment(coreData:SimulationConfigData, m1Data:M1CampaignData,
    p:PlayerCampaignProfile,item:OwnedGearInstance,slot:string,seconds:TrialSpan=4,recorded?:TrialInputs,
    weaponRules?:import('./types').WeaponRules,clubFourStatBonus?:number,v36Options?:GearTrialV36Options) {
  if (equipReason(p,item)) return null;
  return compareTrial(coreData,m1Data,p,slot,seconds,recorded,copy=>{
    // A trial may evaluate the offhand as a main weapon without changing its live registration.
    if (copy.secondaryWeaponUid===item.uid) copy.secondaryWeaponUid=null;
    return equipGearToExtendedSlot(copy,item.uid).success;
  },weaponRules,clubFourStatBonus,v36Options);
}

export function measurePlan(coreData:SimulationConfigData,m1Data:M1CampaignData,p:PlayerCampaignProfile,
    index:number,seconds:15|30,recorded?:TrialInputs,weaponRules?:import('./types').WeaponRules,
    clubFourStatBonus?:number,v36Options?:GearTrialV36Options) {
  return compareTrial(coreData,m1Data,p,'X',seconds,recorded,copy=>applyPlan(copy,index).ok,weaponRules,clubFourStatBonus,v36Options);
}

function compareTrial(coreData:SimulationConfigData,m1Data:M1CampaignData,p:PlayerCampaignProfile,
    slot:string,seconds:TrialSpan,recorded:TrialInputs|undefined,change:(copy:PlayerCampaignProfile)=>boolean,
    weaponRules?:import('./types').WeaponRules,clubFourStatBonus?:number,v36Options?:GearTrialV36Options){
  const tape=seconds!==4 && recorded && 'frames' in recorded ? recorded : undefined;
  const masks=seconds===4?undefined:recorded && 'frames' in recorded ? tape?.frames : recorded;
  const rules=weaponRules??tape?.weaponRules??CURRENT_WEAPON_RULES;
  const start=tape?.pageState[Math.max(0,tape.frames.length-seconds*60)]??0;
  const opts=tape??v36Options;
  const scripted=!masks?.length&&rules>=36;
  const single=scripted&&seconds===4;
  const movable=single&&!!v36Options?.movableTarget;
  const setup=(replace:boolean)=>{
    const profile:PlayerCampaignProfile=JSON.parse(JSON.stringify({...p,activeRun:null,arenaReplays:[]}));
    if (replace && !change(profile)) return null;
    const isV36 = rules >= 36;
    const r=new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon:m1Data.dungeonById.lorien_1,
      difficulty:'normal',
      seed:80523,
      weaponRules:rules,
      clubFourStatBonus,
      ...(isV36 && opts
        ? {
            hotbarLayoutOverride: opts.hotbarLayout ?? null,
            initialHotbarPage: tape ? (start&1?1:0) : v36Options?.initialHotbarPage ?? 0,
            initialHotbarToggleHeld: Boolean(start&2),
            effectiveLockedManualSkills: opts.effectiveLockedManualSkills,
          }
        : {}),
    });
    const activeHotbarSlotSkill =
      r.weaponRules >= 36 ? r.getActiveHotbarSlotsV36().slotSkills[slot as HotbarSlotKey] : undefined;
    const manualId=!tape&&isV36?v36Options?.manualSkillId:undefined;
    const skill=manualId ? r.getActiveHotbarSlotsV36().resolvedLayout.skillById.get(manualId)
      : activeHotbarSlotSkill ?? r.getAvailableSkills().find(s=>s.slotKey===slot);
    if (!skill) return null;
    const enemy=r.enemies[0];
    r.enemies.splice(1);
    const facing=tape&&isV36&&(start&4)?-1:1;
    // A single-skill trial faces the rear shot away from the dummy and
    // centers an aimed bomb on it. Never retarget recorded player input.
    const gap=single&&skill.id==='launcher_q'?240:68;
    Object.assign(enemy,{x:600+gap*facing,y:390,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
    enemy.def={...enemy.def,anchored:!movable,moveSpeedX:0,moveSpeedY:0};
    const initialFacing=scripted&&skill.id==='rg_western_fire'?-1:facing;
    Object.assign(r.player,{x:600,y:390,facing:initialFacing,mp:100000,maxMp:100000});
    profile.materials.colorlessCubes=999;
    // Under rules <= 35, 4s quick-trial clears emptiedQuickSlots so the probed hotkey is pressable.
    // Under rules >= 36 (ADR-6), emptiedQuickSlots pre-filter is abolished and Balmung uses resolveEffectiveEmptyShortcuts().
    if(seconds===4 && r.weaponRules < 36)profile.emptiedQuickSlots=[];
    return {run:r,skill,gap};
  };
  const left=setup(false),right=setup(true);
  if(!left||!right)return null;
  const binding={slot,command:tape?undefined:v36Options?.command,jumpFirst:!tape&&v36Options?.jumpFirst};
  if(single)return measureSingleSkill([left,right],binding,v36Options?.singleMode??'complete',left.gap,movable);
  const frames=trialInputs(slot,seconds,masks,rules,binding.command,binding.jumpFirst);
  const sample=({run:r,skill}:TrialSide)=>{
    const initialFacing=r.player.facing;
    const balmungEmptySummary: EffectiveEmptyShortcutResult = r.getBalmungEmptySummary();
    let cooldown=0,hits=0,casts=0,firstHit=0,misses=0,pending=false,firstTick=0;
    let firstCastId:string|undefined;
    const skills=r.getAvailableSkills();
    // Ownership survives recovery. EZ-10, for example, hits after the
    // next X has already landed. A different attack cannot clear its miss.
    const awaiting=new Map<string,number>();
    for(const [frameIndex,mask] of frames.entries()) {
      // Reset only between scripted prompts. Real recordings retain the player's movement and facing.
      if(seconds!==4 && !masks?.length && mask && r.player.state==='idle'){
        Object.assign(r.player,{x:600,y:390,facing:frameIndex===0?initialFacing:1});
      }
      for(const e of r.step(decodeInputMask(mask, r.weaponRules))) {
        if(e.type==='skill_cast'){
          if(pending)misses++;
          casts++;
          firstCastId??=e.skillId;
          const action=skills.find(s=>s.id===e.skillId);
          if(rules>=36){
            if(action?.timeline.hits.length&&!trialSupport(action)&&!deviceOnly(action.id)){
              if(awaiting.has(action.id))misses++;
              awaiting.set(action.id,r.tick);
            }
          }else pending=!!action?.timeline.hits.length && !action.buffEffect && !deviceOnly(action.id);
        }
        const landed=rules>=36 ? (e.type==='hit'||e.type==='counter')&&(e.value??0)>0&&!!e.skillId :
          e.contact&&!e.secondary;
        if(landed) {
          if(e.skillId&&(e.castTick??r.tick)>=(awaiting.get(e.skillId)??0))awaiting.delete(e.skillId);
          if(!hits) {firstHit=e.value??0;firstTick=r.tick;}
          hits++;pending=false;
        }
      }
      if(pending && !r.player.activeSkill){misses++;pending=false;}
      cooldown=Math.max(cooldown,r.player.cooldowns[skill.id]??0);
    }
    if(awaiting.size){
      const unfinished=new Set([
        r.player.activeSkill?.id,...r.getActiveFieldsSnapshot().map(f=>f.skillId),
        ...r.getActiveProjectilesSnapshot().map(p=>p.skillId),
        ...r.professionActions.state.pendingStrikes.map(s=>s.sourceSkillId),
      ]);
      for(const id of awaiting.keys())if(!unfinished.has(id))misses++;
    }
    return {name:skillName(skill),firstCastId,hits,damage:r.totalDamageDealt,cooldown,cast:casts>0,hp:r.player.maxHp,detail:undefined,
      bonuses:r.specialBonuses,casts,firstHit,firstTick,misses,combo:r.maxCombo,dps:Math.round(r.totalDamageDealt/seconds),
      remaining:r.player.cooldowns[skill.id]??0,balmungEmptySummary};
  };
  return {current:sample(left),candidate:sample(right),seconds,frameCount:frames.length,single:undefined};
}
