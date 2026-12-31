import type { ChronicleSetDef,CpTalismanDef } from './progression';
import { JOB_LABELS_CN } from './progression';
import type { ClassSkillPack } from './types';
import { loadValidatedGameData } from './gameData';

const builds=[
  {name:'逐波',slot:'A',power:24,cooldown:18,range:1.08,echo:.14},
  {name:'阔海',slot:'W',power:29,cooldown:7,range:1.31,echo:.21},
  {name:'归港',slot:'E',power:41,cooldown:4,range:1.15,echo:.28},
] as const;

export function classBuilds(packs:ClassSkillPack[]=Object.values(loadValidatedGameData().classPacks)) {
  const sets:ChronicleSetDef[]=[],talismans:CpTalismanDef[]=[];
  for(const pack of packs){
    const job=pack.classId,meta=JOB_LABELS_CN[job],used=new Set<string>();
    for(const spec of builds) {
      const candidates=pack.skills.filter(s=>!used.has(s.id) && s.timeline.hits.length && !['X','Z','R','T','Y'].includes(s.slotKey));
      const skill=candidates.find(s=>s.slotKey===spec.slot)??candidates[0];
      if(!skill)throw Error('Missing slottable attack for '+job);
      used.add(skill.id);
      const name=meta.base+' · '+spec.name;
      const id=job+'_'+spec.slot;
      const identity = spec.slot==='A' ? ' · 缩短本招收势，最多 8 帧' :
        spec.slot==='E' && skill.cubeCost>0 ? ' · 战役施放本招时少消耗 1 枚无色晶屑' : '';
      sets.push({id:'voyset_'+id,name:name+'九件套',classId:job,lineage:meta.lineage,fragmentCost:90,goldCost:60000,
        signatureSkillId:skill.id,signatureSkillAtkBonusPct:spec.power+15,skillAtkBonusPct:spec.power,
        cooldownReductionPct:spec.cooldown,rangeMult:spec.range,
        summary:`${skill.name}技攻 +${spec.power+15}%，其他技能 +${spec.power}%，冷却 -${spec.cooldown}%，范围 +${Math.round(100*spec.range)-100}%${identity}`});
      talismans.push({id:'voycp_'+id,name:name+'追击石',classId:job,targetSlotKey:skill.slotKey,targetSkillId:skill.id,
        skillAtkBonusPct:8,cooldownReductionPct:Math.floor(spec.cooldown*.65),rangeMult:spec.range,
        extraHitRatio:spec.echo,extraHitLabel:spec.name+'追击',
        summary:`${skill.name}命中追加 ${Math.round(spec.echo*100)}%，技攻 +8%，范围 +${Math.round(100*spec.range)-100}%，冷却 -${Math.floor(spec.cooldown*.65)}%`});
    }
  }
  return {sets,talismans};
}
