import { gearName } from '@core/displayNames';
import { useContext, useEffect, useRef, useState } from 'react';
import { disassembleGear, gearSlot, type GearRarity, type OwnedGearInstance, type PlayerCampaignProfile } from '@core/index';
import { gearFlags, previewDisassembly, type BatchSelection } from '@core/gearRecycle';
import type { ActionSoundEvent } from '@render/actionSounds';
import { slotLabel } from './GearPanels';
import { SaveState } from './SaveState';
import { EquipmentIcon, gearGrades, gearLabel, gearRarities } from './WorldArtUI';

function toggled<Value>(values: ReadonlySet<Value>, value: Value) {
  const next=new Set(values);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

export function DisassemblyDialog({profile,request,vault,close,done}:{
  vault:readonly OwnedGearInstance[];
  profile:PlayerCampaignProfile; request:string | BatchSelection;
  close:()=>void; done:(message:string, actionSound?: ActionSoundEvent)=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const saving=useContext(SaveState);
  useEffect(()=>{if(saving==='failed'||saving==='closing')close();},[saving,close]);
  const [target,setTarget]=useState(request);
  const batch=typeof target==='string' ? null : target;
  const {visible,selected,protectedCount,retainedCount,totals,valid,counts}=previewDisassembly(profile,target,vault);
  const allChecked=selected.length===visible.length;
  useEffect(()=>{
    const modal=dialog.current!;
    modal.showModal();
    return ()=>modal.close();
  },[]);

  function toggleAll() {
    if (!batch) return;
    const kept=new Set(batch.kept);
    for (const item of visible) {
      if (allChecked) kept.add(item.uid);
      else kept.delete(item.uid);
    }
    setTarget({...batch,kept});
  }
  function confirm() {
    if (saving !== 'ready' || !selected.length || !valid) return;
    // A stale confirmation must not dismantle a newly protected or last copy.
    const now=previewDisassembly(profile,target,vault).selected;
    if(now.length!==selected.length || now.some((item,i)=>item.uid!==selected[i].uid)){
      close();
      return;
    }
    for (const item of selected) disassembleGear(profile,item.uid);
    done(
      '已分解 '+selected.length+' 件装备，获得无色 '+totals.colorlessCubes+'、炉岩炭 '+totals.furnaceCoals,
      { kind: 'disassemble', count: selected.length }
    );
  }

  return <dialog ref={dialog} className="save-blocker recycle-dialog" aria-label="分解预览" onCancel={close}>
    <div className="pause-card recycle-preview">
      <header><h2>{batch?.duplicatesOnly?'分解多余装备':batch?'批量分解':'分解预览'}</h2>
        <button className="tide-btn" data-gamepad-back onClick={close}>保留装备</button>
      </header>
      {batch && <>
        <div className="recycle-scope">
          背包筛选结果 {batch.scope.size} 件 · 已保护 {protectedCount} 件
          <span>跳过强化、锻造、附魔、副武器登记、换装登记、保存的配装和荣誉装备</span>
        </div>
        <div className="recycle-mode">
          <label><input type="checkbox" checked={!!batch.duplicatesOnly} disabled={typeof request!=='string' && request.duplicatesOnly}
            onChange={e=>setTarget({...batch,duplicatesOnly:e.target.checked})}/> 只分解多余</label>
          <span>{batch.duplicatesOnly?batch.countVault?'已计入金库，行囊中的最后一件同款也可分解。':
            `只算行囊，每款至少留一件。${retainedCount?'本次另留 '+retainedCount+' 件。':''}`:
            '按勾选分解，可能包含仅有的一件。'}</span>
        </div>
        <div className="recycle-range">
          <b>装备等级</b>
          <input className="tide-select" type="number" min={1} max={85} placeholder="1" aria-label="分解等级下限"
            value={batch.min} onChange={event=>setTarget({...batch,min:event.target.value})}/>
          至
          <input className="tide-select" type="number" min={1} max={85} placeholder="85" aria-label="分解等级上限"
            value={batch.max} onChange={event=>setTarget({...batch,max:event.target.value})}/>
          <span>在本次筛选结果内选择</span>
        </div>
        <div className="recycle-grades" role="group" aria-label="分解品级，可多选">
          {gearRarities.map(grade=>
            <label key={grade} data-quality={grade} data-checked={batch.grades.has(grade)}>
              <input type="checkbox" aria-label={gearGrades[grade]} checked={batch.grades.has(grade)}
                onChange={()=>setTarget({...batch,grades:toggled<GearRarity>(batch.grades,grade)})}/>
              {gearGrades[grade]} <small>{counts.get(grade) ?? 0}</small>
            </label>)}
        </div>
        <div className="recycle-select">
          <span>已勾选 <b>{selected.length} / {visible.length}</b> 件 · 取消勾选即可保留</span>
          <button className="tide-btn" disabled={!visible.length} onClick={toggleAll}>{allChecked?'取消全选':'全选当前列表'}</button>
        </div>
      </>}
      <div className="recycle-list">
        {!visible.length && <div className="bag-empty" role="status">
          {!valid ? '等级需为 1 至 85 的整数，且下限不能高于上限。' :
            !counts.size ? batch?.duplicatesOnly?'没有可安全分解的多余装备。':'此范围内没有可分解的装备。' : '所选品级没有可分解的装备，请勾选其他品级。'}
        </div>}
        {visible.map(item=><label className="recycle-item" key={item.uid} data-kept={batch?.kept.has(item.uid)}>
          {batch && <input type="checkbox" aria-label={'分解 '+gearName(item)} checked={!batch.kept.has(item.uid)}
            onChange={()=>setTarget({...batch,kept:toggled(batch.kept,item.uid)})}/>}
          <EquipmentIcon id={item.templateId} reinforceLevel={item.reinforceLevel}/>
          <strong data-quality={item.rarity}>{gearLabel(item)}</strong>
          <span>{gearFlags(profile,item)}</span>
          <span>Lv.{item.levelReq} · {slotLabel(gearSlot(item))}</span>
          <b data-quality={item.rarity}>{gearGrades[item.rarity]}</b>
        </label>)}
      </div>
      {!batch && selected.some(g=>gearFlags(profile,g).includes('配装保留')) &&
        <p className="gear-limit">这件装备保存在配装方案中。分解后，相关方案缺件，无法直接切换。</p>}
      <footer>
        <div className="recycle-yield" role="status">
          <div>无色 +{totals.colorlessCubes}　有色 +{totals.coloredCubes}　炉岩炭 +{totals.furnaceCoals}</div>
          <div>稀有灵魂 +{totals.rareSouls}　神器灵魂 +{totals.uniqueSouls}</div>
        </div>
        <button className="tide-btn primary" disabled={!selected.length || !valid} onClick={confirm}>
          确认分解{batch && ' '+selected.length+' 件'}
        </button>
      </footer>
    </div>
  </dialog>;
}
