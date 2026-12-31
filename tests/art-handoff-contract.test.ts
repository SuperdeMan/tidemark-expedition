import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import statuses from '@data/art/status-overlays.json';
import vfx from '@data/art/vfx-sheets.json';
import original from '@data/art/action-ext-sockets.json';
import identities from '@data/art/identity-sockets.json';
import fields from '@data/art/field-sheets.json';
import { artURL } from '@render/worldLooks';
import {
  ART_RUNTIME_MANIFEST, DELIVERED_ACTION_EXT_JOBS, DELIVERED_FIELD_SHEETS,
  DELIVERED_STATUS_OVERLAYS, DELIVERED_VFX_SHEETS, loadOptionalSheet,
  resolveActionExtUrls, resolveFieldSheetUrl, resolveStatusOverlayUrl, resolveVfxSheetUrl,
  resolveJobActorUrl, resolveJobStanceUrl, resolveJobCoatUrl, resolveJobLocomotionUrls,
} from '@render/artRegistry';

type Grid = { cols: number; rows: number; cellWidth: number; cellHeight: number };
const actions=identities.actions;
const bytes = (path: string) => readFileSync('public/' + path);
const actionsInOrder = [
  'backstep_takeoff', 'backstep_air', 'backstep_cut_windup', 'backstep_cut_strike',
  'air_z_startup', 'air_z_impact', 'dash_atk_startup', 'dash_atk_active',
  'dash_atk_follow', 'dash_atk_recover', 'guard_hold', 'parry_deflect',
  'charge_hold', 'channel_move', 'rekka_turn_slash', 'downed_otg_bounce',
];

function check(path: string, grid: Grid) {
  const data = bytes(path);
  expect(data.toString('ascii', 8, 16), path).toBe('WEBPVP8L');
  const size = data.readUInt32LE(21);
  expect([1 + (size & 16383), 1 + ((size >>> 14) & 16383), (size >>> 28) & 1], path)
    .toEqual([grid.cols * grid.cellWidth, grid.rows * grid.cellHeight, 1]);
}

it('resolves only delivered atlases and checks both sides of every registry/manifest pair', () => {
  expect(ART_RUNTIME_MANIFEST.map(x => x.category).sort()).toEqual([
    'action_ext', 'animated_apparition', 'avatar_wings', 'awakening_splash', 'blade_master_portrait', 'field_sheet',
    'job_redraw_pack', 'regional_resident_portrait', 'status_overlay', 'transform_sheet', 'vfx_sheet',
  ]);
  const status = { ...statuses.overlays, status_badges: statuses.badges };
  expect([...DELIVERED_STATUS_OVERLAYS].sort()).toEqual(Object.keys(status).sort());
  expect([...DELIVERED_VFX_SHEETS].sort()).toEqual(Object.keys(vfx.entries).sort());
  expect([...DELIVERED_ACTION_EXT_JOBS].sort()).toEqual(Object.keys(actions.sheets).sort());
  expect([...DELIVERED_ACTION_EXT_JOBS].sort()).toEqual(Object.keys(original.sheets).sort());
  expect([...DELIVERED_FIELD_SHEETS].sort()).toEqual(Object.keys(fields.entries).sort());
  expect(DELIVERED_FIELD_SHEETS.size).toBe(11);
  expect(DELIVERED_STATUS_OVERLAYS.size).toBe(15);
  expect(DELIVERED_VFX_SHEETS.size).toBe(33);
  expect(DELIVERED_ACTION_EXT_JOBS.size).toBe(29);
  const additions: Record<string, number[]> = {
    asura_dark_eye: [4,1,128,128,5],
    mech_g_series_forms: [3,2,144,144,0],
    sb_ghosts_atlas: [4,4,144,144,5],
    exorcist_beasts_atlas: [4,2,144,144,4],
    summoner_contracts_anim: [6,2,144,144,10],
    voyage_companions: [6,2,144,144,0],
    te_g_series_forms: [4,2,144,144,0],
  };
  for (const [key, entry] of Object.entries(fields.entries)) {
    expect(resolveFieldSheetUrl(key)).toBe('/' + entry.sheet);
    if (additions[key]) {
      expect([entry.cols,entry.rows,entry.cellWidth,entry.cellHeight,entry.framePeriodTicks]).toEqual(additions[key]);
      expect(entry.frameCount).toBe(entry.rows*entry.cols);
      expect(entry.bindFieldRadius).toBe(false);
      check(entry.sheet,entry);
      continue;
    }
    const contracts = key === 'summoner_contracts';
    expect([entry.cols, entry.rows, entry.frameCount]).toEqual(contracts ? [3,2,6] : [4, 1, 4]);
    const unit = key === 'summons_mech_atlas' || contracts;
    expect([entry.cellWidth, entry.cellHeight, entry.bindFieldRadius])
      .toEqual(contracts ? [144,144,false] : unit ? [192,192,false] : [256,128,true]);
    expect(entry.framePeriodTicks).toBe(unit ? 0 : key === 'asura_vajra_ring' ? 5 : 6);
    check(entry.sheet, entry);
  }
  expect(statuses.badges.order).toEqual(['freeze', 'petrify', 'stun', 'sleep', 'immobilize', 'bleeding',
    'burn', 'poison', 'electrocution', 'blind', 'slow', 'curse', 'confusion']);
  for (const [key, entry] of Object.entries(status)) {
    expect(resolveStatusOverlayUrl(key)).toBe('/' + entry.sheet);
    expect(entry.maxAlphaDuringCritical).toBeLessThanOrEqual(.35);
    expect([entry.cols, entry.rows, entry.cellWidth, entry.cellHeight])
      .toEqual(key === 'status_badges' ? [13, 1, 32, 32] : [4, key === 'parry_guard_burst' ? 2 : 1, 128, 128]);
    if ('frameCount' in entry) expect(entry.frameCount).toBe(entry.cols * entry.rows);
    check(entry.sheet, entry);
  }
  for (const entry of [vfx.entries.asura_wave_crescent, vfx.entries.laser_beam_sheet, vfx.entries.grab_slam_and_cannon,
    vfx.entries.asura_eye_skills, vfx.entries.transform_aura_sheets]) {
    expect(entry.tierRows).toEqual({ instant: [0, 3], charged: [4, 7] });
    expect(entry.rows).toBe(2);
  }
  expect(vfx.entries.leap_and_toy_aura.tierRows).toEqual({ instant: [0, 1], charged: [2, 3] });
  expect(vfx.entries.sm_elemental_blades.framePeriodTicks).toBe(0);
  expect(Object.values(fields.entries.summoner_contracts.frameByField)).toEqual([0,1,2,3,4,5]);
  for (const e of [vfx.entries.smite_and_chasers,vfx.entries.class_rekka_trails,vfx.entries.focus_and_invocations]) {
    const used = Object.values(e.sequences).flatMap(([a,b])=>Array.from({length:b-a+1},(_,i)=>a+i));
    expect(used).toEqual([0,1,2,3,4,5,6,7]);
  }
  for (const [key, entry] of Object.entries(vfx.entries)) {
    expect(resolveVfxSheetUrl(key)).toBe('/' + entry.sheet);
    expect(entry.frameCount).toBe(entry.cols * entry.rows);
    expect(entry.bindHitboxScale).toBe(!['asura_wave_charge', 'monk_duck_sway_trail', 'leap_and_toy_aura'].includes(key));
    check(entry.sheet, entry);
  }
});

