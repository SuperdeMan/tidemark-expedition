import { JOB_LABELS_CN } from './jobNames';
import { caption } from '@core/displayNames';
import {useEffect,useMemo,useRef,useState} from 'react';
import {projectCrystalContract,resolveCrystalContractMode,type CrystalContractMode} from '@core/crystalContract';
import {runWeaponTrial,trialSeeds,weaponRotation,type WeaponTrialMode,type WeaponTrialResult} from '@core/weaponTrial';
import {isSaviorWeapon,instantiateGear,upgradedGear,type GearTemplate,type OwnedGearInstance as Item,type PlayerCampaignProfile} from '@core/progression';
import type {SimulationConfigData} from '@core/simulation';
import type {M1CampaignData} from '@core/m1Data';
import {outfitStats,projectOutfit,weaponTracks} from '@core/gearInsights';
import {MenuLayer} from './MenuLayer';
import {MenuIcon} from './MenuIcon';
import {EquipmentIcon,gearLabel} from './WorldArtUI';
import {itemEffect,num,signed} from './gearPresentation';
import {slotEffect} from './GearChanges';
import {trialContractHint} from './gearUpgrade';
import type {Destination} from './townDirectory';
import './upgrade-trial.css';

export interface LastTrial {contract:CrystalContractMode;scenario:string;relative:string;loss:boolean}
interface TrialProps {
  core:SimulationConfigData;world:M1CampaignData;profile:PlayerCampaignProfile;clubBonus:number;
  from:GearTemplate;to:GearTemplate;peer:GearTemplate;original?:Item;
  close:(result?:LastTrial)=>void;visit:(to:Destination)=>void;
}
type Reading={damage:number;hits:number;released:number;activeHits:number;range:number[]};
type Row={item:Item;label:string;code:string};
const modes=[['cycle','常规连段 · 15 秒'],['burst','满血爆发 · 15 秒'],['sustain','持续输出 · 30 秒']] as const;
const ratio=(a:number,b:number)=>b?signed(Number((100*(a/b-1)).toFixed(1)))+'%':'—';
const avg=(list:number[])=>list.reduce((a,b)=>a+b,0)/list.length;
function summarize(list:WeaponTrialResult[]):Reading{
  const values=list.map(r=>r.value);
  return {damage:Math.round(avg(values)),hits:avg(list.map(r=>r.hits)),
    released:list.filter(r=>r.charge>=0).length,activeHits:avg(list.map(r=>r.fullHits)),
    range:[Math.min(...values),Math.max(...values)]};
}

