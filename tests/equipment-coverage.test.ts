import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {describe,expect,it,vi} from 'vitest';
import * as damage from '@core/damage';
import {
  createStarterProfile,craftAntonGear,craftEpicFromFragments,DualSlotSaveManager,DungeonRunEngine,
  equipGearToExtendedSlot,equipReason,instantiateGear,JOB_LABELS_CN,loadM1CampaignData,loadValidatedGameData,
  MemoryStorageAdapter,openEpic85WeaponSelectorBox,registerSecondaryWeapon,resolveRegisteredSecondaryWeapon,
  rollVeryHardHellDrop,SeededPRNG,toggleHellWishlistItem,upgradeAntonPiece,
  type ActiveRunSnapshot,type ClassId,type PlayerCampaignProfile,type WeaponRules,
} from '@core/index';
import {classEpics,elementalEpics} from '@core/abyssWeapons';
import {weaponFamilies,wishAffixes,wishReferences,wishWeapons} from '@core/wishWeapons';
import {legacyShengyao,shengyaoWeapons,upgradeCost,upgradeTargets} from '@core/antonEquipment';
import {epicSets} from '@core/epicSets';
import {planPreview,savePlan} from '@core/equipmentPlans';
import {gearGoal} from '@core/gearGoal';
import {abyssWeights,catalogForRules,fieldGearPool,isRaidFlipGear,isSelectorWeapon} from '@core/gearSources';
import {dawnWeapons} from '@core/harborWorkshop';
import {relicTypes,weaponTypeName} from '@core/relics';
import {gearURL,handProp,weaponArtId} from '@render/worldLooks';
import {resolveAppearancePlan} from '@render/appearanceLayer';
import {epicMatches,epicWeapons} from '../src/ui/epicCatalog';

const coreData=loadValidatedGameData(),m1Data=loadM1CampaignData();
const {gearPool,epicPool,antonRecipes,dungeonById}=m1Data;
const abyss=epicPool.filter(g=>!g.dropSource);
const template=(id:string)=>gearPool.find(g=>g.id===id)!;
const make=(id:string,uid=id)=>instantiateGear(template(id),uid);
const jobs=Object.keys(coreData.classPacks) as ClassId[];
const hero=(job:ClassId='ranger')=>Object.assign(createStarterProfile(gearPool,job),{level:85});
const recipe=(id:string)=>antonRecipes.find(r=>r.targetGearId===id)!;
function wear(p:PlayerCampaignProfile,id:string){
  const item=make(id);
  p.inventory.push(item);
  expect(equipGearToExtendedSlot(p,item.uid).success,id).toBe(true);
  return item;
}
function run(profile:PlayerCampaignProfile,resumeSnapshot?:ActiveRunSnapshot,weaponRules?:WeaponRules){
  return new DungeonRunEngine({coreData,m1Data,profile,dungeon:dungeonById.lorien_1,difficulty:'normal',
    seed:80523,weaponRules,resumeSnapshot});
}

