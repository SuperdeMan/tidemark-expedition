import type { Graphics } from 'pixi.js';
import { relicById, type Emblem } from '@core/relics';
import { weaponIdentity } from '@core/weaponIdentity';
import type { Brush } from './worldLooks';

export const impactBrush:Record<Emblem,Brush>={
  solar:'nova',facet:'shards',thorn:'cross',tide:'storm',volt:'lightning',ring:'guard',
  petal:'summon',shadow:'brand',star:'meteor',frost:'shards',wing:'slash',ember:'pillar',
};
const signatures:Record<string,readonly [Emblem,number]>={
  m2_epic_elenoire_50:['shadow',0xa7e4ff],m2_wpn_terranite_zanbato_55:['facet',0x54edbd],
  m2_wpn_meteor_katana_50:['ember',0xff8b4c],m3_epic_balmung_85:['volt',0x81edff],
  m2_wpn_twin_dragon_50:['wing',0xc285ff],m2_epic_apophis_55:['thorn',0xe16bdc],
  unique_wpn_glacier_55:['frost',0x91dcff],epic_wpn_yang_bludgeon_85:['ring',0xffde8c],
  m3_epic_great_elenoire_85:['tide',0x99b6fe],
};

// Decorate the prop in grip coordinates. Contact sparks are produced by the combat event only.
export function decorateRelic(g:Graphics,id:string,tip:number,tick:number,active:boolean) {
  const key=weaponIdentity(id),item=relicById.get(key);
  const design=signatures[key];
  if(!design&&!item)return;
  const emblem=item?.emblem??design[0],color=item?.tint??design[1];
  const phase=tick*.078;
  const r=active?6:3.5;
  const dot=(x:number,y:number,size:number)=>{
    g.poly([x-size,y,x,y-size*1.65,x+size,y,x,y+size*1.65]).fill({color,alpha:.84});
    g.circle(x,y,size*.49).fill({color:0xfffaeb,alpha:.94});
  };
  switch(emblem){
    case 'shadow':
      if(key==='m2_epic_elenoire_50'){
        // The alpha-faded blade now occupies its full frame in both modes.
        const end=tip;
        for(const sign of [-1,1]){
          const a=(tick%46)/46;
          const x=tip*.24+a*(end-tip*.24-13);
          g.moveTo(x,sign*2).lineTo(x+13,sign*1.4).stroke({color,width:1.6,alpha:Math.sin(a*Math.PI)*.74});
          if(active)g.moveTo(9,sign*3).lineTo(end,0).stroke({width:1.2,color,alpha:.94});
        }
      }else for(let i=0;i<3;i++)dot(tip*.75+Math.cos(phase+i*2)*11,Math.sin(phase+i*2)*9,1.7);
      break;
    case 'volt':
      for(const sign of [-1,1])g.moveTo(12,0).lineTo(tip*.38,sign*5).lineTo(tip*.48,sign*2)
        .lineTo(tip*.66,sign*(4+Math.cos(phase*2)*2)).lineTo(tip,0).stroke({width:active?2:1,color,alpha:.73});
      break;
    case 'ring':
    case 'solar':
      g.circle(13,0,r+6).stroke({color,width:1.3,alpha:.74});
      for(let i=0;i<6;i++)dot(13+Math.cos(i*Math.PI/3+phase)*(r+6),Math.sin(i*Math.PI/3+phase)*(r+6),emblem==='solar'?2:1);
      break;
    case 'ember':
    case 'petal':
    case 'tide':
      for(let i=0;i<5;i++) {
        const u=(i*.2+tick/46)%1,x=tip*(.32+u*.67);
        const y=(emblem==='ember'?-1:i%2?1:-1)*(2+9*u);
        if(emblem==='petal')dot(x,y,2);
        else g.moveTo(x-12,y*.46).quadraticCurveTo(x-6,y+Math.sin(phase+i)*4,x,y)
          .stroke({width:1+u,color,alpha:.94*(1-u)});
      }
      break;
    case 'wing':
    case 'thorn':
      for(const side of [-1,1])for(let i=0;i<3;i++){
        const base=tip*(.33+i*.15),h=side*(4+Math.cos(phase)*2+7-i*2);
        g.poly([base,0,base+(emblem==='thorn'?6:-12),h,base+6,0]).fill({color,alpha:.71});
      }
      break;
    case 'star':
    case 'frost':
    case 'facet':
      for(let i=0;i<(emblem==='star'?7:3);i++) {
        const x=tip*(.29+i*(emblem==='star'?.098:.26));
        const offset=emblem==='frost'?Math.sin(phase+i*2)*9:0;
        dot(x,offset,1.8+Math.sin(phase+i)*.8);
      }
      break;
  }
}
