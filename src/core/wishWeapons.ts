import plan from '@data/weapons/wish-catalog.json';
import type {GearTemplate} from './progression';
import {weaponTypeName} from './relics';
import type {ElementType,WeaponSubType} from './types';

// Collection filters only. Equipping and loot affinity still follow the character's own allowedWeapons.
export const weaponFamilies:Record<string,WeaponSubType[]>={
  刀剑:['short_sword','katana','bludgeon','zanbato','lightsabre'],
  格斗:['knuckle','gauntlet','claw','boxing_glove','tonfa'],
  枪械:['revolver','auto_gun','musket','hand_cannon','bowgun'],
  魔法:['spear','pole','rod','staff','broomstick'],
  圣职:['cross','rosary','totem','scythe','battle_axe'],
  暗夜:['dagger','twin_blade','cane','chakra_weapon'],
  魔枪:['long_lance','halberd','sun_lance','shade_lance'],
  枪剑:['long_sabre','court_blade','maul_blade','flux_blade'],
  弓箭:['harp_bow','pulley_bow','heavy_bow','spirit_bow','lattice_bow'],
  帝国骑士:['anchor'],
};

// Each position is a permanent save ID. A keep entry points at the original
// template, a title supplies a documented counterpart, and null uses the
// standalone collection below. Never insert in the middle of a published row.
export interface WishRecord {
  keep?:string;
  title?:string;
  via?:'guide'|'act4'|'classic'|'thief'|'wiki'|'travel'|'world'|'korea'|'voyage';
  foreign?:string;
  originalLevel?:number;
  otherLevels?:number[];
  code?:number;
  elements?:ElementType[];
}
type Trait='echo'|'element'|'critical'|'yellow'|'empty'|'basic'|'skill'|'wound'|'opening'|'counter'|'status'|'vigor'|'focus';
type Form=readonly [name:string,element:ElementType,trait:Trait,power:number];
const patterns:Record<number,readonly Form[]>={
  45:[['烈日渡口','fire','basic',20],['深潭月影','ice','echo',14],['鸣电之环','light','counter',24]],
  50:[['破晓钟声','light','opening',25],['赤帆号令','fire','skill',19],['寒潮回响','ice','element',36],['夜幕追猎','dark','wound',27]],
  55:[['银月风暴','ice','critical',29],['守夜之誓','dark','status',27],['雷霆信使','light','basic',26],
    ['海底熔炉','fire','echo',18],['逐星航迹','light','focus',24],['幽冥长歌','dark','yellow',21]],
  60:[['流火断浪','fire','counter',31],['海市蜃楼','ice','echo',20],['长夜孤灯','dark','vigor',27]],
  65:[['破阵之雷','light','skill',23]],
  70:[['白夜霜风','ice','element',55],['火山余响','fire','opening',34]],
  75:[['远洋星火','fire','critical',40],['无声裁决','dark','wound',38],['碧海之心','ice','focus',33]],
  80:[['破晓前哨','light','basic',37],['幽港黑潮','dark','status',38]],
  85:[['天际裁决','light','skill',32],['落日余晖','fire','echo',29],['深海猎手','ice','counter',43],['无月航路','dark','wound',45]],
};

