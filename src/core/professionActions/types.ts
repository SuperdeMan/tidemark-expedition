import type { BuildTransformId } from '../buildTransforms';
import {
  FIXED_SHORTCUT_SCAN_ORDER,
  type ParsedActionIntent,
  type ResolvedCastInputSource,
} from '../input';
import type { ChronicleSetDef, PlayableJobId, V27PresetChoice } from '../progression';
import type {
  ActiveBuffInstance,
  ActiveStatusInstance,
  CombatEvent,
  ElementType,
  Facing,
  RawInputState,
  SkillDefinition,
  StatusType,
  Vec3,
  WeaponRules,
  WeaponSubType,
} from '../types';

export interface ProfessionEdgeSnapshot {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
  skillZ: boolean;
  jump: boolean;
  space: boolean;
  slots: Record<string, boolean>;
}

export interface ProfessionActor extends Vec3 {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  facing: Facing;
  state: string;
  invulnTicks: number;
  buffs: ActiveBuffInstance[];
  statuses?: ActiveStatusInstance[];
  activeSkill: SkillDefinition | null;
  skillTick: number;
  skillEffectiveTotalTicks: number;
  skillRawTotalTicks: number;
  hasHitCurrentAction: boolean;
  cooldowns: Record<string, number>;
  z: number;
  vz: number;
  vx: number;
  vy: number;
  /** Optional V34/V36 parry counter window end tick (allows Weapon Master parry -> Flowing Stance entry). */
  parryCounterUntilTick?: number;
}

export interface ProfessionTarget extends Vec3 {
  uid: number;
  hp: number;
  maxHp: number;
  invulnTicks: number;
  state: string;
  statuses: ActiveStatusInstance[];
  def: {
    id?: string;
    name?: string;
    anchored: boolean;
    tier: string;
    hurtboxHalfW: number;
    hurtboxHeight?: number;
  };
  toughness?: {
    current: number;
    max: number;
    phase: string;
  };
  agnesEyeOpen?: boolean;
  spinDeflectActive?: boolean;
  reflectMode?: string | null;
  matekaShieldActive?: boolean;
  matekaBreakTicks?: number;
}

export interface ProfessionPendingStrike {
  id: number;
  executeTick: number;
  castId: number;
  sourceSkillId: string;
  segmentIndex: number;
  label: string;
  /** Optional locked target UID; if null/undefined, evaluates AoE around (x, y) within radiusPx! */
  targetUid: number | null;
  /** If true and targetUid is dead/invalid, re-acquires next valid target in deterministic uid order (e.g. CP06 17-shot sniper). */
  retargetIfDead?: boolean;
  x: number;
  y: number;
  z: number;
  radiusPx: number;
  damage: number;
  poiseDamage: number;
  element: ElementType | null;
  countsAsDirectHit: boolean;
  statusInflict?: { type: StatusType; durationTicks: number; basePower: number } | null;
  /** Optional launch impulse for non-anchored targets. */
  launchZ?: number;
  launchX?: number;
  facing: Facing;
  /** Optional transform source tag (e.g. 'CP01', 'OV01', 'B3-03'). */
  tag?: string;
}

export type ProfessionZoneKind =
  | 'sb_kazan'
  | 'sb_bremen'
  | 'sb_rhasa'
  | 'sb_saya'
  | 'witch_acid'
  | 'witch_lava'
  | 'monk_totem'
  | 'cp_asura_e'
  | 'cp_brawler_w'
  | 'cp_black_hole'
  | 'cp_witch_e'
  | 'ov_dark_blood'
  | 'ov_white_tiger_line';

export interface ProfessionFieldZone {
  id: number;
  kind: ProfessionZoneKind;
  label: string;
  sourceSkillId: string;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  radiusPx: number;
  expiresAtTick: number;
  pulsePeriodTicks: number;
  nextPulseTick: number;
  damagePerPulse: number;
  poisePerPulse: number;
  element: ElementType | null;
  /** Optional periodic status (e.g. Saya freeze, Rhasa slow). */
  statusType?: StatusType;
  statusChance?: number;
  statusDurationTicks?: number;
  /** Optional pull speed px/tick for non-anchored foes (e.g. CP07 Black Hole). */
  pullPxPerTick?: number;
  /** Optional max target count per pulse (e.g. CP08 Witch E fork on great success). */
  maxTargetsPerPulse?: number;
  /** Tracks targets already crossed for OV04 lightning line cooldowns. */
  lastCrossedTickByUid?: Record<number, number>;
  /** Tracks previous enemy positions for genuine 2D segment crossing detection (F07). */
  prevEnemyPosByUid?: Record<number, { x: number; y: number }>;
}

export interface ProfessionActionPrompt {
  tag: string;
  title: string;
  detail: string;
  remainingTicks: number;
  expiresSoon: boolean;
}

