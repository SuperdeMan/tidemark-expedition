import { JOB_LABELS_CN } from './jobNames';
import { gearName, cardName, stageName, monsterName, dropNames, caption } from '@core/displayNames';
import {useTownField} from './TownTrail';
import type {Destination} from './townDirectory';
import {avariceUpgrades,legacyShengyao,upgradeTargets} from '@core/antonEquipment';
import {weaponTypeName} from '@core/relics';
import {epicSetByPiece} from '@core/epicSets';
import {gearGoal} from '@core/gearGoal';
import {epicUpgradeRoute,EPIC_UPGRADE_COST,EPIC_UPGRADE_FRAGMENTS,epicPiecesNeeded} from '@core/epicUpgrade';
import { useEffect,useRef,useState } from 'react';
import { CURRENT_WEAPON_RULES } from '@core/types';
import {GearInfoButton} from './GearBook';
import {gearMatches,itemEffect} from './gearPresentation';
import { ALL_SIXTEEN_GEAR_SLOTS,EXTENDED_SLOT_LABELS_CN,fitsJobWeapon,type ExtendedGearSlot } from '@core/progression';
import { gearSlot } from '@core/expeditionGear';
import { fieldGearPool, flipGearPools, journeyGearPool, isSelectorWeapon } from '@core/gearSources';
import { isHarborGear, harborPrice } from '@core/harborWorkshop';
import type { DungeonDefinition, M1CampaignData } from '@core/m1Data';
import type { GearTemplate, OwnedGearInstance, PlayerCampaignProfile } from '@core/progression';
import { EquipmentIcon, gearGrades, gearLabel } from './WorldArtUI';
import { ARMOR_LABEL } from './CharacterChoice';
import { WORKSHOP_DISPLAY_NAME } from './surfaceNames';
import { archiveName, weaponSearchKey } from './weaponReference';
import {exchangeRelic,priorityPool,relicCost,relicRequirement,relicSource} from '@core/relicRoutes';

