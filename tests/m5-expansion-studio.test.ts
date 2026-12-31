import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  applyStudioSkillOverride,
  cloneSkillDefinition,
  completeCurriculumDrill,
  createDefaultStudioHitEvent,
  createEmptyRawInput,
  createStarterProfile,
  exportStudioSkillJson,
  importStudioSkillJson,
  instantiateGear,
  loadCurriculum71,
  loadM1CampaignData,
  loadValidatedGameData,
  markCurriculumDrillVerified,
  resetStudioSkillToCanonical,
  switchActiveLineageClass,
  validateStudioSkillDraft,
  type ClassId,
  type SkillDefinition,
} from '@core/index';

describe('M5 Expansion Season (T1/T2 8 Classes), 71-Branch Curriculum & Visual Hitbox Studio', () => {
  const coreData = loadValidatedGameData();
  const m1Data = loadM1CampaignData();

  const EXPANSION_CLASSES: ClassId[] = [
    'sword_master',
    'vagabond',
    'demon_slayer',
    'rogue',
    'kunoichi',
    'dark_knight',
    'vanguard',
    'elven_knight',
  ];

  it('runs all 8 T1/T2 expansion classes cleanly in Dojo & Town with Gate 5 True Awakening link', () => {
    const sim35 = new CombatSimulation(coreData, 5001, 35);
    const sim = new CombatSimulation(coreData, 5001);
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.awakeningTier = 3;
    profile.clearedDungeons.push('gf_shadow_thunderland');

    for (const cid of EXPANSION_CLASSES) {
      sim35.switchClass(cid);
      expect(sim35.player.classId).toBe(cid);
      expect(sim35.classPack.skills).toHaveLength(14);
      sim.switchClass(cid);
      expect(sim.player.classId).toBe(cid);
      expect(sim.classPack.skills.length).toBeGreaterThanOrEqual(14);
      expect(new Set(sim.classPack.skills.map((s) => s.id)).size).toBe(sim.classPack.skills.length);
      expect(coreData.classPacks[cid].skills).toHaveLength(14);

      // Cast True Awakening (Y) with first-awakening link -> both Y and R go on cooldown while T remains free
      sim.trueAwakeningLink = 'first';
      const sY = sim.classPack.skills.find((s) => s.slotKey === 'Y')!;
      const sR = sim.classPack.skills.find((s) => s.slotKey === 'R')!;
      const sT = sim.classPack.skills.find((s) => s.slotKey === 'T')!;
      expect(sim.tryStartSkill(sY, false)).toBe(true);
      expect((sim.player.cooldowns[sY.id] ?? 0) > 0).toBe(true);
      expect((sim.player.cooldowns[sR.id] ?? 0) > 0).toBe(true);
      expect(sim.player.cooldowns[sT.id] ?? 0).toBe(0);

      // Town switch auto-equips allowed weapon archetype for all 8 expansion classes!
      const sw = switchActiveLineageClass(profile, cid, m1Data.gearPool);
      expect(sw.switched).toBe(true);
      expect(profile.jobId).toBe(cid);
    }
  });

  it('loads all 71 official branches across all 18 origins in Curriculum71 and settles drill completion idempotently', () => {
    const curriculum = loadCurriculum71();
    expect(curriculum.totalBranches).toBe(71);
    expect(curriculum.branches).toHaveLength(71);
    expect(curriculum.families).toHaveLength(18);

    const directPlayableCount = curriculum.branches.filter((b) => b.directPlayable).length;
    expect(directPlayableCount).toBe(71);
    expect(new Set(curriculum.branches.map(b=>b.playableClassId)).size).toBe(71);
    for (const b of curriculum.branches) {
      expect(coreData.classPacks[b.playableClassId]).toBeDefined();
      expect(b.signatureSkills.length).toBeGreaterThan(0);
    }

    const profile = createStarterProfile(m1Data.gearPool);
    const gold0 = profile.materials.gold;
    // P1-13: Claiming in Town without completing Dojo drill MUST be rejected!
    const unverified = completeCurriculumDrill(profile, curriculum.branches[0].id);
    expect(unverified.newlyCompleted).toBe(false);
    expect(profile.materials.gold).toBe(gold0);

    // After completing drill in Dojo -> claim succeeds once and repeats idempotently!
    expect(markCurriculumDrillVerified(profile, curriculum.branches[0].id)).toBe(true);
    const first = completeCurriculumDrill(profile, curriculum.branches[0].id);
    expect(first.newlyCompleted).toBe(true);
    expect(first.totalCompleted).toBe(1);
    expect(profile.materials.gold).toBe(gold0 + 8000);

    // Repeating completion is strictly idempotent
    const dup = completeCurriculumDrill(profile, curriculum.branches[0].id);
    expect(dup.newlyCompleted).toBe(false);
    expect(profile.materials.gold).toBe(gold0 + 8000);
  });

  it('validates, exports/imports, hot-applies & resets custom 3D Hitboxes in the Visual Hitbox Studio', () => {
    const backup = new Map<string, SkillDefinition>();
    const origSkill = coreData.classPacks.vagabond.skills.find((s) => s.slotKey === 'A')!;
    const draft = cloneSkillDefinition(origSkill);

    // 1. Reject invalid 3D hitbox & frame bounds cleanly
    const broken = cloneSkillDefinition(origSkill);
    broken.timeline.hits[0].hitbox.x = [300, 100]; // inverted xMin > xMax!
    broken.timeline.hits[0].hitbox.z = [-10, 80];  // below ground Z=0!
    broken.timeline.hits[0].activeTicks = [5, 999]; // exceeds totalTicks!
    const badRes = validateStudioSkillDraft(broken);
    expect(badRes.valid).toBe(false);
    expect(badRes.errors.length).toBeGreaterThanOrEqual(3);

    // 2. Edit valid expanded hitbox (reach X up to 480px) + higher multiplier + add 2nd hit segment
    draft.timeline.totalTicks = 42;
    draft.timeline.hits[0].hitbox.x = [-20, 480];
    draft.timeline.hits[0].percentValue = 3200;
    draft.timeline.hits.push(createDefaultStudioHitEvent(draft.timeline.totalTicks, draft.timeline.hits[0]));

    // JSON export -> import round-trip
    const jsonText = exportStudioSkillJson(draft);
    const imp = importStudioSkillJson(jsonText);
    expect(imp.valid).toBe(true);
    expect(imp.normalized?.timeline.hits).toHaveLength(2);

    // 3. Hot-apply into live CombatSimulation and prove long-range 420px hit lands!
    const applied = applyStudioSkillOverride(coreData, 'vagabond', imp.normalized!, backup);
    expect(applied.valid).toBe(true);

    const sim = new CombatSimulation(coreData, 5050);
    sim.switchClass('vagabond');
    sim.player.x = 300;
    sim.enemy.x = 700; // 400px apart (beyond original 210px reach, inside custom 480px reach!)
    sim.enemy.y = sim.player.y;
    const hpBefore = sim.enemy.hp;
    const editedSkill = sim.classPack.skills.find((s) => s.id === origSkill.id)!;
    expect(sim.tryStartSkill(editedSkill, false)).toBe(true);
    for (let t = 0; t < 44; t++) sim.step(createEmptyRawInput());
    expect(sim.enemy.hp).toBeLessThan(hpBefore);

    // 4. Reset back to canonical baseline cleanly
    const restored = resetStudioSkillToCanonical(coreData, 'vagabond', origSkill.id, backup);
    expect(restored).not.toBeNull();
    expect(coreData.classPacks.vagabond.skills.find((s) => s.id === origSkill.id)!.timeline.hits).toHaveLength(1);
    expect(coreData.classPacks.vagabond.skills.find((s) => s.id === origSkill.id)!.timeline.hits[0].hitbox.x[1]).toBe(
      origSkill.timeline.hits[0].hitbox.x[1]
    );
  });

  it('equips M5 expansion Epic weapons (Chakra & Halberd) in live DungeonRunEngine with full poise/hitstop & white damage', () => {
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.awakeningTier = 3;
    profile.clearedDungeons.push('gf_shadow_thunderland');
    switchActiveLineageClass(profile, 'vanguard', m1Data.gearPool);
    const halberdTpl = m1Data.gearPool.find((g) => g.id === 'm5_epic_halberd_85')!;
    profile.equipped.weapon = instantiateGear(halberdTpl, 'test_m5_halberd');

    const eng = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById['ps_grandine'],
      difficulty: 'normal',
      seed: 5100,
    });
    expect(eng.getWeaponHitstopBase()).toBe(9);
    expect(eng.getWeaponPoiseFactor()).toBe(1.32);

    const enemy = eng.enemies[0];
    eng.player.x = enemy.x - 50;
    eng.player.y = enemy.y;
    eng.player.facing = 1;
    const skA = eng.getAvailableSkills().find((s) => s.slotKey === 'A')!;
    const hp0 = enemy.hp;
    expect(eng.tryStartSkill(skA, false)).toBe(true);
    for (let t = 0; t < 25; t++) eng.step(createEmptyRawInput());
    expect(enemy.hp).toBeLessThan(hp0);
  });
});
