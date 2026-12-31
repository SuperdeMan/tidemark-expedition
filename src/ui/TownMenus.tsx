import { caption, regionName, stageName } from '@core/displayNames';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  computeBattleFervorBonusPct, projectCrystalContract, resolveCrystalContractMode,
  type AccountSaveState, type M1CampaignData, type PlayerCampaignProfile,
} from '@core/index';
import { artURL, portraitURL } from '@render/worldLooks';
import { accessibleStage } from '@core/journey';
import { MenuLayer } from './MenuLayer';
import { MenuIcon } from './MenuIcon';
import { CharacterStatsStrip } from './TownSubPanels';
import { EquipmentIcon, gearLabel } from './WorldArtUI';
import { DIRECTORY_GROUPS, destinationKey, resolveFavorites, searchTown, SYSTEM_ACTIONS, type DirectoryItem, type Destination } from './townDirectory';
import type { TownNavLocation } from './townRoutes';
import type { Controller } from './gamepad';

type MenuProps = { close: () => void; go: (target: Destination) => void };

const FAVORITES_KEY = 'tidemark.town.shortcuts.1';
export function useTownFavorites() {
  const [favorites,setFavorites] = useState<DirectoryItem[]>(()=>{
    try { return resolveFavorites(JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? '[]')); }
    catch { return []; }
  });
  const [notice,setNotice] = useState('');
  function pin(item:DirectoryItem) {
    const key = destinationKey(item);
    const current = favorites.map(destinationKey);
    const removed = current.includes(key);
    if (!removed && current.length >= 4) {setNotice('已固定 4 项，请先取消一项。');return;}
    const next = removed ? current.filter(id=>id!==key) : [...current,key];
    setFavorites(resolveFavorites(next));
    try {
      localStorage.setItem(FAVORITES_KEY,JSON.stringify(next));
      setNotice((removed?'已从侧栏移除 · ':'已固定到城镇侧栏 · ')+item.label);
    } catch {setNotice('本次更改只在当前城镇生效');}
  }
  return {favorites,notice,pin};
}

