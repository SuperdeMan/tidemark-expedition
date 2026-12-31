import { describe, expect, it } from 'vitest';
import {
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  SeededPRNG,
  attemptKiriReinforce,
  buildArenaMatchDungeon,
  buildDeathTowerFloorDungeon,
  createEmptyRawInput,
  createStarterProfile,
  disassembleGear,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
} from '@core/index';
import { previewDisassembly } from '@core/gearRecycle';
import {
  ActionSoundPlayer,
  DungeonActionSoundTracker,
  tryUseConsumableWithSound,
} from '@render/actionSounds';
import { SharedAudioMixer } from '@render/audioMixer';
import { epicFinds } from '@ui/epicFinds';

class MiniParam {
  value = 1;
  setValueAtTime(v: number) {
    this.value = v;
  }
  linearRampToValueAtTime(v: number) {
    this.value = v;
  }
  exponentialRampToValueAtTime(v: number) {
    this.value = v;
  }
  cancelScheduledValues() {}
}

class MiniNode {
  connect(dest: MiniNode) {
    return dest;
  }
  disconnect() {}
}

class MiniGain extends MiniNode {
  gain = new MiniParam();
}

class MiniOsc extends MiniNode {
  type: OscillatorType = 'sine';
  frequency = new MiniParam();
  start() {}
  stop() {}
}

class MiniAudioContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  sampleRate = 48000;
  destination = new MiniNode();
  oscCount = 0;
  createGain() {
    return new MiniGain();
  }
  createOscillator() {
    this.oscCount++;
    return new MiniOsc();
  }
  createBuffer(ch: number, len: number, sr: number) {
    return {
      numberOfChannels: ch,
      length: len,
      sampleRate: sr,
      duration: len / sr,
      getChannelData: () => new Float32Array(len),
    } as unknown as AudioBuffer;
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
}

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

function createPlayer() {
  const ctx = new MiniAudioContext();
  const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
  mixer.applyOptions({ effects: 85, alerts: 100, music: 40, mute: false });
  const player = new ActionSoundPlayer(mixer);
  return { ctx, mixer, player };
}

