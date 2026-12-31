import { instantiateGear, type GearTemplate, type OwnedGearInstance } from './progression';

export const LORIEN_RACK = ['carried', 'steel', 'heavy'] as const;
export type LorienRackSlot = (typeof LORIEN_RACK)[number];
export type LorienBlade = 'iron' | 'steel' | 'heavy';

export function lorienBladeFor(weapon: OwnedGearInstance | null): LorienBlade {
  if (weapon?.weaponSubType === 'zanbato') return 'heavy';
  if (!weapon || weapon.templateId === 'm1_wpn_iron_katana') return 'iron';
  return 'steel';
}

export function borrowLorienBlade(slot: Exclude<LorienRackSlot, 'carried'>, gearPool: GearTemplate[]) {
  const steel = gearPool.find((gear) => gear.id === 'm1_wpn_steel_katana');
  if (!steel) throw new Error('松灯林试武缺少精钢太刀模板');
  const template: GearTemplate = slot === 'steel' ? steel : {
    ...steel, id: 'lorien_kiln_cleaver', name: '炭炉重剑', weaponSubType: 'zanbato',
    physAtk: 138, magAtk: 48, indepAtk: 118, specialText: '双手重斩，收招较慢。',
  };
  return instantiateGear(template, `lorien-rack/${slot}`);
}
