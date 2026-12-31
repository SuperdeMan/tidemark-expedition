// Keep simulation bounds for collisions and threat markers, never draw them as the spell.
import type {Graphics,Sprite,Texture} from 'pixi.js';
import type {ProjectileVisualSnapshot,FieldVisualSnapshot} from './projectileFieldLayers';
import {comboCells,paintKey,paintSprite,type SkillBank} from './skillAtlas';

type Muzzle = {x:number;y:number;facing:1|-1};
interface ProjectileNode {sprite:Sprite;shadow:Graphics;exit?:Muzzle}
const clamp=(x:number,l:number,h:number)=>Math.max(l,Math.min(h,x));
const swords=new Set(['skysword','greatsword','thorn','wingSword']);
const tossed=new Set(['star','hawkGun','disk','brick','bottle','barrel']);
const lit=new Set(['orb','charge','bloodOrb','gate','photon','vortex','barrier','seal']);
const stages=[0,1,2,3,2,1];
const sequence=(age:number,period=3)=>stages[Math.floor(age/period)%stages.length]!;
const rowOf=(age:number,period=3)=>Math.min(3,Math.floor(age/period));

export function projectilePaint(bank:SkillBank,n:ProjectileNode,p:ProjectileVisualSnapshot,
  fade:number,quiet:boolean,muzzle?:Muzzle) {
  const id=p.skillId, key=paintKey(id,'flight');
  if(!key||!bank.has(key))return false;
  const shape=p.shapeV36??p.shape;
  const {x,y,z,facing:dir,ageTicks:age,bounds:b}=p;
  const w=Math.max(24,b.xMax-b.xMin),h=Math.max(34,b.zMax-b.zMin),alpha=fade*(quiet?.85:1);
  const draw=(frame:number,xx:number,yy:number,width:number,height:number,ax=.5,ay=.5,angle=0,tint=0xffffff)=>
    paintSprite(n.sprite,bank,key,frame,xx,yy,width,height,dir,alpha,ax,ay,angle,tint);
  const shade=(radius:number)=>n.shadow.ellipse(x,y,radius,radius*.34).fill({color:0x111223,alpha:.28*fade});
  if(id==='voy_night_pike_H'&&bank.has('spiralPike')){
    const burst=p.vfxType==='pike_burst',cell=burst?3:age<5?0:1+Math.floor(age/3)%2;
    return paintSprite(n.sprite,bank,'spiralPike',cell,x,y-56,burst?w:241,burst?201:145,dir,alpha,
      burst?.65:.58,.5,burst?0:.075*Math.sin(age*.42));
  }
  if(p.vfxType==='shield_burst')return paintSprite(n.sprite,bank,'pillar',rowOf(age,2),x,y-57,w,208,dir,alpha,.5,.58);
  if(id==='voy_moon_shield_S')
    return draw(Math.floor(age/2)%4,x,y-55,w*1.4,143,.5,.5,Math.sin(age*.51)*.33,0xfff5cd);
  if(id==='voy_night_pike_A'){
    return draw(Math.floor(age/5)%4,x,y-55,w,148,.5,.5,.2*Math.sin(age*.21),0xad88fb);
  }
  if(id==='asura_w'&&p.vfxType==='wave_orb_loop'&&bank.has('wavePearl')){
    const diameter=clamp(w*1.06,80,198);
    shade(diameter*.31);
    return paintSprite(n.sprite,bank,'wavePearl',Math.floor(age/3)%4,
      x,y-z-h*.45,diameter,diameter,dir,fade*.96,.5,.5,0,0x99c6ff);
  }
  if(p.vfxType==='fuma_burst'||p.vfxType==='wave_orb_burst'){
    return paintSprite(n.sprite,bank,p.vfxType==='fuma_burst'?'emberBurst':'lightning',rowOf(age,2),x,y-57,w,209,dir,alpha);
  }
  if(p.vfxType==='fuma_giant'){
    const side=clamp(w*.9,166,246);
    return draw(0,x,y-74,side,side,.5,.5,age*.41);
  }
  if(p.vfxType==='sand_fan'){
    const distance=clamp(age/15,.2,1);
    return draw(Math.min(3,1+Math.floor(age/5)),x,y-43,75+80*distance,50+55*distance,.5,.53);
  }
  if(key==='sunCross'||key==='lotusPalm'){
    const cross=key==='sunCross',burst=p.vfxType==='shell_burst';
    if(burst)return draw(3,x,y-65,w,Math.min(205,w),cross?.6:.5);
    shade(cross?12:29);
    const size=cross?113:clamp(w*1.42,142,242);
    return draw(age<2?0:age<5?1:2,x+dir*w*.46,y-(cross?62:74),size,size*.8,.88,.52);
  }
  if(key==='leafWheel'){
    shade(23);
    const diameter=clamp(w*1.2,73,150);
    return draw(age<2?0:age<4?1:2+Math.floor(age/3)%2,x,y-54,diameter,diameter,.5,.5,age*.21);
  }
  if(p.vfxType==='shell_burst'||p.vfxType==='dark_wave_burst'){
    if(id==='brawler_e'&&p.totalTicks===34){
      const burst=Math.min(5,Math.floor(age/5)),pulse=age-burst*5;
      return paintSprite(n.sprite,bank,'poison',rowOf(pulse,1.3),x+Math.sin(burst*2.6)*28,y-18,
        w*1.07,182,dir,alpha,.5,.82);
    }
    const effect=p.vfxType==='dark_wave_burst'?'vortex':id==='brawler_e'?'poison':'blast';
    return paintSprite(n.sprite,bank,effect,rowOf(age,2),x,y-36,w*1.09,Math.min(202,h*1.3),dir,alpha,.5,.66);
  }
  if(key==='iceRing'){
    const idx=p.totalTicks-age<10?3:Math.min(2,rowOf(age,4));
    return draw(idx,x,y+22,w,215,.5,.84);
  }
  if(id==='dk_s'||id==='dk_q'){
    shade(21);
    return draw(age<2?0:p.totalTicks-age<3?3:age<6?1:2,x+dir*w*.5,y-h*.48,w*1.56,h,.93,.5,0,0xdc8cff);
  }
  if(shape==='falling_barrage'){
    const bomb=id==='launcher_q',large=bomb||key==='pumpkin'||key==='tomb';
    const r=(large?27:15)*(1-clamp(z/680,0,.58));
    shade(r);
    // A projected landing marker is separate from the falling object.
    if(!quiet)n.shadow.ellipse(x,y,r,r*.43).stroke({width:1.5,alpha:.64*fade,color:bomb?0xffb657:0xaff0ff});
    const height=bomb?115:large?88:swords.has(key)?92:key==='star'?41:61;
    const angle=key==='star'?age*.29:key==='arrows'?1.06:0;
    return draw(sequence(age),x,y-z,large?115:94,height,.5,key==='star'?.5:.9,angle);
  }
  if(shape==='floating_array'){
    shade(9);
    const sat=p.arraySatellites?.[0],aim=sat?.mode==='volley';
    const rad=sat?.angleRad??0;
    const blade=swords.has(key);
    const angle=aim?(blade?-Math.PI/2:0):blade?Math.sin(rad)*.53:key==='arrows'?rad:0;
    const size=key==='skysword'?48:blade?66:key==='arrows'?42:32;
    return draw(sequence(age),x,y-z,size,size,.5,.5,angle);
  }
  if(shape==='ground_column_chain'){
    if(id==='asura_d'&&(p.columnCount??0)>=22){
      const n=p.columnIndex??0;
      const tall=85+17*(n%3)+age*2.7;
      return draw(rowOf(age,2.7),x,y+4,70,tall,.5,.97,(n%2?1:-1)*.1);
    }
    shade(Math.min(58,w*.44));
    const idx=rowOf(age,Math.max(1,p.totalTicks/5));
    const column=key==='wingSword'||key==='thorn';
    return draw(idx,x,y+3,clamp(w*1.6,100,210),clamp(h*1.15,136,272),.5,column?.96:.99);
  }
  const tip=dir===1?b.xMax:b.xMin;
  if(id==='vag_h'&&key==='dragon'){
    // Leave room between the separate sword winds. The lane is still set
    // by the engine, including the narrower arc while holding forward.
    const phase=age*.22;
    const size=clamp(w*.56,74,103);
    return draw(1,tip,y-68+Math.sin(phase)*12,size,53,.94,.5,.16*Math.cos(phase));
  }
  if(id==='rg_western_fire'){
    // A short, fast slug. Anchor the nose to its true leading edge and remember
    // the discharge height after the caster moves or recovers.
    if(!n.exit&&muzzle?.facing===dir)n.exit={...muzzle};
    const span=n.exit?(tip-n.exit.x)*dir:w;
    if(span<=3)return true; // The muzzle flash covers the unseparated bullet.
    return draw(Math.min(3,1+Math.floor(age/3)),tip,n.exit?.y??y-66,Math.min(118,span),40,1,.5,0,p.tint);
  }
  if(id==='wm_draw_sword_ex'&&bank.has('skyCrescent')){
    const cell=age<3?0:age<7?1:age>=p.totalTicks-3?3:2;
    return paintSprite(n.sprite,bank,'skyCrescent',cell,x,y-72,w*1.5,227,dir,alpha,.59,.5);
  }
  if(id==='wm_draw_sword'||id==='wm_illusion_sword_dance'){
    shade(24);
    const moving=id==='wm_illusion_sword_dance' && bank.has('bladeWind');
    const index=age<=1?0:p.totalTicks-age<4?3:age<6?1:2;
    const width=clamp(w*1.38,108,230);
    const height=clamp(h,103,225);
    if(moving)return paintSprite(n.sprite,bank,'bladeWind',index,tip,y-height*.48,width,height,dir,alpha,.93,.5);
    return draw(index,tip,y-height*.48,width,height,.93,.5);
  }
  if(key==='beam'||key==='fire'||key==='bullet'||key==='rocket'||key==='needle'||key==='arrows'){
    const exit=muzzle&&muzzle.facing===dir&&muzzle.x>b.xMin&&muzzle.x<b.xMax?muzzle:undefined;
    const length=exit?Math.abs(tip-exit.x):w;
    const yy=exit?.y??y-z-h*.38;
    const small=key==='bullet'||key==='rocket';
    return draw(small?2:1+Math.floor(age/3)%3,exit?.x??tip-dir*length,yy,length,small?48:h,0,.5);
  }
  if(tossed.has(key)){
    const size=key==='star'&&id==='kun_fuma_shuriken'?136:clamp(w,47,100);
    shade(size*.28);
    return draw(0,x,y-z-h*.39,size,size,.5,.5,age*(key==='star'?.32:.19));
  }
  const wall=key==='wall'||key==='ward';
  if(wall){
    shade(Math.min(56,w*.35));
    return draw(p.totalTicks-age<6?3:Math.min(2,rowOf(age)),x,y,clamp(w*1.24,133,288),clamp(h,126,240),.5,1);
  }
  if(lit.has(key)||shape==='orb'){
    const size=clamp(Math.max(w,h*.7),55,174);
    shade(size*.34);
    return draw(1+Math.floor(age/4)%2,x,y-z-h*.4,size*1.26,size,.5,.5,0,p.tint);
  }
  shade(Math.min(45,w*.31));
  const stroke=key==='slash'||key==='shade'||key==='rise'||key==='blood';
  return draw(stroke?2:1+Math.floor(age/4)%2,x,y-z-h*.42,clamp(w*1.25,95,265),clamp(h,80,178));
}

