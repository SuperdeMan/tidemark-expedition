import {
  equipReason,
  type OwnedGearInstance,
  type PlayerCampaignProfile,
} from './progression';
import type { WeaponRules } from './types';

export const WEAPON_SWAP_COOLDOWN_TICKS = 300; // 5.0 seconds at 60Hz (t+299 rejected, t+300 allowed!)

export type WeaponLifecycleOperation =
  | 'dismantle'
  | 'sell'
  | 'engrave'
  | 'vault_deposit'
  | 'job_change'
  | 'preset_load';

export interface SecondaryWeaponValidationResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly weapon?: OwnedGearInstance;
}

/**
 * C4-35: Register a secondary hot-swap weapon by owned inventory UID (no 17th slot!).
 * - Validates via `equipReason(profile, item, 'weapon')`.
 * - Allows same templateId with DIFFERENT UID; rejects SAME UID as equipped primary weapon!
 * - Rejects borrowed/trial/vault/unowned weapons!
 */
export function registerSecondaryWeapon(
  profile: PlayerCampaignProfile,
  weaponUid: string | null,
): SecondaryWeaponValidationResult {
  if (weaponUid === null) {
    profile.secondaryWeaponUid = null;
    return { ok: true };
  }
  const primaryUid = profile.equipped.weapon?.uid ?? profile.extendedEquipped?.weapon?.uid ?? null;
  if (primaryUid && primaryUid === weaponUid) {
    return { ok: false, reason: '同一把武器不能同时用作主武器和副武器。' };
  }
  const item = profile.inventory.find((g) => g.uid === weaponUid);
  if (!item) {
    return { ok: false, reason: '副武器必须为角色背包中的合法原件（不能登记借用/试玩/金库物品）。' };
  }
  const err = equipReason(profile, item, 'weapon');
  if (err) {
    return { ok: false, reason: err };
  }
  profile.secondaryWeaponUid = item.uid;
  return { ok: true, weapon: item };
}

/** Resolve currently registered secondary weapon original from inventory, verifying ownership & legality! */
export function resolveRegisteredSecondaryWeapon(
  profile: PlayerCampaignProfile,
): { weapon: OwnedGearInstance | null; missingOrInvalidReason?: string } {
  const uid = profile.secondaryWeaponUid ?? null;
  if (!uid) return { weapon: null };
  const primaryUid = profile.equipped.weapon?.uid ?? profile.extendedEquipped?.weapon?.uid ?? null;
  if (primaryUid && primaryUid === uid) {
    return { weapon: null, missingOrInvalidReason: '主副手选中了同一把武器，请重新选择副武器。' };
  }
  const item = profile.inventory.find((g) => g.uid === uid);
  if (!item) {
    return { weapon: null, missingOrInvalidReason: '登记的副武器原件已不在背包中，请重新登记。' };
  }
  const err = equipReason(profile, item, 'weapon');
  if (err) {
    return { weapon: null, missingOrInvalidReason: `副武器不再满足穿戴条件：${err}` };
  }
  return { weapon: item };
}

/** Guard inventory mutations (dismantle/sell/engrave/vault/job_change) when an item is locked as secondary weapon! */
export function checkSecondaryWeaponLifecycleGuard(
  profile: PlayerCampaignProfile,
  weaponUid: string,
  operation: WeaponLifecycleOperation,
  inActiveRun = false,
): { allowed: boolean; reason?: string } {
  if (!profile.secondaryWeaponUid || profile.secondaryWeaponUid !== weaponUid) {
    return { allowed: true };
  }
  if (inActiveRun) {
    return { allowed: false, reason: '出征进行中已锁定副武器原件，请返回城镇后再操作。' };
  }
  if (operation === 'job_change' || operation === 'preset_load') {
    const item = profile.inventory.find((g) => g.uid === weaponUid);
    if (!item || equipReason(profile, item, 'weapon')) {
      return { allowed: false, reason: '转职或切换预设前请先解除不兼容的副武器登记。' };
    }
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: '该原件当前登记为热切副武器，请先在配装页解除副武器登记后再分解、出售、铭刻或存入金库。',
  };
}

export interface WeaponSwapGateState {
  readonly tick: number;
  readonly playerState: string;
  readonly playerZ: number;
  readonly hasActiveSkill: boolean;
  readonly finishSwordDance?: boolean;
  readonly hasHardCc: boolean;
  readonly mountedOrCarryingOrInteracting: boolean;
  readonly wheelOrModalOrSaving: boolean;
}

