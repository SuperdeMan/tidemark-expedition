import { dungeonEnemyIds, type Intrusion } from '@core/abyss';
import { rigOf } from '@core/voyages';
import { growthBody } from '@core/harborWorkshop';
import { Assets, Rectangle, Texture } from 'pixi.js';
import { comboAtlasURL, comboCells, prepareSkillBank, skillAtlasURL, skillRigs, type SkillBank } from './skillAtlas';
import { getRound4SheetSpec } from './round4Sheets';
import type { LoadedRound4Sheet } from './v34SheetLoader';
import type { DungeonDefinition, M1CampaignData } from '@core/m1Data';
import type { SimulationConfigData } from '@core/simulation';
import type { PlayerCampaignProfile } from '@core/progression';
import socketTable from '@data/art/sockets.json';
import voyageSockets from '@data/art/voyage-sockets.json';
import identities from '@data/art/identity-sockets.json';
export const actorGrips:Record<string,number[][]>={...socketTable,...voyageSockets,...identities.actors};
import swordSockets from '@data/art/sword-sockets.json';
import techniqueSockets from '@data/art/technique-sockets.json';
import handSockets from '@data/art/hand-sockets.json';
import awakeningSockets from '@data/art/awakening-sockets.json';
import { handActor } from '@core/handCombat';
import {
  ART_JOBS,
  BRUSHES,
  SCENERY,
  DOJO_SCENERY,
  artURL,
  gearURL,
  sceneURL,
  stageKey,
  weaponArtId,
  type ArtJob,
  type Brush,
} from './worldLooks';
import { AVATAR_WING_SPEC } from './appearanceLayer';
import { GRIPS, HERO_CELL, LORIEN_ART } from './lorienArt';
import { ENEMY_ATLASES, REACTION_CELL, resolveEnemyArtId } from './enemyMotion';
import { sceneBySkill } from './apparitionScore';
import type { DojoLoadoutSpec } from './dojoLoadout';
import {
  LOCOMOTION_SHEET_SPEC,
  getValidatedLocomotionSheet,
} from './locomotionAtlas';
import {
  AVATAR_WING_SHEET_READY,
  resolveJobActorUrl,
  resolveJobCoatUrl,
  resolveJobGrips,
  resolveJobLocomotionUrls,
  resolveJobStanceUrl,
} from './artRegistry';
import {
  createPixiV34SheetLoader,
  type LoadedActionExtSheet,
  type V34SheetLoader,
} from './v34SheetLoader';

/** Map a class job to its delivered V34 skill VFX sheets (zero wasted loads for other jobs). */
export function vfxIdsForJob(job: ArtJob): readonly string[] {
  if (job === 'asura') {
    return ['asura_wave_charge', 'asura_wave_crescent', 'asura_ice_columns', 'asura_fire_columns', 'wave_orb_loop', 'asura_eye_skills'];
  }
  if (job === 'weapon_master') {
    return ['wm_triple_slash_arc', 'wm_lightsabre_arc'];
  }
  if (job === 'launcher') return ['laser_beam_sheet', 'flamethrower_cone'];
  if (job === 'elementalist') return ['wave_orb_loop', 'suction_vortex_loop'];
  if (job === 'berserker') return ['suction_vortex_loop'];
  if (job === 'monk') return ['suction_vortex_loop', 'monk_duck_sway_trail'];
  if (job === 'avenger') return ['suction_vortex_loop', 'transform_aura_sheets', 'focus_and_invocations'];
  if (['nen_master','witch','kunoichi'].includes(job)) return ['focus_and_invocations'];
  if (job === 'battle_mage') return ['transform_aura_sheets', 'smite_and_chasers'];
  if (job === 'crusader') return ['smite_and_chasers'];
  if (['vagabond','rogue','dark_knight','vanguard'].includes(job)) return ['class_rekka_trails'];
  if (job === 'sword_master') return ['sm_elemental_blades'];
  if (job === 'elven_knight') return ['ek_chain_rush_burst'];
  return [];
}

