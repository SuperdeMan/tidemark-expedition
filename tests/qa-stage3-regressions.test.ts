import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  MemoryStorageAdapter,
  DualSlotSaveManager,
  buildArenaMatchDungeon,
  buildDespairTowerFloorDungeon,
  buildSampleArenaReplay,
  createEmptyRawInput,
  createStarterProfile,
  instantiateGear,
  loadCurriculum71,
  loadM1CampaignData,
  loadValidatedGameData,
  switchActiveLineageClass,
  verifyArenaReplayDeterminism,
  type SkillDefinition,
} from '@core/index';

describe('Stage-3 QA Audit Regression Suite (5 P1 + 5 P2)', () => {
  const coreData = loadValidatedGameData();
  const m1Data = loadM1CampaignData();

  it('P1-01: quickslot input respects whiffed basic-attack non-cancel & quick-rebound 12-tick recovery', () => {
    const sim = new CombatSimulation(coreData, 7001);
    sim.switchClass('weapon_master');
    // Put enemy far out of reach so basic attack X whiffs
    sim.player.x = 200;
    sim.enemy.x = 1100;

    const atkInput = createEmptyRawInput();
    atkInput.attack = true;
    sim.step(atkInput);
    expect(sim.player.state).toBe('skill');
    const basicId = sim.player.activeSkill?.id;

    // Advance into cancel window while whiffing and trigger quickslot A
    for (let t = 0; t < 4; t++) sim.step(createEmptyRawInput());
    expect(sim.player.hasHitCurrentAction).toBe(false);
    const slotAInput = createEmptyRawInput();
    slotAInput.quickSlots['A'] = true;
    sim.step(slotAInput);
    // Must STILL be in basic attack (no whiff-cancel!)
    expect(sim.player.activeSkill?.id).toBe(basicId);

    // Quick-rebound recovery: quickslot A must NOT fire during 12-tick recovery
    sim.player.state = 'idle';
    sim.player.activeSkill = null;
    sim.player.quickReboundRecoveryTicks = 12;
    sim.step(slotAInput);
    expect(sim.player.state).toBe('idle');
    expect(sim.player.activeSkill).toBeNull();

    // After recovery finishes, quickslot A fires cleanly
    for (let t = 0; t < 12; t++) sim.step(createEmptyRawInput());
    sim.step(slotAInput);
    expect(sim.player.state).toBe('skill');
    expect((sim.player.activeSkill as SkillDefinition | null)?.slotKey).toBe('A');

    // Same rule inside DungeonRunEngine
    const profile = createStarterProfile(m1Data.gearPool);
    switchActiveLineageClass(profile, 'weapon_master', m1Data.gearPool);
    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['lorien_1'],
      difficulty: 'normal',
      seed: 7002,
    });
    for (const e of eng.enemies) e.x = 1200;
    eng.player.x = 150;
    eng.step(atkInput);
    const dBasicId = eng.player.activeSkill?.id;
    for (let t = 0; t < 4; t++) eng.step(createEmptyRawInput());
    eng.step(slotAInput);
    expect(eng.player.activeSkill?.id).toBe(dBasicId);

    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    eng.player.quickReboundRecoveryTicks = 12;
    eng.step(slotAInput);
    expect(eng.player.state).toBe('idle');
    expect(eng.player.activeSkill).toBeNull();
  });

  it('P1-02: Lv.1 Lorien Gold Card strictly guarantees rare/unique/legendary gear across 30 seeds', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const saveMgr = new DualSlotSaveManager(new MemoryStorageAdapter());
      const profile = createStarterProfile(m1Data.gearPool);
      profile.materials.gold = 50000;
      const eng = new DungeonRunEngine({
        coreData,
        m1Data,
        profile,
        dungeon: m1Data.dungeonById['lorien_1'],
        difficulty: 'normal',
        saveManager: saveMgr,
        seed: 7100 + seed,
      });

      // Jump straight to boss room and defeat boss
      const bossRoom = eng.dungeon.rooms.find((r) => r.type === 'boss')!;
      eng.enterRoom(bossRoom.coord, 'west', true);
      for (const e of eng.enemies) {
        e.hp = 1;
        e.x = eng.player.x + 50;
        e.y = eng.player.y;
      }
      const atk = createEmptyRawInput();
      atk.attack = true;
      for (let t = 0; t < 20 && eng.status === 'playing'; t++) {
        eng.step(t === 0 ? atk : createEmptyRawInput());
      }
      expect(eng.status).toBe('cleared');
      expect(profile.pendingSettlement).not.toBeNull();

      const bonus = profile.pendingSettlement!.bonusGoldCardGear;
      expect(bonus).not.toBeNull();
      expect(['rare', 'unique', 'legendary']).toContain(bonus!.rarity);

      const redeemed = saveMgr.redeemPendingSettlement(profile, true);
      expect(redeemed.redeemedNow).toBe(true);
      expect(['rare', 'unique', 'legendary']).toContain(redeemed.receivedGear[1]?.rarity);
    }
  });

  it('P1-03: real Lv.85 Arena match replay reproduces exact live damage & bit-exact 60Hz/144Hz hash', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.awakeningTier = 3;
    switchActiveLineageClass(profile, 'weapon_master', m1Data.gearPool);
    const epicWpn = m1Data.gearPool.find((g) => g.id === 'm4_savior_katana_85')!;
    const wpnInst = instantiateGear(epicWpn, 'qa_savior_katana');
    wpnInst.reinforceLevel = 12;
    wpnInst.refineLevel = 8;
    profile.equipped.weapon = wpnInst;

    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'expert',
      seed: 7301,
      isArenaMatch: true,
      arenaTier: 1,
    });

    // Drive real Arena combat purely via RawInputState (deterministic move + skills!)
    const keys: Array<'A' | 'S' | 'D' | 'F' | 'G' | 'H' | 'Q' | 'W' | 'E' | 'R' | 'T' | 'Y'> = [
      'R',
      'T',
      'Y',
      'Q',
      'W',
      'E',
      'A',
      'S',
      'D',
      'F',
      'G',
      'H',
    ];
    let keyIdx = 0;
    for (let t = 0; t < 2400 && eng.status === 'playing'; t++) {
      const inp = createEmptyRawInput();
      const target = eng.enemies.find((e) => e.hp > 0);
      if (target) {
        if (target.x > eng.player.x + 70) inp.right = true;
        else if (target.x < eng.player.x - 70) inp.left = true;
        if (target.y > eng.player.y + 18) inp.down = true;
        else if (target.y < eng.player.y - 18) inp.up = true;
        if (t % 12 === 0) {
          inp.quickSlots[keys[keyIdx % keys.length]] = true;
          keyIdx += 1;
        } else if (t % 4 === 0) {
          inp.attack = true;
        }
      }
      eng.step(inp);
    }

    expect(eng.status).toBe('cleared');
    expect(eng.totalDamageDealt).toBeGreaterThan(0);
    const saved = profile.arenaReplays?.[0];
    expect(saved).toBeDefined();
    expect(saved!.replayMode).toBe('arena_dungeon');
    expect(saved!.liveTotalDamage).toBe(eng.totalDamageDealt);

    const verified = verifyArenaReplayDeterminism(coreData, saved!, m1Data);
    expect(verified.bitExactMatch).toBe(true);
    expect(verified.matchesLiveMatch).toBe(true);
    expect(verified.hash60Hz).toBe(verified.hash144Hz);
    expect(verified.hash60Hz).toBe(saved!.finalStateHash);
    expect(verified.totalDamage).toBe(saved!.liveTotalDamage);
    expect(verified.maxCombo).toBe(saved!.liveMaxCombo);
  });

  it('P1-04: Mateka 14-tick white flash, Agnes Purple Eye & Soldoros sword swap emit independent boss_cue events', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.awakeningTier = 3;
    switchActiveLineageClass(profile, 'weapon_master', m1Data.gearPool);

    // 1. Mateka 14-tick white flash cue at tick 120
    const matekaEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['anton_black_volcano'],
      difficulty: 'normal',
      seed: 7401,
    });
    matekaEng.enterRoom(
      matekaEng.dungeon.rooms.find((r) => r.type === 'boss')!.coord,
      'west',
      true
    );
    matekaEng.player.invulnTicks = 9999;
    let sawMatekaCue = false;
    for (let t = 0; t < 130; t++) {
      const evs = matekaEng.step(createEmptyRawInput());
      if (evs.some((ev) => ev.type === 'boss_cue' && ev.text === 'mateka_white_flash')) {
        sawMatekaCue = true;
      }
    }
    expect(sawMatekaCue).toBe(true);

    // 2. Agnes Purple-Eye cue at tick 360
    const agnesEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['anton_leg_pillar'],
      difficulty: 'normal',
      seed: 7402,
    });
    agnesEng.enterRoom(
      agnesEng.dungeon.rooms.find((r) => r.type === 'boss')!.coord,
      'west',
      true
    );
    agnesEng.player.invulnTicks = 9999;
    let sawAgnesCue = false;
    for (let t = 0; t < 370; t++) {
      const evs = agnesEng.step(createEmptyRawInput());
      if (evs.some((ev) => ev.type === 'boss_cue' && ev.text === 'agnes_purple_eye')) {
        sawAgnesCue = true;
      }
    }
    expect(sawAgnesCue).toBe(true);

    // 3. Soldoros 15s sword-swap cue at tick 900
    const soldorosEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: buildDespairTowerFloorDungeon(100),
      difficulty: 'normal',
      seed: 7403,
      isDespairTower: true,
      despairFloor: 100,
    });
    soldorosEng.player.invulnTicks = 9999;
    let sawSoldorosCue = false;
    for (let t = 0; t < 910; t++) {
      const evs = soldorosEng.step(createEmptyRawInput());
      if (evs.some((ev) => ev.type === 'boss_cue' && ev.text === 'soldoros_swap')) {
        sawSoldorosCue = true;
      }
    }
    expect(sawSoldorosCue).toBe(true);
  });

  it('P1-05: Balmung 12 empty quickslots empties all 12 real slots including T & Y and blocks quickslot cast', () => {
    const sim = new CombatSimulation(coreData, 7501);
    sim.switchClass('weapon_master');
    sim.setEmptyQuickSlotCount(12);

    const expectedAll12 = ['A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E', 'R', 'T', 'Y'];
    expect(sim.emptyQuickSlots.size).toBe(12);
    for (const k of expectedAll12) {
      expect(sim.emptyQuickSlots.has(k)).toBe(true);
    }

    // Pressing quickslot T or Y must be blocked when emptied
    const pressT = createEmptyRawInput();
    pressT.quickSlots['T'] = true;
    sim.step(pressT);
    expect(sim.player.activeSkill).toBeNull();

    const pressY = createEmptyRawInput();
    pressY.quickSlots['Y'] = true;
    sim.step(pressY);
    expect(sim.player.activeSkill).toBeNull();
  });

  it('P2-03 & P2-04: sample arena replays generate unique IDs and Curriculum71 exposes exact 18 origins + T0 tier', () => {
    const r1 = buildSampleArenaReplay(coreData, 'weapon_master', 1, 20261209);
    const r2 = buildSampleArenaReplay(coreData, 'weapon_master', 1, 20261209);
    expect(r1.id).not.toBe(r2.id);

    const curriculum = loadCurriculum71();
    expect(curriculum.totalBranches).toBe(71);
    expect(curriculum.families).toHaveLength(18);
    expect(curriculum.families).toContain('外传 · 造域者');
    expect(curriculum.families).toContain('外传 · 隙时剑客');
    const t0Branches = curriculum.branches.filter((b) => b.tier === 'T0');
    expect(t0Branches).toHaveLength(20);
  });
});
