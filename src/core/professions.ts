import { labels, caption } from './displayNames';
import {isVoyage,voyages,chargeLabel,tactics} from './voyages';
import type {BaseClassId,ClassId} from './types';
import type {PlayerCampaignProfile as Profile} from './progression';

export type Handling='charge'|'repeat'|'aim'|'gather'|'detonate';
type Lesson=readonly [string,string,string,Handling,string];
const lessons:Record<BaseClassId,Lesson>={
  weapon_master:['剑路 · 破阵','ADG','G','repeat',caption("三步斩穿行后调整朝向。光剑和太刀可再按拔刀式追加回斩，巨剑可蓄力。")],
  berserker:['血气 · 压阵','QFH','H','aim',caption("先开狂热，赤怒爆发命中后用赤潮血剑调整攻击线。实战中留意血刃标记的引爆窗口。")],
  asura:['波动 · 聚印','AHW','W','charge',caption("地裂与暮光斩命中各积一印。蓄力释放悬印珠，用刻印追加攻击。实战中按住下方向施放悬印珠可留印。")],
  soul_bender:['鬼阵 · 引魂','DAW','W','gather',caption("冰阵限制位置，幽火斩后用冥炎聚拢可移动的敌人。")],
  striker:['柔化 · 追拳','GAH','H','charge',caption('强拳补充柔化次数。直冲拳命中后可接贴身寸劲取消收势，也可以蓄力。')],
  nen_master:[caption("灵息 · 破围"),'ADF','F','repeat',caption("按住灵息波蓄力。分身后连按分影爆裂缩短收势，护身气罩可挡伤害。")],
  brawler:['毒雾 · 伏击','ASH','H','charge',caption("抛沙和飞砖限制目标，再用猛虎伏击拳蓄力追击。")],
  grappler:['背摔 · 接力','ZAS','S','aim','先挑空，再背摔接抛投。固定目标会触发抓轰炮，可用上下调整。'],
  ranger:['左轮 · 追猎','ZAW','W','aim',caption("击空弹起手，接定点重射，再调整连环点射的纵向攻击线。实战中可交替使用体术和射术。")],
  launcher:['重火 · 压制','AFD','D','charge',caption("旋管机枪可连按，")+labels['skill/launcher_f/name']+caption("可调方向。蓄住光束炮等待目标对齐。")],
  mechanic:['机械 · 诱爆','ASD','D','detonate',caption("依次放追击者、爆破者，在爆破者自动引爆前用引爆指令。目标必须处在爆炸范围内。")],
  spitfire:['弹药 · 装填','GSQ','Q','aim',caption("先四系装填，再投感电雷，调整集束弹的攻击线。未装填不能发射集束弹。")],
  elementalist:['元素 · 点灯','GAD','D','gather','先点燃，再依次命中火、冰招式。冰墙可收拢普通目标，换属性可点亮元素。'],
  summoner:['契约 · 集结','SFG','F','aim',caption("召出铜盔和戍卫，再施放召唤兽狂化，已在场的伙伴会加快攻击。")],
  battle_mage:[caption("星纹 · 拍击"),'GAE','E','repeat',caption("用增益生成星纹，星牙近身。星纹重压时连按可加速。")],
  witch:['魔道 · 旋流','SHQ','Q','charge',caption("虚靶人偶起手，熔炉驾乘后按住寒钻驾乘蓄力。")],
  crusader:['圣光 · 裁断','GSW','W','aim',caption("先开荣誉祝福，再用晨光十字命中。圣堂审判出招时调整纵向落点。")],
  monk:['拳风 · 连打','ADH','H','repeat',caption("俯冲接烈拳三连，再连按速刺连拳加速。")],
  exorcist:['式神 · 围攻','DFE','E','gather',caption("热炎起手，放出白虎，再用乱锤聚拢敌人。")],
  avenger:['恶魔 · 逆袭','ADW','W','charge',caption("先用渊爪控制目标，飞镰接熔门。觉醒变身会改变基础技。")],
  sword_master:['驭剑 · 疾影','SDH','H','repeat',caption("疾风斩接幻刃术，连按瞬身三切打出快速追击。")],
  vagabond:['双刃 · 流转','ADS','S','aim',caption("回环斩起手，一苇渡水换位，樱落切可上下调整。")],
  demon_slayer:['蛇腹 · 绞杀','DSF','F','gather','缠住敌人后用舞接灭，收拢可移动的目标。'],
  rogue:['双剑 · 追影','ZSD','D','repeat',caption("翔击挑空，绝脉击接双刺，连按加速追击。")],
  kunoichi:[caption("影术 · 留焰"),'ASF','F','charge','火球可在跳跃中施放。飓风后蓄住炎天道，等待目标进入攻击线。'],
  dark_knight:['时空 · 连锁','SDH','H','repeat',caption("潮刃接升龙击后连按冥焰破隙。")],
  vanguard:['战戟 · 扫阵','ASF','F','aim',caption("扫膛戟后接震山戟，上下调整斜月斩的打击线。")],
  elven_knight:['剑盾 · 进击','ZAF','F','repeat',caption("盾挑起手，破兵轮命中后连按盾剑追击加速。")],
};
const voyageControls={rush:'aim',wave:'charge',snare:'gather',arc:'charge',pounce:'aim',salvo:'repeat',
  ward:'gather',blink:'aim',storm:'repeat',break:'charge',beam:'aim',fall:'gather'} as const;
