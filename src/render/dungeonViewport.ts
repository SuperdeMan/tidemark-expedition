import { PageToggleInput } from './pageToggleInput';
import { CommandKeys } from './commandKeys';
import { readClassArt } from './v35ClassArt';
import {FrameStats} from './frameStats';
import {GAMEPAD_START_CHANGE,PadActions,utilityHeld} from '@core/padActions';
import {disposeViewport} from './disposeViewport';
import {mountStage, stageResolution} from './fitViewport';
import type { ArenaInputTape } from '@core/arenaReplay';
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import {
  DEFAULT_KEYBINDINGS,
  validKeybindings,
  DungeonRunEngine,
  FIXED_DT,
  GamepadDashSynthesizer,
  GamepadModifierMapper,
  LORIEN_RACK,
  lorienBladeFor,
  isSaviorWeapon,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  buildHurtbox,
  buildPlayerHurtbox,
  clamp,
  createEmptyRawInput,
  type AABB3D,
  type AccountKeybindings,
  type CombatEvent,
  type FloatingDamageNumber,
  type GamepadButtonsSnapshot,
  type RawInputState,
} from '@core/index';
import {
  ActionSoundPlayer,
  DungeonActionSoundTracker,
  tryUseConsumableWithSound,
} from './actionSounds';
import { ArcadeAudioEngine, type ArcadeAudioOptions } from './audio';
import type { SharedAudioMixer } from './audioMixer';
import {
  AwakeningPresentationController,
  type AwakeningRenderState,
} from './awakeningPresentation';
import {
  VictoryPresentationController,
  type VictoryRenderState,
} from './victoryPresentation';
import {
  layoutFloatingDamageNumbers,
  type DamageDisplayTier,
} from './damagePresentation';
import { drawCritStarburst } from './vfxPool';
import { WorldArt, getActiveTexturePoolSize, vfxIdsForJob } from './worldArt';
import { WorldActor } from './worldActor';
import { awakeningRecovery } from './awakeningRecovery';
import { WorldSpells } from './worldSpells';
import { ART_JOBS, weaponArtId } from './worldLooks';
import { DungeonStageRenderer } from './dungeonStage';
import { MultiEnemyAndLootRenderer } from './multiEnemyRenderer';
import { RoomCameraController } from './roomCamera';
import { drawProceduralVfxBurst, getVfxSpec, type VfxVisualSpec } from './vfxCatalog';
import { BERSERK_PUSH_RADIUS_PX, BERSERK_PUSH_TELEGRAPH_TICKS } from '@core/combatParity';
import {
  BlindVignetteLayer,
  syncSkillLayers,
  ChargeAimReticleLayer,
  CriticalOverlayLayer,
  FieldArtLayer,
  ProjectileArtLayer,
  SecondaryTriggerMarkerLayer,
  type CriticalActorTell,
} from './projectileFieldLayers';
import { StatusShatterLayer } from './statusOverlayRenderer';

export interface DungeonViewportBridge {
  onSync: (fps: number, p95Ms: number, p99Ms?: number, gamepadConnected?: boolean) => void;
}

const MAX_FREE_NUMBER_POOL = 48;

export type FloatingNumberTier =
  | 'crit_counter'
  | 'crit'
  | 'counter'
  | 'back'
  | 'yellow'
  | 'white'
  | 'poise_break'
  | 'heal'
  | 'status'
  | 'status_bleeding'
  | 'status_poison'
  | 'status_burn'
  | 'status_electrocution';

export interface FloatingNumberPresentation {
  tier: FloatingNumberTier;
  text: string;
  baseScale: number;
}

/** Pure tier/prefix/scale resolver shared by dungeonViewport pooled Text rendering and unit tests. */
export function resolveFloatingNumberPresentation(
  num: Pick<FloatingDamageNumber, 'kind' | 'value' | 'isCounter' | 'isBack' | 'label'>
): FloatingNumberPresentation {
  const prefix =
    num.value > 0
      ? num.isCounter
        ? '破招 '
        : num.isBack
          ? '背击 '
          : ''
      : '';
  const text =
    num.value > 0
      ? `${prefix}${num.value.toLocaleString()}${num.label ? ` ${num.label}` : ''}`
      : (num.label ?? '');

  if (num.kind === 'poise_break') {
    return { tier: 'poise_break', text, baseScale: 0.94 };
  }
  if (num.kind === 'heal') {
    return { tier: 'heal', text, baseScale: 0.78 };
  }
  if (num.kind === 'status') {
    return { tier: 'status', text, baseScale: 0.74 };
  }
  if (num.kind === 'white') {
    return { tier: 'white', text, baseScale: 0.64 };
  }
  if (num.kind === 'crit') {
    return num.isCounter
      ? { tier: 'crit_counter', text, baseScale: 0.96 }
      : { tier: 'crit', text, baseScale: 0.86 };
  }
  if (num.isCounter) {
    return { tier: 'counter', text, baseScale: 0.88 };
  }
  if (num.isBack) {
    return { tier: 'back', text, baseScale: 0.80 };
  }
  return { tier: 'yellow', text, baseScale: 0.75 };
}

// P1-06 / P2-12 / 1A-06: Shared static TextStyles for floating numbers (ZERO per-hit TextStyle creation!)
const NUMBER_STYLES: Record<FloatingNumberTier, TextStyle> = {
  crit_counter: new TextStyle({
    fontFamily: '"Impact", "Arial Black", sans-serif',
    fontSize: 30,
    fontWeight: 'bold',
    fill: '#FF7C2E',
    stroke: { color: '#240905', width: 4 },
  }),
  crit: new TextStyle({
    fontFamily: '"Impact", "Arial Black", sans-serif',
    fontSize: 28,
    fontWeight: 'bold',
    fill: '#FF5A2B',
    stroke: { color: '#180B08', width: 3.5 },
  }),
  counter: new TextStyle({
    fontFamily: '"Impact", "Arial Black", sans-serif',
    fontSize: 25,
    fontWeight: 'bold',
    fill: '#FFE854',
    stroke: { color: '#291504', width: 4 },
  }),
  back: new TextStyle({
    fontFamily: '"Impact", "Arial Black", sans-serif',
    fontSize: 23,
    fontWeight: 'bold',
    fill: '#FFDE68',
    stroke: { color: '#1A1108', width: 3.5 },
  }),
  yellow: new TextStyle({
    fontFamily: '"Impact", "Arial Black", sans-serif',
    fontSize: 21,
    fontWeight: 'bold',
    fill: '#FFD43B',
    stroke: { color: '#180B08', width: 3.5 },
  }),
  white: new TextStyle({
    fontFamily: '"Impact", "Arial Black", sans-serif',
    fontSize: 15,
    fontWeight: 'bold',
    fill: '#DCEEFF',
    stroke: { color: '#101520', width: 3 },
  }),
  heal: new TextStyle({
    fontFamily: '"Impact", "Arial Black", sans-serif',
    fontSize: 18,
    fontWeight: 'bold',
    fill: '#52FF94',
    stroke: { color: '#180B08', width: 3.5 },
  }),
  poise_break: new TextStyle({
    fontFamily: 'system-ui, sans-serif',
    fontSize: 21,
    fontWeight: 'bold',
    fill: '#F2B8FF',
    stroke: { color: '#240A30', width: 4 },
  }),
  status: new TextStyle({
    fontFamily: 'system-ui, sans-serif',
    fontSize: 15,
    fontWeight: 'bold',
    fill: '#FF8AD4',
    stroke: { color: '#180B08', width: 3.5 },
  }),
  status_bleeding: new TextStyle({
    fontFamily: 'system-ui, sans-serif',
    fontSize: 16,
    fontWeight: 'bold',
    fill: '#FF4D6D',
    stroke: { color: '#24050C', width: 3.5 },
  }),
  status_poison: new TextStyle({
    fontFamily: 'system-ui, sans-serif',
    fontSize: 16,
    fontWeight: 'bold',
    fill: '#C77DFF',
    stroke: { color: '#1C0829', width: 3.5 },
  }),
  status_burn: new TextStyle({
    fontFamily: 'system-ui, sans-serif',
    fontSize: 16,
    fontWeight: 'bold',
    fill: '#FF8C42',
    stroke: { color: '#291103', width: 3.5 },
  }),
  status_electrocution: new TextStyle({
    fontFamily: 'system-ui, sans-serif',
    fontSize: 17,
    fontWeight: 'bold',
    fill: '#FFE066',
    stroke: { color: '#291F00', width: 3.5 },
  }),
};

