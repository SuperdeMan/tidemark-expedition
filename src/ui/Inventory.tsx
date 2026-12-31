import { JOB_LABELS_CN } from './jobNames';
import { gearName } from '@core/displayNames';
import {useTownField,useTownScroll} from './TownTrail';
import type { ActionSoundEvent } from '@render/actionSounds';
import {HonorRewards} from './HonorRewards';
import {EquipmentPlans} from './EquipmentPlans';
import {useLayoutEffect,useRef,useState} from 'react';
import {ARMOR_FIVE_SLOTS,type PlayableJobId, ALL_SIXTEEN_GEAR_SLOTS, HONOR_FOUR_SLOTS,
  type GearRarity,equipGearToExtendedSlot,equipReason,gearSlot,honorGear,honorAvailable,type ExtendedGearSlot,
  registerSecondaryWeapon,resolveRegisteredSecondaryWeapon,checkSecondaryWeaponLifecycleGuard,
  type PlayerCampaignProfile,type OwnedGearInstance,type M1CampaignData,type SimulationConfigData} from '@core/index';
import {equipmentTrialMoves,measureEquipment,wornAt,type TrialSpan,type TrialRecording} from '@core/gearReview';
import {gearFlags,gearKind,groupGear,spareGear,validGearRange,type BatchSelection} from '@core/gearRecycle';
import {VaultDepositDialog} from './VaultDepositDialog';
import {DisassemblyDialog} from './DisassemblyDialog';
import {nativeGearFor,reviewItem,canChangeMaterial} from '@core/gearInsights';
import {useGearBook} from './GearBook';
import {upgradeDestination} from './gearUpgrade';
import {epicUpgradePrice} from '@core/epicUpgrade';
import {gearMatches,itemKind,compactEffect,fitTag} from './gearPresentation';
import {ImpactLines} from './GearChanges';
import {DecisionDialog,type Decision} from './DecisionDialog';
import {EquippedSlots,GearComparePanel,slotLabel,useGearPreview} from './GearPanels';
import {isHarborGear} from '@core/harborWorkshop';
import {EquipmentIcon,gearGrades,gearLabel,gearRarities} from './WorldArtUI';
import {weaponSearchKey} from './weaponReference';
import type {BagAction,Destination} from './townDirectory';
import {GearSourceGuide} from './GearSources';

interface StationProps {
  openForge?:(slot:ExtendedGearSlot,uid?:string)=>void;
  openEnchant?:(slot:ExtendedGearSlot,uid?:string)=>void;
  openMap?:()=>void;
  visit?:(destination:Destination)=>void;
  swapKey?:string;
  recentInputs?:TrialRecording;
  clubFourStatBonus?:number;
  profile:PlayerCampaignProfile;
  core:SimulationConfigData;
  world:M1CampaignData;
  changed:(s:string, actionSound?: ActionSoundEvent)=>void;
}

interface Props extends StationProps {
  visit:(destination:Destination)=>void;
  go:(id:string)=>void;
  openWorkshop:(id:string)=>void;
  request?:{action:BagAction};
  initialSlot?:ExtendedGearSlot;
  initialTemplate?:string;
  openMaterial?:(item:OwnedGearInstance)=>void;
  onRequestHandled:()=>void;
  sources:boolean;
  focusGoal?:boolean;
  onTarget:()=>void;
  uniqueVault:boolean;
  setUniqueVault:(enabled:boolean)=>void;
  depositMissing:(uids:readonly string[])=>Promise<void>;
  deposit:(id:string)=>void;
  vault:OwnedGearInstance[];
  withdraw:(id:string)=>void;
}

type CopyFilter='all'|'duplicates'|'spares';
type VaultFilter='any'|'missing'|'stored';

const STAT=(n:number)=>n.toLocaleString();

type Comparison=NonNullable<ReturnType<typeof measureEquipment>>;
type Sample=Comparison['current'];

