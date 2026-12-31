import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { drawThunderFlash, type ThunderFlash } from './thunderArt';
import type { AABB3D, CombatEvent, Facing, SkillDefinition, Vec3 } from '@core/types';
import { ART_JOBS, awakeningTier, skillBrush, type ArtJob, type Brush } from './worldLooks';
import {actorScale} from './actorScale';
import type { WorldArt } from './worldArt';
import type { LoadedVfxSheet } from './v34SheetLoader';
import { selectVfxSheetFrameIndex } from './projectileFieldLayers';
import { AWAKENINGS, projectRelease, type Pattern } from './awakeningSequences';
import { sceneBySkill } from './apparitionScore';
import { relicById } from '@core/relics';
import { impactBrush } from './relicArt';
import {inlay} from './equipmentInlays';
import { awakeningForm } from '@core/awakening';
import {FIST_IMPACT} from '@core/giantGauntlet';
import { METEOR_FLIGHT, isSwordForm } from '@core/weaponCombat';
import { SWORD_LOOKS } from './swordForms';
import { isHandBeat, isSidearmShot, firesHeldGun } from '@core/handCombat';
import { shotMuzzle } from './handForms';
import { hasRekkaTrail } from './v35ClassArt';
import { castPaint, paintKey, paintSprite, releasePaint, type SkillBank } from './skillAtlas';

export type VfxEffectKind = 'decorative' | 'residual' | 'normal_hit' | 'danger_telegraph';

export interface VfxPoolEntry {
  readonly id: number;
  readonly kind: VfxEffectKind;
  readonly sourceKey: string;
  readonly createdTick: number;
  readonly expiresTick: number;
}

export interface VfxPoolTelemetry {
  readonly capacity: number;
  readonly activeStandard: number;
  readonly activeDangerReserved: number;
  readonly peakStandard: number;
  readonly peakDangerReserved: number;
  readonly coalescedCount: number;
  readonly lowQualitySkipped: number;
  readonly evictedByKind: Readonly<Record<Exclude<VfxEffectKind, 'danger_telegraph'>, number>>;
}

const EVICTION_ORDER: readonly Exclude<VfxEffectKind, 'danger_telegraph'>[] = [
  'decorative',
  'residual',
  'normal_hit',
];

/**
 * C2-12: Priority-aware VFX pool controller.
 * - Danger telegraphs live in a dedicated reserved channel and are NEVER evicted under standard pool pressure!
 * - Standard saturation degrades strictly in order: decorative -> residual -> normal_hit.
 * - Coalesces same-source rapid bursts on the same tick and skips decorative particles under low quality.
 */
export class VfxPriorityPool {
  private readonly standard: VfxPoolEntry[] = [];
  private readonly danger: VfxPoolEntry[] = [];
  private nextId = 1;
  private peakStandard = 0;
  private peakDanger = 0;
  private coalescedCount = 0;
  private lowQualitySkipped = 0;
  private evictedByKind: Record<Exclude<VfxEffectKind, 'danger_telegraph'>, number> = {
    decorative: 0,
    residual: 0,
    normal_hit: 0,
  };

  constructor(public readonly capacity = 54) {}

  public push(params: {
    kind: VfxEffectKind;
    sourceKey: string;
    tick: number;
    durationTicks: number;
    lowQuality?: boolean;
  }): { accepted: boolean; entry?: VfxPoolEntry; evictedKind?: Exclude<VfxEffectKind, 'danger_telegraph'> } {
    if (params.kind === 'danger_telegraph') {
      const entry: VfxPoolEntry = {
        id: this.nextId++,
        kind: 'danger_telegraph',
        sourceKey: params.sourceKey,
        createdTick: params.tick,
        expiresTick: params.tick + Math.max(1, params.durationTicks),
      };
      this.danger.push(entry);
      if (this.danger.length > this.peakDanger) this.peakDanger = this.danger.length;
      return { accepted: true, entry };
    }

    if (params.lowQuality && params.kind === 'decorative') {
      this.lowQualitySkipped += 1;
      return { accepted: false };
    }

    // Coalesce high-frequency same-source decorative/residual particles emitted on the same tick
    if (params.kind !== 'normal_hit') {
      const existing = this.standard.find(
        (e) => e.kind === params.kind && e.sourceKey === params.sourceKey && e.createdTick === params.tick,
      );
      if (existing) {
        this.coalescedCount += 1;
        return { accepted: false };
      }
    }

    let evictedKind: Exclude<VfxEffectKind, 'danger_telegraph'> | undefined;
    if (this.standard.length >= this.capacity) {
      let victimIdx = -1;
      for (const targetKind of EVICTION_ORDER) {
        victimIdx = this.standard.findIndex((e) => e.kind === targetKind);
        if (victimIdx !== -1) break;
      }
      if (victimIdx === -1) victimIdx = 0;
      const [removed] = this.standard.splice(victimIdx, 1);
      if (removed && removed.kind !== 'danger_telegraph') {
        this.evictedByKind[removed.kind] += 1;
        evictedKind = removed.kind;
      }
    }

    const entry: VfxPoolEntry = {
      id: this.nextId++,
      kind: params.kind,
      sourceKey: params.sourceKey,
      createdTick: params.tick,
      expiresTick: params.tick + Math.max(1, params.durationTicks),
    };
    this.standard.push(entry);
    if (this.standard.length > this.peakStandard) this.peakStandard = this.standard.length;
    return { accepted: true, entry, evictedKind };
  }

  public prune(tick: number): void {
    for (let i = this.standard.length - 1; i >= 0; i--) {
      if (tick >= this.standard[i]!.expiresTick) this.standard.splice(i, 1);
    }
    for (let i = this.danger.length - 1; i >= 0; i--) {
      if (tick >= this.danger[i]!.expiresTick) this.danger.splice(i, 1);
    }
  }

  public resetRoom(): void {
    this.standard.length = 0;
    this.danger.length = 0;
  }

  public getActiveDangerCount(): number {
    return this.danger.length;
  }

  public getActiveStandardCount(): number {
    return this.standard.length;
  }

  public getTelemetry(): VfxPoolTelemetry {
    return {
      capacity: this.capacity,
      activeStandard: this.standard.length,
      activeDangerReserved: this.danger.length,
      peakStandard: this.peakStandard,
      peakDangerReserved: this.peakDanger,
      coalescedCount: this.coalescedCount,
      lowQualitySkipped: this.lowQualitySkipped,
      evictedByKind: { ...this.evictedByKind },
    };
  }
}

