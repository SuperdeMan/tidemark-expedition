import { skillName, caption } from './displayNames';
import {resolveArmorMastery} from './armorMastery';
import {getClassPassivesForJobV36,type PassiveStatModBlock} from './classPassives';
import {resolveDamageModifiersV26} from './combatParity';
import {resolveEquipmentEffects} from './equipmentEffects';
import {epicSets} from './epicSets';
import {giantSet} from './antonEquipment';
import {gearSlot} from './expeditionGear';
import {wornStats} from './gearBonuses';
import {gearOffense} from './gearOffense';
import {hitstopBase,poiseFactor} from './weaponHandling';
import type {M1CampaignData} from './m1Data';
import {
  baseMaxHpForLevel,equipReason,fitsJobWeapon,isSaviorWeapon,isShengyaoWeapon,JOB_LABELS_CN,
  type ExtendedGearSlot as Slot,type GearTemplate,type OwnedGearInstance as Item,
  type PlayableJobId,type PlayerCampaignProfile as Profile,
} from './progression';
import type {SimulationConfigData} from './simulation';
import {sets,specialSets,specialSlots} from './specialSets';
import {townSkillLoadout} from './townSkillLoadout';
import {getVisibleSkillCatalog} from './skillRoster';
import {CURRENT_WEAPON_RULES,type ElementType,type WeaponSubType} from './types';
import {equippedPieces,weaponAttack} from './weaponAttack';
import {emptySlotPower,emptySlotYellow} from './wishWeapons';

export const armorLabels={cloth:'布甲',leather:'皮甲',light:'轻甲',heavy:'重甲',plate:'板甲'};
export const elementLabels={fire:'火',ice:'冰',light:'光',dark:'暗',inherit:'随主击'};

/** The original class pack may be the historical V35 projection. Use
 * the same V36 catalog as campaign and resolve each hit's real scaling. */
export function weaponTracks(job:PlayableJobId,core:SimulationConfigData,world:M1CampaignData) {
  const skills=getVisibleSkillCatalog(job,CURRENT_WEAPON_RULES,{coreData:core,m1Data:world});
  const tracks=[
    ['physAtk','物攻','physical_percent'],['magAtk','魔攻','magical_percent'],['indepAtk','独立攻击','fixed'],
  ] as const;
  return tracks.flatMap(([key,label,mode])=>{
    const matches=skills.filter(s=>s.timeline.hits.some(h=>mode==='fixed'?h.damageMode.endsWith('_fixed'):h.damageMode===mode));
    if(!matches.length)return [];
    const examples=matches.filter(s=>s.slotKey!=='X'&&s.slotKey!=='Z');
    return [{key,label,examples:(examples.length?examples:matches).slice(0,3).map(s=>skillName(s))}];
  });
}

export function nativeGearFor(job:PlayableJobId,item:GearTemplate|Item){
  if(item.slot==='armor')return item.armorMaterial===JOB_LABELS_CN[job].armorMastery;
  return item.slot==='weapon' && fitsJobWeapon(job,item);
}
export const canChangeMaterial=(g:Item)=>g.slot==='armor' && g.levelReq>=70 && (g.rarity==='legendary'||g.rarity==='epic');

export function weaponMastery(job:PlayableJobId,sub?:WeaponSubType) {
  if(!sub)return;
  for(const spec of getClassPassivesForJobV36(job)){
    const branch=spec.weaponBranches?.find(b=>b.weaponSubTypes.includes(sub));
    if(branch)return {name:spec.name,branch};
  }
}
const branchStats = [
  ['baseSkillAttackPct','技攻'],['physCritPct','物暴'],['magCritPct','魔暴'],['critDmgPct','暴伤'],
  ['attackSpeedPct','攻速'],['castSpeedPct','施放速度'],['cooldownReductionPct','冷却缩减'],['elemDamageBonus','全属强'],
] as const;
export function masteryText(mod?:PassiveStatModBlock) {
  return branchStats.flatMap(([key,label])=>mod?.[key]?[label+' +'+mod[key]+(key==='elemDamageBonus'?'':'%')]:[]).join(' · ');
}

