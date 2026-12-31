import { describe, expect, it } from 'vitest';
import {
  SeededPRNG,
  advanceSlayerJob,
  applyMonsterCardEnchant,
  attemptKiriReinforce,
  previewKiriReinforce,
  canAdvanceSlayerJob,
  computeBattleFervorBonusPct,
  createStarterProfile,
  disassembleGear,
  evaluateDungeonStyleRank,
  expRequiredForLevel,
  getReinforceAtkBonusPct,
  grantCharacterExp,
  inheritEnhancementLossless,
  instantiateGear,
  loadM1CampaignData,
  orderTavernMeal,
  restAtSeriaTavern,
} from '@core/index';

const m1 = loadM1CampaignData();

describe('M1 Gate 7: Leveling Curve, Battle Fervor, Zero-Destruction Reinforce & Economy Loop', () => {
  it('reaches Lv.18 cleanly across Lorien & Grand Flores 10 first-clear dungeons', () => {
    const profile = createStarterProfile(m1.gearPool);
    expect(profile.level).toBe(1);
    expect(expRequiredForLevel(1)).toBe(400);

    const grandFloresDungeons = m1.dungeons.filter(
      (d) => d.region === 'lorien' || d.region === 'grand_flores'
    );
    expect(grandFloresDungeons).toHaveLength(10);
    for (const d of grandFloresDungeons) {
      grantCharacterExp(profile, d.firstClearExp);
      profile.clearedDungeons.push(d.id);
    }

    expect(profile.level).toBeGreaterThanOrEqual(18);
    expect(canAdvanceSlayerJob(profile)).toBe(true);

    // Complete Job Advancement into Weapon Master
    const gift = m1.gearPool.find((g) => g.id === 'm1_wpn_guis_frost_lightsabre');
    expect(advanceSlayerJob(profile, 'weapon_master', gift)).toBe(true);
    expect(profile.jobId).toBe('weapon_master');
    expect(profile.inventory.some((i) => i.templateId === 'm1_wpn_guis_frost_lightsabre')).toBe(
      true
    );
  });

  it('scales Battle Fervor drop bonus smoothly 0% -> +35% and refills instantly at Seria Tavern', () => {
    expect(computeBattleFervorBonusPct(156, 156)).toBe(0);
    expect(computeBattleFervorBonusPct(78, 156)).toBe(18);
    expect(computeBattleFervorBonusPct(0, 156)).toBe(35);

    const profile = createStarterProfile(m1.gearPool);
    profile.vitality = 12;
    profile.reviveCoins = 1;
    restAtSeriaTavern(profile);
    expect(profile.vitality).toBe(156);
    expect(profile.reviveCoins).toBe(5);
  });

  it('disassembles Common/Uncommon/Rare/Unique gear into cubes, coals & souls cleanly', () => {
    const profile = createStarterProfile(m1.gearPool);
    const beforeCubes = profile.materials.colorlessCubes;
    const beforeSouls = profile.materials.rareSouls;

    const rareTpl = m1.gearPool.find((g) => g.rarity === 'rare')!;
    const inst = instantiateGear(rareTpl, 'test_dis_1');
    profile.inventory.push(inst);

    const out = disassembleGear(profile, 'test_dis_1');
    expect(out.success).toBe(true);
    expect(out.colorlessCubes).toBe(16);
    expect(out.rareSouls).toBe(1);
    expect(profile.materials.colorlessCubes).toBe(beforeCubes + 16);
    expect(profile.materials.rareSouls).toBe(beforeSouls + 1);
    expect(profile.inventory).toHaveLength(0);
  });

  it('guarantees zero destruction, +10/+12/+13 safe anchors & 100% Soul Pity at Kiri +1..+15', () => {
    const profile = createStarterProfile(m1.gearPool);
    profile.materials.gold = 9999999;
    profile.materials.furnaceCoals = 9999;
    profile.materials.bossCatalysts = 200;

    const wpn = profile.equipped.weapon!;
    const rng = new SeededPRNG(12345);

    // Push all the way to +15: verify NEVER breaks, NEVER drops below +10 once >=10, +12 once >=12
    let reached10 = false;
    let reached12 = false;
    let reached14 = false;
    let sawPityGuarantee = false;
    let attempts = 0;

    while (wpn.reinforceLevel < 15 && attempts < 180) {
      attempts += 1;
      const res = attemptKiriReinforce(profile, wpn, rng);
      expect(res.executed).toBe(true);
      if (res.wasPityGuaranteed) sawPityGuarantee = true;
      if (wpn.reinforceLevel >= 10) reached10 = true;
      if (wpn.reinforceLevel >= 12) reached12 = true;
      if (wpn.reinforceLevel >= 14) reached14 = true;

      if (reached10) expect(wpn.reinforceLevel).toBeGreaterThanOrEqual(10);
      if (reached12) expect(wpn.reinforceLevel).toBeGreaterThanOrEqual(12);
      if (reached14) expect(wpn.reinforceLevel).toBeGreaterThanOrEqual(13);
    }

    expect(wpn.reinforceLevel).toBe(15);
    expect(sawPityGuarantee).toBe(true);
    expect(getReinforceAtkBonusPct(15)).toBe(130);
  });

  it('enchants weapon with Flame Binoche Fire Card and losslessly inherits to new Unique via Linus', () => {
    const profile = createStarterProfile(m1.gearPool);
    profile.materials.gold = 20000;
    profile.ownedCards['card_fire_binoche'] = 1;

    const oldWpn = profile.equipped.weapon!;
    oldWpn.reinforceLevel = 10;
    oldWpn.soulPityPct = 40;

    const fireCard = m1.cardById['card_fire_binoche'];
    const enchantRes = applyMonsterCardEnchant(profile, oldWpn, fireCard);
    expect(enchantRes.success).toBe(true);
    expect(oldWpn.enchantCardId).toBe('card_fire_binoche');
    expect(profile.ownedCards['card_fire_binoche']).toBeUndefined();

    // Inherit +10 & Fire Card onto newly dropped Unique Zanbato!
    const newUnique = instantiateGear(
      m1.gearPool.find((g) => g.id === 'm1_wpn_shauta_zanbato')!,
      'gear_new_unique'
    );
    const inheritRes = inheritEnhancementLossless(profile, oldWpn, newUnique);
    expect(inheritRes.success).toBe(true);
    expect(newUnique.reinforceLevel).toBe(10);
    expect(newUnique.soulPityPct).toBe(40);
    expect(newUnique.enchantCardId).toBe('card_fire_binoche');
    expect(oldWpn.reinforceLevel).toBe(0);
    expect(oldWpn.enchantCardId).toBeNull();
  });

  it('orders Moonlight Tavern meal and evaluates SSS style rank properly', () => {
    const profile = createStarterProfile(m1.gearPool);
    const meal = m1.tavernMeals[0];
    expect(orderTavernMeal(profile, meal)).toBe(true);
    expect(profile.activeMealId).toBe(meal.id);

    expect(
      evaluateDungeonStyleRank({
        maxCombo: 25,
        counterCount: 3,
        backAttackCount: 2,
        groggyBreaks: 1,
        hitsTaken: 2,
      })
    ).toBe('SSS');
    expect(
      evaluateDungeonStyleRank({
        maxCombo: 25,
        counterCount: 3,
        backAttackCount: 2,
        groggyBreaks: 1,
        hitsTaken: 9,
      })
    ).not.toBe('SSS'); // Hits > 5 blocks SSS
  });
});

