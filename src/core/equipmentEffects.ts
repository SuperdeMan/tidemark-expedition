import { caption } from './displayNames';
import {EPIC_UPGRADE_COST,epicUpgradeFor} from './epicUpgrade';
import { armorSetKeys, epicSets, type ArmorSetKey } from './epicSets';
import {elementalEchoes} from './abyssWeapons';
import {wishAffixes} from './wishWeapons';
import { gearSlot } from './expeditionGear';
import type { M1CampaignData } from './m1Data';
import type {
  ExtendedGearSlot,
  OwnedGearInstance,
  PlayerCampaignProfile,
} from './progression';
import { equippedPieces, ELENOIRE_WHITE_PCT, describeGearEffectForRules } from './weaponAttack';
export { describeGearEffectForRules };
import { weaponIdentity } from './weaponIdentity';
import type { ClassId, ElementType, WeaponRules, WhiteDamageEntry } from './types';

export type EquipmentCombatMode = 'campaign' | 'arena' | 'dojo';

export const LAUNCHER_HEAVY_SKILL_IDS: ReadonlySet<string> = new Set([
  'launcher_a',
  'launcher_s',
  'launcher_d',
  'launcher_f',
  'launcher_h',
  'launcher_q',
  'launcher_w',
  'launcher_e',
  'launcher_r',
  'launcher_t',
  'lch_true_awakening',
]);

export const KUNOICHI_SEAL_SKILL_IDS: ReadonlySet<string> = new Set([
  'kun_a',
  'kun_s',
  'kun_d',
  'kun_f',
  'kun_q',
  'kun_w',
  'kun_e',
]);

export const KUNOICHI_CHAKRA_WINDOW_TICKS = 300;
export const KUNOICHI_CHAKRA_CD_MULT = 0.8;
export const REFINED_RING_RESET_CHANCE = 0.05;
export const REFINED_RING_ICD_TICKS = 1800;
export const CATACLYSM_RESET_PERIOD_TICKS = 600;
export const CATACLYSM_SLOT_ORDER: readonly string[] = ['Z', 'A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E'];

export const NATURAL_GUARDIAN_SINGLE_CHANCE = 0.10;
export const NATURAL_GUARDIAN_SINGLE_ICD_TICKS = 120;
export const NATURAL_GUARDIAN_SINGLE_DMG_RATIO = 0.08;
export const NATURAL_GUARDIAN_STORM_CHANCE = 0.15;
export const NATURAL_GUARDIAN_STORM_ICD_TICKS = 300;
export const NATURAL_GUARDIAN_STORM_WAVE_RATIO = 0.06;

export const NATURAL_GUARDIAN_STORM_WAVES: ReadonlyArray<{
  delayTicks: number;
  element: ElementType | 'wind';
  label: string;
}> = [
  { delayTicks: 0, element: 'light', label: caption("四象风暴·九霄落雷") },
  { delayTicks: 4, element: 'ice', label: caption("四象风暴·极寒暴雪") },
  { delayTicks: 8, element: 'fire', label: caption("四象风暴·炽炎旋风") },
  { delayTicks: 12, element: 'dark', label: caption("四象风暴·深渊虫群") },
  { delayTicks: 16, element: 'wind', label: caption("四象风暴·苍穹飓风") },
];

export interface PendingNaturalGuardianWave {
  executeTick: number;
  element: ElementType | 'wind';
  /** For the 5th wind wave, inherits the triggering main hit's selectedElement. */
  effectiveElement: ElementType | null;
  label: string;
  preDefMain: number;
}

export interface CompanionAuraAttackResult {
  mainDamage: number;
  whiteDamage: number;
  totalDamage: number;
  auraStrIntBonus: number;
  auraVitSprBonus: number;
  vitSprDrPct: number;
  whitePct: number;
}

