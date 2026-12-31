import { displayText, skillName } from "./displayNames";
import { resolveVoyageDerivativeForRules } from './voyageDerivatives';
import {
  CURRENT_WEAPON_RULES,
  type BaseClassId,
  type ClassId,
  type ClassSkillPack,
  type ElementType,
  type SkillBuffEffect,
  type SkillDefinition,
  type SkillHitEvent,
  type WeaponSubType,
} from './types';

export type VoyageFormV35 =
  | 'rush'
  | 'wave'
  | 'snare'
  | 'arc'
  | 'pounce'
  | 'salvo'
  | 'ward'
  | 'blink'
  | 'storm'
  | 'break'
  | 'beam'
  | 'fall';
type Form = VoyageFormV35;
export type FormV36 =
  | VoyageFormV35
  | 'summon_ai'
  | 'support_aura'
  | 'counter_dash'
  | 'transform_afterform';
export type Resource = 'tempo' | 'prism' | 'guard' | 'spark';
export type ResourceV36 = Resource | 'swarm' | 'chorus' | 'mark' | 'overheat';
export type CadenceProfile = 'agile' | 'balanced' | 'heavy' | 'tactical';
export type VoyageTag = 'grab' | 'summon' | 'support' | 'aerial' | 'back_attack' | 'transform';
export type VoyageTierV36 = 'T1' | 'T2' | 'T3' | 'T4';
export type DisplayTitleMode = 'dual' | 'voyage' | 'classic_alias';
export type VoyageDamageTrack = 'physical' | 'magical';
export type VoyageDamageScaling = 'percent' | 'fixed';
export type ClassBaseStats = ClassSkillPack['baseStats'];
export const VOYAGE_FIXED_CONV_RATIO = 12;

export type VoyageRegularSlotKey = 'A' | 'S' | 'D' | 'F' | 'H' | 'Q' | 'W' | 'E';
export type VoyageHighSlotKey = 'Q' | 'W' | 'E' | 'R' | 'T' | 'Y';

export interface SchoolV36 {
  index: number;
  name: string;
  template: BaseClassId;
  weapon: WeaponSubType;
  element: ElementType;
  color: number;
  resource: Resource;
  capacity: number;
  reach: number;
  opener: VoyageFormV35;
  middle: VoyageFormV35;
  finish: VoyageFormV35;
  power: string;
  damageTrack: VoyageDamageTrack;
  damageScaling?: VoyageDamageScaling;
  /** Layer 0 ability permission tags (never hardcodes specific slots). */
  tags: readonly VoyageTag[];
  /** Layer 2 5-Form 8 regular active slot forms (weaponRules >= 36). */
  slotForms: Readonly<Record<VoyageRegularSlotKey, FormV36>>;
  /** Layer 2 cadence curve profile (weaponRules >= 36). */
  cadence: CadenceProfile;
  /** Layer 2 8-family specialized resource (weaponRules >= 36). */
  resourceV36: ResourceV36;
  /** Pure UI display alias (ADR-4: NEVER enters deterministic hash or combat logic). */
  classicAliasCn: string;
  /** Pure UI high-slot display titles (ADR-4: NEVER enters deterministic hash or combat logic). */
  highSlotTitles: Readonly<Record<VoyageHighSlotKey, string>>;
}

type School = SchoolV36;

export interface CadenceSpecV36 {
  readonly cdMult: number;
  readonly dmgMult: number;
  readonly frameMult: number;
  readonly buffDurationSec: number;
  readonly skillAtkBasePct: number;
  readonly attackSpeedPct: number;
  readonly moveSpeedPct: number;
  readonly critPct: number;
  readonly critDmgPct: number;
  readonly grantsStartupSuperArmor: boolean;
  readonly poiseMult: number;
  readonly fieldDurationMult: number;
  readonly drPct: number;
}

export const CADENCE_PROFILES_V36: Readonly<Record<CadenceProfile, CadenceSpecV36>> = Object.freeze({
  agile: {
    cdMult: 0.75,
    dmgMult: 0.82,
    frameMult: 0.84,
    buffDurationSec: 24,
    skillAtkBasePct: 8,
    attackSpeedPct: 16,
    moveSpeedPct: 14,
    critPct: 12,
    critDmgPct: 0,
    grantsStartupSuperArmor: false,
    poiseMult: 1.0,
    fieldDurationMult: 1.0,
    drPct: 0,
  },
  balanced: {
    cdMult: 1.0,
    dmgMult: 1.0,
    frameMult: 1.0,
    buffDurationSec: 24,
    skillAtkBasePct: 12,
    attackSpeedPct: 10,
    moveSpeedPct: 10,
    critPct: 0,
    critDmgPct: 12,
    grantsStartupSuperArmor: false,
    poiseMult: 1.0,
    fieldDurationMult: 1.0,
    drPct: 0,
  },
  heavy: {
    cdMult: 1.25,
    dmgMult: 1.22,
    frameMult: 1.14,
    buffDurationSec: 24,
    skillAtkBasePct: 14,
    attackSpeedPct: 4,
    moveSpeedPct: 4,
    critPct: 0,
    critDmgPct: 0,
    grantsStartupSuperArmor: true,
    poiseMult: 1.25,
    fieldDurationMult: 1.0,
    drPct: 0,
  },
  tactical: {
    cdMult: 0.92,
    dmgMult: 0.95,
    frameMult: 0.96,
    buffDurationSec: 28,
    skillAtkBasePct: 10,
    attackSpeedPct: 6,
    moveSpeedPct: 6,
    critPct: 0,
    critDmgPct: 0,
    grantsStartupSuperArmor: false,
    poiseMult: 1.0,
    fieldDurationMult: 1.35,
    drPct: 12,
  },
});

function defaultSlotForms(
  opener: VoyageFormV35,
  middle: VoyageFormV35,
  finish: VoyageFormV35,
  resource: Resource,
): Readonly<Record<VoyageRegularSlotKey, FormV36>> {
  return Object.freeze({
    A: opener,
    S: middle,
    D: finish,
    F: resource === 'guard' ? 'ward' : 'pounce',
    H: middle,
    Q: opener,
    W: middle,
    E: finish,
  });
}

function defaultHighSlotTitles(
  name: string,
  power: string,
  opener: VoyageFormV35,
  middle: VoyageFormV35,
  finish: VoyageFormV35,
): Readonly<Record<VoyageHighSlotKey, string>> {
  const fName: Record<VoyageFormV35, string> = {
    rush: '疾行',
    wave: '横潮',
    snare: '牵索',
    arc: '上弦',
    pounce: '跃返',
    salvo: '连鸣',
    ward: '守环',
    blink: '掠影',
    storm: '卷岚',
    break: '破甲',
    beam: '贯光',
    fall: '坠星',
  };
  return Object.freeze({
    Q: `${name}·叠浪${fName[opener]}`,
    W: `${name}·回流${fName[middle]}`,
    E: `${name}·满潮${fName[finish]}`,
    R: `${power}·启`,
    T: `${power}·转`,
    Y: `${power}·极`,
  });
}

interface SchoolV36Extra {
  tags: readonly VoyageTag[];
  classicAliasCn: string;
  cadence: CadenceProfile;
  resourceV36: ResourceV36;
  slotForms?: Readonly<Record<VoyageRegularSlotKey, FormV36>>;
  highSlotTitles?: Readonly<Record<VoyageHighSlotKey, string>>;
}

function school(
  index: number,
  name: string,
  template: BaseClassId,
  weapon: WeaponSubType,
  element: ElementType,
  color: number,
  resource: Resource,
  capacity: number,
  reach: number,
  opener: Form,
  middle: Form,
  finish: Form,
  power: string,
  damageTrack: VoyageDamageTrack,
  damageScaling: VoyageDamageScaling | undefined,
  extra: SchoolV36Extra,
): School {
  return {
    index,
    name,
    template,
    weapon,
    element,
    color,
    resource,
    capacity,
    reach,
    opener,
    middle,
    finish,
    power,
    damageTrack,
    ...(damageScaling ? { damageScaling } : {}),
    tags: Object.freeze([...extra.tags]),
    slotForms: extra.slotForms ?? defaultSlotForms(opener, middle, finish, resource),
    cadence: extra.cadence,
    resourceV36: extra.resourceV36,
    classicAliasCn: extra.classicAliasCn,
    highSlotTitles:
      extra.highSlotTitles ?? defaultHighSlotTitles(name, power, opener, middle, finish),
  };
}

