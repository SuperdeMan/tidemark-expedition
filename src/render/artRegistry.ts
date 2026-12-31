import {
  resolveResidentPortraitId,
  type BladeMasterId,
  type PlayableJobId,
} from '@core/index';
import { sceneBySkill } from './apparitionScore';
import { artURL, type ArtJob } from './worldLooks';
import characterArt from '@data/art/roster.json';
import identities from '@data/art/identity-sockets.json';
export {
  DELIVERED_ANIMATED_APPARITIONS, DELIVERED_GRAPPLER_THROW_EXT,
  DELIVERED_TRANSFORM_SHEETS, DELIVERED_VOYAGE_APPARITIONS,
  getTransformSheetSpec, resolveAnimatedApparitionUrl, resolveTransformSheetUrls,
} from './round4Sheets';

/**
 * Runtime Art Asset Override & Upgrade Registry.
 *
 * Design rules:
 * 1. ZERO optimistic 404 requests: optional upgraded assets are ONLY fetched when explicitly
 *    registered as delivered in this manifest (or replaced in-place at their canonical path).
 * 2. Every asset family defines canonical paths, exact pixel dimensions, grid layout, anchor
 *    geometry, trigger scenes, and deterministic fallback chains so art drops from parallel
 *    production (starting with the Weapon Master redraw trial) plug into runtime cleanly.
 */

export interface JobRedrawOverride {
  readonly version: string;
  readonly actorDir?: string;
  readonly coatDir?: string;
  readonly stanceDir?: string;
  readonly portraitDir?: string;
  readonly locomotionDir?: string;
  readonly locomotionCoatDir?: string;
  readonly customRegularGrips?: readonly (readonly [number, number])[];
  readonly customSpecialGrips?: readonly (readonly [number, number])[];
}

export interface ArtAssetSpec {
  readonly category:
    | 'job_redraw_pack'
    | 'regional_resident_portrait'
    | 'blade_master_portrait'
    | 'awakening_splash'
    | 'avatar_wings'
    | 'status_overlay'
    | 'vfx_sheet'
    | 'action_ext'
    | 'transform_sheet'
    | 'animated_apparition'
    | 'field_sheet';
  readonly canonicalPathPattern: string;
  readonly pixelDimensions: string;
  readonly gridAndAnchor: string;
  readonly triggerScenes: readonly string[];
  readonly fallbackChain: string;
}

/**
 * Per-job redraw overrides for side-by-side trial/versioned directories.
 * Note: In-place replacements under `public/art/world/{actors,coats,stances,portraits,locomotion}/<job>.webp`
 * that obey the canonical grid & socket dimensions activate immediately with zero registry edits.
 */
export const JOB_REDRAW_OVERRIDES: Readonly<Partial<Record<ArtJob, JobRedrawOverride>>> =
  Object.freeze(Object.fromEntries(Object.keys(identities.actions.sheets).map(job=>[job,{
    version:'v35',coatDir:'profiles/coats',locomotionCoatDir:'profiles/locomotion',
    ...(Object.hasOwn(identities.motion,job)
      ? {actorDir:'profiles/actors',stanceDir:'profiles/stances',locomotionDir:'profiles/locomotion'}
      : {}),
  }])));

/**
 * Regional NPC portraits (`sharan`, `ophelia`, `klonter`, `sosia`, `siran`, `melvin`) whose dedicated
 * `public/art/world/people/<id>.webp` assets have been delivered on disk.
 * When absent, runtime resolves directly to `RESIDENT_PORTRAIT_ALIASES` (zero 404 requests).
 */
export const DEDICATED_RESIDENT_PORTRAITS: ReadonlySet<string> = new Set([
  'sharan', 'ophelia', 'klonter', 'sosia', 'siran', 'melvin',
]);

/**
 * Four Blade Master portraits (`aganzo`, `vaughn`, `siran`, `bwanga`) delivered under
 * `public/art/world/people/blademaster_<id>.webp`. Falls back cleanly to `portraits/weapon_master.webp`.
 */
export const DEDICATED_BLADE_MASTER_PORTRAITS: ReadonlySet<BladeMasterId> = new Set<BladeMasterId>([
  'aganzo', 'vaughn', 'siran', 'bwanga',
]);

// Existing unsuffixed artwork is the first awakening. Each following tier owns
// a separate file. Keep filenames stable for town replays and older bookmarks.
export const DEDICATED_AWAKENING_SPLASHES: ReadonlySet<string> = new Set(
  characterArt.flatMap(id => [id, id + '_t2', id + '_t3']),
);