/**
 * Tactical Lord 5/5 Companion APC aura calculation (B2-15):
 * Scales inheritedAtk ONCE by (250 + baseOwnerMainStat + 600) / (250 + baseOwnerMainStat),
 * floors mainDamage, then adds floor(mainDamage * 0.45) white hit.
 * Example: baseOwnerMainStat=1250, inheritedAtk=1000 -> main=1400, white=630.
 */
export function computeCompanionAuraAttack(
  inheritedAtk: number,
  baseOwnerMainStat: number,
  tacticalFullAuraActive: boolean
): CompanionAuraAttackResult {
  if (!tacticalFullAuraActive) {
    return {
      mainDamage: inheritedAtk,
      whiteDamage: 0,
      totalDamage: inheritedAtk,
      auraStrIntBonus: 0,
      auraVitSprBonus: 0,
      vitSprDrPct: 0,
      whitePct: 0,
    };
  }
  const safeBase = Math.max(0, baseOwnerMainStat);
  const scale = (250 + safeBase + 600) / (250 + safeBase);
  const mainDamage = Math.max(1, Math.floor(inheritedAtk * scale + 1e-9));
  const whiteDamage = Math.max(0, Math.floor(mainDamage * 0.45 + 1e-9));
  return {
    mainDamage,
    whiteDamage,
    totalDamage: mainDamage + whiteDamage,
    auraStrIntBonus: 600,
    auraVitSprBonus: 600,
    vitSprDrPct: 6,
    whitePct: 45,
  };
}

export const NATURAL_GUARDIAN_SLOT_ELEMENT: Readonly<
  Record<'top' | 'bottom' | 'shoulder' | 'belt' | 'shoes', { element: ElementType | 'wind'; label: string }>
> = {
  top: { element: 'light', label: caption("四象·九霄落雷") },
  bottom: { element: 'ice', label: caption("四象·极寒暴雪") },
  shoulder: { element: 'fire', label: caption("四象·炽炎旋风") },
  belt: { element: 'dark', label: caption("四象·深渊虫群") },
  shoes: { element: 'wind', label: caption("四象·苍穹飓风") },
};

export const DARK_RESIST_WEAPON_CARDS: ReadonlySet<string> = new Set([
  'card_ghoul_guis',
  'card_delezie_dark',
]);

export const DARK_GOTHIC_RESIST_PER_PIECE = 30;
export const DARK_GOTHIC_CARD_RESIST_BONUS = 70;
export const DARK_GOTHIC_MAX_CONVERT = 220;

export const GRANDI_ELENOIRE_UPGRADE_COST = {
  minLevel: EPIC_UPGRADE_COST.minLevel,
  gold: EPIC_UPGRADE_COST.goldCost,
  uniqueSouls: EPIC_UPGRADE_COST.uniqueSoulsCost,
  sourceTemplateId: 'm2_epic_elenoire_50',
  targetTemplateId: epicUpgradeFor('m2_epic_elenoire_50')!.targetTemplateId,
} as const;

export interface ResolvedFormalSlots {
  weapon: OwnedGearInstance | null;
  top: OwnedGearInstance | null;
  bottom: OwnedGearInstance | null;
  shoulder: OwnedGearInstance | null;
  belt: OwnedGearInstance | null;
  shoes: OwnedGearInstance | null;
  bracelet: OwnedGearInstance | null;
  necklace: OwnedGearInstance | null;
  ring: OwnedGearInstance | null;
  subEquip: OwnedGearInstance | null;
  magicStone: OwnedGearInstance | null;
  earring: OwnedGearInstance | null;
}

