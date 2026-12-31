import original from '@data/items/m4-anton-loot.json';
import {relicTypes,weaponTypeName} from './relics';
import type {AntonCraftRecipe,GearTemplate} from './progression';
import type {WeaponSubType} from './types';

const previous=new Set(original.gearPool.map(g=>g.weaponSubType));
export const newSaviors:GearTemplate[]=relicTypes.filter(sub=>!previous.has(sub)).map(sub=>{
  const arcane=['short_sword','rod','broomstick','rosary','knuckle','cane','auto_gun','chakra_weapon','flux_blade','spirit_bow'].includes(sub);
  const heavy=['zanbato','bludgeon','gauntlet','hand_cannon','halberd','battle_axe','maul_blade','anchor','heavy_bow'].includes(sub);
  return {id:'m4_savior_'+sub+'_85',name:'初烬'+weaponTypeName(sub),slot:'weapon',weaponSubType:sub,
    levelReq:85,rarity:'epic',physAtk:heavy?1190:arcane?1010:1100,magAtk:arcane?1190:heavy?1010:1100,
    indepAtk:735,str:115,critPct:13,innateElement:'light',specialText:'技能攻击力 +35% · 满魔能按 F1 解放，额外乘算 +20%'};
});

// The old universal katana stays resolvable for saves, character plans and pending loot.
// Use the real source ID (notably m4_savior_glove_85), never reconstruct it from a subtype.
export const legacyShengyao='m4_shengyao_triumph_85';
const legacyPrice=original.antonRecipes.find(r=>r.targetGearId===legacyShengyao)!;
const saviors=[...original.gearPool.filter(g=>g.id.startsWith('m4_savior_')),...newSaviors];
const saviorUpgrades=new Map<string,string>();
export const shengyaoWeapons:GearTemplate[]=saviors.map(source=>{
  const sub=source.weaponSubType as WeaponSubType;
  const id='m4_shengyao_'+sub+'_85';
  saviorUpgrades.set(source.id,id);
  // Apply the old katana's physical, magical and independent upgrade deltas to each base.
  return {id,name:'曜心'+weaponTypeName(sub),slot:'weapon',weaponSubType:sub,
    levelReq:85,rarity:'epic',physAtk:source.physAtk+140,magAtk:source.magAtk+95,
    indepAtk:source.indepAtk+67,str:142,critPct:18,innateElement:null,
    specialText:'赋予最高属强对应属性 · 技能攻击力 +40% · F1 直接解放，20 秒内再乘算 +22%（合计 ×1.708）'};
});
const shengyaoIds=new Set(shengyaoWeapons.map(g=>g.id));
export const isTypedShengyao=(id:string)=>shengyaoIds.has(id);

// The original bracelet and ring keep their IDs, rolls and combat procs.
// Both tiers are genuine equipment. Upgrading changes only the base template.
const parts=[
  ['bracelet','手镯','力',65,82,8,1100],
  ['necklace','项链','影',105,78,4,580],
  ['ring','戒指','殇',68,88,10,820],
  ['subEquip','辅助装备','痕',130,110,3,670],
  ['magicStone','魔法石','源',85,95,5,720],
] as const;
export const avariceBase='m4_avarice_base_';
export const avariceUpgrades=new Map<string,string>();
export const masterStone='m4_master_stone_85';
export const giantBase='m4_giant_';
export const giantSet=new Map<string,string>();
export const avariceElements=new Map<string,number>();
export const newAvarice:GearTemplate[]=[];
for(const [slot,label,name,attack,str,crit,hp] of parts){
  const base=avariceBase+slot+'_85', upgraded='m4_avarice_'+slot+'_85';
  avariceUpgrades.set(base,upgraded);
  for(const high of [false,true]){
    const id=high?upgraded:base;
    if(original.gearPool.some(g=>g.id===id))continue;
    const boost=(v:number)=>high?Math.round(v*1.5):v;
    const effect=slot==='necklace'?' · 附加伤害 +'+(high?18:9)+'%':slot==='bracelet'?' · 暴击伤害 +15%':
      slot==='ring'?' · 附加伤害 +12% · 技能冷却 −5%':'';
    const element=slot==='magicStone'?(high?45:25):0;
    if(element)avariceElements.set(id,element);
    newAvarice.push({id,name:(high?'无尽':'')+'吞潮之'+name+' · '+label,slot:'accessory',subSlot:slot,
      levelReq:85,rarity:'epic',physAtk:boost(attack),magAtk:boost(attack),indepAtk:boost(attack),
      str:boost(str),critPct:boost(crit),hpBonus:boost(hp),innateElement:null,
      specialText:'三攻 +'+boost(attack)+' · 力智 +'+boost(str)+' · 暴击 +'+boost(crit)+'% · 生命 +'+boost(hp)+
        effect+(element?' · 全属性强化 +'+element:'')});
  }
}
newAvarice.push({id:masterStone,name:'无尽吞潮之主 · 魔法石',slot:'accessory',subSlot:'magicStone',
  levelReq:85,rarity:'epic',physAtk:128,magAtk:128,indepAtk:128,str:245,critPct:8,hpBonus:2200,
  innateElement:null,specialText:'三攻 +128 · 力智 +245 · 暴击 +8% · 生命 +2200 · 不提供全属性强化'});
