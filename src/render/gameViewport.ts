import {GAMEPAD_START_CHANGE} from '@core/padActions';
import { PageToggleInput } from './pageToggleInput';
import { CommandKeys } from './commandKeys';
import { readClassArt } from './v35ClassArt';
import {FrameStats} from './frameStats';
import {disposeViewport} from './disposeViewport';
import {mountStage, stageResolution} from './fitViewport';
import type { ArenaInputTape } from '@core/arenaReplay';
import { Application, Container, Graphics } from 'pixi.js';
import {fieldCircle} from './fieldCircle';
import {
  CombatSimulation,
  DEFAULT_KEYBINDINGS,
  validKeybindings,
  FIXED_DT,
  GamepadDashSynthesizer,
  GamepadModifierMapper,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  clamp,
  createEmptyRawInput,
  resolveNextDrillWeaponId,
  type AccountKeybindings,
  type GamepadButtonsSnapshot,
  type RawInputState,
} from '@core/index';
import { ArcadeAudioEngine, type ArcadeAudioOptions } from './audio';
import type { SharedAudioMixer } from './audioMixer';
import {
  AwakeningPresentationController,
  type AwakeningRenderState,
} from './awakeningPresentation';
import { WorldArt, getActiveTexturePoolSize, vfxIdsForJob } from './worldArt';
import { buildDojoLoadoutFromSim, type DojoLoadoutOverrides } from './dojoLoadout';
import { DojoLoadoutController, type DojoLoadoutUiState } from './dojoLoadoutController';
import { WorldActor } from './worldActor';
import { actorScale } from './actorScale';
import { WorldSpells } from './worldSpells';
import { Sprite } from 'pixi.js';
import { EnemyRenderer } from './enemyRenderer';
import { CombatVfxAndDebugLayer } from './vfxPool';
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

