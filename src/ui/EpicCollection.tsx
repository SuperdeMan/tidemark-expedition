import { JOB_LABELS_CN } from './jobNames';
import { gearName, caption } from '@core/displayNames';
import {useState} from 'react';
import {abyssWeights,canReceiveHellFragments} from '@core/gearSources';
import {epicSetBonuses,epicSets,SET_EXCHANGE,setExchangeReason} from '@core/epicSets';
import {legacyShengyao} from '@core/antonEquipment';
import {weaponTypeName} from '@core/relics';
import {weaponFamilies,wishReferences} from '@core/wishWeapons';
import {fitsJobWeapon} from '@core/progression';
import {epicMatches,epicWeapons,epicSource,setGroup,setGroups,type WeaponJob} from './epicCatalog';
import {weaponSearchKey,wishOrigin,referenceLabel} from './weaponReference';
import {resolveHellWishes,craftEpicFromFragments,exchangeSetPiece,toggleHellWishlistItem,EXTENDED_SLOT_LABELS_CN,gearSlot,
  type GearTemplate,type M1CampaignData,type OwnedGearInstance,type PlayerCampaignProfile} from '@core/index';
import {itemEffect} from './gearPresentation';
import {EquipmentIcon,gearLabel} from './WorldArtUI';
import {ARMOR_LABEL,PLAYABLE_CLASSES} from './CharacterChoice';
import './endgame.css';

const accessorySlots=['bracelet','necklace','ring','subEquip','magicStone','earring'] as const;
const pageSize=60;

import {GearInfoButton} from './GearBook';
import {EPIC_FRAGMENT_CRAFT,epicUpgradeRoute} from '@core/epicUpgrade';
import type {Destination} from './townDirectory';

