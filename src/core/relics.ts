import type { ElementType, WeaponDefinition, WeaponSubType } from './types';
import type { GearTemplate } from './progression';

export const extraTypes = {
  cane:['203','手杖'], sun_lance:['262','光枪'], shade_lance:['263','暗矛'],
  long_sabre:['270','长刀'], court_blade:['271','小太刀'], maul_blade:['272','重剑'], flux_blade:['273','源力剑'],
  harp_bow:['310SUN','神弦弓'], pulley_bow:['311','玄机弓'], heavy_bow:['312','强攻弩'], spirit_bow:['313','妖影弓'],
  lattice_bow:['314','嵌合弓'], anchor:['315','枪锚'],
} as const;
const metadata: Partial<Record<WeaponSubType, readonly [string,string]>> = {
  lightsabre:['60','光剑'],katana:['20','太刀'],short_sword:['10','短剑'],zanbato:['40','巨剑'],bludgeon:['30','钝器'],
  rosary:['191','念珠'],chakra_weapon:['205','苦无'],long_lance:['260','长枪'],rod:['182','魔杖'],knuckle:['70','手套'],
  scythe:['193','镰刀'],totem:['192','图腾'],dagger:['200','匕首'],hand_cannon:['160','手炮'],revolver:['130','左轮枪'],
  pole:['181','棍棒'],staff:['183','法杖'],claw:['90','爪'],boxing_glove:['100','拳套'],auto_gun:['140','自动手枪'],
  musket:['150','步枪'],battle_axe:['194','战斧'],cross:['190','十字架'],gauntlet:['80','臂铠'],halberd:['261','战戟'],
  spear:['180','矛'],bowgun:['170','手弩'],twin_blade:['201','双剑'],broomstick:['184','扫把'],tonfa:['120','东方棍'],...extraTypes,
};
export type Trigger='cycle'|'answer'|'pair'|'crest'|'opening'|'lift';
const condition:Record<Trigger,string>={
  cycle:'每三次命中',answer:'普攻留印后 90 帧内技能命中同一目标',pair:'连续两段不同按键命中',
  crest:'多段技能终结命中',opening:'间隔至少 90 帧的首次命中',lift:'Z 键命中',
};
export type Emblem='solar'|'facet'|'thorn'|'tide'|'volt'|'ring'|'petal'|'shadow'|'star'|'frost'|'wing'|'ember';
export interface Relic {
  id:string; name:string; sub:WeaponSubType; level:number; tint:number; element:ElementType; emblem:Emblem;
  trigger:Trigger; bonus:number; width:number; gripX:number; gripY:number; rarity:WeaponDefinition['rarity'];
}
function piece(id:string,name:string,sub:WeaponSubType,level:number,tint:number,element:ElementType,emblem:Emblem,
  trigger:Trigger,bonus:number,width:number,gripX:number,gripY=.5,rarity:WeaponDefinition['rarity']='epic'):Relic {
  return {id:'relic_'+id,name,sub,level,tint,element,emblem,trigger,bonus,width,gripX,gripY,rarity};
}

