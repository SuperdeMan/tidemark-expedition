import { caption } from './displayNames';
import { detonatesSin, SIN_AURA_ID } from './v36Combat';
import type { ActiveBuffInstance } from './types';
import type { PlayableJobId } from './progression';
import type {
  ElementType,
  SkillDefinition,
  SkillStatusInflict,
  V35ClassMechanicSnapshot,
} from './types';

// ============================================================================
// V35 · T1–T2 Eight-Class Cross-Skill Mechanics Runtime (60Hz · Zero DOM)
// Strictly gated by `weaponRules >= 35` so `rules <= 34` hashes stay bit-exact.
// ============================================================================

export type SwordMasterElement = 'ice' | 'fire' | 'light' | 'dark';

export const SWORD_MASTER_ELEMENTS: readonly SwordMasterElement[] = ['ice', 'fire', 'light', 'dark'];
export const SWORD_MASTER_CANCEL_MAX = 5;
export const SWORD_MASTER_CANCEL_REGEN_TICKS = 240;
export const SWORD_MASTER_CANCEL_DAMAGE_MULT = 1.15;

export const ELVEN_CHAIN_MAX_STEP = 6;
export const ELVEN_CHAIN_WINDOW_TICKS = 90;
export const ELVEN_CHAIN_DAMAGE_STEP_PCT = 0.15; // 1C=+15% .. 6C=+90%
export const ELVEN_CHAIN_SWEET_ZONES: readonly (readonly [number, number])[] = [
  [0.35, 0.72], // 0 -> 1C
  [0.38, 0.70], // 1C -> 2C
  [0.40, 0.68], // 2C -> 3C
  [0.42, 0.67], // 3C -> 4C
  [0.44, 0.65], // 4C -> 5C
  [0.46, 0.64], // 5C -> 6C (and maintaining 6C)
];

export const DARK_KNIGHT_MAX_STAGE = 6;
export const DARK_KNIGHT_WINDOW_TICKS = 75;
export const DARK_KNIGHT_STAGE_MULTS: readonly number[] = [1.0, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0];

export const ROGUE_MAX_STARS = 5;
export const ROGUE_HIT_END_WINDOW_TICKS = 42;
export const ROGUE_HIT_END_STAR_STEP_PCT = 0.15; // 1 star=1.15x .. 5 stars=1.75x

export const VANGUARD_IMPACT_MAX = 3;
export const VANGUARD_IMPACT_REGEN_TICKS = 210;
export const VANGUARD_IMPACT_DAMAGE_MULT = 1.15;
export const VANGUARD_IMPACT_SUPER_ARMOR_TICKS = 24;

export const KUNOICHI_FULL_SEAL_THRESHOLD = 0.66;
export const KUNOICHI_FULL_SEAL_DAMAGE_MULT = 1.2;
export const KUNOICHI_FULL_SEAL_AREA_MULT = 1.25;

export const VAGABOND_QI_MAX_STACKS = 5;
export const VAGABOND_QI_DURATION_TICKS = 1200; // 20s

export const DEMON_SLAYER_BLEED_SYNERGY_MULT = 1.18;
export const DEMON_SLAYER_BLEED_PULL_BONUS_PX = 28;

export interface V35CrossSkillCancelResult {
  readonly allowed: boolean;
  readonly reason:
    | 'none'
    | 'sword_master_cancel'
    | 'elven_chain_rush'
    | 'elven_chain_miss'
    | 'dark_knight_combo'
    | 'vanguard_impact_smash';
  readonly damageMult: number;
  readonly grantSuperArmorTicks: number;
  readonly vfxTag?: string;
  readonly chainStep?: number;
}

export interface V35RogueHitEndResult {
  readonly triggered: boolean;
  readonly starsSpent: number;
  readonly damageMult: number;
  readonly vfxType?: string;
}

export interface V35VagabondQiBonuses {
  readonly stacks: number;
  readonly attackSpeedPct: number;
  readonly critDamagePct: number;
  readonly skillDamageMult: number;
}

export interface V35SkillCastParams {
  readonly jobId: PlayableJobId;
  readonly skill: Pick<SkillDefinition, 'id' | 'slotKey' | 'buffEffect'> & {
    timeline?: { hits: readonly unknown[] };
  };
  readonly tick: number;
  readonly castTick: number;
  readonly weaponRules: number;
  readonly chargeRatio?: number;
}

export interface V35SkillHitParams {
  readonly jobId: PlayableJobId;
  readonly skill: Pick<SkillDefinition, 'id' | 'slotKey'>;
  readonly tick: number;
  readonly castTick: number;
  readonly weaponRules: number;
  readonly targetHasBleeding?: boolean;
  readonly targetHasFreeze?: boolean;
  readonly isBackAttack?: boolean;
  readonly sinAuraActive?: boolean;
  /** V36 (WS-1 P0-1): Authoritative physical key that started the parent cast. */
  readonly physicalKey?: string;
}

export interface V35CrossSkillCancelParams {
  readonly jobId: PlayableJobId;
  readonly currentSkill: Pick<SkillDefinition, 'id' | 'slotKey' | 'buffEffect'> | null;
  readonly nextSkill: Pick<SkillDefinition, 'id' | 'slotKey' | 'buffEffect'>;
  readonly hasHitCurrentAction: boolean;
  readonly inRecoveryWindow?: boolean;
  readonly weaponRules: number;
}

export interface V35OutgoingDamageParams {
  readonly jobId: PlayableJobId;
  readonly skill: Pick<SkillDefinition, 'id' | 'slotKey'>;
  readonly weaponRules: number;
  readonly targetHasBleeding?: boolean;
  readonly targetHasFreeze?: boolean;
  readonly isBackAttack?: boolean;
}

export interface V36VoyageSoulMetric {
  readonly label: string;
  readonly value: number;
  readonly max: number;
}

function isActiveNonBasicSkill(
  skill: Pick<SkillDefinition, 'id' | 'slotKey'>,
): boolean {
  if (skill.slotKey === 'X') return false;
  if (skill.id.startsWith('air_basic_') || skill.id.startsWith('backstep_attack_') || skill.id.startsWith('dash_attack_')) {
    return false;
  }
  return true;
}

function hashStr32(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h | 0;
}

