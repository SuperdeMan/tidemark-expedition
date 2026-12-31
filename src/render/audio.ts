import type { CombatEvent, WeaponSubType } from '@core/types';
import { FIST_IMPACT } from '@core/giantGauntlet';
import { TEMPEST_FINISH, TEMPEST_PASS } from '@core/tempest';
import type { LorienBlade } from '@core/lorienArsenal';
import type { PoseState } from './lorienDuelist';
import { firesHeldGun, isSidearmShot } from '@core/handCombat';
import {
  createAudioThrottleState,
  planAudioTick,
  type AudioThrottleState,
  type AudioTickPlan,
} from './audioSchedule';
import { AudioVoiceGroup, SharedAudioMixer } from './audioMixer';
import {
  computeStereoPan,
  getWeaponVoiceProfile,
  type VoiceNoiseLayer,
  type VoiceOscLayer,
} from './weaponVoices';

export interface ArcadeAudioOptions {
  label?: string;
  exclusiveForeground?: boolean;
}

/**
 * Procedural WebAudio Arcade SFX Synthesizer (zero external audio file dependencies).
 * Produces distinct tactile timbres per weapon weight class + counter/groggy cues,
 * with voice rate-limiting to avoid clipping during rapid multi-hit flurries.
 */
export class ArcadeAudioEngine {
  private readonly ownsMixer: boolean;
  public readonly mixer: SharedAudioMixer;
  public readonly voiceGroup: AudioVoiceGroup;
  private disposed = false;
  private throttle: AudioThrottleState = createAudioThrottleState();
  public lastPlan: AudioTickPlan | null = null;
  private friction: AudioBuffer | null = null;
  private shotAction = '';
  private shotFrame = -1;
  private shotStage = -1;
  private lastFirearmMuzzleMs = -1e9;
  private lastLogicMs = 0;
  private lastRelease = 0;
  public lastPlayedWeaponTimbre: string | null = null;

  constructor(sharedMixer?: SharedAudioMixer, options?: ArcadeAudioOptions) {
    if (sharedMixer) {
      this.ownsMixer = false;
      this.mixer = sharedMixer;
    } else {
      this.ownsMixer = true;
      this.mixer = new SharedAudioMixer();
      // Preserve standalone test defaults: full effects & alerts, zero music
      this.mixer.setVolume(100, 100, 0);
    }
    this.voiceGroup = this.mixer.acquireVoiceGroup(
      options?.label ?? 'viewport',
      Boolean(options?.exclusiveForeground)
    );
  }

  public get muted(): boolean {
    return this.mixer.isMuted;
  }

  public set muted(value: boolean) {
    this.mixer.setMuted(value);
  }

  public get effectsLevel(): number {
    return this.mixer.effectsGain;
  }

  public get alertLevel(): number {
    return this.mixer.alertsGain;
  }

  public setVolume(effects: number, alerts: number, music?: number): void {
    this.mixer.setVolume(effects, alerts, music);
  }

  private ensureOutput(): {
    ctx: AudioContext;
    effects: GainNode;
    reverb: GainNode | null;
    alerts: GainNode;
  } | null {
    if (this.disposed || this.mixer.isMuted || this.mixer.isDeviceUnavailable || !this.voiceGroup.isActive) {
      return null;
    }
    const ctx = this.mixer.ensureContext(true);
    if (!ctx) return null;
    const nodes = this.voiceGroup.ensureNodes(ctx);
    if (!nodes) return null;
    return {
      ctx,
      effects: nodes.effectsOut,
      reverb: nodes.reverbOut,
      alerts: nodes.alertsOut,
    };
  }

  public unlock(): void {
    if (this.disposed || this.mixer.isMuted || this.mixer.isDeviceUnavailable) return;
    this.mixer.unlock();
  }

