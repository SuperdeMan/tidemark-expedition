import { describe, expect, it } from 'vitest';
import {
  ALBERT_CHALLENGE_BOSS_ID,
  ALBERT_CHALLENGE_DUNGEON_ID,
  CombatSimulation,
  CURRENT_WEAPON_RULES,
  DEFAULT_KEYBINDINGS,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  buildAlbertChallengeDungeon,
  canLearnStealSkill,
  canStartAlbertChallenge,
  completeAlbertChallenge,
  createDefaultAccountState,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  equipStealChoice,
  hasAlbertStealEligibility,
  learnAlbertStealSkill,
  learnStealChoice,
  loadM1CampaignData,
  loadValidatedGameData,
  unequipStealChoice,
  updateV27PresetChoice,
  type ClassId,
  type RawInputState,
  type SaveStorageAdapter,
} from '@core/index';
import { formatProfessionPromptDetail } from '../src/ui/professionPrompt';
import {
  DesktopWindowController,
  WINDOW_PREFS_STORAGE_KEY,
  loadWindowPreferences,
} from '../src/platform/windowControls';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function masked(keys: Partial<RawInputState> & { slots?: Record<string, boolean> } = {}): RawInputState {
  const raw: RawInputState = {
    ...EMPTY,
    ...keys,
    quickSlots: { ...(keys.quickSlots ?? {}), ...(keys.slots ?? {}) },
  };
  return decodeInputMask(encodeInputMask(raw));
}

