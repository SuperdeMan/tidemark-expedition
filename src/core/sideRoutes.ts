import type { DungeonDefinition, DungeonRoomDef } from './m1Data';

export type TrailReward='camp'|'cache'|'scout'|'breach';
export const trailRewards:Record<TrailReward,string>={
  camp:'补给 · 恢复 35% 生命和魔力',
  cache:'物资 · 炉岩炭 +5，首领精髓 +1',
  scout:'情报 · 首领起手延长 0.2 秒',
  breach:'破阵 · 首领初始韧性降低 20%',
};

type Trail = [string, 'north'|'south', string, TrailReward, string[]];
const routes: Trail[] = [
  ['lorien_deep','north','渡口灯棚','camp',['mob_goblin_thrower:2']],
  ['sky_golem_tower','north','浮石平台','breach',['mob_stone_golem:2']],
  ['sky_castellan_chamber','south','镜面回廊','scout',['mob_dragonoid_lancer:2','mob_stone_golem:1']],
  ['beh_first_spine','south','沉船补给站','camp',['mob_tentacle_fiend:2']],
  ['beh_second_spine','north','鲸骨栈桥','scout',['mob_tentacle_fiend:3']],
  ['und_molten_cavern','north','废弃冶炉','cache',['mob_lava_titan:2']],
  ['und_dark_elf_cemetery','south','断桥哨点','scout',['mob_lava_titan:1','mob_tau_guard:1']],
  ['snow_ice_palace','south','封冻仓窖','cache',['mob_frost_tiger:3']],
  ['snow_skasa_lair','north','避风营地','camp',['mob_bantu_warrior:1','mob_frost_tiger:1']],
  ['myre_hamelin','north','钟楼密道','breach',['mob_scar_rat:4']],
  ['ancient_vilmark','south','冷却阀室','breach',['mob_lava_titan:1','mob_tau_guard:1']],
  ['gh_supply_line','north','港外货场','cache',['mob_kartel_biker:2','mob_kartel_trooper:1']],
  ['oc_pirates_train','south','密封客舱','camp',['mob_kartel_trooper:3']],
  ['tg_great_blaze','south','熄火钟楼','scout',['mob_time_wraith:2']],
  ['ps_grandine','north','备用机房','breach',['mob_power_sentinel:2']],
  ['ta_ghost_train','north','末节行李车','cache',['mob_time_wraith:2','mob_kartel_biker:1']],
  ['anton_black_volcano','south','熔岩观测站','camp',['mob_power_sentinel:2','mob_kartel_biker:1']],
];

export function branchReward(dungeonId:string):TrailReward | undefined {
  return routes.find(([id])=>id===dungeonId)?.[3];
}

export function withSideRoute(d:DungeonDefinition):DungeonDefinition {
  const route=routes.find(([id])=>id===d.id);
  if(!route)return d;
  const [,dir,name,reward,spawns]=route;
  const junction=d.id==='lorien_deep'?'0_0':'1_0';
  const at=d.rooms.findIndex(r=>r.coord===junction);
  if(at<0 || d.rooms[at].doors.includes(dir))throw Error('Invalid route junction: '+d.id);
  const rooms=d.rooms.slice();
  const side:DungeonRoomDef={
    coord:junction.split('_')[0]+(dir==='north'?'_-1':'_1'), type:'normal', doors:[dir==='north'?'south':'north'],
    spawns,side:{name,reward},
  };
  rooms[at]={...rooms[at],doors:[...rooms[at].doors,dir]};
  rooms.splice(at+1,0,side);
  return {...d,rooms};
}

export function routeJunction(coord:string) {
  const [x,y]=coord.split('_').map(Number);
  return {coord:x+'_0',direction:y<0?'北 ↑':'南 ↓',turn:x===0?'第一间房':'第二间房'};
}

// Earlier checkpoints keep the old east-only exit and the original reward pool.
export function campaignLayout(d:DungeonDefinition,rules:number):DungeonDefinition {
  if(rules<32 && d.challenge?.legacyLevels)d={...d,recommendedLevel:d.challenge.legacyLevels};
  // A one-room drill carries a custom roster. Restore only full expeditions.
  if(rules<31&&d.v30&&d.rooms.some(r=>r.patrol)){
    const live=new Map(d.rooms.map(r=>[r.coord,r]));
    const rooms=d.v30.rooms.map(r=>{
      const custom=live.get(r.coord);
      // Preserve caller-provided non-patrol spawn overrides (e.g. a casting
      // drill), except the two rosters replaced by V31 itself.
      if(!custom||r.patrol||r.type==='boss'||(d.id==='gh_south_gate'&&r.coord==='1_0'))return r;
      return {...r,spawns:custom.spawns};
    });
    d={...d,...d.v30,rooms,v30:undefined,endTier:undefined};
  }
  if (rules < 30 && d.legacyRooms && d.rooms.some(r=>r.patrol)) {
    const old=new Map(d.legacyRooms.map(r=>[r.coord,r.doors]));
    d={...d,rooms:d.rooms.filter(r=>!r.patrol).map(r=>({...r,doors:old.get(r.coord)??r.doors}))};
  }
  if(rules>=19 || d.id!=='lorien_deep')return d;
  return {...d,rooms:d.rooms.filter(r=>!r.side).map(r=>r.coord==='0_0'
    ? {...r,doors:r.doors.filter(direction=>direction!=='north')} : r)};
}