export function GearSourceGuide({world,profile,go,changed,vault,openWorkshop,focusGoal,onTarget,visit,initialSlot,initialTemplate}:{
  initialSlot?:ExtendedGearSlot; initialTemplate?:string;
  visit:(destination:Destination)=>void;
  vault:OwnedGearInstance[];openWorkshop:(id:string)=>void;focusGoal?:boolean;onTarget:()=>void;
  world:M1CampaignData;profile:PlayerCampaignProfile;go:(id:string)=>void;changed:(message:string)=>void;
}) {
  const [id,setId] = useTownField<string>('guideSelection',initialTemplate ?? profile.trackedGearId ?? profile.equipped.weapon?.templateId ?? '');
  const [query,setQuery] = useTownField<string>('guideQuery','');
  const [part,setPart]=useTownField<ExtendedGearSlot|'all'>('guidePart',initialSlot??'all');
  const [scope,setScope]=useTownField<'全部装备'|'本职武器'|'本职名器'>('scope','全部装备');
  const guide=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(focusGoal && guide.current){
      guide.current.scrollIntoView({block:'nearest'});
      guide.current.querySelector('select')?.focus({preventScroll:true});
    }
  },[focusGoal]);
  const key=weaponSearchKey(query);
  const hasLegacy=[profile.equipped.weapon,...profile.inventory,...vault].some(g=>g?.templateId===legacyShengyao);
  const available=world.gearPool.filter(g=>{
    if(g.id===legacyShengyao && !hasLegacy && profile.trackedGearId!==g.id && !(profile.epicFragments?.[g.id]??0))return false;
    if(part!=='all'&&gearSlot(g)!==part)return false;
    if(scope==='全部装备')return true;
    return g.slot==='weapon' && fitsJobWeapon(profile.jobId,g) && (scope==='本职武器'||!!relicSource(g.id));
  });
  if(scope!=='全部装备')available.sort((a,b)=>b.levelReq-a.levelReq);
  const choices=key ? available.filter(g=>gearMatches(g,key)) : available;
  const search=<>
    <div className="epic-quick" role="group" aria-label="来源筛选">
      {(['全部装备','本职武器','本职名器'] as const).map(label=><button key={label} className="tide-btn"
        aria-pressed={scope===label} onClick={()=>{setScope(label);setPart('all');setQuery('');}}>{label}</button>)}
    </div>
    <div className="source-search-line">
    <select className="tide-select" aria-label="来源部位" value={part} onChange={e=>{setPart(e.target.value as typeof part);setScope('全部装备');}}>
      <option value="all">所有部位</option>
      {ALL_SIXTEEN_GEAR_SLOTS.map(s=><option value={s} key={s}>{EXTENDED_SLOT_LABELS_CN[s]}</option>)}
    </select>
    <input type="search" className="tide-select" aria-label="按实装名或资料名查来源"
      placeholder="装备名、类型、套装或特效" value={query} onChange={e=>setQuery(e.target.value)}/></div>
  </>;
  const item = choices.find((g) => g.id === id) ?? choices[0];
  if(!item)return <section className="section-card gear-source-guide" aria-label="装备来源">
    <div className="section-label">装备来源</div>{search}<p>没有符合条件的装备，试试武器类型或部分名称。</p><button className="tide-btn" onClick={()=>{setScope('全部装备');setPart('all');setQuery('');}}>清空条件</button>
  </section>;
  const goal=gearGoal(profile,vault,world,item);
  const tracked=world.gearPool.find(g=>g.id===profile.trackedGearId);
  const routes: string[] = [];
  const route=relicSource(item.id),cost=relicCost(item),reason=route?relicRequirement(profile,item):null;
  if (!item.dropSource) {
    routes.push(`战役击杀 · 推荐上限 Lv.${Math.max(1,item.levelReq-2)}–${Math.min(85,item.levelReq+14)}，优先当前职业可穿戴的装备`);
    if (item.rarity !== 'epic') routes.push('通关免费翻牌 · 推荐上限不超过 Lv.'+Math.min(85,item.levelReq+9));
    if (['rare','unique','legendary'].includes(item.rarity)) routes.push('金币翻牌');
    if (item.rarity === 'epic') routes.push('深渊掉落、100 个对应碎片 + 12,000 金币合成');
    if (item.id === 'm3_epic_great_elenoire_85') {
      routes.push(caption("瑟琳升阶 · 深渊图鉴入口（需 Lv.85 + 空痕剑原件 + 100,000 金币 + 20 神器灵魂，保留打造与附魔）"));
    }
    if (epicSetByPiece.has(item.id)) routes.push('深渊图鉴 → 85 级套装 → 定向兑换');
    if (isHarborGear(item.id)) routes.push(`${WORKSHOP_DISPLAY_NAME} · ${harborPrice(item)} 金币`);
  } else {
    if (item.dropSource.kind === 'regional') {
      const dungeon = world.dungeonById[item.dropSource.dungeonId];
      routes.push(`${stageName(dungeon)} · 首领 ${monsterName(world.monsterById[dungeon.bossId])}`);
    }
    if (item.dropSource.kind === 'starter') {
      routes.push(`${WORKSHOP_DISPLAY_NAME} · ${harborPrice(item)} 金币，需切换到能使用该武器的职业`);
      if (item.weaponSubType===JOB_LABELS_CN[profile.jobId].allowedWeapons[0]) routes.push('创建当前职业时领取');
    }
    if (item.dropSource.kind === 'honor') routes.push('通关「'+stageName(world.dungeonById[item.dropSource.dungeonId])+'」后在背包的荣誉栏领取');
    if (item.dropSource.kind === 'raid') routes.push('攻坚最终金牌');
    const regional = world.ancientRecipes.find((r) => r.targetGearId === item.id);
    const raid = world.antonRecipes.find((r) => r.targetGearId === item.id);
    if (regional) routes.push(`远古兑换 · ${caption(regional.materialLabel)} ×${regional.materialCost}、${regional.goldCost.toLocaleString()} 金币`);
    if (avariceUpgrades.has(item.id)) routes.push(caption("烬背攻坚首通五选一 · 每角色一次"));
    const from=raid && world.gearPool.find(g=>g.id!==legacyShengyao && upgradeTargets(g.id).includes(item.id));
    if(from)routes.push('攻坚升阶 · '+gearName(from)+' 补差价，保留打造');
    if(item.id===legacyShengyao)routes.push(caption("旧版曜心已停止直接兑换。烬背巨兽兑换台 → 升阶，可将原件改为本职业武器。"));
    if (raid) routes.push(`攻坚兑换 · 灵魂碎片 ×${raid.materialCost}、${raid.goldCost.toLocaleString()} 金币`);
    if ((profile.epicFragments?.[item.id] ?? 0)>0) routes.push('已有史诗碎片可续满 100 个后合成');
  }
  const path=epicUpgradeRoute(item.id);
  if(path){
    const output=path.targetTemplateId===item.id;
    const from=output?world.gearPool.find(g=>g.id===path.sourceTemplateId):item;
    const to=world.gearPool.find(g=>g.id===path.targetTemplateId);
    if(from&&to)routes.push('史诗升阶 · '+gearLabel(from)+' → '+gearLabel(to)+'，消耗 '+
      epicPiecesNeeded(path,from.id)+' 片成品碎片、'+EPIC_UPGRADE_COST.goldCost.toLocaleString()+' 金币和 '+
      EPIC_UPGRADE_COST.uniqueSoulsCost+' 个神器灵魂。'+(output?'其他同类型 50 级史诗需 '+EPIC_UPGRADE_FRAGMENTS.other+' 片。':''));
  }
  if (isSelectorWeapon(item)) routes.push(caption("绝境塔通关自选盒"));
  return <section ref={guide} className="section-card gear-source-guide" aria-label="装备来源">
    <div className="section-label">装备来源
      {tracked && <button className="tide-btn" onClick={()=>{setScope('全部装备');setPart('all');setQuery('');setId(tracked.id);}}>追踪中 · {gearName(tracked)}</button>}
    </div>
    {search}
    <select className="tide-select" aria-label="查询装备来源" value={item.id} onChange={(e)=>setId(e.target.value)}>
      {choices.map((g)=><option key={g.id} value={g.id}>{gearLabel(g)} · Lv.{g.levelReq}</option>)}
    </select>
    <div className="bag-row"><EquipmentIcon id={item.id} large/><div>
      <strong data-quality={item.rarity}>{gearLabel(item)}</strong><div className="weapon-sub">{gearGrades[item.rarity]} · {item.weaponSubType&&weaponTypeName(item.weaponSubType)+' · '}{item.armorMaterial && ARMOR_LABEL[item.armorMaterial]+' · '}Lv.{item.levelReq}</div>
      {itemEffect(item) && <div className="weapon-effect"><b>特效</b>{itemEffect(item)}</div>}
      <GearInfoButton compact item={item} context="装备来源">查看属性与装备介绍 ›</GearInfoButton>
      {archiveName(item.id) && <div className="weapon-sub">资料对照 · {archiveName(item.id)}</div>}
    </div></div>
    <div className="gear-goal" aria-label="追踪进度">
      <strong>{goal.status}　·　穿戴 {goal.worn}　行囊 {goal.bag}　金库 {goal.bank}</strong>
      <p>{goal.path || '关卡获取'}{goal.levelGap>0?' · 穿戴还差 '+goal.levelGap+' 级':''}</p>
      {goal.costs.map(n=><div key={n.name}>{n.name}　{n.have.toLocaleString()} / {n.price.toLocaleString()}
        <b>{n.missing?'缺 '+n.missing.toLocaleString():'已备齐'}</b></div>)}
      <div className="btn-row">
        <button className="tide-btn" aria-pressed={tracked===item} onClick={()=>{
          profile.trackedGearId=tracked===item?undefined:item.id;
          onTarget();
          changed(tracked===item?'取消追踪':'正在追踪「'+gearName(item)+'」');
        }}>{tracked===item?'取消追踪':'追踪装备'}</button>
        {goal.stage && !route && <button className="tide-btn" onClick={()=>go(goal.stage!)}>前往{stageName(world.dungeonById[goal.stage])}</button>}
        {item.dropSource?.kind==='honor' && <button className="tide-btn" onClick={()=>visit({action:'honors'})}>查看荣誉外观</button>}
        {world.ancientRecipes.some(r=>r.targetGearId===item.id) && <button className="tide-btn" onClick={()=>visit({sub:'hell',section:'ancient'})}>去远古兑换</button>}
        {world.antonRecipes.some(r=>r.targetGearId===item.id) && <button className="tide-btn" onClick={()=>visit({sub:'anton',section:'raidshop'})}>去攻坚兑换</button>}
        {path&&<button className="tide-btn" onClick={()=>visit({sub:'hell',section:'great',gearTemplate:item.id})}>查看升阶路线</button>}
        {item.rarity==='epic' && !item.dropSource && <button className="tide-btn" onClick={()=>visit({sub:'hell',gearTemplate:item.id})}>查看深渊图鉴</button>}
        {isHarborGear(item.id) && <button className="tide-btn" onClick={()=>openWorkshop(item.id)}>前往工坊</button>}
      </div>
    </div>
    {route&&<div className="relic-route">
      <strong>{stageName(world.dungeonById[route])}　{profile.clearedDungeons.includes(route)?'已通关':'待通关'}</strong>
      <p>首领掉落装备时，有 25% 概率从本关名器中抽取。通关后可直接兑换。</p>
      <p>首领精髓 {profile.materials.bossCatalysts} / {cost.cores}　金币 {cost.gold.toLocaleString()}</p>
      <small>{caption("精髓可从夜幕雷墟、远古地下城等通关结算中获得。")}</small>
      <div className="btn-row">
        <button className="tide-btn" onClick={()=>go(route)}>定位关卡</button>
        <button className="tide-btn primary" disabled={!!reason}
          onClick={()=>changed(exchangeRelic(profile,item).message)}>{reason||'兑换这件名器'}</button>
      </div>
    </div>}
    <ul>{routes.map((route)=><li key={route}>{route}</li>)}</ul>
  </section>;
}

