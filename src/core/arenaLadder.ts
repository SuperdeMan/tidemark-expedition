import type { DungeonDefinition } from './m1Data';
import type { ArenaReplayRecord, PlayerCampaignProfile } from './progression';
import { hydrateProfileDefaults } from './progression';
import { createEmptyRawInput, FIXED_SHORTCUT_SCAN_ORDER, type RawInputStateV36 } from './input';
import type { WeaponRules } from './types';

export const ARENA_MAX_TIER = 10;
export const ARENA_AERIAL_GRAVITY_CAP_PCT = 0.18; // FINAL-DESIGN.md §2.2: 18% PKC floating gravity protection!

export interface ArenaTierMeta {
  tier: number;
  rankTitle: string;
  opponentName: string;
  styleDesc: string;
  hpScale: number;
  atkScale: number;
  rewardGold: number;
  rewardHellTickets: number;
  rewardDespairSeals: number;
}

export const ARENA_LADDER_TIERS: ArenaTierMeta[] = [
  { tier: 1, rankTitle: '1段 · 青铜新秀', opponentName: '太刀快剑客 · 里剑新锐', styleDesc: '三步斩起手接上挑里剑扫地连招', hpScale: 0.9, atkScale: 0.9, rewardGold: 22000, rewardHellTickets: 4, rewardDespairSeals: 3 },
  { tier: 2, rankTitle: '2段 · 街头勇者', opponentName: '毒拳客 · 抛沙飞砖流', styleDesc: '抛沙致盲接飞砖眩晕与追缚索', hpScale: 1.0, atkScale: 0.98, rewardGold: 28000, rewardHellTickets: 5, rewardDespairSeals: 4 },
  { tier: 3, rankTitle: '3段 · 荒野神枪', opponentName: '游枪客 · 瞬踢回旋流', styleDesc: '回旋踢反起手接踩踏追射接击空弹压起身', hpScale: 1.12, atkScale: 1.05, rewardGold: 34000, rewardHellTickets: 6, rewardDespairSeals: 5 },
  { tier: 4, rankTitle: '4段 · 魔道奇才', opponentName: '炉术学者 · 扫把起手流', styleDesc: '空中扫把旋转封走位 + 影幕斗篷抓招', hpScale: 1.24, atkScale: 1.12, rewardGold: 42000, rewardHellTickets: 8, rewardDespairSeals: 6 },
  { tier: 5, rankTitle: '5段 · 元素名宿', opponentName: '灵潮贤者 · 雪人黑猫流', styleDesc: '冰墙防御反手黑猫天雷消耗压制', hpScale: 1.38, atkScale: 1.18, rewardGold: 52000, rewardHellTickets: 10, rewardDespairSeals: 8 },
  { tier: 6, rankTitle: '6段 · 霸体宗师', opponentName: '武魁 · 霸体铁山流', styleDesc: '全程霸体硬顶接铁山靠、贴身寸劲与电光步', hpScale: 1.52, atkScale: 1.25, rewardGold: 64000, rewardHellTickets: 12, rewardDespairSeals: 10 },
  { tier: 7, rankTitle: '7段 · 圣拳尊者', opponentName: '铁律之手圣拳 · 俯冲摆动流', styleDesc: '高频Y轴俯冲摆动错位突袭与平推', hpScale: 1.68, atkScale: 1.32, rewardGold: 78000, rewardHellTickets: 15, rewardDespairSeals: 12 },
  { tier: 8, rankTitle: '8段 · 暗月君主', opponentName: '幽域君主 · 幻身闪斩控场流', styleDesc: '幽影步无敌闪避抓招接冰阵墓碑', hpScale: 1.85, atkScale: 1.4, rewardGold: 95000, rewardHellTickets: 18, rewardDespairSeals: 15 },
  { tier: 9, rankTitle: '9段 · 波动大师', opponentName: '澄海天尊听澜剑士 · 印珠牵制流', styleDesc: '震潮防身 + 冰刃裂波远程压制', hpScale: 2.05, atkScale: 1.48, rewardGold: 120000, rewardHellTickets: 22, rewardDespairSeals: 18 },
  { tier: 10, rankTitle: '10段 · 至尊斗神', opponentName: '岑岳武道宗师 · 寂锋镜像', styleDesc: '全段位顶峰：公平天平 + 五剑极限破招博弈', hpScale: 2.35, atkScale: 1.6, rewardGold: 200000, rewardHellTickets: 35, rewardDespairSeals: 30 },
];

export function getArenaTierMeta(tierInput: number): ArenaTierMeta {
  const tier = Math.max(1, Math.min(ARENA_MAX_TIER, Math.floor(tierInput)));
  return ARENA_LADDER_TIERS[tier - 1];
}