/** Map a class job to its own V34 field/summon sheets so non-field jobs avoid wasted initial loads. */
export function fieldIdsForJob(job: ArtJob): readonly string[] {
  if (job === 'asura') return ['asura_vajra_ring', 'magic_circle_base'];
  if (job === 'kunoichi') return ['magic_circle_base', 'summons_mech_atlas'];
  if (job === 'dark_knight') return ['asura_vajra_ring'];
  if (['soul_bender', 'crusader', 'nen_master', 'witch', 'exorcist', 'elven_knight', 'sword_master', 'spitfire'].includes(job)) {
    return ['magic_circle_base'];
  }
  if (job === 'summoner') return ['summons_mech_atlas', 'summoner_contracts', 'magic_circle_base'];
  if (job === 'mechanic') return ['summons_mech_atlas'];
  return [];
}

/** Ultra-short instant combat cues prewarmed before frame 1; long-lived statuses lazy-load on first trigger. */
const ON_DEMAND_PREWARM_STATUS_IDS = ['parry_guard_burst'] as const;

export interface ActorSheet {
  frames: Texture[];
  palms: Texture[];
  grips: readonly (readonly number[])[];
  cuff?: Texture[];
  awakeningStart?: number;
  comboStart?: number;
  /** F03: Optional validated 20-frame classic T0 locomotion sheet (768x680, 4x5 @ 192x136). */
  motion?: ActorSheet;
  /** V34: Independent 16-frame 4x4 extended basic-action sheet (768x544 @ 192x136, never merged into motion). */
  actionExt?: LoadedActionExtSheet<Texture>;
}
type PoolEntry = { count: number; promise: Promise<Texture> };
const textures = new Map<string, PoolEntry>();
const unloading = new Map<string, Promise<void>>();

/** Readonly diagnostic count of currently retained shared texture URLs. */
export function getActiveTexturePoolSize(): number {
  return textures.size;
}
function acquire(url: string): Promise<Texture> {
  let entry = textures.get(url);
  if (!entry) {
    const promise = Promise.resolve(unloading.get(url)).then(() => Assets.load<Texture>(url));
    entry = { count: 0, promise };
    textures.set(url, entry);
  }
  entry.count++;
  return entry.promise;
}
function release(url: string): void {
  const entry = textures.get(url);
  if (!entry || --entry.count !== 0) return;
  queueMicrotask(() => {
    if (entry.count || textures.get(url) !== entry) return;
    textures.delete(url);
    const cleanup = entry.promise.then(() => Assets.unload(url)).catch(() => {});
    unloading.set(url, cleanup);
    void cleanup.then(() => {
      if (unloading.get(url) === cleanup) unloading.delete(url);
    });
  });
}

export class WorldArt {
  readonly actors = new Map<ArtJob, ActorSheet>();
  readonly enemies = new Map<string, Texture[]>();
  readonly weapons = new Map<string, Texture>();
  readonly twinBlades = new Map<string, Texture>();
  readonly scenes = new Map<string, Texture>();
  readonly objects = new Map<string, Texture>();
  readonly pressFrames: Texture[] = [];
  private wingFrames?: Texture[];
  private readonly requestedItems = new Set<string>();
  private disposed = false;
  readonly brushes = new Map<Brush, Texture>();
  readonly skillBanks = new Map<ArtJob, SkillBank>();
  readonly skillPoses = new Map<string, LoadedRound4Sheet<Texture>>();
  readonly marks = new Map<string, Texture>();
  readonly apparitions = new Map<string, Texture>();
  readonly pendingApparitions = new Set<string>();
  readonly failedApparitions = new Set<string>();
  readonly missing = new Set<string>();
  /** V34 optional sheet loader (zero-404 gated, respects simplifiedEffects, independent from required loads). */
  readonly v34Sheets: V34SheetLoader<Texture>;
  private readonly owned = new Map<string, Promise<Texture>>();
  private dojoLoadout = false;
  private optionalSkillIds: readonly string[] = [];
  private readonly frames: Texture[] = [];

  constructor(simplifiedEffects = false) {
    this.v34Sheets = createPixiV34SheetLoader({
      decode: (url) => this.texture(url),
      releaseUrl: (url) => {
        if (this.owned.delete(url)) release(url);
      },
    });
    this.v34Sheets.setSimplifiedEffects(simplifiedEffects);
  }

  public setSimplifiedEffects(enabled: boolean): void {
    const resume = !enabled && this.v34Sheets.simplifiedEffects;
    this.v34Sheets.setSimplifiedEffects(enabled);
    if (resume && !this.disposed) this.loadOptionalApparitions(this.optionalSkillIds);
  }

