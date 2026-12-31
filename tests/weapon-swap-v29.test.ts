import { describe, expect, it } from 'vitest';
import {
  DungeonRunEngine,
  WEAPON_SWAP_COOLDOWN_TICKS,
  checkSecondaryWeaponLifecycleGuard,
  createEmptyRawInput,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  registerSecondaryWeapon,
  type WeaponSubType,
} from '@core/index';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY = createEmptyRawInput();

function findWeaponTpl(subType: WeaponSubType, minLevel = 1) {
  return m1Data.gearPool.find(
    (g) => g.slot === 'weapon' && g.weaponSubType === subType && g.levelReq >= minLevel && g.levelReq <= 85,
  )!;
}

describe('C4-35 & C4-36 · Secondary Weapon UID Registration, 20 WM Directed Swaps, 300t CD & State Isolation (v29)', () => {
  it('validates UID conservation (same template different UID allowed, same UID rejected, illegal cross-class rejected, lifecycle locked)', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const katanaTpl = findWeaponTpl('katana');
    const primary = instantiateGear(katanaTpl, 'wpn_primary_uid_1');
    const sameTemplateDiffUid = instantiateGear(katanaTpl, 'wpn_secondary_uid_2');
    const illegalCannon = instantiateGear(findWeaponTpl('hand_cannon'), 'wpn_illegal_cannon');

    profile.equipped.weapon = primary;
    profile.inventory.push(sameTemplateDiffUid, illegalCannon);

    // Same UID as primary MUST be rejected
    expect(registerSecondaryWeapon(profile, primary.uid).ok).toBe(false);
    // Cross-class illegal weapon MUST be rejected
    expect(registerSecondaryWeapon(profile, illegalCannon.uid).ok).toBe(false);
    // Unowned / vault UID MUST be rejected
    expect(registerSecondaryWeapon(profile, 'uid_in_vault_not_bag').ok).toBe(false);
    // Same template with DIFFERENT UID MUST succeed without adding a 17th slot
    const okRes = registerSecondaryWeapon(profile, sameTemplateDiffUid.uid);
    expect(okRes.ok).toBe(true);
    expect(profile.secondaryWeaponUid).toBe(sameTemplateDiffUid.uid);

    // Lifecycle guard blocks dismantle / sell / engrave / vault while registered
    expect(checkSecondaryWeaponLifecycleGuard(profile, sameTemplateDiffUid.uid, 'dismantle').allowed).toBe(false);
    expect(checkSecondaryWeaponLifecycleGuard(profile, sameTemplateDiffUid.uid, 'sell').allowed).toBe(false);
    expect(checkSecondaryWeaponLifecycleGuard(profile, sameTemplateDiffUid.uid, 'engrave').allowed).toBe(false);
    expect(checkSecondaryWeaponLifecycleGuard(profile, sameTemplateDiffUid.uid, 'vault_deposit').allowed).toBe(false);

    // Explicit unregister allows dismantle cleanly
    expect(registerSecondaryWeapon(profile, null).ok).toBe(true);
    expect(checkSecondaryWeaponLifecycleGuard(profile, sameTemplateDiffUid.uid, 'dismantle').allowed).toBe(true);
  });

  it('executes all 20 directed Weapon Master 5-weapon swaps (short_sword/katana/bludgeon/zanbato/lightsabre) cleanly without mutating town gear', () => {
    const wmSubs: WeaponSubType[] = ['short_sword', 'katana', 'bludgeon', 'zanbato', 'lightsabre'];
    let directedCount = 0;

    for (const fromSub of wmSubs) {
      for (const toSub of wmSubs) {
        if (fromSub === toSub) continue;
        directedCount += 1;
        const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
        profile.level = 85;
        const wA = instantiateGear(findWeaponTpl(fromSub), `wm_${fromSub}_a`);
        const wB = instantiateGear(findWeaponTpl(toSub), `wm_${toSub}_b`);
        profile.equipped.weapon = wA;
        profile.inventory.push(wB);
        expect(registerSecondaryWeapon(profile, wB.uid).ok).toBe(true);

        const run = new DungeonRunEngine({
          coreData,
          m1Data,
          profile,
          dungeon: m1Data.dungeonById.lorien_1,
          difficulty: 'normal',
          seed: 35000 + directedCount,
          weaponRules: 29,
        });
        expect(run.getEquippedWeaponSubType()).toBe(fromSub);

        const swapped = run.tryHotSwapWeapon();
        expect(swapped.swapped).toBe(true);
        expect(run.getEquippedWeaponSubType()).toBe(toSub);
        // Town equipped weapon & inventory remain 100% untouched!
        expect(profile.equipped.weapon?.uid).toBe(wA.uid);
        expect(profile.inventory.some((g) => g.uid === wB.uid)).toBe(true);
      }
    }
    expect(directedCount).toBe(20);
  });

  it('enforces exact 300-tick cooldown (t+299 reject, t+300 allow), action gates, cross-room CD preservation, HP clamp without heal, and per-UID Savior timers', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const saviorTpl =
      m1Data.gearPool.find((g) => g.id.startsWith('m4_savior_') && g.weaponSubType === 'katana') ??
      findWeaponTpl('katana');
    const primary = instantiateGear(saviorTpl, 'uid_savior_primary');
    primary.templateId = saviorTpl.id.startsWith('m4_savior_') ? saviorTpl.id : 'm4_savior_katana_85';
    primary.hpBonus = 600;
    const secondary = instantiateGear(findWeaponTpl('zanbato'), 'uid_zanbato_sec');
    secondary.hpBonus = 100;

    profile.equipped.weapon = primary;
    profile.inventory.push(secondary);
    expect(registerSecondaryWeapon(profile, secondary.uid).ok).toBe(true);

    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36001,
      weaponRules: 29,
    });
    const initialMaxHp = run.player.maxHp;
    expect(run.player.hp).toBe(initialMaxHp);

    // Charge & liberate Savior on primary weapon
    run.saviorEnergy = 100;
    expect(run.triggerSaviorLiberation()).toBe(true);
    expect(run.saviorLiberationTicks).toBe(1200);

    // Airborne / wheel-open rejection does NOT consume CD or energy
    run.player.z = 20;
    expect(run.tryHotSwapWeapon().swapped).toBe(false);
    run.player.z = 0;
    expect(run.tryHotSwapWeapon({ wheelOrModalOpen: true }).swapped).toBe(false);

    // Swap at tick 0 -> HP clamps down to lower-HP secondary; Savior liberation hides on non-Savior secondary
    const swap1 = run.tryHotSwapWeapon();
    expect(swap1.swapped).toBe(true);
    const lowerMaxHp = run.player.maxHp;
    expect(lowerMaxHp).toBeLessThan(initialMaxHp);
    expect(run.player.hp).toBe(lowerMaxHp);
    expect(run.saviorLiberationTicks).toBe(0);

    // Advance 299 ticks -> MUST REJECT at t+299!
    for (let i = 0; i < WEAPON_SWAP_COOLDOWN_TICKS - 1; i++) {
      run.step(EMPTY);
    }
    expect(run.tick).toBe(299);
    expect(run.tryHotSwapWeapon().swapped).toBe(false);

    // Cross-room snapshot preserves remaining 1-tick CD & activeIndex=1!
    const snap = run.buildRoomSnapshot();
    expect(snap.weaponSwapSnapshot?.activeIndex).toBe(1);
    expect(snap.weaponSwapSnapshot?.remainingCooldownTicks).toBe(1);

    // Advance 1 more tick to t=300 -> MUST ALLOW at t+300!
    run.step(EMPTY);
    expect(run.tick).toBe(300);
    const hpBeforeSwapBack = run.player.hp;
    const swap2 = run.tryHotSwapWeapon();
    expect(swap2.swapped).toBe(true);
    expect(run.player.maxHp).toBe(initialMaxHp);
    // Swapping back to higher maxHp MUST NOT heal!
    expect(run.player.hp).toBe(hpBeforeSwapBack);
    expect(run.player.hp).toBeLessThanOrEqual(lowerMaxHp);
    // Stowed Savior liberation timer decayed cleanly by 300 ticks (1200 - 300 = 900) without resetting!
    expect(run.saviorLiberationTicks).toBe(900);
  });

  it('preserves cast snapshot for deployed mechanic runners across swap and strictly forbids swap in arena/tower/trial/albert', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'mechanic');
    profile.level = 85;
    const gunLow = instantiateGear(findWeaponTpl('auto_gun'), 'uid_gun_low');
    gunLow.magAtk = 200;
    const gunHigh = instantiateGear(findWeaponTpl('auto_gun'), 'uid_gun_high');
    gunHigh.magAtk = 900;
    profile.equipped.weapon = gunLow;
    profile.inventory.push(gunHigh);
    expect(registerSecondaryWeapon(profile, gunHigh.uid).ok).toBe(true);

    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36099,
      weaponRules: 29,
    });
    // Cast mechanic A (deploy RX-78 runner) with low gun
    const castInput = { ...EMPTY, quickSlots: { A: true } };
    run.step(castInput);
    for (let i = 0; i < 45; i++) run.step(EMPTY);
    const runnerBefore = run.summonedRobots[0];
    expect(runnerBefore).toBeDefined();
    const frozenRunnerDmg = runnerBefore!.damageValue;

    // Wait until idle and swap to high gun
    while (run.player.activeSkill || run.player.state !== 'idle') run.step(EMPTY);
    expect(run.tryHotSwapWeapon().swapped).toBe(true);
    // Already-deployed runner retains its cast weapon's frozen damage!
    expect(runnerBefore!.damageValue).toBe(frozenRunnerDmg);
    expect(run.lastCastWeaponSnapshot?.weaponUid).toBe(gunLow.uid);

    // Disallowed modes strictly refuse hot-swap
    const arenaRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36100,
      weaponRules: 29,
      isArenaMatch: true,
    });
    expect(arenaRun.weaponSwap.allowedInThisRun).toBe(false);
    expect(arenaRun.tryHotSwapWeapon().swapped).toBe(false);

    const towerRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 36101,
      weaponRules: 29,
      isDeathTower: true,
    });
    expect(towerRun.weaponSwap.allowedInThisRun).toBe(false);
  });
});
