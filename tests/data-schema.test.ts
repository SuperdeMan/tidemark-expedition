import { describe, expect, it } from 'vitest';
import {
  buildDeathTowerFloorDungeon, buildDespairTowerFloorDungeon, buildIllusionTowerFloorDungeon,
  getVisibleSkillCatalog, loadM1CampaignData, loadValidatedGameData, projectClassSkillsForRules,
} from '@core/index';

describe('Data Schema', () => {
  it('resolves every generated tower enemy before loading its visual bundle', () => {
    const monsters=loadM1CampaignData().monsterById;
    const towers=[
      ...Array.from({length:45},(_,i)=>buildDeathTowerFloorDungeon(i+1)),
      ...Array.from({length:100},(_,i)=>buildDespairTowerFloorDungeon(i+1)),
      ...Array.from({length:25},(_,i)=>buildIllusionTowerFloorDungeon(i+1)),
    ];
    for(const floor of towers)for(const room of floor.rooms)for(const spawn of room.spawns){
      expect(monsters[spawn.split(':')[0]],floor.id+' '+spawn).toBeDefined();
    }
  });
  it('validates 71 class packs and 90 weapons across 43 weapon subtypes', () => {
    const data = loadValidatedGameData();
    expect(data.weapons).toHaveLength(90);
    expect(new Set(data.weapons.map(w=>w.weaponSubType)).size).toBe(43);
    expect(data.accessories).toHaveLength(4);
    const classKeys = Object.keys(data.classPacks) as Array<keyof typeof data.classPacks>;
    expect(classKeys).toHaveLength(71);
    for (const cid of classKeys) {
      const pack = data.classPacks[cid];
      expect(pack.skills, `${cid} raw pack must preserve 14 historical skills (X..Y)`).toHaveLength(14);
      const r35 = projectClassSkillsForRules(pack, data.v36SkillExtensions?.[cid] ?? [], 35);
      expect(r35, `${cid} rules=35 projection must strictly equal 14 skills`).toHaveLength(14);
      const r36 = projectClassSkillsForRules(pack, data.v36SkillExtensions?.[cid] ?? [], 36);
      expect(r36.length, `${cid} rules=36 projection must have >= 14 skills`).toBeGreaterThanOrEqual(14);
      expect(new Set(r36.map((s) => s.id)).size, `${cid} rules=36 skill IDs must be unique`).toBe(r36.length);
      // Verify 35 -> 36 -> 35 round-trip never mutates raw pack or pollutes rules=35 cache
      const r35Again = getVisibleSkillCatalog(cid, 35, { coreData: data });
      expect(r35Again).toHaveLength(14);
      expect(pack.skills).toHaveLength(14);
    }
    expect(data.targets).toHaveLength(3);
  });
});
