import { JOB_LABELS_CN } from './jobNames';
import { cardName, stageName, caption } from '@core/displayNames';
import {useMemo,useState} from 'react';
import {MenuLayer} from './MenuLayer';
import {MenuIcon} from './MenuIcon';
import {EquipmentIcon,gearGrades,gearLabel} from './WorldArtUI';
import type {SheetRequest} from './GearBook';
import {elementLabels,equipmentSeries,metricRows,reviewItem,seriesProgress,weaponAdjustments,weaponTracks} from '@core/gearInsights';
import {ARMOR_MASTERY_SLOT_WEIGHTS} from '@core/armorMastery';
import {gearGoal} from '@core/gearGoal';
import {epicUpgradePrice} from '@core/epicUpgrade';
import {gearSlot} from '@core/expeditionGear';
import {reinforcementText} from '@core/gearBonuses';
import {EXTENDED_SLOT_LABELS_CN,instantiateGear,upgradedGear,fitsJobWeapon,
  type OwnedGearInstance,type PlayerCampaignProfile,type PlayableJobId} from '@core/progression';
import type {M1CampaignData} from '@core/m1Data';
import type {SimulationConfigData} from '@core/simulation';
import {itemStory} from './gearLore';
import {itemEffect,itemKind,num,signed,fitExplanation} from './gearPresentation';
import {EffectState,ImpactLines,StatTable} from './GearChanges';
import {weaponReference} from './weaponReference';
import {enchantDescription} from './workshopText';
import './gear-sheet.css';

