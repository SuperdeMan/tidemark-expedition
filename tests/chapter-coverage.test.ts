import { describe, expect, it } from 'vitest';
import {
  createStarterProfile,
  loadM1CampaignData,
} from '@core/index';
import {
  allMainChapterIds,
  campaignMaps,
  chapterLetter,
  chapterReflection,
  getExpandedChapters,
} from '@core/journey';
import { branchReward } from '@core/sideRoutes';

const world = loadM1CampaignData();

describe('C4a · 66/66 Main-Story Chapter Letters, Post-Clear Reflections & 18 Outside Map Isolation', () => {
  it('covers all 66 main-story campaign maps with zero missing, zero duplicate, and zero bleed onto 18 outside maps', () => {
    const main = campaignMaps(world);
    const outside = world.dungeons.filter((d) => !main.includes(d));
    expect(main).toHaveLength(66);
    expect(outside).toHaveLength(18);
    expect(getExpandedChapters()).toHaveLength(56);
    expect(allMainChapterIds()).toHaveLength(66);

    const p = createStarterProfile(world.gearPool, 'weapon_master');
    const seenLines = new Set<string>();
    for (const d of main) {
      const letter = chapterLetter(p, d.id, 28);
      expect(letter, `missing letter for ${d.id}`).toBeDefined();
      expect(letter!.speaker.trim().length).toBeGreaterThan(0);
      expect(letter!.line.trim().length).toBeGreaterThan(2);
      expect(seenLines.has(letter!.line), `duplicate letter on ${d.id}`).toBe(false);
      seenLines.add(letter!.line);
      // Un-cleared stage has NO post-clear reflection
      expect(chapterReflection(p, d.id)).toBeNull();
    }

    // All 18 outside maps (ancient, true_ancient, otherverse, anton_raid) MUST NOT match main letters!
    for (const d of outside) {
      expect(chapterLetter(p, d.id, 28), `outside map ${d.id} got letter`).toBeUndefined();
    }
  });

  it('preserves gf_mirkwood lantern-seal branch, switches mechanism hints cleanly for v27, and shows reflection only after clear', () => {
    const p = createStarterProfile(world.gearPool, 'weapon_master');
    const unsealed = chapterLetter(p, 'gf_mirkwood', 28);
    p.journey = { runs: 1, ticks: 0, recent: [], best: {}, trails: { lorien_deep: { visits: 1, sealed: true } } };
    const sealed = chapterLetter(p, 'gf_mirkwood', 28);
    expect(sealed?.line).not.toBe(unsealed?.line);

    // Mechanism-linked letter adapts cleanly when viewed under legacy v27 rules
    const skyV28 = chapterLetter(p, 'sky_dark_corridor', 28)!;
    const skyV27 = chapterLetter(p, 'sky_dark_corridor', 27)!;
    expect(skyV28.line).toContain('烛台');
    expect(skyV27.line).not.toContain('烛台');

    // After clearing stage, chapterLetter stops popping and chapterReflection unlocks!
    p.clearedDungeons.push('sky_dragonoid_tower');
    expect(chapterLetter(p, 'sky_dragonoid_tower', 28)).toBeUndefined();
    const ref = chapterReflection(p, 'sky_dragonoid_tower');
    expect(ref?.speaker).toBe('绮珊');
    expect(ref?.after).toContain('拓片');

    // Verify 17 total side-route branches still intact (14 main + 3 outside)
    const branches = world.dungeons.filter((d) => branchReward(d.id));
    expect(branches).toHaveLength(17);
  });
});