export function TownDirectory({ close, go, controller, current, world, profile, pins }: MenuProps & {
  controller:Controller; current:TownNavLocation; world:M1CampaignData; profile:PlayerCampaignProfile;
  pins: ReturnType<typeof useTownFavorites>;
}) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(0);
  const results = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{if (results.current) results.current.scrollTop=0;},[query]);
  const matches = searchTown(query,world);
  const groupLabel = (item:DirectoryItem) => {
    if ('stageId' in item) {
      const first = accessibleStage(world,profile,item.stageId);
      return first && first.id !== item.stageId ? '未解锁 · 先去' + stageName(first) :
        regionName(world.dungeonById[item.stageId]) + ' · ' + (profile.clearedDungeons.includes(item.stageId) ? '已通关' : '查看路线');
    }
    if (SYSTEM_ACTIONS.includes(item)) return '系统';
    const group = DIRECTORY_GROUPS.find(entry=>entry.id===item.group);
    const page = 'sub' in item && item.section ? group?.subViews.find(v=>v.id===item.sub) : null;
    return page ? group?.label+' › '+page.label : group?.label;
  };
  const active = matches[selected] ?? matches[0];
  const reset = () => {setQuery('');setSelected(0);input.current?.focus();};
  const result = (item: DirectoryItem) => (
    <div key={destinationKey(item)} className="destination">
    <button type="button" className="directory-link" data-matched={active === item}
      aria-current={'sub' in item && item.section === current.section && item.sub === current.sub ? 'page' : undefined}
      onClick={() => go(item)}>
      <span>{item.label}</span>
      {item.key && <kbd>{item.key}</kbd>}
    </button>
    {!('stageId' in item) && <button type="button" className="pin-action" title={'固定或移除「'+item.label+'」'}
      aria-label={'固定到侧栏 · '+item.label} aria-pressed={pins.favorites.some(f=>destinationKey(f)===destinationKey(item))}
      onClick={()=>pins.pin(item)}>★</button>}
    </div>
  );
  return <MenuLayer name="directory" title="功能直达" onClose={close}>
    <section className="menu-window directory">
      <div className="menu-title">
        <MenuIcon name="menu" size={21}/><h2>功能直达</h2><span role="status">{pins.notice || '点星号固定到城镇侧栏'}　{pins.favorites.length} / 4</span>
        <button type="button" className="menu-close" aria-label="关闭菜单" data-gamepad-back onClick={close}><MenuIcon name="close"/></button>
      </div>
      <div className="directory-search">
        <MenuIcon name="search"/>
        <input ref={input} type="search" placeholder={caption("搜索功能、关卡或领主，如 复活币、附魔、松灯林")}
          data-default-focus autoComplete="off" maxLength={32} aria-label="搜索城镇功能" value={query}
          onChange={e => {setQuery(e.target.value); setSelected(0);}}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.key === 'Process') return;
            if (e.key === 'Escape' && query) {
              e.preventDefault(); reset();
            } else if (e.key === 'Enter' && active && !e.repeat) {
              e.preventDefault(); go(active);
            } else if (!query.trim() && e.key === 'ArrowDown') {
              e.preventDefault();
              e.currentTarget.closest('.directory')?.querySelector<HTMLElement>('.directory-link')?.focus();
            } else if (matches.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              const next = (selected + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
              setSelected(next);
              e.currentTarget.closest('.directory')?.querySelectorAll('.directory-link')[next]?.scrollIntoView({block:'nearest'});
            }
          }}/>
        {query && <button type="button" onClick={reset}>清空</button>}
      </div>
      {query.trim() ? <div ref={results} className="directory-scroll">
        <h3 className="menu-subtitle" role="status">{active ? active.label+'　·　第 '+(selected+1)+' 项，共 '+matches.length+' 项' : '没有匹配的功能'}</h3>
        {!matches.length && <p>可按页面名、快捷键或领主查找。试试「装备试算」「K」「复活币」或「牛头巨兽」。</p>}
        <div className="directory-results">{matches.map(item => <div key={'stageId' in item ? item.stageId : item.label}>
          <small>{groupLabel(item)}</small>
          {result(item)}
        </div>)}</div>
      </div> : <div className="directory-scroll directory-groups">
        {DIRECTORY_GROUPS.map(entry => <section key={entry.id}>
          <h3><img src={artURL('objects',entry.icon)} alt=""/>{entry.title}</h3>
          {entry.items.map(result)}
        </section>)}
      </div>}
      <footer className="menu-footer">
        <span>{controller ? (controller === 'dual' ? '方向键选择　× 确认　○ 返回' : '方向键选择　A 确认　B 返回') :
          query ? (active ? '↑ ↓ 选择　Enter '+('stageId' in active?'定位':'打开')+'　Esc 清空' : 'Esc 清空') : '方向键选择　Enter 打开　Esc 返回'}</span>
        {SYSTEM_ACTIONS.map(item => <button key={item.label} type="button" className="tide-btn" onClick={() => go(item)}>
          {item.label}
        </button>)}
      </footer>
    </section>
  </MenuLayer>;
}