export function awakeningSplashUrl(jobId: ArtJob, tier: number): string | undefined {
  if (tier !== 1 && tier !== 2 && tier !== 3) return undefined;
  const file = tier === 1 ? jobId : `${jobId}_t${tier}`;
  return DEDICATED_AWAKENING_SPLASHES.has(file) ? artURL('awakening', file) : undefined;
}

/** Optional sheet. Bad dimensions or a failed decode leave the procedural back layer in use. */
export const AVATAR_WING_SHEET_READY = true;

const CUSTOM_AWAKENING_SHEET_JOBS = new Set<string>(['weapon_master', 'striker', 'mechanic']);

// Optional V34 art. Only delivered IDs may reach artURL, even during a preload.
export const DELIVERED_STATUS_OVERLAYS: ReadonlySet<string> = new Set([
  'freeze_cage', 'freeze_shatter', 'electrocution_arc', 'bleeding_drop',
  'burn_flame', 'stun_stars', 'status_badges',
  'petrify_shell', 'immobilize_chains', 'sleep_zzz', 'poison_bubble',
  'oil_leak', 'spark_crack', 'confusion_swirl', 'parry_guard_burst',
]);
export const DELIVERED_VFX_SHEETS: ReadonlySet<string> = new Set([
  'asura_wave_charge', 'asura_wave_crescent', 'asura_ice_columns',
  'asura_fire_columns', 'wm_triple_slash_arc', 'wm_lightsabre_arc',
  'wave_orb_loop', 'laser_beam_sheet', 'flamethrower_cone',
  'suction_vortex_loop', 'grab_slam_and_cannon', 'air_z_impact_wave',
  'asura_eye_skills', 'transform_aura_sheets', 'sm_elemental_blades',
  'ek_chain_rush_burst', 'monk_duck_sway_trail', 'leap_and_toy_aura',
  'smite_and_chasers', 'class_rekka_trails', 'focus_and_invocations',
  'wm_draw_sword_ex', 'wm_heart_piercer', 'wm_sword_rain_array', 'sb_tombstone_kalla',
  'brawler_dirty_tricks', 'spitfire_ordnance', 'exorcist_talismans', 'nen_master_dragon',
  'witch_devices', 'crusader_holy_arts', 'bz_blood_arts', 'kun_t1_scrolls',
]);
export const DELIVERED_ACTION_EXT_JOBS: ReadonlySet<ArtJob> = new Set<ArtJob>([
  'weapon_master', 'berserker', 'asura', 'ranger', 'striker',
  'soul_bender', 'grappler', 'launcher', 'elementalist', 'monk', 'brawler',
  'nen_master', 'spitfire', 'mechanic', 'crusader', 'exorcist', 'witch', 'battle_mage', 'summoner', 'avenger',
  'sword_master', 'vagabond', 'demon_slayer', 'rogue', 'kunoichi', 'dark_knight', 'vanguard', 'elven_knight',
  'slayer_novice',
]);
export const BASE_FIELD_SHEETS = [
  'magic_circle_base', 'asura_vajra_ring', 'summons_mech_atlas', 'summoner_contracts',
] as const;
export const DELIVERED_FIELD_SHEETS: ReadonlySet<string> = new Set([
  ...BASE_FIELD_SHEETS,
  'asura_dark_eye', 'mech_g_series_forms', 'sb_ghosts_atlas', 'exorcist_beasts_atlas', 'summoner_contracts_anim',
  'voyage_companions', 'te_g_series_forms',
]);

export function resolveStatusOverlayUrl(id: string, simplifiedEffects = false) {
  return !simplifiedEffects && DELIVERED_STATUS_OVERLAYS.has(id) ? artURL('status', id) : undefined;
}

export function resolveVfxSheetUrl(id: string, simplifiedEffects = false) {
  return !simplifiedEffects && DELIVERED_VFX_SHEETS.has(id) ? artURL('vfx-sheets', id) : undefined;
}

export function resolveActionExtUrls(job: ArtJob, simplifiedEffects = false) {
  if (simplifiedEffects || !DELIVERED_ACTION_EXT_JOBS.has(job)) return undefined;
  const sheets=identities.actions.sheets;
  if (!Object.hasOwn(sheets,job)) return undefined;
  const entry=sheets[job as keyof typeof sheets];
  return { body:'/'+entry.sheet,coat:'/'+entry.coatSheet };
}

export function resolveFieldSheetUrl(id: string, simplifiedEffects = false) {
  return !simplifiedEffects && DELIVERED_FIELD_SHEETS.has(id) ? artURL('fields', id) : undefined;
}

