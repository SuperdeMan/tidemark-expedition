import { describe, expect, it } from 'vitest';
import {
  BERSERK_PUSH_RADIUS_PX,
  CombatSimulation,
  DungeonRunEngine,
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  applyToughnessDamage,
  computeBerserkPushDestination,
  computeToughnessChip,
  createEmptyRawInput,
  createStarterProfile,
  createToughnessState,
  loadM1CampaignData,
  loadValidatedGameData,
  selectWarpGrabCandidate,
  tickToughnessState,
  type ClassId,
  type SkillDefinition,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

function collectAllGrabSkills(): Array<{ classId: ClassId; skill: SkillDefinition }> {
  const out: Array<{ classId: ClassId; skill: SkillDefinition }> = [];
  for (const [classId, pack] of Object.entries(coreData.classPacks)) {
    for (const skill of pack.skills) {
      if (skill.isGrab) {
        out.push({ classId: classId as ClassId, skill });
      }
    }
  }
  return out;
}

describe('B1-02 · Warp Grab, Grab Cannon, Toughness Formula, and 30-Tick Berserk Push (v26)', () => {
  it('verifies all grab skills (including rog_s and 115px legacy skills) unify to <= 110px warp-grab range in v26', () => {
    const grabs = collectAllGrabSkills();
    expect(grabs.length).toBeGreaterThanOrEqual(18);
    expect(grabs.some((g) => g.skill.id === 'rog_s')).toBe(true);

    const empty = createEmptyRawInput();
    const normalTargetId = coreData.targets.find((t) => t.tier === 'normal')!.id;
    let testedActiveGrabs = 0;
    for (const { classId, skill } of grabs) {
      const sim = new CombatSimulation(coreData, 80523, 26);
      sim.switchClass(classId);
      sim.spawnTarget(normalTargetId);
      sim.aiAttackEnabled = false;
      sim.player.x = 400;
      sim.player.y = 390;
      sim.player.facing = 1;
      // Place target at exact 110px in front, hitstunned recently -> MUST lock at startup tick 0
      sim.enemy.x = 510;
      sim.enemy.y = 390;
      sim.enemy.z = 0;
      sim.enemy.lastHitstunByPlayerTick = sim.tick;
      expect(sim.tryStartSkill(skill, false), `${classId}/${skill.id} start`).toBe(true);
      if (!sim.player.activeSkill?.isGrab) continue; // e.g., avenger_s transformed to ground slam by classTechniques
      testedActiveGrabs += 1;
      expect(sim.warpGrabLock?.targetUid, `${classId}/${skill.id} px=${sim.player.x} ex=${sim.enemy.x} locked`).toBe(0);

      // Now verify 111px does NOT lock for ANY active grab (even those with legacy 115px!)
      const simFar = new CombatSimulation(coreData, 80523, 26);
      simFar.switchClass(classId);
      simFar.spawnTarget(normalTargetId);
      simFar.aiAttackEnabled = false;
      simFar.player.x = 400;
      simFar.player.y = 390;
      simFar.player.facing = 1;
      simFar.enemy.x = 511;
      simFar.enemy.y = 390;
      simFar.enemy.z = 0;
      simFar.enemy.lastHitstunByPlayerTick = simFar.tick;
      expect(simFar.tryStartSkill(skill, false)).toBe(true);
      expect(simFar.warpGrabLock).toBeNull();
      simFar.step(empty);
    }
    expect(grabs.length).toBe(18);
    expect(testedActiveGrabs).toBe(17); // 17 active Dojo grabs (avenger_s transformed to ground slam by classTechniques)
  });

  it('enforces exact 3/4 startup tick, 8/9 hitstun age, 110/111 px, behind, Z-layer, and tiebreak UID boundaries', () => {
    const caster = { x: 400, y: 390, z: 0, facing: 1 as const };
    const baseTarget = {
      uid: 10,
      x: 510,
      y: 390,
      z: 0,
      hp: 1000,
      invulnTicks: 0,
      state: 'hitstun' as const,
      hurtboxHeight: 90,
      anchored: false,
      tier: 'normal' as const,
      toughnessPhase: 'active' as const,
      isSuperArmored: false,
      lastHitstunByPlayerTick: 100,
    };

    // 8/9 hitstun recency boundary
    expect(selectWarpGrabCandidate(caster, [baseTarget], [0, 96], 108)).toBe(10);
    expect(selectWarpGrabCandidate(caster, [baseTarget], [0, 96], 109)).toBeNull();

    // 110/111 px plane distance boundary
    expect(selectWarpGrabCandidate(caster, [{ ...baseTarget, x: 510 }], [0, 96], 104)).toBe(10);
    expect(selectWarpGrabCandidate(caster, [{ ...baseTarget, x: 511 }], [0, 96], 104)).toBeNull();

    // Behind caster rejected
    expect(selectWarpGrabCandidate(caster, [{ ...baseTarget, x: 350 }], [0, 96], 104)).toBeNull();

    // Z-layer mismatch (错层) rejected
    expect(selectWarpGrabCandidate(caster, [{ ...baseTarget, x: 470, z: 140 }], [0, 96], 104)).toBeNull();

    // Tiebreak: nearest first, then lowest stable UID
    const tie = selectWarpGrabCandidate(
      caster,
      [
        { ...baseTarget, uid: 25, x: 480 },
        { ...baseTarget, uid: 12, x: 480 },
        { ...baseTarget, uid: 30, x: 495 },
      ],
      [0, 96],
      104
    );
    expect(tie).toBe(12);

    // 3/4 startup tick boundary inside real DungeonRunEngine
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    run.enemies.splice(1);
    const e = run.enemies[0]!;
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    e.x = 560; // out of range at tick 0..2
    e.y = 390;
    e.aiCooldownTicks = 9999;
    e.lastHitstunByPlayerTick = run.tick;
    const grabSkill = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_wave_wheel')!;
    const empty = createEmptyRawInput();
    expect(run.tryStartSkill(grabSkill, false)).toBe(true);
    expect(run.warpGrabLock).toBeNull();

    // Advance to skillTick 1, 2 -> still out of range
    run.step(empty);
    run.step(empty);
    expect(run.warpGrabLock).toBeNull();
    // Move into 108px on exact tick 3 -> MUST lock!
    e.x = 508;
    run.step(empty);
    expect(run.warpGrabLock?.targetUid).toBe(e.uid);
    expect(run.warpGrabLock?.lockedAtSkillTick).toBe(3);

    // Repeat moving into range on tick 4 -> MUST NOT lock!
    const runLate = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    runLate.enemies.splice(1);
    const eLate = runLate.enemies[0]!;
    runLate.player.x = 400;
    runLate.player.y = 390;
    runLate.player.facing = 1;
    eLate.x = 560;
    eLate.y = 390;
    eLate.aiCooldownTicks = 9999;
    eLate.lastHitstunByPlayerTick = runLate.tick;
    expect(runLate.tryStartSkill(grabSkill, false)).toBe(true);
    runLate.step(empty); // tick 1
    runLate.step(empty); // tick 2
    runLate.step(empty); // tick 3 (still at 560 -> no lock)
    eLate.x = 508;
    runLate.step(empty); // tick 4 -> past startup window!
    expect(runLate.warpGrabLock).toBeNull();
  });

  it('pulls warp-grabbed target to 56px in front once without false adsorption on normal overlapping grabs, and isolates targets', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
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
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    // e1 is outside normal hitbox Y (dy=90, dx=50 => dist=103 <= 110), recently hitstunned -> warp-grabbed!
    e1.x = 450;
    e1.y = 480;
    e1.hp = 50000;
    e1.maxHp = 50000;
    e1.aiCooldownTicks = 9999;
    e1.lastHitstunByPlayerTick = run.tick;
    // e2 is NOT hitstunned and outside hit 1 burst Y -> cannot be warp-grabbed even though e1 was hitstunned!
    e2.x = 440;
    e2.y = 490;
    e2.hp = 50000;
    e2.maxHp = 50000;
    e2.aiCooldownTicks = 9999;
    e2.lastHitstunByPlayerTick = undefined;

    const grabSkill = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_wave_wheel')!;
    const empty = createEmptyRawInput();
    expect(run.tryStartSkill(grabSkill, false)).toBe(true);
    let warpTexts = 0;
    let snappedDeltaX: number | null = null;
    let e2HpAtWarpTick: number | null = null;
    let e2YAtWarpTick: number | null = null;
    for (let t = 0; t < 35; t++) {
      const evts = run.step(empty);
      const warps = evts.filter((ev) => ev.text === '扯技吸附!');
      if (warps.length > 0) {
        warpTexts += warps.length;
        snappedDeltaX = Math.round(warps[0]!.x! - run.player.x);
        e2HpAtWarpTick = e2.hp;
        e2YAtWarpTick = e2.y;
      }
    }
    expect(warpTexts).toBe(1); // strictly once across 2-hit wm_wave_wheel!
    expect(snappedDeltaX).toBe(56);
    expect(e1.y).toBe(390);
    expect(e2HpAtWarpTick).toBe(50000); // untouched by warp grab!
    expect(e2YAtWarpTick).toBeGreaterThan(450); // never pulled into player lane!

    // Normal overlapping hitbox MUST NOT emit '扯技吸附!'
    const runNormal = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    runNormal.enemies.splice(1);
    const en = runNormal.enemies[0]!;
    runNormal.player.x = 400;
    runNormal.player.y = 390;
    runNormal.player.facing = 1;
    en.x = 450;
    en.y = 390;
    en.hp = 50000;
    en.maxHp = 50000;
    en.aiCooldownTicks = 9999;
    en.lastHitstunByPlayerTick = runNormal.tick;
    expect(runNormal.tryStartSkill(grabSkill, false)).toBe(true);
    let falseWarps = 0;
    for (let t = 0; t < 35; t++) {
      const evts = runNormal.step(empty);
      falseWarps += evts.filter((ev) => ev.text === '扯技吸附!').length;
    }
    expect(falseWarps).toBe(0);
    expect(en.hp).toBeLessThan(50000);
  });

  it('verifies Grab Cannon on unbroken super-armor/anchored targets and grabbable state once movable enemy is groggy', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    run.enemies.splice(1);
    const e = run.enemies[0]!;
    e.affixes = ['fortified'];
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    e.x = 485;
    e.y = 390;
    e.hp = 500000;
    e.maxHp = 500000;
    e.toughness = createToughnessState(500, 3.5, 2.0, 999);
    e.aiCooldownTicks = 9999;

    const grabSkill = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_wave_wheel')!;
    const empty = createEmptyRawInput();
    expect(run.tryStartSkill(grabSkill, false)).toBe(true);
    let sawGrabCannon = false;
    let xAtGrabCannon: number | null = null;
    let pxAtGrabCannon: number | null = null;
    for (let t = 0; t < 35; t++) {
      e.x = 485; // keep stationary so AI walk doesn't mask drag check
      const evts = run.step(empty);
      if (evts.some((ev) => ev.type === 'grab_cannon')) {
        sawGrabCannon = true;
        xAtGrabCannon = e.x;
        pxAtGrabCannon = run.player.x;
      }
    }
    expect(sawGrabCannon).toBe(true);
    // Grab cannon does NOT drag target to p.x + 56
    expect(xAtGrabCannon!).toBeGreaterThan(pxAtGrabCannon! + 70);
    expect(e.toughness.current).toBeLessThan(500);

    // Once groggy, movable fortified enemy becomes grabbable and snaps to 456!
    e.toughness.phase = 'groggy';
    e.toughness.phaseRemainingTicks = 210;
    e.state = 'groggy';
    run.player.cooldowns[grabSkill.id] = 0;
    e.x = 485;
    e.y = 390;
    expect(run.tryStartSkill(grabSkill, false)).toBe(true);
    let sawCannonWhileGroggy = false;
    let groggySnapDelta: number | null = null;
    for (let t = 0; t < 35; t++) {
      const evts = run.step(empty);
      if (evts.some((ev) => ev.type === 'grab_cannon')) sawCannonWhileGroggy = true;
      const firstHit = evts.find((ev) => ev.type === 'hit' && ev.skillId === grabSkill.id);
      if (firstHit && groggySnapDelta === null) {
        groggySnapDelta = Math.round(firstHit.x! - run.player.x);
      }
    }
    expect(sawCannonWhileGroggy).toBe(false);
    expect(groggySnapDelta).toBe(56);
  });

  it('verifies exact toughness formula (254), zero-shred berserk trigger, and same-tick groggy priority (210/120)', () => {
    const chip = computeToughnessChip({
      basePoiseDamage: 100,
      weaponPoiseFactor: 1,
      isGrabCannon: true,
      isCounter: true,
      weaknessStatusBonus: 20,
    });
    expect(chip).toBe(254);

    // Zero shred STILL returns triggeredBerserkPush when berserk fills up
    const tZero = createToughnessState(200, 3.5, 2.0, 1.0);
    const outZero = applyToughnessDamage(tZero, {
      basePoiseDamage: 0,
      weaponPoiseFactor: 1,
      isGrabCannon: false,
      isCounter: false,
    });
    expect(outZero.chipped).toBe(0);
    expect(outZero.triggeredBreak).toBe(false);
    expect(outZero.triggeredBerserkPush).toBe(true);

    // Same-tick groggy break overrides berserk push, sets 210-tick groggy -> 120-tick refill_lock
    const tBoth = createToughnessState(10, 3.5, 2.0, 1.0);
    const outBoth = applyToughnessDamage(tBoth, {
      basePoiseDamage: 20,
      weaponPoiseFactor: 1,
      isGrabCannon: false,
      isCounter: false,
    });
    expect(outBoth.triggeredBreak).toBe(true);
    expect(outBoth.triggeredBerserkPush).toBe(false);
    expect(tBoth.phase).toBe('groggy');
    expect(tBoth.phaseRemainingTicks).toBe(210);
    for (let i = 0; i < 210; i++) tickToughnessState(tBoth);
    expect(tBoth.phase).toBe('refill_lock');
    expect(tBoth.phaseRemainingTicks).toBe(120);
    for (let i = 0; i < 120; i++) tickToughnessState(tBoth);
    expect(tBoth.phase).toBe('active');
  });

  it('executes 30-tick Berserk Push with exact tick 29/30 boundary, direction, wall clamp, pause freeze, and cancellation', () => {
    // Pure vector & boundary checks (left/right, coincident coord uses boss facing, wall clamp, out of range)
    const rightPush = computeBerserkPushDestination({ x: 500, y: 390 }, { x: 450, y: 390, facing: -1 });
    expect(rightPush).toEqual({ pushed: true, nextX: 680, nextY: 390 });
    const leftPush = computeBerserkPushDestination({ x: 400, y: 390 }, { x: 450, y: 390, facing: 1 });
    expect(leftPush).toEqual({ pushed: true, nextX: 220, nextY: 390 });
    const sameCoord = computeBerserkPushDestination({ x: 450, y: 390 }, { x: 450, y: 390, facing: -1 });
    expect(sameCoord).toEqual({ pushed: true, nextX: 270, nextY: 390 });
    const wallLeft = computeBerserkPushDestination({ x: 100, y: 390 }, { x: 150, y: 390, facing: -1 });
    expect(wallLeft.nextX).toBe(WALKABLE_X_MIN);
    const wallRight = computeBerserkPushDestination({ x: 1180, y: 390 }, { x: 1100, y: 390, facing: 1 });
    expect(wallRight.nextX).toBe(WALKABLE_X_MAX);
    const outRange = computeBerserkPushDestination({ x: 700, y: 390 }, { x: 450, y: 390, facing: 1 });
    expect(outRange.pushed).toBe(false);

    // Live 30-tick test in v26 DungeonRunEngine + pause freeze + 0 damage + 0 enemy invuln
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    run.enemies.splice(1);
    const boss = run.enemies[0]!;
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    const startHp = run.player.hp;
    boss.x = 468;
    boss.y = 390;
    boss.hp = 1_000_000;
    boss.maxHp = 1_000_000;
    boss.aiCooldownTicks = 9999;
    boss.toughness = createToughnessState(5000, 3.5, 2.0, 1.0); // triggers berserk push on first hit

    const empty = createEmptyRawInput();
    let triggerTick = -1;
    for (let t = 1; t <= 16; t++) {
      run.step(t === 1 ? { ...empty, attack: true } : empty);
      if (run.pendingBerserkPushes.length > 0 && triggerTick === -1) {
        triggerTick = run.tick;
        break;
      }
    }
    expect(triggerTick).toBeGreaterThan(0);
    expect(run.pendingBerserkPushes.length).toBe(1);
    const xBeforePush = run.player.x;

    // Pause for 10 ticks -> countdown MUST stay frozen!
    run.setPaused(true, 'manual');
    for (let i = 0; i < 10; i++) run.step(empty);
    expect(run.pendingBerserkPushes[0]!.remainingTicks).toBe(30);
    run.setPaused(false);

    // Advance 29 ticks -> NOT pushed yet (player stays near boss, not knocked left by 180px)
    for (let i = 0; i < 29; i++) {
      boss.aiCooldownTicks = 9999;
      run.step(empty);
    }
    expect(run.pendingBerserkPushes.length).toBe(1);
    const xAtTick29 = run.player.x;
    expect(xAtTick29).toBeGreaterThanOrEqual(xBeforePush);

    // Tick 30 -> pushed left by 180px (player is left of boss!), 0 HP damage, 0 hitsTaken, 0 enemy invuln!
    boss.aiCooldownTicks = 9999;
    run.step(empty);
    expect(run.pendingBerserkPushes.length).toBe(0);
    expect(run.player.x).toBeCloseTo(Math.max(WALKABLE_X_MIN, xAtTick29 - 180), 4);
    expect(run.player.hp).toBe(startHp);
    expect(run.hitsTaken).toBe(0);
    expect(boss.invulnTicks).toBe(0);

    // Groggy break cancels pending push before tick 30
    boss.toughness = createToughnessState(5000, 3.5, 2.0, 1.0);
    run.player.x = 400;
    for (let t = 1; t <= 16; t++) {
      run.step(t === 1 ? { ...empty, attack: true } : empty);
      if (run.pendingBerserkPushes.length > 0) break;
    }
    expect(run.pendingBerserkPushes.length).toBe(1);
    boss.toughness.phase = 'groggy';
    boss.toughness.phaseRemainingTicks = 210;
    run.step(empty);
    expect(run.pendingBerserkPushes.length).toBe(0);

    // v25 Dojo preserves legacy immediate push + 30 invuln ticks
    const sim25 = new CombatSimulation(coreData, 80523, 25);
    sim25.switchClass('weapon_master');
    sim25.spawnTarget('dojo_void_ferman');
    sim25.aiAttackEnabled = false;
    sim25.player.x = 400;
    sim25.player.y = 390;
    sim25.player.facing = 1;
    sim25.enemy.x = 468;
    sim25.enemy.y = 390;
    sim25.enemy.toughness = createToughnessState(5000, 3.5, 2.0, 1.0);
    let sawLegacyInvuln = false;
    for (let t = 1; t <= 16; t++) {
      sim25.step(t === 1 ? { ...empty, attack: true } : empty);
      if (sim25.enemy.invulnTicks >= 29) {
        sawLegacyInvuln = true;
        break;
      }
    }
    expect(sawLegacyInvuln).toBe(true);
    expect(sim25.player.x).toBeLessThan(400);
  });

  it('F01: invalidates startup warp-grab lock immediately when target is invuln/quick_rebound/dead on first active tick (Dojo & Dungeon), while normal box hits still work', () => {
    const empty = createEmptyRawInput();
    const grabSkill = coreData.classPacks.weapon_master.skills.find((s) => s.id === 'wm_wave_wheel')!;

    // 1. Dojo: invuln=5 on tick 4 covers first active tick (5) -> lock clears immediately, 0 late warp grab at tick 9!
    const sim = new CombatSimulation(coreData, 80523, 26);
    sim.switchClass('weapon_master');
    sim.aiAttackEnabled = false;
    sim.enemy.def = { ...coreData.targets[0]!, moveSpeedX: 0, moveSpeedY: 0 };
    Object.assign(sim.player, { x: 400, y: 390, facing: 1 });
    Object.assign(sim.enemy, { x: 430, y: 480, hp: 500000, maxHp: 500000, state: 'hitstun', hitstunTicks: 50, lastHitstunByPlayerTick: 0 });
    expect(sim.tryStartSkill(grabSkill, false)).toBe(true);
    expect(sim.warpGrabLock).not.toBeNull();
    let dojoWarps = 0;
    let dojoHits = 0;
    for (let t = 1; t <= 38; t++) {
      if (t === 4) sim.enemy.invulnTicks = 5;
      for (const ev of sim.step(empty)) {
        if (ev.text === '扯技吸附!') dojoWarps++;
        if (ev.type === 'hit' && (ev.value ?? 0) > 0) dojoHits++;
      }
      if (t === 5) expect(sim.warpGrabLock).toBeNull();
    }
    expect(dojoWarps).toBe(0);
    expect(dojoHits).toBe(0);
    expect(sim.enemy.x).toBe(430);
    expect(sim.enemy.y).toBe(480);

    // 2. Dungeon: invuln on locked target A clears lock, while non-invuln target B inside normal hitbox STILL takes normal grab hit!
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    run.enemies.splice(1);
    const targetA = run.enemies[0]!;
    const targetB = { ...structuredClone(targetA), uid: targetA.uid + 99 };
    run.enemies.push(targetB);
    Object.assign(run.player, { x: 400, y: 390, facing: 1 });
    Object.assign(targetA, { x: 430, y: 480, hp: 500000, maxHp: 500000, state: 'hitstun', hitstunTicks: 50, lastHitstunByPlayerTick: 0, aiCooldownTicks: 9999 });
    Object.assign(targetB, { x: 455, y: 390, hp: 500000, maxHp: 500000, state: 'idle', aiCooldownTicks: 9999 });
    targetA.def = { ...targetA.def, moveSpeedX: 0, moveSpeedY: 0 };
    targetB.def = { ...targetB.def, moveSpeedX: 0, moveSpeedY: 0 };

    expect(run.tryStartSkill(grabSkill, false)).toBe(true);
    expect(run.warpGrabLock?.targetUid).toBe(targetA.uid);
    let dunWarps = 0;
    for (let t = 1; t <= 38; t++) {
      if (t === 4) targetA.invulnTicks = 5;
      for (const ev of run.step(empty)) {
        if (ev.text === '扯技吸附!') dunWarps++;
      }
    }
    expect(dunWarps).toBe(0);
    expect(targetA.hp).toBe(500000); // A never snapped or hit after invuln expired!
    expect(targetA.y).toBe(480);
    expect(targetB.hp).toBeLessThan(500000); // B inside normal hitbox was grabbed cleanly!

    // 3. quick_rebound on first active tick also clears lock cleanly!
    const runQr = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    runQr.enemies.splice(1);
    const eQr = runQr.enemies[0]!;
    Object.assign(runQr.player, { x: 400, y: 390, facing: 1 });
    Object.assign(eQr, { x: 430, y: 480, hp: 500000, maxHp: 500000, state: 'hitstun', hitstunTicks: 50, lastHitstunByPlayerTick: 0, aiCooldownTicks: 9999 });
    eQr.def = { ...eQr.def, moveSpeedX: 0, moveSpeedY: 0 };
    expect(runQr.tryStartSkill(grabSkill, false)).toBe(true);
    expect(runQr.warpGrabLock).not.toBeNull();
    let qrWarps = 0;
    for (let t = 1; t <= 38; t++) {
      if (t === 4) {
        eQr.state = 'quick_rebound';
        eQr.quickReboundTicks = 0;
      }
      if (t === 9) {
        eQr.state = 'idle';
        eQr.invulnTicks = 0;
      }
      for (const ev of runQr.step(empty)) {
        if (ev.text === '扯技吸附!') qrWarps++;
      }
      if (t === 6) expect(runQr.warpGrabLock).toBeNull();
    }
    expect(qrWarps).toBe(0);
    expect(eQr.hp).toBe(500000);
    expect(eQr.y).toBe(480);
  });

  it('F05: berserk push uses exact 180px XY circle across X/Y/diagonal 179/180/181px, clamps at stage edges, and cancels on source death', () => {
    const src = { x: 640, y: 390, facing: 1 as const };
    // X axis: 179/180 pushed, 181 not pushed
    expect(computeBerserkPushDestination({ x: 640 + 179, y: 390 }, src).pushed).toBe(true);
    expect(computeBerserkPushDestination({ x: 640 + 180, y: 390 }, src).pushed).toBe(true);
    expect(computeBerserkPushDestination({ x: 640 + 181, y: 390 }, src).pushed).toBe(false);
    // Y axis: 179/180 pushed (matching visual circle r=180!), 181 not pushed
    expect(computeBerserkPushDestination({ x: 640, y: 390 + 179 }, src).pushed).toBe(true);
    expect(computeBerserkPushDestination({ x: 640, y: 390 + 180 }, src).pushed).toBe(true);
    expect(computeBerserkPushDestination({ x: 640, y: 390 + 181 }, src).pushed).toBe(false);
    // 45° diagonal: 179/sqrt(2) pushed, 181/sqrt(2) not pushed
    const diagIn = 179 / Math.SQRT2;
    const diagOut = 181 / Math.SQRT2;
    expect(computeBerserkPushDestination({ x: 640 + diagIn, y: 390 + diagIn }, src).pushed).toBe(true);
    expect(computeBerserkPushDestination({ x: 640 + diagOut, y: 390 + diagOut }, src).pushed).toBe(false);
    // Clamped to walkable Y boundary
    const pushedY = computeBerserkPushDestination({ x: 640, y: 490 }, src);
    expect(pushedY.pushed).toBe(true);
    expect(pushedY.nextY).toBe(560);
    expect(BERSERK_PUSH_RADIUS_PX).toBe(180);

    // Source death before tick 30 cancels pending push cleanly!
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    run.enemies.splice(1);
    const boss = run.enemies[0]!;
    boss.x = 640;
    boss.y = 390;
    boss.hp = 50000;
    boss.maxHp = 50000;
    boss.aiCooldownTicks = 9999;
    run.player.x = 640;
    run.player.y = 490;
    (run as unknown as { enqueueBerserkPush: (e: typeof boss) => void }).enqueueBerserkPush(boss);
    expect(run.pendingBerserkPushes.length).toBe(1);
    boss.hp = 0;
    run.step(createEmptyRawInput());
    expect(run.pendingBerserkPushes.length).toBe(0);
    expect(run.player.y).toBe(490);
  });
});
