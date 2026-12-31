import { caption } from '@core/displayNames';
import { JOB_LABELS_CN } from './jobNames';
import {epicSets} from '@core/epicSets';
import {SaveState} from './SaveState';
import {useContext,useEffect,useRef,useState} from 'react';
import {applyPlan,currentPlans,forgetPlan,planPreview,savePlan} from '@core/equipmentPlans';
import {measurePlan} from '@core/gearReview';
import {compareProfiles} from '@core/gearInsights';
import {ImpactLines,StatTable} from './GearChanges';
import {sets,specialSets} from '@core/specialSets';
import {type PlayerCampaignProfile,type OwnedGearInstance,type M1CampaignData,type SimulationConfigData} from '@core/index';
import './equipment-plans.css';

interface Props {
  profile:PlayerCampaignProfile;
  world:M1CampaignData;
  core:SimulationConfigData;
  vault:OwnedGearInstance[];
  recentInputs?:import('@core/gearReview').TrialRecording;
  clubFourStatBonus?:number;
  changed:(notice:string)=>void;
  close:()=>void;
}

export function EquipmentPlans({profile:p,world,core,vault,recentInputs,clubFourStatBonus,changed,close}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const saving=useContext(SaveState);
  useEffect(()=>{if(saving==='failed'||saving==='closing')close();},[saving,close]);
  const plans=currentPlans(p);
  const [index,setIndex]=useState(0);
  const [draft,setDraft]=useState(plans[0]?.name??'');
  const [confirm,setConfirm]=useState<'save'|'forget'>();
  const [sample,setSample]=useState<ReturnType<typeof measurePlan>>(null);
  const [recorded,setRecorded]=useState(false);
  const [seconds,setSeconds]=useState<15|30>(15);
  const plan=plans[index],preview=planPreview(p,index,vault);
  const active=specialSets(p),next=specialSets({extendedEquipped:preview.equipped});
  const ready=!!plan&&!preview.errors.length;
  const equipped=ready&&!preview.changes.length;
  const target=preview.equipped;
  const impact=ready&&!equipped?compareProfiles(p,{...p,extendedEquipped:target,
    equipped:{weapon:target.weapon??null,armor:target.top??null,accessory:target.bracelet??null}},world,core):null;
  const fmt=(n:number)=>n.toLocaleString('zh-CN');
  const delta=(n:number,invert:boolean)=><b className={!n?'':(invert?n<0:n>0)?'gear-gain':'gear-loss'}>{n>0?'+':''}{fmt(n)}</b>;
  const select=(i:number)=>{
    setIndex(i);setDraft(plans[i]?.name??'');setSample(null);setConfirm(undefined);
  };
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  function save(){
    if(plan&&confirm!=='save'){setConfirm('save');return;}
    if(!savePlan(p,index,draft))return;
    setConfirm(undefined);setSample(null);setDraft(currentPlans(p)[index]!.name);
    changed('已保存当前 16 个部位');
  }
  function equip(){
    const res=applyPlan(p,index,vault);
    if(res.ok){changed(res.message);close();}
  }
  function clear(){
    if(confirm!=='forget'){setConfirm('forget');return;}
    if(forgetPlan(p,index)){
      setConfirm(undefined);setSample(null);setDraft('');changed('已移除方案，装备保留');
    }
  }
  return <dialog ref={ref} inert={saving!=='ready'} aria-busy={saving==='busy'} className="save-blocker plan-dialog" aria-label="我的配装" onCancel={close}>
    <header><div><small>{JOB_LABELS_CN[p.jobId].base}　/　16 个部位</small><h2>我的配装</h2></div>
      {saving==='busy' && <span role="status">正在保存…</span>}
      <button type="button" className="tide-btn" data-gamepad-back onClick={close}>返回背包</button></header>
    <div className="plan-tabs" role="group" aria-label="配装位置">{[0,1,2].map(i=>
      <button key={i} type="button" aria-pressed={index===i} onClick={()=>select(i)}>
        <span>0{i+1}</span>{plans[i]?.name||'空方案'}
      </button>)}</div>
    <div className="plan-layout">
      <section className="plan-details">
        <div className="plan-toolbar">
          <input className="tide-select" aria-label="配装名称" placeholder={'方案 '+(index+1)} value={draft} maxLength={16}
            onChange={e=>{setDraft(e.target.value);setConfirm(undefined);}}/>
          <button className="tide-btn" onClick={save}>{!plan?'保存当前':confirm==='save'?'确定覆盖':'用当前覆盖'}</button>
          {plan && <button className="tide-btn" onClick={clear}>{confirm==='forget'?'确定移除':'移除方案'}</button>}
        </div>
        {confirm&&<p role="status">{confirm==='save'?'再次点击会用身上装备覆盖此方案。':'只移除方案记录，穿戴和背包保持原样。'}</p>}
        <h3>更换部位　{plan&&preview.changes.length+' / 16'}</h3>
        {!plan?<p>先穿好装备，点击「保存当前」。空位也会被记录，切换时多出的装备退回行囊。</p>:
        equipped?<p className="gear-gain">身上的装备与此方案一致。</p>:<>
          {preview.errors.map((reason,i)=><p className="gear-loss" key={i}>{reason}</p>)}
          <div className="plan-list">{preview.changes.map(row=>
            <div key={row.slot}><small>{row.label}</small><span>{row.before}</span><b>→</b><span>{row.after}</span></div>)}</div>
        </>}
        {impact&&<div className="plan-impact">
          <ImpactLines review={impact}/>
          <details key={index}><summary>查看整套属性变化　{impact.changed.length} 项</summary>
            <StatTable review={impact} allowAll/>
          </details>
        </div>}
        <p>每个职业可保存 3 套。强化与附魔随原件保留，批量分解自动跳过方案内装备。缺少任一件时不能切换。</p>
        <button className="tide-btn primary" disabled={!ready||equipped||!!confirm} onClick={equip}>切换到此方案</button>
      </section>
      <section>
        <h3>特殊部位　<small>辅助装备 / 魔法石 / 耳环</small></h3>
        {sets.map((set,i)=><div className="plan-set" key={set.id} data-lit={active.counts[i]>=2}>
          <b>{set.title}</b><span>{active.counts[i]}{ready?' → '+next.counts[i]:''} / 3</span>
          <small>两件 {set.pair}　·　三件追加 {set.full}</small>
        </div>)}
        <p>三个系列各穿一件可触发协奏。生命 +300，技能冷却 −3%。天梯及助航对练不启用套装加成。</p>
        <div className="plan-bonuses" aria-live="polite">当前　{active.labels.join(' ')||'未激活'}<br/>方案　{ready?next.labels.join(' ')||'未激活':'待备齐'}</div>
        {epicSets.map((set,i)=>active.epic.counts[i] || (ready && next.epic.counts[i])?<div className="plan-set" key={set.key}
          data-lit={active.epic.counts[i]>=Math.ceil(set.ids.length/2)}>
          <b>{caption(set.name)}</b><span>{active.epic.counts[i]}{ready?' → '+next.epic.counts[i]:''} / {set.ids.length}</span>
          <small>{Math.ceil(set.ids.length/2)} 件 {set.first.label} · 满套追加 {set.full.label}</small>
        </div>:null)}
        <h3>同靶对照</h3>
        <div className="plan-toolbar">
          <select className="tide-select" aria-label="配装输入" value={recorded?'last':'fixed'}
            onChange={e=>{setRecorded(e.target.value==='last');setSample(null);}}>
            <option value="fixed">固定连段</option><option value="last" disabled={!recentInputs?.frames.length}>上次出征</option>
          </select>
          <select className="tide-select" aria-label="配装试算时长" value={seconds} onChange={e=>{setSeconds(Number(e.target.value) as 15|30);setSample(null);}}>
            <option value="15">15 秒</option><option value="30">30 秒</option>
          </select>
          <button className="tide-btn" disabled={!ready||!!confirm}
            onClick={()=>setSample(measurePlan(core,world,p,index,seconds,recorded?recentInputs:undefined,recorded?recentInputs?.weaponRules:undefined,clubFourStatBonus))}>试算整套</button>
        </div>
        <small>{recorded?'保留走位与朝向，时长不足时静置。':'每秒一次，循环 X → X → Z → A → S → X，空闲时归位。'}</small>
        {sample&&<table className="trial-stats" aria-label="整套试算结果">
          <thead><tr><th>指标</th><th>当前</th><th>方案</th><th>变化</th></tr></thead>
          <tbody>{(['hp','damage','dps','combo','misses'] as const).map((k,i)=>
            <tr key={k}><th>{['生命','伤害','秒伤','连击','挥空'][i]}</th>
              <td>{fmt(sample.current[k])}</td><td>{fmt(sample.candidate[k])}</td>
              <td>{delta(sample.candidate[k]-sample.current[k],k==='misses')}</td></tr>)}</tbody>
        </table>}
      </section>
    </div>
  </dialog>;
}
