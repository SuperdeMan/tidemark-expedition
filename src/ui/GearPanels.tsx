import { JOB_LABELS_CN } from './jobNames';
import { gearName, cardName, caption } from '@core/displayNames';
import {specialSets} from '@core/specialSets';
import {outfitStats,reviewItem,equipmentSeries,type OutfitStats} from '@core/gearInsights';
import {fitExplanation,changeClass,itemEffect,itemKind,num,deltaText} from './gearPresentation';
import {StatTable,ImpactLines,EffectState} from './GearChanges';
import {GearInfoButton,useGearBook} from './GearBook';
import {emptySlotCandidates} from '@core/equipmentPlans';
import {useTownField} from './TownTrail';
import {useEffect,useState,useRef,useLayoutEffect} from 'react';
import {type SimulationConfigData, COMBAT_TWELVE_SLOTS, EXTENDED_SLOT_LABELS_CN,
  HONOR_FOUR_SLOTS, equipGearToExtendedSlot, gearSlot, unequipExtendedSlot,
  type ExtendedGearSlot, type M1CampaignData, type OwnedGearInstance, type PlayerCampaignProfile} from '@core/index';
import {nativeArmorCount, wornAt} from '@core/gearReview';
import {enchantDescription} from './workshopText';
import {portraitURL} from '@render/worldLooks';
import {EquipmentIcon,gearGrades,gearLabel} from './WorldArtUI';
import './gear-panels.css';
import './gear-station.css';

type Slot = ExtendedGearSlot;
type Item = OwnedGearInstance;
type Profile = PlayerCampaignProfile;
const material = {cloth:'布甲', leather:'皮甲', light:'轻甲', heavy:'重甲', plate:'板甲'};
export const slotLabel = (s:Slot)=>EXTENDED_SLOT_LABELS_CN[s].split(' ')[0];

// Empty slots have their own silhouettes, independent of the icons used by actual items.
const silhouettes:Record<Slot,string> = {
  weapon:'M5 19 18 6M8 16l-1-3 10-10 4 0 0 4-10 10zM4 12l8 8M3 18l3 3',
  top:'M9 3 3 6 1 11l5 2 1-2-1 10h12l-1-10 1 2 5-2-2-5-6-3q-3 7-6 0ZM7 17h10',
  bottom:'M6 3h12l2 17-6 1-2-12-2 12-6-1zM6 6h12',
  shoulder:'M3 16 5 8l6-5 8 3 3 8-5 5-7-2zM5 9l6 2 6 5 4-4M4 13l6 1',
  belt:'M2 8h6v9H2zM16 8h6v9h-6zM8 6h8v13H8zM12 12h4',
  shoes:'M5 3h10l-1 9 7 5v4H4v-6l2-4zM6 7h8M4 17h11',
  bracelet:'M4 7Q12 1 20 7l1 9q-9 8-18 0zM4 7q8 6 16 0M8 10v9M16 10v9',
  necklace:'M3 4q1 9 9 10 8-1 9-10M12 14l4 4-4 4-4-4zM6 3l1 4M18 3l-1 4',
  ring:'M9 9a7 7 0 1 0 6 0M7 5l2-3h6l2 3-5 6zM8 5h8',
  subEquip:'M4 4h16v14H7q-6 2 0 3h12M4 4v15M8 5v13M14 8l3 3-3 3-3-3z',
  magicStone:'M12 2 21 9 12 22 3 9zM3 9h18M12 2 8 9l4 13 4-13z',
  earring:'M8 6a4 4 0 1 1 4 4v3M12 13l4 6-4 3-4-3z',
  title:'M2 6l6 4 4-7 4 7 6-4-3 12H5zM5 15h14M12 10v2',
  creature:'M3 4l6 4h6l6-4-1 12-8 5-8-5zM7 12l2 2M17 12l-2 2M11 16h2',
  aura:'M2 9a10 5 0 1 0 20 0 10 5 0 1 0-20 0M4 15q8 6 16 0M12 17v5',
  avatar:'M8 3l4 4 4-4 4 4-4 5 5 8H3l5-8-4-5zM8 12h8M12 7v5',
};

