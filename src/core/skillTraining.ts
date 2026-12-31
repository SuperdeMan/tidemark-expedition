import { skillName } from "./displayNames";
import {getClassPassivesForJobV36} from './classPassives';
import {loadValidatedGameData} from './gameData';
import {applyCommandBindingsV36} from './commands';
import {techniques,selectedSkills,optionById} from './skillOptions';
import {
  UNIVERSAL_SKILL_BY_ID,
  getVisibleSkillCatalog,
  type WeaponRulesV36,
} from './skillRoster';
import type {PlayableJobId,PlayerCampaignProfile as Profile,SkillBuildPreset} from './progression';
import {CURRENT_WEAPON_RULES,type SkillDefinition} from './types';
import {isFieldAction,deviceOnly} from './fieldDevices';
import {actionFocus,profession} from './professions';

export type TrainingSkill=Pick<SkillDefinition,'slotKey'|'id'|'name'|'spCost'|'unlockLevel'|'skillOrigin'>&Partial<Pick<SkillDefinition,'buffEffect'|'timeline'>>;
export type SkillPoint='sp'|'tp';
const trees=new Map<string,Map<string,TrainingSkill>>();
export function trainingCatalog(job:PlayableJobId,rules:WeaponRulesV36=CURRENT_WEAPON_RULES){
  const cacheKey=`${job}@r${rules}`;
  let tree=trees.get(cacheKey);
  if(!tree){
    const list=getVisibleSkillCatalog(job,rules);
    tree=new Map<string,TrainingSkill>();
    for(const skill of list)tree.set(skill.id,skill);
    for(const t of techniques)if(t.job===job)tree.set(t.id,t.skill);
    trees.set(cacheKey,tree);
  }
  return tree;
}
// Preview the first class-specific action before SP training opens. Keep the
// original progression curve and costs, including legacy build validation.
export function playLevel(s:TrainingSkill,rules=31){
  if(rules>=31&&s.id==='bz_basic_frenzy')return 8;
  if(rules>=31&&(s.skillOrigin??'core14')==='core14'&&s.slotKey==='A'&&s.unlockLevel<=20&&!s.id.startsWith('nv_'))return Math.min(3,s.unlockLevel);
  return s.unlockLevel;
}
export function skillLock(p:Pick<Profile,'level'|'awakeningTier'>,s:TrainingSkill,rules=31){
  const at=playLevel(s,rules);
  if(p.level<at)return '需 Lv.'+at;
  const tier = s.slotKey==='Y'||s.unlockLevel>=85?3:s.slotKey==='T'||s.unlockLevel>=75?2:s.slotKey==='R'||s.unlockLevel>=50?1:0;
  return (p.awakeningTier??0)<tier?['','需一次觉醒','需二次觉醒','需真觉醒'][tier]:'';
}
export const tpCost=(skill:TrainingSkill)=>skill.slotKey==='Z'?1:2;
const awakeningCosts:Record<string,number>={R:60,T:80,Y:100};
export const spCost=(skill:TrainingSkill)=>skill.spCost || awakeningCosts[skill.slotKey] || 20;

export function isPureBuffTrainingSkill(s:TrainingSkill):boolean {
  return Boolean(s.buffEffect && s.timeline && s.timeline.hits.length===0 && !deviceOnly(s.id));
}

/**
 * ADR-2 free base level semantics:
 * - `core14` (and rules <= 35): freeBase = 0 (+0 base castable when unlocked, 0..spCap paid levels).
 * - `v36_active` (rules >= 36): freeBase = 1 (unlocked automatically grants free Lv.1 castable;
 *   can be upgraded up to spCap OR explicitly washed down to 0 -> uncastable, unslotted, non-Balmung).
 */
export function getSkillFreeBaseLevel(
  s:Pick<TrainingSkill,'skillOrigin'>,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
):0|1 {
  return rules>=36 && s.skillOrigin==='v36_active' ? 1 : 0;
}

export function getSkillEffectiveSpLevel(
  preset:Pick<SkillBuildPreset,'skillSpLevels'>|undefined,
  s:Pick<TrainingSkill,'id'|'skillOrigin'>,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
):number {
  const freeBase=getSkillFreeBaseLevel(s,rules);
  const raw=preset?.skillSpLevels?.[s.id];
  if(raw===undefined)return freeBase;
  return Math.max(0,Math.floor(raw));
}

export function getSkillPaidSpLevels(
  effectiveLevel:number,
  s:Pick<TrainingSkill,'skillOrigin'>,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
):number {
  const freeBase=getSkillFreeBaseLevel(s,rules);
  return Math.max(0,Math.floor(effectiveLevel)-freeBase);
}

/**
 * ADR-2 castability guard:
 * - `core14` stays castable at +0 whenever unlocked.
 * - `v36_active` under rules >= 36 is castable at default/Lv.1+, and UNCASTABLE when explicitly washed to 0.
 */