  /** One entry per decoded source, independent of its number of subtextures. */
  public getActiveJobRetainedTextureUrls(): readonly string[] {
    return [...this.owned.keys()].sort();
  }

  /** Readonly diagnostic count of currently retained shared texture URLs across the active pool. */
  public getActiveTexturePoolSize(): number {
    return getActiveTexturePoolSize();
  }

  // EZ-8 still arrives via FieldDevice, outside the activeFields collection. Fit
  // the 72px body to its original 29px footprint without moving its ground pin.
  public get timedBombArt() {
    const sheet = this.v34Sheets.getFieldSheet('summons_mech_atlas');
    if (!sheet && !this.v34Sheets.simplifiedEffects) {
      void this.v34Sheets.loadFieldSheet('summons_mech_atlas');
    }
    return sheet
      ? { texture: sheet.frames[1], height: 29 * sheet.spec.cellHeight / 72, foot: sheet.spec.anchor[1] }
      : { texture: this.objects.get('kiln-mine'), height: 29, foot: 1 };
  }

  /** Fire-and-forget optional V34 Pack 1–4 preload for combat sessions (never throws, 0 loads when simplified). */
  public warmupV34CombatSheets(
    job: ArtJob,
    vfxIds: readonly string[] = vfxIdsForJob(job),
    opts?: { onDemand?: boolean },
  ): void {
    if (this.disposed || this.v34Sheets.simplifiedEffects) return;
    if (this.dojoLoadout && opts?.onDemand) {
      // Dojo owns the complete target roster. Defer field/VFX art until a cast
      // requests it. The sword master's two extra pose sets already occupy
      // most of its budget, so its extended moves also load on first use.
      const firstUse = vfxIds.filter(id => id === 'focus_and_invocations' ||
        id === 'smite_and_chasers' || id === 'class_rekka_trails');
      this.v34Sheets.preloadCombatBasics(job, firstUse, {
        statusIds: ON_DEMAND_PREWARM_STATUS_IDS, fieldIds: job === 'summoner' ? ['summoner_contracts'] : [],
        deferPoses: job === 'weapon_master',
      });
      return;
    }
    this.v34Sheets.preloadCombatBasics(
      job,
      vfxIds,
      opts?.onDemand ? { statusIds: ON_DEMAND_PREWARM_STATUS_IDS, fieldIds: fieldIdsForJob(job) } : undefined,
    );
    // Prewarm shared cross-job V34 cues so first activation never flashes a procedural fallback.
    if (
      [
        'grappler', 'weapon_master', 'asura', 'berserker', 'monk', 'striker',
        'ranger', 'slayer_novice', 'rogue', 'avenger', 'demon_slayer', 'elven_knight', 'brawler',
      ].includes(job)
    ) {
      void this.v34Sheets.loadVfxSheet('grab_slam_and_cannon');
    }
    if (
      [
        'slayer_novice', 'asura', 'berserker', 'soul_bender',
        'sword_master', 'vagabond', 'demon_slayer', 'dark_knight',
      ].includes(job)
    ) {
      void this.v34Sheets.loadVfxSheet('wm_triple_slash_arc');
    }
    if (job === 'asura') void this.v34Sheets.loadVfxSheet('laser_beam_sheet');
    if (job === 'kunoichi') void this.v34Sheets.loadVfxSheet('wave_orb_loop');
    if (ART_JOBS[job].motion !== 'gun') void this.v34Sheets.loadVfxSheet('air_z_impact_wave');
    void this.v34Sheets.loadActionExt(job).then((ext) => {
      if (this.disposed || !ext) return;
      const actorSheet = this.actors.get(job);
      if (actorSheet) actorSheet.actionExt = ext;
    });
  }

