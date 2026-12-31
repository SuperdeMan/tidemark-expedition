import { stageName } from "./displayNames";
import type { DoorDirection, DungeonDefinition, DungeonRoomDef, FairyType } from './m1Data';
import type { RegionalEnvKind } from './encounters/types';
import type { DungeonDifficulty } from './progression';

export interface Patrol {
  name: string;
  formation: 'pincer' | 'relay' | 'ward' | 'vanguard' | 'cache' | 'spring' | 'hold' | 'raid' | 'duel' | 'outpost' | 'pursuit';
  reinforcements?: string[];
  device?: RegionalEnvKind;
}

export const patrolLabel: Record<Patrol['formation'], string> = {
  hold:'守住阵地', raid:'截断增援',duel:'精英对决',outpost:'侧翼据点',pursuit:'突袭先锋',
  pincer:'两翼夹击', relay:'两波增援', ward:'机关防线', vanguard:'先锋队', cache:'装备宝库', spring:'精灵之泉',
};

// Each route bridges the last eastbound door. Numbers select a path below, signs mirror
// the route vertically. Story encounters, old side rooms and bosses keep their coordinates.
type RegionPlan = {
  scouts: string; guards: string; flank: string;
  devices: RegionalEnvKind[]; sites: string[]; routes: Record<string,number>;
};
const plans: Record<string,RegionPlan> = {
  lorien: {
    scouts:'goblin_thrower', guards:'tau_guard', flank:'lugaru_cat',
    devices:['totem_delay'], sites:['炭窑小径','枯木桥','猎人营地','溪畔石滩','林间哨所','伐木场'],
    routes:{lorien_1:1,lorien_deep:-2},
  },
  grand_flores: {
    scouts:'lugaru_cat', guards:'tau_guard', flank:'goblin_thrower',
    devices:['totem_delay','poison_fog_flint'],sites:['藤桥','林冠哨塔','沉木泽','旧祭场','兽穴','黑石浅滩'],
    routes:{gf_mirkwood:-2,gf_mirkwood_deep:3,gf_thunderland:4,gf_poison_thunderland:-3,gf_frost_mirkwood:-5,
      gf_grakqarak:6,gf_blazing_grakqarak:-4,gf_shadow_thunderland:7},
  },
  sky_tower:{
    scouts:'dragonoid_lancer',guards:'stone_golem',flank:'goblin_thrower',
    devices:['candelabra_veil','puppet_strings'],sites:['螺旋天井','水晶长廊','断翼台阶','浮空庭院','日晷平台','藏镜室'],
    routes:{sky_dragonoid_tower:3,sky_puppet_museum:-4,sky_golem_tower:-5,sky_dark_corridor:6,sky_castellan_chamber:7,sky_floating_castle:-3},
  },
  behemoth:{
    scouts:'gbl_zealot',guards:'tentacle_fiend',flank:'spider_stalker',
    devices:['deck_tilt_quake','candelabra_veil'],sites:['祭坛下层','风帆栈道','珊瑚水道','失落藏经阁','鲸背瞭台','浪蚀回廊'],
    routes:{beh_outer_temple:-4,beh_dendroid_jungle:-5,beh_purgatory:6,beh_silver_night:-3,beh_first_spine:5,beh_second_spine:7},
  },
  underfoot:{
    scouts:'spider_stalker',guards:'lava_titan',flank:'zombie_ghoul',
    devices:['blood_cocoon','candelabra_veil'],sites:['倒悬矿坑','熔渣坡','废弃祭所','地下水道','升降井','黑铁关隘'],
    routes:{und_shallow_keep:3,und_spider_kingdom:-6,und_dark_elf_cemetery:-7,und_molten_cavern:-5,und_shadow_labyrinth:4,und_underfoot_entrance:7},
  },
  mount_thunderime:{
    scouts:'frost_tiger',guards:'bantu_warrior',flank:'frost_tiger',
    devices:['frost_chill_campfire','totem_delay'],sites:['雪松谷','冰川栈桥','风雪隘口','冰瀑','岩窟避难所','雪线烽台'],
    routes:{snow_frozenheart:-3,snow_mountain_ridge:5,snow_ryku_point:-6,snow_white_wasteland:4,snow_ice_palace:7,snow_skasa_lair:-6,snow_bwanga_camp:3},
  },
  north_myre:{
    scouts:'scar_rat',guards:'bantu_warrior',flank:'spider_stalker',
    devices:['blood_cocoon','poison_fog_flint'],sites:['背街','干涸井渠','染坊','疫区封锁线','雾灯市场','石钟广场'],
    routes:{myre_moonlight_tavern:-4,myre_corrupt_thieves:6,myre_hamelin:-5,myre_grozny:7,myre_blood_butterfly:-6,myre_village_of_confusion:5},
  },
  ancient_arad:{
    scouts:'spider_stalker',guards:'lava_titan',flank:'tau_guard',
    devices:['candelabra_veil','shield_generator'],sites:['王庭外堡','石棺回廊','旧兵器库','崩塌栈道','地下祭场','守陵人墓室'],
    routes:{ancient_kings_ruin:7,ancient_vilmark:6,ancient_screaming_cavern:-5},
  },
  ghent:{
    scouts:'kartel_trooper',guards:'kartel_biker',flank:'power_sentinel',
    devices:['sniper_crates','shield_generator'],sites:['封锁街口','弹药库','铁道关卡','机车车间','炮台阵地','前哨指挥所'],
    routes:{gh_outskirts:-3,gh_east_gate:5,gh_south_gate:7,gh_north_gate:-4,gh_night_assault:6,gh_supply_line:-5,gh_pursuit_express:4,gh_battlefield:-7},
  },
  oceanic_express:{
    scouts:'kartel_trooper',guards:'kartel_biker',flank:'power_sentinel',
    devices:['deck_tilt_quake','sniper_crates'],sites:['货运月台','邮车过道','行李舱','锅炉间','观景车厢','岸防道岔'],
    routes:{oc_pirates_train:6,oc_westbound:-4,oc_bahn_hafen:5,oc_arden_highlands:-7,oc_kartel_hq:7},
  },
  time_gate:{
    scouts:'time_wraith',guards:'power_sentinel',flank:'dragonoid_lancer',
    devices:['puppet_strings','blood_cocoon'],sites:['倒转庭院','归零长阶','镜像钟楼','时砂池','断代裂隙','回声阶梯'],
    routes:{tg_great_blaze:4,tg_epidemic:-5,tg_kartel_birth:7,tg_black_crusade:-6,tg_confidential_area:5,tg_old_screaming:6,tg_winter_chill:-4,tg_awakening_mystery:-7},
  },
  power_station:{
    scouts:'power_sentinel',guards:'kartel_biker',flank:'kartel_trooper',
    devices:['shield_generator','sniper_crates'],sites:['冷却塔','下层阀室','输电桥','汽轮机房','回流渠','高压变电所'],
    routes:{ps_kore:-5,ps_furtz:6,ps_trombe:-7,ps_grandine:7},
  },
  true_ancient:{
    scouts:'time_wraith',guards:'lava_titan',flank:'scar_rat',
    devices:['blood_cocoon','poison_fog_flint'],sites:['封锁哨所','迷雾小巷','倾覆车站','瘟疫窄桥','沉陷广场','破碎界碑'],
    routes:{ta_true_noire_ferra:-7,ta_ghost_train:-5,ta_reshpon_delezie:6},
  },
  otherverse:{
    scouts:'time_wraith',guards:'stone_golem',flank:'dragonoid_lancer',
    devices:['puppet_strings','candelabra_veil'],sites:['错位庭院','裂隙悬桥','镜中门','破碎圣堂','虚空祭坛','封印台'],
    routes:{ov_goblin_kingdom:3,ov_rangellus_dogs:-5,ov_castle_nebula:4,ov_void_rift:-6,ov_dark_side:5,ov_bakal_castle:7},
  },
  anton_raid:{
    scouts:'kartel_biker',guards:'power_sentinel',flank:'lava_titan',
    devices:['shield_generator','deck_tilt_quake'],sites:['熔脉甲板','黑岩防线','下层机库','断裂栈桥','地火井','核心闸门'],
    routes:{anton_black_smoke:4,anton_cannon_battleground:-3,anton_leg_pillar:-4,anton_energy_block:5,anton_black_volcano:6,anton_heart:-2},
  },
};

