import { gearName, gearDescription } from '@core/displayNames';
import { JOB_LABELS_CN } from './jobNames';
import {GearInfoButton} from './GearBook';
import { useContext, useState } from 'react';
import { craftableGear, harborPrice, orderHarborGear } from '@core/harborWorkshop';
import { COMBAT_TWELVE_SLOTS, EXTENDED_SLOT_LABELS_CN, type PlayerCampaignProfile } from '@core/progression';
import { gearSlot } from '@core/expeditionGear';
import type { WeaponDefinition } from '@core/types';
import { EquipmentIcon, gearGrades } from './WorldArtUI';
import { WORKSHOP_DISPLAY_NAME } from './surfaceNames';
import { gearNameMatches, weaponSearchKey } from './weaponReference';
import { SaveState } from './SaveState';

interface Props {
  profile: PlayerCampaignProfile;
  catalog: WeaponDefinition[];
  onOrder: (message: string) => void;
  openBag:()=>void;
  target?:string;
}

export function HarborWorkshop({ profile, catalog, onOrder, target, openBag }: Props) {
  const [selected, setSelected] = useState(target ?? profile.trackedGearId ?? '');
  const [query,setQuery]=useState('');
  const [slot,setSlot]=useState('all');
  const [ready,setReady]=useState(false);
  const [made,setMade]=useState('');
  const saving=useContext(SaveState)!=='ready';
  const allowed = JOB_LABELS_CN[profile.jobId].allowedWeapons;
  const gold=profile.materials.gold;
  const stock = craftableGear.filter(g => !g.weaponSubType || allowed.includes(g.weaponSubType));
  const slots=COMBAT_TWELVE_SLOTS.filter(s=>stock.some(g=>gearSlot(g)===s));
  const available=(item:typeof stock[number])=>item.levelReq<=profile.level && harborPrice(item)<=gold;
  const search=weaponSearchKey(query);
  const choices=stock.filter(item=>(slot==='all'||gearSlot(item)===slot) && (!ready||available(item)) && (!search||gearNameMatches(item,search)))
    .sort((a,b)=>Number(available(b))-Number(available(a)) || (available(a)?b.levelReq-a.levelReq:a.levelReq-b.levelReq));
  const starter=!profile.equipped.weapon ? choices.find(g=>g.slot==='weapon'&&g.rarity==='common'&&available(g)) : undefined;
  const item=choices.find(g=>g.id===selected) ?? starter ?? choices[0];
  const type = item?.weaponSubType ? catalog.find(w => w.weaponSubType === item.weaponSubType)?.weaponSubTypeCn
    : item ? EXTENDED_SLOT_LABELS_CN[gearSlot(item)].split(' ')[0]:'';
  const price=item?harborPrice(item):0;
  const count=profile.inventory.filter(g=>g.templateId===item?.id).length;
  return <section className="section-card harbor-workshop" aria-label={WORKSHOP_DISPLAY_NAME}>
    <div className="section-label"><span>{WORKSHOP_DISPLAY_NAME} · 本职可用</span><span>金币 {gold.toLocaleString()}</span></div>
    <div className="task-columns">
      <div>
        <div className="btn-row">
          <input type="search" className="tide-select" aria-label="查找可制作装备" placeholder="输入装备名或武器类型"
            value={query} onChange={e=>setQuery(e.target.value)}/>
          <select className="tide-select" aria-label="选择制作部位" value={slot} onChange={e=>setSlot(e.target.value)}>
            <option value="all">全部部位</option>
            {slots.map(s=><option key={s} value={s}>{EXTENDED_SLOT_LABELS_CN[s].split(' ')[0]}</option>)}
          </select>
          <label><input type="checkbox" checked={ready} onChange={e=>setReady(e.target.checked)}/>只看可制作</label>
        </div>
        {target && !stock.some(g=>g.id===target) && <p className="task-lack">追踪的装备不适合当前职业，已显示本职业可用的装备。</p>}
        {!!choices.length && <label>选择装备
          <select aria-label="选择装备" value={item.id} onChange={e=>setSelected(e.target.value)}>
            {choices.map(g=><option key={g.id} value={g.id}>Lv.{g.levelReq}　{gearName(g)}</option>)}
          </select>
        </label>}
        <div className="recipe-list" role="group" aria-label="装备配方">
          {choices.map(g=><button className="recipe" type="button" key={g.id} aria-pressed={item.id===g.id} onClick={()=>setSelected(g.id)}>
            <EquipmentIcon id={g.id}/>
            <span data-quality={g.rarity}>{gearName(g)}<small>{gearGrades[g.rarity]} · Lv.{g.levelReq}</small></span>
            <span>{harborPrice(g).toLocaleString()} 金币<small>{available(g)?'可制作':g.levelReq>profile.level?'等级不足':'金币不足'}</small></span>
          </button>)}
        </div>
        {!choices.length && <div className="empty-path"><p>没有符合条件的配方。</p>
          <button type="button" className="tide-btn" onClick={()=>{setQuery('');setSlot('all');setReady(false);}}>查看全部配方</button></div>}
      </div>
      <div>
        {item && <>
          <div className="forge-item-box">
            <EquipmentIcon id={item.id} large/>
            <strong data-quality={item.rarity}>{gearName(item)}</strong>
            <p className="task-note">{gearGrades[item.rarity]} · {type} · Lv.{item.levelReq}　行囊已有 {count} 件</p>
            <p className="task-note">{[[item.physAtk,'物攻'],[item.magAtk,'魔攻'],[item.indepAtk,'独立'],[item.hpBonus,'生命']].filter(([n])=>n).map(([n,label])=>label+' +'+n).join('　')}</p>
            <div className="weapon-effect">{gearDescription(item)}</div>
            <GearInfoButton compact item={item} context="制作预览">查看装备详情与换装变化 ›</GearInfoButton>
          </div>
          <p className="task-note">{gold<price?'还缺 '+(price-gold).toLocaleString()+' 金币。':'制作后剩余 '+(gold-price).toLocaleString()+' 金币。'}制成品会放入行囊。</p>
          <button type="button" className="tide-btn primary" disabled={saving||!available(item)}
            onClick={()=>{
              const result=orderHarborGear(profile,item.id);
              if(result.success){
                setMade(gearName(item));
                setSelected(item.id);
                // A purchase must not silently switch the active recipe when gold runs out.
                setReady(false);
              }
              onOrder(result.reason);
            }}>
            {profile.level<item.levelReq?'Lv.'+item.levelReq+' 可制作':'制作 · '+price+' 金币'}
          </button>
        </>}
        {made && <p className="task-gain" role="status">已制作「{made}」</p>}
        <button className="tide-btn" type="button" onClick={openBag}>查看行囊</button>
      </div>
    </div>
  </section>;
}