export function profession(job:ClassId){
  if(isVoyage(job)){
    const school=voyages[job];
    const route={tempo:'ASD',prism:'SAD',guard:'ZAD',spark:'XSD'}[school.resource];
    const condition={tempo:'前两招仍在冷却',guard:'护盾尚未生效',prism:'魔力未满',spark:'生命未满'}[school.resource];
    return {title:school.name+' · '+school.power,route,focus:'D',handling:voyageControls[school.finish],
      advice:chargeLabel(job)+'上限 '+school.capacity+' 格。满格且'+condition+'时，第三招可触发「'+tactics[school.resource].label+'」。试炼只要求完成下列操作。'};
  }
  const [title,route,focus,handling,advice]=lessons[job];
  return {title,route,focus,handling,advice};
}
export type FocusChoice='force'|'flow';
export const focusNames={force:'强攻',flow:'回转'};
export function hasCertificate(p:Profile,id:ClassId){
  return p.worldMilestones.includes('license_'+id);
}
export function promotionReady(p:Profile){
  return p.level>=18 && p.clearedDungeons.includes('gf_shadow_thunderland');
}
export function knownJob(p:Profile,job:ClassId){
  return p.jobId===job || !!p.unlockedClasses?.includes(job) || p.worldMilestones.includes('job_'+job);
}
export function statusOf(p:Profile,job:ClassId){
  return hasCertificate(p,job)?'已结业':p.worldMilestones.includes('trial_'+job)?'待交付':
    p.mentorTarget===job?'进行中':knownJob(p,job)?'可进修':'待转职';
}
export function chooseFocus(p:Profile,choice:FocusChoice){
  if(p.jobId==='slayer_novice'||!hasCertificate(p,p.jobId))return false;
  (p.jobFocus??={})[p.jobId]=choice;
  return true;
}

export function canBeginLesson(p:Profile,job:ClassId){
  return promotionReady(p) && !hasCertificate(p,job) && !p.activeRun && !p.pendingSettlement && !p.activeAntonRaid?.activeZoneId;
}
export function beginLesson(p:Profile,job:ClassId){
  if(!canBeginLesson(p,job)||p.worldMilestones.includes('trial_'+job))return false;
  p.mentorTarget=job;
  return true;
}
export function actionFocus(p:Profile,job:ClassId){
  return hasCertificate(p,job)?p.jobFocus?.[job]??'force':undefined;
}