export interface GearSeries {
  key:string;
  name:string;
  slots:readonly Slot[];
  ids:readonly string[];
  bonuses:{need:number;text:string}[];
}
const epicExtras:Record<string,string>={
  clock:'全套共减冷却 32%，每 10 秒重置一项非觉醒技能',
  storm:'28% 火属性白字，15% 触发全房五段风暴',
  moon:'15% 暗属性白字',
  banner:'自身白字替换为 45%，全队四维 +600',
};
const series:GearSeries[]=epicSets.map(set=>({
  key:set.key,name:set.name,slots:set.slots,ids:set.ids,bonuses:[
    {need:Math.ceil(set.ids.length/2),text:set.first.label},
    {need:set.ids.length,text:[set.full.label,epicExtras[set.key]].filter(Boolean).join(' · ')},
  ],
}));
for(const set of sets)series.push({
  key:'trail_'+set.id,name:set.title,slots:specialSlots,ids:specialSlots.map(s=>'trail_'+set.id+'_'+s),
  bonuses:[{need:2,text:set.pair},{need:3,text:set.full}],
});
const giantSlots=['bracelet','necklace','ring'] as const;
series.push({key:'giant',name:'岩魄',slots:giantSlots,
  ids:giantSlots.map(s=>[...giantSet.keys()].find(id=>gearSlot({templateId:id,slot:'accessory'})===s)!),
  bonuses:[{need:3,text:'非普攻技能伤害 +10% · 技能冷却 −10%'}]});
const byPiece=new Map(series.flatMap(group=>group.ids.map(id=>[id,group] as const)));
export const equipmentSeries=(id:string)=>byPiece.get(id);

/** Only worn pieces count. Neither the bag nor a registered loadout activates a set. */
export function seriesProgress(profile:Profile) {
  const counts=specialSets(profile);
  return series.map((set,index)=>{
    const pieces=set.ids.map((id,i)=>{
      const slot=set.slots[i];
      const item=profile.extendedEquipped?.[slot] ?? (slot==='top'?profile.equipped.armor:slot==='bracelet'?profile.equipped.accessory:null);
      return {slot,id,worn:item?.templateId===id};
    });
    const count=index<epicSets.length?counts.epic.counts[index]:pieces.filter(i=>i.worn).length;
    return {...set,count,pieces,active:set.bonuses.filter(b=>count>=b.need),next:set.bonuses.find(b=>count<b.need)};
  });
}

/** A read-only projection, never a second inventory. Preserve the three legacy
 * references and the canonical slot even when an old item has a stale subSlot. */
export function projectOutfit(p:Profile,items:readonly Item[]):Profile {
  const equipped={...p.equipped},extendedEquipped={...p.extendedEquipped};
  for(const item of items){
    const slot=gearSlot(item);
    extendedEquipped[slot]=item;
    if(slot==='weapon')equipped.weapon=item;
    if(slot==='top')equipped.armor=item;
    if(slot==='bracelet')equipped.accessory=item;
  }
  return {...p,equipped,extendedEquipped};
}

const attrKeys=[
  ['physical','物攻'],['magical','魔攻'],['independent','独立'],
  ['str','装备力量'],['int','装备智力'],['hp','生命上限'],['physCrit','物理暴击','%'],['magCrit','魔法暴击','%'],
  ['critical','额外暴伤','%'],['skill','非普攻技攻','%'],['yellow','主黄字取高','%'],
  ['counter','破招增伤','%'],['halgi','破招基础攻击','%'],['back','背击伤害','%'],
  ['fire','火强'],['ice','冰强'],['light','光强'],['dark','暗强'],
  ['inheritWhite','随主击白字','%'],['fireWhite','火白字','%'],['iceWhite','冰白字','%'],
  ['lightWhite','光白字','%'],['darkWhite','暗白字','%'],
  ['attackSpeed','精通攻速','%'],['castSpeed','精通施放速度','%'],['moveSpeed','移动速度','%'],
  ['recovery','硬直恢复'],['cooldown','冷却缩减','%'],['physGuard','物理减伤','%'],
  ['magGuard','魔法减伤','%'],['guard','套装直伤减免','%'],
] as const;
const rounded=(v:number)=>Number(v.toFixed(4));

