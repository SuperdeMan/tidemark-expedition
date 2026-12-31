import type { RegionalEnvDef } from './types';

export interface At5tSavedPlayerState {
  readonly hp: number;
  readonly maxHp: number;
  readonly jobId: string;
  readonly cooldowns: Readonly<Record<string, number>>;
}

/**
 * C3-20 & C3-21: Runtime handler for the 11 Regional Representative Rooms (`1_0`).
 * Every room supports three paths: active utilization, ignoring the gimmick, and clean room clear / return.
 */
export class RegionalEnvironmentRuntime {
  public objectHp: number;
  public destroyed = false;
  public active = true;

  // lorien_1: totem broken -> +20% next enemy windup interval
  public goblinNextWindupDelayPct = 0;

  // gf_poison_thunderland: fog cleared by flint interact OR fire skill
  public fogActive = true;

  // sky_dark_corridor: veil active until candelabra broken (never obscures doors/player/high-danger!)
  public darkVeilActive = true;

  // beh_first_spine: periodic deck tilt quake (airborne at hit tick dodges!)
  public quakeTimer = 0;
  public quakeTelegraphTicks = 0;
  public tiltAngleRad = 0;

  // und_shadow_labyrinth: seal pillar broken -> cross-room defense shred on Kage!
  public kageSealBroken = false;

  // snow_white_wasteland: chill accumulation [0..100] + campfire warmth + freeze recovery immunity
  public chillMeter = 0;
  public chillImmunityTicks = 0;

  // myre_blood_butterfly: blood cocoon countdown (same-tick break vs hatch resolves cleanly to ONE!)
  public cocoonTicksRemaining = 0;
  public cocoonHatched = false;

  // gh_south_gate: AT-5T mech mount/unmount restoring exact player HP/job/CDs
  public mechMounted = false;
  public mechHp = 0;
  public mechHeat = 0;
  public mechOverheated = false;
  public mechRecoveryTicks=0;
  public mechFlash=0;
  private idleCannonTicks=0;
  private parkedAt?:{x:number;y:number};
  get interactionPoint(){return this.parkedAt??this.def;}

  /** New runs vent heat automatically. Re-boarding cannot bypass the vent. */
  public coolCannon(){
    if(this.def.kind!=='at5t_mech')return;
    if(this.mechFlash>0)this.mechFlash--;
    if(this.mechRecoveryTicks>0){
      this.mechRecoveryTicks--;
      this.mechHeat=Math.ceil((this.def.maxHeat??100)*this.mechRecoveryTicks/108);
      this.mechOverheated=this.mechRecoveryTicks>0;
    }else if(++this.idleCannonTicks>32 && this.mechHeat>0)this.mechHeat--;
  }
  public savedPlayerState: At5tSavedPlayerState | null = null;

  // oc_arden_highlands: sniper laser lock vs crate cover ray intersection
  public crateHp = 0;
  public crateIntact = true;
  public sniperShotCount = 0;
  public sniperCycle = 0;
  public lastObjectHit = -100;
  public sniperLastBlockedByCrate = false;

  // tg_black_crusade: puppet string anchor
  public puppetAttackCanceledCount = 0;

  // ps_grandine: generator barrier
  public roomShieldActive = true;

  constructor(public readonly def: RegionalEnvDef) {
    this.objectHp = def.hp ?? 200;
    this.cocoonTicksRemaining = def.hatchTicks ?? 300;
    this.mechHp = def.mechHp ?? 2500;
    this.crateHp = def.crateHp ?? 320;
    this.fogActive = def.kind === 'poison_fog_flint';
    this.darkVeilActive = def.kind === 'candelabra_veil';
    this.roomShieldActive = def.kind === 'shield_generator';
  }

