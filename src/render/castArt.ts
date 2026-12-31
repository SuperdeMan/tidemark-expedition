import {Container, Graphics, Sprite, type Texture} from 'pixi.js';
import type {SkillDefinition,WeaponSubType} from '@core/types';
import type {CastVisualSnapshot} from '@core/skillPrimitives';
import type {ActorSheet} from './worldArt';
import type {CastControl} from '@core/skillRhythm';
import {fullStage, type ActionCue} from './castScore';
import {signatureArt} from './signatureArt';
import type {ArtJob, Brush} from './worldLooks';
import type {V34SheetLoader} from './v34SheetLoader';
import {selectChargeVfxFrameIndex, selectVfxSheetFrameIndex} from './projectileFieldLayers';

const white=0xfffede, tau=Math.PI*2;
const sat=(v:number)=>Math.max(0,Math.min(1,v));
function stroke(g:Graphics,x:number,y:number,tx:number,ty:number,c:number,w:number,a:number) {
  if(a>0)g.moveTo(x,y).lineTo(tx,ty).stroke({width:w,color:c,alpha:sat(a)});
}
function spark(g:Graphics,x:number,y:number,d:number,c:number,a=1){
  if(a<=0)return;
  g.poly([x-d,y,x-d*.16,y-d*.22,x,y-d*1.7,x+d*.16,y-d*.22,x+d,y,x+d*.14,y+d*.22,x,y+d*1.7,x-d*.14,y+d*.22])
    .fill({color:c,alpha:sat(a)});
}
function bolt(g:Graphics,x:number,y:number,X:number,Y:number,w:number,c:number,a:number){
  if(a<=0)return;
  const length=Math.max(1,Math.hypot(X-x,Y-y)),dx=(y-Y)*w/length,dy=(X-x)*w/length;
  const u=x*.18+X*.82,v=y*.18+Y*.82;
  g.poly([x,y,u+dx,v+dy,X,Y,u-dx,v-dy]).fill({color:c,alpha:sat(a*.56)});
  stroke(g,u*.5+x*.5,v*.5+y*.5,X,Y,white,Math.max(1,w*.37),a);
}
// Tapered annular sector. The short leading edge is drawn last to retain
// direction when the sim holds on the contact frame.
function band(g:Graphics,x:number,y:number,w:number,h:number,a:number,b:number,size:number,c:number,alpha:number){
  if(alpha<=0||Math.abs(a-b)<.04)return;
  const outline:number[]=[],inside:number[]=[];
  const steps=Math.max(7,Math.ceil(Math.abs(b-a)*6));
  for(let i=0;i<=steps;i++){
    const t=i/steps,ang=a+(b-a)*t,cs=Math.cos(ang),sn=Math.sin(ang);
    const d=(.1+.9*Math.sin(Math.PI*t))*(.42+t)*size;
    outline.push(x+w*cs,y+h*sn);
    inside.push(x+(w-d)*cs,y+(h-d)*sn);
  }
  for(let i=inside.length-2;i>=0;i-=2)outline.push(inside[i],inside[i+1]);
  g.poly(outline).fill({color:c,alpha:.66*alpha});
  g.moveTo(outline[0],outline[1]);
  for(let i=2;i<inside.length;i+=2)g.lineTo(outline[i],outline[i+1]);
  g.stroke({width:1.75,color:white,alpha});
}