export interface ViewportHudBridge {
  onUiSync: (fps: number, p95FrameMs: number, gamepadConnected: boolean, p99FrameMs?: number) => void;
  onLoadoutState?: (state: DojoLoadoutUiState) => void;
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
 * PixiJS v8 Viewport Host (Windmill Dojo):
 * - Fixed 60Hz accumulator loop + smooth render interpolation for 120/144Hz monitors (P2-11)
 * - Zero-leak teardown of Pixi stage & WebAudio context (P1-05)
 * - Multi-slot Gamepad API hot-swap, Start pause, LT+Dpad T/Y & Pause Release Lock (P1-04)
 * - Remappable AccountKeybindings support & honest unclamped FPS/P95/P99 telemetry (P2-12)
 */
export class DojoGameViewport {
  public readonly sim: CombatSimulation;
  public readonly audio: ArcadeAudioEngine;
  public readonly awakeningController = new AwakeningPresentationController('dojo_0');
  private dojoSessionSeq = 0;
  private lastSimTick = 0;
  private reduceShake=false;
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
    this.enemyRenderer.highContrast=options.highContrast;
    this.enemyRenderer.reduceShake=options.reduceShake;
    this.enemyRenderer.simplifiedEffects=options.simplifiedEffects;
    this.vfxLayer.simplifiedEffects=options.simplifiedEffects;
    this.worldArt?.setSimplifiedEffects(options.simplifiedEffects);
    if (!options.simplifiedEffects) {
      this.worldArt?.warmupV34CombatSheets(this.sim.player.classId, vfxIdsForJob(this.sim.player.classId), { onDemand: true });
    }
    this.audio.setVolume(options.effects,options.alerts,options.music);
    this.audio.muted=options.mute;
  }
  private collectCriticalActorTells(ex = this.sim.enemy.x, ey = this.sim.enemy.y, ez = this.sim.enemy.z): CriticalActorTell[] {
    const tells: CriticalActorTell[] = [];
    if ((this.sim.enemy.berserkTelegraphTicks ?? 0) > 0) {
      tells.push({
        x: ex,
        y: ey,
        z: ez,
        hurtboxHalfW: this.sim.enemy.def.hurtboxHalfW,
        hurtboxHeight: this.sim.enemy.def.hurtboxHeight,
        kind: 'berserk_push',
        radiusPx: BERSERK_PUSH_RADIUS_PX,
        progress: clamp(1 - (this.sim.enemy.berserkTelegraphTicks ?? 0) / BERSERK_PUSH_TELEGRAPH_TICKS, 0, 1),
      });
    }
    return tells;
  }
  public getAwakeningRenderState(): AwakeningRenderState {
    return this.awakeningController.getRenderState(
      this.sim.telegraphs,
      this.playOptions,
      0,
      this.collectCriticalActorTells(),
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
  public showHitboxes = false;

  private app: Application | null = null;
  private detachStage?: () => void;
  private stageBg: Sprite | null = null;
  private awakeningBackdropGfx = new Graphics();
  private worldLayer = new Container();
  private worldArt?: WorldArt;
  private readonly loadoutController: DojoLoadoutController<WorldArt>;
  private effectSetup = '';
  private lastTarget?:CombatSimulation['enemy'];
  private readonly runnerSprites=new Map<number,Sprite>();
  private readonly fields=new Graphics();
  private actor?: WorldActor;
  private spells?: WorldSpells;
  private enemyRenderer = new EnemyRenderer();
  private vfxLayer = new CombatVfxAndDebugLayer();
  private readonly projectileLayer = new ProjectileArtLayer();
  private readonly fieldLayer = new FieldArtLayer();
  private readonly chargeAimLayer = new ChargeAimReticleLayer();
  private readonly secondaryTriggerLayer = new SecondaryTriggerMarkerLayer();
  private readonly shatterLayer = new StatusShatterLayer();
  private readonly blindVignetteLayer = new BlindVignetteLayer();
  private readonly criticalOverlayLayer = new CriticalOverlayLayer();
  private lastCancelFlashTick: number | undefined = undefined;
  private lastPlayerStrugglePulseTick: number | undefined = undefined;

  private keybindings: AccountKeybindings;
  private keyToSlot: Record<string, string>;
  private pressedKeys = new Set<string>();
  private readonly pageToggle = new PageToggleInput();
  private latchedKeys = new Set<string>();
  private readonly commandKeys = new CommandKeys();
  private airFollowup=0;
  private suppressedUntilRelease = new Set<string>();
  private suppressGamepadUntilRelease = false;
  private prevGamepadStart = false;
  private gamepadMapper = new GamepadModifierMapper();
  private gamepadDashSynth = new GamepadDashSynthesizer();
  private gamepadConnected = false;
  private wasPaused = false;

  private prevPlayerPos = { x: 0, y: 0, z: 0 };
  private prevEnemyPos = { x: 0, y: 0, z: 0 };

  private rafId = 0;
  private lastTimeMs = 0;
  private accumulatorSec = 0;
  private uiSyncTimerMs = 0;
  readonly frameStats=new FrameStats();
  private destroyed = false;
  private externalFrozen = false;
  private bridge: ViewportHudBridge;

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
    sim: CombatSimulation,
    bridge: ViewportHudBridge,
    keybindings: AccountKeybindings = DEFAULT_KEYBINDINGS,
    private readonly playback?: ArenaInputTape,
    sharedAudioMixer?: SharedAudioMixer,
    audioOptions?: ArcadeAudioOptions
  ) {
    this.sim = sim;
    this.audio = new ArcadeAudioEngine(sharedAudioMixer, audioOptions);
    this.bridge = bridge;
    this.keybindings = validKeybindings(keybindings);
    this.keyToSlot = buildKeyToSlotMap(this.keybindings);
    this.wasPaused = sim.paused;
    this.loadoutController = new DojoLoadoutController<WorldArt>(
      (spec) => WorldArt.forDojoLoadout(spec, this.playOptions.simplifiedEffects),
      (state) => this.bridge.onLoadoutState?.(state)
    );
    this.snapshotPrevPositions();
  }

  /** Prepare required Dojo art for a class/weapon/form change and commit cleanly at step boundary. */
  public prepareLoadout(overrides: DojoLoadoutOverrides, commit: () => void): Promise<boolean> {
    if (this.destroyed || this.externalFrozen) return Promise.resolve(false);
    const spec = buildDojoLoadoutFromSim(this.sim, overrides);
    return this.loadoutController.requestSwitch(spec, commit);
  }

  public retryLoadoutSwitch(): Promise<boolean> {
    if (this.destroyed || this.externalFrozen) return Promise.resolve(false);
    return this.loadoutController.retryLastFailed();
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
        backgroundColor: 0x110e12,
        antialias: true,
        resolution: stageResolution(container),
        autoDensity: false,
      });
      // Opening the device may block. Do it during loading, before the simulation clock starts.
      if (!this.destroyed) this.audio.unlock();
      const initialLoadout = buildDojoLoadoutFromSim(this.sim);
      const initialArt = await WorldArt.forDojoLoadout(initialLoadout, this.playOptions.simplifiedEffects);
      if (this.destroyed) {
        initialArt.destroy();
        disposeViewport(app);
        this.destroyInternalResources();
        return;
      }
      this.worldArt = initialArt;
      this.loadoutController.setInitialArt(initialArt);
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

