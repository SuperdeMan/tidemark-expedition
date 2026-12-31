import {isNewAntonGear,isTypedShengyao,legacyShengyao} from './antonEquipment';
import {classEpicIds,elementalEchoes} from './abyssWeapons';
import {expandedSetPieceIds} from './epicSets';
import {wishAffixes} from './wishWeapons';
import type { DungeonDefinition } from './m1Data';
import type { AncientCraftRecipe, AntonCraftRecipe, GearRarity, GearTemplate, OwnedGearInstance, PlayerCampaignProfile } from './progression';
import type { WeaponRules, WeaponSubType } from './types';
import { gearSlot, previousOutfits } from './expeditionGear';
import type {SeededPRNG} from './rng';

export type GearDropSource = { kind: 'regional' | 'honor'; dungeonId: string } | { kind: 'raid' | 'exchange' | 'starter' };

export function assignGearSources(gear: GearTemplate[], regional: AncientCraftRecipe[], raid: AntonCraftRecipe[]): GearTemplate[] {
  const sources = new Map<string, GearDropSource>();
  sources.set(legacyShengyao,{kind:'exchange'});
  for (const recipe of regional) sources.set(recipe.targetGearId, {kind:'regional',dungeonId:recipe.sourceDungeonId});
  for (const recipe of raid) sources.set(recipe.targetGearId, {kind:isRaidFlipGear(recipe.targetGearId) ? 'raid' : 'exchange'});
  return gear.map((item) => sources.has(item.id) ? {...item, dropSource:sources.get(item.id)} : item);
}

export function isRaidFlipGear(id: string): boolean {
  return id.startsWith('m4_savior_') || id.startsWith('m4_avarice_');
}

export function isSelectorWeapon(item: GearTemplate): boolean {
  return item.slot === 'weapon' && item.rarity === 'epic' && item.levelReq === 85 && !item.id.startsWith('m4_shengyao_');
}

export function fieldGearPool(gear: GearTemplate[], dungeon: DungeonDefinition, boss: boolean, rules: WeaponRules) {
  return gear.filter((item) => {
    if (rules >= 10 && item.dropSource) {
      return boss && item.dropSource.kind === 'regional' && item.dropSource.dungeonId === dungeon.id;
    }
    return item.levelReq <= dungeon.recommendedLevel[1] + 2;
  });
}

export function flipGearPools(gear: GearTemplate[], dungeon: DungeonDefinition, rules: WeaponRules) {
  const free = fieldGearPool(gear,dungeon,false,rules).filter((g) => g.rarity !== 'epic');
  const good = (g: GearTemplate) => g.rarity === 'rare' || g.rarity === 'unique' || g.rarity === 'legendary';
  const high = free.filter(good);
  const bonus = high.length ? high : gear.filter((g) => good(g) && (rules < 10 || !g.dropSource))
    .sort((a,b) => a.levelReq-b.levelReq).slice(0,4);
  return {free,bonus};
}

export function canReceiveHellFragments(item: GearTemplate, balance: number) {
  return !item.dropSource || (balance > 0 && balance < 100);
}

// Category budgets apply to the available pool, not to each template.
// Redistribute the budget when a category is absent. Endgame pieces are
// favoured within their category, then the wish multiplier is applied.
export function endgameWeights(pool:readonly GearTemplate[], wishes:ReadonlySet<string>=new Set()) {
  const budget={weapon:35,armor:40,accessory:25};
  const total={weapon:0,armor:0,accessory:0};
  const weight=(g:GearTemplate)=>g.levelReq===85?4:1;
  for(const item of pool)total[item.slot]+=weight(item);
  return pool.map(item=>budget[item.slot]*weight(item)/total[item.slot]*(wishes.has(item.id)?2.5:1));
}

export function pickWeighted(pool:readonly GearTemplate[],weights:readonly number[],rng:SeededPRNG){
  let roll=rng.nextFloat()*weights.reduce((sum,n)=>sum+n,0);
  for(let i=0;i<pool.length;i++){
    roll-=weights[i];
    if(roll<=0)return pool[i];
  }
  return pool[pool.length-1];
}

