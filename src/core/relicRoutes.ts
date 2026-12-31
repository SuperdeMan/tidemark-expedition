import {pickCampaignGear,pickEndgameGear,type LootContext} from './gearSources';
import {instantiateGear,JOB_LABELS_CN,type PlayerCampaignProfile,type GearTemplate} from './progression';
import type {SeededPRNG} from './rng';

// Additional v13 routes. Legacy pools and the existing general/fragment
// sources still work, including for items already present in a save.
const routes:Record<string,string>={
  und_dark_elf_cemetery:'vermilion jade_scope',
  und_spider_kingdom:'arc jade_hook',
  und_molten_cavern:'heliograph basalt',
  und_shadow_labyrinth:'forked_sky bone_key',
  und_underfoot_entrance:'verdigris brass_ox',
  snow_frozenheart:'refraction swift',
  snow_mountain_ridge:'drake red_staff',
  snow_white_wasteland:'lunette reef',
  snow_ice_palace:'carillon lapis',
  snow_skasa_lair:'greenhand',
  snow_bwanga_camp:'roar meridian',
  myre_moonlight_tavern:'grin sundown rose',
  myre_corrupt_thieves:'glint soul_hook sunsting',
  myre_hamelin:'quill lyre',
  myre_grozny:'quartz_cross chalk orchid',
  myre_blood_butterfly:'inktip talon iceflag',
  myre_village_of_confusion:'red_crest iron_fist',
  ancient_kings_ruin:'regent breaker',
  ancient_vilmark:'dynamo generator pulley',
  ancient_screaming_cavern:'red_reef kiln',
  gh_night_assault:'bequest windlass',
  oc_pirates_train:'swell moor',
  oc_westbound:'sun_rush night_rush magnet',
  tg_confidential_area:'cinder',
  tg_old_screaming:'blue_wake',
  tg_winter_chill:'dusk',
  ps_grandine:'thunder_rim plum',
  ta_ghost_train:'sunken_shard',
  ta_reshpon_delezie:'sunken_slab',
};
const index=new Map<string,string>();
for(const [dungeon,words] of Object.entries(routes)){
  for(const key of words.split(' ')){
    const id='relic_'+key;
    if(index.has(id))throw Error('Duplicate relic route '+id);
    index.set(id,dungeon);
  }
}
export const relicSource=(id:string)=>index.get(id);
export function priorityPool(gear:GearTemplate[],dungeonId:string){
  return gear.filter(item=>index.get(item.id)===dungeonId);
}
export function pickFieldGear(eligible:GearTemplate[],dungeonId:string,boss:boolean,version:number,rng:SeededPRNG,endgame=false,ctx?:LootContext){
  const featured=boss&&version>=13?priorityPool(eligible,dungeonId).filter(g=>
    version<31||!ctx||!g.weaponSubType||ctx.allowed.includes(g.weaponSubType)) : [];
  const pool=featured.length&&rng.chance(.25)?featured:eligible;
  if(version>=30 && pool===eligible && ctx){
    const reserved=eligible.filter(g=>g.dropSource);
    if(reserved.length && rng.chance(.08))return reserved[rng.nextInt(0,reserved.length-1)];
    const regular=eligible.filter(g=>!g.dropSource);
    if(regular.length)return pickCampaignGear(regular,rng,{...ctx,rules:version},'field');
  }
  if(version>=22 && endgame && pool===eligible)return pickEndgameGear(pool,rng);
  return pool[rng.nextInt(0,pool.length-1)];
}
export function relicCost(item:GearTemplate){
  return {gold:item.levelReq*320,cores:item.rarity==='unique'?2:item.levelReq>=80?8:5};
}
export function relicRequirement(profile:PlayerCampaignProfile,item:GearTemplate){
  const id=relicSource(item.id);
  if(!id||item.slot!=='weapon'||!item.weaponSubType)return '无对应名器';
  if(!profile.clearedDungeons.includes(id))return '先通关指定地下城';
  if(profile.level<item.levelReq)return '需要 Lv.'+item.levelReq;
  if(!JOB_LABELS_CN[profile.jobId].allowedWeapons.includes(item.weaponSubType))return '请切换到可装备职业';
  const {gold,cores}=relicCost(item);
  if(profile.materials.bossCatalysts<cores)return '首领精髓不足';
  if(profile.materials.gold<gold)return '金币不足';
}
export function exchangeRelic(profile:PlayerCampaignProfile,item:GearTemplate){
  const reason=relicRequirement(profile,item);
  if(reason)return {ok:false,message:reason};
  const {gold,cores}=relicCost(item);
  const reward=instantiateGear(item,'relic_order_'+crypto.randomUUID());
  profile.inventory.push(reward);
  profile.materials.bossCatalysts-=cores;
  profile.materials.gold-=gold;
  return {ok:true,message:item.name+' 已放入背包'};
}
