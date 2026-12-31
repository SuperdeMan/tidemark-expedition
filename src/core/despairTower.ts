import { labels, caption } from './displayNames';
import type { DungeonDefinition } from './m1Data';
import type { PlayerCampaignProfile } from './progression';
import { hydrateProfileDefaults } from './progression';

export const DESPAIR_TOWER_MAX_FLOOR = 100;

export interface SoldorosStanceDef {
  index: number;
  weaponCn: string;
  label: string;
  speedMult: number;
  atkMult: number;
  superArmor: boolean;
  vulnerableAfterSwap: boolean;
}

/** F100 Sword God Soldoros cycles 5 swords every 15 seconds (900 ticks)! */
export const SOLDOROS_SWORD_STANCES: SoldorosStanceDef[] = [
  { index: 0, weaponCn: '短剑', label: caption("短剑 · 极寒潮刃气"), speedMult: 1.0, atkMult: 1.05, superArmor: false, vulnerableAfterSwap: false },
  { index: 1, weaponCn: '太刀', label: '太刀 · 极速出血拔刀', speedMult: 1.32, atkMult: 1.0, superArmor: false, vulnerableAfterSwap: false },
  { index: 2, weaponCn: '巨剑', label: '巨剑 · 霸体裂地破军', speedMult: 0.88, atkMult: 1.28, superArmor: true, vulnerableAfterSwap: false },
  { index: 3, weaponCn: '钝器', label: '钝器 · 震地眩晕重击', speedMult: 0.96, atkMult: 1.18, superArmor: true, vulnerableAfterSwap: false },
  { index: 4, weaponCn: '光剑', label: caption("光剑 · 极缚刃术感电 (换剑空窗易破招)"), speedMult: 1.38, atkMult: 1.15, superArmor: false, vulnerableAfterSwap: true },
];

export interface DespairTowerFloorMeta {
  floor: number;
  apcName: string;
  title: string;
  archetypeNote: string;
  recommendedLv: number;
  isMilestone: boolean;
  milestoneNote: string | null;
  spawns: string[];
  bossId: string;
  goldReward: number;
  despairSeals: number;
  hellInvitations: number;
}

const MILESTONE_BOSSES: Record<
  number,
  { apcName: string; archetypeNote: string; spawns: string[]; bossId: string; note: string }
> = {
  10: { apcName: '赤砾的幻影', archetypeNote: '帝国剑法 · 光剑破军三连', spawns: ['apc_tower_duelist:1', 'mob_kartel_biker:1'], bossId: 'apc_tower_duelist', note: '10层里程碑：赠 10 绝望印章 + 12 深渊票' },
  20: { apcName: '烈焰狂徒 · 赫尔墨斯', archetypeNote: '火属性狂热爆发型 APC', spawns: ['boss_bentinck:1'], bossId: 'boss_bentinck', note: '20层里程碑：赠 12 绝望印章 + 14 深渊票' },
  30: { apcName: '暴风圣女 · 紫蝎影', archetypeNote: ''+labels['skill/brawler_f/name']+caption(' + 飞砖眩晕蚀心拳王'), spawns: ['apc_tower_duelist:2'], bossId: 'apc_tower_duelist', note: '30层里程碑：赠 15 绝望印章 + 16 深渊票' },
  40: { apcName: '弹幕元帅 · 尼尔斯', archetypeNote: '狙击压制与手雷封锁枪手', spawns: ['boss_gt_spark:1'], bossId: 'boss_gt_spark', note: '40层里程碑：赠 18 绝望印章 + 18 深渊票' },
  50: { apcName: '暗狱领主 · 断影卫绝望态', archetypeNote: '瞬移背刺 + 暗影鬼阵', spawns: ['boss_shadow_kage:1', 'apc_tower_duelist:1'], bossId: 'boss_shadow_kage', note: '半程巅峰：赠 25 绝望印章 + 25 深渊票' },
  60: { apcName: '极寒大魔导 · 雅弦残影', archetypeNote: '高频元素黑洞与极冰压制', spawns: ['boss_iris_fortune:1'], bossId: 'boss_iris_fortune', note: '60层里程碑：赠 25 绝望印章 + 25 深渊票' },
  70: { apcName: '雷霆澄海天尊 · 波动行者', archetypeNote: '扎热强控 + 镇海法阵', spawns: ['boss_sieghart:1', 'apc_tower_duelist:1'], bossId: 'boss_sieghart', note: '70层里程碑：赠 30 绝望印章 + 28 深渊票' },
  80: { apcName: '血狱魔神 · 诺恩影', archetypeNote: '低血狂暴 + 毁灭崩山裂地', spawns: ['boss_nilvas_demon:1'], bossId: 'boss_nilvas_demon', note: '80层里程碑：赠 35 绝望印章 + 32 深渊票' },
  90: { apcName: '凌岳 · 钝白锋剑客者', archetypeNote: '绝境高塔传奇九十层守门白锋剑客', spawns: ['boss_ferman_grandine:1'], bossId: 'boss_ferman_grandine', note: '终极前哨：赠 45 绝望印章 + 40 深渊票' },
  100: {
    apcName: '万刃宗师 · 寂锋',
    archetypeNote: '每 15s 轮换五剑 (短/太/巨/钝/光) · 绝境高塔百年霸主',
    spawns: ['boss_soldoros_f100:1'],
    bossId: 'boss_soldoros_f100',
    note: '★ 首通第 100 层可领取自选 Lv.85 史诗武器礼盒，并免去真觉心魔试炼。',
  },
};