export function useGearPreview(items:Item[]) {
  const [hover,setHover]=useState('');
  const [pinned,setPinned]=useTownField<string>('pinned','');
  const fixed=items.find(i=>i.uid===pinned);
  const preview=items.find(i=>i.uid===hover) ?? fixed ?? items[0];
  const clear=()=>{setHover('');setPinned('');};
  useEffect(()=>{
    if (!fixed) return;
    // Resolve the local comparison before the window-level town back shortcut.
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=='Escape' || e.defaultPrevented || e.isComposing || document.querySelector('dialog[open],[role=dialog],[role=alertdialog]'))return;
      e.preventDefault();
      setPinned('');
    };
    document.addEventListener('keydown',escape);
    return ()=>document.removeEventListener('keydown',escape);
  },[fixed]);
  return {preview, fixed, clear, pin:(id:string,force=false)=>setPinned(!force && id===pinned?'':id),
    inspect:(id:string)=>({
      onMouseEnter:()=>setHover(id),onMouseLeave:()=>{if(fixed)setHover('');},
      onFocus:()=>setHover(id),onBlur:()=>{if(fixed)setHover('');},
    })};
}

export function EquippedSlots({profile:p,selected,target,inspect,setPeek,select,changed,openPlans,openHonors,readyHonors,openEnchant,openForge}:{
  openForge?:(slot:Slot)=>void;
  openEnchant?:(slot:Slot)=>void;
  openHonors?:(slot:Slot|'all')=>void;readyHonors:number;
  openPlans?:()=>void;
  profile:Profile; selected?:Slot; target?:Slot; inspect:Slot; setPeek:(s?:Slot)=>void;
  select:(s:Slot)=>void; changed:(s:string)=>void;
}) {
  const job=JOB_LABELS_CN[p.jobId];
  const count=(slots:Slot[])=>slots.filter(s=>wornAt(p,s)).length;
  const current=wornAt(p,inspect);
  const bonus=specialSets(p);
  const candidates=emptySlotCandidates(p);
  const grid=(slots:Slot[])=>slots.map(s=>{
    const item=wornAt(p,s);
    const candidate=candidates.find(g=>gearSlot(g)===s);
    const name=slotLabel(s)+' · '+(item?gearName(item):'空位');
    return <button key={s} type="button" className="gear-slot" aria-label={name} aria-pressed={selected===s}
      title={item ? name+'\n'+itemEffect(item) : candidate ? name+' · 可穿戴 '+gearName(candidate) : name}
      data-ready={!!candidate}
      data-slot={s} data-quality={item?.rarity} data-target={target===s}
      onMouseEnter={()=>setPeek(s)} onMouseLeave={()=>setPeek(undefined)}
      onFocus={()=>setPeek(s)} onBlur={()=>setPeek(undefined)}
      onClick={()=>{if(openHonors && !item && HONOR_FOUR_SLOTS.includes(s))openHonors(s);else select(s);}}>
      {item ? <EquipmentIcon id={item.templateId} reinforceLevel={item.reinforceLevel}/> :
        <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="1.5"
          strokeLinejoin="round" strokeLinecap="round"><path d={silhouettes[s]}/></svg>}
      <span>{slotLabel(s)}</span>
      {!!item?.reinforceLevel && <b>+{item.reinforceLevel}</b>}
    </button>;
  });
  return <section className="section-card gear-doll" aria-label="装备部位格">
    <div className="gear-portrait">
      <img src={portraitURL(p.jobId)} alt="" draggable={false}/>
      <small>Lv.{p.level}　{job.base}</small>
      <strong>{p.characterName}</strong>
      <span>本命{material[job.armorMastery]}　{nativeArmorCount(p)} / 5</span>
    </div>
    <div className="gear-divider">战斗装备 {candidates.length>0 && <button type="button" className="fill-empty"
      title={'按等级、品级、强化依次优先，保留已穿戴和副武器\n'+candidates.map(g=>gearName(g)).join('\n')}
      onClick={()=>{
        const equipped=candidates.filter(g=>equipGearToExtendedSlot(p,g.uid,gearSlot(g)).success);
        if(equipped.length)changed('已补齐 '+equipped.length+' 个空位 · '+equipped.map(g=>slotLabel(gearSlot(g))).join('、'));
      }}>补齐空位 ×{candidates.length}</button>}
      <b>{count(COMBAT_TWELVE_SLOTS)} / 12</b></div>
    <div className="slot-bank">{grid(COMBAT_TWELVE_SLOTS)}</div>
    <div className="gear-divider">荣誉外观 {openHonors && <button type="button" className="honor-entry"
      data-ready={readyHonors>0} onClick={()=>openHonors('all')}>{readyHonors?'可领取 '+readyHonors:'查看来源'} ›</button>}
      <b>{count(HONOR_FOUR_SLOTS)} / 4</b></div>
    <div className="slot-bank honor-bank">{grid(HONOR_FOUR_SLOTS)}</div>
    <div className="slot-summary">
      <div><small>{slotLabel(inspect)} · {current?'已穿戴':'空位'}</small>
        <strong data-quality={current?.rarity}>{current?gearLabel(current):'该部位尚未穿戴'}</strong></div>
      {current && selected===inspect && openForge && COMBAT_TWELVE_SLOTS.includes(inspect) &&
        <button type="button" className="tide-btn" onClick={()=>openForge(inspect)}>强化</button>}
      {current && selected===inspect && openEnchant && COMBAT_TWELVE_SLOTS.includes(inspect) &&
        <button type="button" className="tide-btn" onClick={()=>openEnchant(inspect)}>附魔</button>}
      {current && (selected===inspect ? <button type="button" className="tide-btn" onClick={()=>{
        if(unequipExtendedSlot(p,inspect))changed('已卸下「'+gearName(current)+'」');
      }}>卸下</button> : <small>点选可卸下</small>)}
    </div>
    {openPlans && <button className="tide-btn plan-open" onClick={openPlans} aria-label="我的配装">
      我的配装 <small>{bonus.labels[0]?.split(' · ')[0]??'保存 / 切换'}　›</small>
    </button>}
  </section>;
}

