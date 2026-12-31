import { skillName } from '@core/displayNames';
import { awakeningForm, awakeningTier } from '@core/awakening';
import { WORLD_HEIGHT, WORLD_WIDTH } from '@core/physics';
import type { PlayOptions } from '@core/persistence';
import type { PlayableJobId } from '@core/progression';
import type { ActiveTelegraph, CombatEvent, SkillDefinition } from '@core/types';
import type { CriticalActorTell } from './projectileFieldLayers';
import { sceneBySkill } from './apparitionScore';
import { awakeningSplashUrl } from './artRegistry';
import { ART_JOBS, artURL, iconURL, portraitURL, type ArtJob } from './worldLooks';

export type AwakeningAssetKind = 'apparition' | 'dedicated_motion' | 'portrait_fallback';

export interface ResolvedAwakeningAsset {
  kind: AwakeningAssetKind;
  job: ArtJob;
  skillId: string;
  skillName: string;
  tier: 1 | 2 | 3;
  title: string;
  accentColorHex: string;
  /** HUD art is independent of the spell texture and animator on the stage. */
  imageUrl: string;
  portraitUrl: string;
  iconUrl: string;
  apparitionSceneId: string | null;
  dedicatedForm: ReturnType<typeof awakeningForm>;
}

export interface ActiveAwakeningBanner {
  castKey: string;
  sessionId: string;
  castTick: number;
  elapsedMs: number;
  durationMs: number;
  backdropDurationMs: number;
  asset: ResolvedAwakeningAsset;
  artworkFailed: boolean;
  /** Pick once at cast start, so a dashing hero cannot drag the artwork across the room. */
  preferredSide?: 'left' | 'right';
}

export interface AwakeningRenderState {
  visible: boolean;
  mode: 'off' | 'full' | 'theater' | 'compact';
  side: 'left' | 'right';
  backdropAlpha: number;
  slideOffsetPx: number;
  opacity: number;
  maxWidthPct: number;
  maxHeightPct: number;
  zoomScale: number;
  theaterBars: boolean;
  emblemRing: boolean;
  banner: ActiveAwakeningBanner | null;
}

export interface AwakeningTierSpec {
  readonly tier: 1 | 2 | 3;
  readonly durationMs: number;
  readonly backdropDurationMs: number;
  readonly backdropPeak: number;
  readonly backdropPeakHighContrast: number;
  readonly maxWidthPct: number;
  readonly maxHeightPct: number;
  readonly zoomStart: number;
  readonly zoomEnd: number;
  readonly slideOffsetPx: number;
  readonly defaultMode: 'full' | 'theater';
  readonly theaterBars: boolean;
  readonly emblemRing: boolean;
}

export const AWAKENING_TIER_SPECS: Readonly<Record<1 | 2 | 3, AwakeningTierSpec>> = Object.freeze({
  1: {
    tier: 1,
    durationMs: 950,
    backdropDurationMs: 400,
    backdropPeak: 0.34,
    backdropPeakHighContrast: 0.16,
    maxWidthPct: 42,
    maxHeightPct: 52,
    zoomStart: 1.0,
    zoomEnd: 1.0,
    slideOffsetPx: 136,
    defaultMode: 'full',
    theaterBars: false,
    emblemRing: false,
  },
  2: {
    tier: 2,
    durationMs: 1300,
    backdropDurationMs: 650,
    backdropPeak: 0.42,
    backdropPeakHighContrast: 0.20,
    maxWidthPct: 50,
    maxHeightPct: 58,
    zoomStart: 1.06,
    zoomEnd: 1.0,
    slideOffsetPx: 156,
    defaultMode: 'full',
    theaterBars: false,
    emblemRing: true,
  },
  3: {
    tier: 3,
    durationMs: 2000,
    backdropDurationMs: 1200,
    backdropPeak: 0.56,
    backdropPeakHighContrast: 0.24,
    maxWidthPct: 62,
    maxHeightPct: 68,
    zoomStart: 1.10,
    zoomEnd: 1.02,
    slideOffsetPx: 180,
    defaultMode: 'theater',
    theaterBars: true,
    emblemRing: true,
  },
});

const TIER_TITLES: Record<1 | 2 | 3, string> = {
  1: '一次觉醒',
  2: '二次觉醒',
  3: '真·觉醒',
};

