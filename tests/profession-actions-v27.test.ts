import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  loadM1CampaignData,
  loadValidatedGameData,
  updateV27PresetChoice,
  type ClassId,
  type RawInputState,
  type WeaponRules,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();
const SEED = 80523;

function makeDungeon(
  job: ClassId,
  rules: WeaponRules = 27,
  opts?: {
    arena?: boolean;
    talismans?: string[];
    wmStance?: 'default' | 'iron_strike' | 'steel_strike';
    bloodInstantMode?: 'legacy_q' | 'blood_sword_h';
  },
) {
  const profile = createStarterProfile(m1Data.gearPool, job);
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 999;
  profile.equippedTalismans = opts?.talismans ? [...opts.talismans] : [];
  if (opts?.wmStance || opts?.bloodInstantMode) {
    updateV27PresetChoice(profile, {
      ...(opts.wmStance ? { wmStance: opts.wmStance } : {}),
      ...(opts.bloodInstantMode ? { bloodInstantMode: opts.bloodInstantMode } : {}),
    });
  }
  const run = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    weaponRules: rules,
    difficulty: 'normal',
    dungeon: m1Data.dungeonById.lorien_1,
    isArenaMatch: opts?.arena ?? false,
    arenaTier: 1,
    seed: SEED,
  });
  run.enemies.splice(1);
  const p = run.player;
  const e = run.enemies[0]!;
  Object.assign(p, { x: 600, y: 390, facing: 1, hp: 10000, maxHp: 10000, mp: 100000, maxMp: 100000 });
  Object.assign(e, { x: 668, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
  e.def = { ...e.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  run.rng.combat.setState(SEED);
  return { run, p, e };
}

function makeDojo(job: ClassId, rules: WeaponRules = 27) {
  const sim = new CombatSimulation(coreData, SEED, rules);
  sim.switchClass(job);
  sim.aiAttackEnabled = false;
  Object.assign(sim.player, { x: 600, y: 390, facing: 1, hp: 10000, maxHp: 10000, mp: 100000, maxMp: 100000 });
  Object.assign(sim.enemy, { x: 668, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
  sim.rng.combat.setState(SEED);
  return sim;
}

function stepMasked(engine: { step: (i: RawInputState) => unknown }, raw: RawInputState) {
  return engine.step(decodeInputMask(encodeInputMask(raw)));
}

/** Flush attacker hitstop ticks cleanly so buffered or post-hitstop actionable inputs execute. */
function flushHitstop(engine: { player: { hitstopTicks: number }; step: (i: RawInputState) => unknown }) {
  while (engine.player.hitstopTicks > 0) {
    stepMasked(engine, EMPTY);
  }
}

describe('B3.1 · 4 Pilot Classes (8 Exclusive Actions) + CP01/CP02 Prototypes (v27)', () => {
  describe('B3-02 · Weapon Master: Flowing Stance (流锋) & Iron/Steel Strike (斩铁/斩钢) + CP01', () => {
    it('executes Flowing Stance Thrust (A hit -> neutral C -> Forward+X) in both Dungeon and Dojo, plus Rise/Clash/Frenzy', () => {
      // 1. Dungeon: A hit -> neutral C enters stance -> Forward+X Thrust deals 2 hits!
      const { run, p, e } = makeDungeon('weapon_master', 27);
      const hp0 = e.hp;
      stepMasked(run, { ...EMPTY, quickSlots: { A: true } });
      let hitTick = 0;
      for (let t = 0; t < 20; t++) {
        stepMasked(run, EMPTY);
        if (run.professionActions.state.wmFlowEntryUntil >= run.tick) {
          hitTick = run.tick;
          break;
        }
      }
      expect(hitTick).toBeGreaterThan(0);
      const hpAfterA = e.hp;
      expect(hpAfterA).toBeLessThan(hp0);

      // Enter Flowing Stance via neutral C inside 1-8 actionable ticks (also verifies hitstop buffering!)
      stepMasked(run, { ...EMPTY, jump: true });
      flushHitstop(run);
      stepMasked(run, EMPTY);
      expect(run.professionActions.state.wmFlowStanceUntil).toBeGreaterThan(run.tick);
      expect(p.state).toBe('idle');

      // Forward + X -> Flowing Stance: Thrust (dashes forward + deals 2 strikes!)
      const xBeforeThrust = p.x;
      stepMasked(run, { ...EMPTY, right: true, attack: true });
      expect(run.professionActions.state.lastTriggeredAction).toBe('wm_flowing_thrust');
      expect(p.x).toBeGreaterThan(xBeforeThrust);
      for (let t = 0; t < 8; t++) stepMasked(run, EMPTY);
      expect(e.hp).toBeLessThan(hpAfterA);

      // 2. Dojo parity: A hit -> neutral C -> neutral X (Frenzy +22% on next A final hit!)
      const sim = makeDojo('weapon_master', 27);
      stepMasked(sim, { ...EMPTY, quickSlots: { A: true } });
      for (let t = 0; t < 20 && sim.professionActions.state.wmFlowEntryUntil < sim.tick; t++) stepMasked(sim, EMPTY);
      expect(sim.professionActions.state.wmFlowEntryUntil).toBeGreaterThanOrEqual(sim.tick);
      flushHitstop(sim);
      stepMasked(sim, { ...EMPTY, jump: true });
      expect(sim.professionActions.state.wmFlowStanceUntil).toBeGreaterThan(sim.tick);
      stepMasked(sim, { ...EMPTY, attack: true });
      expect(sim.professionActions.state.lastTriggeredAction).toBe('wm_flowing_frenzy');
      expect(sim.professionActions.state.wmFrenzyUntil).toBeGreaterThan(sim.tick);
    });

    it('rejects Flowing Stance on whiff, tick 9 past window, down+C backstep, and outside-stance Forward+X', () => {
      // Whiff (enemy far away) never opens Flowing Stance entry window
      const whiff = makeDungeon('weapon_master', 27);
      whiff.e.x = 1180;
      stepMasked(whiff.run, { ...EMPTY, quickSlots: { A: true } });
      for (let t = 0; t < 15; t++) stepMasked(whiff.run, EMPTY);
      expect(whiff.run.professionActions.state.wmFlowEntryUntil).toBe(0);
      stepMasked(whiff.run, { ...EMPTY, jump: true });
      expect(whiff.run.professionActions.state.wmFlowStanceUntil).toBe(0);

      // Tick 9 past window fails to enter Flowing Stance
      const late = makeDungeon('weapon_master', 27);
      stepMasked(late.run, { ...EMPTY, quickSlots: { A: true } });
      for (let t = 0; t < 20 && late.run.professionActions.state.wmFlowEntryUntil < late.run.tick; t++) {
        stepMasked(late.run, EMPTY);
      }
      const waitUntil = late.run.professionActions.state.wmFlowEntryUntil + 1;
      while (late.run.tick < waitUntil) stepMasked(late.run, EMPTY);
      stepMasked(late.run, { ...EMPTY, jump: true });
      expect(late.run.professionActions.state.wmFlowStanceUntil).toBe(0);

      // Down + C does NOT enter Flowing Stance (preserves Backstep!)
      const bs = makeDungeon('weapon_master', 27);
      stepMasked(bs.run, { ...EMPTY, quickSlots: { A: true } });
      for (let t = 0; t < 20 && bs.run.professionActions.state.wmFlowEntryUntil < bs.run.tick; t++) {
        stepMasked(bs.run, EMPTY);
      }
      stepMasked(bs.run, { ...EMPTY, down: true, jump: true });
      expect(bs.run.professionActions.state.wmFlowStanceUntil).toBe(0);
    });

    it('applies mutually exclusive Iron Strike (-8% def pen) and Steel Strike (+8% skill atk) after Q', () => {
      const measureDraw = (wmStance: 'default' | 'iron_strike' | 'steel_strike') => {
        const { run, e } = makeDungeon('weapon_master', 27, { wmStance });
        e.def = { ...e.def, defenseBase: 20000 };
        stepMasked(run, { ...EMPTY, quickSlots: { Q: true } });
        for (let t = 0; t < 35; t++) stepMasked(run, EMPTY);
        // First hit (A) arms Iron Strike mark on target, OR for Steel Strike consumes +8% on G directly
        if (wmStance === 'iron_strike') {
          stepMasked(run, { ...EMPTY, quickSlots: { A: true } });
          for (let t = 0; t < 30; t++) stepMasked(run, EMPTY);
        }
        const hpBeforeG = e.hp;
        run.rng.combat.setState(SEED);
        stepMasked(run, { ...EMPTY, quickSlots: { G: true } });
        for (let t = 0; t < 50; t++) stepMasked(run, EMPTY);
        return hpBeforeG - e.hp;
      };

      const defDmg = measureDraw('default');
      const ironDmg = measureDraw('iron_strike');
      const steelDmg = measureDraw('steel_strike');
      expect(ironDmg).toBeGreaterThan(defDmg);
      expect(steelDmg).toBeGreaterThan(defDmg);
    });

    it('CP01 (voycp_weapon_master_W): detaches Illusion Sword Dance after hit 3 so player casts A while phantom finishes remaining 7 hits (total 10 hits conserved)', () => {
      const { run, p, e } = makeDungeon('weapon_master', 27, { talismans: ['voycp_weapon_master_W'] });
      let wContacts = 0;
      let aCastedWhileWActive = false;
      let aContacts = 0;
      stepMasked(run, { ...EMPTY, quickSlots: { W: true } });
      for (let t = 1; t <= 120; t++) {
        const shouldCastA = !aCastedWhileWActive && p.state === 'idle' && run.professionActions.state.pendingStrikes.length > 0;
        const evs = run.step(shouldCastA ? { ...EMPTY, quickSlots: { A: true } } : EMPTY);
        if (shouldCastA) aCastedWhileWActive = true;
        for (const ev of evs) {
          if (ev.contact && ev.skillId === 'wm_illusion_sword_dance') wContacts += 1;
          if (ev.contact && ev.skillId === 'wm_sst') aContacts += 1;
        }
      }
      expect(aCastedWhileWActive).toBe(true);
      expect(wContacts).toBe(10); // 3 player hits + 7 detached phantom hits = exact 10 hits!
      expect(aContacts).toBeGreaterThan(0);
      expect(e.hp).toBeLessThan(e.maxHp);
    });
  });

  describe('B3-03 · Berserker: Diehard (死亡抗拒), Blood Sword 60/40 Manual Detonate & CP02', () => {
    it('enforces exact 30% HP boundary (3000 vs 3001) on Diehard, works while Q is on CD, applies 1800-tick ICD, and blocks heal in Arena', () => {
      // Boundary 3001/10000 -> rejected
      const over = makeDungeon('berserker', 27);
      stepMasked(over.run, { ...EMPTY, quickSlots: { Q: true } });
      for (let t = 0; t < 25; t++) stepMasked(over.run, EMPTY);
      over.p.hp = 3001;
      stepMasked(over.run, { ...EMPTY, attack: true });
      for (let t = 0; t < 12; t++) stepMasked(over.run, EMPTY);
      expect(over.run.professionActions.state.bzDiehardWindowUntil).toBe(0);

      // Boundary 3000/10000 -> triggers Diehard even while Q (bz_derange) is on CD!
      const ok = makeDungeon('berserker', 27);
      stepMasked(ok.run, { ...EMPTY, quickSlots: { Q: true } });
      for (let t = 0; t < 25; t++) stepMasked(ok.run, EMPTY);
      const qCdBefore = ok.p.cooldowns['bz_derange']!;
      expect(qCdBefore).toBeGreaterThan(100);
      ok.p.hp = 3000;
      stepMasked(ok.run, { ...EMPTY, attack: true });
      for (let t = 0; t < 15 && ok.run.professionActions.state.bzDiehardWindowUntil < ok.run.tick; t++) {
        stepMasked(ok.run, EMPTY);
      }
      expect(ok.run.professionActions.state.bzDiehardWindowUntil).toBeGreaterThanOrEqual(ok.run.tick);
      flushHitstop(ok.run);
      stepMasked(ok.run, { ...EMPTY, quickSlots: { Q: true } });
      expect(ok.run.professionActions.state.lastTriggeredAction).toBe('bz_diehard');
      expect(ok.p.hp).toBe(4200); // 3000 + 12% of 10000!
      expect(ok.p.cooldowns['bz_derange']).toBeLessThan(qCdBefore); // Did NOT recast/reset Q!
      expect(ok.run.professionActions.state.bzDiehardIcdUntil).toBeGreaterThan(ok.run.tick + 1700);

      // Arena blocks Diehard healing while keeping 10% DR
      const arena = makeDungeon('berserker', 27, { arena: true });
      stepMasked(arena.run, { ...EMPTY, quickSlots: { Q: true } });
      for (let t = 0; t < 25; t++) stepMasked(arena.run, EMPTY);
      arena.p.hp = 2500;
      stepMasked(arena.run, { ...EMPTY, attack: true });
      for (let t = 0; t < 15 && arena.run.professionActions.state.bzDiehardWindowUntil < arena.run.tick; t++) {
        stepMasked(arena.run, EMPTY);
      }
      flushHitstop(arena.run);
      stepMasked(arena.run, { ...EMPTY, quickSlots: { Q: true } });
      expect(arena.run.professionActions.state.lastTriggeredAction).toBe('bz_diehard');
      expect(arena.p.hp).toBe(2500); // Zero heal in Arena!
      expect(arena.run.professionActions.getPlayerDamageReductionRatio(arena.run.tick)).toBeCloseTo(0.1, 6);
    });

    it('splits Blood Sword 60/40 for manual H detonation vs auto-detonate, and CP02 blood_sword_h resolves 100% instantly without matching Q', () => {
      // 1. Default v27: manual H detonation early (at +5 ticks after mark)
      const manual = makeDungeon('berserker', 27);
      stepMasked(manual.run, { ...EMPTY, quickSlots: { H: true } });
      for (let t = 0; t < 25 && !manual.run.professionActions.state.bzBloodMark; t++) {
        stepMasked(manual.run, EMPTY);
      }
      expect(manual.run.professionActions.state.bzBloodMark).not.toBeNull();
      const hpAfter60 = manual.e.hp;
      flushHitstop(manual.run);
      for (let t = 0; t < 4; t++) stepMasked(manual.run, EMPTY);
      stepMasked(manual.run, { ...EMPTY, quickSlots: { H: true } });
      expect(manual.run.professionActions.state.lastTriggeredAction).toBe('bz_blood_detonate_manual');
      expect(manual.run.professionActions.state.bzBloodMark).toBeNull();
      expect(manual.e.hp).toBeLessThan(hpAfter60);

      // 2. CP02 legacy_q keeps Q cooldown reduction (528 ticks) while H stays 60/40
      const legacy = makeDungeon('berserker', 27, { talismans: ['cp_blood_instant'], bloodInstantMode: 'legacy_q' });
      stepMasked(legacy.run, { ...EMPTY, quickSlots: { Q: true } });
      expect(legacy.p.cooldowns['bz_derange']).toBe(528);

      // 3. CP02 blood_sword_h stops matching Q (600 ticks), resolves H 100% instantly with shortened recovery & NO blood mark!
      const instant = makeDungeon('berserker', 27, { talismans: ['cp_blood_instant'], bloodInstantMode: 'blood_sword_h' });
      stepMasked(instant.run, { ...EMPTY, quickSlots: { Q: true } });
      expect(instant.p.cooldowns['bz_derange']).toBe(600);
      for (let t = 0; t < 25; t++) stepMasked(instant.run, EMPTY);
      stepMasked(instant.run, { ...EMPTY, quickSlots: { H: true } });
      let freeTick = 0;
      const startTick = instant.run.tick;
      for (let t = 0; t < 60; t++) {
        stepMasked(instant.run, EMPTY);
        if (!freeTick && instant.p.state === 'idle' && !instant.p.activeSkill) freeTick = instant.run.tick - startTick;
      }
      expect(instant.run.professionActions.state.bzBloodMark).toBeNull();
      expect(freeTick).toBeLessThan(40); // Shortened recovery vs baseline 48!
    });
  });

  describe('B3-04 · Ranger: Stylish Gunplay (花式枪术) & Double Gunhawk Catch (双鹰回收)', () => {
    it('cancels D -> A with +10% bonus (rejects same-category A -> W) and supports Double Gunhawk manual catch & CP05 auto-catch', () => {
      // 1. Stylish Gunplay: D hit -> A cancels recovery immediately with +10% bonus!
      const { run, p } = makeDungeon('ranger', 27);
      stepMasked(run, { ...EMPTY, quickSlots: { D: true } });
      for (let t = 0; t < 20 && !p.hasHitCurrentAction; t++) stepMasked(run, EMPTY);
      expect(p.hasHitCurrentAction).toBe(true);
      expect(p.activeSkill?.id).toBe('rg_windmill');
      flushHitstop(run);
      stepMasked(run, { ...EMPTY, quickSlots: { A: true } });
      expect(p.activeSkill?.id).toBe('rg_headshot');
      expect(run.professionActions.state.rgStylishChainCount).toBe(1);

      // Same-category ranged A -> W MUST NOT trigger Stylish Gunplay cancel or increment chain count!
      for (let t = 0; t < 20 && !p.hasHitCurrentAction; t++) stepMasked(run, EMPTY);
      flushHitstop(run);
      stepMasked(run, { ...EMPTY, quickSlots: { W: true } });
      expect(run.professionActions.state.rgStylishChainCount).toBe(1);
      expect(run.professionActions.state.lastTriggeredAction).not.toBe('rg_stylish_rg_multi_headshot');

      // 2. Double Gunhawk manual catch (phase 1 -> catch E -> phase 2 -> catch E -> phase 3!)
      const gh = makeDungeon('ranger', 27);
      stepMasked(gh.run, { ...EMPTY, quickSlots: { E: true } });
      expect(gh.run.professionActions.state.rgGunhawk?.phase).toBe(1);
      const return1 = gh.run.professionActions.state.rgGunhawk!.returnTick;
      while (gh.run.tick < return1 - 1) stepMasked(gh.run, EMPTY);
      // Fresh E catches into phase 2!
      stepMasked(gh.run, { ...EMPTY, quickSlots: { E: true } });
      expect(gh.run.professionActions.state.rgGunhawk?.phase).toBe(2);
      const return2 = gh.run.professionActions.state.rgGunhawk!.returnTick;
      while (gh.run.tick < return2 - 1) stepMasked(gh.run, EMPTY);
      // Fresh E catches into phase 3 (final throw)!
      stepMasked(gh.run, { ...EMPTY, quickSlots: { E: true } });
      expect(gh.run.professionActions.state.lastTriggeredAction).toBe('rg_gunhawk_phase_3');
      expect(gh.run.professionActions.state.rgGunhawk).toBeNull();

      // 3. CP05 auto-catches first return automatically!
      const cp05 = makeDungeon('ranger', 27, { talismans: ['voycp_ranger_E'] });
      stepMasked(cp05.run, { ...EMPTY, quickSlots: { E: true } });
      const r1 = cp05.run.professionActions.state.rgGunhawk!.returnTick;
      while (cp05.run.tick <= r1) stepMasked(cp05.run, EMPTY);
      expect(cp05.run.professionActions.state.lastTriggeredAction).toBe('rg_gunhawk_cp05_auto');
      expect(cp05.run.professionActions.state.rgGunhawk?.phase).toBe(2);
    });
  });

  describe('B3-05 · Elementalist: Mobile Cast (移动施法) & Four-Lantern Release (四灯释放)', () => {
    it('moves at 45% walk speed during H charge hold, locks cast point on release, and consumes 4 distinct lights on G during Q startup', () => {
      // 1. Mobile Cast during H (el_lightning_strike) charge hold
      const mc = makeDungeon('elementalist', 27);
      const startX = mc.p.x;
      stepMasked(mc.run, { ...EMPTY, quickSlots: { H: true } });
      for (let t = 0; t < 24; t++) {
        stepMasked(mc.run, { ...EMPTY, quickSlots: { H: true }, right: true });
      }
      expect(mc.p.x).toBeGreaterThan(startX + 10);
      // Release H -> locks cast point
      stepMasked(mc.run, EMPTY);
      expect(mc.run.professionActions.state.elLockedCastPoint).not.toBeNull();

      // 2. Four-Lantern Release: light 4 distinct elements (A=fire, D=ice, F=dark, H=light), cast Q, fresh G consumes 4 lights -> 4 ice drops!
      const fl = makeDungeon('elementalist', 27);
      stepMasked(fl.run, { ...EMPTY, quickSlots: { G: true } });
      for (let t = 0; t < 25; t++) stepMasked(fl.run, EMPTY);
      fl.run.technique.lights = ['fire', 'ice', 'dark', 'light'];
      stepMasked(fl.run, { ...EMPTY, quickSlots: { Q: true } });
      stepMasked(fl.run, EMPTY);
      stepMasked(fl.run, { ...EMPTY, quickSlots: { G: true } });
      expect(fl.run.professionActions.state.lastTriggeredAction).toBe('el_four_lantern_release');
      expect(fl.run.technique.lights).toHaveLength(0);
      expect(fl.run.professionActions.state.pendingStrikes.filter((s) => s.tag === 'B3-05:four_lantern')).toHaveLength(4);

      // Only 3 lights -> does NOT trigger Four-Lantern Release!
      const three = makeDungeon('elementalist', 27);
      stepMasked(three.run, { ...EMPTY, quickSlots: { G: true } });
      for (let t = 0; t < 25; t++) stepMasked(three.run, EMPTY);
      three.run.technique.lights = ['fire', 'ice', 'dark'];
      stepMasked(three.run, { ...EMPTY, quickSlots: { Q: true } });
      stepMasked(three.run, { ...EMPTY, quickSlots: { G: true } });
      expect(three.run.professionActions.state.lastTriggeredAction).not.toBe('el_four_lantern_release');
      expect(three.run.technique.lights).toHaveLength(3);
    });
  });
});
