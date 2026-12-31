import type { DungeonEnemyInstance as Enemy, DungeonPlayerState as Player } from './dungeonRun';
import type { SkillDefinition, SkillHitEvent } from './types';
import {captainOrder,orderTip} from './campaignCaptains';
import { isSidearmShot } from './handCombat';
import { clamp, WALKABLE_X_MIN, WALKABLE_X_MAX } from './physics';

const projectileSkills = new Set([
  'rg_basic_shot','rg_headshot','rg_barbecue_launch','rg_wild_shot','rg_moving_shot','rg_multi_headshot',
  'rg_double_gunhawk','rg_awakening_scud_genocide','rg_awakening2_seventh_flow','rng_true_awakening',
  'el_basic_missile','el_lantern_firebomb','el_void','el_halloween_buster',
  'launcher_x','launcher_a','launcher_s','launcher_e','launcher_h','launcher_q','launcher_w',
  'mechanic_x','nen_master_a','asura_w','spitfire_x','spitfire_q','spitfire_a','spitfire_h',
]);

export function isReflectedProjectile(skill:SkillDefinition,hit:SkillHitEvent) {
  return !skill.isGrab && (isSidearmShot(hit.vfxType) || projectileSkills.has(skill.id));
}

export type DuelStyle='pressure'|'distance'|'reversal';
export const opponentRoles = ['pressure','reversal','distance','pressure','distance','reversal','pressure','reversal','distance','pressure'] as const;
export const duelStyleLabels:Record<DuelStyle,string>={
  pressure:'近身追击 · 注意第二拍', distance:'远程控线 · 纵向切入', reversal:'反击架势 · 诱导后绕背',
};

const setZone=(enemy:Enemy,label:string,halfW:number,halfY:number,height:number,
  offset:number,duration:number,ring=false) => {
  Object.assign(enemy,{aiMoveLabel:label,aiMoveShape:ring?'ring':'rect',aiMoveIcon:height<=22?'shockwave':'slash',
    aiMoveHalfW:halfW,aiMoveHalfY:halfY,aiMoveOffsetX:offset,aiMoveZMax:height,telegraphTicks:duration});
};

// Each tier advertises the same pattern that will be used in the arena.
// On the tower, rotate the order every ten floors. Landmark fights keep their own logic.
const duelPlans=[
  {id:'pair',title:'二拍追身',hint:'先跳低扫，再纵向让开第二拍',recovery:40},
  {id:'brace',title:'架势反击',hint:'绕过正面，收招时反击',recovery:54},
  {id:'lane',title:'远线封锁',hint:'避开直线，贴近侧翼',recovery:38},
  {id:'stomp',title:'追印',hint:'第一拍后离开脚下的落点',recovery:49},
  {id:'mark',title:'落点追踪',hint:'等圆圈定住再走出边界',recovery:43},
  {id:'rise',title:'地鸣',hint:'低波要跳，立击要侧移',recovery:58},
  {id:'triple',title:'三步抢攻',hint:'横移避开前两次，最后一拍起跳',recovery:63},
  {id:'read',title:'应变反手',hint:'贴身时出低扫，拉开时锁定落点',recovery:48},
  {id:'cross',title:'交错防线',hint:'远处低波压线，贴近后离开前方',recovery:45},
] as const;
export type DuelPlan=typeof duelPlans[number];
export function duelPlanFor(stage:number,tower=false):DuelPlan | undefined {
  if(stage<1 || stage%10===0)return undefined;
  const offset=tower?Math.floor(stage/10)*4:0;
  return duelPlans[(stage%10-1+offset)%duelPlans.length];
}
export function planRole(plan:DuelPlan) {return opponentRoles[duelPlans.indexOf(plan)];}
export function planDescription(plan:DuelPlan | undefined,defaultLabel:string) {
  return plan ? plan.title+' · '+plan.hint : defaultLabel;
}

