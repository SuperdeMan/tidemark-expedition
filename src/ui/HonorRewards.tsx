import { gearName, gearDescription } from '@core/displayNames';
import {useEffect,useRef} from 'react';
import {claimAvailableHonors,equipGearToExtendedSlot,gearSlot,honorGear,honorAvailable,EXTENDED_SLOT_LABELS_CN,
  type ExtendedGearSlot,type M1CampaignData,type OwnedGearInstance,type PlayerCampaignProfile} from '@core/index';
import {EquipmentIcon} from './WorldArtUI';

export function HonorRewards({profile:p,vault,world,close,changed,go,withdraw,focus}:{
  profile:PlayerCampaignProfile;vault:readonly OwnedGearInstance[];world:M1CampaignData;
  close:()=>void;changed:(message:string)=>void;go:(id:string)=>void;withdraw:(uid:string)=>void;focus?:ExtendedGearSlot;
}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const modal=ref.current!;modal.showModal();return ()=>modal.close();},[]);
  const ready=honorGear.filter(g=>honorAvailable(p,g));
  function claim(id?:string){
    const {claimed,equipped}=claimAvailableHonors(p,id);
    if(!claimed)return;
    close();
    changed('领取 '+claimed+' 件荣誉外观 · 穿戴 '+equipped+' 件'+(claimed>equipped?' · 其余放入行囊':''));
  }
  return <dialog ref={ref} className="save-blocker recycle-dialog" aria-label="荣誉外观领取" onCancel={close}>
    <div className="pause-card recycle-preview honors-panel">
      <header><h2>旅程纪念 · 荣誉外观</h2><button type="button" data-gamepad-back className="tide-btn" onClick={close}>返回背包</button></header>
      <div>每个角色每款限领一次。领取时只填空位，已穿戴的外观不会被替换。</div>
      <div className="honors-list">
        {honorGear.map(g=>{
          if(g.dropSource?.kind!=='honor')return null;
          const slot=gearSlot(g),stage=world.dungeonById[g.dropSource.dungeonId];
          const worn=p.extendedEquipped?.[slot],bag=p.inventory.find(i=>i.templateId===g.id);
          const stored=vault.find(i=>i.templateId===g.id),available=honorAvailable(p,g);
          const cleared=p.clearedDungeons.includes(stage.id);
          return <div className="honors-item" data-focus={slot===focus} key={slot}>
            <EquipmentIcon id={g.id} large/>
            <div><strong>{EXTENDED_SLOT_LABELS_CN[slot]} · {gearName(g)}</strong>
            <small style={{color:'#ffda8c'}}>{gearDescription(g)}</small>
            <small>Lv.{g.levelReq} {p.level>=g.levelReq?'✓':'未达到'}　{stage.name} {cleared?'✓':'未通关'}</small></div>
            {available?<button type="button" className="tide-btn active" onClick={()=>claim(g.id)}>{worn?'领取至行囊':'领取并穿戴'}</button>:
              worn?.templateId===g.id?<b>已穿戴</b>:bag?<button className="tide-btn" onClick={()=>{
                const result=equipGearToExtendedSlot(p,bag.uid);
                if(result.success){close();changed('已穿戴 '+gearName(g));}
              }}>从行囊穿戴</button>:stored?<button className="tide-btn" onClick={()=>{close();withdraw(stored.uid);}}>从金库取回</button>:
              p.worldMilestones.includes(g.id)?<small>已领取 · 查看其他角色</small>:
              <button type="button" className="tide-btn" onClick={()=>{close();go(stage.id);}}>{cleared?'需 Lv.'+g.levelReq:'定位关卡'}</button>}
          </div>;
        })}
      </div>
      <footer><span>穿戴生效 · 决斗场不计加成</span>
        <button type="button" className="tide-btn primary" disabled={!ready.length} onClick={()=>claim()}>
          {ready.length?'全部领取并填空位 · '+ready.length:'暂无可领取外观'}
        </button>
      </footer>
    </div>
  </dialog>;
}
