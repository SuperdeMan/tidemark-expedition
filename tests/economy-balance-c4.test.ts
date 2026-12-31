import { describe, expect, it } from 'vitest';
import {
  ALL_SIXTEEN_GEAR_SLOTS,
  DANJIN_BASE_WEIGHTS,
  DANJIN_PITY_RARE_STREAK,
  JOB_LABELS_CN,
  SeededPRNG,
  advanceDispatchByClearedRooms,
  applyFrozenAltExpBonus,
  attemptKiriReinforce,
  claimDispatchReceipt,
  computeAdventureClubRunExp,
  computeAltExpBonusPct,
  createDefaultAccountClubLedger,
  createStarterProfile,
  expRequiredForLevel,
  freezeCrystalContractForDeparture,
  gearSlot,
  loadM1CampaignData,
  openDanjinPotOnCandidate,
  preRollGabrielOffer,
  previewDanjinSlotPool,
  previewKiriReinforce,
  purchaseGabrielOfferLine,
  recallDispatchOrder,
  resolveAdventureClubProgress,
  startDispatchOrder,
  type DungeonDefinition,
  type ExtendedGearSlot,
  type PlayableJobId,
  type PlayerCampaignProfile,
} from '@core/index';
import { campaignMaps } from '@core/journey';
import { clearMaterials } from '@core/clearMaterials';

const world = loadM1CampaignData();
const mainStages = campaignMaps(world);

type EconomyArchetype =
  | 'system_off'      // 关闭系统
  | 'see_only'        // 只见不买
  | 'targeted_buy'    // 定向购买
  | 'danjin_heavy'    // 连开土罐
  | 'dispatch_loop';  // 派遣循环

type TierKey = 'lv1_18' | 'lv18_50' | 'lv50_75' | 'lv75_85' | 'lv85_farm';

interface MaterialLedgerSlice {
  gold: number;
  colorlessCubes: number;
  coloredCubes: number;
  furnaceCoals: number;
  bossCatalysts: number;
  hellInvitations: number;
  interdimensionalFragments: number;
}

interface TierAuditSummary {
  tier: TierKey;
  runsCompleted: number;
  estimatedMinutes: number;
  endLevel: number;
  opening: MaterialLedgerSlice;
  inflow: MaterialLedgerSlice;
  fixedOutflow: MaterialLedgerSlice;
  optionalOutflow: MaterialLedgerSlice;
  closing: MaterialLedgerSlice;
}

interface FullProgressionReport {
  archetype: EconomyArchetype;
  tiers: Record<TierKey, TierAuditSummary>;
  totalRuns: number;
  totalMinutes: number;
  finalLevel: number;
  finalWeaponReinforce: number;
  gabrielEncounters: number;
  gabrielPurchases: number;
  danjinPotsOpened: number;
  danjinWorstRareStreak: number;
  dispatchGrants: number;
  clubLevelReached: number;
}

function emptySlice(): MaterialLedgerSlice {
  return {
    gold: 0,
    colorlessCubes: 0,
    coloredCubes: 0,
    furnaceCoals: 0,
    bossCatalysts: 0,
    hellInvitations: 0,
    interdimensionalFragments: 0,
  };
}

function snapshotMaterials(p: PlayerCampaignProfile): MaterialLedgerSlice {
  return {
    gold: p.materials.gold,
    colorlessCubes: p.materials.colorlessCubes,
    coloredCubes: p.materials.coloredCubes,
    furnaceCoals: p.materials.furnaceCoals,
    bossCatalysts: p.materials.bossCatalysts ?? 0,
    hellInvitations: p.materials.hellInvitations,
    interdimensionalFragments: p.materials.interdimensionalFragments ?? 0,
  };
}

function addTo(target: MaterialLedgerSlice, delta: Partial<MaterialLedgerSlice>): void {
  for (const k of Object.keys(delta) as (keyof MaterialLedgerSlice)[]) {
    target[k] += delta[k] ?? 0;
  }
}

/** Real leveling curve progression using `expRequiredForLevel` (never assigns `p.level = ...` directly!). */
function grantRealClearExp(p: PlayerCampaignProfile, baseExp: number, altBonusPct = 0): void {
  const gained = applyFrozenAltExpBonus(baseExp, altBonusPct);
  p.exp += gained;
  while (p.level < 85 && p.exp >= expRequiredForLevel(p.level)) {
    p.exp -= expRequiredForLevel(p.level);
    p.level += 1;
  }
  if (p.level >= 85) p.exp = 0;
}

