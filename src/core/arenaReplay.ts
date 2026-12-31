import { ARENA_LADDER_TIERS, buildArenaMatchDungeon, decodeInputMask, getArenaTierMeta } from './arenaLadder';
import { V36_COMBAT_REVISION } from './v36Combat';
import { DungeonRunEngine } from './dungeonRun';
import type { M1CampaignData } from './m1Data';
import { FIXED_DT } from './physics';
import type { ArenaReplayRecord, PlayerCampaignProfile } from './progression';
import { CombatSimulation, type SimulationConfigData } from './simulation';
import { CURRENT_WEAPON_RULES, MAX_SUPPORTED_WEAPON_RULES, type ClassId } from './types';

let sampleReplaySeq = 0;

export type ArenaReplayEngineKind = 'arena_dungeon' | 'dojo_sim';
export type ArenaReplayVerifyStatus = 'matched' | 'mismatched' | 'unverifiable';

export interface ArenaReplayPlan {
  mode: ArenaReplayEngineKind | null;
  canPlay: boolean;
  playReason?: string;
  canVerify: boolean;
  verifyReason?: string;
  evidenceNotice?: string;
  missingEvidence: string[];
  totalTicks: number;
}

export interface ArenaReplayVerifyResult {
  status: ArenaReplayVerifyStatus;
  mode: ArenaReplayEngineKind | null;
  bitExactMatch: boolean;
  matchesLiveMatch: boolean;
  crossHzMatch: boolean;
  hash60Hz: string;
  hash144Hz: string;
  totalDamage: number;
  maxCombo: number;
  reason?: string;
  diffs?: string[];
}

function validateProfileSnapshot(snapshot: unknown): string | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return '实战录像缺少开战角色快照 (profileSnapshot)，无法还原实战回放。';
  }
  const p = snapshot as Partial<PlayerCampaignProfile>;
  if (typeof p.characterId !== 'string' || p.characterId.length === 0) {
    return '实战录像角色快照缺少角色编号 (profileSnapshot.characterId)，无法还原实战回放。';
  }
  if (typeof p.jobId !== 'string' || p.jobId.length === 0) {
    return '实战录像角色快照缺少职业标识 (profileSnapshot.jobId)，无法还原实战回放。';
  }
  if (typeof p.level !== 'number' || !Number.isFinite(p.level) || p.level < 1) {
    return '实战录像角色快照等级无效 (profileSnapshot.level)，无法还原实战回放。';
  }
  if (!p.materials || typeof p.materials !== 'object' || Array.isArray(p.materials)) {
    return '实战录像角色快照缺少材料数据 (profileSnapshot.materials)，无法还原实战回放。';
  }
  if (!p.equipped || typeof p.equipped !== 'object' || Array.isArray(p.equipped)) {
    return '实战录像角色快照缺少已穿戴装备 (profileSnapshot.equipped)，无法还原实战回放。';
  }
  if (!p.consumables || typeof p.consumables !== 'object' || Array.isArray(p.consumables)) {
    return '实战录像角色快照缺少消耗品数据 (profileSnapshot.consumables)，无法还原实战回放。';
  }
  if (!Array.isArray(p.inventory)) {
    return '实战录像角色快照缺少背包列表 (profileSnapshot.inventory)，无法还原实战回放。';
  }
  if (!Array.isArray(p.clearedDungeons)) {
    return '实战录像角色快照缺少通关记录 (profileSnapshot.clearedDungeons)，无法还原实战回放。';
  }
  if (!Array.isArray(p.redeemedRunIds)) {
    return '实战录像角色快照缺少结算记录 (profileSnapshot.redeemedRunIds)，无法还原实战回放。';
  }
  if (!Array.isArray(p.worldMilestones)) {
    return '实战录像角色快照缺少里程碑记录 (profileSnapshot.worldMilestones)，无法还原实战回放。';
  }
  if (!p.ownedCards || typeof p.ownedCards !== 'object' || Array.isArray(p.ownedCards)) {
    return '实战录像角色快照缺少卡片数据 (profileSnapshot.ownedCards)，无法还原实战回放。';
  }
  return null;
}

