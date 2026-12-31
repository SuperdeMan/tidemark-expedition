import { caption } from './displayNames';
import { campaignMaps } from './journey';
import { gearSlot } from './expeditionGear';
import type { DungeonDefinition, M1CampaignData } from './m1Data';
import {
  JOB_LABELS_CN,
  instantiateGear,
  type ExtendedGearSlot,
  type GearTemplate,
  type OwnedGearInstance,
  type PlayerCampaignProfile,
} from './progression';
import { SeededPRNG } from './rng';

export const GABRIEL_PROC_CHANCE = 0.12;
export const GABRIEL_PITY_MISS_THRESHOLD = 7; // 8th qualifying clear guaranteed!
export const DANJIN_PITY_RARE_STREAK = 9;     // 10th pull guaranteed unique/legendary!
export const DANJIN_BASE_WEIGHTS = { rare: 75, unique: 23, legendary: 2 } as const;

export type GabrielOfferKind = 'enchant_orb' | 'rune_material_pack';

export interface GabrielOfferLine {
  readonly offerKey: string; // `${characterId}:${runId}:${offerIndex}`
  readonly offerIndex: 0 | 1;
  readonly kind: GabrielOfferKind;
  readonly title: string;
  readonly sourceId: string;
  readonly quantity: number;
  readonly listPriceGold: number;
  readonly finalPriceGold: number;
  readonly discountPct: number;
  readonly applicableJobId: string;
  readonly catalogVersion: number;
  readonly materialGrant?: {
    readonly furnaceCoals: number;
    readonly colorlessCubes: number;
    readonly coloredCubes: number;
  };
  purchased: boolean;
}

export interface GabrielShopOfferSession {
  readonly characterId: string;
  readonly runId: string;
  readonly dungeonId: string;
  readonly baseGoldG: number;
  readonly lines: GabrielOfferLine[];
  closed: boolean;
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 16777619) >>> 0;
  }
  return h === 0 ? 1 : h;
}

/**
 * C4-29: Pre-roll Gabriel Secret Shop on a valid main-story clear using an ISOLATED RNG stream!
 * - Requires advanced job (`jobId !== 'slayer_novice'`), `level >= 18`, and a main-story campaign dungeon.
 * - 12% base chance, guaranteed after 7 consecutive misses (8th clear).
 * - If zero valid items exist, does NOT consume pity!
 */
export function preRollGabrielOffer(params: {
  profile: PlayerCampaignProfile;
  world: M1CampaignData;
  dungeon: DungeonDefinition;
  runId: string;
  runSeed: number;
  priorMissStreak: number;
}): {
  appeared: boolean;
  nextMissStreak: number;
  session: GabrielShopOfferSession | null;
} {
  const { profile, world, dungeon, runId, runSeed, priorMissStreak } = params;
  const mainIds = new Set(campaignMaps(world).map((d) => d.id));
  if (profile.jobId === 'slayer_novice' || profile.level < 18 || !mainIds.has(dungeon.id)) {
    return { appeared: false, nextMissStreak: priorMissStreak, session: null };
  }

  const rng = new SeededPRNG(hashSeed(`gabriel:${runSeed}:${profile.characterId}:${runId}`));
  const pityTriggered = priorMissStreak >= GABRIEL_PITY_MISS_THRESHOLD;
  const rolled = pityTriggered || rng.chance(GABRIEL_PROC_CHANCE);
  if (!rolled) {
    return { appeared: false, nextMissStreak: priorMissStreak + 1, session: null };
  }

  const G = Math.max(1000, Math.round(dungeon.goldReward));
  const lines: GabrielOfferLine[] = [];

  // Line 0: Applicable Monster Card / Enchant Orb from unlocked/available catalog (2G -> ceil(1.5G))
  const eligibleCards = world.monsterCards.filter((c) => c.targetSlot === 'weapon' || c.targetSlot === 'armor');
  if (eligibleCards.length > 0) {
    const picked = eligibleCards[rng.nextInt(0, eligibleCards.length - 1)]!;
    const listPrice = 2 * G;
    const finalPrice = Math.ceil(1.5 * G);
    lines.push({
      offerKey: `${profile.characterId}:${runId}:0`,
      offerIndex: 0,
      kind: 'enchant_orb',
      title: `${caption("游商里德特供宝珠 · ")}${picked.name}`,
      sourceId: picked.id,
      quantity: 1,
      listPriceGold: listPrice,
      finalPriceGold: finalPrice,
      discountPct: 25,
      applicableJobId: profile.jobId,
      catalogVersion: 1,
      purchased: false,
    });
  }

  // Line 1: Real consumable rune/forge material pack tied to job's CP talismans (3G -> 2G; never charges for free slots!)
  const jobTalisman = world.cpTalismans.find((t) => t.classId === profile.jobId);
  if (jobTalisman) {
    lines.push({
      offerKey: `${profile.characterId}:${runId}:1`,
      offerIndex: 1,
      kind: 'rune_material_pack',
      title: `符文淬炼材料包（适配 ${jobTalisman.name}）`,
      sourceId: jobTalisman.id,
      quantity: 1,
      listPriceGold: 3 * G,
      finalPriceGold: 2 * G,
      discountPct: 33,
      applicableJobId: profile.jobId,
      catalogVersion: 1,
      materialGrant: {
        furnaceCoals: Math.max(12, Math.round(profile.level * 0.4)),
        colorlessCubes: 30,
        coloredCubes: 10,
      },
      purchased: false,
    });
  }

  // Zero legal offers MUST NOT consume pity!
  if (lines.length === 0) {
    return { appeared: false, nextMissStreak: priorMissStreak, session: null };
  }

  return {
    appeared: true,
    nextMissStreak: 0,
    session: {
      characterId: profile.characterId,
      runId,
      dungeonId: dungeon.id,
      baseGoldG: G,
      lines,
      closed: false,
    },
  };
}

