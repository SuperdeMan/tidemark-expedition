import { JOB_LABELS_CN } from './jobNames';
import { caption, gearDescription } from '@core/displayNames';
import {gearSlot} from '@core/expeditionGear';
import {armorLabels,canChangeMaterial,elementLabels,equipmentSeries,hasSignature,masteryText,weaponMastery} from '@core/gearInsights';
import {EXTENDED_SLOT_LABELS_CN,fitsJobWeapon,type GearTemplate,type OwnedGearInstance as Item,
  type PlayerCampaignProfile as Profile} from '@core/progression';
import {weaponTypeName} from '@core/relics';
import {gearEffect} from '@core/weaponAttack';
import {gearLabel} from './gearTitles';
import {gearNameMatches,weaponSearchKey,isWeaponTypeQuery} from './weaponReference';

export type AnyGear=GearTemplate|Item;
export const template=(g:AnyGear)=>'templateId' in g?g.templateId:g.id;
export const partName=(g:AnyGear)=>EXTENDED_SLOT_LABELS_CN[gearSlot(g)].split(' ')[0];
export const itemKind=(g:AnyGear)=>g.weaponSubType?weaponTypeName(g.weaponSubType):
  [g.armorMaterial && armorLabels[g.armorMaterial],partName(g)].filter(Boolean).join(' · ');
export const num=(n:number)=>n.toLocaleString('zh-CN',{maximumFractionDigits:4});
export const signed=(n:number)=>(n>0?'+':'')+num(n);
export const deltaText=(v:number,unit='')=>v===0?'持平':(v>0?'↑ ':'↓ ')+signed(v)+unit;
export const changeClass=(v:number)=>v===0?'gear-equal':v>0?'gear-gain':'gear-loss';

// Explain the single piece first. Thresholds belong to the set panel, not to the item alone.
const effects:Readonly<Record<string,string>>={
  m1_wpn_iron_katana:'入门太刀，适合练习基础连击。',
  m1_wpn_shauta_zanbato:'巨剑基础命中停顿 9 刻，削韧倍率 ×1.2。',
  m1_wpn_guis_frost_lightsabre:'冰属性光剑。普通攻击的命中停顿为 3 刻。',
  m1_wpn_blazing_sun_katana:'火属性攻击，附加 12% 火属性白字。',
  m2_wpn_twin_dragon_50:'暗属性攻击，附加 15% 暗属性白字。',
  m2_wpn_meteor_katana_50:'附加 12% 火属性白字。命中有概率召来陨石并灼烧敌人。',
  m2_wpn_sky_lightsabre:'光属性光剑。普通攻击的命中停顿为 3 刻。',
  m5_wpn_starter_dagger_18:'背击伤害 +10%。',
  m3_epic_battle_axe_85:'命中时附加 22% 火属性白字。',
  m4_giant_necklace_85:'全属性强化 +18。',
  m4_avarice_base_bracelet_85:'额外暴伤 +15%。',
  m4_avarice_necklace_85:'附加 18% 白字，继承主击属性。',
  m4_avarice_base_necklace_85:'附加 9% 白字，继承主击属性。',
  m4_avarice_base_ring_85:'附加 12% 白字，技能冷却缩减 5%。',
  m4_avarice_base_magicStone_85:'全属性强化 +25。',
  m4_avarice_magicStone_85:'全属性强化 +45。',
  m4_master_stone_85:'侧重三攻和力智，不增加全属性强化。',
  m1_acc_bone_ring_proto:'破招时基础攻击 +35%，同类只取最高。',
  m2_acc_halgi_bone_ring_40:'破招时基础攻击 +40%，同类只取最高。',
  m2_arm_borodin_plate_50:'全属性强化 +15。',
  m2_acc_screaming_necklace_55:'全属性强化 +16，主黄字 +10%，同类只取最高。',
  m2_epic_shadow_armor_55:'主黄字 +18%，同类只取最高。暴击已计入基础属性。',
  m2_epic_executioner_ring_55:'破招增伤 +22%。未破招且目标生命不高于 30% 时伤害 +22%，两者不叠加。',
  m2_epic_bates_glove_55:'命中时附加 18% 火属性白字。',
  m2_epic_ranger_fate_55:'命中时附加 22% 白字，继承主击属性。',
  m2_epic_forbidden_staff_55:'命中时附加 16% 光属性白字。',
  m2_epic_heavenly_totem_55:'命中时附加 20% 光属性白字。',
  m3_epic_natural_guardian_85:'全属性强化 +48。命中时有 10% 概率触发落雷，单件冷却 2 秒。',
  m3_epic_magic_cataclysm_85:'技能冷却缩减 8%。基础精通倍率来自同套护肩。',
  tide85_clock_shoulder:'基础精通类招式伤害 ×2.5。护肩单穿即可生效。',
  m3_epic_tactical_lord_85:'自身附加 9% 白字。五件齐全时改为 45%，不叠加。',
  m2_epic_elenoire_50:'附加主伤害 30% 的白字，继承主击属性。',
  m3_epic_great_elenoire_85:'附加主伤害 30% 的白字。主击选中光属性且暴击时，额外暴伤 +25%。',
  m3_epic_ice_princess_85:'冰强 +112，附加 18% 冰属性白字。破招时基础攻击 +18%。',
  m3_epic_refined_ring_85:'技能冷却缩减 15%，破招增伤 +25%。施放非觉醒技能时有 5% 概率重置冷却最长的一觉或二觉，内置冷却 30 秒。',
  m3_epic_hand_cannon_85:caption("火强、光强各 +26，附加 20% 火白字。重炮手的重火器技能攻击力 +28%。"),
  m3_leg_liberation_katana_85:'附加主伤害 16% 的白字，继承主击属性。',
  m3_leg_gracia_armor_80:'光强 +85，附加 6% 光属性白字。',
  m5_epic_chakra_85:caption("火强 +60，附加 30% 火白字。六印轮转后 5 秒内，下一次结印技能冷却时间 ×0.8。"),
  m5_epic_twin_blade_85:'命中时附加 28% 暗属性白字。',
  m5_epic_halberd_85:'命中时附加 32% 火属性白字。',
  m4_avarice_bracelet_85:'全属性强化 +22，额外暴伤 +30%。',
  m4_avarice_ring_85:'附加 25% 白字，技能冷却缩减 10%。',
  tide85_forge_top:'附加 10% 白字，继承主击属性。',
};
const storm:Record<string,string>={bottom:'暴雪',shoulder:'火焰',belt:'暗蚀',shoes:'狂风'};
export function itemEffect(g:AnyGear) {
  const id=template(g);
  if(id==='m2_wpn_behemoth_staff')return gearDescription(g);
  if(effects[id])return effects[id];
  const group=equipmentSeries(id);
  if(group?.key==='moon')return '暗抗 +30。穿戴任意幽魂部件时，暗抗等量转为暗强，最多 +220。';
  if(group?.key==='storm')return '命中时有 10% 概率触发'+storm[gearSlot(g)]+'，单件冷却 2 秒。';
  if(group && (id.startsWith('tide85_')||id.startsWith('trail_')||id.startsWith('m4_giant_')))return '';
  if(id.startsWith('m4_savior_'))return '技能攻击力 +35%。魔能充满后可解放，再乘算 +20%，合计 ×1.62。';
  if(id.startsWith('m4_shengyao_'))return (id==='m4_shengyao_triumph_85'?'':'赋予最高属强对应的攻击属性。')+'技能攻击力 +40%，解放时再乘算 +22%，合计 ×1.708。';
  if(/^(?:road_|outfit_|trail_|starter_|quay_)/.test(id)||(/^voyage_/.test(id)&&!id.startsWith('voyage_65_')))return '';
  if(/^m[12]_(?:wpn|arm)_/.test(id)&&!['m2_wpn_glacier_zanbato_50','m2_wpn_terranite_zanbato_55'].includes(id)){
    return g.innateElement?elementLabels[g.innateElement]+'属性攻击。':'';
  }
  const effect=gearEffect(g);
  return effect===g.specialText?gearDescription(g):caption(effect);
}
export function gearMatches(g:AnyGear,key:string){
  if(!key || gearNameMatches(g,key))return true;
  // Preserve exact weapon type disambiguation (e.g. 太刀 and 小太刀).
  if(isWeaponTypeQuery(key))return false;
  const series=equipmentSeries(template(g));
  return [gearLabel(g),series && caption(series.name),g.armorMaterial && armorLabels[g.armorMaterial],
    partName(g),g.innateElement && elementLabels[g.innateElement]+'属性',itemEffect(g)]
    .some(value=>value && weaponSearchKey(value).includes(key));
}

