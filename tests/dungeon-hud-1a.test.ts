import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBINDINGS,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  SHORTCUT_SLOTS,
  createEmptyRawInput,
  createStarterProfile,
  expRequiredForLevel,
  loadM1CampaignData,
  loadValidatedGameData,
  buildArenaMatchDungeon,
  type AccountKeybindings,
} from '@core/index';
import { buildDungeonHudModel } from '../src/ui/dungeonHudModel';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

describe('1A-05 · readonly dungeon HUD model, 2x6 cooldowns and lethal geometry snapshots', () => {
  it('counts down the actual rebound window and never offers a jump while recovery is cooling down', () => {
    const engine = new DungeonRunEngine({coreData, m1Data, seed:21, difficulty:'normal',
      profile:createStarterProfile(m1Data.gearPool), dungeon:m1Data.dungeonById.lorien_1});
    const keys = {...DEFAULT_KEYBINDINGS, jump:'KeyJ'};
    const read = () => buildDungeonHudModel(engine,keys).controlStates.find(c => c.kind === 'downed');
    Object.assign(engine.player,{state:'downed',downedTicks:12,quickReboundCdTicks:0});
    expect(read()).toMatchObject({label:'倒地 · 按住 J 受身',remainingTicks:18,remainingText:'0.3s'});
    engine.player.downedTicks = 29;
    expect(read()).toMatchObject({remainingTicks:1,remainingText:'<0.1s'});
    engine.player.quickReboundCdTicks = 300;
    expect(read()).toMatchObject({label:'倒地',remainingTicks:null,remainingText:null});
    engine.player.quickReboundCdTicks = 0;
    engine.player.downedTicks = 30;
    expect(read()?.remainingTicks).toBeNull();
  });

  it('computes live combo, shared SSS style rank, and preserves maxCombo after combo drop', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 19,
      saveManager: null,
    });

    // A clean run earns the top grade through counters and a break, not combo farming alone.
    engine.counterCount=5;
    engine.groggyBreaks=1;
    engine.player.comboCount = 30;
    engine.maxCombo = 30;
    let model = buildDungeonHudModel(engine, DEFAULT_KEYBINDINGS);
    expect(model.comboCount).toBe(30);
    expect(model.maxCombo).toBe(30);
    expect(model.styleRank).toBe('SSS');
    expect(engine.getStyleRank()).toBe('SSS');

    // Dropping current combo resets comboCount to 0 but keeps maxCombo and SSS
    engine.player.comboCount = 0;
    model = buildDungeonHudModel(engine, DEFAULT_KEYBINDINGS);
    expect(model.comboCount).toBe(0);
    expect(model.maxCombo).toBe(30);
    expect(model.styleRank).toBe('SSS');

    // Six hits in the first room should outweigh a long combo.
    engine.hitsTaken = 6;
    model = buildDungeonHudModel(engine, DEFAULT_KEYBINDINGS);
    expect(model.styleRank).toBe('B');
    expect(model.styleRank).toBe(engine.getStyleRank());
  });

  it('exposes run-scoped meal, untimed fairies/crystal, rebound vs recovery, and empty playerStatuses', () => {
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    profile.awakeningTier = 3;
    const firstMeal = m1Data.tavernMeals[0];
    profile.activeMealId = firstMeal.id;
    profile.crystalElement = 'fire';

    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 19,
      saveManager: sm,
    });

    // Dungeon entry consumed profile.activeMealId, but engine.activeMealId retains the run meal!
    expect(profile.activeMealId).toBeNull();
    expect(engine.activeMealId).toBe(firstMeal.id);

    // Put active enemy status to verify playerStatuses NEVER leaks enemy statuses
    engine.enemies[0].statuses.push({
      type: 'burn',
      displayName: '灼伤',
      remainingTicks: 120,
      tickTimer: 10,
      stacks: 2,
      damagePerTick: 10,
      remainingTriggers: 0,
      sourceElem: 'fire',
    });

    engine.player.fairyAttackBonusPct = 15;
    engine.player.fairyCdReductionPct = 10;
    engine.player.fairySpeedBonusPct = 12;
    engine.player.buffs.push(
      {
        id: 'buff_test',
        name: '开刃',
        remainingTicks: 300,
        strBonus: 10,
        attackSpeedPct: 0,
        moveSpeedPct: 0,
        skillAttackPct: 20,
        physCritPct: 5,
        bleedingTargetBonusPct: 0,
      },
      {
        id: 'buff_test',
        name: '开刃',
        remainingTicks: 300,
        strBonus: 10,
        attackSpeedPct: 0,
        moveSpeedPct: 0,
        skillAttackPct: 20,
        physCritPct: 5,
        bleedingTargetBonusPct: 0,
      }
    );
    engine.player.state = 'quick_rebound';
    engine.player.quickReboundTicks = 45; // elapsed hold ticks, NOT remaining!
    engine.player.quickReboundRecoveryTicks = 18;
    engine.player.invulnTicks = 60;
    engine.trapped = { ticks: 90, edges: 0, last: 0 };

    const model = buildDungeonHudModel(engine, DEFAULT_KEYBINDINGS);
    expect(model.playerStatuses).toEqual([]);
    expect(model.buffs.filter((b) => b.id === 'buff_test')).toHaveLength(1);
    expect(model.buffs.find((b) => b.id === 'buff_test')).toMatchObject({
      timed: true,
      remainingTicks: 300,
      remainingSec: 5,
    });
    expect(model.buffs.find((b) => b.id === 'fairy_attack')).toMatchObject({
      timed: false,
      remainingTicks: null,
    });
    expect(model.buffs.find((b) => b.id === `meal_${firstMeal.id}`)).toMatchObject({
      timed: false,
      remainingTicks: null,
    });
    expect(model.buffs.find((b) => b.id === 'crystal_fire')).toMatchObject({
      timed: false,
      remainingTicks: null,
    });

    const qrBadge = model.controlStates.find((c) => c.kind === 'quick_rebound');
    expect(qrBadge).toMatchObject({ label: '受身蹲伏中', remainingTicks: null, remainingText: null });
    const recBadge = model.controlStates.find((c) => c.kind === 'rebound_recovery');
    expect(recBadge).toMatchObject({ label: '起身恢复', remainingTicks: 18, remainingText: '0.3s' });
    expect(model.controlStates.some((c) => c.kind === 'trapped')).toBe(true);
    expect(model.controlStates.some((c) => c.kind === 'invuln')).toBe(true);

    // Arena match must NOT show meal
    const arenaProfile = createStarterProfile(m1Data.gearPool);
    arenaProfile.activeMealId = firstMeal.id;
    const arenaEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: arenaProfile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 19,
      isArenaMatch: true,
      arenaTier: 1,
      saveManager: null,
    });
    expect(arenaEng.activeMealId).toBeNull();
    const arenaModel = buildDungeonHudModel(arenaEng, DEFAULT_KEYBINDINGS);
    expect(arenaModel.buffs.some((b) => b.tone === 'meal')).toBe(false);
  });

  it('builds 10-segment EXP bar safely at Lv.1, Lv.85 cap, and pending settlement without mutating profile', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 1;
    const req1 = expRequiredForLevel(1);
    profile.exp = Math.floor(req1 * 0.35);

    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 19,
      saveManager: null,
    });
    const m1 = buildDungeonHudModel(engine, DEFAULT_KEYBINDINGS);
    expect(m1.exp.segments).toHaveLength(10);
    expect(m1.exp.segments.slice(0, 3)).toEqual([100, 100, 100]);
    expect(m1.exp.segments[3]).toBeGreaterThanOrEqual(40);
    expect(m1.exp.segments.slice(4)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(m1.exp.pendingPreview).toBeNull();

    // Pending settlement previews cross-level gain without crediting profile early
    const expBefore = profile.exp;
    engine.clearSettlement = {
      runId: engine.runId,
      rewardId: 'rw_test',
      characterId: profile.characterId,
      dungeonId: engine.dungeon.id,
      dungeonName: engine.dungeon.name,
      difficulty: 'normal',
      styleRank: 'SSS',
      expGain: req1 * 2,
      goldGain: 100,
      coalsGain: 1,
      isFirstClear: true,
      milestoneTag: null,
      freeCardGear: profile.equipped.weapon!,
      bonusGoldCardCost: 100,
      bonusGoldCardGear: profile.equipped.weapon!,
      bonusCardDropId: null,
      status: 'pending',
    };
    const mPending = buildDungeonHudModel(engine, DEFAULT_KEYBINDINGS);
    expect(mPending.exp.pendingPreview).not.toBeNull();
    expect(mPending.exp.pendingPreview!.levelsGained).toBeGreaterThanOrEqual(1);
    expect(profile.level).toBe(1);
    expect(profile.exp).toBe(expBefore);

    // Practice runs never preview formal rewards
    const mPractice = buildDungeonHudModel(engine, DEFAULT_KEYBINDINGS, null, { isPractice: true });
    expect(mPractice.exp.pendingPreview).toBeNull();

    // Lv.85 cap never divides by zero
    profile.level = 85;
    profile.exp = 0;
    const mMax = buildDungeonHudModel(engine, DEFAULT_KEYBINDINGS);
    expect(mMax.exp.isMaxLevel).toBe(true);
    expect(mMax.exp.required).toBe(0);
    expect(mMax.exp.pct).toBe(100);
    expect(mMax.exp.segments).toEqual(Array(10).fill(100));
  });

  it('builds 2x6 SHORTCUT_SLOTS distinguishing ready, cooldown, checkpoint fallback, emptied, locked and custom keys', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 35;
    profile.awakeningTier = 0;
    profile.emptiedQuickSlots = ['S'];

    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 19,
      saveManager: null,
    });

    // Cast slot A to record real cooldown total; inject slot D as checkpoint-resumed cooldown (no total)
    const slotASkill = engine.getAvailableSkills().find((s) => s.slotKey === 'A')!;
    const slotDSkill = engine.getAvailableSkills().find((s) => s.slotKey === 'D')!;
    expect(engine.tryStartSkill(slotASkill, false)).toBe(true);
    engine.player.cooldowns[slotDSkill.id] = 120;

    const customKb: AccountKeybindings = { ...DEFAULT_KEYBINDINGS, slotA: 'KeyJ' };
    const model = buildDungeonHudModel(engine, customKb);
    const flat = [...model.skillRows[0], ...model.skillRows[1]];
    expect(model.skillRows[0].map((s) => s.slotKey)).toEqual(SHORTCUT_SLOTS.slice(0, 6));
    expect(model.skillRows[1].map((s) => s.slotKey)).toEqual(SHORTCUT_SLOTS.slice(6, 12));

    const slotA = flat.find((s) => s.slotKey === 'A')!;
    expect(slotA.keyLabel).toBe('J');
    expect(slotA.state).toBe('cooldown');
    expect(slotA.cooldownProgress).toBeGreaterThan(0);
    expect(slotA.cooldownProgress).toBeLessThanOrEqual(1);

    const slotD = flat.find((s) => s.slotKey === 'D')!;
    expect(slotD.state).toBe('cooldown');
    expect(slotD.remainingLabel).toBe('2.0s');
    // Resumed cooldown without recorded cast total shows seconds only, never bogus progress ratio
    expect(slotD.cooldownProgress).toBeNull();

    const slotS = flat.find((s) => s.slotKey === 'S')!;
    expect(slotS.state).toBe('emptied');
    expect(slotS.displayName).toBe('空槽');

    const slotR = flat.find((s) => s.slotKey === 'R')!;
    expect(slotR.state).toBe('locked');
    expect(slotR.lockHint).toBe('需一觉');
  });

  it('distinguishes Lorien novice arsenal eligibility from directly-selected classes', () => {
    const novice = createStarterProfile(m1Data.gearPool, 'slayer_novice');
    const noviceRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: novice,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 19,
      saveManager: null,
    });
    expect(noviceRun.isLorienEntry).toBe(true);
    expect(noviceRun.canUseLorienArsenal).toBe(true);

    const picked = createStarterProfile(m1Data.gearPool, 'weapon_master');
    const pickedRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: picked,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 19,
      saveManager: null,
    });
    expect(pickedRun.isLorienEntry).toBe(true);
    expect(pickedRun.canUseLorienArsenal).toBe(false);
  });

  it('captures charge telegraph vs sweep box, frost lane bounds, and suppresses deathRecap on Sacred Blessing', () => {
    // 1. Directional charge (both facings)
    for (const facing of [1, -1] as const) {
      const profile = createStarterProfile(m1Data.gearPool);
      const eng = new DungeonRunEngine({
        coreData,
        m1Data,
        profile,
        dungeon: m1Data.dungeonById.lorien_1,
        difficulty: 'king',
        seed: 9,
        saveManager: null,
      });
      eng.player.hp = 1;
      eng.player.x = 500;
      eng.player.y = 375;
      const mob = eng.enemies[0];
      mob.facing = facing;
      mob.dashOrigin = facing === 1 ? 360 : 640;
      mob.dashEnd = facing === 1 ? 640 : 360;
      mob.x = 500;
      mob.y = 375;
      mob.aiState = 'active_attack';
      mob.aiTick = 4;
      mob.aiHitLanded = false;
      eng.step(createEmptyRawInput());

      expect(eng.status).toBe('player_dead');
      const g = eng.deathRecap?.geometry;
      expect(g?.shape).toBe('charge');
      expect(g?.facing).toBe(facing);
      expect(g?.telegraphBox).toBeDefined();
      // Full charge corridor is wider than the single-tick lethal sweep box
      const telW = g!.telegraphBox!.xMax - g!.telegraphBox!.xMin;
      const sweepW = g!.attackBox.xMax - g!.attackBox.xMin;
      expect(telW).toBeGreaterThan(sweepW);
      // Clearing via room retry wipes deathRecap
      eng.retryCurrentRoomFromGate();
      expect(eng.deathRecap).toBeNull();
    }

    // 2. Frost lane snapshot survives lane clear on same tick
    const frostProfile = createStarterProfile(m1Data.gearPool);
    const frostEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: frostProfile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'king',
      seed: 9,
      saveManager: null,
    });
    frostEng.player.hp = 1;
    frostEng.player.x = 520;
    frostEng.player.y = 375;
    const caster = frostEng.enemies[0];
    caster.x = 380;
    caster.y = 375;
    caster.facing = 1;
    caster.aiState = 'active_attack';
    caster.aiTick = 0;
    caster.aiMoveIcon = 'frost';
    caster.aiHitLanded = false;
    caster.frostLane = {
      bounds: { xMin: 400, xMax: 660, yMin: 345, yMax: 405, zMin: 0, zMax: 120 },
      hpAfterStatuses: caster.hp,
    };
    frostEng.step(createEmptyRawInput());
    expect(caster.frostLane).toBeUndefined();
    expect(frostEng.status).toBe('player_dead');
    expect(frostEng.deathRecap?.geometry).toMatchObject({
      shape: 'lane',
      attackBox: { xMin: 400, xMax: 660, yMin: 345, yMax: 405 },
    });

    // 3. Sacred Blessing auto-revive produces NO deathRecap
    const blessedProfile = createStarterProfile(m1Data.gearPool);
    blessedProfile.consumables.sacredBlessing = 1;
    const blessedEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: blessedProfile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'king',
      seed: 9,
      saveManager: null,
    });
    blessedEng.player.hp = 1;
    const attacker = blessedEng.enemies[0];
    attacker.x = blessedEng.player.x + 60;
    attacker.y = blessedEng.player.y;
    attacker.facing = -1;
    attacker.aiState = 'active_attack';
    attacker.aiMoveHalfW = 90;
    attacker.aiMoveHalfY = 40;
    attacker.aiMoveOffsetX = 60;
    attacker.aiMoveZMax = 100;
    attacker.aiTick = 0;
    attacker.aiHitLanded = false;
    blessedEng.step(createEmptyRawInput());
    expect(blessedEng.status).toBe('playing');
    expect(blessedEng.deathRecap).toBeNull();
    expect(blessedEng.player.hp).toBe(blessedEng.player.maxHp);
    expect(blessedProfile.consumables.sacredBlessing).toBe(0);
  });
});
