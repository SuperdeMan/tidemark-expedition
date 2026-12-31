import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { JOB_LABELS_CN, loadValidatedGameData, type ClassId, type PlayableJobId } from '@core/index';
import { getValidatedLocomotionSheet, resolveLocomotionFrame, type LocomotionSampleInput } from '@render/locomotionAtlas';
import { resolveAwakeningAsset } from '@render/awakeningPresentation';
import { awakeningSplashUrl, resolveAwakeningCeremonyArt, resolveJobPortraitUrl } from '@render/artRegistry';

function webp(url: string, width: number, height: number) {
  const bytes = readFileSync(path.join(process.cwd(), 'public', url));
  const head = bytes.subarray(0, 25);
  expect(head.toString('ascii', 8, 16), url).toBe('WEBPVP8L');
  const packed = head.readUInt32LE(21);
  expect([1 + (packed & 16383), 1 + ((packed >>> 14) & 16383)], url).toEqual([width, height]);
  expect((packed >>> 28) & 1, url).toBe(1);
  return bytes;
}

describe('Playable roster artwork', () => {
  it('loads individual portraits and mirrored walk, run, air and get-up sockets for every selection', () => {
    const all = Object.keys(JOB_LABELS_CN) as PlayableJobId[];
    expect(all).toHaveLength(72);
    const urls = new Set<string>();
    for (const id of all) {
      const result = getValidatedLocomotionSheet(id);
      expect(result.fallbackReason, id).toBeNull();
      const entry = result.sheet!;
      expect(entry.job).toBe(id);
      webp(entry.sheet, 768, 680);
      webp(entry.coatSheet, 768, 680);
      webp(resolveJobPortraitUrl(id), 256, 256);
      urls.add(entry.sheet);
      const sample: LocomotionSampleInput = {
        state:'walk', distanceTravelledPx:0, facing:1, vz:0, z:0, downedTicks:0, downDurationTicks:34,
        quickReboundTicks:0, hitstopFrozen:false,
      };
      for (const frame of entry.frames) {
        const i = frame.index;
        const input = i < 6 ? {...sample, distanceTravelledPx:i*28}
          : i < 12 ? {...sample, state:'dash' as const, distanceTravelledPx:(i-6)*36}
          : i < 16 ? {...sample, state:'jump' as const, z:i===14?60:10, vz:i===12?200:i===13?80:-10}
          : {...sample, state:'quick_rebound' as const, quickReboundTicks:(i-16)*4};
        const mirrored = resolveLocomotionFrame(id,{...input, facing:-1},true);
        expect(mirrored.frameIndex, id).toBe(i);
        expect(mirrored.gripWorldOffset).toEqual({x:-frame.grip[0], y:frame.grip[1]});
        if (id === 'elven_knight' || id === 'rogue') expect(frame.offHand, id).toBeDefined();
        if (frame.offHand) {
          expect(mirrored.offHandWorldOffset).toEqual({x:-frame.offHand[0], y:frame.offHand[1]});
        }
      }
    }
    expect(urls.size).toBe(72);
  });

  it('keeps battle art and town banners consistent across all tier slots without losing authored skill data', () => {
    const data=loadValidatedGameData();
    const unique = new Set<string>();
    const digests = new Set<string>();
    for (const id of Object.keys(data.classPacks) as ClassId[]) {
      const symbols = data.classPacks[id].skills;
      const skills = {
        t1:symbols.find(s=>s.slotKey==='R')!.id,
        t2:symbols.find(s=>s.slotKey==='T')!.id,
        t3:symbols.find(s=>s.slotKey==='Y')!.id,
      };
      const expected = ['', '_t2', '_t3'].map(suffix => '/art/world/awakening/' + id + suffix + '.webp');
      for(const tier of [1,2,3] as const) {
        const slot = (['R','T','Y'] as const)[tier-1];
        const skill=data.classPacks[id].skills.find(s=>s.slotKey===slot)!;
        const image=resolveAwakeningAsset(id,skill)!;
        const town=resolveAwakeningCeremonyArt(id,tier,skills);
        expect(image.imageUrl).toBe(expected[tier-1]);
        expect(town.heroBannerUrl).toBe(image.imageUrl);
        expect(town.tierCards.map(card => card.imageUrl), id).toEqual(expected);
        expect(image.apparitionSceneId || image.dedicatedForm).toBeTruthy();
        const bytes = webp(image.imageUrl,640,360);
        digests.add(createHash('sha256').update(bytes).digest('hex'));
        unique.add(image.imageUrl);
      }
    }
    expect(unique.size).toBe(213);
    expect(digests.size).toBe(213);
    expect(awakeningSplashUrl('slayer_novice', 1)).toBeUndefined();
    expect(awakeningSplashUrl('weapon_master', 4)).toBeUndefined();
  });
});
