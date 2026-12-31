import { describe, expect, it } from 'vitest';
import {
  ALL_SIXTEEN_GEAR_SLOTS,
  ARMOR_FIVE_SLOTS,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  buildArenaMatchDungeon,
  convertArmorMaterialByUid,
  createEmptyRawInput,
  createStarterProfile,
  equipGearToExtendedSlot,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  previewArmorMaterialConversion,
  resolveArmorMastery,
  resolveEquipmentEffects,
  unequipExtendedSlot,
  type ArmorMaterial,
  type ClassId,
  type OwnedGearInstance,
  type PlayerCampaignProfile,
} from '@core/index';
import { epicSets } from '@core/epicSets';

const core = loadValidatedGameData();
const world = loadM1CampaignData();

function makeArmor(templateId: string, uid: string, mat?: ArmorMaterial): OwnedGearInstance {
  const tpl = world.gearPool.find((g) => g.id === templateId)!;
  const item = instantiateGear(tpl, uid);
  if (mat) item.armorMaterial = mat;
  return item;
}

function makeArmorProfile(
  jobId: ClassId,
  setKey: 'clock' | 'storm' | 'moon' | 'banner',
  slotsToEquip: number,
  overrideMaterial?: ArmorMaterial,
): PlayerCampaignProfile {
  const p = createStarterProfile(world.gearPool, jobId);
  p.level = 85;
  p.awakeningTier = 3;
  p.materials.gold = 100_000;
  p.materials.coloredCubes = 200;
  p.materials.colorlessCubes = 999;
  for (const s of ALL_SIXTEEN_GEAR_SLOTS) unequipExtendedSlot(p, s);
  const wpn = instantiateGear(world.gearPool.find((g) => g.id === 'm2_epic_elenoire_50')!, 'uid_wpn');
  p.inventory.push(wpn);
  equipGearToExtendedSlot(p, wpn.uid);

  const set = epicSets.find((s) => s.key === setKey)!;
  for (let i = 0; i < slotsToEquip; i++) {
    const piece = makeArmor(set.ids[i]!, `uid_${setKey}_${i}`, overrideMaterial);
    p.inventory.push(piece);
    const res = equipGearToExtendedSlot(p, piece.uid);
    if (!res.success) throw new Error(`Equip failed: ${res.reason}`);
  }
  return p;
}

function makeEngine(p: PlayerCampaignProfile, arena = false): DungeonRunEngine {
  const eng = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile: p,
    dungeon: arena ? buildArenaMatchDungeon(1) : world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: 80523,
    weaponRules: 26,
    isArenaMatch: arena,
    arenaTier: 1,
  });
  eng.enemies.splice(1);
  const e = eng.enemies[0]!;
  Object.assign(e, { x: 660, y: 390, hp: 500_000, maxHp: 500_000, aiCooldownTicks: 9999, facing: -1, aiState: 'idle' });
  e.def = { ...e.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0, defenseBase: 0, elemResist: { fire: 0, ice: 0, light: 0, dark: 0 } };
  Object.assign(eng.player, { x: 600, y: 390, facing: 1, mp: 100_000, maxMp: 100_000 });
  return eng;
}

