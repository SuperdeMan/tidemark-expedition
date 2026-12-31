import { displayText, caption } from "./displayNames";
import type { DungeonDefinition,M1CampaignData } from './m1Data';
import type { PlayerCampaignProfile } from './progression';
import { CURRENT_WEAPON_RULES, type WeaponRules } from './types';
import rawChapters from '../../data/story/chapters.zh-CN.json';

export interface StoryChapterEntry {
  readonly stageId: string;
  readonly speakerId: string;
  readonly speaker: string;
  readonly before: string;
  readonly after: string;
  readonly mechanismId?: string;
  readonly plainBefore?: string;
}

const EXPANDED_CHAPTERS: readonly StoryChapterEntry[] = (
  rawChapters as unknown as { chapters: StoryChapterEntry[] }
).chapters.map(ch => ({
  ...ch,
  // Letters may use a shorter signature than the town directory.
  speaker: displayText('caption/journey/short.'+ch.speakerId,
    displayText('stage/'+ch.stageId+'/speaker',displayText('npc/'+ch.speakerId+'/name',ch.speaker))),
  plainBefore: ch.plainBefore && displayText('stage/'+ch.stageId+
    (ch.plainBefore===ch.before?'/before':'/legacyBefore'),ch.plainBefore),
  before: displayText('stage/'+ch.stageId+'/before',ch.before),
  after: displayText('stage/'+ch.stageId+'/after',ch.after),
}));

const EXPANDED_CHAPTER_BY_ID = new Map<string, StoryChapterEntry>(
  EXPANDED_CHAPTERS.map((c) => [c.stageId, Object.freeze(c)]),
);

export function campaignMaps(world:M1CampaignData) {
  return world.dungeons.filter(d=>!['ancient_arad','true_ancient','otherverse','anton_raid'].includes(d.region));
}

export function nextStage(world:M1CampaignData, p:PlayerCampaignProfile) {
  const remaining = (d:DungeonDefinition) => !p.clearedDungeons.includes(d.id) &&
    (!d.unlockAfter || p.clearedDungeons.includes(d.unlockAfter));
  return campaignMaps(world).find(remaining) ?? world.dungeons.find(remaining);
}

/** Walk the actual prerequisites instead of directing a new character to a locked region. */
export function accessibleStage(world:M1CampaignData,p:PlayerCampaignProfile,id:string) {
  const path=new Set<string>();
  let stage=world.dungeonById[id];
  while (stage?.unlockAfter && !p.clearedDungeons.includes(stage.unlockAfter)) {
    if (path.has(stage.id)) return undefined;
    path.add(stage.id);
    stage=world.dungeonById[stage.unlockAfter];
  }
  return stage;
}

const tips:Record<string,string> = {
  lorien_1:'沿着炭窑的烟找到林道出口。击破图腾，跟着金色路标去精灵之泉。',
  lorien_deep:'第一间房可向北点亮灯棚，补给并让首领第一次预警延长 0.4 秒。直走可更快通关。',
  gf_mirkwood:'林间有岔路。绕道神坛可以带着增益迎战首领。',
  gf_thunderland:'闪电脚下的圆圈停止追踪后再移动，或在锁定前打断施法。',
  gf_shadow_thunderland:'驱散林中的阴影。达到 18 级后，回城向导师选择职业。',
  sky_castellan_chamber:'沿塔顶的折光前进，侧移躲过直线光束。',
  beh_second_spine:'优先斩断四条触手，趁首领低头暴露集中攻击。',
  snow_skasa_lair:'先躲贴地震波。冰风吹倒后按住受身键，等龙息过去。',
  ps_grandine:'过载时让两次出招各命中一次，或离开横线。绕行北侧备用机房可自动切断一次过载。',
};

export function stageTip(d:DungeonDefinition) {
  return tips[d.id] ?? (d.puzzleObjective ? caption(d.puzzleObjective.name) :
    '沿金线抵达关底。菱形标记密库与委托，扫清蓝旗哨站能削弱守军。');
}

// Story beats follow actual clears. No modal or second click on a replay.
// G06: Unified campaign early-chapter voices (芙宁和盲剑师) with distinct post-clear reflections.
const letters:Record<string,[string,string]>={
  lorien_1:['芙宁','“前面就是松灯林外围的哥布林营地。记住顺着脚下影子的直线站位，清完林道就回苔岭防线找我。”'],
  lorien_deep:['芙宁','“松灯林深处第一扇北门通往渡口灯棚。把灯重新点亮，雾林外迷路的旅人就能看见岸边。”'],
  gf_mirkwood:['芙宁','“雾枝密林的异变越来越重了。林间岔路藏着古旧神坛，绕道祈福后再去迎战牛头兵长吧。”'],
  gf_mirkwood_deep:['芙宁','“密林深处的藤蔓与毒雾会拖慢脚步。认准树根下的路标前行，别被林中埋伏逼进死角。”'],
  gf_thunderland:['盲剑师','“惊雷废城的落雷会短暂追踪脚步。等脚下的光圈定住再横移，或趁施法蓄势时抢先打断。”'],
  gf_poison_thunderland:['盲剑师','“毒雾已经渗进废墟北道。备好解毒补给，看准敌人起手红光，用后跳与霸体硬拼出破口。”'],
  gf_frost_mirkwood:['芙宁','“霜枝密林一夜之间结了寒霜。避开地面蔓延的霜线，冻伤前先拉开身位。”'],
  gf_grakqarak:['盲剑师','“角谷营地的牛头巨兽善用重踏震地。地面一颤就起跳躲波，别贪最后两刀。”'],
  gf_blazing_grakqarak:['盲剑师','“赤焰角谷的火炎精灵会张开护盾。等火焰蓄势的缝隙破防，别把技能全交在无敌帧上。”'],
  gf_shadow_thunderland:['盲剑师','“夜幕雷墟深处的怨念正在汇聚。驱散最后一层阴影并达到 18 级，回钟楼城选你自己的流派。”'],
};

