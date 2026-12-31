import {newAvarice,giantGear} from './antonEquipment';
import {newEpicPieces} from './epicSets';
import workshop from '@data/items/harbor-workshop.json';
import type { ExtendedGearSlot, GearTemplate, OwnedGearInstance } from './progression';

// Each item belongs to one slot for its lifetime, including after a trip through the vault.
const slots = new Map<string,ExtendedGearSlot>([
  ['m1_acc_bone_ring_proto','ring'], ['m2_acc_halgi_bone_ring_40','ring'],
  ['m2_acc_screaming_necklace_55','necklace'], ['m2_epic_executioner_ring_55','necklace'],
  ['m3_epic_refined_ring_85','ring'], ['m4_avarice_ring_85','ring'],
]);
for (const g of [...newEpicPieces,...newAvarice,...giantGear]) slots.set(g.id,g.subSlot!);
for (const g of workshop.gearPool) if (g.subSlot) slots.set(g.id,g.subSlot as ExtendedGearSlot);

type Piece = [ExtendedGearSlot, string, number, number, number];
const gear:GearTemplate[] = [];
export const expeditionIcons = new Map<string,string>();
// Keep the original template IDs and effects. The new sheet matches each set and slot.
for(const [id,icon] of Object.entries({
  m3_epic_magic_cataclysm_85:'clock_top',m3_epic_natural_guardian_85:'storm_top',
  m3_epic_dark_gothic_85:'moon_top',m3_epic_tactical_lord_85:'banner_top',
  m3_epic_ice_princess_85:'frost_bracelet',m3_epic_refined_ring_85:'chaos_ring',
  m4_avarice_bracelet_85:'avarice_bracelet',m4_avarice_ring_85:'avarice_ring',
}))expeditionIcons.set(id,'tide85_'+icon);
const travelArmor=new Set<ExtendedGearSlot>(['bottom','shoulder','belt','shoes']);
function collection(level:number, title:string, pieces:Piece[]) {
  for (const [subSlot,name,hpBonus,attack,critPct] of pieces) {
    const id = 'trail_' + level + '_' + subSlot;
    const armor = travelArmor.has(subSlot);
    gear.push({
      id, subSlot, name:title+' · '+name, slot:armor?'armor':'accessory',
      armorMaterial:armor ? (level===45?'leather':'light') : undefined,
      levelReq:level, rarity:level===45?'rare':'legendary', str:Math.round(level/3),
      physAtk:attack, magAtk:attack, indepAtk:attack, critPct, innateElement:null, hpBonus,
      specialText:'生命 +'+hpBonus+' · 三攻 +'+attack+' · 暴击 +'+critPct+'%',
    });
    slots.set(id,subSlot);
  }
}
collection(45,'驿道',[
  ['bottom','蜡皮长裤',360,5,1],
  ['shoulder','迎风护肩',180,14,2],
  ['belt','铜扣束带',320,8,1],
  ['shoes','巡街短靴',215,12,1],
  ['bracelet','琥珀护腕',155,18,1],
  ['necklace','风向坠饰',130,22,1],
  ['ring','旅人印戒',110,18,2],
]);
collection(75,'星港',[
  ['bottom','冰绸战裤',640,10,1],
  ['shoulder','叠甲披肩',350,26,3],
  ['belt','合金护带',510,15,2],
  ['shoes','踏雪行靴',430,18,2],
  ['bracelet','船长手环',280,35,2],
  ['necklace','潮汐水晶',240,42,1],
  ['ring','领航戒指',180,34,3],
  ['subEquip','远航罗盘',370,28,1],
  ['magicStone','折光晶核',180,32,2],
  ['earring','碎星耳坠',140,23,3],
]);
// Two optional special-slot sets, using the existing workshop and loot rules.
collection(78,'守灯',[
  ['subEquip','系泊锚',890,9,0],
  ['magicStone','琥珀夜灯',745,13,0],
  ['earring','救生哨',610,15,1],
]);
collection(80,'逐浪',[
  ['subEquip','测风旗',70,52,1],
  ['magicStone','雷纹晶核',60,61,0],
  ['earring','飞沫耳环',50,17,5],
]);
export const isNewTrailPiece=(id:string)=>id.startsWith('trail_78_') || id.startsWith('trail_80_');
export const expeditionGear = gear;

