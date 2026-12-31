import { describe, expect, it } from 'vitest';
import {
  RegionalEnvironmentRuntime,
  findRegionalEnvDef,
  listRegionalEnvDefs,
} from '@core/index';

describe('C3b · 11 Regional Representative Room Interactions (1_0)', () => {
  it('registers all 11 regional representative rooms cleanly and resolves each gimmick + counter-case', () => {
    const defs = listRegionalEnvDefs();
    expect(defs).toHaveLength(11);

    // 1. lorien_1: totem broken -> +20% next goblin windup delay
    const lorien = new RegionalEnvironmentRuntime(findRegionalEnvDef('lorien_1', '1_0', 28)!);
    expect(lorien.damageObject(150).destroyedNow).toBe(true);
    expect(lorien.goblinNextWindupDelayPct).toBe(20);

    // 2. gf_poison_thunderland: free flint clears fog (no fire skill needed!)
    const poison = new RegionalEnvironmentRuntime(findRegionalEnvDef('gf_poison_thunderland', '1_0', 28)!);
    expect(poison.fogActive).toBe(true);
    expect(poison.ignitePoisonFog(true)).toBe(true);
    expect(poison.fogActive).toBe(false);

    // 3. sky_dark_corridor: candelabra lifts dark veil
    const sky = new RegionalEnvironmentRuntime(findRegionalEnvDef('sky_dark_corridor', '1_0', 28)!);
    expect(sky.darkVeilActive).toBe(true);
    sky.damageObject(200);
    expect(sky.darkVeilActive).toBe(false);

    // 4. beh_first_spine: airborne dodges deck quake, grounded hit, room exit clears tilt
    const beh = new RegionalEnvironmentRuntime(findRegionalEnvDef('beh_first_spine', '1_0', 28)!);
    let groundedHit = false;
    for (let t = 0; t < 210; t++) {
      if (beh.stepDeckQuake(0).hitPlayer) groundedHit = true;
    }
    expect(groundedHit).toBe(true);
    let airborneHit = false;
    for (let t = 0; t < 210; t++) {
      if (beh.stepDeckQuake(40).hitPlayer) airborneHit = true;
    }
    expect(airborneHit).toBe(false);
    beh.clearOnRoomExit();
    expect(beh.tiltAngleRad).toBe(0);

    // 5. und_shadow_labyrinth: seal pillar sets cross-room Kage shred flag
    const und = new RegionalEnvironmentRuntime(findRegionalEnvDef('und_shadow_labyrinth', '1_0', 28)!);
    und.damageObject(300);
    expect(und.kageSealBroken).toBe(true);

    // 6. snow_white_wasteland: chill climbs outside campfire, drops inside, paused doesn't climb, freeze grants immunity
    const snow = new RegionalEnvironmentRuntime(findRegionalEnvDef('snow_white_wasteland', '1_0', 28)!);
    snow.stepFrostChill(100, 390, true);
    expect(snow.chillMeter).toBe(0); // Paused/unfocused never accumulates
    let frozeCount = 0;
    for (let t = 0; t < 260; t++) {
      if (snow.stepFrostChill(100, 390, false).triggeredFreeze) frozeCount += 1;
    }
    expect(frozeCount).toBe(1);
    expect(snow.chillImmunityTicks).toBeGreaterThan(0);

    // 7. myre_blood_butterfly: same-tick break vs hatch resolves cleanly to break ONLY
    const cocoon = new RegionalEnvironmentRuntime(findRegionalEnvDef('myre_blood_butterfly', '1_0', 28)!);
    cocoon.cocoonTicksRemaining = 1;
    const sameTick = cocoon.stepBloodCocoon(999);
    expect(sameTick).toEqual({ broken: true, hatched: false });

    // 8. gh_south_gate: AT-5T mount/cannon/overheat/destroy restores exact original player state!
    const mech = new RegionalEnvironmentRuntime(findRegionalEnvDef('gh_south_gate', '1_0', 28)!);
    const saved = { hp: 3200, maxHp: 5000, jobId: 'weapon_master', cooldowns: { wm_sst: 45 } };
    expect(mech.mountAt5t(saved)).toBe(true);
    for (let i = 0; i < 4; i++) mech.fireAt5tCannon();
    expect(mech.mechOverheated).toBe(true);
    const restored = mech.damageAt5t(9999);
    expect(restored).toEqual(saved);
    expect(mech.mechMounted).toBe(false);

    // 9. oc_arden_highlands: behind intact crate blocks sniper ray; in front or broken crate hits!
    const arden = new RegionalEnvironmentRuntime(findRegionalEnvDef('oc_arden_highlands', '1_0', 28)!);
    expect(arden.resolveSniperRay(450, 390)).toEqual({ blockedByCrate: true, hitPlayer: false });
    expect(arden.resolveSniperRay(800, 390)).toEqual({ blockedByCrate: false, hitPlayer: true });
    arden.crateIntact = false;
    expect(arden.resolveSniperRay(450, 390)).toEqual({ blockedByCrate: false, hitPlayer: true });

    // 10. tg_black_crusade: severing puppet string cancels puppet attack (scoped strictly to tg_black_crusade!)
    const crusade = new RegionalEnvironmentRuntime(findRegionalEnvDef('tg_black_crusade', '1_0', 28)!);
    crusade.damageObject(300);
    expect(crusade.puppetAttackCanceledCount).toBe(1);
    expect(findRegionalEnvDef('ov_dark_side', '1_0', 28)).toBeNull();

    // 11. ps_grandine: destroying shield generator drops room barrier independently of branch/overload!
    const grandine = new RegionalEnvironmentRuntime(findRegionalEnvDef('ps_grandine', '1_0', 28)!);
    expect(grandine.roomShieldActive).toBe(true);
    grandine.damageObject(400);
    expect(grandine.roomShieldActive).toBe(false);
  });
});
