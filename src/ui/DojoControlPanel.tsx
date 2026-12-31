import { JOB_LABELS_CN } from './jobNames';
import { skillName, caption, gearName, weaponSummary } from '@core/displayNames';
import {ARMOR_LABEL} from './CharacterChoice';
import {bindingText} from '@core/townSkillLoadout';
import {emptySlotYellow} from '@core/wishWeapons';
import {DrillMoves, LessonPanel} from './ProfessionTraining';
import {SkillForms} from './SkillForms';
import { EquipmentIcon, SimplifiedSkillIcons } from './WorldArtUI';
import { archiveName, gearNameMatches, weaponReference, weaponSearchKey } from './weaponReference';
import React, { useState } from 'react';
import { HAND_DRILLS, type HandDrill } from '@core/handCombat';
import { AWAKENING_DRILLS, type AwakeningDrill } from '@core/awakening';
import { sceneBySkill } from '@render/apparitionScore';
import { techniques, toggleTechnique } from '@core/skillOptions';
import type { DojoLoadoutOverrides } from '@render/dojoLoadout';
import type { DojoLoadoutUiState } from '@render/dojoLoadoutController';
import { battleKey,type Controller } from './gamepad';
import {
  isVoyage,
  voyages,
  chargeLabel,
  chargeMethod,
  getVoyageResourceForRules,
  TACTICS_V36,
  formatVoyageClassTitle,
  formatVoyageSkillTitle,
  type DisplayTitleMode,
} from '@core/voyages';
import { voyageMotions } from '@render/voyageMotion';
import { relics, relicById } from '@core/relics';
import { gearURL } from '@render/worldLooks';
import { phrases, phraseBenefits } from '@core/combatPhrases';
import type { BaseClassId } from '@core/types';
import {
  DEFAULT_KEYBINDINGS,
  resolveNextDrillWeaponId,
  type AccountKeybindings,
  createEmptyRawInput,
  runFixedStepReplayAtRefreshRate,
  type ClassId,
  type CombatSimulation,
  type ElementType,
  type RaceTag,
} from '@core/index';

interface Props {
  sim: CombatSimulation;
  keybindings?: AccountKeybindings;
  controller: Controller;
  showHitboxes: boolean;
  showTimeline: boolean;
  muted: boolean;
  onToggleHitboxes: () => void;
  onToggleTimeline: () => void;
  onToggleMute: () => void;
  onForceRefresh: () => void;
  onReturnToTown?: () => void;
  onKickPractice?: () => void;
  onRecognition?: () => void;
  onCast?: (key:string)=>void;
  onOpenStudio?: (classId: ClassId) => void;
  onPrepareLoadout?: (overrides: DojoLoadoutOverrides, commit: () => void) => void;
  loadoutState?: DojoLoadoutUiState;
  onRetryLoadout?: () => void;
  panelGamepadActive?: boolean;
  onReturnToCanvas?: () => void;
  lockedManualSkills?: readonly string[];
  onToggleManualLock?: (skillId: string) => void;
  onUseWorldToy?: () => void;
  displayTitleMode?: DisplayTitleMode;
}