export function fitTag(p:Profile,g:AnyGear){
  if(g.slot==='weapon')return !fitsJobWeapon(p.jobId,g)?'异职武器':weaponMastery(p.jobId,g.weaponSubType)?'武器精通':'本职可用';
  if(g.slot==='armor'&&g.armorMaterial===JOB_LABELS_CN[p.jobId].armorMastery)return '本命甲';
  const group=equipmentSeries(template(g));
  if(group)return caption(group.name);
  if(g.slot==='armor'&&'uid' in g&&canChangeMaterial(g))return '可转甲';
  return '';
}

export function fitExplanation(p:Profile,g:Item){
  const job=JOB_LABELS_CN[p.jobId];
  if(g.slot==='weapon'){
    if(!fitsJobWeapon(p.jobId,g))return job.base+'不能装备'+itemKind(g)+'。可用武器有'+job.allowedWeapons.map(weaponTypeName).join('、')+'。';
    const branch=weaponMastery(p.jobId,g.weaponSubType);
    if(!branch)return job.base+'可使用'+itemKind(g)+'。';
    const stats=masteryText(branch.branch.statMods);
    return [job.base+' · '+caption(branch.name),stats || caption(branch.branch.summary)].join('　');
  }
  if(g.slot==='armor'){
    const native=armorLabels[job.armorMastery];
    return g.armorMaterial===job.armorMastery?job.base+'的本命'+native+'。穿戴后计入本命甲精通。':
      job.base+'精通'+native+'。此件不计入精通。'+(canChangeMaterial(g)?'可转甲，保留套装资格。':'');
  }
  return '不限制职业。';
}

export function compactEffect(g:Item) {
  const group=equipmentSeries(g.templateId);
  const note=itemEffect(g);
  if(hasSignature(g)&&note)return note;
  if(group)return caption(group.name)+' · '+group.bonuses.map(b=>b.need+' 件 '+b.text).join(' / ');
  return [g.physAtk&&'物攻 +'+g.physAtk,g.magAtk&&'魔攻 +'+g.magAtk,g.indepAtk&&'独立 +'+g.indepAtk,
    g.str&&'力智 +'+g.str,g.hpBonus&&'生命 +'+g.hpBonus,g.critPct&&'暴击 +'+g.critPct+'%'].filter(Boolean).join(' · ');
}