export interface ResolvedEquipmentEffects {
  weaponRules: WeaponRules;
  mode: EquipmentCombatMode;
  jobId: ClassId | 'slayer_novice';
  formalSlots: ResolvedFormalSlots;
  setCounts: Record<ArmorSetKey, number>;
  /** True only when 5/5 pieces are equipped on valid formal slots AND mode allows set bonuses (not Arena/Dojo). */
  fullSetActive: Record<ArmorSetKey, boolean>;
  /** Effective cooldown reduction percentage contributed by epic armor sets + refined ring. */
  epicArmorCdrPct: number;
  refinedRingCdrPct: number;
  /** True when Magic Cataclysm basic training ×2.5 is active (v26: tide85_clock_shoulder on shoulder; v25: top). */
  cataclysmBasicTrainingActive: boolean;
  /** True when Magic Cataclysm 5/5 600-tick periodic skill reset is active. */
  cataclysmPeriodicResetActive: boolean;
  /** Active single-piece Nature's Guardian slots in formal slot order (top, bottom, shoulder, belt, shoes). */
  naturalGuardianSingleSlots: Array<'top' | 'bottom' | 'shoulder' | 'belt' | 'shoes'>;
  /** True when Nature's Guardian 5/5 full-room 5-hit storm proc is active (campaign only). */
  naturalGuardianFullStormActive: boolean;
  /** All-element bonus from Nature's Guardian top (+48). */
  naturalGuardianAllElemBonus: number;
  /** Fire 28% white damage from Nature's Guardian (v26: requires 5/5 campaign; v25: top). */
  naturalGuardianFireWhitePct: number;
  /** Dark Gothic player dark resistance total & 1:1 converted dark elem (capped 220). */
  playerDarkResist: number;
  darkGothicConvertedDarkElem: number;
  /** Dark Gothic 15% dark white (v26: 5/5 campaign; v25: top). */
  darkGothicDarkWhitePct: number;
  /** Tactical Lord wearer white bonus (v26: top 9%, 5/5 replaces with 45%; v25: top 45%). */
  tacticalSelfWhitePct: number;
  /** Tactical Lord 5/5 aura active for wearer & up to 2 deployed companion APCs (+600 STR/INT/VIT/SPR, 45% white, 10% DR). */
  tacticalFullAuraActive: boolean;
  tacticalAuraMainStatBonus: number;
  tacticalAuraVitSprBonus: number;
  /** Great Elenoire +25% light crit extra damage. */
  greatElenoireLightCritPct: number;
  /** Refined Ring 5% non-awakening cast -> awakening reset enabled (campaign only). */
  refinedRingAwakeningResetActive: boolean;
  /** Executioner Necklace equipped on formal necklace slot. */
  hasExecutionerNecklace: boolean;
  /** Hand Cannon / Chakra spotlight weapon flags (normalized by weaponIdentity). */
  isHandCannon85: boolean;
  isChakra85: boolean;
  /** Active white damage entries contributed by these resolved effects (deduplicated!). */
  extraWhiteEntries: WhiteDamageEntry[];
  /** Disabled reasons for UI / trial tooltips (e.g., Arena set exclusion). */
  disabledReasons: string[];
  /** Human-readable active effect summary lines matching current weaponRules & mode. */
  descriptions: string[];
}

/**
 * Resolve strictly deduplicated formal slots from extendedEquipped (primary) + legacy equipped (fallback only for empty valid slot).
 * Wrong-slot items, duplicate UIDs, backpack items, buff-swap items, and plan previews NEVER contribute!
 */