// In a local frame, U heads away from the old corridor, D returns to it.
const paths = ['', 'URD', 'URRDL', 'UURDD', 'URURDDL', 'UURRDDL', 'URRRDLL', 'UURDRDL'];
const inverse: Record<DoorDirection,DoorDirection> = {north:'south',south:'north',east:'west',west:'east'};
const blessings:FairyType[] = ['heal_holy','wind_speed','fire_atk','ice_cd'];

function neighbor(coord:string,dir:DoorDirection) {
  const [x,y] = coord.split('_').map(Number);
  return (x + Number(dir==='east') - Number(dir==='west'))+'_'+(y + Number(dir==='south') - Number(dir==='north'));
}

function connect(from:DungeonRoomDef,to:DungeonRoomDef,dir:DoorDirection) {
  from.doors.push(dir);
  to.doors.push(inverse[dir]);
}

export function expandCampaign(d:DungeonDefinition): DungeonDefinition {
  const plan=plans[d.region], route=plan?.routes[d.id];
  if (!route || !plan) throw Error('Missing campaign route: '+d.id);
  const rooms=d.rooms.map(r=>({...r,doors:[...r.doors]}));
  const boss=rooms.pop()!;
  const start=rooms.find(r=>r.coord===neighbor(boss.coord,'west'))!;
  if(boss.type!=='boss'||!start?.doors.includes('east')||!boss.doors.includes('west')) throw Error('Invalid final approach: '+d.id);
  start.doors=start.doors.filter(dir=>dir!=='east');
  boss.doors=boss.doors.filter(dir=>dir!=='west');
  const index=Math.abs(route);
  const up=route>0?'north':'south';
  const dirs:Record<string,DoorDirection>={U:up,D:inverse[up],R:'east',L:'west'};
  const path=paths[index];
  const offset=Object.keys(plan.routes).indexOf(d.id);
  const local=d.rooms[0].spawns.find(sp=>sp.startsWith('mob_'))?.split(':')[0] ?? 'mob_'+plan.scouts;
  const guard='mob_'+plan.guards, flank='mob_'+plan.flank;
  const device=plan.devices[offset%plan.devices.length];
  const lane:DungeonRoomDef[]=[];
  const free=(coord:string)=>coord!==boss.coord && !rooms.some(r=>r.coord===coord);
  let prev=start;
  for(let i=0;i<path.length;i++){
    const dir=dirs[path[i]], coord=neighbor(prev.coord,dir);
    if(i===path.length-1) {
      if(coord!==boss.coord) throw Error('Disconnected boss: '+d.id);
      connect(prev,boss,dir);
      break;
    }
    if(!free(coord))throw Error('Overlapping route: '+d.id+' '+coord);
    const first=d.id==='lorien_1';
    const formation:Patrol['formation']=first ? (i===0?'vanguard':'spring')
      : i===path.length-2 ? 'relay'
      : i===(offset%2) ? 'ward'
      : i===2 ? 'spring'
      : (i+offset)%2 ? 'pincer' : 'vanguard';
    const patrol:Patrol={name:plan.sites[(i+offset)%plan.sites.length],formation};
    const spawns=formation==='pincer' ? [flank+':2',guard+':1',local+':1']
      : formation==='ward' ? [local+':2',guard+':1']
      : formation==='spring' ? [local+':2']
      : formation==='relay' ? [flank+':2']
      : first ? [local+':2'] : [guard+':2',local+':1'];
    if(formation==='ward') patrol.device=device;
    if(formation==='relay') patrol.reinforcements=[guard+':1',local+':2'];
    const next:DungeonRoomDef={coord,doors:[],type:'normal',spawns,patrol,
      fairyType:formation==='spring'?blessings[(offset+index-1)%4]:undefined};
    connect(prev,next,dir);
    rooms.push(next);
    lane.push(next);
    prev=next;
  }
  // An optional armory can be a pocket or a longer parallel walk linking two patrols.
  if(index>1){
    const [a,b]=index===7 ? lane.slice(1,3) : lane;
    const cross=a.doors.find(dir=>neighbor(a.coord,dir)===b.coord)!;
    const out:DoorDirection=cross==='east'?up:free(neighbor(a.coord,'west'))?'west':'east';
    const coord=neighbor(a.coord,out);
    if(!free(coord)) throw Error('Blocked stash: '+d.id);
    const cache:DungeonRoomDef={coord,doors:[],type:'normal',spawns:[local+':1',guard+':1'],
      patrol:{name:plan.sites[(offset+3)%6]+'密库',formation:'cache'}};
    connect(a,cache,out);
    rooms.push(cache);
    const link=neighbor(b.coord,out);
    if(index>=4 && free(link)){
      const spring:DungeonRoomDef={coord:link,doors:[],type:'normal',spawns:[flank+':2'],
        fairyType:blessings[(offset+index+1)%4],patrol:{name:plan.sites[(offset+4)%6]+'泉眼',formation:'spring'}};
      connect(cache,spring,cross);
      connect(b,spring,out);
      rooms.push(spring);
    }
  }
  return {...d,legacyRooms:d.rooms,rooms:[...rooms,boss]};
}

