import { skillName, displayText, caption } from "@core/displayNames";
import {EXPLORER_ASSIST_CATALOG,FIXED_SHORTCUT_SCAN_ORDER,normalizeLockedManualSkillId,
  type AccountKeybindings,type DungeonRunEngine} from '@core/index';
import {gearEffect} from '@core/weaponAttack';
import type {DungeonHudModel} from './dungeonHudModel';
import {battleCommand,battleKey,type Controller} from './gamepad';
import {EquipmentIcon,gearGrades,gearLabel,SkillIcon} from './WorldArtUI';

interface Props {
  run:DungeonRunEngine;
  model:DungeonHudModel;
  keys:AccountKeybindings;
  controller:Controller;
}

export function PauseSkills({run,model,keys,controller}:Props) {
  const slots=model.skillRows.flat();
  const excluded=new Set(run.getLockedManualSkills().map(normalizeLockedManualSkillId));
  const bar=run.weaponRules>=36?run.getActiveHotbarSlotsV36():undefined;
  const active=model.activeHotbarPage===0?'A':'B';
  const other=active==='A'?'B':'A';
  const otherMap=bar && (active==='A'?bar.resolvedLayout.pageB:bar.resolvedLayout.pageA);
  const moves=run.getAvailableSkills();
  const labels=(id:string,command:string)=>excluded.has(normalizeLockedManualSkillId(id))?'手搓已锁定':command||'快捷栏施放';
  return <>
    <div className="pause-skill-heading">
      <strong>{model.isTransformBarActive?'变身快捷栏':bar?'当前页 '+active:'当前快捷栏'}</strong>
      {bar && <span>{run.transformBar.getActiveSpec(run.player.buffs,run.weaponRules)?.locksHotbarPage?'变身结束后可以翻页':
        '战斗中按 '+model.hotbarPageToggleLabel+' 翻到 '+other+' 页'}</span>}
    </div>
    <div className="pause-skill-grid">
      {slots.map(slot=><div key={slot.slotKey} data-state={slot.state}>
        {slot.skill && slot.state!=='locked'?<SkillIcon id={slot.iconKey??slot.skill.id}/>:<b>◇</b>}
        <div>
          <strong>{slot.tooltipName||slot.displayName||'空槽'}</strong>
          <small>{slot.lockHint || (slot.skill?labels(slot.skill.id,slot.commandLabel):'回城后可装配')}</small>
        </div>
        <div><kbd>{slot.keyLabel}</kbd>
          {slot.remainingLabel && <small>{slot.remainingLabel}</small>}
          {slot.state==='linked_locked' && <small>共用冷却</small>}
        </div>
      </div>)}
    </div>
    {otherMap && <>
      <div className="pause-skill-heading"><strong>{other} 页</strong>
        <span>就绪 {model.inactivePageReadyCount}　冷却 {model.inactivePageCooldownCount}</span>
      </div>
      <div className="pause-skill-grid">
        {FIXED_SHORTCUT_SCAN_ORDER.map(slot=>{
          const id=otherMap[slot];
          const move=moves.find(s=>s.id===id);
          if(!move)return null;
          const remaining=model.offbarCooldowns.find(s=>s.skillId===id)?.remainingLabel;
          return <div key={slot}><SkillIcon id={move.id}/>
            <div><strong>{skillName(move)}</strong><small>{labels(move.id,move.command.length>1?battleCommand(move.command,keys,controller):'')}</small></div>
            <div><kbd>{battleKey(slot,keys,controller,run.weaponRules)}</kbd>{remaining && <small>{remaining}</small>}</div>
          </div>;
        })}
      </div>
      {!model.inactivePageReadyCount && !model.inactivePageCooldownCount && <p>另一页暂无可用招式。回城后可在「技能与转职 → 快捷栏与指令」中装配。</p>}
    </>}
    {model.offbarCooldowns.filter(s=>s.source!=='inactive_page').map(s=>
      <p key={s.skillId}>{displayText('skill/'+s.skillId+'/name',s.name)}　{s.commandLabel} · 剩余 {s.remainingLabel}</p>)}
  </>;
}

export function PauseLoadout({run,model,keys,controller}:Props) {
  const p=run.profile;
  const alternate=run.weaponSwap.allowedInThisRun && run.weaponSwap.getInactiveWeapon();
  const doll=p.activeSupportDollId && run.m1Data.dollById[p.activeSupportDollId];
  const assist=p.activeExplorerAssist && EXPLORER_ASSIST_CATALOG[p.activeExplorerAssist];
  const key=(slot:string)=>battleKey(slot,keys,controller,run.weaponRules);
  const ready=(ticks:number)=>ticks>0?'冷却 '+Math.ceil(ticks/60)+' 秒':'就绪';
  return <>
    <div className="pause-skill-heading"><strong>战斗装备</strong><span>本局金币 +{model.goldCollected.toLocaleString()}　无色 {model.cubeDisplay}</span></div>
    {[run.combatWeapon,alternate].map((item,index)=>item && <div className="pause-item" key={index}>
      <EquipmentIcon id={item.templateId} reinforceLevel={item.reinforceLevel}/>
      <div><strong data-quality={item.rarity}>{index?'备用':'手持'} · +{item.reinforceLevel} {gearLabel(item)}</strong>
        <span>{gearEffect(item,run.weaponRules)}</span>
        {index===1 && <small>{key('WeaponSwap')} 切换　·　{ready(run.weaponSwap.getRemainingCooldownTicks(run.tick))}</small>}
      </div>
    </div>)}
    {!run.combatWeapon && <p>当前未装备主武器。</p>}
    {!run.isArenaMatch && !run.isDeathTower && <div className="pause-support">
      <p><kbd>{key('doll')}</kbd> 人偶　{doll?caption(doll.name)+' ×'+(p.ownedDolls?.[doll.id]??0)+'　'+((p.ownedDolls?.[doll.id]??0)>0?ready(run.supportDollCooldownTicks):'已用完'):'回城后可在工坊制作'}</p>
      <p><kbd>{key('assist')}</kbd> 支援　{assist?caption(assist.name)+' · '+caption(assist.skillName)+'　'+ready(run.explorerAssistCooldownTicks):'回城后在冒险团登记主力支援兵'}</p>
      <p><kbd>{key('Wheel')}</kbd> 战术轮盘　{run.companionApcs.length?'同行 '+run.companionApcs.length+' 人':'本场没有同行副官'}</p>
    </div>}
    <div className="pause-skill-heading"><strong>本局拾取 · {run.collectedGear.length} 件</strong><span>按获得顺序倒序显示</span></div>
    {!run.collectedGear.length && <p>本局还没有拾取装备。</p>}
    {run.collectedGear.slice().reverse().map((item,i)=><div className="pause-item" key={item.uid+i}>
      <EquipmentIcon id={item.templateId}/>
      <div><strong data-quality={item.rarity}>{gearLabel(item)}</strong>
        <span>Lv.{item.levelReq} · {gearGrades[item.rarity]}　{gearEffect(item,run.weaponRules)}</span>
      </div>
    </div>)}
  </>;
}
