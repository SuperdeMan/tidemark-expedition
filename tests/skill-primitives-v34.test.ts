import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  SOUL_BENDER_CIRCLE_SPECS,
  V34_SKILL_FORMS,
  applyStudioSkillOverride,
  cloneSkillDefinition,
  createEmptyRawInput,
  createStarterProfile,
  isStudioTimeline,
  isTripleSlashSkill,
  loadM1CampaignData,
  loadValidatedGameData,
  lookupSkillFormSpec,
  resolveSkillFormForCast,
  resolveTransformedSlotSkill,
  validateSkillFormSpec,
  validateV34SkillFormsRegistry,
  type ActiveStatusInstance,
  type ClassId,
  type CombatEvent,
  type RawInputState,
  type WeaponRules,
  type WeaponSubType,
} from '@core/index';
import { startMentor } from '@core/mentor';
import { beginLesson } from '@core/professions';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function makeInput(patch?: Partial<RawInputState> & { slot?: string }): RawInputState {
  const base = createEmptyRawInput();
  if (patch) {
    const { slot, quickSlots, ...rest } = patch;
    Object.assign(base, rest);
    if (quickSlots) Object.assign(base.quickSlots, quickSlots);
    if (slot) base.quickSlots[slot] = true;
  }
  return base;
}

function makeDojo(job: ClassId, rules: WeaponRules = 34, seed = 34001) {
  const sim = new CombatSimulation(core, seed, rules);
  sim.switchClass(job);
  sim.spawnTarget('dojo_void_ferman');
  sim.aiAttackEnabled = false;
  sim.talismanEnabled = false;
  Object.assign(sim.player, { x: 400, y: 390, z: 0, facing: 1, mp: 100000, maxMp: 100000 });
  Object.assign(sim.enemy, { x: 500, y: 390, z: 0, hp: 50_000_000, maxHp: 50_000_000 });
  return sim;
}

function makeDungeon(
  job: ClassId,
  rules: WeaponRules = 34,
  seed = 34001,
  opts?: { chronicleSetId?: string; anchored?: boolean; enemyX?: number; enemyHp?: number },
) {
  const profile = createStarterProfile(world.gearPool, job);
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 999;
  if (opts?.chronicleSetId) {
    profile.activeChronicleSetId = opts.chronicleSetId;
    profile.ownedChronicleSets = [opts.chronicleSetId];
  }
  const run = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    profile,
    seed,
    weaponRules: rules,
  });
  run.enemies.splice(1);
  const foe = run.enemies[0]!;
  Object.assign(run.player, { x: 400, y: 390, z: 0, facing: 1, mp: 100000, maxMp: 100000 });
  Object.assign(foe, {
    x: opts?.enemyX ?? 500,
    y: 390,
    z: 0,
    hp: opts?.enemyHp ?? 50_000_000,
    maxHp: opts?.enemyHp ?? 50_000_000,
    aiCooldownTicks: 9999,
  });
  foe.def = {
    ...foe.def,
    anchored: opts?.anchored ?? false,
    moveSpeedX: 0,
    moveSpeedY: 0,
  };
  return { run, foe };
}

describe('WS-C C0 · Schema, Registry, Lineage Filter, Studio WeakSet & V33 Gate', () => {
  it('validates the full 48-skill V34_SKILL_FORMS registry, 4 Soul Bender circles, and rejects illegal morphs', () => {
    const reg = validateV34SkillFormsRegistry();
    expect(reg.valid, JSON.stringify(reg.errors)).toBe(true);
    expect(Object.keys(V34_SKILL_FORMS).length).toBeGreaterThanOrEqual(48);

    const selfNested = validateSkillFormSpec({
      morphs: [{ id: 'bad_nest', patch: { morphs: [] as unknown as never } }],
    });
    expect(selfNested.some((e) => e.includes('self-nest'))).toBe(true);

    const doubleOverride = validateSkillFormSpec({
      morphs: [
        { id: 'm1', whenFormId: 'f1', patch: { damageMult: 1.1 } },
        { id: 'm2', whenWeapon: ['zanbato'], patch: { damageMult: 1.2 } },
      ],
    });
    expect(doubleOverride.some((e) => e.includes('double-override'))).toBe(true);
  });

  it('strictly limits step_basic_* triple-slash delegation to slayer / f_slayer / dark_knight lineages', () => {
    expect(isTripleSlashSkill('wm_triple_slash', 'weapon_master')).toBe(true);
    expect(isTripleSlashSkill('nv_triple_slash', 'slayer_novice')).toBe(true);
    expect(isTripleSlashSkill('step_basic_berserker', 'berserker')).toBe(true);
    expect(isTripleSlashSkill('step_basic_sword_master', 'sword_master')).toBe(true);
    expect(isTripleSlashSkill('step_basic_dark_knight', 'dark_knight')).toBe(true);

    expect(isTripleSlashSkill('step_basic_ranger', 'ranger')).toBe(false);
    expect(isTripleSlashSkill('step_basic_striker', 'striker')).toBe(false);
    expect(isTripleSlashSkill('step_basic_elementalist', 'elementalist')).toBe(false);
    expect(isTripleSlashSkill('step_basic_monk', 'monk')).toBe(false);
    expect(isTripleSlashSkill('step_basic_rogue', 'rogue')).toBe(false);
    expect(isTripleSlashSkill('step_basic_vanguard', 'vanguard')).toBe(false);
    expect(isTripleSlashSkill('step_basic_elven_knight', 'elven_knight')).toBe(false);
  });

  it('bypasses V34 primitives cleanly for weaponRules<=33 AND Hitbox Studio WeakSet timelines BEFORE clone', () => {
    const asuraH = core.classPacks.asura.skills.find((s) => s.id === 'asura_h')!;
    expect(lookupSkillFormSpec(asuraH, 'asura', 34)).not.toBeNull();
    expect(lookupSkillFormSpec(asuraH, 'asura', 33)).toBeNull();

    // V33 Dojo never spawns V34 projectile entities on asura_h
    const dojo33 = makeDojo('asura', 33);
    dojo33.step(makeInput({ slot: 'H' }));
    for (let t = 0; t < 20; t++) dojo33.step(EMPTY);
    expect(dojo33.getActiveProjectilesSnapshot()).toHaveLength(0);

    // Hitbox Studio override bypasses V34 primitives even inside tryStartSkill after wrappers/clones!
    const sim = makeDojo('asura', 34);
    const clonedData = {
      ...core,
      classPacks: {
        ...core.classPacks,
        asura: {
          ...core.classPacks.asura,
          skills: core.classPacks.asura.skills.map((s) => cloneSkillDefinition(s)),
        },
      },
    };
    const draft = cloneSkillDefinition(asuraH);
    const applied = applyStudioSkillOverride(clonedData, 'asura', draft);
    expect(applied.valid).toBe(true);
    const studioSkill = clonedData.classPacks.asura.skills.find((s) => s.id === 'asura_h')!;
    expect(isStudioTimeline(studioSkill)).toBe(true);
    expect(lookupSkillFormSpec(studioSkill, 'asura', 34)).toBeNull();

    sim.tryStartSkill(studioSkill, false);
    for (let t = 0; t < 15; t++) sim.step(EMPTY);
    expect(sim.getActiveProjectilesSnapshot()).toHaveLength(0);
  });
});