function pickStageForLevel(level: number): DungeonDefinition {
  const eligible = mainStages.filter((d) => d.recommendedLevel[0] <= level);
  return eligible[eligible.length - 1] ?? mainStages[0]!;
}

/**
 * C4-33: Exact theoretical stationary distribution of Danjin Pot with 10-pull pity (`DANJIN_PITY_RARE_STREAK = 9`).
 * Markov states s in {0..9} track consecutive rare pulls:
 * - For s < 9: P(rare) = pR (s -> s+1), P(non-rare) = 1 - pR (s -> 0).
 * - For s = 9: P(pity non-rare) = 1 (s -> 0), split across available unique/legendary by base weights.
 */
function theoreticalDanjinRates(rarityCounts: { rare: number; unique: number; legendary: number }) {
  const wR = rarityCounts.rare > 0 ? DANJIN_BASE_WEIGHTS.rare : 0;
  const wU = rarityCounts.unique > 0 ? DANJIN_BASE_WEIGHTS.unique : 0;
  const wL = rarityCounts.legendary > 0 ? DANJIN_BASE_WEIGHTS.legendary : 0;
  const totalW = wR + wU + wL;
  const pR = totalW > 0 ? wR / totalW : 0;
  const highW = wU + wL;
  const nonRareUShare = highW > 0 ? wU / highW : 0;
  const nonRareLShare = highW > 0 ? wL / highW : 0;

  // Expected non-rare probability in steady state: (1 - pR) / (1 - pR^(threshold + 1))
  const cycleCap = DANJIN_PITY_RARE_STREAK + 1;
  const steadyNonRare = pR < 1 ? (1 - pR) / (1 - Math.pow(pR, cycleCap)) : 1 / cycleCap;
  const steadyRare = 1 - steadyNonRare;
  return {
    rare: steadyRare,
    unique: steadyNonRare * nonRareUShare,
    legendary: steadyNonRare * nonRareLShare,
    pityRate: steadyNonRare * Math.pow(pR, DANJIN_PITY_RARE_STREAK),
  };
}