export function getSwordMasterElementIndex(elem: SwordMasterElement): 0 | 1 | 2 | 3 {
  if (elem === 'fire') return 1;
  if (elem === 'light') return 2;
  if (elem === 'dark') return 3;
  return 0;
}

export function getElvenSweetZoneForStep(step: number): readonly [number, number] {
  const idx = Math.max(0, Math.min(ELVEN_CHAIN_SWEET_ZONES.length - 1, Math.floor(step)));
  return ELVEN_CHAIN_SWEET_ZONES[idx]!;
}

/**
 * Unified 60Hz deterministic cross-skill class mechanics runtime for the 8 T1–T2 classes under V35.
 * Shared identically by CombatSimulation (Dojo) and DungeonRunEngine (Dungeon).
 */
export class V35ClassSystemsRuntime {
  public legacyV36Playback = false;
  // 1. Sword Master: 4-element active switch + Imperial Swordsmanship 5-charge cancel
  private smElement: SwordMasterElement = 'ice';
  private smCancelCharges = SWORD_MASTER_CANCEL_MAX;
  private smCancelRegenTimer = 0;
  private smCancelBuffActive = false;

  // 2. Elven Knight: cross-skill 1C-6C Chain Rush rhythm meter
  private ekChainStep = 0;
  private ekWindowTicks = 0;
  private ekLastStarterSkillId = '';

  // 3. Dark Knight: cross-slot 6-stage combo ladder (100% -> 200%)
  private dkStage = 0;
  private dkWindowTicks = 0;
  private dkLastSkillId = '';

  // 4. Rogue: cross-skill Combo Stars (0..5) + Hit End trigger window
  private rogueStars = 0;
  private rogueLastStarCastTick = -1;
  private rogueHitEndWindowTicks = 0;
  private rogueHitEndSkillId = '';
  private rogueHitEndSlotKey = '';
  private rogueHitEndPhysicalKey = '';

  // 5. Vanguard: Impact Smash 3-charge cancel + super armor + 15% buff
  private vanImpactCharges = VANGUARD_IMPACT_MAX;
  private vanImpactRegenTimer = 0;
  private vanImpactBuffActive = false;

  // 6. Kunoichi: Fire Seal charge ratio + Six Paths recorded count mirror
  private kunSealChargeRatio = 0;
  private kunRecordedCount = 0;
  private kunFullSealBuffActive = false;

  // 7. Vagabond: Quintuple Strength (五气朝元) 1..5 stacks
  private vagQiStacks = 0;
  private vagQiRemainingTicks = 0;

  // 8. Demon Slayer: bleed synergy counter (for telemetry / deterministic hash)
  private dsBleedSynergyHits = 0;

  // --- V36 (WS-5A) Voyage T1/T2 Soul-Mechanic State (strictly gated on weaponRules >= 36!) ---
  private gwSouls = 0; // glass_warden 0..30
  private rfvStones = 0; // rift_surveyor 0..5
  private vtDolls = 0; // violet_thread 0..4
  private msWings = 0; // moon_shield 0..6
  private tlNotes = 0; // tide_lyre 0..3 (A/S/D score)
  private nkEncroach = 0; // night_pike 0..5
  private rfSheathePending = 0; // 1.0.17 tapes only
  private sheathe?: { target: string; castTick: number; percent: number };
  private sinStacks = 0;
  private voyLastSoulCastTick = -1;
  private tlScoreCompletedThisHit = false;

  public reset(): void {
    this.smElement = 'ice';
    this.smCancelCharges = SWORD_MASTER_CANCEL_MAX;
    this.smCancelRegenTimer = 0;
    this.smCancelBuffActive = false;

    this.ekChainStep = 0;
    this.ekWindowTicks = 0;
    this.ekLastStarterSkillId = '';

    this.dkStage = 0;
    this.dkWindowTicks = 0;
    this.dkLastSkillId = '';

    this.rogueStars = 0;
    this.rogueLastStarCastTick = -1;
    this.rogueHitEndWindowTicks = 0;
    this.rogueHitEndSkillId = '';
    this.rogueHitEndSlotKey = '';
    this.rogueHitEndPhysicalKey = '';

    this.vanImpactCharges = VANGUARD_IMPACT_MAX;
    this.vanImpactRegenTimer = 0;
    this.vanImpactBuffActive = false;

    this.kunSealChargeRatio = 0;
    this.kunRecordedCount = 0;
    this.kunFullSealBuffActive = false;

    this.vagQiStacks = 0;
    this.vagQiRemainingTicks = 0;

    this.dsBleedSynergyHits = 0;

    this.gwSouls = 0;
    this.rfvStones = 0;
    this.vtDolls = 0;
    this.msWings = 0;
    this.tlNotes = 0;
    this.nkEncroach = 0;
    this.rfSheathePending = 0;
    this.sheathe = undefined;
    this.sinStacks = 0;
    this.voyLastSoulCastTick = -1;
    this.tlScoreCompletedThisHit = false;
  }