/** Shortest path on real doors, including return trips out of treasure rooms. */
export function bossRoute(d:DungeonDefinition, from=d.rooms[0].coord):DoorDirection[] {
  const seen=new Set([from]);
  const queue:{coord:string;path:DoorDirection[]}[]=[{coord:from,path:[]}];
  for(const {coord,path} of queue){
    const room=d.rooms.find(r=>r.coord===coord);
    if(!room)continue;
    if(room.type==='boss')return path;
    for(const dir of room.doors){
      const next=neighbor(coord,dir);
      if(!seen.has(next)){seen.add(next);queue.push({coord:next,path:[...path,dir]});}
    }
  }
  return [];
}

// V31 assigns the last approach by chapter rather than making every final
// door a mandatory second wave. Order is the authored route list for a region.
type Approach=Exclude<Patrol['formation'],'cache'|'spring'|'outpost'>;
const approaches:Record<string,Approach[]>={
  lorien:['vanguard','relay'],
  grand_flores:['pincer','duel','ward','raid','vanguard','hold','pursuit','relay'],
  sky_tower:['pursuit','ward','duel','hold','pincer','raid'],
  behemoth:['hold','vanguard','pincer','ward','raid','duel'],
  underfoot:['vanguard','raid','duel','pincer','ward','pursuit'],
  mount_thunderime:['duel','pincer','hold','ward','pursuit','raid','vanguard'],
  north_myre:['duel','pursuit','ward','raid','pincer','hold'],
  ancient_arad:['duel','ward','hold'],
  ghent:['relay','pincer','ward','hold','pursuit','raid','duel','hold'],
  oceanic_express:['pincer','hold','ward','pursuit','raid'],
  time_gate:['raid','hold','pursuit','duel','ward','pincer','relay','hold'],
  power_station:['duel','raid','ward','hold'],
  true_ancient:['ward','pincer','raid'],
  otherverse:['pincer','ward','duel','hold','raid','vanguard'],
  anton_raid:['ward','hold','pincer','duel','pursuit','vanguard'],
};

