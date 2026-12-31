import { gearName } from '@core/displayNames';
import type { DungeonRunEngine } from '@core/dungeonRun';
import { equipReason, type PlayerCampaignProfile } from '@core/progression';
import {itemEffect} from './gearPresentation';
import {GearInfoButton} from './GearBook';
import { epicFinds, type EpicFind } from './epicFinds';
import { EquipmentIcon, gearLabel } from './WorldArtUI';
import './epic-loot.css';

function EpicLabel({find}: {find: EpicFind}) {
  return <span className="epic-source">{find.source}{find.wish && ' · 心愿命中'}</span>;
}

export function EpicReveal({finds, pulse, quiet, cleared}: {
  finds: EpicFind[]; pulse: number; quiet: boolean; cleared: boolean;
}) {
  if (!finds.length) return null;
  return <>
    {!quiet && <div key={pulse} className="epic-flash" aria-hidden="true"/>}
    {!cleared && <div className="epic-reveal" role="status" data-quiet={quiet}>
      <div className="epic-crown">史诗掉落{finds.length>1 && ` × ${finds.length}`}</div>
      {finds.slice(-3).map(find=><div className="epic-reveal-item" key={find.item.uid}>
        <EquipmentIcon id={find.item.templateId}/>
        <strong>{gearName(find.item)}</strong>
        <EpicLabel find={find}/>
      </div>)}
    </div>}
  </>;
}

export function EpicSummary({engine,profile}: {engine: DungeonRunEngine;profile: PlayerCampaignProfile}) {
  const clear=engine.clearSettlement;
  if (!clear) return null;
  const finds=epicFinds(engine);
  const fragments=Object.values(clear.hellFragmentsGained ?? {}).reduce((sum,count)=>sum+count,0);
  if (!finds.length && !fragments) return null;
  const guardian=finds.some(find=>find.source==='深渊守卫');
  return <section className="epic-summary" aria-label="本局史诗战果">
    <div className="epic-summary-head">
      <strong>{finds.length ? '本局史诗 × '+finds.length : '深渊战果'}</strong>
      {fragments>0 && <span>深渊守卫 · {guardian?'':'仅'}史诗碎片 +{fragments}（领取后入账）</span>}
    </div>
    {finds.length>0 && <div className="epic-gallery">
      {finds.map(find=>{
        const {item}=find;
        return <div className="epic-prize" key={item.uid} title={itemEffect(item)}>
          <EquipmentIcon id={item.templateId}/>
          <div>
            <strong>{gearLabel(item)}{' '}
              <GearInfoButton compact item={item} context="本局史诗掉落" preview={profile}/>
            </strong>
            <small><EpicLabel find={find}/>Lv.{item.levelReq} · {equipReason(profile,item) || '可穿戴'}</small>
          </div>
        </div>;
      })}
    </div>}
  </section>;
}
