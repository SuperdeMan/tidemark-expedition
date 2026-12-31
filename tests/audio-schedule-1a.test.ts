import { afterEach, describe, expect, it } from 'vitest';
import type { CombatEvent } from '@core/types';
import {
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  switchActiveLineageClass,
} from '@core/index';
import { ArcadeAudioEngine } from '../src/render/audio';
import { createAudioThrottleState, planAudioTick } from '../src/render/audioSchedule';

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permutations(rest)) {
      out.push([items[i], ...tail]);
    }
  }
  return out;
}

interface ParamOp {
  kind: 'set' | 'linear' | 'exp' | 'cancel';
  value: number;
  time: number;
}

class MockAudioParam {
  value = 1;
  ops: ParamOp[] = [];
  setValueAtTime(v: number, t: number) {
    this.ops.push({ kind: 'set', value: v, time: t });
    this.value = v;
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.ops.push({ kind: 'linear', value: v, time: t });
    this.value = v;
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    this.ops.push({ kind: 'exp', value: v, time: t });
    this.value = v;
  }
  cancelScheduledValues(t: number) {
    this.ops = this.ops.filter((o) => o.time < t);
  }
  evalAt(t: number, fallback: number): number {
    let curVal = fallback;
    let curTime = 0;
    for (let i = 0; i < this.ops.length; i++) {
      const op = this.ops[i];
      if (op.time > t) {
        if (op.kind === 'linear' && op.time > curTime) {
          const ratio = (t - curTime) / (op.time - curTime);
          return curVal + (op.value - curVal) * ratio;
        }
        if (op.kind === 'exp' && op.time > curTime && curVal > 0 && op.value > 0) {
          const ratio = (t - curTime) / (op.time - curTime);
          return curVal * Math.pow(op.value / curVal, ratio);
        }
        return curVal;
      }
      curVal = op.value;
      curTime = op.time;
    }
    return curVal;
  }
}

class MockAudioNode {
  targets: MockAudioNode[] = [];
  connect(dest: MockAudioNode) {
    this.targets.push(dest);
    return dest;
  }
}

class MockGainNode extends MockAudioNode {
  gain = new MockAudioParam();
}

class MockFilterNode extends MockAudioNode {
  type = 'lowpass';
  frequency = new MockAudioParam();
  Q = new MockAudioParam();
}

class MockOscillatorNode extends MockAudioNode {
  type: OscillatorType = 'sine';
  frequency = new MockAudioParam();
  startTime = 0;
  stopTime = 0;
  start(t = 0) {
    this.startTime = t;
  }
  stop(t = 0) {
    this.stopTime = t;
  }
}

class MockAudioBuffer {
  private readonly data: Float32Array;
  constructor(
    public readonly numberOfChannels: number,
    public readonly length: number,
    public readonly sampleRate: number
  ) {
    this.data = new Float32Array(length);
  }
  getChannelData() {
    return this.data;
  }
}

class MockBufferSourceNode extends MockAudioNode {
  buffer: MockAudioBuffer | null = null;
  startTime = 0;
  stopTime = 0;
  start(t = 0) {
    this.startTime = t;
  }
  stop(t = 0) {
    this.stopTime = t;
  }
}

class MockAudioContext {
  state: 'running' | 'suspended' | 'closed' = 'running';
  currentTime = 0;
  sampleRate = 44100;
  destination = new MockAudioNode();
  gains: MockGainNode[] = [];
  oscillators: MockOscillatorNode[] = [];
  bufferSources: MockBufferSourceNode[] = [];
  closeCalls = 0;

  createGain() {
    const g = new MockGainNode();
    this.gains.push(g);
    return g;
  }
  createOscillator() {
    const o = new MockOscillatorNode();
    this.oscillators.push(o);
    return o;
  }
  createBiquadFilter() {
    return new MockFilterNode();
  }
  createBuffer(ch: number, len: number, sr: number) {
    return new MockAudioBuffer(ch, len, sr);
  }
  createBufferSource() {
    const b = new MockBufferSourceNode();
    this.bufferSources.push(b);
    return b;
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    this.closeCalls += 1;
    return Promise.resolve();
  }

