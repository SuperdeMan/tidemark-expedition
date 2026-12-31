import { caption } from './displayNames';
import type { PlayableJobId, PlayerCampaignProfile, V27PresetChoice } from './progression';
import type { WeaponRules } from './types';

export type BuildTransformId =
  | 'CP01'
  | 'CP02'
  | 'CP03'
  | 'CP04'
  | 'CP05'
  | 'CP06'
  | 'CP07'
  | 'CP08'
  | 'OV01'
  | 'OV02'
  | 'OV03'
  | 'OV04';

export type BuildTransformMode = 'campaign' | 'arena' | 'dojo' | 'dojo_real';

export interface BuildTransformSpec {
  id: BuildTransformId;
  sourceKind: 'cp' | 'ov9';
  itemId: string;
  jobId: PlayableJobId;
  targetSkillId: string;
  title: string;
  summary: string;
  /** True when the player can act freely while the remaining hits/field persist. */
  leaveBehind: boolean;
  /** True when this transform replaces the item's legacy extraHitRatio echo (never double-fires!). */
  absorbsLegacyExtraHit: boolean;
  /** Arena exclusion note per B3 §2.1. */
  arenaDisabledReason: string;
}

export const BUILD_TRANSFORMS: readonly BuildTransformSpec[] = [
  {
    id: 'CP01',
    sourceKind: 'cp',
    itemId: 'voycp_weapon_master_W',
    jobId: 'weapon_master',
    targetSkillId: 'wm_illusion_sword_dance',
    title: caption("剑气离身 · 残像剑舞"),
    summary: '本体连斩 3 次后可自由行动，剑影留在原处续斩 7 次。',
    leaveBehind: true,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: '天梯禁用 CP 护石形态脱手改造，保留原版动作节奏。',
  },
  {
    id: 'CP02',
    sourceKind: 'cp',
    itemId: 'cp_blood_instant',
    jobId: 'berserker',
    targetSkillId: 'bz_blood_sword',
    title: caption("血剑瞬爆 · 赤潮血剑"),
    summary: caption("赤潮血剑首击立即引爆，缩短收势。狂热不再减冷却。"),
    leaveBehind: false,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: '天梯禁用 CP 护石瞬爆改造，保留原版 60/40 手动引爆窗口。',
  },
  {
    id: 'CP03',
    sourceKind: 'cp',
    itemId: 'voycp_asura_E',
    jobId: 'asura',
    targetSkillId: 'asura_e',
    title: caption("阵法脱手 · 镇海法阵"),
    summary: caption("镇海法阵在原地继续旋转，角色可以离阵。刻印在启动时扣一次，换房后法阵消失。"),
    leaveBehind: true,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: caption("天梯禁用镇海法阵脱手改造。"),
  },
  {
    id: 'CP04',
    sourceKind: 'cp',
    itemId: 'voycp_brawler_W',
    jobId: 'brawler',
    targetSkillId: 'brawler_w',
    title: caption("独立投掷 · 巷战风暴"),
    summary: caption("巷战风暴由装置持续投掷，角色可以施放其他技能。"),
    leaveBehind: true,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: caption("天梯禁用巷战风暴装置化改造。"),
  },
  {
    id: 'CP05',
    sourceKind: 'cp',
    itemId: 'voycp_ranger_E',
    jobId: 'ranger',
    targetSkillId: 'rg_double_gunhawk',
    title: caption("首返自接 · 回旋双隼"),
    summary: caption("回旋双隼第一次返回时自动接枪，第二次返回时仍需再按本招接枪。"),
    leaveBehind: true,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: '天梯禁用双鹰自动接枪改造。',
  },
  {
    id: 'CP06',
    sourceKind: 'cp',
    itemId: 'voycp_spitfire_E',
    jobId: 'spitfire',
    targetSkillId: 'spitfire_e',
    title: caption("十七发狙击 · 远程狙击"),
    summary: caption("远程狙击连续发射 17 发，逐枪锁定目标。"),
    leaveBehind: false,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: '天梯禁用十七发狙击形态改造。',
  },
  {
    id: 'CP07',
    sourceKind: 'cp',
    itemId: 'voycp_elementalist_W',
    jobId: 'elementalist',
    targetSkillId: 'el_black_hole',
    title: caption("星核留场 · 暗涡坍缩"),
    summary: '黑洞留场吸附敌人并持续造成伤害，角色可以离开。无法移动的首领不会被拉动。',
    leaveBehind: true,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: '天梯禁用黑洞脱手留场改造。',
  },
  {
    id: 'CP08',
    sourceKind: 'cp',
    itemId: 'voycp_witch_E',
    jobId: 'witch',
    targetSkillId: 'witch_e',
    title: caption("脱手电鳗 · 电鳗线圈"),
    summary: caption("电鳗线圈独立持续攻击，角色可以离开装置。"),
    leaveBehind: true,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: '天梯禁用电鳗装置脱手改造。',
  },
  {
    id: 'OV01',
    sourceKind: 'ov9',
    itemId: 'ov9_seven_wounds',
    jobId: 'weapon_master',
    targetSkillId: 'wm_draw_sword',
    title: caption("七弦剑气 · 远端回斩"),
    summary: caption("拔刀式追加远端回斩，保留各武器的出招方式。与次元残影护石共用一道残波。"),
    leaveBehind: false,
    absorbsLegacyExtraHit: false,
    arenaDisabledReason: caption("天梯禁用裂隙九件形态改造。"),
  },
  {
    id: 'OV02',
    sourceKind: 'ov9',
    itemId: 'ov9_dark_blood',
    jobId: 'berserker',
    targetSkillId: 'bz_outrage_break',
    title: '厄运血柱 · 原地喷发',
    summary: caption("震地崩裂改为原地喷发五次血柱，角色提前收势。与归港追击石同时装备也只生成一组血柱。"),
    leaveBehind: true,
    absorbsLegacyExtraHit: true,
    arenaDisabledReason: caption("天梯禁用裂隙九件形态改造。"),
  },
  {
    id: 'OV03',
    sourceKind: 'ov9',
    itemId: 'ov9_toy_arsonist',
    jobId: 'mechanic',
    targetSkillId: 'mechanic_a',
    title: '纵火双机 · 双追击者',
    summary: caption("同时部署两台 巡蜂 追击者，各自寻敌，一次施放只扣一份消耗。"),
    leaveBehind: true,
    absorbsLegacyExtraHit: false,
    arenaDisabledReason: caption("天梯禁用裂隙九件形态改造。"),
  },
  {
    id: 'OV04',
    sourceKind: 'ov9',
    itemId: 'ov9_divine_cyclone',
    jobId: 'exorcist',
    targetSkillId: 'exorcist_f',
    title: '双虎雷线 · 式神白虎',
    summary: '改变式神白虎的布阵方式，沿雷线攻击范围内的敌人。',
    leaveBehind: true,
    absorbsLegacyExtraHit: false,
    arenaDisabledReason: caption("天梯禁用裂隙九件形态改造。"),
  },
] as const;

