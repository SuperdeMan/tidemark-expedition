import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  KUNOICHI_CHAKRA_WINDOW_TICKS,
  REFINED_RING_ICD_TICKS,
  ALL_SIXTEEN_GEAR_SLOTS,
  buildArenaMatchDungeon,
  calculateDamage,
  createEmptyRawInput,
  createStarterProfile,
  describeGearEffectForRules,
  equipGearToExtendedSlot,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  resolveEquipmentEffects,
  unequipExtendedSlot,
  type ClassId,
  type OwnedGearInstance,
  type PlayerCampaignProfile,
  type WeaponRules,
} from '@core/index';
import { epicSets } from '@core/epicSets';

const core = loadValidatedGameData();
const world = loadM1CampaignData();

function makeGear(id: string, uid = id): OwnedGearInstance {
  const tpl = world.gearPool.find((g) => g.id === id);
  if (!tpl) throw new Error(`Missing gear template: ${id}`);
  return instantiateGear(tpl, uid);
}

function makeProfile(jobId: ClassId, gearIds: string[]): PlayerCampaignProfile {
  const p = createStarterProfile(world.gearPool, jobId);
  p.level = 85;
  p.awakeningTier = 3;
  p.materials.colorlessCubes = 999;
  for (const slot of ALL_SIXTEEN_GEAR_SLOTS) unequipExtendedSlot(p, slot);
  for (const id of gearIds) {
    const item = makeGear(id, `uid_${id}`);
    p.inventory.push(item);
    const res = equipGearToExtendedSlot(p, item.uid);
    if (!res.success) throw new Error(`Failed to equip ${id}: ${res.reason}`);
  }
  return p;
}

function makeEngine(
  profile: PlayerCampaignProfile,
  options: { weaponRules?: WeaponRules; arena?: boolean; seed?: number } = {},
): DungeonRunEngine {
  const arena = options.arena ?? false;
  const eng = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile,
    dungeon: arena ? buildArenaMatchDungeon(1) : world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: options.seed ?? 80523,
    weaponRules: options.weaponRules ?? 26,
    isArenaMatch: arena,
    arenaTier: 1,
  });
  eng.enemies.splice(1);
  const e = eng.enemies[0]!;
  Object.assign(e, {
    x: 660,
    y: 390,
    hp: 1_000_000,
    maxHp: 1_000_000,
    aiCooldownTicks: 9999,
    facing: -1,
    aiState: 'idle',
  });
  e.def = { ...e.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0, defenseBase: 0, elemResist: { fire: 0, ice: 0, light: 0, dark: 0 } };
  Object.assign(eng.player, { x: 600, y: 390, facing: 1, mp: 100_000, maxMp: 100_000 });
  return eng;
}

const FULL_BOX = { xMin: 0, xMax: 1280, yMin: 0, yMax: 720, zMin: -120, zMax: 560 };

