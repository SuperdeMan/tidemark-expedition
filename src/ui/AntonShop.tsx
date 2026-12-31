import { JOB_LABELS_CN } from './jobNames';
import { caption, gearName, gearDescription } from '@core/displayNames';
import {useEffect,useRef,useState} from 'react';
import {antonFirstReward,avariceStatsShown,avariceUpgrades,giantSet,legacyShengyao,upgradeCost,upgradeTargets} from '@core/antonEquipment';
import {weaponTypeName} from '@core/relics';
import {canClaimAntonPiece,claimAntonPiece,craftAntonGear,fitsJobWeapon,
  type GearTemplate,type OwnedGearInstance,type PlayerCampaignProfile} from '@core/progression';
import type {M1CampaignData} from '@core/m1Data';
import {EquipmentIcon} from './WorldArtUI';
import {GearInfoButton} from './GearBook';
import type {CommitUpgrade} from './gearUpgrade';
import {gearNameMatches,weaponSearchKey} from './weaponReference';
import {itemEffect} from './gearPresentation';

const filters =['初烬','岩魄','吞潮','无尽','曜心','升阶'] as const;
type Category=typeof filters[number];
function category(item:GearTemplate):Category {
  if(giantSet.has(item.id))return '岩魄';
  if(item.slot==='weapon')return item.id.startsWith('m4_savior_')?'初烬':'曜心';
  return avariceUpgrades.has(item.id)?'吞潮':'无尽';
}
const short=(name:string)=>name.split(' (')[0];
const number=(value:number)=>value.toLocaleString('zh-CN');

