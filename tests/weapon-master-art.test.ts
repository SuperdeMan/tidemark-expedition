import { describe, expect, it } from 'vitest';
import { loadValidatedGameData } from '@core/index';
import { createInitialProfessionState } from '@core/professionActions';
import { resolveAwakeningCeremonyArt } from '@render/artRegistry';
import { resolveAwakeningAsset } from '@render/awakeningPresentation';
import { flowingPose } from '@render/weaponMasterArt';

describe('Weapon Master approved motion and cut-in artwork', () => {
  it('uses the same tier-two art in town and in battle while preserving the spell scene', () => {
    const skills = loadValidatedGameData().classPacks.weapon_master.skills;
    const second = skills.find(s => s.slotKey === 'T')!;
    const banner = resolveAwakeningCeremonyArt('weapon_master', 2, { t2: second.id });
    const cut = resolveAwakeningAsset('weapon_master', second)!;
    expect(banner.heroBannerKind).toBe('dedicated_splash');
    expect(cut.imageUrl).toBe('/art/world/awakening/weapon_master_t2.webp');
    expect(cut.imageUrl).toBe(banner.heroBannerUrl);
    expect(cut.apparitionSceneId).toBe('wm_awakening2_myriad_swords');
    for (const slot of ['R', 'Y']) {
      expect(resolveAwakeningAsset('weapon_master', skills.find(s => s.slotKey === slot)!)!.imageUrl).not.toBe(cut.imageUrl);
    }
  });

  it('draws Flow only in its real window and releases the pose on impact, interruption and expiry', () => {
    const state = createInitialProfessionState();
    const idle = { state: 'idle', activeSkill: null } as const;
    expect(flowingPose(state, idle, 0, 'lightsabre')).toBeUndefined();
    state.wmFlowStanceUntil = 20;
    expect(flowingPose(state, idle, 20, 'lightsabre')?.pose).toBe(2);
    expect(flowingPose(state, idle, 21, 'lightsabre')).toBeUndefined();
    expect(flowingPose(state, {...idle, state:'hitstun'}, 19, 'lightsabre')).toBeUndefined();
    state.wmFlowStanceUntil = 0;
    state.lastTriggeredAction = 'wm_flowing_thrust';
    state.lastTriggeredTick = 18;
    expect(flowingPose(state, idle, 18, 'lightsabre')?.pose).toBe(3);
    expect(flowingPose(state, idle, 21, 'lightsabre')?.pose).toBe(14);
    expect(flowingPose(state, idle, 27, 'lightsabre')).toBeUndefined();
    expect(flowingPose(state, {...idle, state:'skill'}, 22, 'lightsabre')).toBeUndefined();
  });
});
