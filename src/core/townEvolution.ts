import { caption } from './displayNames';
import type { DungeonDefinition } from './m1Data';
import {
  JOB_LABELS_CN,
  canCompleteFirstAwakening,
  canCompleteSecondAwakening,
  canCompleteTrueAwakening,
  completeFirstAwakening,
  completeSecondAwakening,
  completeTrueAwakening,
  getAwakeningTitleForJob,
  type PlayableJobId,
  type PlayerCampaignProfile,
} from './progression';

export type KeepsakeId = 'lotus_tentacle_specimen' | 'borodin_broken_horn' | 'skasa_dragon_scale';

export interface KeepsakeMeta {
  readonly id: KeepsakeId;
  readonly name: string;
  readonly districtId: 'west_coast' | 'hendon_myre';
  readonly requiredDungeonId: string;
  readonly description: string;
}

export const KEEPSAKE_CATALOG: Readonly<Record<KeepsakeId, KeepsakeMeta>> = Object.freeze({
  lotus_tentacle_specimen: {
    id: 'lotus_tentacle_specimen',
    name: '潮壳触须标本',
    districtId: 'west_coast',
    requiredDungeonId: 'beh_second_spine',
    description: '领航员弥夏保存的返航纪念，仅记入纪念图鉴，不占用装备槽。',
  },
  borodin_broken_horn: {
    id: 'borodin_broken_horn',
    name: '铸王残角',
    districtId: 'hendon_myre',
    requiredDungeonId: 'ancient_kings_ruin',
    description: caption("铸王遗迹胜利证明，陈列于弯月酒馆柜台。"),
  },
  skasa_dragon_scale: {
    id: 'skasa_dragon_scale',
    name: '皑牙冰龙鳞',
    districtId: 'hendon_myre',
    requiredDungeonId: 'snow_skasa_lair',
    description: caption("冰龙皑牙讨伐证明，陈列于弯月酒馆展架。"),
  },
});

export type BladeMasterId = 'aganzo' | 'vaughn' | 'siran' | 'bwanga';

export interface BladeMasterSeat {
  readonly id: BladeMasterId;
  readonly name: string;
  readonly dialogue: string;
  readonly sparOpponentId: string;
  readonly rewardsOnSpar: false;
}

export const BLADE_MASTER_ROSTER: readonly BladeMasterSeat[] = [
  {
    id: 'aganzo',
    name: '戴恩',
    dialogue: caption("酒馆里的风比哀钟洞窟温和多了。若想试剑，我随时奉陪。"),
    sparOpponentId: 'apc_arena_duelist',
    rewardsOnSpar: false,
  },
  {
    id: 'vaughn',
    name: '赤砾',
    dialogue: caption("帝国剑法讲究先手与破绽。来切磋一局，不计胜负与彩头。"),
    sparOpponentId: 'apc_arena_duelist',
    rewardsOnSpar: false,
  },
  {
    id: 'siran',
    name: '白岭',
    dialogue: caption("时隙之门还没彻底安静。趁这杯酒没凉，过两招看看你的太刀节奏。"),
    sparOpponentId: 'apc_arena_duelist',
    rewardsOnSpar: false,
  },
  {
    id: 'bwanga',
    name: '凛峦',
    dialogue: caption("能从皑牙巢穴活着回来的人不多。拿起顺手的兵器，让我试试斤两。"),
    sparOpponentId: 'apc_arena_duelist',
    rewardsOnSpar: false,
  },
];

export interface TownEvolutionSnapshot {
  readonly characterId: string;
  readonly elvengard: {
    readonly wreathVisible: boolean;
    readonly linusQuickEngraveVisible: boolean;
  };
  readonly westCoast: {
    readonly gblSurvivorsRestored: boolean;
    readonly tentacleKeepsakeState: 'locked' | 'claimable' | 'claimed';
  };
  readonly hendonMyreTavern: {
    readonly borodinHornDisplayed: boolean;
    readonly skasaScaleDisplayed: boolean;
    readonly bladeMastersUnlocked: boolean;
    readonly activeBladeMaster: BladeMasterSeat | null;
    readonly availableBladeMasters: readonly BladeMasterSeat[];
  };
  readonly ghent: {
    readonly mechReturned: boolean;
    readonly bulletHolesRepaired: boolean;
    readonly victoryBannerRaised: boolean;
    readonly plazaMechVisible: boolean;
    readonly stage: 'under_siege' | 'mech_returned' | 'rebuilt';
  };
}

/**
 * C4-26: Pure character-scoped town evolution projector.
 * Derives all 4 persistent world changes directly from `clearedDungeons`, `keepsakes`, and contracted dolls
 * without mutating profile or auto-claiming rewards on load!
 */