// The template supplies legacy class defaults, never the actor sheet or grip table.
export const voyages = {
  ink_walker: school(
    5, '墨行', 'dark_knight', 'katana', 'dark', 0xae9dfa, 'tempo', 3, 127,
    'blink', 'arc', 'storm', '山河入墨', 'physical', undefined,
    { tags: ['summon'], classicAliasCn: '墨行', cadence: 'agile', resourceV36: 'tempo' },
  ),
  glass_warden: school(
    7, '镜卫', 'sword_master', 'short_sword', 'dark', 0x8878db, 'guard', 2, 151,
    'snare', 'ward', 'break', '万镜归匣', 'magical', undefined,
    { tags: ['grab'], classicAliasCn: '幽镜骑士', cadence: 'tactical', resourceV36: 'guard' },
  ),
  red_ferry: school(
    9, '赤渡', 'vagabond', 'katana', 'fire', 0xfd8867, 'spark', 4, 144,
    'arc', 'rush', 'blink', '渡海红桥', 'physical', undefined,
    { tags: ['aerial'], classicAliasCn: '绳刃客', cadence: 'agile', resourceV36: 'spark' },
  ),
  lime_fang: school(
    11, '青牙', 'brawler', 'claw', 'dark', 0xb8da51, 'tempo', 2, 92,
    'pounce', 'snare', 'rush', '青蛇结', 'physical', undefined,
    { tags: ['grab'], classicAliasCn: '毒棘拳手', cadence: 'balanced', resourceV36: 'tempo' },
  ),
  sun_palm: school(
    12, '明掌', 'nen_master', 'knuckle', 'light', 0xffda7c, 'prism', 3, 136,
    'wave', 'ward', 'beam', '正午鸣钟', 'magical', undefined,
    { tags: [], classicAliasCn: '虎息师', cadence: 'balanced', resourceV36: 'prism' },
  ),
  rope_tide: school(
    13, '索潮', 'grappler', 'gauntlet', 'ice', 0x83c6f4, 'guard', 3, 103,
    'snare', 'pounce', 'fall', '倒悬海', 'physical', undefined,
    { tags: ['grab'], classicAliasCn: '擒拿师', cadence: 'heavy', resourceV36: 'guard' },
  ),
  blue_runner: school(
    14, '游隼', 'striker', 'boxing_glove', 'light', 0x6ed8fd, 'spark', 3, 99,
    'rush', 'arc', 'pounce', '穿云九合', 'physical', undefined,
    { tags: ['transform'], classicAliasCn: '猎风拳', cadence: 'agile', resourceV36: 'spark' },
  ),
  clock_rivet: school(
    23, '铆星', 'mechanic', 'auto_gun', 'fire', 0xe19a5d, 'spark', 5, 269,
    'salvo', 'rush', 'beam', '炉心回响', 'physical', undefined,
    {
      tags: ['transform'],
      classicAliasCn: '钢躯游侠',
      cadence: 'heavy',
      resourceV36: 'overheat',
      slotForms: {
        A: 'salvo', S: 'rush', D: 'break', F: 'transform_afterform',
        H: 'salvo', Q: 'beam', W: 'summon_ai', E: 'beam',
      },
      highSlotTitles: {
        Q: '雷达扫射', W: 'AT-SO 机甲出击', E: '全领域火炮',
        R: '炉心超频', T: '重装强袭', Y: '炉心回响',
      },
    },
  ),
  rose_turn: school(
    24, '蔷薇回旋', 'ranger', 'revolver', 'fire', 0xfaa775, 'tempo', 3, 301,
    'blink', 'salvo', 'arc', '落日舞会', 'physical', undefined,
    { tags: [], classicAliasCn: '旋枪手', cadence: 'agile', resourceV36: 'tempo' },
  ),
  bell_keeper: school(
    25, '鸣炮', 'launcher', 'hand_cannon', 'light', 0xf8d980, 'guard', 2, 352,
    'break', 'beam', 'fall', '天穹回音', 'physical', undefined,
    { tags: [], classicAliasCn: '炮台督军', cadence: 'heavy', resourceV36: 'overheat' },
  ),
  tide_engineer: school(
    26, '潮械', 'mechanic', 'auto_gun', 'ice', 0x6bd8dc, 'prism', 4, 278,
    'snare', 'salvo', 'storm', '月汐机库', 'magical', undefined,
    { tags: ['summon'], classicAliasCn: '机群师', cadence: 'tactical', resourceV36: 'swarm' },
  ),
  flag_scout: school(
    27, '令旗', 'spitfire', 'bowgun', 'fire', 0xff8261, 'spark', 4, 315,
    'salvo', 'fall', 'snare', '红信雨', 'physical', undefined,
    { tags: ['aerial'], classicAliasCn: '空降弹手', cadence: 'agile', resourceV36: 'overheat' },
  ),
  wing_commander: school(
    28, '翼队长', 'ranger', 'musket', 'light', 0x9de5ae, 'guard', 4, 328,
    'ward', 'beam', 'salvo', '雁阵回巢', 'physical', undefined,
    {
      tags: ['support'],
      classicAliasCn: '战术翼卫',
      cadence: 'tactical',
      resourceV36: 'chorus',
      slotForms: {
        A: 'salvo', S: 'ward', D: 'beam', F: 'support_aura',
        H: 'salvo', Q: 'support_aura', W: 'beam', E: 'fall',
      },
      highSlotTitles: {
        Q: '战术保护模件', W: '开拓轨道射线', E: '区域肃清齐射',
        R: '雁阵护航', T: '协同火力网', Y: '雁阵回巢',
      },
    },
  ),
  shell_saint: school(
    33, '贝光', 'crusader', 'cross', 'light', 0xffe7bf, 'guard', 3, 136,
    'ward', 'wave', 'fall', '白潮祷声', 'magical', 'fixed',
    { tags: ['support'], classicAliasCn: '曙光修士', cadence: 'tactical', resourceV36: 'chorus' },
  ),
  scarlet_judge: school(
    34, '绯誓', 'exorcist', 'battle_axe', 'fire', 0xf77d65, 'tempo', 3, 169,
    'break', 'rush', 'arc', '断契之斧', 'physical', undefined,
    { tags: ['grab'], classicAliasCn: '焰斧判官', cadence: 'heavy', resourceV36: 'tempo' },
  ),
  rain_scribe: school(
    35, '雨符', 'exorcist', 'rosary', 'ice', 0xa2dbff, 'prism', 3, 246,
    'snare', 'fall', 'wave', '落墨成雨', 'magical', undefined,
    { tags: [], classicAliasCn: '祈雨师', cadence: 'tactical', resourceV36: 'prism' },
  ),
  sable_mask: school(
    36, '玄面', 'avenger', 'scythe', 'dark', 0xae89da, 'spark', 2, 168,
    'arc', 'snare', 'blink', '黑林余烬', 'magical', undefined,
    { tags: ['grab', 'transform'], classicAliasCn: '猎罪使', cadence: 'balanced', resourceV36: 'spark' },
  ),
  glass_boxer: school(
    37, '晶拳', 'monk', 'totem', 'light', 0x6cbaff, 'tempo', 4, 111,
    'pounce', 'rush', 'break', '琉璃钟声', 'physical', undefined,
    { tags: ['grab'], classicAliasCn: '破晓圣拳', cadence: 'agile', resourceV36: 'tempo' },
  ),
  prism_sail: school(
    38, '分光', 'elementalist', 'staff', 'light', 0xb398ec, 'prism', 4, 285,
    'beam', 'wave', 'salvo', '棱彩熔炉', 'magical', undefined,
    {
      tags: [],
      classicAliasCn: '聚能法师',
      cadence: 'tactical',
      resourceV36: 'prism',
      slotForms: {
        A: 'wave', S: 'salvo', D: 'beam', F: 'ward',
        H: 'wave', Q: 'fall', W: 'storm', E: 'beam',
      },
      highSlotTitles: {
        Q: '旋炎破灭', W: '冰晶之浴', E: '元素轰炸矩阵',
        R: '棱彩聚爆', T: '元素幻灭', Y: '幻魔四重奏',
      },
    },
  ),
  rime_sail: school(
    39, '朔冰', 'elementalist', 'rod', 'ice', 0x9bdcff, 'guard', 3, 225,
    'wave', 'snare', 'fall', '冻泉之冕', 'magical', undefined,
    { tags: [], classicAliasCn: '凝霜师', cadence: 'balanced', resourceV36: 'guard' },
  ),
  wine_doctor: school(
    40, '赤酿', 'summoner', 'spear', 'fire', 0xe66681, 'spark', 3, 196,
    'rush', 'snare', 'storm', '绯色潮汛', 'physical', undefined,
    {
      tags: [],
      classicAliasCn: '血契术师',
      cadence: 'balanced',
      resourceV36: 'spark',
      slotForms: {
        A: 'rush', S: 'snare', D: 'storm', F: 'pounce',
        H: 'rush', Q: 'storm', W: 'break', E: 'fall',
      },
      highSlotTitles: {
        Q: '隐行之噬', W: '绯红血狱', E: '血棘崩毁',
        R: '血潮沸腾', T: '伯爵之歌', Y: '血界彼岸',
      },
    },
  ),
  rift_surveyor: school(
    41, '量隙', 'witch', 'broomstick', 'dark', 0xb89df5, 'prism', 2, 217,
    'blink', 'beam', 'snare', '海市折光', 'magical', 'fixed',
    { tags: ['summon'], classicAliasCn: '裂界旅者', cadence: 'tactical', resourceV36: 'prism' },
  ),
  gale_sail: school(
    42, '逐帆', 'battle_mage', 'pole', 'light', 0x9ceaca, 'tempo', 3, 153,
    'rush', 'storm', 'wave', '长风倒卷', 'physical', undefined,
    {
      tags: [],
      classicAliasCn: '御风者',
      cadence: 'agile',
      resourceV36: 'tempo',
      slotForms: {
        A: 'blink', S: 'rush', D: 'storm', F: 'pounce',
        H: 'rush', Q: 'wave', W: 'storm', E: 'fall',
      },
      highSlotTitles: {
        Q: '风暴之眼', W: '疾风残影拳', E: '万象风龙阵',
        R: '朔风裂空', T: '飓风霸主', Y: '长风倒卷',
      },
    },
  ),
  violet_thread: school(
    47, '紫缕', 'witch', 'broomstick', 'dark', 0xec9ef9, 'guard', 2, 189,
    'ward', 'snare', 'blink', '星线木偶', 'magical', 'fixed',
    { tags: ['support'], classicAliasCn: '玩偶术师', cadence: 'tactical', resourceV36: 'chorus' },
  ),
  dusk_scepter: school(
    49, '暮杖', 'kunoichi', 'cane', 'dark', 0x9da5eb, 'prism', 3, 230,
    'snare', 'storm', 'ward', '暮潮使节', 'magical', undefined,
    { tags: ['summon', 'transform'], classicAliasCn: '幽灵术师', cadence: 'tactical', resourceV36: 'swarm' },
  ),
  silent_keel: school(
    51, '潜影', 'rogue', 'dagger', 'dark', 0xb49cd6, 'tempo', 2, 101,
    'blink', 'pounce', 'rush', '静潮偷渡', 'physical', undefined,
    { tags: ['grab', 'aerial', 'back_attack'], classicAliasCn: '背刃客', cadence: 'agile', resourceV36: 'mark' },
  ),
  echo_pact: school(
    53, '回音契', 'elven_knight', 'short_sword', 'dark', 0xcf92da, 'spark', 4, 136,
    'ward', 'salvo', 'snare', '千声同契', 'magical', undefined,
    {
      tags: ['summon'],
      classicAliasCn: '绯灵使',
      cadence: 'tactical',
      resourceV36: 'swarm',
      slotForms: {
        A: 'ward', S: 'summon_ai', D: 'snare', F: 'pounce',
        H: 'summon_ai', Q: 'salvo', W: 'storm', E: 'fall',
      },
      highSlotTitles: {
        Q: '魔灵军团集结', W: '翔空魔灵剑', E: '共振献祭引爆',
        R: '影军统领', T: '女皇降临', Y: '千声同契',
      },
    },
  ),
  moon_shield: school(
    54, '月垒', 'elven_knight', 'bludgeon', 'light', 0xf1cc94, 'guard', 4, 128,
    'ward', 'break', 'rush', '月城前阵', 'physical', undefined,
    { tags: ['support'], classicAliasCn: '圣盾卫', cadence: 'heavy', resourceV36: 'chorus' },
  ),
  coral_wing: school(
    55, '珊翼', 'elven_knight', 'zanbato', 'fire', 0xffa471, 'tempo', 3, 173,
    'pounce', 'fall', 'arc', '赤礁展翼', 'physical', 'fixed',
    { tags: ['summon', 'aerial'], classicAliasCn: '驭龙卫', cadence: 'balanced', resourceV36: 'swarm' },
  ),
  letter_runner: school(
    56, '密函', 'ranger', 'court_blade', 'ice', 0x95c8e4, 'tempo', 3, 116,
    'blink', 'arc', 'salvo', '封缄之夜', 'physical', undefined,
    { tags: ['grab', 'back_attack'], classicAliasCn: '潜谍', cadence: 'agile', resourceV36: 'mark' },
  ),
  breakwater: school(
    57, '防波堤', 'launcher', 'maul_blade', 'fire', 0xef9a60, 'guard', 3, 188,
    'break', 'fall', 'rush', '铸堤重锤', 'physical', undefined,
    {
      tags: [],
      classicAliasCn: '重兵卫',
      cadence: 'heavy',
      resourceV36: 'overheat',
      slotForms: {
        A: 'break', S: 'snare', D: 'fall', F: 'ward',
        H: 'break', Q: 'fall', W: 'rush', E: 'beam',
      },
      highSlotTitles: {
        Q: '爆弹罗网', W: '惊喜大礼重炸', E: 'G型烬灭榴弹',
        R: '爆裂重斩', T: '全域轰鸣', Y: '铸堤重锤',
      },
    },
  ),
  night_courier: school(
    58, '夜航', 'sword_master', 'long_sabre', 'dark', 0xd19ceb, 'spark', 3, 176,
    'arc', 'blink', 'wave', '帆影双分', 'physical', undefined,
    {
      tags: ['back_attack'],
      classicAliasCn: '双线刀手',
      cadence: 'agile',
      resourceV36: 'mark',
      slotForms: {
        A: 'arc', S: 'blink', D: 'counter_dash', F: 'pounce',
        H: 'salvo', Q: 'wave', W: 'blink', E: 'storm',
      },
      highSlotTitles: {
        Q: '全方位交错射击', W: '疾光双刃斩', E: '电光飞掠齐杀',
        R: '影步连斩', T: '夜枭狙袭', Y: '帆影双分',
      },
    },
  ),
  wave_motor: school(
    59, '相位机', 'mechanic', 'flux_blade', 'light', 0x61e6ed, 'prism', 3, 216,
    'beam', 'ward', 'storm', '跃迁磁环', 'magical', undefined,
    {
      tags: [],
      classicAliasCn: '原晶剑师',
      cadence: 'tactical',
      resourceV36: 'prism',
      slotForms: {
        A: 'beam', S: 'ward', D: 'snare', F: 'ward',
        H: 'beam', Q: 'storm', W: 'fall', E: 'beam',
      },
      highSlotTitles: {
        Q: '引力源光弹', W: '电磁压制领域', E: '光导裂地斩',
        R: '能量超载', T: '相位坍缩', Y: '跃迁磁环',
      },
    },
  ),
  north_pike: school(
    60, '北辰', 'vanguard', 'long_lance', 'ice', 0x88d8e4, 'tempo', 4, 202,
    'rush', 'pounce', 'salvo', '北辰挑星', 'physical', undefined,
    { tags: [], classicAliasCn: '枪术决斗家', cadence: 'agile', resourceV36: 'tempo' },
  ),
  flare_pike: school(
    62, '日巡', 'vanguard', 'sun_lance', 'light', 0xffd88b, 'prism', 3, 236,
    'beam', 'rush', 'fall', '耀斑逐日', 'magical', undefined,
    {
      tags: [],
      classicAliasCn: '日猎手',
      cadence: 'balanced',
      resourceV36: 'prism',
      slotForms: {
        A: 'beam', S: 'rush', D: 'fall', F: 'pounce',
        H: 'beam', Q: 'snare', W: 'fall', E: 'beam',
      },
      highSlotTitles: {
        Q: '光焰囚杀阵', W: '龙鳞碎割齐射', E: '逐云灭龙杀',
        R: '日珥穿刺', T: '天光制裁', Y: '耀斑逐日',
      },
    },
  ),
  night_pike: school(
    63, '夜汐', 'vanguard', 'shade_lance', 'dark', 0x997ce0, 'spark', 4, 230,
    'snare', 'blink', 'beam', '深海长虹', 'magical', undefined,
    { tags: [], classicAliasCn: '影矛士', cadence: 'balanced', resourceV36: 'mark' },
  ),
  tide_lyre: school(
    64, '潮琴', 'summoner', 'harp_bow', 'light', 0xffb3ca, 'guard', 3, 257,
    'ward', 'wave', 'storm', '海风合奏', 'magical', 'fixed',
    { tags: ['support'], classicAliasCn: '乐弓手', cadence: 'tactical', resourceV36: 'chorus' },
  ),
  dusk_compass: school(
    65, '暮途', 'ranger', 'pulley_bow', 'fire', 0xed965d, 'tempo', 3, 318,
    'salvo', 'blink', 'fall', '穿越暮线', 'physical', undefined,
    { tags: ['aerial'], classicAliasCn: '远行弓手', cadence: 'agile', resourceV36: 'tempo' },
  ),
  wild_horn: school(
    66, '荒角', 'launcher', 'heavy_bow', 'ice', 0x9bbbc9, 'guard', 2, 365,
    'break', 'snare', 'beam', '岩谷鸣响', 'physical', undefined,
    {
      tags: ['summon'],
      classicAliasCn: '机弩猎手',
      cadence: 'heavy',
      resourceV36: 'swarm',
      slotForms: {
        A: 'salvo', S: 'snare', D: 'break', F: 'summon_ai',
        H: 'beam', Q: 'summon_ai', W: 'fall', E: 'beam',
      },
      highSlotTitles: {
        Q: '三弓弩箭连射', W: '绳羽围猎协同', E: '完美瞄准贯穿',
        R: '鹰眼锁猎', T: '穿云猎箭', Y: '岩谷鸣响',
      },
    },
  ),
  fox_compass: school(
    67, '狐灯', 'kunoichi', 'spirit_bow', 'dark', 0xc197ec, 'prism', 4, 273,
    'blink', 'salvo', 'snare', '夜游千灯', 'magical', undefined,
    {
      tags: ['summon', 'transform'],
      classicAliasCn: '灵狐使',
      cadence: 'balanced',
      resourceV36: 'swarm',
      slotForms: {
        A: 'blink', S: 'salvo', D: 'snare', F: 'transform_afterform',
        H: 'summon_ai', Q: 'blink', W: 'storm', E: 'fall',
      },
      highSlotTitles: {
        Q: '幻妖之噬', W: '凶兽化形撕咬', E: '妖灵鲜活宴场',
        R: '妖狐百灯', T: '万妖狂舞', Y: '夜游千灯',
      },
    },
  ),
  prism_compass: school(
    68, '幻构', 'witch', 'lattice_bow', 'light', 0x7bb7f3, 'spark', 5, 304,
    'salvo', 'storm', 'beam', '棱海筑梦', 'physical', undefined,
    {
      tags: [],
      classicAliasCn: '融兽使',
      cadence: 'agile',
      resourceV36: 'overheat',
      slotForms: {
        A: 'salvo', S: 'blink', D: 'storm', F: 'pounce',
        H: 'salvo', Q: 'snare', W: 'beam', E: 'fall',
      },
      highSlotTitles: {
        Q: '环形毒液飞刃', W: '刺猬困境齐射', E: '重力加速度轰击',
        R: '碎心连刺', T: '异构爆破', Y: '棱海筑梦',
      },
    },
  ),
  mapwright: school(
    69, '绘界', 'elementalist', 'broomstick', 'ice', 0x91e3e5, 'prism', 3, 280,
    'ward', 'fall', 'wave', '折叠经纬', 'magical', undefined,
    {
      tags: [],
      classicAliasCn: '造域者',
      cadence: 'tactical',
      resourceV36: 'prism',
      slotForms: {
        A: 'ward', S: 'fall', D: 'wave', F: 'ward',
        H: 'fall', Q: 'storm', W: 'beam', E: 'fall',
      },
      highSlotTitles: {
        Q: '冰炎风守护轮换', W: '时空风暴牵引', E: '终末狂想陨星',
        R: '经纬重构', T: '绘界律法', Y: '折叠经纬',
      },
    },
  ),
  coral_anchor: school(
    71, '镇港', 'elven_knight', 'anchor', 'ice', 0x87c7dc, 'guard', 4, 191,
    'snare', 'break', 'fall', '千帆入港', 'physical', undefined,
    {
      tags: ['grab'],
      classicAliasCn: '拔锚手',
      cadence: 'heavy',
      resourceV36: 'guard',
      slotForms: {
        A: 'snare', S: 'break', D: 'fall', F: 'ward',
        H: 'break', Q: 'rush', W: 'storm', E: 'fall',
      },
      highSlotTitles: {
        Q: '潮汐铁锚锁控', W: '乘风破浪重劈', E: '鸣镝破阵地震',
        R: '怒涛镇海', T: '沧溟巨锚', Y: '千帆入港',
      },
    },
  ),
} satisfies Record<string, School>;

