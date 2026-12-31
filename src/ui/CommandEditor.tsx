import { skillName } from "@core/displayNames";
import { useState } from 'react';
import { DecisionDialog,type Decision } from './DecisionDialog';
import {
  commandBindingKeyV36,
  commandIssueBySkillId,
  describeCommand,
  legacyCommandBindingKey,
  type AccountKeybindings,
  type CommandButton,
  type CommandToken,
  type PlayerCampaignProfile,
  type RelativeDirection,
  type SkillDefinition,
} from '@core/index';

interface Props {
  profile: PlayerCampaignProfile;
  skills: SkillDefinition[];
  base: SkillDefinition[];
  keys: AccountKeybindings;
  onSave: (message:string)=>void;
}

export function CommandEditor({profile,skills,base,keys,onSave}:Props) {
  const editableSkills = skills.filter((s) => s.slotKey !== 'X' && s.slotKey !== 'Z');
  const [decision,ask]=useState<Decision>();
  const [selectedId,setSelectedId] = useState(() => editableSkills[0]?.id ?? '');
  const [directions,setDirections] = useState<RelativeDirection[]>([]);
  const [trigger,setTrigger] = useState<CommandButton>('Z');
  const skill = editableSkills.find((s) => s.id === selectedId) ?? editableSkills[0];
  if (!skill) return <p className="task-note">暂无可编辑的方向指令。升级或学习职业技能后再来。</p>;
  const command:CommandToken[]=[...directions,trigger];
  const v36Key = commandBindingKeyV36(profile.jobId, skill.id);
  const legacyKey = legacyCommandBindingKey(profile.jobId, skill.slotKey);
  const issue = commandIssueBySkillId(skills, skill.id, command);
  const original = (base.find((s) => s.id === skill.id) ?? base.find((s) => s.slotKey === skill.slotKey))?.command ?? [];
  const resetIssue = commandIssueBySkillId(skills, skill.id, original);
  const legacy = (skill.skillOrigin??'core14')==='core14' && profile.commandBindings?.[legacyKey];
  const hasCustom = Boolean(profile.commandBindings?.[v36Key]??legacy) && skill.command.join('/')!==original.join('/');
  const apply=(clear:boolean)=>{
    const bindings={...profile.commandBindings};
    if (clear) {
      // Mask an earlier slot binding on this ruleset without changing older room gates.
      if (legacy) bindings[v36Key]=[...original];
      else delete bindings[v36Key];
    } else {
      // P1-1: Write primary job#skillId key while preserving existing legacy job:slotKey keys untouched!
      bindings[v36Key] = command;
    }
    profile.commandBindings=bindings;
    setDirections([]);
    onSave(skillName(skill)+' · '+describeCommand(clear?original:command,keys));
  };
  const custom=editableSkills.filter(s=>{
    const original=base.find(x=>x.id===s.id);
    return original && original.command.join('/')!==s.command.join('/');
  });
  return <div className="command-editor">
    {decision && <DecisionDialog decision={decision} close={()=>ask(undefined)}/>}
    <div className="command-current"><strong>{skillName(skill)}</strong>　当前指令 <kbd>{describeCommand(skill.command,keys)}</kbd>
      {hasCustom && <span>　默认 {describeCommand(original,keys)}</span>}</div>
    <select aria-label="编辑技能指令" className="tide-select" value={skill.id}
      onChange={event=>{setSelectedId(event.target.value);setDirections([]);setTrigger('Z');}}>
      {editableSkills.map(s=>
        <option key={s.id} value={s.id}>{skillName(s)}　{describeCommand(s.command,keys)}</option>)}
    </select>
    <p>选择 1–4 个方向，再选择触发键。箭头按面向右侧显示，向左时前后相反。</p>
    <div className="btn-row">
      {(['Back','Up','Down','Forward'] as const).map(dir=>
        <button className="tide-btn" key={dir} disabled={directions.length===4}
          onClick={()=>setDirections([...directions,dir])}>{describeCommand([dir])}</button>)}
      <select className="tide-select" aria-label="触发键" value={trigger} onChange={e=>setTrigger(e.target.value as CommandButton)}>
        {(['Z','Space','X','C'] as const).map(t=><option value={t} key={t}>{describeCommand([t],keys)}</option>)}
      </select>
      <button className="tide-btn" disabled={!directions.length} onClick={()=>setDirections(directions.slice(0,-1))}>退一步</button>
    </div>
    <div className="command-preview" aria-live="polite">
      <strong>新指令　{directions.length?describeCommand(command,keys):'等待输入方向'}</strong>
      <span>{directions.length?issue || '可以使用，点击应用后生效。':'先点方向按钮，可重复输入同一方向。'}</span>
    </div>
    <div className="btn-row">
      <button className="tide-btn primary" disabled={!directions.length || !!issue || command.join('/')===skill.command.join('/')} onClick={()=>apply(false)}>应用指令</button>
      <button className="tide-btn" disabled={!!resetIssue || !hasCustom} title={resetIssue}
        onClick={()=>apply(true)}>恢复本招</button>
      <button className="tide-btn" disabled={!custom.length} onClick={()=>ask({title:'恢复本职业的默认指令？',
        message:'将重置 '+custom.length+' 招的手搓指令。其他职业和键盘设置不变。',confirm:'确认恢复指令',danger:true,apply:()=>{
        const legacyPrefix = profile.jobId+':';
        const v36Prefix = profile.jobId+'#';
        const kept=Object.fromEntries(Object.entries(profile.commandBindings??{}).filter(([k])=>!k.startsWith(v36Prefix)));
        for(const s of base)if((s.skillOrigin??'core14')==='core14' && kept[legacyPrefix+s.slotKey]){
          kept[commandBindingKeyV36(profile.jobId,s.id)]=[...s.command];
        }
        profile.commandBindings=kept;
        setDirections([]);setTrigger('Z');
        onSave('已恢复本职业的默认指令');
      }})}>恢复本职业</button>
    </div>
    {resetIssue && hasCustom && <p>暂时无法恢复本招，{resetIssue}</p>}
    <div className="command-index" role="group" aria-label="本职业指令表">
      {editableSkills.map(s=><button key={s.id} className="tide-btn" aria-pressed={skill.id===s.id}
        onClick={()=>{setSelectedId(s.id);setDirections([]);setTrigger('Z');}}>
        <span>{skillName(s)}{custom.includes(s)?' *':''}</span>
        <kbd>{describeCommand(s.command,keys)}</kbd>
      </button>)}
    </div>
  </div>;
}
