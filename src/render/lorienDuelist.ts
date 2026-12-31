import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { DungeonPlayerState } from '@core/dungeonRun';
import type { LorienBlade } from '@core/lorienArsenal';
import { BLADE_GRIP, HERO_CELL } from './lorienArt';
import type { LocomotionResolvedFrame } from './locomotionAtlas';
import type { ActorSheet } from './worldArt';
import type { LoadedActionExtSheet } from './v34SheetLoader';
import { bladeGripY, paintBladeLight, showWeaponFinish, type WeaponFinish } from './weaponFinish';
import { clipPlunge } from './weaponMounts';

export type PoseState = Pick<DungeonPlayerState,'state'|'activeSkill'|'skillTick'|'skillRawTotalTicks'|'skillEffectiveTotalTicks'|'facing'|'invulnTicks'|'hitstopTicks'|'buffs'|'tempestRoute'|'gauntletScale'>;

const enum Pose {
  Ready, Passing, Stride, Wind, Lunge, Rise, Overhead, Chop, Jump, Guard, Recoil, Down, Step, Low, Turn,
}

const WALK = [Pose.Passing, Pose.Stride, Pose.Passing, Pose.Step];
const STEEL = { iron: 0xd9ae74, steel: 0x83deed, heavy: 0xeab14d };

interface Gesture {
  pose: Pose;
  angle: number;
  arc?: { from: number; to: number; power: number; shade: boolean; reach: number };
}

function gesture(p: PoseState, blade: LorienBlade, tick: number): Gesture {
  const heavy = blade === 'heavy';
  const idle: Gesture = heavy ? { pose: Pose.Guard, angle: -0.88 } : { pose: Pose.Ready, angle: blade === 'steel' ? -0.41 : -0.24 };
  if (p.state === 'downed') return { pose: Pose.Down, angle: 0.1 };
  if (p.state === 'hitstun' || p.state === 'airborne') return { pose: Pose.Recoil, angle: -1.68 };
  if (p.state === 'quick_rebound') return { pose: Pose.Low, angle: -0.45 };
  if (p.state === 'jump') return { pose: Pose.Jump, angle: -1.1 };
  if (p.state === 'walk' || p.state === 'dash') {
    const phase = Math.floor(tick / (p.state === 'dash' ? 4 : 7)) % WALK.length;
    return { pose: WALK[phase], angle: heavy ? -1.12 : -0.55 + (phase % 2) * 0.23 };
  }
  if (p.state !== 'skill' || !p.activeSkill) return idle;
  const skill = p.activeSkill;
  const t = Math.round(p.skillTick * p.skillRawTotalTicks / Math.max(1, p.skillEffectiveTotalTicks));
  const hit = skill.timeline.hits.find((h) => t <= h.activeTicks[1] + 3) ?? skill.timeline.hits.at(-1);
  if (!hit) return { pose: Pose.Guard, angle: -1.25 };
  const [a, b] = hit.activeTicks;
  const upper = hit.vfxType === 'upper_arc' || skill.slotKey === 'Z';
  const shade = hit.vfxType === 'ghost_slash';
  if (t < a) {
    if (t <= 1) return idle;
    if (upper) return { pose: Pose.Low, angle: 0.57 };
    if (heavy || shade) return { pose: Pose.Overhead, angle: -2.65 + 0.15 * (t / a) };
    return { pose: t < a * 0.45 ? Pose.Turn : Pose.Wind, angle: -2.78 };
  }
  if (t <= b + 3) {
    const phase = Math.max(0, Math.min(1, (t - a) / Math.max(1, b - a)));
    const power = t <= b ? 1 : 1 - (t - b) / 4;
    const reach = shade ? 149 : heavy ? 118 : blade === 'steel' ? 110 : 100;
    if (upper) return {
      pose: phase < 0.36 ? Pose.Lunge : Pose.Rise, angle: 0.12 - phase * 1.15,
      arc: { from: 1.28, to: 0.22 - phase * 1.42, power, shade, reach },
    };
    const angle = (heavy ? 0.26 : -0.17) + phase * (heavy ? 0.34 : 0.17);
    return { pose: heavy ? Pose.Chop : Pose.Lunge, angle,
      arc: { from: heavy || shade ? -2.24 : -1.55, to: angle + phase * 0.18, power, shade, reach } };
  }
  if (t < b + 6) return { pose: upper ? Pose.Rise : heavy ? Pose.Chop : Pose.Lunge, angle: upper ? -1.22 : heavy ? 0.65 : 0.18 };
  if (t < skill.timeline.totalTicks - 3) return heavy ? { pose: Pose.Low, angle: 0.25 } : { pose: Pose.Turn, angle: -0.96 };
  return idle;
}

export function ribbon(g: Graphics, cx: number, cy: number, rx: number, ry: number, a: number, b: number, width: number, color: number, alpha: number) {
  const points: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = a + (b - a) * i / 16;
    points.push(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry);
  }
  for (let i = 16; i >= 0; i--) {
    const t = a + (b - a) * i / 16;
    const w = Math.sin(Math.PI * i / 16) * width;
    points.push(cx + Math.cos(t) * (rx - w), cy + Math.sin(t) * (ry - w));
  }
  g.poly(points).fill({ color, alpha });
}

