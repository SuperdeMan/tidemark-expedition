import { stageName, cardName } from '@core/displayNames';
import {useContext,useMemo,useState} from 'react';
import {compareOutfits,reviewItem,type ItemReview,type Change} from '@core/gearInsights';
import type {M1CampaignData,PendingClearSettlement,PlayerCampaignProfile,SimulationConfigData} from '@core/index';
import {SaveState} from './SaveState';
import {DecisionDialog} from './DecisionDialog';
import {GearInfoButton} from './GearBook';
import {ImpactLines} from './GearChanges';
import {itemKind,partName,fitTag,itemEffect,num,signed} from './gearPresentation';
import {EquipmentIcon,gearGrades,gearLabel} from './WorldArtUI';
import type {previewFlip,RedeemFlip,WearChoice} from './flipRewards';
import './flip-choices.css';

// In the narrow card, collapse only identical deltas. Never mask a loss by
// averaging it with a different gain. The sheet keeps the individual rows.
function compactChanges(input:Change['changed']){
  let rows=input.map(r=>({key:String(r.key),label:String(r.label),delta:r.delta,unit:r.unit}));
  for(const [name,fields] of [
    ['三攻',['physical','magical','independent']],['物魔攻',['physical','magical']],
    ['力智',['str','int']],['暴击',['physCrit','magCrit']],['全属强',['fire','ice','light','dark']],
  ] as const){
    const group=rows.filter(row=>fields.some(key=>key===row.key));
    if(group.length!==fields.length||!group.every(r=>r.delta===group[0].delta))continue;
    rows=rows.filter(row=>!group.includes(row)||row===group[0]);
    group[0].label=name;
  }
  return rows;
}
function FlipGear({review:r,profile:p}:{review:ItemReview;profile:PlayerCampaignProfile}){
  const {item,current}=r;
  const fit=fitTag(p,item),effect=itemEffect(item);
  const changes=compactChanges(r.changed);
  const visible=[...changes.filter(d=>d.delta<0).slice(0,3),...changes.filter(d=>d.delta>0).slice(0,3)];
  return <>
    <div className="prize-heading">
      <EquipmentIcon id={item.templateId} large/>
      <span>
        <strong data-quality={item.rarity}>{gearLabel(item)}</strong>
        <small>Lv.{item.levelReq} · {gearGrades[item.rarity]} · {itemKind(item)}{fit?' · '+fit:''}</small>
      </span>
    </div>
    <div className="prize-slot">{partName(item)}　{current?
      <>现穿 {current.reinforceLevel?'+'+current.reinforceLevel+' ':''}{gearLabel(current)}</>:'当前为空位'}</div>
    <div className="prize-verdict" data-feel={r.reason||!r.offer?'keep':r.checkTrade?'trade':'up'}>
      {r.summary}{!r.offer?' · 可收入行囊':''}
    </div>
    {!r.reason&&<div className="prize-deltas">{visible.map(c=><span key={c.key} className={c.delta>0?'gear-gain':'gear-loss'}>
      {c.label} {signed(c.delta)}{c.unit}</span>)}
      {changes.length>visible.length && <span>另 {changes.length-visible.length} 项</span>}
    </div>}
    {effect&&<small className="prize-power" title={effect}>{effect}</small>}
  </>;
}

