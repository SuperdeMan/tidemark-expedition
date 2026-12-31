import { caption } from './displayNames';
import type { DungeonDefinition } from './m1Data';
import type { AccountSaveState } from './persistence';
import type { GearTemplate, PlayerCampaignProfile, PlayableJobId } from './progression';
import { JOB_LABELS_CN, createStarterProfile, hydrateProfileDefaults } from './progression';
import type { ClassId } from './types';

export const ILLUSION_TOWER_MAX_FLOOR = 25;

export interface IllusionTowerFloorMeta {
  floor: number;
  title: string;
  opponentLabel: string;
  recommendedLv: number;
  spawns: string[];
  bossId: string;
  goldReward: number;
  expReward: number;
  coalsReward: number;
  isMilestone: boolean;
}

const ILLUSION_BOSS_CYCLE: Array<{ id: string; label: string }> = [
  { id: 'mob_goblin_thrower', label: '迷妄幻影 · 哥布林投掷队' },
  { id: 'elite_goblin_captain', label: '迷妄幻影 · 投掷十夫长' },
  { id: 'boss_tau_king_shauta', label: caption("迷妄幻影 · 牛首王赫岩") },
  { id: 'boss_flame_binoche', label: caption("迷妄幻影 · 绯烬女巫") },
  { id: 'boss_sieghart', label: caption("迷妄幻影 · 炫光城主伊铠") },
  { id: 'boss_shadow_kage', label: caption("迷妄幻影 · 暗黑断影卫") },
  { id: 'boss_headless_knight', label: caption("迷妄幻影 · 无头骑士卫林") },
  { id: 'boss_bwanga', label: caption("迷妄幻影 · 族长凛峦") },
  { id: 'boss_piper_pete', label: caption("迷妄幻影 · 魔笛使者列欧") },
  { id: 'apc_tower_duelist', label: caption("迷梦塔顶层 · 死神默罗使徒") },
];

/** Generate any of the 25 Tower of Illusion floors (迷妄之塔 25 层 — zero daily cap!). */
export function getIllusionTowerFloorMeta(floorInput: number): IllusionTowerFloorMeta {
  const floor = Math.max(1, Math.min(ILLUSION_TOWER_MAX_FLOOR, Math.floor(floorInput)));
  const recommendedLv = Math.min(60, 20 + Math.floor((floor / 25) * 40));
  const pick =
    floor === 25
      ? ILLUSION_BOSS_CYCLE[ILLUSION_BOSS_CYCLE.length - 1]
      : ILLUSION_BOSS_CYCLE[(floor - 1) % (ILLUSION_BOSS_CYCLE.length - 1)];
  const isMilestone = floor % 5 === 0;
  return {
    floor,
    title: `迷梦塔 第${floor}层 · ${pick.label}`,
    opponentLabel: pick.label,
    recommendedLv,
    spawns: [floor >= 15 && !isMilestone ? `${pick.id}:2` : `${pick.id}:1`],
    bossId: pick.id,
    goldReward: 5000 + floor * 1400,
    expReward: 18000 + floor * 9500,
    coalsReward: isMilestone ? 18 : 6,
    isMilestone,
  };
}