  static dungeon(
    d: DungeonDefinition,
    data: M1CampaignData,
    profile: PlayerCampaignProfile,
    run: Intrusion,
    skills?: readonly {id:string}[],
    simplifiedEffects = false,
  ): Promise<WorldArt> {
    const enemies = dungeonEnemyIds(d, data, run);
    // R06 & R08: Preload dynamically spawned Mateka seal elites and blood cocoon hatchling sprites!
    if (d.id === 'anton_black_volcano') {
      for (const id of ['at_gold', 'at_earth', 'at_blood', 'at_wind']) {
        if (!enemies.includes(id)) enemies.push(id);
      }
    }
    if ((d.id === 'myre_blood_butterfly' || d.rooms.some(r=>r.patrol?.device==='blood_cocoon')) && !enemies.includes('mob_blood_cocoon_hatchling')) {
      enemies.push('mob_blood_cocoon_hatchling');
    }
    if(d.id==='ov_goblin_kingdom' && !enemies.includes('mob_goblin_thrower')) enemies.push('mob_goblin_thrower');
    if(d.id==='anton_leg_pillar' && !enemies.includes('mob_zombie_ghoul')) enemies.push('mob_zombie_ghoul');
    const w = profile.equipped.weapon;
    const weapons = new Set([weaponArtId(w?.templateId, w?.weaponSubType ?? 'katana')]);
    // F19 + G01: Preload both registered secondary weapon and any frozen suspended-run weapons!
    if (profile.secondaryWeaponUid) {
      const sec = profile.inventory.find((g) => g.uid === profile.secondaryWeaponUid);
      if (sec) {
        weapons.add(weaponArtId(sec.templateId, sec.weaponSubType ?? 'katana'));
      }
    }
    const snapSwap = profile.activeRun?.weaponSwapSnapshot;
    if (snapSwap?.primaryWeaponSnapshot) {
      weapons.add(weaponArtId(snapSwap.primaryWeaponSnapshot.templateId, snapSwap.primaryWeaponSnapshot.weaponSubType ?? 'katana'));
    }
    if (snapSwap?.secondaryWeaponSnapshot) {
      weapons.add(weaponArtId(snapSwap.secondaryWeaponSnapshot.templateId, snapSwap.secondaryWeaponSnapshot.weaponSubType ?? 'katana'));
    }
    if (d.id === 'lorien_1')
      for (const id of ['m1_wpn_iron_katana', 'm1_wpn_steel_katana', 'lorien_kiln_cleaver'])
        weapons.add(id);
    return new WorldArt(simplifiedEffects).load(
      [profile.jobId],
      enemies,
      [...weapons],
      [...new Set(d.rooms.map((r) => stageKey(d, r)))],
      profile.jobId==='slayer_novice' ? [] : skills?.map(s=>s.id),
    );
  }

  static dojo(data: SimulationConfigData): Promise<WorldArt> {
    return new WorldArt().load(
      Object.keys(ART_JOBS).filter((j) => j !== 'slayer_novice') as ArtJob[],
      data.targets.map((t) => t.id),
      data.weapons.map(w=>w.id),
      ['dojo'],
    );
  }

  /** On-demand Dojo loadout loader: loads ONLY the requested class, weapons, skills/apparitions & targets. */
  static forDojoLoadout(spec: DojoLoadoutSpec, simplifiedEffects = false): Promise<WorldArt> {
    const art = new WorldArt(simplifiedEffects);
    art.dojoLoadout = true;
    return art.load(
      [spec.classId],
      spec.enemyIds,
      spec.weaponIds,
      spec.scenes,
      spec.skillIds,
      DOJO_SCENERY,
    );
  }

  /** Checks whether this bundle already has every asset required by `spec` loaded. */
  coversDojoLoadout(spec: DojoLoadoutSpec): boolean {
    if (this.disposed) return false;
    if (!this.actors.has(spec.classId)) return false;
    for (const wId of spec.weaponIds) {
      if (!this.weapons.has(wId)) return false;
    }
    for (const sId of this.v34Sheets.simplifiedEffects ? [] : spec.skillIds) {
      const appId = sceneBySkill.get(sId)?.id;
      if (
        appId &&
        !this.apparitions.has(appId) &&
        !this.pendingApparitions.has(appId) &&
        !this.failedApparitions.has(appId)
      ) {
        return false;
      }
    }
    for (const eId of spec.enemyIds) {
      if (!this.enemies.has(eId)) return false;
    }
    return true;
  }

  private texture(url: string): Promise<Texture> {
    const existing = this.owned.get(url);
    if (existing) return existing;
    const result = acquire(url);
    this.owned.set(url, result);
    return result;
  }

