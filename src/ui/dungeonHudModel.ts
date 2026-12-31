import { skillName, caption } from '@core/displayNames';
import {
  FIXED_SHORTCUT_SCAN_ORDER,
  SHORTCUT_SLOTS,
  expRequiredForLevel,
  grantCharacterExp,
  type AccountKeybindings,
  type DungeonRunEngine,
  type EffectiveEmptyShortcutResult,
  ELEMENT_NAMES_CN,
  type HotbarSlotKey,
  type PlayerStatusSlotEntry,
  type SkillDefinition,
} from '@core/index';
import { cooldownLabel, formatTicksSeconds, reboundWindow } from './statusTime';
import { playLevel } from '@core/skillTraining';
import { formatVoyageSkillTitle, type DisplayTitleMode } from '@core/voyages';
import { battleCommand, battleKey, type Controller } from './gamepad';

export type DungeonStyleRank = 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

export function hudSkillName(name:string) {
  return name.split(/[（(]/,1)[0].trim().replace(/\s*[·:：]\s*/g,'');
}

export interface HudVitalMeter {
  current: number;
  max: number;
  pct: number;
}

export interface HudBuffEntry {
  id: string;
  label: string;
  remainingTicks: number | null;
  remainingSec: number | null;
  timed: boolean;
  tone: 'buff' | 'fairy' | 'meal' | 'crystal' | 'potion';
}

export interface HudControlBadge {
  kind: 'trapped' | 'quick_rebound' | 'rebound_recovery' | 'invuln' | 'hitstun' | 'downed';
  label: string;
  remainingTicks: number | null;
  remainingText: string | null;
}

export interface HudPendingExpPreview {
  expGain: number;
  resultingLevel: number;
  levelsGained: number;
  resultingExp: number;
  resultingRequired: number;
}

export interface HudExpModel {
  level: number;
  isMaxLevel: boolean;
  current: number;
  required: number;
  pct: number;
  /** 10 segment fill percentages (0..100 each) for the classic Tidemark 10-bar EXP strip. */
  segments: number[];
  pendingPreview: HudPendingExpPreview | null;
}

export type HudSkillSlotState = 'ready' | 'cooldown' | 'emptied' | 'locked' | 'linked_locked' | 'unused';

export interface HudSkillSlotModel {
  slotKey: string;
  row: 0 | 1;
  keyLabel: string;
  state: HudSkillSlotState;
  skill: SkillDefinition | null;
  iconKey?: string | null;
  isLockedByTransform?: boolean;
  bloodTier?: number;
  displayName: string;
  /** Full ADR-4 display title (reflects displayTitleMode without entering combat logic or hashes). */
  tooltipName?: string;
  commandLabel: string;
  cubeCost: number;
  isAwakening: boolean;
  remainingTicks: number;
  remainingLabel: string | null;
  /** 0..1 remaining ratio when total CD was recorded in this run; null when unknown (e.g. checkpoint resume). */
  cooldownProgress: number | null;
  lockHint: string | null;
  linkedSlot: 'R' | 'T' | null;
}

export interface OffbarCooldownItem {
  skillId: string;
  name: string;
  source: 'manual_only' | 'inactive_page' | 'universal';
  commandLabel: string;
  remainingTicks: number;
  remainingLabel: string;
  cooldownProgress: number;
  justReadyPulse?: boolean;
}

export interface DungeonHudModel {
  comboCount: number;
  maxCombo: number;
  styleRank: DungeonStyleRank;
  counterCount: number;
  backAttackCount: number;
  groggyBreaks: number;
  hitsTaken: number;
  hp: HudVitalMeter;
  mp: HudVitalMeter;
  exp: HudExpModel;
  buffs: HudBuffEntry[];
  controlStates: HudControlBadge[];
  playerStatuses: readonly PlayerStatusSlotEntry[];
  skillRows: [HudSkillSlotModel[], HudSkillSlotModel[]];
  /** V36 (WS-1): Dual-page hotbar HUD projections (strictly read-only, never hashed). */
  activeHotbarPage: 0 | 1;
  isTransformBarActive: boolean;
  hotbarPageToggleLabel: string;
  inactivePageReadyCount: number;
  inactivePageCooldownCount: number;
  offbarCooldowns: OffbarCooldownItem[];
  balmungEmptySummary: EffectiveEmptyShortcutResult;
  practice?:boolean;
  goldCollected: number;
  cubeDisplay: string;
}


function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function buildTenSegments(pct: number): number[] {
  const clamped = clampPct(pct);
  const segs: number[] = [];
  for (let i = 0; i < 10; i++) {
    const start = i * 10;
    const fill = Math.max(0, Math.min(10, clamped - start)) * 10;
    segs.push(Math.round(fill));
  }
  return segs;
}

function formatUnlockHint(skill: SkillDefinition, rules:number): string {
  if (skill.slotKey === 'Y' || skill.unlockLevel >= 85) return '需真觉';
  if (skill.slotKey === 'T' || skill.unlockLevel >= 75) return '需二觉';
  if (skill.slotKey === 'R' || skill.unlockLevel >= 50) return '需一觉';
  return `Lv.${playLevel(skill,rules)}`;
}

/**
 * Pure read-only HUD projection for DungeonRunEngine.
 * Never mutates engine/profile/save state and never reads wall-clock timers.
 */
export function buildDungeonHudModel(
  engine: DungeonRunEngine,
  keybindings: AccountKeybindings,
  controller: Controller = null,
  options?: { isPractice?: boolean; displayTitleMode?: DisplayTitleMode }
): DungeonHudModel {
  const titleMode: DisplayTitleMode = options?.displayTitleMode ?? 'dual';
  const fmtSkillTitle = (s: SkillDefinition) =>
    formatVoyageSkillTitle(s, engine.profile.jobId, titleMode);
  const p = engine.player;
  const maxHp = Math.max(1, Math.ceil(p.maxHp));
  const curHp = Math.max(0, Math.min(maxHp, Math.ceil(p.hp)));
  const maxMp = Math.max(1, Math.ceil(p.maxMp));
  const curMp = Math.max(0, Math.min(maxMp, Math.ceil(p.mp)));

  const hp: HudVitalMeter = {
    current: curHp,
    max: maxHp,
    pct: Math.round(clampPct((p.hp / Math.max(1, p.maxHp)) * 100)),
  };
  const mp: HudVitalMeter = {
    current: curMp,
    max: maxMp,
    pct: Math.round(clampPct((p.mp / Math.max(1, p.maxMp)) * 100)),
  };

  // EXP & 10-segment progress (Lv.85 cap safe; pending settlement preview never mutates profile)
  const level = engine.profile.level;
  const isMaxLevel = level >= 85;
  const required = isMaxLevel ? 0 : Math.max(1, expRequiredForLevel(level));
  const currentExp = isMaxLevel ? 0 : Math.max(0, Math.floor(engine.profile.exp));
  const expPct = isMaxLevel ? 100 : clampPct((currentExp / required) * 100);

  let pendingPreview: HudPendingExpPreview | null = null;
  const settlement = engine.clearSettlement;
  if (
    !options?.isPractice && !isMaxLevel &&
    settlement &&
    settlement.status === 'pending' &&
    settlement.runId === engine.runId &&
    (!settlement.characterId || settlement.characterId === engine.profile.characterId) &&
    settlement.expGain > 0
  ) {
    const previewProfile = structuredClone(engine.profile);
    const gainRes = grantCharacterExp(previewProfile, settlement.expGain);
    const previewIsMax = previewProfile.level >= 85;
    pendingPreview = {
      expGain: settlement.expGain,
      resultingLevel: previewProfile.level,
      levelsGained: gainRes.levelsGained,
      resultingExp: previewIsMax ? 0 : previewProfile.exp,
      resultingRequired: previewIsMax ? 0 : expRequiredForLevel(previewProfile.level),
    };
  }

  const exp: HudExpModel = {
    level,
    isMaxLevel,
    current: currentExp,
    required,
    pct: Math.round(expPct),
    segments: buildTenSegments(expPct),
    pendingPreview,
  };

  // Active Buffs, Timed Potions, Fairies, Meal (from engine.activeMealId only), Crystal
  const buffs: HudBuffEntry[] = [];
  const seenBuffIds = new Set<string>();
  for (const b of p.buffs) {
    if (b.remainingTicks <= 0 || seenBuffIds.has(b.id)) continue;
    seenBuffIds.add(b.id);
    buffs.push({
      id: b.id,
      label: caption(b.name),
      remainingTicks: b.remainingTicks,
      remainingSec: Math.ceil(b.remainingTicks / 60),
      timed: true,
      tone: 'buff',
    });
  }
  if (engine.mindStimulantTicks > 0) {
    buffs.push({
      id: 'potion_mind_stimulant',
      label: '精神刺激药 (-20%CD)',
      remainingTicks: engine.mindStimulantTicks,
      remainingSec: Math.ceil(engine.mindStimulantTicks / 60),
      timed: true,
      tone: 'potion',
    });
  }
  if (engine.superArmorPotionTicks > 0) {
    buffs.push({
      id: 'potion_super_armor',
      label: '霸体护甲药水',
      remainingTicks: engine.superArmorPotionTicks,
      remainingSec: Math.ceil(engine.superArmorPotionTicks / 60),
      timed: true,
      tone: 'potion',
    });
  }
  if (engine.saviorLiberationTicks > 0) {
    buffs.push({
      id: 'savior_liberation',
      label: caption("初烬魔能解放"),
      remainingTicks: engine.saviorLiberationTicks,
      remainingSec: Math.ceil(engine.saviorLiberationTicks / 60),
      timed: true,
      tone: 'buff',
    });
  }

  // Fairies: real fields, untimed (no fabricated countdown)
  if (p.fairyAttackBonusPct > 0) {
    buffs.push({
      id: 'fairy_attack',
      label: `力量精灵 +${p.fairyAttackBonusPct}%攻`,
      remainingTicks: null,
      remainingSec: null,
      timed: false,
      tone: 'fairy',
    });
  }
  if (p.fairyCdReductionPct > 0) {
    buffs.push({
      id: 'fairy_cd',
      label: `冷却精灵 -${p.fairyCdReductionPct}%CD`,
      remainingTicks: null,
      remainingSec: null,
      timed: false,
      tone: 'fairy',
    });
  }
  if (p.fairySpeedBonusPct > 0) {
    buffs.push({
      id: 'fairy_speed',
      label: `疾风精灵 +${p.fairySpeedBonusPct}%速`,
      remainingTicks: null,
      remainingSec: null,
      timed: false,
      tone: 'fairy',
    });
  }

  // Run-scoped tavern meal from engine.activeMealId (never profile.activeMealId)
  const runMealId = engine.activeMealId;
  if (runMealId) {
    const meal = engine.m1Data.mealById[runMealId];
    if (meal) {
      buffs.push({
        id: `meal_${meal.id}`,
        label: `料理·${caption(meal.name)}`,
        remainingTicks: null,
        remainingSec: null,
        timed: false,
        tone: 'meal',
      });
    }
  }

  // Crystal contract element / colorless bonus (untimed; uses frozen run snapshot under v29)
  if (engine.weaponRules >= 29) {
    if (engine.frozenContract.active) {
      buffs.push({
        id: `crystal_${engine.frozenContract.mode}`,
        label:
          engine.frozenContract.mode === 'colorless'
            ? '无色契约·+45/+45/+65'
            : `晶体契约·${ELEMENT_NAMES_CN[engine.frozenContract.mode as keyof typeof ELEMENT_NAMES_CN] ?? engine.frozenContract.mode}`,
        remainingTicks: null,
        remainingSec: null,
        timed: false,
        tone: 'crystal',
      });
    }
  } else if (engine.profile.crystalElement) {
    buffs.push({
      id: `crystal_${engine.profile.crystalElement}`,
      label: `晶体契约·${ELEMENT_NAMES_CN[engine.profile.crystalElement]}`,
      remainingTicks: null,
      remainingSec: null,
      timed: false,
      tone: 'crystal',
    });
  }

  // Control / Rebound / Recovery / Invulnerability states
  const controlStates: HudControlBadge[] = [];
  if (engine.trapped && engine.trapped.ticks > 0) {
    controlStates.push({
      kind: 'trapped',
      label: '受控束缚',
      remainingTicks: engine.trapped.ticks,
      remainingText: formatTicksSeconds(engine.trapped.ticks),
    });
  }
  if (p.state === 'quick_rebound') {
    // quickReboundTicks is elapsed hold ticks, NEVER display it as remaining duration!
    controlStates.push({
      kind: 'quick_rebound',
      label: '受身蹲伏中',
      remainingTicks: null,
      remainingText: null,
    });
  }
  if (p.quickReboundRecoveryTicks > 0) {
    controlStates.push({
      kind: 'rebound_recovery',
      label: '起身恢复',
      remainingTicks: p.quickReboundRecoveryTicks,
      remainingText: formatTicksSeconds(p.quickReboundRecoveryTicks),
    });
  }
  if (p.invulnTicks > 0) {
    controlStates.push({
      kind: 'invuln',
      label: '无敌保护',
      remainingTicks: p.invulnTicks,
      remainingText: p.invulnTicks <= 2 ? null : formatTicksSeconds(p.invulnTicks),
    });
  }
  if (p.state === 'hitstun' && p.hitstunTicks > 0) {
    controlStates.push({
      kind: 'hitstun',
      label: '受击硬直',
      remainingTicks: p.hitstunTicks,
      remainingText: formatTicksSeconds(p.hitstunTicks),
    });
  } else if (p.state === 'downed') {
    // downedTicks counts up. Show the useful remaining input window instead.
    const window = reboundWindow(engine);
    controlStates.push({
      kind: 'downed',
      label: window ? '倒地 · 按住 ' + battleKey('C',keybindings,controller,engine.weaponRules) + ' 受身' : '倒地',
      remainingTicks: window || null,
      remainingText: window ? formatTicksSeconds(window) : null,
    });
  }

  // Fixed 2x6 skill rows (Row 0: A S D F G H, Row 1: Q W E R T Y)
  const availableSkills = engine.getAvailableSkills();
  const allClassSkills = engine.getAllClassSkills();
  const unlockedBySlot = new Map<string, SkillDefinition>();
  for (const s of availableSkills) {
    if (SHORTCUT_SLOTS.includes(s.slotKey)) unlockedBySlot.set(s.slotKey, s);
  }
  const allBySlot = new Map<string, SkillDefinition>();
  for (const s of allClassSkills) {
    if (SHORTCUT_SLOTS.includes(s.slotKey) && !allBySlot.has(s.slotKey)) {
      allBySlot.set(s.slotKey, s);
    }
  }
  const emptiedSet = new Set(engine.profile.emptiedQuickSlots ?? []);
  const linkedSlot: 'R' | 'T' = engine.lockedTrueAwakeningLink === 'first' ? 'R' : 'T';
  const linkedSkill = unlockedBySlot.get(linkedSlot) ?? null;
  const balmungEmptySummary = engine.getBalmungEmptySummary();
  const hotbarPageToggleLabel = battleKey('HotbarPage', keybindings, controller, engine.weaponRules);

  const row0: HudSkillSlotModel[] = [];
  const row1: HudSkillSlotModel[] = [];

  let activeHotbarPage: 0 | 1 = 0;
  let isTransformBarActive = false;
  let inactivePageReadyCount = 0;
  let inactivePageCooldownCount = 0;
  const offbarCooldowns: OffbarCooldownItem[] = [];

  if (engine.weaponRules >= 36) {
    const activeHotbar = engine.getActiveHotbarSlotsV36(availableSkills);
    const carried = engine.skillPrimitives.getCarriedBloodSword();
    const tfProjections = new Map(
      engine.getHotbarSlotProjectionsV36().map((proj) => [proj.slotKey, proj] as const),
    );
    activeHotbarPage = activeHotbar.page;
    isTransformBarActive = activeHotbar.isTransformActive;

    FIXED_SHORTCUT_SCAN_ORDER.forEach((slotKey: HotbarSlotKey, index: number) => {
      const row: 0 | 1 = index < 6 ? 0 : 1;
      const keyLabel = battleKey(slotKey, keybindings, controller, engine.weaponRules);
      const tfProj = tfProjections.get(slotKey);
      const boundSkill = activeHotbar.slotSkills[slotKey] ?? null;
      const lockedCandidate =
        !boundSkill && activeHotbar.page === 0 && !unlockedBySlot.has(slotKey)
          ? (allBySlot.get(slotKey) ?? null)
          : null;

      let slotModel: HudSkillSlotModel;
      if (tfProj?.isLockedByTransform) {
        slotModel = {
          slotKey,
          row,
          keyLabel,
          state: 'locked',
          skill: boundSkill,
          iconKey: tfProj.iconKey,
          isLockedByTransform: true,
          displayName: caption(tfProj.displayName),
          commandLabel: '',
          cubeCost: 0,
          isAwakening: false,
          remainingTicks: 0,
          remainingLabel: null,
          cooldownProgress: null,
          lockHint: '变身锁定',
          linkedSlot: null,
        };
      } else if (boundSkill) {
        const isAwakening =
          boundSkill.slotKey === 'R' || boundSkill.slotKey === 'T' || boundSkill.slotKey === 'Y';
        const isTransformSub = Boolean(tfProj?.isTransformedSlot);
        // Show the free follow-up without resetting the underlying awakening cooldown.
        const slam = !isTransformSub && carried?.skillId === boundSkill.id ? carried : null;
        const remainingTicks = slam ? 0 : isTransformSub
          ? Math.max(0, tfProj!.cooldownRemainingTicks)
          : boundSkill.id === 'univ_leap'
            ? Math.max(0, p.cooldowns['univ_leap'] ?? 0, p.leapCooldownTicks ?? 0)
            : Math.max(0, p.cooldowns[boundSkill.id] ?? 0);
        const totalCd = isTransformSub
          ? tfProj!.cooldownMaxTicks
          : engine.skillCooldownTotals[boundSkill.id];
        const cooldownProgress =
          remainingTicks > 0 && totalCd !== undefined && totalCd > 0
            ? Math.max(0, Math.min(1, remainingTicks / totalCd))
            : null;
        const linkedLocked =
          !isTransformSub &&
          boundSkill.slotKey === 'Y' &&
          remainingTicks <= 0 &&
          Boolean(linkedSkill && (p.cooldowns[linkedSkill.id] ?? 0) > 0);
        const state: HudSkillSlotState =
          remainingTicks > 0 ? 'cooldown' : linkedLocked ? 'linked_locked' : 'ready';
        const fullTitle = isTransformSub ? caption(tfProj!.displayName) : fmtSkillTitle(boundSkill);
        slotModel = {
          slotKey,
          row,
          keyLabel,
          state,
          skill: boundSkill,
          iconKey: isTransformSub ? tfProj!.iconKey : boundSkill.id,
          displayName: slam ? '下劈 · '+slam.tier+'阶' : hudSkillName(fullTitle),
          tooltipName: slam ? fullTitle+' · 再次施放下劈' : fullTitle,
          ...(slam ? {bloodTier: slam.tier} : {}),
          commandLabel: isTransformSub ? '变身技' : battleCommand(boundSkill.command, keybindings, controller),
          cubeCost: isTransformSub || slam ? 0 : boundSkill.cubeCost,
          isAwakening: !isTransformSub && isAwakening,
          remainingTicks,
          remainingLabel: remainingTicks > 0 ? cooldownLabel(remainingTicks) : null,
          cooldownProgress,
          lockHint: null,
          linkedSlot: !isTransformSub && boundSkill.slotKey === 'Y' ? linkedSlot : null,
        };
      } else if (lockedCandidate) {
        const isAwakening = slotKey === 'R' || slotKey === 'T' || slotKey === 'Y';
        const lockedTitle = fmtSkillTitle(lockedCandidate);
        slotModel = {
          slotKey,
          row,
          keyLabel,
          state: 'locked',
          skill: lockedCandidate,
          displayName: hudSkillName(lockedTitle),
          tooltipName: lockedTitle,
          commandLabel: '',
          cubeCost: lockedCandidate.cubeCost,
          isAwakening,
          remainingTicks: 0,
          remainingLabel: null,
          cooldownProgress: null,
          lockHint: formatUnlockHint(lockedCandidate, engine.weaponRules),
          linkedSlot: null,
        };
      } else {
        const isAwakening = slotKey === 'R' || slotKey === 'T' || slotKey === 'Y';
        slotModel = {
          slotKey,
          row,
          keyLabel,
          state: 'emptied',
          skill: null,
          displayName: '空槽',
          commandLabel: '',
          cubeCost: 0,
          isAwakening,
          remainingTicks: 0,
          remainingLabel: null,
          cooldownProgress: null,
          lockHint: null,
          linkedSlot: null,
        };
      }
      if (row === 0) row0.push(slotModel);
      else row1.push(slotModel);
    });

    // Compute inactive-page ready/CD counts and OffbarCooldownStrip (max 6 items, auto-collapse when empty)
    const activePageIds = new Set(
      Object.values(activeHotbar.slotSkills)
        .filter((s): s is SkillDefinition => Boolean(s))
        .map((s) => s.id),
    );
    const inactiveMap =
      activeHotbar.page === 0 ? activeHotbar.resolvedLayout.pageB : activeHotbar.resolvedLayout.pageA;
    const inactivePageIds = new Set<string>();
    for (const k of FIXED_SHORTCUT_SCAN_ORDER) {
      const id = inactiveMap[k];
      if (!id) continue;
      inactivePageIds.add(id);
      const rem =
        id === 'univ_leap'
          ? Math.max(0, p.cooldowns['univ_leap'] ?? 0, p.leapCooldownTicks ?? 0)
          : Math.max(0, p.cooldowns[id] ?? 0);
      if (rem > 0 && id !== carried?.skillId) inactivePageCooldownCount += 1;
      else inactivePageReadyCount += 1;
    }

    const seenOffbar = new Set<string>();
    const rawOffbar: OffbarCooldownItem[] = [];
    for (const sk of [...availableSkills, ...activeHotbar.universalSkills]) {
      if (sk.slotKey === 'X' || sk.slotKey === 'Z') continue;
      if (sk.id === carried?.skillId || activePageIds.has(sk.id) || seenOffbar.has(sk.id)) continue;
      seenOffbar.add(sk.id);
      const rem =
        sk.id === 'univ_leap'
          ? Math.max(0, p.cooldowns['univ_leap'] ?? 0, p.leapCooldownTicks ?? 0)
          : Math.max(0, p.cooldowns[sk.id] ?? 0);
      if (rem <= 0) continue;
      const total = Math.max(
        1,
        engine.skillCooldownTotals[sk.id] ?? Math.round(Math.max(1, sk.cooldownSec) * 60),
      );
      const source: OffbarCooldownItem['source'] = inactivePageIds.has(sk.id)
        ? 'inactive_page'
        : sk.skillOrigin === 'universal'
          ? 'universal'
          : 'manual_only';
      rawOffbar.push({
        skillId: sk.id,
        name: hudSkillName(fmtSkillTitle(sk)),
        source,
        commandLabel: battleCommand(sk.command, keybindings, controller),
        remainingTicks: rem,
        remainingLabel: cooldownLabel(rem),
        cooldownProgress: Math.max(0, Math.min(1, rem / total)),
      });
    }
    rawOffbar.sort((a, b) => a.remainingTicks - b.remainingTicks || a.skillId.localeCompare(b.skillId));
    offbarCooldowns.push(...rawOffbar.slice(0, 6));
  } else {
    SHORTCUT_SLOTS.forEach((slotKey, index) => {
      const row: 0 | 1 = index < 6 ? 0 : 1;
      const isAwakening = slotKey === 'R' || slotKey === 'T' || slotKey === 'Y';
      const keyLabel = battleKey(slotKey, keybindings, controller);
      const unlocked = unlockedBySlot.get(slotKey) ?? null;
      const lockedCandidate = unlocked ? null : (allBySlot.get(slotKey) ?? null);

      let slotModel: HudSkillSlotModel;
      if (unlocked) {
        const isEmptied = emptiedSet.has(slotKey);
        const remainingTicks = Math.max(0, p.cooldowns[unlocked.id] ?? 0);
        const totalCd = engine.skillCooldownTotals[unlocked.id];
        const cooldownProgress =
          remainingTicks > 0 && totalCd !== undefined && totalCd > 0
            ? Math.max(0, Math.min(1, remainingTicks / totalCd))
            : null;
        const linkedLocked =
          slotKey === 'Y' &&
          remainingTicks <= 0 &&
          Boolean(linkedSkill && (p.cooldowns[linkedSkill.id] ?? 0) > 0);

        const state: HudSkillSlotState = isEmptied
          ? 'emptied'
          : remainingTicks > 0
            ? 'cooldown'
            : linkedLocked
              ? 'linked_locked'
              : 'ready';

        const unlockedTitle = fmtSkillTitle(unlocked);
        slotModel = {
          slotKey,
          row,
          keyLabel,
          state,
          skill: unlocked,
          displayName: isEmptied
            ? '空槽'
            : hudSkillName(unlockedTitle),
          tooltipName: unlockedTitle,
          commandLabel: battleCommand(unlocked.command, keybindings, controller),
          cubeCost: unlocked.cubeCost,
          isAwakening,
          remainingTicks,
          remainingLabel: remainingTicks > 0 ? cooldownLabel(remainingTicks) : null,
          cooldownProgress,
          lockHint: null,
          linkedSlot: slotKey === 'Y' ? linkedSlot : null,
        };
      } else if (lockedCandidate) {
        slotModel = {
          slotKey,
          row,
          keyLabel,
          state: 'locked',
          skill: lockedCandidate,
          displayName: hudSkillName(skillName(lockedCandidate)),
          commandLabel: '',
          cubeCost: lockedCandidate.cubeCost,
          isAwakening,
          remainingTicks: 0,
          remainingLabel: null,
          cooldownProgress: null,
          lockHint: formatUnlockHint(lockedCandidate,engine.weaponRules),
          linkedSlot: null,
        };
      } else {
        slotModel = {
          slotKey,
          row,
          keyLabel,
          state: 'unused',
          skill: null,
          displayName: '—',
          commandLabel: '',
          cubeCost: 0,
          isAwakening,
          remainingTicks: 0,
          remainingLabel: null,
          cooldownProgress: null,
          lockHint: null,
          linkedSlot: null,
        };
      }

      if (row === 0) row0.push(slotModel);
      else row1.push(slotModel);
    });
  }

  return {
    comboCount: p.comboCount,
    maxCombo: engine.maxCombo,
    styleRank: engine.getStyleRank(),
    counterCount: engine.counterCount,
    backAttackCount: engine.backAttackCount,
    groggyBreaks: engine.groggyBreaks,
    hitsTaken: engine.hitsTaken,
    hp,
    mp,
    exp,
    buffs,
    controlStates,
    playerStatuses: engine.playerStatuses,
    skillRows: [row0, row1],
    activeHotbarPage,
    isTransformBarActive,
    hotbarPageToggleLabel,
    inactivePageReadyCount,
    inactivePageCooldownCount,
    offbarCooldowns,
    balmungEmptySummary,
    practice:options?.isPractice,
    goldCollected: engine.collectedGold,
    cubeDisplay: engine.isDeathTower
      ? `${engine.towerCubes} (塔内)`
      : `${engine.profile.materials.colorlessCubes}`,
  };
}
