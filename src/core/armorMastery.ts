import { epicSetBonuses } from './epicSets';
import { resolveFormalEquipmentSlots, type EquipmentCombatMode } from './equipmentEffects';
import { JOB_LABELS_CN, type OwnedGearInstance, type PlayerCampaignProfile } from './progression';
import type { ArmorMaterial, ClassId } from './types';

export type ArmorFiveSlot = 'top' | 'bottom' | 'shoulder' | 'belt' | 'shoes';

export const ARMOR_MASTERY_SLOT_WEIGHTS: Readonly<Record<ArmorFiveSlot, number>> = {
  top: 0.30,
  bottom: 0.25,
  shoulder: 0.20,
  belt: 0.125,
  shoes: 0.125,
};

export interface ResolvedArmorMastery {
  nativeMaterial: ArmorMaterial;
  mode: EquipmentCombatMode;
  matchingSlots: ArmorFiveSlot[];
  matchingCount: number;
  /** Raw sum of matching formal slot weights w in [0, 1.0]. */
  weightSum: number;
  /** True only when all 5 formal armor slots match nativeMaterial AND mode === 'campaign'. */
  resonanceActive: boolean;
  /** Effective multiplier k = resonanceActive ? 1.2 * w : w (max 1.20 in campaign, 1.00 in Arena). */
  effectiveK: number;
  castSpeedPct: number;
  attackSpeedPct: number;
  moveSpeedPct: number;
  physCritPct: number;
  magCritPct: number;
  critDmgPct: number;
  hitRecoveryBonus: number;
  maxHpPct: number;
  physDamageReductionPct: number;
  /** Plate 5/5 campaign cast hyper-armor: resists normal hitstun during cast_speed skills (still takes HP dmg; grabs & forced knockdowns still interrupt). */
  castHyperArmor: boolean;
}

const round6 = (n: number): number => Math.round(n * 1_000_000) / 1_000_000;

/**
 * Resolve v26 5-slot weighted armor mastery (B2-13, FINAL-DESIGN §4.3).
 * Uses strictly deduplicated formal armor slots (wrong-slot/duplicate/bag items never count).
 * Different sets with matching native material still count and resonate;
 * mixed materials in the same Epic set still count for Epic set bonuses separately.
 */
export function resolveArmorMastery(params: {
  jobId: ClassId | 'slayer_novice';
  mode: EquipmentCombatMode;
  profile: Pick<PlayerCampaignProfile, 'equipped' | 'extendedEquipped'>;
}): ResolvedArmorMastery {
  const { jobId, mode, profile } = params;
  const nativeMaterial = JOB_LABELS_CN[jobId].armorMastery;
  const formal = resolveFormalEquipmentSlots(profile, null);
  const slots: ArmorFiveSlot[] = ['top', 'bottom', 'shoulder', 'belt', 'shoes'];

  const matchingSlots: ArmorFiveSlot[] = [];
  let rawWeight = 0;
  for (const slot of slots) {
    const piece = formal[slot];
    if (piece && piece.armorMaterial === nativeMaterial) {
      matchingSlots.push(slot);
      rawWeight += ARMOR_MASTERY_SLOT_WEIGHTS[slot];
    }
  }

  const matchingCount = matchingSlots.length;
  const weightSum = round6(rawWeight);
  const resonanceActive = matchingCount === 5 && mode === 'campaign';
  const effectiveK = round6(resonanceActive ? weightSum * 1.2 : weightSum);

  let castSpeedPct = 0;
  let attackSpeedPct = 0;
  let moveSpeedPct = 0;
  let physCritPct = 0;
  let magCritPct = 0;
  let critDmgPct = 0;
  let hitRecoveryBonus = 0;
  let maxHpPct = 0;
  let physDamageReductionPct = 0;
  let castHyperArmor = false;

  if (effectiveK > 0) {
    switch (nativeMaterial) {
      case 'cloth':
        castSpeedPct = round6(25 * effectiveK);
        magCritPct = round6(10 * effectiveK);
        break;
      case 'leather':
        attackSpeedPct = round6(15 * effectiveK);
        moveSpeedPct = round6(15 * effectiveK);
        physCritPct = round6(12 * effectiveK);
        magCritPct = round6(12 * effectiveK);
        critDmgPct = round6(5 * effectiveK);
        break;
      case 'light':
        attackSpeedPct = round6(8 * effectiveK);
        hitRecoveryBonus = round6(150 * effectiveK);
        break;
      case 'heavy':
        maxHpPct = round6(20 * effectiveK);
        physDamageReductionPct = round6(6 * effectiveK);
        break;
      case 'plate':
        physDamageReductionPct = round6(10 * effectiveK);
        castHyperArmor = resonanceActive;
        break;
    }
  }

  return {
    nativeMaterial,
    mode,
    matchingSlots,
    matchingCount,
    weightSum,
    resonanceActive,
    effectiveK,
    castSpeedPct,
    attackSpeedPct,
    moveSpeedPct,
    physCritPct,
    magCritPct,
    critDmgPct,
    hitRecoveryBonus,
    maxHpPct,
    physDamageReductionPct,
    castHyperArmor,
  };
}

export interface ArmorConversionPreview {
  before: ResolvedArmorMastery;
  after: ResolvedArmorMastery;
  epicSetsBefore: string[];
  epicSetsAfter: string[];
  isWorn: boolean;
}

/** Pure read-only preview of converting one armor instance (worn or bag) to targetMaterial. */
export function previewArmorMaterialConversion(
  profile: PlayerCampaignProfile,
  targetItem: OwnedGearInstance,
  targetMaterial: ArmorMaterial,
  mode: EquipmentCombatMode = 'campaign',
): ArmorConversionPreview {
  const before = resolveArmorMastery({ jobId: profile.jobId, mode, profile });
  const epicSetsBefore = epicSetBonuses(profile).labels;
  const formal = resolveFormalEquipmentSlots(profile, null);
  const slots: ArmorFiveSlot[] = ['top', 'bottom', 'shoulder', 'belt', 'shoes'];
  const isWorn = slots.some((s) => formal[s]?.uid === targetItem.uid);

  if (!isWorn) {
    return {
      before,
      after: before,
      epicSetsBefore,
      epicSetsAfter: epicSetsBefore,
      isWorn: false,
    };
  }

  const clone = JSON.parse(JSON.stringify(profile)) as PlayerCampaignProfile;
  if (clone.equipped.armor?.uid === targetItem.uid) {
    clone.equipped.armor.armorMaterial = targetMaterial;
  }
  for (const s of slots) {
    if (clone.extendedEquipped?.[s]?.uid === targetItem.uid) {
      clone.extendedEquipped[s]!.armorMaterial = targetMaterial;
    }
  }
  const after = resolveArmorMastery({ jobId: clone.jobId, mode, profile: clone });
  const epicSetsAfter = epicSetBonuses(clone).labels;
  return { before, after, epicSetsBefore, epicSetsAfter, isWorn: true };
}