export function evaluateTownEvolution(
  profile: Pick<PlayerCampaignProfile, 'characterId' | 'clearedDungeons' | 'keepsakes' | 'ownedDolls'>,
  contractedBladeMasters?: readonly BladeMasterId[],
): TownEvolutionSnapshot {
  const cleared = new Set(profile.clearedDungeons ?? []);
  const keepsakes = new Set(profile.keepsakes ?? []);

  // 1. Elvengard: strictly gf_shadow_thunderland (NEVER lorien_1!)
  const forestPurified = cleared.has('gf_shadow_thunderland');

  // 2. West Coast: beh_second_spine restores followers & unlocks claimable keepsake (never auto-claimed!)
  const lotusCleared = cleared.has('beh_second_spine');
  const tentacleState: 'locked' | 'claimable' | 'claimed' = !lotusCleared
    ? 'locked'
    : keepsakes.has('lotus_tentacle_specimen')
      ? 'claimed'
      : 'claimable';

  // 3. Moonlight Tavern: independent displays for Kings Ruin horn & Skasa scale; BOTH unlocks rotating Blade Masters!
  const horn = cleared.has('ancient_kings_ruin');
  const scale = cleared.has('snow_skasa_lair');
  const bothTrophies = horn && scale;
  const contracted = contractedBladeMasters
    ? BLADE_MASTER_ROSTER.filter((bm) => contractedBladeMasters.includes(bm.id))
    : BLADE_MASTER_ROSTER.filter((bm) => {
        const dolls = profile.ownedDolls ?? {};
        if (bm.id === 'aganzo') return (dolls['doll_aganzo'] ?? 0) > 0 || bothTrophies;
        if (bm.id === 'vaughn') return (dolls['doll_vaughn'] ?? 0) > 0 || bothTrophies;
        return bothTrophies;
      });
  const activeBladeMaster =
    bothTrophies && contracted.length > 0
      ? contracted[profile.clearedDungeons.length % contracted.length]!
      : null;

  // 4. Ghent: gh_south_gate -> mech returned (transition); BOTH gh_south_gate & oc_kartel_hq -> rebuilt plaza!
  const mechReturned = cleared.has('gh_south_gate');
  const kartelCleared = cleared.has('oc_kartel_hq');
  const ghentRebuilt = mechReturned && kartelCleared;

  return {
    characterId: profile.characterId,
    elvengard: {
      wreathVisible: forestPurified,
      linusQuickEngraveVisible: forestPurified,
    },
    westCoast: {
      gblSurvivorsRestored: lotusCleared,
      tentacleKeepsakeState: tentacleState,
    },
    hendonMyreTavern: {
      borodinHornDisplayed: horn,
      skasaScaleDisplayed: scale,
      bladeMastersUnlocked: bothTrophies,
      activeBladeMaster,
      availableBladeMasters: bothTrophies ? contracted : [],
    },
    ghent: {
      mechReturned,
      bulletHolesRepaired: ghentRebuilt,
      victoryBannerRaised: ghentRebuilt,
      plazaMechVisible: ghentRebuilt,
      stage: ghentRebuilt ? 'rebuilt' : mechReturned ? 'mech_returned' : 'under_siege',
    },
  };
}

/** Idempotent keepsake claim onto a candidate profile (never mutates equipment slots!). */
export function claimTownKeepsake(
  candidate: PlayerCampaignProfile,
  keepsakeId: KeepsakeId,
): { ok: boolean; alreadyClaimed?: boolean; reason?: string } {
  const meta = KEEPSAKE_CATALOG[keepsakeId];
  if (!meta) return { ok: false, reason: '未知纪念物。' };
  if (!candidate.clearedDungeons.includes(meta.requiredDungeonId)) {
    return { ok: false, reason: '尚未达成该纪念物对应的通关条件。' };
  }
  if (!candidate.keepsakes) candidate.keepsakes = [];
  if (candidate.keepsakes.includes(keepsakeId)) {
    return { ok: false, alreadyClaimed: true, reason: '已收录至纪念图鉴。' };
  }
  candidate.keepsakes.push(keepsakeId);
  return { ok: true };
}

/** R16: Build a dedicated zero-reward Moonlight Tavern Blade Master sparring arena matching the active seated master. */
export function buildBladeMasterSparDungeon(master: BladeMasterSeat): DungeonDefinition {
  return {
    id: `tavern_spar_${master.id}`,
    region: 'fengzhen_arena',
    regionCn: caption("钟楼城 · 弯月酒馆"),
    name: `${caption("弯月酒馆切磋 · ")}${master.name}`,
    recommendedLevel: [55, 85],
    firstClearExp: 0,
    repeatExp: 0,
    goldReward: 0,
    theme: 'fengzhen_arena',
    unlockAfter: null,
    milestoneTag: null,
    featuredDrops: [],
    bossId: master.sparOpponentId,
    rooms: [
      {
        coord: '0_0',
        type: 'boss',
        doors: [],
        spawns: [`${master.sparOpponentId}:1`],
      },
    ],
  };
}

