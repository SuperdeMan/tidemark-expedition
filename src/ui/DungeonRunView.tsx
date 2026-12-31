import { monsterName, savedStageName, stageName, displayText, caption, arenaOpponent, npcName } from '@core/displayNames';
import { battleKey, type Controller } from './gamepad';
import type { SettingsSection } from './PlaySettings';
import { DecisionDialog } from './DecisionDialog';
import { BattlePause } from './BattlePause';
import { runClock } from './BattleStatus';
import { BladeMasterPortrait } from './RegionalPortrait';
import { ClearRecord } from './JourneyBook';
import { objectiveReading,trialGoal } from '@core/journeyBook';
import { DEFAULT_PLAY_OPTIONS,type PlayOptions } from '@core/persistence';
import { BattleGuide, MentorMeter, CancelMeter } from './BattleGuide';
import {FlipChoices} from './FlipChoices';
import {previewFlip,type RedeemFlip} from './flipRewards';

import { routeJunction,trailRewards } from '@core/sideRoutes';

import { PhraseMeter } from './PhraseMeter';
import { ProfessionPromptBadge } from './professionPrompt';
import { AwakeningCutInOverlay, EquipmentIcon, FoeIcon, gearLabel } from './WorldArtUI';
import {BasicMoves} from './BasicMoves';
import {rewardLines} from '@core/clearMaterials';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { isViewportFrozenSaveState, SaveState } from './SaveState';
import { AppAudioContext } from './AudioContext';
import {
  BLADE_MASTER_ROSTER,
  DEATH_TOWER_BLESSINGS,
  DEATH_TOWER_MAX_FLOOR,
  DEFAULT_KEYBINDINGS,
  ELEMENT_NAMES_CN,
  DESPAIR_TOWER_MAX_FLOOR,
  DungeonRunEngine,
  ILLUSION_TOWER_MAX_FLOOR,
  MIRROR_REWARD,
  SOLDOROS_SWORD_STANCES,

  gearSlot,
  EXTENDED_SLOT_LABELS_CN,

  getArenaTierMeta,
  getDeathTowerFloorMeta,
  nextTowerBonuses,
  type AccountKeybindings,
  type DeathTowerBlessing,
  type DungeonEnemyInstance,
  type OwnedGearInstance,
} from '@core/index';
import { DungeonGameViewport } from '@render/dungeonViewport';
import { resolveConfirmedVictoryKey } from '@render/victoryPresentation';
import { LorienCombatBar } from './LorienCombatBar';
import { DungeonCombatBar } from './DungeonCombatBar';
import { V35ClassHud } from './V35ClassHud';
import { buildDungeonHudModel } from './dungeonHudModel';
import { DeathRecapDiagram } from './DeathRecapDiagram';
import { EpicReveal, EpicSummary } from './EpicLoot';
import { epicFinds, type EpicFind } from './epicFinds';
import './lorien.css';
import './dungeon-hud.css';
import './battle-frame.css';
import './combat-readings.css';
import {RouteMap} from './RouteMap';
import {sceneURL,stageKey} from '@render/worldLooks';
import {roomTitle} from '@core/campaignRoutes';
import {bossRoute,DIFFICULTY_PARAMS} from '@core/index';

interface Props {
  settings?:PlayOptions;
  windowSuspended?:boolean;
  controller?:Controller;
  onOpenSettings:(section:SettingsSection)=>void;
  onReading:(reading:{fps:number; p95Ms:number; p99Ms:number})=>void;
  onPractice?:()=>void;
  engine: DungeonRunEngine;
  keybindings?: AccountKeybindings;
  onReturnToTown: () => void;
  onReviewReplay:()=>void;
  practice?: {kick?:boolean; name:string; badge:string; repeat:()=>void};
  onRedeemClearAndExit: RedeemFlip;
  onAdvanceTowerFloor?: (nextFloor: number, blessingId: DeathTowerBlessing['id']) => void;
  onAdvanceDespairFloor?: (nextFloor: number) => void;
  onAdvanceIllusionFloor?: (nextFloor: number) => void;
}

const HP_BAR_COLORS = ['#D92638', '#E66A24', '#DFB624', '#39A84B', '#2886D9', '#8A4CE0'];

