import {existsSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {
  ARMOR_FIVE_SLOTS, JOB_LABELS_CN, buildArenaMatchDungeon, convertArmorMaterialByUid,
  craftEpicFromFragments, createStarterProfile, DungeonRunEngine, equipGearToExtendedSlot,
  exchangeSetPiece, gearSlot, loadM1CampaignData, loadValidatedGameData,
  openEpic85WeaponSelectorBox, resolveHellWishes, rollVeryHardHellDrop, SeededPRNG,
  type ClassId, type PlayerCampaignProfile,
} from '@core/index';
import {epicSets, SET_EXCHANGE} from '@core/epicSets';
import {abyssWeights, catalogForRules, fieldGearPool, isSelectorWeapon} from '@core/gearSources';
import {gearGoal} from '@core/gearGoal';
import {orderHarborGear, startingWeapons} from '@core/harborWorkshop';
import {relicTypes} from '@core/relics';
import {gearURL, weaponArtId} from '@render/worldLooks';

const coreData=loadValidatedGameData(), m1Data=loadM1CampaignData();
const {gearPool,epicPool,dungeonById}=m1Data;
const template=(id:string)=>gearPool.find(g=>g.id===id)!;
const forge=epicSets.find(s=>s.key==='forge')!;
const classes=Object.keys(coreData.classPacks) as ClassId[];
const abyss=epicPool.filter(g=>!g.dropSource);
function hero(job:ClassId='berserker'){
  const p=createStarterProfile(gearPool,job);
  p.level=85;
  return p;
}
function enter(profile:PlayerCampaignProfile,arena=false){
  return new DungeonRunEngine({coreData,m1Data,profile,difficulty:'normal',seed:8123,
    dungeon:arena?buildArenaMatchDungeon(1):dungeonById.lorien_1,isArenaMatch:arena});
}

describe('V32 obtainable equipment',()=>{
  it('covers all 16 slots, every native armor and each primary and secondary weapon type with local art',()=>{
    expect(new Set(gearPool.map(g=>g.id)).size).toBe(gearPool.length);
    expect(new Set(gearPool.map(gearSlot)).size).toBe(16);
    expect(gearPool.filter(g=>!existsSync('public'+gearURL(g.id))).map(g=>g.id)).toEqual([]);
    const cap=abyss.filter(g=>g.levelReq===85);
    const field=new Set(fieldGearPool(gearPool,dungeonById.ps_grandine,false,32).map(g=>g.id));
    expect(cap.every(g=>field.has(g.id))).toBe(true);
    for(const mat of ['cloth','leather','light','heavy','plate']){
      const set=epicSets.find(s=>s.material===mat)!;
      expect(set.slots).toEqual(ARMOR_FIVE_SLOTS);
      expect(set.ids.map(id=>cap.find(g=>g.id===id&&g.armorMaterial===mat)?.subSlot)).toEqual(ARMOR_FIVE_SLOTS);
    }
    const weapons=cap.filter(g=>g.weaponSubType);
    expect(new Set(weapons.map(g=>g.weaponSubType))).toEqual(new Set(relicTypes));
    for(const g of weapons)expect(existsSync('public'+gearURL(weaponArtId(g.id,g.weaponSubType!))),g.id).toBe(true);
    for(const job of classes){
      const {allowedWeapons,armorMastery}=JOB_LABELS_CN[job];
      expect(weapons.some(g=>g.weaponSubType===allowedWeapons[0]),job).toBe(true);
      const native=cap.filter(g=>g.armorMaterial===armorMastery);
      expect(native.length,job).toBe(5*epicSets.filter(s=>s.material===armorMastery).length);
      expect(new Set(native.map(gearSlot)),job).toEqual(new Set(ARMOR_FIVE_SLOTS));
    }
  });

  it('does not dilute the category budget or leak any new IDs into V31',()=>{
    const old=catalogForRules(gearPool,31);
    expect(old).toHaveLength(1203);
    const oldIds=new Set(old.map(g=>g.id));
    const added=catalogForRules(gearPool,32).filter(g=>!oldIds.has(g.id));
    expect(added).toHaveLength(36);
    expect(added.every(g=>g.levelReq===85&&g.rarity==='epic'&&!g.dropSource)).toBe(true);
    const weights=abyssWeights(abyss,85,JOB_LABELS_CN.ranger.allowedWeapons);
    for(const [slot,budget] of [['weapon',18],['armor',44],['accessory',38]] as const){
      expect(abyss.reduce((n,g,i)=>n+(g.slot===slot?weights[i]:0),0)).toBeCloseTo(budget);
    }
    const a=new SeededPRNG(501),b=new SeededPRNG(501);
    const p=hero('ranger'),previous=old.filter(g=>g.rarity==='epic');
    for(let i=0;i<50;i++){
      expect(rollVeryHardHellDrop(p,epicPool,a,'gate',31)).toEqual(rollVeryHardHellDrop(p,previous,b,'gate',31));
    }
    expect(a.getState()).toBe(b.getState());
  });

  it('bounds off-class weight for all 71 jobs without breaking a manual wish or an all-off-class pool',()=>{
    for(const job of classes){
      const allowed=JOB_LABELS_CN[job].allowedWeapons;
      const weights=abyssWeights(abyss,85,allowed);
      const usable=abyss.reduce((sum,g,i)=>sum+(g.weaponSubType&&allowed.includes(g.weaponSubType)?weights[i]:0),0);
      expect(usable,job).toBeGreaterThanOrEqual(18*.9-1e-8);
      const other=abyss.findIndex(g=>g.weaponSubType&&!allowed.includes(g.weaponSubType));
      const wished=abyssWeights(abyss,85,allowed,new Set([abyss[other].id]));
      expect(wished[other]).toBeCloseTo(weights[other]*2.5);
      expect(abyssWeights([abyss[other]],85,allowed)[0]).toBeCloseTo(18);
    }
  });

  it('activates heavy mastery and set bonuses separately, preserving the set after conversion',()=>{
    const p=hero();
    p.materials.uniqueSouls=5*SET_EXCHANGE.souls;
    p.materials.gold=5*SET_EXCHANGE.gold+5000;
    p.materials.coloredCubes=20;
    for(const [i,id] of forge.ids.entries()){
      const item=template(id);
      expect(gearGoal(p,[],m1Data,item).path).toContain('套装兑换');
      const result=exchangeSetPiece(p,item);
      expect(result.success).toBe(true);
      expect(equipGearToExtendedSlot(p,result.item!.uid).success).toBe(true);
      expect(enter(p).specialBonuses).toMatchObject({guard:i>=2?15:0,skill:i===4?35:0});
    }
    expect(enter(p).getArmorMastery()).toMatchObject({resonanceActive:true,maxHpPct:24,physDamageReductionPct:7.2});
    expect(enter(p).getEquipmentEffects().extraWhiteEntries).toContainEqual(expect.objectContaining({valuePct:10}));
    const arena=enter(p,true);
    expect(arena.specialBonuses).toMatchObject({guard:0,skill:0});
    expect(arena.getArmorMastery()?.resonanceActive).toBe(false);
    expect(arena.getEquipmentEffects().fullSetActive.forge).toBe(false);
    expect(convertArmorMaterialByUid(p,p.equipped.armor!.uid,'cloth').success).toBe(true);
    expect(enter(p).getArmorMastery()?.matchingCount).toBe(4);
    expect(enter(p).getEquipmentEffects().fullSetActive.forge).toBe(true);
    expect(enter(p).specialBonuses).toMatchObject({guard:15,skill:35});
  });

  it('supports wishes, crafting and an actual Lv.85 selector for a previously uncovered class',()=>{
    const p=hero('ranger'), revolver=template('dawn85_revolver');
    p.hellWishMode='auto';
    p.epicFragments![revolver.id]=99;
    expect(resolveHellWishes(p,epicPool).active).toEqual([revolver.id]);
    const roll=rollVeryHardHellDrop(p,epicPool,new SeededPRNG(4),'wishes',32);
    expect(roll.fragmentsGained[revolver.id]).toBeGreaterThan(0);
    p.epicFragments![revolver.id]+=roll.fragmentsGained[revolver.id];
    p.materials.gold=12000;
    const crafted=craftEpicFromFragments(p,revolver);
    expect(equipGearToExtendedSlot(p,crafted.item!.uid).success).toBe(true);
    expect(enter(p).getEquipmentEffects().extraWhiteEntries).toContainEqual(expect.objectContaining({valuePct:22}));
    p.epic85WeaponSelectorBoxes=1;
    expect(openEpic85WeaponSelectorBox(p,'relic_blue_wake',gearPool).success).toBe(false);
    expect(p.epic85WeaponSelectorBoxes).toBe(1);
    expect(openEpic85WeaponSelectorBox(p,revolver.id,gearPool).success).toBe(true);
    expect(gearPool.filter(isSelectorWeapon).every(g=>g.levelReq===85&&g.slot==='weapon')).toBe(true);
  });

  it('keeps secondary starter weapons obtainable without adding them to field drops',()=>{
    const field=fieldGearPool(gearPool,dungeonById.lorien_1,false,32);
    for(const g of startingWeapons){
      const job=classes.find(j=>JOB_LABELS_CN[j].allowedWeapons.includes(g.weaponSubType!))!;
      const p=createStarterProfile(gearPool,job);
      expect(field.some(item=>item.id===g.id)).toBe(false);
      if(p.equipped.weapon?.templateId!==g.id){
        expect(orderHarborGear(p,g.id).success,g.id).toBe(true);
        expect(p.inventory.at(-1)?.templateId).toBe(g.id);
      }
    }
  });
});
