import { describe, expect, it } from 'vitest';
import {
  CORE_TOWN_RESIDENTS,
  DISTRICT_RESIDENT_IDS,
  REGIONAL_TOWN_RESIDENTS,
  claimTownKeepsake,
  createStarterProfile,
  evaluateTownEvolution,
  getResidentsForDistrict,
  loadM1CampaignData,
} from '@core/index';

const world = loadM1CampaignData();

describe('C4a · 6 Regional NPCs, 10 Walkable Streets & 4 Character-Scoped Town Evolutions', () => {
  it('preserves original 7 core residents by stable ID and anchors the 6 new regional NPCs to their exact districts', () => {
    expect(CORE_TOWN_RESIDENTS.map((r) => r.id)).toEqual([
      'seria', 'gsd', 'kiri', 'grandis', 'fengzhen', 'linus', 'anton_cmd',
    ]);
    expect(REGIONAL_TOWN_RESIDENTS.map((r) => r.id)).toEqual([
      'sharan', 'ophelia', 'klonter', 'sosia', 'siran', 'melvin',
    ]);
    expect(Object.keys(DISTRICT_RESIDENT_IDS)).toHaveLength(10);

    expect(getResidentsForDistrict('west_coast').map((r) => r.id)).toContain('sharan');
    expect(getResidentsForDistrict('west_coast').map((r) => r.id)).toContain('ophelia');
    expect(getResidentsForDistrict('underfoot').map((r) => r.id)).toContain('klonter');
    expect(getResidentsForDistrict('hendon_myre').map((r) => r.id)).toContain('sosia');
    expect(getResidentsForDistrict('shonan').map((r) => r.id)).toContain('siran');
    expect(getResidentsForDistrict('ghent').map((r) => r.id)).toContain('melvin');
    expect(getResidentsForDistrict('noblesky').map((r) => r.id)).toContain('melvin');
    // Regional NPCs are NOT copied onto unrelated streets!
    expect(getResidentsForDistrict('elvengard').map((r) => r.id)).not.toContain('sharan');
    expect(getResidentsForDistrict('elvengard').map((r) => r.id)).not.toContain('melvin');
  });

  it('evaluates all 4 town evolutions cleanly per character with idempotent keepsakes and rotating 4 Blade Masters', () => {
    const p1 = createStarterProfile(world.gearPool, 'weapon_master');
    p1.characterId = 'char_one';
    const p2 = createStarterProfile(world.gearPool, 'berserker');
    p2.characterId = 'char_two';

    // 1. Lorien alone does NOT purify Elvengard; gf_shadow_thunderland DOES!
    p1.clearedDungeons.push('lorien_1');
    expect(evaluateTownEvolution(p1).elvengard.wreathVisible).toBe(false);
    p1.clearedDungeons.push('gf_shadow_thunderland');
    expect(evaluateTownEvolution(p1).elvengard.wreathVisible).toBe(true);
    expect(evaluateTownEvolution(p1).elvengard.linusQuickEngraveVisible).toBe(true);
    expect(evaluateTownEvolution(p2).elvengard.wreathVisible).toBe(false); // Isolated by characterId!

    // 2. beh_second_spine unlocks claimable keepsake (NEVER auto-claimed on load, never occupies gear slots!)
    p1.clearedDungeons.push('beh_second_spine');
    expect(evaluateTownEvolution(p1).westCoast.tentacleKeepsakeState).toBe('claimable');
    const equipBefore = JSON.stringify(p1.equipped);
    expect(claimTownKeepsake(p1, 'lotus_tentacle_specimen').ok).toBe(true);
    expect(claimTownKeepsake(p1, 'lotus_tentacle_specimen').alreadyClaimed).toBe(true);
    expect(evaluateTownEvolution(p1).westCoast.tentacleKeepsakeState).toBe('claimed');
    expect(JSON.stringify(p1.equipped)).toBe(equipBefore);

    // 3. Moonlight Tavern trophies & 4 Blade Masters rotation (requires BOTH ruins + skasa)
    p1.clearedDungeons.push('ancient_kings_ruin');
    const midTavern = evaluateTownEvolution(p1).hendonMyreTavern;
    expect(midTavern.borodinHornDisplayed).toBe(true);
    expect(midTavern.skasaScaleDisplayed).toBe(false);
    expect(midTavern.bladeMastersUnlocked).toBe(false);

    p1.clearedDungeons.push('snow_skasa_lair');
    const fullTavern = evaluateTownEvolution(p1, ['aganzo', 'vaughn', 'siran', 'bwanga']).hendonMyreTavern;
    expect(fullTavern.bladeMastersUnlocked).toBe(true);
    expect(fullTavern.availableBladeMasters).toHaveLength(4);
    expect(fullTavern.activeBladeMaster?.rewardsOnSpar).toBe(false);
    // Zero contracted Blade Masters -> cleanly shows none
    expect(evaluateTownEvolution(p1, []).hendonMyreTavern.activeBladeMaster).toBeNull();

    // 4. Ghent transition (gh_south_gate only) vs full rebuild (+ oc_kartel_hq)
    p1.clearedDungeons.push('gh_south_gate');
    expect(evaluateTownEvolution(p1).ghent.stage).toBe('mech_returned');
    expect(evaluateTownEvolution(p1).ghent.victoryBannerRaised).toBe(false);
    p1.clearedDungeons.push('oc_kartel_hq');
    expect(evaluateTownEvolution(p1).ghent.stage).toBe('rebuilt');
    expect(evaluateTownEvolution(p1).ghent.bulletHolesRepaired).toBe(true);
    expect(evaluateTownEvolution(p1).ghent.plazaMechVisible).toBe(true);
  });
});