function TrialReading({sample:s,after,slot,tape}:{sample:Sample;after:boolean;slot:string;tape:boolean}) {
  const d=s.detail;
  const side=after?'更换后':'更换前';
  if(d?.missing)return <p>{side} · 缺少前置技能「{d.missing}」，无法完成试算</p>;
  if(!s.cast)return <p>{side} · {d?'未能单独施放所选技能，请检查前置条件和当前键位':'这段输入没有成功施放技能'}</p>;
  const notes:string[]=[];
  if(!tape)notes.push(slot+'冷却 '+(s.cooldown/60).toFixed(2)+' 秒');
  if(d){
    if(d.branch)notes.push(d.branch);
    if(d.tier>0)notes.push('蓄力 '+d.tier+' 段');
    if(d.swordTier)notes.push('血剑 '+d.swordTier+' 阶');
    if(d.volleys)notes.push('投掷 '+d.volleys+' 轮');
    if(d.stages>1)notes.push('动作 '+d.stages+' 段');
    if(d.releases&&!d.swordTier)notes.push('触发后续 '+d.releases+' 次');
    if(d.extra)notes.push('含追击 '+d.extra+' 次');
    if(d.lastTick>0)notes.push('末击 '+(d.lastTick/60).toFixed(2)+' 秒');
    if(d.slotYellow!==undefined)notes.push('起手空槽 '+s.balmungEmptySummary.effectiveEmptyCount+' 格，主黄字 +'+d.slotYellow+'%（同类取高）');
    if(d.procs)notes.push('装备触发 '+d.procs+' 次');
    if(d.cubes>0)notes.push('无色 ×'+d.cubes);
  }
  const utility=d?.utility;
  return <div className="trial-side">
    <p>{side}{utility?' · '+utility:<>伤害 <b>{STAT(s.damage)}</b> · {s.hits} 次命中</>}</p>
    {notes.length>0&&<small className="trial-notes">{notes.map(note=><span key={note}>{note}</span>)}</small>}
    {d?.result==='miss'&&<small className="trial-warning">招式已发动，未命中当前靶位</small>}
    {d?.result==='limited'&&<small className="trial-warning">到达试算时限，仍有未结算的动作或场地</small>}
  </div>;
}

function DamageTrial({profile,core,world,item,recentInputs,clubFourStatBonus}:Pick<StationProps,'profile'|'core'|'world'|'recentInputs'|'clubFourStatBonus'>&{item:OwnedGearInstance}) {
  const [seconds,setSeconds]=useState<TrialSpan>(4);
  const [tap,setTap]=useState(false);
  const [movable,setMovable]=useState(false);
  const [replay,setReplay]=useState(false);
  const [slot,setSlot]=useState('X');
  const [stats,setStats]=useState<ReturnType<typeof measureEquipment>>(null);
  const review=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(stats)review.current?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[stats]);
  const canCompare=stats&&[stats.current,stats.candidate].every(s=>s.cast&&
    (!s.detail||s.detail.result==='hit'||s.detail.result==='miss'));
  const damageDelta=canCompare?stats.candidate.damage-stats.current.damage:null;
  const moves=equipmentTrialMoves(profile,core,world);
  const move=moves.find(m=>m.key===slot)??moves[0]!;
  const tape=seconds!==4&&replay?recentInputs:undefined;
  const moveLabel=move.options.manualSkillId?move.name:move.key;
  return <div className="item-compare">
    <div className="trial-caption"><b>同靶试算</b><small>只做对比，不改穿戴或材料</small></div>
    {equipReason(profile,item) ? <p>{equipReason(profile,item)}</p> : <>
      <div className="btn-row">
        <select className="tide-select" aria-label="试招技能" disabled={!!tape} value={move.key} onChange={e=>{setSlot(e.target.value);setStats(null);}}>
          {moves.map(m=><option key={m.key} value={m.key}>{m.name}</option>)}
        </select>
        <select className="tide-select" aria-label="试算时长" value={tap?'tap':seconds} onChange={e=>{
          const key=e.target.value;
          setTap(key==='tap');
          setSeconds(key==='tap'?4:Number(key) as TrialSpan);
          setStats(null);
        }}>
          <option value="4">完整单招</option><option value="tap">4 秒点按</option>
          <option value="15">15 秒连段</option><option value="30">30 秒连段</option>
        </select>
        <button className="tide-btn" onClick={()=>setStats(measureEquipment(
          core,world,profile,item,tape?'X':move.slot,seconds,tape,tape?.weaponRules,clubFourStatBonus,
          tape?undefined:{...move.options,singleMode:tap?'tap':'complete',movableTarget:movable},
        ))}>同靶试算</button>
      </div>
      {seconds===4&&<div className="trial-inputs">
        <button type="button" className="tide-btn" aria-pressed={!movable}
          onClick={()=>{setMovable(false);setStats(null);}}>固定靶</button>
        <button type="button" className="tide-btn" aria-pressed={movable}
          onClick={()=>{setMovable(true);setStats(null);}}>普通靶</button>
        <p>{tap?'只输入一次，观察 4 秒。':'按需要准备、蓄力、接续和收招，至少观察 4 秒。'}
          {movable?'普通靶能被抓取、推动或击飞。':'固定靶不移动，抓取技按免疫目标结算。'}</p>
      </div>}
      {seconds!==4 && <div className="trial-inputs">
        <button className="tide-btn" aria-pressed={!replay} onClick={()=>{setReplay(false);setStats(null);}}>固定连段</button>
        <button className="tide-btn" disabled={!recentInputs?.frames.length} aria-pressed={replay} onClick={()=>{setReplay(true);setStats(null);}}>上次出征</button>
        <p>{replay?'回放最近 '+(Math.min(seconds*60,recentInputs?.frames.length??0)/60).toFixed(1)+' 秒移动与出招，时长不足时静置到结束。':
          '每秒按一次，空闲时归位。循环 '+[moveLabel,'X','Z','A','S','X'].join(' → ')+'。未解锁或冷却中可能无法施放。'}</p>
        {!recentInputs?.frames.length && <small>本次启动后用当前职业出征再回城，即可比较实战输入。</small>}
      </div>}
      {stats && <div role="status" ref={review} className="damage-review">
        {stats.single?<div className="trial-context">
          <strong>{stats.current.name}</strong>
          <span>{stats.single.movable?'普通靶':'固定靶'} · 距离 {stats.single.gap} · 观察 {+(stats.frameCount/60).toFixed(2)} 秒</span>
          {stats.single.steps.length>0&&<small>预备 · {stats.single.steps.join(' → ')}，不计预备阶段伤害</small>}
          <small>{stats.single.actions.join(' → ')} · 双方同输入，计入触发伤害</small>
        </div>:<span>{seconds} 秒 · 同输入 {stats.frameCount} 刻 · 固定靶距 68，含触发伤害</span>}
        {[stats.current,stats.candidate].map((s,i)=><TrialReading key={i} sample={s} after={i===1}
          slot={seconds===4?'':moveLabel+' '} tape={!!tape}/>)}
        {seconds!==4 && <table className="trial-stats">
          <thead><tr><th>指标</th><th>当前</th><th>换后</th></tr></thead>
          <tbody>{(['firstHit','dps','combo','casts','misses','remaining'] as const).filter(key=>key!=='remaining'||!tape).map((key,i)=>
            <tr key={key}><th>{['首段伤害','每秒伤害','最高连击','施放次数','直接攻击挥空',moveLabel+' 剩余冷却'][i]}</th>
              {[stats.current,stats.candidate].map((s,j)=><td key={j}>{key==='remaining'?(s[key]/60).toFixed(2)+' s':STAT(s[key])}</td>)}
            </tr>)}</tbody>
        </table>}
        {stats.current.hp!==stats.candidate.hp && <p>生命上限　{STAT(stats.current.hp)} → {STAT(stats.candidate.hp)}</p>}
        {damageDelta!==null &&
          <strong className={damageDelta>0?'gear-gain':damageDelta<0?'gear-loss':''}>
            伤害变化　{damageDelta===0?'持平':(damageDelta>0?'↑ +':'↓ ')+STAT(damageDelta)}
            {damageDelta!==0 && stats.current.damage>0 && '（'+(damageDelta>0?'+':'')+
              (damageDelta/stats.current.damage*100).toFixed(1)+'%）'}
          </strong>}
      </div>}
    </>}
  </div>;
}