/**
 * Resolve exact awakening visual assets for any of the 213 slots (71 jobs × R/T/Y).
 * - Motion sheets and skill-specific apparitions remain in the Pixi playfield.
 * - HUD and ceremony use the registered hero art, preferring a tier-specific illustration.
 * - Missing/legacy skill IDs degrade cleanly to portrait + icon fallback.
 */
export function resolveAwakeningAsset(
  jobId: PlayableJobId,
  skill: SkillDefinition,
  tierOverride?: number
): ResolvedAwakeningAsset | null {
  const rawTier = tierOverride !== undefined && tierOverride > 0 ? tierOverride : awakeningTier(skill);
  if (rawTier !== 1 && rawTier !== 2 && rawTier !== 3) return null;
  const job: ArtJob = jobId in ART_JOBS ? (jobId as ArtJob) : 'weapon_master';
  const colorHex = '#' + ART_JOBS[job].color.toString(16).padStart(6, '0');
  const dedicatedForm = awakeningForm(skill.id);
  const scene = sceneBySkill.get(skill.id);
  const pUrl = portraitURL(job);
  const iUrl = iconURL(skill.id);

  if (dedicatedForm) {
    return {
      kind: 'dedicated_motion',
      job,
      skillId: skill.id,
      skillName: skillName(skill),
      tier: rawTier,
      title: TIER_TITLES[rawTier],
      accentColorHex: colorHex,
      imageUrl: awakeningSplashUrl(job, rawTier) ?? pUrl,
      portraitUrl: pUrl,
      iconUrl: iUrl,
      apparitionSceneId: null,
      dedicatedForm,
    };
  }

  if (scene) {
    return {
      kind: 'apparition',
      job,
      skillId: skill.id,
      skillName: skillName(skill),
      tier: rawTier,
      title: scene.title || TIER_TITLES[rawTier],
      accentColorHex: colorHex,
      // Dedicated cut-ins replace the illustration only. Pixi still plays the skill scene.
      imageUrl: awakeningSplashUrl(job, rawTier) ?? artURL('apparitions', scene.id),
      portraitUrl: pUrl,
      iconUrl: iUrl,
      apparitionSceneId: scene.id,
      dedicatedForm: undefined,
    };
  }

  return {
    kind: 'portrait_fallback',
    job,
    skillId: skill.id,
    skillName: skillName(skill),
    tier: rawTier,
    title: TIER_TITLES[rawTier],
    accentColorHex: colorHex,
    imageUrl: pUrl,
    portraitUrl: pUrl,
    iconUrl: iUrl,
    apparitionSceneId: null,
    dedicatedForm: undefined,
  };
}

/**
 * Decide safe cut-in placement away from active Boss/enemy telegraphs and critical actor tells
 * using the strict top-down 6-priority WS-5B §3.2 avoidance table.
 */