/** Pure purchase validator & candidate applier for a single Gabriel offer line (one purchase per line!). */
export function purchaseGabrielOfferLine(params: {
  candidate: PlayerCampaignProfile;
  session: GabrielShopOfferSession;
  offerIndex: 0 | 1;
}): { ok: boolean; reason?: string; goldSpent?: number } {
  const { candidate, session, offerIndex } = params;
  if (session.closed) return { ok: false, reason: caption("游商里德黑市已关闭。") };
  if (session.characterId !== candidate.characterId) return { ok: false, reason: '报价归属角色不匹配。' };
  const line = session.lines.find((l) => l.offerIndex === offerIndex);
  if (!line) return { ok: false, reason: '未找到对应报价行。' };
  if (line.purchased) return { ok: false, reason: '该特供商品每单限购一次。' };
  if (line.applicableJobId !== candidate.jobId) return { ok: false, reason: '当前职业与该报价适用职业不一致。' };
  if (candidate.materials.gold < line.finalPriceGold) {
    return { ok: false, reason: `金币不足（需要 ${line.finalPriceGold}，当前 ${candidate.materials.gold}）。` };
  }

  candidate.materials.gold -= line.finalPriceGold;
  if (line.kind === 'enchant_orb') {
    candidate.ownedCards[line.sourceId] = (candidate.ownedCards[line.sourceId] ?? 0) + line.quantity;
  } else if (line.materialGrant) {
    candidate.materials.furnaceCoals += line.materialGrant.furnaceCoals;
    candidate.materials.colorlessCubes += line.materialGrant.colorlessCubes;
    candidate.materials.coloredCubes += line.materialGrant.coloredCubes;
  }
  line.purchased = true;
  return { ok: true, goldSpent: line.finalPriceGold };
}

// ======================== C4-30: Danjin Pots (Filtered Pool, Preview & 10-Pull Pity) ========================

export interface DanjinSlotPoolPreview {
  readonly slot: ExtendedGearSlot;
  readonly enabled: boolean;
  readonly disabledReason?: string;
  readonly priceGold: number;
  readonly candidateCount: number;
  readonly rarityWeights: Readonly<Record<'rare' | 'unique' | 'legendary', number>>; // Normalized probabilities summing to 1 (0 if disabled)
  readonly rarityCounts: Readonly<Record<'rare' | 'unique' | 'legendary', number>>;
  readonly candidatesByRarity: Readonly<Record<'rare' | 'unique' | 'legendary', readonly GearTemplate[]>>;
}

export function computeDanjinBaseGoldG(profile: PlayerCampaignProfile, world: M1CampaignData): number {
  const main = campaignMaps(world);
  let best = 1400;
  for (const d of main) {
    if (profile.clearedDungeons.includes(d.id) && d.recommendedLevel[0] <= profile.level) {
      best = Math.max(best, d.goldReward);
    }
  }
  return best;
}

// The 2,506-item catalogue is shared by the whole campaign. Index the static
// eligibility rules by catalogue identity and slot, keeping the original RNG
// order. Price, level, balance, pity and bag capacity remain live on every pull.
const danjinPools = new WeakMap<readonly GearTemplate[], {
  size: number;
  slots: Map<string, readonly GearTemplate[]>;
}>();