const REGULAR_APC_NAMES = [
  '疾风剑客·烬魇徒', '红莲拳师·火舞', '死神左轮·克里奥', '霜雪元素·露娜', '圣光审判·加百列',
  '毒雾暗影·罗刹', '重炮铁骑·巴尔', '鬼阵祭司·莫邪', '摔跤女王·维嘉', '机械鬼才·洛克',
  '波动盲僧·雷明', '战矛萝莉·贝拉', '魔道怪杰·糖糖', '神圣圣拳·拳皇', '降魔力驱·玄天',
  '恶魔镰客·堕落者', '弹药统帅·杰克', '召唤女皇·艾琳', '白虎法驱·青龙', '极境剑影·无名',
];

/** Generate any of the 100 distinct Tower of Despair APC encounters (zero daily limit!). */
export function getDespairTowerFloorMeta(floorInput: number): DespairTowerFloorMeta {
  const floor = Math.max(1, Math.min(DESPAIR_TOWER_MAX_FLOOR, Math.floor(floorInput)));
  const recommendedLv = Math.min(85, 70 + Math.floor((floor / 100) * 15));
  const goldReward = 12000 + floor * 2200;
  const despairSeals = floor % 10 === 0 ? 10 + Math.floor(floor / 3) : 2 + Math.floor(floor / 35);
  const hellInvitations = floor % 10 === 0 ? 10 + Math.floor(floor / 3) : 3;

  const milestone = MILESTONE_BOSSES[floor];
  if (milestone) {
    return {
      floor,
      apcName: milestone.apcName,
      title: `绝境高塔 第${floor}层 · ${milestone.apcName}`,
      archetypeNote: milestone.archetypeNote,
      recommendedLv,
      isMilestone: true,
      milestoneNote: milestone.note,
      spawns: milestone.spawns,
      bossId: milestone.bossId,
      goldReward: floor === 100 ? 500000 : goldReward + floor * 1200,
      despairSeals: floor === 100 ? 100 : despairSeals,
      hellInvitations: floor === 100 ? 50 : hellInvitations,
    };
  }

  const DESPAIR_ARCHETYPE_POOL: Array<{ bossId: string; note: string }> = [
    { bossId: 'apc_tower_duelist', note: '疾风太刀连段 + 受身反起手' },
    { bossId: 'boss_shadow_kage', note: '黑烟瞬移背刺 + 暗影一刀斩' },
    { bossId: 'boss_bentinck', note: '炽炎重火器压制 + 火焰灼烧' },
    { bossId: 'boss_gt_spark', note: '机械导弹轰炸 + 电磁陷阱' },
    { bossId: 'boss_iris_fortune', note: '元素黑洞牵引 + 极冰连爆' },
    { bossId: 'boss_sieghart', note: '光枪突刺 + 全屏落雷制裁' },
    { bossId: 'boss_nilvas_demon', note: '恶魔狂暴吸血 + 暗影冲锋' },
    { bossId: 'boss_bwanga', note: '巨钝霸体砸地 + 眩晕震波' },
    { bossId: 'boss_piper_pete', note: '魔笛混乱干扰 + 毒雾伏击' },
    { bossId: 'boss_headless_knight', note: '铁骑三往返冲锋 + 高韧突袭' },
    { bossId: 'boss_ferman_grandine', note: '烈焰重拳砸地 + 虚空震荡' },
    { bossId: 'apc_arena_duelist', note: '高段位武道馆公平连招压起身' },
  ];
  const arch = DESPAIR_ARCHETYPE_POOL[(floor - 1) % DESPAIR_ARCHETYPE_POOL.length];
  const apcName = `${REGULAR_APC_NAMES[(floor - 1) % REGULAR_APC_NAMES.length]} (F${floor})`;
  return {
    floor,
    apcName,
    title: `绝境高塔 第${floor}层 · ${apcName}`,
    archetypeNote: `第 ${floor} 层专属流派：${arch.note}`,
    recommendedLv,
    isMilestone: false,
    milestoneNote: null,
    spawns: [`${arch.bossId}:1`],
    bossId: arch.bossId,
    goldReward,
    despairSeals,
    hellInvitations,
  };
}