  /** Step timers once per 60Hz tick. Strictly no-op when `weaponRules < 35`. */
  public stepTick(jobId: PlayableJobId, weaponRules: number, buffs?: readonly ActiveBuffInstance[], tick?: number): void {
    if (weaponRules < 35) return;
    if (weaponRules >= 36 && !this.legacyV36Playback) {
      if (jobId === 'sable_mask' && buffs && !buffs.some(b => b.id === SIN_AURA_ID && b.remainingTicks > 0)) {
        this.sinStacks = 0;
      }
      if (this.sheathe && tick !== undefined && tick - this.sheathe.castTick >= 240) this.sheathe = undefined;
    }

    // Sword Master cancel charge regeneration
    if (jobId === 'sword_master' && this.smCancelCharges < SWORD_MASTER_CANCEL_MAX) {
      this.smCancelRegenTimer += 1;
      if (this.smCancelRegenTimer >= SWORD_MASTER_CANCEL_REGEN_TICKS) {
        this.smCancelRegenTimer = 0;
        this.smCancelCharges += 1;
      }
    }

    // Elven Knight rhythm cursor decay (breaks chain to 0 on timeout)
    if (jobId === 'elven_knight' && this.ekWindowTicks > 0) {
      this.ekWindowTicks -= 1;
      if (this.ekWindowTicks <= 0) {
        this.ekChainStep = 0;
        this.ekLastStarterSkillId = '';
      }
    }

    // Dark Knight 75-tick cross-slot combo decay
    if (jobId === 'dark_knight' && this.dkWindowTicks > 0) {
      this.dkWindowTicks -= 1;
      if (this.dkWindowTicks <= 0) {
        this.dkStage = 0;
        this.dkLastSkillId = '';
      }
    }

    // Rogue Hit End window countdown
    if (jobId === 'rogue' && this.rogueHitEndWindowTicks > 0) {
      this.rogueHitEndWindowTicks -= 1;
      if (this.rogueHitEndWindowTicks <= 0) {
        this.rogueHitEndSkillId = '';
        this.rogueHitEndSlotKey = '';
        this.rogueHitEndPhysicalKey = '';
      }
    }

    // Vanguard Impact Smash charge regeneration
    if (jobId === 'vanguard' && this.vanImpactCharges < VANGUARD_IMPACT_MAX) {
      this.vanImpactRegenTimer += 1;
      if (this.vanImpactRegenTimer >= VANGUARD_IMPACT_REGEN_TICKS) {
        this.vanImpactRegenTimer = 0;
        this.vanImpactCharges += 1;
      }
    }

    // Vagabond Quintuple Strength decay
    if (jobId === 'vagabond' && this.vagQiRemainingTicks > 0) {
      this.vagQiRemainingTicks -= 1;
      if (this.vagQiRemainingTicks <= 0) {
        this.vagQiStacks = 0;
      }
    }
  }

  /** Cycle Sword Master active elemental blade (`ice -> fire -> light -> dark -> ice`). */
  public cycleSwordMasterElement(weaponRules: number): SwordMasterElement {
    if (weaponRules < 35) return this.smElement;
    const idx = SWORD_MASTER_ELEMENTS.indexOf(this.smElement);
    this.smElement = SWORD_MASTER_ELEMENTS[(idx + 1) % SWORD_MASTER_ELEMENTS.length]!;
    return this.smElement;
  }

  public setSwordMasterElement(elem: SwordMasterElement, weaponRules: number): void {
    if (weaponRules < 35) return;
    this.smElement = elem;
  }

  public getSwordMasterElement(): SwordMasterElement {
    return this.smElement;
  }

  /** Sync live Kunoichi charge ratio & Six Paths recorded count from SkillPrimitiveRuntime. */
  public syncKunoichiRuntime(chargeRatio: number, recordedCount: number, weaponRules: number): void {
    if (weaponRules < 35) return;
    const clamped = Math.max(0, Math.min(1, chargeRatio));
    this.kunSealChargeRatio = clamped;
    this.kunRecordedCount = Math.max(0, Math.min(6, Math.floor(recordedCount)));
    if (clamped >= KUNOICHI_FULL_SEAL_THRESHOLD) {
      this.kunFullSealBuffActive = true;
    }
  }

  /** Clear transient per-room windows while preserving cross-room class buffs/charges/element. */
  public resetRoomTransient(): void {
    if (!this.legacyV36Playback) this.rfSheathePending = 0;
    this.sheathe = undefined;
    this.voyLastSoulCastTick = -1;
    this.tlScoreCompletedThisHit = false;
    this.smCancelBuffActive = false;
    this.vanImpactBuffActive = false;
    this.kunFullSealBuffActive = false;
    this.kunSealChargeRatio = 0;
    this.kunRecordedCount = 0;
    this.ekChainStep = 0;
    this.ekWindowTicks = 0;
    this.ekLastStarterSkillId = '';
    this.dkStage = 0;
    this.dkWindowTicks = 0;
    this.dkLastSkillId = '';
    this.rogueHitEndWindowTicks = 0;
    this.rogueHitEndSkillId = '';
    this.rogueHitEndSlotKey = '';
    this.rogueHitEndPhysicalKey = '';
  }

  public isRogueHitEndWindowOpen(): boolean {
    return this.rogueStars > 0 && this.rogueHitEndWindowTicks > 0;
  }

  public getRogueHitEndSlotKey(): string {
    return this.rogueHitEndSlotKey;
  }

  /** Clear single-cast cancel buffs when player returns to idle or starts an unlinked cast. */
  public clearCastScopedBuffs(): void {
    this.smCancelBuffActive = false;
    this.vanImpactBuffActive = false;
    this.kunFullSealBuffActive = false;
  }