export function isSkillCastableBySpV36(
  preset:Pick<SkillBuildPreset,'skillSpLevels'>|undefined,
  s:Pick<TrainingSkill,'id'|'skillOrigin'>,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
):boolean {
  if(rules<36 || s.skillOrigin!=='v36_active')return true;
  return getSkillEffectiveSpLevel(preset,s,rules)>=1;
}

export function spCap(
  level:number,
  s:TrainingSkill,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
) {
  if(level<s.unlockLevel)return 0;
  const maxRank=rules>=36 && isPureBuffTrainingSkill(s) ? 20 : 30;
  return Math.min(maxRank,1+Math.floor((level-s.unlockLevel)/2));
}
export function tpCap(
  level:number,
  s:TrainingSkill,
  sp:number,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
){
  if(level<50 || ['X','R','T','Y'].includes(s.slotKey))return 0;
  if(rules>=36){
    // WS-4 §5.3 (ADR-2): Lv.75/80 active skills, passives, universal skills, and pure Buffs have 0 TP;
    // Lv.<=70 eligible active skills relax TP cap to min(5, sp).
    if(s.unlockLevel>=75)return 0;
    if(s.skillOrigin==='passive'||s.skillOrigin==='universal')return 0;
    if(s.buffEffect && s.timeline && s.timeline.hits.length===0 && !deviceOnly(s.id))return 0;
    return Math.min(5,Math.max(0,sp));
  }
  return Math.min(5,Math.floor(sp/2));
}
export function trainingEffect(s:SkillDefinition){
  if(s.id==='alt_bait')return '挑衅时长';
  if(s.id==='nen_master_s')return '护罩耐久';
  if(s.id==='mechanic_d')return '引爆伤害';
  if(s.buffEffect && !s.timeline.hits.length)return '增益时长';
  if(deviceOnly(s.id))return '装置伤害';
  if(isFieldAction(s.id))return '招式与召唤伤害';
  return '招式伤害';
}
export function trainingRate(preset:SkillBuildPreset|undefined,id:string,origin?:SkillDefinition['skillOrigin'],rules:WeaponRulesV36=CURRENT_WEAPON_RULES){
  const skill={id,skillOrigin:origin};
  const sp=getSkillPaidSpLevels(getSkillEffectiveSpLevel(preset,skill,rules),skill,rules);
  const tp=preset?.skillTpLevels[id]??0;
  return (1+Math.max(0,Math.min(30,sp))*.03)*(1+Math.max(0,Math.min(5,tp))*.1);
}
export function activeTraining(p:Profile){return p.skillPresets?.[p.activeSkillPresetIndex??0];}

export function trainingSpent(
  job:PlayableJobId,
  build:SkillBuildPreset,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
  universalLevels?:Readonly<Record<string,number>>,
){
  let spentSp=0,spentTp=0;
  for(const s of trainingCatalog(job,rules).values()){
    const effLv=getSkillEffectiveSpLevel(build,s,rules);
    spentSp+=getSkillPaidSpLevels(effLv,s,rules)*spCost(s);
    spentTp+=Math.max(0,build.skillTpLevels[s.id]??0)*tpCost(s);
  }
  if(rules>=36){
    for(const passive of getClassPassivesForJobV36(job)){
      if(passive.autoGrantAtAwakeningTier===undefined)continue;
      const optLv=Math.max(0,Math.min(passive.maxOptionalSpLevels??5,Math.floor(build.skillSpLevels[passive.id]??0)));
      spentSp+=optLv*passive.spCostPerLevel;
    }
  }
  if(rules>=36 && universalLevels){
    for(const [id,lv] of Object.entries(universalLevels)){
      const entry=UNIVERSAL_SKILL_BY_ID.get(id);
      if(!entry)continue;
      const paid=Math.max(0,Math.min(entry.maxLevel,Math.floor(lv))-entry.freeBaseLevel);
      spentSp+=paid*entry.spCostPerLevel;
    }
  }
  return {spentSp,spentTp};
}

