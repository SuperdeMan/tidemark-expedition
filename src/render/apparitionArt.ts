import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { SkillDefinition } from '@core/types';
import type { Cue } from './apparitionScore';
import type { Figure } from './castScore';

const tau=2*Math.PI;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const cream=0xfff5cc;

// Only replace a legacy motif when the corresponding illustration is ready.
// Key by skill, since a Voyage can reuse a scene with a different cast figure.
const illustratedFigures: Readonly<Partial<Record<Figure, readonly string[]>>> = {
  pillar: ['crusader_r'],
  gates: ['exorcist_r','sum_true_awakening','van_t'],
  aid: ['summoner_r','ek_t'],
  march: ['mechanic_t'],
  forge: ['witch_r','mec_true_awakening'],
  plume: ['crusader_t','avenger_r','avg_true_awakening','kun_y'],
};

export function apparitionReplacesCast(skill: string, figure: Figure): boolean {
  return illustratedFigures[figure]?.includes(skill) ?? false;
}

function stroke(g:Graphics,x:number,y:number,tx:number,ty:number,width:number,color:number,alpha:number) {
  if(alpha<=0)return;
  g.moveTo(x,y).lineTo(tx,ty).stroke({width,color,alpha});
}

function spark(g:Graphics,x:number,y:number,r:number,color:number,alpha:number) {
  g.poly([x-r,y,x-r*.18,y-r*.2,x,y-r*1.7,x+r*.18,y-r*.2,x+r,y,
    x+r*.18,y+r*.2,x,y+r*1.7,x-r*.18,y+r*.2]).fill({color,alpha});
}

function streak(g:Graphics,x:number,y:number,tx:number,ty:number,w:number,color:number,alpha:number) {
  const length=Math.max(1,Math.hypot(tx-x,ty-y)),nx=(ty-y)*w/length,ny=(x-tx)*w/length;
  g.poly([x,y,x+(tx-x)*.72+nx,y+(ty-y)*.72+ny,tx,ty,
    x+(tx-x)*.74-nx,y+(ty-y)*.74-ny]).fill({color,alpha});
}

