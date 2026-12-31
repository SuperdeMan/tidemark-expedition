import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  SeededPRNG,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
} from '@core/index';
import { METEOR_FLIGHT, TERRANITE, WeaponMeteors, withinMeteor } from '@core/weaponCombat';
import type { CombatEvent } from '@core/types';
import { gearURL, SHARED_WEAPON_ART } from '@render/worldLooks';

const core = loadValidatedGameData(),
  world = loadM1CampaignData();
function battle(id: string, job: 'weapon_master' | 'asura' = 'weapon_master') {
  const profile = createStarterProfile(world.gearPool);
  profile.level = 85;
  profile.jobId = job;
  profile.equipped.weapon = instantiateGear(
    world.gearPool.find((w) => w.id === id)!,
    'test',
  );
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: 71221,
  });
  run.enemies.splice(1);
  run.enemies[0].maxHp = run.enemies[0].hp = 1e10;
  return run;
}
function attack(run: DungeonRunEngine) {
  const target = run.enemies[0];
  Object.assign(target, { x: 518, y: 390, z: 0, vx: 0, vy: 0, vz: 0, invulnTicks: 0, facing: -1 });
  Object.assign(run.player, { x: 480, y: 390, facing: 1, invulnTicks: 3 });
  return run.step({ ...createEmptyRawInput(), attack: run.tick % 2 === 0 });
}
function firstMain(broken: boolean) {
  const run = battle(TERRANITE.id);
  if (broken) run.enemies[0].terraniteBreakUntil = 480;
  for (let i = 0; i < 100; i++) {
    attack(run);
    const n = run.floatingNumbers.find((n) => n.kind === 'yellow' || n.kind === 'crit');
    if (n) return n.value;
  }
  throw Error('No basic hit');
}

