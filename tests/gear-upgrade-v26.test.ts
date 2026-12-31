import { describe, expect, it } from 'vitest';
import {
  DualSlotSaveManager,
  GRANDI_ELENOIRE_UPGRADE,
  MemoryStorageAdapter,
  createStarterProfile,
  equipGearToExtendedSlot,
  instantiateGear,
  loadM1CampaignData,
  upgradeElenoireToGreat,
  type OwnedGearInstance,
  type PlayerCampaignProfile,
} from '@core/index';
import { savePlan } from '@core/equipmentPlans';

const world = loadM1CampaignData();

function makeElenoire(uid: string): OwnedGearInstance {
  const tpl = world.gearPool.find((g) => g.id === 'm2_epic_elenoire_50')!;
  const item = instantiateGear(tpl, uid);
  item.reinforceLevel = 12;
  item.peakReinforceLevel = 13;
  item.soulPityPct = 45;
  item.refineLevel = 7;
  item.refinePityPct = 60;
  item.enchantCardId = 'card_delezie_dark';
  return item;
}

function makeReadyProfile(): PlayerCampaignProfile {
  const p = createStarterProfile(world.gearPool, 'weapon_master');
  p.level = 85;
  p.awakeningTier = 3;
  p.materials.gold = 250_000;
  p.materials.uniqueSouls = 35;
  p.epicFragments = {[GRANDI_ELENOIRE_UPGRADE.targetTemplateId]:54};
  return p;
}