// Extra ranks beyond +10 in advanced skills branch from a low-level move.
// No existing action or saved rank is taken away when a prerequisite changes.
export function foundation(job:PlayableJobId,s:TrainingSkill,rules:WeaponRulesV36=CURRENT_WEAPON_RULES){
  if(s.unlockLevel<25 || awakeningSlots.includes(s.slotKey) || job==='slayer_novice')return;
  const route=profession(job).route;
  const anchors=[...route].filter(slot=>slot==='A'||slot==='S'||slot==='Z');
  const slot=s.slotKey==='H'||s.slotKey==='W'?'S':s.slotKey==='E'?'Z':anchors[0]??'A';
  return getVisibleSkillCatalog(job,rules).find(g=>g.slotKey===slot && g.unlockLevel<s.unlockLevel);
}
export function trainingIssue(
  p:Profile,
  s:TrainingSkill,
  kind:SkillPoint,
  next:number,
  build:SkillBuildPreset,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
){
  const sp=getSkillEffectiveSpLevel(build,s,rules),tp=build.skillTpLevels[s.id]??0;
  const cur=kind==='sp'?sp:tp;
  if(!Number.isSafeInteger(next)||next===cur||next<0)return '已达等级边界';
  if(next<cur){
    const minSpForTp=rules>=36?tp:tp*2;
    if(kind==='sp' && tp>0 && next<minSpForTp)return '请先退还关联 TP';
    if(kind==='sp' && next<3 && cur>=3 && ['A','S','Z'].includes(s.slotKey)){
      const child=[...trainingCatalog(p.jobId,rules).values()].find(g=>getSkillEffectiveSpLevel(build,g,rules)>10 && foundation(p.jobId,g,rules)?.id===s.id);
      if(child)return '先将「'+skillName(child)+'」降到 +10';
    }
    return '';
  }
  if(s.slotKey==='X')return '普通攻击随等级成长';
  const lock=skillLock(p,s,rules);
  if(lock)return lock;
  if(p.level<s.unlockLevel)return '可试用 · Lv.'+s.unlockLevel+' 开放加点';
  const parent=foundation(p.jobId,s,rules);
  if(kind==='sp' && next>10 && parent && getSkillEffectiveSpLevel(build,parent,rules)<3)
    return '需「'+skillName(parent)+'」SP +3';
  if(kind==='sp')return next>spCap(p.level,s,rules)?'已达当前角色等级上限':'';
  if(p.level<50)return 'Lv.50 解锁 TP';
  if(['R','T','Y'].includes(s.slotKey))return '觉醒技能仅可投入 SP';
  if(next>5)return 'TP 已满';
  if(next>tpCap(p.level,s,sp,rules))return rules>=36?'需要本招 SP 等级 +'+next:'需要本招 SP 等级 +'+next*2;
  return '';
}

// Presets keep the original saved skill IDs. A different class never borrows
// points from another job and resetting one tree never clears another one.
export function resetTraining(
  job:PlayableJobId,
  preset:SkillBuildPreset,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
  universalLevelsForJobPreset?:Record<string,number>,
){
  for(const id of trainingCatalog(job,rules).keys()){
    delete preset.skillSpLevels[id];delete preset.skillTpLevels[id];
  }
  if(rules>=36){
    for(const passive of getClassPassivesForJobV36(job)){
      delete preset.skillSpLevels[passive.id];
    }
  }
  if(universalLevelsForJobPreset){
    for(const key of Object.keys(universalLevelsForJobPreset)){
      delete universalLevelsForJobPreset[key];
    }
  }
}
export function changeTrainingJob(p:Profile,next:PlayableJobId){
  if(next===p.jobId)return;
  // Older rosters may contain an active job absent from the unlock array.
  if(p.jobId!=='slayer_novice' && !p.unlockedClasses?.includes(p.jobId))(p.unlockedClasses??=[]).push(p.jobId);
  const chosen=p.jobPresetIndices??={};
  chosen[p.jobId]=p.activeSkillPresetIndex??0;
  p.activeSkillPresetIndex=chosen[next]??0;
  const empty=p.jobEmptySlots??={};
  empty[p.jobId]=p.emptiedQuickSlots??[];
  p.emptiedQuickSlots=empty[next]??[];
  p.jobId=next;
}
export function eligibleOptions(p:Profile){
  return p.selectedTechniques?.filter(id=>{
    const entry=optionById.get(id);
    return !entry || !skillLock(p,entry.skill);
  });
}
// Resolve the same extension and technique pool used by campaign combat.
export function profileSkills(p:Profile,rules:WeaponRulesV36=CURRENT_WEAPON_RULES,defaults=false){
  const bindings=defaults?undefined:p.commandBindings;
  if(p.jobId==='slayer_novice'){
    const skills=[...getVisibleSkillCatalog(p.jobId,rules)];
    return rules>=36?applyCommandBindingsV36(skills,p.jobId,bindings,rules):skills;
  }
  const data=loadValidatedGameData();
  return selectedSkills(data.classPacks[p.jobId],eligibleOptions(p),rules,bindings,
    rules>=36?data.v36SkillExtensions?.[p.jobId]:undefined);
}
export function allocatedSkills(p:Profile,base:SkillDefinition[],rules:WeaponRulesV36=CURRENT_WEAPON_RULES){
  const selected=profileSkills(p,rules);
  const current = new Set(selected.map(s=>s.id));
  const book=activeTraining(p);
  const other=base.concat(techniques.filter(t=>t.job===p.jobId).map(t=>t.skill))
    .filter(s=>!current.has(s.id)&&(book?.skillSpLevels[s.id]||book?.skillTpLevels[s.id]));
  return {selected,other};
}

