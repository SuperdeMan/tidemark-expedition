import type { StatusType } from '@core/types';
import { Texture } from 'pixi.js';

export const PALETTE_LUT_SIZE = 16;

export type PalettePresetId =
  | 'normal'
  | 'elite_gold'
  | 'champion_crimson'
  | 'status_freeze'
  | 'status_poison'
  | 'status_burn'
  | 'status_petrify'
  | 'status_curse';

export interface PaletteLutSpec {
  readonly id: PalettePresetId;
  readonly label: string;
  readonly sampling: 'nearest';
  readonly preservesAlpha: true;
  /** Exact 16-entry RGBA palette (`[r, g, b, a]` in 0..255) for indices 0..15. */
  readonly entries: readonly (readonly [number, number, number, number])[];
  /** Graceful fallback tint + outline badge when shader/LUT compilation or GPU context fails. */
  readonly fallbackTint: number;
  readonly fallbackOutline: number;
}

function buildRamp(
  dark: readonly [number, number, number],
  mid: readonly [number, number, number],
  bright: readonly [number, number, number],
): readonly (readonly [number, number, number, number])[] {
  const out: Array<readonly [number, number, number, number]> = [[0, 0, 0, 0]]; // Index 0 = transparent key
  for (let i = 1; i < PALETTE_LUT_SIZE; i++) {
    const t = (i - 1) / (PALETTE_LUT_SIZE - 2);
    const a = t <= 0.5 ? dark : mid;
    const b = t <= 0.5 ? mid : bright;
    const u = t <= 0.5 ? t * 2 : (t - 0.5) * 2;
    out.push([
      Math.round(a[0] + (b[0] - a[0]) * u),
      Math.round(a[1] + (b[1] - a[1]) * u),
      Math.round(a[2] + (b[2] - a[2]) * u),
      255,
    ]);
  }
  return Object.freeze(out);
}

export const PALETTE_LUT_PRESETS: Readonly<Record<PalettePresetId, PaletteLutSpec>> = Object.freeze({
  normal: {
    id: 'normal',
    label: '常规',
    sampling: 'nearest',
    preservesAlpha: true,
    entries: buildRamp([28, 24, 34], [128, 122, 134], [244, 240, 248]),
    fallbackTint: 0xffffff,
    fallbackOutline: 0x000000,
  },
  elite_gold: {
    id: 'elite_gold',
    label: '精英金',
    sampling: 'nearest',
    preservesAlpha: true,
    entries: buildRamp([48, 30, 12], [208, 148, 42], [255, 236, 152]),
    fallbackTint: 0xffe08a,
    fallbackOutline: 0xffb833,
  },
  champion_crimson: {
    id: 'champion_crimson',
    label: '霸体绯红',
    sampling: 'nearest',
    preservesAlpha: true,
    entries: buildRamp([52, 12, 18], [205, 56, 62], [255, 168, 142]),
    fallbackTint: 0xff8d85,
    fallbackOutline: 0xff3b3b,
  },
  status_freeze: {
    id: 'status_freeze',
    label: '冰冻',
    sampling: 'nearest',
    preservesAlpha: true,
    entries: buildRamp([18, 46, 86], [96, 196, 248], [228, 250, 255]),
    fallbackTint: 0x9ce6ff,
    fallbackOutline: 0x4cc4ff,
  },
  status_poison: {
    id: 'status_poison',
    label: '中毒',
    sampling: 'nearest',
    preservesAlpha: true,
    entries: buildRamp([24, 48, 20], [116, 196, 68], [214, 255, 146]),
    fallbackTint: 0xb6ff88,
    fallbackOutline: 0x72db3b,
  },
  status_burn: {
    id: 'status_burn',
    label: '灼烧',
    sampling: 'nearest',
    preservesAlpha: true,
    entries: buildRamp([64, 18, 8], [238, 102, 28], [255, 224, 120]),
    fallbackTint: 0xffaa66,
    fallbackOutline: 0xff5a1f,
  },
  status_petrify: {
    id: 'status_petrify',
    label: '石化',
    sampling: 'nearest',
    preservesAlpha: true,
    entries: buildRamp([38, 38, 42], [116, 118, 124], [186, 188, 194]),
    fallbackTint: 0xb2b5bd,
    fallbackOutline: 0x7a7e8a,
  },
  status_curse: {
    id: 'status_curse',
    label: '诅咒',
    sampling: 'nearest',
    preservesAlpha: true,
    entries: buildRamp([36, 14, 58], [134, 62, 196], [218, 162, 255]),
    fallbackTint: 0xc996ff,
    fallbackOutline: 0x9945ff,
  },
});

/** Map quantized 0..15 palette index directly to RGBA without lossy RGB exact-equality traps. */
export function sampleIndexedPalette(
  presetId: PalettePresetId,
  index0to15: number,
  sourceAlpha = 255,
): readonly [number, number, number, number] {
  const lut = PALETTE_LUT_PRESETS[presetId] ?? PALETTE_LUT_PRESETS.normal;
  const idx = Math.max(0, Math.min(PALETTE_LUT_SIZE - 1, Math.round(index0to15)));
  const [r, g, b, a] = lut.entries[idx]!;
  return [r, g, b, Math.round((a * Math.max(0, Math.min(255, sourceAlpha))) / 255)];
}

