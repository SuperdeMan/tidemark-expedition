import type { DungeonRunEngine } from '@core/dungeonRun';
import type { PlayerCampaignProfile } from '@core/progression';
import type { EpicFind } from '@ui/epicFinds';
import type { SharedAudioMixer } from './audioMixer';

export type EpicFlashVariant = 'ground' | 'guardian' | 'raid';

export type ActionSoundEvent =
  | { kind: 'reinforce'; succeeded: boolean }
  | { kind: 'disassemble'; count: number }
  | { kind: 'loot_currency' }
  | { kind: 'loot_gear' }
  | { kind: 'loot_card' }
  | { kind: 'epic_flash'; variant: EpicFlashVariant }
  | { kind: 'reward_select'; selected: boolean }
  | { kind: 'reward_claim'; paidGoldCard: boolean }
  | { kind: 'door_transition' }
  | { kind: 'consumable'; slot: 1 | 2 | 3 | 4 | 5 };

/**
 * Commit-confirmed town/reward/field action sound player (§7.2).
 * Routes strictly through SharedAudioMixer's effects bus, never touches alerts bus or game PRNG,
 * and never holds a persistent AudioVoiceGroup (so viewport voice-group release counts stay exact).
 */
export class ActionSoundPlayer {
  private readonly mixer: SharedAudioMixer | null;
  private readonly playedLog: ActionSoundEvent[] = [];

  constructor(mixer: SharedAudioMixer | null = null) {
    this.mixer = mixer;
  }

  public get played(): readonly ActionSoundEvent[] {
    return this.playedLog;
  }

  public clearLog(): void {
    this.playedLog.length = 0;
  }

  public play(event: ActionSoundEvent): boolean {
    if (!this.mixer) return false;
    if (
      this.mixer.isDisposed ||
      this.mixer.isMuted ||
      this.mixer.isDeviceUnavailable ||
      this.mixer.effectsGain <= 0
    ) {
      return false;
    }
    const ctx = this.mixer.ensureContext(true);
    if (!ctx) return false;
    const buses = this.mixer.getBusInputs();
    if (!buses) return false;

    const effects = buses.effectsIn;
    const t = ctx.currentTime;
    this.playedLog.push(event);
    if (this.playedLog.length > 64) {
      this.playedLog.shift();
    }

    switch (event.kind) {
      case 'reinforce':
        if (event.succeeded) {
          this.tone(ctx, effects, 'triangle', 523.25, 523.25, t, 0.14, 0.11);
          this.tone(ctx, effects, 'triangle', 659.25, 659.25, t + 0.06, 0.16, 0.11);
          this.tone(ctx, effects, 'sine', 783.99, 1046.5, t + 0.12, 0.28, 0.12);
        } else {
          this.tone(ctx, effects, 'sawtooth', 260, 130, t, 0.18, 0.085);
          this.tone(ctx, effects, 'triangle', 175, 92, t + 0.05, 0.22, 0.09);
        }
        return true;

      case 'disassemble':
        this.tone(ctx, effects, 'triangle', 880, 320, t, 0.08, 0.09);
        this.tone(ctx, effects, 'sine', 1240, 1660, t + 0.045, 0.14, 0.08);
        if (event.count > 1) {
          this.tone(ctx, effects, 'sine', 1568, 2093, t + 0.095, 0.16, 0.075);
        }
        return true;

      case 'loot_currency':
        this.tone(ctx, effects, 'sine', 1318.5, 1760, t, 0.06, 0.065);
        return true;

      case 'loot_gear':
        this.tone(ctx, effects, 'triangle', 587.33, 880, t, 0.08, 0.08);
        this.tone(ctx, effects, 'sine', 880, 1174.66, t + 0.045, 0.11, 0.075);
        return true;

      case 'loot_card':
        this.tone(ctx, effects, 'sine', 783.99, 1046.5, t, 0.09, 0.085);
        this.tone(ctx, effects, 'sine', 1046.5, 1567.98, t + 0.06, 0.15, 0.085);
        return true;

      case 'epic_flash': {
        const notes: Array<[number, number, number, number]> =
          event.variant === 'raid'
            ? [
                [0, 523.25, 0.42, 0.11],
                [0.055, 783.99, 0.52, 0.105],
                [0.11, 1046.5, 0.68, 0.095],
                [0.17, 1567.98, 0.85, 0.08],
                [0.24, 2093.0, 0.95, 0.055],
              ]
            : event.variant === 'guardian'
              ? [
                  [0, 440.0, 0.48, 0.11],
                  [0.06, 659.25, 0.55, 0.105],
                  [0.12, 987.77, 0.72, 0.095],
                  [0.185, 1318.51, 0.85, 0.075],
                  [0.26, 1975.53, 0.96, 0.05],
                ]
              : [
                  [0, 659.25, 0.45, 0.115],
                  [0.065, 987.77, 0.57, 0.1],
                  [0.13, 1318.51, 0.81, 0.088],
                  [0.22, 1975.53, 0.97, 0.05],
                ];
        for (const [offset, pitch, length, vol] of notes) {
          this.tone(ctx, effects, 'sine', pitch * 1.008, pitch, t + offset, length, vol);
        }
        return true;
      }

      case 'reward_select':
        this.tone(
          ctx,
          effects,
          'sine',
          event.selected ? 740 : 620,
          event.selected ? 920 : 480,
          t,
          0.045,
          0.06
        );
        return true;

      case 'reward_claim':
        this.tone(ctx, effects, 'triangle', 587.33, 880, t, 0.12, 0.095);
        this.tone(ctx, effects, 'sine', 880, 1174.66, t + 0.06, 0.18, 0.095);
        if (event.paidGoldCard) {
          this.tone(ctx, effects, 'sine', 1174.66, 1760, t + 0.12, 0.26, 0.09);
        }
        return true;

      case 'door_transition':
        this.tone(ctx, effects, 'triangle', 310, 490, t, 0.095, 0.075);
        return true;

      case 'consumable':
        if (event.slot === 1 || event.slot === 3) {
          this.tone(ctx, effects, 'sine', 490, 880, t, 0.11, 0.085);
          this.tone(ctx, effects, 'sine', 740, 1174.66, t + 0.045, 0.12, 0.075);
        } else {
          this.tone(ctx, effects, 'triangle', 360, 720, t, 0.13, 0.09);
          this.tone(ctx, effects, 'sine', 540, 1080, t + 0.05, 0.14, 0.08);
        }
        return true;
    }
  }

