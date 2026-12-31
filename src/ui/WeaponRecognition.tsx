import { gearName } from '@core/displayNames';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createStarterProfile, DungeonRunEngine, formatKeyCodeLabel, instantiateGear,
  type AccountKeybindings, type M1CampaignData, type SimulationConfigData,
} from '@core/index';
import type { PlayOptions } from '@core/persistence';
import { DungeonGameViewport } from '@render/dungeonViewport';
import { isViewportFrozenSaveState, SaveState } from './SaveState';
import { AppAudioContext } from './AudioContext';

import {candidates,score,series,shuffled,type Question,type Answer,type Group} from './blindPool';
import {gearURL} from '@render/worldLooks';

const seed=80471;
interface Props {
  world:M1CampaignData; data:SimulationConfigData; keys:AccountKeybindings; settings:PlayOptions; exit:()=>void;
}

function Round({world,data,keys,settings,exit,question,index,total,types,submit,finish}:Props & {
  question:Question;index:number;total:number;types:string[];submit:(a:Answer)=>void;finish:()=>void;
}) {
  const [retry,setRetry]=useState(0), [choice,setChoice]=useState(''), [name,setName]=useState('');
  const [ready,setReady]=useState(false),[error,setError]=useState('');
  const [initial,setInitial]=useState('');
  const first=useRef<Partial<Answer>>({});
  const start=useRef<number|null>(null);
  const elapsed=()=>Math.max(0, Math.round(performance.now()-(start.current ?? performance.now())));
  const [staticView,setStaticView]=useState(false);
  const host=useRef<HTMLDivElement>(null);
  const [paused,setPaused]=useState(false);
  const saveState=useContext(SaveState);
  const { mixer: sharedAudioMixer, music: musicDirector } = useContext(AppAudioContext);
  const view=useRef<DungeonGameViewport|null>(null);
  const engine=useMemo(()=>{
    const profile=createStarterProfile(world.gearPool);
    profile.jobId=question.job; profile.level=85;profile.awakeningTier=3; profile.assistMode=false;
    profile.materials.colorlessCubes=100;
    const held=instantiateGear(question.item,'blind-loadout');
    profile.equipped.weapon=held;profile.extendedEquipped!.weapon=held;
    return new DungeonRunEngine({coreData:data,m1Data:world,profile,
      dungeon:world.dungeonById.oc_pirates_train,difficulty:'normal',seed});
  },[world,data,question,retry]);
  useEffect(()=>{
    let active=true;
    const vp=new DungeonGameViewport(
      engine,
      {onSync:()=>{if(active)setPaused(engine.paused);}},
      keys,
      undefined,
      sharedAudioMixer ?? undefined,
      { label: 'weapon-recognition', exclusiveForeground: true }
    );
    view.current=vp;vp.hideCombatLabels();vp.setOptions(settings);vp.setExternalFreeze(isViewportFrozenSaveState(saveState));
    setReady(false);setError('');
    void vp.mount(host.current!).then(()=>{if(active){start.current??=performance.now();setReady(true);}}).catch((err:Error)=>{if(active)setError(err.message);});
    return ()=>{active=false;view.current=null;vp.destroy();};
  },[engine,keys,settings,sharedAudioMixer]);
  useEffect(()=>{view.current?.setExternalFreeze(isViewportFrozenSaveState(saveState));},[saveState]);
  useEffect(() => {
    if (!musicDirector) return;
    musicDirector.setForegroundScene('weapon_recognition', {
      inCombatView: true,
      roomType: 'combat',
      suspended: paused || staticView || isViewportFrozenSaveState(saveState),
    });
    return () => {
      musicDirector.clearForegroundScene('weapon_recognition');
    };
  }, [musicDirector, paused, staticView, saveState]);
  const seen=()=>engine.lastRelicTick!==undefined?'词条触发' as const:engine.totalDamageDealt>0?'交手' as const:'静态' as const;
  const remember=()=>{
    if (first.current.initialGuess!==undefined) return;
    const entry=score(question,choice,name,false);
    first.current={...first.current,initialGuess:name.trim(),initialType:choice,initialStage:seen(),
      initialCorrect:!!(entry.historic||entry.project||entry.alias),firstChoiceMs:first.current.firstChoiceMs??elapsed()};
    setInitial(name.trim());
  };
  return <div className="dojo-shell">
    <section className="stage-wrap"><div className="pixi-host" ref={host}/>
      {staticView&&<div className="blind-study"><img alt="" src={gearURL(question.item.id)}/></div>}
    </section>
    <aside className="dojo-sidebar">
      <h2>遮名试武 · {index+1}/{total}</h2>
      <p>用 {formatKeyCodeLabel(keys.attack)} 普攻，也可以移动和放技能。同一关卡、同一难度。组内按可穿戴职业出场。</p>
      {error && <p role="alert">画面加载失败　{error}</p>}
      <button type="button" disabled={!ready} className="tide-btn" aria-pressed={staticView}
        onClick={()=>{
          if(staticView){remember();view.current?.resumeFromPause();}
          else engine.paused=true;
          setStaticView(!staticView);
        }}>{staticView?'记下初猜，回到实战':'只看装备外形'}</button>
      {initial&&<div className="weapon-sub">初猜已记下，实战后可以改答案。</div>}
      <div className="btn-row">
        <button className="tide-btn" disabled={staticView} onClick={()=>setRetry((n)=>n+1)}>重试本题</button>
        {paused && !staticView && <button className="tide-btn" onClick={()=>view.current?.resumeFromPause()}>继续试武</button>}
      </div>
      <label className="recognition-field">{total===5?'你看到的剑种':'你看到的武器类型'}
        <select className="tide-select" value={choice} onChange={e=>{first.current.firstChoiceMs??=elapsed();setChoice(e.target.value);e.currentTarget.blur();}}>
          <option value="">请选择</option>{[...types,'拿不准'].map(t=><option key={t}>{t}</option>)}
        </select>
      </label>
      <label className="recognition-field">具体装备名（选填）
        <input autoComplete="off" value={name} maxLength={60} onChange={e=>{first.current.firstChoiceMs??=elapsed();setName(e.target.value);}} />
      </label>
      <button className="tide-btn primary" disabled={!choice||!ready}
        onClick={()=>{
          remember();
          submit({...score(question,choice,name,engine.totalDamageDealt>0),
            ...first.current,stage:seen(),elapsedMs:elapsed(),retries:retry});
        }}>
        {index+1===total?'提交并看结果':'提交，下一把'}</button>
      {index>0 && <button className="tide-btn" onClick={finish}>查看已答 {index} 题</button>}
      <button className="tide-btn" onClick={exit}>结束试武</button>
    </aside>
  </div>;
}

