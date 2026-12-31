/** Inventory IDs differ between modes. These pairs describe the same physical weapon. */
export const SHARED_WEAPON_IDS: Readonly<Record<string, string>> = {
  epic_wpn_elenoire_50: 'm2_epic_elenoire_50',
  unique_wpn_meteor_50: 'm2_wpn_meteor_katana_50',
  m2_wpn_glacier_zanbato_50: 'unique_wpn_glacier_55',
  epic_wpn_balmung_85: 'm3_epic_balmung_85',
  epic_wpn_bates_glove_55: 'm2_epic_bates_glove_55',
  epic_wpn_ranger_fate_55: 'm2_epic_ranger_fate_55',
  epic_wpn_forbidden_staff_55: 'm2_epic_forbidden_staff_55',
  epic_wpn_heavenly_totem_55: 'm2_epic_heavenly_totem_55',
  epic_wpn_launcher_cannon_85: 'm3_epic_hand_cannon_85',
  epic_wpn_exorcist_axe_85: 'm3_epic_battle_axe_85',
  epic_wpn_rogue_twin_blade_85: 'm5_epic_twin_blade_85',
  epic_wpn_kunoichi_chakra_85: 'm5_epic_chakra_85',
  epic_wpn_vanguard_halberd_85: 'm5_epic_halberd_85',
};
export function weaponIdentity(id: string): string {
  return SHARED_WEAPON_IDS[id] ?? id;
}

// Old saves include source notes in inventory, plan and vault weapon titles.
// Leave proper names, non-weapon items and player-chosen plan names alone.
const sourceNote = /\s*[（(](?:[^()（）]*?(?:Lv\.?\s*\d+|\d+\s*级|转职武器|领主粉)[^()（）]*|手搓光|流星落|真?远古传说|全职业通用|魔枪士征战者武器|手套|左轮|元素法杖|神圣图腾)[)）]\s*$/i;
export function cleanWeaponTitle(name: string): string {
  return name.replace(sourceNote, '') || name;
}
export function restoreWeaponTitle(item?: {slot:string;name:string;templateId:string;specialText:string} | null) {
  if (item?.slot !== 'weapon' || typeof item.name !== 'string') return;
  item.name = cleanWeaponTitle(item.name);
  if (item.templateId === 'm3_epic_balmung_85' && item.specialText?.includes('手搓空槽')) {
    item.specialText = '每个有效空槽增加 5% 主黄字，最多 60%。同类加成取最高值。';
  }
}
