import type {
  ActionState,
  ActiveStatusInstance,
  DamageBreakdown,
  ElementType,
  Facing,
  RaceTag,
  StatusType,
  WeaponRules,
  WhiteDamageEntry,
} from './types';
import { SeededPRNG } from './rng';

const V35_CURSE_ELEM_RESIST_SHRED = 15;

export const RACE_ELEM_RESIST_MODIFIERS: Record<RaceTag, Record<ElementType, number>> = {
  humanoid: { fire: 0, ice: 0, light: 0, dark: 0 },
  beast: { fire: -15, ice: 10, light: 0, dark: 0 },
  undead: { fire: 0, ice: 0, light: -25, dark: 35 },
  demon: { fire: 0, ice: 0, light: -20, dark: 40 },
  spirit: { fire: 0, ice: 0, light: 0, dark: 0 },
  dragon: { fire: 30, ice: 30, light: 0, dark: 0 },
  machine: { fire: 0, ice: -20, light: -15, dark: 0 },
  insect: { fire: -30, ice: 0, light: 0, dark: 0 },
  structure: { fire: 10, ice: 10, light: 10, dark: 10 },
};

export interface DamageCalculationInput {
  damageMode: 'physical_percent' | 'magical_percent' | 'physical_fixed' | 'magical_fixed';
  attackerLevel: number;
  str: number;
  int: number;
  basePhysAtk: number;
  baseMagAtk: number;
  indepAtk: number;
  weaponMasteryPct: number;
  skillPercent: number;
  skillFixedValue: number;
  isBasicTraining?: boolean;
  basicTrainingMultiplier?: number;

  // 10 Multipliers
  skillAttackMultipliers: number[]; // e.g. [0.25, 0.35] -> 1.25 * 1.35
  attackerElemStats: Record<ElementType, number>;
  appliedElements: ElementType[]; // active weapon/contract/skill elements
  targetElemResists: Record<ElementType, number>;
  targetRace?: RaceTag;
  applyRaceElemModifier?: boolean;

  targetDefense: number;
  flatDefPen?: number;
  pctDefPen?: number;

  primaryYellowsPct: number[]; // conflict: max() wins
  extraYellowsPct: number[]; // additive
  critRatePct: number;
  forceCrit?: boolean;
  primaryCritDmgsPct: number[]; // conflict: max() wins
  extraCritDmgsPct: number[]; // additive
  /** B2-12: Great Elenoire (+25% extra crit damage strictly when selectedElement === 'light' && isCrit). */
  lightCritExtraDmgPct?: number;

  isCounter: boolean;
  counterExtraBonusPct?: number;
  halgiCounterBaseAtkBonusPct?: number; // Halgi Bone Ring +40% base atk on counter

  isBackAttack: boolean;
  backAttackBonusPct?: number;

  isGroggy: boolean;
  groggyExtraMult?: number; // defaults to 1.25 when isGroggy

  finalDamageAdditivePct: number; // AllAtk / 最终伤害

  whiteDamageEntries: WhiteDamageEntry[]; // additive, each rolls separate hit
  isTargetSleeping?: boolean;
  isTargetPetrified?: boolean;
  /** V35 (WS-D P2): When true and weaponRules >= 35, Curse reduces target all-element resistances by 15. */
  isTargetCursed?: boolean;
  /** Active combat rules version for V35+ damage gates (omit or <= 34 for zero legacy drift). */
  weaponRules?: WeaponRules;
}

/**
 * Exact 10-Multiplier Dual-Track Damage Formula (FINAL-DESIGN.md §2.1 & §2.2).
 */
