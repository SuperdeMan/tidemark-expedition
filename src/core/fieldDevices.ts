import {advanceRunner,deployRunner,runnerDamage} from './clockworkRunner';
import {clamp,WALKABLE_X_MIN,WALKABLE_X_MAX,WALKABLE_Y_MIN,WALKABLE_Y_MAX,FIXED_DT} from './physics';
import type {Facing,Vec3,CombatEvent} from './types';
import type {ChronicleSetDef} from './progression';
import {chroniclePower} from './skillEquipment';

export interface FieldDevice extends Vec3 {
  id:number;
  kind:'rx78_runner'|'ez8_bomb'|'g_series_drone'|'familiar'|'zone';
  label:string;
  remainingTicks:number;
  fireCooldownTicks:number;
  damageValue:number;
  /** Captured at placement. Later casts and manual detonation do not stack it again. */
  areaScale?:number;
  summonedBy?:string;
  intensity?:number;
  firstPulseAt?:number;
  /** Optional v27 Mechanic G-Series combat form (1=Corona, 2=Rolling Thunder guard AoE + DR, 3=Raptor lock-on rapid). */
  droneForm?: import('./droneForms').DroneForm;
  /** True when projected read-only from V35 SkillPrimitiveRuntime unified fields (never ticked by legacy advanceDevices or drawn twice). */
  projectedFromUnifiedField?: boolean;
}
type Target=Vec3 & {hp:number;invulnTicks:number;agnesEyeOpen?:boolean;spinDeflectActive?:boolean;
  reflectMode?:string|null;matekaShieldActive?:boolean;matekaBreakTicks?:number};
const canHit=(e:Target)=>e.hp>0&&e.invulnTicks<=0&&e.z<=135&&!e.agnesEyeOpen&&!e.spinDeflectActive&&
  e.reflectMode!=='magical'&&(!e.matekaShieldActive||(e.matekaBreakTicks??0)>0);
const fieldActions=new Set(['mechanic_a','mechanic_s','mechanic_d','mechanic_f','summoner_s','summoner_q','summoner_f','summoner_w']);
export const deviceOnly=(id:string)=>id==='mechanic_s'||id==='mechanic_d'||id==='mechanic_f';
export const isFieldAction=(id:string)=>fieldActions.has(id)||id==='summoner_g'||!!familiars[id]||!!zones[id];
const armed=(bot:FieldDevice)=>bot.kind==='ez8_bomb'||bot.kind==='rx78_runner';
export const canDetonate=(list:FieldDevice[])=>list.some(armed);
const familiars:Record<string,[string,number,number]>={
  summoner_d:['赤绒',106,37],summoner_h:['火焰赫瑞克',166,41],summoner_e:['砾角',132,52],
  summoner_r:['契约守卫',180,34],summoner_t:['逆月使者',220,32],
  exorcist_f:['白虎',208,48],exorcist_g:['玄武',114,44],
  summoner_s:['铜盔',92,42],summoner_q:['琉莎',224,54],summoner_f:['戍卫',112,48],summoner_w:['曜灵王',242,36]
};
// radius, cycle and lifetime in simulation ticks. Recasting replaces the field.
const zones:Record<string,[string,number,number,number]>={
  el_ice_wall:['霜环',135,38,190],el_black_hole:['星核',161,26,176],
  soul_bender_d:['冰阵',151,35,215],soul_bender_g:['四阵',146,49,255],soul_bender_w:['冥炎',123,32,224],
  alt_violetmist:['瘟疫阵',129,31,170],spitfire_h:['燃烧区',117,25,159],alt_duskfall:['冥魂印',94,47,146],
  witch_w:['反重力场',146,35,184],witch_e:['电鳗阵',133,27,171],mechanic_h:['空投',193,28,143],
  mechanic_w:['机库封锁',196,29,235],mechanic_e:['火力塔',235,26,215],mechanic_q:['风暴',202,32,267],
  asura_w:['悬印珠',103,23,109],dk_w:['明王阵',132,28,142],
  kun_e:['日环',140,32,171],kun_q:['油炎',115,29,151],sm_q:['雷鸣',110,32,140],
};
export const zoneRange=(b:FieldDevice)=>(zones[b.summonedBy!]?.[1]??0)*(b.areaScale??1);