export function roomTitle(d:DungeonDefinition,room:DungeonRoomDef){
  if(room.side)return room.side.name;
  if(room.patrol)return room.patrol.name;
  if(room.type==='boss')return (d.endTier==='elite'?'精英关底':d.endTier==='normal'?'守关小队':'领主房')+' · '+stageName(d).split(' (')[0];
  const region=plans[d.region];
  if(room.type==='entry')return stageName(d).split(' (')[0]+' · 入口';
  if(room.type==='fairy_shrine')return '精灵神坛';
  return region?.sites[Math.max(0,d.rooms.indexOf(room))%region.sites.length]??stageName(d).split(' (')[0];
}

export function checkpointTitle(d:DungeonDefinition|undefined,coord:string,rules=31){
  if(!d)return '上次房门';
  const layout=rules<30?d.legacyRooms:rules<31?d.v30?.rooms:d.rooms;
  const room=(layout??d.rooms).find(r=>r.coord===coord);
  return room?roomTitle(d,room):'上次房门';
}

// Open a parallel path around an existing direct edge. It always costs two
// additional rooms, so the shortest route never requires a detour or a cache.
function flank(rooms:DungeonRoomDef[],lane:DungeonRoomDef[],seed:number,plan:RegionPlan){
  const choices:{a:DungeonRoomDef;b:DungeonRoomDef;first:string;last:string;cross:DoorDirection;out:DoorDirection}[]=[];
  const free=(k:string)=>!rooms.some(r=>r.coord===k);
  for(let j=0;j<lane.length-1;j++){
    const a=lane[j],b=lane[j+1];
    const cross=a.doors.find(dir=>neighbor(a.coord,dir)===b.coord);
    if(!cross||a.side||b.side||a.type==='entry'||b.type==='boss')continue;
    for(const out of ['north','south','west','east'] as const){
      if(out===cross||out===inverse[cross])continue;
      const first=neighbor(a.coord,out),last=neighbor(b.coord,out);
      if(free(first)&&free(last))choices.push({a,b,first,last,cross,out});
    }
  }
  if(!choices.length)return;
  const {a,b,first,last,cross,out}=choices[seed%choices.length];
  const outpost:DungeonRoomDef={coord:first,type:'normal',doors:[],
    spawns:['mob_'+plan.scouts+':2','mob_'+plan.flank+':1'],
    patrol:{formation:'outpost',name:plan.sites[(seed+1)%6]+'哨站'}};
  const refuge:DungeonRoomDef={coord:last,type:'normal',doors:[],spawns:['mob_'+plan.guards+':1'],
    fairyType:seed%2?'fire_atk':'heal_holy',patrol:{formation:'spring',name:plan.sites[(seed+5)%6]+'营地'}};
  connect(a,outpost,out);connect(outpost,refuge,cross);connect(b,refuge,out);
  rooms.splice(rooms.length-1,0,outpost,refuge);
}

