import { describe, expect, it } from 'vitest';
import {
  DungeonRunEngine,
  ThreatQuotaLedger,
  canStartThreat,
  createEmptyRawInput,
  createStarterProfile,
  geometryFor,
  loadM1CampaignData,
  loadValidatedGameData,
  maxThreatSeatsForDifficulty,
} from '@core/index';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

describe('C1 · Offscreen Threat Gating, Windup Cancellation & Unified Threat Quota (v28)', () => {
  it('allows exact viewport edge equality and rejects even 1px protrusion on left/right edges', () => {
    const geom = geometryFor('campaign', 28, { type: 'boss' });
    const vp = geom.logicalViewport(1000); // left=360, right=1640
    expect(vp.left).toBe(360);
    expect(vp.right).toBe(1640);

    // Exact edges allowed
    expect(canStartThreat(vp, { x: 400, halfW: 40 }, geom.worldWidth).allowed).toBe(true);
    expect(canStartThreat(vp, { x: 1600, halfW: 40 }, geom.worldWidth).allowed).toBe(true);

    // 1px outside denied
    const left1 = canStartThreat(vp, { x: 399, halfW: 40 }, geom.worldWidth);
    expect(left1.allowed).toBe(false);
    expect(left1.reason).toBe('offscreen_left');

    const right1 = canStartThreat(vp, { x: 1601, halfW: 40 }, geom.worldWidth);
    expect(right1.allowed).toBe(false);
    expect(right1.reason).toBe('offscreen_right');

    // Half-body protruding denied
    expect(canStartThreat(vp, { x: 1640, halfW: 40 }, geom.worldWidth).allowed).toBe(false);
  });

  it('enforces unified threat quota (2 normal / 3 king) across enemies, affix hazards, and corpse bombs', () => {
    expect(maxThreatSeatsForDifficulty('normal')).toBe(2);
    expect(maxThreatSeatsForDifficulty('master')).toBe(2);
    expect(maxThreatSeatsForDifficulty('king')).toBe(3);
    expect(maxThreatSeatsForDifficulty('slayer')).toBe(3);

    const ledger = new ThreatQuotaLedger();
    ledger.reset(1);
    const vp = { left: 0, right: 1280, width: 1280 };
    const r1 = ledger.tryReserve({ sourceUid: 1, attackCycle: 1, kind: 'enemy_attack', tick: 10, maxSeats: 2, viewport: vp, body: { x: 600, halfW: 32 }, worldWidth: 2000, recordTrace: true });
    const r2 = ledger.tryReserve({ sourceUid: 2, attackCycle: 2, kind: 'corpse_bomb', tick: 10, maxSeats: 2, viewport: vp, body: { x: 700, halfW: 24 }, worldWidth: 2000, recordTrace: true });
    const r3 = ledger.tryReserve({ sourceUid: 3, attackCycle: 3, kind: 'affix_hazard', tick: 10, maxSeats: 2, viewport: vp, body: { x: 800, halfW: 32 }, worldWidth: 2000, recordTrace: true });
    expect(r1.granted).toBe(true);
    expect(r2.granted).toBe(true);
    expect(r3.granted).toBe(false);
    expect(r3.reason).toBe('quota_full');
    expect(ledger.activeCount()).toBe(2);

    // Release bomb -> third threat can now reserve!
    ledger.releaseBySource(2, 'corpse_bomb');
    const r3Retry = ledger.tryReserve({ sourceUid: 3, attackCycle: 4, kind: 'affix_hazard', tick: 11, maxSeats: 2, viewport: vp, body: { x: 800, halfW: 32 }, worldWidth: 2000, recordTrace: true });
    expect(r3Retry.granted).toBe(true);
    expect(ledger.getRecentTraces().length).toBe(4);
  });

  it('cancels enemy windup and releases threat seat when camera scrolls enemy offscreen, requiring fresh telegraph on re-entry', () => {
    const profile = createStarterProfile(world.gearPool, 'weapon_master');
    profile.level = 30;
    const run = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 28,
    });
    const bossCoord = world.dungeonById.lorien_1.rooms.find((r) => r.type === 'boss')!.coord;
    run.enterRoom(bossCoord, 'west', true);
    run.recordThreatTrace = true;
    run.enemies.splice(1);
    const foe = run.enemies[0]!;
    foe.def = { ...foe.def, moveSpeedX: 0, moveSpeedY: 0 };

    // Put player at x=300 (viewport [0, 1280]) and foe at x=1260 (halfW >= 32 -> right edge > 1280 -> OFFSCREEN!)
    run.player.x = 300;
    foe.x = 1280;
    foe.y = run.player.y;
    foe.aiCooldownTicks = 0;
    for (let t = 0; t < 20; t++) {
      run.step(EMPTY);
      expect(foe.aiState).not.toBe('windup');
      expect(foe.aiState).not.toBe('active_attack');
    }

    // Move player closer so foe is inside attack band & fully inside viewport -> windup begins!
    run.player.x = 1180;
    foe.x = 1272;
    foe.aiCooldownTicks = 0;
    let enteredWindup = false;
    for (let t = 0; t < 15; t++) {
      run.step(EMPTY);
      if (foe.aiState === 'windup') {
        enteredWindup = true;
        break;
      }
    }
    expect(enteredWindup).toBe(true);
    expect(run.threatLedger.activeCount()).toBe(1);

    // Pull camera far left so foe leaves viewport mid-windup -> MUST cancel telegraph & free seat!
    run.player.x = 200;
    foe.x = 1600;
    run.step(EMPTY);
    expect(foe.aiState).not.toBe('windup');
    expect(foe.aiState).not.toBe('active_attack');
    expect(run.threatLedger.activeCount()).toBe(0);
  });

  it('suspends offscreen explosive corpse bombs and resets full fuse upon re-entering logical viewport', () => {
    const profile = createStarterProfile(world.gearPool, 'weapon_master');
    profile.level = 50;
    const run = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 28,
    });
    const bossCoord = world.dungeonById.lorien_1.rooms.find((r) => r.type === 'boss')!.coord;
    run.enterRoom(bossCoord, 'west', true);
    run.player.x = 180; // viewport [0, 1280]
    run.explosiveCorpseBombs.push({
      id: 99,
      sourceUid: 999,
      sourceName: '测试怪',
      x: 1750,
      y: 390,
      radiusPx: 90,
      remainingTicks: 30,
      maxTicks: 108,
      playerDamage: 100,
      pushed: false,
      createdTick: -1,
    });
    for (let t = 0; t < 40; t++) run.step(EMPTY);
    // Still alive and reset to full fuse (108 ticks), NEVER detonated offscreen!
    expect(run.explosiveCorpseBombs).toHaveLength(1);
    expect(run.explosiveCorpseBombs[0]!.remainingTicks).toBe(108);
  });
});
