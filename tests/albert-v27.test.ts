import { describe, expect, it } from 'vitest';
import {
  ALBERT_STEAL_POOL,
  DungeonRunEngine,
  buildAlbertChallengeDungeon,
  canStartAlbertChallenge,
  completeAlbertChallenge,
  createEmptyRawInput,
  createStarterProfile,
  decodeInputMask,
  encodeInputMask,
  equipStealChoice,
  getLearnedStealSkills,
  getStealPoolForJob,
  hasAlbertStealEligibility,
  learnAlbertStealSkill,
  learnStealChoice,
  loadM1CampaignData,
  loadValidatedGameData,
  previewStealSlots,
  resolveStealRuntimeSkill,
  unequipStealChoice,
  type PlayableJobId,
  type RawInputState,
} from '@core/index';
import { chooseMentorTechnique } from '@core/combatChoices';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function stepMasked(engine: { step: (i: RawInputState) => unknown }, raw: RawInputState) {
  return engine.step(decodeInputMask(encodeInputMask(raw)));
}

describe('B3-15 · Lv.35 Albert Challenge & 5-Lineage Steal Skill System (v27)', () => {
  it('enforces Lv.35, job advancement, and active-run gating without touching Arena tier/tickets', () => {
    const p = createStarterProfile(m1Data.gearPool, 'weapon_master');
    p.level = 34;
    expect(canStartAlbertChallenge(p).ok).toBe(false);

    const novice = createStarterProfile(m1Data.gearPool, 'slayer_novice');
    novice.level = 35;
    expect(canStartAlbertChallenge(novice).ok).toBe(false);

    p.level = 35;
    const origArenaTier = p.arenaTier;
    expect(canStartAlbertChallenge(p).ok).toBe(true);

    // Challenge dungeon is standalone (0 exp/gold, dedicated id, 1 boss room)
    const dungeon = buildAlbertChallengeDungeon(m1Data);
    expect(dungeon.id).toBe('albert_steal_challenge');
    expect(dungeon.rooms).toHaveLength(1);

    // Quitting without victory leaves eligibility false!
    expect(hasAlbertStealEligibility(p)).toBe(false);

    // Completing challenge sets albertChallengePassed & stealSkillLearned without mutating Arena tier
    expect(completeAlbertChallenge(p)).toBe(true);
    expect(p.albertChallengePassed).toBe(true);
    expect(p.stealSkillLearned).toBe(true);
    expect(p.arenaTier).toBe(origArenaTier);
  });

  it('preserves backward compatibility for legacy stealSkillLearned characters (+6% & shift/reserve) while blocking new T0 bypass', () => {
    const freshT0 = createStarterProfile(m1Data.gearPool, 'berserker');
    freshT0.level = 40;
    // F08: New classic T0 character MUST NOT bypass Albert challenge via learnAlbertStealSkill!
    expect(learnAlbertStealSkill(freshT0)).toBe(false);
    expect(hasAlbertStealEligibility(freshT0)).toBe(false);

    // Pre-v27 legacy save already carrying stealSkillLearned = true retains full compatibility
    const legacy = createStarterProfile(m1Data.gearPool, 'berserker');
    legacy.level = 40;
    legacy.stealSkillLearned = true;
    expect(hasAlbertStealEligibility(legacy)).toBe(true);
    expect(chooseMentorTechnique(legacy, 'shift')).toBe(true);
    expect(legacy.stealSkillId).toBe('shift');
    expect(chooseMentorTechnique(legacy, 'reserve')).toBe(true);
    expect(legacy.stealSkillId).toBe('reserve');

    // Legacy character can immediately learn steal skills without re-challenging Albert!
    expect(learnStealChoice(legacy, 'steal_slayer_bremen').ok).toBe(true);
  });

  it('enforces 5-lineage pool (15 skills), excludes own branch & cross-lineage, caps at 2 learned & 1 equipped per preset', () => {
    expect(ALBERT_STEAL_POOL).toHaveLength(15);

    const wm = createStarterProfile(m1Data.gearPool, 'weapon_master');
    wm.level = 45;
    completeAlbertChallenge(wm);

    // Slayer pool for Weapon Master = 3 slayer steal skills (none owned by weapon_master)
    const wmPool = getStealPoolForJob('weapon_master');
    expect(wmPool).toHaveLength(3);

    // Berserker excludes own Bloodlust (2 remaining: Bremen + Wave)
    const bzPool = getStealPoolForJob('berserker');
    expect(bzPool.map((s) => s.id)).toEqual(['steal_slayer_bremen', 'steal_slayer_wave']);

    // Cross-lineage rejected!
    expect(learnStealChoice(wm, 'steal_gunner_rx78').ok).toBe(false);
    // Own-job rejected!
    const bz = createStarterProfile(m1Data.gearPool, 'berserker');
    bz.level = 45;
    completeAlbertChallenge(bz);
    expect(learnStealChoice(bz, 'steal_slayer_bloodlust').ok).toBe(false);

    // Max 2 learned per job
    expect(learnStealChoice(wm, 'steal_slayer_bloodlust').ok).toBe(true);
    expect(learnStealChoice(wm, 'steal_slayer_bremen').ok).toBe(true);
    expect(learnStealChoice(wm, 'steal_slayer_wave').ok).toBe(false);
    expect(getLearnedStealSkills(wm)).toHaveLength(2);

    // Slot preview marks unlocked D & F
    const previews = previewStealSlots(wm, coreData);
    expect(previews).toHaveLength(2);
    expect(previews.every((pr) => pr.unlocked)).toBe(true);

    // Equip in preset 0 (slot F) -> preset 1 stays clean!
    expect(equipStealChoice(wm, coreData, 'steal_slayer_bremen', 'F', 0).ok).toBe(true);
    expect(resolveStealRuntimeSkill(wm, coreData, { weaponRules: 27, presetIndex: 0 }).skill?.id).toBe('steal_slayer_bremen');
    wm.activeSkillPresetIndex = 1;
    expect(resolveStealRuntimeSkill(wm, coreData, { weaponRules: 27 }).skill).toBeNull();
    wm.activeSkillPresetIndex = 0;
    expect(resolveStealRuntimeSkill(wm, coreData, { weaponRules: 27 }).skill?.id).toBe('steal_slayer_bremen');

    // Unequip restores original F slot cleanly!
    expect(unequipStealChoice(wm, 0).ok).toBe(true);
    expect(resolveStealRuntimeSkill(wm, coreData, { weaponRules: 27, presetIndex: 0 }).skill).toBeNull();
  });

  it('blocks steal skills in Arena, Mentor Trial, and Curriculum Drill with explicit reasons, and runs standalone effects in campaign', () => {
    const wm = createStarterProfile(m1Data.gearPool, 'weapon_master');
    wm.level = 60;
    completeAlbertChallenge(wm);
    learnStealChoice(wm, 'steal_slayer_bremen');
    learnStealChoice(wm, 'steal_slayer_wave');
    equipStealChoice(wm, coreData, 'steal_slayer_bremen', 'F');

    // Blocked in Arena / Mentor / Curriculum with explicit reasons
    for (const flag of ['isArenaMatch', 'isMentorTrial', 'isCurriculumDrill'] as const) {
      const r = resolveStealRuntimeSkill(wm, coreData, { weaponRules: 27, [flag]: true });
      expect(r.skill).toBeNull();
      expect(r.blockedReason).toBeTruthy();
    }

    // Campaign execution: Weapon Master casts steal_slayer_bremen on F -> spawns standalone sb_bremen zone!
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: wm,
      weaponRules: 27,
      difficulty: 'normal',
      dungeon: m1Data.dungeonById.lorien_1,
      isArenaMatch: false,
      seed: 12345,
    });
    expect(run.getAvailableSkills().find((s) => s.slotKey === 'F')?.id).toBe('steal_slayer_bremen');
    stepMasked(run, { ...EMPTY, quickSlots: { F: true } });
    expect(run.professionActions.state.fieldZones.some((z) => z.kind === 'sb_bremen')).toBe(true);
    expect(run.player.cooldowns['steal_slayer_bremen']).toBeGreaterThan(0);

    // Arena run restores original wm_charge_crash on F and reports blocked reason!
    const arenaRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: wm,
      weaponRules: 27,
      difficulty: 'normal',
      dungeon: m1Data.dungeonById.lorien_1,
      isArenaMatch: true,
      seed: 12345,
    });
    expect(arenaRun.getAvailableSkills().find((s) => s.slotKey === 'F')?.id).toBe('wm_charge_crash');
    expect(arenaRun.stealSkillBlockedReason).toBeTruthy();

    // Gunner Ranger stealing Mechanic RX-78 deploys standalone runner!
    const rg = createStarterProfile(m1Data.gearPool, 'ranger');
    rg.level = 60;
    completeAlbertChallenge(rg);
    learnStealChoice(rg, 'steal_gunner_rx78');
    equipStealChoice(rg, coreData, 'steal_gunner_rx78', 'F');
    const rgRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: rg,
      weaponRules: 27,
      difficulty: 'normal',
      dungeon: m1Data.dungeonById.lorien_1,
      seed: 12345,
    });
    stepMasked(rgRun, { ...EMPTY, quickSlots: { F: true } });
    expect(rgRun.summonedRobots.some((b) => b.summonedBy === 'steal_gunner_rx78')).toBe(true);

    // Non-T0 classes (e.g. sword_master) retain legacy steal without slot pool
    const sm = createStarterProfile(m1Data.gearPool, 'sword_master' as PlayableJobId);
    sm.level = 45;
    completeAlbertChallenge(sm);
    expect(getStealPoolForJob('sword_master')).toHaveLength(0);
    expect(learnStealChoice(sm, 'steal_slayer_bremen').ok).toBe(false);
  });
});
