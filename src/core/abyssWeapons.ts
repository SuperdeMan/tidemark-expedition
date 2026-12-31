import classes from '@data/weapons/classic-class-weapons.json';
import type {GearTemplate} from './progression';
import {toGear,weaponTypeName} from './relics';
import {validateWeaponCatalog} from './schema';
import type {ElementType,WeaponDefinition,WeaponSubType,WhiteDamageEntry} from './types';
import {weaponIdentity} from './weaponIdentity';

const elementName={fire:'火',ice:'冰',light:'光',dark:'暗'};

// Only bring in the missing dojo definitions. The other weapons have campaign
// aliases or already shipped in the original loot table. Keep their old order.
function classWeapon(w:WeaponDefinition):GearTemplate {
  const m=w.modifiers;
  const effects=[
    ...(['fire','ice','light','dark'] as const).flatMap(e=>{
      const value=m[`${e}DamageBonus`];
      return value?[`${elementName[e]}强 +${value}`]:[];
    }),
    ...(m.skillAttackMultipliers??[]).map(v=>'技攻 +'+Math.round(v*100)+'%'),
    ...(m.bonusWhiteDamage??[]).map(v=>v.label),
    ...(m.bleedProcChance?['出血几率 '+Math.round(m.bleedProcChance*100)+'%']:[]),
    ...(m.electrocuteProcChance?['感电几率 '+Math.round(m.electrocuteProcChance*100)+'%']:[]),
  ];
  return {...toGear(w),str:Math.max(w.baseStats.str,w.baseStats.int),
    critPct:Math.max(w.baseStats.physCritPct,w.baseStats.magCritPct),specialText:effects.join(' · ')};
}
export const classEpics=validateWeaponCatalog({
  weapons:classes.weapons.filter(w=>w.levelReq===85 && weaponIdentity(w.id)===w.id &&
    w.weaponSubType!=='auto_gun' && w.weaponSubType!=='gauntlet'),
  accessories:[],
}).weapons.map(classWeapon);
export const classEpicIds=new Set(classEpics.map(g=>g.id));

// Sidegrades for types without a second level-cap weapon in either catalog.
// Preserve IDs even if a later content update adds another choice.
type Focus='physical'|'magical'|'fixed';
const elementalDesigns:[WeaponSubType,string,ElementType,Focus][]=[
  ['zanbato','崩山余烬','fire','physical'],['bludgeon','霜港撞钟','ice','fixed'],
  ['boxing_glove','惊涛破浪','ice','physical'],['gauntlet','烙铁擒龙','fire','fixed'],
  ['revolver','正午决斗','light','physical'],['auto_gun','深海蜂群','ice','magical'],
  ['hand_cannon','极夜重炮','dark','fixed'],['staff','白塔流星','light','magical'],
  ['totem','雷鸣圣柱','light','physical'],['battle_axe','黑潮裂岸','dark','physical'],
  ['twin_blade','交错霞光','light','physical'],['chakra_weapon','寒月燕返','ice','magical'],
  ['halberd','龙骨断浪','ice','physical'],['cane','冥河引渡','dark','magical'],
  ['sun_lance','日晷穿云','light','magical'],['shade_lance','夜幕星钉','dark','magical'],
  ['long_sabre','斩风哨','ice','physical'],['court_blade','袖里流萤','fire','physical'],
  ['maul_blade','焦土壁垒','fire','fixed'],['flux_blade','极光脉冲','light','magical'],
  ['harp_bow','银弦夜曲','dark','magical'],['pulley_bow','流星追风','light','physical'],
  ['heavy_bow','燎原弩机','fire','physical'],['spirit_bow','霜羽灵犀','ice','magical'],
  ['lattice_bow','棱镜星芒','light','fixed'],['anchor','怒潮沉锚','ice','fixed'],
];
const stats:Record<Focus,[number,number,number]>={
  physical:[1180,955,770],magical:[955,1180,770],fixed:[1010,1010,990],
};
export const elementalEchoes=new Map<string,WhiteDamageEntry>();
export const elementalEpics:GearTemplate[]=elementalDesigns.map(([sub,title,element,focus])=>{
  const id='current85_'+sub;
  const [physAtk,magAtk,indepAtk]=stats[focus];
  const label=title+' · 28% '+elementName[element]+'属性附加伤害';
  elementalEchoes.set(id,{valuePct:28,element,label});
  return {id,name:title+' · '+weaponTypeName(sub),slot:'weapon',weaponSubType:sub,levelReq:85,rarity:'epic',
    physAtk,magAtk,indepAtk,str:106,critPct:10,innateElement:element,specialText:label};
});
