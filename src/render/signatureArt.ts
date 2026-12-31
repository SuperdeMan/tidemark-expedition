import type { Graphics } from 'pixi.js';
import type { SkillDefinition,WeaponSubType } from '@core/types';
import type { CastControl } from '@core/skillRhythm';
import type { ActionCue } from './castScore';
import { isSwordForm } from '@core/weaponCombat';
import { SWORD_LOOKS } from './swordForms';
import type {Brush} from './worldLooks';

const sat=(v:number)=>Math.max(0,Math.min(1,v));
const pearl=0xfff9da;
const fireSkills=new Set(['rg_basic_shot','rg_barbecue_launch','rg_headshot','rg_triple_tap','rg_wild_shot',
  'rg_moving_shot','rg_multi_headshot','launcher_x','mechanic_x','spitfire_x']);
type Echo=(i:number,x:number,y:number,scale:number,alpha:number,rotation?:number,blade?:boolean)=>void;
type Stamp=(name:Brush,x:number,y:number,w:number,h:number,angle:number,alpha:number,tint:number)=>void;

// Local coordinates, right-facing. Only visible motion is interpolated. The actual
// attack windows come from the equipped skill, including weapon and build transforms.
function ribbon(g:Graphics,x:number,y:number,reach:number,h:number,slope:number,color:number,alpha:number,size:number){
  const left=x-reach*.23, tip=x+reach;
  const y0=y-slope*h,y1=y+slope*h;
  const bend=y-h, belly=y+h*.5;
  for(const [s,tint,opacity] of [[1.7,color,.18],[1,color,.8],[.31,pearl,.98]]){
    const inset=size*s;
    g.moveTo(left,y0).quadraticCurveTo(tip+inset,bend,tip,y)
      .quadraticCurveTo(tip,belly,left+reach*.24,y1)
      .quadraticCurveTo(tip-inset*1.6,belly,tip-inset,y)
      .quadraticCurveTo(tip-inset,bend,left,y0).fill({color:tint,alpha:alpha*opacity});
  }
}

function fragments(g:Graphics,x:number,y:number,t:number,count:number,color:number,range:number){
  for(let i=0;i<count;i++){
    const a=i*2.4,dx=Math.cos(a)*range*(.55+(i%5)*.105),dy=-Math.abs(Math.sin(a))*range*.85;
    const px=x+dx*t,py=y+dy*t+range*.54*t*t;
    g.moveTo(px,py).lineTo(px-dx*.08,py-(dy+range*t)*.08)
      .stroke({color:i%3?color:pearl,width:i%2?1.4:2.6,alpha:1-t});
  }
}

function fracture(g:Graphics,f:Graphics,center:number,z:number,reach:number,depth:number,t:number,second:boolean,quiet:boolean,stamp:Stamp){
  const front=sat(t*4.2),alpha=sat((1-t)*1.6);
  const core=second?0xffea8b:0xffb354;
  for(let i=1;i<=3;i++)g.ellipse(center,z,reach*front*i/3,depth*front*i*.17).fill({color:0x3e0815,alpha:alpha*.16});
  stamp('nova',center,z,reach*front*2.12,depth*front*1.24,0,alpha*.74,0xff843e);
  const fissures=quiet?6:12;
  for(let i=0;i<fissures;i++){
    const a=i*Math.PI*2/fissures+.13+Math.sin(i*37)*.13;
    const dx=Math.cos(a)*reach*front*(.85+Math.cos(i*21)*.13),dy=Math.sin(a)*depth*front*.65;
    for(const width of [5,1.4]){
      g.moveTo(center,z).lineTo(center+dx*.4,z+dy*.48).lineTo(center+dx*.55+dy*.21,z+dy*.56-dx*.05)
        .lineTo(center+dx,z+dy).stroke({color:width===5?0x240c27:core,width,alpha});
    }
  }
  const count=second?7:5;
  for(let i=0;i<count;i++){
    const u=i/(count-1)*2-1;
    const phase=sat((t-Math.abs(u)*.18)*1.32);
    if(!phase || phase===1)continue;
    const a=Math.sin(Math.PI*Math.sqrt(phase)),width=(second?17:12)*a;
    const x=center+u*reach*.88,y=z+Math.sin(i*4)*12;
    const rise=(second?194:82)*a*(.69+.31*Math.cos(i*5.3)**2);
    const tilt=u*rise*.26;
    stamp(i%2?'meteor':'pillar',x+tilt*.55,y-rise*.57,rise*(i%2?.67:.91),rise*1.43,
      (i%2?-.69:0)+u*.28,.89*a,0xff8346);
    const layer=i%2||Math.abs(x)<74?g:f;
    for(const [factor,col] of [[1.35,0xb72918],[1,0xff5d21],[.55,0xffac39],[.22,0xfff5b0]]){
      const w=width*factor,h=rise*(.55+factor*.39);
      const twist=Math.sin(phase*15+i*5)*w*.66;
      layer.moveTo(x-w,y).quadraticCurveTo(x-w*1.35+twist,y-h*.22,x-w*.23+tilt*.5,y-h*.45)
        .quadraticCurveTo(x-w*.49+tilt*.75-twist,y-h*.61,x+tilt+twist,y-h)
        .quadraticCurveTo(x+w*.33+tilt*.43,y-h*.44,x+w+twist,y-h*.28)
        .lineTo(x+w*.9,y).quadraticCurveTo(x,y+7,x-w,y)
        .fill({color:col,alpha:quiet?.48:factor>1?.31:.63});
    }
    if(!quiet){
      const px=x+tilt*.43+Math.sin(i*11)*25*phase,py=y-18-90*Math.sin(phase*Math.PI);
      layer.poly([px-8,py,px,py-12,px+10,py-6,px+3,py+5]).fill({color:0x422032,alpha})
        .stroke({color:0xff7b42,width:1.4,alpha});
    }
  }
  if(!quiet)fragments(f,center,z,t,25,core,reach);
}

