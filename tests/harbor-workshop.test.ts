import { describe, expect, it } from 'vitest';
import {
  applyStudioSkillOverride, cloneSkillDefinition, createEmptyRawInput, createStarterProfile, DungeonRunEngine, equipGearToExtendedSlot,
  DualSlotSaveManager, MemoryStorageAdapter, loadM1CampaignData, loadValidatedGameData,
  switchActiveLineageClass, type M1CampaignData, type WeaponRules,
} from '@core/index';
import { HARBOR_GEAR, harborPrice, isHarborGear, orderHarborGear } from '@core/harborWorkshop';
import { gearURL, handProp, weaponArtId } from '@render/worldLooks';
import { existsSync } from 'node:fs';

const world = loadM1CampaignData();
const core = loadValidatedGameData();

describe('Harbor workshop and persisted campaign equipment', () => {
  it('carries reference metadata forward when an older timeline override kept its original reference', () => {
    const pack = structuredClone(core.classPacks.asura);
    const copy = {...core, classPacks:{...core.classPacks, asura:pack}};
    const basic = pack.skills.find((s) => s.slotKey === 'X')!;
    const draft = cloneSkillDefinition(basic);
    delete draft.referenceUse;
    const result = applyStudioSkillOverride(copy,'asura',draft);
    expect(result.normalized?.referenceUse).toBe('passive_basis');
    expect(copy.classPacks.asura.skills.find((s)=>s.id===draft.id)?.referenceUse).toBe('passive_basis');
  });

  it('resolves the field texture, grip and both growth stages for each added weapon type', () => {
    const weapons = HARBOR_GEAR.filter((item) => item.weaponSubType);
    const types = new Set(weapons.map((item) => item.weaponSubType!));
    expect(types.size).toBe(12);
    for (const sub of types) {
      expect(weapons.filter((w) => w.weaponSubType === sub).map((w) => w.rarity)).toEqual(['common', 'uncommon']);
    }
    for (const item of HARBOR_GEAR) {
      expect(world.gearPool.filter((w) => w.id === item.id)).toHaveLength(1);
      expect(existsSync('public' + gearURL(item.id)), item.id).toBe(true);
      if (!item.weaponSubType) continue;
      expect(weaponArtId(item.id,item.weaponSubType)).toBe(item.id);
      expect(handProp(item.weaponSubType,item.id)?.gripX).toBeGreaterThan(0);
    }
  });

  it('grants a real matching starter and checks eligibility before charging the character', () => {
    const profile = createStarterProfile(world.gearPool);
    profile.level = 18;
    profile.clearedDungeons.push('gf_shadow_thunderland');
    const switched = switchActiveLineageClass(profile, 'nen_master', world.gearPool);
    expect(switched.equippedStarterName).toBe('绗线手衣');
    expect(profile.equipped.weapon?.templateId).toBe('quay_wrapping');
    const gold = profile.materials.gold;
    const count = profile.inventory.length;
    expect(orderHarborGear(profile, 'quay_lens_wand').success).toBe(false);
    expect(orderHarborGear(profile, 'quay_tideshell').success).toBe(false);
    expect(profile.inventory).toHaveLength(count);
    expect(profile.materials.gold).toBe(gold);
    profile.level = 30;
    expect(orderHarborGear(profile, 'quay_tideshell').success).toBe(true);
    const item = profile.inventory.at(-1)!;
    expect(equipGearToExtendedSlot(profile, item.uid).success).toBe(true);
    expect(profile.equipped.weapon?.uid).toBe(item.uid);
    expect(profile.extendedEquipped?.weapon?.uid).toBe(item.uid);
    expect(profile.materials.gold).toBe(gold - harborPrice(HARBOR_GEAR.find((w) => w.id === item.templateId)!));
  });

  it('wears the six workshop pieces together and counts health once for each equipped piece', () => {
    const profile = createStarterProfile(world.gearPool);
    profile.level = 30; profile.materials.gold = 15000;
    const params = {profile,coreData:core,m1Data:world,dungeon:world.dungeonById.lorien_1,difficulty:'normal' as const,seed:44};
    const before = new DungeonRunEngine(params).player.maxHp;
    let health = 0;
    for (const gear of HARBOR_GEAR.filter((w) => w.slot !== 'weapon')) {
      expect(orderHarborGear(profile,gear.id).success).toBe(true);
      expect(equipGearToExtendedSlot(profile,profile.inventory.at(-1)!.uid).slot).toBe(gear.subSlot);
      health += gear.hpBonus!;
    }
    const run = new DungeonRunEngine(params);
    expect(run.player.maxHp - before).toBe(health);
    expect(profile.extendedEquipped?.ring?.templateId).toBe('quay_enamel_ring');
    expect(profile.extendedEquipped?.necklace?.templateId).toBe('quay_plumb_pendant');
    expect(new DungeonRunEngine({...params,weaponRules:8}).player.maxHp).toBe(before);
    expect(new DungeonRunEngine({...params,weaponRules:9}).buildRoomSnapshot().weaponRules).toBe(9);
  });

  it('keeps pre-expansion seeded flip rolls and allows regular clears to award the new stock', () => {
    const before = {...world, gearPool:world.gearPool.filter((item) => !isHarborGear(item.id))};
    function clear(data: M1CampaignData, rules: WeaponRules, seed: number) {
      const profile = createStarterProfile(data.gearPool);
      profile.level = 60;
      const dungeon = {...world.dungeonById.lorien_1, recommendedLevel:[26,26] as [number,number]};
      const saveManager = new DualSlotSaveManager(new MemoryStorageAdapter());
      const run = new DungeonRunEngine({coreData:core,m1Data:data,profile,dungeon,difficulty:'normal',weaponRules:rules,seed,saveManager});
      run.enterRoom(dungeon.rooms.find((room) => room.type === 'boss')!.coord,'west',true);
      for (const foe of run.enemies) Object.assign(foe,{hp:1,x:run.player.x+45,y:run.player.y});
      for (let i=0;i<45 && run.status==='playing';i++) {
        const input=createEmptyRawInput();input.attack=i===0;run.step(input);
      }
      expect(run.status).toBe('cleared');
      return profile.pendingSettlement!.freeCardGear.templateId;
    }
    let workshopFlips = 0;
    for (let seed=31;seed<51;seed++) {
      expect(clear(world,8,seed)).toBe(clear(before,8,seed));
      if (isHarborGear(clear(world,9,seed))) workshopFlips++;
    }
    expect(workshopFlips).toBeGreaterThan(0);
  });
});