  /** Find which bus ('effects' | 'alerts' | 'other') a source node routes to. */
  busOf(node: MockAudioNode): 'effects' | 'alerts' | 'other' {
    const effectsBus = this.gains[0];
    const alertsBus = this.gains[1];
    const visited = new Set<MockAudioNode>();
    const stack: MockAudioNode[] = [node];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === effectsBus) return 'effects';
      if (cur === alertsBus) return 'alerts';
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const next of cur.targets) stack.push(next);
    }
    return 'other';
  }

  /** Synthesize exact pre-limiter linear PCM mix across [0, durationSec] at sampleRate. */
  renderLinearMix(durationSec: number): { peak: number; clippedSamples: number; samples: Float32Array } {
    const sr = this.sampleRate;
    const total = Math.ceil(durationSec * sr);
    const out = new Float32Array(total);
    const effectsBus = this.gains[0];
    const alertsBus = this.gains[1];
    const duckBus = this.gains[2];

    const findEnvGain = (src: MockAudioNode): MockGainNode | null => {
      const seen = new Set<MockAudioNode>();
      const queue = [...src.targets];
      while (queue.length) {
        const cur = queue.shift()!;
        if (seen.has(cur)) continue;
        seen.add(cur);
        if (cur instanceof MockGainNode && cur !== effectsBus && cur !== alertsBus && cur !== duckBus) {
          return cur;
        }
        queue.push(...cur.targets);
      }
      return null;
    };

    const sampleWave = (type: OscillatorType, phase: number): number => {
      const p = ((phase % 1) + 1) % 1;
      switch (type) {
        case 'sine':
          return Math.sin(p * Math.PI * 2);
        case 'triangle':
          return 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25));
        case 'sawtooth':
          return 2 * (p - Math.floor(p + 0.5));
        case 'square':
          return p < 0.5 ? 1 : -1;
        default:
          return Math.sin(p * Math.PI * 2);
      }
    };

    for (const osc of this.oscillators) {
      const bus = this.busOf(osc);
      const env = findEnvGain(osc);
      const i0 = Math.max(0, Math.floor(osc.startTime * sr));
      const i1 = Math.min(total, Math.ceil(osc.stopTime * sr));
      let phase = 0;
      for (let i = i0; i < i1; i++) {
        const t = i / sr;
        const freq = Math.max(10, osc.frequency.evalAt(t, 440));
        phase += freq / sr;
        const envVal = env ? env.gain.evalAt(t, env.gain.value) : 1;
        const busVal =
          bus === 'effects'
            ? (effectsBus?.gain.value ?? 1) * (duckBus ? duckBus.gain.evalAt(t, duckBus.gain.value) : 1)
            : bus === 'alerts'
              ? alertsBus?.gain.value ?? 1
              : 1;
        out[i] += sampleWave(osc.type, phase) * envVal * busVal;
      }
    }

    for (const src of this.bufferSources) {
      if (!src.buffer) continue;
      const buf = src.buffer.getChannelData();
      const bus = this.busOf(src);
      const env = findEnvGain(src);
      const i0 = Math.max(0, Math.floor(src.startTime * sr));
      const i1 = Math.min(total, Math.ceil(src.stopTime * sr));
      for (let i = i0; i < i1; i++) {
        const t = i / sr;
        const idx = i - i0;
        const raw = idx < buf.length ? buf[idx] : 0;
        const envVal = env ? env.gain.evalAt(t, env.gain.value) : 1;
        const busVal =
          bus === 'effects'
            ? (effectsBus?.gain.value ?? 1) * (duckBus ? duckBus.gain.evalAt(t, duckBus.gain.value) : 1)
            : bus === 'alerts'
              ? alertsBus?.gain.value ?? 1
              : 1;
        out[i] += raw * envVal * busVal;
      }
    }

    let peak = 0;
    let clippedSamples = 0;
    for (let i = 0; i < out.length; i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
      if (a > 1.0) clippedSamples += 1;
    }
    return { peak, clippedSamples, samples: out };
  }
}

const originalWindow = globalThis.window;
afterEach(() => {
  if (originalWindow === undefined) {
    // @ts-expect-error restoring undefined window in node env
    delete globalThis.window;
  } else {
    globalThis.window = originalWindow;
  }
});

function installMockAudioWindow(onConstruct?: () => void) {
  const instances: MockAudioContext[] = [];
  class WrappedMockCtx extends MockAudioContext {
    constructor() {
      super();
      onConstruct?.();
      instances.push(this);
    }
  }
  // @ts-expect-error minimal window stub for audio unit tests
  globalThis.window = { AudioContext: WrappedMockCtx };
  return instances;
}