export type VoyageId = keyof typeof voyages;
export const voyageIds = Object.keys(voyages) as VoyageId[];
export function isVoyage(id: string): id is VoyageId {
  return Object.hasOwn(voyages, id);
}

/** Exact WS-5A §3.4 43-class tier partition (10 T3 + 8 T1 + 10 T2 + 15 T4 = 43). */
export const V36_VOYAGE_T3_IDS: readonly VoyageId[] = Object.freeze([
  'lime_fang', 'sun_palm', 'rope_tide', 'bell_keeper', 'tide_engineer',
  'flag_scout', 'scarlet_judge', 'rain_scribe', 'sable_mask', 'glass_boxer',
]);
export const V36_VOYAGE_T1_IDS: readonly VoyageId[] = Object.freeze([
  'red_ferry', 'ink_walker', 'glass_warden', 'dusk_scepter',
  'shell_saint', 'blue_runner', 'letter_runner', 'rose_turn',
]);
export const V36_VOYAGE_T2_IDS: readonly VoyageId[] = Object.freeze([
  'rime_sail', 'rift_surveyor', 'violet_thread', 'silent_keel', 'coral_wing',
  'moon_shield', 'north_pike', 'night_pike', 'dusk_compass', 'tide_lyre',
]);
export const V36_VOYAGE_T4_IDS: readonly VoyageId[] = Object.freeze([
  'clock_rivet', 'wing_commander', 'prism_sail', 'wine_doctor', 'gale_sail',
  'echo_pact', 'breakwater', 'night_courier', 'wave_motor', 'flare_pike',
  'wild_horn', 'fox_compass', 'prism_compass', 'mapwright', 'coral_anchor',
]);