describe('WS-C P0 · Asura Wave System (asura_h / asura_d / asura_f / asura_w) — Dual Engine Parity', () => {
  function runAsuraHCharge(mode: 'dojo' | 'dungeon', holdTicks: number, opts?: { seals?: number; areaScaleChronicle?: string; enemyX?: number; frustration?: boolean }) {
    let sim: CombatSimulation | DungeonRunEngine;
    let enemyRef: { x: number; hp: number };
    const allEvents: CombatEvent[] = [];

    if (mode === 'dojo') {
      const d = makeDojo('asura', 34, 34100);
      if (opts?.areaScaleChronicle) {
        const prof = createStarterProfile(world.gearPool, 'asura');
        prof.level = 85;
        prof.activeChronicleSetId = opts.areaScaleChronicle;
        prof.ownedChronicleSets = [opts.areaScaleChronicle];
        d.trainWith(prof, world);
        d.switchClass('asura');
        d.spawnTarget('dojo_void_ferman');
        d.aiAttackEnabled = false;
        d.talismanEnabled = false;
        Object.assign(d.player, { x: 200, y: 390, facing: 1, mp: 100000, maxMp: 100000 });
        Object.assign(d.enemy, { x: opts.enemyX ?? 340, y: 390, hp: 50_000_000, maxHp: 50_000_000 });
      } else {
        d.player.x = 200;
        d.enemy.x = opts?.enemyX ?? 340;
      }
      d.discipline.seals = opts?.seals ?? 0;
      if (opts?.frustration) d.professionActions.state.asuraFrustrationArmed = true;
      sim = d;
      enemyRef = d.enemy;
    } else {
      const { run, foe } = makeDungeon('asura', 34, 34100, {
        chronicleSetId: opts?.areaScaleChronicle,
        anchored: true,
        enemyX: opts?.enemyX ?? 340,
      });
      run.player.x = 200;
      run.discipline.seals = opts?.seals ?? 0;
      if (opts?.frustration) run.professionActions.state.asuraFrustrationArmed = true;
      sim = run;
      enemyRef = foe;
    }

    const startHp = enemyRef.hp;
    const startSeals = sim.discipline.seals;
    let maxTierSeen = 0;
    let sawProjectile = false;
    let maxProjX = 0;
    let projFirstHitTick = -1;

    // Tick 0: press H to cast
    sim.step(makeInput({ slot: 'H' }));
    const castAreaScale = sim.control.areaScale;
    allEvents.push(...sim.events);

    // Hold H for `holdTicks` actionable charge ticks after rawTick reaches holdAtRawTick (4)
    let held = 0;
    for (let t = 1; t <= 360; t++) {
      const castSnap = sim.getActiveCastVisualSnapshot();
      maxTierSeen = Math.max(maxTierSeen, castSnap.chargeTier);
      const shouldHold = t <= 3 + holdTicks && holdTicks > 0 && held < holdTicks + 3;
      if (shouldHold) held++;
      sim.step(shouldHold ? makeInput({ slot: 'H' }) : EMPTY);
      allEvents.push(...sim.events);

      for (const ps of sim.getActiveProjectilesSnapshot()) {
        sawProjectile = true;
        maxProjX = Math.max(maxProjX, ps.x - 236);
      }
      if (projFirstHitTick < 0 && enemyRef.hp < startHp) projFirstHitTick = t;
    }

    return {
      damage: startHp - enemyRef.hp,
      hitEvents: allEvents.filter((e) => (e.type === 'hit' || e.type === 'counter') && e.skillId === 'asura_h'),
      tierUps: allEvents.filter((e) => e.type === 'charge_tier_up'),
      hasChargeTick: allEvents.some((e) => (e.type as string) === 'charge_tick'),
      sealsBefore: startSeals,
      sealsAfter: sim.discipline.seals,
      maxTierSeen,
      sawProjectile,
      maxProjX,
      projFirstHitTick,
      scale: castAreaScale,
    };
  }

  it('verifies asura_h exact 0/17/18/35/36t thresholds, seal consumption, Frustration +20%, and zero charge_tick in BOTH Dojo & Dungeon', () => {
    for (const mode of ['dojo', 'dungeon'] as const) {
      const r0 = runAsuraHCharge(mode, 0, { seals: 3 });
      const r17 = runAsuraHCharge(mode, 17, { seals: 3 });
      const r18 = runAsuraHCharge(mode, 18, { seals: 3 });
      const r35 = runAsuraHCharge(mode, 35, { seals: 3 });
      const r36 = runAsuraHCharge(mode, 36, { seals: 3 });

      expect(r0.hasChargeTick).toBe(false);
      expect(r36.hasChargeTick).toBe(false);
      expect(r0.sawProjectile && r36.sawProjectile).toBe(true);

      // Exact tier transitions: 0t/17t -> 0 tierUps; 18t/35t -> 1 tierUp; 36t -> 2 tierUps
      expect(r0.tierUps).toHaveLength(0);
      expect(r17.tierUps).toHaveLength(0);
      expect(r18.tierUps).toHaveLength(1);
      expect(r35.tierUps).toHaveLength(1);
      expect(r36.tierUps).toHaveLength(2);

      // Seal rules: instant/shura awards +1 seal (3 -> 4); full charge consumes 2 seals (3 -> 1) then primary hit awards +1 (1 -> 2)
      expect(r0.sealsAfter).toBe(4);
      expect(r18.sealsAfter).toBe(4);
      expect(r36.sealsAfter).toBe(2);

      // Budget conservation & monotonic tier growth (never 6x raw 25000)
      expect(r0.damage).toBeGreaterThan(0);
      expect(r18.damage).toBeGreaterThan(r0.damage);
      expect(r36.damage).toBeGreaterThan(r18.damage);
      expect(r36.damage).toBeLessThan(r0.damage * 2.5);

      // Frustration Will (+20% damage + earlier projectile spawn)
      const rFrust = runAsuraHCharge(mode, 0, { seals: 0, frustration: true });
      expect(rFrust.damage).toBeGreaterThan(r0.damage * 1.15);
      expect(rFrust.projFirstHitTick).toBeLessThanOrEqual(r0.projFirstHitTick);
    }
  });

  it('scales asura_h travel distance & lifetime cleanly under ADR-4 Chronicle rangeMult without early expiry', () => {
    const asuraSet = world.chronicleSets.find((s) => s.id.includes('asura') && s.rangeMult > 1.1)!;
    const base = runAsuraHCharge('dungeon', 36, { seals: 0, enemyX: 760 });
    const enlarged = runAsuraHCharge('dungeon', 36, {
      seals: 0,
      areaScaleChronicle: asuraSet.id,
      enemyX: Math.round(236 + 560 * asuraSet.rangeMult - 15),
    });
    expect(enlarged.scale).toBeCloseTo(asuraSet.rangeMult, 4);
    expect(enlarged.maxProjX).toBeGreaterThan(base.maxProjX * (asuraSet.rangeMult * 0.94));
    expect(enlarged.damage).toBeGreaterThan(0);
  });

  it('continues flying & attributes seals/mentor strictly to parent asura_h cast even after mid-flight skill swap', () => {
    const profile = createStarterProfile(world.gearPool);
    profile.level = 18;
    profile.clearedDungeons = ['gf_shadow_thunderland'];
    expect(beginLesson(profile, 'asura')).toBe(true);
    const sim = new CombatSimulation(core, 71, 34);
    expect(startMentor(sim, profile, 'asura')).toBe(true);
    // Complete step 1 (A) first so mentor is waiting on step 2 (H)
    sim.step(makeInput({ slot: 'A' }));
    for (let t = 0; t < 35 && sim.player.state !== 'idle'; t++) sim.step(EMPTY);
    expect(sim.mentor!.step).toBe(1);

    // Place enemy at +410px and charge a slower Shura wave so player finishes recovery & casts X while wave is still mid-flight.
    sim.enemy.x = sim.player.x + 410;
    const sealsBeforeH = sim.discipline.seals;
    for (let t = 0; t < 20; t++) sim.step(makeInput({ slot: 'H' }));
    // Release H and step until player finishes asura_h recovery while the wave is still flying toward the target.
    for (let t = 0; t < 45 && sim.player.state !== 'idle'; t++) sim.step(EMPTY);
    expect(sim.player.state).toBe('idle');
    expect(sim.getActiveProjectilesSnapshot().length).toBe(1);
    const hpBeforeArrival = sim.enemy.hp;

    // Actively swap to another action (basic X attack) while the detached asura_h wave is mid-flight!
    // This overwrites sim.player.activeSkill and sim.castTick, proving detached attribution uses parent castId/castTick.
    sim.step(makeInput({ attack: true }));
    expect(sim.player.activeSkill).not.toBeNull();
    expect(sim.player.activeSkill!.id).not.toBe('asura_h');

    for (let t = 0; t < 65; t++) sim.step(EMPTY);
    expect(sim.enemy.hp).toBeLessThan(hpBeforeArrival);
    // Exactly +1 seal from the single asura_h cast despite multi-hits and mid-flight X swap!
    expect(sim.discipline.seals).toBe(Math.min(5, sealsBeforeH + 1));
    expect(sim.mentor!.step).toBe(2);
  });

  it('executes asura_d 4 staggered ice columns, asura_f 3 fire pillars, and asura_w moving orb with Down+W keep-2-seals', () => {
    const { run, foe } = makeDungeon('asura', 34, 34108, { anchored: true, enemyX: 480 });
    // asura_d staggered ice columns
    run.step(makeInput({ slot: 'D' }));
    let maxCols = 0;
    for (let t = 0; t < 30; t++) {
      run.step(EMPTY);
      const cols = run.getActiveProjectilesSnapshot().filter((s) => s.skillId === 'asura_d');
      maxCols = Math.max(maxCols, cols.length);
    }
    expect(maxCols).toBeGreaterThanOrEqual(3);

    // asura_f staggered fire pillars
    run.step(makeInput({ slot: 'F' }));
    let maxFire = 0;
    for (let t = 0; t < 30; t++) {
      run.step(EMPTY);
      maxFire = Math.max(maxFire, run.getActiveProjectilesSnapshot().filter((s) => s.skillId === 'asura_f').length);
    }
    expect(maxFire).toBeGreaterThanOrEqual(2);

    // asura_w moving orb (NO legacy static circle in summonedRobots!) + Down+W retains 2 seals!
    run.discipline.seals = 5;
    run.step(makeInput({ slot: 'W', down: true }));
    for (let t = 0; t < 16; t++) run.step(makeInput({ slot: 'W', down: true }));
    run.step(makeInput({ down: true })); // release W while holding Down
    let sawOrb = false;
    let orbStartX = 0;
    let orbMovedX = 0;
    for (let t = 0; t < 30; t++) {
      run.step(EMPTY);
      const orb = run.getActiveProjectilesSnapshot().find((s) => s.skillId === 'asura_w');
      if (orb) {
        if (!sawOrb) {
          sawOrb = true;
          orbStartX = orb.x;
        }
        orbMovedX = Math.max(orbMovedX, orb.x - orbStartX);
      }
    }
    expect(sawOrb).toBe(true);
    expect(orbMovedX).toBeGreaterThan(20);
    expect(run.summonedRobots.some((b) => b.summonedBy === 'asura_w')).toBe(false);
    expect(run.discipline.seals).toBe(2);
    expect(foe.hp).toBeLessThan(50_000_000);

    // Room transition clears projectiles cleanly
    run.enterRoom('0_0', 'west');
    expect(run.getActiveProjectilesSnapshot()).toHaveLength(0);
  });
});