  /** Epic drop chime routes through the effects bus so alerts-only players hear danger cues exclusively (§7.2). */
  public playEpicDrop(): void {
    if (this.effectsLevel <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects } = out;
    const start = ctx.currentTime;
    for (const [offset, pitch, length, volume] of [
      [0, 659.25, .45, .115], [.065, 987.77, .57, .10],
      [.13, 1318.51, .81, .088], [.22, 1975.53, .97, .05],
    ]) {
      const at = start + offset;
      const tone = this.voiceGroup.trackSource(ctx.createOscillator());
      const envelope = ctx.createGain();
      tone.type = 'sine';
      tone.frequency.setValueAtTime(pitch * 1.008, at);
      tone.frequency.exponentialRampToValueAtTime(pitch, at + .025);
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(volume, at + .006);
      envelope.gain.exponentialRampToValueAtTime(.0001, at + length);
      tone.connect(envelope).connect(effects);
      tone.start(at);
      tone.stop(at + length);
    }
  }

  public syncWeaponRelease(remaining: number): void {
    if (remaining > this.lastRelease && this.effectsLevel > 0) {
      this.weaponTone(340, 680, 0.27, 0.85);
      this.weaponTone(510, 1020, 0.35, 0.85);
    }
    this.lastRelease = remaining;
  }

