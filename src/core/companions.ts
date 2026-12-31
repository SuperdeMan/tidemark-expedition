import {
  getReinforceAtkBonusPct,
  type PlayerCampaignProfile,
} from './progression';
import type { ClassId } from './types';

export type CompanionSourceKind = 'account_character' | 'legendary_contract';

export interface CompanionRosterSlot {
  readonly slotIndex: 0 | 1;
  readonly sourceKind: CompanionSourceKind;
  readonly characterId?: string;
  readonly contractId?: string;
  readonly jobId: ClassId;
  readonly displayName: string;
}

export interface FrozenCompanionDeparture {
  readonly slotIndex: 0 | 1;
  readonly sourceKind: CompanionSourceKind;
  readonly sourceId: string;
  readonly jobId: ClassId;
  readonly displayName: string;
  readonly weaponTemplateId: string | null;
  readonly inheritedAtk: number;
  readonly level: number;
  readonly hardControlCooldownTicks: number;
}

export type CompanionRosterIssueReason =
  | 'self_selected'
  | 'duplicate_entity'
  | 'character_missing'
  | 'dispatched'
  | 'garrison_locked'
  | 'not_owned_contract';

export interface CompanionValidationResult {
  readonly valid: boolean;
  readonly frozen: readonly FrozenCompanionDeparture[];
  readonly issues: readonly { readonly slotIndex: number; readonly reason: CompanionRosterIssueReason; readonly message: string }[];
}

export const TACTICAL_COMMAND_DURATIONS = {
  focus_fire: 180,
  guard_mechanism: 180,
  hard_control: 90,
  shield: 120,
} as const;

export const TACTICAL_HARD_CONTROL_COOLDOWN = 480;
export const TACTICAL_SHIELD_DR_RATIO = 0.25;

export type TacticalCommandKind = keyof typeof TACTICAL_COMMAND_DURATIONS;

export interface ActiveTacticalOrder {
  readonly seatIndex: number;
  readonly kind: TacticalCommandKind;
  readonly targetUid: number | null;
  readonly guardPoint: { readonly x: number; readonly y: number } | null;
  readonly issuedTick: number;
  readonly expiresTick: number;
}

export interface TacticalCommandResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly order?: ActiveTacticalOrder;
}

/**
 * C3-17: Validate up to 2 companion slots with strict entity identity checks (NEVER guesses by jobId!).
 * - Zero companions is legal (`valid: true`, `frozen: []`).
 * - Rejects self-selection, duplicates, missing characters, dispatched alts, garrison-locked alts, or unowned contracts.
 * - Freezes each character's OWN equipped weapon & level at departure!
 */
export function validateAndFreezeCompanionRoster(params: {
  mainCharacterId: string;
  requestedSlots: readonly CompanionRosterSlot[];
  rosterById: Readonly<Record<string, PlayerCampaignProfile>>;
  ownedContractIds?: ReadonlySet<string>;
  dispatchedCharacterIds?: ReadonlySet<string>;
  garrisonCharacterIds?: ReadonlySet<string>;
}): CompanionValidationResult {
  const issues: Array<{ slotIndex: number; reason: CompanionRosterIssueReason; message: string }> = [];
  const frozen: FrozenCompanionDeparture[] = [];
  const seenEntities = new Set<string>([params.mainCharacterId]);

  for (const slot of params.requestedSlots.slice(0, 2)) {
    if (slot.sourceKind === 'account_character') {
      const cid = slot.characterId ?? '';
      if (!cid || cid === params.mainCharacterId) {
        issues.push({ slotIndex: slot.slotIndex, reason: 'self_selected', message: '主控角色不能作为同行副官出战。' });
        continue;
      }
      if (seenEntities.has(cid)) {
        issues.push({ slotIndex: slot.slotIndex, reason: 'duplicate_entity', message: '同一角色不能重复编入副官席位。' });
        continue;
      }
      if (params.dispatchedCharacterIds?.has(cid)) {
        issues.push({ slotIndex: slot.slotIndex, reason: 'dispatched', message: '该角色正在执行冒险团派遣，需先召回。' });
        continue;
      }
      if (params.garrisonCharacterIds?.has(cid)) {
        issues.push({ slotIndex: slot.slotIndex, reason: 'garrison_locked', message: '该角色正在攻坚守备队中锁定。' });
        continue;
      }
      const alt = params.rosterById[cid];
      if (!alt) {
        issues.push({ slotIndex: slot.slotIndex, reason: 'character_missing', message: '未找到指定角色档案。' });
        continue;
      }
      seenEntities.add(cid);
      const wpn = alt.equipped.weapon;
      const baseAtk = Math.max(wpn?.physAtk ?? 0, wpn?.magAtk ?? 0, 120);
      const reinforceMult = 1 + getReinforceAtkBonusPct(wpn?.reinforceLevel ?? 0) / 100;
      const inheritedAtk = Math.round(Math.max(400, baseAtk * reinforceMult * 1.35 + alt.level * 22));
      frozen.push({
        slotIndex: slot.slotIndex,
        sourceKind: 'account_character',
        sourceId: cid,
        jobId: alt.jobId as ClassId,
        displayName: alt.characterName || slot.displayName,
        weaponTemplateId: wpn?.templateId ?? null,
        inheritedAtk,
        level: alt.level,
        hardControlCooldownTicks: 0,
      });
    } else {
      const lid = slot.contractId ?? '';
      if (!lid || (params.ownedContractIds && !params.ownedContractIds.has(lid))) {
        issues.push({ slotIndex: slot.slotIndex, reason: 'not_owned_contract', message: '尚未签约该传奇副官。' });
        continue;
      }
      if (seenEntities.has(`contract:${lid}`)) {
        issues.push({ slotIndex: slot.slotIndex, reason: 'duplicate_entity', message: '同一传奇副官不能重复上阵。' });
        continue;
      }
      seenEntities.add(`contract:${lid}`);
      frozen.push({
        slotIndex: slot.slotIndex,
        sourceKind: 'legendary_contract',
        sourceId: lid,
        jobId: slot.jobId,
        displayName: slot.displayName,
        weaponTemplateId: null,
        inheritedAtk: 1450,
        level: 85,
        hardControlCooldownTicks: 0,
      });
    }
  }

  return {
    valid: issues.length === 0,
    frozen,
    issues,
  };
}

