import { caption } from '@core/displayNames';
import type { DungeonDifficulty, ExtendedGearSlot, OwnedGearInstance } from '@core/progression';
import type { ClassId } from '@core/types';
import type { TownSection } from './townDirectory';

export type TownPrimaryId = 'map' | 'bag' | 'skills' | 'craft' | 'endgame';
export type TownArrival = 'map' | 'job' | 'albert' | 'awakening' | 'curriculum' | 'dispatch' | 'reward' | 'arena' | 'replay' | 'despair' | 'illusion' | 'tower' | 'anton';

export function townArrivalRoute(arrival:TownArrival):TownNavLocation {
  if(arrival==='dispatch')return {primary:'endgame',sub:'squad'};
  if(arrival==='replay')return {primary:'endgame',sub:'arena',section:'replay'};
  if(arrival==='despair'||arrival==='illusion')return {primary:'endgame',sub:'tower',section:arrival};
  if(arrival==='arena'||arrival==='tower'||arrival==='anton')return {primary:'endgame',sub:arrival};
  return arrival==='map'||arrival==='reward' ? {primary:'map',sub:'dungeons'} :
    {primary:'skills',sub:arrival==='albert'||arrival==='curriculum'?arrival:'job',
      ...(arrival==='awakening'?{section:'awakening' as const}:{})};
}

export type LegacyTownTab =
  | 'dungeons'
  | 'journal'
  | 'bag'
  | 'account'
  | 'job'
  | 'build'
  | 'curriculum'
  | 'forge'
  | 'workshop'
  | 'hell'
  | 'tower'
  | 'arena'
  | 'anton';

export type TownSubViewId =
  | 'dungeons'
  | 'journal'
  | 'inventory'
  | 'equipment'
  | 'vault'
  | 'job'
  | 'build'
  | 'curriculum'
  | 'albert'
  | 'quickslots'
  | 'forge'
  | 'workshop'
  | 'hell'
  | 'tower'
  | 'arena'
  | 'anton'
  | 'squad';

export interface TownPrimaryEntry {
  readonly id: TownPrimaryId;
  readonly label: string;
  readonly details: string;
  readonly icon: string;
  readonly defaultSub: TownSubViewId;
  readonly subViews: readonly { readonly id: TownSubViewId; readonly label: string }[];
}

/** B4-17: Fixed-order 5 primary Town Hub entries (replaces legacy 12-button sidebar while preserving 100% of capabilities). */
export const TOWN_PRIMARY_ENTRIES: readonly TownPrimaryEntry[] = [
  {
    id: 'map',
    label: '出征地图',
    details: '继续攻略 · 全战役选图 · 街区向导 · 冒险手记',
    icon: 'portal',
    defaultSub: 'dungeons',
    subViews: [
      { id: 'dungeons', label: '战役出征' },
      { id: 'journal', label: '冒险手记' },
    ],
  },
  {
    id: 'bag',
    label: '角色背包与配装',
    details: '综合属性 · 装备行囊 · 16槽部位 · 账号金库',
    icon: 'crates',
    defaultSub: 'inventory',
    subViews: [
      { id: 'inventory', label: '行囊与配装' },
      { id: 'equipment', label: '穿戴与套装' },
      { id: 'vault', label: '账号共享金库' },
    ],
  },
  {
    id: 'skills',
    label: '技能与转职',
    details: caption("职业导师 · 技能树/护石/符文 · 71实练 · 洛奇借技 · 快捷栏"),
    icon: 'spellbook',
    defaultSub: 'build',
    subViews: [
      { id: 'build', label: '技能与加点' },
      { id: 'quickslots', label: '快捷栏与指令' },
      { id: 'job', label: '转职与觉醒' },
      { id: 'curriculum', label: '职业实练' },
      { id: 'albert', label: caption("洛奇偷师") },
    ],
  },
  {
    id: 'craft',
    label: '强化与工坊',
    details: caption("塔薇强化锻造 · 四大副职业工坊 · 托伦装备制作 · 芙宁旅馆"),
    icon: 'kiln-mine',
    defaultSub: 'forge',
    subViews: [
      { id: 'forge', label: caption("塔薇强化锻造") },
      { id: 'workshop', label: '工坊制作与升级' },
    ],
  },
  {
    id: 'endgame',
    label: '终局与图鉴',
    details: caption("深渊图鉴 · 亡者三塔 · 岑岳武道馆 · 烬背攻坚 · 支援与守备编队"),
    icon: 'throne',
    defaultSub: 'hell',
    subViews: [
      { id: 'hell', label: '深渊与远古图鉴' },
      { id: 'tower', label: '亡者三塔' },
      { id: 'arena', label: '武道馆与回放' },
      { id: 'anton', label: caption("烬背攻坚") },
      { id: 'squad', label: '冒险团与编队' },
    ],
  },
] as const;

export const LEGACY_TOWN_TABS: readonly LegacyTownTab[] = [
  'dungeons',
  'journal',
  'bag',
  'account',
  'job',
  'build',
  'curriculum',
  'forge',
  'workshop',
  'hell',
  'tower',
  'arena',
  'anton',
] as const;

export interface TownRoute {
  primary: TownPrimaryId;
  sub: TownSubViewId;
}