export interface ProfessionCrossRoomSnapshot {
  bzDiehardIcdUntil: number;
  bmTransformUntil: number;
  avengerDemonGauge: number;
  avengerDemonizeUntil: number;
  crusaderMode: 'none' | 'protection' | 'judgment';
  exorcistChakra: 'none' | 'passion' | 'luminous';
  spitfireLoadedElem: ElementType | 'neutral' | null;
  spitfireLastLoadedElem?: ElementType | 'neutral' | null;
}

export interface ProfessionDamageMods {
  extraSkillAtkMults: number[];
  extraPctDefPen: number;
  extraElemResShred: number;
  extraFlatStrInt: number;
  forcedElement?: ElementType | 'neutral';
  /** True when the cast consumed a special once-per-hit damage bonus (e.g. Stylish +10%, WM Frenzy +22%). */
  consumedTag?: string;
}

export interface ProfessionEngineCallbacks {
  weaponRules: WeaponRules;
  tick: number;
  jobId: PlayableJobId;
  /** V36 (WS-5A): Parent BaseClassId for T3 Voyage profession handler routing (e.g. bell_keeper -> launcher). */
  behaviorJobId?: PlayableJobId;
  isArenaMatch: boolean;
  weaponSubType: WeaponSubType;
  presetChoice: V27PresetChoice;
  activeTransformsForSkill: (skillId: string) => BuildTransformId[];
  /** V36 (WS-4 §5.4): True when a declarative SkillModifierPipeline patch (`itemId`) was already applied to the active cast. */
  isPipelinePatchApplied?: (itemId: string) => boolean;
  /** Range captured on the parent cast of a delayed strike or field. */
  castAreaScale?: number;
  chronicle?: ChronicleSetDef;
  player: ProfessionActor;
  enemies: ProfessionTarget[];
  skills: SkillDefinition[];
  events: CombatEvent[];
  note: (msg: string) => void;
  pushFloat: (x: number, y: number, z: number, value: number, kind: 'yellow' | 'white' | 'crit' | 'heal' | 'status' | 'poise_break', label?: string) => void;
  tryStartSkill: (skill: SkillDefinition, isCommand: boolean) => boolean;
  clearCommandHistory?: () => void;
  dealDerivedDamage: (strike: ProfessionPendingStrike, target: ProfessionTarget) => boolean;
  applyStatusToEnemy?: (target: ProfessionTarget, type: StatusType, durationTicks: number, basePower: number, label: string) => void;
  consumeAsuraSeals?: (keepMax: number) => number;
  getAsuraSeals?: () => number;
  getElementalLights?: () => ElementType[];
  consumeElementalLights?: () => number;
  boostNenBarrier?: (extraRatio: number) => boolean;
  morphMechanicDrone?: () => { morphed: boolean; formLabel: string; deviceId?: number; form?: import('../droneForms').DroneForm };
  deployMechanicAssistant?: (slot: 'A' | 'S') => boolean;
  summonRingPair?: (skillIds: [string, string]) => boolean;
  hasSummonedFamiliars?: () => number;
  /** Deterministic PRNG chance roll using combat stream ONLY when strictly needed. */
  rollChance?: (prob: number) => boolean;
  /** Estimate realistic skill hit-0 damage from current character stats without consuming combat RNG (F01). */
  estimateSkillDamage?: (skill: SkillDefinition) => number;
  /** Return legacy talisman extraHitRatio absorbed by an active v27 transform so leave-behind budget is conserved. */
  getAbsorbedExtraHitRatio?: (skillId: string) => number;
  /** Emptied quickslots (Balmung / manual clear) that must block quickslot triggers. */
  emptyQuickSlots?: ReadonlySet<string>;
  /** Current room walkable X maximum (1224 fixed / 1344 wide normal / 1944 wide boss). */
  walkXMax?: number;
  /** V34 unified field delegation for Soul Bender 4 circles (deduplicated with soul_bender_d). */
  spawnUnifiedCircle?: (
    kind: 'sb_kazan' | 'sb_bremen' | 'sb_rhasa' | 'sb_saya',
    sourceSkillId: string,
    slotKey: string,
  ) => boolean;
  /** Revision 2 routes old profession follow-ups by the selected core action. */
  resolvedProfessionInput?: boolean;
  revisedCasts?: boolean;
  /** V36 (WS-1 P0-1): Active cast input source for hold/release/channel tracking independent of skill.slotKey. */
  activeCastInputSource?: ResolvedCastInputSource | null;
  /** V36 (WS-1 P0-1): Resolve physical hotbar slot keys on the currently active page bound to `skillId`. */
  findPhysicalSlotsForSkillId?: (skillId: string) => string[];
  /** V36 (WS-1 P0-1): Current tick parsed intent (allows matching manual command casts by skillId). */
  activeIntent?: ParsedActionIntent;
  /** V36 (WS-1 P0-1): Shared single-edge single-consumption key set for the current tick. */
  consumedPhysicalKeys?: Set<string>;
  /** V36 (ADR-5): Route skill heals through per-room heal hard cap & arena 50% conversion. */
  applyRoomCappedHealV36?: (rawHealHp: number, label?: string) => number;
}