    this.stageBg = new Sprite(this.worldArt.scenes.get('dojo'));
    this.worldArt.setSimplifiedEffects(this.playOptions.simplifiedEffects);
    this.worldArt.warmupV34CombatSheets(this.sim.player.classId, vfxIdsForJob(this.sim.player.classId), { onDemand: true });
    this.actor = new WorldActor(this.worldArt);
    this.spells = new WorldSpells(this.worldArt);
    this.enemyRenderer.setWorldArt(this.worldArt);
    this.enemyRenderer.simplifiedEffects = this.playOptions.simplifiedEffects;
    this.projectileLayer.setSheetLoader(this.worldArt.v34Sheets);
    this.fieldLayer.setSheetLoader(this.worldArt.v34Sheets, this.worldArt.objects);
    this.fieldLayer.setActorSheet(this.worldArt.actors.get(this.sim.player.classId));
    this.shatterLayer.setSheetLoader(this.worldArt.v34Sheets);
    this.worldLayer.sortableChildren = true;
    this.worldLayer.addChild(
      this.fields,
      this.fieldLayer.root,
      this.secondaryTriggerLayer.back,
      this.actor.root,
      this.enemyRenderer.root,
      this.projectileLayer.root,
      this.secondaryTriggerLayer.root,
    );

    app.stage.addChild(
      this.stageBg,
      this.awakeningBackdropGfx,
      this.chargeAimLayer.root,
      this.enemyRenderer.telegraphLayer,
      this.worldLayer,
      this.spells.root,
      this.shatterLayer.root,
      this.vfxLayer.vfxContainer,
      this.blindVignetteLayer.root,
      this.criticalOverlayLayer.root,
      this.vfxLayer.numbersContainer,
      this.vfxLayer.debugContainer
    );

