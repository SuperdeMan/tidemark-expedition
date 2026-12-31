import type { Facing, SkillDefinition } from '@core/types';
import { voyageIds,voyages } from '@core/voyages';

export type Route = 'breach'|'stampede'|'rift'|'spring'|'pendulum'|'gate'|'iris'|'conductor'|'collapse'|
  'unfurl'|'coil'|'tide'|'spill'|'snare'|'dive'|'funnel'|'fall'|'parade'|'orbit'|'stitch'|'sight'|
  'beacon'|'jet'|'rail'|'volley'|'flare'|'return'|'shower'|'prism'|'eclipse'|'herd'|'forge';
type Point = readonly [number,number];
type Track = readonly [Point,Point,Point,Point,Point];
type Poses = readonly [number,number,number,number,number];

export interface Apparition {
  id: string;
  title: string;
  route: Route;
  color: number;
  size: number;
  poses: Poses;
  points: Track;
  rotation: number;
  satellites: number;
}

// Positions relative to the actor's feet in a right-facing cast. The three inner knots
// are the first release, bridging gesture and last release. Y is height above the floor.
function shot(id:string,title:string,route:Route,color:number,size:number,poses:Poses,
  points:Track,rotation:number,satellites:number):Apparition {
  return {id,title,route,color,size,poses,points,rotation,satellites};
}

