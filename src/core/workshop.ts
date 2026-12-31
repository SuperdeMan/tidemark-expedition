import type { AccountSaveState, AccountWorkshopLevels } from './persistence';
import type { MonsterCardDef, PlayerCampaignProfile, SupportDollDef } from './progression';

export type WorkshopBranch = keyof AccountWorkshopLevels;
export const workshopCap: AccountWorkshopLevels = { disassembler: 11, enchanter: 10, alchemist: 10, animator: 10 };
export function workshopLevel(levels: Partial<AccountWorkshopLevels> | undefined, branch: WorkshopBranch) {
  const level = levels?.[branch];
  return level && Number.isInteger(level) ? Math.max(1, Math.min(workshopCap[branch], level)) : 1;
}
export function readWorkshop(levels?: Partial<AccountWorkshopLevels>): AccountWorkshopLevels {
  return {
    disassembler: workshopLevel(levels, 'disassembler'), enchanter: workshopLevel(levels, 'enchanter'),
    alchemist: workshopLevel(levels, 'alchemist'), animator: workshopLevel(levels, 'animator'),
  };
}
export function workshopBonus(branch: WorkshopBranch, level: number) {
  // Additive units per rank for recycling. Other branches use percentage points.
  return (level - 1) * ({ disassembler: 2, enchanter: 4, alchemist: 5, animator: 5 }[branch]);
}
export function workshopQuote(branch: WorkshopBranch, level: number) {
  const cap = workshopCap[branch];
  return { level, cap, maxed: level >= cap, goldCost: 12000 * level, cubeCost: 15 * level };
}

/** Purely in-memory operation. Persistent upgrades go through DualSlotSaveManager. */
export function upgradeAccountWorkshop(account: AccountSaveState, profile: PlayerCampaignProfile, branch: WorkshopBranch):
    {ok:boolean; newLevel:number; reason?:string} {
  const cur = workshopLevel(account.workshopLevels, branch);
  const {maxed, goldCost, cubeCost, cap} = workshopQuote(branch, cur);
  if (maxed) return {ok:false, newLevel:cur, reason:'该副职业工坊已满级 Lv.' + cap};
  if (profile.materials.gold < goldCost) return {ok:false, newLevel:cur, reason:'金币不足，需 ' + goldCost.toLocaleString()};
  if (profile.materials.colorlessCubes < cubeCost) return {ok:false, newLevel:cur, reason:'无色晶屑不足，需 ' + cubeCost};
  profile.materials.gold -= goldCost;
  profile.materials.colorlessCubes -= cubeCost;
  account.workshopLevels[branch] = cur + 1;
  profile.workshopLevels = readWorkshop(account.workshopLevels);
  return {ok:true, newLevel:cur + 1};
}

export function enchantStats(card: MonsterCardDef | null | undefined, level: number) {
  const scale = (value = 0) => Math.round(value * (100 + workshopBonus('enchanter', level)) / 100);
  const elem = card?.elemDamageBonus;
  return { phys: scale(card?.physAtkBonus), mag: scale(card?.magAtkBonus), independent: scale(card?.indepAtkBonus),
    str: scale(card?.strBonus), int: scale(card?.intBonus),
    fire: scale(elem?.fire), ice: scale(elem?.ice), light: scale(elem?.light), dark: scale(elem?.dark) };
}

export function dollEffect(doll: SupportDollDef, heroLevel: number, level: number) {
  const scale = (value:number) => Math.round(value * (100 + workshopBonus('animator', level)) / 100);
  const effect = { damage: scale((450 + heroLevel * 180) * doll.damageMult), poise: scale(45),
    guardTicks: scale(240), healingPct: scale(30), buffSeconds: scale(20), skillPct: scale(20), strength: scale(180) };
  const description = doll.effectType === 'shield_heal'
    ? '无敌 '+effect.guardTicks/60+' 秒 · 回复 '+effect.healingPct+'% 生命和魔力'
    : doll.effectType === 'burst_poise' ? '伤害 '+effect.damage.toLocaleString('en-US')+' · 削韧 '+effect.poise
      : '霸体 '+effect.buffSeconds+' 秒 · 技攻 +'+effect.skillPct+'% · 力量 +'+effect.strength;
  return {...effect, description};
}