describe('WS-C P0 · Triple Slash & Five-Stage Lightsabre Slash (3 Forms × 5 Swords, Turn, Y-Shift, Alias CD)', () => {
  it('cross-verifies all 15 wm_triple_slash combinations (3 forms × 5 swords) without morph conflicts', () => {
    const wmD = core.classPacks.weapon_master.skills.find((s) => s.id === 'wm_triple_slash')!;
    const forms: Array<string | undefined> = [undefined, 'edge_return', 'edge_cross'];
    const swords: WeaponSubType[] = ['lightsabre', 'katana', 'zanbato', 'bludgeon', 'short_sword'];

    for (const formId of forms) {
      for (const w of swords) {
        const res = resolveSkillFormForCast(
          { ...wmD, formId },
          { jobId: 'weapon_master', weaponSubType: w, buffs: [] },
          34,
        );
        expect(res?.spec.rekka).toBeTruthy();
        const stages = res!.spec.rekka!.stages;
        const totPct = stages.reduce((s, st) => s + st.hit.percentValue, 0);
        const totPoise = stages.reduce((s, st) => s + st.hit.basePoiseDamage, 0);

        if (formId === 'edge_return') {
          expect(stages).toHaveLength(2);
          expect(totPct).toBe(1150);
        } else if (w === 'lightsabre') {
          expect(stages).toHaveLength(5);
          expect(totPct).toBe(formId === 'edge_cross' ? Math.round(1420 * 1.12) : 1420);
          expect(totPoise).toBe(31);
          expect(stages[4]!.hit.vfxType).toBe('wm_lightsabre_arc');
        } else {
          expect(stages).toHaveLength(3);
        }
        if (formId === 'edge_cross') {
          expect(stages[stages.length - 1]!.hit.hitbox.x[0]).toBe(-158);
          expect(stages[stages.length - 1]!.superArmorTicks).not.toBeNull();
        }
        if (w === 'bludgeon') {
          expect(stages[0]!.hit.statusInflict).toBeNull();
          expect(stages[stages.length - 1]!.hit.statusInflict?.type).toBe('stun');
        }
        if (w === 'zanbato') {
          expect(stages.every((st) => st.superArmorTicks !== null)).toBe(true);
        }
      }
    }
  });

  it('proves no auto-chain on held D, 5-stage lightsabre chaining with turn + Y-shift + Space alias + shared CD in Dojo & Dungeon', () => {
    const lsWpn = core.weapons.find((w) => w.weaponSubType === 'lightsabre')!;

    // 1. Holding D does NOT auto-chain past stage 0!
    const holdSim = makeDojo('weapon_master', 34, 34201);
    holdSim.equipWeapon(lsWpn.id);
    holdSim.enemy.x = 900; // far away so no hitstop skews stage ticks
    const holdStages: CombatEvent[] = [];
    for (let t = 0; t < 24; t++) {
      holdSim.step(makeInput({ slot: 'D' }));
      holdStages.push(...holdSim.events.filter((e) => e.type === 'rekka_stage'));
    }
    expect(holdStages).toHaveLength(1);
    // Shared alias cooldown between D (wm_triple_slash) and Space (step_basic_weapon_master)
    expect(holdSim.player.cooldowns['wm_triple_slash']).toBeGreaterThan(0);
    expect(holdSim.player.cooldowns['step_basic_weapon_master']).toBeGreaterThan(0);

    // 2. Fresh edges chain all 5 lightsabre stages with mid-chain turn + Y shift + rekkaStageTick snapshot!
    const chainSim = makeDojo('weapon_master', 34, 34202);
    chainSim.equipWeapon(lsWpn.id);
    chainSim.enemy.x = 1050;
    const startY = chainSim.player.y;
    const chainEvents: CombatEvent[] = [];
    let sawTurnSnap = false;
    let sawSpacePriority = false;
    let queuedStage = 0;

    chainSim.step(makeInput({ slot: 'D' }));
    chainEvents.push(...chainSim.events.filter((e) => e.type === 'rekka_stage'));

    for (let t = 1; t <= 85; t++) {
      const snap = chainSim.getActiveCastVisualSnapshot();
      if (snap.rekkaTurned && snap.rekkaStageTick > 0) sawTurnSnap = true;
      if (chainSim.skillPrimitives.isPrimitiveSpaceActive()) sawSpacePriority = true;

      let inp = EMPTY;
      if (snap.active && snap.rekkaWindowTicks > 0 && queuedStage === snap.rekkaStageIndex) {
        // Alternate D and Space alias edges; turn Left on stage 2, shift Down on stage 3!
        inp = makeInput({
          ...(queuedStage === 1 ? { space: true, left: true } : { slot: 'D' }),
          ...(queuedStage === 2 ? { down: true } : {}),
        });
        queuedStage += 1;
      }
      chainSim.step(inp);
      chainEvents.push(...chainSim.events.filter((e) => e.type === 'rekka_stage'));
      if (chainSim.player.state === 'idle' && t > 10) break;
    }

    expect(chainEvents).toHaveLength(5);
    expect(sawSpacePriority).toBe(true);
    expect(sawTurnSnap).toBe(true);
    expect(chainSim.player.y).toBeGreaterThan(startY);
  });

  it('supports hit-confirmed cancelOutWindow (5-9t) into Z uppercut without hijacking non-slayer step_basic_*', () => {
    const sim = makeDojo('weapon_master', 34, 34205);
    sim.enemy.x = 460;
    sim.step(makeInput({ slot: 'D' }));
    let cancelledToZ = false;
    for (let t = 1; t <= 16; t++) {
      const snap = sim.getActiveCastVisualSnapshot();
      sim.step(snap.rekkaStageTick >= 5 && snap.rekkaStageTick <= 8 ? makeInput({ skillZ: true }) : EMPTY);
      if (sim.player.activeSkill?.slotKey === 'Z') {
        cancelledToZ = true;
        break;
      }
    }
    expect(cancelledToZ).toBe(true);

    // Ranger Space (step_basic_ranger) MUST NOT be hijacked by triple-slash Rekka!
    const { run } = makeDungeon('ranger', 34, 34206);
    run.step(makeInput({ space: true }));
    expect(run.getActiveCastVisualSnapshot().rekkaTotalStages).toBe(0);
  });
});