/**
 * V36 (WS-1 P0-1): Check whether a specific skillId was triggered on the current tick via:
 * - Rules <= 35: legacy physical slot edge (`edges.slots[legacySlotKey]`)
 * - Rules >= 36: ANY physical hotbar slot currently bound to `skillId` on activeHotbarPage, OR a manual command matching `skillId`.
 * Never misfires on the old physical `legacySlotKey` if `skillId` was moved to another slot/page or taken off-bar!
 */
export function resolveSkillTriggerKeyV36(
  ctx: ProfessionEngineCallbacks,
  edges: ProfessionEdgeSnapshot,
  skillId: string,
  legacySlotKey: string,
): string | null {
  if (ctx.weaponRules < 36) {
    return edges.slots[legacySlotKey] ? legacySlotKey : null;
  }
  if (ctx.findPhysicalSlotsForSkillId) {
    const boundSlots = ctx.findPhysicalSlotsForSkillId(skillId);
    for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
      if (
        boundSlots.includes(slotKey) &&
        edges.slots[slotKey] &&
        !ctx.consumedPhysicalKeys?.has(slotKey)
      ) {
        return slotKey;
      }
    }
  } else if (edges.slots[legacySlotKey] && !ctx.consumedPhysicalKeys?.has(legacySlotKey)) {
    return legacySlotKey;
  }
  if (
    ctx.activeIntent?.type === 'skill_command' &&
    ctx.activeIntent.skill?.id === skillId
  ) {
    const cmdKey =
      ctx.activeIntent.inputSource?.commandFinalButton ??
      ctx.activeIntent.inputSource?.physicalKey ??
      null;
    if (cmdKey && !ctx.consumedPhysicalKeys?.has(cmdKey)) {
      return cmdKey;
    }
  }
  return null;
}

/** A branch belongs to the core skill it augments. Slot labels in the
 * profession rules describe the source action, not a physical button. */
export function professionActionPressed(ctx: ProfessionEngineCallbacks, edges: ProfessionEdgeSnapshot, slot:string):boolean {
  if (!ctx.resolvedProfessionInput) return !!edges.slots[slot];
  const intent=ctx.activeIntent;
  if (intent?.type!=='skill_quickslot' && intent?.type!=='skill_command') return false;
  const skill=intent.skill;
  if (!skill || skill.slotKey!==slot || (skill.skillOrigin??'core14')!=='core14' || skill.id.startsWith('alt_')) return false;
  const key=intent.inputSource?.commandFinalButton??intent.inputSource?.physicalKey;
  return !key || !ctx.consumedPhysicalKeys?.has(key);
}

export function effectiveBehaviorJobId(ctx: ProfessionEngineCallbacks): PlayableJobId {
  return ctx.weaponRules >= 36 ? (ctx.behaviorJobId ?? ctx.jobId) : ctx.jobId;
}

export function effectiveBehaviorSkillId(
  ctx: ProfessionEngineCallbacks,
  skill: Pick<SkillDefinition, 'id' | 'behaviorTemplateId'>,
): string {
  return ctx.weaponRules >= 36 ? (skill.behaviorTemplateId ?? skill.id) : skill.id;
}

export function isProfessionTargetAttackable(e: ProfessionTarget): boolean {
  if (e.hp <= 0) return false;
  if (e.invulnTicks > 0 || e.state === 'quick_rebound') return false;
  if (e.agnesEyeOpen || e.spinDeflectActive || e.reflectMode) return false;
  if (e.matekaShieldActive && (e.matekaBreakTicks ?? 0) <= 0) return false;
  return true;
}

export function computeRisingEdges(curr: RawInputState, prev: RawInputState): ProfessionEdgeSnapshot {
  const slots: Record<string, boolean> = {};
  for (const key of FIXED_SHORTCUT_SCAN_ORDER) {
    slots[key] = Boolean(curr.quickSlots[key]) && !Boolean(prev.quickSlots[key]);
  }
  return {
    left: curr.left && !prev.left,
    right: curr.right && !prev.right,
    up: curr.up && !prev.up,
    down: curr.down && !prev.down,
    attack: curr.attack && !prev.attack,
    skillZ: curr.skillZ && !prev.skillZ,
    jump: curr.jump && !prev.jump,
    space: curr.space && !prev.space,
    slots,
  };
}