describe('B2-12: Grandi Elenoire -> Great Elenoire atomic upgrade', () => {
  it('upgrades worn Elenoire preserving UID, crafting, enchant, buff-swap, equipmentPlans, encyclopedia, and persists across reload', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new DualSlotSaveManager(storage);
    const p = makeReadyProfile();
    const sword = makeElenoire('uid_elenoire_worn_1');
    p.inventory.push(sword);
    expect(equipGearToExtendedSlot(p, sword.uid).success).toBe(true);
    p.buffSwapRegisteredUids = [sword.uid];
    expect(savePlan(p, 0, '主力光强')).toBe(true);
    expect(p.equipmentPlans?.weapon_master?.[0]?.slots.weapon?.uid).toBe(sword.uid);

    const res = upgradeElenoireToGreat(
      p,
      sword.uid,
      world.gearPool,
      (candidate) => saveMgr.saveProfile(candidate),
      world.cardById,
    );
    expect(res.success).toBe(true);
    expect(res.upgraded?.uid).toBe('uid_elenoire_worn_1');
    expect(res.upgraded?.templateId).toBe('m3_epic_great_elenoire_85');
    expect(res.upgraded?.reinforceLevel).toBe(12);
    expect(res.upgraded?.peakReinforceLevel).toBe(13);
    expect(res.upgraded?.soulPityPct).toBe(45);
    expect(res.upgraded?.refineLevel).toBe(7);
    expect(res.upgraded?.refinePityPct).toBe(60);
    expect(res.upgraded?.enchantCardId).toBe('card_delezie_dark');
    expect(p.materials.gold).toBe(250_000 - GRANDI_ELENOIRE_UPGRADE.goldCost);
    expect(p.materials.uniqueSouls).toBe(35 - GRANDI_ELENOIRE_UPGRADE.uniqueSoulsCost);
    expect(p.equipped.weapon?.templateId).toBe('m3_epic_great_elenoire_85');
    expect(p.extendedEquipped?.weapon?.templateId).toBe('m3_epic_great_elenoire_85');
    expect(p.buffSwapRegisteredUids).toEqual(['uid_elenoire_worn_1']);
    expect(p.equipmentPlans?.weapon_master?.[0]?.slots.weapon?.uid).toBe('uid_elenoire_worn_1');
    expect(p.equipmentPlans?.weapon_master?.[0]?.slots.weapon?.name).toBe(res.upgraded?.name);
    expect(p.epicEncyclopediaUnlocked).toContain('m3_epic_great_elenoire_85');

    // Double-click / second attempt with same UID is rejected and NEVER deducts twice!
    const second = upgradeElenoireToGreat(p, sword.uid, world.gearPool, (c) => saveMgr.saveProfile(c));
    expect(second.success).toBe(false);
    expect(p.materials.gold).toBe(210_000);
    expect(p.materials.uniqueSouls).toBe(27);
    expect(p.epicFragments?.[GRANDI_ELENOIRE_UPGRADE.targetTemplateId]).toBe(14);

    // Cold reload from DualSlotSaveManager preserves everything cleanly!
    const reloaded = saveMgr.loadProfile(p.characterId).data!;
    expect(reloaded.equipped.weapon?.uid).toBe('uid_elenoire_worn_1');
    expect(reloaded.equipped.weapon?.templateId).toBe('m3_epic_great_elenoire_85');
    expect(reloaded.equipped.weapon?.reinforceLevel).toBe(12);
    expect(reloaded.equipped.weapon?.refineLevel).toBe(7);
    expect(reloaded.equipped.weapon?.enchantCardId).toBe('card_delezie_dark');
    expect(reloaded.materials.gold).toBe(210_000);
    expect(reloaded.materials.uniqueSouls).toBe(27);
    expect(reloaded.epicFragments?.[GRANDI_ELENOIRE_UPGRADE.targetTemplateId]).toBe(14);
  });

  it('upgrades exact selected bag UID without touching a second same-name copy', () => {
    const p = makeReadyProfile();
    const copyA = makeElenoire('uid_bag_A');
    const copyB = makeElenoire('uid_bag_B');
    copyB.reinforceLevel = 0;
    p.inventory.push(copyA, copyB);

    const res = upgradeElenoireToGreat(p, 'uid_bag_A', world.gearPool);
    expect(res.success).toBe(true);
    const afterA = p.inventory.find((g) => g.uid === 'uid_bag_A')!;
    const afterB = p.inventory.find((g) => g.uid === 'uid_bag_B')!;
    expect(afterA.templateId).toBe('m3_epic_great_elenoire_85');
    expect(afterA.reinforceLevel).toBe(12);
    expect(afterB.templateId).toBe('m2_epic_elenoire_50');
    expect(afterB.reinforceLevel).toBe(0);
  });

  it('rejects vault-only, stale UID, low level, insufficient materials, active run, pending reward, duplicate UID, and write failure with ZERO mutation', () => {
    // 1. Vault-only / stale UID (never substitutes same-name copy!)
    const p1 = makeReadyProfile();
    const bagCopy = makeElenoire('uid_bag_other');
    p1.inventory.push(bagCopy);
    const snap1 = JSON.stringify(p1);
    const rVault = upgradeElenoireToGreat(p1, 'uid_in_vault_only', world.gearPool);
    expect(rVault.success).toBe(false);
    expect(JSON.stringify(p1)).toBe(snap1);

    // 2. Level < 85
    const p2 = makeReadyProfile();
    p2.level = 84;
    p2.inventory.push(makeElenoire('uid_lv84'));
    const snap2 = JSON.stringify(p2);
    expect(upgradeElenoireToGreat(p2, 'uid_lv84', world.gearPool).success).toBe(false);
    expect(JSON.stringify(p2)).toBe(snap2);

    // 3. Insufficient gold / uniqueSouls
    const p3 = makeReadyProfile();
    p3.materials.gold = 39_999;
    p3.inventory.push(makeElenoire('uid_poor'));
    const snap3 = JSON.stringify(p3);
    expect(upgradeElenoireToGreat(p3, 'uid_poor', world.gearPool).success).toBe(false);
    expect(JSON.stringify(p3)).toBe(snap3);

    p3.materials.gold = 200_000;
    p3.materials.uniqueSouls = 7;
    const snap3b = JSON.stringify(p3);
    expect(upgradeElenoireToGreat(p3, 'uid_poor', world.gearPool).success).toBe(false);
    expect(JSON.stringify(p3)).toBe(snap3b);

    // 4. Active run or pending reward blocks upgrade
    const p4 = makeReadyProfile();
    p4.inventory.push(makeElenoire('uid_active'));
    p4.pendingRewards = [
      { rewardId: 'rw1', runId: 'r1', kind: 'boss_clear', createdAtIso: '2026-12-19T00:00:00Z', status: 'pending' },
    ];
    const snap4 = JSON.stringify(p4);
    expect(upgradeElenoireToGreat(p4, 'uid_active', world.gearPool).success).toBe(false);
    expect(JSON.stringify(p4)).toBe(snap4);

    // 5. Duplicate UID rejected
    const p5 = makeReadyProfile();
    p5.inventory.push(makeElenoire('uid_dup'), makeElenoire('uid_dup'));
    const snap5 = JSON.stringify(p5);
    expect(upgradeElenoireToGreat(p5, 'uid_dup', world.gearPool).success).toBe(false);
    expect(JSON.stringify(p5)).toBe(snap5);

    // 6. Commit write failure rolls back atomically — zero deduction, item stays Lv.50!
    const p6 = makeReadyProfile();
    const s6 = makeElenoire('uid_fail_write');
    p6.inventory.push(s6);
    const snap6 = JSON.stringify(p6);
    const rFail = upgradeElenoireToGreat(p6, 'uid_fail_write', world.gearPool, () => ({
      ok: false,
      error: 'Simulated disk full',
    }));
    expect(rFail.success).toBe(false);
    expect(rFail.reason).toContain('Simulated disk full');
    expect(JSON.stringify(p6)).toBe(snap6);
  });
});
