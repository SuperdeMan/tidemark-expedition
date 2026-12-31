import type { PlayerCampaignProfile } from './progression';

export const ADVENTURE_CLUB_MAX_LEVEL = 30;
export const ADVENTURE_CLUB_MAX_FOUR_STAT = 300;
export const MAX_CHAR_LEVEL_FOR_ALT_BONUS = 85;

/** Cumulative Adventure Club XP threshold for level L (1..30): `5 * (L - 1) * (L + 2)`. */
export function adventureClubThresholdForLevel(level: number): number {
  const L = Math.max(1, Math.min(ADVENTURE_CLUB_MAX_LEVEL, Math.floor(level)));
  if (L <= 1) return 0;
  return 5 * (L - 1) * (L + 2);
}

export interface AdventureClubLevelInfo {
  readonly level: number;
  readonly totalExp: number;
  readonly currentLevelExp: number;
  readonly nextLevelThreshold: number;
  readonly statBonusAllFour: number; // STR, INT, VIT, SPR each!
  readonly vitSprDrPct: number;      // Projected ONCE: floor(statBonus / 100) -> max +3%!
}

/** Resolve Adventure Club level (1..30) and all-four-stat projection from cumulative XP. */
export function resolveAdventureClubProgress(totalExp = 0): AdventureClubLevelInfo {
  const safeExp = Math.max(0, Math.floor(totalExp));
  let level = 1;
  while (level < ADVENTURE_CLUB_MAX_LEVEL && safeExp >= adventureClubThresholdForLevel(level + 1)) {
    level += 1;
  }
  const statBonusAllFour = Math.floor((ADVENTURE_CLUB_MAX_FOUR_STAT * (level - 1)) / (ADVENTURE_CLUB_MAX_LEVEL - 1));
  const vitSprDrPct = Math.floor(statBonusAllFour / 100); // 100 pts -> +1%, +300 -> +3% once!
  const currentFloor = adventureClubThresholdForLevel(level);
  const nextThreshold = level >= ADVENTURE_CLUB_MAX_LEVEL ? currentFloor : adventureClubThresholdForLevel(level + 1);
  return {
    level,
    totalExp: safeExp,
    currentLevelExp: safeExp - currentFloor,
    nextLevelThreshold: nextThreshold,
    statBonusAllFour,
    vitSprDrPct,
  };
}

/** Calculate Adventure Club XP gain from a valid main-story run (`+1` per cleared room, `+2` on clear). */
export function computeAdventureClubRunExp(clearedValidRoomCount: number, isValidMainClear: boolean): number {
  return Math.max(0, Math.floor(clearedValidRoomCount)) + (isValidMainClear ? 2 : 0);
}

/**
 * C4-31: Compute frozen Alt EXP Bonus % at departure for a character.
 * - Counts unique OTHER characters at Lv.85 by `characterId` (never by job count or slot count).
 * - Non-max character gets `min(150, 30 * N)%`; max-level (Lv.85) character itself gets `0%`!
 */
export function computeAltExpBonusPct(
  activeCharacter: Pick<PlayerCampaignProfile, 'characterId' | 'level'>,
  allRosterProfiles: readonly Pick<PlayerCampaignProfile, 'characterId' | 'level'>[],
): number {
  if (activeCharacter.level >= MAX_CHAR_LEVEL_FOR_ALT_BONUS) return 0;
  const maxCharIds = new Set<string>();
  for (const p of allRosterProfiles) {
    if (p.characterId !== activeCharacter.characterId && p.level >= MAX_CHAR_LEVEL_FOR_ALT_BONUS) {
      maxCharIds.add(p.characterId);
    }
  }
  return Math.min(150, 30 * maxCharIds.size);
}

/** Apply frozen Alt EXP Bonus ONCE after base multipliers, rounding final integer result cleanly. */
export function applyFrozenAltExpBonus(baseCampaignExp: number, frozenBonusPct: number): number {
  if (baseCampaignExp <= 0 || frozenBonusPct <= 0) return Math.max(0, Math.round(baseCampaignExp));
  return Math.round(baseCampaignExp * (1 + frozenBonusPct / 100));
}