// A few historical weapons need a defining behavior of their own. This is the
// single-player interpretation. No online stat strings or art are loaded.
const special:Record<string,readonly [ElementType,Trait,number]>={
  wish_85_1_revolver:['light','empty',5], wish_85_2_revolver:['light','echo',32],
  wish_85_2_zanbato:['fire','yellow',50], wish_85_1_zanbato:['fire','element',85],
  wish_85_1_short_sword:['ice','element',85], wish_85_2_short_sword:['light','skill',34],
  wish_85_1_bludgeon:['dark','element',85], wish_85_1_knuckle:['light','basic',46],
  wish_85_2_knuckle:['light','echo',31], wish_85_1_gauntlet:['dark','vigor',48],
  wish_85_2_broomstick:['ice','echo',31], wish_85_3_chakra_weapon:['fire','element',82],
  wish_85_1_hand_cannon:['light','skill',35], wish_85_1_bowgun:['ice','echo',30],
  wish_85_1_cane:['dark','status',45], wish_85_1_scythe:['dark','skill',34],
  wish_85_1_sun_lance:['ice','wound',44], wish_85_1_shade_lance:['dark','echo',31],
  wish_85_1_pulley_bow:['light','focus',38], wish_85_1_anchor:['ice','opening',44],
};
const elements={ice:'冰',light:'光',fire:'火',dark:'暗'};
const conditions={
  basic:'普通攻击',skill:'非普攻技能',counter:'破招',status:'目标处于异常状态',
  opening:'目标生命高于 70%',wound:'目标生命不高于 40%',vigor:'自身生命不高于 50%',focus:'自身法力至少 50%',
};
interface WeaponAffix {
  element:ElementType;
  secondary?:ElementType;
  trait:Trait;
  power:number;
  base:number;
  design:number;
}
export const wishAffixes=new Map<string,WeaponAffix>();
// Campaign equipment, the skill tree and the slot editor use the same
// affix lookup. An empty hotbar alone does not provide a damage bonus.
export function emptySlotPower(id: string | undefined): number {
  if (!id) return 0;
  if (id === 'm3_epic_balmung_85') return 5;
  const affix = wishAffixes.get(id);
  return affix?.trait === 'empty' ? affix.power : 0;
}
export function emptySlotYellow(power: number, count: number, cap=60): number {
  return Math.min(cap, Math.max(0, count) * power);
}
export const wishReferences=new Map<string,WishRecord>();
export const wishWeapons:GearTemplate[]=[];
function effectText({element,trait,power,base}:WeaponAffix):string {
  switch(trait){
    case 'echo':return '附加 '+power+'% '+elements[element]+'属性伤害';
    case 'element':return elements[element]+'属性强化 +'+power;
    case 'critical':return '额外暴击伤害 +'+power+'%';
    case 'yellow':return '主黄字 +'+power+'%（同类取最高）';
    case 'empty':return '每个有效空槽增加 '+power+'% 主黄字，最多 60%。同类加成取最高值。';
    default:return '伤害 +'+base+'% · '+conditions[trait]+'时提高到 +'+power+'%';
  }
}
const heavy=new Set<WeaponSubType>(['zanbato','bludgeon','gauntlet','hand_cannon','battle_axe','totem','halberd','maul_blade','heavy_bow','anchor']);
const arcane=new Set<WeaponSubType>(['short_sword','knuckle','auto_gun','rod','staff','broomstick','cross','rosary','cane','chakra_weapon','sun_lance','shade_lance','flux_blade','harp_bow','spirit_bow']);
const attackByLevel:Record<number,number>={45:575,50:633,55:698,60:760,65:824,70:888,75:947,80:1004,85:1080};
const rows=plan as Record<WeaponSubType,Record<number,(WishRecord|null)[]>>;
export function wishSlotId(sub:WeaponSubType,level:number,idx:number){
  return rows[sub][level][idx]?.keep??'wish_'+level+'_'+(idx+1)+'_'+sub;
}
for(const sub of Object.keys(rows) as WeaponSubType[]){
  let design=0;
  for(const [key,entries] of Object.entries(rows[sub])){
    const level=Number(key);
    for(const [idx,entry] of entries.entries()){
      const id=wishSlotId(sub,level,idx);
      const stamp=design++;
      if(entry?.title)wishReferences.set(id,entry);
      if(entry?.keep)continue;
      const [series,tint,style,value]=patterns[level][idx];
      const [defaultElement,trait,power]=special[id]??[tint,style,value];
      const [element=defaultElement,secondary]=entry?.elements??[];
      const base=trait in conditions ? Math.round(power*(trait==='basic'||trait==='skill' ? .3 : .46)) : 0;
      const affix={element,secondary,trait,power,base,design:stamp};
      wishAffixes.set(id,affix);
      const attack=attackByLevel[level],bias=heavy.has(sub) ? .09 : arcane.has(sub) ? -.09 : 0;
      const fixed=idx%3===2;
      const name=entry?.title??series+' · '+weaponTypeName(sub);
      wishWeapons.push({
        id,name,slot:'weapon',weaponSubType:sub,rarity:'epic',levelReq:level,innateElement:element,
        physAtk:Math.round(attack*(1+bias-(fixed ? .045 : 0))),magAtk:Math.round(attack*(1-bias-(fixed ? .045 : 0))),
        indepAtk:Math.round(attack*(fixed ? .93 : .78)),str:level+20,critPct:Math.floor(level/9)+(trait==='critical'?5:1),
        specialText:elements[element]+(secondary?'/'+elements[secondary]:'')+'属性 · '+effectText(affix),
      });
    }
  }
}

export function wishDamagePct(a:WeaponAffix,basic:boolean,counter:boolean,afflicted:boolean,enemyHp:number,hp:number,mp:number){
  if(!a.base)return 0;
  let active=false;
  switch(a.trait){
    case 'basic':active=basic;break;
    case 'skill':active=!basic;break;
    case 'counter':active=counter;break;
    case 'status':active=afflicted;break;
    case 'opening':active=enemyHp>.7;break;
    case 'wound':active=enemyHp<=.4;break;
    case 'vigor':active=hp<=.5;break;
    case 'focus':active=mp>=.5;break;
  }
  return active?a.power:a.base;
}