export function resolveFormalEquipmentSlots(
  profile: Pick<PlayerCampaignProfile, 'equipped' | 'extendedEquipped'>,
  activeWeapon: OwnedGearInstance | null
): ResolvedFormalSlots {
  const ext = profile.extendedEquipped ?? {};
  const seenUids = new Set<string>();

  const claim = (slot: ExtendedGearSlot, item: OwnedGearInstance | null | undefined): OwnedGearInstance | null => {
    if (!item || seenUids.has(item.uid)) return null;
    if (gearSlot(item) !== slot) return null;
    seenUids.add(item.uid);
    return item;
  };

  const weapon = claim('weapon', activeWeapon ?? ext.weapon ?? profile.equipped.weapon);
  const top = claim('top', ext.top) ?? claim('top', profile.equipped.armor);
  const bottom = claim('bottom', ext.bottom);
  const shoulder = claim('shoulder', ext.shoulder);
  const belt = claim('belt', ext.belt);
  const shoes = claim('shoes', ext.shoes);
  const bracelet = claim('bracelet', ext.bracelet);
  const necklace = claim('necklace', ext.necklace);
  const ring = claim('ring', ext.ring);
  const subEquip = claim('subEquip', ext.subEquip);
  const magicStone = claim('magicStone', ext.magicStone);
  const earring = claim('earring', ext.earring);

  // Legacy equipped.accessory fills ONLY its genuine formal slot if still empty and UID not already claimed
  const legacyAcc = profile.equipped.accessory;
  let finalBracelet = bracelet;
  let finalNecklace = necklace;
  let finalRing = ring;
  if (legacyAcc && !seenUids.has(legacyAcc.uid)) {
    const fSlot = gearSlot(legacyAcc);
    if (fSlot === 'bracelet' && !finalBracelet) finalBracelet = claim('bracelet', legacyAcc);
    else if (fSlot === 'necklace' && !finalNecklace) finalNecklace = claim('necklace', legacyAcc);
    else if (fSlot === 'ring' && !finalRing) finalRing = claim('ring', legacyAcc);
  }

  return {
    weapon,
    top,
    bottom,
    shoulder,
    belt,
    shoes,
    bracelet: finalBracelet,
    necklace: finalNecklace,
    ring: finalRing,
    subEquip,
    magicStone,
    earring,
  };
}

/**
 * Authoritative equipment effect resolver shared by DungeonRunEngine, gearReview, specialSets, and UI panels (B2-11/12/14/15).
 * Preserves v25 behavior strictly under weaponRules <= 25 and implements exact v26 budgets under weaponRules >= 26.
 */
