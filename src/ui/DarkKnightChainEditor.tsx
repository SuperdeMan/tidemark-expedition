import {useState} from 'react';
import {DecisionDialog,type Decision} from './DecisionDialog';
import { FIXED_SHORTCUT_SCAN_ORDER, defaultDarkKnightChains, setDarkKnightChainsForPreset,
  type DarkKnightChainDef, type SkillDefinition, type PlayerCampaignProfile } from '@core/index';

type Props = {
  profile: PlayerCampaignProfile;
  chains: DarkKnightChainDef[];
  skills: SkillDefinition[];
  label: (slot:string)=>string;
  changed: (message:string)=>void;
};

export function DarkKnightChainEditor({profile,chains,skills,label,changed}:Props) {
  const [decision,ask]=useState<Decision>();
  const slots = ([0,1] as const).flatMap(page=>FIXED_SHORTCUT_SCAN_ORDER.map(slot=>({
    page,slot,key:page+':'+slot,text:(page===0?'A':'B')+' · '+label(slot),
  })));
  const stages=skills.filter(s=>!['X','R','T','Y'].includes(s.slotKey)&&s.skillOrigin!=='passive');
  function save(next:DarkKnightChainDef[]){
    const result=setDarkKnightChainsForPreset(profile,next);
    changed(result.ok?'已保存当前预设的连招链':result.reason??'排链未保存');
  }
  function update(i:number,patch:Partial<DarkKnightChainDef>){
    save(chains.map((item,n)=>i===n?{...item,...patch}:item));
  }
  function count(){
    if(chains.length===3){
      ask({title:'停用第三条链？',message:'第三条链的自定义顺序将丢失。前两条链保留。',confirm:'确认停用',apply:()=>save(chains.slice(0,2))});
      return;
    }
    const free=slots.find(key=>!chains.some(c=>c.boundPage===key.page&&c.boundSlotKey===key.slot))!;
    const next=defaultDarkKnightChains().find(d=>!chains.some(c=>c.chainIndex===d.chainIndex))!;
    save([...chains,{...next,boundPage:free.page,boundSlotKey:free.slot}]);
  }
  return <details className="chain-editor" data-testid="dk-chain-editor">
    <summary>连招排链 · {chains.map(c=>(c.boundPage===0?'A':'B')+'·'+label(c.boundSlotKey)).join(' / ')}</summary>
    <p>排链优先占用绑定键。清空普通技能不会移除排链，每条链占一格。再次按同一键可推进至下一阶。</p>
    {chains.map((chain,i)=>{
      const ids=[...chain.stageSkillIds];
      const nextSkill=stages.find(s=>!ids.includes(s.id));
      return <div key={chain.chainIndex} className="dk-chain-row">
        <b>链 {i+1}</b>
        <select className="tide-select" aria-label={'链 '+(i+1)+' 绑定键'} value={chain.boundPage+':'+chain.boundSlotKey}
          onChange={ev=>{
            const key=slots.find(k=>k.key===ev.target.value)!;
            update(i,{boundPage:key.page,boundSlotKey:key.slot});
          }}>
          {slots.map(k=><option key={k.key} value={k.key}
            disabled={chains.some(c=>c!==chain&&c.boundPage===k.page&&c.boundSlotKey===k.slot)}>{k.text}</option>)}
        </select>
        {ids.map((id,n)=>
          <select key={n} aria-label={'链 '+(i+1)+' 第 '+(n+1)+' 阶'} className="tide-select" value={id}
            onChange={ev=>{ids[n]=ev.target.value;update(i,{stageSkillIds:ids})}}>
            {!stages.some(s=>s.id===id)&&<option value={id}>未解锁</option>}
            {stages.map(s=><option key={s.id} value={s.id} disabled={id!==s.id&&ids.includes(s.id)}>{s.name}</option>)}
          </select>)}
        <div className="btn-row">
          <button className="tide-btn" disabled={ids.length===4} onClick={()=>update(i,{stageSkillIds:ids.slice(0,-1)})}>减阶</button>
          <button className="tide-btn" disabled={ids.length===6||!nextSkill} onClick={()=>update(i,{stageSkillIds:[...ids,nextSkill!.id]})}>加阶</button>
        </div>
      </div>;
    })}
    <div className="btn-row">
      <button className="tide-btn" onClick={count}>{chains.length===3?'停用第三条链':'启用第三条链'}</button>
      <button className="tide-btn" onClick={()=>ask({title:'恢复默认排链？',message:'会替换当前预设的连招顺序与绑定键。其他预设保留。',
        confirm:'确认恢复排链',apply:()=>save(defaultDarkKnightChains())})}>恢复默认排链</button>
      {decision && <DecisionDialog decision={decision} close={()=>ask(undefined)}/>}
    </div>
  </details>;
}
