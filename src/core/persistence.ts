import { gearName } from './displayNames';
import {cleanWeaponTitle, restoreWeaponTitle} from './weaponIdentity';
import {legacyCatalysts} from './clearMaterials';
import { batchProtected, gearKind } from './gearRecycle';
import { readWorkshop, upgradeAccountWorkshop, workshopQuote, type WorkshopBranch } from './workshop';
import { sha256Hex } from './hash';
import { fnv1aHash } from './rng';
import { applyRaidSettlement } from './antonRaid';
import { recordJourney } from './journeyBook';
import {
  applyPendingEventToAccountLedger,
  computeAdventureClubRunExp,
  createDefaultAccountClubLedger,
  type PendingAccountSyncEvent,
} from './adventureClub';
import { advanceDispatchByClearedRooms, dispatchReceiptCredential } from './dispatch';
import { preRollGabrielOffer } from './market';
import { campaignMaps } from './journey';
import type { DoorDirection, M1CampaignData } from './m1Data';
import type { WeaponRules } from './types';
import type {
  DungeonDifficulty,
  ExtendedGearSlot,
  OwnedGearInstance,
  PendingClearSettlement,
  PendingRewardEvent,
  PlayableJobId,
  PlayerCampaignProfile,
} from './progression';
import { disassemblyYield, equipGearToExtendedSlot, grantCharacterExp, hydrateProfileDefaults, restoreEquipment, unregisterSwapItem } from './progression';
import {gearSlot} from './expeditionGear';

export interface FrozenCompanionRunSnapshot {
  classId: import('./types').ClassId;
  name: string;
  inheritedAtk: number;
  baseOwnerMainStat?: number;
  characterId?: string;
  weaponTemplateId?: string | null;
}

export interface ActiveRunBuffSnapshot {
  silverRounds?: number;
  critDmgPct?: number;
  damageReductionPct?: number;
  strBonus?: number;
  intBonus?: number;
  magCritPct?: number;
  moveSpeedPct?: number;
  bleedingTargetBonusPct?: number;
  statusTargetBonusPct?: Partial<Record<import('./types').StatusType, number>>;
  id: string;
  name: string;
  remainingTicks: number;
  atkBonusPct: number;
  critBonusPct: number;
  speedBonusPct: number;
}

export type ActiveRunMode =
  | 'campaign'
  | 'death_tower'
  | 'despair_tower'
  | 'illusion_tower'
  | 'anton_raid'
  | 'arena'
  | 'true_awakening_trial';

export interface ActiveRunSnapshotV36Fields {
  /** V36 (WS-1): Active hotbar page (0=Page A, 1=Page B) persisted across room transitions/reloads. */
  activeHotbarPage?: 0 | 1;
  /** V36 (WS-1): Previous tick bit-21 toggle state for lossless rising-edge resumption. */
  prevHotbarPageToggle?: boolean;
  /** V36 (WS-1 P0-2): Frozen normalized manual lock list captured at run start (never reads local prefs on reload). */
  effectiveLockedManualSkills?: string[];
  /** V36 (WS-2/ADR-5): Per-room heal/shield budget counters & per-run life fountain uses. */
  roomHealUsedHp?: number;
  roomShieldAbsorbedHp?: number;
  lifeFountainUsedInRun?: number;
  /** V36 (WS-2): Persistent fields, secondary triggers, transform sub-CDs, cancel/passive cross-room state. */
  v36RuntimeCrossRoom?: Record<string, unknown>;
}

export interface ActiveRunSnapshot extends ActiveRunSnapshotV36Fields {
  characterId?: string;
  jobId?: PlayableJobId;
  seed?: number;
  enteredFrom?: DoorDirection;
  elapsedTicks?: number;
  /** Sticky across room transitions and suspension. */
  assisted?: boolean;
  priorAssistUnknown?: boolean;
  nextLootId?: number;
  mealId?:string|null;
  puzzleSolvedBonus?: boolean;
  collectedFairies?: string[];
  mindStimulantTicks?: number;
  superArmorPotionTicks?: number;
  worldToyCooldownTicks?: number;
  /** V36 (WS-0 #4): Striker Power Fist Arena 20s super-armor window & independent 30s re-trigger ICD. */
  stPowerFistArmorUntilTick?: number;
  stPowerFistArmorIcdUntilTick?: number;
  supportDollCooldownTicks?: number;
  explorerAssistCooldownTicks?: number;
  raidId?: string;
  schemaVersion: number;
  weaponRules?: WeaponRules;
  /** Missing = original loot, 2 = typed Anton weapons, 3 = all nine wish tiers. */
  gearCatalog?: 2 | 3;
  runId: string;
  dungeonId: string;
  dungeonName: string;
  difficulty: DungeonDifficulty;
  mode?: ActiveRunMode;
  hellMode?: boolean;
  hellTier?:import('./progression').HellTier;
  isFreeHellRift?: boolean;
  hellIntrusionCleared?: boolean;
  towerFloor?: number;
  towerCubes?: number;
  despairFloor?: number;
  illusionFloor?: number;
  antonZoneId?: string | null;
  antonDamageBonusPct?: number;
  arenaTier?: number;
  trueAwakeningLink?: 'first' | 'second';
  saviorEnergy?: number;
  saviorLiberationTicks?: number;
  /** v26 B2-12/14 cross-door timers (persisted only under weaponRules >= 26). */
  cataclysmResetTimerTicks?: number;
  refinedRingIcdTicks?: number;
  linkedAwakeningLockUntil?: Record<string, number>;
  /** v27 B3-01 cross-room profession state (persisted only under weaponRules >= 27). */
  professionCrossRoomState?: import('./professionActions').ProfessionCrossRoomSnapshot;
  /** v29 C4-34/35 cross-room crystal contract & secondary weapon hot-swap state (persisted only under weaponRules >= 29). */
  frozenContract?: import('./crystalContract').FrozenCrystalContract | null;
  weaponSwapSnapshot?: import('./weaponSwap').WeaponSwapCrossRoomSnapshot | null;
  /** R04/R06/R12/C04: Frozen run-level Adventure Club bonus, Alt EXP bonus, solved solo encounter rooms, Kage seal & frozen companions! */
  frozenClubFourStatBonus?: number;
  frozenAltExpBonusPct?: number;
  solvedSoloEncounterRooms?: string[];
  kageSealBrokenInRun?: boolean;
  frozenCompanions?: FrozenCompanionRunSnapshot[];
  currentRoomCoord: string;
  clearedRoomCoords: string[];
  playerHp: number;
  playerMp: number;
  revivesRemaining: number;
  revivesUsed?:number;
  completedOrders?:number;
  cooldowns?: Record<string, number>;
  buffs?: ActiveRunBuffSnapshot[];
  fairyAttackBonusPct?: number;
  fairyCdReductionPct?: number;
  fairySpeedBonusPct?: number;
  maxCombo: number;
  counterCount: number;
  backAttackCount: number;
  groggyBreaks: number;
  hitsTaken: number;
  collectedGold: number;
  collectedCoals: number;
  collectedGear: OwnedGearInstance[];
  /** Post-room-spawn RNG snapshot (legacy field). */
  rngState: { combat: number; loot: number; vfx: number };
  /** Exact RNG snapshot immediately BEFORE enterRoom spawned monsters (for bit-exact cold resume!). */
  preRoomRngState?: { combat: number; loot: number; vfx: number };
  checkpointGeneration?: number;
  savedAtIso: string;
}

export interface AccountCharacterSummary {
  characterId: string;
  characterName: string;
  jobId: PlayableJobId;
  level: number;
  awakeningTier: number;
  updatedAtIso: string;
}

export interface AccountWorkshopLevels {
  disassembler: number; // Lv.1 .. 11
  enchanter: number;    // Lv.1 .. 10
  alchemist: number;    // Lv.1 .. 10
  animator: number;     // Lv.1 .. 10
}

export interface AccountKeybindings {
  left: string;
  right: string;
  up: string;
  down: string;
  attack: string;
  skillZ: string;
  jump: string;
  space: string;
  slotA: string;
  slotS: string;
  slotD: string;
  slotF: string;
  slotG: string;
  slotH: string;
  slotQ: string;
  slotW: string;
  slotE: string;
  slotR: string;
  slotT: string;
  slotY: string;
  dollTab: string;
  assistV: string;
  resetWheelF1: string;
  /** C3-17: Companion Tactical Wheel key (default KeyM; blank if conflicting with legacy user binding). */
  tacticalWheel?: string;
  /** C4-35: Secondary Weapon Hot-Swap key (default F2; blank if conflicting with legacy user binding). */
  weaponSwap?: string;
  /** V36 (WS-1): Dual-page hotbar toggle key (default Backquote / `~`; blank if conflicting with legacy user binding). */
  hotbarPageToggle?: string;
}

export const DEFAULT_KEYBINDINGS: AccountKeybindings = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  up: 'ArrowUp',
  down: 'ArrowDown',
  attack: 'KeyX',
  skillZ: 'KeyZ',
  jump: 'KeyC',
  space: 'Space',
  slotA: 'KeyA',
  slotS: 'KeyS',
  slotD: 'KeyD',
  slotF: 'KeyF',
  slotG: 'KeyG',
  slotH: 'KeyH',
  slotQ: 'KeyQ',
  slotW: 'KeyW',
  slotE: 'KeyE',
  slotR: 'KeyR',
  slotT: 'KeyT',
  slotY: 'KeyY',
  dollTab: 'Tab',
  assistV: 'KeyV',
  resetWheelF1: 'F1',
  tacticalWheel: 'KeyM',
  weaponSwap: 'F2',
  hotbarPageToggle: 'Backquote',
};

const reservedKeys = new Set(['Escape','KeyB','Digit1','Digit2','Digit3','Digit4','Digit5',
  'AltLeft','AltRight','MetaLeft','MetaRight','ControlLeft','ControlRight','F5','F11','F12','Unidentified']);