export type TrainingLoadout=ReturnType<typeof readTraining>;
export function readTraining(p:Profile){
  const job=p.jobId,form=job!=='slayer_novice'?actionFocus(p,job):undefined;
  return {job,book:activeTraining(p),form,slot:job!=='slayer_novice'?profession(job).focus:undefined};
}
export function powerRate(loadout:TrainingLoadout|undefined,s:SkillDefinition){
  const isCore14=(s.skillOrigin??'core14')==='core14';
  const rate=trainingRate(loadout?.book,s.id,s.skillOrigin);
  return rate*(isCore14&&loadout?.form==='force' && loadout.slot===s.slotKey?1.1:1);
}
export function cooldownRate(loadout:TrainingLoadout|undefined,s:SkillDefinition){
  const isCore14=(s.skillOrigin??'core14')==='core14';
  return isCore14&&loadout?.form==='flow' && loadout.slot===s.slotKey ? .85 : 1;
}
export function buffDuration(s:SkillDefinition,loadout?:TrainingLoadout){
  const pure=!s.timeline.hits.length && !deviceOnly(s.id);
  return Math.round((s.buffEffect?.durationSec??0)*60*(pure?powerRate(loadout,s):1));
}
export function previewPoint(
  p:Profile,
  s:TrainingSkill,
  kind:SkillPoint,
  remaining:number,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
){
  const book=activeTraining(p)!;
  const effSp=getSkillEffectiveSpLevel(book,s,rules);
  const level=kind==='sp'?effSp:(book.skillTpLevels[s.id]??0);
  const price=kind==='sp'?spCost(s):tpCost(s);
  const parent=foundation(p.jobId,s,rules);
  const ceiling=parent && getSkillEffectiveSpLevel(book,parent,rules)<3?10:30;
  const cap=kind==='sp'?Math.min(ceiling,spCap(p.level,s,rules)):tpCap(p.level,s,effSp,rules);
  const free=kind==='sp'?Math.max(0,getSkillFreeBaseLevel(s,rules)-level):0;
  const nextPrice=free?0:price;
  const issue=trainingIssue(p,s,kind,level+1,book,rules) || (nextPrice>0 && remaining<nextPrice?'点数不足':'');
  return {level,price:nextPrice,cap,issue,refund:trainingIssue(p,s,kind,level-1,book,rules),
    more:issue?0:Math.min(free+Math.floor(Math.max(0,remaining)/price),cap-level)};
}

export const awakeningSlots=['R','T','Y'];
export const trainingBands=['基础','进阶','高阶','觉醒'] as const;
export function band(s:TrainingSkill){
  return awakeningSlots.includes(s.slotKey)?3:s.unlockLevel>=35?2:s.unlockLevel>=20?1:0;
}

// Balanced, round-robin allocation. Give each learned skill a turn before
// repeating, put the signature first, and never replace a player's investment.
export function suggestTraining(
  p:Profile,
  skills:TrainingSkill[],
  budget:{remainingSp:number;remainingTp:number},
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES,
){
  const book=activeTraining(p)!;
  const next=structuredClone(book);
  let sp=budget.remainingSp,tp=budget.remainingTp;
  const focus=p.jobId==='slayer_novice'?'D':profession(p.jobId).focus;
  const order=skills.filter(s=>s.slotKey!=='X'&&!skillLock(p,s,rules))
    .sort((a,b)=>Number(b.slotKey===focus)-Number(a.slotKey===focus)||b.unlockLevel-a.unlockLevel);
  for(let i=0;i<30;i++){
    for(const s of order){
      const lv=getSkillEffectiveSpLevel(next,s,rules);
      const nextLv=lv+1;
      const deltaCost=(getSkillPaidSpLevels(nextLv,s,rules)-getSkillPaidSpLevels(lv,s,rules))*spCost(s);
      if(sp<deltaCost || trainingIssue(p,s,'sp',nextLv,next,rules))continue;
      next.skillSpLevels[s.id]=nextLv;sp-=deltaCost;
    }
  }
  for(let i=0;i<5;i++){
    for(const s of order){
      const lv=next.skillTpLevels[s.id]??0;
      const effSp=getSkillEffectiveSpLevel(next,s,rules);
      if(tp<tpCost(s) || lv>=tpCap(p.level,s,effSp,rules))continue;
      next.skillTpLevels[s.id]=lv+1;tp-=tpCost(s);
    }
  }
  return {next,sp:budget.remainingSp-sp,tp:budget.remainingTp-tp,
    changes:order.filter(s=>next.skillSpLevels[s.id]!==book.skillSpLevels[s.id] || next.skillTpLevels[s.id]!==book.skillTpLevels[s.id])};
}