function danjinTemplates(pool: readonly GearTemplate[], slot: ExtendedGearSlot, job: PlayerCampaignProfile['jobId']){
  let index=danjinPools.get(pool);
  if(!index || index.size!==pool.length){
    index={size:pool.length,slots:new Map()};
    danjinPools.set(pool,index);
  }
  const key=slot==='weapon'?'weapon/'+job:slot;
  let eligible=index.slots.get(key);
  if(!eligible){
    const allowed=JOB_LABELS_CN[job].allowedWeapons;
    eligible=pool.filter(item=>
      !item.dropSource &&
      (item.rarity==='rare'||item.rarity==='unique'||item.rarity==='legendary') &&
      !item.id.startsWith('starter_') && !item.id.startsWith('m4_shengyao_') && !item.id.startsWith('m4_savior_') &&
      gearSlot(item)===slot && (slot!=='weapon'||!item.weaponSubType||allowed.includes(item.weaponSubType)));
    index.slots.set(key,eligible);
  }
  return eligible;
}

export function previewDanjinSlotPool(
  profile: PlayerCampaignProfile,
  world: M1CampaignData,
  slot: ExtendedGearSlot,
): DanjinSlotPoolPreview {
  const G = computeDanjinBaseGoldG(profile, world);
  const priceGold = Math.ceil(1.5 * G);
  const filtered = danjinTemplates(world.gearPool,slot,profile.jobId).filter(item=>item.levelReq<=profile.level);

  const byRarity: Record<'rare' | 'unique' | 'legendary', GearTemplate[]> = {
    rare: [],
    unique: [],
    legendary: [],
  };
  for (const g of filtered) {
    byRarity[g.rarity as 'rare' | 'unique' | 'legendary'].push(g);
  }
  const availableRarities = (['rare', 'unique', 'legendary'] as const).filter((r) => byRarity[r].length > 0);
  const enabled = availableRarities.length >= 2;

  let rawWeightSum = 0;
  for (const r of availableRarities) rawWeightSum += DANJIN_BASE_WEIGHTS[r];
  const rarityWeights: Record<'rare' | 'unique' | 'legendary', number> = {
    rare: enabled && byRarity.rare.length > 0 ? DANJIN_BASE_WEIGHTS.rare / rawWeightSum : 0,
    unique: enabled && byRarity.unique.length > 0 ? DANJIN_BASE_WEIGHTS.unique / rawWeightSum : 0,
    legendary: enabled && byRarity.legendary.length > 0 ? DANJIN_BASE_WEIGHTS.legendary / rawWeightSum : 0,
  };

  return {
    slot,
    enabled,
    ...(!enabled
      ? {
          disabledReason:
            filtered.length === 0
              ? '当前等级与职业暂无该部位可开罐模板（请通过地下城掉落或工坊获取）。'
              : '该部位当前仅有一种品质可用，暂不开放多品质随机开罐（请改用定向工坊兑换）。',
        }
      : {}),
    priceGold,
    candidateCount: filtered.length,
    rarityWeights,
    rarityCounts: {
      rare: byRarity.rare.length,
      unique: byRarity.unique.length,
      legendary: byRarity.legendary.length,
    },
    candidatesByRarity: byRarity,
  };
}

export interface DanjinOpenResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly item?: OwnedGearInstance;
  readonly goldSpent?: number;
  readonly pityTriggered?: boolean;
  readonly nextRareStreak?: number;
  readonly nextPullSeq?: number;
}

/**
 * C4-30: Deterministic, atomic Danjin Pot pull on a candidate profile!
 * - Checks enabled pool (>=2 rarities), gold, optional caller-specified capacity, and derives pull strictly from `(characterId, slot, pullSeq)`.
 * - 9 consecutive rare pulls guarantee unique or legendary on 10th pull; pulling unique/legendary resets streak to 0!
 */