export function getVoyageTierV36(id: VoyageId): VoyageTierV36 {
  if (V36_VOYAGE_T3_IDS.includes(id)) return 'T3';
  if (V36_VOYAGE_T1_IDS.includes(id)) return 'T1';
  if (V36_VOYAGE_T2_IDS.includes(id)) return 'T2';
  return 'T4';
}

/** Exact WS-5A §1.3 18 grab slots across 9 grab-tagged Voyage classes (existing voy_rope_tide_A + 17 new). */
export const V36_VOYAGE_GRAB_SLOTS: Readonly<Partial<Record<VoyageId, readonly string[]>>> = Object.freeze({
  rope_tide: ['A', 'S', 'D', 'E'],
  glass_warden: ['A', 'D'],
  silent_keel: ['A', 'F', 'E'],
  letter_runner: ['D', 'E'],
  sable_mask: ['A', 'F'],
  lime_fang: ['D'],
  scarlet_judge: ['S'],
  glass_boxer: ['A'],
  coral_anchor: ['A', 'D'],
});

export function isVoyageGrabSlotV36(id: VoyageId, slotKey: string): boolean {
  const list = V36_VOYAGE_GRAB_SLOTS[id];
  return Boolean(list && list.includes(slotKey));
}

export function listAllVoyageGrabSkillIdsV36(): string[] {
  const out: string[] = [];
  for (const id of voyageIds) {
    const slots = V36_VOYAGE_GRAB_SLOTS[id];
    if (!slots) continue;
    for (const s of slots) out.push(`voy_${id}_${s}`);
  }
  return out;
}

/** ADR-4 pure UI display formatter for Voyage class titles (NEVER enters combat logic or hash). */
export function formatVoyageClassTitle(
  jobId: string,
  mode: DisplayTitleMode = 'dual',
  fallbackName?: string,
): string {
  if (!isVoyage(jobId)) return displayText('job/'+jobId+'/name',fallbackName ?? jobId);
  const sh = voyages[jobId];
  const alias=displayText('job/'+jobId+'/alias',sh.classicAliasCn);
  if (mode === 'voyage' || !alias || alias===sh.name) return sh.name;
  return mode === 'classic_alias' ? alias : `${sh.name} · ${alias}`;
}

