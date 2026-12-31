import { describe, expect, it } from 'vitest';
import {
  LEGACY_TOWN_TABS,
  TOWN_PRIMARY_ENTRIES,
  clearTownNavOnCharacterSwitch,
  createInitialTownNav,
  legacyTabFromRoute,
  popTownNav,
  pushTownNav,
  resolveLegacyTownTab,
} from '../src/ui/townRoutes';
import {
  APP_DISPLAY_TITLE,
  WORKSHOP_DISPLAY_NAME,
  classifyJobGroup,
} from '../src/ui/surfaceNames';
import { createStarterProfile, instantiateGear, loadM1CampaignData } from '@core/index';
import { voyageIds } from '@core/voyages';

const m1Data = loadM1CampaignData();

describe('B4-17 & B4-21 · 5 Primary Town Routes, Legacy 13-Tab Adapter, Return Stack & Surface Naming', () => {
  it('exposes exactly 5 primary Town Hub entries in fixed order and maps all 13 legacy tabs cleanly', () => {
    expect(TOWN_PRIMARY_ENTRIES).toHaveLength(5);
    expect(TOWN_PRIMARY_ENTRIES.map((e) => e.id)).toEqual(['map', 'bag', 'skills', 'craft', 'endgame']);

    for (const legacy of LEGACY_TOWN_TABS) {
      const route = resolveLegacyTownTab(legacy);
      const entry = TOWN_PRIMARY_ENTRIES.find((e) => e.id === route.primary);
      expect(entry).toBeDefined();
      expect(entry!.subViews.some((sv) => sv.id === route.sub)).toBe(true);
      expect(legacyTabFromRoute(route)).toBeTruthy();
    }

    // Verify specific Wave3 / legacy mappings
    expect(resolveLegacyTownTab('account')).toEqual({ primary: 'bag', sub: 'vault' });
    expect(resolveLegacyTownTab('journal')).toEqual({ primary: 'map', sub: 'journal' });
    expect(resolveLegacyTownTab('curriculum')).toEqual({ primary: 'skills', sub: 'curriculum' });
    expect(resolveLegacyTownTab('albert')).toEqual({ primary: 'skills', sub: 'albert' });
    expect(resolveLegacyTownTab('squad')).toEqual({ primary: 'endgame', sub: 'squad' });
  });

  it('maintains bounded return stack with stable IDs, graceful fallback for removed gear, and clear on character switch', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    const gear = instantiateGear(m1Data.gearPool[0]!, 'gear_return_test_01');
    profile.inventory.push(gear);

    let nav = createInitialTownNav();
    nav = pushTownNav(nav, { primary: 'bag', sub: 'inventory', gearUid: gear.uid, gearSlot: 'weapon' });
    nav = pushTownNav(nav, { primary: 'craft', sub: 'forge', gearUid: gear.uid, gearSlot: 'weapon' });
    expect(nav.stack).toHaveLength(2);

    // Dismantle/remove gear before popping back -> gracefully degrades gearUid & notifies user!
    profile.inventory = profile.inventory.filter((g) => g.uid !== gear.uid);
    const popped = popTownNav(nav, profile.inventory);
    expect(popped.current.primary).toBe('bag');
    expect(popped.current.sub).toBe('inventory');
    expect(popped.current.gearUid).toBeUndefined();
    expect(popped.notice).toContain('原定位装备已移出');

    // Empty stack returns cleanly to primary map/dungeons without mutating anything
    const backToMap = popTownNav({ current: { primary: 'endgame', sub: 'hell' }, stack: [], notice: null });
    expect(backToMap.current).toEqual({ primary: 'map', sub: 'dungeons' });

    // Character switch clears all prior character-scoped nav state
    const switched = clearTownNavOnCharacterSwitch();
    expect(switched.current).toEqual({ primary: 'map', sub: 'dungeons' });
    expect(switched.stack).toHaveLength(0);
  });

  it('unifies surface display titles, workshop naming, and 3-tier job grouping consistently', () => {
    expect(APP_DISPLAY_TITLE).toBe('潮痕远征');
    expect(WORKSHOP_DISPLAY_NAME).toBe('托伦装备制作');
    expect(classifyJobGroup('slayer_novice')).toBe('classic_t0');
    expect(classifyJobGroup('weapon_master')).toBe('classic_t0');
    expect(classifyJobGroup('avenger')).toBe('classic_t0');
    expect(classifyJobGroup('sword_master')).toBe('other_base');
    expect(classifyJobGroup('kunoichi')).toBe('other_base');
    expect(classifyJobGroup(voyageIds[0]!)).toBe('extended');
  });
});
