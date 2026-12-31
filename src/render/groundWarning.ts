import type { Graphics } from "pixi.js";
import type { ActiveTelegraph } from "@core/types";
import { drawThunderTell } from './thunderArt';

/** Draw a 4-sided dashed perimeter along the exact XY warning bounds (never overwritten by solid stroke). */
export function drawDashedRect(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  dashLen: number,
  gapLen: number,
  stroke: { color: number; width: number; alpha?: number },
): void {
  const step = Math.max(2, dashLen + gapLen);
  // Top edge (left -> right)
  for (let dx = 0; dx < w; dx += step) {
    g.moveTo(x + dx, y).lineTo(x + Math.min(w, dx + dashLen), y).stroke(stroke);
  }
  // Bottom edge (left -> right)
  for (let dx = 0; dx < w; dx += step) {
    g.moveTo(x + dx, y + h).lineTo(x + Math.min(w, dx + dashLen), y + h).stroke(stroke);
  }
  // Left edge (top -> bottom)
  for (let dy = 0; dy < h; dy += step) {
    g.moveTo(x, y + dy).lineTo(x, y + Math.min(h, dy + dashLen)).stroke(stroke);
  }
  // Right edge (top -> bottom)
  for (let dy = 0; dy < h; dy += step) {
    g.moveTo(x + w, y + dy).lineTo(x + w, y + Math.min(h, dy + dashLen)).stroke(stroke);
  }
}

/** Bands taper inside the attack. The four gilded points still mark the exact contact bounds. */
export function drawGroundWarning(g: Graphics, t: ActiveTelegraph, highContrast=false) {
  const feint=t.style==='dashed_feint', p=Math.max(0,Math.min(1,t.progress));
  const {x:cx,y:cy,halfW:rx,halfY:ry}=t;
  if (t.lightningPhase) {
    drawThunderTell(g,t,highContrast);
    return;
  }
  const cool=t.icon==='frost', ring=t.shape==='ring';
  const edge=highContrast ? (feint?0x76ffff:0xffed79) : feint?0x8ffffc:cool?0xb4f4ff:p>.77?0xffe8ae:0xff945c;
  const ink=feint?0x298baf:cool?0x3ebaff:0xcd3215;
  const x=cx-rx,y=cy-ry,w=rx*2,h=ry*2;
  const power=highContrast?1.65:1;
  if(feint){
    if(highContrast)drawDashedRect(g,x,y,w,h,14,10,{color:0x141021,width:6});
    drawDashedRect(g,x,y,w,h,14,10,{color:edge,width:2*power,alpha:.94});
  }else{
    const n=Math.min(11,rx*.26,ry*.45);
    for(const sx of [-1,1])for(const sy of [-1,1]){
      const a=cx+rx*sx,b=cy+ry*sy;
      g.poly([a,b,a-sx*n*1.7,b,a-sx*n*.42,b-sy*n*.42,a,b-sy*n*1.15])
        .fill({color:edge,alpha:.99}).stroke({width:1.3*power,color:0x28121a,alpha:.88});
    }
  }
  if(ring){
    // Impact waves use a clockwork seal. The smaller ring grows until contact.
    g.ellipse(cx,cy,rx,ry).fill({color:ink,alpha:.09+.18*p})
      .stroke({color:0x230e17,width:4*power,alpha:.75});
    g.ellipse(cx,cy,rx,ry).stroke({color:edge,width:1.9*power,alpha:.95});
    const sweep=.12+p*.88;
    g.ellipse(cx,cy,rx*sweep,ry*sweep).fill({color:ink,alpha:.15})
      .stroke({color:edge,width:2*power,alpha:.85});
    for(let i=0;i<16;i++){
      const a=Math.PI*i/8+p*.26, dx=Math.cos(a)*rx,dy=Math.sin(a)*ry;
      g.moveTo(cx+dx*.96,cy+dy*.96).lineTo(cx+dx*(i%4?.89:.72),cy+dy*(i%4?.89:.72));
    }
    g.stroke({color:edge,width:1.7*power,alpha:.97});
    return;
  }
  drawChargeLane(g,cx,cy,rx,ry,p,t.facing??1,edge,ink,highContrast,feint);
}

export function drawChargeLane(g:Graphics,cx:number,cy:number,rx:number,ry:number,p:number,dir:number,
    edge:number,ink:number,highContrast=false,feint=false) {
  const x=cx-rx*dir,end=cx+rx*dir,tip=Math.min(24,rx*.35)*dir,w=rx*2;
  const point=x+dir*w*p;
  const tone=highContrast?1.55:1;
  // Open, swept rails and a moving spearhead show direction, even when the caster is occluded.
  g.poly([x,cy-ry,x+tip,cy-ry*.86,end-tip,cy-ry*.86,end,cy,end-tip,cy+ry*.86,x+tip,cy+ry*.86,x,cy+ry])
    .fill({color:ink,alpha:(feint?.08:.18)+.14*p});
  for(const s of [-1,1]){
    if(!feint) {
      const line=cy+s*ry;
      g.poly([x,line,end,line,end-tip,line-s*3,x+tip,line-s*2])
        .fill({color:edge,alpha:.94}).stroke({color:0x210f1d,width:tone,alpha:.82});
      g.moveTo(x+tip,cy+s*ry*.8).lineTo(end-tip,cy+s*ry*.8)
        .stroke({color:edge,width:tone,alpha:.55});
    }
    g.poly([x,cy+s*ry*.2,point,cy,point-Math.min(14,rx*p)*dir,cy+s*ry*.76,x,cy+s*ry*.6])
      .fill({color:ink,alpha:.18+.3*p});
  }
  const step=Math.max(32,Math.min(66,rx*.48));
  for(let i=step*.6;i<w-9;i+=step){
    const dx=x+dir*i;
    g.moveTo(dx-dir*7,cy-ry*.3).lineTo(dx,cy).lineTo(dx-dir*7,cy+ry*.3)
      .stroke({color:edge,alpha:i<w*p?.85:.46,width:tone*2.2});
  }
  const back=point-dir*Math.min(18,rx*p);
  g.poly([point,cy,back,cy-ry*.75,(back+point)*.5,cy,back,cy+ry*.75])
    .fill({color:edge,alpha:.95}).stroke({color:0xffefc8,width:tone,alpha:p});
}