interface Stamp {
  animation?: { key:string; frames:readonly Texture[]; toss?:{x:number;y:number} };
  sequence?: { sheet: LoadedVfxSheet; tier: number };
  sprite: Sprite;
  tick: number;
  duration: number;
  radius: number;
  facing: Facing;
  spin: number;
  rise: number;
  travel: number;
  x: number;
  y: number;
  stretch: number;
  kind: Exclude<VfxEffectKind, 'danger_telegraph'>;
}
const professionReactions:Readonly<Record<string,string>>={
  bz_diehard:'aura',crusader_divine_grace:'ward',nen_bead_release:'orb',
  avenger_demon_strike:'claw',exorcist_tortoise:'turtle',summoner_eclipse_hive:'blast',
  el_four_lantern_release:'shatter',sm_magic_sword_medley_proc:'wave',
};

interface Tracer {
  launch?:boolean;
  shotIndex?:number;
  tick: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  color: number;
}

/** All durations follow simulation ticks. Only a confirmed hit may create a target impact or bullet tracer. */
export class WorldSpells {
  readonly root = new Container();
  private readonly lines = new Graphics();
  private readonly active: Stamp[] = [];
  private readonly free: Sprite[] = [];
  private readonly traces: Tracer[] = [];
  private bank?:SkillBank;
  private readonly bolts:Sprite[]=[];
  private readonly thunderFlashes: ThunderFlash[] = [];
  private readonly landings: {tick: number; x: number; y: number; strength: number}[] = [];
  private readonly muzzleByBeat = new Map<number,{x:number;y:number}>();
  private heldThrow?: { castId: number; targetUid?: number; sheet: string };
  private lastSlam?: { tick: number; skillId: string };
  public readonly pool = new VfxPriorityPool(54);
  public lowQuality = false;
  constructor(private art: WorldArt) {
    this.root.addChild(this.lines);
  }
  // A piercing bullet can touch multiple foes in one tick. Keep one path to
  // the furthest contact, and still draw the individual impact on each foe.
  private bullet(t:Tracer & {shotIndex:number}) {
    const prev=this.traces.find(a=>a.tick===t.tick && a.shotIndex===t.shotIndex && a.ax===t.ax && a.ay===t.ay);
    if(prev){
      if(Math.abs(t.bx-t.ax)>Math.abs(prev.bx-prev.ax))Object.assign(prev,t);
      return;
    }
    if(this.traces.length>=20)this.traces.shift();
    this.traces.push(t);
  }
  setWorldArt(art: WorldArt): void {
    this.clear();
    this.art = art;
  }

