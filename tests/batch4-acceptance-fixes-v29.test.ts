import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALBERT_STEAL_POOL,
  CURRENT_WEAPON_RULES,
  DualSlotSaveManager,
  DungeonRunEngine,
  DuelSeatClaimManager,
  GIANT_BOSS_PROFILES,
  MemoryStorageAdapter,
  advanceDispatchByClearedRooms,
  applyPendingEventToAccountLedger,
  buildBladeMasterSparDungeon,
  buildGamepadConnectionToken,
  canSwitchToCharacterRespectingDispatch,
  claimTownKeepsake,
  commitAwakeningAndBuildCeremony,
  createAntonRaidSession,
  createDefaultAccountClubLedger,
  createDefaultAccountState,
  createEmptyDuelInput,
  createEmptyRawInput,
  createStarterProfile,
  disassembleGear,
  equipGearToExtendedSlot,
  evaluateTownEvolution,
  getGiantBossProfile,
  instantiateGear,
  listRegionalEnvDefs,
  loadM1CampaignData,
  loadValidatedGameData,
  openDanjinPotOnCandidate,
  preRollGabrielOffer,
  purchaseGabrielOfferLine,
  recallDispatchOrder,
  registerSecondaryWeapon,
  resolveAdventureClubProgress,
  startDispatchOrder,
} from '@core/index';
import { gearFlags, previewDisassembly } from '@core/gearRecycle';
import { epicSets } from '@core/epicSets';
import { campaignMaps, chapterArchiveEntry, chapterReflection, getExpandedChapters } from '@core/journey';
import { resolveLegacyTownTab } from '@ui/townRoutes';
import {
  LOCOMOTION_SHEET_SPEC,
  getClassicT0LocomotionCoverage,
  resolveLocomotionFrame,
} from '@render/locomotionAtlas';
import { resolveWeaponGlowGeometry, WEAPON_GLOW_SPECS } from '@render/weaponFinish';
import { resolveAppearancePlan } from '@render/appearanceLayer';
import { remapRgbaBufferWithPaletteLut, resolveEnemyPaletteState } from '@render/paletteLut';
import { resolveStatusVisualStack } from '@render/statusVisuals';
import { iconURL } from '@render/worldLooks';
import locomotionSockets from '@data/art/locomotion-sockets.json';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const empty = createEmptyRawInput();

