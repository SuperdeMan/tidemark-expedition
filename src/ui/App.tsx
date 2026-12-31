import { stageName, savedStageName, caption, gearName, npcName } from '@core/displayNames';
import { isViewportFrozenSaveState, SaveState, type SaveStateValue } from './SaveState';
import { AppAudioContext } from './AudioContext';
import { SimplifiedSkillIcons } from './WorldArtUI';
import {GearBook} from './GearBook';
import {gearLabel} from './gearTitles';
import { SharedAudioMixer } from '@render/audioMixer';
import { MusicDirector } from '@render/musicDirector';
import {beginLesson,hasCertificate} from '@core/professions';
import {startMentor,verifyLesson} from '@core/mentor';
import {rewardLines} from '@core/clearMaterials';
import type {RedeemFlip} from './flipRewards';
import {challengeDifficulty} from '@core/challengePressure';
import {CharacterChoice} from './CharacterChoice';
import {CharacterLobby} from './CharacterLobby';
import {VirtualKeyboardModal} from './VirtualKeyboardModal';
import {APP_DISPLAY_TITLE, APP_VERSION_TAG} from './surfaceNames';
import {DesktopWindowController, resolveWindowModeHotkey} from '@platform/windowControls';
import { MenuLayer } from './MenuLayer';
import { MenuIcon } from './MenuIcon';
import { PlaySettings, SettingsButton, type DisplayWindowMode, type SettingsSection } from './PlaySettings';
import {sceneURL} from '@render/worldLooks';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CURRENT_WEAPON_RULES,
  CombatSimulation,
  DualSlotSaveManager,
  DungeonRunEngine,
  applyStudioSkillOverride,
  buildAccountCombatProjection,
  buildAlbertChallengeDungeon,
  buildArenaMatchDungeon,
  buildBladeMasterSparDungeon,
  buildDeathTowerFloorDungeon,
  buildDespairTowerFloorDungeon,
  buildIllusionTowerFloorDungeon,
  buildTrueAwakeningTrialDungeon,
  canStartAlbertChallenge,
  canSwitchToCharacterRespectingDispatch,
  createAdditionalCharacterProfile,
  HELL_RULES,
  type HellTier,
  canStartRaid,
  isAntonZoneOpen,
  createDefaultAccountState,
  createStarterProfile,
  loadM1CampaignData,
  loadPersistedStudioOverrides,
  loadValidatedGameData,
  markCurriculumDrillVerified,
  reconcileAccountSummaryFromProfile,
  type AccountSaveState, type WorkshopBranch,
  type ActiveRunSnapshot,
  type AntonZoneId,
  type BladeMasterSeat,
  type BranchCurriculumEntry,
  type ClassId,
  type DeathTowerBlessing,
  type DungeonDefinition,
  prepareGearUpgrade,
  type DungeonDifficulty,
  type PlayerCampaignProfile,type PlayableJobId,
  type SkillDefinition,
} from '@core/index';
import { createPlatformStorage, TauriAuthoritativeStorageAdapter, type PlatformStorageBundle } from '@platform/storageAdapters';
import { CloseCoordinator, createPlatformCloseHost, createStorageCloseBridge, type CloseSnapshot } from '@platform/closeCoordinator';
import { createKickPractice } from '@core/kickPractice';
import { ActionSoundPlayer, type ActionSoundEvent } from '@render/actionSounds';
import { DojoGameViewport } from '@render/gameViewport';
import type { DojoLoadoutUiState } from '@render/dojoLoadoutController';
import { battleKey, useController } from './gamepad';
import { DEFAULT_PLAY_OPTIONS, normalizePlayOptions, type PlayOptions } from '@core/persistence';
import { CombatHud } from './CombatHud';
import { DungeonRunView } from './DungeonRunView';
import { FrameTimeline } from './FrameTimeline';
import { TownHubView } from './TownHubView';
import { V35ClassHud, toggleLockedManualSkill } from './V35ClassHud';
import type { TownArrival, TownVisit } from './townRoutes';
import './styles.css';
import './menus.css';
import './dojo-menu.css';

const DojoControlPanel = React.lazy(() => import('./DojoControlPanel').then(m=>({default:m.DojoControlPanel})));
const HitboxStudioView = React.lazy(() => import('./HitboxStudioView').then(m=>({default:m.HitboxStudioView})));
const WeaponRecognition = React.lazy(() => import('./WeaponRecognition').then(m=>({default:m.WeaponRecognition})));
const LocalDuelView = React.lazy(() => import('./LocalDuelView').then(m=>({default:m.LocalDuelView})));

type AppMode = 'town' | 'dungeon' | 'dojo' | 'studio' | 'lorien-practice' | 'thunder-practice' | 'kick-practice' | 'field-practice' | 'weapon-recognition' | 'local-duel';

function refreshSummary(a:AccountSaveState,p:PlayerCampaignProfile) {
  const row = a.characters.find(c => c.characterId===p.characterId);
  if (!row || (row.level===p.level && row.jobId===p.jobId && row.awakeningTier===(p.awakeningTier??0))) return false;
  Object.assign(row,{level:p.level,jobId:p.jobId,awakeningTier:p.awakeningTier??0,updatedAtIso:new Date().toISOString()});
  return true;
}

function createAppAudioRuntime() {
  const mixer = new SharedAudioMixer();
  const music = new MusicDirector(mixer);
  const actions = new ActionSoundPlayer(mixer);
  return { mixer, music, actions };
}

export const App: React.FC = () => {
  const platformStorage = useMemo(() => createPlatformStorage(), []);
  const closeCoordinator = useMemo(
    () => new CloseCoordinator(createPlatformCloseHost(), createStorageCloseBridge(platformStorage)),
    [platformStorage]
  );
  const [appAudio, setAppAudio] = useState(createAppAudioRuntime);
  const [windowSuspended, setWindowSuspended] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false
  );
  const [,redraw] = useState(0);
  const [closeSnap, setCloseSnap] = useState<CloseSnapshot>(() => closeCoordinator.getSnapshot());
  const [warning, setWarning] = useState('');
  const {adapter} = platformStorage;
  const native = adapter instanceof TauriAuthoritativeStorageAdapter ? adapter : undefined;
  useEffect(() => {
    if (appAudio.mixer.isDisposed) {
      setAppAudio(createAppAudioRuntime());
      return;
    }
    const onGesture = () => {
      setWindowSuspended(false);
      appAudio.mixer.unlock(true);
    };
    const onVisibility = () => {
      setWindowSuspended(document.visibilityState === 'hidden');
    };
    const onBlur = () => setWindowSuspended(true);
    const onFocus = () => {
      setWindowSuspended(document.visibilityState === 'hidden');
    };
    const onPageHide = () => {
      appAudio.music.dispose();
      appAudio.mixer.dispose();
    };
    const qaDiagHost = window as unknown as {
      __aradAudioDiag?: () => {
        mixer: ReturnType<SharedAudioMixer['getDiagnostics']>;
        music: ReturnType<MusicDirector['getDiagnostics']>;
      };
    };
    qaDiagHost.__aradAudioDiag = () => ({
      mixer: appAudio.mixer.getDiagnostics(),
      music: appAudio.music.getDiagnostics(),
    });
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      delete qaDiagHost.__aradAudioDiag;
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', onPageHide);
      appAudio.music.dispose();
      appAudio.mixer.dispose();
    };
  }, [appAudio]);
  useEffect(() => {
    adapter.warn = setWarning;
    const unsubClose = closeCoordinator.subscribe(setCloseSnap);
    const detachClose = closeCoordinator.attach();
    if (native) {
      native.onChange = () => {
        closeCoordinator.notifyStorageChange();
        redraw(v => v+1);
      };
    }
    return () => {
      adapter.warn = undefined;
      if (native) native.onChange = undefined;
      unsubClose();
      detachClose();
    };
  },[adapter,native,closeCoordinator]);
  const busy = native?.hasPendingWrites();
  const closing = closeSnap.phase === 'closing' || closeSnap.phase === 'confirmed';
  const closeFailed = closeSnap.phase === 'failed';
  const errorText = native?.lastNativeError ?? (closeFailed ? closeSnap.error : null);
  const locked = Boolean(busy || closing || closeFailed || errorText);
  const saveStateValue: SaveStateValue = errorText ? 'failed' : closing ? 'closing' : busy ? 'busy' : 'ready';
  const viewportFrozen = isViewportFrozenSaveState(saveStateValue);
  const audioValue = useMemo(() => ({ mixer: appAudio.mixer, music: appAudio.music, actions: appAudio.actions }), [appAudio]);
  return <>
    <div style={{display:'contents'}} inert={locked || undefined}>
      <React.Suspense fallback={<div className="save-blocker">正在载入…</div>}>
        <AppAudioContext.Provider value={audioValue}>
          <SaveState.Provider value={saveStateValue}>
            <Game
              platformStorage={platformStorage}
              closeCoordinator={closeCoordinator}
              closing={viewportFrozen}
              audioMixer={appAudio.mixer}
              musicDirector={appAudio.music}
              actionSounds={appAudio.actions}
              windowSuspended={windowSuspended}
            />
          </SaveState.Provider>
        </AppAudioContext.Provider>
      </React.Suspense>
    </div>
    {errorText ? <div className="save-blocker" role="alertdialog" aria-label={closeSnap.requestId ? '关闭前存档失败' : '存档失败'}>
      <div className="pause-card">
        <h2>{closeSnap.requestId ? '关闭前存档尚未写入磁盘' : '存档尚未写入磁盘'}</h2>
        <p>{errorText}</p>
        <p>{closeSnap.requestId ? '窗口尚未关闭。请检查存储空间，再重试保存并关闭。' : '进度已暂停。请检查存储空间，再重试本次保存。'}</p>
        <button type="button" autoFocus className="tide-btn primary" onClick={() => void closeCoordinator.retry()}>
          {closeSnap.requestId ? '重试保存并关闭' : '重试保存'}
        </button>
      </div>
    </div> : closing ? <div className="save-blocker" role="status" aria-label="正在保存并关闭">
      <div className="pause-card">
        <h2>正在确认存档写入…</h2>
        <p>待当前保存落盘后将自动关闭窗口，请勿强行结束进程。</p>
      </div>
    </div> : busy ? <div className="save-writing" role="status">保存中…</div> : null}
    {warning && <button className="save-warning" onClick={() => setWarning('')}>{warning} · 知道了</button>}
  </>;
};