export function CharacterStatus({ close, go, profile:p, world, core, account, job, sp, tp }: MenuProps & {
  profile: PlayerCampaignProfile; world:M1CampaignData; core:import('@core/simulation').SimulationConfigData; account:AccountSaveState; job:string; sp:number; tp:number;
}) {
  const m = p.materials;
  const weapon = p.equipped.weapon;
  const meal = p.activeMealId && world.mealById[p.activeMealId];
  const resources = [
    ['金币',m.gold],['无色晶屑',m.colorlessCubes],['有色晶块',m.coloredCubes],['深渊票',m.hellInvitations],
    ['炉岩炭',m.furnaceCoals],['强烈气息',m.powerfulEnergies],['首领精髓',m.bossCatalysts],['镇魂石',m.trueAncientStones],
    ['裂隙碎片',m.interdimensionalFragments],['烬背巨兽红豆',m.antonSoulFragments],['绝望印章',m.despairSeals],['共享金库',account.sharedVault.length+' 件'],
  ] as const;
  const resourceLinks:Record<string,Destination>={
    '金币':{sub:'forge'},'无色晶屑':{sub:'workshop',section:'alchemy'},'有色晶块':{sub:'workshop',section:'contract'},
    '深渊票':{sub:'hell',section:'wish'},'炉岩炭':{sub:'forge'},'强烈气息':{sub:'forge',section:'refine'},
    '首领精髓':{sub:'inventory',section:'sources'},'镇魂石':{sub:'hell',section:'ancient'},
    '裂隙碎片':{sub:'build',section:'chronicle'},'烬背巨兽红豆':{sub:'anton',section:'raidshop'},
    '绝望印章':{sub:'tower',section:'despair'},'共享金库':{sub:'vault'},
  };
  const completed = p.clearedDungeons.filter(id => world.dungeonById[id]).length;
  return <MenuLayer name="status" title="角色状态" onClose={close}>
    <section className="menu-window character-status">
      <div className="menu-title">
        <MenuIcon name="user" size={21}/><h2>角色状态</h2>
        <span>旅程与材料　·　通关 {completed} / {world.dungeons.length}</span>
        <button type="button" aria-label="关闭角色状态" className="menu-close" data-gamepad-back onClick={close}><MenuIcon name="close"/></button>
      </div>
      <div className="character-scroll">
        <div className="status-identity">
          <img src={portraitURL(p.jobId)} alt=""/>
          <div><strong>Lv.{p.level}　{p.characterName}</strong><span>{job}　·　已觉醒 {p.awakeningTier ?? 0} 次</span></div>
          {weapon && <EquipmentIcon id={weapon.templateId} large reinforceLevel={weapon.reinforceLevel}/>}
          <div><small>主武器</small><b>{weapon ? '+' + weapon.reinforceLevel + ' ' + gearLabel(weapon) : '未穿戴'}</b></div>
          <button type="button" className="tide-btn" data-default-focus onClick={() => go({sub:'inventory'})}>行囊与配装　I</button>
        </div>
        <CharacterStatsStrip profile={p} m1Data={world} core={core}/>
        <div className="status-links">
          <button type="button" onClick={() => go({sub:'build'})}>
            <strong>技能加点　<kbd>K</kbd></strong><span>剩余 SP {sp}　TP {tp}</span><span>预设 {(p.activeSkillPresetIndex ?? 0) + 1}　护石 {p.equippedTalismans?.length ?? 0}/3</span>
          </button>
          <button type="button" onClick={() => go({sub:'workshop',section:'rest'})}>
            <strong>旅馆休整　›</strong><span>活力 {p.vitality}/{p.maxVitality}　战意 +{computeBattleFervorBonusPct(p.vitality,p.maxVitality)}%</span>
            <span>复活币 {p.reviveCoins}　{caption("旅者的甘露")} {p.consumables.remiKiss}</span>
          </button>
          <button type="button" onClick={() => go({sub:'workshop',section:'contract'})}>
            <strong>晶体契约　›</strong><span>{projectCrystalContract(resolveCrystalContractMode(p)).label}</span><span>新出征时生效</span>
          </button>
        </div>
        <div className="status-shortcuts">
          <button onClick={()=>go({sub:'workshop',section:'meal'})}>料理　{meal?caption(meal.name):'未选用'} ›</button>
          <button onClick={()=>go({sub:'workshop',section:'dolls'})}>人偶　{p.activeSupportDollId?world.dollById[p.activeSupportDollId]?.name:'未出战'} ›</button>
          <button onClick={()=>go({sub:'squad',section:'assist'})}>支援兵　{p.explorerAssists?.length??0} / 3 ›</button>
          <button onClick={()=>go({action:'offhand'})}>副武器　{p.secondaryWeaponUid?'已登记':'未登记'} ›</button>
        </div>
        <h3 className="menu-subtitle">持有材料 <small>点选前往相关功能</small></h3>
        <div className="status-materials">{resources.map(([label,amount]) =>
          <button type="button" key={label} onClick={()=>go(resourceLinks[label])}>
            <span>{label}</span><b>{(amount??0).toLocaleString()}</b>
          </button>)}</div>
        <div className="status-progress">
          <button type="button" onClick={()=>go({sub:'tower'})}>{caption("暮钟塔")} <b>{p.towerHighestFloor ?? 0}/45</b></button>
          <button type="button" onClick={()=>go({sub:'tower',section:'despair'})}>{caption("绝境高塔")} <b>{p.despairTowerHighestFloor ?? 0}/100</b></button>
          <button type="button" onClick={()=>go({sub:'tower',section:'illusion'})}>{caption("迷梦塔")} <b>{p.illusionTowerHighestFloor ?? 0}/25</b></button>
          <button type="button" onClick={()=>go({sub:'anton'})}>{caption("烬背巨兽讨伐")} <b>{p.antonRaidClears ?? 0} 次</b></button>
        </div>
      </div>
      <footer className="menu-footer">
        <span>{p.activeRun ? '已有房门进度，续玩时沿用出发配置' : '城镇面板显示当前穿戴，临时增益以实战为准'}</span>
        <button type="button" className="tide-btn" onClick={() => go({sub:'squad'})}>冒险团</button>
        <button type="button" className="tide-btn" onClick={() => go({sub:'journal'})}>冒险手记</button>
        <button type="button" className="tide-btn" onClick={close}>返回</button>
      </footer>
    </section>
  </MenuLayer>;
}