export const DojoControlPanel: React.FC<Props> = ({
  sim,
  keybindings=DEFAULT_KEYBINDINGS,
  showHitboxes,
  controller,
  showTimeline,
  muted,
  onToggleHitboxes,
  onToggleTimeline,
  onToggleMute,
  onForceRefresh,
  onReturnToTown,
  onKickPractice,
  onRecognition,
  onCast,
  onOpenStudio,
  onPrepareLoadout,
  loadoutState,
  onRetryLoadout,
  panelGamepadActive = false,
  onReturnToCanvas,
  lockedManualSkills,
  onToggleManualLock,
  onUseWorldToy,
  displayTitleMode = 'dual',
}) => {
  const simplified = React.useContext(SimplifiedSkillIcons);
  const [collapsed, setCollapsed] = useState(false);
  const [miss,setMiss]=useState(false);
  const [filter,setFilter]=useState('');
  const [jobQuery,setJobQuery]=useState('');
  const [topic,setTopic]=useState('home');
  const weapons=React.useMemo(()=>sim.data.weapons.filter(w=>!filter.trim() || gearNameMatches(w,weaponSearchKey(filter))),[filter,sim.data.weapons]);
  const weaponList=React.useRef<HTMLDivElement>(null);
  const [loadedIcons,setLoadedIcons]=useState<ReadonlySet<string>>(()=>new Set());
  React.useEffect(()=>{
    const list=weaponList.current;
    if(!list)return;
    if(typeof IntersectionObserver==='undefined'){
      setLoadedIcons(new Set(weapons.map(w=>w.id)));
      return;
    }
    // The browser's lazy-image margin can span both the outer sidebar and
    // its nested weapon list. Only request rows approaching the viewport.
    const observer=new IntersectionObserver(entries=>{
      const newlyVisible=entries.filter(e=>e.isIntersecting);
      if(!newlyVisible.length)return;
      const ids=newlyVisible.map(e=>(e.target as HTMLElement).dataset.weaponAsset!);
      newlyVisible.forEach(e=>observer.unobserve(e.target));
      setLoadedIcons(previous=>new Set([...previous,...ids]));
    },{rootMargin:'120px 0px'});
    list.querySelectorAll('[data-weapon-asset]').forEach(node=>observer.observe(node));
    return ()=>observer.disconnect();
  },[weapons,collapsed,sim.mentor]);
  const classes=React.useMemo(()=>(Object.keys(sim.data.classPacks) as ClassId[]).filter(cid=>{
    const job=JOB_LABELS_CN[cid];
    return !jobQuery.trim() || [job.base,job.lineageCn,job.firstAwakening,job.secondAwakening,...sim.data.classPacks[cid].skills.map(s=>skillName(s))]
      .join(' ').toLowerCase().includes(jobQuery.trim().toLowerCase());
  }),[jobQuery,sim.data.classPacks]);
  let currentBar:ReturnType<typeof sim.getActiveHotbarSlotsV36>|undefined;
  const readBar=()=>currentBar??=sim.getActiveHotbarSlotsV36();
  const key=(slot:string)=>battleKey(slot,keybindings,controller,sim.weaponRules);
  const skillBinding=(id:string,slot:string)=>sim.weaponRules>=36?
    bindingText(id,readBar().resolvedLayout,key):key(slot);
  const originalSlot=(slot:string)=>{
    const skill=sim.classPack.skills.find(s=>s.slotKey===slot);
    return skill?skillBinding(skill.id,slot):key(slot);
  };
  const [showcase,setShowcase]=useState(relics[0].id);
  const selected=sim.data.weapons.find(w=>w.id===showcase)!;
  const combo=phrases[sim.player.classId as BaseClassId];
  const [determinismReport, setDeterminismReport] = useState<string | null>(null);
  const drill=Object.values(HAND_DRILLS).find(d=>d.job===sim.player.classId&&d.weapons.some(id=>id===sim.weapon.id));
  const swapKey=Object.values(keybindings).includes('KeyB')?'':' (B)';
  const runLoadoutSwitch = (overrides: DojoLoadoutOverrides, commit: () => void) => {
    if (onPrepareLoadout) {
      onPrepareLoadout(overrides, () => {
        commit();
        onForceRefresh();
      });
    } else {
      commit();
      onForceRefresh();
    }
  };
  const startDrill=(kind:HandDrill, reaction?:'light'|'anchor')=>{
    const setup = HAND_DRILLS[kind];
    runLoadoutSwitch(
      {
        classId: setup.job,
        weaponId: setup.weapons[reaction === 'anchor' ? 1 : 0],
        extraWeaponIds: setup.weapons,
        keepCurrentWeapon: false,
      },
      () => {
        sim.startHandDrill(kind, reaction);
        if (showHitboxes) onToggleHitboxes();
      }
    );
  };

  if (sim.mentor && onReturnToTown) {
    return (
      <div data-focus-scope="dojo-sidebar" data-gamepad-active={panelGamepadActive ? 'true' : 'false'}>
        {panelGamepadActive && onReturnToCanvas && (
          <div style={{ padding: '6px 10px', background: '#1b2234', borderBottom: '1px solid #6ec7ff' }}>
            <button type="button" className="tide-btn primary" data-gamepad-back data-default-focus="true" onClick={onReturnToCanvas}>
              {controller==='dual'?'○':'B'} 返回战斗
            </button>
          </div>
        )}
        <LessonPanel sim={sim} keys={keybindings} pad={controller} refresh={onForceRefresh} leave={onReturnToTown} />
      </div>
    );
  }
  if (collapsed) {
    return (
      <aside className="dojo-sidebar collapsed" data-focus-scope="dojo-sidebar" data-gamepad-active={panelGamepadActive ? 'true' : 'false'}>
        {panelGamepadActive && onReturnToCanvas && (
          <button type="button" className="tide-btn primary" data-gamepad-back onClick={onReturnToCanvas} title="返回画布战斗">
            战
          </button>
        )}
        <button
          type="button"
          className="tide-btn active"
          onClick={() => setCollapsed(false)}
          aria-label="展开修炼面板" title="展开修炼面板"
        >
          ◀
        </button>
        {onReturnToTown && (
          <button
            type="button"
            className="tide-btn primary"
            style={{ marginTop: 8 }}
            onClick={onReturnToTown}
            aria-label="返回城镇" title="返回城镇"
          >
            城
          </button>
        )}
      </aside>
    );
  }

  const runLiveDeterminismCheck = () => {
    const script = [
      { tick: 1, input: { ...createEmptyRawInput(), right: true } },
      { tick: 60, input: { ...createEmptyRawInput(), quickSlots: { Q: true } } },
      { tick: 90, input: { ...createEmptyRawInput(), quickSlots: { G: true } } },
      { tick: 160, input: { ...createEmptyRawInput(), quickSlots: { S: true } } },
    ];
    const r30 = runFixedStepReplayAtRefreshRate(sim.data, 20261209, script, 600, 30);
    const r60 = runFixedStepReplayAtRefreshRate(sim.data, 20261209, script, 600, 60);
    const r144 = runFixedStepReplayAtRefreshRate(sim.data, 20261209, script, 600, 144);
    const ok = r30.finalHash === r60.finalHash && r60.finalHash === r144.finalHash;
    setDeterminismReport(
      ok
        ? `✓ 30/60/144Hz 哈希一致: #${r60.finalHash}`
        : `✗ 偏差: ${r30.finalHash} vs ${r144.finalHash}`
    );
  };

  const perSlot = sim.weapon.modifiers.dynamicPrimaryYellowPerEmptySlotPct;
  const emptyCount = perSlot ? sim.getBalmungEmptySummary().effectiveEmptyCount : 0;
  const bd = sim.dpsMetrics.lastBreakdown;
  const elapsedSec = (sim.dpsMetrics.elapsedTicks / 60).toFixed(1);

  return (
    <aside className="dojo-sidebar" data-focus-scope="dojo-sidebar" data-gamepad-active={panelGamepadActive ? 'true' : 'false'}>
      {panelGamepadActive && onReturnToCanvas && (
        <div className="btn-row" style={{ marginBottom: 8 }}>
          <button
            type="button"
            className="tide-btn primary"
            data-gamepad-back
            data-default-focus="true"
            style={{ width: '100%' }}
            onClick={onReturnToCanvas}
          >
            面板操作中 · 按 {controller==='dual'?'○':'B'} 返回战斗
          </button>
        </div>
      )}
      <div className="sidebar-header">
        <span className="sidebar-title">{caption("岑岳修炼场")}</span>
        <div className="btn-row">
          <button type="button" className="tide-btn" onClick={onToggleMute}>
            {muted ? '🔇 静音' : '🔊 音效'}
          </button>
          <button type="button" className="tide-btn" aria-label="收起修炼面板" onClick={() => setCollapsed(true)}>
            ▶
          </button>
        </div>
      </div>
      <nav className="dojo-links" aria-label="修炼面板直达">
        {([['home','顶部'],['class','职业'],['forms','形态'],['show','试演'],['relic','名器'],['practice','专项'],['gear','武器'],['choices','配装'],['target','靶标'],['stats','统计']] as const)
          .filter(([id])=>id!=='show'||onCast)
          .map(([id,title])=><button type="button" key={id} aria-current={id===topic?'location':undefined} onClick={event=>{
            setTopic(id);
            const host=event.currentTarget.closest<HTMLElement>('.dojo-sidebar');
            if (id==='home') { host?.scrollTo(0,0); return; }
            const section=host?.querySelector<HTMLElement>('[data-dojo-section="'+id+'"]');
            section?.scrollIntoView({block:'start'});
            if(panelGamepadActive) section?.querySelector<HTMLElement>('button:enabled,select:enabled,input:enabled')?.focus({preventScroll:true});
          }}>{title}</button>)}
      </nav>
      {onReturnToTown && (
        <div className="btn-row" style={{ marginBottom: 8 }}>
          <button
            type="button"
            className="tide-btn primary"
            style={{ flex: 1 }}
            onClick={onReturnToTown}
          >
            ◀ 返回城镇
          </button>
          {onOpenStudio && (
            <button
              type="button"
              className="tide-btn active"
              style={{ flex: 1 }}
              onClick={() => onOpenStudio(sim.player.classId)}
            >
              🎨 帧盒工坊
            </button>
          )}
        </div>
      )}

      {loadoutState?.loading && (
        <div className="section-card" role="status" aria-live="polite" style={{ padding: '6px 10px', color: '#ffe58f', fontSize: 12 }}>
          正在载入所选职业/武器外观资源…
        </div>
      )}
      {loadoutState?.error && (
        <div className="section-card" role="alert" style={{ padding: '6px 10px', borderColor: '#ff5c70', color: '#ffb3be', fontSize: 12 }}>
          <div>资源载入失败（已保留原组合）：{loadoutState.error}</div>
          {onRetryLoadout && (
            <button type="button" className="tide-btn primary" style={{ marginTop: 6 }} onClick={onRetryLoadout}>
              重试载入
            </button>
          )}
        </div>
      )}
      {sim.drill && <section className="section-card" aria-label="实练进度">
        <strong>{sim.drill.entry.profession} · {sim.drill.entry.drillCategory}</strong>
        <p className="weapon-sub">{sim.drill.entry.objective}</p>
        <DrillMoves skills={sim.classPack.skills} category={sim.drill.entry.drillCategory} keys={keybindings} pad={controller}/>
        <p aria-live="polite">{sim.drill.prompt}</p>
        {sim.drill.remaining(sim.tick)>0 && <div className="weapon-sub">
          还剩 {(sim.drill.remaining(sim.tick)/60).toFixed(1)} 秒
          {sim.drill.entry.drillCategory==='浮空压起身' && ' · 连击 '+sim.drill.combo+'/12'}
        </div>}
        {!sim.drill.completed&&<div className="btn-row">
          <button className="tide-btn" onClick={()=>{sim.resetDojo();onForceRefresh();}}>重练本题</button>
          {sim.drill.entry.drillCategory==='柔化取消爆发'&&<button className="tide-btn" onClick={()=>{sim.startDpsTimer(15);onForceRefresh();}}>开始计时 15 秒</button>}
        </div>}
      </section>}
      {onRecognition && <button className="tide-btn" onClick={onRecognition}>遮名试武 · 五种剑 / 经典名器 / 神器史诗</button>}
      <div className="dojo-form-options" data-dojo-section="forms">
      {combo && <div className="weapon-sub">{combo.name} · 按提示顺序命中，每步限时 6 秒。{phraseBenefits[combo.reward]}。</div>}
      <SkillForms keyLabel={skillBinding} pack={sim.data.classPacks[sim.player.classId]} selected={sim.selectedTechniques} level={85}
        disabled={sim.paused||sim.player.state==='skill'} choose={id=>{
          const nextSelected = toggleTechnique(sim.selectedTechniques, id);
          runLoadoutSwitch({ selectedTechniques: nextSelected }, () => {
            sim.toggleTechnique(id);
          });
        }}/>
      {techniques.filter(t=>t.job===sim.player.classId).map(t=>
        <button key={t.id} type="button" className="tide-btn" disabled={sim.paused||sim.player.state==='skill'}
          onClick={()=>{
            const nextSelected = toggleTechnique(sim.selectedTechniques, t.id);
            runLoadoutSwitch({ selectedTechniques: nextSelected }, () => {
              sim.toggleTechnique(t.id);
            });
          }}>
          {sim.selectedTechniques.includes(t.id)?'恢复原技':'试用 '+t.title} · {originalSlot(t.slot)} · {caption(t.referenceName)}
        </button>)}
      </div>
      {onCast && <section aria-label="觉醒试演" data-dojo-section="show" className="section-card hand-drill-card">
        <div className="section-label"><span>觉醒试演</span>
          <label><input checked={miss} type="checkbox" onChange={ev=>setMiss(ev.target.checked)}/> 挥空</label>
        </div>
        <select className="tide-select" aria-label="试演职业" value={sim.player.classId}
          onChange={e=>{
            const nextJob = e.target.value as ClassId;
            setJobQuery('');e.currentTarget.blur();
            runLoadoutSwitch({ classId: nextJob, keepCurrentWeapon: false }, () => {
              sim.switchClass(nextJob);
            });
          }}>
          {Object.values(sim.data.classPacks).map(p=><option key={p.classId} value={p.classId}>{formatVoyageClassTitle(p.classId, displayTitleMode, p.classNameCn)}</option>)}
        </select>
        {isVoyage(sim.player.classId) && (() => {
          const vId = sim.player.classId;
          const vRes = getVoyageResourceForRules(vId, sim.weaponRules) ?? voyages[vId].resource;
          return <span className="weapon-sub">
          {voyageMotions[vId].idea}<br/>
          {chargeLabel(vId, sim.weaponRules)} {sim.voyageCharge.value}/{voyages[vId].capacity} · 每招只计一次，
          {chargeMethod(vId,slot=>battleKey(slot,keybindings,controller), sim.weaponRules)}。<br/>
          满槽后，{originalSlot('D')} 触发「{TACTICS_V36[vRes].label}」，
          {TACTICS_V36[vRes].benefit}。没有收益时保留蓄能。<br/>
          {originalSlot('E')} 或觉醒命中可改为追加 {voyages[vId].capacity*14}% 首段伤害。
        </span>;
        })()}
        {sim.technique.enabled&&sim.player.classId==='spitfire'&&<span className="weapon-sub">先选晶体属性，按 {originalSlot('G')} 装填后按 {originalSlot('Q')}，手弩改为三束散射</span>}
        {sim.technique.enabled&&sim.player.classId==='striker'&&<span className="weapon-sub">一觉期间连按 {key('X')} 加速聚敌，再按 {originalSlot('R')} 提前踢出</span>}
        {sim.technique.enabled&&sim.player.classId==='mechanic'&&<span className="weapon-sub">一觉起手时左右移动可调整传送门位置</span>}
        {(['R','T','Y'] as const).map((slot,i)=>{
          const skill=sim.classPack.skills.find(s=>s.slotKey===slot)!;
          const scene=sceneBySkill.get(skill.id);
          return <button key={slot} data-performance={skill.id} type="button" disabled={sim.paused} className="tide-btn performance-line"
            onClick={()=>{
              const cid = sim.player.classId;
              const drillWpn = slot === 'R' && Object.hasOwn(AWAKENING_DRILLS, cid)
                ? AWAKENING_DRILLS[cid as AwakeningDrill].weapon
                : undefined;
              runLoadoutSwitch(
                { classId: cid, weaponId: drillWpn, keepCurrentWeapon: false },
                () => {
                  sim.prepareAwakening(cid, slot, miss);
                  if (showHitboxes) onToggleHitboxes();
                  onCast(slot);
                }
              );
            }}>
            <span>{['一觉','二觉','真觉'][i]}</span>
            <span>{formatVoyageSkillTitle(skill, sim.player.classId, displayTitleMode).replace(/\s*\((一觉|二觉|真觉)\)$/,'')}</span>
            {scene && !simplified && <img alt="" src={'/art/world/apparitions/'+scene.id+'.webp'}/>}
          </button>;
        })}
      </section>}
      <section data-dojo-section="relic" aria-label="名器试武" className="section-card relic-choice">
        <div className="section-label"><span>名器试武</span><span>{selected.weaponSubTypeCn} · Lv.{selected.levelReq}</span></div>
        <select aria-label="名器对照" className="tide-select" value={showcase} onChange={e=>{setShowcase(e.target.value);e.currentTarget.blur();}}>
          {sim.data.weapons.filter(w=>relicById.has(w.id)).map(w=>
            <option key={w.id} value={w.id}>{archiveName(w.id)??w.weaponSubTypeCn} · {gearName(w)}</option>)}
        </select>
        <div className="relic-preview">
          <img src={gearURL(showcase)} alt={gearName(selected)}/>
          <div><strong>{gearName(selected)}</strong><p>{weaponSummary(selected)}</p></div>
        </div>
        <button type="button" className="tide-btn" disabled={sim.paused} onClick={()=>{
          const job=(Object.keys(sim.data.classPacks) as ClassId[]).find(id=>JOB_LABELS_CN[id].allowedWeapons.includes(selected.weaponSubType));
          if(!job)return;
          runLoadoutSwitch(
            { classId: job, weaponId: selected.id, keepCurrentWeapon: false },
            () => {
              sim.switchClass(job);
              sim.resetDojo();
              sim.spawnTarget('dojo_void_ferman');
              sim.aiAttackEnabled=false;
              sim.equipWeapon(selected.id);
              sim.player.x=470;sim.player.y=408;sim.player.facing=1;
              sim.enemy.x=546;sim.enemy.y=408;
              if(showHitboxes)onToggleHitboxes();
            }
          );
        }}>装备并就位</button>
      </section>
      <div className="section-card hand-drill-card" data-dojo-section="practice">
        <div className="section-label"><span>法器同靶试武</span><span>{key('X')} 普攻</span></div>
        <div className="btn-row">{([['staff','法杖'],['rod','魔杖'],['totem','图腾'],['cross','十字架']] as const).map(([sub,label])=>
          <button key={sub} type="button" className="tide-btn" disabled={sim.paused} onClick={()=>{
            const item = sim.data.weapons.find((w) => w.weaponSubType === sub);
            const targetJob: ClassId = sub === 'staff' || sub === 'rod' ? 'elementalist' : 'crusader';
            runLoadoutSwitch(
              { classId: targetJob, weaponId: item?.id, keepCurrentWeapon: false },
              () => {
                sim.startCastingPractice(sub);
                if(showHitboxes)onToggleHitboxes();
              }
            );
          }}>{label}</button>)}</div>
      </div>
      {/* 1. Full 28 Playable Classes Switch (T0 20 + T1/T2 8!) */}
      <div className="section-card hand-drill-card">
        <div className="section-label"><span>一觉试招</span><span>{originalSlot('R')} 释放</span></div>
        <div className="btn-row">
          {(Object.keys(AWAKENING_DRILLS) as AwakeningDrill[]).map(job =>
            <button type="button" key={job} className="tide-btn" disabled={sim.paused}
              onClick={() => {
                runLoadoutSwitch(
                  { classId: job, weaponId: AWAKENING_DRILLS[job].weapon, keepCurrentWeapon: false },
                  () => {
                    sim.startAwakeningDrill(job);
                    if (showHitboxes) onToggleHitboxes();
                  }
                );
              }}>{JOB_LABELS_CN[job].base}一觉</button>)}
        </div>
        {onKickPractice && <div className="btn-row">
          <button type="button" className="tide-btn" disabled={sim.paused} onClick={onKickPractice}
            title={caption("在灰铆首房对照两只轻型十夫长与两只重型牛头护卫")}>
            强踢聚敌 · 群怪试踢
          </button>
        </div>}
        <div className="section-label"><span>同靶换装</span></div>
        <div className="btn-row">
          <button type="button" className="tide-btn" disabled={sim.paused} onClick={()=>startDrill('pistols')}>{caption("机巧师试枪")}</button>
          <button type="button" className="tide-btn" disabled={sim.paused} onClick={()=>startDrill('fists')}>{caption('破阵拳师试拳')}</button>
        </div>
        {drill&&<div className="drill-current">
          <span>{sim.weapon.weaponSubTypeCn} · {key('X')} 普攻 · {originalSlot('A')} {sim.classPack.skills.find(s=>s.slotKey==='A')?.name}</span>
          <button type="button" className="tide-btn primary" disabled={sim.paused} onClick={()=>{
            const nextWpn = resolveNextDrillWeaponId(sim);
            runLoadoutSwitch(
              { weaponId: nextWpn ?? undefined, keepCurrentWeapon: true },
              () => {
                sim.cycleDrillWeapon();
              }
            );
          }}>
            {sim.queuedWeapon ? '待换'+sim.queuedWeapon.weaponSubTypeCn+' · 撤回' : '换到'+drill.labels[sim.weapon.id===drill.weapons[0]?1:0]}{swapKey}
          </button>
        </div>}
        <div className="section-label"><span>敌人受击</span></div>
        <div className="btn-row">
          <button type="button" className="tide-btn" disabled={sim.paused} onClick={()=>startDrill('fists','light')}>轻靶浮空</button>
          <button type="button" className="tide-btn" disabled={sim.paused} onClick={()=>startDrill('fists','anchor')}>重靶破韧</button>
        </div>
        {sim.player.classId==='striker' && <div className="drill-current">
          <span>{key('Z')} 上勾拳 · {originalSlot('S')} 背摔削韧</span>
        </div>}
      </div>

      <div className="section-card" data-dojo-section="class">
        <div className="section-label">
          <span>职业切换 · {Object.keys(sim.data.classPacks).length} 职</span>
          <span>{ARMOR_LABEL[JOB_LABELS_CN[sim.player.classId].armorMastery]}精通</span>
        </div>
        <input type="search" className="tide-select dojo-job-search" aria-label="查找修炼职业" placeholder="输入职业、觉醒名或招式"
          value={jobQuery} onChange={e=>setJobQuery(e.target.value)}/>
        <select
          aria-label="修炼职业"
          className="tide-select"
          style={{ width: '100%', marginBottom: 6 }}
          value={classes.includes(sim.player.classId)?sim.player.classId:''}
          onChange={(e) => {
            const nextJob = e.target.value as ClassId;
            setJobQuery('');e.currentTarget.blur();
            runLoadoutSwitch({ classId: nextJob, keepCurrentWeapon: false }, () => {
              sim.switchClass(nextJob);
            });
          }}
        >
          {!classes.includes(sim.player.classId) && <option disabled value="">{classes.length?'找到 '+classes.length+' 个职业，选择后切换':'没有匹配的职业'}</option>}
          {classes.map((cid) => (
            <option key={cid} value={cid}>
              [{JOB_LABELS_CN[cid].lineageCn}] {JOB_LABELS_CN[cid].base} · {JOB_LABELS_CN[cid].secondAwakening}
            </option>
          ))}
        </select>
        <div className="btn-row">
          {(
            [
              ['weapon_master', caption("百兵剑士")],
              ['berserker', caption("赤刃")],
              ['asura', caption("听澜剑士")],
              ['striker', caption("破阵拳师")],
              ['ranger', caption("游枪")],
              ['vagabond', caption("华庭剑主")],
              ['kunoichi', caption("焰忍")],
              ['dark_knight', '黑武'],
            ] as Array<[ClassId, string]>
          ).map(([cid, label]) => (
            <button
              key={cid}
              type="button"
              className={`tide-btn ${sim.player.classId === cid ? 'active' : ''}`}
              style={{ flex: '1 1 22%', padding: '3px 4px' }}
              onClick={() => {
                runLoadoutSwitch({ classId: cid, keepCurrentWeapon: false }, () => {
                  sim.switchClass(cid);
                });
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="btn-row"
          style={{ marginTop: 6, borderTop: '1px solid #302438', paddingTop: 6 }}
        >
          <span style={{ fontSize: 11, color: '#f5b938', alignSelf: 'center' }}>
            真觉（{originalSlot('Y')}）共享冷却
          </span>
          <button
            type="button"
            className={`tide-btn ${sim.trueAwakeningLink === 'first' ? 'active' : ''}`}
            disabled={!sim.canChangeTrueAwakeningLink()}
            title={
              sim.canChangeTrueAwakeningLink()
                ? '真觉与一觉共享冷却'
                : '觉醒冷却中不可战中改绑，请先重置冷却'
            }
            onClick={() => {
              sim.setTrueAwakeningLink('first');
              onForceRefresh();
            }}
          >
            关联一觉 ({originalSlot('R')})
          </button>
          <button
            type="button"
            className={`tide-btn ${sim.trueAwakeningLink === 'second' ? 'active' : ''}`}
            disabled={!sim.canChangeTrueAwakeningLink()}
            title={
              sim.canChangeTrueAwakeningLink()
                ? '真觉与二觉共享冷却'
                : '觉醒冷却中不可战中改绑，请先重置冷却'
            }
            onClick={() => {
              sim.setTrueAwakeningLink('second');
              onForceRefresh();
            }}
          >
            关联二觉 ({originalSlot('T')})
          </button>
        </div>
      </div>

      {/* 2. Classic Lineage Weapons */}
      <div className="section-card" data-dojo-section="gear">
        <div className="section-label">
          <span>试用武器　{weapons.length} / {sim.data.weapons.length}</span>
          <span>命中停顿 {sim.weapon.baseHitstopTicks} 帧</span>
        </div>
        <div className="btn-row">
          <input type="search" className="tide-select" style={{width:'100%'}} aria-label="检索试武装备" placeholder="输入剑种、装备名或资料名" value={filter}
            onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onChange={e=>setFilter(e.target.value)}/>
          {!weapons.length && <button className="tide-btn" onClick={()=>setFilter('')}>没有匹配武器 · 清空搜索</button>}
          <div className="dojo-weapon-list" key={filter} ref={weaponList}>
          {weapons.map((w) => {
            const locked = w.requiresLightsabreMastery && !sim.classPack.canUseLightsabre;
            return (
              <button
                key={w.id} data-weapon-asset={w.id}
                type="button"
                disabled={locked}
                className={`tide-btn weapon-item ${sim.weapon.id === w.id ? 'active' : ''}`}
                title={`${weaponSummary(w)}\n${weaponReference(w.id, sim.data.weapons)}`}
                onClick={() => {
                  runLoadoutSwitch(
                    { weaponId: w.id, keepCurrentWeapon: true },
                    () => {
                      sim.equipWeapon(w.id);
                    }
                  );
                }}
              >
                <span className={w.rarity === 'epic' ? 'w-epic' : 'w-unique'}>
                  {loadedIcons.has(w.id)?<EquipmentIcon id={w.id}/>:<picture className="equipment-frame" aria-hidden="true"/>}
                  {sim.queuedWeapon?.id === w.id && <small>收招后换装 </small>}
                  [{w.weaponSubTypeCn}] {gearName(w)}
                  {archiveName(w.id) && <small className="reference-alias">{archiveName(w.id)}</small>}
                </span>
                <span className="weapon-sub">
                  {locked ? caption("百兵剑士专属") : `${w.baseHitstopTicks}刻 | CD${w.physCdPct >= 0 ? '+' : ''}${w.physCdPct}%`}
                </span>
              </button>
            );
          })}
          </div>
        </div>

        <p className="weapon-sub">{weaponReference(sim.weapon.id, sim.data.weapons)}</p>
        {perSlot != null && perSlot > 0 && (
          <div className="slider-row">
            <span>有效空槽 {emptyCount} / 12 · 主黄字 +{emptySlotYellow(perSlot,emptyCount,sim.weapon.modifiers.dynamicPrimaryYellowMaxPct)}%</span>
            {sim.usesPresetSlots ? <span className="weapon-sub">按当前双页配置计算</span> : <input
              aria-label="试算空槽数量"
              type="range"
              min={0}
              max={12}
              value={sim.emptyQuickSlots.size}
              onChange={(e) => {
                sim.setEmptyQuickSlotCount(Number(e.target.value));
                onForceRefresh();
              }}
            />}
          </div>
        )}
      </div>

      {/* 3. Accessories, CP Talismans & Crystal Contract */}
      <div className="section-card" data-dojo-section="choices">
        <div className="section-label">
          <span>配装试验 · 饰品、护石和契约</span>
        </div>
        {sim.equippedChronicle && <div className="dojo-chronicle">
          <button type="button" className="tide-btn" aria-pressed={sim.chronicleEnabled}
            disabled={!!sim.player.activeSkill}
            onClick={()=>{sim.chronicleEnabled=!sim.chronicleEnabled;onForceRefresh();}}>
            {sim.chronicleEnabled?'暂停':'启用'}{caption("裂隙套 ·")} {caption(sim.equippedChronicle.name)}
          </button>
          <p className="weapon-sub">{sim.chronicleEnabled?caption(sim.equippedChronicle.summary):caption("本场暂停裂隙套，战役穿戴不变。")}</p>
        </div>}
        <div className="btn-row">
          {sim.data.accessories.map((acc) => (
            <button
              key={acc.id}
              type="button"
              className={`tide-btn ${sim.enabledAccessories.has(acc.id) ? 'active' : ''}`}
              title={caption(acc.summary)}
              onClick={() => {
                sim.toggleAccessory(acc.id);
                onForceRefresh();
              }}
            >
              {caption(acc.name)}
            </button>
          ))}
          <button
            type="button"
            className={`tide-btn ${sim.talismanEnabled && sim.trainingStoneCount!==0 ? 'active' : ''}`}
            disabled={!!sim.player.activeSkill || sim.trainingStoneCount===0 || !!sim.drill || !!sim.mentor}
            onClick={() => {
              sim.talismanEnabled = !sim.talismanEnabled;
              onForceRefresh();
            }}
          >
            CP 护石 · {sim.mentor||sim.drill?'课程禁用':sim.trainingStoneCount===0?'未装备':
              !sim.talismanEnabled?'关闭':sim.trainingStoneCount===undefined?'演示':`${sim.trainingStoneCount} 枚生效`}
          </button>
        </div>

        <div className="btn-row" style={{ marginTop: 6 }}>
          {(
            [
              ['off', null, '关闭'],
              ['fire', 'fire', '火契约'],
              ['ice', 'ice', '冰契约'],
              ['light', 'light', '光契约'],
              ['dark', 'dark', '暗契约'],
              ['colorless', null, '无色(+45/+45/+65)'],
            ] as ReadonlyArray<
              readonly [import('@core/crystalContract').CrystalContractMode, ElementType | null, string]
            >
          ).map(([mode, el, label]) => {
            const active =
              sim.crystalContractMode === mode ||
              (mode !== 'colorless' && mode !== 'off' && sim.crystalElement === el && sim.crystalContractMode === 'off');
            return (
              <button
                key={mode}
                type="button"
                className={`tide-btn ${active ? 'active' : ''}`}
                onClick={() => {
                  sim.crystalContractMode = mode;
                  sim.crystalElement = el;
                  onForceRefresh();
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Target Spawner & Race Override */}
      <div className="section-card" data-dojo-section="target">
        <div className="section-label">
          <span>选择靶标和种族</span>
        </div>
        <div className="btn-row">
          <p className="task-note">{caption(sim.enemy.def.summary)}</p>
          {sim.data.targets.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tide-btn ${sim.enemy.def.id === t.id ? 'active' : ''}`}
              title={caption(t.summary)}
              onClick={() => {
                sim.spawnTarget(t.id);
                onForceRefresh();
              }}
            >
              {caption(t.shortName)}
            </button>
          ))}
          <button
            type="button"
            className={`tide-btn ${sim.aiAttackEnabled ? 'active' : ''}`}
            onClick={() => {
              sim.aiAttackEnabled = !sim.aiAttackEnabled;
              onForceRefresh();
            }}
          >
            {sim.aiAttackEnabled?'停止靶标攻击':'让靶标攻击'}
          </button>
        </div>

        <div className="btn-row" style={{ marginTop: 6 }}>
          {(['demon', 'machine', 'undead', 'insect'] as RaceTag[]).map((r) => (
            <button
              key={r}
              type="button"
              className={`tide-btn ${sim.enemy.race === r ? 'active' : ''}`}
              onClick={() => {
                sim.setTargetRace(r);
                onForceRefresh();
              }}
            >
              {r === 'demon'
                ? '恶魔'
                : r === 'machine'
                  ? '机械(漏油)'
                  : r === 'undead'
                    ? '不死(弱光)'
                    : '虫族(弱火)'}
            </button>
          ))}
        </div>
      </div>

      {/* 5. Debug Overlays & 15s DPS / 10-Multiplier Breakdown */}
      <div className="section-card" data-dojo-section="stats">
        <div className="section-label">
          <span>打桩计时与伤害明细</span>
          <span>
            {sim.dpsMetrics.active ? `${elapsedSec} / ${sim.dpsMetrics.durationSec} 秒` : `累计 ${elapsedSec}s`}
          </span>
        </div>
        <div className="btn-row" style={{ marginBottom: 7 }}>
          <button
            type="button"
            className={`tide-btn ${showHitboxes ? 'active' : ''}`}
            onClick={onToggleHitboxes}
          >
            3D 判定盒: {showHitboxes ? '开' : '关'}
          </button>
          <button
            type="button"
            className={`tide-btn ${showTimeline ? 'active' : ''}`}
            onClick={onToggleTimeline}
          >
            帧时间轴: {showTimeline ? '开' : '关'}
          </button>
          <button
            type="button"
            className="tide-btn primary"
            onClick={() => {
              sim.startDpsTimer(15);
              onForceRefresh();
            }}
          >
            15 秒打桩
          </button>
          <button type="button" className="tide-btn active" onClick={()=>{sim.startDpsTimer(30);onForceRefresh();}}>30 秒打桩</button>
          <button
            type="button"
            className="tide-btn"
            onClick={() => {
              sim.resetDojo();
              onForceRefresh();
            }}
          >
            重置
          </button>
          {(() => {
            const v35 = sim.getV35ClassMechanicSnapshot();
            const count = v35.worldToyCount ?? 0;
            const cd = v35.worldToyCooldownTicks ?? 0;
            const imm = v35.cleanseImmunityTicks ?? 0;
            return (
              <button
                type="button"
                className={`tide-btn ${imm > 0 ? 'active' : ''}`}
                disabled={count <= 0 || cd > 0}
                title={caption("测试净化铃（清除全异常并赋 10s 免疫，15s CD）")}
                onClick={() => {
                  if (onUseWorldToy) onUseWorldToy();
                  else {
                    sim.useWorldToy();
                    onForceRefresh();
                  }
                }}
              >
                {!Object.values(keybindings).includes('Digit6') && '[6] '}{caption("净化铃×")}{count}
                {cd > 0 ? ` (${(cd / 60).toFixed(1)}s)` : imm > 0 ? ` · 免疫 ${(imm / 60).toFixed(1)}s` : ''}
              </button>
            );
          })()}
        </div>

        {onToggleManualLock && (() => {
          const locked = new Set(sim.resolveManualLockPreferences(lockedManualSkills ?? []));
          const pool=readBar();
          const cmdSkills = [...sim.classPack.skills,...pool.universalSkills].filter((s) => s.slotKey !== 'X' && s.command.length > 1);
          const assigned = new Set(sim.resolveManualLockPreferences(cmdSkills.map(s=>s.id)));
          if (cmdSkills.length === 0) return null;
          return (
            <details style={{ marginBottom: 8 }}>
              <summary style={{ cursor: 'pointer', fontSize: 12, color: '#e6d8c3' }}>
                单招手搓锁（已锁 {cmdSkills.filter((s) => locked.has(s.id)).length} / {cmdSkills.length} 招）
              </summary>
              <div className="btn-row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 4 }}>
                {cmdSkills.map((sk) => {
                  const isLocked = locked.has(sk.id);
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      className={`tide-btn ${isLocked ? 'active' : ''}`}
                      aria-pressed={isLocked}
                      disabled={!assigned.has(sk.id)}
                      title={assigned.has(sk.id)?undefined:'脱栏技能保留手搓入口'}
                      onClick={() => onToggleManualLock(sk.id)}
                    >
                      {isLocked ? '🔒' : '🔓'} {skillName(sk)}
                    </button>
                  );
                })}
              </div>
            </details>
          );
        })()}

        <div className="dps-grid">
          <div className="dps-cell">
            <span>总伤害</span>
            <strong>{sim.dpsMetrics.totalDamage.toLocaleString()}</strong>
          </div>
          <div className="dps-cell">
            <span>秒伤 DPS</span>
            <strong>{sim.dpsMetrics.dps.toLocaleString()}</strong>
          </div>
          <div className="dps-cell">
            <span>命中 / 暴击</span>
            <strong>
              {sim.dpsMetrics.hitCount} / {sim.dpsMetrics.critCount}
            </strong>
          </div>
          <div className="dps-cell">
            <span>手搓施放次数</span>
            <strong>{sim.dpsMetrics.commandCasts}</strong>
          </div>
        </div>

        {bd && (
          <div className="mult-table">
            <span>
              力智放大: <b>×{bd.mStat.toFixed(2)}</b>
            </span>
            <span>
              技攻乘区: <b>×{bd.mSkill.toFixed(2)}</b>
            </span>
            <span>
              属强({bd.selectedElement ?? '无'}): <b>×{bd.mElem.toFixed(2)}</b>
            </span>
            <span>
              防御穿透: <b>×{bd.mDef.toFixed(3)}</b>
            </span>
            <span>
              黄字乘区: <b>×{bd.mYellow.toFixed(2)}</b>
            </span>
            <span>
              暴击乘区: <b>×{bd.mCrit.toFixed(2)}</b>
            </span>
            <span>
              破招{bd.halgiBonusApplied ? caption("(骨环)") : ''}: <b>×{bd.mCounter.toFixed(2)}</b>
            </span>
            <span>
              破韧虚弱: <b>×{bd.mGroggy.toFixed(2)}</b>
            </span>
            <span>
              最终伤害: <b>×{bd.mFinalAtk.toFixed(2)}</b>
            </span>
            <span>
              白字段数: <b>{bd.whiteHits.length}条</b>
            </span>
          </div>
        )}

        <div style={{ marginTop: 8 }}>
          <button
            type="button"
            className="tide-btn"
            style={{ width: '100%' }}
            onClick={runLiveDeterminismCheck}
          >
            对比 30/60/144 Hz 录像
          </button>
          {determinismReport && (
            <div
              style={{
                marginTop: 4,
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                color: determinismReport.startsWith('✓') ? '#6df59a' : '#ff6b7c',
              }}
            >
              {determinismReport}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
