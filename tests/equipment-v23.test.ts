import {describe,it,expect} from 'vitest';
import {loadM1CampaignData,loadValidatedGameData,createStarterProfile,createEmptyRawInput,DungeonRunEngine,
  claimAvailableHonors,honorGear,instantiateGear,equipGearToExtendedSlot,attemptKiriReinforce,previewKiriReinforce,
  attemptJunRefine,SeededPRNG,MemoryStorageAdapter,DualSlotSaveManager,preRollAntonHeartFlip,
  craftAntonGear,claimAntonPiece,upgradeAntonPiece,JOB_LABELS_CN,gearSlot,buildArenaMatchDungeon,
  COMBAT_TWELVE_SLOTS,type PlayerCampaignProfile,type WeaponRules} from '@core/index';
import {gearEffect,weaponAttack} from '@core/weaponAttack';
import {specialSets} from '@core/specialSets';
import {gearComparison} from '@core/gearReview';
import {savePlan,planPreview} from '@core/equipmentPlans';
import {gearURL,weaponArtId} from '@render/worldLooks';
import {avariceUpgrades,giantSet,isNewAntonGear,masterStone,upgradeTargets} from '@core/antonEquipment';
import {relicTypes} from '@core/relics';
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
function run(p:PlayerCampaignProfile,rules:WeaponRules=23,arena=false){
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


describe('Expedition equipment · rule 23',()=>{
  it('awards stats to zero-roll legacy honors only when worn, never twice, and keeps old runs and duels unchanged',()=>{
    const p=hero();
    p.clearedDungeons=world.dungeons.map(d=>d.id);
    const before=weaponAttack(p,world,p.equipped.weapon),hp=run(p).player.maxHp;
    const damage=strike(p,22),duel=run(p,23,true).player.maxHp;
    expect(claimAvailableHonors(p)).toEqual({claimed:4,equipped:4});
    for(const def of honorGear){
      const g=p.extendedEquipped![gearSlot(def)]!;
      g.specialText='纪念外观 · 不影响战斗数值';
      expect(gearEffect(g)).toContain('+');
      expect(previewKiriReinforce(p.materials,g)).toBeNull();
      expect(attemptKiriReinforce(p,g,new SeededPRNG(4))).toMatchObject({executed:false,charged:[]});
    }
    const sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    sm.saveProfile(p);
    const old=sm.loadProfile().data!;
    const current=weaponAttack(old,world,old.equipped.weapon);
    expect(current.bonus).toMatchObject({hp:800,crit:2,attack:24,str:75,element:12});
    for(const key of ['physAtk','magAtk','indepAtk'] as const)expect(current[key]-before[key]).toBe(24);
    expect(run(old).player.maxHp-hp).toBe(800);
    expect(run(old,22).player.maxHp).toBe(hp);
    expect(run(old,23,true).player.maxHp).toBe(duel);
    expect(strike(old,22)).toBe(damage);
    expect(strike(old,23)).toBeGreaterThan(damage);
    const pet=old.extendedEquipped!.creature!;
    old.extendedEquipped!.creature=null;
    old.inventory.push(pet);
    expect(run(old).player.maxHp-hp).toBe(500);
    expect(gearComparison(old,pet,world).rows.find(r=>r.label==='物攻')?.delta).toBe(24);
  });

  it('targets each combat slot and spends the quoted fee at a pity breakthrough, rejecting detached copies',()=>{
    const p=hero(),rng=new SeededPRNG(1);
    const items=[p.equipped.weapon!,p.equipped.armor!,
      ...world.gearPool.filter(g=>g.id.startsWith('trail_75_')).map(g=>wear(p,g.id))];
    expect(new Set(items.map(gearSlot))).toEqual(new Set(COMBAT_TWELVE_SLOTS));
    for(const item of items){
      Object.assign(p.materials,{gold:56000,bossCatalysts:2,furnaceCoals:42});
      Object.assign(item,{reinforceLevel:14,peakReinforceLevel:14,soulPityPct:90});
      const quote=previewKiriReinforce(p.materials,item)!;
      expect(attemptKiriReinforce(p,{...item},rng)).toMatchObject({executed:false,charged:[]});
      expect(attemptKiriReinforce(p,item,rng)).toMatchObject({succeeded:true,newLevel:15,charged:quote.costs});
      expect(p.materials).toMatchObject({gold:0,furnaceCoals:0,bossCatalysts:0});
      if(item.slot!=='weapon')expect(attemptJunRefine(p,item,rng).executed).toBe(false);
    }
    expect(run(p).gearBonus).toMatchObject({physical:200,magical:180,str:120,attack:80});
    expect(run(p,22).gearBonus).toMatchObject({physical:0,magical:0,str:0,attack:0});
    expect(run(p,23,true).gearBonus).toMatchObject({physical:0,magical:0,str:0,attack:0});
    const comparison=gearComparison(p,make('trail_45_shoes'),world);
    expect(comparison.rows.find(r=>r.label==='物理减伤')?.delta).toBe(-4);
    const old=weaponAttack(p,world,p.equipped.weapon,22);
    const now=weaponAttack(p,world,p.equipped.weapon);
    expect(now.physAtk-old.physAtk).toBe(80);
    expect(now.indepAtk-old.indepAtk).toBe(80);
    expect(strike(p,23)).toBeGreaterThan(strike(p,22));
  });

  it('applies only the relevant guard type to direct hits, without counting mirrors twice',()=>{
    const p=hero();
    p.equipped.armor!.reinforceLevel=15;
    wear(p,'trail_75_bracelet').reinforceLevel=15;
    const take=(icon:string,rules:WeaponRules)=>{
      const r=run(p,rules),e=r.enemies[0];
      r.enemies.splice(1);
      Object.assign(e,{x:600,y:390,atkPower:1000,aiMoveIcon:icon,aiMoveShape:'rect',aiState:'active_attack',
        aiMoveOffsetX:0,aiMoveHalfW:80,aiMoveHalfY:90,aiMoveZMax:128,aiTick:0,aiHitLanded:false});
      Object.assign(r.player,{x:605,y:390,invulnTicks:0});
      const hp=r.player.hp;
      r.step(createEmptyRawInput());
      return hp-r.player.hp;
    };
    expect(take('fist',22)).toBe(1000);
    expect(take('fist',23)).toBe(960);
    expect(take('shockwave',23)).toBe(940);
  });

  it('covers every class and all unique weapons without letting raid items leak into field or old flips',()=>{
    const market=world.antonRecipes.map(r=>template(r.targetGearId));
    const saviors=market.filter(g=>g.id.startsWith('m4_savior_'));
    expect(saviors).toHaveLength(43);
    expect(new Set(saviors.map(g=>g.weaponSubType))).toEqual(new Set(relicTypes));
    for(const meta of Object.values(JOB_LABELS_CN))expect(meta.allowedWeapons.some(sub=>saviors.some(g=>g.weaponSubType===sub))).toBe(true);
    const shengyao=market.filter(g=>g.id.startsWith('m4_shengyao_'));
    expect(shengyao).toHaveLength(43);
    expect(new Set(shengyao.map(g=>g.weaponSubType))).toEqual(new Set(relicTypes));
    expect(market).toHaveLength(100);
    expect(new Set(market.map(g=>g.id)).size).toBe(market.length);
    for(const g of market){
      expect(g.dropSource).toBeTruthy();
      expect(existsSync('public'+gearURL(g.id)),g.id).toBe(true);
      if(g.weaponSubType)expect(weaponArtId(g.id,g.weaponSubType)).toBe(g.id);
    }
    const rng=new SeededPRNG(916),old=new SeededPRNG(916);
    let drops=0,weapons=0;
    const legacy=market.filter(g=>!isNewAntonGear(g.id));
    const ref=new SeededPRNG(916);
    for(let i=0;i<6000;i++){
      const flip=preRollAntonHeartFlip(rng,market,''+i);
      if(flip.bonusEpic){
        drops++;
        if(flip.bonusEpic.slot==='weapon')weapons++;
        expect(template(flip.bonusEpic.templateId).dropSource?.kind).toBe('raid');
      }
      const past=preRollAntonHeartFlip(old,market,''+i,22);
      expect(past.bonusEpic?.templateId).toBe(preRollAntonHeartFlip(ref,legacy,''+i,22).bonusEpic?.templateId);
    }
    expect(drops/6000).toBeGreaterThan(.29);expect(drops/6000).toBeLessThan(.35);
    expect(weapons/drops).toBeGreaterThan(.45);expect(weapons/drops).toBeLessThan(.55);
  });

  it('offers one first-clear choice retroactively and validates all five upgrade paths including the two stones',()=>{
    for(const [base,upgraded] of avariceUpgrades){
      const p=hero();
      expect(claimAntonPiece(p,base,world.gearPool)).toBeNull();
      p.antonRaidClears=4;
      expect(claimAntonPiece(p,upgraded,world.gearPool)).toBeNull();
      const g=claimAntonPiece(p,base,world.gearPool)!;
      expect(claimAntonPiece(p,base,world.gearPool)).toBeNull();
      const slot=gearSlot(g);
      expect(equipGearToExtendedSlot(p,g.uid).success).toBe(true);
      savePlan(p,0,'首通');
      const investment={uid:g.uid,reinforceLevel:10,peakReinforceLevel:12,soulPityPct:93,
        enchantCardId:['subEquip','magicStone'].includes(slot)?'card_anton_heart':'card_lotus_apostle'};
      Object.assign(g,investment);
      Object.assign(p.materials,{gold:59999,antonSoulFragments:5});
      expect(upgradeAntonPiece(p,g,world.gearPool).success).toBe(false);
      expect(p.materials.antonSoulFragments).toBe(5);
      p.materials.gold++;
      expect(upgradeAntonPiece(p,{...g},world.gearPool).success).toBe(false);
      expect(upgradeAntonPiece(p,g,world.gearPool,'m4_shengyao_triumph_85').success).toBe(false);
      expect(upgradeAntonPiece(p,g,world.gearPool).success).toBe(true);
      expect(g).toMatchObject({...investment,templateId:upgraded});
      expect(p.materials).toMatchObject({gold:0,antonSoulFragments:0});
      expect(upgradeAntonPiece(p,g,world.gearPool).success).toBe(false);
      const sm=new DualSlotSaveManager(new MemoryStorageAdapter());
      sm.saveProfile(p);const cold=sm.loadProfile().data!;
      expect(cold.extendedEquipped![slot]).toMatchObject({...investment,templateId:upgraded});
      expect(planPreview(cold,0)).toMatchObject({errors:[],changes:[]});
      expect(claimAntonPiece(cold,base,world.gearPool)).toBeNull();
      if(slot==='magicStone'){
        expect(run(cold).gearBonus.element).toBe(45);
        expect(upgradeTargets(base)).toEqual([upgraded,masterStone]);
        const second=make(base);p.inventory.push(second);
        Object.assign(p.materials,{gold:60000,antonSoulFragments:5});
        expect(upgradeAntonPiece(p,second,world.gearPool,masterStone).success).toBe(true);
        expect(second).toMatchObject({templateId:masterStone,str:245,hpBonus:2200});
      }
    }
  });

  it('converts one of three Giant pieces at the correct price and drops its set bonus',()=>{
    const p=hero();
    Object.assign(p.materials,{gold:220000,antonSoulFragments:22});
    for(const id of giantSet.keys()){
      const rec=world.antonRecipes.find(r=>r.targetGearId===id)!;
      expect(craftAntonGear(p,{...rec,materialCost:0},world.gearPool).success).toBe(false);
      const paid=craftAntonGear(p,rec,world.gearPool);
      expect(paid.success,paid.reason).toBe(true);
      const item=paid.item!;
      expect(equipGearToExtendedSlot(p,item.uid).success).toBe(true);
    }
    expect(specialSets(p)).toMatchObject({cooldown:10,skill:10});
    expect(run(p).gearBonus.element).toBe(18);
    const piece=p.extendedEquipped!.necklace!;
    expect(upgradeAntonPiece(p,piece,world.gearPool).success).toBe(true);
    expect(p.materials).toMatchObject({gold:0,antonSoulFragments:0});
    expect(specialSets(p)).toMatchObject({cooldown:0,skill:0});
    expect(run(p).gearBonus.element).toBe(0);
    expect(p.epicEncyclopediaUnlocked).toEqual([piece.templateId]);
  });
});
