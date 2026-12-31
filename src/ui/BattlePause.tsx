import { stageName, caption } from '@core/displayNames';
import { useState, type ReactNode } from 'react';
import { DIFFICULTY_PARAMS, type AccountKeybindings, type DungeonRunEngine } from '@core/index';
import { roomTitle } from '@core/campaignRoutes';
import { portraitURL, sceneURL, stageKey } from '@render/worldLooks';
import type { FrameStats } from '@render/frameStats';
import { MenuLayer } from './MenuLayer';
import { MenuIcon } from './MenuIcon';
import { RouteMap } from './RouteMap';
import {PauseLoadout,PauseSkills} from './BattlePages';
import { BattleStatus, runClock, SUPPLIES } from './BattleStatus';
import { battleKey, padKey, type Controller } from './gamepad';
import { gearLabel } from './WorldArtUI';
import type { DungeonHudModel } from './dungeonHudModel';
import type { SettingsSection } from './PlaySettings';
import './battle-menu.css';

interface Props {
  engine: DungeonRunEngine;
  model: DungeonHudModel;
  controller: Controller;
  keys: AccountKeybindings;
  practice?: string;
  path: string;
  objective?: ReactNode;
  basics: ReactNode;
  frames?: FrameStats;
  hitboxes: boolean;
  toggleHitboxes: (value:boolean) => void;
  resume: () => void;
  leave: () => void;
  train?: () => void;
  settings: (section:SettingsSection) => void;
}

const pages = ['本场战况','基础招式与按键','技能与冷却','装备与收获','性能与判定'];