it('pairs each wearable layer with the actual base, motion and dedicated pose grids', () => {
  const grid=(cols:number,rows:number)=>({cols,rows,cellWidth:192,cellHeight:136});
  for (const job of DELIVERED_ACTION_EXT_JOBS) {
    if (job !== 'slayer_novice') {
      check(resolveJobActorUrl(job).slice(1),grid(3,2));
      check(resolveJobStanceUrl(job).slice(1),grid(3,2));
    }
    check(resolveJobCoatUrl(job).slice(1),grid(3,job==='slayer_novice'?5:4));
    const {body,coat}=resolveJobLocomotionUrls(job);
    check(body.slice(1),grid(4,5));
    check(coat.slice(1),grid(4,5));
    expect(coat).toContain('/profiles/locomotion/');
    const changed=Object.hasOwn(identities.motion,job);
    expect(body.includes('/profiles/')).toBe(changed);
    expect(resolveJobActorUrl(job).includes('/profiles/')).toBe(changed);
    expect(Object.hasOwn(identities.actors,job)).toBe(changed);
  }
  for (const [kind,body,coat,rows] of [
    ['swordcraft','duelist','cloth',4],['techniques','duelist','cloth',3],
    ...['striker','grappler','ranger','mechanic'].map(j=>['hand-forms',j,j+'-cloth',3] as const),
    ...['striker','weapon_master','mechanic'].map(j=>['awakenings',j,j+'-cloth',2] as const),
  ] as const) {
    check(artURL(kind,body).slice(1),grid(4,rows));
    check(artURL(kind,coat).slice(1),grid(4,rows));
    expect(artURL(kind,coat)).toContain('/profiles/');
  }
});