export function calculateDamage(
  input: DamageCalculationInput,
  rng?: SeededPRNG
): DamageBreakdown {
  const isPhysical =
    input.damageMode === 'physical_percent' || input.damageMode === 'physical_fixed';
  const isPercent =
    input.damageMode === 'physical_percent' || input.damageMode === 'magical_percent';

  // 1. Base Stat Amplifier: (1 + STR/250) or (1 + INT/250)
  const mainStat = isPhysical ? input.str : input.int;
  const mStat = 1 + mainStat / 250;

  // Halgi's Bone Ring: +40% base attack / independent attack on Counter frame
  const halgiBonusApplied = Boolean(input.isCounter && (input.halgiCounterBaseAtkBonusPct ?? 0) > 0);
  const halgiMult = halgiBonusApplied ? 1 + (input.halgiCounterBaseAtkBonusPct ?? 0) / 100 : 1.0;

  const basicMult = input.isBasicTraining ? (input.basicTrainingMultiplier ?? 1.0) : 1.0;

  let baseDamage: number;
  if (isPercent) {
    const rawAtk = (isPhysical ? input.basePhysAtk : input.baseMagAtk) * halgiMult;
    const masteryMult = 1 + input.weaponMasteryPct / 100;
    baseDamage = rawAtk * mStat * masteryMult * (input.skillPercent / 100) * basicMult;
  } else {
    const effIndep = input.indepAtk * halgiMult;
    baseDamage = input.skillFixedValue * (effIndep / 1000) * mStat * basicMult;
  }

  // 2. Skill Attack Multiplier (M_skill): multiplicative, never dilutes
  let mSkill = 1.0;
  for (const s of input.skillAttackMultipliers) {
    mSkill *= 1 + s;
  }

  // 3. Elemental Multiplier (M_elem): 1 + max(Elem - TargetRes, -110) / 220
  let selectedElement: ElementType | null = null;
  let effectiveElemStat = 0;
  let mElem = 1.0;
  const raceMod =
    input.applyRaceElemModifier && input.targetRace
      ? RACE_ELEM_RESIST_MODIFIERS[input.targetRace]
      : null;
  const curseElemShred =
    input.isTargetCursed && (input.weaponRules ?? 0) >= 35 ? V35_CURSE_ELEM_RESIST_SHRED : 0;

  if (input.appliedElements.length > 0) {
    let bestMult = -Infinity;
    for (const el of input.appliedElements) {
      const targetRes = input.targetElemResists[el] + (raceMod ? raceMod[el] : 0) - curseElemShred;
      const net = Math.max(input.attackerElemStats[el] - targetRes, -110);
      const mult = 1 + net / 220;
      if (mult > bestMult) {
        bestMult = mult;
        selectedElement = el;
        effectiveElemStat = net;
      }
    }
    mElem = bestMult;
  }

  // 4. Defense Mitigation (M_def): 1 - Def_eff / (Def_eff + AttackerLv * 200)
  const flatPen = input.flatDefPen ?? 0;
  const pctPen = input.pctDefPen ?? 0;
  const effectiveDef = Math.max(0, (input.targetDefense - flatPen) * (1 - pctPen / 100));
  const defRatio =
    effectiveDef > 0
      ? effectiveDef / (effectiveDef + Math.max(1, input.attackerLevel) * 200)
      : 0;
  let mDef = 1 - defRatio;
  if (input.isTargetPetrified && isPhysical) {
    mDef *= 0.75; // Petrify grants +25% physical mitigation per §2.3
  }

  // 5. Yellow Damage (M_dmg_inc): max(PrimaryYellow) + sum(ExtraYellow)
  const bestPrimaryYellow =
    input.primaryYellowsPct.length > 0 ? Math.max(...input.primaryYellowsPct) : 0;
  const sumExtraYellow = input.extraYellowsPct.reduce((acc, v) => acc + v, 0);
  const mYellow = 1 + (bestPrimaryYellow + sumExtraYellow) / 100;

  // 6. Critical & Crit Damage (M_crit): Sleep forces crit + 1.30x wake bonus
  const sleepForced = Boolean(input.isTargetSleeping);
  const isCrit =
    sleepForced ||
    (input.forceCrit !== undefined
      ? input.forceCrit
      : rng
        ? rng.chance(Math.min(1, Math.max(0, input.critRatePct / 100)))
        : input.critRatePct >= 100);

  let mCrit = 1.0;
  if (isCrit) {
    const bestPrimaryCrit =
      input.primaryCritDmgsPct.length > 0 ? Math.max(...input.primaryCritDmgsPct) : 0;
    let sumExtraCrit = input.extraCritDmgsPct.reduce((acc, v) => acc + v, 0);
    if (selectedElement === 'light' && input.lightCritExtraDmgPct) {
      sumExtraCrit += input.lightCritExtraDmgPct;
    }
    mCrit = 1.5 * (1 + (bestPrimaryCrit + sumExtraCrit) / 100);
  }
  if (sleepForced) {
    mCrit *= 1.3;
  }

  // 7. Counter (M_counter): 1.25x independent
  const mCounter = input.isCounter
    ? 1.25 * (1 + (input.counterExtraBonusPct ?? 0) / 100)
    : 1.0;

  // 8. Back Attack (M_back)
  const mBack = input.isBackAttack ? 1 + (input.backAttackBonusPct ?? 0) / 100 : 1.0;

  // 9. Groggy / Neutralized Weakness (M_groggy): 1.25x
  const mGroggy = input.isGroggy ? (input.groggyExtraMult ?? 1.25) : 1.0;

  // 10. Final Damage / All Attack (M_final_atk)
  const mFinalAtk = 1 + input.finalDamageAdditivePct / 100;

  const rawMain =
    baseDamage *
    mSkill *
    mElem *
    mDef *
    mYellow *
    mCrit *
    mCounter *
    mBack *
    mGroggy *
    mFinalAtk;
  const mainDamage = Math.max(1, Math.floor(rawMain + 1e-9));

  // White Bonus Damage lines: each rolls independently; Elemental White double-dips Elem multiplier!
  const whiteHits: Array<{ damage: number; label: string; element: ElementType | null }> = [];
  let whiteSum = 0;
  for (const entry of input.whiteDamageEntries) {
    if (entry.valuePct <= 0) continue;
    let elemDoubleDip = 1.0;
    let hitElem: ElementType | null = null;
    if (entry.element !== 'inherit') {
      hitElem = entry.element;
      const targetRes =
        input.targetElemResists[hitElem] + (raceMod ? raceMod[hitElem] : 0) - curseElemShred;
      const net = Math.max(input.attackerElemStats[hitElem] - targetRes, -110);
      elemDoubleDip = 1 + net / 220;
    }
    const wDmg = Math.max(0, Math.floor(mainDamage * (entry.valuePct / 100) * elemDoubleDip + 1e-9));
    whiteHits.push({ damage: wDmg, label: entry.label, element: hitElem });
    whiteSum += wDmg;
  }

  return {
    baseDamage,
    mStat,
    mSkill,
    mElem,
    mDef,
    mYellow,
    mCrit,
    mCounter,
    mBack,
    mGroggy,
    mFinalAtk,
    selectedElement,
    effectiveElemStat,
    isCrit,
    isCounter: input.isCounter,
    isBackAttack: input.isBackAttack,
    isGroggy: input.isGroggy,
    halgiBonusApplied,
    mainDamage,
    whiteHits,
    totalDamage: mainDamage + whiteSum,
  };
}

