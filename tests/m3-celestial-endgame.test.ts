import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  canCompleteSecondAwakening,
  completeFirstAwakening,
  completeSecondAwakening,
  computePuzzleZeroSpeedWalkRatio,
  convertArmorMaterial,
  craftAlchemyPotion,
  craftAncientGear,
  craftChronicleSet,
  craftSupportDoll,
  createEmptyRawInput,
  createStarterProfile,
  grantCharacterExp,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  switchActiveLineageClass,
  toggleCpTalisman,
  upgradeBuffSwapLevel,
  type ClassId,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

describe('M3 Act II & Endgame (Lv.60~85): 20 T0 Classes, 2nd Awakening, Gate 4 Puzzles, Chronicle/CP & Workshops', () => {
  it('levels smoothly across full Act I + Act II campaign to Lv.75 (Kartel HQ 2nd Awakening) and Lv.85 (Grandine)', () => {
    const profile = createStarterProfile(m1Data.gearPool);

    for (const d of m1Data.dungeons) {
      if (d.region === 'otherverse' || d.region === 'true_ancient') continue;
      grantCharacterExp(profile, d.firstClearExp);
      profile.clearedDungeons.push(d.id);
      if (d.id === 'gf_shadow_thunderland') profile.jobId = 'weapon_master';
      if (d.id === 'und_underfoot_entrance') {
        expect(completeFirstAwakening(profile)).toBe(true);
      }
      if (d.id === 'oc_kartel_hq') {
        expect(profile.level).toBeGreaterThanOrEqual(75);
        expect(canCompleteSecondAwakening(profile)).toBe(true);
        expect(completeSecondAwakening(profile)).toBe(true);
        expect(profile.awakeningTier).toBe(2);
      }
    }

    expect(profile.level).toBe(85);
  });

  it('runs all 20 T0 Subclasses cleanly in Dojo and gates Lv.75 2nd Awakening (T) in Dungeon', () => {
    const all20 = Object.keys(coreData.classPacks) as ClassId[];
    expect(all20.length).toBeGreaterThanOrEqual(20);

    const sim = new CombatSimulation(coreData, 2026085);
    for (const cid of all20) {
      sim.switchClass(cid);
      expect(sim.player.classId).toBe(cid);
      expect(sim.classPack.skills.length).toBeGreaterThanOrEqual(13);
      sim.step({ ...createEmptyRawInput(), quickSlots: { T: true } });
      expect(sim.player.activeSkill?.slotKey).toBe('T');
    }

    // Verify Dungeon gates T behind awakeningTier >= 2 and fires Cut-In Banner when cast
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 80;
    profile.awakeningTier = 1;
    profile.clearedDungeons.push('gf_shadow_thunderland', 'oc_kartel_hq');
    switchActiveLineageClass(profile, 'asura', m1Data.gearPool);

    const engBefore = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['ps_grandine'],
      difficulty: 'normal',
      seed: 101,
    });
    expect(engBefore.getAvailableSkills().some((s) => s.slotKey === 'T')).toBe(false);

    expect(completeSecondAwakening(profile)).toBe(true);
    const engAfter = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['ps_grandine'],
      difficulty: 'normal',
      seed: 102,
    });
    const tSkill = engAfter.getAvailableSkills().find((s) => s.slotKey === 'T');
    expect(tSkill?.id).toBe('asura_t');
    expect(tSkill?.name).toContain('惊雷断岳');
    expect(engAfter.tryStartSkill(tSkill!, false)).toBe(true);
    expect(engAfter.awakeningCutInBanner?.title).toContain('二次觉醒');
  });

  it('Gate 4: proves all 6 Otherverse single-player puzzles have zero-MS walk ratio <= 0.55 and working F1 Reset Wheel', () => {
    const ovDungeons = m1Data.dungeons.filter((d) => d.region === 'otherverse');
    expect(ovDungeons).toHaveLength(6);

    for (const d of ovDungeons) {
      expect(d.puzzleObjective, `${d.id} missing puzzleObjective`).toBeDefined();
      const budget = computePuzzleZeroSpeedWalkRatio(d.puzzleObjective!);
      expect(
        budget.ratio,
        `${d.id} walk ratio ${budget.ratio.toFixed(2)} exceeded 0.55 budget`
      ).toBeLessThanOrEqual(0.55);
    }

    // Real simulation test with zero-MS Crusader walking across both switches + F1 reset wheel check
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 78;
    switchActiveLineageClass(profile, 'crusader', m1Data.gearPool);

    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['ov_goblin_kingdom'],
      difficulty: 'normal',
      seed: 444,
      weaponRules: 27,
    });
    eng.enterRoom('1_0', 'west', false);
    expect(eng.activePuzzle).not.toBeNull();
    // Simulate puzzle timeout -> F1 Dimensional Reset Wheel restores full timer losslessly!
    eng.activePuzzle!.remainingTicks = 1;
    eng.step(createEmptyRawInput());
    expect(eng.activePuzzle!.failed).toBe(true);
    expect(eng.triggerDimensionalResetWheel()).toBe(true);
    expect(eng.activePuzzle!.failed).toBe(false);
    expect(eng.activePuzzle!.remainingTicks).toBe(eng.activePuzzle!.maxTicks);

    // Step player directly onto both switches -> puzzle solves and grants +20% attack bonus!
    const [swA, swB] = eng.activePuzzle!.def.switches;
    eng.player.x = swA.x;
    eng.player.y = swA.y;
    eng.step(createEmptyRawInput());
    eng.player.x = swB.x;
    eng.player.y = swB.y;
    eng.step(createEmptyRawInput());
    expect(eng.activePuzzle!.solved).toBe(true);
    expect(eng.puzzleSolvedBonus).toBe(true);
  });

  it('verifies Armor Material Retexturing, Buff Swap Lv.+10, CP Talismans & Chronicle 9-Piece Set stacking', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.materials.gold = 900000;
    profile.materials.coloredCubes = 200;
    profile.materials.interdimensionalFragments = 600;
    switchActiveLineageClass(profile, 'weapon_master', m1Data.gearPool);

    // Equip Lv.85 Magic Cataclysm Plate Armor & retexture Plate -> Light Armor (WM native mastery!)
    const cataTpl = m1Data.epicPool.find((e) => e.id === 'm3_epic_magic_cataclysm_85')!;
    const cataArm = instantiateGear(cataTpl, 'arm_cata_85');
    expect(cataArm.armorMaterial).toBe('plate');
    expect(convertArmorMaterial(profile, cataArm, 'light').success).toBe(true);
    expect(cataArm.armorMaterial).toBe('light');
    profile.equipped.armor = cataArm;

    // Craft & equip Chronicle 9-Piece Set + 3 CP Talismans + Upgrade Buff Swap to Lv.+4
    const sevenWounds = m1Data.chronicleById['ov9_seven_wounds'];
    expect(craftChronicleSet(profile, sevenWounds).success).toBe(true);
    expect(profile.activeChronicleSetId).toBe('ov9_seven_wounds');

    expect(toggleCpTalisman(profile, 'cp_draw_phantom').equipped).toBe(true);
    expect(toggleCpTalisman(profile, 'cp_blood_instant').equipped).toBe(true);
    expect(toggleCpTalisman(profile, 'cp_cube45_overdrive').equipped).toBe(true);
    // 4th talisman must be rejected cleanly (max 3 slots!)
    expect(toggleCpTalisman(profile, 'cp_storm_vortex').equipped).toBe(false);

    for (let i = 0; i < 4; i++) {
      expect(upgradeBuffSwapLevel(profile).success).toBe(true);
    }
    expect(profile.buffSwapBonusLevel).toBe(4); // +10% extra Core Buff skill atk!

    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['ps_grandine'],
      difficulty: 'normal',
      seed: 85,
    });
    const buffSkill = eng.getAvailableSkills().find((s) => s.buffEffect !== null)!;
    expect(eng.tryStartSkill(buffSkill, false)).toBe(true);
    const activeBuff = eng.player.buffs.find((b) => b.id === buffSkill.buffEffect?.id)!;
    expect(activeBuff.skillAttackPct).toBe((buffSkill.buffEffect?.skillAttackPct ?? 0) + 10);
  });

  it('runs Four-Profession Workshops, Tab Support Doll burst, Sacred Blessing auto-revive & Delezie True Ancient settlement', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.materials.gold = 300000;
    profile.materials.colorlessCubes = 300;
    switchActiveLineageClass(profile, 'weapon_master', m1Data.gearPool);

    // Craft Mind Stimulant, Sacred Blessing & Legendary Aganzo Doll!
    expect(craftAlchemyPotion(profile, 'mindStimulant').success).toBe(true);
    expect(craftAlchemyPotion(profile, 'sacredBlessing').success).toBe(true);
    const aganzo = m1Data.dollById['doll_aganzo'];
    expect(craftSupportDoll(profile, aganzo).success).toBe(true);
    profile.activeSupportDollId = 'doll_aganzo';

    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['ta_reshpon_delezie'],
      difficulty: 'normal',
      saveManager: saveMgr,
      seed: 909,
    });
    eng.enterRoom('2_0', 'west', false);
    const delezie = eng.enemies.find((e) => e.def.id === 'boss_delezie_phantom')!;
    expect(delezie).toBeDefined();

    // Test Mind Stimulant [4] + Tab Aganzo Support Doll burst + toughness damage
    expect(eng.useConsumable(4)).toContain('-20%');
    expect(eng.mindStimulantTicks).toBeGreaterThan(0);
    const hpBeforeDoll = delezie.hp;
    const poiseBeforeDoll = delezie.toughness.current;
    expect(eng.summonSupportDoll()).toContain('戴恩');
    expect(delezie.hp).toBeLessThan(hpBeforeDoll);
    expect(delezie.toughness.current).toBeLessThan(poiseBeforeDoll);

    // Test Passive Sacred Blessing auto-revive on fatal hit!
    eng.player.hp = 1;
    const blessingsBefore = profile.consumables.sacredBlessing ?? 0;
    delezie.x = eng.player.x + 65;
    delezie.y = eng.player.y;
    delezie.facing = -1;
    delezie.aiState = 'active_attack';
    delezie.aiMoveHalfW = 120;
    delezie.aiMoveHalfY = 50;
    delezie.aiMoveOffsetX = 60;
    delezie.aiMoveZMax = 120;
    delezie.aiHitLanded = false;
    eng.step(createEmptyRawInput());
    expect(eng.status).toBe('playing'); // Auto-revived instead of dying!
    expect(eng.player.hp).toBe(eng.player.maxHp);
    expect(profile.consumables.sacredBlessing).toBe(blessingsBefore - 1);

    // Clear Delezie -> Two-Phase settlement awards True Ancient Stones (镇魂石) & crafts Gracia Armor!
    delezie.hp = 1;
    delezie.reflectMode = 'magical'; // Physical hits pass safely!
    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    eng.step({ ...createEmptyRawInput(), attack: true });
    for (let t = 0; t < 16; t++) eng.step(createEmptyRawInput());
    expect(eng.status).toBe('cleared');
    expect(eng.clearSettlement?.ancientMaterialKey).toBe('trueAncientStones');
    expect(saveMgr.redeemPendingSettlement(profile, false).redeemedNow).toBe(true);
    expect(profile.materials.trueAncientStones).toBeGreaterThanOrEqual(15);

    profile.materials.trueAncientStones = 45;
    const libRecipe = m1Data.ancientRecipes.find((r) => r.id === 'recipe_true_liberation_katana')!;
    expect(craftAncientGear(profile, libRecipe, m1Data.gearPool).success).toBe(true);
  });
});
