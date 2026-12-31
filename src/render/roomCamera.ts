import { CAMERA_FOLLOW_MARGIN, WORLD_HEIGHT, WORLD_WIDTH, clamp, type LogicalViewport, type RoomGeometry } from '@core/index';

export const PARALLAX_FACTORS = {
  far: 0.20,
  mid: 0.55,
  near: 1.00,
} as const;

export const DOOR_FADE_FRAMES = 5;

/** The painted scene moves 55% as far as the room. Cover that travel with
 * one uniform scale, anchoring the painted floor behind the walkable lane. */
export function midBackdropFrame(worldWidth:number, paintedFloor:number) {
  // Match getLayerOffsets exactly, including the 720 px boss-room pan.
  const travel = Math.round(Math.max(0,worldWidth-WORLD_WIDTH)*PARALLAX_FACTORS.mid);
  const width = RoomCameraController.requiredParallaxWidth(worldWidth,PARALLAX_FACTORS.mid,travel?32:0);
  const lift = Math.max(0,paintedFloor-260)*.84;
  const floor = paintedFloor - lift*(1-paintedFloor/WORLD_HEIGHT);
  const scale = Math.max(width/WORLD_WIDTH,1+lift/WORLD_HEIGHT);
  const x = (WORLD_WIDTH+travel-WORLD_WIDTH*scale)/2;
  const y = clamp(floor-paintedFloor*scale,WORLD_HEIGHT*(1-scale),0);
  return {x,y,scale,floor};
}

export interface CameraLayerOffsets {
  readonly logicalLeft: number;
  readonly renderLeft: number;
  readonly farOffsetX: number;
  readonly midOffsetX: number;
  readonly nearOffsetX: number;
  readonly worldOffsetX: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface DoorTransitionState {
  readonly generation: number;
  readonly phase: 'idle' | 'fading_out' | 'loading' | 'fading_in';
  readonly fadeAlpha: number;
  readonly framesRemaining: number;
  readonly locked: boolean;
}

/**
 * C1-04 & C1-05: Render-side scrolling room camera + 3-layer parallax + pointer inverse projection + door fade.
 * Visual smoothing NEVER feeds back into simulation logic (`logicalLeft` stays authoritative for AI!).
 */
export class RoomCameraController {
  private logicalLeft = 0;
  private renderLeft = 0;
  private maxCameraLeft = 0;
  private worldWidth = WORLD_WIDTH;
  private transitionGen = 0;
  private transitionPhase: DoorTransitionState['phase'] = 'idle';
  private transitionFrames = 0;

  public bindRoom(geom: RoomGeometry, playerX: number): void {
    this.worldWidth = geom.worldWidth;
    this.maxCameraLeft = geom.maxCameraLeft;
    const vp = geom.logicalViewport(playerX);
    this.logicalLeft = vp.left;
    this.renderLeft = vp.left;
  }

  /** Snap visual camera immediately (room enter, teleport, revive, replay seek). */
  public snapTo(viewport: LogicalViewport): void {
    this.logicalLeft = clamp(viewport.left, 0, this.maxCameraLeft);
    this.renderLeft = this.logicalLeft;
  }

  /** Sync logical camera from engine and step render-only interpolation without altering logical edge. */
  public update(viewport: LogicalViewport, smoothFactor = 0.28, frozen = false): CameraLayerOffsets {
    this.logicalLeft = clamp(viewport.left, 0, this.maxCameraLeft);
    if (frozen || this.maxCameraLeft <= 0 || Math.abs(this.logicalLeft - this.renderLeft) < 0.35) {
      this.renderLeft = this.logicalLeft;
    } else {
      // Keep visual camera clamped within 24px of logicalLeft so valid threat edges are never clipped visually!
      const next = this.renderLeft + (this.logicalLeft - this.renderLeft) * clamp(smoothFactor, 0.1, 1);
      this.renderLeft = clamp(next, Math.max(0, this.logicalLeft - CAMERA_FOLLOW_MARGIN),
        Math.min(this.maxCameraLeft, this.logicalLeft + CAMERA_FOLLOW_MARGIN));
    }
    return this.getLayerOffsets();
  }