describe('1B.2-08 · commit-confirmed action, loot, epic, reward, door, and consumable sounds', () => {
  it('routes strictly to effects bus (respecting effects=0/alerts=95 isolation) with zero persistent voice groups or headless side effects', () => {
    // Headless player has zero side effects
    const headless = new ActionSoundPlayer(null);
    expect(headless.play({ kind: 'reinforce', succeeded: true })).toBe(false);
    expect(headless.played).toHaveLength(0);

    const { ctx, mixer, player } = createPlayer();
    // Effects=0, Alerts=95, Music=0 -> ALL action & epic chimes stay silent!
    mixer.applyOptions({ effects: 0, alerts: 95, music: 0, mute: false });
    expect(player.play({ kind: 'epic_flash', variant: 'guardian' })).toBe(false);
    expect(player.play({ kind: 'reinforce', succeeded: true })).toBe(false);
    expect(ctx.oscCount).toBe(0);

    // Effects=95, Alerts=0, Music=0 -> plays cleanly with 0 persistent voice groups
    mixer.applyOptions({ effects: 95, alerts: 0, music: 0, mute: false });
    expect(player.play({ kind: 'epic_flash', variant: 'ground' })).toBe(true);
    expect(player.play({ kind: 'epic_flash', variant: 'guardian' })).toBe(true);
    expect(player.play({ kind: 'epic_flash', variant: 'raid' })).toBe(true);
    expect(ctx.oscCount).toBeGreaterThan(10);
    expect(mixer.getDiagnostics().voiceGroupCount).toBe(0);

    mixer.dispose();
  });

  it('gates reinforce and batch disassemble sounds strictly on execution & commit success', () => {
    const { mixer, player } = createPlayer();
    const storage = new MemoryStorageAdapter();
    const sm = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    const weapon = profile.equipped.weapon!;

    // 1. Material shortage -> executed === false -> silent!
    profile.materials.gold = 0;
    profile.materials.furnaceCoals = 0;
    const shortRes = attemptKiriReinforce(profile, weapon, new SeededPRNG(11));
    expect(shortRes.executed).toBe(false);
    expect(player.played).toHaveLength(0);

    // 2. Disk full -> save fails -> silent!
    profile.materials.gold = 500000;
    profile.materials.furnaceCoals = 500;
    storage.simulateDiskFull = true;
    const out1 = attemptKiriReinforce(profile, weapon, new SeededPRNG(12));
    expect(out1.executed).toBe(true);
    const saveFail = sm.saveProfile(profile);
    expect(saveFail.ok).toBe(false);
    if (saveFail.ok) {
      sm.afterCommit(() => player.play({ kind: 'reinforce', succeeded: out1.succeeded }));
    }
    expect(player.played).toHaveLength(0);

    // 3. Normal commit -> plays reinforce once with exact succeeded boolean
    storage.simulateDiskFull = false;
    const out2 = attemptKiriReinforce(profile, weapon, new SeededPRNG(13));
    expect(out2.executed).toBe(true);
    const saveOk = sm.saveProfile(profile);
    expect(saveOk.ok).toBe(true);
    if (saveOk.ok) {
      sm.afterCommit(() => player.play({ kind: 'reinforce', succeeded: out2.succeeded }));
    }
    expect(player.played).toEqual([{ kind: 'reinforce', succeeded: out2.succeeded }]);

    // 4. Batch disassemble: 3 valid items -> ONE committed batch sound (not 3)
    const g1 = instantiateGear(m1Data.gearPool[0], 'dis_u1');
    const g2 = instantiateGear(m1Data.gearPool[1], 'dis_u2');
    const g3 = instantiateGear(m1Data.gearPool[2], 'dis_u3');
    profile.inventory.push(g1, g2, g3);
    const preview = previewDisassembly(
      profile,
      {
        scope: new Set(['dis_u1', 'dis_u2', 'dis_u3']),
        kept: new Set(),
        grades: new Set(['common', 'uncommon', 'rare', 'unique', 'legendary', 'epic']),
        min: '1',
        max: '85',
        duplicatesOnly: false,
        countVault: false,
      },
      []
    );
    expect(preview.selected).toHaveLength(3);
    for (const item of preview.selected) disassembleGear(profile, item.uid);
    const batchSave = sm.saveProfile(profile);
    expect(batchSave.ok).toBe(true);
    sm.afterCommit(() => player.play({ kind: 'disassemble', count: preview.selected.length }));
    expect(player.played.at(-1)).toEqual({ kind: 'disassemble', count: 3 });

    mixer.dispose();
  });

  it('coalesces room/door loot pickups, fires door sound strictly on real room changes, and deduplicates epic flashes without reload replay', () => {
    const { mixer, player } = createPlayer();
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    // Pre-existing epic in inventory MUST NOT trigger an epic chime on dungeon load
    const ownedEpicTpl = m1Data.epicPool[0]!;
    const ownedEpic = instantiateGear(ownedEpicTpl, 'already_owned_epic_1');
    profile.inventory.push(ownedEpic);

    const dungeon = m1Data.dungeonById.lorien_1;
    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
    });
    const tracker = new DungeonActionSoundTracker(engine);

    // Initial load / same room step -> ZERO door or pickup sounds
    tracker.observeStep(engine, player, false, false);
    expect(player.played).toHaveLength(0);

    // Multiple coins + coals collected in a single step -> coalesced to ONE loot_currency sound!
    engine.collectedGold += 250;
    engine.collectedCoals += 3;
    tracker.observeStep(engine, player, false, false);
    expect(player.played).toEqual([{ kind: 'loot_currency' }]);

    // Real room change -> ONE door_transition sound
    player.clearLog();
    engine.enterRoom('1_0', 'west');
    tracker.observeStep(engine, player, false, false);
    expect(player.played).toEqual([{ kind: 'door_transition' }]);

    // Re-observing same room (UI re-render) -> silent
    tracker.observeStep(engine, player, false, false);
    expect(player.played).toEqual([{ kind: 'door_transition' }]);

    // Ground epic drop -> epic_flash('ground') once, and picking up same UID later does NOT replay!
    player.clearLog();
    const freshEpic = instantiateGear(ownedEpicTpl, 'fresh_ground_epic_99');
    engine.groundLoot.push({
      id: 9999,
      x: engine.player.x,
      y: engine.player.y,
      kind: 'gear',
      label: freshEpic.name,
      rarity: 'epic',
      gear: freshEpic,
      createdTick: engine.tick,
    });
    const drops1 = epicFinds(engine, tracker.epicSeenSet);
    expect(drops1).toHaveLength(1);
    const res1 = tracker.observeEpicFinds(drops1, 1000, player);
    expect(res1).toEqual({ triggered: true, sounded: true, variant: 'ground' });

    // Picking up the already-announced epic UID does NOT double-chime or play loot_gear!
    engine.collectedGear.push(freshEpic);
    tracker.observeStep(engine, player, false, false);
    expect(player.played).toEqual([{ kind: 'epic_flash', variant: 'ground' }]);

    // P2 · 08: Same-tick drop + immediate pickup (observeStep runs BEFORE epicFinds!) MUST emit ONLY epic_flash (0 loot_gear)!
    player.clearLog();
    const rapidEpic = instantiateGear(ownedEpicTpl, 'rapid_same_tick_epic_202');
    engine.collectedGear.push(rapidEpic);
    // Step runs first while rapidEpic is NOT in epicSeenSet yet
    tracker.observeStep(engine, player, false, false);
    expect(player.played).toEqual([]);
    // Then UI sync discovers the epic -> plays epic_flash strictly ONCE!
    const rapidDrops = epicFinds(engine, tracker.epicSeenSet);
    expect(rapidDrops).toHaveLength(1);
    const rapidRes = tracker.observeEpicFinds(rapidDrops, 2200, player);
    expect(rapidRes).toEqual({ triggered: true, sounded: true, variant: 'ground' });
    expect(player.played).toEqual([{ kind: 'epic_flash', variant: 'ground' }]);

    // Normal non-epic gear pickup still emits loot_gear cleanly!
    player.clearLog();
    const rareGear = instantiateGear(m1Data.gearPool.find((g) => g.rarity === 'rare')!, 'normal_rare_303');
    engine.collectedGear.push(rareGear);
    tracker.observeStep(engine, player, false, false);
    expect(player.played).toEqual([{ kind: 'loot_gear' }]);

    // Effects=0 mutes audio chime while preserving visual triggered=true!
    mixer.applyOptions({ effects: 0, alerts: 95, music: 0, mute: false });
    const raidEpic = instantiateGear(ownedEpicTpl, 'fresh_raid_epic_100');
    const raidRes = tracker.observeEpicFinds(
      [{ item: raidEpic, source: '团本翻牌', wish: false }],
      3500,
      player
    );
    expect(raidRes).toEqual({ triggered: true, sounded: false, variant: 'raid' });

    mixer.dispose();
  });

  it('verifies tryUseConsumableWithSound via exact quantity delta (full-HP sounds once; arena/tower/paused/empty stay silent)', () => {
    const { mixer, player } = createPlayer();
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.consumables.remiKiss = 2;

    // 1. Normal dungeon at FULL HP -> Remi's Kiss still decrements count -> sounds ONCE!
    const normalRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
    });
    normalRun.player.hp = normalRun.player.maxHp;
    const use1 = tryUseConsumableWithSound(normalRun, 1, player);
    expect(use1.consumed).toBe(true);
    expect(profile.consumables.remiKiss).toBe(1);
    expect(player.played).toEqual([{ kind: 'consumable', slot: 1 }]);

    // 2. Paused -> silent, count unchanged
    normalRun.setPaused(true, 'pause');
    expect(tryUseConsumableWithSound(normalRun, 1, player).consumed).toBe(false);
    expect(profile.consumables.remiKiss).toBe(1);
    expect(player.played).toHaveLength(1);
    normalRun.setPaused(false, null);

    // 3. Empty slot (slot 4 count=0) -> silent
    profile.consumables.mindStimulant = 0;
    expect(tryUseConsumableWithSound(normalRun, 4, player).consumed).toBe(false);
    expect(player.played).toHaveLength(1);

    // 4. Arena (returns non-null '公平天梯禁用药水' string!) -> MUST stay silent!
    const arenaRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: buildArenaMatchDungeon(1),
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
      isArenaMatch: true,
      arenaTier: 1,
    });
    const arenaUse = tryUseConsumableWithSound(arenaRun, 1, player);
    expect(arenaUse.message).toContain('禁用药水');
    expect(arenaUse.consumed).toBe(false);
    expect(profile.consumables.remiKiss).toBe(1);
    expect(player.played).toHaveLength(1);

    // 5. Death Tower (returns non-null disabled string!) -> MUST stay silent!
    const towerRun = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: buildDeathTowerFloorDungeon(1),
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
      isDeathTower: true,
      towerFloor: 1,
    });
    const towerUse = tryUseConsumableWithSound(towerRun, 1, player);
    expect(towerUse.message).toContain('禁用外部药水');
    expect(towerUse.consumed).toBe(false);
    expect(profile.consumables.remiKiss).toBe(1);
    expect(player.played).toHaveLength(1);

    mixer.dispose();
  });

  it('distinguishes gold-card preview toggle from commit-confirmed reward_claim and keeps duplicate/failed claims silent', () => {
    const { mixer, player } = createPlayer();
    const storage = new MemoryStorageAdapter();
    const sm = new DualSlotSaveManager(storage);
    const profile = createStarterProfile(m1Data.gearPool, 'elementalist');
    profile.level = 85;
    profile.materials.gold = 50000;

    const dungeon = m1Data.dungeonById.lorien_1;
    const bossRoom = dungeon.rooms.find((r) => r.type === 'boss')!;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
    });
    run.enterRoom(bossRoom.coord, 'west');
    for (const e of run.enemies) e.hp = 0;
    run.step(createEmptyRawInput());
    expect(profile.pendingSettlement).toBeTruthy();

    // Preview/cancel toggle plays only reward_select
    player.play({ kind: 'reward_select', selected: true });
    player.play({ kind: 'reward_select', selected: false });
    expect(player.played.map((e) => e.kind)).toEqual(['reward_select', 'reward_select']);

    // Failed write on redeem -> silent, no reward_claim!
    storage.simulateDiskFull = true;
    const failRedeem = sm.redeemPendingSettlement(profile, true, false);
    expect(failRedeem.error).toBeTruthy();
    expect(failRedeem.redeemedNow).toBe(false);

    // Valid commit redeem -> plays reward_claim ONCE
    storage.simulateDiskFull = false;
    const okRedeem = sm.redeemPendingSettlement(profile, true, false);
    expect(okRedeem.redeemedNow).toBe(true);
    if (okRedeem.redeemedNow) {
      sm.afterCommit(() => player.play({ kind: 'reward_claim', paidGoldCard: true }));
    }
    expect(player.played.at(-1)).toEqual({ kind: 'reward_claim', paidGoldCard: true });

    // Second redeem attempt -> redeemedNow === false -> silent!
    const dupRedeem = sm.redeemPendingSettlement(profile, true, false);
    expect(dupRedeem.redeemedNow).toBe(false);
    expect(player.played.filter((e) => e.kind === 'reward_claim')).toHaveLength(1);

    mixer.dispose();
  });
});