  private stamp(
    brush: Brush | Texture,
    tick: number,
    x: number,
    y: number,
    radius: number,
    duration: number,
    facing: Facing,
    spin = 0,
    rise = 0,
    travel = 0,
    stretch = 1,
    tint = 0xffffff,
    kind: Exclude<VfxEffectKind, 'danger_telegraph'> = 'normal_hit',
    sequence?: Stamp['sequence'],
    animation?: Stamp['animation'],
  ): void {
    const res = this.pool.push({
      kind,
      sourceKey: animation?.key ?? (typeof brush === 'string' ? brush : 'tex'),
      tick,
      durationTicks: duration,
      lowQuality: this.lowQuality,
    });
    if (!res.accepted) return;
    if (this.active.length >= 54) {
      let victim = -1;
      for (const order of EVICTION_ORDER) {
        victim = this.active.findIndex((s) => s.kind === order);
        if (victim !== -1) break;
      }
      this.recycle(victim === -1 ? 0 : victim);
    }
    const sprite = this.free.pop() ?? new Sprite();
    sprite.label='';
    sprite.texture = typeof brush === 'string' ? this.art.brushes.get(brush)! : brush;
    if (sequence) sprite.anchor.set(...sequence.sheet.spec.anchor);
    else sprite.anchor.set(0.5);
    sprite.visible = true;
    sprite.tint = tint;
    sprite.blendMode = animation ? 'normal' : sequence?.sheet.spec.blendMode ?? 'add';
    if (!sprite.parent) this.root.addChild(sprite);
    this.active.push({ sprite, tick, x, y, radius, duration, facing, spin, rise, travel, stretch, kind, sequence, animation });
  }
  private recycle(i: number): void {
    const [s] = this.active.splice(i, 1);
    s.sprite.visible = false;
    this.free.push(s.sprite);
  }
  private awakeningStroke(
    pattern: Pattern,
    brush: Brush,
    tier: number,
    index: number,
    count: number,
    reach: number,
    tick: number,
    x: number,
    y: number,
    facing: Facing,
    bounds?: AABB3D,
  ): void {
      const step = count===1 ? 1 : index / (count - 1),
        angle = step * Math.PI * 1.55;
      let dx = 0,
        dy = 0,
        stretch = 1,
        travel = 0;
      switch (pattern) {
        case 'sweep':
          dx = 25 + step * reach;
          dy = -Math.sin(step * Math.PI) * 28;
          travel = 22;
          break;
        case 'orbit':
          dx = Math.cos(angle) * 69;
          dy = Math.sin(angle) * 39;
          break;
        case 'lance':
          dx = 25 + step * reach;
          stretch = 0.38;
          travel = 35;
          break;
        case 'rain':
          dx = 15 + step * reach*.8;
          dy = -95 + step * 52;
          break;
        case 'impact':
          dx = 55;
          dy = 18;
          stretch = 0.5 + step * 0.55;
          break;
        case 'bloom':
          dx = Math.cos(angle) * 44;
          dy = Math.sin(angle) * 44;
          break;
        case 'fan':
          dx = 45 + step * 46;
          dy = -38 + step * 76;
          travel = 45;
          break;
      }
      const around = pattern === 'orbit' || pattern === 'bloom';
      const location = bounds
        ? projectRelease(bounds,facing,around ? .5 + dx/170 : dx/Math.max(80,reach),.45-dy/166)
        : {x:x+dx*facing,y:y+dy};
      this.stamp(
        brush,
        tick,
        location.x,
        location.y,
        36 + tier * 11 + step * 19,
        9 + tier * 2,
        facing,
        pattern === 'orbit' ? 1.35 : 0.18,
        pattern === 'rain' ? -64 : 8,
        travel,
        stretch,
      );
  }
  ingest(
    events: CombatEvent[],
    job: ArtJob,
    skills: SkillDefinition[],
    p: Vec3 & { facing: Facing;activeSkill?:SkillDefinition|null },
    weaponId?: string,
  ): CombatEvent[] {
    const rest: CombatEvent[] = [];
    const bank=this.bank=this.art.skillBanks?.get(job);
    for (const e of events) {
      // V35 persistent state cues are already rendered by the class layer.
      // A slot-less skill_cast must not also create a generic cyan ring.
      if (e.vfxType === 'leap_and_toy_aura' || e.vfxType === 'world_toy_cleanse' ||
          e.vfxType === 'monk_duck_sway_trail' || e.vfxType === 'sm_elemental_blades' ||
          e.vfxType === 'ek_chain_rush_burst') continue;
      if (e.type === 'skill_cast') this.heldThrow = undefined;
      // Airborne throws resolve through pending strikes, with no active skill
      // on the actor. The pending strike's floor position and four-tick delay
      // also drive the projectile, including a miss.
      if(e.type==='skill_cast' && job==='spitfire' && (e.z??0)>0 && e.x!==undefined && e.y!==undefined){
        const key=paintKey(e.skillId);
        if(key==='frag'||key==='shock'||key==='frostGrenade'){
          const frames=bank?.get(key);
          if(frames?.length){
            this.stamp(frames[0]!,e.tick,e.x,e.y,184,17,p.facing,0,0,0,1,0xffffff,'normal_hit',undefined,
              {key,frames,toss:{x:p.x+p.facing*26,y:p.y-p.z-58}});
            continue;
          }
        }
      }
      // Dismount and expiry resolve the eye finisher immediately. It has no
      // active character timeline and must also play on a complete miss.
      if (e.skillId === 'asura_eye_finisher' && (e.type==='hit'||e.type==='counter') && bank?.has('openEye')){
        const pt=e.contact;
        if(pt)this.stamp('shards',e.tick,pt.x,pt.y-pt.z,54,12,e.facing??p.facing,.45,9,0,1,0x94caff);
        continue;
      }
      if (e.type === 'skill_cast' && e.skillId === 'asura_eye_finisher') {
        const frames=this.art.skillBanks?.get(job)?.get('openEye');
        if (frames?.length) {
          this.stamp(frames[0]!,e.tick,p.x+p.facing*80,p.y-p.z-91,332,21,p.facing,
            0,5,0,1,0xffffff,'normal_hit',undefined,{key:'openEye',frames});
          continue;
        }
      }
      // The blade is being lifted. Impact art follows the actual landing.
      if (e.type==='secondary_trigger_fired'&&e.vfxType==='blood_sword_lift')continue;
      if (e.type === 'secondary_trigger_fired' && e.skillId==='lf_strengthen_throw'){
        const key=e.vfxType==='throw_net'?'net':e.vfxType==='throw_brick'?'brick':'needle';
        const frames=bank?.get(key);
        if(frames?.length)this.stamp(frames[0]!,e.tick,p.x+p.facing*55,p.y-p.z-55,key==='net'?132:89,13,
          p.facing,key==='brick'?2.8:0,0,156,1,0xffffff,'normal_hit',undefined,{key,frames});
        continue;
      }
      const burst=e.type==='runner_burst'&&!e.castOrigin;
      if (bank && (e.type==='secondary_trigger_fired'||burst)){
        // The field reports its own location for each burst. The secondary
        // input only supplies a position for unattached marks and volleys.
        const key=releasePaint(e.skillId),frames=key?bank.get(key):undefined;
        if(key&&frames?.length){
          if(!burst&&events.some(v=>v.type==='runner_burst'&&!v.castOrigin&&v.skillId===e.skillId))continue;
          const large=key==='myriad'||key==='bloodSlam'||key==='vajraSlam';
          const instant=key==='charge'||key==='muzzle'||key==='shade'&&e.skillId==='voy_ink_walker_F';
          const size=large?291:instant?106:burst?210:174;
          const x=e.x??p.x,y=(e.y??p.y)-(large?123:instant?62:57);
          this.stamp(frames[0]!,e.tick,x,y,size,large?23:14,e.facing??p.facing,
            0,0,0,1,0xffffff,'normal_hit',undefined,{key,frames});
          continue;
        }
      }
      // An anchored target can report both a legacy notification and a typed
      // primitive on the same tick. Keep the primitive, including its contact.
      if (e.type === 'grab_cannon' && e.castId === undefined && events.some(other =>
        other.type === 'grab_cannon' && other.castId !== undefined && other.tick === e.tick &&
        (e.targetUid === undefined || other.targetUid === e.targetUid))) continue;
      if (e.type === 'runner_burst' && this.lastSlam && e.skillId === this.lastSlam.skillId &&
          e.tick >= this.lastSlam.tick && e.tick < this.lastSlam.tick + 8) continue;
      if(e.type==='relic_echo' && e.relicId && e.x!==undefined && e.y!==undefined) {
        const design=relicById.get(e.relicId);
        if(design){
          const y=e.y-(e.z??40);
          this.stamp(impactBrush[design.emblem],e.tick,e.x,y,86,15,p.facing,.55,5,0,.9,design.tint);
          this.stamp('shards',e.tick+1,e.x,y,50,12,p.facing,-.45,9,8,.65,design.tint);
        }
        continue;
      }
      if (e.type === 'casting_release' && e.attackBounds && e.x !== undefined && e.y !== undefined) {
        const b=e.attackBounds, facing=e.facing??p.facing, end=facing===1?b.xMax:b.xMin;
        const ground=(b.yMin+b.yMax)/2, handY=e.y-(e.z??0)-56, middle=(e.x+end)/2;
        if(e.vfxType==='focus_wand') {
          if(this.traces.length>=20)this.traces.shift();
          this.traces.push({tick:e.tick,ax:e.x+18*facing,ay:handY,bx:end,by:handY-2,color:0xa2ebeb});
        } else if(e.vfxType==='focus_staff') {
          this.stamp('slash',e.tick,middle,handY,104,12,facing,.8,7,12,.66,0xc5c9ed);
        } else if(e.vfxType==='focus_totem') {
          this.stamp('guard',e.tick,middle,ground-3,115,12,facing,0,0,0,.30,0xdbb483);
        } else {
          const far=e.vfxType==='focus_cross_far';
          this.stamp(far?'cross':'guard',e.tick,middle,handY,far?64:41,9,facing,.16,0,7,.66,0xe7d3a4);
        }
        continue;
      }
      if (e.type === 'frost_strike' && e.attackBounds) {
        const b = e.attackBounds, ground = (b.yMin + b.yMax)/2, facing = e.facing ?? 1;
        const span = b.xMax-b.xMin, count = Math.max(1, Math.round(span/43));
        for (let i=0;i<count;i++) {
          const x = b.xMin + span*(i+.5)/count;
          this.stamp('shards',e.tick,x,ground-9,Math.min(46,span),13,facing,.16,12,3,.66,0xb6f3ff);
        }
        continue;
      }
      if (e.type === 'frost_interrupted' && e.castOrigin) {
        const {x,y,z} = e.castOrigin;
        this.stamp('shards',e.tick,x,y-z,35,9,1,-.28,8,0,.65,0xb6f3ff);
        continue;
      }
      if ((e.type==='thunder_strike'||e.type==='thunder_interrupted') && e.x!==undefined && e.y!==undefined) {
        const interrupted = e.type==='thunder_interrupted';
        if (this.thunderFlashes.length>=16) this.thunderFlashes.shift();
        this.thunderFlashes.push({tick:e.tick,uid:e.targetUid??0,x:e.x,y:e.y,interrupted});
        if (interrupted && e.castOrigin) {
          const {x,y,z}=e.castOrigin;
          this.stamp('shards',e.tick,x,y-z,48,11,1,.35,9,0,.75,0xa9e8ea);
        }
        continue;
      }
      if (e.type === 'enemy_defeated') continue;
      if (e.type === 'enemy_landed' && e.x !== undefined && e.y !== undefined) {
        if (this.landings.length >= 24) this.landings.shift();
        this.landings.push({tick:e.tick, x:e.x, y:e.y, strength:Math.min(1, (e.value ?? 0) / 650)});
        continue;
      }
      if (e.type === 'runner_burst' && e.x !== undefined && e.y !== undefined) {
        if(e.castOrigin){
          const {x,y,z}=e.castOrigin,magic=e.skillId?.startsWith('summoner');
          this.traces.push({tick:e.tick,ax:x,ay:y-z,bx:e.x,by:e.y-(e.z??35),color:magic?0xe8afff:0x88ffef});
          this.stamp(magic?'summon':'laser',e.tick,e.x,e.y-(e.z??35),43,10,1);
          continue;
        }
        const scale=e.areaScale??1;
        this.stamp('burst', e.tick, e.x, e.y - 17, 85*scale, 15, 1, 0.18, 8, 0, 0.85, 0xffc69b);
        this.stamp('shards', e.tick, e.x, e.y - 12, 58*scale, 11, 1, 0.38, 13, 0, 0.7, 0x9debe2);
        continue;
      }
      if (e.type === 'runner_deployed') continue;
      if (e.type === 'skill_cast') this.muzzleByBeat.clear();
      if (e.type === 'weapon_discharge' && e.weaponSubType && e.vfxType) {
        // Actual barrel registration owns this shot. The old pose estimate
        // would otherwise leave a second floating muzzle above gun slides.
        if(bank && p.activeSkill && p.activeSkill.id===e.skillId){
          const ink=castPaint(p.activeSkill,job);
          if((ink==='muzzle'||ink==='bullet')&&bank.has(ink))continue;
        }
        const sheet = this.art.actors.get(job),
          texture = weaponId ? this.art.weapons.get(weaponId) : undefined;
        if (!sheet) continue;
        const origin = shotMuzzle(
          job,
          e.weaponSubType,
          e.vfxType,
          sheet.grips,
          texture ? texture.height / texture.width : e.weaponSubType === 'revolver' ? 0.64 : 0.75,
          { x: e.x ?? p.x, y: e.y ?? p.y, z: e.z ?? p.z },
          p.facing,
          weaponId,
        );
        this.muzzleByBeat.set(e.hitIndex ?? 0, origin);
        const wheel = e.weaponSubType === 'revolver',
          size = wheel ? 52 : 34;
        this.stamp(
          wheel ? 'muzzle' : 'laser',
          e.tick,
          origin.x + p.facing * size * 0.25,
          origin.y,
          size,
          wheel ? 5 : 3,
          p.facing,
          0,
          0,
          0,
          wheel ? 0.87 : 0.62,
          wheel ? 0xffe6aa : 0xcdfdff,
        );
        continue;
      }
      if (e.x !== undefined && e.y !== undefined) {
        const x = e.x,
          ground = e.y,
          y = ground - (e.z ?? 42);
        switch (e.type) {
          case 'glacier_fracture':
            for (const offset of [-21, 0, 22])
              this.stamp(
                'shards',
                e.tick,
                x + offset,
                ground - 12,
                offset ? 49 : 71,
                17,
                p.facing,
                offset * 0.012,
                offset ? 17 : 29,
                0,
                1.35,
                0x86e4ff,
              );
            this.stamp('guard', e.tick, x, ground, 83, 16, 1, 0, 0, 0, 0.25, 0x9bdfff);
            continue;
          case 'violet_rift':
            this.stamp('cross', e.tick, x, y, 48, 10, p.facing, -0.35, 4, 0, 0.65, 0xc17aff);
            continue;
          case 'daychord_pulse':
            for (const d of [-24, 0, 24])
              this.stamp('nova', e.tick, x + d, y, d ? 27 : 64, 13, 1, 0, 1, 0, d ? 1 : 0.62, 0xffe987);
            this.stamp('guard', e.tick, x, y, 101, 17, 1, 0.15, 1, 0, 0.56, 0xffea86);
            continue;
          case 'tide_mark':
            this.stamp('brand', e.tick, x, y, 38, 20, 1, 0, 0, 0, 0.47, 0x78e8ea);
            continue;
          case 'tide_return':
            this.stamp(
              'slash',
              e.tick,
              x + 16 * p.facing,
              y,
              91,
              15,
              p.facing === 1 ? -1 : 1,
              -0.8,
              6,
              20,
              0.55,
              0x76eeff,
            );
            this.stamp('shards', e.tick, x, y, 53, 11, p.facing, 0.35, 6, 0, 0.75, 0xa1e6ff);
            continue;
        }
      }
      if (e.type === 'meteor_proc' && e.x !== undefined && e.y !== undefined) {
        const x = e.x, y = e.y;
        this.stamp('guard', e.tick, x, y, 72, METEOR_FLIGHT, 1, 0, 0, 0, 0.27, 0xffac46);
        for (const offset of [-20, 0, 19]) {
          const delay = offset ? 3 : 0, fall = offset ? 148 : 203;
          this.stamp('meteor', e.tick + delay, x + offset + 104, y - fall - 14,
            offset ? 49 : 78, METEOR_FLIGHT - delay, 1, 0, -fall, -104);
        }
        continue;
      }
      if (e.type === 'meteor_impact' && e.x !== undefined && e.y !== undefined) {
        this.stamp('burst', e.tick, e.x, e.y - 17, 112, 16, 1, 0.14, 10, 0, 0.86, 0xffad68);
        this.stamp('brand', e.tick, e.x, e.y - 2, 116, 42, 1, 0, 0, 0, 0.29, 0xff8034);
        continue;
      }
      if (e.type === 'terranite_rush') {
        this.stamp('shards', e.tick, e.x ?? p.x, (e.y ?? p.y) - (e.z ?? 35), 75, 18, 1, 0.5, 6, 0, 0.82, 0x67f0eb);
        continue;
      }
      if (e.type === 'groggy_break') {
        this.stamp('shards', e.tick, e.x ?? p.x, (e.y ?? p.y) - (e.z ?? 50), 115, 19, p.facing, 0.48, 8);
        continue;
      }
      // V34 single-consumption: shatter_reaction & status_struggle_pulse are owned exclusively by StatusShatterLayer & WorldActor!
      if (e.type === 'shatter_reaction' || e.type === 'status_struggle_pulse') {
        continue;
      }
      if (e.type === 'guard_block') {
        // WorldActor.showBasicSheet renders parry_guard_burst.webp when loaded; skip duplicate brush stamp.
        if (!this.lowQuality && !this.art.v34Sheets.simplifiedEffects && this.art.v34Sheets.getStatusOverlay('parry_guard_burst')) {
          continue;
        }
        this.stamp('guard', e.tick, e.x ?? p.x, (e.y ?? p.y) - (e.z ?? 48), 58, 9, p.facing, 0.08, 0, 0, 0.9, 0x52c8ff, 'normal_hit');
        continue;
      }
      if (e.type === 'parry_success') {
        if (!this.lowQuality && !this.art.v34Sheets.simplifiedEffects && this.art.v34Sheets.getStatusOverlay('parry_guard_burst')) {
          continue;
        }
        const px = e.x ?? p.x;
        const py = (e.y ?? p.y) - (e.z ?? 50);
        this.stamp('nova', e.tick, px, py, 82, 12, p.facing, 0.35, 2, 0, 1, 0xffe875, 'normal_hit');
        this.stamp('shards', e.tick, px, py, 64, 10, p.facing, -0.45, 6, 4, 0.85, 0xfff8cc, 'normal_hit');
        continue;
      }
      // A confirmed throw has only just lifted the target. Use the release hit
      // for the ground wave, including its new position behind the thrower.
      const canUseSheet = !this.lowQuality && !this.art.v34Sheets.simplifiedEffects;
      if (e.type === 'grab_confirm' && e.castId !== undefined && canUseSheet) {
        const sheet = e.vfxType === 'transform_aura_sheets' ? e.vfxType : 'grab_slam_and_cannon';
        this.heldThrow = { castId: e.castId, targetUid: e.targetUid, sheet };
        if (!this.art.v34Sheets.getVfxSheet(sheet)) void this.art.v34Sheets.loadVfxSheet(sheet);
        continue;
      }
      const contact = e.type === 'hit' || e.type === 'counter';
      const release = contact && this.heldThrow && this.heldThrow.castId === e.castId &&
        (this.heldThrow.targetUid === undefined || this.heldThrow.targetUid === e.targetUid) ? this.heldThrow : undefined;
      if (release) this.heldThrow = undefined;
      if (contact && e.vfxType === 'grab_slam_and_cannon' && events.some(other =>
        other.type === 'grab_cannon' && other.tick === e.tick && other.castId === e.castId)) continue;
      if ((release || e.type === 'grab_confirm' || e.type === 'grab_cannon') && canUseSheet) {
        const key = release?.sheet ?? 'grab_slam_and_cannon';
        const sheet = this.art.v34Sheets.getVfxSheet(key);
        if (!sheet) void this.art.v34Sheets.loadVfxSheet(key);
        else {
          const demon = key === 'transform_aura_sheets';
          const tier = e.type === 'grab_cannon' || demon ? 1 : 0;
          const gy = release ? (e.y ?? p.y) - (demon ? 52 : 0) : (e.y ?? p.y) - (e.z ?? 0) + (tier ? 36 : 0);
          if (release && e.skillId) this.lastSlam = { tick: e.tick, skillId: e.skillId };
          this.stamp(sheet.frames[selectVfxSheetFrameIndex(sheet.spec, 0, tier)]!, e.tick, e.x ?? p.x, gy,
            sheet.spec.cellWidth, sheet.spec.cols * sheet.spec.framePeriodTicks, e.facing ?? p.facing,
            0, 0, 0, 1, 0xffffff, 'normal_hit', { sheet, tier });
          continue;
        }
      }
      if (e.type === 'grab_confirm') {
        const gx = e.x ?? p.x;
        const gy = (e.y ?? p.y) - (e.z ?? 48);
        this.stamp('guard', e.tick, gx, gy, 74, 11, p.facing, 0.24, 0, 0, 0.82, 0xffe46b, 'normal_hit');
        continue;
      }
      if (e.type === 'grab_cannon') {
        const gx = e.x ?? p.x;
        const gy = (e.y ?? p.y) - (e.z ?? 52);
        this.stamp('burst', e.tick, gx, gy, 108, 14, p.facing, 0.16, 6, 4, 0.9, 0xffad48, 'normal_hit');
        this.stamp('shards', e.tick, gx, gy, 78, 12, p.facing, 0.42, 10, 8, 0.78, 0xffe48a, 'normal_hit');
        continue;
      }
      if (e.type === 'charge_tier_up') {
        this.stamp('nova', e.tick, e.x ?? p.x, (e.y ?? p.y) - (e.z ?? 54), 56, 8, p.facing, 0.25, 4, 0, 0.9, 0xffdf75, 'decorative');
        continue;
      }
      if (e.type === 'rekka_stage') {
        if (e.vfxType === 'transform_aura_sheets' || e.skillId === 'ek_f' || hasRekkaTrail(e.skillId)) continue;
        // Delivered wm_triple_slash_arc / wm_lightsabre_arc already plays in CastArt.syncV34Primitives; avoid double slash brush.
        const hasRekkaArcSheet =
          !this.lowQuality &&
          !this.art.v34Sheets.simplifiedEffects &&
          Boolean(
            this.art.v34Sheets.getVfxSheet('wm_triple_slash_arc') ||
              this.art.v34Sheets.getVfxSheet('wm_lightsabre_arc'),
          );
        if (hasRekkaArcSheet) continue;
        this.stamp('slash', e.tick, e.x ?? p.x, (e.y ?? p.y) - (e.z ?? 50), 62, 8, e.facing ?? p.facing, 0.3, 2, 10, 0.72, 0x80ecff, 'decorative');
        continue;
      }
      // Consume skill-less grab-pull feedback events so they never leak into vfxPool FALLBACK_SPEC cyan rings.
      if (e.type === 'hit' && !e.skillId && e.text === '扯技吸附!') {
        continue;
      }
      if (contact && (e.vfxType === 'asura_eye_skills' || e.vfxType === 'transform_aura_sheets')) continue;
      const isDerivedBasicId =
        typeof e.skillId === 'string' &&
        (e.skillId.startsWith('dash_attack_') ||
          e.skillId.startsWith('backstep_attack_') ||
          e.skillId.startsWith('air_z_') ||
          e.skillId.startsWith('air_basic_') ||
          e.skillId.startsWith('step_basic_'));
      // The basic pose layer owns the windup. The ordinary magic-cast stamp
      // would sit on the caster's face throughout a backstep or dash.
      if (isDerivedBasicId && e.type==='skill_cast') continue;
      const skill = (p.activeSkill && p.activeSkill.id===e.skillId)?p.activeSkill:skills.find((s) => s.id === e.skillId);
      if(!skill&&e.skillId&&bank){
        // Profession follow-ups can outlive their casting skill and aren't
        // catalogue entries. Do not let them reach the fallback burst layer.
        const reaction=professionReactions[e.skillId];
        if(e.skillId.startsWith('sb_sb_'))continue; // The unified field owns the seal.
        if(reaction&&(e.type==='skill_cast'||contact)){
          const frames=bank.get(reaction);
          if(frames?.length){
            const x=e.contact?.x??e.x??p.x,y=(e.contact?.y??e.y??p.y)-(e.contact?.z??(e.z||51));
            this.stamp(frames[0]!,e.tick,x,y,contact?85:135,15,e.facing??p.facing,0,3,0,1,
              0xffffff,'normal_hit',undefined,{key:reaction,frames});
            continue;
          }
        }
      }
      if (!skill && isDerivedBasicId && (e.type === 'hit' || e.type === 'counter')) {
        // Derived basic skills are absent from classPack.skills[]; consume them cleanly even after Landing Cancel or cancel-out!
        const hasAirZSheet =
          (e.vfxType === 'air_z_impact' || e.vfxType === 'air_z_eagle_dive') &&
          !this.lowQuality &&
          !this.art.v34Sheets.simplifiedEffects &&
          Boolean(this.art.v34Sheets.getVfxSheet('air_z_impact_wave'));
        if (hasAirZSheet) continue;
        const pt = e.contact ?? { x: e.x ?? p.x, y: e.y ?? p.y, z: e.z ?? 32 };
        const ix = pt.x;
        const iy = pt.y - pt.z;
        const isSlide = e.vfxType === 'slide_friction';
        this.stamp(isSlide ? 'burst' : 'slash', e.tick, ix, iy, isSlide ? 32 : 36, 9, p.facing, 0.22, 3, 0, isSlide ? 0.65 : 0.85, isSlide ? 0xffd78a : 0xffffff);
        this.stamp(e.type === 'counter' ? 'nova' : 'shards', e.tick, ix, iy, e.type === 'counter' ? 34 : 22, 8, p.facing, 0.2);
        continue;
      }
      if (!skill || !['hit', 'counter', 'skill_cast', 'awakening_beat'].includes(e.type)) {
        rest.push(e);
        continue;
      }
      const tier = awakeningTier(skill);
      const score = tier && job !== 'slayer_novice' ? AWAKENINGS[job][tier - 1] : undefined;
      const brush = score?.[0] ?? skillBrush(job, skill, e.vfxType);
      const covered=bank?.has(paintKey(skill.id)??'');
      const mark = covered ? undefined : this.art.marks.get(job + '/' + skill.slotKey);
      const motion = ART_JOBS[job].motion;
      const form = tier ? awakeningForm(skill.id) : undefined;
      const production = sceneBySkill.get(skill.id);
      if (e.type === 'awakening_beat') {
        if (production) continue;
        if (!form && score && e.attackBounds) {
          const x=e.x??p.x, facing=e.facing??p.facing;
          const reach=facing===1?e.attackBounds.xMax-x:x-e.attackBounds.xMin;
          this.awakeningStroke(score[1],brush,tier,e.hitIndex??0,skill.timeline.hits.length,
            Math.max(16,Math.min(205,reach*.57)),e.tick,x,(e.y??p.y)-(e.z??p.z)-51,facing,
            e.awakeningTier ? e.attackBounds : undefined);
        }
        continue;
      }
      if (e.type === 'skill_cast') {
        const x = p.x,
          y = p.y - p.z - 56;
        if(weaponId==='relic_heliograph' && (skill.slotKey==='X'||skill.id==='wm_sst')){
          // An independent flight cue. Impact flashes still require e.contact.
          this.stamp('meteor',e.tick+3,x+p.facing*31,y,35,16,p.facing,.48,4,161,1,0xffad48);
          this.stamp('nova',e.tick+3,x+p.facing*31,y,22,16,p.facing,-.4,4,161,.96,0xffce62);
        }
        if (covered) continue;
        if (tier) {
          if (!form && !production) {
            if(mark)this.stamp(mark,e.tick,x,y-15,49+tier*10,12,p.facing,.2,5);
            this.stamp('guard',e.tick,x,p.y-p.z-4,79+tier*16,14,p.facing,.45,0,0,.32);
          }
        } else if (motion === 'magic' && !skill.buffEffect && (skill.slotKey === 'X' || skill.slotKey === 'Z')) {
          // The crouched casters' eyes line up with the ordinary chest stamp.
          // Let the flash travel out from the leading palm as the arm extends.
          this.stamp(brush, e.tick, x + p.facing * 29, y + 15, 32, 13, p.facing, .33, 6, 26);
        } else if (skill.buffEffect || brush === 'summon' || motion === 'magic') {
          this.stamp(
            skill.buffEffect ? 'guard' : brush,
            e.tick,
            x + p.facing * 13,
            y,
            skill.buffEffect ? 66 : 44,
            17,
            p.facing,
            0.33,
            6,
          );
        }
        continue;
      }
      const pt = e.contact ?? { x: e.x ?? p.x, y: e.y ?? p.y, z: e.z ?? 45 };
      const x = pt.x,
        y = pt.y - pt.z;
      if (e.contact && e.type==='hit') {
        const paint=this.art.skillBanks?.get(job);
        const key=skill.id==='launcher_q'?'blast':skill.id==='rg_western_fire'?'impact':
          skill.id==='el_lantern_firebomb'?'pumpkin':skill.id==='battle_mage_chaser_launch'||
          skill.id==='witch_a'||skill.id==='summoner_mark_target'?'orb':null;
        const frames=key&&paint?.get(key);
        if(frames){
          const size=key==='blast'?215:key==='pumpkin'?95:key==='orb'?71:76;
          this.stamp(frames[Math.min(2,frames.length-1)]!,e.tick,x,y,size,12,e.facing??p.facing,0,8);
          continue;
        }
      }
      const detail=weaponId && inlay(weaponId);
      if(detail && e.contact && skill.slotKey==='X'){
        const [motif,tint,,radius,count]=detail;
        const brush=motif==='flare'?'burst':motif==='crack'?'lightning':
          motif==='star'||motif==='prism'?'shards':motif==='halo'||motif==='spoke'?'guard':
          motif==='arc'||motif==='tube'||motif==='fin'?'slash':'brand';
        this.stamp(brush,e.tick,x,y,23+radius*1.5,6+count,p.facing,.14*count,4,3,.66,tint);
      }
      if (form && e.contact) {
        const final=e.finalBeat??(e.hitIndex===skill.timeline.hits.length-1);
        if(form==='weapon_master'){
          this.stamp(final?'cross':'slash',e.tick,x,y,final?85:49,final?13:8,p.facing,.68,2,0,.71,final?0xffdf9a:0x9af1eb);
        }else if(e.vfxType===FIST_IMPACT){
          this.stamp('burst',e.tick,x,y,118,14,p.facing,.08,4,4,.86,0xffcf86);
          this.stamp('shards',e.tick,x,y,86,15,p.facing,.54,15,18,.78,0xbde4d8);
        }else if(form==='mechanic'){
          this.stamp('burst',e.tick,x,y,final?83:41,final?14:8,p.facing,.08,2,0,final?1.04:.42,0xffc98a);
          if(final)this.stamp('shards',e.tick,x,y,55,10,p.facing,.55,10,7,.82,0xaedbd3);
        }else{
          this.stamp(final?'burst':'shards',e.tick,x,y,final?75:39,final?12:8,p.facing,-.18,4,final?9:0,final?.61:.49,0xffb582);
        }
        continue;
      }
      if(e.contact && (skill.id==='bz_basic_frenzy'||skill.id==='bz_outrage_break'||skill.id==='wm_illusion_sword_dance')){
        const quake=skill.id==='bz_outrage_break',blue=skill.id==='wm_illusion_sword_dance';
        const final=e.hitIndex===skill.timeline.hits.length-1;
        const tint=blue?0x98efff:quake?0xff8539:0xff3b42;
        this.stamp(blue?'cross':quake?'shards':'slash',e.tick,x,y,quake?95:final?74:49,
          quake?16:9,p.facing,(e.hitIndex??0)%2?.67:-.67,quake?24:4,0,.88,tint);
        this.stamp('burst',e.tick,x,y,final?47:24,7,p.facing,0,4,0,.67,0xffdaa9);
        continue;
      }
      if(e.contact && skill.id==='rg_barbecue_launch'){
        const sheet=this.art.actors.get(job);
        const weapon=weaponId?this.art.weapons.get(weaponId):undefined;
        const origin=sheet?shotMuzzle(job,e.weaponSubType??'revolver','hand_fire_wheel',sheet.grips,weapon?weapon.height/weapon.width:.64,p,p.facing,weaponId)
          : {x:p.x+p.facing*47,y:p.y-p.z-67};
        this.bullet({tick:e.tick,ax:origin.x,ay:origin.y,bx:x,by:y,color:0x9aeaff,launch:true,shotIndex:e.hitIndex??0});

        this.stamp('shards',e.tick,x,y,58,12,p.facing,0,58,0,1.5,0x71deff);
        this.stamp('burst',e.tick,x,y,43,9,p.facing,0,12,0,.95,0xfff2ab);
        continue;
      }
      if (isHandBeat(e.vfxType) && e.weaponSubType) {
        const shot = isSidearmShot(e.vfxType),
          heavy = e.weaponSubType === 'gauntlet',
          wheel = e.weaponSubType === 'revolver';
        if (shot) {
          const m = this.muzzleByBeat.get(e.hitIndex ?? 0);
          if (m) {
            this.bullet({tick:e.tick, ax:m.x, ay:m.y, bx:x, by:y, shotIndex:e.hitIndex??0,
              color:wheel ? 0xffcf82 : 0xb1e6fc});

          }
        }
        const tint = shot ? (wheel ? 0xffc383 : 0xabedff) : heavy ? 0xb5e1f0 : 0xffbe8b;
        this.stamp(
          heavy ? 'shards' : 'burst',
          e.tick,
          x,
          y,
          heavy ? 56 : wheel ? 38 : shot ? 24 : 32,
          heavy ? 14 : 8,
          p.facing,
          0.18,
          heavy ? 8 : 3,
          0,
          heavy ? 0.78 : 0.7,
          tint,
        );
        if (heavy) this.stamp('guard', e.tick, x, y, 60, 10, p.facing, 0.1, 0, 0, 0.48, 0x82b8cf);
        if (e.type === 'counter') this.stamp('nova', e.tick, x, y, 32, 8, p.facing);
        continue;
      }
      if ((skill.id === 'wm_basic_combo'||(skill.id==='wm_sst'&&e.vfxType?.startsWith('form_'))) && e.weaponSubType && isSwordForm(e.weaponSubType)) {
        const form = SWORD_LOOKS[e.weaponSubType];
        this.stamp(form.impact, e.tick, x, y, form.impactSize, 12, p.facing, 0.16, 3, 0, form.impactHeight, form.tint);
        if(e.vfxType==='form_quake'||(e.weaponSubType==='bludgeon'&&skill.slotKey==='X'))
          this.stamp('burst',e.tick,x,pt.y-4,82,12,1,0,0,0,.32,0xc09c68);
        if (e.type === 'counter') this.stamp('nova', e.tick, x, y, 35, 8, p.facing);
        continue;
      }
      if (
        mark && !e.awakeningTier &&
        !['X', 'Z'].includes(skill.slotKey) &&
        (e.hitIndex === 0 || e.hitIndex === skill.timeline.hits.length - 1)
      ) {
        this.stamp(mark, e.tick, x, y, tier ? 84 : 50, 12, p.facing, 0.18, 5);
      }
      if (e.awakeningTier) {
        if (e.contact) {
          const facing = e.facing ?? p.facing;
          const color = production?.color ?? ART_JOBS[job].color;
          const final = e.finalBeat === true;
          this.stamp(brush, e.tick, x, y, final ? 56 + tier * 11 : 32 + tier * 3,
            final ? 14 : 7, facing, .18, 3, 0, .84, color);
          this.stamp(final ? 'shards' : 'burst', e.tick, x, y, final ? 44 + tier * 6 : 19,
            final ? 11 : 5, facing, .36, final ? 11 : 2, final ? 11 : 0);
        }
        continue;
      }
      if (
        (e.vfxType === 'air_z_impact' || e.vfxType === 'air_z_eagle_dive') &&
        !this.lowQuality &&
        !this.art.v34Sheets.simplifiedEffects &&
        this.art.v34Sheets.getVfxSheet('air_z_impact_wave')
      ) {
        continue;
      }
      const gun =
        motion === 'gun' &&
        firesHeldGun(skill) &&
        !skill.isDashAttack &&
        !skill.id.startsWith('dash_attack_') &&
        skill.id !== 'launcher_f' && skill.id !== 'spitfire_q' &&
        e.vfxType !== 'laser_beam_sheet' && e.vfxType !== 'air_z_gun_fan';
      if (gun) {
        this.traces.push({
          tick: e.tick,
          ax: p.x + p.facing * 47 * actorScale(job),
          ay: p.y - p.z - 67 * actorScale(job),
          bx: x,
          by: y,
          color: e.weaponSubType==='auto_gun'?0x9dd9ef:e.weaponSubType==='revolver'?0xffce83:ART_JOBS[job].color,
        });
        if (this.traces.length > 20) this.traces.shift();
      }
      const radius = tier
        ? 74 + tier * 17
        : skill.slotKey === 'X'
          ? 27
          : skill.slotKey === 'Z'
            ? 35
            : 48;
      this.stamp(
        gun && (brush === 'bullet' || brush === 'muzzle') ? 'burst' : brush,
        e.tick,
        x,
        y,
        radius,
        tier ? 21 : 13,
        p.facing,
        0.25,
        skill.slotKey === 'Z' ? 16 : 4,
      );
      if (skill.timeline.hits.length > 1 && e.hitIndex === skill.timeline.hits.length - 1) {
        this.stamp(
          gun ? 'muzzle' : tier ? 'nova' : 'cross',
          e.tick + 2,
          x,
          y,
          radius * 1.14,
          12,
          p.facing,
          -0.45,
          7,
        );
      }
      this.stamp(
        e.type === 'counter' ? 'nova' : 'shards',
        e.tick,
        x,
        y,
        e.type === 'counter' ? 36 : 23,
        8,
        p.facing,
        0.2,
      );
    }
    return rest;
  }
  sync(tick: number, marked?:Vec3): void {
    this.pool.prune(tick);
    this.lines.clear();
    for (let i=this.thunderFlashes.length-1;i>=0;i--) {
      const flash=this.thunderFlashes[i], age=tick-flash.tick;
      if(age >= (flash.interrupted ? 14 : 16)) this.thunderFlashes.splice(i,1);
      else drawThunderFlash(this.lines,flash,age);
    }
    for (let i = this.landings.length - 1; i >= 0; i--) {
      const l = this.landings[i], age = tick - l.tick;
      if (age >= 15) { this.landings.splice(i, 1); continue; }
      const t = age / 15, spread = (9 + 32 * t) * (.7 + l.strength * .6);
      for (const side of [-1, 1]) {
        this.lines.moveTo(l.x + side * spread * .44, l.y + 2)
          .quadraticCurveTo(l.x + side * spread * .82, l.y + 3, l.x + side * spread, l.y - 3 - t * 4)
          .stroke({color:0xd3ba90, width:2.4 * (1 - t) + .5, alpha:.84 * (1 - t)});
        for (let k=0; k<3; k++) {
          const x=l.x+side*spread*(.74+k*.32), y=l.y-2-(5+k*3)*Math.sin(t*Math.PI);
          this.lines.moveTo(x,y).lineTo(x+side*(2+k), y-1)
            .stroke({color:0xead1a3, width:1.6, alpha:(1-t)*.9});
        }
      }
    }
    if (marked) {
      const x = marked.x,
        y = marked.y - marked.z - 39,
        w = 18 + Math.sin(tick * 0.14) * 2;
      this.lines
        .moveTo(x - w, y - 2)
        .quadraticCurveTo(x - 5, y + 11, x + 4, y + 2)
        .quadraticCurveTo(x + 12, y - 6, x + w, y - 2)
        .stroke({ color: 0x93f3ef, width: 2.2, alpha: 0.92 });
    }
    for(const sprite of this.bolts)sprite.visible=false;
    let count=0;
    for (let i = this.traces.length - 1; i >= 0; i--) {
      const t = this.traces[i],
        age = tick - t.tick;
      const duration=t.launch?10:5;
      if (age >= duration) {
        this.traces.splice(i, 1);
        continue;
      }
      const start=age*.8/duration,alpha=1-age/duration;
      const x=t.ax+(t.bx-t.ax)*start,y=t.ay+(t.by-t.ay)*start;
      if(this.bank){
        const dx=t.bx-x,dy=t.by-y,span=Math.hypot(dx,dy);
        if(span<10)continue;
        const bolt=this.bolts[count]??(this.bolts[count]=this.root.addChild(new Sprite()));
        count++;
        const key=this.bank.has('bullet')?'bullet':this.bank.has('lance')?'lance':'charge';
        const rotation=Math.atan2(dy,dx);
        paintSprite(bolt,this.bank,key,1+(age>1?1:0),t.bx,t.by,Math.min(span,158),key==='charge'?24:44,
          1,alpha,1,.5,rotation,t.color);
        continue;
      }
      if(t.launch){
        const mx=(x+t.bx)/2,my=(y+t.by)/2;
        for(const flank of [-1,1]){
          this.lines.moveTo(x,y).quadraticCurveTo(mx,my+flank*11*alpha,t.bx,t.by)
            .stroke({color:t.color,width:2.2,alpha:.9*alpha});
        }
        this.lines.ellipse(t.bx,t.by,10+age*1.5,6+age).stroke({color:0xa8faff,width:2,alpha});
        this.lines.moveTo(t.bx,t.by+9).lineTo(t.bx,t.by-15-4*age).stroke({color:0xe7ffff,width:3,alpha});
      }
      this.lines.moveTo(x,y).lineTo(t.bx,t.by).stroke({color:t.color,width:6,alpha:.34*alpha});
      this.lines.moveTo(x,y).lineTo(t.bx,t.by).stroke({color:0xfff7d1,width:1.8,alpha});
    }
    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i],
        age = tick - s.tick;
      if (age >= s.duration) {
        this.recycle(i);
        continue;
      }
      s.sprite.visible = age >= 0;
      if (age < 0) continue;
      if (s.animation) {
        const {frames,key,toss}=s.animation;
        const flight=toss&&age<4;
        const index=Math.min(frames.length-1,toss?(flight?0:1+Math.floor((age-4)/4)):Math.floor(age*frames.length/s.duration));
        s.sprite.texture=frames[index]!;
        s.sprite.label='skill:'+key+'/'+index;
        if(toss){
          const u=Math.min(1,age/4);
          s.sprite.position.set(toss.x+(s.x-toss.x)*u,toss.y+(s.y-toss.y)*u-26*Math.sin(u*Math.PI));
          s.sprite.anchor.set(.5,flight?.5:.94);
          const scale=(flight?41:s.radius)/Math.max(frames[2]!.width,frames[2]!.height);
          s.sprite.scale.set(scale*s.facing,scale);
          s.sprite.rotation=flight?s.facing*u*1.6:0;
          s.sprite.alpha=Math.min(1,(s.duration-age)/6);
          continue;
        }
      } else if (s.sequence) {
        const { sheet, tier } = s.sequence;
        s.sprite.texture = sheet.frames[selectVfxSheetFrameIndex(sheet.spec, age, tier)]!;
      }
      const t = age / s.duration,
        pop = 0.62 + Math.min(1, age / 3) * 0.42 + t * 0.26;
      s.sprite.position.set(s.x + s.travel * t * s.facing, s.y - s.rise * t);
      const scale = (s.radius * pop) / Math.max(s.sprite.texture.width, s.sprite.texture.height);
      s.sprite.scale.set(scale * s.facing, scale * s.stretch);
      s.sprite.rotation = (t - 0.2) * s.spin * s.facing;
      s.sprite.alpha = Math.min(1, (1 - t) * 1.65);
    }
  }
  clear(): void {
    this.heldThrow = undefined;
    this.lastSlam = undefined;
    this.muzzleByBeat.clear();
    this.pool.resetRoom();
    while (this.active.length) this.recycle(this.active.length - 1);
    this.traces.length = 0;
    this.bank=undefined;
    for(const sprite of this.bolts)sprite.visible=false;
    this.landings.length = 0;
    this.thunderFlashes.length = 0;
    this.lines.clear();
  }
  destroy(): void {
    if (!this.root.destroyed) this.root.destroy({ children: true });
    this.active.length = this.free.length = this.traces.length = this.landings.length = this.thunderFlashes.length = 0;
  }
}