// ======================== C4-27: 3-Tier Awakening Ceremonies ========================

export type AwakeningCeremonyTier = 1 | 2 | 3;

export interface AwakeningCeremonyScript {
  readonly tier: AwakeningCeremonyTier;
  readonly durationMs: 3000 | 4000 | 5000;
  readonly jobId: PlayableJobId;
  readonly titleBefore: string;
  readonly titleAfter: string;
  readonly mentorName: string;
  readonly activeSkillSlot: 'R' | 'T' | 'Y';
  readonly linkedAwakeningSlot?: 'first' | 'second';
  readonly captions: readonly string[];
  readonly isReplay: boolean;
}

export function canPerformAwakeningTier(profile: PlayerCampaignProfile, tier: AwakeningCeremonyTier): boolean {
  if (tier === 1) return canCompleteFirstAwakening(profile);
  if (tier === 2) return canCompleteSecondAwakening(profile);
  return canCompleteTrueAwakening(profile);
}

export function buildAwakeningCeremonyScript(
  profile: Pick<PlayerCampaignProfile, 'jobId' | 'awakeningTier' | 'trueAwakeningLink'>,
  tier: AwakeningCeremonyTier,
  isReplay: boolean,
): AwakeningCeremonyScript {
  const jobId = profile.jobId;
  const meta = JOB_LABELS_CN[jobId] ?? JOB_LABELS_CN.weapon_master;
  const titleBefore = getAwakeningTitleForJob(jobId, Math.max(0, tier - 1));
  const titleAfter =
    tier === 3
      ? `真·${meta.base}`
      : getAwakeningTitleForJob(jobId, tier);

  if (tier === 1) {
    return {
      tier: 1,
      durationMs: 3000,
      jobId,
      titleBefore,
      titleAfter,
      mentorName: '导师引见 · 首次觉醒',
      activeSkillSlot: 'R',
      captions: [
        `导师见证了你的试炼——${titleBefore} 迈出超越极限的第一步。`,
        `称号晋升：【${titleAfter}】 · 解锁一次觉醒主动 [R]！`,
      ],
      isReplay,
    };
  }
  if (tier === 2) {
    return {
      tier: 2,
      durationMs: 4000,
      jobId,
      titleBefore,
      titleAfter,
      mentorName: caption("青漪武道 · 二次觉醒"),
      activeSkillSlot: 'T',
      captions: [
        `流派印记共鸣——${titleBefore} 领悟本源奥义。`,
        `称号晋升：【${titleAfter}】 · 解锁二次觉醒主动 [T] 与完整进阶清单！`,
      ],
      isReplay,
    };
  }
  const link = profile.trueAwakeningLink ?? 'first';
  return {
    tier: 3,
    durationMs: 5000,
    jobId,
    titleBefore,
    titleAfter,
    mentorName: '本源试炼 · 真·觉醒',
    activeSkillSlot: 'Y',
    linkedAwakeningSlot: link,
    captions: [
      `回望初战、一觉与二觉之路，内心魔影尽数斩断。`,
      `称号晋升：【${titleAfter}】 · 解锁三次觉醒 [Y]（当前关联：${link === 'second' ? '二觉 [T]' : '一觉 [R]'}，不自动篡改玩家设定）。`,
    ],
    isReplay,
  };
}

/**
 * C4-27: Commit & persist awakening promotion on candidate FIRST, and only return ceremony script on save success!
 * - Replay mode NEVER re-promotes or writes profile!
 */
export function commitAwakeningAndBuildCeremony(params: {
  profile: PlayerCampaignProfile;
  tier: AwakeningCeremonyTier;
  persistCandidate: (candidate: PlayerCampaignProfile) => { ok: boolean; error?: string };
}): { ok: boolean; script?: AwakeningCeremonyScript; error?: string } {
  const { profile, tier, persistCandidate } = params;
  if (!canPerformAwakeningTier(profile, tier)) {
    return { ok: false, error: '当前尚未满足该觉醒仪式的等级、转职或前置试炼资格。' };
  }
  const candidate = structuredClone(profile);
  const promoted =
    tier === 1
      ? completeFirstAwakening(candidate)
      : tier === 2
        ? completeSecondAwakening(candidate)
        : completeTrueAwakening(candidate);
  if (!promoted) {
    return { ok: false, error: '觉醒状态校验未通过。' };
  }
  const saved = persistCandidate(candidate);
  if (!saved.ok) {
    return { ok: false, error: saved.error ?? '觉醒进度保存失败，未解锁展示。' };
  }
  Object.assign(profile, candidate);
  return {
    ok: true,
    script: buildAwakeningCeremonyScript(profile, tier, false),
  };
}

export function canReplayAwakeningCeremony(
  profile: Pick<PlayerCampaignProfile, 'awakeningTier'>,
  tier: AwakeningCeremonyTier,
): boolean {
  return (profile.awakeningTier ?? 0) >= tier;
}
