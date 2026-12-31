import { withVoyages } from '@core/voyages';
import type { AABB3D, Facing } from '@core/types';
import type { Brush } from './worldLooks';

export type Pattern = 'sweep' | 'orbit' | 'lance' | 'rain' | 'impact' | 'bloom' | 'fan';

/** Place a release inside this stage's live volume, including rear and elevated stages. */
export function projectRelease(bounds: AABB3D, facing: Facing, xRatio: number, heightRatio: number) {
  const u = Math.max(.08, Math.min(.92,xRatio)), v = Math.max(.12,Math.min(.88,heightRatio));
  const x = bounds.xMin + (bounds.xMax-bounds.xMin)*(facing===1 ? u : 1-u);
  const z = bounds.zMin + Math.min(170,bounds.zMax-bounds.zMin)*v;
  return {x, y:(bounds.yMin+bounds.yMax)*.5-z};
}
export type Sequence = readonly [Brush, Pattern];
export const AWAKENINGS = withVoyages<readonly [Sequence, Sequence, Sequence]>({
  weapon_master: [
    ['cross', 'sweep'],
    ['storm', 'orbit'],
    ['slash', 'lance'],
  ],
  berserker: [
    ['pillar', 'rain'],
    ['vortex', 'orbit'],
    ['cross', 'impact'],
  ],
  soul_bender: [
    ['brand', 'bloom'],
    ['summon', 'rain'],
    ['vortex', 'impact'],
  ],
  asura: [
    ['nova', 'orbit'],
    ['lightning', 'rain'],
    ['laser', 'lance'],
  ],
  striker: [
    ['burst', 'impact'],
    ['cross', 'sweep'],
    ['pillar', 'lance'],
  ],
  nen_master: [
    ['lightning', 'fan'],
    ['guard', 'orbit'],
    ['nova', 'bloom'],
  ],
  brawler: [
    ['brand', 'rain'],
    ['vortex', 'sweep'],
    ['shards', 'impact'],
  ],
  grappler: [
    ['storm', 'orbit'],
    ['burst', 'sweep'],
    ['nova', 'impact'],
  ],
  ranger: [
    ['muzzle', 'fan'],
    ['bullet', 'sweep'],
    ['cross', 'lance'],
  ],
  launcher: [
    ['meteor', 'rain'],
    ['laser', 'lance'],
    ['nova', 'impact'],
  ],
  mechanic: [
    ['summon', 'orbit'],
    ['laser', 'fan'],
    ['burst', 'rain'],
  ],
  spitfire: [
    ['bullet', 'rain'],
    ['muzzle', 'sweep'],
    ['meteor', 'impact'],
  ],
  elementalist: [
    ['meteor', 'rain'],
    ['vortex', 'orbit'],
    ['nova', 'bloom'],
  ],
  summoner: [
    ['summon', 'bloom'],
    ['brand', 'orbit'],
    ['lightning', 'rain'],
  ],
  battle_mage: [
    ['cross', 'fan'],
    ['nova', 'sweep'],
    ['laser', 'lance'],
  ],
  witch: [
    ['vortex', 'orbit'],
    ['meteor', 'fan'],
    ['summon', 'impact'],
  ],
  monk: [
    ['storm', 'sweep'],
    ['burst', 'fan'],
    ['lightning', 'lance'],
  ],
  crusader: [
    ['guard', 'bloom'],
    ['pillar', 'rain'],
    ['nova', 'impact'],
  ],
  exorcist: [
    ['summon', 'fan'],
    ['pillar', 'sweep'],
    ['meteor', 'impact'],
  ],
  avenger: [
    ['brand', 'lance'],
    ['vortex', 'bloom'],
    ['cross', 'sweep'],
  ],
  sword_master: [
    ['slash', 'fan'],
    ['cross', 'orbit'],
    ['lightning', 'lance'],
  ],
  vagabond: [
    ['storm', 'bloom'],
    ['slash', 'sweep'],
    ['nova', 'orbit'],
  ],
  demon_slayer: [
    ['cross', 'sweep'],
    ['brand', 'rain'],
    ['pillar', 'impact'],
  ],
  dark_knight: [
    ['vortex', 'lance'],
    ['brand', 'orbit'],
    ['cross', 'bloom'],
  ],
  rogue: [
    ['cross', 'fan'],
    ['slash', 'orbit'],
    ['shards', 'lance'],
  ],
  kunoichi: [
    ['pillar', 'rain'],
    ['meteor', 'sweep'],
    ['nova', 'fan'],
  ],
  vanguard: [
    ['laser', 'lance'],
    ['burst', 'sweep'],
    ['pillar', 'impact'],
  ],
  elven_knight: [
    ['guard', 'fan'],
    ['summon', 'orbit'],
    ['nova', 'bloom'],
  ],
},(rig)=>rig);
