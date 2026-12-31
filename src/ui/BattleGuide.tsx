import { caption, skillName } from '@core/displayNames';
import {basicStyle} from '@core/basicActions';
import {cancelOpen,cancelWindow} from '@core/combatTiming';
import { formatTicksSeconds, reboundWindow } from './statusTime';
import { QUICK_REBOUND_MAX_INVULN_TICKS,formatKeyCodeLabel,type AccountKeybindings,type DungeonRunEngine } from '@core/index';
import {bossTip} from '@core/encounterPatterns';
import {canDetonate} from '@core/fieldDevices';
import {battleKey,battleCommand,padKey,type Controller} from './gamepad';

function tip(run:DungeonRunEngine,kb:AccountKeybindings,pad:Controller) {
  const p=run.player;
  const key=(s:string,code:string)=>padKey(s,pad,run.weaponRules) || formatKeyCodeLabel(code);
  const trigger=(id:string,original:string)=>{
    if(run.weaponRules<36)return battleKey(original,kb,pad,run.weaponRules);
    const bar=run.getActiveHotbarSlotsV36();
    const slot=Object.entries(bar.slotSkills).find(([,s])=>s?.id===id)?.[0];
    if(slot)return battleKey(slot,kb,pad,run.weaponRules);
    const other=run.activeHotbarPage===0?bar.resolvedLayout.pageB:bar.resolvedLayout.pageA;
    const alternate=Object.entries(other).find(([,bound])=>bound===id)?.[0];
    if(alternate)return '换页后 '+battleKey(alternate,kb,pad,run.weaponRules);
    const skill=run.getAvailableSkills().find(s=>s.id===id);
    return skill?.command.length?battleCommand(skill.command,kb,pad):'技能键';
  };
  if (run.waitingForPracticeInput) return '独立练习 · 移动或出招开始，结束后不扣除补给';
  if (p.backstep && p.state==='jump') return '后跳 · 落地后可以接招';
  if (run.weaponRules>=24 && p.state==='jump')return '空中按 '+key('X',kb.attack)+' · '+basicStyle(run.profile.jobId)[1];
  const down = pad ? '↓' : formatKeyCodeLabel(kb.down);
  if (run.trapped) return '寒雾缠身 · 交替按 '+(pad?'← →':formatKeyCodeLabel(kb.left)+' '+formatKeyCodeLabel(kb.right))+' 挣脱 '+run.trapped.edges+'/3';
  if (reboundWindow(run)) return '按住 '+key('C',kb.jump)+' 受身 · 最多保护 1.5 秒';
  if (p.state==='quick_rebound') return '受身保护 '+formatTicksSeconds(QUICK_REBOUND_MAX_INVULN_TICKS-p.quickReboundTicks)+' · 留意下一击';
  const boss=run.enemies.find(e=>e.def.id===run.dungeon.bossId);
  if(run.weaponRules>=31 && boss?.def.tier==='elite' && run.getCurrentRoomDef().type==='boss' &&
      run.enemies.some(e=>e.uid!==boss.uid&&e.def.id===boss.def.id))return '双精英夹击 · 先移到外侧，别让另一人绕后';
  if(boss && !['anton_mateka_boss','anton_agnes_boss','anton_tog_boss'].includes(boss.def.aiStyle)) {
    if(run.weaponRules>=18 && run.dungeon.id==='ps_grandine' && boss.def.id==='boss_ferman_grandine') {
      if(boss.aiState==='windup')return caption(boss.aiMoveLabel)+(boss.overloadHits!==undefined && run.breakerReady?' · 保险可用':'');
      if(!run.actionNoteActive)return boss.hp<=boss.maxHp*.5?'高热阶段 · 蓄势加快，留意落点':run.weaponRules>=20?'两次出招各命中一次，或上下离开横线':'攻破过载 · 蓄势时命中两次，或上下离开横线';
    }
    const hint=bossTip(boss,run.delezieWindDir);
    if(hint && (boss.aiState==='windup' || !run.actionNoteActive))return hint;
  }
  if (run.actionNoteActive) return run.actionNoteActive;
  if (run.isRoomCleared())
    return run.profile.level<6 ? '沿金线前往领主 · 菱形标记为可选奖励，过门自动拾取' : '';
  if (run.isLorienEntry && run.profile.jobId==='slayer_novice') {
    const move = pad ? '左摇杆' : [kb.up,kb.left,kb.down,kb.right].map(formatKeyCodeLabel).join('');
    const slash=run.getAvailableSkills().find(s=>s.slotKey==='A');
    const follow=slash?trigger(slash.id,'A'):key('A',kb.slotA);
    if (!run.maxCombo) return move+' 移动，让脚下阴影与敌人对齐。按 '+key('X',kb.attack)+' 普攻';
    if (p.hasHitCurrentAction && p.activeSkill?.slotKey==='X' && run.weaponRules>=18 &&
        cancelOpen(p,run.weaponRules)) return '命中 · '+down+' + '+key('C',kb.jump)+' 后跳，或接 '+key('Z',kb.skillZ)+' 上挑';
    if (p.hasHitCurrentAction && p.activeSkill?.slotKey==='X') return '命中！现在按 '+key('Z',kb.skillZ)+' 上挑，接 '+follow+' 追击';
    if (run.lorienRackSlot==='carried' && !pad) return '按 B 换一把试武架上的刀，过门自动归还';
    return '普通攻击命中后，接 '+key('Z',kb.skillZ)+' 上挑或 '+follow+caption(" 幽火斩");
  }
  if(run.weaponRules>=24 && run.profile.level<8 && !p.activeSkill){
    const moves=run.getAvailableSkills();
    const first=moves.find(s=>s.slotKey==='Z');
    const opener=first ? skillName(first) : '起手技';
    const preview=moves.find(s=>s.slotKey==='A');
    if(run.weaponRules>=31&&preview)return key('X',kb.attack)+' 普攻 · '+key('Z',kb.skillZ)+' '+opener+
      ' · '+trigger(preview.id,'A')+' '+skillName(preview).split(/[（(]/)[0].trim();
    return key('X',kb.attack)+' 普攻 · '+key('Z',kb.skillZ)+' '+opener+' · '+key('C',kb.jump)+' 起跳后按 '+key('X',kb.attack);
  }
  const carried=run.skillPrimitives.getCarriedBloodSword();
  if(carried){
    if(carried.queued||run.tick>=carried.expiresTick)return '血剑就绪 · 动作结束后下劈';
    return '血气之剑 '+carried.tier+'阶 · '+(carried.tier===3?'已蓄满':'命中蓄血')+' · '+trigger(carried.skillId,'R')+' 下劈';
  }
  if (run.profile.jobId==='mechanic' && canDetonate(run.summonedRobots)) return '装置已就位 · '+trigger('mechanic_d','D')+' 引爆';
  if (run.profile.jobId==='spitfire' && p.buffs.some(b=>b.id==='buff_spitfire')) return '装填完成 · '+trigger('spitfire_q','Q')+' 发射';
  if (run.profile.jobId==='striker' && run.discipline.links>0 && p.hasHitCurrentAction)
    return '柔化剩余 '+run.discipline.links+' 次 · 命中后接另一招';
  if (run.profile.jobId==='weapon_master' && run.tick<260 && !p.activeSkill && run.profile.level>=35) {
    const sub=run.combatWeapon?.weaponSubType;
    const draw=trigger('wm_draw_sword','G');
    if (sub==='zanbato')return caption("拔刀式 · 按住 ")+draw+' 蓄力，松开拔刀';
    if (sub==='lightsabre' || sub==='katana')return caption("拔刀式 · ")+draw+' 出招，再按同键追加回斩';
    if (sub==='short_sword')return caption("拔刀式 · ")+draw+' 环身横斩，短剑还会向前发出剑气';
    if (sub==='bludgeon')return caption("拔刀式 · ")+draw+' 横扫，钝器对倒地目标追加伤害';
  }
  return '';
}

export function BattleGuide({run,keys,controller}:{run:DungeonRunEngine;keys:AccountKeybindings;controller:Controller}) {
  if (run.status!=='playing' || run.paused || run.activePuzzle && !run.activePuzzle.solved) return null;
  const message=tip(run,keys,controller);
  if(!message) return null;
  return <div className="battle-guide">{message}</div>;
}

export function MentorMeter({run}:{run:DungeonRunEngine}) {
  if (!run.profile.stealSkillLearned || run.status!=='playing')return null;
  const id=run.profile.stealSkillId;
  return id==='shift' ? <div className="choice-indicator">折步 · {run.player.cooldowns.shift ?
    (run.player.cooldowns.shift/60).toFixed(1)+' s' : '命中后 ↑ / ↓ + 跳跃'}</div> :
    id==='reserve' ? <div className="choice-indicator">回流 · {run.choices.ready ?
      '下一招免无色' : run.choices.charges+' / 3'}</div> : null;
}

export function CancelMeter({run,kb,pad}:{run:DungeonRunEngine;kb:AccountKeybindings;pad:Controller}){
  const p=run.player,skill=p.activeSkill;
  if(run.weaponRules<20||run.paused||run.status!=='playing'||!skill||skill.slotKey!=='X')return null;
  const window=cancelWindow(p,run.weaponRules);
  if(!window)return null;
  const pct=(t:number)=>100*t/Math.max(1,p.skillEffectiveTotalTicks)+'%';
  const ready=cancelOpen(p,run.weaponRules);
  const pending=run.bufferedSlot;
  const text=pending?'已输入 · '+pending:ready?
    (!run.trapped && !p.z?(pad?'↓':formatKeyCodeLabel(kb.down))+' + '+(padKey('C',pad)||formatKeyCodeLabel(kb.jump))+' 后跳 / 接技能':'可接技能'):
    p.skillTick>window[1]?'收招':p.hasHitCurrentAction?'命中':'等待命中';
  return <div className="cancel-meter" data-ready={ready} aria-label="普攻取消时机">
    <div><span>普攻</span><b>{text}</b></div>
    <div className="cancel-track"><i style={{left:pct(window[0]),width:pct(window[1]-window[0]+1)}}/>
      <em style={{left:pct(p.skillTick)}}/></div>
  </div>;
}