export default function GearSheet({request,profile:p,world,core,vault,close}:{
  request:SheetRequest; profile:PlayerCampaignProfile;world:M1CampaignData;core:SimulationConfigData;
  vault:OwnedGearInstance[];close:()=>void;
}){
  const {item:raw,context,source,upgradeFrom}=request;
  const g=useMemo(()=>'templateId' in raw?raw:upgradeFrom?upgradedGear(upgradeFrom,raw):
    instantiateGear(raw,'catalog:'+raw.id),[raw,upgradeFrom]);
  const r=reviewItem(p,g,world,core);
  const slot=gearSlot(g),label=EXTENDED_SLOT_LABELS_CN[slot];
  const worn=!upgradeFrom && r.current?.uid===g.uid;
  const secondary=p.secondaryWeaponUid===g.uid;
  const inVault=vault.some(other=>other.uid===g.uid);
  const story=itemStory(g),effect=itemEffect(g);
  const path=epicUpgradePrice(p,g.templateId);
  const output=path && world.gearPool.find(i=>i.id===path.route.targetTemplateId);
  const set=equipmentSeries(g.templateId);
  const progress=set && seriesProgress(p).find(s=>s.key===set.key);
  const card=g.enchantCardId?world.cardById[g.enchantCardId]:null;
  const handling=slot==='weapon'?r.after.handling:undefined;
  const original=world.gearPool.find(src=>src.id===g.templateId);
  const goal=original && gearGoal(p,vault,world,original);
  const ref=g.slot==='weapon'?weaponReference(g.templateId,core.weapons):'';
  const users=g.slot==='weapon'?(Object.keys(JOB_LABELS_CN) as PlayableJobId[]).filter(job=>fitsJobWeapon(job,g)):[];
  const [example,setExample]=useState<PlayableJobId>();
  const shownJob=example&&users.includes(example)?example:users.includes(p.jobId)?p.jobId:
    users.find(job=>job!=='slayer_novice'&&JOB_LABELS_CN[job].allowedWeapons[0]===g.weaponSubType)??users[0];
  const weight=ARMOR_MASTERY_SLOT_WEIGHTS[slot as keyof typeof ARMOR_MASTERY_SLOT_WEIGHTS];
  const base=[
    ['物理攻击',g.physAtk],['魔法攻击',g.magAtk],['独立攻击',g.indepAtk],['力量 / 智力',g.str],
    ['暴击',g.critPct,'%'],['生命',g.hpBonus],['破招',g.counterBonusPct,'%'],
  ] as const;
  const summary=metricRows(r.before).filter(s=>s.value);
  return <MenuLayer name="gear" title="装备详情" onClose={close}>
    <section className="menu-window gear-sheet" data-grade={g.rarity}>
      <header className="menu-title"><MenuIcon name="menu"/><h2>装备详情</h2>
        <span>{context??(worn?'当前穿戴':inVault?'共享金库':'行囊装备')}　·　{label}</span>
        <button type="button" className="menu-close" aria-label="关闭装备详情" onClick={close}><MenuIcon name="close"/></button>
      </header>
      <div className="sheet-body">
        <section className="sheet-art" tabIndex={0} aria-label="装备原值与介绍">
          <div className="sheet-image"><div className="sheet-medallion"/><EquipmentIcon id={g.templateId} large reinforceLevel={g.reinforceLevel}/></div>
          <div className="sheet-name">
            <span>{gearGrades[g.rarity]}　·　{itemKind(g)}　·　Lv.{g.levelReq}</span>
            <strong data-quality={g.rarity}>{g.reinforceLevel>0?'+'+g.reinforceLevel+' ':''}{gearLabel(g)}</strong>
            {g.innateElement&&<small>{elementLabels[g.innateElement]}属性攻击</small>}
          </div>
          {story && <blockquote>{story}</blockquote>}
          <h3>装备本体</h3>
          <dl className="sheet-rolls">{base.map(([name,value,unit])=>value?<div key={name}><dt>{name}</dt><dd>+{num(value)}{unit}</dd></div>:null)}</dl>
          {!base.some(([,v])=>v>0)&&<p>此件通过穿戴效果生效。</p>}
          {handling&&<div className="sheet-handling">
            <div>基础命中停顿 <b>{handling.hitstop} 刻</b>　削韧 <b>×{handling.poise}</b></div>
            {weaponAdjustments.map(([key,name])=>handling[key]!==0&&<span className="sheet-adjustment" key={key}>
              {name} {signed(handling[key])}%</span>)}
            <small>60 刻为 1 秒。武器修正随招式和伤害类型生效，冷却时间与耗蓝为负时更省。</small>
          </div>}
          {(!!g.reinforceLevel||!!g.refineLevel||card)&&<div className="sheet-work">
            {g.reinforceLevel>0&&<p>强化 +{g.reinforceLevel}　{slot==='weapon'?'物攻 +'+num(r.after.attack.physGain)+' · 魔攻 +'+num(r.after.attack.magGain):reinforcementText(slot,g.reinforceLevel)}</p>}
            {!!g.refineLevel&&<p>锻造 +{g.refineLevel}　独立 +{num(r.after.attack.indepGain)}</p>}
            {card&&<p>附魔 · {cardName(card).split(' (')[0]}<br/>{enchantDescription(card,p.workshopLevels?.enchanter??1,g.slot==='weapon')}</p>}
          </div>}
        </section>
        <section className="sheet-copy" tabIndex={0} aria-label="装备效果与属性差异">
          <div className="sheet-fit" data-locked={!!r.reason}>
            <b>{r.reason || (worn?'已穿戴':secondary?'已登记为副武器 · 解除登记后可穿戴':inVault?'取回后可以穿戴':upgradeFrom?'升阶后可穿戴':request.preview?'结算后 Lv.'+p.level+' · 可穿戴':'当前可以穿戴')}</b>
            {upgradeFrom&&<p>原件　{gearLabel(upgradeFrom)} · {r.current?.uid===g.uid?'穿戴中，升阶后直接生效':'留在行囊，以下按换上后对比'}</p>}
            <p>{fitExplanation(p,g)}</p>
            {weight>0&&g.armorMaterial===JOB_LABELS_CN[p.jobId].armorMastery&&<small>本部位精通权重 {weight*100}% · 5 件本命甲会使精通效果变为 1.2 倍。</small>}
          </div>
          {effect&&<><h3>穿戴效果</h3><p className="sheet-power">{effect}</p></>}
          {!r.reason&&<EffectState stats={r.after} item={g} hideMastery/>}
          {progress&&<div className="sheet-series">
            <h3>{caption(progress.name)}　{progress.count} / {progress.ids.length}</h3>
            <div className="sheet-pieces">{progress.pieces.map(part=><span key={part.id} data-on={part.worn}
              data-candidate={!part.worn&&part.id===g.templateId}>
              {part.worn?'✓ ':''}{EXTENDED_SLOT_LABELS_CN[part.slot].split(' ')[0]}</span>)}</div>
            {progress.bonuses.map(b=><p key={b.need} data-on={progress.count>=b.need}>
              <b>{b.need} 件 · {progress.count>=b.need?'生效':'差 '+(b.need-progress.count)+' 件'}</b>　{b.text}</p>)}
          </div>}
          {shownJob&&<details className="sheet-fold"><summary>适用职业与招式　·　{users.length} 个可用职业</summary>
            {users.length>1?<label className="sheet-job">招式举例
              <select className="tide-select" aria-label="查看适用职业招式" value={shownJob}
                onChange={e=>setExample(e.target.value as PlayableJobId)}>
                {users.map(job=><option key={job} value={job}>{JOB_LABELS_CN[job].base}{job===p.jobId?' · 当前职业':''}</option>)}
              </select>
            </label>:<h4>{JOB_LABELS_CN[shownJob].base} · 招式举例</h4>}
            {users.length>1&&users.length<=12&&<p>{users.map(job=>JOB_LABELS_CN[job].base).join('、')}</p>}
            {weaponTracks(shownJob,core,world).map(t=><p key={t.key}>{t.label} · {t.examples.join('、')}</p>)}
            {shownJob==='exorcist'&&<p>{caption("符斧师会随脉轮切换物理或魔法攻击，试算时请留意起手状态。")}</p>}
            <small>按默认招式的命中类型列举，固定伤害使用独立攻击。实战还会受形态与职业机制影响。</small>
          </details>}
          <h3>{worn?'当前整套属性':r.reason?'装备要求':'更换影响'}</h3>
          {worn?<dl className="sheet-rolls">{summary.map(s=><div key={s.key}><dt>{s.label}</dt><dd>{num(s.value)}{s.unit}</dd></div>)}</dl>:
            !r.reason?<><p>替换　{r.current?gearLabel(r.current):label+'空位'}</p>
              {r.specialLoss&&r.current&&itemEffect(r.current)&&<p className="removed-effect">换下后移除　{itemEffect(r.current)}</p>}
              <ImpactLines review={r} verbose/><StatTable review={r} allowAll/></>:<p>{r.reason}。可先放入行囊或共享金库。</p>}
          {!r.reason&&<small className="sheet-basis">按战役常驻装备和精通计算。百分比变化以百分点计。触发伤害、临时增益和不同招式的实际冷却请用同靶试算。</small>}
          {path&&output&&<><h3>满级升阶　·　{gearLabel(output)}</h3>
            <p>成品碎片 {path.have} / {path.fragments}　·　{num(path.goldCost)} 金币　·　{path.uniqueSoulsCost} 个神器灵魂</p>
            <p>在「强化与工坊 → 史诗升阶」查看成品特效。升阶会替换原件，保留打造与附魔。</p></>}
          {goal&&<><h3>收集与来源</h3>
            <p>穿戴 {goal.worn}　行囊 {goal.bag}　金库 {goal.bank}</p>
            <p>{[goal.path,goal.stage && world.dungeonById[goal.stage] && stageName(world.dungeonById[goal.stage])].filter(Boolean).join(' · ')||'查看装备来源与获取条件'}</p>
          </>}
          <details className="sheet-fold">
            <summary>怎么看伤害词条和数值变化</summary>
            <p>百分比招式看物攻或魔攻，固定伤害看独立攻击。武器强化提高物攻和魔攻，锻造提高独立攻击。</p>
            <p>属性攻击决定可用的攻击属性，属强提高对应属性的威力。实际伤害还要看招式和敌人抗性。</p>
            <p>主黄字只取同类最高值。白字是独立的附加伤害，按属性分别列出。条件未满足时，不能把面板增幅直接当作最终伤害。</p>
            <p>例如暴击从 20% 变为 23%，差值 +3% 表示增加 3 个百分点。</p>
          </details>
          {ref&&<details className="sheet-fold"><summary>名称与版本对照</summary><p>{ref}</p></details>}
        </section>
      </div>
      <footer className="menu-footer">
        <span>{request.preview?'按结算后等级预览':upgradeFrom?'升阶预览 · 保留原件打造与附魔，尚未消耗材料':'templateId' in raw?'当前原件 · 含已保存的打造与附魔':'图鉴原型 · 未强化、未附魔'}</span>
        {source&&<button type="button" className="tide-btn" onClick={()=>{close();source();}}>查看装备来源</button>}
        <button type="button" className="tide-btn primary" data-default-focus data-gamepad-back onClick={close}>返回　Esc</button>
      </footer>
    </section>
  </MenuLayer>;
}
