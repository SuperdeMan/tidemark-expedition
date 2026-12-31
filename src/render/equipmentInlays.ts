import { caption } from '@core/displayNames';
import {newSaviors,shengyaoWeapons} from '@core/antonEquipment';
import {elementalEpics} from '@core/abyssWeapons';
import {wishAffixes} from '@core/wishWeapons';
import {dawnWeapons} from '@core/harborWorkshop';
import {trainingGrip} from './silhouettes';
import type {Graphics} from 'pixi.js';
import {weaponIdentity} from '@core/weaponIdentity';

// The socket is always the origin. Ratio is the landmark along the exposed
// length. Fixed outlines remain legible during hitstop and with particles off.
type Ornament='arc'|'seal'|'teeth'|'tail'|'tube'|'petals'|'crack'|'rune'|'fin'|'star'|'prism'|'coil'|'beads'|'flare'|'halo'|'vents'|'spoke';
type Inlay=readonly [Ornament,number,number,number,number,string];
export const inlays:Record<string,Inlay>={
  relic_heliograph:['flare',0xff982c,.93,5,3,'窄焰直芯，普攻有独立飞火'],
  relic_carillon:['tube',0xfff1b9,.98,4,2,'乳白长管，金色细边平行扫过'],
  relic_forked_sky:['crack',0xff7bc8,.22,7,4,'暗芯分叉，护手开成双角'],
  relic_blue_wake:['beads',0xffaa4c,.22,7,3,'橙色宽光刃，冠下三枚水滴'],
  relic_refraction:['prism',0xadff9f,.53,7,2,'细光芯，上下两块游离的聚光棱镜'],
  relic_bequest:['fin',0x99ffd7,.19,7,2,'短柄两侧后掠的青叶片'],
  relic_thunder_rim:['spoke',0xffe250,.18,11,6,'柄端铜轮，通电时轮辐加速'],
  relic_cinder:['flare',0xd885ff,.68,8,4,'深色弯刃上方翻动紫火'],
  relic_vermilion:['seal',0xff5b4b,.16,15,4,'竖长护手，横向刀心贯穿红色十字'],
  relic_plum:['tube',0x82e8ff,.7,3,2,'透蓝刃腹，长锋偏上挑'],
  relic_red_reef:['teeth',0xff5b45,.69,6,3,'前刃三道倒齿，暗色厚背'],
  relic_dusk:['fin',0xe7b0ff,.71,5,3,'明暗两缕锋影并行收束'],
  relic_lunette:['arc',0xe7caff,.17,11,1,'月牙扣环与浅紫长弧分离'],
  relic_kiln:['flare',0xff9346,.66,7,5,'短身上方排开五束焰尖'],
  relic_meridian:['star',0xffe391,.26,5,7,'宽刃上七颗星点连线'],
  relic_verdigris:['fin',0x72ffc5,.36,12,3,'龙脊折角向柄端反挑'],
  relic_sunken_slab:['crack',0xff8736,.23,9,5,'断层从宽刃中部向两边裂开'],
  relic_sunken_shard:['crack',0x89ecc7,.32,5,3,'短锋分段悬浮，留出三处凹口'],
  relic_dynamo:['spoke',0x8eefff,.78,15,4,'重头呈电轮，四根轮辐偏心转动'],
  relic_lapis:['beads',0xc8caff,.42,10,7,'珠环中央留空，七星逐颗亮起'],
  relic_inktip:['fin',0xffb7fd,.32,7,2,'斜向分翼，尾端分叉'],
  relic_iceflag:['prism',0x99f6ff,.77,7,3,'枪头外侧冰棱聚拢'],
  relic_grin:['arc',0xff96e7,.69,12,2,'猫眼下方弯曲的笑弧'],
  relic_greenhand:['petals',0x8effcf,.63,12,6,'腕外分层展开莲瓣'],
  relic_soul_hook:['arc',0xb4ffef,.84,17,1,'镰钩内缘残月回勾'],
  relic_reef:['prism',0xb3ec88,.78,13,4,'绿色石晶错位镶嵌'],
  relic_sunsting:['star',0xfff294,.36,4,3,'三点锐光沿窄刃飞掠'],
  relic_basalt:['vents',0xff924a,.69,12,5,'五道发热槽，暗色炮身'],
  relic_sundown:['halo',0xffb252,.57,10,2,'铜色落日与半圆余晖'],
  relic_red_staff:['seal',0xffdb71,.9,6,2,'红杆两道金箍，前端伸缩光纹'],
  relic_quill:['fin',0xffe5a9,.69,11,5,'金羽杖尖，攻击时展开链坠和锤面'],
  relic_talon:['teeth',0xb4caff,.54,7,3,'掌外三片平行锐爪'],
  relic_regent:['teeth',0xe297ff,.75,10,5,'五枚不等高的冠齿'],
  relic_roar:['halo',0xff7a42,.65,12,4,'拳背四弧组成狮鬃'],
  relic_glint:['prism',0xabfaff,.48,6,2,'双片镜面在前端交替反光'],
  relic_bone_key:['beads',0xffdfbc,.23,7,2,'柄尾白骨挂坠来回摆动'],
  relic_jade_scope:['tube',0x90eaae,.56,6,1,'上缘一条短翠色光轨'],
  relic_brass_ox:['spoke',0xffbf58,.77,17,8,'斧颈嵌入厚重八齿铜轮'],
  relic_quartz_cross:['seal',0xffe9ac,.74,14,4,'十字中央晶印透亮'],
  relic_iron_fist:['rune',0xffa852,.63,11,3,'拳前立体铜徽与三层刻度'],
  relic_red_crest:['teeth',0xff7269,.68,9,4,'戟脊赤色骨节向外延伸'],
  relic_drake:['coil',0xff926f,.58,8,3,'红色龙纹从杆端盘旋至尖端'],
  relic_arc:['crack',0x9fe9ff,.33,8,4,'两翼闪电横跨弩面'],
  relic_swift:['fin',0xa9edff,.32,6,4,'刃脊四翼交叠'],
  relic_chalk:['beads',0xff9add,.84,13,5,'笔头甩开五滴彩墨'],
  relic_jade_hook:['coil',0x93ffbf,.32,6,2,'绿纹双绕，尾端上翘'],
  relic_sun_rush:['star',0xb4ffd9,.56,5,4,'前端四点光流'],
  relic_night_rush:['crack',0xcb9bff,.47,6,3,'暗色裂尖'],
  relic_swell:['arc',0x9fd7ff,.65,9,2,'双弧浪尾'],
  relic_rose:['petals',0xffb7bd,.19,9,4,'四瓣铜花'],
  relic_breaker:['vents',0xffc082,.33,11,4,'重刃四排凹槽'],
  relic_generator:['spoke',0x70ebff,.28,11,3,'三向磁环'],
  relic_lyre:['tube',0xffd79e,.66,7,3,'竖琴三弦'],
  relic_pulley:['spoke',0xff8d5e,.79,12,5,'赤色五辐滑轮'],
  relic_windlass:['vents',0xffb950,.59,8,3,'弩臂铜片'],
  relic_orchid:['petals',0xe3acff,.39,11,5,'五枚紫翎'],
  relic_magnet:['halo',0x699aff,.44,13,3,'蓝磁环'],
  relic_moor:['beads',0xffd778,.66,10,4,'四节沉锚链'],
  m1_wpn_shauta_zanbato:['teeth',0xe08846,.54,12,5,'宽背兽牙'],
  m1_wpn_blazing_sun_katana:['flare',0xffab42,.8,7,3,'前端低焰'],
  m1_wpn_guis_frost_lightsabre:['prism',0x87edff,.43,7,5,'五簇碎冰'],
  m1_wpn_guis_blood_katana:['tail',0xe83550,.12,8,2,'深红双短缨'],
  m2_wpn_sky_lightsabre:['halo',0xffef9c,.18,12,2,'双向日环'],
  m2_wpn_behemoth_staff:['coil',0x68dfff,.66,11,4,'潮纹回绕'],
  m2_wpn_underfoot_totem:['rune',0xdfbeff,.61,14,3,'三段石刻'],
  m2_wpn_meteor_katana_50:['tail',0xff754e,.11,8,3,'朱色流星长刃，三道尾光'],
  m2_wpn_twin_dragon_50:['coil',0xca84ff,.27,7,2,'暗芯绕行两股紫光'],
  unique_wpn_glacier_55:['prism',0x86ebff,.61,12,3,'断冰宽脊'],
  m2_wpn_terranite_zanbato_55:['seal',0x91fcd7,.21,12,3,'绿晶重刃，柄侧三圈刻线'],
  m2_epic_elenoire_50:['arc',0x99e0ff,.29,8,1,'空刃护手，挥动时显出残线'],
  m2_epic_apophis_55:['halo',0xe170ff,.32,12,3,'三圈紫色瞳环'],
  m2_epic_bates_glove_55:['teeth',0xffbd78,.52,6,2,'双齿腕节'],
  m2_epic_ranger_fate_55:['spoke',0xf9d497,.52,8,6,'六辐金轮'],
  m2_epic_forbidden_staff_55:['rune',0xbb93ff,.8,13,4,'四边封印书页'],
  m2_epic_heavenly_totem_55:['seal',0xffdc96,.63,13,2,'双重垂线'],
  m3_epic_balmung_85:['fin',0x8cf6ff,.29,9,2,'透光双翼'],
  m3_epic_great_elenoire_85:['arc',0xbcbafa,.38,13,2,'双月空轨'],
  m3_epic_hand_cannon_85:['vents',0xff9452,.53,12,4,'四槽前臂'],
  m3_epic_battle_axe_85:['coil',0xff9552,.6,14,2,'斧颈火龙'],
  m4_savior_lightsabre_85:['crack',0xffc068,.21,4,6,'光芯六段间隙'],
  m4_savior_katana_85:['crack',0xe47154,.3,5,6,'赤脊断痕'],
  m4_savior_glove_85:['crack',0xf88768,.37,9,3,'拳背断片'],
  m4_savior_revolver_85:['crack',0xf6cd76,.25,6,5,'轮侧金裂'],
  m4_savior_staff_85:['crack',0xddacff,.63,9,4,'杖尖紫裂'],
  m4_savior_cross_85:['crack',0xffdf9b,.5,12,5,'十字金裂'],
  m4_shengyao_triumph_85:['star',0xffedb0,.2,8,5,'圣光五星'],
  m5_wpn_starter_dagger_18:['rune',0x8dc7ef,.22,5,2,'双刻开锋'],
  m5_wpn_starter_chakra_18:['flare',0xe75b44,.48,7,2,'环首短柄，双焰沿刃尖汇合'],
  m5_wpn_starter_halberd_18:['fin',0xff9c4c,.69,10,1,'单侧戟翼'],
  m5_epic_twin_blade_85:['tail',0x93cfff,.24,6,2,'蓝色双流苏'],
  m5_epic_chakra_85:['flare',0xff9361,.58,10,6,'金红火舌沿苦无刃脊展开'],
  m5_epic_halberd_85:['tail',0xe5515e,.74,12,4,'赤缨长穗'],
  epic_wpn_daychord_85:['star',0xffe6a4,.34,4,2,'日弦双点'],
  epic_wpn_tidescript_85:['coil',0x6ae9ff,.38,4,3,'三道细浪'],
  epic_wpn_yang_bludgeon_85:['halo',0xffd29c,.83,15,2,'锤首重环'],
  epic_wpn_grappler_gauntlet_85:['prism',0xffbb8c,.57,8,3,'拳背三枚星晶'],
  epic_wpn_mechanic_autogun_85:['vents',0x9bfff7,.47,5,3,'浅青色三槽'],
  epic_wpn_nen_knuckle_85:['petals',0x9bfbe2,.6,10,5,'掌外五瓣星芒'],
  epic_wpn_brawler_claw_85:['teeth',0xbaff82,.62,7,3,'荧绿毒尖'],
  epic_wpn_spitfire_bowgun_85:['crack',0xffdd84,.46,6,3,'弩翼三道交叉闪线'],
  epic_wpn_summoner_rod_85:['arc',0xa3abff,.8,14,3,'月蚀三弧'],
  epic_wpn_bm_spear_85:['star',0xffcb6e,.65,5,5,caption("五枚星纹星")],
  epic_wpn_witch_broom_85:['beads',0xfa89de,.78,9,4,'瓶坠尾迹'],
  epic_wpn_crusader_cross_85:['halo',0xffeeac,.7,20,2,'双层金色冠环'],
  epic_wpn_avenger_scythe_85:['teeth',0xca69ff,.65,10,3,'反向魔爪'],
  epic_wpn_rogue_dagger_85:['arc',0x99d8fa,.36,9,2,'残月双勾'],
  epic_wpn_lancer_lance_85:['tube',0xffb486,.79,4,2,'橙色双脊'],
  epic_wpn_fighter_tonfa_85:['coil',0x75efc7,.38,6,3,'青绿旋纹'],
  epic_wpn_gunner_musket_85:['vents',0xffcc61,.62,6,5,'五道铜刻'],
  epic_wpn_mage_pole_85:['seal',0xffdb75,.81,8,3,'杖端环箍'],
  epic_wpn_priest_rosary_85:['star',0xebceff,.25,5,4,'四点绕珠'],
};