  private tone(
    ctx: AudioContext,
    dest: GainNode,
    type: OscillatorType,
    startHz: number,
    endHz: number,
    startSec: number,
    durationSec: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, startHz), startSec);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), startSec + Math.max(0.015, durationSec));
    env.gain.setValueAtTime(0.001, startSec);
    env.gain.linearRampToValueAtTime(Math.max(0.002, peakGain), startSec + Math.min(0.008, durationSec * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, startSec + Math.max(0.02, durationSec));
    osc.connect(env).connect(dest);
    osc.start(startSec);
    osc.stop(startSec + Math.max(0.025, durationSec) + 0.01);
  }
}

export function readConsumableCount(
  consumables: PlayerCampaignProfile['consumables'],
  slot: 1 | 2 | 3 | 4 | 5
): number {
  switch (slot) {
    case 1:
      return consumables.remiKiss ?? 0;
    case 2:
      return consumables.warlordPotion ?? 0;
    case 3:
      return consumables.fateCoin ?? 0;
    case 4:
      return consumables.mindStimulant ?? 0;
    case 5:
      return consumables.superArmorPotion ?? 0;
  }
}

/**
 * Unified consumable consumer shared by keyboard, gamepad, and combat-bar clicks (§7.2).
 * Judges consumption strictly by actual inventory quantity delta (never by return string truthiness or HP delta):
 * - Full-HP Remi's Kiss that decrements quantity STILL sounds once.
 * - Arena / Death Tower disabled notices, pause, dead state, or empty stock remain strictly silent.
 */
export function tryUseConsumableWithSound(
  engine: DungeonRunEngine,
  slot: 1 | 2 | 3 | 4 | 5,
  player: ActionSoundPlayer | null | undefined
): { message: string | null; consumed: boolean } {
  const before = readConsumableCount(engine.profile.consumables, slot);
  const message = engine.useConsumable(slot);
  const after = readConsumableCount(engine.profile.consumables, slot);
  const consumed = after < before;
  if (consumed) {
    player?.play({ kind: 'consumable', slot });
  }
  return { message, consumed };
}

