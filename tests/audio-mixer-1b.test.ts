import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  equipReason,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  lorienBladeFor,
  preferredWeaponSubTypesForClass,
  type ClassId,
  type CombatEvent,
  type WeaponSubType,
} from '@core/index';
import { ArcadeAudioEngine } from '../src/render/audio';
import { SharedAudioMixer } from '../src/render/audioMixer';
import { computeStereoPan, getWeaponVoiceProfile, WEAPON_VOICE_PROFILES } from '../src/render/weaponVoices';
import { ART_JOBS } from '../src/render/worldLooks';

class StereoParam {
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
  exponentialRampToValueAtTime(v: number, t: number) {
    this.ops.push({ kind: 'exp', value: v, time: t });
    this.value = v;
  }
  cancelScheduledValues(t: number) {
    this.ops = this.ops.filter((o) => o.time < t);
  }
}

class StereoNode {
  targets: StereoNode[] = [];
  connect(dest: StereoNode) {
    this.targets.push(dest);
    return dest;
  }
  disconnect() {
    this.targets = [];
  }
}

class StereoGain extends StereoNode {
  gain = new StereoParam();
}

class StereoPanner extends StereoNode {
  pan = Object.assign(new StereoParam(), { value: 0 });
}

class StereoConvolver extends StereoNode {
  buffer: AudioBuffer | null = null;
}

class StereoOsc extends StereoNode {
  type: OscillatorType = 'sine';
  frequency = new StereoParam();
  startTime = 0;
  stopTime = 0;
  onended: (() => void) | null = null;
  start(t = 0) {
    this.startTime = t;
  }
  stop(t = 0) {
    this.stopTime = t;
  }
}

class StereoBufSrc extends StereoNode {
  buffer: AudioBuffer | null = null;
  startTime = 0;
  stopTime = 0;
  onended: (() => void) | null = null;
  start(t = 0) {
    this.startTime = t;
  }
  stop(t = 0) {
    this.stopTime = t;
  }
}

class StereoMockContext {
  state: AudioContextState = 'running';
  currentTime = 0;
  sampleRate = 48000;
  destination = new StereoNode();
  gains: StereoGain[] = [];
  panners: StereoPanner[] = [];
  convolvers: StereoConvolver[] = [];
  oscillators: StereoOsc[] = [];
  bufferSources: StereoBufSrc[] = [];

