import type {DungeonDefinition, RegionalMonsterDef} from './m1Data';

// The named commanders borrow an existing rig, not its AI, phase flags or loot.
export type Order = 'volley' | 'charge' | 'sweep' | 'mark' | 'cross' | 'burst' | 'rebound';
type Encounter = [string,string,Order,Order,Order,string?];
const encounters: Record<string, Encounter> = {
  gf_poison_thunderland:['mob_poison_cat','雾林猎后','charge','mark','sweep','mob_poison_cat:2'],
  sky_dragonoid_tower:['mob_dragonoid_lancer','断翼枪骑长','charge','sweep','cross','mob_dragonoid_lancer:2'],
  sky_puppet_museum:['boss_witch_agaro','牵丝人偶师','mark','volley','burst','mob_stone_golem:1'],
  sky_floating_castle:['boss_behemoth_wyvern','逐风卫龙','volley','charge','cross'],
  beh_outer_temple:['mob_gbl_zealot','守坛祭司','mark','burst','volley','mob_gbl_zealot:2'],
  beh_dendroid_jungle:['mob_tentacle_fiend','树海寄生者','burst','sweep','mark','mob_spider_stalker:2'],
  beh_silver_night:['boss_evil_eye','白昼台之瞳','volley','mark','cross'],
  beh_first_spine:['boss_lotus_tentacle','深渊巨腕','sweep','mark','burst','mob_tentacle_fiend:2'],
  und_spider_kingdom:['mob_spider_stalker','织网女王','mark','charge','burst','mob_spider_stalker:2'],
  und_molten_cavern:['mob_lava_titan','赤岩炉心','sweep','burst','rebound','mob_lava_titan:1'],
  snow_mountain_ridge:['mob_frost_tiger','霜牙兽王','charge','rebound','sweep','mob_frost_tiger:2'],
  snow_ryku_point:['mob_bantu_warrior','雪崩猎手','rebound','mark','sweep','mob_frost_tiger:1'],
  snow_white_wasteland:['boss_ice_queen_rossi','苍白回声','burst','cross','mark'],
  myre_moonlight_tavern:['apc_tower_duelist','酒馆挑战者','rebound','charge','cross'],
  myre_corrupt_thieves:['mob_scar_rat','巷底鼠王','charge','rebound','mark','mob_scar_rat:2'],
  myre_grozny:['boss_delezie_phantom','藤都梦魇','cross','mark','burst','mob_scar_rat:1'],
  gh_outskirts:['mob_kartel_biker','巡逻队长·疾风','charge','sweep','rebound','mob_kartel_trooper:2'],
  gh_north_gate:['boss_cannon_defense','北门重炮·磐石','mark','sweep','volley'],
  gh_night_assault:['apc_tower_duelist','夜袭指挥·灰刃','rebound','cross','charge','mob_kartel_trooper:1'],
  gh_supply_line:['mob_kartel_trooper','军需长·燃星','volley','burst','mark','mob_power_sentinel:1'],
  gh_pursuit_express:['mob_power_sentinel','追猎机·响尾','charge','volley','mark'],
  gh_battlefield:['boss_battleground_twin','破城先锋·铁拳','sweep','charge','burst','mob_kartel_biker:1'],
  oc_westbound:['boss_ghost_train_floo','末班车长','mark','rebound','volley','mob_kartel_trooper:2'],
  oc_bahn_hafen:['boss_bentinck','雾港焚舟者','cross','volley','burst'],
  oc_arden_highlands:['mob_kartel_trooper','高地狙击长','volley','mark','sweep'],
  tg_kartel_birth:['boss_enzo_sipo','旧日统帅','mark','volley','charge'],
  tg_black_crusade:['boss_ov_ozma','暮色圣战的残影','cross','burst','sweep'],
  ps_kore:['mob_power_sentinel','蓄能兽·脉冲','burst','charge','volley','mob_power_sentinel:1'],
  ps_furtz:['boss_gt_spark','电网守望者','volley','cross','sweep'],
  ps_trombe:['boss_mecha_tau','重装试验机','sweep','charge','mark'],
};

export const captainRigs:Record<string,string>={};
const ordersById=new Map<string,Order[]>();
for(const [map,[rig,,first,second,third]] of Object.entries(encounters)){
  const id='captain_'+map;
  captainRigs[id]=rig;
  ordersById.set(id,[first,second,third]);
}

export function captainOrder(id:string,turn:number,wounded:boolean){
  const orders=ordersById.get(id);
  return orders?.[(turn-1+(wounded?1:0))%3];
}

export function withCommander(d:DungeonDefinition,lookup:Record<string,RegionalMonsterDef>){
  const spec=encounters[d.id];
  if(!spec)return d;
  const [rig,name,first,,,escort]=spec,base=lookup[rig],old=lookup[d.bossId],id='captain_'+d.id;
  const lv=d.recommendedLevel[1];
  const hp=old.tier==='boss'?old.hpMult:Math.max(3.5,2.65+lv*.056);
  lookup[id]={...base,id,name,shortName:name.split('·').at(-1)!,tier:'boss',
    hpMult:hp,hpBars:Math.max(5,Math.round(hp)),atkMult:old.tier==='boss'?old.atkMult:Math.min(1.92,1.16+lv*.009),
    defenseBase:old.defenseBase,hitRecovery:Math.max(old.hitRecovery,65),weight:Math.max(base.weight,110),
    toughnessMax:Math.max(120+lv,old.toughnessMax),anchored:false,
    moveSpeedX:Math.max(136,Math.min(245,base.moveSpeedX)),moveSpeedY:Math.max(94,Math.min(165,base.moveSpeedY)),
    aiStyle:'fast_pounce',signatureMoveLabel:orderTip(first)};
  const rooms=d.rooms.map(r=>r.type==='boss'?{...r,spawns:[id+':1',...escort?[escort]:[]]}:r);
  return {...d,bossId:id,rooms};
}

export function orderTip(order:Order) {
  return {
    mark:'锁定落点 · 看见红圈后移开', sweep:'贴地震波 · 跳过波面', charge:'突进 · 纵向闪开',
    volley:'穿透射击 · 避开射线',cross:'交叉封锁 · 退到身后',burst:'近身爆发 · 退出圆环',
    rebound:'二段反击 · 先侧移再跳跃',
  }[order];
}