  /**
   * Evaluate and consume a V35 cross-skill cancel right before starting `nextSkill` while `currentSkill` is active.
   * Covers:
   * - Sword Master: Imperial Swordsmanship cancel (5 charges, +15% dmg)
   * - Elven Knight: Chain Rush green-zone `ek_f` cancel (1C..6C +15%..+90% dmg; miss resets chain to 0)
   * - Dark Knight: Cross-slot active skill link on hit (Stage 1..6 1.0x..2.0x)
   * - Vanguard: Impact Smash (`van_h`) cancel (3 charges, +24t super armor, +15% dmg)
   */
  public tryConsumeCrossSkillCancel(params: V35CrossSkillCancelParams): V35CrossSkillCancelResult {
    const { jobId, currentSkill, nextSkill, hasHitCurrentAction, inRecoveryWindow, weaponRules } = params;
    const denied: V35CrossSkillCancelResult = {
      allowed: false,
      reason: 'none',
      damageMult: 1.0,
      grantSuperArmorTicks: 0,
    };
    if (weaponRules < 35 || !currentSkill) return denied;
    if (currentSkill.id === nextSkill.id) return denied;

    // 1. Sword Master: 5-charge cancel from any hitting active skill into another active skill
    if (
      jobId === 'sword_master' &&
      hasHitCurrentAction &&
      isActiveNonBasicSkill(currentSkill) &&
      isActiveNonBasicSkill(nextSkill) &&
      this.smCancelCharges > 0
    ) {
      this.smCancelCharges -= 1;
      this.smCancelBuffActive = true;
      return {
        allowed: true,
        reason: 'sword_master_cancel',
        damageMult: SWORD_MASTER_CANCEL_DAMAGE_MULT,
        grantSuperArmorTicks: 0,
        vfxTag: 'sm_elemental_blades',
      };
    }

    // 2. Elven Knight: pressing `ek_f` during active rhythm window
    if (jobId === 'elven_knight' && nextSkill.id === 'ek_f' && this.ekWindowTicks > 0) {
      const cursor = this.getElvenChainCursor();
      const [sweetMin, sweetMax] = getElvenSweetZoneForStep(this.ekChainStep);
      if (cursor >= sweetMin && cursor <= sweetMax) {
        this.ekChainStep = Math.min(ELVEN_CHAIN_MAX_STEP, this.ekChainStep + 1);
        this.ekWindowTicks = ELVEN_CHAIN_WINDOW_TICKS;
        this.ekLastStarterSkillId = 'ek_f';
        return {
          allowed: true,
          reason: 'elven_chain_rush',
          damageMult: 1 + this.ekChainStep * ELVEN_CHAIN_DAMAGE_STEP_PCT,
          grantSuperArmorTicks: 12,
          vfxTag: 'ek_chain_rush_burst',
          chainStep: this.ekChainStep,
        };
      }
      // Missed sweet zone -> break chain back to 0 cleanly!
      this.ekChainStep = 0;
      this.ekWindowTicks = 0;
      this.ekLastStarterSkillId = '';
      return {
        allowed: false,
        reason: 'elven_chain_miss',
        damageMult: 1.0,
        grantSuperArmorTicks: 0,
        chainStep: 0,
      };
    }

    // 3. Dark Knight: hit-confirm cross-slot cancel into a different active skill
    if (
      jobId === 'dark_knight' &&
      hasHitCurrentAction &&
      isActiveNonBasicSkill(currentSkill) &&
      isActiveNonBasicSkill(nextSkill) &&
      this.dkWindowTicks > 0
    ) {
      const nextStage = Math.min(DARK_KNIGHT_MAX_STAGE, Math.max(1, this.dkStage) + 1);
      return {
        allowed: true,
        reason: 'dark_knight_combo',
        damageMult: DARK_KNIGHT_STAGE_MULTS[nextStage] ?? 1.0,
        grantSuperArmorTicks: 0,
        chainStep: nextStage,
      };
    }

    // 4. Vanguard: Impact Smash (`van_h` per V35 spec or `van_s` 霸王戟) cancel on hit or recovery (3 charges)
    if (
      jobId === 'vanguard' &&
      (nextSkill.id === 'van_h' || nextSkill.id === 'van_s') &&
      (hasHitCurrentAction || Boolean(inRecoveryWindow)) &&
      isActiveNonBasicSkill(currentSkill) &&
      this.vanImpactCharges > 0
    ) {
      this.vanImpactCharges -= 1;
      this.vanImpactBuffActive = true;
      return {
        allowed: true,
        reason: 'vanguard_impact_smash',
        damageMult: VANGUARD_IMPACT_DAMAGE_MULT,
        grantSuperArmorTicks: VANGUARD_IMPACT_SUPER_ARMOR_TICKS,
      };
    }

    return denied;
  }

  /**
   * Notify the class runtime when a skill cast starts.
   * Handles Sword Master element switch (`sm_g`), Elven Knight rhythm window opening,
   * Dark Knight stage advancement, Kunoichi full-seal buff, and Vagabond Quintuple Strength stacking.
   */
  public onSkillCast(params: V35SkillCastParams): void {
    const { jobId, skill, weaponRules, chargeRatio } = params;
    if (weaponRules < 35) return;

    // Sword Master: casting `sm_g` cycles elemental blade enchantment
    if (jobId === 'sword_master' && skill.id === 'sm_g') {
      this.cycleSwordMasterElement(weaponRules);
    }

    // Elven Knight: any non-basic, non-buff active skill (other than `ek_f`) opens/refreshes the 90t rhythm window.
    // Casting `ek_f` directly from idle while window is open also resolves green-zone timing!
    if (jobId === 'elven_knight') {
      const hasHits = (skill.timeline?.hits.length ?? 1) > 0;
      if (skill.id === 'ek_f') {
        if (this.ekWindowTicks > 0 && this.ekLastStarterSkillId !== 'ek_f') {
          const cursor = this.getElvenChainCursor();
          const [sweetMin, sweetMax] = getElvenSweetZoneForStep(this.ekChainStep);
          if (cursor >= sweetMin && cursor <= sweetMax) {
            this.ekChainStep = Math.min(ELVEN_CHAIN_MAX_STEP, this.ekChainStep + 1);
            this.ekWindowTicks = ELVEN_CHAIN_WINDOW_TICKS;
            this.ekLastStarterSkillId = 'ek_f';
          } else {
            this.ekChainStep = 0;
            this.ekWindowTicks = 0;
            this.ekLastStarterSkillId = '';
          }
        }
      } else if (isActiveNonBasicSkill(skill) && !skill.buffEffect && hasHits) {
        this.ekWindowTicks = ELVEN_CHAIN_WINDOW_TICKS;
        this.ekLastStarterSkillId = skill.id;
      }
    }

    // Dark Knight: cross-slot active skill progression (same skill never advances stage)
    if (jobId === 'dark_knight' && isActiveNonBasicSkill(skill) && !skill.buffEffect) {
      if (this.dkWindowTicks > 0) {
        if (skill.id !== this.dkLastSkillId) {
          this.dkStage = Math.min(DARK_KNIGHT_MAX_STAGE, Math.max(1, this.dkStage) + 1);
          this.dkWindowTicks = DARK_KNIGHT_WINDOW_TICKS;
          this.dkLastSkillId = skill.id;
        }
      } else {
        this.dkStage = 1;
        this.dkWindowTicks = DARK_KNIGHT_WINDOW_TICKS;
        this.dkLastSkillId = skill.id;
      }
    }

    // Kunoichi: fire seal charge release check
    if (jobId === 'kunoichi') {
      const ratio = chargeRatio ?? this.kunSealChargeRatio;
      this.kunFullSealBuffActive = ratio >= KUNOICHI_FULL_SEAL_THRESHOLD;
      if (chargeRatio !== undefined) {
        this.kunSealChargeRatio = Math.max(0, Math.min(1, chargeRatio));
      }
    }

    // Vagabond: Quintuple Strength (`vag_g` or active skill refresh) stacks 1..5
    if (jobId === 'vagabond') {
      if (skill.id === 'vag_g') {
        this.vagQiStacks = Math.min(VAGABOND_QI_MAX_STACKS, this.vagQiStacks + 1);
        this.vagQiRemainingTicks = VAGABOND_QI_DURATION_TICKS;
      } else if (this.vagQiStacks > 0 && isActiveNonBasicSkill(skill)) {
        this.vagQiRemainingTicks = VAGABOND_QI_DURATION_TICKS;
      }
    }

    // V36 (WS-5A): Voyage T1/T2 cast-time soul hooks (strictly gated on weaponRules >= 36)
    if (weaponRules >= 36) {
      if (jobId === 'glass_warden' && skill.slotKey === 'G') {
        this.gwSouls = Math.min(30, this.gwSouls + 5);
      } else if (jobId === 'rift_surveyor' && skill.slotKey === 'G') {
        this.rfvStones = Math.min(5, this.rfvStones + 1);
      } else if (jobId === 'violet_thread' && skill.slotKey === 'G') {
        this.vtDolls = Math.min(4, this.vtDolls + 1);
      } else if (jobId === 'moon_shield' && skill.slotKey === 'G') {
        this.msWings = Math.min(6, this.msWings + 2);
      } else if (jobId === 'red_ferry' && !this.legacyV36Playback) {
        if (this.sheathe?.castTick !== params.castTick || this.sheathe.target !== skill.id) this.sheathe = undefined;
      } else if (jobId === 'red_ferry' && (skill.slotKey === 'W' || skill.slotKey === 'E' || skill.slotKey === 'R')) {
        this.rfSheathePending = 1;
      }
    }
  }