/**
 * Status Abnormality Level Suppression Formula (FINAL-DESIGN.md §2.3):
 * Proc = BaseChance * (1 + (StatusLv - TargetLv)/50) * (1 - TargetStatusRes/100)
 */
export function computeStatusProcChance(
  baseChance: number,
  statusLevel: number,
  targetLevel: number,
  targetStatusResist: number
): number {
  const levelFactor = Math.max(0, 1 + (statusLevel - targetLevel) / 50);
  const resFactor = Math.max(0, 1 - targetStatusResist / 100);
  return Math.max(0, Math.min(1, baseChance * levelFactor * resFactor));
}

export const STATUS_DEFAULT_DURATION_TICKS: Record<StatusType, number> = {
  bleeding: 240,      // 4.0s
  poison: 300,        // 5.0s
  burn: 240,          // 4.0s
  electrocution: 360, // 6.0s
  freeze: 180,        // 3.0s
  stun: 150,          // 2.5s
  petrify: 180,       // 3.0s
  sleep: 240,         // 4.0s
  immobilize: 210,    // 3.5s
  blind: 300,         // 5.0s
  slow: 300,          // 5.0s
  curse: 600,         // 10.0s
  confusion: 240,     // 4.0s (enemy default; player capped to 60t)
};

export const STATUS_DISPLAY_NAMES: Record<StatusType, string> = {
  bleeding: '出血',
  poison: '中毒',
  burn: '灼烧',
  electrocution: '感电',
  freeze: '冰冻',
  stun: '眩晕',
  petrify: '石化',
  sleep: '睡眠',
  immobilize: '束缚',
  blind: '失明',
  slow: '减速',
  curse: '诅咒',
  confusion: '混乱',
};