/** A detached sword shadow keeps its own floor pin after the player moves.
 * Both poses and the palm coordinate come from the hero's sword track. */
export function paintSwordPhantom(bank:SkillBank,actor:{readonly frames:readonly Texture[];readonly comboStart?:number},
  ghost:Sprite,blade:Sprite,f:FieldVisualSnapshot,fade:number,quiet:boolean){
  const dir=f.facing??1;
  if(f.dedupeKey==='sm_blade_phantom'){
    const phase=f.ageTicks%10,up=Math.floor(f.ageTicks/10)%2;
    const index=phase<4?2:phase<8?up?4:3:0;
    ghost.texture=actor.frames[index]??actor.frames[0]!;
    ghost.anchor.set(.5,126/136);
    ghost.label='skill:bladePhantom/'+index;
    ghost.position.set(f.x-dir*54,f.y);
    ghost.scale.set(dir,1);
    ghost.tint=0xada1ff;ghost.alpha=(quiet?.5:.74)*Math.min(1,fade*2);
    ghost.visible=true;
    paintSprite(blade,bank,'wingSword',0,ghost.x+dir*(phase<4?17:41),ghost.y-(up?73:53),
      55,99,dir,.82*fade,.5,.17,phase<4?-2.7:up?-1.95:-1.31);
    return;
  }
  const phase=f.ageTicks%12;
  const index=(Math.floor(f.ageTicks/12)%2)*2+(phase>=5?1:0);
  const cell=comboCells('weapon_master')?.[index];
  if(!cell||actor.comboStart===undefined)return;
  ghost.texture=actor.frames[actor.comboStart+index]!;
  ghost.anchor.set(.5,126/136);
  ghost.label='skill:swordShadow/'+index;
  ghost.position.set(f.x-dir*70,f.y);
  ghost.scale.set(dir,1);
  ghost.tint=0x9ee5ff;ghost.alpha=(quiet?.39:.62)*fade;
  ghost.visible=true;
  const [gx,gy]=cell.grip;
  const angle=[-2.38,.04,-.25,-1.26][index]!;
  paintSprite(blade,bank,'skysword',0,ghost.x+dir*gx,ghost.y+gy,48,110,dir,.78*fade,.5,.15,angle-Math.PI/2);
}