// Keep at most one live trial. Closing the window or changing scenarios cancels
// the old work without touching the player's combat state, save or inventory.
export default function UpgradeTrial({profile:p,core,world,clubBonus,from,to,peer,original,close,visit}:TrialProps) {
  const [mode,setMode]=useState<WeaponTrialMode>('cycle');
  const [reference,setReference]=useState(peer.id);
  const [release,setRelease]=useState(true);
  const [contract,setContract]=useState<CrystalContractMode>(()=>resolveCrystalContractMode(p));
  const [error,setError]=useState('');
  const [progress,setProgress]=useState(0);
  const [attempt,retry]=useState(0);
  const cache=useRef(new Map<string,Reading>());
  const source=useMemo(()=>original??instantiateGear(from,'sample:'+from.id),[original,from]);
  const compare=useMemo(()=>world.gearPool.filter(item=>item.weaponSubType===to.weaponSubType&&item.levelReq===85&&
    ((!item.dropSource&&item.rarity==='epic'&&item.id!==to.id)||item.id==='road_85_'+to.weaponSubType)),[world,to]);
  const selected=compare.find(g=>g.id===reference)??peer;
  const currentHand=p.extendedEquipped?.weapon??p.equipped.weapon;
  const held=reference==='equipped'?currentHand:undefined;
  const rows=useMemo(()=>{
    const upgrade=(template:GearTemplate)=>upgradedGear(source,template);
    const savior=world.gearPool.find(item=>item.weaponSubType===to.weaponSubType&&item.id.startsWith('m4_savior_'))!;
    const triumph=world.gearPool.find(item=>item.id==='m4_shengyao_'+to.weaponSubType+'_85')!;
    return [
      {code:'source',label:'原件',item:source},
      {code:'result',label:'升阶',item:upgrade(to)},
      {code:'reference',label:held?'现装':selected.rarity==='epic'?'深渊':'传说',item:held??upgrade(selected)},
      {code:'savior',label:caption("初烬"),item:upgrade(savior)},
      {code:'triumph',label:caption("曜心"),item:upgrade(triumph)},
    ] satisfies Row[];
  },[source,to,selected,held,world]);
  const peerEffect=slotEffect(outfitStats(projectOutfit(p,[rows[2].item]),world,core));
  const track=weaponTracks(p.jobId,core,world).map(t=>t.label).join(' / ');
  // The real main hand may have the same template as a simulated raid
  // weapon but completely different enhancements and enchantment.
  const key=(row:Row)=>[mode,contract,row.code,row.item.uid,row.item.templateId,release&&isSaviorWeapon(row.item)].join('|');
  useEffect(()=>{
    let stopped=false,handle:number|undefined;
    setProgress(0);setError('');
    const remaining=rows.filter(row=>!cache.current.has(key(row)));
    function* work(){
      let completed=(rows.length-remaining.length)*trialSeeds.length;
      const total=rows.length*trialSeeds.length;
      for(const row of remaining){
        const list:WeaponTrialResult[]=[];
        for(const seed of trialSeeds){
          const run=runWeaponTrial(core,world,p,row.item,mode,seed,release,clubBonus,contract);
          let step=run.next();
          while(!step.done){
            yield (completed+step.value)/total;
            step=run.next();
          }
          list.push(step.value);
          completed++;
          if(list.length===trialSeeds.length)cache.current.set(key(row),summarize(list));
          yield completed/total;
        }
      }
    }
    const queue=work();
    const next=()=>{
      if(stopped)return;
      try{
        const until=performance.now()+12;
        let step=queue.next();
        while(!step.done&&performance.now()<until)step=queue.next();
        if(!step.done){setProgress(step.value);handle=window.setTimeout(next,0);}
        else setProgress(1);
      }catch{setError('这组输入未能完成试算。可以重试，或换一种连段。');}
    };
    handle=window.setTimeout(next,0);
    return ()=>{stopped=true;window.clearTimeout(handle);};
  },[rows,p,core,world,mode,release,clubBonus,attempt,contract]);

  const current=rows.map(row=>cache.current.get(key(row)));
  const a=current[0]?.damage,b=current[1]?.damage;
  const high=Math.max(1,...current.map(s=>s?.damage??0));
  const contractHint=trialContractHint(p,contract);
  const complete=current.every(Boolean);
  const go=(dest:Destination)=>{close();visit(dest);};
  const finish=()=>close(a&&b?{
    contract,scenario:modes.find(m=>m[0]===mode)![1]+' · '+projectCrystalContract(contract).label,
    relative:ratio(b,a),loss:b<a,
  }:undefined);
  return <MenuLayer name="weapon-trial" title="升阶同靶试算" onClose={finish}>
    <section className="menu-window route-trial">
      <header className="menu-title"><MenuIcon name="route"/><h2>升阶同靶试算</h2>
        <span>{JOB_LABELS_CN[p.jobId].base} · {track}{original?'　原件强化 +'+source.reinforceLevel+' / 锻造 +'+(source.refineLevel??0):'　图鉴原型 · 未打造'}</span>
        <button type="button" className="menu-close" aria-label="关闭试算" onClick={finish}><MenuIcon name="close"/></button>
      </header>
      <div className="rt-scroll">
        <div className="rt-controls">
          <div role="group" aria-label="试算场景">{modes.map(([id,name])=>
            <button key={id} type="button" aria-pressed={mode===id} onClick={()=>setMode(id)}>{name}</button>)}</div>
          <label>契约 <select className="tide-select" aria-label="试算晶体契约" value={contract}
            onChange={e=>setContract(e.target.value as CrystalContractMode)}>
            <option value="off">关闭</option><option value="ice">蓝晶 · 冰</option>
            <option value="fire">红晶 · 火</option><option value="light">白晶 · 光</option>
            <option value="dark">黑晶 · 暗</option><option value="colorless">无色 · 三攻</option>
          </select></label>
          <label title={caption("初烬命中攒满魔能后解放，曜心起手解放。持续试算会在可用时再次解放。")}>
            <input type="checkbox" checked={release} onChange={e=>setRelease(e.target.checked)}/> 自动解放魔能
          </label>
        </div>
        <div className="rt-summary" role="status" data-ready={!!b&&!!a}>
          {error?<><span>{error}</span><button type="button" className="tide-btn" onClick={()=>retry(n=>n+1)}>重试</button></>:
            a&&b?<><span>成品相对原件　<strong className={b>a?'gear-gain':b<a?'gear-loss':''}>{ratio(b,a)}</strong></span>
              <span>总伤害　{num(a)} → {num(b)}</span></>:
            a===0||b===0?'本组招式未命中，无法判断收益。请换一种连段。':'正在试算原件与成品…'}
          {!error&&!complete&&<small>{Math.floor(100*progress)}%</small>}
        </div>
        {contractHint&&<p className="gear-loss" role="status">{contractHint}</p>}
        <div className="rt-chart" aria-label="同靶伤害" data-complete={complete}>
          {rows.map((row,i)=>{
            const stat=current[i];
            return <div className="rt-result" key={row.code} data-code={row.code}>
              <span className="rt-role">{row.label}</span>
              <EquipmentIcon id={row.item.templateId} reinforceLevel={row.item.reinforceLevel}/>
              <div><b>{held&&i===2?'+'+held.reinforceLevel+' ':''}{gearLabel(row.item)}</b>
                <div className="rt-meter"><span style={{width:100*(stat?.damage??0)/high+'%'}}/></div>
                <small>{stat?'平均命中 '+num(stat.hits)+' 次'+(isSaviorWeapon(row.item)?
                  release?(stat.released?' · 解放期命中 '+num(stat.activeHits)+' 次':' · 未攒满魔能'):' · 未解放':''):'计算中'}</small>
              </div>
              <div className="rt-total">
                <strong>{stat?num(stat.damage):'…'}</strong>
                <small>{i===0?'升阶前':i===1?'成品基准':stat&&b?'比成品 '+ratio(stat.damage,b):'—'}</small>
              </div>
            </div>;
          })}
        </div>
        <label className="rt-select">更换对照
          <select className="tide-select" aria-label="选择对照武器" value={reference} onChange={e=>setReference(e.target.value)}>
            {currentHand&&currentHand.uid!==source.uid&&<option value="equipped">当前主手 · +{currentHand.reinforceLevel} {gearLabel(currentHand)}（实际打造）</option>}
            {compare.map(item=><option key={item.id} value={item.id}>{item.rarity==='legendary'?'传说':'深渊'} · {gearLabel(item)}</option>)}
          </select>
          <button type="button" className="tide-btn" onClick={()=>go(held?{sub:'inventory',section:'sources',gearTemplate:held.templateId}:selected.rarity==='epic'?{sub:'hell',gearTemplate:selected.id}:
            {sub:'inventory',section:'sources',gearTemplate:selected.id})}>查看对照来源</button>
        </label>
        <p className="rt-affix">{itemEffect(held??selected)||'以基础属性为主。'}{peerEffect&&'　'+peerEffect}</p>
        <p className="rt-note">{held?'现装保留实际打造，其他四把按原件打造试算。':'按当前角色和快捷栏对比，五把武器沿用同一份打造。'}固定靶，{mode==='burst'?'目标始终满血，斩杀效果不触发':'目标血量从 100% 降到 3%'}。显示 {trialSeeds.length} 次平均伤害，实际表现随招式和目标变化。</p>
        <details>
          <summary>查看按键、波动范围和计算条件</summary>
          <p>从 A 页开始，每秒按一次。{mode==='sustain'?'下列按键循环两遍。':''}没有学会或正在冷却的技能可能不会发动。</p>
          <p>{weaponRotation[mode==='burst'?'burst':'cycle'].join(' → ')}</p>
          <p>{caption("靶距 68，正面起手，固定首领靶不还击。补足魔力和无色，保留冒险团四维。选中的模拟契约在试算时生效，不扣晶块，不改变实际设置。低血、破招等条件按实际触发结算。初烬命中攒满魔能后可解放，曜心可直接解放。")}</p>
          {rows.map((row,i)=><p key={row.code}>{gearLabel(row.item)}　{current[i]?.range.map(num).join(' – ')??'…'}</p>)}
        </details>
      </div>
      <footer className="menu-footer">
        <span>试算不消耗材料，不改变装备、技能或存档。</span>
        <button type="button" className="tide-btn primary" data-gamepad-back data-default-focus onClick={finish}>返回升阶　Esc</button>
      </footer>
    </section>
  </MenuLayer>;
}