export class CastArt{
  readonly back=new Container();
  readonly front=new Container();
  private readonly frontGfx=new Graphics();
  private readonly vfxSprite=new Sprite();
  private readonly vfxGfx=new Graphics();
  private readonly floor=new Graphics();
  private readonly echoes=Array.from({length:9},()=>new Sprite());
  private readonly accents=Array.from({length:9},()=>new Sprite());
  private readonly rekkaEchoes=Array.from({length:6},()=>new Sprite());
  constructor(){
    this.vfxSprite.visible=false;
    for(const s of this.rekkaEchoes)s.visible=false;
    this.back.addChild(this.floor,...this.accents,...this.echoes,...this.rekkaEchoes);
    this.front.addChild(this.frontGfx,this.vfxSprite,this.vfxGfx);
    this.hide();
  }
  hide(){
    this.back.visible=this.front.visible=false;
    this.vfxSprite.visible=false;
    this.vfxGfx.clear();
    for(const s of this.rekkaEchoes)s.visible=false;
  }
  hideV34Primitives(): void {
    this.vfxSprite.visible = false;
    this.vfxGfx.clear();
    for (const s of this.rekkaEchoes) s.visible = false;
  }
  /**
   * V34 primitive-driven cast overlays (charge sheet/fallback, rekka slash + turn afterimages,
   * channel beam/flame/vortex loop). Works alongside or independently of legacy CastScore cues.
   */
  syncV34Primitives(params: {
    readonly castVisual?: CastVisualSnapshot | null;
    readonly loader?: V34SheetLoader<Texture>;
    readonly job?: ArtJob;
    readonly castAreaScale?: number;
    readonly sub: WeaponSubType;
    readonly sheet: ActorSheet;
    readonly facing: number;
    readonly z: number;
    readonly handX: number;
    readonly handY: number;
    readonly chargeColor?: number;
    readonly pose: number;
    readonly stature: number;
    readonly tick: number;
    readonly simplifiedEffects: boolean;
    readonly actorPoseTex?: Texture;
  }): void {
    this.vfxSprite.visible = false;
    this.vfxGfx.clear();
    for (const s of this.rekkaEchoes) s.visible = false;

    const cv = params.castVisual;
    if (!cv || !cv.active) return;

    const hasCharge = cv.chargeRatio > 0;
    const hasRekka = cv.rekkaTotalStages > 0 && cv.rekkaStageIndex >= 0;
    const hasChannel = Boolean(cv.channelState?.active);
    if (!hasCharge && !hasRekka && !hasChannel) return;

    if (!this.back.visible) {
      this.floor.clear();
      for (const s of this.echoes) s.visible = false;
      for (const s of this.accents) s.visible = false;
      this.back.visible = true;
      this.back.alpha = 1;
      this.back.position.set(0, -params.z);
      this.back.scale.set(params.facing, 1);
    }
    if (!this.front.visible) {
      this.frontGfx.clear();
      this.front.visible = true;
      this.front.alpha = 1;
      this.front.position.set(0, -params.z);
      this.front.scale.set(params.facing, 1);
    }

    const quiet = params.simplifiedEffects;
    const g = this.vfxGfx;

    // 1. Charge hold VFX (`asura_wave_charge` logic-driven 0..3 or procedural converging ring)
    if (hasCharge) {
      const sheetKey =
        cv.chargeVfxType === 'asura_wave_charge' || cv.skillId === 'asura_h' || cv.skillId === 'asura_w'
          ? 'asura_wave_charge'
          : null;
      const loaded = !quiet && sheetKey ? params.loader?.getVfxSheet(sheetKey) : undefined;
      if (!loaded && !quiet && sheetKey) {
        void params.loader?.loadVfxSheet(sheetKey);
      }
      if (loaded) {
        const frameIdx = selectChargeVfxFrameIndex(loaded.spec, cv.chargeRatio, cv.chargeTier, params.tick);
        this.vfxSprite.texture = loaded.frames[frameIdx]!;
        this.vfxSprite.anchor.set(loaded.spec.anchor[0], loaded.spec.anchor[1]);
        this.vfxSprite.position.set(params.handX, params.handY);
        const s = (0.78 + cv.chargeRatio * 0.32 + (cv.chargeTier >= 2 ? 0.14 : 0)) * params.stature;
        this.vfxSprite.scale.set(s);
        this.vfxSprite.blendMode = loaded.spec.blendMode;
        this.vfxSprite.tint = 0xffffff;
        this.vfxSprite.alpha = 0.94;
        this.vfxSprite.visible = true;
      } else {
        const col = params.chargeColor ?? (cv.chargeTier >= 2 ? 0xffd875 : cv.chargeTier === 1 ? 0x8f92ff : 0x47c5fc);
        const r = 18 + cv.chargeRatio * 34;
        g.circle(params.handX, params.handY, r * 0.45).fill({ color: col, alpha: 0.24 + cv.chargeRatio * 0.22 });
        g.arc(params.handX, params.handY, r, -Math.PI / 2, -Math.PI / 2 + tau * sat(cv.chargeRatio))
          .stroke({ color: col, width: 3.5, alpha: 0.92 });
        if (cv.chargeTier >= 2) {
          spark(g, params.handX, params.handY, 12 + Math.sin(params.tick * 0.4) * 3, white, 0.96);
        }
      }
      return;
    }

    // 2. Rekka multi-stage slash + turn afterimages (`wm_triple_slash_arc` / `wm_lightsabre_arc`)
    if (hasRekka) {
      const stageAge = Math.max(0, cv.rekkaStageTick);
      const isLightsabre = params.sub === 'lightsabre';
      const isSwordRekkaArc =
        cv.skillId === 'wm_triple_slash' ||
        cv.skillId === 'nv_triple_slash' ||
        cv.skillId === 'wm_raging_dragon' ||
        (cv.skillId?.startsWith('step_basic_') ?? false);
      const sheetKey = isSwordRekkaArc
        ? isLightsabre
          ? 'wm_lightsabre_arc'
          : 'wm_triple_slash_arc'
        : null;
      const loaded = !quiet && sheetKey ? params.loader?.getVfxSheet(sheetKey) : undefined;
      if (!loaded && !quiet && sheetKey) {
        void params.loader?.loadVfxSheet(sheetKey);
      }

      if (loaded && stageAge <= 12) {
        // Turn-around frame uses frame 3 (trailing wind blade) as anchor burst
        const idx =
          cv.rekkaTurned && stageAge <= 5
            ? Math.min(3, loaded.frames.length - 1)
            : selectVfxSheetFrameIndex(loaded.spec, stageAge, cv.rekkaStageIndex);
        this.vfxSprite.texture = loaded.frames[idx]!;
        this.vfxSprite.anchor.set(loaded.spec.anchor[0], loaded.spec.anchor[1]);
        this.vfxSprite.position.set(params.handX + 22, params.handY - 4);
        this.vfxSprite.scale.set(1.05 * params.stature);
        this.vfxSprite.blendMode = loaded.spec.blendMode;
        this.vfxSprite.tint = 0xffffff;
        this.vfxSprite.alpha = sat(1 - stageAge / 14);
        this.vfxSprite.visible = true;
      } else if (stageAge <= 10) {
        const t = sat(stageAge / 10);
        const col = isLightsabre ? 0x6ef2ff : 0x80d8ff;
        band(g, 12, -52, 84 + cv.rekkaStageIndex * 10, 48, -1.25, 1.15, 14, col, 1 - t);
        if (cv.rekkaTurned) {
          spark(g, 34, -52, 10 * (1 - t), white, 1 - t);
        }
      }

      // 0..5 translucent movement/turn echoes trailing behind the caster
      const echoTex = params.actorPoseTex ?? params.sheet.frames[params.pose] ?? params.sheet.frames[0];
      if (echoTex && !quiet) {
        const count = cv.rekkaTurned ? 5 : Math.min(4, cv.rekkaStageIndex + 2);
        const tint = isLightsabre ? 0x70f4ff : 0x88c8ff;
        for (let i = 0; i < count && i < this.rekkaEchoes.length; i++) {
          const spr = this.rekkaEchoes[i]!;
          const dist = (i + 1) * (cv.rekkaTurned ? 22 : 18);
          spr.texture = echoTex;
          spr.anchor.set(0.5, 126 / 136);
          spr.position.set(-dist, 0);
          spr.scale.set(params.stature);
          spr.tint = tint;
          spr.alpha = sat((0.34 - i * 0.055) * (1 - stageAge / 16));
          spr.visible = spr.alpha > 0.02;
        }
      }
      return;
    }

    // 3. Only bind named streams: hand_fire_aim, for example, is a pistol shot.
    if (hasChannel && cv.channelState) {
      const tag = cv.channelState.vfxType.toLowerCase();
      const pulse = 0.78 + 0.22 * Math.sin(params.tick * 0.35);
      const key = tag === 'laser_beam' ? 'laser_beam_sheet' : tag;
      if (!quiet && ['laser_beam_sheet', 'flamethrower_cone', 'suction_vortex_loop'].includes(key)) {
        const loaded = params.loader?.getVfxSheet(key);
        if (!loaded) void params.loader?.loadVfxSheet(key);
        else {
          const vortex = key === 'suction_vortex_loop';
          const spr = this.vfxSprite;
          spr.texture = loaded.frames[selectVfxSheetFrameIndex(loaded.spec, cv.channelState.elapsedTicks, cv.chargeTier)]!;
          spr.anchor.set(...loaded.spec.anchor);
          spr.position.set(vortex ? 92 : params.handX, params.handY);
          const reach = (key === 'flamethrower_cone' ? 380 : 320) * (params.castAreaScale ?? 1);
          spr.scale.set(vortex ? reach / 260 : (reach - params.handX) / (loaded.spec.cellWidth * (1 - loaded.spec.anchor[0])), vortex ? reach / 350 : .9);
          spr.tint = !vortex ? 0xffffff : params.job === 'berserker' ? 0xff3b4d : params.job === 'monk' ? 0x52c8ff : 0xb166ff;
          spr.blendMode = loaded.spec.blendMode;
          spr.alpha = pulse;
          spr.visible = true;
          return;
        }
      }
      if (key === 'flamethrower_cone') {
        // Stylized layered flame stream ribbons (no sharp geometric trapezoid box)
        const len = Math.max(24, 380 * (params.castAreaScale ?? 1) - params.handX);
        const sway = Math.sin(params.tick * 0.4) * 10;
        g.moveTo(params.handX, params.handY - 6)
          .quadraticCurveTo(params.handX + len * 0.55, params.handY - 32 + sway, params.handX + len, params.handY - 14)
          .quadraticCurveTo(params.handX + len * 0.6, params.handY + 28 - sway, params.handX, params.handY + 6)
          .fill({ color: 0xff6e2b, alpha: 0.48 * pulse });
        g.moveTo(params.handX, params.handY - 3)
          .quadraticCurveTo(params.handX + len * 0.48, params.handY - 14 - sway * 0.5, params.handX + len * 0.78, params.handY)
          .quadraticCurveTo(params.handX + len * 0.48, params.handY + 14 + sway * 0.5, params.handX, params.handY + 3)
          .fill({ color: 0xffe07d, alpha: 0.78 * pulse });
      } else if (key === 'suction_vortex_loop') {
        const cx = params.handX + 86;
        const cy = params.handY;
        for (let i = 0; i < 3; i++) {
          const r = 24 + i * 16;
          const a0 = params.tick * 0.24 + i * 2.1;
          band(g, cx, cy, r, r * 0.65, a0, a0 + 2.6, 7, 0x80e8ff, 0.78 * pulse);
        }
      } else if (key === 'laser_beam_sheet') {
        const len = 260;
        g.poly([
          params.handX, params.handY - 10 * pulse,
          params.handX + len - 22, params.handY - 6 * pulse,
          params.handX + len, params.handY,
          params.handX + len - 22, params.handY + 6 * pulse,
          params.handX, params.handY + 10 * pulse,
        ]).fill({ color: 0x52d8ff, alpha: 0.42 * pulse });
        stroke(g, params.handX, params.handY, params.handX + len, params.handY, 0x9ef4ff, 8 * pulse, 0.85);
        stroke(g, params.handX, params.handY, params.handX + len, params.handY, white, 3.2, 0.96);
        spark(g, params.handX + 6, params.handY, 10 * pulse, white, 0.9);
      } else if (tag === 'hand_fire_aim') {
        // Ranger Moving Shot: crisp pistol muzzle flash pulse at weapon barrel (never a flamethrower cone!).
        const flashCycle = cv.channelState.elapsedTicks % 6;
        if (flashCycle < 3) {
          const fade = 1 - flashCycle / 3;
          spark(g, params.handX + 24, params.handY - 4, 11 * fade, 0xffdf75, fade);
          g.ellipse(params.handX + 24, params.handY - 4, 9 + flashCycle * 3, 5 + flashCycle)
            .stroke({ color: 0xfff8cc, width: 1.6, alpha: 0.75 * fade });
        }
      } else if (tag === 'sword_dance_slash' && (cv.skillId === 'rg_wild_shot'||cv.skillId === 'rg_fast_draw_storm')) {
        // Ranger Wild Shot: alternating rapid bilateral gunfire muzzle cross-flashes (never a blue laser beam!).
        const beat = Math.floor(cv.channelState.elapsedTicks / 3);
        const side = beat % 2 === 0 ? 1 : -1;
        const flareX = side * 34;
        const flareY = -56 + ((beat % 3) - 1) * 10;
        spark(g, flareX, flareY, 12 * pulse, 0xffdb78, 0.92);
        bolt(g, side * 12, flareY, side * 96, flareY + (beat % 2 ? -8 : 8), 3.2, 0xffc864, 0.72 * pulse);
      } else if (tag === 'whip_lash') {
        // Demon Slayer whip channel: sweeping crimson segmented lash curve (never a blue laser beam!).
        const swing = Math.sin(params.tick * 0.42) * 34;
        const reach = Math.max(12, 371 * (params.castAreaScale ?? 1) - params.handX);
        g.moveTo(params.handX, params.handY)
          .bezierCurveTo(
            params.handX + reach * 0.36, params.handY - 42 + swing,
            params.handX + reach * 0.72, params.handY + 34 - swing,
            params.handX + reach, params.handY - 12 + swing * 0.4,
          )
          .stroke({ color: 0xe62e5c, width: 6.5, alpha: 0.8 * pulse })
          .moveTo(params.handX, params.handY)
          .bezierCurveTo(
            params.handX + reach * 0.36, params.handY - 42 + swing,
            params.handX + reach * 0.72, params.handY + 34 - swing,
            params.handX + reach, params.handY - 12 + swing * 0.4,
          )
          .stroke({ color: 0xffd0de, width: 2.2, alpha: 0.95 * pulse });
        if (!quiet) for (let i=1;i<=9;i++) {
          const t=i/10, u=1-t;
          const x=params.handX+reach*(3*u*u*t*.36+3*u*t*t*.72+t*t*t);
          const y=params.handY+3*u*u*t*(-42+swing)+3*u*t*t*(34-swing)+t*t*t*(-12+swing*.4);
          g.moveTo(x-5,y+3).lineTo(x+4,y-4).stroke({color:0x791131,width:4.5,alpha:.9})
            .moveTo(x-4,y+2).lineTo(x+4,y-4).stroke({color:0xffde99,width:1.4,alpha:pulse});
        }
      }
    }
  }
  sync(a:ActionCue,skill:SkillDefinition,sub:WeaponSubType,sheet:ActorSheet,weapon:Texture,
    facing:number,z:number,raw:number,handX:number,handY:number,pose:number,width:number,grip:number,control?:CastControl,quiet=false,
    brushes?:ReadonlyMap<Brush,Texture>,stature=1,gripY=.5) {
    const {figure:k,energy:e,pre,first,final,tail,reach,depth,color:c,opacity,stage,charging}=a;
    if(fullStage.has(k)||opacity<=0){this.hide();return;}
    const g=this.floor.clear(),f=this.frontGfx.clear();
    for(const layer of [this.back,this.front]){
      layer.visible=true;layer.alpha=opacity;layer.position.set(0,-z);layer.scale.set(facing,1);
    }
    this.back.label='action/'+skill.id;
    for(const s of this.echoes)s.visible=false;
    for(const s of this.accents)s.visible=false;
    let used=0;
    const stamp=(name:Brush,x:number,y:number,w:number,h:number,angle:number,alpha:number,tint:number)=>{
      if(quiet || !brushes || used===this.accents.length || alpha<=0)return;
      const texture=brushes.get(name);
      if(!texture)return;
      const s=this.accents[used++];
      s.texture=texture;s.visible=true;s.anchor.set(.5);s.position.set(x,y);
      s.scale.set(w/texture.width,h/texture.height);s.tint=tint;s.rotation=angle;
      s.blendMode='add';s.alpha=sat(alpha);
    };
    const copy=(i:number,x:number,y:number,scale:number,alpha:number,rotation=0,blade=false)=>{
      const sprite=this.echoes[i];
      if(!sprite||alpha<=0)return;
      const t=blade?weapon:sheet.frames[pose];
      sprite.visible=true;sprite.texture=t;sprite.anchor.set(blade?grip:.5,blade?gripY:126/136);
      sprite.position.set(x,y);sprite.alpha=sat(alpha);sprite.rotation=rotation;
      sprite.scale.set(scale*(blade?width/Math.max(8,t.width):stature));
      sprite.tint=blade?0xffffff:c;
    };
    if(signatureArt(g,f,a,skill,sub,raw,z,handX,handY,width,grip,copy,control,quiet,stamp))return;
    const focus=Math.max(40,Math.min(reach*.64,(stage?212:152)*a.rangeScale));
    const impact=sat(1-Math.abs(a.elapsed)*.156),follow=sat((raw-first)/Math.max(1,final-first+7));
    const n=stage?6:skill.slotKey==='X'?2:4, phase=raw*.12;
    const ground=(x:number,r:number,h:number,alpha:number)=>{
      if(r<1||alpha<=0)return;
      g.ellipse(x,z,r,h).stroke({width:2.6,color:c,alpha:alpha*.68});
      g.ellipse(x,z,r*.93,h*.81).stroke({width:1,color:white,alpha:alpha*.82});
    };
    const window=(duration:number,draw:(age:number,i:number,t:number)=>void)=>{
      for(const [i,h] of skill.timeline.hits.entries()){
        if(control&&!control.enabled(i))continue;
        const elapsed=raw-h.activeTicks[0];
        if(elapsed>=0&&elapsed<duration)draw(elapsed,i,elapsed/duration);
      }
    };
    // Windup is distinct from the on-contact flash in WorldSpells.
    if(charging){
      if(control?.charge){
        const amount=control.charge/42,r=30+amount*24;
        g.arc(handX,handY,r,-Math.PI/2,amount*tau-Math.PI/2).stroke({color:c,width:4});
        spark(f,handX,handY,4+amount*10,white);
      }
      for(let i=0;i<n;i++){
        const theta=(i/n)*tau+phase*.32;
        const r=13+(1-pre)*53;
        bolt(g,handX+Math.cos(theta)*(r+15),handY+Math.sin(theta)*(r+15),
          handX+Math.cos(theta)*r,handY+Math.sin(theta)*r,1.8,c,.66*pre);
      }
    }
    // Use the same cast-local dimensions as the hitbox. Scale the wave and
    // its footprint independently of the caster, weapon and camera.
    if(skill.id==='asura_h') {
      const height=depth*.82, half=(reach-a.left)*.5;
      if(charging){
        ground(a.left+half,half*pre,depth*.32*pre,.42*pre);
        band(g,handX-28,handY,35,46*pre,-1.5,1.5,8,0x71dfff,pre);
      }
      window(18,(_,i,t)=>{
        const life=1-t*t, head=a.left+(reach-a.left)*sat(.17+t*2.8);
        const radius=Math.min(height*.87,head-a.left), cx=head-radius, y=-height*.62;
        const glow=i%2?0x8f92ff:0x47c5fc;
        ground(a.left+half,half,depth*.44,.63*life);
        for(const side of [-1,1]){
          for(let j=0;j<3;j++){
            const gap=side*(.19+j*.26)*height;
            const tailX=Math.max(a.left,head-(1.7+j*.7)*radius);
            bolt(g,tailX,y+gap*.42,head-radius*(.12+j*.11),y+gap,4*a.rangeScale,glow,.75*life);
          }
        }
        band(g,cx-radius*.3,y,radius,height*.92,-1.57,1.57,26*a.rangeScale,0x2850cd,.8*life);
        band(f,cx,y,radius,height,-1.67,1.67,17*a.rangeScale,glow,life);
        band(f,cx+radius*.06,y,radius*.94,height*.94,-1.49,1.49,5*a.rangeScale,white,life);
        spark(f,head,y,(5+impact*5)*a.rangeScale,white,life);
      });
      return;
    }
    if(skill.id==='asura_q' || skill.id==='soul_bender_q'){
      const grave=skill.id==='soul_bender_q',cx=(a.left+reach)/2;
      const radius=(reach-a.left)*.5*pre, ry=depth*.61*pre;
      const glow=grave?0xc391ff:0x72dcff, power=(1-tail)*pre;
      g.ellipse(cx,z,radius,ry).fill({color:grave?0x411858:0x093477,alpha:.22*power});
      ground(cx,radius,ry,power);
      ground(cx,radius*.7,ry*.7,power);
      for(let i=0;i<10;i++){
        const angle=i*tau/10+(grave?0:phase*.25),x=cx+Math.cos(angle)*radius*.84,y=z+Math.sin(angle)*ry*.84;
        const h=(grave?79:108)*a.rangeScale*(.5+.5*pre);
        if(grave){
          const drop=Math.max(0,1-(raw-first+7-(i%3)*2)/7);
          const w=10*a.rangeScale;
          g.roundRect(x-w,y-h*(1+drop),w*2,h,4).fill({color:0x241335,alpha:power})
            .stroke({color:glow,width:2,alpha:power});
          stroke(f,x-w*.6,y-h*(.6+drop),x+w*.6,y-h*(.6+drop),glow,2,power);
        }else{
          const u=angle+tau*.4;
          stroke(g,x,y,cx+Math.cos(u)*radius*.84,z+Math.sin(u)*ry*.84,glow,1.5,power*.7);
          bolt(g,x,y,x,y-h,.8+impact*4,glow,power*.7);
          spark(f,x,y,4*a.rangeScale,white,power);
        }
      }
      if(!grave)stamp('nova',cx,z-17,2*radius,ry*2,0,.36*impact,glow);
      return;
    }
    if(k==='draw'){
      if(charging){
        stroke(g,-70,-43,20,-50,c,4,pre);
        spark(f,-8,-47,9+pre*8,white,pre);
        ground(0,25+pre*48,7,.55*pre);
      }
      window(16,(_,i,t)=>{
        const radius=(reach-a.left)*.5,center=(reach+a.left)*.5;
        const size=.62+.38*(1-(1-t)**4),dir=i%2?-1:1;
        const start=dir*(.22+t*1.85),y=-49+(i%2?8:-5);
        if(sub==='short_sword'&&i>0){
          const x=44+(skill.timeline.hits[i].hitbox.x[1]*a.rangeScale-40)*t;
          copy(2,x,y,.9,.86*(1-t),0,true);
          band(f,x-49,y,50,72,-1.44,1.37,12,c,1-t);
        }else if(i>0&&sub==='bludgeon'){
          ground(center,radius*size,depth*.46,1-t);
          for(let j=-6;j<7;j++)bolt(g,center+j*32,0,center+j*40,-66*(1-t),6,c,1-t);
        }else{
          const w=radius*size,h=depth*(.31+.09*i);
          band(g,center,y,w,h,Math.PI,2*Math.PI,9+i*2,c,(1-t)*.67);
          band(f,center,y,w,h,dir>0?3.2:-.1,dir>0?-.09:3.26,14+i*2,c,1-t);
          band(f,center,y,w*.94,h*1.2,start,start+dir*3.4,5,c,.67*(1-t));
          bolt(f,center-w,y-dir*11,center+w,y+dir*11,4+7*impact,c,1-t);
        }
      });
      return;
    }
    if(k==='dance'||k==='edge'||k==='turn'||k==='lift'||k==='cut'||k==='wind'||k==='moon'){
      window(k==='dance'?13:16,(age,i,t)=>{
        const h=skill.timeline.hits[i],launch=h.vfxType==='isd_wave_finale'||k==='wind';
        const sign=i%2||k==='lift'?-1:1;
        const span=Math.min(185,h.hitbox.x[1])*a.rangeScale,r=Math.max(45,span*(.7+.29*sat(t*3)));
        if(launch){
          const x=48+(h.hitbox.x[1]*a.rangeScale-53)*(1-(1-t)**1.75);
          const y=-55+sign*(i%3)*7;
          if(sub==='bludgeon'&&k==='dance'){
            ground(x,53,10,1-t);
            for(let q=0;q<5;q++)bolt(f,x+q*6,0,x+q*9,-38-q*11,5,c,1-t);
          }else{
            band(f,x-63,y,71,60*e,-1.65,1.61,20,c,1-t);
            band(g,x-86,y,80,52*e,-1.38,1.36,11,c,.83*(1-t));
            for(let j=-2;j<3;j++)bolt(g,x-114,y+j*23,x-11,y+j*18,4,c,.67*(1-t));
          }
        }else{
          const limit=1.6*sat(.35+t*3.8),y=-58+i%3*5;
          const from=k==='turn'?2.9:-sign*1.27,to=k==='turn'?-.9:sign*limit;
          band(f,4,y,r,(k==='turn'?32:75)*e,from,to,k==='dance'?10:14,c,1-t);
          if(k==='cut')band(f,1,y,r,78*e,1.14,-limit,11,c,.85*(1-t));
          if(k==='moon')band(g,30,-86,r*.78,97,1.8,5.8,20,c,.84*(1-t));
          if(k==='dance'){
            copy(i%4,-13-i%3*11,0,1,(1-t)*.32);
            copy(i%4+4,handX,handY,.92,(1-t)*.62,sign*(t*2-1),true);
            bolt(g,14,y-sign*63,span+age*3,y+sign*41,4,c,(1-t)*.9);
          }
        }
      });
      return;
    }
    if(k==='crown'){
      for(let i=0;i<8;i++){
        const j=i/7,hover=control?.suspended??0;
        const t=sat((raw-first-6-(final-first-6)*j*.68)/Math.max(5,(final-first-6)*.32));
        const x=-96+322*j+Math.sin(i+hover*.06)*8,y=-116-105*Math.sin(j*Math.PI)+Math.sin(i*.9+hover*.085)*9;
        const tx=focus+(j-.5)*75,ty=-27-17*Math.cos(i*3);
        const u=t*t,v=sat(tail*1.85),cx=x+(tx-x)*u,cy=y+(ty-y)*u;
        copy(i,cx*(1-v),cy+(-48-cy)*v,.69*pre,pre*(1-v)*.91,Math.atan2(ty-y,tx-x)+v*Math.PI,true);
        if(t>0)bolt(g,x,y,cx,cy,4,c,(1-t)*.8);
      }
      ground(focus,112*pre,19,.78*(1-tail));
      return;
    }
    if(k==='eye'){
      const h=(20+pre*26)*(1-.69*sat((a.fraction-.51)*5)+.8*impact);
      g.ellipse(53,-145,165*pre,91*pre).fill({color:0x140e32,alpha:.43});
      for(let i=-1;i<=1;i++){
        const x=57+131*i,y=-163+41*Math.abs(i),w=i?42:91;
        const dh=i?h*.5:h;
        const eyecolor=i?c:0xffb541;
        g.moveTo(x-w,y).quadraticCurveTo(x,y-2*dh,x+w,y).quadraticCurveTo(x,y+2*dh,x-w,y)
          .fill({color:0x2c1842,alpha:.95}).stroke({width:2,color:eyecolor,alpha:.94});
        g.ellipse(x,y,dh*.49,dh*.83).fill(eyecolor);
        g.ellipse(x+2,y,dh*.12,dh*.62).fill(0x211229);
        if(!charging)bolt(g,x,y,focus,-42,2+impact*5,eyecolor,impact);
      }
      return;
    }
    if(k==='gates'||k==='march'||k==='squad'||k==='aid'||k==='plume'){
      if(k==='gates'||k==='march'||k==='aid'){
        const port=k==='march'?-79:focus;
        const h=76*e*pre*(1-tail*.74),w=(k==='march'?63:47)*pre;
        g.ellipse(port,-h,w,h).fill({color:0x171328,alpha:.68}).stroke({color:c,width:4});
        for(let i=0;i<3;i++)band(g,port,-h,w+9,h+6,i*2.094+phase,i*2.094+phase+1.56,4,c,.79);
        ground(port,w*1.38,9,.84);
      }
      if(k==='march'){
        for(let i=0;i<5;i++){
          const t=sat((a.fraction*1.9-i*.17-.12));
          const x=-78+t*(reach+68),y=12*(i%2);
          stroke(g,x-45,y,x+21,y,c,3,1-t);
          for(let j=0;j<3;j++)bolt(g,x-35-j*6,y,x-53-j*8,y-27,3,c,sat(t*5)*(1-t));
        }
      }else if(k==='plume'){
        for(const dir of [-1,1])for(let i=0;i<8;i++){
          const h=pre*(1-tail*.55),x=dir*(123-i*8)*h*e;
          bolt(g,dir*6,-49,x,-61-h*(145-i*23),13-i,c,.84);
        }
      }else if(k==='squad'){
        for(let j=0;j<4;j++){
          const x=-52+j*52,y=j%2?-24:3;
          copy(j,x,y,.74,.5*pre);
          if(!charging)bolt(g,x,y-44,focus+75,-57+j*21,3,c,impact);
        }
      }else if(k==='aid'&&!stage){
        copy(0,focus,-6,.8*pre,.54);
      }
      return;
    }
    if(k==='rush'||k==='pierce'||k==='streak'||k==='repeat'||k==='palm'||k==='chain'||k==='kick'||k==='rushkick'||k==='grip'||k==='throw'){
      const rush=k==='rush'||k==='streak'||k==='repeat';
      if(rush)for(let i=1;i<=3;i++){
        const d=i*29*e*(k==='repeat'?(i%2?-1:1):-1);
        copy(i,d,0,1,(4-i)*.145*pre);
        bolt(g,d-32,-27-i*15,d+52,-28-i*15,3,c,.6*pre);
      }
      window(13,(_,i,t)=>{
        const sign=i%2?1:-1;
        const x=reach*(.59+.4*sat(3*t)),y=-54+sign*12;
        if(k==='throw'||k==='grip'||k==='rushkick'||k==='kick'){
          band(f,focus,-49,42*e,65*e,sign*1.57,sign*(1.5-4.2*sat(t*4)),13,c,1-t);
          if(k==='throw')ground(focus,32+103*t,16,1-t);
        }else{
          bolt(f,-26,y+sign*8,x,y,7*e,c,1-t);
          for(let j=0;j<3;j++){
            const cx=x-(j+t)*22,r=(12+j*10)*e*(1-t);
            g.ellipse(cx,y,r*.38,r).stroke({width:1.75,color:j===0?white:c,alpha:1-t});
          }
        }
      });
      return;
    }
    if(k==='beam'||k==='pillar'||k==='spark'||k==='scatter'||k==='burst'||k==='mark'||k==='cinder'){
      if(k==='mark'){
        const x=focus+45*(1-pre),r=29+45*(1-pre);
        f.circle(x,-55,r).stroke({width:1.8,color:c,alpha:.67});
        for(let i=0;i<4;i++)stroke(f,x+Math.cos(i*1.57)*r*.63,-55+Math.sin(i*1.57)*r*.63,
          x+Math.cos(i*1.57)*r*1.4,-55+Math.sin(i*1.57)*r*1.4,c,2,.88);
      }
      if(k==='beam'||k==='pillar'){
        const vert=k==='pillar',x=vert?focus:18,y=vert?-315:-60,X=vert?focus:reach,Y=vert?0:-57;
        const power=charging?pre*.07:(.52+impact)*(1-tail);
        stroke(g,x,y,X,Y,c,46*e*power,power*.36);
        stroke(f,x,y,X,Y,c,16*e*power,power*.88);
        stroke(f,x,y,X,Y,white,5*e*power,power);
        if(vert)ground(focus,22+70*power,14,power);
      }else window(9,(age,i,t)=>{
        const count=k==='scatter'?5:k==='cinder'?9:k==='burst'?3:1;
        for(let j=0;j<count;j++){
          const yy=k==='burst'?(j-1)*6:(j-(count-1)*.5)*14;
          const x=26+(reach-26)*sat(t*2+.34-j*.044),y=-60+yy+Math.sin(age+i)*4;
          bolt(g,k==='cinder'?30:x*.45,-60,x,y,k==='cinder'?11:2.8,c,1-t);
          if(k==='cinder')spark(f,x,y,7,0xffdb71,1-t);
        }
      });
      return;
    }
    if(k==='rain'||k==='crash'||k==='fault'||k==='flare'||k==='frost'||k==='wall'||k==='arc'||k==='lob'||k==='blast'){
      const events=skill.timeline.hits;
      for(let i=0;i<events.length;i++){
        const diff=raw-events[i].activeTicks[0];
        if(diff < -14 || diff>17)continue;
        const t=sat(1+diff/14),fade=1-sat(diff/17),x=events.length===1?focus:reach*(.21+.63*(i/(events.length-1)));
        ground(x,(19+36*t)*e,8*e,fade);
        if(k==='arc'){
          let px=x,py=-240;
          for(let j=1;j<=8;j++){
            const h=-240+30*j,X=j===8?x:x+Math.sin(21*j+Math.floor(raw*.4))*24;
            stroke(g,px,py,X,h,c,9*e,t**5*fade*.55);
            stroke(f,px,py,X,h,white,2.8,t**5*fade);
            px=X;py=h;
          }
        }else if(k==='rain'||k==='crash'||k==='lob'){
          const dx=k==='lob'?20-x:k==='crash'?0:86;
          const cx=x+dx*(1-t),cy=k==='lob'?-52*(1-t)-Math.sin(t*Math.PI)*94:-276*(1-t*t);
          bolt(g,cx+dx*.48,cy-77*t,cx,cy,8*e,c,fade);
          g.circle(cx,cy,9*e).fill({color:c,alpha:fade});
          spark(f,cx,cy,6*e,white,fade);
        }else if(k==='blast'){
          for(let j=0;j<9;j++)bolt(g,x,-40,x+Math.cos(j*tau/9)*107*(1-fade),-40+Math.sin(j*tau/9)*89*(1-fade),7,c,fade);
        }else for(let j=0;j<5;j++){
          const px=x+(j-2)*21,peak=t**4*fade*e*(72+32*Math.cos(j*14+i));
          bolt(g,px,3,px+7*(j-2),-peak,k==='wall'?16:9,c,t*fade);
          if(k==='fault')stroke(g,px,0,px+j*5,10+j*3,c,2,fade);
          if(k==='wall'||k==='frost')stroke(f,px-6,-peak*.4,px+7*(j-2),-peak,white,1.4,fade);
        }
      }
      return;
    }
    const base=k==='wake'||k==='wards'||k==='halo'||k==='cross'?0:focus;
    const r=(40*a.rangeScale+e*31)*pre*(k==='well'?1.45-follow*.88:1+impact*.28);
    const cy=k==='pool'||k==='trap'?-6:-56;
    ground(base,r*1.06,15*e,.72);
    if(k==='cross'){
      stroke(g,base,-10,base,-162,c,15,.63);stroke(g,base-61,-109,base+61,-109,white,5,.84);
    }
    if(k==='wards')g.ellipse(base,-52,68*pre,68*pre).fill({color:c,alpha:.1}).stroke({color:c,width:2.4});
    if(k==='well')g.circle(base,cy,r*.56).fill({color:0x18172b,alpha:.87});
    if(k==='trap'||k==='forge'){
      g.ellipse(base,-6,26*pre,10*pre).fill({color:0x18252b,alpha:.42}).stroke({color:c,width:2,alpha:.85});
      g.poly([base-16,-6,base-10,-36*pre,base+10,-36*pre,base+16,-6])
        .fill({color:c,alpha:.16}).stroke({color:c,width:1.6,alpha:.76});
      spark(f,base,-38*pre,6*pre,white,.85);
    }
    for(let i=0;i<n+2;i++){
      const u=i/(n+2),ang=u*tau+phase*(k==='frozen'?0:k==='bind'?-1:1);
      const radius=k==='poison'?r*(.6+u):r,x=base+Math.cos(ang)*radius,y=cy+Math.sin(ang)*radius*(k==='pool'?.31:.72);
      if(k==='rose'||k==='frozen'){
        const q=k==='rose'?9:7;
        g.poly([x-q,y,x+7,y-17,x+q,y,x-7,y+17]).fill({color:c,alpha:.63}).stroke({color:white,width:1});
      }else if(k==='poison')g.circle(x,y,9+11*u).fill({color:c,alpha:.22});
      else if(k==='bind'||k==='pool'||k==='trap'||k==='forge')stroke(g,x,y,base,cy,c,1.7,.64);
      else if(k==='orb')g.circle(x,y,7).fill(c).stroke({color:white,width:1.4});
      else band(g,base,cy,r,r*(k==='spin'?.41:.75),ang,ang+4/(n+2),5,c,.74);
      spark(f,x,y,3,white,.81);
    }
  }
}
