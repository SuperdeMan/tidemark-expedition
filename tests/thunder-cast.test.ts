import { describe, expect, it } from 'vitest';
import {
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  type ActiveStatusInstance,
  type CombatEvent,
  type RawInputState,
  type WeaponRules,
} from '../src/core/index';
import { THUNDER_CAST, thunderColumn, thunderHits } from '../src/core/thunderCast';
import { enemyPose } from '../src/render/enemyMotion';

const coreData = loadValidatedGameData(),
  world = loadM1CampaignData();
function encounter(distance = 220, assist = false, rules: WeaponRules = 6, count = 1) {
  const dungeon = world.dungeonById.gf_thunderland;
  const room = dungeon.rooms.find((r) => r.type === 'boss')!;
  const profile = createStarterProfile(world.gearPool);
  profile.level = 9;
  profile.assistMode = assist;
  const s = new DungeonRunEngine({
    coreData,
    m1Data: world,
    profile,
    seed: 4319,
    difficulty: 'normal',
    weaponRules: rules,
    dungeon: { ...dungeon, rooms: [{ ...room, spawns: [dungeon.bossId + ':' + count] }, dungeon.rooms[0]] },
  });
  const e = s.enemies[0],
    events: CombatEvent[] = [];
  Object.assign(e, { x: 700, y: 375 });
  Object.assign(s.player, { x: 700 - distance, y: 375, facing: 1 });
  const step = (input: Partial<RawInputState> = {}) => {
    const out = s.step({ ...createEmptyRawInput(), ...input });
    events.push(...out);
    return out;
  };
  const until = (test: () => boolean, limit = 230) => {
    for (let i = 0; !test() && i < limit; i++) step();
    expect(test()).toBe(true);
  };
  const warning = () => s.telegraphs.find((t) => t.id === e.uid);
  return { s, e, events, step, until, warning };
}
const hardStatus = (type: 'burn' | 'freeze'): ActiveStatusInstance => ({
  type,
  displayName: type,
  remainingTicks: 85,
  tickTimer: 1,
  stacks: 1,
  damagePerTick: 4,
  remainingTriggers: 0,
  sourceElem: null,
});
describe('storm conductor in the campaign engine', () => {
  it.each([false, true])('tracks, locks to world space and strikes once, assist=%s', (assist) => {
    const { s, e, events, step, until, warning } = encounter(300, assist);
    until(() => !!warning());
    const first = s.tick;
    expect(enemyPose(e, s.tick, 30, warning())).toBe('windup');
    const origin = e.x;
    for (let i = 0; i < THUNDER_CAST.trackingTicks; i++) {
      step({ right: true });
      expect(warning()?.x).toBeCloseTo(s.player.x, 8);
    }
    const mark = warning()!;
    expect(mark.lightningPhase).toBe('locked');
    expect(enemyPose(e, s.tick, 30, mark)).toBe('loaded');
    expect(e.x).toBe(origin);
    let hitboxFrames = 0;
    for (let i = 0; i < THUNDER_CAST.lockedTicks + (assist ? 15 : 0) + 14; i++) {
      step({ down: true });
      if (e.activeHitboxes.length) hitboxFrames++;
      if (warning()) {
        expect(warning()?.x).toBe(mark.x);
        expect(warning()?.y).toBe(mark.y);
      }
    }
    const strikes = events.filter((ev) => ev.type === 'thunder_strike');
    expect(strikes).toHaveLength(1);
    expect(strikes[0]).toMatchObject({ x: mark.x, y: mark.y, playerHit: false });
    expect(strikes[0].tick - first).toBe(67 + (assist ? 15 : 0));
    expect(hitboxFrames).toBe(1);
    expect(events.filter((ev) => ev.type === 'thunder_locked')).toHaveLength(1);
    expect(s.hitsTaken).toBe(0);
  });
  it('can hit a stationary player in the air, with no later tick of damage', () => {
    const { s, events, step, until } = encounter();
    until(() => !!events.find((e) => e.type === 'thunder_locked'));
    for (let i = 0; i < 23; i++) step();
    step({ jump: true });
    until(() => events.some((e) => e.type === 'thunder_strike'));
    expect(s.player.z).toBeGreaterThan(0);
    expect(events.find((e) => e.type === 'thunder_strike')?.playerHit).toBe(true);
    for (let i = 0; i < 20; i++) step();
    expect(s.hitsTaken).toBe(1);
  });
  it('uses the projected ellipse against the player hurtbox, including tangency and depth', () => {
    const cast = { x: 300, y: 400, locked: true, hpAfterStatuses: 120 };
    const box = thunderColumn(cast);
    const point = (x: number, y: number, z = 0) => ({
      xMin: x,
      xMax: x + 20,
      yMin: y,
      yMax: y + 16,
      zMin: z,
      zMax: z + 96,
    });
    expect(thunderHits(cast, box, point(box.xMax, 400))).toBe(true);
    expect(thunderHits(cast, box, point(box.xMax - 1, box.yMax - 1))).toBe(false);
    expect(thunderHits(cast, box, point(300, 400, 721))).toBe(false);
  });
  it('preserves lethal thunder ellipse geometry after lock release and never falsely kills in the rectangle corner', () => {
    const corner = encounter(220, false, 25);
    corner.until(() => !!corner.events.find((ev) => ev.type === 'thunder_locked'));
    const lock = corner.warning()!;
    // Move player into the outer corner of the bounding rectangle (outside ellipse) at 1 HP
    corner.s.player.hp = 1;
    corner.s.player.x = lock.x + THUNDER_CAST.halfW + 18;
    corner.s.player.y = lock.y + THUNDER_CAST.halfY + 12;
    corner.until(() => corner.events.some((ev) => ev.type === 'thunder_strike'));
    expect(corner.s.status).toBe('playing');
    expect(corner.s.deathRecap).toBeNull();

    // Now stand inside the locked ellipse at 1 HP -> fatal strike captures ellipse before thunderCast clears
    const lethal = encounter(220, false, 25);
    lethal.until(() => !!lethal.events.find((ev) => ev.type === 'thunder_locked'));
    const lethalLock = lethal.warning()!;
    lethal.s.player.hp = 1;
    lethal.s.player.x = lethalLock.x;
    lethal.s.player.y = lethalLock.y;
    lethal.until(() => lethal.s.status === 'player_dead' || lethal.events.some((ev) => ev.type === 'thunder_strike'));
    expect(lethal.s.status).toBe('player_dead');
    expect(lethal.e.thunderCast).toBeUndefined();
    expect(lethal.s.deathRecap?.geometry).toMatchObject({
      shape: 'ellipse',
      ellipse: {
        cx: lethalLock.x,
        cy: lethalLock.y,
        rx: THUNDER_CAST.halfW,
        ry: THUNDER_CAST.halfY,
      },
    });
  });
  it.each(['tracking', 'locked'] as const)('cancels a fortified cast on a real hit while %s', (phase) => {
    const { s, e, events, step, until, warning } = encounter(47);
    e.affixes = ['fortified'];
    until(() => warning()?.lightningPhase === phase);
    step({ attack: true });
    until(() => events.some((ev) => ev.type === 'thunder_interrupted'));
    const interrupt = events.filter((ev) => ev.type === 'thunder_interrupted');
    expect(interrupt).toHaveLength(1);
    expect(events.some((ev) => ev.contact && ev.tick === interrupt[0].tick && ev.targetUid === e.uid)).toBe(
      true,
    );
    expect(warning()).toBeUndefined();
    expect(e.thunderCast).toBeUndefined();
    expect(enemyPose(e, s.tick, 30)).toBe('stagger');
    for (let i = 0; i < 75; i++) step();
    expect(events.some((ev) => ev.type === 'thunder_strike')).toBe(false);
    until(() => !!warning());
    expect(warning()?.lightningPhase).toBe('tracking');
  });
  it('does not confuse a miss, invulnerability, or existing burn ticks with interruption', () => {
    const { s, e, events, step, until } = encounter(250);
    until(() => !!e.thunderCast);
    const hp = e.hp;
    e.statuses.push(hardStatus('burn'));
    step({ attack: true });
    until(() => !!e.thunderCast?.locked);
    s.player.x = e.x - 48;
    e.invulnTicks = 18;
    step({ attack: true });
    until(() => events.some((ev) => ev.type === 'thunder_strike'));
    expect(e.hp).toBeLessThan(hp);
    expect(events.some((ev) => ev.type === 'thunder_interrupted' || ev.contact)).toBe(false);
  });
  it('drops a cast on hard control, lethal contact or room transition', () => {
    for (const reason of ['freeze', 'death', 'door']) {
      const { s, e, events, step, until, warning } = encounter(47);
      until(() => !!e.thunderCast?.locked);
      if (reason === 'door') s.enterRoom('0_1', 'west');
      else if (reason === 'freeze') e.statuses.push(hardStatus('freeze'));
      else {
        e.hp = 1;
        e.thunderCast!.hpAfterStatuses = 1;
        step({ attack: true });
      }
      for (let i = 0; i < 75; i++) step();
      expect(warning()).toBeUndefined();
      expect(events.some((ev) => ev.type === 'thunder_strike')).toBe(false);
      expect(events.filter((ev) => ev.type === 'thunder_interrupted')).toHaveLength(
        reason === 'door' ? 0 : 1,
      );
      if (reason === 'death') expect(events.filter((ev) => ev.type === 'enemy_defeated')).toHaveLength(1);
    }
  });
  it('holds time while paused and keeps simultaneous casters independent', () => {
    const { s, e, events, step, until } = encounter(47, false, 6, 2),
      other = s.enemies[1];
    Object.assign(other, { x: 905, y: 390, aiCooldownTicks: 3 });
    until(() => !!e.thunderCast && !!other.thunderCast);
    expect(new Set(s.telegraphs.map((t) => t.id)).size).toBe(2);
    const before = JSON.stringify(s.telegraphs);
    s.paused = true;
    for (let i = 0; i < 100; i++) step({ right: true });
    expect(JSON.stringify(s.telegraphs)).toBe(before);
    s.paused = false;
    step({ attack: true });
    until(() => events.some((ev) => ev.type === 'thunder_strike'));
    expect(events.filter((ev) => ev.type === 'thunder_interrupted').map((ev) => ev.targetUid)).toEqual([
      e.uid,
    ]);
    expect(events.filter((ev) => ev.type === 'thunder_strike').map((ev) => ev.targetUid)).toEqual([
      other.uid,
    ]);
  });
  it('keeps earlier replay rules on the original melee attack', () => {
    const { e, events, until, warning } = encounter(92, false, 5);
    until(() => !!warning());
    expect(warning()?.shape).toBe('rect');
    expect(e.thunderCast).toBeUndefined();
    until(() => e.activeHitboxes.length > 0);
    expect(events.some((ev) => ev.type.startsWith('thunder_'))).toBe(false);
  });
});
