import { JOB_LABELS_CN } from './jobNames';
import { caption, gearName, displayText } from '@core/displayNames';
import { useState } from 'react';
import { DEATH_TOWER_MAX_FLOOR, getDeathTowerFloorMeta } from '@core/deathTower';
import { DESPAIR_TOWER_MAX_FLOOR, getDespairTowerFloorMeta } from '@core/despairTower';
import { ILLUSION_TOWER_MAX_FLOOR, getIllusionTowerFloorMeta } from '@core/illusionTower';
import { duelPlanFor, planDescription } from '@core/encounterPatterns';
import { isSelectorWeapon } from '@core/gearSources';
import { weaponTypeName } from '@core/relics';
import {itemEffect} from './gearPresentation';
import {GearInfoButton} from './GearBook';
import { fitsJobWeapon, openEpic85WeaponSelectorBox, type M1CampaignData, type PlayerCampaignProfile } from '@core/index';
import { artURL } from '@render/worldLooks';
import { EquipmentIcon } from './WorldArtUI';
import type { Decision } from './DecisionDialog';

const floors = {
  death: {title:caption("暮钟塔"), max:DEATH_TOWER_MAX_FLOOR, stops:[10,20,30,40,45], art:'death_tower',
    help:'禁用外部药水。从首层开始时无色为 0。选择祝福续爬时补充 4 个无色，原战斗加成保留 75%。通过第 30 层可取得一觉凭证。'},
  despair: {title:caption("绝境高塔"), max:DESPAIR_TOWER_MAX_FLOOR, stops:[10,30,50,70,90,100], art:'despair_spire',
    help:caption("可直达指定关卡。第 100 层的寂锋每 15 秒切换剑式。首次击败他可获得 85 级史诗武器自选盒和 10 枚红豆，并取得真觉凭证。")},
  illusion: {title:caption("迷梦塔"), max:ILLUSION_TOWER_MAX_FLOOR, stops:[5,10,15,20,25], art:'death_tower',
    help:'攀塔领取经验、金币和炉岩炭。每 5 层有更多炉岩炭，可直达第 25 层挑战顶层使徒。'},
};
type Tower=keyof typeof floors;
function intel(tower:Tower,floor:number) {
  const opponent=(title:string)=>displayText('challenge/'+tower+'Tower.'+floor+'/name',title)
    .replace(/^[^·]*第\d+层 · /,'');
  if(tower==='despair'){
    const m=getDespairTowerFloorMeta(floor);
    return {name:opponent(m.title).replace(/\s*[(（]F\d+[)）]$/,''),level:m.recommendedLv,gold:m.goldReward,tip:planDescription(duelPlanFor(floor,true),m.archetypeNote),
      loot:'绝望印章 ×'+m.despairSeals+'　深渊票 ×'+m.hellInvitations};
  }
  if(tower==='illusion'){
    const m=getIllusionTowerFloorMeta(floor);
    return {name:opponent(m.title).replace('迷妄幻影 · ',''),level:m.recommendedLv,gold:m.goldReward,tip:m.isMilestone?'里程碑 · 本层有额外炉岩炭':'击败本层守卫即可继续。',
      loot:'经验 '+m.expReward.toLocaleString()+'　炉岩炭 ×'+m.coalsReward};
  }
  const m=getDeathTowerFloorMeta(floor);
  return {name:opponent(m.title),level:m.recommendedLv,gold:m.goldReward,tip:m.milestoneNote??'击败本层的全部守卫后选择祝福，继续攀塔。',
    loot:'深渊票 ×'+m.hellInvitations+'　强烈的气息 ×'+m.powerfulEnergies};
}

