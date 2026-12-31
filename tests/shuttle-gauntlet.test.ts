import { describe, it, expect } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  instantiateGear,
  loadValidatedGameData,
  loadM1CampaignData,
  WALKABLE_X_MIN,
  WALKABLE_Y_MIN,
  WALKABLE_Y_MAX,
  type Facing,
  type ClassId,
} from '../src/core/index';
import { tempestFoot } from '../src/core/tempest';
import { GAUNTLET, gauntletFront } from '../src/core/giantGauntlet';
import { awakeningRecovery } from '../src/render/awakeningRecovery';
const core = loadValidatedGameData(),
  world = loadM1CampaignData();
type Job = 'weapon_master' | 'mechanic';
function dojo(job: Job, facing: Facing = 1, revision:3|4=4) {
  const s = new CombatSimulation(core,3819,36,false,revision);
  s.startAwakeningDrill(job);
  Object.assign(s.player, { x: 640, y: 395, facing });
  Object.assign(s.enemy, { x: 640 + facing * 204, y: 398, hp: 1e9, maxHp: 1e9 });
  return s;
}
function field(job: Job, facing: Facing = 1) {
  const profile = createStarterProfile(world.gearPool);
  profile.jobId = job;
  profile.level = 70;
  profile.awakeningTier = 1;
  profile.materials.colorlessCubes = 100;
  profile.equipped.weapon = instantiateGear(
    world.gearPool.find(
      (g) => g.id === (job === 'weapon_master' ? 'm2_wpn_sky_lightsabre' : 'm2_wpn_behemoth_revolver'),
    )!,
    'trial',
  );
  profile.extendedEquipped = { ...profile.extendedEquipped, weapon: profile.equipped.weapon };
  const s = new DungeonRunEngine({
    profile,
    coreData: core,
    m1Data: world,
    dungeon: world.dungeonById.gf_thunderland,
    difficulty: 'slayer',
    seed: 3819,
  });
  Object.assign(s.player, { x: 640, y: 395, facing });
  for (const e of s.enemies) {
    e.def = { ...e.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0, hurtboxHalfW: 20, hurtboxHalfY: 12 };
    Object.assign(e, { x: 1120, y: 550, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 1000 });
  }
  return s;
}
const cast = () => ({ ...createEmptyRawInput(), quickSlots: { R: true } });
describe('tempest crossings and giant gauntlet', () => {
  it('finishes the pose after a boss clear without advancing combat or applying another hit', () => {
    for (const job of ['weapon_master', 'mechanic'] as const) {
      const s = dojo(job),
        origin = { x: s.player.x, y: s.player.y, z: s.player.z };
      s.step(cast());
      for (let i = 0; i < 44; i++) s.step(createEmptyRawInput());
      const tick = s.tick,
        hp = s.enemy.hp;
      const tail = awakeningRecovery(s.player, { x: s.player.x, y: s.player.y, z: s.player.z }, s.player.skillEffectiveTotalTicks+8);
      expect(tail.pose.state).toBe('idle');
      expect(tail.pose.activeSkill).toBeNull();
      expect(tail.pos).toEqual(origin);
      expect(s.tick).toBe(tick);
      expect(s.enemy.hp).toBe(hp);
      expect(s.player.state).toBe('skill');
    }
  });
  for(const revision of [3,4] as const)for(const face of [1,-1] as Facing[])
    it('follows the world route for facing '+face+' / revision '+revision,()=>{
      const s = dojo('weapon_master', face, revision),
        p = s.player,
        origin = { x: p.x, y: p.y };
      s.step(cast());
      const route = p.tempestRoute!,
        skill = p.activeSkill!;
      expect(route.center).toEqual({ x: s.enemy.x, y: s.enemy.y });
      const beats: number[] = [],
        directions: number[] = [];
      let frozen = 0,
        changes = 0,
        side = 0;
      for (let i = 0; i < (revision===3?165:294); i++) {
        const stop = p.hitstopTicks > 0,
          x = p.x,
          y = p.y,
          raw = p.skillTick;
        for (const e of s.step(createEmptyRawInput()))
          if (e.contact) {
            beats.push(e.hitIndex!);
            directions.push(p.facing);
          }
        if (stop && p.activeSkill) {
          expect([p.x, p.y, p.skillTick]).toEqual([x, y, raw]);
          frozen++;
        }
        expect(Math.hypot(x - p.x, y - p.y)).toBeLessThan(54);
        if (p.activeSkill) {
          const expected = tempestFoot(route, skill, p.skillTick);
          expect(p.x).toBeCloseTo(expected.x, 7);
          expect(p.y).toBeCloseTo(expected.y, 7);
          const next = Math.sign(p.x - route.center.x);
          if (next && side && next !== side) changes++;
          if (next) side = next;
        }
      }
      expect(frozen).toBeGreaterThan(3);
      expect(changes).toBe(6);
      if(revision===3){
        expect(beats).toEqual([0, 1, 2, 3, 4, 5]);
        expect(directions).toEqual([face, -face, face, -face, face, -face]);
      }else{
        expect(beats).toEqual(Array.from({length:26},(_,i)=>i));
        expect(directions).toEqual([face,...Array.from({length:24},(_,i)=>i%8<4?face:-face),face]);
      }
      expect(p.tempestRoute).toBeUndefined();
      expect({ x: p.x, y: p.y }).toEqual(origin);
    });
  it('leaves an escaped target alone, keeps passes in bounds and clears a replaced field', () => {
    const s = dojo('weapon_master');
    s.step(cast());
    const original = { ...s.player.tempestRoute!.center };
    s.enemy.y = 550;
    const damage = s.enemy.hp;
    for (let i = 0; i < 36; i++) s.step(createEmptyRawInput());
    expect(s.player.tempestRoute!.center).toEqual(original);
    expect(s.enemy.hp).toBe(damage);
    s.spawnTarget('dojo_mirror_apc');
    expect(s.player.tempestRoute).toBeUndefined();
    expect(s.player.activeSkill).toBeNull();
    for (const facing of [-1, 1] as Facing[]) {
      const v = field('weapon_master', facing);
      const maxX = v.roomGeometry.walkXMax;
      Object.assign(v.player, { x: facing === 1 ? maxX - 10 : WALKABLE_X_MIN + 10, y: 224 });
      v.step(cast());
      const route = v.player.tempestRoute!;
      expect(route.center.x).toBe(facing === 1 ? maxX : WALKABLE_X_MIN);
      for (let i = 0; i < 100; i++) {
        v.step(createEmptyRawInput());
        expect(v.player.x).toBeGreaterThanOrEqual(WALKABLE_X_MIN);
        expect(v.player.x).toBeLessThanOrEqual(maxX);
        expect(v.player.y).toBeGreaterThanOrEqual(WALKABLE_Y_MIN);
        expect(v.player.y).toBeLessThanOrEqual(WALKABLE_Y_MAX);
      }
    }
  });
  it('registers a second body entering the same crossing late, each only once', () => {
    const s = field('weapon_master'),
      [first, late] = s.enemies;
    first.x = 790;
    first.y = 395;
    const contacts: { uid: number; tick: number }[] = [];
    s.step(cast());
    for (let i = 0; i < 46; i++) {
      if (s.player.skillTick === 17) {
        late.x = s.player.x + 36;
        late.y = s.player.y;
      }
      for (const e of s.step(createEmptyRawInput()))
        if (e.contact && e.hitIndex === 0) contacts.push({ uid: e.targetUid!, tick: s.tick });
    }
    expect(contacts.map((x) => x.uid)).toEqual([first.uid, late.uid]);
    expect(contacts[1].tick).toBeGreaterThan(contacts[0].tick);
  });
  for (const facing of [1, -1] as Facing[])
    it('sweeps the moving knuckles across near and far targets ' + facing, () => {
      const s = field('mechanic', facing),
        p = s.player,
        [near, far, back, aside] = s.enemies;
      for (const [e, dx, dy] of [
        [near, 118, 0],
        [far, 369, 0],
        [back, -135, 0],
        [aside, 260, 112],
      ] as const) {
        e.x = p.x + facing * dx;
        e.y = p.y + dy;
      }
      s.step(cast());
      const skill = p.activeSkill!,
        seen: { uid: number; raw: number }[] = [];
      let downs = 0;
      for (let i = 0; i < 130; i++) {
        const events = s.step(createEmptyRawInput()),
          raw = p.skillTick;
        if (p.activeHitboxes.length && raw >= 40) {
          const box = p.activeHitboxes[0],
            x = facing === 1 ? box.xMax : box.xMin;
          expect((x - p.x) * facing).toBeCloseTo(gauntletFront(skill, raw), 6);
        }
        for (const e of events)
          if (e.contact && e.hitIndex === 1) {
            expect(e.contact.z).toBeCloseTo(
              Math.min(GAUNTLET.height, s.enemies.find((t) => t.uid === e.targetUid)!.def.hurtboxHeight),
              6,
            );
            seen.push({ uid: e.targetUid!, raw });
          } else if (e.type === 'awakening_beat' && e.hitIndex === 1) downs++;
      }
      expect(seen.map((x) => x.uid)).toEqual([near.uid, far.uid]);
      expect(seen[1].raw).toBeGreaterThan(seen[0].raw);
      expect(downs).toBe(1);
      expect(p.x).toBe(640);
      expect(p.gauntletScale).toBeUndefined();
    });
  it('retracts harmlessly and preserves resources and the combined base coefficients', () => {
    for (const job of ['mechanic', 'weapon_master'] as ClassId[]) {
      const skill = core.classPacks[job].skills.find((s) => s.slotKey === 'R')!;
      expect(skill.timeline.hits.reduce((n, h) => n + h.percentValue, 0)).toBe(8800);
      expect(skill.cubeCost).toBe(5);
      expect(skill.cooldownSec).toBe(65);
    }
    const s = dojo('mechanic');
    s.enemy.x = 1170;
    s.enemy.y = 550;
    const hp = s.enemy.hp;
    s.step(cast());
    let beats = 0;
    for (let i = 0; i < 102; i++) {
      if (s.player.skillTick === 51) {
        s.enemy.x = s.player.x + 190;
        s.enemy.y = s.player.y;
      }
      const events = s.step(createEmptyRawInput());
      beats += events.filter((e) => e.type === 'awakening_beat').length;
      expect(events.some((e) => e.contact)).toBe(false);
    }
    expect(beats).toBe(2);
    expect(s.enemy.hp).toBe(hp);
  });
  it('destroys the old pass on a room change without carrying over hits or a lock', () => {
    const s = field('weapon_master');
    s.step(cast());
    for (let i = 0; i < 25; i++) s.step(createEmptyRawInput());
    s.enterRoom(s.currentRoomCoord, 'west', true);
    expect(s.player.tempestRoute).toBeUndefined();
    expect(s.player.activeSkill).toBeNull();
    for (let i = 0; i < 12; i++)
      expect(s.step(createEmptyRawInput()).some((e) => e.type === 'awakening_beat')).toBe(false);
  });
});
