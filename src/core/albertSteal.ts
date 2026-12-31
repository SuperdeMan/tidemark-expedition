import { caption } from './displayNames';
import { clamp, WALKABLE_X_MIN, WALKABLE_Y_MIN, WALKABLE_Y_MAX } from './physics';
import type { ProfessionRuntimeState } from './professionActions/state';
import type { UnifiedFieldSpecV36 } from './skillPrimitives';
import type { DungeonDefinition, M1CampaignData } from './m1Data';
import type { SimulationConfigData } from './simulation';
import {
  CLASSIC_T0_JOBS,
  JOB_LABELS_CN,
  hydrateProfileDefaults,
  isClassicT0Job,
  migrateProfileToHotbarLayoutV36,
  type HotbarLayoutV36,
  type PlayableJobId,
  type PlayerCampaignProfile,
} from './progression';
import { FIXED_SHORTCUT_SCAN_ORDER } from './input';
import { getVisibleSkillCatalog, type SkillDefinitionV36, type WeaponRulesV36 } from './skillRoster';

export { CLASSIC_T0_JOBS, isClassicT0Job };
export const ALBERT_CHALLENGE_DUNGEON_ID = 'albert_steal_challenge';
export const ALBERT_CHALLENGE_BOSS_ID = 'boss_albert_bernstein';

export type StealLineage = 'slayer' | 'fighter' | 'gunner' | 'mage' | 'priest';
import { getV27PresetChoice, updateV27PresetChoice } from './buildTransforms';
import { applyCommandBindings } from './commands';
import { profession } from './professions';
import { deviceOnly } from './fieldDevices';
import { skillLock } from './skillTraining';
import type { ClassId, SkillDefinition, WeaponRules } from './types';