function sumOwnedCards(ownedCards: Record<string, number>): number {
  let total = 0;
  for (const count of Object.values(ownedCards)) {
    total += count ?? 0;
  }
  return total;
}

/**
 * Read-only per-viewport observer for dungeon door transitions, coalesced loot pickups, and epic flash chimes.
 * Never mutates engine state, never runs in headless tests/replays, and pre-seeds owned/resumed items to avoid reload chimes.
 */
export class DungeonActionSoundTracker {
  private lastRoomCoord: string;
  private lastCollectedGold: number;
  private lastCollectedCoals: number;
  private lastCardTotal: number;
  private readonly seenGearUids: Set<string>;
  private readonly seenEpicUids: Set<string>;
  private lastEpicChimeMs = -Infinity;

  constructor(engine: DungeonRunEngine) {
    this.lastRoomCoord = engine.currentRoomCoord;
    this.lastCollectedGold = engine.collectedGold;
    this.lastCollectedCoals = engine.collectedCoals;
    this.lastCardTotal = sumOwnedCards(engine.profile.ownedCards);
    this.seenGearUids = new Set<string>(engine.collectedGear.map((g) => g.uid));
    this.seenEpicUids = new Set<string>();
    for (const g of engine.collectedGear) {
      if (g.rarity === 'epic') this.seenEpicUids.add(g.uid);
    }
    for (const g of engine.profile.inventory) {
      if (g.rarity === 'epic') this.seenEpicUids.add(g.uid);
    }
    for (const r of engine.profile.pendingRewards ?? []) {
      if (r.epicGear?.uid) this.seenEpicUids.add(r.epicGear.uid);
    }
  }

  public get epicSeenSet(): Set<string> {
    return this.seenEpicUids;
  }

  public observeStep(
    engine: DungeonRunEngine,
    player: ActionSoundPlayer | null | undefined,
    isPractice = false,
    isReplay = false
  ): void {
    // 1. Door transition: strictly on real room coordinate change (never initial load / resume / same-room reset)
    if (engine.currentRoomCoord !== this.lastRoomCoord) {
      this.lastRoomCoord = engine.currentRoomCoord;
      if (!isReplay) {
        player?.play({ kind: 'door_transition' });
      }
    }

    // 2. Coalesced loot pickups within this step (auto-pickup on door/victory emits ONE sound, not one per coin)
    let pickedNonEpicGear = false;
    for (const item of engine.collectedGear) {
      if (this.seenGearUids.has(item.uid)) continue;
      this.seenGearUids.add(item.uid);
      // P2 · 08: Epics are exclusively owned by the epic_flash path (even on same-tick drop + immediate pickup!)
      if (item.rarity === 'epic') {
        continue;
      }
      pickedNonEpicGear = true;
    }

    const cardTotal = sumOwnedCards(engine.profile.ownedCards);
    const pickedCard = cardTotal > this.lastCardTotal;
    this.lastCardTotal = cardTotal;

    const pickedCurrency =
      engine.collectedGold > this.lastCollectedGold ||
      engine.collectedCoals > this.lastCollectedCoals;
    this.lastCollectedGold = engine.collectedGold;
    this.lastCollectedCoals = engine.collectedCoals;

    if (isPractice || isReplay) return;

    if (pickedNonEpicGear) {
      player?.play({ kind: 'loot_gear' });
    } else if (pickedCard) {
      player?.play({ kind: 'loot_card' });
    } else if (pickedCurrency) {
      player?.play({ kind: 'loot_currency' });
    }
  }

  public observeEpicFinds(
    finds: readonly EpicFind[],
    nowMs: number,
    player: ActionSoundPlayer | null | undefined
  ): { triggered: boolean; sounded: boolean; variant: EpicFlashVariant | null } {
    if (finds.length === 0) return { triggered: false, sounded: false, variant: null };
    if (nowMs - this.lastEpicChimeMs <= 900) return { triggered: false, sounded: false, variant: null };
    this.lastEpicChimeMs = nowMs;
    const variant: EpicFlashVariant = finds.some((f) => f.source === '团本翻牌')
      ? 'raid'
      : finds.some((f) => f.source === '深渊守卫')
        ? 'guardian'
        : 'ground';
    const sounded = Boolean(player?.play({ kind: 'epic_flash', variant }));
    return { triggered: true, sounded, variant };
  }
}