const OPTIONAL_NEW_BINDING_KEYS: ReadonlySet<keyof AccountKeybindings> = new Set([
  'tacticalWheel',
  'weaponSwap',
  'hotbarPageToggle',
]);

export function bindingConflict(kb:AccountKeybindings, action:keyof AccountKeybindings, code:string) {
  if (!code) return OPTIONAL_NEW_BINDING_KEYS.has(action) ? '' : '此键不能为空';
  // Preserve saves that used 6 before the cleanse item existed. They keep the
  // original action and use the item by mouse until the binding is changed.
  if (code === 'Digit6' && kb[action] !== code) return '数字 6 已用于净化铃';
  if (reservedKeys.has(code)) return '此键已用于暂停、补给、试武或系统操作';
  if (Object.entries(kb).some(([key,value]) => key !== action && value === code)) return '此键已绑定其他动作';
  return '';
}

export function validKeybindings(saved?:Partial<AccountKeybindings>) {
  const kb: AccountKeybindings = { ...DEFAULT_KEYBINDINGS };
  if (saved) {
    for (const [k, v] of Object.entries(saved)) {
      if (v !== undefined) (kb as unknown as Record<string, string>)[k] = v;
    }
  }
  const keys = Object.keys(DEFAULT_KEYBINDINGS) as (keyof AccountKeybindings)[];
  // C3-17 / C4-35: If a newly added optional key (KeyM / F2) conflicts with a user's existing legacy binding,
  // leave the new key blank ('') instead of resetting the user's legacy binding table!
  for (const optKey of OPTIONAL_NEW_BINDING_KEYS) {
    const val = kb[optKey] ?? '';
    if (saved?.[optKey] === undefined && val && bindingConflict(kb, optKey, val)) {
      kb[optKey] = '';
    }
  }
  // A restored default can collide with another old binding. Resolve the whole chain.
  for (let round=0; round<keys.length; round++) {
    const invalid = keys.filter(k => typeof (kb[k] ?? '') !== 'string' || bindingConflict(kb, k, kb[k] ?? ''));
    if (!invalid.length) break;
    for (const k of invalid) kb[k] = OPTIONAL_NEW_BINDING_KEYS.has(k) ? '' : (DEFAULT_KEYBINDINGS[k] ?? '');
  }
  return kb;
}

interface WorkshopReceipt {
  characterId: string;
  revision: number; // (characterId, revision) uniquely identifies one purchase
  branch: WorkshopBranch;
  from: number;
  to: number;
  goldCost: number;
  cubeCost: number;
}

type VaultTransfer = { revision:number; item:OwnedGearInstance; action:'deposit' | 'withdraw' };

export interface SaveResult {
  /** ok means accepted. When pending, wait for afterCommit before reporting success. */
  ok: boolean;
  pending?: boolean;
  error?: string;
  warning?: string;
}

function ownsGear(p: PlayerCampaignProfile, uid: string) {
  return p.inventory.some(g => g.uid === uid) ||
    Object.values(p.equipped).some(g => g?.uid === uid) ||
    Object.values(p.extendedEquipped ?? {}).some(g => g?.uid === uid);
}

export type PlayOptions = {
  effects: number;
  alerts: number;
  music: number;
  mute: boolean;
  highContrast: boolean;
  reduceShake: boolean;
  cinematics: boolean;
  simplifiedEffects: boolean;
  guidance: boolean;
  telemetry: boolean;
  /** Collapse secondary HUD details without changing the battlefield or the input stream. */
  compactHud?: boolean;
  showRunClock?: boolean;
  /** V35: Per-skill manual command lock list (hotkey disabled; cast via command input for manual bonus). */
  lockedManualSkills?: string[];
  /** V36 (ADR-4): Pure UI display naming mode ('dual' | 'voyage' | 'classic_alias'); defaults to 'dual', never hashed. */
  displayTitleMode?: 'dual' | 'voyage' | 'classic_alias';
};

export const DEFAULT_PLAY_OPTIONS: PlayOptions = {
  effects: 85,
  alerts: 100,
  music: 40,
  mute: false,
  highContrast: false,
  reduceShake: false,
  cinematics: true,
  simplifiedEffects: false,
  guidance: true,
  telemetry: false,
  displayTitleMode: 'dual',
};

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeDisplayTitleMode(raw: unknown): 'dual' | 'voyage' | 'classic_alias' {
  if (raw === 'voyage' || raw === 'classic_alias' || raw === 'dual') return raw;
  return 'dual';
}

export function normalizeLockedManualSkills(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function normalizePlayOptions(raw?: Partial<PlayOptions> | null): PlayOptions {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PLAY_OPTIONS };
  const lockedManualSkills = normalizeLockedManualSkills(raw.lockedManualSkills);
  return {
    effects: clampVolume(raw.effects, DEFAULT_PLAY_OPTIONS.effects),
    alerts: clampVolume(raw.alerts, DEFAULT_PLAY_OPTIONS.alerts),
    music: clampVolume(raw.music, DEFAULT_PLAY_OPTIONS.music),
    mute: typeof raw.mute === 'boolean' ? raw.mute : DEFAULT_PLAY_OPTIONS.mute,
    highContrast: typeof raw.highContrast === 'boolean' ? raw.highContrast : DEFAULT_PLAY_OPTIONS.highContrast,
    reduceShake: typeof raw.reduceShake === 'boolean' ? raw.reduceShake : DEFAULT_PLAY_OPTIONS.reduceShake,
    cinematics: typeof raw.cinematics === 'boolean' ? raw.cinematics : DEFAULT_PLAY_OPTIONS.cinematics,
    simplifiedEffects:
      typeof raw.simplifiedEffects === 'boolean' ? raw.simplifiedEffects : DEFAULT_PLAY_OPTIONS.simplifiedEffects,
    guidance: typeof raw.guidance === 'boolean' ? raw.guidance : DEFAULT_PLAY_OPTIONS.guidance,
    telemetry: typeof raw.telemetry === 'boolean' ? raw.telemetry : DEFAULT_PLAY_OPTIONS.telemetry,
    ...(raw.compactHud === true ? { compactHud: true } : {}),
    ...(raw.showRunClock === true ? { showRunClock: true } : {}),
    displayTitleMode: normalizeDisplayTitleMode(raw.displayTitleMode),
    ...(lockedManualSkills.length > 0 ? { lockedManualSkills } : {}),
  };
}

export interface AccountSaveState {
  playOptions?: PlayOptions;
  /** Last transfer per character. The account slot is the commit point for ownership. */
  vaultTransfers?: Record<string, VaultTransfer>;
  workshopReceipts?: Record<string, WorkshopReceipt>;
  schemaVersion: number;
  accountId: string;
  activeCharacterId: string;
  characters: AccountCharacterSummary[];
  sharedVault: OwnedGearInstance[];
  sharedGold: number;
  workshopLevels: AccountWorkshopLevels;
  keybindings: AccountKeybindings;
  /** C4-28/31/32: Adventure Club Lv.1-30, dedup sync seqs & room-count dispatch ledger. */
  clubLedger?: import('./adventureClub').AccountClubAndDispatchLedger;
}

export function createDefaultAccountState(
  initialProfile?: PlayerCampaignProfile
): AccountSaveState {
  const activeId = initialProfile?.characterId ?? 'char_arad_01';
  return {
    schemaVersion: 2,
    accountId: 'account_local_01',
    activeCharacterId: activeId,
    characters: initialProfile
      ? [
          {
            characterId: initialProfile.characterId,
            characterName: initialProfile.characterName,
            jobId: initialProfile.jobId,
            level: initialProfile.level,
            awakeningTier: initialProfile.awakeningTier ?? 0,
            updatedAtIso: new Date().toISOString(),
          },
        ]
      : [],
    sharedVault: [],
    sharedGold: 0,
    workshopLevels: readWorkshop(),
    keybindings: { ...DEFAULT_KEYBINDINGS },
  };
}

export interface SaveEnvelope<T> {
  schemaVersion: number;
  seq: number;
  key?: string;
  checksum: string;
  savedAtIso: string;
  payload: T;
}

/** Pure ES2022 storage abstraction (zero DOM!). Implemented in src/platform/storageAdapters.ts & MemoryStorageAdapter. */
export interface SaveStorageAdapter {
  /** Native IPC is asynchronous. Completion callbacks run only after the queue is durable. */
  afterCommit?(callback: () => void): void;
  hasPendingWrites?(): boolean;
  warn?(message: string): void;
  readText(key: string): string | null;
  writeTextAtomic(key: string, value: string): void;
  remove(key: string): void;
  listKeys?(): string[];
}

export class MemoryStorageAdapter implements SaveStorageAdapter {
  public readonly store = new Map<string, string>();
  public simulateDiskFull = false;

