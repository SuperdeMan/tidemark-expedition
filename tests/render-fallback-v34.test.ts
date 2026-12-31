import { afterEach, describe, expect, it, vi } from 'vitest';
import { Graphics, Sprite, Texture, TextureSource } from 'pixi.js';
import { SkillPrimitiveRuntime } from '@core/skillPrimitives';
import { dashAttackActionV34 } from '@core/basicActions';
import { CastArt } from '@render/castArt';
import { WorldActor } from '@render/worldActor';
import { classFrame, V35ClassArt, type ClassArtSnapshot } from '@render/v35ClassArt';
import { drawProceduralVfxBurst, getVfxSpec } from '@render/vfxCatalog';
import type { CombatEvent } from '@core/types';
import {
  DELIVERED_ACTION_EXT_JOBS,
  BASE_FIELD_SHEETS,
  DELIVERED_STATUS_OVERLAYS,
  DELIVERED_VFX_SHEETS,
  resolveActionExtUrls,
  resolveFieldSheetUrl,
  resolveStatusOverlayUrl,
  resolveVfxSheetUrl,
} from '@render/artRegistry';
import {
  ACTION_EXT_MANIFEST,
  ACTION_EXT_ORDER,
  ACTION_EXT_SPEC,
  FIELD_SHEET_MANIFEST,
  STATUS_OVERLAY_MANIFEST,
  createPixiV34SheetLoader,
  V34SheetLoader,
  VFX_SHEET_MANIFEST,
  getStatusBadgeIndex,
  validateActionExtJobEntry,
  type DecodableSheet,
} from '@render/v34SheetLoader';
import {
  computeAirZImpactScale,
  computeDuelCanvasBasicPoseTransform,
  drawBasicPoseFallbackVfx,
  drawProtectionAndReboundIndicators,
  resolveBasicActionPose,
} from '@render/basicPoseFallback';
import {
  ALL_THIRTEEN_STATUS_TYPES,
  FrozenVisualLockCache,
  StatusOverlayRenderer,
  StatusShatterLayer,
  computeStatusOverlayAlpha,
  computeStatusTrembleDx,
  resolveFreezeCageFrameIndex,
  resolveOverlayFrameIndex,
  resolveV34StatusStack,
} from '@render/statusOverlayRenderer';
import {
  BLIND_CLEAR_RADIUS_PX,
  BLIND_OUTER_ALPHA,
  BlindVignetteLayer,
  CriticalOverlayLayer,
  FieldArtLayer,
  ProjectileArtLayer,
  computeBlindVignetteSpec,
  resolveFieldSemanticColor,
  selectChargeVfxFrameIndex,
  selectVfxSheetFrameIndex,
} from '@render/projectileFieldLayers';
import { enemyPose } from '@render/enemyMotion';
import { remapRgbaBufferWithPaletteLut } from '@render/paletteLut';
import { VfxPriorityPool, WorldSpells } from '@render/worldSpells';
import { WorldArt, vfxIdsForJob } from '@render/worldArt';
import {
  EFFECTS_PEAK_CEILING,
  NORMAL_HIT_THROTTLE_MS,
  createAudioThrottleState,
  planAudioTick,
} from '@render/audioSchedule';
import { ArcadeAudioEngine } from '@render/audio';

interface FakeSheet extends DecodableSheet {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly source: { scaleMode?: string };
}

function makeFakeSheet(url: string, width: number, height: number): FakeSheet {
  return { url, width, height, source: {} };
}

function createDeferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('WS-E · V34SheetLoader Zero-404, Simplified, Validation & Lifecycle', () => {
  it('issues 0 decode calls for undelivered IDs across all 4 packs and 0 calls when simplifiedEffects=true', async () => {
    const decode = vi.fn(async (url: string) => makeFakeSheet(url, 512, 128));
    const loader = new V34SheetLoader<FakeSheet>({ decode });

    // Undelivered assets across Pack 1–4 must never hit decode
    expect(await loader.loadStatusOverlay('nonexistent_overlay')).toBeUndefined();
    expect(await loader.loadVfxSheet('unregistered_vfx_sheet')).toBeUndefined();
    expect(await loader.loadActionExt('ink_walker')).toBeUndefined();
    expect(await loader.loadFieldSheet('sb_kazan')).toBeUndefined();
    expect(await loader.loadFieldSheet('unregistered_field')).toBeUndefined();
    expect(decode).not.toHaveBeenCalled();

    // simplifiedEffects=true suppresses ALL optional V34 loads (even delivered ones!)
    loader.setSimplifiedEffects(true);
    expect(await loader.loadStatusOverlay('freeze_cage')).toBeUndefined();
    expect(await loader.loadStatusBadges()).toBeUndefined();
    expect(await loader.loadVfxSheet('asura_wave_charge')).toBeUndefined();
    expect(await loader.loadActionExt('asura')).toBeUndefined();
    expect(await loader.loadFieldSheet('magic_circle_base')).toBeUndefined();
    loader.preloadCombatBasics('asura', ['asura_wave_charge', 'asura_wave_crescent']);
    await Promise.resolve();
    expect(decode).not.toHaveBeenCalled();

    // Registry resolvers themselves honor simplifiedEffects
    expect(resolveStatusOverlayUrl('freeze_cage', true)).toBeUndefined();
    expect(resolveVfxSheetUrl('asura_wave_charge', true)).toBeUndefined();
    expect(resolveActionExtUrls('asura', true)).toBeUndefined();
    expect(resolveFieldSheetUrl('magic_circle_base', true)).toBeUndefined();
  });

  it('normal mode only requests delivered registry URLs and validates pixel dimensions before nearest setup', async () => {
    const requestedUrls: string[] = [];
    const setNearest = vi.fn();
    const decode = vi.fn(async (url: string) => {
      requestedUrls.push(url);
      if (url.includes('freeze_cage')) return makeFakeSheet(url, 512, 128);
      if (url.includes('status_badges')) return makeFakeSheet(url, 416, 32);
      if (url.includes('asura_wave_charge')) return makeFakeSheet(url, 768, 192);
      // Intentional dimension mismatch for burn_flame (expected 512x128)
      if (url.includes('burn_flame')) return makeFakeSheet(url, 100, 100);
      return makeFakeSheet(url, 768, 544);
    });

    const loader = new V34SheetLoader<FakeSheet>({ decode, setNearest });

    const cage = await loader.loadStatusOverlay('freeze_cage');
    expect(cage).toBeDefined();
    expect(cage?.frames).toHaveLength(4);

    const badges = await loader.loadStatusBadges();
    expect(badges?.byStatus.size).toBe(13);
    expect(badges?.byStatus.has('confusion')).toBe(true);

    const charge = await loader.loadVfxSheet('asura_wave_charge');
    expect(charge?.frames).toHaveLength(4);

    // Mismatched dimension sheet is rejected, never gets nearest, and is cached as failed (no retry!)
    const nearestBeforeBad = setNearest.mock.calls.length;
    const badBurn = await loader.loadStatusOverlay('burn_flame');
    expect(badBurn).toBeUndefined();
    expect(setNearest.mock.calls.length).toBe(nearestBeforeBad);
    expect(loader.hasFailed('status:burn_flame')).toBe(true);
    const decodeCountAfterFirstFail = decode.mock.calls.length;
    expect(await loader.loadStatusOverlay('burn_flame')).toBeUndefined();
    expect(decode.mock.calls.length).toBe(decodeCountAfterFirstFail);

    // Verify all requested URLs map cleanly to delivered sets
    for (const u of requestedUrls) {
      const ok =
        [...DELIVERED_STATUS_OVERLAYS].some((id) => u.includes(`${id}.webp`)) ||
        [...DELIVERED_VFX_SHEETS].some((id) => u.includes(`${id}.webp`)) ||
        [...DELIVERED_ACTION_EXT_JOBS].some((j) => u.includes(`${j}.webp`) || u.includes(`${j}-coat.webp`));
      expect(ok).toBe(true);
    }
  });

  it('caches rejected decode failures per batch and enforces atomic body+coat pairing for action-ext', async () => {
    const released: string[] = [];
    const decode = vi.fn(async (url: string) => {
      if (url.includes('asura-coat')) throw new Error('network_fail');
      if (url.includes('asura.webp')) return makeFakeSheet(url, 768, 544);
      if (url.includes('weapon_master')) return makeFakeSheet(url, 768, 544);
      throw new Error('unexpected');
    });

    const loader = new V34SheetLoader<FakeSheet>({
      decode,
      sliceFrame: (sheet, x, y, w, h) => makeFakeSheet(`${sheet.url}#${x},${y},${w}x${h}`, w, h),
      releaseUrl: (u) => released.push(u),
    });

    // Partial failure (body ok, coat rejected) -> discards both, releases body, caches failure!
    const failedAsura = await loader.loadActionExt('asura');
    expect(failedAsura).toBeUndefined();
    expect(loader.getActionExt('asura')).toBeUndefined();
    expect(loader.hasFailed('actionExt:asura')).toBe(true);
    expect(released.some((u) => u.includes('asura.webp'))).toBe(true);

    const callsAfterFail = decode.mock.calls.length;
    expect(await loader.loadActionExt('asura')).toBeUndefined();
    expect(decode.mock.calls.length).toBe(callsAfterFail);

    // Valid body+coat pairing -> produces 16 frames + 16 cuff + 16 9x9 palms
    expect(ACTION_EXT_SPEC.sheetWidth).toBe(768);
    expect(ACTION_EXT_SPEC.sheetHeight).toBe(544);
    const wm = await loader.loadActionExt('weapon_master');
    expect(wm).toBeDefined();
    expect(wm?.frames).toHaveLength(16);
    expect(wm?.cuff).toHaveLength(16);
    expect(wm?.palms).toHaveLength(16);
    expect(wm?.palms[0]?.width).toBe(9);
    expect(wm?.palms[0]?.height).toBe(9);

    // vfxIdsForJob only maps jobs with delivered VFX sheets
    expect(vfxIdsForJob('asura')).toEqual(['asura_wave_charge', 'asura_wave_crescent', 'asura_ice_columns', 'asura_fire_columns', 'wave_orb_loop', 'asura_eye_skills']);
    expect(vfxIdsForJob('weapon_master')).toHaveLength(2);
    expect(vfxIdsForJob('launcher')).toEqual(['laser_beam_sheet', 'flamethrower_cone']);
    expect(vfxIdsForJob('elementalist')).toEqual(['wave_orb_loop', 'suction_vortex_loop']);
    expect(vfxIdsForJob('berserker')).toEqual(['suction_vortex_loop']);
    expect(vfxIdsForJob('monk')).toEqual(['suction_vortex_loop', 'monk_duck_sway_trail']);
    expect(vfxIdsForJob('avenger')).toEqual(['suction_vortex_loop', 'transform_aura_sheets', 'focus_and_invocations']);
    expect(vfxIdsForJob('battle_mage')).toEqual(['transform_aura_sheets', 'smite_and_chasers']);
    expect(vfxIdsForJob('sword_master')).toEqual(['sm_elemental_blades']);
    expect(vfxIdsForJob('elven_knight')).toEqual(['ek_chain_rush_burst']);
    expect(vfxIdsForJob('witch')).toEqual(['focus_and_invocations']);
    expect(vfxIdsForJob('spitfire')).toHaveLength(0);
    for (const job of ['vagabond','rogue','dark_knight','vanguard'] as const)
      expect(vfxIdsForJob(job)).toContain('class_rekka_trails');
  });

  it('discards stale in-flight callbacks cleanly after resetBatch() or dispose()', async () => {
    const deferred1 = createDeferred<FakeSheet>();
    const deferred2 = createDeferred<FakeSheet>();
    const released: string[] = [];
    let call = 0;

    const loader = new V34SheetLoader<FakeSheet>({
      decode: () => (++call === 1 ? deferred1.promise : deferred2.promise),
      releaseUrl: (u) => released.push(u),
    });

    const p1 = loader.loadStatusOverlay('freeze_cage');
    loader.resetBatch();
    deferred1.resolve(makeFakeSheet('/art/world/status/freeze_cage.webp', 512, 128));
    expect(await p1).toBeUndefined();
    expect(loader.getStatusOverlay('freeze_cage')).toBeUndefined();
    expect(loader.getDiagnostics().staleDiscardedCount).toBe(1);

    const p2 = loader.loadVfxSheet('asura_wave_charge');
    loader.dispose();
    deferred2.resolve(makeFakeSheet('/art/world/vfx/asura_wave_charge.webp', 768, 192));
    expect(await p2).toBeUndefined();
    expect(loader.isDisposed).toBe(true);
    expect(loader.getDiagnostics().staleDiscardedCount).toBe(2);
    expect(released.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Rounds 2–3 · live optional sprite selection', () => {
  function setup() {
    const specs = [
      ...Object.values(STATUS_OVERLAY_MANIFEST.overlays), STATUS_OVERLAY_MANIFEST.badges,
      ...Object.values(VFX_SHEET_MANIFEST.entries), ...Object.values(FIELD_SHEET_MANIFEST.entries),
    ];
    const decode = vi.fn(async (url: string) => {
      const s = specs.find(grid => '/' + grid.sheet === url);
      if (!s) throw new Error('Unexpected URL: ' + url);
      return new Texture({ source: new TextureSource({ width: s.cellWidth * s.cols, height: s.cellHeight * s.rows }) });
    });
    return { loader: createPixiV34SheetLoader({ decode }), decode };
  }

  it('selects distinct eye pairs, transformation rows, elemental logic frames and 1C–6C bursts', () => {
    const state = { leapRemainingTicks: 0, monkStance: 'none', monkStanceTicks: 0 } as const;
    const pair = (id: string) => [0, 2, 4].map(t => classFrame('asura_eye_skills', id, t, 2));
    expect(pair('asura_a')).toEqual([0, 1, 0]);
    expect(pair('asura_eye_wheel')).toEqual([2, 3, 2]);
    expect(pair('asura_s')).toEqual([2, 3, 2]);
    expect(pair('asura_f')).toEqual([4, 5, 4]);
    expect(pair('asura_eye_glare')).toEqual(pair('asura_eye_sky'));
    expect(pair('asura_d')).toEqual([6, 7, 6]);
    for (const [i, element] of (['ice', 'fire', 'light', 'dark'] as const).entries()) {
      const period = VFX_SHEET_MANIFEST.entries.sm_elemental_blades!.framePeriodTicks;
      expect(classFrame('sm_elemental_blades', 'sm_g', 99999, period, { ...state, swordMasterElement: element })).toBe(i);
      expect(classFrame('transform_aura_sheets', 'battle_mage_d', i*2, 2)).toBe(i);
      expect(classFrame('transform_aura_sheets', 'avenger_s', i*2, 2)).toBe(4+i);
      expect(classFrame('ek_chain_rush_burst', 'ek_f', i*2, 2)).toBe(i);
    }
  });

  it('loads the common aura only on actual use, respects quiet mode and hides stale trails on stance exit', async () => {
    const { loader, decode } = setup();
    const art = new V35ClassArt();
    const state: ClassArtSnapshot = { leapRemainingTicks: 0, monkStance: 'none', monkStanceTicks: 0 };
    const args = { job:'monk', x:0, y:0, z:0, facing:-1, tick:4, rawTick:0, quiet:false, critical:false, areaScale:1, state } as const;
    const sprites = () => art.back.children.filter(o => o instanceof Sprite && o.visible) as Sprite[];
    const jumping = { ...state, leapRemainingTicks:200, cleanseImmunityTicks:30 };
    art.sync(loader, args);
    art.sync(loader, { ...args, quiet:true, state:jumping });
    expect(decode).not.toHaveBeenCalled();
    art.sync(loader, { ...args, state:jumping });
    expect(decode).toHaveBeenCalledTimes(1);
    const aura = await loader.loadVfxSheet('leap_and_toy_aura');
    art.sync(loader, { ...args, state:jumping, critical:true });
    expect(sprites().map(s=>s.texture)).toEqual([aura!.frames[1], aura!.frames[3]]);
    expect(art.back.alpha).toBeLessThanOrEqual(.35);
    const trail = await loader.loadVfxSheet('monk_duck_sway_trail');
    for (const [i, stance] of (['ducking','swaying'] as const).entries()) {
      art.sync(loader, { ...args, tick:2, state:{ ...state, monkStance:stance, monkStanceTicks:10 } });
      expect(sprites()).toHaveLength(1);
      expect(sprites()[0]!.texture).toBe(trail!.frames[1+2*i]);
      expect(Math.sign(sprites()[0]!.scale.x)).toBe(i === 0 ? 1 : -1);
    }
    art.sync(loader, args);
    expect(sprites()).toHaveLength(0);
    art.sync(loader, { ...args, quiet:true, state:jumping });
    expect(sprites()).toHaveLength(0);
    for (const job of DELIVERED_ACTION_EXT_JOBS) expect(vfxIdsForJob(job)).not.toContain('leap_and_toy_aura');
    art.back.destroy({children:true});
    art.front.destroy({children:true});
    loader.dispose();
  });

  it('keeps V35 identity ahead of generic projectile shapes and clips only the near side of a laser', async () => {
    const { loader, decode } = setup();
    const layer = new ProjectileArtLayer(loader);
    const p = { id:1, x:200, y:300, z:0, facing:1, ageTicks:2, totalTicks:30, shape:'orb',
      bounds:{ xMin:90, xMax:310, yMin:255, yMax:345, zMin:0, zMax:100 },
      vfxType:'asura_eye_skills', skillId:'asura_s' } as const;
    layer.sync([p], 2, true);
    expect(decode).not.toHaveBeenCalled();
    const eye = await loader.loadVfxSheet(p.vfxType);
    const morph = await loader.loadVfxSheet('transform_aura_sheets');
    const visible = () => layer.root.children[0]!.children.filter(c=>c instanceof Sprite && c.visible) as Sprite[];
    layer.sync([p], 2);
    expect(visible()[0]!.texture).toBe(eye!.frames[3]);
    layer.sync([{ ...p, skillId:'battle_mage_d', vfxType:'transform_aura_sheets', shape:'crescent', tierRow:'charged' }], 3);
    expect(visible()[0]!.texture).toBe(morph!.frames[1]);
    layer.sync([{ ...p, skillId:'asura_f', shape:'ground_column_chain',
      columns:[{index:0,x:120,y:300,ageTicks:2,durationTicks:14}] }], 4);
    expect(visible()).toHaveLength(1);
    expect(visible()[0]!.texture).toBe(eye!.frames[5]);
    expect(decode).toHaveBeenCalledTimes(2);
    await loader.loadVfxSheet('laser_beam_sheet');
    for (const facing of [-1,1] as const) {
      layer.sync([{ ...p, facing, shape:'rect', skillId:'launcher_d', vfxType:'laser_beam_sheet' }], 5, false,
        {x:200, y:240, facing});
      const beam = visible()[0]!;
      expect(beam.x).toBe(200);
      expect(beam.y).toBe(240);
      expect(beam.x + facing*beam.width*(1-beam.anchor.x)).toBeCloseTo(facing === 1 ? 310 : 90);
    }
    layer.destroy();
    loader.dispose();
  });

  it('plays one grab cannon per target and delays a throwable slam to the matching release position', async () => {
    const { loader } = setup();
    const art = new WorldArt();
    const grab = await loader.loadVfxSheet('grab_slam_and_cannon');
    vi.spyOn(art.v34Sheets, 'getVfxSheet').mockReturnValue(grab);
    const spells = new WorldSpells(art);
    const player = { x:440, y:390, z:0, facing:1 as const };
    const hit = { skillId:'grappler_a', vfxType:'grab_slam_and_cannon', castId:1, targetUid:0, tick:5, x:490, y:390 };
    const visible = () => spells.root.children.filter(c=>c instanceof Sprite && c.visible) as Sprite[];
    spells.ingest([{ ...hit, type:'grab_confirm' }], 'grappler', [], player);
    spells.sync(5);
    expect(visible()).toHaveLength(0);
    spells.ingest([{ ...hit, type:'hit', tick:21, x:382, z:55 }], 'grappler', [], player);
    spells.sync(21);
    expect(visible()).toHaveLength(1);
    expect(visible()[0]!.texture).toBe(grab!.frames[0]);
    expect(visible()[0]!.position.x).toBe(382);
    expect(visible()[0]!.position.y).toBe(390);
    spells.clear();
    spells.ingest([{ tick:5, type:'grab_cannon' }, { ...hit, type:'hit' }, { ...hit, type:'grab_cannon' }], 'grappler', [], player);
    spells.sync(5);
    expect(visible()).toHaveLength(1);
    expect(visible()[0]!.texture).toBe(grab!.frames[4]);
    spells.destroy();
    art.destroy();
    loader.dispose();
  });

  it('prewarms fields, selects all four full-color units and preserves semantic circle colors', async () => {
    const { loader, decode } = setup();
    const layer = new FieldArtLayer(loader);
    const field = { id: 1, x: 420, y: 300, radius: 128, team: 'player', kind: 'aura_zone',
      ageTicks: 12, totalTicks: 160, remainingTicks: 148, vfxType: 'magic_circle_base', dedupeKey: 'sb_saya' } as const;
    layer.sync([field], 12, true);
    expect(decode).not.toHaveBeenCalled();
    layer.sync([field], 12);
    expect(decode).toHaveBeenCalledWith('/art/world/fields/magic_circle_base.webp');
    loader.preloadCombatBasics('slayer_novice');
    await Promise.all(BASE_FIELD_SHEETS.map(id => loader.loadFieldSheet(id)));
    expect(loader.getDiagnostics().loadedFieldCount).toBe(4);
    expect(decode.mock.calls.filter(([url]) => url.includes('/fields/'))).toHaveLength(4);
    layer.sync([field], 12);
    const sprite = layer.root.children[0]!.children.find(c => c instanceof Sprite) as Sprite;
    expect(sprite.texture).toBe(loader.getFieldSheet(field.vfxType)!.frames[2]);
    expect(sprite.tint).toBe(0x62d8ff);
    expect(sprite.width).toBe(256);
    layer.sync([{ ...field, vfxType: 'asura_vajra_ring', dedupeKey: 'asura_vajra' }], 12);
    expect(sprite.tint).toBe(0xffffff);
    const keys = [['turret', 'mechanic_viper'], ['turret', 'ez8'], ['summon_ai', 'summoner_kuruta'],
      ['shadow_recorder', 'kun_six_paths']] as const;
    for (const [idx, [kind, dedupeKey]] of keys.entries()) {
      layer.sync([{ ...field, kind, dedupeKey, vfxType: idx === 3 ? 'fire_ninjutsu' : 'summons_mech_atlas' }], 19);
      expect(sprite.texture).toBe(loader.getFieldSheet('summons_mech_atlas')!.frames[idx]);
      expect(sprite.tint).toBe(0xffffff);
    }
    layer.sync([field], 13, true);
    expect(sprite.visible).toBe(false);
    layer.destroy();
    loader.dispose();
  });

  it('keeps the launched blade element and never substitutes a generic crescent during a mid-flight switch', async () => {
    const { loader, decode } = setup();
    const layer = new ProjectileArtLayer(loader);
    const wave = { id:5, skillId:'sm_w', vfxType:'blade_wave', shape:'crescent', x:545, y:385, z:0,
      facing:-1, ageTicks:2, totalTicks:48, bounds:{xMin:465,xMax:625,yMin:330,yMax:440,zMin:0,zMax:185} } as const;
    const fire = {leapRemainingTicks:0,monkStance:'none',monkStanceTicks:0,swordMasterElement:'fire'} as const;
    layer.sync([wave],42,true,undefined,fire);
    expect(decode).not.toHaveBeenCalled();
    const art=await loader.loadVfxSheet('sm_elemental_blades');
    const dark={...fire,swordMasterElement:'dark'} as const;
    layer.sync([wave,{...wave,id:6}],43,false,undefined,dark);
    const sprites = layer.root.children.map(node=>node.children.find(c=>c instanceof Sprite && c.visible) as Sprite);
    expect(sprites[0]!.texture).toBe(art!.frames[1]);
    expect(sprites[1]!.texture).toBe(art!.frames[3]);
    expect(sprites[0]!.x+sprites[0]!.width*sprites[0]!.anchor.x).toBeCloseTo(625);
    expect(decode).toHaveBeenCalledTimes(1);
    layer.destroy();
    loader.dispose();
  });

  it('gives seven overlapping contracts distinct sprites and keeps every logical anchor unchanged', async () => {
    const { loader,decode }=setup();
    const layer=new FieldArtLayer(loader);
    const fields=['hoder','ador','sandor','hulk','louise','echeverria','kuruta'].map((name,i)=>Object.freeze({
      id:i+1,x:555,y:360,radius:156,team:'player',kind:'summon_ai',ageTicks:56,remainingTicks:122,
      totalTicks:178,vfxType:'summons_mech_atlas',dedupeKey:'summoner_'+name,
    } as const));
    const enemy={x:580,y:360,hp:1};
    layer.sync(fields,56,true,[enemy]);
    expect(decode).not.toHaveBeenCalled();
    await Promise.all(['summoner_contracts','summons_mech_atlas'].map(id=>loader.loadFieldSheet(id)));
    layer.sync(fields,56,false,[enemy]);
    const sprites=layer.root.children.map(node=>node.children.find(c=>c instanceof Sprite && c.visible) as Sprite);
    expect(new Set(sprites.map(s=>s.texture)).size).toBe(7);
    expect(new Set(sprites.map(s=>[s.x,s.y].join(','))).size).toBe(7);
    expect(layer.companionBounds).toHaveLength(7);
    expect(sprites[6]!.texture).toBe(loader.getFieldSheet('summons_mech_atlas')!.frames[2]);
    layer.sync(fields,57,true,[enemy]);
    expect(sprites.every(s=>!s.visible)).toBe(true);
    expect(layer.companionBounds).toHaveLength(0);
    layer.destroy();
    loader.dispose();
  });

  it('keeps dispersed V35 summoner formation grounded in open and near-wall close-range fights while fanning out V34 3px micro-overlaps', async () => {
    const { loader } = setup();
    const layer = new FieldArtLayer(loader);
    await Promise.all(['summoner_contracts', 'summons_mech_atlas'].map((id) => loader.loadFieldSheet(id)));

    const ellipseSpy = vi.spyOn(Graphics.prototype, 'ellipse');
    const curveSpy = vi.spyOn(Graphics.prototype, 'quadraticCurveTo');

    const makeContract = (id: number, name: string, x: number, y: number, facing: 1 | -1 = 1) =>
      Object.freeze({
        id,
        x,
        y,
        facing,
        radius: 140,
        team: 'player',
        kind: 'summon_ai',
        ageTicks: 60,
        remainingTicks: 120,
        totalTicks: 180,
        vfxType: 'summons_mech_atlas',
        dedupeKey: `summoner_${name}`,
      } as const);

    // 1. V35 open-space 7-contract formation around boss at (600, 390): all grounded at exact (x, y), scale=1, zero tethers, 7 companionBounds
    const openEnemy = { x: 600, y: 390, hp: 100 };
    const openFields = [
      makeContract(1, 'hoder', 534, 338, 1),
      makeContract(2, 'ador', 534, 442, 1),
      makeContract(3, 'sandor', 668, 338, -1),
      makeContract(4, 'hulk', 676, 444, -1),
      makeContract(5, 'kuruta', 706, 390, -1),
      makeContract(6, 'louise', 436, 336, 1),
      makeContract(7, 'echeverria', 432, 444, 1),
    ];
    ellipseSpy.mockClear();
    curveSpy.mockClear();
    layer.sync(openFields, 60, false, [openEnemy]);
    const openSprites = layer.root.children.map((node) => node.children.find((c) => c instanceof Sprite && c.visible) as Sprite);
    expect(openSprites).toHaveLength(7);
    openFields.forEach((f, idx) => {
      const spr = openSprites[idx]!;
      expect(spr.x).toBe(f.x);
      expect(spr.y).toBe(f.y);
      expect(Math.abs(spr.scale.x)).toBe(1);
      expect(spr.scale.y).toBe(1);
    });
    expect(ellipseSpy).not.toHaveBeenCalled();
    expect(curveSpy).not.toHaveBeenCalled();
    expect(layer.companionBounds).toHaveLength(7);
    expect(layer.companionBounds[0]).toEqual({ left: 534 - 48, right: 534 + 48, top: 338 - 102, bottom: 338 });
    expect(layer.companionBounds[4]).toEqual({ left: 706 - 62, right: 706 + 62, top: 390 - 123, bottom: 390 });

    // 2. V35 near-wall clamp + close-range (<94px from boss) including solo melee engage: still grounded, scale=1, zero tethers, bounds kept
    const wallEnemy = { x: 1220, y: 390, hp: 100 };
    const wallFields = [
      makeContract(1, 'hoder', 1185, 360, 1), // 45px from boss (<94px!)
      makeContract(2, 'ador', 1185, 420, 1),
      makeContract(3, 'sandor', 1230, 338, -1),
      makeContract(4, 'hulk', 1230, 444, -1),
      makeContract(5, 'kuruta', 1230, 390, -1), // 10px from boss (<94px!)
      makeContract(6, 'louise', 1056, 336, 1),
      makeContract(7, 'echeverria', 1052, 444, 1),
    ];
    ellipseSpy.mockClear();
    curveSpy.mockClear();
    layer.sync(wallFields, 61, false, [wallEnemy]);
    const wallSprites = layer.root.children.map((node) => node.children.find((c) => c instanceof Sprite && c.visible) as Sprite);
    wallFields.forEach((f, idx) => {
      const spr = wallSprites[idx]!;
      expect(spr.x).toBe(f.x);
      expect(spr.y).toBe(f.y);
      expect(Math.abs(spr.scale.x)).toBe(1);
      expect(spr.scale.y).toBe(1);
    });
    expect(ellipseSpy).not.toHaveBeenCalled();
    expect(curveSpy).not.toHaveBeenCalled();
    expect(layer.companionBounds).toHaveLength(7);

    // Solo melee summon right next to boss (20px away) must never sky-lift
    ellipseSpy.mockClear();
    curveSpy.mockClear();
    layer.sync([makeContract(1, 'hoder', 1200, 390, 1)], 62, false, [wallEnemy]);
    const soloSprite = layer.root.children[0]!.children.find((c) => c instanceof Sprite && c.visible) as Sprite;
    expect(soloSprite.x).toBe(1200);
    expect(soloSprite.y).toBe(390);
    expect(soloSprite.scale.y).toBe(1);
    expect(ellipseSpy).not.toHaveBeenCalled();
    expect(curveSpy).not.toHaveBeenCalled();
    expect(layer.companionBounds).toEqual([{ left: 1200 - 48, right: 1200 + 48, top: 390 - 102, bottom: 390 }]);

    // 3. Legacy V34 3px micro-overlap still automatically fans out with distinct sprite coordinates, tethers & 7 companionBounds
    const microStack = ['hoder', 'ador', 'sandor', 'hulk', 'louise', 'echeverria', 'kuruta'].map((name, i) =>
      makeContract(i + 1, name, 555 + (i % 3), 360 + (i % 2), 1),
    );
    ellipseSpy.mockClear();
    curveSpy.mockClear();
    layer.sync(microStack, 63, false, [{ x: 580, y: 360, hp: 100 }]);
    const stackedSprites = layer.root.children.map((node) => node.children.find((c) => c instanceof Sprite && c.visible) as Sprite);
    expect(new Set(stackedSprites.map((s) => `${s.x},${s.y}`)).size).toBe(7);
    expect(stackedSprites.every((s) => s.scale.y < 1)).toBe(true);
    expect(ellipseSpy).toHaveBeenCalledTimes(7);
    expect(curveSpy).toHaveBeenCalledTimes(7);
    expect(layer.companionBounds).toHaveLength(7);

    // Simplified mode still hides sprites and clears companionBounds
    layer.sync(openFields, 64, true, [openEnemy]);
    expect(layer.companionBounds).toHaveLength(0);

    ellipseSpy.mockRestore();
    curveSpy.mockRestore();
    layer.destroy();
    loader.dispose();
  });

  it('distinguishes V35 mobile machines from spirits and resolves a stationary vortex from the VFX catalog', async () => {
    const { loader, decode } = setup();
    const layer = new FieldArtLayer(loader);
    const robot = new Texture({ source: new TextureSource({width:48,height:64}) });
    const drone = new Texture({ source: new TextureSource({width:64,height:40}) });
    layer.setSheetLoader(loader,new Map([['robot',robot],['drone',drone]]));
    const field = { id:1,x:230,y:340,radius:120,team:'player',kind:'summon_ai',ageTicks:8,
      totalTicks:100,remainingTicks:92,vfxType:'summons_mech_atlas',dedupeKey:'mechanic_rx78' } as const;
    const sprite = () => layer.root.children[0]!.children.find(c=>c instanceof Sprite) as Sprite;
    layer.sync([field],8);
    expect(sprite().texture).toBe(robot);
    layer.sync([{ ...field,dedupeKey:'mechanic_g_series',kind:'moving_orb' }],8);
    expect(sprite().texture).toBe(drone);
    expect(sprite().y).toBeLessThan(field.y);
    const vortex = {...field,dedupeKey:'el_black_hole',kind:'hazard_zone',vfxType:'suction_vortex_loop'} as const;
    layer.sync([vortex],8,true);
    expect(sprite().visible).toBe(false);
    expect(decode).not.toHaveBeenCalled();
    layer.sync([vortex],8);
    const sheet = await loader.loadVfxSheet('suction_vortex_loop');
    expect(decode).toHaveBeenCalledTimes(1);
    layer.sync([vortex],9);
    expect(sheet!.frames).toContain(sprite().texture);
    expect(sprite().width).toBeCloseTo(field.radius*2);
    expect(sprite().tint).toBe(0xb166ff);
    layer.destroy();
    loader.dispose();
    robot.destroy(true);
    drone.destroy(true);
  });

  it('uses translated statuses and logic-driven rock fractures, then falls back when simplified', async () => {
    const { loader } = setup();
    const overlay = new StatusOverlayRenderer(loader);
    const ctx = { entityUid: 1, x: 0, y: 0, z: 0, hurtboxHalfW: 30, hurtboxHeight: 96, criticalTellActive: true };
    const cases = [
      ['petrify', 'petrify_shell', 0, 180], ['petrify', 'petrify_shell', 1, 120],
      ['petrify', 'petrify_shell', 2, 18], ['petrify', 'petrify_shell', 3, 2],
      ['immobilize', 'immobilize_chains', 2, 100], ['sleep', 'sleep_zzz', 1, 100],
      ['poison', 'poison_bubble', 2, 100], ['poison', 'spark_crack', 3, 100],
      ['bleeding', 'oil_leak', 2, 100], ['confusion', 'confusion_swirl', 2, 100],
    ] as const;
    const visible = () => overlay.root.children.filter(child => child instanceof Sprite && child.visible) as Sprite[];
    for (const [type, id, frame, remainingTicks] of cases) {
      const sheet = await loader.loadStatusOverlay(id);
      const statuses = [{ type, remainingTicks, freezeHitCount: frame === 1 ? 1 : 0,
        translatedFrom: id === 'oil_leak' || id === 'spark_crack' ? type : undefined }];
      const stack = overlay.sync({ ...ctx, tick: 10, statuses });
      if (type === 'poison') expect(stack.effectiveLutPreset).toBe(id === 'spark_crack' ? 'normal' : 'status_poison');
      expect(visible()).toHaveLength(1);
      expect(visible()[0]!.texture).toBe(sheet!.frames[frame]);
      expect(visible()[0]!.alpha).toBeLessThanOrEqual(.35);
      overlay.sync({ ...ctx, tick: 11, statuses, simplifiedEffects: true });
      expect(visible()).toHaveLength(0);
    }
    overlay.destroy();
    loader.dispose();
  });

  it('resolves the legacy EZ-8 device via the bomb cell and falls back when simplified', async () => {
    const { loader } = setup();
    const atlas = await loader.loadFieldSheet('summons_mech_atlas');
    const art = new WorldArt();
    art.objects.set('kiln-mine', Texture.EMPTY);
    vi.spyOn(art.v34Sheets, 'getFieldSheet').mockImplementation(id => loader.getFieldSheet(id));
    expect(art.timedBombArt.texture).toBe(atlas!.frames[1]);
    expect(art.timedBombArt.foot).toBe(.88);
    expect(art.timedBombArt.height * 72 / 192).toBeCloseTo(29);
    loader.setSimplifiedEffects(true);
    expect(art.timedBombArt).toEqual({ texture: Texture.EMPTY, height: 29, foot: 1 });
    art.destroy();
    loader.dispose();
  });

  it('uses the VFX sheet once per channel, projectile and grab instead of playing both tiers', async () => {
    const { loader, decode } = setup();
    const projectiles = new ProjectileArtLayer(loader);
    const orb = { id: 1, x: 240, y: 340, z: 0, facing: 1, bounds: { xMin: 180, xMax: 300, yMin: 310, yMax: 370,
      zMin: 0, zMax: 80 }, shape: 'orb', skillId: 'asura_w', vfxType: 'wave_orb_loop', ageTicks: 6, totalTicks: 64 } as const;
    projectiles.sync([orb], 6, true);
    expect(decode).not.toHaveBeenCalled();
    projectiles.sync([orb], 6);
    expect(decode).toHaveBeenCalledTimes(1);
    const sheet = await loader.loadVfxSheet('wave_orb_loop');
    projectiles.sync([orb], 7);
    const sprite = projectiles.root.children[0]!.children.find(c => c instanceof Sprite) as Sprite;
    expect(sprite.texture).toBe(sheet!.frames[2]);
    const original = sprite.tint;
    projectiles.sync([{ ...orb, skillId: 'el_void' }], 7);
    expect(sprite.tint).not.toBe(original);
    const beam = await loader.loadVfxSheet('laser_beam_sheet');
    projectiles.sync([{ ...orb, vfxType: 'laser_beam_sheet', shape: 'rect', tierRow: 'charged', facing: -1 }], 8);
    expect(sprite.texture).toBe(beam!.frames[7]);
    expect(sprite.scale.x).toBeLessThan(0);
    expect(sprite.x + sprite.width * sprite.anchor.x).toBeCloseTo(orb.bounds.xMax);
    projectiles.destroy();

    const cast = new CastArt();
    const base = new SkillPrimitiveRuntime().getCastVisualSnapshot();
    const params = { loader, sub: 'katana' as const, facing: 1, handX: 22, handY: -60, pose: 0,
      sheet: { frames: [], palms: [], grips: [] }, z: 0, stature: 1, tick: 6, simplifiedEffects: false };
    for (const [job, vfxType, tint] of [['launcher', 'flamethrower_cone', 0xffffff], ['berserker', 'suction_vortex_loop', 0xff3b4d],
      ['monk', 'suction_vortex_loop', 0x52c8ff], ['avenger', 'suction_vortex_loop', 0xb166ff]] as const) {
      const loaded = await loader.loadVfxSheet(vfxType);
      const castVisual = { ...base, active: true, channelState: { active: true, vfxType, phase: 'loop' as const,
        elapsedTicks: 6, minLoopTicks: 1, maxLoopTicks: 60, tapLevel: 0 } };
      cast.syncV34Primitives({ ...params, job, castVisual });
      const spr = cast.front.children.find(c => c instanceof Sprite && c.visible) as Sprite;
      expect(spr.texture).toBe(loaded!.frames[2]);
      expect(spr.tint).toBe(tint);
      cast.syncV34Primitives({ ...params, job, castVisual, simplifiedEffects: true });
      expect(spr.visible).toBe(false);
    }
    cast.front.destroy({ children: true });
    cast.back.destroy({ children: true });

    const art = new WorldArt();
    const grab = await loader.loadVfxSheet('grab_slam_and_cannon');
    vi.spyOn(art.v34Sheets, 'getVfxSheet').mockReturnValue(grab);
    const spells = new WorldSpells(art);
    const player = { x: 300, y: 310, z: 0, facing: 1 as const };
    for (const [offset, type] of [[0, 'grab_confirm'], [4, 'grab_cannon']] as const) {
      const start = offset * 3;
      expect(spells.ingest([{ type, tick: start }], 'grappler', [], player)).toHaveLength(0);
      for (let i = 0; i < 4; i++) {
        spells.sync(start + i * 2);
        const stamp = spells.root.children.filter(c => c instanceof Sprite && c.visible) as Sprite[];
        expect(stamp).toHaveLength(1);
        expect(stamp[0]!.texture).toBe(grab!.frames[offset + i]);
      }
      spells.sync(start + 8);
    }
    spells.destroy();
    art.destroy();
    loader.dispose();
  });
});

describe('WS-E · Freeze Visual Lock, Status Overlay Renderer & Shatter Splash Ring', () => {
  it('locks frozen/petrified pose across duration refresh and runs BEFORE airborne lift/fall in enemyPose', () => {
    const cache = new FrozenVisualLockCache<string>();
    const first = cache.acquireOrCapture({
      sessionKey: 'room_A',
      entityUid: 7,
      statusType: 'freeze',
      frozenAtTick: 100,
      facing: 1,
      capturedTick: 100,
      bodyTexture: 'frame_windup',
      poseFrameIndex: 2,
    });
    // Refresh with same frozenAtTick keeps original frame & facing!
    const refreshed = cache.acquireOrCapture({
      sessionKey: 'room_A',
      entityUid: 7,
      statusType: 'freeze',
      frozenAtTick: 100,
      facing: -1,
      capturedTick: 140,
      bodyTexture: 'frame_fall',
      poseFrameIndex: 9,
    });
    expect(refreshed).toBe(first);
    expect(refreshed.bodyTexture).toBe('frame_windup');
    expect(refreshed.facing).toBe(1);

    // Airborne enemy with lockedPose stays frozen in windup instead of switching to lift/fall!
    const airEnemy = {
      state: 'airborne' as const,
      aiState: 'idle',
      aiTick: 0,
      hitstopTicks: 0,
      downedTicks: 0,
      z: 110,
      vz: 240,
      toughness: {
        current: 100,
        max: 100,
        phase: 'active' as const,
        phaseRemainingTicks: 0,
        groggyDurationTicks: 300,
        refillLockTicks: 180,
        berserkValue: 0,
        berserkThreshold: 100,
        breakCount: 0,
      },
      statuses: [{ type: 'freeze', remainingTicks: 60 }],
    };
    expect(enemyPose(airEnemy, 120, 30, undefined, 'windup')).toBe('windup');
    expect(enemyPose(airEnemy, 120, 30)).toBe('lift');

    // Grabbed enemy resolves cleanly
    expect(enemyPose({ ...airEnemy, state: 'grabbed', z: 50 }, 120, 30)).toBe('lift');
    expect(enemyPose({ ...airEnemy, state: 'grabbed', z: 0 }, 120, 30)).toBe('stagger');

    // Release & clearSession clean up properly
    expect(cache.release('room_A', 7)).toBe(true);
    expect(cache.size).toBe(0);
    cache.acquireOrCapture({
      sessionKey: 'room_B',
      entityUid: 9,
      statusType: 'petrify',
      frozenAtTick: 200,
      facing: -1,
      capturedTick: 200,
    });
    cache.clearSession('room_B');
    expect(cache.size).toBe(0);
  });

  it('guards framePeriodTicks=0 against division-by-zero for freeze_cage & asura_wave_charge and maps all 13 badges by key', () => {
    const cageSpec = STATUS_OVERLAY_MANIFEST.overlays.freeze_cage!;
    expect(cageSpec.framePeriodTicks).toBe(0);
    expect(resolveFreezeCageFrameIndex({ frozenAtTick: 100, freezeHitCount: 0, freezeBreakThreshold: 5 }, 102)).toBe(0);
    expect(resolveFreezeCageFrameIndex({ frozenAtTick: 100, freezeHitCount: 0, freezeBreakThreshold: 5 }, 110)).toBe(1);
    expect(resolveFreezeCageFrameIndex({ frozenAtTick: 100, freezeHitCount: 2, freezeBreakThreshold: 5 }, 115)).toBe(2);
    expect(resolveFreezeCageFrameIndex({ frozenAtTick: 100, freezeHitCount: 4, freezeBreakThreshold: 5 }, 120)).toBe(3);
    expect(Number.isNaN(resolveOverlayFrameIndex(cageSpec, 99, 2))).toBe(false);
    expect(resolveOverlayFrameIndex(cageSpec, 99, 2)).toBe(2);

    const chargeSpec = VFX_SHEET_MANIFEST.entries.asura_wave_charge!;
    expect(chargeSpec.framePeriodTicks).toBe(0);
    expect(selectChargeVfxFrameIndex(chargeSpec, 0.05, 0)).toBe(0);
    expect(selectChargeVfxFrameIndex(chargeSpec, 0.45, 0)).toBe(1);
    expect(selectChargeVfxFrameIndex(chargeSpec, 0.9, 1)).toBe(2);
    expect(selectChargeVfxFrameIndex(chargeSpec, 1.0, 2)).toBe(3);

    const crescentSpec = VFX_SHEET_MANIFEST.entries.asura_wave_crescent!;
    expect(crescentSpec.framePeriodTicks).toBe(2);
    expect(selectVfxSheetFrameIndex(crescentSpec, 0, 0, { tierRow: 'instant' })).toBe(0);
    expect(selectVfxSheetFrameIndex(crescentSpec, 0, 1, { tierRow: 'charged' })).toBe(4);
    expect(selectVfxSheetFrameIndex(crescentSpec, 4, 1, { tierRow: 'charged' })).toBe(6);
    expect(selectVfxSheetFrameIndex(crescentSpec, 6, 1, { tierRow: 'charged' })).toBe(7);

    // All 13 statuses resolve via key name (including confusion!)
    for (const statusKey of ALL_THIRTEEN_STATUS_TYPES) {
      expect(getStatusBadgeIndex(statusKey)).toBeGreaterThanOrEqual(0);
    }
    expect(getStatusBadgeIndex('confusion')).toBe(12);
    expect(getStatusBadgeIndex('unknown_status')).toBe(-1);
  });

  it('clamps overlay alpha <= 0.35 during critical tells, computes ±2px tremble, and renders all 13 statuses procedurally', () => {
    expect(computeStatusOverlayAlpha(0.95, true)).toBeLessThanOrEqual(0.35);
    expect(computeStatusOverlayAlpha(0.95, false)).toBeCloseTo(0.95);
    expect(computeStatusTrembleDx(50, 50, false)).toBe(2);
    expect(computeStatusTrembleDx(51, 50, false)).toBe(-2);
    expect(computeStatusTrembleDx(54, 50, false)).toBe(0);
    expect(computeStatusTrembleDx(50, 50, true)).toBe(0);

    const renderer = new StatusOverlayRenderer();
    // Render every single one of the 13 statuses + mechanical translatedFrom variants without throwing
    for (const st of ALL_THIRTEEN_STATUS_TYPES) {
      const stack = renderer.sync({
        entityUid: 1,
        tick: 42,
        x: 320,
        y: 410,
        z: 0,
        hurtboxHalfW: 32,
        hurtboxHeight: 96,
        statuses: [
          {
            type: st,
            remainingTicks: 120,
            stacks: 3,
            remainingTriggers: 5,
            translatedFrom: st === 'bleeding' || st === 'poison' ? st : undefined,
            frozenAtTick: 30,
            freezeHitCount: 2,
            freezeBreakThreshold: 5,
            struggleHint: '连按方向键挣脱!',
          },
        ],
        criticalTellActive: true,
        isPlayer: true,
        lastStrugglePulseTick: 41,
      });
      expect(stack.allEntries).toHaveLength(1);
      expect(stack.allEntries[0]?.spec.type).toBe(st);
    }

    // Multi-instance poison stack aggregation
    const multiPoison = resolveV34StatusStack([
      { type: 'poison', remainingTicks: 60, stacks: 2 },
      { type: 'poison', remainingTicks: 90, stacks: 3 },
    ]);
    expect(multiPoison.activeDots[0]?.stacks).toBe(5);
    expect(multiPoison.effectiveLutPreset).toBe('status_poison');

    renderer.destroy();
  });

  it('draws shatter_reaction splash ring ONLY when radiusPx > 0', () => {
    const ellipseSpy = vi.spyOn(Graphics.prototype, 'ellipse');
    const layer = new StatusShatterLayer();

    // Case 1: radiusPx = 0 -> only 1 ellipse call (core shard ring), NO splash ring!
    ellipseSpy.mockClear();
    layer.ingest([{ tick: 10, x: 400, y: 420, z: 50, vfxType: 'heavy_shatter', radiusPx: 0 }]);
    layer.sync(12, false);
    const callsWithoutSplash = ellipseSpy.mock.calls.length;
    expect(callsWithoutSplash).toBe(1);

    // Case 2: radiusPx = 120 -> draws 2 splash boundary ellipses + 1 core shard ellipse = 3!
    layer.clear();
    ellipseSpy.mockClear();
    layer.ingest([{ tick: 20, x: 400, y: 420, z: 50, vfxType: 'heavy_shatter', radiusPx: 120 }]);
    layer.sync(22, false);
    const callsWithSplash = ellipseSpy.mock.calls.length;
    expect(callsWithSplash).toBe(3);

    // Expires cleanly
    layer.sync(60, false);
    expect(layer.activeCount).toBe(0);

    layer.destroy();
    ellipseSpy.mockRestore();
  });
});

describe('WS-E · BasicPoseFallback (16 Slots, Slot 15 Hide Weapon, Slide 46px & LocalDuel)', () => {
  it('resolves all 16 action-ext slots, enforces slot 15 weaponVisible=false, and keeps gunner slide height at 46px', () => {
    const cases: Array<{ expectedIdx: number; input: Parameters<typeof resolveBasicActionPose>[0] }> = [
      { expectedIdx: 0, input: { job: 'asura', state: 'jump', facing: 1, z: 10, vz: 200, tick: 10, rawTick: 1, isBackstep: true } },
      { expectedIdx: 1, input: { job: 'asura', state: 'jump', facing: 1, z: 24, vz: 0, tick: 16, rawTick: 8, isBackstep: true } },
      { expectedIdx: 2, input: { job: 'weapon_master', state: 'skill', facing: 1, z: 18, vz: -20, tick: 20, actionId: 'backstep_attack_slayer', rawTick: 2, totalTicks: 14 } },
      { expectedIdx: 3, input: { job: 'weapon_master', state: 'skill', facing: 1, z: 12, vz: -40, tick: 25, actionId: 'backstep_attack_slayer', rawTick: 7, totalTicks: 14 } },
      { expectedIdx: 4, input: { job: 'weapon_master', state: 'skill', facing: 1, z: 90, vz: -60, tick: 30, actionId: 'air_z_slayer', rawTick: 2, totalTicks: 18, startZ: 100 } },
      { expectedIdx: 5, input: { job: 'weapon_master', state: 'skill', facing: 1, z: 0, vz: 0, tick: 38, actionId: 'air_z_slayer', rawTick: 11, totalTicks: 18, startZ: 120 } },
      { expectedIdx: 6, input: { job: 'ranger', state: 'skill', facing: 1, z: 0, vz: 0, tick: 40, actionId: 'dash_attack_gunner', rawTick: 1, totalTicks: 22, isGunnerSlide: true } },
      { expectedIdx: 7, input: { job: 'ranger', state: 'skill', facing: 1, z: 0, vz: 0, tick: 44, actionId: 'dash_attack_gunner', rawTick: 6, totalTicks: 22, isGunnerSlide: true } },
      { expectedIdx: 8, input: { job: 'ranger', state: 'skill', facing: 1, z: 0, vz: 0, tick: 49, actionId: 'dash_attack_gunner', rawTick: 12, totalTicks: 22, isGunnerSlide: true } },
      { expectedIdx: 9, input: { job: 'ranger', state: 'skill', facing: 1, z: 0, vz: 0, tick: 55, actionId: 'dash_attack_gunner', rawTick: 18, totalTicks: 22, isGunnerSlide: true } },
      { expectedIdx: 10, input: { job: 'weapon_master', state: 'guard', facing: 1, z: 0, vz: 0, tick: 60, guardActive: true, guardTicks: 10 } },
      { expectedIdx: 11, input: { job: 'weapon_master', state: 'guard', facing: 1, z: 0, vz: 0, tick: 62, parryActive: true, parryAgeTicks: 2 } },
      { expectedIdx: 12, input: { job: 'asura', state: 'skill', facing: 1, z: 0, vz: 0, tick: 70, chargeRatio: 0.7, chargeTier: 1 } },
      { expectedIdx: 13, input: { job: 'launcher', state: 'skill', facing: 1, z: 0, vz: 0, tick: 80, channelState: { active: true, phase: 'loop' } } },
      { expectedIdx: 14, input: { job: 'weapon_master', state: 'skill', facing: -1, z: 0, vz: 0, tick: 90, rekkaTurned: true, rekkaStageTick: 2 } },
      { expectedIdx: 15, input: { job: 'striker', state: 'downed', facing: 1, z: 0, vz: 0, tick: 100, downedBounceAgeTicks: 3 } },
    ];

    const backGfx = new Graphics();
    const frontGfx = new Graphics();
    for (const c of cases) {
      const fallback = resolveBasicActionPose(c.input, { hasActionExtSheet: false });
      expect(fallback.matched).toBe(true);
      expect(fallback.extFrameIndex).toBe(c.expectedIdx);
      expect(fallback.actionKey).toBe(ACTION_EXT_ORDER[c.expectedIdx]);
      expect(fallback.useActionExtSheet).toBe(false);
      drawBasicPoseFallbackVfx(backGfx, frontGfx, fallback, { z: c.input.z, tick: c.input.tick, chargeTier: c.input.chargeTier });
    }

    // Gunner slide active frames match 46px low hurtbox height
    const slideActive = resolveBasicActionPose(cases[7]!.input, { hasActionExtSheet: false });
    expect(slideActive.visualHeightPx).toBe(46);
    expect(slideActive.proceduralCue).toBe('slide_friction');

    const stomp = resolveBasicActionPose({ job: 'striker', state: 'skill', facing: 1, z: 45, vz: 340,
      hasHit: true, tick: 35, actionId: 'air_z_striker', rawTick: 3, totalTicks: 18 }, { hasActionExtSheet: true });
    expect(stomp).toMatchObject({ extFrameIndex: 5, proceduralCue: 'air_z_eagle_dive', useActionExtSheet: true });

    // Guard vs Parry distinct visual cues
    expect(resolveBasicActionPose(cases[10]!.input).proceduralCue).toBe('guard_shield');
    expect(resolveBasicActionPose(cases[11]!.input).proceduralCue).toBe('parry_flash');

    // Slot 15 ALWAYS hides weapon in BOTH fallback and action-ext sheet modes
    const strikerEntry = ACTION_EXT_MANIFEST.sheets.striker!;
    expect(validateActionExtJobEntry(strikerEntry).valid).toBe(true);
    const bounceWithSheet = resolveBasicActionPose(cases[15]!.input, {
      actionExtEntry: strikerEntry,
      hasActionExtSheet: true,
    });
    expect(bounceWithSheet.useActionExtSheet).toBe(true);
    expect(bounceWithSheet.weaponVisible).toBe(false);

    // Invalid entry with slot 15 weaponVisible=true is rejected by validator
    const badEntry = {
      ...strikerEntry,
      frames: strikerEntry.frames.map((f, i) => (i === 15 ? { ...f, weaponVisible: true } : f)),
    };
    expect(validateActionExtJobEntry(badEntry).valid).toBe(false);

    // Air Z impact scale clamps to [0.85, 1.35]
    expect(computeAirZImpactScale(20)).toBe(0.85);
    expect(computeAirZImpactScale(110)).toBe(1.0);
    expect(computeAirZImpactScale(240)).toBe(1.35);

    // LocalDuel single-pass backstep transform
    const duelBackstep = computeDuelCanvasBasicPoseTransform({
      job: 'weapon_master',
      state: 'jump',
      facing: -1,
      z: 16,
      vz: 80,
      tick: 12,
      rawTick: 6,
      isBackstep: true,
    });
    expect(duelBackstep).not.toBeNull();
    expect(duelBackstep?.rotationRad).toBeCloseTo(-0.18);
    expect(duelBackstep?.extFrameIndex).toBe(1);

    // Protection bars normalize both 0..100 percentages and 0..1 ratios cleanly
    const protGfx = new Graphics();
    drawProtectionAndReboundIndicators(
      protGfx,
      {
        airbornePct: 55,
        standingPct: 0.4,
        downedPct: 100,
        downedTriggered: true,
        quickReboundInvulnRemainingTicks: 45,
        quickReboundInvulnMaxTicks: 90,
      },
      300,
      400,
      0,
      true,
    );
    backGfx.destroy();
    frontGfx.destroy();
    protGfx.destroy();
  });
});

describe('WS-E · ProjectileArtLayer, FieldArtLayer, BlindVignette & CriticalOverlayLayer', () => {
  it('manages projectile & field node lifecycles independently from VfxPriorityPool(54)', () => {
    const pool = new VfxPriorityPool(54);
    const projLayer = new ProjectileArtLayer();
    const fieldLayer = new FieldArtLayer();

    projLayer.sync(
      [
        {
          id: 1,
          x: 420,
          y: 410,
          z: 30,
          facing: 1,
          bounds: { xMin: 360, xMax: 480, yMin: 370, yMax: 450, zMin: 0, zMax: 90 },
          shape: 'crescent',
          vfxType: 'asura_wave_crescent',
          tier: 1,
          tierRow: 'charged',
          ageTicks: 4,
          totalTicks: 30,
        },
        {
          id: 2,
          x: 520,
          y: 420,
          z: 0,
          facing: 1,
          bounds: { xMin: 400, xMax: 680, yMin: 390, yMax: 450, zMin: 0, zMax: 120 },
          shape: 'ground_column_chain',
          vfxType: 'asura_ice_columns',
          ageTicks: 10,
          totalTicks: 45,
          columns: [
            { index: 0, x: 440, y: 420, ageTicks: 10, durationTicks: 20, halfW: 32, halfY: 22 },
            { index: 1, x: 520, y: 420, ageTicks: 4, durationTicks: 20, halfW: 32, halfY: 22 },
          ],
        },
      ],
      100,
      false,
    );
    expect(projLayer.activeNodeCount).toBe(2);

    fieldLayer.sync(
      [
        {
          id: 10,
          kind: 'aura_zone',
          x: 350,
          y: 430,
          radius: 120,
          team: 'player',
          dedupeKey: 'sb_kazan',
          ageTicks: 5,
          remainingTicks: 300,
          totalTicks: 360,
        },
        {
          id: 11,
          kind: 'aura_zone',
          x: 500,
          y: 430,
          radius: 120,
          team: 'player',
          dedupeKey: 'sb_saya',
          ageTicks: 5,
          remainingTicks: 12,
          totalTicks: 360,
        },
      ],
      100,
      false,
    );
    expect(fieldLayer.activeNodeCount).toBe(2);
    // Pool untouched (strict isolation from VfxPriorityPool(54)!)
    expect(pool.getActiveStandardCount()).toBe(0);

    // Distinct Soul Bender 4 ghost colors + Vajra + Six Paths
    expect(resolveFieldSemanticColor({ dedupeKey: 'sb_kazan', kind: 'aura_zone', team: 'player' })).toBe(0xe83b4a);
    expect(resolveFieldSemanticColor({ dedupeKey: 'sb_bremen', kind: 'aura_zone', team: 'player' })).toBe(0x4fe37b);
    expect(resolveFieldSemanticColor({ dedupeKey: 'sb_saya', kind: 'aura_zone', team: 'player' })).toBe(0x62d8ff);
    expect(resolveFieldSemanticColor({ dedupeKey: 'sb_rhasa', kind: 'aura_zone', team: 'player' })).toBe(0xb166ff);
    expect(resolveFieldSemanticColor({ dedupeKey: 'asura_vajra', kind: 'aura_zone', team: 'player' })).toBe(0xffd875);
    expect(resolveFieldSemanticColor({ dedupeKey: 'kun_six_paths', kind: 'shadow_recorder', team: 'player' })).toBe(0xff7a3d);

    // Pruning & cleanup
    projLayer.sync([], 150, false);
    fieldLayer.clear();
    expect(projLayer.activeNodeCount).toBe(0);
    expect(fieldLayer.activeNodeCount).toBe(0);
    projLayer.destroy();
    fieldLayer.destroy();
  });

  it('enforces 240px/0.72 blind spotlight, simplified frame mode, and CriticalOverlayLayer camera alignment', () => {
    const offSpec = computeBlindVignetteSpec({
      active: false,
      remainingTicks: 0,
      playerWorldX: 500,
      playerWorldY: 420,
      playerZ: 0,
    });
    expect(offSpec.visible).toBe(false);

    const blindLayer = new BlindVignetteLayer();
    const onSpec = blindLayer.sync({
      active: true,
      remainingTicks: 120,
      playerWorldX: 800,
      playerWorldY: 420,
      playerZ: 20,
      worldOffsetX: -200,
      simplifiedEffects: false,
    });
    expect(onSpec.visible).toBe(true);
    expect(onSpec.clearRadiusPx).toBe(BLIND_CLEAR_RADIUS_PX);
    expect(onSpec.outerAlpha).toBeCloseTo(BLIND_OUTER_ALPHA);
    expect(onSpec.centerX).toBe(600);
    expect(onSpec.mode).toBe('radial_cutout');

    const simpleSpec = blindLayer.sync({
      active: true,
      remainingTicks: 6,
      playerWorldX: 400,
      playerWorldY: 400,
      playerZ: 0,
      simplifiedEffects: true,
    });
    expect(simpleSpec.mode).toBe('simplified_frame');
    expect(simpleSpec.outerAlpha).toBeCloseTo(BLIND_OUTER_ALPHA * 0.5);

    const critLayer = new CriticalOverlayLayer();
    critLayer.sync({
      active: true,
      worldOffsetX: -200,
      tick: 60,
      highContrast: true,
      telegraphs: [
        {
          id: 1,
          x: 640,
          y: 420,
          halfW: 90,
          halfY: 36,
          shape: 'rect',
          style: 'solid_danger',
          icon: 'fist',
          progress: 0.75,
          label: '重拳',
        },
      ],
      actorTells: [
        { x: 700, y: 420, z: 0, hurtboxHalfW: 40, hurtboxHeight: 110, kind: 'counter_white_flash' },
        { x: 760, y: 420, z: 0, hurtboxHalfW: 40, hurtboxHeight: 110, kind: 'reflect_shield' },
        { x: 800, y: 420, z: 0, hurtboxHalfW: 40, hurtboxHeight: 110, kind: 'agnes_eye' },
        { x: 840, y: 420, z: 0, hurtboxHalfW: 40, hurtboxHeight: 110, kind: 'berserk_push', radiusPx: 180, progress: 0.6 },
      ],
    });
    expect(critLayer.root.visible).toBe(true);
    expect(critLayer.root.position.x).toBe(-200);

    critLayer.sync({ active: false, worldOffsetX: 0, tick: 61, telegraphs: [], actorTells: [] });
    expect(critLayer.root.visible).toBe(false);

    blindLayer.destroy();
    critLayer.destroy();
  });
});

describe('WS-E · Palette LUT Non-Mutation, WorldSpells Single-Consumption & V34 Procedural Audio', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      // @ts-expect-error restoring undefined window in node test environment
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it('never mutates source RGBA buffers during palette LUT remapping', () => {
    const src = new Uint8ClampedArray([200, 120, 80, 255, 0, 0, 0, 0]);
    const copy = new Uint8ClampedArray(src);
    const frozen = remapRgbaBufferWithPaletteLut(src, 'status_freeze');
    const petrified = remapRgbaBufferWithPaletteLut(src, 'status_petrify');
    expect(src).toEqual(copy);
    expect(frozen[3]).toBe(255);
    expect(frozen[7]).toBe(0);
    expect(frozen[2]).toBeGreaterThan(frozen[0]!);
    expect(petrified).not.toEqual(frozen);
  });

  it('consumes shatter_reaction & status_struggle_pulse in WorldSpells without duplicating into remainder', () => {
    const art = new WorldArt();
    for (const key of ['guard', 'nova', 'shards', 'burst', 'slash'] as const) {
      art.brushes.set(key, Texture.EMPTY);
    }
    const spells = new WorldSpells(art);
    const events: CombatEvent[] = [
      { tick: 10, type: 'shatter_reaction', x: 400, y: 420, z: 50, vfxType: 'heavy_shatter', radiusPx: 120 },
      { tick: 10, type: 'status_struggle_pulse', playerHit: true, x: 300, y: 420, z: 0 },
      { tick: 10, type: 'guard_block', x: 300, y: 420, z: 40 },
      { tick: 10, type: 'parry_success', x: 300, y: 420, z: 40 },
      { tick: 10, type: 'grab_confirm', x: 350, y: 420, z: 40 },
      { tick: 10, type: 'grab_cannon', x: 380, y: 420, z: 40 },
      { tick: 10, type: 'charge_tier_up', x: 300, y: 420, z: 40 },
      { tick: 10, type: 'rekka_stage', x: 310, y: 420, z: 40, facing: 1 },
    ];
    const rest = spells.ingest(events, 'weapon_master', [], { x: 300, y: 420, z: 0, facing: 1 });
    expect(rest).toHaveLength(0);
    expect(spells.pool.getActiveStandardCount()).toBeGreaterThan(0);
    spells.destroy();
    art.destroy();
  });

  it('schedules & throttles all 6 V34 procedural SFX cues within headroom ceiling and respects mute', () => {
    const throttle = createAudioThrottleState();
    const burst: CombatEvent[] = [
      { tick: 10, type: 'boss_cue', text: 'windup_heavy' },
      { tick: 10, type: 'status_proc', text: '冰冻' },
      { tick: 10, type: 'status_proc', text: '感电' },
      { tick: 10, type: 'shatter_reaction', x: 500, y: 420, z: 50 },
      { tick: 10, type: 'charge_tier_up', x: 300, y: 420, z: 40 },
      { tick: 10, type: 'guard_block', x: 300, y: 420, z: 40 },
      { tick: 10, type: 'parry_success', x: 300, y: 420, z: 40 },
    ];
    const plan = planAudioTick(burst, throttle, 1000);
    expect(plan.bossCues).toHaveLength(1);
    expect(plan.specials.statusFreezeApply).toBe(true);
    expect(plan.specials.statusShatter).toBe(true);
    expect(plan.specials.statusShockProc).toBe(true);
    expect(plan.specials.chargeReady).toBe(true);
    expect(plan.specials.guardBlock).toBe(true);
    expect(plan.specials.parrySuccess).toBe(true);
    expect(plan.nominalEffectsPeak * plan.effectsGainScale).toBeLessThanOrEqual(EFFECTS_PEAK_CEILING + 1e-6);

    // Shock proc is throttled within NORMAL_HIT_THROTTLE_MS (28ms) and allowed after
    const throttledShock = planAudioTick([{ tick: 11, type: 'status_proc', text: '感电' }], throttle, 1010);
    expect(throttledShock.specials.statusShockProc).toBe(false);
    const allowedShock = planAudioTick(
      [{ tick: 13, type: 'status_proc', text: '感电' }],
      throttle,
      1000 + NORMAL_HIT_THROTTLE_MS + 2,
    );
    expect(allowedShock.specials.statusShockProc).toBe(true);

    // Verify WebAudio synthesis + mute silence via lightweight MockAudioContext
    let oscCount = 0;
    let bufCount = 0;
    class StubParam {
      value = 1;
      setValueAtTime() {}
      linearRampToValueAtTime() {}
      exponentialRampToValueAtTime() {}
      cancelScheduledValues() {}
    }
    class StubNode {
      connect(dest: unknown) {
        return dest;
      }
    }
    class StubAudioCtx {
      state = 'running';
      currentTime = 0;
      sampleRate = 44100;
      destination = new StubNode();
      createGain() {
        return Object.assign(new StubNode(), { gain: new StubParam() });
      }
      createBiquadFilter() {
        return Object.assign(new StubNode(), { type: 'lowpass', frequency: new StubParam(), Q: new StubParam() });
      }
      createOscillator() {
        oscCount += 1;
        return Object.assign(new StubNode(), {
          type: 'sine',
          frequency: new StubParam(),
          start() {},
          stop() {},
        });
      }
      createBuffer(_ch: number, len: number) {
        const data = new Float32Array(len);
        return { getChannelData: () => data };
      }
      createBufferSource() {
        bufCount += 1;
        return Object.assign(new StubNode(), { buffer: null, start() {}, stop() {} });
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
    }
    // @ts-expect-error minimal test AudioContext mock
    globalThis.window = { AudioContext: StubAudioCtx };

    const engine = new ArcadeAudioEngine();
    engine.muted = true;
    engine.handleEvents(burst, undefined, 2000);
    expect(oscCount).toBe(0);
    expect(bufCount).toBe(0);

    engine.muted = false;
    engine.handleEvents(burst, undefined, 2100);
    expect(oscCount).toBeGreaterThan(6);
    expect(bufCount).toBeGreaterThanOrEqual(2); // shatter crack noise + guard block click
    engine.dispose();
  });
});

describe('V34 Art Handoff Anti-Regression · Zero Residual Rectangles, Leaks & Double-Draws', () => {
  function makeLoader() {
    const specs = [
      ...Object.values(STATUS_OVERLAY_MANIFEST.overlays),
      STATUS_OVERLAY_MANIFEST.badges,
      ...Object.values(VFX_SHEET_MANIFEST.entries),
      ...Object.values(FIELD_SHEET_MANIFEST.entries),
    ];
    const decode = vi.fn(async (url: string) => {
      if (url.includes('/action-ext/')) {
        return new Texture({
          source: new TextureSource({ width: ACTION_EXT_SPEC.sheetWidth, height: ACTION_EXT_SPEC.sheetHeight }),
        });
      }
      const s = specs.find((grid) => '/' + grid.sheet === url);
      if (!s) throw new Error('Unexpected URL: ' + url);
      return new Texture({
        source: new TextureSource({ width: s.cellWidth * s.cols, height: s.cellHeight * s.rows }),
      });
    });
    return createPixiV34SheetLoader({ decode });
  }

  it('draws zero geometric polygon wedges or rects for Gunner slide, dash_slash, and air_z_dive', () => {
    const polySpy = vi.spyOn(Graphics.prototype, 'poly');
    const rectSpy = vi.spyOn(Graphics.prototype, 'rect');
    const backGfx = new Graphics();
    const frontGfx = new Graphics();

    const inputs = [
      // Gunner slide with action-ext sheet (ranger / launcher) AND fallback (mechanic / spitfire)
      { hasSheet: true, input: { job: 'ranger' as const, state: 'skill' as const, facing: 1 as const, z: 0, vz: 0, tick: 12, actionId: 'dash_attack_ranger', rawTick: 6, totalTicks: 22, isGunnerSlide: true } },
      { hasSheet: false, input: { job: 'mechanic' as const, state: 'skill' as const, facing: 1 as const, z: 0, vz: 0, tick: 12, actionId: 'dash_attack_mechanic', rawTick: 6, totalTicks: 22, isGunnerSlide: true } },
      // Melee dash_slash
      { hasSheet: true, input: { job: 'weapon_master' as const, state: 'skill' as const, facing: 1 as const, z: 0, vz: 0, tick: 18, actionId: 'dash_attack_weapon_master', rawTick: 6, totalTicks: 20 } },
      { hasSheet: false, input: { job: 'sword_master' as const, state: 'skill' as const, facing: 1 as const, z: 0, vz: 0, tick: 18, actionId: 'dash_attack_sword_master', rawTick: 6, totalTicks: 20 } },
      // Air Z dive startup
      { hasSheet: true, input: { job: 'weapon_master' as const, state: 'skill' as const, facing: 1 as const, z: 95, vz: -90, tick: 24, actionId: 'air_z_weapon_master', rawTick: 2, totalTicks: 18, startZ: 100 } },
      { hasSheet: false, input: { job: 'sword_master' as const, state: 'skill' as const, facing: 1 as const, z: 95, vz: -90, tick: 24, actionId: 'air_z_sword_master', rawTick: 2, totalTicks: 18, startZ: 100 } },
    ];

    for (const c of inputs) {
      polySpy.mockClear();
      rectSpy.mockClear();
      const entry = c.hasSheet ? ACTION_EXT_MANIFEST.sheets[c.input.job] ?? null : null;
      const pose = resolveBasicActionPose(c.input, { actionExtEntry: entry, hasActionExtSheet: c.hasSheet });
      drawBasicPoseFallbackVfx(backGfx, frontGfx, pose, { z: c.input.z, tick: c.input.tick });
      expect(polySpy).not.toHaveBeenCalled();
      expect(rectSpy).not.toHaveBeenCalled();
    }

    backGfx.destroy();
    frontGfx.destroy();
    polySpy.mockRestore();
    rectSpy.mockRestore();
  });

  it('skips legacy CastArt & cartridge ejection on Gunner slide and V34 primitive skills (zero double-draw)', async () => {
    const loader = makeLoader();
    const art = new WorldArt();
    for (const key of ['guard', 'nova', 'shards', 'burst', 'slash', 'bullet', 'muzzle'] as const) {
      art.brushes.set(key, Texture.EMPTY);
    }
    const fakeFrame = new Texture({ source: new TextureSource({ width: 192, height: 136 }) });
    const fakeSheet = {
      frames: Array.from({ length: 18 }, () => fakeFrame),
      palms: Array.from({ length: 18 }, () => fakeFrame),
      grips: Array.from({ length: 18 }, () => [16, -54] as const),
      cuff: Array.from({ length: 18 }, () => fakeFrame),
    };
    const rangerExt = await loader.loadActionExt('ranger');
    art.actors.set('ranger', { ...fakeSheet, actionExt: rangerExt });
    art.actors.set('asura', { ...fakeSheet });
    art.weapons.set('epic_wpn_ranger_fate_55', new Texture({ source: new TextureSource({ width: 64, height: 32 }) }));
    art.weapons.set('m1_wpn_iron_katana', new Texture({ source: new TextureSource({ width: 64, height: 32 }) }));
    art.objects.set('cartridge', new Texture({ source: new TextureSource({ width: 8, height: 8 }) }));
    const chargeSheet = await loader.loadVfxSheet('asura_wave_charge');
    vi.spyOn(art.v34Sheets, 'getActionExt').mockImplementation((job) => loader.getActionExt(job));
    vi.spyOn(art.v34Sheets, 'getVfxSheet').mockImplementation((id) => loader.getVfxSheet(id));

    const actor = new WorldActor(art);
    const legacySyncSpy = vi.spyOn(CastArt.prototype, 'sync');
    const slideSkill = dashAttackActionV34('ranger');

    // 1. Ranger slide: uses action-ext frame 7, skips legacy CastArt.sync, ejects 0 cartridges!
    actor.sync(
      {
        state: 'skill',
        facing: 1,
        x: 400,
        y: 410,
        vz: 0,
        hitstopTicks: 0,
        invulnTicks: 0,
        skillTick: 6,
        skillRawTotalTicks: slideSkill.timeline.totalTicks,
        skillEffectiveTotalTicks: slideSkill.timeline.totalTicks,
        activeSkill: slideSkill,
        buffs: [],
      },
      'ranger',
      'epic_wpn_ranger_fate_55',
      'revolver',
      20,
      { x: 400, y: 410, z: 0 },
      null,
      undefined,
      0,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      {
        basicAction: {
          actionId: slideSkill.id,
          rawTick: 6,
          totalTicks: slideSkill.timeline.totalTicks,
          hasHit: false,
          basicComboStep: 0,
          startZ: 0,
          isBackstep: false,
          isGunnerSlide: true,
          guardActive: false,
          guardTicks: 0,
          parryActive: false,
          parryAgeTicks: 999,
          downedBounceAgeTicks: 999,
          hurtboxHeight: 46,
        },
      },
    );
    expect(legacySyncSpy).not.toHaveBeenCalled();
    const visibleCartridges = actor.root.children.flatMap((c) => c.children).filter(
      (c) => c instanceof Sprite && c.visible && c.texture === art.objects.get('cartridge'),
    );
    expect(visibleCartridges).toHaveLength(0);

    // 2. Asura charge hold (`asura_h`): skips legacy CastArt.sync AND renders `asura_wave_charge.webp` once!
    legacySyncSpy.mockClear();
    const baseCv = new SkillPrimitiveRuntime().getCastVisualSnapshot();
    const fakeAsuraH = {
      ...slideSkill,
      id: 'asura_h',
      slotKey: 'H',
      isDashAttack: false,
    };
    actor.sync(
      {
        state: 'skill',
        facing: 1,
        x: 400,
        y: 410,
        vz: 0,
        hitstopTicks: 0,
        invulnTicks: 0,
        skillTick: 8,
        skillRawTotalTicks: 24,
        skillEffectiveTotalTicks: 24,
        activeSkill: fakeAsuraH,
        buffs: [],
      },
      'asura',
      'm1_wpn_iron_katana',
      'short_sword',
      30,
      { x: 400, y: 410, z: 0 },
      null,
      undefined,
      0,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      {
        castVisual: {
          ...baseCv,
          active: true,
          skillId: 'asura_h',
          slotKey: 'H',
          chargeRatio: 0.6,
          chargeTier: 1,
          chargeVfxType: 'asura_wave_charge',
        },
      },
    );
    expect(legacySyncSpy).not.toHaveBeenCalled();
    const visibleChargeSprites = actor.root.children.flatMap((c) => c.children).filter(
      (c) => c instanceof Sprite && c.visible && chargeSheet!.frames.includes(c.texture),
    );
    expect(visibleChargeSprites).toHaveLength(1);

    legacySyncSpy.mockRestore();
    art.destroy();
    loader.dispose();
  });

  it('routes all sword triple slashes, guards channel cross-talk, fixes fire orb tint & eliminates procedural rects', async () => {
    const loader = makeLoader();
    const rekkaSheet = await loader.loadVfxSheet('wm_triple_slash_arc');
    const orbSheet = await loader.loadVfxSheet('wave_orb_loop');
    const shatterSheet = await loader.loadStatusOverlay('freeze_shatter');

    // 1. CastArt.syncV34Primitives routes nv_triple_slash / step_basic_asura / wm_raging_dragon to wm_triple_slash_arc
    const cast = new CastArt();
    const baseCv = new SkillPrimitiveRuntime().getCastVisualSnapshot();
    const baseParams = {
      loader,
      sub: 'katana' as const,
      facing: 1,
      handX: 20,
      handY: -54,
      pose: 3,
      sheet: { frames: [], palms: [], grips: [] },
      z: 0,
      stature: 1,
      tick: 10,
      simplifiedEffects: false,
    };
    for (const skillId of ['nv_triple_slash', 'step_basic_asura', 'wm_raging_dragon'] as const) {
      cast.syncV34Primitives({
        ...baseParams,
        job: 'asura',
        castVisual: { ...baseCv, active: true, skillId, rekkaStageIndex: 1, rekkaStageTick: 2, rekkaTotalStages: 3 },
      });
      const spr = cast.front.children.find((c) => c instanceof Sprite && c.visible) as Sprite;
      expect(spr).toBeDefined();
      expect(rekkaSheet!.frames.includes(spr.texture)).toBe(true);
    }

    // 2. Channel cross-talk guard: rg_moving_shot (hand_fire_aim), rg_wild_shot (sword_dance_slash), ds_d (whip_lash)
    // must NOT draw the flamethrower trapezoid (quadraticCurveTo flame cone) or 260px laser beam poly!
    const polySpy = vi.spyOn(Graphics.prototype, 'poly');
    const rectSpy = vi.spyOn(Graphics.prototype, 'rect');
    const roundRectSpy = vi.spyOn(Graphics.prototype, 'roundRect');
    for (const [job, vfxType] of [
      ['ranger', 'hand_fire_aim'],
      ['demon_slayer', 'whip_lash'],
    ] as const) {
      polySpy.mockClear();
      rectSpy.mockClear();
      cast.syncV34Primitives({
        ...baseParams,
        job,
        castVisual: {
          ...baseCv,
          active: true,
          channelState: { active: true, phase: 'loop', elapsedTicks: 6, minLoopTicks: 1, maxLoopTicks: 40, tapLevel: 0, vfxType },
        },
      });
      expect(rectSpy).not.toHaveBeenCalled();
      // whip_lash uses bezierCurveTo (0 polygons); hand_fire_aim uses only tiny spark star at barrel (no trapezoid/beam)
      if (vfxType === 'whip_lash') expect(polySpy).not.toHaveBeenCalled();
    }

    // 3. Fire orb tint fix: el_lantern_firebomb & kun_f tint warm orange (0xff7a33), not ice blue (0x89caff)!
    const projLayer = new ProjectileArtLayer(loader);
    const orbBase = {
      id: 7,
      x: 320,
      y: 380,
      z: 20,
      facing: 1 as const,
      bounds: { xMin: 260, xMax: 380, yMin: 340, yMax: 420, zMin: 0, zMax: 80 },
      shape: 'orb' as const,
      ageTicks: 6,
      totalTicks: 40,
    };
    projLayer.sync([{ ...orbBase, skillId: 'el_lantern_firebomb', vfxType: 'meteor_rain' }], 6, false);
    const orbSpr = projLayer.root.children[0]!.children.find((c) => c instanceof Sprite) as Sprite;
    expect(orbSheet!.frames.includes(orbSpr.texture)).toBe(true);
    expect(orbSpr.tint).toBe(0xff7a33);
    projLayer.sync([{ ...orbBase, skillId: 'kun_f', vfxType: 'flame_pillar' }], 6, false);
    expect(orbSpr.tint).toBe(0xff7a33);

    // 4. Zero literal .rect()/.roundRect() in procedural fallbacks (ProjectileArtLayer rect, FieldArtLayer line_trap/turret/summon/shadow, vfxCatalog pillar/laser_beam)
    rectSpy.mockClear();
    roundRectSpy.mockClear();
    projLayer.sync([{ ...orbBase, shape: 'rect', skillId: 'launcher_d', vfxType: 'laser_beam_sheet' }], 6, true);
    const fieldLayer = new FieldArtLayer();
    fieldLayer.sync(
      [
        { id: 1, kind: 'line_trap', shape: 'rect', x: 300, y: 380, radius: 90, team: 'player', ageTicks: 4, remainingTicks: 60, totalTicks: 80 },
        { id: 2, kind: 'turret', x: 340, y: 380, radius: 60, team: 'player', ageTicks: 4, remainingTicks: 60, totalTicks: 80 },
        { id: 3, kind: 'summon_ai', x: 380, y: 380, radius: 60, team: 'player', ageTicks: 4, remainingTicks: 60, totalTicks: 80 },
        { id: 4, kind: 'shadow_recorder', x: 420, y: 380, radius: 60, team: 'player', ageTicks: 4, remainingTicks: 60, totalTicks: 80 },
      ],
      10,
      true,
    );
    const vfxGfx = new Graphics();
    drawProceduralVfxBurst(vfxGfx, getVfxSpec('blood_eruption'), 400, 400, 0, 0.3);
    drawProceduralVfxBurst(vfxGfx, getVfxSpec('true_awaken_laser'), 400, 400, 0, 0.3);
    expect(rectSpy).not.toHaveBeenCalled();
    expect(roundRectSpy).not.toHaveBeenCalled();

    // 5. StatusShatterLayer does NOT double-draw procedural shard polygons when freeze_shatter.webp is loaded!
    polySpy.mockClear();
    const shatterLayer = new StatusShatterLayer(loader);
    shatterLayer.ingest([{ tick: 10, x: 400, y: 420, z: 40, vfxType: 'heavy_shatter', radiusPx: 0 }], false);
    shatterLayer.sync(12, false);
    const activeShatterSprite = shatterLayer.root.children.find((c) => c instanceof Sprite && c.visible) as Sprite;
    expect(activeShatterSprite).toBeDefined();
    expect(shatterSheet!.frames.includes(activeShatterSprite.texture)).toBe(true);
    expect(polySpy).not.toHaveBeenCalled();

    // 6. WorldSpells consumes derived basic actions (even after p.activeSkill=null) & 扯技吸附! without leaking to vfxPool!
    const art = new WorldArt();
    for (const key of ['guard', 'nova', 'shards', 'burst', 'slash'] as const) art.brushes.set(key, Texture.EMPTY);
    vi.spyOn(art.v34Sheets, 'getStatusOverlay').mockImplementation((id) => loader.getStatusOverlay(id));
    vi.spyOn(art.v34Sheets, 'getVfxSheet').mockImplementation((id) => loader.getVfxSheet(id));
    await loader.loadStatusOverlay('parry_guard_burst');
    await loader.loadVfxSheet('air_z_impact_wave');
    const spells = new WorldSpells(art);
    const rest = spells.ingest(
      [
        { tick: 20, type: 'skill_cast', skillId: 'dash_attack_ranger', x: 300, y: 400, z: 0 },
        { tick: 21, type: 'hit', skillId: 'dash_attack_ranger', vfxType: 'slide_friction', x: 360, y: 400, z: 10 },
        { tick: 22, type: 'hit', skillId: 'air_z_weapon_master', vfxType: 'air_z_impact', x: 380, y: 400, z: 0 },
        { tick: 23, type: 'hit', text: '扯技吸附!', x: 390, y: 400, z: 20 },
        { tick: 24, type: 'guard_block', x: 300, y: 400, z: 40 },
        { tick: 25, type: 'parry_success', x: 300, y: 400, z: 40 },
      ],
      'ranger',
      [],
      { x: 300, y: 400, z: 0, facing: 1 },
    );
    expect(rest).toHaveLength(0);
    // Dedicated vfxCatalog mappings exist for derived basic vfxTypes (never generic FALLBACK_SPEC)
    expect(getVfxSpec('slide_friction').shape).toBe('slash_arc');
    expect(getVfxSpec('air_z_impact').radius).toBe(112);
    expect(getVfxSpec('magic_orb').shape).toBe('bloom');

    vfxGfx.destroy();
    cast.front.destroy({ children: true });
    cast.back.destroy({ children: true });
    projLayer.destroy();
    fieldLayer.destroy();
    shatterLayer.destroy();
    spells.destroy();
    art.destroy();
    loader.dispose();
    polySpy.mockRestore();
    rectSpy.mockRestore();
    roundRectSpy.mockRestore();
  });

  it('keeps onDemand V34 warmup lean for Dojo budget and lazy-loads status overlays on first trigger', () => {
    const requested: string[] = [];
    const loader = createPixiV34SheetLoader({
      decode: async (url) => {
        requested.push(url);
        return new Texture({ source: new TextureSource({ width: 512, height: 128 }) });
      },
    });
    const art = new WorldArt();
    const preloadSpy = vi.spyOn(art.v34Sheets, 'preloadCombatBasics').mockImplementation((job, vfxIds, opts) => {
      loader.preloadCombatBasics(job, vfxIds, opts);
    });
    const vfxSpy = vi.spyOn(art.v34Sheets, 'loadVfxSheet').mockImplementation((id) => loader.loadVfxSheet(id));
    const extSpy = vi.spyOn(art.v34Sheets, 'loadActionExt').mockImplementation((job) => loader.loadActionExt(job));

    art.warmupV34CombatSheets('weapon_master', ['wm_triple_slash_arc', 'wm_lightsabre_arc'], { onDemand: true });
    // Weapon Master on-demand warmup skips unused field sheets & rare status overlays!
    expect(requested.some((u) => u.includes('/fields/'))).toBe(false);
    expect(requested.filter((u) => u.includes('/status/')).sort()).toEqual([
      '/art/world/status/parry_guard_burst.webp',
      '/art/world/status/status_badges.webp',
    ]);

    // First freeze status sync triggers lazy load of freeze_cage + freeze_shatter (0 loads when simplified!)
    const overlay = new StatusOverlayRenderer(loader);
    overlay.sync({
      entityUid: 1, x: 200, y: 360, z: 0, hurtboxHalfW: 28, hurtboxHeight: 96, tick: 10,
      statuses: [{ type: 'freeze', remainingTicks: 120 }],
      simplifiedEffects: true,
    });
    expect(requested.some((u) => u.includes('freeze_cage'))).toBe(false);
    overlay.sync({
      entityUid: 1, x: 200, y: 360, z: 0, hurtboxHalfW: 28, hurtboxHeight: 96, tick: 11,
      statuses: [{ type: 'freeze', remainingTicks: 119 }],
      simplifiedEffects: false,
    });
    expect(requested.some((u) => u.includes('freeze_cage.webp'))).toBe(true);
    expect(requested.some((u) => u.includes('freeze_shatter.webp'))).toBe(true);

    overlay.destroy();
    preloadSpy.mockRestore();
    vfxSpy.mockRestore();
    extSpy.mockRestore();
    art.destroy();
    loader.dispose();
  });
});
