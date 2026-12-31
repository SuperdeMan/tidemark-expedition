import { gearName, cardName, stageName, monsterName } from '@core/displayNames';
import {useState,useEffect,useRef} from 'react';
import {applyMonsterCardEnchant,COMBAT_TWELVE_SLOTS,EXTENDED_SLOT_LABELS_CN,gearSlot,
  type ExtendedGearSlot,type M1CampaignData,type PlayerCampaignProfile} from '@core/index';
import {canEnchant} from '@core/enchanting';
import {wornAt} from '@core/gearReview';
import {EquipmentIcon,gearLabel} from './WorldArtUI';
import {enchantDescription} from './workshopText';

const label=(slot:ExtendedGearSlot)=>EXTENDED_SLOT_LABELS_CN[slot].split(' ')[0];
export function EnchantStation({profile:p,world,level,changed,slot,uid,onSelect,focus,locate}:{
  locate:(id:string)=>void;
  slot:ExtendedGearSlot;uid:string;onSelect:(slot:ExtendedGearSlot,uid?:string)=>void;focus:boolean;
  profile:PlayerCampaignProfile;world:M1CampaignData;level:number;changed:(message:string)=>void;
}){
  const station=useRef<HTMLElement>(null);
  useEffect(()=>{if(focus)station.current?.scrollIntoView({block:'nearest'});},[focus]);
  const [pending,setPending]=useState('');
  const worn=wornAt(p,slot);
  const inBag=p.inventory.filter(g=>gearSlot(g)===slot);
  const target=uid?inBag.find(g=>g.uid===uid):worn;
  const current=target?.enchantCardId?world.cardById[target.enchantCardId]:null;
  const applicable=target?world.monsterCards.filter(card=>canEnchant(target,card)):[];
  const owned=applicable.filter(c=>p.ownedCards[c.id]>0);
  const select=(s:ExtendedGearSlot)=>{onSelect(s);setPending('');};
  const weapon=slot==='weapon';
  return <section ref={station} data-town-section="enchant" className="enchant-station" aria-label="按部位附魔">
    <div className="section-label"><span>怪物卡片附魔</span><span>附魔祭坛 Lv.{level}</span></div>
    <div className="enchant-slots" role="group" aria-label="附魔部位">
      {COMBAT_TWELVE_SLOTS.map(s=>{
        const item=wornAt(p,s);
        return <button key={s} className="tide-btn" aria-pressed={slot===s} onClick={()=>select(s)}
          title={item?gearName(item):'未穿戴，可选行囊原件'}>{label(s)}{item?.enchantCardId?' ✓':''}</button>;
      })}
    </div>
    <select className="tide-select" aria-label="附魔目标装备" value={uid} onChange={e=>{onSelect(slot,e.target.value);setPending('');}}>
      <option value="">已穿戴 · {worn?gearLabel(worn):'空位'}</option>
      {inBag.map((g,i)=><option value={g.uid} key={g.uid}>行囊 {i+1} · +{g.reinforceLevel} {gearLabel(g)} · Lv.{g.levelReq}
        {g.enchantCardId?' · '+(world.cardById[g.enchantCardId]?cardName(world.cardById[g.enchantCardId]).split(' (')[0]:'已附魔'):''}</option>)}
    </select>
    {target?<><div className="enchant-target">
      <EquipmentIcon id={target.templateId} reinforceLevel={target.reinforceLevel}/>
      <div><b data-quality={target.rarity}>{uid?'行囊':'穿戴'} · {label(slot)} · +{target.reinforceLevel} {gearLabel(target)}</b>
        <small>{current?'当前附魔 · '+cardName(current).split(' (')[0]+'　'+enchantDescription(current,level,weapon):'尚未附魔'}</small></div>
    </div>
    {current && <p>替换会消耗新卡，原卡不返还。再次点击确认覆盖。
      {pending && <button type="button" className="tide-btn" onClick={()=>setPending('')}>取消替换</button>}</p>}
    {!weapon && slot!=='top' && <p>附魔只作用于选中的这件装备，穿戴后生效。属性攻击仅主武器可获得。</p>}
    <div className="enchant-cards">{owned.map(card=>{
      const same=target.enchantCardId===card.id;
      const key=JSON.stringify([target.uid,target.enchantCardId,card.id]);
      const confirm=key===pending;
      return <button key={card.id} className={'tide-btn '+(confirm?'primary':'active')} disabled={same}
        onClick={()=>{
          if(target.enchantCardId && !confirm){setPending(key);return;}
          const result=applyMonsterCardEnchant(p,target,card);
          setPending('');
          if(result.success)changed('已附魔 '+label(slot)+' · '+gearName(target)+' · '+cardName(card).split(' (')[0]);
        }}>
        {same?'已附魔':confirm?'确认覆盖':'附魔'} {cardName(card).split(' (')[0]} ×{p.ownedCards[card.id]}
        <small>{enchantDescription(card,level,weapon)}</small>
      </button>;
    })}</div>
    {!owned.length && <p>没有适用卡片。击败对应首领可获得下列卡片。</p>}
    <details className="enchant-sources" open={!owned.length}><summary>适用卡片与来源 · {applicable.length}</summary>
      {applicable.map(card=>{
        const stage=world.dungeons.find(d=>(d.v30?.bossId??d.bossId)===card.sourceBossId)??world.dungeons.find(d=>d.rooms.some(r=>r.spawns.some(s=>s.split(':')[0]===card.sourceBossId)));
        return <p key={card.id}>{cardName(card).split(' (')[0]} · {stage?stageName(stage):world.monsterById[card.sourceBossId] && monsterName(world.monsterById[card.sourceBossId])} · {enchantDescription(card,level,weapon)}{stage && <button className="tide-btn" onClick={()=>locate(stage.id)}>定位关卡</button>}</p>;
      })}
    </details></>:<p>此部位未穿戴装备。{inBag.length?'可在上方选择行囊中的具体装备。':'获得装备后即可附魔。'}</p>}
  </section>;
}