/**
 * C3-17: Tactical Companion Wheel Controller (`KeyM` / `RT + D-Pad Down`).
 * - Focus Fire (180t), Guard Mechanism (180t), Hard Control (per-companion CD, respects boss CC immunity), Shield (120t non-stacking).
 * - Invalid commands NEVER deduct CD; zero companions gives clear reason; cleared cleanly on room/reset/death.
 * - Companions strictly NEVER bypass memory sequences, Mateka white flash, Agnes reflect, or personal trials!
 */
export class TacticalWheelController {
  public wheelOpen = false;
  public activeOrder: ActiveTacticalOrder | null = null;
  public shieldUntilTick = 0;
  private hardControlReadyTickBySeat = new Map<number, number>();
  public readonly companionCanCheatPersonalMechanic = false as const;

  public resetRoom(): void {
    this.wheelOpen = false;
    this.activeOrder = null;
    this.shieldUntilTick = 0;
  }

  public resetAll(): void {
    this.resetRoom();
    this.hardControlReadyTickBySeat.clear();
  }

  public openWheel(companionCount: number): { ok: boolean; reason?: string } {
    if (companionCount <= 0) {
      this.wheelOpen = false;
      return { ok: false, reason: '当前没有同行副官，无法打开战术轮盘。' };
    }
    this.wheelOpen = true;
    return { ok: true };
  }

  public closeWheel(): void {
    this.wheelOpen = false;
  }

  public issueCommand(params: {
    kind: TacticalCommandKind;
    tick: number;
    companionCount: number;
    seatIndex?: number;
    target?: { uid: number; visibleInViewport: boolean; hp: number; isBossCcImmune?: boolean } | null;
    guardPoint?: { x: number; y: number } | null;
  }): TacticalCommandResult {
    if (params.companionCount <= 0) {
      return { ok: false, reason: '当前没有同行副官在场。' };
    }
    const seat = Math.max(0, Math.min(params.companionCount - 1, params.seatIndex ?? 0));

    if (params.kind === 'focus_fire') {
      if (!params.target || params.target.hp <= 0 || !params.target.visibleInViewport) {
        return { ok: false, reason: '无视野内可锁定目标，未消耗冷却。' };
      }
      const order: ActiveTacticalOrder = {
        seatIndex: seat,
        kind: 'focus_fire',
        targetUid: params.target.uid,
        guardPoint: null,
        issuedTick: params.tick,
        expiresTick: params.tick + TACTICAL_COMMAND_DURATIONS.focus_fire,
      };
      this.activeOrder = order;
      this.wheelOpen = false;
      return { ok: true, order };
    }

    if (params.kind === 'guard_mechanism') {
      if (!params.guardPoint) {
        return { ok: false, reason: '未指定守机关坐标，未消耗冷却。' };
      }
      const order: ActiveTacticalOrder = {
        seatIndex: seat,
        kind: 'guard_mechanism',
        targetUid: null,
        guardPoint: { x: params.guardPoint.x, y: params.guardPoint.y },
        issuedTick: params.tick,
        expiresTick: params.tick + TACTICAL_COMMAND_DURATIONS.guard_mechanism,
      };
      this.activeOrder = order;
      this.wheelOpen = false;
      return { ok: true, order };
    }

    if (params.kind === 'hard_control') {
      const readyTick = this.hardControlReadyTickBySeat.get(seat) ?? 0;
      if (params.tick < readyTick) {
        return { ok: false, reason: `副官强控冷却中（剩余 ${Math.ceil((readyTick - params.tick) / 60)} 秒）。` };
      }
      if (!params.target || params.target.hp <= 0 || !params.target.visibleInViewport) {
        return { ok: false, reason: '视野内无合法强控目标，未消耗冷却。' };
      }
      if (params.target.isBossCcImmune) {
        return { ok: false, reason: '目标当前免疫控制，未消耗强控冷却。' };
      }
      this.hardControlReadyTickBySeat.set(seat, params.tick + TACTICAL_HARD_CONTROL_COOLDOWN);
      const order: ActiveTacticalOrder = {
        seatIndex: seat,
        kind: 'hard_control',
        targetUid: params.target.uid,
        guardPoint: null,
        issuedTick: params.tick,
        expiresTick: params.tick + TACTICAL_COMMAND_DURATIONS.hard_control,
      };
      this.activeOrder = order;
      this.wheelOpen = false;
      return { ok: true, order };
    }

    // Shield: 120 ticks, non-stacking (refreshes duration cap without doubling DR!)
    this.shieldUntilTick = Math.max(this.shieldUntilTick, params.tick + TACTICAL_COMMAND_DURATIONS.shield);
    const order: ActiveTacticalOrder = {
      seatIndex: seat,
      kind: 'shield',
      targetUid: null,
      guardPoint: null,
      issuedTick: params.tick,
      expiresTick: this.shieldUntilTick,
    };
    this.activeOrder = order;
    this.wheelOpen = false;
    return { ok: true, order };
  }

