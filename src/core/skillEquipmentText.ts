import { skillName, caption } from './displayNames';
// Text for the town build panel. A stone's native slot is not a remapped
// shortcut. Select its targets and resolve conflicts with the combat helpers.
import {BUILD_TRANSFORMS,getV27PresetChoice} from './buildTransforms';
import {matchingTalisman} from './skillEquipment';
import {collectPipelineCastModifierHooksV36} from './skillModifierPipeline';
import {compileEffectiveCastSkill} from './skillPrimitives';
import {JOB_LABELS_CN,type ChronicleSetDef,type CpTalismanDef,type PlayerCampaignProfile} from './progression';
import type {SkillDefinition} from './types';
import type {M1CampaignData} from './m1Data';

const pct=(factor:number)=>Math.round((factor-1)*100);
const nameList=(skills:readonly SkillDefinition[])=>skills.map(s=>skillName(s)).join('、');
const traits=(t:CpTalismanDef|ChronicleSetDef)=>
  '技攻 +'+t.skillAtkBonusPct+'% · 范围 +'+pct(t.rangeMult)+'% · 冷却 -'+t.cooldownReductionPct+'%';

function preview(p:PlayerCampaignProfile,skillId:string,activeChronicleId:string|null,equippedTalismanIds:readonly string[]){
  const choice=getV27PresetChoice(p);
  return collectPipelineCastModifierHooksV36({
    jobId:p.jobId,skillId,weaponRules:36,mode:'campaign',tpLevel:0,
    activeChronicleId,equippedTalismanIds,disabledTransformIds:choice.disabledTransforms,
    bloodInstantMode:choice.bloodInstantMode,
  });
}

export function talismanHint(p:PlayerCampaignProfile,tal:CpTalismanDef,
  available:readonly SkillDefinition[],world:Pick<M1CampaignData,'talismanById'>){
  const choice=p.jobId==='berserker'?getV27PresetChoice(p):undefined;
  const ids=p.equippedTalismans??[];
  const previewIds=ids.includes(tal.id)?ids:[...ids,tal.id];
  const stones=previewIds.map(k=>world.talismanById[k]).filter(t=>t&&(!t.classId||t.classId===p.jobId));
  const eligible=tal.classId&&tal.classId!==p.jobId?[]:
    available.filter(s=>matchingTalisman([tal],s,choice));
  const targets=eligible.filter(s=>matchingTalisman(stones,s,choice)?.id===tal.id);
  const shadowed=eligible.filter(s=>!targets.includes(s));
  const details:string[]=[];
  const spec=BUILD_TRANSFORMS.find(t=>t.itemId===tal.id&&t.jobId===p.jobId);
  const main=targets[0];
  const hooks=main?preview(p,main.id,p.activeChronicleSetId??null,previewIds):[];
  const patch=hooks.find(m=>m.id===tal.id||m.id===tal.id+':merged_ov02');
  const replaces=hooks.some(m=>m.absorbsLegacyExtraHit);
  const title=tal.targetSkillId?'技能专属':spec?.id==='CP02'&&patch?caption("赤潮血剑专属"):'原生 '+tal.targetSlotKey+' 位';
  if(eligible.length)details.push('适用招式　'+nameList(eligible));
  if(shadowed.length)details.push(nameList(shadowed)+'的数值词条由另一枚优先护石提供。');
  if(!main){
    if(!eligible.length)details.push('当前没有可用的目标招式，请检查职业、解锁等级和已选形态。');
    details.push('基础词条　'+traits(tal));
    return {title,eligible,targets,details};
  }
  if(spec?.id==='CP02'&&!patch){
    details.push(traits(tal));
    details.push(caption("当前为狂热冷却模式。切换瞬爆后仅强化赤潮血剑。"));
  }else{
    details.push(traits(tal)+(tal.extraHitRatio&&!replaces?' · 命中追加 '+Math.round(tal.extraHitRatio*100)+'%':''));
    if(spec&&patch)details.push(spec.summary);
    else if(spec&&!patch)details.push('当前已关闭形态改造。');
  }
  if(tal.id==='cp_draw_phantom'){
    if(hooks.some(m=>m.id==='ov9_seven_wounds'))details.push(caption("与七弦剑气共用一次残影，不重复生成。"));
    else if(patch)details.push('拔刀时追加一道远端残影。');
  }
  if(patch?.id.endsWith(':merged_ov02'))details.push('与厄运血柱合并，保持五次喷发。');
  const bonus:string[]=[];
  if(patch?.areaScaleMult)bonus.push('范围 ×'+patch.areaScaleMult);
  if(patch?.cooldownMult)bonus.push('冷却 ×'+patch.cooldownMult);
  if(patch?.formPatch?.chargeTicksMult){
    const weaponSubType=p.equipped.weapon?.weaponSubType??JOB_LABELS_CN[p.jobId].allowedWeapons[0]!;
    const plan=compileEffectiveCastSkill({skill:main,jobId:p.jobId,weaponSubType,weaponRules:36,buffs:[],
      updatedSkills:true,revisedCasts:true,detailedCasts:true,revision5Casts:true,revision6Casts:true,modifiers:hooks});
    if(plan.formSpec?.charge)bonus.push('蓄力耗时 ×'+patch.formPatch.chargeTicksMult);
  }
  if(bonus.length)details.push('形态加成　'+bonus.join(' · '));
  return {title,eligible,targets,details};
}

export function chronicleHint(p:PlayerCampaignProfile,set:ChronicleSetDef,skills:readonly SkillDefinition[]){
  const spec=BUILD_TRANSFORMS.find(t=>t.itemId===set.id&&t.jobId===p.jobId);
  const signature=skills.find(s=>s.id===set.signatureSkillId);
  const text=[traits(set)];
  if(signature&&set.signatureSkillAtkBonusPct){
    text.push(skillName(signature)+'的技攻改为 +'+set.signatureSkillAtkBonusPct+'%');
    if(set.id.endsWith('_A'))text.push('收势最多缩短 8 帧');
    if(set.id.endsWith('_E')&&signature.cubeCost>0)text.push(caption("战役施放时少消耗 1 枚无色晶屑"));
  }
  if(spec){
    if(spec.id==='OV02')text.push(caption("狂热的力量加成提高 30%"));
    if(!skills.some(s=>s.id===spec.targetSkillId))text.push('当前未选用对应的改造招式');
    else if(preview(p,spec.targetSkillId,set.id,p.equippedTalismans??[]).some(m=>m.id===set.id))
      text.push(spec.summary);
    else text.push('当前已关闭形态改造');
  }
  return text.join(' · ');
}