export function reviseRoute(v30:DungeonDefinition):DungeonDefinition {
  const d={...v30,rooms:v30.rooms.map(r=>({...r,doors:[...r.doors]})),
    v30:{rooms:v30.rooms,bossId:v30.bossId}};
  if(d.id==='lorien_1')return d;
  const plan=plans[d.region],index=Object.keys(plan.routes).indexOf(d.id);
  const assignment=approaches[d.region]?.[index];
  if(!assignment)throw Error('Missing final approach for '+d.id);
  const byCoord=new Map(d.rooms.map(r=>[r.coord,r]));
  let pos=d.rooms[0].coord;
  const path=[d.rooms[0],...bossRoute(d).map(dir=>byCoord.get(pos=neighbor(pos,dir))!)];
  const lane=path.filter(x=>x.patrol);
  const seed=Object.keys(plans).indexOf(d.region)*11+index*5+d.recommendedLevel[1];
  const scout='mob_'+plan.scouts,guard='mob_'+plan.guards,wing='mob_'+plan.flank;
  const reinforcement=[scout+':2',wing+':1'];
  for(const [i,r] of lane.entries()){
    const last=i===lane.length-1;
    const tactic:Approach|undefined=last?assignment:
      i===1&&lane.length>=5?(['pursuit','hold','raid','pincer','relay','duel'] as const)[seed%6]:undefined;
    if(!tactic)continue;
    const name=plan.sites[(i+index+1)%6];
    r.patrol={name,formation:tactic};
    switch(tactic){
      case 'hold': r.spawns=[scout+':2',wing+':1',guard+':1'];break;
      case 'raid': r.spawns=[guard+':1',scout+':2'];r.patrol.reinforcements=reinforcement;break;
      case 'pincer': r.spawns=[wing+':2',scout+':2'];break;
      case 'duel': r.spawns=[guard+':1'];break;
      case 'pursuit': r.spawns=[wing+':1',scout+':2'];r.patrol.reinforcements=[guard+':2'];break;
      case 'relay': r.spawns=[wing+':2'];r.patrol.reinforcements=reinforcement;break;
      case 'ward':
        r.spawns=[guard+':1',wing+':1',scout+':1'];
        r.patrol.device=d.id==='gh_south_gate'?'at5t_mech':plan.devices[(index+1)%plan.devices.length];
        break;
      case 'vanguard': r.spawns=[scout+':2',guard+':1'];break;
    }
  }
  if(d.id==='gh_south_gate'){
    const bay=d.rooms.find(r=>r.coord==='1_0')!;
    bay.spawns=['mob_kartel_biker:2','mob_kartel_trooper:2'];
  }
  if(d.recommendedLevel[1]>=12)flank(d.rooms,path,seed,plan);
  return d;
}

