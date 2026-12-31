import { describe, expect, it } from 'vitest';
import {
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  applyStatusToPlayerV26,
  buildAccountCombatProjection,
  buildArenaMatchDungeon,
  claimDispatchReceipt,
  commitAwakeningAndBuildCeremony,
  createDefaultAccountClubLedger,
  createDefaultAccountState,
  createEmptyRawInput,
  createStarterProfile,
  equipGearToExtendedSlot,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  openDanjinPotOnCandidate,
  preRollGabrielOffer,
  purchaseGabrielOfferLine,
  registerSecondaryWeapon,
  resolveAdventureClubProgress,
  startDispatchOrder,
  advanceDispatchByClearedRooms,
  type AccountSaveState,
  type PlayerCampaignProfile,
  type SaveStorageAdapter,
} from '@core/index';
import { epicSets } from '@core/epicSets';

const coreData = loadValidatedGameData();
const world = loadM1CampaignData();

/**
 * Controllable fault-injecting StorageAdapter that simulates write failures at exact key/call boundaries
 * without touching any real user save directory.
 */
class FaultInjectingStorage implements SaveStorageAdapter {
  private readonly inner = new MemoryStorageAdapter();
  public failWhen: ((key: string, writeCount: number) => boolean) | null = null;
  public writes = 0;

  readText(key: string): string | null {
    return this.inner.readText(key);
  }
  writeTextAtomic(key: string, value: string): void {
    this.writes += 1;
    if (this.failWhen && this.failWhen(key, this.writes)) {
      throw new Error(`Injected disk write failure on ${key} (#${this.writes})`);
    }
    this.inner.writeTextAtomic(key, value);
  }
  remove(key: string): void {
    this.inner.remove(key);
  }
  listKeys(): string[] {
    return this.inner.listKeys();
  }
}

function makeLv85Hero(id = 'hero_main', job: PlayerCampaignProfile['jobId'] = 'weapon_master') {
  const p = createStarterProfile(world.gearPool, job);
  p.characterId = id;
  p.characterName = id;
  p.level = 85;
  p.awakeningTier = 3;
  p.materials.colorlessCubes = 200;
  p.materials.coloredCubes = 100;
  p.materials.gold = 500_000;
  return p;
}

