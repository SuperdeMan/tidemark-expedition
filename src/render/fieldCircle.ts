import {zoneRange,type FieldDevice} from '@core/fieldDevices';
import type {Graphics} from 'pixi.js';

export function fieldCircle(g:Graphics,bot:FieldDevice,tick:number){
  const {x,y,summonedBy:id='',remainingTicks}=bot;
  const radius=zoneRange(bot),depth=radius/1.8;
  const color=id.startsWith('mechanic')?0x65e7da:id.startsWith('kun')||id==='spitfire_h'?0xff9f45:
    id.startsWith('soul')||id.includes('violet')?0xb488ff:0x91d6ff;
  const alpha=Math.min(1,remainingTicks/27);
  const pulse=Math.max(0,1-bot.fireCooldownTicks/12);
  g.ellipse(x,y,radius,depth).fill({color,alpha:.075*alpha})
    .stroke({color,width:1.6,alpha:.7*alpha});
  const scale=.8+.2*pulse;
  g.ellipse(x,y,radius*scale,depth*scale).stroke({color:0xffedcd,width:1.2,alpha:(.21+.46*pulse)*alpha});
  for(let i=0;i<8;i++){
    const a=tick*.018+i*Math.PI/4,cx=x+Math.cos(a)*radius,cy=y+Math.sin(a)*depth;
    g.poly([cx-3,cy,cx,cy-7,cx+3,cy,cx,cy+3]).fill({color,alpha:.9*alpha});
  }
}
