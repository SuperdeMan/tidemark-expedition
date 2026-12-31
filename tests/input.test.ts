import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  CommandInputParser,
  GamepadModifierMapper,
  computeCommandDiscount,
  createEmptyRawInput,
  loadValidatedGameData,
  type GamepadButtonsSnapshot,
} from '@core/index';

const data = loadValidatedGameData();

function emptyGamepad(overrides: Partial<GamepadButtonsSnapshot> = {}): GamepadButtonsSnapshot {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    faceX: false,
    faceY: false,
    faceA: false,
    faceB: false,
    rb: false,
    lt: false,
    dpadLeft: false,
    dpadRight: false,
    dpadUp: false,
    dpadDown: false,
    start: false,
    ...overrides,
  };
}

describe('Gate 9 & §1.2: Command Input Parser, Facing Mirror & Controller Release-Suppression', () => {
  it('matches longest-prefix command (↓→→+Z -> 赤潮血剑 beats →+Z -> 交叉血斩)', () => {
    const parser = new CommandInputParser();
    const bzSkills = data.classPacks.berserker.skills;

    // Input sequence while facing right (+1): Down -> Right -> Right -> Z
    parser.step(1, { ...createEmptyRawInput(), down: true }, 1, bzSkills);
    parser.step(2, createEmptyRawInput(), 1, bzSkills);
    parser.step(3, { ...createEmptyRawInput(), right: true }, 1, bzSkills);
    parser.step(4, createEmptyRawInput(), 1, bzSkills);
    parser.step(5, { ...createEmptyRawInput(), right: true }, 1, bzSkills);
    const res = parser.step(6, { ...createEmptyRawInput(), skillZ: true }, 1, bzSkills);

    expect(res.type).toBe('skill_command');
    expect(res.skill?.id).toBe('bz_blood_sword');
    expect(res.commandDiscount?.cdMult).toBe(0.95); // 4 tokens -> -5% CD / -8% MP
    expect(res.commandDiscount?.mpMult).toBe(0.92);
  });

  it('automatically mirrors Forward/Back when facing left (-1)', () => {
    const parser = new CommandInputParser();
    const wmSkills = data.classPacks.weapon_master.skills;

    // Facing LEFT (-1): Down -> Left -> Left -> Z matches ["Down", "Forward", "Forward", "Z"] (拔刀斩)
    parser.step(10, { ...createEmptyRawInput(), down: true }, -1, wmSkills);
    parser.step(11, createEmptyRawInput(), -1, wmSkills);
    parser.step(12, { ...createEmptyRawInput(), left: true }, -1, wmSkills);
    parser.step(13, createEmptyRawInput(), -1, wmSkills);
    parser.step(14, { ...createEmptyRawInput(), left: true }, -1, wmSkills);
    const res = parser.step(15, { ...createEmptyRawInput(), skillZ: true }, -1, wmSkills);

    expect(res.type).toBe('skill_command');
    expect(res.skill?.id).toBe('wm_draw_sword');
  });

  it('computes exact command CD & MP discounts for 2, 3, and 4+ token commands', () => {
    expect(computeCommandDiscount(2)).toMatchObject({ cdMult: 0.98, mpMult: 0.97 });
    expect(computeCommandDiscount(3)).toMatchObject({ cdMult: 0.96, mpMult: 0.95 });
    expect(computeCommandDiscount(4)).toMatchObject({ cdMult: 0.95, mpMult: 0.92 });
    expect(computeCommandDiscount(5)).toMatchObject({ cdMult: 0.95, mpMult: 0.92 });
  });

  it('scales Balmung empty quick-slot Primary Yellow (+5% per empty slot up to 60%)', () => {
    const sim = new CombatSimulation(data, 123);
    sim.aiAttackEnabled = false;
    sim.equipWeapon('epic_wpn_balmung_85');
    sim.enabledAccessories.clear();
    sim.player.x = 760;
    sim.player.y = 390;
    sim.enemy.x = 820;
    sim.enemy.y = 390;

    // 0 empty slots -> mYellow = 1.0
    sim.setEmptyQuickSlotCount(0);
    sim.step({ ...createEmptyRawInput(), attack: true });
    for (let i = 0; i < 30; i++) sim.step(createEmptyRawInput());
    expect(sim.dpsMetrics.lastBreakdown?.mYellow).toBeCloseTo(1.0, 5);

    // 12 empty slots -> +60% Primary Yellow -> mYellow = 1.6
    sim.setEmptyQuickSlotCount(12);
    sim.step({ ...createEmptyRawInput(), attack: true });
    for (let i = 0; i < 30; i++) sim.step(createEmptyRawInput());
    expect(sim.dpsMetrics.lastBreakdown?.mYellow).toBeCloseTo(1.6, 5);
  });

  it('suppresses accidental basic Attack/Jump when releasing RB/LT while face button is still held', () => {
    const mapper = new GamepadModifierMapper();

    // Frame 1: Hold RB + press FaceX -> fires Quick Slot A, marks FaceX consumed
    const f1 = mapper.mapToRawInput(emptyGamepad({ rb: true, faceX: true }));
    expect(f1.quickSlots['A']).toBe(true);
    expect(f1.attack).toBe(false);

    // Frame 2: Player releases RB slightly BEFORE releasing FaceX -> MUST NOT fire basic attack!
    const f2 = mapper.mapToRawInput(emptyGamepad({ rb: false, faceX: true }));
    expect(f2.quickSlots['A']).toBeUndefined();
    expect(f2.attack).toBe(false);

    // Frame 3: Player physically releases FaceX
    const f3 = mapper.mapToRawInput(emptyGamepad({ rb: false, faceX: false }));
    expect(f3.attack).toBe(false);

    // Frame 4: Fresh press of FaceX without RB -> now cleanly fires basic attack!
    const f4 = mapper.mapToRawInput(emptyGamepad({ rb: false, faceX: true }));
    expect(f4.attack).toBe(true);

    // Same test for LT + FaceA (Quick Slot E) vs Jump
    const g1 = mapper.mapToRawInput(emptyGamepad({ lt: true, faceA: true }));
    expect(g1.quickSlots['E']).toBe(true);
    expect(g1.jump).toBe(false);

    const g2 = mapper.mapToRawInput(emptyGamepad({ lt: false, faceA: true }));
    expect(g2.jump).toBe(false);
  });
});
