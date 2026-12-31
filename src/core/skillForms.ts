import {voyages,voyageIds} from './voyages';
import type {ClassId,SkillDefinition,SkillHitEvent} from './types';

// Keep the original ID for gear, SP, command bindings, cooldowns and replays.
export interface SkillForm {
  id:string; title:string; description:string; starts:number[]; ticks:number;
  reach:number; depth:number; travel:number; mp:number; cooldown:number;
  power:number; poise:number; pull?:boolean; armor?:number; lift?:number; behind?:number;
}
export const formChoices:Partial<Record<ClassId,{skill:string;options:SkillForm[];since?:number}>>={
  berserker:{since:20,skill:'bz_raging_fury',options:[
    {id:'rage_spark',title:'逆火',description:'向前短促喷发，保留追击时间',starts:[5],ticks:18,
      reach:201,depth:43,travel:0,mp:98,cooldown:7.5,power:.77,poise:20,lift:150},
    {id:'rage_rim',title:'沸环',description:'原地四次环震，身后也有判定',starts:[9,16,23,30],ticks:47,
      reach:163,behind:163,depth:88,travel:0,mp:178,cooldown:12,power:1.12,poise:43,armor:24,lift:330},
  ]},
  asura:{since:20,skill:'asura_a',options:[
    {id:'wave_thread',title:'一线潮',description:'窄幅远射，快速收招',starts:[4],ticks:16,
      reach:423,depth:26,travel:0,mp:19,cooldown:2.8,power:.8,poise:11,lift:0},
    {id:'wave_break',title:'折浪',description:'双重宽波，近处聚拢后挑空',starts:[9,23],ticks:38,
      reach:213,depth:85,travel:0,mp:39,cooldown:5,power:1.13,poise:31,pull:true,lift:310},
  ]},
  ranger:{since:20,skill:'rg_windmill',options:[
    {id:'heel_slip',title:'掠步',description:'短距离踏进，单次扫踢',starts:[5],ticks:19,
      reach:136,depth:36,travel:344,mp:30,cooldown:4,power:.82,poise:15,lift:175},
    {id:'heel_guard',title:'回身连踢',description:'三段双向踢，守住身后',starts:[8,15,24],ticks:37,
      reach:126,behind:142,depth:64,travel:0,mp:56,cooldown:7,power:1.08,poise:31,armor:17,lift:240},
  ]},
  striker:{since:20,skill:'st_iron_shoulder',options:[
    {id:'shoulder_line',title:'突步',description:'直线穿入，前后距离换速度',starts:[5],ticks:19,
      reach:118,depth:33,travel:540,mp:34,cooldown:4.8,power:.81,poise:21,lift:0},
    {id:'shoulder_wall',title:'沉肩',description:'顶住正面再追撞，第二段强削韧',starts:[10,23],ticks:38,
      reach:128,depth:54,travel:102,mp:61,cooldown:8,power:1.12,poise:46,armor:26,lift:235},
  ]},
  crusader:{since:20,skill:'crusader_a',options:[
    {id:'gleam_lance',title:'晨光',description:'小步前探，沿窄线迅速命中',starts:[4],ticks:18,
      reach:278,depth:31,travel:63,mp:20,cooldown:2.8,power:.78,poise:14,lift:0},
    {id:'gleam_arc',title:'拂晓环',description:'护住近身两侧，振起轻敌',starts:[11,22],ticks:36,
      reach:151,behind:108,depth:84,travel:0,mp:38,cooldown:5,power:1.09,poise:29,armor:22,lift:285},
  ]},
  lime_fang:{since:20,skill:'voy_lime_fang_A',options:[
    {id:'fang_seam',title:'追迹',description:'前冲一次，切入远处空隙',starts:[6],ticks:20,
      reach:178,depth:33,travel:385,mp:14,cooldown:2.4,power:.8,poise:13,lift:130},
    {id:'fang_hook',title:'回咬',description:'转身扫回，末段拉拢敌群',starts:[9,19,28],ticks:41,
      reach:153,behind:104,depth:66,travel:97,mp:28,cooldown:4,power:1.15,poise:30,pull:true,lift:190},
  ]},
  clock_rivet:{since:20,skill:'voy_clock_rivet_D',options:[
    {id:'rivet_pin',title:'穿针',description:'细长光束，远距离抢先手',starts:[4],ticks:17,
      reach:441,depth:24,travel:0,mp:26,cooldown:5,power:.79,poise:15,lift:0},
    {id:'rivet_rain',title:'排钉',description:'四次近程齐射，锁住宽线',starts:[9,15,21,27],ticks:41,
      reach:203,depth:94,travel:0,mp:53,cooldown:9,power:1.13,poise:36,armor:17,lift:110},
  ]},
  flag_scout:{since:20,skill:'voy_flag_scout_D',options:[
    {id:'flag_dash',title:'传令',description:'跃进掠过前排，快速收旗',starts:[5],ticks:18,
      reach:152,depth:42,travel:446,mp:29,cooldown:5.1,power:.8,poise:15,lift:0},
    {id:'flag_circle',title:'列阵',description:'近身聚敌，三次扫击覆盖两侧',starts:[10,18,27],ticks:42,
      reach:166,behind:116,depth:71,travel:0,mp:54,cooldown:9,power:1.11,poise:35,armor:23,pull:true,lift:275},
  ]},
  weapon_master:{skill:'wm_triple_slash',options:[
    {id:'edge_return',title:'折锋',description:'两斩即停，短突进，保留身前距离',starts:[3,10],ticks:19,
      reach:140,depth:32,travel:205,mp:32,cooldown:4.4,power:.81,poise:21},
    {id:'edge_cross',title:'穿阵',description:'三段穿行，最后一斩覆盖身后，带霸体',starts:[6,17,30],ticks:43,
      reach:158,depth:52,travel:432,mp:60,cooldown:7,power:1.12,poise:40,armor:29,lift:390},
  ]},
  mechanic:{skill:'mechanic_h',options:[
    {id:'drop_focus',title:'定点快投',description:'单次集中引爆，立即撤机，无后续火力',starts:[5],ticks:20,
      reach:285,depth:60,travel:0,mp:95,cooldown:10,power:.92,poise:21},
    {id:'drop_cover',title:'巡航压制',description:'两轮扫射并留场 4 秒，持续覆盖近区',starts:[11,26],ticks:45,
      reach:380,depth:115,travel:0,mp:180,cooldown:16,power:.86,poise:37,armor:24},
  ]},
  elementalist:{skill:'el_flame_strike',options:[
    {id:'ember_tip',title:'瞬燃',description:'窄线快速点燃，适合追击和撤离',starts:[4],ticks:16,
      reach:362,depth:40,travel:0,mp:32,cooldown:4.3,power:.82,poise:12,lift:160},
    {id:'ember_well',title:'焰井',description:'三次火涌聚拢轻敌，末段浮空',starts:[10,20,32],ticks:46,
      reach:260,depth:110,travel:0,mp:68,cooldown:7.1,power:1.14,poise:32,pull:true,lift:370},
  ]},
  rope_tide:{skill:'voy_rope_tide_A',options:[
    {id:'line_throw',title:'飞索',description:'向远处掷索，单次拉回，收招快',starts:[5],ticks:17,
      reach:254,depth:30,travel:0,mp:14,cooldown:2.7,power:.79,poise:10},
    {id:'line_loop',title:'环结',description:'身前身后同时收网，聚拢后重摔',starts:[9,19,28],ticks:41,
      reach:161,depth:84,travel:58,mp:29,cooldown:4.6,power:1.16,poise:27,pull:true,armor:21,lift:265},
  ]},
};
// Express the two stances in the same timeline format as the hand-authored
// forms. Reach, windup, weight and the trade-off are properties of the move.
type Motion='rush'|'wave'|'snare'|'arc'|'pounce'|'salvo'|'ward'|'blink'|'storm'|'break'|'beam'|'fall';
type Shape=readonly [string,string,number,number,number,number];
const motions:Record<Motion,Shape>={
  rush:['止步','贯阵',185,365,3,0],
  wave:['薄浪','涌潮',0,32,3,0],
  snare:['短牵','围猎',32,72,3,0],
  arc:['低弧','升空',48,105,3,325],
  pounce:['点地','追袭',99,265,4,155],
  salvo:['点射','扫射',0,12,6,0],
  ward:['迎击','镇守',12,30,3,110],
  blink:['掠身','折返',160,305,3,95],
  storm:['回旋','风眼',35,55,5,95],
  break:['寸劲','重压',25,90,2,230],
  beam:['速射','贯穿',0,0,3,0],
  fall:['落点','覆地',15,42,4,170],
};
function addPair(job:ClassId,id:string,style:Motion,range:number,cd:number,mp:number,weight:number){
  const [short,long,travel,drive,count,lift]=motions[style];
  const thin=style==='beam'||style==='salvo';
  const pull=style==='snare'||style==='storm';
  const start=4+weight;
  const ends=Array.from({length:count},(_,i)=>start+4+i*(thin?5:7));
  const armor=style==='ward'||style==='break'||style==='rush';
  const reach=Math.round(range*(thin?1.3:1.12)),depth=thin?43:style==='fall'?82:61;
  formChoices[job]={skill:id,since:25,options:[
    {id:'short_'+job,title:short,description:'快出快收 · 单击，节省魔力',starts:[start],ticks:start+10,
      reach:range,depth:thin?22:35,travel,mp:Math.max(1,Math.round(mp*.72)),cooldown:Number((cd*.76).toFixed(1)),
      power:.8,poise:14+weight},
    {id:'long_'+job,title:long,description:(pull?'聚拢目标':armor?'攻击时获得霸体':lift?'终击挑空':'扩大攻击范围')+' · '+count+' 段',
      starts:ends,ticks:ends.at(-1)!+12,reach,depth,travel:drive,
      mp:Math.round(mp*1.3),cooldown:Number((cd*1.24).toFixed(1)),power:1.24,poise:29+weight,
      pull,armor:armor?ends.at(-1):undefined,lift,behind:style==='blink'||drive>220?range*.8:0},
  ]};
}
const branches:Partial<Record<ClassId,[string,Motion,number,number,number,number]>>={
  soul_bender:['soul_bender_a','arc',160,4,28,1],
  nen_master:['nen_master_a','beam',315,4,30,1],
  brawler:['brawler_f','snare',264,12,76,3],
  grappler:['grappler_f','pounce',153,9,64,2],
  launcher:['launcher_d','beam',398,8,68,3],
  spitfire:['spitfire_f','salvo',249,8,53,2],
  summoner:['summoner_a','wave',163,4,26,0],
  battle_mage:['battle_mage_f','break',173,8,59,2],
  witch:['witch_h','fall',185,15,115,4],
  monk:['mk_gatling_punch','salvo',112,12,80,0],
  exorcist:['exorcist_e','break',224,20,157,5],
  avenger:['avenger_h','storm',188,12,82,2],
  sword_master:['sm_h','rush',151,14,96,1],
  vagabond:['vag_h','wave',255,14,102,2],
  demon_slayer:['ds_h','break',203,14,95,2],
  rogue:['rog_f','storm',135,10,68,0],
  kunoichi:['kun_h','salvo',242,14,112,2],
  dark_knight:['dk_h','blink',162,14,98,1],
  vanguard:['van_h','arc',216,14,96,3],
  elven_knight:['ek_h','ward',167,14,93,2],
};
for(const [job,entry] of Object.entries(branches))addPair(job as ClassId,...entry);
for(const id of voyageIds){
  if(formChoices[id])continue;
  const s=voyages[id];
  addPair(id,'voy_'+id+'_D',s.finish,Math.max(116,Math.round(s.reach*1.1)),7,39,s.capacity-2);
}
const forms=Object.values(formChoices).flatMap(entry=>entry.options);
export const formById=new Map(forms.map(f=>[f.id,f]));
const cache=new WeakMap<SkillDefinition,Map<string,SkillDefinition>>();

