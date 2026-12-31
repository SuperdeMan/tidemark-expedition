import { describe, expect, it } from 'vitest';
import {
  advanceDispatchByClearedRooms,
  adventureClubThresholdForLevel,
  applyFrozenAltExpBonus,
  applyPendingEventToAccountLedger,
  canSwitchToCharacterRespectingDispatch,
  claimDispatchReceipt,
  computeAdventureClubRunExp,
  computeAltExpBonusPct,
  createDefaultAccountClubLedger,
  createStarterProfile,
  loadM1CampaignData,
  resolveAdventureClubProgress,
  startDispatchOrder,
  type PendingAccountSyncEvent,
} from '@core/index';

const world = loadM1CampaignData();

describe('C4b · Adventure Club Lv.1-30, Alt EXP Bonus, Room-Count Dispatch & Crash-Safe Ledger Reconciliation', () => {
  it('computes exact Adventure Club thresholds (1/2/10/30 -> 0/20/540/4640), +300 four-stat cap, and Alt EXP Bonus (0/1/5/6 -> 1000/1300/2500/2500)', () => {
    expect(adventureClubThresholdForLevel(1)).toBe(0);
    expect(adventureClubThresholdForLevel(2)).toBe(20);
    expect(adventureClubThresholdForLevel(10)).toBe(540);
    expect(adventureClubThresholdForLevel(30)).toBe(4640);

    const lv1 = resolveAdventureClubProgress(0);
    expect(lv1.level).toBe(1);
    expect(lv1.statBonusAllFour).toBe(0);
    expect(lv1.vitSprDrPct).toBe(0);

    const lv30 = resolveAdventureClubProgress(4640);
    expect(lv30.level).toBe(30);
    expect(lv30.statBonusAllFour).toBe(300);
    expect(lv30.vitSprDrPct).toBe(3); // Projected ONCE (+3% max!)

    // Overflow stays capped at Lv.30
    expect(resolveAdventureClubProgress(99999).level).toBe(30);

    // Alt EXP bonus by unique OTHER Lv.85 characterIds
    const alt = { characterId: 'alt_lv20', level: 20 };
    const maxRoster = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ characterId: `max_${i}`, level: 85 }));

    expect(applyFrozenAltExpBonus(1000, computeAltExpBonusPct(alt, maxRoster(0)))).toBe(1000);
    expect(applyFrozenAltExpBonus(1000, computeAltExpBonusPct(alt, maxRoster(1)))).toBe(1300);
    expect(applyFrozenAltExpBonus(1000, computeAltExpBonusPct(alt, maxRoster(5)))).toBe(2500);
    expect(applyFrozenAltExpBonus(1000, computeAltExpBonusPct(alt, maxRoster(6)))).toBe(2500);
    // Max-level char itself gets 0%
    expect(computeAltExpBonusPct({ characterId: 'max_0', level: 85 }, maxRoster(5))).toBe(0);
    // Duplicate characterId entries never inflate N!
    expect(computeAltExpBonusPct(alt, [{ characterId: 'dup', level: 85 }, { characterId: 'dup', level: 85 }])).toBe(30);
  });

  it('runs room-count-based dispatch (23 rooms -> 2 grants, rem 3), blocks conflicts/switch-without-recall, and reconciles crashes idempotently', () => {
    const main = createStarterProfile(world.gearPool, 'weapon_master');
    main.characterId = 'char_main';
    const alt = createStarterProfile(world.gearPool, 'berserker');
    alt.characterId = 'char_alt';
    alt.level = 85;
    alt.clearedDungeons.push('lorien_1', 'ov_void_rift');

    const lorienRegion = world.dungeonById.lorien_1.region;
    // Cannot dispatch main character or uncleared region
    expect(
      startDispatchOrder({
        candidateAlt: main,
        regionId: lorienRegion,
        regionName: '苍荫林海',
        world,
        activeMainCharacterId: 'char_main',
        orderVersion: 1,
      }).ok,
    ).toBe(false);
    expect(
      startDispatchOrder({
        candidateAlt: alt,
        regionId: world.dungeonById.gh_outskirts.region,
        regionName: '岚京',
        world,
        activeMainCharacterId: 'char_main',
        orderVersion: 1,
      }).ok,
    ).toBe(false);

    // Legal dispatch to cleared lorien region
    const started = startDispatchOrder({
      candidateAlt: alt,
      regionId: lorienRegion,
      regionName: '苍荫林海',
      world,
      activeMainCharacterId: 'char_main',
      orderVersion: 1,
    });
    expect(started.ok).toBe(true);
    const order = started.order!;
    expect(canSwitchToCharacterRespectingDispatch('char_alt', order).allowed).toBe(false);

    // 9 -> 10 boundary, then +13 (total 23 rooms -> 2 grants, rem 3!)
    const step9 = advanceDispatchByClearedRooms(order, 9, main.characterId);
    expect(step9.grantsIssued).toBe(0);
    expect(step9.remainderRooms).toBe(9);
    const step14 = advanceDispatchByClearedRooms(order, 14, main.characterId); // 9 + 14 = 23 -> 2 grants, rem 3!
    expect(step14.grantsIssued).toBe(2);
    expect(step14.remainderRooms).toBe(3);
    expect(step14.receipt?.materials).toEqual({
      colorlessCubes: 40,
      hellTickets: 2,
      interdimensionalFragments: 2,
    });

    // Claiming receipt once updates materials; duplicate claim is rejected!
    const cubesBefore = main.materials.colorlessCubes;
    expect(claimDispatchReceipt(main, step14.receipt!).ok).toBe(true);
    expect(main.materials.colorlessCubes).toBe(cubesBefore + 40);
    expect(claimDispatchReceipt(main, step14.receipt!).ok).toBe(false);

    // Two-step ledger crash-reconciliation: re-applying same seq after crash is 100% idempotent!
    const ledger = createDefaultAccountClubLedger();
    const ev: PendingAccountSyncEvent = {
      eventId: 'ev_1',
      characterId: main.characterId,
      seq: 1,
      runId: 'run_1',
      clearedRoomKeys: ['char_main:run_1:0_0', 'char_main:run_1:1_0', 'char_main:run_1:2_0'],
      isMainCampaignClear: true,
      clubExpDelta: computeAdventureClubRunExp(3, true), // 3 + 2 = 5
      dispatchRoomsDelta: 3,
    };
    const first = applyPendingEventToAccountLedger(ledger, ev);
    const replayAfterCrash = applyPendingEventToAccountLedger(ledger, ev);
    expect(first).toEqual({ appliedNow: true, alreadyApplied: false, newlyCreditedRooms: 3 });
    expect(replayAfterCrash).toEqual({ appliedNow: false, alreadyApplied: true, newlyCreditedRooms: 0 });
    expect(ledger.adventureClubExp).toBe(5);
  });
});
