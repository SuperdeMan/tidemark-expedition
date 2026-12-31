import type { ActiveBuffInstance, RaceTag, RawInputState, SkillBuffEffect, SkillHitEvent, WhiteDamageEntry } from './types';

// 1.0.17 already recorded rule 36 tapes. Record the revision independently
// of the weapon-rule gate, leaving the V25–V35 projections untouched.
// 0 = unmarked 1.0.17, 1 = 1.0.18, 2 = periodic channels and rear fire.
// Revision 3 separates command taps from travel and uses weapon-specific casts.
// Revision 4 uses local stage clocks for returning sword attacks and their marks.
// Revision 5 adds the carried sword, rolling wave orb and five-shot burst.
// Revision 6 uses live TP shapes, a single dragon finish, and cast-local gear effects.
export const V36_COMBAT_REVISION = 6 as const;
export type CombatRevisionV36 = 1 | 2 | 3 | 4 | 5 | typeof V36_COMBAT_REVISION;

// Both the read-only hotbar catalogue and the selected combat build must
// name these V36 skills identically. The V35 source pack stays untouched.
export const V36_EXORCIST_NAMES = {
  exorcist_a:'裂风破符',
  exorcist_w:'双斧合击',
} as const;

export const SILVER_BULLET_BUFF = 'buff_rg_silver_bullet';
const silverShots = new Set([
  'rg_basic_shot', 'rg_barbecue_launch', 'rg_headshot', 'rg_punisher', 'rg_triple_tap',
  'rg_wild_shot', 'rg_moving_shot', 'rg_multi_headshot', 'rg_fast_draw_storm', 'rg_western_fire',
  'rg_awakening_scud_genocide', 'rg_awakening2_seventh_flow', 'rng_true_awakening',
]);

export function loadSilverRounds(buff: ActiveBuffInstance, remaining = 24) {
  // Replaces the old global boost. It must not buff kicks, grabs or other skills.
  buff.skillAttackPct = 0;
  buff.physCritPct = 0;
  buff.silverRounds = Math.max(0, Math.min(24, Math.floor(remaining)));
  buff.name = '银芯弹 ×' + buff.silverRounds;
  if (!buff.silverRounds) buff.remainingTicks = 0;
}

/** One round per emitted shot. A shot with multiple active ticks or targets
 * spends once and a detached bullet retains its charge through expiry. */
export class SilverMagazine {
  private cast = -1;
  private readonly charged = new Set<number>();

  fire(buffs: readonly ActiveBuffInstance[], id: string, castTick: number, beat: number) {
    if (!silverShots.has(id)) return false;
    if (castTick !== this.cast) {
      this.charged.clear();
      this.cast = castTick;
    }
    if (this.charged.has(beat)) return true;
    const ammo = buffs.find(b => b.id === SILVER_BULLET_BUFF && b.remainingTicks > 0);
    if (!ammo?.silverRounds) return false;
    this.charged.add(beat);
    loadSilverRounds(ammo, ammo.silverRounds - 1);
    return true;
  }

  reset() {
    this.cast = -1;
    this.charged.clear();
  }
}

export function withSilverRound(entries: WhiteDamageEntry[], race: RaceTag): WhiteDamageEntry[] {
  // Undead and demons are the two dark-aligned race rows in the elemental table.
  const valuePct = race === 'undead' || race === 'demon' ? 25 : 15;
  return [...entries, {valuePct, element:'light', label:'银芯弹 '+valuePct+'% 光白字'}];
}

type Life = { hp: number; maxHp: number };
type Price = { id: string; hpCostPct?: number };

/** Charge once, after every resource check succeeds and before speed is sampled.
 * A sacrifice cannot heal an actor whose life was already below the floor. */
export function spendSkillLifeV36(actor: Life, skill: Price): void {
  if (!skill.hpCostPct || skill.id === 'bz_thirst') return; // Thirst owns its own settlement.
  const floor = Math.max(1, Math.floor(actor.maxHp * (skill.id === 'avenger_metamorphosis_drain' ? .10 : .15)));
  const cost = Math.floor(actor.maxHp * skill.hpCostPct / 100);
  actor.hp -= Math.min(Math.max(0, actor.hp - floor), Math.max(0, cost));
}

export const SIN_AURA_ID = 'voy_sable_mask_G';
export function sinAspect(input: Pick<RawInputState, 'up' | 'down' | 'left' | 'right'>) {
  if (input.up !== input.down) return input.up ? '傲慢' : '怠惰';
  return input.left !== input.right ? '暴怒' : '贪婪';
}

/** Refresh the same buff, including explicit zeros for bonuses that must disappear on a switch. */
export function sinAura(base: SkillBuffEffect, aspect: ReturnType<typeof sinAspect>): SkillBuffEffect {
  const speed = aspect === '暴怒' ? 20 : 8;
  return {
    ...base,
    name: '七重罪印·' + aspect,
    skillAttackPct: aspect === '贪婪' ? 16 : 10,
    attackSpeedPct: speed,
    moveSpeedPct: speed,
    magCritPct: aspect === '傲慢' ? 15 : 6,
    damageReductionPct: aspect === '怠惰' ? 12 : 0,
  };
}

export function detonatesSin(skillId: string): boolean {
  return skillId === 'voy_sable_mask_F' || skillId === 'smk_sin_burst';
}

export const THROW_RELOAD_ID = 'lf_strengthen_throw_toggle';
const FOLLOWUP_AMMO = [
  { label: '毒针', type: 'bleeding', chance: .9, basePower: 220 },
  { label: '砖块', type: 'stun', chance: .75, basePower: 180 },
  { label: '罗网', type: 'immobilize', chance: .9, basePower: 200 },
] as const;

export function nextAmmo(remaining: number) {
  return FOLLOWUP_AMMO[Math.max(0, FOLLOWUP_AMMO.length - remaining)] ?? FOLLOWUP_AMMO[2];
}

/** One paid poison bottle and three follow-ups share a single window and the old 840% follow-up budget. */
export function throwAmmoHit(base: SkillHitEvent, remaining: number): SkillHitEvent {
  const { type, chance, basePower } = nextAmmo(remaining);
  return {
    ...base,
    percentValue: 280,
    statusInflict: { type, chance, basePower },
    basePoiseDamage: type === 'stun' ? 18 : 10,
  };
}
