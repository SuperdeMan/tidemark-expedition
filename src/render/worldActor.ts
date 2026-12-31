import { isVoyage } from '@core/voyages';
import { bladeColor, V35ClassArt, type ClassArtSnapshot } from './v35ClassArt';
import { syncVoyageStrike } from './voyageFormEffects';
import { PaintedCast, liveSkillPose } from './paintedCast';
import { castPaint, comboCells, paintSprite } from './skillAtlas';
import type { GunhawkFlight, ProfessionFieldZone } from '@core/professionActions';
import { round4Pose } from './round4Art';
import { clipPlunge, lowSwingAngle, regularOffHand } from './weaponMounts';
import { actorScale } from './actorScale';
import { voyageGesture } from './voyageMotion';
import { paintBladeLight, showWeaponFinish, type WeaponFinish } from './weaponFinish';
import { fitWeapon, ringCarry } from './weaponFit';
import { AVATAR_WING_SPEC, armorCrest, armorCrestPose, resolveAppearancePlan, type AppearanceVisibilityOptions } from './appearanceLayer';
import { resolveLocomotionFrame } from './locomotionAtlas';
import { flowingPose, masterCarryAngle, type FlowState } from './weaponMasterArt';
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type {
  ActiveStatusInstance,
  ActiveTransformVisualSnapshot,
  AirCastVisualSnapshot,
  BasicActionRenderState,
  ProtectionVisualSnapshot,
  SkillDefinition,
  WeaponSubType,
} from '@core/types';
import { lookupSkillFormSpec, type CastVisualSnapshot } from '@core/skillPrimitives';
import type { OwnedGearInstance } from '@core/progression';
import { PALETTE_LUT_PRESETS, remapTextureWithPaletteLut } from './paletteLut';
import {
  carriesBehindBody,
  drawBasicPoseFallbackVfx,
  drawProtectionAndReboundIndicators,
  resolveBasicActionPose,
  type ResolvedBasicPose,
} from './basicPoseFallback';
import {
  FrozenVisualLockCache,
  StatusOverlayRenderer,
  type V34StatusInstanceInput,
} from './statusOverlayRenderer';
import { LorienDuelist, type PoseState } from './lorienDuelist';
import { ART_JOBS, awakeningTier, coatColor, skillBrush, type ArtJob, type Motion } from './worldLooks';
import type { WorldArt } from './worldArt';
import { TERRANITE } from '@core/weaponCombat';
import { SWORD_LOOKS, swordGesture, techniqueGesture, techniqueTrail } from './swordForms';
import { WeaponAura } from './weaponAura';
import { AwakeningAction, awakeningPose } from './awakeningAction';
import { TempestArt } from './tempestArt';
import { handMotion, fistStreak } from './handForms';
import { frenzyGrip } from './signatureArt';
import { firesHeldGun } from '@core/handCombat';
import { castingMotion } from './castingMotion';
import { cueAt } from './apparitionScore';
import { ApparitionArt, apparitionReplacesCast } from './apparitionArt';
import { decorateRelic } from './relicArt';
import {inlay,traceInlay} from './equipmentInlays';
import {actionAt,fullStage} from './castScore';
import {CastArt} from './castArt';
import type {CastControl} from '@core/skillRhythm';
import type {ClassEffects} from '@core/classTechniques';
import {TechniqueArt} from './techniqueArt';

function isDerivedBasicActionSkill(skill: SkillDefinition | undefined): boolean {
  if (!skill) return false;
  return Boolean(
    skill.isDashAttack ||
      skill.isBackstepAttack ||
      skill.isAirZ ||
      skill.id.startsWith('dash_attack_') ||
      skill.id.startsWith('backstep_attack_') ||
      skill.id.startsWith('air_z_'),
  );
}

function isV34PrimitiveVisualOwned(
  cv: CastVisualSnapshot | null | undefined,
  skill: SkillDefinition | undefined,
  job: ArtJob,
  rules: number,
): boolean {
  if (!cv?.active || !skill || cv.skillId !== skill.id) return false;
  if (
    cv.chargeRatio > 0 ||
    cv.rekkaTotalStages > 0 ||
    cv.channelState?.active ||
    cv.grabAnchor !== null ||
    cv.grabbedTargetUid !== null
  ) {
    return true;
  }
  const spec = lookupSkillFormSpec(skill, job === 'slayer_novice' ? undefined : job, rules);
  return Boolean(spec?.delegation?.replacesStaticHits || spec?.delegation?.replacesLegacyZone);
}

function timing(p: PoseState) {
  const skill = p.activeSkill;
  if (p.state !== 'skill' || !skill) return null;
  const raw = (p.skillTick * p.skillRawTotalTicks) / Math.max(1, p.skillEffectiveTotalTicks);
  const hit = skill.timeline.hits.find((h) => raw <= h.activeTicks[1] + 1) ?? skill.timeline.hits.at(-1);
  const [start, end] = hit?.activeTicks ?? [
    Math.ceil(skill.timeline.totalTicks * 0.3),
    Math.ceil(skill.timeline.totalTicks * 0.7),
  ];
  const phase = (raw - start) / Math.max(1, end - start);
  return { skill, hit, phase, live: raw >= start && raw <= end + 1 };
}

function limbPose(p: PoseState, motion: Motion, tick: number, t: ReturnType<typeof timing>) {
  if (p.state === 'downed') return 7;
  if (p.state === 'hitstun' || p.state === 'airborne') return 5;
  if (t) {
    if (t.phase < 0) return 2;
    if (t.live) {
      const tier = awakeningTier(t.skill);
      if (tier) return 8 + tier;
      if (t.skill.isGrab || ['G', 'H', 'W', 'E'].includes(t.skill.slotKey)) return 8;
      if (motion === 'fist' && (t.skill.slotKey === 'D' || t.skill.slotKey === 'F')) return 4;
      return t.skill.slotKey === 'Z' && t.phase > 0.48 ? 4 : 3;
    }
    return t.phase < 2.3 || t.skill.buffEffect ? 4 : 0;
  }
  if (p.state === 'walk' || p.state === 'dash')
    return Math.floor(tick / (p.state === 'walk' ? 7 : 4)) % 2;
  if (p.state === 'jump') return 6;
  if (p.state === 'quick_rebound') return 2;
  return 0;
}

export const ELVEN_RHYTHM_BAR_WIDTH_PX = 74;
export const ELVEN_RHYTHM_BAR_HEIGHT_PX = 7;
export const ELVEN_RHYTHM_DUAL_ZONES: readonly (readonly [number, number])[] = Object.freeze([
  [0.15, 0.25],
  [0.56, 0.68],
]);
export const ELVEN_RHYTHM_CRITICAL_ALPHA = 0.52;
export const CANCEL_AFTERIMAGE_DURATION_TICKS = 10;

export function resolveCancelFlashColor(job: ArtJob): number {
  if (job === 'monk') return 0xfff6cc;
  if (job === 'ranger' || job === 'striker' || job === 'vanguard') return 0x6ce8ff;
  if (job === 'kunoichi') return 0xff7b33;
  return ART_JOBS[job].color;
}

/**
 * WS-5B §2.2 #5: Pure procedural Elven Knight overhead 74×7px dual green-zone rhythm bar.
 * - Drawn above the rider and crest with dual sweet zones [0.15..0.25] & [0.56..0.68]
 * - Automatically attenuates to alpha <= 0.55 while `criticalTellActive` is true
 */
export function drawElvenRhythmBar(
  gfx: Graphics,
  params: {
    readonly x: number;
    readonly y: number;
    readonly cursor: number;
    readonly step: number;
    readonly sweetZones?: readonly (readonly [number, number])[];
    readonly criticalTellActive?: boolean;
  },
): { readonly width: number; readonly height: number; readonly alpha: number } {
  const w = ELVEN_RHYTHM_BAR_WIDTH_PX;
  const h = ELVEN_RHYTHM_BAR_HEIGHT_PX;
  const alpha = params.criticalTellActive ? ELVEN_RHYTHM_CRITICAL_ALPHA : 0.94;
  const left = params.x - w * 0.5;
  const top = params.y - h * 0.5;
  const zones = params.sweetZones && params.sweetZones.length > 0 ? params.sweetZones : ELVEN_RHYTHM_DUAL_ZONES;

  gfx
    .roundRect(left, top, w, h, 2)
    .fill({ color: 0x10141f, alpha: 0.86 * alpha })
    .stroke({ color: 0x7084a4, width: 1, alpha });

  for (const [zMin, zMax] of zones) {
    const zx = left + Math.max(0, Math.min(1, zMin)) * w;
    const zw = Math.max(2, (Math.max(0, Math.min(1, zMax)) - Math.max(0, Math.min(1, zMin))) * w);
    gfx.rect(zx, top + 1, zw, h - 2).fill({ color: 0x42f58d, alpha: 0.92 * alpha });
  }

  const clampedCursor = Math.max(0, Math.min(1, params.cursor));
  const cx = left + clampedCursor * w;
  gfx
    .moveTo(cx, top - 2)
    .lineTo(cx, top + h + 2)
    .stroke({ color: 0xffffff, width: 2, alpha });

  const clampedStep = Math.max(0, Math.min(6, params.step));
  for (let i = 0; i < 6; i++) {
    const dx = left + 7 + i * 12;
    const dy = top - 5;
    gfx
      .circle(dx, dy, 2.2)
      .fill({ color: i < clampedStep ? 0x62f594 : 0x2a3346, alpha });
  }

  return { width: w, height: h, alpha };
}

export interface WorldActorV34Context {
  readonly classArt?: ClassArtSnapshot;
  readonly basicAction?: BasicActionRenderState | null;
  readonly castVisual?: CastVisualSnapshot | null;
  readonly transformVisual?: ActiveTransformVisualSnapshot | null;
  readonly airCast?: AirCastVisualSnapshot | null;
  readonly cancelFlashTick?: number;
  readonly protection?: ProtectionVisualSnapshot | null;
  readonly struggleHint?: string | null;
  readonly lastStrugglePulseTick?: number;
  readonly criticalTellActive?: boolean;
  readonly highContrast?: boolean;
  readonly reduceShake?: boolean;
  readonly sessionKey?: string;
}