describe('Level 85 equipment coverage',()=>{
  it('offers every job a wish, a craft and a wearable weapon for every permitted subtype',()=>{
    expect(jobs).toHaveLength(71);
    expect(classEpics).toHaveLength(14);
    expect(elementalEpics).toHaveLength(26);
    const all=epicWeapons(epicPool,'all',{},true,false);
    expect(all).toHaveLength(258);
    expect(new Set(all.map(g=>g.weaponSubType))).toEqual(new Set(relicTypes));
    for(const job of [...jobs,'slayer_novice'] as const){
      const p=createStarterProfile(gearPool,job);
      p.level=85;
      const types=JOB_LABELS_CN[job].allowedWeapons;
      const choices=epicWeapons(epicPool,job,{},true,false);
      expect(choices[0].weaponSubType,job).toBe(types[0]);
      expect(choices.every(g=>!g.dropSource && !equipReason(p,make(g.id)) && isSelectorWeapon(g)),job).toBe(true);
      for(const sub of types){
        const allowed=choices.filter(g=>g.weaponSubType===sub);
        expect(allowed.length,sub).toBe(6);
        const target=allowed.at(-1)!;
        expect(epicMatches(target,weaponTypeName(sub))).toBe(true);
        p.hellWishlist=[];
        expect(toggleHellWishlistItem(p,target.id).added).toBe(true);
        const result=rollVeryHardHellDrop(p,epicPool,new SeededPRNG(19),'test');
        expect(result.fragmentsGained[target.id]).toBeGreaterThanOrEqual(Math.ceil(result.totalFragments/2));
        p.epicFragments![target.id]=100;
        p.materials.gold=12000;
        const crafted=craftEpicFromFragments(p,target);
        expect(equipGearToExtendedSlot(p,crafted.item!.uid).success).toBe(true);
        expect(p.equipped.weapon?.weaponSubType).toBe(sub);
        expect([p.epicFragments![target.id],p.materials.gold]).toEqual([0,0]);
      }
      const weights=abyssWeights(abyss,85,types);
      expect(abyss.reduce((n,g,i)=>n+(g.weaponSubType&&types.includes(g.weaponSubType)?weights[i]:0),0)).toBeGreaterThanOrEqual(16.2-1e-8);
    }
  });

  it('keeps the same real selection at every weapon tier, including exact searches and off-class collection',()=>{
    const all=epicWeapons(epicPool,'all',{},false,false);
    const quotas=new Map([[45,3],[50,4],[55,6],[60,3],[65,1],[70,2],[75,3],[80,2],[85,6]]);
    expect(all).toHaveLength(1290);
    expect(Object.values(weaponFamilies).flat().sort()).toEqual([...relicTypes].sort());
    expect(new Set(all.slice(0,43).map(g=>g.weaponSubType))).toEqual(new Set(relicTypes));
    for(const sub of relicTypes){
      const group=all.filter(g=>g.weaponSubType===sub);
      expect(all.filter(g=>epicMatches(g,weaponTypeName(sub))).map(g=>g.id)).toEqual(group.map(g=>g.id));
      expect(new Set(group.map(g=>g.name)).size,sub).toBe(30);
      for(const [level,quantity] of quotas)expect(group.filter(g=>g.levelReq===level),sub+' '+level).toHaveLength(quantity);
    }
    for(const job of [...jobs,'slayer_novice'] as const){
      const own=epicWeapons(epicPool,job,{},false,false);
      expect(own.length,job).toBe(30*JOB_LABELS_CN[job].allowedWeapons.length);
      expect(own.every(g=>g.weaponSubType&&JOB_LABELS_CN[job].allowedWeapons.includes(g.weaponSubType))).toBe(true);
    }
    expect(wishWeapons).toHaveLength(1145);
    for(const [id,ref] of wishReferences){
      const g=template(id);
      expect(all,id).toContain(g);
      expect(g.dropSource).toBeUndefined();
      if(ref.keep)expect(id).toBe(ref.keep);
    }
  });

  it('awards every new template via the real wish, fragments and level gate, including single-weapon jobs',()=>{
    const rng=new SeededPRNG(1202);
    const ids=new Set<string>();
    for(const g of wishWeapons){
      const job=jobs.find(id=>JOB_LABELS_CN[id].allowedWeapons.includes(g.weaponSubType!))!;
      const p=hero(job);
      const t=template(g.id);
      expect(toggleHellWishlistItem(p,g.id).added).toBe(true);
      const result=rollVeryHardHellDrop(p,[t,template('m3_epic_ice_princess_85')],rng,'claim');
      expect(result.fragmentsGained[g.id],g.id).toBeGreaterThanOrEqual(Math.ceil(result.totalFragments/2));
      p.epicFragments![g.id]=100;
      p.materials.gold=12000;
      const item=craftEpicFromFragments(p,t).item!;
      p.level=g.levelReq-1;
      expect(equipReason(p,item)).toContain('Lv.');
      p.level++;
      expect(equipGearToExtendedSlot(p,item.uid).success,g.id).toBe(true);
      ids.add(p.equipped.weapon!.templateId);
      expect(isSelectorWeapon(t)).toBe(g.levelReq===85);
    }
    expect(ids.size).toBe(wishWeapons.length);
  });

  it('keeps exclusive drops separate and preserves old fragments and off-class wishes',()=>{
    const p=hero(),id='m4_savior_revolver_85';
    const legacy=epicWeapons(epicPool,'ranger',{[id]:98},false,false);
    expect(legacy.filter(g=>g.dropSource).map(g=>g.id)).toEqual([id]);
    expect(epicWeapons(epicPool,'ranger',{[id]:100},true,false)).toContain(template(id));
    expect(epicWeapons(epicPool,'ranger',{},true,true)).toContain(template('m4_shengyao_musket_85'));
    p.epicFragments![id]=98;
    toggleHellWishlistItem(p,id);
    toggleHellWishlistItem(p,'dawn85_staff');
    const drop=rollVeryHardHellDrop(p,epicPool,new SeededPRNG(49),'carry');
    expect(drop.fragmentsGained[id]).toBe(2);
    expect(drop.fragmentsGained.dawn85_staff).toBeGreaterThan(0);
    const field=fieldGearPool(gearPool,dungeonById.ps_grandine,true,35);
    p.epic85WeaponSelectorBoxes=1;
    for(const g of shengyaoWeapons){
      expect(template(g.id).dropSource?.kind).toBe('exchange');
      expect(isRaidFlipGear(g.id)||isSelectorWeapon(g)||field.some(f=>f.id===g.id)).toBe(false);
      expect(openEpic85WeaponSelectorBox(p,g.id,gearPool).success).toBe(false);
    }
    expect(p.epic85WeaponSelectorBoxes).toBe(1);
  });

  it('matches the original V35 catalog order, 64 draws and loot state on legacy checkpoints',()=>{
    const p=hero(),fresh=run(p),snapshot=fresh.buildRoomSnapshot();
    expect(snapshot.gearCatalog).toBe(3);
    expect(run(p,snapshot).buildRoomSnapshot().gearCatalog).toBe(3);
    const old=run(p,{...snapshot,gearCatalog:undefined});
    expect(old.buildRoomSnapshot().gearCatalog).toBeUndefined();
    const catalog=old['lootGear'];
    expect(catalog).toHaveLength(1239);
    expect(catalogForRules(gearPool,34)).toEqual(catalog);
    const digest=(o:unknown)=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
    // Recorded from 4865b78, prior to adding the optional room catalog marker.
    expect(digest(catalog.map(g=>g.id))).toBe('9fa5ab3567a98bae8db013777d34aa9e159bd9f8a747913d938eb89f1eafb94a');
    const pool=catalog.filter(g=>g.rarity==='epic'),rng=new SeededPRNG(30112);
    const drops=Array.from({length:64},()=>rollVeryHardHellDrop(p,pool,rng,'legacy',35));
    // Pre-rename 64-draw sample, excluding only the two display fields.
    const mechanics=(results:typeof drops)=>results.map(({droppedEpic,...rest})=>{
      if (!droppedEpic) return {...rest,droppedEpic};
      const {name, specialText, ...gear}=droppedEpic;
      return {...rest,droppedEpic:gear};
    });
    expect(digest(mechanics(drops))).toBe('2707d0d0d3529d073fac6736e6b97d30cd0e51a3c87b09e7b6fc297574a8912e');
    expect(digest(drops)).toBe('4588f00b8c93c7a0fdbe34eeb2dfae01076ea7b1be3b98182fc43047a0f75aff');
    expect(rng.getState()).toBe(1203091052);
    const prior=run(p,{...snapshot,gearCatalog:2});
    expect(prior.buildRoomSnapshot().gearCatalog).toBe(2);
    expect(prior['lootGear']).toHaveLength(1361);
    expect(prior['lootGear']).toEqual(catalogForRules(gearPool,35));
    // Captured from the 1.0.17 release (2a9b1e9). A new V36 run now uses catalog 3.
    expect(digest(prior['lootGear'].map(g=>g.id))).toBe('4550b307b32159d0f69f4a2f22c612d35f0508eeb3eba97782355ce18b3581b9');
    const previous=prior['lootGear'].filter(g=>g.rarity==='epic'),oldRng=new SeededPRNG(30112);
    const priorDrops=Array.from({length:64},()=>rollVeryHardHellDrop(p,previous,oldRng,'legacy',36));
    expect(digest(mechanics(priorDrops))).toBe('aa4d58cab6ba4abb5ebdb1dae8e213f45908a8f381b7f459e574d9fa813e4704');
    expect(digest(priorDrops)).toBe('3ef036304905f5dea79af9bee19f8a858bb9140374457417f3e1260667b801c4');
    expect(oldRng.getState()).toBe(1898867919);
    expect(fresh['lootGear']).toHaveLength(2506);
    expect(fresh['lootGear'].filter(g=>g.slot==='armor' && !g.armorMaterial).map(g=>g.id)).toEqual(['m1_arm_novice_cloth']);
    expect(catalog.filter(g=>g.slot==='armor' && !g.armorMaterial)).toHaveLength(4);
  });
});

