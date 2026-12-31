import { caption, skillName, displayText } from './displayNames';
import { schoolByBranch } from './voyages';
import { loadValidatedGameData } from './gameData';
import { deviceOnly } from './fieldDevices';
import { selectedSkills } from './skillOptions';
import rawCurriculum from '@data/curriculum/branches-71-curriculum.json';
import rawDojoTargets from '@data/monsters/dojo-targets.json';
import { CURRENT_WEAPON_RULES, type ClassId, type SkillDefinition } from './types';
import type { PlayerCampaignProfile } from './progression';
import { hydrateProfileDefaults, JOB_LABELS_CN } from './progression';

export interface BranchCurriculumEntry {
  id: string;
  index: number;
  family: string;
  profession: string;
  tier: 'T0' | 'T1' | 'T2';
  directPlayable: boolean;
  playableClassId: ClassId;
  skillCountInRef: number;
  signatureSkills: string[];
  drillCategory: string;
  targetId: string;
  objective: string;
}

export interface Curriculum71Dataset {
  totalBranches: number;
  branches: BranchCurriculumEntry[];
  families: string[];
}

const cache=new WeakMap<ReturnType<typeof loadValidatedGameData>,Curriculum71Dataset>();

/** Actual commands for this exercise, never examples from the reference game. */
export function drillMoves(skills:readonly SkillDefinition[],category:string) {
  const coreSkills=skills.filter(s=>(s.skillOrigin??'core14')==='core14');
  const pool=coreSkills.length?coreSkills:skills;
  const at=(slot:string)=>pool.find(s=>s.slotKey===slot)!;
  const attacks=pool.filter(s=>!['X','Z','R','T','Y'].includes(s.slotKey) &&
    !deviceOnly(s.id) && s.timeline.hits.length && s.id!=='spitfire_q');
  const poise=(s:SkillDefinition)=>s.timeline.hits.reduce((n,h)=>n+h.basePoiseDamage,0);
  const ordered=attacks.slice().sort((a,b)=>a.timeline.hits[0].activeTicks[0]-b.timeline.hits[0].activeTicks[0]);
  const quick=ordered.find(s=>s.cancelFromBasicWindowTicks)??ordered[0];
  const multi=attacks.slice().sort((a,b)=>b.timeline.hits.length-a.timeline.hits.length)
    .find(s=>s.cancelFromBasicWindowTicks&&s.id!==quick.id)??quick;
  const burst=attacks.find(s=>s.cubeCost>0)??at('R');
  switch(category){
    case '破招反制':return [at('X'),quick,burst===quick?at('R'):burst];
    case 'Y轴错位起手':return [at('X'),quick];
    case '浮空压起身':return [at('Z'),at('X'),multi,quick];
    case '抓轰炮破韧':{
      const opener=attacks.find(s=>s.isGrab || poise(s)>=12)??burst;
      return [opener,multi===opener?quick:multi,at('R')];
    }
    case '柔化取消爆发':return [skills.find(s=>s.buffEffect&&!s.timeline.hits.length)??at('G'),at('X'),quick,at('R')];
    default:throw Error('未知实练课题 '+category);
  }
}

const goals:Record<string,string>={
  '破招反制':'用两次不同出招打出破招，再用消耗无色的技能命中。',
  'Y轴错位起手':'纵向错开至少 30 像素避开来袭，回到同一行后连续两次出招命中，至少用一次技能。',
  '浮空压起身':'挑空后用普攻命中取消接技能，打到 12 连击，再用新的一招压落地。',
  '抓轰炮破韧':'抓取或高削韧技能起手，打空韧性后在虚弱期间用新技能命中。',
  '柔化取消爆发':'先开启 15 秒计时，再施放增益、普攻命中取消接技能，最后让觉醒终结段命中。',
};

/**
 * Keep the 71 stable course IDs and first-seen order of the 18 origin filters.
 * P1-13 Startup FK Validation: Verifies every branch targetId exists in dojo-targets.json!
 */
export function loadCurriculum71(data=loadValidatedGameData()): Curriculum71Dataset {
  const cached=cache.get(data);
  if(cached)return cached;
  const raw = rawCurriculum as { totalBranches: number; branches: BranchCurriculumEntry[] };
  const validTargets = new Set(
    ((rawDojoTargets as { targets: Array<{ id: string }> }).targets ?? []).map((t) => t.id)
  );
  for (const b of raw.branches) {
    if (!validTargets.has(b.targetId)) {
      throw new Error(
        `Curriculum71 FK error: branch ${b.id} (${b.profession}) references unknown Dojo targetId "${b.targetId}"`
      );
    }
  }
  const families = Array.from(new Set(raw.branches.map((b) => b.family)));
  const curriculum = {
    totalBranches: raw.totalBranches,
    branches: raw.branches.map(b=>{
      const id=schoolByBranch.get(b.index)??b.playableClassId;
      const skills=selectedSkills(data.classPacks[id],undefined,CURRENT_WEAPON_RULES);
      const moves=drillMoves(skills,b.drillCategory);
      return {...b,playableClassId:id,directPlayable:true,profession:displayText('job/'+id+'/name',JOB_LABELS_CN[id].base),
        objective:goals[b.drillCategory],signatureSkills:[...new Set(moves.map(s=>skillName(s)))]};
    }),
    families,
  };
  cache.set(data,curriculum);
  return curriculum;
}

/**
 * Record verified in-Dojo completion of a curriculum branch drill (called ONLY when the player
 * actually performs the required combo/counter/groggy/burst inside Windmill Dojo!).
 */
export function markCurriculumDrillVerified(
  profile: PlayerCampaignProfile,
  branchId: string
): boolean {
  hydrateProfileDefaults(profile);
  const verified = profile.verifiedCurriculumDrills!;
  if (verified.includes(branchId)) return false;
  verified.push(branchId);
  return true;
}

/**
 * Claim graduation reward for a verified branch drill (fixes P1-13 / B16):
 * Rejects claiming in Town unless the drill was actually completed in Dojo!
 */
export function completeCurriculumDrill(
  profile: PlayerCampaignProfile,
  branchId: string
): { newlyCompleted: boolean; totalCompleted: number; reason?: string } {
  hydrateProfileDefaults(profile);
  const done = profile.completedCurriculum71!;
  if (done.includes(branchId)) {
    return { newlyCompleted: false, totalCompleted: done.length, reason: '该课题已结业领奖' };
  }
  if (!profile.verifiedCurriculumDrills!.includes(branchId)) {
    return {
      newlyCompleted: false,
      totalCompleted: done.length,
      reason: caption("请先点击【进场演练】在岑岳修炼场完成该课题实战目标后再领取结业奖励！"),
    };
  }
  done.push(branchId);
  profile.materials.gold += 8000;
  profile.materials.hellInvitations += 2;
  return { newlyCompleted: true, totalCompleted: done.length };
}
