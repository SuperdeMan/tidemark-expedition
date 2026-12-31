import { Container, Graphics, Sprite } from 'pixi.js';
import { GAUNTLET, gauntletFront } from '@core/giantGauntlet';
import type { SkillDefinition } from '@core/types';
import type { WorldArt } from './worldArt';

const unit = (n: number) => Math.max(0, Math.min(1, n));
/** The gate cuts off the arm at the mouth. The right-hand edge of the texture is the leading knuckle. */
export class GiantGauntletArt {
  readonly root = new Container();
  private readonly ground = new Graphics();
  private readonly frame = new Sprite();
  private readonly field = new Graphics();
  private readonly arm = new Sprite();
  private readonly mask = new Graphics();
  private readonly lip = new Sprite();
  private readonly sparks = new Graphics();
  constructor(private art: WorldArt) {
    this.root.addChild(this.ground, this.field, this.frame, this.arm, this.mask, this.lip, this.sparks);
    this.frame.anchor.set(0.5, 1);
    this.lip.anchor.set(0, 1);
    this.arm.anchor.set(1, 0.5);
    this.mask.rect(GAUNTLET.gateX - 4, -240, 520, 266).fill(0xffffff);
    this.arm.mask = this.mask;
    this.root.visible = false;
  }
  setWorldArt(art: WorldArt): void {
    this.art = art;
  }
  sync(skill: SkillDefinition, raw: number, scale: number) {
    const gate = this.art.objects.get('induction-gantry'),
      arm = this.art.objects.get('induction-gauntlet'),
      lip = this.art.objects.get('induction-lip');
    if (!gate || !arm || !lip) return;
    this.root.visible = true;
    this.root.scale.set(scale);
    const x = GAUNTLET.gateX,
      z = GAUNTLET.height,
      charge = skill.timeline.hits[0].activeTicks[0];
    const [launch, end] = skill.timeline.hits.at(-1)!.activeTicks,
      age = raw - launch,
      front = gauntletFront(skill, raw);
    const open = unit((raw - 1) / charge) * unit((skill.timeline.totalTicks - raw) / 9);
    const height = 0.18 + 0.82 * open,
      width = 0.45 + 0.55 * open;
    this.frame.texture = gate;
    this.frame.position.set(x, 7);
    this.frame.scale.set(width, height);
    this.frame.alpha = open;
    this.lip.texture = lip;
    this.lip.position.set(x - (gate.width * width) / 2, 7);
    this.lip.scale.set(width, height);
    this.lip.alpha = open;
    this.arm.texture = arm;
    this.arm.position.set(front, -z);
    this.arm.visible = front > x - 4;
    this.ground.clear();
    this.field.clear();
    this.sparks.clear();
    this.ground.ellipse(x, 6, 53 * width, 10).fill({ color: 0x1a1715, alpha: 0.54 * open });
    const extended = Math.max(0, front - x);
    if (extended > 0)
      this.ground
        .ellipse(x + extended * 0.5, 6, extended * 0.53, 6 + extended * 0.022)
        .fill({ color: 0x222020, alpha: 0.32 * open });
    const pulse = (1 + Math.sin(raw * 0.38)) * 0.5;
    this.field
      .ellipse(x, -z * height, 22 * width, 64 * height)
      .fill({ color: 0x284d55, alpha: 0.52 * open })
      .stroke({ color: 0xe6bd76, width: 2, alpha: 0.79 * open });
    if (raw >= charge - 4 && age < 0) {
      for (let i = 0; i < 5; i++) {
        const t = (raw * 0.037 + i * 0.2) % 1,
          side = i % 2 ? 1 : -1;
        const sx = x - side * (20 + t * 16),
          sy = -z + (i - 2) * 20;
        this.sparks
          .moveTo(sx, sy)
          .lineTo(x - side * 14, sy - 5)
          .lineTo(x - side * 8, sy - 2)
          .stroke({ color: i % 2 ? 0xf7cf84 : 0x97d8d2, width: 1.5, alpha: 0.48 + 0.4 * pulse });
      }
    }
    if (age >= 0 && raw <= end + 4) {
      const fade = unit((end + 5 - raw) / 8);
      for (let i = 0; i < 7; i++) {
        const y = -z - 55 + i * 17,
          trail = 6 + (i % 3) * 5;
        this.sparks
          .moveTo(x + extended * 0.22, y)
          .lineTo(x + extended * 0.22 - trail, y + 2)
          .stroke({ color: i % 2 ? 0xffd287 : 0xb9e6df, width: 2.2, alpha: 0.6 * fade });
      }
      this.sparks
        .moveTo(front + 3, -z - 61)
        .quadraticCurveTo(front + 19, -z, front + 3, -z + 59)
        .stroke({ color: 0xffe0a0, width: 2.4, alpha: 0.72 * fade });
    }
    if (raw > end && raw < end + 18) {
      const t = (raw - end) / 18;
      for (const side of [-1, 1])
        this.sparks
          .moveTo(x - 19, -129)
          .quadraticCurveTo(x + side * (18 + t * 9), -141 - t * 10, x + side * (24 + t * 14), -146 - t * 20)
          .stroke({ color: 0xc8d8c8, width: 3.5 * (1 - t) + 1, alpha: 0.56 * (1 - t) });
    }
  }
}
