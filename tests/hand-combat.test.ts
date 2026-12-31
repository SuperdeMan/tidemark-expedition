import { describe, it, expect } from 'vitest';
import { CombatSimulation, createEmptyRawInput, loadValidatedGameData } from '@core/index';
import { handCases, handProbe } from '../scripts/qa/hand-probes';
import { firesHeldGun } from '@core/handCombat';

describe('weapon handling in dojo and campaign', () => {
  it('cancels a queued pair change and does not transfer a device into a fresh practice target',()=>{
    const sim=new CombatSimulation(loadValidatedGameData(),11);
    sim.startHandDrill('pistols');sim.step({...createEmptyRawInput(),attack:true});
    sim.cycleDrillWeapon();expect(sim.queuedWeapon?.weaponSubType).toBe('auto_gun');
    sim.cycleDrillWeapon();expect(sim.queuedWeapon).toBeNull();
    sim.startHandDrill('pistols');
    const deploy=createEmptyRawInput();deploy.quickSlots.A=true;sim.step(deploy);
    expect(sim.runners).toHaveLength(1);
    const remaining=sim.runners[0].remainingTicks;
    sim.setPaused(true,'test');sim.step(createEmptyRawInput());expect(sim.runners[0].remainingTicks).toBe(remaining);
    sim.spawnTarget('dojo_mirror_apc');expect(sim.runners).toHaveLength(0);
  });
  for (const [i, w] of handCases.entries()) {
    it('uses the same ' + w.sub + ' beats and boxes in both directions and both engines', () => {
      const stages = [[0], [0, 1, 2], [0, 1], [0]][i],
        gun = i < 2;
      const dojo = handProbe('dojo', w),
        campaign = handProbe('campaign', w, { facing: -1 });
      expect(dojo.hits.map((h) => h.stage)).toEqual(stages);
      expect(campaign.hits.map((h) => h.stage)).toEqual(stages);
      expect(campaign.effective).toBe(dojo.effective);
      expect(campaign.boxes).toEqual(dojo.boxes);
      expect(dojo.shots.map((e) => e.stage)).toEqual(gun ? stages : []);
      for (const mode of ['dojo', 'campaign'] as const) {
        const miss = handProbe(mode, w, { lane: 125 });
        expect(miss.hits).toEqual([]);
        expect(miss.shots.map((e) => e.stage)).toEqual(gun ? stages : []);
      }
      for (const h of [...dojo.hits, ...campaign.hits]) {
        if (gun) expect(h.attackerStop).toBe(0);
        else expect(h.attackerStop).toBeGreaterThan(0);
      }
    });
  }
  it('fires one burst at a crowd and does not skip beats at the speed cap', () => {
    const c = handProbe('campaign', handCases[1], { crowd: true, haste: 150 });
    expect(c.shots.map((e) => e.stage)).toEqual([0, 1, 2]);
    expect(c.hits.map((e) => e.stage)).toEqual([0, 0, 1, 1, 2, 2]);
  });
  it('distinguishes reach, close combat weight, and the two crushing-fist variants', () => {
    expect(handProbe('campaign', handCases[0], { distance: 350 }).hits).toHaveLength(1);
    expect(handProbe('campaign', handCases[1], { distance: 350 }).hits).toHaveLength(0);
    expect(handProbe('campaign', handCases[2], { distance: 113 }).hits).toHaveLength(0);
    expect(handProbe('campaign', handCases[3], { distance: 113 }).hits).toHaveLength(1);
    const light = handProbe('dojo', handCases[2], { slot: 'A' }),
      heavy = handProbe('campaign', handCases[3], { slot: 'A' });
    expect(heavy.hits[0].raw).toBeGreaterThan(light.hits[0].raw);
    expect(heavy.hits[0].attackerStop).toBeGreaterThan(light.hits[0].attackerStop);
    expect(heavy.hits[0].poise).toBeGreaterThan(light.hits[0].poise);
  });
  it('queues a switch through the entire burst, and ignores swap while paused', () => {
    const sim = new CombatSimulation(loadValidatedGameData(), 42);
    sim.startHandDrill('pistols');
    const target = sim.enemy;
    expect(sim.cycleDrillWeapon()).toBe(true);
    sim.step({ ...createEmptyRawInput(), attack: true });
    expect(sim.player.activeSkill).toBeTruthy();
    sim.cycleDrillWeapon();
    const stages: number[] = [];
    for (let t = 0; t < 80; t++) {
      const events = sim.step(createEmptyRawInput());
      stages.push(...events.filter((e) => e.type === 'weapon_discharge').map((e) => e.hitIndex!));
    }
    expect(stages).toEqual([0, 1, 2]);
    expect(sim.enemy).toBe(target);
    expect(sim.weapon.weaponSubType).toBe('revolver');
    sim.setPaused(true, 'test');
    expect(sim.cycleDrillWeapon()).toBe(false);
  });
  it('keeps the device deployment and historical single-contact rules', () => {
    for (const mode of ['dojo', 'campaign'] as const) {
      const robot = handProbe(mode, handCases[1], { slot: 'A', distance: 230 });
      expect(robot.shots).toHaveLength(0);
      expect(robot.maxRobots).toBeGreaterThan(0);
      expect(robot.hits).toHaveLength(0);
      expect(robot.devices.map((e) => e.type)).toEqual(['runner_deployed', 'runner_burst']);
      expect(robot.devices[1].damage).toBeGreaterThan(0);
    }
    const skill = loadValidatedGameData().classPacks.mechanic.skills.find((s) => s.slotKey === 'A')!;
    expect(firesHeldGun(skill)).toBe(false);
    const old = handProbe('dojo', handCases[1], { rules: 3 });
    expect(old.shots).toHaveLength(0);
    expect(old.hits).toHaveLength(1);
  });
});