  public bankSheathe(target: string, castTick: number, percent: number): void {
    this.sheathe = percent > 0 && Number.isFinite(percent) ? { target, castTick, percent } : undefined;
  }

  public sheathePercent(target: string, castTick: number): number {
    return this.sheathe?.target === target && this.sheathe.castTick === castTick ? this.sheathe.percent : 0;
  }

  /** V36 (WS-5A): Consume whether Tide Lyre's 3-key score (A/S/D) just completed on the latest hit. */
  public consumeMuseScoreCompletedV36(weaponRules: number): boolean {
    if (weaponRules < 36 || !this.tlScoreCompletedThisHit) return false;
    this.tlScoreCompletedThisHit = false;
    return true;
  }

  /** V36 (WS-5A): Consume Moon Shield Seraphic Wings on D/Q slam (returns wings spent 0..6). */
  public consumeMoonSeraphWingsV36(weaponRules: number): number {
    if (weaponRules < 36 || this.msWings <= 0) return 0;
    const spent = this.msWings;
    this.msWings = 0;
    return spent;
  }

  /** V36 (WS-5A): Consume 1 Violet Thread Hex Doll on F/Q/R empowerment (returns true if spent). */
  public consumeVioletDollV36(weaponRules: number): boolean {
    if (weaponRules < 36 || this.vtDolls <= 0) return false;
    this.vtDolls -= 1;
    return true;
  }

  /** V36 (WS-5A): Read-only Voyage T1/T2 soul metric for V35ClassHud. */
  public getVoyageSoulMetricV36(jobId: PlayableJobId, weaponRules: number, buffs?: readonly ActiveBuffInstance[]): V36VoyageSoulMetric | undefined {
    if (weaponRules < 36) return undefined;
    switch (jobId) {
      case 'glass_warden':
        return { label: '灵魂', value: this.gwSouls, max: 30 };
      case 'rift_surveyor':
        return { label: '次元石', value: this.rfvStones, max: 5 };
      case 'violet_thread':
        return { label: '人偶', value: this.vtDolls, max: 4 };
      case 'moon_shield':
        return { label: caption("六翼圣使"), value: this.msWings, max: 6 };
      case 'tide_lyre':
        return { label: '音符', value: this.tlNotes, max: 3 };
      case 'night_pike':
        return { label: '暗蚀', value: this.nkEncroach, max: 5 };
      case 'red_ferry':
        return { label: '收刀', value: this.sheathe ? 1 : this.rfSheathePending, max: 1 };
      case 'sable_mask': {
        if (this.legacyV36Playback) return undefined;
        const aura = buffs?.find(b => b.id === SIN_AURA_ID && b.remainingTicks > 0);
        if (!aura) return { label: '罪业·G 开启', value: 0, max: 7 };
        return { label: '罪业·' + (aura.name.split('·')[1]?.split(' ')[0] ?? '贪婪'), value: this.sinStacks, max: 7 };
      }
      default:
        return undefined;
    }
  }

  /** V36 (WS-3): Grant Rogue Combo Stars directly (e.g. rog_double_jump sidestep +1, rog_hurricane_rush fill 5). */
  public grantRogueStarsV36(amount: number, weaponRules: number): number {
    if (weaponRules < 36 || amount <= 0) return this.rogueStars;
    this.rogueStars = Math.min(ROGUE_MAX_STARS, this.rogueStars + Math.floor(amount));
    return this.rogueStars;
  }

