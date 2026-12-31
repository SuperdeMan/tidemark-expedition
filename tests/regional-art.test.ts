import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BLADE_MASTER_ROSTER, REGIONAL_TOWN_RESIDENTS } from '@core/index';
import { avatarWingFrame, AVATAR_WING_SPEC } from '@render/appearanceLayer';
import { resolveBladeMasterPortraitArt, resolveResidentPortraitArt } from '@render/artRegistry';

function checkWebp(url: string, width: number, height: number) {
  const bytes = readFileSync(join(process.cwd(), 'public', url));
  expect(bytes.toString('ascii', 8, 16), url).toBe('WEBPVP8L');
  const size = bytes.readUInt32LE(21);
  expect([1 + (size & 0x3fff), 1 + ((size >>> 14) & 0x3fff)], url).toEqual([width, height]);
  expect((size >>> 28) & 1, url).toBe(1);
  return createHash('sha256').update(bytes).digest('hex');
}

it('ships distinct town sprites and sparring portraits, with separate files for both Siran views', () => {
  const images = new Set<string>();
  for (const npc of REGIONAL_TOWN_RESIDENTS) {
    const art = resolveResidentPortraitArt(npc.id);
    expect(art.url).toBe('/art/world/people/' + npc.id + '.webp');
    expect(art.url).not.toBe(art.fallbackUrl);
    images.add(checkWebp(art.url, 256, 320));
  }
  for (const master of BLADE_MASTER_ROSTER) {
    const art = resolveBladeMasterPortraitArt(master.id);
    expect(art.url).toBe('/art/world/people/blademaster_' + master.id + '.webp');
    expect(art.url).not.toBe(art.fallbackUrl);
    images.add(checkWebp(art.url, 256, 256));
  }
  expect(images.size).toBe(10);
});

it('keeps the packed wing sheet, shared animation clock and pin in agreement', () => {
  const {grid: [cols, rows], cellWidth, cellHeight, backAnchor} = AVATAR_WING_SPEC;
  checkWebp('/art/world/objects/avatar-wings.webp', cellWidth * cols, cellHeight * rows);
  expect(backAnchor).toEqual([64, 74]);
  expect([0, 7, 8, 16, 24, 31, 32].map(avatarWingFrame)).toEqual([0, 0, 1, 2, 3, 3, 0]);
});
