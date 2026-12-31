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
  runFixedStepReplayAtRefreshRate,
  type RawInputState,
  type WeaponRules,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();
const SEED = 80523;

describe('B3.1 · Input Isolation, Mirrored Facing, Zero-Drift Control & Multi-Hz Determinism (v26 vs v27)', () => {
  it('maintains zero drift between v26 and v27 when no new exclusive inputs are triggered (Weapon Master G)', () => {
    const runProbe = (rules: WeaponRules) => {
      const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
      profile.level = 85;
      profile.awakeningTier = 3;
      profile.materials.colorlessCubes = 999;
      const r = new DungeonRunEngine({
        coreData,
        m1Data,
        profile,
        weaponRules: rules,
        difficulty: 'normal',
        dungeon: m1Data.dungeonById.lorien_1,
        seed: SEED,
      });
      r.enemies.splice(1);
      Object.assign(r.player, { x: 600, y: 390, facing: 1, mp: 100000, maxMp: 100000 });
      Object.assign(r.enemies[0]!, { x: 668, y: 390, facing: -1, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
      r.enemies[0]!.def = { ...r.enemies[0]!.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
      let firstHit = 0;
      let free = 0;
      for (let t = 1; t <= 80; t++) {
        const raw = t === 1 ? { ...EMPTY, quickSlots: { G: true } } : EMPTY;
        for (const ev of r.step(decodeInputMask(encodeInputMask(raw)))) {
          if (ev.contact && !ev.secondary && !firstHit) firstHit = t;
        }
        if (t > 1 && !free && r.player.state === 'idle' && !r.player.activeSkill) free = t;
      }
      return {
        firstHit,
        free,
        damage: r.totalDamageDealt,
        combatRng: r.rng.snapshot().combat,
        cd: r.player.cooldowns['wm_draw_sword'],
      };
    };

    expect(runProbe(27)).toEqual(runProbe(26));
  });

  it('executes Flowing Stance Thrust identically in both right-facing and left-facing orientations via masked input tape', () => {
    const runFacing = (facing: 1 | -1) => {
      const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
      profile.level = 85;
      profile.awakeningTier = 3;
      const r = new DungeonRunEngine({
        coreData,
        m1Data,
        profile,
        weaponRules: 27,
        difficulty: 'normal',
        dungeon: m1Data.dungeonById.lorien_1,
        seed: SEED,
      });
      r.enemies.splice(1);
      Object.assign(r.player, { x: 640, y: 390, facing, mp: 100000, maxMp: 100000 });
      Object.assign(r.enemies[0]!, { x: 640 + facing * 64, y: 390, facing: (facing === 1 ? -1 : 1), hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
      r.enemies[0]!.def = { ...r.enemies[0]!.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
      r.step(decodeInputMask(encodeInputMask({ ...EMPTY, quickSlots: { A: true } })));
      for (let t = 0; t < 20 && r.professionActions.state.wmFlowEntryUntil < r.tick; t++) {
        r.step(EMPTY);
      }
      while (r.player.hitstopTicks > 0) r.step(EMPTY);
      r.step(decodeInputMask(encodeInputMask({ ...EMPTY, jump: true })));
      const forwardInput: RawInputState = facing === 1
        ? { ...EMPTY, right: true, attack: true }
        : { ...EMPTY, left: true, attack: true };
      r.step(decodeInputMask(encodeInputMask(forwardInput)));
      for (let t = 0; t < 8; t++) r.step(EMPTY);
      return {
        action: r.professionActions.state.lastTriggeredAction,
        movedForward: (r.player.x - 640) * facing > 50,
        damage: r.totalDamageDealt,
      };
    };

    const rightRes = runFacing(1);
    const leftRes = runFacing(-1);
    expect(rightRes.action).toBe('wm_flowing_thrust');
    expect(leftRes.action).toBe('wm_flowing_thrust');
    expect(rightRes.movedForward).toBe(true);
    expect(leftRes.movedForward).toBe(true);
    expect(leftRes.damage).toBe(rightRes.damage);
  });

  it('produces bit-exact identical v27 simulation hashes across 30/60/120/144 Hz refresh rates', () => {
    const scripted = [
      { tick: 1, input: { ...EMPTY, quickSlots: { A: true } } },
      { tick: 8, input: { ...EMPTY, jump: true } },
      { tick: 10, input: { ...EMPTY, right: true, attack: true } },
    ];
    const runAtHz = (hz: 30 | 60 | 120 | 144) => {
      const sim = new CombatSimulation(coreData, SEED, 27);
      sim.switchClass('weapon_master');
      sim.aiAttackEnabled = false;
      Object.assign(sim.player, { x: 600, y: 390, facing: 1 });
      Object.assign(sim.enemy, { x: 668, y: 390, facing: -1 });
      const map = new Map(scripted.map((s) => [s.tick, decodeInputMask(encodeInputMask(s.input))]));
      const frameDt = 1 / hz;
      let acc = 0;
      while (sim.tick < 60) {
        acc += frameDt;
        while (acc >= 1 / 60 - 1e-9 && sim.tick < 60) {
          sim.step(map.get(sim.tick + 1) ?? EMPTY);
          acc -= 1 / 60;
        }
      }
      return { hash: sim.computeStateHash(), dmg: sim.dpsMetrics.totalDamage, action: sim.professionActions.state.lastTriggeredAction };
    };

    const r30 = runAtHz(30);
    const r60 = runAtHz(60);
    const r120 = runAtHz(120);
    const r144 = runAtHz(144);
    expect(r30).toEqual(r60);
    expect(r120).toEqual(r60);
    expect(r144).toEqual(r60);
    expect(r60.action).toBe('wm_flowing_thrust');

    // Legacy v26 helper remains deterministic too!
    const legacy60 = runFixedStepReplayAtRefreshRate(coreData, SEED, [{ tick: 1, input: { ...EMPTY, attack: true } }], 40, 60);
    const legacy144 = runFixedStepReplayAtRefreshRate(coreData, SEED, [{ tick: 1, input: { ...EMPTY, attack: true } }], 40, 144);
    expect(legacy144).toEqual(legacy60);
  });
});