export interface WeaponSwapCrossRoomSnapshot {
  readonly activeIndex: 0 | 1;
  readonly remainingCooldownTicks: number;
  readonly saviorEnergyByUid: Readonly<Record<string, number>>;
  readonly saviorLibTicksByUid: Readonly<Record<string, number>>;
  /** G01: Frozen run-start swap eligibility & weapon copies so Town edits never mutate a suspended run. */
  readonly allowedInThisRun?: boolean;
  readonly primaryWeaponSnapshot?: OwnedGearInstance | null;
  readonly secondaryWeaponSnapshot?: OwnedGearInstance | null;
}

export interface InFlightCastWeaponSnapshot {
  readonly castId: number;
  readonly weaponUid: string | null;
  readonly templateId: string | null;
  readonly physAtk: number;
  readonly magAtk: number;
  readonly indepAtk: number;
}

/**
 * C4-35 & C4-36: Combat Secondary Weapon Hot-Swap State Machine (`F2` / Right Stick Click).
 * - Frozen copies of primary & secondary weapons at departure (never mutates town equipped/inventory!).
 * - Strict `readyTick = tick + 300` (t+299 rejected, t+300 allowed; immune to skill/item CD resets!).
 * - Tracks Savior weapon energy & liberation timer strictly per weapon UID!
 * - Clamps HP/MP on swap without healing when swapping back!
 */
export class WeaponHotSwapController {
  public readonly allowedInThisRun: boolean;
  public readonly restoredFromWeaponSnapshot: boolean;
  public readonly weapons: readonly [OwnedGearInstance | null, OwnedGearInstance | null];
  public activeIndex: 0 | 1 = 0;
  public readyTick = 0;
  private saviorEnergyByUid: Record<string, number> = {};
  private saviorLibTicksByUid: Record<string, number> = {};

  constructor(params: {
    rules: WeaponRules;
    isDisallowedMode: boolean; // arena / practice / trial / albert / tower / replay / duel
    primaryWeapon: OwnedGearInstance | null;
    secondaryWeapon: OwnedGearInstance | null;
    resume?: WeaponSwapCrossRoomSnapshot | null;
    initialTick?: number;
  }) {
    const hasEmbeddedWeapons = params.resume?.primaryWeaponSnapshot !== undefined;
    this.restoredFromWeaponSnapshot = hasEmbeddedWeapons;
    const primarySource = hasEmbeddedWeapons ? (params.resume!.primaryWeaponSnapshot ?? null) : params.primaryWeapon;
    const secondarySource = hasEmbeddedWeapons ? (params.resume!.secondaryWeaponSnapshot ?? null) : params.secondaryWeapon;
    const snapshotAllowed = hasEmbeddedWeapons
      ? (params.resume!.allowedInThisRun ?? Boolean(primarySource && secondarySource))
      : true;
    const canSwap =
      params.rules >= 29 &&
      !params.isDisallowedMode &&
      snapshotAllowed &&
      Boolean(primarySource && secondarySource);
    this.allowedInThisRun = canSwap;
    this.weapons = [
      primarySource ? JSON.parse(JSON.stringify(primarySource)) : null,
      canSwap && secondarySource ? JSON.parse(JSON.stringify(secondarySource)) : null,
    ];
    if (params.resume) {
      this.saviorEnergyByUid = { ...params.resume.saviorEnergyByUid };
      this.saviorLibTicksByUid = { ...params.resume.saviorLibTicksByUid };
      if (canSwap) {
        this.activeIndex = params.resume.activeIndex;
        this.readyTick = (params.initialTick ?? 0) + Math.max(0, params.resume.remainingCooldownTicks);
      }
    }
  }

  public getActiveWeapon(): OwnedGearInstance | null {
    return this.weapons[this.activeIndex] ?? this.weapons[0];
  }

  public getInactiveWeapon(): OwnedGearInstance | null {
    return this.weapons[this.activeIndex === 0 ? 1 : 0];
  }

  public getRemainingCooldownTicks(tick: number): number {
    return Math.max(0, this.readyTick - tick);
  }