export function computeAwakeningLayout(
  banner: ActiveAwakeningBanner | null,
  telegraphs: readonly ActiveTelegraph[],
  options: Pick<PlayOptions, 'cinematics' | 'simplifiedEffects' | 'reduceShake' | 'highContrast'>,
  worldOffsetX = 0,
  criticalTells: readonly CriticalActorTell[] = [],
  victoryPlaying = false,
): AwakeningRenderState {
  const tierSpec = banner ? AWAKENING_TIER_SPECS[banner.asset.tier] : AWAKENING_TIER_SPECS[1];

  // Priority 1: Victory playing, cinematics off, no banner, or expired
  if (victoryPlaying || !banner || !options.cinematics || banner.elapsedMs >= banner.durationMs) {
    return {
      visible: false,
      mode: 'off',
      side: 'left',
      backdropAlpha: 0,
      slideOffsetPx: 0,
      opacity: 0,
      maxWidthPct: tierSpec.maxWidthPct,
      maxHeightPct: tierSpec.maxHeightPct,
      zoomScale: 1.0,
      theaterBars: false,
      emblemRing: false,
      banner: null,
    };
  }

  // Evaluate left vs right stage half occupancy across ALL active telegraphs (plus separate feint tracking)
  let leftAny = false;
  let rightAny = false;
  let leftFeint = false;
  let rightFeint = false;
  let hasSolidDanger = false;
  for (const tg of telegraphs) {
    if (tg.style === 'solid_danger') hasSolidDanger = true;
    const x = tg.x + worldOffsetX;
    if (x + tg.halfW < 0 || x - tg.halfW > WORLD_WIDTH) continue;
    const onLeft = x - tg.halfW < WORLD_WIDTH * 0.45;
    const onRight = x + tg.halfW > WORLD_WIDTH * 0.55;
    if (onLeft) leftAny = true;
    if (onRight) rightAny = true;
    if (tg.style !== 'solid_danger') {
      if (onLeft) leftFeint = true;
      if (onRight) rightFeint = true;
    }
  }

  let side: 'left' | 'right' = banner.preferredSide ?? 'left';
  if (leftAny && !rightAny) side = 'right';
  else if (rightAny && !leftAny) side = 'left';

  const progress = Math.max(0, Math.min(1, banner.elapsedMs / Math.max(1, banner.durationMs)));
  const opacity = progress < 0.12 ? progress / 0.12 : progress > 0.78 ? (1 - progress) / 0.22 : 1;

  // Compute raw smooth backdrop fade curve for this tier
  let rawBackdropAlpha = 0;
  if (banner.elapsedMs < banner.backdropDurationMs) {
    const u = banner.elapsedMs / Math.max(1, banner.backdropDurationMs);
    const peak = options.highContrast ? tierSpec.backdropPeakHighContrast : tierSpec.backdropPeak;
    rawBackdropAlpha = u < 0.2 ? (u / 0.2) * peak : u > 0.72 ? ((1 - u) / 0.28) * peak : peak;
  }

  const makeCompact = (cappedBackdrop = 0): AwakeningRenderState => ({
    visible: true,
    mode: 'compact',
    side,
    backdropAlpha: Math.max(0, Math.min(0.20, cappedBackdrop)),
    slideOffsetPx: 0,
    opacity: Math.max(0, Math.min(1, opacity)),
    maxWidthPct: tierSpec.maxWidthPct,
    maxHeightPct: tierSpec.maxHeightPct,
    zoomScale: 1.0,
    theaterBars: false,
    emblemRing: false,
    banner,
  });

  // Priority 2: simplifiedEffects or failed artwork -> compact, zero backdrop/theater/zoom
  if (options.simplifiedEffects || banner.artworkFailed) {
    return makeCompact(0);
  }

  // Priority 3: ANY solid_danger telegraph OR ANY critical actor tell -> ALL 3 tiers forced compact, backdropAlpha = 0, theaterBars = false, zoomScale = 1.0
  if (hasSolidDanger || criticalTells.length > 0) {
    return makeCompact(0);
  }

  // Priority 4: Dual-side non-critical telegraphs, or highContrast with any telegraph -> compact, zero backdrop
  const anyFeint = leftFeint || rightFeint;
  const bothSidesFeint = leftFeint && rightFeint;
  if (bothSidesFeint || (options.highContrast && anyFeint)) {
    return makeCompact(0);
  }

  // Helper for zoom & slide (strictly disabled when reduceShake === true)
  const computeSlide = (mode: 'full' | 'theater'): number => {
    if (options.reduceShake || (mode !== 'full' && mode !== 'theater') || progress >= 0.18) return 0;
    const t = 1 - progress / 0.18;
    return (side === 'left' ? -1 : 1) * Math.round(t * t * tierSpec.slideOffsetPx);
  };
  const computeZoom = (): number => {
    if (options.reduceShake) return 1.0;
    const ease = Math.min(1, progress / 0.65);
    return Number((tierSpec.zoomStart + (tierSpec.zoomEnd - tierSpec.zoomStart) * ease).toFixed(4));
  };

  // Priority 5: Single-sided non-critical dashed_feint only (0 solid_danger, 0 criticalTells)
  if (anyFeint) {
    side = leftFeint ? 'right' : 'left';
    const cappedBackdrop = Math.min(rawBackdropAlpha, 0.20);
    if (tierSpec.tier === 3) {
      return makeCompact(cappedBackdrop);
    }
    return {
      visible: true,
      mode: 'full',
      side,
      backdropAlpha: Math.max(0, cappedBackdrop),
      slideOffsetPx: computeSlide('full'),
      opacity: Math.max(0, Math.min(1, opacity)),
      maxWidthPct: tierSpec.maxWidthPct,
      maxHeightPct: tierSpec.maxHeightPct,
      zoomScale: computeZoom(),
      theaterBars: false,
      emblemRing: tierSpec.emblemRing,
      banner,
    };
  }

  // Priority 6: Completely clear stage (no telegraphs, no criticalTells)
  const mode = tierSpec.defaultMode;
  return {
    visible: true,
    mode,
    side,
    backdropAlpha: Math.max(0, Math.min(0.56, rawBackdropAlpha)),
    slideOffsetPx: computeSlide(mode),
    opacity: Math.max(0, Math.min(1, opacity)),
    maxWidthPct: tierSpec.maxWidthPct,
    maxHeightPct: tierSpec.maxHeightPct,
    zoomScale: computeZoom(),
    theaterBars: tierSpec.theaterBars,
    emblemRing: tierSpec.emblemRing,
    banner,
  };
}

