import { JOB_LABELS_CN } from './jobNames';
import { skillName, caption } from '@core/displayNames';
import {useTownField} from './TownTrail';
import {useState} from 'react';
import {profession,canBeginLesson,hasCertificate,knownJob,statusOf,actionFocus,focusNames,chooseFocus} from '@core/professions';
import {enterProfession,actionHint,positionMentor} from '@core/mentor';
import {isVoyage,voyages,tactics,chargeLabel,chargeMethod} from '@core/voyages';
import {weaponTypeName} from '@core/relics';
import {type AccountKeybindings,type ClassId,type CombatSimulation,type M1CampaignData,
  type PlayerCampaignProfile,type SimulationConfigData,type SkillDefinition} from '@core/index';
import {portraitURL} from '@render/worldLooks';
import {battleKey,type Controller} from './gamepad';
import {PLAYABLE_CLASSES} from './CharacterChoice';
import {SkillIcon} from './WorldArtUI';
import {drillMoves} from '@core/curriculum71';
import {classifyJobGroup,JOB_DISPLAY_GROUP_LABELS,mentorDisplayNameForJob} from './surfaceNames';
import './training.css';

export type SchoolProps={profile:PlayerCampaignProfile;core:SimulationConfigData;keys:AccountKeybindings;pad:Controller;
  changed:(message:string)=>void};
export function FocusOptions({profile:p,changed,skills}:{profile:PlayerCampaignProfile;changed:SchoolProps['changed'];skills:SkillDefinition[]}){
  const job=p.jobId;
  if(job==='slayer_novice'||!hasCertificate(p,job))return null;
  const s=skills.find(g=>g.slotKey===profession(job).focus)!;
  return <div className="focus-options">
    <span>{skillName(s)} · 二选一</span>
    {(['force','flow'] as const).map(choice=><button key={choice} className="tide-btn" aria-pressed={actionFocus(p,job)===choice}
      onClick={()=>{if(chooseFocus(p,choice))changed('已选 '+focusNames[choice]+' · 下次出征生效');}}>
      {choice==='force'?'强攻 · 伤害 +10%':'回转 · 冷却 −15%'}</button>)}
  </div>;
}

function Route({job,skills,keys,pad,progress,sub}:{job:ClassId;skills:SkillDefinition[];keys:AccountKeybindings;pad:Controller;
  progress?:number;sub:import('@core/types').WeaponSubType}){
  const plan=profession(job);
  return <ol className="mentor-route">
    {[...plan.route].map((slot,index)=>{
      const s=skills.find(v=>v.slotKey===slot)!;
      return <li key={slot} data-state={progress===undefined?'preview':progress>index?'done':progress===index?'now':'later'}>
        <b>{progress!==undefined && progress>index?'✓':index+1}</b>
        <SkillIcon id={s.id}/>
        <div><kbd>{battleKey(slot,keys,pad)}</kbd> {skillName(s)}<small>{actionHint(job,s,sub)}</small></div>
      </li>;
    })}
  </ol>;
}