  public damageObject(amount: number): { destroyedNow: boolean } {
    if (this.destroyed || amount <= 0) return { destroyedNow: false };
    this.objectHp = Math.max(0, this.objectHp - amount);
    if (this.objectHp <= 0) {
      this.destroyed = true;
      if (this.def.kind === 'totem_delay') this.goblinNextWindupDelayPct = this.def.delayPct ?? 20;
      if (this.def.kind === 'candelabra_veil') this.darkVeilActive = false;
      if (this.def.kind === 'shadow_seal_pillar') this.kageSealBroken = true;
      if (this.def.kind === 'puppet_strings') this.puppetAttackCanceledCount += 1;
      if (this.def.kind === 'shield_generator') this.roomShieldActive = false;
      return { destroyedNow: true };
    }
    return { destroyedNow: false };
  }

  /** gf_poison_thunderland: Ignite grass via free flint interact OR any fire hit -> clears poison fog! */
  public ignitePoisonFog(usedFlintOrFire: boolean): boolean {
    if (this.def.kind !== 'poison_fog_flint' || !this.fogActive || !usedFlintOrFire) return false;
    this.fogActive = false;
    this.destroyed = true;
    return true;
  }

  /** beh_first_spine: Step deck tilt quake; grounded player hit, airborne (z > 0) dodges! */
  public stepDeckQuake(playerZ: number): { telegraphing: boolean; hitPlayer: boolean } {
    if (this.def.kind !== 'deck_tilt_quake') return { telegraphing: false, hitPlayer: false };
    const period = this.def.periodTicks ?? 210;
    const tel = this.def.telegraphTicks ?? 48;
    this.quakeTimer += 1;
    if (this.quakeTimer >= period - tel && this.quakeTimer < period) {
      this.quakeTelegraphTicks = period - this.quakeTimer;
      this.tiltAngleRad = 0.045 * Math.sin(((tel - this.quakeTelegraphTicks) / tel) * Math.PI);
      return { telegraphing: true, hitPlayer: false };
    }
    if (this.quakeTimer >= period) {
      this.quakeTimer = 0;
      this.quakeTelegraphTicks = 0;
      this.tiltAngleRad = 0;
      return { telegraphing: false, hitPlayer: playerZ <= 0 };
    }
    this.tiltAngleRad = 0;
    return { telegraphing: false, hitPlayer: false };
  }

  /** snow_white_wasteland: Chill climbs outside campfire, drops inside, freezes ONCE at 100 then grants recovery immunity! */
  public stepFrostChill(playerX: number, playerY: number, pausedOrUnfocused: boolean): { triggeredFreeze: boolean } {
    if (this.def.kind !== 'frost_chill_campfire' || pausedOrUnfocused) return { triggeredFreeze: false };
    if (this.chillImmunityTicks > 0) {
      this.chillImmunityTicks -= 1;
      this.chillMeter = Math.max(0, this.chillMeter - (this.def.warmPerTick ?? 1.6));
      return { triggeredFreeze: false };
    }
    const inCampfire = Math.hypot(playerX - this.def.x, playerY - this.def.y) <= (this.def.campfireRadiusPx ?? 140);
    if (inCampfire) {
      this.chillMeter = Math.max(0, this.chillMeter - (this.def.warmPerTick ?? 1.6));
      return { triggeredFreeze: false };
    }
    this.chillMeter = Math.min(100, this.chillMeter + (this.def.chillPerTick ?? 0.45));
    if (this.chillMeter >= 100) {
      this.chillMeter = 0;
      this.chillImmunityTicks = this.def.recoveryImmunityTicks ?? 180;
      return { triggeredFreeze: true };
    }
    return { triggeredFreeze: false };
  }