export interface AccountCombatProjection {
  readonly clubFourStatBonus: number;
  readonly altExpBonusPct: number;
  readonly dispatchedCharacterIds: Set<string>;
  readonly accountRosterById: Record<string, PlayerCampaignProfile>;
  readonly companionRosterSlots: import('./companions').CompanionRosterSlot[];
}

/**
 * Shared account-level PvE combat projection used identically by formal expedition,
 * original-gear practice (and retry), Anton raid, and checkpoint resume.
 * - Arena / PvP modes still force `clubFourStatBonus = 0` inside `DungeonRunEngine`.
 * - When `cloneProfiles` is true (practice mode), loaded alt profiles are deep-cloned
 *   so practice runs can never mutate live saved characters.
 */
export function buildAccountCombatProjection(params: {
  account: {
    readonly characters: readonly Pick<PlayerCampaignProfile, 'characterId' | 'characterName' | 'jobId' | 'level'>[];
    readonly clubLedger?: Pick<AccountClubAndDispatchLedger, 'adventureClubExp' | 'activeDispatch'> | null;
  };
  activeProfile: PlayerCampaignProfile;
  loadAltProfile?: (characterId: string) => PlayerCampaignProfile | null | undefined;
  cloneProfiles?: boolean;
}): AccountCombatProjection {
  const { account, activeProfile, loadAltProfile, cloneProfiles = false } = params;
  const clubFourStatBonus = resolveAdventureClubProgress(account.clubLedger?.adventureClubExp ?? 0).statBonusAllFour;
  const altExpBonusPct = computeAltExpBonusPct(activeProfile, account.characters);
  const dispatchedCharacterIds = new Set<string>(
    account.clubLedger?.activeDispatch ? [account.clubLedger.activeDispatch.dispatchedCharacterId] : [],
  );
  const accountRosterById: Record<string, PlayerCampaignProfile> = {};
  for (const c of account.characters) {
    const raw = c.characterId === activeProfile.characterId ? activeProfile : loadAltProfile?.(c.characterId);
    if (raw) {
      accountRosterById[c.characterId] =
        cloneProfiles && raw !== activeProfile ? (JSON.parse(JSON.stringify(raw)) as PlayerCampaignProfile) : raw;
    }
  }
  const companionRosterSlots: import('./companions').CompanionRosterSlot[] = (activeProfile.companionCharacterIds ?? [])
    .slice(0, 2)
    .map((cid, idx) => {
      const alt = accountRosterById[cid];
      const summary = account.characters.find((c) => c.characterId === cid);
      const rawJob = alt?.jobId ?? summary?.jobId ?? 'weapon_master';
      const jobId: import('./types').ClassId = rawJob === 'slayer_novice' ? 'weapon_master' : rawJob;
      return {
        slotIndex: (idx === 0 ? 0 : 1) as 0 | 1,
        sourceKind: 'account_character' as const,
        characterId: cid,
        jobId,
        displayName: alt?.characterName ?? summary?.characterName ?? cid,
      };
    });
  return {
    clubFourStatBonus,
    altExpBonusPct,
    dispatchedCharacterIds,
    accountRosterById,
    companionRosterSlots,
  };
}

// ======================== C4-28: Character -> Account Two-Step Reconciliation Ledger ========================

export interface PendingAccountSyncEvent {
  readonly eventId: string;
  readonly characterId: string;
  readonly seq: number;
  readonly runId: string;
  readonly clearedRoomKeys: readonly string[]; // `${characterId}:${runId}:${coord}`
  readonly isMainCampaignClear: boolean;
  readonly clubExpDelta: number;
  readonly dispatchRoomsDelta: number;
}