  /**
   * Notify the class runtime on a confirmed hit.
   * Handles Rogue combo stars (max 1 star per castTick, with rog_shining_cut +1/stage & rog_hurricane_rush full 5) + Hit End window, and Demon Slayer bleed synergy tracking.
   */
  public onSkillHit(params: V35SkillHitParams): void {
    const { jobId, skill, castTick, weaponRules, targetHasBleeding } = params;
    if (weaponRules < 35) return;

    if (jobId === 'rogue') {
      if (weaponRules >= 36 && skill.id === 'rog_hurricane_rush') {
        this.rogueLastStarCastTick = castTick;
        this.rogueStars = ROGUE_MAX_STARS;
      } else if (weaponRules >= 36 && skill.id === 'rog_shining_cut') {
        this.rogueLastStarCastTick = castTick;
        this.rogueStars = Math.min(ROGUE_MAX_STARS, this.rogueStars + 1);
      } else if (this.rogueLastStarCastTick !== castTick) {
        this.rogueLastStarCastTick = castTick;
        this.rogueStars = Math.min(ROGUE_MAX_STARS, this.rogueStars + 1);
      }
      if (isActiveNonBasicSkill(skill) && this.rogueStars > 0) {
        this.rogueHitEndWindowTicks = ROGUE_HIT_END_WINDOW_TICKS;
        this.rogueHitEndSkillId = skill.id;
        this.rogueHitEndSlotKey = skill.slotKey;
        this.rogueHitEndPhysicalKey = params.physicalKey ?? skill.slotKey;
      }
    }

    if (jobId === 'demon_slayer' && targetHasBleeding) {
      this.dsBleedSynergyHits += 1;
    }

    // V36 (WS-5A): Voyage T1/T2 soul-resource build & spend on confirmed hit (1 update per castTick)
    if (weaponRules >= 36) {
      this.tlScoreCompletedThisHit = false;
      if (jobId === 'red_ferry' && this.sheathePercent(skill.id, castTick) > 0) this.sheathe = undefined;
      if (this.voyLastSoulCastTick !== castTick) {
        this.voyLastSoulCastTick = castTick;
        if (jobId === 'glass_warden') {
          if (['Q', 'W', 'E'].includes(skill.slotKey) && this.gwSouls >= 3) {
            this.gwSouls = Math.max(0, this.gwSouls - Math.min(10, this.gwSouls));
          } else {
            this.gwSouls = Math.min(30, this.gwSouls + 3);
          }
        } else if (jobId === 'rift_surveyor') {
          if (['Q', 'W', 'E'].includes(skill.slotKey) && this.rfvStones > 0) {
            this.rfvStones -= 1;
          } else {
            this.rfvStones = Math.min(5, this.rfvStones + 1);
          }
        } else if (jobId === 'violet_thread') {
          this.vtDolls = Math.min(4, this.vtDolls + 1);
        } else if (jobId === 'moon_shield') {
          this.msWings = Math.min(6, this.msWings + 1);
        } else if (jobId === 'tide_lyre' && ['A', 'S', 'D'].includes(skill.slotKey)) {
          this.tlNotes += 1;
          if (this.tlNotes >= 3) {
            this.tlNotes = 0;
            this.tlScoreCompletedThisHit = true;
          }
        } else if (jobId === 'night_pike') {
          if (['D', 'Q', 'W'].includes(skill.slotKey) && this.nkEncroach > 0) {
            this.nkEncroach = 0;
          } else {
            this.nkEncroach = Math.min(5, this.nkEncroach + 1);
          }
        } else if (jobId === 'sable_mask' && params.sinAuraActive && !this.legacyV36Playback && isActiveNonBasicSkill(skill)) {
          this.sinStacks = detonatesSin(skill.id) ? 0 : Math.min(7, this.sinStacks + 1);
        } else if (jobId === 'red_ferry' && this.rfSheathePending > 0) {
          this.rfSheathePending = 0;
        }
      }
    }
  }

  /**
   * Rogue Hit End trigger: during active finisher window, pressing `Z` or re-pressing the parent slot
   * consumes all accumulated Combo Stars (1..5) for a scaling burst follow-up (1.15x..1.75x).
   */
  public tryTriggerRogueHitEnd(params: {
    readonly jobId: PlayableJobId;
    readonly pressedSlotKey?: string | null;
    readonly pressedSkillId?: string | null;
    readonly pressedSkillZ?: boolean;
    readonly weaponRules: number;
  }): V35RogueHitEndResult {
    const { jobId, pressedSlotKey, pressedSkillId, pressedSkillZ, weaponRules } = params;
    if (
      weaponRules < 35 ||
      jobId !== 'rogue' ||
      this.rogueStars <= 0 ||
      this.rogueHitEndWindowTicks <= 0
    ) {
      return { triggered: false, starsSpent: 0, damageMult: 1.0 };
    }
    const matchedKey =
      weaponRules >= 36
        ? Boolean(pressedSkillZ) ||
          (Boolean(pressedSkillId) && pressedSkillId === this.rogueHitEndSkillId) ||
          (Boolean(pressedSlotKey) &&
            !pressedSkillId &&
            pressedSlotKey === this.rogueHitEndPhysicalKey)
        : Boolean(pressedSkillZ) ||
          (Boolean(pressedSlotKey) && pressedSlotKey === this.rogueHitEndSlotKey);
    if (!matchedKey) {
      return { triggered: false, starsSpent: 0, damageMult: 1.0 };
    }
    const starsSpent = this.rogueStars;
    this.rogueStars = 0;
    this.rogueHitEndWindowTicks = 0;
    this.rogueHitEndSkillId = '';
    this.rogueHitEndSlotKey = '';
    this.rogueHitEndPhysicalKey = '';
    return {
      triggered: true,
      starsSpent,
      damageMult: 1 + starsSpent * ROGUE_HIT_END_STAR_STEP_PCT,
      vfxType: 'dagger_flash',
    };
  }

  /** Compute V35 cross-skill outgoing damage multiplier (1.0 under `weaponRules < 35`). */
  public getOutgoingDamageMultiplier(params: V35OutgoingDamageParams): number {
    const { jobId, skill, weaponRules, targetHasBleeding } = params;
    if (weaponRules < 35) return 1.0;

    let mult = 1.0;

    if (jobId === 'sword_master' && this.smCancelBuffActive) {
      mult *= SWORD_MASTER_CANCEL_DAMAGE_MULT;
    }
    if (jobId === 'elven_knight' && this.ekChainStep > 0 && isActiveNonBasicSkill(skill)) {
      mult *= 1 + this.ekChainStep * ELVEN_CHAIN_DAMAGE_STEP_PCT;
    }
    if (jobId === 'dark_knight' && this.dkStage > 1 && isActiveNonBasicSkill(skill)) {
      mult *= DARK_KNIGHT_STAGE_MULTS[this.dkStage] ?? 1.0;
    }
    if (jobId === 'vanguard' && this.vanImpactBuffActive) {
      mult *= VANGUARD_IMPACT_DAMAGE_MULT;
    }
    if (jobId === 'kunoichi' && this.kunFullSealBuffActive && isActiveNonBasicSkill(skill)) {
      mult *= KUNOICHI_FULL_SEAL_DAMAGE_MULT;
    }
    if (jobId === 'vagabond' && this.vagQiStacks > 0) {
      mult *= 1 + this.vagQiStacks * 0.04;
    }
    if (jobId === 'demon_slayer' && targetHasBleeding && isActiveNonBasicSkill(skill)) {
      mult *= DEMON_SLAYER_BLEED_SYNERGY_MULT;
    }

    // V36 (WS-5A): Voyage T1/T2 soul-mechanic outgoing damage multipliers (weaponRules >= 36)
    if (weaponRules >= 36 && isActiveNonBasicSkill(skill)) {
      if (jobId === 'glass_warden' && ['Q', 'W', 'E'].includes(skill.slotKey) && this.gwSouls > 0) {
        mult *= 1 + Math.min(10, this.gwSouls) * 0.025;
      } else if (jobId === 'rift_surveyor' && ['Q', 'W', 'E'].includes(skill.slotKey) && this.rfvStones > 0) {
        mult *= 1.25;
      } else if (jobId === 'night_pike' && ['D', 'Q', 'W'].includes(skill.slotKey) && this.nkEncroach > 0) {
        mult *= 1 + this.nkEncroach * 0.06;
      } else if (jobId === 'sable_mask' && detonatesSin(skill.id) && this.sinStacks > 0 && !this.legacyV36Playback) {
        mult *= 1 + this.sinStacks * .06;
      } else if (jobId === 'red_ferry' && this.rfSheathePending > 0) {
        mult *= 1.18;
      } else if (jobId === 'silent_keel' && params.isBackAttack) {
        mult *= 1.3;
      } else if ((jobId === 'letter_runner' || jobId === 'night_courier') && params.isBackAttack) {
        mult *= 1.25;
      } else if (jobId === 'rime_sail' && params.targetHasFreeze) {
        mult *= 1.25;
      } else if (jobId === 'rose_turn' && targetHasBleeding) {
        mult *= 1.18;
      }
    }

    return mult;
  }