function validateInputFrames(frames: unknown): string | null {
  if (!Array.isArray(frames)) {
    return '录像缺少输入帧序列 (inputFrames)，无法回放与校验。';
  }
  for (let i = 0; i < frames.length; i++) {
    const entry = frames[i];
    if (
      !Array.isArray(entry) ||
      entry.length < 2 ||
      typeof entry[0] !== 'number' ||
      !Number.isFinite(entry[0]) ||
      entry[0] < 0 ||
      typeof entry[1] !== 'number' ||
      !Number.isFinite(entry[1])
    ) {
      return `录像输入帧序列第 ${i} 项格式损坏 (inputFrames[${i}])，无法回放与校验。`;
    }
  }
  return null;
}

/**
 * Single read-only routing and validation entry shared by Watch (`ArenaFilm`),
 * TownHub UI, and `verifyArenaReplayDeterminism`.
 * Strictly branches on `record.replayMode` first and NEVER falls back an
 * `arena_dungeon` replay into `dojo_sim`.
 */
export function resolveArenaReplayPlan(
  record: ArenaReplayRecord | null | undefined,
  m1Data?: M1CampaignData,
  coreData?: SimulationConfigData
): ArenaReplayPlan {
  if (!record || typeof record !== 'object') {
    const msg = '录像记录为空或格式损坏，无法回放与校验。';
    return {
      mode: null,
      canPlay: false,
      playReason: msg,
      canVerify: false,
      verifyReason: msg,
      missingEvidence: [],
      totalTicks: 1,
    };
  }

  if (record.replayMode !== 'arena_dungeon' && record.replayMode !== 'dojo_sim') {
    const msg = '录像缺少有效的回放类型标识 (replayMode)，上下文不明确，不可回放与校验。';
    return {
      mode: null,
      canPlay: false,
      playReason: msg,
      canVerify: false,
      verifyReason: msg,
      missingEvidence: [],
      totalTicks: 1,
    };
  }

  const mode: ArenaReplayEngineKind = record.replayMode;

  if (
    record.weaponRules !== undefined &&
    (!Number.isInteger(record.weaponRules) ||
      record.weaponRules < 1 ||
      record.weaponRules > MAX_SUPPORTED_WEAPON_RULES)
  ) {
    const msg = `录像规则版本 (v${String(record.weaponRules)}) 超出当前支持范围，不可验证。`;
    return {
      mode,
      canPlay: false,
      playReason: msg,
      canVerify: false,
      verifyReason: msg,
      missingEvidence: [],
      totalTicks: 1,
    };
  }

  const framesError = validateInputFrames(record.inputFrames);
  if (framesError) {
    return {
      mode,
      canPlay: false,
      playReason: framesError,
      canVerify: false,
      verifyReason: framesError,
      missingEvidence: [],
      totalTicks: 1,
    };
  }

  if (!Number.isFinite(record.seed)) {
    const msg = '录像随机种子无效，无法确定性回放。';
    return {
      mode,
      canPlay: false,
      playReason: msg,
      canVerify: false,
      verifyReason: msg,
      missingEvidence: [],
      totalTicks: 1,
    };
  }

  if (!Number.isFinite(record.durationTicks) || record.durationTicks < 1) {
    const msg = '录像时长帧数无效，无法回放。';
    return {
      mode,
      canPlay: false,
      playReason: msg,
      canVerify: false,
      verifyReason: msg,
      missingEvidence: [],
      totalTicks: 1,
    };
  }

  if (coreData && !coreData.classPacks[record.playerClassId]) {
    const msg = `录像职业 (${String(record.playerClassId)}) 不存在于当前职业配置中。`;
    return {
      mode,
      canPlay: false,
      playReason: msg,
      canVerify: false,
      verifyReason: msg,
      missingEvidence: [],
      totalTicks: 1,
    };
  }

  if (mode === 'arena_dungeon') {
    const totalTicks = Math.max(1, Math.floor(record.durationTicks));

    if (!Number.isInteger(record.tier) || record.tier < 1 || record.tier > ARENA_LADDER_TIERS.length) {
      const msg = `实战录像段位 (${String(record.tier)}) 无效，无法重建武道馆对局。`;
      return {
        mode,
        canPlay: false,
        playReason: msg,
        canVerify: false,
        verifyReason: msg,
        missingEvidence: [],
        totalTicks,
      };
    }

    const profileError = validateProfileSnapshot(record.profileSnapshot);
    if (profileError || !record.profileSnapshot) {
      const msg = profileError ?? '实战录像缺少开战角色快照 (profileSnapshot)，无法还原实战回放。';
      return {
        mode,
        canPlay: false,
        playReason: msg,
        canVerify: false,
        verifyReason: msg,
        missingEvidence: [],
        totalTicks,
      };
    }

    if (!m1Data) {
      const msg = '实战录像缺少战役数据上下文 (m1Data)，无法启动副本引擎回放。';
      return {
        mode,
        canPlay: false,
        playReason: msg,
        canVerify: false,
        verifyReason: msg,
        missingEvidence: [],
        totalTicks,
      };
    }

    const snapshotClassId =
      record.profileSnapshot.jobId === 'slayer_novice'
        ? 'weapon_master'
        : record.profileSnapshot.jobId;
    if (snapshotClassId !== record.playerClassId) {
      const msg = `实战录像开战快照职业 (${snapshotClassId}) 与记录职业 (${record.playerClassId}) 不符，拒绝回放。`;
      return {
        mode,
        canPlay: false,
        playReason: msg,
        canVerify: false,
        verifyReason: msg,
        missingEvidence: [],
        totalTicks,
      };
    }

    if (record.resumeSnapshot !== undefined && record.resumeSnapshot !== null) {
      const rs = record.resumeSnapshot;
      const rejectResume = (msg: string): ArenaReplayPlan => ({
        mode,
        canPlay: false,
        playReason: msg,
        canVerify: false,
        verifyReason: msg,
        missingEvidence: [],
        totalTicks,
      });
      if (typeof rs !== 'object' || Array.isArray(rs)) {
        return rejectResume('实战录像的续玩快照格式损坏，无法还原对局上下文。');
      }
      if (rs.mode !== undefined && rs.mode !== 'arena') {
        return rejectResume('实战录像的续玩快照不是武道馆对局快照，上下文不符。');
      }
      if (rs.arenaTier !== undefined && rs.arenaTier !== record.tier) {
        return rejectResume(`实战录像的续玩快照段位 (${rs.arenaTier}) 与记录段位 (${record.tier}) 不符。`);
      }
      if (rs.seed !== undefined && rs.seed !== record.seed) {
        return rejectResume(`实战录像的续玩快照种子 (${rs.seed}) 与记录种子 (${record.seed}) 不符。`);
      }
      const expectedDungeon = buildArenaMatchDungeon(record.tier);
      if (rs.dungeonId !== expectedDungeon.id) {
        return rejectResume(`实战录像的续玩快照地下城 (${String(rs.dungeonId)}) 与武道馆对局 (${expectedDungeon.id}) 不符。`);
      }
      if (
        typeof rs.currentRoomCoord !== 'string' ||
        !expectedDungeon.rooms.some((r) => r.coord === rs.currentRoomCoord)
      ) {
        return rejectResume(`实战录像的续玩快照房间 (${String(rs.currentRoomCoord)}) 不存在于当前对局地图中。`);
      }
      const expectedDifficulty = record.difficulty ?? 'expert';
      if (rs.difficulty !== expectedDifficulty) {
        return rejectResume(`实战录像的续玩快照难度 (${String(rs.difficulty)}) 与记录难度 (${expectedDifficulty}) 不符。`);
      }
      const snapProfile = record.profileSnapshot;
      if (
        (rs.characterId && rs.characterId !== snapProfile.characterId) ||
        (!rs.characterId && snapProfile.characterId !== 'char_arad_01')
      ) {
        return rejectResume('实战录像的续玩快照角色与开战角色快照不匹配。');
      }
      if (rs.jobId && rs.jobId !== snapProfile.jobId) {
        return rejectResume(`实战录像的续玩快照职业 (${rs.jobId}) 与开战角色职业 (${snapProfile.jobId}) 不符。`);
      }
      if (typeof rs.runId !== 'string' || rs.runId.length === 0) {
        return rejectResume('实战录像的续玩快照缺少对局编号 (runId)。');
      }
      if (
        snapProfile.redeemedRunIds.includes(rs.runId) ||
        snapProfile.pendingRewards?.some((r) => r.runId === rs.runId && r.kind === 'boss_clear') ||
        (rs.checkpointGeneration !== undefined &&
          (snapProfile.activeRun?.runId !== rs.runId ||
            snapProfile.activeRun.checkpointGeneration !== rs.checkpointGeneration))
      ) {
        return rejectResume('实战录像的续玩快照对应出征已结算或房门状态已失效。');
      }
      if (!Array.isArray(rs.clearedRoomCoords) || !Array.isArray(rs.collectedGear)) {
        return rejectResume('实战录像的续玩快照缺少已清房间或掉落列表。');
      }
      if (
        !rs.rngState ||
        typeof rs.rngState !== 'object' ||
        !Number.isFinite(rs.rngState.combat) ||
        !Number.isFinite(rs.rngState.loot) ||
        !Number.isFinite(rs.rngState.vfx)
      ) {
        return rejectResume('实战录像的续玩快照随机状态损坏 (rngState)。');
      }
    }

    const missingEvidence: string[] = [];
    if (typeof record.finalStateHash !== 'string' || record.finalStateHash.trim().length === 0) {
      missingEvidence.push('原局哈希 (finalStateHash)');
    }
    if (typeof record.liveTotalDamage !== 'number' || !Number.isFinite(record.liveTotalDamage)) {
      missingEvidence.push('原局总伤害 (liveTotalDamage)');
    }
    if (typeof record.liveMaxCombo !== 'number' || !Number.isFinite(record.liveMaxCombo)) {
      missingEvidence.push('原局最高连击 (liveMaxCombo)');
    }

    if (missingEvidence.length > 0) {
      const joined = missingEvidence.join('、');
      return {
        mode,
        canPlay: true,
        canVerify: false,
        verifyReason: `缺少必需的原局对照依据（${joined}），无法确认回放与原局一致。`,
        evidenceNotice: `该实战录像缺少原局对照依据（${joined}），可观看过程但无法验证与原局一致。`,
        missingEvidence,
        totalTicks,
      };
    }

    return {
      mode,
      canPlay: true,
      canVerify: true,
      missingEvidence: [],
      totalTicks,
    };
  }

  // mode === 'dojo_sim'
  const totalTicks = Math.max(60, Math.min(1800, Math.floor(record.durationTicks)));
  return {
    mode,
    canPlay: true,
    canVerify: true,
    missingEvidence: [],
    totalTicks,
  };
}