const letterReflections: Record<string, string> = {
  lorien_1: '芙宁接过你带回的林道战利品，在旅馆门前点起了迎归油灯。苔岭防线的第一段航道已正式打开。',
  lorien_deep: '松灯林深处的兽群已经溃散。无论是直驱领主还是点亮北侧灯棚，林间的商队重新恢复了通行。',
  gf_mirkwood: '雾枝密林的牛头兵长倒下后，芙宁把你绘制的林间神坛方位记入了冒险者手记。',
  gf_mirkwood_deep: '密林深处的雾气散去，托伦趁机收拢了散落的精铁矿石，防线补给随之宽裕起来。',
  gf_thunderland: '惊雷废城的雷声终于停歇。盲剑师 颔首称赞你的身位判断，让你准备深入更险峻的废墟。',
  gf_poison_thunderland: '毒沼雷墟的腐化源头被彻底清除，钟楼城巡逻队得以重新封锁苍荫林海的裂口。',
  gf_frost_mirkwood: '霜枝密林的寒意逐渐退去，芙宁为你备好热茶，并记录下通往北境雪域的异常气候线索。',
  gf_grakqarak: '角谷营地的震地余波平息。盲剑师 记下你的闪避与破招节奏，确认你已具备高阶实战的雏形。',
  gf_blazing_grakqarak: '赤焰角谷的火势得到遏制，锻造炉旁重新收集起稀有的首领精髓。',
  gf_shadow_thunderland: '夜幕雷墟的怨念尽散，托伦铁匠铺旁挂起森林花环。盲剑师 已在钟楼城备好转职试炼。',
};

function earlyChapter(p:PlayerCampaignProfile,id:string) {
  const [name,line]=letters[id];
  const key='stage/'+id+'/';
  const sealed=id==='gf_mirkwood' && p.journey?.trails.lorien_deep?.sealed;
  return {
    stageId:id,
    speaker:displayText(key+'speaker',name),
    before:sealed ? caption('“认得钟楼城城门上的双环红绳吗？昨晚渡船跟着你点亮的灯平安靠了岸。沿林道继续前进吧。”') : displayText(key+'before',line),
    after:displayText(key+'after',letterReflections[id] ?? '这段主线旅程已完成，战后记录已归档至旅程手记。'),
  };
}

export function chapterLetter(p:PlayerCampaignProfile,id:string,rules:WeaponRules=CURRENT_WEAPON_RULES){
  if(p.clearedDungeons.includes(id))return;
  if (letters[id]) {
    const {speaker,before}=earlyChapter(p,id);
    return {speaker,line:before};
  }
  const extra=EXPANDED_CHAPTER_BY_ID.get(id);
  if(!extra)return;
  const body = rules < 28 && extra.plainBefore ? extra.plainBefore : extra.before;
  return {speaker:extra.speaker, line:`“${body}”`, speakerId:extra.speakerId};
}

/** C4-23/24: Post-clear reflection displayed in Journey Book or district NPCs ONLY after cleared! */
export function chapterReflection(p:PlayerCampaignProfile,id:string): {speaker:string; after:string; stageId:string} | null {
  if(!p.clearedDungeons.includes(id))return null;
  const extra=EXPANDED_CHAPTER_BY_ID.get(id);
  if(extra)return {speaker:extra.speaker, after:extra.after, stageId:id};
  if (letters[id]) {
    const {speaker,after}=earlyChapter(p,id);
    return {speaker,after,stageId:id};
  }
  return null;
}

/** R16: Full post-clear chapter archive returning BOTH original chapter letter (`before`) and reflection (`after`). */
export function chapterArchiveEntry(
  p: PlayerCampaignProfile,
  id: string,
  rules: WeaponRules = CURRENT_WEAPON_RULES,
): { speaker: string; before: string; after: string; stageId: string } | null {
  if (!p.clearedDungeons.includes(id)) return null;
  if (letters[id]) return earlyChapter(p,id);
  const extra = EXPANDED_CHAPTER_BY_ID.get(id);
  if (!extra) return null;
  const body = rules < 28 && extra.plainBefore ? extra.plainBefore : extra.before;
  return {
    speaker: extra.speaker,
    before: `“${body}”`,
    after: extra.after,
    stageId: id,
  };
}

export function allMainChapterIds(): string[] {
  return [...Object.keys(letters), ...EXPANDED_CHAPTERS.map((c) => c.stageId)];
}

export function getExpandedChapters(): readonly StoryChapterEntry[] {
  return EXPANDED_CHAPTERS;
}