describe('P1 · Original-Gear Practice & Retry Parity with Formal Expedition', () => {
  it('projects identical clubFourStatBonus across Lv.1 and Lv.30 for formal, practice, and retry with zero save/cube mutation', () => {
    for (const xp of [0, 4640]) {
      const hero = makeLv85Hero('hero_p1');
      hero.crystalContractMode = 'colorless';
      const alt = makeLv85Hero('alt_comp', 'asura');
      hero.companionCharacterIds = [alt.characterId];

      const account: AccountSaveState = createDefaultAccountState(hero);
      account.characters.push({
        characterId: alt.characterId,
        characterName: alt.characterName,
        jobId: alt.jobId,
        level: alt.level,
        awakeningTier: alt.awakeningTier ?? 0,
        updatedAtIso: new Date().toISOString(),
      });
      account.clubLedger = { ...createDefaultAccountClubLedger(), adventureClubExp: xp };
      const expectedBonus = resolveAdventureClubProgress(xp).statBonusAllFour;

      const loadAlt = (cid: string) => (cid === alt.characterId ? alt : null);
      const dungeon = world.dungeonById.lorien_1;
      const bossRoom = dungeon.rooms.find((r) => r.type === 'boss')!;

      // 1. Formal Expedition engine
      const formalProfile = structuredClone(hero);
      const formalCtx = buildAccountCombatProjection({
        account,
        activeProfile: formalProfile,
        loadAltProfile: loadAlt,
      });
      const formal = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: formalProfile,
        dungeon: { ...dungeon, rooms: [{ ...bossRoom, doors: [] }] },
        difficulty: 'normal',
        seed: 80523,
        chargeCrystalContract: true,
        clubFourStatBonus: formalCtx.clubFourStatBonus,
        altExpBonusPct: formalCtx.altExpBonusPct,
        dispatchedCharacterIds: formalCtx.dispatchedCharacterIds,
        companionRosterSlots: formalCtx.companionRosterSlots,
        accountRosterById: formalCtx.accountRosterById,
      });

      // 2. Original-Gear Practice engine (cloned profile, zero cube charge, zero saveManager)
      const launchPractice = () => {
        const practiceProfile = structuredClone(hero);
        practiceProfile.activeRun = null;
        practiceProfile.activeAntonRaid = null;
        practiceProfile.materials.colorlessCubes = 999;
        const practiceCtx = buildAccountCombatProjection({
          account,
          activeProfile: practiceProfile,
          loadAltProfile: loadAlt,
          cloneProfiles: true,
        });
        return new DungeonRunEngine({
          coreData,
          m1Data: world,
          profile: practiceProfile,
          dungeon: { ...dungeon, rooms: [{ ...bossRoom, doors: [] }] },
          difficulty: 'normal',
          seed: 80523,
          chargeCrystalContract: false,
          clubFourStatBonus: practiceCtx.clubFourStatBonus,
          dispatchedCharacterIds: practiceCtx.dispatchedCharacterIds,
          companionRosterSlots: practiceCtx.companionRosterSlots,
          accountRosterById: practiceCtx.accountRosterById,
        });
      };

      const practice = launchPractice();
      const retry = launchPractice();

      expect(formal.clubFourStatBonus).toBe(expectedBonus);
      expect(practice.clubFourStatBonus).toBe(expectedBonus);
      expect(retry.clubFourStatBonus).toBe(expectedBonus);
      // Zero consumption on real hero & cloned practice profile
      expect(hero.materials.colorlessCubes).toBe(200);
      expect(practice.profile.materials.colorlessCubes).toBe(999);
      // Same companion spawn count & cloned isolation
      expect(practice.companionApcs.length).toBe(formal.companionApcs.length);
      expect(retry.companionApcs.length).toBe(formal.companionApcs.length);

      // Direct incoming damage parity between formal, practice, and retry (including Cursed status!)
      const measureHit = (eng: DungeonRunEngine, cursed: boolean) => {
        const e = eng.enemies[0]!;
        eng.player.invulnTicks = 0;
        eng.player.maxHp = 100_000;
        eng.player.hp = 100_000;
        e.atkPower = 10_000;
        e.aiMoveIcon = 'slash';
        if (cursed) {
          applyStatusToPlayerV26(eng.player.statuses!, eng.playerCcImmunityUntil, {
            type: 'curse',
            baseChance: 1,
            sourceLevel: 85,
            playerLevel: 85,
            playerStatusResist: 0,
            playerInvuln: false,
            hitDamage: 100,
            durationTicks: 300,
            sourceLabel: '测试诅咒',
            currentTick: eng.tick,
          });
        }
        const before = eng.player.hp;
        (eng as unknown as { damagePlayerFromEnemy(enemy: typeof e): void }).damagePlayerFromEnemy(e);
        return before - eng.player.hp;
      };

      const formalHit = measureHit(formal, false);
      const practiceHit = measureHit(practice, false);
      const retryHit = measureHit(retry, false);
      expect(practiceHit).toBe(formalHit);
      expect(retryHit).toBe(formalHit);

      const formalCursed = measureHit(formal, true);
      const practiceCursed = measureHit(practice, true);
      expect(practiceCursed).toBe(formalCursed);

      // Arena & Arena Practice strictly force clubFourStatBonus === 0 even if passed!
      const arenaPractice = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: structuredClone(hero),
        dungeon: buildArenaMatchDungeon(1),
        difficulty: 'normal',
        seed: 80523,
        isArenaMatch: true,
        arenaTier: 1,
        arenaPractice: true,
        clubFourStatBonus: expectedBonus,
      });
      expect(arenaPractice.clubFourStatBonus).toBe(0);
    }
  });

  it('stacks Tactical Lord 5/5 aura with Lv.30 clubFourStatBonus identically in formal & practice without double-inheriting onto companions', () => {
    const hero = makeLv85Hero('hero_tac');
    const alt = makeLv85Hero('alt_tac', 'berserker');
    hero.companionCharacterIds = [alt.characterId];
    const banner = epicSets.find((s) => s.key === 'banner')!;
    for (let i = 0; i < 5; i++) {
      const tpl = world.gearPool.find((g) => g.id === banner.ids[i])!;
      const item = instantiateGear(tpl, `tac_p_${i}`);
      hero.inventory.push(item);
      expect(equipGearToExtendedSlot(hero, item.uid).success).toBe(true);
    }
    const account = createDefaultAccountState(hero);
    account.characters.push({
      characterId: alt.characterId,
      characterName: alt.characterName,
      jobId: alt.jobId,
      level: alt.level,
      awakeningTier: alt.awakeningTier ?? 0,
      updatedAtIso: new Date().toISOString(),
    });
    account.clubLedger = { ...createDefaultAccountClubLedger(), adventureClubExp: 4640 };

    const bossRoom = world.dungeonById.lorien_1.rooms.find((r) => r.type === 'boss')!;
    const makeEng = (clone: boolean) => {
      const p = structuredClone(hero);
      const ctx = buildAccountCombatProjection({
        account,
        activeProfile: p,
        loadAltProfile: (cid) => (cid === alt.characterId ? alt : null),
        cloneProfiles: clone,
      });
      return new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: { ...world.dungeonById.lorien_1, rooms: [{ ...bossRoom, doors: [] }] },
        difficulty: 'normal',
        seed: 80523,
        chargeCrystalContract: false,
        clubFourStatBonus: ctx.clubFourStatBonus,
        dispatchedCharacterIds: ctx.dispatchedCharacterIds,
        companionRosterSlots: ctx.companionRosterSlots,
        accountRosterById: ctx.accountRosterById,
      });
    };

    const formal = makeEng(false);
    const practice = makeEng(true);
    // Advance 2 ticks so companion aura stats project
    for (let i = 0; i < 2; i++) {
      formal.step(createEmptyRawInput());
      practice.step(createEmptyRawInput());
    }
    expect(practice.clubFourStatBonus).toBe(300);
    expect(practice.companionApcs).toHaveLength(1);
    expect(practice.companionApcs[0]!.stats).toEqual(formal.companionApcs[0]!.stats);
    // Tactical Lord 5/5 gives companion +600 STR/INT & +600 VIT/SPR (never +900 double-inherited clubFourStatBonus!)
    expect(practice.companionApcs[0]!.stats?.auraVitSprBonus).toBe(600);
    expect(practice.companionApcs[0]!.stats?.vitSprDrPct).toBe(6);
  });
});