export function buildIllusionTowerFloorDungeon(floorInput: number): DungeonDefinition {
  const meta = getIllusionTowerFloorMeta(floorInput);
  return {
    id: `illusion_tower_f${meta.floor}`,
    challenge: { kind: 'illusion', step: meta.floor },
    region: 'illusion_tower',
    regionCn: '灰谷 · 迷梦塔 25 层',
    name: meta.title,
    recommendedLevel: [meta.recommendedLv, Math.min(65, meta.recommendedLv + 6)],
    firstClearExp: meta.expReward,
    repeatExp: Math.round(meta.expReward * 0.5),
    goldReward: meta.goldReward,
    theme: 'death_tower',
    unlockAfter: null,
    milestoneTag: meta.floor === 25 ? 'illusion_tower_f25_cleared' : null,
    featuredDrops: [
      `金币 +${meta.goldReward.toLocaleString()}`,
      `炉岩炭 ×${meta.coalsReward}`,
      meta.floor === 25 ? '★ 迷妄征服者称号凭证' : '可直连下一层',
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

export function applyIllusionFloorClear(
  profile: PlayerCampaignProfile,
  floorInput: number
): { meta: IllusionTowerFloorMeta; nextFloor: number | null } {
  hydrateProfileDefaults(profile);
  const meta = getIllusionTowerFloorMeta(floorInput);
  profile.materials.gold += meta.goldReward;
  profile.materials.furnaceCoals += meta.coalsReward;
  if (meta.floor > (profile.illusionTowerHighestFloor ?? 0)) {
    profile.illusionTowerHighestFloor = meta.floor;
  }
  if (meta.floor === 25 && !profile.worldMilestones.includes('illusion_tower_f25_cleared')) {
    profile.worldMilestones.push('illusion_tower_f25_cleared');
  }
  return {
    meta,
    nextFloor: meta.floor < ILLUSION_TOWER_MAX_FLOOR ? meta.floor + 1 : null,
  };
}

export const MIRROR_REWARD = {gold:120_000,colorlessCubes:120} as const;

export function mirrorOpponent(job:PlayableJobId){
  const title=JOB_LABELS_CN[job].secondAwakening.replace(/\s*[（(]二觉[)）]$/,'');
  return title+'之影';
}

/**
 * P1-20 / S04: Lv.85 True Awakening Personal Inner-Demon Trial (真·觉醒个人心魔试炼).
 * Clearing this 1v1 Mirror Trial sets `profile.trueAwakeningTrialCleared = true`, unlocking 3A cleanly per §3.2!
 */
export function buildTrueAwakeningTrialDungeon(classId: ClassId): DungeonDefinition {
  return {
    id: 'trial_true_awakening_inner_demon',
    region: 'true_awakening_trial',
    regionCn: '本源觉醒 · 心魔试炼',
    name: '真·觉醒个人心魔试炼 · '+mirrorOpponent(classId),
    recommendedLevel: [85, 85],
    firstClearExp: 0,
    repeatExp: 0,
    goldReward: MIRROR_REWARD.gold,
    theme: 'despair_spire',
    unlockAfter: null,
    milestoneTag: 'true_awakening_trial_cleared',
    featuredDrops: ['★ 解锁 Lv.85 真·觉醒 (Y) 资格', '无色晶屑 ×'+MIRROR_REWARD.colorlessCubes],
    bossId: 'boss_soldoros_f100',
    rooms: [
      {
        coord: '0_0',
        type: 'boss',
        doors: [],
        spawns: ['boss_soldoros_f100:1'],
      },
    ],
  };
}

export { upgradeAccountWorkshop } from './workshop';

/** Create a brand-new independent character profile inside the Account Roster (P1-02). */
export function createAdditionalCharacterProfile(
  account: AccountSaveState,
  characterName: string,
  gearPool: GearTemplate[],
  job: PlayableJobId='slayer_novice'
): PlayerCampaignProfile {
  const nextIndex = account.characters.length + 1;
  const cid = `char_arad_${String(nextIndex).padStart(2, '0')}_${Date.now().toString(36).slice(-4)}`;
  const fresh = createStarterProfile(gearPool,job);
  fresh.characterId = cid;
  fresh.workshopLevels = { ...account.workshopLevels };
  fresh.activeRun = null;
  for (const item of Object.values(fresh.equipped)) {
    if (item) item.uid = cid + '_' + item.uid;
  }
  fresh.characterName = characterName.trim() || `澜陆远行者 #${nextIndex}`;
  account.characters.push({
    characterId: fresh.characterId,
    characterName: fresh.characterName,
    jobId: fresh.jobId,
    level: fresh.level,
    awakeningTier: 0,
    updatedAtIso: new Date().toISOString(),
  });
  account.activeCharacterId = fresh.characterId;
  return fresh;
}