  private frame(sheet: Texture, x: number, y: number, w: number, h: number): Texture {
    const frame = new Texture({ source: sheet.source, frame: new Rectangle(x, y, w, h) });
    this.frames.push(frame);
    return frame;
  }
  /** Request on first visible wear only. The art bundle owns the four subtextures. */
  avatarWingAt(index: number): Texture | undefined {
    if (!AVATAR_WING_SHEET_READY || this.disposed) return undefined;
    if (!this.wingFrames) {
      const frames: Texture[] = [];
      this.wingFrames = frames;
      const { cellWidth: w, cellHeight: h, grid: [cols, rows] } = AVATAR_WING_SPEC;
      void this.texture(artURL('objects', 'avatar-wings')).then(sheet => {
        if (this.disposed) return;
        if (sheet.width !== cols * w || sheet.height !== rows * h) {
          this.missing.add('objects/avatar-wings');
          return;
        }
        sheet.source.scaleMode = 'nearest';
        for (let i = 0; i < cols; i++) frames.push(this.frame(sheet, i * w, 0, w, h));
      }).catch(() => {
        if (!this.disposed) this.missing.add('objects/avatar-wings');
      });
    }
    return this.wingFrames[index];
  }

  /** Request only equipped ornaments. A missing sheet never replaces the hero. */
  ornament(id: string): Texture | undefined {
    const ready = this.objects.get(id);
    if (ready || this.requestedItems.has(id) || this.disposed) return ready;
    this.requestedItems.add(id);
    const url = id === 'honor_aura' ? gearURL(id) : artURL('objects',id);
    void this.texture(url).then(t => {
      if (!this.disposed) this.objects.set(id,t);
    }).catch(() => { if (!this.disposed) this.missing.add(url); });
    return undefined;
  }

  private installWeapon(id: string, t: Texture) {
    // Weapon cutouts are several times larger than their hand-held size.
    // Linear sampling preserves fine lines during rotation and downscaling.
    t.source.scaleMode = 'linear';
    this.weapons.set(id,t);
    if (id.endsWith('_twin_blade_85') || id.endsWith('_twin_blade') || id==='relic_swift' || growthBody(id)==='relic_swift')
      this.twinBlades.set(id,this.frame(t, 0, 0, t.width, Math.floor(t.height / 2)));
  }

  item(id: string): Texture | undefined {
    const ready = this.weapons.get(id);
    if (ready || this.requestedItems.has(id) || this.disposed) return ready;
    this.requestedItems.add(id);
    void this.texture(gearURL(id))
      .then((t) => {
        if (!this.disposed) this.installWeapon(id,t);
      })
      .catch(() => {
        this.missing.add('gear/' + id);
      });
    return undefined;
  }

