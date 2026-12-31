import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { SkillDefinition, Vec3 } from '@core/types';
import { tempestFoot, type TempestRoute } from '@core/tempest';
import type { ActorSheet } from './worldArt';
import {paintSprite,type SkillBank} from './skillAtlas';

const unit = (n: number) => Math.max(0, Math.min(1, n));
export function tempestPose(skill: SkillDefinition, raw: number) {
  const hits = skill.timeline.hits,
    index = hits.findIndex((h) => raw <= h.activeTicks[1] + 1);
  if (index < 0) return { frame: 7, angle: -0.62 };
  const hit = hits[index],
    wind = raw < hit.activeTicks[0],
    last = index === hits.length - 1;
  if (raw < 5) return { frame: 0, angle: -0.76 };
  if (wind)
    return last
      ? { frame: 5, angle: -2.84 }
      : { frame: index % 2 ? 3 : 1, angle: index % 2 ? -2.16 : -2.78 };
  if (last) return { frame: 6, angle: 0.25 };
  return index % 2 ? { frame: 4, angle: -1.1 } : { frame: 2, angle: -0.13 };
}

export class TempestArt {
  readonly back = new Container();
  readonly front = new Container();
  private readonly blade = new Sprite();
  private readonly floor = new Graphics();
  private readonly trails = new Graphics();
  private readonly swords = Array.from({ length: 24 }, () => new Sprite());
  private readonly echoes = Array.from({ length: 3 }, () => {
    const root = new Container(),
      body = new Sprite(),
      weapon = new Sprite();
    body.anchor.set(0.5, 126 / 136);
    root.addChild(body, weapon);
    return { root, body, weapon };
  });
  constructor() {
    this.back.addChild(this.floor, ...this.swords, ...this.echoes.map((e) => e.root));
    this.front.addChild(this.trails,this.blade);
    this.hide();
  }
  hide() {
    this.front.visible = this.back.visible = false;
  }
  sync(
    route: TempestRoute,
    skill: SkillDefinition,
    raw: number,
    pos: Vec3,
    sheet: ActorSheet,
    gear: Texture,
    grip: number,
    width: number,
    gripY=.5,
    bank?:SkillBank,
    quiet=false,
  ) {
    this.front.visible = this.back.visible = true;
    this.blade.visible=false;
    this.front.position.set(-pos.x, -pos.y - pos.z);
    this.back.position.copyFrom(this.front.position);
    this.floor.clear();
    this.trails.clear();
    const hits = skill.timeline.hits,
      last = hits.at(-1)!.activeTicks;
    const release = unit((raw - last[0] + 3) / 10),
      stage = hits.findIndex((h) => raw >= h.activeTicks[0] - 3 && raw <= h.activeTicks[1] + 2);
    const { center, facing } = route;
    this.swords.forEach((s, i) => {
      const a = (i / this.swords.length) * Math.PI * 2 - 0.43,
        spread = unit((raw - (i%12) * 0.58) / 9);
      const x = center.x + facing * Math.cos(a) * (151 * spread + 8),
        floorY = center.y + Math.sin(a) * 46;
      const lift = Math.sin(a) < 0 ? 83 + Math.abs(Math.sin(a)) * 36 : 9;
      s.texture = gear;
      s.anchor.set(grip, gripY);
      s.scale.set(
        ((57 + Math.abs(Math.sin(a)) * 13) / gear.width) * facing,
        (57 + Math.abs(Math.sin(a)) * 13) / gear.width,
      );
      s.position.set(x + (center.x - x) * release * 0.65, floorY - lift + release * 18);
      s.rotation = facing * (-1.63 + 0.53 * Math.cos(a) + release);
      s.tint = i % 2 ? 0xf5da98 : 0x9ee6df;
      s.alpha = (i%2?.66:.54) * spread * (1 - release);
      if(skill.swordArray){
        // Each pass consumes four different swords from opposite sectors.
        // Keep the scene anchored to the array, independent of camera scroll.
        const hit=hits[1+((i*7)%24)]!;
        const arc=unit((raw-hit.activeTicks[0]+5)/8);
        const foot=tempestFoot(route,skill,hit.activeTicks[0]);
        s.position.x+=(foot.x-s.position.x)*arc;
        s.position.y+=(foot.y-60-s.position.y)*arc-46*Math.sin(arc*Math.PI);
        s.rotation+=facing*arc*1.6;
        s.alpha*=unit((1-arc)*2)*(quiet?.7:1);
      }
      if (s.alpha > 0.04)
        this.floor
          .ellipse(x, floorY, 9, 2.5)
          .stroke({ color: 0xd7c28b, width: 1.1, alpha: 0.37 * s.alpha });
    });
    this.echoes.forEach((echo, i) => {
      const previous = raw - (3 - i) * 2;
      echo.root.visible = stage >= 0 && previous >= 6 && (!quiet||i===2);
      if (!echo.root.visible) return;
      const foot = tempestFoot(route, skill, previous),
        pose = tempestPose(skill, previous);
      const index = sheet.awakeningStart! + pose.frame,
        [gx, gy] = sheet.grips[index];
      echo.root.position.set(foot.x, foot.y);
      echo.root.scale.set(foot.facing, 1);
      echo.body.texture = sheet.frames[index];
      echo.weapon.texture = gear;
      echo.weapon.anchor.set(grip, gripY);
      echo.weapon.scale.set(width / gear.width);
      echo.weapon.position.set(gx, gy);
      echo.weapon.rotation = pose.angle;
      echo.body.tint = echo.weapon.tint = stage === hits.length - 1 ? 0xf2d29b : 0x96d7d6;
      echo.root.alpha = 0.14 + i * 0.095;
    });
    if (stage < 0) return;
    if(bank&&skill.swordArray){
      // A short sprite follows every contact, even when adjacent windows
      // meet at high attack speed. The sword and afterimages use the same clock.
      let index=hits.length-1;
      while(index>=0&&hits[index]!.activeTicks[0]-1>raw)index--;
      if(index<0)return;
      const t=raw-hits[index]!.activeTicks[0]+1;
      const final=index===hits.length-1;
      if(t>=(final?11:6))return;
      const p=tempestFoot(route,skill,raw),frac=unit(t/(final?10:5));
      const key=final?'rise':index===0?'myriad':index%3?'slash':'bladeWind';
      paintSprite(this.blade,bank,key,Math.min(3,Math.floor(frac*4)),
        index===0?center.x:p.x+p.facing*22,center.y-(final?68:52),
        final?276:307,final?217:index===0?168:137,p.facing,
        Math.min(1,(1-frac)*3)*(quiet?.8:1),.5,.5,final||!index?0:index%2?.31:-.32);
      return;
    }
    const start = hits[stage].activeTicks[0],
      final = stage === hits.length - 1;
    const end = hits[stage].activeTicks[1];
    const through = Math.min(raw, end + 1);
    const points = [];
    for (let j = 0; j <= 5; j++) {
      const t = Math.max(start - 3, through - 5 + j),
        foot = tempestFoot(route, skill, t),
        pose = tempestPose(skill, t);
      const [gx, gy] = sheet.grips[sheet.awakeningStart! + pose.frame];
      const tip = width * (1 - grip),
        x = foot.x + foot.facing * (gx + Math.cos(pose.angle) * tip),
        y = foot.y + gy + Math.sin(pose.angle) * tip;
      points.push({ x, y });
    }
    if (raw >= start) {
      const from = tempestFoot(route, skill, start - 3),
        tip = points[points.length - 1];
      const ax = from.x,
        ay = from.y - (stage % 2 ? 32 : 67);
      const midX = (ax + tip.x) * 0.5,
        midY = (ay + tip.y) * 0.5 + (stage % 2 ? 21 : -26);
      const fade = unit((end + 3 - raw) / 3),
        band = final ? 16 : 10;
      this.floor
        .moveTo(ax, ay)
        .quadraticCurveTo(midX, midY - band, tip.x, tip.y)
        .quadraticCurveTo(midX, midY + band, ax, ay)
        .fill({ color: final ? 0x83502c : 0x226764, alpha: 0.67 * fade });
      this.floor
        .moveTo(ax, ay)
        .quadraticCurveTo(midX, midY - band * 0.67, tip.x, tip.y)
        .quadraticCurveTo(midX, midY + band * 0.46, ax, ay)
        .fill({ color: final ? 0xffcb74 : 0x92eee2, alpha: 0.9 * fade });
      this.trails
        .moveTo(ax, ay)
        .quadraticCurveTo(midX, midY - band * 0.36, tip.x, tip.y)
        .stroke({ color: 0xfff5d7, width: final ? 2.8 : 1.7, alpha: 0.9 * fade });
    }
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        fraction = i / points.length;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        length = Math.hypot(dx, dy);
      if (length < 1) continue;
      const width = (final ? 8 : 4.8) * fraction,
        nx = (-dy / length) * width,
        ny = (dx / length) * width;
      this.trails
        .poly([
          a.x - nx * 0.5,
          a.y - ny * 0.5,
          b.x - nx,
          b.y - ny,
          b.x + nx,
          b.y + ny,
          a.x + nx * 0.5,
          a.y + ny * 0.5,
        ])
        .fill({ color: final ? 0xeeb34f : 0x59c2bb, alpha: 0.31 + 0.43 * fraction });
      this.trails
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: 0xfff3cd, width: final ? 2.9 : 1.7, alpha: 0.78 * fraction });
    }
    if (final && raw >= start && raw <= last[1] + 1) {
      const foot = tempestFoot(route, skill, raw),
        u = unit((raw - start) / (last[1] - start + 1));
      this.trails
        .moveTo(foot.x - foot.facing * (54 + 42 * u), foot.y - 108)
        .quadraticCurveTo(foot.x, foot.y - 64, foot.x + foot.facing * (105 + 9 * u), foot.y - 37)
        .stroke({ color: 0xffce76, width: 4.8 - 2 * u, alpha: 0.9 });
    }
  }
}