export function placeDevice(list:FieldDevice[],skill:string,ids:number|[number,number],p:Vec3&{facing:Facing},power:number,tick:number,events:CombatEvent[],form?:string,rate=1,walkXMax=WALKABLE_X_MAX,set?:ChronicleSetDef,weaponRules?:number){
  // V36 (WS-2 / WS-0 #2,#3): Legacy fieldDevices active runner pool is retired under weaponRules >= 36.
  if(weaponRules!==undefined && weaponRules>=36)return;
  if(form==='drop_focus')return;
  power*=rate;
  if(skill==='summoner_g'){
    for(const b of list)if(b.kind==='familiar'){b.intensity=300;b.fireCooldownTicks=Math.min(5,b.fireCooldownTicks);}
    return;
  }
  if(skill==='mechanic_d'){
    for(const b of list)if(armed(b) && b.fireCooldownTicks>=0){
      b.fireCooldownTicks=-1;
      b.damageValue=Math.round(b.damageValue*rate);
    }
    return;
  }
  if(!isFieldAction(skill))return;
  if(set)power*=1+chroniclePower(set,{id:skill});
  const id=typeof ids==='number'?ids:ids[0];
  const deploy=(bot:FieldDevice)=>{
    bot.summonedBy=skill;
    if(set)bot.areaScale=set.rangeMult;
    list.push(bot);
    events.push({tick,type:'runner_deployed',skillId:skill,x:bot.x,y:bot.y,z:bot.z});
  };
  if(skill==='mechanic_a' && Array.isArray(ids)){
    // OV03 splits one cast between two runners, including an assistant cast.
    const budget=Math.max(2,Math.round(power)),half=Math.floor(budget/2);
    const a=deployRunner(id,{...p,y:clamp(p.y-14,WALKABLE_Y_MIN+10,WALKABLE_Y_MAX-10)},half,7,walkXMax);
    const b=deployRunner(ids[1],{...p,x:clamp(p.x+p.facing*18,WALKABLE_X_MIN+10,walkXMax-10),
      y:clamp(p.y+14,WALKABLE_Y_MIN+10,WALKABLE_Y_MAX-10)},budget-half,7,walkXMax);
    if(set)b.damageValue=runnerDamage(power)-a.damageValue;
    deploy(a);deploy(b);
    return;
  }
  const drone=skill==='mechanic_f',familiar=familiars[skill],area=zones[skill];
  if(drone||familiar||area){
    const prev=list.findIndex(b=>b.summonedBy===skill);
    if(prev!==-1)list.splice(prev,1);
  }
  const bot:FieldDevice=area?{
    id,kind:'zone',label:area[0],x:clamp(p.x+p.facing*97,WALKABLE_X_MIN+10,walkXMax-10),
    y:p.y,z:0,remainingTicks:area[3],fireCooldownTicks:area[2],damageValue:Math.round(power*.16),
  }:skill==='mechanic_a'?deployRunner(id,p,power,7,walkXMax):{
    id,kind:drone?'g_series_drone':familiar?'familiar':'ez8_bomb',
    label:drone?'浮游炮台':familiar?.[0]??'火种机 爆破者',
    x:clamp(p.x+p.facing*(familiar?32:60),WALKABLE_X_MIN+20,walkXMax-20),y:p.y,z:drone?78:0,
    remainingTicks:drone?420:familiar?600:240,fireCooldownTicks:drone?22:familiar?25:70,
    damageValue:Math.round(power*(drone?.65:familiar?.32:1.65)),
  };
  if(form==='drop_cover') {bot.remainingTicks=240;bot.label='巡航压制';}
  if(drone)bot.firstPulseAt=tick;
  deploy(bot);
}

/** Both engines own their damage and defeat notifications. Selection, life,
 * travel, and the single removal of a spent device are identical. */