/** Use decoded pixel dimensions. Both Pixi and Canvas callers retain their fallback on failure. */
export async function loadOptionalSheet<T extends { width: number; height: number }>(
  url: string | undefined,
  grid: { cols: number; rows: number; cellWidth: number; cellHeight: number },
  decode: (url: string) => Promise<T>,
): Promise<T | undefined> {
  if (!url) return undefined;
  try {
    const sheet = await decode(url);
    if (sheet.width === grid.cols * grid.cellWidth && sheet.height === grid.rows * grid.cellHeight) return sheet;
  } catch {
    // A missing optional atlas must not interrupt the required art load.
  }
  return undefined;
}

export const ART_RUNTIME_MANIFEST: readonly ArtAssetSpec[] = Object.freeze([
  {
    category: 'job_redraw_pack',
    canonicalPathPattern:
      'public/art/world/{actors,coats,stances,portraits,locomotion}/<jobId>.webp (+ locomotion/<jobId>-coat.webp)',
    pixelDimensions:
      'actors: 576x272 (3x2 @ 192x136); stances: 576x272 (3x2 @ 192x136); coats: 576x544 (3x4 @ 192x136); redraw portraits: 256x256; locomotion: 768x680 (4x5 @ 192x136)',
    gridAndAnchor:
      'Cell 192x136, foot anchor (96, 126) ±1px, ≥2px transparent border; grip sockets in data/art/sockets.json & locomotion-sockets.json (or JOB_REDRAW_OVERRIDES)',
    triggerScenes: ['DungeonViewport (WorldActor)', 'GameViewport (Dojo)', 'WalkableTownStreet', 'CharacterLobby', 'AwakeningCeremony'],
    fallbackChain: 'Override dir -> baseline public/art/world/{actors,coats,stances,portraits,locomotion}/<jobId>.webp; invalid locomotion falls back to 12-pose actor sheet',
  },
  {
    category: 'regional_resident_portrait',
    canonicalPathPattern: 'public/art/world/people/{sharan,ophelia,klonter,sosia,siran,melvin}.webp',
    pixelDimensions: '256x320 (transparent standing portrait, nearest-neighbor friendly)',
    gridAndAnchor: 'Single frame, bottom-center foot anchor (128, 312)',
    triggerScenes: ['WalkableTownStreet canvas', 'WalkableTownStreet Resident Dialogue Dialog'],
    fallbackChain: 'DEDICATED_RESIDENT_PORTRAITS -> RESIDENT_PORTRAIT_ALIASES (grandis/seria/linus/gsd/kiri)',
  },
  {
    category: 'blade_master_portrait',
    canonicalPathPattern: 'public/art/world/people/blademaster_{aganzo,vaughn,siran,bwanga}.webp',
    pixelDimensions: '256x256 (square portrait badge)',
    gridAndAnchor: 'Single frame, centered bust',
    triggerScenes: ['WalkableTownStreet Moonlight Tavern & Shonan Resident Dialogs', 'Blade Master Sparring Banner'],
    fallbackChain: 'DEDICATED_BLADE_MASTER_PORTRAITS -> portraits/weapon_master.webp (or people/gsd.webp)',
  },
  {
    category: 'awakening_splash',
    canonicalPathPattern: 'public/art/world/awakening/<jobId>[_t<2|3>].webp',
    pixelDimensions: '640x360 (16:9 transparent character art, three illustrations per job)',
    gridAndAnchor: 'Single frame, center-weighted composition safe for 16:9 & modal crop',
    triggerScenes: ['AwakeningCeremony (Town promotion & JourneyBook replay)', 'DungeonViewport', 'GameViewport'],
    fallbackChain: 'DEDICATED_AWAKENING_SPLASHES -> verified apparitions/<skillId>.webp -> awakenings/<jobId>.webp (WM/Striker/Mech) -> stances/<jobId>.webp + portraits/<jobId>.webp',
  },
  {
    category: 'avatar_wings',
    canonicalPathPattern: 'public/art/world/objects/avatar-wings.webp',
    pixelDimensions: '512x128 (4x1 @ 128x128, 4 flap frames matching data/art/appearance.json wingSpec)',
    gridAndAnchor: '4x1 horizontal strip, anchor (0.5, 0.58) behind backWing layer',
    triggerScenes: ['DungeonViewport (WorldActor when Avatar equipped & !hideWings)', 'WalkableTownStreet'],
    fallbackChain: 'AVATAR_WING_SHEET_READY sprite sheet -> hide wings until the atlas is ready',
  },
  {
    category: 'status_overlay',
    canonicalPathPattern: 'public/art/world/status/<id>.webp',
    pixelDimensions: '512x128 or 512x256 (128x128), badges 416x32 (32x32)',
    gridAndAnchor: '4x1 / 4x2 or 13x1, per-entry anchor in data/art/status-overlays.json',
    triggerScenes: ['GameViewport', 'DungeonViewport'],
    fallbackChain: 'DELIVERED_STATUS_OVERLAYS -> procedural outlines and glyphs',
  },
  {
    category: 'vfx_sheet',
    canonicalPathPattern: 'public/art/world/vfx-sheets/<id>.webp',
    pixelDimensions: '512x128, 768x192, 768x384, 1024x192, 1024x256 or 1024x384',
    gridAndAnchor: '4x1 / 4x2, per-entry anchor and scale policy in data/art/vfx-sheets.json',
    triggerScenes: ['GameViewport', 'DungeonViewport'],
    fallbackChain: 'DELIVERED_VFX_SHEETS -> procedural cast and projectile shapes',
  },
  {
    category: 'action_ext',
    canonicalPathPattern: 'public/art/world/action-ext/fitted/<jobId>[-coat].webp or original coat listed in identity-sockets.json',
    pixelDimensions: '768x544 body and coat, grappler_throws 576x272 body and coat',
    gridAndAnchor: '4x4 or throw-only 3x2 @ 192x136, foot (96,126), identity-sockets.json and grappler-throws.json',
    triggerScenes: ['GameViewport', 'DungeonViewport', 'LocalDuelView'],
    fallbackChain: 'DELIVERED_ACTION_EXT_JOBS -> baseline poses with procedural motion',
  },
  {
    category: 'field_sheet',
    canonicalPathPattern: 'public/art/world/fields/<id>.webp',
    pixelDimensions: '1024x128, 768x192, 432x288, 512x128, 576x576, 576x288 or 864x288',
    gridAndAnchor: '4x1, 3x2, 4x4, 4x2 or 6x2. Individual anchors and field mappings in data/art/field-sheets.json',
    triggerScenes: ['GameViewport', 'DungeonViewport'],
    fallbackChain: 'DELIVERED_FIELD_SHEETS -> procedural field geometry',
  },
  {
    category: 'transform_sheet',
    canonicalPathPattern: 'public/art/world/transforms/<id>[-coat].webp or fields/<id>_mount.webp',
    pixelDimensions: '768x408, 1024x552 or 896x160',
    gridAndAnchor: 'Actor, rider and mount sockets in data/art/transform-sheets.json and data/art/voyage-forms.json',
    triggerScenes: ['GameViewport', 'DungeonViewport'],
    fallbackChain: 'DELIVERED_TRANSFORM_SHEETS -> base actor and procedural mantle',
  },
  {
    category: 'animated_apparition',
    canonicalPathPattern: 'public/art/world/apparitions-anim/<skillId>.webp or apparitions/voy_<job>_y.webp',
    pixelDimensions: '1280x320 or 320x320',
    gridAndAnchor: '4x1 @ 320x320, (0.50,0.56), or a single Voyage image, data/art/animated-apparitions.json',
    triggerScenes: ['GameViewport', 'DungeonViewport'],
    fallbackChain: 'DELIVERED_ANIMATED_APPARITIONS / DELIVERED_VOYAGE_APPARITIONS -> static fallback illustration',
  },
]);