function simulateFullFiveTierProgression(archetype: EconomyArchetype): FullProgressionReport {
  const main = createStarterProfile(world.gearPool, 'weapon_master');
  const rng = new SeededPRNG(80523);

  // Lv.72 alt eligible for dispatch in dispatch_loop
  const alt = createStarterProfile(world.gearPool, 'asura');
  alt.characterId = 'alt_dispatch_eco';
  alt.level = 72;
  alt.clearedDungeons = mainStages.slice(0, 45).map((d) => d.id);

  const ledger = createDefaultAccountClubLedger();
  const dispatchRegion = mainStages[0]!.region;
  const dispatchRegionName = mainStages[0]!.regionCn;
  if (archetype === 'dispatch_loop') {
    const started = startDispatchOrder({
      candidateAlt: alt,
      regionId: dispatchRegion,
      regionName: dispatchRegionName,
      world,
      activeMainCharacterId: main.characterId,
      orderVersion: 1,
    });
    expect(started.ok).toBe(true);
    ledger.activeDispatch = started.order!;
  }

  let gabrielMissStreak = 0;
  let gabrielEncounters = 0;
  let gabrielPurchases = 0;
  let danjinPotsOpened = 0;
  let rareStreak = 0;
  let worstRareStreak = 0;
  let dispatchGrants = 0;
  let totalRuns = 0;

  const tierConfigs: Array<{
    key: TierKey;
    stopCondition: (runsInTier: number) => boolean;
    reinforceTarget: number;
    farmOvAndEndgame?: boolean;
  }> = [
    { key: 'lv1_18', stopCondition: () => main.level >= 18, reinforceTarget: 3 },
    { key: 'lv18_50', stopCondition: () => main.level >= 50, reinforceTarget: 6 },
    { key: 'lv50_75', stopCondition: () => main.level >= 75, reinforceTarget: 8 },
    { key: 'lv75_85', stopCondition: () => main.level >= 85, reinforceTarget: 10 },
    { key: 'lv85_farm', stopCondition: (n) => n >= 20, reinforceTarget: 11, farmOvAndEndgame: true },
  ];

  const ovStages = world.dungeons.filter((d) => d.region === 'otherverse');
  const tiers = {} as Record<TierKey, TierAuditSummary>;

  for (const cfg of tierConfigs) {
    const opening = snapshotMaterials(main);
    const inflow = emptySlice();
    const fixedOutflow = emptySlice();
    const optionalOutflow = emptySlice();
    let runsInTier = 0;
    let totalRoomsInTier = 0;

    while (!cfg.stopCondition(runsInTier) && runsInTier < 260) {
      runsInTier += 1;
      totalRuns += 1;
      const stage =
        cfg.farmOvAndEndgame && runsInTier % 4 === 0 && ovStages.length > 0
          ? ovStages[(runsInTier / 4 - 1) % ovStages.length]!
          : pickStageForLevel(main.level);

      // 1. Optional Crystal Contract departure deduction (targeted_buy & dispatch_loop from Lv.18+)
      if ((archetype === 'targeted_buy' || archetype === 'dispatch_loop') && main.level >= 18) {
        main.crystalContractMode = 'colorless';
        const beforeCubes = main.materials.colorlessCubes;
        const frozen = freezeCrystalContractForDeparture({
          candidate: main,
          rules: 29,
          isDisallowedMode: false,
          chargeCubes: true,
        });
        if (frozen.active) {
          addTo(optionalOutflow, { colorlessCubes: beforeCubes - main.materials.colorlessCubes });
        }
      }

      // 2. Real dungeon clear rewards: EXP, Gold, and `clearMaterials()`!
      const runGold = Math.max(800, Math.round(stage.goldReward));
      const mats = clearMaterials(stage, 1.0, false, 29);
      const roomCount = Math.max(3, stage.rooms.length);
      totalRoomsInTier += roomCount;
      const roomDropCubes = Math.max(2, Math.floor(roomCount * 1.5));

      main.materials.gold += runGold;
      main.materials.colorlessCubes += roomDropCubes;
      main.materials.furnaceCoals += mats.coalsGain;
      main.materials.bossCatalysts = (main.materials.bossCatalysts ?? 0) + mats.bossCatalystsGain;
      main.materials.hellInvitations += mats.hellInvitationsGain;
      main.materials.interdimensionalFragments =
        (main.materials.interdimensionalFragments ?? 0) + mats.interdimensionalFragmentsGain;

      addTo(inflow, {
        gold: runGold,
        colorlessCubes: roomDropCubes,
        furnaceCoals: mats.coalsGain,
        bossCatalysts: mats.bossCatalystsGain,
        hellInvitations: mats.hellInvitationsGain,
        interdimensionalFragments: mats.interdimensionalFragmentsGain,
      });

      const isFirstClear = !main.clearedDungeons.includes(stage.id);
      if (isFirstClear) main.clearedDungeons.push(stage.id);
      grantRealClearExp(main, isFirstClear ? stage.firstClearExp : stage.repeatExp, 0);

      // 3. Adventure Club & room-based Dispatch
      const isMain = mainStages.some((d) => d.id === stage.id);
      if (isMain) {
        ledger.adventureClubExp += computeAdventureClubRunExp(roomCount, true);
        if (archetype === 'dispatch_loop' && ledger.activeDispatch) {
          const adv = advanceDispatchByClearedRooms(ledger.activeDispatch, roomCount, main.characterId);
          if (adv.receipt) {
            const before = snapshotMaterials(main);
            const claimed = claimDispatchReceipt(main, adv.receipt);
            expect(claimed.ok).toBe(true);
            dispatchGrants += adv.grantsIssued;
            const after = snapshotMaterials(main);
            addTo(inflow, {
              colorlessCubes: after.colorlessCubes - before.colorlessCubes,
              hellInvitations: after.hellInvitations - before.hellInvitations,
              interdimensionalFragments: after.interdimensionalFragments - before.interdimensionalFragments,
            });
          }
          // Verify mid-campaign recall & re-dispatch preserves exact room remainder
          if (totalRuns === 35) {
            const rem = ledger.activeDispatch.accumulatedRooms;
            const rec = recallDispatchOrder(ledger);
            expect(rec.recalled).toBe(true);
            expect(rec.savedRemainder).toBe(rem);
            const re = startDispatchOrder({
              candidateAlt: alt,
              regionId: dispatchRegion,
              regionName: dispatchRegionName,
              world,
              activeMainCharacterId: main.characterId,
              orderVersion: 2,
              initialAccumulatedRooms: ledger.dispatchRemainderByAlt?.[alt.characterId] ?? 0,
            });
            expect(re.ok).toBe(true);
            expect(re.order!.accumulatedRooms).toBe(rem);
            ledger.activeDispatch = re.order!;
          }
        }
      }

      // 4. Real fixed progression spend: Kiri weapon reinforcement via real `attemptKiriReinforce`!
      const weapon = main.equipped.weapon;
      if (weapon && weapon.reinforceLevel < cfg.reinforceTarget) {
        const quote = previewKiriReinforce(main.materials, weapon);
        if (quote?.canPay) {
          const before = snapshotMaterials(main);
          attemptKiriReinforce(main, weapon, rng);
          const after = snapshotMaterials(main);
          addTo(fixedOutflow, {
            gold: before.gold - after.gold,
            furnaceCoals: before.furnaceCoals - after.furnaceCoals,
            bossCatalysts: before.bossCatalysts - after.bossCatalysts,
          });
        }
      }

      // 5. Gabriel Secret Shop roll (skip for system_off)
      if (archetype !== 'system_off' && isMain) {
        const roll = preRollGabrielOffer({
          profile: main,
          world,
          dungeon: stage,
          runId: `c433_${totalRuns}`,
          runSeed: 80523 + totalRuns * 37,
          priorMissStreak: gabrielMissStreak,
        });
        gabrielMissStreak = roll.nextMissStreak;
        if (roll.appeared && roll.session) {
          gabrielEncounters += 1;
          if (archetype === 'targeted_buy') {
            const line = roll.session.lines[0];
            if (line && main.materials.gold >= line.finalPriceGold + 15_000) {
              const before = snapshotMaterials(main);
              const bought = purchaseGabrielOfferLine({
                candidate: main,
                session: roll.session,
                offerIndex: 0,
              });
              if (bought.ok) {
                gabrielPurchases += 1;
                const after = snapshotMaterials(main);
                addTo(optionalOutflow, { gold: before.gold - after.gold });
              }
            }
          }
        }
      }

      // 6. Heavy Danjin Pot spending (danjin_heavy archetype from Lv.18+)
      if (archetype === 'danjin_heavy' && main.level >= 18) {
        const pool = previewDanjinSlotPool(main, world, 'weapon');
        if (pool.enabled && main.materials.gold >= pool.priceGold + 15_000 && danjinPotsOpened < 40) {
          const before = snapshotMaterials(main);
          const opened = openDanjinPotOnCandidate({ candidate: main, world, slot: 'weapon' });
          expect(opened.ok && opened.item).toBeTruthy();
          const after = snapshotMaterials(main);
          addTo(optionalOutflow, { gold: before.gold - after.gold });
          danjinPotsOpened += 1;
          rareStreak = opened.item!.rarity === 'rare' ? rareStreak + 1 : 0;
          worstRareStreak = Math.max(worstRareStreak, rareStreak);
          main.inventory.pop();
        }
      }
    }

    const closing = snapshotMaterials(main);
    // Exact per-material accounting identity: opening + inflow - fixedOutflow - optionalOutflow === closing!
    for (const k of Object.keys(closing) as (keyof MaterialLedgerSlice)[]) {
      expect(
        opening[k] + inflow[k] - fixedOutflow[k] - optionalOutflow[k],
        `${archetype} ${cfg.key} material=${k} conservation`,
      ).toBe(closing[k]);
      expect(closing[k], `${archetype} ${cfg.key} material=${k} non-negative`).toBeGreaterThanOrEqual(0);
    }

    tiers[cfg.key] = {
      tier: cfg.key,
      runsCompleted: runsInTier,
      estimatedMinutes: Number(((totalRoomsInTier * 22) / 60).toFixed(1)),
      endLevel: main.level,
      opening,
      inflow,
      fixedOutflow,
      optionalOutflow,
      closing,
    };
  }

  return {
    archetype,
    tiers,
    totalRuns,
    totalMinutes: Number(
      Object.values(tiers)
        .reduce((acc, t) => acc + t.estimatedMinutes, 0)
        .toFixed(1),
    ),
    finalLevel: main.level,
    finalWeaponReinforce: main.equipped.weapon?.reinforceLevel ?? 0,
    gabrielEncounters,
    gabrielPurchases,
    danjinPotsOpened,
    danjinWorstRareStreak: worstRareStreak,
    dispatchGrants,
    clubLevelReached: resolveAdventureClubProgress(ledger.adventureClubExp).level,
  };
}

