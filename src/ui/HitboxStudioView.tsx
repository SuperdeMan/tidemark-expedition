import { JOB_LABELS_CN } from './jobNames';
import {useMenuShortcut} from './useMenuShortcut';
import { DecisionDialog,type Decision } from './DecisionDialog';
import { SkillIcon } from './WorldArtUI';
import { artURL, awakeningTier } from '@render/worldLooks';
import React, { useEffect, useMemo, useState } from 'react';
import {
  applyStudioSkillOverride,
  cloneSkillDefinition,
  createDefaultStudioHitEvent,
  exportStudioSkillJson,
  importStudioSkillJson,
  persistStudioOverrides,
  resetStudioSkillToCanonical,
  validateStudioSkillDraft,
  type ClassId,
  type SaveStorageAdapter,
  type SimulationConfigData,
  type SkillDefinition,
  type SkillHitEvent,
} from '@core/index';

interface Props {
  coreData: SimulationConfigData;
  storage?: SaveStorageAdapter;
  canonicalBackup: Map<string, SkillDefinition>;
  studioOverrides: Record<string, SkillDefinition>;
  initialClassId?: ClassId;
  fromDojo?:boolean;
  onOverridesChanged: (next: Record<string, SkillDefinition>, toast?: string) => void;
  onHotApplyAndTestInDojo: (classId: ClassId, skillId: string) => void;
  onReturnToTown: () => void;
}