/**
 * Unified awakening presentation state machine shared by DungeonGameViewport and DojoGameViewport.
 * Triggered strictly by confirmed `skill_cast` events, deduplicated per (sessionId, skillId, castTick).
 */
export class AwakeningPresentationController {
  private sessionId: string;
  private readonly seenCasts = new Set<string>();
  private active: ActiveAwakeningBanner | null = null;
  private triggerCount = 0;

  constructor(sessionId = 'session_0') {
    this.sessionId = sessionId;
  }

  public get triggeredTotal(): number {
    return this.triggerCount;
  }

  public resetSession(nextSessionId: string): void {
    this.sessionId = nextSessionId;
    this.seenCasts.clear();
    this.active = null;
  }

  /** Immediately clear dark backdrop & cut-in when Victory/K.O. takes over. */
  public dismiss(): void {
    this.active = null;
  }

  public markArtworkFailed(castKey: string): void {
    if (this.active && this.active.castKey === castKey) {
      this.active = { ...this.active, artworkFailed: true };
    }
  }

  public ingestEvents(
    events: readonly CombatEvent[],
    jobId: PlayableJobId,
    availableSkills: readonly SkillDefinition[],
    options: Pick<PlayOptions, 'cinematics'>,
    actorScreenX?: number,
  ): ActiveAwakeningBanner | null {
    if (!options.cinematics) return this.active;
    for (const evt of events) {
      if (evt.type !== 'skill_cast' || !evt.skillId) continue;
      const skill = availableSkills.find((s) => s.id === evt.skillId);
      if (!skill) continue;
      const tier = evt.awakeningTier !== undefined ? evt.awakeningTier : awakeningTier(skill);
      if (tier <= 0) continue;

      const castKey = `${this.sessionId}:${skill.id}:${evt.tick}`;
      if (this.seenCasts.has(castKey)) continue;
      this.seenCasts.add(castKey);

      const asset = resolveAwakeningAsset(jobId, skill, tier);
      if (!asset) continue;

      const tierSpec = AWAKENING_TIER_SPECS[asset.tier];
      this.triggerCount += 1;
      this.active = {
        castKey,
        sessionId: this.sessionId,
        castTick: evt.tick,
        elapsedMs: 0,
        durationMs: tierSpec.durationMs,
        backdropDurationMs: tierSpec.backdropDurationMs,
        asset,
        artworkFailed: false,
        preferredSide: actorScreenX !== undefined && actorScreenX < WORLD_WIDTH / 2 ? 'right' : 'left',
      };
    }
    return this.active;
  }

  public advanceDisplayMs(dtMs: number, paused: boolean): void {
    if (!this.active || paused) return;
    const clampedDt = Math.max(0, Math.min(50, dtMs));
    this.active.elapsedMs += clampedDt;
    if (this.active.elapsedMs >= this.active.durationMs) {
      this.active = null;
    }
  }

  public getRenderState(
    telegraphs: readonly ActiveTelegraph[],
    options: Pick<PlayOptions, 'cinematics' | 'simplifiedEffects' | 'reduceShake' | 'highContrast'>,
    worldOffsetX = 0,
    criticalTells: readonly CriticalActorTell[] = [],
    victoryPlaying = false,
  ): AwakeningRenderState {
    if (victoryPlaying && this.active) {
      this.dismiss();
    }
    return computeAwakeningLayout(this.active, telegraphs, options, worldOffsetX, criticalTells, victoryPlaying);
  }
}

export const STAGE_BOUNDS_FOR_AWAKENING = { width: WORLD_WIDTH, height: WORLD_HEIGHT } as const;