/** Resolve ANY of the 13 legacy TownTab values (or new primary/sub aliases) into the 5-entry TownRoute cleanly. */
export function resolveLegacyTownTab(legacyTab: string): TownRoute {
  switch (legacyTab) {
    case 'map':
    case 'dungeons':
      return { primary: 'map', sub: 'dungeons' };
    case 'journal':
    case 'journey':
      return { primary: 'map', sub: 'journal' };
    case 'bag':
    case 'inventory':
      return { primary: 'bag', sub: 'inventory' };
    case 'account':
    case 'vault':
      return { primary: 'bag', sub: 'vault' };
    case 'equipment':
      return { primary: 'bag', sub: 'equipment' };
    case 'job':
      return { primary: 'skills', sub: 'job' };
    case 'skills':
    case 'build':
      return { primary: 'skills', sub: 'build' };
    case 'curriculum':
      return { primary: 'skills', sub: 'curriculum' };
    case 'albert':
    case 'albert_steal':
      return { primary: 'skills', sub: 'albert' };
    case 'quickslots':
      return { primary: 'skills', sub: 'quickslots' };
    case 'craft':
    case 'forge':
      return { primary: 'craft', sub: 'forge' };
    case 'workshop':
    case 'linus':
    case 'tavern':
      return { primary: 'craft', sub: 'workshop' };
    case 'endgame':
    case 'hell':
      return { primary: 'endgame', sub: 'hell' };
    case 'tower':
      return { primary: 'endgame', sub: 'tower' };
    case 'arena':
      return { primary: 'endgame', sub: 'arena' };
    case 'anton':
      return { primary: 'endgame', sub: 'anton' };
    case 'squad':
      return { primary: 'endgame', sub: 'squad' };
    default:
      return { primary: 'map', sub: 'dungeons' };
  }
}

/** Map a TownRoute back to a compatible LegacyTownTab identifier for existing internal content views. */
export function legacyTabFromRoute(route: TownRoute): LegacyTownTab {
  switch (route.sub) {
    case 'dungeons':
      return 'dungeons';
    case 'journal':
      return 'journal';
    case 'inventory':
    case 'equipment':
    case 'vault':
      return 'bag';
    case 'job':
      return 'job';
    case 'build':
    case 'albert':
    case 'quickslots':
      return 'build';
    case 'curriculum':
      return 'curriculum';
    case 'forge':
      return 'forge';
    case 'workshop':
      return 'workshop';
    case 'hell':
      return 'hell';
    case 'tower':
      return 'tower';
    case 'arena':
      return 'arena';
    case 'anton':
    case 'squad':
      return 'anton';
  }
}

/** Short-term navigation entry: stores ONLY stable IDs — NEVER DOM nodes, engines, or full profile objects! */
export interface TownNavLocation {
  primary: TownPrimaryId;
  sub: TownSubViewId;
  section?: TownSection;
  regionFilter?: string;
  difficulty?: DungeonDifficulty;
  dungeonId?: string;
  gearUid?: string;
  gearSlot?: ExtendedGearSlot;
  gearTemplate?: string;
  raidUpgrade?: boolean;
  mentorJob?: ClassId;
  returnFocusId?: string;
}

export interface TownNavState {
  current: TownNavLocation;
  stack: TownNavLocation[];
  notice: string | null;
}

/** Transient scene return point. Never persisted in a game save or shared with another hero. */
export interface TownVisit {
  characterId: string;
  nav: TownNavState;
  scroll: WeakMap<TownNavLocation, number>;
  region: string;
  street?:import('@core/index').TownDistrictId;
  stage?: string;
  difficulty: DungeonDifficulty;
  drillFilter: string;
  drillQuery: string;
  mapFilter: import('./stageBrowser').MapFilter;
  mapQuery: string;
  forgeSlot: ExtendedGearSlot;
  forgeUid: string;
}

export function createInitialTownNav(initial: TownNavLocation = { primary: 'map', sub: 'dungeons' }): TownNavState {
  return { current: initial, stack: [], notice: null };
}

/** Push a new location onto the bounded navigation stack (max depth 16, deduplicating identical top). */
export function pushTownNav(state: TownNavState, next: TownNavLocation): TownNavState {
  const same =
    state.current.primary === next.primary &&
    state.current.sub === next.sub &&
    state.current.section === next.section &&
    state.current.gearUid === next.gearUid &&
    state.current.gearSlot === next.gearSlot &&
    state.current.gearTemplate === next.gearTemplate &&
    state.current.raidUpgrade === next.raidUpgrade &&
    state.current.dungeonId === next.dungeonId;
  if (same) return { ...state, current: next, notice: null };
  const stack = [...state.stack, state.current].slice(-16);
  return { current: next, stack, notice: null };
}

/** Pop back to previous navigation source (if stack empty, return to primary map/dungeons without mutating anything!). */
export function popTownNav(
  state: TownNavState,
  availableGear?: readonly OwnedGearInstance[],
): TownNavState {
  if (state.stack.length === 0) {
    if (state.current.primary === 'map' && state.current.sub === 'dungeons') {
      return { ...state, notice: null };
    }
    return { current: { primary: 'map', sub: 'dungeons' }, stack: [], notice: null };
  }
  const prev = state.stack[state.stack.length - 1]!;
  const rest = state.stack.slice(0, -1);
  // Gracefully degrade if a referenced gearUid was dismantled/stored/sold!
  if (prev.gearUid && availableGear && !availableGear.some((g) => g.uid === prev.gearUid)) {
    const degraded: TownNavLocation = { ...prev, gearUid: undefined };
    return {
      current: degraded,
      stack: rest,
      notice: '原定位装备已移出当前槽位，已回退至对应分区。',
    };
  }
  return { current: prev, stack: rest, notice: null };
}

/** Clear all character-scoped navigation state cleanly on character switch! */
export function clearTownNavOnCharacterSwitch(): TownNavState {
  return createInitialTownNav({ primary: 'map', sub: 'dungeons' });
}