const legacyOutfits=new Map(previousOutfits.map(g=>[g.id,g]));
// The universally issued novice coat remains neutral for all jobs and replays.
const untypedTops=new Set(['m1_arm_grand_flores_plate','m2_arm_borodin_plate_50','m2_epic_shadow_armor_55']);
// Keep the RNG order of old room checkpoints. All field, flip and abyss
// draws use this catalog before applying their source/level filters.
export function catalogForRules(gear:GearTemplate[],rules:WeaponRules,edition:1|2|3=3){
  if(rules<36 || edition<3)gear=gear.filter(g=>!wishAffixes.has(g.id));
  if(rules<35 || edition<2)gear=gear.filter(g=>!expandedSetPieceIds.has(g.id) && !isTypedShengyao(g.id) &&
    !classEpicIds.has(g.id) && !elementalEchoes.has(g.id)).map(g=>untypedTops.has(g.id)?{...g,armorMaterial:undefined}:g);
  if(rules<32)gear=gear.filter(g=>!g.id.startsWith('tide85_forge_')&&!g.id.startsWith('dawn85_'));
  if(rules<31)gear=gear.filter(g=>!g.id.startsWith('road_')).map(g=>legacyOutfits.get(g.id)??g);
  if(rules<30)gear=gear.filter(g=>!g.id.startsWith('outfit_'));
  if(rules>=24)return gear;
  return gear.filter(g=>g.dropSource?.kind!=='starter' && (rules>=23 || !isNewAntonGear(g.id)) && (rules>=22 || !isNewEpicPiece(g.id)));
}

// A new weapon skin must never buy its category another entry in the lottery.
// Split each budget among physical slots before comparing templates in that slot.
export function slotWeights(pool:readonly GearTemplate[],level:number,wishes:ReadonlySet<string>=new Set(),
  allowed?:readonly WeaponSubType[],owned:ReadonlySet<string>=new Set()){
  const groups={weapon:new Set<string>(),armor:new Set<string>(),accessory:new Set<string>()};
  const budget={weapon:18,armor:44,accessory:38};
  const totals=new Map<string,number>();
  const weights=pool.map(g=>{
    const slot=gearSlot(g);
    groups[g.slot].add(slot);
    const delta=level-g.levelReq;
    const fit=g.weaponSubType && allowed && !allowed.includes(g.weaponSubType) ? .025 : 1;
    const weight=fit*(owned.has(g.id) ? .3 : 1)*Math.pow(.5,Math.abs(delta)/(delta>=0?9:5));
    totals.set(slot,(totals.get(slot)??0)+weight);
    return weight;
  });
  return pool.map((g,i)=>budget[g.slot]/groups[g.slot].size*weights[i]/totals.get(gearSlot(g))!*(wishes.has(g.id)?2.5:1));
}

/** The per-template penalty alone allowed dozens of off-class templates
 * to crowd out jobs with a single weapon type. Cap their combined share
 * inside the weapon budget, then honor explicit wishes (including alts). */
export function abyssWeights(pool:readonly GearTemplate[],level:number,allowed:readonly WeaponSubType[],
    wishes:ReadonlySet<string>=new Set()){
  const weights=slotWeights(pool,level,undefined,allowed);
  let usable=0,other=0;
  pool.forEach((item,i)=>{
    if(!item.weaponSubType)return;
    if(allowed.includes(item.weaponSubType))usable+=weights[i];
    else other+=weights[i];
  });
  const total=usable+other;
  const limit=usable>0 && other>total*.1;
  return weights.map((weight,i)=>{
    const {weaponSubType,id}=pool[i];
    if(limit && weaponSubType){
      weight*=allowed.includes(weaponSubType)?total*.9/usable:total*.1/other;
    }
    return weight*(wishes.has(id)?2.5:1);
  });
}

const odds:Record<GearRarity,number>={common:21,uncommon:32,rare:29,unique:12,legendary:5,epic:1};
export interface LootContext {
  profile:PlayerCampaignProfile;
  stageLevel:number;
  rules?:number;
  mastery?:GearTemplate['armorMaterial'];
  allowed:readonly WeaponSubType[];
  pending?:readonly OwnedGearInstance[];
}
type Source='field'|'free'|'gold'|'cache';
function value(g:GearTemplate|OwnedGearInstance){
  return Math.max(g.physAtk,g.magAtk)+.45*g.indepAtk+.62*g.str+3.5*g.critPct+(g.hpBonus??0)/45;
}