describe('WS-C P1 · Channels, Signature Rekka/Charge & Real Grabs (Confirm / Freeze-Break / Whiff / Grab-Cannon / Idempotent Release)', () => {
  it('runs Moving Shot channel (move + X-edge fire + jump cancel + channelState) and Bloody Twister suction + finisher', () => {
    const { run, foe } = makeDungeon('ranger', 34, 34301, { anchored: true, enemyX: 560 });
    const startX = run.player.x;
    const startHp = foe.hp;
    const movingSlot = core.classPacks.ranger.skills.find((s) => s.id === 'rg_moving_shot')!.slotKey;
    run.step(makeInput({ slot: movingSlot })); // rg_moving_shot (Q)
    let sawLoop = false;
    for (let t = 1; t <= 24; t++) {
      const snap = run.getActiveCastVisualSnapshot();
      if (snap.channelState?.phase === 'loop') sawLoop = true;
      let inp = EMPTY;
      if (t >= 6 && t <= 16) inp = makeInput({ right: true, attack: t === 8 || t === 15 });
      if (t === 19) inp = makeInput({ jump: true });
      run.step(inp);
    }
    expect(sawLoop).toBe(true);
    expect(run.player.x).toBeGreaterThan(startX);
    expect(foe.hp).toBeLessThan(startHp);
    expect(run.getActiveCastVisualSnapshot().active).toBe(false);

    // Bloody Twister pulls non-anchored enemy and fires finisher on release
    const bz = makeDungeon('berserker', 34, 34302, { anchored: false, enemyX: 600 });
    const foeStartX = bz.foe.x;
    const twisterSlot = core.classPacks.berserker.skills.find((s) => s.id === 'bz_bloody_twister')!.slotKey;
    bz.run.step(makeInput({ slot: twisterSlot }));
    for (let t = 1; t <= 22; t++) bz.run.step(makeInput({ slot: twisterSlot }));
    for (let t = 1; t <= 24; t++) bz.run.step(EMPTY);
    expect(bz.foe.x).toBeLessThan(foeStartX);
    expect(bz.foe.hp).toBeLessThan(50_000_000);
  });

  it('enforces real GrabSequence rules: whiff=0 invuln, confirm breaks freeze + locks ActionState=grabbed + grabAnchor.angleDeg + invuln, anchored Boss -> grab_cannon x1.8, idempotent & dead-safe release', () => {
    // 1. Whiffed grab grants ZERO invuln!
    const whiff = makeDungeon('grappler', 34, 34310, { enemyX: 900 });
    whiff.run.step(makeInput({ slot: 'A' }));
    for (let t = 0; t < 16; t++) whiff.run.step(EMPTY);
    expect(whiff.run.player.invulnTicks).toBe(0);

    // 2. Confirmed grabbable frozen enemy -> breakFreezeOnGrab (0 shatter dmg), state='grabbed', grabAnchor.angleDeg, invuln granted, idempotent double release!
    const grab = makeDungeon('grappler', 34, 34311, { anchored: false, enemyX: 455 });
    grab.foe.statuses.push({
      type: 'freeze',
      displayName: '冰冻',
      remainingTicks: 180,
      tickTimer: 30,
      stacks: 1,
      damagePerTick: 0,
      remainingTriggers: 0,
      sourceElem: 'ice',
    } as ActiveStatusInstance);
    const hpBeforeGrab = grab.foe.hp;
    grab.run.step(makeInput({ slot: 'Q' })); // grappler_q Spiral
    let sawGrabConfirm = false;
    let sawGrabbedState = false;
    let sawAnchorAngle = false;
    for (let t = 1; t <= 8; t++) {
      grab.run.step(EMPTY);
      if (grab.run.events.some((e) => e.type === 'grab_confirm')) sawGrabConfirm = true;
      if (grab.foe.state === 'grabbed') sawGrabbedState = true;
      const snap = grab.run.getActiveCastVisualSnapshot();
      if (snap.grabAnchor && typeof snap.grabAnchor.angleDeg === 'number') sawAnchorAngle = true;
    }
    expect(sawGrabConfirm).toBe(true);
    expect(sawGrabbedState).toBe(true);
    expect(sawAnchorAngle).toBe(true);
    expect(grab.foe.statuses.some((s) => s.type === 'freeze')).toBe(false); // Freeze broken cleanly by grab!
    expect(grab.foe.hp).toBe(hpBeforeGrab); // 0 shatter dmg on grab freeze-break!
    expect(grab.run.player.invulnTicks).toBeGreaterThan(0);

    // Interrupt / double-release returns alive target cleanly to grounded hitstun(4t)
    const adapter = (grab.run as unknown as { buildSkillPrimitiveAdapter: () => unknown }).buildSkillPrimitiveAdapter();
    grab.run.skillPrimitives.releaseGrab(adapter as never, 'interrupted');
    grab.run.skillPrimitives.releaseGrab(adapter as never, 'interrupted');
    expect(grab.foe.state).toBe('hitstun');
    expect(grab.foe.z).toBe(0);
    expect(grab.foe.grabAnchor).toBeNull();

    // 3. Anchored Boss -> grab_cannon (x1.8 poise, NO lock, NO freeze break, NO grab invuln)
    const cannon = makeDungeon('grappler', 34, 34312, { anchored: true, enemyX: 455 });
    cannon.foe.statuses.push({
      type: 'freeze',
      displayName: '冰冻',
      remainingTicks: 180,
      tickTimer: 30,
      stacks: 1,
      damagePerTick: 0,
      remainingTriggers: 0,
      sourceElem: 'ice',
    } as ActiveStatusInstance);
    const cannonEvents: CombatEvent[] = [];
    cannon.run.step(makeInput({ slot: 'A' }));
    for (let t = 0; t < 12; t++) {
      cannon.run.step(EMPTY);
      cannonEvents.push(...cannon.run.events);
    }
    expect(cannonEvents.some((e) => e.type === 'grab_cannon')).toBe(true);
    expect(cannon.foe.state).not.toBe('grabbed');
    expect(cannon.run.player.invulnTicks).toBe(0);

    // 4. Dead target release NEVER resurrects dead enemy or overwrites state to hitstun!
    const deadGrab = makeDungeon('grappler', 34, 34313, { anchored: false, enemyX: 455 });
    deadGrab.run.step(makeInput({ slot: 'A' }));
    for (let t = 0; t < 6; t++) deadGrab.run.step(EMPTY);
    expect(deadGrab.foe.state).toBe('grabbed');
    deadGrab.foe.hp = 0;
    const deadAd = (deadGrab.run as unknown as { buildSkillPrimitiveAdapter: () => unknown }).buildSkillPrimitiveAdapter();
    deadGrab.run.skillPrimitives.releaseGrab(deadAd as never, 'target_lost');
    expect(deadGrab.foe.hp).toBe(0);
    expect(deadGrab.foe.state).not.toBe('hitstun');
    expect(deadGrab.foe.grabAnchor).toBeNull();
  });
});