const Game: React.FC<{
  platformStorage: PlatformStorageBundle;
  closeCoordinator: CloseCoordinator;
  closing: boolean;
  audioMixer: SharedAudioMixer;
  musicDirector: MusicDirector;
  actionSounds: ActionSoundPlayer;
  windowSuspended: boolean;
}> = ({ platformStorage, closeCoordinator, closing, audioMixer, musicDirector, actionSounds, windowSuspended }) => {
  const coreData = useMemo(() => loadValidatedGameData(), []);
  const m1Data = useMemo(() => loadM1CampaignData(), []);
  const saveManager = useMemo(
    () => new DualSlotSaveManager(platformStorage.adapter),
    [platformStorage]
  );

  const canonicalBackupRef = useRef<Map<string, SkillDefinition>>(new Map());
  const [mode, setMode] = useState<AppMode>('town');
  const [profile, setProfile] = useState(() => createStarterProfile(m1Data.gearPool));
  const [account, setAccount] = useState(() => createDefaultAccountState(profile));
  const [uniqueVault, setUniqueVault] = useState(true);
  const [checkpoint, setCheckpoint] = useState<ActiveRunSnapshot | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [, setUiRevision] = useState(0);
  const lastInputs=useRef<{character:string;job:string;tape:ReturnType<DungeonRunEngine['recentTrial']>}|null>(null);
  const [activeDungeonEngine, setActiveDungeonEngine] = useState<DungeonRunEngine | null>(null);
  const [studioOverrides, setStudioOverrides] = useState<Record<string,SkillDefinition>>({});
  const [fromDojo,setFromDojo]=useState(false);
  const [studioInitClass, setStudioInitClass] = useState<ClassId>('weapon_master');
  useEffect(()=>{
    // A town notification must never cover the combat bar of the next room.
    if (activeDungeonEngine || mode==='dojo') setToast(null);
  },[activeDungeonEngine,mode]);
  const [practiceCoord,setPracticeCoord] = useState<string>();
  const controller = useController();
  const options = useMemo(
    () => normalizePlayOptions(account.playOptions ?? DEFAULT_PLAY_OPTIONS),
    [account.playOptions]
  );
  const [firstCharacter,setFirstCharacter]=useState(false);
  const [showLobby,setShowLobby]=useState(false);
  const [settingsPage, setSettingsPage] = useState<SettingsSection>();
  const lastReading = useRef<{fps: number; p95Ms: number; p99Ms: number} | undefined>(undefined);
  const [dojoPanelFocus, setDojoPanelFocus] = useState(false);
  const [replayVerifyByChar, setReplayVerifyByChar] = useState<
    Record<string, { recordId: string; statusLabel: string }>
  >({});
  const [vkbReq, setVkbReq] = useState<{
    title: string;
    initialValue: string;
    maxLength: number;
    returnFocusEl?: HTMLElement | null;
    onSubmit: (val: string) => void;
  } | null>(null);
  const windowCtrl = useMemo(() => new DesktopWindowController(), []);
  const [displayMode, setDisplayMode] = useState<DisplayWindowMode>(() => windowCtrl.currentMode);
  const [storageReady, setStorageReady] = useState(false);
  const [activeBladeMasterSpar, setActiveBladeMasterSpar] = useState<BladeMasterSeat | null>(null);

  // F13: Global offline VirtualKeyboardModal event bridge for ALL inputs (first character, lobby, bag/class search, presets, Dojo)!
  useEffect(() => {
    const onOpenVkb = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          inputEl?: HTMLInputElement;
          title?: string;
          initialValue?: string;
          maxLength?: number;
          onSubmit?: (val: string) => void;
        }>
      ).detail;
      if (!detail) return;
      if (detail.inputEl) {
        const inputEl = detail.inputEl;
        const maxLen = inputEl.maxLength > 0 && inputEl.maxLength < 512 ? inputEl.maxLength : 24;
        setVkbReq({
          title: inputEl.getAttribute('aria-label') || inputEl.placeholder || '输入文字',
          initialValue: inputEl.value,
          maxLength: maxLen,
          returnFocusEl: inputEl,
          onSubmit: (val) => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            if (setter) setter.call(inputEl, val);
            else inputEl.value = val;
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
            inputEl.dispatchEvent(new Event('change', { bubbles: true }));
          },
        });
      } else if (detail.onSubmit) {
        setVkbReq({
          title: detail.title ?? '输入文字',
          initialValue: detail.initialValue ?? '',
          maxLength: detail.maxLength ?? 16,
          returnFocusEl: document.activeElement instanceof HTMLElement ? document.activeElement : null,
          onSubmit: detail.onSubmit,
        });
      }
    };
    window.addEventListener('tidemark-open-vkb', onOpenVkb);
    return () => window.removeEventListener('tidemark-open-vkb', onOpenVkb);
  }, []);

  // F16: Restore persisted display mode & normal bounds on startup + continuously track host resize/geometry!
  useEffect(() => {
    if (!windowCtrl.isNativeDesktop) return;
    let alive = true;
    void windowCtrl.restoreOnStartup().then((res) => {
      if (alive) setDisplayMode(res.mode);
    });
    let resizeTimer: number | null = null;
    const onResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        void windowCtrl.syncFromHost().then(() => {
          if (alive) setDisplayMode(windowCtrl.currentMode);
        });
      }, 120);
    };
    window.addEventListener('resize', onResize);
    return () => {
      alive = false;
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
    };
  }, [windowCtrl]);

  // B4-28: Unified capture-phase native window hotkey listener (F11 / Alt+Enter) before combat/skip listeners!
  useEffect(() => {
    const onWindowHotkey = (ev: KeyboardEvent) => {
      const capturing = Boolean(document.querySelector('[data-keybind-capturing="true"]'));
      const decision = resolveWindowModeHotkey({
        code: ev.code,
        key: ev.key,
        altKey: ev.altKey,
        repeat: ev.repeat,
        isComposing: Boolean(ev.isComposing),
        isKeybindCapturing: capturing,
        isNativeDesktop: windowCtrl.isNativeDesktop,
        currentMode: windowCtrl.currentMode,
        prevNonFullscreenMode: windowCtrl.preferences.prevNonFullscreenMode,
      });
      if (!decision.handled || !decision.nextMode) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      void windowCtrl.setMode(decision.nextMode).then((res) => {
        setDisplayMode(res.mode);
        if (!res.ok && res.error) showToast(`⚠ 窗口切换失败：${res.error}`);
      });
    };
    window.addEventListener('keydown', onWindowHotkey, { capture: true });
    return () => window.removeEventListener('keydown', onWindowHotkey, { capture: true });
  }, [windowCtrl]);

  // Stop pending debounced window preference writes when native close starts (never swallows save errors!)
  useEffect(() => {
    return closeCoordinator.subscribe((snap) => {
      if (snap.phase === 'closing' || snap.phase === 'confirmed') {
        windowCtrl.stopForClose();
      }
    });
  }, [closeCoordinator, windowCtrl]);
  const [readError, setReadError] = useState<string>();
  const [bootAttempt, setBootAttempt] = useState(0);
  const antonRaidSession = profile.activeAntonRaid ?? null;

  useEffect(() => {
    audioMixer.applyOptions(options);
    dojoVpRef.current?.setOptions(options);
  }, [audioMixer, options]);

  useEffect(() => {
    if (controller) audioMixer.unlock();
  }, [controller, audioMixer]);

  useEffect(() => {
    let cancelled = false;
    setReadError(undefined);
    const bootTask = platformStorage.hydrate().then(res => {
      if (cancelled) return;
      const roster = saveManager.loadAccount();
      const loaded = saveManager.loadProfile(roster.data?.activeCharacterId);
      if ((!loaded.data && (roster.data || loaded.recoveredFromCorruption)) ||
          (!roster.data && roster.recoveredFromCorruption)) {
        throw Error('无法确认账号或角色存档，原文件已保留。');
      }
      const p = loaded.data ?? createStarterProfile(m1Data.gearPool);
      const a = roster.data ?? createDefaultAccountState(p);
      p.workshopLevels = {...a.workshopLevels};
      const room = saveManager.loadRoomCheckpoint(p.characterId);
      setFirstCharacter(!loaded.data);
      setShowLobby(Boolean(loaded.data));
      if (loaded.data && reconcileAccountSummaryFromProfile(a, p)) {
        saveManager.saveAccount(a);
      }
      // R02 & C01: Reconcile any un-acked character -> account Adventure Club events & already-credited dispatch receipts on boot!
      let syncNotice: string | null = null;
      if (loaded.data && (p.pendingAccountEvents?.length ?? 0) > 0) {
        const recon = saveManager.reconcilePendingAccountEvents(p, a);
        if (recon.warning || recon.error) syncNotice = recon.warning ?? recon.error ?? null;
      }
      if (loaded.data && (p.claimedDispatchReceiptIds?.length ?? 0) > 0) {
        const ackRes = saveManager.reconcileClaimedDispatchReceipts(p, a);
        if ((ackRes.warning || ackRes.error) && !syncNotice) {
          syncNotice = ackRes.warning ?? ackRes.error ?? null;
        }
      }
      if (loaded.data && !roster.data && !saveManager.saveAccount(a).ok) throw Error('角色列表暂时无法保存。');
      const overrides = loadPersistedStudioOverrides(platformStorage.adapter);
      for (const [key, skill] of Object.entries(overrides)) {
        const id = key.split(':')[0] as ClassId;
        if (coreData.classPacks[id]) applyStudioSkillOverride(coreData, id, skill, canonicalBackupRef.current);
      }
      refreshSummary(a,p);
      setAccount(a);
      setProfile(p);
      setCheckpoint(room.data);
      setStudioOverrides(overrides);
      setSaveNotice(syncNotice ?? loaded.notice ?? room.notice ?? roster.notice ??
        (res.recoveredFromNativeDisk ? '已从本机存档恢复角色。' : null));
      setStorageReady(true);
    }).catch(err => { if (!cancelled) setReadError(String(err)); });
    void closeCoordinator.trackTask(bootTask);
    return () => { cancelled = true; };
  }, [platformStorage,saveManager,m1Data,coreData,bootAttempt,closeCoordinator]);

  // --- M0 Windmill Dojo State (preserved 100% intact!) ---
  const dojoHostRef = useRef<HTMLDivElement | null>(null);
  const dojoVpRef = useRef<DojoGameViewport | null>(null);
  const practiceSim = useMemo(() => new CombatSimulation(coreData, 20261209), [coreData]);
  const [lessonSim,setLessonSim]=useState<CombatSimulation>();
  const dojoSim=lessonSim??practiceSim;
  useEffect(()=>{
    if(mode!=='dojo'){setLessonSim(undefined);setDojoPanelFocus(false);}
  },[mode,dojoSim]);

  // F14: Toggle Dojo sidebar gamepad navigation via Select/View button without leaking combat inputs!
  useEffect(() => {
    const onTogglePanel = () => {
      if (mode !== 'dojo' || document.querySelector('[data-menu-layer]')) return;
      setDojoPanelFocus((prev) => {
        const next = !prev;
        if (next) {
          dojoSim.setPaused(true, 'dojo-panel');
        } else if (dojoVpRef.current) {
          dojoVpRef.current.resumeFromPause();
        } else {
          dojoSim.setPaused(false, null);
        }
        setUiRevision((v) => v + 1);
        return next;
      });
    };
    window.addEventListener('tidemark-toggle-dojo-panel', onTogglePanel);
    return () => window.removeEventListener('tidemark-toggle-dojo-panel', onTogglePanel);
  }, [mode, dojoSim]);

  // Keep dojoPanelFocus synchronized if user resumes combat via Esc / Start directly
  useEffect(() => {
    if (dojoPanelFocus && !dojoSim.paused) {
      setDojoPanelFocus(false);
    }
  }, [dojoPanelFocus, dojoSim.paused]);
  const [fps, setFps] = useState(60);
  const [p95Ms, setP95Ms] = useState(16.6);
  const [p99Ms, setP99Ms] = useState(16.6);
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const [dojoMountError, setDojoMountError] = useState<string | null>(null);
  const [dojoMountAttempt, setDojoMountAttempt] = useState(0);
  const [dojoLoadoutState, setDojoLoadoutState] = useState<DojoLoadoutUiState>({ loading: false, error: null });
  const [showHitboxes, setShowHitboxes] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [townArrival,setTownArrival]=useState<TownArrival>('map');
  const townVisit=useRef<TownVisit | null>(null);
  const arriveAt = (location:TownArrival) => {
    townVisit.current=null;
    setTownArrival(location);
  };
  const recordLesson=()=>{
    if (closeCoordinator.isClosing()) return false;
    const lesson=dojoSim.mentor;
    if(!lesson?.passed || lesson.review || profile.worldMilestones.includes('trial_'+lesson.job))return true;
    const candidate=structuredClone(profile);
    if(!verifyLesson(candidate,lesson))return false;
    const out=saveManager.saveProfile(candidate);
    if(!out.ok){setSaveNotice(out.error??'试炼进度保存失败，请重试。');return false;}
    Object.assign(profile,candidate);
    return true;
  };

  useEffect(() => {
    if (mode !== 'dojo') return;
    const el = dojoHostRef.current;
    if (!el) return;
    let cancelled = false;
    setDojoMountError(null);
    setDojoLoadoutState({ loading: false, error: null });

    dojoSim.configureCommands(profile.commandBindings);
    dojoSim.setLockedManualSkills(dojoSim.resolveManualLockPreferences(options.lockedManualSkills ?? []));
    const vp = new DojoGameViewport(
      dojoSim,
      {
        onLoadoutState: (st) => {
          if (!cancelled) setDojoLoadoutState(st);
        },
        onUiSync: (curFps, curP95, gp, curP99) => {
          if (curP99 !== undefined) lastReading.current = {fps:curFps,p95Ms:curP95,p99Ms:curP99};
          setFps(curFps);
          setP95Ms(curP95);
          if (curP99 !== undefined) setP99Ms(curP99);
          setGamepadConnected(gp);
          if(dojoSim.mentor?.passed && !saveManager.saving && !closeCoordinator.isClosing())recordLesson();
          const activeDrill=dojoSim.drill?.entry;
          if (activeDrill && dojoSim.drill?.completed && !closeCoordinator.isClosing()) {
            if (markCurriculumDrillVerified(profile, activeDrill.id)) {
              const result=saveManager.saveProfile(profile);
              if (!result.ok) {
                setSaveNotice('实练记录暂未保存。' + result.error);
                return;
              }
              showToast(
                `★ 修炼场实练达标：课题 #${activeDrill.index}【${activeDrill.profession}】已认证，回城可领结业奖！`
              );
            }
          }
          setUiRevision((v) => v + 1);
        },
      },
      account.keybindings,
      undefined,
      audioMixer,
      { label: 'dojo' }
    );
    vp.showHitboxes = showHitboxes;
    vp.setOptions(options);
    vp.setExternalFreeze(closing);
    dojoVpRef.current = vp;
    void vp.mount(el).catch((err: unknown) => {
      if (cancelled) return;
      setDojoMountError(err instanceof Error ? err.message : String(err));
    });

    return () => {
      cancelled = true;
      vp.destroy();
      dojoVpRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, dojoSim, dojoMountAttempt]);

  useEffect(() => {
    if (dojoVpRef.current) {
      dojoVpRef.current.setKeybindings(account.keybindings);
    }
  }, [account.keybindings]);

  useEffect(() => {
    dojoVpRef.current?.setExternalFreeze(closing);
  }, [closing]);

  // V35/V36: keep single-skill manual-command locks synchronized across Dojo & Dungeon engines
  // P0-2: Never overwrite frozen V36 Arena, Replay, or resumed room-checkpoint locks when account options change!
  useEffect(() => {
    const locked = options.lockedManualSkills ?? [];
    dojoSim.setLockedManualSkills(dojoSim.resolveManualLockPreferences(locked));
    if (activeDungeonEngine && !activeDungeonEngine.hasFrozenManualLocks) {
      activeDungeonEngine.setLockedManualSkills(activeDungeonEngine.resolveManualLockPreferences(locked));
    }
  }, [dojoSim, dojoSim.classPack, activeDungeonEngine, options.lockedManualSkills]);

  // V35 Dojo hotkey [6]: trigger World Toy cleanse test directly
  useEffect(() => {
    if (mode !== 'dojo') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.code !== 'Digit6' || Object.values(account.keybindings).includes(e.code)) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (dojoSim.paused || closing) return;
      const res = dojoSim.useWorldToy();
      if (res.used) {
        showToast(`${caption("✦ 净化铃生效：已清除 ")}${res.cleansedCount} 项异常并获得 10s 全异常免疫（余 ${res.remainingStock}）`);
      } else if (res.blockedReason === 'on_cooldown') {
        showToast(caption("净化铃冷却中"));
      } else if (res.blockedReason === 'no_stock') {
        showToast(caption("净化铃库存不足"));
      }
      setUiRevision((v) => v + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, dojoSim, closing, account.keybindings]);

  useEffect(() => {
    if (!storageReady) return;
    if (
      mode === 'dungeon' ||
      mode === 'lorien-practice' ||
      mode === 'thunder-practice' ||
      mode === 'kick-practice' ||
      mode === 'field-practice' ||
      mode === 'weapon-recognition'
    ) {
      return;
    }
    const inCombatView = mode === 'dojo';
    musicDirector.syncScene({
      inCombatView,
      roomType: inCombatView ? 'combat' : null,
      suspended: closing || windowSuspended || (mode === 'dojo' && dojoSim.paused),
    });
  }, [storageReady, mode, closing, windowSuspended, dojoSim.paused, musicDirector]);

  const showToast = (msg?: string) => {
    if (!msg) return;
    saveManager.afterCommit(() => {
      setToast(msg);
      setTimeout(() => setToast(cur => cur === msg ? null : cur), 3600);
    });
  };

  // Town actions mutate the in-memory view before saving. On a rejected primary
  // restore the durable pair instead of allowing an uncommitted upgrade into play.
  const restoreAfterFailedEdit = (error?:string) => {
    const stored=saveManager.loadProfile(profile.characterId).data;
    const roster=saveManager.loadAccount().data;
    if (stored) {
      setProfile(stored);
      setCheckpoint(saveManager.loadRoomCheckpoint(stored.characterId).data);
    }
    if(roster)setAccount(roster);
    setSaveNotice('保存失败，请检查可用空间。' + (error??''));
  };

  const persistProfileAndRefresh = (msg?: string, actionSound?: ActionSoundEvent) => {
    if (closeCoordinator.isClosing()) return;
    const res = saveManager.saveProfile(profile);
    if (!res.ok) {
      restoreAfterFailedEdit(res.error);
      return;
    }
    if (refreshSummary(account,profile)) {
      const summary = saveManager.saveAccount(account);
      if (!summary.ok) setSaveNotice('角色已保存，列表更新失败。' + summary.error);
    }
    if (actionSound) {
      saveManager.afterCommit(() => {
        actionSounds.play(actionSound);
      });
    }
    setUiRevision(v => v + 1);
    showToast(msg);
  };

  const saveOptions = (settings:PlayOptions, keybindings = account.keybindings) => {
    if (closeCoordinator.isClosing() || saveManager.saving) return false;
    const normalized = normalizePlayOptions(settings);
    const next={...account,playOptions:normalized,keybindings};
    // Never write a roster pointing at a character that has not been created.
    if (!firstCharacter) {
      const result=saveManager.saveAccount(next);
      if (!result.ok) {showToast('偏好保存失败。'+result.error);return false;}
    }
    setAccount(next);
    audioMixer.applyOptions(normalized);
    dojoVpRef.current?.setOptions(normalized);
    if (!firstCharacter && !activeDungeonEngine) showToast('已应用战斗偏好');
    return true;
  };

  const practiceRoom=(dungeon:DungeonDefinition,difficulty:DungeonDifficulty,coord?:string) => {
    const room=dungeon.rooms.find(r=>r.coord===coord) ?? dungeon.rooms.find(r=>r.type==='boss');
    if (!room) return;
    const p=structuredClone(profile);
    p.activeRun=null;
    p.activeAntonRaid=null;
    p.materials.colorlessCubes=999;
    const ctx = buildAccountCombatProjection({
      account,
      activeProfile: p,
      loadAltProfile: (cid) => saveManager.loadProfile(cid).data,
      cloneProfiles: true,
    });
    const engine=new DungeonRunEngine({coreData,m1Data,profile:p,seed:80523,difficulty,practice:true,
      dungeon:{...dungeon,rooms:[{...room,doors:[]}]},
      chargeCrystalContract:false,
      clubFourStatBonus:ctx.clubFourStatBonus,
      dispatchedCharacterIds:ctx.dispatchedCharacterIds,
      companionRosterSlots:ctx.companionRosterSlots,
      accountRosterById:ctx.accountRosterById});
    engine.waitingForPracticeInput=true;
    setPracticeCoord(room.coord);
    setActiveDungeonEngine(engine);
    setMode('field-practice');
  };

  const handleStartDungeon = (
    dungeon: DungeonDefinition,
    difficulty: DungeonDifficulty,
    hellMode = false,
    hellTier: HellTier = 'crimson'
  ) => {
    const tickets=HELL_RULES[hellTier].tickets;
    let actualHell = false;
    let isFreeRift = false;
    if (hellMode) {
      if ((profile.hellRiftGauge ?? 0) >= 100) {
        actualHell = true;
        isFreeRift = true;
      } else if (profile.materials.hellInvitations >= tickets) {
        profile.materials.hellInvitations -= tickets;
        actualHell = true;
      } else {
        showToast('邀请函不足，需 '+tickets+' 张，或积满 100% 裂隙免费出征。');
        return;
      }
    }
    const ctx = buildAccountCombatProjection({
      account,
      activeProfile: profile,
      loadAltProfile: (cid) => saveManager.loadProfile(cid).data,
    });
    // The entrance checkpoint already persists preferences and the crystal debit.
    // Keep the same live profile that the engine will receive the settlement on.
    profile.expeditionDifficulty=difficulty;
    profile.lastExpedition={stageId:dungeon.id,replay:profile.clearedDungeons.includes(dungeon.id)};
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon,
      difficulty,
      saveManager,
      seed: (Date.now() & 0xffffff) || 2026,
      hellMode: actualHell,hellTier,
      isFreeHellRift: isFreeRift,
      chargeCrystalContract: true,
      clubFourStatBonus: ctx.clubFourStatBonus,
      altExpBonusPct: ctx.altExpBonusPct,
      dispatchedCharacterIds: ctx.dispatchedCharacterIds,
      companionRosterSlots: ctx.companionRosterSlots,
      accountRosterById: ctx.accountRosterById,
    });
    if (engine.frozenContract.disabledReason) {
      showToast(`⚠ ${engine.frozenContract.disabledReason}`);
    }
    setActiveDungeonEngine(engine);
    setCheckpoint(engine.buildRoomSnapshot());
    setMode('dungeon');
  };

  const startLorienPractice = () => {
    const dungeon = m1Data.dungeonById.lorien_1;
    const entry = dungeon.rooms[0];
    setActiveDungeonEngine(new DungeonRunEngine({
      coreData, m1Data, profile: createStarterProfile(m1Data.gearPool,profile.jobId),
      dungeon: { ...dungeon, rooms: [{ ...entry, doors: [] }] },
      difficulty: 'king', seed: 19,practice:true,
    }));
    setMode('lorien-practice');
  };

  const startThunderPractice = () => {
    const dungeon = m1Data.dungeonById.gf_thunderland;
    const bossRoom = dungeon.rooms.find(room => room.type === 'boss')!;
    const trainee = createStarterProfile(m1Data.gearPool,profile.jobId);
    trainee.level = 9;
    const engine = new DungeonRunEngine({
      coreData, m1Data, profile:trainee, difficulty:'normal', seed:4319,practice:true,
      dungeon:{...dungeon, rooms:[{...bossRoom, doors:[], spawns:[dungeon.bossId+':1']}]},
    });
    engine.player.x = engine.enemies[0].x - 195;
    engine.player.y = engine.enemies[0].y;
    setActiveDungeonEngine(engine);
    setMode('thunder-practice');
  };

  const startKickPractice = () => {
    setActiveDungeonEngine(createKickPractice(coreData, m1Data));
    setMode('kick-practice');
  };

  const handleStartDeathTower = (startFloor: number) => {
    const floorDungeon = buildDeathTowerFloorDungeon(startFloor);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon: floorDungeon,
      difficulty: challengeDifficulty('death', startFloor),
      saveManager,
      seed: (Date.now() & 0xffffff) || 2026,
      isDeathTower: true,
      towerFloor: startFloor,
      towerCubes: startFloor === 1 ? 0 : Math.min(20, (startFloor - 1) * 2),
    });
    setActiveDungeonEngine(engine);
    setMode('dungeon');
  };

  const handleAdvanceDeathTower = (nextFloor: number, blessingId: DeathTowerBlessing['id']) => {
    const prev = activeDungeonEngine;
    const floorDungeon = buildDeathTowerFloorDungeon(nextFloor);
    const nextEngine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon: floorDungeon,
      difficulty: challengeDifficulty('death', nextFloor),
      saveManager,
      seed: (Date.now() & 0xffffff) || 2026 + nextFloor,
      isDeathTower: true,
      towerFloor: nextFloor,
      towerCubes: prev ? prev.towerCubes : 4,
      towerCarry: prev ? {player:prev.player,blessing:blessingId} : undefined,
    });
    setActiveDungeonEngine(nextEngine);
    setUiRevision((v) => v + 1);
  };

  const handleStartDespairTower = (floor: number) => {
    const floorDungeon = buildDespairTowerFloorDungeon(floor);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon: floorDungeon,
      difficulty: challengeDifficulty('despair', floor),
      saveManager,
      seed: (Date.now() & 0xffffff) || 2026 + floor,
      isDespairTower: true,
      despairFloor: floor,
    });
    setActiveDungeonEngine(engine);
    setMode('dungeon');
  };

  const handleStartIllusionTower = (floor: number) => {
    const floorDungeon = buildIllusionTowerFloorDungeon(floor);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon: floorDungeon,
      difficulty: challengeDifficulty('illusion', floor),
      saveManager,
      seed: (Date.now() & 0xffffff) || 3026 + floor,
      isIllusionTower: true,
      illusionFloor: floor,
    });
    setActiveDungeonEngine(engine);
    setMode('dungeon');
  };

  const handleStartTrueAwakeningTrial = () => {
    const cid = profile.jobId === 'slayer_novice' ? 'weapon_master' : profile.jobId;
    const trialDungeon = buildTrueAwakeningTrialDungeon(cid);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon: trialDungeon,
      difficulty: 'king',
      saveManager,
      seed: (Date.now() & 0xffffff) || 8585,
      isTrueAwakeningTrial: true,
    });
    setActiveDungeonEngine(engine);
    setMode('dungeon');
  };

  const handleWorkshopUpgrade = (branch:WorkshopBranch, level:number, name:string) => {
    if (saveManager.saving) return;
    const result = saveManager.upgradeWorkshop(profile, account, branch, level);
    if (!result.ok) {
      restoreAfterFailedEdit(result.error);
      return;
    }
    saveManager.afterCommit(() => {
      setAccount({...account});
      setUiRevision(v=>v+1);
      setSaveNotice(result.warning ?? null);
      showToast(name + '已升至 Lv.' + (level+1) + '，全角色生效');
    });
  };

  const handlePersistAccount = (msg?: string) => {
    const updated = saveManager.saveAccount(account);
    if (!updated.ok) {
      restoreAfterFailedEdit(updated.error);
      return;
    }
    setAccount({ ...account });
    showToast(msg);
  };

  /** C01 (P0): Two-phase crash-safe idempotent dispatch receipt claim (character materials+credential first, then account ack). */
  const handleClaimDispatchReceipts = () => {
    if (saveManager.saving || closeCoordinator.isClosing()) return;
    const res = saveManager.claimPendingDispatchReceipts(profile, account);
    if (!res.ok) {
      restoreAfterFailedEdit(res.error);
      return;
    }
    setProfile({ ...profile });
    setAccount({ ...account });
    setUiRevision((v) => v + 1);
    if (res.accountAckPending) {
      setSaveNotice(res.warning ?? '派遣物资已保存至角色，账号回执待确认（重启或重试不会重复发放）。');
      showToast(res.warning ?? '派遣物资已保存至角色，账号回执待确认。');
    } else {
      setSaveNotice(null);
      if (res.grantedNowCount > 0) {
        showToast(`🎁 已领取 ${res.grantedNowCount} 份冒险团派遣物资！`);
      } else if (res.ackedCount > 0) {
        showToast(`✓ 已补确认 ${res.ackedCount} 份已发放派遣物资回执（不重复发放）。`);
      }
    }
  };

  const selectCharacter = (p: PlayerCampaignProfile, a: AccountSaveState) => {
    a.activeCharacterId = p.characterId;
    refreshSummary(a,p);
    const result = saveManager.saveAccount(a);
    if (!result.ok) return showToast('无法保存角色列表。' + result.error);
    saveManager.afterCommit(() => {
      const room = saveManager.loadRoomCheckpoint(p.characterId);
      arriveAt('map');
      setFirstCharacter(false);
      setShowLobby(false);
      setProfile(p);
      setAccount(a);
      setCheckpoint(room.data);
      setSaveNotice(room.notice ?? null);
      showToast(`已切换至「${p.characterName}」`);
    });
  };

  const handleRenameCharacter = (characterId: string, nextName: string) => {
    if (saveManager.saving || closeCoordinator.isClosing()) {
      return { ok: false, error: '当前正在保存，请稍后再试。' };
    }
    const res = saveManager.renameCharacter(characterId, account, nextName);
    if (!res.ok) {
      if (res.summaryOutOfSync && res.profile && res.profile.characterId === profile.characterId) {
        setProfile(res.profile);
      }
      return { ok: false, error: res.error ?? '改名失败。' };
    }
    if (res.account) setAccount(res.account);
    if (res.profile && res.profile.characterId === profile.characterId) {
      setProfile(res.profile);
    }
    showToast(`✓ 已将角色改名为「${res.name}」`);
    return { ok: true };
  };

  const handleStartAlbertChallenge = () => {
    const check = canStartAlbertChallenge(profile);
    if (!check.ok) return showToast(check.reason ?? caption("暂不可发起洛奇试炼。"));
    const dungeon = buildAlbertChallengeDungeon(m1Data);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon,
      difficulty: 'expert',
      saveManager,
      seed: (Date.now() & 0xffffff) || 3535,
      isArenaMatch: false,
      isAlbertChallenge: true,
    });
    setActiveDungeonEngine(engine);
    setMode('dungeon');
  };

  const handleSwitchCharacter = (characterId: string) => {
    // R02: Reconcile current character's pending account events before switching characters!
    if ((profile.pendingAccountEvents?.length ?? 0) > 0) {
      const recon = saveManager.reconcilePendingAccountEvents(profile, account);
      if (recon.warning || recon.error) {
        setSaveNotice(recon.warning ?? recon.error ?? null);
      }
    }
    if ((profile.claimedDispatchReceiptIds?.length ?? 0) > 0) {
      saveManager.reconcileClaimedDispatchReceipts(profile, account);
    }
    const dispGuard = canSwitchToCharacterRespectingDispatch(
      characterId,
      account.clubLedger?.activeDispatch ?? null,
    );
    if (!dispGuard.allowed) {
      return showToast(`⚠ ${dispGuard.reason}`);
    }
    const next = saveManager.loadProfile(characterId).data;
    if (!next) return showToast('读取该角色失败，已保留当前角色。');
    if ((next.pendingAccountEvents?.length ?? 0) > 0) {
      saveManager.reconcilePendingAccountEvents(next, account);
    }
    if ((next.claimedDispatchReceiptIds?.length ?? 0) > 0) {
      saveManager.reconcileClaimedDispatchReceipts(next, account);
    }
    selectCharacter(next, structuredClone(account));
  };

  const handleCreateCharacter = (name:string,job:PlayableJobId) => {
    if(saveManager.saving || closeCoordinator.isClosing())return;
    const nextAccount = structuredClone(account);
    const next=firstCharacter?createStarterProfile(m1Data.gearPool,job):
      createAdditionalCharacterProfile(nextAccount,name,m1Data.gearPool,job);
    if(firstCharacter && name)next.characterName=name;
    const result = saveManager.saveProfile(next);
    if (!result.ok) return showToast('创建失败。' + result.error);
    selectCharacter(next,firstCharacter ? {
      ...createDefaultAccountState(next), playOptions:options, keybindings:account.keybindings,
    } : nextAccount);
  };

  const handleDepositVault = (gearUid: string) => {
    if (closeCoordinator.isClosing()) return;
    const res = saveManager.depositGearToSharedVault(profile, account, gearUid, uniqueVault);
    setAccount({ ...account });
    setUiRevision((v) => v + 1);
    showToast(res.ok ? '✓ 已存入共享金库！' : `⚠ ${res.error}`);
  };

  const handleDepositMissing = async (uids: readonly string[]) => {
    if (closeCoordinator.isClosing()) return;
    const {deposited,skipped,error,remaining} = await closeCoordinator.trackTask(
      saveManager.depositMissingGear(profile,account,uids)
    );
    setAccount({...account});
    setUiRevision(v=>v+1);
    showToast(`已存入 ${deposited} 款` + (skipped ? `，跳过 ${skipped} 件` : '') +
      (error ? `，剩余 ${remaining} 件未处理。\n${error}` : '。'));
  };

  const handleWithdrawVault = (gearUid: string) => {
    if (closeCoordinator.isClosing()) return;
    const res = saveManager.withdrawGearFromSharedVault(profile, account, gearUid);
    setAccount({ ...account });
    setUiRevision((v) => v + 1);
    showToast(res.ok ? '✓ 已从账号共享金库取出至当前角色背包！' : `⚠ ${res.error}`);
  };

  const handleStartAntonRaidZone = (zoneId: AntonZoneId) => {
    const session = antonRaidSession;
    if (!canStartRaid(profile) || !session || !isAntonZoneOpen(session,zoneId).open) {
      return showToast('该攻坚分区尚未开放。');
    }
    session.activeZoneId = zoneId;
    const dungeon = m1Data.dungeonById[zoneId];
    if (!dungeon) return;
    const ctx = buildAccountCombatProjection({
      account,
      activeProfile: profile,
      loadAltProfile: (cid) => saveManager.loadProfile(cid).data,
    });
    // The first zone's checkpoint also includes the raid-wide frozen contract.
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon,
      difficulty: 'king',
      saveManager,
      seed: (Date.now() & 0xffffff) || 8888,
      isAntonRaid: true,
      antonDamageBonusPct: session.nextSortieDamageBonusPct,
      chargeCrystalContract: true,
      alreadyChargedContractRaidId: session.frozenContract?.chargedRaidId ?? null,
      clubFourStatBonus: ctx.clubFourStatBonus,
      dispatchedCharacterIds: ctx.dispatchedCharacterIds,
      companionRosterSlots: ctx.companionRosterSlots,
      accountRosterById: ctx.accountRosterById,
    });
    if (engine.frozenContract.disabledReason) {
      showToast(`⚠ ${engine.frozenContract.disabledReason}`);
    }
    setActiveDungeonEngine(engine);
    setMode('dungeon');
  };

  const handleStartArenaMatch = (tier: number, practice = false) => {
    setActiveBladeMasterSpar(null);
    const arenaDungeon = buildArenaMatchDungeon(tier);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon: arenaDungeon,
      difficulty: challengeDifficulty('arena', tier),
      saveManager,
      seed: (Date.now() & 0xffffff) || 9000 + tier,
      isArenaMatch: true,
      arenaTier: tier,
      arenaPractice: practice,
    });
    engine.waitingForPracticeInput = practice;
    setActiveDungeonEngine(engine);
    setMode(practice ? 'field-practice' : 'dungeon');
  };

  /** R16: Launch a dedicated zero-reward Moonlight Tavern sparring bout against the active seated Blade Master. */
  const handleStartBladeMasterSpar = (master: BladeMasterSeat) => {
    const sparDungeon = buildBladeMasterSparDungeon(master);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      requestedManualLocks: options.lockedManualSkills,
      dungeon: sparDungeon,
      difficulty: 'master',
      saveManager: null,
      seed: (Date.now() & 0xffffff) || 7701,
      isArenaMatch: true,
      arenaTier: 5,
      arenaPractice: true,
    });
    for (const foe of engine.enemies) {
      foe.def = { ...foe.def, name: `白锋剑客 · ${master.name}` };
    }
    engine.waitingForPracticeInput = false;
    setActiveBladeMasterSpar(master);
    setActiveDungeonEngine(engine);
    setMode('field-practice');
    showToast(`${caption("⚔ 弯月酒馆签约切磋：对手【白锋剑客 · ")}${npcName(master)}】（无收益、不改档）`);
  };

  const handleResumeCheckpoint = () => {
    if (!checkpoint) return;
    // P0-05: Reconstruct dynamic Death Tower / Despair Tower / Arena dungeons cleanly (never fail static lookup!)
    let dungeon: DungeonDefinition | undefined = m1Data.dungeonById[checkpoint.dungeonId];
    if (!dungeon) {
      if (checkpoint.mode === 'death_tower' || checkpoint.dungeonId.startsWith('death_tower_f')) {
        const fl = checkpoint.towerFloor ?? Number(checkpoint.dungeonId.replace(/\D+/g, '')) ?? 1;
        dungeon = buildDeathTowerFloorDungeon(Math.max(1, fl));
      } else if (
        checkpoint.mode === 'despair_tower' ||
        checkpoint.dungeonId.startsWith('despair_tower_f')
      ) {
        const fl = checkpoint.despairFloor ?? Number(checkpoint.dungeonId.replace(/\D+/g, '')) ?? 1;
        dungeon = buildDespairTowerFloorDungeon(Math.max(1, fl));
      } else if (
        checkpoint.mode === 'illusion_tower' ||
        checkpoint.dungeonId.startsWith('illusion_tower_f')
      ) {
        const fl = checkpoint.illusionFloor ?? Number(checkpoint.dungeonId.replace(/\D+/g, '')) ?? 1;
        dungeon = buildIllusionTowerFloorDungeon(Math.max(1, fl));
      } else if (
        checkpoint.mode === 'true_awakening_trial' ||
        checkpoint.dungeonId === 'trial_true_awakening_inner_demon'
      ) {
        const cid = profile.jobId === 'slayer_novice' ? 'weapon_master' : profile.jobId;
        dungeon = buildTrueAwakeningTrialDungeon(cid);
      } else if (checkpoint.mode === 'arena' || checkpoint.dungeonId.startsWith('arena_tier_')) {
        const tier = checkpoint.arenaTier ?? Number(checkpoint.dungeonId.replace(/\D+/g, '')) ?? 1;
        dungeon = buildArenaMatchDungeon(Math.max(1, tier));
      }
    }
    if (!dungeon) {showToast('没有找到这扇房门对应的关卡。原记录已保留。');return;}
    try {
      const ctx = buildAccountCombatProjection({
        account,
        activeProfile: profile,
        loadAltProfile: (cid) => saveManager.loadProfile(cid).data,
      });
      const engine = new DungeonRunEngine({
        coreData, m1Data, profile, dungeon, difficulty:checkpoint.difficulty, saveManager,
        resumeSnapshot:checkpoint,
        clubFourStatBonus: checkpoint.frozenClubFourStatBonus ?? ctx.clubFourStatBonus,
        altExpBonusPct: checkpoint.frozenAltExpBonusPct,
        dispatchedCharacterIds: ctx.dispatchedCharacterIds,
        companionRosterSlots: ctx.companionRosterSlots,
        accountRosterById: ctx.accountRosterById,
      });
      setActiveDungeonEngine(engine);
      setMode('dungeon');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '无法继续该房门。');
    }
  };

  const returnToTown = () => {
    if (saveManager.saving) return;
    // Revert any unfinished room's transient HP, consumables and loot together.
    const restored = saveManager.loadProfile(profile.characterId);
    const p = restored.data ?? profile;
    // F10: Albert challenge victory was already atomically persisted inside DungeonRunEngine.commitSpecialVictory;
    // display confirmation toast here on return!
    if (
      activeDungeonEngine &&
      activeDungeonEngine.isAlbertChallenge &&
      activeDungeonEngine.albertChallengeWon &&
      activeDungeonEngine.status === 'cleared'
    ) {
      showToast(caption("✓ 已击败洛奇！偷师资格 (+6%技攻) 已永久生效，可在「技能与转职 → 洛奇偷师」学习借技！"));
    }
    if (refreshSummary(account,p)) {
      const saved = saveManager.saveAccount(account);
      if (!saved.ok) setSaveNotice('角色已保存，列表更新失败。' + saved.error);
    }
    setProfile(p);
    setAccount({...account});
    setCheckpoint(saveManager.loadRoomCheckpoint(p.characterId).data);
    if(mode==='dungeon' && activeDungeonEngine && !activeDungeonEngine.isArenaMatch) {
      const tape=activeDungeonEngine.recentTrial();
      if(tape.frames.length)lastInputs.current={character:p.characterId,job:p.jobId,tape};
    }
    setActiveDungeonEngine(null);
    if (mode === 'dungeon' && activeDungeonEngine) {
      const run = activeDungeonEngine;
      if (run.isTrueAwakeningTrial || run.isAlbertChallenge) {
        arriveAt(run.isAlbertChallenge?'albert':'awakening');
      } else if(run.isDeathTower||run.isDespairTower||run.isIllusionTower) {
        if(townVisit.current?.nav.current.sub!=='tower')arriveAt(run.isDeathTower?'tower':run.isDespairTower?'despair':'illusion');
      } else if(run.isArenaMatch) {
        if(townVisit.current?.nav.current.sub!=='arena')arriveAt('arena');
      } else if(run.isAntonRaid) {
        if(townVisit.current?.nav.current.sub!=='anton')arriveAt('anton');
      } else arriveAt('map');
    }
    setMode('town');
  };

  const handleRedeemPending: RedeemFlip = (flip, {buy:buyBonus,wear,asMaterials:freeAsMaterials}) => {
    if (closeCoordinator.isClosing()) return '正在关闭游戏，待领翻牌会保留。';
    if (saveManager.saving) return '正在保存进度，请稍后重试。';
    // A battle displays the engine's receipt. Town resumes from the loaded character.
    const run = mode === 'dungeon' ? activeDungeonEngine : null;
    const owner = run?.profile ?? profile;
    const pending = owner.pendingSettlement;
    if (owner.characterId !== profile.characterId || !pending ||
        pending.runId !== flip.runId || pending.rewardId !== flip.rewardId ||
        (run && run.runId !== flip.runId)) {
      return run ? '这份翻牌和当前出征不一致。请保留奖励回城，查看待领翻牌。'
        : '待领翻牌已变化，请关闭后重新查看。';
    }
    const result = saveManager.redeemPendingSettlement(owner, buyBonus, wear==='free'||wear==='both', {
      freeAsMaterials, equipBonus:wear==='gold'||wear==='both',
      world: m1Data,
      account,
      clearedRoomCoords: run ? Array.from(run.clearedRoomCoords) : undefined,
    });
    if (!result.redeemedNow) {
      if (result.alreadyRedeemed) {
        saveManager.afterCommit(() => {
          returnToTown();
          showToast('这份通关奖励已领取，不会重复发放。');
        });
        return;
      }
      return result.error ? '领取失败，请重试。' + result.error : '未找到这份奖励，请返回城镇查看待领翻牌。';
    }
    if (result.accountSyncPending) {
      setSaveNotice(result.accountSyncWarning ?? result.error ?? '账号冒险团与派遣入账待同步，将在下次保存或重启时自动补偿。');
    }
    setAccount({ ...account });
    void closeCoordinator.trackTask(new Promise<void>((resolve) => {
      saveManager.afterCommit(() => {
        try {
          actionSounds.play({ kind: 'reward_claim', paidGoldCard: buyBonus });
          const report = pending.raidId && owner.activeAntonRaid?.raidId === pending.raidId
            ? owner.activeAntonRaid.aiLog[0] : '';
          returnToTown();
          const fragments=pending.interdimensionalFragmentsGain;
          const receipt=fragments?caption("裂隙碎片 +")+fragments+' · 现有 '+owner.materials.interdimensionalFragments+' · 可兑换勇者套':
            (pending.ancientMaterialGain || pending.antonSoulFragmentsGain) ? rewardLines(pending)[0] : '';
          const asMaterials=freeAsMaterials && !result.receivedGear.some(g=>g.uid===pending.freeCardGear.uid);
          const wearNote=result.wornGear?.map(g=>'已穿戴「'+gearLabel(g.name)+'」'+(g.previous?'，原「'+gearLabel(g.previous)+'」已放回行囊':'')).join(' · ');
          const stored=result.receivedGear.length-(result.wornGear?.length??0);
          const loot=[asMaterials?'免费牌已兑换材料':'',wearNote,stored?'收入行囊 '+stored+' 件装备':''].filter(Boolean).join(' · ');
          showToast([receipt,loot||'奖励已领取',result.levelsGained?'升至 Lv.'+owner.level:'',report].filter(Boolean).join('　'));
        } finally {
          resolve();
        }
      });
    }));
  };

  const handleRedeemQueuedReward = (rewardId: string) => {
    if (closeCoordinator.isClosing()) return;
    const out = saveManager.redeemPendingReward(profile, rewardId, false);
    if (out.error) {
      showToast(`⚠ 补领写入失败（可重试）：${out.error}`);
      return;
    }
    setUiRevision((v) => v + 1);
    if (out.redeemedNow) {
      saveManager.afterCommit(() => {
        actionSounds.play({ kind: 'reward_claim', paidGoldCard: false });
      });
      showToast(`已补领战利品 · 装备 ${out.receivedGear.length} 件`);
    }
  };

  if (readError) return <div className="save-blocker"><div className="pause-card">
    <h2>暂时无法读取存档</h2><p>{readError}</p>
    <button className="tide-btn primary" onClick={() => setBootAttempt(v=>v+1)}>重新读取</button>
  </div></div>;

  if (!storageReady) {
    return (
      <div className="town-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="section-card" style={{ maxWidth: 420, textAlign: 'center', padding: 24 }}>
          <h2 style={{ color: '#f4d68c', marginTop: 0 }}>正在载入冒险进度…</h2>
          <p style={{ color: '#bfb4a2', fontSize: 13 }}>
            正在读取角色、背包和上次出征的房门。
          </p>
        </div>
      </div>
    );
  }

  const openSettings = () => setSettingsPage('general');
  const replays = profile.arenaReplays ?? [];
  const verified = replayVerifyByChar[profile.characterId];
  const renderGlobalOverlays = (includeToast = true) => (
    <>
      {settingsPage && <PlaySettings
        initialSection={settingsPage} value={options} keybindings={account.keybindings} controller={controller}
        firstCharacter={firstCharacter} onApply={saveOptions} cancel={() => setSettingsPage(undefined)}
        displayMode={displayMode} isNativeDesktop={windowCtrl.isNativeDesktop}
        onChangeDisplayMode={async nextMode => {
          const res = await windowCtrl.setMode(nextMode);
          setDisplayMode(res.mode);
          return res.ok ? '显示模式已切换' : '窗口切换失败　' + (res.error ?? '请重试');
        }}
        onOpenSavesDir={async () => {
          const res = await windowCtrl.openSavesDir();
          return res.ok ? '已打开存档目录' : '无法打开存档目录　' + (res.error ?? '请重试');
        }}
        diagnosticsSummary={{
          version: APP_VERSION_TAG,
          rules: activeDungeonEngine?.weaponRules ?? CURRENT_WEAPON_RULES,
          replayCount: replays.length,
          lastReplayStatus: verified && replays.some(r => r.id === verified.recordId) ? verified.statusLabel : '未校验',
          ...lastReading.current,
        }}
      />}
      <VirtualKeyboardModal
        open={Boolean(vkbReq)}
        title={vkbReq?.title ?? ''}
        initialValue={vkbReq?.initialValue ?? ''}
        maxLength={vkbReq?.maxLength ?? 16}
        onCancel={() => {
          const backEl = vkbReq?.returnFocusEl;
          setVkbReq(null);
          if (backEl) window.requestAnimationFrame(() => backEl.focus({ preventScroll: true }));
        }}
        onConfirm={(val) => {
          const req = vkbReq;
          setVkbReq(null);
          req?.onSubmit(val);
          if (req?.returnFocusEl) window.requestAnimationFrame(() => req.returnFocusEl?.focus({ preventScroll: true }));
        }}
      />
      {includeToast && toast && <div className="global-toast">{toast}</div>}
    </>
  );

  const withIcons = (view: React.ReactNode) => (
    <SimplifiedSkillIcons.Provider value={options.simplifiedEffects}>
      <GearBook key={mode+profile.characterId} profile={profile} world={m1Data} core={coreData} vault={account.sharedVault}>{view}</GearBook>
    </SimplifiedSkillIcons.Provider>
  );
  if(firstCharacter)return withIcons(<>
    <main className="town-shell first-adventure"
      style={{'--departure':'url("'+sceneURL('town-elvengard')+'")'} as React.CSSProperties}>
      <section className="first-page">
        <header><h1>选择你的职业</h1><span>{APP_DISPLAY_TITLE} · 首次出发</span>
          <SettingsButton open={openSettings}/>
        </header>
        <CharacterChoice mode="first" core={coreData} world={m1Data} displayTitleMode={options.displayTitleMode} onChoose={handleCreateCharacter}/>
        {toast && <div role="alert">{toast}</div>}
      </section>
    </main>
    {renderGlobalOverlays(false)}
  </>);

  if (mode === 'local-duel') {
    const initJob: ClassId = profile.jobId === 'slayer_novice' ? 'weapon_master' : profile.jobId;
    return (
      <>
        <LocalDuelView
          coreData={coreData}
          initialP1JobId={initJob}
          simplifiedEffects={options.simplifiedEffects}
          onExitToTown={() => setMode('town')}
        />
        {renderGlobalOverlays()}
      </>
    );
  }

  if (showLobby && mode === 'town') {
    return withIcons(
      <>
        <CharacterLobby
          account={account}
          activeProfile={profile}
          activeCheckpoint={checkpoint}
          onOpenSettings={openSettings}
          coreData={coreData}
          m1Data={m1Data}
          saveNotice={saveNotice}
          onEnterTown={() => setShowLobby(false)}
          inspectHero={id=>{
            const saved=saveManager.loadProfile(id).data;
            const room=saveManager.loadRoomCheckpoint(id).data;
            return {pending:saved?.pendingSettlement?savedStageName(saved.pendingSettlement):undefined,room:room?savedStageName(room):undefined};
          }}
          manageDispatch={()=>{arriveAt('dispatch');setShowLobby(false);}}
          viewReward={()=>{arriveAt('reward');setShowLobby(false);}}
          onResumeCheckpoint={() => {
            setShowLobby(false);
            handleResumeCheckpoint();
          }}
          onSwitchCharacter={handleSwitchCharacter}
          onCreateCharacter={handleCreateCharacter}
          onRenameCharacter={handleRenameCharacter}
          onOpenVkb={(opts) => setVkbReq(opts)}
        />
        {renderGlobalOverlays()}
      </>
    );
  }

  if ((mode === 'dungeon' || mode === 'lorien-practice' || mode === 'thunder-practice' || mode === 'kick-practice' || mode === 'field-practice') && activeDungeonEngine) {
    return withIcons(
      <>
      <DungeonRunView
        engine={activeDungeonEngine}
        settings={options}
        controller={controller}
        onOpenSettings={setSettingsPage}
        onReading={reading => {lastReading.current = reading;}}
        windowSuspended={windowSuspended}
        onPractice={mode!=='dungeon' ? undefined : activeDungeonEngine.isArenaMatch
          ? ()=>handleStartArenaMatch(activeDungeonEngine.arenaTier,true)
          : ()=>practiceRoom(activeDungeonEngine.dungeon,activeDungeonEngine.difficulty,activeDungeonEngine.currentRoomCoord)}
        practice={activeDungeonEngine.isArenaPractice ? (
          activeBladeMasterSpar
            ? {
                name: stageName(activeDungeonEngine.dungeon),
                badge: `酒馆切磋 · ${npcName(activeBladeMasterSpar)} · 无收益`,
                repeat: () => handleStartBladeMasterSpar(activeBladeMasterSpar),
              }
            : {
                name:stageName(activeDungeonEngine.dungeon), badge:'助航练习 · 不计胜场',
                repeat:()=>handleStartArenaMatch(activeDungeonEngine.arenaTier,true),
              }
        ) : mode==='field-practice' ?
          {name:stageName(activeDungeonEngine.dungeon),badge:'原装练习 · 不计进度与掉落',
            repeat:()=>practiceRoom(activeDungeonEngine.dungeon,activeDungeonEngine.difficulty,practiceCoord)}
          : mode === 'lorien-practice' ? {name:'炭窑林道', badge:'试武 · 王者', repeat:startLorienPractice}
          : mode === 'thunder-practice' ? {name:'雷鸣试招', badge:'试招 · 普通', repeat:startThunderPractice}
          : mode === 'kick-practice' ? {kick:true,name:'强踢聚敌', badge:'轻型十夫长 · 重型牛头护卫', repeat:startKickPractice} : undefined}
        keybindings={account.keybindings}
        onReturnToTown={returnToTown}
        onReviewReplay={()=>{if(!saveManager.saving){returnToTown();arriveAt('replay');}}}
        onRedeemClearAndExit={handleRedeemPending}
        onAdvanceTowerFloor={handleAdvanceDeathTower}
        onAdvanceDespairFloor={handleStartDespairTower}
        onAdvanceIllusionFloor={handleStartIllusionTower}
      />
      {renderGlobalOverlays(false)}
      {toast && <div className="global-toast combat-toast">{toast}</div>}
      </>
    );
  }

  if (mode === 'studio') {
    return withIcons(
      <>
        <HitboxStudioView
          coreData={coreData}
          storage={platformStorage.adapter}
          canonicalBackup={canonicalBackupRef.current}
          studioOverrides={studioOverrides}
          initialClassId={studioInitClass} fromDojo={fromDojo}
          onOverridesChanged={(next, msg) => {
            setStudioOverrides(next);
            showToast(msg);
          }}
          onHotApplyAndTestInDojo={(cid) => {
            dojoSim.switchClass(cid);
            setShowHitboxes(true);
            setMode('dojo');
            showToast(`⚡ 已热应用自定义帧盒并在修炼场切换至【${caption(coreData.classPacks[cid].classNameCn)}】！`);
          }}
          onReturnToTown={() => setMode(fromDojo?'dojo':'town')}
        />
        {toast && <div className="global-toast">{toast}</div>}
      </>
    );
  }

  if (mode === 'weapon-recognition') return <WeaponRecognition data={coreData} world={m1Data}
    keys={account.keybindings} settings={options} exit={()=>setMode('dojo')} />;
  if (mode === 'dojo') {
    const resumeDojo = () => {
      setDojoPanelFocus(false);
      if (dojoVpRef.current) dojoVpRef.current.resumeFromPause();
      else dojoSim.setPaused(false,null);
      setUiRevision(v => v+1);
    };
    return withIcons(
      <main className="dojo-shell">
        <section className="stage-wrap training-stage" data-compact={!!options.compactHud}>
          <div ref={dojoHostRef} className="pixi-host" />

          <CombatHud
            sim={dojoSim}
            telemetry={options.telemetry}
            onPause={() => {
              dojoSim.setPaused(true, '手动暂停');
              setUiRevision(v=>v+1);
            }}
            fps={fps}
            p95Ms={p95Ms}
            p99Ms={p99Ms}
            controller={controller}
            gamepadConnected={gamepadConnected}
            keybindings={account.keybindings}
            displayTitleMode={options.displayTitleMode}
            awakeningState={dojoVpRef.current?.getAwakeningRenderState()}
            onAwakeningArtError={(castKey) => dojoVpRef.current?.markAwakeningArtFailed(castKey)}
            onTriggerSlot={(slotKey) => {
              dojoVpRef.current?.triggerVirtualSkillSlot(slotKey);
              setUiRevision((v) => v + 1);
            }}
          />

          <V35ClassHud
            jobId={dojoSim.player.classId}
            mechanic={dojoSim.getV35ClassMechanicSnapshot()}
            protection={dojoSim.getPlayerProtectionSnapshot()}
            enemyBuildup={dojoSim.getEnemyStatusBuildupSnapshot()}
            showWorldToyButton={true}
            toyKeyInUse={Object.values(account.keybindings).includes('Digit6')}
            displayTitleMode={options.displayTitleMode}
            keyLabel={slot=>battleKey(slot,account.keybindings,controller,dojoSim.weaponRules)}
            placement="dojo"
            onUseWorldToy={() => {
              const res = dojoSim.useWorldToy();
              if (res.used) {
                showToast(`${caption("✦ 净化铃生效：已清除 ")}${res.cleansedCount} 项异常并获得 10s 全异常免疫（余 ${res.remainingStock}）`);
              } else if (res.blockedReason === 'on_cooldown') {
                showToast(caption("净化铃冷却中"));
              } else if (res.blockedReason === 'no_stock') {
                showToast(caption("净化铃库存不足"));
              }
              setUiRevision((v) => v + 1);
            }}
          />

          <FrameTimeline
            timeline={dojoSim.getFrameTimeline()}
            history={dojoSim.inputParser.history}
            keys={account.keybindings}
            controller={controller}
            visible={showTimeline}
          />

          {dojoMountError && (
            <div className="pause-modal">
              <div className="pause-card" style={{ maxWidth: 460 }}>
                <h2 style={{ color: '#ff5c70' }}>⚠ 修炼场渲染画布初始化失败</h2>
                <p style={{ color: '#e6d8c3', fontSize: 13 }}>{dojoMountError}</p>
                <div className="btn-row" style={{ justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="tide-btn primary"
                    onClick={() => setDojoMountAttempt((n) => n + 1)}
                  >
                    🔄 重试初始化渲染器
                  </button>
                  <button type="button" className="tide-btn" onClick={() => setMode('town')}>
                    返回城镇
                  </button>
                </div>
              </div>
            </div>
          )}

        </section>
        {!dojoMountError && dojoSim.paused && !dojoPanelFocus && (
          <MenuLayer name="pause" title="修炼场已暂停" onClose={resumeDojo}>
            <section className="pause-card menu-window dojo-pause">
              <div className="menu-title"><MenuIcon name="pause"/><h2>修炼场已暂停</h2>
                <span>{dojoSim.pauseReason === 'dojo-panel' ? '修炼面板' : dojoSim.pauseReason}</span>
              </div>
              <div className="dojo-snapshot">
                <strong>{caption(dojoSim.classPack.classNameCn)}　·　{gearName(dojoSim.weapon)}</strong>
                <span>累计伤害 <b>{dojoSim.dpsMetrics.totalDamage.toLocaleString()}</b></span>
                <span>每秒伤害 <b>{dojoSim.dpsMetrics.dps.toLocaleString()}</b></span>
                <span>命中 <b>{dojoSim.dpsMetrics.hitCount}</b></span>
              </div>
              <div className="dojo-pause-actions">
                  <button data-gamepad-back data-default-focus type="button" className="tide-btn primary" onClick={resumeDojo}>
                    恢复战斗 (Esc / Start)
                  </button>
                  <SettingsButton open={openSettings}/>
                  <button
                    type="button"
                    className="tide-btn active"
                    onClick={() => {
                      setDojoPanelFocus(true);
                      dojoSim.setPaused(true, 'dojo-panel');
                      setUiRevision((v) => v + 1);
                    }}
                  >
                    切换到右侧修炼面板
                  </button>
                  <button
                    type="button"
                    className="tide-btn"
                    onClick={() => {
                      setDojoPanelFocus(false);
                      dojoSim.setPaused(false, null);
                      if (dojoSim.mentor) {
                        if (!recordLesson()) {
                          showToast('试炼进度未保存，请重试。');
                          return;
                        }
                        arriveAt('job');
                        saveManager.afterCommit(() => {
                          dojoSim.mentor = undefined;
                          setMode('town');
                        });
                      } else {
                        if (dojoSim.drill) arriveAt('curriculum');
                        setMode('town');
                      }
                    }}
                  >
                    返回城镇
                  </button>
              </div>
            </section>
          </MenuLayer>
        )}

        <React.Suspense fallback={<aside className="dojo-sidebar">正在载入修炼场工具…</aside>}>
          <DojoControlPanel
            controller={controller}
            sim={dojoSim}
            keybindings={account.keybindings}
            displayTitleMode={options.displayTitleMode}
            showHitboxes={showHitboxes}
            showTimeline={showTimeline}
            muted={options.mute}
            panelGamepadActive={dojoPanelFocus && dojoSim.paused}
            onReturnToCanvas={resumeDojo}
            onToggleHitboxes={() => {
              const next = !showHitboxes;
              setShowHitboxes(next);
              if (dojoVpRef.current) dojoVpRef.current.showHitboxes = next;
            }}
            onToggleTimeline={() => setShowTimeline((v) => !v)}
            onToggleMute={() => saveOptions({...options, mute: !options.mute})}
            onForceRefresh={() => setUiRevision((v) => v + 1)}
            onReturnToTown={() => {
              setDojoPanelFocus(false);
              if(dojoSim.mentor){
                if(saveManager.saving){
                  saveManager.afterCommit(()=>{arriveAt('job');dojoSim.mentor=undefined;setMode('town');});
                  return;
                }
                if(!recordLesson()){showToast('试炼进度未保存，请重试。');return;}
                arriveAt('job');
                saveManager.afterCommit(()=>{dojoSim.mentor=undefined;setMode('town');});
              }else{if (dojoSim.drill) arriveAt('curriculum');setMode('town');}
            }}
            onOpenStudio={(cid) => {
              setDojoPanelFocus(false);
              setFromDojo(true);
              setStudioInitClass(cid);
              setMode('studio');
            }}
            onKickPractice={startKickPractice}
            onRecognition={()=>setMode('weapon-recognition')}
            onCast={(slot)=>dojoVpRef.current?.triggerVirtualSkillSlot(slot)}
            onPrepareLoadout={(overrides, commit) => void dojoVpRef.current?.prepareLoadout(overrides, commit)}
            loadoutState={dojoLoadoutState}
            onRetryLoadout={() => void dojoVpRef.current?.retryLoadoutSwitch()}
            lockedManualSkills={options.lockedManualSkills}
            onToggleManualLock={(skillId) => {
              saveOptions({
                ...options,
                lockedManualSkills: toggleLockedManualSkill(options.lockedManualSkills, skillId),
              });
            }}
            onUseWorldToy={() => {
              const res = dojoSim.useWorldToy();
              if (res.used) {
                showToast(`${caption("✦ 净化铃生效：已清除 ")}${res.cleansedCount} 项异常并获得 10s 全异常免疫（余 ${res.remainingStock}）`);
              } else if (res.blockedReason === 'on_cooldown') {
                showToast(caption("净化铃冷却中"));
              } else if (res.blockedReason === 'no_stock') {
                showToast(caption("净化铃库存不足"));
              }
              setUiRevision((v) => v + 1);
            }}
          />
        </React.Suspense>
        {renderGlobalOverlays()}
      </main>
    );
  }

  return withIcons(
    <>
      <TownHubView
        visit={townVisit}
        arrival={townArrival}
        onStartLesson={job=>{
          if(saveManager.saving || checkpoint)return;
          const open=(review:boolean)=>{
            const sim=new CombatSimulation(coreData,20261209);
            if(startMentor(sim,profile,job,review)){
              setLessonSim(sim);
              setShowTimeline(false);setShowHitboxes(false);
              setMode('dojo');
            }
          };
          if(hasCertificate(profile,job)){open(true);return;}
          const candidate=structuredClone(profile);
          if(!beginLesson(candidate,job))return showToast('请先完成转职前置条件。');
          const saved=saveManager.saveProfile(candidate);
          if(!saved.ok)return showToast(saved.error??'接取失败');
          saveManager.afterCommit(()=>{
            Object.assign(profile,candidate);
            open(false);
          });
        }}
        recentInputs={lastInputs.current?.character===profile.characterId && lastInputs.current.job===profile.jobId
          ? lastInputs.current.tape : undefined}
        controller={controller}
        account={account}
        profile={profile}
        coreData={coreData}
        m1Data={m1Data}
        antonRaidSession={antonRaidSession}
        onUpdateAntonSession={(next) => {
          profile.activeAntonRaid = next;
          if (checkpoint?.raidId && checkpoint.raidId !== next?.raidId) {
            profile.activeRun = null;
            setCheckpoint(null);
          }
          persistProfileAndRefresh();
        }}
        activeRunCheckpoint={checkpoint}
        saveNotice={saveNotice}
        onStartDungeon={handleStartDungeon}
        onPractice={practiceRoom}
        saveSettings={saveOptions}
        onStartDeathTower={handleStartDeathTower}
        onStartDespairTower={handleStartDespairTower}
        onStartIllusionTower={handleStartIllusionTower}
        onStartTrueAwakeningTrial={handleStartTrueAwakeningTrial}
        onStartAntonRaidZone={handleStartAntonRaidZone}
        onStartArenaMatch={handleStartArenaMatch}
        onOpenLocalDuel={() => setMode('local-duel')}
        onResumeCheckpoint={handleResumeCheckpoint}
        onDiscardCheckpoint={() => {
          const saved = saveManager.clearRoomCheckpoint(profile,checkpoint?.runId);
          if (!saved.ok) return showToast('放弃出征失败。' + saved.error);
          setCheckpoint(null);
          setSaveNotice(null);
          showToast('本次出征已结束');
        }}
        onOpenDojo={() => {
          setActiveBladeMasterSpar(null);
          setShowHitboxes(false);
          dojoSim.trainWith(profile,m1Data);
          dojoSim.emptyQuickSlots.clear();
          for(const slot of profile.emptiedQuickSlots??[])dojoSim.emptyQuickSlots.add(slot);
          dojoSim.setPaused(false,null);
          dojoSim.switchClass(profile.jobId==='slayer_novice'?'weapon_master':profile.jobId);
          dojoSim.resetDojo();
          setMode('dojo');
        }}
        onStartBladeMasterSpar={handleStartBladeMasterSpar}
        onLorienPractice={startLorienPractice}
        onThunderPractice={startThunderPractice}
        onOpenStudio={(cid) => {
          setFromDojo(false);
          setStudioInitClass(cid ?? (profile.jobId === 'slayer_novice' ? 'weapon_master' : profile.jobId));
          setMode('studio');
        }}
        onLaunchCurriculumDrill={(entry: BranchCurriculumEntry) => {
          const sim=new CombatSimulation(coreData,20261209);
          sim.startDrill(entry);
          setLessonSim(sim);
          setShowHitboxes(true);
          setMode('dojo');
          showToast(
            `📚 课题 #${entry.index}【${caption(entry.family)} · ${entry.profession} (${entry.drillCategory})】：${entry.objective}`
          );
        }}
        onProfileMutated={persistProfileAndRefresh}
        onCommitProfile={(candidate) => saveManager.saveProfile(candidate)}
        onUpgradeGear={(source,target,done)=>{
          if (closeCoordinator.isClosing() || saveManager.saving) return done('请稍候，正在保存进度。');
          const prepared=prepareGearUpgrade(profile,source,target,m1Data.gearPool,m1Data.cardById);
          if(!prepared.ok)return done(prepared.reason);
          const saved=saveManager.saveProfile(prepared.candidate);
          if(!saved.ok)return done(saved.error??'升阶未保存，原件与材料已保留。');
          saveManager.afterCommit(()=>{
            Object.assign(profile,prepared.candidate);
            setUiRevision(v=>v+1);
            done(undefined,prepared.upgraded);
            showToast('已完成打造 · '+gearLabel(prepared.upgraded));
          });
        }}
        onAccountMutated={handlePersistAccount}
        onClaimDispatchReceipts={handleClaimDispatchReceipts}
        loadCharacterProfile={(cid) => saveManager.loadProfile(cid).data}
        onUpgradeWorkshop={handleWorkshopUpgrade}
        onSwitchCharacter={handleSwitchCharacter}
        onCreateCharacter={handleCreateCharacter}
        uniqueVault={uniqueVault} setUniqueVault={setUniqueVault}
        onDepositMissing={handleDepositMissing}
        onDepositVault={handleDepositVault}
        onWithdrawVault={handleWithdrawVault}
        onRedeemPending={handleRedeemPending}
        onRedeemQueuedReward={handleRedeemQueuedReward}
        onOpenLobby={() => setShowLobby(true)}
        onStartAlbertChallenge={handleStartAlbertChallenge}
        onOpenSettings={setSettingsPage}
        onReplayVerified={(recordId, statusLabel) => {
          setReplayVerifyByChar((prev) => ({
            ...prev,
            [profile.characterId]: { recordId, statusLabel },
          }));
        }}
      />
      {renderGlobalOverlays()}
    </>
  );
};