export function ProfessionTraining({profile:p,core,world,keys,pad,changed,launch,locate,blocked}:SchoolProps&{
  world:M1CampaignData;launch:(job:ClassId)=>void;locate:()=>void;blocked:boolean;
}){
  const [selected,setSelected]=useTownField<ClassId>('mentor',p.mentorTarget??(p.jobId==='slayer_novice'?'weapon_master':p.jobId));
  const [filter,setFilter]=useTownField<string>('group','all');
  const [query,setQuery]=useTownField<string>('query','');
  const [confirm,setConfirm]=useState(false);
  const shown=PLAYABLE_CLASSES.filter(id=>{
    const m=JOB_LABELS_CN[id];
    const group=filter==='all'
      ||(filter==='known'?knownJob(p,id)
        :filter==='classic_t0'?classifyJobGroup(id)==='classic_t0'
        :filter==='other_base'?classifyJobGroup(id)==='other_base'
        :filter==='base'?!isVoyage(id)
        :filter==='voyage'||filter==='extended'?isVoyage(id)
        :!hasCertificate(p,id));
    return group && [m.base,m.lineageCn,m.firstAwakening,m.secondAwakening,profession(id).title,
      ...m.allowedWeapons.map(weaponTypeName),...core.classPacks[id].skills.map(s=>skillName(s))].join(' ').includes(query.trim());
  });
  const job=shown.includes(selected)?selected:shown[0]??selected;
  const meta=JOB_LABELS_CN[job],plan=profession(job);
  const sub=meta.allowedWeapons[0],pack=core.classPacks[job];
  const known=knownJob(p,job),cert=hasCertificate(p,job),passed=p.worldMilestones.includes('trial_'+job);
  const status=statusOf(p,job);
  const unmet=p.level<18 || !p.clearedDungeons.includes('gf_shadow_thunderland');
  const choose=(id:ClassId)=>{
    setSelected(id);setConfirm(false);
    if(!shown.includes(id)){setFilter('all');setQuery('');}
  };
  const switchJob=(graduate:boolean)=>{
    const out=enterProfession(p,job,world.gearPool,graduate);
    changed(out.message);setConfirm(false);
  };
  return <section className="mentor-book" aria-label="转职任务">
    <div className="mentor-preview">
    <div className="training-head"><b>{mentorDisplayNameForJob(job)} · 职业试炼</b>
      <span>已结业 {PLAYABLE_CLASSES.filter(id=>hasCertificate(p,id)).length} / 71</span></div>
    <div className="mentor-identity">
      <img src={portraitURL(job)} alt=""/>
      <div><small>{meta.lineageCn}　·　{status}</small><strong>{meta.base}　{plan.title}</strong>
        <span>借用{weaponTypeName(sub)} · 原始技能 · 不消耗战役补给</span></div>
    </div>
    <div className="mentor-checks">
      <span data-done={p.level>=18}>{p.level>=18?'✓':'○'} 达到 18 级</span>
      <span data-done={p.clearedDungeons.includes('gf_shadow_thunderland')}>{p.clearedDungeons.includes('gf_shadow_thunderland')?'✓':'○'} {caption("夜幕雷墟")}</span>
      <span data-done={passed||cert}>{passed||cert?'✓':'○'} 三步实操</span>
    </div>
    <Route job={job} skills={pack.skills} keys={keys} pad={pad} sub={sub}/>
    <p>{plan.advice}</p>
    {isVoyage(job) && <p>{chargeLabel(job)} · {chargeMethod(job,s=>battleKey(s,keys,pad))}。{tactics[voyages[job].resource].benefit}。</p>}
    {!cert && <p>结业后可为「{pack.skills.find(s=>s.slotKey===plan.focus)?.name}」选择强攻或回转。{!known && '交付后才会切换职业。'}</p>}
    {cert && job===p.jobId && <FocusOptions profile={p} changed={changed} skills={pack.skills}/>}
    {confirm && <p className="task-gain">{p.jobId===job?'确认后解锁当前职业专精。':'结业后将切换到'+meta.base+'。原职业的技能预设会保留，无法使用的装备将卸下。'}</p>}
    {!!shown.length && <div className="mentor-actions">
      {cert && <button type="button" disabled={blocked} className="tide-btn" onClick={()=>launch(job)}>复练当前课程</button>}
      {known && p.jobId!==job && <button className="tide-btn active" disabled={blocked} onClick={()=>switchJob(false)}>切换至{meta.base}</button>}
      {!cert && (unmet?<button className="tide-btn" onClick={locate}>查看前置路线</button>:
        passed?<button className="tide-btn primary" disabled={blocked||!canBeginLesson(p,job)} onClick={()=>{
          if(!confirm){setConfirm(true);return;}switchJob(true);
        }}>{confirm?'确认结业 · '+meta.base:known&&p.jobId===job?'领取职业专精':'交付试炼并转职'}</button>:
        <button className="tide-btn primary" disabled={blocked||!canBeginLesson(p,job)} onClick={()=>launch(job)}>
          {p.mentorTarget===job?'继续试炼':'接受并进入试炼'}</button>)}
      {confirm && <button className="tide-btn" onClick={()=>setConfirm(false)}>取消</button>}
      {p.mentorTarget && p.mentorTarget!==job && <button className="tide-btn" onClick={()=>choose(p.mentorTarget!)}>追踪中 · {JOB_LABELS_CN[p.mentorTarget].base}</button>}
    </div>}
    {blocked && <p>有未完成的出征或待领奖励。处理后即可切换职业或开始试炼。</p>}
    </div>
    <div className="mentor-browse">
    <div className="mentor-filter">
      <select className="tide-select" value={filter} aria-label="职业范围" onChange={e=>{setFilter(e.target.value);setConfirm(false);}}>
        <option value="all">全部职业 (71)</option>
        <option value="classic_t0">{JOB_DISPLAY_GROUP_LABELS.classic_t0}</option>
        <option value="other_base">{JOB_DISPLAY_GROUP_LABELS.other_base}</option>
        <option value="extended">{JOB_DISPLAY_GROUP_LABELS.extended}</option>
        <option value="known">已解锁</option>
        <option value="unfinished">未结业</option>
      </select>
      <input className="tide-select" type="search" placeholder="查职业、招式、觉醒名或武器" aria-label="查找职业"
        value={query} onChange={e=>{setQuery(e.target.value);setConfirm(false);}}/>
    </div>
    <div className="mentor-choices" key={filter+query}>
      {shown.map(id=><button type="button" key={id} className="tide-btn" aria-pressed={id===job} onClick={()=>choose(id)}>
        {JOB_LABELS_CN[id].base}<small>{id===p.jobId?'当前 · ':''}{statusOf(p,id)}</small>
      </button>)}
      {!shown.length && <div className="empty-path"><p>没有匹配的职业，试试招式名或常用武器。</p>
        <button className="tide-btn" onClick={()=>{setQuery('');setFilter('all');}}>显示全部职业</button></div>}
    </div>
    </div>
  </section>;
}

