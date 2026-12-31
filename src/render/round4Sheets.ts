import transforms from '@data/art/transform-sheets.json';
import identities from '@data/art/voyage-forms.json';
import throws from '@data/art/grappler-throws.json';
import stage from '@data/art/animated-apparitions.json';

type XY = readonly [number, number];

export interface Round4Pose {
  readonly index: number;
  readonly action: string;
  readonly foot: XY;
  readonly bounds: readonly [number, number, number, number];
  readonly grip?: XY;
  readonly offHand?: XY;
  readonly weaponAngle?: number;
  readonly weaponVisible: boolean;
  readonly coat: boolean;
}

export interface Round4SheetSpec {
  readonly sheet: string;
  readonly cols: number;
  readonly rows: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly frameCount: number;
  readonly framePeriodTicks?: number;
  readonly coatSheet?: string;
  readonly anchor?: XY;
  readonly foot?: XY;
  readonly saddleAnchor?: XY;
  readonly blendMode?: 'add' | 'normal';
  readonly frames?: readonly Round4Pose[];
}

export const DELIVERED_TRANSFORM_SHEETS: ReadonlySet<string> = new Set([
  'bm_teana', 'avenger_demon', 'ek_unicorn_mount', ...Object.keys(identities.entries),
]);
export const DELIVERED_GRAPPLER_THROW_EXT = true;
export const DELIVERED_ANIMATED_APPARITIONS: ReadonlySet<string> = new Set([
  'wm_true_awakening', 'bsk_true_awakening', 'asura_true_awakening', 'dk_y', 'kun_y', 'rog_y',
]);
export const DELIVERED_VOYAGE_APPARITIONS: ReadonlySet<string> = new Set([
  'voy_red_ferry_y', 'voy_ink_walker_y', 'voy_glass_warden_y', 'voy_dusk_scepter_y',
  'voy_shell_saint_y', 'voy_blue_runner_y', 'voy_letter_runner_y', 'voy_rose_turn_y',
]);

// Only stage art uses the lower-case filename. Saved skill IDs keep their original upper-case Y.
export function apparitionSheetId(id: string): string {
  return id.startsWith('voy_') && id.endsWith('_Y') ? id.slice(0,-1)+'y' : id;
}

const formSpecs = {...transforms.entries,...identities.entries} as unknown as Readonly<Record<string, Round4SheetSpec>>;
const throwSpecs = throws.entries as unknown as Readonly<Record<string, Round4SheetSpec>>;
const animated = stage.animated as unknown as Readonly<Record<string, Round4SheetSpec>>;
const voyages = stage.voyageTier1 as unknown as Readonly<Record<string, Round4SheetSpec>>;

export function getTransformSheetSpec(id: string) {
  return DELIVERED_TRANSFORM_SHEETS.has(id) ? formSpecs[id] : undefined;
}

export function getRound4SheetSpec(id: string): Round4SheetSpec | undefined {
  if (id === 'grappler_throws') return DELIVERED_GRAPPLER_THROW_EXT ? throwSpecs[id] : undefined;
  if (DELIVERED_TRANSFORM_SHEETS.has(id)) return getTransformSheetSpec(id);
  const key = apparitionSheetId(id);
  if (DELIVERED_ANIMATED_APPARITIONS.has(key)) return animated[key];
  if (DELIVERED_VOYAGE_APPARITIONS.has(key)) return voyages[key];
  return undefined;
}

export function resolveTransformSheetUrls(id: string, simplifiedEffects = false) {
  const spec = !simplifiedEffects && getTransformSheetSpec(id);
  if (!spec) return undefined;
  return {body:'/'+spec.sheet, coat:spec.coatSheet ? '/'+spec.coatSheet : undefined};
}

export function resolveAnimatedApparitionUrl(skillId: string, simplifiedEffects = false) {
  if (simplifiedEffects) return undefined;
  const key = apparitionSheetId(skillId);
  if (!DELIVERED_ANIMATED_APPARITIONS.has(key) && !DELIVERED_VOYAGE_APPARITIONS.has(key)) return undefined;
  const spec = getRound4SheetSpec(key);
  return spec && '/'+spec.sheet;
}