describe('Kiri paid attempt and player-facing preview', () => {
  function forge(level: number, peak = level, pity = 0) {
    const profile = createStarterProfile(m1.gearPool);
    const item = profile.equipped.weapon!;
    Object.assign(item, { reinforceLevel: level, peakReinforceLevel: peak, soulPityPct: pity });
    Object.assign(profile.materials, { gold: 56_000, furnaceCoals: 42, bossCatalysts: 2 });
    return { profile, item, bank: profile.materials };
  }

  it.each([
    [11, 14000, 18, 0], [12, 32000, 30, 1], [13, 44000, 36, 1], [14, 56000, 42, 2],
  ])('shows every charge from +%i and spends exactly those amounts on failure', (from, gold, coal, cores) => {
    const {profile, item, bank} = forge(from);
    const quote = previewKiriReinforce(bank, item)!;
    const expected = { gold, furnaceCoals: coal, ...(cores ? {bossCatalysts: cores} : {}) };
    expect(Object.fromEntries(quote.costs.map(row => [row.key, row.required]))).toEqual(expected);
    const rng = new SeededPRNG(1);
    rng.chance = () => false;
    const result = attemptKiriReinforce(profile, item, rng);
    expect(result).toMatchObject({executed:true, succeeded:false, charged:quote.costs,
      newLevel:quote.failureLevel, newSoulPityPct:quote.failurePity});
    expect(bank).toMatchObject({ gold: 56_000-gold, furnaceCoals:42-coal, bossCatalysts:2-cores });
  });

  it.each(['gold', 'furnaceCoals', 'bossCatalysts'] as const)('rejects a single missing %s without spending, rolling or changing pity', key => {
    const {profile, item, bank} = forge(14,14,90);
    bank[key]--;
    const before = JSON.stringify(profile), rng = new SeededPRNG(4);
    const quote = previewKiriReinforce(bank, item)!;
    expect(quote.canPay).toBe(false);
    expect(quote.costs.filter(c=>c.missing)).toMatchObject([{key,missing:1}]);
    expect(attemptKiriReinforce(profile,item,rng)).toMatchObject({executed:false,charged:[]});
    expect(JSON.stringify(profile)).toBe(before);
    expect(rng.getState()).toBe(4);
  });

  it('shows 8% before the guarantee, grants +15 at 90 pity and never bills a capped weapon',()=>{
    const {profile,item,bank}=forge(14,14,89);
    expect(previewKiriReinforce(bank,item)).toMatchObject({target:15,successChance:.08,guaranteed:false,failureLevel:13});
    item.soulPityPct=90;
    expect(previewKiriReinforce(bank,item)).toMatchObject({target:15,successChance:1,guaranteed:true,atkBonusPct:130});
    const rng=new SeededPRNG(9);
    expect(attemptKiriReinforce(profile,item,rng)).toMatchObject({wasPityGuaranteed:true,newLevel:15,newSoulPityPct:0});
    expect(bank).toMatchObject({gold:0,furnaceCoals:0,bossCatalysts:0});
    expect(previewKiriReinforce(bank,item)).toBeNull();
    expect(attemptKiriReinforce(profile,item,rng)).toMatchObject({executed:false,charged:[]});
    expect(bank).toMatchObject({gold:0,furnaceCoals:0,bossCatalysts:0});
    expect(rng.getState()).toBe(9);
  });

  it('bills the anchor tier but previews a direct breakthrough from +13 to +15 at full pity',()=>{
    const {profile,item,bank}=forge(13,14,100);
    expect(previewKiriReinforce(bank,item)).toMatchObject({target:15,successChance:1,atkBonusPct:130});
    expect(attemptKiriReinforce(profile,item,new SeededPRNG(7))).toMatchObject({newLevel:15,newSoulPityPct:0});
    expect(bank).toMatchObject({gold:12000,furnaceCoals:6,bossCatalysts:1});
  });
});