export const MAX_POISON_INSTANCES_V34 = 10;
export const FREEZE_BREAK_HIT_THRESHOLD_V34 = 5;

/**
 * V34 (D3): Insert a new Poison instance respecting the per-target cap (default 10).
 * When full, evicts the instance with the smallest `remainingTicks`; ties break by
 * earliest `inflictedTick`, then stable array order (FIFO splice + push).
 */
export function insertPoisonInstanceWithCapV34(
  statuses: ActiveStatusInstance[],
  nextInstance: ActiveStatusInstance,
  maxInstances = MAX_POISON_INSTANCES_V34
): void {
  if (maxInstances <= 0) return;
  let poisonCount = 0;
  let victimIdx = -1;
  let victimRemaining = Infinity;
  let victimInflicted = Infinity;

  for (let i = 0; i < statuses.length; i++) {
    const s = statuses[i]!;
    if (s.type !== 'poison') continue;
    poisonCount += 1;
    const inf = s.inflictedTick ?? -1;
    if (
      s.remainingTicks < victimRemaining ||
      (s.remainingTicks === victimRemaining && inf < victimInflicted)
    ) {
      victimIdx = i;
      victimRemaining = s.remainingTicks;
      victimInflicted = inf;
    }
  }

  if (poisonCount >= maxInstances && victimIdx !== -1) {
    statuses.splice(victimIdx, 1);
  }
  statuses.push(nextInstance);
}

export interface StatusTargetBonusSourceV34 {
  bleedingTargetBonusPct?: number;
  statusTargetBonusPct?: Partial<Record<StatusType, number>>;
}

const STATUS_BONUS_EVAL_ORDER: readonly StatusType[] = [
  'bleeding',
  'poison',
  'burn',
  'electrocution',
  'freeze',
  'stun',
  'petrify',
  'sleep',
  'immobilize',
  'blind',
  'slow',
  'curse',
  'confusion',
];

/**
 * V34 (D3): Collect per-active-StatusType damage bonus ratios (e.g. 25 -> 0.25) across buffs/passives.
 * - Each active status type counts AT MOST ONCE regardless of stack/instance count (e.g., 10x poison).
 * - Compatible with legacy `bleedingTargetBonusPct` without double-counting alongside `statusTargetBonusPct.bleeding`.
 */
export function collectStatusTargetBonusRatiosV34(
  statuses: readonly ActiveStatusInstance[],
  sources: readonly StatusTargetBonusSourceV34[]
): number[] {
  if (statuses.length === 0 || sources.length === 0) return [];
  const activeTypes = new Set<StatusType>();
  for (const s of statuses) {
    if (s.remainingTicks > 0) activeTypes.add(s.type);
  }
  if (activeTypes.size === 0) return [];

  const ratios: number[] = [];
  for (const type of STATUS_BONUS_EVAL_ORDER) {
    if (!activeTypes.has(type)) continue;
    let bestPct = 0;
    for (const src of sources) {
      const fromMap = src.statusTargetBonusPct?.[type] ?? 0;
      const fromLegacy = type === 'bleeding' ? (src.bleedingTargetBonusPct ?? 0) : 0;
      const candidate = Math.max(fromMap, fromLegacy);
      if (candidate > bestPct) bestPct = candidate;
    }
    if (bestPct > 0) ratios.push(bestPct / 100);
  }
  return ratios;
}

