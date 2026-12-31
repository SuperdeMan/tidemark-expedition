import type { Graphics } from 'pixi.js';
import type { SkillDefinition } from '@core/types';

// Local coordinates relative to the caster's foot. One parent transform mirrors
// the muzzle and the entire plume, including embers, on a left-facing cast.
function plume(g: Graphics,x: number,y: number,dx: number,dy: number,r: number,tick: number){
  const l=Math.max(1,Math.hypot(dx,dy)),nx=-dy/l,ny=dx/l;
  const px=(u:number,v:number)=>x+u*dx+nx*v*r;
  const py=(u:number,v:number)=>y+u*dy+ny*v*r;
  const wobble=Math.sin(tick*.67)*.14;
  function tongue(scale:number,reach:number,color:number,alpha:number){
    const vertices:number[]=[];
    const at=(u:number,v:number)=>{
      vertices.push(px(u*reach,(v+u*wobble)*scale),py(u*reach,(v+u*wobble)*scale));
    };
    at(0,-.16);at(.22,-.43);at(.41,-.32);at(.79,-.92);at(.69,-.43);
    at(1,-.27);at(.84,.02);at(.95,.42);at(.62,.27);at(.73,.62);
    at(.42,.43);at(.35,.56);at(.19,.26);at(0,.16);
    g.poly(vertices).fill({color,alpha});
  }
  tongue(1.36,1.03,0xf13221,.26);
  tongue(1,.97,0xff4f12,.78);
  tongue(.68,.93,0xffb31c,.96);
  tongue(.32,.78,0xfff5b2,1);
  g.star(x,y,5,r*.37,r*.12,tick*.22).fill(0xfff7be);
  for(let i=0;i<9;i++){
    const u=((tick+i*7)%19)/19;
    const v=(i%2?1:-1)*(.25+.72*u+.12*Math.sin(i*11+tick*.3));
    g.moveTo(px(u,v),py(u,v)).lineTo(px(u+.055,v-.055),py(u+.055,v-.055))
      .stroke({color:i%3?0xffb231:0xfff3b9,width:i%3?1.8:1.1,alpha:1-u*.64});
  }
}

/** Pose-specific strikes replace the template cue, never the gameplay hitbox. */
export function syncVoyageStrike(g:Graphics,skill:SkillDefinition|undefined,raw:number,tick:number,
  facing:number,z:number,stature:number,critical:boolean,pose?:number){
  if(g.visible)g.clear();
  g.visible=false;
  if(!skill)return false;
  const id=skill.id;
  const flame=id==='br_flame_kick_x'||id==='br_flame_knee_a';
  const breath=id==='cw_astra_breath_x';
  const regent=id==='ds_vallacre_slash'||id==='ds_vallacre_grasp';
  if(!flame&&!breath&&!regent)return false;
  const hit=skill.timeline.hits.find(h=>raw>=h.activeTicks[0]-1&&raw<=h.activeTicks[1]+1);
  if(!hit)return true;
  const [start,end]=hit.activeTicks;
  const age=raw-start,tail=end-raw;
  const progress=Math.min(1,Math.max(0,(age+1)/(end-start+1)));
  const attack=Math.min(1,Math.max(.1,Math.min((age+2)*.45,(tail+2)*.46)));
  g.visible=true;
  g.position.set(0,-z);
  g.scale.set(stature*facing,stature);
  g.alpha=attack*(critical ? .62 : 1);
  const reach=hit.hitbox.x[1]/Math.max(.65,stature);
  if(flame){
    const knee=id==='br_flame_knee_a',high=pose===3;
    const x=knee?30:high?52:61,y=knee?-70:high?-96:-64;
    const len=(reach-x)*(.64+.34*progress);
    plume(g,x,y,len,high?-15:knee?-9:3,knee?26:19,tick);
    const rootY=high?-39:-12;
    g.moveTo(6,rootY).quadraticCurveTo(38,rootY-5,x+5,y)
      .stroke({color:0xff4c13,width:7,alpha:.56})
      .moveTo(8,rootY-3).quadraticCurveTo(37,rootY-8,x+6,y-1)
      .stroke({color:0xffd366,width:2.4,alpha:.95});
  }else if(breath){
    plume(g,108,-56,(reach-108)*(.52+.48*Math.min(1,progress*2)),8,32+6*progress,tick);
  }else{
    const second=hit!==skill.timeline.hits[0];
    const x=31,y=second?-66:-99;
    for(let i=0;i<3;i++){
      const endX=reach*(.82+.12*progress)-i*9;
      const endY=(second?-102:-32)+i*8;
      const sy=y+i*7;
      const cy=second?-29:-133;
      g.moveTo(x,sy).quadraticCurveTo(endX*.75,cy+i*9,endX,endY)
        .quadraticCurveTo(endX*.75,cy+i*9+(second?-14:14),x,sy)
        .fill({color:i===1?0x8dffeb:0x2ddbcc,alpha:.86})
        .moveTo(x,sy).quadraticCurveTo(endX*.75,cy+i*9,endX,endY)
        .stroke({color:0xe0fff7,width:1.4,alpha:.94});
    }
  }
  return true;
}