type Place={dx:number;lift:number;scale:number};
const fixedGround=new Set(['ice','lava','eruption','rubble','roots','lightning','pillar','skyBeam','tornado','phoenix','tomb','poison']);
const pets=new Set(['phantom','airSupport','regent','bear','familiar','wyvern','hoder','ador','sandor','hulk','louise','echeverria']);
export function fieldPaint(bank:SkillBank,s:Sprite,g:Graphics,f:FieldVisualSnapshot,fade:number,quiet:boolean,
  actor?:{readonly frames:readonly Texture[]},place?:Place){
  if(f.team!=='player')return false;
  const tag=f.dedupeKey;
  const form=tag==='te_g_core'?'te'+(f.droneForm??1):tag==='mechanic_g_series'?'g'+(f.droneForm??1):undefined;
  const key=form??(tag==='cp01_wm_sword_phantom'?'slash':paintKey(f.skillId,'field'));
  if(!key||!bank.has(key))return false;
  const age=f.ageTicks,x=f.x+(place?.dx??0),y=f.y-(f.z??0)-(place?.lift??0),dir=f.facing??1;
  const diameter=clamp(f.radius*2,70,565);
  const alpha=fade*(quiet?.72:1);
  const sprite=(frame:number,xx:number,yy:number,width:number,height:number,ax=.5,ay=.5,a=1,angle=0)=>
    paintSprite(s,bank,key,frame,xx,yy,width,height,dir,a*alpha,ax,ay,angle);
  if ((tag==='nen_doppelganger_clone'||tag==='ds_legion_clone')&&actor?.frames.length){
    const index=f.isAttacking?3:0;
    s.texture=actor.frames[index]??actor.frames[0]!;
    s.label='skill:mirror/'+index;s.position.set(x,y);s.anchor.set(.5,126/136);
    s.scale.set(dir,1);s.rotation=0;s.blendMode='normal';
    s.tint=tag==='nen_doppelganger_clone'?0x9cfff7:0xdc729b;s.alpha=alpha*.62;s.visible=true;
    return true;
  }
  if(tag==='spitfire_black_roses'&&f.totalTicks===300)
    return sprite(f.isAttacking?1:0,x+dir*38,y+14,148,108,.5,.92);
  if(tag==='spitfire_sensor_arc'){
    const dt=10-f.remainingTicks;
    const cell=dt<0?(age<4?0:1):dt>8?3:dt%4<2?2:1;
    const offsets=[.5,.32,.19,.14];
    return paintSprite(s,bank,'arcMine',cell,x,y+3,168,91,dir,alpha,offsets[cell]!,1);
  }
  if(tag==='sm_hurricane_blade_vortex'&&bank.has('swordCyclone')){
    const cell=f.remainingTicks<=11?3:age<9?0:1+Math.floor(age/6)%2;
    const tint=f.element==='fire'?0xffc7ab:f.element==='dark'?0xcb9cff:0xffffff;
    return paintSprite(s,bank,'swordCyclone',cell,x,y+6,diameter,211,dir,alpha,.5,.94,.032*Math.sin(age*.3),tint);
  }
  if(tag==='kun_flame_tornado'&&bank.has('flameLotus')){
    if(age<=33)return paintSprite(s,bank,'fire',Math.floor(age/2)%4,x,y-25,diameter*.81,136,
      Math.floor(age/4)%2?-dir:dir,alpha,.5,.76,Math.sin(age*.33)*.26);
    const cell=f.remainingTicks<10?3:age<44?0:age<54?1:2;
    const size=.97+.05*Math.cos(age*.4);
    return paintSprite(s,bank,'flameLotus',cell,x,y+8,diameter*size,209*size,dir,alpha,.5,.94);
  }
  if(tag==='brawler_venom_pool'){
    return sprite(1+Math.floor(age/9)%3,x,y+12,diameter,86,.5,.84,.65);
  }
  if(tag==='witch_heated_stones'||tag==='witch_drill_teeth'){
    const furnace=tag==='witch_heated_stones';
    const period=furnace?(f.ridden?8:10):f.ridden?6:7;
    const end=f.remainingTicks<period;
    const phase=((f.remainingTicks-1)%period)/period;
    if(furnace&&end)return paintSprite(s,bank,'blast',Math.floor((1-phase)*4),x,y-55,diameter,210,dir,alpha);
    if(furnace){
      const arc=4*phase*(1-phase),offset=Math.sin(Math.floor(age/period)*2.2)*46;
      return sprite(Math.floor((1-phase)*4),x+dir*(offset-phase*113),y+6-90*arc,166,128,.5,.95);
    }
    return sprite(Math.floor((1-phase)*4),x+dir*15,y+4,diameter*.88,126,.5,.97,.87);
  }
  const unit=f.kind==='turret'||f.kind==='summon_ai'||form||pets.has(key);
  if(unit){
    const hovering=!!form||['jet','airSupport','hawk','fairy','drone'].includes(key);
    const scale=place?.scale??1;
    const side=form?56:['spider','mine','sparkBot'].includes(key)?58:
      ['bull','moonQueen','champion','mech','wraith','oni','squad','hydra'].includes(key)?142:108;
    const lift=form?40:hovering?33:0;
    if(!hovering)g.ellipse(f.x,f.y,17,5).fill({color:0x101721,alpha:.33*alpha});
    const strike=f.isAttacking??(age%30>=25);
    return sprite(strike?1:0,x,y-lift,side*1.25*scale,side*scale,.5,.96);
  }
  if(tag==='sb_saya'&&bank.has('frostGhost')){
    return paintSprite(s,bank,'frostGhost',Math.floor(age/8)%2,x,y,190,162,dir,alpha*.84,.5,1);
  }
  if(key==='cloud')return sprite(age%30<6?1:0,x,y-35,170,139,.5,.54,.94);
  if(tag==='bz_overkill_eruption'){
    const tail=f.remainingTicks;
    const n=age<6?0:age<11?1:tail<10?3:Math.floor(age/3)%3===0?1:2;
    const surge=1+Math.sin(age*.84)*.055;
    const rise=clamp((age+1)/7,.54,1);
    return paintSprite(s,bank,'bloodPillar',n,x,y+12,diameter*surge,313*surge*rise,dir,alpha,.5,.98);
  }
  if(tag==='dk_spectral_array'){
    const phase=age%8,pass=Math.floor(age/8),lift=(f.remainingTicks<15?15-f.remainingTicks:0);
    if(f.remainingTicks<15){
      const stage=f.remainingTicks>11?0:f.remainingTicks>6?1:f.remainingTicks>1?2:3;
      return sprite(stage,x,y-30+lift*3,diameter,238,.5,.93,.94);
    }
    const side=pass%2?1:-1;
    return sprite(phase<4?0:1,x+Math.sin(pass*2.4)*39,y-71+phase*10,diameter*.79,186,
      .5,.82,.78,side*(.32-.03*phase));
  }
  if(tag==='kun_fire_whirl'){
    if(f.remainingTicks<8)
      return paintSprite(s,bank,'emberBurst',Math.min(3,Math.floor((8-f.remainingTicks)/2)),x,y-61,
        diameter,218,dir,alpha);
    const phase=age<8?0:f.remainingTicks<12?3:1+Math.floor(age/5)%2;
    const scale=1+.052*Math.sin(age*.25);
    return sprite(phase,x,y+9,diameter*scale,222*scale,.5,.935,.9,Math.sin(age*.19)*.047);
  }
  if(tag==='sm_blade_phantom'){
    const phase=age%10,up=Math.floor(age/10)%2;
    return paintSprite(s,bank,up?'rise':'slash',rowOf((phase+8)%10,2),x+dir*26,y-61,diameter*.86,173,dir,
      alpha*(phase>=2?.97:.31),.46,.5,up?-.15:-.04,0xd5b7ff);
  }
  if(tag==='cp01_wm_sword_phantom'){
    const phase=age%12;
    const up=Math.floor(age/12)%2;
    return paintSprite(s,bank,up?'rise':'slash',rowOf((phase+9)%12,2),x+dir*14,y-64,diameter*.63,158,dir,
      alpha*(phase>=3?.93:.32),.44,.5,up?-.22:.05);
  }
  if(tag==='mechanic_airdrop')return sprite(0,x,y-140+age%26*5,60,80,.5,.97);
  if(key==='tomb')return sprite(0,x,y,diameter*.45,193,.5,.94,.81);
  const period=clamp(f.totalTicks/7,2,6);
  const stage=age<period*2?rowOf(age,period):f.remainingTicks<8?3:1+Math.floor(age/period)%2;
  if(f.domeIntegrity!==undefined&&bank.has('dome')){
    return paintSprite(s,bank,'dome',f.domeIntegrity<.34?3:stage,x,y+19,diameter*1.04,diameter*.70,dir,.83*alpha,.5,.94);
  }
  if(key==='vajra')return sprite(Math.floor(age/5)%4,x,y,diameter,diameter*.55,.5,.5,.94);
  if(key==='barrier'||key==='ward')return sprite(stage,x,y+10,diameter,Math.min(262,diameter*.82),.5,1,.68);
  if(key==='heal'||key==='aura')return sprite(stage,x,y+17,diameter,153,.5,.91,.73);
  if(fixedGround.has(key))return sprite(stage,x,y+13,diameter,Math.min(key==='skyBeam'?370:225,diameter*1.06),.5,.91,.82);
  if(key==='gate'||key==='bloodcross')return sprite(stage,x,y-53,diameter,185,.5,.5,.77);
  if(key==='orb'||key==='bloodOrb')return sprite(stage,x,y-53,diameter,138,.5,.5,.82);
  const h=Math.min(155,diameter*.49);
  return sprite(sequence(age,5),x,y-9,diameter,h,.5,.58,.82);
}