// The ordering is also the cutting order of the nine hand-directed studio sheets.
export const APPARITION_SCORE: readonly Apparition[] = [
  shot('bz_extreme_overkill','断层喷涌','breach',0xff623c,206,[2,9,8,4,0],[[48,0],[98,56],[122,80],[179,107],[196,5]],-.13,7),
  shot('bz_awakening2_blood_rive','赤角奔袭','stampede',0xed493d,194,[8,4,2,10,3],[[-116,45],[-48,84],[70,50],[215,78],[389,52]],.18,5),
  shot('bsk_true_awakening','裂月','rift',0xff3976,238,[9,2,11,3,8],[[5,96],[72,166],[135,178],[199,104],[187,180]],1.3,11),
  shot('soul_bender_r','深潭跃影','spring',0x55d7b3,208,[8,2,9,4,0],[[79,-55],[67,38],[114,142],[223,80],[266,-55]],-.71,6),
  shot('soul_bender_t','锁魂钟摆','pendulum',0xa47ee6,188,[2,8,10,3,4],[[-44,179],[74,139],[155,108],[215,97],[125,191]],.67,5),
  shot('sb_true_awakening','忘川回流','gate',0x77e8cd,256,[4,9,8,11,2],[[168,25],[174,114],[174,128],[160,122],[160,101]],0,9),
  shot('asura_r','夜蛾开眼','iris',0xf9ca69,233,[4,2,9,8,0],[[-32,111],[0,151],[76,165],[153,147],[159,166]],.14,8),
  shot('asura_t','雷鼓','conductor',0x9fd5ff,187,[2,8,4,10,0],[[86,182],[154,203],[138,218],[161,159],[180,199]],-.23,3),
  shot('asura_true_awakening','万象仪','collapse',0xffcf91,215,[8,9,2,11,4],[[22,106],[104,177],[178,155],[172,101],[176,94]],-2.7,8),

  shot('nen_master_r','莲台逐瓣','unfurl',0x82ffcc,202,[2,8,9,4,0],[[20,8],[82,49],[131,84],[163,100],[169,67]],.24,7),
  shot('nen_master_t','霜虎逐风','coil',0x8befcd,183,[4,10,2,3,8],[[-90,12],[74,90],[44,189],[195,67],[296,104]],-.68,4),
  shot('nen_true_awakening','碧鲤踏浪','tide',0x86f0ff,221,[8,3,9,11,4],[[-41,-36],[52,62],[105,208],[243,101],[316,-28]],.66,7),
  shot('brawler_r','蚀瓶倒倾','spill',0xb0e35a,146,[2,3,4,9,0],[[18,63],[85,154],[122,124],[165,53],[176,24]],2.1,11),
  shot('brawler_t','棘心绞阵','snare',0xe17895,175,[4,8,2,10,8],[[120,-15],[126,48],[153,105],[172,78],[172,9]],-.45,7),
  shot('brw_true_awakening','蛇冠扑咬','dive',0xc5f74d,215,[9,2,4,11,8],[[-65,1],[-36,101],[64,177],[176,90],[251,23]],.22,6),
  shot('grappler_r','绸带龙卷','funnel',0xd5f7f4,203,[2,3,8,9,4],[[12,15],[70,71],[145,88],[190,99],[252,179]],-.19,5),
  shot('grappler_t','灼白坠石','fall',0xffb460,168,[4,8,6,10,2],[[55,223],[84,249],[132,194],[166,39],[169,8]],-.86,7),
  shot('grp_true_awakening','朱金开屏','parade',0xffaf68,262,[8,4,10,11,0],[[-85,37],[-32,104],[36,125],[94,141],[110,81]],.27,10),

  shot('rg_awakening_scud_genocide','轮转巡星','orbit',0xf7be74,139,[2,3,4,9,8],[[1,97],[102,130],[205,70],[155,111],[97,170]],2.8,6),
  shot('rg_awakening2_seventh_flow','七羽折返','stitch',0x83ebfa,156,[2,10,4,3,0],[[-58,151],[102,86],[237,142],[157,63],[360,161]],-.56,7),
  shot('rng_true_awakening','铜隼视界','sight',0xffc976,204,[8,2,3,11,4],[[-72,107],[-12,144],[48,167],[153,111],[271,102]],-.19,4),
  shot('launcher_r','日镜焦点','beacon',0xffdf93,159,[4,9,2,3,0],[[218,306],[208,238],[178,212],[160,201],[89,294]],-.36,6),
  shot('launcher_t','涡核放流','jet',0x71eaff,182,[2,4,10,3,2],[[-72,67],[-10,102],[34,89],[18,70],[0,64]],.2,4),
  shot('lch_true_awakening','双磁断轨','rail',0xff9356,212,[8,3,2,11,4],[[-88,127],[-9,96],[39,77],[80,89],[33,107]],-1.36,9),
  shot('spitfire_r','浮空花阵','volley',0xec788b,194,[3,8,2,9,4],[[-145,203],[-1,156],[103,184],[196,171],[393,190]],-.16,5),
  shot('spitfire_t','铜星剧变','flare',0xffad58,225,[4,2,10,8,0],[[189,109],[172,143],[176,130],[176,90],[197,113]],1.45,12),
  shot('spt_true_awakening','彗尾回旋','return',0xff7451,175,[2,3,10,11,8],[[-107,114],[95,81],[342,134],[183,78],[-56,45]],-.44,4),

  shot('el_awakening_astral_storm','陨星错落','shower',0xf78945,183,[2,8,4,9,0],[[287,288],[52,109],[269,151],[153,58],[83,22]],-.38,5),
  shot('el_awakening2_sixth_element','六棱折射','prism',0xa5d2ff,182,[9,2,8,10,4],[[39,90],[73,168],[151,133],[198,116],[246,190]],1.57,6),
  shot('elm_true_awakening','双极飞焰','eclipse',0xff936b,269,[4,10,9,11,0],[[-65,142],[28,189],[141,207],[213,129],[349,194]],-.3,6),
  shot('summoner_r','林王接力','herd',0xffcb79,189,[8,3,2,9,0],[[-121,48],[-9,64],[96,123],[217,75],[381,36]],.17,3),
  shot('summoner_t','月牙兽袭','dive',0xfbe7a6,214,[2,4,10,8,0],[[166,249],[47,188],[86,144],[165,75],[216,106]],-.32,4),
  shot('sum_true_awakening','月鳐潮影','tide',0xc696ff,274,[8,4,2,11,9],[[293,32],[210,133],[81,185],[131,90],[306,168]],-.4,8),
  shot('battle_mage_r','五曜引星','orbit',0xffc660,166,[2,4,8,9,3],[[14,56],[10,152],[141,182],[184,75],[254,22]],1.03,5),
  shot('battle_mage_t','骏翼俯冲','dive',0xffde91,213,[4,6,2,10,3],[[-105,180],[-28,216],[95,155],[212,55],[353,117]],.32,6),
  shot('bm_true_awakening','鹦鹉螺星河','collapse',0x839fff,252,[8,2,10,11,4],[[160,34],[178,109],[184,153],[162,94],[159,90]],3.7,12),

  shot('witch_r','汽炉超压','forge',0xef9855,157,[4,3,9,2,0],[[-20,170],[91,88],[144,103],[163,77],[208,154]],.31,6),
  shot('witch_t','轮蛇碾压','return',0xb99cf7,182,[8,4,10,3,2],[[38,109],[154,93],[309,105],[162,88],[15,167]],6.28,5),
  shot('wtc_true_awakening','糖匣巡游','spill',0xff99b6,223,[3,9,4,11,8],[[-9,180],[20,213],[137,188],[226,112],[270,202]],-.81,12),
  shot('crusader_r','日冕灯塔','beacon',0xffdf87,174,[2,4,8,9,0],[[0,46],[26,163],[89,211],[151,206],[157,248]],.06,8),
  shot('crusader_t','羽壁合拢','unfurl',0xffeda9,262,[8,10,4,3,0],[[-1,37],[-3,120],[54,139],[137,117],[133,185]],-.16,9),
  shot('crs_true_awakening','天穹圣堂','gate',0xfee7bc,285,[4,8,10,11,2],[[122,-33],[124,71],[124,121],[137,143],[176,266]],0,6),
  shot('exorcist_r','四角镇门','gate',0x98e6fa,185,[4,8,2,9,0],[[207,10],[185,84],[169,95],[142,86],[134,0]],.05,4),
  shot('exorcist_t','火脊穿云','coil',0xff8447,242,[4,2,8,10,0],[[-10,-47],[57,77],[25,183],[209,111],[351,195]],.55,9),
  shot('exo_true_awakening','雷潮越岭','tide',0x7bd5ff,286,[2,8,4,11,3],[[-105,-42],[8,79],[119,124],[206,107],[361,2]],-.16,10),

  shot('avenger_r','夜铠披覆','unfurl',0xa475df,180,[2,9,8,3,4],[[0,15],[0,131],[-22,158],[35,108],[3,84]],.03,5),
  shot('avenger_t','永坠摆刃','pendulum',0xd381e8,231,[4,2,10,8,3],[[218,215],[218,134],[102,60],[116,115],[53,207]],-2.7,4),
  shot('avg_true_awakening','斑斓夜翼','eclipse',0xba79ed,285,[8,4,9,11,2],[[20,38],[0,112],[-25,151],[80,105],[163,179]],.11,9),
  shot('sm_r','时针破镜','rift',0x94ddff,182,[2,8,3,9,4],[[31,61],[96,135],[148,113],[168,79],[185,117]],-1.33,5),
  shot('sm_t','红晶誓约','fall',0xff869c,216,[4,10,2,3,0],[[48,188],[75,244],[130,202],[176,69],[188,26]],1.15,4),
  shot('sm_y','金峰出鞘','breach',0xffe6a8,270,[8,3,2,11,9],[[190,-57],[83,55],[144,82],[192,131],[218,241]],.12,9),
  shot('vag_r','雪山茶','unfurl',0xffbfde,175,[2,4,3,9,8],[[58,94],[89,107],[135,134],[169,94],[191,158]],1.78,12),
  shot('vag_t','花月逆行','return',0xf4a8be,202,[4,3,10,8,2],[[-12,107],[177,82],[289,165],[149,119],[-35,141]],-2.8,7),
  shot('vag_y','月下松风','parade',0x9fe5d7,225,[9,8,4,11,0],[[140,-23],[135,85],[152,156],[152,124],[145,182]],-.14,9),

  shot('ds_r','千节狂蛇','coil',0xfb5d47,183,[3,2,4,9,8],[[-67,20],[101,59],[170,160],[195,77],[55,19]],.91,6),
  shot('ds_t','棘杯倒悬','spill',0xcc5183,187,[8,2,10,4,0],[[114,64],[139,161],[176,201],[161,123],[163,189]],2.88,7),
  shot('ds_y','漂浮火山','fall',0xfa7346,248,[2,9,8,11,4],[[174,195],[172,270],[139,221],[171,73],[183,-27]],-.22,11),
  shot('rog_r','弧刃绕身','orbit',0xb1d2ff,139,[3,4,2,9,0],[[-36,87],[133,65],[53,134],[160,57],[-45,51]],5.5,3),
  shot('rog_t','星栏合狱','snare',0x8ab5f9,209,[2,6,8,10,4],[[172,222],[183,131],[167,100],[154,91],[157,102]],.66,8),
  shot('rog_y','银狐踏星','stitch',0xb1efff,191,[8,3,4,11,2],[[-85,65],[98,63],[187,162],[163,71],[310,103]],-.23,9),
  shot('kun_r','纸焰四方','prism',0xf89642,179,[8,4,9,3,0],[[32,96],[138,101],[187,132],[167,90],[171,204]],3.14,4),
  shot('kun_t','明火长卷','stitch',0xff9f55,213,[4,8,2,10,3],[[-52,117],[76,144],[229,51],[173,101],[283,181]],1.22,5),
  shot('kun_y','玄羽出日','spring',0xfe7542,245,[4,6,9,11,8],[[-66,-26],[17,129],[142,210],[207,91],[308,244]],-.4,9),

  shot('dk_r','青魂出刃','rail',0x7ce8d6,184,[2,4,8,3,9],[[-47,91],[8,86],[87,79],[184,77],[310,58]],-.15,6),
  shot('dk_t','双沙倒计','collapse',0xb194f5,205,[8,3,10,4,0],[[151,67],[154,164],[155,127],[152,94],[152,146]],3.14,6),
  shot('dk_y','停摆王冠','iris',0xc8a1ff,247,[4,2,8,11,9],[[13,124],[59,168],[138,197],[148,112],[174,182]],-.57,12),
  shot('van_r','破阵旗','stampede',0xffb556,185,[8,2,3,9,4],[[-50,33],[80,107],[102,98],[178,105],[232,55]],-.38,5),
  shot('van_t','赤壁围城','gate',0xff6654,235,[2,10,8,4,0],[[148,-40],[147,73],[148,107],[150,114],[163,4]],.04,8),
  shot('van_y','斗日大回轮','funnel',0xf28b61,244,[8,6,4,11,0],[[57,57],[172,100],[38,186],[186,96],[319,131]],5.6,8),
  shot('ek_r','白驹飞瀑','herd',0x97f6d7,197,[8,3,2,9,4],[[-148,176],[17,153],[115,100],[168,66],[294,150]],.25,5),
  shot('ek_t','暮色独角','spring',0xdbb8ff,215,[8,6,4,10,2],[[-68,20],[15,98],[90,142],[168,90],[245,16]],.39,7),
  shot('ek_y','冠木新生','breach',0xa6ea80,274,[4,9,10,11,8],[[155,-63],[159,58],[165,99],[159,133],[158,150]],-.05,11),

  shot('st_awakening2_empress_fist','珊瑚破城','stampede',0xffb978,186,[2,4,10,3,8],[[-51,86],[43,69],[54,99],[148,82],[292,61]],-.17,5),
  shot('stk_true_awakening','白隼火落','dive',0xff9367,241,[8,4,6,11,2],[[-78,81],[62,178],[85,264],[140,76],[217,21]],.53,7),
  shot('wm_awakening2_myriad_swords','三锋回巢','volley',0x81edeb,201,[8,10,2,4,0],[[-39,98],[14,155],[116,201],[179,106],[260,28]],.29,7),
  shot('wm_true_awakening','开界长弧','rift',0x70cbff,277,[2,4,8,11,2],[[-76,122],[61,158],[168,208],[201,123],[260,55]],-.8,9),
  shot('mechanic_t','发条行列','parade',0x7ee5d0,200,[2,3,4,10,0],[[-145,30],[31,53],[108,47],[188,49],[422,56]],-.05,4),
  shot('mec_true_awakening','翼炉过载','forge',0x8ae0e9,278,[4,9,2,11,8],[[-56,87],[5,135],[93,175],[156,130],[176,210]],.12,8),
  shot('mk_awakening_big_bang_punch','蓝晶冲击','jet',0x6ba9ff,161,[8,3,2,9,3],[[6,81],[75,65],[94,80],[158,73],[267,82]],.5,4),
  shot('mk_awakening2_wrath_of_god','金钟落砧','forge',0xffcf82,200,[2,9,8,10,4],[[192,180],[163,113],[165,155],[158,63],[180,124]],-.13,7),
  shot('mnk_true_awakening','浮阶朝日','beacon',0x93dbff,251,[4,8,10,11,3],[[91,-5],[69,91],[93,163],[150,189],[140,239]],.09,9),
];

