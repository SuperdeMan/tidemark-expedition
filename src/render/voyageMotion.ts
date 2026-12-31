import type {VoyageId} from '@core/voyages';
import type {PoseState} from './lorienDuelist';

type Style='draw'|'blade'|'hand'|'focus'|'throw'|'signal'|'brace'|'long'|'bow';
// Each line describes a distinct cadence and gesture in the actor's own 12 cels.
// Guard, start, anticipation, first contact, alternate contact, close, return.
// A large weight shift belongs to the drawing, never to a stretched texture.
type Track=readonly [number,number,number,number,number,number,number];
interface Profile { idea:string; style:Style; stride:number; turn:number; brace:number; rests:number; poses:Track }
function motion(idea:string,style:Style,stride:number,turn:number,brace:number,rests:number,poses:Track):Profile{
  return {idea,style,stride,turn,brace,rests,poses};
}
export const voyageMotions:Record<VoyageId,Profile>={
  ink_walker: motion('压低身形，掠步横切后反提','draw',6,.37,.12,-.25,[0,7,2,3,11,10,8]),
  glass_warden: motion('侧身立腕，短进突刺，撤步护胸','blade',7,.51,.05,-.92,[0,8,2,3,8,4,2]),
  red_ferry: motion('转肩扬袖，反向挑起再俯斩','blade',5,.29,.14,-.41,[0,2,4,11,10,3,1]),
  lime_fang: motion('伏身探爪，低扫接上撩','hand',7,.42,.17,.09,[2,7,1,11,3,4,2]),
  sun_palm: motion('合掌起势，前推后翻掌向天','hand',8,.57,.04,-.38,[0,2,8,3,4,10,8]),
  rope_tide: motion('沉腰抱身，拉回再向下摔落','hand',8,.47,.15,-.18,[2,7,8,3,9,11,7]),
  blue_runner: motion('拳架小跳，切入连击后收肘','hand',4,.25,.13,-.63,[0,1,2,3,8,10,0]),
  clock_rivet: motion('单腕校准，前指并短促回收','signal',7,.47,.07,-.13,[0,2,8,3,8,3,5]),
  rose_turn: motion('跨步转身，举臂回旋接后仰','signal',5,.32,.16,-.42,[0,1,9,3,4,10,2]),
  bell_keeper: motion('双手稳托，压肩承受反冲','brace',9,.62,.13,-.24,[0,7,2,8,3,8,5]),
  tide_engineer: motion('收拢指尖，前伸双手调动装置','signal',7,.52,.06,-.21,[0,2,4,8,3,10,2]),
  flag_scout: motion('下蹲蓄势，越肩投掷，俯身收手','throw',5,.45,.13,-.33,[0,7,2,4,3,11,1]),
  wing_commander: motion('挺身举令，水平前指再高举','signal',7,.49,.04,-.28,[0,4,2,3,8,10,0]),
  shell_saint: motion('合掌祈念，展开双臂升起光环','focus',9,.58,.04,-1.29,[0,7,8,4,9,10,0]),
  scarlet_judge: motion('肩后蓄重，砸地再提起','long',10,.68,.17,-1.23,[0,9,4,11,8,3,7]),
  rain_scribe: motion('低位画符，引至头顶再点落','focus',8,.43,.08,-.94,[0,11,2,10,8,11,2]),
  sable_mask: motion('展臂引弧，回身长扫','blade',6,.49,.16,-1.07,[0,8,9,3,11,4,1]),
  glass_boxer: motion('垫步蓄拳，连续短打再砸落','hand',5,.27,.11,-.74,[0,1,2,8,3,11,2]),
  prism_sail: motion('抬杖聚光，定腕折射','focus',8,.56,.06,-1.28,[0,2,4,8,3,10,8]),
  rime_sail: motion('平举凝冰，落掌封地再起身','focus',9,.65,.07,-.87,[0,8,10,3,8,11,7]),
  wine_doctor: motion('贴地急进，握杆疾刺再旋身','long',6,.35,.11,-.66,[0,1,2,3,8,10,11]),
  rift_surveyor: motion('反身拉开裂隙，低姿折返','focus',7,.54,.12,-.81,[0,9,2,8,11,4,7]),
  gale_sail: motion('长步撑杆，腾起接旋扫','long',5,.39,.13,-.52,[0,1,6,3,4,11,1]),
  violet_thread: motion('提腕牵线，再双手放开','focus',8,.54,.05,-1.09,[0,2,10,8,4,3,9]),
  dusk_scepter: motion('持杖后仰，展开披风压下','focus',9,.63,.08,-.88,[0,8,9,10,4,11,8]),
  silent_keel: motion('贴身滑步，低位突进后抽身','draw',4,.25,.19,-.17,[2,7,1,3,11,8,1]),
  echo_pact: motion('横腕应和，交替举手唤回','blade',6,.4,.08,-.52,[0,2,9,8,4,3,10]),
  moon_shield: motion('前臂架挡，压肩踏地反冲','brace',10,.66,.1,-.98,[0,8,7,3,8,11,2]),
  coral_wing: motion('后撤半步，起跳斜砸再展臂','long',8,.53,.18,-1.02,[0,2,6,11,3,10,9]),
  letter_runner: motion('掠步出鞘，手腕贴身回收','draw',4,.23,.15,-.22,[0,1,7,3,8,4,2]),
  breakwater: motion('重心后移，挥下重刃压地','long',11,.73,.18,-.77,[0,9,10,11,3,11,7]),
  night_courier: motion('低身穿行，划弧后背手收锋','draw',5,.38,.14,-.18,[0,2,7,11,4,3,9]),
  wave_motor: motion('立腕充能，横推出环再托起','blade',6,.43,.08,-.94,[0,2,8,3,4,10,9]),
  north_pike: motion('持长兵突进，点地反挑','long',6,.49,.13,-.82,[0,1,8,3,11,10,2]),
  flare_pike: motion('高举蓄势，长刺后俯身落地','long',7,.55,.14,-.96,[0,4,10,3,8,11,2]),
  night_pike: motion('收臂潜行，反身钻刺再抬腕','long',5,.41,.15,-.62,[0,7,9,3,10,8,1]),
  tide_lyre: motion('横抱弓身，指尖拨弦上扬','bow',7,.35,.04,-.57,[0,2,8,3,4,10,2]),
  dusk_compass: motion('低姿开弓，水平放弦再侧退','bow',6,.53,.1,-.34,[0,7,2,3,8,3,9]),
  wild_horn: motion('半跪架弩，压低肩线再缓起','brace',9,.68,.15,-.27,[0,7,8,3,8,3,7]),
  fox_compass: motion('斜身搭弦，跳射后低姿收弓','bow',5,.44,.12,-.74,[0,2,6,3,10,4,11]),
  prism_compass: motion('双腕张弓，分段散射','bow',6,.46,.07,-.49,[0,8,2,3,10,8,2]),
  mapwright: motion('抬手描摹，转腕落笔后铺开','focus',7,.39,.09,-.92,[0,4,2,3,11,8,4]),
  coral_anchor: motion('双臂拖锚，后引再向前重压','long',10,.71,.2,-.71,[0,7,9,8,3,11,8]),
};
export function schoolStep(id:VoyageId,tick:number,dash=false) {
  const speed=voyageMotions[id].stride;
  const index=Math.floor(tick/(dash?Math.max(3,speed-3):speed))%4;
  return [0,1,2,1][index];
}
export function voyageGesture(id:VoyageId,p:PoseState,tick:number,raw:number){
  const {poses:v,turn,rests,style,brace}=voyageMotions[id];
  const s=p.activeSkill;
  if(!s||p.state!=='skill'){
    const pose=p.state==='walk'||p.state==='dash'?schoolStep(id,tick,p.state==='dash'):
      p.state==='hitstun'||p.state==='airborne'?5:p.state==='downed'||p.state==='quick_rebound'?7:p.state==='jump'?6:v[0];
    return {pose,lean:pose===1?brace*.55:0,angle:rests+(pose===1?.14:0)};
  }
  const beats=s.timeline.hits;
  const first=beats[0]?.activeTicks[0]??s.timeline.totalTicks*.58;
  const last=beats.at(-1)?.activeTicks[0]??first;
  const i=Math.max(0,beats.reduce((n,b,j)=>b.activeTicks[0]<=raw?j:n,0));
  const dt=raw-(beats[i]?.activeTicks[0]??first);
  const next=beats[i+1]?.activeTicks[0]??s.timeline.totalTicks;
  const pre=Math.min(1,raw/Math.max(1,first)),end=Math.max(0,(raw-last)/Math.max(1,s.timeline.totalTicks-last));
  const up=s.slotKey==='Z',charged='RTY'.includes(s.slotKey);
  let pose=pre<turn?v[1]:pre<1?v[2]:end>.84?v[0]:end>.48?v[6]:
    up?4:s.buffEffect?10:i===beats.length-1&&(charged||beats.length>1)?v[5]:i%2?v[4]:v[3];
  if(pre===1&&raw<last&&dt>=3&&next-raw<3)pose=v[2];
  // In the new sheet cell 7 is the prone body. Keep the school's windup low on one knee.
  if (pose===7) pose=10;
  else if (pose===10 && (charged || s.buffEffect)) pose=4;
  const fire=style==='signal'||style==='bow'||style==='brace';
  const angle=pose===v[0]&&end>.84?rests:pose===11?.37:up&&pre===1?-1.18:pose===10||pose===4?-1.06:
    fire?pre<1?rests-.25*pre:style==='bow'?-.34:-.04-.18*Math.max(0,1-dt/4):
    style==='hand'?-.16:style==='focus'?pre<1?-1.42:-.66:
    pre<1?rests-(style==='draw'?1.87:1.11)*pre:pose===3?-.05:pose===8?-.32:rests;
  return {pose,angle,lean:pre<1?-brace*pre*.53:brace*(1-end)*Math.max(.3,1-dt/12)};
}