export const avariceStatsShown=new Set(newAvarice.map(g=>g.id));
export const giantGear:GearTemplate[]=[];
for(const [slot,label] of parts.slice(0,3)){
  const id=giantBase+slot+'_85';
  giantSet.set(id,avariceBase+slot+'_85');
  const ring=slot==='ring',bracelet=slot==='bracelet';
  if(slot==='necklace')avariceElements.set(id,18);
  giantGear.push({id,name:'岩魄 · '+label,slot:'accessory',subSlot:slot,rarity:'legendary',levelReq:85,
    physAtk:ring?40:0,magAtk:ring?40:0,indepAtk:ring?50:0,str:48,critPct:bracelet?12:0,hpBonus:500,
    innateElement:null,specialText:(ring?'物魔攻 +40 · 独立 +50':bracelet?'暴击 +12%':'全属性强化 +18')+
      ' · 集齐 3 件，非普攻技能伤害 +10%，技能冷却 −10%'});
}
export const newAntonGear=[...newSaviors,...newAvarice,...giantGear,...shengyaoWeapons];
const added=new Set(newAntonGear.map(g=>g.id));
export const isNewAntonGear=(id:string)=>added.has(id);
export const antonRecipes:AntonCraftRecipe[]=[...original.antonRecipes.filter(r=>r.targetGearId!==legacyShengyao),...newAntonGear.map(g=>{
  const basic=avariceUpgrades.has(g.id);
  if(isTypedShengyao(g.id))return {...legacyPrice,id:'anton_recipe_'+g.id,targetGearId:g.id,name:g.name};
  return {id:'anton_recipe_'+g.id,targetGearId:g.id,name:g.name,
    materialCost:g.slot==='weapon'?20:basic?10:giantSet.has(g.id)?6:15,
    goldCost:g.slot==='weapon'?200000:basic?100000:giantSet.has(g.id)?60000:160000};
})];
export const antonPrices=new Map(antonRecipes.map(r=>[r.targetGearId,{...r}]));
export const antonFirstReward='anton_avarice_selected';
export function upgradeTargets(id:string){
  if(id===legacyShengyao)return [...shengyaoIds];
  const target=saviorUpgrades.get(id)??avariceUpgrades.get(id)??giantSet.get(id);
  if(!target)return [];
  return id===avariceBase+'magicStone_85'?[target,masterStone]:[target];
}
export function upgradeCost(id:string,targetId?:string) {
  if(id===legacyShengyao)return targetId && isTypedShengyao(targetId)
    ? {targetGearId:targetId,materialCost:0,goldCost:0}:null;
  const targets=upgradeTargets(id);
  targetId??=targets[0];
  if(!targetId || !targets.includes(targetId))return null;
  const base=antonPrices.get(id),target=antonPrices.get(targetId);
  if(!base||!target)return null;
  return {targetGearId:target.targetGearId,materialCost:target.materialCost-base.materialCost,goldCost:target.goldCost-base.goldCost};
}
