import { JOB_LABELS_CN } from './jobNames';
import { caption, displayText } from '@core/displayNames';
import { version as packageVersion } from '../../package.json';
import { type PlayableJobId } from '@core/progression';
import { isVoyage } from '@core/voyages';
import type { ClassId } from '@core/types';
import { CLASSIC_T0_JOBS } from '@core/albertSteal';

/** B4-21: Unified surface display title & version label (never changes package.json version or save paths!). */
export const APP_DISPLAY_TITLE = caption("潮痕远征");
export const APP_VERSION_TAG = packageVersion;
export const APP_WINDOW_TITLE = `${APP_DISPLAY_TITLE} ${APP_VERSION_TAG}`;

/** B4-21: Unified workshop & NPC display names keyed by stable internal IDs. */
export const WORKSHOP_DISPLAY_NAME = caption("托伦装备制作");

export const SURFACE_NPC_NAMES = {
  seria: { name: displayText('npc/seria/name','芙宁'), role: '旅馆补给与初见引导' },
  gsd: { name: displayText('npc/gsd/name','盲剑师'), role: caption("缚刃者转职与觉醒导师") },
  kiri: { name: displayText('npc/kiri/name','塔薇'), role: '装备强化与锻造' },
  linus: { name: displayText('npc/linus/name','托伦'), role: WORKSHOP_DISPLAY_NAME },
  grandis: { name: displayText('npc/grandis/name','瑟琳'), role: '深渊愿望与史诗图鉴' },
  fengzhen: { name: displayText('npc/fengzhen/name','岑岳'), role: caption("岑岳武道馆与修炼场") },
  albert: { name: displayText('npc/albert/name','洛奇'), role: 'Lv.35 偷师试炼与借技' },
  anton_cmd: { name: displayText('npc/anton_cmd/name','皇女亲卫'), role: caption("烬背攻坚 · 20分钟") },
} as const;

/** Lineage-appropriate mentor title per B4-21. */
export function mentorDisplayNameForJob(jobId: PlayableJobId): string {
  const lineage = JOB_LABELS_CN[jobId].lineage;
  switch (lineage) {
    case 'slayer':
      return caption("盲剑师 · 缚刃者导师");
    case 'fighter':
      return caption("岑岳 · 武斗家导师");
    case 'gunner':
      return caption("塔薇 · 铳械师导师");
    case 'mage':
      return caption("绮珊 · 魔法师导师");
    case 'priest':
      return caption("瑟琳 · 誓约者导师");
    default:
      return caption("澜陆职业导师");
  }
}

export type JobDisplayGroupId = 'classic_t0' | 'other_base' | 'extended';

export const JOB_DISPLAY_GROUP_LABELS: Record<JobDisplayGroupId, string> = {
  classic_t0: '经典 5 系 20 职',
  other_base: '其他基础职业 (8)',
  extended: '扩展/原创流派 (43)',
};

const CLASSIC_T0_SET = new Set<string>(CLASSIC_T0_JOBS);

/** Shared 3-group classification used identically by CharacterChoice and ProfessionTraining (B4-18). */
export function classifyJobGroup(jobId: PlayableJobId): JobDisplayGroupId {
  if (jobId === 'slayer_novice' || CLASSIC_T0_SET.has(jobId)) return 'classic_t0';
  if (isVoyage(jobId as ClassId)) return 'extended';
  return 'other_base';
}