  public readText(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  public writeTextAtomic(key: string, value: string): void {
    if (this.simulateDiskFull) {
      throw new Error('ENOSPC: simulated disk full');
    }
    this.store.set(key, value);
  }

  public remove(key: string): void {
    this.store.delete(key);
  }

  public listKeys(): string[] {
    return Array.from(this.store.keys());
  }
}

/** Legacy FNV-1a string checksum (retained solely for migrating v1 envelopes). */
export function computeStringChecksum(text: string): string {
  const nums: number[] = new Array(text.length);
  for (let i = 0; i < text.length; i++) {
    nums[i] = text.charCodeAt(i);
  }
  return fnv1aHash(nums);
}

/** v2 Cryptographic SHA-256 checksum binding schemaVersion + seq + baseKey + payload! */
export function computeEnvelopeSha256(
  schemaVersion: number,
  seq: number,
  baseKey: string,
  serializedPayload: string
): string {
  return sha256Hex(`v${schemaVersion}|${seq}|${baseKey}|${serializedPayload}`);
}

export interface LoadResult<T> {
  data: T | null;
  recoveredFromCorruption: boolean;
  seq: number;
  notice?: string;
}

function deepClone<T>(val: T): T {
  // A successful transaction publishes this copy as the live profile. Keep the
  // worn slot aliases pointing to one item until the next disk serialization.
  return structuredClone(val);
}

/** Resolve storage base key for a characterId (keeps 'profile' for default char_arad_01, isolates all other characters!). */
export function resolveProfileBaseKey(characterId?: string): string {
  if (!characterId || characterId === 'char_arad_01') return 'profile';
  const safe = characterId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `profile_${safe}`;
}

/**
 * Dual-Slot A/B SHA-256 Checksummed Atomic Save Manager + 5 Rolling Backups +
 * Multi-Character Namespacing + Account Shared Vault + Transactional Candidate-Clone Two-Phase Settlement.
 */
export const CHARACTER_NAME_MAX_LENGTH = 16;

/** B4-18: Validate & sanitize a character display name (surrogate-pair safe, trims spaces, max 16 chars). */
export function validateCharacterName(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: '角色名不能为空或仅包含空白字符。' };
  }
  const codePoints = Array.from(trimmed);
  if (codePoints.length > CHARACTER_NAME_MAX_LENGTH) {
    return { ok: false, error: `角色名不可超过 ${CHARACTER_NAME_MAX_LENGTH} 个字符（当前 ${codePoints.length} 字）。` };
  }
  return { ok: true, name: trimmed };
}

/** B4-18: Reconcile account character summary name/meta from the authoritative profile record. */
export function reconcileAccountSummaryFromProfile(
  account: AccountSaveState,
  profile: PlayerCampaignProfile,
): boolean {
  const entry = account.characters.find((c) => c.characterId === profile.characterId);
  if (!entry) return false;
  let changed = false;
  if (entry.characterName !== profile.characterName) {
    entry.characterName = profile.characterName;
    changed = true;
  }
  if (entry.level !== profile.level) {
    entry.level = profile.level;
    changed = true;
  }
  if (entry.jobId !== profile.jobId) {
    entry.jobId = profile.jobId;
    changed = true;
  }
  if (entry.awakeningTier !== (profile.awakeningTier ?? 0)) {
    entry.awakeningTier = profile.awakeningTier ?? 0;
    changed = true;
  }
  return changed;
}

export class DualSlotSaveManager {
  private readonly storage: SaveStorageAdapter;
  private readonly seqByBaseKey = new Map<string, number>();

  constructor(storage: SaveStorageAdapter) {
    this.storage = storage;
  }

  public getStorage(): SaveStorageAdapter {
    return this.storage;
  }

  private nextSeq(baseKey: string): number {
    const cur = this.seqByBaseKey.get(baseKey) ?? 0;
    const next = cur + 1;
    this.seqByBaseKey.set(baseKey, next);
    return next;
  }

  private observeSeq(baseKey: string, seq: number): void {
    const cur = this.seqByBaseKey.get(baseKey) ?? 0;
    if (seq > cur) this.seqByBaseKey.set(baseKey, seq);
  }

  private writeDualSlot<T>(baseKey: string, payload: T): SaveResult & {seq:number} {
    if (!this.seqByBaseKey.has(baseKey)) this.readDualSlot(baseKey);
    const prevSeq = this.seqByBaseKey.get(baseKey) ?? 0;
    const seq = this.nextSeq(baseKey);
    const slot = seq % 2 === 0 ? 'A' : 'B';
    const serializedPayload = JSON.stringify(payload);
    const envelope: SaveEnvelope<T> = {
      schemaVersion: 2,
      seq,
      key: baseKey,
      checksum: computeEnvelopeSha256(2, seq, baseKey, serializedPayload),
      savedAtIso: new Date().toISOString(),
      payload,
    };
    const raw = JSON.stringify(envelope);

    try {
      this.storage.writeTextAtomic(`${baseKey}_slot_${slot}`, raw);
    } catch (err) {
      // Roll back sequence counter on failed write
      this.seqByBaseKey.set(baseKey, prevSeq);
      return { ok: false, seq: prevSeq, error: err instanceof Error ? err.message : String(err) };
    }
    // The primary slot has committed. A failed backup must not trigger a second purchase.
    try {
      this.storage.writeTextAtomic(`${baseKey}_backup_${seq % 5}`, raw);
    } catch (err) {
      const warning = '主存档已保存，滚动备份写入失败。' + String(err);
      this.storage.warn?.(warning);
      return {ok:true,seq,warning,pending:this.saving};
    }
    return {ok:true,seq,pending:this.saving};
  }

  /**
   * Scans ALL slots (A, B) AND all 5 rolling backups simultaneously, validating SHA-256
   * (covering version + seq + key + payload) and selecting the strictly newest valid snapshot!
   * Fixes both P1-01 (valid backup never masked by older slot) & P2-02 (seq tampering detected!).
   */
  private readDualSlot<T>(baseKey: string): LoadResult<T> {
    const candidateKeys: Array<{ label: string; isPrimary: boolean; storageKey: string }> = [
      { label: '槽位 A', isPrimary: true, storageKey: `${baseKey}_slot_A` },
      { label: '槽位 B', isPrimary: true, storageKey: `${baseKey}_slot_B` },
      { label: '备份 0', isPrimary: false, storageKey: `${baseKey}_backup_0` },
      { label: '备份 1', isPrimary: false, storageKey: `${baseKey}_backup_1` },
      { label: '备份 2', isPrimary: false, storageKey: `${baseKey}_backup_2` },
      { label: '备份 3', isPrimary: false, storageKey: `${baseKey}_backup_3` },
      { label: '备份 4', isPrimary: false, storageKey: `${baseKey}_backup_4` },
    ];

    let anyPrimaryCorrupt = false;
    let anyCorrupt = false;
    let bestPrimary: { env: SaveEnvelope<T>; label: string } | null = null;
    let bestOverall: { env: SaveEnvelope<T>; label: string; isPrimary: boolean } | null = null;

    for (const c of candidateKeys) {
      const raw = this.storage.readText(c.storageKey);
      if (raw === null) continue;
      const parsed = this.verifyEnvelope<T>(raw, baseKey);
      if (!parsed) {
        anyCorrupt = true;
        if (c.isPrimary) anyPrimaryCorrupt = true;
        continue;
      }
      if (c.isPrimary && (!bestPrimary || parsed.seq > bestPrimary.env.seq)) {
        bestPrimary = { env: parsed, label: c.label };
      }
      if (!bestOverall || parsed.seq > bestOverall.env.seq) {
        bestOverall = { env: parsed, label: c.label, isPrimary: c.isPrimary };
      }
    }

    if (!bestOverall) {
      return { data: null, recoveredFromCorruption: anyCorrupt, seq: 0 };
    }

    this.observeSeq(baseKey, bestOverall.env.seq);

    const backupBeatPrimary =
      !bestOverall.isPrimary && (!bestPrimary || bestOverall.env.seq > bestPrimary.env.seq);
    const recovered = anyPrimaryCorrupt || backupBeatPrimary || anyCorrupt;

    let notice: string | undefined;
    if (backupBeatPrimary) {
      notice = `检测到主存档槽损坏或落后，已自动无损回退至最新历史滚动备份 #${bestOverall.env.seq}`;
    } else if (anyPrimaryCorrupt) {
      notice = `检测到主存档槽损坏或序号异常，已自动无损回退至上一有效${bestOverall.label} (#${bestOverall.env.seq})`;
    } else if (anyCorrupt) {
      notice = `检测到冗余备份校验异常，已从完好${bestOverall.label} (#${bestOverall.env.seq}) 恢复`;
    }

    return {
      data: bestOverall.env.payload,
      recoveredFromCorruption: recovered,
      seq: bestOverall.env.seq,
      notice,
    };
  }

  private verifyEnvelope<T>(raw: string | null, expectedBaseKey: string): SaveEnvelope<T> | null {
    if (!raw) return null;
    try {
      const env = JSON.parse(raw) as SaveEnvelope<T>;
      if (
        !env ||
        typeof env.seq !== 'number' ||
        !Number.isInteger(env.seq) ||
        env.seq <= 0 ||
        typeof env.checksum !== 'string' ||
        env.payload === undefined
      ) {
        return null;
      }
      const serializedPayload = JSON.stringify(env.payload);
      if (env.schemaVersion >= 2) {
        const keyToCheck = env.key ?? expectedBaseKey;
        if (keyToCheck !== expectedBaseKey) return null;
        const expected = computeEnvelopeSha256(
          env.schemaVersion,
          env.seq,
          keyToCheck,
          serializedPayload
        );
        if (expected !== env.checksum) return null;
        return env;
      }
      // Legacy v1 backward-compatible FNV verification
      const expectedLegacy = computeStringChecksum(serializedPayload);
      if (expectedLegacy !== env.checksum) return null;
      return env;
    } catch {
      return null;
    }
  }

  // --- Account-Level Multi-Character Roster, Shared Vault & Keybindings (P1-02) ---

