import {Container,Graphics,Sprite} from 'pixi.js';
import {paintSprite,type SkillBank} from './skillAtlas';
import type {GunhawkFlight,ProfessionFieldZone,ProfessionZoneKind} from '@core/professionActions';
import type {ClassEffects} from '@core/classTechniques';
import type {ActorSheet} from './worldArt';
import type {PoseState} from './lorienDuelist';
import type {Facing,SkillDefinition,Vec3} from '@core/types';

const areaKey:Record<ProfessionZoneKind,string>={
  sb_kazan:'kazan',sb_bremen:'seal',sb_rhasa:'poison',sb_saya:'frostGhost',
  witch_acid:'acidRain',witch_lava:'lava',monk_totem:'totem',cp_asura_e:'vajra',
  cp_brawler_w:'barrel',cp_black_hole:'vortex',cp_witch_e:'rabbit',
  ov_dark_blood:'eruption',ov_white_tiger_line:'tigerLine',
};
const colors={light:0xffe680,ice:0xa2edff,fire:0xff7749,dark:0xc388ff};
const tau=Math.PI*2;
const alpha=(n:number)=>Math.min(1,Math.max(0,n));
export class TechniqueArt {
  readonly back=new Container();
  readonly front=new Graphics();
  readonly effects=new Container();
  private readonly props:Sprite[]=[];
  private nextProp=0;

