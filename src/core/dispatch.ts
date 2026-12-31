import type { M1CampaignData } from './m1Data';
import type { PlayerCampaignProfile } from './progression';

export const DISPATCH_ROOMS_PER_GRANT = 10;

export interface DispatchGrantMaterials {
  readonly colorlessCubes: number;
  readonly hellTickets: number;
  readonly interdimensionalFragments: number;
}

export interface ActiveDispatchOrder {
  readonly orderId: string;
  readonly version: number;
  readonly dispatchedCharacterId: string;
  readonly regionId: string;
  readonly regionName: string;
  readonly unlockedHellTickets: boolean;
  readonly unlockedFragments: boolean;
  accumulatedRooms: number;
  totalGrantsIssued: number;
}

export interface DispatchRewardReceipt {
  readonly receiptId: string;
  readonly orderId: string;
  readonly targetCharacterId: string;
  readonly grantsCount: number;
  readonly materials: DispatchGrantMaterials;
  claimed: boolean;
}

export function checkDispatchEligibility(params: {
  candidateAlt: PlayerCampaignProfile;
  regionId: string;
  world: M1CampaignData;
  activeMainCharacterId: string;
  companionCharacterIds?: ReadonlySet<string>;
  garrisonCharacterIds?: ReadonlySet<string>;
  existingOrder?: ActiveDispatchOrder | null;
}): { ok: boolean; reason?: string; unlockedHellTickets?: boolean; unlockedFragments?: boolean } {
  const { candidateAlt, regionId, world, activeMainCharacterId } = params;
  if (params.existingOrder) {
    return { ok: false, reason: '当前已有进行中的冒险团派遣任务（本批开放 1 条派遣槽）。' };
  }
  if (candidateAlt.characterId === activeMainCharacterId) {
    return { ok: false, reason: '当前主控角色不能派出派遣，请先切换其他角色。' };
  }
  if (params.companionCharacterIds?.has(candidateAlt.characterId)) {
    return { ok: false, reason: '该角色已编入同行副官，无法同时派遣。' };
  }
  if (params.garrisonCharacterIds?.has(candidateAlt.characterId)) {
    return { ok: false, reason: '该角色正在攻坚守备队中锁定，无法同时派遣。' };
  }
  const regionDungeons = world.dungeons.filter((d) => d.region === regionId);
  if (regionDungeons.length === 0) {
    return { ok: false, reason: '未知的派遣区域。' };
  }
  const hasClearedInRegion = regionDungeons.some((d) => candidateAlt.clearedDungeons.includes(d.id));
  if (!hasClearedInRegion) {
    return { ok: false, reason: '派遣角色必须亲自通关过该区域至少一关才能前往驻守。' };
  }
  const unlockedHellTickets = candidateAlt.level >= 50 || candidateAlt.clearedDungeons.includes('snow_skasa_lair');
  const unlockedFragments = candidateAlt.level >= 70 || candidateAlt.clearedDungeons.some((id) => id.startsWith('ov_'));
  return { ok: true, unlockedHellTickets, unlockedFragments };
}

export function startDispatchOrder(params: {
  candidateAlt: PlayerCampaignProfile;
  regionId: string;
  regionName: string;
  world: M1CampaignData;
  activeMainCharacterId: string;
  orderVersion: number;
  companionCharacterIds?: ReadonlySet<string>;
  garrisonCharacterIds?: ReadonlySet<string>;
  existingOrder?: ActiveDispatchOrder | null;
  /** R13: Restore preserved room-count remainder from a previous recall! */
  initialAccumulatedRooms?: number;
}): { ok: boolean; reason?: string; order?: ActiveDispatchOrder } {
  const check = checkDispatchEligibility(params);
  if (!check.ok) return { ok: false, reason: check.reason };
  return {
    ok: true,
    order: {
      orderId: `disp_${params.candidateAlt.characterId}_v${params.orderVersion}`,
      version: params.orderVersion,
      dispatchedCharacterId: params.candidateAlt.characterId,
      regionId: params.regionId,
      regionName: params.regionName,
      unlockedHellTickets: Boolean(check.unlockedHellTickets),
      unlockedFragments: Boolean(check.unlockedFragments),
      accumulatedRooms: Math.max(0, Math.floor(params.initialAccumulatedRooms ?? 0)),
      totalGrantsIssued: 0,
    },
  };
}

/**
 * R13: Recall the active dispatch order while preserving its accumulated room remainder on the account ledger!
 */
