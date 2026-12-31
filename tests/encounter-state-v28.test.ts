import { describe, expect, it } from 'vitest';
import {
  SoloEncounterRuntime,
  arbitrateCombatInput,
  findSoloEncounterDef,
  isWithinSoloBudget,
  strictSoloBudgetMaxTicks,
} from '@core/index';

describe('C3a · Unified Encounter State Machine, Input Priority, Last-Tick Ordering & Reset Handwheel', () => {
  it('enforces strict integer < 55% solo budget (263/480 pass, 264/480 fail)', () => {
    expect(strictSoloBudgetMaxTicks(480)).toBe(263);
    expect(isWithinSoloBudget(263, 480)).toBe(true);
    expect(isWithinSoloBudget(264, 480)).toBe(false);
    expect(strictSoloBudgetMaxTicks(720)).toBe(395);
    expect(strictSoloBudgetMaxTicks(300)).toBe(164);
  });

  it('arbitrates input priority strictly: system_lock -> reset_handwheel -> exclusive_encounter -> tactical/swap -> normal combat', () => {
    // Reset edge resets active encounter WITHOUT double-triggering Savior Weapon Liberation!
    const resetRes = arbitrateCombatInput({
      pausedOrSavingOrDead: false,
      resetEdge: true,
      hasResettableEncounter: true,
      encounterClaimsInteract: true,
      interactPressed: true,
      encounterClaimsDirectionQte: false,
      directionEdge: false,
      tacticalWheelOpenOrEdge: true,
      weaponSwapEdge: true,
    });
    expect(resetRes.owner).toBe('reset_handwheel');
    expect(resetRes.triggerReset).toBe(true);
    expect(resetRes.allowSaviorReleaseOnResetEdge).toBe(false);

    // Without resettable encounter, F1/LB allows Savior Weapon Liberation cleanly!
    const saviorRes = arbitrateCombatInput({
      pausedOrSavingOrDead: false,
      resetEdge: true,
      hasResettableEncounter: false,
      encounterClaimsInteract: false,
      interactPressed: false,
      encounterClaimsDirectionQte: false,
      directionEdge: false,
      tacticalWheelOpenOrEdge: false,
      weaponSwapEdge: false,
    });
    expect(saviorRes.allowSaviorReleaseOnResetEdge).toBe(true);

    // Paused / saving blocks everything
    const pausedRes = arbitrateCombatInput({
      pausedOrSavingOrDead: true,
      resetEdge: true,
      hasResettableEncounter: true,
      encounterClaimsInteract: true,
      interactPressed: true,
      encounterClaimsDirectionQte: true,
      directionEdge: true,
      tacticalWheelOpenOrEdge: true,
      weaponSwapEdge: true,
    });
    expect(pausedRes.owner).toBe('system_lock');
    expect(pausedRes.triggerReset).toBe(false);
  });

  it('runs Pilot 1 (Void Rift rail + 4-color tiles): rejects early release/wrong tile, commits success on last legal tick, and resets in <=60t with same sequence', () => {
    const def = findSoloEncounterDef('ov_void_rift', '1_0', 28)!;
    expect(def).not.toBeNull();
    const enc = new SoloEncounterRuntime(def, 80523);
    const initialColors = enc.voidTiles.map((t) => `${t.color}:${t.shape}`);

    // Early release (only 10 ticks < 36) must NOT slide crate!
    for (let t = 1; t <= 10; t++) {
      enc.step({ tick: t, playerX: 240, playerY: 390, playerZ: 0, interactHeld: true, interactEdge: t === 1, attackEdge: false, facing: 1 });
    }
    enc.step({ tick: 11, playerX: 240, playerY: 390, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
    expect(enc.crateSocketed).toBe(false);
    expect(enc.stage).toBe(0);

    // Full 36-tick charge -> release -> 48-tick slide -> enters stage 1 preview (24t) -> running (480t)
    let tick = 12;
    for (let i = 0; i < 36; i++) {
      enc.step({ tick: tick++, playerX: 240, playerY: 390, playerZ: 0, interactHeld: true, interactEdge: i === 0, attackEdge: false, facing: 1 });
    }
    // Release to trigger slide
    enc.step({ tick: tick++, playerX: 240, playerY: 390, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
    for (let i = 0; i < 50 && !enc.crateSocketed; i++) {
      enc.step({ tick: tick++, playerX: 240, playerY: 390, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
    }
    expect(enc.crateSocketed).toBe(true);
    expect(enc.stage).toBe(1);
    expect(enc.state).toBe('preview');

    // Wait 24t preview
    for (let i = 0; i < 24; i++) {
      enc.step({ tick: tick++, playerX: 480, playerY: 390, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
    }
    expect(enc.state).toBe('running');

    // Deliberately step on WRONG tile (tile 3 first) -> FAILS!
    const wrongTile = enc.voidTiles[3]!;
    const failRes = enc.step({ tick: tick++, playerX: wrongTile.x, playerY: wrongTile.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
    expect(failRes.failedNow).toBe(true);
    expect(enc.state).toBe('failed');

    // F1/LB reset finishes within <= 60 ticks and preserves EXACT deterministic color order (no reroll!)
    expect(enc.requestReset().ok).toBe(true);
    let resetTicks = 0;
    while (enc.state === 'resetting') {
      resetTicks += 1;
      enc.step({ tick: tick++, playerX: 145, playerY: 390, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
    }
    expect(resetTicks).toBeLessThanOrEqual(60);
    expect(enc.state).toBe('ready');
    expect(enc.voidTiles.map((t) => `${t.color}:${t.shape}`)).toEqual(initialColors);

    // Last-legal-tick test on mirror encounter (success on remainingTicks === 1 -> 0 MUST resolve as solved, NOT failed!)
    const mirrorDef = findSoloEncounterDef('ov_rangellus_dogs', '1_0', 28)!;
    const mEnc = new SoloEncounterRuntime(mirrorDef, 80523);
    mEnc.step({ tick: 1, playerX: 400, playerY: 340, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: true, facing: 1 });
    mEnc.remainingTicks = 1; // Last legal tick!
    const lastRes = mEnc.step({ tick: 2, playerX: 750, playerY: 420, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: true, facing: 1 });
    expect(lastRes.solvedNow).toBe(true);
    expect(lastRes.failedNow).toBe(false);
    expect(lastRes.rewardClaim?.atkBonusPct).toBe(20);
  });
});