function ItemFace({item:g,world,caption,sourceFor}:{
  item:Item|null;world:M1CampaignData;caption:string;sourceFor:(item:Item)=>void;
}) {
  const book=useGearBook();
  if(!g)return <div className="gear-face"><small>{caption}</small><strong className="gear-vacant">空位</strong></div>;
  const card=g.enchantCardId && world.cardById[g.enchantCardId];
  const forge=[g.reinforceLevel&&'强化 +'+g.reinforceLevel,g.refineLevel&&'锻造 +'+g.refineLevel].filter(Boolean).join(' · ');
  return <button type="button" className="gear-face" title={'查看「'+gearName(g)+'」的详细属性'}
    onClick={()=>book(g,{context:caption,source:()=>sourceFor(g)})}>
    <small>{caption}　›</small>
    <EquipmentIcon id={g.templateId} reinforceLevel={g.reinforceLevel}/>
    <strong data-quality={g.rarity}>{gearLabel(g)}</strong>
    <span>{gearGrades[g.rarity]} · {itemKind(g)} · Lv.{g.levelReq}</span>
    {forge&&<span className="gear-craft">{forge}</span>}
    {card&&<span className="gear-enchant">{cardName(card).split(' (')[0]}</span>}
  </button>;
}

function CompareEffects({profile:p,item:g,stats,caption:heading,world,valid}:{
  profile:Profile;item:Item;stats:OutfitStats;caption:string;world:M1CampaignData;valid:boolean;
}){
  const effect=itemEffect(g),set=equipmentSeries(g.templateId);
  const card=g.enchantCardId && world.cardById[g.enchantCardId];
  return <div className="effect-entry">
    <div><b>{heading}</b>　{gearLabel(g)}</div>
    <p>{effect||'无额外单件特效'}</p>
    {valid&&<EffectState stats={stats} item={g}/>}
    {stats.handling&&g.slot==='weapon'&&<p>基础停顿 {stats.handling.hitstop} 刻　削韧 ×{stats.handling.poise}</p>}
    {!!g.enchantCardId&&card&&<p>附魔 · {enchantDescription(card,p.workshopLevels?.enchanter??1,g.slot==='weapon')}</p>}
    {set&&<p>{caption(set.name)} · {set.bonuses.map(b=>b.need+' 件 '+b.text).join(' / ')}</p>}
  </div>;
}

type CompareTab='impact'|'traits'|'rolls';
const tabs=[['impact','换装变化'],['traits','特效与套装'],['rolls','单件数值']] as const;
const rawStats=[['physAtk','物攻'],['magAtk','魔攻'],['indepAtk','独立'],['str','力智'],['critPct','暴击'],
  ['hpBonus','生命'],['counterBonusPct','破招']] as const;