export const HitboxStudioView: React.FC<Props> = ({
  coreData,
  storage,
  canonicalBackup,
  studioOverrides,
  initialClassId = 'weapon_master',fromDojo=false,
  onOverridesChanged,
  onHotApplyAndTestInDojo,
  onReturnToTown,
}) => {
  const allClassIds = useMemo(() => Object.keys(coreData.classPacks) as ClassId[], [coreData]);
  const [selectedClassId, setSelectedClassId] = useState<ClassId>(initialClassId);
  const pack = coreData.classPacks[selectedClassId];

  const [selectedSkillId, setSelectedSkillId] = useState<string>(pack.skills[2]?.id ?? pack.skills[0].id);
  const [draft, setDraft] = useState<SkillDefinition>(() =>
    cloneSkillDefinition(pack.skills.find((s) => s.id === selectedSkillId) ?? pack.skills[0])
  );
  const [selectedHitIdx, setSelectedHitIdx] = useState<number>(0);
  const [scrubTick, setScrubTick] = useState<number>(10);
  const [playing, setPlaying] = useState<boolean>(false);
  const [showJsonPanel, setShowJsonPanel] = useState<boolean>(false);
  const [jsonBuffer, setJsonBuffer] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [decision,ask]=useState<Decision>();
  const [query,setQuery]=useState('');
  const [speed,setSpeed]=useState(20);
  const jsonText=React.useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    if(!showJsonPanel)return;
    jsonText.current?.focus({preventScroll:true});
    jsonText.current?.select();
    jsonText.current?.scrollIntoView({block:'center'});
  },[showJsonPanel]);
  const [notSaved,setNotSaved]=useState(false);
  const changed=notSaved || JSON.stringify(draft)!==JSON.stringify(pack.skills.find(s=>s.id===selectedSkillId));
  const visible=pack.skills.filter(s=>!query.trim() || [s.name,s.slotKey].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const leaveDraft=(apply:()=>void)=>{
    if(!changed){apply();return;}
    ask({title:'放弃「'+draft.name+'」未保存的编辑？',message:'离开后，未保存的修改会丢失。可取消返回，先保存或导出这招的参数。',
      cancel:'继续编辑',confirm:'放弃编辑',danger:true,apply});
  };
  useMenuShortcut(e=>{
    if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.repeat||decision)return;
    if(e.target instanceof HTMLInputElement && e.target.type==='search' && e.target.value)return;
    e.preventDefault();
    if(showJsonPanel)setShowJsonPanel(false);
    else if(playing)setPlaying(false);
    else leaveDraft(onReturnToTown);
  });
  // Sync draft when switching class or skill
  const loadSkillDraft = (cid: ClassId, sid: string) => {
    const p = coreData.classPacks[cid];
    const sk = p.skills.find((s) => s.id === sid) ?? p.skills[0];
    if(selectedClassId!==cid)setQuery('');
    setShowJsonPanel(false);setNotSaved(false);
    setSelectedClassId(cid);
    setSelectedSkillId(sk.id);
    setDraft(cloneSkillDefinition(sk));
    setSelectedHitIdx(0);
    setScrubTick(sk.timeline.hits[0]?.activeTicks[0] ?? 1);
    setPlaying(false);
    setStatusMsg(null);
  };

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setScrubTick((cur) => (cur >= draft.timeline.totalTicks ? 0 : cur + 1));
    }, 1000/speed);
    return () => window.clearInterval(id);
  }, [playing,speed,draft.timeline.totalTicks]);

  const validation = useMemo(() => validateStudioSkillDraft(draft), [draft]);
  const activeHit: SkillHitEvent | null = draft.timeline.hits[selectedHitIdx] ?? null;
  const overrideKey = `${selectedClassId}:${draft.id}`;
  const isOverridden = Boolean(studioOverrides[overrideKey]);

  const updateHit = (patcher: (h: SkillHitEvent) => SkillHitEvent) => {
    setDraft((prev) => {
      const next = cloneSkillDefinition(prev);
      if (!next.timeline.hits[selectedHitIdx]) return next;
      next.timeline.hits[selectedHitIdx] = patcher(next.timeline.hits[selectedHitIdx]);
      return next;
    });
  };

  const handleApply = (jumpToDojo: boolean) => {
    const res = applyStudioSkillOverride(coreData, selectedClassId, draft, canonicalBackup);
    if (!res.valid || !res.normalized) {
      setStatusMsg(`⚠ 校验未通过：${res.errors[0]}`);
      return;
    }
    const nextMap = { ...studioOverrides, [overrideKey]: cloneSkillDefinition(res.normalized) };
    const saved=persistStudioOverrides(nextMap,storage);
    setNotSaved(!saved);
    setDraft(cloneSkillDefinition(res.normalized));
    onOverridesChanged(
      nextMap,
      saved?'已保存并应用「'+draft.name+'」':'仅本次生效，未写入本机。'
    );
    setStatusMsg(saved?'已保存。后续战斗使用本机自定义参数。':'⚠ 无法写入本机。参数仅本次生效，可重试保存或导出备份。');
    if (jumpToDojo && saved) {
      onHotApplyAndTestInDojo(selectedClassId, draft.id);
    }
  };

  const handleResetCanonical = () => {
    const restored = resetStudioSkillToCanonical(
      coreData,
      selectedClassId,
      draft.id,
      canonicalBackup
    );
    const nextMap = { ...studioOverrides };
    delete nextMap[overrideKey];
    if(!restored){setStatusMsg('⚠ 找不到这招的原始参数，未作更改。');return;}
    const saved=persistStudioOverrides(nextMap,storage);
    setNotSaved(!saved);
    setDraft(cloneSkillDefinition(restored));
    setSelectedHitIdx(0);setScrubTick(0);setPlaying(false);setShowJsonPanel(false);
    onOverridesChanged(nextMap,saved?'已还原「'+draft.name+'」的默认参数':'本次已还原，未写入本机。');
    setStatusMsg(saved?'已还原这招的默认参数。':'⚠ 本次已还原，未能写入本机。');
  };

  // --- SVG Coordinate Projections (Side X-Z & Top-Down X-Y) ---
  // X domain: [-420 .. 600] -> SVG width 480
  const mapX = (wx: number) => 170 + wx * 0.48;
  // Z domain: [0 .. 320] -> SVG height 180 (Z=0 at y=155)
  const mapZ = (wz: number) => 155 - wz * 0.44;
  // Y domain: [-260 .. 260] -> SVG height 160 (Y=0 at y=80)
  const mapY = (wy: number) => 80 + wy * 0.28;

  const totalTicks = Math.max(1, draft.timeline.totalTicks);
  const activeFrame = draft.timeline.hits.some(h => scrubTick >= h.activeTicks[0] && scrubTick <= h.activeTicks[1]);
  const tier=awakeningTier(draft);
  const signature=activeFrame && (tier>0 || draft.isGrab || ['G','H','W','E'].includes(draft.slotKey));
  const pose=signature ? (tier?2+tier:2) : scrubTick===0?0:activeFrame?3:scrubTick<(draft.timeline.hits[0]?.activeTicks[0]??4)?2:4;
  const pctOf = (t: number) => `${Math.max(0, Math.min(100, (t / totalTicks) * 100))}%`;

  return (
    <div className="town-shell studio-shell">
      {decision && <DecisionDialog decision={decision} close={()=>ask(undefined)}/>}
      <header className="town-header">
        <div className="town-brand">
          <div className="town-title">
            技能帧与判定工坊 · {allClassIds.length} 职
          </div>
          <div className="town-milestones">
            <span className={`ms-chip ${validation.valid ? 'lit' : ''}`}>
              {validation.valid ? '参数校验通过' : `⚠ ${validation.errors.length} 项校验错误`}
            </span>
            <span className="ms-chip lit">{changed?'未保存':isOverridden?'本机自定义':'默认参数'}</span>
          </div>
        </div>
        <div className="btn-row">
          <button
            type="button"
            className="tide-btn active"
            disabled={!validation.valid}
            onClick={() => handleApply(false)}
          >
            保存并应用
          </button>
          <button
            type="button"
            className="tide-btn primary"
            disabled={!validation.valid}
            onClick={() => handleApply(true)}
          >
            保存并试招
          </button>
          <button
            type="button"
            className="tide-btn"
            disabled={!isOverridden}
            onClick={()=>ask({title:'恢复「'+draft.name+'」的默认参数？',message:'会覆盖这招已保存的自定义参数及当前草稿。其他技能不变。',danger:true,confirm:'确认恢复',apply:handleResetCanonical})}
          >
            恢复默认
          </button>
          <button
            type="button"
            className="tide-btn"
            onClick={() => {
              setJsonBuffer(exportStudioSkillJson(draft));
              setShowJsonPanel((v) => !v);
            }}
          >
            {showJsonPanel ? '关闭 JSON' : '导入或导出 JSON'}
          </button>
          <button type="button" className="tide-btn" data-gamepad-back onClick={()=>leaveDraft(onReturnToTown)}>
            {fromDojo?'返回修炼场':'返回城镇'}
          </button>
        </div>
      </header>

      <div className="town-content">
        <div className="studio-note"><span>高级工具 · 保存后会改变本机该职业的技能判定。预览和拖动时间轴不会保存。</span>
          {changed && <button className="tide-btn" onClick={()=>leaveDraft(()=>loadSkillDraft(selectedClassId,selectedSkillId))}>撤销本次编辑</button>}
        </div>
        <div className="studio-grid">
          {/* Select a class and one of its editable skills. */}
          <div className="section-card">
            <div className="section-label">
              <span>选择职业 · {allClassIds.length} 职</span>
              <span>{JOB_LABELS_CN[selectedClassId].lineageCn}</span>
            </div>
            <select
              className="tide-select"
              style={{ width: '100%', marginBottom: 8 }}
              aria-label="帧盒工坊职业"
              value={selectedClassId}
              onChange={(e) => {
                const cid = e.target.value as ClassId;
                const firstSkill = coreData.classPacks[cid].skills[2] ?? coreData.classPacks[cid].skills[0];
                leaveDraft(()=>loadSkillDraft(cid,firstSkill.id));
              }}
            >
              {allClassIds.map((cid) => (
                <option key={cid} value={cid}>
                  [{JOB_LABELS_CN[cid].lineageCn}] {JOB_LABELS_CN[cid].base}
                </option>
              ))}
            </select>

            <div className="section-label">
              <span>技能列表 · {visible.length} / {pack.skills.length} 招</span>
              <span>点击编辑</span>
            </div>
            <input className="tide-select studio-search" type="search" aria-label="筛选判定招式" placeholder="招式名或原始槽位" value={query} onChange={e=>setQuery(e.target.value)}/>
            {!visible.length && <button className="tide-btn" onClick={()=>setQuery('')}>无匹配 · 清空搜索</button>}
            <div className="bag-list" style={{ maxHeight: 460, overflowY: 'auto' }}>
              {visible.map((sk) => {
                const mod = Boolean(studioOverrides[`${selectedClassId}:${sk.id}`]);
                return (
                  <button
                    key={sk.id}
                    type="button"
                    className={`tide-btn ${sk.id === draft.id ? 'primary' : ''}`}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '5px 8px',
                    }}
                    aria-pressed={sk.id===draft.id}
                    onClick={() => {if(sk.id!==selectedSkillId)leaveDraft(()=>loadSkillDraft(selectedClassId,sk.id));}}
                  >
                    <span>
                      <SkillIcon id={sk.id}/><b>[{sk.slotKey}]</b> {sk.name}
                    </span>
                    <span style={{ fontSize: 10, color: mod ? '#6df59a' : '#bfb4a2' }}>
                      {mod ? '★已改 ' : ''}
                      {sk.timeline.totalTicks}刻/{sk.timeline.hits.length}段
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CENTER: Dual-Projection 3D Hitbox Visualizer + Interactive Timeline */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="section-card">
              <div className="section-label">
                <span>
                  三维空间双投影视窗 · [{draft.slotKey}] {draft.name}
                </span>
                <span>
                  当前帧: <b style={{ color: '#ffd43b' }}>Tick {scrubTick}</b> / {totalTicks} 刻 (
                  {(scrubTick / 60).toFixed(2)}s)
                </span>
              </div>

              {/* Scrubber Controls */}
              <div className="btn-row" style={{ marginBottom: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className={`tide-btn ${playing ? 'primary' : 'active'}`}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? '⏸ 暂停' : '▶ 播放帧'}
                </button>
                <button
                  type="button"
                  className="tide-btn"
                  onClick={() => {
                    setPlaying(false);
                    setScrubTick((t) => Math.max(0, t - 1));
                  }}
                >
                  -1刻
                </button>
                <button
                  type="button"
                  className="tide-btn"
                  onClick={() => {
                    setPlaying(false);
                    setScrubTick((t) => Math.min(totalTicks, t + 1));
                  }}
                >
                  +1刻
                </button>
                <select className="tide-select" aria-label="判定预览速度" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
                  <option value={10}>1/6 速</option><option value={20}>1/3 速</option><option value={30}>半速</option><option value={60}>原速</option>
                </select>
                <input
                  aria-label="当前判定帧"
                  type="range"
                  min={0}
                  max={totalTicks}
                  value={Math.min(scrubTick, totalTicks)}
                  onChange={(e) => {
                    setPlaying(false);
                    setScrubTick(Number(e.target.value));
                  }}
                  style={{ flex: 1 }}
                />
              </div>

              {/* Side View X-Z (Z=0 Floor Line) */}
              <div className="studio-svg-card">
                <div className="weapon-sub" style={{ marginBottom: 2 }}>
                  侧视图 (X-Z 浮空与打点高度 · 绿=角色受击盒 · 蓝=测试靶位 · 红=当前生效 Hitbox)
                </div>
                <svg viewBox="0 0 480 180" style={{ width: '100%', height: 175, background: '#120d16', borderRadius: 4 }}>
                  <svg x={mapX(-96)} y={mapZ(126)} width={192*.48} height={136*.44} preserveAspectRatio="none"
                    viewBox={`${pose%3*192} ${Math.floor(pose/3)*136} 192 136`}>
                    <image href={artURL(signature?'stances':'actors',selectedClassId)} width={576} height={272}/>
                  </svg>
                  {/* Z=0 Floor */}
                  <line x1={0} y1={mapZ(0)} x2={480} y2={mapZ(0)} stroke="#6e5a3d" strokeWidth={2} />
                  <text x={8} y={mapZ(0) + 14} fill="#9e8b70" fontSize={10}>
                    Z=0 脚底地面线
                  </text>
                  {/* Player Hurtbox */}
                  <rect
                    x={mapX(-22)}
                    y={mapZ(96)}
                    width={mapX(22) - mapX(-22)}
                    height={mapZ(0) - mapZ(96)}
                    fill="rgba(76, 232, 134, 0.2)"
                    stroke="#4ce886"
                    strokeWidth={1.5}
                  />
                  {/* Reference Target Hurtbox at x=+180 */}
                  <rect
                    x={mapX(150)}
                    y={mapZ(124)}
                    width={mapX(210) - mapX(150)}
                    height={mapZ(0) - mapZ(124)}
                    fill="rgba(92, 168, 255, 0.16)"
                    stroke="#5ca8ff"
                    strokeDasharray="4 2"
                    strokeWidth={1.5}
                  />
                  {/* Skill Hitboxes */}
                  {draft.timeline.hits.map((h, idx) => {
                    const isActiveNow = scrubTick >= h.activeTicks[0] && scrubTick <= h.activeTicks[1];
                    const isSel = idx === selectedHitIdx;
                    const x0 = mapX(h.hitbox.x[0]);
                    const x1 = mapX(h.hitbox.x[1]);
                    const zTop = mapZ(h.hitbox.z[1]);
                    const zBot = mapZ(h.hitbox.z[0]);
                    return (
                      <g key={idx} onClick={() => setSelectedHitIdx(idx)} style={{ cursor: 'pointer' }}>
                        <rect
                          x={Math.min(x0, x1)}
                          y={Math.min(zTop, zBot)}
                          width={Math.max(4, Math.abs(x1 - x0))}
                          height={Math.max(4, Math.abs(zBot - zTop))}
                          fill={isActiveNow ? 'rgba(255, 62, 88, 0.36)' : 'rgba(255, 196, 61, 0.14)'}
                          stroke={isSel ? '#ffd43b' : isActiveNow ? '#ff3e58' : '#b88435'}
                          strokeDasharray={isActiveNow ? undefined : '5 3'}
                          strokeWidth={isSel ? 2.5 : 1.5}
                        />
                        <text x={Math.min(x0, x1) + 4} y={Math.min(zTop, zBot) + 12} fill="#ffe48a" fontSize={10}>
                          #{idx + 1} [{h.hitbox.x[0]}..{h.hitbox.x[1]}]
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Top-Down View X-Y (2.5D Y-Depth Alignment) */}
              <div className="studio-svg-card" style={{ marginTop: 8 }}>
                <div className="weapon-sub" style={{ marginBottom: 2 }}>
                  俯视图 (X-Y 轴纵深对线范围 · 中心虚线为 Y=0 基准线)
                </div>
                <svg viewBox="0 0 480 160" style={{ width: '100%', height: 150, background: '#120d16', borderRadius: 4 }}>
                  <line x1={0} y1={mapY(0)} x2={480} y2={mapY(0)} stroke="#4a3d54" strokeDasharray="4 4" />
                  <ellipse cx={mapX(0)} cy={mapY(0)} rx={12} ry={6} fill="rgba(76, 232, 134, 0.45)" stroke="#4ce886" />
                  <ellipse cx={mapX(180)} cy={mapY(0)} rx={16} ry={8} fill="rgba(92, 168, 255, 0.35)" stroke="#5ca8ff" />
                  {draft.timeline.hits.map((h, idx) => {
                    const isActiveNow = scrubTick >= h.activeTicks[0] && scrubTick <= h.activeTicks[1];
                    const isSel = idx === selectedHitIdx;
                    const x0 = mapX(h.hitbox.x[0]);
                    const x1 = mapX(h.hitbox.x[1]);
                    const y0 = mapY(h.hitbox.y[0]);
                    const y1 = mapY(h.hitbox.y[1]);
                    return (
                      <rect
                        key={idx}
                        x={Math.min(x0, x1)}
                        y={Math.min(y0, y1)}
                        width={Math.max(4, Math.abs(x1 - x0))}
                        height={Math.max(4, Math.abs(y1 - y0))}
                        fill={isActiveNow ? 'rgba(255, 62, 88, 0.32)' : 'rgba(255, 196, 61, 0.12)'}
                        stroke={isSel ? '#ffd43b' : isActiveNow ? '#ff3e58' : '#b88435'}
                        strokeWidth={isSel ? 2.5 : 1.5}
                      />
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Interactive Multi-Track Frame Timeline */}
            <div className="section-card">
              <div className="section-label">
                <span>多轨技能帧时间轴 (Active / 霸体 / 无敌 / 取消窗口)</span>
                <span>总计 {totalTicks} 刻 ({(totalTicks / 60).toFixed(2)}s)</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div className="timeline-bar">
                  {draft.timeline.hits.map((h, idx) => (
                    <div
                      key={idx}
                      className="timeline-seg"
                      style={{
                        left: pctOf(h.activeTicks[0]),
                        width: pctOf(Math.max(1, h.activeTicks[1] - h.activeTicks[0])),
                        background: idx === selectedHitIdx ? '#ff455b' : '#c9384a',
                      }}
                      title={`判定 #${idx + 1}: ${h.activeTicks[0]}..${h.activeTicks[1]}刻`}
                    />
                  ))}
                  <div className="timeline-cursor" style={{ left: pctOf(scrubTick) }} />
                </div>
                <div className="timeline-bar" style={{ height: 10 }}>
                  {draft.timeline.superArmorTicks && (
                    <div
                      className="timeline-seg"
                      style={{
                        left: pctOf(draft.timeline.superArmorTicks[0]),
                        width: pctOf(draft.timeline.superArmorTicks[1] - draft.timeline.superArmorTicks[0]),
                        background: '#f5b938',
                      }}
                      title="霸体窗口"
                    />
                  )}
                  {draft.timeline.invulnTicks && (
                    <div
                      className="timeline-seg"
                      style={{
                        left: pctOf(draft.timeline.invulnTicks[0]),
                        width: pctOf(draft.timeline.invulnTicks[1] - draft.timeline.invulnTicks[0]),
                        background: '#4cc9ff',
                      }}
                      title="无敌窗口"
                    />
                  )}
                  <div className="timeline-cursor" style={{ left: pctOf(scrubTick) }} />
                </div>
                <div className="weapon-sub">
                  红色为命中帧，金色为霸体，蓝色为无敌。白线显示当前帧。
                </div>
              </div>
            </div>

            {showJsonPanel && (
              <div className="section-card">
                <div className="section-label">
                  <span>技能参数 · JSON</span>
                  <button
                    type="button"
                    className="tide-btn active"
                    onClick={() => {
                      const imp = importStudioSkillJson(jsonBuffer);
                      if (!imp.valid || !imp.normalized) {
                        setStatusMsg(`⚠ 导入失败：${imp.errors.join(' | ')}`);
                        return;
                      }
                      if (imp.normalized.id!==selectedSkillId){
                        setStatusMsg('⚠ 这份参数属于另一招。请先选中对应职业和技能，再导入。');return;
                      }
                      setDraft(cloneSkillDefinition(imp.normalized));
                      setSelectedHitIdx(0);
                      setStatusMsg('已导入草稿，点击「保存并应用」后生效。');
                    }}
                  >
                    导入为草稿
                  </button>
                </div>
                <p className="task-note">复制下方文本可备份当前招式。粘贴同一招式的参数后点「导入为草稿」，再保存应用。</p>
                <textarea
                  ref={jsonText} aria-label="技能参数 JSON" value={jsonBuffer}
                  onChange={(e) => setJsonBuffer(e.target.value)}
                  rows={8}
                  style={{
                    width: '100%',
                    background: '#110c14',
                    color: '#e6dcc8',
                    border: '1px solid #4d3c28',
                    fontFamily: 'monospace',
                    fontSize: 11,
                    padding: 6,
                  }}
                />
                {statusMsg && <p role="status" className="task-note">{statusMsg}</p>}
              </div>
            )}
          </div>

          {/* RIGHT: Live Parameter Inspector */}
          <div className="section-card">
            <div className="section-label">
              <span>帧参数与三维盒检查器</span>
              <span>[{draft.slotKey}]</span>
            </div>

            {statusMsg && (
              <div
                style={{
                  padding: '5px 8px',
                  borderRadius: 4,
                  marginBottom: 8,
                  fontSize: 11,
                  background: statusMsg.startsWith('⚠')
                    ? 'rgba(255, 69, 91, 0.16)'
                    : 'rgba(109, 245, 154, 0.14)',
                  border: `1px solid ${statusMsg.startsWith('⚠') ? '#ff455b' : '#6df59a'}`,
                  color: statusMsg.startsWith('⚠') ? '#ff99a8' : '#a8ffca',
                }}
              >
                {statusMsg}
              </div>
            )}
            {!validation.valid && (
              <div style={{ fontSize: 11, color: '#ff8a9e', marginBottom: 8 }}>
                {validation.errors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}

            <div className="studio-fields">
              <label>
                总帧数 (totalTicks)
                <input
                  type="number"
                  value={draft.timeline.totalTicks}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      timeline: { ...prev.timeline, totalTicks: Number(e.target.value) || 12 },
                    }))
                  }
                />
              </label>
              <label>
                冷却秒数 (CD)
                <input
                  type="number"
                  step="0.5"
                  value={draft.cooldownSec}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, cooldownSec: Math.max(0, Number(e.target.value)) }))
                  }
                />
              </label>
              <label>
                位移初速 (dashX)
                <input
                  type="number"
                  value={draft.timeline.dashVelocityX}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      timeline: { ...prev.timeline, dashVelocityX: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </label>
              <label>
                无色消耗 (Cubes)
                <input
                  type="number"
                  value={draft.cubeCost}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, cubeCost: Math.max(0, Number(e.target.value)) }))
                  }
                />
              </label>
            </div>

            {/* Hit Segment Switcher */}
            <div style={{ borderTop: '1px solid #352930', marginTop: 10, paddingTop: 8 }}>
              <div className="section-label">
                <span>判定段编辑 ({draft.timeline.hits.length} 段)</span>
                <div className="btn-row">
                  <button
                    type="button"
                    className="tide-btn active"
                    style={{ padding: '2px 6px' }}
                    onClick={() => {
                      setDraft((prev) => {
                        const next = cloneSkillDefinition(prev);
                        const added = createDefaultStudioHitEvent(
                          next.timeline.totalTicks,
                          next.timeline.hits[selectedHitIdx]
                        );
                        next.timeline.hits.push(added);
                        return next;
                      });
                      setSelectedHitIdx(draft.timeline.hits.length);
                    }}
                  >
                    + 新增段
                  </button>
                  {draft.timeline.hits.length > 1 && (
                    <button
                      type="button"
                      className="tide-btn"
                      style={{ padding: '2px 6px' }}
                      onClick={() => {
                        setDraft((prev) => {
                          const next = cloneSkillDefinition(prev);
                          next.timeline.hits.splice(selectedHitIdx, 1);
                          return next;
                        });
                        setSelectedHitIdx((i) => Math.max(0, i - 1));
                      }}
                    >
                      删除段
                    </button>
                  )}
                </div>
              </div>

              <div className="btn-row" style={{ marginBottom: 8 }}>
                {draft.timeline.hits.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`tide-btn ${idx === selectedHitIdx ? 'primary' : ''}`}
                    style={{ padding: '2px 8px' }}
                    onClick={() => setSelectedHitIdx(idx)}
                  >
                    判定 #{idx + 1}
                  </button>
                ))}
              </div>

              {activeHit ? (
                <div className="studio-fields">
                  <label>
                    生效起帧 (tStart)
                    <input
                      type="number"
                      value={activeHit.activeTicks[0]}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          activeTicks: [Number(e.target.value), h.activeTicks[1]],
                        }))
                      }
                    />
                  </label>
                  <label>
                    生效止帧 (tEnd)
                    <input
                      type="number"
                      value={activeHit.activeTicks[1]}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          activeTicks: [h.activeTicks[0], Number(e.target.value)],
                        }))
                      }
                    />
                  </label>
                  <label>
                    Hitbox X Min
                    <input
                      type="number"
                      value={activeHit.hitbox.x[0]}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          hitbox: { ...h.hitbox, x: [Number(e.target.value), h.hitbox.x[1]] },
                        }))
                      }
                    />
                  </label>
                  <label>
                    Hitbox X Max
                    <input
                      type="number"
                      value={activeHit.hitbox.x[1]}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          hitbox: { ...h.hitbox, x: [h.hitbox.x[0], Number(e.target.value)] },
                        }))
                      }
                    />
                  </label>
                  <label>
                    Hitbox Y Min (深)
                    <input
                      type="number"
                      value={activeHit.hitbox.y[0]}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          hitbox: { ...h.hitbox, y: [Number(e.target.value), h.hitbox.y[1]] },
                        }))
                      }
                    />
                  </label>
                  <label>
                    Hitbox Y Max (深)
                    <input
                      type="number"
                      value={activeHit.hitbox.y[1]}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          hitbox: { ...h.hitbox, y: [h.hitbox.y[0], Number(e.target.value)] },
                        }))
                      }
                    />
                  </label>
                  <label>
                    Hitbox Z Min (地)
                    <input
                      type="number"
                      value={activeHit.hitbox.z[0]}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          hitbox: { ...h.hitbox, z: [Number(e.target.value), h.hitbox.z[1]] },
                        }))
                      }
                    />
                  </label>
                  <label>
                    Hitbox Z Max (高)
                    <input
                      type="number"
                      value={activeHit.hitbox.z[1]}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          hitbox: { ...h.hitbox, z: [h.hitbox.z[0], Number(e.target.value)] },
                        }))
                      }
                    />
                  </label>
                  <label>
                    百分比倍率 (%)
                    <input
                      type="number"
                      value={activeHit.percentValue}
                      onChange={(e) =>
                        updateHit((h) => ({ ...h, percentValue: Math.max(0, Number(e.target.value)) }))
                      }
                    />
                  </label>
                  <label>
                    固伤基础值
                    <input
                      type="number"
                      value={activeHit.fixedValue}
                      onChange={(e) =>
                        updateHit((h) => ({ ...h, fixedValue: Math.max(0, Number(e.target.value)) }))
                      }
                    />
                  </label>
                  <label>
                    削韧值 (Poise)
                    <input
                      type="number"
                      value={activeHit.basePoiseDamage}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          basePoiseDamage: Math.max(0, Number(e.target.value)),
                        }))
                      }
                    />
                  </label>
                  <label>
                    浮空初速 (launchZ)
                    <input
                      type="number"
                      value={activeHit.launch.z}
                      onChange={(e) =>
                        updateHit((h) => ({
                          ...h,
                          launch: { ...h.launch, z: Number(e.target.value) || 0 },
                        }))
                      }
                    />
                  </label>
                </div>
              ) : (
                <p className="weapon-sub">当前技能为纯 Buff 技能，无直接攻击判定段（可点击「+ 新增段」添加攻击判定）。</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