// Catalog modifiers apply by move. A positive MP or cooldown adjustment
// increases the cost, unlike a positive mastery reduction.
export const weaponAdjustments=[
  ['attackSpeed','武器攻速',1],['castSpeed','武器施放速度',1],
  ['physCd','物理冷却时间',-1],['magCd','魔法冷却时间',-1],
  ['physMp','物理耗蓝',-1],['magMp','魔法耗蓝',-1],
  ['hitstun','敌人硬直',1],['depth','纵向判定范围',1],
] as const;

// Equipment contribution in campaign, with the current weapon branch, at rest.
// It intentionally excludes character base crit, consumables, temporary buffs,
// conditional multipliers and a future contract charge.
export function outfitStats(p:Profile,world:M1CampaignData,core?:SimulationConfigData) {
  const weapon=p.equipped.weapon;
  const pieces=equippedPieces(p,weapon,CURRENT_WEAPON_RULES);
  const attack=weaponAttack(p,world,weapon,CURRENT_WEAPON_RULES,pieces);
  const set=specialSets(p);
  const flat=wornStats(pieces,attack.bonus,set);
  const armor=resolveArmorMastery({jobId:p.jobId,mode:'campaign',profile:p});
  const gear=resolveEquipmentEffects({jobId:p.jobId,mode:'campaign',profile:p,weaponRules:CURRENT_WEAPON_RULES,m1Data:world});
  const branch=weaponMastery(p.jobId,weapon?.weaponSubType);
  const mods=branch?.branch.statMods;
  const accessories=(['bracelet','necklace','ring'] as const).flatMap(slot=>{
    const piece=gear.formalSlots[slot];
    return piece?[{...piece,slot}]:[];
  });
  const hasAccessory=(id:string)=>accessories.some(g=>g.templateId===id);
  const counter=resolveDamageModifiersV26({skillId:'',weaponTemplateId:weapon?.templateId,
    attackerLevel:p.level,accessories,terraniteBreakActive:false,riftBreakActive:false});
  const catalog=core?.weapons.find(w=>w.id===weapon?.templateId);
  const relic=weapon?.templateId.startsWith('relic_')?catalog:undefined;
  const handling=weapon?.weaponSubType?{
    hitstop:hitstopBase(weapon.weaponSubType,relic),
    poise:poiseFactor(weapon.weaponSubType,relic),
    attackSpeed:catalog?.attackSpeedPct??0,castSpeed:catalog?.castSpeedPct??0,
    hitstun:catalog?.hitstunBonusPct??0,depth:catalog?.yRangeBonusPct??0,
    physCd:catalog?.physCdPct??0,magCd:catalog?.magCdPct??0,
    physMp:catalog?.physMpPct??0,magMp:catalog?.magMpPct??0,
  }:undefined;
  const perSlot=emptySlotPower(weapon?.templateId);
  const empty=core && perSlot ? townSkillLoadout(p,core,world).summary.effectiveEmptyCount : 0;
  const offense=gearOffense({
    wpn:weapon,arm:p.equipped.armor,wpnCard:attack.weaponCard,enchant:attack.enchant,hasAccessory,
    allElement:attack.bonus.element,passiveElemV36:mods?.elemDamageBonus??0,activeCrystalElem:null,
    catalog,eqV26:gear,epic:set.epic,countEmpty:()=>empty,
  });
  const white=(element:ElementType|'inherit')=>offense.whiteEntries.reduce((n,row)=>n+(row.element===element?row.valuePct:0),0);
  const crit=(weapon?.critPct??0)>0?undefined:catalog?.baseStats;
  const ringCD=hasAccessory('m4_avarice_ring_85')?10:hasAccessory('m4_avarice_base_ring_85')?5:0;
  const braceletCrit=hasAccessory('m4_avarice_bracelet_85')?30:hasAccessory('m4_avarice_base_bracelet_85')?15:0;
  const baseSkill=[
    ...(!gear.isHandCannon85?catalog?.modifiers.skillAttackMultipliers??[]:[]),
    (mods?.baseSkillAttackPct??0)/100,
    isShengyaoWeapon(weapon) ? 0.4 : isSaviorWeapon(weapon) ? 0.35 : 0,
    set.skill/100,weapon?.templateId.startsWith('voyage_65_') ? 0.08 : 0,
  ].reduce((factor,n)=>factor*(1+n),1);
  const stats={
    physical:attack.physAtk,magical:attack.magAtk,independent:attack.indepAtk,
    str:flat.str+attack.enchant.str+gear.tacticalAuraMainStatBonus,
    int:flat.str+attack.enchant.int+gear.tacticalAuraMainStatBonus,
    hp:Math.round((baseMaxHpForLevel(p.level)+flat.hp)*(1+armor.maxHpPct/100)),
    physCrit:flat.crit+armor.physCritPct+(mods?.physCritPct??0)+(crit?.physCritPct??0),
    magCrit:flat.crit+armor.magCritPct+(mods?.magCritPct??0)+(crit?.magCritPct??0),
    critical:(offense.wishWeapon?.trait==='critical'?offense.wishWeapon.power:0)+set.epic.critDamage+braceletCrit+
      armor.critDmgPct+(mods?.critDmgPct??0),
    skill:rounded((baseSkill-1)*100),yellow:Math.max(0,...offense.primaryYellows),
    counter:counter.counterExtraBonusPct,halgi:counter.halgiCounterBaseAtkBonusPct,back:counter.backAttackBonusPct,
    ...offense.elemStats,
    inheritWhite:white('inherit'),fireWhite:white('fire'),iceWhite:white('ice'),lightWhite:white('light'),darkWhite:white('dark'),
    attackSpeed:armor.attackSpeedPct+(mods?.attackSpeedPct??0),castSpeed:armor.castSpeedPct+(mods?.castSpeedPct??0),
    moveSpeed:armor.moveSpeedPct,recovery:armor.hitRecoveryBonus,
    cooldown:set.cooldown+gear.epicArmorCdrPct+gear.refinedRingCdrPct+ringCD+(mods?.cooldownReductionPct??0),
    physGuard:armor.physDamageReductionPct+attack.bonus.physical/10,magGuard:attack.bonus.magical/10,guard:set.guard,
  };
  const emptyBonus=perSlot?emptySlotYellow(perSlot,empty):0;
  return {stats,armor,gear,flat,attack,set,offense,branch,empty,emptyBonus,perSlot,catalog,handling,
    elements:offense.appliedElements.map(e=>elementLabels[e]).join(' / ')||'无'};
}
export type OutfitStats=ReturnType<typeof outfitStats>;
export type Change=ReturnType<typeof compareOutfits>;