export function GearComparePanel({profile:p,item,world,pinned,unpin,inspect,core,sourceFor}:{
  profile:Profile; item?:Item; world:M1CampaignData; pinned:boolean; unpin:()=>void; inspect:Slot;
  core:SimulationConfigData;sourceFor:(item:Item)=>void;
}) {
  const [tab,setTab]=useTownField<CompareTab>('gearTab','impact');
  const scroll=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{if(scroll.current)scroll.current.scrollTop=0;},[tab,item?.uid,inspect]);
  if(!item) {
    const worn=wornAt(p,inspect);
    return <section className="section-card gear-compare" aria-label="换装对比">
      <div className="section-label">当前装备 · {slotLabel(inspect)}</div>
      {worn ? <>
        <ItemFace item={worn} world={world} caption="已穿戴" sourceFor={sourceFor}/>
        <CompareEffects profile={p} item={worn} stats={outfitStats(p,world,core)} caption="生效中" world={world} valid/>
        <GearInfoButton item={worn} source={()=>sourceFor(worn)}>查看完整属性</GearInfoButton>
      </> : <p className="bag-empty">此部位尚未穿戴。打开装备来源可寻找这一部位的装备。</p>}
      <p className="gear-note">当前筛选下没有同部位的候选装备</p>
    </section>;
  }
  const r=reviewItem(p,item,world,core);
  const {slot,current,reason}=r;
  const honor=HONOR_FOUR_SLOTS.includes(slot);
  const preview=!reason;
  const selected=preview?tab:tab==='impact'?'rolls':tab;
  const desc=r.losses.length||r.gains.length?'':r.summary;
  return <section className="section-card gear-compare" aria-label="换装对比" data-weapon={slot==='weapon'}>
    <div className="section-label">换装对比 · {slotLabel(slot)}
      {pinned?<button type="button" className="tide-btn" onClick={unpin}>取消固定</button>:<small>预览</small>}
    </div>
    <div className="gear-pair">
      <ItemFace item={current} world={world} caption="已穿戴" sourceFor={sourceFor}/>
      <ItemFace item={item} world={world} caption="候选装备" sourceFor={sourceFor}/>
    </div>
    {reason?<div className="gear-limit">{reason} · {fitExplanation(p,item)}</div>:
      <div className="impact-summary" data-loss={!!r.losses.length||r.checkTrade}>
        {r.losses.length?'失去 '+r.losses.join('、'):r.gains.length?'激活 '+r.gains.join('、'):desc}
        {r.checkTrade&&r.crafted&&<small>　原件保留打造</small>}
      </div>}
    <div className="impact-tabs" role="group" aria-label="对比维度">
      {tabs.map(([value,title])=><button type="button" key={value} disabled={value==='impact'&&!preview}
        title={value==='impact'&&!preview?reason:undefined} aria-pressed={selected===value} onClick={()=>setTab(value)}>{title}</button>)}
    </div>
    <div ref={scroll} className="impact-body" key={item.uid+'-'+selected}>
      {selected==='impact'&&<>
        {itemEffect(item)&&<p className="impact-special" title={itemEffect(item)}>{itemEffect(item)}</p>}
        <StatTable review={r} allowAll compact/>
        <ImpactLines review={r} verbose hideSummary/>
        <EffectState stats={r.after} item={item}/>
        <p className="gear-note">战役装备与精通。百分比的差值为百分点。条件触发和实战伤害请用同靶试算。</p>
      </>}
      {selected==='traits'&&<>
        {current&&<CompareEffects item={current} profile={p} stats={r.before} caption="当前" world={world} valid/>}
        <CompareEffects item={item} profile={p} stats={r.after} caption={preview?'换后':'候选'} world={world} valid={preview}/>
        {preview&&<ImpactLines review={r} verbose/>}
        {honor&&<p className="gear-note">穿戴生效 · 决斗场不计荣誉加成</p>}
      </>}
      {selected==='rolls'&&<>
        <table aria-label="单件基础属性变化"><thead><tr><th>原值</th><th>当前</th><th>候选</th><th>差值</th></tr></thead>
          <tbody>{rawStats.map(([key,label])=>{
            const first=current?.[key]??0,value=item[key],diff=Number((value-first).toFixed(6));
            const unit=key.endsWith('Pct')?'%':'';
            return <tr key={key} className={changeClass(diff)}><th scope="row">{label}</th>
              <td>{current?num(first)+unit:'—'}</td><td>{num(value)}{unit}</td><td>{deltaText(diff,unit)}</td></tr>;
          })}</tbody>
        </table>
        <p className="gear-note">单件原值不含强化、锻造、附魔、套装或职业加成。不同类型的破招效果分开结算。</p>
      </>}
    </div>
  </section>;
}