// Field equipment is not a workshop purchase. Register its permanent slot
// alongside the existing expedition sets for vault restores.
const outfits: [number,string,GearTemplate['rarity'],NonNullable<GearTemplate['armorMaterial']>][] = [
  [1,'林地学徒','common','cloth'], [2,'山溪守望','rare','light'], [3,'渡口巡林','uncommon','leather'],
  [8,'青藤猎手','rare','leather'], [12,'雷木之誓','unique','plate'], [17,'夜路斥候','uncommon','heavy'],
  [20,'云阶卫士','rare','plate'], [26,'星辉折镜','unique','cloth'], [32,'鲸脊守备','rare','heavy'],
  [38,'沉海圣歌','unique','light'], [43,'地火余烬','epic','heavy'], [48,'幽岩旅团','legendary','leather'],
  [52,'雪原行者','rare','light'], [55,'白夜极光','unique','cloth'], [60,'暮色烽烟','legendary','plate'],
  [65,'赤铜防线','epic','plate'], [68,'雾港列兵','rare','leather'], [72,'远洋领航','unique','heavy'],
  [80,'时砂之轮','legendary','light'], [85,'熔心巡卫','unique','leather'],
];
const outfitSlots: [ExtendedGearSlot,string,number,number][] = [
  ['top','战衣',8,.14],
  ['bottom','护腿',7,.15],
  ['shoulder','肩甲',4,.32],
  ['belt','腰带',6,.18],
  ['shoes','战靴',5,.23],
  ['bracelet','手镯',3,.36],
  ['necklace','吊坠',2,.46],
  ['ring','指环',2,.38],
  ['subEquip','护符',4,.35],
  ['magicStone','晶石',2,.44],
  ['earring','耳饰',2,.4],
];
const quality={common:.55,uncommon:.72,rare:.87,unique:1,legendary:1.18,epic:1.34};
export const previousOutfits:GearTemplate[]=outfits.flatMap(([levelReq,prefix,rarity,material])=>
  outfitSlots.slice(0,levelReq<17?8:11).map(([subSlot,label,hpRate,attackRate],i):GearTemplate=>{
    const id='outfit_'+levelReq+'_'+subSlot;
    slots.set(id,subSlot);
    const budget=(levelReq+3)*quality[rarity];
    const attack=Math.round(budget*attackRate), hpBonus=Math.round(budget*hpRate);
    const critPct=Number(budget>=10 && i%3===1)+Number(budget>=42 && i>=5);
    return {id,name:prefix+' · '+label,slot:i<5?'armor':'accessory',subSlot,levelReq,rarity,
      armorMaterial:i<5?material:undefined,str:Math.round(budget*.34),
      physAtk:attack,magAtk:attack,indepAtk:attack,hpBonus,critPct,innateElement:null,
      specialText:'生命 +'+hpBonus+' · 三攻 +'+attack+(critPct?' · 暴击 +'+critPct+'%':'')};
  }));

// Scale the same slots on the same budget as their named counterparts. Previously
// chest armour at Lv.60 had less attack, HP and STR than a Lv.12 rare chest.
export const fieldOutfits:GearTemplate[]=previousOutfits.map(g=>{
  const slot=gearSlot(g), body=slot==='top', band=quality[g.rarity],level=g.levelReq;
  if(level<8)return g;
  const power=(level+4)*band;
  const scale=body ? 1.02 : slot==='bottom' ? .26 : slot==='belt' ? .30 :
    slot==='shoes' ? .34 : slot==='shoulder' ? .38 : g.slot==='accessory' ? .51 : .3;

  const attack=Math.max(g.physAtk,Math.round(power*scale));
  const indepAtk=Math.round(attack*(body?1.5:1.1));
  const str=Math.round(power*(body ? 1.3 : slot==='bottom'||slot==='belt' ? .43 : .46));
  const hpBonus=body?Math.round(power*24):Math.round((g.hpBonus??0)*1.08);
  const critPct=body?Math.round(power*.094):Math.max(g.critPct,Math.floor(power/(g.slot==='armor'?44:31)));
  return {...g,physAtk:attack,magAtk:attack,indepAtk,str,critPct,hpBonus,
    specialText:'生命 +'+hpBonus+' · 物魔攻 +'+attack+' · 独立 +'+indepAtk+(critPct?' · 暴击 +'+critPct+'%':'')};
});

export const honors = [
  ['title','穿林者','gf_shadow_thunderland',18],
  ['creature','潮汐灵狐','beh_second_spine',40],
  ['aura','雪山极光','snow_skasa_lair',50],
  ['avatar','领航官礼服','ps_grandine',85],
] as const;
// Keep the saved base rolls unchanged. Old and new copies read the same worn bonus by template ID.
export const honorStats:Readonly<Record<string,{str?:number;crit?:number;hp?:number;attack?:number;element?:number}>> = {
  honor_title:{str:25,crit:2},
  honor_creature:{attack:24,hp:300},
  honor_aura:{element:12},
  honor_avatar:{str:50,hp:500},
};
export function honorEffect(id:string) {
  const b=honorStats[id];
  if(!b)return '';
  return [b.str && '力量 / 智力 +'+b.str,b.crit && '暴击 +'+b.crit+'%',b.attack && '三攻 +'+b.attack,
    b.hp && '生命 +'+b.hp,b.element && '全属性强化 +'+b.element].filter(Boolean).join(' · ');
}
export const honorGear: GearTemplate[] = honors.map(([subSlot,name,dungeonId,levelReq]) => {
  const id='honor_'+subSlot;
  slots.set(id,subSlot);
  return {
    id,name,slot:'accessory',subSlot,levelReq,rarity:'unique',innateElement:null,
    physAtk:0,magAtk:0,indepAtk:0,str:0,critPct:0,specialText:honorEffect(id),
    dropSource:{kind:'honor',dungeonId},
  };
});

export function gearSlot(item: Pick<OwnedGearInstance,'templateId'|'slot'> | Pick<GearTemplate,'id'|'slot'>): ExtendedGearSlot {
  const id = 'templateId' in item ? item.templateId : item.id;
  return slots.get(id) ?? (item.slot === 'weapon' ? 'weapon' : item.slot === 'armor' ? 'top' : 'bracelet');
}