/** The host, including a town-trained Dojo character, receives only the copied ability. */
export function placeStolenBremen(st: ProfessionRuntimeState, p: {x:number; y:number; facing:number}, tick: number, walkXMax: number) {
  st.fieldZones = st.fieldZones.filter((z) => z.kind !== 'sb_bremen');
  const cx = clamp(p.x + p.facing * 84, WALKABLE_X_MIN + 24, walkXMax - 24);
  const cy = clamp(p.y, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
  st.fieldZones.push({
    id: st.nextZoneId++,
    kind: 'sb_bremen',
    label: '偷师 · 绿阵 (-防/-抗)',
    sourceSkillId: 'steal_slayer_bremen',
    x: cx,
    y: cy,
    radiusPx: 155,
    expiresAtTick: tick + 210,
    pulsePeriodTicks: 0,
    nextPulseTick: tick + 210,
    damagePerPulse: 0,
    poisePerPulse: 0,
    element: 'dark',
  });
}

export function stolenFieldV36(id: string): UnifiedFieldSpecV36 | undefined {
  if (id === 'steal_gunner_rx78') return {
    kind: 'summon_ai',
    shape: 'circle',
    dedupeKey: 'mechanic_rx78',
    maxInstancesSameKind: 3,
    radiusPx: 135,
    durationTicks: 300,
    pulsePeriodTicks: 300,
    spawnOffsetX: 48,
    moveSpeedPxPerSec: 235,
    damageMode: 'magical_percent',
    perPulsePercent: 680,
    perPulsePoise: 12,
    element: 'fire',
    clearOnRoomExit: true,
    vfxType: 'summons_mech_atlas',
    behaviorMode: 'rx78_seeker_bomb',
    contactExplodeDistPx: 48,
    countdownTicks: 300,
    explodeRadiusPx: 135,
    explodeDamageMult: 1.0,
  };
  if (id === 'steal_priest_white_tiger') return {
    kind: 'turret',
    shape: 'circle',
    dedupeKey: 'exorcist_byakko',
    maxInstancesSameKind: 1,
    radiusPx: 150,
    durationTicks: 420,
    pulsePeriodTicks: 32,
    spawnOffsetX: 44,
    damageMode: 'magical_percent',
    perPulsePercent: 240,
    perPulsePoise: 5,
    element: 'light',
    clearOnRoomExit: true,
    vfxType: 'summons_mech_atlas',
  };
}

export type StealSlotKey = 'D' | 'F';

export interface StealSkillSpec {
  id: string;
  lineage: StealLineage;
  donorJobId: ClassId;
  donorSkillId: string;
  name: string;
  summary: string;
  /** Optional runtime adaptation behavior (e.g., standalone rx78 runner, standalone bremen zone, short fast-draw). */
  runtimeKind: 'standard' | 'bremen_zone' | 'rx78_runner' | 'fast_draw' | 'showtime_buff' | 'white_tiger';
}

export const ALBERT_STEAL_POOL: readonly StealSkillSpec[] = [
  // --- Slayer (男鬼剑) ---
  {
    id: 'steal_slayer_bloodlust',
    lineage: 'slayer',
    donorJobId: 'berserker',
    donorSkillId: 'bz_bloodlust_grab',
    name: '偷师 · 摄魂擒拿',
    summary: '抓取目标并冲击喷发，沿用抓轰炮与无敌复核，按本职面板结算。',
    runtimeKind: 'standard',
  },
  {
    id: 'steal_slayer_bremen',
    lineage: 'slayer',
    donorJobId: 'soul_bender',
    donorSkillId: 'soul_bender_g',
    name: '偷师 · 侵蚀之白雾 (绿阵)',
    summary: '布设独立减防/减属抗绿阵，不继承御魂剑士四阵诏令与暮衣。',
    runtimeKind: 'bremen_zone',
  },
  {
    id: 'steal_slayer_wave',
    lineage: 'slayer',
    donorJobId: 'asura',
    donorSkillId: 'asura_a',
    name: '偷师 · 地裂潮刃',
    summary: '发射前推波动斩击，不生成本职以外的新听潮刻印。',
    runtimeKind: 'standard',
  },

  // --- Fighter (女格斗) ---
  {
    id: 'steal_fighter_neck_snap',
    lineage: 'fighter',
    donorJobId: 'grappler',
    donorSkillId: 'grappler_d',
    name: '偷师 · 断势',
    summary: '仅对可转向目标生效的短控打击，首领免控转削韧。',
    runtimeKind: 'standard',
  },
  {
    id: 'steal_fighter_nen_shot',
    lineage: 'fighter',
    donorJobId: 'nen_master',
    donorSkillId: 'nen_master_a',
    name: '偷师 · 灵息波',
    summary: '远程光属性灵息冲击，单次蓄力释放，不生成气功念珠。',
    runtimeKind: 'standard',
  },
  {
    id: 'steal_fighter_crushing_fist',
    lineage: 'fighter',
    donorJobId: 'striker',
    donorSkillId: 'st_crushing_fist',
    name: '偷师 · 直冲拳',
    summary: '短距突进直拳打击，不附带破阵拳师专属柔劲连消。',
    runtimeKind: 'standard',
  },

  // --- Gunner (男枪手) ---
  {
    id: 'steal_gunner_rx78',
    lineage: 'gunner',
    donorJobId: 'mechanic',
    donorSkillId: 'mechanic_a',
    name: '偷师 · 跟踪机',
    summary: '部署独立归属的自动寻敌追击者，到期自爆，不受机械双机增幅。',
    runtimeKind: 'rx78_runner',
  },
  {
    id: 'steal_gunner_fast_draw',
    lineage: 'gunner',
    donorJobId: 'ranger',
    donorSkillId: 'rg_headshot',
    name: '偷师 · 快速拔枪',
    summary: '短起手拔枪速射变体，独立冷却，不触发游枪花式枪术柔化。',
    runtimeKind: 'fast_draw',
  },
  {
    id: 'steal_gunner_steyr',
    lineage: 'gunner',
    donorJobId: 'launcher',
    donorSkillId: 'launcher_s',
    name: '偷师 · 破甲炮',
    summary: '直线发射延时爆炸炮弹，不继承重火器专精与卫星标定。',
    runtimeKind: 'standard',
  },

  // --- Mage (女法师) ---
  {
    id: 'steal_mage_shururu',
    lineage: 'mage',
    donorJobId: 'witch',
    donorSkillId: 'witch_s',
    name: '偷师 · 虚靶人偶',
    summary: '投出诱敌玩偶并附带减防冲击，不触发魔道酸雨/熔岩追加。',
    runtimeKind: 'standard',
  },
  {
    id: 'steal_mage_showtime',
    lineage: 'mage',
    donorJobId: 'elementalist',
    donorSkillId: 'el_elemental_burn',
    name: '偷师 · 咏唱术',
    summary: '仅借用施法速度增益，不点亮元素四灯。',
    runtimeKind: 'showtime_buff',
  },
  {
    id: 'steal_mage_dragon_fang',
    lineage: 'mage',
    donorJobId: 'battle_mage',
    donorSkillId: 'battle_mage_a',
    name: '偷师 · 星牙',
    summary: '近身高速突刺僵直技，不额外生成纹战五色星纹。',
    runtimeKind: 'standard',
  },

  // --- Priest (男圣职) ---
  {
    id: 'steal_priest_duck_straight',
    lineage: 'priest',
    donorJobId: 'monk',
    donorSkillId: 'mk_ducking_straight',
    name: '偷师 · 俯冲刺拳',
    summary: '前冲直拳（边界夹紧不越场），不触发圣拳图腾与连消。',
    runtimeKind: 'standard',
  },
  {
    id: 'steal_priest_victory_spear',
    lineage: 'priest',
    donorJobId: 'crusader',
    donorSkillId: 'crusader_d',
    name: '偷师 · 圣誓之矛',
    summary: '穿刺定身长矛，严格遵守首领免控与削韧约束。',
    runtimeKind: 'standard',
  },
  {
    id: 'steal_priest_white_tiger',
    lineage: 'priest',
    donorJobId: 'exorcist',
    donorSkillId: 'exorcist_f',
    name: '偷师 · 式神白虎',
    summary: '布置单台独立白虎式神，上限一台且过门自动清理。',
    runtimeKind: 'white_tiger',
  },
] as const;

export const MAX_STEAL_SKILLS_PER_JOB = 2;

/** Whether the character has unlocked Albert Steal eligibility (either via new challenge or legacy stealSkillLearned). */
export function hasAlbertStealEligibility(profile: PlayerCampaignProfile): boolean {
  hydrateProfileDefaults(profile);
  return Boolean(profile.albertChallengePassed || profile.stealSkillLearned);
}

/** Check if a character can launch the dedicated Lv.35 Albert Arena challenge (never spends Arena tickets!). */
export function canStartAlbertChallenge(profile: PlayerCampaignProfile): { ok: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  if (profile.level < 35) {
    return { ok: false, reason: caption("需要角色达到 Lv.35 才可挑战洛奇。") };
  }
  if (profile.jobId === 'slayer_novice') {
    return { ok: false, reason: caption("未转职缚刃者请先在导师处完成转职。") };
  }
  if (profile.activeRun) {
    return { ok: false, reason: '存在进行中的正式地下城攻略，请先完成或撤退。' };
  }
  if (profile.pendingSettlement) {
    return { ok: false, reason: '存在待领取的通关结算奖励，请先领取后再挑战。' };
  }
  if (profile.activeAntonRaid?.activeZoneId) {
    return { ok: false, reason: caption("烬背攻坚战区进行中，暂不可发起洛奇挑战。") };
  }
  if (profile.albertChallengePassed) {
    return { ok: false, reason: caption("已完成洛奇偷师试炼，可直接选择并装配借技。") };
  }
  return { ok: true };
}

/** Build the dedicated Lv.35 Albert Martial Dojo duel dungeon (isolated from campaign checkpoints & Arena Ladder!). */
export function buildAlbertChallengeDungeon(_m1Data?: M1CampaignData): DungeonDefinition {
  return {
    id: ALBERT_CHALLENGE_DUNGEON_ID,
    region: 'fengzhen_arena',
    regionCn: '钟楼城 · 岑岳武道馆',
    name: '武道馆 · 洛奇偷师试炼',
    recommendedLevel: [35, 38],
    firstClearExp: 0,
    repeatExp: 0,
    goldReward: 0,
    theme: 'fengzhen_arena',
    unlockAfter: null,
    milestoneTag: 'albert_steal_learned',
    featuredDrops: [],
    bossId: ALBERT_CHALLENGE_BOSS_ID,
    rooms: [
      {
        coord: '0_0',
        type: 'boss',
        doors: [],
        spawns: [`${ALBERT_CHALLENGE_BOSS_ID}:1`],
      },
    ],
  };
}

/** Commit victory of the Lv.35 Albert challenge (NEVER call on defeat, quit, practice, or replay!). */
export function completeAlbertChallenge(profile: PlayerCampaignProfile): boolean {
  hydrateProfileDefaults(profile);
  if (profile.level < 35 || profile.jobId === 'slayer_novice') return false;
  profile.albertChallengePassed = true;
  profile.stealSkillLearned = true;
  if (!profile.worldMilestones.includes('albert_steal_learned')) {
    profile.worldMilestones.push('albert_steal_learned');
  }
  return true;
}

/** Return the stealable skills for a classic T0 job (same lineage, excluding own branch!). */
export function getStealPoolForJob(jobId: PlayableJobId): StealSkillSpec[] {
  if (!isClassicT0Job(jobId)) return [];
  const lineage = JOB_LABELS_CN[jobId].lineage;
  return ALBERT_STEAL_POOL.filter((spec) => spec.lineage === lineage && spec.donorJobId !== jobId);
}

export function getLearnedStealSkills(profile: PlayerCampaignProfile, jobId: PlayableJobId = profile.jobId): string[] {
  return [...(profile.learnedStealSkillsByJob?.[jobId] ?? [])];
}

/** Validate and learn a steal skill for the character's current job (max 2 per job, same lineage, excluding own branch). */
export function learnStealChoice(
  profile: PlayerCampaignProfile,
  stealId: string,
): { ok: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  if (!hasAlbertStealEligibility(profile)) {
    return { ok: false, reason: caption("请先在 Lv.35 击败洛奇获得偷师资格。") };
  }
  if (!isClassicT0Job(profile.jobId)) {
    return { ok: false, reason: '当前职业沿用通用偷师 6% 技攻与折步/回流战术，无跨分支借技池。' };
  }
  const spec = ALBERT_STEAL_POOL.find((s) => s.id === stealId);
  if (!spec) {
    return { ok: false, reason: `未知借技编号：${stealId}` };
  }
  const jobLineage = JOB_LABELS_CN[profile.jobId].lineage;
  if (spec.lineage !== jobLineage) {
    return { ok: false, reason: '不可跨大系学习借技，仅限同职业系其他分支。' };
  }
  if (spec.donorJobId === profile.jobId) {
    return { ok: false, reason: '不可偷师本职业自身技能。' };
  }
  const map = (profile.learnedStealSkillsByJob ??= {});
  const list = (map[profile.jobId] ??= []);
  if (list.includes(stealId)) {
    return { ok: false, reason: '已学习该借技。' };
  }
  if (list.length >= MAX_STEAL_SKILLS_PER_JOB) {
    return { ok: false, reason: `每个职业最多学习 ${MAX_STEAL_SKILLS_PER_JOB} 项借技。` };
  }
  list.push(stealId);
  return { ok: true };
}

export interface StealSlotPreview {
  slot: StealSlotKey;
  baseSkill: SkillDefinition | null;
  unlocked: boolean;
  hasMentorFocus: boolean;
  hasDeviceDep: boolean;
  recommended: boolean;
  warning: string | null;
}

/** Preview slot replacement impact on D and F before confirming equip! */
export function previewStealSlots(
  profile: PlayerCampaignProfile,
  coreData: SimulationConfigData,
): StealSlotPreview[] {
  if (!isClassicT0Job(profile.jobId)) return [];
  const pack = coreData.classPacks[profile.jobId];
  const lesson = profession(profile.jobId);
  const raw: StealSlotPreview[] = (['D', 'F'] as const).map((slot) => {
    const base = pack.skills.find((s) => s.slotKey === slot) ?? null;
    const unlocked = Boolean(base && !skillLock(profile, base));
    const hasMentorFocus = lesson.focus === slot || lesson.route.includes(slot);
    const hasDeviceDep = Boolean(base && deviceOnly(base.id));
    const warnings: string[] = [];
    if (!unlocked) warnings.push(`槽位 ${slot} 尚未解锁`);
    if (hasMentorFocus) warnings.push('该槽属于导师试炼焦点招式（试炼内会自动还原原招）');
    if (hasDeviceDep) warnings.push('该槽为机械/召唤核心装置操作');
    return {
      slot,
      baseSkill: base,
      unlocked,
      hasMentorFocus,
      hasDeviceDep,
      recommended: unlocked && !hasMentorFocus && !hasDeviceDep,
      warning: warnings.length > 0 ? warnings.join('；') : null,
    };
  });
  return raw;
}

/** Equip a learned steal skill into D or F for the current job's active skill preset (max 1 per preset!). */
export function equipStealChoice(
  profile: PlayerCampaignProfile,
  coreData: SimulationConfigData,
  stealId: string,
  slot: StealSlotKey,
  presetIndex?: number,
): { ok: boolean; reason?: string } {
  hydrateProfileDefaults(profile);
  if (profile.activeRun) {
    return { ok: false, reason: '战斗进行中不可改装借技。' };
  }
  if (!isClassicT0Job(profile.jobId)) {
    return { ok: false, reason: '当前职业不支持槽位借技装配。' };
  }
  const learned = getLearnedStealSkills(profile, profile.jobId);
  if (!learned.includes(stealId)) {
    return { ok: false, reason: caption("请先向洛奇学习该借技后再装配。") };
  }
  if (slot !== 'D' && slot !== 'F') {
    return { ok: false, reason: '借技仅允许装配至已解锁的 D 或 F 槽。' };
  }
  const pack = coreData.classPacks[profile.jobId];
  const baseSkill = pack.skills.find((s) => s.slotKey === slot);
  if (!baseSkill || skillLock(profile, baseSkill)) {
    return { ok: false, reason: `槽位 ${slot} 尚未在当前等级解锁，不可替换。` };
  }
  updateV27PresetChoice(profile, { equippedSteal: { stealId, slot } }, undefined, presetIndex);
  return { ok: true };
}

/** Unequip steal skill on the active preset, restoring the original D/F slot cleanly! */
export function unequipStealChoice(
  profile: PlayerCampaignProfile,
  presetIndex?: number,
): { ok: boolean; reason?: string } {
  if (profile.activeRun) {
    return { ok: false, reason: '战斗进行中不可卸下借技。' };
  }
  updateV27PresetChoice(profile, { equippedSteal: null }, undefined, presetIndex);
  return { ok: true };
}

export interface ResolvedStealRuntime {
  skill: SkillDefinition | null;
  slot: StealSlotKey | null;
  spec: StealSkillSpec | null;
  blockedReason: string | null;
}

/** Build the runtime steal SkillDefinition for the active preset (or explicit block reason in Arena/Mentor/Drill!). */
export function resolveStealRuntimeSkill(
  profile: PlayerCampaignProfile,
  coreData: SimulationConfigData,
  opts: {
    weaponRules: WeaponRules;
    isArenaMatch?: boolean;
    isMentorTrial?: boolean;
    isCurriculumDrill?: boolean;
    presetIndex?: number;
  },
): ResolvedStealRuntime {
  if (opts.weaponRules < 27 || !isClassicT0Job(profile.jobId)) {
    return { skill: null, slot: null, spec: null, blockedReason: null };
  }
  const choice = getV27PresetChoice(profile, undefined, opts.presetIndex);
  const equip = choice.equippedSteal;
  if (!equip) return { skill: null, slot: null, spec: null, blockedReason: null };

  const spec = ALBERT_STEAL_POOL.find((s) => s.id === equip.stealId) ?? null;
  if (!spec || spec.donorJobId === profile.jobId || spec.lineage !== JOB_LABELS_CN[profile.jobId].lineage) {
    return { skill: null, slot: null, spec: null, blockedReason: null };
  }
  const learned = getLearnedStealSkills(profile, profile.jobId);
  if (!learned.includes(spec.id)) {
    return { skill: null, slot: null, spec: null, blockedReason: null };
  }

  if (opts.isArenaMatch) {
    return { skill: null, slot: equip.slot, spec, blockedReason: '武道馆天梯禁用偷师借技，已恢复本职原槽技能。' };
  }
  if (opts.isMentorTrial) {
    return { skill: null, slot: equip.slot, spec, blockedReason: '导师转职试炼禁用偷师借技，已恢复本职原槽技能。' };
  }
  if (opts.isCurriculumDrill) {
    return { skill: null, slot: equip.slot, spec, blockedReason: '职业实练课题禁用偷师借技，已恢复本职原槽技能。' };
  }

  const hostPack = coreData.classPacks[profile.jobId];
  const boundHostSkills = applyCommandBindings(hostPack.skills, profile.jobId, profile.commandBindings);
  const hostBase = boundHostSkills.find((s) => s.slotKey === equip.slot);
  if (!hostBase || skillLock(profile, hostBase)) {
    return { skill: null, slot: equip.slot, spec, blockedReason: `槽位 ${equip.slot} 尚未解锁，借技未生效。` };
  }

  const donorPack = coreData.classPacks[spec.donorJobId];
  const donorSkill = donorPack?.skills.find((s) => s.id === spec.donorSkillId);
  if (!donorSkill) {
    return { skill: null, slot: null, spec: null, blockedReason: null };
  }

  // Deep-clone donor skill with standalone steal ID while preserving host slot's custom commandBindings (F11)!
  const cloned: SkillDefinition = JSON.parse(JSON.stringify(donorSkill));
  cloned.id = spec.id;
  cloned.name = spec.name;
  cloned.slotKey = equip.slot;
  cloned.unlockLevel = hostBase.unlockLevel;
  cloned.command = [...hostBase.command];
  cloned.cubeCost = 0; // Steal skills never drain colorless cubes unexpectedly
  if (spec.runtimeKind === 'fast_draw') {
    cloned.timeline.totalTicks = Math.max(12, cloned.timeline.totalTicks - 4);
    cloned.timeline.hits = cloned.timeline.hits.map((h) => ({
      ...h,
      activeTicks: [Math.max(1, h.activeTicks[0] - 2), Math.max(2, h.activeTicks[1] - 2)] as [number, number],
    }));
  } else if (spec.runtimeKind === 'showtime_buff') {
    cloned.buffEffect = {
      id: 'buff_steal_showtime',
      name: '偷师 · 咏唱术',
      durationSec: 6,
      strBonus: 0,
      attackSpeedPct: 12,
      moveSpeedPct: 0,
      skillAttackPct: 0,
      physCritPct: 0,
      bleedingTargetBonusPct: 0,
    };
  } else if (spec.runtimeKind === 'bremen_zone') {
    // Do NOT apply Soul Bender's Keiga buff on steal Bremen!
    cloned.buffEffect = null;
  }

  return { skill: cloned, slot: equip.slot, spec, blockedReason: null };
}

export interface ResolvedStandaloneStealSkillsV36 {
  skills: SkillDefinitionV36[];
  specs: StealSkillSpec[];
  blockedReason: string | null;
}

const STANDALONE_STEAL_DEFAULT_COMMANDS: readonly (readonly import('./types').CommandToken[])[] = [
  ['Down', 'Forward', 'Z'],
  ['Down', 'Back', 'Z'],
];

/**
 * WS-4 §3.2 (P0-4): Under weaponRules >= 36, Albert Steal skills are NEVER forced onto D/F.
 * All 1–2 learned steal skills are injected into the character's visible skill catalog as standalone
 * `skillOrigin: 'steal'` skills (`cubeCost: 0`, `assignableToHotbar: true`), freely assignable to Page A/B
 * or cast off-bar via manual command! Arena / Mentor Trial / Curriculum Drill remain blocked.
 */
export function resolveStandaloneStealSkillsV36(
  profile: PlayerCampaignProfile,
  coreData: SimulationConfigData,
  opts: {
    weaponRules: WeaponRulesV36;
    isArenaMatch?: boolean;
    isMentorTrial?: boolean;
    isCurriculumDrill?: boolean;
  },
): ResolvedStandaloneStealSkillsV36 {
  if (opts.weaponRules < 36 || !isClassicT0Job(profile.jobId)) {
    return { skills: [], specs: [], blockedReason: null };
  }
  if (!hasAlbertStealEligibility(profile)) {
    return { skills: [], specs: [], blockedReason: null };
  }
  const learnedIds = getLearnedStealSkills(profile, profile.jobId);
  if (learnedIds.length === 0) {
    return { skills: [], specs: [], blockedReason: null };
  }
  const jobLineage = JOB_LABELS_CN[profile.jobId].lineage;
  const specs: StealSkillSpec[] = [];
  for (const id of learnedIds.slice(0, MAX_STEAL_SKILLS_PER_JOB)) {
    const spec = ALBERT_STEAL_POOL.find((s) => s.id === id);
    if (!spec || spec.donorJobId === profile.jobId || spec.lineage !== jobLineage) continue;
    specs.push(spec);
  }
  if (specs.length === 0) {
    return { skills: [], specs: [], blockedReason: null };
  }

  if (opts.isArenaMatch) {
    return { skills: [], specs, blockedReason: '武道馆天梯禁用偷师借技，已恢复本职原槽技能。' };
  }
  if (opts.isMentorTrial) {
    return { skills: [], specs, blockedReason: '导师转职试炼禁用偷师借技，已恢复本职原槽技能。' };
  }
  if (opts.isCurriculumDrill) {
    return { skills: [], specs, blockedReason: '职业实练课题禁用偷师借技，已恢复本职原槽技能。' };
  }

  const outSkills: SkillDefinitionV36[] = [];
  specs.forEach((spec, idx) => {
    const donorPack = coreData.classPacks[spec.donorJobId];
    const donorSkill = donorPack?.skills.find((s) => s.id === spec.donorSkillId);
    if (!donorSkill) return;

    const cloned: SkillDefinitionV36 = JSON.parse(JSON.stringify(donorSkill));
    cloned.id = spec.id;
    cloned.name = spec.name;
    cloned.cubeCost = 0;
    cloned.unlockLevel = 35;
    cloned.minWeaponRules = 36;
    cloned.skillOrigin = 'steal';
    cloned.assignableToHotbar = true;
    cloned.defaultHotbarPage = 1;
    cloned.command = [...(STANDALONE_STEAL_DEFAULT_COMMANDS[idx] ?? ['Down', 'Forward', 'Z'])];

    if (spec.runtimeKind === 'fast_draw') {
      cloned.timeline.totalTicks = Math.max(12, cloned.timeline.totalTicks - 4);
      cloned.timeline.hits = cloned.timeline.hits.map((h) => ({
        ...h,
        activeTicks: [Math.max(1, h.activeTicks[0] - 2), Math.max(2, h.activeTicks[1] - 2)] as [number, number],
      }));
    } else if (spec.runtimeKind === 'showtime_buff') {
      cloned.buffEffect = {
        id: 'buff_steal_showtime',
        name: '偷师 · 咏唱术',
        durationSec: 6,
        strBonus: 0,
        attackSpeedPct: 12,
        moveSpeedPct: 0,
        skillAttackPct: 0,
        physCritPct: 0,
        bleedingTargetBonusPct: 0,
      };
    } else if (spec.runtimeKind === 'bremen_zone') {
      cloned.buffEffect = null;
    }

    outSkills.push(cloned);
  });

  // The donor's native slot may belong to a completely different host skill.
  // Resolve the standalone IDs together with the host pool at the call site.
  return { skills: outSkills, specs, blockedReason: null };
}

/**
 * WS-4 §3.2 Idempotent V36 legacy steal migration:
 * - Restores Page A D/F to native host class skills (never leaves steal overwriting Page A D/F).
 * - If legacy `emptiedQuickSlots.length === 0`, places equipped/learned steal skill(s) into Page B first empty slot(s).
 * - If legacy `emptiedQuickSlots.length > 0` (Balmung protection), keeps steal off-bar manual-only!
 * - Idempotent across repeated calls, preset switches, job switches, SP resets, and save reloads.
 */
export function migrateLegacyStealToV36(
  profile: PlayerCampaignProfile,
  opts: {
    coreData: SimulationConfigData;
    m1Data?: M1CampaignData;
    presetIndex?: number;
  },
): HotbarLayoutV36 {
  hydrateProfileDefaults(profile);
  const jobId = profile.jobId;
  const presetIdx = Math.max(0, Math.min(2, opts.presetIndex ?? profile.activeSkillPresetIndex ?? 0));
  const layout = migrateProfileToHotbarLayoutV36(profile, {
    coreData: opts.coreData,
    m1Data: opts.m1Data,
    presetIndex: presetIdx,
  });

  if (!isClassicT0Job(jobId)) return layout;

  const catalog = getVisibleSkillCatalog(jobId, 36, {
    coreData: opts.coreData,
    m1Data: opts.m1Data,
  });
  const emptied = new Set(profile.emptiedQuickSlots ?? []);
  const stealIdSet = new Set(ALBERT_STEAL_POOL.map((s) => s.id));

  // Ensure Page A D & F hold native host skills (unless explicitly emptied in legacy save)
  for (const slotKey of ['D', 'F'] as const) {
    if (layout.pageA[slotKey] && stealIdSet.has(layout.pageA[slotKey]!)) {
      const nativeSkill = catalog.find((s) => (s.skillOrigin ?? 'core14') === 'core14' && s.slotKey === slotKey);
      layout.pageA[slotKey] = !emptied.has(slotKey) && nativeSkill ? nativeSkill.id : null;
    }
  }

  // If zero legacy empty slots, ensure equippedSteal (if learned) is placed on Page B first empty slot
  const equippedStealId = getV27PresetChoice(profile, jobId, presetIdx).equippedSteal?.stealId ?? null;
  const learned = getLearnedStealSkills(profile, jobId);
  if (emptied.size === 0 && equippedStealId && learned.includes(equippedStealId)) {
    const alreadyPlaced = FIXED_SHORTCUT_SCAN_ORDER.some(
      (k) => layout.pageA[k] === equippedStealId || layout.pageB[k] === equippedStealId,
    );
    if (!alreadyPlaced) {
      const freeB = FIXED_SHORTCUT_SCAN_ORDER.find((k) => layout.pageB[k] === null);
      if (freeB) layout.pageB[freeB] = equippedStealId;
    }
  }

  return layout;
}