const BADGE_STYLE = new TextStyle({
  fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
  fontSize: 13,
  fontWeight: 'bold',
  fill: '#FFE875',
  stroke: { color: '#291204', width: 3 },
});

const DISPLAY_TIER_STYLE: Record<DamageDisplayTier, TextStyle> = {
  crit: NUMBER_STYLES.crit,
  counter: NUMBER_STYLES.counter,
  back: NUMBER_STYLES.back,
  yellow: NUMBER_STYLES.yellow,
  white: NUMBER_STYLES.white,
  heal: NUMBER_STYLES.heal,
  poise_break: NUMBER_STYLES.poise_break,
  status: NUMBER_STYLES.status,
  status_bleeding: NUMBER_STYLES.status_bleeding,
  status_poison: NUMBER_STYLES.status_poison,
  status_burn: NUMBER_STYLES.status_burn,
  status_electrocution: NUMBER_STYLES.status_electrocution,
};

interface DungeonVfxBurst {
  x: number;
  y: number;
  z: number;
  spec: VfxVisualSpec;
  createdTick: number;
}

function buildKeyToSlotMap(kb: AccountKeybindings): Record<string, string> {
  return {
    [kb.slotA]: 'A',
    [kb.slotS]: 'S',
    [kb.slotD]: 'D',
    [kb.slotF]: 'F',
    [kb.slotG]: 'G',
    [kb.slotH]: 'H',
    [kb.slotQ]: 'Q',
    [kb.slotW]: 'W',
    [kb.slotE]: 'E',
    [kb.slotR]: 'R',
    [kb.slotT]: 'T',
    [kb.slotY]: 'Y',
  };
}

/**
 * PixiJS v8 Viewport hosting M1-M5 Multi-Enemy Dungeons (60Hz fixed step + interpolation,
 * zero-leak teardown, pooled Text & VFX, multi-slot gamepad hot-swap, remappable keybindings,
 * and Pause Release Lock).
 */
export class DungeonGameViewport {
  public readonly engine: DungeonRunEngine;
  public readonly audio: ArcadeAudioEngine;
  public readonly actionSounds: ActionSoundPlayer;
  public readonly actionTracker: DungeonActionSoundTracker;
  public readonly awakeningController: AwakeningPresentationController;
  public readonly victoryController: VictoryPresentationController;
  private readonly isPracticeViewport: boolean;
  private reduceShake = false;
  private playOptions: import('@core/persistence').PlayOptions = {
    effects: 85,
    alerts: 100,
    music: 40,
    mute: false,
    highContrast: false,
    reduceShake: false,
    cinematics: true,
    simplifiedEffects: false,
    guidance: true,
    telemetry: false,
  };
  public setOptions(options:import('@core/persistence').PlayOptions) {
    this.playOptions = options;
    this.reduceShake=options.reduceShake;
    this.multiRenderer.highContrast=options.highContrast;
    this.multiRenderer.reduceShake=options.reduceShake;
    this.multiRenderer.simplifiedEffects=options.simplifiedEffects;
    this.worldArt?.setSimplifiedEffects(options.simplifiedEffects);
    if (!options.simplifiedEffects) {
      this.worldArt?.warmupV34CombatSheets(this.engine.profile.jobId, vfxIdsForJob(this.engine.profile.jobId), { onDemand: true });
    }
    this.audio.setVolume(options.effects,options.alerts,options.music);
    this.audio.muted=options.mute;
  }
  private collectCriticalActorTells(): CriticalActorTell[] {
    const tells: CriticalActorTell[] = [];
    for (const e of this.engine.enemies) {
      const ep = this.interpEnemyPositions.get(e.uid);
      const ex = ep ? ep.x : e.x;
      const ey = ep ? ep.y : e.y;
      const ez = ep ? ep.z : e.z;
      const base = {
        x: ex,
        y: ey,
        z: ez,
        hurtboxHalfW: e.def.hurtboxHalfW,
        hurtboxHeight: e.def.hurtboxHeight,
      };
      if ((e.matekaWhiteFlashTicks ?? 0) > 0) tells.push({ ...base, kind: 'counter_white_flash' });
      if (e.reflectMode || e.matekaShieldActive) tells.push({ ...base, kind: 'reflect_shield' });
      if (e.agnesEyeOpen) tells.push({ ...base, kind: 'agnes_eye' });
      if (e.flameShieldActive) tells.push({ ...base, kind: 'flame_shield' });
      if (e.spinDeflectActive) tells.push({ ...base, kind: 'spin_deflect' });
      if ((e.exposedHeadTicks ?? 0) > 0) tells.push({ ...base, kind: 'exposed_head' });
      if ((e.berserkTelegraphTicks ?? 0) > 0) {
        tells.push({
          ...base,
          kind: 'berserk_push',
          radiusPx: BERSERK_PUSH_RADIUS_PX,
          progress: clamp(1 - (e.berserkTelegraphTicks ?? 0) / BERSERK_PUSH_TELEGRAPH_TICKS, 0, 1),
        });
      }
    }
    return tells;
  }
  public getAwakeningRenderState(): AwakeningRenderState {
    const victoryPlaying = this.victoryController.getState(this.engine, this.playOptions).phase === 'playing';
    return this.awakeningController.getRenderState(
      this.engine.telegraphs,
      this.playOptions,
      this.camera.worldToScreen(0, 0).x,
      this.collectCriticalActorTells(),
      victoryPlaying,
    );
  }
  public getActiveJobRetainedTextureUrls(): readonly string[] {
    return this.worldArt?.getActiveJobRetainedTextureUrls() ?? [];
  }
  public getActiveTexturePoolSize(): number {
    return getActiveTexturePoolSize();
  }
  public markAwakeningArtFailed(castKey: string): void {
    this.awakeningController.markArtworkFailed(castKey);
    this.emitTelemetry();
  }
  public getVictoryRenderState(): VictoryRenderState {
    return this.victoryController.getState(this.engine, this.playOptions);
  }
  public skipVictoryPresentation(triggerKey = 'click'): void {
    if (this.victoryController.requestSkip(triggerKey)) {
      this.emitTelemetry();
    }
  }
  public useConsumable(slot: 1 | 2 | 3 | 4 | 5): string | null {
    return tryUseConsumableWithSound(this.engine, slot, this.actionSounds).message;
  }
  public showHitboxes = false;

  private app: Application | null = null;
  private detachStage?: () => void;
  private worldLayer = new Container();
  private stageRenderer = new DungeonStageRenderer();
  private awakeningBackdropGfx = new Graphics();
  private worldArt?: WorldArt;
  private effectRoom = '';
  private settlementTicks = 0;
  private postClearDisplayTicks = 0;
  private actor?: WorldActor;
  private spells?: WorldSpells;
  private multiRenderer = new MultiEnemyAndLootRenderer();
  private readonly projectileLayer = new ProjectileArtLayer();
  private readonly fieldLayer = new FieldArtLayer();
  private readonly chargeAimLayer = new ChargeAimReticleLayer();
  private readonly secondaryTriggerLayer = new SecondaryTriggerMarkerLayer();
  private readonly shatterLayer = new StatusShatterLayer();
  private readonly blindVignetteLayer = new BlindVignetteLayer();
  private readonly criticalOverlayLayer = new CriticalOverlayLayer();
  private lastPlayerStrugglePulseTick: number | undefined = undefined;
  private lastCancelFlashTick: number | undefined = undefined;
  private vfxBurstGfx = new Graphics();
  private starburstGfx = new Graphics();
  private numbersLayer = new Container();
  private debugLayer = new Graphics();
  private doorFadeGfx = new Graphics();
  private readonly camera = new RoomCameraController();
  private lastBoundRoomGen = -1;
  private numberPool = new Map<number, Text>();
  private freeNumberPool: Text[] = [];
  private badgePool = new Map<number, Text>();
  private freeBadgePool: Text[] = [];
  private vfxBursts: DungeonVfxBurst[] = [];

  private keybindings: AccountKeybindings;
  private keyToSlot: Record<string, string>;
  private pressedKeys = new Set<string>();
  private readonly pageToggle = new PageToggleInput();
  private latchedKeys = new Set<string>();
  private readonly commandKeys = new CommandKeys();
  private airFollowup=0;
  private suppressedUntilRelease = new Set<string>();
  private suppressGamepadUntilRelease = false;
  private readonly padActions=new PadActions();
  private gamepadConnected = false;
  private gamepadMapper = new GamepadModifierMapper();
  private gamepadDashSynth = new GamepadDashSynthesizer();
  private wasPaused = false;