  /** Kunoichi fire seal release area multiplier (1.25x at >=75% seal charge, else 1.0). */
  public getKunoichiSealAreaMultiplier(jobId: PlayableJobId, weaponRules: number): number {
    if (weaponRules < 35 || jobId !== 'kunoichi') return 1.0;
    return this.kunFullSealBuffActive || this.kunSealChargeRatio >= KUNOICHI_FULL_SEAL_THRESHOLD
      ? KUNOICHI_FULL_SEAL_AREA_MULT
      : 1.0;
  }

  /** Demon Slayer bleed target pull bonus distance (px). */
  public getDemonSlayerPullBonusPx(
    jobId: PlayableJobId,
    targetHasBleeding: boolean,
    weaponRules: number,
  ): number {
    if (weaponRules < 35 || jobId !== 'demon_slayer' || !targetHasBleeding) return 0;
    return DEMON_SLAYER_BLEED_PULL_BONUS_PX;
  }

  /** Vagabond Quintuple Strength passive combat stat bonuses. */
  public getVagabondQiBonuses(jobId: PlayableJobId, weaponRules: number): V35VagabondQiBonuses {
    if (weaponRules < 35 || jobId !== 'vagabond' || this.vagQiStacks <= 0) {
      return { stacks: 0, attackSpeedPct: 0, critDamagePct: 0, skillDamageMult: 1.0 };
    }
    return {
      stacks: this.vagQiStacks,
      attackSpeedPct: this.vagQiStacks * 4,
      critDamagePct: this.vagQiStacks * 6,
      skillDamageMult: 1 + this.vagQiStacks * 0.04,
    };
  }

  /** Active attack element injection (Sword Master 4-element Imperial Blade under V35). */
  public getActiveAttackElement(jobId: PlayableJobId, weaponRules: number): ElementType | null {
    if (weaponRules < 35) return null;
    if (jobId === 'sword_master') return this.smElement;
    return null;
  }

  /** Bonus elemental status infliction for Sword Master Imperial Blade under V35. */
  public getBonusStatusInflict(jobId: PlayableJobId, weaponRules: number): SkillStatusInflict | null {
    if (weaponRules < 35 || jobId !== 'sword_master') return null;
    switch (this.smElement) {
      case 'ice':
        return { type: 'freeze', chance: 0.28, basePower: 0 };
      case 'fire':
        return { type: 'burn', chance: 0.34, basePower: 185 };
      case 'light':
        return { type: 'electrocution', chance: 0.34, basePower: 205 };
      case 'dark':
        return { type: 'curse', chance: 0.32, basePower: 170 };
    }
  }

  /** Normalized Elven Knight rhythm cursor in [0, 1] (0 at window start -> 1 at timeout). */
  public getElvenChainCursor(): number {
    if (this.ekWindowTicks <= 0) return 0;
    return (ELVEN_CHAIN_WINDOW_TICKS - this.ekWindowTicks) / ELVEN_CHAIN_WINDOW_TICKS;
  }

  /** Read-only partial snapshot for HUD/renderers (merged into `V35ClassMechanicSnapshot`). */
  public getSnapshot(jobId: PlayableJobId, weaponRules: number): Partial<V35ClassMechanicSnapshot> {
    if (weaponRules < 35) return {};
    switch (jobId) {
      case 'sword_master':
        return {
          swordMasterElement: this.smElement,
          swordMasterCancelCharges: this.smCancelCharges,
          swordMasterCancelMax: SWORD_MASTER_CANCEL_MAX,
        };
      case 'elven_knight': {
        const [sweetMin, sweetMax] = getElvenSweetZoneForStep(this.ekChainStep);
        return {
          elvenChainStep: this.ekChainStep,
          elvenChainWindowTicks: this.ekWindowTicks,
          elvenChainCursor: Number(this.getElvenChainCursor().toFixed(4)),
          elvenChainSweetMin: sweetMin,
          elvenChainSweetMax: sweetMax,
        };
      }
      case 'dark_knight':
        return {
          darkKnightStage: this.dkStage,
          darkKnightStageMult: DARK_KNIGHT_STAGE_MULTS[this.dkStage] ?? 1.0,
          darkKnightWindowTicks: this.dkWindowTicks,
        };
      case 'rogue':
        return {
          rogueComboStars: this.rogueStars,
          rogueHitEndReady: this.rogueStars > 0 && this.rogueHitEndWindowTicks > 0,
        };
      case 'vanguard':
        return {
          vanguardImpactCharges: this.vanImpactCharges,
          vanguardImpactMax: VANGUARD_IMPACT_MAX,
        };
      case 'vagabond':
        return {
          vagabondQiStacks: this.vagQiStacks,
        };
      case 'kunoichi':
        return {
          kunoichiSealChargeRatio: Number(this.kunSealChargeRatio.toFixed(4)),
          kunoichiRecordedCount: this.kunRecordedCount,
        };
      default:
        return {};
    }
  }