export const DungeonRunView: React.FC<Props> = ({
  engine,
  keybindings,
  onReturnToTown,onReviewReplay,
  settings=DEFAULT_PLAY_OPTIONS, windowSuspended=false, controller=null, onOpenSettings, onReading, onPractice,
  practice,
  onRedeemClearAndExit,
  onAdvanceTowerFloor,
  onAdvanceDespairFloor,
  onAdvanceIllusionFloor,
}) => {
  const activeKb = keybindings ?? DEFAULT_KEYBINDINGS;
  const saveState = useContext(SaveState);
  const { mixer: sharedAudioMixer, music: musicDirector } = useContext(AppAudioContext);
  const side=engine.dungeon.rooms.find(room=>room.side);
  const flip = engine.clearSettlement;
  const after=React.useMemo(()=>flip?previewFlip(engine.profile,flip,engine.m1Data,engine.coreData):null,[flip,engine]);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const vpRef = useRef<DungeonGameViewport | null>(null);
  const [, setTickRender] = useState(0);
  const [fps, setFps] = useState(60);
  const [p95, setP95] = useState(16.6);
  const [p99, setP99] = useState(16.6);
  const [gpConnected, setGpConnected] = useState(false);
  const [mountError, setMountError] = useState<string | null>(null);
  const [mountAttempt, setMountAttempt] = useState(0);
  const [leaving,requestLeave]=useState(false);
  useEffect(()=>{if(!engine.paused)requestLeave(false);},[engine,engine.paused]);
  const resume=()=>{requestLeave(false);if(vpRef.current)vpRef.current.resumeFromPause();else engine.setPaused(false,null);};
  const [showHitboxes, setShowHitboxes] = useState(false);
  const [showLorienTools, setShowLorienTools] = useState(false);
  const [finds,setFinds] = useState<EpicFind[]>([]);
  const [pulse,setPulse] = useState(0);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let cancelled = false;
    let hideLoot: number | undefined;
    setFinds([]);
    setMountError(null);
    const vp = new DungeonGameViewport(
      engine,
      {
        onSync: (f, p95Val, p99Val, gp) => {
          if (cancelled) return;
          if (!practice && !engine.isReplayPlayback) {
            const drops = epicFinds(engine, vp.actionTracker.epicSeenSet);
            if (drops.length) {
              const now = performance.now();
              if (vp.actionTracker.observeEpicFinds(drops, now, vp.actionSounds).triggered) {
                setPulse(value => value + 1);
              }
              setFinds(previous => [...previous, ...drops]);
              window.clearTimeout(hideLoot);
              hideLoot = window.setTimeout(() => setFinds([]), 3200);
            }
          }
          setFps(f);
          if (p99Val !== undefined) onReading({fps:f, p95Ms:p95Val, p99Ms:p99Val});
          setP95(p95Val);
          if (p99Val !== undefined) setP99(p99Val);
          if (gp !== undefined) setGpConnected(gp);
          setTickRender((v) => v + 1);
        },
      },
      activeKb,
      undefined,
      sharedAudioMixer ?? undefined,
      { label: practice ? 'dungeon-practice' : 'dungeon' }
    );
    vp.showHitboxes = showHitboxes;
    vp.setOptions(settings);
    vp.setExternalFreeze(isViewportFrozenSaveState(saveState));
    vpRef.current = vp;
    void vp.mount(el).catch((err: unknown) => {
      if (cancelled) return;
      setMountError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
      window.clearTimeout(hideLoot);
      vp.destroy();
      vpRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, mountAttempt]);

  useEffect(() => {
    if (vpRef.current && keybindings) {
      vpRef.current.setKeybindings(keybindings);
    }
  }, [keybindings]);

  useEffect(()=>{vpRef.current?.setOptions(settings);},[settings]);
  useEffect(()=>{vpRef.current?.setExternalFreeze(isViewportFrozenSaveState(saveState));},[saveState]);

  // V35 hotkey [6]: trigger World Toy cleanse consumable cleanly without touching core or viewport bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.code !== 'Digit6' || Object.values(activeKb).includes(e.code)) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (engine.paused || engine.status !== 'playing' || isViewportFrozenSaveState(saveState)) return;
      engine.useWorldToy();
      setTickRender((v) => v + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engine, saveState, activeKb]);

  const currentRoomDef = engine.getCurrentRoomDef();
  const victoryState = vpRef.current?.getVictoryRenderState() ?? null;
  const confirmedVictoryKey =
    victoryState?.confirmedKey ?? resolveConfirmedVictoryKey(engine, Boolean(practice));
  const isVictoryConfirmed = Boolean(confirmedVictoryKey);
  const isVictoryPlaying =
    engine.status === 'cleared' &&
    Boolean(victoryState && victoryState.phase === 'playing');
  const allowSettlementUi =
    engine.status === 'cleared' &&
    (!isVictoryConfirmed || Boolean(victoryState && victoryState.allowSettlementUi));
  const rewardInputLocked = Boolean(victoryState?.inputLocked);
  const isAbyssGuardianActive =
    engine.hellMode &&
    engine.hellPillarSpawned &&
    !engine.hellIntrusionCleared &&
    engine.enemies.some((e) => e.def.id === 'boss_hell_steel_king' || e.def.id.startsWith('mob_abyss_'));
  const isSuspendedAudio =
    engine.paused || isViewportFrozenSaveState(saveState) || windowSuspended;

  useEffect(() => {
    if (!musicDirector) return;
    musicDirector.syncScene({
      victoryConfirmed: isVictoryConfirmed,
      abyssGuardianActive: isAbyssGuardianActive,
      antonRaidActive: engine.isAntonRaid && !practice,
      roomType: currentRoomDef?.type ?? 'combat',
      inCombatView: true,
      playerDead: engine.status === 'player_dead',
      suspended: isSuspendedAudio,
    });
  }, [
    musicDirector,
    isVictoryConfirmed,
    isAbyssGuardianActive,
    engine.isAntonRaid,
    practice,
    currentRoomDef?.type,
    engine.status,
    isSuspendedAudio,
  ]);

  // Pick highest-tier living enemy for top Boss/Elite Plate
  const focusEnemy: DungeonEnemyInstance | null =
    [...engine.enemies].sort((a, b) => {
      const rank = (t: string) => (t === 'boss' ? 3 : t === 'elite' ? 2 : 1);
      return rank(b.def.tier) - rank(a.def.tier) || (b.lastImpact?.tick??0)-(a.lastImpact?.tick??0);
    })[0] ?? null;

  const p = engine.player;
  const sparMaster = practice && engine.isArenaMatch
    ? BLADE_MASTER_ROSTER.find(master => engine.dungeon.id === 'tavern_spar_' + master.id)
    : undefined;
  const hudModel = buildDungeonHudModel(engine, activeKb, controller, {
    isPractice: Boolean(practice),
    displayTitleMode: settings.displayTitleMode,
  });

  const route=React.useMemo(()=>bossRoute(engine.dungeon,currentRoomDef.coord),[engine.dungeon,currentRoomDef]);
  const direction=({east:'右 →',west:'左 ←',north:'上 ↑',south:'下 ↓'})[route[0]];
  const backdrop=sceneURL(stageKey(engine.dungeon,currentRoomDef));
  const lastPickup=engine.collectedGear.at(-1);
  const objective=engine.fieldOrder;
  const captain=engine.dungeon.endTier==='elite'?'精英关底':engine.dungeon.endTier==='normal'?'守关小队':'领主';
  const orderText=objective?.result==='waiting'&&!engine.isRoomCleared()?objective.instruction:undefined;
  const [pickup,setPickup]=useState<{item:OwnedGearInstance;count:number;tick:number;room:string}>();
  const log=useRef({engine,count:engine.collectedGear.length});
  useEffect(()=>{
    const prev=log.current;
    if(prev.engine===engine && engine.collectedGear.length>prev.count){
      const recent=engine.collectedGear.slice(prev.count).filter(g=>g.rarity!=='epic');
      const item=recent.at(-1),tick=engine.tick,room=engine.currentRoomCoord;
      if(item)setPickup(last=>({
        item,tick,room,
        count:recent.length+(last&&room===last.room&&tick-last.tick<=90?last.count:0),
      }));
    }else setPickup(undefined);
    log.current={engine,count:engine.collectedGear.length};
  },[engine,lastPickup]);


  const available=engine.getAvailableSkills();
  const guideProps={job:engine.profile.jobId,level:engine.profile.level,skills:available,keys:activeKb,
    pad:controller,rules:engine.weaponRules,puzzle:!!engine.activePuzzle && !engine.activePuzzle.solved};
  const basics=<BasicMoves {...guideProps} cooldowns={p.cooldowns} cast={slot=>vpRef.current?.triggerSkillSlot(slot)}/>;

  return (
    <div data-compact={!!settings.compactHud} className={'dojo-shell dungeon-view' + (engine.isLorienEntry ? ' lorien-view' : '')}>
      <section className="stage-wrap">
        <div className="dungeon-stage-area" data-veil={engine.regionalEnv?.darkVeilActive && !engine.isRoomCleared()}
          style={{'--stage-scene':'url("'+backdrop+'")'} as React.CSSProperties}>
          <div ref={hostRef} className="pixi-host" />
          <EpicReveal finds={finds} pulse={pulse} quiet={settings.reduceShake} cleared={engine.status==='cleared'}/>

          {!practice && pickup && engine.status==='playing' && <div key={pickup.item.uid}
            className="field-pickups" role="status" data-quiet={settings.simplifiedEffects}
            onAnimationEnd={e=>{if(e.currentTarget===e.target)setPickup(undefined);}}>
            <div data-quality={pickup.item.rarity}>
              <EquipmentIcon id={pickup.item.templateId}/><strong>{gearLabel(pickup.item)}</strong>
              <small>{EXTENDED_SLOT_LABELS_CN[gearSlot(pickup.item)]} · Lv.{pickup.item.levelReq}</small>
              {pickup.count>1&&<b>共 {pickup.count} 件</b>}
            </div>
          </div>}

          {/* TOP BAR: Focus plate + route + controls */}
          <div className="hud-top-bar">
          {focusEnemy ? (
            <div className="boss-plate foe-panel" data-tier={focusEnemy.def.tier} key={focusEnemy.uid}>
              {!sparMaster && <div className="foe-medallion">
                <FoeIcon id={focusEnemy.def.id}/>
                <span>{focusEnemy.def.tier==='boss'?'领主':focusEnemy.def.tier==='elite'?'精英':focusEnemy.affixes.length?'强敌':'敌人'}</span>
              </div>}
              {sparMaster && (
                <span style={{position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)'}}>
                  <BladeMasterPortrait master={sparMaster} size={60} />
                </span>
              )}
              {engine.isLorienEntry && <div className="lorien-location">{caption("松灯林")} <span>／</span> 炭窑林道
                {p.comboCount > 1 && <b>{p.comboCount} 连击</b>}</div>}
              <div className="boss-plate-header">
                <span className="boss-name">
                  <strong title={displayText('monster/'+focusEnemy.def.id+'/signatureMoveLabel',monsterName(focusEnemy.def))}>{engine.isLorienEntry && focusEnemy.def.id === 'mob_goblin_thrower' ? '炭爪斥候' : sparMaster ? caption('白锋剑客 · ')+npcName(sparMaster) : monsterName(focusEnemy.def)}</strong><span className="foe-state">
                  {focusEnemy.flameShieldActive ? '火盾 · 破招' : ''}
                  {focusEnemy.reflectMode === 'physical' ? '反物理 · 停手' : ''}
                  {focusEnemy.reflectMode === 'magical' ? '反魔法 · 停手' : ''}
                  {focusEnemy.spinDeflectActive ? '反弹远程' : ''}
                  {focusEnemy.exposedHeadTicks && focusEnemy.exposedHeadTicks > 0
                    ? '低头易伤 ×1.35'
                    : ''}</span>
                </span>
                <span className="boss-meta">
                  {Math.ceil(100*focusEnemy.hp/Math.max(1,focusEnemy.maxHp))}% · 剩余敌数 {engine.enemies.length}
                </span>
              </div>
              {(() => {
                const hpPerBar = focusEnemy.maxHp / focusEnemy.def.hpBars;
                const barIdx = Math.max(0, Math.ceil(focusEnemy.hp / hpPerBar) - 1);
                const fill = Math.max(
                  0,
                  Math.min(100, ((focusEnemy.hp - barIdx * hpPerBar) / hpPerBar) * 100)
                );
                return (
                  <div className="boss-hp-track" role="progressbar" aria-label="目标生命"
                    aria-valuemin={0} aria-valuenow={focusEnemy.hp} aria-valuemax={focusEnemy.maxHp}>
                    <div
                      className="boss-hp-under"
                      style={{
                        background:
                          barIdx > 0
                            ? HP_BAR_COLORS[(barIdx - 1) % HP_BAR_COLORS.length]
                            : '#1c1219',
                      }}
                    />
                    <div
                      key={barIdx}
                      className="boss-hp-fill"
                      style={{
                        width: `${fill}%`,
                        background: HP_BAR_COLORS[barIdx % HP_BAR_COLORS.length],
                      }}
                    />
                    <div className="boss-hp-text">
                      <span>×{barIdx + 1}</span>
                      <span>
                        {focusEnemy.hp.toLocaleString()} / {focusEnemy.maxHp.toLocaleString()}
                      </span>
                    </div>
                  </div>
                );
              })()}
              <div className="toughness-row">
                <span className="toughness-label">
                  {focusEnemy.toughness.phase === 'groggy'
                    ? `破韧 ${(focusEnemy.toughness.phaseRemainingTicks / 60).toFixed(1)}s`
                    : `韧性 ${focusEnemy.toughness.current}/${focusEnemy.toughness.max}`}
                </span>
                <div className="toughness-track">
                  <div
                    className="toughness-fill"
                    style={{
                      width: `${(focusEnemy.toughness.current / Math.max(1, focusEnemy.toughness.max)) * 100}%`,
                      background:
                        focusEnemy.toughness.phase === 'groggy' ? '#f59dff' : '#9b51e0',
                    }}
                  />
                  <div className="toughness-segments" />
                </div>
              </div>
            </div>
          ) : (
            <div className="boss-plate" style={{ width: 290 }}>
              <div className="boss-name">{practice ? practice.name + ' · 练习完成' :
                direction?'清场完成 · 向'+direction+'　距'+captain+' '+route.length+' 间':'清场完成'}</div>
              <div className="boss-meta">
                {practice ? `最高连击 ${engine.maxCombo}` : roomTitle(engine.dungeon,currentRoomDef)}
              </div>
            </div>
          )}

          {/* Classic Tidemark Minimap + Perf & Suspend Controls */}
          <div className="style-telemetry">
            <div className="perf-pill">
              <span hidden={!settings.telemetry && !showHitboxes}>
                FPS <strong>{fps}</strong> (P95 {p95} / P99 {p99}ms)
              </span>
              {gpConnected && <span style={{ color: '#6df59a' }}>手柄</span>}
              {settings.showRunClock && <time className="run-clock" aria-label="出征计时">{runClock(engine.tick)}</time>}
              <span>
                {engine.waitingForPracticeInput && !onPractice && practice?.kick ? `按 ${battleKey('R',activeKb,controller)} 试踢 · ${practice?.badge??''}`
                  : practice ? practice.badge : engine.isDeathTower
                  ? `死塔 ${engine.towerFloor}/${DEATH_TOWER_MAX_FLOOR}F`
                  : engine.isDespairTower
                    ? `绝望 ${engine.despairFloor}/${DESPAIR_TOWER_MAX_FLOOR}F`
                    : engine.isIllusionTower
                      ? `迷妄 ${engine.illusionFloor}/${ILLUSION_TOWER_MAX_FLOOR}F`
                      : engine.isTrueAwakeningTrial
                        ? '🌟真·觉醒试炼'
                        : engine.isAlbertChallenge
                          ? caption("🥋 洛奇试炼 · 0活力")
                          : engine.isArenaMatch
                            ? `武道馆 ${engine.arenaTier}段`
                            : `活力 ${engine.profile.vitality}`}
              </span>
              {engine.hellMode && (
                <span style={{ color: '#ff6b8b', fontWeight: 700 }}>🔥深渊</span>
              )}
              <span>
                复活币 <strong>{engine.revivesRemaining}</strong>
              </span>
              {engine.status==='playing'&&<button type="button" className="tide-btn" style={{padding:'2px 7px'}}
                disabled={engine.waitingForSave} title="暂停战斗并调整设置（Esc）"
                onClick={()=>vpRef.current?.pauseFromButton()}>暂停</button>}

              {!engine.paused && (engine.status==='playing'||(practice && engine.status==='cleared' && !engine.isArenaMatch)) && <button
                type="button"
                className="tide-btn leave-room"
                style={{ padding: '2px 7px' }}
                disabled={engine.waitingForSave || engine.paused}
                onClick={()=>{
                  if(practice)onReturnToTown();
                  else {vpRef.current?.pauseFromButton();requestLeave(true);}
                }}
              >
                {practice?'结束练习':engine.isAlbertChallenge?'退出试炼':'暂离回城'}
              </button>}
              {practice && (engine.status==='playing'||(engine.status==='cleared'&&!engine.isArenaMatch)) && <button type="button" className="tide-btn" onClick={practice.repeat}>再练一场</button>}
            </div>

            {!practice && <div className="minimap-box">
              <div className="map-heading"><b>{stageName(engine.dungeon,engine.profile.jobId).split(' ')[0]}</b>
                <small>{DIFFICULTY_PARAMS[engine.difficulty].labelCn} · {engine.clearedRoomCoords.size}/{engine.dungeon.rooms.length}</small></div>
              <RouteMap dungeon={engine.dungeon} at={engine.currentRoomCoord} cleared={[...engine.clearedRoomCoords].join(',')}/>
            </div>}

            {/* Live Combo & Style Evaluation Rank Plate (below minimap, zero overlap with banners) */}
            <div className="dungeon-combo-plate" aria-label="连击与风格评级">
              <div className="dungeon-combo-nums">
                <div className="dungeon-combo-live" data-testid="hud-combo-live">
                  {hudModel.comboCount} HITS
                </div>
                <div className="dungeon-combo-sub">
                  最高 {hudModel.maxCombo} · 破招 {hudModel.counterCount} · 背击 {hudModel.backAttackCount} · 破韧 {hudModel.groggyBreaks}
                </div>
              </div>
              <div className={`dungeon-rank-badge rank-${hudModel.styleRank}`} data-testid="hud-style-rank"
                title={engine.weaponRules>=31&&engine.dungeon.legacyRooms?
                  '连击、破招、背击、破韧、战术目标、速度与难度影响评分。零受击速通额外加分，受击和复活会降低评价。':undefined}>
                {hudModel.styleRank}
              </div>
            </div>
          </div>
        </div>

        {/* Stacked Room Transition Banner, Otherverse Puzzle Strip & Boss Telemetry (zero overlap!) */}
        <div className="hud-banner-stack" data-finale={currentRoomDef.type==='boss'}>
          {engine.mirrorChallenge&&!engine.isRoomCleared()&&<div className="puzzle-hud-strip mirror-call">{engine.mirrorChallenge.instruction}</div>}
          {orderText&&<div role="status" className="puzzle-hud-strip patrol-call">{orderText}</div>}
          {settings.guidance && <BattleGuide run={engine} keys={activeKb} controller={controller}/>}
          {engine.roomTransitionBanner && !engine.isLorienEntry && !engine.waitingForPracticeInput && (
            <div className="room-banner">{engine.roomTransitionBanner.text}</div>
          )}
          {side?.side && engine.currentRoomCoord===routeJunction(side.coord).coord && engine.isRoomCleared() &&
            <div className="puzzle-hud-strip">{engine.routeBonus?'✓ 已取得':routeJunction(side.coord).direction+' 可选'}　{side.side.name}　{trailRewards[side.side.reward]}{engine.dungeon.id==='lorien_deep' && ' · 首领首次预警 +0.4 秒'}{engine.weaponRules>=18 && engine.dungeon.id==='ps_grandine' && ' · 过载保险 ×1'}</div>}
          {engine.soloEncounter && !engine.soloEncounter.solved && (
            <div className="puzzle-hud-strip" role="status" aria-label="单人机关指引">
              <span>
                🧩 {engine.soloEncounter.lastPrompt} · 进度 {engine.soloEncounter.progress} · 剩{' '}
                {(engine.soloEncounter.remainingTicks / 60).toFixed(1)}s
              </span>
              <button
                type="button"
                className="tide-btn active"
                style={{ padding: '2px 8px' }}
                onClick={() => engine.triggerDimensionalResetWheel()}
              >
                [{battleKey('Reset', activeKb, controller, engine.weaponRules)}] 重置机关
              </button>
            </div>
          )}
          {engine.regionalEnv && (!engine.isRoomCleared() || engine.regionalEnv.mechMounted || engine.regionalEnv.def.kind==='shadow_seal_pillar') && (
            <div className="puzzle-hud-strip" role="status" aria-label="区域环境机制">
              <span>
                {engine.regionalEnv.def.title}
                {engine.regionalEnv.def.kind === 'frost_chill_campfire' && ` · 寒意 ${Math.round(engine.regionalEnv.chillMeter)}%`}
                {engine.regionalEnv.def.kind === 'at5t_mech' && (engine.regionalEnv.mechHp<=0?' · 装甲耗尽':
                  engine.regionalEnv.mechOverheated?(engine.weaponRules>=31?
                    ' · 过热，自动冷却 '+(engine.regionalEnv.mechRecoveryTicks/60).toFixed(1)+' 秒':' · 过热，脱离后重新登乘'):
                  engine.regionalEnv.mechMounted?' · 热量 '+engine.regionalEnv.mechHeat+'% · '+
                    battleKey('X',activeKb,controller)+' 主炮 · '+battleKey('Space',activeKb,controller)+' 脱离':
                    ' · '+battleKey('Space',activeKb,controller)+' 登乘，主炮穿透精英护甲')}
                {engine.regionalEnv.destroyed && ' · ✓ 已解除'}
              </span>
            </div>
          )}
          {engine.togEncounter && (
            <div className="puzzle-hud-strip" role="status" aria-label={caption("吞雾兽属性球指引")}>
              <span>
                {caption("🔮 吞雾兽属性球：")}
                {engine.togEncounter.absorbedElement
                  ? `已吸收【${ELEMENT_NAMES_CN[engine.togEncounter.absorbedElement]}】300%易伤`
                  : `在场 ${engine.togEncounter.orbs.filter((o) => o.alive).map((o) => `${o.shape}${ELEMENT_NAMES_CN[o.element]}`).join(' / ') || '重新生成中'} · ${battleKey('Space',activeKb,controller)} 开启最近球通道 / 攻击拦截`}
              </span>
            </div>
          )}
          {engine.tacticalWheel.wheelOpen && !engine.paused && (
            <div className="puzzle-hud-strip" role="dialog" aria-label="副官战术轮盘">
              <span>🧭 副官战术轮盘（在场 {engine.companionApcs.length} 名）：</span>
              <button type="button" className="tide-btn active" style={{ padding: '2px 8px' }} onClick={() => engine.issueTacticalCommand('focus_fire')}>
                ↑ 集火
              </button>
              <button type="button" className="tide-btn active" style={{ padding: '2px 8px' }} onClick={() => engine.issueTacticalCommand('guard_mechanism')}>
                → 守机关
              </button>
              <button type="button" className="tide-btn active" style={{ padding: '2px 8px' }} onClick={() => engine.issueTacticalCommand('hard_control')}>
                ↓ 强控
              </button>
              <button type="button" className="tide-btn active" style={{ padding: '2px 8px' }} onClick={() => engine.issueTacticalCommand('shield')}>
                ← 护盾
              </button>
              <button type="button" className="tide-btn" style={{ padding: '2px 8px' }} onClick={() => engine.tacticalWheel.closeWheel()}>
                取消
              </button>
            </div>
          )}
          {engine.activePuzzle && !engine.activePuzzle.solved && (
            <div className="puzzle-hud-strip">
              <span>
                {engine.activePuzzle.ordered ?
                  '依次站定 · 下一处 '+engine.activePuzzle.def.switches[engine.activePuzzle.activatedSwitchIds.length]?.label :
                  '在标记内站定或按 '+battleKey('Space',activeKb,controller)} ({engine.activePuzzle.activatedSwitchIds.length}/
                {engine.activePuzzle.def.switches.length}) ·{' '}
                {engine.activePuzzle.failed
                  ? '已超时'
                  : `剩 ${(engine.activePuzzle.remainingTicks / 60).toFixed(1)}s`}
              </span>
              <button
                type="button"
                className="tide-btn active"
                style={{ padding: '2px 8px' }}
                onClick={() => engine.triggerDimensionalResetWheel()}
              >
                [{battleKey('Reset',activeKb,controller,engine.weaponRules)}] 重置机关
              </button>
            </div>
          )}
          {/* M4 Anton Boss / Soldoros / Savior Energy Tactical Telemetry Strip */}
          {focusEnemy &&
            (focusEnemy.def.aiStyle === 'anton_mateka_boss' ||
              focusEnemy.def.aiStyle === 'anton_agnes_boss' ||
              focusEnemy.def.aiStyle === 'anton_tog_boss' ||
              focusEnemy.def.aiStyle === 'soldoros_f100_boss') && (
              <div className="puzzle-hud-strip">
                {focusEnemy.def.aiStyle === 'anton_mateka_boss' && (
                  <span>
                    {caption("🌋 诺焰状态：")}
                    {(focusEnemy.matekaBreakTicks ?? 0) > 0
                      ? `★ 跪地破防爆发中 (${(focusEnemy.matekaBreakTicks! / 60).toFixed(1)}s ×1.65)`
                      : (focusEnemy.matekaWhiteFlashTicks ?? 0) > 0
                        ? '⚡ 拳锋白光 14 刻！立即攻击破招打字！'
                        : focusEnemy.matekaShieldActive
                          ? `🛡 蓝罩反伤 · 已集汉字【${(focusEnemy.matekaCollectedKanji ?? []).join('/') || '无'}】(${(focusEnemy.matekaCollectedKanji ?? []).length}/4)`
                          : '🔥 P2 四元素皇城决战！'}
                  </span>
                )}
                {focusEnemy.def.aiStyle === 'anton_agnes_boss' && (
                  <span>
                    {caption("🔥 曜瞳：")}
                    {focusEnemy.agnesEyeOpen
                      ? '👁 紫眼全反伤开启 — 请立即停手躲避！'
                      : '★ 闭眼破防窗口 — 全力输出 (×1.45)！'}
                  </span>
                )}
                {focusEnemy.def.aiStyle === 'anton_tog_boss' && (
                  <span>
                    {caption("🌫 吞雾兽吸收球：【")}{ELEMENT_NAMES_CN[focusEnemy.togAbsorbedElement ?? 'fire']}】属性 — 同属攻击触发 300% 破防易伤！
                  </span>
                )}
                {focusEnemy.def.aiStyle === 'soldoros_f100_boss' && (
                  <span>
                    ⚔ {monsterName(focusEnemy.def,true)} · 当前剑式　
                    {SOLDOROS_SWORD_STANCES[(focusEnemy.soldorosStanceIndex ?? 0) % 5]?.label}
                  </span>
                )}
              </div>
            )}
        </div>
        {settings.guidance && <CancelMeter run={engine} kb={activeKb} pad={controller}/>}
        <MentorMeter run={engine}/>
        {engine.player.activeSkill && engine.control.text ? <div className="voyage-charge">{engine.control.text}</div> :
          <PhraseMeter available={available} level={engine.profile.level} rules={engine.weaponRules} controller={controller} job={engine.profile.jobId} keys={activeKb} phrase={engine.phrase} charge={engine.voyageCharge} tick={engine.tick} discipline={engine.discipline}/>}
        <ProfessionPromptBadge prompt={engine.getProfessionPrompt()} keybindings={activeKb} controller={controller} />
        <V35ClassHud
          jobId={engine.profile.jobId}
          mechanic={engine.getV35ClassMechanicSnapshot()}
          protection={engine.getPlayerProtectionSnapshot()}
          enemyBuildup={engine.getEnemyStatusBuildupSnapshot(focusEnemy?.uid)}
          disableWorldToy={engine.isArenaMatch || engine.isDeathTower}
          showWorldToyButton={false}
          displayTitleMode={settings.displayTitleMode}
          keyLabel={slot=>battleKey(slot,activeKb,controller,engine.weaponRules)}
          placement="dungeon"
          onUseWorldToy={() => {
            engine.useWorldToy();
            setTickRender((v) => v + 1);
          }}
        />
        <AwakeningCutInOverlay
          state={isVictoryPlaying ? null : vpRef.current?.getAwakeningRenderState()}
          onArtworkError={(castKey) => vpRef.current?.markAwakeningArtFailed(castKey)}
        />
        {isVictoryPlaying && engine.status !== 'settlement_persist_failed' && (
          <div
            className="victory-ko-overlay"
            data-testid="victory-ko-overlay"
            data-victory-phase="playing"
            onClick={() => vpRef.current?.skipVictoryPresentation('click')}
          >
            <div className="victory-ko-badge">
              <span className="victory-ko-title">K.O.</span>
              <span className="victory-ko-sub">{captain}讨伐成功 · 点击或按 Space / Enter 跳过</span>
            </div>
          </div>
        )}
        </div>

        {/* BOTTOM Tidemark ARCADE BAR + CONSUMABLE HOTKEYS 1/2/3 (flex row below stage, never occludes playfield) */}
        {engine.canUseLorienArsenal && !showLorienTools ? (
          <div className="lorien-bottom-wrap">
            <div className="lorien-basics">{basics}</div>
            <LorienCombatBar
              engine={engine}
              keys={activeKb}
              controller={controller}
              cast={(slot) => vpRef.current?.triggerSkillSlot(slot)}
              toolsOpen={false}
              toggleTools={() => setShowLorienTools(true)}
            />
          </div>
        ) : (
          <DungeonCombatBar
            engine={engine}
            model={hudModel}
            keybindings={activeKb}
            controller={controller}
            basics={basics}
            onInspect={() => vpRef.current?.pauseFromButton()}
            onTriggerSlot={(slot) => vpRef.current?.triggerSkillSlot(slot)}
            onUseConsumable={(slot) =>
              vpRef.current ? vpRef.current.useConsumable(slot) : engine.useConsumable(slot)
            }
            onUseWorldToy={() => {
              engine.useWorldToy();
              setTickRender((v) => v + 1);
            }}
            lorienIntegrated={
              engine.canUseLorienArsenal
                ? { onCollapse: () => setShowLorienTools(false) }
                : undefined
            }
          />
        )}

        {/* P2-13: WebGL / PixiJS Mount Failure Fallback Recovery Modal */}
        {mountError && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 460 }}>
              <h2 style={{ color: '#ff5c70' }}>⚠ 渲染画布初始化失败</h2>
              <p style={{ color: '#e6d8c3', fontSize: 13 }}>{mountError}</p>
              <p style={{ color: '#bfb4a2', fontSize: 12 }}>
                可能是显卡驱动重置或 WebGL 上下文受限。你的房门快照已安全保留，可重试挂载或返回城镇。
              </p>
              <div className="btn-row" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="tide-btn primary"
                  onClick={() => setMountAttempt((n) => n + 1)}
                >
                  🔄 重试初始化渲染器
                </button>
                <button type="button" className="tide-btn" onClick={onReturnToTown}>
                  返回城镇
                </button>
              </div>
            </div>
          </div>
        )}

        {!mountError && engine.paused && engine.status==='playing' && leaving &&
          <DecisionDialog close={resume} decision={engine.isAlbertChallenge?{
            title:caption("退出洛奇试炼？"),message:'当前进度不保留。可以回城整备后重新挑战，天梯段位不会改变。',
            confirm:'退出试炼并回城',cancel:'继续战斗',apply:onReturnToTown,
          }:{title:'暂离「'+stageName(engine.dungeon,engine.profile.jobId)+'」？',
            message:<><p>下次从上次保存的房门继续，当前房间需要重新挑战。</p>
              <p>本房间尚未保存的拾取、生命变化和消耗会一并回退。</p></>,
            confirm:'保留房门并回城',cancel:'继续战斗',apply:onReturnToTown}}/>}
        {!mountError && engine.paused && engine.status === 'playing' && !leaving && (
          <BattlePause engine={engine} model={hudModel} controller={controller} keys={activeKb}
            practice={practice?.badge} path={!practice && direction ? '向' + direction + '　距' + captain + ' ' + route.length + ' 间' : ''}
            objective={!practice && !engine.hellMode && !engine.isAntonRaid && side?.side &&
              <p className="book-hint">{side.side.name}　{trialGoal[side.side.reward]}　{engine.routeBonus ?
                objectiveReading(engine.fieldRecord) : '尚未清理支路'}</p>}
            basics={<BasicMoves {...guideProps}/>} frames={vpRef.current?.frameStats}
            hitboxes={showHitboxes} toggleHitboxes={show => {
              setShowHitboxes(show);
              if (vpRef.current) vpRef.current.showHitboxes = show;
            }}
            resume={resume}
            leave={onReturnToTown} train={engine.isArenaMatch ? undefined : onPractice}
            settings={onOpenSettings}/>
        )}

        {/* DEATH RECAP MODAL (阵亡死因复盘卡 — Gate 8 + 1A-05 几何复盘) */}
        {engine.status === 'player_dead' && engine.deathRecap && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 500 }}>
              <h2 style={{ color: '#ff5c70' }}>战败回顾</h2>
              <p style={{ color: '#f3e6d0', marginBottom: 8 }}>
                击败你的敌人　<strong>{engine.deathRecap.attackerName}</strong>
                <br />
                最后一击　<strong>{engine.deathRecap.moveLabel}</strong>
              </p>
              <DeathRecapDiagram recap={engine.deathRecap} />
              <div
                style={{
                  background: 'rgba(255, 212, 59, 0.1)',
                  border: '1px solid #c89a47',
                  borderRadius: 4,
                  padding: '8px 10px',
                  fontSize: 12,
                  color: '#f4d68c',
                  marginBottom: 14,
                  textAlign: 'left',
                }}
              >
                {engine.deathRecap.counterplayTip}
                {engine.deathRecap.lowAttack && <div>跳跃 / 受身　<kbd>{battleKey('C',activeKb,controller)}</kbd></div>}
              </div>
              <div className="btn-row" style={{ justifyContent: 'center' }}>
                {engine.revivesRemaining > 0 && (
                  <button
                    type="button"
                    className="tide-btn primary"
                    onClick={() => {
                      engine.useReviveCoin();
                      setTickRender((v) => v + 1);
                    }}
                  >
                    使用复活币原地复活 (剩 {engine.revivesRemaining} 枚)
                  </button>
                )}
                {(practice||onPractice) && <button type="button" className="tide-btn active" onClick={practice ? practice.repeat : onPractice}>
                  {practice?'重新练习':engine.isArenaMatch?'助航练习 · 不计胜场':'重练本房 · 不计进度'}
                </button>}
                <button type="button" className="tide-btn" onClick={onReturnToTown}>
                  返回城镇
                </button>
              </div>
            </div>
          </div>
        )}

        {/* P0-04: Settlement Persistence Failure Recovery Modal (disk full / ENOSPC!) — ALWAYS prioritized above Victory K.O. */}
        {engine.status === 'settlement_persist_failed' && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 480 }}>
              <h2 style={{ color: '#ff5470' }}>本次进度暂未保存</h2>
              <p style={{ color: '#e6d8c3', fontSize: 13 }}>
                {engine.settlementPersistError ?? '本地磁盘可能已满，通关奖励尚未落盘。'}
              </p>
              <p style={{ color: '#bfb4a2', fontSize: 12 }}>
                游戏已暂停，请检查存储空间后重试。
              </p>
              <div className="btn-row" style={{ justifyContent: 'center', marginTop: 12 }}>
                <button
                  type="button"
                  className="tide-btn primary"
                  onClick={() => {
                    engine.retryPersistSettlement();
                    setTickRender((v) => v + 1);
                  }}
                >
                  重试保存
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DEATH TOWER FLOOR CLEAR & ROGUELITE BLESSING MODAL */}
        {allowSettlementUi && engine.isDeathTower && engine.towerFloorCleared && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 520 }}>
              <h2 style={{ color: '#ff8aa1' }}>
                {caption("🗼 暮钟塔 第")} {engine.towerFloor} 层突破！
              </h2>
              {(() => {
                const meta = getDeathTowerFloorMeta(engine.towerFloor);
                return (
                  <p>
                    金币 +{meta.goldReward.toLocaleString()} · 深渊邀请函 +{meta.hellInvitations} ·
                    强烈的气息 +{meta.powerfulEnergies}
                    {meta.milestoneNote ? ` · ${meta.milestoneNote}` : ''}
                  </p>
                );
              })()}
              {engine.towerFloor < DEATH_TOWER_MAX_FLOOR ? (
                <>
                  <div style={{ fontSize: 12, color: '#f4d68c', marginBottom: 8 }}>
                    选择祝福进入第 {engine.towerFloor + 1} 层。原有战斗加成保留 75% 后再叠加新祝福。
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                    {DEATH_TOWER_BLESSINGS.map((b) => {
                      const next = nextTowerBonuses(engine.player, b.id);
                      return <button
                        key={b.id}
                        type="button"
                        className="tide-btn active"
                        style={{ textAlign: 'left', padding: '7px 10px' }}
                        onClick={() => {
                          if (rewardInputLocked) return;
                          onAdvanceTowerFloor?.(engine.towerFloor + 1, b.id);
                        }}
                      >
                        <strong>{caption(b.name)}</strong> · 无色 +4
                        <small style={{ display: 'block', color: '#e3cfaa', marginTop: 4 }}>
                          下层合计　技攻 +{next.fairyAttackBonusPct}%　冷却 −{next.fairyCdReductionPct}%　三速 +{next.fairySpeedBonusPct}%
                        </small>
                      </button>;
                    })}
                  </div>
                </>
              ) : (
                <p style={{ color: '#ffd43b', fontWeight: 700 }}>
                  {caption("★ 恭喜征服暮钟塔全部 45 层！已解锁死神默罗终极荣誉！")}
                </p>
              )}
              <button type="button" className="tide-btn" onClick={onReturnToTown}>
                保留层门进度并返回城镇
              </button>
            </div>
          </div>
        )}

        {/* DESPAIR TOWER 100F CLEAR MODAL */}
        {allowSettlementUi && engine.isDespairTower && engine.despairClearResult && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 500 }}>
              <h2>
                {caption("🗡 绝境高塔 第")} {engine.despairFloor}/{DESPAIR_TOWER_MAX_FLOOR} 层通关！
              </h2>
              <p>
                金币 +{engine.despairClearResult.meta.goldReward.toLocaleString()} · 绝望印章 +
                {engine.despairClearResult.meta.despairSeals} · 深渊票 +
                {engine.despairClearResult.meta.hellInvitations}
              </p>
              {engine.despairClearResult.awardedF100Box && (
                <p style={{ color: '#ffd43b', fontWeight: 700 }}>
                  {caption("★★★ 首通 100 层击败万刃宗师寂锋！已发放【自选 Lv.85 史诗武器礼盒 ×1】+ 烬背巨兽红豆 +")}
                  {engine.despairClearResult.antonBonusFrags}，已满足真觉试炼条件。达到 85 级并完成二觉后可直接向导师觉醒。
                </p>
              )}
              <div className="btn-row" style={{ justifyContent: 'center' }}>
                {engine.despairClearResult.nextFloor && (
                  <button
                    type="button"
                    className="tide-btn primary"
                    onClick={() => {
                      if (rewardInputLocked) return;
                      onAdvanceDespairFloor?.(engine.despairClearResult!.nextFloor!);
                    }}
                  >
                    继续挑战第 {engine.despairClearResult.nextFloor} 层 →
                  </button>
                )}
                <button type="button" className="tide-btn" onClick={onReturnToTown}>
                  返回城镇
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ILLUSION TOWER 25F CLEAR MODAL (P1-22) */}
        {allowSettlementUi && engine.isIllusionTower && engine.illusionClearResult && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 500 }}>
              <h2>
                {caption("🌫 迷梦塔 第")} {engine.illusionFloor}/{ILLUSION_TOWER_MAX_FLOOR} 层通关！
              </h2>
              <p>
                金币 +{engine.illusionClearResult.meta.goldReward.toLocaleString()} · 经验 +
                {engine.illusionClearResult.meta.expReward.toLocaleString()} · 炉岩炭 +
                {engine.illusionClearResult.meta.coalsReward}
              </p>
              {engine.illusionFloor >= ILLUSION_TOWER_MAX_FLOOR && (
                <p style={{ color: '#ffd43b', fontWeight: 700 }}>
                  {caption("★ 恭喜登顶迷梦塔 25 层，获得死神幻影征服徽记！")}
                </p>
              )}
              <div className="btn-row" style={{ justifyContent: 'center' }}>
                {engine.illusionClearResult.nextFloor && (
                  <button
                    type="button"
                    className="tide-btn primary"
                    onClick={() => {
                      if (rewardInputLocked) return;
                      onAdvanceIllusionFloor?.(engine.illusionClearResult!.nextFloor!);
                    }}
                  >
                    继续挑战第 {engine.illusionClearResult.nextFloor} 层 →
                  </button>
                )}
                <button type="button" className="tide-btn" onClick={onReturnToTown}>
                  返回城镇
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TRUE AWAKENING PERSONAL INNER-DEMON TRIAL CLEAR MODAL (P1-20) */}
        {allowSettlementUi && engine.isTrueAwakeningTrial && engine.trueAwakeningTrialWon && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 500 }}>
              <h2 style={{ color: '#ffd43b' }}>🌟 真·觉醒心魔试炼通关！</h2>
              <p>金币 +{MIRROR_REWARD.gold.toLocaleString('zh-CN')} {caption("· 无色晶屑 +")}{MIRROR_REWARD.colorlessCubes}</p>
              {(engine.profile.awakeningTier??0)<3 && <p>
                返回导师处选择关联的一觉或二觉，执行真觉后即可使用终结技 [{battleKey('Y',activeKb,controller)}]。
              </p>}
              <button type="button" className="tide-btn primary" onClick={onReturnToTown}>
                {(engine.profile.awakeningTier??0)<3?'返回导师完成真·觉醒':'返回导师'}
              </button>
            </div>
          </div>
        )}

        {/* F09/F10: ALBERT LV.35 STEAL SKILL TRIAL CLEAR MODAL (ATOMIC PERSISTED, ZERO GOLD CARDS!) */}
        {allowSettlementUi && engine.isAlbertChallenge && engine.albertChallengeWon && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 500 }}>
              <h2 style={{ color: '#7df9ff' }}>{caption("🥋 洛奇偷师试炼通关！")}</h2>
              <p>
                已获得偷师资格，技能攻击力 +6%。回城后可选折步或回流战术。支持同系借技的职业还可学习两招。
              </p>
              <button type="button" className="tide-btn primary" onClick={onReturnToTown}>
                {caption("返回洛奇选择借技")}
              </button>
            </div>
          </div>
        )}

        {/* FENGZHEN ARENA 10-TIER VICTORY & DETERMINISTIC REPLAY MODAL */}
        {engine.status === 'cleared' && engine.isArenaMatch && (
          <div className="pause-modal">
            <div className="pause-card" style={{ maxWidth: 500 }}>
              <h2>{practice?'助航练习完成':caption("🏆 岑岳武道馆 ")+getArenaTierMeta(engine.arenaTier).rankTitle+' 胜出！'}</h2>
              {practice ? <p>本次练习不计胜场、段位或奖励。</p> : <p>
                击败【{arenaOpponent(engine.arenaTier,getArenaTierMeta(engine.arenaTier).opponentName)}】 · 金币 +
                {getArenaTierMeta(engine.arenaTier).rewardGold.toLocaleString()} · 绝望印章 +
                {getArenaTierMeta(engine.arenaTier).rewardDespairSeals}
              </p>}
              {practice && <button type="button" className="tide-btn active" onClick={practice.repeat}>再练一场</button>}
              {engine.arenaLastReplay && (
                <p style={{ color: '#7df9ff', fontSize: 12 }}>
                  已保存本场录像 · {(engine.arenaLastReplay.inputFrames.length/60).toFixed(1)} 秒
                </p>
              )}
              {engine.arenaLastReplay && !practice && <button type="button" className="tide-btn" onClick={onReviewReplay}>查看本场录像</button>}
              <button type="button" className="tide-btn primary" onClick={onReturnToTown}>
                {practice?'返回城镇':'返回武道馆天梯榜单'}
              </button>
            </div>
          </div>
        )}

        {/* BOSS CLEAR DOUBLE-ROW CARD FLIP & TWO-PHASE SETTLEMENT MODAL */}
        {allowSettlementUi && engine.clearSettlement && !practice && (
          <div className="pause-modal">
            <div className="pause-card dungeon-clear">
              <h2>
                通关 {savedStageName(engine.clearSettlement)} · 评价{' '}
                <span style={{ color: '#ff6238', fontSize: 28 }}>
                  {engine.clearSettlement.styleRank}
                </span>
              </h2>
              <p>
                {engine.profile.level>=85?'EXP MAX':'EXP +'+engine.clearSettlement.expGain.toLocaleString()} · 金币 +
                {engine.clearSettlement.goldGain.toLocaleString()} · {rewardLines(engine.clearSettlement).join(' · ')}
                {engine.clearSettlement.isFirstClear ? ' (首通奖励!)' : ''}
              </p>

              {!!engine.clearSettlement.interdimensionalFragmentsGain && <div className="fragment-note">
                {engine.puzzleSolvedBonus?'机关完成 · 已计入加成':'未完成机关 · 领取基础奖励'}　
                {caption("裂隙碎片")} {engine.profile.materials.interdimensionalFragments??0} → {(engine.profile.materials.interdimensionalFragments??0)+engine.clearSettlement.interdimensionalFragmentsGain}
                <small>{caption("领取后到「技能与转职 → 裂隙勇者套」兑换")}</small>
              </div>}
              {engine.weaponRules>=31&&<div className="style-brief">
                最高连击 {engine.maxCombo}　破招 {engine.counterCount}　破韧 {engine.groggyBreaks}　受击 {engine.hitsTaken}　复活 {engine.revivesUsed}
                {engine.completedOrders>0 && '　战术目标 '+engine.completedOrders}
                {!engine.hitsTaken&&!engine.revivesUsed&&engine.dungeon.legacyRooms&&
                  <strong>{engine.tick<360*engine.clearedRoomCoords.size?'　零受击速通':'　零受击'}</strong>}
              </div>}
              <ClearRecord result={engine.clearSettlement} profile={engine.profile}/>
              <EpicSummary engine={engine} profile={after?.profile ?? engine.profile}/>

              {after && <FlipChoices key={engine.clearSettlement.rewardId} profile={engine.profile} world={engine.m1Data} core={engine.coreData}
                flip={engine.clearSettlement} after={after} skipHeld={rewardInputLocked} redeem={onRedeemClearAndExit} onDefer={onReturnToTown}
                onSelect={selected=>vpRef.current?.actionSounds.play({kind:'reward_select',selected})}/>}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