export const BUILD_TRANSFORM_BY_ID: Readonly<Record<BuildTransformId, BuildTransformSpec>> =
  Object.fromEntries(BUILD_TRANSFORMS.map((t) => [t.id, t])) as Record<BuildTransformId, BuildTransformSpec>;

/** Read per-job & per-preset v27 choices safely (never mutates old profiles!). */
export function getV27PresetChoice(
  profile: Pick<PlayerCampaignProfile, 'jobId' | 'activeSkillPresetIndex' | 'v27PresetChoices'> | null | undefined,
  jobIdOverride?: PlayableJobId,
  presetIndexOverride?: number,
): V27PresetChoice {
  if (!profile?.v27PresetChoices) return {};
  const job = jobIdOverride ?? profile.jobId;
  const idx = presetIndexOverride ?? profile.activeSkillPresetIndex ?? 0;
  return profile.v27PresetChoices[job]?.[idx] ?? {};
}

/** Update per-job & per-preset v27 choices cleanly on profile. */
export function updateV27PresetChoice(
  profile: PlayerCampaignProfile,
  patch: Partial<V27PresetChoice>,
  jobIdOverride?: PlayableJobId,
  presetIndexOverride?: number,
): V27PresetChoice {
  const job = jobIdOverride ?? profile.jobId;
  const idx = presetIndexOverride ?? profile.activeSkillPresetIndex ?? 0;
  if (!profile.v27PresetChoices) profile.v27PresetChoices = {};
  if (!profile.v27PresetChoices[job]) profile.v27PresetChoices[job] = {};
  const next: V27PresetChoice = {
    ...(profile.v27PresetChoices[job]![idx] ?? {}),
    ...patch,
  };
  profile.v27PresetChoices[job]![idx] = next;
  return next;
}