// Scale the molten seam to the exposed part of each original weapon drawing.
for(const item of newSaviors){
  const [width,anchor]=trainingGrip[item.weaponSubType!];
  const span=width*(1-anchor);
  inlays[item.id]=['crack',0xff9862,span<48?.38:.57,span<48?4:6,span<48?3:5,'赤金裂纹与菱形熔芯'];
}
for(const item of shengyaoWeapons)inlays[item.id]=['star',0xffedb0,.42,7,5,'金翼与白金星芒'];
for(const item of dawnWeapons)inlays[item.id]=['halo',0xffb75d,.52,7,2,'朝日金轮'];
const elementalColors={fire:0xff7950,ice:0x75ddff,light:0xffe384,dark:0xd386ff};
for(const item of elementalEpics)inlays[item.id]=['prism',elementalColors[item.innateElement!],.54,6,3,'三棱晶核'];
const wishEtchings:Ornament[]=['flare','arc','teeth','star','fin','petals','rune','spoke','prism','seal'];
for(const [id,mark] of wishAffixes){
  inlays[id]=[wishEtchings[mark.design%10],elementalColors[mark.element],.47,5+mark.design%3,3+mark.design%4,'心愿武器纹饰'];
}

export function inlay(id:string){return inlays[weaponIdentity(id)];}
export function traceInlay(g:Graphics,id:string,edge:number,tick:number,live:boolean) {
  const mark=inlay(id);
  if(!mark)return;
  const [kind,color,at,radius,n]=mark,phase=tick*.055,hot=live?1:.72;
  const x=at*edge,r=radius*(live?1.18:1),white=0xfff1cf;
  const ray=(a:number,b:number,c:number,d:number,w=1.4,tint=color,alpha=hot)=>{
    g.moveTo(a,b).lineTo(c,d).stroke({width:w,color:tint,alpha});
  };
  const stone=(x:number,y:number,w:number,h:number)=>{
    g.poly([x-w,y,x,y-h,x+w,y,x,y+h]).fill({color:0x302039,alpha:.87}).stroke({color,width:1.1,alpha:hot});
    ray(x-w*.45,y,x+w*.38,y,1.65,white);
  };
  if(id==='relic_quill' && live){
    const x=edge+14,y=Math.sin(phase*3)*13;
    for(let i=0;i<5;i++){
      const u=i/5;
      g.ellipse(edge-18+u*32,y*u+5*Math.sin(Math.PI*u),4,i%2?1.5:3.6)
        .stroke({color,width:1.6});
    }
    g.poly([x-8,y-18,x+9,y-21,x+14,y-12,x+12,y+14,x+5,y+20,x-10,y+15])
      .fill(0x473251).stroke({width:2,color:0xffc149});
    stone(x+2,y,7,14);
    ray(x-7,y-14,x+10,y-15,2.5,white);
  }
  if(kind==='coil'||kind==='crack'){
    let ax=x,ay=0;
    for(let j=1;j<=n*6;j++){
      const t=j/(n*6),bx=x+(edge-x)*t;
      const by=kind==='crack'?(j%6===2?-r:j%6===3?r*.5:0):Math.sin(phase+t*n*6.28)*r;
      if(kind==='crack'||by<0)ray(ax,ay,bx,by,1.7,color,.83);
      if(kind==='coil')ray(ax,-ay,bx,-by,1.15,white,.57);
      ax=bx;ay=by;
    }
    return;
  }
  if(kind==='spoke'||kind==='halo') {
    g.circle(x,0,r).stroke({color:0x34243b,width:3.6,alpha:.84}).stroke({color,width:1.35,alpha:hot});
    if(kind==='spoke')g.circle(x,0,2.2).fill(white);
  }
  for(let i=0;i<n;i++){
    const u=(i+.5)/n,dx=(u-.5)*r*2,t=phase+i*1.45,a=6.283*u+phase*(live?2:1);
    switch(kind){
      case 'arc':
        g.arc(x+i*4,0,r-i*2,-1.7+.13*Math.sin(t),1.8).stroke({color,width:2.3,alpha:hot});
        break;
      case 'spoke':
        ray(x+3*Math.cos(a),3*Math.sin(a),x+r*Math.cos(a),r*Math.sin(a),1.5);
        break;
      case 'halo':
        g.arc(x,0,r*.72,a,a+4/n).stroke({color:white,width:1.65,alpha:hot});break;
      case 'star': {
        const sx=x+(edge*.96-x)*u,sy=Math.sin(i*2.41)*r*.67;
        const d=r*(.38+.27*Math.sin(t));
        ray(sx-d,sy,sx+d,sy);ray(sx,sy-d,sx,sy+d,1.6,white);
        if(i)ray(sx-(edge*.96-x)/n,Math.sin((i-1)*2.41)*r*.67,sx,sy,.85,color,.53);
        break;
      }
      case 'flare': {
        const sx=x+dx*1.9,sy=-r*(1.2+.67*Math.cos(t));
        g.moveTo(sx-5,-2).quadraticCurveTo(sx+2,sy*.6,sx-6,sy).lineTo(sx+3,0).fill({color,alpha:hot});
        ray(sx-1,-3,sx-3,sy*.75,1.4,white);break;
      }
      case 'tube': {
        const h=i===0?-r:r;
        ray(x-edge*.42,h,x,h*.73,1.3,color,.69);
        const k=x-edge*.42*((phase*.41+u)%1);
        ray(k,h,k+4,h,1.8,white);break;
      }
      case 'seal':ray(x+dx*.37,-r,x+dx*.37,r,1.8,i===0?white:color);break;
      case 'teeth':case 'vents': {
        const h=r*(kind==='vents'?1:.8+Math.sin(u*Math.PI)*.66);
        g.poly([x+dx-2,-h,x+dx+2,-h*.87,x+dx+r*.55,kind==='teeth'?1:h*.7,x+dx+1,2])
          .fill({color:0x361e31,alpha:.9}).stroke({color,width:1.3,alpha:hot});break;
      }
      case 'rune':stone(x+dx,0,r*.31,r*(.4+.6*Math.sin(u*Math.PI)));break;
      case 'beads':case 'tail': {
        const sx=x+dx*.95+r*.32*Math.sin(t),sy=r*(.8+.45*Math.cos(t)+u*.65);
        ray(x,0,sx,sy,1.3);
        if(kind==='beads')stone(sx,sy,2.4,3.4);
        else ray(sx,sy,sx-5,sy+3,2.25,white);break;
      }
      case 'prism':stone(x+dx*1.4,(i%2?1:-1)*r*(1+.3*Math.sin(t)),r*.32,r*.62);break;
      case 'petals':case 'fin': {
        const side=i%2?1:-1;
        const bx=kind==='fin'?x+dx:x,ex=kind==='fin'?bx-r*1.35:x+Math.cos(a)*r;
        const ey=kind==='fin'?side*r*(.8+u):Math.sin(a)*r;
        g.moveTo(bx,0).quadraticCurveTo(ex,ey*.33,ex,ey).quadraticCurveTo(bx,ey*.7,bx,0)
          .fill({color,alpha:.42}).stroke({color,width:1.3,alpha:hot});break;
      }
    }
  }
}