export function WeaponRecognition(props:Props) {
  const [group,setGroup]=useState<Group>('five');
  const [round,setRound]=useState(0);
  const [answers,setAnswers]=useState<Answer[]>([]);
  const [done,setDone]=useState(false);
  const questions=useMemo(()=>shuffled(candidates(props.world,props.data,group)),[group,props.world,props.data,round]);
  const types=[...new Set(questions.map(q=>q.type))].sort((a,b)=>a.localeCompare(b,'zh-Hans-CN'));
  const index=answers.length;
  const correct=answers.filter(a=>a.type===a.choice).length;
  const known=answers.filter(a=>a.reference);
  const identified=known.filter(a=>a.historic).length;
  const project=answers.filter(a=>a.project).length;
  const aliases=answers.filter(a=>a.alias).length;
  function restart(next:Group) {
    setGroup(next);setRound(n=>n+1);setDone(false);setAnswers([]);
  }
  const uncertain=answers.filter(a=>a.choice==='拿不准').length;
  const confusion=answers.flatMap(a=>{
    if(!a.guessedName || a.historic || a.project || a.alias)return [];
    const other=questions.find(q=>{
      const trial=score(q,'',a.guessedName,false);
      return trial.project || trial.historic || trial.alias;
    });
    return other ? [{actual:a.name,guessed:gearName(other.item)}] : [];
  });
  const byStage=(['静态','交手','词条触发'] as const).map(stage=>{
    const subset=answers.filter(a=>a.stage===stage);
    return {stage,count:subset.length,recognized:subset.filter(a=>a.alias||a.historic||a.project).length};
  });
  function exportAnswers(){
    const blob=new Blob([JSON.stringify({seed,group,correct,identified,project,aliases,uncertain,confusion,byStage,answers},null,2)],{type:'application/json'});
    const link=document.createElement('a'),url=URL.createObjectURL(blob);
    link.href=url;link.download='weapon-recognition.json';link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  if(!done && index<questions.length)return <main className="blind-practice">
    {index===0&&<nav aria-label="试武题组">{(Object.keys(series) as Group[]).map(key=>
      <button key={key} className={'tide-btn'+(group===key?' active':'')} aria-pressed={group===key}
        onClick={()=>{if(group!==key)restart(key);}}>{series[key]}</button>)}</nav>}
    <Round {...props} key={group+'-'+round+'-'+index} question={questions[index]} index={index}
      total={questions.length} types={types} finish={()=>setDone(true)}
      submit={(answer)=>setAnswers(prev=>prev.length===index?[...prev,answer]:prev)}/>
  </main>;
  return <main className="town-shell"><section className="section-card blind-results">
    <h2>遮名试武结果 · {group==='five'?'认出 '+correct+'/'+index+' 种':series[group]}</h2>
    <p>类型 {correct}/{index}　{known.length>0&&<>资料名 {identified}/{known.length}　</>}实装名 {project}/{index}</p>
    <p>简称命中 {aliases}　拿不准 {uncertain}　·　按提交阶段统计名称命中（含简称）</p>
    <p>{byStage.filter(s=>s.count).map(s=>s.stage+' '+s.recognized+'/'+s.count).join('　')}</p>
    {!!confusion.length && <p>混淆记录　{confusion.map(c=>c.actual+' → '+c.guessed).join('　')}</p>}
    <div className="btn-row"><button className="tide-btn" onClick={exportAnswers}>保存本轮结果</button>
      <button className="tide-btn" onClick={()=>restart(group)}>再试一轮</button>
      <button className="tide-btn primary" onClick={props.exit}>返回修炼场</button></div>
    <table className="recognition-table"><thead><tr><th>本轮装备</th><th>资料名</th><th>类型与选择</th><th>你的答案</th><th>提交阶段</th><th>首次作答</th></tr></thead>
      <tbody>{answers.map(a=><tr key={a.itemId}><td><img src={gearURL(a.itemId)} alt=""/>{a.name}</td>
        <td>{a.reference||'—'}</td><td>{a.type} / {a.choice}</td><td>{a.initialGuess&&a.initialGuess!==a.guessedName?a.initialGuess+' → ':''}
          {a.guessedName||'—'} {a.historic||a.project?'✓':a.alias?'简称 ✓':''}</td>
        <td>{a.stage}</td><td>{((a.firstChoiceMs??0)/1000).toFixed(1)} 秒</td></tr>)}</tbody></table>
  </section></main>;
}