  /** Only the barrier durability gauge is a line. Cast art belongs to the
   * named action, while these entities persist independently after release. */
  private paintEffects(state:ClassEffects,p:PoseState,pos:Vec3,tick:number,raw:number,sheet:ActorSheet,bank:SkillBank,zones?:readonly ProfessionFieldZone[],flight?:GunhawkFlight){
    const back=this.back,front=this.effects;
    const paint=(layer:Container,key:string,n:number,x:number,y:number,w:number,h:number,
      dir=1,amount=1,ay=.5,angle=0,tint=0xffffff)=>{
      const i=this.nextProp++;
      const sprite=this.props[i]??(this.props[i]=new Sprite());
      if(sprite.parent!==layer)layer.addChild(sprite);
      return paintSprite(sprite,bank,key,n,x,y,w,h,dir,amount,.5,ay,angle,tint);
    };
    const frame=1+Math.floor(tick/6)%2;
    if(flight && tick>=flight.start && tick<=flight.end){
      // Toss out to a fixed spot, orbit there during the actual volleys and
      // recover at the current hand even if the ranger has since moved.
      const {x,y,fromX,fromY,phase,facing:d}=flight;
      const age=tick-flight.start;
      const out=alpha(age/8),back=alpha((tick-flight.end+10)/10);
      const X=fromX+(x-fromX)*out+(pos.x+d*21-x)*back-pos.x;
      const Y=fromY+(y-fromY)*out+(pos.y-y)*back-pos.y-57;
      const angle=age*.48,span=out*(1-back),burst=phase===1?[7,12,17]:[7,13,19,25];
      for(const i of [-1,1]){
        const dx=Math.cos(angle)*i*d,dy=Math.sin(angle)*i;
        const px=X+dx*(13+46*span),py=Y+dy*(7+35*span)-21*Math.sin(Math.PI*out);
        paint(front,'hawkGun',0,px,py,67,59,i*d,.96,.5,angle);
        const since=burst.map(t=>age-t).find(dt=>dt>=0&&dt<4);
        if(since!==undefined)paint(front,'muzzle',since,px+dx*31,py+dy*27,69,48,i*d,.94,.5,angle);
      }
    }
    for(const z of zones??[]){
      const left=z.expiresAtTick-tick;
      if(left<=0)continue;
      const key=areaKey[z.kind],fade=alpha(left/14),X=z.x-pos.x,Y=z.y-pos.y;
      const w=z.radiusPx*2;
      if(key==='tigerLine'&&z.x2!==undefined&&z.y2!==undefined){
        const dx=z.x2-z.x,dy=z.y2-z.y;
        const d=Math.hypot(dx,dy),angle=Math.atan2(dy,dx);
        const n=Math.max(1,Math.ceil(d/108));
        for(let i=0;i<n;i++)paint(back,key,(i+Math.floor(tick/5))%4,
          X+dx*(i+.5)/n,Y+dy*(i+.5)/n-26,d/n+24,68,1,fade,.5,angle);
        for(const k of [0,1])paint(back,'tiger',frame-1,X+dx*k,Y+dy*k,93,77,k?-1:1,fade,.94);
      }else if(key==='totem'){
        paint(back,'seal',frame,X,Y,w,w*.43,1,.48*fade);
        paint(back,key,Math.floor(tick/6)%4,X,Y,91,128,1,.88*fade,.96);
      }else if(key==='vajra'||key==='seal'||key==='kazan'){
        paint(back,key,Math.floor(tick/6)%4,X,Y,w,w*.58,1,.82*fade);
      }else{
        const item=key==='barrel'||key==='rabbit';
        paint(back,key,key==='acidRain'?Math.floor(tick/5)%4:frame,X,Y+5,item?122:w,item?114:Math.min(w,205),1,.81*fade,.95);
      }
    }
    if(state.circle){
      const {x,y,radius,ends}=state.circle;
      paint(back,'kazan',Math.floor(tick/6)%4,x-pos.x,y-pos.y,radius*2,radius*1.4,1,.9*alpha((ends-tick)/30),.7);
    }
    if(state.barrier){
      const {x,y,radius,ends,durability,capacity}=state.barrier,X=x-pos.x,Y=y-pos.y;
      const amount=alpha(durability/Math.max(1,capacity)),fade=alpha((ends-tick)/25);
      paint(back,'dome',amount<.34?3:frame,X,Y+12,radius*2.15,radius*1.43,1,.87*fade,.95);
      this.front.arc(X,Y,radius+6,Math.PI,Math.PI*(1+amount)).stroke({color:amount<.34?0xff9b6e:0xfffbd0,width:2.2,alpha:fade});
    }
    const s=p.activeSkill,dir=p.facing;
    if(s?.id==='ds_q'){
      state.pendingShadows().forEach((target,n)=>{
        const ghost=this.shadows[n],hit=s.timeline.hits[n];
        if(!ghost||!hit||target.hp<=0)return;
        const dt=raw-hit.activeTicks[0];if(dt< -16||dt>6)return;
        const a=alpha((dt+16)/6)*alpha((6-dt)/6),facing=n%2?1:-1;
        const x=target.x-pos.x,y=target.y-pos.y-target.z;
        const windup=1-alpha(1+dt/14);
        ghost.visible=true;ghost.anchor.set(.5,126/136);
        ghost.texture=sheet.frames[dt< -3?2:n===3?4:3];ghost.scale.set(facing,1);
        ghost.position.set(x-facing*(62+96*windup),y-(n<2?37:10)-22*windup);
        ghost.alpha=.88*a;ghost.tint=n<2?0xf4a5c7:0xe7b1ff;
        if(dt>=-5)paint(front,'blood',Math.floor((dt+5)/3),x,y-51,164,112,facing,a,.5,n%2?.6:-.7);
      });
    }
    if(s?.id==='soul_bender_h'){
      for(let i=1;i<=3;i++){
        const ghost=this.shadows[i];ghost.visible=true;ghost.texture=sheet.frames[3];ghost.tint=0x9773fe;
        ghost.anchor.set(.5,126/136);ghost.scale.set(dir,1);ghost.alpha=.57-i*.12;
        ghost.position.set(-dir*i*Math.min(57,raw*6),-pos.z);
      }
    }
    if(s?.id==='nen_master_x'&&s.timeline.hits.length===5){
      paint(back,'thunderTiger',Math.floor(raw/3)%4,dir*(80+raw),-pos.z-72,198,118,dir,.97);
    }
    for(const e of state.penitents())paint(front,'heal',2,e.x-pos.x,e.y-pos.y-e.z-121+Math.sin(tick*.08)*4,33,33,1,.94);
    for(const e of state.provoked())paint(front,'claw',1,e.x-pos.x,e.y-pos.y-e.z-117,39,33,1,.95,.5,-.3,0xff8a71);
    for(const hit of state.effects()){
      const {target,at,source}=hit,dt=at-tick,X=target.x-pos.x,Y=target.y-pos.y-target.z-53;
      if(source==='soul_bender_h')paint(front,'shade',frame,X,Y,78,68,dir,.9);
      else if(source==='launcher_s')paint(front,'rocket',0,X,Y,37,39,dir,1,.5,.3);
      else if(hit.flavor==='星纹追击'){
        const t=alpha(1-dt/10),x=hit.from.x-pos.x,y=hit.from.y-pos.y-hit.from.z;
        paint(front,'orb',frame,x+(X-x)*t,y+(Y-y)*t-45*Math.sin(t*Math.PI),37,37,dir);
      }
    }
    if(p.buffs.some(b=>b.id==='buff_elemental_burn')){
      for(const [i,k] of (['fire','ice','light','dark'] as const).entries()){
        const a=i*tau/4+tick*.021,lit=state.lights.includes(k),size=lit?28:16;
        paint(Math.sin(a)>0?front:back,'charge',frame,55*Math.cos(a),-65-pos.z+Math.sin(a)*37,size,size,1,lit?.98:.42,.5,0,colors[k]);
        if(state.lights.at(-1)===k)paint(front,'charge',2,0,-124-pos.z,21,21,1,.96,.5,0,colors[k]);
      }
    }
    const lotus=p.buffs.some(b=>b.id==='kun_core_buff');
    const count=lotus?5:state.chasers;
    for(let i=0;i<count;i++){
      const a=tick*.075+i*tau/count,X=Math.cos(a)*45,Y=-55-pos.z+28*Math.sin(a);
      paint(Math.sin(a)>0?front:back,lotus?'fire':'orb',frame,X,Y,lotus?33:23,23,1,.97,.5,lotus?-1.4:0);
    }
  }

