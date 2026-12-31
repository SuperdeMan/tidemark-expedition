import { caption } from './displayNames';
import {classEpicIds} from './abyssWeapons';
import {emptySlotPower,emptySlotYellow,wishAffixes} from './wishWeapons';
import {isTypedShengyao} from './antonEquipment';
import {ELENOIRE_WHITE_PCT,isElenoire,type weaponAttack} from './weaponAttack';
import type {ResolvedEquipmentEffects} from './equipmentEffects';
import type {OwnedGearInstance} from './progression';
import type {specialSets} from './specialSets';
import type {ElementType,WeaponDefinition,WhiteDamageEntry} from './types';

/** Shared by a live hit and the read-only town preview. The caller supplies its
 * actual contract, passive and slot state. No target rolls or battle ticks here. */
export function gearOffense({
  wpn,arm,hasAccessory,wpnCard,enchant,allElement,passiveElemV36,activeCrystalElem,catalog,eqV26,epic,countEmpty,
}:{
  wpn:OwnedGearInstance|null;
  arm:OwnedGearInstance|null;
  hasAccessory:(id:string)=>boolean;
  wpnCard:ReturnType<typeof weaponAttack>['weaponCard'];
  enchant:ReturnType<typeof weaponAttack>['enchant'];
  allElement:number;
  passiveElemV36:number;
  activeCrystalElem:ElementType|null;
  catalog:WeaponDefinition|undefined;
  eqV26:ResolvedEquipmentEffects|null;
  epic:ReturnType<typeof specialSets>['epic'];
  countEmpty:()=>number;
}) {
  const appliedElements: ElementType[] = [];
  if (wpn?.innateElement) appliedElements.push(wpn.innateElement);
  if (wpnCard?.grantElement && !appliedElements.includes(wpnCard.grantElement)) {
    appliedElements.push(wpnCard.grantElement);
  }
  if (activeCrystalElem && !appliedElements.includes(activeCrystalElem)) {
    appliedElements.push(activeCrystalElem);
  }

  const elemStats: Record<ElementType, number> = {
    fire: enchant.fire + allElement + passiveElemV36,
    ice: enchant.ice + allElement + passiveElemV36,
    light: enchant.light + allElement + passiveElemV36,
    dark: enchant.dark + allElement + passiveElemV36,
  };
  if (arm?.templateId === 'm2_arm_borodin_plate_50') {
    elemStats.fire += 15;
    elemStats.ice += 15;
    elemStats.light += 15;
    elemStats.dark += 15;
  }
  if (hasAccessory('m2_acc_screaming_necklace_55')) {
    elemStats.fire += 16;
    elemStats.ice += 16;
    elemStats.light += 16;
    elemStats.dark += 16;
  }
  if (arm?.templateId === 'm3_leg_gracia_armor_80') elemStats.light += 85;
  if (eqV26) {
    if (eqV26.naturalGuardianAllElemBonus > 0) {
      elemStats.fire += eqV26.naturalGuardianAllElemBonus;
      elemStats.ice += eqV26.naturalGuardianAllElemBonus;
      elemStats.light += eqV26.naturalGuardianAllElemBonus;
      elemStats.dark += eqV26.naturalGuardianAllElemBonus;
    }
    if (eqV26.darkGothicConvertedDarkElem > 0) {
      elemStats.dark += eqV26.darkGothicConvertedDarkElem;
    }
  } else {
    if (arm?.templateId === 'm3_epic_natural_guardian_85') {
      elemStats.fire += 48;
      elemStats.ice += 48;
      elemStats.light += 48;
      elemStats.dark += 48;
    }
    if (arm?.templateId === 'm3_epic_dark_gothic_85') elemStats.dark += 180;
  }
  // Add set contributions once, after any class and single-piece bonuses.
  if (epic.element) {
    for (const element of ['fire', 'ice', 'light', 'dark'] as const) elemStats[element] += epic.element;
  }
  elemStats.ice += epic.ice;
  if (hasAccessory('m3_epic_ice_princess_85')) elemStats.ice += 112;
  if (hasAccessory('m4_avarice_bracelet_85')) {
    elemStats.fire += 22;
    elemStats.ice += 22;
    elemStats.light += 22;
    elemStats.dark += 22;
  }

  if (eqV26?.isHandCannon85) {
    elemStats.fire += 26;
    elemStats.light += 26;
  } else if (eqV26?.isChakra85) {
    elemStats.fire += 60;
  } else {
    elemStats.fire += catalog?.modifiers.fireDamageBonus ?? 0;
    if(catalog && classEpicIds.has(catalog.id)){
      elemStats.ice += catalog.modifiers.iceDamageBonus ?? 0;
      elemStats.light += catalog.modifiers.lightDamageBonus ?? 0;
      elemStats.dark += catalog.modifiers.darkDamageBonus ?? 0;
    }
  }
  const wishWeapon=wpn && wishAffixes.get(wpn.templateId);
  if(wishWeapon?.secondary && !appliedElements.includes(wishWeapon.secondary))appliedElements.push(wishWeapon.secondary);
  if(wishWeapon?.trait==='element')elemStats[wishWeapon.element]+=wishWeapon.power;
  if(wpn && isTypedShengyao(wpn.templateId)){
    // Match the highest attack stat before enemy resistances. Prefer light on ties.
    const best=(['light','fire','ice','dark'] as const).reduce((a,b)=>elemStats[b]>elemStats[a]?b:a);
    if(!appliedElements.includes(best))appliedElements.push(best);
  }
  const skipCatalogWhite = Boolean(
    eqV26 && (eqV26.isHandCannon85 || eqV26.isChakra85 || isElenoire(wpn?.templateId)),
  );
  const whiteEntries: WhiteDamageEntry[] = skipCatalogWhite
    ? []
    : [...(catalog?.modifiers.bonusWhiteDamage ?? [])];
  if (wpn?.templateId === 'm1_wpn_blazing_sun_katana' || wpn?.templateId === 'm2_wpn_meteor_katana_50') {
    whiteEntries.push({ valuePct: 12, element: 'fire', label: '炽炎火白字' });
  } else if (isElenoire(wpn?.templateId)) {
    whiteEntries.push({ valuePct: ELENOIRE_WHITE_PCT, element: 'inherit', label: `${caption("空痕剑 ")}${ELENOIRE_WHITE_PCT}% 白字` });
  } else if (wpn?.templateId === 'm3_leg_liberation_katana_85') {
    whiteEntries.push({ valuePct: 16, element: 'inherit', label: '释魂之真灵 16% 白字' });
  } else if (wpn?.templateId === 'm2_wpn_twin_dragon_50') {
    whiteEntries.push({ valuePct: 15, element: 'dark', label: caption("双蛟夜影 15% 暗白字") });
  } else if (wpn?.templateId === 'm2_epic_apophis_55') {
    whiteEntries.push({ valuePct: 25, element: 'dark', label: caption("魔剑乌岚 25% 暗白字") });
  } else if (wpn?.templateId === 'm2_epic_bates_glove_55') {
    whiteEntries.push({ valuePct: 18, element: 'fire', label: caption('武魁拳劲 18% 火白字') });
  } else if (wpn?.templateId === 'm2_epic_ranger_fate_55') {
    whiteEntries.push({ valuePct: 22, element: 'inherit', label: caption("游枪贯通 22% 白字") });
  } else if (wpn?.templateId === 'm2_epic_forbidden_staff_55') {
    whiteEntries.push({ valuePct: 16, element: 'light', label: '元素共鸣 16% 光白字' });
  } else if (wpn?.templateId === 'm2_epic_heavenly_totem_55') {
    whiteEntries.push({ valuePct: 20, element: 'light', label: '神圣意念 20% 光白字' });
  } else if (!eqV26 && wpn?.templateId === 'm3_epic_hand_cannon_85') {
    whiteEntries.push({ valuePct: 20, element: 'fire', label: '量子核爆 20% 火白字' });
  } else if (wpn?.templateId === 'm3_epic_battle_axe_85') {
    whiteEntries.push({ valuePct: 22, element: 'fire', label: caption("炽轮 22% 火白字") });
  } else if (wpn?.templateId === 'm5_epic_twin_blade_85') {
    whiteEntries.push({ valuePct: 28, element: 'dark', label: caption("夜行双剑 28% 暗白字") });
  } else if (!eqV26 && wpn?.templateId === 'm5_epic_chakra_85') {
    whiteEntries.push({ valuePct: 30, element: 'fire', label: '烈焰苦无 30% 火白字' });
  } else if (wpn?.templateId === 'm5_epic_halberd_85') {
    whiteEntries.push({ valuePct: 32, element: 'fire', label: caption("镇关战戟 32% 破阵白字") });
  }
  if (arm?.templateId === 'm3_leg_gracia_armor_80') {
    whiteEntries.push({ valuePct: 6, element: 'light', label: caption("银槲 6% 光白字") });
  } else if (!eqV26 && arm?.templateId === 'm3_epic_natural_guardian_85') {
    whiteEntries.push({ valuePct: 28, element: 'fire', label: caption("四象天灾 28% 元素白字") });
  } else if (!eqV26 && arm?.templateId === 'm3_epic_dark_gothic_85') {
    whiteEntries.push({ valuePct: 15, element: 'dark', label: caption("夜幕长歌 15% 暗白字") });
  } else if (!eqV26 && arm?.templateId === 'm3_epic_tactical_lord_85') {
    whiteEntries.push({ valuePct: 45, element: 'inherit', label: caption("哨阵统领 45% 白字") });
  }
  if (eqV26 && eqV26.extraWhiteEntries.length > 0) {
    whiteEntries.push(...eqV26.extraWhiteEntries);
  }
  if (hasAccessory('m3_epic_ice_princess_85')) {
    whiteEntries.push({ valuePct: 18, element: 'ice', label: '冰雪公主 18% 冰白字' });
  }
  if (hasAccessory('m4_avarice_ring_85')) {
    whiteEntries.push({ valuePct: 25, element: 'inherit', label: caption("无尽吞潮 25% 最终白字") });
  }
  if(hasAccessory('m4_avarice_base_ring_85'))whiteEntries.push({valuePct:12,element:'inherit',label:caption("吞潮之殇")});
  const necklace=hasAccessory('m4_avarice_necklace_85')?18:hasAccessory('m4_avarice_base_necklace_85')?9:0;
  if(necklace)whiteEntries.push({valuePct:necklace,element:'inherit',label:caption("吞潮之影")});
  const primaryYellows: number[] = [];
  if(wishWeapon?.trait==='yellow')primaryYellows.push(wishWeapon.power);
  if (hasAccessory('m2_acc_screaming_necklace_55')) primaryYellows.push(10);
  if (arm?.templateId === 'm2_epic_shadow_armor_55') primaryYellows.push(18);
  const perSlot = emptySlotPower(wpn?.templateId);
  if (perSlot > 0) {
    const emptyCount = countEmpty();
    if (emptyCount > 0) primaryYellows.push(emptySlotYellow(perSlot, emptyCount));
  }
  return {appliedElements,elemStats,whiteEntries,primaryYellows,wishWeapon};
}
