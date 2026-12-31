import { JOB_LABELS_CN } from './jobNames';
import { cardName, caption } from '@core/displayNames';
import {lazy,Suspense,useContext,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {EPIC_UPGRADES,EPIC_UPGRADE_COST,EPIC_UPGRADE_FRAGMENTS,EPIC_FRAGMENT_CRAFT,
  epicUpgradePrice,epicUpgradeRoute,epicPiecesNeeded,validEpicPair} from '@core/epicUpgrade';
import {outfitStats,projectOutfit,elementLabels,weaponTracks} from '@core/gearInsights';
import type {SimulationConfigData} from '@core/simulation';
import {fitsJobWeapon,instantiateGear,upgradedGear,type PlayerCampaignProfile,type OwnedGearInstance as Item,type GearTemplate} from '@core/progression';
import type {M1CampaignData} from '@core/m1Data';
import {weaponTypeName} from '@core/relics';
import {GearInfoButton} from './GearBook';
import {EquipmentIcon,gearLabel} from './WorldArtUI';
import {itemEffect,gearMatches,num,changeClass,signed} from './gearPresentation';
import {weaponSearchKey} from './weaponReference';
import {DecisionDialog,type Decision} from './DecisionDialog';
import {SaveState} from './SaveState';
import type {Destination} from './townDirectory';
import {trialContractHint,type CommitUpgrade} from './gearUpgrade';
import type {LastTrial} from './UpgradeTrial';
import {useTownField,useTownScroll} from './TownTrail';
import './epic-upgrade.css';

const UpgradeTrial=lazy(()=>import('./UpgradeTrial'));
const groups=[['mine','本职'],['owned','有原件'],['all','全部']] as const;
const cost=EPIC_UPGRADE_COST,craft=EPIC_FRAGMENT_CRAFT;
type Group=typeof groups[number][0];
const statRows=[['physAtk','物攻'],['magAtk','魔攻'],['indepAtk','独立'],['str','力智'],['critPct','暴击']] as const;
interface Original {template:GearTemplate;key:string;where:string;item?:Item;stored?:boolean}
function describe(g:Item,world:M1CampaignData){
  return '强化 +'+g.reinforceLevel+' · 锻造 +'+(g.refineLevel??0)+
    (g.enchantCardId?' · '+(world.cardById[g.enchantCardId]?cardName(world.cardById[g.enchantCardId]).split(' (')[0]:'已附魔'):'');
}

export function EpicUpgradePanel({profile:p,core,world,vault,initialTemplate,initialUid,visit,upgrade,clubBonus}:{
  profile:PlayerCampaignProfile;core:SimulationConfigData;world:M1CampaignData;vault:readonly Item[];clubBonus:number;
  initialTemplate?:string;initialUid?:string;visit:(to:Destination)=>void;upgrade:CommitUpgrade;
}){
  const job=JOB_LABELS_CN[p.jobId],worn=p.extendedEquipped?.weapon??p.equipped.weapon;
  const catalog=useMemo(()=>new Map(world.gearPool.map(g=>[g.id,g])),[world]);
  const tracks=weaponTracks(p.jobId,core,world);
  const initial=initialTemplate?epicUpgradeRoute(initialTemplate):undefined;
  const [group,setGroup]=useTownField<Group>('upgradeGroup',initial&&!job.allowedWeapons.includes(initial.type)?'all':'mine');
  const [search,setSearch]=useTownField<string>('upgradeSearch','');
  const [chosen,select]=useTownField('upgradeSource',initial?.sourceTemplateId??'');
  const [uid,setUid]=useTownField('upgradeUid',initialUid??'');
  const [receipt,setReceipt]=useState<{message:string;item?:Item}>();
  const [decision,ask]=useState<Decision>();
  const [trial,setTrial]=useState(false);
  const [report,setReport]=useState<LastTrial & {key:string}>();
  const list=useRef<HTMLDivElement>(null);
  useTownScroll(list,'upgradeScroll');
  const busy=useContext(SaveState)!=='ready';
  const key=weaponSearchKey(search);
  const copies=new Map<string,Original[]>();
  const add=(item:Item,where:string)=>{
    if(item.slot!=='weapon')return;
    const template=catalog.get(item.templateId);
    if(!template)return;
    const records=copies.get(item.templateId)??[];
    records.push({template,key:item.uid,item,where});
    copies.set(item.templateId,records);
  };
  if(worn)add(worn,'已穿戴');
  p.inventory.forEach((item,i)=>add(item,'行囊 #'+(i+1)+(item.uid===p.secondaryWeaponUid?' · 副武器':'')));
  const stored=new Set(vault.map(g=>g.templateId));
  const routes=EPIC_UPGRADES.flatMap(route=>{
    const to=catalog.get(route.targetTemplateId),peer=catalog.get(route.pursuit);
    if(!to||!peer)return [];
    const inputs=route.sources.flatMap(id=>{
      const from=catalog.get(id);
      return from&&validEpicPair(from,to)?[from]:[];
    });
    if(!inputs.length)return [];
    const originals=inputs.flatMap(g=>copies.get(g.id)??[]);
    const previews:Original[]=inputs.filter(g=>!copies.has(g.id)).map(template=>({
      key:'preview:'+template.id,template,stored:stored.has(template.id),where:stored.has(template.id)?'共享金库':'未持有',
    })).sort((a,b)=>Number(b.stored)-Number(a.stored));
    const options=[...originals,...previews];
    const rank=job.allowedWeapons.indexOf(route.type);
    const active=originals.some(s=>s.item===worn);
    const best=options[0],price=epicUpgradePrice(p,best.template.id)!;
    const ready=!!best.item&&!price.blocked;
    const priority=(ready?0:active?1:originals.length?2:best.stored?3:4)*100+(rank<0?80:rank);
    return [{...route,to,peer,options,originals,best,priority,own:rank>=0,ready,price}];
  }).sort((a,b)=>a.priority-b.priority);
  const byGroup={mine:routes.filter(r=>r.own),owned:routes.filter(r=>r.originals.length||r.best.stored),all:routes};
  const results=byGroup[group].filter(r=>!key||gearMatches(r.to,key)||gearMatches(r.peer,key)||r.options.some(o=>gearMatches(o.template,key)));
  const selected=results.find(r=>r.sourceTemplateId===chosen)??results[0];
  const selectedId=selected?.sourceTemplateId;
  useLayoutEffect(()=>{
    list.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  },[selectedId,group]);
  const choose=(id:string)=>{select(id);setUid('');setReceipt(undefined);};
  const source=selected?.options.find(s=>s.key===uid)??
    (key&&selected&&!gearMatches(selected.to,key)?selected.options.find(s=>gearMatches(s.template,key)):undefined)??
    (selected&&initialTemplate&&chosen===initial?.sourceTemplateId&&initialTemplate!==selected.sourceTemplateId?
      selected.options.find(s=>s.template.id===initialTemplate):undefined)??selected?.best;
  const from=source?.template;
  const resultNote=report&&report.key===source?.key?report:undefined;
  const contractHint=resultNote?trialContractHint(p,resultNote.contract):'';
  const price=from?epicUpgradePrice(p,from.id):undefined;
  const direct=!!price&&price.have>=craft.fragments;
  const elementNote=useMemo(()=>{
    if(!from||!selected?.own)return '';
    const equipped=source?.item??instantiateGear(from,'sample:'+from.id);
    const result=upgradedGear(equipped,selected.to);
    const before=outfitStats(projectOutfit(p,[equipped]),world,core);
    const after=outfitStats(projectOutfit(p,[result]),world,core);
    const lost=before.offense.appliedElements.filter(e=>!after.offense.appliedElements.includes(e));
    const colors={fire:'红',light:'白',ice:'蓝',dark:'黑'};
    return lost.map(e=>'武器将失去'+elementLabels[e]+'属性攻击。'+(after.stats[e]>0?'换后仍有 '+after.stats[e]+' 点'+elementLabels[e]+'强，':'')+
      '可用'+colors[e]+'晶契约或附魔补回攻击属性。').join(' ');
  },[p,core,world,from,selected?.to,selected?.own,source?.item]);
  const warnBeforeSpending=!!(contractHint||resultNote?.loss||(!resultNote&&elementNote));
  const preferred=selectedId===from?.id;
  const toBook=(target:GearTemplate)=>visit({sub:'hell',gearTemplate:target.id});
  const sources=(target:GearTemplate)=>visit({sub:'inventory',section:'sources',gearTemplate:target.id});
  function confirm(){
    if(!selected||!source?.item||!price||price.blocked||busy)return;
    const {item,where}=source,{to}=selected;
    const foreign=!fitsJobWeapon(p.jobId,to);
    ask({title:'确认升阶为「'+gearLabel(to)+'」？',confirm:'确认升阶',danger:foreign||direct||!!elementNote||warnBeforeSpending,
      message:<>
        <p><b>{where}　{gearLabel(item)}</b>　{describe(item,world)}</p>
        <p>改造这件原件，保留强化、锻造、保底、附魔和配装登记。原特效将被替换，无法还原。</p>
        <p>原特效　{itemEffect(item)}</p>
        <p className="gear-gain">新特效　{itemEffect(to)}</p>
        {elementNote&&<p className="gear-loss">{elementNote}</p>}
        {resultNote&&<p className={resultNote.loss?'gear-loss':'gear-gain'}>
          最近试算　{resultNote.scenario}　伤害 {resultNote.relative}。试算不会改动实际契约。</p>}
        {contractHint&&<p className="gear-loss">{contractHint}</p>}
        {statRows.filter(([stat])=>item[stat]>to[stat]).map(([stat,label])=><p className="gear-loss" key={stat}>
          {label}原值　{item[stat]} → {to[stat]}{stat==='critPct'?'%':''}</p>)}
        <p>{item===worn?'升阶后继续穿戴。':item.uid===p.secondaryWeaponUid?'仍是副武器，主武器不变。':'成品留在行囊，当前穿戴不变。'}</p>
        {foreign&&<p className="gear-loss">{job.base}无法使用这类武器，可存入共享金库交给其他角色。</p>}
        <p>{gearLabel(to)}碎片　{price.have} → {price.have-price.fragments}　消耗 {price.fragments} 片<br/>
          神器灵魂　{p.materials.uniqueSouls} → {p.materials.uniqueSouls-cost.uniqueSoulsCost}<br/>
          金币　{num(p.materials.gold)} → {num(p.materials.gold-cost.goldCost)}</p>
        {direct&&<p className="gear-loss">已有 {craft.fragments} 片，可到图鉴另花 {num(craft.gold)} 金币合成，保留原件。合成的新武器不继承打造。</p>}
      </>,
      apply:()=>upgrade(item,to,(error,result)=>{
        if(!result){setReceipt({message:error??'未能升阶，请重新选择。'});return;}
        setUid('');
        select(selected.sourceTemplateId);setReport(undefined);
        setReceipt({message:'升阶完成 · '+where+' · +'+result.reinforceLevel+' '+gearLabel(result)+'　剩余碎片 '+(price.have-price.fragments),item:result});
      }),
    });
  }
  return <section className="epic-upgrade" aria-label="史诗武器升阶" data-town-section="great">
    <header className="section-card up-intro">
      <div><strong>{caption("瑟琳 · 史诗升阶")}</strong><small>同类 50 级史诗 → 85 级　·　指定原件需 {EPIC_UPGRADE_FRAGMENTS.preferred} 片，其他需 {EPIC_UPGRADE_FRAGMENTS.other} 片</small></div>
      <button type="button" className="tide-btn" title={caption("初烬升曜心，岩魄与吞潮升阶")}
        onClick={()=>visit({sub:'anton',section:'raidshop',raidUpgrade:true})}>{caption("攻坚升阶 · 初烬、岩魄、吞潮 ›")}</button>
    </header>
    {receipt&&<div className="up-receipt" role="status" data-success={!!receipt.item}>
      {receipt.message}{receipt.item&&<GearInfoButton compact item={receipt.item} context="升阶成品">查看成品 ›</GearInfoButton>}
    </div>}
    <div className="up-main">
      <section className="section-card up-catalog" aria-label="升阶路线">
        <div className="up-tabs" role="group" aria-label="路线范围">
          {groups.map(([id,title])=><button type="button" key={id} aria-pressed={group===id}
            onClick={()=>{setGroup(id);choose('');}}>{title} <b>{byGroup[id].length}</b></button>)}
        </div>
        <input type="search" className="tide-select" aria-label="搜索升阶路线" placeholder="原件、成品、类型、特效" value={search}
          onChange={e=>{setSearch(e.target.value);choose('');}}/>
        <div className="up-list" ref={list}>
          {results.map(({sourceTemplateId,to,type,price:base,ready,best,own})=>{
            const current=sourceTemplateId===selectedId?source:undefined;
            const required=current&&price?price:base;
            const shown=current??best;
            const available=current?!!current.item&&!required.blocked:ready;
            return <button type="button" key={type}
            data-weapon={type} aria-pressed={sourceTemplateId===selectedId} onClick={()=>choose(sourceTemplateId)}>
            <EquipmentIcon id={to.id}/>
            <span><small>{weaponTypeName(type)}{!own?' · 异职':''}
              <em data-ready={available}>{available?'可升阶':shown.item?'已有原件':shown.stored?'金库可取':'缺原件'}</em></small>
              <b>{gearLabel(to)}</b><small>成品碎片　{required.have} / {required.fragments}</small>
            </span>
          </button>;})}
          {!results.length&&<p>当前范围没有匹配路线。</p>}
        </div>
      </section>
      {selected&&source&&from&&price?<section className="section-card up-details" aria-label="升阶预览">
        <div className="up-pick">
          <span>{job.base}　·　{weaponTypeName(selected.type)}</span>
          <label>原件
            <select className="tide-select" aria-label="升阶原件" value={source.key} onChange={e=>{setUid(e.target.value);setReceipt(undefined);}}>
              {selected.options.map(opt=><option key={opt.key} value={opt.key}>
                {opt.where} · {gearLabel(opt.template)} · {epicPiecesNeeded(selected,opt.template.id)}片{opt.item?' · '+describe(opt.item,world):''}
              </option>)}
            </select>
          </label>
        </div>
        <div className="up-body" key={source.key+selectedId}>
          <div className="up-pair">
            <div><small>Lv.50 · {preferred?'指定原件':'同类原件'} · {source.where}</small>
              <EquipmentIcon id={from.id} large reinforceLevel={source.item?.reinforceLevel}/>
              <strong>{gearLabel(from)}</strong>
              <GearInfoButton compact item={source.item??from} context="升阶原件">原件详情 ›</GearInfoButton>
            </div>
            <span>➜</span>
            <div><small>Lv.85 · {selected.own?'本职可用':'异职武器'}</small>
              <EquipmentIcon id={selected.to.id} large reinforceLevel={source.item?.reinforceLevel}/>
              <strong>{gearLabel(selected.to)}</strong>
              <GearInfoButton compact item={selected.to} context="升阶成品预览" upgradeFrom={source.item}>
                {source.item?'查看继承后的属性 ›':'成品详情 ›'}</GearInfoButton>
            </div>
          </div>
          <div className="up-values" aria-label="原件升阶基础变化">{statRows.map(([stat,label])=>{
            const old=source.item?.[stat]??from[stat],delta=selected.to[stat]-old,unit=stat==='critPct'?'%':'';
            const priority=selected.own&&tracks.some(t=>t.key===stat);
            return <div key={stat} data-focus={priority}><small>{label}{priority?' · 本职':''}</small><span>{old}{unit} → {selected.to[stat]}{unit}</span>
              <b className={changeClass(delta)}>{signed(delta)}{unit}</b></div>;
          })}</div>
          <div className="up-affix">
            <div><b>原特效</b>{itemEffect(source.item??from)}</div>
            <div><b>升阶后</b>{itemEffect(selected.to)}</div>
          </div>
          {elementNote&&<p className="up-notice">{elementNote}</p>}
          <p className="up-hint">{selected.hint}</p>
          <div className="up-peer">
            <small>同类深渊武器</small><GearInfoButton compact item={selected.peer} context="深渊对照">{gearLabel(selected.peer)} ›</GearInfoButton>
            <small>表中为基础值，打造可继承。</small>
          </div>
          {(copies.has(selected.to.id)||stored.has(selected.to.id))&&<p className="up-notice">已持有同款成品。继续升阶会得到另一把。</p>}
        </div>
        <div className="up-choice">
          <div className="up-spend">
            <div><span data-lack={price.have<price.fragments}>成品碎片 <b>{price.have}/{price.fragments}</b></span>
              <span data-lack={p.materials.uniqueSouls<cost.uniqueSoulsCost}>神器灵魂 <b>{p.materials.uniqueSouls}/{cost.uniqueSoulsCost}</b></span>
              <span data-lack={p.materials.gold<cost.goldCost}>金币 <b>{num(cost.goldCost)}</b></span></div>
            {resultNote?<span className={resultNote.loss?'gear-loss':'gear-gain'} title={resultNote.scenario}>
              上次试算 {resultNote.relative}</span>:<small>需 Lv.{cost.minLevel}</small>}
          </div>
          <div className="up-progress" aria-hidden="true">
            <i style={{width:Math.min(100,price.have/price.fragments*100)+'%'}}/>
          </div>
          <div className="up-reason" data-lack={!source.item||!!price.blocked||warnBeforeSpending}>
            {direct?'已攒够 '+craft.fragments+' 片。图鉴合成只需 '+num(craft.gold)+' 金币，可保留原件。':
             source.stored?'原件在共享金库，取回行囊后可使用。':
             !source.item?selected.originals.length?'当前仅预览，选择已持有的原件即可查看实际消耗。':'缺少原件。可直接给成品设心愿，攒 '+craft.fragments+' 片合成。':
             price.blocked||(resultNote?.loss?'这组试算伤害下降。建议保留原件或更换配装再试。':
             !resultNote&&elementNote?'攻击属性改变，伤害可能下降。建议先做同靶试算。':
             !contractHint&&'材料已齐，原件抵 '+(craft.fragments-price.fragments)+' 片。升阶后保留打造和登记。')}
            {direct&&!!source.item&&!!price.blocked&&'　'+price.blocked}
            {contractHint&&<span className="up-contract">{contractHint}
              <button type="button" onClick={()=>visit({sub:'workshop',section:'contract'})}>查看晶体契约 ›</button>
            </span>}
          </div>
          <div className="up-cta">
            {selected.own&&<button type="button" className={'tide-btn active'+(warnBeforeSpending&&!direct&&source.item?' primary':'')} disabled={p.level<cost.minLevel}
              title={p.level<cost.minLevel?'角色达到 Lv.85 后可用本职连段试算':'按所选原件的打造，对比升阶前后、深渊武器和攻坚武器'}
              onClick={()=>setTrial(true)}>同靶试算</button>}
            {source.stored?<button type="button" className="tide-btn" onClick={()=>visit({sub:'vault',gearTemplate:from.id})}>去金库取回</button>:
              <button type="button" className="tide-btn" onClick={()=>sources(from)}>原件来源</button>}
            <button type="button" className={'tide-btn '+(direct||!source.item?'primary':'')} onClick={()=>toBook(selected.to)}>
              {direct?'去图鉴合成':'成品心愿与合成'}</button>
            {source.item&&<button type="button" className={'tide-btn '+(direct||warnBeforeSpending?'':'primary')} disabled={!!price.blocked||busy}
              onClick={confirm}>升阶武器</button>}
          </div>
        </div>
        {trial&&<Suspense fallback={<div className="save-blocker">正在准备试算…</div>}>
          <UpgradeTrial core={core} world={world} profile={p} from={from} to={selected.to} peer={selected.peer}
            original={source.item} clubBonus={clubBonus} visit={visit} close={out=>{
              setTrial(false);
              if(out)setReport({...out,key:source.key});
            }}/>
        </Suspense>}
      </section>:<section className="section-card up-blank">
        <strong>{group==='owned'&&!search?'没有可升阶的原件':'没有匹配的升阶路线'}</strong>
        <p>{caption("可按武器类型查找原件和成品。初烬、岩魄与吞潮请前往攻坚升阶。")}</p>
        <button type="button" className="tide-btn" onClick={()=>{setGroup('all');setSearch('');choose('');}}>查看全部路线</button>
      </section>}
    </div>
    {decision&&<DecisionDialog decision={decision} close={()=>ask(undefined)}/>}
  </section>;
}