  private async loadActor(id: ArtJob): Promise<void> {
    const novice = id === 'slayer_novice';
    const rig=rigOf(id);
    const actorUrl = novice ? LORIEN_ART + 'duelist.webp' : resolveJobActorUrl(id);
    const sheet = await this.texture(actorUrl).catch(() => this.texture(artURL('actors', id)));
    sheet.source.scaleMode = 'nearest';
    const resolvedGrips = resolveJobGrips(id, novice ? GRIPS : actorGrips[rig], actorGrips[rig + '.special']);
    const regular = resolvedGrips.regular;
    if (!regular?.length) throw Error('缺少角色动作握点 ' + id);
    const grips: (readonly number[])[] = [...regular];
    const { w, h, foot } = HERO_CELL;
    const frames = grips.map((_, i) => this.frame(sheet, (i % 3) * w, Math.floor(i / 3) * h, w, h));
    const palms = grips.map(([x, y], i) =>
      this.frame(
        sheet,
        (i % 3) * w + Math.max(0, Math.min(w - 9, w / 2 + x - 4)),
        Math.floor(i / 3) * h + Math.max(0, Math.min(h - 9, foot + y - 4)),
        9,
        9,
      ),
    );
    let cuff: Texture[] | undefined;
    let awakeningStart: number | undefined;
    if (novice) {
      const coat = await this.texture(artURL('actors', 'travel-coat'));
      coat.source.scaleMode = 'nearest';
      cuff = grips.map((_, i) => this.frame(coat, (i % 3) * w, Math.floor(i / 3) * h, w, h));
    } else {
      const special = await this.texture(resolveJobStanceUrl(id)).catch(() => this.texture(artURL('stances', id)));
      special.source.scaleMode = 'nearest';
      const hands = resolvedGrips.special;
      if (hands?.length !== 6) throw Error('缺少职业专属姿势 ' + id);
      hands.forEach(([x, y], i) => {
        const ox = (i % 3) * w,
          oy = Math.floor(i / 3) * h;
        frames.push(this.frame(special, ox, oy, w, h));
        palms.push(
          this.frame(
            special,
            ox + Math.max(0, Math.min(w - 9, w / 2 + x - 4)),
            oy + Math.max(0, Math.min(h - 9, foot + y - 4)),
            9,
            9,
          ),
        );
        grips.push([x, y]);
      });
      const coat = await this.texture(resolveJobCoatUrl(id)).catch(() => this.texture(artURL('coats', id)));
      coat.source.scaleMode = 'nearest';
      cuff = grips.map((_, i) => this.frame(coat, (i % 3) * w, Math.floor(i / 3) * h, w, h));
      const motions: [string, string, string, number[][]][] =
        id === 'weapon_master'
          ? [
              ['swordcraft', 'duelist', 'cloth', swordSockets],
              ['techniques', 'duelist', 'cloth', techniqueSockets],
            ]
          : handActor(id)
            ? [['hand-forms', id, id + '-cloth', handSockets[id]]]
            : [];
      if (id === 'weapon_master' || id === 'mechanic' || id === 'striker') {
        awakeningStart = frames.length + motions.reduce((count, motion) => count + motion[3].length, 0);
        motions.push(['awakenings',id,id+'-cloth',id==='mechanic'?identities.awakening.mechanic:awakeningSockets[id]]);
        if (id === 'mechanic') {
          const [press,arm,gantry]=await Promise.all([this.texture(artURL('awakenings','press')),
            this.texture(artURL('shuttle-gauntlet','gauntlet')),this.texture(artURL('shuttle-gauntlet','gantry'))]);
          press.source.scaleMode = 'nearest';
          arm.source.scaleMode=gantry.source.scaleMode='nearest';
          this.objects.set('induction-gauntlet',arm);this.objects.set('induction-gantry',gantry);
          this.objects.set('induction-lip',this.frame(gantry,0,0,Math.round(gantry.width*.49),gantry.height));
          for (let i=0;i<4;i++) this.pressFrames.push(this.frame(press,(i%2)*272,Math.floor(i/2)*144,272,144));
        }
      }
      for (const [dir, actorFile, clothFile, sockets] of motions) {
        const [forms, cloth] = await Promise.all([
          this.texture(artURL(dir, actorFile)),
          this.texture(artURL(dir, clothFile)),
        ]);
        forms.source.scaleMode = cloth.source.scaleMode = 'nearest';
        for (const [i, [x, y]] of sockets.entries()) {
          const ox = (i % 4) * w,
            oy = Math.floor(i / 4) * h;
          frames.push(this.frame(forms, ox, oy, w, h));
          palms.push(this.frame(forms, ox + w / 2 + x - 4, oy + foot + y - 4, 9, 9));
          grips.push([x, y]);
          cuff.push(this.frame(cloth, ox, oy, w, h));
        }
      }
    }
    const marks = await this.texture(artURL('marks', id));
    ['X', 'Z', 'A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E', 'R', 'T', 'Y'].forEach((slot, i) => {
      this.marks.set(id + '/' + slot, this.frame(marks, (i % 7) * 72, Math.floor(i / 7) * 72, 72, 72));
    });
    const complete: ActorSheet = { frames, palms, grips, cuff, awakeningStart };
    const track=comboCells(id);
    if(track && cuff){
      const source=await this.texture(comboAtlasURL(id));
      source.source.scaleMode='nearest';
      // Reconstruct the same 192x136 registration used by the base body.
      // The packed body and dye masks contain no unused canvas margins.
      const trimmed=([x,y,width,height,l,t]:readonly number[])=>{
        const tex=new Texture({source:source.source,frame:new Rectangle(x,y,width,height),
          orig:new Rectangle(0,0,w,h),trim:new Rectangle(l,t,width,height)});
        this.frames.push(tex);
        return tex;
      };
      complete.comboStart=frames.length;
      for (const cell of track){
        const [x,y,,,l,t]=cell.body;
        const [gx,gy]=cell.grip;
        frames.push(trimmed(cell.body));
        cuff.push(trimmed(cell.coat));
        palms.push(this.frame(source,x+96+gx-l-4,y+126+gy-t-4,9,9));
        grips.push(cell.grip);
      }
    }
    // F03: Officially load validated 20-frame locomotion atlas & coat sheet with graceful single-job fallback!
    const validatedMotion = getValidatedLocomotionSheet(id);
    if (validatedMotion.sheet) {
      try {
        const entry = validatedMotion.sheet;
        const locoUrls = resolveJobLocomotionUrls(id);
        const [bodyTex, clothTex] = await Promise.all([
          this.texture(locoUrls.body).catch(() => this.texture(artURL('locomotion', id))),
          this.texture(locoUrls.coat).catch(() => this.texture(artURL('locomotion', id + '-coat'))),
        ]);
        if (
          bodyTex.width !== LOCOMOTION_SHEET_SPEC.sheetWidth ||
          bodyTex.height !== LOCOMOTION_SHEET_SPEC.sheetHeight ||
          clothTex.width !== LOCOMOTION_SHEET_SPEC.sheetWidth ||
          clothTex.height !== LOCOMOTION_SHEET_SPEC.sheetHeight
        ) {
          throw new Error(`Locomotion sheet dimensions mismatch for ${id}`);
        }
        bodyTex.source.scaleMode = 'nearest';
        clothTex.source.scaleMode = 'nearest';
        const mw = LOCOMOTION_SHEET_SPEC.cellWidth;
        const mh = LOCOMOTION_SHEET_SPEC.cellHeight;
        const cols = LOCOMOTION_SHEET_SPEC.cols;
        const mFootX = LOCOMOTION_SHEET_SPEC.footX;
        const mFootY = LOCOMOTION_SHEET_SPEC.footY;
        const motionFrames = entry.frames.map(({ index: idx }) =>
          this.frame(bodyTex, (idx % cols) * mw, Math.floor(idx / cols) * mh, mw, mh),
        );
        const motionCuff = entry.frames.map(({ index: idx }) =>
          this.frame(clothTex, (idx % cols) * mw, Math.floor(idx / cols) * mh, mw, mh),
        );
        const motionPalms = entry.frames.map(({ index: idx, grip: [gx, gy] }) =>
          this.frame(
            bodyTex,
            (idx % cols) * mw + Math.max(0, Math.min(mw - 9, mFootX + gx - 4)),
            Math.floor(idx / cols) * mh + Math.max(0, Math.min(mh - 9, mFootY + gy - 4)),
            9,
            9,
          ),
        );
        complete.motion = {
          frames: motionFrames,
          cuff: motionCuff,
          palms: motionPalms,
          grips: entry.frames.map((f) => f.grip),
        };
      } catch {
        this.missing.add('locomotion/' + id);
      }
    }
    this.actors.set(id, complete);
  }

