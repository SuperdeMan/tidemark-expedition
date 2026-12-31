// Pure render routing. All clocks and identities come from the supplied snapshots.
import type { SkillDefinition } from '@core/types';
import type {CastVisualSnapshot,ChannelStateSnapshot} from '@core/skillPrimitives';
import type { PoseState } from './lorienDuelist';
import type { FieldVisualSnapshot } from './projectileFieldLayers';
import { getFieldSheetSpec, type V34SheetLoader } from './v34SheetLoader';
import type { Texture } from 'pixi.js';

// Each interval is inclusive. Some rows contain two techniques, or four one-shot
// sprites. Never wrap into another skill's half when the cast clock stops.
type Clip = readonly [sheet: string, first: number, last: number];
const strikes: Readonly<Record<string, Clip>> = {
  wm_draw_sword_ex: ['wm_draw_sword_ex',0,3],
  wm_heart_piercer: ['wm_heart_piercer',0,3],
  wm_instant_flash: ['wm_heart_piercer',4,7],
  wm_meteor_fall: ['wm_sword_rain_array',0,3],
  wm_awakening2_myriad_swords: ['wm_sword_rain_array',4,7],
  soul_bender_q: ['sb_tombstone_kalla',0,3],
  soul_bender_tombstone_ex: ['sb_tombstone_kalla',0,3],
  soul_bender_w: ['sb_tombstone_kalla',4,7],
  brawler_f: ['brawler_dirty_tricks',0,1],
  brawler_s: ['brawler_dirty_tricks',2,3],
  brawler_poison_mine: ['brawler_dirty_tricks',4,7],
  spitfire_s: ['spitfire_ordnance',0,0],
  spitfire_d: ['spitfire_ordnance',1,1],
  spitfire_claymore: ['spitfire_ordnance',2,3],
  spitfire_w: ['spitfire_ordnance',4,5],
  spitfire_e: ['spitfire_ordnance',6,7],
  exorcist_lightning_amulet: ['exorcist_talismans',0,1],
  exorcist_suppression_amulet: ['exorcist_talismans',2,3],
  exorcist_a: ['exorcist_talismans',4,5],
  exorcist_w: ['exorcist_talismans',6,7],
  nen_master_thunder_dragon: ['nen_master_dragon',0,3],
  nen_master_h: ['nen_master_dragon',4,5],
  nen_master_q: ['nen_master_dragon',6,7],
  witch_acid_lava: ['witch_devices',0,3],
  witch_giant_swatter: ['witch_devices',4,5],
  witch_q: ['witch_devices',6,7],
  crusader_d: ['crusader_holy_arts',0,1],
  crusader_h: ['crusader_holy_arts',2,3],
  crusader_healing_wind: ['crusader_holy_arts',4,5],
  crusader_r: ['crusader_holy_arts',6,7],
  bz_blood_eruption: ['bz_blood_arts',0,1],
  bz_blood_boom: ['bz_blood_arts',2,3],
  bz_extreme_overkill: ['bz_blood_arts',4,5],
  bz_awakening2_blood_rive: ['bz_blood_arts',6,7],
  kun_orochi: ['kun_t1_scrolls',0,1],
  kun_fuma_shuriken: ['kun_t1_scrolls',2,3],
  vag_e: ['kun_t1_scrolls',4,5],
  vag_cherry_calamity: ['kun_t1_scrolls',6,7],
};

export function strikeClip(id: string): Clip | undefined {
  return Object.hasOwn(strikes,id) ? strikes[id] : undefined;
}

export function clipFrame(clip: Clip, age: number, period = 2) {
  const [,first,last]=clip;
  return Math.min(last,first+Math.floor(Math.max(0,age)/Math.max(1,period)));
}

export function drawSwordWaveFrame(age: number) {
  return clipFrame(['wm_draw_sword_ex',4,7],age);
}

export function round4Strike(loader: V34SheetLoader<Texture>, skill: SkillDefinition, raw: number,
  channel?: ChannelStateSnapshot|null, sheathe?:CastVisualSnapshot['sheathe']) {
  const clip=strikeClip(skill.id);
  if (!clip || loader.simplifiedEffects) return;
  const [sheet]=clip;
  const atlas=loader.getVfxSheet(sheet);
  if (!atlas) {
    void loader.loadVfxSheet(sheet);
    return;
  }
  if(sheathe&&skill.id==='vag_cherry_calamity'){
    const age=sheathe.age;
    if(age<0||age>=8)return;
    return {sheet,age,frame:clipFrame(clip,age,3),x:sheathe.offset,reach:376,y:-26,color:0xffffff};
  }
  if(channel&&skill.id==='exorcist_w'){
    if(!channel.active||channel.phase==='startup')return;
    // The raw clock is held while the axe winds up and on each contact.
    const final=channel.phase==='finisher';
    const age=final?channel.elapsedTicks:channel.pulseAge??-1;
    return {sheet,age,frame:final?clip[2]:clipFrame(clip,age,3),reach:final?323:248,y:final?-25:-47,color:0xffffff};
  }
  // A detached projectile or field has its own world-space node. Here the
  // actor only performs the local strike, timed from the last active beat.
  const hits=skill.timeline.hits;
  let hit=hits[0];
  for(const h of hits) if(raw>=h.activeTicks[0]-2) hit=h;
  const age=raw-(hit?.activeTicks[0]??Math.ceil(skill.timeline.totalTicks*.3))+2;
  const reach=hit ? Math.max(80,hit.hitbox.x[1]-Math.min(0,hit.hitbox.x[0])) : 196;
  return {
    sheet, age, reach, color:0xffffff,
    frame:clipFrame(clip,age,atlas.spec.framePeriodTicks),
    y:atlas.spec.anchor[1]>=.7 ? -18 : -57,
  };
}