  private prevPlayerPos = { x: 0, y: 0, z: 0 };
  private prevEnemyPositions = new Map<number, { x: number; y: number; z: number }>();
  private interpEnemyPositions = new Map<number, { x: number; y: number; z: number }>();

  private rafId = 0;
  private lastTimeMs = 0;
  private accumulatorSec = 0;
  private uiSyncTimerMs = 0;
  /** P2-12: Unclamped long-run frame time ring buffer for honest FPS / P95 / P99 telemetry. */
  readonly frameStats=new FrameStats();
  private destroyed = false;
  private externalFrozen = false;
  private bridge: DungeonViewportBridge;

  public setExternalFreeze(frozen: boolean): void {
    if (this.externalFrozen === frozen) return;
    this.externalFrozen = frozen;
    if (frozen) {
      this.pageToggle.cancel();
      this.latchedKeys.clear();
      this.commandKeys.clear();
      this.airFollowup = 0;
      this.accumulatorSec = 0;
      this.gamepadDashSynth.reset();
      for (const code of this.pressedKeys) this.suppressedUntilRelease.add(code);
      this.suppressGamepadUntilRelease = this.hasAnyGamepadFaceHeld();
    }
  }

  constructor(
    engine: DungeonRunEngine,
    bridge: DungeonViewportBridge,
    keybindings: AccountKeybindings = DEFAULT_KEYBINDINGS,
    private readonly playback?: ArenaInputTape,
    sharedAudioMixer?: SharedAudioMixer,
    audioOptions?: ArcadeAudioOptions
  ) {
    this.engine = engine;
    this.isPracticeViewport = audioOptions?.label === 'dungeon-practice';
    this.audio = new ArcadeAudioEngine(sharedAudioMixer, audioOptions);
    this.actionSounds = new ActionSoundPlayer(sharedAudioMixer ?? null);
    this.actionTracker = new DungeonActionSoundTracker(engine);
    this.awakeningController = new AwakeningPresentationController(engine.runId);
    this.victoryController = new VictoryPresentationController(
      this.isPracticeViewport,
      {
        onPlaybackStart: () => {
          this.awakeningController.dismiss();
          this.uiSyncTimerMs = 50;
        },
      }
    );
    this.bridge = bridge;
    this.keybindings = validKeybindings(keybindings);
    this.keyToSlot = buildKeyToSlotMap(this.keybindings);
    this.wasPaused = engine.paused;
    this.snapshotPrevPositions();
  }

  public setKeybindings(kb: AccountKeybindings): void {
    this.commandKeys.clear();
    this.keybindings = validKeybindings(kb);
    this.keyToSlot = buildKeyToSlotMap(this.keybindings);
  }

  public async mount(container: HTMLElement): Promise<void> {
    const app = new Application();
    try {
      await app.init({
        width: WORLD_WIDTH,
        height: WORLD_HEIGHT,
        backgroundColor: 0x0f0b11,
        antialias: true,
        resolution: stageResolution(container),
        autoDensity: false,
      });
      // Opening the device may block. Do it during loading, before the simulation clock starts.
      if (!this.destroyed) this.audio.unlock();
      this.worldArt = await WorldArt.dungeon(this.engine.dungeon, this.engine.m1Data, this.engine.profile, this.engine, this.engine.getAvailableSkills(), this.playOptions.simplifiedEffects);
    } catch (err) {
      try {
        disposeViewport(app);
      } catch {
        // ignore partial init destroy error
      }
      this.destroy();
      throw err;
    }

    if (this.destroyed) {
      disposeViewport(app);
      this.destroyInternalResources();
      return;
    }

    this.app = app;
    this.detachStage = mountStage(container, app);

    this.worldLayer.sortableChildren = true;
    this.worldArt.setSimplifiedEffects(this.playOptions.simplifiedEffects);
    this.worldArt.warmupV34CombatSheets(this.engine.profile.jobId, vfxIdsForJob(this.engine.profile.jobId), { onDemand: true });
    this.multiRenderer.simplifiedEffects = this.playOptions.simplifiedEffects;
    this.actor = new WorldActor(this.worldArt);
    this.spells = new WorldSpells(this.worldArt);
    this.projectileLayer.setSheetLoader(this.worldArt.v34Sheets);
    this.fieldLayer.setSheetLoader(this.worldArt.v34Sheets, this.worldArt.objects);
    this.fieldLayer.setActorSheet(this.worldArt.actors.get(this.engine.profile.jobId));
    this.shatterLayer.setSheetLoader(this.worldArt.v34Sheets);
    this.stageRenderer.setWorldArt(this.worldArt);
    this.worldLayer.addChild(this.fieldLayer.root, this.secondaryTriggerLayer.back, this.actor.root, this.projectileLayer.root, this.secondaryTriggerLayer.root);

    app.stage.addChild(
      this.stageRenderer.root,
      this.awakeningBackdropGfx,
      this.chargeAimLayer.root,
      this.multiRenderer.telegraphLayer,
      this.multiRenderer.lootLayer,
      this.worldLayer,
      this.vfxBurstGfx,
      this.spells.root,
      this.shatterLayer.root,
      this.blindVignetteLayer.root,
      this.criticalOverlayLayer.root,
      this.starburstGfx,
      this.numbersLayer,
      this.debugLayer,
      this.doorFadeGfx
    );

    this.gamepadConnected = this.findConnectedGamepad() !== null;
    this.suppressGamepadUntilRelease=this.hasAnyGamepadFaceHeld();
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener(GAMEPAD_START_CHANGE,this.onStartChange);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnect);

    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private destroyInternalResources(): void {
    this.audio.dispose();

    for (const txt of this.numberPool.values()) {
      if (!txt.destroyed) txt.destroy();
    }
    this.numberPool.clear();
    for (const txt of this.freeNumberPool) {
      if (!txt.destroyed) txt.destroy();
    }
    this.freeNumberPool.length = 0;
    for (const bTxt of this.badgePool.values()) {
      if (!bTxt.destroyed) bTxt.destroy();
    }
    this.badgePool.clear();
    for (const bTxt of this.freeBadgePool) {
      if (!bTxt.destroyed) bTxt.destroy();
    }
    this.freeBadgePool.length = 0;
    this.vfxBursts.length = 0;

    this.stageRenderer.destroy();
    this.multiRenderer.destroy(this.worldLayer);
    this.spells?.destroy();
    this.projectileLayer.destroy();
    this.fieldLayer.destroy();
    this.chargeAimLayer.destroy();
    this.secondaryTriggerLayer.destroy();
    this.shatterLayer.destroy();
    this.blindVignetteLayer.destroy();
    this.criticalOverlayLayer.destroy();
    if (!this.awakeningBackdropGfx.destroyed) this.awakeningBackdropGfx.destroy();
    if (!this.vfxBurstGfx.destroyed) this.vfxBurstGfx.destroy();
    if (!this.starburstGfx.destroyed) this.starburstGfx.destroy();
    if (!this.debugLayer.destroyed) this.debugLayer.destroy();
    if (!this.doorFadeGfx.destroyed) this.doorFadeGfx.destroy();
    if (!this.numbersLayer.destroyed) this.numbersLayer.destroy({ children: true });
    if (!this.worldLayer.destroyed) this.worldLayer.destroy({ children: true });
    this.worldArt?.destroy();
    this.worldArt = undefined;
  }

  /** P1-05: Deep PixiJS v8 + WebAudio teardown (zero Graphics/Text/AudioContext retention!). */
  public destroy(): void {
    this.destroyed = true;
    this.detachStage?.();
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener(GAMEPAD_START_CHANGE,this.onStartChange);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnect);

    this.destroyInternalResources();