function Seal(){
  return <svg className="reward-seal" viewBox="0 0 160 108" aria-hidden="true">
          <defs>
            <linearGradient id="seal-metal" x2="0" y2="1">
              <stop stopColor="#ffeca8"/><stop offset=".42" stopColor="#dca54f"/>
              <stop offset=".6" stopColor="#965122"/><stop offset="1" stopColor="#f8c35d"/>
            </linearGradient>
          </defs>
          {[1,-1].map(side=><g key={side} transform={side===1?'':'translate(160) scale(-1 1)'}>
            <path d="M53 48Q32 46 8 20L16 41 33 50 14 43 27 58 45 62 29 62Q43 76 60 69Z"
              fill="url(#seal-metal)" stroke="#472720" strokeWidth="2"/>
            <path d="M15 30L46 51M27 51L49 59" fill="none" stroke="#ffe59b"/>
          </g>)}
          <path d="M80 3L121 53 80 104 39 53Z" fill="#422424" stroke="url(#seal-metal)" strokeWidth="3"/>
          <circle cx="80" cy="53" r="34" fill="url(#seal-metal)" stroke="#331921" strokeWidth="2"/>
          <circle cx="80" cy="53" r="27" fill="#411e26" stroke="#ffeda0" strokeWidth="2"/>
          <path d="M80 28L86 46 102 53 86 59 80 78 74 59 58 53 74 46Z" fill="url(#seal-metal)" stroke="#ffe8a1"/>
          <path d="M80 42L86 53 80 65 74 53Z" fill="#dc5825" stroke="#fff3bf"/>
        </svg>;
}

type Props={
  profile:PlayerCampaignProfile;
  world:M1CampaignData;
  core:SimulationConfigData;
  flip:PendingClearSettlement;
  after:ReturnType<typeof previewFlip>;
  skipHeld?:boolean;
  redeem:RedeemFlip;
  onDefer?:()=>void;
  onSelect?:(buy:boolean)=>void;
};