  /**
   * B4-18: Dual-slot character rename preserving characterId, equipment ownership, shared vault, drills & replays.
   * Verifies profile and account summary match before reporting success; if summary write fails, caller/reload heals summary from profile.
   */
  public renameCharacter(
    characterId: string,
    account: AccountSaveState,
    rawName: string,
  ): { ok: boolean; name?: string; profile?: PlayerCampaignProfile; account?: AccountSaveState; error?: string; summaryOutOfSync?: boolean } {
    const check = validateCharacterName(rawName);
    if (!check.ok) return { ok: false, error: check.error };
    const loaded = this.loadProfile(characterId);
    if (!loaded.data) {
      return { ok: false, error: '未能读取目标角色档案，改名已取消。' };
    }
    const candidateProfile = deepClone(loaded.data);
    candidateProfile.characterName = check.name;
    const profRes = this.saveProfile(candidateProfile);
    if (!profRes.ok) {
      return { ok: false, error: profRes.error ?? '角色档案写入失败，改名未生效。' };
    }
    const nextAccount = JSON.parse(JSON.stringify(account)) as AccountSaveState;
    reconcileAccountSummaryFromProfile(nextAccount, candidateProfile);
    const accRes = this.saveAccount(nextAccount);
    if (!accRes.ok) {
      return {
        ok: false,
        name: check.name,
        profile: candidateProfile,
        summaryOutOfSync: true,
        error: accRes.error ?? '角色档已更新但账号摘要写入失败，重读后将自动同步名称。',
      };
    }
    const verifyProf = this.loadProfile(characterId).data;
    const verifyAcc = this.loadAccount().data;
    const summaryEntry = verifyAcc?.characters.find((c) => c.characterId === characterId);
    if (!verifyProf || verifyProf.characterName !== check.name || summaryEntry?.characterName !== check.name) {
      return {
        ok: false,
        error: '改名后读写一致性校验未通过，请重试。',
      };
    }
    return { ok: true, name: check.name, profile: verifyProf, account: verifyAcc! };
  }

  public saveAccount(account: AccountSaveState): SaveResult {
    return this.writeDualSlot('account', account);
  }

  public loadAccount(): LoadResult<AccountSaveState> {
    const res = this.readDualSlot<AccountSaveState>('account');
    if (res.data) {
      res.data.playOptions = normalizePlayOptions(res.data.playOptions);
      res.data.workshopLevels = readWorkshop(res.data.workshopLevels);
      if (!res.data.keybindings) {
        res.data.keybindings = { ...DEFAULT_KEYBINDINGS };
      } else {
        res.data.keybindings = validKeybindings(res.data.keybindings);
      }
      if (!Array.isArray(res.data.sharedVault)) res.data.sharedVault = [];
      for (const gear of res.data.sharedVault) restoreWeaponTitle(gear);
      for (const receipt of Object.values(res.data.vaultTransfers ?? {})) restoreWeaponTitle(receipt?.item);
      if (!Array.isArray(res.data.characters)) res.data.characters = [];
      if (typeof res.data.sharedGold !== 'number') res.data.sharedGold = 0;
    }
    return res;
  }

  // --- Per-Character Isolated Profile Persistence (P1-02) ---

  public saveProfile(profile: PlayerCampaignProfile): SaveResult {
    // A character cannot override the shared workshop. A nested replay keeps its original levels.
    const { workshopLevels: _projection, ...stored } = profile;
    return this.writeDualSlot(resolveProfileBaseKey(profile.characterId), stored);
  }

  public afterCommit(callback: () => void): void {
    if (this.storage.afterCommit) this.storage.afterCommit(callback);
    else callback();
  }

  public get saving(): boolean {
    return !!this.storage.hasPendingWrites?.();
  }

  public loadProfile(characterId = 'char_arad_01'): LoadResult<PlayerCampaignProfile> {
    const res = this.readDualSlot<PlayerCampaignProfile>(resolveProfileBaseKey(characterId));
    if (!res.data) return res;
    const p = res.data;
    if (p.characterId !== characterId) {
      return { ...res, data: null, recoveredFromCorruption: true, notice: '角色标识异常，已停止写入。' };
    }
    hydrateProfileDefaults(p);
    const returned = restoreEquipment(p);
    restoreWeaponTitle(p.equipped.weapon);
    restoreWeaponTitle(p.extendedEquipped?.weapon);
    for (const gear of p.inventory) restoreWeaponTitle(gear);
    for (const plans of Object.values(p.equipmentPlans ?? {})) {
      for (const plan of plans ?? []) {
        const ref = plan?.slots?.weapon;
        if (ref && typeof ref.name === 'string') ref.name = cleanWeaponTitle(ref.name);
      }
    }
    if (returned) res.notice = `已将 ${returned} 件不符合部位或等级的装备退回背包。`;
    // A crash may interrupt the secondary profile write. Replay the account receipt
    // only once, never infer ownership from a room's historical pickup list.
    const account = this.loadAccount().data;
    p.workshopLevels = readWorkshop(account?.workshopLevels);
    const purchase = account?.workshopReceipts?.[characterId];
    if (purchase && purchase.characterId === characterId && purchase.revision > (p.workshopRevision ?? 0)) {
      p.materials.gold -= purchase.goldCost;
      p.materials.colorlessCubes -= purchase.cubeCost;
      p.workshopRevision = purchase.revision;
      res.notice = '已根据账号凭据恢复上次工坊升级。';
    }
    const transfer = account?.vaultTransfers?.[characterId];
    if (transfer && transfer.revision > (p.vaultRevision ?? 0)) {
      this.applyTransfer(p, transfer);
      res.notice = '已根据金库记录恢复上次装备转移。';
    }
    return res;
  }

  /** Account level + receipt commit in one envelope. The character debit is a recoverable mirror. */
  public upgradeWorkshop(profile: PlayerCampaignProfile, account: AccountSaveState,
    branch: WorkshopBranch, expectedLevel: number): SaveResult {
    if (this.saving) return {ok:false,error:'请等待上次保存完成。'};
    const cid = profile.characterId;
    const roster = this.loadAccount().data;
    const current = this.readDualSlot<PlayerCampaignProfile>(resolveProfileBaseKey(cid)).data;
    const last = roster?.workshopReceipts?.[cid]?.revision ?? 0;
    if (!roster || !current || roster.activeCharacterId !== cid || current.characterId !== cid ||
        roster.accountId !== account.accountId || account.activeCharacterId !== cid ||
        expectedLevel !== roster.workshopLevels[branch] || expectedLevel !== account.workshopLevels[branch] ||
        last !== (profile.workshopRevision ?? 0) || last !== (account.workshopReceipts?.[cid]?.revision ?? 0)) {
      return {ok:false,error:'工坊或出资角色已变化，请重新进入角色。'};
    }
    const candidate = {...roster, workshopLevels:{...roster.workshopLevels}};
    const payer = {...profile, materials:{...profile.materials}};
    const result = upgradeAccountWorkshop(candidate, payer, branch);
    if (!result.ok) return {ok:false,error:result.reason};
    // A previous interrupted purchase must reach the character slot before its receipt is superseded.
    if (last !== (current.workshopRevision ?? 0)) {
      const repaired = this.loadProfile(cid).data;
      if (!repaired || repaired.workshopRevision !== last) return {ok:false,error:'无法核对上次工坊升级。'};
      const saved = this.saveProfile(repaired);
      if (!saved.ok) return saved;
      current.materials = repaired.materials;
    }
    if (current.materials.gold !== profile.materials.gold || current.materials.colorlessCubes !== profile.materials.colorlessCubes) {
      return {ok:false,error:'材料余额已变化，请重新进入角色。'};
    }
    const {goldCost, cubeCost} = workshopQuote(branch, expectedLevel);
    const receipt: WorkshopReceipt = { characterId:cid, revision:last+1, branch, from:expectedLevel,
      to:result.newLevel, goldCost, cubeCost };
    candidate.workshopReceipts = {...roster.workshopReceipts, [cid]:receipt};
    const committed = this.saveAccount(candidate);
    if (!committed.ok) return committed;
    Object.assign(account, candidate);
    profile.workshopLevels = payer.workshopLevels;
    profile.workshopRevision = receipt.revision;
    Object.assign(profile.materials, payer.materials);
    const mirror = this.saveProfile(profile);
    if (!mirror.ok) {
      committed.warning = '工坊已升级，角色副本写入失败，重载时将按凭据恢复。';
      this.storage.warn?.(committed.warning);
    } else if (mirror.warning) committed.warning = mirror.warning;
    return committed;
  }

  private applyTransfer(p: PlayerCampaignProfile, receipt: VaultTransfer) {
    const { item, action, revision } = receipt;
    if (action === 'deposit') {
      p.inventory = p.inventory.filter(g => g.uid !== item.uid);
      unregisterSwapItem(p,item.uid);
    } else if (!ownsGear(p, item.uid)) {
      p.inventory.push(deepClone(item));
    }
    p.vaultRevision = revision;
  }

  private transferGear(profile: PlayerCampaignProfile, account: AccountSaveState,
    uid: string, action: VaultTransfer['action']): SaveResult {
    const depositing = action === 'deposit';
    const item = (depositing ? profile.inventory : account.sharedVault).find(g => g.uid === uid);
    if (!item) return { ok: false, error: '找不到所选装备，请重新选择。' };
    if (depositing && profile.secondaryWeaponUid === uid) {
      return { ok: false, error: '该武器已登记为战中热切副武器，请先解除副武器登记后再存入共享金库。' };
    }
    if (depositing ? account.sharedVault.some(g => g.uid === uid) : ownsGear(profile, uid)) {
      return {ok:false, error:'装备已在目标位置。'};
    }
    const cid = profile.characterId;
    const previous = account.vaultTransfers?.[cid];
    if (previous && previous.revision !== profile.vaultRevision) {
      return {ok:false, error:'角色与金库记录不同步，请重新进入角色。'};
    }
    // Never supersede a receipt until its profile-side replay has been saved.
    if (previous) {
      const prior = this.readDualSlot<PlayerCampaignProfile>(resolveProfileBaseKey(cid)).data;
      if (prior?.vaultRevision !== previous.revision) {
        const repaired = this.saveProfile(profile);
        if (!repaired.ok) return repaired;
      }
    }
    const receipt = { item: deepClone(item), action, revision: (profile.vaultRevision ?? 0) + 1 };
    const candidate = deepClone(account);
    (candidate.vaultTransfers ??= {})[cid] = receipt;
    if (depositing) candidate.sharedVault.push(deepClone(item));
    else candidate.sharedVault = candidate.sharedVault.filter(g => g.uid !== uid);
    const result = this.saveAccount(candidate);
    if (!result.ok) return result;
    Object.assign(account, candidate);
    this.applyTransfer(profile, receipt);
    const mirror = this.saveProfile(profile);
    if (!mirror.ok) {
      result.warning = '金库转移已记录，角色副本写入失败，重载时将按记录恢复。';
      this.storage.warn?.(result.warning);
    }
    return result;
  }

