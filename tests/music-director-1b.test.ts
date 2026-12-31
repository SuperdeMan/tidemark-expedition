import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PLAY_OPTIONS,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  createDefaultAccountState,
  createEmptyRawInput,
  createStarterProfile,
  loadBgmManifest,
  loadM1CampaignData,
  loadValidatedGameData,
  normalizePlayOptions,
  type BgmSceneId,
} from '@core/index';
import { SharedAudioMixer } from '../src/render/audioMixer';
import { MusicDirector, resolveBgmScene } from '../src/render/musicDirector';
import { ArcadeAudioEngine } from '../src/render/audio';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class FakeAudioParam {
  value = 1;
  ops: Array<{ kind: string; value: number; time: number }> = [];
  setValueAtTime(v: number, t: number) {
    this.ops.push({ kind: 'set', value: v, time: t });
    this.value = v;
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.ops.push({ kind: 'linear', value: v, time: t });
    this.value = v;
  }
  cancelScheduledValues(t: number) {
    this.ops = this.ops.filter((o) => o.time < t);
  }
}

class FakeNode {
  connectedTo = new Set<FakeNode>();
  connect(dest: FakeNode) {
    this.connectedTo.add(dest);
    return dest;
  }
  disconnect() {
    this.connectedTo.clear();
  }
}

class FakeGain extends FakeNode {
  gain = new FakeAudioParam();
}

class FakeBufferSource extends FakeNode {
  buffer: AudioBuffer | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  startedAt: { when: number; offset: number } | null = null;
  stopped = false;
  onended: (() => void) | null = null;
  start(when = 0, offset = 0) {
    this.startedAt = { when, offset };
  }
  stop() {
    this.stopped = true;
    this.onended?.();
  }
}

class FakeOscillator extends FakeNode {
  type: OscillatorType = 'sine';
  frequency = new FakeAudioParam();
  stopped = false;
  onended: (() => void) | null = null;
  start() {}
  stop() {
    this.stopped = true;
  }
}

class FakeAudioContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  sampleRate = 48000;
  destination = new FakeNode();
  gains: FakeGain[] = [];
  sources: FakeBufferSource[] = [];
  oscillators: FakeOscillator[] = [];
  closeCount = 0;
  decodeCalls = 0;
  decodeImpl?: (buf: ArrayBuffer) => Promise<AudioBuffer>;

  createGain() {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createBufferSource() {
    const s = new FakeBufferSource();
    this.sources.push(s);
    return s;
  }
  createOscillator() {
    const o = new FakeOscillator();
    this.oscillators.push(o);
    return o;
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), { type: 'lowpass', frequency: new FakeAudioParam(), Q: new FakeAudioParam() });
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
  async decodeAudioData(buf: ArrayBuffer): Promise<AudioBuffer> {
    this.decodeCalls++;
    if (this.decodeImpl) return this.decodeImpl(buf);
    return this.createBuffer(2, 48000 * 30, 48000);
  }
  async resume() {
    this.state = 'running';
  }
  async close() {
    this.state = 'closed';
    this.closeCount++;
  }
}

