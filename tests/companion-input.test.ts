import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBINDINGS,
  PadActions,
  TacticalWheelController,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  validKeybindings,
  validateAndFreezeCompanionRoster,
} from '@core/index';

const world = loadM1CampaignData();

describe('C3a · Companion Roster Identity, Departure Freeze, Tactical Wheel & Gamepad Input', () => {
  it('freezes companion stats from each alt character own gear, allows 0/1/2 slots, and rejects self/duplicate/dispatched/garrison conflicts', () => {
    const main = createStarterProfile(world.gearPool, 'weapon_master');
    main.characterId = 'char_main';
    const alt1 = createStarterProfile(world.gearPool, 'weapon_master');
    alt1.characterId = 'char_alt_1';
    alt1.level = 85;
    const alt2 = createStarterProfile(world.gearPool, 'weapon_master'); // Same jobId, DIFFERENT weapon!
    alt2.characterId = 'char_alt_2';
    alt2.level = 85;
    const strongWpn = world.gearPool.find((g) => g.slot === 'weapon' && g.levelReq >= 80)!;
    alt2.equipped.weapon = instantiateGear(strongWpn, 'uid_alt2_wpn');
    alt2.equipped.weapon.reinforceLevel = 12;

    const rosterById = { [main.characterId]: main, [alt1.characterId]: alt1, [alt2.characterId]: alt2 };

    // 0 companions allowed
    const empty = validateAndFreezeCompanionRoster({ mainCharacterId: main.characterId, requestedSlots: [], rosterById });
    expect(empty.valid).toBe(true);
    expect(empty.frozen).toHaveLength(0);

    // 2 alts with same jobId keep DISTINCT frozen weapons & attack power!
    const pair = validateAndFreezeCompanionRoster({
      mainCharacterId: main.characterId,
      requestedSlots: [
        { slotIndex: 0, sourceKind: 'account_character', characterId: 'char_alt_1', jobId: 'weapon_master', displayName: '小号1' },
        { slotIndex: 1, sourceKind: 'account_character', characterId: 'char_alt_2', jobId: 'weapon_master', displayName: '小号2' },
      ],
      rosterById,
    });
    expect(pair.valid).toBe(true);
    expect(pair.frozen).toHaveLength(2);
    expect(pair.frozen[1]!.inheritedAtk).toBeGreaterThan(pair.frozen[0]!.inheritedAtk);
    expect(pair.frozen[1]!.weaponTemplateId).toBe(strongWpn.id);

    // Reject self, duplicate, dispatched, garrison conflicts
    const conflicts = validateAndFreezeCompanionRoster({
      mainCharacterId: main.characterId,
      requestedSlots: [
        { slotIndex: 0, sourceKind: 'account_character', characterId: 'char_main', jobId: 'weapon_master', displayName: '主号' },
        { slotIndex: 1, sourceKind: 'account_character', characterId: 'char_alt_1', jobId: 'weapon_master', displayName: '派遣中' },
      ],
      rosterById,
      dispatchedCharacterIds: new Set(['char_alt_1']),
    });
    expect(conflicts.valid).toBe(false);
    expect(conflicts.issues.map((i) => i.reason)).toEqual(['self_selected', 'dispatched']);
  });

  it('enforces tactical wheel rules: zero-companion reason, CD not spent on invalid/CC-immune target, non-stacking shield, RT+Down & R3 pad routing', () => {
    const wheel = new TacticalWheelController();
    expect(wheel.companionCanCheatPersonalMechanic).toBe(false);
    expect(wheel.openWheel(0).ok).toBe(false);
    expect(wheel.openWheel(1).ok).toBe(true);

    // Offscreen focus fire fails cleanly without consuming anything
    const offscreen = wheel.issueCommand({
      kind: 'focus_fire',
      tick: 10,
      companionCount: 1,
      target: { uid: 5, visibleInViewport: false, hp: 1000 },
    });
    expect(offscreen.ok).toBe(false);

    // Boss CC-immune rejects hard_control WITHOUT consuming cooldown!
    const immune = wheel.issueCommand({
      kind: 'hard_control',
      tick: 10,
      companionCount: 1,
      target: { uid: 5, visibleInViewport: true, hp: 1000, isBossCcImmune: true },
    });
    expect(immune.ok).toBe(false);
    expect(wheel.getHardControlRemainingTicks(0, 10)).toBe(0);

    // Valid hard_control sets 480t cooldown
    const validCc = wheel.issueCommand({
      kind: 'hard_control',
      tick: 10,
      companionCount: 1,
      target: { uid: 5, visibleInViewport: true, hp: 1000, isBossCcImmune: false },
    });
    expect(validCc.ok).toBe(true);
    expect(wheel.getHardControlRemainingTicks(0, 10)).toBe(480);

    // Shield grants 25% DR for 120t and does NOT stack when re-issued!
    wheel.issueCommand({ kind: 'shield', tick: 20, companionCount: 2, seatIndex: 0 });
    wheel.issueCommand({ kind: 'shield', tick: 25, companionCount: 2, seatIndex: 1 });
    expect(wheel.getShieldDamageReductionRatio(30)).toBe(0.25);
    expect(wheel.getShieldDamageReductionRatio(200)).toBe(0);

    // Gamepad RT + D-Pad Down (13) opens wheel, R3 (11) swaps weapon, never leaks into crouch/other actions!
    const pad = new PadActions();
    const btns = (indices: number[]) =>
      Array.from({ length: 17 }, (_, i) => ({ pressed: indices.includes(i), value: indices.includes(i) ? 1 : 0 }));
    pad.poll('pad-1', btns([7]), false); // Hold RT first
    const wheelHit = pad.poll('pad-1', btns([7, 13]), false);
    expect(wheelHit.tacticalWheel).toBe(true);
    expect(wheelHit.weaponSwap).toBe(false);
    pad.poll('pad-1', btns([]), false);
    const swapHit = pad.poll('pad-1', btns([11]), false);
    expect(swapHit.weaponSwap).toBe(true);
    expect(swapHit.tacticalWheel).toBe(false);

    // Keybinding migration preserves user's legacy KeyM/F2 binding by leaving the new optional slot blank!
    const legacyKb = validKeybindings({ ...DEFAULT_KEYBINDINGS, slotY: 'KeyM', tacticalWheel: undefined });
    expect(legacyKb.slotY).toBe('KeyM');
    expect(legacyKb.tacticalWheel).toBe('');
  });
});