export class ArenaInputTape {
  readonly total: number;
  readonly mode: ArenaReplayEngineKind;
  private index = 0;
  private mask = 0;
  constructor(private readonly record: ArenaReplayRecord, resolvedMode?: ArenaReplayEngineKind) {
    const mode =
      resolvedMode ??
      (record.replayMode === 'arena_dungeon' || record.replayMode === 'dojo_sim'
        ? record.replayMode
        : null);
    if (!mode) {
      throw new Error('录像缺少有效的回放类型标识 (replayMode)');
    }
    const framesError = validateInputFrames(record.inputFrames);
    if (framesError) {
      throw new Error(framesError);
    }
    this.mode = mode;
    const duration = Number.isFinite(record.durationTicks) ? Math.floor(record.durationTicks) : 1;
    this.total =
      mode === 'arena_dungeon'
        ? Math.max(1, duration)
        : Math.max(60, Math.min(1800, duration));
  }
  read(tick: number) {
    while (this.index < this.record.inputFrames.length && this.record.inputFrames[this.index][0] <= tick)
      this.mask = this.record.inputFrames[this.index++][1];
    return decodeInputMask(this.mask, this.record.weaponRules ?? 1);
  }
}

export function createArenaPlayback(
  coreData: SimulationConfigData,
  m1Data: M1CampaignData,
  record: ArenaReplayRecord
) {
  const plan = resolveArenaReplayPlan(record, m1Data, coreData);
  if (plan.mode !== 'arena_dungeon' || !plan.canPlay || !record.profileSnapshot) {
    throw new Error(plan.playReason ?? '无法创建实战录像回放引擎');
  }
  const rules = record.weaponRules ?? 1;
  return new DungeonRunEngine({
    coreData,
    m1Data,
    profile: JSON.parse(JSON.stringify(record.profileSnapshot)) as PlayerCampaignProfile,
    dungeon: buildArenaMatchDungeon(record.tier),
    difficulty: record.difficulty ?? 'expert',
    seed: record.seed,
    saveManager: null,
    isArenaMatch: true,
    arenaTier: record.tier,
    isReplayPlayback: true,
    weaponRules: rules,
    resumeSnapshot: record.resumeSnapshot,
    // P0-2: Strictly restore V36 frozen locks/page/layout ONLY for rules >= 36; legacy rules <= 35 never read local prefs!
    ...(rules >= 36
      ? {
          effectiveLockedManualSkills: record.effectiveLockedManualSkills ?? [],
          initialHotbarPage: record.initialHotbarPage ?? 0,
          legacyV36Playback: !record.v36CombatRevision,
          v36CombatRevision: record.v36CombatRevision,
          hotbarLayoutOverride: record.hotbarLayoutSnapshot ?? null,
        }
      : {}),
  });
}

