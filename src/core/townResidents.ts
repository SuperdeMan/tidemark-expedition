import { caption } from './displayNames';
export type TownDistrictId =
  | 'elvengard'
  | 'hendon_myre'
  | 'west_coast'
  | 'underfoot'
  | 'ghent'
  | 'shonan'
  | 'noblesky'
  | 'ridge'
  | 'observatory'
  | 'quay';

export interface TownResidentDef {
  readonly id: string;
  readonly legacyIndex?: number;
  readonly name: string;
  readonly role: string;
  readonly x: number;
  readonly color: string;
  readonly targetTab: string;
  readonly action?: 'dojo' | 'studio';
  readonly regionalHome?: readonly TownDistrictId[];
  readonly dialogueSummary?: string;
}

/** Original 7 stable-ID town residents (preserving exact legacy index ordering 0..6!). */
export const CORE_TOWN_RESIDENTS: readonly TownResidentDef[] = Object.freeze([
  { id: 'seria', legacyIndex: 0, name: '芙宁', role: '旅馆/初见引导', x: 110, color: '#ff9eb0', targetTab: 'workshop' },
  { id: 'gsd', legacyIndex: 1, name: '盲剑师', role: '缚刃者转职/觉醒', x: 245, color: '#8cf0ff', targetTab: 'job' },
  { id: 'kiri', legacyIndex: 2, name: '塔薇', role: '强化/锻造', x: 385, color: '#ffd43b', targetTab: 'forge' },
  { id: 'grandis', legacyIndex: 3, name: '瑟琳', role: '深渊/史诗图鉴', x: 525, color: '#c47cff', targetTab: 'hell' },
  { id: 'fengzhen', legacyIndex: 4, name: '岑岳', role: '修炼场/武道馆', x: 665, color: '#6df59a', targetTab: 'arena', action: 'dojo' },
  { id: 'linus', legacyIndex: 5, name: '托伦', role: '装备制作/背包金库', x: 805, color: '#ffae38', targetTab: 'bag' },
  { id: 'anton_cmd', legacyIndex: 6, name: '皇女亲卫', role: '烬背攻坚', x: 945, color: '#ff5470', targetTab: 'anton' },
]);

/** C4-25: 6 new regional NPCs anchored exclusively to their campaign districts. */
export const REGIONAL_TOWN_RESIDENTS: readonly TownResidentDef[] = Object.freeze([
  {
    id: 'sharan',
    name: '绮珊',
    role: '西湾魔法师公会 · 云阶之城线索',
    x: 190,
    color: '#b69cff',
    targetTab: 'job',
    regionalHome: ['west_coast'],
    dialogueSummary: caption("整理云阶之城塔门拓片与魔法职业转职指引。"),
  },
  {
    id: 'ophelia',
    name: '领航员弥夏',
    role: '西海岸领航员 · 港口纪念',
    x: 730,
    color: '#88e3ff',
    targetTab: 'journey',
    regionalHome: ['west_coast'],
    dialogueSummary: '保管灯船来信与潮壳触须标本。',
  },
  {
    id: 'klonter',
    name: '伊铎',
    role: '幽裔使者 · 幽石城增幅工坊',
    x: 610,
    color: '#d48cff',
    targetTab: 'forge',
    regionalHome: ['underfoot'],
    dialogueSummary: caption("整理幽石城巡队来信，直达增幅与锻造工坊。"),
  },
  {
    id: 'sosia',
    name: '弥芙',
    role: '弯月酒馆老板娘 · 北沼旧城与白锋四剑客',
    x: 455,
    color: '#ff96c5',
    targetTab: 'tavern',
    regionalHome: ['hendon_myre'],
    dialogueSummary: '招待冒险家，陈列遗迹断角、冰龙鳞片与白锋四剑客席位。',
  },
  {
    id: 'siran',
    name: '白岭',
    role: '青漪白锋剑客 · 时隙之门与切磋',
    x: 590,
    color: '#8ad8ff',
    targetTab: 'arena',
    regionalHome: ['shonan'],
    dialogueSummary: caption("回顾时隙之门线索，说明二觉条件并接受无奖切磋。"),
  },
  {
    id: 'melvin',
    name: '柯伦·莱德',
    role: '皇都技术局 · 岚京战报与发电站',
    x: 490,
    color: '#ffbf66',
    targetTab: 'workshop',
    regionalHome: ['ghent', 'noblesky'],
    dialogueSummary: caption("汇总岚京防线战报、AT-5T 机甲回收与星环号末段通讯。"),
  },
]);

export const ALL_TOWN_RESIDENTS: readonly TownResidentDef[] = Object.freeze([
  ...CORE_TOWN_RESIDENTS,
  ...REGIONAL_TOWN_RESIDENTS,
]);

export const TOWN_RESIDENT_BY_ID: Readonly<Record<string, TownResidentDef>> = Object.freeze(
  Object.fromEntries(ALL_TOWN_RESIDENTS.map((r) => [r.id, r])),
);

/** Stable per-district resident IDs across all 10 walkable Tidemark streets. */
export const DISTRICT_RESIDENT_IDS: Readonly<Record<TownDistrictId, readonly string[]>> = Object.freeze({
  elvengard: ['seria', 'linus', 'fengzhen', 'gsd'],
  hendon_myre: ['seria', 'gsd', 'kiri', 'sosia', 'grandis', 'fengzhen', 'linus', 'anton_cmd'],
  west_coast: ['sharan', 'kiri', 'grandis', 'seria', 'ophelia', 'fengzhen', 'linus'],
  underfoot: ['gsd', 'grandis', 'klonter', 'linus', 'kiri'],
  ghent: ['anton_cmd', 'melvin', 'kiri', 'seria', 'linus'],
  shonan: ['fengzhen', 'siran', 'gsd', 'seria', 'grandis'],
  noblesky: ['anton_cmd', 'melvin', 'seria', 'kiri', 'grandis', 'linus'],
  ridge: ['linus', 'seria', 'fengzhen', 'gsd'],
  observatory: ['grandis', 'kiri', 'fengzhen', 'seria'],
  quay: ['kiri', 'linus', 'anton_cmd', 'seria', 'fengzhen'],
});

export const RESIDENT_PORTRAIT_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  sharan: 'grandis',
  ophelia: 'seria',
  klonter: 'linus',
  sosia: 'seria',
  siran: 'gsd',
  melvin: 'kiri',
});

export function resolveResidentPortraitId(id: string): string {
  return RESIDENT_PORTRAIT_ALIASES[id] ?? id;
}

export function getResidentsForDistrict(districtId: TownDistrictId): readonly TownResidentDef[] {
  const ids = DISTRICT_RESIDENT_IDS[districtId] ?? DISTRICT_RESIDENT_IDS.hendon_myre;
  return ids.map((id) => TOWN_RESIDENT_BY_ID[id]).filter((r): r is TownResidentDef => Boolean(r));
}