/** Separate foreground and background tracks keep the player readable as the subject passes through. */
export class ApparitionArt {
  readonly back=new Container();
  readonly front=new Container();
  private readonly field=new Graphics();
  private readonly ink=new Graphics();
  private readonly subject=new Sprite();
  private readonly copies=Array.from({length:5},()=>new Sprite());
  constructor() {
    this.subject.anchor.set(.5);
    for(const s of this.copies)s.anchor.set(.5);
    this.back.addChild(this.field,...this.copies,this.subject);
    this.front.addChild(this.ink);
    this.hide();
  }
  hide() {
    this.back.visible=this.front.visible=false;
  }
  sync(cue:Cue,texture:Texture,skill:SkillDefinition,raw:number,z:number, replacement?:import('./round4Sheets').Round4SheetSpec) {
    const {scene,phase:p,x,y,angle,size,opacity,facing}=cue;
    const {color,route,satellites:n}=scene;
    const g=this.field.clear(),f=this.ink.clear();
    for(const layer of [this.back,this.front]) {
      layer.visible=true;
      layer.scale.set(facing,1);
      layer.position.set(0,-z);
      layer.alpha=opacity;
    }
    this.back.label='scene/'+scene.id;
    const scale=size/Math.max(texture.width,texture.height);
    this.subject.anchor.set(...(replacement?.anchor ?? [.5,.5] as const));
    this.subject.blendMode=replacement?.blendMode??'normal';
    this.subject.texture=texture;
    this.subject.scale.set(scale);
    this.subject.position.set(x,y);
    this.subject.rotation=angle;
    // Leave room for the moving objects. Several of the old icons otherwise
    // covered both the action on the floor and the target's silhouette.
    const backdrop=skill.id==='asura_r'||skill.id==='wm_awakening2_myriad_swords'||
      skill.id==='spitfire_r'||skill.id==='soul_bender_t';
    this.subject.alpha=backdrop?.18+.26*Math.max(0,1-Math.abs(p-3)*3):.81;
    for(const s of this.copies)s.visible=false;
    if(skill.id==='launcher_t'&&skill.stagedSequence&&!replacement){
      // Match the heavy gun to the beam drawn by the cast layer. World y=0
      // is the ground while this container moves with the airborne gunner.
      this.subject.rotation=Math.atan2(z-y-8,Math.max(42,287-x));
      this.front.visible=false;
      return;
    }
    if (replacement) {
      // A composed stage already contains its own satellites and impact light.
      this.back.label='scene/'+skill.id;
      this.subject.rotation=0;
      this.front.visible=false;
      return;
    }
    const duplicate=(i:number,cx:number,cy:number,proportion:number,a:number,rot=angle)=>{
      const s=this.copies[i];
      s.visible=true;s.texture=texture;s.position.set(cx,cy);s.scale.set(scale*proportion);
      s.rotation=rot;s.alpha=clamp(a);
    };
    const last=skill.timeline.hits.at(-1)!;
    const finish=last.activeTicks[0], age=raw-finish;
    const reach=Math.max(70,Math.min(475,last.hitbox.x[1]));
    const radius=size*.47;
    const light=clamp(1-Math.abs(p-3)*2.5);
    const charge=clamp(p/2.8);
    // A low shadow and crossing light paths give the apparition a ground plane.
    g.ellipse(x,3,radius*.91,8).fill({color:0x21162c,alpha:.26});
    const ripple=(cx:number,cy:number,r:number,depth:number,a:number)=>{
      g.ellipse(cx,cy,r,r*depth).stroke({color,width:3,alpha:a*.7});
      g.ellipse(cx,cy,r*.95,r*depth*.9).stroke({color:cream,width:1.1,alpha:a});
    };
    switch(route) {
      case 'breach':
      case 'gate':
      case 'snare': {
        const growth=clamp(p/2);
        for(let i=0;i<n;i++) {
          const u=(i+.5)/n,dx=(u-.5)*size*1.36;
          const height=(route==='gate'?1.5:route==='snare'?.96:.56)*(27+size*(.42+.38*Math.sin(i*11+1)))*growth;
          const tx=x+dx*(route==='snare'?(1-charge*.65):1.08);
          streak(g,x+dx,0,tx,-height,route==='breach'?11:5,color,.76);
          stroke(g,x+dx,0,tx,-height,1.2,cream,.8);
          if(route==='snare')g.moveTo(tx,-height).quadraticCurveTo(x,-height-52,x-dx*.28,-25)
            .stroke({width:1.5,color,alpha:.68});
        }
        if(route==='gate'){
          const d=radius*(1.18-charge*.41);
          for(const dir of [-1,1])stroke(f,x+dir*d,0,x+dir*d,-size,2,cream,.42+.5*light);
        }
        ripple(x,0,radius*(.4+growth),.18,.8);
        break;
      }
      case 'stampede':
      case 'herd':
      case 'parade': {
        const march=route==='parade';
        const copies=route==='herd'?3:march?2:1;
        for(let i=0;i<copies;i++){
          const step=(i+1)*size*(march?.76:.38);
          duplicate(i,x-step,y+(march?8:Math.sin(p*5-i)*17),march?.82:1-i*.13,march?.76:.48-i*.12);
        }
        for(let i=0;i<n;i++) {
          const u=(p*.73+i*.27)%1, cx=x+size*(.32-u*1.5);
          streak(g,cx-65,3,cx,-Math.sin(u*Math.PI)*(9+4*i),2+i%4,color,1-u);
          if(march)stroke(g,cx,-10,cx+10,1,1.6,cream,.65);
        }
        break;
      }
      case 'rift':
      case 'prism':
      case 'collapse':
      case 'eclipse':
      case 'flare': {
        const closing=route==='collapse' || route==='eclipse';
        const r=radius*(closing?1.8-charge*.84:1+light*.55);
        for(let i=0;i<n;i++) {
          const a=tau*i/n+p*(closing?1.3:.21), cs=Math.cos(a),sn=Math.sin(a);
          const t=(i%2?.74:1.1)*r;
          const cx=x+t*cs,cy=y+t*sn;
          const c=route==='eclipse' && i%2 ? 0x88eaff : color;
          if(route==='prism'||closing) {
            const b=a+tau/n;
            stroke(g,cx,cy,x+r*Math.cos(b),y+r*Math.sin(b),1.4,c,.69);
          }
          streak(g,x+.36*t*cs,y+.36*t*sn,cx,cy,3+light*7,c,.56);
          spark(f,cx,cy,2+light*3,cream,.83);
        }
        if(route==='rift'){
          const slit=clamp((p-.85)/.45);
          for(const dir of [-1,1])streak(f,x-dir*142*slit,y+dir*103*slit,x+dir*68,y-dir*50,4+7*light,cream,.77);
        }
        if(route==='flare')ripple(x,y,r,.95,.9);
        break;
      }
      case 'spring':
      case 'dive':
      case 'tide':
      case 'coil':
      case 'funnel':
      case 'stitch':
      case 'return': {
        const [px,py]=scene.points[Math.min(3,Math.floor(p))];
        const bend=route==='spring'?-97:route==='tide'?66:route==='stitch'?-35:26;
        for(let i=0;i<3;i++)g.moveTo(px,-py+i*5)
          .quadraticCurveTo((px+x)*.5,(y-py)*.5+bend*(1-i*.17),x,y+7*i)
          .stroke({width:i===0?6:1.5,color:i===1?cream:color,alpha:i===0?.34:.8});
        if(route==='coil'||route==='funnel'||route==='tide'){
          for(let i=0;i<n;i++){
            const t=(p*.49+i/n)%1,a=tau*t;
            const rx=radius*(route==='funnel'?.2+1.25*t:1);
            const cy=route==='funnel'?-size*t:y+Math.sin(a)*radius*.42;
            const l=Math.sin(a)>0?f:g;
            stroke(l,x+Math.cos(a-.2)*rx,cy+3,x+Math.cos(a)*rx,cy,2.5,color,.78);
          }
        } else {
          for(let i=0;i<3;i++) {
            const t=(i+1)*.19;
            duplicate(i,x+(px-x)*t,y+(-py-y)*t,.97,.21-i*.058);
          }
        }
        break;
      }
      case 'iris':
      case 'orbit':
      case 'unfurl':
      case 'pendulum':
      case 'sight': {
        const orbit=route==='orbit',r=radius*(1.12+light*.27);
        if(route==='pendulum'){
          for(const dir of [-1,1])stroke(g,85+dir*48,-288,x+dir*19,y,3,color,.69);
          g.moveTo(-15,-135).quadraticCurveTo(150,26,288,-135).stroke({color,width:2,alpha:.63});
        }
        for(let i=0;i<n;i++) {
          const a=tau*i/n+p*(orbit?1.54:.42),cos=Math.cos(a),sin=Math.sin(a);
          const cy=y+sin*r*(orbit?.61:1);
          const l=sin>0?f:g;
          if(route==='unfurl')streak(g,x+cos*r*.3,y+sin*r*.3,x+cos*r*1.37,y+sin*r*1.37,10,color,.6);
          if(route==='iris'||route==='sight'){
            const d=r+31*(1-charge);
            stroke(l,x+cos*d,y+sin*d,x+cos*(d+13),y+sin*(d+13),3.1,color,.78);
          }
          spark(l,x+cos*r,cy,orbit?7:3,cream,.83);
        }
        if(route==='iris'||route==='sight'){
          const target=route==='sight'?reach:Math.min(235,reach);
          stroke(g,x,y,target,-57,2,color,.74);
          if(light>0)streak(f,x,y,target,-57,5,cream,light);
        }
        break;
      }
      case 'conductor':
      case 'beacon':
      case 'jet':
      case 'rail': {
        const vertical=route==='beacon'||route==='conductor';
        const tx=vertical?x:reach,ty=vertical?0:y;
        const force=Math.max(light,clamp(1-Math.abs(p-1)*3)*.6);
        if(route==='conductor') {
          for(const dir of [-1,1]) {
            let prev=x;
            for(let i=1;i<=7;i++){
              const target=x+dir*(Math.sin(i*25+Math.floor(raw/3))*22+18);
              stroke(f,prev,y*(8-i)/7,target,y*(7-i)/7,2+force*3,color,.48+force*.5);
              prev=target;
            }
          }
        } else if (route==='beacon' && skill.id==='crusader_r') {
          // The light lands beneath the moving lantern. Both the footprint
          // and the filaments flare with the impact, without a second column.
          const width=7+force*21;
          g.poly([x-4,y,x+4,y,x+width,0,x-width,0]).fill({color,alpha:.18+force*.24});
          g.poly([x-2,y,x+2,y,x+width*.4,-1,x-width*.4,-1]).fill({color:cream,alpha:.56+force*.42});
          for(const side of [-1,1]) {
            stroke(g,x+side*3,y,x+side*width,0,1.5,color,.65);
            for(let i=0;i<4;i++){
              const t=(p*.94+i*.25)%1;
              spark(f,x+side*(5+width*t),y*(1-t),1.4+force*2.5,cream,Math.sin(t*Math.PI));
            }
            streak(g,x+side*width*.3,0,x+side*width*1.6,-8-30*force,3,color,.24+.62*force);
          }
          ripple(x,0,width*1.65,.21,.54+.38*force);
        } else {
          const thickness=3+force*15;
          stroke(g,x,y,tx,ty,thickness*2.35,color,.28+force*.4);
          stroke(g,x,y,tx,ty,thickness,cream,.4+force*.55);
          for(let i=0;i<n;i++){
            const t=(i/n+p*.61)%1,r=9+21*t;
            g.ellipse(x+(tx-x)*t,y+(ty-y)*t,vertical?r:r*.3,vertical?r*.3:r)
              .stroke({color,width:1.6,alpha:.32+force*.55});
          }
        }
        break;
      }
      case 'forge':
      case 'spill':
      case 'fall':
      case 'shower':
      case 'volley': {
        const fall=route==='fall'||route==='shower', scatter=route==='spill';
        for(let i=0;i<n;i++){
          const t=(p*.51+i/n)%1, u=i/Math.max(1,n-1);
          const tx=44+(reach-60)*u;
          const a=fall ? tx+88 : x, b=fall ? -285 : y;
          const arch=scatter?57:route==='volley'?29:7;
          const cx=a+(tx-a)*t,cy=b+(0-b)*t*t-Math.sin(t*Math.PI)*arch;
          streak(g,cx+(a-tx)*.13,cy-18-t*23,cx,cy,4,color,.85);
          spark(f,cx,cy,3,cream,.94);
          if(route==='shower' && i<3)duplicate(i,cx,cy,.28+.15*u,.85);
        }
        if(route==='forge')for(const dir of [-1,1]) {
          const cx=x+dir*radius;
          stroke(g,cx,0,cx,y*1.5,2.5,color,.74);
          stroke(g,cx,y*.8,cx-dir*radius*.4,y*.8,4,cream,.7);
        }
        break;
      }
      default: {
        const exhaustive:never=route;return exhaustive;
      }
    }
    // Lead actors and the floor use separate clocks. Marks land at real attack
    // windows even under hitstop, and do not invent contacts on a miss.
    if (skill.id==='battle_mage_r') {
      // A five-point mantle closes around the caster, then sheds its stars.
      const open=clamp((p-.25)*1.5), depart=clamp(p-2.32);
      const reach=32+open*36;
      for (const dir of [-1,1]) {
        for(let i=0;i<3;i++) {
          const tipX=dir*(reach-i*11)*(1+depart*.68);
          const tipY=-68-(53-i*28)*open-33*depart;
          streak(g,dir*10,-50+i*6,tipX,tipY,11-i*2,color,.78*(1-depart));
          stroke(g,dir*10,-50+i*6,tipX,tipY,1.7,cream,.98*(1-depart));
        }
      }
      for(let i=0;i<5;i++) {
        const a=tau*(i/5-.25)+p*.37;
        const sx=Math.cos(a)*reach,sy=-61+Math.sin(a)*reach;
        const tx=sx+(x-sx)*depart,ty=sy+(y-sy)*depart;
        spark(f,tx,ty,5+2*open,cream,.93);
        if(depart>0)stroke(g,sx,sy,tx,ty,2,color,1-depart);
      }
      ripple(0,0,35+27*open,.18,1-depart);
    } else if(skill.id==='el_awakening_astral_storm' || skill.id==='bz_extreme_overkill'){
      const rising=skill.id==='bz_extreme_overkill';
      for(const [i,hit] of skill.timeline.hits.entries()){
        const since=raw-hit.activeTicks[0];
        if(since < -13 || since > 14)continue;
        const px=48+(Math.min(390,hit.hitbox.x[1])-60)*(i+.5)/skill.timeline.hits.length;
        const fall=clamp(1+since/13),burst=clamp(since/14);
        ripple(px,1,18+fall*22+burst*48,.21,1-burst);
        if(rising){
          const h=(40+fall*110+72*burst)*(1-burst);
          for (const side of [-1,1]) {
            streak(g,px-48*side,2,px,0,4,color,1-burst);
            streak(f,px,0,px+side*(12+burst*62),-h,8,0xff572e,.78*(1-burst));
          }
        }else{
          const dx=px+115*(1-fall),dy=-312*(1-fall*fall);
          streak(g,dx+45,dy-116,dx,dy,10,color,(1-burst)*.82);
          spark(f,dx,dy,9+10*burst,cream,1-burst);
        }
      }
    } else if(skill.id==='wm_awakening2_myriad_swords'){
      // Three independent approaches converge, then return to the hand.
      for (let i=0;i<3;i++){
        const t=clamp((p-1.4-i*.21)*.92), back=clamp((p-3)*1.42);
        const sx=56+i*83,sy=-215-(i%2)*48;
        const tx=(sx+(x-sx)*t)*(1-back)+back*14;
        const ty=(sy+(-42-sy)*t)*(1-back)-back*58;
        const angle=Math.atan2(-42-sy,x-sx)+Math.PI*back;
        const dx=Math.cos(angle)*83,dy=Math.sin(angle)*83;
        streak(g,tx-dx,ty-dy,tx,ty,7.2,color,.97);
        stroke(f,tx-dx*.85,ty-dy*.85,tx,ty,1.6,cream,.9);
        spark(f,tx,ty,5,cream,.97);
      }
    } else if(skill.id==='mechanic_t'){
      // Count wheel turns by distance so that tread speed follows the procession.
      for (let i=0;i<3;i++) {
        const cx=x-i*size*.76,cy=-15;
        const a=cx/15;
        g.circle(cx,cy,14).stroke({width:3,color,alpha:.9});
        for(let j=0;j<4;j++)stroke(g,cx,cy,cx+Math.cos(a+j*tau/4)*13,cy+Math.sin(a+j*tau/4)*13,2,cream,.83);
      }
    } else if(skill.id==='asura_r'){
      // The eye opens on the first release and narrows just before the final flash.
      const aperture=clamp((p-.36)*1.6)*(1-.83*clamp((p-2.32)*2)+.83*clamp((p-2.82)*6));
      for(const side of [-1,1])f.moveTo(x-radius,y).quadraticCurveTo(x,y+side*radius*aperture,x+radius,y)
        .stroke({color:cream,width:2,alpha:.64});
      if(light>0)streak(f,x-radius*.92,y,x+radius*1.45,y,light*5,cream,.84);
    }
    if (age>=0 && age<16) {
      const t=age/16,origin=Math.max(15,Math.min(reach,x));
      ripple(origin,0,35+t*135,.16,(1-t)*.85);
      for(let i=0;i<n;i++) {
        const dir=i%2?1:-1, dx=dir*(32+(i*67)%124),dy=20+(i*31)%86;
        const cx=origin+dx*t,cy=-9-4*t*(1-t)*dy;
        streak(f,cx-dx*.09,cy+dy*(1-2*t)*.21,cx,cy,1.8+i%3,color,1-t);
      }
    }
  }
}