function duelWindup(e:Enemy,p:Player,beat:number,turn:number,style:DuelPlan){
  e.dashOrigin=undefined;e.dashEnd=undefined;
  const chain=(count:number)=>{e.chainBeat=beat;e.followups=count;};
  const mark=(label:string,time:number,width:number,depth:number)=>{
    setZone(e,label,width,depth,125,0,time,true);
    e.lockPoint={x:p.x,y:p.y};
  };
  const close=Math.abs(e.x-p.x)<125;
  switch(style.id){
    case 'pair':
      chain(2);
      setZone(e,beat===1?'二拍 · 起跳':'追身 · 侧移',86,39,beat===1?18:110,68,beat===1?39:36);
      break;
    case 'brace':
      if(turn%3===0)setZone(e,'架势横扫 · 起跳',136,60,18,55,48);
      else setZone(e,'反击架势 · 绕背',110,56,123,72,52);
      break;
    case 'lane':
      setZone(e,'长线封锁 · 侧移',224,turn%2?32:46,126,190,turn%2?46:54);
      break;
    case 'stomp':
      chain(2);
      if(beat===1)setZone(e,'逼近 · 纵向移动',108,46,110,72,40);
      else mark('追印已定 · 离开落点',50,92,54);
      break;
    case 'mark':
      if(turn%3===0)setZone(e,'回身扫线 · 侧移',210,42,116,178,45);
      else mark('落点已定 · 移出圆圈',53,103,61);
      break;
    case 'rise':
      if(turn%2)setZone(e,'地鸣 · 起跳',192,96,18,0,54,true);
      else setZone(e,'回击 · 侧移',105,36,134,100,39);
      break;
    case 'triple':
      chain(3);
      if(beat===3)setZone(e,'三拍落地 · 起跳',158,82,18,0,49,true);
      else setZone(e,beat===1?'抢攻一拍 · 侧移':'抢攻二拍 · 绕后',96,36,122,86,beat===1?44:36);
      break;
    case 'read':
      if(close)setZone(e,'反手低扫 · 跳起',142,72,18,32,42);
      else mark('反手追印 · 离开落点',52,82,54);
      break;
    case 'cross':
      if(close)setZone(e,'近身压线 · 绕背',104,57,121,96,46);
      else setZone(e,'低波压线 · 起跳',261,65,18,208,50);
      break;
  }
}

/** Called once per attack. The same committed geometry drives previews and hit tests. */
export function planEncounter(e:Enemy,p:Player,beat:number,grandine=false,walkXMax=WALKABLE_X_MAX,worldWidth=1280) {
  e.attackNumber=(e.attackNumber??0)+1;
  const turn=e.attackNumber;
  e.telegraphTicks=undefined;
  e.lockPoint=undefined;
  e.followups=undefined;
  const low=e.hp/e.maxHp;
  const order=captainOrder(e.def.id,turn,low<.45);
  if(order){
    const time=low<.45?44:55;
    if(beat>1){
      // Both parts of the counter are a single turn in the captain's rotation.
      e.attackNumber=turn-1;
      setZone(e,'反击第二段 · 起跳',177,91,18,0,36,true);
    }else switch(order){
      case 'mark':
        setZone(e,orderTip(order),124,61,150,0,time,true);
        e.lockPoint={x:p.x,y:p.y};
        break;
      case 'volley':setZone(e,orderTip(order),315,34,128,280,time);break;
      case 'charge':
        e.dashOrigin=e.x;
        e.dashEnd=clamp(e.x+e.facing*485,WALKABLE_X_MIN,walkXMax);
        setZone(e,orderTip(order),247,42,115,230,time);e.aiMoveIcon='spear';break;
      case 'sweep':setZone(e,orderTip(order),342,126,18,0,time,true);break;
      case 'cross':setZone(e,orderTip(order),143,128,145,126,time);break;
      case 'burst':setZone(e,orderTip(order),173,91,128,0,time+8,true);break;
      case 'rebound':
        e.chainBeat=1;e.followups=2;
        setZone(e,'反击第一段 · 侧移',136,48,115,108,time);break;
    }
    return;
  }
  if(grandine && e.def.id==='boss_ferman_grandine') {
    e.chainBeat=undefined;
    e.overloadHits=undefined;
    // The breaker does not replace either normal counterplay route.
    const heated=low<=.5;
    if((turn-1)%3===0){
      e.overloadHits=0;
      setZone(e, '过载 · 命中两次或离开横线',460,heated?74:55,130,0,heated?64:78);
      e.lockPoint={x:e.x,y:p.y};
    }else if(turn%3===2){
      setZone(e,'电弧扫地 · 起跳',415,172,18,0,heated?40:48,true);
    }else{
      setZone(e,'电荷锁定 · 离开落点',heated?132:100,62,140,0,heated?44:53,true);
      e.lockPoint={x:p.x,y:p.y};
    }
    return;
  }
  if(e.duelPlan){duelWindup(e,p,beat,turn,e.duelPlan);return;}
  if(e.duelStyle) {
    const mix=(turn+(e.duelSequence??0))%3;
    if (e.duelStyle==='distance') {
      setZone(e,mix===0?'侧移避开交叉线':'长线封锁 · 靠近侧翼',224,32+mix*5,126,190,44+mix*4);
      if (mix===0) e.lockPoint={x:p.x,y:p.y};
    } else if(e.duelStyle==='reversal'){
      setZone(e,mix===0?'低扫 · 跳起':'反击架势 · 退到身后',mix===0?143:88,52,mix===0?18:120,65,48);
    } else {
      e.chainBeat=beat;
      e.followups=2;
      setZone(e,beat===1?'贴身压制 · 第一拍':'追身 · 第二拍',86,39,beat===1?18:110,68,beat===1?39:36);
    }
    return;
  }
  switch(e.def.id) {
    case 'boss_flame_binoche':
      if(e.flameShieldActive) {
        setZone(e,'火盾蓄势 · 破招打断',108,65,150,0,72,true);
        e.lockPoint={x:p.x,y:p.y};
      } else if(turn%2===0) {
        setZone(e,'火印已锁定 · 离开圆圈',80,52,135,0,50,true);
        e.lockPoint={x:p.x,y:p.y};
      }
      break;
    case 'boss_ghoul_guis':
      if (turn%2===1) setZone(e,'封足寒雾 · 纵向移动',130,46,99,90,50);
      else setZone(e,'冻土低波 · 起跳',190,69,18,0,45,true);
      break;
    case 'boss_sieghart':
      if(low<.4 || turn%2===0) {
        setZone(e,'电印锁定 · 移出落点',86,48,125,0,50,true);
        e.lockPoint={x:p.x,y:p.y};
      } else setZone(e,'横贯光束 · 纵向移动',320,36,120,238,44);
      break;
    case 'boss_lotus_apostle':
      if(low<.3) setZone(e,'低潮涌动 · 起跳',470,184,18,0,58,true);
      break;
    case 'boss_shadow_kage':
      e.x=clamp(e.x,Math.max(WALKABLE_X_MIN,e.def.hurtboxHalfW),Math.min(walkXMax,worldWidth-e.def.hurtboxHalfW));
      e.telegraphTicks=52;
      break;
    case 'boss_skasa_dragon':
      if (low<=.55) setZone(e,'寒风深吸 · 退至龙背或离开直线',290,83,124,244,90);
      break;
    case 'boss_mecha_tau':
      if(turn%2===0) setZone(e,'热浪 · 离开正面',177,49,125,133,54);
      break;
    case 'boss_nugol':
      if(e.spinDeflectActive) setZone(e,'旋转反弹投射物 · 近身破招',167,54,112,0,46,true);
      else if(turn%2===0) {
        setZone(e,'沙涡将至 · 移出落点',102,59,114,0,54,true);
        e.lockPoint={x:p.x,y:p.y};
      }
      break;
    case 'boss_delezie_phantom':
      setZone(e,'逆风突袭 · 抢占上风位',172,42,105,94,46);
      break;
    case 'boss_mateka_volcano':
      if (e.phase2Triggered) {
        if (turn%2) setZone(e,'散落焰痕 · 纵向离开',225,48,124,173,45);
        else setZone(e,'贴地火环 · 起跳',310,142,19,0,48,true);
      }
      break;
    case 'boss_soldoros_f100':
      switch(e.soldorosStanceIndex??0) {
        case 0: setZone(e,'霜弧 · 离开横线',185,42,110,145,48);break;
        case 1: setZone(e,'快切 · 退到身后',107,44,111,76,34);break;
        case 2: setZone(e,'压地斩 · 起跳',262,88,20,0,54,true);break;
        case 3: setZone(e,'重压 · 纵向移动',188,60,123,118,62);break;
        case 4: setZone(e,'光路 · 贴背反击',216,36,135,190,38);break;
      }
  }
}