export function advanceDevices<T extends Target>(list:FieldDevice[],targets:T[],p:Vec3,tick:number,
    events:CombatEvent[],deal:(victim:T,amount:number,label:string)=>void,confirmDrone:(cast:number)=>void,improved=false,walkXMax=WALKABLE_X_MAX,viewport?:{left:number;right:number},weaponRules?:number){
  // V36 (WS-2 / WS-0 #2,#3): Legacy fieldDevices stepping is strictly disabled under weaponRules >= 36.
  if(weaponRules!==undefined && weaponRules>=36)return;
  const inView=(x:number)=>!viewport||(x>=viewport.left&&x<=viewport.right);
  for(let i=list.length-1;i>=0;i--){
    const bot=list[i];
    const boosted=improved&&bot.summonedBy?.startsWith('mechanic_');
    const amount=boosted?Math.round(bot.damageValue*1.32):bot.damageValue;
    if(bot.intensity)bot.intensity--;
    if(--bot.remainingTicks<=0){list.splice(i,1);continue;}
    const distance=(e:Vec3)=>Math.hypot(bot.x-e.x,bot.y-e.y);
    if(bot.kind==='zone'){
      const radius=zoneRange(bot),period=zones[bot.summonedBy!][2];
      if(--bot.fireCooldownTicks<=0){
        if(!inView(bot.x)){bot.fireCooldownTicks=1;continue;}
        bot.fireCooldownTicks=period;
        for(const e of [...targets])if(canHit(e)&&Math.hypot(e.x-bot.x,1.8*(e.y-bot.y))<=radius){
          deal(e,amount,bot.label);
          events.push({type:'runner_burst',tick,skillId:bot.summonedBy,x:e.x,y:e.y,z:e.z+28,
            castOrigin:{x:bot.x,y:bot.y,z:4},value:amount});
        }
      }
      continue;
    }
    let target:T|undefined;
    for(const e of targets)if(canHit(e)&&(!target||distance(e)<distance(target)))target=e;
    if(bot.kind==='familiar'||bot.kind==='g_series_drone'){
      const familiar=bot.kind==='familiar'?familiars[bot.summonedBy!]:undefined;
      const droneForm=bot.kind==='g_series_drone'?(bot.droneForm??1):1;
      const reach=(familiar?.[1]??(droneForm===2?185:droneForm===3?540:460))*(bot.areaScale??1);
      if(familiar){
        const dest=target??p,dist=distance(dest);
        if(dist>(target?reach*.72:55)){
          const rate=Math.min(1,225*FIXED_DT/dist);
          bot.x+=(dest.x-bot.x)*rate;bot.y+=(dest.y-bot.y)*rate;
        }
      }else if(droneForm===2){
        // G-2 Rolling Thunder: tight protective orbit around player + close-range AoE shockwave
        bot.x=p.x+Math.cos(tick*.14+bot.id*1.4)*42;
        bot.y=p.y+Math.sin(tick*.14+bot.id*1.4)*18;
      }else if(droneForm===3){
        // G-3 Raptor: locks onto nearest target and tracks directly overhead
        if(target){
          bot.x=target.x;
          bot.y=target.y;
          bot.z=target.z+64;
        }else{
          bot.x=p.x+Math.cos(tick*.11+bot.id*1.4)*54;
          bot.y=p.y+Math.sin(tick*.11+bot.id*1.4)*22;
        }
      }else{
        bot.x=p.x+Math.cos(tick*.08+bot.id*1.4)*68;
        bot.y=p.y+Math.sin(tick*.08+bot.id*1.4)*26;
      }
      if(bot.kind==='g_series_drone'&&droneForm===2){
        const inRing=targets.filter(e=>canHit(e)&&Math.hypot(e.x-p.x,e.y-p.y)<=reach);
        if(--bot.fireCooldownTicks<=0&&inRing.length>0){
          bot.fireCooldownTicks=Math.round(30*(boosted?.78:1));
          const first=bot.firstPulseAt;
          if(first!==undefined){
            confirmDrone(first);
            bot.firstPulseAt=undefined;
          }
          const shockDmg=Math.max(1,Math.round(amount*.78));
          for(const foe of inRing){
            deal(foe,shockDmg,bot.label);
            events.push({type:'runner_burst',skillId:bot.summonedBy,tick,x:foe.x,y:foe.y,z:foe.z+45,
              contact:first===undefined?undefined:{x:foe.x,y:foe.y,z:foe.z+45},
              castOrigin:{x:bot.x,y:bot.y,z:bot.z+24},value:shockDmg});
          }
        }
        continue;
      }
      if(--bot.fireCooldownTicks<=0&&target&&distance(target)<=reach){
        if(!inView(bot.x)){bot.fireCooldownTicks=1;continue;}
        const baseCd=familiar?.[2]??(droneForm===3?14:24);
        bot.fireCooldownTicks=Math.round(baseCd*((bot.intensity??0)>0?.6:boosted?.78:1));
        const first=bot.firstPulseAt;
        if(first!==undefined){
          confirmDrone(first);
          bot.firstPulseAt=undefined;
        }
        const shotDmg=bot.kind==='g_series_drone'&&droneForm===3?Math.max(1,Math.round(amount*.62)):amount;
        deal(target,shotDmg,bot.label);
        events.push({type:'runner_burst',skillId:bot.summonedBy,tick,x:target.x,y:target.y,z:target.z+45,
          contact:first===undefined?undefined:{x:target.x,y:target.y,z:target.z+45},
          castOrigin:{x:bot.x,y:bot.y,z:bot.z+24},value:shotDmg});
      }
      continue;
    }
    const manual=bot.fireCooldownTicks<0;
    if(!manual && (bot.kind==='ez8_bomb'?--bot.fireCooldownTicks>0:!target||!advanceRunner(bot,target,true,boosted?1.4:1,walkXMax)))continue;
    const radius=(bot.kind==='ez8_bomb'?185:135)*(bot.areaScale??1);
    let sum=0;
    for(const e of [...targets])if(canHit(e)&&distance(e)<=radius){
      deal(e,amount,manual?'引爆指令':bot.label);sum+=amount;
    }
    events.push({type:'runner_burst',skillId:manual?'mechanic_d':bot.summonedBy,tick,x:bot.x,y:bot.y,z:12,value:sum,areaScale:bot.areaScale});
    list.splice(i,1);
  }
}
