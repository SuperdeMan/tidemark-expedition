import { phrases,phraseBenefits,type CombatPhrase } from '@core/combatPhrases';
import { battleKey,type Controller } from './gamepad';
import { type AccountKeybindings,type BaseClassId,type PlayerCampaignProfile } from '@core/index';
import { TACTICS_V36,chargeLabel,chargeMethod,getVoyageResourceForRules,tactics,isVoyage,voyages,type VoyageCharge } from '@core/voyages';

import type {Discipline} from '@core/discipline';
export function PhraseMeter({job,phrase,charge,tick,keys,discipline,controller,level,rules,available}:{
  level:number; rules:number; available?:readonly {slotKey:string}[];
  controller:Controller;
  discipline:Discipline;
  job:PlayerCampaignProfile['jobId'];phrase:CombatPhrase;charge:VoyageCharge;tick:number;keys:AccountKeybindings;
}){
  if(isVoyage(job)){
    // The V36 class card combines the main meter, resource hint and special counters.
    if(rules>=36)return null;
    const {capacity}=voyages[job],full=charge.value===capacity;
    const res = getVoyageResourceForRules(job, rules) ?? voyages[job].resource;
    const tactic = rules >= 36 ? TACTICS_V36[res] : tactics[voyages[job].resource];
    const key=(slot:string)=>battleKey(slot,keys,controller);
    const note=charge.feedback(tick);
    const choices=level<15?'Lv.15 解锁蓄能招式':rules>=16 ? key('D')+' '+tactic.label+
      (level>=45?'　'+key('E')+' 放大伤害':'') : '终结技就绪';
    return <div className={'voyage-charge voyage-'+res+(full?' ready':'')}>
      <b>{chargeLabel(job, rules)} {charge.value}/{capacity}</b>
      <div className="charge-cells" aria-hidden="true">
        {Array.from({length:capacity},(_,i)=><i key={i} className={charge.value>i?'lit':''}/>)}
      </div>
      <small>{full ? choices : note ? note+' · 已触发' : chargeMethod(job,key,rules)}</small>
    </div>;
  }
  const entry=phrases[job as BaseClassId];
  if(!entry || rules<(entry.since??11) || (available && entry.keys.some(key=>!available.some(s=>s.slotKey===key))))return null;
  const count=phrase.count(tick);
  return <div className="voyage-charge" title={phraseBenefits[entry.reward]}>
    {job==='asura'?'刻印 '+discipline.seals+'/5 · ':job==='striker'?'柔化 '+discipline.links+'/5 · ':''}
    {entry.name}　
    {entry.keys.map((slot,i)=>{
      return <span key={i} className={i===count?'next':i<count?'complete':''}>{battleKey(slot,keys,controller)}</span>;
    })}
  </div>;
}