export function bossTip(e:Enemy,wind:1|-1) {
  if (e.aiState==='windup') return e.aiMoveLabel;
  const order=captainOrder(e.def.id,(e.attackNumber??0)+1,e.hp/e.maxHp<.45);
  if(order)return orderTip(order);
  if (e.duelPlan) return e.aiState==='recover' && (!e.chainBeat || e.chainBeat>=(e.followups??3)) ? '收招空窗 · 反击' : e.duelPlan.hint;
  switch(e.def.id) {
    case 'boss_flame_binoche': return e.flameShieldActive ? '火盾 · 等待蓄势打断' : '留意脚下火印';
    case 'boss_ghoul_guis': return '避开寒雾，被困时交替按左右挣脱';
    case 'boss_sieghart': return '横线侧移，电印离圈';
    case 'boss_lotus_apostle': return e.exposedHeadTicks ? '弱点暴露 '+(e.exposedHeadTicks/60).toFixed(1)+' 秒' : e.phase2Triggered ? '留心贴地潮汐' : '先断触手，创造破绽';
    case 'boss_shadow_kage': return e.aiState==='recover'?'收刀空窗 · 反击':'现身后立即纵向移动';
    case 'boss_headless_knight': return '抓取破招可打断后续冲锋';
    case 'boss_skasa_dragon': return '拍地可跳，龙息要绕到背后';
    case 'boss_mecha_tau': return '优先击破带倒计时的维修工';
    case 'boss_nugol': return e.spinDeflectActive?'反射投射物 · 改用近身破招':'离开沙涡，等旋转结束';
    case 'boss_borodin': return '三连震地 · 每次落锤前分别起跳';
    case 'boss_delezie_phantom': return wind===1?'风向 → · 在敌人左侧抢攻':'风向 ← · 在敌人右侧抢攻';
    case 'boss_mateka_volcano': return e.phase2Triggered?'光束侧移，火环起跳':'等白光再攻击，同次白光只能触发一次';
    default: return e.duelStyle ? duelStyleLabels[e.duelStyle] : '';
  }
}