  private async loadEnemy(id: string): Promise<void> {
    const artId = resolveEnemyArtId(id);
    const reaction=ENEMY_ATLASES[artId];
    const sheet = await this.texture(reaction?artURL('enemy-motion',reaction):artURL('foes', artId));
    sheet.source.scaleMode = 'nearest';
    const w=reaction?REACTION_CELL.width:180,h=reaction?REACTION_CELL.height:148;
    const frames=Array.from({length:reaction?16:4},(_,i)=>this.frame(sheet,(i%4)*w,Math.floor(i/4)*h,w,h));
    if(!reaction) {
      const more=await this.texture(artURL('reactions',artId));
      more.source.scaleMode='nearest';
      for(let j=0;j<4;j++)frames.push(this.frame(more,j*w,0,w,h));
    }
    this.enemies.set(id,frames);
  }

  /**
   * Load optional awakening apparition illustrations off the critical path (P1 · 04/09).
   * - Slow or failed apparition loads NEVER block combat startup or throw canvas init errors.
   * - Failed URLs release their shared pool slot immediately so re-entering retries cleanly.
   * - Late arrivals after destroy() / class switch are discarded safely without mutating the new actor.
   */
  private loadOptionalApparitions(skillIds: readonly string[]): void {
    const ids = Array.from(new Set(skillIds.map((id) => sceneBySkill.get(id)?.id).filter((id): id is string => Boolean(id))));
    for (const id of ids) {
      if (this.disposed || this.apparitions.has(id) || this.pendingApparitions.has(id) || this.failedApparitions.has(id)) continue;
      this.pendingApparitions.add(id);
      const url = artURL('apparitions', id);
      void this.texture(url)
        .then((texture) => {
          this.pendingApparitions.delete(id);
          if (this.disposed) return;
          texture.source.scaleMode = 'nearest';
          this.apparitions.set(id, texture);
        })
        .catch(() => {
          this.pendingApparitions.delete(id);
          this.failedApparitions.add(id);
          if (this.owned.delete(url)) {
            release(url);
          }
        });
    }
  }