// Each row also selects the corresponding cell on the five original equipment sheets.
export const relics: Relic[] = [
  piece('heliograph','日珥 · 焚昼','lightsabre',50,0xff932f,'fire','solar','cycle',44,117,.135),
  piece('carillon','千钟白昼','lightsabre',55,0xffecb7,'light','facet','answer',54,110,.135),
  piece('forked_sky','分天脊','lightsabre',50,0xf547ba,'dark','thorn','pair',24,119,.162),
  piece('blue_wake','泪冠 · 霞潮','lightsabre',80,0xff932f,'ice','tide','opening',48,109,.14),
  piece('refraction','折镜 · 破障','lightsabre',50,0x97f59e,'light','facet','crest',30,114,.13),
  piece('bequest','遗春','lightsabre',65,0x80e29c,'light','petal','lift',26,115,.13,.51,'unique'),
  piece('thunder_rim','雷轮 · 断弦','lightsabre',85,0xffd447,'light','volt','cycle',51,109,.12),
  piece('cinder','夜燃 · 残魂','katana',80,0xe172ef,'dark','shadow','answer',56,116,.164,.55),
  piece('vermilion','朱砂十字','katana',45,0xff593e,'fire','ember','pair',25,105,.14),
  piece('plum','白梅观心','katana',85,0xd1ddff,'ice','petal','opening',55,125,.14,.35),
  piece('red_reef','赤脊断礁','katana',55,0xf55352,'fire','thorn','crest',36,115,.16,.51),
  piece('dusk','明灭逐影','katana',80,0xfaabfc,'dark','wing','lift',38,119,.15),
  piece('lunette','月盈 · 星屑','katana',50,0xa8baff,'ice','tide','cycle',39,114,.165),
  piece('kiln','西陲五焰','short_sword',55,0xffaf39,'fire','ember','answer',49,76,.155,.57),
  piece('meridian','七宿定盘','zanbato',55,0xffdb78,'light','star','cycle',53,134,.14),
  piece('verdigris','龙纹岔路','zanbato',50,0x8de8b4,'light','wing','opening',57,131,.145,.53),
  piece('sunken_slab','沉星 · 巨阙','zanbato',85,0xffb177,'fire','ring','crest',43,142,.137),
  piece('sunken_shard','沉星 · 寸芒','short_sword',85,0x8debd8,'dark','ring','pair',33,78,.145),
  piece('dynamo','双轮鸣电','bludgeon',55,0xffca39,'light','volt','lift',41,107,.24),
  piece('lapis','逐月琉璃','rosary',55,0x6fafff,'light','star','answer',43,43,.4,.14),
  piece('inktip','墨羽飞尖','chakra_weapon',60,0xb891ef,'dark','wing','pair',27,63,.25),
  piece('iceflag','霜旗一闪','long_lance',60,0x7cd2ff,'ice','frost','opening',47,142,.26,.38),
  piece('grin','弯月猫铃','rod',55,0xc560ec,'dark','shadow','cycle',46,76,.245),
  piece('greenhand','莲芯护手','knuckle',55,0x7bf6bb,'light','petal','lift',33,36,.38,.55),
  piece('soul_hook','苍骨月镰','scythe',55,0xb6eddf,'dark','shadow','crest',36,114,.21),
  piece('reef','石晶潮柱','totem',45,0x9ada6e,'light','facet','opening',52,96,.06,.53),
  piece('sunsting','疾晖','dagger',55,0xffec9a,'light','solar','pair',27,55,.15,.37),
  piece('basalt','地火回响','hand_cannon',45,0xff9238,'fire','ember','cycle',50,86,.18,.415),
  piece('sundown','余晖骑行','revolver',55,0xffc377,'fire','solar','answer',44,57,.18,.66),
  piece('red_staff','随心朱棍','pole',50,0xff7460,'fire','ring','lift',42,119,.24),
  piece('quill','缄言金羽','staff',55,0xffdf96,'light','wing','crest',33,120,.24,.54),
  piece('talon','忘川三爪','claw',60,0xc4d8fe,'ice','thorn','cycle',42,55,.24),
  piece('regent','王冠野望','cane',55,0xc47ae1,'dark','shadow','answer',52,95,.2),
  piece('roar','赤狮拳衣','boxing_glove',55,0xff7356,'fire','ember','pair',27,35,.31),
  piece('glint','镜闪','auto_gun',55,0x91e7ff,'light','facet','cycle',35,43,.19,.68),
  piece('bone_key','白骨舞钥','revolver',50,0xeeccac,'dark','shadow','lift',30,61,.23,.58,'unique'),
  piece('jade_scope','潜鳞远镜','musket',45,0x7edebf,'ice','tide','opening',52,95,.19),
  piece('brass_ox','金牛齿轮','battle_axe',50,0xffaf55,'fire','ring','crest',44,107,.23),
  piece('quartz_cross','晶誓十字','cross',55,0xffe1a6,'light','solar','answer',41,96,.21),
  piece('iron_fist','铜狮荣章','gauntlet',60,0xff945c,'fire','facet','opening',54,48,.33),
  piece('red_crest','赤骨长锋','halberd',60,0xed6764,'dark','thorn','crest',41,139,.26),
  piece('drake','赤龙守契','spear',50,0xfd7450,'fire','wing','pair',30,138,.25,.585),
  piece('arc','鸣弦闪弧','bowgun',45,0x7ab6ff,'light','volt','cycle',42,74,.16),
  piece('swift','银翼双流','twin_blade',50,0x92d9ff,'ice','wing','pair',28,67,.17,.64),
  piece('chalk','虹色涂鸦','broomstick',55,0xfa99db,'light','petal','answer',56,109,.24),
  piece('jade_hook','青龙幻拐','tonfa',45,0x84eeb1,'ice','tide','lift',38,67,.19,.69),
  piece('sun_rush','昼海穿光','sun_lance',55,0xaaf9bf,'light','solar','pair',27,136,.22),
  piece('night_rush','夜汐回锋','shade_lance',55,0xb288e1,'dark','shadow','cycle',47,133,.19),
  piece('swell','涌浪长刃','long_sabre',55,0x8dc9f2,'ice','tide','crest',35,123,.17,.395),
  piece('rose','玫铜小刃','court_blade',55,0xf19887,'fire','petal','pair',29,73,.19),
  piece('breaker','破堤重刃','maul_blade',55,0xeb995b,'fire','ember','opening',54,137,.18),
  piece('generator','环流源刃','flux_blade',55,0x80f3f2,'light','ring','answer',48,103,.14),
  piece('lyre','潮音七弦','harp_bow',55,0xffdb7a,'light','star','lift',35,89,.27,.69),
  piece('pulley','绞盘巡风','pulley_bow',55,0xff8564,'fire','volt','cycle',43,97,.115,.60),
  piece('windlass','裂石重弩','heavy_bow',55,0xffbc69,'fire','facet','opening',53,97,.22),
  piece('orchid','紫翎影弓','spirit_bow',55,0xd49cee,'dark','wing','pair',27,93,.48,.23),
  piece('magnet','蓝磁嵌弓','lattice_bow',55,0x7eb5ff,'ice','frost','answer',50,98,.22,.65),
  piece('moor','锁港巨锚','anchor',55,0xe6ba7b,'ice','ring','crest',41,121,.24),
];
export const relicById = new Map(relics.map(w=>[w.id,w]));
export const relicTypes=Object.keys(metadata) as WeaponSubType[];
export const weaponTypeName=(sub:WeaponSubType)=>metadata[sub]![1];
export const relicName = (item:Relic)=>metadata[item.sub]![1];
export function relicWeapon(item:Relic):WeaponDefinition {
  const [weaponTypeCode,weaponSubTypeCn]=metadata[item.sub]!;
  const heavy=['zanbato','maul_blade','gauntlet','hand_cannon','anchor','battle_axe','bludgeon','totem','heavy_bow'].includes(item.sub);
  const magic=['lightsabre','rod','staff','cross','cane','rosary','broomstick','harp_bow','flux_blade'].includes(item.sub);
  const scale=Math.round((item.level*10.5+120)*(item.rarity==='unique'?.85:1));
  const tint='#'+item.tint.toString(16).padStart(6,'0');
  return {
    id:item.id,name:item.name,canonicalItemId:null,canonicalMappingMode:'original',weaponTypeCode,weaponSubTypeCn,
    weaponSubType:item.sub,rarity:item.rarity,levelReq:item.level,
    baseStats:{physAtk:Math.round(scale*(heavy?1.13:magic?.91:1)),magAtk:Math.round(scale*(magic?1.13:heavy?.83:.96)),
      indepAtk:Math.round(scale*.79),str:Math.round(scale*.078),int:Math.round(scale*.079),physCritPct:5,magCritPct:5},
    speedTierCn:heavy?'缓慢':magic?'普通':'快速',attackSpeedPct:heavy?-5:magic?2:7,castSpeedPct:magic?8:0,
    physCdPct:0,magCdPct:0,physMpPct:0,magMpPct:0,baseHitstopTicks:heavy?8:magic?4:5,
    hitstunBonusPct:heavy?6:0,poiseFactor:heavy?1.2:1,yRangeBonusPct:0,innateElement:item.element,
    requiresLightsabreMastery:item.sub==='lightsabre',modifiers:{},
    visual:{style:item.emblem,bladeColor:tint,hiltColor:'#b79265',trailColor:tint,lengthPx:item.width},
    summary:condition[item.trigger]+'，触发「'+item.name+'」追加本段主伤害的 '+item.bonus+'%。'+
      (item.id==='relic_red_reef'?'其他命中对已出血目标追加 30%，同段只结算一次。':''),
  };
}

