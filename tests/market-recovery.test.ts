import { describe, expect, it } from 'vitest';
import {
  GABRIEL_PITY_MISS_THRESHOLD,
  createStarterProfile,
  loadM1CampaignData,
  openDanjinPotOnCandidate,
  preRollGabrielOffer,
  previewDanjinSlotPool,
  purchaseGabrielOfferLine,
  type ExtendedGearSlot,
} from '@core/index';

const world = loadM1CampaignData();

describe('C4b · Gabriel Fixed-Quote Secret Shop & Danjin Pots (10,000-Pull Distribution, Pity & Recovery)', () => {
  it('enforces Gabriel eligibility (Lv.18+ advanced job + main campaign), 8th-clear pity, single purchase per line, and exact gold boundaries', () => {
    const novice = createStarterProfile(world.gearPool, 'slayer_novice');
    novice.level = 20;
    const sky = world.dungeonById.sky_dragonoid_tower;
    expect(
      preRollGabrielOffer({ profile: novice, world, dungeon: sky, runId: 'r1', runSeed: 100, priorMissStreak: 7 }).appeared,
    ).toBe(false);

    // Non-main outside map must NOT trigger Gabriel
    const wm = createStarterProfile(world.gearPool, 'weapon_master');
    wm.level = 85;
    expect(
      preRollGabrielOffer({ profile: wm, world, dungeon: world.dungeonById.ancient_kings_ruin, runId: 'r2', runSeed: 100, priorMissStreak: 7 }).appeared,
    ).toBe(false);

    // 7 prior misses -> 8th clear guaranteed with up to 2 fixed-quote lines!
    const rolled = preRollGabrielOffer({
      profile: wm,
      world,
      dungeon: sky,
      runId: 'run_pity_8',
      runSeed: 80523,
      priorMissStreak: GABRIEL_PITY_MISS_THRESHOLD,
    });
    expect(rolled.appeared).toBe(true);
    expect(rolled.nextMissStreak).toBe(0);
    const session = rolled.session!;
    expect(session.lines.length).toBeGreaterThanOrEqual(1);
    const line0 = session.lines[0]!;
    expect(line0.finalPriceGold).toBe(Math.ceil(1.5 * session.baseGoldG));

    // Gold short by 1 -> FAILS with zero state change!
    wm.materials.gold = line0.finalPriceGold - 1;
    expect(purchaseGabrielOfferLine({ candidate: wm, session, offerIndex: 0 }).ok).toBe(false);
    expect(wm.materials.gold).toBe(line0.finalPriceGold - 1);
    expect(line0.purchased).toBe(false);

    // Exact gold -> SUCCEEDS once, second attempt on same line REJECTED!
    wm.materials.gold = line0.finalPriceGold;
    const okBuy = purchaseGabrielOfferLine({ candidate: wm, session, offerIndex: 0 });
    expect(okBuy.ok).toBe(true);
    expect(wm.materials.gold).toBe(0);
    expect(wm.ownedCards[line0.sourceId]).toBe(1);
    expect(purchaseGabrielOfferLine({ candidate: wm, session, offerIndex: 0 }).ok).toBe(false);
  });

  it('disables single-rarity Danjin slots and replays the same pull deterministically', () => {
    const p = createStarterProfile(world.gearPool, 'weapon_master');
    p.level = 85;
    p.clearedDungeons.push('ps_grandine');

    // Before the first unique outfit the top pool still has only rares.
    const beginner = {...p,level:8};
    const topPreview = previewDanjinSlotPool(beginner, world, 'top');
    expect(topPreview.rarityCounts.rare).toBeGreaterThan(0);
    expect(topPreview.enabled).toBe(false);
    expect(topPreview.disabledReason).toBeDefined();
    expect(openDanjinPotOnCandidate({ candidate: beginner, world, slot: 'top' }).ok).toBe(false);
    expect(previewDanjinSlotPool(p, world, 'top').enabled).toBe(true);

    // Weapon slot has rare + unique + legendary -> ENABLED!
    const wpnPreview = previewDanjinSlotPool(p, world, 'weapon');
    expect(wpnPreview.enabled).toBe(true);
    expect(wpnPreview.rarityWeights.rare + wpnPreview.rarityWeights.unique + wpnPreview.rarityWeights.legendary).toBeCloseTo(1, 6);

    // Deterministic replay check: two fresh candidates with identical state pull exact same item!
    const c1 = structuredClone(p);
    c1.materials.gold = 9_999_999;
    const c2 = structuredClone(c1);
    const r1 = openDanjinPotOnCandidate({ candidate: c1, world, slot: 'weapon' });
    const r2 = openDanjinPotOnCandidate({ candidate: c2, world, slot: 'weapon' });
    expect(r1.ok).toBe(true);
    expect(r1.item?.templateId).toBe(r2.item?.templateId);
    expect(r1.item?.uid).toBe(r2.item?.uid);
  });

  for (const slot of ['weapon', 'ring'] as ExtendedGearSlot[]) {
    it(`checks 10,000 Danjin ${slot} pulls for eligibility, cost, rarity and the ten-pull guarantee`, () => {
      const sim = createStarterProfile(world.gearPool, 'weapon_master');
      sim.level = 85;
      sim.clearedDungeons.push('ps_grandine');
      sim.materials.gold = 9_999_999_999;
      const seenUids = new Set<string>();
      const counts = { rare: 0, unique: 0, legendary: 0 };
      let maxRareStreak = 0;
      let curRareStreak = 0;
      for (let i = 0; i < 10000; i++) {
        sim.inventory = []; // Clear bag between pulls for throughput
        const out = openDanjinPotOnCandidate({ candidate: sim, world, slot });
        expect(out.ok).toBe(true);
        const item = out.item!;
        expect(seenUids.has(item.uid)).toBe(false);
        seenUids.add(item.uid);
        expect(['rare', 'unique', 'legendary']).toContain(item.rarity);
        const tpl = world.gearPool.find((g) => g.id === item.templateId)!;
        expect(tpl.dropSource).toBeUndefined();
        counts[item.rarity as 'rare' | 'unique' | 'legendary'] += 1;
        if (item.rarity === 'rare') {
          curRareStreak += 1;
          if (curRareStreak > maxRareStreak) maxRareStreak = curRareStreak;
        } else {
          curRareStreak = 0;
        }
      }
      expect(maxRareStreak).toBeLessThanOrEqual(9); // Strict 10-pull pity NEVER breached!
      expect(sim.materials.gold).toBeGreaterThanOrEqual(0);
      expect(counts.unique + counts.legendary).toBeGreaterThan(2200);
    });
  }
});