export function metricRows(input:OutfitStats){
  return attrKeys.map(([key,label,unit])=>({key,label,unit:unit??'',value:rounded(input.stats[key])}));
}

export function hasSignature(g:Item|GearTemplate){
  const id='templateId' in g?g.templateId:g.id;
  return !!equipmentSeries(id) || /^(m[1-5]_(?:epic|leg|savior|shengyao|avarice|giant|master)|relic_|epic_|dawn85_|current85_|wish_|voyage_65_|honor_)/.test(id)
    || !!g.innateElement || !!g.counterBonusPct || (g.rarity==='unique' && /^m\d_/.test(id));
}

function specialStates(s:OutfitStats){
  const e=s.gear;
  return [
    e.cataclysmBasicTrainingActive && '基础精通 ×2.5',
    e.cataclysmPeriodicResetActive && caption("疾战周期重置"),
    e.naturalGuardianFullStormActive && '全房元素风暴',
    e.tacticalFullAuraActive && '战术光环',
    e.refinedRingAwakeningResetActive && '觉醒冷却重置',
    e.hasExecutionerNecklace && '低血斩杀',
    s.armor.castHyperArmor && '施法霸体',
    s.set.mixed && '协奏',
  ].filter((v):v is string=>!!v);
}

export function compareOutfits(p:Profile,items:readonly Item[],world:M1CampaignData,core?:SimulationConfigData) {
  return compareProfiles(p,projectOutfit(p,items),world,core);
}

