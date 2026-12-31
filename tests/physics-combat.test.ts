import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  applyToughnessDamage,
  computeHitstopTicks,
  createEmptyRawInput,
  createToughnessState,
  loadValidatedGameData,
  tickToughnessState,
} from '@core/index';

const data = loadValidatedGameData();

describe('Gate 2: 2.5D X/Y/Z AABB, Hitstop, Cancel Window, Quick Rebound & Toughness', () => {
  it('hits on same Y line and whiffs cleanly when offset on Y axis by >45px', () => {
    const sim = new CombatSimulation(data, 42);
    sim.aiAttackEnabled = false;
    sim.spawnTarget('dojo_goblin_light');
    sim.equipWeapon('epic_wpn_balmung_85');

    // Align X within basic slash range and SAME Y line
    sim.player.x = 740;
    sim.player.y = 390;
    sim.enemy.x = 800;
    sim.enemy.y = 390;

    const atkInput = { ...createEmptyRawInput(), attack: true };
    sim.step(atkInput);
    for (let i = 0; i < 16; i++) sim.step(createEmptyRawInput());
    expect(sim.dpsMetrics.hitCount).toBeGreaterThan(0);

    // Now offset Y by 60px (beyond ±28px melee hitbox + ±16px hurtbox = 44px) -> MUST WHIFF
    const beforeHits = sim.dpsMetrics.hitCount;
    sim.player.y = 455;
    sim.step(atkInput);
    for (let i = 0; i < 26; i++) sim.step(createEmptyRawInput());
    expect(sim.dpsMetrics.hitCount).toBe(beforeHits);
  });

  it('enforces Hit-Confirmed Cancel: basic hit unlocks Upper Slash cancel, whiff blocks cancel', () => {
    // Case A: Basic attack HITS -> canceling into Z Upper Slash inside ticks [2..10] succeeds immediately!
    const simHit = new CombatSimulation(data, 100);
    simHit.aiAttackEnabled = false;
    simHit.spawnTarget('dojo_goblin_light');
    simHit.player.x = 750;
    simHit.player.y = 390;
    simHit.enemy.x = 800;
    simHit.enemy.y = 390;

    simHit.step({ ...createEmptyRawInput(), attack: true });
    let canceled = false;
    for (let t = 0; t < 18; t++) {
      // Wait for hit to confirm (hasHitCurrentAction === true), then press Z immediately
      const pressZ = simHit.player.hasHitCurrentAction && simHit.player.hitstopTicks === 0;
      simHit.step({ ...createEmptyRawInput(), skillZ: pressZ });
      if (simHit.player.activeSkill?.id === 'wm_upper_slash') {
        canceled = true;
        break;
      }
    }
    expect(canceled).toBe(true);

    // Case B: Basic attack WHIFFS -> pressing Z during tick 5 MUST NOT cancel out early!
    const simWhiff = new CombatSimulation(data, 100);
    simWhiff.aiAttackEnabled = false;
    simWhiff.spawnTarget('dojo_goblin_light');
    simWhiff.player.x = 200; // far away from enemy at 820
    simWhiff.step({ ...createEmptyRawInput(), attack: true });
    for (let t = 0; t < 6; t++) {
      simWhiff.step({ ...createEmptyRawInput(), skillZ: t === 5 });
    }
    expect(simWhiff.player.activeSkill?.id).toBe('wm_basic_combo');
  });

  it('differentiates Hitstop frames by weapon weight (Lightsabre 3 < Katana 5 < Bludgeon 7 < Zanbato 9)', () => {
    const ls = computeHitstopTicks(3, 1.0, false, false);
    const kt = computeHitstopTicks(5, 1.0, false, false);
    const bl = computeHitstopTicks(7, 1.0, false, false);
    const zb = computeHitstopTicks(9, 1.0, false, false);
    const proj = computeHitstopTicks(9, 1.0, false, true);

    expect(ls.attackerTicks).toBe(3);
    expect(kt.attackerTicks).toBe(5);
    expect(bl.attackerTicks).toBe(7);
    expect(zb.attackerTicks).toBe(9);
    expect(zb.defenderTicks).toBeGreaterThan(zb.attackerTicks);
    expect(proj.attackerTicks).toBe(0); // Ranged projectiles never freeze attacker!
    expect(proj.defenderTicks).toBe(4);
  });

  it('lets player jump over Goblin low spear sweep (Z >= 18) and use Quick Rebound invuln when downed', () => {
    // 1. Jump cleanly clears low sweep (zMax = 16)
    const simJump = new CombatSimulation(data, 7);
    simJump.spawnTarget('dojo_goblin_light');
    simJump.player.x = 740;
    simJump.player.y = 390;
    simJump.enemy.x = 810;
    simJump.enemy.y = 390;
    simJump.enemy.facing = -1;
    simJump.enemy.aiState = 'active_attack';
    simJump.enemy.aiMoveId = 'low_sweep';
    simJump.enemy.aiTick = 0;

    // Put player mid-air above Z=16
    simJump.player.state = 'jump';
    simJump.player.z = 36;
    simJump.player.vz = 150;
    const hpBefore = simJump.player.hp;
    simJump.step(createEmptyRawInput());
    expect(simJump.player.hp).toBe(hpBefore);

    // 2. Quick Rebound (受身蹲伏) grants invulnerability during Ferman shockwave
    const simRebound = new CombatSimulation(data, 8);
    simRebound.spawnTarget('dojo_void_ferman');
    simRebound.player.x = 740;
    simRebound.player.y = 390;
    simRebound.player.state = 'downed';
    simRebound.player.downedTicks = 4;

    // Hold C (jump) inside 30-tick trigger window -> enters quick_rebound!
    simRebound.step({ ...createEmptyRawInput(), jump: true });
    expect(simRebound.player.state).toBe('quick_rebound');
    expect(simRebound.player.invulnTicks).toBeGreaterThan(0);

    // Trigger Ferman shockwave directly on player while holding C -> zero damage!
    simRebound.enemy.aiState = 'active_attack';
    simRebound.enemy.aiMoveId = 'ferman_shockwave';
    simRebound.enemy.aiTick = 0;
    const hpReboundBefore = simRebound.player.hp;
    for (let i = 0; i < 12; i++) {
      simRebound.step({ ...createEmptyRawInput(), jump: true });
    }
    expect(simRebound.player.hp).toBe(hpReboundBefore);
  });

  it('transitions Visible Toughness Gauge: Grab-Cannon 1.8x -> Groggy 3.5s -> Refill Lock 2.0s -> Active', () => {
    const t = createToughnessState(100, 3.5, 2.0, 100);
    // Grab-Cannon (1.8x) + Counter (1.3x) on 30 poise * 1.25 Bludgeon = round(87.75) = 88
    const out1 = applyToughnessDamage(t, {
      basePoiseDamage: 30,
      weaponPoiseFactor: 1.25,
      isGrabCannon: true,
      isCounter: true,
    });
    expect(out1.chipped).toBe(88);
    expect(out1.triggeredBreak).toBe(false);
    expect(t.current).toBe(12);

    // Second hit breaks toughness!
    const out2 = applyToughnessDamage(t, {
      basePoiseDamage: 20,
      weaponPoiseFactor: 1.0,
      isGrabCannon: false,
      isCounter: false,
    });
    expect(out2.triggeredBreak).toBe(true);
    expect(t.phase).toBe('groggy');
    expect(t.phaseRemainingTicks).toBe(210); // 3.5s * 60

    // Cannot chip toughness during groggy
    const duringGroggy = applyToughnessDamage(t, {
      basePoiseDamage: 50,
      weaponPoiseFactor: 1.0,
      isGrabCannon: false,
      isCounter: false,
    });
    expect(duringGroggy.chipped).toBe(0);

    // Advance 210 ticks -> enters 2.0s (120 ticks) refill_lock with full bar
    for (let i = 0; i < 210; i++) tickToughnessState(t);
    expect(t.phase).toBe('refill_lock');
    expect(t.current).toBe(100);
    expect(t.phaseRemainingTicks).toBe(120);

    // Cannot chip toughness during refill_lock
    const duringLock = applyToughnessDamage(t, {
      basePoiseDamage: 50,
      weaponPoiseFactor: 1.0,
      isGrabCannon: false,
      isCounter: false,
    });
    expect(duringLock.chipped).toBe(0);

    // Advance 120 ticks -> back to active!
    for (let i = 0; i < 120; i++) tickToughnessState(t);
    expect(t.phase).toBe('active');
  });

  it('fires Grab-Cannon against anchored Void Ferman with 1.8x toughness chip & emits grab_cannon event', () => {
    const sim = new CombatSimulation(data, 55);
    sim.aiAttackEnabled = false;
    sim.spawnTarget('dojo_void_ferman');
    sim.player.x = 760;
    sim.player.y = 390;
    sim.enemy.x = 820;
    sim.enemy.y = 390;

    const initialToughness = sim.enemy.toughness.current;
    // Press S -> Wave Wheel Slash (裂波斩, isGrab: true)
    sim.step({ ...createEmptyRawInput(), quickSlots: { S: true } });
    let sawGrabCannon = false;
    for (let i = 0; i < 40; i++) {
      const evts = sim.step(createEmptyRawInput());
      if (evts.some((e) => e.type === 'grab_cannon')) sawGrabCannon = true;
    }
    expect(sawGrabCannon).toBe(true);
    expect(sim.enemy.toughness.current).toBeLessThan(initialToughness - 40);
  });

  it('enforces Lightsabre mastery restriction (Weapon Master allowed, Berserker blocked)', () => {
    const sim = new CombatSimulation(data, 77);
    expect(sim.equipWeapon('epic_wpn_balmung_85')).toBe(true);
    sim.switchClass('berserker');
    // Auto-swapped away from lightsabre on class switch
    expect(sim.weapon.requiresLightsabreMastery).toBe(false);
    expect(sim.equipWeapon('epic_wpn_balmung_85')).toBe(false);
  });

  it('scales Berserker Blood Awakening attack speed & skill damage dynamically at low HP', () => {
    const sim = new CombatSimulation(data, 88);
    sim.aiAttackEnabled = false;
    sim.switchClass('berserker');
    const fullHpAs = sim.getEffectiveAttackSpeedPct();
    sim.player.hp = Math.floor(sim.player.maxHp * 0.25);
    const lowHpAs = sim.getEffectiveAttackSpeedPct();
    expect(lowHpAs - fullHpAs).toBeGreaterThanOrEqual(28);
  });

  it('triggers Mirror APC floating gravity acceleration and Quick Rebound when downed nearby', () => {
    const sim = new CombatSimulation(data, 99);
    sim.spawnTarget('dojo_mirror_apc');
    sim.aiAttackEnabled = true;
    sim.player.x = 740;
    sim.enemy.x = 800;
    sim.enemy.state = 'downed';
    sim.enemy.downedTicks = 9;
    sim.step(createEmptyRawInput());
    expect(sim.enemy.state).toBe('quick_rebound');
    expect(sim.enemy.invulnTicks).toBeGreaterThan(0);
  });

  it('triggers Berserk pushback when Boss hidden berserk gauge reaches threshold', () => {
    const t = createToughnessState(999, 3.5, 2.0, 40);
    let pushed = false;
    for (let i = 0; i < 4; i++) {
      const res = applyToughnessDamage(
        t,
        { basePoiseDamage: 5, weaponPoiseFactor: 1, isGrabCannon: false, isCounter: false },
        1.0 // +18 berserk per second -> triggers at 40!
      );
      if (res.triggeredBerserkPush) pushed = true;
    }
    expect(pushed).toBe(true);
  });

  it('triggers CP Talisman delayed echo hit on Weapon Master Draw Sword when enabled', () => {
    const sim = new CombatSimulation(data, 101);
    sim.aiAttackEnabled = false;
    sim.talismanEnabled = true;
    sim.player.x = 700;
    sim.player.y = 390;
    sim.enemy.x = 820;
    sim.enemy.y = 390;

    sim.step({ ...createEmptyRawInput(), quickSlots: { G: true } }); // 拔刀斩
    for (let i = 0; i < 55; i++) sim.step(createEmptyRawInput());
    const hasEchoLabel = sim.floatingNumbers.some((n) => n.label?.includes('护石·拔刀奥义'));
    expect(hasEchoLabel).toBe(true);
  });

  it('verifies Weapon Master Short Sword SST extends X reach beyond melee range', () => {
    const sim = new CombatSimulation(data, 102);
    sim.aiAttackEnabled = false;
    sim.equipWeapon('epic_wpn_elenoire_50'); // 短剑
    sim.spawnTarget('dojo_goblin_light');
    sim.player.x = 600;
    sim.player.y = 390;
    sim.enemy.x = 815; // 215px away -> standard SST reaches 144px, Short Sword extends +90px = 234px!
    sim.enemy.y = 390;

    sim.step({ ...createEmptyRawInput(), quickSlots: { A: true } });
    for (let i = 0; i < 32; i++) sim.step(createEmptyRawInput());
    expect(sim.dpsMetrics.hitCount).toBeGreaterThan(0);
  });
});