  private weaponTone(start: number, end: number, seconds: number, scale = 1) {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects } = out;
    const peak = Math.max(0.002, 0.16 * scale);
    const t = ctx.currentTime, osc = this.voiceGroup.trackSource(ctx.createOscillator()), env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(start, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + seconds);
    env.gain.setValueAtTime(Math.min(0.002, peak), t);
    env.gain.exponentialRampToValueAtTime(peak, t + 0.009);
    env.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(env).connect(effects);
    osc.start(t);
    osc.stop(t + seconds);
  }

  public syncFirearm(p: PoseState, weapon: WeaponSubType, nowMs?: number): void {
    const skill=p.activeSkill;
    if(!skill || p.state!=='skill' || !firesHeldGun(skill) || isSidearmShot(skill.timeline.hits[0]?.vfxType) || !['revolver','musket','auto_gun','hand_cannon','bowgun'].includes(weapon)){
      this.shotAction='';return;
    }
    const raw=Math.round(p.skillTick*p.skillRawTotalTicks/Math.max(1,p.skillEffectiveTotalTicks));
    if(this.shotAction!==skill.id||raw<this.shotFrame){this.shotAction=skill.id;this.shotStage=-1;}
    this.shotFrame=raw;
    const stage=skill.timeline.hits.findIndex(h=>raw>=h.activeTicks[0] && raw<=h.activeTicks[1]);
    if(stage<0||stage===this.shotStage)return;
    this.shotStage=stage;
    const logicNow = nowMs ?? this.lastLogicMs;
    if (logicNow < this.lastFirearmMuzzleMs) this.lastFirearmMuzzleMs = -1e9;
    if (logicNow - this.lastFirearmMuzzleMs < 40) return;
    this.lastFirearmMuzzleMs = logicNow;
    this.firearmVoice(weapon, 1);
  }

  private firearmVoice(weapon: WeaponSubType, scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    this.lastPlayedWeaponTimbre = getWeaponVoiceProfile(weapon).timbreTag;
    const { ctx, effects, reverb } = out;
    const t=ctx.currentTime,heavy=weapon==='hand_cannon', length=heavy?.19:weapon==='revolver'?.14:weapon==='auto_gun'?.066:.095;
    const peak = Math.max(0.002, (heavy ? 0.21 : 0.14) * scale);
    const osc=this.voiceGroup.trackSource(ctx.createOscillator()),env=ctx.createGain(),filter=ctx.createBiquadFilter();
    osc.type='sawtooth';osc.frequency.setValueAtTime(heavy?280:weapon==='revolver'?470:930,t);osc.frequency.exponentialRampToValueAtTime(45,t+length);
    filter.type='lowpass';filter.frequency.setValueAtTime(heavy?2900:4900,t);filter.frequency.exponentialRampToValueAtTime(350,t+length);
    env.gain.setValueAtTime(peak,t);env.gain.exponentialRampToValueAtTime(.001,t+length);
    osc.connect(filter).connect(env);
    this.routeEffectsVoice(ctx, env, effects, reverb, pan, heavy ? 0.24 : 0.10);
    osc.start(t);osc.stop(t+length);
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.friction) {
      this.friction = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.34), ctx.sampleRate);
      const samples = this.friction.getChannelData(0);
      let seed = 421;
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        samples[i] = seed / 0x80000000 - 1;
      }
    }
    return this.friction;
  }

  private routeEffectsVoice(
    ctx: AudioContext,
    sourceOut: AudioNode,
    effects: GainNode,
    reverb: GainNode | null,
    pan: number,
    reverbSend: number
  ): void {
    const clampedPan = Math.max(-0.78, Math.min(0.78, pan));
    if (Math.abs(clampedPan) > 0.001 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clampedPan;
      sourceOut.connect(panner);
      panner.connect(effects);
    } else {
      sourceOut.connect(effects);
    }
    if (reverb && reverbSend > 0.01) {
      const send = ctx.createGain();
      send.gain.value = Math.min(0.45, reverbSend);
      sourceOut.connect(send);
      send.connect(reverb);
    }
  }

  private triggerOscLayer(
    ctx: AudioContext,
    effects: GainNode,
    reverb: GainNode | null,
    layer: VoiceOscLayer,
    scale: number,
    pan: number,
    reverbSend: number
  ): void {
    const start = ctx.currentTime + (layer.delaySec ?? 0);
    const dur = Math.max(0.02, layer.durationSec);
    const peak = Math.max(0.002, layer.gain * scale);
    const osc = this.voiceGroup.trackSource(ctx.createOscillator());
    const env = ctx.createGain();
    osc.type = layer.type;
    osc.frequency.setValueAtTime(Math.max(20, layer.startHz), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, layer.endHz), start + dur);
    env.gain.setValueAtTime(peak, start);
    env.gain.exponentialRampToValueAtTime(0.001, start + dur + 0.01);
    osc.connect(env);
    this.routeEffectsVoice(ctx, env, effects, reverb, pan, reverbSend);
    osc.start(start);
    osc.stop(start + dur + 0.015);
  }

  private triggerNoiseLayer(
    ctx: AudioContext,
    effects: GainNode,
    reverb: GainNode | null,
    layer: VoiceNoiseLayer,
    scale: number,
    pan: number,
    reverbSend: number
  ): void {
    const start = ctx.currentTime + (layer.delaySec ?? 0);
    const dur = Math.max(0.02, Math.min(0.32, layer.durationSec));
    const peak = Math.max(0.002, layer.gain * scale);
    const src = this.voiceGroup.trackSource(ctx.createBufferSource());
    src.buffer = this.ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    filter.type = layer.filterType;
    filter.Q.value = layer.q;
    filter.frequency.setValueAtTime(Math.max(40, layer.startHz), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, layer.endHz), start + dur);
    env.gain.setValueAtTime(0.001, start);
    env.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.005, dur * 0.25));
    env.gain.exponentialRampToValueAtTime(0.001, start + dur);
    src.connect(filter).connect(env);
    this.routeEffectsVoice(ctx, env, effects, reverb, pan, reverbSend);
    src.start(start);
    src.stop(start + dur + 0.01);
  }

  /**
   * Release this viewport's voice group immediately.
   * Only closes the AudioContext when this engine owns a standalone mixer (never closes an App shared mixer).
   */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.friction = null;
    this.lastPlan = null;
    this.voiceGroup.dispose();
    if (this.ownsMixer) {
      this.mixer.dispose();
    }
  }

  public handleEvents(events: CombatEvent[], blade?: LorienBlade, nowMs?: number): void {
    if (this.disposed || this.muted || this.mixer.isDeviceUnavailable || !this.voiceGroup.isActive || events.length === 0) return;
    if (this.effectsLevel <= 0 && this.alertLevel <= 0) return;

    const now = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this.lastLogicMs = now;
    const plan = planAudioTick(events, this.throttle, now, blade);
    this.lastPlan = plan;
    const pan = computeStereoPan(plan.contactX);

    // 1. Independent alerts track: EVERY boss_cue plays staggered and never suppresses effects.
    if (plan.bossCues.length > 0 && this.alertLevel > 0) {
      for (const cue of plan.bossCues) {
        this.playBossWarningCue(cue.kind, cue.delaySec, plan.alertGainScale);
      }
    }

    if (this.effectsLevel <= 0) return;
    const scale = plan.effectsGainScale;

    // 2. Coalesced world / hazard / discharge specials
    const sp = plan.specials;
    if (sp.thunderLocked) {
      this.weaponTone(690, 1080, 0.085, scale);
      this.weaponTone(1035, 1620, 0.12, scale);
    }
    if (sp.thunderStrike) {
      this.weaponTone(1170, 75, 0.12, scale);
      this.weaponTone(179, 38, 0.24, scale);
    }
    if (sp.thunderInterrupted) this.weaponTone(630, 205, 0.13, scale);
    if (sp.frostStrike) this.weaponTone(1580, 260, 0.16, scale);
    if (sp.frostInterrupted) this.weaponTone(810, 340, 0.07, scale);
    if (sp.enemyLandedValue !== null) {
      this.weaponTone(90 + Math.min(70, sp.enemyLandedValue / 9), 38, 0.11, scale);
    }
    if (sp.castingReleaseVfx) {
      switch (sp.castingReleaseVfx) {
        case 'focus_wand': this.weaponTone(650, 1180, 0.064, scale); break;
        case 'focus_staff': this.weaponTone(275, 560, 0.115, scale); break;
        case 'focus_totem': this.weaponTone(118, 49, 0.14, scale); break;
        case 'focus_cross_near': this.weaponTone(375, 540, 0.063, scale); break;
        case 'focus_cross_far': this.weaponTone(490, 248, 0.09, scale); break;
      }
    }
    if (sp.weaponDischarge) {
      if (now < this.lastFirearmMuzzleMs) this.lastFirearmMuzzleMs = -1e9;
      if (now - this.lastFirearmMuzzleMs >= 40) {
        this.lastFirearmMuzzleMs = now;
        this.firearmVoice(sp.weaponDischarge, scale, pan);
      }
    }
    if (sp.runnerBurst) this.weaponTone(205, 49, 0.18, scale);
    if (sp.meteorImpact) this.weaponTone(195, 40, 0.26, scale);
    if (sp.terraniteRush) this.weaponTone(410, 890, 0.19, scale);
    if (sp.glacierFracture) this.weaponTone(1580, 490, 0.18, scale);
    if (sp.daychordPulse) this.weaponTone(720, 1440, 0.21, scale);
    if (sp.tideReturn) this.weaponTone(1150, 315, 0.18, scale);
    if (sp.statusFreezeApply) this.playStatusFreezeApply(scale, pan);
    if (sp.statusShatter) this.playStatusShatter(scale, pan);
    if (sp.statusShockProc) this.playStatusShockProc(scale, pan);
    if (sp.chargeReady) this.playChargeReady(scale);
    if (sp.guardBlock) this.playGuardBlock(scale, pan);
    if (sp.parrySuccess) this.playParrySuccess(scale, pan);

    // 3. Primary contact / cast bed (single resolved bed per tick)
    const primary = plan.primary;
    if (primary) {
      switch (primary.kind) {
        case 'awakening_form': {
          if (primary.form === 'weapon_master') {
            if (primary.opening) this.weaponTone(350, 690, 0.19, scale);
            if (primary.hasBeat && primary.beatVfxType === TEMPEST_PASS) {
              this.weaponTone(
                745 + (primary.beatHitIndex ?? 0) * 84,
                430 + (primary.beatHitIndex ?? 0) * 42,
                0.075,
                scale
              );
            } else if (primary.hasBeat) {
              this.weaponTone(
                primary.beatFinal ? 1220 : 930,
                primary.beatFinal ? 302 : 612,
                primary.beatFinal ? 0.19 : 0.085,
                scale
              );
            }
            if (primary.hasContact) this.weaponTone(743, 252, 0.083, scale);
            if (primary.hasContact && primary.contactVfxType === TEMPEST_FINISH) {
              this.playBladeFoley('heavy', true, false, scale);
            }
          } else if (primary.form === 'mechanic') {
            if (primary.opening) this.weaponTone(165, 295, 0.18, scale);
            if (primary.hasBeat && primary.beatVfxType === FIST_IMPACT) {
              this.weaponTone(386, 178, 0.11, scale);
            } else if (primary.hasBeat) {
              this.weaponTone(
                primary.beatFinal ? 267 : 436,
                primary.beatFinal ? 41 : 188,
                primary.beatFinal ? 0.26 : 0.085,
                scale
              );
            }
            if (primary.hasContact && primary.contactVfxType === FIST_IMPACT) {
              this.playBladeFoley('heavy', true, false, scale);
              this.weaponTone(138, 34, 0.28, scale);
            } else if (primary.hasContact) {
              this.weaponTone(178, 52, 0.13, scale);
            }
          } else {
            if (primary.opening) this.weaponTone(77, 123, 0.17, scale);
            if (primary.hasBeat) {
              this.weaponTone(
                primary.beatFinal ? 347 : 125,
                primary.beatFinal ? 136 : 58,
                0.105,
                scale
              );
            }
            if (primary.hasContact) this.weaponTone(144, 38, 0.16, scale);
          }
          break;
        }
        case 'awakening_finisher':
          this.playWeaponHit(primary.weaponSubType, scale, pan);
          this.weaponTone(132 + 20 * primary.awakeningTier, 48, 0.13, scale);
          break;
        case 'hand_hit':
          if (primary.sidearm) {
            this.playWeaponHit(primary.weaponSubType ?? 'revolver', scale * 0.85, pan);
            this.weaponTone(250, 92, 0.045, scale * 0.6);
          } else if (primary.weaponSubType) {
            // P1 · 03/07: Route boxing_glove, gauntlet, knuckle, claw, tonfa through their layered WeaponVoiceProfile + pan
            this.playWeaponHit(primary.weaponSubType, scale, pan);
          } else {
            this.weaponTone(
              primary.gauntlet ? 132 : 320,
              primary.gauntlet ? 42 : 100,
              primary.gauntlet ? 0.19 : 0.075,
              scale
            );
            if (primary.gauntlet) this.weaponTone(520, 175, 0.09, scale);
          }
          break;
        case 'lorien_blade':
          this.playBladeFoley(primary.blade, primary.landed, primary.shade, scale);
          break;
        case 'sword_basic':
          // P1 · 03/07: Route all sword_basic subtypes (including katana) through their layered WeaponVoiceProfile + pan
          if (primary.landed) this.playWeaponHit(primary.weaponSubType, scale, pan);
          else this.playWeaponWhiff(primary.weaponSubType, scale);
          break;
        case 'weapon_hit':
          this.playWeaponHit(primary.weaponSubType, scale, computeStereoPan(primary.contactX ?? plan.contactX));
          break;
        case 'hand_cast':
          if (!primary.sidearm) {
            this.playWeaponWhiff(primary.weaponSubType ?? 'gauntlet', scale);
          }
          break;
        case 'device_placement':
          this.weaponTone(540, 320, 0.07, scale);
          break;
        case 'skill_whoosh':
          if (!primary.isAwakening && primary.weaponSubType) {
            this.playWeaponWhiff(primary.weaponSubType, scale);
          } else {
            this.playSkillWhoosh(primary.isAwakening, scale);
          }
          break;
      }
    }

    // 4. Independent emphasis cues (fired from ONE canonical location, never duplicated or dropped)
    if (plan.counter) this.playCounterClang(scale, pan);
    if (plan.groggyBreak) this.playGroggyShatter(scale, pan);
    if (plan.quickRebound) this.playQuickRebound(scale);
  }

  private playBladeFoley(blade: LorienBlade, landed: boolean, shade: boolean, scale = 1): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects } = out;
    if (!this.friction) {
      this.friction = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.34), ctx.sampleRate);
      const samples = this.friction.getChannelData(0);
      let seed = 421;
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        samples[i] = seed / 0x80000000 - 1;
      }
    }
    const heavy = blade === 'heavy';
    const t = ctx.currentTime, length = landed ? (heavy ? 0.20 : 0.13) : (heavy || shade ? 0.25 : 0.14);
    const airPeak = Math.max(0.002, (landed ? 0.26 : 0.16) * scale);
    const air = this.voiceGroup.trackSource(ctx.createBufferSource()), band = ctx.createBiquadFilter(), gain = ctx.createGain();
    air.buffer = this.friction;
    band.type = 'bandpass'; band.Q.value = landed ? 0.65 : 1.25;
    band.frequency.setValueAtTime(landed ? 3200 : 580, t);
    band.frequency.exponentialRampToValueAtTime(landed ? (heavy ? 430 : 880) : (heavy ? 2200 : 4600), t + length);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(airPeak, t + (landed ? 0.003 : 0.035));
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    air.connect(band).connect(gain).connect(effects); air.start(t); air.stop(t + length);
    if (!landed) return;
    for (const frequency of [heavy || shade ? 134 : 215, blade === 'steel' ? 1990 : heavy ? 470 : 930]) {
      const osc = this.voiceGroup.trackSource(ctx.createOscillator()), env = ctx.createGain();
      const tonePeak = Math.max(0.002, (frequency < 300 ? 0.20 : 0.08) * scale);
      osc.type = 'sine'; osc.frequency.setValueAtTime(frequency, t);
      osc.frequency.exponentialRampToValueAtTime(frequency * (frequency < 300 ? 0.34 : 0.88), t + length);
      env.gain.setValueAtTime(tonePeak, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(env).connect(effects); osc.start(t); osc.stop(t + length);
    }
  }

  private playWeaponHit(subType: WeaponSubType, scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    const profile = getWeaponVoiceProfile(subType);
    this.lastPlayedWeaponTimbre = profile.timbreTag;
    for (const layer of profile.hitOscs) {
      this.triggerOscLayer(ctx, effects, reverb, layer, scale, pan, profile.reverbSend);
    }
    if (profile.hitNoise) {
      this.triggerNoiseLayer(ctx, effects, reverb, profile.hitNoise, scale, pan, profile.reverbSend * 0.7);
    }
  }

  private playWeaponWhiff(subType: WeaponSubType, scale = 1): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    const profile = getWeaponVoiceProfile(subType);
    this.lastPlayedWeaponTimbre = `${profile.timbreTag}:whiff`;
    for (const layer of profile.whiffOscs) {
      this.triggerOscLayer(ctx, effects, reverb, layer, scale, 0, profile.reverbSend * 0.5);
    }
    if (profile.whiffNoise) {
      this.triggerNoiseLayer(ctx, effects, reverb, profile.whiffNoise, scale, 0, profile.reverbSend * 0.4);
    }
  }

  private playCounterClang(scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    const t = ctx.currentTime;
    const peak = Math.max(0.002, 0.12 * scale);
    const freqs = [1180, 1760];
    for (const f of freqs) {
      const osc = this.voiceGroup.trackSource(ctx.createOscillator());
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.15);
      gain.gain.setValueAtTime(peak, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      this.routeEffectsVoice(ctx, gain, effects, reverb, pan, 0.18);
      osc.start(t);
      osc.stop(t + 0.17);
    }
  }

  private playGroggyShatter(scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    const t = ctx.currentTime;
    const peak = Math.max(0.002, 0.1 * scale);
    const notes = [880, 1320, 1760, 2200];
    notes.forEach((f, idx) => {
      const osc = this.voiceGroup.trackSource(ctx.createOscillator());
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + idx * 0.025);
      osc.frequency.exponentialRampToValueAtTime(f * 0.45, t + idx * 0.025 + 0.25);
      gain.gain.setValueAtTime(peak, t + idx * 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.025 + 0.26);
      osc.connect(gain);
      this.routeEffectsVoice(ctx, gain, effects, reverb, pan, 0.22);
      osc.start(t + idx * 0.025);
      osc.stop(t + idx * 0.025 + 0.28);
    });
  }

  private playStatusFreezeApply(scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    this.triggerOscLayer(
      ctx,
      effects,
      reverb,
      { type: 'triangle', startHz: 980, endHz: 1960, durationSec: 0.13, gain: 0.11 },
      scale,
      pan,
      0.16,
    );
  }

  private playStatusShatter(scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    // Crisp bandpass ice crack noise + 4-note descending crystal cascade
    this.triggerNoiseLayer(
      ctx,
      effects,
      reverb,
      { filterType: 'bandpass', startHz: 3600, endHz: 1100, q: 1.4, durationSec: 0.14, gain: 0.14 },
      scale,
      pan,
      0.2,
    );
    const notes = [1760, 1480, 1175, 880];
    notes.forEach((hz, idx) => {
      this.triggerOscLayer(
        ctx,
        effects,
        reverb,
        {
          type: 'triangle',
          startHz: hz,
          endHz: hz * 0.62,
          delaySec: idx * 0.022,
          durationSec: 0.14,
          gain: 0.075,
        },
        scale,
        pan,
        0.18,
      );
    });
  }

  private playStatusShockProc(scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    this.triggerOscLayer(
      ctx,
      effects,
      reverb,
      { type: 'sawtooth', startHz: 1640, endHz: 620, durationSec: 0.055, gain: 0.09 },
      scale,
      pan,
      0.08,
    );
  }

  private playChargeReady(scale = 1): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    this.triggerOscLayer(
      ctx,
      effects,
      reverb,
      { type: 'sine', startHz: 660, endHz: 990, durationSec: 0.11, gain: 0.11 },
      scale,
      0,
      0.14,
    );
  }

  private playGuardBlock(scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    this.triggerOscLayer(
      ctx,
      effects,
      reverb,
      { type: 'triangle', startHz: 240, endHz: 95, durationSec: 0.09, gain: 0.14 },
      scale,
      pan,
      0.1,
    );
    this.triggerNoiseLayer(
      ctx,
      effects,
      reverb,
      { filterType: 'bandpass', startHz: 1800, endHz: 700, q: 2.2, durationSec: 0.05, gain: 0.08 },
      scale,
      pan,
      0.08,
    );
  }

  private playParrySuccess(scale = 1, pan = 0): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects, reverb } = out;
    for (const hz of [1320, 1980]) {
      this.triggerOscLayer(
        ctx,
        effects,
        reverb,
        { type: 'triangle', startHz: hz, endHz: hz * 0.84, durationSec: 0.16, gain: 0.12 },
        scale,
        pan,
        0.22,
      );
    }
  }

  private playQuickRebound(scale = 1): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects } = out;
    const t = ctx.currentTime;
    const peak = Math.max(0.002, 0.1 * scale);
    const osc = this.voiceGroup.trackSource(ctx.createOscillator());
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(860, t + 0.09);
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain);
    gain.connect(effects);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  private playSkillWhoosh(isAwakening = false, scale = 1): void {
    if (this.effectsLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, effects } = out;
    const t = ctx.currentTime;
    const peak = Math.max(0.002, (isAwakening ? 0.14 : 0.06) * scale);
    const osc = this.voiceGroup.trackSource(ctx.createOscillator());
    const gain = ctx.createGain();
    osc.type = isAwakening ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isAwakening ? 240 : 320, t);
    osc.frequency.exponentialRampToValueAtTime(isAwakening ? 90 : 120, t + (isAwakening ? 0.35 : 0.1));
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (isAwakening ? 0.38 : 0.11));
    osc.connect(gain);
    gain.connect(effects);
    osc.start(t);
    osc.stop(t + (isAwakening ? 0.4 : 0.12));
  }

  /** Distinct 3-channel audio telegraph cue for Boss counter/reflect/windup windows (P0-11). */
  private playBossWarningCue(cueKind: string, delay = 0, scale = 1): void {
    if (this.alertLevel <= 0 || scale <= 0) return;
    const out = this.ensureOutput();
    if (!out) return;
    const { ctx, alerts } = out;
    const t = ctx.currentTime + delay;
    this.mixer.duckForAlert(delay + 0.21);
    const isCounterFlash = cueKind === 'mateka_white_flash';
    const isWindup = cueKind.startsWith('windup');
    const isAffixHazard = cueKind.startsWith('affix_');
    const basePeak = isWindup ? 0.1 : isAffixHazard ? 0.115 : 0.13;
    const peak = Math.max(0.002, basePeak * scale);
    const freqs = isCounterFlash
      ? [1046, 1568]
      : isAffixHazard
        ? [740, 988]
        : isWindup
          ? [660, 880]
          : [523, 392];
    freqs.forEach((f, idx) => {
      const osc = this.voiceGroup.trackSource(ctx.createOscillator());
      const gain = ctx.createGain();
      osc.type = isCounterFlash || isAffixHazard ? 'triangle' : isWindup ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(f, t + idx * 0.045);
      osc.frequency.exponentialRampToValueAtTime(
        isCounterFlash ? f * 1.18 : isAffixHazard ? f * 1.1 : isWindup ? f * 1.06 : f * 0.85,
        t + idx * 0.045 + 0.14
      );
      gain.gain.setValueAtTime(peak, t + idx * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.045 + 0.15);
      osc.connect(gain);
      gain.connect(alerts);
      osc.start(t + idx * 0.045);
      osc.stop(t + idx * 0.045 + 0.16);
    });
  }
}
