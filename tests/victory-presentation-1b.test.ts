import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAY_OPTIONS,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  buildArenaMatchDungeon,
  buildDeathTowerFloorDungeon,
  buildDespairTowerFloorDungeon,
  buildIllusionTowerFloorDungeon,
  buildTrueAwakeningTrialDungeon,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  type CombatEvent,
  type WeaponRules,
} from '@core/index';
import { AwakeningPresentationController } from '@render/awakeningPresentation';
import {
  VICTORY_KO_DURATION_MS,
  VictoryPresentationController,
  resolveConfirmedVictoryKey,
} from '@render/victoryPresentation';
import { CloseCoordinator, type CloseHostBridge, type CloseStorageBridge } from '@platform/closeCoordinator';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const RULES_25: WeaponRules = 25;

class DeferredMemoryStorageAdapter extends MemoryStorageAdapter {
  public deferCommits = false;
  private pendingCallbacks: Array<() => void> = [];

  public afterCommit(callback: () => void): void {
    if (this.deferCommits) {
      this.pendingCallbacks.push(callback);
    } else {
      callback();
    }
  }

  public hasPendingWrites(): boolean {
    return this.pendingCallbacks.length > 0;
  }

  public flushCommits(): void {
    const queue = this.pendingCallbacks.splice(0, this.pendingCallbacks.length);
    for (const cb of queue) cb();
  }
}

/**
 * Exact §6.1 cross-case fixture:
 * Elementalist Lv.85, awakeningTier 3, colorlessCubes 900, lorien_1 normal, rules 25, seed 48127,
 * enter boss room from west, player (400,375) facing right, 2 enemies at (500,375) & (530,375)
 * with HP=1 and aiCooldownTicks=9999. Tick 1 press R, thereafter empty input.
 */
function buildCrossCase61(opts: {
  storage?: DeferredMemoryStorageAdapter;
  isReplayPlayback?: boolean;
  seed?: number;
} = {}) {
  const storage = opts.storage ?? new DeferredMemoryStorageAdapter();
  const saveManager = new DualSlotSaveManager(storage);
  const profile = createStarterProfile(m1Data.gearPool, 'elementalist');
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 900;

  const dungeon = m1Data.dungeonById.lorien_1;
  const bossRoom = dungeon.rooms.find((r) => r.type === 'boss')!;
  const engine = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    dungeon,
    difficulty: 'normal',
    seed: opts.seed ?? 48127,
    saveManager,
    weaponRules: RULES_25,
    isReplayPlayback: opts.isReplayPlayback,
  });

  engine.enterRoom(bossRoom.coord, 'west');
  engine.player.x = 400;
  engine.player.y = 375;
  engine.player.facing = 1;
  if (engine.enemies[0]) {
    engine.enemies[0].x = 500;
    engine.enemies[0].y = 375;
    engine.enemies[0].hp = 1;
    engine.enemies[0].aiCooldownTicks = 9999;
  }
  if (engine.enemies[1]) {
    engine.enemies[1].x = 530;
    engine.enemies[1].y = 375;
    engine.enemies[1].hp = 1;
    engine.enemies[1].aiCooldownTicks = 9999;
  }

  return { engine, storage, saveManager, profile };
}

function stepCrossCaseToKill(
  engine: DungeonRunEngine,
  victoryCtrl: VictoryPresentationController,
  awakeningCtrl?: AwakeningPresentationController,
  ticks = 14
): { allEvents: CombatEvent[]; killTick: number } {
  const allEvents: CombatEvent[] = [];
  let killTick = -1;
  for (let t = 1; t <= ticks; t++) {
    const input = createEmptyRawInput();
    if (t === 1) input.quickSlots.R = true;
    const evts = engine.step(input);
    allEvents.push(...evts);
    if (awakeningCtrl) {
      awakeningCtrl.ingestEvents(evts, engine.profile.jobId, engine.getAvailableSkills(), DEFAULT_PLAY_OPTIONS);
      awakeningCtrl.advanceDisplayMs(16.6667, false);
    }
    victoryCtrl.ingestEvents(evts, engine);
    if (evts.some((e) => e.type === 'enemy_defeated') && killTick < 0) {
      killTick = t;
    }
  }
  return { allEvents, killTick };
}