// Each pair is a target multiplier (normal, slayer) over the map's unscaled
// enemy. Interpolate by map level, never by the current character or gear.
const pressureBands=[
  // level    boss        elite      soldier
  [ 1,    1,5.2,       1,5.2,     1,5.2],
  [16,    1.1,5.2,     1,5.2,     1,5.2],
  [21,    1.9,7,       1.1,5.3,   1,5.2],
  [30,    3.6,13,      1.35,5.7,  1.05,5.25],
  [40,    7.4,22,      1.8,6.6,   1.15,5.35],
  [49,    9.5,29,      2.15,7.5,  1.25,5.6],
  [55,    16,40,       2.35,8.6,  1.35,5.85],
  [65,    21,49,       2.85,10,   1.55,6.2],
  [74,    25,58,       3.2,11.8,  1.7,6.6],
  [80,    31,70,       3.5,13.1,  1.85,6.9],
  [85,    35,79,       3.8,14,    2,7.2],
] as const;
const bands:Record<DungeonDifficulty,[number,number]>={
  normal:[1,0],expert:[1.55,.13],master:[2.3,.31],king:[3.4,.58],slayer:[5.2,1],
};
function expeditionPressure(d:DungeonDefinition,difficulty:DungeonDifficulty,tier:'normal'|'elite'|'boss'){
  const lv=Math.min(85,Math.max(1,d.recommendedLevel[1])),boss=tier==='boss';
  const idx=Math.max(1,pressureBands.findIndex(b=>lv<=b[0]));
  const lo=pressureBands[idx-1],hi=pressureBands[idx];
  const k=(lv-lo[0])/(hi[0]-lo[0]),col=boss?1:tier==='elite'?3:5;
  const lerp=(i:number)=>lo[i]+(hi[i]-lo[i])*k;
  const [base,rank]=bands[difficulty];
  const special=['otherverse','anton_raid','true_ancient','ancient_arad'].includes(d.region);
  const floor=lerp(col)*(special && boss ? .56 : 1);
  const total=floor+(lerp(col+1)-floor)*rank;
  return {hp:total/base,opening:lv<18?1:boss?(.72-rank*.21):1-rank*.19};
}

// A pair of elites shares a finale. Use encounter strength, not the base
// patrol soldier's health, without changing their flinch or grab behavior.
const finaleHealth: Record<string,number> = {
  gf_thunderland: 1.55, gf_poison_thunderland: 1.25,
  gf_shadow_thunderland: .82, // the freeze + two escorts already apply pressure
  sky_dragonoid_tower: 1.42, sky_puppet_museum: 1.65, sky_golem_tower: 1.85,
  sky_dark_corridor: 1.36, sky_castellan_chamber: 1.18, sky_floating_castle: 1.32,
  beh_outer_temple: 1.13, beh_dendroid_jungle: 1.14, beh_silver_night: 1.2,
  und_shallow_keep: 1.76, snow_frozenheart: 1.66,
};
export function roomPressure(d:DungeonDefinition,room:DungeonRoomDef,foe:{id:string;tier:'normal'|'elite'|'boss'},
    difficulty:DungeonDifficulty,rules:number) {
  const final = rules>=31 && !!d.legacyRooms && room.type==='boss' && foe.id===d.bossId;
  const pressure=campaignPressure(d,difficulty,final?'boss':foe.tier,rules);
  const multiplier=final ? finaleHealth[d.id] ?? (foe.tier==='elite'?1.45:1) :
    room.patrol?.formation==='duel' ? 1.95 : 1;
  return {hp:pressure.hp*multiplier,opening:pressure.opening};
}

// The jump in awakenings and complete sets occurs in two waves. The map, never the
// player's current gear, sets the curve. No damage caps and no timed invulnerability.
const intensity: Record<DungeonDifficulty,number>={normal:0,expert:.08,master:.24,king:.52,slayer:1};
export function campaignPressure(d:DungeonDefinition,difficulty:DungeonDifficulty,tier:'normal'|'elite'|'boss',rules:number) {
  if(rules>=31&&d.legacyRooms&&d.region!=='lorien')return expeditionPressure(d,difficulty,tier);
  const k=intensity[difficulty];
  if(rules<30 || !d.legacyRooms || !k) return {hp:1,opening:1};
  const lv=d.recommendedLevel[1];
  const mid=Math.max(0,Math.min(1,(lv-26)/30)), late=Math.max(0,(lv-55)/30);
  const boss=tier==='boss', elite=tier==='elite';
  const growth=mid*mid*(boss?3.9:elite?1.75:.68) + late*late*(boss?17:elite?6:2.75);
  return {hp:1+growth*k,opening:1-k*mid*(boss ? .34 : .22)};
}