export function DungeonDropPreview({ world, dungeon, materials, profile }: { world: M1CampaignData; dungeon: DungeonDefinition; materials:string[];profile:PlayerCampaignProfile }) {
  const [open,setOpen] = useState(false);
  const [group,setGroup] = useState('通用掉落');
  const [slot,setSlot]=useState('all');
  let list: GearTemplate[] = [];
  if (open) {
    const allowed=JOB_LABELS_CN[profile.jobId].allowedWeapons;
    if(group==='优先名器')list=priorityPool(world.gearPool,dungeon.id)
      .filter(g=>!g.weaponSubType||allowed.includes(g.weaponSubType));
    else if(group==='装备密库')list=fieldGearPool(world.gearPool,dungeon,false,CURRENT_WEAPON_RULES).filter(g=>g.slot!=='weapon'&&g.rarity!=='epic');
    else if (group === '通用掉落' || group === '首领专属') {
      const boss = group === '首领专属';
      list = fieldGearPool(world.gearPool,dungeon,boss,CURRENT_WEAPON_RULES).filter((g)=>!boss || g.dropSource);
    } else {
      const pools = flipGearPools(world.gearPool,dungeon,CURRENT_WEAPON_RULES);
      list = group === '免费翻牌' ? pools.free : pools.bonus;
    }
    if(group!=='优先名器' && group!=='首领专属'){
      list=journeyGearPool(list,profile.level,dungeon.recommendedLevel[1],allowed,
        group==='通用掉落'?'field':group==='装备密库'?'cache':group==='金币翻牌'?'gold':'free');
    }
    list=list.slice().sort((a,b)=>b.levelReq-a.levelReq);
  }
  const slots=[...new Set(list.map(gearSlot))];
  const showing=slot==='all'?list:list.filter(g=>gearSlot(g)===slot);
  const card = world.monsterCards.find((c)=>c.sourceBossId===(dungeon.v30?.bossId??dungeon.bossId));
  return <details className="dungeon-source" onToggle={(e)=>setOpen(e.currentTarget.open)}>
    <summary title={dropNames(dungeon).join(' · ')}>查看掉落与翻牌</summary>
    {open && <div>
      <p>翻牌保底 · {materials.join('　')}</p>
      <p>密库和免费翻牌优先补空。下列为适用候选，翻牌时还会避开最近领过的款式。首领名器和专属掉落另计。</p>
      <select className="tide-select" aria-label={stageName(dungeon)+'奖池'} value={group} onChange={(e)=>{setGroup(e.target.value);setSlot('all');}}>
        {['通用掉落','优先名器','首领专属','免费翻牌','金币翻牌',...(dungeon.rooms.some(r=>r.patrol?.formation==='cache')?['装备密库']:[])].map((g)=><option key={g}>{g}</option>)}
      </select>
      {slots.length>1 && <select className="tide-select" aria-label={stageName(dungeon)+'掉落部位'} value={slot} onChange={e=>setSlot(e.target.value)}>
        <option value="all">全部 {list.length} 件</option>
        {slots.map(s=><option key={s} value={s}>{EXTENDED_SLOT_LABELS_CN[s]}</option>)}
      </select>}
      <ul>{showing.map((g)=><li key={g.id} data-quality={g.rarity}>Lv.{g.levelReq} {gearName(g)}</li>)}</ul>
      {!list.length && <span className="weapon-sub">此关没有该类掉落</span>}
      {card && <div className="weapon-sub">首领卡片 · {cardName(card)}</div>}
    </div>}
  </details>;
}