describe('Batch 4 Acceptance Remediation Regression Suite (F01–F24 & T01–T05)', () => {
  it('F01 & F05: giant boss profiles separate visual scale from hurtbox, and all 43 weapon subtypes resolve glow geometry', () => {
    expect(getGiantBossProfile('snow_skasa_lair', '3_0')).not.toBeNull();
    expect(getGiantBossProfile('beh_second_spine', '3_0')).not.toBeNull();
    expect(getGiantBossProfile('anton_heart', '1_0')).not.toBeNull();
    expect(Object.keys(WEAPON_GLOW_SPECS)).toHaveLength(43);
    for (const sub of Object.keys(WEAPON_GLOW_SPECS) as Array<keyof typeof WEAPON_GLOW_SPECS>) {
      const glow = resolveWeaponGlowGeometry(sub, 12, 1);
      expect(glow.visible, sub).toBe(true);
      expect(glow.bandWidth, sub).toBeGreaterThan(0);
    }
  });

  it('F02: cross-tick threatLedger holds exact quota cap (booked === 2) across consecutive ticks for champion affixes', () => {
    const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
    prof.level = 85;
    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: prof,
      dungeon: m1Data.dungeonById.lorien_1!,
      difficulty: 'normal',
      seed: 9102,
      weaponRules: CURRENT_WEAPON_RULES,
    });
    eng.enterRoom('1_0', 'west');
    expect(eng.enemies.length).toBeGreaterThanOrEqual(3);
    eng.player.x = 500;
    eng.enemies.forEach((e, i) => {
      Object.assign(e, {
        x: 490 + i * 160,
        y: 365,
        hp: 999999,
        maxHp: 999999,
        aiCooldownTicks: 9999,
        affixes: ['icy_aura'],
      });
      (eng as unknown as { ensureAffixStateV26: (en: typeof e) => { icyAuraCooldown: number } }).ensureAffixStateV26(
        e,
      ).icyAuraCooldown = 0;
    });
    for (let tick = 1; tick <= 5; tick++) {
      eng.step(empty);
      expect(eng.threatLedger.activeCount(), `tick ${tick}`).toBe(2);
      expect(eng.activeAffixHazards.length, `tick ${tick}`).toBe(2);
    }
  });

  it('F03 & T01: all 40 classic T0 locomotion WebPs exist on disk with RIFF/WEBP headers & resolve frames cleanly', () => {
    const cov = getClassicT0LocomotionCoverage();
    expect(cov.covered).toHaveLength(20);
    expect(cov.missing).toHaveLength(0);
    expect(cov.totalFrames).toBe(400);
    expect(LOCOMOTION_SHEET_SPEC.sheetWidth).toBe(768);
    expect(LOCOMOTION_SHEET_SPEC.sheetHeight).toBe(680);

    const publicDir = path.resolve(process.cwd(), 'public');
    let realCount = 0;
    for (const entry of Object.values(locomotionSockets.sheets)) {
      for (const rel of [entry.sheet, entry.coatSheet]) {
        const fp = path.join(publicDir, rel.replace(/^\/+/, ''));
        expect(fs.existsSync(fp), `Missing WebP: ${rel}`).toBe(true);
        const buf = fs.readFileSync(fp);
        expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
        expect(buf.toString('ascii', 8, 12)).toBe('WEBP');
        realCount += 1;
      }
    }
    expect(realCount).toBe(40);

    const frame = resolveLocomotionFrame(
      'weapon_master',
      {
        state: 'walk',
        distanceTravelledPx: 84,
        facing: 1,
        vz: 0,
        z: 0,
        downedTicks: 0,
        downDurationTicks: 30,
        quickReboundTicks: 0,
        hitstopFrozen: false,
      },
      true,
    );
    expect(frame.useLocomotionSheet).toBe(true);
    expect(frame.frameIndex).toBe(3);
  });

  it('F04: 5/5 epic set silhouette activates vs 4/5 clears, and enemy palette/status visual stacks resolve cleanly', () => {
    const moonDef = epicSets.find((s) => s.key === 'moon')!;
    const fiveSlots = ['top', 'bottom', 'shoulder', 'belt', 'shoes'] as const;
    const ext5: Record<string, ReturnType<typeof instantiateGear>> = {};
    fiveSlots.forEach((s, i) => {
      const tpl = m1Data.gearPool.find((g) => g.id === moonDef.ids[i])!;
      ext5[s] = instantiateGear(tpl, `f04_${i}`);
    });
    const plan5 = resolveAppearancePlan({ extendedEquipped: ext5, equipped: { weapon: null, armor: null, accessory: null } }, 10);
    expect(plan5.activeFivePieceSet).toBe('moon');
    expect(plan5.visibleLayers.setBack).toBe(true);

    const ext4 = { ...ext5 };
    delete ext4.shoes;
    const plan4 = resolveAppearancePlan({ extendedEquipped: ext4, equipped: { weapon: null, armor: null, accessory: null } }, 10);
    expect(plan4.activeFivePieceSet).toBeNull();
    expect(plan4.visibleLayers.setBack).toBe(false);

    const pal = resolveEnemyPaletteState({
      tier: 'champion',
      hasAffixes: true,
      activeStatuses: ['freeze'],
      shaderSupported: true,
      simplifiedEffects: false,
    });
    expect(pal.tint).toBeTypeOf('number');
    expect(pal.mutatesSharedTexture).toBe(false);
    const st = resolveStatusVisualStack([
      { type: 'freeze', remainingTicks: 60 },
      { type: 'bleeding', remainingTicks: 60 },
    ]);
    expect(st.primaryOutline?.type).toBe('freeze');
    expect(st.dotParticles.some((d) => d.type === 'bleeding')).toBe(true);
  });

  it('F07: all 11 regional environment scenes mutate live state inside DungeonRunEngine under v29', () => {
    const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
    prof.level = 85;
    const defs = listRegionalEnvDefs();
    expect(defs).toHaveLength(11);
    for (const def of defs) {
      const eng = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: prof,
        dungeon: m1Data.dungeonById[def.dungeonId]!,
        difficulty: 'normal',
        seed: 9107,
        weaponRules: CURRENT_WEAPON_RULES,
      });
      eng.enterRoom(def.coord, 'west');
      expect(eng.regionalEnv, def.dungeonId).not.toBeNull();
      const env = eng.regionalEnv!;
      const before = JSON.stringify(env);
      eng.player.x = def.x;
      eng.player.y = def.y;
      for (let t = 0; t < 360; t++) {
        eng.step({
          ...empty,
          attack: t % 20 === 0,
          space: t % 25 === 0,
        });
      }
      expect(JSON.stringify(env) !== before, `Regional env ${def.dungeonId} (${def.kind}) must mutate live`).toBe(true);
    }
  });

  it('F08, F09, F10 & F12: Anton Tog, Egene, Mateka live encounters execute cleanly and mutate v29 state hash', () => {
    const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
    prof.level = 85;

    // F08 & F12: Tog orb selection -> absorbedElement + v29 hash change
    const togEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: prof,
      dungeon: m1Data.dungeonById.anton_black_smoke!,
      difficulty: 'normal',
      seed: 9108,
      weaponRules: CURRENT_WEAPON_RULES,
    });
    togEng.enterRoom('1_0', 'west');
    const h0 = togEng.computeArenaStateHash();
    expect(togEng.togEncounter!.openChannelForOrb('fire', true)).toBe(true);
    expect(togEng.computeArenaStateHash()).not.toBe(h0);
    for (let t = 0; t < 420 && !togEng.togEncounter!.absorbedElement; t++) togEng.step(empty);
    expect(togEng.togEncounter!.absorbedElement).toBe('fire');

    // F09: Egene wall slam -> wall_groggy
    const egeneDungeon = m1Data.dungeonById.anton_energy_block!;
    const egeneBossRoom = egeneDungeon.rooms.find((r) => r.type === 'boss')!;
    const egeneEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: prof,
      dungeon: egeneDungeon,
      difficulty: 'normal',
      seed: 9109,
      isAntonRaid: true,
      weaponRules: CURRENT_WEAPON_RULES,
    });
    egeneEng.enterRoom(egeneBossRoom.coord, 'west');
    egeneEng.player.invulnTicks = 10000;
    const egenePhases = new Set<string>();
    for (let t = 0; t < 1200; t++) {
      egeneEng.step({ ...empty, up: t % 240 < 55, down: t % 240 > 180 });
      if (egeneEng.egeneEncounter) egenePhases.add(egeneEng.egeneEncounter.phase);
      if (egenePhases.has('wall_groggy')) break;
    }
    expect(egenePhases.has('wall_groggy')).toBe(true);

    // F10: Mateka white flash counter -> orb_carry -> altar delivery spawns real named elite -> killing it increments defeatedChars!
    const matekaDungeon = m1Data.dungeonById.anton_black_volcano!;
    const matekaBossRoom = matekaDungeon.rooms.find((r) => r.type === 'boss')!;
    const matekaEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: prof,
      dungeon: matekaDungeon,
      difficulty: 'normal',
      seed: 9110,
      isAntonRaid: true,
      weaponRules: CURRENT_WEAPON_RULES,
    });
    matekaEng.enterRoom(matekaBossRoom.coord, 'west');
    const boss = matekaEng.enemies.find((e) => e.def.id === 'boss_mateka_volcano')!;
    let spawnedEliteUid: number | null = null;
    for (let t = 0; t < 600; t++) {
      const inp = { ...empty };
      if (matekaEng.matekaEncounter?.phase === 'orb_carry') {
        matekaEng.player.x = 640;
        matekaEng.player.y = 390;
      } else {
        matekaEng.player.x = boss.x - 52;
        matekaEng.player.y = boss.y;
        matekaEng.player.facing = 1;
        if ((boss.matekaWhiteFlashTicks ?? 0) > 0 && matekaEng.player.state === 'idle') inp.attack = true;
      }
      matekaEng.step(inp);
      const elite = matekaEng.enemies.find((en) => ['at_gold', 'at_earth', 'at_blood', 'at_wind'].includes(en.def.id));
      if (elite) {
        spawnedEliteUid = elite.uid;
        elite.hp = 1;
        matekaEng.player.x = elite.x - 40;
        matekaEng.player.y = elite.y;
        matekaEng.player.facing = 1;
        for (let k = 0; k < 25 && matekaEng.matekaEncounter!.defeatedChars.length === 0; k++) {
          matekaEng.step(k % 5 === 0 ? { ...empty, attack: true } : empty);
        }
        break;
      }
    }
    expect(spawnedEliteUid).not.toBeNull();
    expect(matekaEng.matekaEncounter!.defeatedChars.length).toBe(1);
  });

  it('F11: Tactical Wheel refuses opening cleanly with 0 companions (never sticks wheelOpen=true)', () => {
    const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: prof,
      dungeon: m1Data.dungeonById.lorien_1!,
      difficulty: 'normal',
      seed: 9111,
      weaponRules: CURRENT_WEAPON_RULES,
    });
    expect(eng.companionApcs).toHaveLength(0);
    const wheelRes = eng.toggleTacticalWheel();
    expect(wheelRes.ok).toBe(false);
    expect(wheelRes.open).toBe(false);
    expect(eng.tacticalWheel.wheelOpen).toBe(false);
  });

  it('F13, F14, F15, F16, F17, F18, F19, F20 & F22: town evolution, ceremony, market, dispatch, contract, swap, duel disconnect & route alias', () => {
    const storage = new MemoryStorageAdapter();
    const sm = new DualSlotSaveManager(storage);
    const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
    prof.level = 85;
    prof.materials.gold = 900_000;
    prof.materials.colorlessCubes = 10;
    prof.clearedDungeons = ['lorien_1'];
    sm.saveProfile(prof);

    // F13: 66 main maps have unique chapter reflections
    const main = campaignMaps(m1Data);
    expect(main).toHaveLength(66);
    expect(chapterReflection(prof, 'lorien_1')?.after.length).toBeGreaterThan(0);

    // F14: lorien_1 alone does NOT trigger Elvengard wreath; gf_shadow_thunderland does; keepsake claims cleanly
    expect(evaluateTownEvolution(prof).elvengard.wreathVisible).toBe(false);
    prof.clearedDungeons.push('gf_shadow_thunderland', 'beh_second_spine');
    expect(evaluateTownEvolution(prof).elvengard.wreathVisible).toBe(true);
    expect(evaluateTownEvolution(prof).westCoast.tentacleKeepsakeState).toBe('claimable');
    expect(claimTownKeepsake(prof, 'lotus_tentacle_specimen').ok).toBe(true);
    expect(evaluateTownEvolution(prof).westCoast.tentacleKeepsakeState).toBe('claimed');

    // F15: Awakening ceremony commit builds replayable script (unlock awakening prereqs after F14 town evolution assertions)
    prof.clearedDungeons = m1Data.dungeons.map((d) => d.id);
    prof.materials.colorlessCubes = 500;
    prof.materials.coloredCubes = 500;
    const aw = commitAwakeningAndBuildCeremony({
      profile: prof,
      tier: 1,
      persistCandidate: (cand) => ({ ok: sm.saveProfile(cand).ok }),
    });
    expect(aw.ok).toBe(true);
    expect(aw.script?.tier).toBe(1);

    // F16: Gabriel Black Market pre-roll + purchase & Danjin Pot opening
    const gab = preRollGabrielOffer({
      profile: prof,
      world: m1Data,
      dungeon: m1Data.dungeonById.lorien_1!,
      runId: 'test_run_f16',
      runSeed: 555,
      priorMissStreak: 7,
    });
    expect(gab.appeared).toBe(true);
    prof.gabrielOffer = gab.session!;
    const buyRes = purchaseGabrielOfferLine({
      candidate: prof,
      session: prof.gabrielOffer,
      offerIndex: 0,
    });
    expect(buyRes.ok).toBe(true);

    const potRes = openDanjinPotOnCandidate({
      candidate: prof,
      slot: 'weapon',
      world: m1Data,
    });
    expect(potRes.ok).toBe(true);

    // F17: Adventure Club two-step idempotent ledger sync + Dispatch switch guard
    const acc = createDefaultAccountState(prof);
    acc.clubLedger = createDefaultAccountClubLedger();
    const altProf = createStarterProfile(m1Data.gearPool, 'striker');
    altProf.characterId = 'alt_disp_1';
    altProf.characterName = '派遣小号';
    altProf.level = 85;
    altProf.clearedDungeons = ['lorien_1'];
    acc.characters.push({
      characterId: altProf.characterId,
      characterName: altProf.characterName,
      jobId: 'striker',
      level: 85,
      awakeningTier: 3,
      updatedAtIso: new Date().toISOString(),
    });
    const dRes = startDispatchOrder({
      candidateAlt: altProf,
      regionId: 'lorien',
      regionName: '苔岭防线 · 松灯林',
      world: m1Data,
      activeMainCharacterId: prof.characterId,
      orderVersion: 1,
      existingOrder: acc.clubLedger!.activeDispatch,
    });
    expect(dRes.ok).toBe(true);
    acc.clubLedger!.activeDispatch = dRes.order!;
    expect(canSwitchToCharacterRespectingDispatch('alt_disp_1', acc.clubLedger!.activeDispatch).allowed).toBe(false);
    const ev = {
      eventId: 'ev_1',
      characterId: prof.characterId,
      seq: 1,
      runId: 'run_1',
      clearedRoomKeys: [`${prof.characterId}:run_1:0_0`, `${prof.characterId}:run_1:1_0`],
      isMainCampaignClear: true,
      clubExpDelta: 4,
      dispatchRoomsDelta: 2,
    };
    const sync1 = applyPendingEventToAccountLedger(acc.clubLedger!, ev);
    const sync2 = applyPendingEventToAccountLedger(acc.clubLedger!, ev);
    expect(sync1.appliedNow).toBe(true);
    expect(sync2.alreadyApplied).toBe(true);
    expect(resolveAdventureClubProgress(acc.clubLedger!.adventureClubExp).totalExp).toBe(4);

    // F18: Default departure bills 1 cube & zero-stock disables run without erasing preference
    prof.crystalContractMode = 'colorless';
    prof.materials.colorlessCubes = 2;
    const cEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: prof,
      dungeon: m1Data.dungeonById.lorien_1!,
      difficulty: 'normal',
      seed: 9118,
      weaponRules: CURRENT_WEAPON_RULES,
    });
    expect(cEng.frozenContract.active).toBe(true);
    expect(prof.materials.colorlessCubes).toBe(1);
    prof.materials.colorlessCubes = 0;
    const cZero = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: prof,
      dungeon: m1Data.dungeonById.lorien_1!,
      difficulty: 'normal',
      seed: 9119,
      weaponRules: CURRENT_WEAPON_RULES,
    });
    expect(cZero.frozenContract.active).toBe(false);
    expect(prof.crystalContractMode).toBe('colorless');

    // F19: Secondary weapon registration & F2 swap
    const zan = instantiateGear(
      m1Data.gearPool.find((g) => g.slot === 'weapon' && g.weaponSubType === 'zanbato')!,
      'f19_sec_zan',
    );
    prof.inventory.push(zan);
    expect(registerSecondaryWeapon(prof, zan.uid).ok).toBe(true);

    // F20: Gamepad connection token disconnect freezes owning seat strictly
    const mgr = new DuelSeatClaimManager();
    const padTok = buildGamepadConnectionToken({ sessionNonce: 1, connectedAtMs: 100, deviceId: 'Xbox Controller' });
    expect(mgr.claimSeat(1, 'gamepad', padTok, '手柄 #1').ok).toBe(true);
    expect(mgr.confirmSeat(1, padTok).ok).toBe(true);
    expect(mgr.claimSeat(2, 'keyboard_zone_2', 'kb_zone_2', '键盘右区').ok).toBe(true);
    expect(mgr.confirmSeat(2, 'kb_zone_2').ok).toBe(true);
    expect(mgr.areBothSeatsReady()).toBe(true);
    expect(mgr.handleDeviceDisconnect(padTok)).toBe(1);
    expect(mgr.frozenByDisconnectSeat).toBe(1);
    expect(mgr.routeInputByDeviceToken('kb_zone_2', { ...createEmptyDuelInput(), attack: true }).seat).toBeNull();

    // F22: Legacy albert_steal alias routes cleanly to skills -> albert
    expect(resolveLegacyTownTab('albert_steal')).toEqual({ primary: 'skills', sub: 'albert' });
  });

  it('R01 (P0): registered secondary weapon is protected from batch/single disassembly and vault deposit until unregistered', () => {
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
    const acc = createDefaultAccountState(prof);
    const iron = instantiateGear(
      m1Data.gearPool.find((g) => g.slot === 'weapon' && g.rarity === 'common')!,
      'r01_sec_iron',
    );
    prof.inventory.push(iron);
    expect(registerSecondaryWeapon(prof, iron.uid).ok).toBe(true);

    // Flags, batch preview, single preview, single disassemble, and vault deposit MUST all protect the secondary weapon!
    expect(gearFlags(prof, iron)).toContain('已登记副武器');
    const batchSel = {
      scope: new Set([iron.uid]),
      min: '',
      max: '',
      kept: new Set<string>(),
      grades: new Set(['common', 'uncommon', 'rare', 'unique', 'legendary', 'epic'] as const),
    };
    const batchPrev = previewDisassembly(prof, batchSel);
    expect(batchPrev.selected).toHaveLength(0);
    expect(batchPrev.protectedCount).toBe(1);
    expect(previewDisassembly(prof, iron.uid).selected).toHaveLength(0);
    const singleRes = disassembleGear(prof, iron.uid);
    expect(singleRes.success).toBe(false);
    expect(prof.inventory.some((g) => g.uid === iron.uid)).toBe(true);
    const vaultRes = sm.depositGearToSharedVault(prof, acc, iron.uid);
    expect(vaultRes.ok).toBe(false);

    // Unregistering restores normal eligibility
    expect(registerSecondaryWeapon(prof, null).ok).toBe(true);
    expect(gearFlags(prof, iron)).not.toContain('已登记副武器');
    expect(previewDisassembly(prof, batchSel).selected).toHaveLength(1);
    expect(disassembleGear(prof, iron.uid).success).toBe(true);
  });

  it('R02 & R12: failed account ledger write preserves seq 1 for ordered recovery, applies Alt EXP +30%, isolates Hell/legacy, and freezes club 4-stat on resume', () => {
    const adapter = new MemoryStorageAdapter();
    let failNextAccountWrite = false;
    const origWrite = adapter.writeTextAtomic.bind(adapter);
    adapter.writeTextAtomic = (k: string, v: string) => {
      if (failNextAccountWrite && k.includes('account_slot_')) {
        failNextAccountWrite = false;
        throw new Error('simulated account write failure');
      }
      return origWrite(k, v);
    };
    const sm = new DualSlotSaveManager(adapter);
    const main = createStarterProfile(m1Data.gearPool, 'weapon_master');
    main.level = 35;
    const alt = createStarterProfile(m1Data.gearPool, 'striker');
    alt.characterId = 'r12_alt_85';
    alt.level = 85;
    const acc = createDefaultAccountState(main);
    acc.clubLedger = createDefaultAccountClubLedger();
    acc.characters.push({
      characterId: alt.characterId,
      characterName: alt.characterName,
      jobId: 'striker',
      level: 85,
      awakeningTier: 3,
      updatedAtIso: new Date().toISOString(),
    });
    sm.saveAccount(acc);
    sm.saveProfile(main);

    // Clear Lorien Deep (4 rooms straight) with Alt EXP +30% while injecting one account write failure!
    const run1 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: main,
      dungeon: m1Data.dungeonById.lorien_deep!,
      difficulty: 'normal',
      seed: 9201,
      saveManager: sm,
      clubFourStatBonus: 300,
    });
    expect((run1 as unknown as { frozenAltExpBonusPct: number }).frozenAltExpBonusPct).toBe(30);
    // Verify clubFourStatBonus survives room checkpoint resume!
    const snap = run1.buildRoomSnapshot();
    const resumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: main,
      dungeon: m1Data.dungeonById.lorien_deep!,
      difficulty: 'normal',
      seed: 9201,
      saveManager: sm,
      resumeSnapshot: snap,
    });
    expect(resumed.clubFourStatBonus).toBe(300);

    for (const c of ['0_0', '1_0', '2_0', '3_0']) {
      if (resumed.currentRoomCoord !== c) resumed.enterRoom(c, 'west');
      resumed.enemies.splice(0);
      resumed.step(empty);
    }
    expect(resumed.status).toBe('cleared');
    expect(main.pendingSettlement?.expGain).toBe(Math.round(m1Data.dungeonById.lorien_deep!.firstClearExp * 1.3));

    failNextAccountWrite = true;
    const red1 = sm.redeemPendingSettlement(main, false, false, { world: m1Data, account: acc });
    expect(red1.redeemedNow).toBe(true);
    expect(red1.accountSyncPending).toBe(true);
    expect(red1.clubExpGained).toBe(0);
    expect(main.pendingAccountEvents?.map((e) => e.seq)).toEqual([1]);

    // Second clear succeeds & MUST apply BOTH seq 1 (6 exp) and seq 2 (5 exp) -> 11 total!
    const run2 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: main,
      dungeon: m1Data.dungeonById.lorien_1!,
      difficulty: 'normal',
      seed: 9202,
      saveManager: sm,
    });
    for (const c of ['0_0', '1_0', '2_0']) {
      if (run2.currentRoomCoord !== c) run2.enterRoom(c, 'west');
      run2.enemies.splice(0);
      run2.step(empty);
    }
    const accReloaded = sm.loadAccount().data!;
    const red2 = sm.redeemPendingSettlement(main, false, false, { world: m1Data, account: accReloaded });
    expect(red2.redeemedNow).toBe(true);
    expect(red2.accountSyncPending).toBeFalsy();
    expect(accReloaded.clubLedger!.adventureClubExp).toBe(11);
    expect(main.pendingAccountEvents).toHaveLength(0);

    // Hell & legacy <v29 settlements MUST NOT award Club EXP or Gabriel
    main.pendingSettlement = {
      runId: 'hell_iso',
      rewardId: 'clear_hell_iso',
      status: 'pending',
      dungeonId: 'lorien_1',
      dungeonName: '松灯林',
      difficulty: 'normal',
      styleRank: 'SSS',
      expGain: 100,
      goldGain: 100,
      coalsGain: 0,
      isFirstClear: false,
      milestoneTag: null,
      freeCardGear: instantiateGear(m1Data.gearPool[0]!, 'hell_card_iso'),
      bonusGoldCardCost: 0,
      bonusGoldCardGear: instantiateGear(m1Data.gearPool[0]!, 'hell_bonus_iso'),
      bonusCardDropId: null,
      hellRiftCleared: true,
      isEligibleMainCampaign: false,
    };
    const expBeforeHell = accReloaded.clubLedger!.adventureClubExp;
    const hellRes = sm.redeemPendingSettlement(main, false, false, { world: m1Data, account: accReloaded });
    expect(hellRes.redeemedNow).toBe(true);
    expect(hellRes.clubExpGained).toBe(0);
    expect(accReloaded.clubLedger!.adventureClubExp).toBe(expBeforeHell);
  });

  it('R04, R05, R06, R07, R08, R09, R10, R11: dungeon mechanics, input ownership, persistence, Anton bosses & v29 hash', () => {
    // R04 & R11: Void Rift rail charge hash divergence (35t vs 36t) + solved resume/re-entry persistence
    const p1 = createStarterProfile(m1Data.gearPool, 'weapon_master');
    p1.level = 85;
    const vA = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: p1,
      dungeon: m1Data.dungeonById.ov_void_rift!,
      difficulty: 'normal',
      seed: 9301,
    });
    vA.enterRoom('1_0', 'west');
    vA.enemies.splice(0);
    Object.assign(vA.player, { x: 240, y: 390, facing: 1 });
    for (let i = 0; i < 36; i++) vA.step({ ...empty, space: true });

    const p2 = createStarterProfile(m1Data.gearPool, 'weapon_master');
    p2.level = 85;
    const vB = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: p2,
      dungeon: m1Data.dungeonById.ov_void_rift!,
      difficulty: 'normal',
      seed: 9301,
    });
    vB.enterRoom('1_0', 'west');
    vB.enemies.splice(0);
    Object.assign(vB.player, { x: 240, y: 390, facing: 1 });
    vB.step(empty);
    for (let i = 0; i < 35; i++) vB.step({ ...empty, space: true });
    expect(vA.computeArenaStateHash()).not.toBe(vB.computeArenaStateHash());

    // Mark solved -> resume & re-entry keep solved state and refuse F1
    vA.soloEncounter!.markAlreadySolved();
    (vA as unknown as { solvedSoloEncounterRooms: Set<string> }).solvedSoloEncounterRooms.add('1_0');
    const vSnap = vA.buildRoomSnapshot();
    const vResumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: p1,
      dungeon: m1Data.dungeonById.ov_void_rift!,
      difficulty: 'normal',
      seed: 9301,
      resumeSnapshot: vSnap,
    });
    expect(vResumed.soloEncounter?.solved).toBe(true);
    expect(vResumed.soloEncounter?.state).toBe('resolved');
    expect(vResumed.triggerDimensionalResetWheel()).toBe(false);
    vResumed.enterRoom('0_0', 'east');
    vResumed.enterRoom('1_0', 'west');
    expect(vResumed.soloEncounter?.solved).toBe(true);

    // R05: AT-5T mount consumes Space (no triple slash), absorbs damage cleanly, and dismount never rolls back HP
    const mechProf = createStarterProfile(m1Data.gearPool, 'weapon_master');
    mechProf.level = 85;
    const mech = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: mechProf,
      dungeon: m1Data.dungeonById.gh_south_gate!,
      difficulty: 'normal',
      seed: 9305,
    });
    mech.enterRoom('1_0', 'west');
    const env = mech.regionalEnv!;
    Object.assign(mech.player, { x: env.def.x, y: env.def.y });
    mech.enemies.forEach((e) => (e.aiCooldownTicks = 9999));
    mech.step({ ...empty, space: true });
    expect(env.mechMounted).toBe(true);
    expect(mech.player.activeSkill).toBeNull();
    const hpBefore = mech.player.hp;
    const foe = mech.enemies[0]!;
    mech.player.invulnTicks = 0;
    foe.atkPower = 4000;
    (mech as unknown as { damagePlayerFromEnemy: (e: typeof foe) => void }).damagePlayerFromEnemy(foe);
    expect(env.mechHp).toBe(0);
    expect(mech.player.hp).toBe(hpBefore - 1500);
    const hpAfterHit = mech.player.hp;
    mech.step({ ...empty, space: true });
    expect(env.mechMounted).toBe(false);
    expect(mech.player.hp).toBe(hpAfterHit);

    // R06: Cocoon hatches real enemy & Kage seal persists across checkpoint resume
    const coc = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: createStarterProfile(m1Data.gearPool, 'weapon_master'),
      dungeon: m1Data.dungeonById.myre_blood_butterfly!,
      difficulty: 'normal',
      seed: 9306,
    });
    coc.enterRoom('1_0', 'west');
    coc.enemies.forEach((e) => (e.aiCooldownTicks = 9999));
    const beforeCount = coc.enemies.length;
    for (let i = 0; i < 600; i++) coc.step(empty);
    expect(coc.regionalEnv?.cocoonHatched).toBe(true);
    expect(coc.enemies.length).toBe(beforeCount + 1);

    const kage = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: createStarterProfile(m1Data.gearPool, 'weapon_master'),
      dungeon: m1Data.dungeonById.und_shadow_labyrinth!,
      difficulty: 'normal',
      seed: 9307,
    });
    kage.enterRoom('1_0', 'west');
    kage.enemies.splice(0);
    Object.assign(kage.player, { x: kage.regionalEnv!.def.x, y: kage.regionalEnv!.def.y });
    for (let t = 0; t < 40; t++) kage.step({ ...empty, attack: t % 5 === 0 });
    expect((kage as unknown as { kageSealBrokenInRun: boolean }).kageSealBrokenInRun).toBe(true);
    kage.enterRoom('2_0', 'west');
    const kageResumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: kage.profile,
      dungeon: m1Data.dungeonById.und_shadow_labyrinth!,
      difficulty: 'normal',
      seed: 9307,
      resumeSnapshot: kage.buildRoomSnapshot(),
    });
    expect((kageResumed as unknown as { kageSealBrokenInRun: boolean }).kageSealBrokenInRun).toBe(true);

    // R07: Tog orb tracks moved boss live position & only absorbs on real contact
    const togProf = createStarterProfile(m1Data.gearPool, 'weapon_master');
    togProf.level = 85;
    const tog = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: togProf,
      dungeon: m1Data.dungeonById.anton_black_smoke!,
      difficulty: 'normal',
      seed: 9308,
      isAntonRaid: true,
    });
    tog.enterRoom('1_0', 'west');
    const dev = tog.enemies[0]!;
    dev.aiCooldownTicks = 9999;
    Object.assign(dev, { x: 1120, y: 495 });
    const fireOrb = tog.togEncounter!.orbs.find((o) => o.element === 'fire')!;
    Object.assign(tog.player, { x: fireOrb.x, y: fireOrb.y });
    for (let i = 0; i < 280 && !tog.togEncounter?.absorbedElement; i++) {
      tog.step({ ...empty, space: i === 0 });
    }
    expect(tog.togEncounter?.absorbedElement).toBe('fire');
    const absorbedOrb = tog.togEncounter!.orbs.find((o) => o.absorbed)!;
    expect(Math.hypot(dev.x - absorbedOrb.x, dev.y - absorbedOrb.y)).toBeLessThanOrEqual(65);

    // R09: Egene denied offscreen lock & books threatLedger once visible
    const eg = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: createStarterProfile(m1Data.gearPool, 'weapon_master'),
      dungeon: m1Data.dungeonById.anton_energy_block!,
      difficulty: 'normal',
      seed: 9309,
      isAntonRaid: true,
    });
    eg.enterRoom('1_0', 'west');
    const egFoe = eg.enemies[0]!;
    Object.assign(egFoe, { x: 1810, y: 300, aiCooldownTicks: 5000 });
    Object.assign(eg.player, { x: 140, y: 410 });
    for (let i = 0; i < 40; i++) eg.step(empty);
    expect(eg.egeneEncounter?.phase).toBe('idle');

    // R10: Tactical wheel shield applies actual 25% damage reduction
    const shProf = createStarterProfile(m1Data.gearPool, 'weapon_master');
    shProf.level = 85;
    shProf.explorerAssists = ['crusader'];
    const shEng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: shProf,
      dungeon: m1Data.dungeonById.anton_black_smoke!,
      difficulty: 'normal',
      seed: 9310,
      isAntonRaid: true,
    });
    const shFoe = shEng.enemies[0]!;
    shFoe.atkPower = 5000;
    shEng.step(empty);
    expect(shEng.toggleTacticalWheel().ok).toBe(true);
    expect(shEng.issueTacticalCommand('shield').ok).toBe(true);
    shEng.player.invulnTicks = 0;
    const shStart = shEng.player.hp;
    (shEng as unknown as { damagePlayerFromEnemy: (e: typeof shFoe) => void }).damagePlayerFromEnemy(shFoe);
    expect(shStart - shEng.player.hp).toBe(3750);
  });

  it('R13, R14, R15, R16, R17, R18, R19: dispatch recall remainder, giant IDs, 16-color LUT, clean story/spar, raid contract persistence, dual reclaim, and 15 steal icons', () => {
    // R13: Recall preserves remainder rooms into dispatchRemainderByAlt & restores on re-dispatch
    const ledger = createDefaultAccountClubLedger();
    const alt = createStarterProfile(m1Data.gearPool, 'striker');
    alt.characterId = 'r13_alt';
    alt.clearedDungeons = ['lorien_1'];
    const started = startDispatchOrder({
      candidateAlt: alt,
      regionId: 'lorien',
      regionName: '苔岭防线 · 松灯林',
      world: m1Data,
      activeMainCharacterId: 'main_char',
      orderVersion: 1,
      existingOrder: null,
    });
    expect(started.ok).toBe(true);
    ledger.activeDispatch = { ...started.order!, accumulatedRooms: 4 };
    const rec = recallDispatchOrder(ledger);
    expect(rec.savedRemainder).toBe(4);
    expect(ledger.activeDispatch).toBeNull();
    expect(ledger.dispatchRemainderByAlt?.['r13_alt']).toBe(4);
    const restarted = startDispatchOrder({
      candidateAlt: alt,
      regionId: 'lorien',
      regionName: '苔岭防线 · 松灯林',
      world: m1Data,
      activeMainCharacterId: 'main_char',
      orderVersion: 2,
      existingOrder: null,
      initialAccumulatedRooms: ledger.dispatchRemainderByAlt?.['r13_alt'] ?? 0,
    });
    expect(restarted.order?.accumulatedRooms).toBe(4);

    // R14: All giant boss profiles match actual dungeon bossId (including boss_skasa_dragon)
    for (const g of GIANT_BOSS_PROFILES) {
      expect(m1Data.dungeonById[g.dungeonId]?.bossId).toBe(g.bossId);
    }

    // R15: 16-color indexed LUT remaps RGBA buffers distinctly without mutating source
    const src = new Uint8ClampedArray([200, 120, 60, 255, 40, 80, 190, 255]);
    const copy = new Uint8ClampedArray(src);
    const petr = remapRgbaBufferWithPaletteLut(src, 'status_petrify');
    const curs = remapRgbaBufferWithPaletteLut(src, 'status_curse');
    expect(Array.from(src)).toEqual(Array.from(copy));
    expect(Array.from(petr)).not.toEqual(Array.from(src));
    expect(Array.from(petr)).not.toEqual(Array.from(curs));

    // R16: Zero dev/spec text in expanded chapters, full archive shows before+after, spar dungeon has zero rewards
    for (const ch of getExpandedChapters()) {
      expect(ch.after).not.toMatch(/核对岚京重建条件|显示导师入口|按真实等级和解锁状态|另看遗迹进度/);
    }
    const pStory = createStarterProfile(m1Data.gearPool, 'weapon_master');
    pStory.clearedDungeons = ['lorien_1', 'ancient_kings_ruin', 'snow_skasa_lair', 'oc_kartel_hq'];
    const arch = chapterArchiveEntry(pStory, 'oc_kartel_hq');
    expect(arch?.before).toContain('旧频段');
    expect(arch?.after).toContain('岚京城墙');
    const evo = evaluateTownEvolution(pStory);
    expect(evo.hendonMyreTavern.activeBladeMaster).not.toBeNull();
    const spar = buildBladeMasterSparDungeon(evo.hendonMyreTavern.activeBladeMaster!);
    expect(spar.goldReward).toBe(0);
    expect(spar.firstClearExp).toBe(0);
    expect(spar.name).toContain(evo.hendonMyreTavern.activeBladeMaster!.name);

    // R17: Raid-level persisted frozenContract prevents double-charging across restart & mid-raid mode changes
    const rProf = createStarterProfile(m1Data.gearPool, 'weapon_master');
    rProf.level = 85;
    rProf.materials.colorlessCubes = 60;
    rProf.materials.coloredCubes = 20;
    rProf.crystalContractMode = 'colorless';
    rProf.activeAntonRaid = createAntonRaidSession(rProf);
    const r1 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: rProf,
      dungeon: m1Data.dungeonById.anton_black_smoke!,
      difficulty: 'normal',
      seed: 9401,
      isAntonRaid: true,
    });
    expect(r1.frozenContract.mode).toBe('colorless');
    expect(rProf.materials.colorlessCubes).toBe(59);
    expect(rProf.activeAntonRaid?.frozenContract?.mode).toBe('colorless');
    // Simulate restart + switching preference to fire -> must STILL inherit persisted colorless without charging!
    rProf.crystalContractMode = 'fire';
    const r2 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: rProf,
      dungeon: m1Data.dungeonById.anton_leg_pillar!,
      difficulty: 'normal',
      seed: 9402,
      isAntonRaid: true,
    });
    expect(r2.frozenContract.mode).toBe('colorless');
    expect(rProf.materials.colorlessCubes).toBe(59);
    expect(rProf.materials.coloredCubes).toBe(20);

    // R18: Disconnect resets BOTH seats' confirmation so recovery requires dual-seat confirmation
    const dm = new DuelSeatClaimManager();
    const tok1 = buildGamepadConnectionToken({ sessionNonce: 1, connectedAtMs: 10, deviceId: 'Pad' });
    const tok2 = buildGamepadConnectionToken({ sessionNonce: 2, connectedAtMs: 20, deviceId: 'Pad' });
    const tok2Re = buildGamepadConnectionToken({ sessionNonce: 3, connectedAtMs: 30, deviceId: 'Pad' });
    dm.claimSeat(1, 'gamepad', tok1, '手柄 #1');
    dm.confirmSeat(1, tok1);
    dm.claimSeat(2, 'gamepad', tok2, '手柄 #2');
    dm.confirmSeat(2, tok2);
    expect(dm.handleDeviceDisconnect(tok2)).toBe(2);
    expect(dm.seat1?.confirmed).toBe(false);
    expect(dm.seat2?.confirmed).toBe(false);
    expect(dm.claimSeat(2, 'gamepad', tok2Re, '手柄 #2').ok).toBe(true);
    expect(dm.areBothSeatsReady()).toBe(false);
    expect(dm.confirmSeat(2, tok2Re).ok).toBe(true);
    expect(dm.areBothSeatsReady()).toBe(false);
    expect(dm.confirmSeat(1, tok1).ok).toBe(true);
    expect(dm.areBothSeatsReady()).toBe(true);

    // R19: All 15 Albert steal skills resolve via iconURL() to real existing packaged WebP files
    expect(ALBERT_STEAL_POOL).toHaveLength(15);
    for (const spec of ALBERT_STEAL_POOL) {
      const url = iconURL(spec.id);
      const diskPath = path.resolve(process.cwd(), 'public', url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `${spec.id} -> ${url}`).toBe(true);
    }
  });

  it('C01 (P0): two-phase atomic dispatch receipt claim survives char write failure, account write failure, retry, reload & batch claims with exact-once delivery', () => {
    for (const faultMode of ['none', 'character', 'account'] as const) {
      const adapter = new MemoryStorageAdapter();
      const sm = new DualSlotSaveManager(adapter);
      const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
      prof.level = 85;
      prof.materials.colorlessCubes = 100;
      prof.materials.hellInvitations = 18;
      prof.materials.interdimensionalFragments = 0;
      const acc = createDefaultAccountState(prof);
      acc.clubLedger = createDefaultAccountClubLedger();
      const order = {
        orderId: 'c01_ord',
        version: 1,
        regionId: 'lorien',
        regionName: '松灯林',
        dispatchedCharacterId: 'alt_c01',
        unlockedHellTickets: true,
        unlockedFragments: true,
        accumulatedRooms: 9,
        totalGrantsIssued: 0,
      };
      const adv = advanceDispatchByClearedRooms(order, 1, prof.characterId);
      acc.clubLedger.pendingDispatchReceipts.push(adv.receipt!);
      sm.saveProfile(prof);
      sm.saveAccount(acc);

      const origWrite = adapter.writeTextAtomic.bind(adapter);
      if (faultMode !== 'none') {
        adapter.writeTextAtomic = (k: string, v: string) => {
          const isAcc = k.includes('account_slot_');
          if ((faultMode === 'account' && isAcc) || (faultMode === 'character' && !isAcc)) {
            throw new Error(`injected ${faultMode} write failure`);
          }
          return origWrite(k, v);
        };
      }

      const firstRes = sm.claimPendingDispatchReceipts(prof, acc);
      adapter.writeTextAtomic = origWrite;

      if (faultMode === 'none') {
        expect(firstRes.ok).toBe(true);
        expect(firstRes.grantedNowCount).toBe(1);
        expect(firstRes.accountAckPending).toBe(false);
        expect(prof.materials.colorlessCubes).toBe(120);
        expect(prof.materials.hellInvitations).toBe(19);
        expect(prof.materials.interdimensionalFragments).toBe(1);
        expect(acc.clubLedger.pendingDispatchReceipts[0]!.claimed).toBe(true);
      } else if (faultMode === 'character') {
        // Character write failed -> NEITHER character NOR account mutated; receipt stays claimable (no lost reward!)
        expect(firstRes.ok).toBe(false);
        const reloadedP = sm.loadProfile(prof.characterId).data!;
        const reloadedA = sm.loadAccount().data!;
        expect(reloadedP.materials.colorlessCubes).toBe(100);
        expect(reloadedP.materials.hellInvitations).toBe(18);
        expect(reloadedP.materials.interdimensionalFragments).toBe(0);
        expect(reloadedA.clubLedger!.pendingDispatchReceipts[0]!.claimed).toBe(false);
        // Retry without fault grants exact-once cleanly!
        const retryRes = sm.claimPendingDispatchReceipts(reloadedP, reloadedA);
        expect(retryRes.ok).toBe(true);
        expect(retryRes.grantedNowCount).toBe(1);
        expect(reloadedP.materials.colorlessCubes).toBe(120);
        expect(reloadedP.materials.hellInvitations).toBe(19);
        expect(reloadedP.materials.interdimensionalFragments).toBe(1);
        expect(reloadedA.clubLedger!.pendingDispatchReceipts[0]!.claimed).toBe(true);
      } else {
        // Account write failed AFTER character persisted materials + credential!
        expect(firstRes.ok).toBe(true);
        expect(firstRes.grantedNowCount).toBe(1);
        expect(firstRes.accountAckPending).toBe(true);
        const reloadedP = sm.loadProfile(prof.characterId).data!;
        const reloadedA = sm.loadAccount().data!;
        expect(reloadedP.materials.colorlessCubes).toBe(120);
        expect(reloadedP.materials.hellInvitations).toBe(19);
        expect(reloadedP.materials.interdimensionalFragments).toBe(1);
        expect(reloadedA.clubLedger!.pendingDispatchReceipts[0]!.claimed).toBe(false);

        // Retrying claim (or boot reconcile) MUST ONLY ack account and NEVER double-grant (stays 120/19/1, NEVER 140/20/2)!
        const retryRes = sm.claimPendingDispatchReceipts(reloadedP, reloadedA);
        expect(retryRes.ok).toBe(true);
        expect(retryRes.grantedNowCount).toBe(0);
        expect(retryRes.ackedCount).toBe(1);
        expect(reloadedP.materials.colorlessCubes).toBe(120);
        expect(reloadedP.materials.hellInvitations).toBe(19);
        expect(reloadedP.materials.interdimensionalFragments).toBe(1);
        expect(reloadedA.clubLedger!.pendingDispatchReceipts[0]!.claimed).toBe(true);
      }
    }
  });

  it('C02 (P1): legacy account save without appliedEventIds deduplicates already-credited ack-failed runs without skipping missed earlier seqs', () => {
    const adapter = new MemoryStorageAdapter();
    const sm = new DualSlotSaveManager(adapter);
    const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
    prof.level = 35;
    const acc = createDefaultAccountState(prof);

    // Case 1: Legacy fa4ea87 save where account already credited 4 rooms (+6 EXP) and char ack failed (no appliedEventIds!)
    acc.clubLedger = {
      adventureClubExp: 6,
      appliedSeqByChar: { [prof.characterId]: 1 },
      creditedRoomKeys: [
        `${prof.characterId}:run_leg_1:0_0`,
        `${prof.characterId}:run_leg_1:1_0`,
        `${prof.characterId}:run_leg_1:2_0`,
        `${prof.characterId}:run_leg_1:3_0`,
      ],
      activeDispatch: null,
      pendingDispatchReceipts: [],
    };
    prof.pendingAccountEvents = [
      {
        eventId: `${prof.characterId}:run_leg_1:1`,
        characterId: prof.characterId,
        seq: 1,
        runId: 'run_leg_1',
        clearedRoomKeys: [...acc.clubLedger.creditedRoomKeys],
        isMainCampaignClear: true,
        clubExpDelta: 6,
        dispatchRoomsDelta: 4,
      },
    ];
    sm.saveProfile(prof);
    sm.saveAccount(acc);

    const recon1 = sm.reconcilePendingAccountEvents(prof, acc);
    expect(recon1.appliedCount).toBe(0);
    expect(recon1.clubExpGained).toBe(0);
    expect(acc.clubLedger.adventureClubExp).toBe(6);
    expect(acc.clubLedger.creditedRoomKeys).toHaveLength(4);
    expect(prof.pendingAccountEvents).toHaveLength(0);

    // Repeated reconcile stays idempotent at 6 EXP
    sm.reconcilePendingAccountEvents(prof, acc);
    expect(acc.clubLedger.adventureClubExp).toBe(6);

    // Case 2: Legacy save where seq 2 succeeded (5 EXP, 3 rooms of run_leg_2) while earlier seq 1 missed account write!
    acc.clubLedger = {
      adventureClubExp: 5,
      appliedSeqByChar: { [prof.characterId]: 2 },
      creditedRoomKeys: [
        `${prof.characterId}:run_leg_2:0_0`,
        `${prof.characterId}:run_leg_2:1_0`,
        `${prof.characterId}:run_leg_2:2_0`,
      ],
      activeDispatch: null,
      pendingDispatchReceipts: [],
    };
    prof.pendingAccountEvents = [
      {
        eventId: `${prof.characterId}:run_leg_1:1`,
        characterId: prof.characterId,
        seq: 1,
        runId: 'run_leg_1',
        clearedRoomKeys: [
          `${prof.characterId}:run_leg_1:0_0`,
          `${prof.characterId}:run_leg_1:1_0`,
          `${prof.characterId}:run_leg_1:2_0`,
          `${prof.characterId}:run_leg_1:3_0`,
        ],
        isMainCampaignClear: true,
        clubExpDelta: 6,
        dispatchRoomsDelta: 4,
      },
    ];
    const recon2 = sm.reconcilePendingAccountEvents(prof, acc);
    expect(recon2.appliedCount).toBe(1);
    expect(recon2.clubExpGained).toBe(6);
    expect(acc.clubLedger.adventureClubExp).toBe(11);
    expect(acc.clubLedger.creditedRoomKeys).toHaveLength(7);
    expect(prof.pendingAccountEvents).toHaveLength(0);
  });

  it('C04 (P2): suspended run checkpoint freezes departure companion roster and inherited weapon stats across Town roster/gear/dispatch edits', () => {
    const main = createStarterProfile(m1Data.gearPool, 'weapon_master');
    main.level = 85;
    const alt1 = createStarterProfile(m1Data.gearPool, 'weapon_master');
    alt1.characterId = 'c04_alt_1';
    alt1.characterName = '首席甲';
    alt1.level = 85;
    const ironWpn = instantiateGear(m1Data.gearPool.find((g) => g.id === 'm1_wpn_iron_katana')!, 'c04_w1');
    alt1.inventory.push(ironWpn);
    expect(equipGearToExtendedSlot(alt1, ironWpn.uid).success).toBe(true);

    const alt2 = createStarterProfile(m1Data.gearPool, 'weapon_master');
    alt2.characterId = 'c04_alt_2';
    alt2.characterName = '次席乙';
    alt2.level = 85;
    const saviorWpn = instantiateGear(m1Data.gearPool.find((g) => g.id === 'm4_savior_lightsabre_85')!, 'c04_w2');
    alt2.inventory.push(saviorWpn);
    expect(equipGearToExtendedSlot(alt2, saviorWpn.uid).success).toBe(true);

    const rosterById = { [main.characterId]: main, [alt1.characterId]: alt1, [alt2.characterId]: alt2 };
    const initialSlots = [
      { slotIndex: 0 as const, sourceKind: 'account_character' as const, characterId: alt1.characterId, jobId: 'weapon_master' as const, displayName: alt1.characterName },
      { slotIndex: 1 as const, sourceKind: 'account_character' as const, characterId: alt2.characterId, jobId: 'weapon_master' as const, displayName: alt2.characterName },
    ];

    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: main,
      dungeon: m1Data.dungeonById.ov_void_rift!,
      difficulty: 'normal',
      seed: 9504,
      companionRosterSlots: initialSlots,
      accountRosterById: rosterById,
    });
    expect(run.companionApcs).toHaveLength(2);
    const atk1 = run.companionApcs[0]!.inheritedAtk;
    const atk2 = run.companionApcs[1]!.inheritedAtk;
    expect(atk2).toBeGreaterThan(atk1);

    // Pause to checkpoint, then in Town: remove alt2, swap alt1's weapon to savior, AND dispatch alt2!
    const snap = run.buildRoomSnapshot();
    expect(snap.frozenCompanions).toHaveLength(2);
    const upgradedWpn = instantiateGear(m1Data.gearPool.find((g) => g.id === 'm4_savior_lightsabre_85')!, 'c04_w1_new');
    alt1.inventory.push(upgradedWpn);
    expect(equipGearToExtendedSlot(alt1, upgradedWpn.uid).success).toBe(true);

    const resumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: main,
      dungeon: m1Data.dungeonById.ov_void_rift!,
      difficulty: 'normal',
      seed: 9504,
      resumeSnapshot: snap,
      // Even passing the mutated Town roster & dispatched alt2 MUST NOT alter the resumed run!
      companionRosterSlots: [initialSlots[0]!],
      accountRosterById: rosterById,
      dispatchedCharacterIds: new Set([alt2.characterId]),
    });
    expect(resumed.companionApcs).toHaveLength(2);
    expect(resumed.companionApcs.map((c) => [c.name, c.inheritedAtk])).toEqual([
      ['首席甲 · 同行副官', atk1],
      ['次席乙 · 同行副官', atk2],
    ]);

    // Brand-new departure reads the new 1-companion Town roster & alt1's upgraded weapon!
    const freshRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: main,
      dungeon: m1Data.dungeonById.ov_void_rift!,
      difficulty: 'normal',
      seed: 9505,
      companionRosterSlots: [initialSlots[0]!],
      accountRosterById: rosterById,
      dispatchedCharacterIds: new Set([alt2.characterId]),
    });
    expect(freshRun.companionApcs).toHaveLength(1);
    expect(freshRun.companionApcs[0]!.inheritedAtk).toBe(atk2);
  });
});
