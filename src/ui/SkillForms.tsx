import { skillName } from '@core/displayNames';
import {formChoices} from '@core/skillForms';
import type {ClassSkillPack} from '@core/types';
import './skill-forms.css';

export function SkillForms({pack,selected=[],level,disabled,choose,keyLabel}:{
  keyLabel?:(id:string,slot:string)=>string;
  pack:ClassSkillPack; selected?:string[]; level:number; disabled?:boolean; choose:(id:string)=>void
}){
  const group=formChoices[pack.classId];
  const base=pack.skills.find(s=>s.id===group?.skill);
  if(!base||!group)return null;
  const active=group.options.find(f=>selected.includes(f.id));
  return <section className="section-card skill-forms" aria-label="技能形态">
    <div className="section-label"><span>{keyLabel?keyLabel(base.id,base.slotKey):base.slotKey}　{skillName(base)}</span>
      <button type="button" disabled={disabled||!active} onClick={()=>active&&choose(active.id)}
        className="tide-btn">{active?'恢复原技':'原技生效'}</button></div>
    {level<base.unlockLevel && <small>达到 Lv.{base.unlockLevel} 可以选择形态</small>}
    <div className="form-choices">{group.options.map(f=>
      <button type="button" key={f.id} aria-pressed={f===active} disabled={disabled||level<base.unlockLevel}
        onClick={()=>choose(f.id)}>
        <strong>{f.title}<b>{f===active?'取消选用':level<base.unlockLevel?'待解锁':'选用'}</b></strong>
        <span>{f.description}</span>
        <small>{f.starts.length} 段 · MP {f.mp} · 冷却 {f.cooldown} 秒</small>
      </button>)}</div>
    <small>两种形态互斥，沿用原指令与装备加成。魔力与冷却为基础值。</small>
  </section>;
}