function EquipmentStation(props:Props) {
  const {profile:p,core,world,changed,swapKey='F2'}=props;
  const showInfo=useGearBook();
  const [decision,ask]=useState<Decision>();
  const sourceFor=(g:OwnedGearInstance)=>props.visit({sub:'inventory',section:'sources',gearTemplate:g.templateId});
  const [plansOpen,setPlansOpen]=useState(false);
  const [honorsOpen,setHonorsOpen]=useState<ExtendedGearSlot|'all'>();
  const readyHonors=honorGear.filter(g=>honorAvailable(p,g)).length;
  const [showVault,setShowVault]=useTownField<boolean>('showVault',false);
  const vault=showVault;
  const items=vault ? props.vault : p.inventory;
  const [search,setSearch]=useTownField<string>('search',()=>{const focus=p.inventory.find(g=>g.templateId===props.initialTemplate);return focus?gearName(focus):'';});
  const [copies,setCopies]=useTownField<CopyFilter>('copies','all');
  const [collection,setCollection]=useTownField<VaultFilter>('collection','any');
  const [countVault,setCountVault]=useTownField<boolean>('countVault',false);
  const [depositScope,setDepositScope]=useState<Set<string>>();
  const kinds=new Map(items.map(g=>[g.uid,gearKind(g)]));
  const groups=groupGear(items);
  const stored=vault ? groups : groupGear(props.vault);
  const duplicateView=copies==='duplicates' || copies==='spares';
  const vaultCounts= !vault && countVault;
  const spares=!vault ? spareGear(p,vaultCounts?props.vault:[],groups) : new Set<string>();
  const [slot,setSlot]=useTownField<ExtendedGearSlot|'all'>('slot',props.initialSlot??'all');
  const [advanced,setAdvanced]=useTownField<boolean>('advanced',false);
  const [management,setManagement]=useTownField<string|undefined>('management',undefined);
  const [shortcut,setShortcut]=useTownField<BagAction|undefined>('shortcut',undefined);
  const list=useRef<HTMLDivElement>(null);
  useTownScroll(list,vault?'vaultScroll':'inventoryScroll');
  const request=props.request;
  const [peek,setPeek]=useState<ExtendedGearSlot>();
  const [wearable,setWearable]=useTownField<boolean>('wearable',false);
  const [source,setSource]=useTownField<string>('source','all');
  const [previewJob,setPreviewJob]=useTownField<PlayableJobId|'all'>('previewJob','all');
  const [min,setMin]=useTownField<string>('min','');
  const [max,setMax]=useTownField<string>('max','');
  const [grade,setGrade]=useTownField<GearRarity|'all'>('grade','all');
  const valid=validGearRange(min,max);
  const [recycle,setRecycle]=useState<string|BatchSelection|null>(null);
  const key=weaponSearchKey(search);
  const matching=items.filter(item=>{
    if(key&&!gearMatches(item,key))return false;
    if(slot!=='all' && gearSlot(item)!==slot)return false;
    if(!valid || (min && item.levelReq<Number(min)) || (max && item.levelReq>Number(max)))return false;
    if(grade!=='all' && item.rarity!==grade)return false;
    if(previewJob!=='all' && !nativeGearFor(previewJob,item))return false;
    if(wearable && (equipReason(p,item) || (!vault && item.uid===p.secondaryWeaponUid && shortcut!=='offhand')))return false;
    if(source==='workshop' && !isHarborGear(item.templateId))return false;
    if(source==='dedicated' && !world.gearPool.find(g=>g.id===item.templateId)?.dropSource)return false;
    if(source==='high' && !['legendary','epic'].includes(item.rarity))return false;
    return true;
  }).reverse();
  const inCollection=(item:OwnedGearInstance)=>stored.has(kinds.get(item.uid)!);
  const scoped=collection==='any'?matching:matching.filter(item=>inCollection(item)===(collection==='stored'));
  const byCopy={
    all:scoped,
    duplicates:scoped.filter(item=>(groups.get(kinds.get(item.uid)!)?.length??0)>1 || (vaultCounts && inCollection(item))),
    spares:scoped.filter(item=>spares.has(item.uid)),
  };
  const filtered=byCopy[copies];
  const collections=duplicateView || byCopy.duplicates.length>0 || advanced || collection!=='any' || vault;
  const {preview,fixed,inspect,pin,clear}=useGearPreview(filtered);
  const candidate=peek && (!preview || gearSlot(preview)!==peek)
    ? filtered.find(i=>gearSlot(i)===peek) : preview;
  const target=candidate && gearSlot(candidate);
  const showSlot=peek ?? target ?? (slot!=='all' ? slot : ALL_SIXTEEN_GEAR_SLOTS.find(s=>wornAt(p,s)) ?? 'weapon');
  function chooseSlot(next:ExtendedGearSlot|'all') {
    clear();
    setSlot(next);
    if(next!=='all' && next!=='weapon' && !ARMOR_FIVE_SLOTS.includes(next))setPreviewJob('all');
    setPeek(undefined);
  }
  function resetFilters() {
    setManagement(undefined);
    setShortcut(undefined);
    chooseSlot('all');
    setSearch('');
    setWearable(false);
    setPreviewJob('all');
    setMin('');
    setMax('');
    setGrade('all');
    setSource('all');
    setCopies('all');
    setCollection('any');
    setCountVault(false);
  }
  useLayoutEffect(()=>{
    if (!request) return;
    const {action}=request;
    if (action==='plans') setPlansOpen(true);
    else if (action==='honors') setHonorsOpen('all');
    else {
      resetFilters();
      setAdvanced(false);
      setShowVault(false);
      setShortcut(action);
      if (action==='spares') setCopies('spares');
      if (action==='offhand') {chooseSlot('weapon');setWearable(true);}
      if (action==='compare') {
        const canWear=(g:OwnedGearInstance)=>!equipReason(p,g) && g.uid!==p.secondaryWeaponUid;
        const preferred=!vault && fixed && canWear(fixed)?fixed:p.inventory.slice().reverse().find(canWear);
        setWearable(true);
        if (preferred) pin(preferred.uid, true);
      }
      if(list.current)list.current.scrollTop=0;
    }
    props.onRequestHandled();
  },[request]);
  useLayoutEffect(()=>{
    const rows=list.current;
    if(!fixed||!rows)return;
    const row=rows.querySelector<HTMLElement>('[data-fixed=true]');
    if(!row)return;
    const offset=row.getBoundingClientRect().top-rows.getBoundingClientRect().top;
    rows.scrollTop+=offset;
    if(shortcut==='compare')row.querySelector<HTMLSelectElement>('select')?.focus({preventScroll:true});
  },[shortcut,fixed?.uid]);
  function openStorage(next:boolean) {
    if (next===vault) return;
    resetFilters();
    setShowVault(next);
  }
  function previewBatch() {
    const defaults:GearRarity[]=duplicateView?['common','uncommon','rare','unique']:['common','uncommon'];
    setRecycle({scope:new Set(filtered.map(item=>item.uid)),min,max,kept:new Set(),
      duplicatesOnly:duplicateView,countVault:duplicateView && vaultCounts,grades:new Set<GearRarity>(grade==='all' ? defaults : [grade])});
  }
  function equip(item:OwnedGearInstance){
    const review=reviewItem(p,item,world,core);
    const apply=()=>{
      const result=equipGearToExtendedSlot(p,item.uid);
      if (result.success)clear();
      changed(result.success?'已穿戴「'+gearLabel(item)+'」'+(review.current?'，原件已放回行囊':''):(result.reason??'未能穿戴，请重新选择。'));
    };
    if(review.resonanceLost || review.series.some(s=>s.lost.length) || (review.before.set.mixed&&!review.after.set.mixed)){
      ask({title:'更换'+slotLabel(review.slot)+'？',confirm:'确认更换',apply,
        message:<><p>穿戴「{gearLabel(item)}」，原件保留打造并放回行囊。</p>
          <ImpactLines review={review} verbose/></>});
    }else apply();
  }
  return <div className="gear-station">
    <EquippedSlots profile={p} openEnchant={props.openEnchant} openForge={props.openForge} openHonors={setHonorsOpen} readyHonors={readyHonors} openPlans={()=>{clear();setPlansOpen(true);}} inspect={showSlot} setPeek={setPeek} selected={slot==='all'?undefined:slot} target={target}
      select={s=>chooseSlot(s===slot?'all':s)} changed={changed}/>
    <section className="section-card bag-work" data-pinned={!!fixed&&!vault} data-more={advanced} aria-label={vault?'金库装备':'背包装备'}>
      <div className="storage-bar">
        <button type="button" aria-pressed={!vault} onClick={()=>openStorage(false)}>行囊 <b>{p.inventory.length}</b></button>
        <button type="button" aria-pressed={vault} title="预览金库装备的属性差异，取回后才能穿戴" onClick={()=>openStorage(true)}>共享金库 <b>{props.vault.length}</b> · 对比</button>
        {!vault && <button type="button" className="tide-btn" disabled={!filtered.length}
          onClick={previewBatch}>{duplicateView?'分解多余':'批量分解'}</button>}
      </div>
      {!!items.length && <div className="inventory-filter" onChange={()=>{clear();setShortcut(undefined);}}>
          <input type="search" className="tide-select" aria-label={vault?'搜索金库':'搜索背包'} placeholder="名称、部位、特效" value={search} onChange={e=>setSearch(e.target.value)}/>
        <select className="tide-select" aria-label="装备部位" value={slot} onChange={e=>chooseSlot(e.target.value as typeof slot)}>
          <option value="all">所有部位</option>
          {ALL_SIXTEEN_GEAR_SLOTS.map(s=><option key={s} value={s}>{slotLabel(s)}</option>)}
        </select>
          <button className="tide-btn filter-more" type="button" aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>
            {advanced?'收起筛选':'更多筛选'}{!advanced&&!!(min||max||previewJob!=='all'||source!=='all')?' •':''}</button>
          <select className="tide-select" aria-label="装备品级" value={grade} onChange={e=>setGrade(e.target.value as typeof grade)}>
            <option value="all">全部品级</option>
            {gearRarities.map(value=><option key={value} value={value}>{gearGrades[value]}</option>)}
          </select>
          <label><input type="checkbox" checked={wearable} onChange={e=>setWearable(e.target.checked)}/> 当前可穿</label>
          <button type="button" className="tide-btn" onClick={resetFilters}>重置筛选</button>
          {advanced && <>
          <select className="tide-select" aria-label="筛选获得渠道" value={source} onChange={e=>setSource(e.target.value)}>
            <option value="all">全部来源</option><option value="workshop">工坊可制</option>
            <option value="dedicated">专属获取</option><option value="high">传说与史诗</option>
          </select>
          <input type="number" aria-label="等级下限" className="tide-select" min={1} max={85}
            placeholder="等级下限" value={min} onChange={e=>setMin(e.target.value)}/>
          <input type="number" aria-label="等级上限" className="tide-select" min={1} max={85}
            placeholder="等级上限" value={max} onChange={e=>setMax(e.target.value)}/>
          <select className="tide-select" aria-label="适用职业" title="只看选中职业的武器与本命甲" value={previewJob}
            onChange={e=>{setPreviewJob(e.target.value as PlayableJobId|'all');setSlot('all');}}>
            <option value="all">职业不限</option>
            {Object.entries(JOB_LABELS_CN).map(([id,job])=><option key={id} value={id}>{job.base} · 武器与本命甲</option>)}
          </select>
          </>}
      </div>}
      {items.length>0 && <>
        <div className="bag-sort-tools" data-simple={!collections}>
        <div className="copy-filter" role="group" aria-label="重复装备筛选">
          <button type="button" className="filter-native" title="只看本职业可用的武器与本命材质防具，不限等级"
            aria-label="本职武器与本命甲" aria-pressed={previewJob===p.jobId} onClick={()=>{clear();setShortcut(undefined);setSlot('all');setPreviewJob(previewJob===p.jobId?'all':p.jobId);}}>本职</button>
          {collections&&<><button type="button" aria-pressed={copies==='all'} onClick={()=>{clear();setCopies('all');setCountVault(false);}}>全部 <b>{scoped.length}</b></button>
          <button type="button" aria-pressed={copies==='duplicates'} onClick={()=>{clear();setCopies('duplicates');}}>重复 <b>{byCopy.duplicates.length}</b></button>
          {!vault && <button type="button" aria-pressed={copies==='spares'} onClick={()=>{clear();setCopies('spares');}}>多余 <b>{byCopy.spares.length}</b></button>}
          {!vault && <select aria-label="金库收录筛选" className="tide-select" value={collection}
            onChange={e=>{clear();setCollection(e.target.value as VaultFilter);}}>
            <option value="any">金库不限</option>
            <option value="missing">未收录</option>
            <option value="stored">已收录</option>
          </select>}
          {vault && <span>{groups.size} 款 · 多出 {items.length-groups.size} 件</span>}</>}
        </div>
        {!vault && <div className="vault-actions">
          <label className="vault-unique"><input type="checkbox" checked={props.uniqueVault}
            onChange={e=>props.setUniqueVault(e.target.checked)}/> 只存未收录</label>
          {duplicateView && <label className="vault-unique"><input type="checkbox" checked={countVault}
            onChange={e=>{clear();setCountVault(e.target.checked);}}/> 金库也算保留</label>}
          <button className="tide-btn" disabled={!filtered.length}
            onClick={()=>setDepositScope(new Set(filtered.map(g=>g.uid)))}>批量存新款</button>
        </div>}
        </div>
      </>}
      {!!items.length && <div className="gear-hint"><b>{filtered.length} / {items.length} 件　</b>
        {previewJob!=='all'?JOB_LABELS_CN[previewJob].base+' · 本职武器与本命甲':vault?'金库对比 · 取回后再穿戴':duplicateView?vaultCounts?'金库已有同款时，行囊可不留副本':'行囊每款至少留一件':shortcut==='offhand'?'选择可穿戴武器，点「设为副武器」登记':shortcut==='compare'?'点装备名切换试算对象':'点图标看详情 · 点名称固定对比'}</div>}
      {/* F19: Secondary Hot-Swap Weapon Registration Status Bar (F2 / R3, no 17th slot!) */}
      {!vault && (p.secondaryWeaponUid || slot==='weapon') && (() => {
        const sec = resolveRegisteredSecondaryWeapon(p);
        return (
          <div className="bag-row offhand" aria-label="副武器热切配置">
            <div>
              <strong>
                战斗切换　{swapKey} / R3 · 冷却 5 秒
              </strong>
              <div className="weapon-sub">
                主手 {p.equipped.weapon?gearName(p.equipped.weapon):'无'}　副手 {sec.weapon ? `+${sec.weapon.reinforceLevel} ${gearName(sec.weapon)} · Lv.${sec.weapon.levelReq} · 锻造 ${sec.weapon.refineLevel??0} 阶` : sec.missingOrInvalidReason ?? '未登记，点「设为副武器」登记'}
              </div>
            </div>
            {p.secondaryWeaponUid && (
              <button
                type="button"
                className="tide-btn"
                onClick={() => {
                  registerSecondaryWeapon(p, null);
                  changed('已解除副武器登记，武器留在行囊。');
                }}
              >
                解除副武器
              </button>
            )}
          </div>
        );
      })()}
      {!filtered.length && <div className="empty-path">
        <strong>{!valid?'等级范围无效':!items.length?(vault?'金库里还没有装备':'行囊里还没有备用装备'):
          shortcut==='offhand'?'暂无可登记的武器':shortcut==='compare'?'暂无可试算的装备':
          copies==='spares'?'没有多余装备':copies==='duplicates'?'没找到重复装备':slot!=='all'?'本部位暂无可替换装备': '没有符合筛选条件的装备'}</strong>
        <p>{!valid?'请输入 1 到 85 之间的等级，下限不能高于上限。':
          vault?'在行囊里点「存金库」，所有角色都可以取用。':
          shortcut==='offhand'?'将第二把本职业可穿戴的武器留在行囊，登记后可在战斗中切换。':
          shortcut==='compare'?'获得可穿戴的装备后，就能对比同一招式的伤害。':
          !items.length?'通关可获得装备，也可以按部位查找掉落地点。':
          copies==='spares'?'会保留每款装备、已登记的副武器和受保护的装备。':'换个部位或放宽筛选条件再试。'}</p>
        <div className="btn-row">
          {!!items.length && <button className="tide-btn" onClick={resetFilters}>显示全部</button>}
          {vault ? <button className="tide-btn" onClick={()=>openStorage(false)}>查看行囊</button> : <>
            {props.vault.length>0 && <button className="tide-btn" onClick={()=>openStorage(true)}>从金库取出</button>}
            {props.visit && <button className="tide-btn" onClick={()=>props.visit({sub:'inventory',section:'sources',gearSlot:slot==='all'?undefined:slot})}>查装备来源</button>}
            {shortcut==='offhand'?<button className="tide-btn active" onClick={()=>props.visit?.({sub:'workshop'})}>去制作武器</button>:
              props.openMap && <button className="tide-btn active" onClick={props.openMap}>去出征</button>}
          </>}
        </div>
      </div>}
      {fixed && !vault && <div className="pin-bar"><span>固定对比　<b>{gearLabel(fixed)}</b></span>
        <button type="button" className="info-quiet" onClick={clear}>返回列表</button></div>}
      <div className="bag-list" ref={list} key={vault?'vault':'inventory'}>
        {filtered.map(item=>{
          const reason=equipReason(p,item), tag=gearFlags(p,item);
          const held=fixed===item;
          const expanded=held || management===item.uid;
          const kind=kinds.get(item.uid)!,count=groups.get(kind)?.length??1;
          const storedCount=stored.get(kind)?.length??0;
          const blocked= props.uniqueVault && storedCount>0;
          const affinity=fitTag(p,item);
          const upgrade=upgradeDestination(item);
          const price=upgrade?epicUpgradePrice(p,item.templateId):undefined;
          const nextStep=price?price.blocked?'升阶碎片 '+price.have+'/'+price.fragments:vault?'取回可升阶':'可升阶':
            upgrade?'攻坚升阶':'';
          const protectedWeapon=!vault && !checkSecondaryWeaponLifecycleGuard(p,item.uid,'vault_deposit').allowed;
          const honor=HONOR_FOUR_SLOTS.includes(gearSlot(item));
          return <div key={item.uid} className="bag-row inventory-row" data-rarity={item.rarity} {...inspect(item.uid)}
            data-preview={candidate===item} data-fixed={held}>
            <div className="gear-identity">
            <button type="button" className="gear-icon-button" title="查看装备详情" aria-label={'查看装备详情 · '+gearName(item)}
              onClick={()=>showInfo(item,{context:vault?'金库对比':'行囊装备',source:()=>sourceFor(item)})}>
              <EquipmentIcon id={item.templateId} reinforceLevel={item.reinforceLevel}/>
            </button>
            <button type="button" className="gear-pick" title={compactEffect(item)} aria-pressed={held} onClick={()=>pin(item.uid)}>
              <span className="item-title">
                <strong data-quality={item.rarity} title={gearName(item)}>{gearLabel(item)}</strong>
                {(count>1 || (!vault && storedCount>0)) && <span className="copy-badges">
                  {count>1 && <span>同款 ×{count}</span>}
                  {!vault && (count>1 || (vaultCounts && storedCount>0)) && <span className={spares.has(item.uid)?'spare':'keeper'}>
                    {spares.has(item.uid)?'多余':(tag || HONOR_FOUR_SLOTS.includes(gearSlot(item)))?'已保护':'保留一件'}
                  </span>}
                  {!vault && storedCount>0 && <span>金库 ×{storedCount}</span>}
                </span>}
                <small>Lv.{item.levelReq} · <b data-quality={item.rarity}>{gearGrades[item.rarity]}</b> · {itemKind(item)} {tag}{protectedWeapon && ' · 先解除登记再穿戴或转存'}{reason && ' · '+reason}</small>
                {(affinity||upgrade)&&<small className="item-affinity" data-foreign={!!reason}>
                  {[affinity,nextStep].filter(Boolean).join(' · ')}</small>}
              </span>
            </button>
            </div>
            <div className="btn-row item-primary">
              <button className="tide-btn" title="固定对比，展开技能与连段试算" aria-pressed={held} onClick={()=>pin(item.uid)}>{held?'收起':'比较'}</button>
              {vault ? <button className="tide-btn active" onClick={()=>{clear();props.withdraw(item.uid);}}>取回背包</button> :
              <button className="tide-btn active" disabled={!!reason||protectedWeapon} title={protectedWeapon?'请先解除副武器登记':reason}
                onClick={()=>equip(item)}>装备</button>}
              {!vault && !held && <button type="button" className="tide-btn" aria-expanded={expanded}
                title="副武器、强化、附魔、存金库和分解"
                onClick={()=>setManagement(expanded?undefined:item.uid)}>{expanded?'收起管理':'管理'}</button>}
            </div>
            {!vault && (expanded || duplicateView || shortcut==='offhand') && <div className="btn-row item-actions">
                {item.slot === 'weapon' && (expanded || shortcut==='offhand') && (
                  <button
                    type="button"
                    className={`tide-btn ${p.secondaryWeaponUid === item.uid ? 'primary' : ''}`}
                    disabled={!!reason && p.secondaryWeaponUid !== item.uid}
                    title={reason || '战斗中用 ' + swapKey + ' / R3 切换，副武器仍留在背包'}
                    onClick={() => {
                      const nextUid = p.secondaryWeaponUid === item.uid ? null : item.uid;
                      const res = registerSecondaryWeapon(p, nextUid);
                      changed(
                        res.ok
                          ? nextUid
                            ? `已将「${gearName(item)}」登记为副武器（${swapKey} / R3）`
                            : '已解除热切副武器登记。'
                          : `⚠ ${res.reason}`,
                      );
                    }}
                  >
                    {p.secondaryWeaponUid === item.uid ? '解除登记' : '设为副武器'}
                  </button>
                )}
                {expanded && !honor && <>
                  <button type="button" className="tide-btn" onClick={()=>props.openForge?.(gearSlot(item),item.uid)}>强化</button>
                  <button type="button" className="tide-btn" onClick={()=>props.openEnchant?.(gearSlot(item),item.uid)}>附魔</button>
                  {upgrade&&<button type="button" className="tide-btn" onClick={()=>props.visit(upgrade)}>升阶</button>}
                  {canChangeMaterial(item)&&<button type="button" className="tide-btn" onClick={()=>props.openMaterial?.(item)}>转甲</button>}
                </>}
                {(expanded || duplicateView) && <>
                <button className="tide-btn" disabled={blocked || protectedWeapon}
                  title={protectedWeapon?'先解除副武器登记':blocked?'关闭“只存未收录”可手动存入同款':undefined}
                  onClick={()=>{clear();props.deposit(item.uid);}}>{blocked?'金库已有':'存金库'}</button>
                <button className="tide-btn" disabled={honor || protectedWeapon || (duplicateView && !spares.has(item.uid))}
                  title={protectedWeapon?'先解除副武器登记':honor?'荣誉外观不能分解':undefined}
                  onClick={()=>setRecycle(item.uid)}>分解</button>
                </>}
            </div>}
            {held && !vault && <DamageTrial profile={p} recentInputs={props.recentInputs} clubFourStatBonus={props.clubFourStatBonus} item={item} core={core} world={world}
              key={item.uid+'-'+(p.extendedEquipped?.[gearSlot(item)]?.uid??'empty')}/>}
          </div>;
        })}
      </div>
    </section>
    <GearComparePanel core={core} sourceFor={sourceFor} profile={p} item={candidate} inspect={showSlot} world={world} pinned={!!fixed && fixed===candidate} unpin={clear}/>
    {decision&&<DecisionDialog decision={decision} close={()=>ask(undefined)}/>}
    {honorsOpen && <HonorRewards profile={p} vault={props.vault} world={world}
      focus={honorsOpen==='all'?undefined:honorsOpen} close={()=>setHonorsOpen(undefined)}
      changed={changed} withdraw={props.withdraw} go={props.go}/>}
    {plansOpen && <EquipmentPlans profile={p} core={core} world={world} vault={props.vault}
      recentInputs={props.recentInputs} clubFourStatBonus={props.clubFourStatBonus} changed={changed} close={()=>setPlansOpen(false)}/>}
    {depositScope && <VaultDepositDialog profile={p} vault={props.vault} scope={depositScope}
      close={()=>setDepositScope(undefined)} deposit={ids=>{clear();setDepositScope(undefined);void props.depositMissing(ids);}}/>}
    {recycle!==null && <DisassemblyDialog request={recycle} profile={p} vault={props.vault} close={()=>setRecycle(null)}
      done={(message, actionSound)=>{clear();setRecycle(null);changed(message, actionSound);}}/>}
  </div>;
}

