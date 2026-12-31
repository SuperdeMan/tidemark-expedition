import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  completeCurriculumDrill,
  createEmptyRawInput,
  createStarterProfile,
  loadCurriculum71,
  loadM1CampaignData,
  loadValidatedGameData,
  markCurriculumDrillVerified,
  toggleExplorerGarrison,
} from '@core/index';
import { beginLesson, hasCertificate } from '@core/professions';
import { actionHint, enterProfession, positionMentor, startMentor, verifyLesson } from '@core/mentor';
import { createAntonRaidSession } from '@core/antonRaid';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const curriculum = loadCurriculum71();

describe('B4-20 · Mentor Trial vs 71-Branch Curriculum Independence & Support vs Anton Garrison Squad Separation', () => {
  it('keeps Mentor Trial (trial_/license_) completely isolated from 71-Branch Curriculum (verified/completed) with single-claim idempotence', () => {
    const p = createStarterProfile(m1Data.gearPool, 'slayer_novice');
    p.level = 25;
    p.clearedDungeons.push('gf_shadow_thunderland');
    const gold0 = p.materials.gold;
    const invites0 = p.materials.hellInvitations;

    // 1. Complete 71-branch curriculum drill for Weapon Master -> NEVER marks Mentor trial_<job> or promotes job!
    const wmBranch = curriculum.branches.find((b) => b.playableClassId === 'weapon_master')!;
    expect(markCurriculumDrillVerified(p, wmBranch.id)).toBe(true);
    expect(p.worldMilestones.includes('trial_weapon_master')).toBe(false);
    expect(hasCertificate(p, 'weapon_master')).toBe(false);
    expect(p.jobId).toBe('slayer_novice');

    const claim1 = completeCurriculumDrill(p, wmBranch.id);
    expect(claim1.newlyCompleted).toBe(true);
    expect(p.materials.gold).toBe(gold0 + 8000);
    expect(p.materials.hellInvitations).toBe(invites0 + 2);
    expect(p.jobId).toBe('slayer_novice');

    // Repeat claim / double-click awards ZERO extra currency!
    const claim2 = completeCurriculumDrill(p, wmBranch.id);
    expect(claim2.newlyCompleted).toBe(false);
    expect(p.materials.gold).toBe(gold0 + 8000);

    // 2. Now run Mentor Trial independently -> execute real 3-step lesson (A, D, G), verify trial_weapon_master, and graduate!
    expect(beginLesson(p, 'weapon_master')).toBe(true);
    const sim = new CombatSimulation(coreData, 12345);
    expect(startMentor(sim, p, 'weapon_master')).toBe(true);
    for (const slot of sim.mentor!.route) {
      const sk = sim.classPack.skills.find((t) => t.slotKey === slot)!;
      const hint = actionHint('weapon_master', sk, sim.weapon.weaponSubType);
      positionMentor(sim);
      for (let i = 0; i < 120; i++) {
        const keys = createEmptyRawInput();
        if (i === 0 || (hint.includes('再按') && i === 3)) keys.quickSlots[slot] = true;
        sim.step(keys);
        if (i > 3 && sim.player.state === 'idle') break;
      }
    }
    expect(sim.mentor!.passed).toBe(true);
    expect(verifyLesson(p, sim.mentor!)).toBe(true);
    expect(p.worldMilestones.includes('trial_weapon_master')).toBe(true);
    const grad = enterProfession(p, 'weapon_master', m1Data.gearPool, true);
    expect(grad.ok).toBe(true);
    expect(p.jobId).toBe('weapon_master');
    expect(hasCertificate(p, 'weapon_master')).toBe(true);
  });

  it('strictly separates Support Squad (explorerAssists max 3) from Anton Garrison Squad (explorerGarrisonSquad max 2, locked on raid)', () => {
    const p = createStarterProfile(m1Data.gearPool, 'weapon_master');
    p.level = 85;
    p.clearedDungeons.push('ps_grandine');

    // Register 3 support assists & start with empty Anton Garrison
    p.explorerAssists = ['berserker', 'ranger', 'elementalist'];
    p.activeExplorerAssist = 'berserker';
    p.explorerGarrisonSquad = [];

    // Register 2 Anton Garrison members -> NEVER touches explorerAssists!
    const g1 = toggleExplorerGarrison(p, 'soul_bender');
    expect(g1.assigned).toBe(true);
    const g2 = toggleExplorerGarrison(p, 'crusader');
    expect(g2.assigned).toBe(true);
    // 3rd Anton Garrison rejected cleanly (max 2)!
    const g3 = toggleExplorerGarrison(p, 'nen_master');
    expect(g3.assigned).toBe(false);
    expect(g3.reason).toBeTruthy();

    expect(p.explorerAssists).toEqual(['berserker', 'ranger', 'elementalist']);
    expect(p.explorerGarrisonSquad).toEqual(['soul_bender', 'crusader']);

    // Starting Anton Raid snapshots garrison squad into session.squad!
    const raid = createAntonRaidSession(p);
    expect(raid.squad).toEqual(['soul_bender', 'crusader']);
    // Modifying profile's garrison afterward does NOT mutate the active raid's locked squad snapshot!
    toggleExplorerGarrison(p, 'crusader');
    expect(raid.squad).toEqual(['soul_bender', 'crusader']);
  });
});