export function EpicCollection({profile:p,world,vault,changed,visit,openAnton,initial,initialTemplate,onHunt}:{
  initial?:'wish'|'sets';initialTemplate?:string;visit:(to:Destination)=>void;onHunt:()=>void;
  profile:PlayerCampaignProfile;world:M1CampaignData;vault:readonly OwnedGearInstance[];changed:(s:string)=>void;
  openAnton:(weapon:GearTemplate)=>void;
}){
  const target=initialTemplate?world.epicPool.find(g=>g.id===initialTemplate):undefined;
  const [filter,setFilter]=useState(target?'all':initial==='wish'||initial==='sets'?initial:p.level>=85?'sets':'all');
  const job=JOB_LABELS_CN[p.jobId],mastery=job.armorMastery;
  const [weaponJob,setWeaponJob]=useState<WeaponJob|'self'>('self');
  const [weaponLevel,setWeaponLevel]=useState(0);
  const [weaponType,setWeaponType]=useState('');
  const [origin,setOrigin]=useState('');
  const [accessorySlot,setAccessorySlot]=useState('');
  const [page,setPage]=useState(0);
  const [includeExclusive,setIncludeExclusive]=useState(false);
  const [series,setSeries]=useState(()=>Math.max(0,epicSets.findIndex(s=>s.material===mastery)));
  const [search,setSearch]=useState(target?gearName(target):'');
  const [confirm,setConfirm]=useState('');
  const [missing,setMissing]=useState(false);
  const {active,automatic,paused}=resolveHellWishes(p,world.epicPool);
  const wish=new Set(paused?p.hellWishlist:active);
  const manual=(p.hellWishlist?.length??0)>0;
  const set=epicSets[series],owned=new Map<string,string>();
  for(const item of vault)owned.set(item.templateId,'金库');
  for(const item of p.inventory)owned.set(item.templateId,'行囊');
  for(const item of [...Object.values(p.equipped),...Object.values(p.extendedEquipped??{})])
    if(item)owned.set(item.templateId,'已穿戴');
  const equipped=epicSetBonuses(p).counts;
  const pool=world.epicPool.filter(g=>!g.dropSource);
  const weights=abyssWeights(pool,Math.max(50,p.level),JOB_LABELS_CN[p.jobId].allowedWeapons,new Set(active));
  const total=weights.reduce((a,b)=>a+b,0);
  const share=(slot:GearTemplate['slot'])=>(weights.reduce((n,w,i)=>n+(pool[i].slot===slot?w:0),0)*100/total).toFixed(1);
  const setView=filter==='sets',weaponView=filter==='weapon',accessoryView=filter==='accessory';
  const jobId=weaponJob==='self'?p.jobId:weaponJob;
  const family=jobId==='all'?undefined:Object.keys(weaponFamilies).find(k=>weaponFamilies[k].includes(JOB_LABELS_CN[jobId].allowedWeapons[0]));
  const query=weaponSearchKey(search);
  const catalog=world.epicPool.filter(g=>g.id!==legacyShengyao || owned.has(g.id) || wish.has(g.id) || (p.epicFragments?.[g.id]??0)>0);
  const byId=new Map(setView?catalog.map(g=>[g.id,g]):[]);
  const seriesMatch=(s:typeof set,q:string)=>s.ids.some(id=>epicMatches(byId.get(id)!,q));
  const group=setGroup(set);
  const choices=setView?set.ids.map(id=>byId.get(id)!):
    weaponView?epicWeapons(catalog,jobId,p.epicFragments??{},weaponLevel===85,includeExclusive):
    catalog.filter(g=>filter==='all'||(filter==='wish'?wish.has(g.id):filter===g.slot));
  const candidates=choices.filter(g=>{
    if(missing && owned.has(g.id))return false;
    if(weaponView && weaponLevel && g.levelReq!==weaponLevel)return false;
    if(weaponView && origin){
      const ref=wishReferences.get(g.id);
      const kind=g.dropSource?'exclusive':ref&&ref.via!=='voyage'?'archive':'local';
      if(origin!==kind)return false;
    }
    return epicMatches(g,query);
  });
  const list=candidates.filter(g=>(!weaponView||!weaponType||g.weaponSubType===weaponType||
    (g.weaponSubType&&weaponFamilies[weaponType]?.includes(g.weaponSubType))) &&
    (!accessoryView||!accessorySlot||g.subSlot===accessorySlot));
  const pageCount=Math.max(1,Math.ceil(list.length/pageSize)),currentPage=Math.min(page,pageCount-1);
  const visible=list.slice(currentPage*pageSize,(currentPage+1)*pageSize);

  function exchange(item:GearTemplate){
    if(confirm!==item.id){setConfirm(item.id);return;}
    const result=exchangeSetPiece(p,item);
    setConfirm('');
    if(result.success)changed('已兑换 '+gearName(item)+'，放入行囊');
  }
  function changeView(id:string){
    setFilter(id);setSearch('');setConfirm('');setMissing(false);
    setWeaponJob('self');setWeaponLevel(0);setIncludeExclusive(false);
    setWeaponType('');setAccessorySlot('');setOrigin('');setPage(0);
  }
  function resetPage(){setPage(0);setConfirm('');}
  function chooseSet(index:number){setSeries(index);resetPage();setSearch('');}
  function searchItems(value:string){
    setSearch(value);
    resetPage();
    if(!setView||!value.trim())return;
    const q=weaponSearchKey(value);
    const match=epicSets.findIndex(s=>seriesMatch(s,q));
    if(match>=0)setSeries(match);
  }
  return <section className="section-card epic-catalog" aria-label="史诗套装与图鉴">
    <div className="section-label"><span>深渊图鉴 · {catalog.length} 件</span>
      <span>心愿 {wish.size}/5　深渊票 {p.materials.hellInvitations}　裂隙 {p.hellRiftGauge??0}%</span>
    </div>
    <div className="epic-quick">
      <button type="button" className="tide-btn active" onClick={onHunt}>查找深渊关卡</button>
      <button type="button" className="tide-btn" aria-pressed={weaponView&&weaponJob==='self'}
        onClick={()=>changeView('weapon')}>本职业武器 · {job.base}</button>
      <button type="button" className="tide-btn" onClick={()=>changeView('wish')}>{automatic?'自动心愿':paused?'旧心愿暂停':'我的心愿'} · 查看目标</button>
      {paused&&<button type="button" className="tide-btn" onClick={()=>{p.hellWishMode='manual';changed(caption("已确认保留空痕剑心愿"))}}>{caption("继续收集空痕剑")}</button>}
      {!automatic&&<button type="button" className="tide-btn" onClick={()=>{
        if(manual&&confirm!=='auto'){setConfirm('auto');return}
        p.hellWishMode='auto';p.hellWishlist=[];changeView('wish');changed('已开启自动心愿');
      }}>{confirm==='auto'?'确认替换现有心愿':'改为自动推荐'}</button>}
    </div>
    <details className="epic-shares">
      <summary>整件占比　武器 <b>{share('weapon')}%</b>　防具 <b>{share('armor')}%</b>　首饰与特殊 <b>{share('accessory')}%</b></summary>
      <small>按当前心愿计算。抽到武器时，心愿加权前至少 90% 的权重分给本职业可用类型。自动心愿随职业与等级推荐未收集的史诗，手选后保留自选目标。</small>
    </details>
    <div className="epic-tools">
      <select aria-label="史诗类别" className="tide-select" value={filter} onChange={e=>changeView(e.target.value)}>
        <option value="sets">85 级套装</option><option value="wish">我的心愿</option>
        <option value="all">全部史诗</option><option value="armor">防具</option>
        <option value="accessory">首饰与特殊</option><option value="weapon">武器</option>
      </select>
      <input className="tide-select" aria-label="搜索史诗" placeholder={weaponView?'武器名或类型':'名称、部位或材质'} value={search}
        onChange={e=>searchItems(e.target.value)}/>
      <label><input type="checkbox" checked={missing} onChange={e=>{setMissing(e.target.checked);resetPage();}}/> 只看缺件</label>
    </div>
    {weaponView && <div className="epic-weapon-filters">
      <div className="epic-tools">
        <select aria-label="武器适用职业" className="tide-select" value={weaponJob} onChange={e=>{
          setWeaponJob(e.target.value as WeaponJob|'self');setWeaponType('');setSearch('');resetPage();
        }}>
          <option value="self">本职业 · {job.base}</option>
          <option value="all">全部职业</option>
          <optgroup label="为其他职业收集">
            {PLAYABLE_CLASSES.filter(id=>id!==p.jobId).map(id=><option key={id} value={id}>{JOB_LABELS_CN[id].base}</option>)}
          </optgroup>
        </select>
        <label><input type="checkbox" checked={weaponLevel===85} onChange={e=>{setWeaponLevel(e.target.checked?85:0);resetPage();}}/> 仅 85 级</label>
        <label><input type="checkbox" checked={includeExclusive} onChange={e=>{setIncludeExclusive(e.target.checked);setOrigin('');resetPage();}}/> 含攻坚专属</label>
      </div>
      <div className="epic-tools weapon-criteria">
        <select aria-label="武器等级" className="tide-select" value={weaponLevel} onChange={e=>{setWeaponLevel(Number(e.target.value));resetPage();}}>
          <option value={0}>全部等级</option>
          {[85,80,75,70,65,60,55,50,45].map(l=><option key={l} value={l}>{l} 级</option>)}
        </select>
        <select aria-label="武器来源" className="tide-select" value={origin} onChange={e=>{setOrigin(e.target.value);resetPage();}}>
          <option value="">全部来源</option><option value="archive">{caption("旧港工坊")}</option><option value="local">单机与跨版本</option>
          {includeExclusive&&<option value="exclusive">攻坚专属</option>}
        </select>
        {jobId==='all'&&<select aria-label="指定武器类型" className="tide-select" value={weaponType} onChange={e=>{setWeaponType(e.target.value);resetPage();}}>
          <option value="">全部类型</option>
          {Object.entries(weaponFamilies).map(([title,types])=><optgroup key={title} label={title}>
            <option value={title}>{title}全系</option>
            {types.map(type=><option key={type} value={type}>{weaponTypeName(type)}</option>)}
          </optgroup>)}
        </select>}
      </div>
      <div className="epic-type-row" aria-label="按武器类型筛选">
        {jobId!=='all'&&<button type="button" className="tide-btn" aria-pressed={!weaponType}
          onClick={()=>{setWeaponType('');resetPage();}}>全部适用</button>}
        {jobId!=='all'&&JOB_LABELS_CN[jobId].allowedWeapons.map(sub=>{
          const label=weaponTypeName(sub);
          return <button key={sub} type="button" className="tide-btn" aria-label={label} aria-pressed={weaponType===sub}
            onClick={()=>{setWeaponType(weaponType===sub?'':sub);resetPage();}}>{label} <b>{candidates.filter(g=>g.weaponSubType===sub).length}</b></button>;
        })}
        {family&&weaponFamilies[family].length>1&&<button type="button" className="tide-btn" onClick={()=>{
          setWeaponJob('all');setWeaponType(family);setSearch('');resetPage();
        }}>查看{family}全系</button>}
        <small aria-live="polite">{jobId==='all'?'跨职业收集':jobId===p.jobId?'本职可用':JOB_LABELS_CN[jobId].base+'可用'} · 共 {list.length} 把</small>
      </div>
    </div>}
    {accessoryView&&<div className="epic-type-row" role="group" aria-label="按首饰或特殊部位筛选">
      {accessorySlots.map(slot=><button key={slot} type="button" className="tide-btn" aria-pressed={accessorySlot===slot}
        onClick={()=>{setAccessorySlot(accessorySlot===slot?'':slot);resetPage();}}>{EXTENDED_SLOT_LABELS_CN[slot].split(' ')[0]}</button>)}
      <small aria-live="polite">共 {list.length} 件</small>
    </div>}
    {setView && <>
      <div className="epic-groups" role="group" aria-label="套装材质与部位">
        {Object.entries(setGroups).map(([key,label])=><button key={key} type="button" className="tide-btn"
          aria-pressed={key===group} onClick={()=>chooseSet(epicSets.findIndex(s=>setGroup(s)===key))}>{label}</button>)}
      </div>
      <div className="epic-tabs" role="group" aria-label="选择史诗套装">
        {epicSets.map((s,i)=>setGroup(s)===group&&seriesMatch(s,query)&&<button type="button" key={s.key} className="tide-btn" aria-pressed={i===series}
          onClick={()=>chooseSet(i)}>
          {caption(s.name)}<small>{s.material && ARMOR_LABEL[s.material]+' · '}{s.material===mastery?'本命甲 · ':''}已持有 {s.ids.filter(id=>owned.has(id)).length}/{s.ids.length}</small>
        </button>)}
      </div>
      {seriesMatch(set,query)&&<div className="set-progress">
        <strong>穿戴 {equipped[series]}/{set.ids.length}</strong>　{Math.ceil(set.ids.length/2)} 件 {set.first.label} · 满套追加 {set.full.label}
        <p>每件消耗 {SET_EXCHANGE.souls} 神器灵魂 + {SET_EXCHANGE.gold.toLocaleString('zh-CN')} 金币。持有灵魂 {p.materials.uniqueSouls}。</p>
      </div>}
    </>}
    {pageCount>1&&<div className="epic-type-row epic-pages" role="group" aria-label="图鉴翻页">
      <button type="button" className="tide-btn" disabled={currentPage===0} onClick={()=>{setPage(currentPage-1);setConfirm('');}}>上一页</button>
      <span>{currentPage+1} / {pageCount} 页 · 共 {list.length} 件</span>
      <button type="button" className="tide-btn" disabled={currentPage+1>=pageCount} onClick={()=>{setPage(currentPage+1);setConfirm('');}}>下一页</button>
    </div>}
    <div className="bag-list epic-list epic-results" key={[filter,series,weaponJob,weaponLevel,weaponType,accessorySlot,origin,includeExclusive,search,missing,currentPage].join('|')}>
      {!list.length && <div className="empty-path">
        <strong>{missing?'当前列表没有缺件，已计入共享金库。':filter==='wish'&&!wish.size?'还没有心愿目标':'没有符合条件的史诗'}</strong>
        <p>在图鉴中点心愿按钮，可选最多 5 件。也可开启自动推荐。</p>
        <div className="btn-row">
          <button className="tide-btn" onClick={()=>changeView('weapon')}>查看本职武器</button>
          <button className="tide-btn" onClick={()=>changeView('all')}>清空筛选</button>
        </div>
      </div>}
      {visible.map(ep=>{
        const fragments=p.epicFragments?.[ep.id]??0,wished=wish.has(ep.id);
        const reason=setExchangeReason(p,ep);
        const location=owned.get(ep.id),source=epicSource(ep,fragments),ref=wishReferences.get(ep.id),provenance=wishOrigin(ep.id);
        return <div className="epic-entry" key={ep.id} data-item={ep.id}>
          <EquipmentIcon id={ep.id}/>
          <div><strong data-quality="epic">{gearLabel(ep)}</strong> <GearInfoButton item={ep} compact context="史诗图鉴"/>
            {provenance&&<span className="epic-provenance">{provenance}{ref?.keep&&ref.title&&!gearLabel(ep).includes(referenceLabel(ep.id,ref.title))?' · '+referenceLabel(ep.id,ref.title):''}</span>}
            <small>{ep.weaponSubType?weaponTypeName(ep.weaponSubType):EXTENDED_SLOT_LABELS_CN[gearSlot(ep)].split(' ')[0]} · {ep.armorMaterial && ARMOR_LABEL[ep.armorMaterial]+' · '}Lv.{ep.levelReq}　<b>{location??'未持有'}</b>　{!fitsJobWeapon(p.jobId,ep)&&'当前职业不可穿戴　'}{wished && (paused?'已暂停':ep.dropSource?'旧碎片心愿':'心愿 ×2.5')}</small>
            {source&&<small>{source}</small>}
            <small>{(!ep.dropSource||fragments>0)&&'碎片 '+fragments+'/100　'}{itemEffect(ep)||'力智 +'+ep.str+' · 生命 +'+ep.hpBonus+' · 暴击 +'+ep.critPct+'%'}</small>
          </div>
          <div className="btn-row">
            {epicUpgradeRoute(ep.id)&&<button type="button" className="tide-btn" onClick={()=>visit({sub:'hell',section:'great',gearTemplate:ep.id})}>升阶路线</button>}
            <button type="button" className="tide-btn" aria-pressed={wished}
              disabled={!wished&&!canReceiveHellFragments(ep,fragments)}
              onClick={()=>{
                const r=toggleHellWishlistItem(p,ep.id,automatic?active[0]:undefined);
                setConfirm('');
                changed(r.reason??(r.added?'已加入心愿 · '+gearName(ep):'已移出心愿 · '+gearName(ep)));
              }}>{wished?'移出心愿':'设心愿'}</button>
            {(!ep.dropSource||fragments>0)&&<button type="button" className="tide-btn" disabled={fragments<EPIC_FRAGMENT_CRAFT.fragments || p.materials.gold<EPIC_FRAGMENT_CRAFT.gold}
              title="消耗 100 对应碎片和 12,000 金币" onClick={()=>{
                const result=craftEpicFromFragments(p,ep);
                setConfirm('');
                if(result.success)changed('已合成 '+gearName(ep));
              }}>100片点亮</button>}
            {ep.slot==='weapon' && (ep.dropSource?.kind==='raid'||ep.dropSource?.kind==='exchange') &&
              <button type="button" className="tide-btn primary" onClick={()=>openAnton(ep)}>
                {ep.id===legacyShengyao?'前往改型':'前往兑换'}
              </button>}
            {setView && <button type="button" className="tide-btn primary" disabled={!!reason}
              onClick={()=>exchange(ep)}>{reason??(confirm===ep.id?'确认兑换':location?'再换一件':'定向兑换')}</button>}
          </div>
          {confirm===ep.id && <div className="epic-confirm">
            <span>将消耗 {SET_EXCHANGE.souls} 神器灵魂和 {SET_EXCHANGE.gold.toLocaleString('zh-CN')} 金币。{location && '已有同款。'}</span>
            <button type="button" className="tide-btn" onClick={()=>setConfirm('')}>取消</button>
          </div>}
        </div>;
      })}
    </div>
    <small>心愿最多 5 件。有可用心愿时，至少一半碎片分给心愿。100 片点亮另需 12,000 金币。</small>
  </section>;
}