it('pairs the two layers, orders all poses and preserves safe mirrored sockets', () => {
  expect([actions.cols, actions.rows, actions.cellWidth, actions.cellHeight]).toEqual([4, 4, 192, 136]);
  expect([...DELIVERED_ACTION_EXT_JOBS].sort()).toEqual([
    'asura', 'avenger', 'battle_mage', 'berserker', 'brawler', 'crusader',
    'dark_knight', 'demon_slayer', 'elementalist', 'elven_knight', 'exorcist', 'grappler',
    'kunoichi', 'launcher', 'mechanic', 'monk', 'nen_master', 'ranger',
    'rogue', 'slayer_novice', 'soul_bender', 'spitfire', 'striker', 'summoner',
    'sword_master', 'vagabond', 'vanguard', 'weapon_master', 'witch',
  ]);
  for (const job of DELIVERED_ACTION_EXT_JOBS) {
    const pack = actions.sheets[job as keyof typeof actions.sheets];
    const source=original.sheets[job as keyof typeof original.sheets];
    check(source.sheet,original);
    check(source.coatSheet,original);
    expect(pack.frames.map(f=>f.action)).toEqual(source.frames.map(f=>f.action));
    expect(pack.sheet).toBe('art/world/action-ext/fitted/'+job+'.webp');
    expect(pack.job).toBe(job);
    expect(pack.twoHanded).toBe(['brawler', 'grappler', 'launcher', 'monk', 'ranger', 'striker',
      'nen_master', 'spitfire', 'mechanic', 'vagabond', 'rogue', 'elven_knight'].includes(job));
    expect(resolveActionExtUrls(job)).toEqual({ body: '/' + pack.sheet, coat: '/' + pack.coatSheet });
    check(pack.sheet, actions);
    check(pack.coatSheet, actions);
    expect(pack.frames.map(f => f.action)).toEqual(actionsInOrder);
    for (const [i, frame] of pack.frames.entries()) {
      expect(frame.index).toBe(i);
      expect(frame.foot).toEqual([96, 126]);
      const [l, t, r, b] = frame.bounds;
      expect(Math.min(l, t, 192 - r, 136 - b)).toBeGreaterThanOrEqual(2);
      expect(l < r && t < b).toBe(true);
      expect(frame.weaponVisible).toBe(i !== 15);
      if (i === 15) expect(126 - b >= 4 && 126 - b <= 6 && r - l > b - t).toBe(true);
      if (i === 3) expect(frame.weaponAngle >= .25 && frame.weaponAngle <= .55).toBe(true);
      if (i === 10) expect(frame.weaponAngle >= -1.4 && frame.weaponAngle <= -1.1).toBe(true);
      if (i === 5 && (job === 'asura' || job === 'weapon_master')) expect(frame.weaponAngle).toBeCloseTo(Math.PI / 2, 1);
      if (['ranger', 'launcher', 'spitfire', 'mechanic'].includes(job) && (i === 7 || i === 8)) expect(126 - t).toBeLessThanOrEqual(46);
      if (pack.twoHanded) expect(frame).toHaveProperty('offHand');
      const grips = [frame.grip];
      if ('offHand' in frame && frame.offHand) grips.push(frame.offHand);
      for (const [dx, dy] of grips) {
        expect(96 + dx >= l && 96 + dx < r && 126 + dy >= t && 126 + dy < b).toBe(true);
        expect(96 - dx > 192 - r && 96 - dx <= 192 - l).toBe(true);
      }
    }
  }
});

it('keeps the ice window transparent at all four stages', async () => {
  const data = bytes(statuses.overlays.freeze_cage.sheet);
  // The public source snapshot omits the art toolchain. Pin the measured bytes there.
  if (!process.env.SHARP_MODULE) {
    expect(createHash('sha256').update(data).digest('hex'))
      .toBe('2ca175a0dbfc5c5cc44fbec6738298d045034142e446e39a99707a16d804a44d');
    return;
  }
  const sharp = createRequire(import.meta.url)(process.env.SHARP_MODULE);
  const alpha: Buffer = await sharp(data).extractChannel('alpha').raw().toBuffer();
  for (let i = 0; i < 4; i++) {
    let total = 0, peak = 0;
    for (let y = 32; y < 96; y++) for (let x = 32; x < 96; x++) {
      const a = alpha[y * 512 + i * 128 + x];
      total += a;
      peak = Math.max(peak, a);
    }
    expect(total / (4096 * 255)).toBeGreaterThanOrEqual(.25);
    expect(peak / 255).toBeLessThanOrEqual(.45);
  }
});

it('skips unknown and simplified requests and falls back on rejection or wrong dimensions', async () => {
  const grid = statuses.overlays.freeze_cage;
  const decode = vi.fn(async () => ({ width: 512, height: 128 }));
  for (const absent of [
    resolveStatusOverlayUrl('nonexistent_status'), resolveVfxSheetUrl('nonexistent_vfx'),
    resolveActionExtUrls('ink_walker')?.body, resolveFieldSheetUrl('nonexistent_field'),
    resolveStatusOverlayUrl('oil_leak', true), resolveVfxSheetUrl('laser_beam_sheet', true),
    resolveStatusOverlayUrl('freeze_cage', true), resolveVfxSheetUrl('asura_wave_crescent', true),
    resolveActionExtUrls('ranger', true)?.coat, resolveFieldSheetUrl('magic_circle_base', true),
  ]) {
    expect(absent).toBeUndefined();
    expect(await loadOptionalSheet(absent, grid, decode)).toBeUndefined();
  }
  expect(decode).not.toHaveBeenCalled();
  const url = resolveStatusOverlayUrl('freeze_cage');
  expect(await loadOptionalSheet(url, grid, decode)).toEqual({ width: 512, height: 128 });
  expect(await loadOptionalSheet(url, actions, decode)).toBeUndefined();
  decode.mockRejectedValueOnce(new Error('decode failed'));
  expect(await loadOptionalSheet(url, grid, decode)).toBeUndefined();
});
