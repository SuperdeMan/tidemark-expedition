import { JOB_LABELS_CN } from './jobNames';
import { skillName, displayText, caption } from '@core/displayNames';
import {useTownField} from './TownTrail';
import {useRef,useState} from 'react';
import {DecisionDialog,type Decision} from './DecisionDialog';
import {emptySlotHelp, emptySlotLabel} from './emptySlots';
import {
  getStealPoolForJob,
  CURRENT_WEAPON_RULES,
  FIXED_SHORTCUT_SCAN_ORDER,
  UNIVERSAL_SKILL_CATALOG_V36,
  allocateClassPassiveSp,
  allocateSkillSp,
  allocateSkillTp,
  allocateUniversalSkillSp,
  assignSkillToHotbarSlotV36,
  autoTrain,
  createEmptyHotbarPageMap,
  getClassPassiveOptionalSpLevel,
  getClassPassivesForJobV36,
  getSkillBuildBudgetUsage,
  getUniversalSkillSpLevel,
  isSkillAssignableToHotbar,
  migrateProfileToHotbarLayoutV36,
  normalizeLockedManualSkillId,
  resetActiveSkillPreset,
  switchSkillPreset,
  type HotbarLayoutV36,
  type HotbarSlotKey,
  type M1CampaignData,
  type SkillDefinition,
  type WeaponRulesV36,
} from '@core/index';
import {bindingText, saveTownLayout, townSkillLoadout} from '@core/townSkillLoadout';
import {DarkKnightChainEditor} from './DarkKnightChainEditor';
import {activeTraining,playLevel,skillLock,trainingBands,band,previewPoint,trainingRate,
  trainingEffect,foundation,suggestTraining,readTraining,cooldownRate,powerRate,type SkillPoint} from '@core/skillTraining';
import {castOptions} from '@core/skillRhythm';
import {moveNote} from '@core/skillTips';
import {swordDanceTip} from '@core/swordSkills';
import {hasCertificate,profession} from '@core/professions';
import {phrases,phraseBenefits} from '@core/combatPhrases';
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
import {FocusOptions,type SchoolProps} from './ProfessionTraining';
import {battleKey,battleCommand} from './gamepad';
import {SkillIcon} from './WorldArtUI';

type Props=SchoolProps&{
  world:M1CampaignData;
  goMentor:()=>void;
  goAlbert:()=>void;
  practice:()=>void;
  rules?:WeaponRulesV36;
  displayTitleMode?:DisplayTitleMode;
  lockedManualSkills?:readonly string[];
  onLocksChanged?:(ids:string[])=>void;
  onToggleManualLock?:(skillId:string)=>void;
};
const pct=(rate:number)=>Number(((rate-1)*100).toFixed(2))+'%';
type SkillTreeTab = 'active' | 'universal' | 'passive' | 'steal';