export function resolveJobActorUrl(job: ArtJob): string {
  const override = JOB_REDRAW_OVERRIDES[job];
  return artURL(override?.actorDir ?? 'actors', job);
}

export function resolveJobCoatUrl(job: ArtJob): string {
  if(job==='slayer_novice')return artURL('actors','travel-coat');
  const override = JOB_REDRAW_OVERRIDES[job];
  return artURL(override?.coatDir ?? 'coats', job);
}

export function resolveJobStanceUrl(job: ArtJob): string {
  const override = JOB_REDRAW_OVERRIDES[job];
  return artURL(override?.stanceDir ?? 'stances', job);
}

export function resolveJobPortraitUrl(job: ArtJob | string): string {
  const override = JOB_REDRAW_OVERRIDES[job as ArtJob];
  return artURL(override?.portraitDir ?? 'portraits', job);
}

export function resolveJobLocomotionUrls(job: ArtJob): { body: string; coat: string } {
  const override = JOB_REDRAW_OVERRIDES[job];
  const dir = override?.locomotionDir ?? 'locomotion';
  return {
    body: artURL(dir, job),
    coat: artURL(override?.locomotionCoatDir ?? dir, `${job}-coat`),
  };
}

export function resolveJobGrips(
  job: ArtJob,
  fallbackRegular: readonly (readonly number[])[] | undefined,
  fallbackSpecial: readonly (readonly number[])[] | undefined,
): {
  regular: readonly (readonly number[])[] | undefined;
  special: readonly (readonly number[])[] | undefined;
} {
  const override = JOB_REDRAW_OVERRIDES[job];
  return {
    regular: override?.customRegularGrips ?? fallbackRegular,
    special: override?.customSpecialGrips ?? fallbackSpecial,
  };
}

