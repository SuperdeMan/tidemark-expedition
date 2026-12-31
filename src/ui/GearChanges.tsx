import { caption } from '@core/displayNames';
import {useState} from 'react';
import './gear-changes.css';
import {type Change,type OutfitStats,armorLabels,masteryText,elementLabels} from '@core/gearInsights';
import {weaponTypeName} from '@core/relics';
import {changeClass,deltaText,num,signed} from './gearPresentation';
import type {OwnedGearInstance as Gear} from '@core/progression';

export function ImpactLines({review:r,verbose=false,hideSummary=false}:{review:Change;verbose?:boolean;hideSummary?:boolean}){
  const a=r.before.armor,b=r.after.armor;
  const changedBranch=r.before.branch?.branch!==r.after.branch?.branch;
  return <div className="impact-lines">
    {!hideSummary&&!!r.losses.length&&<div className="gear-loss"><b>失去</b>{r.losses.join(' · ')}</div>}
    {(!hideSummary||!!r.losses.length)&&!!r.gains.length&&<div className="gear-gain"><b>激活</b>{r.gains.join(' · ')}</div>}
    {r.series.map(s=><div key={s.name} className={s.after>s.before?'gear-gain':'gear-loss'}>
      <b>{s.name}</b>{s.before}/{s.total} → {s.after}/{s.total}
      {verbose&&[...s.lost,...s.gained].map(row=><small key={row.need}>{s.lost.length?'失去':'获得'} {row.need} 件 · {row.text}</small>)}
    </div>)}
    {a.matchingCount!==b.matchingCount && <div className="gear-resonance">
      <b>本命{armorLabels[b.nativeMaterial]}</b>{a.matchingCount}/5 → {b.matchingCount}/5
      {r.resonanceLost?' · 失去共鸣':r.resonanceGained?' · 激活共鸣':''}
      {verbose&&<small>精通系数 {num(a.effectiveK*100)}% → {num(b.effectiveK*100)}%</small>}
    </div>}
    {r.before.elements!==r.after.elements && <div><b>攻击属性</b>{r.before.elements} → {r.after.elements}</div>}
    {r.before.handling && r.after.handling && r.before.handling.hitstop!==r.after.handling.hitstop&&<div>
      <b>基础命中停顿</b>{r.before.handling.hitstop} → {r.after.handling.hitstop} 刻</div>}
    {r.before.handling && r.after.handling && r.before.handling.poise!==r.after.handling.poise&&<div>
      <b>削韧倍率</b>×{r.before.handling.poise} → ×{r.after.handling.poise}</div>}
    {r.handlingChanges.map(c=><div key={c.key} className={c.better?'gear-gain':'gear-loss'}>
      <b>{c.label}</b>{signed(c.from)}% → {signed(c.to)}%</div>)}
    {changedBranch&&<div><b>武器精通</b>{r.before.branch?.branch.summary.split('：')[0]??'无'} → {r.after.branch?.branch.summary.split('：')[0]??'无'}</div>}
  </div>;
}

export function StatTable({review,all=false,allowAll=false,compact=false}:{review:Change;all?:boolean;allowAll?:boolean;compact?:boolean}){
  const [expanded,setExpanded]=useState(false);
  const rows=compact?(expanded?review.changed:review.changed.slice(0,6)):expanded||all?review.rows:review.changed;
  return <>
    {allowAll&&!compact&&<button type="button" className="gear-view-all" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded?'只看有变化的属性':'查看全部属性'}</button>}
    {rows.length?<table className="impact-table" aria-label="换装后属性变化">
      <thead><tr><th>属性</th><th>当前</th><th>换后</th><th>变化</th></tr></thead>
      <tbody>{rows.map(({key,label,before,after,delta,unit})=>
        <tr key={key} className={changeClass(delta)}><th scope="row">{label}</th>
          <td>{num(before)}{unit}</td><td>{num(after)}{unit}</td><td>{deltaText(delta,unit)}</td></tr>)}</tbody>
    </table>:<p className="comparison-empty">常驻数值不变，触发条件和招式效果可查看装备详情。</p>}
    {compact&&review.changed.length>6&&<button type="button" className="gear-view-all" aria-expanded={expanded}
      onClick={()=>setExpanded(!expanded)}>{expanded?'收起变化':'展开其余 '+(review.changed.length-6)+' 项变化'}</button>}
  </>;
}

export function slotEffect(s:OutfitStats) {
  if(!s.perSlot)return '';
  return s.empty===0?'有效空槽为 0，空槽增伤未生效。':'有效空槽 '+s.empty+' 个 · 本武器主黄字 +'+s.emptyBonus+'%'+
    (s.stats.yellow>s.emptyBonus?'，同类取高后按 '+s.stats.yellow+'% 计算':'');
}

export function EffectState({stats:s,item,hideMastery=false}:{stats:OutfitStats;item:Gear;hideMastery?:boolean}){
  const w=item.weaponSubType;
  const branch=s.branch?.branch;
  const e=s.gear;
  const lines:string[]=[];
  if(w && branch && !hideMastery){
    const effects=masteryText(branch.statMods);
    lines.push(weaponTypeName(w)+' · '+(effects||branch.summary));
  }
  if(w && s.perSlot)lines.push(slotEffect(s));
  if(w && e.greatElenoireLightCritPct)lines.push('光属性暴击才追加暴伤，普通命中不触发。');
  if(w && e.isHandCannon85)lines.push(e.jobId==='launcher'?caption("重火器加成对重炮手生效。"):'当前职业不能触发重火器专属加成。');
  if(w && e.isChakra85)lines.push(e.jobId==='kunoichi'?caption("结印冷却效果需先施放六印轮转。"):'当前职业不享受结印冷却效果。');
  if(w && item.templateId.startsWith('m4_shengyao_') && s.offense.appliedElements.length)
    lines.push('当前赋予'+s.offense.appliedElements.map(id=>elementLabels[id]).join('、')+'属性攻击。');
  if(item.templateId.includes('_moon_')||item.templateId==='m3_epic_dark_gothic_85')
    lines.push('暗抗 '+e.playerDarkResist+' → 暗强 +'+e.darkGothicConvertedDarkElem+'，上限 220。');
  if(item.templateId.includes('_storm_')||item.templateId==='m3_epic_natural_guardian_85')
    lines.push('单件天灾 '+e.naturalGuardianSingleSlots.length+' 种 · '+(e.naturalGuardianFullStormActive?'风暴已激活':'五件齐全后触发风暴'));
  return lines.length?<div className="state-hints">{lines.map(line=><div key={line}>{line}</div>)}</div>:null;
}