describe('Anton originals',()=>{
  it('crafts and upgrades all 43 real Savior IDs to matching categories for the price difference',()=>{
    const saviors=gearPool.filter(g=>g.id.startsWith('m4_savior_'));
    const upgraded=new Set<string>();
    for(const g of saviors){
      const job=jobs.find(j=>JOB_LABELS_CN[j].allowedWeapons.includes(g.weaponSubType!))!;
      const p=hero(job),target=upgradeTargets(g.id)[0];
      expect(upgradeCost(g.id)).toEqual({targetGearId:target,goldCost:250000,materialCost:10});
      Object.assign(p.materials,{gold:700000,antonSoulFragments:40});
      const direct=craftAntonGear(p,recipe(target),gearPool).item!;
      expect(direct.weaponSubType).toBe(g.weaponSubType);
      expect(equipReason(p,direct)).toBe('');
      const source=make(g.id);
      p.inventory.push(source);
      const before={...p.materials};
      expect(upgradeAntonPiece(p,source,gearPool,upgradeTargets(saviors.find(s=>s!==g)!.id)[0]).success).toBe(false);
      expect(upgradeAntonPiece(p,{...source},gearPool,target).success).toBe(false);
      expect(p.materials).toEqual(before);
      expect(upgradeAntonPiece(p,source,gearPool,target).success).toBe(true);
      expect(source).toEqual({...direct,uid:g.id});
      expect(p.materials).toMatchObject({gold:0,antonSoulFragments:0});
      expect(p.epicEncyclopediaUnlocked?.filter(id=>id===target)).toHaveLength(1);
      upgraded.add(target);
    }
    expect(upgraded).toEqual(new Set(shengyaoWeapons.map(g=>g.id)));
  });

  it('keeps worn and secondary originals, investment and plans across reload, rejects a second spend',()=>{
    const p=hero(),original=wear(p,'m4_savior_revolver_85');
    const investment={uid:original.uid,reinforceLevel:12,peakReinforceLevel:13,soulPityPct:65,
      refineLevel:6,refinePityPct:15,enchantCardId:'card_anton_heart'};
    Object.assign(original,investment);
    savePlan(p,0,'轮舞');
    const target='m4_shengyao_revolver_85';
    Object.assign(p.materials,{gold:249999,antonSoulFragments:10});
    expect(gearGoal(p,[],m1Data,template(target)).costs.map(c=>c.missing)).toEqual([0,1]);
    expect(upgradeAntonPiece(p,original,gearPool).success).toBe(false);
    p.materials.gold++;
    expect(upgradeAntonPiece(p,original,gearPool).success).toBe(true);
    expect(upgradeAntonPiece(p,original,gearPool).success).toBe(false);
    expect(p.materials).toMatchObject({gold:0,antonSoulFragments:0});
    expect(p.equipmentPlans?.ranger?.[0]?.slots.weapon?.name).toBe(template(target).name);
    const spare=make('m4_savior_musket_85');
    p.inventory.push(spare);
    expect(registerSecondaryWeapon(p,spare.uid).ok).toBe(true);
    Object.assign(p.materials,{gold:250000,antonSoulFragments:10});
    expect(upgradeAntonPiece(p,spare,gearPool).success).toBe(true);
    const saves=new DualSlotSaveManager(new MemoryStorageAdapter());
    expect(saves.saveProfile(p).ok).toBe(true);
    const cold=saves.loadProfile().data!;
    expect(cold.equipped.weapon).toBe(cold.extendedEquipped?.weapon);
    expect(cold.equipped.weapon).toMatchObject({...investment,templateId:target});
    expect(resolveRegisteredSecondaryWeapon(cold).weapon?.templateId).toBe('m4_shengyao_musket_85');
    expect(planPreview(cold,0)).toMatchObject({changes:[],errors:[]});
  });

  it('keeps old universal copies wearable, allows only a deliberate free conversion to a fitting weapon',()=>{
    const p=hero(),source=wear(p,legacyShengyao);
    const balance={...p.materials};
    expect(recipe(legacyShengyao)).toBeUndefined();
    expect(upgradeAntonPiece(p,source,gearPool).success).toBe(false);
    expect(upgradeAntonPiece(p,source,gearPool,'m4_shengyao_katana_85').success).toBe(false);
    expect(equipReason(p,make('m4_shengyao_katana_85'))).toContain('职业');
    const target='m4_shengyao_musket_85';
    p.activeRun=run(p).buildRoomSnapshot();
    expect(upgradeAntonPiece(p,source,gearPool,target).success).toBe(false);
    p.activeRun=undefined;
    expect(upgradeAntonPiece(p,source,gearPool,target).success).toBe(true);
    expect(p.equipped.weapon).toMatchObject({uid:legacyShengyao,weaponSubType:'musket',templateId:target});
    expect(p.materials).toEqual(balance);
  });
});