export function resolveResidentPortraitArt(residentId: string): {
  url: string;
  fallbackUrl: string;
  dedicated: boolean;
  expectedPath: string;
} {
  const aliasId = resolveResidentPortraitId(residentId);
  const fallbackUrl = artURL('people', aliasId);
  const dedicated = DEDICATED_RESIDENT_PORTRAITS.has(residentId);
  return {
    url: dedicated ? artURL('people', residentId) : fallbackUrl,
    fallbackUrl,
    dedicated,
    expectedPath: `public/art/world/people/${residentId}.webp`,
  };
}

export function resolveBladeMasterPortraitArt(id: BladeMasterId): {
  url: string;
  fallbackUrl: string;
  dedicated: boolean;
  expectedPath: string;
} {
  const fallbackUrl = id === 'siran' ? artURL('people', 'gsd') : resolveJobPortraitUrl('weapon_master');
  const dedicated = DEDICATED_BLADE_MASTER_PORTRAITS.has(id);
  return {
    url: dedicated ? artURL('people', `blademaster_${id}`) : fallbackUrl,
    fallbackUrl,
    dedicated,
    expectedPath: `public/art/world/people/blademaster_${id}.webp`,
  };
}

export interface AwakeningCeremonyArtBundle {
  readonly portraitUrl: string;
  readonly actorUrl: string;
  readonly heroBannerUrl: string;
  readonly heroBannerKind: 'dedicated_splash' | 'apparition' | 'awakening_sheet' | 'stance';
  readonly tierCards: readonly {
    readonly tier: 1 | 2 | 3;
    readonly slot: 'R' | 'T' | 'Y';
    readonly imageUrl: string;
    readonly kind: 'dedicated_splash' | 'apparition' | 'awakening_sheet' | 'stance';
  }[];
}

function pickSkillBanner(
  jobId: PlayableJobId,
  tier: 1 | 2 | 3,
  skillId?: string,
): { imageUrl: string; kind: 'dedicated_splash' | 'apparition' | 'awakening_sheet' | 'stance' } {
  const splash = awakeningSplashUrl(jobId, tier);
  if (splash) return { imageUrl: splash, kind: 'dedicated_splash' };
  const app = skillId ? sceneBySkill.get(skillId) : undefined;
  if (app) {
    return { imageUrl: artURL('apparitions', app.id), kind: 'apparition' };
  }
  if (CUSTOM_AWAKENING_SHEET_JOBS.has(jobId)) {
    return { imageUrl: artURL('awakenings', jobId), kind: 'awakening_sheet' };
  }
  return { imageUrl: resolveJobStanceUrl(jobId), kind: 'stance' };
}

/**
 * Resolve verified, zero-404 visual assets for 3-tier Awakening Ceremony staging & retrospective cards.
 */
export function resolveAwakeningCeremonyArt(
  jobId: PlayableJobId,
  tier: 1 | 2 | 3,
  skillIds: { readonly t1?: string; readonly t2?: string; readonly t3?: string } = {},
): AwakeningCeremonyArtBundle {
  const c1 = pickSkillBanner(jobId, 1, skillIds.t1);
  const c2 = pickSkillBanner(jobId, 2, skillIds.t2);
  const c3 = pickSkillBanner(jobId, 3, skillIds.t3);
  const active = tier === 1 ? c1 : tier === 2 ? c2 : c3;
  return {
    portraitUrl: resolveJobPortraitUrl(jobId),
    actorUrl: resolveJobActorUrl(jobId),
    heroBannerUrl: active.imageUrl,
    heroBannerKind: active.kind,
    tierCards: [
      { tier: 1, slot: 'R', ...c1 },
      { tier: 2, slot: 'T', ...c2 },
      { tier: 3, slot: 'Y', ...c3 },
    ],
  };
}
