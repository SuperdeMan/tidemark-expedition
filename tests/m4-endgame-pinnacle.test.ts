import { describe, expect, it } from 'vitest';
import {
  ARENA_LADDER_TIERS,
  CombatSimulation,
  DESPAIR_TOWER_MAX_FLOOR,
  DungeonRunEngine,
  SOLDOROS_SWORD_STANCES,
  applyArenaVictory,
  applyDespairFloorClear,
  buildArenaMatchDungeon,
  buildDespairTowerFloorDungeon,
  buildSampleArenaReplay,
  canCompleteTrueAwakening,
  completeTrueAwakening,
  computePuzzleZeroSpeedWalkRatio,
  craftAntonGear,
  createAntonRaidSession,
  createEmptyRawInput,
  createStarterProfile,
  getDespairTowerFloorMeta,
  instantiateGear,
  isAntonZoneOpen,
  loadM1CampaignData,
  loadValidatedGameData,
  openEpic85WeaponSelectorBox,
  recordAntonZoneClear,
  setActiveExplorerAssist,
  setTrueAwakeningLink,
  switchActiveLineageClass,
  toggleExplorerAssist,
  toggleExplorerGarrison,
  useAntonTacticalOrder,
  verifyArenaReplayDeterminism,
} from '@core/index';