export function SkillTree({profile:p,world,core,keys,pad,changed,goMentor,goAlbert,practice,rules=CURRENT_WEAPON_RULES,displayTitleMode='dual',lockedManualSkills,onToggleManualLock,onLocksChanged}:Props){
  const job=p.jobId,meta=JOB_LABELS_CN[job],novice=job==='slayer_novice';
  const jobDisplayTitle = isVoyage(job) ? formatVoyageClassTitle(job, displayTitleMode, meta.base) : meta.base;
  const skillTitle = (s: Pick<SkillDefinition, 'id' | 'slotKey' | 'name' | 'displayName'>) =>
    isVoyage(job) ? formatVoyageSkillTitle(s, job, displayTitleMode) : skillName(s);
  const presetIdx = Math.max(0, Math.min(2, p.activeSkillPresetIndex ?? 0));
  const loadout=townSkillLoadout(p,core,world,rules);
  const {selected,other}=loadout;
  const [decision,ask]=useState<Decision>();
  const tray=useRef<HTMLElement>(null);
  const [inspect,setInspect]=useTownField<string>('inspect','');
  const [activeTab,setActiveTab]=useTownField<SkillTreeTab>('category','active');
  const [trayPage,setTrayPage]=useTownField<0 | 1>('page',0);
  const [dragSkillId,setDragSkillId]=useState<string | null>(null);
  const [pending,setPending]=useState<'reset'|'auto'>();
  const budget=getSkillBuildBudgetUsage(p,presetIdx,rules);
  const book=activeTraining(p)!;
  const signature = novice?undefined:profession(job);
  const key=(slot:string)=>battleKey(slot,keys,pad,rules);
  const focused=selected.find(s=>s.slotKey===signature?.focus);
  const learnedStealIds = p.learnedStealSkillsByJob?.[job] ?? [];
  const stealSpecs = getStealPoolForJob(job);
  const allAssignableSkills=loadout.available;
  const passiveSkills = selected.filter((s) => s.skillOrigin === 'passive' || s.assignableToHotbar === false);
  const allInspectable = [...loadout.commands, ...other];
  const skill=allInspectable.find(s=>s.id===inspect)??(focused&&!skillLock(p,focused,rules)?focused:
    selected.find(s=>s.slotKey==='A'&&!skillLock(p,s,rules))??selected.find(s=>s.slotKey==='Z')!);
  const lock=skill.skillOrigin==='universal'||skill.skillOrigin==='steal' ? '' : skillLock(p,skill,rules);
  const active=selected.includes(skill);
  const training=readTraining(p);
  const parent=foundation(job,skill,rules);
  const sp=previewPoint(p,skill,'sp',budget.remainingSp,rules),tp=previewPoint(p,skill,'tp',budget.remainingTp,rules);
  const price=(s:SkillDefinition)=>book.skillSpLevels[s.id]??(rules>=36&&s.skillOrigin==='v36_active'?1:0);
  const trained = trainingRate(book,skill.id,skill.skillOrigin,rules);
  const nextPower = (kind:SkillPoint) => powerRate({...training,book:{
    ...book,
    skillSpLevels:{...book.skillSpLevels,[skill.id]:sp.level+Number(kind==='sp')},
    skillTpLevels:{...book.skillTpLevels,[skill.id]:tp.level+Number(kind==='tp')},
  }},skill);
  const plan=pending==='auto'?suggestTraining(p,selected,budget,rules):undefined;
  const source=p.equipped.weapon?.weaponSubType??'katana';
  const o = castOptions(skill,source,job,rules);
  const special = rules<36 ? '' : skill.id==='wm_illusion_sword_dance'
    ? swordDanceTip(source,!!p.equippedTalismans?.includes('voycp_weapon_master_W'))
    : skill.id==='wm_draw_sword_ex' ? '按住蓄力，环身斩后剑气向前飞出。每名敌人只受其中一段伤害'
    : skill.id==='wm_draw_sword' ? '蓄势后横斩周围。'+(source==='short_sword'?'短剑追加一道向前飞行的剑气':
      source==='zanbato'?'按住技能键蓄力，松开拔刀':source==='bludgeon'?'钝器对倒地或无法倒地的敌人追加伤害':'再次按技能键可追加一次回斩')
    : !skill.formId ? moveNote(skill.id) : '';
  const operations=[special,!special&&o.charge && '按住蓄力，松开释放',!special&&o.aim && '出招时按上下瞄准',
    !special&&o.repeat && (skill.id==='wm_draw_sword'?'再按同键追加回斩':'连按同键加速'),!special&&o.gather && '聚拢可移动目标',
    o.returnBlades && '再按收剑',skill.id==='mechanic_d' && '需先部署可引爆装置',
    skill.id==='spitfire_q' && caption("需先施放四系装填"),
    rules>=36 && skill.id==='lf_strengthen_throw' && '先投毒瓶，4 秒内再按同键，依次追投毒针、砖块和罗网。追投不另扣费',
    rules>=36 && skill.id==='voy_sable_mask_G' && '无方向强化伤害，↑ 提高暴击，↓ 减伤，← 或 → 加速。技能命中积累罪业，用贪婪之刺或魔化后的罪业引爆消耗层数',
    rules>=36 && skill.id==='voy_sable_mask_F' && '命中引爆全部罪业，每层使首击伤害提高 6%，最多 7 层',
    rules>=36 && skill.id==='voy_tide_engineer_F' && caption("同键依次切换浮游炮、旋雷者、捕食者和破潮者。破潮者重炮可溅射两名近敌"),
    rules>=36 && skill.id==='voy_ink_walker_F' && caption("墨身在场时再按同键，与墨身互换位置"),
    rules>=36 && skill.id==='voy_ink_walker_W' && caption("墨身在场时配合终结斩同步攻击，各自判定攻击范围"),
    rules>=36 && job==='red_ferry' && !skill.buffEffect && !['X','R','T','Y'].includes(skill.slotKey)
      && '收刀柔化可将前招未出手的伤害合并到后招首击。已发射的剑气独立结算',
    rules>=36 && skill.id==='summoner_wait_rally' && '停火期间再按同键可提前解除，冷却时间不变',
    rules>=36 && skill.skillOrigin==='v36_active' && (sp.level===0?'已洗至 0 级，免费重学后可装配':'首级免费，退至 0 级会卸下本招'),
  ].filter(Boolean);
  const select=(id:string)=>{setInspect(id);setPending(undefined);};
  function adjust(kind:SkillPoint,delta:number){
    const fn=kind==='sp'?allocateSkillSp:allocateSkillTp;
    const result=fn(p,skill.id,delta,rules);
    setPending(undefined);
    if(result.ok){
      const removed=kind==='sp'&&skill.skillOrigin==='v36_active'&&result.newLevel===0&&lockedSet.has(skill.id);
      if(removed)onLocksChanged?.((lockedManualSkills??[]).filter(id=>id!==skill.id));
      changed(skillTitle(skill)+' · '+kind.toUpperCase()+' +'+result.newLevel+(removed?' · 已解除手搓锁':''));
    }
  }
  const lesson=!novice && !isVoyage(job)?phrases[job]:undefined;
  const lockedSet=new Set((lockedManualSkills??[]).map(normalizeLockedManualSkillId).filter(id=>loadout.reachable.has(id)));

  const currentTrayLayout=loadout.layout, slotSummary=loadout.summary;
  const slotLabel=(s:SkillDefinition)=>s.slotKey==='X'||s.slotKey==='Z'?key(s.slotKey):bindingText(s.id,currentTrayLayout,key);
  function commitHotbarLayout(nextLayout:HotbarLayoutV36,msg:string){
    const removed=saveTownLayout(p,nextLayout,loadout.commands,lockedManualSkills,onLocksChanged);
    changed(removed?msg+' · 已自动解除脱栏手搓锁':msg);
  }

  function assignSkillToSlot(targetPage: 0 | 1, slotKey: HotbarSlotKey, skillId: string | null) {
    if (skillId !== null) {
      const targetSkill = allAssignableSkills.find((s) => s.id === skillId);
      if (!targetSkill || !isSkillAssignableToHotbar(targetSkill)) {
        changed('该技能不可拖入快捷栏（被动/基础键仅自动或固定键生效）');
        return;
      }
    }
    const baseLayout =
      p.hotbarPages?.[job]?.[presetIdx] ??
      migrateProfileToHotbarLayoutV36(p, { coreData: core, m1Data: world, presetIndex: presetIdx });
    const nextLayout = assignSkillToHotbarSlotV36(baseLayout, targetPage, slotKey, skillId);
    const label = skillId
      ? `${displayText('skill/'+skillId+'/name',allAssignableSkills.find((s) => s.id === skillId)?.name ?? skillId)} → 页${targetPage === 0 ? 'A' : 'B'} [${key(slotKey)}]`
      : `已清空 页${targetPage === 0 ? 'A' : 'B'} [${key(slotKey)}]`;
    commitHotbarLayout(nextLayout, label);
  }

  const skillIsAssignedToHotbar = loadout.reachable.has(normalizeLockedManualSkillId(skill.id));
  const skillIsAssignable = isSkillAssignableToHotbar(skill) && loadout.byId.has(skill.id);

  function node(s:SkillDefinition){
    const reason=s.skillOrigin==='universal'||s.skillOrigin==='steal' ? '' : skillLock(p,s,rules)
      || (s.skillOrigin==='v36_active' && price(s)===0?'未学习':'');
    const manualLocked=lockedSet.has(normalizeLockedManualSkillId(s.id));
    const title = skillTitle(s);
    return <button type="button" className="skill-node" key={s.id} data-id={s.id} data-locked={!!reason}
      draggable={isSkillAssignableToHotbar(s)&&loadout.byId.has(s.id)}
      onDragStart={()=>setDragSkillId(s.id)}
      onDragEnd={()=>setDragSkillId(null)}
      aria-pressed={skill.id===s.id} onClick={()=>select(s.id)} title={title+' · '+(reason||'已解锁')+(manualLocked?' · 已锁手搓':'')}>
      <SkillIcon id={s.id}/><span><strong>{title}{manualLocked?' 🔒':''}</strong>
        <small>{reason||slotLabel(s)+'　'+(p.level<s.unlockLevel?'试用':'Lv.'+playLevel(s,rules))} {!reason && price(s)>0 && ' · +'+price(s)}
          {!!book.skillTpLevels[s.id] && ' / TP '+book.skillTpLevels[s.id]}</small></span>
    </button>;
  }
  return <section className="section-card skill-tree" aria-label="职业技能树">
    <div className="training-head"><b>{meta.base}　/　职业技能树</b>
      <span>剩余 SP <strong>{budget.remainingSp}</strong> / {budget.maxSp}　TP <strong>{budget.remainingTp}</strong> / {budget.maxTp}</span>
    </div>
    {decision && <DecisionDialog decision={decision} close={()=>ask(undefined)}/>}
    <div className="training-actions">
      {p.skillPresets!.map((pr,i)=><button className="tide-btn" key={pr.name} aria-pressed={i===p.activeSkillPresetIndex}
        onClick={()=>{switchSkillPreset(p,i);setPending(undefined);changed('已切换 · '+pr.name);}}>{pr.name}</button>)}
      <button className="tide-btn" onClick={()=>setPending('auto')}>推荐加点</button>
      <button className="tide-btn" onClick={()=>setPending('reset')}>重置本预设</button>
      <button className="tide-btn" onClick={()=>{tray.current?.scrollIntoView({block:'start'});tray.current?.querySelector('button')?.focus({preventScroll:true});}}>装配快捷栏</button>
      <button className="tide-btn active" onClick={practice}>去修炼场</button>
    </div>
    <div className="btn-row" role="tablist" aria-label="技能分类" style={{ marginBottom: 8 }}>
      {(
        [
          ['active', '主动技能'],
          ['universal', '通用技能'],
          ['passive', '职业被动'],
          ['steal', '偷学技能'],
        ] as const
      ).map(([tabId, label]) => (
        <button
          key={tabId}
          type="button"
          role="tab"
          aria-selected={activeTab === tabId}
          className={`tide-btn ${activeTab === tabId ? 'active' : ''}`}
          onClick={() => setActiveTab(tabId)}
        >
          {label}
        </button>
      ))}
    </div>
    {pending && <div className="training-review">
      <div>{plan?plan.changes.length?'追加 '+plan.sp+' SP、'+plan.tp+' TP，优先专精和高阶招式，保留已有加点。':'当前没有可追加的点数。':
        '重置「'+jobDisplayTitle+'」当前预设。其他职业、预设和符文保留。'}
        {plan && <small>{plan.changes.map(s=>skillTitle(s)+' +'+(plan.next.skillSpLevels[s.id]??0)+' / '+(plan.next.skillTpLevels[s.id]??0)).join('　')}</small>}</div>
      <button className="tide-btn" onClick={()=>setPending(undefined)}>取消</button>
      <button className="tide-btn primary" disabled={plan && !plan.changes.length} onClick={()=>{
        if(plan){if(!autoTrain(p,selected,rules))return;}else resetActiveSkillPreset(p,rules);
        setPending(undefined);changed(plan?'已应用推荐加点':'已重置当前职业预设');
      }}>{plan?'确认加点':'确认重置'}</button>
    </div>}
    <div className="tree-layout">
      <div>
        {activeTab === 'active' && (
          <>
            <div className="training-branches">
              {trainingBands.map((title,i)=>{
                const nodes=selected.filter(s=>band(s)===i).sort((a,b)=>a.unlockLevel-b.unlockLevel);
                if(!nodes.length)return null;
                return <div key={title} className="training-branch"><h4>{title}</h4>{nodes.map(node)}</div>;
              })}
            </div>
            {other.length>0 && <div className="reserve-moves">已换下 · 可退点或切回招式
              {other.map(node)}</div>}
          </>
        )}
        {activeTab === 'universal' && (
          <div className="training-branch" data-testid="universal-skill-tab">
            <h4>通用技能池（本职业当前预设独立 SP）</h4>
            {UNIVERSAL_SKILL_CATALOG_V36.map((u) => {
              const curLv = getUniversalSkillSpLevel(p, u.skillId, job, presetIdx);
              const isAct = u.assignableToHotbar;
              return (
                <div key={u.skillId} className="rank-control" style={{ marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <SkillIcon id={u.skillId} />
                    <div>
                      <b>{caption(u.name)}</b>{' '}
                      <small>
                        Lv.{curLv}/{u.maxLevel} · {u.spCostPerLevel} SP/级 · {isAct ? '主动(可上栏)' : '被动'}
                      </small>
                      <div style={{ fontSize: 11, opacity: 0.8 }}>{caption(u.summary)}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="tide-btn"
                      disabled={curLv <= u.freeBaseLevel}
                      onClick={() => {
                        const res = allocateUniversalSkillSp(p, u.skillId, -1, 36);
                        if (res.ok) changed(`${caption(u.name)} Lv.${res.newLevel}`);
                      }}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="tide-btn active"
                      disabled={curLv >= u.maxLevel || budget.remainingSp < u.spCostPerLevel}
                      onClick={() => {
                        const res = allocateUniversalSkillSp(p, u.skillId, 1, 36);
                        if (res.ok) changed(`${caption(u.name)} Lv.${res.newLevel}`);
                      }}
                    >
                      ＋
                    </button>
                    {isAct && (
                      <button type="button" className="tide-btn" disabled={curLv===0} title={curLv===0?'请先学习此技能':undefined} onClick={() => select(u.skillId)}>
                        选中装配
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {activeTab === 'passive' && (
          <div className="training-branch" data-testid="passive-skill-tab">
            <h4>职业机制被动树与武器精通（免费 Lv.1 觉醒基础 + 可选 SP 强化，不可上栏）</h4>
            {!novice && getClassPassivesForJobV36(job).map((spec) => {
              const key='passive/'+job+'.'+spec.id+'/';
              const name=displayText(key+'name',spec.name);
              const tierUnlocked =
                spec.autoGrantAtAwakeningTier === undefined
                  ? p.level >= spec.unlockLevel
                  : (p.awakeningTier ?? 0) >= spec.autoGrantAtAwakeningTier;
              const optLv = getClassPassiveOptionalSpLevel(p, spec.id, presetIdx);
              const optCap = spec.maxOptionalSpLevels ?? 0;
              return (
                <div key={spec.id} className="rank-control" style={{ marginBottom: 6 }}>
                  <div>
                    <b>{name}</b>{' '}
                    <small>
                      {spec.autoGrantAtAwakeningTier
                        ? tierUnlocked
                          ? `免费 Lv.1 + 可选 ${optLv}/${optCap} (${spec.spCostPerLevel} SP/级)`
                          : `需 ${spec.autoGrantAtAwakeningTier} 觉解锁`
                        : `Lv.${spec.unlockLevel} 常驻生效`}
                    </small>
                    <div style={{ fontSize: 11, opacity: 0.82 }}>{displayText(key+'summary',spec.summary)}</div>
                    {spec.weaponBranches && spec.weaponBranches.length > 0 && (
                      <div style={{ fontSize: 11, opacity: 0.72, marginTop: 2 }}>
                        {spec.weaponBranches.map((br) => caption(br.summary)).join(' · ')}
                      </div>
                    )}
                    {spec.awakening3Upgrades && spec.awakening3Upgrades.length > 0 && (
                      <div style={{ fontSize: 11, opacity: 0.78, marginTop: 2 }}>
                        {spec.awakening3Upgrades.map((u) => caption(u.summary)).join(' · ')}
                      </div>
                    )}
                  </div>
                  {optCap > 0 && tierUnlocked && (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="tide-btn"
                        disabled={optLv <= 0}
                        onClick={() => {
                          const res = allocateClassPassiveSp(p, spec.id, -1, 36);
                          if (res.ok) changed(`${name} 可选 +${res.newOptionalLevel}`);
                        }}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="tide-btn active"
                        disabled={optLv >= optCap || budget.remainingSp < spec.spCostPerLevel}
                        onClick={() => {
                          const res = allocateClassPassiveSp(p, spec.id, 1, 36);
                          if (res.ok) changed(`${name} 可选 +${res.newOptionalLevel}`);
                        }}
                      >
                        ＋
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {passiveSkills.length > 0 && passiveSkills.map(node)}
          </div>
        )}
        {activeTab === 'steal' && (
          <div className="training-branch" data-testid="steal-skill-tab">
            <h4>{caption("洛奇 · 同系借技")}</h4>
            <button className="tide-btn active" onClick={goAlbert}>{caption("前往洛奇试炼")}</button>
            {stealSpecs.length === 0 ? (
              <p style={{ fontSize: 12, opacity: 0.85 }}>当前系别暂无可偷学技能。</p>
            ) : (
              stealSpecs.map((spec) => {
                const learned = learnedStealIds.includes(spec.id);
                return (
                  <div key={spec.id} className="rank-control" style={{ marginBottom: 6 }}>
                    <div>
                      <b>{caption(spec.name)}</b> <small>{learned ? '已习得 · 可装配至 A/B 页或脱栏手搓' : caption("未习得 · 找洛奇学习")}</small>
                      <div style={{ fontSize: 11, opacity: 0.8 }}>{caption(spec.summary)}</div>
                    </div>
                    {learned && (
                      <button type="button" className="tide-btn active" onClick={() => select(spec.id)}>
                        选中装配
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
      <section className="tree-detail" data-skill={skill.id} aria-label="招式详情">
        <div className="tree-identity"><SkillIcon id={skill.id}/><div><strong title={displayText('skill/'+skill.id+'/note','') || undefined}>{skillTitle(skill)}</strong>
          <small>{!active && skill.skillOrigin!=='universal' && skill.skillOrigin!=='steal'?'已换下':lock||(p.level<skill.unlockLevel?'提前试用':'已解锁')}　{slotLabel(skill)}　{skill.command.length>1?battleCommand(skill.command,keys,pad):'快捷键'}</small></div></div>
        <p>基础冷却 {Number((skill.cooldownSec*cooldownRate(training,skill)).toFixed(2))} 秒　MP {skill.mpCostBase}　无色 {skill.cubeCost}</p>
        {skill.slotKey!=='X' && skill.command.length>1 && onToggleManualLock && (
          <div style={{ margin: '6px 0' }}>
            <button
              type="button"
              className={`tide-btn ${lockedSet.has(normalizeLockedManualSkillId(skill.id)) ? 'active' : ''}`}
              aria-pressed={lockedSet.has(normalizeLockedManualSkillId(skill.id))}
              disabled={!skillIsAssignedToHotbar && !lockedSet.has(normalizeLockedManualSkillId(skill.id))}
              title={!skillIsAssignedToHotbar ? '装回快捷栏后才能锁定手搓指令' : undefined}
              onClick={() => onToggleManualLock(skill.id)}
            >
              {lockedSet.has(normalizeLockedManualSkillId(skill.id))
                ? '已锁手搓 · 点击解除'
                : !skillIsAssignedToHotbar
                  ? '装上快捷栏后可锁定手搓'
                  : '锁定手搓 · 仅用快捷栏施放'}
            </button>
          </div>
        )}
        {!!operations.length && <p className="move-tips">{operations.join(' · ')}</p>}
        <p>{trainingEffect(skill)} +{pct(powerRate(training,skill))} {Math.abs(trained-powerRate(training,skill))>1e-6&&'（含强攻）'}</p>
        {skill.slotKey==='X' || skill.skillOrigin==='universal' || skill.skillOrigin==='steal' ? (
          <p>{skill.slotKey==='X'?'普通攻击随角色成长，无需加点。':'可放入任一页快捷栏，也可直接用指令施放。'}</p>
        ) : <>
          {parent && <button className="practice-path" onClick={()=>select(parent.id)}>
            {price(parent)>=3?'✓ ':''}{skillTitle(parent)} 需 +3　→　本招 SP 突破 +10</button>}
          {(['sp','tp'] as const).map(kind=>{
            const row=kind==='sp'?sp:tp,unit=kind.toUpperCase();
            return <div className="rank-control" key={kind}>
              <div><b>{unit} +{row.level} / {row.cap}</b><span>{row.price ? row.price+' 点 / 级':'首级免费'}</span></div>
              <div>
                <button className="tide-btn" aria-label={'退一级 '+unit} disabled={!!row.refund} title={row.refund} onClick={()=>adjust(kind,-1)}>−</button>
                <button className="tide-btn active" aria-label={'加一级 '+unit} disabled={!active||!!row.issue} onClick={()=>adjust(kind,1)}>＋</button>
                <button className="tide-btn" aria-label={'加满 '+unit} disabled={!active||!row.more} onClick={()=>adjust(kind,row.more)}>加满</button>
              </div>
              <small>{!active?'已换下，仅可退点':row.issue || '下一级 · +'+pct(nextPower(kind))}</small>
              {row.level>0 && row.refund && <small>{row.refund}</small>}
            </div>;
          })}
        </>}
      </section>
    </div>

    {loadout.chains.length>0&&<DarkKnightChainEditor profile={p} chains={loadout.chains} skills={allAssignableSkills.filter(s=>!['universal','steal'].includes(s.skillOrigin??''))} label={key} changed={changed}/>}
    {/* V36 dual-page layout and the equipped weapon’s actual empty-slot effect */}
    <section ref={tray} className="hotbar-config-tray" data-testid="hotbar-config-tray" aria-label="双页技能栏配置托盘" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(255,215,130,0.18)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <b>装配「{skillTitle(skill)}」</b>
          <button type="button" className={`tide-btn ${trayPage === 0 ? 'active' : ''}`} onClick={() => setTrayPage(0)}>
            页 A ({slotSummary.occupiedStaticA}/12)
          </button>
          <button type="button" className={`tide-btn ${trayPage === 1 ? 'active' : ''}`} onClick={() => setTrayPage(1)}>
            页 B ({slotSummary.occupiedStaticB}/12)
          </button>
        </div>
        <span style={{ fontSize: 12 }} data-testid="hotbar-balmung-summary" title={emptySlotHelp}>
          {emptySlotLabel(p,slotSummary)}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="tide-btn"
            onClick={() => ask({title:'应用推荐排布？',confirm:'应用推荐排布',
              message:'将重新安排当前预设的 A、B 两页快捷栏，覆盖自定义位置。加点和手搓指令不变。',
              apply:()=>commitHotbarLayout(loadout.recommended,'已应用推荐双页排布')})}
          >
            一键推荐双页
          </button>
          <button
            type="button"
            className="tide-btn"
            onClick={() => ask({title:'清空两页快捷栏？',confirm:'确认清空两页',danger:true,
              message:'清空当前预设的 A、B 两页。离开快捷栏的招式将解除手搓锁。'+(loadout.chains.length?'保留连招链占位。':'')+'其他预设不变。',
              apply:()=>{
              const emptyLayout: HotbarLayoutV36 = {
                layoutVersion: 1,
                pageA: createEmptyHotbarPageMap(),
                pageB: createEmptyHotbarPageMap(),
                followActiveOptions: currentTrayLayout.followActiveOptions,
              };
              commitHotbarLayout(emptyLayout, loadout.chains.length?'已清空普通快捷槽，保留连招链占位':'已清空双页快捷栏');
            }})}
          >
            清空全部快捷槽
          </button>
        </div>
      </div>
      <p className="task-note">{skillIsAssignable?'点击位置装入当前招式，或将招式图标拖到格子上。':'从上方选一个已学会的主动技能，就能把它装到快捷栏。'} 战斗中按 <kbd>{key('HotbarPage')}</kbd> 翻页。</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 4 }}>
        {FIXED_SHORTCUT_SCAN_ORDER.map((slotKey) => {
          const boundId = (trayPage === 0 ? currentTrayLayout.pageA : currentTrayLayout.pageB)[slotKey];
          const boundSkill = boundId ? loadout.byId.get(boundId) ?? null : null;
          const chain=loadout.chains.find(ch=>ch.boundPage===trayPage&&ch.boundSlotKey===slotKey);
          return (
            <div
              key={slotKey}
              data-tray-slot={`${trayPage}:${slotKey}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragSkillId) assignSkillToSlot(trayPage, slotKey, dragSkillId);
                setDragSkillId(null);
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                padding: '4px 6px',
                borderRadius: 4,
                border: '1px solid rgba(255,215,130,0.2)',
                background: boundSkill ? 'rgba(40,32,24,0.75)' : 'rgba(20,16,14,0.45)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                <strong>{key(slotKey)}{chain&&' · 排链 '+(chain.chainIndex+1)}</strong>
                {boundSkill && (
                  <button
                    type="button"
                    className="tide-btn"
                    style={{ padding: '0 4px', fontSize: 10 }}
                    title="移出快捷栏，保留手搓指令"
                    onClick={() => assignSkillToSlot(trayPage, slotKey, null)}
                  >
                    卸下
                  </button>
                )}
              </div>
              <button
                type="button"
                className="tide-btn"
                style={{ fontSize: 11, textAlign: 'left', padding: '2px 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                disabled={!skillIsAssignable}
                title={
                  !skillIsAssignable ? '当前选中技能不可上栏' : boundSkill
                    ? `${skillTitle(boundSkill)}（点击覆盖为当前选中技能「${skillTitle(skill)}」）`
                    : `点击将「${skillTitle(skill)}」装配到 页${trayPage === 0 ? 'A' : 'B'} [${key(slotKey)}]`
                }
                onClick={() => {
                  if (skillIsAssignable) assignSkillToSlot(trayPage, slotKey, skill.id);
                }}
              >
                {boundSkill ? skillTitle(boundSkill) : '空槽 · 点此装配'}
              </button>
            </div>
          );
        })}
      </div>
    </section>

    {(budget.spentSp>budget.maxSp||budget.spentTp>budget.maxTp) && <p>旧预设超出本版预算，已有等级保留。退点或重置后可以重新分配。</p>}
    <div className="tree-help">招式随等级解锁。每投入一级 SP 提高 3%，扩展技免费首级不计伤害加成。50 级起，可强化技能每级 SP 支持一级 TP，最多 5 级。TP 每级 +10%，Z 消耗 1 TP，其余招式消耗 2 TP。三套预设按职业独立计算。</div>
    {signature && <div className="school-instruction">
      <b>{signature.title}</b>　{signature.advice}
      {lesson && <small>{lesson.name} · {lesson.keys.map(key).join(' → ')}　每步限时 6 秒 · {phraseBenefits[lesson.reward]}</small>}
      {isVoyage(job) && <small>{chargeLabel(job,rules)} · {chargeMethod(job,key,rules)}　满槽后 {key('D')} {TACTICS_V36[getVoyageResourceForRules(job,rules) ?? voyages[job].resource].benefit}，{key('E')} 或觉醒追加伤害。</small>}
      {job!=='slayer_novice' && hasCertificate(p,job)?<FocusOptions profile={p} changed={changed} skills={selected}/>:
        <button className="tide-btn" onClick={goMentor}>前往导师解锁专精</button>}
    </div>}
  </section>;
}