describe('B2-13: 5-slot weighted armor mastery, resonance, and 5-slot material conversion (v26)', () => {
  it('matches exact §5.3 mastery tables across cloth, leather, light, heavy, plate at k=0.30, 0.75, 1.20 (campaign) & 1.00 (arena)', () => {
    // Cloth (elementalist)
    const cloth1 = resolveArmorMastery({ jobId: 'elementalist', mode: 'campaign', profile: makeArmorProfile('elementalist', 'moon', 1, 'cloth') });
    const cloth3 = resolveArmorMastery({ jobId: 'elementalist', mode: 'campaign', profile: makeArmorProfile('elementalist', 'moon', 3, 'cloth') });
    const cloth5 = resolveArmorMastery({ jobId: 'elementalist', mode: 'campaign', profile: makeArmorProfile('elementalist', 'moon', 5, 'cloth') });
    const cloth5Arena = resolveArmorMastery({ jobId: 'elementalist', mode: 'arena', profile: makeArmorProfile('elementalist', 'moon', 5, 'cloth') });
    expect(cloth1).toMatchObject({ effectiveK: 0.3, castSpeedPct: 7.5, magCritPct: 3, physCritPct: 0 });
    expect(cloth3).toMatchObject({ effectiveK: 0.75, castSpeedPct: 18.75, magCritPct: 7.5, physCritPct: 0 });
    expect(cloth5).toMatchObject({ effectiveK: 1.2, resonanceActive: true, castSpeedPct: 30, magCritPct: 12, physCritPct: 0 });
    expect(cloth5Arena).toMatchObject({ effectiveK: 1, resonanceActive: false, castSpeedPct: 25, magCritPct: 10, physCritPct: 0 });

    // Leather (ranger)
    const l1 = resolveArmorMastery({ jobId: 'ranger', mode: 'campaign', profile: makeArmorProfile('ranger', 'banner', 1, 'leather') });
    const l3 = resolveArmorMastery({ jobId: 'ranger', mode: 'campaign', profile: makeArmorProfile('ranger', 'banner', 3, 'leather') });
    const l5 = resolveArmorMastery({ jobId: 'ranger', mode: 'campaign', profile: makeArmorProfile('ranger', 'banner', 5, 'leather') });
    expect(l1).toMatchObject({ effectiveK: 0.3, attackSpeedPct: 4.5, moveSpeedPct: 4.5, physCritPct: 3.6, magCritPct: 3.6, critDmgPct: 1.5 });
    expect(l3).toMatchObject({ effectiveK: 0.75, attackSpeedPct: 11.25, moveSpeedPct: 11.25, physCritPct: 9, magCritPct: 9, critDmgPct: 3.75 });
    expect(l5).toMatchObject({ effectiveK: 1.2, attackSpeedPct: 18, moveSpeedPct: 18, physCritPct: 14.4, magCritPct: 14.4, critDmgPct: 6 });

    // Light (weapon_master)
    const li1 = resolveArmorMastery({ jobId: 'weapon_master', mode: 'campaign', profile: makeArmorProfile('weapon_master', 'storm', 1, 'light') });
    const li3 = resolveArmorMastery({ jobId: 'weapon_master', mode: 'campaign', profile: makeArmorProfile('weapon_master', 'storm', 3, 'light') });
    const li5 = resolveArmorMastery({ jobId: 'weapon_master', mode: 'campaign', profile: makeArmorProfile('weapon_master', 'storm', 5, 'light') });
    expect(li1).toMatchObject({ effectiveK: 0.3, attackSpeedPct: 2.4, hitRecoveryBonus: 45 });
    expect(li3).toMatchObject({ effectiveK: 0.75, attackSpeedPct: 6, hitRecoveryBonus: 112.5 });
    expect(li5).toMatchObject({ effectiveK: 1.2, attackSpeedPct: 9.6, hitRecoveryBonus: 180 });

    // Heavy (berserker)
    const h1 = resolveArmorMastery({ jobId: 'berserker', mode: 'campaign', profile: makeArmorProfile('berserker', 'clock', 1, 'heavy') });
    const h3 = resolveArmorMastery({ jobId: 'berserker', mode: 'campaign', profile: makeArmorProfile('berserker', 'clock', 3, 'heavy') });
    const h5 = resolveArmorMastery({ jobId: 'berserker', mode: 'campaign', profile: makeArmorProfile('berserker', 'clock', 5, 'heavy') });
    expect(h1).toMatchObject({ effectiveK: 0.3, maxHpPct: 6, physDamageReductionPct: 1.8 });
    expect(h3).toMatchObject({ effectiveK: 0.75, maxHpPct: 15, physDamageReductionPct: 4.5 });
    expect(h5).toMatchObject({ effectiveK: 1.2, maxHpPct: 24, physDamageReductionPct: 7.2 });

    // Plate (asura)
    const pl1 = resolveArmorMastery({ jobId: 'asura', mode: 'campaign', profile: makeArmorProfile('asura', 'clock', 1, 'plate') });
    const pl3 = resolveArmorMastery({ jobId: 'asura', mode: 'campaign', profile: makeArmorProfile('asura', 'clock', 3, 'plate') });
    const pl5 = resolveArmorMastery({ jobId: 'asura', mode: 'campaign', profile: makeArmorProfile('asura', 'clock', 5, 'plate') });
    const pl5Arena = resolveArmorMastery({ jobId: 'asura', mode: 'arena', profile: makeArmorProfile('asura', 'clock', 5, 'plate') });
    expect(pl1).toMatchObject({ effectiveK: 0.3, physDamageReductionPct: 3, castHyperArmor: false });
    expect(pl3).toMatchObject({ effectiveK: 0.75, physDamageReductionPct: 7.5, castHyperArmor: false });
    expect(pl5).toMatchObject({ effectiveK: 1.2, physDamageReductionPct: 12, castHyperArmor: true });
    expect(pl5Arena).toMatchObject({ effectiveK: 1, physDamageReductionPct: 10, castHyperArmor: false });
  });

  it('decouples cross-set resonance from same-set mixed material count', () => {
    // 5 pieces from mixed sets all converted to plate -> k=1.20 resonance, 0 full Epic set
    const pMixedSets = createStarterProfile(world.gearPool, 'asura');
    pMixedSets.level = 85;
    for (const s of ALL_SIXTEEN_GEAR_SLOTS) unequipExtendedSlot(pMixedSets, s);
    const pieces = [
      makeArmor(epicSets[0]!.ids[0]!, 'u0', 'plate'),
      makeArmor(epicSets[1]!.ids[1]!, 'u1', 'plate'),
      makeArmor(epicSets[2]!.ids[2]!, 'u2', 'plate'),
      makeArmor(epicSets[3]!.ids[3]!, 'u3', 'plate'),
      makeArmor(epicSets[0]!.ids[4]!, 'u4', 'plate'),
    ];
    for (const piece of pieces) {
      pMixedSets.inventory.push(piece);
      expect(equipGearToExtendedSlot(pMixedSets, piece.uid).success).toBe(true);
    }
    const mRes = resolveArmorMastery({ jobId: 'asura', mode: 'campaign', profile: pMixedSets });
    const eqRes = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'asura', profile: pMixedSets, m1Data: world });
    expect(mRes.resonanceActive).toBe(true);
    expect(mRes.effectiveK).toBe(1.2);
    expect(eqRes.fullSetActive.clock).toBe(false);

    // 5 pieces of clock with top converted to cloth on asura -> STILL clock 5/5, mastery drops to w=0.70!
    const pClockMixedMat = makeArmorProfile('asura', 'clock', 5, 'plate');
    pClockMixedMat.extendedEquipped!.top!.armorMaterial = 'cloth';
    pClockMixedMat.equipped.armor!.armorMaterial = 'cloth';
    const m2 = resolveArmorMastery({ jobId: 'asura', mode: 'campaign', profile: pClockMixedMat });
    const eq2 = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'asura', profile: pClockMixedMat, m1Data: world });
    expect(eq2.fullSetActive.clock).toBe(true);
    expect(m2.matchingCount).toBe(4);
    expect(m2.weightSum).toBe(0.7);
    expect(m2.effectiveK).toBe(0.7);
  });

  it('verifies live engine behaviors: Cloth cast speed, Leather move speed, Light hit recovery, Heavy HP+physDR+no-heal swap, Plate cast hyper-armor', () => {
    // 1. Cloth: cast_speed skill ticks shorten vs non-native
    const pClothNative = makeArmorProfile('elementalist', 'moon', 5, 'cloth');
    const pClothOff = makeArmorProfile('elementalist', 'moon', 5, 'plate');
    const engClothN = makeEngine(pClothNative);
    const engClothO = makeEngine(pClothOff);
    const castSkill = engClothN.getAvailableSkills().find((s) => s.scalingMode === 'cast_speed')!;
    expect(castSkill).toBeDefined();
    engClothN.tryStartSkill(castSkill, false);
    engClothO.tryStartSkill(castSkill, false);
    expect(engClothN.player.skillEffectiveTotalTicks).toBeLessThan(engClothO.player.skillEffectiveTotalTicks);

    // 2. Leather: walk distance increases by 18% over 20 ticks
    const pLeatherN = makeArmorProfile('ranger', 'banner', 5, 'leather');
    const pLeatherO = makeArmorProfile('ranger', 'banner', 5, 'plate');
    const engLN = makeEngine(pLeatherN);
    const engLO = makeEngine(pLeatherO);
    const startX = 400;
    engLN.player.x = startX;
    engLO.player.x = startX;
    for (let i = 0; i < 20; i++) {
      const inp = createEmptyRawInput();
      inp.right = true;
      engLN.step(inp);
      engLO.step(inp);
    }
    const distN = engLN.player.x - startX;
    const distO = engLO.player.x - startX;
    expect(distN / distO).toBeCloseTo(1.18, 2);

    // 3. Light: hitstun ticks shorten from 14 -> 12
    const pLightN = makeArmorProfile('weapon_master', 'storm', 5, 'light');
    const pLightO = makeArmorProfile('weapon_master', 'storm', 5, 'plate');
    const engLiN = makeEngine(pLightN);
    const engLiO = makeEngine(pLightO);
    const dmN = engLiN as unknown as { damagePlayerFromEnemy: Function };
    const dmO = engLiO as unknown as { damagePlayerFromEnemy: Function };
    engLiN.enemies[0]!.atkPower = 100;
    engLiO.enemies[0]!.atkPower = 100;
    engLiN.enemies[0]!.def.tier = 'normal';
    engLiO.enemies[0]!.def.tier = 'normal';
    engLiN.enemies[0]!.aiMoveShape = 'rect';
    engLiO.enemies[0]!.aiMoveShape = 'rect';
    engLiN.enemies[0]!.aiMoveIcon = 'slash';
    engLiO.enemies[0]!.aiMoveIcon = 'slash';
    dmN.damagePlayerFromEnemy(engLiN.enemies[0]);
    dmO.damagePlayerFromEnemy(engLiO.enemies[0]);
    expect(engLiO.player.hitstunTicks).toBe(14);
    expect(engLiN.player.hitstunTicks).toBe(12);

    // 4. Heavy: +24% maxHp, 7.2% physical-only direct DR (not spell), no free heal on swap!
    const pHeavyN = makeArmorProfile('berserker', 'clock', 5, 'heavy');
    const pHeavyO = makeArmorProfile('berserker', 'clock', 5, 'cloth');
    const engHN = makeEngine(pHeavyN);
    const engHO = makeEngine(pHeavyO);
    expect(engHN.player.maxHp / engHO.player.maxHp).toBeCloseTo(1.24, 2);
    // Physical hit reduced by 7.2%
    engHN.enemies[0]!.atkPower = 1000;
    engHO.enemies[0]!.atkPower = 1000;
    engHN.enemies[0]!.def.tier = 'normal';
    engHO.enemies[0]!.def.tier = 'normal';
    engHN.enemies[0]!.aiMoveIcon = 'slash';
    engHO.enemies[0]!.aiMoveIcon = 'slash';
    const hpBeforePhysN = engHN.player.hp;
    const hpBeforePhysO = engHO.player.hp;
    (engHN as unknown as { damagePlayerFromEnemy: Function }).damagePlayerFromEnemy(engHN.enemies[0]);
    (engHO as unknown as { damagePlayerFromEnemy: Function }).damagePlayerFromEnemy(engHO.enemies[0]);
    expect(hpBeforePhysN - engHN.player.hp).toBe(928);
    expect(hpBeforePhysO - engHO.player.hp).toBe(1000);
    // Spell hit (lightning) is NOT reduced by Heavy physical DR
    engHN.enemies[0]!.aiMoveIcon = 'lightning';
    const hpBeforeSpell = engHN.player.hp;
    (engHN as unknown as { damagePlayerFromEnemy: Function }).damagePlayerFromEnemy(engHN.enemies[0]);
    expect(hpBeforeSpell - engHN.player.hp).toBe(1000);
    // Swapping off-armor -> heavy via syncPlayerMaxHpAfterSwap NEVER grants free HP!
    engHO.player.hp = 500;
    for (const s of ARMOR_FIVE_SLOTS) {
      engHO.profile.extendedEquipped![s]!.armorMaterial = 'heavy';
    }
    engHO.profile.equipped.armor!.armorMaterial = 'heavy';
    engHO.syncPlayerMaxHpAfterSwap();
    expect(engHO.player.maxHp).toBe(engHN.player.maxHp);
    expect(engHO.player.hp).toBe(500);

    // 5. Plate 5/5 campaign: resists normal ground hitstun during cast_speed skill (still takes 12% reduced dmg); boss launch & Arena STILL interrupt!
    const pPlate = makeArmorProfile('asura', 'clock', 5, 'plate');
    const engPl = makeEngine(pPlate, false);
    const asuraCast = engPl.getAvailableSkills().find((s) => s.scalingMode === 'cast_speed')!;
    expect(asuraCast).toBeDefined();
    expect(engPl.tryStartSkill(asuraCast, false)).toBe(true);
    engPl.enemies[0]!.atkPower = 1000;
    engPl.enemies[0]!.def.tier = 'normal';
    engPl.enemies[0]!.aiMoveShape = 'rect';
    engPl.enemies[0]!.aiMoveIcon = 'slash';
    const hpPlBefore = engPl.player.hp;
    (engPl as unknown as { damagePlayerFromEnemy: Function }).damagePlayerFromEnemy(engPl.enemies[0]);
    expect(hpPlBefore - engPl.player.hp).toBe(880); // 12% phys DR applied
    expect(engPl.player.activeSkill?.id).toBe(asuraCast.id); // Cast NOT interrupted!
    expect(engPl.player.state).toBe('skill');

    // Boss launch STILL interrupts Plate cast hyper-armor!
    engPl.enemies[0]!.def.tier = 'boss';
    (engPl as unknown as { damagePlayerFromEnemy: Function }).damagePlayerFromEnemy(engPl.enemies[0]);
    expect(engPl.player.activeSkill).toBeNull();
    expect(engPl.player.state).toBe('airborne');

    // Arena disables Plate 5/5 cast hyper-armor!
    const engPlArena = makeEngine(makeArmorProfile('asura', 'clock', 5, 'plate'), true);
    const arenaCast = engPlArena.getAvailableSkills().find((s) => s.scalingMode === 'cast_speed')!;
    expect(engPlArena.tryStartSkill(arenaCast, false)).toBe(true);
    engPlArena.enemies[0]!.atkPower = 100;
    engPlArena.enemies[0]!.def.tier = 'normal';
    engPlArena.enemies[0]!.aiMoveShape = 'rect';
    engPlArena.enemies[0]!.aiMoveIcon = 'slash';
    (engPlArena as unknown as { damagePlayerFromEnemy: Function }).damagePlayerFromEnemy(engPlArena.enemies[0]);
    expect(engPlArena.player.activeSkill).toBeNull();
    expect(engPlArena.player.state).toBe('hitstun');
  });

  it('converts all 5 worn slots & bag items atomically by UID, preserves craft/UID/sets, and rolls back on failure', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new DualSlotSaveManager(storage);
    const p = makeArmorProfile('elementalist', 'clock', 5, 'plate');
    // Set craft on shoes & shoulder to confirm preservation
    p.extendedEquipped!.shoes!.reinforceLevel = 11;
    p.extendedEquipped!.shoes!.enchantCardId = 'card_tau_guard';

    // Preview before converting shoes from plate -> cloth
    const shoes = p.extendedEquipped!.shoes!;
    const prev = previewArmorMaterialConversion(p, shoes, 'cloth', 'campaign');
    expect(prev.isWorn).toBe(true);
    expect(prev.before.weightSum).toBe(0);
    expect(prev.after.weightSum).toBe(0.125);
    expect(prev.epicSetsBefore).toEqual(prev.epicSetsAfter); // Epic set count unchanged!

    // Convert all 5 worn slots to cloth via atomic commit
    for (const slot of ARMOR_FIVE_SLOTS) {
      const piece = p.extendedEquipped![slot]!;
      const res = convertArmorMaterialByUid(p, piece.uid, 'cloth', (cand) => saveMgr.saveProfile(cand));
      expect(res.success).toBe(true);
      expect(res.converted?.uid).toBe(piece.uid);
      expect(res.converted?.armorMaterial).toBe('cloth');
    }
    expect(p.extendedEquipped!.shoes!.reinforceLevel).toBe(11);
    expect(p.extendedEquipped!.shoes!.enchantCardId).toBe('card_tau_guard');
    expect(p.materials.gold).toBe(100_000 - 5 * 5000);
    expect(p.materials.coloredCubes).toBe(200 - 5 * 20);
    expect(resolveArmorMastery({ jobId: 'elementalist', mode: 'campaign', profile: p }).effectiveK).toBe(1.2);

    // Reload from DualSlotSaveManager confirms persistence!
    const reloaded = saveMgr.loadProfile(p.characterId).data!;
    expect(reloaded.extendedEquipped!.shoes!.armorMaterial).toBe('cloth');
    expect(reloaded.extendedEquipped!.shoes!.reinforceLevel).toBe(11);

    // Same-material / double-click rejected with zero deduction
    const goldBefore = p.materials.gold;
    const dupRes = convertArmorMaterialByUid(p, shoes.uid, 'cloth');
    expect(dupRes.success).toBe(false);
    expect(p.materials.gold).toBe(goldBefore);

    // Two same-name bag copies: only exact selected UID converts!
    const bagA = makeArmor('tide85_clock_belt', 'uid_bag_belt_A', 'plate');
    const bagB = makeArmor('tide85_clock_belt', 'uid_bag_belt_B', 'plate');
    p.inventory.push(bagA, bagB);
    expect(convertArmorMaterialByUid(p, 'uid_bag_belt_A', 'leather').success).toBe(true);
    expect(p.inventory.find((g) => g.uid === 'uid_bag_belt_A')!.armorMaterial).toBe('leather');
    expect(p.inventory.find((g) => g.uid === 'uid_bag_belt_B')!.armorMaterial).toBe('plate');

    // Commit failure rolls back completely
    const snapBeforeFail = JSON.stringify(p);
    const failRes = convertArmorMaterialByUid(p, 'uid_bag_belt_B', 'light', () => ({
      ok: false,
      error: 'Disk write failed',
    }));
    expect(failRes.success).toBe(false);
    expect(JSON.stringify(p)).toBe(snapBeforeFail);

    // Vault/stale UID & insufficient gold rejected
    expect(convertArmorMaterialByUid(p, 'uid_not_owned_vault', 'cloth').success).toBe(false);
    p.materials.gold = 4999;
    expect(convertArmorMaterialByUid(p, 'uid_bag_belt_B', 'light').success).toBe(false);
  });
});