const spiritKeys: Readonly<Record<string,string>> = {
  sb_kazan:'soul_bender_kazan', sb_bremen:'soul_bender_bremen',
  sb_saya:'soul_bender_saya', sb_rhasa:'soul_bender_rhasa',
};

export function round4Field(field: FieldVisualSnapshot, droneForm?: number) {
  if (field.team!=='player' || !field.dedupeKey) return;
  const tag=field.dedupeKey;
  const age=Math.max(0,field.ageTicks);
  if(tag==='te_g_core'){
    const form=Math.max(1,Math.min(4,field.droneForm??1));
    return {sheet:'te_g_series_forms',frame:form-1+(field.isAttacking?4:0),scale:form===4?.72:.6,lift:form===3?64:34};
  }
  const allies=getFieldSheetSpec('voyage_companions');
  const buddy=allies?.frameByField?.[tag];
  if(allies && typeof buddy==='number'){
    return {sheet:'voyage_companions',frame:buddy+(field.isAttacking?allies.cols:0),
      scale:tag==='te_gale_force'?.85:1,lift:tag==='te_gale_force'?48:0};
  }
  if (tag==='mechanic_g_series') {
    const form=field.droneForm ?? droneForm ?? 1;
    const fire=field.isAttacking ?? (Math.floor(age/6)%2===1);
    return {sheet:'mech_g_series_forms', frame:Math.max(0,Math.min(2,form-1))+(fire?3:0),scale:.55,lift:54};
  }
  const key=Object.hasOwn(spiritKeys,tag)?spiritKeys[tag]!:tag;
  const sheet=key.startsWith('summoner_')?'summoner_contracts_anim':
    key.startsWith('soul_bender_')?'sb_ghosts_atlas':
    key.startsWith('exorcist_')?'exorcist_beasts_atlas':undefined;
  if(!sheet) return;
  const spec=getFieldSheetSpec(sheet);
  if (!spec?.frameByField || !Object.hasOwn(spec.frameByField,key)) return;
  const start=spec.frameByField[key]!;
  const phase=Math.floor(age/Math.max(1,spec.framePeriodTicks));
  if(sheet==='summoner_contracts_anim'){
    const attack=field.isAttacking ?? (phase%2===1);
    return {sheet,frame:start+(attack?spec.cols:0),scale:1,lift:0};
  }
  return {sheet,frame:start+phase%spec.cols,scale:sheet==='sb_ghosts_atlas' ? .9 : .82,lift:0};
}

export function round4Pose(p: PoseState, form: string | undefined, raw: number, combo = 0, grabProgress?:number) {
  const skill=p.activeSkill;
  const progress=grabProgress ?? raw/Math.max(1,skill?.timeline.totalTicks??1);
  const windup = progress < .2, recover = progress > .82;
  if (form==='form:blue_runner_r') {
    const id='br_flame_walk';
    if (p.state==='walk'||p.state==='dash')return {id,index:1};
    if (!skill||skill.id==='voy_blue_runner_R'||recover) return {id,index:0};
    if (windup||skill.id==='br_flame_knee_a')return {id,index:4};
    return {id,index:skill.slotKey==='X'?(progress<.53?2:3):5};
  }
  if (form==='form:sable_mask_r'){
    const id='smk_seven_sins';
    if (p.state==='walk'||p.state==='dash')return {id,index:1};
    if (p.state==='hitstun'||p.state==='downed')return {id,index:5};
    if(!skill||skill.id==='voy_sable_mask_R'||recover)return {id,index:0};
    return {id,index:windup?2:skill.slotKey==='S'?4:3};
  }
  if (form==='form:coral_wing_r'||form==='form:elven_unicorn'||form==='form:ek_unicorn') {
    const offset=form==='form:coral_wing_r'?3:0;
    const attack=skill&&!['voy_coral_wing_R','ek_unicorn_mount','ek_t'].includes(skill.id);
    return {id:'voyage_riders',index:offset+(attack&&!recover?(windup?2:1):0)};
  }
  if (form==='form:battle_mage_r' || form==='form:battle_mage_t' || form==='form:avenger_r') {
    const demon=form==='form:avenger_r';
    const id=demon?'avenger_demon':'bm_teana';
    if (p.state==='hitstun' || p.state==='airborne' || p.state==='downed') return {id,index:11};
    if (p.state==='walk' || p.state==='dash') return {id,index:1};
    if (!skill) return {id,index:p.state==='jump'&&!demon?10:0};
    if (skill.slotKey==='X') return {id,index:2+Math.min(3,Math.max(0,combo))};
    const attack=['A','S','D','F','H'].indexOf(skill.slotKey);
    return {id,index:attack>=0?6+attack:0};
  }
  if(!skill) return;
  const id='grappler_throws';
  switch(skill.id) {
    case 'grappler_a':
    case 'grappler_s': return {id,index:progress<.27?0:progress<.6?1:2};
    case 'grappler_h': return {id,index:progress<.28?0:progress<.68?5:2};
    case 'grappler_e': return {id,index:progress<.22?0:progress<.54?1:progress<.76?4:2};
    case 'grappler_air_steiner': return {id,index:progress<.67?3:2};
    case 'grappler_q':
    case 'grappler_w':
    case 'grappler_doomsday_cradle': return {id,index:progress<.35?3:progress<.75?4:2};
    case 'grappler_wild_cannon': return {id,index:5};
    default: return;
  }
}