export const sceneBySkill = new Map(APPARITION_SCORE.map((shot)=>[shot.id,shot]));
// Expedition classes draw from the same original illustration library. These selections
// are authored per course, never looked up by the previous tutorial's proxy job.
const expeditionSubjects: Record<keyof typeof voyages, readonly [number,number,number]> = {
  ink_walker:[54,48,37],glass_warden:[32,49,23],red_ferry:[52,48,68],lime_fang:[13,12,14],
  sun_palm:[9,79,39],rope_tide:[15,16,44],blue_runner:[19,72,73],clock_rivet:[22,76,77],
  rose_turn:[24,52,20],bell_keeper:[21,23,79],tide_engineer:[76,36,22],flag_scout:[18,26,24],
  wing_commander:[19,20,66],shell_saint:[39,9,40],scarlet_judge:[49,46,65],rain_scribe:[42,7,44],
  sable_mask:[45,46,47],glass_boxer:[78,28,79],prism_sail:[28,27,29],rime_sail:[51,11,44],
  wine_doctor:[49,0,1],rift_surveyor:[48,61,5],gale_sail:[10,15,53],violet_thread:[37,38,31],
  dusk_scepter:[4,32,56],silent_keel:[57,59,58],echo_pact:[30,31,32],moon_shield:[40,39,80],
  coral_wing:[30,67,43],letter_runner:[57,20,19],breakwater:[72,64,77],night_courier:[52,19,48],
  wave_motor:[8,22,23],north_pike:[63,33,34],flare_pike:[21,26,75],night_pike:[54,61,59],
  tide_lyre:[9,11,17],dusk_compass:[18,33,20],wild_horn:[30,72,34],fox_compass:[59,51,6],
  prism_compass:[28,33,35],mapwright:[61,28,80],coral_anchor:[3,44,68],
};
for(const id of voyageIds) {
  for(const [tier,slot] of ['R','T','Y'].entries()) {
    sceneBySkill.set('voy_'+id+'_'+slot,APPARITION_SCORE[expeditionSubjects[id][tier]]);
  }
}
export interface Cue {
  scene: Apparition;
  phase: number;
  x: number;
  y: number;
  size: number;
  angle: number;
  pose: number;
  tilt: number;
  opacity: number;
  facing: Facing;
}
const unit=(x:number)=>Math.max(0,Math.min(1,x));
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;