/** Only a successful claim changes the inventory. Preview uses the level after granting EXP. */
export function FlipChoices({profile,world,core,flip,after,skipHeld,redeem,onSelect,onDefer}:Props){
  const [buy,setBuy]=useState(false);
  const [convert,setConvert]=useState(false);
  const [confirm,setConfirm]=useState<WearChoice>();
  const [error,setError]=useState<string>();
  const saving=useContext(SaveState)!=='ready';
  const locked=saving || !!skipHeld;
  const p=after.profile,free=after.freeReview;
  const gold=useMemo(()=>buy?reviewItem(p,flip.bonusGoldCardGear,world,core):null,[p,flip,buy,world,core]);
  const balance=profile.materials.gold+flip.goldGain;
  const price=flip.bonusGoldCardCost;
  const canFree=!convert&&free.offer,canGold=!!gold?.offer;
  const same=free.slot===gold?.slot;
  const chosen=confirm==='both'&&gold?[free,gold]:confirm==='gold'&&gold?[gold]:[free];
  const combined=chosen.length===2?compareOutfits(p,chosen.map(r=>r.item),world,core):chosen[0];
  const reductions=compactChanges(combined.changed.filter(row=>row.delta<0));
  const claim=(wear:WearChoice)=>{
    if(!locked)setError(redeem(flip,{buy,wear,asMaterials:convert}));
  };
  const choose=(value:WearChoice)=>{
    if(locked)return;
    if(buy||free.checkTrade)setConfirm(value);
    else claim(value);
  };
  return <>
    <div className="prize-level">
      <span>{p.level>profile.level?'结算升级　Lv.'+profile.level+' → '+p.level:'结算后 Lv.'+p.level}</span>
      <span>{after.next?after.guide+' · '+stageName(after.next):'已完成全部主线'}</span>
    </div>
    <div className="card-flip-grid prize-grid">
      <div className="flip-card free">
        <div className="prize-top"><b>免费翻牌</b>
          <GearInfoButton compact item={free.item} context="免费翻牌" preview={p}>详细对比 ›</GearInfoButton>
        </div>
        <FlipGear profile={p} review={free}/>
        {after.materials&&<label className="card-salvage">
          <input type="checkbox" checked={convert} disabled={locked}
            onChange={e=>{setConvert(e.target.checked);setError(undefined);}}/>
          改领材料 · {after.materials}{convert?'（不保留免费装备）':''}
        </label>}
      </div>
      <div className="prize-gold">
        <button type="button" aria-pressed={buy} disabled={locked||balance<price}
          className={'flip-card gold'+(buy?' selected':'')}
          onClick={()=>{setBuy(!buy);setError(undefined);onSelect?.(!buy);}}>
          {gold?<><div className="prize-top"><b>已选黄金牌 · 再点取消</b></div>
            <FlipGear profile={p} review={gold}/></>:<>
            <span className="weapon-sub">可选黄金牌 · {num(price)} 金币</span>
            <Seal/><strong>加翻黄金牌</strong>
            <span className="weapon-sub">{balance<price?'还缺 '+num(price-balance)+' 金币':'点击预览，确认领取时扣款'}</span>
          </>}
        </button>
        {gold&&<GearInfoButton compact item={gold.item} context="黄金翻牌" preview={p}>详细对比 ›</GearInfoButton>}
      </div>
    </div>
    {flip.bonusCardDropId&&<div className="prize-extra">额外获得附魔卡　<strong>{world.cardById[flip.bonusCardDropId] && cardName(world.cardById[flip.bonusCardDropId])}</strong></div>}
    <div className="settlement-actions">
      <div className="settlement-total" role="status">
        <strong>{convert?'材料':'免费装备'}{buy?' + 黄金牌':''}</strong>
        <span>{buy&&'支付 '+num(price)+' 金币　'}领取后金币 <b>{num(balance-(buy?price:0))}</b></span>
      </div>
      {locked?<div className="settlement-feedback" role="status">{saving?'正在保存进度…':'松开跳过演出的按键后即可领取。'}</div>:
        error&&<div className="settlement-feedback" role="alert">{error}</div>}
      {canFree&&canGold&&same&&<small className="prize-extra">两张牌都是{partName(free.item)}，只能穿一件，另一件收入行囊。</small>}
      {(canFree||canGold)&&<div className="prize-wear">
        {canFree&&<button type="button" className="tide-btn active" disabled={locked} onClick={()=>choose('free')}>领取并穿戴免费装备</button>}
        {canGold&&<button type="button" className="tide-btn active" disabled={locked} onClick={()=>choose('gold')}>领取并穿戴黄金装备</button>}
        {canFree&&canGold&&!same&&<button type="button" className="tide-btn active" disabled={locked} onClick={()=>choose('both')}>领取并穿戴两件</button>}
      </div>}
      <div className="settlement-buttons">
        <button type="button" className="tide-btn primary" disabled={locked} onClick={()=>claim('none')}>
          {convert?'领取材料并返回城镇':'领取奖励并返回城镇'}
        </button>
        {onDefer&&<button type="button" className="tide-btn" data-gamepad-back disabled={locked}
          title="本次不扣金币。回城后可重新选择翻牌和穿戴方式。" onClick={onDefer}>保留奖励回城</button>}
      </div>
    </div>
    {confirm&&<DecisionDialog close={()=>setConfirm(undefined)} decision={{
      title:'确认领取并穿戴？',confirm:'确认领取并穿戴',cancel:'返回选牌',
      message:<div className="prize-check">
        {chosen.map(r=><div key={r.item.uid}>
          <b>{partName(r.item)}　{gearLabel(r.current??'空位')} → {gearLabel(r.item)}</b>
          {r.crafted&&<p>原件的强化、锻造和附魔不会转移。</p>}
          {r.specialLoss&&r.current&&itemEffect(r.current)&&<p>换下后移除　{itemEffect(r.current)}</p>}
        </div>)}
        {!!reductions.length&&<p className="gear-loss">换后降低　{reductions.map(s=>s.label+' '+signed(s.delta)+s.unit).join(' · ')}</p>}
        <ImpactLines review={combined} verbose/>
        {chosen.some(r=>r.current)&&<p>换下的原件保留打造，放回行囊。</p>}
        {buy&&<p>支付 {num(price)} 金币，领取后剩 {num(balance-price)} 金币。
          {confirm==='free'?'黄金装备收入行囊。':confirm==='gold'?(convert?'免费牌改领材料。':'免费装备收入行囊。'):''}</p>}
      </div>,apply:()=>claim(confirm),
    }}/>}
  </>;
}