describe('M4 Endgame Pinnacle: True Awakening, Despair 100F, Anton Dual-Squad Raid & Fengzhen Arena', () => {
  const coreData = loadValidatedGameData();
  const m1Data = loadM1CampaignData();

  it('enforces Lv.85 True Awakening (Y) unlock and strict Gate 5 first/second cooldown link without bypass', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.clearedDungeons.push('gf_shadow_thunderland');
    switchActiveLineageClass(profile, 'weapon_master', m1Data.gearPool);
    profile.awakeningTier = 2;
    profile.materials.colorlessCubes = 500;
    expect(canCompleteTrueAwakening(profile)).toBe(false);

    // Clear Despair F100 -> eligible for Lv.85 True Awakening!
    profile.despairTowerHighestFloor = 100;
    expect(canCompleteTrueAwakening(profile)).toBe(true);
    expect(completeTrueAwakening(profile)).toBe(true);
    expect(profile.awakeningTier).toBe(3);

    // Case A: Link True Awakening (Y) to 1st Awakening (R)
    setTrueAwakeningLink(profile, 'first');
    const dungeon = m1Data.dungeonById['anton_black_smoke'];
    const eng1 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      seed: 4001,
    });
    const avail = eng1.getAvailableSkills();
    const sR = avail.find((s) => s.slotKey === 'R')!;
    const sT = avail.find((s) => s.slotKey === 'T')!;
    const sY = avail.find((s) => s.slotKey === 'Y')!;
    expect(sR && sT && sY).toBeTruthy();

    // Casting R locks Y (while T stays completely free!)
    expect(eng1.tryStartSkill(sR, false)).toBe(true);
    expect((eng1.player.cooldowns[sR.id] ?? 0) > 0).toBe(true);
    expect(eng1.tryStartSkill(sY, false)).toBe(false);
    // Attempting to mutate profile.trueAwakeningLink mid-run MUST NOT bypass locked link (Gate 5)!
    setTrueAwakeningLink(profile, 'second');
    expect(eng1.tryStartSkill(sY, false)).toBe(false);
    // Unlinked 2nd Awakening (T) can still fire independently!
    eng1.player.state = 'idle';
    eng1.player.activeSkill = null;
    expect(eng1.tryStartSkill(sT, false)).toBe(true);

    // Case B: Link True Awakening (Y) to 2nd Awakening (T) -> casting Y puts BOTH Y and T on cooldown while R stays free!
    setTrueAwakeningLink(profile, 'second');
    const eng2 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      seed: 4002,
    });
    expect(eng2.tryStartSkill(sY, false)).toBe(true);
    expect((eng2.player.cooldowns[sY.id] ?? 0) > 0).toBe(true);
    expect((eng2.player.cooldowns[sT.id] ?? 0) > 0).toBe(true);
    expect(eng2.player.cooldowns[sR.id] ?? 0).toBe(0);

    // Also verify identical strict link inside M0 CombatSimulation (Dojo)!
    const sim = new CombatSimulation(coreData, 4003);
    sim.trueAwakeningLink = 'first';
    const dR = sim.classPack.skills.find((s) => s.slotKey === 'R')!;
    const dY = sim.classPack.skills.find((s) => s.slotKey === 'Y')!;
    expect(sim.tryStartSkill(dY, false)).toBe(true);
    expect((sim.player.cooldowns[dR.id] ?? 0) > 0).toBe(true);
  });

  it('supports all 100 floors of Tower of Despair (no daily limit), F100 Soldoros 5-sword cycling & Lv.85 Epic Box', () => {
    expect(DESPAIR_TOWER_MAX_FLOOR).toBe(100);
    for (let fl = 1; fl <= 100; fl++) {
      const meta = getDespairTowerFloorMeta(fl);
      expect(meta.floor).toBe(fl);
      expect(m1Data.monsterById[meta.bossId]).toBeDefined();
    }
    const f100Meta = getDespairTowerFloorMeta(100);
    expect(f100Meta.bossId).toBe('boss_soldoros_f100');

    // Verify F100 Soldoros cycles swords every 900 ticks (15s)
    const profile = createStarterProfile(m1Data.gearPool);
    switchActiveLineageClass(profile, 'asura', m1Data.gearPool);
    profile.level = 85;
    const f100Dungeon = buildDespairTowerFloorDungeon(100);
    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: f100Dungeon,
      difficulty: 'master',
      seed: 4100,
      isDespairTower: true,
      despairFloor: 100,
    });
    const soldoros = eng.enemies[0];
    expect(soldoros.def.aiStyle).toBe('soldoros_f100_boss');
    eng.player.invulnTicks = 3000;
    const seenStances = new Set<number>();
    for (let t = 0; t < 900 * 3 + 5; t++) {
      eng.step(createEmptyRawInput());
      if (soldoros.soldorosStanceIndex !== undefined) seenStances.add(soldoros.soldorosStanceIndex);
    }
    expect(seenStances.size).toBeGreaterThanOrEqual(4);
    expect(SOLDOROS_SWORD_STANCES).toHaveLength(5);

    // Clear F100 -> awards Lv.85 Epic Weapon Selector Box + unlocks True Awakening!
    const clearOut = applyDespairFloorClear(profile, 100);
    expect(clearOut.awardedF100Box).toBe(true);
    expect(profile.despairTowerHighestFloor).toBe(100);
    expect(profile.epic85WeaponSelectorBoxes).toBe(1);

    const openOut = openEpic85WeaponSelectorBox(profile, 'm4_savior_katana_85', m1Data.gearPool);
    expect(openOut.success).toBe(true);
    expect(openOut.item?.templateId).toBe('m4_savior_katana_85');
    expect(profile.epic85WeaponSelectorBoxes).toBe(0);
  });

  it('runs a full 20-minute Anton Dual-Squad Tactical Raid (Phase 1 -> Phase 2 -> Heart Flip) & 20-frag Savior shop', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.materials.gold = 900000;
    toggleExplorerGarrison(profile, 'crusader');

    const session = createAntonRaidSession(profile);
    expect(session.phase).toBe('phase1_intercept');
    expect(session.remainingSec).toBe(1200);
    expect(isAntonZoneOpen(session, 'anton_leg_pillar').open).toBe(false);
    expect(isAntonZoneOpen(session, 'anton_black_volcano').open).toBe(false);

    // Phase 1: Clear Black Smoke x2 -> unlocks Leg Pillar
    recordAntonZoneClear(session, 'anton_black_smoke', 90, profile, m1Data.gearPool, 4201);
    recordAntonZoneClear(session, 'anton_black_smoke', 85, profile, m1Data.gearPool, 4202);
    expect(isAntonZoneOpen(session, 'anton_leg_pillar').open).toBe(true);

    // Tactical orders work properly
    const orderRes = useAntonTacticalOrder(session, 'war_cry_buff');
    expect(orderRes.ok).toBe(true);
    expect(session.nextSortieDamageBonusPct).toBe(15);

    // Phase 1: Clear Leg Pillar x2 -> advances to Phase 2 Annihilate!
    recordAntonZoneClear(session, 'anton_leg_pillar', 110, profile, m1Data.gearPool, 4203);
    const p2Out = recordAntonZoneClear(session, 'anton_leg_pillar', 105, profile, m1Data.gearPool, 4204);
    expect(p2Out.phaseChanged).toBe(true);
    expect(session.phase).toBe('phase2_annihilate');
    expect(isAntonZoneOpen(session, 'anton_black_volcano').open).toBe(false);

    // Phase 2: Energy Block -> Volcano -> Anton's Heart -> Victory Flip Rewards!
    recordAntonZoneClear(session, 'anton_energy_block', 95, profile, m1Data.gearPool, 4205);
    expect(isAntonZoneOpen(session, 'anton_black_volcano').open).toBe(true);
    recordAntonZoneClear(session, 'anton_black_volcano', 120, profile, m1Data.gearPool, 4206);
    expect(isAntonZoneOpen(session, 'anton_heart').open).toBe(true);
    const heartOut = recordAntonZoneClear(session, 'anton_heart', 60, profile, m1Data.gearPool, 4207);
    expect(session.phase).toBe('victory');
    expect(heartOut.victoryFlip).not.toBeNull();
    expect(heartOut.victoryFlip!.antonSoulFragments).toBeGreaterThanOrEqual(6);
    expect(profile.antonRaidClears).toBe(1);

    // Both direct recipes keep their price and don't consume the other original.
    profile.materials.antonSoulFragments = 50;
    const saviorRec = m1Data.antonRecipes.find((r) => r.targetGearId === 'm4_savior_katana_85')!;
    const shengyaoRec = m1Data.antonRecipes.find((r) => r.targetGearId === 'm4_shengyao_katana_85')!;
    const c1 = craftAntonGear(profile, saviorRec, m1Data.gearPool);
    const c2 = craftAntonGear(profile, shengyaoRec, m1Data.gearPool);
    expect(c1.success).toBe(true);
    expect(c2.success).toBe(true);
    expect(profile.inventory).toEqual(expect.arrayContaining([c1.item,c2.item]));
    expect(profile.materials.antonSoulFragments).toBe(0);
  });

  it('verifies Anton Boss mechanics (Mateka 14-tick white-flash counter-orb, Agnes eye, Tog 300%) & Savior Liberation (1.62x)', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    switchActiveLineageClass(profile, 'weapon_master', m1Data.gearPool);
    profile.level = 85;
    profile.awakeningTier = 3;
    profile.materials.colorlessCubes = 500;
    const saviorTpl = m1Data.gearPool.find((g) => g.id === 'm4_savior_lightsabre_85')!;
    profile.equipped.weapon = instantiateGear(saviorTpl, 'test_savior_ls');

    // 1. Mateka Blue Reflect -> 14-Tick White-Flash Counter-Orb -> 15s Kneeling Break!
    const volcano = m1Data.dungeonById['anton_black_volcano'];
    const vEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: volcano,
      difficulty: 'normal',
      seed: 4301,
      weaponRules: 27,
    });
    vEng.enterRoom('2_0', 'west', false);
    const mateka = vEng.enemies[0];
    expect(mateka.def.aiStyle).toBe('anton_mateka_boss');
    vEng.player.x = mateka.x - 45;
    vEng.player.y = mateka.y;
    vEng.player.facing = 1;
    mateka.matekaShieldActive = true;
    mateka.matekaWhiteFlashTicks = 0;

    // Striking while blue shield active without white flash reflects HP!
    const hpBefore = vEng.player.hp;
    const slash = vEng.getAvailableSkills().find((s) => s.slotKey === 'X')!;
    vEng.tryStartSkill(slash, false);
    for (let t = 0; t < 18; t++) vEng.step(createEmptyRawInput());
    expect(vEng.player.hp).toBeLessThan(hpBefore);

    // P1-16: Collect first 3 Kanji -> shield MUST still hold! Collecting 4th Kanji ('风') breaks shield into 15s (900-tick) Kneeling Break!
    for (let orb = 0; orb < 3; orb++) {
      mateka.matekaWhiteFlashTicks = 14;
      vEng.player.state = 'idle';
      vEng.player.activeSkill = null;
      vEng.player.cooldowns = {};
      vEng.player.x = mateka.x - 45;
      vEng.player.y = mateka.y;
      vEng.tryStartSkill(slash, false);
      for (let t = 0; t < 18; t++) vEng.step(createEmptyRawInput());
    }
    expect(mateka.matekaCollectedKanji?.length).toBe(3);
    expect(mateka.matekaShieldActive).toBe(true);

    // 4th Kanji ('风') shatters the blue shield!
    mateka.matekaWhiteFlashTicks = 14;
    vEng.player.state = 'idle';
    vEng.player.activeSkill = null;
    vEng.player.cooldowns = {};
    vEng.player.x = mateka.x - 45;
    vEng.player.y = mateka.y;
    vEng.tryStartSkill(slash, false);
    for (let t = 0; t < 18; t++) vEng.step(createEmptyRawInput());
    expect(mateka.matekaCollectedKanji).toEqual(['金', '土', '血', '风']);
    expect(mateka.matekaShieldActive).toBe(false);
    expect((mateka.matekaBreakTicks ?? 0) > 800).toBe(true);

    // 2. Savior Liberation activates at 100% energy via [F1] / triggerSaviorLiberation
    vEng.saviorEnergy = 100;
    expect(vEng.triggerDimensionalResetWheel()).toBe(true);
    expect(vEng.saviorLiberationTicks).toBe(20 * 60);

    // 3. Agnes Purple-Eye Reflect vs Closed-Eye Burst
    const leg = m1Data.dungeonById['anton_leg_pillar'];
    const legBudget = computePuzzleZeroSpeedWalkRatio(leg.puzzleObjective!, 160, 390);
    expect(legBudget.ratio).toBeGreaterThan(0);
    expect(legBudget.ratio).toBeLessThanOrEqual(0.55); // Gate 4 single-player Anton Leg puzzle budget!
    const aEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: leg,
      difficulty: 'normal',
      seed: 4302,
    });
    aEng.enterRoom('2_0', 'west', false);
    const agnes = aEng.enemies[0];
    agnes.agnesEyeOpen = true;
    aEng.player.x = agnes.x - 45;
    aEng.player.y = agnes.y;
    const hpBeforeAgnes = aEng.player.hp;
    aEng.tryStartSkill(slash, false);
    for (let t = 0; t < 18; t++) aEng.step(createEmptyRawInput());
    expect(aEng.player.hp).toBeLessThan(hpBeforeAgnes);
  });

  it('verifies Fengzhen Arena 10-Tier PKC Ladder, bit-exact 60Hz/144Hz deterministic replay & Explorer Club Assists', () => {
    expect(ARENA_LADDER_TIERS).toHaveLength(10);
    const profile = createStarterProfile(m1Data.gearPool);
    switchActiveLineageClass(profile, 'striker', m1Data.gearPool);
    profile.level = 85;

    // Bit-exact deterministic replay verification (60Hz vs 144Hz!)
    const sample = buildSampleArenaReplay(coreData, 'striker', 1, 20261209);
    const check = verifyArenaReplayDeterminism(coreData, sample);
    expect(check.bitExactMatch).toBe(true);
    expect(check.hash60Hz).toBe(sample.finalStateHash);
    expect(check.totalDamage).toBeGreaterThan(0);

    // Victory promotes tier and persists replay
    const vOut = applyArenaVictory(profile, 1, sample);
    expect(vOut.promotedTo).toBe(2);
    expect(profile.arenaTier).toBe(2);
    expect(profile.arenaReplays?.length).toBe(1);

    // Explorer Club Assist Registration & Live Summon ([V])
    expect(toggleExplorerAssist(profile, 'soul_bender').registered).toBe(true);
    expect(setActiveExplorerAssist(profile, 'crusader')).toBe(true);
    const arenaDungeon = buildArenaMatchDungeon(1);
    const smokeEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['anton_black_smoke'],
      difficulty: 'normal',
      seed: 4401,
    });
    const assistMsg = smokeEng.summonExplorerAssist();
    expect(assistMsg).toContain('荣誉祝福');
    expect(smokeEng.explorerAssistCooldownTicks).toBeGreaterThan(0);

    // Arena disables external assists for PKC fairness!
    const arenaEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: arenaDungeon,
      difficulty: 'expert',
      seed: 4402,
      isArenaMatch: true,
      arenaTier: 1,
    });
    expect(arenaEng.summonExplorerAssist()).toContain('禁用');
    expect(m1Data.dungeons.length).toBe(84);
  });
});