export function resolveEquipmentEffects(params: {
  weaponRules: WeaponRules;
  mode: EquipmentCombatMode;
  jobId: ClassId | 'slayer_novice';
  profile: Pick<PlayerCampaignProfile, 'equipped' | 'extendedEquipped'>;
  activeWeapon?: OwnedGearInstance | null;
  m1Data?: Pick<M1CampaignData, 'cardById'>;
  /** Optional external dark resistance sources (e.g., buffs/titles in tests). */
  extraDarkResist?: number;
}): ResolvedEquipmentEffects {
  const { weaponRules, mode, jobId, profile } = params;
  const activeWeapon = params.activeWeapon !== undefined ? params.activeWeapon : profile.equipped.weapon;
  const formal = resolveFormalEquipmentSlots(profile, activeWeapon);
  const allowSetBonuses = mode === 'campaign';
  const disabledReasons: string[] = [];
  const descriptions: string[] = [];

  const setCounts = {} as Record<ArmorSetKey, number>;
  const fullSetActive = {} as Record<ArmorSetKey, boolean>;
  const armorOrder: Array<'top' | 'bottom' | 'shoulder' | 'belt' | 'shoes'> = [
    'top',
    'bottom',
    'shoulder',
    'belt',
    'shoes',
  ];
  for (const key of armorSetKeys) {
    const setDef = epicSets.find((s) => s.key === key)!;
    let cnt = 0;
    for (let i = 0; i < setDef.slots.length; i++) {
      const slot = setDef.slots[i] as 'top' | 'bottom' | 'shoulder' | 'belt' | 'shoes';
      if (formal[slot]?.templateId === setDef.ids[i]) cnt += 1;
    }
    setCounts[key] = cnt;
    fullSetActive[key] = allowSetBonuses && cnt === setDef.slots.length;
  }

  if (mode === 'arena') {
    const anyMulti = Object.values(setCounts).some((c) => c >= 3);
    if (anyMulti) {
      disabledReasons.push('天梯/对练禁用 3/5 件史诗套装奖励、场地天灾、周期/随机重置与团队光环');
    }
  }

  const wpnId = formal.weapon ? weaponIdentity(formal.weapon.templateId) : null;
  const isGreatElenoire = formal.weapon?.templateId === 'm3_epic_great_elenoire_85';
  const isHandCannon85 = wpnId === 'm3_epic_hand_cannon_85';
  const isChakra85 = wpnId === 'm5_epic_chakra_85';
  const hasRefinedRing = formal.ring?.templateId === 'm3_epic_refined_ring_85';
  const hasExecutionerNecklace = formal.necklace?.templateId === 'm2_epic_executioner_ring_55';

  // Legacy v25 path (preserved 100% intact for rules <= 25!)
  if (weaponRules <= 25) {
    const legacyTop = profile.equipped.armor;
    const allPieces = equippedPieces(profile as PlayerCampaignProfile, activeWeapon, weaponRules);
    const hasTopId = (id: string) =>
      legacyTop?.templateId === id || allPieces.some((p) => p.templateId === id);

    return {
      weaponRules,
      mode,
      jobId,
      formalSlots: formal,
      setCounts,
      fullSetActive,
      epicArmorCdrPct: legacyTop?.templateId === 'm3_epic_magic_cataclysm_85' ? 32 : 0,
      refinedRingCdrPct: hasRefinedRing ? 15 : 0,
      cataclysmBasicTrainingActive: legacyTop?.templateId === 'm3_epic_magic_cataclysm_85',
      cataclysmPeriodicResetActive: false,
      naturalGuardianSingleSlots: [],
      naturalGuardianFullStormActive: false,
      naturalGuardianAllElemBonus: hasTopId('m3_epic_natural_guardian_85') ? 48 : 0,
      naturalGuardianFireWhitePct: hasTopId('m3_epic_natural_guardian_85') ? 28 : 0,
      playerDarkResist: 0,
      darkGothicConvertedDarkElem: hasTopId('m3_epic_dark_gothic_85') ? 180 : 0,
      darkGothicDarkWhitePct: hasTopId('m3_epic_dark_gothic_85') ? 15 : 0,
      tacticalSelfWhitePct: hasTopId('m3_epic_tactical_lord_85') ? 45 : 0,
      tacticalFullAuraActive: false,
      tacticalAuraMainStatBonus: 0,
      tacticalAuraVitSprBonus: 0,
      greatElenoireLightCritPct: 0,
      refinedRingAwakeningResetActive: false,
      hasExecutionerNecklace,
      isHandCannon85,
      isChakra85,
      extraWhiteEntries: [],
      disabledReasons,
      descriptions,
    };
  }

  // --- Authoritative v26 Resolution (§5.1 – §5.5) ---

  // 1. Magic Cataclysm (clock): Top -8% CD, Shoulder basicTraining ×2.5, 5/5 adds -24% CD (total -32%) + 600-tick reset
  const hasClockTop = formal.top?.templateId === 'm3_epic_magic_cataclysm_85';
  const hasClockShoulder = formal.shoulder?.templateId === 'tide85_clock_shoulder';
  let epicArmorCdrPct = 0;
  if (hasClockTop) epicArmorCdrPct += 8;
  if (fullSetActive.clock) epicArmorCdrPct += 24; // total 32% in campaign; Arena stays 8%!
  const cataclysmBasicTrainingActive = hasClockShoulder; // Shoulder itself works in campaign & arena!
  const cataclysmPeriodicResetActive = fullSetActive.clock;
  if (hasClockTop) descriptions.push(caption("疾战上衣：技能冷却 -8%"));
  if (hasClockShoulder) descriptions.push(caption("疾战护肩：基础精通 ×2.5"));
  if (fullSetActive.clock) descriptions.push(caption("疾战回路 5/5：冷却合计 -32%、每 600 有效战斗刻重置最长冷却非觉醒技能"));

  // 2. Nature's Guardian (storm): Top +48 all elem; each formal piece unlocks its single-piece proc (campaign); 5/5 adds 28% fire white + 5-hit room storm
  const hasStormTop = formal.top?.templateId === 'm3_epic_natural_guardian_85';
  const naturalGuardianAllElemBonus = hasStormTop ? 48 : 0;
  const stormSet = epicSets.find((s) => s.key === 'storm')!;
  const naturalGuardianSingleSlots: Array<'top' | 'bottom' | 'shoulder' | 'belt' | 'shoes'> = [];
  if (allowSetBonuses) {
    for (let i = 0; i < armorOrder.length; i++) {
      const slot = armorOrder[i]!;
      if (formal[slot]?.templateId === stormSet.ids[i]) {
        naturalGuardianSingleSlots.push(slot);
      }
    }
  }
  const naturalGuardianFullStormActive = fullSetActive.storm;
  const naturalGuardianFireWhitePct = fullSetActive.storm ? 28 : 0;
  if (hasStormTop) descriptions.push(caption("四象上衣：全属强 +48"));
  if (naturalGuardianSingleSlots.length > 0) {
    descriptions.push(`${caption("四象单件天灾：已激活 ")}${naturalGuardianSingleSlots.length} 种单件特效 (10% 触发 / 120刻内置CD)`);
  }
  if (naturalGuardianFullStormActive) {
    descriptions.push(caption("四象天灾 5/5：28% 火属性白字 + 15% 触发全房五段元素风暴"));
  }

  // 3. Dark Gothic (moon): +30 dark resist per formal piece (kept in Arena too!), weapon dark cards +70 dark resist -> 1:1 dark elem capped 220; 5/5 adds 15% dark white + -8% CD (via epicSets)
  let playerDarkResist = params.extraDarkResist ?? 0;
  playerDarkResist += setCounts.moon * DARK_GOTHIC_RESIST_PER_PIECE;
  if (formal.weapon?.enchantCardId && DARK_RESIST_WEAPON_CARDS.has(formal.weapon.enchantCardId)) {
    playerDarkResist += DARK_GOTHIC_CARD_RESIST_BONUS;
  }
  const hasAnyMoon = setCounts.moon > 0;
  const darkGothicConvertedDarkElem = hasAnyMoon
    ? Math.min(DARK_GOTHIC_MAX_CONVERT, Math.max(0, playerDarkResist))
    : 0;
  const darkGothicDarkWhitePct = fullSetActive.moon ? 15 : 0;
  if (hasAnyMoon) {
    descriptions.push(`${caption("夜幕长歌 (")}${setCounts.moon}/5)：有效暗抗 ${playerDarkResist} → 暗强 +${darkGothicConvertedDarkElem} (上限 220)`);
  }
  if (fullSetActive.moon) {
    descriptions.push(caption("夜幕长歌 5/5：附加 15% 暗属性白字，冷却 -8%"));
  }

  // 4. Tactical Lord (banner): Top 9% white; 5/5 REPLACES with 45% white + +600 STR/INT/VIT/SPR aura + 10% DR (via epicSets) for wearer & up to 2 deployed companion APCs
  const hasBannerTop = formal.top?.templateId === 'm3_epic_tactical_lord_85';
  const tacticalFullAuraActive = fullSetActive.banner;
  const tacticalSelfWhitePct = tacticalFullAuraActive ? 45 : hasBannerTop ? 9 : 0;
  const tacticalAuraMainStatBonus = tacticalFullAuraActive ? 600 : 0;
  const tacticalAuraVitSprBonus = tacticalFullAuraActive ? 600 : 0;
  if (tacticalFullAuraActive) {
    descriptions.push(caption("哨阵统领 5/5：自身及至多 2 名在场副官各获 45% 白字、四维 +600 与 10% 直伤减免"));
  } else if (hasBannerTop) {
    descriptions.push(`战术上衣：自身附加 9% 白字`);
  }

  // 5. Spotlight items (B2-12)
  const greatElenoireLightCritPct = isGreatElenoire ? 25 : 0;
  const refinedRingCdrPct = hasRefinedRing ? 15 : 0;
  const refinedRingAwakeningResetActive = hasRefinedRing && allowSetBonuses;

  const extraWhiteEntries: WhiteDamageEntry[] = [];
  const affix=wpnId ? wishAffixes.get(wpnId) : undefined;
  if(affix && formal.weapon){
    descriptions.push(formal.weapon.specialText);
    if(affix.trait==='echo')extraWhiteEntries.push({valuePct:affix.power,element:affix.element,label:formal.weapon.name});
  }
  const echo=wpnId && elementalEchoes.get(wpnId);
  if(echo){
    extraWhiteEntries.push({...echo});
    descriptions.push(echo.label);
  }
  if (weaponRules >= 32 && formal.top?.templateId === 'tide85_forge_top') {
    extraWhiteEntries.push({ valuePct: 10, element: 'inherit', label: '熔炉胸甲 10% 白字' });
    descriptions.push('熔炉胸甲附加 10% 伤害，继承主击属性');
  }
  if (weaponRules >= 32 && wpnId?.startsWith('dawn85_')) {
    extraWhiteEntries.push({ valuePct: 22, element: 'inherit', label: '破晓 22% 白字' });
    descriptions.push('破晓武器附加 22% 伤害，继承主击属性');
  }
  if (naturalGuardianFireWhitePct > 0) {
    extraWhiteEntries.push({ valuePct: naturalGuardianFireWhitePct, element: 'fire', label: caption("四象·炽炎 28% 火白字") });
  }
  if (darkGothicDarkWhitePct > 0) {
    extraWhiteEntries.push({ valuePct: darkGothicDarkWhitePct, element: 'dark', label: '幽魂·暗蚀 15% 暗白字' });
  }
  if (tacticalSelfWhitePct > 0) {
    extraWhiteEntries.push({
      valuePct: tacticalSelfWhitePct,
      element: 'inherit',
      label: tacticalFullAuraActive ? '战术光环 45% 白字' : '战术上衣 9% 白字',
    });
  }
  if (isHandCannon85) {
    extraWhiteEntries.push({ valuePct: 20, element: 'fire', label: caption("雷台司令手炮 20% 火白字") });
    descriptions.push(caption("雷台重装手炮：火/光强 +26，重炮手重火器技攻 +28%，20% 火白字"));
  }
  if (isChakra85) {
    extraWhiteEntries.push({ valuePct: 30, element: 'fire', label: '烈焰苦无 30% 火白字' });
    descriptions.push(caption("烈焰苦无：火强 +60，30% 火白字，六印轮转后 5s 内下一结印技冷却 ×0.8"));
  }
  if (isGreatElenoire) {
    descriptions.push(`${caption("大空痕剑-晨星：")}${ELENOIRE_WHITE_PCT}% 继承白字，择优光属性且暴击时额外爆伤 +25%`);
  }
  if (hasRefinedRing) {
    descriptions.push(
      allowSetBonuses
        ? caption("棱界遗忘指环：冷却 -15%，破招 +25%，非觉醒施放 5% 重置 R/T (1800刻内置CD)")
        : caption("棱界遗忘指环：冷却 -15%，破招 +25% (天梯禁用随机重置)")
    );
  }
  if (hasExecutionerNecklace) {
    descriptions.push(caption("伏击者颈环：破招 +22% 或 目标 ≤30% HP 时独立增伤 +22% (单次命中不叠加)"));
  }

  return {
    weaponRules,
    mode,
    jobId,
    formalSlots: formal,
    setCounts,
    fullSetActive,
    epicArmorCdrPct,
    refinedRingCdrPct,
    cataclysmBasicTrainingActive,
    cataclysmPeriodicResetActive,
    naturalGuardianSingleSlots,
    naturalGuardianFullStormActive,
    naturalGuardianAllElemBonus,
    naturalGuardianFireWhitePct,
    playerDarkResist,
    darkGothicConvertedDarkElem,
    darkGothicDarkWhitePct,
    tacticalSelfWhitePct,
    tacticalFullAuraActive,
    tacticalAuraMainStatBonus,
    tacticalAuraVitSprBonus,
    greatElenoireLightCritPct,
    refinedRingAwakeningResetActive,
    hasExecutionerNecklace,
    isHandCannon85,
    isChakra85,
    extraWhiteEntries,
    disabledReasons,
    descriptions,
  };
}
