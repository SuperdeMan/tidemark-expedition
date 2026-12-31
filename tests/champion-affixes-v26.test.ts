import { describe, expect, it } from 'vitest';
import {
  AFFIX_CONSTANTS,
  ALL_TEN_CHAMPION_AFFIXES,
  DungeonRunEngine,
  WORLD_WIDTH,
  applyGravityWellPullTick,
  computeBlinkStepDestination,
  computeVampiricHitHeal,
  computeVampiricPeriodicHeal,
  createEmptyRawInput,
  createEnemyAffixRuntimeState,
  createStarterProfile,
  isInsideDarkBlindRect,
  loadM1CampaignData,
  loadValidatedGameData,
  pushExplosiveCorpseBomb,
  switchActiveLineageClass,
  type ChampionAffix,
  type ExplosiveCorpseBomb,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

function makeRun(affixes: ChampionAffix[], difficulty: 'normal' | 'king' = 'normal') {
  const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
  profile.level = m1Data.dungeonById.lorien_1.recommendedLevel[1]; // level-matched so status level-diff = 0
  const run = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    dungeon: m1Data.dungeonById.lorien_1,
    difficulty,
    seed: 80523,
    weaponRules: 26,
  });
  run.enemies.splice(1);
  const e = run.enemies[0]!;
  e.affixes = [...affixes];
  e.affixOrigin = 'champion';
  e.affixState = createEnemyAffixRuntimeState();
  e.hp = 500_000;
  e.maxHp = 500_000;
  e.atkPower = 500;
  e.aiCooldownTicks = 9999;
  run.player.hp = 50_000;
  run.player.maxHp = 50_000;
  return { run, e };
}