  public getShieldDamageReductionRatio(tick: number): number {
    return this.shieldUntilTick > 0 && tick <= this.shieldUntilTick ? TACTICAL_SHIELD_DR_RATIO : 0;
  }

  public getHardControlRemainingTicks(seatIndex: number, tick: number): number {
    return Math.max(0, (this.hardControlReadyTickBySeat.get(seatIndex) ?? 0) - tick);
  }

  public tick(currentTick: number, aliveTargetUids?: ReadonlySet<number>): void {
    if (this.activeOrder) {
      if (
        currentTick > this.activeOrder.expiresTick ||
        (this.activeOrder.targetUid !== null && aliveTargetUids && !aliveTargetUids.has(this.activeOrder.targetUid))
      ) {
        this.activeOrder = null;
      }
    }
    if (this.shieldUntilTick > 0 && currentTick > this.shieldUntilTick) {
      this.shieldUntilTick = 0;
    }
  }
}

/**
 * ADR-5 (M-V36 pragmatic split): Shared combat auras projected from the player onto live Companion APCs.
 * - M-V36 delivers attack / dual-speed / DR aura sharing (Crusader Slow Heal, Life Fountain, Healing Wind,
 *   Apocalypse, Belief Aura; Nen Master Solar Breath / Ultimate Guard).
 * - Companion independent HP / hit-taking / direct HP healing / companion revive are explicitly deferred to M-V37.
 */
export interface CompanionSharedAuraModsV36 {
  readonly attackPct: number;
  readonly atkSpdPct: number;
  readonly moveSpdPct: number;
  readonly drRatio: number;
  readonly sources: readonly string[];
}

export const EMPTY_COMPANION_SHARED_AURA_V36: CompanionSharedAuraModsV36 = Object.freeze({
  attackPct: 0,
  atkSpdPct: 0,
  moveSpdPct: 0,
  drRatio: 0,
  sources: Object.freeze([]),
});

export function mergeCompanionSharedAurasV36(
  list: readonly CompanionSharedAuraModsV36[],
): CompanionSharedAuraModsV36 {
  let attackPct = 0;
  let atkSpdPct = 0;
  let moveSpdPct = 0;
  let drRatio = 0;
  const sources: string[] = [];
  for (const a of list) {
    attackPct += Math.max(0, a.attackPct);
    atkSpdPct += Math.max(0, a.atkSpdPct);
    moveSpdPct += Math.max(0, a.moveSpdPct);
    drRatio = Math.min(0.6, Math.max(drRatio, Math.max(0, a.drRatio)));
    for (const src of a.sources) {
      if (!sources.includes(src)) sources.push(src);
    }
  }
  return {
    attackPct: Math.min(120, attackPct),
    atkSpdPct: Math.min(80, atkSpdPct),
    moveSpdPct: Math.min(80, moveSpdPct),
    drRatio,
    sources,
  };
}

export function applyCompanionSharedAuraV36(
  baseAtk: number,
  baseAttackCooldownTicks: number,
  baseMoveSpeedX: number,
  baseMoveSpeedY: number,
  aura: CompanionSharedAuraModsV36,
): {
  effectiveAtk: number;
  effectiveCooldownTicks: number;
  effectiveMoveSpeedX: number;
  effectiveMoveSpeedY: number;
  drRatio: number;
} {
  const effectiveAtk = Math.max(1, Math.round(baseAtk * (1 + Math.max(0, aura.attackPct) / 100)));
  const effectiveCooldownTicks = Math.max(
    18,
    Math.round(baseAttackCooldownTicks / (1 + Math.max(0, aura.atkSpdPct) / 100)),
  );
  const moveMult = 1 + Math.max(0, aura.moveSpdPct) / 100;
  return {
    effectiveAtk,
    effectiveCooldownTicks,
    effectiveMoveSpeedX: Math.round(baseMoveSpeedX * moveMult),
    effectiveMoveSpeedY: Math.round(baseMoveSpeedY * moveMult),
    drRatio: Math.max(0, Math.min(0.6, aura.drRatio)),
  };
}