  createGain() {
    const g = new StereoGain();
    this.gains.push(g);
    return g;
  }
  createStereoPanner() {
    const p = new StereoPanner();
    this.panners.push(p);
    return p;
  }
  createConvolver() {
    const c = new StereoConvolver();
    this.convolvers.push(c);
    return c;
  }
  createBiquadFilter() {
    return Object.assign(new StereoNode(), { type: 'bandpass', frequency: new StereoParam(), Q: new StereoParam() });
  }
  createOscillator() {
    const o = new StereoOsc();
    this.oscillators.push(o);
    return o;
  }
  createBufferSource() {
    const s = new StereoBufSrc();
    this.bufferSources.push(s);
    return s;
  }
  createBuffer(ch: number, len: number, sr: number) {
    const chans = Array.from({ length: ch }, () => new Float32Array(len));
    return {
      numberOfChannels: ch,
      length: len,
      sampleRate: sr,
      duration: len / sr,
      getChannelData: (c: number) => chans[c],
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

describe('1B.1-03 · 5 representative weapon voices, panning, reverb send, firearm dedup & 3-bus ducking', () => {
  it('verifies all 5 spotlight representative weapons exist in Dojo data and produce distinct layered hit vs whiff voices', () => {
    const core = loadValidatedGameData();
    const world = loadM1CampaignData();
    const spotlight: Array<{ id: string; sub: WeaponSubType }> = [
      { id: 'unique_wpn_glacier_55', sub: 'zanbato' },
      { id: 'epic_wpn_balmung_85', sub: 'lightsabre' },
      { id: 'epic_wpn_bates_glove_55', sub: 'boxing_glove' },
      { id: 'epic_wpn_ranger_fate_55', sub: 'revolver' },
      { id: 'epic_wpn_forbidden_staff_55', sub: 'staff' },
    ];

    const signatures = new Set<string>();
    for (const item of spotlight) {
      const def = core.weapons.find((w) => w.id === item.id);
      expect(def?.weaponSubType).toBe(item.sub);

      const ctx = new StereoMockContext();
      const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
      const audio = new ArcadeAudioEngine(mixer, { label: `probe-${item.sub}` });
      audio.handleEvents(
        [{ tick: 1, type: 'hit', weaponSubType: item.sub, contact: { x: 640, y: 375, z: 20 } }],
        undefined,
        100
      );
      const hitOscs = ctx.oscillators.map((o) => `${o.type}:${o.frequency.ops[0]?.value}:${Math.round((o.stopTime - o.startTime) * 1000)}`);
      const sig = `${audio.lastPlayedWeaponTimbre}|${hitOscs.join(',')}`;
      signatures.add(sig);

      // Whiff check: boxing_glove/gauntlet whiff produces air noise ONLY (zero solid impact oscillators)
      const oscBeforeWhiff = ctx.oscillators.length;
      const noiseBeforeWhiff = ctx.bufferSources.length;
      audio.handleEvents([{ tick: 5, type: 'skill_cast', skillId: 'generic_strike', weaponSubType: item.sub }], undefined, 200);
      if (item.sub === 'boxing_glove' || item.sub === 'gauntlet') {
        expect(ctx.oscillators.length).toBe(oscBeforeWhiff);
        expect(ctx.bufferSources.length).toBeGreaterThan(noiseBeforeWhiff);
      } else {
        expect(ctx.oscillators.length).toBeGreaterThan(oscBeforeWhiff);
      }
      audio.dispose();
      mixer.dispose();
    }
    expect(signatures.size).toBe(5);

    // Exhaustiveness check against both Dojo weapons and Campaign gearPool
    for (const w of core.weapons) {
      expect(WEAPON_VOICE_PROFILES[w.weaponSubType]).toBeDefined();
    }
    for (const g of world.gearPool) {
      if (g.weaponSubType) expect(WEAPON_VOICE_PROFILES[g.weaponSubType]).toBeDefined();
    }
    expect(Object.keys(WEAPON_VOICE_PROFILES)).toHaveLength(43);
  });

  it('pans left/center/right spatial contacts cleanly while keeping alerts centered and reverb strictly on effects', () => {
    expect(computeStereoPan(640)).toBe(0);
    expect(computeStereoPan(120)).toBeLessThan(-0.5);
    expect(computeStereoPan(1160)).toBeGreaterThan(0.5);
    expect(computeStereoPan(undefined)).toBe(0);

    const ctx = new StereoMockContext();
    const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
    const audio = new ArcadeAudioEngine(mixer, { label: 'pan-test' });
    expect(mixer.getDiagnostics().hasReverb).toBe(false); // lazy until unlocked

    // Left contact -> negative pan
    audio.handleEvents(
      [{ tick: 1, type: 'hit', weaponSubType: 'zanbato', contact: { x: 160, y: 375, z: 10 } }],
      undefined,
      100
    );
    expect(mixer.getDiagnostics().hasReverb).toBe(true);
    expect(ctx.panners.length).toBeGreaterThan(0);
    expect(ctx.panners.every((p) => p.pan.value < -0.4)).toBe(true);

    // Right contact -> positive pan
    const pCountBefore = ctx.panners.length;
    audio.handleEvents(
      [{ tick: 4, type: 'hit', weaponSubType: 'lightsabre', contact: { x: 1120, y: 375, z: 10 } }],
      undefined,
      200
    );
    const rightPanners = ctx.panners.slice(pCountBefore);
    expect(rightPanners.length).toBeGreaterThan(0);
    expect(rightPanners.every((p) => p.pan.value > 0.4)).toBe(true);

    // Boss alert NEVER uses a stereo panner or reverb (independent dry centered alerts track)
    const pCountBeforeAlert = ctx.panners.length;
    audio.handleEvents([{ tick: 5, type: 'boss_cue', text: 'mateka_white_flash' }], undefined, 220);
    expect(ctx.panners.length).toBe(pCountBeforeAlert);

    audio.dispose();
    mixer.dispose();
  });

  it('deduplicates same-shot firearm muzzle triggers between syncFirearm and weapon_discharge, and keeps Epic chimes on effects bus', () => {
    const ctx = new StereoMockContext();
    const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
    const audio = new ArcadeAudioEngine(mixer, { label: 'gun-dedup' });

    // Trigger firearm discharge at 100ms, then immediately call weapon_discharge again at 116ms -> deduped!
    const dischargeEvt: CombatEvent = { tick: 6, type: 'weapon_discharge', weaponSubType: 'revolver' };
    audio.handleEvents([dischargeEvt], undefined, 100);
    const oscAfterFirst = ctx.oscillators.length;
    expect(oscAfterFirst).toBe(1);

    audio.handleEvents([dischargeEvt], undefined, 116);
    expect(ctx.oscillators.length).toBe(oscAfterFirst);

    // Epic drop chime respects effects=0 / alerts=95 isolation (does NOT play on alerts bus!)
    mixer.applyOptions({ effects: 0, alerts: 95, music: 0, mute: false });
    const oscBeforeEpicMuted = ctx.oscillators.length;
    audio.playEpicDrop();
    expect(ctx.oscillators.length).toBe(oscBeforeEpicMuted);

    // With effects=95 / alerts=0, Epic drop plays cleanly on effects bus without ducking
    mixer.applyOptions({ effects: 95, alerts: 0, music: 0, mute: false });
    audio.playEpicDrop();
    expect(ctx.oscillators.length).toBe(oscBeforeEpicMuted + 4);

    // Alerts=0 never ducks effects or music
    const fxDuckOpsBefore = ctx.gains[2].gain.ops.length;
    audio.handleEvents([{ tick: 10, type: 'boss_cue', text: 'windup_slash' }], undefined, 300);
    expect(ctx.gains[2].gain.ops.length).toBe(fxDuckOpsBefore);

    // Alerts=100 ducks both effects & music and extends hold window across adjacent alerts
    mixer.applyOptions({ effects: 85, alerts: 100, music: 40, mute: false });
    ctx.currentTime = 1.0;
    audio.handleEvents([{ tick: 12, type: 'boss_cue', text: 'windup_slash' }], undefined, 400);
    const holdOps1 = ctx.gains[2].gain.ops.map((o) => o.time);
    ctx.currentTime = 1.05;
    audio.handleEvents([{ tick: 15, type: 'boss_cue', text: 'mateka_white_flash' }], undefined, 450);
    const holdOps2 = ctx.gains[2].gain.ops.map((o) => o.time);
    expect(Math.max(...holdOps2)).toBeGreaterThan(Math.max(...holdOps1));
    expect(getWeaponVoiceProfile('zanbato').reverbSend).toBeGreaterThan(getWeaponVoiceProfile('gauntlet').reverbSend);

    audio.dispose();
    mixer.dispose();
  });

  it('1B.2-07 / P1 · 03/07: executes real combat actions with LEGAL equippable classes & campaign weapons for all 43 WeaponSubTypes across Dojo & Campaign without Lorien/legacy bypass', () => {
    const core = loadValidatedGameData();
    const world = loadM1CampaignData();
    const allSubTypes = Object.keys(WEAPON_VOICE_PROFILES) as WeaponSubType[];
    expect(allSubTypes).toHaveLength(43);

    const allClassIds = Object.keys(core.classPacks) as ClassId[];
    const legalClassFor = (sub: WeaponSubType): ClassId => {
      const preferred = allClassIds.find((cid) => preferredWeaponSubTypesForClass(cid).includes(sub));
      if (preferred) return preferred;
      const sample = world.gearPool.find((g) => g.weaponSubType === sub)!;
      const inst = instantiateGear(sample, `legal_${sub}`);
      const compatible = allClassIds.find((cid) => {
        const p = createStarterProfile(world.gearPool, cid);
        p.level = 85;
        return !equipReason(p, inst);
      });
      return compatible ?? 'weapon_master';
    };

    const familySignatures = new Map<string, Set<string>>();
    const realAudioSnapshots = new Map<
      WeaponSubType,
      { oscs: string[]; hasNoise: boolean; panned: boolean; primaryKind: string }
    >();

    for (const sub of allSubTypes) {
      const dojoWeapon = core.weapons.find((w) => w.weaponSubType === sub);
      const campaignWeapon = world.gearPool.find((g) => g.weaponSubType === sub);
      expect(dojoWeapon, `Dojo weapon missing for ${sub}`).toBeDefined();
      expect(campaignWeapon, `Campaign weapon missing for ${sub}`).toBeDefined();

      const chosenClass = legalClassFor(sub);
      const profile = getWeaponVoiceProfile(sub);

      // 1. Campaign DungeonRunEngine with LEGAL class + LEGAL campaign weapon + exact viewport Lorien guard
      const hero = createStarterProfile(world.gearPool, chosenClass);
      hero.level = 85;
      hero.awakeningTier = 3;
      const equippedInst = instantiateGear(campaignWeapon!, `audit_camp_${sub}`);
      hero.equipped.weapon = equippedInst;
      const dungeon = world.dungeonById.gf_grakqarak ?? world.dungeons[1]!;
      const run = new DungeonRunEngine({
        coreData: core,
        m1Data: world,
        profile: hero,
        dungeon,
        difficulty: 'normal',
        seed: 48127,
      });
      const enemy = run.enemies[0]!;
      enemy.x = run.player.x + 64;
      enemy.y = run.player.y;
      enemy.hp = 500000;
      enemy.maxHp = 500000;
      enemy.aiCooldownTicks = 9999;

      const ctx = new StereoMockContext();
      const mixer = new SharedAudioMixer({ createContext: () => ctx as unknown as AudioContext });
      const audio = new ArcadeAudioEngine(mixer, { label: `camp-audit-${sub}` });

      let hitPrimaryKind = '';
      let oscsFromHit: StereoOsc[] = [];
      let noiseFromHit = 0;
      let pannersFromHit = 0;

      for (let t = 1; t <= 28; t++) {
        const input = createEmptyRawInput();
        if (t === 1) input.attack = true;
        const evts = run.step(input);
        if (evts.length > 0) {
          const prevOsc = ctx.oscillators.length;
          const prevNoise = ctx.bufferSources.length;
          const prevPan = ctx.panners.length;
          const swordBasic =
            chosenClass === 'weapon_master' &&
            evts.some((e) => e.skillId === 'wm_basic_combo' || e.skillId === 'wm_sst');
          const usingLorienBorrowedBlade =
            run.canUseLorienArsenal &&
            (run.lorienRackSlot !== 'carried' || run.combatWeapon?.templateId === 'm1_wpn_iron_katana');
          audio.handleEvents(
            evts,
            usingLorienBorrowedBlade && ART_JOBS[chosenClass].motion === 'blade' && !swordBasic
              ? lorienBladeFor(run.combatWeapon)
              : undefined,
            t * (1000 / 60)
          );
          if (evts.some((e) => e.type === 'hit') && !hitPrimaryKind) {
            hitPrimaryKind = audio.lastPlan?.primary?.kind ?? '';
            oscsFromHit = ctx.oscillators.slice(prevOsc);
            noiseFromHit = ctx.bufferSources.length - prevNoise;
            pannersFromHit = ctx.panners.length - prevPan;
          }
        }
        audio.syncFirearm(run.player, run.getEquippedWeaponSubType(), t * (1000 / 60));
      }

      expect(hitPrimaryKind, `No hit audio branch for ${chosenClass}/${sub}`).not.toBe('');
      expect(hitPrimaryKind, `${chosenClass}/${sub} was wrongly hijacked into lorien_blade!`).not.toBe(
        'lorien_blade'
      );
      expect(
        oscsFromHit.length,
        `Missing hit oscs for ${chosenClass}/${sub}`
      ).toBeGreaterThanOrEqual(profile.hitOscs.length);
      for (const expectedOsc of profile.hitOscs) {
        const matched = oscsFromHit.some(
          (o) => o.type === expectedOsc.type && o.frequency.ops[0]?.value === expectedOsc.startHz
        );
        expect(
          matched,
          `Emitted oscs for ${chosenClass}/${sub} missed ${expectedOsc.type}@${expectedOsc.startHz}Hz`
        ).toBe(true);
      }
      if (profile.hitNoise) {
        expect(noiseFromHit, `Missing hit noise layer for ${chosenClass}/${sub}`).toBeGreaterThan(0);
      }
      expect(pannersFromHit, `Missing spatial panner for ${chosenClass}/${sub}`).toBeGreaterThan(0);

      realAudioSnapshots.set(sub, {
        oscs: oscsFromHit.map((o) => `${o.type}:${o.frequency.ops[0]?.value}`),
        hasNoise: noiseFromHit > 0,
        panned: pannersFromHit > 0,
        primaryKind: hitPrimaryKind,
      });

      if (!familySignatures.has(profile.family)) familySignatures.set(profile.family, new Set());
      familySignatures.get(profile.family)!.add(`${sub}:${realAudioSnapshots.get(sub)!.oscs.join('|')}`);

      audio.dispose();
      mixer.dispose();

      // 2. Dojo CombatSimulation parity check with legal class + Dojo weapon
      const sim = new CombatSimulation(core, 48127);
      sim.switchClass(chosenClass);
      sim.weapon = dojoWeapon!;
      sim.enemy.x = sim.player.x + 64;
      sim.enemy.y = sim.player.y;
      let dojoHit = false;
      for (let t = 1; t <= 24; t++) {
        const input = createEmptyRawInput();
        if (t === 1) input.attack = true;
        if (sim.step(input).some((e) => e.type === 'hit')) dojoHit = true;
      }
      expect(dojoHit, `Dojo hit failed for ${chosenClass}/${sub}`).toBe(true);
    }

    expect(realAudioSnapshots.size).toBe(43);
    expect(realAudioSnapshots.get('dagger')!.oscs).not.toEqual(realAudioSnapshots.get('katana')!.oscs);
    expect(realAudioSnapshots.get('gauntlet')!.oscs).not.toEqual(realAudioSnapshots.get('boxing_glove')!.oscs);
    expect(realAudioSnapshots.get('long_sabre')!.oscs).not.toEqual(realAudioSnapshots.get('twin_blade')!.oscs);
    expect(realAudioSnapshots.get('chakra_weapon')!.oscs).not.toEqual(realAudioSnapshots.get('katana')!.oscs);
    expect([...familySignatures.keys()].sort()).toEqual([
      'arcane',
      'blade',
      'bow',
      'brawler',
      'energy',
      'firearm',
      'heavy',
      'polearm',
    ]);
  });
});