/** V34 (D3): Total percentage bonus across distinct active target statuses (each type counted once). */
export function computeStatusTargetBonusPctV34(
  statuses: readonly ActiveStatusInstance[],
  sources: readonly StatusTargetBonusSourceV34[]
): number {
  const ratios = collectStatusTargetBonusRatiosV34(statuses, sources);
  let sumPct = 0;
  for (const r of ratios) sumPct += r * 100;
  return sumPct;
}

export function isHardControlStatus(type: StatusType): boolean {
  return type === 'freeze' || type === 'stun' || type === 'petrify' || type === 'sleep';
}

export interface StatusApplyResult {
  applied: boolean;
  displayName: string;
  translatedForMachine: boolean;
  shatterDamage: number;
  toughnessChipFromControl: number;
  /** Optional V34 metadata for external shatter resolution (resolveFreezeShatterV34). */
  appliedTickDamage?: number;
  appliedDurationTicks?: number;
  convertedToToughnessChip?: boolean;
}

/**
 * Apply or stack one of the 12 Status Abnormalities onto an active status list,
 * enforcing:
 * - Bleeding max 10 stacks with ×(1 + 0.15 * stacks)
 * - Burn + Freeze Shatter Reaction (instant 1.25× remaining Burn total + clears Freeze)
 * - Electrocution 20-hit proc quota
 * - Machine/Structure race translation of Bleed/Poison -> 液压漏油/结构裂纹 (zero build bricking!)
 * - Hard-control on un-groggied anchored boss -> +20 Toughness chip
 */