describe('1B.1-02 · SharedAudioMixer, MusicDirector, 3-track PlayOptions & scene priority', () => {
  it('merges legacy PlayOptions safely and preserves explicit 0 and false values across DualSlotSaveManager reload', () => {
    const world = loadM1CampaignData();
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const p = createStarterProfile(world.gearPool);
    const acct = createDefaultAccountState(p);
    // Legacy save lacking music / cinematics / simplifiedEffects
    (acct as { playOptions?: Record<string, unknown> }).playOptions = {
      effects: 70,
      alerts: 0,
      mute: false,
      highContrast: true,
      reduceShake: true,
      guidance: false,
      telemetry: true,
    };
    sm.saveAccount(acct);
    const loadedLegacy = sm.loadAccount().data!.playOptions!;
    expect(loadedLegacy).toEqual({
      effects: 70,
      alerts: 0,
      music: DEFAULT_PLAY_OPTIONS.music,
      mute: false,
      highContrast: true,
      reduceShake: true,
      cinematics: true,
      simplifiedEffects: false,
      guidance: false,
      telemetry: true,
      displayTitleMode: DEFAULT_PLAY_OPTIONS.displayTitleMode,
    });

    // Explicit 0 and false values must persist intact
    acct.playOptions = normalizePlayOptions({
      effects: 0,
      alerts: 0,
      music: 0,
      mute: true,
      cinematics: false,
      simplifiedEffects: true,
    });
    sm.saveAccount(acct);
    const loadedZero = sm.loadAccount().data!.playOptions!;
    expect(loadedZero.effects).toBe(0);
    expect(loadedZero.alerts).toBe(0);
    expect(loadedZero.music).toBe(0);
    expect(loadedZero.mute).toBe(true);
    expect(loadedZero.cinematics).toBe(false);
    expect(loadedZero.simplifiedEffects).toBe(true);
  });

  it('resolves scene priority strictly and falls back gracefully when abyss/anton tracks are not yet registered', () => {
    const fourTracks = new Set<BgmSceneId>(['town', 'field', 'boss', 'clear']);
    const sixTracks = new Set<BgmSceneId>(['town', 'field', 'boss', 'clear', 'abyss', 'anton']);

    // Priority 1: confirmed victory beats everything
    expect(
      resolveBgmScene({ inCombatView: true, roomType: 'boss', abyssGuardianActive: true, antonRaidActive: true, victoryConfirmed: true }, sixTracks)
    ).toBe('clear');

    // Priority 2: active abyss guardian beats anton and boss (but falls back to boss/field when abyss missing)
    expect(
      resolveBgmScene({ inCombatView: true, roomType: 'fairy_shrine', abyssGuardianActive: true, antonRaidActive: true }, sixTracks)
    ).toBe('abyss');
    expect(
      resolveBgmScene({ inCombatView: true, roomType: 'fairy_shrine', abyssGuardianActive: true }, fourTracks)
    ).toBe('field');
    expect(
      resolveBgmScene({ inCombatView: true, roomType: 'boss', abyssGuardianActive: true }, fourTracks)
    ).toBe('boss');

    // Priority 3: anton raid combat beats normal boss/field (falls back when anton missing)
    expect(resolveBgmScene({ inCombatView: true, roomType: 'combat', antonRaidActive: true }, sixTracks)).toBe('anton');
    expect(resolveBgmScene({ inCombatView: true, roomType: 'boss', antonRaidActive: true }, fourTracks)).toBe('boss');

    // Priority 4-6: boss, field, town
    expect(resolveBgmScene({ inCombatView: true, roomType: 'boss' }, fourTracks)).toBe('boss');
    expect(resolveBgmScene({ inCombatView: true, roomType: 'combat' }, fourTracks)).toBe('field');
    expect(resolveBgmScene({ inCombatView: false }, fourTracks)).toBe('town');
  });

  it('never creates AudioContext or fetches BGM when muted at cold boot, and starts latest desired scene on unmute', async () => {
    let created = 0;
    const ctx = new FakeAudioContext();
    const mixer = new SharedAudioMixer({
      createContext: () => {
        created++;
        return ctx as unknown as AudioContext;
      },
    });
    const fetchedUrls: string[] = [];
    const director = new MusicDirector(mixer, {
      loader: {
        fetchArrayBuffer: async (url) => {
          fetchedUrls.push(url);
          return new ArrayBuffer(16);
        },
      },
      crossfadeSec: 0.05,
    });

    mixer.applyOptions({ effects: 85, alerts: 100, music: 40, mute: true });
    director.syncScene({ inCombatView: false });
    director.syncScene({ inCombatView: true, roomType: 'boss' });
    await Promise.resolve();
    expect(created).toBe(0);
    expect(fetchedUrls).toEqual([]);
    expect(director.getSnapshot().desiredScene).toBe('boss');

    // Unmute -> immediately opens once and loads ONLY the latest desired scene ('boss')
    mixer.applyOptions({ effects: 85, alerts: 100, music: 40, mute: false });
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('boss'));
    expect(created).toBe(1);
    expect(fetchedUrls).toEqual(['/audio/bgm/boss.ogg']);

    director.dispose();
    mixer.dispose();
    expect(ctx.closeCount).toBe(1);
  });

  it('discards stale out-of-order A->B->C fetch completions and recovers cleanly after decode failure', async () => {
    const ctx = new FakeAudioContext();
    const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
    const gates = new Map<string, ReturnType<typeof deferred<ArrayBuffer>>>();
    let failFieldOnce = true;

    const director = new MusicDirector(mixer, {
      loader: {
        fetchArrayBuffer: (url) => {
          if (url.endsWith('/field.ogg') && failFieldOnce) {
            failFieldOnce = false;
            return Promise.reject(new Error('corrupt ogg'));
          }
          const d = deferred<ArrayBuffer>();
          gates.set(url, d);
          return d.promise;
        },
      },
      crossfadeSec: 0.02,
    });

    // Rapid A (town) -> B (field, fails) -> C (boss)
    director.setScene('town');
    director.setScene('field');
    director.setScene('boss');

    // Resolve stale A first -> must NOT hijack C
    gates.get('/audio/bgm/town.ogg')!.resolve(new ArrayBuffer(8));
    await Promise.resolve();
    await Promise.resolve();
    expect(director.getSnapshot().playingScene).toBeNull();

    // Resolve C -> becomes active
    gates.get('/audio/bgm/boss.ogg')!.resolve(new ArrayBuffer(8));
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('boss'));
    expect(director.getSnapshot().lastError).toBeNull();

    // Retry B (field) later -> succeeds cleanly
    director.setScene('field');
    gates.get('/audio/bgm/field.ogg')!.resolve(new ArrayBuffer(8));
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('field'));

    // Re-selecting same scene ('field') is a no-op (no duplicate decode)
    const beforeDecodes = ctx.decodeCalls;
    director.setScene('field');
    await Promise.resolve();
    expect(ctx.decodeCalls).toBe(beforeDecodes);

    director.dispose();
    mixer.dispose();
  });

  it('keeps active sources & decoded buffers bounded across 20 scene transitions, preserves pause position, and isolates viewport disposal from shared AudioContext', async () => {
    const manifest = loadBgmManifest();
    const ctx = new FakeAudioContext();
    const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
    const director = new MusicDirector(mixer, {
      manifest,
      loader: { fetchArrayBuffer: async () => new ArrayBuffer(16) },
      crossfadeSec: 0.01,
    });

    // 20 rapid enter/exit cycles between town & field/boss
    const cycle: BgmSceneId[] = ['town', 'field', 'boss', 'clear'];
    for (let i = 0; i < 20; i++) {
      const target = cycle[i % cycle.length];
      director.setScene(target);
      await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe(target));
    }
    // Wait for short crossfade cleanup
    await new Promise((r) => setTimeout(r, 70));
    const snap = director.getSnapshot();
    expect(snap.activeSourceCount).toBe(1);
    expect(snap.cachedBufferCount).toBe(1);

    // Pause / blur captures offset and resumes at saved position without re-decoding
    const decodesBeforePause = ctx.decodeCalls;
    ctx.currentTime = 4.25;
    director.setSuspended(true);
    expect(director.getSnapshot().activeSourceCount).toBe(0);
    ctx.currentTime = 12.0;
    director.setSuspended(false);
    expect(ctx.decodeCalls).toBe(decodesBeforePause);
    expect(ctx.sources.at(-1)!.startedAt!.offset).toBeGreaterThan(4.0);

    // Foreground ArenaFilm / WeaponRecognition silences background viewport without closing shared AudioContext
    const bgAudio = new ArcadeAudioEngine(mixer, { label: 'town-bg' });
    const fgAudio = new ArcadeAudioEngine(mixer, { label: 'arena-film', exclusiveForeground: true });
    expect(bgAudio.voiceGroup.isActive).toBe(false);
    expect(fgAudio.voiceGroup.isActive).toBe(true);
    fgAudio.dispose();
    expect(ctx.closeCount).toBe(0); // Shared context stays open!
    expect(bgAudio.voiceGroup.isActive).toBe(true);
    bgAudio.dispose();
    expect(ctx.closeCount).toBe(0);
    expect(mixer.getDiagnostics().voiceGroupCount).toBe(0);

    // Only mixer disposal closes the shared AudioContext
    director.dispose();
    mixer.dispose();
    expect(ctx.closeCount).toBe(1);
  });

  it('1B.2-07: verifies all 6 BGM scenes live (normal -> shrine -> abyss guardian -> cleared -> restart -> anton raid -> clear -> town)', async () => {
    const core = loadValidatedGameData();
    const m1 = loadM1CampaignData();
    const manifest = loadBgmManifest();
    expect(manifest.tracks).toHaveLength(6);

    const ctx = new FakeAudioContext();
    const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
    const director = new MusicDirector(mixer, {
      manifest,
      loader: { fetchArrayBuffer: async () => new ArrayBuffer(16) },
      crossfadeSec: 0.01,
    });

    const syncFromRun = (engine: DungeonRunEngine) => {
      const roomDef = engine.getCurrentRoomDef();
      const abyssActive =
        engine.hellMode &&
        engine.hellPillarSpawned &&
        !engine.hellIntrusionCleared &&
        engine.enemies.some((e) => e.def.id === 'boss_hell_steel_king' || e.def.id.startsWith('mob_abyss_'));
      const victoryConfirmed =
        engine.status === 'cleared' &&
        Boolean(engine.clearSettlement && engine.clearSettlement.runId === engine.runId);
      director.syncScene({
        victoryConfirmed,
        abyssGuardianActive: abyssActive,
        antonRaidActive: engine.isAntonRaid,
        roomType: roomDef?.type ?? 'combat',
        inCombatView: true,
        playerDead: engine.status === 'player_dead',
      });
    };

    // 1. Hell Party campaign run: normal room -> fairy shrine (guardian NOT spawned yet) -> must stay 'field'
    const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
    const profile = createStarterProfile(m1.gearPool, 'weapon_master');
    profile.level = 85;
    profile.materials.hellInvitations = 500;
    const hellDungeon = m1.dungeons.find((d) => d.rooms.some((r) => r.type === 'fairy_shrine'))!;
    const shrineRoom = hellDungeon.rooms.find((r) => r.type === 'fairy_shrine')!;
    const hellRun = new DungeonRunEngine({
      coreData: core,
      m1Data: m1,
      profile,
      dungeon: hellDungeon,
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
      hellMode: true,
    });

    // Normal room -> field
    syncFromRun(hellRun);
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('field'));

    // Before guardian spawns in shrine room -> MUST NOT switch to abyss prematurely!
    hellRun.hellPillarSpawned = false;
    syncFromRun(hellRun);
    expect(director.getSnapshot().desiredScene).toBe('field');

    // Enter fairy shrine -> guardian spawns -> switches to 'abyss'
    hellRun.enterRoom(shrineRoom.coord, 'west');
    syncFromRun(hellRun);
    expect(hellRun.hellPillarSpawned).toBe(true);
    expect(hellRun.enemies.some((e) => e.def.id === 'boss_hell_steel_king')).toBe(true);
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('abyss'));

    // Defeat abyss guardian -> hellIntrusionCleared becomes true -> leaves 'abyss' back to 'field'
    for (const e of hellRun.enemies) {
      e.hp = 0;
    }
    hellRun.step(createEmptyRawInput());
    expect(hellRun.hellIntrusionCleared).toBe(true);
    syncFromRun(hellRun);
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('field'));

    // Restart / resume snapshot of already-cleared abyss room MUST NOT replay 'abyss'
    const snap = hellRun.buildRoomSnapshot();
    const resumedRun = new DungeonRunEngine({
      coreData: core,
      m1Data: m1,
      profile,
      dungeon: hellDungeon,
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
      hellMode: true,
      resumeSnapshot: snap,
    });
    syncFromRun(resumedRun);
    expect(director.getSnapshot().desiredScene).toBe('field');

    // 2. Anton Raid zone -> 'anton' -> boss victory commit -> 'clear' -> Town -> 'town'
    const antonDungeon = m1.dungeons.find((d) => d.region === 'anton_raid')!;
    const antonBossRoom = antonDungeon.rooms.find((r) => r.type === 'boss')!;
    const antonRun = new DungeonRunEngine({
      coreData: core,
      m1Data: m1,
      profile,
      dungeon: antonDungeon,
      difficulty: 'normal',
      seed: 48127,
      saveManager: sm,
      isAntonRaid: true,
    });
    syncFromRun(antonRun);
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('anton'));

    antonRun.enterRoom(antonBossRoom.coord, 'west');
    syncFromRun(antonRun);
    expect(director.getSnapshot().desiredScene).toBe('anton');
    for (const e of antonRun.enemies) e.hp = 0;
    antonRun.step(createEmptyRawInput());
    syncFromRun(antonRun);
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('clear'));

    // Return to Town -> 'town'
    director.syncScene({ inCombatView: false });
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('town'));

    director.dispose();
    mixer.dispose();
  });

  it('P1 · 02: recovers cleanly from rapid A->B->A->B round-trips during BOTH fetch and decode without pause/resume', async () => {
    const ctx = new FakeAudioContext();
    const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
    const fetchGates: Array<{ url: string; gate: ReturnType<typeof deferred<ArrayBuffer>> }> = [];

    const director = new MusicDirector(mixer, {
      loader: {
        fetchArrayBuffer: (url) => {
          const gate = deferred<ArrayBuffer>();
          fetchGates.push({ url, gate });
          return gate.promise;
        },
      },
      crossfadeSec: 0.01,
    });

    // 1. Start in field (A)
    director.syncScene({ inCombatView: true, roomType: 'combat' });
    fetchGates.pop()!.gate.resolve(new ArrayBuffer(8));
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('field'));

    // 2. Enter boss (B) with suspended download -> immediately return to field (A) -> release late B download -> re-enter boss (B)
    director.syncScene({ inCombatView: true, roomType: 'boss' });
    const firstBossFetch = fetchGates.pop()!;
    expect(firstBossFetch.url).toContain('/boss.ogg');

    // Return to A while B is still downloading -> MUST cancel stale B slot!
    director.syncScene({ inCombatView: true, roomType: 'combat' });
    expect(director.getSnapshot().inFlightRequestId).toBeNull();

    // Release stale B download -> must NOT hijack A
    firstBossFetch.gate.resolve(new ArrayBuffer(8));
    await Promise.resolve();
    await Promise.resolve();
    expect(director.getSnapshot().playingScene).toBe('field');

    // Re-enter B -> MUST immediately start a fresh boss fetch & play boss WITHOUT pause/resume!
    director.syncScene({ inCombatView: true, roomType: 'boss' });
    const secondBossFetch = fetchGates.pop();
    expect(secondBossFetch?.url).toContain('/boss.ogg');
    secondBossFetch!.gate.resolve(new ArrayBuffer(8));
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('boss'));
    expect(director.getSnapshot().activeSourceCount).toBeLessThanOrEqual(2);

    // 3. Repeat A->B->A->B while decodeAudioData is suspended!
    let decodeGate: ReturnType<typeof deferred<AudioBuffer>> | null = null;
    ctx.decodeImpl = () => {
      decodeGate = deferred<AudioBuffer>();
      return decodeGate.promise;
    };

    director.syncScene({ inCombatView: true, roomType: 'combat' });
    fetchGates.pop()!.gate.resolve(new ArrayBuffer(8));
    await vi.waitFor(() => expect(decodeGate).not.toBeNull());
    const staleDecode = decodeGate!;
    decodeGate = null;

    // Return to boss (already playing) while field decode is pending -> cancels slot
    director.syncScene({ inCombatView: true, roomType: 'boss' });
    expect(director.getSnapshot().inFlightRequestId).toBeNull();
    staleDecode.resolve(ctx.createBuffer(2, 48000 * 10, 48000));
    await Promise.resolve();
    await Promise.resolve();
    expect(director.getSnapshot().playingScene).toBe('boss');

    // Switch back to field -> starts cleanly and plays field!
    ctx.decodeImpl = undefined;
    director.syncScene({ inCombatView: true, roomType: 'combat' });
    fetchGates.pop()!.gate.resolve(new ArrayBuffer(8));
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('field'));

    await new Promise((r) => setTimeout(r, 50));
    expect(director.getSnapshot().activeSourceCount).toBe(1);
    expect(director.getSnapshot().cachedBufferCount).toBe(1);

    director.dispose();
    mixer.dispose();
  });

  it('P2 · 02: performs bounded device recovery after initial refusal without per-frame spam and plays only latest scene', async () => {
    let nowMs = 1000;
    let shouldFail = true;
    let attempts = 0;
    const ctx = new FakeAudioContext();
    const mixer = new SharedAudioMixer({
      nowMs: () => nowMs,
      createContext: () => {
        attempts++;
        if (shouldFail) throw new Error('Audio output unavailable');
        return ctx as unknown as AudioContext;
      },
    });
    const fetched: string[] = [];
    const director = new MusicDirector(mixer, {
      loader: {
        fetchArrayBuffer: async (url) => {
          fetched.push(url);
          return new ArrayBuffer(16);
        },
      },
      crossfadeSec: 0.01,
    });

    // Initial boot fails once
    director.syncScene({ inCombatView: false });
    expect(attempts).toBe(1);
    expect(mixer.isDeviceUnavailable).toBe(true);

    // Per-frame ensureContext() calls MUST NOT retry when deviceUnavailable=true
    for (let i = 0; i < 30; i++) {
      expect(mixer.ensureContext(true)).toBeNull();
    }
    expect(attempts).toBe(1);

    // Audio device recovers -> scene transition to combat retries once and starts ONLY latest scene ('field')
    shouldFail = false;
    nowMs += 500;
    director.syncScene({ inCombatView: true, roomType: 'combat' });
    await vi.waitFor(() => expect(director.getSnapshot().playingScene).toBe('field'));
    expect(attempts).toBe(2);
    expect(mixer.isDeviceUnavailable).toBe(false);
    expect(fetched).toEqual(['/audio/bgm/field.ogg']);

    director.dispose();
    mixer.dispose();
  });
});
