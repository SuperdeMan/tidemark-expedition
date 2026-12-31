import identities from '@data/art/identity-sockets.json';
import type { Container, Graphics } from 'pixi.js';

// Fit the lower corner to the floor without changing the grip or scale.
// When raising an item, it is the butt (or lower bow limb) that dips.
export function lowSwingAngle(angle: number, lean: number, clearance: number, reach: number, depth: number, rear=0): number {
  const tilt=angle+lean;
  if (Math.abs(tilt)>=Math.PI/2 || (tilt<=0 && !rear)) return angle;
  const run=tilt<0?rear:reach;
  if (run*Math.sin(Math.abs(tilt))+depth*Math.cos(tilt)<=clearance) return angle;
  const radius = Math.hypot(run, depth);
  if (clearance >= radius) return angle;
  const limit = Math.asin(Math.max(-1, clearance / radius)) - Math.atan2(depth, run);
  return (tilt<0 ? -limit : limit)-lean;
}

// The actor root follows the shadow. During a plunge the blade, inlay and
// glow pass through that plane together, without compressing the hilt.
export function clipPlunge(item: Container, floor: Graphics, active: boolean): void {
  if (active === (item.mask === floor)) return;
  if (active) {
    floor.rect(-256, -384, 512, 387).fill(0xffffff);
    item.mask = floor;
  } else {
    item.mask = null;
    floor.clear();
  }
}

// Regular cells 0–5 followed by the six job stances. Extended and travel
// poses already supply their own second hand. Coordinates stay actor-local.
const rearGrips: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  rogue: identities.secondary.rogue as [number,number][],
  elven_knight: [
    [-17,-47],[4,-46],[7,-46],[6,-52],[-20,-59],[-19,-55],
    [-18,-37],[7,-14],[-6,-43],[2,-43],[1,-14],[-7,-36],
  ],
};

export function regularOffHand(job: string, pose: number) {
  return rearGrips[job]?.[pose];
}
