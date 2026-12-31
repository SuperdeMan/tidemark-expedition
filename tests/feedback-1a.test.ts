import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAY_OPTIONS,
  DualSlotSaveManager,
  DungeonRunEngine,
  FIXED_DT,
  MemoryStorageAdapter,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  type CombatEvent,
  type PendingClearSettlement,
  type PlayOptions,
  type RawInputState,
  type WeaponRules,
} from '../src/core/index';
import { AwakeningPresentationController } from '../src/render/awakeningPresentation';
import { layoutFloatingDamageNumbers } from '../src/render/damagePresentation';
import { VictoryPresentationController } from '../src/render/victoryPresentation';

const coreData = loadValidatedGameData();
const world = loadM1CampaignData();
const RULES_25: WeaponRules = 25;

interface TickFrameRecord {
  tick: number;
  hash: string;
  playerState: string;
  playerHp: number;
  playerMp: number;
  combo: number;
  maxCombo: number;
  hitsTaken: number;
  activeSkillId: string | null;
  skillTick: number;
  hitstopTicks: number;
  cooldowns: Record<string, number>;
  telegraphs: Array<{ id: number; x: number; y: number; halfW: number; halfY: number; progress: number; phase?: string }>;
  combatRng: number;
  lootRng: number;
  enemies: Array<{ uid: number; state: string; hp: number; toughness: number; x: number; y: number; z: number }>;
  eventSummary: Array<{ type: string; skillId?: string; value?: number; x?: number; y?: number; playerHit?: boolean }>;
}

function captureTick(engine: DungeonRunEngine, events: CombatEvent[]): TickFrameRecord {
  return {
    tick: engine.tick,
    hash: engine.computeArenaStateHash(),
    playerState: engine.player.state,
    playerHp: engine.player.hp,
    playerMp: engine.player.mp,
    combo: engine.player.comboCount,
    maxCombo: engine.maxCombo,
    hitsTaken: engine.hitsTaken,
    activeSkillId: engine.player.activeSkill?.id ?? null,
    skillTick: engine.player.skillTick,
    hitstopTicks: engine.player.hitstopTicks,
    cooldowns: { ...engine.player.cooldowns },
    telegraphs: engine.telegraphs.map((t) => ({
      id: t.id,
      x: t.x,
      y: t.y,
      halfW: t.halfW,
      halfY: t.halfY,
      progress: t.progress,
      phase: t.lightningPhase,
    })),
    combatRng: engine.rng.combat.getState(),
    lootRng: engine.rng.loot.getState(),
    enemies: engine.enemies.map((e) => ({
      uid: e.uid,
      state: e.state,
      hp: e.hp,
      toughness: e.toughness.current,
      x: e.x,
      y: e.y,
      z: e.z,
    })),
    eventSummary: events.map((ev) => ({
      type: ev.type,
      skillId: ev.skillId,
      value: ev.value,
      x: ev.x,
      y: ev.y,
      playerHit: ev.playerHit,
    })),
  };
}

function runAtRefreshRate(
  buildEngine: () => DungeonRunEngine,
  inputAtTick: (tick: number) => RawInputState,
  totalTicks: number,
  hz: number,
): { engine: DungeonRunEngine; frames: TickFrameRecord[]; allEvents: CombatEvent[] } {
  const engine = buildEngine();
  const frames: TickFrameRecord[] = [];
  const allEvents: CombatEvent[] = [];
  const dt = 1 / hz;
  let acc = 0;
  let stepped = 0;
  while (stepped < totalTicks) {
    acc += dt;
    while (acc >= FIXED_DT - 1e-9 && stepped < totalTicks) {
      stepped++;
      const evs = engine.step(inputAtTick(stepped));
      allEvents.push(...evs);
      frames.push(captureTick(engine, evs));
      acc -= FIXED_DT;
    }
  }
  return { engine, frames, allEvents };
}

function findFirstDivergence(a: TickFrameRecord[], b: TickFrameRecord[]): { tick: number; field: string } | null {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const fa = a[i];
    const fb = b[i];
    if (!fa || !fb) return { tick: i + 1, field: 'length' };
    for (const key of Object.keys(fa) as Array<keyof TickFrameRecord>) {
      if (JSON.stringify(fa[key]) !== JSON.stringify(fb[key])) {
        return { tick: fa.tick, field: String(key) };
      }
    }
  }
  return null;
}

function buildOrdinaryRoomEngine(): DungeonRunEngine {
  const profile = createStarterProfile(world.gearPool);
  const engine = new DungeonRunEngine({
    coreData,
    m1Data: world,
    profile,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'master',
    seed: 19,
    weaponRules: RULES_25,
  });
  engine.enterRoom('1_0', 'west');
  const firstEnemy = engine.enemies[0];
  firstEnemy.x = engine.player.x + 64;
  firstEnemy.y = engine.player.y;
  return engine;
}

