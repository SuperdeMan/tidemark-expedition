import table from '@data/art/skill-pass.json';
import type { Texture, Sprite } from 'pixi.js';
import type { SkillDefinition } from '@core/types';
import type { ArtJob } from './worldLooks';
import type { Figure } from './castScore';

export type PaintRect = readonly number[];
export interface ComboCell {
  readonly body:PaintRect;
  readonly coat:PaintRect;
  readonly grip:readonly number[];
  readonly offHand?:readonly number[];
  readonly direction?:number;
}
const combo:Readonly<Record<string,readonly ComboCell[]>>=table.actorTracks;
const airZ:Readonly<Record<string,string>>=table.airZ;
export const comboCells=(job:ArtJob)=>combo[job];
const rigs:Partial<Record<ArtJob,readonly string[]>>=table.rigs;
export const skillRigs=(job:ArtJob)=>rigs[job]??[];
export const comboAtlasURL=(job:ArtJob)=>'/art/world/skill-fx/'+job+'-poses.webp';
export type PaintFrames = Readonly<Record<string, readonly PaintRect[]>>;
export type SkillBank = ReadonlyMap<string, readonly Texture[]>;

const tiles: Readonly<Record<string, PaintFrames>> = table.atlas;
const routes: Readonly<Record<string, readonly string[]>> = table.routes;
const figures: Readonly<Record<string, string>> = table.figures;
const releases: Readonly<Record<string,string>> = table.releases;
export const releasePaint=(id?:string)=>id&&Object.hasOwn(releases,id)?releases[id]:undefined;
const defaults: Readonly<Record<string, Readonly<Record<string,string>>>> = table.slots;
export const skillAtlasURL=(job:ArtJob)=>'/art/world/skill-fx/'+job+'.webp';
export const skillFrames=(job:ArtJob):PaintFrames=>tiles[job]!;
export const extraIconIds: readonly string[]=table.icons;
export const baseIdForDuel=(job:ArtJob, key:string)=>defaults[job]?.[key];
export const authoredFigure=(id:string)=>Object.hasOwn(figures,id)?figures[id] as Figure:undefined;

export function paintKey(id:string|undefined, layer:'cast'|'flight'|'field'='cast') {
  const row=id && Object.hasOwn(routes,id)?routes[id]:undefined;
  return row?.[layer==='cast'?0:layer==='flight'?1:2]??row?.[0];
}

export function castPaint(skill:SkillDefinition, job:ArtJob) {
  const id=skill.id;
  const key=paintKey(id);
  if (key) return key;
  if (id.startsWith('air_z_'))return airZ[job];
  if (id.startsWith('dash_attack_') || id.startsWith('air_basic_') ||
      id.startsWith('step_basic_') || id.startsWith('backstep_attack_')) {
    const kind=skill.timeline.hits[0]?.vfxType;
    if (kind==='magic_orb'&&airZ[job]==='starcast')return 'starcast';
    return paintKey(baseIdForDuel(job,'X'));
  }
  if(id.startsWith('monk_stance_'))return 'fist';
  return;
}

export function prepareSkillBank(job:ArtJob,
  cut:(x:number,y:number,w:number,h:number,...logical:number[])=>Texture):SkillBank {
  const bank = new Map<string,Texture[]>();
  for (const [name,frames] of Object.entries(skillFrames(job))) {
    const images=frames.map(([x,y,w,h,...logical])=>cut(x,y,w,h,...logical));
    bank.set(name,images);
  }
  return bank;
}

// Shared registration for Pixi and Canvas. Source frames are closely trimmed
// and retain their size relative to the largest frame in the same animation.
export function paintSprite(sprite:Sprite,bank:SkillBank,key:string,index:number,
  x:number,y:number,maxWidth:number,maxHeight:number,dir:number,alpha:number,
  pivotX=.5,pivotY=.5,angle=0,tint=0xffffff) {
  const frames=bank.get(key);
  if (!frames?.length) return false;
  const n=Math.max(0,Math.min(frames.length-1,Math.floor(index)));
  const tex=frames[n]!;
  let width=tex.width,height=tex.height;
  for (let i=0;i<frames.length;i++){
    width=Math.max(width,frames[i]!.width);
    height=Math.max(height,frames[i]!.height);
  }
  const scale=Math.min(maxWidth/width,maxHeight/height);
  sprite.texture=tex;
  sprite.label='skill:'+key+'/'+n;
  sprite.anchor.set(pivotX,pivotY);
  sprite.position.set(x,y);
  sprite.scale.set(dir*scale,scale);
  sprite.rotation=angle*dir;
  sprite.tint=tint;
  sprite.blendMode='normal';
  sprite.alpha=Math.min(1,Math.max(0,alpha));
  sprite.visible=alpha>.005;
  return true;
}
