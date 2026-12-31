import {describe,it,expect} from 'vitest';
import {loadM1CampaignData,loadValidatedGameData,createStarterProfile,createEmptyRawInput,DungeonRunEngine,
  claimAvailableHonors,honorGear,instantiateGear,equipGearToExtendedSlot,applyMonsterCardEnchant,
  exchangeSetPiece,craftEpicFromFragments,rollVeryHardHellDrop,SeededPRNG,MemoryStorageAdapter,DualSlotSaveManager,
  gearSlot,buildArenaMatchDungeon,COMBAT_TWELVE_SLOTS,type PlayerCampaignProfile,type WeaponRules} from '@core/index';
import {epicSets,newEpicPieces,epicSetBonuses} from '@core/epicSets';
import {catalogForRules,endgameWeights,fieldGearPool,flipGearPools,isNewEpicPiece,pickEndgameGear} from '@core/gearSources';
import {canEnchant} from '@core/enchanting';
import {weaponAttack} from '@core/weaponAttack';
import {gearComparison} from '@core/gearReview';
import {gearURL} from '@render/worldLooks';
import {existsSync} from 'node:fs';

const world=loadM1CampaignData(),core=loadValidatedGameData();
const template=(id:string)=>world.gearPool.find(g=>g.id===id)!;
const make=(id:string,uid=id)=>instantiateGear(template(id),uid);
function hero(){
  const p=createStarterProfile(world.gearPool);
  p.level=85;p.jobId='weapon_master';p.awakeningTier=3;
  return p;
}
function wear(p:PlayerCampaignProfile,id:string){
  const gear=make(id);p.inventory.push(gear);
  expect(equipGearToExtendedSlot(p,id).success,id).toBe(true);
  return gear;
}
function run(p:PlayerCampaignProfile,rules:WeaponRules=22,arena=false){
  return new DungeonRunEngine({profile:structuredClone(p),m1Data:world,coreData:core,seed:80523,
    weaponRules:rules,dungeon:arena?buildArenaMatchDungeon(1):world.dungeonById.lorien_1,isArenaMatch:arena,difficulty:'normal'});
}
function strike(p:PlayerCampaignProfile,rules:WeaponRules){
  const r=run(p,rules);
  r.enemies.splice(1);
  const e=r.enemies[0];
  e.def={...e.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(e,{x:668,y:390,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
  Object.assign(r.player,{x:600,y:390,facing:1});
  for(let i=0;i<130;i++)r.step({...createEmptyRawInput(),attack:i===0});
  expect(r.totalDamageDealt).toBeGreaterThan(0);
  return r.totalDamageDealt;
}

describe('85 endgame loot',()=>{
  it('balances categories, scales the wish independently and favours capped gear within each group',()=>{
    const pool=world.epicPool.filter(g=>!g.dropSource);
    const weights=endgameWeights(pool),wish=endgameWeights(pool,new Set([pool[0].id]));
    for(const [slot,pct] of [['weapon',35],['armor',40],['accessory',25]] as const){
      expect(pool.reduce((sum,item,i)=>sum+(item.slot===slot?weights[i]:0),0)).toBeCloseTo(pct);
      const high=pool.findIndex(g=>g.slot===slot&&g.levelReq===85),low=pool.findIndex(g=>g.slot===slot&&g.levelReq<85);
      expect(weights[high]/weights[low]).toBeCloseTo(4);
    }
    expect(wish[0]).toBeCloseTo(weights[0]*2.5);
    expect(wish.slice(1)).toEqual(weights.slice(1));
  });
  it('keeps rule 21 draws identical to the previous catalog and keeps dedicated drops separate',()=>{
    const original=world.epicPool.filter(g=>!isNewEpicPiece(g.id));
    const a=new SeededPRNG(382),b=new SeededPRNG(382),p=hero();
    const reserved=new Set(world.epicPool.filter(g=>g.dropSource).map(g=>g.id));
    for(let i=0;i<100;i++){
      const old=rollVeryHardHellDrop(p,original,a,'probe',21);
      expect(rollVeryHardHellDrop(p,world.epicPool,b,'probe',21)).toEqual(old);
      expect(a.getState()).toBe(b.getState());
      expect(Object.keys(old.fragmentsGained).some(id=>reserved.has(id)||isNewEpicPiece(id))).toBe(false);
    }
    const current=new SeededPRNG(501);
    const stage=world.dungeonById.ps_grandine;
    const v22=catalogForRules(world.gearPool,22);
    const {free,bonus}=flipGearPools(v22,stage,22);
    for(const pool of [free,bonus]){
      for(let i=0;i<100;i++){
        const item=pickEndgameGear(pool,current);
        expect(item.dropSource).toBeUndefined();
        expect(item.rarity).not.toBe('epic');
      }
    }
    expect(fieldGearPool(v22,stage,false,22).filter(g=>isNewEpicPiece(g.id))).toHaveLength(22);
  });
  it('pays for named pieces once, respects level, currency and source, and preserves the fragment route',()=>{
    const p=hero(),target=template('tide85_storm_shoulder');
    p.materials.uniqueSouls=20;p.materials.gold=120000;
    p.level=84;expect(exchangeSetPiece(p,target).success).toBe(false);
    p.level=85;
    expect(exchangeSetPiece(p,template('m4_avarice_bracelet_85')).success).toBe(false);
    p.materials.gold--;expect(exchangeSetPiece(p,target).success).toBe(false);
    p.materials.gold++;
    expect(exchangeSetPiece(p,target).success).toBe(true);
    expect(p.materials).toMatchObject({gold:0,uniqueSouls:0});
    expect(exchangeSetPiece(p,target).success).toBe(false);
    expect(p.inventory.filter(g=>g.templateId===target.id)).toHaveLength(1);
    p.epicFragments![target.id]=100;p.materials.gold=12000;
    expect(craftEpicFromFragments(p,target).success).toBe(true);
    expect(p.epicFragments![target.id]).toBe(0);
    expect(p.materials.gold).toBe(0);
  });
  it('counts canonical slots, older core chest pieces and full bonuses, excluding arena and previous rules',()=>{
    expect(epicSets).toHaveLength(16);expect(newEpicPieces).toHaveLength(66);
    for(const [index,set] of epicSets.entries()){
      const p=hero();
      for(const [i,id] of set.ids.entries()){
        const g=wear(p,id);expect(gearSlot(g)).toBe(set.slots[i]);
        expect(existsSync('public'+gearURL(id))).toBe(true);
        const bonus=epicSetBonuses(p);
        expect(bonus.counts[index]).toBe(i+1);
        expect(bonus[set.first.stat]).toBe(i+1>=Math.ceil(set.ids.length/2)?set.first.value:0);
        expect(bonus[set.full.stat]).toBe(i+1===set.ids.length?set.full.value:0);
      }
      expect(run(p,35).specialBonuses.epic.counts[index]).toBe(set.ids.length);
      expect(run(p,21).specialBonuses.epic.labels).toEqual([]);
      expect(run(p,22,true).specialBonuses.epic.labels).toEqual([]);
    }
    const p=hero();for(const id of epicSets[1].ids)wear(p,id);
    expect(run(p).player.maxHp-run(p,21).player.maxHp).toBe(650);
    expect(epicSetBonuses(p,make('trail_75_shoes')).skill).toBe(0);
    expect(epicSetBonuses(p).skill).toBe(10);
  });
});

describe('owned targets and old progression',()=>{
  it('covers every combat slot, refuses detached items and same cards, and never enchants cosmetics',()=>{
    for(const slot of COMBAT_TWELVE_SLOTS){
      const g=world.gearPool.find(t=>gearSlot(t)===slot)!;
      expect(world.monsterCards.some(card=>canEnchant(instantiateGear(g,'one'),card)),slot).toBe(true);
    }
    const p=hero(),target=make('tide85_shell_ring'),card=world.cardById.card_delezie_dark;
    p.ownedCards[card.id]=2;
    expect(applyMonsterCardEnchant(p,target,card).success).toBe(false);
    p.inventory.push(target);
    expect(applyMonsterCardEnchant(p,target,card).success).toBe(true);
    expect(applyMonsterCardEnchant(p,target,card).success).toBe(false);
    expect(p.ownedCards[card.id]).toBe(1);
    for(const h of honorGear)for(const card of world.monsterCards)expect(canEnchant(make(h.id),card)).toBe(false);
  });
  it('applies multi-slot numbers once per UID, retains weapon-only imbue and survives cold restore',()=>{
    const p=hero(),shoes=wear(p,'tide85_storm_shoes'),ring=wear(p,'tide85_shell_ring'),stone=wear(p,'tide85_helm_magicStone');
    const base=weaponAttack(p,world,p.equipped.weapon);
    const old=strike(p,21),normal=strike(p,22);
    for(const [g,id] of [[shoes,'card_borodin_king'],[ring,'card_delezie_dark'],[stone,'card_ferman_grandine']] as const){
      p.ownedCards[id]=1;
      expect(applyMonsterCardEnchant(p,g,world.cardById[id]).success).toBe(true);
    }
    expect(weaponAttack(p,world,p.equipped.weapon,21).physAtk).toBe(base.physAtk);
    const next=weaponAttack(p,world,p.equipped.weapon);
    expect(next.physAtk-base.physAtk).toBe(26+35+45);
    expect(next.magAtk-base.magAtk).toBe(45);
    expect(next.enchant).toMatchObject({str:70,int:32,dark:20,fire:20});
    expect(next.weaponCard).toBeNull();
    expect(strike(p,21)).toBe(old);
    expect(strike(p,22)).toBeGreaterThan(normal);
    expect(gearComparison(p,make('trail_75_ring'),world).rows.find(r=>r.label==='火强')?.delta).toBe(-20);
    const sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    sm.saveProfile(p);const cold=sm.loadProfile().data!;
    expect(weaponAttack(cold,world,cold.equipped.weapon)).toEqual(next);
  });
  it('claims retroactively, leaves worn cosmetics alone, and grants each reward only once',()=>{
    const p=hero();
    expect(claimAvailableHonors(p).claimed).toBe(0);
    p.clearedDungeons=world.dungeons.map(d=>d.id);
    const other=make('honor_title','other-character');
    p.extendedEquipped!.title=other;
    expect(claimAvailableHonors(p)).toEqual({claimed:4,equipped:3});
    expect(p.extendedEquipped!.title).toBe(other);
    expect(p.inventory.some(g=>g.templateId==='honor_title')).toBe(true);
    expect(claimAvailableHonors(p).claimed).toBe(0);
    expect(new Set(honorGear.map(g=>gearURL(g.id))).size).toBe(4);
  });
});
