import { caption } from './displayNames';
import {gearBonuses} from './gearBonuses';
import {honorEffect} from './expeditionGear';
import {canEnchant} from './enchanting';
import { enchantStats, workshopLevel } from './workshop';
import type { M1CampaignData } from './m1Data';
import {
  getRefineIndepBonusPct, getReinforceAtkBonusPct,
  type GearTemplate, type OwnedGearInstance, type PlayerCampaignProfile,
} from './progression';
import { CURRENT_WEAPON_RULES, type WeaponRules } from './types';
import type { FrozenCrystalContract } from './crystalContract';

export const ELENOIRE_WHITE_PCT = 30;

export function isElenoire(id?: string) {
  return id === 'm2_epic_elenoire_50' || id === 'm3_epic_great_elenoire_85';
}

export function describeGearEffectForRules(
  item: OwnedGearInstance | Pick<GearTemplate, 'id' | 'specialText'>,
  weaponRules: WeaponRules = CURRENT_WEAPON_RULES
): string {
  const id = 'templateId' in item ? item.templateId : item.id;
  if (weaponRules <= 25) {
    if (isElenoire(id)) return `命中时追加主伤害的 ${ELENOIRE_WHITE_PCT}% 作为白字伤害，单独结算。`;
    return honorEffect(id) || item.specialText;
  }
  switch (id) {
    case 'm3_epic_great_elenoire_85':
      return `${caption("大空痕：")}${ELENOIRE_WHITE_PCT}${caption("% 继承白字；主击择优光属性且暴击时额外爆伤 +25%（瑟琳 Lv.85 升阶可得）。")}`;
    case 'm3_epic_magic_cataclysm_85':
      return caption("疾战上衣：单穿冷却 -8%；需疾战护肩激活基础精通 ×2.5；5件套冷却合计 -32% 且每 600 有效战斗刻重置 1 项非觉醒技能。");
    case 'tide85_clock_shoulder':
      return caption("疾战护肩：基础精通技能伤害 ×2.5（不附带额外冷却缩减）；凑齐疾战 3/5 件触发套装奖励。");
    case 'm3_epic_natural_guardian_85':
      return caption("四象上衣：全属强 +48，单件 10% 触发落雷天灾；5件套追加 28% 火白字与 15% 全房五段元素风暴。");
    case 'm3_epic_dark_gothic_85':
      return '幽魂长袍：每件 +30 暗抗，1:1 转为暗强（配暗卡最高 +220）；5件套追加冷却 -8% 与 15% 暗属性白字。';
    case 'm3_epic_tactical_lord_85':
      return '战术上衣：自身 9% 白字；5件套替换为 45% 白字 + 四维 +600 + 10% 直伤减免（自身与至多 2 名在场副官共享）。';
    case 'm3_epic_refined_ring_85':
      return caption("棱界戒：全技冷却 -15%，破招 +25%；副本非觉醒施放 5% 重置冷却最长 R/T（1800 刻内置 CD，天梯禁用）。");
    case 'm2_epic_executioner_ring_55':
      return '执行者项链：破招 +22%；非破招且目标 ≤30% HP 时独立增伤 +22%（单次命中不叠加）。';
    case 'm3_epic_hand_cannon_85':
      return caption("雷台司令手炮：火/光强各 +26，重炮手重火器技攻 +28%，附加 20% 火属性白字。");
    case 'm5_epic_chakra_85':
      return caption("烈焰苦无：火强 +60，附加 30% 火属性白字；六印轮转后 5s 内下一结印技冷却 ×0.8。");
    default:
      if (isElenoire(id)) return `命中时追加主伤害的 ${ELENOIRE_WHITE_PCT}% 作为白字伤害，单独结算。`;
      return honorEffect(id) || item.specialText;
  }
}

export function gearEffect(
  item: OwnedGearInstance | GearTemplate,
  weaponRules: WeaponRules = CURRENT_WEAPON_RULES
) {
  return describeGearEffectForRules(item, weaponRules).split(' · ')
    .filter(line=>!/^(三攻|暴击|生命|力智) \+0%?$/.test(line)).join(' · ');
}