/**
 * R15: Pure 16-color indexed RGBA pixel buffer remapper using PALETTE_LUT_PRESETS.
 * Never mutates the input buffer; maps each opaque pixel's luminance into LUT index 1..15 while preserving alpha.
 */
export function remapRgbaBufferWithPaletteLut(
  sourceRgba: Uint8ClampedArray,
  presetId: PalettePresetId,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sourceRgba.length);
  if (presetId === 'normal') {
    out.set(sourceRgba);
    return out;
  }
  for (let i = 0; i < sourceRgba.length; i += 4) {
    const a = sourceRgba[i + 3]!;
    if (a === 0) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
      continue;
    }
    const r = sourceRgba[i]!;
    const g = sourceRgba[i + 1]!;
    const b = sourceRgba[i + 2]!;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const idx = Math.max(1, Math.min(PALETTE_LUT_SIZE - 1, 1 + Math.round((luma / 255) * (PALETTE_LUT_SIZE - 2))));
    const [lr, lg, lb, la] = sampleIndexedPalette(presetId, idx, a);
    // 78% indexed 16-color LUT replacement + 22% original micro-detail preserves pixel readability
    out[i] = Math.round(lr * 0.78 + r * 0.22);
    out[i + 1] = Math.round(lg * 0.78 + g * 0.22);
    out[i + 2] = Math.round(lb * 0.78 + b * 0.22);
    out[i + 3] = la;
  }
  return out;
}

const lutTextureCache = new WeakMap<Texture, Map<PalettePresetId, Texture>>();

/**
 * R15: Produce or fetch a cached 16-color indexed-LUT remapped Pixi Texture for a single enemy frame.
 * - Strictly NEVER mutates `sourceTex` (other instances sharing the base atlas stay completely isolated!).
 * - Returns `null` when canvas/document is unavailable so callers cleanly degrade to `fallback_tint`.
 */
export function remapTextureWithPaletteLut(
  sourceTex: Texture,
  presetId: PalettePresetId,
): Texture | null {
  if (presetId === 'normal' || typeof document === 'undefined') return null;
  let perPreset = lutTextureCache.get(sourceTex);
  const cached = perPreset?.get(presetId);
  if (cached) return cached;

  try {
    const resource = sourceTex.source?.resource as CanvasImageSource | undefined;
    if (!resource) return null;
    const frame = sourceTex.frame;
    const fw = Math.max(1, Math.round(frame.width));
    const fh = Math.max(1, Math.round(frame.height));
    const canvas = document.createElement('canvas');
    canvas.width = fw;
    canvas.height = fh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, fw, fh);
    ctx.drawImage(resource, Math.round(frame.x), Math.round(frame.y), fw, fh, 0, 0, fw, fh);
    const imgData = ctx.getImageData(0, 0, fw, fh);
    const remapped = remapRgbaBufferWithPaletteLut(imgData.data, presetId);
    imgData.data.set(remapped);
    ctx.putImageData(imgData, 0, 0);
    const nextTex = Texture.from(canvas);
    nextTex.source.scaleMode = 'nearest';
    if (!perPreset) {
      perPreset = new Map();
      lutTextureCache.set(sourceTex, perPreset);
    }
    perPreset.set(presetId, nextTex);
    return nextTex;
  } catch {
    return null;
  }
}

/**
 * Resolve per-instance palette preset (NEVER mutates shared base textures!).
 * Automatically falls back to original texture + outline badge when shaders are disabled or GPU fails.
 */
export function resolveEnemyPaletteState(params: {
  tier: string;
  hasAffixes: boolean;
  activeStatuses: readonly StatusType[];
  shaderSupported: boolean;
  simplifiedEffects: boolean;
}): {
  presetId: PalettePresetId;
  mode: 'indexed_lut' | 'fallback_tint';
  tint: number;
  outlineColor: number;
  mutatesSharedTexture: false;
} {
  let presetId: PalettePresetId = 'normal';
  if (params.activeStatuses.includes('freeze')) presetId = 'status_freeze';
  else if (params.activeStatuses.includes('petrify')) presetId = 'status_petrify';
  else if (params.activeStatuses.includes('burn')) presetId = 'status_burn';
  else if (params.activeStatuses.includes('poison')) presetId = 'status_poison';
  else if (params.activeStatuses.includes('curse')) presetId = 'status_curse';
  else if (params.hasAffixes) presetId = 'champion_crimson';
  else if (params.tier === 'elite' || params.tier === 'boss') presetId = 'elite_gold';

  const spec = PALETTE_LUT_PRESETS[presetId];
  const useLut = params.shaderSupported && !params.simplifiedEffects && presetId !== 'normal';
  return {
    presetId,
    mode: useLut ? 'indexed_lut' : 'fallback_tint',
    tint: spec.fallbackTint,
    outlineColor: spec.fallbackOutline,
    mutatesSharedTexture: false,
  };
}
