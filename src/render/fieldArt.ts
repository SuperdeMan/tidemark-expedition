import type {Graphics} from 'pixi.js';
import type {GroundLootEntity} from '@core/dungeonRun';

export function seal(g:Graphics,x:number,y:number,r:number,tick:number,color:number,progress=1){
  const pulse=.5+.5*Math.sin(tick*.075);
  g.ellipse(x,y,r,r*.32).fill({color,alpha:.1+.06*pulse}).stroke({color:0x130e1b,width:3,alpha:.63});
  g.ellipse(x,y,r,r*.32).stroke({color,width:1.6,alpha:.94});
  g.ellipse(x,y,r*.81,r*.26).stroke({color,width:1,alpha:.7});
  for(let i=0;i<8;i++){
    const a=tick*.018+i*Math.PI*.25,dx=Math.cos(a),dy=Math.sin(a)*.32;
    const cx=x+r*dx,cy=y+r*dy;
    g.poly([cx-3,cy,cx,cy-2,cx+3,cy,cx,cy+2]).fill({color:i<progress*8?0xfff8d2:color,alpha:.86});
    if(i%2===0){
      const py=(tick+i*5)%36;
      g.moveTo(cx,cy-py).lineTo(cx,cy-py-5).stroke({color,width:1.5,alpha:1-py/36});
    }
  }
}

export function durability(g:Graphics,x:number,y:number,value:number,max:number,color=0xffce68){
  const w=54, pct=Math.min(1,Math.max(0,value/Math.max(1,max)));
  g.poly([x-31,y,x-27,y-4,x+27,y-4,x+31,y,x+27,y+4,x-27,y+4])
    .fill(0x17131e).stroke({color:0xb79762,width:1});
  if(pct>0){
    g.rect(x-w*.5,y-2,w*pct,4).fill(color);
    g.moveTo(x-w*.5,y-1.5).lineTo(x-w*.5+w*pct,y-1.5).stroke({color:0xfff5d5,width:1.1,alpha:.86});
  }
}

export function wardGem(g:Graphics,x:number,y:number,r:number,color:number,tick:number) {
  const height=r*1.32;
  g.circle(x,y,r*1.8).fill({color,alpha:.15+.06*Math.sin(tick*.12)});
  g.poly([x,y-height,x+r,y-r*.15,x+r*.53,y+r*.75,x,y+height,x-r*.66,y+r*.56,x-r,y-r*.1])
    .fill(0x281a39).stroke({color:0x180f19,width:3});
  for(const dir of [-1,1]){
    g.poly([x,y-height,x+r*dir,y-r*.15,x+r*.4*dir,y+r*.68,x,y+height,x,y-r*.35])
      .fill({color,alpha:dir>0?.6:.99}).stroke({color:0xffebbd,width:1,alpha:.92});
  }
  g.poly([x,y-height,x+r*.36,y-r*.2,x,y+r*.64,x-r*.41,y-r*.12]).fill({color:0xfffcee,alpha:.86});
  g.star(x-r*.6,y-r*.45,4,r*.42,1.1,tick*.04).fill(0xfffce6);
}

/** A mounted barrel, recoil and vent steam share the walker's world origin. */
export function walkerCannon(g:Graphics,x:number,y:number,facing:number,heat:number,flash:number,venting:boolean,tick:number,quiet:boolean){
  const advance=(dx:number)=>x+facing*(dx-flash*.55);
  const lit=venting?0xff6933:heat>=75?0xffb550:0x87eaff;
  const edge=0x211a24;
  const plate=(from:number,to:number,top:number,h:number,color:number)=>{
    const w=to-from;
    g.rect(Math.min(advance(from),advance(to)),y+top,w,h).fill(color);
  };
  plate(19,90,-7,14,edge);
  plate(21,89,-5,10,0x595552);
  plate(23,89,-4,3,0xa9936f);
  plate(22,87,2,3,0x393339);
  for(const [a,b,h] of [[25,56,14],[58,65,9],[78,94,11]]){
    g.poly([advance(a),y-h+4,advance(a+4),y-h,advance(b),y-h,advance(b),y+h,advance(a+4),y+h,advance(a),y+h-4])
      .fill(0x504741).stroke({width:2,color:edge});
    plate(a+4,b,-h+1,3,0xcdab72);
    plate(a+5,b,h-4,3,0x30272b);
  }
  for(let j=0;j<4;j++)plate(30+j*6,33+j*6,-6,11,j*25<heat?lit:0x261e1c);
  plate(88,92,-7,14,lit);
  g.circle(advance(22),y+4,9).fill(0x958059).stroke({width:2,color:edge});
  g.circle(advance(22),y+4,4).fill(lit);
  if(venting&&!quiet)for(let j=0;j<4;j++){
    const t=((tick+j*9)%36)/36;
    g.circle(advance(30+j*5-15*t),y-14-47*t,3+8*t).fill({color:0xe0f6ff,alpha:(1-t)*.66});
  }
  if(flash>0){
    const fade=flash/12,muzzle=advance(95),end=x+facing*730;
    g.moveTo(muzzle,y).lineTo(end,y).stroke({width:14*fade,color:0xff6d1c,alpha:.52*fade});
    g.moveTo(muzzle,y).lineTo(end,y).stroke({width:4*fade,color:0xfff4b6,alpha:fade});
    g.star(muzzle,y,7,(quiet?19:31)*fade,11*fade,tick*.1).fill({color:0xffdf82,alpha:fade});
  }
}