export function applyStatusEffect(
  statuses: ActiveStatusInstance[],
  params: {
    type: StatusType;
    baseChance: number;
    statusLevel: number;
    targetLevel: number;
    targetStatusResist: number;
    targetRace: RaceTag;
    targetAnchored: boolean;
    targetIsGroggy: boolean;
    basePower: number;
    durationTicks?: number;
    indepAtk: number;
    mainStat: number;
    /** V34 (A-5): Bypass legacy embedded burn+freeze shatter so resolveFreezeShatterV34 settles once. */
    skipEmbeddedShatter?: boolean;
    /** Optional V34 metadata: pose capture on first freeze/petrify (never overwritten on refresh). */
    currentTick?: number;
    sourceLabel?: string;
    targetFacing?: Facing;
    targetActionState?: ActionState;
    freezeBreakThreshold?: number;
    /** Optional V34 poison instance cap (10); omitted for rules <= 33. */
    maxPoisonInstances?: number;
  },
  rng?: SeededPRNG
): StatusApplyResult {
  const proc = computeStatusProcChance(
    params.baseChance,
    params.statusLevel,
    params.targetLevel,
    params.targetStatusResist
  );
  const rolled = rng ? rng.chance(proc) : proc >= 1;
  if (!rolled) {
    return {
      applied: false,
      displayName: STATUS_DISPLAY_NAMES[params.type],
      translatedForMachine: false,
      shatterDamage: 0,
      toughnessChipFromControl: 0,
    };
  }

  // Machine / Structure bleed & poison compatibility translation (§2.3)
  let translatedForMachine = false;
  let displayName = STATUS_DISPLAY_NAMES[params.type];
  if (
    (params.targetRace === 'machine' || params.targetRace === 'structure') &&
    (params.type === 'bleeding' || params.type === 'poison')
  ) {
    translatedForMachine = true;
    displayName = params.type === 'bleeding' ? '液压漏油' : '结构裂纹';
  }

  // Anchored non-groggy bosses convert hard control into +20 Toughness chip
  if (isHardControlStatus(params.type) && params.targetAnchored && !params.targetIsGroggy) {
    return {
      applied: true,
      displayName,
      translatedForMachine,
      shatterDamage: 0,
      toughnessChipFromControl: 20,
      convertedToToughnessChip: true,
    };
  }

  const statScale = (params.indepAtk / 1000) * (1 + params.mainStat / 250);
  const tickDamage = Math.max(1, Math.floor((params.basePower * statScale) / 6));
  const duration = params.durationTicks ?? STATUS_DEFAULT_DURATION_TICKS[params.type];

  // Check Burn + Freeze Shatter Reaction (§2.3) — bypassed under V34 (skipEmbeddedShatter) to avoid double-settling!
  let shatterDamage = 0;
  if (!params.skipEmbeddedShatter && params.type === 'burn') {
    const freezeIdx = statuses.findIndex((s) => s.type === 'freeze');
    if (freezeIdx !== -1) {
      statuses.splice(freezeIdx, 1);
      const totalBurnPotential = tickDamage * Math.ceil(duration / 30);
      shatterDamage = Math.floor(totalBurnPotential * 1.25);
      return {
        applied: true,
        displayName: '破冰融化',
        translatedForMachine: false,
        shatterDamage,
        toughnessChipFromControl: 15,
      };
    }
  } else if (!params.skipEmbeddedShatter && params.type === 'freeze') {
    const burnIdx = statuses.findIndex((s) => s.type === 'burn');
    if (burnIdx !== -1) {
      const existingBurn = statuses[burnIdx];
      const remainingPulses = Math.max(1, Math.ceil(existingBurn.remainingTicks / 30));
      shatterDamage = Math.floor(existingBurn.damagePerTick * remainingPulses * 1.25);
      statuses.splice(burnIdx, 1);
      return {
        applied: true,
        displayName: '破冰融化',
        translatedForMachine: false,
        shatterDamage,
        toughnessChipFromControl: 15,
      };
    }
  }

  // Bleeding stacks up to 10×
  if (params.type === 'bleeding') {
    const existing = statuses.find((s) => s.type === 'bleeding');
    if (existing) {
      existing.stacks = Math.min(10, existing.stacks + 1);
      existing.remainingTicks = duration;
      existing.damagePerTick = Math.max(existing.damagePerTick, tickDamage);
      existing.displayName = displayName;
      return {
        applied: true,
        displayName,
        translatedForMachine,
        shatterDamage: 0,
        toughnessChipFromControl: 0,
        appliedTickDamage: tickDamage,
        appliedDurationTicks: duration,
      };
    }
  }

  // Poison allows multiple independent stacks; others refresh existing instance
  if (params.type !== 'poison') {
    const existing = statuses.find((s) => s.type === params.type);
    if (existing) {
      existing.remainingTicks = params.durationTicks === undefined ? duration : Math.max(existing.remainingTicks, duration);
      if (params.type === 'electrocution') {
        existing.remainingTriggers = 20;
        existing.damagePerTick = Math.max(existing.damagePerTick, tickDamage);
      }
      // D0 #5: Refreshing an already-active freeze/petrify MUST preserve frozenAtTick/frozenFacing/frozenSourceState/freezeHitCount!
      return {
        applied: true,
        displayName,
        translatedForMachine,
        shatterDamage: 0,
        toughnessChipFromControl: 0,
        appliedTickDamage: tickDamage,
        appliedDurationTicks: duration,
      };
    }
  }

  const captureFrozenPose =
    (params.type === 'freeze' || params.type === 'petrify') &&
    (params.targetFacing !== undefined || params.targetActionState !== undefined);

  const nextInst: ActiveStatusInstance = {
    type: params.type,
    displayName,
    translatedFrom: translatedForMachine ? params.type : undefined,
    remainingTicks: duration,
    tickTimer: 30, // 0.5s DoT pulse
    stacks: 1,
    damagePerTick: tickDamage,
    remainingTriggers: params.type === 'electrocution' ? 20 : 0,
    sourceElem:
      params.type === 'burn'
        ? 'fire'
        : params.type === 'freeze'
          ? 'ice'
          : params.type === 'electrocution'
            ? 'light'
            : null,
    ...(params.sourceLabel !== undefined ? { sourceLabel: params.sourceLabel } : {}),
    ...(params.currentTick !== undefined ? { inflictedTick: params.currentTick } : {}),
    ...(captureFrozenPose
      ? {
          frozenAtTick: params.currentTick,
          frozenFacing: params.targetFacing,
          frozenSourceState: params.targetActionState,
          ...(params.type === 'freeze'
            ? {
                freezeHitCount: 0,
                freezeBreakThreshold: params.freezeBreakThreshold ?? FREEZE_BREAK_HIT_THRESHOLD_V34,
              }
            : {}),
        }
      : {}),
  };

  if (params.type === 'poison' && params.maxPoisonInstances !== undefined) {
    insertPoisonInstanceWithCapV34(statuses, nextInst, params.maxPoisonInstances);
  } else {
    statuses.push(nextInst);
  }

  return {
    applied: true,
    displayName,
    translatedForMachine,
    shatterDamage: 0,
    toughnessChipFromControl: isHardControlStatus(params.type) ? 15 : 0,
    appliedTickDamage: tickDamage,
    appliedDurationTicks: duration,
  };
}

