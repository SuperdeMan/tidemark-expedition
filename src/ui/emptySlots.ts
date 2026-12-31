import { gearName, labels, caption } from '@core/displayNames';
import type {EffectiveEmptyShortcutResult,PlayerCampaignProfile} from '@core/progression';
import {emptySlotPower,emptySlotYellow} from '@core/wishWeapons';

export const emptySlotHelp = caption("两页合计每装 1 招占用 1 格，连招链和变身技能也计入。占满 12 格后，有效空槽为 0。弧月留白、")+labels['weapon/wish_85_1_revolver/name']+'等武器按有效空槽增加主黄字，同类加成取最高值。';

export function emptySlotLabel(profile:PlayerCampaignProfile,summary:EffectiveEmptyShortcutResult) {
  const weapon = profile.extendedEquipped?.weapon ?? profile.equipped.weapon;
  const count = summary.effectiveEmptyCount;
  const power = emptySlotPower(weapon?.templateId);
  const bonus = power && weapon
    ? gearName(weapon)+' · 主黄字 +'+emptySlotYellow(power,count)+'%'
    : '当前武器无空槽加成';
  return '有效空槽 '+count+' / 12 · '+bonus;
}