export const relicWeapons = relics.map(relicWeapon);
export function toGear(w:WeaponDefinition):GearTemplate {
  return {id:w.id,name:w.name,slot:'weapon',weaponSubType:w.weaponSubType,rarity:w.rarity,levelReq:w.levelReq,
    physAtk:w.baseStats.physAtk,magAtk:w.baseStats.magAtk,indepAtk:w.baseStats.indepAtk,str:w.baseStats.str,
    critPct:w.baseStats.physCritPct,innateElement:w.innateElement,specialText:w.summary};
}

/** Counts primary contacts only. A new weapon, target reset or room starts a new chain. */
export class RelicChain {
  private tick = -Infinity;
  private count = 0;
  private slot = '';
  private target = -1;
  private weapon = '';
  clear() {this.tick=-Infinity;this.count=0;this.slot='';this.target=-1;this.weapon='';}
  contact(id:string,slot:string,target:number,tick:number,finalMulti:boolean,bleeding=false) {
    const item=relicById.get(id);
    if(!item)return;
    if(this.weapon!==id){this.clear();this.weapon=id;}
    const elapsed=tick-this.tick;
    if(item.id==='relic_red_reef'&&bleeding&&!finalMulti){
      return {effect:'relic_echo' as const,ratio:.3,label:'赤脊 · 出血追击'};
    }
    let trigger=false;
    switch(item.trigger){
      case 'cycle':
        this.count=(this.count+1)%3;trigger=this.count===0;break;
      case 'answer':
        if(slot==='X'){this.target=target;this.tick=tick;}
        else if(this.target===target && elapsed<=90){trigger=true;this.target=-1;}
        break;
      case 'pair':
        trigger=!!this.slot && this.slot!==slot && elapsed<=120;
        this.slot=trigger?'':slot;this.tick=tick;break;
      case 'crest':trigger=finalMulti;break;
      case 'opening':trigger=elapsed>=90;this.tick=tick;break;
      case 'lift':trigger=slot==='Z';break;
    }
    if(trigger)return {effect:'relic_echo' as const,ratio:item.bonus/100,label:item.name};
  }
}