describe('C4-33 · 5-Tier Real Progression Economy Audit & Full-Pool 10,000-Draw Danjin Verification', () => {
  it('simulates all 5 archetypes across real 1-18 / 18-50 / 50-75 / 75-85 / 85-farm curves with exact per-material accounting', () => {
    const off = simulateFullFiveTierProgression('system_off');
    const seeOnly = simulateFullFiveTierProgression('see_only');
    const targeted = simulateFullFiveTierProgression('targeted_buy');
    const danjin = simulateFullFiveTierProgression('danjin_heavy');
    const dispatch = simulateFullFiveTierProgression('dispatch_loop');

    // 1. All 5 archetypes organically level from Lv.1 to Lv.85 using the real EXP curve in identical clear counts
    for (const r of [off, seeOnly, targeted, danjin, dispatch]) {
      expect(r.tiers.lv1_18.endLevel, r.archetype).toBeGreaterThanOrEqual(18);
      expect(r.tiers.lv18_50.endLevel, r.archetype).toBeGreaterThanOrEqual(50);
      expect(r.tiers.lv50_75.endLevel, r.archetype).toBeGreaterThanOrEqual(75);
      expect(r.finalLevel, r.archetype).toBe(85);
      expect(r.totalRuns, r.archetype).toBe(off.totalRuns);
      expect(r.finalWeaponReinforce, `${r.archetype} can reinforce weapon organically`).toBeGreaterThanOrEqual(8);
    }

    // 2. See-only control matches System-off bit-for-bit on gold, materials, and weapon reinforcement (zero hidden cost or RNG drift!)
    expect(seeOnly.gabrielEncounters).toBeGreaterThanOrEqual(8);
    expect(seeOnly.gabrielPurchases).toBe(0);
    expect(seeOnly.tiers.lv85_farm.closing).toEqual(off.tiers.lv85_farm.closing);

    // 3. Targeted buyer acquires Gabriel items & runs Crystal Contract while keeping positive solvency
    expect(targeted.gabrielPurchases).toBeGreaterThanOrEqual(2);
    expect(targeted.tiers.lv85_farm.closing.gold).toBeGreaterThan(0);
    expect(targeted.tiers.lv85_farm.closing.gold).toBeLessThan(off.tiers.lv85_farm.closing.gold);

    // 4. Heavy Danjin pot buyer opens pots organically, respects <= 9 pity cap, and never goes bankrupt
    expect(danjin.danjinPotsOpened).toBeGreaterThanOrEqual(5);
    expect(danjin.danjinWorstRareStreak).toBeLessThanOrEqual(DANJIN_PITY_RARE_STREAK);
    expect(danjin.tiers.lv85_farm.closing.gold).toBeGreaterThanOrEqual(10_000);

    // 5. Dispatch loop adds real cubes, hell tickets, and fragments without inflating gold
    expect(dispatch.dispatchGrants).toBeGreaterThanOrEqual(15);
    expect(dispatch.tiers.lv85_farm.closing.hellInvitations).toBeGreaterThan(
      off.tiers.lv85_farm.closing.hellInvitations,
    );
    expect(dispatch.tiers.lv85_farm.closing.interdimensionalFragments).toBeGreaterThan(
      off.tiers.lv85_farm.closing.interdimensionalFragments,
    );
    expect(dispatch.tiers.lv85_farm.closing.gold).toBe(off.tiers.lv85_farm.closing.gold);

    // 6. Alt EXP bonus bounds (N=0/1/5/6 -> 0/30/150/150%, max-level itself = 0%)
    const sixMax = Array.from({ length: 6 }, (_, i) => ({ characterId: `m_${i}`, level: 85 }));
    expect(computeAltExpBonusPct({ characterId: 'alt', level: 30 }, [])).toBe(0);
    expect(computeAltExpBonusPct({ characterId: 'alt', level: 30 }, sixMax.slice(0, 1))).toBe(30);
    expect(computeAltExpBonusPct({ characterId: 'alt', level: 30 }, sixMax.slice(0, 5))).toBe(150);
    expect(computeAltExpBonusPct({ characterId: 'alt', level: 30 }, sixMax)).toBe(150);
    expect(computeAltExpBonusPct({ characterId: 'm_0', level: 85 }, sixMax)).toBe(0);
    expect(applyFrozenAltExpBonus(1000, 150)).toBe(2500);
  });

  it('runs 10,000 draws per enabled Danjin slot against exact theoretical Markov pity distribution + multi-class progression pools', {timeout:60_000}, () => {
    const combatSlots: ExtendedGearSlot[] = ALL_SIXTEEN_GEAR_SLOTS.filter(
      (s) => !['title', 'aura', 'avatar', 'creature'].includes(s),
    );
    const lv85 = createStarterProfile(world.gearPool, 'weapon_master');
    lv85.level = 85;
    lv85.clearedDungeons = mainStages.map((d) => d.id);

    let enabledPoolsVerified = 0;
    for (const slot of combatSlots) {
      const pool = previewDanjinSlotPool(lv85, world, slot);
      if (!pool.enabled) {
        expect(pool.disabledReason?.length ?? 0).toBeGreaterThan(0);
        continue;
      }
      enabledPoolsVerified += 1;
      const expected = theoreticalDanjinRates(pool.rarityCounts);
      const sim = structuredClone(lv85);
      const TRIALS = 10_000;
      sim.materials.gold = pool.priceGold * TRIALS;
      const uids = new Set<string>();
      const counts = { rare: 0, unique: 0, legendary: 0 };
      let streak = 0;
      let worstStreak = 0;
      let pityCount = 0;

      for (let i = 0; i < TRIALS; i++) {
        const expectedPity = streak === DANJIN_PITY_RARE_STREAK;
        const res = openDanjinPotOnCandidate({ candidate: sim, world, slot });
        expect(res.ok && res.item, `slot=${slot} pull=${i}`).toBeTruthy();
        const item = res.item!;
        expect(uids.has(item.uid)).toBe(false);
        uids.add(item.uid);
        expect(gearSlot(item)).toBe(slot);
        expect(['rare', 'unique', 'legendary']).toContain(item.rarity);
        expect(res.pityTriggered).toBe(expectedPity);
        if (res.pityTriggered) {
          expect(item.rarity).not.toBe('rare');
          pityCount += 1;
        }
        const tpl = world.gearPool.find((g) => g.id === item.templateId)!;
        expect(tpl.dropSource).toBeUndefined();
        expect(tpl.levelReq).toBeLessThanOrEqual(sim.level);
        if (slot === 'weapon') {
          expect(JOB_LABELS_CN[sim.jobId].allowedWeapons).toContain(item.weaponSubType);
        }
        counts[item.rarity as keyof typeof counts] += 1;
        streak = item.rarity === 'rare' ? streak + 1 : 0;
        worstStreak = Math.max(worstStreak, streak);
        sim.inventory.pop();
      }

      expect(sim.materials.gold).toBe(0);
      expect(uids.size).toBe(TRIALS);
      expect(worstStreak).toBeLessThanOrEqual(DANJIN_PITY_RARE_STREAK);

      // Statistical check against exact Markov pity stationary distribution (±1.5% tolerance on N=10,000!)
      expect(Math.abs(counts.rare / TRIALS - expected.rare), `${slot} rare rate`).toBeLessThan(0.015);
      expect(Math.abs(counts.unique / TRIALS - expected.unique), `${slot} unique rate`).toBeLessThan(0.015);
      expect(Math.abs(counts.legendary / TRIALS - expected.legendary), `${slot} legendary rate`).toBeLessThan(0.015);
      expect(Math.abs(pityCount / TRIALS - expected.pityRate), `${slot} pity rate`).toBeLessThan(0.015);
    }
    expect(enabledPoolsVerified).toBeGreaterThanOrEqual(8);

    // Multi-class x multi-level legality matrix (5 classes x 3 levels x 12 slots)
    const classes: PlayableJobId[] = ['weapon_master', 'berserker', 'ranger', 'elementalist', 'crusader'];
    for (const job of classes) {
      for (const lv of [25, 55, 85]) {
        const p = createStarterProfile(world.gearPool, job);
        p.level = lv;
        p.clearedDungeons = mainStages.slice(0, lv === 25 ? 12 : lv === 55 ? 36 : 66).map((d) => d.id);
        for (const slot of combatSlots) {
          const pool = previewDanjinSlotPool(p, world, slot);
          if (!pool.enabled) continue;
          p.materials.gold = pool.priceGold * 12;
          for (let k = 0; k < 12; k++) {
            const draw = openDanjinPotOnCandidate({ candidate: p, world, slot });
            expect(draw.ok && draw.item).toBeTruthy();
            if (slot === 'weapon') {
              expect(JOB_LABELS_CN[job].allowedWeapons).toContain(draw.item!.weaponSubType);
            }
            p.inventory.pop();
          }
        }
      }
    }
  });
});