export function equippedPieces(profile: PlayerCampaignProfile, weapon: OwnedGearInstance | null, rules: WeaponRules) {
  const { equipped, extendedEquipped } = profile;
  const pieces = new Map<string, OwnedGearInstance>();
  for (const item of [weapon, equipped.armor, equipped.accessory]) {
    if (item && !pieces.has(item.uid)) pieces.set(item.uid, item);
  }
  for (const [slot, item] of Object.entries(extendedEquipped ?? {})) {
    if (rules >= 9 && (slot === 'weapon' || slot === 'top' || slot === 'bracelet')) continue;
    if (!item || pieces.has(item.uid) || item.uid === equipped.weapon?.uid) continue;
    pieces.set(item.uid, item);
  }
  return [...pieces.values()];
}

export function weaponAttack(
  profile: PlayerCampaignProfile, world: Pick<M1CampaignData, 'cardById'>, weapon: OwnedGearInstance | null,
  rules: WeaponRules = CURRENT_WEAPON_RULES, pieces = equippedPieces(profile, weapon, rules),
  bonus = gearBonuses(pieces,rules>=23),
  frozenContract?: FrozenCrystalContract | null,
) {
  const armor = profile.equipped.armor;
  const weaponCard = weapon?.enchantCardId ? world.cardById[weapon.enchantCardId] : null;
  const armorCard = armor?.enchantCardId ? world.cardById[armor.enchantCardId] : null;
  const base = 45 + profile.level * 12;
  const physical = base + (weapon?.physAtk ?? 50);
  const magical = base + (weapon?.magAtk ?? weapon?.physAtk ?? 50);
  const independent = 240 + profile.level * 28 + (weapon?.indepAtk ?? 100);
  const reinforce = 1 + getReinforceAtkBonusPct(weapon?.reinforceLevel ?? 0) / 100;
  const refine = 1 + getRefineIndepBonusPct(weapon?.refineLevel) / 100;
  const physGain = Math.round(physical * reinforce) - physical;
  const magGain = Math.round(magical * reinforce) - magical;
  const indepGain = Math.round(independent * refine) - independent;
  const level = rules >= 17 ? workshopLevel(profile.workshopLevels, 'enchanter') : 1;
  const w = enchantStats(weaponCard, level), a = enchantStats(armorCard, level);
  // Legacy recordings applied both physical bonuses to magic, and only counted armor STR.
  const enchant = {
    phys: w.phys + a.phys, mag: rules >= 17 ? w.mag + a.mag : w.phys + a.phys,
    independent: rules >= 17 ? w.independent + a.independent : 0,
    str: rules >= 17 ? w.str + a.str : a.str, int: rules >= 17 ? w.int + a.int : a.str,
    fire: w.fire, ice: w.ice, light: w.light, dark: w.dark,
  };
  if(rules>=22){
    for(const gear of pieces){
      if(gear.uid===weapon?.uid || gear.uid===armor?.uid || !gear.enchantCardId)continue;
      const card=world.cardById[gear.enchantCardId];
      if(!card || !canEnchant(gear,card))continue;
      const modifiers=enchantStats(card,level);
      for(const key of Object.keys(enchant) as (keyof typeof enchant)[])enchant[key]+=modifiers[key];
    }
  }
  let physAtk = physical + physGain + enchant.phys;
  let magAtk = magical + magGain + enchant.mag;
  let indepAtk = independent + indepGain + enchant.independent;
  for (const item of pieces) {
    if (item.uid === weapon?.uid) continue;
    physAtk += item.physAtk;
    magAtk += item.magAtk;
    if (rules >= 9) indepAtk += item.indepAtk;
  }
  if (rules >= 29 && frozenContract?.active && frozenContract.mode === 'colorless') {
    physAtk += frozenContract.bonusPhysAtk;
    magAtk += frozenContract.bonusMagAtk;
    indepAtk += frozenContract.bonusIndepAtk;
  }
  return { physAtk:physAtk+bonus.attack, magAtk:magAtk+bonus.attack, indepAtk:indepAtk+bonus.attack, bonus, physGain, magGain, indepGain, weaponCard, armorCard, enchant };
}