  /** myre_blood_butterfly: Same-tick break vs hatch resolves cleanly to break winning (NEVER both!). */
  public stepBloodCocoon(damageThisTick = 0): { broken: boolean; hatched: boolean } {
    if (this.def.kind !== 'blood_cocoon' || this.destroyed || this.cocoonHatched) {
      return { broken: false, hatched: false };
    }
    if (damageThisTick > 0) {
      const { destroyedNow } = this.damageObject(damageThisTick);
      if (destroyedNow) return { broken: true, hatched: false };
    }
    this.cocoonTicksRemaining -= 1;
    if (this.cocoonTicksRemaining <= 0) {
      this.cocoonHatched = true;
      return { broken: false, hatched: true };
    }
    return { broken: false, hatched: false };
  }

  /** gh_south_gate: Mount / dismount / destroy AT-5T walker while restoring exact original player state! */
  public mountAt5t(saved: At5tSavedPlayerState, retainHeat=false): boolean {
    if (this.def.kind !== 'at5t_mech' || this.mechMounted || this.mechHp <= 0) return false;
    this.savedPlayerState = { ...saved, cooldowns: { ...saved.cooldowns } };
    this.mechMounted = true;
    if(!retainHeat && !this.mechRecoveryTicks){
      this.mechHeat=0;
      this.mechOverheated=false;
    }
    return true;
  }

  public fireAt5tCannon(vent=false): { fired: boolean; overheated: boolean } {
    if (!this.mechMounted || this.mechOverheated) return { fired: false, overheated: this.mechOverheated };
    this.idleCannonTicks=0;
    this.mechFlash=12;
    this.mechHeat = Math.min(this.def.maxHeat ?? 100, this.mechHeat + 25);
    if (this.mechHeat >= (this.def.maxHeat ?? 100)) {
      this.mechOverheated = true;
      if(vent)this.mechRecoveryTicks=108;
    }
    return { fired: true, overheated: this.mechOverheated };
  }

  public dismountAt5t(position?:{x:number;y:number}): At5tSavedPlayerState | null {
    if (!this.mechMounted) return null;
    this.mechMounted = false;
    if(position)this.parkedAt={x:position.x,y:position.y};
    const restored = this.savedPlayerState;
    this.savedPlayerState = null;
    return restored;
  }

  public damageAt5t(amount: number): At5tSavedPlayerState | null {
    if (!this.mechMounted) return null;
    this.mechHp = Math.max(0, this.mechHp - amount);
    if (this.mechHp <= 0) {
      return this.dismountAt5t();
    }
    return null;
  }

  /**
   * oc_arden_highlands: 1D/2D sniper laser ray intersection against crate cover vs player order!
   * - Sniper sits at `def.x`, crate at `def.crateX`.
   * - If intact crate sits strictly between sniper and player (within Y corridor), crate absorbs sniper shot!
   * - Player in front of crate, or crate destroyed, sniper hits player cleanly; ordinary shots are unaffected!
   */
  public resolveSniperRay(playerX: number, playerY: number, sniperDamage = 120): { blockedByCrate: boolean; hitPlayer: boolean } {
    if (this.def.kind !== 'sniper_crates') return { blockedByCrate: false, hitPlayer: false };
    const sniperX = this.def.x;
    const crateX = this.def.crateX ?? 620;
    const crateY = this.def.crateY ?? 390;
    const alignedY = Math.abs(playerY - crateY) <= 46;
    const crateBetween =
      this.crateIntact &&
      alignedY &&
      ((sniperX > crateX && playerX < crateX) || (sniperX < crateX && playerX > crateX));

    this.sniperShotCount += 1;
    if (crateBetween) {
      this.sniperLastBlockedByCrate = true;
      this.crateHp = Math.max(0, this.crateHp - sniperDamage);
      if (this.crateHp <= 0) this.crateIntact = false;
      return { blockedByCrate: true, hitPlayer: false };
    }
    this.sniperLastBlockedByCrate = false;
    return { blockedByCrate: false, hitPlayer: Math.abs(playerY - this.def.y) <= 46 };
  }

  public clearOnRoomExit(): void {
    this.tiltAngleRad = 0;
    this.mechMounted = false;
    this.savedPlayerState = null;
  }
}