export function openDanjinPotOnCandidate(params: {
  candidate: PlayerCampaignProfile;
  world: M1CampaignData;
  slot: ExtendedGearSlot;
  maxInventorySize?: number;
}): DanjinOpenResult {
  const { candidate, world, slot, maxInventorySize = Number.POSITIVE_INFINITY } = params;
  const preview = previewDanjinSlotPool(candidate, world, slot);
  if (!preview.enabled) {
    return { ok: false, reason: preview.disabledReason ?? '该部位暂未开放开罐。' };
  }
  if (candidate.inventory.length >= maxInventorySize) {
    return { ok: false, reason: '背包已满，请先清理装备后再开罐。' };
  }
  if (candidate.materials.gold < preview.priceGold) {
    return { ok: false, reason: `金币不足（需要 ${preview.priceGold}，当前 ${candidate.materials.gold}）。` };
  }

  if (!candidate.danjinState) {
    candidate.danjinState = { pullSeq: 0, rareStreakBySlot: {} };
  }
  const pullSeq = (candidate.danjinState.pullSeq ?? 0) + 1;
  const prevStreak = candidate.danjinState.rareStreakBySlot[slot] ?? 0;
  const rng = new SeededPRNG(hashSeed(`danjin:${candidate.characterId}:${slot}:${pullSeq}`));

  let chosenRarity: 'rare' | 'unique' | 'legendary';
  let pityTriggered = false;
  const highRarities = (['unique', 'legendary'] as const).filter((r) => preview.candidatesByRarity[r].length > 0);
  if (prevStreak >= DANJIN_PITY_RARE_STREAK && highRarities.length > 0) {
    pityTriggered = true;
    const highWeightSum = highRarities.reduce((s, r) => s + DANJIN_BASE_WEIGHTS[r], 0);
    const roll = rng.nextFloat() * highWeightSum;
    chosenRarity = highRarities.length === 1 || roll < DANJIN_BASE_WEIGHTS[highRarities[0]!]
      ? highRarities[0]!
      : highRarities[1]!;
  } else {
    const roll = rng.nextFloat();
    if (roll < preview.rarityWeights.rare) chosenRarity = 'rare';
    else if (roll < preview.rarityWeights.rare + preview.rarityWeights.unique) chosenRarity = 'unique';
    else chosenRarity = 'legendary';
  }

  const bucket = preview.candidatesByRarity[chosenRarity];
  const tpl = bucket[rng.nextInt(0, bucket.length - 1)]!;
  const uid = `danjin_${candidate.characterId}_${slot}_${pullSeq}`;
  const item = instantiateGear(tpl, uid);

  candidate.materials.gold -= preview.priceGold;
  candidate.inventory.push(item);
  candidate.danjinState.pullSeq = pullSeq;
  const nextStreak = chosenRarity === 'rare' ? prevStreak + 1 : 0;
  candidate.danjinState.rareStreakBySlot[slot] = nextStreak;

  return {
    ok: true,
    item,
    goldSpent: preview.priceGold,
    pityTriggered,
    nextRareStreak: nextStreak,
    nextPullSeq: pullSeq,
  };
}

// ======================== V35 (WS-D P2): Consumable Supply Shop ========================

export type SupplyShopItemId = 'remiKiss' | 'warlordPotion' | 'fateCoin' | 'worldToy';

export interface SupplyShopOffer {
  readonly id: SupplyShopItemId;
  readonly name: string;
  readonly batch: number;
  readonly priceGold: number;
  readonly desc: string;
}

export const CONSUMABLE_SUPPLY_CATALOG: Readonly<Record<SupplyShopItemId, SupplyShopOffer>> = {
  remiKiss: {
    id: 'remiKiss',
    name: '旅者的甘露 ×5',
    batch: 5,
    priceGold: 2000,
    desc: '[1] 恢复35%血蓝并解除异常 (+6s 免疫)',
  },
  warlordPotion: {
    id: 'warlordPotion',
    name: '斗神之吼秘药 ×3',
    batch: 3,
    priceGold: 3600,
    desc: '[2] +12% 技能攻击力 60s',
  },
  fateCoin: {
    id: 'fateCoin',
    name: '命运硬币 ×5',
    batch: 5,
    priceGold: 1500,
    desc: '[3] 50% 恢复+力量 或 50% 落雷自损',
  },
  worldToy: {
    id: 'worldToy',
    name: '净化铃 ×3',
    batch: 3,
    priceGold: 3000,
    desc: '[6] 立即净化全部异常并免疫 10s (15s CD)',
  },
};

/** Pure gold-only consumable supply purchase validator & candidate applier (never mutates Gabriel/Danjin state). */
export function purchaseConsumableSupply(params: {
  candidate: PlayerCampaignProfile;
  itemId: SupplyShopItemId;
  batches?: number;
}): { ok: boolean; reason?: string; goldSpent?: number; granted?: number } {
  const { candidate, itemId, batches = 1 } = params;
  const offer = CONSUMABLE_SUPPLY_CATALOG[itemId];
  if (!offer) return { ok: false, reason: '未找到对应补给品。' };
  const qty = Math.floor(batches);
  if (!Number.isFinite(qty) || qty < 1) {
    return { ok: false, reason: '购买份数必须为正整数。' };
  }
  const totalGold = offer.priceGold * qty;
  if (candidate.materials.gold < totalGold) {
    return {
      ok: false,
      reason: `金币不足（需要 ${totalGold}，当前 ${candidate.materials.gold}）。`,
    };
  }
  const granted = offer.batch * qty;
  candidate.materials.gold -= totalGold;
  candidate.consumables[itemId] = (candidate.consumables[itemId] ?? 0) + granted;
  return { ok: true, goldSpent: totalGold, granted };
}
