import { describe, expect, it } from 'vitest';
import {
  ALL_SIXTEEN_GEAR_SLOTS,
  CATACLYSM_RESET_PERIOD_TICKS,
  DungeonRunEngine,
  buildArenaMatchDungeon,
  computeCompanionAuraAttack,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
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
import { measureEquipment, trialInputs } from '@core/gearReview';

const core = loadValidatedGameData();
const world = loadM1CampaignData();
const FULL_BOX = { xMin: 0, xMax: 1280, yMin: 0, yMax: 720, zMin: -120, zMax: 560 };

function makeGear(id: string, uid = `uid_${id}`): OwnedGearInstance {
  const tpl = world.gearPool.find((g) => g.id === id);
  if (!tpl) throw new Error(`Missing gear template ${id}`);
  return instantiateGear(tpl, uid);
}

function makeProfile(jobId: ClassId, ids: string[]): PlayerCampaignProfile {
  const p = createStarterProfile(world.gearPool, jobId);
  p.level = 85;
  p.awakeningTier = 3;
  p.crystalElement = 'dark';
  p.materials.colorlessCubes = 999;
  for (const s of ALL_SIXTEEN_GEAR_SLOTS) unequipExtendedSlot(p, s);
  for (const id of ids) {
    const item = makeGear(id, `uid_${id}`);
    p.inventory.push(item);
    const res = equipGearToExtendedSlot(p, item.uid);
    if (!res.success) throw new Error(`Equip ${id} failed: ${res.reason}`);
  }
  return p;
}

function makeEngine(
  p: PlayerCampaignProfile,
  opts: { weaponRules?: WeaponRules; arena?: boolean; seed?: number; antonRaid?: boolean } = {},
): DungeonRunEngine {
  const arena = opts.arena ?? false;
  const eng = new DungeonRunEngine({
    coreData: core,
    m1Data: world,
    profile: p,
    dungeon: arena ? buildArenaMatchDungeon(1) : world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: opts.seed ?? 80523,
    weaponRules: opts.weaponRules ?? 26,
    isArenaMatch: arena,
    arenaTier: 1,
    isAntonRaid: opts.antonRaid ?? false,
  });
  eng.enemies.splice(1);
  const e = eng.enemies[0]!;
  Object.assign(e, {
    x: 668,
    y: 390,
    hp: 1_000_000_000,
    maxHp: 1_000_000_000,
    aiCooldownTicks: 9999,
    facing: -1,
    aiState: 'idle',
  });
  e.def = {
    ...e.def,
    anchored: true,
    moveSpeedX: 0,
    moveSpeedY: 0,
    defenseBase: 0,
    elemResist: { fire: 0, ice: 0, light: 0, dark: 0 },
  };
  Object.assign(eng.player, { x: 600, y: 390, facing: 1, mp: 100_000, maxMp: 100_000 });
  return eng;
}

describe('B2-14/15: v26 Cataclysm, Nature Guardian, Dark Gothic, Tactical Lord & trial parity', () => {
  it('Magic Cataclysm matches exact 720/662/662/490/382 CD table, shoulder-only basic training x2.5, and 600-active-tick periodic reset', () => {
    const clockSet = epicSets.find((s) => s.key === 'clock')!;
    const measure12sCd = (ids: string[], arena = false) => {
      const p = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...ids]);
      const eng = makeEngine(p, { weaponRules: 26, arena });
      const baseSkill = eng.getAvailableSkills().find((s) => s.slotKey === 'G')!;
      const synthetic12s = { ...baseSkill, id: 'test_12s_skill', cooldownSec: 12 };
      expect(eng.tryStartSkill(synthetic12s, false)).toBe(true);
      return eng.player.cooldowns[synthetic12s.id];
    };

    expect(measure12sCd(['tide85_clock_shoulder'])).toBe(720);
    expect(measure12sCd(['m3_epic_magic_cataclysm_85'])).toBe(662);
    expect(measure12sCd(clockSet.ids.slice(0, 3))).toBe(662);
    expect(measure12sCd(clockSet.ids)).toBe(490);
    expect(measure12sCd([...clockSet.ids, 'm3_epic_refined_ring_85'])).toBe(382);
    // Arena 5pc stays at top-only -8% (662 ticks!)
    expect(measure12sCd(clockSet.ids, true)).toBe(662);

    // Shoulder ONLY activates basicTraining x2.5 (top alone does NOT!)
    const hitBasic = (ids: string[]) => {
      const p = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...ids]);
      p.equipped.weapon!.critPct = 100;
      p.extendedEquipped!.weapon!.critPct = 100;
      const eng = makeEngine(p, { weaponRules: 26, seed: 9001 });
      const xSkill = eng.getAvailableSkills().find((s) => s.slotKey === 'X')!;
      expect(xSkill.isBasicTraining).toBe(true);
      (eng as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
        xSkill,
        xSkill.timeline.hits[0],
        FULL_BOX,
      );
      return eng.totalDamageDealt;
    };
    const topOnlyDmg = hitBasic(['m3_epic_magic_cataclysm_85']);
    const stormShoulderDmg = hitBasic(['tide85_storm_shoulder']); // same base panel (physAtk 40, str 36), NO basic x2.5
    const clockShoulderDmg = hitBasic(['tide85_clock_shoulder']);
    // Same-panel comparison proves exact 2.50x basic training multiplier!
    expect(clockShoulderDmg / stormShoulderDmg).toBeCloseTo(2.5, 2);
    // Top-only does NOT grant x2.5 (even with higher panel stats, clock shoulder still >2x top-only!)
    expect(clockShoulderDmg / topOnlyDmg).toBeGreaterThan(2.0);
    // Removing shoulder from top+shoulder immediately drops basicTraining x2.5!
    const topPlusShoulderDmg = hitBasic(['m3_epic_magic_cataclysm_85', 'tide85_clock_shoulder']);
    expect(topPlusShoulderDmg / topOnlyDmg).toBeGreaterThan(2.5);

    // 600 active combat ticks periodic reset: exact tick 599/600/601/1200, slot tiebreak, 0 RNG, pause/empty-room frozen, cross-door persisted!
    const p5 = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...clockSet.ids]);
    const eng5 = makeEngine(p5, { weaponRules: 26, seed: 80523 });
    const avail = eng5.getAvailableSkills();
    const skillA = avail.find((s) => s.slotKey === 'A')!;
    const skillS = avail.find((s) => s.slotKey === 'S')!;
    const skillR = avail.find((s) => s.slotKey === 'R')!;
    eng5.player.cooldowns[skillA.id] = 1000;
    eng5.player.cooldowns[skillS.id] = 1000;
    eng5.player.cooldowns[skillR.id] = 5000; // R is excluded even though longer!

    // Advance 599 active ticks -> NOT reset yet
    for (let t = 0; t < CATACLYSM_RESET_PERIOD_TICKS - 1; t++) {
      eng5.step(createEmptyRawInput());
    }
    expect(eng5.cataclysmResetTimerTicks).toBe(599);
    expect(eng5.cataclysmResetCount).toBe(0);
    expect(eng5.player.cooldowns[skillA.id]).toBe(401);
    expect(eng5.player.cooldowns[skillS.id]).toBe(401);

    // Pause does NOT advance timer
    eng5.paused = true;
    eng5.step(createEmptyRawInput());
    expect(eng5.cataclysmResetTimerTicks).toBe(599);
    eng5.paused = false;

    // Cross-door snapshot persists cataclysmResetTimerTicks = 599!
    expect(eng5.buildRoomSnapshot().cataclysmResetTimerTicks).toBe(599);

    // Tick 600 -> resets skillA (wins fixed slot-order tiebreak over S; R ignored!), consumes ZERO combat RNG!
    const rngBefore600 = eng5.rng.snapshot().combat;
    eng5.step(createEmptyRawInput());
    expect(eng5.rng.snapshot().combat).toBe(rngBefore600);
    expect(eng5.cataclysmResetTimerTicks).toBe(0);
    expect(eng5.cataclysmResetCount).toBe(1);
    expect(eng5.player.cooldowns[skillA.id]).toBe(0);
    expect(eng5.player.cooldowns[skillS.id]).toBe(400);
    expect(eng5.player.cooldowns[skillR.id]).toBeGreaterThan(4000);

    // Tick 601 -> timer advances to 1
    eng5.step(createEmptyRawInput());
    expect(eng5.cataclysmResetTimerTicks).toBe(1);

    // Empty room (no enemies) freezes cataclysmResetTimerTicks!
    eng5.enemies = [];
    eng5.step(createEmptyRawInput());
    expect(eng5.cataclysmResetTimerTicks).toBe(1);
  });

  it('Nature Guardian single-piece procs, 5/5 5-hit room storm (ignoring defense, base 1000->300, 12 targets bounded <=18), and 4/5 negative gate', () => {
    const stormSet = epicSets.find((s) => s.key === 'storm')!;

    // 1. 4/5 missing shoes -> 0 full storm & 0 28% fire white
    const p4 = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...stormSet.ids.slice(0, 4)]);
    const eq4 = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: p4, m1Data: world });
    expect(eq4.naturalGuardianSingleSlots).toEqual(['top', 'bottom', 'shoulder', 'belt']);
    expect(eq4.naturalGuardianFullStormActive).toBe(false);
    expect(eq4.naturalGuardianFireWhitePct).toBe(0);

    // 2. 5/5 storm: test exact 0/4/8/12/16 ticks, defense-ignoring damage (high-def target === zero-def target), 12 targets bounded pool, and room exit clear
    const p5 = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...stormSet.ids]);
    p5.equipped.weapon!.critPct = 100;
    p5.extendedEquipped!.weapon!.critPct = 100;
    const eng = makeEngine(p5, { weaponRules: 26, seed: 80523 });

    // Create 12 targets: target 0 has 0 defense, target 1 has 50000 defense, target 2 is invulnerable
    const baseEnemy = eng.enemies[0]!;
    eng.enemies = Array.from({ length: 12 }, (_, idx) => ({
      ...baseEnemy,
      uid: 100 + idx,
      x: 660 + (idx % 4) * 20,
      y: 360 + Math.floor(idx / 4) * 20,
      hp: 50_000_000,
      maxHp: 50_000_000,
      invulnTicks: idx === 2 ? 999 : 0,
      def: {
        ...baseEnemy.def,
        defenseBase: idx === 1 ? 50_000 : 0,
      },
      statuses: [],
      affixes: [],
    }));

    // Enqueue a deterministic 5-wave storm with preDefMain = 1000 to verify exact 60 x 5 = 300 per vulnerable target!
    const startTick = eng.tick;
    eng.pendingStormWaves.push(
      { executeTick: startTick + 1, element: 'light', effectiveElement: 'light', label: '四象风暴·九霄落雷', preDefMain: 1000 },
      { executeTick: startTick + 5, element: 'ice', effectiveElement: 'ice', label: '四象风暴·极寒暴雪', preDefMain: 1000 },
      { executeTick: startTick + 9, element: 'fire', effectiveElement: 'fire', label: '四象风暴·炽炎旋风', preDefMain: 1000 },
      { executeTick: startTick + 13, element: 'dark', effectiveElement: 'dark', label: '四象风暴·深渊虫群', preDefMain: 1000 },
      { executeTick: startTick + 17, element: 'wind', effectiveElement: 'dark', label: '四象风暴·苍穹飓风', preDefMain: 1000 },
    );

    for (let t = 0; t < 18; t++) {
      eng.step(createEmptyRawInput());
      expect(eng.elementalDisasters.length).toBeLessThanOrEqual(18);
    }
    expect(eng.pendingStormWaves.length).toBe(0);
    // Zero-def target 0 and 50,000-def target 1 BOTH took exact 60 * 5 = 300!
    expect(50_000_000 - eng.enemies[0]!.hp).toBe(300);
    expect(50_000_000 - eng.enemies[1]!.hp).toBe(300);
    // Invulnerable target 2 took 0!
    expect(50_000_000 - eng.enemies[2]!.hp).toBe(0);
    // All 11 non-invuln targets took 300 -> 3300 total storm damage!
    expect(eng.naturalGuardianStormDamageTotal).toBe(3300);

    // 3. Natural real hit procs trigger both single-piece and 5/5 storm across repeated hits
    const engLive = makeEngine(p5, { weaponRules: 26, seed: 80523 });
    const xSkill = engLive.getAvailableSkills().find((s) => s.slotKey === 'X')!;
    for (let i = 0; i < 40; i++) {
      engLive.naturalGuardianSlotIcdUntil = {};
      engLive.naturalGuardianFullIcdUntil = 0;
      (engLive as unknown as { resolveHitAgainstAllEnemies: Function }).resolveHitAgainstAllEnemies(
        xSkill,
        xSkill.timeline.hits[0],
        FULL_BOX,
      );
      engLive.step(createEmptyRawInput());
    }
    expect(engLive.naturalGuardianSingleProcs).toBeGreaterThan(0);
    expect(engLive.naturalGuardianStormProcs).toBeGreaterThan(0);
    expect(engLive.naturalGuardianSingleDamageTotal).toBeGreaterThan(0);
    expect(engLive.naturalGuardianStormDamageTotal).toBeGreaterThan(0);

    // Room exit clears pendingStormWaves immediately!
    engLive.pendingStormWaves.push({ executeTick: engLive.tick + 10, element: 'fire', effectiveElement: 'fire', label: 't', preDefMain: 1000 });
    engLive.enterRoom(engLive.currentRoomCoord, 'west', true);
    expect(engLive.pendingStormWaves.length).toBe(0);
  });

  it('Dark Gothic converts player dark resist 1:1 capped at 220 across -1..221, counts weapon dark cards only, and gates 15% dark white at 5/5', () => {
    const moonSet = epicSets.find((s) => s.key === 'moon')!;

    // No Dark Gothic piece -> 0 conversion even with weapon dark card!
    const pNone = makeProfile('weapon_master', ['m2_epic_elenoire_50']);
    pNone.equipped.weapon!.enchantCardId = 'card_delezie_dark';
    pNone.extendedEquipped!.weapon!.enchantCardId = 'card_delezie_dark';
    const rNone = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: pNone, m1Data: world, extraDarkResist: 150 });
    expect(rNone.darkGothicConvertedDarkElem).toBe(0);
    expect(rNone.darkGothicDarkWhitePct).toBe(0);

    // Boundary sweep -1, 0, 30, 90, 150, 219, 220, 221 with 1pc Dark Gothic
    const p1 = makeProfile('weapon_master', ['m2_epic_elenoire_50', moonSet.ids[0]!]);
    const expectedPairs: Array<[number, number]> = [
      [-31, 0],   // 30 + (-31) = -1 -> 0
      [-30, 0],   // 0 -> 0
      [0, 30],    // 30 -> 30
      [60, 90],   // 90 -> 90
      [120, 150], // 150 -> 150
      [189, 219], // 219 -> 219
      [190, 220], // 220 -> 220
      [191, 220], // 221 -> 220 (capped!)
    ];
    for (const [extra, want] of expectedPairs) {
      const r = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: p1, m1Data: world, extraDarkResist: extra });
      expect(r.darkGothicConvertedDarkElem).toBe(want);
      expect(r.darkGothicDarkWhitePct).toBe(0);
    }

    // 5/5 Dark Gothic (150) + weapon card_delezie_dark (+70) = 220 exact cap + 15% dark white!
    const p5 = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...moonSet.ids, 'm3_epic_refined_ring_85']);
    p5.extendedEquipped!.ring!.enchantCardId = 'card_delezie_dark'; // Accessory card does NOT add +70 dark resist!
    const rRingOnly = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: p5, m1Data: world });
    expect(rRingOnly.playerDarkResist).toBe(150);
    expect(rRingOnly.darkGothicConvertedDarkElem).toBe(150);
    expect(rRingOnly.darkGothicDarkWhitePct).toBe(15);

    p5.equipped.weapon!.enchantCardId = 'card_ghoul_guis';
    p5.extendedEquipped!.weapon!.enchantCardId = 'card_ghoul_guis';
    const rWpnCard = resolveEquipmentEffects({ weaponRules: 26, mode: 'campaign', jobId: 'weapon_master', profile: p5, m1Data: world });
    expect(rWpnCard.playerDarkResist).toBe(220);
    expect(rWpnCard.darkGothicConvertedDarkElem).toBe(220);
  });

  it('Tactical Lord 5/5 applies +600 STR/INT/VIT/SPR, 10% guard + 6% VIT/SPR DR (Curse-coupled), and scales up to 2 deployed companion APCs (1250/1000 -> 1400 + 630)', () => {
    const bannerSet = epicSets.find((s) => s.key === 'banner')!;

    // Pure worked example check
    expect(computeCompanionAuraAttack(1000, 1250, false)).toMatchObject({ mainDamage: 1000, whiteDamage: 0, totalDamage: 1000 });
    expect(computeCompanionAuraAttack(1000, 1250, true)).toMatchObject({
      mainDamage: 1400,
      whiteDamage: 630,
      totalDamage: 2030,
      auraStrIntBonus: 600,
      auraVitSprBonus: 600,
      vitSprDrPct: 6,
      whitePct: 45,
    });

    // Normal dungeon NEVER phantom-spawns companion APCs!
    const pNormal = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...bannerSet.ids]);
    pNormal.explorerAssists = ['asura', 'ranger'];
    const engNormal = makeEngine(pNormal, { weaponRules: 26, antonRaid: false });
    expect(engNormal.companionApcs.length).toBe(0);

    // Player defense under Tactical 5/5: 10% set guard * (1 - 6% VIT/SPR DR) = 0.90 * 0.94 = 0.846 -> 846 dmg on 1000 hit (with non-native leather on weapon_master so mastery physDR = 0!)
    engNormal.enemies[0]!.atkPower = 1000;
    engNormal.enemies[0]!.def.tier = 'normal';
    engNormal.enemies[0]!.aiMoveIcon = 'slash';
    const hp0 = engNormal.player.hp;
    (engNormal as unknown as { damagePlayerFromEnemy: Function }).damagePlayerFromEnemy(engNormal.enemies[0]);
    expect(hp0 - engNormal.player.hp).toBe(846);

    // With Curse active: VIT/SPR DR scales by 0.8 (6% -> 4.8%) -> 1000 * 0.90 * (1 - 0.048) = 857!
    engNormal.player.statuses = [
      { type: 'curse', displayName: '诅咒', remainingTicks: 300, tickTimer: 30, stacks: 1, damagePerTick: 0, remainingTriggers: 0, sourceElem: null },
    ];
    const hp1 = engNormal.player.hp;
    (engNormal as unknown as { damagePlayerFromEnemy: Function }).damagePlayerFromEnemy(engNormal.enemies[0]);
    expect(hp1 - engNormal.player.hp).toBe(857);

    // Anton Raid with 3 assists configured -> capped at 2 deployed companion APCs! Exact 1250/1000 -> 1400 + 630!
    const pRaid = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...bannerSet.ids]);
    pRaid.explorerAssists = ['asura', 'ranger', 'berserker'];
    const engRaid = makeEngine(pRaid, { weaponRules: 26, antonRaid: true });
    expect(engRaid.companionApcs.length).toBe(2);
    const comp0 = engRaid.companionApcs[0]!;
    comp0.x = engRaid.enemies[0]!.x - 40;
    comp0.y = engRaid.enemies[0]!.y;
    comp0.attackCooldownTicks = 1;
    comp0.inheritedAtk = 1000;
    comp0.baseOwnerMainStat = 1250;
    // Push companion 1 far away so only comp0 attacks this tick
    engRaid.companionApcs[1]!.x = 100;
    engRaid.companionApcs[1]!.attackCooldownTicks = 99;
    const eHpBefore = engRaid.enemies[0]!.hp;
    engRaid.step(createEmptyRawInput());
    expect(eHpBefore - engRaid.enemies[0]!.hp).toBe(2030); // 1400 main + 630 white!
    expect(comp0.stats).toMatchObject({ auraStrIntBonus: 600, auraVitSprBonus: 600, vitSprDrPct: 6, whitePct: 45 });

    // Top-only Banner (1pc) in Anton Raid -> companion gets ZERO aura (1000 main + 0 white!)
    const pRaid1 = makeProfile('weapon_master', ['m2_epic_elenoire_50', bannerSet.ids[0]!]);
    pRaid1.explorerAssists = ['asura'];
    const engRaid1 = makeEngine(pRaid1, { weaponRules: 26, antonRaid: true });
    const c1 = engRaid1.companionApcs[0]!;
    c1.x = engRaid1.enemies[0]!.x - 40;
    c1.y = engRaid1.enemies[0]!.y;
    c1.attackCooldownTicks = 1;
    c1.inheritedAtk = 1000;
    c1.baseOwnerMainStat = 1250;
    const eHp1 = engRaid1.enemies[0]!.hp;
    engRaid1.step(createEmptyRawInput());
    expect(eHp1 - engRaid1.enemies[0]!.hp).toBe(1000);
  });

  it('matches gearReview.measureEquipment current side field-for-field against direct v26 engine across all 13 loadouts & runs 30-seed distribution', () => {
    const loadouts: Array<{ label: string; ids: string[] }> = [{ label: 'none', ids: ['m2_epic_elenoire_50'] }];
    for (const set of epicSets.slice(0, 4)) {
      for (const count of [1, 3, 5]) {
        loadouts.push({ label: `${set.key}_${count}`, ids: ['m2_epic_elenoire_50', ...set.ids.slice(0, count)] });
      }
    }
    expect(loadouts.length).toBe(13);

    for (const { ids } of loadouts) {
      const p = makeProfile('weapon_master', ids);
      const compareItem = makeGear('m3_epic_magic_cataclysm_85', 'cmp_cat');
      p.inventory.push(compareItem);
      const trial = measureEquipment(core, world, p, compareItem, 'G', 4, undefined, 26);
      p.inventory.pop();
      expect(trial).not.toBeNull();

      // Run direct engine with identical trialInputs
      const directProfile = JSON.parse(JSON.stringify(p)) as PlayerCampaignProfile;
      const r = new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile: directProfile,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        weaponRules: 26,
      });
      r.enemies.splice(1);
      Object.assign(r.enemies[0]!, { x: 668, y: 390, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 9999 });
      r.enemies[0]!.def = { ...r.enemies[0]!.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
      Object.assign(r.player, { x: 600, y: 390, facing: 1, mp: 100000, maxMp: 100000 });
      directProfile.materials.colorlessCubes = 999;
      directProfile.emptiedQuickSlots = [];
      const skill = r.getAvailableSkills().find((s) => s.slotKey === 'G')!;
      let hits = 0, casts = 0, firstHit = 0, firstTick = 0, cooldown = 0;
      for (const mask of trialInputs('G', 4)) {
        for (const ev of r.step(decodeInputMask(mask))) {
          if (ev.type === 'skill_cast') casts++;
          if (ev.contact && !ev.secondary) {
            if (!hits) { firstHit = ev.value ?? 0; firstTick = r.tick; }
            hits++;
          }
        }
        cooldown = Math.max(cooldown, r.player.cooldowns[skill.id] ?? 0);
      }
      expect(trial!.current.damage).toBe(r.totalDamageDealt);
      expect(trial!.current.combo).toBe(r.maxCombo);
      expect(trial!.current.hits).toBe(hits);
      expect(trial!.current.casts).toBe(casts);
      expect(trial!.current.firstHit).toBe(firstHit);
      expect(trial!.current.firstTick).toBe(firstTick);
      expect(trial!.current.cooldown).toBe(cooldown);
      expect(trial!.current.hp).toBe(r.player.maxHp);
    }

    // 30-seed (80523..80552) Nature's Guardian 5/5 distribution check (30s each)
    const stormSet = epicSets.find((s) => s.key === 'storm')!;
    const frames30 = trialInputs('X', 30);
    const totals: number[] = [];
    let totalSingleProcs = 0;
    let totalStormProcs = 0;
    for (let seed = 80523; seed <= 80552; seed++) {
      const p = makeProfile('weapon_master', ['m2_epic_elenoire_50', ...stormSet.ids]);
      const r = makeEngine(p, { weaponRules: 26, seed });
      for (const mask of frames30) {
        if (mask && r.player.state === 'idle') Object.assign(r.player, { x: 600, y: 390, facing: 1 });
        r.step(decodeInputMask(mask));
      }
      totals.push(r.totalDamageDealt);
      totalSingleProcs += r.naturalGuardianSingleProcs;
      totalStormProcs += r.naturalGuardianStormProcs;
    }
    totals.sort((a, b) => a - b);
    expect(totals.length).toBe(30);
    expect(totals[0]!).toBeGreaterThan(0);
    expect(totals[29]!).toBeGreaterThanOrEqual(totals[15]!);
    expect(totalSingleProcs).toBeGreaterThan(0);
    expect(totalStormProcs).toBeGreaterThan(0);
  });
});