describe('B2-08 · All 10 Champion Affixes, Token Budget, Counterplay, 45 Pairs & 3 Triads (v26)', () => {
  it('verifies fiery (melee burn + 180-tick CD) and vampiric (20% lifesteal + 1% regen blocked by bleed/poison)', () => {
    // Vampiric pure counterplay check
    expect(computeVampiricHitHeal(500, 1000, 200, [])).toBe(40);
    expect(computeVampiricPeriodicHeal(500, 1000, [])).toBe(10);
    const bleedStatus = [
      {
        type: 'bleeding' as const,
        displayName: '出血',
        remainingTicks: 120,
        tickTimer: 30,
        stacks: 1,
        damagePerTick: 10,
        remainingTriggers: 0,
        sourceElem: null,
      },
    ];
    const poisonStatus = [
      {
        type: 'poison' as const,
        displayName: '中毒',
        remainingTicks: 120,
        tickTimer: 30,
        stacks: 1,
        damagePerTick: 10,
        remainingTriggers: 0,
        sourceElem: null,
      },
    ];
    expect(computeVampiricHitHeal(500, 1000, 200, bleedStatus)).toBe(0);
    expect(computeVampiricPeriodicHeal(500, 1000, bleedStatus)).toBe(0);
    expect(computeVampiricHitHeal(500, 1000, 200, poisonStatus)).toBe(0);
    expect(computeVampiricPeriodicHeal(500, 1000, poisonStatus)).toBe(0);

    // Live Fiery + Vampiric melee hit on player
    const { run, e } = makeRun(['fiery', 'vampiric']);
    run.player.x = 400;
    run.player.y = 390;
    e.x = 460;
    e.y = 390;
    e.facing = -1;
    e.hp = 400_000;
    e.aiState = 'active_attack';
    e.aiTick = 1;
    e.aiHitLanded = false;
    e.aiMoveShape = 'rect';
    e.aiMoveIcon = 'slash';
    e.aiMoveOffsetX = 60;
    e.aiMoveHalfW = 100;
    e.aiMoveHalfY = 50;
    e.aiMoveZMax = 100;
    const empty = createEmptyRawInput();
    run.step(empty);
    expect(run.player.statuses?.some((s) => s.type === 'burn')).toBe(true);
    expect(e.hp).toBeGreaterThan(400_000); // vampiric lifesteal healed!
    expect(e.affixState!.fieryCooldownUntil).toBe(run.tick + AFFIX_CONSTANTS.FIERY_COOLDOWN_TICKS);

    // Clear burn on player and hit again immediately -> Fiery is on 180-tick CD so no burn!
    run.player.statuses = [];
    e.statuses.push(...bleedStatus);
    const hpBeforeBlocked = e.hp;
    e.aiState = 'active_attack';
    e.aiTick = 1;
    e.aiHitLanded = false;
    run.step(empty);
    expect(run.player.statuses.some((s) => s.type === 'burn')).toBe(false);
    expect(e.hp).toBeLessThanOrEqual(hpBeforeBlocked); // bleed blocked vampiric lifesteal!
    expect(e.affixState!.vampiricBlocked).toBe(true);
  });

  it('verifies explosive 108-tick corpse bomb, 160px single push by asura_h, no infinite chain, and room-clear safety', () => {
    // Pure single push check preserving remaining fuse ticks
    const bomb: ExplosiveCorpseBomb = {
      id: 1,
      sourceUid: 1,
      sourceName: '哥布林',
      x: 500,
      y: 390,
      remainingTicks: 80,
      maxTicks: 108,
      radiusPx: 120,
      playerDamage: 500,
      pushed: false,
    };
    expect(pushExplosiveCorpseBomb(bomb, 1)).toBe(true);
    expect(bomb.x).toBe(660);
    expect(bomb.remainingTicks).toBe(80);
    // Second push rejected!
    expect(pushExplosiveCorpseBomb(bomb, 1)).toBe(false);
    expect(bomb.x).toBe(660);

    // Live explosive death -> leaves 108-tick corpse bomb; asura_h pushes it 160px; detonation kills explosive neighbor WITHOUT spawning chain bomb!
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    switchActiveLineageClass(profile, 'asura', m1Data.gearPool);
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    const e1 = run.enemies[0]!;
    const e2 = run.enemies[1]!;
    run.enemies.splice(2);
    e1.affixes = ['explosive'];
    e2.affixes = ['explosive'];
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    e1.x = 460;
    e1.y = 390;
    e1.hp = 10;
    e1.maxHp = 1000;
    e1.atkPower = 300;
    e1.aiCooldownTicks = 9999;
    // Place e2 at x=620 (where pushed bomb lands: 460 + 160 = 620!), low HP so blast kills it
    e2.x = 620;
    e2.y = 390;
    e2.hp = 50;
    e2.maxHp = 1000; // 15% = 150 dmg -> kills e2!
    e2.aiCooldownTicks = 9999;

    const empty = createEmptyRawInput();
    for (let t = 1; t <= 14; t++) {
      run.step(t === 1 ? { ...empty, attack: true } : empty);
      if (run.explosiveCorpseBombs.length === 1) break;
    }
    expect(run.explosiveCorpseBombs.length).toBe(1);
    const liveBomb = run.explosiveCorpseBombs[0]!;
    expect(liveBomb.remainingTicks).toBe(108);

    // Push bomb with asura_h (邪光斩)!
    run.player.state = 'idle';
    run.player.activeSkill = null;
    const asuraH = coreData.classPacks.asura.skills.find((s) => s.id === 'asura_h')!;
    expect(run.tryStartSkill(asuraH, false)).toBe(true);
    for (let t = 0; t < 20; t++) {
      e2.x = 620;
      e2.aiCooldownTicks = 9999;
      run.step(empty);
      if (liveBomb.pushed) break;
    }
    expect(liveBomb.pushed).toBe(true);
    expect(liveBomb.x).toBeGreaterThan(600);

    // Step until detonation -> e2 killed by blast, player safe at x=400 (>120px away), NO second bomb spawned!
    const playerHpBefore = run.player.hp;
    for (let t = 0; t < 115 && run.explosiveCorpseBombs.length > 0; t++) {
      e2.x = liveBomb.x;
      e2.aiCooldownTicks = 9999;
      run.step(empty);
    }
    expect(run.explosiveCorpseBombs.length).toBe(0); // zero chain detonation!
    expect(run.enemies.length).toBe(0); // e2 killed!
    expect(run.player.hp).toBe(playerHpBefore); // player avoided blast by pushing bomb away!
  });

  it('verifies icy_aura, lightning_shell (3-hit charge), dark_blind (frontal rect), blink_step, and gravity_well', () => {
    // Pure geometry checks
    expect(isInsideDarkBlindRect(500, 390, 1, 600, 390)).toBe(true);
    expect(isInsideDarkBlindRect(500, 390, 1, 450, 390)).toBe(false); // behind -> safe!
    expect(isInsideDarkBlindRect(500, 390, 1, 670, 390)).toBe(false); // > 160px -> safe!
    expect(isInsideDarkBlindRect(500, 390, 1, 560, 440)).toBe(false); // > 40px Y -> safe!

    const blinkDest = computeBlinkStepDestination(300, 620, 390);
    expect(blinkDest).toEqual({ x: 710, y: 390 });
    const wallBlink = computeBlinkStepDestination(1000, WORLD_WIDTH - 90, 390);
    expect(wallBlink).not.toBeNull();
    expect(wallBlink!.x).toBeLessThanOrEqual(WORLD_WIDTH - 80);

    const pullPlayer = { x: 500, y: 390, invulnTicks: 0, state: 'idle' };
    expect(applyGravityWellPullTick(pullPlayer, { x: 400, y: 390, radiusPx: 160 })).toBe(true);
    expect(pullPlayer.x).toBe(498); // pulled 2px inward!
    const invulnPlayer = { x: 500, y: 390, invulnTicks: 10, state: 'quick_rebound' };
    expect(applyGravityWellPullTick(invulnPlayer, { x: 400, y: 390, radiusPx: 160 })).toBe(false);
    expect(invulnPlayer.x).toBe(500);

    // Live Lightning Shell (3 direct hits -> 45-tick telegraph -> shock + electrocution)
    const { run: rShell, e: eShell } = makeRun(['lightning_shell']);
    rShell.player.x = 400;
    rShell.player.y = 390;
    rShell.player.facing = 1;
    eShell.x = 456;
    eShell.y = 390;
    eShell.affixState!.lightningShellCharges = 2; // 1 more direct hit reaches 3!
    const empty = createEmptyRawInput();
    for (let t = 1; t <= 16; t++) {
      rShell.step(t === 1 ? { ...empty, attack: true } : empty);
      if (rShell.activeAffixHazards.some((h) => h.kind === 'lightning_shell')) break;
    }
    expect(rShell.activeAffixHazards.some((h) => h.kind === 'lightning_shell')).toBe(true);
    const shellHpBefore = rShell.player.hp;
    for (let t = 0; t < 50; t++) rShell.step(empty);
    expect(rShell.player.hp).toBeLessThan(shellHpBefore);
    expect(rShell.player.statuses?.some((s) => s.type === 'electrocution')).toBe(true);

    // Live Icy Aura (45-tick telegraph -> slow inside; stepping outside avoids slow!)
    const { run: rIce, e: eIce } = makeRun(['icy_aura']);
    rIce.player.x = 400;
    rIce.player.y = 390;
    eIce.x = 480;
    eIce.y = 390;
    eIce.affixState!.icyAuraCooldown = 1;
    rIce.step(empty);
    expect(rIce.activeAffixHazards.some((h) => h.kind === 'icy_aura')).toBe(true);
    for (let t = 0; t < 46; t++) rIce.step(empty);
    expect(rIce.player.statuses?.some((s) => s.type === 'slow')).toBe(true);

    // Live Gravity Well (48 telegraph -> 60 pull -> center <=40px immobilize!)
    const { run: rGrav, e: eGrav } = makeRun(['gravity_well']);
    rGrav.player.x = 400;
    rGrav.player.y = 390;
    eGrav.x = 560;
    eGrav.y = 390;
    eGrav.affixState!.gravityWellCooldown = 1;
    rGrav.step(empty);
    expect(rGrav.activeAffixHazards.some((h) => h.kind === 'gravity_well')).toBe(true);
    for (let t = 0; t < 112; t++) {
      eGrav.aiCooldownTicks = 9999;
      rGrav.step(empty);
    }
    expect(rGrav.player.statuses?.some((s) => s.type === 'immobilize')).toBe(true);
  });

  it('enforces room attack token budget, off-screen suppression, all 45 pairwise combinations, and 3 live triads', () => {
    const empty = createEmptyRawInput();

    // Off-screen enemy (outside viewport [0, WORLD_WIDTH]) NEVER spawns hazards
    const { run: rOff, e: eOff } = makeRun(['icy_aura', 'gravity_well', 'dark_blind']);
    eOff.x = WORLD_WIDTH + 120;
    eOff.hitstopTicks = 5; // keep enemy outside viewport so AI walk doesn't clamp it back inside
    eOff.affixState!.icyAuraCooldown = 0;
    eOff.affixState!.gravityWellCooldown = 0;
    eOff.affixState!.darkBlindCooldown = 0;
    rOff.step(empty);
    expect(rOff.activeAffixHazards.length).toBe(0);

    // Token budget (Normal = 2 tokens max across windups + hazards)
    const { run: rTok, e: eTok } = makeRun(['icy_aura', 'gravity_well', 'dark_blind']);
    rTok.player.x = 400;
    rTok.player.y = 390;
    eTok.x = 500;
    eTok.y = 390;
    eTok.affixState!.icyAuraCooldown = 0;
    eTok.affixState!.gravityWellCooldown = 0;
    eTok.affixState!.darkBlindCooldown = 0;
    rTok.step(empty);
    expect(rTok.activeAffixHazards.filter((h) => h.consumesToken).length).toBeLessThanOrEqual(2);

    // All 45 pairwise combinations step cleanly without NaN or errors
    let pairCount = 0;
    for (let i = 0; i < ALL_TEN_CHAMPION_AFFIXES.length; i++) {
      for (let j = i + 1; j < ALL_TEN_CHAMPION_AFFIXES.length; j++) {
        pairCount += 1;
        const { run: rp, e: ep } = makeRun([ALL_TEN_CHAMPION_AFFIXES[i]!, ALL_TEN_CHAMPION_AFFIXES[j]!]);
        ep.x = 520;
        ep.y = 390;
        ep.affixState!.icyAuraCooldown = 2;
        ep.affixState!.darkBlindCooldown = 2;
        ep.affixState!.blinkStepCooldown = 2;
        ep.affixState!.gravityWellCooldown = 2;
        for (let t = 0; t < 20; t++) rp.step(empty);
        expect(Number.isFinite(rp.player.x)).toBe(true);
        expect(Number.isFinite(ep.x)).toBe(true);
      }
    }
    expect(pairCount).toBe(45);

    // 3 live combat triads (§4.2)
    const triads: ChampionAffix[][] = [
      ['fortified', 'swift', 'blink_step'],
      ['fiery', 'vampiric', 'explosive'],
      ['icy_aura', 'lightning_shell', 'gravity_well'],
    ];
    for (const triad of triads) {
      const { run: rt, e: et } = makeRun(triad, 'king');
      rt.player.x = 400;
      rt.player.y = 390;
      et.x = 700;
      et.y = 390;
      et.affixState!.icyAuraCooldown = 2;
      et.affixState!.blinkStepCooldown = 2;
      et.affixState!.gravityWellCooldown = 2;
      et.affixState!.lightningShellCharges = 3;
      for (let t = 0; t < 60; t++) rt.step(empty);
      expect(Number.isFinite(rt.player.x)).toBe(true);
      expect(Number.isFinite(rt.player.hp)).toBe(true);
    }
  });
});
