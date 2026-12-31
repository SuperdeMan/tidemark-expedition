import { JOB_LABELS_CN } from './jobNames';
import { gearName, caption } from '@core/displayNames';
import {armorLabels,canChangeMaterial,masteryText,outfitStats,seriesProgress,weaponMastery} from '@core/gearInsights';
import {ARMOR_MASTERY_SLOT_WEIGHTS} from '@core/armorMastery';
import {gearSlot,honorGear} from '@core/expeditionGear';
import {wornAt} from '@core/gearReview';
import {weaponTypeName} from '@core/relics';
import {COMBAT_TWELVE_SLOTS,HONOR_FOUR_SLOTS,EXTENDED_SLOT_LABELS_CN,type ExtendedGearSlot as Slot,type OwnedGearInstance as Item,type PlayerCampaignProfile as Profile,
  equipReason,honorAvailable} from '@core/progression';
import type {WeaponSubType} from '@core/types';
import type {M1CampaignData} from '@core/m1Data';
import type {SimulationConfigData} from '@core/simulation';
import {portraitURL} from '@render/worldLooks';
import {EquipmentIcon,gearLabel} from './WorldArtUI';
import {useGearBook} from './GearBook';
import {EffectState} from './GearChanges';
import {num} from './gearPresentation';
import {useTownField} from './TownTrail';
import type {Destination} from './townDirectory';
import './wardrobe.css';

const slotName=(s:Slot)=>EXTENDED_SLOT_LABELS_CN[s].split(' ')[0];
type Props={
  profile:Profile;world:M1CampaignData;core:SimulationConfigData;vault:Item[];
  visit:(dest:Destination)=>void;
};