export class LorienDuelist {
  readonly root = new Container();
  private readonly shadow = new Graphics();
  private readonly figure = new Container();
  private readonly actor = new Sprite();
  private readonly coat = new Sprite();
  private readonly heldItem = new Container();
  private readonly impactPlane = new Graphics();
  private readonly blade = new Sprite();
  private readonly halo = new Sprite();
  private readonly sheen = new Graphics();
  private readonly fingers = new Sprite();
  private readonly trail = new Graphics();

  constructor(private readonly sheet: ActorSheet) {
    this.actor.anchor.set(0.5, HERO_CELL.foot / HERO_CELL.h);
    this.coat.anchor.copyFrom(this.actor.anchor);
    this.fingers.anchor.set(4 / 9);
    this.blade.scale.set(0.5);
    this.shadow.ellipse(0, 0, 28, 7).fill({ color: 0x201917, alpha: 0.35 })
      .ellipse(0, 0, 17, 4).fill({ color: 0x1c1916, alpha: 0.23 });
    this.heldItem.addChild(this.halo, this.blade, this.sheen);
    this.figure.addChild(this.trail, this.actor, this.coat, this.heldItem, this.fingers);
    this.root.addChild(this.shadow, this.figure, this.impactPlane);
  }

  sync(p: PoseState, blade: LorienBlade, texture: Texture, coatTint: number | null, tick: number, x: number, y: number, z: number, id: string, finish?: WeaponFinish, step?: LocomotionResolvedFrame | null,
    ext?: { sheet: LoadedActionExtSheet; index: number },
    prop?: {width:number;gripX:number;gripY:number}): void {
    const motion = gesture(p, blade, tick);
    const moving = !ext && step?.useLocomotionSheet && this.sheet.motion;
    const pool = ext?.sheet ?? (moving || this.sheet);
    const index = ext?.index ?? (moving ? step.frameIndex : motion.pose);
    const socket = ext?.sheet.entry.frames[index];
    const [hx, hy] = pool.grips[index];
    this.root.position.set(Math.round(x), Math.round(y));
    this.root.zIndex = Math.round(y);
    this.shadow.scale.set(Math.max(0.43, 1 - z / 330));
    this.figure.position.y = -Math.round(z);
    const breath = p.state === 'idle' ? Math.sin(tick * 0.09) * 0.009 : 0;
    this.figure.scale.set(p.facing, 1 + breath);
    this.figure.alpha = p.invulnTicks > 0 && (tick % 6 < 2) ? 0.65 : 1;
    this.actor.texture = pool.frames[index];
    this.coat.visible = coatTint !== null && Boolean(pool.cuff);
    if(this.coat.visible){ this.coat.texture=pool.cuff![index]; this.coat.tint=coatTint!; }
    this.blade.texture = texture;
    this.blade.scale.set((prop?.width ?? {iron:79,steel:94,heavy:125}[blade]) / texture.width);
    this.blade.anchor.set(prop?.gripX ?? BLADE_GRIP[blade],prop?.gripY ?? bladeGripY(id,0.52));
    this.blade.position.set(hx, hy);
    this.blade.rotation = socket?.weaponAngle ?? motion.angle + (moving ? step.weaponAngle * p.facing : 0);
    this.blade.visible = socket?.weaponVisible ?? (moving ? index !== 16 && index !== 17 : motion.pose !== Pose.Down);
    clipPlunge(this.heldItem, this.impactPlane, this.blade.visible && ext?.index === 5);
    showWeaponFinish(this.halo,this.blade,finish,tick);
    this.sheen.clear();
    this.sheen.position.copyFrom(this.blade.position);
    this.fingers.visible = this.sheen.visible = this.blade.visible;
    if (!this.blade.visible) this.halo.visible=false;
    this.sheen.rotation = this.blade.rotation;
    paintBladeLight(this.sheen, id, this.blade.width * (1 - this.blade.anchor.x), finish?.reinforceLevel ?? 0, tick, !!motion.arc);
    this.fingers.texture = pool.palms[index];
    this.fingers.position.set(hx, hy);
    this.trail.clear();
    if (motion.arc && !ext) {
      const { from, to, power, shade, reach } = motion.arc;
      const col = shade ? 0xaf69eb : STEEL[blade];
      const edge = this.blade.width * (1 - this.blade.anchor.x) - 1;
      const tipX = hx + Math.cos(motion.angle) * edge;
      const tipY = hy + Math.sin(motion.angle) * edge - 2;
      const cx = tipX - Math.cos(to) * reach, cy = tipY - Math.sin(to) * reach * 0.61;
      ribbon(this.trail, cx, cy, reach, reach * 0.61, from, to, shade ? 23 : blade === 'heavy' ? 15 : 8, shade ? 0x452056 : col, power * 0.72);
      ribbon(this.trail, cx, cy, reach, reach * 0.61, from + (to - from) * 0.17, to, shade ? 8 : 3.8, shade ? 0xe3acff : 0xffecc9, power * 0.95);
      ribbon(this.trail, cx, cy, reach - 12, reach * 0.53, from, from + (to - from) * 0.77, 2.4, col, power * 0.77);
    }
  }
}