export function recallDispatchOrder(
  ledger: import('./adventureClub').AccountClubAndDispatchLedger,
): { recalled: boolean; characterId?: string; savedRemainder: number } {
  const order = ledger.activeDispatch;
  if (!order) return { recalled: false, savedRemainder: 0 };
  const remainder = Math.max(0, Math.floor(order.accumulatedRooms));
  (ledger.dispatchRemainderByAlt ??= {})[order.dispatchedCharacterId] = remainder;
  ledger.activeDispatch = null;
  return { recalled: true, characterId: order.dispatchedCharacterId, savedRemainder: remainder };
}

/**
 * C4-32: Advance active dispatch strictly by newly cleared valid main-story rooms (NEVER wall-clock time!).
 * - Every 10 rooms yields `{ colorlessCubes: 20, hellTickets: 1 (if unlocked), interdimensionalFragments: 1 (if unlocked) }`.
 * - Exact integer carry-over: e.g. 23 rooms -> 2 grants, remainder 3!
 */
export function advanceDispatchByClearedRooms(
  order: ActiveDispatchOrder,
  newlyClearedRooms: number,
  targetCharacterId: string,
): { grantsIssued: number; remainderRooms: number; receipt: DispatchRewardReceipt | null } {
  const add = Math.max(0, Math.floor(newlyClearedRooms));
  order.accumulatedRooms += add;
  const grants = Math.floor(order.accumulatedRooms / DISPATCH_ROOMS_PER_GRANT);
  if (grants <= 0) {
    return { grantsIssued: 0, remainderRooms: order.accumulatedRooms, receipt: null };
  }
  order.accumulatedRooms -= grants * DISPATCH_ROOMS_PER_GRANT;
  order.totalGrantsIssued += grants;
  const receipt: DispatchRewardReceipt = {
    receiptId: `${order.orderId}:g${order.totalGrantsIssued}`,
    orderId: order.orderId,
    targetCharacterId,
    grantsCount: grants,
    materials: {
      colorlessCubes: 20 * grants,
      hellTickets: order.unlockedHellTickets ? 1 * grants : 0,
      interdimensionalFragments: order.unlockedFragments ? 1 * grants : 0,
    },
    claimed: false,
  };
  return { grantsIssued: grants, remainderRooms: order.accumulatedRooms, receipt };
}

/** C01: Stable character-bound delivery credential for idempotent two-phase dispatch receipt claims. */
export function dispatchReceiptCredential(
  receipt: Pick<DispatchRewardReceipt, 'receiptId' | 'targetCharacterId'>,
): string {
  return `${receipt.targetCharacterId}:${receipt.receiptId}`;
}

/** Claim a dispatch receipt onto its target character once (idempotent via stable credential!). */
export function claimDispatchReceipt(
  candidate: PlayerCampaignProfile,
  receipt: DispatchRewardReceipt,
): { ok: boolean; alreadyCredited?: boolean; reason?: string } {
  if (receipt.targetCharacterId !== candidate.characterId) {
    return { ok: false, reason: '回执所属角色不匹配。' };
  }
  const cred = dispatchReceiptCredential(receipt);
  const claimedIds = (candidate.claimedDispatchReceiptIds ??= []);
  if (claimedIds.includes(cred)) {
    receipt.claimed = true;
    return { ok: false, alreadyCredited: true, reason: '该派遣物资已发放至当前角色（无需重复领取）。' };
  }
  if (receipt.claimed) return { ok: false, reason: '该派遣物资回执已领取。' };
  candidate.materials.colorlessCubes += receipt.materials.colorlessCubes;
  candidate.materials.hellInvitations += receipt.materials.hellTickets;
  candidate.materials.interdimensionalFragments =
    (candidate.materials.interdimensionalFragments ?? 0) + receipt.materials.interdimensionalFragments;
  claimedIds.push(cred);
  if (claimedIds.length > 1000) {
    claimedIds.splice(0, claimedIds.length - 1000);
  }
  receipt.claimed = true;
  return { ok: true };
}

/** Check if switching active character to `targetCharacterId` is blocked by an active dispatch (must recall first!). */
export function canSwitchToCharacterRespectingDispatch(
  targetCharacterId: string,
  activeOrder: ActiveDispatchOrder | null,
): { allowed: boolean; reason?: string } {
  if (activeOrder && activeOrder.dispatchedCharacterId === targetCharacterId) {
    return { allowed: false, reason: '该角色正在执行冒险团派遣，请先召回后再切换出战。' };
  }
  return { allowed: true };
}