  public depositGearToSharedVault(p: PlayerCampaignProfile, a: AccountSaveState, uid: string, uniqueOnly = false): SaveResult {
    if (uniqueOnly) {
      const item=p.inventory.find(g=>g.uid===uid);
      if (!item) return {ok:false,error:'找不到所选装备，请重新选择。'};
      const key=gearKind(item);
      if (a.sharedVault.some(g=>gearKind(g)===key)) return {ok:false,error:'金库已有同款，已保留在行囊。'};
    }
    return this.transferGear(p, a, uid, 'deposit');
  }

  // The account has one recoverable transfer receipt per character. Wait for
  // the profile mirror before advancing to another item, including on desktop.
  public async depositMissingGear(p: PlayerCampaignProfile, a: AccountSaveState, ids: readonly string[]) {
    let deposited=0, skipped=0;
    const result=(error?:string)=>({deposited,skipped,error,remaining:ids.length-deposited-skipped});
    if (this.saving) return result('请等待上次保存完成。');
    const seen=new Set(a.sharedVault.map(gearKind));
    for (const uid of ids) {
      const item=p.inventory.find(g=>g.uid===uid);
      if (!item || batchProtected(p,item) || seen.has(gearKind(item))) {
        skipped++;
        continue;
      }
      const transfer=this.depositGearToSharedVault(p,a,uid,true);
      if (!transfer.ok) return result(transfer.error ?? '存入失败');
      if (transfer.pending || this.saving) await new Promise<void>(resolve=>this.afterCommit(resolve));
      deposited++;
      seen.add(gearKind(item));
      if (transfer.warning) return result(transfer.warning);
    }
    return result();
  }

  public withdrawGearFromSharedVault(p: PlayerCampaignProfile, a: AccountSaveState, uid: string) {
    return this.transferGear(p, a, uid, 'withdraw');
  }

  // Compatibility for callers with pre-v15, unscoped room files.
  public saveRoomCheckpoint(snapshot: ActiveRunSnapshot): SaveResult {
    if (!snapshot.characterId) return this.writeDualSlot('active_run', snapshot);
    const p = this.loadProfile(snapshot.characterId).data;
    if (!p || p.activeRun?.runId !== snapshot.runId) return {ok:false, error:'出征已结束或房门已更新。'};
    return this.saveRoomGateLinked(p, snapshot);
  }

  /** One envelope holds the room and its exact inventory. A failed write advances neither. */
  public saveRoomGateLinked(profile: PlayerCampaignProfile, snapshot: ActiveRunSnapshot): SaveResult {
    if (snapshot.characterId && snapshot.characterId !== profile.characterId) {
      return {ok:false, error:'不能保存其他角色的出征。'};
    }
    if (profile.redeemedRunIds.includes(snapshot.runId) || profile.pendingSettlement?.runId === snapshot.runId) {
      return {ok:false, error:'本次出征已结算。'};
    }
    const activeRun = deepClone({
      ...snapshot, characterId:profile.characterId,
      checkpointGeneration: (profile.activeRun?.checkpointGeneration ?? 0) + 1,
    });
    const res = this.saveProfile({...profile, activeRun});
    if (res.ok) profile.activeRun = activeRun;
    return res;
  }

  public loadRoomCheckpoint(characterId = 'char_arad_01'): LoadResult<ActiveRunSnapshot> {
    const loaded = this.loadProfile(characterId);
    const p = loaded.data;
    const scoped = p?.activeRun !== undefined;
    const source: LoadResult<ActiveRunSnapshot> = scoped
      ? { ...loaded, data: p?.activeRun ?? null }
      : this.readDualSlot<ActiveRunSnapshot>('active_run');
    const snap = source.data;
    if (!snap) return source;
    if (!scoped && !snap.characterId) {
      const roster = this.loadAccount().data?.characters ?? [];
      // Old snapshots did not identify their character. Never guess across a roster
      // or reopen special-mode wins that had no completion ledger.
      if (roster.length > 1 || (roster[0]?.characterId ?? 'char_arad_01') !== characterId ||
          (snap.mode && snap.mode !== 'campaign')) {
        return {...source, data:null, notice:'旧版房门缺少可信归属或结算记录，原档已保留，请从城镇重新出发。'};
      }
    }
    if ((snap.characterId && snap.characterId !== characterId) ||
        p?.redeemedRunIds.includes(snap.runId) || p?.pendingRewards?.some(r => r.runId === snap.runId && r.kind === 'boss_clear')) {
      return {...source, data:null};
    }
    // The pre-v15 generation was a profile slot sequence, not a gate revision.
    return {...source, data:{...snap,characterId,checkpointGeneration:scoped?snap.checkpointGeneration:undefined}};
  }

  public clearRoomCheckpoint(profile?: PlayerCampaignProfile, expectedRunId?: string): SaveResult {
    const p = profile ?? this.loadProfile().data;
    if (!p) return this.writeDualSlot('active_run', null);
    if (expectedRunId && p.activeRun !== undefined && p.activeRun?.runId !== expectedRunId) {
      return {ok:false, error:'该房门已更新。'};
    }
    const result = this.saveProfile({...p,activeRun:null});
    if (result.ok) p.activeRun = null;
    return result;
  }

  // --- Durable Multi-Reward Queue & Transactional Candidate-Clone Settlement (P0-02, P0-04, P2-03) ---