/** ADR-4 pure UI display formatter for Voyage skill titles (NEVER enters combat logic or hash). */
export function formatVoyageSkillTitle(
  skill: Pick<SkillDefinition, 'id' | 'slotKey' | 'name' | 'displayName'>,
  jobId: string,
  mode: DisplayTitleMode = 'dual',
): string {
  if (!isVoyage(jobId)) return skillName(skill,skill.displayName ?? skill.name);
  const current=skillName(skill);
  const sh = voyages[jobId];
  const highTitle =
    skill.slotKey === 'Q' ||
    skill.slotKey === 'W' ||
    skill.slotKey === 'E' ||
    skill.slotKey === 'R' ||
    skill.slotKey === 'T' ||
    skill.slotKey === 'Y'
      ? skillName(skill,sh.highSlotTitles[skill.slotKey])
      : undefined;
  if (mode === 'voyage') return current;
  const alternate=skill.displayName ? skillName(skill,skill.displayName) : undefined;
  if (mode === 'classic_alias') return highTitle ?? alternate ?? current;
  const preferred = alternate ?? highTitle;
  if (!preferred || preferred === current) return current;
  return `${current} · ${preferred}`;
}

export function magicSchool(id: string) {
  return isVoyage(id) && (voyages[id].resource === 'prism' || voyages[id].resource === 'guard');
}

/** V36 (WS-0 #1): Decouples magical/physical track from `resource` at rules >= 36 while preserving <=35 legacy behavior. */
export function magicSchoolForRules(id: string, rules: number = CURRENT_WEAPON_RULES): boolean {
  if (!isVoyage(id)) return false;
  if (rules < 36) return magicSchool(id);
  return voyages[id].damageTrack === 'magical';
}

export function resolveVoyageBaseStats(
  templateStats: ClassBaseStats,
  targetTrack: VoyageDamageTrack,
  element: ElementType,
  weaponRules: number = CURRENT_WEAPON_RULES,
): ClassBaseStats {
  const base: ClassBaseStats = {
    ...templateStats,
    elemStats: { ...templateStats.elemStats, [element]: 115 },
  };
  if (weaponRules < 36) return base;
  const tplIsMagical = base.int > base.str;
  const needMirror = (targetTrack === 'magical') !== tplIsMagical;
  if (!needMirror) return base;
  return {
    ...base,
    str: base.int,
    int: base.str,
    physAtkBase: base.magAtkBase,
    magAtkBase: base.physAtkBase,
    physCritPct: base.magCritPct,
    magCritPct: base.physCritPct,
  };
}

export function alignVoyageHitDamageModeV36(
  hit: SkillHitEvent,
  damageTrack: VoyageDamageTrack,
  damageScaling: VoyageDamageScaling,
): SkillHitEvent {
  if (damageScaling === 'fixed') {
    const fixedValue =
      hit.fixedValue > 0 ? hit.fixedValue : Math.round(hit.percentValue * VOYAGE_FIXED_CONV_RATIO);
    return {
      ...hit,
      activeTicks: [hit.activeTicks[0], hit.activeTicks[1]],
      hitbox: {
        x: [hit.hitbox.x[0], hit.hitbox.x[1]],
        y: [hit.hitbox.y[0], hit.hitbox.y[1]],
        z: [hit.hitbox.z[0], hit.hitbox.z[1]],
      },
      launch: { ...hit.launch },
      statusInflict: hit.statusInflict ? { ...hit.statusInflict } : null,
      damageMode: damageTrack === 'magical' ? 'magical_fixed' : 'physical_fixed',
      percentValue: 0,
      fixedValue,
    };
  }
  return {
    ...hit,
    activeTicks: [hit.activeTicks[0], hit.activeTicks[1]],
    hitbox: {
      x: [hit.hitbox.x[0], hit.hitbox.x[1]],
      y: [hit.hitbox.y[0], hit.hitbox.y[1]],
      z: [hit.hitbox.z[0], hit.hitbox.z[1]],
    },
    launch: { ...hit.launch },
    statusInflict: hit.statusInflict ? { ...hit.statusInflict } : null,
    damageMode: damageTrack === 'magical' ? 'magical_percent' : 'physical_percent',
  };
}

function buildCadenceBuffEffectV36(
  _id: VoyageId,
  baseBuff: SkillBuffEffect | null,
  sh: SchoolV36,
): SkillBuffEffect | null {
  if (!baseBuff) return null;
  const c = CADENCE_PROFILES_V36[sh.cadence];
  const isMag = sh.damageTrack === 'magical';
  return {
    ...baseBuff,
    durationSec: c.buffDurationSec,
    skillAttackPct: c.skillAtkBasePct + sh.capacity,
    attackSpeedPct: c.attackSpeedPct,
    moveSpeedPct: c.moveSpeedPct,
    ...(c.critPct > 0
      ? isMag
        ? { magCritPct: c.critPct }
        : { physCritPct: c.critPct }
      : {}),
    ...(c.critDmgPct > 0 ? { critDmgPct: c.critDmgPct } : {}),
    ...(c.drPct > 0 ? { damageReductionPct: c.drPct } : {}),
  };
}

function scaleCadenceHitV36(
  hit: SkillHitEvent,
  cadence: CadenceSpecV36,
  totalTicks: number,
): SkillHitEvent {
  const start = Math.max(1, Math.min(totalTicks - 2, Math.round(hit.activeTicks[0] * cadence.frameMult)));
  const span = Math.max(2, Math.round((hit.activeTicks[1] - hit.activeTicks[0]) * cadence.frameMult));
  const end = Math.min(totalTicks, start + span);
  return {
    ...hit,
    activeTicks: [start, end],
    percentValue: hit.percentValue > 0 ? Math.max(1, Math.round(hit.percentValue * cadence.dmgMult)) : 0,
    fixedValue: hit.fixedValue > 0 ? Math.max(1, Math.round(hit.fixedValue * cadence.dmgMult)) : 0,
    basePoiseDamage: Math.max(1, Math.round(hit.basePoiseDamage * cadence.poiseMult)),
  };
}

const v36VoyagePackCache = new WeakMap<ClassSkillPack, ClassSkillPack>();

/**
 * V36 (WS-0 #1 / WS-5A): Return a WeakMap-cached rule-projected ClassSkillPack for Voyage classes at rules >= 36.
 * Never mutates the canonical `coreData.classPacks[id]`. Under rules <= 35 or non-Voyage classes, returns `pack` untouched.
 */
