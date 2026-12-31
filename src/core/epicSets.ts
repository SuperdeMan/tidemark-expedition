import type { ExtendedGearSlot as Slot, GearTemplate, OwnedGearInstance, PlayerCampaignProfile } from './progression';
import type { ArmorMaterial } from './types';

const armorSlots=['top','bottom','shoulder','belt','shoes'] as const;
export const armorSetKeys=['clock','storm','moon','banner','forge','blood','web','astral','tempest','shade','stride','crown'] as const;
export type ArmorSetKey=typeof armorSetKeys[number];
const armorNames=['上衣','长裤','护肩','腰带','战靴'];
type Effect='hp'|'crit'|'skill'|'guard'|'cooldown'|'ice'|'element'|'critDamage'|'blood'|'web'|'mana';
type Bonus={stat:Effect;value:number;label:string};
type Series={key:ArmorSetKey|'shell'|'helm'|'frost'|'chaos';name:string;slots:readonly Slot[];ids:string[];first:Bonus;full:Bonus;material?:ArmorMaterial};
export const conditionalBonus=12;
const bonus=(stat:Effect,value:number):Bonus=>({stat,value,label:{
  hp:'生命 +'+value,crit:'暴击 +'+value+'%',skill:'非普攻技能伤害 +'+value+'%',
  guard:'敌方直接攻击减伤 +'+value+'%',cooldown:'技能冷却 −'+value+'%',
  ice:'冰属性强化 +'+value,element:'全属性强化 +'+value,critDamage:'额外暴击伤害 +'+value+'%',
  blood:`伤害 +${value}%，生命不高于一半时提高到 ${value+conditionalBonus}%`,
  web:`伤害 +${value}%，对异常目标提高到 ${value+conditionalBonus}%`,
  mana:`伤害 +${value}%，法力至少一半时提高到 ${value+conditionalBonus}%`,
}[stat]});

export const epicSets:Series[]=[];
export const newEpicPieces:GearTemplate[]=[];
function series(key:Series['key'],name:string,slots:readonly Slot[],names:string[],first:Bonus,full:Bonus,
  original?:Partial<Record<Slot,string>>,material?:ArmorMaterial){
  const ids=slots.map((slot,i)=>{
    // Core pieces keep their saved identity, independent effects and slot.
    if(original?.[slot])return original[slot];
    const id='tide85_'+key+'_'+slot;
    const piece=names[i];
    const attack=material?[130,23,40,31,36][i]:[50,57,51][i];
    const chest=slot==='top';
    newEpicPieces.push({
      id,subSlot:slot,slot:material?'armor':'accessory',armorMaterial:material,name:name+' · '+piece,
      rarity:'epic',levelReq:85,physAtk:attack,magAtk:attack,indepAtk:chest?195:attack,str:chest?155:material?36:42,
      critPct:chest?11:material?2:3,hpBonus:material?[3600,780,485,690,520][i]:[460,320,380][i],
      innateElement:null,specialText:name+' · '+(chest&&key==='forge'?'上衣附加 10% 伤害，':'')+
        (slots.length===5?'3':'2')+' 件 '+first.label+'，'+slots.length+' 件追加 '+full.label,
    });
    return id;
  });
  epicSets.push({key,name,slots,ids,first,full,material});
}
series('clock','疾战回路',armorSlots,armorNames,bonus('crit',3),bonus('skill',9),{top:'m3_epic_magic_cataclysm_85'},'plate');
series('storm','四象天灾',armorSlots,armorNames,bonus('hp',650),bonus('skill',10),{top:'m3_epic_natural_guardian_85'},'light');
series('moon','夜幕长歌',armorSlots,armorNames,bonus('crit',4),bonus('cooldown',8),{top:'m3_epic_dark_gothic_85'},'cloth');
series('banner','哨阵统领',armorSlots,armorNames,bonus('hp',1050),bonus('guard',10),{top:'m3_epic_tactical_lord_85'},'leather');
series('forge','熔炉铁卫',armorSlots,['铸铁胸甲','覆板护腿','炉心肩甲','钢扣腰带','踏火重靴'],
  bonus('guard',15),bonus('skill',35),undefined,'heavy');