describe('Endgame sprites and combat',()=>{
  // Read the real resolved hit before floating numbers, HP clamping and on-kill effects.
  function strike(engine:DungeonRunEngine,enemyHealth=1){
    const x=engine.getAvailableSkills().find(s=>s.slotKey==='X')!;
    engine.enemies.splice(1);
    const e=engine.enemies[0];
    Object.assign(e,{x:660,y:390,hp:10000000*enemyHealth,maxHp:10000000,aiCooldownTicks:9999});
    e.def={...e.def,race:'humanoid',anchored:true,elemResist:{fire:0,ice:0,light:0,dark:0}};
    const calc=vi.spyOn(damage,'calculateDamage');
    try{
      engine['resolveHitAgainstAllEnemies'](x,x.timeline.hits[0],{xMin:0,xMax:1280,yMin:0,yMax:720,zMin:-120,zMax:560});
      expect(calc).toHaveBeenCalled();
      return {input:calc.mock.calls[0][0],hit:calc.mock.results[0].value as ReturnType<typeof damage.calculateDamage>};
    }finally{calc.mockRestore();}
  }
  it('resolves every catalog trait through actual hits and keeps the level 85 named weapons distinct',()=>{
    const examples=new Map([...wishAffixes].map(([id,a])=>[a.trait,id]));
    for(const [trait,id] of examples){
      const t=template(id),a=wishAffixes.get(id)!;
      const p=hero(jobs.find(j=>JOB_LABELS_CN[j].allowedWeapons.includes(t.weaponSubType!))!);
      wear(p,id);
      const eng=run(p);
      const {input}=strike(eng);
      expect(input.appliedElements,trait).toContain(a.element);
      if(a.base){
        const boosted=['basic','opening','focus'].includes(trait);
        expect(input.skillAttackMultipliers,trait).toContain((boosted?a.power:a.base)/100);
      }else if(trait==='critical')expect(input.extraCritDmgsPct).toContain(a.power);
      else if(trait==='echo')expect(input.whiteDamageEntries).toContainEqual({valuePct:a.power,element:a.element,label:t.name});
      else if(trait==='element')expect(input.attackerElemStats[a.element]).toBeGreaterThanOrEqual(a.power);
      else if(trait==='yellow')expect(input.primaryYellowsPct).toContain(a.power);
      else if(trait==='empty'){
        const open=eng.getBalmungEmptySummary().effectiveEmptyCount;
        expect(input.primaryYellowsPct).toEqual(open?[Math.min(60,open*5)]:[]);
      }else throw Error('Unverified weapon trait '+trait);
    }
    function hit(name:string,job:ClassId,hp=1){
      const p=hero(job);
      wear(p,wishWeapons.find(g=>g.name===name)!.id);
      return strike(run(p),hp).input;
    }
    expect(hit('断云无锋','berserker').primaryYellowsPct).toContain(50);
    expect(hit('落雨连珠','ranger').whiteDamageEntries).toMatchObject([{element:'light',valuePct:32}]);
    expect(hit('守门杖','summoner').appliedElements).toEqual(expect.arrayContaining(['ice','light']));
    expect(hit('白羽归巢',jobs.find(j=>JOB_LABELS_CN[j].allowedWeapons.includes('lattice_bow'))!).appliedElements)
      .toEqual(expect.arrayContaining(['light','dark']));
    expect(hit('锯浪鲨齿',jobs.find(j=>JOB_LABELS_CN[j].allowedWeapons.includes('sun_lance'))!,.4).skillAttackMultipliers).toContain(.44);
  });
  it('uses the strongest enchantment and multiplies both liberation effects without a second copy of the frost bonus',()=>{
    const p=hero();
    wear(p,'m4_shengyao_revolver_85');
    const frost=epicSets.find(s=>s.key==='frost')!;
    for(const id of frost.ids)wear(p,id);
    const dormant=strike(run(structuredClone(p)));
    expect(dormant.hit).toMatchObject({selectedElement:'ice',effectiveElemStat:140});
    expect(dormant.hit.whiteHits.filter(h=>h.element==='ice')).toHaveLength(1);
    expect(dormant.input.skillAttackMultipliers).toContain(.4);
    const active=run(p);
    active.triggerSaviorLiberation();
    expect(strike(active).hit.mSkill/dormant.hit.mSkill).toBeCloseTo(1.22);
  });
  it('adds elemental sets on top of the job baseline in both V35 and V36 battles',()=>{
    for(const rules of [35,36] as const){
      const p=hero('elementalist');
      wear(p,'m4_shengyao_staff_85');
      const before=strike(run(structuredClone(p),undefined,rules)).input.attackerElemStats;
      for(const set of epicSets.filter(s=>s.key==='tempest'||s.key==='frost'))for(const id of set.ids)wear(p,id);
      const {input,hit}=strike(run(p,undefined,rules));
      expect(input.attackerElemStats).toEqual({fire:before.fire+78,ice:before.ice+218,light:before.light+78,dark:before.dark+78});
      expect(hit.selectedElement).toBe('ice');
    }
  });
  it('actually resolves each new weapon on its own job, including elemental damage and extra hits',()=>{
    for(const g of [...elementalEpics,...classEpics]){
      const job=jobs.find(j=>JOB_LABELS_CN[j].allowedWeapons.includes(g.weaponSubType!))!;
      const p=hero(job);
      wear(p,g.id);
      const {input,hit}=strike(run(p));
      const w=coreData.weapons.find(w=>w.id===g.id);
      if(w){
        expect(input.skillAttackMultipliers,g.id).toContain(w.modifiers.skillAttackMultipliers![0]);
        const {fireDamageBonus:fire=0,iceDamageBonus:ice=0,lightDamageBonus:light=0,darkDamageBonus:dark=0}=w.modifiers;
        // V36 passives can depend on the weapon type. Isolate the epic's contribution
        // with a plain weapon of the same type on the same job.
        const control=hero(job);
        wear(control,'road_85_'+g.weaponSubType);
        const base=strike(run(control)).input.attackerElemStats;
        expect(input.attackerElemStats,g.id).toEqual({
          fire:base.fire+fire,ice:base.ice+ice,light:base.light+light,dark:base.dark+dark,
        });
        expect(hit.whiteHits.map(h=>h.label),g.id).toEqual(w.modifiers.bonusWhiteDamage!.map(h=>h.label));
      }else{
        expect(input.whiteDamageEntries,g.id).toMatchObject([{valuePct:28,element:g.innateElement}]);
      }
    }
  });
  it('applies conditional bonuses at the actual hit and excludes the same gear from arena set bonuses',()=>{
    for(const key of ['blood','web','astral','tempest','shade','stride','crown','chaos']){
      const s=epicSets.find(s=>s.key===key)!;
      const p=hero();
      for(const id of s.ids)wear(p,id);
      const engine=run(structuredClone(p));
      const arena=new DungeonRunEngine({coreData,m1Data,profile:structuredClone(p),dungeon:dungeonById.lorien_1,
        difficulty:'normal',seed:80523,isArenaMatch:true});
      expect(arena.specialBonuses.epic.labels).toEqual([]);
      if(key==='tempest')expect(strike(engine).input.attackerElemStats).toEqual({fire:78,ice:78,light:78,dark:78});
      if(key==='shade')expect(strike(engine).input.extraCritDmgsPct).toContain(42);
      if(key==='chaos')expect(engine.specialBonuses).toMatchObject({crit:5,cooldown:8});
      if(key==='stride')expect(engine.specialBonuses).toMatchObject({cooldown:14,skill:25});
      if(key==='crown')expect(engine.specialBonuses).toMatchObject({guard:21,skill:28});
      if(!['blood','web','astral'].includes(key))continue;
      const boosted=run(p);
      if(key==='blood')boosted.player.hp=boosted.player.maxHp/2;
      if(key==='astral')engine.player.mp=engine.player.maxMp/2-1;
      if(key==='web')boosted.enemies[0].statuses.push({type:'burn',displayName:'灼烧',remainingTicks:61,
        tickTimer:30,stacks:1,damagePerTick:100,remainingTriggers:0,sourceElem:'fire'});
      expect(strike(engine).input.skillAttackMultipliers).toContain(s.full.value/100);
      expect(strike(boosted).input.skillAttackMultipliers).toContain((s.full.value+12)/100);
    }
  });
  it('uses a dedicated sprite for every 85 set piece and weapon, including all five forge silhouettes',()=>{
    const files=new Set<string>();
    for(const id of [...epicSets.flatMap(s=>s.ids),...epicPool.filter(g=>g.slot==='weapon'&&g.levelReq===85).map(g=>g.id)]){
      const path=gearURL(id);
      const hash=createHash('sha256').update(readFileSync('public'+path)).digest('hex');
      expect(files.has(hash),id).toBe(false);
      files.add(hash);
      if(id.startsWith('tide85_forge_'))expect(path).toContain('/'+id+'.webp');
    }
    for(const g of [...shengyaoWeapons,...dawnWeapons,...elementalEpics,...wishWeapons]){
      expect(weaponArtId(g.id,g.weaponSubType!)).toBe(g.id);
      expect(handProp(g.weaponSubType!,g.id)).toBeDefined();
    }
    for(const s of epicSets.filter(s=>s.material)){
      const p=hero();
      for(const id of s.ids)wear(p,id);
      expect(resolveAppearancePlan(p,0)).toMatchObject({activeFivePieceSet:s.key,setMotif:expect.any(String)});
    }
  });
  it('does not substitute any other slot or duplicate art for jewelry, charms, stones and earrings',()=>{
    const slots=['bracelet','necklace','ring','subEquip','magicStone','earring'];
    const items=gearPool.filter(g=>g.subSlot && slots.includes(g.subSlot));
    expect(items).toHaveLength(152);
    expect(new Set(items.map(g=>gearURL(g.id))).size).toBe(items.length);
    const hashes=items.map(g=>createHash('sha256').update(readFileSync('public'+gearURL(g.id))).digest('hex'));
    expect(new Set(hashes).size).toBe(items.length);
    for(const g of items.filter(g=>g.id.startsWith('outfit_')||g.id.startsWith('trail_'))){
      expect(gearURL(g.id)).toBe('/art/world/accessories/'+g.id+'.webp');
    }
  });
  it('releases without charging, keeps the 20s timer on a cold gate and uses the actual equipped class',()=>{
    for(const rules of [35,36] as const){
      const p=hero();
      wear(p,'m4_shengyao_revolver_85');
      const engine=run(p,undefined,rules);
      expect(engine.combatWeapon?.weaponSubType).toBe('revolver');
      expect(engine.saviorEnergy).toBe(0);
      expect(engine.triggerSaviorLiberation()).toBe(true);
      expect(run(p,engine.buildRoomSnapshot()).saviorLiberationTicks).toBe(1200);
    }
  });
});