export function TowerHall({tower,profile:p,world,start,changed,ask,openBag}:{
  tower:Tower;profile:PlayerCampaignProfile;world:M1CampaignData;start:(floor:number)=>void;
  changed:(message:string)=>void;ask:(choice:Decision)=>void;openBag:()=>void;
}) {
  const {title,max,stops,art,help}=floors[tower];
  const highest=(tower==='death'?p.towerHighestFloor:tower==='illusion'?p.illusionTowerHighestFloor:p.despairTowerHighestFloor)??0;
  const active=tower==='death'?p.towerActiveFloor:tower==='despair'?p.despairTowerActiveFloor:highest+1;
  const resume=Math.min(max,Math.max(1,active??1));
  const [selection,setSelection]=useState<number>();
  const floor=selection??resume;
  const canEnter=(n:number)=>n<=highest+1 || n===resume || (tower==='despair' && stops.includes(n)) || (tower==='illusion' && n===max);
  const info=intel(tower,floor);
  const boxes=p.epic85WeaponSelectorBoxes??0;
  const weapons=boxes>0 && tower==='despair'?world.gearPool.filter(isSelectorWeapon):[];
  const job=JOB_LABELS_CN[p.jobId];
  const preferred=weapons.find(g=>g.weaponSubType===job.allowedWeapons[0] && g.id.startsWith('m4_savior_'));
  const [choice,setChoice]=useState('');
  const [won,setWon]=useState('');
  const selected=weapons.find(g=>g.id===choice)??preferred??weapons.find(g=>fitsJobWeapon(p.jobId,g))??weapons[0];
  const other=selected && !fitsJobWeapon(p.jobId,selected);
  return <div className="tower-hall" data-town-section={tower==='death'?undefined:tower}>
    <section className="section-card tower-preview" aria-label={title+'挑战'}>
      <div className="tower-banner" style={{backgroundImage:'linear-gradient(90deg,#110f17f5,#16141b96 48%,#0f0e1630),url('+artURL('thumbs',art)+')'}}>
        <small>{caption("灰谷　·　不限次数")}</small>
        <h2>{title}</h2>
        <span>最高纪录　{highest} / {max} 层</span>
        <div><i style={{width:100*highest/max+'%'}}/></div>
      </div>
      <p className="task-note">{help}</p>
      <div className="section-label"><span>第 {floor} 层</span><span>推荐 Lv.{info.level}</span></div>
      <strong>{info.name}</strong>
      <p className="task-note">{info.tip}</p>
      <span className="task-gain">金币 {info.gold.toLocaleString()}　{info.loot}</span>
      <div className="btn-row">
        {canEnter(floor) && <button className="tide-btn primary" onClick={()=>start(floor)}>
          {floor===resume&&resume>1&&highest<max?'从第 '+floor+' 层继续挑战':'挑战第 '+floor+' 层'}
        </button>}
        {floor!==resume && <button className="tide-btn active" onClick={()=>setSelection(undefined)}>定位进度 · 第 {resume} 层</button>}
        {floor===resume&&floor>1 && <button className="tide-btn" onClick={()=>start(1)}>从第 1 层重新挑战</button>}
      </div>
      {!canEnter(floor) && <p className="task-lack">请从第 {resume} 层继续，先通过第 {floor-1} 层。</p>}
    </section>
    <section className="section-card tower-route" aria-label="攀塔路线">
      <div className="section-label">关键楼层<span>选择楼层查看情报</span></div>
      {stops.map(n=><button className="tower-stop" key={n} aria-pressed={n===floor} onClick={()=>setSelection(n)}>
        <b>{n} 层</b><span>{intel(tower,n).name}</span><small>{n===resume?'当前进度':canEnter(n)?'可挑战':'未到达'}</small>
      </button>)}
      <label>其他可进入楼层<select className="tide-select" aria-label="选择挑战楼层" value={canEnter(floor)?floor:''}
        onChange={e=>setSelection(Number(e.target.value))}>
        {!canEnter(floor) && <option value="" disabled>选择楼层</option>}
        {Array.from({length:max},(_,i)=>i+1).filter(canEnter).map(n=>
          <option key={n} value={n}>第 {n} 层 · {intel(tower,n).name}</option>)}
      </select></label>
    </section>
    {(selected||won) && <section className="section-card selector-box" aria-label={caption("绝境高塔奖励")}>
      {selected && <>
        <div className="section-label">85 级史诗武器自选盒 ×{boxes}<span>开启后放入行囊</span></div>
        <div className="btn-row">
          <EquipmentIcon id={selected.id}/>
          <select className="tide-select" aria-label="自选 85 级史诗武器" value={selected.id} onChange={e=>setChoice(e.target.value)}>
            {[true,false].map(fits=><optgroup key={String(fits)} label={fits?'本职业可穿戴':'其他职业'}>
              {weapons.filter(w=>fitsJobWeapon(p.jobId,w)===fits)
                .sort((a,b)=>job.allowedWeapons.indexOf(a.weaponSubType!)-job.allowedWeapons.indexOf(b.weaponSubType!))
                .map(w=><option key={w.id} value={w.id}>{weaponTypeName(w.weaponSubType!)} · {gearName(w)}</option>)}
            </optgroup>)}
          </select>
          <button className="tide-btn primary" onClick={()=>ask({title:'领取「'+gearName(selected)+'」？',confirm:'消耗 1 个礼盒',danger:!!other,
            message:(other?'当前职业不能使用这把武器。':'')+'领取后不可重新选择。'+itemEffect(selected),
            apply:()=>{const result=openEpic85WeaponSelectorBox(p,selected.id,world.gearPool);
              if(result.success){setWon(gearName(selected));changed('已领取「'+gearName(selected)+'」');}else changed(result.reason??'无法领取');}
          })}>开启自选武器</button>
        </div>
        <p className="task-note">{other && <strong className="task-lack">当前职业不可使用　</strong>}{itemEffect(selected)}{' '}
          <GearInfoButton compact item={selected} context={caption("绝境高塔自选")}>查看属性与换装变化 ›</GearInfoButton>
        </p>
      </>}
      {won && <button className="tide-btn" onClick={openBag}>已领取「{won}」 · 查看行囊</button>}
    </section>}
  </div>;
}