    if (this.app) {
      disposeViewport(this.app);
      this.app = null;
    }
  }

  private hasAnyGamepadFaceHeld(): boolean {
    const pad = this.findConnectedGamepad();
    if (!pad) return false;
    return Boolean(
      pad.buttons[0]?.pressed ||
        pad.buttons[1]?.pressed ||
        pad.buttons[2]?.pressed ||
        pad.buttons[3]?.pressed
    );
  }

  public pauseFromButton():void {
    if(this.engine.status!=='playing' || this.engine.paused || this.engine.waitingForSave)return;
    this.engine.setPaused(true,'手动暂停 (Esc)');
    this.wasPaused=true;
    this.emitTelemetry();
  }

  /** P1-04: Resume from pause with mandatory Pause Release Lock on held keys & gamepad buttons. */
  public resumeFromPause(): void {
    for (const code of this.pressedKeys) {
      this.suppressedUntilRelease.add(code);
    }
    this.pageToggle.cancel();
    this.latchedKeys.clear();this.commandKeys.clear();this.airFollowup=0;
    this.gamepadDashSynth.reset();
    this.suppressGamepadUntilRelease = this.hasAnyGamepadFaceHeld();
    this.engine.setPaused(false, null);
    this.wasPaused = false;
    this.emitTelemetry();
  }

  public triggerSkillSlot(slotKey: string): void {
    this.audio.unlock();
    if (this.externalFrozen || this.engine.paused || this.engine.status !== 'playing') return;
    const kb=this.keybindings;
    if(slotKey==='Backstep')this.latchedKeys.add(kb.down);
    if(slotKey==='Air' && this.engine.player.state==='jump')slotKey='X';
    if(slotKey==='Air')this.airFollowup=1;
    // Send the same one-tick page request as a physical key, including for
    // unbound legacy layouts. The engine owns transform locks and tape input.
    if (slotKey === 'HotbarPage') {
      this.pageToggle.press();
      return;
    }
    const keyCode=slotKey==='X'?kb.attack:slotKey==='Z'?kb.skillZ:slotKey==='Space'?kb.space:
      ['Backstep','C','Air'].includes(slotKey)?kb.jump:Object.entries(this.keyToSlot).find(([,s])=>s===slotKey)?.[0];
    if (keyCode) {
      this.latchedKeys.add(keyCode);
    }
  }

  private emitTelemetry(): void {
    const t = this.frameStats.summary();
    this.bridge.onSync(t.fps, t.p95Ms, t.p99Ms, this.gamepadConnected);
  }

  private findConnectedGamepad(): Gamepad | null {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected !== false) return p;
    }
    return null;
  }

  private syncPauseReleaseLock(): void {
    if (this.engine.paused) this.pageToggle.cancel();
    if (this.wasPaused && !this.engine.paused) {
      for (const code of this.pressedKeys) {
        this.suppressedUntilRelease.add(code);
      }
      this.latchedKeys.clear();this.commandKeys.clear();this.airFollowup=0;
      this.suppressGamepadUntilRelease = this.hasAnyGamepadFaceHeld();
    }
    this.wasPaused = this.engine.paused;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if(this.playback || e.defaultPrevented || e.isComposing || (e.repeat && !this.pressedKeys.has(e.code))) return;
    if (this.engine.status !== 'playing' && this.victoryController.currentPhase !== 'playing') return;
    if (this.engine.paused && e.target instanceof Element && e.target.closest('[data-menu-layer]')) {
      this.suppressedUntilRelease.add(e.code);
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const kb = this.keybindings;
    if (
      [
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
        'Tab',
        'F1',
        kb.up,
        kb.down,
        kb.left,
        kb.right,
        kb.space,
        kb.dollTab,
        kb.resetWheelF1,
        ...(kb.weaponSwap ? [kb.weaponSwap] : []),
        ...(kb.tacticalWheel ? [kb.tacticalWheel] : []),
      ].includes(e.code)
    ) {
      e.preventDefault();
    }
    this.audio.unlock();

    if (this.externalFrozen || this.engine.waitingForSave) return;

    // 1B.1-05: Active skip during 350ms confirmed Victory K.O. (locks reward input until physical keyup)
    if (
      this.victoryController.currentPhase === 'playing' &&
      (e.code === 'Space' || e.code === 'Enter')
    ) {
      e.preventDefault();
      if (!e.repeat && this.victoryController.requestSkip(e.code)) {
        this.emitTelemetry();
      }
      return;
    }

    if (e.code === 'Escape' && !e.repeat) {
      if (this.engine.paused) {
        this.resumeFromPause();
      } else {
        this.pauseFromButton();
      }
      return;
    }

    // Track physically held keys even during pause AND immediately lock them until physical keyup!
    this.pressedKeys.add(e.code);

    // P1-04: Block ALL combat, consumable, doll, assist, and reset-wheel actions while paused!
    if (this.engine.paused || this.engine.status !== 'playing') {
      this.suppressedUntilRelease.add(e.code);
      return;
    }

    if (!e.repeat) {
      if (e.code === 'KeyB' && this.engine.canUseLorienArsenal && !Object.values(kb).includes(e.code)) {
        const slot = this.engine.queuedLorienSlot ?? this.engine.lorienRackSlot;
        this.engine.selectLorienWeapon(LORIEN_RACK[(LORIEN_RACK.indexOf(slot) + 1) % LORIEN_RACK.length]);
        return;
      }
      if (e.code === 'Digit1') this.useConsumable(1);
      if (e.code === 'Digit2') this.useConsumable(2);
      if (e.code === 'Digit3') this.useConsumable(3);
      if (e.code === 'Digit4') this.useConsumable(4);
      if (e.code === 'Digit5') this.useConsumable(5);
      if (e.code === kb.dollTab) this.engine.summonSupportDoll();
      if (e.code === kb.assistV) this.engine.summonExplorerAssist();
      if (e.code === kb.resetWheelF1) this.engine.triggerDimensionalResetWheel();
      if (kb.weaponSwap && e.code === kb.weaponSwap) this.engine.tryHotSwapWeapon();
      if (kb.tacticalWheel && e.code === kb.tacticalWheel) {
        this.engine.toggleTacticalWheel();
        this.emitTelemetry();
        return;
      }
      if (this.engine.tacticalWheel.wheelOpen) {
        if (e.code === kb.up || e.code === 'ArrowUp') {
          this.engine.issueTacticalCommand('focus_fire');
          this.emitTelemetry();
          return;
        }
        if (e.code === kb.right || e.code === 'ArrowRight') {
          this.engine.issueTacticalCommand('guard_mechanism');
          this.emitTelemetry();
          return;
        }
        if (e.code === kb.down || e.code === 'ArrowDown') {
          this.engine.issueTacticalCommand('hard_control');
          this.emitTelemetry();
          return;
        }
        if (e.code === kb.left || e.code === 'ArrowLeft') {
          this.engine.issueTacticalCommand('shield');
          this.emitTelemetry();
          return;
        }
        if (e.code === 'Enter' || e.code === kb.space) {
          this.engine.issueTacticalCommand('focus_fire');
          this.emitTelemetry();
          return;
        }
      }
      if (this.engine.inputParser.preciseCommands && !this.suppressedUntilRelease.has(e.code)) this.commandKeys.press(e.code, kb);
      if (e.code === (kb.hotbarPageToggle ?? 'Backquote') && !this.suppressedUntilRelease.has(e.code)) {
        this.pageToggle.press();
      }
      this.latchedKeys.add(e.code);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
    this.suppressedUntilRelease.delete(e.code);
    if (this.victoryController.isInputLocked) {
      this.victoryController.releaseSkipInput(e.code);
      this.emitTelemetry();
    }
  };

  private handleBlur = (): void => {
    // A skip key released in another window won't send us a keyup. Keep the
    // gamepad latch independent until polling confirms its physical release.
    if (this.victoryController.isInputLocked) {
      this.victoryController.releaseSkipInput('Space');
      this.victoryController.releaseSkipInput('Enter');
      this.emitTelemetry();
    }
    this.pressedKeys.clear();
    this.latchedKeys.clear();this.commandKeys.clear();this.airFollowup=0;
    this.suppressedUntilRelease.clear();
    this.gamepadDashSynth.reset();
    if (!this.engine.paused && this.engine.status === 'playing') {
      this.engine.setPaused(true, '离开窗口，战斗已自动暂停');
      this.wasPaused = true;
      this.emitTelemetry();
    }
  };

  private handleGamepadConnected = (): void => {
    this.gamepadConnected = true;
    this.emitTelemetry();
  };

  private handleGamepadDisconnect = (): void => {
    const stillConnected = this.findConnectedGamepad() !== null;
    this.gamepadConnected = stillConnected;
    if (!stillConnected) {
      this.gamepadMapper.reset();
      this.gamepadDashSynth.reset();
      if (!this.engine.paused && this.engine.status === 'playing') {
        this.engine.setPaused(true, '手柄断开自动暂停');
        this.wasPaused = true;
      }
    }
    this.emitTelemetry();
  };

  private isKeyActive(code: string, includeLatched: boolean): boolean {
    if (this.suppressedUntilRelease.has(code)) return false;
    return this.pressedKeys.has(code) || (includeLatched && this.latchedKeys.has(code));
  }

  private readGamepadSnapshot(pad: Gamepad): GamepadButtonsSnapshot {
    const axisX = pad.axes[0] ?? 0;
    return {
      left: axisX < -0.35,
      right: axisX > 0.35,
      up: (pad.axes[1] ?? 0) < -0.35,
      down: (pad.axes[1] ?? 0) > 0.35,
      axisX,
      stickL3: Boolean(pad.buttons[10]?.pressed),
      faceX: Boolean(pad.buttons[2]?.pressed),
      faceY: Boolean(pad.buttons[3]?.pressed),
      faceA: Boolean(pad.buttons[0]?.pressed),
      faceB: Boolean(pad.buttons[1]?.pressed),
      utility: utilityHeld(pad.buttons),
      lb: Boolean(pad.buttons[4]?.pressed),
      rb: Boolean(pad.buttons[5]?.pressed),
      lt: Boolean(pad.buttons[6]?.pressed || (pad.buttons[6]?.value ?? 0) > 0.4),
      dpadUp: Boolean(pad.buttons[12]?.pressed),
      dpadDown: Boolean(pad.buttons[13]?.pressed),
      dpadLeft: Boolean(pad.buttons[14]?.pressed),
      dpadRight: Boolean(pad.buttons[15]?.pressed),
      start: Boolean(pad.buttons[9]?.pressed),
    };
  }

  private pollGamepadPauseEdge(): void {
    const pad = this.findConnectedGamepad();
    this.gamepadConnected = pad !== null;
    if (this.victoryController.currentPhase === 'playing' && pad?.buttons[0]?.pressed) {
      if (this.victoryController.requestSkip('gamepad_A')) {
        this.emitTelemetry();
      }
      return;
    }
    if (this.victoryController.isInputLocked && (!pad || !pad.buttons[0]?.pressed)) {
      this.victoryController.releaseSkipInput('gamepad_A');
      this.emitTelemetry();
    }
    const run=this.engine;
    const {pause,action,reset,tacticalWheel,weaponSwap}=this.padActions.poll(pad ? pad.index+'-'+pad.id : '',pad?.buttons??[],
      run.paused || run.waitingForSave || run.status!=='playing' || !document.hasFocus() || this.suppressGamepadUntilRelease,
      run.weaponRules);
    if(reset)run.triggerDimensionalResetWheel();
    if(weaponSwap)run.tryHotSwapWeapon();
    if(tacticalWheel)run.toggleTacticalWheel();
    if (run.tacticalWheel.wheelOpen && pad && !run.paused && !run.waitingForSave && document.hasFocus()) {
      if (pad.buttons[12]?.pressed) run.issueTacticalCommand('focus_fire');
      else if (pad.buttons[15]?.pressed) run.issueTacticalCommand('guard_mechanism');
      else if (pad.buttons[13]?.pressed && !utilityHeld(pad.buttons)) run.issueTacticalCommand('hard_control');
      else if (pad.buttons[14]?.pressed) run.issueTacticalCommand('shield');
      else if (pad.buttons[1]?.pressed) run.tacticalWheel.closeWheel();
    }
    if(action==='assist')run.summonExplorerAssist();
    else if(action==='doll')run.summonSupportDoll();
    else if(action)this.useConsumable(Number(action) as 1|2|3|4|5);
    if(pause)this.togglePadPause();
  }

  private onStartChange=():void=>{
    if(this.destroyed || this.playback)return;
    const pad=this.findConnectedGamepad();
    if(this.padActions.sampleStart(pad?pad.index+'-'+pad.id:'',!!pad?.buttons[9]?.pressed))this.togglePadPause();
  };

  private togglePadPause():void {
    if(this.externalFrozen || this.engine.waitingForSave || !document.hasFocus() || document.hidden ||
       document.querySelector('[data-menu-layer="settings"],[data-menu-layer="decision"],[data-menu-layer="gear"],.save-blocker'))return;
    if(this.engine.paused)this.resumeFromPause();
    else if(this.engine.status==='playing'){
      this.engine.setPaused(true,'手柄 Start 暂停');
      this.wasPaused=true;
      this.emitTelemetry();
    }
  }

  private collectInput(includeLatched: boolean): RawInputState {
    this.syncPauseReleaseLock();
    const kbRaw = createEmptyRawInput();
    const kb = this.keybindings;
    kbRaw.left = this.isKeyActive(kb.left, includeLatched);
    kbRaw.right = this.isKeyActive(kb.right, includeLatched);
    kbRaw.up = this.isKeyActive(kb.up, includeLatched);
    kbRaw.down = this.isKeyActive(kb.down, includeLatched);
    kbRaw.attack = this.isKeyActive(kb.attack, includeLatched);
    kbRaw.skillZ = this.isKeyActive(kb.skillZ, includeLatched);
    kbRaw.jump = this.isKeyActive(kb.jump, includeLatched);
    kbRaw.space = this.isKeyActive(kb.space, includeLatched);
    for (const [code, slot] of Object.entries(this.keyToSlot)) {
      if (this.isKeyActive(code, includeLatched)) kbRaw.quickSlots[slot] = true;
    }

    if (this.engine.inputParser.preciseCommands) this.commandKeys.sample(kbRaw);
    const pad = this.findConnectedGamepad();
    let gp: RawInputState | null = null;
    let axisX = 0;
    let stickL3 = false;
    if (pad) {
      this.gamepadConnected = true;
      const snap = this.readGamepadSnapshot(pad);
      axisX = snap.axisX ?? 0;
      stickL3 = Boolean(snap.stickL3);
      if (this.suppressGamepadUntilRelease) {
        const anyButtonHeld = snap.faceX || snap.faceY || snap.faceA || snap.faceB;
        if (!anyButtonHeld) {
          this.suppressGamepadUntilRelease = false;
        } else {
          this.gamepadDashSynth.reset();
          return kbRaw;
        }
      }
      gp = this.gamepadMapper.mapToRawInput(snap, this.engine.weaponRules);
    }
    return this.gamepadDashSynth.step(this.engine.tick, kbRaw, gp, {
      connected: Boolean(pad && !this.suppressGamepadUntilRelease),
      blocked:
        this.engine.paused ||
        this.externalFrozen ||
        this.engine.waitingForSave ||
        this.engine.status !== 'playing' ||
        !document.hasFocus(),
      axisX,
      stickL3,
      currentDashDir: this.engine.inputParser.dashDir,
    });
  }

  private snapshotPrevPositions(): void {
    const p = this.engine.player;
    this.prevPlayerPos.x = p.x;
    this.prevPlayerPos.y = p.y;
    this.prevPlayerPos.z = p.z;
    this.prevEnemyPositions.clear();
    for (const e of this.engine.enemies) {
      this.prevEnemyPositions.set(e.uid, { x: e.x, y: e.y, z: e.z });
    }
  }

  private ingestCombatVfxEvents(events: CombatEvent[]): void {
    const skills = this.engine.getAvailableSkills();
    for (const evt of events) {
      const x = evt.x ?? this.engine.player.x;
      const y = evt.y ?? this.engine.player.y;
      const z = evt.z ?? 44;
      if (evt.type === 'groggy_break') {
        this.vfxBursts.push({
          x,
          y,
          z,
          spec: { shape: 'shatter', primary: 0xd47dff, secondary: 0xffe46b, radius: 165, durationTicks: 24 },
          createdTick: evt.tick,
        });
      } else if (evt.type === 'counter') {
        this.vfxBursts.push({
          x,
          y,
          z,
          spec: { shape: 'ring_shockwave', primary: 0xffdf40, secondary: 0xffffff, radius: 90, durationTicks: 15 },
          createdTick: evt.tick,
        });
      } else if (evt.type === 'hit' || evt.type === 'skill_cast') {
        const sk = skills.find((s) => s.id === evt.skillId);
        const spec = getVfxSpec(evt.vfxType ?? sk?.timeline.hits[0]?.vfxType ?? evt.text);
        this.vfxBursts.push({ x, y, z, spec, createdTick: evt.tick });
      }
      if (this.vfxBursts.length > 36) this.vfxBursts.shift();
    }
  }

  private loop = (nowMs: number): void => {
    if (this.destroyed) return;
    const rawDtMs = Math.max(0.1, nowMs - this.lastTimeMs);
    this.lastTimeMs = nowMs;

    // Track unclamped frame times for honest long-run telemetry; clamp only simulation accumulator!
    this.frameStats.mark(rawDtMs,performance.now(),this.engine.tick,document.hidden,this.engine.waitingForSave);
    const simDtMs = Math.min(rawDtMs, 100);

    // Poll gamepad Start button even while paused!
    if(!this.playback && !this.externalFrozen)this.pollGamepadPauseEdge();
    this.syncPauseReleaseLock();

    this.accumulatorSec += simDtMs / 1000;
    let firstSubStep = true;

    while (this.accumulatorSec >= FIXED_DT - 1e-9) {
      if (this.externalFrozen || this.engine.waitingForSave) { this.accumulatorSec = 0; break; }
      if(this.playback && (this.engine.paused || this.engine.tick>=this.playback.total)) { this.accumulatorSec=0; break; }
      this.snapshotPrevPositions();
      const input = this.playback ? this.playback.read(this.engine.tick) : this.collectInput(firstSubStep);
      if (!this.playback && !this.engine.paused && this.engine.status === 'playing') {
        const keyHeld = this.isKeyActive(this.keybindings.hotbarPageToggle ?? 'Backquote', false);
        input.hotbarPageToggle = this.pageToggle.sample(keyHeld, !!input.hotbarPageToggle);
      }
      if (firstSubStep) {
        this.latchedKeys.clear();
        firstSubStep = false;
      }
      if(!this.playback && this.airFollowup){
        if(this.airFollowup===2 && this.engine.player.state==='jump')input.attack=true;
        this.airFollowup=this.airFollowup===1?2:0;
      }
      const evts = this.engine.step(input);
      this.actionTracker.observeStep(
        this.engine,
        this.actionSounds,
        this.isPracticeViewport,
        Boolean(this.playback)
      );
      if (!this.playback && !this.engine.paused && this.engine.status==='cleared') {
        this.settlementTicks=Math.min(120,this.settlementTicks+1);
      } else this.settlementTicks=0;
      if(this.effectRoom!==this.engine.currentRoomCoord){
        this.commandKeys.clear();
        this.effectRoom=this.engine.currentRoomCoord;
        this.gamepadDashSynth.reset();
        this.postClearDisplayTicks=0;
        this.spells?.clear();
        this.projectileLayer.clear();
        this.fieldLayer.clear();
        this.chargeAimLayer.clear();
        this.secondaryTriggerLayer.clear();
        this.shatterLayer.clear();
        this.blindVignetteLayer.clear();
        this.criticalOverlayLayer.clear();
        this.actor?.clearTransientLocks();
        this.lastPlayerStrugglePulseTick = undefined;
        this.lastCancelFlashTick = undefined;
        this.vfxBursts.length=0;
        this.clearFloatingNumberPool();
        this.awakeningController.dismiss();
        this.multiRenderer.resetRoomActors(this.worldLayer);
      }
      if (evts.length > 0) {
        this.victoryController.ingestEvents(evts, this.engine);
        const prevAwkTotal = this.awakeningController.triggeredTotal;
        this.awakeningController.ingestEvents(
          evts,
          this.engine.profile.jobId,
          this.engine.getAvailableSkills(),
          this.playOptions,
          this.camera.worldToScreen(this.engine.player.x, this.engine.player.y).x,
        );
        if (this.awakeningController.triggeredTotal !== prevAwkTotal) {
          this.uiSyncTimerMs = 50;
        }
        // V34 single-consumption: shatter_reaction -> StatusShatterLayer ONCE; status_struggle_pulse -> player tremble tick
        const shatterEvents = [];
        for (const evt of evts) {
          if (evt.type === 'shatter_reaction') {
            shatterEvents.push({
              tick: evt.tick,
              x: evt.x ?? this.engine.player.x,
              y: evt.y ?? this.engine.player.y,
              z: evt.z ?? 60,
              vfxType: evt.vfxType,
              radiusPx: evt.radiusPx,
            });
          } else if (evt.type === 'status_struggle_pulse' && evt.playerHit) {
            this.lastPlayerStrugglePulseTick = evt.tick;
          } else if (evt.type === 'cancel_chain_flash') {
            this.lastCancelFlashTick = evt.tick;
          }
        }
        if (shatterEvents.length > 0) {
          this.shatterLayer.ingest(shatterEvents, this.playOptions.simplifiedEffects);
        }
        this.multiRenderer.ingest(evts, this.engine.currentRoomCoord);
        const weaponId=weaponArtId(this.engine.combatWeapon?.templateId,this.engine.getEquippedWeaponSubType());
        const remaining = this.spells?.ingest(evts, this.engine.profile.jobId, this.engine.getAvailableSkills(), this.engine.player,weaponId) ?? evts;
        this.ingestCombatVfxEvents(remaining);
        const job = this.engine.profile.jobId;
        const swordBasic = job === 'weapon_master' && evts.some(e => e.skillId === 'wm_basic_combo'||e.skillId==='wm_sst');
        // P1 · 03/07: Limit Lorien blade foley strictly to actual Lorien borrowed rack/starter blades
        // so real classes (Rogue, Kunoichi, Vagabond, Voyages, etc.) route through their own WeaponVoiceProfile.
        const usingLorienBorrowedBlade =
          this.engine.canUseLorienArsenal &&
          (this.engine.lorienRackSlot !== 'carried' ||
            this.engine.combatWeapon?.templateId === 'm1_wpn_iron_katana');
        this.audio.handleEvents(
          evts,
          usingLorienBorrowedBlade && ART_JOBS[job].motion === 'blade' && !swordBasic
            ? lorienBladeFor(this.engine.combatWeapon)
            : undefined,
          this.engine.tick * FIXED_DT * 1000
        );
      }
      this.audio.syncFirearm(
        this.engine.player,
        this.engine.getEquippedWeaponSubType(),
        this.engine.tick * FIXED_DT * 1000
      );
      this.accumulatorSec -= FIXED_DT;
    }

    // Screen micro-shake
    if (this.app) {
      const shake = this.engine.getScreenShake();
      if (!this.reduceShake && shake.ticks > this.settlementTicks && !this.engine.paused &&
          (this.engine.status==='playing'||this.settlementTicks>0)) {
        this.app.stage.position.set(
          (this.engine.rng.vfx.nextFloat() - 0.5) * shake.intensity * 2,
          (this.engine.rng.vfx.nextFloat() - 0.5) * shake.intensity * 1.4
        );
      } else {
        this.app.stage.position.set(0, 0);
      }
    }

    // P2-11: Smooth 60Hz -> 120/144Hz render interpolation alpha (1.0 when paused)
    const alpha = this.engine.paused ? 1 : clamp(this.accumulatorSec / FIXED_DT, 0, 1);
    const p = this.engine.player;
    const interpPx = this.prevPlayerPos.x + (p.x - this.prevPlayerPos.x) * alpha;
    const interpPy = this.prevPlayerPos.y + (p.y - this.prevPlayerPos.y) * alpha;
    const interpPz = this.prevPlayerPos.z + (p.z - this.prevPlayerPos.z) * alpha;

    this.interpEnemyPositions.clear();
    for (const e of this.engine.enemies) {
      const prev = this.prevEnemyPositions.get(e.uid);
      if (prev) {
        this.interpEnemyPositions.set(e.uid, {
          x: prev.x + (e.x - prev.x) * alpha,
          y: prev.y + (e.y - prev.y) * alpha,
          z: prev.z + (e.z - prev.z) * alpha,
        });
      }
    }

    const displayFrozen =
      this.engine.paused || this.externalFrozen || this.engine.waitingForSave || document.hidden;
    const prevVictoryPhase = this.victoryController.currentPhase;
    this.victoryController.advanceDisplayMs(rawDtMs, displayFrozen);
    const victoryState = this.victoryController.getState(this.engine, this.playOptions);
    if (victoryState.phase !== prevVictoryPhase) {
      this.uiSyncTimerMs = 50;
    }
    if (this.engine.status === 'playing') {
      this.postClearDisplayTicks = 0;
    } else if (this.engine.status === 'cleared' && !this.playback && !displayFrozen) {
      const clampedMs = Math.max(0, Math.min(50, rawDtMs));
      this.postClearDisplayTicks = Math.min(
        120,
        this.postClearDisplayTicks + (clampedMs / (FIXED_DT * 1000)) * victoryState.displaySlowScale
      );
    }
    const postClearIntTicks = Math.floor(this.postClearDisplayTicks);

    // C1-04 & C1-05: Sync scrolling camera, 3-layer parallax & 5-frame room transition fade
    if (this.lastBoundRoomGen !== this.engine.roomGeneration) {
      const wasInitialized = this.lastBoundRoomGen !== -1;
      this.lastBoundRoomGen = this.engine.roomGeneration;
      this.camera.bindRoom(this.engine.roomGeometry, this.engine.player.x);
      if (wasInitialized && !this.playOptions.simplifiedEffects && this.playOptions.cinematics) {
        const gen = this.camera.beginDoorTransition();
        this.camera.markDoorLoaded(gen);
      }
    }
    const cam = this.camera.update(this.engine.logicalViewport, 0.28, displayFrozen);
    const doorTrans = this.camera.stepTransitionFrame();
    this.stageRenderer.root.x = cam.worldOffsetX;
    this.multiRenderer.telegraphLayer.x = cam.worldOffsetX;
    this.multiRenderer.lootLayer.x = cam.worldOffsetX;
    this.chargeAimLayer.root.x = cam.worldOffsetX;
    this.vfxBurstGfx.x = cam.worldOffsetX;
    if (this.spells) this.spells.root.x = cam.worldOffsetX;
    this.shatterLayer.root.x = cam.worldOffsetX;
    this.debugLayer.x = cam.worldOffsetX;

    // Subtle confirmed-K.O. camera push (strictly disabled under reduceShake, resets to 1x at end)
    this.worldLayer.scale.set(victoryState.cameraZoom);
    this.worldLayer.position.set(
      victoryState.cameraOffsetX + cam.worldOffsetX * victoryState.cameraZoom,
      victoryState.cameraOffsetY,
    );

    // Sync Stage, Player Paperdoll (with weapon rarity/reinforce/armor tint!), Multi-Enemies & Entities
    this.stageRenderer.sync(
      this.engine.dungeon,
      this.engine.getCurrentRoomDef(),
      this.engine.isRoomCleared(),
      this.engine.tick,
      this.engine.roomGeometry,
      cam,
    );

    const w = this.engine.combatWeapon;
    const sub = this.engine.getEquippedWeaponSubType();
    const release = isSaviorWeapon(w) ? this.engine.saviorLiberationTicks : 0;
    this.audio.syncWeaponRelease(release);
    const hasCriticalTell = Boolean(
      this.engine.telegraphs.length > 0 ||
        this.engine.enemies.some(
          (e) =>
            (e.berserkTelegraphTicks ?? 0) > 0 ||
            (e.matekaWhiteFlashTicks ?? 0) > 0 ||
            e.matekaShieldActive ||
            e.agnesEyeOpen ||
            e.flameShieldActive ||
            e.reflectMode ||
            e.spinDeflectActive ||
            (e.exposedHeadTicks ?? 0) > 0,
        ),
    );
    const displayTickInt = this.engine.tick + postClearIntTicks;
    const actor=awakeningRecovery(p,{x:interpPx,y:interpPy,z:interpPz},postClearIntTicks);
    const classArt = readClassArt(this.engine);
    this.actor?.sync(
      actor.pose,
      this.engine.profile.jobId,
      weaponArtId(w?.templateId, sub),
      sub,
      displayTickInt,
      actor.pos,
      this.engine.profile.equipped.armor,
      w ?? undefined,
      release,
      this.engine.bladeCharges,
      this.engine.control,
      this.engine.technique,
      this.engine.profile.extendedEquipped,
      undefined,
      this.engine.professionActions.state,
      this.playOptions.simplifiedEffects,
      {
        basicAction: this.engine.getBasicActionRenderState(),
        classArt,
        castVisual: this.engine.getActiveCastVisualSnapshot(),
        transformVisual: this.engine.getActiveTransformVisualSnapshot(),
        airCast: this.engine.getAirCastVisualSnapshot(),
        cancelFlashTick: this.lastCancelFlashTick,
        protection: this.engine.getPlayerProtectionSnapshot(),
        struggleHint: this.engine.playerStruggleHint,
        lastStrugglePulseTick: this.lastPlayerStrugglePulseTick,
        criticalTellActive: hasCriticalTell,
        highContrast: this.playOptions.highContrast,
        reduceShake: this.reduceShake,
        sessionKey: this.effectRoom || this.engine.currentRoomCoord,
      },
    );
    this.fieldLayer.setActorSheet(this.worldArt?.actors.get(this.engine.profile.jobId));
    const bank=this.worldArt?.skillBanks.get(this.engine.profile.jobId);
    syncSkillLayers(this.engine, {
      field: this.fieldLayer, projectile: this.projectileLayer, secondary: this.secondaryTriggerLayer,
      aim: this.chargeAimLayer, actor: this.actor, bank,
    }, classArt, actor.pos, displayTickInt, this.playOptions.simplifiedEffects, this.playOptions.highContrast);

    const mounted=this.engine.regionalEnv?.mechMounted;
    if(this.actor){
      this.actor.root.visible=!mounted;
      // Keep normal depth sorting outside actual overlaps. Reserve the player's
      // body and sword silhouette when a pack crosses their lane.
      if(!mounted){
        for(const e of this.engine.enemies){
          const reach=e.def.tier==='boss'?155:84;
          if(Math.abs(e.x-interpPx)<reach+e.def.hurtboxHalfW && Math.abs(e.y-e.z-interpPy+interpPz)<94)
            this.actor.root.zIndex=Math.max(this.actor.root.zIndex,Math.round(e.y)+4);
        }
      }
    }
    this.multiRenderer.sync(
      this.worldLayer,
      this.engine.enemies,
      this.engine.groundLoot,
      this.engine.roomFairy,
      this.engine.telegraphs,
      this.engine.tick+postClearIntTicks,
      this.engine.activePuzzle,
      this.engine.summonedRobots,
      this.engine.companionApcs,
      this.engine.elementalDisasters,
      this.interpEnemyPositions,
      this.worldArt,
      this.engine.activeAffixHazards,
      this.engine.explosiveCorpseBombs,
      {
        dungeonId: this.engine.dungeon.id,
        roomCoord: this.engine.currentRoomCoord,
        order:this.engine.isRoomCleared()?undefined:this.engine.fieldOrder,
        mirror:this.engine.mirrorChallenge,
        cacheOpen: this.engine.getCurrentRoomDef().patrol?.formation==='cache' ? this.engine.isRoomCleared() : undefined,
        soloEncounter: this.engine.soloEncounter,
        regionalEnv: this.engine.isRoomCleared() && !this.engine.regionalEnv?.mechMounted &&
          this.engine.regionalEnv?.def.kind!=='shadow_seal_pillar' ? null : this.engine.regionalEnv,
        togEncounter: this.engine.togEncounter,
        egeneEncounter: this.engine.egeneEncounter,
        matekaEncounter: this.engine.matekaEncounter,
        playerPos: { x: interpPx, y: interpPy, z: interpPz, facing: p.facing },
        walkXMax: this.engine.roomGeometry.walkXMax,
        getEnemyProtection: (uid) => this.engine.getEnemyProtectionSnapshot(uid),
      },
    );

    this.awakeningController.advanceDisplayMs(rawDtMs, displayFrozen);
    const awkState = this.getAwakeningRenderState();
    this.awakeningBackdropGfx.clear();
    if (awkState.visible && awkState.backdropAlpha > 0 && victoryState.phase !== 'playing') {
      this.awakeningBackdropGfx
        .rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
        .fill({ color: 0x06040a, alpha: awkState.backdropAlpha });
    }

    this.syncVfxBursts();
    this.spells?.sync(displayTickInt,this.engine.tideTarget);
    this.shatterLayer.sync(displayTickInt, this.playOptions.simplifiedEffects);

    const playerBlind = (p.statuses ?? []).find((s) => s.type === 'blind' && s.remainingTicks > 0);
    const blindSpec = this.blindVignetteLayer.sync({
      active: Boolean(playerBlind),
      remainingTicks: playerBlind?.remainingTicks ?? 0,
      playerWorldX: interpPx,
      playerWorldY: interpPy,
      playerZ: interpPz,
      worldOffsetX: cam.worldOffsetX,
      simplifiedEffects: this.playOptions.simplifiedEffects,
    });
    const criticalTells: CriticalActorTell[] = blindSpec.visible ? this.collectCriticalActorTells() : [];
    this.criticalOverlayLayer.sync({
      active: blindSpec.visible,
      telegraphs: this.engine.telegraphs,
      actorTells: criticalTells,
      worldOffsetX: cam.worldOffsetX,
      tick: displayTickInt,
      highContrast: this.playOptions.highContrast,
    });

    this.syncFloatingNumbers();
    this.syncDebugBoxes();

    this.doorFadeGfx.clear();
    if (doorTrans.fadeAlpha > 0.01 && !this.playOptions.simplifiedEffects) {
      this.doorFadeGfx.rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT).fill({ color: 0x050408, alpha: doorTrans.fadeAlpha * 0.72 });
    }

    this.uiSyncTimerMs += simDtMs;
    if (this.uiSyncTimerMs >= 50) {
      this.uiSyncTimerMs = 0;
      this.emitTelemetry();
    }

    this.frameStats.end(performance.now());
    this.rafId = requestAnimationFrame(this.loop);
  };

  private clearFloatingNumberPool(): void {
    this.starburstGfx.clear();
    for (const [id, txt] of this.numberPool.entries()) {
      this.numberPool.delete(id);
      if (this.freeNumberPool.length < MAX_FREE_NUMBER_POOL) {
        txt.visible = false;
        this.freeNumberPool.push(txt);
      } else {
        this.numbersLayer.removeChild(txt);
        txt.destroy();
      }
    }
    for (const [id, bTxt] of this.badgePool.entries()) {
      this.badgePool.delete(id);
      if (this.freeBadgePool.length < MAX_FREE_NUMBER_POOL) {
        bTxt.visible = false;
        this.freeBadgePool.push(bTxt);
      } else {
        this.numbersLayer.removeChild(bTxt);
        bTxt.destroy();
      }
    }
  }

  private syncVfxBursts(): void {
    this.vfxBurstGfx.clear();
    const displayTick = this.engine.tick + this.postClearDisplayTicks;
    for (let i = this.vfxBursts.length - 1; i >= 0; i--) {
      const b = this.vfxBursts[i];
      const age = Math.max(0, displayTick - b.createdTick);
      if (age >= b.spec.durationTicks) {
        this.vfxBursts.splice(i, 1);
        continue;
      }
      const p = age / Math.max(1, b.spec.durationTicks);
      drawProceduralVfxBurst(this.vfxBurstGfx, b.spec, b.x, b.y, b.z, p);
    }
  }

  private syncFloatingNumbers(): void {
    this.starburstGfx.clear();
    if (!this.numbersLayer.visible) return;
    const displayTick = this.engine.tick + this.postClearDisplayTicks;
    const player=this.engine.player;
    const hero=this.camera.worldToScreen(player.x,player.y-player.z);
    // Reserve the actor *before* placing hits. Shifting two already resolved
    // numbers around the hand afterwards could collapse them onto one spot.
    const layouts = layoutFloatingDamageNumbers(this.engine.floatingNumbers, displayTick, {
      simplifiedEffects: this.playOptions.simplifiedEffects,
      viewportLeft: player.x - hero.x,
      companionCount: this.fieldLayer.companionBounds.length,
      reserved: [
        ...this.fieldLayer.companionBounds.map(b=>({...b,left:b.left-player.x+hero.x,right:b.right-player.x+hero.x})),
        {left:hero.x-(player.facing<0?76:48),right:hero.x+(player.facing>0?76:48),
          top:hero.y-126,bottom:hero.y+8},
        {left:0,right:548,top:0,bottom:112},
        {left:WORLD_WIDTH-285,right:WORLD_WIDTH,top:0,bottom:159},
      ],
    });
    const activeIds = new Set<number>();
    for (const num of this.engine.floatingNumbers) {
      activeIds.add(num.id);
      const layout = layouts.get(num.id);
      if (!layout) continue;
      const style =
        num.kind === 'crit' && num.isCounter && layout.tier === 'crit'
          ? NUMBER_STYLES.crit_counter
          : DISPLAY_TIER_STYLE[layout.tier];
      let txt = this.numberPool.get(num.id);
      if (!txt) {
        txt = this.freeNumberPool.pop();
        if (txt) {
          txt.text = layout.text;
          txt.style = style;
          txt.tint = 0xffffff;
          txt.rotation = 0;
          txt.alpha = 1;
          txt.anchor.set(0.5);
          txt.scale.set(layout.scale);
          txt.visible = true;
        } else {
          txt = new Text({
            text: layout.text,
            style,
          });
          txt.anchor.set(0.5);
          txt.scale.set(layout.scale);
          this.numbersLayer.addChild(txt);
        }
        this.numberPool.set(num.id, txt);
      }
      txt.scale.set(layout.scale);
      const safeHalfW = Math.max(0, txt.width * 0.5) + 8;
      const clampedX = Math.max(safeHalfW, Math.min(WORLD_WIDTH - safeHalfW, layout.x));
      txt.position.set(clampedX, layout.y);

      txt.alpha = layout.alpha;

      // Render independent counter/back badge above the main hit using pooled Text (zero per-hit allocation)
      if (layout.badgeText) {
        let bTxt = this.badgePool.get(num.id);
        if (!bTxt) {
          bTxt = this.freeBadgePool.pop();
          if (bTxt) {
            bTxt.text = layout.badgeText;
            bTxt.style = BADGE_STYLE;
            bTxt.anchor.set(0.5);
            bTxt.visible = true;
          } else {
            bTxt = new Text({ text: layout.badgeText, style: BADGE_STYLE });
            bTxt.anchor.set(0.5);
            this.numbersLayer.addChild(bTxt);
          }
          this.badgePool.set(num.id, bTxt);
        }
        const badgeHalfW = Math.max(0, bTxt.width * 0.5) + 8;
        const clampedBadgeX = Math.max(badgeHalfW, Math.min(WORLD_WIDTH - badgeHalfW, clampedX));
        bTxt.position.set(clampedBadgeX,layout.badgeY);
        bTxt.alpha = layout.alpha;
      }

      if (layout.starburst) {
        drawCritStarburst(this.starburstGfx, { ...layout.starburst, x: clampedX });
      }
    }

    for (const [id, txt] of this.numberPool.entries()) {
      if (!activeIds.has(id)) {
        this.numberPool.delete(id);
        if (this.freeNumberPool.length < MAX_FREE_NUMBER_POOL) {
          txt.visible = false;
          this.freeNumberPool.push(txt);
        } else {
          this.numbersLayer.removeChild(txt);
          txt.destroy();
        }
      }
    }
    for (const [id, bTxt] of this.badgePool.entries()) {
      if (!activeIds.has(id)) {
        this.badgePool.delete(id);
        if (this.freeBadgePool.length < MAX_FREE_NUMBER_POOL) {
          bTxt.visible = false;
          this.freeBadgePool.push(bTxt);
        } else {
          this.numbersLayer.removeChild(bTxt);
          bTxt.destroy();
        }
      }
    }
  }

  private syncDebugBoxes(): void {
    this.debugLayer.clear();
    if (!this.showHitboxes) return;
    const drawBox = (box: AABB3D, color: number, elliptic=false) => {
      const yMid = (box.yMin + box.yMax) / 2;
      if (elliptic) this.debugLayer.ellipse((box.xMin+box.xMax)/2, yMid,
        (box.xMax-box.xMin)/2, (box.yMax-box.yMin)/2);
      else this.debugLayer.rect(box.xMin, box.yMin, box.xMax - box.xMin, box.yMax - box.yMin);
      this.debugLayer.stroke({ color, width: 1, alpha: 0.5 });
      this.debugLayer
        .rect(box.xMin, yMid - box.zMax, box.xMax - box.xMin, box.zMax - box.zMin)
        .stroke({ color, width: 2, alpha: 0.9 });
    };

    const p = this.engine.player;
    drawBox(buildPlayerHurtbox(p), 0x38f888);
    for (const hb of p.activeHitboxes) drawBox(hb, 0xff3b4e);
    for (const e of this.engine.enemies) {
      drawBox(
        buildHurtbox(e.x, e.y, e.z, e.state, e.def.hurtboxHalfW, e.def.hurtboxHalfY, e.def.hurtboxHeight),
        0x38f888
      );
      for (const hb of e.activeHitboxes) drawBox(hb, 0xff9f1c, e.aiMoveIcon==='lightning');
    }
  }

  public hideCombatLabels(): void {
    this.numbersLayer.visible = false;
  }
}