  private readonly ground=new Graphics();
  private readonly shadows=Array.from({length:4},()=>new Sprite());
  constructor(){this.back.addChild(this.ground,...this.shadows);}
  /** Call after the weapon transform has resolved the current barrel exit. */
  volley(state:ClassEffects,skill:SkillDefinition,raw:number,dir:Facing,
    barrel:{x:number;y:number},areaScale:number){
    const color=state.loadedElement ? colors[state.loadedElement] : 0xffd791;
    for(const h of skill.timeline.hits){
      const age=raw-h.activeTicks[0];
      if(age<-.5||age>5)continue;
      const y=(h.hitbox.y[0]+h.hitbox.y[1])*areaScale*.5;
      const x=dir*h.hitbox.x[1]*areaScale, fade=alpha(1-age/5);
      this.front.moveTo(barrel.x,barrel.y).lineTo(x,-54+y).stroke({color,width:3.6,alpha:.64*fade});
      this.front.moveTo(barrel.x,barrel.y).lineTo(x,-54+y).stroke({color:0xfff4ce,width:1.2,alpha:fade});
      this.front.star(barrel.x,barrel.y,5,10*fade,3*fade,raw*.27).fill({color,alpha:fade});
    }
  }
  sync(state:ClassEffects|undefined,p:PoseState,pos:Vec3,tick:number,raw:number,sheet:ActorSheet,novice:boolean,bank?:SkillBank,zones?:readonly ProfessionFieldZone[],flight?:GunhawkFlight){
    const g=this.ground.clear(),f=this.front.clear();
    for(let i=0;i<this.nextProp;i++)this.props[i].visible=false;
    this.nextProp=0;
    this.effects.visible=this.back.visible=this.front.visible=!!state?.enabled;
    if(!state?.enabled)return;
    this.back.position.set(novice?pos.x:0,novice?pos.y:0);
    this.front.position.copyFrom(this.back.position);
    this.effects.position.copyFrom(this.back.position);
    this.shadows.forEach(s=>s.visible=false);
    if(bank)return this.paintEffects(state,p,pos,tick,raw,sheet,bank,zones,flight);
    const ring=(layer:Graphics,x:number,y:number,r:number,h:number,c:number,a:number)=>{
      layer.ellipse(x,y,r,h).stroke({width:2,color:c,alpha:a});
    };
    const star=(layer:Graphics,x:number,y:number,r:number,c:number)=>{
      layer.poly([x-r,y,x-2,y-2,x,y-r*1.5,x+2,y-2,x+r,y,x+2,y+2,x,y+r*1.5,x-2,y+2]).fill(c);
    };
    if(state.circle){
      const {x,y,radius,ends}=state.circle,X=x-pos.x,Y=y-pos.y,fade=alpha((ends-tick)/30);
      g.ellipse(X,Y,radius,radius/1.55).fill({color:0x942618,alpha:.23*fade});
      ring(g,X,Y,radius,radius/1.55,0xff854c,fade);
      ring(g,X,Y,radius-11,radius/1.55-7,0xffda85,.87*fade);
      for(let i=0;i<10;i++){
        const a=i*tau/10+tick*.006,dx=radius*Math.cos(a),dy=radius/1.55*Math.sin(a);
        g.moveTo(X+.76*dx,Y+.76*dy).lineTo(X+dx,Y+dy).stroke({width:3,color:0xffb366,alpha:fade});
      }
    }
    if(state.barrier){
      const {x,y,radius,ends,durability,capacity}=state.barrier,X=x-pos.x,Y=y-pos.y;
      const amount=durability/capacity,c=amount<.34?0xff9b6e:0x7ff6f1,a=alpha((ends-tick)/25);
      g.ellipse(X,Y,radius,radius/1.55).fill({color:c,alpha:.14*a});
      ring(g,X,Y,radius,radius/1.55,c,.88*a);
      g.moveTo(X-radius,Y).arc(X,Y,radius,Math.PI,2*Math.PI).fill({color:c,alpha:.16*a});
      f.arc(X,Y,radius,Math.PI,2*Math.PI).stroke({color:c,width:3,alpha:a*.92});
      f.arc(X,Y,radius+6,Math.PI,Math.PI*(1+amount)).stroke({color:0xfffbd0,width:2.2,alpha:a});
      for(let i=0;i<5;i++){
        const k=tick*.022+i*tau/5;
        star(f,X+Math.cos(k)*radius,Y-Math.abs(Math.sin(k))*radius,4.5,c);
      }
    }
    const s=p.activeSkill,dir=p.facing;
    if(s?.id==='ds_q'){
      state.pendingShadows().forEach((target,n)=>{
        const ghost=this.shadows[n],dt=raw-s.timeline.hits[n].activeTicks[0];
        if(!ghost||dt< -16||dt>6||target.hp<=0)return;
        const charge=alpha(1+dt/14),a=alpha((dt+16)/6)*alpha((6-dt)/6);
        const facing=n%2?1:-1,x=target.x-pos.x,y=target.y-pos.y-target.z;
        const dx=x-facing*(158-charge*96),dy=y-(n<2?37:10)-22*(1-charge);
        ghost.visible=true;ghost.anchor.set(.5,126/136);
        ghost.texture=sheet.frames[dt< -3?2:n===3?4:3];ghost.scale.set(facing,1);
        ghost.position.set(dx,dy);ghost.alpha=.88*a;ghost.tint=n<2?0xf4a5c7:0xe7b1ff;
        g.poly([dx-facing*76,dy-30,dx,dy-78,dx+facing*49,dy-48,dx,dy-8]).fill({color:0xbd398d,alpha:a*.25});
        const high=(n%2?1:-1)*(n<2?43:29),X=dx+facing*35;
        if(dt>=-5){
          f.moveTo(X,dy-56-high).quadraticCurveTo(x,y-34,x+facing*54,y-59+high)
            .stroke({width:7,color:0xf13885,alpha:a*.7});
          f.moveTo(X,dy-56-high).lineTo(x+facing*54,y-59+high).stroke({width:2,color:0xffebf8,alpha:a});
        }
      });
    }
    for(const e of state.penitents()){
      const x=e.x-pos.x,y=e.y-pos.y-e.z-121+Math.sin(tick*.08)*4;
      ring(f,x,y,12,12,0xffcd57,.89);
      f.moveTo(x,y-8).lineTo(x,y+9).moveTo(x-6,y-3).lineTo(x+6,y-3).stroke({color:0xfffcde,width:3});
    }
    for(const e of state.provoked()){
      const x=e.x-pos.x,y=e.y-pos.y-e.z-117;
      for(const d of [-1,1])f.moveTo(x+d*14,y-6).lineTo(x+d*4,y-3).lineTo(x+d*2,y+5)
        .stroke({color:0xff784e,width:3});
    }
    for(const hit of state.effects()){
      const {target,at,source}=hit,dt=at-tick,X=target.x-pos.x,Y=target.y-pos.y-target.z-53;
      if(source==='soul_bender_h'){
        const length=15+dt*1.7;
        for(const d of [-1,1])f.moveTo(X-d*length,Y-length).lineTo(X+d*length,Y+length)
          .stroke({color:0xceacff,width:2,alpha:.88});
      }else if(source==='launcher_s'){
        f.circle(X,Y,7+dt).stroke({width:2,color:0xff9b3c});
        star(f,X,Y,dt%4+5,0xffdb71);
      }else if(hit.flavor==='星纹追击'){
        const t=alpha(1-dt/10),x=hit.from.x-pos.x,y=hit.from.y-pos.y-hit.from.z;
        const bx=x+(X-x)*t,by=y+(Y-y)*t-45*Math.sin(t*Math.PI);
        f.moveTo(x,y).quadraticCurveTo(bx,by-21,bx,by).stroke({width:3,color:0xfb955f,alpha:.73});
        star(f,bx,by,8,0xfff298);
      }
    }
    if(s?.id==='avenger_a'&&raw<23){
      const k=alpha(raw/6),a=alpha((23-raw)/6),clasp=alpha((raw-8)/7),X=dir*103;
      g.ellipse(X,0,69,14).fill({color:0x491649,alpha:.8*a}).stroke({color:0xe67afa,width:2,alpha:a});
      for(let i=0;i<5;i++){
        const d=i-2,high=(121-Math.abs(d)*15)*k,base=X+18*d,knuckle=X+d*(30-clasp*12);
        const tip=X+d*(24-19*clasp);
        const layer=i%2?g:f;
        layer.poly([base-9,-4,knuckle-11,-high*.75,tip,-high*(1-.45*clasp),knuckle+6,-high*.65,base+7,-4])
          .fill({color:0x56146d,alpha:.82*a}).stroke({color:0xcf61f5,width:2,alpha:a});
      }
    }
    if(s?.id==='ds_a'||s?.id==='avenger_s'){
      for(let i=0;i<s.timeline.hits.length;i++){
        const age=raw-s.timeline.hits[i].activeTicks[0];
        if(age< -3||age>11)continue;
        const X=dir*(54+i*48),k=alpha((age+3)/4)*alpha(1-age/11);
        g.poly([X-21,0,X+dir*28,-114*k,X+10,0]).fill({color:s.id==='ds_a'?0xea5366:0x9651cb,alpha:.87});
        g.moveTo(X,0).lineTo(X+dir*28,-114*k).stroke({width:2,color:0xffedd5,alpha:k});
      }
    }
    if(s?.id==='soul_bender_h'){
      for(let i=1;i<=3;i++){
        const ghost=this.shadows[i];ghost.visible=true;ghost.texture=sheet.frames[3];ghost.tint=0x9773fe;
        ghost.anchor.set(.5,126/136);ghost.scale.set(dir,1);ghost.alpha=.57-i*.12;
        ghost.position.set(-dir*i*Math.min(57,raw*6),-pos.z);
      }
    }
    if(s?.id==='nen_master_x'&&s.timeline.hits.length===5){
      const a=raw*.23;
      const target=dir*(78+raw*1.12),y=-pos.z-72+Math.sin(a*2)*5;
      const step=Math.sin(raw*.93),nose=target+dir*42;
      // A running spirit with its ears swept back, jaw opening on each beat.
      const beast=(points:number[],color:number,opacity:number)=>{
        g.poly(points.map((n,i)=>i%2?y+n:target+dir*n)).fill({color,alpha:opacity})
          .stroke({color:0xc0f9f0,width:1.3,alpha:.89});
      };
      beast([-117,18,-64,-23,-44,-20,-38,-51,-11,-33,18,-30,26,-11,43,-5,38,4,10,3,4,17,-24,29,-45,19,-78,36,-58,6],0x149991,.53);
      beast([0,16,27,13+step*6,34,14+step*6,20,24+step*6,-21,29],0x44ccd2,.75);
      for(let i=0;i<3;i++)beast([-31+14*i,-27,-17+14*i,-24,-10+14*i,-8],0x0b5469,.95);
      beast([31,2,38,2,32,12],0xfffece,.97);
      star(f,nose-dir*25,y-10,5,0xfffe9a);
      for(let i=0;i<3;i++)f.arc(dir*46,-54-pos.z,41+i*7,a+i*.32,a+1.36+i*.32).stroke({color:i===1?0xfff9c9:0x87ffef,width:3});
    }
    if(p.buffs.some(b=>b.id==='buff_elemental_burn')){
      for(const [i,k] of (['fire','ice','light','dark'] as const).entries()){
        const angle=i*tau/4+tick*.021,X=55*Math.cos(angle),Y=-65-pos.z+Math.sin(angle)*37;
        const layer=Math.sin(angle)>0?f:g;
        const lit=state.lights.includes(k);
        layer.circle(X,Y,lit?8:5).fill({color:colors[k],alpha:lit?.86:.26}).stroke({color:colors[k],width:1.5});
        if(lit)star(layer,X,Y,5,0xffffff);
        if(state.lights.at(-1)===k)star(f,0,-124-pos.z,7,colors[k]);
      }
    }
    const lotus=p.buffs.some(b=>b.id==='kun_core_buff');
    const count=lotus?5:state.chasers;
    for(let i=0;i<count;i++){
      const a=tick*.075+i*tau/count,X=Math.cos(a)*45,Y=-55-pos.z+28*Math.sin(a);
      const layer=Math.sin(a)>0?f:g;
      layer.circle(X,Y,6).fill(lotus?0xff6b35:0xffbf63);
      star(layer,X,Y,4,0xffffdc);
      if(lotus)layer.moveTo(X,Y).lineTo(X+Math.sin(a)*10,Y-17).stroke({color:0xff7431,width:3,alpha:.8});
    }
  }
}