export function resolveVoyagePackForRules(
  pack: ClassSkillPack,
  rules: number = CURRENT_WEAPON_RULES,
): ClassSkillPack {
  if (rules < 36 || !isVoyage(pack.classId)) return pack;
  const cached = v36VoyagePackCache.get(pack);
  if (cached) return cached;

  const voyageId = pack.classId;
  const sh = voyages[voyageId];

  // Layer 1 (T3 10 + T1 8 + T2 10 = 28 classes) derivative override pack (preserving all core14 `voy_<id>_<slot>` IDs!)
  const derived = resolveVoyageDerivativeForRules(pack, rules);
  if (derived) {
    const normalizedSkills = derived.pack.skills.map((s): SkillDefinition => {
      const isCore = s.id === `voy_${voyageId}_${s.slotKey}`;
      const isGrabSlot = isCore ? isVoyageGrabSlotV36(voyageId, s.slotKey) : Boolean(s.isGrab);
      if (s.isGrab === isGrabSlot) return s;
      return { ...s, isGrab: isGrabSlot };
    });
    const finalized: ClassSkillPack = { ...derived.pack, skills: normalizedSkills };
    v36VoyagePackCache.set(pack, finalized);
    v36VoyagePackCache.set(finalized, finalized);
    return finalized;
  }

  // Layer 2 (T4 15 classes) SchoolV36 projection: Layer 0 track/scaling + exact 18 grab slots + 4 cadence curves
  const targetTrack = sh.damageTrack;
  const targetScaling: VoyageDamageScaling = sh.damageScaling ?? 'percent';
  const baseStats = resolveVoyageBaseStats(pack.baseStats, targetTrack, sh.element, rules);
  const cadenceSpec = CADENCE_PROFILES_V36[sh.cadence];
  const REGULAR_SLOTS = new Set(['A', 'S', 'D', 'F', 'H', 'Q', 'W', 'E']);

  const skills = pack.skills.map((s): SkillDefinition => {
    const isAwakening = s.slotKey === 'R' || s.slotKey === 'T' || s.slotKey === 'Y';
    const isRegular = REGULAR_SLOTS.has(s.slotKey);
    const isGrab = isVoyageGrabSlotV36(voyageId, s.slotKey);
    const scalingMode: SkillDefinition['scalingMode'] = isAwakening
      ? 'fixed'
      : targetTrack === 'magical'
        ? 'cast_speed'
        : 'attack_speed';
    const highTitle =
      s.slotKey === 'Q' ||
      s.slotKey === 'W' ||
      s.slotKey === 'E' ||
      s.slotKey === 'R' ||
      s.slotKey === 'T' ||
      s.slotKey === 'Y'
        ? sh.highSlotTitles[s.slotKey]
        : undefined;

    // Skip G buff slot hits so hits.length stays 0, while upgrading buffEffect per CadenceProfile.
    if (s.timeline.hits.length === 0) {
      return {
        ...s,
        scalingMode,
        isGrab: false,
        buffEffect: buildCadenceBuffEffectV36(voyageId, s.buffEffect, sh),
      };
    }

    const totalTicks = isRegular
      ? Math.max(10, Math.round(s.timeline.totalTicks * cadenceSpec.frameMult))
      : s.timeline.totalTicks;
    const alignedHits = s.timeline.hits.map((h) => {
      const aligned = alignVoyageHitDamageModeV36(h, targetTrack, targetScaling);
      return isRegular ? scaleCadenceHitV36(aligned, cadenceSpec, totalTicks) : aligned;
    });
    const lastHitEnd = alignedHits[alignedHits.length - 1]?.activeTicks[1] ?? Math.min(12, totalTicks);
    const superArmorTicks: [number, number] | null =
      isRegular && cadenceSpec.grantsStartupSuperArmor
        ? [1, Math.min(totalTicks, Math.max(8, lastHitEnd))]
        : s.timeline.superArmorTicks
          ? [s.timeline.superArmorTicks[0], s.timeline.superArmorTicks[1]]
          : null;
    const cooldownSec = isRegular
      ? Math.max(1.5, Math.round(s.cooldownSec * cadenceSpec.cdMult * 10) / 10)
      : s.cooldownSec;

    return {
      ...s,
      ...(highTitle ? { displayName: highTitle } : {}),
      cooldownSec,
      scalingMode,
      isGrab,
      timeline: {
        ...s.timeline,
        totalTicks,
        superArmorTicks,
        invulnTicks: s.timeline.invulnTicks
          ? [s.timeline.invulnTicks[0], s.timeline.invulnTicks[1]]
          : null,
        hits: alignedHits,
      },
    };
  });

  const next: ClassSkillPack = {
    ...pack,
    baseStats,
    skills,
  };
  v36VoyagePackCache.set(pack, next);
  v36VoyagePackCache.set(next, next);
  return next;
}

/**
 * Unified rule-versioned ClassSkillPack projection across all 71 jobs.
 * Always returns an immutable cached projection for `rules >= 36` and passes `pack` untouched for `rules <= 35`.
 */
export function projectClassPackForRules(
  pack: ClassSkillPack,
  rules: number = CURRENT_WEAPON_RULES,
): ClassSkillPack {
  return resolveVoyagePackForRules(pack, rules);
}

// The two modes share the max-level panel. Scale the base down during
// leveling and add equipment / buffs afterwards, without scaling them twice.
export function voyageIntellect(base: number, level: number, weapon: number, bonus = 0) {
  return Math.round((base * (28 + 9.5 * level)) / (28 + 9.5 * 85)) + weapon + bonus;
}
export function rigOf<T extends ClassId | 'slayer_novice'>(job: T): T {
  return job;
}
export const schoolByBranch = new Map(voyageIds.map((id) => [voyages[id].index, id]));
export function withVoyages<T>(
  base: Record<BaseClassId, T>,
  make: (rig: T, id: VoyageId) => T,
): Record<ClassId, T> {
  const entries = voyageIds.map((id) => [id, make(base[voyages[id].template], id)] as const);
  return { ...base, ...Object.fromEntries(entries) } as Record<ClassId, T>;
}

const shapes: Record<
  Form,
  { name: string; start: number; span: number; depth: number; hits: number; step: number; effect: string }
> = {
  rush: { name: '疾行', start: 5, span: 1.1, depth: 26, hits: 2, step: 143, effect: 'thrust_dash' },
  wave: { name: '横潮', start: 9, span: 1.32, depth: 67, hits: 1, step: 0, effect: 'sst_wave' },
  snare: { name: '牵索', start: 7, span: 1.21, depth: 42, hits: 2, step: 18, effect: 'shadow_cross' },
  arc: { name: '上弦', start: 6, span: 0.97, depth: 45, hits: 2, step: 51, effect: 'slash_arc' },
  pounce: { name: '跃返', start: 5, span: 0.84, depth: 33, hits: 2, step: 91, effect: 'dual_flash' },
  salvo: { name: '连鸣', start: 4, span: 1.23, depth: 22, hits: 3, step: 0, effect: 'gatling_barrage' },
  ward: { name: '守环', start: 8, span: 0.96, depth: 73, hits: 1, step: 0, effect: 'shield_bash' },
  blink: { name: '掠影', start: 4, span: 0.94, depth: 27, hits: 2, step: 180, effect: 'dimension_slash' },
  storm: { name: '卷岚', start: 10, span: 1.16, depth: 85, hits: 3, step: 16, effect: 'hurricane_spin' },
  break: { name: '破甲', start: 12, span: 1.08, depth: 46, hits: 1, step: 32, effect: 'ground_slam' },
  beam: { name: '贯光', start: 8, span: 1.53, depth: 24, hits: 1, step: 0, effect: 'true_awaken_laser' },
  fall: { name: '坠星', start: 13, span: 1.25, depth: 78, hits: 2, step: 0, effect: 'meteor_rain' },
};

const resourceNames: Record<Resource, string> = {
  tempo: '节拍',
  guard: '守势',
  spark: '余烬',
  prism: '棱光',
};

export const RESOURCE_V36_NAMES: Readonly<Record<ResourceV36, string>> = Object.freeze({
  tempo: '节拍',
  guard: '守势',
  spark: '余烬',
  prism: '棱光',
  swarm: '协同能量',
  chorus: '协奏层数',
  mark: '暗影印记',
  overheat: '过热弹仓',
});

export const RESOURCE_V36_TAGS: Readonly<Record<ResourceV36, number>> = Object.freeze({
  tempo: 1,
  prism: 2,
  guard: 3,
  spark: 4,
  swarm: 5,
  chorus: 6,
  mark: 7,
  overheat: 8,
});

export function getVoyageResourceForRules(
  job: string,
  rules: number = CURRENT_WEAPON_RULES,
): ResourceV36 | null {
  if (!isVoyage(job)) return null;
  const sh = voyages[job];
  return rules >= 36 ? sh.resourceV36 : sh.resource;
}

export function chargeLabel(job: string, rules: number = CURRENT_WEAPON_RULES) {
  const res = getVoyageResourceForRules(job, rules);
  if (!res) return '';
  return rules >= 36 ? RESOURCE_V36_NAMES[res] : resourceNames[res as Resource];
}

// A full meter can be spent on a manoeuvre (D) or damage (E / awakening).
// The signature of a cast is its start tick. A flurry and an area hit each count once.
type Pilot = {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  invulnTicks: number;
  cooldowns: Record<string, number>;
};

export const tactics: Record<Resource, { label: string; benefit: string }> = {
  tempo: { label: '接拍', benefit: '前两招各减 2 秒剩余冷却' },
  guard: { label: '立盾', benefit: '命中后获得 0.4 秒无敌' },
  prism: { label: '折光', benefit: '回复 8% 魔力' },
  spark: { label: '续燃', benefit: '回复 4% 生命' },
};

export const TACTICS_V36: Readonly<Record<ResourceV36, { label: string; benefit: string }>> = Object.freeze({
  ...tactics,
  swarm: { label: '协同突袭', benefit: '在场召唤体集体突袭（65% 协同伤）' },
  chorus: { label: '协奏庇护', benefit: '主角瞬回 8% HP + 3s 霸体护盾（副官享光环）' },
  mark: { label: '暗影瞬步', benefit: '绕背瞬移 + 3s 下次攻击必暴' },
  overheat: { label: '紧急散热', benefit: 'A/S/H/Q 全部减 1.5 秒冷却' },
});