function buildBossRoomEngine(): DungeonRunEngine {
  const dungeon = world.dungeonById.gf_thunderland;
  const bossRoom = dungeon.rooms.find((r) => r.type === 'boss')!;
  const profile = createStarterProfile(world.gearPool);
  profile.level = 9;
  profile.assistMode = false;
  const engine = new DungeonRunEngine({
    coreData,
    m1Data: world,
    profile,
    seed: 4319,
    difficulty: 'normal',
    weaponRules: RULES_25,
    dungeon: {
      ...dungeon,
      rooms: [{ ...bossRoom, spawns: [`${dungeon.bossId}:1`] }, dungeon.rooms[0]],
    },
  });
  Object.assign(engine.enemies[0], { x: 700, y: 375 });
  Object.assign(engine.player, { x: 480, y: 375, facing: 1 });
  return engine;
}

/**
 * Normalize dynamic per-run identifiers (`runId`, `rewardId`, gear `uid`s) in first-appearance order
 * while preserving exact internal reference consistency across the settlement record.
 */
function normalizeSettlementForComparison(settlement: PendingClearSettlement) {
  const clone = structuredClone(settlement);
  const idMap = new Map<string, string>();
  const mapId = (raw: string, prefix: string) => {
    if (!idMap.has(raw)) idMap.set(raw, `${prefix}_${idMap.size + 1}`);
    return idMap.get(raw)!;
  };
  const oldRunId = clone.runId;
  clone.runId = mapId(oldRunId, 'RUN');
  clone.rewardId = mapId(clone.rewardId, 'REWARD');
  const normalizeUid = (uid: string) => {
    if (uid.includes(oldRunId)) {
      const normalized = uid.replace(oldRunId, clone.runId);
      return mapId(normalized, 'UID');
    }
    return mapId(uid, 'UID');
  };
  if (clone.freeCardGear) clone.freeCardGear.uid = normalizeUid(clone.freeCardGear.uid);
  if (clone.bonusGoldCardGear) clone.bonusGoldCardGear.uid = normalizeUid(clone.bonusGoldCardGear.uid);
  return { normalized: clone, idCount: idMap.size };
}

function runFormalLorienClear(seed: number) {
  const storage = new MemoryStorageAdapter();
  const saveMgr = new DualSlotSaveManager(storage);
  const profile = createStarterProfile(world.gearPool);
  saveMgr.saveProfile(profile);
  const engine = new DungeonRunEngine({
    coreData,
    m1Data: world,
    profile,
    saveManager: saveMgr,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed,
    weaponRules: RULES_25,
  });
  // Enter boss room deterministically, defeat boss, step one tick to persist pending settlement
  const bossRoom = world.dungeonById.lorien_1.rooms.find((r) => r.type === 'boss')!;
  engine.enterRoom(bossRoom.coord, 'west');
  for (const e of engine.enemies) {
    e.hp = 0;
  }
  engine.step(createEmptyRawInput());
  return { storage, saveMgr, profile, engine, settlement: engine.clearSettlement! };
}

