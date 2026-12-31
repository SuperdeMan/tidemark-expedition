import {readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {it, expect, vi} from 'vitest';
import {Sprite, Texture, TextureSource} from 'pixi.js';
import {
  DELIVERED_GRAPPLER_THROW_EXT, DELIVERED_TRANSFORM_SHEETS, DELIVERED_ANIMATED_APPARITIONS,
  DELIVERED_VOYAGE_APPARITIONS, resolveAnimatedApparitionUrl, resolveTransformSheetUrls,
} from '@render/artRegistry';
import {DELIVERED_V36_SKILL_ICONS, V36_SKILL_ICON_FALLBACK_MAP, iconURL} from '@render/worldLooks';
import {getRound4SheetSpec} from '@render/round4Sheets';
import {clipFrame, drawSwordWaveFrame, round4Field, strikeClip} from '@render/round4Art';
import {FieldArtLayer} from '@render/projectileFieldLayers';
import {readClassArt} from '@render/v35ClassArt';
import {V34SheetLoader, createPixiV34SheetLoader} from '@render/v34SheetLoader';
import forms from '@data/art/transform-sheets.json';
import identities from '@data/art/voyage-forms.json';
import throws from '@data/art/grappler-throws.json';
import stage from '@data/art/animated-apparitions.json';
import vfx from '@data/art/vfx-sheets.json';
import fields from '@data/art/field-sheets.json';

const bytes = (file:string)=>readFileSync('public/'+file);
function dimensions(file:string) {
  const data=bytes(file);
  expect(data.toString('ascii',8,16),file).toBe('WEBPVP8L');
  const value=data.readUInt32LE(21);
  expect((value>>>28)&1,file).toBe(1);
  return {width:(value&16383)+1,height:((value>>>14)&16383)+1};
}

it('ships all 35 new sets, including both dye layers, with exact physical grids and distinct artwork',()=>{
  expect([...DELIVERED_TRANSFORM_SHEETS].sort()).toEqual([...Object.keys(forms.entries),...Object.keys(identities.entries)].sort());
  expect([...DELIVERED_ANIMATED_APPARITIONS].sort()).toEqual(Object.keys(stage.animated).sort());
  expect([...DELIVERED_VOYAGE_APPARITIONS].sort()).toEqual(Object.keys(stage.voyageTier1).sort());
  expect(DELIVERED_GRAPPLER_THROW_EXT).toBe(true);
  const fieldIds=['asura_dark_eye','mech_g_series_forms','sb_ghosts_atlas','exorcist_beasts_atlas','summoner_contracts_anim'] as const;
  const vfxIds=['wm_draw_sword_ex','wm_heart_piercer','wm_sword_rain_array','sb_tombstone_kalla',
    'brawler_dirty_tricks','spitfire_ordnance','exorcist_talismans','nen_master_dragon','witch_devices',
    'crusader_holy_arts','bz_blood_arts','kun_t1_scrolls'] as const;
  const entries=[...Object.values(forms.entries),...Object.values(throws.entries),
    ...Object.values(stage.animated),...Object.values(stage.voyageTier1),
    ...fieldIds.map(k=>fields.entries[k]),...vfxIds.map(k=>vfx.entries[k])];
  expect(entries).toHaveLength(35);
  const files=new Set<string>(),hashes=new Set<string>();
  for(const entry of entries) {
    expect(entry.frameCount).toBe(entry.cols*entry.rows);
    const paths=[entry.sheet];
    if ('coatSheet' in entry && typeof entry.coatSheet === 'string') paths.push(entry.coatSheet);
    for(const file of paths) {
      expect(dimensions(file)).toEqual({width:entry.cols*entry.cellWidth,height:entry.rows*entry.cellHeight});
      files.add(file);
      hashes.add(createHash('sha256').update(bytes(file)).digest('hex'));
    }
  }
  expect(files.size).toBe(37);
  expect(hashes.size).toBe(37);
  for(const id of vfxIds){
    const spec=vfx.entries[id];
    expect([spec.cols,spec.rows,spec.framePeriodTicks,spec.bindHitboxScale]).toEqual([4,2,2,true]);
    const rows='tierRows' in spec?spec.tierRows:spec.sequences;
    expect(Object.values(rows)).toEqual([[0,3],[4,7]]);
  }
  expect(forms.entries.ek_unicorn_mount.saddleAnchor).toEqual([112,74]);
  expect(forms.entries.bm_teana.frames.every(f=>f.weaponVisible&&f.grip.length===2)).toBe(true);
  expect(forms.entries.avenger_demon.frames.every(f=>!f.weaponVisible)).toBe(true);
  expect(throws.entries.grappler_throws.frames.every(f=>!f.weaponVisible && f.offHand.length===2)).toBe(true);
});

it('keeps 104 independent badge URLs, 104 emergency fallbacks, actual upper-case Voyage IDs and unknown or disabled keys separate',()=>{
  expect(DELIVERED_V36_SKILL_ICONS.size).toBe(104);
  expect(Object.keys(V36_SKILL_ICON_FALLBACK_MAP)).toHaveLength(104);
  for(const [id,target] of Object.entries(V36_SKILL_ICON_FALLBACK_MAP)){
    expect(existsSync('public/art/world/icons/'+target+'.webp')).toBe(true);
    expect(DELIVERED_V36_SKILL_ICONS.has(id)).toBe(true);
    expect(iconURL(id)).toBe('/art/world/icons/'+id+'.webp');
    expect(iconURL(id,true)).toBe(iconURL(id));
    expect(dimensions(iconURL(id).slice(1))).toEqual({width:64,height:64});
  }
  for (const id of DELIVERED_VOYAGE_APPARITIONS) {
    const real=id.slice(0,-1)+'Y';
    expect(resolveAnimatedApparitionUrl(real)).toBe('/art/world/apparitions/'+id+'.webp');
    expect(resolveAnimatedApparitionUrl(real,true)).toBeUndefined();
    expect(getRound4SheetSpec(real)?.frameCount).toBe(1);
  }
  expect(resolveTransformSheetUrls('bm_teana')?.coat).toBe('/art/world/transforms/bm_teana-coat.webp');
  expect(resolveTransformSheetUrls('avenger_demon')?.coat).toBeUndefined();
  expect(resolveTransformSheetUrls('bm_teana',true)).toBeUndefined();
  expect(resolveAnimatedApparitionUrl('not-a-skill')).toBeUndefined();
  expect(resolveTransformSheetUrls('constructor')).toBeUndefined();
});

it('suppresses requests while simplified, coalesces animation aliases and rejects a broken layer atomically',async()=>{
  const released:string[]=[];
  const decode=vi.fn(async(url:string)=>{
    const grid=dimensions(url.slice(1));
    return url.endsWith('teana-coat.webp') ? {...grid,width:17} : grid;
  });
  const loader=new V34SheetLoader({decode,releaseUrl:u=>released.push(u),simplifiedEffects:true});
  await loader.loadRound4Sheet('rog_y');
  loader.round4('bm_teana');
  loader.setSimplifiedEffects(false);
  await loader.loadRound4Sheet('unknown');
  expect(decode).not.toHaveBeenCalled();
  const [a,b]=await Promise.all([loader.loadRound4Sheet('voy_rose_turn_Y'),loader.loadRound4Sheet('voy_rose_turn_y')]);
  expect(a).toBe(b);
  expect(a?.frames.length).toBe(1);
  expect(decode).toHaveBeenCalledTimes(1);
  expect(await loader.loadRound4Sheet('bm_teana')).toBeUndefined();
  expect(loader.round4('bm_teana')).toBeUndefined();
  expect(decode).toHaveBeenCalledTimes(3);
  expect(released).toEqual(['/art/world/transforms/bm_teana.webp','/art/world/transforms/bm_teana-coat.webp']);
  loader.dispose();
  expect(released.at(-1)).toBe('/art/world/apparitions/voy_rose_turn_y.webp');
});

it('discards a retiring class load, creates mirrored hand slices, and releases the correct number of sources',async()=>{
  const release=vi.fn();
  const loader=createPixiV34SheetLoader({releaseUrl:release,decode:async url=>
    new Texture({source:new TextureSource(dimensions(url.slice(1)))})});
  const old=loader.loadRound4Sheet('dk_y');
  loader.resetBatch();
  expect(await old).toBeUndefined();
  expect(release).toHaveBeenCalledWith('/art/world/apparitions-anim/dk_y.webp');
  const result=await loader.loadRound4Sheet('bm_teana');
  expect(result?.frames).toHaveLength(12);
  expect(result?.cuff).toHaveLength(12);
  expect(result?.palms).toHaveLength(12);
  for (const [i,palm] of result!.palms.entries()) {
    const [x,y]=result!.spec.frames![i].grip!;
    expect(palm.frame.x+4-i%4*192).toBe(96+x);
    expect(palm.frame.y+4-Math.floor(i/4)*136).toBe(126+y);
    expect(palm.source.scaleMode).toBe('nearest');
  }
  loader.setSimplifiedEffects(true);
  expect(loader.round4('bm_teana')).toBeUndefined();
  loader.dispose();
  expect([...result!.frames,...result!.cuff,...result!.palms].every(t=>t.destroyed)).toBe(true);
  expect(release).toHaveBeenCalledTimes(3);
});

it('routes actual field keys to isolated rows, preserving the old circle and never drawing two sprites',async()=>{
  const loader=createPixiV34SheetLoader({decode:async url=>new Texture({source:new TextureSource(dimensions(url.slice(1)))})});
  const layer=new FieldArtLayer(loader);
  const field={id:1,kind:'aura_zone',x:300,y:320,ageTicks:10,remainingTicks:150,totalTicks:160,radius:100,
    team:'player',vfxType:'magic_circle_base',dedupeKey:'sb_saya'} as const;
  const engine={getV35ClassMechanicSnapshot:()=>({leapRemainingTicks:0,monkStance:'none' as const,monkStanceTicks:0})};
  const base=await loader.loadFieldSheet('magic_circle_base');
  const full=await loader.loadFieldSheet('sb_ghosts_atlas');
  const visible=()=>layer.root.children[0].children.filter(c=>c instanceof Sprite && c.visible) as Sprite[];
  layer.sync([field],10,false,[],readClassArt({...engine,weaponRules:35}));
  expect(visible()[0].texture).toBe(base!.frames[1]);
  layer.sync([field],10,false,[],readClassArt({...engine,weaponRules:36}));
  expect(visible()).toHaveLength(1);
  expect(visible()[0].texture).toBe(full!.frames[10]);
  layer.sync([field],10,true,[],readClassArt({...engine,weaponRules:36}));
  expect(visible()).toHaveLength(0);
  expect(round4Field({...field,dedupeKey:'mechanic_g_series',droneForm:3,isAttacking:true})?.frame).toBe(5);
  expect(round4Field({...field,dedupeKey:'exorcist_byakko'})?.frame).toBe(6);
  expect(round4Field({...field,dedupeKey:'summoner_louise',isAttacking:true})?.frame).toBe(10);
  expect(round4Field({...field,dedupeKey:'summoner_kuruta'})).toBeUndefined();
  expect(clipFrame(strikeClip('spitfire_s')!,35)).toBe(0);
  expect(clipFrame(strikeClip('spitfire_d')!,0)).toBe(1);
  expect(clipFrame(strikeClip('wm_draw_sword_ex')!,9)).toBe(3);
  expect(drawSwordWaveFrame(0)).toBe(4);
  expect(drawSwordWaveFrame(6)).toBe(7);
  layer.destroy();
  loader.dispose();
});

it('keeps the resting contracts in place and at the same opacity when animation finishes loading',async()=>{
  const loader=createPixiV34SheetLoader({decode:async url=>new Texture({source:new TextureSource(dimensions(url.slice(1)))})});
  const layer=new FieldArtLayer(loader);
  const art=readClassArt({weaponRules:36,getV35ClassMechanicSnapshot:()=>({
    leapRemainingTicks:0,monkStance:'none' as const,monkStanceTicks:0,
  })});
  const group=Object.keys(fields.entries.summoner_contracts.frameByField).map((dedupeKey,id)=>({
    id,kind:'summon_ai',x:id<2?365:500+id*75,y:366,ageTicks:8,remainingTicks:12,totalTicks:20,
    facing:-1,radius:140,team:'player',vfxType:'summons_mech_atlas',dedupeKey,isAttacking:false,
  } as const));
  const draw=(attack=false)=>{
    layer.sync(group.map(f=>({...f,isAttacking:attack})),8,false,[],art);
    return layer.root.children.map(node=>node.children.find(c=>c instanceof Sprite && c.visible) as Sprite);
  };
  const geometry=(sprites:Sprite[])=>({
    sprites:sprites.map(s=>[s.x,s.y,s.scale.x,s.scale.y,s.anchor.x,s.anchor.y,s.alpha,s.tint]),
    bounds:[...layer.companionBounds],
  });
  try {
    const still=await loader.loadFieldSheet('summoner_contracts');
    const before=draw();
    const expected=geometry(before);
    expect(before).toHaveLength(6);
    before.forEach((s,i)=>expect(s.texture).toBe(still!.frames[i]));
    const animated=await loader.loadFieldSheet('summoner_contracts_anim');
    for(const attack of [false,true]){
      const after=draw(attack);
      expect(geometry(after)).toEqual(expected);
      after.forEach((s,i)=>{
        expect(s).toBe(before[i]);
        expect(s.texture).toBe(animated!.frames[i+(attack?6:0)]);
      });
    }
  } finally {
    layer.destroy();
    loader.dispose();
  }
});