  /** V36 (P0-3): Export cross-room class system charges/element/stacks for lossless cold resume. */
  public exportCrossRoomStateV36(): {
    smElement: SwordMasterElement;
    smCancelCharges: number;
    smCancelRegenTimer: number;
    rogueStars: number;
    rogueLastStarCastTick: number;
    vanImpactCharges: number;
    vanImpactRegenTimer: number;
    vagQiStacks: number;
    vagQiRemainingTicks: number;
    dsBleedSynergyHits: number;
    gwSouls: number;
    rfvStones: number;
    vtDolls: number;
    msWings: number;
    tlNotes: number;
    nkEncroach: number;
    sinStacks?: number;
  } {
    return {
      smElement: this.smElement,
      smCancelCharges: this.smCancelCharges,
      smCancelRegenTimer: this.smCancelRegenTimer,
      rogueStars: this.rogueStars,
      rogueLastStarCastTick: this.rogueLastStarCastTick,
      vanImpactCharges: this.vanImpactCharges,
      vanImpactRegenTimer: this.vanImpactRegenTimer,
      vagQiStacks: this.vagQiStacks,
      vagQiRemainingTicks: this.vagQiRemainingTicks,
      dsBleedSynergyHits: this.dsBleedSynergyHits,
      gwSouls: this.gwSouls,
      rfvStones: this.rfvStones,
      vtDolls: this.vtDolls,
      msWings: this.msWings,
      tlNotes: this.tlNotes,
      nkEncroach: this.nkEncroach,
      ...(this.sinStacks ? { sinStacks: this.sinStacks } : {}),
    };
  }

  /** V36 (P0-3): Import cross-room class system charges/element/stacks on room-gate cold resume. */
  public importCrossRoomStateV36(snap: {
    smElement?: SwordMasterElement;
    smCancelCharges?: number;
    smCancelRegenTimer?: number;
    rogueStars?: number;
    rogueLastStarCastTick?: number;
    vanImpactCharges?: number;
    vanImpactRegenTimer?: number;
    vagQiStacks?: number;
    vagQiRemainingTicks?: number;
    dsBleedSynergyHits?: number;
    gwSouls?: number;
    rfvStones?: number;
    vtDolls?: number;
    msWings?: number;
    tlNotes?: number;
    nkEncroach?: number;
    sinStacks?: number;
  } | null | undefined): void {
    if (!snap) return;
    if (snap.smElement) this.smElement = snap.smElement;
    if (snap.smCancelCharges !== undefined) this.smCancelCharges = snap.smCancelCharges;
    if (snap.smCancelRegenTimer !== undefined) this.smCancelRegenTimer = snap.smCancelRegenTimer;
    if (snap.rogueStars !== undefined) this.rogueStars = snap.rogueStars;
    if (snap.rogueLastStarCastTick !== undefined) this.rogueLastStarCastTick = snap.rogueLastStarCastTick;
    if (snap.vanImpactCharges !== undefined) this.vanImpactCharges = snap.vanImpactCharges;
    if (snap.vanImpactRegenTimer !== undefined) this.vanImpactRegenTimer = snap.vanImpactRegenTimer;
    if (snap.vagQiStacks !== undefined) this.vagQiStacks = snap.vagQiStacks;
    if (snap.vagQiRemainingTicks !== undefined) this.vagQiRemainingTicks = snap.vagQiRemainingTicks;
    if (snap.dsBleedSynergyHits !== undefined) this.dsBleedSynergyHits = snap.dsBleedSynergyHits;
    if (snap.gwSouls !== undefined) this.gwSouls = snap.gwSouls;
    if (snap.rfvStones !== undefined) this.rfvStones = snap.rfvStones;
    if (snap.vtDolls !== undefined) this.vtDolls = snap.vtDolls;
    if (snap.msWings !== undefined) this.msWings = snap.msWings;
    if (snap.tlNotes !== undefined) this.tlNotes = snap.tlNotes;
    if (snap.nkEncroach !== undefined) this.nkEncroach = snap.nkEncroach;
    this.sinStacks = this.legacyV36Playback ? 0 : Math.max(0, Math.min(7, (snap.sinStacks ?? 0) | 0));
  }

  /** Deterministic V35 state hash contribution. Strictly writes ZERO words when `weaponRules < 35`. */
  public appendHash(words: number[], weaponRules: number): void {
    if (weaponRules < 35) return;
    words.push(
      getSwordMasterElementIndex(this.smElement),
      this.smCancelCharges | 0,
      this.smCancelRegenTimer | 0,
      this.smCancelBuffActive ? 1 : 0,
      this.ekChainStep | 0,
      this.ekWindowTicks | 0,
      hashStr32(this.ekLastStarterSkillId),
      this.dkStage | 0,
      this.dkWindowTicks | 0,
      hashStr32(this.dkLastSkillId),
      this.rogueStars | 0,
      this.rogueLastStarCastTick | 0,
      this.rogueHitEndWindowTicks | 0,
      hashStr32(this.rogueHitEndSkillId),
      this.vanImpactCharges | 0,
      this.vanImpactRegenTimer | 0,
      this.vanImpactBuffActive ? 1 : 0,
      Math.round(this.kunSealChargeRatio * 1000) | 0,
      this.kunRecordedCount | 0,
      this.kunFullSealBuffActive ? 1 : 0,
      this.vagQiStacks | 0,
      this.vagQiRemainingTicks | 0,
      this.dsBleedSynergyHits | 0,
    );
    if (weaponRules >= 36) {
      words.push(
        this.gwSouls | 0,
        this.rfvStones | 0,
        this.vtDolls | 0,
        this.msWings | 0,
        this.tlNotes | 0,
        this.nkEncroach | 0,
        this.rfSheathePending | 0,
      );
      if (this.sheathe) words.push(hashStr32(this.sheathe.target), this.sheathe.castTick, Math.round(this.sheathe.percent * 100));
      if (this.sinStacks) words.push(hashStr32(SIN_AURA_ID), this.sinStacks);
    }
  }
}