export function Inventory(props:Props) {
  const {profile:p,world,go,changed}=props;
  return <>
    {!props.sources?<EquipmentStation {...props}/>:<div className="gear-extras" data-town-section="sources">
      <GearSourceGuide initialSlot={props.initialSlot} initialTemplate={props.initialTemplate} visit={props.visit} profile={p} world={world} go={go} changed={changed} vault={props.vault} openWorkshop={props.openWorkshop} focusGoal={props.focusGoal} onTarget={props.onTarget}/>
      <section className="section-card honor-collection">
        <div className="section-label">旅程纪念 · 荣誉外观</div>
        <p className="gear-note">通关指定关卡后即可领取。穿戴后生效，决斗场除外。</p>
        <button className="tide-btn active" onClick={()=>props.visit({action:'honors'})}>查看与领取荣誉外观</button>
        {honorGear.map(g=>g.dropSource?.kind==='honor' && <div className="worn-item" key={g.id}>
          <EquipmentIcon id={g.id}/><div><strong>{gearName(g)}</strong><small>Lv.{g.levelReq} · {world.dungeonById[g.dropSource.dungeonId].name}</small></div>
          <small>{honorAvailable(p,g)?'可领取':p.worldMilestones.includes(g.id)?'已领取':'待解锁'}</small>
        </div>)}
      </section>
    </div>}
  </>;
}
