import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { awakeningForm, type AwakeningDrill } from '@core/awakening';
import { KICK_DRAW, KICK_STAMP } from '@core/gatherKick';
import { TEMPEST_PASS } from '@core/tempest';
import { tempestPose } from './tempestArt';
import { FIST_CHARGE } from '@core/giantGauntlet';
import { GiantGauntletArt } from './giantGauntletArt';
import type { SkillDefinition } from '@core/types';
import type { WorldArt } from './worldArt';

const unit = (n: number) => Math.max(0, Math.min(1, n));
type Point = readonly [number, number];

/** Each pose change is attached to a real attack window and freezes with the actor on contact. */
export function awakeningPose(skill: SkillDefinition, raw: number) {
  const form = awakeningForm(skill.id);
  if (!form || skill.timeline.hits.length === 0) return null;
  if (skill.timeline.hits[0].vfxType===TEMPEST_PASS) return {form,...tempestPose(skill,raw)};
  const hits = skill.timeline.hits,
    first = hits[0].activeTicks,
    last = hits[hits.length - 1].activeTicks;
  let frame: number;
  if (raw < first[0] * 0.31) frame = 0;
  else if (raw < first[0]) frame = 1;
  else if (raw <= first[1]) frame = 2;
  else if (form === 'weapon_master') {
    const middle = hits[Math.floor((hits.length - 1) / 2)].activeTicks;
    frame = raw < middle[0] ? 3 : raw <= middle[1] ? 4 : raw < last[0] ? 5 : raw <= last[1] + 3 ? 6 : 7;
  } else if (form === 'mechanic') {
    frame = raw < last[0] - 12 ? 3 : raw < last[0] - 6 ? 4 : raw < last[0] ? 5 : raw <= last[1] + 1 ? 6 : 7;
  } else {
    frame = raw < last[0] - 7 ? 3 : raw < last[0] ? 4 : raw <= last[0] + 5 ? 5 : raw <= last[1] + 3 ? 6 : 7;
  }
  const angle = form === 'weapon_master' ? bladeAngles[frame] : form === 'striker' ? -0.44 : 0;
  return { form, frame, angle };
}
const bladeAngles = [-0.75, -2.65, -0.11, -2.15, -1.13, -2.9, 0.27, -0.68];

// Filled tapered strip along a quadratic curve. Width falls to zero at the two ends.
function ribbon(
  g: Graphics,
  a: Point,
  b: Point,
  c: Point,
  thickness: number,
  color: number,
  alpha: number,
  tail = 0,
  tip = 1,
) {
  if (tail >= tip || alpha <= 0) return;
  const outer: number[] = [],
    inner: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const s = i / 16,
      t = tail + (tip - tail) * s,
      u = 1 - t;
    const x = u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
      y = u * u * a[1] + 2 * u * t * b[1] + t * t * c[1];
    const dx = u * (b[0] - a[0]) + t * (c[0] - b[0]),
      dy = u * (b[1] - a[1]) + t * (c[1] - b[1]);
    const width = (thickness * Math.sin(s * Math.PI)) / Math.max(1, Math.hypot(dx, dy));
    outer.push(x - dy * width, y + dx * width);
    inner.unshift(x + dy * width, y - dx * width);
  }
  g.poly(outer.concat(inner)).fill({ color, alpha });
}
const cuts: readonly (readonly [Point, Point, Point])[] = [
  [
    [-28, -65],
    [102, -130],
    [226, -43],
  ],
  [
    [-35, -13],
    [106, 6],
    [215, -125],
  ],
  [
    [-21, -146],
    [81, -66],
    [314, -24],
  ],
];

/** These effects originate at the actor and can be seen on a miss. Target impacts are drawn by WorldSpells. */
export class AwakeningAction {
  readonly back = new Container();
  readonly front = new Container();
  private readonly ground = new Graphics();
  private readonly strokes = new Graphics();
  private readonly blades = Array.from({ length: 5 }, () => new Sprite());
  private readonly press = new Sprite();
  private readonly gauntlet:GiantGauntletArt;