export function createDojoPlayback(coreData: SimulationConfigData, record: ArenaReplayRecord) {
  const plan = resolveArenaReplayPlan(record, undefined, coreData);
  if (plan.mode !== 'dojo_sim' || !plan.canPlay) {
    throw new Error(plan.playReason ?? '无法创建修炼场演示录像回放引擎');
  }
  const rules = record.weaponRules ?? 1;
  const sim = new CombatSimulation(coreData, record.seed, rules, rules === 36 && !record.v36CombatRevision, record.v36CombatRevision);
  sim.switchClass(record.playerClassId);
  sim.spawnTarget('dojo_mirror_apc');
  if (rules >= 36) {
    if (record.effectiveLockedManualSkills) {
      sim.setLockedManualSkills(record.effectiveLockedManualSkills);
    }
    if (record.hotbarLayoutSnapshot) {
      sim.setHotbarLayout(record.hotbarLayoutSnapshot);
    }
    sim.activeHotbarPage = record.initialHotbarPage ?? 0;
  }
  return sim;
}

/**
 * Replays a recorded deterministic input tape under both 60Hz and 144Hz fixed-timestep
 * accumulators and reports explicit 3-state verification (`matched` | `mismatched` | `unverifiable`).
 * - Real Arena matches (`replayMode === 'arena_dungeon'`) replay ONLY on DungeonRunEngine
 *   using the captured pre-match profileSnapshot and never silently fall back to CombatSimulation.
 * - Dojo showcase tapes (`replayMode === 'dojo_sim'`) replay on CombatSimulation and never
 *   claim live-match agreement (`matchesLiveMatch === false`).
 */