export interface ResolvedBuildTransforms {
  active: BuildTransformSpec[];
  disabled: Array<{ spec: BuildTransformSpec; reason: string }>;
  /** True when CP02 is actively bound to H Blood Sword (stops cp_blood_instant from matching Q!). */
  bloodInstantBoundToH: boolean;
  /** True when the matched CP transform absorbs legacy extraHitRatio echo to avoid double playback. */
  absorbsLegacyExtraHit: boolean;
}

/**
 * Authoritative v27 build transform resolver (B3 §5.1):
 * - Strictly inactive when weaponRules < 27.
 * - Disabled in Arena (returns explicit disabledReason) and plain Dojo without real build.
 * - Honors preset opt-out (`disabledTransforms`) and Berserker `bloodInstantMode` ('legacy_q' default vs 'blood_sword_h').
 * - Explicitly forbids applying transforms to studio-overridden custom timelines (`isStudioTimeline`).
 */
export function resolveSkillBuildTransforms(params: {
  weaponRules: WeaponRules;
  mode: BuildTransformMode;
  jobId: PlayableJobId;
  skillId: string;
  activeChronicleId: string | null;
  equippedTalismanIds: readonly string[];
  presetChoice?: V27PresetChoice;
  isStudioTimeline?: boolean;
}): ResolvedBuildTransforms {
  const active: BuildTransformSpec[] = [];
  const disabled: Array<{ spec: BuildTransformSpec; reason: string }> = [];
  const choice = params.presetChoice ?? {};
  const optOuts = new Set(choice.disabledTransforms ?? []);

  const bloodInstantBoundToH =
    params.weaponRules >= 27 &&
    params.jobId === 'berserker' &&
    params.equippedTalismanIds.includes('cp_blood_instant') &&
    choice.bloodInstantMode === 'blood_sword_h' &&
    !optOuts.has('CP02');

  if (params.weaponRules < 27) {
    return { active, disabled, bloodInstantBoundToH: false, absorbsLegacyExtraHit: false };
  }

  for (const spec of BUILD_TRANSFORMS) {
    if (spec.jobId !== params.jobId || spec.targetSkillId !== params.skillId) continue;
    const equipped =
      spec.sourceKind === 'cp'
        ? params.equippedTalismanIds.includes(spec.itemId)
        : params.activeChronicleId === spec.itemId;
    if (!equipped) continue;

    if (spec.id === 'CP02' && choice.bloodInstantMode !== 'blood_sword_h') {
      disabled.push({ spec, reason: '当前为「原 Q 冷却模式」，切换至「H 血剑瞬爆模式」后启用瞬爆形态。' });
      continue;
    }
    if (optOuts.has(spec.id)) {
      disabled.push({ spec, reason: '已在构筑页手动关闭此形态改造，保留现行形态。' });
      continue;
    }
    if (params.isStudioTimeline) {
      disabled.push({ spec, reason: '帧盒工坊自定义时间轴下禁用形态改造，保持手工帧表稳定。' });
      continue;
    }
    if (params.mode === 'arena') {
      disabled.push({ spec, reason: spec.arenaDisabledReason });
      continue;
    }
    if (params.mode === 'dojo') {
      disabled.push({ spec, reason: caption("普通修炼场不加载正式裂隙/护石形态，请在原装练习或同靶试算中查看。") });
      continue;
    }
    active.push(spec);
  }

  return {
    active,
    disabled,
    bloodInstantBoundToH,
    absorbsLegacyExtraHit: active.some((s) => s.absorbsLegacyExtraHit),
  };
}