export function campFire(g:Graphics,x:number,y:number,tick:number) {
  for(const side of [-1,1]){
    g.moveTo(x-side*20,y).lineTo(x+side*20,y-13).stroke({width:7,color:0x43211b});
    g.moveTo(x-side*20,y-2).lineTo(x+side*20,y-15).stroke({width:2,color:0xd88340});
  }
  for(let i=0;i<7;i++){
    const t=(i*11+tick)%33/33,dx=Math.sin(i*13+t*3)*11;
    const h=(1-t)*15+2,cy=y-8-t*36;
    g.poly([x+dx-h*.7,cy,x+dx,cy+h*.6,x+dx+h*.6,cy,x+dx+Math.sin(t*6)*7,cy-h*1.8])
      .fill({color:i%2?0xff5522:0xffbc37,alpha:1-t*.84});
  }
  g.star(x,y-15,5,13,7).fill({color:0xfff4ba,alpha:.82});
}

export function cocoon(g:Graphics,x:number,y:number,tick:number){
  const r=23+Math.sin(tick*.13)*2;
  g.ellipse(x,y-33,r,35).fill(0x4d182b).stroke({color:0x200e19,width:3});
  for(let j=0;j<3;j++)g.ellipse(x,y-33,r*(.96-j*.23),30-j*6)
    .fill({color:j===2?0xff7b5b:0xcf224b,alpha:.44});
  for(let i=-2;i<=2;i++){
    const sx=x+i*9;
    g.moveTo(x-4,y-68).quadraticCurveTo(sx+15,y-47,sx,y-31).quadraticCurveTo(sx-8,y-12,x+4,y)
      .stroke({color:0xffafa1,width:1.5,alpha:.68});
    g.moveTo(x+4,y-68).quadraticCurveTo(sx-19,y-35,x+2,y)
      .stroke({color:0x6d132e,width:2.6,alpha:.79});
  }
  g.star(x-6,y-38,4,8,2).fill(0xffd7b6);
}

export function elementalStrike(g:Graphics,x:number,y:number,color:number,p:number){
  const fade=1-p;
  for(let j=0;j<3;j++){
    const drift=j*31+Math.floor(p*10);
    const points=[x+Math.sin(drift)*36,y-218,x-10,y-161,x+20,y-148,x+Math.sin(drift+3)*24,y-95,
      x-8,y-77,x+12,y-63,x,y];
    for(const width of [10,2]){
      g.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
      g.stroke({color:width>2?color:0xfff4de,width,alpha:fade*(width>2?.4:.86)});
    }
  }
  g.ellipse(x,y,46,14).fill({color,alpha:fade*.53});
  for(let i=0;i<10;i++){
    const dx=Math.cos(i*7.2)*65*p,dy=Math.sin(i*3.4)*30*p;
    g.star(x+dx,y+dy-Math.sin(p*Math.PI)*50,4,6,2,i).fill({color,alpha:fade});
  }
}

export function treasure(g:Graphics,item:GroundLootEntity,tick:number,color:number,height:number){
  const {x,y}=item,age=tick-item.createdTick;
  g.ellipse(x,y+1,16,5).fill({color:0x190f17,alpha:.6});
  if(item.kind==='gold'){
    for(let i=0;i<5;i++){
      const cx=x+Math.sin(i*11)*8,cy=y-i*2;
      g.ellipse(cx,cy,6.4,3.4).fill(0xaa541a).stroke({color:0x4a2416,width:1.4});
      g.ellipse(cx,cy-2,6.3,2.8).fill(0xffc242).stroke({color:0xffef9c,width:1});
    }
    g.star(x+4,y-12,4,4+Math.sin(age*.2)*2,1).fill(0xfffee1);
    return;
  }
  if(item.kind==='coal'){
    for(let i=0;i<3;i++){
      const cx=x+(i-1)*7,cy=y-4-(i%2)*5;
      g.poly([cx-8,cy+2,cx-4,cy-8,cx+3,cy-10,cx+8,cy,cx+3,cy+4])
        .fill(0x2a2532).stroke({color:0x160e14,width:1.6});
      g.poly([cx-5,cy-4,cx,cy-9,cx+4,cy-5,cx+1,cy-1]).fill(0x6e6672);
      g.moveTo(cx-5,cy+1).lineTo(cx+1,cy-1).lineTo(cx+4,cy-5).stroke({color:0xff9754,width:1.5});
    }
    return;
  }
  if(item.kind==='card'){
    g.poly([x-13,y-24,x+6,y-29,x+13,y-5,x-6,y]).fill(0x48275a).stroke({color:0xffcd79,width:2});
    g.star(x,y-15,5,7,3).fill(0xffda7d);
  }
  const pulse=Math.sin(age*.12);
  seal(g,x,y,20+pulse*2,tick,color);
  for(let i=0;i<3;i++){
    const width=[15,8,2.5][i],h=height*(.83+i*.08)+pulse*3;
    g.poly([x-width,y,x-width*.28,y-h*.78,x,y-h,x+width*.28,y-h*.78,x+width,y])
      .fill({color:i===2?0xfffffa:color,alpha:[.19,.36,.66][i]});
  }
  for(let i=0;i<(item.rarity==='epic'?13:5);i++){
    const f=(age+i*19)%72/72,dx=Math.sin(i*7.7+f*4)*16;
    g.star(x+dx,y-height*f,4,1+Math.sin(f*Math.PI)*3,1).fill({color:i%2?color:0xfff9c5,alpha:1-f});
  }
}
