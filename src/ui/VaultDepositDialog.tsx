import { gearName } from '@core/displayNames';
import {useContext,useEffect,useRef,useState} from 'react';
import {previewVaultDeposit} from '@core/gearRecycle';
import {gearSlot,type OwnedGearInstance,type PlayerCampaignProfile} from '@core/index';
import {slotLabel} from './GearPanels';
import {SaveState} from './SaveState';
import {EquipmentIcon,gearGrades,gearLabel} from './WorldArtUI';

export function VaultDepositDialog({profile,vault,scope,close,deposit}:{
  profile:PlayerCampaignProfile;
  vault:readonly OwnedGearInstance[];
  scope:ReadonlySet<string>;
  close:()=>void;
  deposit:(uids:string[])=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const saving=useContext(SaveState);
  useEffect(()=>{if(saving==='failed'||saving==='closing')close();},[saving,close]);
  const [kept,setKept]=useState(new Set<string>());
  const {visible,storedCount,protectedCount,extraCount}=previewVaultDeposit(profile,vault,scope);
  const selected=visible.filter(g=>!kept.has(g.uid));
  const allChecked=selected.length===visible.length;
  useEffect(()=>{
    const modal=dialog.current!;
    modal.showModal();
    return ()=>modal.close();
  },[]);
  return <dialog ref={dialog} className="save-blocker recycle-dialog" aria-label="批量存新款" onCancel={close}>
    <div className="pause-card recycle-preview">
      <header><h2>批量存新款</h2><button className="tide-btn" data-gamepad-back onClick={close}>返回行囊</button></header>
      <div className="recycle-scope">筛选结果 {scope.size} 件
        <span>金库已有 {storedCount} 件 · 同款跳过 {extraCount} 件 · 保护 {protectedCount} 件</span>
      </div>
      <div className="vault-explain">只存金库没有的款式，每款一件。单件也会移入共享金库，取消勾选可留在行囊。
        <br/>跳过已打造、登记换装、配装保留和荣誉装备。存入后可由其他角色取回。</div>
      <div className="recycle-select">选中 {selected.length} / {visible.length} 款
        <button className="tide-btn" disabled={!visible.length}
          onClick={()=>setKept(new Set(allChecked?visible.map(g=>g.uid):[]))}>
          {allChecked?'取消全选':'全选当前列表'}
        </button>
      </div>
      <div className="recycle-list">
        {!visible.length && <div className="bag-empty" role="status">没有可批量存入的新款。金库已有的同款和受保护装备已跳过。</div>}
        {visible.map(item=><label className="recycle-item" key={item.uid} data-kept={kept.has(item.uid)}>
          <input type="checkbox" aria-label={'存入 '+gearName(item)} checked={!kept.has(item.uid)} onChange={e=>{
            const next=new Set(kept);
            if(e.target.checked)next.delete(item.uid);
            else next.add(item.uid);
            setKept(next);
          }}/>
          <EquipmentIcon id={item.templateId}/>
          <strong data-quality={item.rarity}>{gearLabel(item)}</strong>
          <span>Lv.{item.levelReq} · {slotLabel(gearSlot(item))}</span>
          <b data-quality={item.rarity}>{gearGrades[item.rarity]}</b>
        </label>)}
      </div>
      <footer><span>已存装备不会被替换</span>
        <button className="tide-btn primary" disabled={!selected.length || saving!=='ready'}
          onClick={()=>deposit(selected.map(g=>g.uid))}>确认存入 {selected.length} 款</button>
      </footer>
    </div>
  </dialog>;
}
