import { JOB_LABELS_CN } from './jobNames';
import { caption } from '@core/displayNames';
import React, { useEffect, useRef, useState } from 'react';
import { actorScale } from '@render/actorScale';
import { paintKey,skillAtlasURL,skillFrames } from '@render/skillAtlas';
import {
  FIXED_DT,
  FIXED_FPS,
  LOCAL_DUEL_WORLD_WIDTH,
  LocalDuelEngine,
  type ClassId,
  type DuelFighterState,
  type SimulationConfigData,
  type WeaponSubType,
} from '@core/index';
import { rigOf } from '@core/voyages';
import { HERO_CELL } from '@render/lorienArt';
import {
  LOCOMOTION_SHEET_SPEC,
  getValidatedLocomotionSheet,
  resolveLocomotionFrame,
} from '@render/locomotionAtlas';
import { actorGrips } from '@render/worldArt';
import { SWORD_LOOKS } from '@render/swordForms';
import { masterCarryAngle } from '@render/weaponMasterArt';
import { artURL, gearURL, sceneURL, weaponArtId } from '@render/worldLooks';
import { resolveActionExtUrls, resolveJobActorUrl, resolveJobLocomotionUrls, resolveJobStanceUrl } from '@render/artRegistry';
import { lowSwingAngle, regularOffHand } from '@render/weaponMounts';
import { fitWeapon, ringCarry } from '@render/weaponFit';
import {
  ACTION_EXT_SPEC,
  getActionExtEntry,
  validateActionExtJobEntry,
  type ActionExtJobEntry,
} from '@render/v34SheetLoader';
import { carriesBehindBody, computeDuelCanvasBasicPoseTransform } from '@render/basicPoseFallback';
import { computeDuelProtectionRatios } from './V35ClassHud';
import {
  LocalDuelLobby,DuelKeys,
  mergeDuelInputs,
  nextGamepadConnectionToken,
  samplePhysicalGamepadDuelInput,
  type ConnectedGamepadDescriptor,
  type LocalDuelMatchSetup,
} from './LocalDuelLobby';

export interface LocalDuelViewProps {
  coreData: SimulationConfigData;
  initialP1JobId: ClassId;
  simplifiedEffects?: boolean;
  onExitToTown: () => void;
}

interface LoadedFighterArt {
  readonly jobId: ClassId;
  readonly weaponSubType: WeaponSubType;
  readonly weaponId: string;
  readonly actorImg: HTMLImageElement;
  readonly effectsImg: HTMLImageElement;
  readonly stanceImg: HTMLImageElement | null;
  readonly locomotionImg: HTMLImageElement | null;
  readonly actionExtImg: HTMLImageElement | null;
  readonly actionExtEntry: ActionExtJobEntry | null;
  readonly weaponImg: HTMLImageElement;
  readonly shieldImg: HTMLImageElement | null;
}

function loadImg(src: string): HTMLImageElement {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  return img;
}

function createFighterArt(jobId: ClassId, simplifiedEffects: boolean): LoadedFighterArt {
  const allowed = JOB_LABELS_CN[jobId]?.allowedWeapons ?? ['katana'];
  const weaponSubType: WeaponSubType = allowed[0] ?? 'katana';
  const weaponId = weaponArtId(undefined, weaponSubType);
  const validatedLoco = getValidatedLocomotionSheet(jobId);
  const extUrls = resolveActionExtUrls(jobId, simplifiedEffects);
  const extEntry = extUrls ? getActionExtEntry(jobId) : undefined;
  const extValid = Boolean(extUrls && extEntry && validateActionExtJobEntry(extEntry).valid);
  return {
    jobId,
    weaponSubType,
    weaponId,
    actorImg: loadImg(resolveJobActorUrl(jobId)),
    effectsImg: loadImg(skillAtlasURL(jobId)),
    stanceImg: actorGrips[rigOf(jobId) + '.special'] ? loadImg(resolveJobStanceUrl(jobId)) : null,
    locomotionImg: validatedLoco.sheet ? loadImg(resolveJobLocomotionUrls(jobId).body) : null,
    actionExtImg: extValid && extUrls ? loadImg(extUrls.body) : null,
    actionExtEntry: extValid && extEntry ? extEntry : null,
    weaponImg: loadImg(gearURL(weaponId)),
    shieldImg: jobId === 'elven_knight' ? loadImg(artURL('objects','leaf-shield')) : null,
  };
}

function isImageReady(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
}

function resolveActorFrameIndex(f: DuelFighterState, walkDist: number): number {
  if (f.action === 'downed') return 7;
  if (f.action === 'hitstun' || f.action === 'airborne' || f.action === 'clash_recover') return 5;
  if (f.action === 'jump') return 6;
  if (f.action === 'quick_rebound') return 2;
  if (f.action === 'grab') return 8;
  if (f.action === 'attack' || f.action === 'skill') {
    const spec = f.activeSkillSlot ? f.template.skills[f.activeSkillSlot] : null;
    if (!spec) return 3;
    if (f.actionTick < spec.startupTicks) return 2;
    if (f.actionTick < spec.startupTicks + spec.activeTicks) return 3;
    return 4;
  }
  if (f.action === 'walk' || f.action === 'dash') return Math.floor(walkDist / (f.action === 'dash' ? 24 : 34)) % 2;
  return 0;
}