export function Wardrobe({profile:p,world,core,vault,visit}:Props) {
  const job=JOB_LABELS_CN[p.jobId];
  const stats=outfitStats(p,world,core);
  const armor=stats.armor;
  const [study,setStudy]=useTownField<WeaponSubType|undefined>('weaponStudy'+p.equipped.weapon?.uid,undefined);
  const current=p.equipped.weapon?.weaponSubType;
  const sub=study??current??job.allowedWeapons[0];
  const branch=weaponMastery(p.jobId,sub);
  const active=seriesProgress(p).filter(s=>s.count).sort((a,b)=>
    b.active.length-a.active.length || b.count/b.ids.length-a.count/a.ids.length);
  const open=useGearBook();
  const route=(slot:Slot,gearTemplate?:string)=>visit({sub:'inventory',gearSlot:slot,gearTemplate});
  const find=(slot:Slot,gearTemplate?:string)=>visit({sub:'inventory',section:'sources',gearSlot:slot,gearTemplate});
  const count=(slots:Slot[])=>slots.filter(s=>!!wornAt(p,s)).length;
  const gear=(slots:Slot[])=>slots.map(s=>{
    const item=wornAt(p,s);
    const spare=p.inventory.filter(i=>gearSlot(i)===s);
    const wearable=spare.filter(i=>i.uid!==p.secondaryWeaponUid&&!equipReason(p,i)).length;
    const honor=HONOR_FOUR_SLOTS.includes(s);
    const available=honorGear.some(g=>gearSlot(g)===s && honorAvailable(p,g));
    const swap=()=>{if (!item&&!spare.length) {
      if(honor) visit({action:'honors'});
      else find(s);
    }else route(s);};
    const action=spare.length?(wearable?'可换 '+wearable:'查看 '+spare.length):item?'管理':available?'领取':'来源';
    return <div className="ward-part" data-slot={s} key={s} data-filled={!!item}>
      <button type="button" className="ward-item" aria-label={slotName(s)+' · '+(item?gearName(item):'空位')}
        title={item?'查看装备详情':slotName(s)+' · '+action} onClick={()=>item?open(item,{context:'当前穿戴',source:()=>find(s,item.templateId)}):swap()}>
        {item?<EquipmentIcon id={item.templateId} reinforceLevel={item.reinforceLevel}/>:<span className="ward-empty">＋</span>}
        <span>
          <small>{slotName(s)}{item&&' · Lv.'+item.levelReq}
            {item?.armorMaterial===job.armorMastery&&<em>本命</em>}
            {item?.enchantCardId&&<em>附魔</em>}
          </small>
          <strong data-quality={item?.rarity}>{item?(item.reinforceLevel?'+'+item.reinforceLevel+' ':'')+gearLabel(item):'空位'}</strong>
        </span>
      </button>
      <button className="ward-action" data-ready={!!wearable||available} type="button" aria-label={slotName(s)+' · '+action}
        title={wearable?wearable+' 件可穿，行囊共 '+spare.length+' 件同部位装备':action}
        onClick={swap}>{action}</button>
    </div>;
  });
  const bonuses=[
    armor.attackSpeedPct&&'攻速 +'+armor.attackSpeedPct+'%',armor.castSpeedPct&&'施放 +'+armor.castSpeedPct+'%',
    armor.moveSpeedPct&&'移动 +'+armor.moveSpeedPct+'%',armor.physCritPct&&'物暴 +'+armor.physCritPct+'%',
    armor.magCritPct&&'魔暴 +'+armor.magCritPct+'%',armor.critDmgPct&&'暴伤 +'+armor.critDmgPct+'%',
    armor.maxHpPct&&'生命 +'+armor.maxHpPct+'%',armor.physDamageReductionPct&&'物理减伤 +'+armor.physDamageReductionPct+'%',
    armor.hitRecoveryBonus&&'硬直恢复 +'+armor.hitRecoveryBonus,armor.castHyperArmor&&'施法霸体',
  ].filter(Boolean);
  return <section className="wardrobe" aria-label="穿戴与套装">
    <div className="section-card ward-catalog">
      <div className="ward-hero">
        <img src={portraitURL(p.jobId)} alt=""/>
        <div><strong>{p.characterName}</strong> <span>Lv.{p.level}　{job.base}</span>
          <small>点装备看详情，点换装进入对应部位的行囊。</small></div>
        <button type="button" className="tide-btn" onClick={()=>visit({action:'plans'})}>我的配装</button>
      </div>
      <div className="ward-heading">战斗装备　{count(COMBAT_TWELVE_SLOTS)} / 12
        <button className="info-quiet" onClick={()=>visit({action:'offhand'})}>副武器 · {p.secondaryWeaponUid?'已登记':'未登记'} ›</button>
      </div>
      <div className="ward-grid">{gear(COMBAT_TWELVE_SLOTS)}</div>
      <div className="ward-heading">荣誉外观　{count(HONOR_FOUR_SLOTS)} / 4
        <button type="button" className="info-quiet" onClick={()=>visit({action:'honors'})}>领取外观 ›</button>
      </div>
      <div className="ward-grid">{gear(HONOR_FOUR_SLOTS)}</div>
    </div>
    <div className="ward-overview">
      <section className="section-card ward-weapons">
        <div className="ward-heading">本职武器　<small>{job.base}</small><span>{current?'当前 · '+weaponTypeName(current):'未装备主武器'}</span></div>
        <div className="ward-branches" role="group" aria-label="查看本职武器精通">
          {job.allowedWeapons.map(type=><button key={type} data-current={type===current} aria-label={weaponTypeName(type)}
            aria-pressed={type===sub} type="button" onClick={()=>setStudy(type)}>{weaponTypeName(type)}</button>)}
        </div>
        <div className="ward-caption"><b>{sub===current?'生效':'预览'} · {branch?.name??weaponTypeName(sub)}</b>
          {branch?<><span>{masteryText(branch.branch.statMods)}</span><small>{branch.branch.summary.split('：').at(-1)}</small></>:
            <small>本职可以使用该类型。具体效果取决于武器和招式。</small>}
        </div>
        {current===sub&&p.equipped.weapon&&<EffectState stats={stats} item={p.equipped.weapon} hideMastery/>}
      </section>
      <section className="section-card ward-armor">
        <div className="ward-heading">本命{armorLabels[armor.nativeMaterial]}　{armor.matchingCount} / 5
          <span data-live={armor.resonanceActive}>{armor.resonanceActive?'共鸣生效 ×1.2':'精通系数 '+num(armor.effectiveK*100)+'%'}</span></div>
        <div className="mastery-rail">
          {Object.entries(ARMOR_MASTERY_SLOT_WEIGHTS).map(([key,weight])=>{
            const slot=key as keyof typeof ARMOR_MASTERY_SLOT_WEIGHTS;
            const wearing=wornAt(p,slot);
            const matched=armor.matchingSlots.includes(slot);
            const canSwitch=wearing&&!matched&&canChangeMaterial(wearing);
            return <button key={slot} type="button" data-match={matched}
              title={matched?'本命甲已生效':canSwitch?'查看这件防具的转甲费用':'打开此部位的行囊'}
              onClick={()=>canSwitch?visit({sub:'forge',section:'material',gearSlot:slot}):route(slot)}>
              <small>{slotName(slot)}</small><b>{weight*100}%</b><span>{matched?'已匹配':canSwitch?'可转甲':wearing?'异材质':'空位'}</span>
            </button>;
          })}
        </div>
        <p>{bonuses.length?bonuses.join('　'):'穿戴本命防具可按部位权重获得精通加成。'}</p>
        <small>五件同为{armorLabels[armor.nativeMaterial]}即可共鸣，可以混搭不同套装。</small>
      </section>
      <section className="section-card ward-sets">
        <div className="ward-heading">套装进度<span>只统计身上穿戴</span></div>
        {!active.length&&<p>尚未穿戴套装部件。可在装备来源查询部件和获取途径。</p>}
        {stats.set.mixed&&<p className="gear-gain">协奏生效 · 生命 +300、技能冷却 −3%</p>}
        {active.map(set=><article key={set.key} data-series={set.key}>
          <header><b>{caption(set.name)}　{set.count}/{set.ids.length}</b>
            <small>{set.next?'再穿 '+(set.next.need-set.count)+' 件':'整套生效'}</small>
          </header>
          {set.bonuses.map(b=><p key={b.need} data-live={set.count>=b.need}>
            {set.count>=b.need?'✓':'○'} {b.need} 件　{b.text}
          </p>)}
          {set.next&&<div className="ward-missing">{set.pieces.filter(m=>!m.worn).map(m=>{
            const bag=p.inventory.some(i=>i.templateId===m.id),stored=vault.some(i=>i.templateId===m.id);
            const name=world.gearPool.find(g=>g.id===m.id)?.name;
            return <button type="button" key={m.id} title={name} data-owned={bag||stored} onClick={()=>
              bag?route(m.slot,m.id):stored?visit({sub:'vault',gearTemplate:m.id}):find(m.slot,m.id)}>
              {slotName(m.slot)} · {bag?'行囊':stored?'金库':'来源'} ›</button>;
          })}</div>}
        </article>)}
        <button type="button" className="info-quiet" onClick={()=>visit({sub:'hell',section:'sets'})}>查看 85 级套装与兑换 ›</button>
      </section>
    </div>
  </section>;
}
