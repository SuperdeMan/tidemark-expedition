import { describe, expect, it } from 'vitest';
import {
  buildAwakeningCeremonyScript,
  canPerformAwakeningTier,
  canReplayAwakeningCeremony,
  commitAwakeningAndBuildCeremony,
  createStarterProfile,
  loadM1CampaignData,
} from '@core/index';

const world = loadM1CampaignData();

describe('C4a · 3-Tier Awakening Ceremonies (Persist-First, Strict Eligibility, Replay Safety)', () => {
  it('rejects novice/ineligible characters and blocks playback if persistence fails', () => {
    const novice = createStarterProfile(world.gearPool, 'slayer_novice');
    novice.level = 85;
    expect(canPerformAwakeningTier(novice, 1)).toBe(false);
    expect(
      commitAwakeningAndBuildCeremony({
        profile: novice,
        tier: 1,
        persistCandidate: () => ({ ok: true }),
      }).ok,
    ).toBe(false);

    // Eligible 1st awakening fails cleanly if disk save fails (profile stays tier 0!)
    const wm = createStarterProfile(world.gearPool, 'weapon_master');
    wm.level = 50;
    wm.clearedDungeons.push('ancient_kings_ruin');
    expect(canPerformAwakeningTier(wm, 1)).toBe(true);
    const failedSave = commitAwakeningAndBuildCeremony({
      profile: wm,
      tier: 1,
      persistCandidate: () => ({ ok: false, error: 'disk full' }),
    });
    expect(failedSave.ok).toBe(false);
    expect(wm.awakeningTier).toBe(0);
  });

  it('commits tiers 1->2->3 cleanly with 3s/4s/5s scripts, preserves True Awakening link, and allows replay without re-promoting', () => {
    const p = createStarterProfile(world.gearPool, 'weapon_master');
    p.level = 85;
    p.clearedDungeons.push('ancient_kings_ruin', 'oc_kartel_hq', 'ps_grandine');
    p.despairTowerHighestFloor = 100;
    p.trueAwakeningLink = 'second';

    const t1 = commitAwakeningAndBuildCeremony({ profile: p, tier: 1, persistCandidate: () => ({ ok: true }) });
    expect(t1.ok).toBe(true);
    expect(t1.script?.durationMs).toBe(3000);
    expect(t1.script?.activeSkillSlot).toBe('R');
    expect(p.awakeningTier).toBe(1);

    const t2 = commitAwakeningAndBuildCeremony({ profile: p, tier: 2, persistCandidate: () => ({ ok: true }) });
    expect(t2.ok).toBe(true);
    expect(t2.script?.durationMs).toBe(4000);
    expect(t2.script?.activeSkillSlot).toBe('T');
    expect(p.awakeningTier).toBe(2);

    const t3 = commitAwakeningAndBuildCeremony({ profile: p, tier: 3, persistCandidate: () => ({ ok: true }) });
    expect(t3.ok).toBe(true);
    expect(t3.script?.durationMs).toBe(5000);
    expect(t3.script?.activeSkillSlot).toBe('Y');
    expect(t3.script?.linkedAwakeningSlot).toBe('second'); // Never mutates player's chosen link!
    expect(p.awakeningTier).toBe(3);

    // Replay is allowed for achieved tiers without re-promoting
    expect(canReplayAwakeningCeremony(p, 1)).toBe(true);
    expect(canReplayAwakeningCeremony(p, 3)).toBe(true);
    const replay = buildAwakeningCeremonyScript(p, 2, true);
    expect(replay.isReplay).toBe(true);
    expect(p.awakeningTier).toBe(3);
  });
});