export function verifyArenaReplayDeterminism(
  coreData: SimulationConfigData,
  record: ArenaReplayRecord,
  m1Data?: M1CampaignData
): ArenaReplayVerifyResult {
  const plan = resolveArenaReplayPlan(record, m1Data, coreData);
  if (!plan.canPlay || !plan.canVerify || !plan.mode) {
    return {
      status: 'unverifiable',
      mode: plan.mode,
      bitExactMatch: false,
      matchesLiveMatch: false,
      crossHzMatch: false,
      hash60Hz: '',
      hash144Hz: '',
      totalDamage: 0,
      maxCombo: 0,
      reason: plan.verifyReason ?? plan.playReason ?? '录像上下文不完整，不可验证。',
    };
  }

  if (plan.mode === 'arena_dungeon') {
    const runDungeonAtHz = (hz: number) => {
      const eng = createArenaPlayback(coreData, m1Data!, record);
      const tape = new ArenaInputTape(record, 'arena_dungeon');
      const totalTicks = tape.total;
      let acc = 0;
      const dt = 1 / hz;
      while (eng.tick < totalTicks && eng.status === 'playing') {
        acc += dt;
        while (acc >= FIXED_DT - 1e-9 && eng.tick < totalTicks && eng.status === 'playing') {
          eng.step(tape.read(eng.tick));
          acc -= FIXED_DT;
        }
      }
      return {
        hash: eng.computeArenaStateHash(),
        legacyPreQ12Hash: record.weaponRules === 26 ? eng.computeArenaStateHash(true) : undefined,
        totalDamage: eng.totalDamageDealt,
        maxCombo: eng.maxCombo,
      };
    };

    let r60: { hash: string; legacyPreQ12Hash?: string; totalDamage: number; maxCombo: number };
    let r144: { hash: string; legacyPreQ12Hash?: string; totalDamage: number; maxCombo: number };
    try {
      r60 = runDungeonAtHz(60);
      r144 = runDungeonAtHz(144);
    } catch (err) {
      return {
        status: 'unverifiable',
        mode: 'arena_dungeon',
        bitExactMatch: false,
        matchesLiveMatch: false,
        crossHzMatch: false,
        hash60Hz: '',
        hash144Hz: '',
        totalDamage: 0,
        maxCombo: 0,
        reason: `实战录像重放初始化或执行失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
    // H01: Preserve exact bit-for-bit verification of both pre-Q12 (7272d0f) and post-Q12 (340d133+) v26 tapes.
    const matchedViaLegacyV26PreQ12 =
      record.weaponRules === 26 &&
      r60.hash !== record.finalStateHash &&
      Boolean(r60.legacyPreQ12Hash) &&
      r60.legacyPreQ12Hash === r144.legacyPreQ12Hash &&
      r60.legacyPreQ12Hash === record.finalStateHash &&
      r60.totalDamage === record.liveTotalDamage &&
      r60.maxCombo === record.liveMaxCombo;
    const effectiveHash60 = matchedViaLegacyV26PreQ12 ? r60.legacyPreQ12Hash! : r60.hash;
    const effectiveHash144 = matchedViaLegacyV26PreQ12 ? r144.legacyPreQ12Hash! : r144.hash;

    const crossHzMatch =
      effectiveHash60 === effectiveHash144 &&
      r60.totalDamage === r144.totalDamage &&
      r60.maxCombo === r144.maxCombo;

    const diffs: string[] = [];
    if (!crossHzMatch) {
      diffs.push(
        `60Hz/144Hz 重放分叉 (60Hz #${effectiveHash60}/${r60.totalDamage}/${r60.maxCombo} vs 144Hz #${effectiveHash144}/${r144.totalDamage}/${r144.maxCombo})`
      );
    }
    if (effectiveHash60 !== record.finalStateHash) {
      diffs.push(`原局哈希不符 (重放 #${effectiveHash60} vs 记录 #${record.finalStateHash})`);
    }
    if (r60.totalDamage !== record.liveTotalDamage) {
      diffs.push(
        `原局总伤害不符 (重放 ${r60.totalDamage.toLocaleString()} vs 记录 ${record.liveTotalDamage!.toLocaleString()})`
      );
    }
    if (r60.maxCombo !== record.liveMaxCombo) {
      diffs.push(`原局最高连击不符 (重放 ${r60.maxCombo} vs 记录 ${record.liveMaxCombo})`);
    }

    const matchesLiveMatch =
      effectiveHash60 === record.finalStateHash &&
      r60.totalDamage === record.liveTotalDamage &&
      r60.maxCombo === record.liveMaxCombo;
    const bitExactMatch = crossHzMatch && matchesLiveMatch;

    return {
      status: bitExactMatch ? 'matched' : 'mismatched',
      mode: 'arena_dungeon',
      bitExactMatch,
      matchesLiveMatch,
      crossHzMatch,
      hash60Hz: effectiveHash60,
      hash144Hz: effectiveHash144,
      totalDamage: r60.totalDamage,
      maxCombo: r60.maxCombo,
      ...(diffs.length > 0 ? { diffs, reason: diffs.join('；') } : {}),
    };
  }

  // Standard Dojo showcase tape replay on CombatSimulation
  const runAtHz = (hz: number) => {
    const sim = createDojoPlayback(coreData, record);
    const tape = new ArenaInputTape(record, 'dojo_sim');
    const totalTicks = tape.total;
    let acc = 0;
    const dt = 1 / hz;
    while (sim.tick < totalTicks) {
      acc += dt;
      while (acc >= FIXED_DT - 1e-9 && sim.tick < totalTicks) {
        sim.step(tape.read(sim.tick));
        acc -= FIXED_DT;
      }
    }
    return {
      hash: sim.computeStateHash(),
      totalDamage: sim.dpsMetrics.totalDamage,
      maxCombo: sim.dpsMetrics.maxCombo,
    };
  };

  let r60: { hash: string; totalDamage: number; maxCombo: number };
  let r144: { hash: string; totalDamage: number; maxCombo: number };
  try {
    r60 = runAtHz(60);
    r144 = runAtHz(144);
  } catch (err) {
    return {
      status: 'unverifiable',
      mode: 'dojo_sim',
      bitExactMatch: false,
      matchesLiveMatch: false,
      crossHzMatch: false,
      hash60Hz: '',
      hash144Hz: '',
      totalDamage: 0,
      maxCombo: 0,
      reason: `演示录像重放执行失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
  const crossHzMatch =
    r60.hash === r144.hash &&
    r60.totalDamage === r144.totalDamage &&
    r60.maxCombo === r144.maxCombo;

  const diffs: string[] = [];
  if (!crossHzMatch) {
    diffs.push(`演示 60Hz/144Hz 不一致 (60Hz #${r60.hash} vs 144Hz #${r144.hash})`);
  }
  // Preserve buildSampleArenaReplay behavior where draft.finalStateHash starts empty before backfill
  if (record.finalStateHash.trim().length > 0 && r60.hash !== record.finalStateHash) {
    diffs.push(`演示哈希不符 (重放 #${r60.hash} vs 记录 #${record.finalStateHash})`);
  }
  if (record.liveTotalDamage !== undefined && r60.totalDamage !== record.liveTotalDamage) {
    diffs.push(
      `演示伤害不符 (重放 ${r60.totalDamage.toLocaleString()} vs 记录 ${record.liveTotalDamage.toLocaleString()})`
    );
  }
  if (record.liveMaxCombo !== undefined && r60.maxCombo !== record.liveMaxCombo) {
    diffs.push(`演示最高连击不符 (重放 ${r60.maxCombo} vs 记录 ${record.liveMaxCombo})`);
  }

  const bitExactMatch = crossHzMatch && diffs.length === 0;
  return {
    status: bitExactMatch ? 'matched' : 'mismatched',
    mode: 'dojo_sim',
    bitExactMatch,
    matchesLiveMatch: false,
    crossHzMatch,
    hash60Hz: r60.hash,
    hash144Hz: r144.hash,
    totalDamage: r60.totalDamage,
    maxCombo: r60.maxCombo,
    ...(diffs.length > 0 ? { diffs, reason: diffs.join('；') } : {}),
  };
}

/** Create a built-in deterministic showcase replay tape with strictly unique React-safe ID! */
export function buildSampleArenaReplay(
  coreData: SimulationConfigData,
  classId: ClassId,
  tier: number,
  seed = 20261209
): ArenaReplayRecord {
  sampleReplaySeq += 1;
  const meta = getArenaTierMeta(tier);
  const inputFrames: Array<[number, number]> = [
    [0, 1 << 1],
    [22, (1 << 1) | (1 << 4)],
    [34, 1 << 8],
    [55, 1 << 9],
    [82, 1 << 10],
    [115, 1 << 12],
    [150, 1 << 17],
    [230, 0],
  ];
  const draft: ArenaReplayRecord = {
    id: `replay_t${tier}_${seed}_${Date.now()}_${sampleReplaySeq}`,
    recordedAtIso: new Date().toISOString(),
    seed,
    tier,
    opponentName: meta.opponentName,
    playerClassId: classId,
    won: true,
    durationTicks: 260,
    finalStateHash: '',
    inputFrames,
    replayMode: 'dojo_sim',
    weaponRules: CURRENT_WEAPON_RULES,
    v36CombatRevision: V36_COMBAT_REVISION,
  };
  const verified = verifyArenaReplayDeterminism(coreData, draft);
  draft.finalStateHash = verified.hash60Hz;
  draft.liveTotalDamage = verified.totalDamage;
  draft.liveMaxCombo = verified.maxCombo;
  return draft;
}
