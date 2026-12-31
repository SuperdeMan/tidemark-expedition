import { describe, expect, it } from 'vitest';
import {
  COLORLESS_CONTRACT_BONUS,
  DungeonRunEngine,
  createStarterProfile,
  freezeCrystalContractForDeparture,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  projectCrystalContract,
  resolveAttackElementsWithContract,
  resolveCrystalContractMode,
} from '@core/index';
import { weaponAttack } from '@core/weaponAttack';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

describe('C4-34 · Crystal Contract 6-State Projection, Billing & F04 Neutral Precedence (v29)', () => {
  it('maps legacy null to off (never colorless), preserves 4 legacy elements, and adds colorless +45/+45/+65 once under v29 only', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    profile.crystalElement = null;
    expect(resolveCrystalContractMode(profile)).toBe('off');

    profile.crystalElement = 'fire';
    expect(resolveCrystalContractMode(profile)).toBe('fire');

    profile.crystalContractMode = 'colorless';
    expect(resolveCrystalContractMode(profile)).toBe('colorless');
    const proj = projectCrystalContract('colorless');
    expect(proj.bonusPhysAtk).toBe(COLORLESS_CONTRACT_BONUS.physAtk);
    expect(proj.bonusMagAtk).toBe(COLORLESS_CONTRACT_BONUS.magAtk);
    expect(proj.bonusIndepAtk).toBe(COLORLESS_CONTRACT_BONUS.indepAtk);

    const wpn = profile.equipped.weapon;
    const baseV29 = weaponAttack(profile, m1Data, wpn, 29);
    const frozen = freezeCrystalContractForDeparture({
      candidate: profile,
      rules: 29,
      isDisallowedMode: false,
      chargeCubes: false,
    });
    expect(frozen.active).toBe(true);
    const withColorlessV29 = weaponAttack(profile, m1Data, wpn, 29, undefined, undefined, frozen);
    expect(withColorlessV29.physAtk - baseV29.physAtk).toBe(45);
    expect(withColorlessV29.magAtk - baseV29.magAtk).toBe(45);
    expect(withColorlessV29.indepAtk - baseV29.indepAtk).toBe(65);

    // v28 strictly ignores colorless contract bonus!
    const withColorlessV28 = weaponAttack(profile, m1Data, wpn, 28, undefined, undefined, frozen);
    const baseV28 = weaponAttack(profile, m1Data, wpn, 28);
    expect(withColorlessV28.physAtk).toBe(baseV28.physAtk);
    expect(withColorlessV28.magAtk).toBe(baseV28.magAtk);
    expect(withColorlessV28.indepAtk).toBe(baseV28.indepAtk);
  });

  it('deducts cubes once on departure, preserves preference on shortage, charges once per raidId, and blocks arena/dojo mutation', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'berserker');
    profile.crystalContractMode = 'colorless';
    profile.materials.colorlessCubes = 2;

    // Dojo preview never touches materials
    const dojoPreview = freezeCrystalContractForDeparture({
      candidate: profile,
      rules: 29,
      isDisallowedMode: false,
      chargeCubes: true,
      isDojoPreview: true,
    });
    expect(dojoPreview.active).toBe(true);
    expect(profile.materials.colorlessCubes).toBe(2);

    // Arena strictly refuses contract & charges nothing
    const arenaContract = freezeCrystalContractForDeparture({
      candidate: profile,
      rules: 29,
      isDisallowedMode: true,
      chargeCubes: true,
    });
    expect(arenaContract.active).toBe(false);
    expect(profile.materials.colorlessCubes).toBe(2);

    // Raid zone 1 charges once; raid zone 2 with same raidId does NOT charge again!
    const raidZone1 = freezeCrystalContractForDeparture({
      candidate: profile,
      rules: 29,
      isDisallowedMode: false,
      chargeCubes: true,
      raidId: 'raid_001',
    });
    expect(raidZone1.active).toBe(true);
    expect(profile.materials.colorlessCubes).toBe(1);

    const raidZone2 = freezeCrystalContractForDeparture({
      candidate: profile,
      rules: 29,
      isDisallowedMode: false,
      chargeCubes: true,
      raidId: 'raid_001',
      alreadyChargedRaidId: raidZone1.chargedRaidId,
    });
    expect(raidZone2.active).toBe(true);
    expect(profile.materials.colorlessCubes).toBe(1);

    // Shortage disables ONLY that run and preserves saved crystalContractMode!
    profile.materials.colorlessCubes = 0;
    const shortage = freezeCrystalContractForDeparture({
      candidate: profile,
      rules: 29,
      isDisallowedMode: false,
      chargeCubes: true,
    });
    expect(shortage.active).toBe(false);
    expect(shortage.disabledReason).toContain('无色晶屑');
    expect(profile.crystalContractMode).toBe('colorless');
  });

  it('strictly honors F04 explicit neutral attack over crystal contract and never double-charges on room snapshot resume', () => {
    const fireFrozen = {
      mode: 'fire' as const,
      active: true,
      element: 'fire' as const,
      bonusPhysAtk: 0,
      bonusMagAtk: 0,
      bonusIndepAtk: 0,
    };
    expect(resolveAttackElementsWithContract([], fireFrozen, false)).toEqual(['fire']);
    expect(resolveAttackElementsWithContract(['ice'], fireFrozen, false)).toEqual(['ice', 'fire']);
    // Explicit neutral ammo MUST stay neutral (empty element list)!
    expect(resolveAttackElementsWithContract([], fireFrozen, true)).toEqual([]);

    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    profile.crystalContractMode = 'colorless';
    profile.materials.colorlessCubes = 5;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 29001,
      weaponRules: 29,
      chargeCrystalContract: true,
      clubFourStatBonus: 300,
    });
    expect(run.frozenContract.active).toBe(true);
    expect(profile.materials.colorlessCubes).toBe(4);
    expect(run.clubFourStatBonus).toBe(300);

    // Cross-room snapshot resume MUST NOT re-charge cubes!
    const snap = run.buildRoomSnapshot();
    const resumed = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 29001,
      weaponRules: 29,
      resumeSnapshot: snap,
      chargeCrystalContract: true,
    });
    expect(resumed.frozenContract.mode).toBe('colorless');
    expect(profile.materials.colorlessCubes).toBe(4);

    // Arena mode enforces zero club four-stat bonus & disabled contract
    const arenaRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 29002,
      weaponRules: 29,
      isArenaMatch: true,
      clubFourStatBonus: 300,
    });
    expect(arenaRun.frozenContract.active).toBe(false);
    expect(arenaRun.clubFourStatBonus).toBe(0);
    // Keep instantiateGear import exercised cleanly
    const tpl = m1Data.gearPool.find((g) => g.slot === 'weapon' && g.weaponSubType === 'katana')!;
    expect(instantiateGear(tpl, 'uid_check_1').uid).toBe('uid_check_1');
  });
});