export function cueAt(skill:SkillDefinition,raw:number,facing:Facing): Cue | undefined {
  const scene=sceneBySkill.get(skill.id),hits=skill.timeline.hits;
  if(!scene || !hits.length)return;
  const start=hits[0].activeTicks[0],finish=hits.at(-1)!.activeTicks[0];
  const middle=hits.length>=3?hits[Math.floor(hits.length/2)].activeTicks[0]:(start+finish)/2;
  const end=skill.timeline.totalTicks;
  const phase=raw<start ? unit(raw/start) : raw<middle ? 1+unit((raw-start)/(middle-start))
    : raw<finish ? 2+unit((raw-middle)/(finish-middle)) : 3+unit((raw-finish)/Math.max(1,end-finish));
  const k=Math.min(3,Math.floor(phase)), t=phase-k;
  const q = k===2 ? t*t : 1-(1-t)*(1-t);
  const [ax,ay]=scene.points[k],[bx,by]=scene.points[k+1];
  const opacity=unit(phase*2.4)*unit((4-phase)*1.73);
  const angle=scene.rotation*(phase-1)/2;
  let pose=phase<.46?2:phase<.96?scene.poses[0]:phase<1.48?scene.poses[1]:
    phase<2.88?scene.poses[2]:phase<3.46?scene.poses[3]:phase<3.8?scene.poses[4]:0;
  const beat=hits.findIndex(h=>raw>=h.activeTicks[0]&&raw<=h.activeTicks[1]+.7);
  if(beat>0&&beat<hits.length-1&&hits.length>=4)pose=scene.poses[1+beat%2];
  const size=scene.size*(.44+.39*unit(phase)+.17*unit(phase-2)+.09*Math.max(0,1-Math.abs(phase-3)*5));
  return {scene,phase,x:lerp(ax,bx,q),y:-lerp(ay,by,q),size,angle,pose,
    tilt:(k===0?-.055:k===2?-.09*t:k===3?.12*(1-t):.035),opacity,facing};
}