/** Build a single-room arena DungeonDefinition for any Tower of Despair floor (1..100). */
export function buildDespairTowerFloorDungeon(floorInput: number): DungeonDefinition {
  const meta = getDespairTowerFloorMeta(floorInput);
  return {
    id: `despair_tower_f${meta.floor}`,
    challenge: { kind: 'despair', step: meta.floor },
    region: 'despair_tower',
    regionCn: '绝境高塔 100 层',
    name: meta.title,
    recommendedLevel: [meta.recommendedLv, 85],
    firstClearExp: 0,
    repeatExp: 0,
    goldReward: meta.goldReward,
    theme: 'despair_spire',
    unlockAfter: null,
    milestoneTag: meta.floor === 100 ? 'despair_f100_cleared' : null,
    featuredDrops: [
      `绝望印章 ×${meta.despairSeals}`,
      `深渊邀请函 ×${meta.hellInvitations}`,
      meta.floor === 100 ? '★ 自选 Lv.85 史诗武器礼盒' : '无日限连爬下一层',
    ],
    bossId: meta.bossId,
    rooms: [
      {
        coord: '0_0',
        type: 'boss',
        doors: [],
        spawns: meta.spawns,
      },
    ],
  };
}

/** Settle clearing a Tower of Despair floor (no daily limit, F100 first-clear awards Lv.85 Epic Box!). */
export function applyDespairFloorClear(
  profile: PlayerCampaignProfile,
  floorInput: number
): {
  meta: DespairTowerFloorMeta;
  nextFloor: number | null;
  awardedF100Box: boolean;
  antonBonusFrags: number;
} {
  hydrateProfileDefaults(profile);
  const meta = getDespairTowerFloorMeta(floorInput);
  profile.materials.gold += meta.goldReward;
  profile.materials.despairSeals = (profile.materials.despairSeals ?? 0) + meta.despairSeals;
  profile.materials.hellInvitations += meta.hellInvitations;

  const prevBest = profile.despairTowerHighestFloor ?? 0;
  if (meta.floor > prevBest) {
    profile.despairTowerHighestFloor = meta.floor;
  }

  let awardedF100Box = false;
  let antonBonusFrags = 0;
  if (meta.floor === 100) {
    if (!profile.worldMilestones.includes('despair_f100_cleared')) {
      profile.worldMilestones.push('despair_f100_cleared');
    }
    if (!profile.despairF100BoxClaimed) {
      profile.despairF100BoxClaimed = true;
      profile.epic85WeaponSelectorBoxes = (profile.epic85WeaponSelectorBoxes ?? 0) + 1;
      antonBonusFrags = 10;
      profile.materials.antonSoulFragments =
        (profile.materials.antonSoulFragments ?? 0) + antonBonusFrags;
      awardedF100Box = true;
    }
    profile.despairTowerActiveFloor = 100;
    return { meta, nextFloor: null, awardedF100Box, antonBonusFrags };
  }

  const nextFloor = meta.floor + 1;
  profile.despairTowerActiveFloor = nextFloor;
  return { meta, nextFloor, awardedF100Box, antonBonusFrags };
}
