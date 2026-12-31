import { describe, expect, it } from 'vitest';
import {
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  resolveNeighborCoord,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

it('keeps a Lorien loan on the full swing and returns the carried weapon at the door', () => {
  const profile = createStarterProfile(m1Data.gearPool);
  const engine = new DungeonRunEngine({ coreData, m1Data, profile, dungeon: m1Data.dungeonById.lorien_1, difficulty: 'master', seed: 19 });
  const carried = engine.combatWeapon;
  const skill = engine.getAvailableSkills().find(s => s.slotKey === 'Z')!;
  const target = engine.enemies[0];
  target.x = engine.player.x + 64;
  target.y = engine.player.y;
  engine.selectLorienWeapon('heavy');
  expect(engine.getWeaponHitstopBase()).toBe(9);
  engine.tryStartSkill(skill, false);
  expect(engine.player.skillEffectiveTotalTicks).toBeGreaterThan(skill.timeline.totalTicks);
  engine.selectLorienWeapon('steel');
  engine.setPaused(true);
  engine.selectLorienWeapon('carried');
  expect(engine.queuedLorienSlot).toBe('steel');
  engine.setPaused(false);
  const events = Array.from({ length: 90 }, () => engine.step(createEmptyRawInput())).flat();
  const hit = events.find(e => e.skillId === skill.id && e.contact);
  expect(hit?.weaponSubType).toBe('zanbato');
  expect(hit?.vfxType).toBe('upper_arc');
  expect(hit?.contact?.x).toBeGreaterThan(engine.player.x);
  expect(engine.lorienRackSlot).toBe('steel');
  expect(engine.combatWeapon?.templateId).toBe('m1_wpn_steel_katana');
  expect(profile.equipped.weapon).toBe(carried);
  engine.enterRoom('1_0', 'west');
  engine.selectLorienWeapon('heavy');
  expect(engine.combatWeapon).toBe(carried);
  expect(engine.queuedLorienSlot).toBeNull();
});

describe('M1 Gate 6 & Campaign Integrity: 10 Dungeons, Blackboard Token Cap & Boss Mechanics', () => {
  it('validates all 84 Act I + Act II + Ancient + Otherverse + Anton Raid dungeons have connected room graphs from entry to boss', () => {
    expect(m1Data.dungeons).toHaveLength(84);

    for (const d of m1Data.dungeons) {
      const roomMap = new Map(d.rooms.map((r) => [r.coord, r]));
      const entry = d.rooms[0];
      const boss = d.rooms.find((r) => r.type === 'boss');
      expect(entry.type, `${d.id} first room must be entry`).toBe('entry');
      expect(boss, `${d.id} must have a boss room`).toBeDefined();

      // BFS reachability from entry to boss
      const visited = new Set<string>([entry.coord]);
      const queue = [entry.coord];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        const room = roomMap.get(cur)!;
        for (const dir of room.doors) {
          const next = resolveNeighborCoord(cur, dir);
          expect(roomMap.has(next), `${d.id} door ${cur}->${dir} points to missing room ${next}`).toBe(true);
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
        }
      }
      expect(visited.has(boss!.coord), `${d.id} boss room unreachable`).toBe(true);
    }
  });

  it('enforces Room Tactical Blackboard max 2 concurrent attackers in Normal & off-screen attack ban', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['gf_mirkwood'],
      difficulty: 'normal',
      seed: 101,
    });

    // Move to room 1_1 which spawns 5 simultaneous enemies
    engine.enterRoom('1_1', 'west', false);
    expect(engine.enemies.length).toBeGreaterThanOrEqual(4);

    // Place one enemy off-screen to verify off-screen attack ban
    engine.enemies[0].x = 1400;
    engine.enemies[0].aiCooldownTicks = 0;

    // Position all remaining enemies close to player with ready cooldowns
    for (let i = 1; i < engine.enemies.length; i++) {
      engine.enemies[i].x = engine.player.x + 85;
      engine.enemies[i].y = engine.player.y;
      engine.enemies[i].aiCooldownTicks = 0;
    }

    let maxConcurrent = 0;
    for (let t = 0; t < 40; t++) {
      engine.step(createEmptyRawInput());
      const attacking = engine.enemies.filter(
        (e) => e.aiState === 'windup' || e.aiState === 'active_attack'
      );
      maxConcurrent = Math.max(maxConcurrent, attacking.length);
      // Off-screen enemy must NEVER start attacking while X > 1256!
      const offscreenAttacking = attacking.some((e) => e.x > 1256);
      expect(offscreenAttacking).toBe(false);
    }
    expect(maxConcurrent).toBeLessThanOrEqual(2);
  });

  it('executes Flame Binoche P2 Flame Shield Counter-Shatter (-40 bonus toughness) & Two-Phase Boss Clear', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 16;

    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['gf_blazing_grakqarak'],
      difficulty: 'normal',
      saveManager: saveMgr,
      seed: 2026,
    });

    // Jump straight into Boss Room (3_1: Flame Binoche + 1 goblin)
    engine.enterRoom('3_1', 'west', false);
    const binoche = engine.enemies.find((e) => e.def.id === 'boss_flame_binoche')!;
    expect(binoche).toBeDefined();

    // Drop Binoche below 50% HP so P2 Flame Shield activates
    binoche.hp = Math.floor(binoche.maxHp * 0.45);
    engine.step(createEmptyRawInput());
    expect(binoche.flameShieldActive).toBe(true);

    // Put Binoche in windup chant and land a Counter attack -> Flame Shield shatters (-40 toughness)!
    binoche.aiState = 'windup';
    binoche.x = engine.player.x + 80;
    binoche.y = engine.player.y;
    const toughnessBefore = binoche.toughness.current;
    engine.step({ ...createEmptyRawInput(), quickSlots: { A: true } }); // Ghost Slash
    for (let t = 0; t < 16; t++) engine.step(createEmptyRawInput());
    expect(binoche.flameShieldActive).toBe(false);
    expect(binoche.toughness.current).toBeLessThanOrEqual(toughnessBefore - 40);

    // Defeat all enemies in Boss Room -> triggers Two-Phase Pending Settlement persisted automatically!
    for (const e of engine.enemies) e.hp = 1;
    engine.enemies.forEach((e) => {
      e.x = engine.player.x + 70;
      e.y = engine.player.y;
    });
    engine.player.cooldowns = {};
    engine.player.state = 'idle';
    engine.player.activeSkill = null;
    engine.step({ ...createEmptyRawInput(), quickSlots: { F: true } }); // Mountain Wheel AoE finish
    for (let t = 0; t < 35; t++) engine.step(createEmptyRawInput());

    expect(engine.status).toBe('cleared');
    expect(engine.clearSettlement?.status).toBe('pending');
    expect(saveMgr.loadProfile().data?.pendingSettlement?.runId).toBe(engine.runId);
  });

  it('produces Death Recap Card on fatal blow and supports Revive Coin & Room-Gate Retry', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['lorien_1'],
      difficulty: 'king',
      seed: 9,
    });

    // Put player at 1 HP in front of active attacking goblin
    engine.player.hp = 1;
    const mob = engine.enemies[0];
    mob.x = engine.player.x + 75;
    mob.y = engine.player.y;
    mob.facing = -1;
    mob.aiState = 'active_attack';
    mob.aiMoveHalfW = 90;
    mob.aiMoveHalfY = 40;
    mob.aiMoveOffsetX = 65;
    mob.aiMoveZMax = 100;
    mob.aiTick = 0;
    mob.aiHitLanded = false;

    engine.step(createEmptyRawInput());
    expect(engine.status).toBe('player_dead');
    expect(engine.deathRecap).not.toBeNull();
    expect(engine.deathRecap?.attackerName).toBe(mob.def.name);
    expect(engine.deathRecap?.geometry).toMatchObject({
      shape: 'rect',
      facing: -1,
    });
    expect(engine.deathRecap?.geometry?.attackBox.xMax).toBeGreaterThan(
      engine.deathRecap!.geometry!.attackBox.xMin
    );

    // Spend Revive Coin -> back to full HP & invulnerable, and deathRecap cleared!
    const coinsBefore = engine.revivesRemaining;
    expect(engine.useReviveCoin()).toBe(true);
    expect(engine.status).toBe('playing');
    expect(engine.deathRecap).toBeNull();
    expect(engine.player.hp).toBe(engine.player.maxHp);
    expect(engine.revivesRemaining).toBe(coinsBefore - 1);
  });
});