/** Build a fair PKC 1v1 mirror match dungeon in Fengzhen Arena (0 vitality, fair balance). */
export function buildArenaMatchDungeon(tierInput: number): DungeonDefinition {
  const meta = getArenaTierMeta(tierInput);
  return {
    id: `arena_tier_${meta.tier}`,
    challenge: { kind: 'arena', step: meta.tier },
    region: 'fengzhen_arena',
    regionCn: '岑岳武道馆天梯',
    name: `${meta.rankTitle} · ${meta.opponentName}`,
    recommendedLevel: [50, 85],
    firstClearExp: 0,
    repeatExp: 0,
    goldReward: meta.rewardGold,
    theme: 'fengzhen_arena',
    unlockAfter: null,
    milestoneTag: meta.tier === 10 ? 'arena_tier10_grandmaster' : null,
    featuredDrops: [
      `胜场金币 +${meta.rewardGold.toLocaleString()}`,
      `绝望印章 ×${meta.rewardDespairSeals}`,
      `深渊邀请函 ×${meta.rewardHellTickets}`,
    ],
    bossId: meta.tier === 10 ? 'boss_soldoros_f100' : 'apc_arena_duelist',
    rooms: [
      {
        coord: '0_0',
        type: 'boss',
        doors: [],
        spawns: [meta.tier === 10 ? 'boss_soldoros_f100:1' : 'apc_arena_duelist:1'],
      },
    ],
  };
}

// --- Deterministic Input-Tape Bitmask Encoding & Bit-Exact Replay Verifier (Gate 1) ---

export function encodeInputMask(raw: RawInputStateV36, weaponRules?: WeaponRules): number {
  let mask = 0;
  if (raw.left) mask |= 1 << 0;
  if (raw.right) mask |= 1 << 1;
  if (raw.up) mask |= 1 << 2;
  if (raw.down) mask |= 1 << 3;
  if (raw.attack) mask |= 1 << 4;
  if (raw.skillZ) mask |= 1 << 5;
  if (raw.jump) mask |= 1 << 6;
  if (raw.space) mask |= 1 << 7;
  FIXED_SHORTCUT_SCAN_ORDER.forEach((slotKey, idx) => {
    if (raw.quickSlots[slotKey]) mask |= 1 << (8 + idx);
  });
  if (raw.weaponRelease) mask |= 1 << 20;
  // WS-1: bit 21 (hotbarPageToggle) is strictly gated to weaponRules >= 36; <= 35 strictly masks out bit 21+.
  if (weaponRules !== undefined && weaponRules >= 36 && raw.hotbarPageToggle) {
    mask |= 1 << 21;
  }
  return mask;
}

export function decodeInputMask(mask: number, weaponRules?: WeaponRules): RawInputStateV36 {
  const raw: RawInputStateV36 = createEmptyRawInput();
  raw.left = Boolean(mask & (1 << 0));
  raw.right = Boolean(mask & (1 << 1));
  raw.up = Boolean(mask & (1 << 2));
  raw.down = Boolean(mask & (1 << 3));
  raw.attack = Boolean(mask & (1 << 4));
  raw.skillZ = Boolean(mask & (1 << 5));
  raw.jump = Boolean(mask & (1 << 6));
  raw.space = Boolean(mask & (1 << 7));
  FIXED_SHORTCUT_SCAN_ORDER.forEach((slotKey, idx) => {
    if (mask & (1 << (8 + idx))) raw.quickSlots[slotKey] = true;
  });
  if (mask & (1 << 20)) raw.weaponRelease = true;
  if (weaponRules !== undefined && weaponRules >= 36 && (mask & (1 << 21))) {
    raw.hotbarPageToggle = true;
  }
  return raw;
}

/** Settle a Fengzhen Arena Ladder victory: advance tier up to 10, grant rewards, save deterministic replay! */
export function applyArenaVictory(
  profile: PlayerCampaignProfile,
  tierInput: number,
  replayRecord?: ArenaReplayRecord
): { meta: ArenaTierMeta; promotedTo: number } {
  hydrateProfileDefaults(profile);
  const meta = getArenaTierMeta(tierInput);
  profile.materials.gold += meta.rewardGold;
  profile.materials.hellInvitations += meta.rewardHellTickets;
  profile.materials.despairSeals = (profile.materials.despairSeals ?? 0) + meta.rewardDespairSeals;
  profile.arenaWins = (profile.arenaWins ?? 0) + 1;

  const promotedTo = Math.min(ARENA_MAX_TIER, Math.max(profile.arenaTier ?? 1, meta.tier + 1));
  profile.arenaTier = promotedTo;
  profile.arenaBestTier = Math.max(profile.arenaBestTier ?? 1, meta.tier);
  if (meta.tier === ARENA_MAX_TIER && !profile.worldMilestones.includes('arena_tier10_grandmaster')) {
    profile.worldMilestones.push('arena_tier10_grandmaster');
  }

  if (replayRecord) {
    profile.arenaReplays = [replayRecord, ...(profile.arenaReplays ?? [])].slice(0, 5);
  }
  return { meta, promotedTo };
}
