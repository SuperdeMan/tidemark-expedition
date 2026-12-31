import { describe, expect, it, vi } from 'vitest';
import { Graphics } from 'pixi.js';
import {
  CombatSimulation,
  DEFAULT_PLAY_OPTIONS,
  DualSlotSaveManager,
  MemoryStorageAdapter,
  createDefaultAccountState,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  type V35ClassMechanicSnapshot,
} from '@core/index';
import { drawProtectionAndReboundIndicators } from '@render/basicPoseFallback';
import {
  buildBossBuildupItems,
  buildV35ClassHudModel,
  computeDuelProtectionRatios,
  formatTicksSeconds,
  toggleLockedManualSkill,
} from '@ui/V35ClassHud';

const BASE_MECHANIC: V35ClassMechanicSnapshot = {
  leapRemainingTicks: 0,
  leapCooldownTicks: 0,
  monkStance: 'none',
  monkStanceTicks: 0,
  worldToyCount: 3,
  worldToyCooldownTicks: 0,
  cleanseImmunityTicks: 0,
};

describe('V35 Wave D1 · HUD View-Models, Quick Rebound CD, LocalDuel Protection & Manual Locks', () => {
  it('draws Quick Rebound cooldown arc when CD > 0 and computes exact HUD CD / invuln readouts', () => {
    const arcSpy = vi.spyOn(Graphics.prototype, 'arc');
    const gfx = new Graphics();

    // Active CD (no invuln) draws the cool slate-blue foot cooldown arc
    drawProtectionAndReboundIndicators(
      gfx,
      {
        airbornePct: 0,
        standingPct: 0,
        downedPct: 0,
        quickReboundCdTicks: 252,
        quickReboundMaxCdTicks: 360,
        quickReboundInvulnRemainingTicks: 0,
      },
      300,
      410,
      0,
      false,
    );
    expect(arcSpy).toHaveBeenCalledTimes(1);

    const cdModel = buildV35ClassHudModel({
      jobId: 'weapon_master',
      mechanic: BASE_MECHANIC,
      protection: {
        airbornePct: 0,
        standingPct: 0,
        downedPct: 0,
        quickReboundCdTicks: 252,
        quickReboundMaxCdTicks: 360,
        quickReboundInvulnRemainingTicks: 0,
      },
    });
    expect(cdModel.quickReboundCdSec).toBe('4.2s');
    expect(cdModel.quickReboundInvulnSec).toBeNull();
    expect(cdModel.hasVisibleContent).toBe(true);

    // During invuln window, invuln readout takes precedence over CD pill
    const invulnModel = buildV35ClassHudModel({
      jobId: 'weapon_master',
      mechanic: BASE_MECHANIC,
      protection: {
        airbornePct: 0,
        standingPct: 0,
        downedPct: 0,
        quickReboundCdTicks: 300,
        quickReboundMaxCdTicks: 360,
        quickReboundInvulnRemainingTicks: 72,
        quickReboundInvulnMaxTicks: 90,
      },
    });
    expect(invulnModel.quickReboundInvulnSec).toBe('1.2s');
    expect(invulnModel.quickReboundCdSec).toBeNull();

    gfx.destroy();
    arcSpy.mockRestore();
  });

  it('builds Boss status buildup items with distinct colors and filters out zero entries', () => {
    const items = buildBossBuildupItems([
      { status: 'freeze', value: 65, threshold: 100 },
      { status: 'stun', value: 40, threshold: 100 },
      { status: 'petrify', value: 0, threshold: 100 },
      { status: 'sleep', value: 90, threshold: 100 },
    ]);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ status: 'freeze', label: '冰冻', pct: 65, color: '#5ccdff' });
    expect(items[1]).toMatchObject({ status: 'stun', label: '眩晕', pct: 40, color: '#ffe44d' });
    expect(items[2]).toMatchObject({ status: 'sleep', label: '睡眠', pct: 90, color: '#b794ff' });
  });

  it('builds all 8 specialized class mechanic widgets plus Leap and World Toy states', () => {
    // 1. Elven Knight 1C-6C sliding green-zone rhythm gauge
    const ek = buildV35ClassHudModel({
      jobId: 'elven_knight',
      mechanic: {
        ...BASE_MECHANIC,
        elvenChainStep: 4,
        elvenChainWindowTicks: 42,
        elvenChainCursor: 0.55,
        elvenChainSweetMin: 0.44,
        elvenChainSweetMax: 0.66,
      },
    });
    expect(ek.classWidget).toEqual({
      kind: 'elven_chain',
      step: 4,
      bonusPct: 60,
      windowTicks: 42,
      cursor: 0.55,
      sweetMin: 0.44,
      sweetMax: 0.66,
      inSweetSpot: true,
    });

    // 2. Dark Knight 6-stage combo bar
    const dk = buildV35ClassHudModel({
      jobId: 'dark_knight',
      mechanic: {
        ...BASE_MECHANIC,
        darkKnightStage: 5,
        darkKnightStageMult: 1.8,
        darkKnightWindowTicks: 45,
      },
    });
    expect(dk.classWidget).toEqual({
      kind: 'dark_knight',
      stage: 5,
      multPct: 180,
      windowTicks: 45,
      windowPct: 60,
    });

    // 3. Rogue 5 combo stars + Hit End prompt
    const rog = buildV35ClassHudModel({
      jobId: 'rogue',
      mechanic: { ...BASE_MECHANIC, rogueComboStars: 5, rogueHitEndReady: true },
    });
    expect(rog.classWidget).toEqual({ kind: 'rogue', stars: 5, hitEndReady: true });

    // 4. Sword Master 4-element emblem + 5 cancel pips
    const sm = buildV35ClassHudModel({
      jobId: 'sword_master',
      mechanic: {
        ...BASE_MECHANIC,
        swordMasterElement: 'fire',
        swordMasterCancelCharges: 3,
        swordMasterCancelMax: 5,
      },
    });
    expect(sm.classWidget).toMatchObject({
      kind: 'sword_master',
      element: 'fire',
      elementLabel: '火剑',
      charges: 3,
      maxCharges: 5,
    });

    // 5. Vanguard impact charges
    const van = buildV35ClassHudModel({
      jobId: 'vanguard',
      mechanic: { ...BASE_MECHANIC, vanguardImpactCharges: 2, vanguardImpactMax: 3 },
    });
    expect(van.classWidget).toEqual({ kind: 'vanguard', charges: 2, maxCharges: 3 });

    // 6. Vagabond Qi stacks
    const vag = buildV35ClassHudModel({
      jobId: 'vagabond',
      mechanic: { ...BASE_MECHANIC, vagabondQiStacks: 4 },
    });
    expect(vag.classWidget).toEqual({ kind: 'vagabond', stacks: 4 });

    // 7. Kunoichi seal charge + six paths counter
    const kun = buildV35ClassHudModel({
      jobId: 'kunoichi',
      mechanic: { ...BASE_MECHANIC, kunoichiSealChargeRatio: 0.78, kunoichiRecordedCount: 4 },
    });
    expect(kun.classWidget).toEqual({ kind: 'kunoichi', chargePct: 78, recordedCount: 4, maxRecorded: 6 });

    // 8. Monk ducking / swaying stance badge
    const mk = buildV35ClassHudModel({
      jobId: 'monk',
      mechanic: { ...BASE_MECHANIC, monkStance: 'swaying', monkStanceTicks: 14 },
    });
    expect(mk.classWidget).toEqual({ kind: 'monk', stance: 'swaying', stanceLabel: '摆动', ticks: 14 });

    // 9. Leap active vs CD & World Toy immunity / CD / Arena-disabled
    const leapAndToy = buildV35ClassHudModel({
      jobId: 'asura',
      mechanic: {
        ...BASE_MECHANIC,
        leapRemainingTicks: 900,
        leapCooldownTicks: 2100,
        worldToyCount: 2,
        worldToyCooldownTicks: 600,
        cleanseImmunityTicks: 480,
      },
      disableWorldToy: false,
    });
    expect(leapAndToy.leap).toEqual({
      visible: true,
      active: true,
      remainingSec: '15.0s',
      cooldownSec: null,
    });
    expect(leapAndToy.worldToy).toEqual({
      count: 2,
      cooldownSec: '10.0s',
      immunitySec: '8.0s',
      disabled: true,
      blockedByRule: false,
      ready: false,
    });

    const arenaBlocked = buildV35ClassHudModel({
      jobId: 'asura',
      mechanic: { ...BASE_MECHANIC, worldToyCount: 5, worldToyCooldownTicks: 0 },
      disableWorldToy: true,
    });
    expect(arenaBlocked.worldToy.disabled).toBe(true);
    expect(arenaBlocked.worldToy.blockedByRule).toBe(true);
    expect(arenaBlocked.worldToy.ready).toBe(false);
    expect(formatTicksSeconds(360)).toBe('6.0s');
  });

  it('computes symmetric LocalDuel airborne (18%) and standing (22%) protection bar ratios', () => {
    const mid = computeDuelProtectionRatios({
      maxHp: 10000,
      airComboDamage: 900, // 9% / 18% = 50%
      standingComboDamage: 1100, // 11% / 22% = 50%
    });
    expect(mid.airPct).toBeCloseTo(0.5);
    expect(mid.standPct).toBeCloseTo(0.5);
    expect(mid.airRawPct).toBe(9);
    expect(mid.standRawPct).toBe(11);
    expect(mid.airTriggered).toBe(false);
    expect(mid.standTriggered).toBe(false);

    const capped = computeDuelProtectionRatios({
      maxHp: 10000,
      airComboDamage: 2200,
      standingComboDamage: 2500,
      airHitsAfterCap: 2,
      forcedKnockdownActive: true,
    });
    expect(capped.airPct).toBe(1);
    expect(capped.standPct).toBe(1);
    expect(capped.airTriggered).toBe(true);
    expect(capped.standTriggered).toBe(true);
  });

  it('toggles and roundtrips PlayOptions.lockedManualSkills through DualSlotSaveManager and CombatSimulation', () => {
    let locked = toggleLockedManualSkill(undefined, 'wm_triple_slash');
    expect(locked).toEqual(['wm_triple_slash']);
    locked = toggleLockedManualSkill(locked, 'wm_draw_sword');
    expect(locked).toEqual(['wm_triple_slash', 'wm_draw_sword']);
    locked = toggleLockedManualSkill(locked, 'wm_triple_slash');
    expect(locked).toEqual(['wm_draw_sword']);

    const mem = new MemoryStorageAdapter();
    const saveManager = new DualSlotSaveManager(mem);
    const m1 = loadM1CampaignData();
    const profile = createStarterProfile(m1.gearPool, 'weapon_master');
    const account = createDefaultAccountState(profile);
    account.playOptions = { ...DEFAULT_PLAY_OPTIONS, lockedManualSkills: locked };
    expect(saveManager.saveAccount(account).ok).toBe(true);

    const reloaded = saveManager.loadAccount();
    expect(reloaded.data?.playOptions?.lockedManualSkills).toEqual(['wm_draw_sword']);

    const sim = new CombatSimulation(loadValidatedGameData(), 35011, 35);
    sim.setLockedManualSkills(reloaded.data?.playOptions?.lockedManualSkills ?? []);
    expect(sim.getLockedManualSkills()).toEqual(['wm_draw_sword']);
  });
});