export function LessonPanel({sim,keys,pad,refresh,leave}:{sim:CombatSimulation;keys:AccountKeybindings;pad:Controller;refresh:()=>void;leave:()=>void}){
  const lesson=sim.mentor!;
  const job=lesson.job,plan=profession(job);
  const next=sim.classPack.skills.find(s=>s.slotKey===lesson.route[lesson.step]);
  const remaining=next?sim.player.cooldowns[next.id]??0:0;
  return <aside className="dojo-sidebar lesson-sidebar" aria-label="导师实操">
    <div className="training-head"><b>{lesson.review?'结业复练':'导师实操'}</b><span>{lesson.step} / 3</span></div>
    <div className="mentor-identity"><img src={portraitURL(job)} alt=""/><div>
      <small>{JOB_LABELS_CN[job].base}</small><strong>{plan.title}</strong></div></div>
    <p>借用{weaponTypeName(sim.weapon.weaponSubType)} · 固定靶。按顺序完成三步，站位不合适时可重新对齐。</p>
    <Route job={job} skills={sim.classPack.skills} keys={keys} pad={pad} progress={lesson.step} sub={sim.weapon.weaponSubType}/>
    <p>{plan.advice}</p>
    {isVoyage(job) && <p>{chargeLabel(job)} {sim.voyageCharge.value}/{voyages[job].capacity} · {chargeMethod(job,s=>battleKey(s,keys,pad))}</p>}
    {job==='asura' && <p>当前刻印 {sim.discipline.seals}/5</p>}
    <div className="lesson-feedback" role="status">{lesson.complete?lesson.review?'复练完成':'已通过 · 返回导师交付':
      sim.player.activeSkill?skillName(sim.player.activeSkill)+' · '+(sim.control.text||'出招中'):
      <>{lesson.feedback && <strong>{lesson.feedback}<br/></strong>}
      {remaining>0?'等待 '+skillName(next!)+' 冷却 · '+(remaining/60).toFixed(1)+' 秒':
      battleKey(next!.slotKey,keys,pad)+' '+skillName(next!)+' · '+actionHint(job,next!,sim.weapon.weaponSubType)}</>}</div>
    {!lesson.complete && <div className="mentor-actions">
      <button className="tide-btn" onClick={()=>{positionMentor(sim);refresh();}}>重新对齐</button>
      <button className="tide-btn" onClick={()=>{sim.resetDojo();positionMentor(sim);refresh();}}>重练本题</button>
    </div>}
    <button className="tide-btn primary" onClick={leave}>{lesson.review?'结束复练':lesson.complete?'返回导师交付':'退出试炼'}</button>
    <p>{lesson.review?'保留原专精和职业，不重复发放奖励。':lesson.complete?'本次结果已达标，回城后可确认结业。':'退出时保留接取记录。中途退出后，下次从第一步重练。'}</p>
  </aside>;
}

export function DrillMoves({skills,category,keys,pad}:{skills:SkillDefinition[];category:string;keys:AccountKeybindings;pad:Controller}){
  const moves=drillMoves(skills,category);
  return <div className="drill-moves" aria-label="本职业实练招式">
    {moves.map((s,i)=><span key={i}><kbd>{battleKey(s.slotKey,keys,pad)}</kbd> {skillName(s)}</span>)}
  </div>;
}