  private async load(
    actors: ArtJob[],
    enemies: string[],
    weapons: string[],
    scenes: string[],
    skillIds = [...sceneBySkill.keys()],
    scenery: readonly (typeof SCENERY)[number][] = SCENERY,
  ): Promise<WorldArt> {
    const requiredTasks = [
      ...actors.map((id) => this.loadActor(id)),
      // Core spell silhouettes are required for the first cast in both modes.
      // Loaded and released with the actor, including a mid-session dojo switch.
      ...actors.map(async id=>{
        const sheet=await this.texture(skillAtlasURL(id));
        if(this.disposed)return;
        sheet.source.scaleMode='linear';
        const bank=prepareSkillBank(id,(x,y,w,h,ow,oh,left,top,inkW,inkH)=>{
          if(!ow)return this.frame(sheet,x,y,w,h);
          const texture=new Texture({source:sheet.source,frame:new Rectangle(x,y,w,h),
            orig:new Rectangle(0,0,ow,oh),trim:new Rectangle(left,top,inkW,inkH)});
          this.frames.push(texture);
          return texture;
        });
        this.skillBanks.set(id,bank);
        for(const key of skillRigs(id)){
          const spec=getRound4SheetSpec(key),frames=bank.get('rig_'+key);
          if(!spec||!frames)continue;
          const palms:Texture[]=[];
          for(const frame of spec.frames??[]){
            if(!frame.weaponVisible||!frame.grip)continue;
            const {frame:uv,trim}=frames[frame.index]!;
            if(!trim)continue;
            const sx=uv.width/trim.width,sy=uv.height/trim.height;
            const x=uv.x+(frame.foot[0]+frame.grip[0]-4-trim.x)*sx;
            const y=uv.y+(frame.foot[1]+frame.grip[1]-4-trim.y)*sy;
            const palm=new Texture({source:sheet.source,frame:new Rectangle(x,y,9*sx,9*sy),orig:new Rectangle(0,0,9,9)});
            this.frames.push(palm);
            palms[frame.index]=palm;
          }
          this.skillPoses.set(key,{spec,frames,cuff:bank.get('coat_'+key)??[],palms});
        }
      }),
      ...enemies.map((id) => this.loadEnemy(id)),
      ...weapons.map(async (id) => {
        const t = await this.texture(gearURL(id));
        if (!this.disposed) this.installWeapon(id,t);
      }),
      ...scenes.map(async (id) => {
        this.scenes.set(id, await this.texture(sceneURL(id)));
      }),
      ...scenery.map(async (id) => {
        this.objects.set(id, await this.texture(artURL('objects', id)));
      }),
      ...['companion', 'doll'].map(async (id) => {
        this.objects.set(id, await this.texture(artURL('people', id)));
      }),
      ...BRUSHES.map(async (id) => {
        this.brushes.set(id, await this.texture(artURL('effects', id)));
      }),
    ];
    const results = await Promise.allSettled(requiredTasks);
    const failed = results.find((r) => r.status === 'rejected');
    if (failed?.status === 'rejected') {
      this.destroy();
      throw failed.reason;
    }
    // Kick off optional awakening illustrations asynchronously after core combat canvas is ready
    this.optionalSkillIds = skillIds;
    if (!this.v34Sheets.simplifiedEffects) this.loadOptionalApparitions(skillIds);
    return this;
  }

  destroy(): void {
    this.disposed = true;
    this.v34Sheets.dispose();
    this.pendingApparitions.clear();
    this.skillBanks.clear();
    this.skillPoses.clear();
    for (const f of this.frames) f.destroy(false);
    this.frames.length = 0;
    this.wingFrames = undefined;
    for (const url of this.owned.keys()) release(url);
    this.owned.clear();
  }
}