export function AntonShop({profile:p,world,vault,changed,target,upgrade,initialUpgrade,initialUid}:{
  profile:PlayerCampaignProfile;world:M1CampaignData;vault:readonly OwnedGearInstance[];changed:(msg:string)=>void;
  target?:GearTemplate;upgrade:CommitUpgrade;initialUpgrade?:boolean;initialUid?:string;
}){
  const free=canClaimAntonPiece(p);
  const shop=useRef<HTMLElement>(null);
  const legacy=target?.id===legacyShengyao;
  const [tab,setTab]=useState<Category>(legacy||initialUpgrade?'升阶':target?category(target):free?'吞潮':'初烬');
  const [ownJob,setOwnJob]=useState(!target||fitsJobWeapon(p.jobId,target));
  const [query,setQuery]=useState(target&&!legacy?short(gearName(target)):'');
  useEffect(()=>{
    if(target)shop.current?.scrollIntoView({block:'nearest'});
  },[target]);
  useEffect(()=>{
    if(!initialUid)return;
    shop.current?.querySelector<HTMLElement>('[data-original=true]')?.scrollIntoView({block:'nearest'});
  },[initialUid]);
  const [pending,setPending]=useState('');
  const [receipt,setReceipt]=useState('');
  const [remake,setRemake]=useState<Record<string,string>>({});
  const owned=Object.values({...p.extendedEquipped,weapon:p.extendedEquipped?.weapon??p.equipped.weapon})
    .filter((i):i is OwnedGearInstance=>!!i);
  const catalog = new Map(world.gearPool.map(g=>[g.id,g]));
  const recipes=world.antonRecipes.map(r=>({...r,item:catalog.get(r.targetGearId)!}));
  const beans=p.materials.antonSoulFragments??0,gold=p.materials.gold;
  const switchTo=(next:Category)=>{setTab(next);setQuery('');setPending('');setReceipt('');};
  const done=(msg:string)=>{setReceipt(msg);setPending('');changed(msg);};
  const job=JOB_LABELS_CN[p.jobId];
  const wearable=(g:GearTemplate)=>fitsJobWeapon(p.jobId,g);
  const weaponTab=tab==='初烬'||tab==='曜心';
  const rank=(g:GearTemplate)=>g.weaponSubType&&wearable(g)?job.allowedWeapons.indexOf(g.weaponSubType):99;
  const search=weaponSearchKey(query);
  const listing=recipes.filter(r=>category(r.item)===tab && (!weaponTab ||
    ((!ownJob||wearable(r.item)) && gearNameMatches(r.item,search)))).sort((a,b)=>rank(a.item)-rank(b.item));
  const conversions=recipes.map(r=>r.item).filter(g=>category(g)==='曜心'&&wearable(g)).sort((a,b)=>rank(a)-rank(b));
  const upgrades=[...owned,...p.inventory].flatMap(source=>{
    if(source.templateId!==legacyShengyao)return upgradeTargets(source.templateId).map(id=>({source,id}));
    const target=conversions.find(g=>g.id===remake[source.uid])??conversions[0];
    return target?[{source,id:target.id}]:[];
  });
  function action(key:string,label:string,material:number,price:number,apply:()=>void){
    const missing=[beans<material && (material-beans)+' 红豆',gold<price && number(price-gold)+' 金币'].filter(Boolean).join('、');
    const confirm=pending===key;
    return <div className={confirm?'epic-confirm':'btn-row'}>
      <span>{price?material+' 红豆 · '+number(price)+' 金币':label==='改型'?'免费 · 改型后只限对应职业':'每角色一次'}
        {missing && <small>还缺 {missing}</small>}</span>
      {confirm && <button className="tide-btn" onClick={()=>setPending('')}>取消</button>}
      <button disabled={!!missing} className="tide-btn primary" onClick={()=>confirm?apply():setPending(key)}>
        {confirm?'确认'+label:label}
      </button>
    </div>;
  }
  function details(g:GearTemplate,source?:OwnedGearInstance){
    const count = (list:readonly OwnedGearInstance[])=>list.filter(i=>i.templateId===g.id).length;
    return <>
      <EquipmentIcon id={g.id} large/>
      <div>
        <strong data-quality={g.rarity}>{short(gearName(g))}</strong>{' '}
        <GearInfoButton compact item={g} context={source?caption("烬背巨兽升阶"):caption("烬背巨兽兑换")} upgradeFrom={source}>
          {source?'升阶预览':'详情'}
        </GearInfoButton>
        <small>{g.weaponSubType&&weaponTypeName(g.weaponSubType)+' · '}{!wearable(g)?'本职业不可穿戴 · ':''}已穿 {count(owned)}　行囊 {count(p.inventory)}　金库 {count(vault)}</small>
      </div>
      <div className="anton-stats">
        {!avariceStatsShown.has(g.id) ? <b>物攻 {g.physAtk}　魔攻 {g.magAtk}　独立 {g.indepAtk}　力智 {g.str}　暴击 {g.critPct}%{g.hpBonus?'　生命 '+g.hpBonus:''}</b>:null}
        <small>{g.slot==='weapon'?itemEffect(g):gearDescription(g)}</small>
      </div>
    </>;
  }
  return <section ref={shop} className="section-card epic-catalog anton-shop" aria-label={caption("烬背巨兽兑换台")}>
    <div className="section-label"><span>{caption("烬背巨兽兑换台")}</span><span>红豆 {beans}　金币 {number(gold)}</span></div>
    <div className="epic-shares">
      {free?<button className="tide-btn active" onClick={()=>switchTo('吞潮')}>{caption("首通可领 · 吞潮五选一")}</button>:
        p.worldMilestones.includes(antonFirstReward)?caption("首通吞潮已领取"):caption("攻坚首通 · 免费自选一件吞潮")}
      <div>最终金牌有 <b>32%</b> {caption("概率额外获得史诗，初烬和吞潮各占一半。")}</div>
    </div>
    <div className="epic-tabs" role="group" aria-label="兑换分类">
      {filters.map(t=><button key={t} className="tide-btn" aria-pressed={t===tab} onClick={()=>switchTo(t)}>
        {caption(t)}<small>{t==='升阶'?upgrades.length:recipes.filter(r=>category(r.item)===t).length}</small>
      </button>)}
    </div>
    {weaponTab && <div className="forge-selectors">
      <label><input type="checkbox" checked={ownJob} onChange={()=>{setOwnJob(!ownJob);setPending('');}}/> 本职业 · {job.base}</label>
      <input aria-label={'搜索'+caption(tab)+'武器'} className="tide-select" value={query} placeholder="搜索武器类型" onChange={e=>{setQuery(e.target.value);setPending('');}}/>
    </div>}
    {tab==='曜心' && <p>{caption("直接兑换不消耗初烬。已有同类初烬可在「升阶」补差价，保留原件打造。旧版通用曜心可在该页免费改型。")}</p>}
    {tab==='岩魄' && <p>{caption("岩魄三件成套，可逐件补差价升为吞潮。升级任意一件将失去三件套效果。")}</p>}
    {(tab==='吞潮'||tab==='无尽') && <p>{caption("已有吞潮可在「升阶」补差价。魔法石可选全属强或力智与生命。")}</p>}
    {tab==='升阶' && <p>{caption("初烬 → 同类曜心，岩魄 → 吞潮 → 无尽。保留强化、锻造、保底、附魔和配装。金库装备需先取回。")}</p>}
    {receipt && <div className="anton-receipt" role="status">{receipt}</div>}
    <div className="epic-list" key={tab}>
      {tab==='升阶'?upgrades.map(({source,id})=>{
        const cost=upgradeCost(source.templateId,id)!;
        const next=catalog.get(cost.targetGearId)!;
        const convert=source.templateId===legacyShengyao;
        return <article key={source.uid+id} className="epic-entry" data-item={id} data-original={source.uid===initialUid}>
          <div className="anton-source">{owned.includes(source)?'已穿戴':'行囊 #'+(p.inventory.indexOf(source)+1)} · +{source.reinforceLevel} {short(gearName(source))}
            {source.enchantCardId?' · '+world.cardById[source.enchantCardId]?.name:''} ↓</div>
          {giantSet.has(source.templateId) && <small className="anton-source">{caption("升阶后该件不再计入岩魄套装")}</small>}
          {convert&&<label className="anton-source">改为　
            <select aria-label={caption("旧版曜心改型")} className="tide-select" value={id} onChange={e=>{
              setRemake({...remake,[source.uid]:e.target.value});setPending('');
            }}>
              {conversions.map(g=><option key={g.id} value={g.id}>{gearName(g)}</option>)}
            </select>
          </label>}
          {details(next,source)}
          {action(source.uid+id,convert?'改型':'升阶',cost.materialCost,cost.goldCost,()=>{
            setPending('');
            upgrade(source,next,(error,upgraded)=>setReceipt(upgraded?
              (convert?'改型':'升阶')+'完成 · +'+upgraded.reinforceLevel+' '+short(gearName(upgraded)):error??'未能升阶'));
          })}
        </article>;
      }):listing.map(({item:g,...rec})=><article className="epic-entry" key={g.id} data-item={g.id}>
        {details(g)}
        {tab==='吞潮' && free && action(g.id+'-claim','免费领取',0,0,()=>{
          const item=claimAntonPiece(p,g.id,world.gearPool);
          done(item?'首通奖励已放入行囊 · '+short(gearName(item)):'奖励已领取，请查看行囊');
        })}
        {action(g.id,'兑换',rec.materialCost,rec.goldCost,()=>{
          const result=craftAntonGear(p,rec,world.gearPool);
          done(result.success?'已放入行囊 · '+short(gearName(g)):result.reason!);
        })}
      </article>)}
      {(tab==='升阶'?!upgrades.length:!listing.length) && <p className="bag-empty">
        {tab==='升阶'?caption("尚无可升阶的初烬、岩魄、吞潮或旧版曜心原件"):'没有匹配的'+caption(tab)+'武器，请检查关键词或本职业筛选。'}
      </p>}
    </div>
  </section>;
}