export function BattlePause({ engine:run, model, controller, keys, practice, path, objective, basics,
  frames, hitboxes, toggleHitboxes, resume, leave, train, settings }: Props) {
  const [page, setPage] = useState(0);
  const room = run.getCurrentRoomDef();
  const p = run.profile;
  const weapon = run.combatWeapon;
  const key = (slot:string) => battleKey(slot, keys, controller, run.weaponRules);
  const noSupply = run.isArenaMatch || run.isDeathTower;
  const stock=[p.consumables.remiKiss,p.consumables.warlordPotion,p.consumables.fateCoin,
    p.consumables.mindStimulant,p.consumables.superArmorPotion,p.consumables.worldToy];
  const heading = practice ? '练习已暂停' : '地下城战斗已暂停';
  const commands = [
    ...(run.weaponRules >= 36 ? [['HotbarPage','快捷栏翻页']] : []),
    ['Reset','复位 / 魔能'],
    ...(run.weaponSwap.allowedInThisRun?[['WeaponSwap','切换武器']]:[]),
    ...(run.companionApcs.length?[['Wheel','战术轮盘']]:[]),
    ...(!noSupply?[['doll','人偶'],['assist','支援兵']]:[]),
  ];
  // Snapshot timing once. Frames spent reading the menu do not describe combat.
  const [reading] = useState(() => frames && ({
    ...frames.summary(), worst:frames.worst, slow:frames.slow, stalls:frames.stalls.slice().reverse(),
  }));
  return <MenuLayer name="pause" title={heading} onClose={resume}>
    <section className="pause-card menu-window battle-pause">
      <div className="menu-title">
        <MenuIcon name="pause" size={22}/><h2>{heading}</h2>
        <span>{run.pauseReason}</span>
        <time><MenuIcon name="clock" size={16}/>{runClock(run.tick)}</time>
      </div>
      <div className="battle-pause-body">
        <aside className="pause-actions">
          <div className="paused-player">
            <img src={portraitURL(p.jobId)} alt=""/>
            <span>Lv.{p.level}</span><strong>{p.characterName}</strong>
          </div>
          <button type="button" className="tide-btn primary" data-default-focus data-gamepad-back onClick={resume}>
            <MenuIcon name="play" size={15}/>继续战斗 <kbd>{controller ? controller === 'dual' ? 'Options' : 'Start' : 'Esc'}</kbd>
          </button>
          <button type="button" className="tide-btn" onClick={() => settings('general')}><MenuIcon name="settings"/>战斗设置</button>
          <button type="button" className="tide-btn" onClick={() => settings('controls')}><MenuIcon name="controls"/>控制与改键</button>
          {train && <button type="button" className="tide-btn" onClick={train}>当前装备练习本房 · 不计进度</button>}
          <button type="button" className="tide-btn pause-leave" onClick={leave}>
            <MenuIcon name="back"/>{practice ? '结束练习' : run.isAlbertChallenge?'退出试炼':'暂离回城 · 保留房门'}
          </button>
          <small>{practice ? '练习不消耗战役补给。' : run.isAlbertChallenge?caption("洛奇试炼不保留房门。退出后可以重新挑战。"):'续玩从上次保存的房门开始。当前房内未保存的拾取和消耗会回退。'}</small>
        </aside>
        <div className="pause-panel">
          <div data-menu-tabs role="tablist" aria-label="暂停分类" className="pause-tabs">
            {pages.map((title,i) => <button type="button" key={title} role="tab" aria-selected={i === page}
              onClick={() => setPage(i)}>{title}</button>)}
          </div>
          <div className="pause-info" key={page} role="tabpanel" aria-label={pages[page]}>
            {page === 0 && <>
              <div className="paused-map" style={{backgroundImage:'linear-gradient(100deg,#161320f2,#1717229c 64%,#0b101bb3),url("'+sceneURL(stageKey(run.dungeon,room))+'")'}}>
                <div>
                  <span>{practice ?? DIFFICULTY_PARAMS[run.difficulty].labelCn}　{run.hellMode && '深渊'}　{run.clearedRoomCoords.size} / {run.dungeon.rooms.length} 间已清</span>
                  <strong>{stageName(run.dungeon)}</strong>
                  <span>{roomTitle(run.dungeon,room)}</span>
                  {path && <b>{path}</b>}
                </div>
                <RouteMap dungeon={run.dungeon} at={room.coord} cleared={[...run.clearedRoomCoords].join(',')}/>
              </div>
              <div className="pause-vitals">
                {([['HP',model.hp],['MP',model.mp]] as const).map(([name,meter]) =>
                  <div key={name} data-vital={name}>
                    <span>{name}　{meter.current.toLocaleString()} / {meter.max.toLocaleString()}</span><b>{meter.pct}%</b>
                    <div><i style={{width:meter.pct+'%'}}/></div>
                  </div>)}
              </div>
              <div className="pause-equipment">
                <span>{weapon ? '+' + weapon.reinforceLevel + ' ' + gearLabel(weapon) : '未装备武器'}</span>
                <span>无色 {model.cubeDisplay}</span><span>复活币 {run.revivesRemaining}</span>
              </div>
              <BattleStatus engine={run} model={model} expand/>
              <dl className="pause-stats">
                {[['评价',model.styleRank],['最高连击',model.maxCombo],['破招',model.counterCount],
                  ['受击',model.hitsTaken],['本局拾取',run.collectedGear.length+' 件']].map(([name,value]) =>
                  <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
              </dl>
              {objective}
              <div className="pause-jumps"><button className="tide-btn" onClick={()=>setPage(2)}>查看技能与冷却</button>
                <button className="tide-btn" onClick={()=>setPage(3)}>查看装备与拾取</button></div>
            </>}
            {page === 1 && <>
              {basics}
              <div className="pause-commands">{commands.map(([slot,label]) =>
                <span key={slot}><kbd>{key(slot)}</kbd>{label}</span>)}</div>
              <h3 className="menu-subtitle">消耗品</h3>
              {noSupply ? <p>当前模式禁用外部补给。</p> : SUPPLIES.slice(0, run.weaponRules >= 35 ? 6 : 5).map(([name,tip],i) => {
                const bind = i===5 && Object.values(keys).includes('Digit6') ? '点击' : padKey(String(i+1),controller) || String(i+1);
                return <div className="pause-supply" key={name}><kbd>{bind}</kbd><b>{name} ×{stock[i]??0}</b><span>{tip}</span></div>;
              })}
            </>}
            {page===2 && <PauseSkills run={run} model={model} keys={keys} controller={controller}/>}
            {page===3 && <PauseLoadout run={run} model={model} keys={keys} controller={controller}/>}
            {page === 4 && <>
              <label className="hit-preview">
                <input type="checkbox" checked={hitboxes} onChange={e=>toggleHitboxes(e.target.checked)}/> 显示攻击与受击判定范围
              </label>
              {reading && <section className="pause-readings">
                <h3 className="menu-subtitle">本次出征帧间隔</h3>
                <p>FPS {reading.fps}　 P95 {reading.p95Ms} ms　 P99 {reading.p99Ms} ms</p>
                <p>峰值 {reading.worst.toFixed(1)} ms · 超过 33.3 ms 共 {reading.slow} 帧</p>
                <small>最近 12 次超过 50 ms 的记录，单位毫秒。前帧统计更新和绘制准备耗时。</small>
                {reading.stalls.map((row,i)=><div key={i}>第 {row.tick} 刻 · 帧间隔 {row.frame.toFixed(1)} · 回调 {row.callback.toFixed(1)} · 前帧 {row.work.toFixed(1)}
                  {row.hidden?' · 后台':''}{row.waiting?' · 保存中':''}</div>)}
              </section>}
            </>}
          </div>
        </div>
      </div>
    </section>
  </MenuLayer>;
}