  /** Advance per-UID liberation timers even while stowed (swapping away decays timer without resetting!). */
  public tickStowedTimers(excludeUid?: string | null): void {
    for (const uid of Object.keys(this.saviorLibTicksByUid)) {
      if (excludeUid && uid === excludeUid) continue;
      if ((this.saviorLibTicksByUid[uid] ?? 0) > 0) {
        this.saviorLibTicksByUid[uid] = Math.max(0, this.saviorLibTicksByUid[uid]! - 1);
      }
    }
  }

  public getSaviorStateForUid(uid: string | null | undefined): { energy: number; liberationTicks: number } {
    if (!uid) return { energy: 0, liberationTicks: 0 };
    return {
      energy: this.saviorEnergyByUid[uid] ?? 0,
      liberationTicks: this.saviorLibTicksByUid[uid] ?? 0,
    };
  }

  public setSaviorStateForUid(uid: string | null | undefined, energy: number, liberationTicks: number): void {
    if (!uid) return;
    this.saviorEnergyByUid[uid] = Math.max(0, Math.min(100, energy));
    this.saviorLibTicksByUid[uid] = Math.max(0, liberationTicks);
  }

  public trySwap(gate: WeaponSwapGateState): {
    swapped: boolean;
    reason?: string;
    activeWeapon: OwnedGearInstance | null;
    activeIndex: 0 | 1;
  } {
    if (!this.allowedInThisRun || !this.weapons[1]) {
      return { swapped: false, reason: '当前模式或配装未启用副武器热切。', activeWeapon: this.getActiveWeapon(), activeIndex: this.activeIndex };
    }
    if (gate.wheelOrModalOrSaving) {
      return { swapped: false, reason: '当前界面或存盘锁定中，无法热切武器。', activeWeapon: this.getActiveWeapon(), activeIndex: this.activeIndex };
    }
    const finishing = gate.finishSwordDance && gate.playerState === 'skill' && gate.hasActiveSkill;
    if (
      gate.playerZ > 0 ||
      (gate.hasActiveSkill && !finishing) ||
      gate.hasHardCc ||
      gate.mountedOrCarryingOrInteracting ||
      (!finishing && gate.playerState !== 'idle' && gate.playerState !== 'walk')
    ) {
      return { swapped: false, reason: '仅地面待机或普通行走状态下允许热切武器。', activeWeapon: this.getActiveWeapon(), activeIndex: this.activeIndex };
    }
    if (gate.tick < this.readyTick) {
      return {
        swapped: false,
        reason: `副武器热切冷却中（剩余 ${this.readyTick - gate.tick} 刻）。`,
        activeWeapon: this.getActiveWeapon(),
        activeIndex: this.activeIndex,
      };
    }

    this.activeIndex = this.activeIndex === 0 ? 1 : 0;
    this.readyTick = gate.tick + WEAPON_SWAP_COOLDOWN_TICKS;
    return {
      swapped: true,
      activeWeapon: this.getActiveWeapon(),
      activeIndex: this.activeIndex,
    };
  }

  /** Clamp current HP/MP cleanly to new weapon max HP/MP without healing when swapping back! */
  public static clampVitalsAfterSwap(
    hp: number,
    mp: number,
    newMaxHp: number,
    newMaxMp: number,
  ): { hp: number; mp: number } {
    return {
      hp: Math.max(1, Math.min(hp, Math.max(1, newMaxHp))),
      mp: Math.max(0, Math.min(mp, Math.max(0, newMaxMp))),
    };
  }

  public snapshotCastWeapon(castId: number): InFlightCastWeaponSnapshot {
    const w = this.getActiveWeapon();
    return {
      castId,
      weaponUid: w?.uid ?? null,
      templateId: w?.templateId ?? null,
      physAtk: w?.physAtk ?? 0,
      magAtk: w?.magAtk ?? 0,
      indepAtk: w?.indepAtk ?? 0,
    };
  }

  public exportCrossRoomSnapshot(currentTick: number): WeaponSwapCrossRoomSnapshot {
    return {
      activeIndex: this.activeIndex,
      remainingCooldownTicks: this.getRemainingCooldownTicks(currentTick),
      saviorEnergyByUid: { ...this.saviorEnergyByUid },
      saviorLibTicksByUid: { ...this.saviorLibTicksByUid },
      allowedInThisRun: this.allowedInThisRun,
      primaryWeaponSnapshot: this.weapons[0] ? JSON.parse(JSON.stringify(this.weapons[0])) : null,
      secondaryWeaponSnapshot: this.weapons[1] ? JSON.parse(JSON.stringify(this.weapons[1])) : null,
    };
  }
}
