import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BGM_CANDIDATE_IDS,
  bgmTrackUrl,
  dbToLinearGain,
  loadBgmManifest,
  parseBgmManifest,
  resolveBgmLoopSeconds,
} from '@core/index';
// @ts-expect-error untyped ESM release asset helper
import { loadBgmManifest as loadReleaseBgmManifest, releaseAssets } from '../scripts/release/assets.mjs';

describe('1B.1-01 · offline BGM manifest contract and release asset gates', () => {
  it('validates the shipped bgm.json manifest and matches real files on disk', () => {
    const manifest = loadBgmManifest();
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.tracks.map((t) => t.id).sort()).toEqual([...BGM_CANDIDATE_IDS].sort());

    const totalBytes = manifest.tracks.reduce((sum, t) => sum + t.bytes, 0);
    expect(totalBytes).toBeLessThan(8 * 1024 * 1024);

    const releaseManifest = loadReleaseBgmManifest();
    expect(releaseManifest.tracks.length).toBe(6);

    const shipped = new Set(releaseAssets());
    for (const track of manifest.tracks) {
      expect(BGM_CANDIDATE_IDS).toContain(track.id);
      expect(track.file).toBe(`audio/bgm/${track.id}.ogg`);
      expect(bgmTrackUrl(track)).toBe(`/audio/bgm/${track.id}.ogg`);
      expect(shipped.has(track.file)).toBe(true);
      expect(fs.statSync(path.join('public', track.file)).size).toBe(track.bytes);
      expect(track.sampleRate).toBe(48000);
      expect(track.channels).toBe(2);
    }
  });

  it('converts source 48kHz loop frames to device-independent seconds and clamps safely across 44.1kHz / 48kHz devices', () => {
    const track = { sampleRate: 48000, loopStartFrame: 384000, loopEndFrame: 768000 };
    // Exact 48kHz decode (16.0s)
    const w48 = resolveBgmLoopSeconds(track, 16.0);
    expect(w48).toEqual({ loopStartSec: 8, loopEndSec: 16, canLoop: true });
    // Slight resampler truncation on 44.1kHz device (e.g. 15.99997s) clamps loopEndSec inside buffer duration
    const w44 = resolveBgmLoopSeconds(track, 15.999);
    expect(w44.loopStartSec).toBe(8);
    expect(w44.loopEndSec).toBeCloseTo(15.999, 6);
    expect(w44.canLoop).toBe(true);
    expect(dbToLinearGain(0)).toBeCloseTo(1, 6);
    expect(dbToLinearGain(-6)).toBeCloseTo(0.501187, 4);
  });

  it('rejects duplicate IDs, missing registered files, out-of-bounds paths, unregistered Ogg, and stray masters', () => {
    const baseManifest = loadBgmManifest();
    const town = baseManifest.tracks.find((t) => t.id === 'town')!;

    // Duplicate ID rejected by Zod schema
    expect(() =>
      parseBgmManifest({ schemaVersion: 1, tracks: [town, town] })
    ).toThrow(/Duplicate BGM track id/);

    // Out-of-bounds path rejected
    expect(() =>
      parseBgmManifest({
        schemaVersion: 1,
        tracks: [{ ...town, file: 'audio/bgm/../town.ogg' }],
      })
    ).toThrow();

    // Missing registered file rejected by release asset gate
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tidemark-1b-assets-'));
    try {
      const pubDir = path.join(tmp, 'public');
      const bgmDir = path.join(pubDir, 'audio', 'bgm');
      fs.mkdirSync(bgmDir, { recursive: true });
      const manifestFile = path.join(tmp, 'bgm.json');
      fs.writeFileSync(manifestFile, JSON.stringify({ schemaVersion: 1, tracks: [town] }));

      // Missing town.ogg -> must throw
      expect(() => releaseAssets(manifestFile, pubDir)).toThrow(/Missing registered BGM file/);

      // Copy valid town.ogg -> passes
      fs.copyFileSync(path.join('public', town.file), path.join(pubDir, town.file));
      expect(releaseAssets(manifestFile, pubDir)).toEqual(['audio/bgm/town.ogg']);

      // Unregistered .ogg in public/audio/bgm -> must throw
      const strayOgg = path.join(bgmDir, 'field.ogg');
      fs.copyFileSync(path.join('public', town.file), strayOgg);
      expect(() => releaseAssets(manifestFile, pubDir)).toThrow(/Unregistered BGM audio file/);
      fs.unlinkSync(strayOgg);

      // Stray master .wav in public/audio/bgm -> must throw
      const strayWav = path.join(bgmDir, 'town.wav');
      fs.writeFileSync(strayWav, 'RIFF');
      expect(() => releaseAssets(manifestFile, pubDir)).toThrow(/Unexpected asset/);
      fs.unlinkSync(strayWav);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
