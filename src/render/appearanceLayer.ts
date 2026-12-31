import { armorSetKeys, epicSets, type ArmorSetKey } from '@core/epicSets';
import type { ExtendedGearSlot, OwnedGearInstance, PlayerCampaignProfile } from '@core/progression';
import rawAppearance from '@data/art/appearance.json';

export const AVATAR_WING_SPEC = rawAppearance.wingSpec;

export function avatarWingFrame(tick: number): number {
  return Math.floor(Math.max(0, tick) / AVATAR_WING_SPEC.framePeriodTicks) % AVATAR_WING_SPEC.grid[0];
}

export type FivePieceSetVisualKey = ArmorSetKey;

export type AppearanceLayerSlot =
  | 'backWing'
  | 'setBack'
  | 'bodyCoat'
  | 'frontWeapon'
  | 'foreground'
  | 'nameTitle';

export interface AppearanceVisibilityOptions {
  readonly hideAvatar?: boolean;
  readonly hideWings?: boolean;
  readonly hideAura?: boolean;
  readonly hideTitle?: boolean;
  readonly hideCreature?: boolean;
}

export interface ResolvedAppearancePlan {
  readonly activeFivePieceSet: FivePieceSetVisualKey | null;
  readonly setMotif: string | null;
  readonly primaryColor: number;
  readonly accentColor: number;
  readonly avatarOverridesBody: boolean;
  readonly zOrder: readonly AppearanceLayerSlot[];
  readonly visibleLayers: Readonly<Record<AppearanceLayerSlot, boolean>>;
  readonly wingFrameIndex: number;
  readonly showAura: boolean;
  readonly showTitle: boolean;
  readonly showCreature: boolean;
}

const ARMOR_FIVE_SLOTS: readonly ExtendedGearSlot[] = ['top', 'bottom', 'shoulder', 'belt', 'shoes'];

function parseHexColor(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16) || 0xffffff;
}

/**
 * C2-11: Strict 5-of-5 equipped original check for the five-piece Epic armor sets.
 * - Requires all 5 distinct armor slots (`top/bottom/shoulder/belt/shoes`) occupied by 5 distinct UIDs matching the same set.
 * - 4/5, mixed sets, duplicate UIDs, or inventory-only holdings NEVER trigger!
 */
export function resolveActiveFivePieceSetVisual(
  profile: Pick<PlayerCampaignProfile, 'extendedEquipped'> & { equipped?: PlayerCampaignProfile['equipped'] },
): FivePieceSetVisualKey | null {
  for (const key of armorSetKeys) {
    const def = epicSets.find((s) => s.key === key);
    if (!def || def.slots.length !== 5) continue;
    const seenUids = new Set<string>();
    let matched = 0;
    for (let i = 0; i < ARMOR_FIVE_SLOTS.length; i++) {
      const slot = ARMOR_FIVE_SLOTS[i]!;
      const piece: OwnedGearInstance | null | undefined =
        profile.extendedEquipped?.[slot] ?? (slot === 'top' ? profile.equipped?.armor : null);
      if (!piece || !piece.uid || seenUids.has(piece.uid)) break;
      if (piece.templateId !== def.ids[i]) break;
      seenUids.add(piece.uid);
      matched += 1;
    }
    if (matched === 5) return key;
  }
  return null;
}

/** Resolve deterministic render layer plan (pure visual projection; zero stat or gameplay mutations). */
export function resolveAppearancePlan(
  profile: Pick<PlayerCampaignProfile, 'extendedEquipped'> & {
    equipped?: PlayerCampaignProfile['equipped'];
  },
  tick: number,
  visibility: AppearanceVisibilityOptions = {},
): ResolvedAppearancePlan {
  const activeSet = resolveActiveFivePieceSetVisual(profile);
  const specMap = rawAppearance.epicSets as Record<
    FivePieceSetVisualKey,
    { motif: string; primaryColor: string; accentColor: string }
  >;
  const spec = activeSet ? specMap[activeSet] : null;
  const hasAvatar = Boolean(profile.extendedEquipped?.avatar) && !visibility.hideAvatar;
  const hasAura = Boolean(profile.extendedEquipped?.aura) && !visibility.hideAura;
  const hasTitle = Boolean(profile.extendedEquipped?.title) && !visibility.hideTitle;
  const hasCreature = Boolean(profile.extendedEquipped?.creature) && !visibility.hideCreature;
  // G04: Sky/Rare Avatar outfit wears the translucent back wings; Aura renders the ground halo only!
  const showBackWing = hasAvatar && !visibility.hideWings;
  const wingFrameIndex = avatarWingFrame(tick);

  return {
    activeFivePieceSet: activeSet,
    setMotif: spec?.motif ?? null,
    primaryColor: spec ? parseHexColor(spec.primaryColor) : 0x000000,
    accentColor: spec ? parseHexColor(spec.accentColor) : 0x000000,
    avatarOverridesBody: hasAvatar,
    zOrder: rawAppearance.zOrder as readonly AppearanceLayerSlot[],
    visibleLayers: {
      backWing: showBackWing,
      setBack: activeSet !== null,
      bodyCoat: true,
      frontWeapon: true,
      foreground: hasAura || activeSet !== null,
      nameTitle: hasTitle,
    },
    wingFrameIndex,
    showAura: hasAura,
    showTitle: hasTitle,
    showCreature: hasCreature,
  };
}

// Town and combat share these sprite bounds. In both views the origin is the
// character's foot, and the backpiece stays between the wings and the coat.
const crestBounds:Record<ArmorSetKey,readonly [number,number,number]>={
  clock:[0,-69,106], storm:[0,-66,107], moon:[0,-65,105], banner:[-17,-60,110],
  forge:[0,-61,108], blood:[0,-63,113], web:[0,-65,105], astral:[0,-70,104],
  tempest:[0,-56,106], shade:[0,-58,100], stride:[0,-28,79], crown:[0,-108,52],
};

export function armorCrest(key:ArmorSetKey){
  return rawAppearance.epicSets[key].image;
}

export function armorCrestPose(key:ArmorSetKey,tick:number){
  const [x,base,size]=crestBounds[key];
  const phase=tick*.06;
  const bob=key==='crown'||key==='moon'||key==='blood'||key==='shade'||key==='tempest';
  const rotation=key==='clock'?phase*.4:key==='astral'?phase*.23:
    key==='web' ? .12*Math.sin(phase) : key==='banner' ? .04*Math.sin(phase) : 0;
  const y=base+(bob?Math.sin(phase)*3:0);
  return {x,y,size,rotation,alpha:.75+Math.sin(phase)*.09};
}