describe('1A-00: Fixed Reference Encounters & Multi-Layer Determinism', () => {
  it('reproduces ordinary room baseline identically across 30/60/120/144 Hz (hash 21a1b8e5)', () => {
    const empty = createEmptyRawInput();
    const inputAt = (t: number) => (t === 1 ? { ...empty, skillZ: true } : empty);
    const ref = runAtRefreshRate(buildOrdinaryRoomEngine, inputAt, 90, 60);

    const upperHits = ref.allEvents.filter((e) => e.type === 'hit' && e.skillId === 'nv_upper_slash');
    expect(upperHits.length).toBeGreaterThanOrEqual(1);
    expect(upperHits[0].tick).toBe(7);
    expect(upperHits[0].value).toBe(109);
    expect(ref.engine.maxCombo).toBe(1);
    expect(ref.engine.player.hp).toBe(818);
    expect(ref.engine.computeArenaStateHash()).toBe('21a1b8e5');
    expect(ref.engine.rng.combat.getState()).toBe(694987547);
    expect(ref.engine.rng.loot.getState()).toBe(2246822520);

    for (const hz of [30, 120, 144]) {
      const sample = runAtRefreshRate(buildOrdinaryRoomEngine, inputAt, 90, hz);
      expect(findFirstDivergence(ref.frames, sample.frames)).toBeNull();
      expect(sample.engine.computeArenaStateHash()).toBe('21a1b8e5');
    }
  });

  it('reproduces thunder boss baseline identically across 30/60/120/144 Hz (hash 1d74c7b4)', () => {
    const empty = createEmptyRawInput();
    const ref = runAtRefreshRate(buildBossRoomEngine, () => empty, 230, 60);

    const cue = ref.allEvents.find((e) => e.type === 'boss_cue');
    const locked = ref.allEvents.find((e) => e.type === 'thunder_locked');
    const strike = ref.allEvents.find((e) => e.type === 'thunder_strike');
    expect(cue?.tick).toBe(53);
    expect(locked?.tick).toBe(83);
    expect(locked?.x).toBe(480);
    expect(locked?.y).toBe(375);
    expect(strike?.tick).toBe(120);
    expect(strike?.playerHit).toBe(true);
    expect(ref.engine.hitsTaken).toBe(1);
    expect(ref.engine.player.hp).toBe(2289);
    expect(ref.engine.computeArenaStateHash()).toBe('1d74c7b4');
    expect(ref.engine.rng.combat.getState()).toBe(2022595920);
    expect(ref.engine.rng.loot.getState()).toBe(2246826676);

    for (const hz of [30, 120, 144]) {
      const sample = runAtRefreshRate(buildBossRoomEngine, () => empty, 230, hz);
      expect(findFirstDivergence(ref.frames, sample.frames)).toBeNull();
      expect(sample.engine.computeArenaStateHash()).toBe('1d74c7b4');
    }
  });

  it('separates normalized reward equality from raw per-run identity and restart idempotency', () => {
    const runA = runFormalLorienClear(80523);
    const runB = runFormalLorienClear(80523);

    expect(runA.engine.computeArenaStateHash()).toBe(runB.engine.computeArenaStateHash());
    expect(runA.settlement).toBeTruthy();
    expect(runB.settlement).toBeTruthy();

    // Raw identifiers must stay distinct across independent runs
    expect(runA.settlement.runId).not.toBe(runB.settlement.runId);
    expect(runA.settlement.rewardId).not.toBe(runB.settlement.rewardId);
    expect(runA.settlement.freeCardGear?.uid).not.toBe(runB.settlement.freeCardGear?.uid);
    expect(runA.settlement.bonusGoldCardGear?.uid).not.toBe(runB.settlement.bonusGoldCardGear?.uid);

    // Normalized reward contents (templates, stats, gold, exp, materials, rank, status) match identically
    const normA = normalizeSettlementForComparison(runA.settlement);
    const normB = normalizeSettlementForComparison(runB.settlement);
    expect(normA.normalized).toEqual(normB.normalized);
    expect(normA.normalized.freeCardGear?.templateId).toBe('m1_wpn_steel_katana');
    expect(world.gearPool.some((g) => g.id === normA.normalized.bonusGoldCardGear?.templateId)).toBe(true);

    // Restart from persisted pending settlement and verify single-claim idempotency
    const restartedMgr = new DualSlotSaveManager(runA.storage);
    const reloaded = restartedMgr.loadProfile().data!;
    expect(reloaded.pendingSettlement?.runId).toBe(runA.settlement.runId);
    expect(reloaded.pendingSettlement?.freeCardGear?.uid).toBe(runA.settlement.freeCardGear?.uid);

    const startGold = reloaded.materials.gold;
    const redeem1 = restartedMgr.redeemPendingSettlement(reloaded, false);
    expect(redeem1.redeemedNow).toBe(true);
    expect(redeem1.receivedGear).toHaveLength(1);
    expect(redeem1.receivedGear[0].uid).toBe(runA.settlement.freeCardGear?.uid);
    const goldAfterFirst = reloaded.materials.gold;
    expect(goldAfterFirst).toBe(startGold + runA.settlement.goldGain);

    // Replaying persistence/claim with the exact same pending settlement must be a strict no-op
    const invCountAfterFirst = reloaded.inventory.length;
    restartedMgr.persistPendingSettlement(reloaded, runA.settlement);
    const redeem2 = restartedMgr.redeemPendingSettlement(reloaded, false);
    expect(redeem2.redeemedNow).toBe(false);
    expect(reloaded.materials.gold).toBe(goldAfterFirst);
    expect(reloaded.inventory.length).toBe(invCountAfterFirst);
  });

  it('1B.1-06: preserves exact logic & normalized settlement across 30/60/120/144 Hz and all presentation toggles on 21a1b8e5, 1d74c7b4, and §6.1 7c7d018f', () => {
    const buildCrossCase61Engine = () => {
      const saveMgr = new DualSlotSaveManager(new MemoryStorageAdapter());
      const profile = createStarterProfile(world.gearPool, 'elementalist');
      profile.level = 85;
      profile.awakeningTier = 3;
      profile.materials.colorlessCubes = 900;
      const dungeon = world.dungeonById.lorien_1;
      const bossRoom = dungeon.rooms.find((r) => r.type === 'boss')!;
      const engine = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile,
        dungeon,
        difficulty: 'normal',
        seed: 48127,
        saveManager: saveMgr,
        weaponRules: RULES_25,
      });
      engine.enterRoom(bossRoom.coord, 'west');
      engine.player.x = 400;
      engine.player.y = 375;
      engine.player.facing = 1;
      if (engine.enemies[0]) Object.assign(engine.enemies[0], { x: 500, y: 375, hp: 1, aiCooldownTicks: 9999 });
      if (engine.enemies[1]) Object.assign(engine.enemies[1], { x: 530, y: 375, hp: 1, aiCooldownTicks: 9999 });
      return engine;
    };

    const optionMatrix: PlayOptions[] = [
      { ...DEFAULT_PLAY_OPTIONS, cinematics: true, reduceShake: false, mute: false, simplifiedEffects: false },
      { ...DEFAULT_PLAY_OPTIONS, cinematics: false, reduceShake: true, mute: true, simplifiedEffects: true },
    ];

    const runWithPresentation = (
      build: () => DungeonRunEngine,
      inputAt: (tick: number) => RawInputState,
      totalTicks: number,
      hz: number,
      opts: PlayOptions
    ) => {
      const engine = build();
      const awk = new AwakeningPresentationController(engine.runId);
      const vic = new VictoryPresentationController(false, { onPlaybackStart: () => awk.dismiss() });
      const frames: TickFrameRecord[] = [];
      const dt = 1 / hz;
      let acc = 0;
      let stepped = 0;
      while (stepped < totalTicks) {
        acc += dt;
        while (acc >= FIXED_DT - 1e-9 && stepped < totalTicks) {
          stepped++;
          const evts = engine.step(inputAt(stepped));
          awk.ingestEvents(evts, engine.profile.jobId, engine.getAvailableSkills(), opts);
          vic.ingestEvents(evts, engine);
          frames.push(captureTick(engine, evts));
          acc -= FIXED_DT;
        }
        awk.advanceDisplayMs(dt * 1000, engine.paused);
        vic.advanceDisplayMs(dt * 1000, engine.paused);
        awk.getRenderState(engine.telegraphs, opts);
        vic.getState(engine, opts);
        layoutFloatingDamageNumbers(engine.floatingNumbers, engine.tick, {
          simplifiedEffects: opts.simplifiedEffects,
        });
      }
      return { engine, frames };
    };

    const empty = createEmptyRawInput();
    const cases = [
      {
        name: 'ordinary_21a1b8e5',
        build: buildOrdinaryRoomEngine,
        inputAt: (t: number) => (t === 1 ? { ...empty, skillZ: true } : empty),
        ticks: 90,
        expectedHash: '21a1b8e5',
      },
      {
        name: 'boss_1d74c7b4',
        build: buildBossRoomEngine,
        inputAt: () => empty,
        ticks: 230,
        expectedHash: '1d74c7b4',
      },
      {
        name: 'cross_6_1_7c7d018f',
        build: buildCrossCase61Engine,
        inputAt: (t: number) => (t === 1 ? { ...empty, quickSlots: { ...empty.quickSlots, R: true } } : empty),
        ticks: 13,
        expectedHash: '7c7d018f',
      },
    ];

    for (const c of cases) {
      const ref = runWithPresentation(c.build, c.inputAt, c.ticks, 60, optionMatrix[0]);
      expect(ref.engine.computeArenaStateHash(), c.name).toBe(c.expectedHash);
      const refNorm = ref.engine.clearSettlement
        ? normalizeSettlementForComparison(ref.engine.clearSettlement).normalized
        : null;

      for (const hz of [30, 60, 120, 144]) {
        for (const opts of optionMatrix) {
          const sample = runWithPresentation(c.build, c.inputAt, c.ticks, hz, opts);
          expect(findFirstDivergence(ref.frames, sample.frames), `${c.name}@${hz}Hz`).toBeNull();
          expect(sample.engine.computeArenaStateHash(), `${c.name}@${hz}Hz`).toBe(c.expectedHash);
          if (refNorm) {
            expect(sample.engine.clearSettlement).toBeTruthy();
            expect(
              normalizeSettlementForComparison(sample.engine.clearSettlement!).normalized,
              `${c.name}@${hz}Hz settlement`
            ).toEqual(refNorm);
          }
        }
      }
    }
  });
});