  constructor(private art: WorldArt) {
    this.gauntlet=new GiantGauntletArt(art);
    this.back.addChild(this.ground, ...this.blades, this.press,this.gauntlet.root);
    this.front.addChild(this.strokes);
    this.press.anchor.set(64 / 272, 132 / 144);
    this.hide();
  }
  setWorldArt(art: WorldArt): void {
    this.art = art;
    this.gauntlet.setWorldArt(art);
  }
  hide() {
    this.back.visible = this.front.visible = false;
  }
  sync(
    form: AwakeningDrill,
    skill: SkillDefinition,
    raw: number,
    facing: number,
    z: number,
    texture: Texture,
    grip: number,
    gauntletScale=1,
    areaScale=1,
    gripY=.5,
  ) {
    this.back.visible = this.front.visible = true;
    this.front.scale.x = this.back.scale.x = facing;
    this.front.y = this.back.y = -z;
    this.ground.clear();
    this.strokes.clear();
    const giant=skill.timeline.hits[0]?.vfxType===FIST_CHARGE;
    this.press.visible = form === 'mechanic' && !giant;
    this.gauntlet.root.visible=false;
    for (const blade of this.blades) blade.visible = form === 'weapon_master';
    if (form === 'weapon_master') this.drawBlades(skill, raw, texture, grip, gripY);
    else if (giant) this.gauntlet.sync(skill,raw,gauntletScale);
    else if (form === 'mechanic') this.drawPress(skill, raw);
    else this.drawKick(skill, raw,areaScale);
  }
  private drawBlades(skill: SkillDefinition, raw: number, texture: Texture, grip: number, gripY: number) {
    const hits = skill.timeline.hits,
      last = hits[hits.length - 1].activeTicks[0];
    const spread = unit(raw / hits[0].activeTicks[0]),
      recall = unit((raw - last + 6) / 12);
    this.blades.forEach((blade, i) => {
      const t = i / (this.blades.length - 1),
        arc = Math.sin(t * Math.PI);
      const x = -61 + t * 230,
        y = -24 - arc * 88;
      blade.texture = texture;
      blade.anchor.set(grip, gripY);
      blade.position.set(x * spread + (65 - x) * recall, y + (1 - spread) * 27 + recall * 16);
      blade.rotation = -1.35 + t * 1.1 + recall * (1.6 - t * 0.65);
      const size = (44 + arc * 11) * (1 - 0.33 * recall);
      blade.scale.set(size / texture.width);
      blade.tint = 0xa8d6d0;
      blade.alpha = 0.69 * unit((raw - i * 1.4) / 5) * (1 - recall);
      if (blade.alpha > 0.06) {
        const dx = Math.cos(blade.rotation),
          dy = Math.sin(blade.rotation);
        this.ground
          .moveTo(blade.x + dx * size * 0.57, blade.y + dy * size * 0.57)
          .lineTo(blade.x + dx * (size * 0.7 + 8), blade.y + dy * (size * 0.7 + 8))
          .stroke({ color: 0xf3d59a, width: 1.5, alpha: blade.alpha });
      }
    });
    hits.forEach((hit, i) => {
      const age = raw - hit.activeTicks[0],
        final = i === hits.length - 1,
        life = final ? 16 : 12;
      if (age < 0 || age >= life) return;
      const t = age / life,
        fade = 1 - t,
        tail = unit(t * 0.89),
        tip = 0.86 + 0.14 * unit(age / 3);
      const [a, b, c] = cuts[final ? 2 : Math.min(i, 1)];
      ribbon(this.strokes, a, b, c, final ? 12 : 7, final ? 0xffc76a : 0x3caba8, 0.73 * fade, tail, tip);
      ribbon(this.strokes, a, b, c, final ? 3.7 : 2.8, 0xfff4d8, 0.95 * fade, tail, tip);
      if (final)
        ribbon(
          this.ground,
          [a[0] - 18, a[1] + 12],
          [b[0], b[1] + 16],
          [c[0] - 10, c[1] + 5],
          3,
          0x88d6cf,
          0.8 * fade,
          tail,
          tip,
        );
    });
  }
  private drawPress(skill: SkillDefinition, raw: number) {
    const prep = skill.timeline.hits[0].activeTicks[0],
      release = skill.timeline.hits.at(-1)!.activeTicks[0];
    const age = raw - release,
      frame = raw < prep ? 0 : age < 0 ? 1 : age < 8 ? 2 : age < 19 ? 3 : 0;
    const alpha = unit((raw - 2) / 6) * unit((skill.timeline.totalTicks - raw) / 12);
    this.press.texture = this.art.pressFrames[frame];
    this.press.alpha = alpha;
    this.press.scale.set(0.94);
    this.press.position.set(41 - (age >= 0 && age < 4 ? 4 - age : 0), 4);
    this.ground.ellipse(88, 5, 70, 9).fill({ color: 0x1e1916, alpha: 0.38 * alpha });
    if (raw >= prep - 4 && age < 0) {
      const charge = unit((raw - prep) / (release - prep));
      for (let i = 0; i < 3; i++) {
        const x = 30 + i * 14;
        this.strokes
          .moveTo(x, -75 - charge * 4)
          .lineTo(x + 2, -82 - charge * (8 + i * 2))
          .stroke({ color: 0xffd690, width: 1.5, alpha: (0.32 + 0.45 * charge) * alpha });
      }
    }
    if (age >= 0 && age < 14) {
      const t = age / 14,
        fade = 1 - t,
        head = 205;
      this.strokes
        .ellipse(head + t * 26, -37, 5 + t * 7, 22 + t * 12)
        .stroke({ color: 0xffdf95, width: 3 * fade + 0.7, alpha: fade * 0.87 });
      for (let i = 0; i < 7; i++) {
        const y = -52 + i * 5,
          x = head + 10 + (i % 3) * 7 + t * 37;
        this.strokes
          .moveTo(x, y)
          .lineTo(x + 9 + (i % 4) * 3, y + (i - 3) * 1.8)
          .stroke({ color: i % 2 ? 0xffd78a : 0xbce8de, width: 1.9, alpha: fade });
      }
    }
  }
  private drawKick(skill: SkillDefinition, raw: number,areaScale:number) {
    const stamp = skill.timeline.hits[0].activeTicks[0],
      kick = skill.timeline.hits.at(-1)!.activeTicks[0];
    const gather = unit((raw - 2) / (kick - 2)),
      age = raw - kick;
    if (skill.timeline.hits[0].vfxType===KICK_STAMP && raw>=KICK_DRAW.start && age<0) {
      // Ground streams converge on the same pocket as the simulation, mirrored by the actor container.
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4+.18, t=(gather*1.65+i*.27)%1;
        const dx=KICK_DRAW.centerX+Math.cos(angle)*KICK_DRAW.radiusX*areaScale-KICK_DRAW.pocketX;
        const dy=Math.sin(angle)*KICK_DRAW.radiusY*areaScale;
        const x=KICK_DRAW.pocketX+dx*(1-t), y=dy*(1-t);
        this.ground.moveTo(x+dx*.09,y+dy*.09-3)
          .quadraticCurveTo(x+dx*.05,y+dy*.05+1,x,y)
          .stroke({color:i%2?0xe7cca1:0xc68d60,width:1.3+gather,alpha:.76*Math.sin(t*Math.PI)});
      }
    } else if (age < 0) {
      for (let i = 0; i < 7; i++) {
        const side = i % 2 ? 1 : -1,
          u = (i * 0.19 + gather) % 1;
        const x = side * (11 + (1 - u) * (63 + i * 3)),
          y = 2 + (i % 3) * 2 - 5 * Math.sin(u * Math.PI);
        this.ground
          .moveTo(x + side * (4 + (1 - u) * 9), y - 1)
          .lineTo(x, y)
          .stroke({
            color: i % 2 ? 0xe5b583 : 0xe9d3a6,
            width: 1.9,
            alpha: Math.sin(u * Math.PI) * gather * 0.86,
          });
      }
    }
    if (raw >= stamp && raw < stamp + 12) {
      const t = (raw - stamp) / 12;
      this.ground
        .ellipse(7, 3, 12 + t * 49, 2 + t * 8)
        .stroke({ color: 0xe7c69a, width: 2.1, alpha: 0.85 * (1 - t) });
    }
    if (age >= 0 && age < 15) {
      const t = age / 15,
        tail = unit(t * 0.82),
        tip = 0.84 + 0.16 * unit(age / 4);
      ribbon(this.strokes, [39, -55], [104, -39], [234, -22], 8.4, 0xbd532c, 0.78 * (1 - t), tail, tip);
      ribbon(this.strokes, [57, -54], [134, -41], [232, -24], 3, 0xffe0a1, 0.95 * (1 - t), tail, tip);
      for (let i = 0; i < 8; i++) {
        const x = 32 + i * 18 + t * (8 + i * 2),
          y = 6 - (i % 3) * 3 - (8 + (i % 4)) * Math.sin(t * Math.PI);
        this.ground
          .moveTo(x, y)
          .lineTo(x + 5 + (i % 4), y - 2)
          .stroke({ color: 0xdab182, width: 2.3, alpha: 1 - t });
      }
    }
  }
}
