import { describe, expect, it } from 'vitest';
import {
  DungeonRunEngine,
  EgeneWallChargeEncounter,
  MATEKA_ALTARS,
  MatekaVolcanoEncounter,
  TogOrbEncounter,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
} from '@core/index';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

describe('C3b · Anton Raid 6-Zone Mechanics: Tog Orbs, Egene Real Wall Charge & Mateka 4-Char/3-Altar/4-Elite', () => {
  it('Pilot 2 (Tog): requires real single-orb contact (idle 600t fails, multi-orb arrival cancels), gives 3x/0.35x and neutral temp mark', () => {
    const tog = new TogOrbEncounter(700, 390);
    // Destroy all orbs -> idle waiting 600 ticks NEVER auto-grants absorbed element!
    for (const o of tog.orbs) tog.interceptOrb(o.id);
    for (let t = 1; t <= 600; t++) tog.step(t);
    expect(tog.absorbedElement).toBeNull();
    expect(tog.computeDamageMultiplier(['fire'])).toBe(0.35);

    // Respawn 4 orbs & leave all 4 untouched -> simultaneous arrival cancels cleanly!
    tog.spawnFourOrbs();
    let canceled = false;
    for (let t = 601; t <= 720; t++) {
      const r = tog.step(t);
      if (r.conflictCanceled) canceled = true;
    }
    expect(canceled).toBe(true);
    expect(tog.absorbedElement).toBeNull();

    // Open channel for fire orb with neutral temp mark -> fire orb reaches mouth -> 3x match & 0.35x mismatch!
    tog.spawnFourOrbs();
    expect(tog.openChannelForOrb('fire', true)).toBe(true);
    let absorbed: string | null = null;
    for (let t = 721; t <= 840; t++) {
      const r = tog.step(t);
      if (r.absorbedNow) absorbed = r.absorbedNow;
    }
    expect(absorbed).toBe('fire');
    expect(tog.computeDamageMultiplier(['fire'])).toBe(3.0);
    expect(tog.computeDamageMultiplier(['ice'])).toBe(0.35);
    expect(tog.computeDamageMultiplier([], true)).toBe(3.0); // Neutral temp mark works ONLY on Tog!
  });

  it('Egene (v28): disables 420-tick auto-stun and requires genuine hard-wall impact at x=1944 (NOT legacy x=1224 or camera edge)', () => {
    const profile = createStarterProfile(world.gearPool, 'weapon_master');
    profile.level = 85;
    const run = new DungeonRunEngine({
      coreData: core,
      m1Data: world,
      profile,
      dungeon: world.dungeonById.anton_energy_block,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 28,
      isAntonRaid: true,
    });
    run.enterRoom('1_0', 'west', true);
    expect(run.roomGeometry.worldWidth).toBe(2000);
    const egene = run.enemies.find((e) => e.def.aiStyle === 'anton_egene_boss')!;
    expect(egene).toBeDefined();
    // Waiting 430 ticks idle must NOT auto-stun Egene under v28!
    for (let t = 0; t < 430; t++) run.step(EMPTY);
    expect(egene.egeneStunTicks ?? 0).toBe(0);

    // Direct EgeneWallChargeEncounter verification: crossing x=1224 is NOT a wall; hitting x=1944-halfW IS!
    const enc = new EgeneWallChargeEncounter();
    enc.startLock(1000, 390, 1400);
    let ex = 1000;
    let hitWall = false;
    for (let t = 0; t < 110; t++) {
      const step = enc.step({ egeneX: ex, egeneY: 390, egeneHalfW: 48, playerX: 1400, playerY: 500, walkXMax: 1944 });
      ex = step.nextX;
      if (ex >= 1224 && ex < 1890) expect(step.hitHardWall).toBe(false);
      if (step.hitHardWall) {
        hitWall = true;
        break;
      }
    }
    expect(hitWall).toBe(true);
    expect(enc.phase).toBe('wall_groggy');
    expect(enc.groggyRemainingTicks).toBe(600);
    expect(enc.groggyDamageMult).toBe(1.5);
  });

  it('Mateka (v28): enforces 14-tick white flash, player-only orb extraction, 4 distinct elites across 3 altars, 900t kneel & strict <40% P2', () => {
    const mat = new MatekaVolcanoEncounter();
    expect(mat.isReflectActive()).toBe(true);

    // Exact 40% HP must NOT enter Phase 2 (strict `< 40%`!)
    expect(mat.step({ tick: 1, matekaHp: 4000, matekaMaxHp: 10000, playerX: 1000, playerY: 390 }).enteredPhase2).toBe(false);

    // Run full 4-character sequence: 金(left), 土(mid), 血(right), 风(left reuse)
    let tick = 10;
    const expectedIds = ['at_gold', 'at_earth', 'at_blood', 'at_wind'];
    const expectedAltars: Array<'left' | 'mid' | 'right'> = ['left', 'mid', 'right', 'left'];
    for (let i = 0; i < 4; i++) {
      mat.beginPunchWindup();
      for (let w = 0; w < 24; w++) mat.step({ tick: tick++, matekaHp: 9000, matekaMaxHp: 10000, playerX: 1000, playerY: 390 });
      expect(mat.phase).toBe('white_flash');

      // Companion/doll/DoT/late_projectile CANNOT extract orb!
      for (const bad of ['companion', 'doll', 'dot', 'reflect', 'late_projectile'] as const) {
        expect(mat.onHitAttempt({ tick, source: bad, playerX: 1000, playerY: 390 }).extractedOrb).toBeNull();
      }
      // Player direct hit extracts orb & same-tick extra multi-hit does NOT reflect!
      const ext = mat.onHitAttempt({ tick, source: 'player_direct', playerX: 1000, playerY: 390 });
      expect(ext.extractedOrb).not.toBeNull();
      expect(ext.reflected).toBe(false);
      expect(mat.onHitAttempt({ tick, source: 'player_direct', playerX: 1000, playerY: 390 }).reflected).toBe(false);

      // Carry orb into target altar -> spawns distinct elite!
      const altar = MATEKA_ALTARS[expectedAltars[i]!];
      const spawnRes = mat.step({ tick: tick++, matekaHp: 9000, matekaMaxHp: 10000, playerX: altar.x, playerY: altar.y });
      expect(spawnRes.spawnedElite?.id).toBe(expectedIds[i]);
      expect(mat.phase).toBe('elite_fight');

      const killRes = mat.confirmEliteDefeated(spawnRes.spawnedElite!.uid);
      expect(killRes.allFourCleared).toBe(i === 3);
    }

    expect(mat.phase).toBe('kneel_break');
    expect(mat.kneelRemainingTicks).toBe(900);

    // Dropping below 40% (3999 / 10000) enters Phase 2 cleanly!
    const p2 = mat.step({ tick: tick++, matekaHp: 3999, matekaMaxHp: 10000, playerX: 1000, playerY: 390 });
    expect(p2.enteredPhase2).toBe(true);
    expect(mat.phase).toBe('phase2');
    expect(mat.isReflectActive()).toBe(false);
  });
});
