import { describe, expect, it } from 'vitest';
import {
  DualSlotSaveManager,
  DungeonRunEngine,
  GIANT_BOSS_PROFILES,
  MemoryStorageAdapter,
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WORLD_WIDTH,
  createDefaultAccountState,
  createEmptyRawInput,
  createStarterProfile,
  geometryFor,
  getGiantBossProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  resolveNeighborCoord,
} from '@core/index';
import { PARALLAX_FACTORS, RoomCameraController } from '@render/roomCamera';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

describe('C1 · Variable Room Geometry, Doors, Backtracking, Reload & Parallax (v28)', () => {
  it('returns exact immutable geometry for fixed (1280), wide normal (1400), and wide boss (2000) rooms', () => {
    const fixed = geometryFor('campaign', 27, { type: 'boss' });
    expect(fixed.worldWidth).toBe(1280);
    expect(fixed.walkXMax).toBe(1224);
    expect(fixed.maxCameraLeft).toBe(0);
    expect(fixed.doors.east.x).toBe(1206);
    expect(fixed.doors.north.x).toBe(640);
    expect(fixed.entryPoints.east.x).toBe(1135);

    const wideNormal = geometryFor('campaign', 28, { type: 'normal' });
    expect(wideNormal.worldWidth).toBe(1400);
    expect(wideNormal.walkXMin).toBe(56);
    expect(wideNormal.walkXMax).toBe(1344);
    expect(wideNormal.maxCameraLeft).toBe(120);
    expect(wideNormal.doors.west.x).toBe(74);
    expect(wideNormal.doors.east.x).toBe(1326);
    expect(wideNormal.doors.north.x).toBe(700);
    expect(wideNormal.entryPoints.west.x).toBe(145);
    expect(wideNormal.entryPoints.east.x).toBe(1255);

    const wideBoss = geometryFor('campaign', 28, { type: 'boss' });
    expect(wideBoss.worldWidth).toBe(2000);
    expect(wideBoss.walkXMax).toBe(1944);
    expect(wideBoss.maxCameraLeft).toBe(720);
    expect(wideBoss.doors.east.x).toBe(1926);
    expect(wideBoss.doors.north.x).toBe(1000);
    expect(wideBoss.entryPoints.east.x).toBe(1855);

    // Arena, towers, trials, Albert, dojo stay strictly 1280 even under v28!
    for (const fixedMode of ['arena', 'tower', 'trial', 'albert', 'dojo', 'duel'] as const) {
      expect(geometryFor(fixedMode, 28, { type: 'boss' }).worldWidth).toBe(1280);
    }
  });

  it('walks past legacy x=1224 in Lorien v28, crosses east/west doors, reloads checkpoint cleanly, and enters 2000px boss room', () => {
    const storage = new MemoryStorageAdapter();
    const sm = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(world.gearPool, 'weapon_master');
    profile.level = 20;
    sm.saveProfile(profile);
    sm.saveAccount(createDefaultAccountState(profile));

    const lorien = world.dungeonById.lorien_1;
    const run = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: lorien,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 28,
      saveManager: sm,
    });
    expect(run.roomGeometry.worldWidth).toBe(1400);
    expect(run.currentRoomCoord).toBe('0_0');

    // Clear 0_0 and walk past x=1224 into east door at x=1326
    run.enemies.splice(0);
    run.step(EMPTY);
    let crossedLegacyWall = false;
    for (let t = 0; t < 420 && run.currentRoomCoord === '0_0'; t++) {
      run.step({ ...EMPTY, right: true });
      if (run.player.x > WALKABLE_X_MAX + 10) crossedLegacyWall = true;
    }
    expect(crossedLegacyWall).toBe(true);
    expect(run.currentRoomCoord).toBe('1_0');
    expect(run.roomGeometry.worldWidth).toBe(1400);
    expect(run.player.x).toBe(145);

    // Walk back west to 0_0 and verify checkpoint reloads cleanly into wide room
    run.enemies.splice(0);
    run.step(EMPTY);
    for (let t = 0; t < 160 && run.currentRoomCoord === '1_0'; t++) {
      run.step({ ...EMPTY, left: true });
    }
    expect(run.currentRoomCoord).toBe('0_0');
    expect(run.player.x).toBe(1255); // Entered from east in 1400px room!

    const ckpt = sm.loadRoomCheckpoint(profile.characterId).data!;
    expect(ckpt).not.toBeNull();
    expect(ckpt.weaponRules).toBe(28);
    expect(ckpt.currentRoomCoord).toBe('0_0');

    const resumed = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: lorien,
      difficulty: 'normal',
      seed: 80523,
      saveManager: sm,
      resumeSnapshot: ckpt,
    });
    expect(resumed.weaponRules).toBe(28);
    expect(resumed.roomGeometry.worldWidth).toBe(1400);

    // Enter boss room and verify 2000px geometry & camera scroll past x=1800
    const bossCoord = lorien.rooms.find((r) => r.type === 'boss')!.coord;
    resumed.enterRoom(bossCoord, 'west', true);
    expect(resumed.roomGeometry.worldWidth).toBe(2000);
    expect(resumed.roomGeometry.walkXMax).toBe(1944);
    resumed.player.x = 1880;
    resumed.refreshLogicalViewport();
    expect(resumed.logicalViewport.left).toBe(720);
    expect(resumed.logicalViewport.right).toBe(2000);
  });

  it('audits all 84 dungeons and 301 rooms for valid 4-way doors, safe entry coordinates, and back-doors under v28', async () => {
    const { campaignLayout } = await import('@core/sideRoutes');
    let totalRooms = 0;
    for (const map of world.dungeons) {
      const d = campaignLayout(map, 28);
      for (const room of d.rooms) {
        totalRooms += 1;
        const g = geometryFor('campaign', 28, room);
        expect(g.worldWidth).toBe(room.type === 'boss' ? 2000 : 1400);
        for (const dir of room.doors) {
          const z = g.doors[dir];
          expect(z.x).toBeGreaterThanOrEqual(WALKABLE_X_MIN);
          expect(z.x).toBeLessThanOrEqual(g.walkXMax);
          const nextCoord = resolveNeighborCoord(room.coord, dir);
          const nextRoom = d.rooms.find((r) => r.coord === nextCoord);
          expect(nextRoom, `${d.id}/${room.coord} -> ${dir} (${nextCoord})`).toBeDefined();
          const opp = dir === 'east' ? 'west' : dir === 'west' ? 'east' : dir === 'north' ? 'south' : 'north';
          expect(nextRoom!.doors, `return door ${d.id}/${nextCoord}`).toContain(opp);
          const ep = g.entryPoints[dir];
          expect(ep.x).toBeGreaterThanOrEqual(g.walkXMin);
          expect(ep.x).toBeLessThanOrEqual(g.walkXMax);
        }
      }
    }
    expect(world.dungeons).toHaveLength(84);
    expect(totalRooms).toBe(301);
  });

  it('keeps concurrent 1280 (v27) and 2000 (v28) engines isolated with bit-exact v27 state hashes regardless of order', () => {
    const runV27 = () => {
      const p = createStarterProfile(world.gearPool, 'weapon_master');
      p.level = 20;
      const r = new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        weaponRules: 27,
      });
      for (let t = 0; t < 40; t++) r.step({ ...EMPTY, right: true, attack: t % 6 === 0 });
      return r.computeArenaStateHash();
    };
    const hBefore = runV27();
    const p28 = createStarterProfile(world.gearPool, 'weapon_master');
    p28.level = 20;
    const r28 = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: p28,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 28,
    });
    r28.enterRoom(world.dungeonById.lorien_1.rooms.find((x) => x.type === 'boss')!.coord, 'west', true);
    expect(r28.roomGeometry.worldWidth).toBe(2000);
    for (let t = 0; t < 40; t++) r28.step({ ...EMPTY, right: true });
    const hAfter = runV27();
    expect(hAfter).toBe(hBefore);
  });

  it('projects parallax coverage, pointer inverse coordinates, giant boss readability, and generation-safe door transitions', () => {
    const bossGeom = geometryFor('campaign', 28, { type: 'boss' });
    expect(RoomCameraController.requiredParallaxWidth(2000, PARALLAX_FACTORS.far, 32)).toBeGreaterThanOrEqual(1280 + 0.2 * 720 + 64);
    expect(RoomCameraController.requiredParallaxWidth(2000, PARALLAX_FACTORS.mid, 32)).toBeGreaterThanOrEqual(1280 + 0.55 * 720 + 64);

    const cam = new RoomCameraController();
    cam.bindRoom(bossGeom, 1900);
    const offsets = cam.getLayerOffsets();
    expect(offsets.logicalLeft).toBe(720);
    expect(offsets.worldOffsetX).toBe(-720);

    // Roundtrip world -> screen -> client -> screenToWorld on 1920x1080 canvas
    const screenPt = cam.worldToScreen(1820, 400);
    expect(screenPt.x).toBe(1100);
    const rect = { left: 0, top: 0, width: 1920, height: 1080 };
    const worldPt = cam.screenToWorld(rect, (screenPt.x / WORLD_WIDTH) * 1920, (screenPt.y / 720) * 1080);
    expect(worldPt.x).toBeCloseTo(1820, 1);
    expect(worldPt.y).toBeCloseTo(400, 1);

    // Stale async door load discarded safely!
    const g1 = cam.beginDoorTransition();
    const g2 = cam.beginDoorTransition();
    expect(cam.markDoorLoaded(g1)).toBe(false);
    expect(cam.markDoorLoaded(g2)).toBe(true);

    // Giant boss readability profiles
    expect(GIANT_BOSS_PROFILES).toHaveLength(3);
    expect(getGiantBossProfile('snow_skasa_lair', '3_0')?.scaleMult).toBeGreaterThanOrEqual(2.5);
    expect(getGiantBossProfile('beh_second_spine', '3_0')?.scaleMult).toBeGreaterThanOrEqual(2.5);
    expect(getGiantBossProfile('anton_heart', '1_0')?.scaleMult).toBeGreaterThanOrEqual(2.5);
  });
});