export const LocalDuelView: React.FC<LocalDuelViewProps> = ({
  coreData,
  initialP1JobId,
  simplifiedEffects = false,
  onExitToTown,
}) => {
  const [setup, setSetup] = useState<LocalDuelMatchSetup | null>(null);
  const [engine, setEngine] = useState<LocalDuelEngine | null>(null);
  const [, setHudRev] = useState(0);
  const [spritesReady, setSpritesReady] = useState<{ p1: boolean; p2: boolean }>({
    p1: false,
    p2: false,
  });
  const [connectedPads, setConnectedPads] = useState<ConnectedGamepadDescriptor[]>([]);
  const [reconfirmNotice, setReconfirmNotice] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const padTokensRef = useRef<Map<number, string>>(new Map());
  const padLabelsRef = useRef<Map<number, string>>(new Map());
  const padStartHeldRef = useRef<Map<number, boolean>>(new Map());
  const padConfirmHeldRef = useRef<Map<number, boolean>>(new Map());
  // C03: Consume final reclaim confirm button press (A / Start) and keyboard confirm keys until physically released!
  const padConfirmLatchRef = useRef<Map<number, { swallowA: boolean; swallowStart: boolean }>>(new Map());
  const keyConfirmLatchRef = useRef<Set<string>>(new Set());
  const stageImgRef = useRef<HTMLImageElement | null>(null);
  const fighterArtRef = useRef<{ p1: LoadedFighterArt; p2: LoadedFighterArt } | null>(null);
  const motionTrackRef = useRef<{
    p1: { x: number; y: number; dist: number };
    p2: { x: number; y: number; dist: number };
  }>({
    p1: { x: 0, y: 0, dist: 0 },
    p2: { x: 0, y: 0, dist: 0 },
  });

  const startMatch = (nextSetup: LocalDuelMatchSetup) => {
    const tokenMap = new Map<number, string>();
    const labelMap = new Map<number, string>();
    for (const [idxStr, token] of Object.entries(nextSetup.gamepadTokensByIndex)) {
      tokenMap.set(Number(idxStr), token);
    }
    const rawPads =
      typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? navigator.getGamepads()
        : [];
    const initConnected: ConnectedGamepadDescriptor[] = [];
    for (const pad of rawPads) {
      if (!pad || !pad.connected) continue;
      let token = tokenMap.get(pad.index);
      if (!token) {
        token = nextGamepadConnectionToken(pad.id);
        tokenMap.set(pad.index, token);
      }
      const shortName = pad.id.trim().slice(0, 22) || '标准手柄';
      const label = `手柄 #${pad.index + 1} (${shortName})`;
      labelMap.set(pad.index, label);
      initConnected.push({ index: pad.index, id: pad.id, token, label });
    }
    padTokensRef.current = tokenMap;
    padLabelsRef.current = labelMap;
    padStartHeldRef.current.clear();
    padConfirmHeldRef.current.clear();
    padConfirmLatchRef.current.clear();
    // The same Start/A press used to join or start may still be held on the first combat frame.
    for(const pad of rawPads)if(pad?.connected){
      const swallowStart=!!pad.buttons[9]?.pressed,swallowA=!!pad.buttons[0]?.pressed;
      if(swallowStart||swallowA)padConfirmLatchRef.current.set(pad.index,{swallowStart,swallowA});
    }
    keyConfirmLatchRef.current.clear();
    setConnectedPads(initConnected.sort((a, b) => a.index - b.index));
    setReconfirmNotice(null);

    if (!stageImgRef.current) {
      stageImgRef.current = loadImg(sceneURL('dojo'));
    }
    const p1Art = createFighterArt(nextSetup.p1JobId, simplifiedEffects);
    const p2Art = createFighterArt(nextSetup.p2JobId, simplifiedEffects);
    fighterArtRef.current = { p1: p1Art, p2: p2Art };
    setSpritesReady({
      p1: isImageReady(p1Art.actorImg) && isImageReady(p1Art.weaponImg) && isImageReady(p1Art.effectsImg),
      p2: isImageReady(p2Art.actorImg) && isImageReady(p2Art.weaponImg) && isImageReady(p2Art.effectsImg),
    });

    const nextEngine = new LocalDuelEngine({
      coreData,
      p1JobId: nextSetup.p1JobId,
      p2JobId: nextSetup.p2JobId,
      seed: nextSetup.seed,
    });
    motionTrackRef.current = {
      p1: { x: nextEngine.p1.x, y: nextEngine.p1.y, dist: 0 },
      p2: { x: nextEngine.p2.x, y: nextEngine.p2.y, dist: 0 },
    };
    setSetup(nextSetup);
    setEngine(nextEngine);
  };

  useEffect(() => {
    if (!engine || !setup) return;
    const keys = pressedKeysRef.current;
    keys.clear();
    // A down/up pair can fit entirely between two 60 Hz ticks. Keep action
    // edges until the next simulation step, while movement stays level-triggered.
    const taps=new Set<string>();
    const buttons=new Set([setup.claimManager.p1Zone,setup.claimManager.p2Zone].flatMap(z=>
      [z.attack,z.skillZ,z.jump,z.grab,z.quickRebound,z.slotA,z.slotS,z.slotD,z.slotF]));

    const onKeyDown = (e: KeyboardEvent) => {
      if (keyConfirmLatchRef.current.has(e.code)) return;
      if ((e.code === 'Escape' || e.code === 'Backspace') && !e.repeat) {
        taps.clear();
        if (setup.claimManager.frozenByDisconnectSeat === null && setup.claimManager.areBothSeatsReady()) {
          engine.setPaused(!engine.paused, engine.paused ? null : '手动暂停（双方时钟冻结）');
          setHudRev((v) => v + 1);
        }
        return;
      }
      if(!e.repeat && buttons.has(e.code) && !engine.paused && setup.claimManager.areBothSeatsReady())taps.add(e.code);
      keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      keyConfirmLatchRef.current.delete(e.code);
    };
    const onBlur = () => {
      taps.clear();
      keys.clear();
      setup.claimManager.handleWindowBlur();
      if (!engine.paused && !engine.isMatchOver()) {
        engine.setPaused(true, '窗口失焦自动冻结双席');
        setHudRev((v) => v + 1);
      }
    };
    const onFocus = () => {
      setup.claimManager.handleWindowFocus();
    };
    const syncConnectedPadList = (rawPads: readonly (Gamepad | null)[]) => {
      const nextList: ConnectedGamepadDescriptor[] = [];
      for (const pad of rawPads) {
        if (!pad || !pad.connected) continue;
        const token = padTokensRef.current.get(pad.index);
        if (!token) continue;
        const shortName = pad.id.trim().slice(0, 22) || '标准手柄';
        const label = padLabelsRef.current.get(pad.index) ?? `手柄 #${pad.index + 1} (${shortName})`;
        padLabelsRef.current.set(pad.index, label);
        nextList.push({ index: pad.index, id: pad.id, token, label });
      }
      nextList.sort((a, b) => a.index - b.index);
      setConnectedPads((prev) => {
        if (
          prev.length === nextList.length &&
          prev.every((p, i) => p.index === nextList[i]!.index && p.token === nextList[i]!.token)
        ) {
          return prev;
        }
        return nextList;
      });
    };
    const onGamepadConnected = (e: GamepadEvent) => {
      if (!padTokensRef.current.has(e.gamepad.index)) {
        const token = nextGamepadConnectionToken(e.gamepad.id);
        const shortName = e.gamepad.id.trim().slice(0, 22) || '标准手柄';
        padTokensRef.current.set(e.gamepad.index, token);
        padLabelsRef.current.set(e.gamepad.index, `手柄 #${e.gamepad.index + 1} (${shortName})`);
        const rawPads =
          typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
            ? navigator.getGamepads()
            : [];
        syncConnectedPadList(rawPads);
        setHudRev((v) => v + 1);
      }
    };
    const triggerPadDisconnect = (padIndex: number, fallbackId: string) => {
      const token = padTokensRef.current.get(padIndex) ?? fallbackId;
      padTokensRef.current.delete(padIndex);
      padLabelsRef.current.delete(padIndex);
      padStartHeldRef.current.delete(padIndex);
      padConfirmHeldRef.current.delete(padIndex);
      padConfirmLatchRef.current.delete(padIndex);
      const seat = setup.claimManager.handleDeviceDisconnect(token);
      if (seat !== null && !engine.isMatchOver()) {
        taps.clear();
        engine.setPaused(true, `${seat}P 手柄断开，已冻结双方计时与输入（请重连原手柄或改用键盘重领，并由双席回中确认）`);
        setReconfirmNotice(null);
        setHudRev((v) => v + 1);
      }
      const rawPads =
        typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
          ? navigator.getGamepads()
          : [];
      syncConnectedPadList(rawPads);
    };
    const onGamepadDisconnected = (e: GamepadEvent) => {
      triggerPadDisconnect(e.gamepad.index, e.gamepad.id);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('gamepadconnected', onGamepadConnected);
    window.addEventListener('gamepaddisconnected', onGamepadDisconnected);

    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;
    let frameCount = 0;

    const sampleCombinedSeatInputs = () => {
      const kb = setup.claimManager.sampleDualKeyboard(keys);
      let p1 = { ...kb.p1 };
      let p2 = { ...kb.p2 };

      const rawPads =
        typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
          ? navigator.getGamepads()
          : [];
      const activeIndices = new Set<number>();

      for (const pad of rawPads) {
        if (!pad || !pad.connected) continue;
        activeIndices.add(pad.index);
        let token = padTokensRef.current.get(pad.index);
        if (!token) {
          token = nextGamepadConnectionToken(pad.id);
          const shortName = pad.id.trim().slice(0, 22) || '标准手柄';
          padTokensRef.current.set(pad.index, token);
          padLabelsRef.current.set(pad.index, `手柄 #${pad.index + 1} (${shortName})`);
        }

        const aPressed = Boolean(pad.buttons[0]?.pressed);
        const startPressed = Boolean(pad.buttons[9]?.pressed);

        // C03: Clear latched confirm-button suppression ONLY after each button has physically returned to unpressed!
        const latch = padConfirmLatchRef.current.get(pad.index);
        if (latch) {
          if (!aPressed) latch.swallowA = false;
          if (!startPressed) latch.swallowStart = false;
          if (!latch.swallowA && !latch.swallowStart) {
            padConfirmLatchRef.current.delete(pad.index);
          }
        }

        // R18 & C03: While awaiting dual-seat neutral re-confirmation after a disconnect, allow each claimed pad
        // to confirm its OWN seat via A/Start when neutral, strictly consuming the confirming press until release!
        const confirmPressed = aPressed || startPressed;
        const wasConfirm = padConfirmHeldRef.current.get(pad.index) ?? false;
        padConfirmHeldRef.current.set(pad.index, confirmPressed);
        const padNeutral =
          Math.abs(pad.axes[0] ?? 0) < 0.25 &&
          Math.abs(pad.axes[1] ?? 0) < 0.25 &&
          !pad.buttons[12]?.pressed &&
          !pad.buttons[13]?.pressed &&
          !pad.buttons[14]?.pressed &&
          !pad.buttons[15]?.pressed;

        if (
          setup.claimManager.frozenByDisconnectSeat === null &&
          !setup.claimManager.areBothSeatsReady() &&
          confirmPressed &&
          !wasConfirm
        ) {
          const ownerSeat =
            setup.claimManager.seat1?.deviceToken === token
              ? 1
              : setup.claimManager.seat2?.deviceToken === token
                ? 2
                : null;
          if (ownerSeat !== null) {
            if (!padNeutral) {
              setReconfirmNotice(`${ownerSeat}P 摇杆/方向尚未回中，请先松开方向后再按确认。`);
            } else {
              const res = setup.claimManager.confirmSeat(ownerSeat, token);
              if (res.ok) {
                setReconfirmNotice(null);
                // C03: Latch pressed confirm buttons & consume Start rising edge so same press never jumps or re-pauses!
                padConfirmLatchRef.current.set(pad.index, {
                  swallowA: aPressed,
                  swallowStart: startPressed,
                });
                padStartHeldRef.current.set(pad.index, startPressed);
                if (setup.claimManager.areBothSeatsReady()) {
                  engine.setPaused(false, null);
                }
                setHudRev((v) => v + 1);
                continue;
              }
            }
          }
        }

        // Start button toggles pause only if both seats are confirmed, not latched from recovery confirm, and owns a seat
        const wasStart = padStartHeldRef.current.get(pad.index) ?? false;
        padStartHeldRef.current.set(pad.index, startPressed);
        const activeLatch = padConfirmLatchRef.current.get(pad.index);
        if (
          startPressed &&
          !wasStart &&
          !activeLatch?.swallowStart &&
          setup.claimManager.frozenByDisconnectSeat === null &&
          setup.claimManager.areBothSeatsReady() &&
          (setup.claimManager.seat1?.deviceToken === token ||
            setup.claimManager.seat2?.deviceToken === token)
        ) {
          taps.clear();
          engine.setPaused(!engine.paused, engine.paused ? null : '手柄暂停（双方时钟冻结）');
          setHudRev((v) => v + 1);
        }

        const padInput = samplePhysicalGamepadDuelInput(pad);
        if (activeLatch?.swallowA) {
          padInput.jump = false;
        }
        const routed = setup.claimManager.routeInputByDeviceToken(token, padInput);
        if (routed.seat === 1) p1 = mergeDuelInputs(p1, routed.input);
        else if (routed.seat === 2) p2 = mergeDuelInputs(p2, routed.input);
      }

      // Catch disconnects even if browser omitted gamepaddisconnected event
      for (const idx of Array.from(padTokensRef.current.keys())) {
        if (!activeIndices.has(idx)) {
          triggerPadDisconnect(idx, `pad_missing_${idx}`);
        }
      }
      syncConnectedPadList(rawPads);

      return { p1, p2 };
    };

    const drawFighterSprite = (
      ctx: CanvasRenderingContext2D,
      f: DuelFighterState,
      art: LoadedFighterArt | undefined,
      walkDist: number,
    ) => {
      const isP1 = f.seat === 1;
      const primaryColor = isP1 ? '#4dabf7' : '#ff6b6b';
      const marker = isP1 ? '▲ 1P' : '◆ 2P';
      const bodyY = f.y - f.z;
      const stature=actorScale(f.template.jobId);

      // Ground elliptical shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.beginPath();
      ctx.ellipse(f.x, f.y + 4, 34, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      // Color + shape seat ring on floor (triangle cue for 1P, diamond cue for 2P)
      ctx.save();
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y + 4, 38, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const actorLoaded = isImageReady(art?.actorImg);
      const locoLoaded = isImageReady(art?.locomotionImg);
      const extLoaded = Boolean(
        isImageReady(art?.actionExtImg) &&
          art?.actionExtImg?.naturalWidth === ACTION_EXT_SPEC.sheetWidth &&
          art?.actionExtImg?.naturalHeight === ACTION_EXT_SPEC.sheetHeight,
      );
      const weaponLoaded = isImageReady(art?.weaponImg);

      // F21 + V34 (ADR-3): Render packaged character, locomotion, and optional action-ext sheets (single-pass facing mirror).
      if (art && actorLoaded) {
        const mappedState =
          f.action === 'walk'
            ? 'walk'
            : f.action === 'dash'
              ? 'dash'
              : f.action === 'jump'
                ? 'jump'
                : f.action === 'downed'
                  ? 'downed'
                  : f.action === 'quick_rebound'
                    ? 'quick_rebound'
                    : 'idle';
        // Since V34 duel physics integrates velocity in pixels/second with FIXED_DT.
        const verticalSpeed = engine.weaponRules >= 34 ? f.vz : f.vz * 60;
        // V34 ADR-3 scope: backstep (slots 0..1) via optional action-ext or procedural fallback
        const duelBasicPose = f.backstep
          ? computeDuelCanvasBasicPoseTransform(
              {
                job: art.jobId,
                state: mappedState,
                facing: f.facing,
                z: f.z,
                vz: verticalSpeed,
                tick: engine.tick,
                rawTick: f.backstepTicks,
                totalTicks: 16,
                isBackstep: true,
              },
              {
                actionExtEntry: art.actionExtEntry,
                hasActionExtSheet: extLoaded,
              },
            )
          : null;
        const locoRes =
          !duelBasicPose &&
          locoLoaded &&
          (f.action === 'walk' ||
            f.action === 'dash' ||
            f.action === 'jump' ||
            f.action === 'quick_rebound' ||
            f.action === 'downed')
            ? resolveLocomotionFrame(
                art.jobId,
                {
                  state: mappedState,
                  distanceTravelledPx: walkDist,
                  facing: f.facing,
                  vz: verticalSpeed,
                  z: f.z,
                  downedTicks: Math.max(0, 28 - f.downedTicks),
                  downDurationTicks: 28,
                  quickReboundTicks: f.quickReboundTicks,
                  hitstopFrozen: false,
                },
                true,
              )
            : null;

        let srcImg: CanvasImageSource = art.actorImg;
        let sx = 0;
        let sy = 0;
        let sw = HERO_CELL.w;
        let sh = HERO_CELL.h;
        let footX = HERO_CELL.w / 2;
        let footY = HERO_CELL.foot;
        let gripX = 24;
        let gripY = -54;
        let extraWeaponAngle = 0;
        let hideWeapon = false;
        let poseOffsetY = 0;
        let poseRotRad = 0;
        let poseScaleX = 1;
        let poseScaleY = 1;
        let overrideWeaponAngle: number | undefined;
        let secondHand: readonly [number,number] | undefined;
        let regularPose = -1;

        if (duelBasicPose && duelBasicPose.useActionExtSheet && extLoaded && art.actionExtImg) {
          srcImg = art.actionExtImg;
          const idx = duelBasicPose.extFrameIndex;
          sw = ACTION_EXT_SPEC.cellWidth;
          sh = ACTION_EXT_SPEC.cellHeight;
          sx = (idx % ACTION_EXT_SPEC.cols) * sw;
          sy = Math.floor(idx / ACTION_EXT_SPEC.cols) * sh;
          footX = ACTION_EXT_SPEC.footX;
          footY = ACTION_EXT_SPEC.footY;
          gripX = duelBasicPose.gripLocal?.[0] ?? 24;
          gripY = duelBasicPose.gripLocal?.[1] ?? -54;
          secondHand = art.actionExtEntry?.frames[idx]?.offHand;
          hideWeapon = !duelBasicPose.weaponVisible;
          overrideWeaponAngle = duelBasicPose.weaponAngleRad;
        } else if (locoRes && locoRes.useLocomotionSheet && locoLoaded) {
          srcImg = art.locomotionImg!;
          const idx = locoRes.frameIndex;
          sw = LOCOMOTION_SHEET_SPEC.cellWidth;
          sh = LOCOMOTION_SHEET_SPEC.cellHeight;
          sx = (idx % LOCOMOTION_SHEET_SPEC.cols) * sw;
          sy = Math.floor(idx / LOCOMOTION_SHEET_SPEC.cols) * sh;
          footX = LOCOMOTION_SHEET_SPEC.footX;
          footY = LOCOMOTION_SHEET_SPEC.footY;
          gripX = locoRes.gripWorldOffset.x * f.facing; // restore local right-facing offset before ctx.scale(f.facing, 1)
          gripY = locoRes.gripWorldOffset.y;
          if (locoRes.offHandWorldOffset) secondHand = [locoRes.offHandWorldOffset.x * f.facing, locoRes.offHandWorldOffset.y];
          extraWeaponAngle = locoRes.weaponAngle * f.facing;
          hideWeapon = locoRes.phase === 'getup' && idx < 18;
        } else {
          const rig = rigOf(art.jobId);
          let grips = actorGrips[rig] ?? actorGrips.weapon_master ?? [[24, -54]];
          const requested = resolveActorFrameIndex(f, walkDist);
          const stance = actorGrips[rig + '.special'];
          // Frames 6–11 are on a second sheet. Clamping 8 to 5 made a
          // grappling fighter use the hit-reaction body and wrist.
          const alternate = requested >= 6 && !!stance?.[requested - 6] && isImageReady(art.stanceImg);
          if (alternate) {
            srcImg = art.stanceImg!;
            grips = stance;
          }
          const idx = alternate ? requested - 6 : Math.min(requested, grips.length - 1);
          regularPose = alternate ? requested : idx;
          sx = (idx % 3) * sw;
          sy = Math.floor(idx / 3) * sh;
          const g = grips[idx] ?? grips[0] ?? [24, -54];
          gripX = g[0] ?? 24;
          gripY = g[1] ?? -54;
          secondHand = regularOffHand(art.jobId,regularPose);
          hideWeapon = f.action === 'downed';
          if (duelBasicPose) {
            poseOffsetY = duelBasicPose.offsetY;
            poseRotRad = duelBasicPose.rotationRad;
            poseScaleX = duelBasicPose.scaleX;
            poseScaleY = duelBasicPose.scaleY;
            hideWeapon = !duelBasicPose.weaponVisible;
            overrideWeaponAngle = duelBasicPose.weaponAngleRad;
          } else if (f.action === 'dash') {
            poseRotRad = 0.08;
          }
        }

        ctx.save();
        ctx.translate(f.x, bodyY + poseOffsetY);
        ctx.scale(f.facing * stature * poseScaleX, stature * poseScaleY);
        if (poseRotRad !== 0) ctx.rotate(poseRotRad);
        ctx.imageSmoothingEnabled = false;

        if (f.invulnTicks > 0 && Math.floor(engine.tick / 3) % 2 === 0) {
          ctx.globalAlpha = 0.72;
        }

        const twin = art.weaponSubType === 'twin_blade';
        const sourceHeight = Math.floor(art.weaponImg.naturalHeight / (twin ? 2 : 1));
        const fit = fitWeapon(art.jobId,art.weaponSubType,art.weaponId,
          {width:art.weaponImg.naturalWidth,height:sourceHeight});
        const ringAngle = ringCarry(fit.ring, gripX, !!duelBasicPose?.useActionExtSheet, regularPose);
        const tucked = duelBasicPose?.useActionExtSheet
          ? carriesBehindBody(art.jobId, duelBasicPose.extFrameIndex) : ringAngle !== undefined;
        const drawBody = () => ctx.drawImage(srcImg, sx, sy, sw, sh, -footX, -footY, sw, sh);
        if (!tucked || !weaponLoaded || hideWeapon) drawBody();

        // Draw real packaged weapon sprite at character hand grip socket
        if (weaponLoaded && !hideWeapon) {
          const { hand: prop, width: drawW, firing, fist } = fit;
          const form = art.jobId === 'weapon_master' ? fit.form : null;
          const held = art.weaponImg;
          const drawH = sourceHeight * drawW / held.naturalWidth;
          const anchorX = fit.anchorX * drawW;
          const anchorY = fit.anchorY * drawH;
          const carry = form && locoRes?.useLocomotionSheet ? masterCarryAngle(form,locoRes.phase) : undefined;
          const baseAngle =
            overrideWeaponAngle !== undefined
              ? overrideWeaponAngle
              : (carry ?? prop?.angle ?? (form && f.action === 'idle' ? SWORD_LOOKS[form].angles[0] : -0.25)) +
                extraWeaponAngle;
          const swingOffset =
            f.action === 'attack' || f.action === 'skill'
              ? f.actionTick < (f.activeSkillSlot ? f.template.skills[f.activeSkillSlot].startupTicks : 4)
                ? -0.65
                : 0.55
              : 0;

          ctx.save();
          ctx.translate(gripX, gripY);
          const angle = baseAngle + swingOffset;
          ctx.rotate(ringAngle ?? (!firing && !fist && (regularPose === 2 || regularPose === 3)
            ? lowSwingAngle(angle, 0, (f.z + 4) / stature - gripY, drawW - anchorX, drawH - anchorY)
            : angle));
          ctx.imageSmoothingEnabled=true;
          ctx.drawImage(held,0,0,art.weaponImg.naturalWidth,sourceHeight,-anchorX,-anchorY,drawW,drawH);
          ctx.restore();
          if (tucked) drawBody();
          else if (!fist || art.weaponSubType === 'tonfa')
            ctx.drawImage(srcImg, sx + footX + gripX - 4, sy + footY + gripY - 4, 9, 9, gripX - 4, gripY - 4, 9, 9);
          if (secondHand && (twin || isImageReady(art.shieldImg))) {
            ctx.save();
            ctx.translate(secondHand[0],secondHand[1]);
            ctx.rotate(twin ? (duelBasicPose?.useActionExtSheet && gripX < 0 && secondHand[0] > gripX ? -.24 : -2.5) : -.12);
            if (twin) {
              ctx.imageSmoothingEnabled=true;
              ctx.drawImage(held,0,sourceHeight,art.weaponImg.naturalWidth,sourceHeight,-anchorX,-anchorY,drawW,drawH);
            }
            else if (art.shieldImg) {
              const width = art.shieldImg.naturalWidth * 43 / art.shieldImg.naturalHeight;
              ctx.drawImage(art.shieldImg,-width/2,-21.5,width,43);
            }
            ctx.restore();
          }
        }

        // The attack arc stays in duel coordinates, independent of stature.
        ctx.scale(1/stature,1/stature);
        // Use the same authored ID as the 2P template, including its grab substitution.
        if (f.action === 'attack' || f.action === 'skill' || f.action === 'grab') {
          const spec = f.activeSkillSlot ? f.template.skills[f.activeSkillSlot] : null;
          if (
            spec &&
            f.actionTick >= spec.startupTicks &&
            f.actionTick <= spec.startupTicks + spec.activeTicks + 2
          ) {
            ctx.save();
            const key=paintKey(spec.skillId);
            const strip=key&&skillFrames(f.template.jobId)[key];
            if (strip && isImageReady(art.effectsImg)) {
              const pct=(f.actionTick-spec.startupTicks)/(spec.activeTicks+3);
              const i=Math.min(strip.length-1,Math.floor(pct*strip.length));
              const [x,y,w,h]=strip[i];
              const width=Math.min(228,Math.max(78,spec.reachX));
              const scale=Math.min(width/w,119/h);
              const near=key==='muzzle'||key==='bullet';
              ctx.globalAlpha*=.87;
              ctx.drawImage(art.effectsImg,x,y,w,h,near?58:9,-57-h*scale/2,w*scale,h*scale);
            }
            ctx.restore();
          }
        }

        ctx.restore();
      } else {
        // Seat crest while the actor atlas decodes.
        ctx.save();
        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(f.x,bodyY-46,24,engine.tick*.08,engine.tick*.08+Math.PI*1.7);
        ctx.stroke();
        ctx.fillStyle=primaryColor;
        ctx.font='bold 16px sans-serif';
        ctx.textAlign='center';
        ctx.fillText(isP1?'1P':'2P',f.x,bodyY-40);
        ctx.restore();
      }

      // Keep the two seat labels on opposite sides during contact and cross-ups.
      const other=isP1?engine.p2:engine.p1;
      const close=Math.abs(other.x-f.x)<166 && Math.abs(bodyY-(other.y-other.z))<44;
      const left=f.x<other.x || (f.x===other.x && isP1);
      const middle=Math.max(170,Math.min(LOCAL_DUEL_WORLD_WIDTH-170,(f.x+other.x)*.5));
      const labelX=close?middle+(left?-84:84):Math.max(80,Math.min(LOCAL_DUEL_WORLD_WIDTH-80,f.x));
      const labelY=bodyY-119*stature;
      if(close){
        ctx.strokeStyle=primaryColor;
        ctx.lineWidth=1.5;
        ctx.beginPath();
        ctx.moveTo(labelX,labelY+4);
        ctx.lineTo(f.x,labelY+14);
        ctx.stroke();
      }
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0d0912';
      ctx.fillText(`${marker} · ${caption(f.template.displayName)}`, labelX + 1, labelY+1,156);
      ctx.fillStyle = primaryColor;
      ctx.fillText(`${marker} · ${caption(f.template.displayName)}`, labelX, labelY,156);
      if (f.action === 'quick_rebound') {
        ctx.fillStyle = '#ffe066';
        ctx.fillText('受身无敌', labelX, labelY-18);
      } else if (f.action === 'hitstun' || f.action === 'airborne') {
        ctx.fillStyle = '#ffa94d';
        ctx.fillText(f.action === 'airborne' ? '浮空受击' : '受击硬直', labelX, labelY-18);
      }

      // V35 HUD: In-world blue (airborne) / gold (standing) symmetric protection gauge bars
      const prot = computeDuelProtectionRatios(f, {
        floatingCapRatio: engine.protection.airThresholdRatio,
        standingCapRatio: engine.protection.groundThresholdRatio,
      });
      const activeBars: Array<{ pct: number; color: string; flash: boolean }> = [];
      if (prot.airPct > 0.01 || prot.airTriggered) {
        activeBars.push({ pct: prot.airPct, color: '#4db8ff', flash: prot.airTriggered });
      }
      if (prot.standPct > 0.01 || prot.standTriggered) {
        activeBars.push({ pct: prot.standPct, color: '#ffe054', flash: prot.standTriggered });
      }
      if (activeBars.length > 0) {
        const barW = 48;
        const baseY = labelY + 8;
        ctx.save();
        activeBars.forEach((b, idx) => {
          const by = baseY + idx * 6;
          ctx.fillStyle = 'rgba(18, 13, 26, 0.84)';
          ctx.fillRect(labelX - barW / 2, by, barW, 4);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
          ctx.lineWidth = 1;
          ctx.strokeRect(labelX - barW / 2, by, barW, 4);
          ctx.fillStyle = b.flash ? '#ffffff' : b.color;
          ctx.fillRect(labelX - barW / 2, by, Math.max(2, barW * b.pct), 4);
        });
        ctx.restore();
      }
    };

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, LOCAL_DUEL_WORLD_WIDTH, 720);
      // Real Fengzhen Martial Dojo stage backdrop with graceful gradient backing
      const grad = ctx.createLinearGradient(0, 0, 0, 720);
      grad.addColorStop(0, '#1e1628');
      grad.addColorStop(0.42, '#2d2138');
      grad.addColorStop(0.43, '#3b2e28');
      grad.addColorStop(1, '#221916');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LOCAL_DUEL_WORLD_WIDTH, 720);

      if (isImageReady(stageImgRef.current)) {
        ctx.save();
        ctx.globalAlpha = 0.92;
        ctx.drawImage(stageImgRef.current, 0, 0, LOCAL_DUEL_WORLD_WIDTH, 720);
        ctx.restore();
      }

      // Center dojo ring lines
      ctx.strokeStyle = 'rgba(255, 212, 59, 0.34)';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 280, LOCAL_DUEL_WORLD_WIDTH - 96, 300);
      ctx.beginPath();
      ctx.moveTo(LOCAL_DUEL_WORLD_WIDTH / 2, 280);
      ctx.lineTo(LOCAL_DUEL_WORLD_WIDTH / 2, 580);
      ctx.stroke();

      // Depth-sorted rendering of both independent fighters
      const fighters = [engine.p1, engine.p2].sort((a, b) => a.y - b.y);
      const arts = fighterArtRef.current;
      for (const f of fighters) {
        const art = f.seat === 1 ? arts?.p1 : arts?.p2;
        const dist = f.seat === 1 ? motionTrackRef.current.p1.dist : motionTrackRef.current.p2.dist;
        drawFighterSprite(ctx, f, art, dist);
      }
    };

    const tickLoop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      // Always sample gamepads even while paused so disconnect/reconnect & Start resume work immediately!
      const sampled = sampleCombinedSeatInputs();
      if(engine.paused || engine.isMatchOver())taps.clear();
      if (!engine.paused && !engine.isMatchOver()) {
        acc += dt;
        while (acc >= FIXED_DT - 1e-9) {
          if(taps.size){
            const edge=setup.claimManager.sampleDualKeyboard(taps);
            taps.clear();
            engine.step(mergeDuelInputs(sampled.p1,edge.p1),mergeDuelInputs(sampled.p2,edge.p2));
          }else engine.step(sampled.p1, sampled.p2);
          // Accumulate real walked distance per fighter for locomotion animation cadence
          for (const seat of ['p1', 'p2'] as const) {
            const f = engine[seat];
            const tr = motionTrackRef.current[seat];
            const d = Math.hypot(f.x - tr.x, f.y - tr.y);
            if (f.action === 'walk') tr.dist += d;
            tr.x = f.x;
            tr.y = f.y;
          }
          acc -= FIXED_DT;
          if (engine.isMatchOver()) break;
        }
      }

      renderFrame();
      frameCount += 1;
      if (frameCount % 4 === 0 || engine.isMatchOver()) {
        const arts = fighterArtRef.current;
        const p1Ok = Boolean(arts && isImageReady(arts.p1.actorImg) && isImageReady(arts.p1.weaponImg));
        const p2Ok = Boolean(arts && isImageReady(arts.p2.actorImg) && isImageReady(arts.p2.weaponImg));
        setSpritesReady((prev) => (prev.p1 === p1Ok && prev.p2 === p2Ok ? prev : { p1: p1Ok, p2: p2Ok }));
        setHudRev((v) => v + 1);
      }
      rafId = window.requestAnimationFrame(tickLoop);
    };
    rafId = window.requestAnimationFrame(tickLoop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('gamepadconnected', onGamepadConnected);
      window.removeEventListener('gamepaddisconnected', onGamepadDisconnected);
      keys.clear();
    };
  }, [engine, setup]);

  if (!setup || !engine) {
    return (
      <LocalDuelLobby
        coreData={coreData}
        initialP1JobId={initialP1JobId}
        onStartDuel={startMatch}
        onExit={onExitToTown}
      />
    );
  }

  const p1Pct = Math.round((engine.p1.hp / engine.p1.maxHp) * 100);
  const p2Pct = Math.round((engine.p2.hp / engine.p2.maxHp) * 100);
  const p1Prot = computeDuelProtectionRatios(engine.p1, {
    floatingCapRatio: engine.protection.airThresholdRatio,
    standingCapRatio: engine.protection.groundThresholdRatio,
  });
  const p2Prot = computeDuelProtectionRatios(engine.p2, {
    floatingCapRatio: engine.protection.airThresholdRatio,
    standingCapRatio: engine.protection.groundThresholdRatio,
  });
  const secLeft = Math.ceil(engine.remainingTicks / FIXED_FPS);
  const disconnectedSeat = setup.claimManager.frozenByDisconnectSeat;
  const awaitingDualReconfirm =
    disconnectedSeat === null && !setup.claimManager.areBothSeatsReady();
  const otherSeatToken =
    disconnectedSeat === 1
      ? setup.claimManager.seat2?.deviceToken
      : disconnectedSeat === 2
        ? setup.claimManager.seat1?.deviceToken
        : null;
  const reclaimablePads =
    disconnectedSeat !== null
      ? connectedPads.filter((p) => p.token !== otherSeatToken)
      : [];

  const isSeatNeutralNow = (seat: 1 | 2): boolean => {
    const claim = seat === 1 ? setup.claimManager.seat1 : setup.claimManager.seat2;
    if (!claim || !claim.connected) return false;
    if (claim.deviceKind === 'gamepad') {
      const rawPads =
        typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
          ? navigator.getGamepads()
          : [];
      for (const pad of rawPads) {
        if (!pad || !pad.connected) continue;
        if (padTokensRef.current.get(pad.index) === claim.deviceToken) {
          return (
            Math.abs(pad.axes[0] ?? 0) < 0.25 &&
            Math.abs(pad.axes[1] ?? 0) < 0.25 &&
            !pad.buttons[12]?.pressed &&
            !pad.buttons[13]?.pressed &&
            !pad.buttons[14]?.pressed &&
            !pad.buttons[15]?.pressed
          );
        }
      }
      return false;
    }
    const kb = setup.claimManager.sampleDualKeyboard(pressedKeysRef.current);
    const inp = seat === 1 ? kb.p1 : kb.p2;
    return !(inp.left || inp.right || inp.up || inp.down);
  };

  /** R18: Reclaim disconnected seat with a reconnected physical gamepad, then require BOTH seats to independently confirm neutral! */
  const reclaimDisconnectedSeatWithGamepad = (pad: ConnectedGamepadDescriptor) => {
    if (disconnectedSeat === null) return;
    const claimRes = setup.claimManager.claimSeat(disconnectedSeat, 'gamepad', pad.token, pad.label);
    if (claimRes.ok) {
      engine.setPaused(
        true,
        `${disconnectedSeat}P 已由 ${pad.label} 重新认领，请 1P 与 2P 双方回中并各自独立确认后继续`,
      );
      setReconfirmNotice(null);
      setHudRev((v) => v + 1);
    } else if (claimRes.message) {
      setReconfirmNotice(claimRes.message);
    }
  };

  /** R18: Keyboard fallback reclaim also requires BOTH seats to independently confirm neutral before resuming! */
  const reclaimDisconnectedSeatWithKeyboard = () => {
    if (disconnectedSeat === null) return;
    const other=disconnectedSeat===1?setup.claimManager.seat2:setup.claimManager.seat1;
    const left=other?.deviceKind==='keyboard_zone_2'||(other?.deviceKind!=='keyboard_zone_1'&&disconnectedSeat===1);
    const zoneKind=left?'keyboard_zone_1':'keyboard_zone_2';
    const token=left?'kb_zone_1':'kb_zone_2';
    const label=left?'键盘左区':'键盘右区';
    const claimRes = setup.claimManager.claimSeat(disconnectedSeat, zoneKind, token, label);
    if (claimRes.ok) {
      engine.setPaused(
        true,
        `${disconnectedSeat}P 已改用键盘重领，请 1P 与 2P 双方回中并各自独立确认后继续`,
      );
      setReconfirmNotice(null);
      setHudRev((v) => v + 1);
    } else if (claimRes.message) {
      setReconfirmNotice(claimRes.message);
    }
  };

  const confirmSeatAfterReclaim = (seat: 1 | 2) => {
    const claim = seat === 1 ? setup.claimManager.seat1 : setup.claimManager.seat2;
    if (!claim || !claim.connected) return;
    if (!isSeatNeutralNow(seat)) {
      setReconfirmNotice(`${seat}P 方向输入尚未回中，请松开方向后再确认。`);
      return;
    }
    const res = setup.claimManager.confirmSeat(seat, claim.deviceToken);
    if (!res.ok) {
      setReconfirmNotice(res.message ?? `${seat}P 确认失败`);
      return;
    }
    setReconfirmNotice(null);
    if (setup.claimManager.areBothSeatsReady()) {
      const otherSeat: 1 | 2 = seat === 1 ? 2 : 1;
      if (!isSeatNeutralNow(otherSeat)) {
        setReconfirmNotice(`${otherSeat}P 方向输入尚未回中，松开后即可继续。`);
      } else {
        // C03: Latch currently held confirm/jump keys until keyup & latch any held pad A/Start so button-confirm never leaks!
        for (const code of [setup.claimManager.p1Zone.jump,setup.claimManager.p2Zone.jump,'Escape','Backspace'] as const) {
          if (pressedKeysRef.current.has(code)) {
            keyConfirmLatchRef.current.add(code);
            pressedKeysRef.current.delete(code);
          }
        }
        const rawPads =
          typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
            ? navigator.getGamepads()
            : [];
        for (const pad of rawPads) {
          if (!pad || !pad.connected) continue;
          const aHeld = Boolean(pad.buttons[0]?.pressed);
          const sHeld = Boolean(pad.buttons[9]?.pressed);
          if (aHeld || sHeld) {
            padConfirmLatchRef.current.set(pad.index, { swallowA: aHeld, swallowStart: sHeld });
            padStartHeldRef.current.set(pad.index, sHeld);
          }
        }
        engine.setPaused(false, null);
      }
    }
    setHudRev((v) => v + 1);
  };

  return (
    <div className="dungeon-shell" role="region" aria-label={caption("岑岳本地双人武道馆赛场")}>
      {/* Mirrored 1P / Timer / 2P HUD */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          gap: 12,
          alignItems: 'center',
          padding: '8px 16px',
          background: 'rgba(18, 13, 24, 0.94)',
          borderBottom: '1px solid rgba(255,212,59,0.28)',
        }}
      >
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#4dabf7', fontWeight: 700, fontSize: 13 }}>
            <span>▲ 1P · {caption(engine.p1.template.displayName)}</span>
            <span>
              {engine.p1.hp.toLocaleString()} / {engine.p1.maxHp.toLocaleString()} ({p1Pct}%)
            </span>
          </div>
          <div style={{ height: 12, background: '#262030', borderRadius: 4, overflow: 'hidden', marginTop: 4 }}>
            <div style={{ width: `${p1Pct}%`, height: '100%', background: 'linear-gradient(#bcffff,#56bbef 27%,#2570b4 68%,#134681)' }} />
          </div>
          <div className="duel-prot-bars" aria-label="1P 保护条">
            <span className="duel-prot-item">
              浮空 {p1Prot.airRawPct}%/18%
              <span className="duel-prot-track">
                <span
                  className={`duel-prot-fill air ${p1Prot.airTriggered ? 'triggered' : ''}`}
                  style={{ display: 'block', width: `${Math.round(p1Prot.airPct * 100)}%` }}
                />
              </span>
            </span>
            <span className="duel-prot-item">
              站立 {p1Prot.standRawPct}%/22%
              <span className="duel-prot-track">
                <span
                  className={`duel-prot-fill stand ${p1Prot.standTriggered ? 'triggered' : ''}`}
                  style={{ display: 'block', width: `${Math.round(p1Prot.standPct * 100)}%` }}
                />
              </span>
            </span>
          </div>
        </div>

        <div style={{ textAlign: 'center', minWidth: 84 }}>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#ffd43b' }}>{secLeft}s</div>
          <button className="tide-btn duel-pause" disabled={engine.paused || engine.isMatchOver()} onClick={()=>{
            engine.setPaused(true,'双方计时已暂停');setHudRev(v=>v+1);
          }}>暂停 · Esc</button>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#ff6b6b', fontWeight: 700, fontSize: 13 }}>
            <span>
              {engine.p2.hp.toLocaleString()} / {engine.p2.maxHp.toLocaleString()} ({p2Pct}%)
            </span>
            <span>{caption(engine.p2.template.displayName)} · 2P ◆</span>
          </div>
          <div style={{ height: 12, background: '#262030', borderRadius: 4, overflow: 'hidden', marginTop: 4 }}>
            <div style={{ width: `${p2Pct}%`, height: '100%', background: 'linear-gradient(#ffcbc2,#ff664e 27%,#cd2930 68%,#891531)', marginLeft: 'auto' }} />
          </div>
          <div className="duel-prot-bars" style={{ justifyContent: 'flex-end' }} aria-label="2P 保护条">
            <span className="duel-prot-item">
              浮空 {p2Prot.airRawPct}%/18%
              <span className="duel-prot-track">
                <span
                  className={`duel-prot-fill air ${p2Prot.airTriggered ? 'triggered' : ''}`}
                  style={{ display: 'block', width: `${Math.round(p2Prot.airPct * 100)}%` }}
                />
              </span>
            </span>
            <span className="duel-prot-item">
              站立 {p2Prot.standRawPct}%/22%
              <span className="duel-prot-track">
                <span
                  className={`duel-prot-fill stand ${p2Prot.standTriggered ? 'triggered' : ''}`}
                  style={{ display: 'block', width: `${Math.round(p2Prot.standPct * 100)}%` }}
                />
              </span>
            </span>
          </div>
        </div>
      </div>

      <div className="duel-stage">
        <canvas
          ref={canvasRef}
          width={LOCAL_DUEL_WORLD_WIDTH}
          height={720}
          data-sprites-loaded={spritesReady.p1 && spritesReady.p2 ? 'true' : 'false'}
          data-p1-sprite-ready={spritesReady.p1 ? 'true' : 'false'}
          data-p2-sprite-ready={spritesReady.p2 ? 'true' : 'false'}
        />

        {(engine.paused || engine.isMatchOver()) && (
          <div className="pause-modal">
            <div className="pause-card duel-break" role="dialog" aria-label="双人对战菜单" aria-modal="true">
              <h2>
                {engine.isMatchOver()
                  ? engine.winner === 'draw'
                    ? '平局'
                    : `${engine.winner === 'p1' ? '▲ 1P' : '◆ 2P'} 胜出！`
                  : '双人对战已暂停'}
              </h2>
              <p>
                {engine.isMatchOver()
                  ? `剩余生命　1P ${engine.p1.hp.toLocaleString()}　·　2P ${engine.p2.hp.toLocaleString()}　·　本局不计入天梯`
                  : engine.pauseReason ?? '双席输入与计时已冻结'}
              </p>
              <div className="duel-reminder">{([1,2] as const).map(seat=><div key={seat}>
                <strong>{seat}P · {JOB_LABELS_CN[seat===1?setup.p1JobId:setup.p2JobId].base}</strong>
                <DuelKeys manager={setup.claimManager} seat={seat}/>
              </div>)}</div>
              {reconfirmNotice && (
                <p style={{ color: '#ffa94d', fontSize: 12, marginTop: 4 }}>{reconfirmNotice}</p>
              )}
              {!engine.isMatchOver() && awaitingDualReconfirm && (
                <div style={{ margin: '8px 0 12px', fontSize: 12, color: '#ced4da' }}>
                  <div>
                    1P ({setup.claimManager.seat1?.label ?? '未认领'})：
                    {setup.claimManager.seat1?.confirmed ? '✓ 已回中确认' : '待独立回中确认'}　|　
                    2P ({setup.claimManager.seat2?.label ?? '未认领'})：
                    {setup.claimManager.seat2?.confirmed ? '✓ 已回中确认' : '待独立回中确认'}
                  </div>
                  <div style={{ marginTop: 4, color: '#adb5bd' }}>
                    双方均可按各自手柄 A/Start 或点击下方各自确认按钮完成回中确认；单席确认不会恢复对局。
                  </div>
                </div>
              )}
              <div className="btn-row" style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
                {!engine.isMatchOver() && disconnectedSeat === null && !awaitingDualReconfirm && (
                  <button
                    type="button"
                    className="tide-btn primary"
                    onClick={() => {
                      engine.setPaused(false, null);
                      setHudRev((v) => v + 1);
                    }}
                  >
                    继续对战
                  </button>
                )}
                {!engine.isMatchOver() && disconnectedSeat !== null && (
                  <>
                    {reclaimablePads.map((pad) => (
                      <button
                        key={pad.token}
                        type="button"
                        className="tide-btn primary"
                        onClick={() => reclaimDisconnectedSeatWithGamepad(pad)}
                      >
                        用 {pad.label} 重领 {disconnectedSeat}P
                      </button>
                    ))}
                    <button
                      type="button"
                      className="tide-btn"
                      onClick={reclaimDisconnectedSeatWithKeyboard}
                    >
                      改用键盘重领 {disconnectedSeat}P
                    </button>
                  </>
                )}
                {!engine.isMatchOver() && awaitingDualReconfirm && (
                  <>
                    <button
                      type="button"
                      className={`tide-btn ${setup.claimManager.seat1?.confirmed ? '' : 'primary'}`}
                      disabled={Boolean(setup.claimManager.seat1?.confirmed)}
                      onClick={() => confirmSeatAfterReclaim(1)}
                    >
                      {setup.claimManager.seat1?.confirmed ? '✓ 1P 已确认' : '1P 独立回中确认'}
                    </button>
                    <button
                      type="button"
                      className={`tide-btn ${setup.claimManager.seat2?.confirmed ? '' : 'primary'}`}
                      disabled={Boolean(setup.claimManager.seat2?.confirmed)}
                      onClick={() => confirmSeatAfterReclaim(2)}
                    >
                      {setup.claimManager.seat2?.confirmed ? '✓ 2P 已确认' : '2P 独立回中确认'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="tide-btn primary"
                  disabled={!setup.claimManager.areBothSeatsReady()}
                  onClick={() => startMatch({ ...setup, seed: setup.seed + 1 })}
                >
                  再来一局
                </button>
                <button
                  type="button"
                  className="tide-btn"
                  disabled={!setup.claimManager.areBothSeatsReady()}
                  onClick={() => {
                    setup.claimManager.swapSides();
                    startMatch({
                      ...setup,
                      p1JobId: setup.p2JobId,
                      p2JobId: setup.p1JobId,
                      seed: setup.seed + 1,
                    });
                  }}
                >
                  ⇄ 换边再战
                </button>
                <button
                  type="button"
                  className="tide-btn"
                  onClick={() => {
                    setEngine(null);
                    setSetup(null);
                  }}
                >
                  重选职业与席位
                </button>
                <button type="button" className="tide-btn" onClick={onExitToTown}>
                  {caption("返回岑岳武道馆")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