export class WorldActor {
  readonly root = new Container();
  /** World-space barrel exit for a projectile still crossing its launcher's sprite. */
  laserMuzzle?: { x: number; y: number; facing: 1 | -1 };
  deviceStartup?: string;
  private readonly pet = new Sprite();
  private readonly honorRing = new Sprite();
  private readonly shadow = new Graphics();
  private readonly body = new Container();
  private readonly basicBackGfx = new Graphics();
  private readonly basicFrontGfx = new Graphics();
  private readonly basicFx = new Sprite();
  private pendingSlam?: { actionId: string; tick: number };
  private readonly aura = new Sprite();
  private readonly offhand = new Sprite();
  private readonly heldItem = new Container();
  private readonly impactPlane = new Graphics();
  private readonly person = new Sprite();
  private readonly coat = new Sprite();
  private readonly halo = new Sprite();
  private readonly weapon = new Sprite();
  private readonly palm = new Sprite();
  private readonly stroke = new Sprite();
  private readonly trail = new Graphics();
  private readonly chord = new Graphics();
  private readonly weaponAura = new WeaponAura();
  private readonly awakening: AwakeningAction;
  private readonly apparition = new ApparitionArt();
  private readonly mantle = new Graphics();
  private readonly voyageStrike = new Graphics();
  private readonly formAdornment = new Sprite();
  private readonly cancelGhost = new Sprite();
  private readonly cancelFlashGfx = new Graphics();
  private readonly airCastGfx = new Graphics();
  private readonly elvenRhythmGfx = new Graphics();
  private lastCancelFlashKey = -1;
  private lastTransformDiag = {
    hasFormArt: false,
    mantleVisible: false,
    auraVisible: false,
    formAdornmentVisible: false,
    activeFormId: null as string | null,
  };
  private readonly setBack = new Sprite();
  private readonly wingSprite = new Sprite();
  private readonly statusOverlay: StatusOverlayRenderer;
  private readonly protectionGfx = new Graphics();
  private readonly frozenLock = new FrozenVisualLockCache<Texture>();
  private readonly titleText: Text;
  private readonly action = new CastArt();
  private readonly painted = new PaintedCast();
  private readonly classArt = new V35ClassArt();
  private readonly techniqueArt=new TechniqueArt();
  private drawScale=1;
  private walkedPx = 0;
  private prevMotionSample: { x: number; y: number; tick: number; job: string } | null = null;
  private readonly tempest = new TempestArt();
  private readonly novice?: LorienDuelist;
  private readonly noviceCues?: Graphics;
  constructor(private art: WorldArt) {
    this.awakening = new AwakeningAction(art);
    this.statusOverlay = new StatusOverlayRenderer(art.v34Sheets);
    this.basicFx.visible = false;
    this.formAdornment.visible = false;
    this.voyageStrike.clear();
    this.voyageStrike.visible = false;
    this.cancelGhost.visible = false;
    this.person.anchor.set(0.5, 126 / 136);
    this.coat.anchor.copyFrom(this.person.anchor);
    this.palm.anchor.set(4 / 9);
    this.stroke.anchor.set(0.5);
    this.aura.anchor.set(0.5);
    this.offhand.anchor.set(0.5);
    this.heldItem.addChild(this.halo, this.weapon, this.chord);
    this.shadow.ellipse(0, 0, 26, 7).fill({ color: 0x171418, alpha: 0.35 });
    this.body.addChild(
      this.basicBackGfx,
      this.person,
      this.coat,
      this.offhand,
      this.heldItem,
      this.palm,
      this.stroke,
      this.trail,
      this.basicFrontGfx,
    );
    this.pet.anchor.set(.5,1);
    this.honorRing.anchor.set(.5,.62);
    this.setBack.anchor.set(.5);
    const {backAnchor, cellWidth, cellHeight} = AVATAR_WING_SPEC;
    this.wingSprite.anchor.set(backAnchor[0] / cellWidth, backAnchor[1] / cellHeight);
    this.wingSprite.visible = false;
    this.titleText = new Text({
      text: '',
      style: {
        fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
        fontSize: 11,
        fontWeight: 'bold',
        fill: '#ffe699',
        stroke: { color: '#14121d', width: 3 },
        align: 'center',
      },
    });
    this.titleText.anchor.set(0.5, 1);
    this.titleText.visible = false;
    this.root.addChild(this.techniqueArt.back,this.shadow,this.airCastGfx,this.classArt.back,this.honorRing,this.pet,this.aura, this.weaponAura.back, this.awakening.back,
      this.tempest.back,this.action.back,this.apparition.back,this.wingSprite,this.setBack,this.mantle,this.formAdornment,this.cancelGhost,this.body,this.statusOverlay.root,this.protectionGfx,this.awakening.front,this.tempest.front,this.apparition.front);
    const sheet = art.actors.get('slayer_novice');
    if (sheet) {
      this.novice = new LorienDuelist(sheet);
      this.noviceCues = new Graphics();
      this.root.addChildAt(this.novice.root, this.root.getChildIndex(this.statusOverlay.root));
      this.root.addChild(this.noviceCues);
    }
    this.root.addChild(this.action.front,this.classArt.front,this.voyageStrike,this.painted.root,this.cancelFlashGfx,this.basicFx,this.weaponAura.front,this.techniqueArt.front,this.techniqueArt.effects,this.elvenRhythmGfx,this.titleText,this.impactPlane);
  }
  public getTransformRenderDiagnostic() {
    return { ...this.lastTransformDiag };
  }
  setWorldArt(art: WorldArt): void {
    this.art = art;
    this.awakening.setWorldArt(art);
    this.statusOverlay.setSheetLoader(art.v34Sheets);
    this.clearTransientLocks();
  }
  clearTransientLocks(): void {
    this.painted.hide();
    this.pendingSlam = undefined;
    this.formAdornment.visible = false;
    this.voyageStrike.clear();
    this.voyageStrike.visible = false;
    this.cancelGhost.visible = false;
    this.cancelFlashGfx.clear();
    this.airCastGfx.clear();
    this.elvenRhythmGfx.clear();
    this.lastCancelFlashKey = -1;
    this.classArt.clear();
    this.laserMuzzle = undefined;
    this.noviceCues?.clear();
    this.basicFx.visible = false;
    this.frozenLock.clearAll();
    this.statusOverlay.hide();
    this.basicBackGfx.clear();
    this.basicFrontGfx.clear();
    this.protectionGfx.clear();
    this.action.hideV34Primitives();
  }
  private showBasicSheet(
    pose: ResolvedBasicPose, facing: number, z: number, scale: number, age: number, critical: boolean,
  ): boolean {
    const cue = pose.proceduralCue;
    const guard = cue === 'guard_shield' || cue === 'parry_flash';
    if (!guard && cue !== 'air_z_impact' && cue !== 'air_z_eagle_dive') return false;
    const loader = this.art.v34Sheets;
    const sheet = guard ? loader.getStatusOverlay('parry_guard_burst') : loader.getVfxSheet('air_z_impact_wave');
    if (!sheet) {
      if (guard) void loader.loadStatusOverlay('parry_guard_burst');
      else void loader.loadVfxSheet('air_z_impact_wave');
      return false;
    }
    const step = Math.floor(Math.max(0, age) / Math.max(1, sheet.spec.framePeriodTicks));
    const index = cue === 'guard_shield' ? step % 4 : cue === 'parry_flash' ? 4 + Math.min(3, step)
      : cue === 'air_z_eagle_dive' ? 3 : Math.min(2, step);
    const fx = this.basicFx;
    // The rising column starts at the floor and passes behind the actor.
    // A parry flash and the downward kick still belong in the foreground.
    const current=this.root.getChildIndex(fx);
    const anchor=this.root.getChildIndex(cue==='air_z_impact'?this.mantle:this.classArt.front);
    const order=anchor+(current>anchor?1:0);
    if(current!==order)this.root.setChildIndex(fx,order);
    fx.label='Sprite';fx.tint=0xffffff;fx.rotation=0;
    fx.texture = sheet.frames[index]!;
    fx.anchor.set(...sheet.spec.anchor);
    fx.blendMode = sheet.spec.blendMode;
    const size = cue === 'air_z_impact' ? 1.25 * pose.impactRadiusScale : scale;
    fx.scale.set(facing * size, size);
    fx.position.set((guard ? 18 : 9) * facing * scale, cue === 'air_z_impact' ? 0 : -z - (guard ? 48 : 8) * scale);
    fx.alpha = guard && critical ? .35 : .95;
    fx.visible = true;
    return true;
  }
  sync(
    p: PoseState & {
      x?: number;
      y?: number;
      vz?: number;
      downedTicks?: number;
      landingRecoveryTicks?: number;
      quickReboundTicks?: number;
      statuses?: readonly (Partial<ActiveStatusInstance> & { type: import('@core/types').StatusType; remainingTicks: number; struggleHint?: string })[];
      activeHitboxes?:{xMin:number;xMax:number;yMin:number;yMax:number}[];
    },
    job: ArtJob,
    id: string,
    sub: WeaponSubType,
    tick: number,
    pos: { x: number; y: number; z: number },
    armor?: OwnedGearInstance | null,
    finish?: WeaponFinish,
    release = 0,
    charges = 0,
    control?:CastControl,
    classEffects?:ClassEffects,
    honors?:import('@core/progression').PlayerCampaignProfile['extendedEquipped'],
    visibility?: AppearanceVisibilityOptions,
    profession?: FlowState & {fieldZones?:readonly ProfessionFieldZone[];rgFlight?:GunhawkFlight},
    quiet=false,
    v34?: WorldActorV34Context,
  ): void {
    this.laserMuzzle = undefined;
    this.painted.hide();
    const sheet = this.art.actors.get(job);
    if (!sheet) return;
    // F19: Never throw on newly hot-swapped weapon textures — lazy-fetch via WorldArt.item() & fall back cleanly!
    const texture =
      (sub === 'twin_blade' && this.art.twinBlades.get(id)) ||
      this.art.weapons.get(id) ||
      this.art.item(id) ||
      this.art.weapons.values().next().value;
    if (!texture) return;
    // F03: Official 20-frame locomotion atlas integration (parent `body` already flips facing — local grip coords, zero double-mirror!)
    const xNow = p.x ?? pos.x;
    const yNow = p.y ?? pos.y;
    const prevM = this.prevMotionSample;
    if (!prevM || prevM.job !== job || tick < prevM.tick) {
      this.walkedPx = 0;
    } else if (prevM.tick !== tick && (p.state === 'walk' || p.state === 'dash') && !p.hitstopTicks) {
      const delta = Math.hypot(xNow - prevM.x, yNow - prevM.y);
      if (delta < 50) this.walkedPx += delta;
    }
    this.prevMotionSample = { x: xNow, y: yNow, tick, job };
    const locomoting = ['walk', 'dash', 'jump', 'quick_rebound', 'downed'].includes(p.state);
    const motion =
      sheet.motion && !p.activeSkill && locomoting
        ? resolveLocomotionFrame(
            job,
            {
              state: p.state,
              distanceTravelledPx: this.walkedPx,
              facing: p.facing,
              vz: p.vz ?? 0,
              z: pos.z,
              downedTicks: p.downedTicks ?? 0,
              downDurationTicks: 34,
              quickReboundTicks: p.quickReboundTicks ?? 0,
              hitstopFrozen: p.hitstopTicks > 0,
            },
            true,
          )
        : null;
    const { hand, form, firing, fist, long, ring, width, anchorX: gripX, anchorY: gripY } = fitWeapon(job, sub, id, texture);
    const novice = job === 'slayer_novice' && !firing && !fist && !long && this.novice;
    this.body.visible = this.shadow.visible = !novice;
    const anchorX=novice?pos.x:0, anchorY=novice?pos.y:0;
    const stature=actorScale(job);
    const appPlan = resolveAppearancePlan(
      { extendedEquipped: honors, equipped: { weapon: null, armor: armor ?? null, accessory: null } },
      tick,
      visibility,
    );
    const honorDye = appPlan.avatarOverridesBody ? 0x47b8c0 : coatColor(armor);
    const pet = appPlan.showCreature && this.art.objects.get('spirit-fox');
    this.pet.visible=!!pet;
    if(pet) {
      this.pet.texture=pet;
      this.pet.scale.set(p.facing*38/pet.height,38/pet.height);
      this.pet.position.set(anchorX-55*p.facing,anchorY-3+Math.sin(tick*.098)*3);
    }
    const aura=appPlan.showAura && this.art.ornament('honor_aura');
    this.honorRing.visible=!!aura;
    if(aura){
      this.honorRing.texture=aura;
      this.honorRing.position.set(anchorX,anchorY);
      this.honorRing.scale.set(94/aura.width,54/aura.height);
      this.honorRing.alpha=.78+.12*Math.sin(tick*.065);
    }
    const set=appPlan.activeFivePieceSet;
    const crest=set && this.art.ornament(armorCrest(set));
    this.setBack.visible=!!crest;
    if(set && crest){
      const pose=armorCrestPose(set,tick);
      this.setBack.texture=crest;
      this.setBack.position.set(anchorX+pose.x*stature,anchorY-pos.z+pose.y*stature);
      this.setBack.scale.set(pose.size*stature/crest.width);
      this.setBack.alpha=pose.alpha;
      this.setBack.rotation=pose.rotation;
    }
    const wing=appPlan.visibleLayers.backWing && this.art.avatarWingAt(appPlan.wingFrameIndex);
    this.wingSprite.visible=!!wing;
    if(wing){
      this.wingSprite.texture=wing;
      this.wingSprite.scale.set(stature);
      this.wingSprite.position.set(anchorX,anchorY-pos.z-64*stature);
      this.wingSprite.alpha=.88;
    }
    const titleName = appPlan.showTitle ? honors?.title?.name?.trim() ?? '' : '';
    if (titleName) {
      const nextLabel = `「${titleName}」`;
      if (this.titleText.text !== nextLabel) this.titleText.text = nextLabel;
      this.titleText.position.set(anchorX, anchorY - pos.z - (set==='crown'?140:122)*stature);
      this.titleText.visible = true;
    } else {
      this.titleText.visible = false;
    }
    const statusInputs: V34StatusInstanceInput[] = (p.statuses ?? []).map((s, idx) => ({
      type: s.type,
      remainingTicks: s.remainingTicks,
      stacks: s.stacks,
      remainingTriggers: s.remainingTriggers,
      translatedFrom: s.translatedFrom,
      frozenAtTick: s.frozenAtTick,
      frozenFacing: s.frozenFacing,
      frozenSourceState: s.frozenSourceState,
      freezeHitCount: s.freezeHitCount,
      freezeBreakThreshold: s.freezeBreakThreshold,
      struggleHint: s.struggleHint ?? (idx === 0 && v34?.struggleHint ? v34.struggleHint : undefined),
    }));
    const playerHurtboxH = Math.round((v34?.basicAction?.hurtboxHeight ?? 96) * stature);
    const v34StatusStack = this.statusOverlay.sync({
      entityUid: 'player',
      tick,
      x: anchorX,
      y: anchorY,
      z: pos.z,
      hurtboxHalfW: 26,
      hurtboxHeight: playerHurtboxH,
      statuses: statusInputs,
      criticalTellActive: v34?.criticalTellActive,
      simplifiedEffects: quiet,
      highContrast: v34?.highContrast,
      lastStrugglePulseTick: v34?.lastStrugglePulseTick,
      isPlayer: true,
      reduceShake: v34?.reduceShake,
    });
    this.protectionGfx.clear();
    drawProtectionAndReboundIndicators(
      this.protectionGfx,
      v34?.protection ?? undefined,
      anchorX,
      anchorY,
      pos.z,
      Boolean(v34?.highContrast),
    );
    this.basicBackGfx.clear();
    this.basicFrontGfx.clear();
    this.basicFx.visible = false;
    this.action.hideV34Primitives();

    this.weaponAura.sync(release,p.buffs.some(b => b.id === TERRANITE.buff),tick,
      novice ? pos.x : 0, (novice ? pos.y : 0)-pos.z, p.facing);
    if (this.novice) this.novice.root.visible = Boolean(novice);
    this.root.zIndex = Math.round(pos.y);
    const guard = p.activeSkill?.timeline.superArmorTicks;
    const raw = (p.skillTick * p.skillRawTotalTicks) / Math.max(1, p.skillEffectiveTotalTicks);
    const bank = v34?.classArt?.round4 ? this.art.skillBanks?.get(job) : undefined;
    this.techniqueArt.sync(classEffects,p,pos,tick,raw,sheet,Boolean(novice),bank,profession?.fieldZones,profession?.rgFlight);
    const t=timing(p);
    const tone=inlay(id)?.[1]??ART_JOBS[job].color;
    const mantle=this.mantle.clear(),active=p.buffs.filter(b=>b.id.startsWith('form:')).at(-1);
    const tv = v34?.transformVisual?.active ? v34.transformVisual : undefined;
    const mappedVisualFormId =
      tv?.actorVisualKey === 'bm_teana'
        ? 'form:battle_mage_r'
        : tv?.actorVisualKey === 'bm_apostle'
          ? 'form:battle_mage_t'
          : tv?.actorVisualKey === 'avenger_demon'
            ? 'form:avenger_r'
            : tv?.actorVisualKey === 'asura_eye'
              ? 'form:asura_r'
              : tv?.actorVisualKey === 'ek_unicorn'
                ? 'form:elven_unicorn'
                : tv?.transformId;
    const activeFormId = active?.id ?? mappedVisualFormId;
    const poseFormId = mappedVisualFormId ?? active?.id;
    const r4 = v34?.classArt?.round4 && !quiet && !this.art.v34Sheets.simplifiedEffects;
    const combo = v34?.castVisual?.rekkaTotalStages ? v34.castVisual.rekkaStageIndex : v34?.basicAction?.basicComboStep;
    const grabProgress = v34?.castVisual?.skillId===p.activeSkill?.id ? v34?.castVisual?.grabProgress : undefined;
    const sheetFor=(id:string)=>(r4 ? this.art.v34Sheets.round4(id) : undefined) ??
      (bank ? this.art.skillPoses?.get(id) : undefined);
    const replacement = r4 || bank ? round4Pose(p,poseFormId,raw,combo,grabProgress) : undefined;
    const poseAtlas = replacement && sheetFor(replacement.id);
    const dragon=poseFormId==='form:coral_wing_r';
    const mounted = replacement?.id==='voyage_riders';
    const mount = mounted ? sheetFor(dragon?'cw_astra_mount':'ek_unicorn_mount') : undefined;
    // Never display a seated rider until the corresponding mount has decoded.
    const frame = replacement && (!mounted||mount) ? poseAtlas?.spec.frames?.[replacement.index] : undefined;
    const adornment=this.formAdornment;
    adornment.visible=false;
    adornment.rotation=0;adornment.tint=0xffffff;adornment.label='';
    let seatLift=0;
    if (r4 && poseFormId==='form:asura_r') {
      const eye=this.art.v34Sheets.getFieldSheet('asura_dark_eye');
      if(!eye) void this.art.v34Sheets.loadFieldSheet('asura_dark_eye');
      else {
        adornment.texture=eye.frames[Math.floor(tick/eye.spec.framePeriodTicks)%eye.frames.length]!;
        adornment.anchor.set(...eye.spec.anchor);
        adornment.blendMode=eye.spec.blendMode;
        adornment.position.set(-39*p.facing,-pos.z-115*stature);
        adornment.scale.set(.78*p.facing*stature,.78*stature);
        adornment.alpha=v34?.criticalTellActive ? .35 : .92;
        adornment.visible=true;
      }
    }
    if (poseFormId==='form:dusk_scepter_r') {
      const regent=sheetFor('ds_regent');
      if(regent){
        const attack=p.activeSkill?.id.startsWith('ds_vallacre_');
        const phase=raw/Math.max(1,p.activeSkill?.timeline.totalTicks??1);
        const pose=attack?(phase<.24?3:phase<.72?2:1):Math.floor(tick/34)%2;
        adornment.texture=regent.frames[pose]!;
        adornment.anchor.set(.5,.92);
        adornment.position.set(-47*p.facing*stature,-pos.z-(32+Math.sin(.09*tick)*3)*stature);
        adornment.scale.set(stature*p.facing,stature);
        adornment.blendMode='normal';
        adornment.alpha=v34?.criticalTellActive ? .62 : attack ? .97 : .90;
        adornment.visible=true;
      }
    }
    if (mounted && frame && mount?.spec.foot && mount.spec.saddleAnchor) {
        const {foot,saddleAnchor,cellWidth,cellHeight,framePeriodTicks}=mount.spec;
        adornment.texture=mount.frames[Math.floor(tick/(framePeriodTicks??4))%mount.frames.length]!;
        adornment.anchor.set(foot[0]/cellWidth,foot[1]/cellHeight);
        adornment.blendMode='normal';
        adornment.position.set(0,-pos.z);
        adornment.scale.set(stature*p.facing,stature);
        adornment.alpha=1;
        adornment.visible=true;
        // The saddle anchor lines up with the rider's hip. The visible boot
        // stays on the near side, clear of the horse's neck and attack hand.
        seatLift=(foot[1]-saddleAnchor[1]-30)*stature;
        if(this.setBack.visible)this.setBack.y-=seatLift;
        if(this.wingSprite.visible)this.wingSprite.y-=seatLift;
        if(this.titleText.visible)this.titleText.y-=seatLift;
    }
    if(bank && activeFormId && !adornment.visible && !frame){
      const eye=activeFormId==='form:asura_r';
      const vehicle=activeFormId==='form:witch_drill'?'drill':activeFormId==='form:witch_furnace'?'furnace':undefined;
      const mode=vehicle??(eye?'openEye':activeFormId==='form:tiger'?'thunderTiger':
        activeFormId==='form:taunt'?'poison':activeFormId==='form:chaser'?'orb':
        activeFormId.includes('crusader')?'wings':'seal');
      const y=eye?-118:vehicle?2:mode==='seal'?10:-65;
      const size=vehicle?165:eye?75:mode==='orb'?47:123;
      const index=vehicle?p.activeSkill?.id.startsWith('witch_')?1:0:eye?1:1+Math.floor(tick/6)%2;
      paintSprite(adornment,bank,mode,index,(vehicle?25:eye?-44:0)*p.facing*stature,y*stature-pos.z,
        size*stature,(vehicle?108:mode==='seal'?55:92)*stature,p.facing,vehicle?.98:eye?.86:.54,.5,vehicle||mode==='seal'?1:.5);
    }
    const hasFormArt = adornment.visible || Boolean(activeFormId && frame);
    const throwPose = frame && replacement?.id === 'grappler_throws';
    mantle.visible = Boolean(activeFormId && !hasFormArt && !bank);
    if(activeFormId && !hasFormArt && !bank){
      const c=ART_JOBS[job].color;
      const remTicks = active?.remainingTicks ?? tv?.remainingTicks ?? 60;
      mantle.y=-pos.z;
      mantle.alpha=Math.min(1,remTicks/45);
      const wings=activeFormId.includes('crusader')||activeFormId.includes('avenger')||activeFormId.includes('battle_mage')||tv?.actorVisualKey==='avenger_demon'||tv?.actorVisualKey==='bm_teana'||tv?.actorVisualKey==='bm_apostle';
      for(let j=0;j<6;j++){
        const a=tick*.044+Math.PI*j/3;
        const dir=j%2?1:-1;
        const x=wings?dir*(65-5*j):Math.cos(a)*52;
        const y=wings?-122+j*15+Math.sin(a)*6:-56+Math.sin(a)*57;
        if(wings)mantle.poly([dir*9,-38,x,y,x*.78,y*.69,dir*13,-26])
          .fill({color:c,alpha:.55}).stroke({width:1.25,color:0xffedc1,alpha:.8});
        else mantle.poly([x-4,y,x,y-10,x+4,y,x,y+10]).fill({color:c,alpha:.81}).stroke({color:0xffedc1,width:1});
      }
      mantle.ellipse(0,0,38,8).stroke({width:1.7,color:c,alpha:.87});
    }
    const action=t && actionAt(job,t.skill,raw,sub,t.skill.slotKey==='X'||job==='weapon_master'?tone:ART_JOBS[job].color,
      control?.scaledReach??1);
    const live=p.activeHitboxes?.[0];
    if(!action || action.charging)this.drawScale=action?.rangeScale??1;
    if(action && action.figure==='draw' && t){
      const origin=t.skill.timeline.hits[0]?.hitbox;
      if(live && origin && !action.idx)this.drawScale=(live.xMax-live.xMin)/Math.max(1,origin.x[1]-origin.x[0]);
      if(origin){
        action.left=origin.x[0]*this.drawScale;
        action.depth=origin.y[1]*this.drawScale;
        action.reach=origin.x[1]*this.drawScale;
      }
    }
    if(!action||fullStage.has(action.figure))this.action.hide();
    const armored = Boolean(p.state === 'skill' && guard && raw >= guard[0] && raw <= guard[1]);
    const rebound = p.state === 'quick_rebound';
    this.aura.visible = (!hasFormArt && p.buffs.length > 0) || armored || rebound;
    this.lastTransformDiag = {
      hasFormArt,
      mantleVisible: mantle.visible,
      auraVisible: this.aura.visible,
      formAdornmentVisible: adornment.visible,
      activeFormId: activeFormId ?? null,
    };
    if (this.aura.visible) {
      this.aura.texture = this.art.brushes.get('guard')!;
      this.aura.position.set(
        novice ? pos.x : 0,
        (novice ? pos.y : 0) - (armored || rebound ? pos.z + 44 : 3),
      );
      this.aura.width = 62 + Math.sin(tick * 0.11) * 4;
      this.aura.height = armored || rebound ? 77 : 15;
      this.aura.alpha = 0.57;
      this.aura.tint = rebound ? 0x8deaff : armored ? 0xf9bd48 : ART_JOBS[job].color;
      if (armored || rebound) this.aura.alpha = 0.34;
    }
    // V34: Resolve extended 16-slot basic actions (backstep / air-Z / slide / guard / parry / charge / channel / rekka-turn / OTG bounce)
    const extSheet = !quiet ? (this.art.v34Sheets.getActionExt(job) ?? sheet.actionExt) : undefined;
    const ba = v34?.basicAction;
    const cv = v34?.castVisual;
    const key = bank && t ? t.skill.id==='exorcist_a'&&v34?.classArt?.exorcistChakra==='passion'
      ? 'tornado' : castPaint(t.skill,job) : undefined;
    const paint = !!(key && bank?.has(key));
    const livePose = paint && t && !frame && key ? liveSkillPose(job,t.skill,sub,key,raw,cv,sheet.comboStart,!!control?.taps) : undefined;
    const choreo=livePose && sheet.comboStart!==undefined && livePose.pose>=sheet.comboStart
      ?comboCells(job)?.[livePose.pose-sheet.comboStart]:undefined;
    const secondGrip=choreo?.offHand;
    const rearDir=choreo?.direction??-1;
    const rearAngle=secondGrip ? rearDir===1?.09:secondGrip[1]>-50?.4:0 : 0;
    let secondMuzzle: {x:number;y:number;angle:number;dir:number}|undefined;
    // Landing Cancel clears activeSkill on the impact tick. Keep only the short visual tail.
    if (p.activeSkill?.isAirZ && p.activeSkill.timeline.hits.some(h => h.vfxType === 'air_z_impact')) {
      this.pendingSlam = { actionId: p.activeSkill.id, tick: tick + 1 };
    } else if (p.state !== 'idle' || !this.pendingSlam || tick < this.pendingSlam.tick ||
        tick - this.pendingSlam.tick >= 6 || (tick === this.pendingSlam.tick && !p.landingRecoveryTicks)) {
      this.pendingSlam = undefined;
    }
    const landing = p.state === 'idle' ? this.pendingSlam : undefined;
    // Legacy holds still use CastControl. Its counter persists after release for damage scaling.
    const heldCharge = p.activeSkill && control && !control.isReleased ? control.charge / 42 : 0;
    const poseTick = landing ? tick - landing.tick : ba?.rawTick ?? Math.round(raw);
    const basicPose = resolveBasicActionPose(
      {
        job,
        state: p.state,
        facing: p.facing,
        z: landing ? 0 : pos.z,
        vz: p.vz ?? 0,
        tick,
        actionId: landing?.actionId ?? ba?.actionId ?? p.activeSkill?.id ?? null,
        rawTick: poseTick,
        totalTicks: landing ? 6 : ba?.totalTicks ?? p.activeSkill?.timeline.totalTicks ?? 18,
        hasHit: ba?.hasHit ?? false,
        basicComboStep: ba?.basicComboStep ?? 0,
        startZ: ba?.startZ ?? 0,
        isBackstep: ba?.isBackstep ?? false,
        isGunnerSlide: ba?.isGunnerSlide ?? false,
        airVolleyActive: p.activeSkill?.isAirZ && p.activeSkill.timeline.hits.some(
          h => h.vfxType === 'air_z_gun_fan' && h.activeTicks[0] <= poseTick && poseTick <= h.activeTicks[1],
        ),
        guardActive: ba?.guardActive ?? p.state === 'guard',
        guardTicks: ba?.guardTicks ?? 0,
        monkStance: v34?.classArt?.monkStanceTicks ? v34.classArt.monkStance : undefined,
        parryActive: ba?.parryActive ?? false,
        parryAgeTicks: ba?.parryAgeTicks,
        chargeRatio: cv?.chargeRatio || heldCharge,
        chargeTier: cv?.chargeTier ?? 0,
        channelState: livePose ? null : cv?.channelState ?? null,
        rekkaStage: livePose ? undefined : cv?.rekkaStageIndex,
        rekkaTurned: cv?.rekkaTurned ?? false,
        rekkaStageTick: cv?.rekkaStageTick,
        downedBounceAgeTicks: ba?.downedBounceAgeTicks,
        simplifiedEffects: quiet,
        highContrast: v34?.highContrast,
      },
      {
        actionExtEntry: extSheet?.entry ?? null,
        hasActionExtSheet: Boolean(extSheet),
      },
    );
    if (basicPose.matched && !quiet && !extSheet && job === 'weapon_master') {
      void this.art.v34Sheets.loadActionExt(job);
    }
    // Lorien uses a separate body, but consumes the same guard and air-Z cues.
    this.noviceCues?.clear();
    const derivedBasicSkill = isDerivedBasicActionSkill(t?.skill);
    const rules = v34?.classArt?.round4 ? 36 : v34?.classArt ? 35 : 34;
    const v34OwnsSkill = isV34PrimitiveVisualOwned(cv,t?.skill,job,rules);
    const spell = paint && t && cv?.active ? t.skill.formSpec??lookupSkillFormSpec(t.skill,job,36) : null;
    const primary = basicPose.gripLocal;
    const secondary = basicPose.offHandLocal ?? primary;
    const classOwnsSkill = this.classArt.sync(this.art.v34Sheets, {
      state: v34?.classArt, job, cast: cv, skill: t?.skill, form: active?.id, painted:paint, bank,
      heldCharge, palms: primary && secondary ? [
        (primary[0]+secondary[0])*stature*.5, (primary[1]+secondary[1])*stature*.5,
      ] : undefined,
      rawTick: Math.round(raw), tick, facing: p.facing, x: anchorX, y: anchorY, z: pos.z,
      areaScale: control?.areaScale ?? 1, critical: !!v34?.criticalTellActive, quiet,
    });
    const machine=t?.skill.id==='witch_q'||t?.skill.id==='witch_h';
    this.deviceStartup=machine&&this.classArt.showingStrike?t?.skill.id:undefined;
    if(this.deviceStartup&&(activeFormId==='form:witch_furnace'||activeFormId==='form:witch_drill'))
      adornment.visible=false;
    const aimedBurst = !paint && t?.skill.id === 'spitfire_q';
    const spectral=t?.skill.formSpec?.field?.dedupeKey==='dk_spectral_array'||t?.skill.bloodSword!==undefined;
    const cue = t && !spectral ? cueAt(t.skill,raw,p.facing) : undefined;
    const stage = r4 && cue && t ? this.art.v34Sheets.round4(t.skill.id) : undefined;
    const finalHit = t?.skill.timeline.hits.at(-1)?.activeTicks[0] ?? 0;
    const beat = stage?.spec.framePeriodTicks ?? 6;
    const stageIndex = stage ? Math.min(stage.frames.length-1,Math.max(0,Math.floor((raw-finalHit)/beat)+2)) : 0;
    const picture = quiet ? undefined : stage?.frames[stageIndex] ?? (cue && this.art.apparitions.get(cue.scene.id));
    const illustrated = Boolean(stage || (picture && action && t && apparitionReplacesCast(t.skill.id,action.figure)));
    const hasVoyageStrike = syncVoyageStrike(this.voyageStrike,
      !paint && r4 && hasFormArt ? p.activeSkill ?? undefined : undefined,raw,tick,p.facing,pos.z,
      stature,Boolean(v34?.criticalTellActive),frame?.index);
    const skipLegacyCastArt = paint || hasVoyageStrike || derivedBasicSkill || v34OwnsSkill || classOwnsSkill || aimedBurst || illustrated || throwPose;
    // Dedicated sprites (including their animation clocks) keep priority.
    // If a detailed sheet is still decoding the required bank covers frame one.
    const sweep = !!t?.skill.timeline.hits[0]?.sweep;
    const inFlight=t?.skill.id==='rg_double_gunhawk'&&profession?.rgFlight;
    const aimedVolley=t?.skill.timeline.hits[0]?.vfxType==='revolver_barrage';
    const siege=t?.skill.id==='launcher_t'&&t.skill.stagedSequence;
    const grabAnchor=cv?.grabAnchor&&t?.skill.formSpec?.grabSeq?.holdStrikes?
      {x:(cv.grabAnchor.x-xNow)*p.facing,y:cv.grabAnchor.y-cv.grabAnchor.z-yNow+pos.z-
        (t.skill.id==='rg_punisher'?16:44)}:undefined;
    const paintMove = paint && !inFlight && (t?.skill.bloodSword!==undefined || sweep || aimedVolley || siege || !!grabAnchor || (!this.classArt.showingStrike && !aimedBurst && !illustrated &&
      !(action && fullStage.has(action.figure) && action.figure!=='gather') && !throwPose));
    const paintCast = (handX:number,handY:number,muzzle?:{x:number;y:number;angle:number})=>{
      if(!paintMove||!t||!bank||!key||!action)return;
      this.painted.sync({job,skill:t.skill,cue:action,bank,key,cast:cv,weapon:sub,returnCut:!!control?.taps,x:anchorX,y:anchorY-pos.z,
        handX,handY,muzzle,secondMuzzle,grabAnchor,facing:p.facing,stature,raw,pose:frame?.index,quiet,
        siege:siege?{x:picture&&cue?cue.x:handX,y:picture&&cue?cue.y:handY,floor:pos.z}:undefined,
        critical:Boolean(v34?.criticalTellActive),projectile:!!spell?.projectile,
        field:!!spell?.field,grabStart:spell?.grabSeq?.checkTicks[0],actorScale:control?.areaScale??1});
    };
    if (skipLegacyCastArt) this.action.hide();
    // Skip redundant basicPoseFallback charge/channel/rekka rings when CastArt.syncV34Primitives owns that active cue!
    const castOwnsBasicCue = (basicPose.proceduralCue === 'charge_aura' && heldCharge > 0) || Boolean(
      cv?.active &&
        ((basicPose.proceduralCue === 'charge_aura' && cv.chargeRatio > 0) ||
          (basicPose.proceduralCue === 'channel_loop' && Boolean(cv.channelState?.active)) ||
          (basicPose.proceduralCue === 'rekka_turn' && cv.rekkaTotalStages > 0)),
    );
    const cueAge = landing ? tick - landing.tick : basicPose.proceduralCue === 'parry_flash'
      ? ba?.parryAgeTicks ?? 0 : basicPose.proceduralCue === 'guard_shield' ? ba?.guardTicks ?? 0 : ba?.rawTick ?? 0;
    const basicCue=basicPose.proceduralCue;
    const needBasic=basicPose.matched && basicCue!=='air_z_gun_fan' && !castOwnsBasicCue;
    const isImpact=basicCue==='air_z_impact'||basicCue==='air_z_eagle_dive';
    const hasDetail=needBasic && !quiet && !(paint&&isImpact&&t) &&
      this.showBasicSheet(basicPose,p.facing,pos.z,stature,cueAge,!!v34?.criticalTellActive);
    if(needBasic&&!hasDetail&&bank){
      if(basicCue==='guard_shield'||basicCue==='parry_flash'){
        const parry=basicCue==='parry_flash';
        const frame=parry?Math.floor(cueAge/2):1+Math.floor(cueAge/5)%2;
        paintSprite(this.basicFx,bank,'ward',frame,22*p.facing,-pos.z-57,121,115,p.facing,
          v34?.criticalTellActive?.35:parry?.98:.78);
      }else if(landing){
        paintSprite(this.basicFx,bank,'rubble',Math.min(3,Math.floor(cueAge/2)),12*p.facing,3,
          basicPose.impactRadiusScale*164,104,p.facing,.94,.5,1);
      }else if(!paint&&(basicCue==='backstep_dust'||basicCue==='downed_bounce')){
        paintSprite(this.basicFx,bank,'rubble',Math.min(3,Math.floor(cueAge/3)),12*p.facing,3,
          80,36,p.facing,.59,.5,1);
      }
    }else if(needBasic&&!hasDetail) {
      const local = novice && this.noviceCues;
      if (local) {
        local.position.set(pos.x, pos.y - pos.z);
        local.scale.set(p.facing, 1);
      }
      drawBasicPoseFallbackVfx(local || this.basicBackGfx, local || this.basicFrontGfx, basicPose, {
        z: pos.z,
        tick,
        chargeTier: cv?.chargeTier ?? 0,
        highContrast: v34?.highContrast,
        simplifiedEffects: quiet,
      });
    }
    if (novice) {
      if (this.basicFx.visible) {
        this.basicFx.x += pos.x;
        this.basicFx.y += pos.y;
      }
      this.apparition.hide();
      this.awakening.hide();
      this.tempest.hide();
      this.root.position.set(0, 0);
      if (action && t && !skipLegacyCastArt) {
        this.action.sync(action, t.skill, sub, sheet, texture, p.facing, pos.z, raw, 17, -55, 4,
          width, gripX, undefined, quiet, undefined, 1, gripY);
        for (const layer of [this.action.back, this.action.front]) layer.position.set(pos.x, pos.y - pos.z);
      }
      paintCast(17,-55);
      if (cv?.active && !paint) {
        this.action.syncV34Primitives({
          castVisual: cv,
          loader: this.art.v34Sheets,
          job,
          castAreaScale: control?.areaScale,
          sub,
          sheet,
          facing: p.facing,
          z: pos.z,
          handX: 17,
          handY: -55,
          pose: 4,
          stature: 1,
          tick,
          simplifiedEffects: quiet,
        });
        for (const layer of [this.action.back, this.action.front]) {
          if (layer.visible) layer.position.set(pos.x, pos.y - pos.z);
        }
      }
      const blade = sub === 'zanbato' ? 'heavy' : id === 'm1_wpn_iron_katana' ? 'iron' : 'steel';
      novice.sync(p, blade, texture, honorDye, tick, pos.x, pos.y, pos.z, id, finish, motion,
        basicPose.useActionExtSheet && extSheet ? { sheet: extSheet, index: basicPose.extFrameIndex } : undefined,
        {width,gripX,gripY});
      return;
    }
    const design = ART_JOBS[job],clip = limbPose(p, design.motion, tick, t);
    const stance = handMotion(job, sub, p);
    const casting = t && castingMotion(t.hit?.vfxType,t.phase);
    if(cue && picture && t && !this.classArt.ownsRound4Strike) this.apparition.sync(cue,picture,t.skill,raw,pos.z,stage?.spec);
    else this.apparition.hide();
    const signature = t && t.skill.bloodSword===undefined && sheet.awakeningStart !== undefined ? awakeningPose(t.skill, Math.round(raw)) : null;
    const swordMaster = job === 'weapon_master' && form !== null;
    const flow = swordMaster ? flowingPose(profession, p, tick, form) : undefined;
    const attack = swordMaster && t?.skill.id === 'wm_basic_combo' && t.hit
      ? swordGesture(form, Math.round(raw), t.hit.activeTicks, t.skill.timeline.totalTicks) : null;
    const technique =
      swordMaster && t?.skill.id === 'wm_sst' && t.skill.timeline.hits[0]?.vfxType.startsWith('form_')
        ? techniqueGesture(form, t.skill, Math.round(raw))
        : null;
    let pose = job === 'slayer_novice' ? [0, 1, 3, 4, 5, 10, 8, 11, 4, 7, 8, 4][clip] : clip;
    if (swordMaster && (p.state === 'idle' || attack))
      pose = 12 + SWORD_LOOKS[form].row * 4 + (attack?.pose ?? 0);
    if (technique) pose = technique.pose;
    if (stance) pose=stance.pose;
    if (casting) pose=casting.pose;
    const gesture=action && !attack && !technique && !stance && !casting && !cue && !signature ? action : undefined;
    if(gesture)pose=gesture.pose;
    const dual=t?.skill.id==='bz_basic_frenzy';
    const rupture=t?.skill.id==='bz_outrage_break' && action;
    if(rupture)pose=rupture.charging ? (rupture.pre<.25?2:rupture.pre<.82?5:8) :
      rupture.tail>.66?4:rupture.elapsed<7?8:3;
    if(swordMaster && gesture && (gesture.figure==='draw'||gesture.figure==='dance')){
      const base=12+SWORD_LOOKS[form].row*4;
      pose=gesture.tail>.56?base:gesture.charging?base+1:gesture.figure==='draw'?base+2:
        gesture.idx%2===0?base+2:base+3;
    }
    if (cue) pose=cue.pose;
    if (signature) pose=sheet.awakeningStart! + signature.frame;
    if (flow) pose = flow.pose;
    if(swordMaster && form==='zanbato' && attack && attack.pose>=2 && sheet.grips[pose]){
      // Keep a deep guard or a hanging pommel above the ground. The raised
      // two-hand grip belongs to the same greatsword motion row.
      const belowGrip=width*texture.height/texture.width*(1-gripY);
      if(belowGrip>pos.z/stature-sheet.grips[pose][1]+3)pose=12+SWORD_LOOKS[form].row*4;
    }
    const school=isVoyage(job)?voyageGesture(job,p,tick,raw):null;
    if(school){
      pose=school.pose;
      // Pose 10 braces on the ground. Wind up with the free hand on the
      // crouching frame. A broad guard may also need the higher forward grip.
      if(pose===10 && sheet.grips[10]?.[1]>-16)pose=2;
      if(pose===11 && sheet.grips[pose]){
        const [x,y]=sheet.grips[pose];
        const clearance=pos.z/stature-x*Math.sin(school.lean)-y*Math.cos(school.lean);
        if((1-gripY)*width*texture.height/texture.width>clearance)pose=3;
      }
    }
    if (livePose && sheet.grips[livePose.pose]) pose=livePose.pose;
    const down = p.state === 'downed';
    this.root.position.set(Math.round(pos.x), Math.round(pos.y));
    this.shadow.scale.set(stature*Math.max(0.42, 1 - pos.z / 325));
    this.body.position.set(0, -Math.round(pos.z));
    this.body.scale.set(p.facing*stature, stature*(1 + (p.state === 'idle' ? Math.sin(tick * 0.085) * 0.009 : 0)));
    this.body.rotation = school?p.facing*school.lean:cue ? p.facing*cue.tilt : casting ? p.facing*casting.lean : stance ? p.facing*stance.lean :
      gesture?p.facing*(gesture.charging?-.07*gesture.pre:.11*(1-gesture.tail)*(1-gesture.turn*.54)):down
      ? 0
      : t?.live
        ? p.facing * (t.skill.isGrab ? 0.07 : t.skill.buffEffect ? -0.035 : 0.025)
        : 0;
    if(rupture){
      // Wind back above the shoulder, pivot over the lead leg, settle on contact.
      const t=rupture.pre;
      this.body.rotation=p.facing*(rupture.charging?-.24*Math.sin(Math.PI*t)+.22*t**4:
        .22*(1-rupture.tail)**2);
    }else if(dual&&t){
      const pivot=t.hit===t.skill.timeline.hits[0]?1:-1;
      this.body.rotation+=p.facing*pivot*.085*Math.sin(Math.PI*Math.max(0,Math.min(1,t.phase)));
    }
    this.body.alpha = !signature && p.invulnTicks > 0 && tick % 6 < 2 ? 0.65 : 1;
    if(livePose){
      this.body.rotation=livePose.lean*p.facing;
      this.body.y-=(livePose.lift??0)*stature;
    }
    const useExtSheet = Boolean(!livePose && basicPose.matched && basicPose.useActionExtSheet && extSheet);
    const useBasicFallback = Boolean(!livePose && basicPose.matched && !useExtSheet && !flow && !signature && !cue);
    const chosenMotion = basicPose.matched || flow || t || signature ? null : motion;
    // Resolve a single source for body, tint, palm and grip. In simplified mode
    // a locomotion or legacy pose may differ from the skill's ordinary clip.
    const fallbackIndex = useBasicFallback ? basicPose.fallbackLocomotionFrame : -1;
    const movementIndex = chosenMotion?.useLocomotionSheet ? chosenMotion.frameIndex : fallbackIndex;
    const motionSheet = movementIndex >= 0 && sheet.motion?.frames[movementIndex] ? sheet.motion : sheet;
    const slot = motionSheet !== sheet ? movementIndex
      : useBasicFallback && sheet.frames[basicPose.fallbackLegacyClip] ? basicPose.fallbackLegacyClip : pose;
    let baseBodyTex = frame && poseAtlas ? poseAtlas.frames[frame.index]! : useExtSheet ? extSheet!.frames[basicPose.extFrameIndex]!
      : (motionSheet.frames[slot] ?? sheet.frames[pose]!);
    this.person.anchor.set(.5, frame ? frame.foot[1]/baseBodyTex.height : 126/136);
    this.coat.anchor.copyFrom(this.person.anchor);
    this.person.texture = baseBodyTex;
    this.person.tint = 0xffffff;
    const dye = honorDye;
    if (frame && poseAtlas) {
      this.coat.visible = dye !== null && Boolean(poseAtlas.cuff[frame.index]);
      if (this.coat.visible) {
        this.coat.texture = poseAtlas.cuff[frame.index]!;
        this.coat.tint = dye!;
      }
      if (frame.weaponVisible) this.palm.texture = poseAtlas.palms[frame.index]!;
    } else if (useExtSheet) {
      const extFrame = extSheet!.entry.frames[basicPose.extFrameIndex];
      this.coat.visible = dye !== null && Boolean(extFrame?.coat);
      if (this.coat.visible) {
        this.coat.texture = extSheet!.cuff[basicPose.extFrameIndex]!;
        this.coat.tint = dye!;
      }
      this.palm.texture = extSheet!.palms[basicPose.extFrameIndex]!;
    } else {
      this.coat.visible = dye !== null && !!motionSheet.cuff;
      if (this.coat.visible) {
        this.coat.texture = motionSheet.cuff![slot] ?? sheet.cuff![pose];
        this.coat.tint = dye!;
      }
      this.palm.texture = motionSheet.palms[slot] ?? sheet.palms[pose];
    }
    const [hx, hy] = frame ? frame.grip ?? [0, -55] : useExtSheet
      ? (basicPose.gripLocal ?? extSheet!.grips[basicPose.extFrameIndex] ?? sheet.grips[pose])
      : (motionSheet.grips[slot] ?? sheet.grips[pose]);
    if (frame) {
      this.body.rotation=0;
    } else if (basicPose.matched && !useExtSheet && !livePose) {
      this.body.position.set(0, -Math.round(pos.z) + basicPose.bodyOffsetY);
      this.body.scale.set(p.facing * stature * basicPose.bodyScaleX, stature * basicPose.bodyScaleY);
      this.body.rotation = p.facing * basicPose.bodyRotationRad;
    } else if (useExtSheet) {
      this.body.rotation = 0;
    }

    // WS-5B §2.2 #4: AirCastSpec procedural glide/spin/palm cues + mandatory Z=0 shadow & remaining pip dots
    const airCast = v34?.airCast ?? v34?.castVisual?.airCast ?? null;
    this.airCastGfx.clear();
    if (airCast?.active && !novice) {
      if (!frame && !useExtSheet && airCast.tiltRad) {
        this.body.rotation = p.facing * airCast.tiltRad;
      }
      const ay = -Math.round(pos.z) - 48 * stature;
      if (bank && paint) {
        // The spell already owns its airborne trail. Retain the air-use pips.
      } else if (airCast.poseKind === 'broom_glide') {
        for (let i = 0; i < 3; i++) {
          const sx = -p.facing * (18 + i * 16);
          const sy = ay + 6 + i * 4;
          this.airCastGfx
            .moveTo(sx, sy)
            .lineTo(sx - p.facing * (34 - i * 6), sy + 5)
            .stroke({ color: i === 0 ? 0xffe48a : 0xbdabf9, width: 2.4 - i * 0.4, alpha: 0.82 });
        }
      } else if (airCast.poseKind === 'air_grab_spin') {
        this.airCastGfx
          .arc(0, ay, 42 * stature, tick * 0.25, tick * 0.25 + Math.PI * 1.15)
          .stroke({ color: 0xdfb180, width: 3, alpha: 0.85 })
          .arc(0, ay, 30 * stature, tick * 0.25 + Math.PI, tick * 0.25 + Math.PI * 2.05)
          .stroke({ color: 0xffffff, width: 1.8, alpha: 0.85 });
      } else if (airCast.poseKind === 'aerial_palm') {
        this.airCastGfx
          .ellipse(0, ay - 6, 48 * stature, 18 * stature)
          .stroke({ color: 0xffe46b, width: 2.6, alpha: 0.88 })
          .ellipse(0, ay - 6, 30 * stature, 11 * stature)
          .stroke({ color: 0xffffff, width: 1.5, alpha: 0.9 });
      } else {
        this.airCastGfx
          .moveTo(-p.facing * 12, ay - 10)
          .lineTo(-p.facing * 42, ay - 4)
          .moveTo(-p.facing * 12, ay + 10)
          .lineTo(-p.facing * 42, ay + 4)
          .stroke({ color: 0x8ef2ff, width: 2.2, alpha: 0.8 });
      }
      // Remaining air-cast indicator micro-dots anchored beside the Z=0 ground shadow
      const maxPips = Math.max(1, airCast.maxAirCasts);
      for (let i = 0; i < maxPips; i++) {
        const pxDot = (i - (maxPips - 1) * 0.5) * 9;
        const lit = i < airCast.remainingAirCasts;
        this.airCastGfx
          .circle(pxDot, 13, 3)
          .fill({ color: lit ? 0x35f2a0 : 0x1c2530, alpha: lit ? 0.92 : 0.55 })
          .stroke({ color: lit ? 0xffffff : 0x5c7084, width: 1, alpha: 0.85 });
      }
    }

    // WS-5B §2.2 #5: 10t CancelGraph afterimage silhouette flash (pure texture clone, zero extra assets)
    this.cancelFlashGfx.clear();
    const cancelTick = v34?.cancelFlashTick;
    if (cancelTick !== undefined && !novice) {
      const age = tick - cancelTick;
      if (age >= 0 && age < CANCEL_AFTERIMAGE_DURATION_TICKS) {
        const flashCol = resolveCancelFlashColor(job);
        if (this.lastCancelFlashKey !== cancelTick) {
          this.lastCancelFlashKey = cancelTick;
          this.cancelGhost.texture = baseBodyTex;
          this.cancelGhost.anchor.copyFrom(this.person.anchor);
          this.cancelGhost.scale.set(p.facing * stature, stature);
          this.cancelGhost.position.set(-p.facing * 10, -Math.round(pos.z)-seatLift);
        }
        const fade = 1 - age / CANCEL_AFTERIMAGE_DURATION_TICKS;
        this.cancelGhost.tint = flashCol;
        this.cancelGhost.alpha = 0.72 * fade;
        this.cancelGhost.visible = true;
        const starR = 16 + (1 - fade) * 18;
        this.cancelFlashGfx
          .star(0, -Math.round(pos.z) - 54 * stature, 4, starR, 4, 0)
          .fill({ color: flashCol, alpha: 0.88 * fade })
          .stroke({ color: 0xffffff, width: 1.4, alpha: 0.92 * fade });
      } else {
        this.cancelGhost.visible = false;
      }
    } else {
      this.cancelGhost.visible = false;
    }

    // WS-5B §2.2 #5: Elven Knight overhead 74×7px dual green-zone rhythm bar
    this.elvenRhythmGfx.clear();
    const ekWindow = v34?.classArt?.elvenChainWindowTicks ?? 0;
    if (job === 'elven_knight' && ekWindow > 0 && !novice) {
      // This HUD is a sibling of the actor body. Follow the saddle lift as
      // well as the jump offset so the green window never crosses the face.
      const barY = -Math.round(pos.z) - seatLift - (set==='crown'?140:118) * stature;
      if(this.titleText.visible)this.titleText.y=Math.min(this.titleText.y,barY-16);
      drawElvenRhythmBar(this.elvenRhythmGfx, {
        x: 0,
        y: barY,
        cursor: v34?.classArt?.elvenChainCursor ?? 0,
        step: v34?.classArt?.elvenChainStep ?? 0,
        sweetZones: v34?.classArt?.elvenDualSweetZones ?? ELVEN_RHYTHM_DUAL_ZONES,
        criticalTellActive: v34?.criticalTellActive,
      });
    }
    this.weapon.texture = texture;
    this.body.y-=seatLift;
    this.weapon.tint = 0xffffff;
    const grounded = motionSheet === sheet ? pose === 7 && p.state === 'downed' : slot === 16 || slot === 17;
    this.weapon.visible = basicPose.matched && !livePose
      ? basicPose.weaponVisible
      : !grounded && !stance?.hide && signature?.form !== 'mechanic' && !(school && down);
    if (job === 'monk' && p.state === 'dash' && v34?.classArt?.monkStanceTicks) this.weapon.visible = false;
    if (frame) this.weapon.visible = frame.weaponVisible;
    if(t?.skill.bloodSword!==undefined)this.weapon.visible=false;
    const rearRing = ringCarry(ring, hx, useExtSheet, pose);
    this.weapon.anchor.set(gripX, gripY);
    this.weapon.scale.set(width / texture.width);
    clipPlunge(this.heldItem, this.impactPlane, this.weapon.visible && basicPose.proceduralCue === 'air_z_impact');
    const baseAngle = firing
      ? pose === 2
        ? -0.55
        : pose === 4
          ? -0.68
          : pose === 3
            ? -0.08
            : -0.2
      : fist
        ? -0.06
        : long
          ? pose === 3
            ? -0.14
            : pose === 2
              ? -2.06
              : -1.14
          : pose === 2
            ? -2.65
            : pose === 4
              ? -1.27
              : pose === 3
                ? 0.14
                : -0.5;
    this.weapon.position.set(hx, hy);
    const carry = swordMaster && chosenMotion?.useLocomotionSheet ? masterCarryAngle(form, chosenMotion.phase) : undefined;
    const slamAngle=rupture ? (rupture.charging?-1.4-1.5*Math.sin(rupture.pre*Math.PI)+1.67*rupture.pre**6:
      .62-1.14*rupture.tail**2) : undefined;
    let angle = basicPose.matched
      ? basicPose.weaponAngleRad
      : slamAngle ?? flow?.angle ?? carry ??
        school?.angle ?? signature?.angle ?? (cue ? baseAngle + cue.tilt*2 : undefined) ?? casting?.angle ?? stance?.angle ??
        gesture?.angle ?? technique?.angle ??
        attack?.angle ??
        (hand && p.state === 'idle'
          ? hand.angle
          : hand && firing && t?.live
            ? -0.06 - (sub === 'revolver' ? 0.43 : 0.12) * (1 - Math.max(0, Math.min(1, t.phase)))
            : swordMaster && p.state === 'idle'
              ? SWORD_LOOKS[form].angles[0]
              : pose === 9
                ? 0.28
                : pose === 10
                  ? -1.3
                  : pose === 11
                    ? -0.08
                    : pose === 7
                      ? 0.04
                      : baseAngle);
    if(livePose)angle=livePose.angle;
    const lowSwing = !basicPose.matched && !signature && !cue &&
      ((school && (pose===2 || pose===11 || pose===3)) ||
       ((t?.skill.slotKey==='X'||t?.skill.slotKey==='Z') && (pose===2 || pose===3 || !!attack || firing)));
    if(school && pose===2 && hx<10 && !basicPose.matched)angle=Math.max(angle,-.46);
    // Include the final locomotion tilt in the clearance calculation.
    const lowRun=chosenMotion?.useLocomotionSheet && chosenMotion.phase==='run';
    const movementTilt=!basicPose.matched && chosenMotion?.useLocomotionSheet ? chosenMotion.weaponAngle*p.facing : 0;
    angle=(rearRing??angle)+movementTilt;
    if (rearRing===undefined && (lowSwing || !!choreo || (!firing && !fist && (lowRun || (useExtSheet && basicPose.extFrameIndex===3))))) {
      const lean=this.body.rotation*p.facing;
      const clearance=(Math.round(pos.z)+4)/stature-hx*Math.sin(lean)-hy*Math.cos(lean);
      angle=lowSwingAngle(angle,lean,clearance,width*(1-gripX),this.weapon.height*(1-gripY),
        school && lowSwing ? width*gripX : 0);
    }
    this.weapon.rotation=frame?.weaponAngle??angle;
    if (!paint && basicPose.proceduralCue === 'air_z_gun_fan' && basicPose.extFrameIndex === 5 && this.weapon.visible) {
      const bore = hand?.muzzleY ?? (sub === 'bowgun' ? .42 : sub === 'musket' ? .32 : sub === 'hand_cannon' ? .33 : .29);
      const tip = this.body.toLocal({x:texture.width*(.96-this.weapon.anchor.x),
        y:texture.height*(bore-this.weapon.anchor.y)},this.weapon);
      drawBasicPoseFallbackVfx(this.basicBackGfx,this.basicFrontGfx,basicPose,{
        z:pos.z,tick,highContrast:v34?.highContrast,simplifiedEffects:quiet,
        muzzle:{x:tip.x,y:tip.y,angle:this.weapon.rotation},
      });
    }
    if (useExtSheet && job === 'launcher' && basicPose.actionKey === 'charge_hold') this.weapon.rotation = .035;
    let castX = hx * stature, castY = hy * stature;
    const stream = cv?.channelState?.active && cv.channelState.vfxType === 'flamethrower_cone';
    const laser = cv?.active && cv.skillId === 'launcher_d' && cv.chargeRatio === 0;
    const lash = cv?.channelState?.active && cv.channelState.vfxType === 'whip_lash';
    if (aimedBurst && t && this.weapon.visible && classEffects) {
      const bore = hand?.muzzleY ?? (sub === 'bowgun' ? .42 : sub === 'musket' ? .32 : .3);
      const exit = this.root.toLocal({x:texture.width*(.96-this.weapon.anchor.x),
        y:texture.height*(bore-this.weapon.anchor.y)},this.weapon);
      this.techniqueArt.volley(classEffects,t.skill,raw,p.facing,exit,control?.areaScale??1);
    }
    if (lash && this.weapon.visible) {
      // Continue the articulated chain from the real blade tip, not through the blade.
      const exit = this.root.toLocal({x:texture.width*(.97-this.weapon.anchor.x),y:0},this.weapon);
      castX = exit.x * p.facing;
      castY = exit.y + pos.z;
    }
    if (job === 'launcher' && this.weapon.visible && (stream || laser)) {
      // Keep the barrel level through recoil. Use the actual scaled prop and handle,
      // including body lean. CastArt mirrors its coordinates once at the container.
      this.weapon.rotation = (stream ? .12 : 0) - this.body.rotation * p.facing;
      const exit = this.root.toLocal({
        x: texture.width * (.96 - this.weapon.anchor.x),
        y: texture.height * ((hand?.muzzleY ?? .33) - this.weapon.anchor.y),
      }, this.weapon);
      castX = exit.x * p.facing;
      castY = exit.y + pos.z;
      if (laser) this.laserMuzzle = { x: this.root.x + exit.x, y: this.root.y + exit.y, facing: p.facing };
    }
    if(paintMove&&t){
      if(firing && this.weapon.visible){
        if(grabAnchor&&(t.skill.id==='launcher_bbq'||t.skill.id==='rg_punisher')){
          // Grab positions are in world space. The root already follows the
          // player, so use a single facing transform for the gun and flash.
          const grip=this.root.toLocal({x:0,y:0},this.weapon);
          const dx=grabAnchor.x-grip.x*p.facing,dy=grabAnchor.y-grip.y-pos.z;
          const angle=Math.atan2(dy,Math.max(9,dx));
          this.weapon.rotation=angle-this.body.rotation*p.facing;
        }
        const bore=hand?.muzzleY??(sub==='bowgun'?.42:sub==='musket'?.32:sub==='hand_cannon'?.33:.29);
        const exit = this.root.toLocal({x:texture.width*(.96-this.weapon.anchor.x),
          y:texture.height*(bore-this.weapon.anchor.y)},this.weapon);
        const muzzle={x:exit.x*p.facing,y:exit.y+pos.z,angle:this.weapon.rotation+this.body.rotation*p.facing};
        if(secondGrip){
          const dx=width*(.96-this.weapon.anchor.x),dy=this.weapon.height*(bore-this.weapon.anchor.y);
          const c=Math.cos(rearAngle),s=Math.sin(rearAngle);
          secondMuzzle={dir:rearDir,angle:rearAngle,x:(secondGrip[0]+rearDir*(dx*c-dy*s))*stature,
            y:(secondGrip[1]+dx*s+dy*c)*stature};
        }
        if(t.skill.id==='rg_western_fire')this.laserMuzzle={x:this.root.x+exit.x,y:this.root.y+exit.y,facing:p.facing};
        paintCast(castX,castY,muzzle);
      }else paintCast(castX,castY);
    }
    if(action && t && !fullStage.has(action.figure) && !skipLegacyCastArt){
      this.action.sync(action,t.skill,sub,sheet,texture,p.facing,pos.z,raw,hx*stature,hy*stature,pose,width*stature,gripX,control,quiet,this.art.brushes,stature,gripY);
      if(control?.lane){
        this.action.front.y+=control.lane;this.action.back.y+=control.lane;
        this.apparition.front.y+=control.lane;this.apparition.back.y+=control.lane;
      }
    }
    if (cv?.active && !paint && !classOwnsSkill && !throwPose && !stage) {
      this.action.syncV34Primitives({
        castVisual: cv,
        loader: this.art.v34Sheets,
        job,
        castAreaScale: control?.areaScale,
        sub,
        sheet,
        facing: p.facing,
        z: pos.z,
        handX: castX,
        handY: castY,
        chargeColor: cv.skillId === 'sm_w' ? bladeColor(v34?.classArt) : undefined,
        pose,
        stature,
        tick,
        simplifiedEffects: quiet,
        actorPoseTex: baseBodyTex,
      });
    }
    if (signature?.form==='weapon_master' && p.tempestRoute && t) {
      this.awakening.hide();
      this.tempest.sync(p.tempestRoute,t.skill,Math.round(raw),pos,sheet,texture,gripX,width,gripY,bank,quiet);
    } else {
      this.tempest.hide();
      if (signature && t) this.awakening.sync(signature.form,t.skill,Math.round(raw),p.facing,pos.z,texture,gripX,p.gauntletScale,control?.areaScale,gripY);
      else this.awakening.hide();
    }
    this.awakening.front.x=this.awakening.back.x=signature?.form==='mechanic'?control?.gauntletOffset(p.facing)??0:0;
    this.chord.clear();
    this.chord.position.set(hx,hy);
    this.chord.rotation=this.weapon.rotation;
    if(this.weapon.visible){
      const span=width*(1-this.weapon.anchor.x);
      // The painted sprite already carries the ornament. Only flash its
      // animated effect during the strike, keeping idle art unobstructed.
      if(t?.live){
        if(inlay(id))traceInlay(this.chord,id,span,tick,true);
        if(!inlay(id)||id.includes('_elenoire_50'))decorateRelic(this.chord,id,span,tick,true);
      }
      if (form) {
        paintBladeLight(this.chord, id, span, finish?.reinforceLevel ?? 0, tick, !!t?.live);
      }
    }
    if (id === 'epic_wpn_daychord_85' && charges) {
      this.chord.position.set(hx, hy);
      this.chord.rotation = this.weapon.rotation;
      for (let i = 0; i < charges; i++) {
        const x = width * ((i === 0 ? 0.32 : 0.6) - this.weapon.anchor.x);
        this.chord.circle(x, 0, 4.5).fill({ color: 0xffe581, alpha: 0.7 }).circle(x, 0, 2).fill(0xffffff);
      }
    }
    showWeaponFinish(this.halo, this.weapon, finish, tick);
    this.palm.position.set(hx, hy);
    if (chosenMotion?.useLocomotionSheet && chosenMotion.phase === 'getup' && slot < 18) {
      this.weapon.visible = false;
      this.halo.visible = false;
    }
    this.palm.visible = (!fist || sub==='tonfa') && this.weapon.visible;
    // Body is already mirrored, convert the second world-space grip back to local X.
    const extOffHand = useExtSheet ? basicPose.offHandLocal : undefined;
    const rear = chosenMotion?.offHandWorldOffset;
    const secondHand = extOffHand ?? (rear ? [rear.x * p.facing, rear.y] : regularOffHand(job, slot));
    // Keep the leading shield in front of the sword on a rushing/guarding pose.
    const cover = job === 'elven_knight' && !!extOffHand && basicPose.weaponVisible;
    // Keep a raised axe behind the face on windup, as with a tucked barrel
    // during retreat. Inlays and reinforcement glow follow the same layer.
    // A tall guard can cross the rider's face when the blade is raised.
    // Leave the hand cutout above the sword and bring the blade forward on thrusts.
    const raisedMount = mounted && frame?.weaponAngle !== undefined && frame.weaponAngle < -.5;
    const tucked = raisedMount || (useExtSheet && carriesBehindBody(job, basicPose.extFrameIndex)) ||
      (rearRing !== undefined && !useExtSheet) ||
      (lowSwing && pose === 2 && hx > 0 && !firing && !fist && angle < -1.15);
    const itemLayer = tucked ? 1 : this.body.getChildIndex(this.palm) - 1;
    if (this.body.getChildIndex(this.heldItem) !== itemLayer) this.body.setChildIndex(this.heldItem, itemLayer);
    const handLayer = cover ? this.body.getChildIndex(this.stroke) - 1 : this.body.getChildIndex(this.coat) + 1;
    if (this.body.getChildIndex(this.offhand) !== handLayer) this.body.setChildIndex(this.offhand, handLayer);
    this.offhand.anchor.set(.5);
    this.offhand.tint=0xffffff;
    const firesShellCasing = Boolean(
      firing &&
        t?.live &&
        !stance &&
        firesHeldGun(t.skill) &&
        !t.skill.isDashAttack &&
        !t.skill.id.startsWith('dash_attack_') &&
        t.skill.id !== 'launcher_f' && t.skill.id !== 'launcher_d',
    );
    this.offhand.visible = !!secondGrip || dual ||
      (!grounded && !(basicPose.matched && !basicPose.weaponVisible) && (job === 'elven_knight' || sub === 'twin_blade')) ||
      firesShellCasing ||
      Boolean(job === 'summoner' && t && !derivedBasicSkill && !useExtSheet && !v34OwnsSkill) ||
      Boolean(job === 'witch' && t?.skill.buffEffect);
    if (this.offhand.visible) {
      if(secondGrip){
        this.offhand.texture=texture;
        this.offhand.anchor.copyFrom(this.weapon.anchor);
        this.offhand.position.set(secondGrip[0],secondGrip[1]);
        this.offhand.scale.set(rearDir*this.weapon.scale.x,this.weapon.scale.y);
        this.offhand.rotation=rearDir*rearAngle;
      } else if (dual && t) {
        const grip=frenzyGrip(t.skill,raw);
        this.offhand.texture=texture;
        this.offhand.tint=0xff534e;
        this.offhand.anchor.copyFrom(this.weapon.anchor);
        this.offhand.position.set(grip.x,grip.y);
        this.offhand.rotation=grip.angle;
        this.offhand.scale.set(width/texture.width*.98);
      } else if (job === 'elven_knight') {
        this.offhand.texture = this.art.objects.get('leaf-shield')!;
        // During a high guard the hand is on the upper strap. The rim should
        // protect the chin without obscuring the eyes or moving the wrist.
        if (useExtSheet && basicPose.extFrameIndex===10) this.offhand.anchor.set(.32,.31);
        this.offhand.height = 43;
        this.offhand.scale.x = this.offhand.scale.y;
        this.offhand.position.set(secondHand?.[0] ?? -10, secondHand?.[1] ?? -56);
        this.offhand.rotation = -0.12;
      } else if (sub === 'twin_blade') {
        this.offhand.texture = texture;
        this.offhand.anchor.copyFrom(this.weapon.anchor);
        this.offhand.scale.copyFrom(this.weapon.scale);
        this.offhand.position.set(secondHand?.[0] ?? -15, secondHand?.[1] ?? -54);
        this.offhand.rotation = useExtSheet && basicPose.extFrameIndex === 10 ? -1.95
          : useExtSheet && hx < 0 && this.offhand.x > hx ? -.24 : -2.5;
      } else if (firing && t) {
        const f = Math.max(0, Math.min(t.phase, 1));
        this.offhand.texture = this.art.objects.get('cartridge')!;
        this.offhand.width = 8;
        this.offhand.scale.y = this.offhand.scale.x;
        this.offhand.position.set(hx - 8 - f * 18, hy - 7 - Math.sin(f * Math.PI) * 13);
        this.offhand.rotation = -f * 2;
      } else {
        this.offhand.texture = this.art.objects.get(job === 'summoner' ? 'spirit-fox' : 'spellbook')!;
        this.offhand.height = 33;
        this.offhand.scale.x = this.offhand.scale.y;
        this.offhand.position.set(-27, -37 - Math.sin(tick * 0.16) * 4);
        this.offhand.rotation = 0;
      }
    }
    this.trail.clear();
    if (stance && fist && stance.trail > 0) fistStreak(this.trail, sub, hx, hy, stance.trail);
    const swing = technique ?? attack;
    if (swing && form && swing.fade > 0)
      techniqueTrail(
        this.trail,
        technique?.beat.vfxType ?? '',
        form,
        hx,
        hy,
        width * (1 - this.weapon.anchor.x),
        angle,
        swing.progress,
        swing.fade,
        technique?.beat.hitbox.x[1] ?? width,
      );
    this.stroke.visible = Boolean(
      t?.live && !swing && !stance && !signature && !cue && !gesture && !basicPose.matched && !skipLegacyCastArt,
    );
    if (t && this.stroke.visible) {
      const ranged = firing && firesHeldGun(t.skill);
      const brush = ranged ? 'muzzle' : skillBrush(job, t.skill, t.hit?.vfxType);
      this.stroke.texture = this.art.brushes.get(brush)!;
      const tip = width * (1 - this.weapon.anchor.x);
      this.stroke.position.set(hx + Math.cos(angle) * tip, hy + Math.sin(angle) * tip);
      const large = awakeningTier(t.skill) > 0 ? 1.4 : 1;
      this.stroke.width = (ranged ? 30 : fist ? 50 : 79) * large;
      this.stroke.height = (ranged ? 18 : fist ? 42 : 58) * large;
      this.stroke.rotation = ranged ? angle : t.skill.slotKey === 'Z' ? -0.92 : angle;
      this.stroke.alpha = 0.92 - Math.min(1, Math.max(0, t.phase)) * 0.24;
    }

    // V34 Top Priority: Freeze / Petrify visual pose lock (locks frame/facing/weapon while Z elevation & shadow continue tracking!)
    const lockSession = v34?.sessionKey ?? job;
    const hardLockStatus = statusInputs.find(
      (s) => (s.type === 'freeze' || s.type === 'petrify') && s.remainingTicks > 0,
    );
    if (hardLockStatus && (hardLockStatus.type === 'freeze' || hardLockStatus.type === 'petrify')) {
      const lock = this.frozenLock.acquireOrCapture({
        sessionKey: lockSession,
        entityUid: 'player',
        statusType: hardLockStatus.type,
        frozenAtTick: hardLockStatus.frozenAtTick ?? tick,
        facing: hardLockStatus.frozenFacing ?? p.facing,
        capturedTick: tick,
        bodyTexture: baseBodyTex,
        coatTexture: this.coat.visible ? this.coat.texture : undefined,
        palmTexture: this.palm.visible ? this.palm.texture : undefined,
        weaponTexture: this.weapon.texture,
        weaponVisible: this.weapon.visible,
        weaponRotation: this.weapon.rotation,
        weaponX: this.weapon.position.x,
        weaponY: this.weapon.position.y,
        bodyRotation: this.body.rotation,
      });
      if (lock.bodyTexture) {
        baseBodyTex = lock.bodyTexture;
        this.person.texture = lock.bodyTexture;
      }
      if (lock.coatTexture) {
        this.coat.texture = lock.coatTexture;
        this.coat.visible = true;
      }
      if (lock.palmTexture) {
        this.palm.texture = lock.palmTexture;
      }
      if (lock.weaponTexture) this.weapon.texture = lock.weaponTexture;
      if (lock.weaponVisible !== undefined) this.weapon.visible = lock.weaponVisible;
      if (lock.weaponX !== undefined && lock.weaponY !== undefined) {
        this.weapon.position.set(lock.weaponX, lock.weaponY);
        this.palm.position.set(lock.weaponX, lock.weaponY);
      }
      if (lock.weaponRotation !== undefined) this.weapon.rotation = lock.weaponRotation;
      if (lock.bodyRotation !== undefined) this.body.rotation = lock.bodyRotation;
      this.body.scale.set(lock.facing * stature, stature);
      this.stroke.visible = false;
    } else {
      this.frozenLock.release(lockSession, 'player');
    }

    // V34: Player 16-color indexed Palette LUT (NEVER mutates shared base textures!)
    const lutPreset = v34StatusStack.effectiveLutPreset;
    if (lutPreset !== 'normal') {
      if (!quiet && typeof document !== 'undefined') {
        const remapped = remapTextureWithPaletteLut(baseBodyTex, lutPreset);
        if (remapped) {
          this.person.texture = remapped;
          this.person.tint = 0xffffff;
        } else {
          this.person.tint = PALETTE_LUT_PRESETS[lutPreset].fallbackTint;
        }
      } else {
        this.person.tint = PALETTE_LUT_PRESETS[lutPreset].fallbackTint;
      }
    } else {
      this.person.tint = 0xffffff;
    }
  }
}