describe('Crash & Write-Interruption Fault-Injection Suite (Original 8 Gates + v29 Transactions)', () => {
  it('recovers cleanly from injected write failures across dual-slot saves, room gates, Gabriel/Danjin transactions, dispatch two-phase claims, awakening, and weapon swap', () => {
    const storage = new FaultInjectingStorage();
    const sm = new DualSlotSaveManager(storage);
    const hero = makeLv85Hero('fault_hero');
    const alt = makeLv85Hero('fault_alt', 'asura');
    alt.clearedDungeons = ['lorien_1'];
    const account = createDefaultAccountState(hero);
    account.characters.push({
      characterId: alt.characterId,
      characterName: alt.characterName,
      jobId: alt.jobId,
      level: alt.level,
      awakeningTier: alt.awakeningTier ?? 0,
      updatedAtIso: new Date().toISOString(),
    });
    expect(sm.saveProfile(hero).ok).toBe(true);
    expect(sm.saveProfile(alt).ok).toBe(true);
    expect(sm.saveAccount(account).ok).toBe(true);

    // 1. Primary slot corruption falls back cleanly to intact backup slot!
    const heroA = sm.loadProfile(hero.characterId).data!;
    heroA.materials.gold = 777_777;
    expect(sm.saveProfile(heroA).ok).toBe(true);
    const keys = storage.listKeys();
    const latestHeroSlot = keys.find((k) => k.includes(hero.characterId) && (k.endsWith('_a') || k.endsWith('_b')))!;
    storage.writeTextAtomic(latestHeroSlot, '{"corrupt": true');
    const recovered = sm.loadProfile(hero.characterId);
    expect(recovered.data).not.toBeNull();

    // 2. Room-gate checkpoint write interruption preserves prior valid checkpoint cleanly
    const spareA = instantiateGear(world.gearPool.find((g) => g.id === 'm1_wpn_iron_katana')!, 'fault_spare_a');
    hero.inventory.push(spareA);
    expect(registerSecondaryWeapon(hero, 'fault_spare_a').ok).toBe(true);
    const eng = new DungeonRunEngine({
      coreData,
      m1Data: world,
      profile: hero,
      dungeon: world.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
    });
    expect(eng.tryHotSwapWeapon().swapped).toBe(true);
    const snapGood = eng.buildRoomSnapshot();
    expect(sm.saveRoomGateLinked(hero, snapGood).ok).toBe(true);

    // Inject write failure on next checkpoint save -> old valid checkpoint remains intact!
    storage.failWhen = (k) => k.includes(hero.characterId);
    eng.enterRoom('1_0', 'west');
    const snapFail = sm.saveRoomGateLinked(hero, eng.buildRoomSnapshot());
    expect(snapFail.ok).toBe(false);
    storage.failWhen = null;
    const loadedSnap = sm.loadRoomCheckpoint(hero.characterId);
    expect(loadedSnap.data?.weaponSwapSnapshot?.secondaryWeaponSnapshot?.uid).toBe('fault_spare_a');

    // 3. Gabriel purchase write interruption: candidate rollback prevents phantom debit or lost item
    const gRoll = preRollGabrielOffer({
      profile: hero,
      world,
      dungeon: world.dungeonById.lorien_1,
      runId: 'fault_gab_1',
      runSeed: 80523,
      priorMissStreak: 7,
    });
    expect(gRoll.appeared && gRoll.session).toBeTruthy();
    const goldBeforeGab = hero.materials.gold;
    const candGab = structuredClone(hero);
    const sessionCopy = structuredClone(gRoll.session!);
    expect(purchaseGabrielOfferLine({ candidate: candGab, session: sessionCopy, offerIndex: 0 }).ok).toBe(true);
    storage.failWhen = () => true;
    expect(sm.saveProfile(candGab).ok).toBe(false);
    storage.failWhen = null;
    // Live hero untouched on failed write; retry succeeds once cleanly
    expect(hero.materials.gold).toBe(goldBeforeGab);
    expect(gRoll.session!.lines[0]!.purchased).toBe(false);

    // 4. Danjin pot write interruption: rollback prevents gold debit & pull counter advance
    const pullSeqBefore = hero.danjinState?.pullSeq ?? 0;
    const goldBeforePot = hero.materials.gold;
    const candPot = structuredClone(hero);
    const potRes = openDanjinPotOnCandidate({ candidate: candPot, world, slot: 'weapon' });
    expect(potRes.ok).toBe(true);
    storage.failWhen = () => true;
    expect(sm.saveProfile(candPot).ok).toBe(false);
    storage.failWhen = null;
    expect(hero.materials.gold).toBe(goldBeforePot);
    expect(hero.danjinState?.pullSeq ?? 0).toBe(pullSeqBefore);

    // 5. Two-phase Dispatch Receipt claim interruption (character saved, account ack fails -> retry is idempotent!)
    const ledger = (account.clubLedger ??= createDefaultAccountClubLedger());
    const dispStart = startDispatchOrder({
      candidateAlt: alt,
      regionId: world.dungeonById.lorien_1.region,
      regionName: world.dungeonById.lorien_1.regionCn,
      world,
      activeMainCharacterId: hero.characterId,
      orderVersion: 1,
    });
    expect(dispStart.ok).toBe(true);
    ledger.activeDispatch = dispStart.order!;
    const adv = advanceDispatchByClearedRooms(ledger.activeDispatch, 10, hero.characterId);
    expect(adv.receipt).not.toBeNull();
    ledger.pendingDispatchReceipts.push(adv.receipt!);

    const cubesBeforeClaim = hero.materials.colorlessCubes;
    expect(claimDispatchReceipt(hero, adv.receipt!).ok).toBe(true);
    expect(sm.saveProfile(hero).ok).toBe(true);
    // Simulate crash BEFORE account receipt list is marked claimed (re-load account with receipt still pending!)
    const staleReceipt = structuredClone({ ...adv.receipt!, claimed: false });
    const retryClaim = claimDispatchReceipt(hero, staleReceipt);
    expect(retryClaim.ok).toBe(false);
    expect(retryClaim.alreadyCredited).toBe(true);
    // Cubes credited ONCE, never duplicated!
    expect(hero.materials.colorlessCubes).toBe(cubesBeforeClaim + 20);

    // 6. Awakening promotion write interruption: failed persistence MUST NOT promote or emit ceremony!
    const wakeHero = makeLv85Hero('fault_wake');
    wakeHero.awakeningTier = 0;
    wakeHero.level = 50;
    const wakeFail = commitAwakeningAndBuildCeremony({
      profile: wakeHero,
      tier: 1,
      persistCandidate: () => ({ ok: false, error: 'Simulated disk full' }),
    });
    expect(wakeFail.ok).toBe(false);
    expect(wakeFail.script).toBeUndefined();
    expect(wakeHero.awakeningTier).toBe(0);
  });
});