/** Used by both the draw and the dungeon card. At Lv.1 a paid roll may
 * start above the character's level, but it should still fit their class. */
export function journeyGearPool(pool:GearTemplate[],level:number,stageLevel:number,
    allowed:readonly WeaponSubType[],source:Source){
  const compatible=pool.filter(g=>!g.weaponSubType||allowed.includes(g.weaponSubType));
  if(!compatible.length)return pool;
  const wearable=compatible.filter(g=>g.levelReq<=level);
  if(!wearable.length){
    const earliest=Math.min(...compatible.map(g=>g.levelReq));
    return compatible.filter(g=>g.levelReq===earliest);
  }
  const floor=Math.min(level,stageLevel)-(source==='field'?14:9);
  const near=wearable.filter(g=>g.levelReq>=floor);
  return near.length?near:wearable;
}

/** Pick among items of a similar level. Preserve slot budgets across different
 * numbers of catalogue entries. Missing slots precede upgrades on settlement. */
function pickFittedGear(pool:GearTemplate[],rng:SeededPRNG,ctx:LootContext,source:Source,freeCard?:GearTemplate){
  const {profile:p,allowed}=ctx;
  const level=Math.min(p.level,ctx.stageLevel);
  let suited=journeyGearPool(pool,p.level,ctx.stageLevel,allowed,source);
  const previous=source==='free'?p.recentFreeCards:undefined;
  const last=previous?.at(-1);
  if(previous&&last){
    // The previous card might have been exchanged rather than placed in
    // inventory. Rotate across offers even after selling or dismantling.
    const different=suited.filter(g=>!previous.some(card=>card.id===g.id));
    if(different.length)suited=different;
    if(previous.at(-2)?.slot===last.slot){
      const rotated=suited.filter(g=>gearSlot(g)!==last.slot);
      if(rotated.length)suited=rotated;
    }
  }

  const current=new Map<string,number>(),seen=new Set<string>();
  const worn=[...Object.values(p.extendedEquipped??{}),...Object.values(p.equipped)].filter((g):g is OwnedGearInstance=>!!g);
  const items=[...p.inventory,...(ctx.pending??[])];
  for(const g of [...worn,...items,...(freeCard?[freeCard]:[])]){
    if(g.levelReq>p.level||g.weaponSubType&&!allowed.includes(g.weaponSubType))continue;
    const key=gearSlot(g);
    seen.add('templateId' in g?g.templateId:g.id);
    current.set(key,Math.max(current.get(key)??0,value(g)));
  }
  const recent=items.slice(-6).map(g=>gearSlot(g));
  const earned=source!=='field';

  const missing=suited.filter(g=>g.slot!=='weapon'&&!current.has(gearSlot(g)));
  let bag=suited;
  if(missing.length&&(earned||rng.chance(.64)))bag=missing;
  else if(earned){
    const equipped=new Map(worn.map(g=>[gearSlot(g),g]));
    const gain=suited.filter(g=>{
      const prior=equipped.get(gearSlot(g));
      return !prior || (value(g)>value(prior)*1.025 && !seen.has(g.id));
    });
    const fresh=suited.filter(g=>!seen.has(g.id));
    // When every direct upgrade has dropped, retain a trade-off (e.g.
    // more HP for less attack) before offering an all-negative item.
    const trade=fresh.filter(g=>{
      const prior=equipped.get(gearSlot(g));
      return !prior || g.str>prior.str || g.critPct>prior.critPct || (g.hpBonus??0)>(prior.hpBonus??0) ||
        g.physAtk>prior.physAtk || g.magAtk>prior.magAtk || g.indepAtk>prior.indepAtk;
    });
    if(gain.length)bag=gain;
    else if(trade.length)bag=trade;
    else if(fresh.length)bag=fresh;
    if(freeCard&&bag.some(g=>gearSlot(g)!==gearSlot(freeCard)))
      bag=bag.filter(g=>gearSlot(g)!==gearSlot(freeCard));
  }
  if(last && bag.some(g=>gearSlot(g)!==last.slot))bag=bag.filter(g=>gearSlot(g)!==last.slot);
  const groups=new Map<GearRarity,GearTemplate[]>();
  for(const g of bag){
    const same=groups.get(g.rarity);
    if(same)same.push(g);else groups.set(g.rarity,[g]);
  }
  const tiers=[...groups.values()],dup=recent.filter(k=>k==='weapon').length;
  // Do not let a weapons-only tier bypass rotation after a run of swords.
  const tierWeight=tiers.map(gs=>{
    const gap=Math.max(0,level-Math.max(...gs.map(g=>g.levelReq))-4);
    const stale=gs.every(g=>g.slot==='weapon') && dup>=2 ? .15 : 1;
    return odds[gs[0].rarity]*Math.pow(.5,gap/5)*stale;
  });
  const chosen=pickWeighted(tiers.map(g=>g[0]),tierWeight,rng);
  const same=groups.get(chosen.rarity)!;
  const weights=slotWeights(same,level,undefined,allowed,seen).map((weight,i)=>{
    const g=same[i],k=gearSlot(g);
    const streak=recent.filter(s=>s===k).length;
    const repeat=recent.at(-1)===k ? .25 : 1;
    const native=g.armorMaterial===ctx.mastery&&g.armorMaterial?1.32:1;
    const shortage=(current.get(k)??0)<value(g)*.86?1.45:1;
    return weight*native*shortage*repeat*Math.pow(.54,streak)*(g.slot==='weapon' ? .83 : 1);
  });
  return pickWeighted(same,weights,rng);
}