describe('1A-04 · same-tick audio scheduling, permutations, isolation and headroom', () => {
  const cueEvt: CombatEvent = { tick: 10, type: 'boss_cue', text: 'mateka_white_flash' };
  const counterEvt: CombatEvent = {
    tick: 10,
    type: 'counter',
    weaponSubType: 'katana',
    contact: { x: 420, y: 375, z: 40 },
  };
  const groggyEvt: CombatEvent = { tick: 10, type: 'groggy_break' };
  const hitEvt: CombatEvent = {
    tick: 10,
    type: 'hit',
    weaponSubType: 'katana',
    contact: { x: 420, y: 375, z: 40 },
  };

  it('schedules all 6 permutations of [boss_cue, counter, groggy_break] identically without drops or doubles', () => {
    const perms = permutations([cueEvt, counterEvt, groggyEvt]);
    expect(perms).toHaveLength(6);

    for (const seq of perms) {
      const throttle = createAudioThrottleState();
      const plan = planAudioTick(seq, throttle, 100);
      expect(plan.bossCues).toEqual([{ kind: 'mateka_white_flash', delaySec: 0, track: 'alerts' }]);
      expect(plan.counter).toBe(true);
      expect(plan.groggyBreak).toBe(true);
      expect(plan.primary).toMatchObject({ kind: 'weapon_hit', weaponSubType: 'katana' });

      const contexts = installMockAudioWindow();
      const audio = new ArcadeAudioEngine();
      audio.handleEvents(seq, undefined, 100);
      expect(contexts).toHaveLength(1);
      const ctx = contexts[0];
      const alertOscs = ctx.oscillators.filter((o) => ctx.busOf(o) === 'alerts');
      const effectOscs = ctx.oscillators.filter((o) => ctx.busOf(o) === 'effects');
      // 2 alert oscillators (mateka_white_flash), 1 weapon hit + 2 counter + 4 groggy = 7 effect oscillators
      expect(alertOscs).toHaveLength(2);
      expect(effectOscs).toHaveLength(7);
      audio.dispose();
    }
  });

  it('schedules all 24 permutations of [boss_cue, counter, groggy_break, hit] identically on both tracks', () => {
    const perms = permutations([cueEvt, counterEvt, groggyEvt, hitEvt]);
    expect(perms).toHaveLength(24);

    for (const seq of perms) {
      const throttle = createAudioThrottleState();
      const plan = planAudioTick(seq, throttle, 200);
      expect(plan.bossCues).toHaveLength(1);
      expect(plan.bossCues[0].track).toBe('alerts');
      expect(plan.counter).toBe(true);
      expect(plan.groggyBreak).toBe(true);
      expect(plan.primary).toMatchObject({ kind: 'weapon_hit', weaponSubType: 'katana', coalescedCount: 2 });

      const contexts = installMockAudioWindow();
      const audio = new ArcadeAudioEngine();
      audio.handleEvents(seq, undefined, 200);
      const ctx = contexts[0];
      expect(ctx.oscillators.filter((o) => ctx.busOf(o) === 'alerts')).toHaveLength(2);
      expect(ctx.oscillators.filter((o) => ctx.busOf(o) === 'effects')).toHaveLength(7);
      audio.dispose();
    }
  });

  it('preserves double boss_cue staggering, adjacent-tick emphasis cues, and 28ms normal-hit throttling', () => {
    const throttle = createAudioThrottleState();

    // Double boss_cue + hit on tick 1
    const doubleCue = planAudioTick(
      [
        { tick: 1, type: 'boss_cue', text: 'windup_slash' },
        { tick: 1, type: 'boss_cue', text: 'mateka_white_flash' },
        hitEvt,
      ],
      throttle,
      100
    );
    expect(doubleCue.bossCues).toEqual([
      { kind: 'windup_slash', delaySec: 0, track: 'alerts' },
      { kind: 'mateka_white_flash', delaySec: 0.025, track: 'alerts' },
    ]);
    expect(doubleCue.primary?.kind).toBe('weapon_hit');

    // Adjacent tick 16ms later (or even 0ms later in 30Hz double step):
    // normal hit is throttled (<28ms), while counter & groggy_break are NEVER blocked!
    const nextNormalHit = planAudioTick([hitEvt], throttle, 116);
    expect(nextNormalHit.primary).toBeNull();

    const nextEmphasisSameFrame = planAudioTick(
      [{ tick: 2, type: 'counter' }, groggyEvt],
      throttle,
      116
    );
    expect(nextEmphasisSameFrame.counter).toBe(true);
    expect(nextEmphasisSameFrame.groggyBreak).toBe(true);
    // Counter without contact does not invent a weapon hit bed
    expect(nextEmphasisSameFrame.primary).toBeNull();

    // After 28ms window passes, normal hit resumes
    const resumedHit = planAudioTick([hitEvt], throttle, 130);
    expect(resumedHit.primary?.kind).toBe('weapon_hit');

    // Counter with real contact is allowed 1 hit bed even immediately after normal hit
    const contactCounter = planAudioTick([counterEvt], throttle, 140);
    expect(contactCounter.counter).toBe(true);
    expect(contactCounter.primary?.kind).toBe('weapon_hit');
  });

  it('never drops counter or groggy_break across consecutive logic ticks in the same 30Hz display frame (0ms / 1ms / 16.67ms) while keeping peak < 1.0', () => {
    for (const gapMs of [0, 1, 1000 / 60]) {
      const contexts = installMockAudioWindow();
      const audio = new ArcadeAudioEngine();
      audio.setVolume(100, 100);
      audio.unlock();
      const ctx = contexts[0];

      const tick1Events: CombatEvent[] = [
        { tick: 10, type: 'boss_cue', text: 'windup_sweep' },
        { tick: 10, type: 'counter' },
        { tick: 10, type: 'groggy_break' },
      ];
      const tick2Events: CombatEvent[] = [
        { tick: 11, type: 'boss_cue', text: 'mateka_white_flash' },
        { tick: 11, type: 'counter' },
        { tick: 11, type: 'groggy_break' },
      ];

      ctx.currentTime = 0.1;
      audio.handleEvents(tick1Events, undefined, 100);
      const firstPlan = audio.lastPlan!;
      expect(firstPlan.bossCues).toHaveLength(1);
      expect(firstPlan.counter).toBe(true);
      expect(firstPlan.groggyBreak).toBe(true);

      // Same display frame (ctx.currentTime unchanged at 0ms/1ms gap)
      ctx.currentTime = 0.1 + gapMs / 1000;
      audio.handleEvents(tick2Events, undefined, 100 + gapMs);
      const secondPlan = audio.lastPlan!;
      expect(secondPlan.bossCues).toHaveLength(1);
      expect(secondPlan.counter).toBe(true);
      expect(secondPlan.groggyBreak).toBe(true);

      // Both ticks emitted all 3 categories: 4 alert oscs + (2+4)*2 = 12 effect oscs
      expect(ctx.oscillators.filter((o) => ctx.busOf(o) === 'alerts')).toHaveLength(4);
      expect(ctx.oscillators.filter((o) => ctx.busOf(o) === 'effects')).toHaveLength(12);

      const mix = ctx.renderLinearMix(0.8);
      expect(mix.peak).toBeLessThanOrEqual(0.99);
      expect(mix.clippedSamples).toBe(0);
      audio.dispose();
    }

    // Logical clock reset (e.g. Dojo restart to tick 0) must not get stuck behind previous high tick time
    const throttle = createAudioThrottleState();
    expect(planAudioTick([hitEvt], throttle, 5000).primary?.kind).toBe('weapon_hit');
    expect(planAudioTick([hitEvt], throttle, 0).primary?.kind).toBe('weapon_hit');
  });

  it('does not block a next-tick hit after a boss_cue-only tick', () => {
    const throttle = createAudioThrottleState();
    const cueOnly = planAudioTick([cueEvt], throttle, 500);
    expect(cueOnly.bossCues).toHaveLength(1);
    const immediateHit = planAudioTick([hitEvt], throttle, 505);
    expect(immediateHit.primary?.kind).toBe('weapon_hit');
  });

  it('respects volume isolation (0/95 and 95/0), mute, dispose, and device refusal', () => {
    // 1. Effects=0, Alerts=95: zero effect oscillators, alerts play cleanly
    let contexts = installMockAudioWindow();
    let audio = new ArcadeAudioEngine();
    audio.setVolume(0, 95);
    audio.handleEvents([cueEvt, counterEvt, groggyEvt, hitEvt], undefined, 100);
    expect(contexts).toHaveLength(1);
    expect(Math.round(contexts[0].gains[0].gain.value * 100)).toBe(0);
    expect(Math.round(contexts[0].gains[1].gain.value * 100)).toBe(95);
    expect(contexts[0].oscillators.filter((o) => ctxBus(contexts[0], o) === 'alerts')).toHaveLength(2);
    expect(contexts[0].oscillators.filter((o) => ctxBus(contexts[0], o) === 'effects')).toHaveLength(0);
    audio.dispose();
    expect(contexts[0].state).toBe('closed');

    // 2. Effects=95, Alerts=0: zero alert oscillators, effects play cleanly without ducking
    contexts = installMockAudioWindow();
    audio = new ArcadeAudioEngine();
    audio.setVolume(95, 0);
    audio.handleEvents([cueEvt, counterEvt, groggyEvt, hitEvt], undefined, 100);
    expect(Math.round(contexts[0].gains[0].gain.value * 100)).toBe(95);
    expect(Math.round(contexts[0].gains[1].gain.value * 100)).toBe(0);
    expect(contexts[0].oscillators.filter((o) => ctxBus(contexts[0], o) === 'alerts')).toHaveLength(0);
    expect(contexts[0].oscillators.filter((o) => ctxBus(contexts[0], o) === 'effects')).toHaveLength(7);
    audio.dispose();

    // 3. Muted: zero AudioContext opened
    contexts = installMockAudioWindow();
    audio = new ArcadeAudioEngine();
    audio.muted = true;
    audio.unlock();
    audio.handleEvents([cueEvt, counterEvt, groggyEvt, hitEvt], undefined, 100);
    expect(contexts).toHaveLength(0);
    audio.dispose();

    // 4. Disposed: zero contexts opened after dispose
    contexts = installMockAudioWindow();
    audio = new ArcadeAudioEngine();
    audio.dispose();
    audio.unlock();
    audio.handleEvents([cueEvt, hitEvt], undefined, 100);
    expect(contexts).toHaveLength(0);

    // 5. Device unavailable: fails once, never retries on subsequent events
    let attempts = 0;
    installMockAudioWindow(() => {
      attempts += 1;
      throw new Error('Audio output unavailable');
    });
    audio = new ArcadeAudioEngine();
    audio.handleEvents([hitEvt], undefined, 100);
    audio.handleEvents([cueEvt], undefined, 120);
    audio.handleEvents([groggyEvt], undefined, 140);
    expect(attempts).toBe(1);
    audio.dispose();
  });

  it('keeps pre-limiter linear mix below 1.0 (0 clipped samples) during a real 12-target dense burst with boss cues', () => {
    const coreData = loadValidatedGameData();
    const m1Data = loadM1CampaignData();
    const profile = createStarterProfile(m1Data.gearPool);
    profile.level = 85;
    profile.awakeningTier = 3;
    switchActiveLineageClass(profile, 'weapon_master', m1Data.gearPool);

    const dungeon = structuredClone(m1Data.dungeonById.lorien_1);
    const room0 = dungeon.rooms[0];
    const mobId = room0.spawns[0].split(':')[0];
    room0.spawns = [`${mobId}:12`];

    const engine = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      seed: 19,
      saveManager: null,
    });
    expect(engine.enemies).toHaveLength(12);
    // Pack all 12 enemies in front of the player so a single Draw Sword hits all 12 simultaneously
    engine.player.x = 400;
    engine.player.y = 375;
    engine.player.facing = 1;
    engine.enemies.forEach((e, idx) => {
      e.x = 450 + (idx % 4) * 18;
      e.y = 365 + Math.floor(idx / 4) * 8;
      e.hp = 500000;
      e.maxHp = 500000;
    });

    const contexts = installMockAudioWindow();
    const audio = new ArcadeAudioEngine();
    audio.setVolume(100, 100);
    audio.unlock();
    const ctx = contexts[0];

    let totalRealHits = 0;
    let totalBossCuesFired = 0;

    for (let t = 0; t < 30; t++) {
      ctx.currentTime = t / 60;
      const inp = createEmptyRawInput();
      if (t === 0) inp.quickSlots.G = true; // Draw Sword wide multi-target slash
      if (t === 8) inp.quickSlots.D = true; // Follow-up multi-hit skill
      if (t === 16) inp.attack = true;
      const evts = engine.step(inp);
      // Inject simultaneous boss warning cues + counter + groggy breaks on dense ticks
      if (t === 2 || t === 12) {
        evts.push({ tick: engine.tick, type: 'boss_cue', text: 'windup_sweep' });
        evts.push({ tick: engine.tick, type: 'boss_cue', text: 'mateka_white_flash' });
        evts.push({ tick: engine.tick, type: 'groggy_break' });
        totalBossCuesFired += 2;
      }
      totalRealHits += evts.filter((e) => e.type === 'hit' || e.type === 'counter').length;
      audio.handleEvents(evts, 'heavy', t * (1000 / 60));
    }

    expect(totalRealHits).toBeGreaterThanOrEqual(12);
    // Every injected boss_cue emitted its 2 oscillators (4 cues * 2 = 8 alert oscillators)
    const alertOscs = ctx.oscillators.filter((o) => ctx.busOf(o) === 'alerts');
    expect(alertOscs.length).toBeGreaterThanOrEqual(totalBossCuesFired * 2);

    const mix = ctx.renderLinearMix(1.0);
    expect(mix.peak).toBeGreaterThan(0.2);
    expect(mix.peak).toBeLessThanOrEqual(0.99);
    expect(mix.clippedSamples).toBe(0);

    audio.dispose();
  });
});

function ctxBus(ctx: MockAudioContext, node: MockAudioNode) {
  return ctx.busOf(node);
}
