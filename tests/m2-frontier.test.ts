import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DEATH_TOWER_MAX_FLOOR,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  SeededPRNG,
  attemptJunRefine,
  buildDeathTowerFloorDungeon,
  canCompleteFirstAwakening,
  completeAlbertChallenge,
  completeFirstAwakening,
  craftAncientGear,
  craftEpicFromFragments,
  createEmptyRawInput,
  createStarterProfile,
  getDeathTowerFloorMeta,
  getRefineIndepBonusPct,
  grantCharacterExp,
  inheritEnhancementLossless,
  instantiateGear,
  learnAlbertStealSkill,
  loadM1CampaignData,
  loadValidatedGameData,
  rollVeryHardHellDrop,
  switchActiveLineageClass,
  toggleHellWishlistItem,
  type ClassId,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

describe('M2 Frontier (Lv.1~60): 5 Lineages, 1st Awakening, Hell Party, Ancient & 45F Death Tower', () => {
  it('levels smoothly across all 44 Act I dungeons: Lv.18 Grand Flores -> Lv.50 Underfoot Awakening -> Lv.60 Finale', () => {
    const profile = createStarterProfile(m1Data.gearPool);

    const act1Regions = new Set([
      'lorien',
      'grand_flores',
      'sky_tower',
      'behemoth',
      'underfoot',
      'mount_thunderime',
      'north_myre',
      'ancient_arad',
    ]);
    const act1Dungeons = m1Data.dungeons.filter((d) => act1Regions.has(d.region));
    expect(act1Dungeons).toHaveLength(44);

    for (const d of act1Dungeons) {
      grantCharacterExp(profile, d.firstClearExp);
      profile.clearedDungeons.push(d.id);
      if (d.id === 'gf_shadow_thunderland') {
        expect(profile.level).toBeGreaterThanOrEqual(18);
        profile.jobId = 'weapon_master';
      }
      if (d.id === 'und_underfoot_entrance') {
        expect(profile.level).toBeGreaterThanOrEqual(50);
        expect(canCompleteFirstAwakening(profile)).toBe(true);
      }
    }

    expect(profile.level).toBeGreaterThanOrEqual(60);
    // Classic T0 jobs unlock steal skills by defeating Albert in Lv.35 challenge (F08)
    expect(learnAlbertStealSkill(profile)).toBe(false);
    expect(completeAlbertChallenge(profile)).toBe(true);
    expect(completeFirstAwakening(profile)).toBe(true);
    expect(profile.awakeningTier).toBe(1);
  });

  it('runs all 6 flagship classes across 5 classic lineages in Dojo & Dungeon and gates R 1st Awakening cleanly', () => {
    const classes: ClassId[] = [
      'weapon_master',
      'berserker',
      'striker',
      'ranger',
      'elementalist',
      'monk',
    ];
    const sim = new CombatSimulation(coreData, 2026);
    for (const cid of classes) {
      sim.switchClass(cid);
      expect(sim.player.classId).toBe(cid);
      expect(sim.classPack.skills.length).toBeGreaterThanOrEqual(12);
      // Execute 1st Awakening R skill inside Dojo sandbox
      sim.step({ ...createEmptyRawInput(), quickSlots: { R: true } });
      expect(sim.player.activeSkill?.slotKey).toBe('R');
    }

    // Verify Lv.50 1st Awakening unlocks R ultimate in Campaign Dungeon + emits Cut-In banner!
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 52;
    profile.clearedDungeons.push('gf_shadow_thunderland', 'und_shadow_labyrinth');
    switchActiveLineageClass(profile, 'striker', m1Data.gearPool);

    const engBefore = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['sky_castellan_chamber'],
      difficulty: 'normal',
      seed: 10,
    });
    expect(engBefore.getAvailableSkills().some((s) => s.slotKey === 'R')).toBe(false);

    expect(completeFirstAwakening(profile)).toBe(true);
    const engAfter = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['sky_castellan_chamber'],
      difficulty: 'normal',
      seed: 11,
    });
    const rSkill = engAfter.getAvailableSkills().find((s) => s.slotKey === 'R');
    expect(rSkill?.name).toContain('破军强踢');
    expect(engAfter.tryStartSkill(rSkill!, false)).toBe(true);
    expect(engAfter.awakeningCutInBanner?.title).toContain('武魁');
  });

  it('guarantees Small Iron Pillar 1~8 Fixed-Damage Refining (+46% IndepAtk) & Linus Lossless Inherit', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.materials.powerfulEnergies = 9999;
    profile.materials.gold = 50000;
    const wpn = profile.equipped.weapon!;
    const rng = new SeededPRNG(777);

    let prevLv = 0;
    let sawPity = false;
    let tries = 0;
    while ((wpn.refineLevel ?? 0) < 8 && tries < 120) {
      tries += 1;
      const out = attemptJunRefine(profile, wpn, rng);
      expect(out.executed).toBe(true);
      expect(out.newRefineLevel).toBeGreaterThanOrEqual(prevLv); // Zero regression!
      if (out.wasPityGuaranteed) sawPity = true;
      prevLv = out.newRefineLevel;
    }

    expect(wpn.refineLevel).toBe(8);
    expect(getRefineIndepBonusPct(8)).toBe(46);
    expect(sawPity).toBe(true);

    // Linus Lossless Inherit transfers both Reinforce + Refine onto Elenoire Epic!
    wpn.reinforceLevel = 12;
    const elenoire = instantiateGear(
      m1Data.epicPool.find((e) => e.id === 'm2_epic_elenoire_50')!,
      'gear_epic_target'
    );
    expect(inheritEnhancementLossless(profile, wpn, elenoire).success).toBe(true);
    expect(elenoire.reinforceLevel).toBe(12);
    expect(elenoire.refineLevel).toBe(8);
    expect(wpn.refineLevel).toBe(0);
  });

  it('Gate 7: verifies 200 Very Hard Hell Party runs (2.5x wishlist, 10~15 frags, 100-frag direct craft & Ancient Shop)', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.materials.gold = 500000;
    profile.hellWishlist = [];
    expect(toggleHellWishlistItem(profile, 'm2_epic_elenoire_50').added).toBe(true);
    const rng = new SeededPRNG(20260601);

    let totalEpics = 0;
    let wishlistHits = 0;
    for (let i = 0; i < 200; i++) {
      const res = rollVeryHardHellDrop(profile, m1Data.epicPool, rng, `sim_${i}`);
      expect(res.totalFragments).toBeGreaterThanOrEqual(10);
      expect(res.totalFragments).toBeLessThanOrEqual(15);
      if (res.droppedEpic) {
        totalEpics += 1;
        if (res.wishlistHit) wishlistHits += 1;
      }
      for (const [id, cnt] of Object.entries(res.fragmentsGained)) {
        profile.epicFragments![id] = (profile.epicFragments![id] ?? 0) + cnt;
      }
    }

    expect(totalEpics).toBeGreaterThan(8);
    expect(wishlistHits).toBeGreaterThan(0);
    expect(profile.epicFragments!['m2_epic_elenoire_50']).toBeGreaterThanOrEqual(100);

    // 100-Fragment direct Epic Encyclopedia craft!
    const elenoireTpl = m1Data.epicPool.find((e) => e.id === 'm2_epic_elenoire_50')!;
    const craftRes = craftEpicFromFragments(profile, elenoireTpl);
    expect(craftRes.success).toBe(true);
    expect(profile.inventory.some((g) => g.templateId === 'm2_epic_elenoire_50')).toBe(true);

    // Deterministic Ancient Legendary Crafting Shop (Terranite Zanbato)
    const terraniteRecipe = m1Data.ancientRecipes.find((r) => r.id === 'recipe_terranite_zanbato')!;
    profile.materials.terraniteOres = 35;
    const ancRes = craftAncientGear(profile, terraniteRecipe, m1Data.gearPool);
    expect(ancRes.success).toBe(true);
    expect(ancRes.item?.name).toContain('陨晶');
  });

  it('enforces M2 Boss Mechanics (Guardian Reflect, Nugol Spin, Headless Grab-Dismount) & Hell Intrusion Settlement', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 55;
    profile.jobId = 'weapon_master';
    profile.hellRiftGauge = 100; // Free Very Hard Hell Party Rift ready!

    // 1. Guardian Milia physical reflect inside King's Ruin
    const ruinEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['ancient_kings_ruin'],
      difficulty: 'normal',
      saveManager: saveMgr,
      hellMode: true,
      isFreeHellRift: true,
      seed: 303,
    });
    ruinEng.enterRoom('1_0', 'west', false);
    const guardian = ruinEng.enemies.find((e) => e.def.id === 'elite_guardian_milia')!;
    expect(guardian).toBeDefined();
    guardian.reflectMode = 'physical';
    guardian.x = ruinEng.player.x + 70;
    guardian.y = ruinEng.player.y;
    const hpBeforeReflect = ruinEng.player.hp;
    ruinEng.step({ ...createEmptyRawInput(), attack: true });
    for (let t = 0; t < 12; t++) ruinEng.step(createEmptyRawInput());
    expect(ruinEng.player.hp).toBeLessThan(hpBeforeReflect); // Reflected physical damage!

    // 2. Enter Fairy Shrine (2_0) -> spawns Very Hard Hell Party Crimson Steel King!
    ruinEng.enterRoom('2_0', 'west', false);
    const steelKing = ruinEng.enemies.find((e) => e.def.id === 'boss_hell_steel_king')!;
    expect(steelKing).toBeDefined();
    steelKing.hp = 1;
    steelKing.x = ruinEng.player.x + 65;
    steelKing.y = ruinEng.player.y;
    ruinEng.player.state = 'idle';
    ruinEng.player.activeSkill = null;
    ruinEng.step({ ...createEmptyRawInput(), attack: true });
    for (let t = 0; t < 14; t++) ruinEng.step(createEmptyRawInput());
    expect(ruinEng.hellIntrusionCleared).toBe(true);
    expect(ruinEng.hellDropResult?.totalFragments).toBeGreaterThanOrEqual(10);

    // 3. Clear Boss Room (3_0 Borodin) -> Two-Phase settlement grants Borodin Seals & resets free Hell Rift!
    ruinEng.enterRoom('3_0', 'west', false);
    for (const e of ruinEng.enemies) {
      e.hp = 1;
      e.x = ruinEng.player.x + 65;
      e.y = ruinEng.player.y;
    }
    ruinEng.player.state = 'idle';
    ruinEng.player.activeSkill = null;
    ruinEng.step({ ...createEmptyRawInput(), attack: true });
    for (let t = 0; t < 18; t++) ruinEng.step(createEmptyRawInput());

    expect(ruinEng.status).toBe('cleared');
    expect(ruinEng.clearSettlement?.ancientMaterialKey).toBe('borodinSeals');
    expect(ruinEng.clearSettlement?.hellRiftCleared).toBe(true);

    const redeemed = saveMgr.redeemPendingSettlement(profile, false);
    expect(redeemed.redeemedNow).toBe(true);
    expect(profile.materials.borodinSeals).toBe(12);
    expect(profile.hellRiftGauge).toBe(0);

    // 4. Worm Nugol spin deflects ranged (>180px) & breaks on close-range counter!
    const nugolEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['ancient_screaming_cavern'],
      difficulty: 'normal',
      seed: 404,
    });
    nugolEng.enterRoom('3_0', 'west', false);
    const nugol = nugolEng.enemies.find((e) => e.def.id === 'boss_nugol')!;
    nugol.spinDeflectActive = true;
    nugol.aiState = 'windup';
    nugol.x = nugolEng.player.x + 70;
    nugol.y = nugolEng.player.y;
    const tBefore = nugol.toughness.current;
    nugolEng.step({ ...createEmptyRawInput(), attack: true });
    for (let t = 0; t < 14; t++) nugolEng.step(createEmptyRawInput());
    expect(nugol.spinDeflectActive).toBe(false);
    expect(nugol.toughness.current).toBeLessThanOrEqual(tBefore - 35);
  });

  it('runs all 45 floors of Tower of the Dead (no potions, cube regeneration from 0, F30 Awakening trial)', () => {
    for (let f = 1; f <= DEATH_TOWER_MAX_FLOOR; f++) {
      const meta = getDeathTowerFloorMeta(f);
      const d = buildDeathTowerFloorDungeon(f);
      expect(d.rooms).toHaveLength(1);
      expect(meta.floor).toBe(f);
    }

    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 50;
    profile.jobId = 'weapon_master';
    const f30Dungeon = buildDeathTowerFloorDungeon(30);
    const towerEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: f30Dungeon,
      difficulty: 'master',
      isDeathTower: true,
      towerFloor: 30,
      towerCubes: 0,
      seed: 555,
    });

    // External potions MUST be blocked inside Death Tower!
    const remiBefore = profile.consumables.remiKiss;
    const msg = towerEng.useConsumable(1);
    expect(msg).toContain('禁用外部药水');
    expect(profile.consumables.remiKiss).toBe(remiBefore);

    // Clear Floor 30 -> advances towerHighestFloor to 30 & qualifies character for Lv.50 1st Awakening!
    for (const e of towerEng.enemies) {
      e.hp = 1;
      e.x = towerEng.player.x + 65;
      e.y = towerEng.player.y;
    }
    towerEng.step({ ...createEmptyRawInput(), attack: true });
    for (let t = 0; t < 16; t++) towerEng.step(createEmptyRawInput());

    expect(towerEng.status).toBe('cleared');
    expect(towerEng.towerFloorCleared).toBe(true);
    expect(profile.towerHighestFloor).toBe(30);
    expect(canCompleteFirstAwakening(profile)).toBe(true);

    // Between-floor blessing replenishes +4 tower cubes
    towerEng.applyTowerBlessing('atk_18');
    expect(towerEng.towerCubes).toBe(4);
    expect(towerEng.player.fairyAttackBonusPct).toBe(18);
  });
});
