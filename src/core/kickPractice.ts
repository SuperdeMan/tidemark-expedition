import { DungeonRunEngine } from './dungeonRun';
import type { M1CampaignData } from './m1Data';
import { createStarterProfile, instantiateGear } from './progression';
import type { SimulationConfigData } from './simulation';

/** A repeatable opening formation using the actual Vilmark entry room, difficulty and four monsters. */
export function createKickPractice(coreData: SimulationConfigData, m1Data: M1CampaignData) {
  const dungeon = m1Data.dungeonById.ancient_vilmark;
  const profile = createStarterProfile(m1Data.gearPool);
  profile.jobId = 'striker';
  profile.level = 55;
  profile.awakeningTier = 1;
  profile.materials.colorlessCubes = 10;
  const glove = m1Data.gearPool.find((g) => g.id === 'm2_wpn_sky_glove')!;
  profile.equipped.weapon = instantiateGear(glove, 'kick-practice-glove');
  profile.extendedEquipped = { ...profile.extendedEquipped, weapon: profile.equipped.weapon };
  const engine = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    difficulty: 'slayer',
    seed: 3729,practice:true,
    dungeon: { ...dungeon, rooms: [{ ...dungeon.rooms[0], doors: [] }] },
  });
  const p = engine.player;
  p.x = 570;
  p.y = 391;
  p.facing = 1;
  const formation: Record<string, readonly (readonly [number, number])[]> = {
    mob_tau_guard: [
      [108, -14],
      [-94, 7],
    ],
    elite_goblin_captain: [
      [-154, -65],
      [296, 86],
    ],
  };
  for (const [species, offsets] of Object.entries(formation)) {
    const group = engine.enemies.filter((e) => e.def.id === species);
    group.forEach((e, i) => {
      const offset = offsets[i];
      if (!offset) return;
      e.x = p.x + offset[0];
      e.y = p.y + offset[1];
      e.facing = e.x >= p.x ? -1 : 1;
    });
  }
  engine.waitingForPracticeInput = true;
  engine.roomTransitionBanner = null;
  return engine;
}