export function frenzyGrip(skill:SkillDefinition,raw:number){
  const second=skill.timeline.hits[1]?.activeTicks[0]??11;
  const u=sat((raw-second+4)/8),rest=sat((raw-second-4)/7);
  return {x:-19+u*34-rest*27,y:-55+13*Math.sin(u*Math.PI)-rest*5,
    angle:2.93-4.05*u-1.29*rest};
}

export function signatureArt(g:Graphics,f:Graphics,a:ActionCue,skill:SkillDefinition,sub:WeaponSubType,raw:number,
  z:number,hx:number,hy:number,width:number,grip:number,copy:Echo,control:CastControl|undefined,quiet:boolean,stamp:Stamp):boolean {
  const dance=skill.id==='wm_illusion_sword_dance',flow=skill.id==='wm_sst';
  const frenzy=skill.id==='bz_basic_frenzy',quake=skill.id==='bz_outrage_break';
  const launch=skill.id==='rg_barbecue_launch',gun=fireSkills.has(skill.id);
  if(!(flow||dance||frenzy||quake||gun)||!skill.timeline.hits.length)return false;
  const color=frenzy||quake?0xff3842:gun?(launch?0x76ddff:sub==='auto_gun'?0x71edff:0xffb34e):
    isSwordForm(sub)?SWORD_LOOKS[sub].tint:0x99ecff;
  if(a.charging){
    if(quake){
      const t=a.pre;
      g.ellipse(28,z,94*t,18*t).stroke({color,width:2,alpha:t});
      for(const side of [-1,1]){
        g.moveTo(28+side*101*t,z).quadraticCurveTo(28+side*50,z-94*t,hx,hy-41*t)
          .stroke({color,width:2+t*3,alpha:.8*t});
      }
      // Cast a shadow on the floor while the blade rises with the character.
      g.ellipse(26,z,36+31*t,7+4*t).fill({color:0x320817,alpha:.25});
      if(!quiet){
        for(let i=0;i<3;i++){
          const a=t-i*.07;
          if(a>0)copy(i,hx-i*9,hy+i*7,1.1+t*.56,(.55-i*.13)*t,-2.4+2.83*a**4,true);
        }
      }
    }else if(!gun){
      f.star(hx,hy,4,3+a.pre*8,1.8,raw*.13).fill({color:pearl,alpha:a.pre});
      if(dance)copy(0,-24*a.pre,0,1,.36*a.pre);
    }else if(launch)g.circle(hx+width*(1-grip),hy-12,5+a.pre*6).stroke({color,width:2,alpha:.87*a.pre});
    return true;
  }
  const hits=skill.timeline.hits;
  for(const [i,hit] of hits.entries()){
    if(control&&!control.enabled(i))continue;
    const age=raw-hit.activeTicks[0],last=i===hits.length-1;
    const duration=quake?(last?27:17):gun?(launch?16:12):dance&&last?20:11;
    if(age<0||age>=duration)continue;
    const t=age/duration,fade=(1-t)**.79;
    const left=hit.hitbox.x[0]*a.rangeScale,reach=hit.hitbox.x[1]*a.rangeScale;
    if(quake){
      fracture(g,f,(left+reach)*.5,z,(reach-left)*.5,hit.hitbox.y[1]*a.rangeScale,t,last,quiet,stamp);
      if(!last && t<.66){
        copy(1,64,0,1.4,fade,-1.78,true);
        ribbon(f,-3,-65,122,83,.93,0xff562b,fade,16);
      }
      continue;
    }
    if(gun){
      const wheel=sub==='revolver';
      const muzzleX=hx+width*(.99-grip),muzzleY=hy-(wheel?13:8);
      if(age<5){
        const fire=1-age/5, flash=wheel?43:30;
        stamp('muzzle',muzzleX+flash*.35,muzzleY,flash*1.96,flash*.93,launch?-.08:0,fire,color);
        for(const side of [-1,1]){
          f.poly([muzzleX,muzzleY,muzzleX+flash*.42,muzzleY+side*14*fire,
            muzzleX+flash*.31,muzzleY+side*4*fire,muzzleX+flash*(.7+fire*.6),muzzleY])
            .fill({color,alpha:.81*fire});
        }
        f.star(muzzleX+5,muzzleY,6,13*fire,4*fire,raw*.37).fill({color:pearl,alpha:fire});
      }
      // Impact and tracer are emitted together by WorldSpells on contact.
      // Only the muzzle bloom/recoil is local. No independent late bullet.
      if(launch&&age<5){
        f.ellipse(muzzleX+9,muzzleY,12+age*3,7+age)
          .stroke({color:0xbff5ff,width:2,alpha:(1-age/5)*.7});
      }

      if(!quiet){
        const sx=hx-31*t,sy=hy-10-28*Math.sin(t*Math.PI)+13*t*t;
        g.moveTo(sx,sy).lineTo(sx+6*Math.cos(t*7),sy+6*Math.sin(t*7)).stroke({color:0xffdc83,width:3,alpha:fade});
        g.moveTo(muzzleX,muzzleY).quadraticCurveTo(muzzleX+16+t*17,muzzleY-4-t*11,muzzleX+18,muzzleY-9-t*32)
          .stroke({color:0xebe2dd,width:3+4*t,alpha:fade*.34});
      }
      continue;
    }
    const dir=i%2?-1:1, strike=1-(1-sat((age+1)/5))**3;
    const y=-56+(i%3-1)*8;
    if(dance && (hit.vfxType==='isd_wave_finale'||last)){
      const front=54+(reach-54)*(1-(1-t)**3.4);
      if(last){
        const sweep=1-(1-t)**3;
        const x=54+(reach-54)*sweep;
        const height=(92+48*sweep)*(1-.24*t)*a.rangeScale;
        f.moveTo(x-72,y-height).quadraticCurveTo(x+91,y,x-70,y+height)
          .quadraticCurveTo(x+52,y,x-72,y-height).fill({color:0xb6f7ff,alpha:fade*.72});
        f.moveTo(x-72,y-height).quadraticCurveTo(x+88,y,x-70,y+height)
          .stroke({color:pearl,width:3.5,alpha:fade});
        if(!quiet)copy(8,-35-45*t,-8,1.06,fade*.43);
      }
      const heavy=sub==='bludgeon';
      if(heavy)fracture(g,f,front,z,72,47,t,false,quiet,stamp);
      else{
        stamp('slash',front-70,y,183,128,-.69,fade,color);
        for(let j=0;j<(quiet?1:3);j++)
          ribbon(f,front-92-j*21,y,92,(84-j*12)*(1+t*.38),1.25,color,fade*(1-j*.19),16-j*3);
        for(let n=-2;n<=2;n++){
          const py=y+n*20;
          g.moveTo(19,py).lineTo(front-22-Math.abs(n)*13,py+n*5).stroke({width:n?2:4,color,alpha:fade*.8});
        }
      }
      if(!quiet)fragments(f,front,y,t,10,color,72);
    }else if(flow && sub==='short_sword'){
      const x=28+(reach-28)*strike;
      f.poly([12,y-4,x-20,y-9,x,y,x-20,y+8,12,y+3]).fill({color,alpha:fade*.77});
      f.moveTo(20,y).lineTo(x,y).stroke({color:pearl,width:3,alpha:fade});
      if(last)ribbon(g,x-53,y,54,57,1,color,fade,10);
    }else if(flow && sub==='bludgeon' && last){
      fracture(g,f,reach*.52,z,reach*.52,54,t,false,quiet,stamp);
    }else{
      const r=Math.max(50,reach*(.6+.4*strike));
      const h=dir*(frenzy?60:sub==='zanbato'?82:dance?76:54);
      const broad=sub==='zanbato'||frenzy;
      stamp('slash',r*.44,y,r*1.33,dir*(frenzy?104:83),dir*(-.87+t*.59),fade*.77,color);
      ribbon(f,2,y,r,h,.85,color,fade,broad?17:11);
      if(!quiet){
        ribbon(g,-9,y+dir*9,r*.97,h*.81,.89,frenzy?0x980d31:color,fade*.78,7);
        fragments(f,r-17,y+dir*18,t,dance?8:5,color,54);
      }
      if(dance || (flow && (sub==='lightsabre'||sub==='katana'))){
        if(!quiet)copy(i%4,-13-22*t,dir*3,1,fade*.35);
        copy(4+i%4,hx-8*t,hy,1.12,fade*.55,dir*(-1.2+strike*2.4),true);
        if(dance)f.moveTo(6,y-h*.7).lineTo(r,y+h*.52).stroke({color:pearl,alpha:fade*.76,width:2});
      }
      if(frenzy){
        const offset=last?-1:1;
        const line=last?0xff4867:0xffba75;
        ribbon(f,12,y-8,r*.93,offset*68,-.6,line,fade*.7,7);
        if(last&&!quiet)fragments(f,r*.72,y,t,12,0xff6782,90);
      }
      if(frenzy && last){
        const grip=frenzyGrip(skill,raw);
        f.moveTo(grip.x,grip.y).lineTo(grip.x+Math.cos(grip.angle)*81,grip.y+Math.sin(grip.angle)*81)
          .stroke({color:0xff615c,width:4,alpha:fade*.88});
      }
    }
  }
  return true;
}