  public getLayerOffsets(): CameraLayerOffsets {
    const cam = this.renderLeft;
    return {
      logicalLeft: this.logicalLeft,
      renderLeft: cam,
      farOffsetX: -Math.round(cam * PARALLAX_FACTORS.far),
      midOffsetX: -Math.round(cam * PARALLAX_FACTORS.mid),
      nearOffsetX: -Math.round(cam * PARALLAX_FACTORS.near),
      worldOffsetX: -Math.round(cam),
    };
  }

  /** Minimum horizontal layer width required to avoid black seams including shake margin. */
  public static requiredParallaxWidth(worldWidth: number, factor: number, shakeMarginPx = 32): number {
    return Math.ceil(WORLD_WIDTH + factor * Math.max(0, worldWidth - WORLD_WIDTH) + shakeMarginPx * 2);
  }

  public worldToScreen(worldX: number, worldY: number): ScreenPoint {
    return {
      x: worldX - this.renderLeft,
      y: worldY,
    };
  }

  /** Exact inverse projection from browser client coordinates to room world coordinates (handles letterbox & scale). */
  public screenToWorld(
    canvasRect: { left: number; top: number; width: number; height: number },
    clientX: number,
    clientY: number,
  ): ScreenPoint {
    const safeW = Math.max(1, canvasRect.width);
    const safeH = Math.max(1, canvasRect.height);
    const scale = Math.min(safeW / WORLD_WIDTH, safeH / WORLD_HEIGHT);
    const drawnW = WORLD_WIDTH * scale;
    const drawnH = WORLD_HEIGHT * scale;
    const padX = (safeW - drawnW) / 2;
    const padY = (safeH - drawnH) / 2;
    const viewportX = clamp((clientX - canvasRect.left - padX) / scale, 0, WORLD_WIDTH);
    const viewportY = clamp((clientY - canvasRect.top - padY) / scale, 0, WORLD_HEIGHT);
    return {
      x: clamp(viewportX + this.renderLeft, 0, this.worldWidth),
      y: viewportY,
    };
  }

  /** C1-05: Begin generation-guarded async door transition (5-frame fade-out -> load -> 5-frame fade-in). */
  public beginDoorTransition(): number {
    this.transitionGen += 1;
    this.transitionPhase = 'fading_out';
    this.transitionFrames = DOOR_FADE_FRAMES;
    return this.transitionGen;
  }

  public markDoorLoaded(generation: number): boolean {
    if (generation !== this.transitionGen) return false; // Discard stale async load!
    this.transitionPhase = 'fading_in';
    this.transitionFrames = DOOR_FADE_FRAMES;
    return true;
  }

  public abortDoorTransition(generation: number): void {
    if (generation !== this.transitionGen) return;
    this.transitionPhase = 'idle';
    this.transitionFrames = 0;
  }

  public stepTransitionFrame(): DoorTransitionState {
    if (this.transitionPhase === 'fading_out') {
      if (this.transitionFrames > 0) this.transitionFrames -= 1;
      if (this.transitionFrames <= 0) {
        this.transitionPhase = 'loading';
      }
    } else if (this.transitionPhase === 'fading_in') {
      if (this.transitionFrames > 0) this.transitionFrames -= 1;
      if (this.transitionFrames <= 0) {
        this.transitionPhase = 'idle';
      }
    }
    return this.getTransitionState();
  }

  public getTransitionState(): DoorTransitionState {
    let fadeAlpha = 0;
    if (this.transitionPhase === 'fading_out') {
      fadeAlpha = clamp(1 - this.transitionFrames / DOOR_FADE_FRAMES, 0, 1);
    } else if (this.transitionPhase === 'loading') {
      fadeAlpha = 1;
    } else if (this.transitionPhase === 'fading_in') {
      fadeAlpha = clamp(this.transitionFrames / DOOR_FADE_FRAMES, 0, 1);
    }
    return {
      generation: this.transitionGen,
      phase: this.transitionPhase,
      fadeAlpha,
      framesRemaining: this.transitionFrames,
      locked: this.transitionPhase === 'fading_out' || this.transitionPhase === 'loading',
    };
  }
}