export function chargeMethod(
  id: VoyageId,
  key: (s: string) => string,
  rules: number = CURRENT_WEAPON_RULES,
) {
  const res = getVoyageResourceForRules(id, rules) ?? voyages[id].resource;
  switch (res) {
    case 'tempo':
      return '换招命中 +2';
    case 'guard':
      return key('Z') + ' 命中 +2';
    case 'prism':
      return ['A', 'S', 'D'].map(key).join(' / ') + ' 命中 +2';
    case 'spark':
      return key('X') + ' 命中 +2';
    case 'swarm':
      return '召唤/多体命中 +2';
    case 'chorus':
      return '光环/连招命中 +2';
    case 'mark':
      return '穿身/背击命中 +2';
    case 'overheat':
      return '连射/重炮命中 +2';
  }
}

export interface VoyageChargeHitResult {
  ratio: number;
  label: string;
  tacticalEffect?: 'swarm_rush' | 'chorus_heal_shield' | 'mark_backstep_crit' | 'overheat_vent';
  healPct?: number;
  shieldTicks?: number;
  companionAuraTicks?: number;
  guaranteedCritTicks?: number;
  releaseTeamAtkPct?: number;
  releaseTeamDurationTicks?: number;
  releaseStatus?: 'bleeding' | 'burn';
}

export interface VoyageChargeHitContextV36 {
  isSummonOrMultiHit?: boolean;
  isAuraOrCombo?: boolean;
  isBackAttack?: boolean;
  /** True when at least one active summon/robot entity is on field (gates swarm full-meter D synergy). */
  hasActiveSummons?: boolean;
}

function spendTactically(id: VoyageId, p: Pilot) {
  switch (voyages[id].resource) {
    case 'tempo': {
      let active = false;
      for (const slot of ['A', 'S']) {
        const skill = 'voy_' + id + '_' + slot;
        if (p.cooldowns[skill] > 0) {
          active = true;
          p.cooldowns[skill] = Math.max(0, p.cooldowns[skill] - 120);
        }
      }
      return active;
    }
    case 'guard':
      if (p.invulnTicks >= 24) return false;
      p.invulnTicks = 24;
      return true;
    case 'prism':
      if (p.mp >= p.maxMp) return false;
      p.mp = Math.min(p.maxMp, p.mp + Math.max(1, Math.round(p.maxMp * 0.08)));
      return true;
    case 'spark':
      if (p.hp <= 0 || p.hp >= p.maxHp) return false;
      p.hp = Math.min(p.maxHp, p.hp + Math.max(1, Math.round(p.maxHp * 0.04)));
      return true;
  }
}

function spendTacticallyV36(
  id: VoyageId,
  res: ResourceV36,
  p: Pilot,
  context?: VoyageChargeHitContextV36,
): VoyageChargeHitResult | null {
  if (res === 'tempo' || res === 'guard' || res === 'prism' || res === 'spark') {
    const shRes = res;
    let ok = false;
    if (shRes === 'tempo') {
      for (const slot of ['A', 'S']) {
        const sk = 'voy_' + id + '_' + slot;
        if (p.cooldowns[sk] > 0) {
          ok = true;
          p.cooldowns[sk] = Math.max(0, p.cooldowns[sk] - 120);
        }
      }
    } else if (shRes === 'guard') {
      if (p.invulnTicks < 24) {
        p.invulnTicks = 24;
        ok = true;
      }
    } else if (shRes === 'prism') {
      if (p.mp < p.maxMp) {
        p.mp = Math.min(p.maxMp, p.mp + Math.max(1, Math.round(p.maxMp * 0.08)));
        ok = true;
      }
    } else if (shRes === 'spark') {
      if (p.hp > 0 && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + Math.max(1, Math.round(p.maxHp * 0.04)));
        ok = true;
      }
    }
    return ok ? { ratio: 0, label: TACTICS_V36[res].label } : null;
  }

  switch (res) {
    case 'swarm':
      if (context && context.hasActiveSummons === false) return null;
      return {
        ratio: 0.65,
        label: TACTICS_V36.swarm.label,
        tacticalEffect: 'swarm_rush',
      };
    case 'chorus':
      return {
        ratio: 0,
        label: TACTICS_V36.chorus.label,
        tacticalEffect: 'chorus_heal_shield',
        healPct: 0.08,
        shieldTicks: 180,
        companionAuraTicks: 180,
      };
    case 'mark':
      return {
        ratio: 0,
        label: TACTICS_V36.mark.label,
        tacticalEffect: 'mark_backstep_crit',
        guaranteedCritTicks: 180,
      };
    case 'overheat': {
      let reduced = false;
      for (const slot of ['A', 'S', 'H', 'Q']) {
        const sk = 'voy_' + id + '_' + slot;
        if (p.cooldowns[sk] > 0) {
          reduced = true;
          p.cooldowns[sk] = Math.max(0, p.cooldowns[sk] - 90);
        }
      }
      if (!reduced) {
        // Still allow overheat venting if any active cooldown exists on player
        for (const [k, cd] of Object.entries(p.cooldowns)) {
          if (cd > 0 && k.startsWith(`voy_${id}_`)) {
            p.cooldowns[k] = Math.max(0, cd - 90);
            reduced = true;
          }
        }
      }
      return reduced
        ? { ratio: 0, label: TACTICS_V36.overheat.label, tacticalEffect: 'overheat_vent' }
        : null;
    }
  }
}

export class VoyageCharge {
  value = 0;
  private previous = '';
  private lastTick = -1;
  private lastCast = -1;
  private resourceV36Tag = 0;
  private notice?: { label: string; until: number };

  reset() {
    this.value = 0;
    this.previous = '';
    this.lastTick = -1;
    this.lastCast = -1;
    this.resourceV36Tag = 0;
    this.notice = undefined;
  }

  feedback(tick: number) {
    return this.notice && tick < this.notice.until ? this.notice.label : undefined;
  }

  /**
   * Deterministic state hash contribution.
   * - `weaponRules <= 35`: 100% bit-identical to V35 (zero extra words!).
   * - `weaponRules >= 36`: appends 1 word `resourceV36Tag` (0..8) for V36 8-family charge tracking.
   */
  appendHash(words: number[], weaponRules = 35) {
    if (this.lastCast !== -1) {
      words.push(this.value, this.previous.charCodeAt(0) || 0, this.lastCast, this.lastTick);
    }
    if (weaponRules >= 36) {
      words.push(this.resourceV36Tag | 0);
    }
  }