/** Whole plans can empty a slot as well as replace it. Compare the resolved lineup directly. */
export function compareProfiles(p:Profile,next:Profile,world:M1CampaignData,core?:SimulationConfigData){
  const before=outfitStats(p,world,core),after=outfitStats(next,world,core);
  const rows=metricRows(before).map(({key,label,unit,value})=>{
    const applied=rounded(after.stats[key]);
    return {key,label,unit,before:value,after:applied,delta:rounded(applied-value)};
  });
  const changed=rows.filter(r=>r.delta!==0);
  const prior=seriesProgress(p);
  const series=seriesProgress(next).flatMap((set,i)=>{
    const was=prior[i];
    if(set.count===was.count)return [];
    const lost=was.active.filter(b=>!set.active.includes(b));
    const gained=set.active.filter(b=>!was.active.includes(b));
    return [{name:set.name,total:set.ids.length,before:was.count,after:set.count,lost,gained}];
  });
  const oldStates=specialStates(before),newStates=specialStates(after);
  const lost=oldStates.filter(t=>!newStates.includes(t)),gained=newStates.filter(t=>!oldStates.includes(t));
  const resonanceLost=before.armor.resonanceActive && !after.armor.resonanceActive;
  const resonanceGained=!before.armor.resonanceActive && after.armor.resonanceActive;
  const lostSets=series.flatMap(s=>s.lost.map(b=>s.name+' '+b.need+' 件'));
  const gainedSets=series.flatMap(s=>s.gained.map(b=>s.name+' '+b.need+' 件'));
  const losses=[...lostSets,...lost,...(resonanceLost?['本命甲共鸣']:[])];
  const gains=[...gainedSets,...gained,...(resonanceGained?['本命甲共鸣']:[])];
  const droppedElements=before.offense.appliedElements.filter(e=>!after.offense.appliedElements.includes(e));
  const newElements=after.offense.appliedElements.filter(e=>!before.offense.appliedElements.includes(e));
  for(const element of droppedElements)losses.push(elementLabels[element]+'属性攻击');
  for(const element of newElements)gains.push(elementLabels[element]+'属性攻击');
  const handlingChanges=weaponAdjustments.flatMap(([key,label,direction])=>{
    const from=before.handling?.[key]??0,to=after.handling?.[key]??0;
    return from===to?[]:[{key,label,from,to,better:(to-from)*direction>0}];
  });
  return {before,after,rows,changed,series,losses,gains,resonanceLost,resonanceGained,handlingChanges};
}

export function reviewItem(p:Profile,item:Item,world:M1CampaignData,core?:SimulationConfigData) {
  const slot=gearSlot(item),reason=equipReason(p,item);
  const current=p.extendedEquipped?.[slot]??(slot==='weapon'?p.equipped.weapon:slot==='top'?p.equipped.armor:
    slot==='bracelet'?p.equipped.accessory:null);
  const comparison=compareOutfits(p,[item],world,core);
  const better=comparison.changed.filter(r=>r.delta>0);
  const worse=comparison.changed.filter(r=>r.delta<0);
  const different=!!current && item.templateId!==current.templateId;
  const weaponChange=different && item.slot==='weapon' && item.weaponSubType!==current?.weaponSubType;
  const specialLoss=different && !!current && hasSignature(current) &&
    !(comparison.before.perSlot && !comparison.before.emptyBonus);
  const newTrait=different && hasSignature(item);
  const crafted=!!(current && (current.reinforceLevel || current.refineLevel || current.enchantCardId));
  const useful=!current || !!better.length || !!comparison.gains.length || newTrait || comparison.handlingChanges.some(c=>c.better);
  const checkTrade=!!current && (worse.length>0 || !!comparison.losses.length || weaponChange || specialLoss || crafted ||
    comparison.handlingChanges.some(c=>!c.better));
  const offer=!reason && useful;
  const summary=reason || (!current?'可填补空位':!useful?(worse.length?'没有提升，保留现装':'常驻属性相同'):
    comparison.losses.length?'失去'+comparison.losses.join('、'):
    comparison.gains.length?'激活'+comparison.gains.join('、'):
    weaponChange?'武器类型变化':specialLoss?'特效变化':worse.length||comparison.handlingChanges.some(c=>!c.better)?'属性有取舍':crafted?'替换已打造装备':
    better.length||comparison.handlingChanges.length?'属性提升':'特效不同');
  return {slot,current,item,reason,offer,better,worse,summary,checkTrade,crafted,weaponChange,specialLoss,...comparison};
}
export type ItemReview=ReturnType<typeof reviewItem>;