describe('handheld weapon behavior', () => {
  it('resolves every equivalent catalog and campaign item to the same asset', () => {
    for (const [a, b] of Object.entries(SHARED_WEAPON_ART)) {
      expect(gearURL(a)).toBe(gearURL(b));
      const versions = [a, b].map(
        (id) => core.weapons.find((w) => w.id === id) ?? world.gearPool.find((w) => w.id === id)!,
      );
      expect(versions[0].weaponSubType).toBe(versions[1].weaponSubType);
      expect(versions[0].rarity).toBe(versions[1].rarity);
      expect(versions[0].levelReq).toBe(versions[1].levelReq);
    }
  });
  it('lands once on the simulated tick, rejects targets outside the lane and clears flights between rooms', () => {
    const rain = new WeaponMeteors(),
      rng = new SeededPRNG(8),
      events: CombatEvent[] = [];
    const target = { x: 200, y: 360, z: 0, hp: 1e6, invulnTicks: 0 };
    rain.roll(1, rng, 15, events, target, 1000, 50, 600, 80);
    rain.step(15 + METEOR_FLIGHT - 1, events, () => {
      throw Error('Too early');
    });
    rain.step(15 + METEOR_FLIGHT, events, (m) => {
      expect(withinMeteor(m, target)).toBe(true);
      expect(withinMeteor(m, { ...target, y: 420 })).toBe(false);
      expect(withinMeteor(m, { ...target, invulnTicks: 1 })).toBe(false);
      return m.damage;
    });
    expect(events.map((e) => [e.type, e.value])).toEqual([
      ['meteor_proc', undefined],
      ['meteor_impact', 420],
    ]);
    rain.roll(1, rng, 35, events, target, 1000, 50, 600, 80);
    rain.clear();
    rain.step(100, events, () => {
      throw Error('Hit after leaving the room');
    });
  });
  it('applies and expires Terra speed, reduces actual defense, and refreshes without stacking', () => {
    const run = battle(TERRANITE.id, 'asura');
    const cast = run.getAvailableSkills().find((s) => s.scalingMode === 'cast_speed')!;
    const castTicks = () => {
      run.actionBuffer.clear();
      run.player.state = 'idle';
      run.player.activeSkill = null;
      run.player.cooldowns = {};
      run.player.mp = run.player.maxMp;
      expect(run.tryStartSkill(cast, false)).toBe(true);
      const ticks = run.player.skillEffectiveTotalTicks;
      run.player.state = 'idle';
      run.player.activeSkill = null;
      return ticks;
    };
    const walk = () => {
      run.actionBuffer.clear();
      run.player.state = 'idle';
      run.player.activeSkill = null;
      run.player.hitstopTicks = 0;
      run.player.x = 440;
      // A fresh tap can start a command. Measure an actual held walking step
      // and make a movement failure explicit instead of comparing two zeros.
      const walkInput = { ...createEmptyRawInput(), right: true };
      for (let n=0;n<5;n++) run.step(walkInput);
      expect(run.player.state).toBe('walk');
      const start=run.player.x;
      run.step(walkInput);
      expect(run.player.x).toBeGreaterThan(start);
      return run.player.x - start;
    };
    const baseCast = castTicks(),
      baseWalk = walk();
    let activations = 0;
    for (let i = 0; i < 6500 && activations < 2; i++)
      if (attack(run).some((e) => e.type === 'terranite_rush')) activations++;
    expect(activations).toBe(2);
    expect(run.player.buffs.filter((b) => b.id === TERRANITE.buff)).toHaveLength(1);
    expect(run.enemies[0].terraniteBreakUntil).toBe(run.tick + TERRANITE.duration);
    expect(walk() / baseWalk).toBeCloseTo(1.17 / 1.05, 5);
    expect(castTicks()).toBeLessThan(baseCast);
    expect(firstMain(true)).toBeGreaterThan(firstMain(false));
    const stop = run.enemies[0].terraniteBreakUntil!;
    while (run.tick < stop) {
      run.player.invulnTicks = 3;
      run.step(createEmptyRawInput());
    }
    expect(run.player.buffs.some((b) => b.id === TERRANITE.buff)).toBe(false);
    expect(walk()).toBeCloseTo(baseWalk);
  });
  it('records an accepted release for replay and restores its remaining duration at a checkpoint', () => {
    const run = battle('m4_savior_lightsabre_85');
    for (let i = 0; i < 900 && run.saviorEnergy < 100; i++) attack(run);
    expect(run.saviorEnergy).toBe(100);
    expect(run.triggerSaviorLiberation()).toBe(true);
    run.step(createEmptyRawInput());
    const restored = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: run.profile,
      dungeon: run.dungeon,
      difficulty: 'normal',
      resumeSnapshot: run.buildRoomSnapshot(),
    });
    expect(restored.saviorLiberationTicks).toBe(1199);
    restored.saviorEnergy = 100;
    restored.saviorLiberationTicks = 0;
    restored.step(decodeInputMask(1 << 20));
    expect(restored.saviorLiberationTicks).toBe(1199);
  });
  it('keeps the active sword until recovery and preserves the original timeline on older tapes', () => {
    const sim = new CombatSimulation(core, 5),
      old = new CombatSimulation(core, 5, 1);
    const basic = core.classPacks.weapon_master.skills[0];
    sim.equipWeapon('unique_wpn_glacier_55');
    expect(sim.tryStartSkill(basic, false)).toBe(true);
    expect(sim.player.activeSkill!.timeline.totalTicks).toBe(34);
    sim.equipWeapon('epic_wpn_elenoire_50');
    expect(sim.weapon.weaponSubType).toBe('zanbato');
    for (let i = 0; i < 85; i++) sim.step(createEmptyRawInput());
    expect(sim.weapon.weaponSubType).toBe('short_sword');
    expect(old.tryStartSkill(basic, false)).toBe(true);
    expect(old.player.activeSkill!.timeline).toBe(basic.timeline);
  });
});