describe('1B.1-05 commit-confirmed Victory K.O. presentation & §6.1 cross-case', () => {
  it('matches §6.1 baseline hash 7c7d018f, retracts active awakening backdrop, plays K.O. once, and prevents 1-frame settlement flash', () => {
    const { engine, saveManager } = buildCrossCase61();
    const awakeningCtrl = new AwakeningPresentationController(engine.runId);
    let playbackStarts = 0;
    const victoryCtrl = new VictoryPresentationController(false, {
      onPlaybackStart: () => {
        playbackStarts += 1;
        awakeningCtrl.dismiss();
      },
    });

    const { killTick } = stepCrossCaseToKill(engine, victoryCtrl, awakeningCtrl, 13);

    // Exact §6.1 cross-case baseline invariants
    expect(killTick).toBe(13);
    expect(engine.computeArenaStateHash()).toBe('7c7d018f');
    expect(engine.clearSettlement?.styleRank).toBe('C');
    expect(engine.clearSettlement?.freeCardGear.templateId).toBe('m1_wpn_iron_katana');
    expect(engine.clearSettlement?.bonusGoldCardGear.templateId).toBe('m1_wpn_lorien_rare_katana');

    // Before K.O. takes over, awakening backdrop (~216ms elapsed < 400ms) was still active
    expect(awakeningCtrl.getRenderState([], DEFAULT_PLAY_OPTIONS).visible).toBe(true);

    // Sync confirmation transitions immediately to 'playing' -> ZERO 1-frame settlement flash & dismisses awakening
    const state0 = victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(state0.phase).toBe('playing');
    expect(state0.musicConfirmed).toBe(true);
    expect(state0.allowSettlementUi).toBe(false);
    expect(playbackStarts).toBe(1);
    expect(VictoryPresentationController.getPlaybackCount(engine)).toBe(1);
    expect(awakeningCtrl.getRenderState([], DEFAULT_PLAY_OPTIONS).visible).toBe(false);

    // Mid-playback camera push is active when reduceShake=false, and disabled when reduceShake=true
    // Note: each display frame clamps dt <= 50ms so lag/blur spikes never skip K.O. in one frame!
    for (let i = 0; i < 4; i++) victoryCtrl.advanceDisplayMs(45, false);
    const stateMid = victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(stateMid.phase).toBe('playing');
    expect(stateMid.allowSettlementUi).toBe(false);
    expect(stateMid.cameraZoom).toBeGreaterThan(1);
    const stateReduced = victoryCtrl.getState(engine, { ...DEFAULT_PLAY_OPTIONS, reduceShake: true });
    expect(stateReduced.cameraZoom).toBe(1);
    expect(stateReduced.cameraOffsetX).toBe(0);
    expect(stateReduced.cameraOffsetY).toBe(0);

    // Paused / frozen display clock does NOT advance or accumulate
    victoryCtrl.advanceDisplayMs(500, true);
    expect(victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS).phase).toBe('playing');

    // Finish remaining frames of 350ms presentation -> exposes settlement UI, never replays
    for (let i = 0; i < 5; i++) victoryCtrl.advanceDisplayMs(45, false);
    const stateDone = victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(stateDone.phase).toBe('done');
    expect(stateDone.allowSettlementUi).toBe(true);
    expect(stateDone.cameraZoom).toBe(1);

    // Viewport remount on same engine instance MUST NOT replay K.O.
    const remountedCtrl = new VictoryPresentationController(false);
    const remountState = remountedCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(remountState.phase).toBe('done');
    expect(remountState.allowSettlementUi).toBe(true);
    expect(VictoryPresentationController.getPlaybackCount(engine)).toBe(1);

    // Saved pending settlement persists cleanly in storage
    const loaded = saveManager.loadProfile(engine.profile.characterId).data!;
    expect(loaded.pendingSettlement?.runId).toBe(engine.runId);
  });

  it('waits patiently for async delayed commit before playing K.O. or switching clear BGM', () => {
    const storage = new DeferredMemoryStorageAdapter();
    const { engine } = buildCrossCase61({ storage });
    // Enable async commit queue right before the kill
    storage.deferCommits = true;
    const victoryCtrl = new VictoryPresentationController(false);

    stepCrossCaseToKill(engine, victoryCtrl, undefined, 13);

    // Boss died on tick 13, but primary write hasn't flushed yet -> MUST stay waiting!
    const waitingState = victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(engine.clearSettlement).toBeNull();
    expect(waitingState.phase).toBe('waiting_commit');
    expect(waitingState.musicConfirmed).toBe(false);
    expect(waitingState.allowSettlementUi).toBe(false);
    expect(VictoryPresentationController.getPlaybackCount(engine)).toBe(0);

    // Flush async native commit -> plays K.O. ONCE and switches clear BGM once
    storage.flushCommits();
    const playingState = victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(engine.status).toBe('cleared');
    expect(playingState.phase).toBe('playing');
    expect(playingState.musicConfirmed).toBe(true);
    expect(playingState.allowSettlementUi).toBe(false);
    expect(VictoryPresentationController.getPlaybackCount(engine)).toBe(1);
  });

  it('never plays K.O. or clear BGM on rejected write, keeps save error unobstructed, and plays once after retry succeeds', () => {
    const storage = new DeferredMemoryStorageAdapter();
    const { engine } = buildCrossCase61({ storage });
    storage.simulateDiskFull = true;
    const victoryCtrl = new VictoryPresentationController(false);

    stepCrossCaseToKill(engine, victoryCtrl, undefined, 13);

    // Disk full -> settlement_persist_failed, ZERO K.O. playback, ZERO clear BGM!
    expect(engine.status).toBe('settlement_persist_failed');
    const failedState = victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(failedState.phase).toBe('waiting_commit');
    expect(failedState.musicConfirmed).toBe(false);
    expect(failedState.allowSettlementUi).toBe(false);
    expect(VictoryPresentationController.getPlaybackCount(engine)).toBe(0);

    // Free space & retry -> succeeds and plays K.O. ONCE!
    storage.simulateDiskFull = false;
    expect(engine.retryPersistSettlement()).toBe(true);
    expect(engine.status).toBe('cleared');
    const afterRetry = victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(afterRetry.phase).toBe('playing');
    expect(afterRetry.musicConfirmed).toBe(true);
    expect(VictoryPresentationController.getPlaybackCount(engine)).toBe(1);

    // Re-evaluating getState after 350ms finishes NEVER plays again
    for (let i = 0; i < Math.ceil(VICTORY_KO_DURATION_MS / 50); i++) {
      victoryCtrl.advanceDisplayMs(50, false);
    }
    expect(victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS).phase).toBe('done');
    expect(VictoryPresentationController.getPlaybackCount(engine)).toBe(1);
  });

  it('supports active skip with physical key-release input lock and honors cinematics=false', () => {
    const { engine } = buildCrossCase61();
    const victoryCtrl = new VictoryPresentationController(false);
    stepCrossCaseToKill(engine, victoryCtrl, undefined, 13);

    expect(victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS).phase).toBe('playing');
    expect(victoryCtrl.requestSkip('Space')).toBe(true);

    // Immediately switches to settlement UI, but inputLocked stays true until Space keyup!
    const skipped = victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS);
    expect(skipped.phase).toBe('done');
    expect(skipped.allowSettlementUi).toBe(true);
    expect(skipped.inputLocked).toBe(true);

    victoryCtrl.releaseSkipInput('Space');
    expect(victoryCtrl.getState(engine, DEFAULT_PLAY_OPTIONS).inputLocked).toBe(false);

    // cinematics=false skips K.O. completely and exposes settlement immediately
    const { engine: engine2 } = buildCrossCase61();
    const ctrl2 = new VictoryPresentationController(false);
    stepCrossCaseToKill(engine2, ctrl2, undefined, 13);
    const noCin = ctrl2.getState(engine2, { ...DEFAULT_PLAY_OPTIONS, cinematics: false });
    expect(noCin.phase).toBe('done');
    expect(noCin.allowSettlementUi).toBe(true);
    expect(noCin.musicConfirmed).toBe(true);
    expect(VictoryPresentationController.getPlaybackCount(engine2)).toBe(0);
  });

  it('does not block close coordinator before commit and never plays formal K.O. on practice, replay, arena, or pre-existing pending', () => {
    // 1. Practice mode -> 0 formal playback
    const { engine: pracEngine } = buildCrossCase61();
    const pracCtrl = new VictoryPresentationController(true);
    stepCrossCaseToKill(pracEngine, pracCtrl, undefined, 13);
    expect(pracCtrl.getState(pracEngine, DEFAULT_PLAY_OPTIONS).musicConfirmed).toBe(false);
    expect(VictoryPresentationController.getPlaybackCount(pracEngine)).toBe(0);

    // 2. Replay playback -> 0 formal playback
    const { engine: replayEngine } = buildCrossCase61({ isReplayPlayback: true });
    const replayCtrl = new VictoryPresentationController(false);
    stepCrossCaseToKill(replayEngine, replayCtrl, undefined, 13);
    expect(replayCtrl.getState(replayEngine, DEFAULT_PLAY_OPTIONS).musicConfirmed).toBe(false);
    expect(VictoryPresentationController.getPlaybackCount(replayEngine)).toBe(0);

    // 3. Arena match -> 0 formal playback
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const pArena = createStarterProfile(m1Data.gearPool, 'weapon_master');
    pArena.level = 85;
    const arenaEngine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: pArena,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
    });
    const arenaCtrl = new VictoryPresentationController(false);
    arenaEngine.enemies.length = 0;
    arenaEngine.step(createEmptyRawInput());
    expect(arenaEngine.status).toBe('cleared');
    expect(resolveConfirmedVictoryKey(arenaEngine, false)).toBeNull();
    expect(arenaCtrl.getState(arenaEngine, DEFAULT_PLAY_OPTIONS).musicConfirmed).toBe(false);
    expect(VictoryPresentationController.getPlaybackCount(arenaEngine)).toBe(0);

    // 4. Close before async commit: close coordinator completes without waiting for K.O.
    const storage = new DeferredMemoryStorageAdapter();
    const { engine: closingEngine } = buildCrossCase61({ storage });
    storage.deferCommits = true;
    const closeCtrl = new VictoryPresentationController(false);
    stepCrossCaseToKill(closingEngine, closeCtrl, undefined, 13);
    const confirmedCloses: number[] = [];
    const host: CloseHostBridge = {
      isNative: true,
      notifyReady: async () => null,
      confirmClose: async (id) => {
        confirmedCloses.push(id);
        return true;
      },
      onCloseRequested: () => () => {},
      setBeforeUnloadGuard: () => {},
    };
    const bridge: CloseStorageBridge = {
      hasPendingWrites: () => storage.hasPendingWrites(),
      getLastError: () => null,
      flush: async () => {
        storage.flushCommits();
      },
      retry: async () => ({ ok: true }),
    };
    const coord = new CloseCoordinator(host, bridge);
    coord.attach();
    return coord.requestClose(7).then(() => {
      expect(confirmedCloses).toEqual([7]);
      // Close completed even without advancing any K.O. timer!
      expect(VictoryPresentationController.getPlaybackCount(closingEngine)).toBe(0);
    });
  });

  it('handles special victory modes (3 towers + True Awakening trial) only after commit confirmation', () => {
    const modes = [
      {
        name: 'death_tower',
        build: () => {
          const storage = new DeferredMemoryStorageAdapter();
          const saveManager = new DualSlotSaveManager(storage);
          const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
          profile.level = 85;
          const engine = new DungeonRunEngine({
            coreData,
            m1Data,
            profile,
            dungeon: buildDeathTowerFloorDungeon(1),
            difficulty: 'normal',
            seed: 48127,
            saveManager,
            isDeathTower: true,
            towerFloor: 1,
          });
          return { engine, storage };
        },
      },
      {
        name: 'despair_tower',
        build: () => {
          const storage = new DeferredMemoryStorageAdapter();
          const saveManager = new DualSlotSaveManager(storage);
          const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
          profile.level = 85;
          const engine = new DungeonRunEngine({
            coreData,
            m1Data,
            profile,
            dungeon: buildDespairTowerFloorDungeon(1),
            difficulty: 'normal',
            seed: 48127,
            saveManager,
            isDespairTower: true,
            despairFloor: 1,
          });
          return { engine, storage };
        },
      },
      {
        name: 'illusion_tower',
        build: () => {
          const storage = new DeferredMemoryStorageAdapter();
          const saveManager = new DualSlotSaveManager(storage);
          const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
          profile.level = 85;
          const engine = new DungeonRunEngine({
            coreData,
            m1Data,
            profile,
            dungeon: buildIllusionTowerFloorDungeon(1),
            difficulty: 'normal',
            seed: 48127,
            saveManager,
            isIllusionTower: true,
            illusionFloor: 1,
          });
          return { engine, storage };
        },
      },
      {
        name: 'true_awakening_trial',
        build: () => {
          const storage = new DeferredMemoryStorageAdapter();
          const saveManager = new DualSlotSaveManager(storage);
          const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
          profile.level = 85;
          const engine = new DungeonRunEngine({
            coreData,
            m1Data,
            profile,
            dungeon: buildTrueAwakeningTrialDungeon('weapon_master'),
            difficulty: 'normal',
            seed: 48127,
            saveManager,
            isTrueAwakeningTrial: true,
          });
          return { engine, storage };
        },
      },
    ];

    for (const m of modes) {
      const { engine, storage } = m.build();
      storage.deferCommits = true;
      const ctrl = new VictoryPresentationController(false);
      // Put boss right in front of player at 1 HP and kill with normal attack
      for (const enemy of engine.enemies) {
        enemy.x = engine.player.x + 65;
        enemy.y = engine.player.y;
        enemy.hp = 1;
        enemy.aiCooldownTicks = 9999;
      }
      for (let t = 0; t < 25; t++) {
        const input = createEmptyRawInput();
        if (t === 1) input.attack = true;
        const evts = engine.step(input);
        ctrl.ingestEvents(evts, engine);
      }
      // Still waiting for async commit!
      expect(ctrl.getState(engine, DEFAULT_PLAY_OPTIONS).musicConfirmed, m.name).toBe(false);
      expect(VictoryPresentationController.getPlaybackCount(engine), m.name).toBe(0);

      // Flush commit -> plays K.O. ONCE!
      storage.flushCommits();
      const confirmed = ctrl.getState(engine, DEFAULT_PLAY_OPTIONS);
      expect(confirmed.musicConfirmed, m.name).toBe(true);
      expect(confirmed.phase, m.name).toBe('playing');
      expect(VictoryPresentationController.getPlaybackCount(engine), m.name).toBe(1);
    }
  });

  it('1B.2-09: triggers K.O. on DoT boss kills & Anton Raid boss clears, while ignoring Abyss Guardian / elites co-existing in a boss room', () => {
    // 1. Formal Anton Raid boss killed strictly by burn DoT pulse (no attack input on kill tick!)
    const storage = new DeferredMemoryStorageAdapter();
    const sm = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1Data.gearPool, 'elementalist');
    profile.level = 85;
    const antonDungeon = m1Data.dungeons.find((d) => d.region === 'anton_raid')!;
    const antonBossRoom = antonDungeon.rooms.find((r) => r.type === 'boss')!;
    const antonRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: antonDungeon,
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
      isAntonRaid: true,
    });
    antonRun.enterRoom(antonBossRoom.coord, 'west');

    // Inject an Abyss Guardian alongside the Anton Boss to verify guardian death does NOT trigger victory K.O.!
    const guardianDef = m1Data.monsterById.boss_hell_steel_king!;
    const bossEnemy = antonRun.enemies[0]!;
    antonRun.enemies.push({
      ...structuredClone(bossEnemy),
      uid: 99999,
      def: guardianDef,
      hp: 1,
      maxHp: 1,
      aiCooldownTicks: 9999,
      statuses: [
        {
          type: 'bleeding',
          displayName: '出血',
          remainingTicks: 30,
          tickTimer: 1,
          stacks: 1,
          damagePerTick: 500,
          remainingTriggers: 0,
          sourceElem: null,
        },
      ],
    });
    // Keep real boss alive during tick 1 while guardian dies to bleeding
    bossEnemy.hp = 50000;
    bossEnemy.aiCooldownTicks = 9999;

    const ctrl = new VictoryPresentationController(false);
    const evts1 = antonRun.step(createEmptyRawInput());
    ctrl.ingestEvents(evts1, antonRun);
    // Guardian died, boss still alive -> MUST NOT record boss victory candidate or play K.O.!
    expect(evts1.some((e) => e.type === 'enemy_defeated' && e.defeat?.species === 'boss_hell_steel_king')).toBe(true);
    expect(ctrl.getState(antonRun, DEFAULT_PLAY_OPTIONS).phase).toBe('idle');
    expect(ctrl.getState(antonRun, DEFAULT_PLAY_OPTIONS).musicConfirmed).toBe(false);
    expect(VictoryPresentationController.getPlaybackCount(antonRun)).toBe(0);

    // Now finish the real Anton boss via burn DoT pulse (empty input)
    for (const e of antonRun.enemies) {
      e.hp = 1;
      e.statuses.push({
        type: 'burn',
        displayName: '灼烧',
        remainingTicks: 30,
        tickTimer: 1,
        stacks: 1,
        damagePerTick: 999,
        remainingTriggers: 0,
        sourceElem: 'fire',
      });
    }
    const evts2 = antonRun.step(createEmptyRawInput());
    ctrl.ingestEvents(evts2, antonRun);
    expect(antonRun.status).toBe('cleared');
    const finalState = ctrl.getState(antonRun, DEFAULT_PLAY_OPTIONS);
    expect(finalState.phase).toBe('playing');
    expect(finalState.musicConfirmed).toBe(true);
    expect(VictoryPresentationController.getPlaybackCount(antonRun)).toBe(1);
  });
});