/** Trigger Electrocution bonus hit if target is currently electrocuted (up to 20 procs). */
export function triggerElectrocutionOnHit(statuses: ActiveStatusInstance[]): number {
  const elec = statuses.find((s) => s.type === 'electrocution');
  if (!elec || elec.remainingTriggers <= 0) return 0;
  elec.remainingTriggers -= 1;
  const dmg = elec.damagePerTick;
  if (elec.remainingTriggers <= 0) {
    const idx = statuses.indexOf(elec);
    if (idx !== -1) statuses.splice(idx, 1);
  }
  return dmg;
}

export interface StatusTickPulse {
  type: StatusType;
  displayName: string;
  damage: number;
  sourceLabel?: string;
  inflictedTick?: number;
}

/** Tick all DoT statuses (every 30 ticks = 0.5s) & expire ended statuses (Petrify 5% shatter). */
export function tickStatuses(
  statuses: ActiveStatusInstance[],
  targetMaxHp: number,
  isBoss: boolean,
  currentTick?: number
): StatusTickPulse[] {
  const pulses: StatusTickPulse[] = [];
  for (let i = statuses.length - 1; i >= 0; i--) {
    const s = statuses[i];
    s.remainingTicks -= 1;

    if (s.type === 'bleeding' || s.type === 'poison' || s.type === 'burn') {
      s.tickTimer -= 1;
      if (s.tickTimer <= 0) {
        s.tickTimer = 30;
        if (currentTick !== undefined) s.lastPulseTick = currentTick;
        const stackMult = s.type === 'bleeding' ? 1 + 0.15 * s.stacks : 1.0;
        pulses.push({
          type: s.type,
          displayName: s.displayName,
          damage: Math.max(1, Math.floor(s.damagePerTick * stackMult)),
          sourceLabel: s.sourceLabel,
          inflictedTick: s.inflictedTick,
        });
      }
    }

    if (s.remainingTicks <= 0) {
      if (s.type === 'petrify') {
        if (currentTick !== undefined) s.lastPulseTick = currentTick;
        const shatter = isBoss
          ? Math.min(Math.floor(targetMaxHp * 0.05), 150000)
          : Math.floor(targetMaxHp * 0.05);
        pulses.push({
          type: 'petrify',
          displayName: '石化崩裂',
          damage: shatter,
          sourceLabel: s.sourceLabel,
          inflictedTick: s.inflictedTick,
        });
      }
      statuses.splice(i, 1);
    }
  }
  return pulses;
}