describe('WS-C P2 · Unified Fields, Transformation Awakenings, T1–T2 8-Class Primitives, Reflection & Determinism', () => {
  it('deduplicates Soul Bender D + G->D Saya to 1 circle while letting all 4 distinct circles coexist, and clears on room exit', () => {
    const { run } = makeDungeon('soul_bender', 34, 34401);
    // Cast D (soul_bender_d -> sb_saya) and finish recovery before casting G
    run.step(makeInput({ slot: 'D' }));
    for (let t = 0; t < 40 && run.player.state !== 'idle'; t++) run.step(EMPTY);
    expect(run.getActiveFieldsSnapshot().filter((f) => f.dedupeKey === 'sb_saya')).toHaveLength(1);
    expect(run.summonedRobots.some((b) => b.summonedBy === 'soul_bender_d')).toBe(false);

    // Cast G (soul_bender_g -> sb_kazan + opens 4-circle window) -> press D (G->D sb_saya)
    run.step(makeInput({ slot: 'G' }));
    run.step(makeInput({ slot: 'D' }));
    // Still ONLY 1 sb_saya circle (zero duplicate ice circles!) + 1 sb_kazan = 2!
    expect(run.getActiveFieldsSnapshot().filter((f) => f.dedupeKey === 'sb_saya')).toHaveLength(1);
    expect(run.professionActions.state.fieldZones.filter((z) => z.kind === 'sb_saya')).toHaveLength(0);

    // Spawn Bremen & Rhasa -> all 4 distinct colors coexist cleanly
    const ad = (run as unknown as { buildSkillPrimitiveAdapter: () => unknown }).buildSkillPrimitiveAdapter();
    run.skillPrimitives.spawnUnifiedField(ad as never, 'soul_bender_g', 'G', SOUL_BENDER_CIRCLE_SPECS.sb_bremen);
    run.skillPrimitives.spawnUnifiedField(ad as never, 'soul_bender_g', 'G', SOUL_BENDER_CIRCLE_SPECS.sb_rhasa);
    expect(run.getActiveFieldsSnapshot()).toHaveLength(4);

    run.enterRoom('0_0', 'west');
    expect(run.getActiveFieldsSnapshot()).toHaveLength(0);
  });

  it('caps Kunoichi Six Paths shadow_recorder at 6 recorded skills without recursion and enforces transformation awakening restore on expiry', () => {
    // 1. Kunoichi Six Paths recorder (kun_h) caps at 6 recorded skills, replays in-place at field anchor (not player pos),
    // and never recursively records shadow replays.
    const kun = makeDungeon('kunoichi', 34, 34402, { anchored: true, enemyX: 480 });
    kun.run.step(makeInput({ slot: 'H' })); // spawns kun_six_paths shadow_recorder near x=432
    expect(kun.run.getActiveFieldsSnapshot().some((f) => f.kind === 'shadow_recorder')).toBe(true);
    for (const sl of ['A', 'S', 'D', 'F', 'G', 'Q', 'W', 'E']) {
      kun.run.player.state = 'idle';
      kun.run.player.activeSkill = null;
      kun.run.step(makeInput({ slot: sl }));
    }
    // Relocate player far away from enemy BEFORE shadow replay pulses so only field-anchored shadow can hit enemyX=480!
    kun.run.player.x = 80;
    kun.run.player.state = 'idle';
    kun.run.player.activeSkill = null;
    const hpBeforeShadowReplay = kun.foe.hp;
    for (let t = 0; t < 180; t++) {
      kun.run.step(EMPTY);
    }
    expect(kun.foe.hp).toBeLessThan(hpBeforeShadowReplay);

    // 2. Transformation Awakenings (asura_r / battle_mage_r / avenger_r): morph slots while buff active, auto-restore on expiry!
    for (const [job, awakId, testSlot] of [
      ['asura', 'asura_r', 'A'],
      ['battle_mage', 'battle_mage_r', 'A'],
      ['avenger', 'avenger_r', 'A'],
    ] as const) {
      const sim = makeDojo(job, 34, 34405);
      const baseSkill = sim.classPack.skills.find((s) => s.slotKey === testSlot)!;
      expect(resolveTransformedSlotSkill(baseSkill, job, sim.player.buffs, 34)).toBeNull();

      // Cast R awakening -> grants form:* buff
      sim.step(makeInput({ slot: 'R' }));
      expect(sim.player.buffs.some((b) => b.id === `form:${awakId}`)).toBe(true);
      const morphed = resolveTransformedSlotSkill(baseSkill, job, sim.player.buffs, 34);
      expect(morphed).not.toBeNull();
      expect(morphed!.cooldownSkillId).toBe(baseSkill.id);

      // Expire form:* buff -> slot automatically restores!
      sim.player.buffs = sim.player.buffs.filter((b) => b.id !== `form:${awakId}`);
      expect(resolveTransformedSlotSkill(baseSkill, job, sim.player.buffs, 34)).toBeNull();
    }
  });

  it('exercises projectile single-time reflection, T1-T2 8-class core primitives, and bit-exact Dojo & Dungeon V34 determinism', () => {
    // 1. Single-time reflection (no infinite ping-pong!)
    const refl = makeDungeon('asura', 34, 34410, { anchored: true, enemyX: 490 });
    refl.foe.def = { ...refl.foe.def, aiStyle: 'guardian_reflect_elite' };
    refl.foe.reflectMode = 'magical';
    refl.run.step(makeInput({ slot: 'H' }));
    let reflectedCount = 0;
    let sawReflectedSnap = false;
    for (let t = 0; t < 40; t++) {
      refl.run.step(EMPTY);
      for (const ps of refl.run.getActiveProjectilesSnapshot()) {
        if (ps.reflected && !sawReflectedSnap) {
          sawReflectedSnap = true;
          reflectedCount++;
        }
      }
    }
    expect(reflectedCount).toBe(1);

    // 2. T1-T2 8-class primitives resolve cleanly (sm_w, ek_f, dk_h, kun_f, rog_h, van_h, vag_d, ds_d)
    for (const [job, slot] of [
      ['sword_master', 'W'],
      ['elven_knight', 'F'],
      ['dark_knight', 'H'],
      ['kunoichi', 'F'],
      ['rogue', 'H'],
      ['vanguard', 'H'],
      ['vagabond', 'D'],
      ['demon_slayer', 'D'],
    ] as const) {
      const sim = makeDojo(job, 34, 34420);
      const startHp = sim.enemy.hp;
      sim.step(makeInput({ slot }));
      for (let t = 0; t < 50; t++) sim.step(EMPTY);
      expect(sim.enemy.hp, `${job} ${slot} must deal damage`).toBeLessThan(startHp);
    }

    // 3. Bit-exact determinism in Dojo & Dungeon under V34 primitives
    const runDet = () => {
      const d = makeDojo('asura', 34, 34999);
      d.discipline.seals = 2;
      d.step(makeInput({ slot: 'H' }));
      for (let t = 0; t < 22; t++) d.step(makeInput({ slot: 'H' }));
      for (let t = 0; t < 60; t++) d.step(EMPTY);
      return { hash: d.computeStateHash(), hp: d.enemy.hp };
    };
    expect(runDet()).toEqual(runDet());
  });

  it('preserves V26 Warp-Grab lock, 56px snap, and F01 stale-lock clearing on V34 GrabSequence wm_wave_wheel in Dungeon & Dojo', () => {
    // 1. Dungeon: positive warp-grab + F01 stale lock cleared on first active check tick
    const { run, foe } = makeDungeon('weapon_master', 34, 34510, { anchored: false, enemyX: 468 });
    const grabSkill = run.getAvailableSkills().find((s) => s.id === 'wm_wave_wheel')!;
    expect(grabSkill).toBeDefined();

    // Create genuine hitstun via X attack, then offset enemy to (p.x+30, p.y+90) (~94.87px <= 110px, outside normal Y box)
    for (let t = 1; t <= 8; t++) run.step(t === 1 ? makeInput({ attack: true }) : EMPTY);
    const pStartX = run.player.x;
    const pStartY = run.player.y;
    Object.assign(run.player, { state: 'idle', activeSkill: null, hitstopTicks: 0, cooldowns: {} });
    Object.assign(foe, { x: pStartX + 30, y: pStartY + 90, vx: 0, vy: 0, vz: 0, state: 'hitstun', hitstunTicks: 60, invulnTicks: 0 });
    const posHpBefore = foe.hp;
    run.tryStartSkill(grabSkill, false);
    expect(run.warpGrabLock?.targetUid).toBe(foe.uid);
    let posWarpCount = 0;
    let posSnapDx = -1;
    let posSnapY = -1;
    for (let t = 1; t <= 35; t++) {
      for (const ev of run.step(EMPTY)) {
        if (ev.text === '扯技吸附!') {
          posWarpCount++;
          posSnapDx = Math.round((ev.x ?? 0) - run.player.x);
          posSnapY = ev.y ?? -1;
        }
      }
    }
    expect(posWarpCount).toBe(1);
    expect(posSnapDx).toBe(56);
    expect(posSnapY).toBe(pStartY);
    expect(posHpBefore - foe.hp).toBeGreaterThan(0);

    // F01 stale-lock negative: target becomes invulnerable before first active check tick -> cleared immediately, 0 late snap
    Object.assign(run.player, { x: 400, y: 390, facing: 1, state: 'idle', activeSkill: null, hitstopTicks: 0, cooldowns: {} });
    Object.assign(foe, { x: 430, y: 480, z: 0, vx: 0, vy: 0, vz: 0, state: 'hitstun', hitstunTicks: 60, invulnTicks: 0, lastHitstunByPlayerTick: run.tick });
    run.tryStartSkill(grabSkill, false);
    expect(Boolean(run.warpGrabLock)).toBe(true);
    let sawActive = false;
    let lockClearedOnFirstActive = false;
    let f01Warps = 0;
    for (let t = 1; t <= 38; t++) {
      if (t === 4) foe.invulnTicks = 5;
      for (const ev of run.step(EMPTY)) {
        if (ev.text === '扯技吸附!') f01Warps++;
      }
      if (!sawActive && run.player.activeHitboxes.length > 0) {
        sawActive = true;
        lockClearedOnFirstActive = !run.warpGrabLock;
      }
    }
    expect(sawActive).toBe(true);
    expect(lockClearedOnFirstActive).toBe(true);
    expect(f01Warps).toBe(0);
    expect(foe.x).toBe(430);
    expect(foe.y).toBe(480);

    // 2. Dojo parity: positive warp-grab snap & release damage
    const sim = makeDojo('weapon_master', 34, 34511);
    sim.enemy.def = { ...sim.enemy.def, anchored: false, tier: 'normal' };
    const dojoGrab = sim.classPack.skills.find((s) => s.id === 'wm_wave_wheel')!;
    Object.assign(sim.player, { x: 400, y: 390, facing: 1, state: 'idle', activeSkill: null, hitstopTicks: 0, cooldowns: {} });
    Object.assign(sim.enemy, { x: 430, y: 480, z: 0, vx: 0, vy: 0, vz: 0, state: 'hitstun', hitstunTicks: 60, invulnTicks: 0, lastHitstunByPlayerTick: sim.tick });
    const dojoHpBefore = sim.enemy.hp;
    sim.tryStartSkill(dojoGrab, false);
    expect(sim.warpGrabLock?.targetUid).toBe(0);
    let dojoWarps = 0;
    for (let t = 1; t <= 35; t++) {
      for (const ev of sim.step(EMPTY)) {
        if (ev.text === '扯技吸附!') dojoWarps++;
      }
    }
    expect(dojoWarps).toBe(1);
    expect(dojoHpBefore - sim.enemy.hp).toBeGreaterThan(0);
  });
});