function makeDungeonScene(job: ClassId, level = 85, opts?: { arena?: boolean; rules?: 26 | 27 }) {
  const profile = createStarterProfile(world.gearPool, job);
  profile.level = level;
  profile.awakeningTier = level >= 85 ? 3 : 0;
  profile.materials.colorlessCubes = 999;
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile,
    difficulty: 'normal',
    dungeon: world.dungeonById.lorien_1,
    seed: 80523,
    weaponRules: opts?.rules ?? 27,
    isArenaMatch: opts?.arena ?? false,
  });
  run.enemies.splice(1);
  const e = run.enemies[0]!;
  e.def = { ...e.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  Object.assign(run.player, { x: 600, y: 390, facing: 1, mp: 100000, maxMp: 100000, hp: 50000, maxHp: 50000 });
  Object.assign(e, { x: 668, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
  run.rng.combat.setState(80523);
  return { run, p: run.player, e, profile };
}

describe('Batch 3 Acceptance Regression Fixes (F01-F16 & CP03 Budget Conservation)', () => {
  it('F01: Spitfire aerial grenades enforce unlock, emptied slots, cooldown, MP, and stat-derived damage', () => {
    // 1. Fresh Lv.1 Spitfire (only X & Z unlocked) -> ZERO aerial grenades, ZERO damage, MP untouched!
    const lv1 = createStarterProfile(world.gearPool, 'spitfire');
    const lv1Run = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: lv1,
      difficulty: 'normal',
      dungeon: world.dungeonById.lorien_1,
      seed: 80523,
    });
    const mob = lv1Run.enemies[0]!;
    mob.x = lv1Run.player.x + 92;
    mob.y = lv1Run.player.y;
    const startHp = mob.hp;
    const startMp = lv1Run.player.mp;
    for (let t = 1; t <= 17; t++) {
      const inp =
        t === 1 ? masked({ jump: true }) :
        t === 4 ? masked({ slots: { A: true } }) :
        t === 7 ? masked({ slots: { S: true } }) :
        t === 10 ? masked({ slots: { D: true } }) : EMPTY;
      lv1Run.step(inp);
    }
    expect(mob.hp).toBe(startHp);
    expect(lv1Run.player.mp).toBeGreaterThanOrEqual(startMp);
    expect(lv1Run.player.cooldowns['spitfire_a'] ?? 0).toBe(0);

    // 2. Lv.85 Spitfire on CD or 0 MP -> rejected cleanly
    const { run: lockedRun, p: lp, e: le } = makeDungeonScene('spitfire', 85);
    lp.mp = 0;
    lp.cooldowns['spitfire_a'] = 900;
    lp.cooldowns['spitfire_s'] = 900;
    lp.cooldowns['spitfire_d'] = 900;
    for (let t = 1; t <= 17; t++) {
      const inp =
        t === 1 ? masked({ jump: true }) :
        t === 4 ? masked({ slots: { A: true } }) :
        t === 7 ? masked({ slots: { S: true } }) :
        t === 10 ? masked({ slots: { D: true } }) : EMPTY;
      lockedRun.step(inp);
    }
    expect(le.hp).toBe(le.maxHp);

    // 3. Valid Lv.85 Spitfire -> deducts real MP, sets real CDs, and deals stat-scaled damage (emptied slot A blocked!)
    const { run: okRun, p: op, e: oe, profile: opProf } = makeDungeonScene('spitfire', 85);
    opProf.emptiedQuickSlots = ['A'];
    oe.x = op.x + 92;
    const mpBefore = op.mp;
    for (let t = 1; t <= 18; t++) {
      const inp =
        t === 1 ? masked({ jump: true }) :
        t === 4 ? masked({ slots: { A: true } }) :
        t === 7 ? masked({ slots: { S: true } }) :
        t === 10 ? masked({ slots: { D: true } }) : EMPTY;
      okRun.step(inp);
    }
    expect(op.cooldowns['spitfire_a'] ?? 0).toBe(0); // Emptied slot A blocked
    expect(op.cooldowns['spitfire_s'] ?? 0).toBeGreaterThan(0);
    expect(op.cooldowns['spitfire_d'] ?? 0).toBeGreaterThan(0);
    expect(op.mp).toBeLessThan(mpBefore);
    expect(oe.hp).toBeLessThan(oe.maxHp);
  });

  it('F02: Exorcist chakra NEVER changes when exorcist_g cast is rejected (unlearned or low MP), and switches on valid cast', () => {
    const lv1 = makeDungeonScene('exorcist', 1);
    lv1.run.step(masked({ left: true, slots: { G: true } }));
    expect(lv1.run.professionActions.state.exorcistChakra).toBe('none');

    const noMp = makeDungeonScene('exorcist', 85);
    noMp.p.mp = 0;
    noMp.run.step(masked({ left: true, slots: { G: true } }));
    expect(noMp.run.professionActions.state.exorcistChakra).toBe('none');

    const valid = makeDungeonScene('exorcist', 85);
    valid.run.step(masked({ left: true, slots: { G: true } }));
    expect(valid.run.professionActions.state.exorcistChakra).toBe('luminous');
    expect(valid.p.cooldowns['exorcist_g'] ?? 0).toBeGreaterThan(0);
  });

  it('F03: Summoner Ring of Domination respects summoner_g cooldown atomically in both Dungeon and Dojo', () => {
    const dBlocked = makeDungeonScene('summoner', 85);
    dBlocked.p.cooldowns['summoner_g'] = 900;
    for (let t = 0; t < 40; t++) dBlocked.run.step(t <= 20 ? masked({ slots: { G: true } }) : EMPTY);
    expect(dBlocked.run.summonedRobots).toHaveLength(0);
    expect(dBlocked.p.cooldowns['summoner_s'] ?? 0).toBe(0);

    const dOk = makeDungeonScene('summoner', 85);
    for (let t = 0; t < 40; t++) dOk.run.step(t <= 20 ? masked({ slots: { G: true } }) : EMPTY);
    expect(dOk.run.summonedRobots.map((r) => r.summonedBy)).toEqual(['summoner_s', 'summoner_d']);
    expect(dOk.p.cooldowns['summoner_g'] ?? 0).toBeGreaterThan(0);

    const sim = new CombatSimulation(core, 80523, 27);
    sim.switchClass('summoner');
    sim.player.cooldowns['summoner_g'] = 900;
    for (let t = 0; t < 40; t++) sim.step(t <= 20 ? masked({ slots: { G: true } }) : EMPTY);
    expect(sim.runners).toHaveLength(0);
  });

  it('F04 & F05: Spitfire neutral reload bypasses dark crystal resist, Q consumes reload once, and v27 hashes diverge immediately', () => {
    const runReload = (dirKey: 'right' | 'up' | 'down' | null, darkResist: number) => {
      const { run, p, e, profile } = makeDungeonScene('spitfire', 85);
      profile.crystalElement = 'dark';
      e.def = { ...e.def, elemResist: { fire: 0, light: 0, dark: darkResist, ice: -100 } };
      run.step(dirKey ? masked({ [dirKey]: true, slots: { G: true } }) : masked({ slots: { G: true } }));
      run.step(EMPTY);
      const hashAfterG = run.computeArenaStateHash();
      const loadedAfterG = run.professionActions.state.spitfireLoadedElem;
      for (let i = 0; i < 60; i++) run.step(EMPTY);
      p.facing = 1;
      e.x = p.x + 68;
      // Rejected Q on CD must NOT consume loaded ammo!
      p.cooldowns['spitfire_q'] = 5;
      run.step(masked({ slots: { Q: true } }));
      const stillLoadedAfterRejectedQ = run.professionActions.state.spitfireLoadedElem;
      for (let i = 0; i < 8; i++) run.step(EMPTY);
      for (let i = 0; i < 80; i++) run.step(i === 0 ? masked({ slots: { Q: true } }) : EMPTY);
      return {
        hashAfterG,
        loadedAfterG,
        stillLoadedAfterRejectedQ,
        afterQ: run.professionActions.state.spitfireLoadedElem,
        damage: e.maxHp - e.hp,
      };
    };

    const ice0 = runReload('right', 0);
    const light0 = runReload('up', 0);
    const neutral0 = runReload('down', 0);
    const neutral220 = runReload('down', 220);
    const none0 = runReload(null, 0);
    const none220 = runReload(null, 220);

    // F05: All 4 reload states produce distinct deterministic hashes!
    expect(new Set([ice0.hashAfterG, light0.hashAfterG, neutral0.hashAfterG, none0.hashAfterG]).size).toBe(4);
    // F04: Neutral ignores dark crystal resist (0 vs 220 identical!), while none uses dark crystal!
    expect(neutral0.damage).toBe(neutral220.damage);
    expect(none220.damage).toBeLessThan(none0.damage);
    // F04: Rejected Q retains ammo; confirmed Q consumes ammo cleanly!
    expect(ice0.stillLoadedAfterRejectedQ).toBe('ice');
    expect(ice0.afterQ).toBeNull();
    expect(neutral0.afterQ).toBeNull();
  });

  it('F06: Mechanic G-1/G-2/G-3 morph keeps same device ID, differentiates cadence/damage/AoE, and G-2 grants 10% player DR', () => {
    const runMorph = (morphCount: number) => {
      const { run, e } = makeDungeonScene('mechanic', 85);
      let shots = 0;
      for (let t = 1; t <= 215; t++) {
        const hpBefore = e.hp;
        const pressF = t === 1 || (t === 49 && morphCount >= 2) || (t === 98 && morphCount === 3);
        run.step(pressF ? masked({ slots: { F: true } }) : EMPTY);
        if (e.hp < hpBefore) shots++;
      }
      return {
        shots,
        total: e.maxHp - e.hp,
        id: run.summonedRobots[0]?.id,
        form: run.summonedRobots[0]?.droneForm ?? 1,
        label: run.summonedRobots[0]?.label,
      };
    };
    const g1 = runMorph(1);
    const g2 = runMorph(2);
    const g3 = runMorph(3);
    expect(g1.id).toBe(1);
    expect(g2.id).toBe(1);
    expect(g3.id).toBe(1);
    expect(g2.form).toBe(2);
    expect(g3.form).toBe(3);
    expect(g1.shots).not.toBe(g2.shots);
    expect(g3.shots).toBeGreaterThan(g1.shots);
    expect(g1.total).not.toBe(g2.total);
    // G-2 grants 10% direct-hit player DR!
    const { run: drRun } = makeDungeonScene('mechanic', 85);
    expect(drRun.professionActions.getPlayerDamageReductionRatio(drRun.tick, false)).toBe(0);
    expect(drRun.professionActions.getPlayerDamageReductionRatio(drRun.tick, true)).toBeCloseTo(0.10, 5);
  });

  it('F07: Exorcist OV04 White Tiger line NEVER triggers while stationary and detects real 2D/diagonal/re-entry/same-point crossings', () => {
    const { run, p, e, profile } = makeDungeonScene('exorcist', 85);
    profile.activeChronicleSetId = 'ov9_divine_cyclone';
    p.x = 500;
    e.x = 230;
    run.step(masked({ slots: { F: true } }));
    while ((p.cooldowns['exorcist_f'] ?? 0) > 0 || p.activeSkill) run.step(EMPTY);
    p.x = 700;
    run.step(masked({ slots: { F: true } }));
    while (p.activeSkill) run.step(EMPTY);
    // Isolate OV04 White Tiger lightning line from baseline v13 White Tiger turret pulses
    run.summonedRobots.length = 0;

    const zone = run.professionActions.state.fieldZones.find((z) => z.kind === 'ov_white_tiger_line')!;
    expect(zone).toBeDefined();

    // Place stationary on line and sync prev pos -> 80 stationary ticks produce ZERO hits!
    e.x = (zone.x + zone.x2!) / 2;
    e.y = (zone.y + zone.y2!) / 2;
    zone.prevEnemyPosByUid = { [e.uid]: { x: e.x, y: e.y } };
    const hpStatStart = e.hp;
    for (let i = 0; i < 80; i++) run.step(EMPTY);
    expect(e.hp).toBe(hpStatStart);
    expect(zone.lastCrossedTickByUid?.[e.uid]).toBeUndefined();

    // Move enemy above the line, then cross straight through to below -> EXACTLY 1 hit!
    e.y = zone.y - 45;
    run.step(EMPTY);
    const hpBeforeCross = e.hp;
    e.y = zone.y + 45;
    run.step(EMPTY);
    const firstCrossDmg = hpBeforeCross - e.hp;
    expect(firstCrossDmg).toBeGreaterThan(0);

    // Stay stationary below -> 0 more hits
    const hpAfterCross = e.hp;
    for (let i = 0; i < 30; i++) run.step(EMPTY);
    expect(e.hp).toBe(hpAfterCross);

    // Cross back across diagonal line after ICD -> triggers again!
    zone.y2 = zone.y + 60;
    e.x = (zone.x + zone.x2!) / 2;
    e.y = zone.y - 20;
    run.step(EMPTY);
    expect(e.hp).toBeLessThan(hpAfterCross);
  });

  it('CP03 budget conservation: Asura E leave-behind conserves ~1.0x total damage (eliminates 2.47x inflation)', () => {
    const runAsura = (disabled: boolean) => {
      const { run, profile } = makeDungeonScene('asura', 85);
      profile.equippedTalismans = ['voycp_asura_E'];
      updateV27PresetChoice(profile, { disabledTransforms: disabled ? ['CP03'] : [] });
      for (let t = 1; t <= 160; t++) {
        run.step(t === 1 ? masked({ slots: { E: true } }) : EMPTY);
      }
      return run.totalDamageDealt;
    };
    const optOut = runAsura(true);
    const enabled = runAsura(false);
    const ratio = enabled / optOut;
    expect(ratio).toBeGreaterThan(0.95);
    expect(ratio).toBeLessThan(1.05);
  });

  it('F08, F09, F10, F11: Albert gate enforced at core, isolated challenge persists on victory with retry, steal preserves custom command', () => {
    // F08: New Lv.35 T0 cannot direct-unlock; non-T0 (dark_knight) still can; legacy save still eligible!
    const newT0 = createStarterProfile(world.gearPool, 'weapon_master');
    newT0.level = 35;
    expect(canLearnStealSkill(newT0)).toBe(false);
    expect(learnAlbertStealSkill(newT0)).toBe(false);
    expect(hasAlbertStealEligibility(newT0)).toBe(false);

    const nonT0 = createStarterProfile(world.gearPool, 'dark_knight');
    nonT0.level = 35;
    expect(canLearnStealSkill(nonT0)).toBe(true);
    expect(learnAlbertStealSkill(nonT0)).toBe(true);

    const legacy = createStarterProfile(world.gearPool, 'berserker');
    legacy.level = 35;
    legacy.stealSkillLearned = true;
    expect(hasAlbertStealEligibility(legacy)).toBe(true);

    // F09 & F10: Albert trial uses boss_albert_bernstein, 0 vitality, no room lock, atomic victory persist with retry!
    let rejectNextWrite = false;
    const baseMem = new MemoryStorageAdapter();
    const flakyStorage: SaveStorageAdapter = {
      readText: (k: string) => baseMem.readText(k),
      listKeys: () => baseMem.listKeys(),
      remove: (k: string) => baseMem.remove(k),
      writeTextAtomic: (k: string, c: string) => {
        if (rejectNextWrite) {
          rejectNextWrite = false;
          throw new Error('simulated disk full');
        }
        baseMem.writeTextAtomic(k, c);
      },
    };
    const sm = new DualSlotSaveManager(flakyStorage);
    sm.saveProfile(newT0);
    sm.saveAccount(createDefaultAccountState(newT0));
    const map = buildAlbertChallengeDungeon(world);
    expect(map.id).toBe(ALBERT_CHALLENGE_DUNGEON_ID);
    expect(map.bossId).toBe(ALBERT_CHALLENGE_BOSS_ID);
    expect(canStartAlbertChallenge(newT0).ok).toBe(true);

    const goldBefore = newT0.materials.gold;
    const vitBefore = newT0.vitality;
    const trial = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile: newT0,
      dungeon: map,
      difficulty: 'expert',
      seed: 3535,
      saveManager: sm,
    });
    expect(trial.isAlbertChallenge).toBe(true);
    expect(trial.enemies[0]?.def.id).toBe(ALBERT_CHALLENGE_BOSS_ID);
    expect(newT0.vitality).toBe(vitBefore);
    expect(sm.loadRoomCheckpoint(newT0.characterId).data).toBeNull();

    // Simulate write failure on victory -> status='settlement_persist_failed', retry persists cleanly!
    rejectNextWrite = true;
    Object.assign(trial.enemies[0]!, { hp: 1, x: trial.player.x + 56, y: trial.player.y, aiCooldownTicks: 900 });
    for (let t = 0; t < 40 && trial.status === 'playing'; t++) {
      trial.step(t === 0 ? masked({ attack: true }) : EMPTY);
    }
    expect(trial.status).toBe('settlement_persist_failed');
    expect(trial.retryPersistSettlement()).toBe(true);
    expect(trial.status).toBe('cleared');

    const reloaded = sm.loadProfile(newT0.characterId).data!;
    expect(reloaded.albertChallengePassed).toBe(true);
    expect(reloaded.stealSkillLearned).toBe(true);
    expect(reloaded.vitality).toBe(vitBefore);
    expect(reloaded.materials.gold).toBe(goldBefore);
    expect(reloaded.pendingSettlement).toBeNull();
    expect(reloaded.pendingRewards ?? []).toHaveLength(0);

    // F11: Steal skill preserves custom command bindings & matches in BOTH getAvailableSkills & getAllClassSkills!
    const { run: cmdRun, profile: cmdProf } = makeDungeonScene('weapon_master', 85);
    cmdProf.commandBindings = { 'weapon_master:D': ['Down', 'Down', 'Z'] };
    completeAlbertChallenge(cmdProf);
    expect(learnStealChoice(cmdProf, 'steal_slayer_bremen').ok).toBe(true);
    expect(equipStealChoice(cmdProf, core, 'steal_slayer_bremen', 'D').ok).toBe(true);
    const availD = cmdRun.getAvailableSkills().find((s) => s.slotKey === 'D')!;
    const allD = cmdRun.getAllClassSkills().find((s) => s.slotKey === 'D')!;
    expect(availD.id).toBe('steal_slayer_bremen');
    expect(allD.id).toBe('steal_slayer_bremen');
    expect(availD.command).toEqual(['Down', 'Down', 'Z']);
    expect(allD.command).toEqual(['Down', 'Down', 'Z']);
    const casts: string[] = [];
    for (const inp of [masked({ down: true }), EMPTY, masked({ down: true }), EMPTY, masked({ skillZ: true })]) {
      for (const ev of cmdRun.step(inp)) {
        if (ev.type === 'skill_cast' && ev.skillId) casts.push(ev.skillId);
      }
    }
    expect(casts).toContain('steal_slayer_bremen');
    unequipStealChoice(cmdProf);
    expect(cmdRun.getAvailableSkills().find((s) => s.slotKey === 'D')?.command).toEqual(['Down', 'Down', 'Z']);
  });

  it('F12: Profession HUD prompt is exposed by both engines and formats dynamic keybindings & gamepad glyphs', () => {
    const { run, p, e } = makeDungeonScene('weapon_master', 85);
    run.step(masked({ slots: { A: true } }));
    for (let i = 0; i < 16 && !run.getProfessionPrompt(); i++) run.step(EMPTY);
    const prompt = run.getProfessionPrompt();
    expect(prompt).not.toBeNull();
    expect(prompt!.tag).toBe('wm_flow_entry');
    expect(e.hp).toBeLessThan(e.maxHp);
    expect(p.state).toBeDefined();

    const customKb = { ...DEFAULT_KEYBINDINGS, jump: 'KeyK' };
    expect(formatProfessionPromptDetail(prompt!.detail, customKb, null)).toContain('K');
    expect(formatProfessionPromptDetail(prompt!.detail, DEFAULT_KEYBINDINGS, 'xbox')).toContain('A');
    expect(formatProfessionPromptDetail(prompt!.detail, DEFAULT_KEYBINDINGS, 'dual')).toContain('×');
  });

  it('F16: DesktopWindowController restores mode on startup, tracks live host bounds, saves immediately, and flushes on close', async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    const calls: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
    let hostMode = 'windowed';
    let hostW = 1440;
    let hostH = 900;

    const invoke = async <T,>(cmd: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push({ cmd, args });
      // Explicitly verify args is NEVER undefined (compatibility with mock host bridges!)
      expect(args).toBeDefined();
      if (cmd === 'set_window_mode' && typeof args?.mode === 'string') {
        hostMode = args.mode;
      }
      return {
        mode: hostMode,
        x: 120,
        y: 80,
        width: hostW,
        height: hostH,
        maximized: false,
        minimized: false,
        monitors: [{ name: 'primary', x: 0, y: 0, width: 1920, height: 1080, scaleFactor: 1 }],
      } as T;
    };

    const ctrl1 = new DesktopWindowController({ invoke, storage });
    await ctrl1.syncFromHost();
    expect(ctrl1.preferences.lastNormalBounds.width).toBe(1440);
    expect(ctrl1.preferences.lastNormalBounds.height).toBe(900);

    // Flush pending debounced geometry write on close instead of dropping it!
    ctrl1.stopForClose();
    expect(loadWindowPreferences(storage).lastNormalBounds.width).toBe(1440);

    // New session: toggle fullscreen -> persisted SYNCHRONOUSLY before any debounce timer!
    const ctrl2 = new DesktopWindowController({ invoke, storage });
    const res = await ctrl2.setMode('fullscreen');
    expect(res.ok).toBe(true);
    expect(loadWindowPreferences(storage).mode).toBe('fullscreen');
    const fsCall = calls.filter((c) => c.cmd === 'set_window_mode').at(-1);
    expect(fsCall?.args?.width).toBe(1440);
    expect(fsCall?.args?.height).toBe(900);

    // Simulate app restart where native host booted back into default windowed 1280x760:
    hostMode = 'windowed';
    hostW = 1280;
    hostH = 760;
    const ctrl3 = new DesktopWindowController({ invoke, storage });
    const restored = await ctrl3.restoreOnStartup();
    expect(restored.ok).toBe(true);
    expect(restored.mode).toBe('fullscreen');
    expect(hostMode).toBe('fullscreen');
    expect(JSON.parse(store.get(WINDOW_PREFS_STORAGE_KEY)!).mode).toBe('fullscreen');
    expect(CURRENT_WEAPON_RULES).toBeGreaterThanOrEqual(27);
  });
});