export function shapeSkill(skill:SkillDefinition,form:SkillForm):SkillDefinition {
  let variants=cache.get(skill);
  if(!variants){variants=new Map();cache.set(skill,variants);}
  const prior=variants.get(form.id);
  if(prior)return prior;
  const original=skill.timeline.hits;
  if(!original.length)return skill;
  const n=form.starts.length;
  const amount=(field:'percentValue'|'fixedValue')=>Math.round(form.power*original.reduce((sum,h)=>sum+h[field],0)/n);
  const hits=form.starts.map((start,i):SkillHitEvent=>{
    const last=i===n-1;
    const hit=original[last?original.length-1:0];
    const behind=form.id==='line_loop' || (form.id==='edge_cross' && last);
    return {...hit,activeTicks:[start,start+3],
      hitbox:{x:[behind?-form.reach:-(form.behind??0),form.reach],y:[-form.depth,form.depth],z:[0,hit.hitbox.z[1]]},
      percentValue:amount('percentValue'),fixedValue:amount('fixedValue'),
      basePoiseDamage:Math.floor(form.poise/n)+(i<form.poise%n?1:0),
      hitstopMult:last?hit.hitstopMult:.45,hitstunTicks:last?hit.hitstunTicks:16,
      launch:{x:form.id==='line_throw'?-320:!last?(form.pull?-60:25):hit.launch.x,y:0,z:last?form.lift??hit.launch.z:0},
      statusInflict:last?hit.statusInflict:null};
  });
  const shaped:SkillDefinition={...skill,formId:form.id,name:skill.name+' · '+form.title,
    mpCostBase:form.mp,cooldownSec:form.cooldown,timeline:{...skill.timeline,hits,totalTicks:form.ticks,
      dashVelocityX:form.travel,superArmorTicks:form.armor?[2,form.armor]:null}};
  variants.set(form.id,shaped);
  return shaped;
}
