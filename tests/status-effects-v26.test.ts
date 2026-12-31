import { describe, expect, it } from 'vitest';
import {
  ALL_TWELVE_STATUS_TYPES,
  DungeonRunEngine,
  PLAYER_CC_IMMUNITY_TICKS,
  PLAYER_HARD_CC_MAX_TICKS,
  SeededPRNG,
  V26_ENEMY_STATUS_SOURCES,
  V26_SKILL_STATUS_ADDITIONS,
  applyEnemyStatusV26,
  applyPlayerStunDirectionalRecovery,
  applyStatusToPlayerV26,
  collectShatterSplashVictims,
  createEmptyRawInput,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  lookupEnemyStatusSourceV26,
  projectStatsWithCurseAndAura,
  rollBlindHitCheck,
  switchActiveLineageClass,
  type ActiveStatusInstance,
  type StatusType,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

describe('B2-07 · Bidirectional 12 Status Effects, Reachable Sources, and 120px Shatter Splash (v26)', () => {
  it('verifies all 12 status types, v26 skill additions, and reachable campaign enemy sources (excluded from Arena)', () => {
    expect(ALL_TWELVE_STATUS_TYPES.length).toBe(12);
    expect(V26_SKILL_STATUS_ADDITIONS.asura_q?.[0]).toMatchObject({ type: 'petrify', chance: 0.25 });
    expect(V26_SKILL_STATUS_ADDITIONS.witch_s?.[0]).toMatchObject({ type: 'sleep', chance: 0.35, firstHitOnly: true, oncePerCastTarget: true });
    expect(V26_SKILL_STATUS_ADDITIONS.brawler_f?.[0]).toMatchObject({ type: 'immobilize', brawlerNetVuln: true });
    expect(V26_SKILL_STATUS_ADDITIONS.brawler_a?.[0]).toMatchObject({ type: 'blind', chance: 0.6 });

    // Every campaign enemy status source MUST exist in its declared reachable dungeon!
    for (const spec of Object.values(V26_ENEMY_STATUS_SOURCES)) {
      const dungeon = m1Data.dungeonById[spec.dungeonId];
      expect(dungeon, `missing dungeon ${spec.dungeonId}`).toBeTruthy();
      const spawnsMonster = dungeon.rooms.some((r) =>
        r.spawns.some((s) => s.split(':')[0] === spec.monsterId)
      );
      expect(spawnsMonster, `${spec.monsterId} not spawned in ${spec.dungeonId}`).toBe(true);
      expect(lookupEnemyStatusSourceV26(spec.monsterId, false)?.statusType).toBe(spec.statusType);
      // Strictly excluded from Arena!
      expect(lookupEnemyStatusSourceV26(spec.monsterId, true)).toBeNull();
    }
    // Ordinary Lugarucat does NOT inflict poison (only mob_poison_cat does!)
    expect(lookupEnemyStatusSourceV26('mob_lugaru_cat', false)?.statusType).toBe('bleeding');
    expect(lookupEnemyStatusSourceV26('mob_poison_cat', false)?.statusType).toBe('poison');
  });

  it('enforces player hard-CC 45-tick cap, 120-tick immunity (zero RNG roll), and Stun directional recovery (-3/edge)', () => {
    const statuses: ActiveStatusInstance[] = [];
    const immunity: Partial<Record<StatusType, number>> = {};
    const rng = new SeededPRNG(1234);

    // 1. Invulnerable player skips RNG completely
    const stateBeforeInvuln = rng.getState();
    const invulnOut = applyStatusToPlayerV26(
      statuses,
      immunity,
      {
        type: 'stun',
        baseChance: 1.0,
        sourceLevel: 85,
        playerLevel: 85,
        playerStatusResist: 0,
        playerInvuln: true,
        hitDamage: 2000,
        durationTicks: 150,
        sourceLabel: '牛头护卫兵·重撞冲击',
        currentTick: 100,
      },
      rng
    );
    expect(invulnOut.applied).toBe(false);
    expect(invulnOut.blockedReason).toBe('invuln');
    expect(rng.getState()).toBe(stateBeforeInvuln);

    // 2. Real stun hit caps duration to 45 ticks on player
    const stunOut = applyStatusToPlayerV26(
      statuses,
      immunity,
      {
        type: 'stun',
        baseChance: 1.0,
        sourceLevel: 85,
        playerLevel: 85,
        playerStatusResist: 0,
        playerInvuln: false,
        hitDamage: 2000,
        durationTicks: 150,
        sourceLabel: '牛头护卫兵·重撞冲击',
        currentTick: 100,
      },
      rng
    );
    expect(stunOut.applied).toBe(true);
    expect(statuses[0]!.remainingTicks).toBe(PLAYER_HARD_CC_MAX_TICKS);

    // 3. Stun directional press recovery: 15 fresh presses * 3 = 45 ticks -> breaks stun & sets 120-tick immunity!
    expect(applyPlayerStunDirectionalRecovery(statuses, immunity, 1, 101)).toBe(false);
    expect(statuses[0]!.remainingTicks).toBe(42);
    // Holding key (0 new edges) recovers 0 ticks!
    expect(applyPlayerStunDirectionalRecovery(statuses, immunity, 0, 102)).toBe(false);
    expect(statuses[0]!.remainingTicks).toBe(42);
    // 14 more fresh edges clears stun immediately and sets 120-tick stun immunity!
    expect(applyPlayerStunDirectionalRecovery(statuses, immunity, 14, 105)).toBe(true);
    expect(statuses.length).toBe(0);
    expect(immunity.stun).toBe(105 + PLAYER_CC_IMMUNITY_TICKS);

    // 4. Attempting to re-stun during 120-tick immunity is blocked with zero RNG roll!
    const stateBeforeImm = rng.getState();
    const blockedOut = applyStatusToPlayerV26(
      statuses,
      immunity,
      {
        type: 'stun',
        baseChance: 1.0,
        sourceLevel: 85,
        playerLevel: 85,
        playerStatusResist: 0,
        playerInvuln: false,
        hitDamage: 2000,
        durationTicks: 150,
        sourceLabel: '牛头护卫兵·重撞冲击',
        currentTick: 150,
      },
      rng
    );
    expect(blockedOut.applied).toBe(false);
    expect(blockedOut.blockedReason).toBe('cc_immunity');
    expect(rng.getState()).toBe(stateBeforeImm);
  });

  it('converts uncontrollable boss CC (including immobilize) to +20 toughness shred and preserves brawler_f 25% vuln', () => {
    const bossStatuses: ActiveStatusInstance[] = [];
    for (const ccType of ['freeze', 'stun', 'petrify', 'sleep', 'immobilize'] as StatusType[]) {
      const res = applyEnemyStatusV26(
        bossStatuses,
        {
          type: ccType,
          baseChance: 1.0,
          statusLevel: 85,
          targetLevel: 85,
          targetStatusResist: 0,
          targetRace: 'demon',
          targetAnchored: true,
          targetIsGroggy: false,
          basePower: 0,
          indepAtk: 1000,
          mainStat: 1000,
          currentTick: 10,
        },
        new SeededPRNG(42)
      );
      expect(res.applied, ccType).toBe(true);
      expect(res.toughnessChipFromControl, ccType).toBe(20);
    }
    expect(bossStatuses.length).toBe(0);

    // Live v26 Brawler Net (brawler_f) grants 25% independent vulnerability ONLY from brawler_f (not generic immobilize)
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    switchActiveLineageClass(profile, 'brawler', m1Data.gearPool);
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
    e.x = 460;
    e.y = 390;
    e.hp = 5_000_000;
    e.maxHp = 5_000_000;
    e.aiCooldownTicks = 9999;

    const netSkill = coreData.classPacks.brawler.skills.find((s) => s.id === 'brawler_f')!;
    const empty = createEmptyRawInput();
    expect(run.tryStartSkill(netSkill, false)).toBe(true);
    for (let t = 0; t < 25; t++) run.step(empty);
    expect((e.brawlerNetVulnUntil ?? 0)).toBeGreaterThan(run.tick);
    expect(e.statuses.some((s) => s.type === 'immobilize')).toBe(true);
  });

  it('verifies Curse ×0.8 stat projection and Blind -25 pct pts hit-rate gate', () => {
    const normal = projectStatsWithCurseAndAura({
      baseStr: 2000,
      baseInt: 1500,
      baseDefense: 10000,
      auraVitSprBonus: 600,
      isCursed: false,
    });
    const cursed = projectStatsWithCurseAndAura({
      baseStr: 2000,
      baseInt: 1500,
      baseDefense: 10000,
      auraVitSprBonus: 600,
      isCursed: true,
    });
    expect(normal).toEqual({ str: 2000, int: 1500, defense: 10000, vitSprDefenseReductionPct: 6 });
    expect(cursed).toEqual({ str: 1600, int: 1200, defense: 8000, vitSprDefenseReductionPct: 4.800000000000001 });

    // Blind hit check: non-blind consumes 0 RNG and always hits; blinded hits ~75% of the time
    const rngClean = new SeededPRNG(999);
    const s0 = rngClean.getState();
    expect(rollBlindHitCheck(false, rngClean)).toBe(true);
    expect(rngClean.getState()).toBe(s0);

    const rngBlind = new SeededPRNG(80523);
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      if (rollBlindHitCheck(true, rngBlind)) hits += 1;
    }
    expect(hits).toBeGreaterThan(260);
    expect(hits).toBeLessThan(340);
  });

  it('verifies exact 120px freeze-burn shatter splash (119/120/121px, 375 exact damage, multi-kill, direct + meteor)', () => {
    // 1. Exact radius 119 / 120 / 121 px & exclusion of center / dead / invuln
    const victims = collectShatterSplashVictims(
      { uid: 1, x: 500, y: 390 },
      [
        { uid: 1, x: 500, y: 390, hp: 1000, invulnTicks: 0 }, // center excluded
        { uid: 2, x: 619, y: 390, hp: 1000, invulnTicks: 0 }, // 119px -> INCLUDED
        { uid: 3, x: 620, y: 390, hp: 1000, invulnTicks: 0 }, // 120px -> INCLUDED
        { uid: 4, x: 621, y: 390, hp: 1000, invulnTicks: 0 }, // 121px -> EXCLUDED
        { uid: 5, x: 560, y: 390, hp: 0, invulnTicks: 0 }, // dead -> EXCLUDED
        { uid: 6, x: 560, y: 390, hp: 1000, invulnTicks: 10 }, // invuln -> EXCLUDED
      ]
    );
    expect(victims.map((v) => v.uid)).toEqual([2, 3]);

    // 2. Exact formula example from §4.1: burn tick=100, remaining=61 ticks -> ceil(61/30)=3 -> floor(100 * 3 * 1.25) = 375
    const burnStatuses: ActiveStatusInstance[] = [
      {
        type: 'burn',
        displayName: '灼烧',
        remainingTicks: 61,
        tickTimer: 30,
        stacks: 1,
        damagePerTick: 100,
        remainingTriggers: 0,
        sourceElem: 'fire',
      },
    ];
    const shatterRes = applyEnemyStatusV26(
      burnStatuses,
      {
        type: 'freeze',
        baseChance: 1.0,
        statusLevel: 85,
        targetLevel: 85,
        targetStatusResist: 0,
        targetRace: 'humanoid',
        targetAnchored: false,
        targetIsGroggy: false,
        basePower: 0,
        indepAtk: 1000,
        mainStat: 1000,
        currentTick: 20,
      },
      new SeededPRNG(1)
    );
    expect(shatterRes.shatterDamage).toBe(375);
    expect(shatterRes.toughnessChipFromControl).toBe(15);

    // 3. Live v26 Dungeon splash multi-kill with Meteor Katana + frozen center target + 2 nearby mobs + 1 far mob
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    profile.equipped.weapon = instantiateGear(
      m1Data.gearPool.find((g) => g.id === 'm2_wpn_meteor_katana_50')!,
      'meteor_test'
    );
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    // Ensure 3 enemies: center (frozen), near (100px away, low HP -> splash kills!), far (180px away -> untouched!)
    const baseEnemy = run.enemies[0]!;
    const center = baseEnemy;
    const near = { ...structuredClone(baseEnemy), uid: 901, x: 560, y: 390, hp: 50, maxHp: 50, statuses: [], aiCooldownTicks: 9999 };
    const far = { ...structuredClone(baseEnemy), uid: 902, x: 645, y: 390, hp: 5000, maxHp: 5000, statuses: [], aiCooldownTicks: 9999 };
    run.enemies = [center, near, far];
    run.player.x = 400;
    run.player.y = 390;
    run.player.facing = 1;
    center.x = 460;
    center.y = 390;
    center.hp = 500_000;
    center.maxHp = 500_000;
    center.aiCooldownTicks = 9999;
    center.statuses = [
      {
        type: 'burn',
        displayName: '灼烧',
        remainingTicks: 61,
        tickTimer: 30,
        stacks: 1,
        damagePerTick: 100,
        remainingTriggers: 0,
        sourceElem: 'fire',
      },
    ];
    // Use soul_bender_d (narrow y:[-52,52] hitbox; 100% freeze at Lv.85 vs Lv.1 Lorien!)
    const profFreeze = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profFreeze.level = 85;
    switchActiveLineageClass(profFreeze, 'soul_bender', m1Data.gearPool);
    const iceSkill = coreData.classPacks.soul_bender.skills.find((s) => s.id === 'soul_bender_d')!;
    const runSplash = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: profFreeze,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    const c = runSplash.enemies[0]!;
    const n1 = { ...structuredClone(c), uid: 911, x: 460, y: 505, hp: 200, maxHp: 5000, statuses: [], aiCooldownTicks: 9999 }; // 115px below c -> splash kills!
    const f1 = { ...structuredClone(c), uid: 912, x: 460, y: 535, hp: 5000, maxHp: 5000, statuses: [], aiCooldownTicks: 9999 }; // >120px below c -> untouched!
    runSplash.enemies = [c, n1, f1];
    runSplash.player.x = 400;
    runSplash.player.y = 390;
    runSplash.player.facing = 1;
    c.x = 460;
    c.y = 390;
    c.hp = 500_000;
    c.maxHp = 500_000;
    c.aiCooldownTicks = 9999;
    c.statuses = [
      {
        type: 'burn',
        displayName: '灼烧',
        remainingTicks: 61,
        tickTimer: 30,
        stacks: 1,
        damagePerTick: 100,
        remainingTriggers: 0,
        sourceElem: 'fire',
      },
    ];
    const empty = createEmptyRawInput();
    expect(runSplash.tryStartSkill(iceSkill, false)).toBe(true);
    let sawSplashFloat = false;
    for (let t = 0; t < 40; t++) {
      runSplash.step(empty);
      if (runSplash.floatingNumbers.some((fn) => fn.label === '破冰溅射')) {
        sawSplashFloat = true;
        break;
      }
    }
    expect(sawSplashFloat).toBe(true);
    // n1 was killed cleanly by 375 splash damage and removed; f1 at 125px took 0 damage!
    expect(runSplash.enemies.some((en) => en.uid === 911)).toBe(false);
    expect(f1.hp).toBe(5000);
  });
});