export interface AccountClubAndDispatchLedger {
  adventureClubExp: number;
  appliedSeqByChar: Record<string, number>;
  /** R02: Exact eventId deduplication ledger so failed earlier account writes are never skipped by later seqs! */
  appliedEventIds?: string[];
  creditedRoomKeys: string[];
  activeDispatch: import('./dispatch').ActiveDispatchOrder | null;
  pendingDispatchReceipts: import('./dispatch').DispatchRewardReceipt[];
  /** R13: Preserved room-count remainder per recalled alt characterId. */
  dispatchRemainderByAlt?: Record<string, number>;
}

export function createDefaultAccountClubLedger(): AccountClubAndDispatchLedger {
  return {
    adventureClubExp: 0,
    appliedSeqByChar: {},
    appliedEventIds: [],
    creditedRoomKeys: [],
    activeDispatch: null,
    pendingDispatchReceipts: [],
    dispatchRemainderByAlt: {},
  };
}

/**
 * Idempotently apply a character's pending sync event to the account ledger.
 * Safe to retry after mid-flight crashes (between char write & account write, OR between account write & char ack),
 * and NEVER skips an unapplied earlier seq just because a later seq was applied!
 */
export function applyPendingEventToAccountLedger(
  ledger: AccountClubAndDispatchLedger,
  ev: PendingAccountSyncEvent,
): { appliedNow: boolean; alreadyApplied: boolean; newlyCreditedRooms: number } {
  const lastSeq = ledger.appliedSeqByChar[ev.characterId] ?? 0;
  const hadEventIdLog = Array.isArray(ledger.appliedEventIds);
  if (hadEventIdLog && ledger.appliedEventIds!.includes(ev.eventId)) {
    return { appliedNow: false, alreadyApplied: true, newlyCreditedRooms: 0 };
  }

  const seen = new Set(ledger.creditedRoomKeys);
  const newlyCreditedKeys = ev.clearedRoomKeys.filter((rk) => !seen.has(rk));

  // C02: Provable deduplication across BOTH legacy saves (no appliedEventIds) and early missed seqs!
  // Every room key is `${characterId}:${runId}:${coord}`:
  // - If ALL rooms of this exact runId are already in `creditedRoomKeys`, this event was provably already credited
  //   (e.g., legacy fa4ea87 save where account write succeeded and character ack write failed) -> NEVER re-add EXP!
  // - Conversely, if an earlier seq failed account write before a later seq succeeded (`ev.seq < lastSeq`),
  //   its unique `runId` room keys are NOT in `creditedRoomKeys` -> `newlyCreditedKeys.length > 0` -> WILL be applied!
  if (
    (ev.clearedRoomKeys.length > 0 && newlyCreditedKeys.length === 0) ||
    (!hadEventIdLog && ev.clearedRoomKeys.length === 0 && ev.seq <= lastSeq)
  ) {
    if (hadEventIdLog && !ledger.appliedEventIds!.includes(ev.eventId)) {
      ledger.appliedEventIds!.push(ev.eventId);
    }
    return { appliedNow: false, alreadyApplied: true, newlyCreditedRooms: 0 };
  }

  let newlyCredited = 0;
  for (const rk of newlyCreditedKeys) {
    seen.add(rk);
    ledger.creditedRoomKeys.push(rk);
    newlyCredited += 1;
  }
  // Cap history ring gently while keeping recent run keys intact
  if (ledger.creditedRoomKeys.length > 2000) {
    ledger.creditedRoomKeys.splice(0, ledger.creditedRoomKeys.length - 2000);
  }
  const maxExp = adventureClubThresholdForLevel(ADVENTURE_CLUB_MAX_LEVEL);
  ledger.adventureClubExp = Math.min(maxExp, ledger.adventureClubExp + Math.max(0, ev.clubExpDelta));
  ledger.appliedSeqByChar[ev.characterId] = Math.max(lastSeq, ev.seq);
  (ledger.appliedEventIds ??= []).push(ev.eventId);
  if (ledger.appliedEventIds.length > 2000) {
    ledger.appliedEventIds.splice(0, ledger.appliedEventIds.length - 2000);
  }
  return { appliedNow: true, alreadyApplied: false, newlyCreditedRooms: newlyCredited };
}