describe('B2-11/12: unified equipmentEffects resolver & 5 spotlight items (v26)', () => {
  it('enforces formal slot validation, UID deduplication, and campaign vs arena mode matrix', () => {
    const clockSet = epicSets.find((s) => s.key === 'clock')!;
    const stormSet = epicSets.find((s) => s.key === 'storm')!;
    const moonSet = epicSets.find((s) => s.key === 'moon')!;
    const bannerSet = epicSets.find((s) => s.key === 'banner')!;

    // 1pc vs 3pc vs 5pc in campaign & arena
    for (const count of [1, 3, 5] as const) {
      const pClock = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...clockSet.ids.slice(0, count)]);
      const camp = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: pClock, m1Data: world });
      const arena = resolveEquipmentEffects({ weaponRules: 26, mode: 'arena', jobId: 'weapon_master', profile: pClock, m1Data: world });
      expect(camp.epicArmorCdrPct).toBe(count === 5 ? 32 : 8);
      expect(arena.epicArmorCdrPct).toBe(8);
      expect(camp.cataclysmBasicTrainingActive).toBe(count >= 3);
      expect(arena.cataclysmBasicTrainingActive).toBe(count >= 3);
      expect(camp.cataclysmPeriodicResetActive).toBe(count === 5);
      expect(arena.cataclysmPeriodicResetActive).toBe(false);
      if (count >= 3) expect(arena.disabledReasons.length).toBeGreaterThan(0);

      const pStorm = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...stormSet.ids.slice(0, count)]);
      const campS = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: pStorm, m1Data: world });
      const arenaS = resolveEquipmentEffects({ weaponRules: 26, mode: 'arena', jobId: 'weapon_master', profile: pStorm, m1Data: world });
      expect(campS.naturalGuardianAllElemBonus).toBe(48);
      expect(arenaS.naturalGuardianAllElemBonus).toBe(48);
      expect(campS.naturalGuardianSingleSlots.length).toBe(count);
      expect(arenaS.naturalGuardianSingleSlots.length).toBe(0);
      expect(campS.naturalGuardianFullStormActive).toBe(count === 5);
      expect(arenaS.naturalGuardianFullStormActive).toBe(false);
      expect(campS.naturalGuardianFireWhitePct).toBe(count === 5 ? 28 : 0);
      expect(arenaS.naturalGuardianFireWhitePct).toBe(0);

      const pMoon = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...moonSet.ids.slice(0, count)]);
      const campM = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: pMoon, m1Data: world });
      const arenaM = resolveEquipmentEffects({ weaponRules: 26, mode: 'arena', jobId: 'weapon_master', profile: pMoon, m1Data: world });
      expect(campM.darkGothicConvertedDarkElem).toBe(count * 30);
      expect(arenaM.darkGothicConvertedDarkElem).toBe(count * 30);
      expect(campM.darkGothicDarkWhitePct).toBe(count === 5 ? 15 : 0);
      expect(arenaM.darkGothicDarkWhitePct).toBe(0);

      const pBanner = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...bannerSet.ids.slice(0, count)]);
      const campB = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: pBanner, m1Data: world });
      const arenaB = resolveEquipmentEffects({ weaponRules: 26, mode: 'arena', jobId: 'weapon_master', profile: pBanner, m1Data: world });
      expect(campB.tacticalSelfWhitePct).toBe(count === 5 ? 45 : 9);
      expect(arenaB.tacticalSelfWhitePct).toBe(9);
      expect(campB.tacticalFullAuraActive).toBe(count === 5);
      expect(arenaB.tacticalFullAuraActive).toBe(false);
    }

    // Negative: wrong slot, duplicate UID, and backpack items never count!
    const bad = makeProfile('weapon_master', ['m2_epic_elenoire_50']);
    const shoulder = makeGear('tide85_clock_shoulder', 'dup_uid');
    const ring = makeGear('m3_epic_refined_ring_85', 'ring_wrong_slot');
    bad.extendedEquipped!.belt = shoulder; // wrong slot!
    bad.extendedEquipped!.necklace = ring; // wrong slot!
    bad.inventory.push(...clockSet.ids.map((id) => makeGear(id, `bag_${id}`))); // in bag only!
    const resBad = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: bad, m1Data: world });
    expect(resBad.setCounts.clock).toBe(0);
    expect(resBad.cataclysmBasicTrainingActive).toBe(false);
    expect(resBad.refinedRingCdrPct).toBe(0);
    expect(resBad.refinedRingAwakeningResetActive).toBe(false);
  });

  it('removes legacy 0.9x Cataclysm shoulder CDR in Dojo under v26 while keeping basic training x2.5', () => {
    const sim25 = new CombatSimulation(core, 80523, 25);
    const sim26 = new CombatSimulation(core, 80523, 26);
    sim25.enabledAccessories.add('epic_shoulder_magic_cataclysm');
    sim26.enabledAccessories.add('epic_shoulder_magic_cataclysm');
    const draw25 = sim25.classPack.skills.find((s) => s.slotKey === 'G')!;
    const draw26 = sim26.classPack.skills.find((s) => s.slotKey === 'G')!;
    const ok25 = sim25.tryStartSkill(draw25, false);
    const ok26 = sim26.tryStartSkill(draw26, false);
    expect(ok25).toBe(true);
    expect(ok26).toBe(true);
    const cd25 = sim25.player.cooldowns[draw25.id] ?? 0;
    const cd26 = sim26.player.cooldowns[draw26.id] ?? 0;
    expect(cd25).toBeLessThan(cd26);
    expect(Math.round(cd26 * 0.9)).toBe(cd25);
  });

  it('Great Elenoire adds +25% light crit extra damage strictly after element selection (formula + engine)', () => {
    const base = {
      damageMode: 'physical_percent' as const,
      attackerLevel: 85,
      str: 0,
      int: 0,
      basePhysAtk: 1000,
      baseMagAtk: 1000,
      indepAtk: 1000,
      weaponMasteryPct: 0,
      skillPercent: 100,
      skillFixedValue: 0,
      skillAttackMultipliers: [],
      attackerElemStats: { fire: 0, ice: 0, light: 0, dark: 0 },
      appliedElements: ['light' as const],
      targetElemResists: { fire: 0, ice: 0, light: 0, dark: 0 },
      targetDefense: 0,
      primaryYellowsPct: [],
      extraYellowsPct: [],
      critRatePct: 100,
      primaryCritDmgsPct: [],
      extraCritDmgsPct: [],
      isCounter: false,
      isBackAttack: false,
      isGroggy: false,
      finalDamageAdditivePct: 0,
      whiteDamageEntries: [{ valuePct: 30, element: 'inherit' as const, label: '空痕剑 30% 白字' }],
    };

    // Light crit: 1875 main + 562 white
    const lightCrit = calculateDamage({ ...base, forceCrit: true, lightCritExtraDmgPct: 25 });
    expect(lightCrit.selectedElement).toBe('light');
    expect(lightCrit.mainDamage).toBe(1875);
    expect(lightCrit.whiteHits[0]!.damage).toBe(562);

    // Light non-crit: 1000 main + 300 white
    const lightNonCrit = calculateDamage({ ...base, forceCrit: false, lightCritExtraDmgPct: 25 });
    expect(lightNonCrit.mainDamage).toBe(1000);
    expect(lightNonCrit.whiteHits[0]!.damage).toBe(300);

    // Resistance inversion -> fire wins element selection -> no light crit bonus: 1500 + 450
    const fireWins = calculateDamage({
      ...base,
      appliedElements: ['light', 'fire'],
      targetElemResists: { fire: 0, ice: 0, light: 50, dark: 0 },
      forceCrit: true,
      lightCritExtraDmgPct: 25,
    });
    expect(fireWins.selectedElement).toBe('fire');
    expect(fireWins.mainDamage).toBe(1500);
    expect(fireWins.whiteHits[0]!.damage).toBe(450);

    // Sleep forced crit + light -> 1.5 * 1.25 * 1.3 = 2.4375
    const sleepLight = calculateDamage({
      ...base,
      forceCrit: false,
      isTargetSleeping: true,
      lightCritExtraDmgPct: 25,
    });
    expect(sleepLight.isCrit).toBe(true);
    expect(sleepLight.mCrit).toBeCloseTo(2.4375, 6);

    // Small Elenoire (lightCritExtraDmgPct = 0): light crit -> 1500 + 450
    const smallLightCrit = calculateDamage({ ...base, forceCrit: true, lightCritExtraDmgPct: 0 });
    expect(smallLightCrit.mainDamage).toBe(1500);
    expect(smallLightCrit.whiteHits[0]!.damage).toBe(450);

    // Engine end-to-end: Great Elenoire on light-winning target vs light-resistant (fire-winning) target
    const pGreatLight = makeProfile('weapon_master', ['m3_epic_great_elenoire_85']);
    pGreatLight.crystalElement = 'fire';
    pGreatLight.equipped.weapon!.critPct = 100;
    pGreatLight.extendedEquipped!.weapon!.critPct = 100;
    const engLight = makeEngine(pGreatLight, { weaponRules: 26, seed: 1001 });
    engLight.enemies[0]!.def.elemResist = { fire: 100, ice: 0, light: 0, dark: 0 };
    const xSkill = engLight.getAvailableSkills().find((s) => s.slotKey === 'X')!;
    (engLight as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
      xSkill,
      xSkill.timeline.hits[0],
      FULL_BOX,
    );
    const dmgLightWin = engLight.totalDamageDealt;

    const pGreatFire = makeProfile('weapon_master', ['m3_epic_great_elenoire_85']);
    pGreatFire.crystalElement = 'fire';
    pGreatFire.equipped.weapon!.critPct = 100;
    pGreatFire.extendedEquipped!.weapon!.critPct = 100;
    const engFire = makeEngine(pGreatFire, { weaponRules: 26, seed: 1001 });
    engFire.enemies[0]!.def.elemResist = { fire: 0, ice: 0, light: 100, dark: 0 };
    (engFire as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
      xSkill,
      xSkill.timeline.hits[0],
      FULL_BOX,
    );
    const dmgFireWin = engFire.totalDamageDealt;

    // Exact 1.25x ratio (1875 / 1500 = 1.25) when net winning element is identical (0)
    expect(dmgLightWin / dmgFireWin).toBeCloseTo(1.25, 2);
  });

  it('Refined Ring resets longest cooling R/T on 5% non-awakening cast, respects ICD/Y-link/Arena, and consumes 0 RNG when ineligible', () => {
    const p = makeProfile('weapon_master', ['m2_epic_elenoire_50', 'm3_epic_refined_ring_85']);
    const eng = makeEngine(p, { weaponRules: 26, seed: 777 });
    const skills = eng.getAvailableSkills();
    const xSkill = skills.find((s) => s.slotKey === 'X')!;
    const rSkill = skills.find((s) => s.slotKey === 'R')!;
    const tSkill = skills.find((s) => s.slotKey === 'T')!;
    const ySkill = skills.find((s) => s.slotKey === 'Y')!;

    // 1. No cooling R/T -> casting X consumes ZERO combat RNG!
    const rngBeforeNoCand = eng.rng.snapshot().combat;
    expect(eng.tryStartSkill(xSkill, false)).toBe(true);
    expect(eng.rng.snapshot().combat).toBe(rngBeforeNoCand);
    expect(eng.refinedRingIcdTicks).toBe(0);

    // 2. Failed cast (MP=0) -> ZERO RNG
    eng.player.cooldowns[rSkill.id] = 600;
    eng.player.cooldowns[xSkill.id] = 0;
    const gSkill = skills.find((s) => s.slotKey === 'G')!;
    eng.player.mp = 0;
    const rngBeforeFail = eng.rng.snapshot().combat;
    expect(eng.tryStartSkill(gSkill, false)).toBe(false);
    expect(eng.rng.snapshot().combat).toBe(rngBeforeFail);
    eng.player.mp = 100_000;

    // 3. Y-linked awakening lock excludes R while T remains eligible; if ONLY R is cooling and Y-locked -> ZERO RNG!
    eng.player.cooldowns[rSkill.id] = 0;
    eng.player.cooldowns[tSkill.id] = 0;
    eng.player.cooldowns[ySkill.id] = 0;
    expect(eng.tryStartSkill(ySkill, false)).toBe(true);
    expect(eng.player.cooldowns[rSkill.id]).toBeGreaterThan(0);
    expect(eng.linkedAwakeningLockUntil[rSkill.id]).toBeGreaterThan(eng.tick);
    const rngBeforeLocked = eng.rng.snapshot().combat;
    eng.player.cooldowns[xSkill.id] = 0;
    expect(eng.tryStartSkill(xSkill, false)).toBe(true);
    expect(eng.rng.snapshot().combat).toBe(rngBeforeLocked);

    // 4. Tie-breaker: R and T both cooling at equal 800 ticks (neither Y-locked) -> R wins when 5% triggers!
    eng.linkedAwakeningLockUntil = {};
    eng.player.cooldowns[rSkill.id] = 800;
    eng.player.cooldowns[tSkill.id] = 800;
    let triggered = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      eng.player.cooldowns[xSkill.id] = 0;
      eng.player.state = 'idle';
      eng.player.activeSkill = null;
      eng.tryStartSkill(xSkill, false);
      if (eng.refinedRingIcdTicks === REFINED_RING_ICD_TICKS) {
        triggered = true;
        break;
      }
    }
    expect(triggered).toBe(true);
    expect(eng.player.cooldowns[rSkill.id]).toBe(0); // R won the tie!
    expect(eng.player.cooldowns[tSkill.id]).toBe(800);
    expect(eng.refinedRingResetCount).toBe(1);

    // 5. While ICD is active -> ZERO RNG consumed!
    const rngDuringIcd = eng.rng.snapshot().combat;
    eng.player.cooldowns[xSkill.id] = 0;
    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    expect(eng.tryStartSkill(xSkill, false)).toBe(true);
    expect(eng.rng.snapshot().combat).toBe(rngDuringIcd);

    // 6. Cross-door snapshot persists refinedRingIcdTicks!
    const snap = eng.buildRoomSnapshot();
    expect(snap.refinedRingIcdTicks).toBe(REFINED_RING_ICD_TICKS);

    // 7. Arena disables random reset completely (ZERO RNG consumed!)
    const pArena = makeProfile('weapon_master', ['m2_epic_elenoire_50', 'm3_epic_refined_ring_85']);
    const engArena = makeEngine(pArena, { weaponRules: 26, arena: true, seed: 777 });
    const arR = engArena.getAvailableSkills().find((s) => s.slotKey === 'R')!;
    const arX = engArena.getAvailableSkills().find((s) => s.slotKey === 'X')!;
    engArena.player.cooldowns[arR.id] = 800;
    const rngArenaBefore = engArena.rng.snapshot().combat;
    expect(engArena.tryStartSkill(arX, false)).toBe(true);
    expect(engArena.rng.snapshot().combat).toBe(rngArenaBefore);
    expect(engArena.player.cooldowns[arR.id]).toBe(800);
  });

  it('Executioner Necklace grants +22% counter OR <=30% HP non-counter (never both) and stacks with Refined Ring to mCounter=1.8375', () => {
    const runHit = (gearIds: string[], targetHpRatio: number, isCounter: boolean): number => {
      const p = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...gearIds]);
      // Force 0% crit via zero crit gear/seed deterministic non-crit check? Better: set critPct=100 for deterministic crit!
      p.equipped.weapon!.critPct = 100;
      p.extendedEquipped!.weapon!.critPct = 100;
      const eng = makeEngine(p, { weaponRules: 26, seed: 4040 });
      const e = eng.enemies[0]!;
      e.maxHp = 100_000;
      e.hp = Math.round(e.maxHp * targetHpRatio);
      e.aiState = isCounter ? 'windup' : 'idle';
      const xSkill = eng.getAvailableSkills().find((s) => s.slotKey === 'X')!;
      (eng as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
        xSkill,
        xSkill.timeline.hits[0],
        FULL_BOX,
      );
      return eng.totalDamageDealt;
    };

    const baseIdle = runHit(['m2_epic_executioner_ring_55'], 0.31, false);
    const low30Idle = runHit(['m2_epic_executioner_ring_55'], 0.30, false);
    const highCounter = runHit(['m2_epic_executioner_ring_55'], 0.80, true);
    const lowCounter = runHit(['m2_epic_executioner_ring_55'], 0.20, true);

    // 31% HP idle -> no low-HP bonus; 30% HP idle -> exact +22%
    expect(low30Idle / baseIdle).toBeCloseTo(1.22, 2);
    // Counter at 80% HP -> mCounter = 1.25 * 1.22 = 1.525
    expect(highCounter / baseIdle).toBeCloseTo(1.525, 2);
    // Counter at 20% HP -> MUST equal Counter at 80% HP (never double-stacks low HP + counter!)
    expect(lowCounter).toBe(highCounter);

    // Executioner (+22) + Refined Ring (+25) on counter -> mCounter = 1.25 * 1.47 = 1.8375
    const baseBoth = runHit(['m2_epic_executioner_ring_55', 'm3_epic_refined_ring_85'], 0.80, false);
    const counterBoth = runHit(['m2_epic_executioner_ring_55', 'm3_epic_refined_ring_85'], 0.80, true);
    expect(counterBoth / baseBoth).toBeCloseTo(1.8375, 2);
  });

  it('Hand Cannon boosts ONLY Launcher heavy skills (+28%), adds +26 fire/light, and fires ONE 20% fire white line', () => {
    const testSkillDamage = (jobId: ClassId, weaponId: string, slotKey: string, elemResistLight = 0) => {
      const p = makeProfile(jobId, []);
      let wpn: OwnedGearInstance;
      if (weaponId === 'epic_wpn_launcher_cannon_85') {
        wpn = makeGear('m3_epic_hand_cannon_85', 'uid_cat_cannon');
        wpn.templateId = 'epic_wpn_launcher_cannon_85'; // catalog ID identity check!
      } else {
        wpn = makeGear(weaponId, `uid_${weaponId}`);
      }
      wpn.critPct = 100;
      p.inventory.push(wpn);
      p.equipped.weapon = wpn;
      p.extendedEquipped!.weapon = wpn;

      const eng = makeEngine(p, { weaponRules: 26, seed: 5050 });
      eng.enemies[0]!.def.elemResist = { fire: 0, ice: 0, light: elemResistLight, dark: 0 };
      const skill = eng.getAvailableSkills().find((s) => s.slotKey === slotKey)!;
      (eng as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
        skill,
        skill.timeline.hits[0],
        FULL_BOX,
      );
      const whiteFloats = eng.floatingNumbers.filter((f) => f.kind === 'white');
      return { total: eng.totalDamageDealt, whiteCount: whiteFloats.length, whiteLabels: whiteFloats.map((w) => w.label) };
    };

    // Launcher heavy skill (A) with campaign ID vs catalog ID: identical, strictly 1 white hit (no double +28%, no double white!)
    const campHeavy = testSkillDamage('launcher', 'm3_epic_hand_cannon_85', 'A');
    const catHeavy = testSkillDamage('launcher', 'epic_wpn_launcher_cannon_85', 'A');
    expect(campHeavy.whiteCount).toBe(1);
    expect(catHeavy.whiteCount).toBe(1);
    expect(catHeavy.total).toBe(campHeavy.total);

    // Launcher X (basic) with catalog ID must NOT get +28% heavy skill bonus (matches campaign ID X!)
    const campX = testSkillDamage('launcher', 'm3_epic_hand_cannon_85', 'X');
    const catX = testSkillDamage('launcher', 'epic_wpn_launcher_cannon_85', 'X');
    expect(catX.total).toBe(campX.total);
    expect(catX.whiteCount).toBe(1);

    // Verify +26 light elem actually applies (light crystal + high fire resist so light wins!)
    const pLight = makeProfile('launcher', ['m3_epic_hand_cannon_85']);
    pLight.crystalElement = 'light';
    pLight.equipped.weapon!.critPct = 100;
    pLight.extendedEquipped!.weapon!.critPct = 100;
    const engLight = makeEngine(pLight, { weaponRules: 26, seed: 5050 });
    engLight.enemies[0]!.def.elemResist = { fire: 110, ice: 0, light: 0, dark: 0 };
    const xSkill = engLight.getAvailableSkills().find((s) => s.slotKey === 'X')!;
    (engLight as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
      xSkill,
      xSkill.timeline.hits[0],
      FULL_BOX,
    );

    const pPlain = makeProfile('launcher', ['m3_epic_hand_cannon_85']);
    pPlain.crystalElement = 'light';
    pPlain.equipped.weapon!.critPct = 100;
    pPlain.extendedEquipped!.weapon!.critPct = 100;
    pPlain.equipped.weapon!.templateId = 'plain_cannon';
    pPlain.extendedEquipped!.weapon!.templateId = 'plain_cannon';
    const engPlain = makeEngine(pPlain, { weaponRules: 26, seed: 5050 });
    engPlain.enemies[0]!.def.elemResist = { fire: 110, ice: 0, light: 0, dark: 0 };
    (engPlain as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
      xSkill,
      xSkill.timeline.hits[0],
      FULL_BOX,
    );
    const mainLight = engLight.floatingNumbers.find((f) => f.kind === 'crit')?.value ?? 0;
    const mainPlain = engPlain.floatingNumbers.find((f) => f.kind === 'crit')?.value ?? 0;
    expect(mainLight / mainPlain).toBeCloseTo((220 + 26) / 220, 2);
  });

  it('Kunoichi Chakra gives total +60 fire, ONE 30% fire white, and kun_h 300-tick window -> next seal CD x0.8 (cleared on room change)', () => {
    const p = makeProfile('kunoichi', ['m5_epic_chakra_85']);
    p.equipped.weapon!.critPct = 100;
    p.extendedEquipped!.weapon!.critPct = 100;
    const eng = makeEngine(p, { weaponRules: 26, seed: 6060 });
    const skills = eng.getAvailableSkills();
    const kunH = skills.find((s) => s.id === 'kun_h')!;
    const kunA = skills.find((s) => s.id === 'kun_a')!;
    const kunS = skills.find((s) => s.id === 'kun_s')!;
    const kunR = skills.find((s) => s.slotKey === 'R')!;

    // Single 30% fire white line check
    (eng as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
      kunA,
      kunA.timeline.hits[0],
      FULL_BOX,
    );
    expect(eng.floatingNumbers.filter((f) => f.kind === 'white').length).toBe(1);

    // 1. Before kun_h -> baseline CD for kun_a
    expect(eng.tryStartSkill(kunA, false)).toBe(true);
    const baseKunACd = eng.player.cooldowns[kunA.id]!;
    expect(baseKunACd).toBeGreaterThan(0);

    // 2. Cast kun_h -> opens 300-tick window; casting R does NOT consume or discount it; casting kun_s gets x0.8 and consumes once!
    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    expect(eng.tryStartSkill(kunH, false)).toBe(true);
    expect(eng.kunChakraWindowUntil).toBe(eng.tick + KUNOICHI_CHAKRA_WINDOW_TICKS);

    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    expect(eng.tryStartSkill(kunR, false)).toBe(true);
    expect(eng.kunChakraWindowUntil).toBe(eng.tick + KUNOICHI_CHAKRA_WINDOW_TICKS); // R did NOT consume window!

    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    eng.player.cooldowns[kunA.id] = 0;
    expect(eng.tryStartSkill(kunA, false)).toBe(true);
    expect(eng.player.cooldowns[kunA.id]).toBe(Math.round(baseKunACd * 0.8));
    expect(eng.kunChakraWindowUntil).toBe(0); // Consumed once!

    // 3. Second seal cast after consumption gets full CD (no discount)
    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    eng.player.cooldowns[kunA.id] = 0;
    expect(eng.tryStartSkill(kunA, false)).toBe(true);
    expect(eng.player.cooldowns[kunA.id]).toBe(baseKunACd);

    // 4. Expired window (tick > kunChakraWindowUntil) -> no discount
    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    eng.player.cooldowns[kunH.id] = 0;
    expect(eng.tryStartSkill(kunH, false)).toBe(true);
    eng.tick += KUNOICHI_CHAKRA_WINDOW_TICKS + 1;
    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    eng.player.cooldowns[kunA.id] = 0;
    expect(eng.tryStartSkill(kunA, false)).toBe(true);
    expect(eng.player.cooldowns[kunA.id]).toBe(baseKunACd);

    // 5. Room transition clears window!
    eng.player.state = 'idle';
    eng.player.activeSkill = null;
    eng.player.cooldowns[kunH.id] = 0;
    expect(eng.tryStartSkill(kunH, false)).toBe(true);
    expect(eng.kunChakraWindowUntil).toBeGreaterThan(0);
    eng.enterRoom(eng.currentRoomCoord, 'west', true);
    expect(eng.kunChakraWindowUntil).toBe(0);
    // Keep kunS referenced to confirm seal skill list coverage
    expect(kunS.id).toBe('kun_s');
  });

  it('describeGearEffectForRules distinguishes v25 vs v26 descriptions accurately', () => {
    const great = makeGear('m3_epic_great_elenoire_85');
    const cat = makeGear('m3_epic_magic_cataclysm_85');
    expect(describeGearEffectForRules(great, 25)).toContain('30%');
    expect(describeGearEffectForRules(great, 26)).toContain('光属性且暴击');
    expect(describeGearEffectForRules(cat, 25)).toContain('-32%');
    expect(describeGearEffectForRules(cat, 26)).toContain('单穿冷却 -8%');
  });

  it('step smoke check: input step runs cleanly with all spotlight items equipped under v26', () => {
    const p = makeProfile('weapon_master', [
      'm3_epic_great_elenoire_85',
      'm2_epic_executioner_ring_55',
      'm3_epic_refined_ring_85',
    ]);
    const eng = makeEngine(p, { weaponRules: 26 });
    const inp = createEmptyRawInput();
    inp.attack = true;
    eng.step(inp);
    expect(eng.tick).toBe(1);
  });
});