  /**
   * Immediately persists an individual reward event (e.g. Hell Epic flash or Anton Raid flip)
   * BEFORE showing the visual flash/modal, using a candidate clone so ENOSPC leaves live state clean!
   */
  public persistPendingReward(
    profile: PlayerCampaignProfile,
    reward: PendingRewardEvent
  ): { ok: boolean; alreadyRecorded?: boolean; error?: string } {
    hydrateProfileDefaults(profile);
    if (
      profile.redeemedRewardIds!.includes(reward.rewardId) ||
      profile.pendingRewards!.some((r) => r.rewardId === reward.rewardId)
    ) {
      return { ok: true, alreadyRecorded: true };
    }

    const candidate = deepClone(profile);
    hydrateProfileDefaults(candidate);
    candidate.pendingRewards!.push({ ...reward, status: 'pending' });

    const saveRes = this.saveProfile(candidate);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error };
    }
    Object.assign(profile, candidate);
    return { ok: true };
  }

  /**
   * Redeem a specific durable PendingRewardEvent (Hell Epic drop, Anton flip, or Boss Clear)
   * with full transactional candidate-clone rollback on disk-full failure and ZERO runId eviction!
   */
  public redeemPendingReward(
    profile: PlayerCampaignProfile,
    rewardId: string,
    buyBonusGoldCard = false
  ): {
    redeemedNow: boolean;
    alreadyRedeemed: boolean;
    receivedGear: OwnedGearInstance[];
    levelsGained: number;
    receivedCardId: string | null;
    error?: string;
  } {
    hydrateProfileDefaults(profile);
    const idx = profile.pendingRewards!.findIndex((r) => r.rewardId === rewardId);
    if (idx === -1) {
      return {
        redeemedNow: false,
        alreadyRedeemed: profile.redeemedRewardIds!.includes(rewardId),
        receivedGear: [],
        levelsGained: 0,
        receivedCardId: null,
      };
    }

    const target = profile.pendingRewards![idx];
    if (target.kind === 'boss_clear' && target.settlement) {
      const candidate = deepClone(profile);
      candidate.pendingSettlement = target.settlement;
      const res = this.redeemPendingSettlement(candidate, buyBonusGoldCard);
      if (res.redeemedNow || res.alreadyRedeemed) {
        Object.assign(profile, candidate);
      }
      return res;
    }

    if (profile.redeemedRewardIds!.includes(rewardId) || target.status === 'redeemed') {
      const candidate = deepClone(profile);
      candidate.pendingRewards = candidate.pendingRewards!.filter((r) => r.rewardId !== rewardId);
      const cleanRes = this.saveProfile(candidate);
      if (cleanRes.ok) Object.assign(profile, candidate);
      return {
        redeemedNow: false,
        alreadyRedeemed: true,
        receivedGear: [],
        levelsGained: 0,
        receivedCardId: null,
      };
    }

    const candidate = deepClone(profile);
    hydrateProfileDefaults(candidate);
    const receivedGear: OwnedGearInstance[] = [];
    let receivedCardId: string | null = null;

    if (target.epicGear) {
      const alreadyOwned =
        candidate.inventory.some((g) => g.uid === target.epicGear!.uid) ||
        Object.values(candidate.equipped).some((g) => g?.uid === target.epicGear!.uid) ||
        Object.values(candidate.extendedEquipped ?? {}).some((g) => g?.uid === target.epicGear!.uid);
      if (!alreadyOwned) {
        candidate.inventory.push(target.epicGear);
        receivedGear.push(target.epicGear);
      }
      if (!candidate.epicEncyclopediaUnlocked!.includes(target.epicGear.templateId)) {
        candidate.epicEncyclopediaUnlocked!.push(target.epicGear.templateId);
      }
    }
    if (target.fragments) {
      for (const [eid, cnt] of Object.entries(target.fragments)) {
        candidate.epicFragments![eid] = (candidate.epicFragments![eid] ?? 0) + cnt;
      }
    }
    if (target.goldGain) {
      candidate.materials.gold += target.goldGain;
    }
    if (target.antonSoulFragments) {
      candidate.materials.antonSoulFragments =
        (candidate.materials.antonSoulFragments ?? 0) + target.antonSoulFragments;
    }
    if (target.bonusCardId) {
      candidate.ownedCards[target.bonusCardId] =
        (candidate.ownedCards[target.bonusCardId] ?? 0) + 1;
      receivedCardId = target.bonusCardId;
    }

    candidate.redeemedRewardIds!.push(rewardId);
    candidate.pendingRewards = candidate.pendingRewards!.filter((r) => r.rewardId !== rewardId);

    const saveRes = this.saveProfile(candidate);
    if (!saveRes.ok) {
      // Live profile remains 100% untouched for in-session retry!
      return {
        redeemedNow: false,
        alreadyRedeemed: false,
        receivedGear: [],
        levelsGained: 0,
        receivedCardId: null,
        error: saveRes.error,
      };
    }
    Object.assign(profile, candidate);
    return {
      redeemedNow: true,
      alreadyRedeemed: false,
      receivedGear,
      levelsGained: 0,
      receivedCardId,
    };
  }

  /**
   * Phase 1 of Two-Phase Idempotent Settlement (Transactional Candidate Clone — fixes P0-02 & P0-04!):
   * Persists into BOTH `pendingSettlement` AND non-overwriting `pendingRewards[]`.
   * If disk is full, returns `{ ok: false }` WITHOUT mutating live `profile`!
   */
  public persistPendingSettlement(
    profile: PlayerCampaignProfile,
    settlement: PendingClearSettlement
  ): { ok: boolean; error?: string } {
    hydrateProfileDefaults(profile);
    if (profile.pendingSettlement?.runId===settlement.runId ||
        profile.pendingRewards?.some(t=>t.kind==='boss_clear' && t.runId===settlement.runId)) {
      return {ok:true};
    }
    if (profile.redeemedRunIds.includes(settlement.runId)) {
      return { ok: true }; // Already redeemed earlier; idempotent no-op
    }
    const candidate = deepClone(profile);
    hydrateProfileDefaults(candidate);

    if (settlement.characterId && settlement.characterId !== profile.characterId) {
      return {ok:false,error:'该奖励属于其他角色。'};
    }
    const pendingCopy: PendingClearSettlement = { ...settlement, status: 'pending' };
    if (candidate.activeRun?.runId === settlement.runId || candidate.activeRun === undefined) candidate.activeRun = null;
    // Never lose a previous unredeemed pendingSettlement when a new run clears!
    if (
      candidate.pendingSettlement &&
      candidate.pendingSettlement.runId !== settlement.runId &&
      !candidate.redeemedRunIds.includes(candidate.pendingSettlement.runId) &&
      !candidate.pendingRewards!.some((r) => r.runId === candidate.pendingSettlement!.runId && r.kind === 'boss_clear')
    ) {
      candidate.pendingRewards!.push({
        rewardId: candidate.pendingSettlement.rewardId || `clear_${candidate.pendingSettlement.runId}`,
        runId: candidate.pendingSettlement.runId,
        kind: 'boss_clear',
        createdAtIso: new Date().toISOString(),
        dungeonId: candidate.pendingSettlement.dungeonId,
        dungeonName: candidate.pendingSettlement.dungeonName,
        settlement: candidate.pendingSettlement,
        status: 'pending',
      });
    }

    candidate.pendingSettlement = pendingCopy;
    const rewardId = pendingCopy.rewardId || `clear_${pendingCopy.runId}`;
    if (!candidate.pendingRewards!.some((r) => r.rewardId === rewardId)) {
      candidate.pendingRewards!.push({
        rewardId,
        runId: pendingCopy.runId,
        kind: 'boss_clear',
        createdAtIso: new Date().toISOString(),
        dungeonId: pendingCopy.dungeonId,
        dungeonName: pendingCopy.dungeonName,
        settlement: pendingCopy,
        status: 'pending',
      });
    }

    const saveRes = this.saveProfile(candidate);
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error };
    }
    Object.assign(profile, candidate);
    return { ok: true };
  }

  /**
   * Phase 2 of Two-Phase Idempotent Settlement (Transactional Candidate Clone — fixes P0-04 & P2-03!):
   * Applies ALL rewards to a cloned candidate profile first, writes to storage, and ONLY
   * commits to live `profile` if persistence succeeds! Never evicts redeemedRunIds!
   */
  public redeemPendingSettlement(
    profile: PlayerCampaignProfile,
    buyBonusGoldCard: boolean,
    equipFree = false,
    options?: {
      freeAsMaterials?:boolean;
      equipBonus?:boolean;
      world?: M1CampaignData;
      account?: AccountSaveState;
      clearedRoomCoords?: readonly string[];
    },
  ): {
    redeemedNow: boolean;
    alreadyRedeemed: boolean;
    levelsGained: number;
    receivedGear: OwnedGearInstance[];
    receivedCardId: string | null;
    wornGear?: {slot:ExtendedGearSlot;uid:string;name:string;previous?:string}[];
    gabrielAppeared?: boolean;
    clubExpGained?: number;
    dispatchGrantsIssued?: number;
    accountSyncPending?: boolean;
    accountSyncWarning?: string;
    error?: string;
  } {
    hydrateProfileDefaults(profile);
    let pending = profile.pendingSettlement;
    if (!pending) {
      // Also check multi-reward queue for any pending boss_clear settlement
      const queued = profile.pendingRewards!.find(
        (r) => r.kind === 'boss_clear' && r.status === 'pending' && r.settlement
      );
      if (queued?.settlement) pending = queued.settlement;
    }
    if (!pending) {
      return {
        redeemedNow: false,
        alreadyRedeemed: false,
        levelsGained: 0,
        receivedGear: [],
        receivedCardId: null,
      };
    }

    if (pending.characterId && pending.characterId !== profile.characterId) {
      return {redeemedNow:false, alreadyRedeemed:false, levelsGained:0, receivedGear:[], receivedCardId:null, error:'该奖励属于其他角色。'};
    }
    const rewardId = pending.rewardId || `clear_${pending.runId}`;
    if (profile.redeemedRunIds.includes(pending.runId) || pending.status === 'redeemed') {
      const candidate = deepClone(profile);
      hydrateProfileDefaults(candidate);
      if (candidate.pendingSettlement?.runId === pending.runId) {
        candidate.pendingSettlement = null;
      }
      candidate.pendingRewards = candidate.pendingRewards!.filter((r) => r.rewardId !== rewardId);
      const nextQueued = candidate.pendingRewards!.find((r) => r.kind === 'boss_clear' && r.settlement);
      if (!candidate.pendingSettlement && nextQueued?.settlement) {
        candidate.pendingSettlement = nextQueued.settlement;
      }
      const cleanRes = this.saveProfile(candidate);
      if (cleanRes.ok) Object.assign(profile, candidate);
      return {
        redeemedNow: false,
        alreadyRedeemed: true,
        levelsGained: 0,
        receivedGear: [],
        receivedCardId: null,
      };
    }

    // Apply all mutations strictly on candidate clone first!
    const candidate = deepClone(profile);
    hydrateProfileDefaults(candidate);

    const expOut = grantCharacterExp(candidate, pending.expGain);
    candidate.materials.gold += pending.goldGain;
    candidate.materials.furnaceCoals += pending.coalsGain;
    if (pending.hellInvitationsGain) {
      candidate.materials.hellInvitations += pending.hellInvitationsGain;
    }
    if (pending.powerfulEnergiesGain) {
      candidate.materials.powerfulEnergies =
        (candidate.materials.powerfulEnergies ?? 0) + pending.powerfulEnergiesGain;
    }
    if (pending.ancientMaterialKey && pending.ancientMaterialGain) {
      candidate.materials[pending.ancientMaterialKey] =
        (candidate.materials[pending.ancientMaterialKey] ?? 0) + pending.ancientMaterialGain;
    }
    if (pending.interdimensionalFragmentsGain) {
      candidate.materials.interdimensionalFragments =
        (candidate.materials.interdimensionalFragments ?? 0) + pending.interdimensionalFragmentsGain;
    }
    if (pending.antonSoulFragmentsGain) {
      candidate.materials.antonSoulFragments =
        (candidate.materials.antonSoulFragments ?? 0) + pending.antonSoulFragmentsGain;
    }
    candidate.materials.bossCatalysts += pending.bossCatalystsGain ?? legacyCatalysts(pending.dungeonId);

    if (pending.hellRiftCleared) {
      candidate.hellRiftGauge = 0;
    } else if (
      !pending.dungeonId.startsWith('lorien_') &&
      !pending.dungeonId.startsWith('gf_') &&
      !pending.dungeonId.startsWith('sky_')
    ) {
      candidate.hellRiftGauge = Math.min(100, (candidate.hellRiftGauge ?? 0) + 25);
    }

    const hasOwnedUid = (uid: string) =>
      candidate.inventory.some((g) => g.uid === uid) ||
      Object.values(candidate.equipped).some((g) => g?.uid === uid) ||
      Object.values(candidate.extendedEquipped ?? {}).some((g) => g?.uid === uid);

    // Resolve every requested card on the post-level candidate. An impossible
    // selection must not consume the receipt, the old equipment, or any gold.
    const refuse = (error:string) => ({
      redeemedNow:false,alreadyRedeemed:false,levelsGained:0,receivedGear:[],receivedCardId:null,error,
    });
    const free=pending.freeCardGear, bonus=pending.bonusGoldCardGear;
    if (options?.equipBonus && !buyBonusGoldCard) return refuse('请先选中黄金牌。');
    if (buyBonusGoldCard && (candidate.materials.gold < pending.bonusGoldCardCost || !bonus)) {
      return refuse('无法加翻黄金牌，请取消加翻后再领取。');
    }
    if (options?.freeAsMaterials && (equipFree || free.rarity==='epic' || batchProtected(candidate,free))) {
      return refuse('这件免费装备不能改领材料，请重新选择。');
    }
    if (buyBonusGoldCard && (bonus.uid===free.uid || hasOwnedUid(bonus.uid))) {
      return refuse('黄金牌与已有装备重复，请取消加翻。');
    }
    if (equipFree && options?.equipBonus && gearSlot(free)===gearSlot(bonus)) {
      return refuse('两件装备属于同一部位，请只选一件穿戴。');
    }
    const requested=[...(equipFree?[free]:[]),...(options?.equipBonus?[bonus]:[])];
    if (requested.some(item=>hasOwnedUid(item.uid))) return refuse('这件装备已在角色身上或行囊中，请直接领取。');
    const receivedGear: OwnedGearInstance[] = [];
    if (!hasOwnedUid(free.uid)) {
      // The free card is still in escrow. Redeem exactly one form of the reward
      // in the same atomic save as EXP, gold and the permanent run receipt.
      if((pending.weaponRules??0)>=31){
        const history=candidate.recentFreeCards??[];
        candidate.recentFreeCards=[...history.slice(-3),{id:free.templateId,slot:gearSlot(free)}];
      }
      if(options?.freeAsMaterials){
        const payout=disassemblyYield(free,candidate.workshopLevels);
        for(const k of Object.keys(payout) as (keyof typeof payout)[])candidate.materials[k]+=payout[k];
      }else{
        candidate.inventory.push(free);
        receivedGear.push(free);
      }
    }
    if (
      pending.freeCardGear.rarity === 'epic' &&
      !candidate.epicEncyclopediaUnlocked!.includes(pending.freeCardGear.templateId)
    ) {
      candidate.epicEncyclopediaUnlocked!.push(pending.freeCardGear.templateId);
    }

    // Reconcile any Hell Epic attached to this run (avoid double-grant if already picked up or redeemed via hell_drop event)
    const hellRewardId = `${pending.runId}:hell_drop`;
    const hellAlreadyRedeemed = candidate.redeemedRewardIds!.includes(hellRewardId);
    if (pending.hellDroppedEpic && !hasOwnedUid(pending.hellDroppedEpic.uid) && !hellAlreadyRedeemed) {
      candidate.inventory.push(pending.hellDroppedEpic);
      receivedGear.push(pending.hellDroppedEpic);
      if (!candidate.epicEncyclopediaUnlocked!.includes(pending.hellDroppedEpic.templateId)) {
        candidate.epicEncyclopediaUnlocked!.push(pending.hellDroppedEpic.templateId);
      }
    }
    if (pending.hellFragmentsGained && !hellAlreadyRedeemed) {
      for (const [epicId, cnt] of Object.entries(pending.hellFragmentsGained)) {
        candidate.epicFragments![epicId] = (candidate.epicFragments![epicId] ?? 0) + cnt;
      }
    }
    // Mark matching queued hell_drop event redeemed so it won't double-pay!
    if (pending.hellDroppedEpic || pending.hellFragmentsGained) {
      if (!candidate.redeemedRewardIds!.includes(hellRewardId)) {
        candidate.redeemedRewardIds!.push(hellRewardId);
      }
      candidate.pendingRewards = candidate.pendingRewards!.filter((r) => r.rewardId !== hellRewardId);
    }

    if (buyBonusGoldCard) {
      if (hasOwnedUid(bonus.uid)) return refuse('黄金牌与本次掉落重复，请取消加翻。');
      candidate.materials.gold -= pending.bonusGoldCardCost;
      candidate.inventory.push(bonus);
      receivedGear.push(bonus);
    }

    const wornGear = [];
    for (const item of requested) {
      const slot=gearSlot(item);
      const old=candidate.extendedEquipped?.[slot];
      const equipped=equipGearToExtendedSlot(candidate,item.uid,slot);
      if (!equipped.success || candidate.extendedEquipped?.[slot]?.uid!==item.uid) {
        return refuse('「'+gearName(item)+'」无法穿戴。'+(equipped.reason??'请改为收入行囊。'));
      }
      wornGear.push({slot,uid:item.uid,name:gearName(item),previous:old?gearName(old):undefined});
    }

    let receivedCardId: string | null = null;
    if (pending.bonusCardDropId) {
      candidate.ownedCards[pending.bonusCardDropId] =
        (candidate.ownedCards[pending.bonusCardDropId] ?? 0) + 1;
      receivedCardId = pending.bonusCardDropId;
    }

    if (!candidate.clearedDungeons.includes(pending.dungeonId)) {
      candidate.clearedDungeons.push(pending.dungeonId);
    }
    if (pending.milestoneTag && !candidate.worldMilestones.includes(pending.milestoneTag)) {
      candidate.worldMilestones.push(pending.milestoneTag);
    }

    if (candidate.activeRun?.runId === pending.runId || candidate.activeRun === undefined) candidate.activeRun = null;
    applyRaidSettlement(candidate, pending);
    recordJourney(candidate,pending);

    // Permanent deduplication ledger (NEVER evict after 200 — fixes P2-03 / G8-I201!)
    candidate.redeemedRunIds.push(pending.runId);
    if (!candidate.redeemedRewardIds!.includes(rewardId)) {
      candidate.redeemedRewardIds!.push(rewardId);
    }
    candidate.pendingRewards = candidate.pendingRewards!.filter((r) => r.rewardId !== rewardId);

    // Promote next queued boss_clear settlement if any (multi-reward queue — fixes P0-02!)
    const nextQueued = candidate.pendingRewards!.find((r) => r.kind === 'boss_clear' && r.settlement);
    candidate.pendingSettlement = nextQueued?.settlement ?? null;

    // F16, F17 & R12: Strictly gate Adventure Club, Dispatch & Gabriel on eligible v29 main-story campaign clears!
    // Hell mode, Anton Raid, Arena/Towers, and legacy pre-v29 pending settlements NEVER trigger v29 club/Gabriel!
    let gabrielAppeared = false;
    let queuedAccountEvent: PendingAccountSyncEvent | null = null;
    const world = options?.world;
    const dungeon = world?.dungeonById[pending.dungeonId];
    const isMainMap = Boolean(
      world && dungeon && campaignMaps(world).some((d) => d.id === dungeon.id),
    );
    const isEligibleMain =
      typeof pending.isEligibleMainCampaign === 'boolean'
        ? pending.isEligibleMainCampaign && isMainMap
        : Boolean(
            isMainMap &&
              (pending.weaponRules ?? 0) >= 29 &&
              !pending.hellRiftCleared &&
              !pending.hellDroppedEpic &&
              !pending.hellFragmentsGained &&
              !pending.antonZoneId,
          );
    if (isEligibleMain && world && dungeon) {
      const seedChars = Array.from(`${candidate.characterId}:${pending.runId}`, (ch) => ch.charCodeAt(0));
      const gabRes = preRollGabrielOffer({
        profile: candidate,
        world,
        dungeon,
        runId: pending.runId,
        runSeed: parseInt(fnv1aHash(seedChars), 16) >>> 0,
        priorMissStreak: candidate.gabrielMissStreak ?? 0,
      });
      candidate.gabrielMissStreak = gabRes.nextMissStreak;
      if (gabRes.appeared && gabRes.session) {
        candidate.gabrielOffer = gabRes.session;
        gabrielAppeared = true;
      }

      // R12: Strictly prefer frozen clearedRoomCoords from the settlement snapshot (never expand to unplayed side rooms on reload!)
      const roomCoords =
        pending.clearedRoomCoords && pending.clearedRoomCoords.length > 0
          ? pending.clearedRoomCoords
          : options?.clearedRoomCoords && options.clearedRoomCoords.length > 0
            ? options.clearedRoomCoords
            : (dungeon.legacyRooms ?? dungeon.rooms).filter((r) => !r.side).map((r) => r.coord);
      const nextSeq = (candidate.accountSyncSeq ?? 0) + 1;
      candidate.accountSyncSeq = nextSeq;
      const roomKeys = roomCoords.map((c) => `${candidate.characterId}:${pending.runId}:${c}`);
      const clubExpDelta = computeAdventureClubRunExp(roomKeys.length, true);
      queuedAccountEvent = {
        eventId: `ev_${candidate.characterId}_${nextSeq}`,
        characterId: candidate.characterId,
        seq: nextSeq,
        runId: pending.runId,
        clearedRoomKeys: roomKeys,
        isMainCampaignClear: true,
        clubExpDelta,
        dispatchRoomsDelta: roomKeys.length,
      };
      candidate.pendingAccountEvents = [...(candidate.pendingAccountEvents ?? []), queuedAccountEvent];
    }

    // Step 1: Commit candidate (with Gabriel offer + pendingAccountEvent) to storage FIRST!
    const saveRes = this.saveProfile(candidate);
    if (!saveRes.ok) {
      return {
        redeemedNow: false,
        alreadyRedeemed: false,
        levelsGained: 0,
        receivedGear: [],
        receivedCardId: null,
        error: saveRes.error,
      };
    }

    Object.assign(profile, candidate);

    // Step 2: Ordered idempotent reconciliation of ALL pending account events (including any failed earlier seqs!)
    let clubExpGained = 0;
    let dispatchGrantsIssued = 0;
    let accountSyncPending = false;
    let accountSyncWarning: string | undefined;
    let syncError: string | undefined;
    if (options?.account && (profile.pendingAccountEvents?.length ?? 0) > 0) {
      const recon = this.reconcilePendingAccountEvents(profile, options.account);
      clubExpGained = recon.clubExpGained;
      dispatchGrantsIssued = recon.dispatchGrantsIssued;
      accountSyncPending = recon.pendingCount > 0;
      accountSyncWarning = recon.warning;
      syncError = recon.error;
    }

    return {
      redeemedNow: true,
      alreadyRedeemed: false,
      levelsGained: expOut.levelsGained,
      receivedGear,
      ...(wornGear.length ? {wornGear} : {}),
      receivedCardId,
      gabrielAppeared,
      clubExpGained,
      dispatchGrantsIssued,
      accountSyncPending,
      accountSyncWarning,
      ...(syncError ? { error: syncError } : {}),
    };
  }

  /**
   * R02: Reconcile ALL un-acknowledged character -> account Adventure Club / Dispatch events in ascending seq order.
   * - Safe to invoke on boot, before switching characters, or during settlement redemption.
   * - NEVER prunes a character event until the account ledger confirms persistence.
   * - Idempotent when account save succeeded previously while character ack write failed!
   */
  public reconcilePendingAccountEvents(
    profile: PlayerCampaignProfile,
    account: AccountSaveState,
  ): {
    appliedCount: number;
    ackedCount: number;
    clubExpGained: number;
    dispatchGrantsIssued: number;
    pendingCount: number;
    warning?: string;
    error?: string;
  } {
    const queue = [...(profile.pendingAccountEvents ?? [])].sort((a, b) => a.seq - b.seq);
    if (queue.length === 0) {
      return {
        appliedCount: 0,
        ackedCount: 0,
        clubExpGained: 0,
        dispatchGrantsIssued: 0,
        pendingCount: 0,
      };
    }

    const accountCandidate = deepClone(account);
    if (!accountCandidate.clubLedger) {
      accountCandidate.clubLedger = createDefaultAccountClubLedger();
    }
    const ledger = accountCandidate.clubLedger;

    let appliedCount = 0;
    let clubExpGained = 0;
    let dispatchGrantsIssued = 0;
    const confirmedIds = new Set<string>();

    for (const ev of queue) {
      const applied = applyPendingEventToAccountLedger(ledger, ev);
      if (applied.appliedNow) {
        appliedCount += 1;
        clubExpGained += ev.clubExpDelta;
        if (ledger.activeDispatch && applied.newlyCreditedRooms > 0) {
          const disp = advanceDispatchByClearedRooms(
            ledger.activeDispatch,
            applied.newlyCreditedRooms,
            ev.characterId,
          );
          if (disp.receipt) {
            ledger.pendingDispatchReceipts.push(disp.receipt);
            dispatchGrantsIssued += disp.grantsIssued;
          }
        }
        confirmedIds.add(ev.eventId);
      } else if (applied.alreadyApplied) {
        confirmedIds.add(ev.eventId);
      }
    }

    if (appliedCount > 0) {
      const accSave = this.saveAccount(accountCandidate);
      if (!accSave.ok) {
        // Account write failed: keep ALL pending events intact on character so next retry compensates in order!
        return {
          appliedCount: 0,
          ackedCount: 0,
          clubExpGained: 0,
          dispatchGrantsIssued: 0,
          pendingCount: queue.length,
          error: accSave.error ?? '账号冒险团与派遣入账写入失败，已保留待同步队列。',
          warning: '角色奖励已保存，账号冒险团与派遣入账待同步，将在下次结算或重启时自动补账。',
        };
      }
      Object.assign(account, accountCandidate);
    }

    // Account ledger confirmed: prune ONLY confirmed eventIds from character queue!
    const remaining = (profile.pendingAccountEvents ?? []).filter((e) => !confirmedIds.has(e.eventId));
    const ackedCount = (profile.pendingAccountEvents?.length ?? 0) - remaining.length;
    if (ackedCount > 0) {
      const ackCandidate = deepClone(profile);
      ackCandidate.pendingAccountEvents = remaining;
      const ackSave = this.saveProfile(ackCandidate);
      if (ackSave.ok) {
        profile.pendingAccountEvents = remaining;
      } else {
        return {
          appliedCount,
          ackedCount: 0,
          clubExpGained,
          dispatchGrantsIssued,
          pendingCount: queue.length,
          warning: '账号已入账，角色回执写入失败，下次重启将幂等清理（不重复加分）。',
        };
      }
    }

    return {
      appliedCount,
      ackedCount,
      clubExpGained,
      dispatchGrantsIssued,
      pendingCount: remaining.length,
    };
  }

  /**
   * C01 (P0): Two-phase crash-safe idempotent dispatch receipt claim.
   * - Step 1: Persists character materials AND `${targetCharacterId}:${receiptId}` delivery credentials in ONE atomic `saveProfile`.
   *   If Step 1 fails, account receipts stay untouched (`claimed: false`) so the player NEVER loses rewards and can retry safely.
   * - Step 2: Persists `rec.claimed = true` on account in ONE `saveAccount`.
   *   If Step 2 fails, the character ALREADY persisted both materials and credentials, so retry / reload / character switch
   *   ONLY reconciles the account `claimed: true` flag and NEVER grants materials a second time!
   */
  public claimPendingDispatchReceipts(
    profile: PlayerCampaignProfile,
    account: AccountSaveState,
  ): {
    ok: boolean;
    grantedNowCount: number;
    ackedCount: number;
    accountAckPending: boolean;
    warning?: string;
    error?: string;
  } {
    if (this.saving) {
      return {
        ok: false,
        grantedNowCount: 0,
        ackedCount: 0,
        accountAckPending: false,
        error: '正在保存上一步进度，请稍后再领取派遣物资。',
      };
    }
    hydrateProfileDefaults(profile);
    const receipts = account.clubLedger?.pendingDispatchReceipts ?? [];
    const matching = receipts.filter(
      (r) => !r.claimed && r.targetCharacterId === profile.characterId,
    );
    if (matching.length === 0) {
      return { ok: true, grantedNowCount: 0, ackedCount: 0, accountAckPending: false };
    }

    const alreadyCreds = new Set(profile.claimedDispatchReceiptIds ?? []);
    const toGrant = matching.filter((r) => !alreadyCreds.has(dispatchReceiptCredential(r)));
    const allTargetIds = new Set(matching.map((r) => r.receiptId));

    // Step 1: Atomically grant materials + persist stable credentials onto the character slot FIRST!
    if (toGrant.length > 0) {
      const charCandidate = deepClone(profile);
      hydrateProfileDefaults(charCandidate);
      const credList = (charCandidate.claimedDispatchReceiptIds ??= []);
      for (const rec of toGrant) {
        charCandidate.materials.colorlessCubes += rec.materials.colorlessCubes;
        charCandidate.materials.hellInvitations += rec.materials.hellTickets;
        charCandidate.materials.interdimensionalFragments =
          (charCandidate.materials.interdimensionalFragments ?? 0) + rec.materials.interdimensionalFragments;
        const cred = dispatchReceiptCredential(rec);
        if (!credList.includes(cred)) credList.push(cred);
      }
      if (credList.length > 1000) {
        credList.splice(0, credList.length - 1000);
      }
      const charSave = this.saveProfile(charCandidate);
      if (!charSave.ok) {
        // Character write failed: abort cleanly without mutating live profile or account receipt!
        return {
          ok: false,
          grantedNowCount: 0,
          ackedCount: 0,
          accountAckPending: false,
          error: charSave.error ?? '角色存档写入失败，派遣物资已保留待领，请稍后重试。',
        };
      }
      Object.assign(profile, charCandidate);
    }

    // Step 2: Confirm `claimed = true` on the account slot (idempotent; safe to retry after failure!)
    const accCandidate = deepClone(account);
    let markedCount = 0;
    for (const rec of accCandidate.clubLedger?.pendingDispatchReceipts ?? []) {
      if (!rec.claimed && rec.targetCharacterId === profile.characterId && allTargetIds.has(rec.receiptId)) {
        rec.claimed = true;
        markedCount += 1;
      }
    }
    if (markedCount > 0) {
      const accSave = this.saveAccount(accCandidate);
      if (!accSave.ok) {
        return {
          ok: true,
          grantedNowCount: toGrant.length,
          ackedCount: 0,
          accountAckPending: true,
          warning:
            toGrant.length > 0
              ? '派遣物资已保存至角色，账号回执确认写入失败（重启或重试将仅补确认，不重复发放）。'
              : '角色已收到该笔派遣物资，账号回执确认仍待同步（不会重复发放）。',
          error: accSave.error,
        };
      }
      Object.assign(account, accCandidate);
    }

    return {
      ok: true,
      grantedNowCount: toGrant.length,
      ackedCount: markedCount,
      accountAckPending: false,
    };
  }

  /**
   * C01: Silently finish account `claimed = true` ack for any receipt already durably credited onto `profile.claimedDispatchReceiptIds`
   * (called on boot and before switching characters; NEVER grants materials!).
   */
  public reconcileClaimedDispatchReceipts(
    profile: PlayerCampaignProfile,
    account: AccountSaveState,
  ): { ackedCount: number; warning?: string; error?: string } {
    const creds = new Set(profile.claimedDispatchReceiptIds ?? []);
    if (creds.size === 0 || !account.clubLedger?.pendingDispatchReceipts?.length) {
      return { ackedCount: 0 };
    }
    const needsAck = account.clubLedger.pendingDispatchReceipts.some(
      (r) => !r.claimed && r.targetCharacterId === profile.characterId && creds.has(dispatchReceiptCredential(r)),
    );
    if (!needsAck) return { ackedCount: 0 };

    const accCandidate = deepClone(account);
    let ackedCount = 0;
    for (const rec of accCandidate.clubLedger?.pendingDispatchReceipts ?? []) {
      if (!rec.claimed && rec.targetCharacterId === profile.characterId && creds.has(dispatchReceiptCredential(rec))) {
        rec.claimed = true;
        ackedCount += 1;
      }
    }
    const accSave = this.saveAccount(accCandidate);
    if (!accSave.ok) {
      return {
        ackedCount: 0,
        warning: '已发放派遣物资的账号回执待同步，将在下次重启时自动补确认（不会重复发放）。',
        error: accSave.error,
      };
    }
    Object.assign(account, accCandidate);
    return { ackedCount };
  }
}