series('shell','潮汐回声',['bracelet','necklace','ring'],['贝光手镯','听潮项链','凝露戒指'],bonus('crit',3),bonus('skill',7));
series('helm','星舵航标',['subEquip','magicStone','earring'],['航向罗盘','锚星仪','归帆耳坠'],bonus('hp',600),bonus('cooldown',7));
// Additional choices follow the standalone 3/5 and 2/3 thresholds.
const previousCount=newEpicPieces.length;
series('blood','赤誓同袍',armorSlots,['赤誓胸甲','浴血腿甲','獠牙护肩','血契束带','踏战长靴'],
  bonus('hp',1800),bonus('blood',26),undefined,'heavy');
series('web','织毒者',armorSlots,['蛛网胸甲','暗织护腿','毒晶肩甲','银丝束带','潜猎钢靴'],
  bonus('crit',8),bonus('web',25),undefined,'heavy');
series('astral','碎星秘仪',armorSlots,['星流长袍','星海长裤','辉星披肩','金星束带','流光短靴'],
  bonus('cooldown',8),bonus('mana',20),undefined,'cloth');
series('tempest','雷劫',armorSlots,['风眼法袍','卷云长裤','逐风披肩','风涡腰带','踏云长靴'],
  bonus('guard',8),bonus('element',78),undefined,'cloth');
series('shade','伏影诀',armorSlots,['夜行皮甲','暗影皮裤','刃影护肩','伏击腰带','无声长靴'],
  bonus('crit',12),bonus('critDamage',42),undefined,'leather');
series('stride','凌空射手',armorSlots,['疾风轻甲','飞轮护腿','竞速护肩','破阵腰带','翼轮战靴'],
  bonus('cooldown',14),bonus('skill',25),undefined,'light');
series('crown','狮旗近卫',armorSlots,['狮心胸甲','禁卫护腿','狮王护肩','王权腰甲','凯旋重靴'],
  bonus('guard',21),bonus('skill',28),undefined,'plate');
const jewelry=['bracelet','necklace','ring'] as const;
series('frost','霜原童谣',jewelry,['霜语手镯','雪花项链','冰晶戒指'],bonus('ice',28),bonus('skill',7),
  {bracelet:'m3_epic_ice_princess_85'});
series('chaos','棱界心核',jewelry,['棱界破阵手镯','棱界混沌项链','棱界遗忘戒指'],bonus('crit',5),bonus('cooldown',8),
  {ring:'m3_epic_refined_ring_85'});
export const expandedSetPieceIds=new Set(newEpicPieces.slice(previousCount).map(g=>g.id));
export const epicSetByPiece=new Map(epicSets.flatMap(set=>set.ids.map(id=>[id,set] as const)));
export function epicSetBonuses(
  p: Pick<PlayerCampaignProfile, 'extendedEquipped'> & { equipped?: PlayerCampaignProfile['equipped'] },
  candidate?: OwnedGearInstance,
  slot?: Slot,
) {
  const totals:Record<Effect,number>={crit:0,hp:0,skill:0,guard:0,cooldown:0,ice:0,element:0,critDamage:0,blood:0,web:0,mana:0};
  const labels:string[]=[];
  const replacing=candidate && epicSetByPiece.get(candidate.templateId);
  const position=slot ?? (replacing?replacing.slots[replacing.ids.indexOf(candidate!.templateId)]:candidate?.subSlot);
  const counts=epicSets.map(set=>{
    const seen=new Set<string>();
    const count=set.slots.filter((s,i)=>{
      const piece=s===position?candidate:(p.extendedEquipped?.[s] ?? (s==='top'?p.equipped?.armor:s==='bracelet'?p.equipped?.accessory:undefined));
      if(!piece || seen.has(piece.uid) || piece.templateId!==set.ids[i])return false;
      seen.add(piece.uid);
      return true;
    }).length;
    const active:Bonus[]=[];
    if(count>=Math.ceil(set.ids.length/2))active.push(set.first);
    if(count===set.ids.length)active.push(set.full);
    for(const b of active)totals[b.stat]+=b.value;
    if(active.length)labels.push(set.name+' '+count+'/'+set.ids.length+' · '+active.map(b=>b.label).join('、'));
    return count;
  });
  return {...totals,counts,labels};
}

export const SET_EXCHANGE={souls:20,gold:120000};
export function setExchangeReason(p:PlayerCampaignProfile,item:GearTemplate){
  if(!epicSetByPiece.has(item.id)||item.dropSource||item.rarity!=='epic')return '该物品不属于可兑换套装';
  if(p.level<85)return '需要 Lv.85';
  if((p.materials.uniqueSouls??0)<SET_EXCHANGE.souls)return '神器灵魂不足';
  if(p.materials.gold<SET_EXCHANGE.gold)return '金币不足';
}