    const activePad=this.findConnectedGamepad();
    this.gamepadConnected = activePad !== null;
    this.prevGamepadStart=!!activePad?.buttons[9]?.pressed;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener(GAMEPAD_START_CHANGE,this.onStartChange);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);

    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private destroyInternalResources(): void {
    this.audio.dispose();
    this.spells?.destroy();
    this.projectileLayer.destroy();
    this.fieldLayer.destroy();
    this.chargeAimLayer.destroy();
    this.secondaryTriggerLayer.destroy();
    this.shatterLayer.destroy();
    this.blindVignetteLayer.destroy();
    this.criticalOverlayLayer.destroy();
    this.loadoutController.destroy();
    this.worldArt = undefined;
    this.enemyRenderer.destroy();
    this.vfxLayer.destroy();
    if (!this.awakeningBackdropGfx.destroyed) this.awakeningBackdropGfx.destroy();
    if (this.stageBg && !this.stageBg.destroyed) {
      this.stageBg.destroy({ children: true });
    }
    this.stageBg = null;
    if (!this.worldLayer.destroyed) {
      this.worldLayer.destroy({ children: true });
    }
    this.runnerSprites.clear();
  }

  /** P1-05: Deep PixiJS v8 + WebAudio teardown (zero Graphics/Text/AudioContext leaks). */
  public destroy(): void {
    this.destroyed = true;
    this.detachStage?.();
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener(GAMEPAD_START_CHANGE,this.onStartChange);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);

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

  /** P1-04: Resume from pause with mandatory Pause Release Lock on held keys & gamepad buttons. */
  public resumeFromPause(): void {
    for (const code of this.pressedKeys) {
      this.suppressedUntilRelease.add(code);
    }
    this.pageToggle.cancel();
    this.latchedKeys.clear();this.commandKeys.clear();this.airFollowup=0;
    this.gamepadDashSynth.reset();
    this.suppressGamepadUntilRelease = this.hasAnyGamepadFaceHeld();
    this.sim.setPaused(false, null);
    this.wasPaused = false;
    this.emitTelemetry();
  }

  public triggerVirtualSkillSlot(slotKey: string): void {
    this.audio.unlock();
    if (this.externalFrozen || this.sim.paused || this.loadoutController.isBusy()) return;
    if (slotKey === 'HotbarPage') {
      this.pageToggle.press();
      return;
    }
    if (this.sim.weaponRules < 36 && this.sim.emptyQuickSlots.has(slotKey)) return;
    const kb=this.keybindings;
    if(slotKey==='Backstep')this.latchedKeys.add(kb.down);
    if(slotKey==='Air' && this.sim.player.state==='jump')slotKey='X';
    if(slotKey==='Air')this.airFollowup=1;
    const keyCode=slotKey==='X'?kb.attack:slotKey==='Z'?kb.skillZ:slotKey==='Space'?kb.space:
      ['Backstep','C','Air'].includes(slotKey)?kb.jump:Object.entries(this.keyToSlot).find(([,s])=>s===slotKey)?.[0];
    if (keyCode) {
      this.latchedKeys.add(keyCode);
    }
  }

  private emitTelemetry(): void {
    const t = this.frameStats.summary();
    this.bridge.onUiSync(t.fps, t.p95Ms, this.gamepadConnected, t.p99Ms);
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
    if (this.sim.paused) this.pageToggle.cancel();
    if (this.wasPaused && !this.sim.paused) {
      for (const code of this.pressedKeys) {
        this.suppressedUntilRelease.add(code);
      }
      this.latchedKeys.clear();this.commandKeys.clear();this.airFollowup=0;
      this.suppressGamepadUntilRelease = this.hasAnyGamepadFaceHeld();
    }
    this.wasPaused = this.sim.paused;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if(this.playback || this.externalFrozen || e.defaultPrevented || e.isComposing || (e.repeat && !this.pressedKeys.has(e.code)))return;
    if (this.sim.paused && e.target instanceof Element && e.target.closest('[data-menu-layer]')) {
      this.suppressedUntilRelease.add(e.code);
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const kb = this.keybindings;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', kb.up, kb.down, kb.left, kb.right, kb.space].includes(
        e.code
      )
    ) {
      e.preventDefault();
    }
    this.audio.unlock();
    if (e.code === 'Escape' && !e.repeat) {
      if (this.sim.paused) {
        this.resumeFromPause();
      } else {
        this.sim.setPaused(true, '手动暂停 (Esc)');
        this.wasPaused = true;
        this.emitTelemetry();
      }
      return;
    }
    this.pressedKeys.add(e.code);
    if (this.sim.paused) {
      this.suppressedUntilRelease.add(e.code);
      return;
    }
    if (!e.repeat) {
      if (this.loadoutController.isBusy()) return;
      if (
        e.code === 'KeyB' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !Object.values(kb).includes(e.code)
      ) {
        const nextWpnId = resolveNextDrillWeaponId(this.sim);
        if (nextWpnId) {
          e.preventDefault();
          void this.prepareLoadout({ weaponId: nextWpnId, keepCurrentWeapon: true }, () => {
            this.sim.cycleDrillWeapon();
            this.emitTelemetry();
          });
          return;
        }
      }
      if (this.sim.inputParser.preciseCommands && !this.suppressedUntilRelease.has(e.code)) this.commandKeys.press(e.code, kb);
      if (e.code === (kb.hotbarPageToggle ?? 'Backquote') && !this.suppressedUntilRelease.has(e.code)) {
        this.pageToggle.press();
      }
      this.latchedKeys.add(e.code);
    }
  };

  private syncRunners():void {
    this.fields.clear();
    const legacyRunners = this.sim.runners.filter((r) => !r.projectedFromUnifiedField);
    if(!this.worldArt || (!legacyRunners.length && !this.runnerSprites.size))return;
    for(const [id,sprite] of this.runnerSprites){
      if(!legacyRunners.some(r=>r.id===id)){
        sprite.destroy();this.runnerSprites.delete(id);
      }
    }
    for(const bot of legacyRunners){
      if(bot.kind==='zone'){fieldCircle(this.fields,bot,this.sim.tick);continue;}
      let sprite=this.runnerSprites.get(bot.id);
      if(!sprite){
        const key=bot.kind==='g_series_drone'?'drone':bot.kind==='ez8_bomb'?'kiln-mine':bot.kind==='familiar'?'spirit-fox':'robot';
        sprite=new Sprite(this.worldArt.objects.get(key));
        sprite.anchor.set(.5,1);sprite.height=bot.kind==='familiar'?50:bot.kind==='ez8_bomb'?29:34;
        sprite.scale.x=sprite.scale.y;
        this.runnerSprites.set(bot.id,sprite);this.worldLayer.addChild(sprite);
      }
      if (bot.kind === 'ez8_bomb') {
        const bomb = this.worldArt.timedBombArt;
        if (bomb.texture) sprite.texture = bomb.texture;
        sprite.anchor.set(.5, bomb.foot);
        sprite.scale.set(bomb.height / sprite.texture.height);
      }
      sprite.position.set(Math.round(bot.x),Math.round(bot.y-bot.z-(bot.fireCooldownTicks?0:Math.abs(Math.sin(this.sim.tick*.32))*2)));
      sprite.zIndex=Math.round(bot.y);
    }
  }

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
    this.suppressedUntilRelease.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.pressedKeys.clear();
    this.latchedKeys.clear();this.commandKeys.clear();this.airFollowup=0;
    this.suppressedUntilRelease.clear();
    this.gamepadDashSynth.reset();
    if (!this.sim.paused) {
      this.sim.setPaused(true, '离开窗口，练习已自动暂停');
      this.wasPaused = true;
      this.emitTelemetry();
    }
  };

  private handleGamepadConnected = (): void => {
    this.gamepadConnected = true;
    this.emitTelemetry();
  };

  private handleGamepadDisconnected = (): void => {
    const stillConnected = this.findConnectedGamepad() !== null;
    this.gamepadConnected = stillConnected;
    if (!stillConnected) {
      this.gamepadMapper.reset();
      this.gamepadDashSynth.reset();
      if (!this.sim.paused) {
        this.sim.setPaused(true, '手柄已断开，练习已自动暂停');
        this.wasPaused = true;
      }
    }
    this.emitTelemetry();
  };

  private isKeyActive(code: string, includeLatched: boolean): boolean {
    if (this.suppressedUntilRelease.has(code)) return false;
    return this.pressedKeys.has(code) || (includeLatched && this.latchedKeys.has(code));
  }

  private onStartChange=():void=>{
    if(!this.destroyed && !this.playback)this.pollGamepadPauseEdge();
  };

  private pollGamepadPauseEdge(): void {
    const pad = this.findConnectedGamepad();
    this.gamepadConnected = pad !== null;
    const startNow = Boolean(pad?.buttons[9]?.pressed);
    if (startNow && !this.prevGamepadStart && !this.externalFrozen && document.hasFocus() && !document.hidden &&
        !document.querySelector('[data-menu-layer="settings"],[data-menu-layer="decision"],[data-menu-layer="gear"],.save-blocker')) {
      if (this.sim.paused) {
        this.resumeFromPause();
      } else {
        this.sim.setPaused(true, '手柄 Start 暂停');
        this.wasPaused = true;
        this.emitTelemetry();
      }
    }
    this.prevGamepadStart = startNow;
  }

  private collectCurrentInput(includeLatched: boolean): RawInputState {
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
      if (this.isKeyActive(code, includeLatched)) {
        kbRaw.quickSlots[slot] = true;
      }
    }

    if (this.sim.inputParser.preciseCommands) this.commandKeys.sample(kbRaw);
    const pad = this.findConnectedGamepad();
    let gpInput: RawInputState | null = null;
    let axisX = 0;
    let stickL3 = false;
    if (pad) {
      this.gamepadConnected = true;
      axisX = pad.axes[0] ?? 0;
      stickL3 = Boolean(pad.buttons[10]?.pressed);
      const snap: GamepadButtonsSnapshot = {
        left: axisX < -0.35,
        right: axisX > 0.35,
        up: (pad.axes[1] ?? 0) < -0.35,
        down: (pad.axes[1] ?? 0) > 0.35,
        axisX,
        stickL3,
        faceX: Boolean(pad.buttons[2]?.pressed),
        faceY: Boolean(pad.buttons[3]?.pressed),
        faceA: Boolean(pad.buttons[0]?.pressed),
        faceB: Boolean(pad.buttons[1]?.pressed),
        utility: Boolean(pad.buttons[7]?.pressed || (pad.buttons[7]?.value ?? 0) > 0.4),
        lb: Boolean(pad.buttons[4]?.pressed),
        rb: Boolean(pad.buttons[5]?.pressed),
        lt: Boolean(pad.buttons[6]?.pressed || (pad.buttons[6]?.value ?? 0) > 0.4),
        dpadUp: Boolean(pad.buttons[12]?.pressed),
        dpadDown: Boolean(pad.buttons[13]?.pressed),
        dpadLeft: Boolean(pad.buttons[14]?.pressed),
        dpadRight: Boolean(pad.buttons[15]?.pressed),
        start: Boolean(pad.buttons[9]?.pressed),
      };
      if (this.suppressGamepadUntilRelease) {
        const anyFace = snap.faceX || snap.faceY || snap.faceA || snap.faceB;
        if (!anyFace) {
          this.suppressGamepadUntilRelease = false;
        } else {
          this.gamepadDashSynth.reset();
          return kbRaw;
        }
      }
      gpInput = this.gamepadMapper.mapToRawInput(snap, this.sim.weaponRules);
    }
    return this.gamepadDashSynth.step(this.sim.tick, kbRaw, gpInput, {
      connected: Boolean(pad && !this.suppressGamepadUntilRelease),
      blocked: this.sim.paused || this.externalFrozen || !document.hasFocus(),
      axisX,
      stickL3,
      currentDashDir: this.sim.inputParser.dashDir,
    });
  }

  private snapshotPrevPositions(): void {
    this.prevPlayerPos.x = this.sim.player.x;
    this.prevPlayerPos.y = this.sim.player.y;
    this.prevPlayerPos.z = this.sim.player.z;
    this.prevEnemyPos.x = this.sim.enemy.x;
    this.prevEnemyPos.y = this.sim.enemy.y;
    this.prevEnemyPos.z = this.sim.enemy.z;
  }

  private loop = (nowMs: number): void => {
    if (this.destroyed) return;
    const rawDtMs = Math.max(0.1, nowMs - this.lastTimeMs);
    this.lastTimeMs = nowMs;

    this.frameStats.mark(rawDtMs,performance.now(),this.sim.tick,document.hidden);
    const simDtMs = Math.min(rawDtMs, 100);

    if(!this.playback && !this.externalFrozen)this.pollGamepadPauseEdge();
    this.syncPauseReleaseLock();

    // Commit ready loadout swaps strictly at the logic step boundary and detach sprites before destroying old art
    let retiredArt: WorldArt | null = null;
    const committedLoadout = this.loadoutController.flushPendingCommit((nextArt, oldArt, commit) => {
      this.latchedKeys.clear();
      this.commandKeys.clear();
      this.pageToggle.cancel();
      commit();
      if (nextArt) {
        this.worldArt = nextArt;
        nextArt.setSimplifiedEffects(this.playOptions.simplifiedEffects);
        nextArt.warmupV34CombatSheets(this.sim.player.classId, vfxIdsForJob(this.sim.player.classId), { onDemand: true });
        if (this.stageBg && nextArt.scenes.get('dojo')) {
          this.stageBg.texture = nextArt.scenes.get('dojo')!;
        }
        this.actor?.setWorldArt(nextArt);
        this.spells?.setWorldArt(nextArt);
        this.enemyRenderer.setWorldArt(nextArt);
        this.projectileLayer.setSheetLoader(nextArt.v34Sheets);
        this.fieldLayer.setSheetLoader(nextArt.v34Sheets, nextArt.objects);
        this.fieldLayer.setActorSheet(nextArt.actors.get(this.sim.player.classId));
        this.shatterLayer.setSheetLoader(nextArt.v34Sheets);
        this.projectileLayer.clear();
        this.fieldLayer.clear();
        this.chargeAimLayer.clear();
        this.secondaryTriggerLayer.clear();
        this.shatterLayer.clear();
        this.blindVignetteLayer.clear();
        this.criticalOverlayLayer.clear();
        this.lastPlayerStrugglePulseTick = undefined;
        this.lastCancelFlashTick = undefined;
        for (const sprite of this.runnerSprites.values()) {
          sprite.destroy();
        }
        this.runnerSprites.clear();
        retiredArt = oldArt;
      }
      this.snapshotPrevPositions();
      this.accumulatorSec = 0;
    });
    if (committedLoadout) {
      this.emitTelemetry();
    }

    const loadoutBusy = this.loadoutController.isBusy();
    if (loadoutBusy) {
      this.accumulatorSec = 0;
    } else {
      this.accumulatorSec += simDtMs / 1000;
    }
    let firstSubStep = true;

    while (!loadoutBusy && this.accumulatorSec >= FIXED_DT - 1e-9) {
      if (this.externalFrozen) { this.accumulatorSec = 0; break; }
      if(this.playback && (this.sim.paused || this.sim.tick>=this.playback.total)) { this.accumulatorSec=0; break; }
      this.snapshotPrevPositions();
      const currentInput = this.playback ? this.playback.read(this.sim.tick) : this.collectCurrentInput(firstSubStep);
      if (!this.playback && !this.sim.paused) {
        const keyHeld = this.isKeyActive(this.keybindings.hotbarPageToggle ?? 'Backquote', false);
        currentInput.hotbarPageToggle = this.pageToggle.sample(keyHeld, !!currentInput.hotbarPageToggle);
      }
      if (firstSubStep) {
        this.latchedKeys.clear();
        firstSubStep = false;
      }
      if(!this.playback && this.airFollowup){
        if(this.airFollowup===2 && this.sim.player.state==='jump')currentInput.attack=true;
        this.airFollowup=this.airFollowup===1?2:0;
      }
      const evts = this.sim.step(currentInput);
      const setup = this.sim.player.classId + '/' + this.sim.enemy.def.id;
      if (setup !== this.effectSetup || this.lastTarget !== this.sim.enemy || this.sim.tick < this.lastSimTick) {
        const nextSession = `dojo_${++this.dojoSessionSeq}_${setup}`;
        this.spells?.clear();
        this.vfxLayer.clearNumbersAndBursts();
        this.projectileLayer.clear();
        this.fieldLayer.clear();
        this.chargeAimLayer.clear();
        this.secondaryTriggerLayer.clear();
        this.shatterLayer.clear();
        this.blindVignetteLayer.clear();
        this.criticalOverlayLayer.clear();
        this.actor?.clearTransientLocks();
        this.enemyRenderer.resetSession(nextSession);
        this.lastPlayerStrugglePulseTick = undefined;
        this.lastCancelFlashTick = undefined;
        this.awakeningController.resetSession(nextSession);
        this.effectSetup = setup;
        this.lastTarget = this.sim.enemy;
      }
      this.lastSimTick = this.sim.tick;
      if (evts.length > 0) {
        const prevAwkTotal = this.awakeningController.triggeredTotal;
        this.awakeningController.ingestEvents(
          evts,
          this.sim.player.classId,
          this.sim.classPack.skills,
          this.playOptions,
          this.sim.player.x,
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
              x: evt.x ?? this.sim.enemy.x,
              y: evt.y ?? this.sim.enemy.y,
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
        const remainder = this.spells?.ingest(evts, this.sim.player.classId, this.sim.classPack.skills, this.sim.player,this.sim.weapon.id) ?? evts;
        this.vfxLayer.ingestEvents(remainder, this.sim.classPack.skills);
        this.audio.handleEvents(evts, undefined, this.sim.tick * FIXED_DT * 1000);
      }
      this.audio.syncFirearm(
        this.sim.player,
        this.sim.weapon.weaponSubType,
        this.sim.tick * FIXED_DT * 1000
      );
      this.accumulatorSec -= FIXED_DT;
    }

    if (this.app) {
      const shake = this.sim.getScreenShake();
      if (!this.reduceShake && shake.ticks > 0 && !this.sim.paused) {
        const sx = (this.sim.rng.vfx.nextFloat() - 0.5) * shake.intensity * 2;
        const sy = (this.sim.rng.vfx.nextFloat() - 0.5) * shake.intensity * 1.4;
        this.app.stage.position.set(sx, sy);
      } else {
        this.app.stage.position.set(0, 0);
      }
    }

    const alpha = this.sim.paused ? 1 : clamp(this.accumulatorSec / FIXED_DT, 0, 1);
    const px = this.prevPlayerPos.x + (this.sim.player.x - this.prevPlayerPos.x) * alpha;
    const py = this.prevPlayerPos.y + (this.sim.player.y - this.prevPlayerPos.y) * alpha;
    const pz = this.prevPlayerPos.z + (this.sim.player.z - this.prevPlayerPos.z) * alpha;
    const ex = this.prevEnemyPos.x + (this.sim.enemy.x - this.prevEnemyPos.x) * alpha;
    const ey = this.prevEnemyPos.y + (this.sim.enemy.y - this.prevEnemyPos.y) * alpha;
    const ez = this.prevEnemyPos.z + (this.sim.enemy.z - this.prevEnemyPos.z) * alpha;

    const hasCriticalTell = Boolean(
      this.sim.telegraphs.length > 0 || (this.sim.enemy.berserkTelegraphTicks ?? 0) > 0,
    );
    const classArt = readClassArt(this.sim);
    this.actor?.sync(
      this.sim.player,
      this.sim.player.classId,
      this.sim.weapon.id,
      this.sim.weapon.weaponSubType,
      this.sim.tick,
      { x: px, y: py, z: pz },
      undefined,
      this.sim.weapon,
      0,
      this.sim.bladeCharges,
      this.sim.control,
      this.sim.technique,
      undefined,
      undefined,
      this.sim.professionActions.state,
      this.playOptions.simplifiedEffects,
      {
        basicAction: this.sim.getBasicActionRenderState(),
        classArt,
        castVisual: this.sim.getActiveCastVisualSnapshot(),
        transformVisual: this.sim.getActiveTransformVisualSnapshot(),
        airCast: this.sim.getAirCastVisualSnapshot(),
        cancelFlashTick: this.lastCancelFlashTick,
        protection: this.sim.getPlayerProtectionSnapshot(),
        struggleHint: this.sim.playerStruggleHint,
        lastStrugglePulseTick: this.lastPlayerStrugglePulseTick,
        criticalTellActive: hasCriticalTell,
        highContrast: this.playOptions.highContrast,
        reduceShake: this.reduceShake,
        sessionKey: this.effectSetup || 'dojo_0',
      },
    );
    this.fieldLayer.setActorSheet(this.worldArt?.actors.get(this.sim.player.classId));
    const bank=this.worldArt?.skillBanks.get(this.sim.player.classId);
    syncSkillLayers(this.sim, {
      field: this.fieldLayer, projectile: this.projectileLayer, secondary: this.secondaryTriggerLayer,
      aim: this.chargeAimLayer, actor: this.actor, bank,
    }, classArt, { x: px, y: py, z: pz }, this.sim.tick, this.playOptions.simplifiedEffects, this.playOptions.highContrast);
    this.spells?.sync(this.sim.tick,this.sim.tideTarget);
    this.shatterLayer.sync(this.sim.tick, this.playOptions.simplifiedEffects);
    this.syncRunners();
    this.enemyRenderer.sync(
      this.sim.enemy,
      this.sim.telegraphs,
      this.sim.tick,
      { x: ex, y: ey, z: ez },
      { protection: this.sim.getEnemyProtectionSnapshot(),
        player: { x:px, foot:py-pz, height:122*actorScale(this.sim.player.classId) } },
    );

    const playerBlind = (this.sim.player.statuses ?? []).find((s) => s.type === 'blind' && s.remainingTicks > 0);
    const blindSpec = this.blindVignetteLayer.sync({
      active: Boolean(playerBlind),
      remainingTicks: playerBlind?.remainingTicks ?? 0,
      playerWorldX: px,
      playerWorldY: py,
      playerZ: pz,
      worldOffsetX: 0,
      simplifiedEffects: this.playOptions.simplifiedEffects,
    });
    const allCriticalTells = this.collectCriticalActorTells(ex, ey, ez);
    const criticalTells: CriticalActorTell[] = blindSpec.visible ? allCriticalTells : [];
    this.criticalOverlayLayer.sync({
      active: blindSpec.visible,
      telegraphs: this.sim.telegraphs,
      actorTells: criticalTells,
      worldOffsetX: 0,
      tick: this.sim.tick,
      highContrast: this.playOptions.highContrast,
    });
    this.awakeningController.advanceDisplayMs(rawDtMs, this.sim.paused || this.externalFrozen);
    const awkState = this.awakeningController.getRenderState(
      this.sim.telegraphs,
      this.playOptions,
      0,
      allCriticalTells,
    );
    this.awakeningBackdropGfx.clear();
    if (awkState.visible && awkState.backdropAlpha > 0) {
      this.awakeningBackdropGfx
        .rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
        .fill({ color: 0x06040a, alpha: awkState.backdropAlpha });
    }

    this.vfxLayer.sync(this.sim, this.showHitboxes, this.fieldLayer.companionBounds);
    // Destroy retired WorldArt ONLY AFTER all display objects switched textures to the new bundle
    if (retiredArt) {
      (retiredArt as WorldArt).destroy();
      retiredArt = null;
    }

    this.uiSyncTimerMs += simDtMs;
    if (this.uiSyncTimerMs >= 50) {
      this.uiSyncTimerMs = 0;
      this.emitTelemetry();
    }

    this.frameStats.end(performance.now());
    this.rafId = requestAnimationFrame(this.loop);
  };
}