export function pickCampaignGear(pool:GearTemplate[],rng:SeededPRNG,ctx:LootContext,
    source:'field'|'free'|'gold'|'cache',freeCard?:GearTemplate):GearTemplate {
  if((ctx.rules??31)>=31)return pickFittedGear(pool,rng,ctx,source,freeCard);
  const {profile,stageLevel,allowed}=ctx;
  const level=Math.min(profile.level,stageLevel);
  const slots=new Set<string>(),ids=new Set<string>();
  for(const item of [...Object.values(profile.extendedEquipped??{}),...profile.inventory,...(ctx.pending??[])]){
    if(!item)continue;
    ids.add(item.templateId);
    if(item.levelReq<=profile.level)slots.add(gearSlot(item));
  }
  if(freeCard){ids.add(freeCard.id);slots.add(gearSlot(freeCard));}
  const wearable=pool.filter(g=>g.levelReq<=profile.level && (!g.weaponSubType || allowed.includes(g.weaponSubType)));
  const missing=wearable.filter(g=>g.slot!=='weapon' && !slots.has(gearSlot(g)));
  const fill=missing.length>0 && (source==='cache'||source==='free'||rng.chance(.55));
  const candidates=fill?missing:wearable.length?wearable:pool;
  const grouped=new Map<GearRarity,GearTemplate[]>();
  for(const g of candidates){
    const group=grouped.get(g.rarity);
    if(group)group.push(g);else grouped.set(g.rarity,[g]);
  }
  // Retire outgrown quality bands gradually. Avoid pulling a Lv.1 common coat
  // just because 43 weapon variants happen to be available in that tier.
  const tiers=[...grouped.values()];
  const selected=pickWeighted(tiers.map(group=>group[0]),tiers.map(group=>{
    const gap=Math.max(0,level-Math.max(...group.map(g=>g.levelReq))-8);
    return odds[group[0].rarity]*Math.pow(.5,gap/6);
  }),rng);
  const same=grouped.get(selected.rarity)!;
  return pickWeighted(same,slotWeights(same,level,undefined,allowed,ids),rng);
}

export const isNewEpicPiece=(id:string)=>id.startsWith('tide85_');
export function pickEndgameGear(pool:GearTemplate[],rng:SeededPRNG){
  // Preserve the rarity and dedicated-source selection; only rebalance the
  // ordinary items in that tier. A reserved item can never leak into this draw.
  const base=pool[rng.nextInt(0,pool.length-1)];
  if(base.dropSource)return base;
  const same=pool.filter(g=>!g.dropSource && g.rarity===base.rarity);
  return pickWeighted(same,endgameWeights(same),rng);
}
