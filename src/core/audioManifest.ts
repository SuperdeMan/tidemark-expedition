import { z } from 'zod';
import rawBgmManifest from '@data/audio/bgm.json';

export const BGM_CANDIDATE_IDS = [
  'town',
  'field',
  'boss',
  'clear',
  'abyss',
  'anton',
] as const;

export type BgmSceneId = (typeof BGM_CANDIDATE_IDS)[number];

const BgmSceneIdSchema = z.enum(BGM_CANDIDATE_IDS);

export const BgmTrackSchema = z
  .object({
    id: BgmSceneIdSchema,
    file: z.string().regex(/^audio\/bgm\/[a-z0-9_-]+\.ogg$/),
    title: z.string().min(1),
    bpm: z.number().finite().positive(),
    bars: z.number().int().positive(),
    sampleRate: z.number().int().positive(),
    channels: z.number().int().min(1).max(2),
    loopStartFrame: z.number().int().nonnegative(),
    loopEndFrame: z.number().int().positive(),
    trimDb: z.number().finite().min(-24).max(6),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    bytes: z.number().int().positive(),
    source: z.string().min(1),
    author: z.string().min(1),
    codec: z.string().min(1),
  })
  .superRefine((track, ctx) => {
    const expectedPath = `audio/bgm/${track.id}.ogg`;
    if (track.file !== expectedPath) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['file'],
        message: `Track ${track.id} must use canonical path ${expectedPath}, got ${track.file}`,
      });
    }
    if (track.loopEndFrame <= track.loopStartFrame) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['loopEndFrame'],
        message: `Track ${track.id} loopEndFrame (${track.loopEndFrame}) must exceed loopStartFrame (${track.loopStartFrame})`,
      });
    }
  });

export const BgmManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    tracks: z.array(BgmTrackSchema).min(1),
  })
  .superRefine((manifest, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < manifest.tracks.length; i++) {
      const id = manifest.tracks[i].id;
      if (seen.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tracks', i, 'id'],
          message: `Duplicate BGM track id: ${id}`,
        });
      }
      seen.add(id);
    }
  });

export type BgmTrackEntry = z.infer<typeof BgmTrackSchema>;
export type BgmManifest = z.infer<typeof BgmManifestSchema>;

let cachedManifest: BgmManifest | null = null;

export function parseBgmManifest(raw: unknown): BgmManifest {
  return BgmManifestSchema.parse(raw);
}

export function loadBgmManifest(): BgmManifest {
  if (!cachedManifest) {
    cachedManifest = parseBgmManifest(rawBgmManifest);
  }
  return cachedManifest;
}

export function bgmTrackUrl(track: Pick<BgmTrackEntry, 'file'>): string {
  return track.file.startsWith('/') ? track.file : `/${track.file}`;
}

export function dbToLinearGain(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, Math.max(-48, Math.min(12, db)) / 20);
}

/**
 * Convert source 48kHz frame coordinates to device-independent seconds and clamp
 * cleanly inside the decoded AudioBuffer duration (safe on 44.1kHz, 48kHz, 96kHz devices).
 */
export function resolveBgmLoopSeconds(
  track: Pick<BgmTrackEntry, 'sampleRate' | 'loopStartFrame' | 'loopEndFrame'>,
  decodedDurationSec: number
): { loopStartSec: number; loopEndSec: number; canLoop: boolean } {
  const safeDuration = Number.isFinite(decodedDurationSec) && decodedDurationSec > 0 ? decodedDurationSec : 0;
  if (safeDuration <= 0 || track.sampleRate <= 0) {
    return { loopStartSec: 0, loopEndSec: 0, canLoop: false };
  }
  const rawStart = track.loopStartFrame / track.sampleRate;
  const rawEnd = track.loopEndFrame / track.sampleRate;
  const loopEndSec = Math.min(safeDuration, rawEnd);
  const loopStartSec = Math.max(0, Math.min(rawStart, Math.max(0, loopEndSec - 0.01)));
  return {
    loopStartSec,
    loopEndSec,
    canLoop: loopEndSec - loopStartSec > 0.02,
  };
}
