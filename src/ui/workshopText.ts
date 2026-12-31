import { CURRENT_WEAPON_RULES, DARK_GOTHIC_CARD_RESIST_BONUS, DARK_RESIST_WEAPON_CARDS, type WeaponRules } from '@core/index';
import { enchantStats, workshopBonus, type WorkshopBranch } from '@core/workshop';
import type { MonsterCardDef } from '@core/progression';

export function workshopBenefit(branch: WorkshopBranch, level: number) {
  const value = workshopBonus(branch, level);
  switch (branch) {
    case 'disassembler': return '每件无色 +' + value + '、炭 +' + value / 2;
    case 'enchanter': return '附魔数值 +' + value + '%';
    case 'alchemist': return '炼金金币减免 ' + value + '%';
    case 'animator': return '人偶效力 +' + value + '%';
  }
}

const elements = {fire:'火',ice:'冰',light:'光',dark:'暗'};
export function enchantDescription(
  card: MonsterCardDef,
  level: number,
  weapon = true,
  weaponRules: WeaponRules = CURRENT_WEAPON_RULES,
) {
  const stats = enchantStats(card,level);
  const darkResistNote =
    weapon && weaponRules >= 26 && DARK_RESIST_WEAPON_CARDS.has(card.id)
      ? `暗抗 +${DARK_GOTHIC_CARD_RESIST_BONUS}（幽魂转暗强）`
      : '';
  return [weapon && card.grantElement && elements[card.grantElement]+'属性攻击',
    ...([['phys','物攻'],['mag','魔攻'],['independent','独立'],['str','力量'],['int','智力'],
      ['fire','火强'],['ice','冰强'],['light','光强'],['dark','暗强']] as const)
      .map(([key,label])=>stats[key] && label+' +'+stats[key]),
    darkResistNote].filter(Boolean).join(' · ');
}