  hit(
    job: string,
    slot: string,
    tick: number,
    castTick?: number,
    actor?: Pilot,
    weaponRules = 35,
    context?: VoyageChargeHitContextV36,
  ): VoyageChargeHitResult | undefined {
    if (!isVoyage(job) || this.lastTick === tick) return;
    if (castTick !== undefined) {
      if (this.lastCast === castTick) return;
      this.lastCast = castTick;
    }
    this.lastTick = tick;
    const sh = voyages[job];

    // Legacy rules <= 35: 100% untouched zero-drift behavior
    if (weaponRules < 36) {
      if (this.value === sh.capacity) {
        if (['E', 'R', 'T', 'Y'].includes(slot)) {
          this.value = 0;
          this.previous = '';
          const label = resourceNames[sh.resource] + '解放';
          this.notice = { label, until: tick + 65 };
          return { ratio: sh.capacity * 0.14, label };
        }
        if (actor && slot === 'D' && spendTactically(job, actor)) {
          this.value = 0;
          this.previous = '';
          const label = tactics[sh.resource].label;
          this.notice = { label, until: tick + 65 };
          return { ratio: 0, label };
        }
      }
      const bonus =
        sh.resource === 'tempo'
          ? this.previous !== slot
          : sh.resource === 'guard'
            ? slot === 'Z'
            : sh.resource === 'prism'
              ? ['A', 'S', 'D'].includes(slot)
              : slot === 'X';
      this.value = Math.min(sh.capacity, this.value + (bonus ? 2 : 1));
      this.previous = slot;
      return;
    }

    // V36 (rules >= 36): 8-family ResourceV36 charge, D tactical spend & E/R/T/Y release!
    const res = sh.resourceV36;
    this.resourceV36Tag = RESOURCE_V36_TAGS[res];
    if (this.value === sh.capacity) {
      if (['E', 'R', 'T', 'Y'].includes(slot)) {
        this.value = 0;
        this.previous = '';
        const label = RESOURCE_V36_NAMES[res] + '解放';
        this.notice = { label, until: tick + 65 };
        if (res === 'swarm') {
          return { ratio: sh.capacity * 0.16, label };
        }
        if (res === 'chorus') {
          return {
            ratio: sh.capacity * 0.14,
            label,
            releaseTeamAtkPct: 15,
            releaseTeamDurationTicks: 480,
          };
        }
        if (res === 'mark') {
          return { ratio: sh.capacity * 0.15, label, releaseStatus: 'bleeding' };
        }
        if (res === 'overheat') {
          return { ratio: sh.capacity * 0.16, label, releaseStatus: 'burn' };
        }
        return { ratio: sh.capacity * 0.14, label };
      }
      if (actor && slot === 'D') {
        const resTactic = spendTacticallyV36(job, res, actor, context);
        if (resTactic) {
          this.value = 0;
          this.previous = '';
          this.notice = { label: resTactic.label, until: tick + 65 };
          return resTactic;
        }
      }
    }

    let bonus = false;
    switch (res) {
      case 'tempo':
        bonus = this.previous !== slot;
        break;
      case 'guard':
        bonus = slot === 'Z';
        break;
      case 'prism':
        bonus = ['A', 'S', 'D'].includes(slot);
        break;
      case 'spark':
        bonus = slot === 'X';
        break;
      case 'swarm':
        bonus = Boolean(context?.isSummonOrMultiHit || ['S', 'F', 'H', 'Q'].includes(slot));
        break;
      case 'chorus':
        bonus = Boolean(context?.isAuraOrCombo || ['S', 'F', 'Q'].includes(slot) || (this.previous !== '' && this.previous !== slot));
        break;
      case 'mark':
        bonus = Boolean(context?.isBackAttack || ['A', 'S', 'F', 'W'].includes(slot));
        break;
      case 'overheat':
        bonus = ['A', 'D', 'H', 'Q', 'E'].includes(slot);
        break;
    }
    this.value = Math.min(sh.capacity, this.value + (bonus ? 2 : 1));
    this.previous = slot;
    return;
  }

  /** Read-only HUD snapshot for V35ClassHud (all 43 Voyages, never enters hash). */
  getHudSnapshot(job: string, tick: number, weaponRules: number) {
    if (!isVoyage(job)) return undefined;
    const sh = voyages[job];
    const resource = weaponRules >= 36 ? sh.resourceV36 : sh.resource;
    const tactic = TACTICS_V36[resource];
    return {
      jobId: job,
      resource,
      label: RESOURCE_V36_NAMES[resource],
      value: this.value,
      capacity: sh.capacity,
      isFull: this.value >= sh.capacity,
      tacticLabel: tactic.label,
      tacticBenefit: tactic.benefit,
      feedback: this.feedback(tick),
    };
  }
}

function skill(
  id: VoyageId,
  slot: string,
  form: Form,
  title: string,
  level: number,
  damage: number,
  cooldownSec: number,
): SkillDefinition {
  const sh = voyages[id],
    shape = shapes[form],
    basic = slot === 'X',
    tier = ['R', 'T', 'Y'].indexOf(slot) + 1;
  const magical = magicSchool(id);
  const startup = basic ? 4 + sh.capacity : tier ? 12 + tier * 3 : shape.start + sh.capacity - 2;
  const stages = tier ? tier + 1 : basic ? 1 : shape.hits;
  const gap = tier ? 18 : 7;
  const last = startup + gap * (stages - 1);
  const totalTicks = last + (tier ? 25 : basic ? 13 : 16);
  const strength = damage / stages;
  const hits: SkillHitEvent[] = Array.from({ length: stages }, (_, index) => {
    const t = startup + index * gap,
      final = index === stages - 1;
    const reach = Math.round(sh.reach * (basic ? 1 : shape.span) + index * 13 + tier * 68);
    const d = shape.depth + (tier ? 65 : 0);
    return {
      activeTicks: [t, t + (tier ? 6 : 3)],
      hitbox: {
        x: [tier ? -100 : form === 'ward' ? -65 : 0, reach],
        y: [-d, d],
        z: [0, tier ? 210 : 122],
      },
      damageMode: magical ? 'magical_percent' : 'physical_percent',
      percentValue: Math.round(strength),
      fixedValue: 0,
      basePoiseDamage: basic ? 3 : Math.ceil(5 + strength / 180),
      hitstopMult: tier && final ? 1.4 : form === 'break' ? 1.28 : 0.82,
      hitstunTicks: final ? 18 : 11,
      launch: {
        x: form === 'snare' ? -65 : final ? 55 : 8,
        y: 0,
        z: slot === 'Z' ? 260 : form === 'arc' && final ? 116 : 0,
      },
      statusInflict:
        !basic && final && slot !== 'Z'
          ? {
              type: ({ ice: 'freeze', fire: 'burn', dark: 'curse', light: 'electrocution' } as const)[
                sh.element
              ],
              chance: sh.resource === 'prism' ? 0.36 : 0.22,
              basePower: 80 + level * 3,
            }
          : null,
      vfxType: shape.effect,
    };
  });
  return {
    id: 'voy_' + id + '_' + slot,
    canonicalRefId: 'original:' + id + ':' + slot,
    referenceUse: 'original',
    name: title,
    slotKey: slot,
    unlockLevel: level,
    spCost: basic ? 0 : 10 + level,
    cubeCost: tier ? 2 + tier : level >= 35 ? 1 : 0,
    cooldownSec,
    mpCostBase: basic ? 0 : 9 + level * 2,
    command: [],
    scalingMode: tier ? 'fixed' : magical ? 'cast_speed' : 'attack_speed',
    isBasicTraining: basic,
    cancelFromBasicWindowTicks: basic ? null : [4, 16],
    allowsBasicCancelOutTicks: basic ? [startup, Math.min(last + 8, totalTicks - 1)] : null,
    isGrab: false,
    buffEffect: null,
    timeline: {
      totalTicks,
      superArmorTicks: form === 'ward' || tier ? [1, last + 4] : null,
      invulnTicks: form === 'blink' || tier ? [1, startup + 2] : null,
      dashVelocityX: tier ? 0 : basic ? 12 : shape.step,
      hits,
    },
  };
}

export function buildVoyage(id: VoyageId, base: ClassSkillPack): ClassSkillPack {
  const s = voyages[id];
  const title = (form: Form) => s.name + '·' + shapes[form].name;
  const skills = [
    skill(id, 'X', s.opener, s.name + '连击', 1, 136 + s.capacity * 6, 0),
    skill(id, 'Z', 'arc', s.name + '起势', 1, 266, 2),
    skill(id, 'A', s.opener, title(s.opener), 5, 414, 3),
    skill(id, 'S', s.middle, title(s.middle), 10, 627, 5),
    skill(id, 'D', s.finish, title(s.finish), 15, 845, 7),
    skill(id, 'F', s.resource === 'guard' ? 'ward' : 'pounce', s.name + '反踏', 20, 945, 9),
    skill(id, 'G', 'ward', chargeLabel(id, 35) + '共振', 20, 0, 24),
    skill(id, 'H', s.middle, s.name + '回旋', 25, 1120, 11),
    skill(id, 'Q', s.opener, '叠浪·' + shapes[s.opener].name, 30, 1460, 14),
    skill(id, 'W', s.middle, '回流·' + shapes[s.middle].name, 35, 2120, 18),
    skill(id, 'E', s.finish, '满潮·' + shapes[s.finish].name, 45, 3690, 26),
    skill(id, 'R', s.opener, s.power + '·启', 50, 7400, 100),
    skill(id, 'T', s.middle, s.power + '·转', 75, 11300, 132),
    skill(id, 'Y', s.finish, s.power + '·极', 85, 16700, 165),
  ];
  const buff = skills[6];
  buff.timeline.hits = [];
  buff.buffEffect = {
    id: buff.id,
    name: buff.name,
    durationSec: 18,
    skillAttackPct: 10 + s.capacity,
    attackSpeedPct: 7,
    moveSpeedPct: 6,
  };
  return {
    classId: id,
    classNameCn: s.name,
    awakeningTitles: [s.name + '行者', s.name + '领航人', s.power],
    armorMastery: base.armorMastery,
    canUseLightsabre: false,
    baseStats: { ...base.baseStats, elemStats: { ...base.baseStats.elemStats, [s.element]: 115 } },
    skills,
  };
}
