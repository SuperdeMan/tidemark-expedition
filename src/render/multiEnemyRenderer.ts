import { monsterName, caption } from '@core/displayNames';
import { computeHitFeedback, enemyPose, enemyPoseFromIndex, paintEnemyPose, rotateGrabbedPose, defeatMotion, POSE_FRAME } from './enemyMotion';
import { drawChargeLane, drawGroundWarning } from './groundWarning';
import { campFire, cocoon, durability, elementalStrike, seal, treasure, walkerCannon, wardGem } from './fieldArt';
import { drawConductorCharge } from './thunderArt';
import {fieldCircle} from './fieldCircle';
import { drawKickFootwork } from './kickFootwork';
import type { DefeatedEnemy } from '@core/enemyFeedback';
import { ELEMENT_NAMES_CN, type CombatEvent, type ProtectionVisualSnapshot } from '@core/types';
import { Container, Graphics, Sprite, Text, TextStyle, type Texture } from 'pixi.js';
import type { WorldArt } from './worldArt';
import type { Brush } from './worldLooks';
import {
  AFFIX_CONSTANTS,
  BERSERK_PUSH_RADIUS_PX,
  BERSERK_PUSH_TELEGRAPH_TICKS,
  MATEKA_ALTARS,
  getGiantBossProfile,
  type ActiveAffixHazard,
  type ActivePuzzleState,
  type ActiveTelegraph,
  type ChampionAffix,
  type CompanionApcEntity,
  type DungeonEnemyInstance,
  type EgeneWallChargeEncounter,
  type ElementalDisasterProc,
  type ExplosiveCorpseBomb,
  type GroundLootEntity,
  type MatekaVolcanoEncounter,
  type RegionalEnvironmentRuntime,
  type RoomFairyOrb,
  type SoloEncounterRuntime,
  type SummonedRobotEntity,
  type TogOrbEncounter,
} from '@core/index';
import { remapTextureWithPaletteLut, resolveEnemyPaletteState } from './paletteLut';
import { drawProtectionAndReboundIndicators } from './basicPoseFallback';
import { FrozenVisualLockCache, StatusOverlayRenderer } from './statusOverlayRenderer';

const AFFIX_NAMES: Record<ChampionAffix, string> = {
  fortified: '坚甲', swift: '疾行', fiery: '灼热', vampiric: '汲血', explosive: '爆裂',
  icy_aura: '冰环', lightning_shell: '雷壳', dark_blind: '暗幕', blink_step: '闪步', gravity_well: '重力',
};

const STRIKE_BRUSH: Record<string, Brush> = {
  heavy_charge:'burst', tau_king_boss:'pillar', lightning_caller:'lightning', frost_mage:'shards',
  binoche_boss:'meteor', zombie_king_boss:'brand', sieghart_boss:'lightning', lotus_apostle_boss:'vortex',
  headless_knight_boss:'slash', shadow_kage_boss:'cross', skasa_dragon_boss:'shards', guardian_reflect_elite:'guard',
  borodin_king_boss:'pillar', mecha_tau_boss:'laser', nugol_worm_boss:'storm', delezie_phantom_boss:'brand',
  anton_tog_boss:'vortex', anton_agnes_boss:'guard', anton_egene_boss:'burst', anton_mateka_boss:'nova',
  anton_heart_boss:'pillar', soldoros_f100_boss:'cross', arena_mirror_apc:'slash',
};

const LOOT_COLORS: Record<GroundLootEntity['rarity'], number> = {
  common: 0xdbe2eb,
  uncommon: 0x52c8ff,
  rare: 0xb77cff,
  unique: 0xff5eb3,
  legendary: 0xff8a2b,
  epic: 0xffc63b,
};

function makeLabelStyle(fill: string, fontSize = 11): TextStyle {
  return new TextStyle({
    fontFamily: 'system-ui, sans-serif',
    fontSize,
    fontWeight: 'bold',
    fill,
    dropShadow: { color: '#000', blur: 3, distance: 1, alpha: 1 },
  });
}

// P1-06: Shared static TextStyles — zero per-frame allocations!
const STYLE_RESET_WHEEL = makeLabelStyle('#8CF0FF', 10);
const STYLE_SWITCH_DONE = makeLabelStyle('#6DF59A', 11);
const STYLE_SWITCH_PENDING = makeLabelStyle('#FFE48A', 11);
const STYLE_FAIRY = makeLabelStyle('#FFEFA8', 11);
const STYLE_ROBOT = makeLabelStyle('#8CF4FF', 10);
const STYLE_APC = makeLabelStyle('#7DF9B8', 11);
const STYLE_TELEGRAPH = makeLabelStyle('#FFE58F', 11);
const STYLE_DISASTER = makeLabelStyle('#FFF0A3', 12);
const STYLE_LOOT_BY_RARITY: Record<GroundLootEntity['rarity'], TextStyle> = {
  common: makeLabelStyle('#DBE2EB', 11),
  uncommon: makeLabelStyle('#52C8FF', 11),
  rare: makeLabelStyle('#B77CFF', 11),
  unique: makeLabelStyle('#FF5EB3', 11),
  legendary: makeLabelStyle('#FF8A2B', 11),
  epic: makeLabelStyle('#FFC63B', 11),
};
const STYLE_ENEMY_DEFAULT = makeLabelStyle('#F2E7D3', 11);
const STYLE_ENEMY_LEADER = makeLabelStyle('#FFDC93', 12);
const STYLE_ENEMY_GROGGY = makeLabelStyle('#FFF370', 11);
const STYLE_ENEMY_DANGER = makeLabelStyle('#FF6B9E', 11);
const STYLE_ENEMY_FLAME = makeLabelStyle('#FF9642', 11);
const STYLE_ENEMY_AFFIX = makeLabelStyle('#D29CFF', 11);

/**
 * Renders simultaneous multi-enemy waves, Loot Light Columns, Fairy Shrine Orb,
 * 3-Channel Ground Telegraphs, Mechanic Persistent Robots, Companion APCs,
 * and Natural Guardian 5pc Elemental Disasters with ZERO per-frame Text leaks!
 */
/**
 * Procedural 3-channel reflect shield emblem denoting WHICH attack type gets reflected
 * (physical = crossed sword silhouette + ban slash; magical = 4-point arcane star + ban slash).
 * Drawn on the shared shield layer for both atlas sprites and geometric fallbacks.
 */
export function drawReflectEmblem(
  g: Graphics,
  mode: 'physical' | 'magical',
  cx: number,
  cy: number,
  highContrast = false
): void {
  const ringR = 13;
  const accent = mode === 'physical' ? 0xff4b5c : 0x45d1ff;
  const glyph = highContrast ? 0xffffff : mode === 'physical' ? 0xffe4e7 : 0xe3faff;

  // High-contrast dark badge backing (ensures readability under crowd overlap and dark/bright maps)
  g.circle(cx, cy, ringR + (highContrast ? 2 : 0))
    .fill({ color: 0x100c16, alpha: 0.9 })
    .stroke({ color: accent, width: highContrast ? 3 : 2.2 });

  if (mode === 'physical') {
    // Distinct sword silhouette (vertical blade + crossguard + pommel)
    g.poly([cx, cy - 8, cx + 2.6, cy - 3, cx + 2, cy + 3, cx - 2, cy + 3, cx - 2.6, cy - 3]).fill(glyph);
    g.rect(cx - 6, cy + 2.5, 12, 2.2).fill(glyph);
    g.rect(cx - 1.5, cy + 4.5, 3, 3.8).fill(glyph);
  } else {
    // Distinct 4-point arcane star + inner orb (clearly non-sword silhouette)
    g.poly([
      cx, cy - 8.5,
      cx + 2.6, cy - 2.6,
      cx + 8.5, cy,
      cx + 2.6, cy + 2.6,
      cx, cy + 8.5,
      cx - 2.6, cy + 2.6,
      cx - 8.5, cy,
      cx - 2.6, cy - 2.6,
    ]).fill(glyph);
    g.circle(cx, cy, 2.4).fill(accent);
  }

  // Diagonal reflection slash across badge showing "this attack type is reflected"
  g.moveTo(cx - 8.5, cy - 8.5)
    .lineTo(cx + 8.5, cy + 8.5)
    .stroke({ color: accent, width: highContrast ? 2.8 : 2.2 });
}

// Keep a moving giant inside the top of the viewport. The height passed
// into paintEnemyPose applies to the body and its flash, including on death.
function giantHeight(height:number,footY:number,scale:number){
  return Math.min(height*Math.min(1.9,scale*.65),Math.max(height,(footY-48)/1.06));
}

export class MultiEnemyAndLootRenderer {
  public highContrast=false;
  public reduceShake=false;
  public simplifiedEffects=false;
  public readonly telegraphLayer = new Container();
  public readonly lootLayer = new Container();

  private readonly telegraphGfx = new Graphics();
  private readonly lootGfx = new Graphics();
  private readonly lootLabels = new Container();
  private readonly artObjects = new Map<string,Sprite>();
  private readonly frozenLock = new FrozenVisualLockCache<Texture>();
  /** P1-06: Keyed reusable Text pool for puzzles, fairies, loot, robots, APCs & telegraphs. */
  private readonly labelPool = new Map<string, Text>();
  private readonly enemyNodes = new Map<
    number,
    {
      root: Container;
      shadow: Graphics;
      body: Container;
      sprite: Graphics;
      pixel?: Sprite;
      pixelFlash?: Sprite;
      crest?: Sprite;
      bars: Graphics;
      nameTxt: Text;
      statusOverlay: StatusOverlayRenderer;
      protectionGfx: Graphics;
    }
  >();
  private readonly defeats = new Map<number, DefeatedEnemy>();
  private broken?: {env:RegionalEnvironmentRuntime;tick:number};

  public ingest(events: CombatEvent[], room: string): void {
    for (const event of events) {
      const death = event.defeat;
      if (event.type === 'enemy_defeated' && death?.room === room) this.defeats.set(death.uid, death);
    }
  }

  private ensureNode(uid: number, worldLayer: Container) {
    let node = this.enemyNodes.get(uid);
    if (!node) {
      const root = new Container();
      const shadow = new Graphics();
      const body = new Container();
      const sprite = new Graphics();
      const bars = new Graphics();
      const nameTxt = new Text({ text: '', style: STYLE_ENEMY_DEFAULT });
      const statusOverlay = new StatusOverlayRenderer();
      const protectionGfx = new Graphics();
      nameTxt.anchor.set(0.5);
      body.addChild(sprite, bars, nameTxt);
      root.addChild(shadow, body, statusOverlay.root, protectionGfx);
      worldLayer.addChild(root);
      node = { root, shadow, body, sprite, bars, nameTxt, statusOverlay, protectionGfx };
      this.enemyNodes.set(uid, node);
    }
    return node;
  }

  constructor() {
    this.telegraphLayer.addChild(this.telegraphGfx);
    this.lootLayer.addChild(this.lootGfx, this.lootLabels);
  }

  private setPooledLabel(
    usedKeys: Set<string>,
    key: string,
    text: string,
    style: TextStyle,
    x: number,
    y: number
  ): void {
    usedKeys.add(key);
    let lbl = this.labelPool.get(key);
    if (!lbl) {
      lbl = new Text({ text, style });
      lbl.anchor.set(0.5);
      this.lootLabels.addChild(lbl);
      this.labelPool.set(key, lbl);
    } else {
      if (lbl.text !== text) lbl.text = text;
      if (lbl.style !== style) lbl.style = style;
    }
    lbl.position.set(x, y);
    lbl.visible = true;
  }

  public sync(
    worldLayer: Container,
    enemies: DungeonEnemyInstance[],
    loot: GroundLootEntity[],
    fairy: RoomFairyOrb | null,
    telegraphs: ActiveTelegraph[],
    tick: number,
    puzzle: ActivePuzzleState | null = null,
    robots: SummonedRobotEntity[] = [],
    companionApcs: CompanionApcEntity[] = [],
    disasters: ElementalDisasterProc[] = [],
    interpolatedEnemyPos?: Map<number, { x: number; y: number; z: number }>,
    worldArt?: WorldArt,
    affixHazards: readonly ActiveAffixHazard[] = [],
    explosiveBombs: readonly ExplosiveCorpseBomb[] = [],
    roomContext?: {
      dungeonId?: string;
      roomCoord?: string;
      cacheOpen?: boolean;
      order?:import('@core/fieldOrders').FieldOrder;
      mirror?:import('@core/fieldOrders').MirrorChallenge;
      soloEncounter?: SoloEncounterRuntime | null;
      regionalEnv?: RegionalEnvironmentRuntime | null;
      togEncounter?: TogOrbEncounter | null;
      egeneEncounter?: EgeneWallChargeEncounter | null;
      matekaEncounter?: MatekaVolcanoEncounter | null;
      playerPos?: { x: number; y: number; z: number; facing: 1 | -1 };
      walkXMax?: number;
      getEnemyProtection?: (uid: number) => ProtectionVisualSnapshot | undefined;
    },
  ): void {
    const lockSession = roomContext?.roomCoord ?? 'room';
    const giantProfile =
      roomContext?.dungeonId && roomContext?.roomCoord
        ? getGiantBossProfile(roomContext.dungeonId, roomContext.roomCoord)
        : null;
    // 1. Sync Enemy Nodes into Y-sorted worldLayer
    const activeIds = new Set<number>();
    for (const e of enemies) {
      activeIds.add(e.uid);
      const node = this.ensureNode(e.uid, worldLayer);

      const pos = interpolatedEnemyPos?.get(e.uid);
      const ex = pos ? pos.x : e.x;
      const ey = pos ? pos.y : e.y;
      const ez = pos ? pos.z : e.z;
      const atlas = worldArt?.enemies.get(e.def.id);
      const scavenger = e.def.id === 'mob_goblin_thrower';
      node.root.position.set(ex, ey);
      node.root.zIndex = Math.round(ey);
      const hero=roomContext?.playerPos;
      const giant=giantProfile && e.def.id===giantProfile.bossId;
      const visualHeight=giant ? giantHeight(e.def.hurtboxHeight,ey,giantProfile.scaleMult) : e.def.hurtboxHeight;
      node.root.alpha=hero && Math.abs(hero.x-ex)<e.def.hurtboxHalfW+46 && Math.abs(hero.y-hero.z-ey+ez)<65 ? .84 : 1;

      const sScale = Math.max(0.42, 1 - ez / 340);
      node.shadow.clear();
      node.shadow
        .ellipse(0, 0, (e.def.hurtboxHalfW + 8) * sScale, (scavenger ? 7 : e.def.hurtboxHalfY + 2) * sScale)
        .fill({ color: 0x000000, alpha: scavenger ? 0.30 : 0.48 });
      if (ez<1) drawKickFootwork(node.shadow,e.kickDraw,tick,e.def.hurtboxHalfW);

      node.body.position.set(0, -ez);
      node.sprite.clear();
      node.sprite.scale.set(e.facing, 1);

      const isCounter = e.aiState === 'windup' || e.aiState === 'active_attack';
      const isGroggy = e.toughness.phase === 'groggy';
      const isHit = e.hitstopTicks > 0;
      const tell = telegraphs.find((t) => t.id === e.uid);
      const activeStatuses = e.statuses.filter((s) => s.remainingTicks > 0);
      const criticalTellActive = Boolean(
        tell ||
          (e.berserkTelegraphTicks ?? 0) > 0 ||
          (e.matekaWhiteFlashTicks ?? 0) > 0 ||
          e.matekaShieldActive ||
          e.agnesEyeOpen ||
          e.flameShieldActive ||
          e.reflectMode ||
          e.spinDeflectActive ||
          (e.exposedHeadTicks ?? 0) > 0,
      );

      // V34: Freeze / Petrify visual pose lock (runs BEFORE airborne lift/fall while Z tracks!)
      const hardLock = activeStatuses.find((s) => s.type === 'freeze' || s.type === 'petrify');
      let lockedPose = undefined as ReturnType<typeof enemyPose> | undefined;
      let effectiveFacing = e.facing;
      if (hardLock && (hardLock.type === 'freeze' || hardLock.type === 'petrify') && e.hp > 0) {
        const existing = this.frozenLock.get(lockSession, e.uid);
        const initialPose = existing
          ? (enemyPoseFromIndex(existing.poseFrameIndex) ?? enemyPose(e, tick, 30, tell))
          : enemyPose(e, tick, 30, tell);
        const lock = this.frozenLock.acquireOrCapture({
          sessionKey: lockSession,
          entityUid: e.uid,
          statusType: hardLock.type,
          frozenAtTick: hardLock.frozenAtTick ?? tick,
          facing: hardLock.frozenFacing ?? e.facing,
          capturedTick: tick,
          poseFrameIndex: POSE_FRAME[initialPose],
        });
        lockedPose = enemyPoseFromIndex(lock.poseFrameIndex);
        effectiveFacing = lock.facing;
      } else {
        this.frozenLock.release(lockSession, e.uid);
      }

      if (atlas) {
        if (!node.pixel) {
          node.pixel = new Sprite();
          node.body.addChildAt(node.pixel, 0);
        }
        if (!node.pixelFlash) {
          node.pixelFlash = new Sprite();
          node.pixelFlash.visible = false;
          node.body.addChildAt(node.pixelFlash, 1);
        }
        node.sprite.position.set(0, 0);
        this.drawMonsterArchetype(node.sprite,e,isCounter,isGroggy,isHit,tick,true);
        const pose=enemyPose(e,tick,30,tell,lockedPose);
        if(tell && e.overloadHits!==undefined){
          const y=-e.def.hurtboxHeight-15;
          for(let i=0;i<2;i++){
            const x=i*21-10;
            node.sprite.poly([x-8,y,x,y-8,x+8,y,x,y+8]).fill(i<e.overloadHits?0xa6ffe5:0x231722)
              .stroke({width:2,color:i<e.overloadHits?0x56cfb4:0xffc360});
          }
        }
        if(e.chainBeat&&tell){
          const y=-e.def.hurtboxHeight-15;
          for(let n=0;n<3;n++){
            const x=(n-1)*17;
            node.sprite.poly([x-6,y,x,y-9,x+6,y,x,y+9])
              .fill(n<e.chainBeat?0xffbd48:0x433036).stroke({width:1.6,color:0xffeba5});
          }
        }
        if(isGroggy){
          const h=-e.def.hurtboxHeight-9;
          node.sprite.ellipse(0,h,24,7).stroke({color:0xffec80,width:1.8,alpha:.8});
          for(let i=0;i<3;i++){
            const a=tick*.105+i*2.094;
            node.sprite.circle(24*Math.cos(a),h+7*Math.sin(a),3).fill(0xfff2b1);
          }
        }
        paintEnemyPose(
          node.pixel,
          atlas,
          pose,
          visualHeight,
          effectiveFacing,
          tick,
          e.lastImpact,
          activeStatuses.some(s=>s.type==='freeze'),
          this.reduceShake,
          node.pixelFlash,
        );
        // V34: Grabbed angle rotation (single deg->rad conversion on render side)
        if (e.state === 'grabbed' && e.grabAnchor) {
          rotateGrabbedPose(node.pixel,node.pixelFlash,e.grabAnchor.angleDeg,visualHeight);
        }
        // F01: Apply Giant Boss visual scale & visible weak-point framing while keeping collision hurtbox exact!
        if (giant) {

          node.sprite
            .ellipse(0, -e.def.hurtboxHeight * 0.55, e.def.hurtboxHalfW * 1.25, e.def.hurtboxHeight * 0.45)
            .stroke({ color: 0xffc86b, width: 2.2, alpha: 0.45 + 0.15 * Math.sin(tick * 0.08) });
        }
        // F04 & R15: Apply real per-instance 16-color indexed Palette LUT remapping (fallback to tint on degraded/simplified devices)
        const activeStatusTypes = activeStatuses.filter(s => s.translatedFrom !== 'poison').map(s => s.type);
        const lutSupported = typeof document !== 'undefined';
        const pal = resolveEnemyPaletteState({
          tier: e.def.tier,
          hasAffixes: e.affixes.length > 0,
          activeStatuses: activeStatusTypes,
          shaderSupported: lutSupported,
          simplifiedEffects: this.simplifiedEffects || this.reduceShake,
        });
        // Rank is shown by the medallion and health bar. Keep the creature's
        // own palette until an affix or an actual elemental state needs it.
        if(pal.presetId==='elite_gold')node.pixel.tint=0xffffff;
        else if (pal.mode === 'indexed_lut' && pal.presetId !== 'normal') {
          const remapped = remapTextureWithPaletteLut(node.pixel.texture, pal.presetId);
          if (remapped) {
            node.pixel.texture = remapped;
            node.pixel.tint = 0xffffff;
          } else {
            node.pixel.tint = pal.tint;
          }
        } else if (pal.presetId !== 'normal') {
          node.pixel.tint = pal.tint;
        } else {
          node.pixel.tint = 0xffffff;
        }
        if (tell?.lightningPhase) drawConductorCharge(node.sprite, tell, e.def.hurtboxHeight);
        if(e.def.tier!=='normal' && worldArt){
          if(!node.crest){node.crest=new Sprite();node.crest.anchor.set(.5);node.body.addChildAt(node.crest,Math.min(3,node.body.children.length));}
          const exposed=Boolean(e.exposedHeadTicks && e.exposedHeadTicks>0);
          const white=(e.matekaWhiteFlashTicks??0)>0;
          const guarded=e.matekaShieldActive || e.agnesEyeOpen || e.flameShieldActive || e.reflectMode || e.spinDeflectActive;
          const attack=pose==='strike';
          // The conductor releases at the locked ground mark. Keep the raised staff visible.
          node.crest.visible=Boolean(white||guarded||exposed||((attack||pose==='windup'||pose==='loaded') && e.aiMoveIcon!=='lightning'));
          if(node.crest.visible){
            const brush=white?'nova':exposed?'shards':guarded?'guard':STRIKE_BRUSH[e.def.aiStyle]??'slash';
            node.crest.texture=worldArt.brushes.get(brush)!;
            const radius=white||guarded?e.def.hurtboxHeight*.9:attack?Math.min(175,e.aiMoveHalfW*1.6):27;
            node.crest.width=radius;node.crest.height=radius*(attack && e.aiMoveShape==='rect'?.53:1);
            const forward=!guarded && !white && !exposed;
            node.crest.position.set(forward?e.facing*(attack?e.aiMoveOffsetX:e.def.hurtboxHalfW):0,-e.def.hurtboxHeight*(exposed?.86:.52));
            node.crest.alpha=white?.97:attack?.8:guarded?.48:.32+(e.aiTick%9)/32;
            node.crest.blendMode='add';
            node.crest.rotation=white?tick*.06:guarded?tick*.012:0;
          }
        }
      } else {
        if(worldArt)worldArt.missing.add('enemy/'+e.def.id);
        if(node.pixel)node.pixel.visible=false;
        if(node.pixelFlash){node.pixelFlash.visible=false;node.pixelFlash.alpha=0;}
        const fb = computeHitFeedback(tick, e.lastImpact, this.reduceShake);
        node.sprite.position.set(fb.trembleDx, 0);
        this.drawMonsterArchetype(node.sprite,e,isCounter,isGroggy,isHit,tick);
      }

      // V34: Grabbed light-lock ring + full 13-status overlay (clamped <=0.35 on Boss critical tells) + enemy protection bars
      if (e.state === 'grabbed') {
        node.sprite
          .ellipse(0, -e.def.hurtboxHeight * 0.5, e.def.hurtboxHalfW + 12, e.def.hurtboxHeight * 0.45)
          .stroke({ color: 0xffe46b, width: 2.4, alpha: 0.88 })
          .ellipse(0, -e.def.hurtboxHeight * 0.5, e.def.hurtboxHalfW + 6, e.def.hurtboxHeight * 0.36)
          .stroke({ color: 0x80f0ff, width: 1.5, alpha: 0.8 });
      }
      node.statusOverlay.setSheetLoader(worldArt?.v34Sheets);
      node.statusOverlay.sync({
        entityUid: e.uid,
        tick,
        x: 0,
        y: 0,
        z: ez,
        hurtboxHalfW: e.def.hurtboxHalfW,
        hurtboxHeight: visualHeight,
        statuses: activeStatuses,
        criticalTellActive,
        simplifiedEffects: this.simplifiedEffects,
        highContrast: this.highContrast,
        reduceShake: this.reduceShake,
      });
      node.protectionGfx.clear();
      const enemyProt = roomContext?.getEnemyProtection?.(e.uid);
      if (enemyProt) {
        drawProtectionAndReboundIndicators(node.protectionGfx, enemyProt, 0, 0, ez, this.highContrast);
      }

      // Overhead Mini HP + Toughness Bar
      const topY = -visualHeight - (e.def.id==='elite_thunder_kinol' ? 40 : scavenger ? 24 : 14);
      const bw = e.def.tier === 'boss' ? 84 : e.def.tier === 'elite' ? 62 : 44;
      node.bars.clear();
      const left=-bw/2, yBar=topY+7, health=Math.min(1,Math.max(0,e.hp/e.maxHp));
      const tint=e.def.tier==='boss'?0xff465e:e.affixes.length>0?0xbd78ff:0xef5342;
      node.bars.poly([left-4,yBar+2,left,yBar-1,-left,yBar-1,-left+4,yBar+2,-left,yBar+6,left,yBar+6])
        .fill(0x170e19).stroke({color:e.def.tier==='normal'?0x77483d:0xd8b06c,width:1});
      if(health>0){
        node.bars.rect(left,yBar,bw*health,5).fill(tint);
        node.bars.rect(left,yBar,bw*health,1.4).fill({color:0xfff3d6,alpha:.64});
        node.bars.rect(left,yBar+3.5,bw*health,1.5).fill({color:0x501635,alpha:.58});
      }
      if(e.def.tier==='boss'){
        // Echo the route-map crown. Especially important when a captain and
        // its escorts share a silhouette or a temporary status colour.
        const x=left-14,y=yBar+2;
        node.bars.poly([x-12,y,x,y-12,x+12,y,x,y+12])
          .fill(0x4d1926).stroke({color:0xf5c871,width:1.6});
        node.bars.poly([x-7,y-4,x-3,y-1,x,y-6,x+3,y-1,x+7,y-4,x+5,y+4,x-5,y+4])
          .fill(0xffdf95);
        node.bars.rect(x-4,y+5,8,1).fill(0xf7b34b);
      }
      if(e.def.tier!=='normal'){
        durability(node.bars,0,topY+18,e.toughness.current,e.toughness.max,isGroggy?0xffa567:0xb677ff);
      }

      const affixNames = e.affixes.map(a => AFFIX_NAMES[a]);
      const affixTag = affixNames.length ? `[${affixNames.join('/')}] ` : '';
      const nextName = e.repair ? '抢修 '+(Math.max(0,e.repair.tick-tick)/60).toFixed(1)+'s' : isGroggy
        ? `★破韧 ${monsterName(e.def,true)}`
        : (e.matekaWhiteFlashTicks ?? 0) > 0
          ? `⚡白光破招打字! ${monsterName(e.def,true)}`
          : e.matekaShieldActive
            ? `🛡蓝罩(${(e.matekaCollectedKanji ?? []).length}/4) ${monsterName(e.def,true)}`
            : e.agnesEyeOpen
              ? `👁紫眼反伤! ${monsterName(e.def,true)}`
              : e.togAbsorbedElement
                ? `◉${ELEMENT_NAMES_CN[e.togAbsorbedElement]}球 ${monsterName(e.def,true)}`
                : e.flameShieldActive
                  ? `🔥火盾 ${monsterName(e.def,true)}`
                  : `${affixTag}${scavenger ? '炭爪' : monsterName(e.def,true)}`;
      if (node.nameTxt.text !== nextName) {
        node.nameTxt.text = nextName;
      }
      const nextStyle =
        isGroggy || (e.matekaWhiteFlashTicks ?? 0) > 0
          ? STYLE_ENEMY_GROGGY
          : e.agnesEyeOpen || e.matekaShieldActive
            ? STYLE_ENEMY_DANGER
            : e.flameShieldActive
              ? STYLE_ENEMY_FLAME
              : e.affixes.length > 0
                ? STYLE_ENEMY_AFFIX
                : e.def.tier==='boss' ? STYLE_ENEMY_LEADER : STYLE_ENEMY_DEFAULT;
      if (node.nameTxt.style !== nextStyle) {
        node.nameTxt.style = nextStyle;
      }
      node.nameTxt.position.set(0, topY - 4);
      node.nameTxt.visible = !scavenger || (isCounter && !isHit) || isGroggy || e.affixes.length > 0;
    }

    for (const [uid, death] of this.defeats) {
      const motion = defeatMotion(death, tick);
      const atlas = worldArt?.enemies.get(death.species);
      if (motion.done || !atlas || activeIds.has(uid)) {
        this.defeats.delete(uid);
        continue;
      }
      activeIds.add(uid);
      const node = this.ensureNode(uid, worldLayer);
      node.root.position.set(motion.x, death.y);
      node.root.zIndex = Math.round(death.y);
      node.root.alpha = motion.alpha;
      node.body.position.set(0, -motion.z);
      node.shadow.clear().ellipse(0, 0, death.height * .31, death.height * .075).fill({color:0x130f12, alpha:.38});
      node.bars.visible = node.nameTxt.visible = false;
      node.statusOverlay.hide();
      node.protectionGfx.clear();
      this.frozenLock.release(lockSession, uid);
      if (node.crest) node.crest.visible = false;
      if (node.pixelFlash) {
        node.pixelFlash.visible = false;
        node.pixelFlash.alpha = 0;
      }
      node.sprite.clear();
      node.sprite.position.set(0, 0);
      if (!node.pixel) node.pixel = node.body.addChildAt(new Sprite(), 0);
      const height=giantProfile?.bossId===death.species
        ? giantHeight(death.height,death.y,giantProfile.scaleMult) : death.height;
      paintEnemyPose(node.pixel, atlas, motion.pose, height, death.facing, tick);
    }
    for (const [uid, node] of this.enemyNodes) {
      if (activeIds.has(uid)) continue;
      this.frozenLock.release(lockSession, uid);
      node.statusOverlay.destroy();
      worldLayer.removeChild(node.root);
      node.root.destroy({ children: true });
      this.enemyNodes.delete(uid);
    }

    const usedLabels = new Set<string>();
    const usedArt = new Set<string>();
    const place = (key:string, texture:Texture|undefined, x:number, y:number, h:number, facing=1) => {
      if(!texture)return;
      usedArt.add(key);
      let spr=this.artObjects.get(key);
      if(!spr){spr=new Sprite(texture);spr.anchor.set(.5,1);this.artObjects.set(key,spr);worldLayer.addChild(spr);}
      spr.texture=texture;spr.scale.set(facing*h/texture.height,h/texture.height);
      spr.position.set(x,y);spr.zIndex=Math.round(y);spr.rotation=0;spr.alpha=1;spr.tint=0xffffff;
      return spr;
    };

    // 2. Render 3-Channel Accessible Ground Telegraphs (Color + Shape + Progress Fill + Icon Label)
    this.telegraphGfx.clear();
    for (const tg of telegraphs) {
      const iconGlyph =
        tg.icon === 'frost' ? '❄' : tg.icon === 'shockwave' || tg.icon === 'lightning' ? '⚡' : tg.icon === 'spear' ? '🗡' : tg.icon === 'slash' ? '⚔' : '✊';

      drawGroundWarning(this.telegraphGfx,tg,this.highContrast);
      const source=enemies.find(e=>e.uid===tg.id);
      if(source?.chainBeat && source.dashEnd!==undefined){
        const sign=source.facing;
        for(let i=-2;i<=2;i++){
          const x=tg.x+i*tg.halfW*.35;
          this.telegraphGfx.moveTo(x-10*sign,tg.y-11).lineTo(x+5*sign,tg.y).lineTo(x-10*sign,tg.y+11)
            .stroke({width:3,color:0xfff2ab,alpha:.7+tg.progress*.3});
        }
      }
      this.setPooledLabel(
        usedLabels,
        `tg:${tg.id}`,
        `${iconGlyph} ${tg.label}`,
        STYLE_TELEGRAPH,
        tg.x,
        tg.lightningPhase ? tg.y + tg.halfY + 12 : tg.y - tg.halfY - 12
      );
    }

    // 2b. B1-02 / F05 Berserk Push true 180px XY circle boundary + expanding inner pulse ring
    for (const e of enemies) {
      if ((e.berserkTelegraphTicks ?? 0) > 0) {
        const rem = e.berserkTelegraphTicks ?? 0;
        const prog = Math.max(0, Math.min(1, 1 - rem / BERSERK_PUSH_TELEGRAPH_TICKS));
        const rOuter = BERSERK_PUSH_RADIUS_PX;
        const rInner = Math.max(12, rOuter * prog);
        this.telegraphGfx
          .circle(e.x, e.y, rOuter)
          .fill({ color: 0xffffff, alpha: this.highContrast ? 0.14 : 0.08 })
          .stroke({ color: 0xffffff, width: this.highContrast ? 3.5 : 2.5, alpha: 0.78 + prog * 0.22 })
          .circle(e.x, e.y, rInner)
          .stroke({ color: 0xffe066, width: 2.5, alpha: 0.55 + prog * 0.45 });
        this.setPooledLabel(
          usedLabels,
          `berserk:${e.uid}`,
          `⚠ 狂暴震退 ${(rem / 60).toFixed(2)}s`,
          STYLE_TELEGRAPH,
          e.x,
          e.y - e.def.hurtboxHeight - 26,
        );
      }
      if (e.affixes.includes('vampiric') && e.affixState) {
        const vx = e.x + 28;
        const vy = e.y - e.def.hurtboxHeight - 28;
        if (e.affixState.vampiricBlocked) {
          this.telegraphGfx
            .moveTo(vx - 6, vy - 6).lineTo(vx + 6, vy + 6)
            .moveTo(vx + 6, vy - 6).lineTo(vx - 6, vy + 6)
            .stroke({ color: 0xff4b6e, width: 2.5 });
        } else {
          this.telegraphGfx.circle(vx, vy, 5).fill({ color: 0xd92b4b, alpha: 0.9 });
        }
      }
      if (e.affixes.includes('lightning_shell') && (e.affixState?.lightningShellCharges ?? 0) > 0) {
        const pips = '⚡'.repeat(e.affixState!.lightningShellCharges);
        this.setPooledLabel(
          usedLabels,
          `lshell:${e.uid}`,
          pips,
          STYLE_TELEGRAPH,
          e.x,
          e.y - e.def.hurtboxHeight - 40
        );
      }
    }

    // R03: Render live world-space visual geometry, shapes & interaction ranges for ALL 7 Solo Encounters,
    // ALL 11 Regional Environment Objects (including live mounted AT-5T walker!), Mateka's 3 Altars + Orb, and Egene's Charge Lane!
    if (roomContext?.soloEncounter) {
      const se = roomContext.soloEncounter;
      const kind = se.def.kind;
      if (kind === 'void_rail_colors') {
        // Rail track (240 -> 480) + target socket ring
        this.telegraphGfx
          .moveTo(240, 390).lineTo(480, 390)
          .stroke({ color: 0x70f8ff, width: 5, alpha: 0.55 })
          .circle(480, 390, 30)
          .fill({ color: se.crateSocketed ? 0x51cf66 : 0x70f8ff, alpha: 0.22 })
          .stroke({ color: se.crateSocketed ? 0x6df59a : 0x70f8ff, width: 2.5, alpha: 0.9 });
        this.setPooledLabel(usedLabels, 'solo:void_sock', se.crateSocketed ? '✓ 卡槽已就位' : '◎ 卡槽目标', STYLE_TELEGRAPH, 480, 348);

        // Movable Void Crate with charge progress bar
        place('void-crate',worldArt?.objects.get('crates'),se.crateX,se.crateY,53);
        seal(this.telegraphGfx,se.crateX,se.crateY,39,tick,se.crateSocketed?0x86f4be:0xc4a5ff);
        if (!se.crateSocketed && se.railChargeTicks > 0)
          durability(this.telegraphGfx,se.crateX,se.crateY-58,se.railChargeTicks,36);

        this.setPooledLabel(
          usedLabels,
          'solo:void_crate',
          se.crateSocketed ? '✓ 符文箱' : '推箱 · 按住空格',
          STYLE_TELEGRAPH,
          se.crateX,
          se.crateY - 64,
        );

        // 4 Colored Memory Tiles (always drawn cleanly with distinct color + shape + order!)
        const tilePalette: Record<string, { hex: number; glyph: string; name: string }> = {
          red: { hex: 0xff5a5f, glyph: '▲', name: '红' },
          blue: { hex: 0x4dabf7, glyph: '■', name: '蓝' },
          yellow: { hex: 0xffd43b, glyph: '◆', name: '黄' },
          purple: { hex: 0xb197fc, glyph: '●', name: '紫' },
        };
        se.voidTiles.forEach((tile, idx) => {
          const tp = tilePalette[tile.color] ?? { hex: 0xffffff, glyph: '◆', name: tile.color };
          const isNext = !se.solved && se.crateSocketed && idx === se.progress;
          const tone=tile.stepped?0x6df59a:tp.hex;
          seal(this.telegraphGfx,tile.x,tile.y,34,tick,tone);
          if(isNext)wardGem(this.telegraphGfx,tile.x,tile.y-12,8,tp.hex,tick);

          this.setPooledLabel(
            usedLabels,
            `solo:vtile:${idx}`,
            tile.stepped ? `✓ #${idx + 1} ${tp.glyph}${tp.name}` : `#${idx + 1} ${tp.glyph}${tp.name}`,
            STYLE_TELEGRAPH,
            tile.x,
            tile.y - 32,
          );
        });
      } else if (kind === 'goblin_feed') {
        const pt = se.def.points[0] ?? { x: 760, y: 390 };
        place('feed-cart',worldArt?.objects.get('cart'),pt.x,pt.y,58);
        seal(this.telegraphGfx,pt.x,pt.y,44,tick,0xffbb62);

        this.setPooledLabel(usedLabels, 'solo:gob_cart', `⚙ 投喂战车 (${se.progress}/2)`, STYLE_TELEGRAPH, pt.x, pt.y - 66);
        se.feedEntities.forEach((g, idx) => {
          if (g.fed) return;
          place('feed-'+idx,worldArt?.enemies.get('mob_goblin_thrower')?.[0],g.x,g.y+4,55);
          seal(this.telegraphGfx,g.x,g.y,20,tick,0xffd672);

          this.setPooledLabel(usedLabels, `solo:gob:${idx}`, '● 击退入车 [X]', STYLE_TELEGRAPH, g.x, g.y - 48);
        });
      } else if (kind === 'charm_mirrors') {
        se.mirrors.forEach((m, idx) => {
          seal(this.telegraphGfx,m.x,m.y,24,tick,m.broken?0x5ef290:0x80deff);
          if(!m.broken)wardGem(this.telegraphGfx,m.x,m.y-29,20,0x80e7fa,tick);

          this.setPooledLabel(usedLabels, `solo:mir:${idx}`, m.broken ? '✓ 镜碎' : '◆ 反射镜 [X]', STYLE_TELEGRAPH, m.x, m.y - 64);
        });
      } else if (kind === 'decoy_spears') {
        se.def.points.forEach((pt, idx) => {
          const placed = se.decoys.some((d) => Math.hypot(d.x - pt.x, d.y - pt.y) < 55) || Boolean(se.decoys[idx]);
          this.telegraphGfx
            .circle(pt.x, pt.y, 34)
            .fill({ color: placed ? 0x51cf66 : 0xffd43b, alpha: 0.25 })
            .stroke({ color: placed ? 0x6df59a : 0xffec99, width: 2.5, alpha: 0.95 });
          this.setPooledLabel(usedLabels, `solo:dec:${idx}`, placed ? '✓ 免费诱饵就位' : '◎ 放诱饵 [空格]', STYLE_TELEGRAPH, pt.x, pt.y - 44);
        });
      } else if (kind === 'inner_world_pillars') {
        se.pillars.forEach((pil, idx) => {
          seal(this.telegraphGfx,pil.x,pil.y,30,tick,pil.broken?0x70ffc4:0xc596ff);
          if(!pil.broken)place('pillar-'+idx,worldArt?.objects.get('obelisk'),pil.x,pil.y,70);

          this.setPooledLabel(usedLabels, `solo:pil:${idx}`, pil.broken ? '✓ 已击碎' : '▮ 暗影柱 [X]', STYLE_TELEGRAPH, pil.x, pil.y - 78);
        });
      } else if (kind === 'bakal_rhythm') {
        se.bakalCrystals.forEach((c, idx) => {
          seal(this.telegraphGfx,c.x,c.y,24,tick,c.broken?0x71e9b7:0xff9430);
          if(!c.broken)wardGem(this.telegraphGfx,c.x,c.y-26,18,0xfb8636,tick);

          this.setPooledLabel(usedLabels, `solo:bak:${idx}`, c.broken ? '✓ 龙晶碎' : caption("◆ 阿铎兰龙晶 [X]"), STYLE_TELEGRAPH, c.x, c.y - 62);
        });
        if (se.isClaimingDirectionQte() && roomContext.playerPos) {
          const nextDir = se.bakalRhythmSeq[se.bakalBeatIndex] ?? '';
          const arrowMap: Record<string, string> = { left: '←', right: '→', up: '↑', down: '↓' };
          this.setPooledLabel(
            usedLabels,
            'solo:bak_qte',
            `🎵 龙吟节拍：按 ${arrowMap[nextDir] ?? nextDir} (${se.bakalBeatIndex}/${se.bakalRhythmSeq.length})`,
            STYLE_TELEGRAPH,
            roomContext.playerPos.x,
            roomContext.playerPos.y - 135,
          );
        }
      } else if (kind === 'zombie_carry') {
        const altars = [
          { id: 'altar_1', x: 380, y: 430 },
          { id: 'altar_2', x: 660, y: 475 },
        ];
        altars.forEach((a, idx) => {
          const filled = se.corpses.some((c) => c.placedAltarId === a.id);
          this.telegraphGfx
            .circle(a.x, a.y, 38)
            .fill({ color: filled ? 0x51cf66 : 0xff922b, alpha: 0.24 })
            .stroke({ color: filled ? 0x6df59a : 0xffd43b, width: 2.8, alpha: 0.95 });
          this.setPooledLabel(usedLabels, `solo:zalt:${idx}`, filled ? '✓ 阵圈已放尸' : '◎ 祭坛阵圈 [空格放下]', STYLE_TELEGRAPH, a.x, a.y - 48);
        });
        se.corpses.forEach((c, idx) => {
          if (c.placedAltarId) return;
          const cx = c.carried && roomContext.playerPos ? roomContext.playerPos.x : c.x;
          const cy = c.carried && roomContext.playerPos ? roomContext.playerPos.y - 42 : c.y;
          const fallen=place('corpse-'+idx,worldArt?.enemies.get('mob_zombie_ghoul')?.[0],cx-29,cy,69);
          if(fallen){fallen.rotation=Math.PI*.5;fallen.tint=0xb2a0cc;}
          seal(this.telegraphGfx,cx,cy,33,tick,c.carried?0xffda66:0xd584fd);

          this.setPooledLabel(usedLabels, `solo:zcorp:${idx}`, c.carried ? '📦 搬运中' : '📦 僵尸 [空格搬运]', STYLE_TELEGRAPH, cx, cy - 24);
        });
      }
    }

    if(roomContext?.cacheOpen!==undefined){
      const open=roomContext.cacheOpen;
      place('cache',worldArt?.objects.get(open?'cart':'crates'),700,352,78);
      if(!open){
        seal(this.telegraphGfx,700,352,62,tick,0xffda77);
        wardGem(this.telegraphGfx,700,251+Math.sin(tick*.075)*4,10,0xffd555,tick);
        this.setPooledLabel(usedLabels,'cache','清场开启 · 装备密库',STYLE_FAIRY,700,224);
      }
    }
    const order=roomContext?.order;
    if(order?.result==='waiting'){
      const g=this.telegraphGfx;
      if(order.kind==='hold'){
        const {x,y,radius}=order,progress=order.progress/72;
        g.ellipse(x,y,radius,radius/1.65).fill({color:0x215673,alpha:.22})
          .stroke({color:0x89dcff,width:2,alpha:.86});
        for(let i=0;i<30;i++){
          const t=i/30*Math.PI*2-Math.PI*.5,lit=i/30<progress;
          g.circle(x+Math.cos(t)*radius,y+Math.sin(t)*radius/1.65,lit?4:2)
            .fill({color:lit?0xc3ffcd:0x7ca4c0,alpha:.95});
        }
        place('signal-post',worldArt?.objects.get('banner'),x-98,y-36,89);
      }
      if(order.kind==='pursuit'){
        const runner=enemies.find(e=>e.uid===order.target);
        if(runner){
          const x=runner.x,y=runner.y-runner.z-runner.def.hurtboxHeight-50;
          g.moveTo(x-12,y+13).lineTo(x-12,y-19).stroke({color:0xffedb8,width:2});
          g.poly([x-11,y-18,x+12,y-11,x-11,y-4]).fill(0xffbf46).stroke({width:1.5,color:0x583816});
          seal(g,x,runner.y,43,tick,0xffcd61);
        }
      }
      if(order.kind==='outpost')place('outpost',worldArt?.objects.get('banner'),700,245,126);
    }
    if(roomContext?.mirror&&!roomContext.mirror.shattered&&enemies.length){
      const e=enemies[0],g=this.telegraphGfx,m=roomContext.mirror;
      seal(g,e.x,e.y,79,tick,0xb598fd);
      for(let i=m.hits.size;i<3;i++){
        const a=tick*.032+i*Math.PI*2/3,x=e.x+Math.cos(a)*74,y=e.y-84+Math.sin(a)*22;
        g.poly([x,y-16,x+7,y,x,y+13,x-7,y]).fill({color:0x967be8,alpha:.86}).stroke({width:1.5,color:0xf3e6ff});
      }
    }
    if (roomContext?.regionalEnv) {
      const env=roomContext.regionalEnv,d=env.def,g=this.telegraphGfx;
      const {x,y,kind}=d;
      if(kind==='at5t_mech' && env.mechHp>0){
        const rider=env.mechMounted && roomContext.playerPos;
        const px=rider?rider.x:env.interactionPoint.x,py=rider?rider.y-rider.z:env.interactionPoint.y;
        const h=rider?148:103;
        const chassis=place('walker',worldArt?.objects.get('robot'),px,py+4,h,-(rider?rider.facing:1));
        if(chassis){
          chassis.tint=env.mechOverheated?0xff8066:0xc1dbfb;
          if(rider){
            chassis.zIndex=Math.round(py)+100;
            chassis.x-=rider.facing*env.mechFlash*.55;
          }
        }
        if(rider)walkerCannon(g,px,py-81,rider.facing,env.mechHeat,env.mechFlash,env.mechOverheated,tick,this.reduceShake);

        seal(g,px,py,52,tick,env.mechOverheated?0xff7853:0x73d8ff);
        durability(g,px,py-h-4,env.mechHp,d.mechHp??2500,0x76ceff);
        this.setPooledLabel(usedLabels,'env:walker',env.mechOverheated?
          (env.mechRecoveryTicks?'过热 · '+(env.mechRecoveryTicks/60).toFixed(1)+' 秒后可开炮':'过热 · 脱离后重新登乘'):
          rider?'热量 '+env.mechHeat+'%':'AT-5T · 靠近登乘',
          STYLE_TELEGRAPH,px,py-h-19);
      }else if(kind==='frost_chill_campfire'){
        g.circle(x,y,d.campfireRadiusPx??140).fill({color:0xff9d35,alpha:.07}).stroke({color:0xffb673,width:2,alpha:.8});
        seal(g,x,y,34,tick,0xffac51);campFire(g,x,y,tick);
        this.setPooledLabel(usedLabels,'env:camp','篝火 · 寒意 '+Math.round(env.chillMeter)+'%',STYLE_FAIRY,x,y-64);
      }else if(kind==='blood_cocoon' && !env.destroyed && !env.cocoonHatched){
        cocoon(g,x,y,tick);durability(g,x,y-78,env.objectHp,d.hp??260,0xf75562);
        this.setPooledLabel(usedLabels,'env:cocoon','血茧 '+(env.cocoonTicksRemaining/60).toFixed(1)+'s · X 击碎',STYLE_TELEGRAPH,x,y-93);
      }else if(kind==='sniper_crates'){
        const cx=d.crateX??620,cy=d.crateY??390;
        const lock=d.lockTicks??54, left=90-env.sniperCycle;
        if(left<=lock){
          const p=1-left/lock;
          const end=env.crateIntact?cx:56;
          drawChargeLane(g,(x+end)/2,y,(x-end)/2,46,p,-1,0xff9575,0xcc3323,this.highContrast);
          const px=Math.max(end,Math.min(x,roomContext.playerPos?.x??cx));
          g.moveTo(x,y-42).lineTo(px,y-44).stroke({color:0xff5c41,width:1.5+p,alpha:.8});
          g.circle(px,y-44,22-10*p).stroke({color:0xffd59c,width:2,alpha:.98});
          this.setPooledLabel(usedLabels,'env:sniper','狙击 · 纵向避开红线或躲到箱后',STYLE_TELEGRAPH,x-146,y-85);
        }
        place('sniper',worldArt?.objects.get('drone'),x,y-13,47);
        if(env.crateIntact){
          place('cover',worldArt?.objects.get('crates'),cx,cy,61);
          durability(g,cx,cy-68,env.crateHp,d.crateHp??320);
          this.setPooledLabel(usedLabels,'env:crate','掩体木箱',STYLE_TELEGRAPH,cx,cy-82);
        }
      }else if(kind==='poison_fog_flint' && env.fogActive){
        const rad=d.radiusPx??170;
        for(let i=0;i<15;i++){
          const a=i*1.7+tick*.008,dist=rad*(.25+.42*(i%3)/2);
          g.ellipse(x+Math.cos(a)*dist,y+Math.sin(a)*dist*.44-14,rad*.31,15+i%4*5)
            .fill({color:i%2?0x88dc55:0x4fe693,alpha:.08+.046*Math.sin(i+tick*.05)});
        }
        place('flint',worldArt?.objects.get('kiln-mine'),x,y,39);
        seal(g,x,y,40,tick,0xbefa80);
        this.setPooledLabel(usedLabels,'env:flint','燧石堆 · 空格驱毒',STYLE_TELEGRAPH,x,y-57);
      }else if(kind==='deck_tilt_quake' && env.quakeTelegraphTicks>0){
        const prog=1-env.quakeTelegraphTicks/(d.telegraphTicks??48);
        drawChargeLane(g,700,390,644,170,prog,1,0xffcd78,0xba481a,this.highContrast);
        this.setPooledLabel(usedLabels,'env:quake','甲板震荡 · 跳跃躲避',STYLE_TELEGRAPH,x,y-127);
      }else if(!env.destroyed && (kind==='totem_delay'||kind==='candelabra_veil'||kind==='shadow_seal_pillar'||kind==='puppet_strings'||kind==='shield_generator')){
        const [object,h,color]=({
          totem_delay:['obelisk',85,0xffb64c],candelabra_veil:['totem-light',68,0xffdc92],
          shadow_seal_pillar:['altar',83,0xbe89ff],puppet_strings:['obelisk',87,0xf8819d],
          shield_generator:['kiln-mine',62,0x67d9ff],
        } as const)[kind];
        const prop=place('device',worldArt?.objects.get(object),x,y,h);
        if(prop)prop.tint=env.objectHp<=(d.hp??200)*.4?0xffad8b:0xffffff;
        seal(g,x,y,h*.53,tick,color,env.objectHp/(d.hp??200));
        wardGem(g,x,y-h-12+Math.sin(tick*.11)*3,7,color,tick);
        if(kind==='puppet_strings')for(const side of [-1,0,1]){
          g.moveTo(x,y-h).lineTo(x+side*89,80).stroke({color,width:1.5,alpha:.68});
        }
        if(kind==='shield_generator'){
          place('power',worldArt?.objects.get('drone'),x,y-h+5,31);
          g.ellipse(x,y-h*.5,65,56).stroke({color,width:1.5,alpha:.48});
        }
        durability(g,x,y-h-28,env.objectHp,d.hp??200,color);
        this.setPooledLabel(usedLabels,'env:obj',d.title+' · X 破坏',STYLE_TELEGRAPH,x,y-h-44);
      }
      if(env.destroyed){
        if(this.broken?.env!==env)this.broken={env,tick};
        const age=tick-this.broken.tick;
        if(age<24)elementalStrike(g,x,y,0xffce80,age/24);
      }
    }

    if (roomContext?.matekaEncounter) {
      const mk = roomContext.matekaEncounter;
      const altarDefs: Array<{ id: 'left' | 'mid' | 'right'; label: string }> = [
        { id: 'left', label: '金 / 风 阵位' },
        { id: 'mid', label: '土 阵位' },
        { id: 'right', label: '血 阵位' },
      ];
      for (const a of altarDefs) {
        const pt = MATEKA_ALTARS[a.id];
        const isTarget = mk.currentOrb?.targetAltar === a.id;
        this.telegraphGfx
          .circle(pt.x, pt.y, isTarget ? 48 : 38)
          .fill({ color: isTarget ? 0xffd43b : 0xff6b6b, alpha: isTarget ? 0.3 : 0.14 })
          .stroke({ color: isTarget ? 0xfff3bf : 0xff8787, width: isTarget ? 3.5 : 2, alpha: 0.92 });
        this.setPooledLabel(
          usedLabels,
          `mateka:altar:${a.id}`,
          isTarget ? `★ 送【${mk.currentOrb!.char}】入此阵！` : `◎ ${a.label}`,
          STYLE_TELEGRAPH,
          pt.x,
          pt.y - 56,
        );
      }
      if (mk.currentOrb && roomContext.playerPos) {
        const ox = roomContext.playerPos.x;
        const oy = roomContext.playerPos.y - 118;
        this.telegraphGfx
          .circle(ox, oy, 20)
          .fill({ color: 0xffe066, alpha: 0.85 })
          .stroke({ color: 0xffffff, width: 2.5, alpha: 1 });
        this.setPooledLabel(usedLabels, 'mateka:orb', `字球【${mk.currentOrb.char}】`, STYLE_TELEGRAPH, ox, oy - 28);
      }
    }

    if (roomContext?.egeneEncounter && (roomContext.egeneEncounter.phase === 'lock' || roomContext.egeneEncounter.phase === 'charging')) {
      const eg = roomContext.egeneEncounter;
      const laneW = roomContext.walkXMax ?? 1880;
      drawChargeLane(this.telegraphGfx,(laneW+56)/2,eg.chargeY,(laneW-56)/2,34,eg.phase==='lock'?eg.phaseTicks/eg.lockDurationTicks:1,
        eg.chargeDir,0xffb15e,0xff3521,this.highContrast);

      this.setPooledLabel(
        usedLabels,
        'egene:lane',
        eg.phase === 'lock' ? caption("⚠ 赫铠锁定冲锋线！上下避让诱其撞墙！") : caption("💥 赫铠冲锋中！"),
        STYLE_TELEGRAPH,
        Math.min(laneW - 180, Math.max(240, roomContext.playerPos?.x ?? 640)),
        eg.chargeY - 46,
      );
    }

    // F08: Render live Tog elemental orbs (with non-color shape + text labels) on stage!
    if (roomContext?.togEncounter) {
      const orbColors: Record<string, number> = {
        fire: 0xff5a2b,
        ice: 0x4cc9ff,
        light: 0xffe45c,
        dark: 0x9b5de5,
      };
      for (const orb of roomContext.togEncounter.orbs) {
        if (!orb.alive || orb.absorbed) continue;
        const col = orbColors[orb.element] ?? 0xffffff;
        this.telegraphGfx
          .circle(orb.x, orb.y - 34, 22)
          .fill({ color: col, alpha: 0.32 })
          .stroke({ color: col, width: 2.5, alpha: 0.92 })
          .circle(orb.x, orb.y - 34, 10)
          .fill({ color: 0xffffff, alpha: 0.72 });
        this.setPooledLabel(
          usedLabels,
          `togorb:${orb.id}`,
          `${orb.shape} ${ELEMENT_NAMES_CN[orb.element]}`,
          STYLE_TELEGRAPH,
          orb.x,
          orb.y - 62,
        );
      }
    }

    // 2c. B2-08 / Q05 Affix Hazard Telegraphs (true planar XY circles matching Math.hypot logic radii!)
    for (const h of affixHazards) {
      const prog = Math.max(0, Math.min(1, 1 - h.remainingTicks / Math.max(1, h.maxTicks)));
      if (h.kind === 'icy_aura') {
        const innerR = Math.max(8, h.radiusPx * prog);
        this.telegraphGfx
          .circle(h.x, h.y, h.radiusPx)
          .fill({ color: 0x5ee6ff, alpha: (this.highContrast ? 0.16 : 0.10) + prog * 0.14 })
          .stroke({ color: 0x8ef2ff, width: this.highContrast ? 3.5 : 2.5, alpha: 0.92 })
          .circle(h.x, h.y, innerR)
          .stroke({ color: 0xd9fbff, width: 1.8, alpha: 0.65 });
        this.setPooledLabel(
          usedLabels,
          `hz:${h.id}`,
          `❄ 冰环 ${(h.remainingTicks / 60).toFixed(1)}s`,
          STYLE_TELEGRAPH,
          h.x,
          Math.max(24, h.y - h.radiusPx - 14),
        );
      } else if (h.kind === 'lightning_shell') {
        const innerR = Math.max(6, h.radiusPx * prog);
        this.telegraphGfx
          .circle(h.x, h.y, h.radiusPx)
          .fill({ color: 0xffe44d, alpha: (this.highContrast ? 0.2 : 0.14) + prog * 0.18 })
          .stroke({ color: 0xfff380, width: this.highContrast ? 3.5 : 3, alpha: 0.95 })
          .circle(h.x, h.y, innerR)
          .stroke({ color: 0xffffff, width: 1.8, alpha: 0.72 })
          .moveTo(h.x - 16, h.y).lineTo(h.x + 16, h.y)
          .moveTo(h.x, h.y - 16).lineTo(h.x, h.y + 16)
          .stroke({ color: 0xffffff, width: 2 });
        this.setPooledLabel(
          usedLabels,
          `hz:${h.id}`,
          `⚡ 雷壳落点`,
          STYLE_TELEGRAPH,
          h.x,
          Math.max(24, h.y - h.radiusPx - 14),
        );
      } else if (h.kind === 'dark_blind') {
        const x0 = h.facing === 1 ? h.x : h.x - h.radiusPx;
        const halfY = h.halfY ?? 40;
        drawChargeLane(this.telegraphGfx,x0+h.radiusPx*.5,h.y,h.radiusPx*.5,halfY,prog,h.facing??1,0xe2a9ff,0x7f36d2,this.highContrast);

        this.setPooledLabel(usedLabels, `hz:${h.id}`, `👁 暗幕`, STYLE_ENEMY_AFFIX, x0 + h.radiusPx * 0.5, h.y - halfY - 12);
      } else if (h.kind === 'blink_step') {
        if (h.originX !== undefined && h.originY !== undefined) {
          this.telegraphGfx
            .moveTo(h.originX, h.originY).lineTo(h.x, h.y)
            .stroke({ color: 0xc299ff, width: 2, alpha: 0.65 });
        }
        seal(this.telegraphGfx,h.x,h.y,26,tick,0xd299ff);

        this.setPooledLabel(usedLabels, `hz:${h.id}`, `⇢ 闪步落点`, STYLE_ENEMY_AFFIX, h.x, h.y - 24);
      } else if (h.kind === 'gravity_well') {
        const centerRootR = AFFIX_CONSTANTS.GRAVITY_WELL_CENTER_IMMOB_RADIUS_PX;
        this.telegraphGfx
          .circle(h.x, h.y, h.radiusPx)
          .fill({ color: 0x7b4dff, alpha: h.phase === 'active' ? (this.highContrast ? 0.28 : 0.20) : (this.highContrast ? 0.16 : 0.10) })
          .stroke({ color: 0xb794ff, width: this.highContrast ? 3.5 : 2.5, alpha: 0.92 })
          .circle(h.x, h.y, centerRootR)
          .fill({ color: 0xff70d9, alpha: h.phase === 'active' ? 0.22 : 0.12 })
          .stroke({ color: 0xff70d9, width: 2.5, alpha: 0.95 });
        this.setPooledLabel(
          usedLabels,
          `hz:${h.id}`,
          h.phase === 'active' ? `🌀 重力牵引` : `🌀 重力井`,
          STYLE_ENEMY_AFFIX,
          h.x,
          Math.max(24, h.y - h.radiusPx - 14)
        );
      }
    }

    // 2d. B2-08 / Q05 Explosive Corpse Bombs (true planar XY circle boundary + expanding fuse ring)
    for (const bomb of explosiveBombs) {
      const prog = Math.max(0, Math.min(1, 1 - bomb.remainingTicks / Math.max(1, bomb.maxTicks)));
      const innerR = Math.max(8, bomb.radiusPx * prog);
      this.telegraphGfx
        .circle(bomb.x, bomb.y, bomb.radiusPx)
        .fill({ color: 0xff5a2b, alpha: (this.highContrast ? 0.18 : 0.12) + prog * 0.22 })
        .stroke({ color: 0xff9248, width: this.highContrast ? 3.5 : 3, alpha: 0.95 })
        .circle(bomb.x, bomb.y, innerR)
        .stroke({ color: 0xffe478, width: 2.2, alpha: 0.92 });
      this.setPooledLabel(
        usedLabels,
        `bomb:${bomb.id}`,
        `💥 爆裂 ${(bomb.remainingTicks / 60).toFixed(1)}s${bomb.pushed ? ' · 已击退' : ''}`,
        STYLE_ENEMY_DANGER,
        bomb.x,
        Math.max(24, bomb.y - bomb.radiusPx - 14)
      );
    }

    // 3. Render Ground Loot Light Columns, Fairy Shrine, Puzzles, Robots, Companion APCs & Elemental Storms
    this.lootGfx.clear();

    if (puzzle && !puzzle.solved) {
      const rw = puzzle.def.resetWheel;
      this.lootGfx
        .circle(rw.x, rw.y, 20)
        .fill({ color: 0x52c8ff, alpha: 0.25 })
        .stroke({ color: 0x8cf0ff, width: 2.5 });
      this.setPooledLabel(
        usedLabels,
        'puzzle:wheel',
        `⚙ ${rw.label}`,
        STYLE_RESET_WHEEL,
        rw.x,
        rw.y - 28
      );

      for (const sw of puzzle.def.switches) {
        const done = puzzle.activatedSwitchIds.includes(sw.id);
        const current = !puzzle.ordered || sw===puzzle.def.switches[puzzle.activatedSwitchIds.length];
        const col = done ? 0x62f594 : puzzle.failed ? 0xff455b : current ? 0xffd43b : 0xacaabd;
        this.lootGfx
          .ellipse(sw.x, sw.y, 28, 13)
          .fill({ color: col, alpha: 0.3 })
          .stroke({ color: col, width: 3 });
        this.setPooledLabel(
          usedLabels,
          `puzzle:sw:${sw.id}`,
          done ? `✓ ${sw.label}` : current ? `◆ ${puzzle.precise?'站定':'踩踏'} ${sw.label}` : `◇ ${sw.label}`,
          done ? STYLE_SWITCH_DONE : STYLE_SWITCH_PENDING,
          sw.x,
          sw.y - 22
        );
      }
    }

    if (fairy && !fairy.collected) {
      const fColor =
        fairy.type === 'fire_atk'
          ? 0xff5a2b
          : fairy.type === 'ice_cd'
            ? 0x4cc9ff
            : fairy.type === 'wind_speed'
              ? 0x62f594
              : 0xffe26b;
      const bob = Math.sin(tick * 0.14) * 6;
      place('fairy',worldArt?.objects.get(fairy.type==='heal_holy'?'totem-light':'shrine'),fairy.x,fairy.y,55);
      seal(this.lootGfx,fairy.x,fairy.y,38,tick,fColor);
      wardGem(this.lootGfx,fairy.x,fairy.y-70+bob,10,fColor,tick);

      this.setPooledLabel(
        usedLabels,
        'room:fairy',
        `✦ ${fairy.label}`,
        STYLE_FAIRY,
        fairy.x,
        fairy.y - 93 + bob
      );
    }

    // P1-20: Mechanic Persistent Autonomous Robots (RX-78 Land Runner, EZ-8 Time Bomb, G-Series Drones)
    for (const r of robots) {
      if (r.projectedFromUnifiedField) continue;
      if(r.kind==='zone'){fieldCircle(this.lootGfx,r,tick);continue;}
      const sy = r.y - r.z;
      this.lootGfx.ellipse(r.x, r.y, 16, 6).fill({ color: 0x000000, alpha: 0.42 });
      const drone=r.kind==='g_series_drone';
      const bomb = r.kind === 'ez8_bomb' ? worldArt?.timedBombArt : undefined;
      const texture = bomb ? bomb.texture : worldArt?.objects.get(drone?'drone':r.kind==='familiar'?'spirit-fox':'robot');
      const sprite = place('robot:'+r.id, texture, r.x, sy-(drone?Math.sin(tick*.16)*4:0),
        bomb?.height ?? (drone?38:r.kind==='familiar'?50:34));
      if (sprite) sprite.anchor.y = bomb?.foot ?? 1;
      this.setPooledLabel(usedLabels, `robot:${r.id}`, r.label, STYLE_ROBOT, r.x, sy - (r.kind === 'g_series_drone' ? 76 : 34));
    }

    // P1-22: Explorer Club Companion APCs fighting alongside the player in Anton/Solo Raid!
    for (const apc of companionApcs) {
      this.lootGfx.ellipse(apc.x, apc.y, 20, 8).fill({ color: 0x000000, alpha: 0.45 });
      place('apc:'+apc.id, worldArt?.objects.get('companion'),apc.x,apc.y,84,apc.facing);
      this.setPooledLabel(usedLabels, `apc:${apc.id}`, `⚔ ${apc.name}`, STYLE_APC, apc.x, apc.y - 90);
    }

    // P1-09: Natural Guardian (四象天灾) 5pc Full-Screen Elemental Disaster Storms!
    for (const d of disasters) {
      const p = 1 - d.remainingTicks / Math.max(1, d.maxTicks);
      const alpha = Math.max(0.15, 1 - p * 0.85);
      const dCol =
        d.element === 'fire'
          ? 0xff5a24
          : d.element === 'ice'
            ? 0x62e8ff
            : d.element === 'light'
              ? 0xffe85c
              : d.element === 'dark'
                ? 0x9945ff
                : 0x6ef5a8;
      elementalStrike(this.lootGfx,d.x,d.y,dCol,p);

      this.lootGfx
        .ellipse(d.x, d.y, 68 * (0.4 + p * 0.6), 24 * (0.4 + p * 0.6))
        .fill({ color: dCol, alpha: alpha * 0.22 })
        .stroke({ color: dCol, width: 3.5, alpha });
      this.setPooledLabel(usedLabels, `dis:${d.id}`, `✦ ${d.label}`, STYLE_DISASTER, d.x, d.y - 220);
    }

    for (const item of loot) {
      const col = LOOT_COLORS[item.rarity];
      const beamH = item.rarity === 'epic' ? 205 :
        item.rarity === 'unique' || item.rarity === 'legendary'
          ? 135
          : item.rarity === 'rare'
            ? 85
            : 38;
      if(item.gear)place('gear:'+item.id,worldArt?.item(item.gear.templateId),item.x,item.y-5-Math.sin(tick*.1)*2,
        item.gear.slot==='weapon'?21:31);
      treasure(this.lootGfx,item,tick,col,beamH);

      this.setPooledLabel(
        usedLabels,
        `loot:${item.id}`,
        item.label,
        STYLE_LOOT_BY_RARITY[item.rarity],
        item.x,
        item.y - (item.gear || item.kind==='card' ? 46 : 24)
      );
    }

    for(const [key,spr] of this.artObjects){
      if(!usedArt.has(key)){spr.removeFromParent();spr.destroy();this.artObjects.delete(key);}
    }
    // Reclaim stale pooled labels ONLY when their entity actually leaves the scene!
    for (const [key, lbl] of this.labelPool.entries()) {
      if (!usedLabels.has(key)) {
        this.lootLabels.removeChild(lbl);
        lbl.destroy();
        this.labelPool.delete(key);
      }
    }
  }

  /** P1-05: Destroy all pooled Text nodes, enemy containers, and Graphics cleanly on unmount. */
  public resetRoomActors(worldLayer?: Container): void {
    this.frozenLock.clearAll();
    for (const node of this.enemyNodes.values()) {
      node.statusOverlay.destroy();
      if (worldLayer && node.root.parent === worldLayer) {
        worldLayer.removeChild(node.root);
      }
      if (!node.root.destroyed) {
        node.root.destroy({ children: true });
      }
    }
    this.enemyNodes.clear();
    this.defeats.clear();
    for(const spr of this.artObjects.values()){spr.removeFromParent();spr.destroy();}
    this.artObjects.clear();
  }

  public destroy(worldLayer?: Container): void {
    this.resetRoomActors(worldLayer);
    for (const lbl of this.labelPool.values()) {
      if (!lbl.destroyed) lbl.destroy();
    }
    this.labelPool.clear();

    if (!this.telegraphLayer.destroyed) this.telegraphLayer.destroy({ children: true });
    if (!this.lootLayer.destroyed) this.lootLayer.destroy({ children: true });
  }

  private drawMonsterArchetype(
    g: Graphics,
    e: DungeonEnemyInstance,
    counter: boolean,
    groggy: boolean,
    hit: boolean,
    tick: number,
    overlayOnly = false
  ): void {
    const pal = e.def.palette;
    if (e.state === 'downed') {
      if(overlayOnly)return;
      g.roundRect(-28, -16, 56, 14, 5).fill(hit ? 0xffffff : 0x55485a).stroke({ color: 0x141016, width: 2 });
      return;
    }
    if (e.affixes.length > 0) {
      g.ellipse(0, -10, e.def.hurtboxHalfW + 8, 12).stroke({ color: 0xc06bff, width: 2, alpha: 0.85 });
    }
    if (counter && !overlayOnly) {
      g.ellipse(0, -e.def.hurtboxHeight * 0.5, e.def.hurtboxHalfW + 12, e.def.hurtboxHeight * 0.55).stroke({
        color: 0xffd43b,
        width: 3.5,
      });
    }
    if (e.flameShieldActive) {
      g.ellipse(0, -54, 42, 58)
        .fill({ color: 0xff5a24, alpha: 0.22 })
        .stroke({ color: 0xffb347, width: 3.5 });
    }
    if (e.reflectMode) {
      // 3-Channel Accessible Reflect Shield (Red Physical Sword vs Blue Magical Star!)
      const rCol = e.reflectMode === 'physical' ? 0xff3b4e : 0x3bc4ff;
      g.ellipse(0, -58, 46, 62)
        .fill({ color: rCol, alpha: 0.16 })
        .stroke({ color: rCol, width: this.highContrast ? 4.5 : 4 });
      if (e.reflectMode === 'magical') {
        g.ellipse(0, -58, 52, 68).stroke({ color: 0xb8eeff, width: 2, alpha: 0.7 });
      }
      // Position emblem at top-front of shield ring (clear of Agnes purple eye & HP bar)
      drawReflectEmblem(g, e.reflectMode, 0, -Math.max(108, e.def.hurtboxHeight * 0.92), this.highContrast);
    }
    if (e.spinDeflectActive) {
      g.ellipse(0, -60, 56, 42)
        .fill({ color: 0xe66bff, alpha: 0.18 })
        .stroke({ color: 0xffd45e, width: 3.5 });
    }
    if (e.exposedHeadTicks && e.exposedHeadTicks > 0) {
      g.ellipse(0, -68, 66, 72).stroke({ color: 0xffe45e, width: 4, alpha: 0.85 });
    }

    if(overlayOnly)return;
    const bodyTilt = groggy ? 16 : 0;

    if (pal === 'anton_heart') {
      // Seventh Apostle Anton's Pulsating Magma Heart
      const beat = 1 + Math.sin(tick * 0.16) * 0.08;
      g.ellipse(0, -96, 66 * beat, 76 * beat)
        .fill(hit ? 0xffffff : 0x8c1626)
        .stroke({ color: 0xff6b42, width: 4 });
      g.ellipse(0, -96, 38 * beat, 44 * beat)
        .fill({ color: 0xff3b24, alpha: 0.72 })
        .stroke({ color: 0xffe46b, width: 2 });
    } else if (pal === 'anton_mateka' || pal === 'anton_agnes' || pal === 'despair_soldoros') {
      // Anton Apostle Generals & F100 Sword God Soldoros
      const cloak = hit
        ? 0xffffff
        : pal === 'anton_mateka'
          ? 0x5c1c38
          : pal === 'anton_agnes'
            ? 0x731d54
            : 0x3b2c59;
      const trim = pal === 'despair_soldoros' ? 0xffe066 : 0xff7042;
      g.roundRect(-22, -42, 14, 42, 4).fill(0x1f1a26);
      g.roundRect(8, -42, 14, 42, 4).fill(0x1f1a26);
      g.roundRect(-30, -104 + bodyTilt, 60, 66, 8).fill(cloak).stroke({ color: trim, width: 3 });
      g.circle(0, -118 + bodyTilt, 16).fill(cloak).stroke({ color: trim, width: 2 });
      if ((e.matekaWhiteFlashTicks ?? 0) > 0) {
        g.circle(0, -78, 68).fill({ color: 0xffffff, alpha: 0.28 }).stroke({ color: 0xfff370, width: 5 });
      } else if (e.matekaShieldActive) {
        g.circle(0, -78, 64).fill({ color: 0x3b8cff, alpha: 0.16 }).stroke({ color: 0x62d4ff, width: 3.5 });
      } else if (e.agnesEyeOpen) {
        g.circle(0, -148, 22).fill({ color: 0xb84dff, alpha: 0.45 }).stroke({ color: 0xff6bf2, width: 3 });
        g.circle(0, -148, 8).fill(0xffffff);
      }
      if (pal === 'despair_soldoros') {
        const swordColors = [0x66d4ff, 0xff5a70, 0xffb84d, 0xc29eff, 0xfff08a];
        const sc = swordColors[(e.soldorosStanceIndex ?? 0) % 5];
        g.moveTo(22, -74 + bodyTilt).lineTo(74, -124 + bodyTilt).stroke({ color: sc, width: 6 });
      }
    } else if (pal === 'apostle_lotus') {
      // Eighth Apostle Lotus: giant purple multi-tentacle deep-sea Leviathan!
      const sway = Math.sin(tick * 0.08) * 6;
      const headDrop = e.exposedHeadTicks && e.exposedHeadTicks > 0 ? 28 : 0;
      for (let t = -2; t <= 2; t++) {
        g.moveTo(t * 22, -45)
          .lineTo(t * 34 + sway, -6)
          .stroke({ color: hit ? 0xffffff : 0x7b3db8, width: 10 });
      }
      g.ellipse(0, -96 + headDrop + bodyTilt, 54, 48)
        .fill(hit ? 0xffffff : 0x58268c)
        .stroke({ color: 0xd49eff, width: 3 });
      g.circle(-16, -98 + headDrop + bodyTilt, 8).fill(0x5effe8);
      g.circle(16, -98 + headDrop + bodyTilt, 8).fill(0x5effe8);
    } else if (pal === 'boss_skasa') {
      // Ice Dragon Skasa: winged frost dragon!
      const wingFlap = Math.sin(tick * 0.14) * 14;
      g.poly([-12, -88, -76, -138 + wingFlap, -52, -62])
        .fill({ color: 0x3b8cc4, alpha: 0.85 })
        .stroke({ color: 0xc2f2ff, width: 2 });
      g.poly([12, -88, 76, -138 + wingFlap, 52, -62])
        .fill({ color: 0x3b8cc4, alpha: 0.85 })
        .stroke({ color: 0xc2f2ff, width: 2 });
      g.ellipse(0, -78 + bodyTilt, 46, 52)
        .fill(hit ? 0xffffff : 0x265c8f)
        .stroke({ color: 0x99ecff, width: 3 });
      g.circle(12, -124 + bodyTilt, 20).fill(hit ? 0xffffff : 0x387ab8);
      g.rect(18, -128 + bodyTilt, 8, 4).fill(0x70f8ff);
    } else if (pal === 'boss_borodin' || pal === 'ancient_knight' || pal === 'boss_sieghart') {
      // Armored Knights / Light Castellan Sieghart / King Borodin
      const armorCol =
        hit
          ? 0xffffff
          : pal === 'boss_sieghart'
            ? 0x4570ad
            : pal === 'boss_borodin'
              ? 0x7a5c22
              : 0x4f445c;
      const trimCol = pal === 'boss_sieghart' ? 0x99f2ff : 0xffd86b;
      g.roundRect(-18, -36, 12, 36, 4).fill(0x232029);
      g.roundRect(6, -36, 12, 36, 4).fill(0x232029);
      g.roundRect(-28, -96 + bodyTilt, 56, 62, 8).fill(armorCol).stroke({ color: trimCol, width: 2.5 });
      g.circle(0, -110 + bodyTilt, 16).fill(armorCol).stroke({ color: trimCol, width: 2 });
      // Giant War Hammer / Light Greatsword
      g.moveTo(22, -70 + bodyTilt).lineTo(64, -108 + bodyTilt).stroke({ color: trimCol, width: 6 });
      g.roundRect(50, -124 + bodyTilt, 28, 22, 4).fill(trimCol);
    } else if (pal === 'boss_mechatau' || pal === 'hell_demon') {
      // Mecha Tau / Very Hard Hell Party Steel King
      const hide = hit ? 0xffffff : pal === 'hell_demon' ? 0x6b1428 : 0x4d5663;
      const glow = pal === 'hell_demon' ? 0xff3b52 : 0xff8a2b;
      if (pal === 'hell_demon') {
        g.rect(-46, -180, 92, 180).fill({ color: 0xff2442, alpha: 0.14 });
      }
      g.roundRect(-24, -40, 14, 40, 4).fill(0x21242b);
      g.roundRect(10, -40, 14, 40, 4).fill(0x21242b);
      g.roundRect(-36, -106 + bodyTilt, 72, 68, 10).fill(hide).stroke({ color: glow, width: 3 });
      g.circle(2, -116 + bodyTilt, 18).fill(hide).stroke({ color: glow, width: 2 });
      g.moveTo(26, -72 + bodyTilt).lineTo(74, -22 + bodyTilt).stroke({ color: glow, width: 7 });
    } else if (pal === 'boss_nugol') {
      // Giant Worm Nugol
      const col = hit ? 0xffffff : 0x733252;
      g.ellipse(0, -48 + bodyTilt, 42, 46).fill(col).stroke({ color: 0xff8ad4, width: 2.5 });
      g.circle(0, -96 + bodyTilt, 28).fill(col).stroke({ color: 0xffe48a, width: 2 });
      g.circle(0, -96 + bodyTilt, 14).fill(0x2b0b18);
    } else if (pal.startsWith('tau_')) {
      // Minotaur / Bull King
      const hide = hit ? 0xffffff : pal === 'tau_king' ? 0x8f2424 : pal === 'tau_boss' ? 0x6b3a24 : 0x593a28;
      g.roundRect(-24, -40, 14, 40, 4).fill(0x2b1d16);
      g.roundRect(10, -40, 14, 40, 4).fill(0x2b1d16);
      g.roundRect(-34, -98 + bodyTilt, 68, 62, 10).fill(hide).stroke({ color: 0x1a0e0a, width: 2.5 });
      g.circle(4, -108 + bodyTilt, 18).fill(hide).stroke({ color: 0x1a0e0a, width: 2 });
      g.poly([-14, -116 + bodyTilt, -38, -132 + bodyTilt, -8, -106 + bodyTilt]).fill(0xe6dcc5);
      g.poly([18, -116 + bodyTilt, 42, -132 + bodyTilt, 14, -106 + bodyTilt]).fill(0xe6dcc5);
      // Giant Battle Axe
      g.moveTo(22, -74 + bodyTilt).lineTo(64, -36 + bodyTilt).stroke({ color: 0x6b4728, width: 5 });
      g.poly([48, -56 + bodyTilt, 74, -44 + bodyTilt, 62, -18 + bodyTilt]).fill(0xcfd8e3);
    } else if (pal.startsWith('witch_')) {
      // Flame Binoche / Frost Keraha floating elemental sister!
      const isFire = pal === 'witch_fire';
      const hover = Math.sin(tick * 0.12) * 5 + bodyTilt;
      const robe = hit ? 0xffffff : isFire ? 0xa81c28 : 0x1e5c96;
      const trim = isFire ? 0xffb84d : 0x99ecff;
      g.poly([-24, -14 + hover, 24, -14 + hover, 14, -76 + hover, -14, -76 + hover])
        .fill(robe)
        .stroke({ color: trim, width: 2 });
      g.circle(0, -88 + hover, 12).fill(0xf7dec8);
      // Pointed Witch Hat / Crown Flame
      g.poly([-18, -94 + hover, 18, -94 + hover, 0, -118 + hover]).fill(robe).stroke({ color: trim, width: 1.5 });
      // Floating Magic Staff
      g.moveTo(22, -24 + hover).lineTo(28, -98 + hover).stroke({ color: 0x875c32, width: 4 });
      g.circle(28, -102 + hover, 9).fill(trim);
    } else if (pal.startsWith('zombie_')) {
      // Ghoul Guis & Hungry Zombies
      const isKing = pal === 'zombie_king';
      const skin = hit ? 0xffffff : isKing ? 0x5c7566 : 0x6c7a6b;
      const hScale = isKing ? 1.25 : 1.0;
      g.roundRect(-12 * hScale, -32 * hScale, 9 * hScale, 32 * hScale, 3).fill(0x282930);
      g.roundRect(4 * hScale, -32 * hScale, 9 * hScale, 32 * hScale, 3).fill(0x282930);
      g.roundRect(-18 * hScale, -74 * hScale + bodyTilt, 36 * hScale, 44 * hScale, 6)
        .fill(isKing ? 0x3b2338 : 0x363a42)
        .stroke({ color: isKing ? 0x7df9ff : 0x181a20, width: 2 });
      g.circle(2, -84 * hScale + bodyTilt, 12 * hScale).fill(skin);
      g.rect(5, -86 * hScale + bodyTilt, 5, 3).fill(isKing ? 0x5effb8 : 0xff3b4e);
      // Outstretched claw arms
      g.roundRect(12 * hScale, -66 * hScale + bodyTilt, 24 * hScale, 8, 3).fill(skin);
    } else if (pal.startsWith('cat_')) {
      // Lugaru / Poison Cat
      const fur = hit ? 0xffffff : pal === 'cat_poison' ? 0x55a846 : 0x6a4387;
      g.ellipse(0, -34 + bodyTilt, 24, 16).fill(fur).stroke({ color: 0x1a1220, width: 2 });
      g.circle(16, -48 + bodyTilt, 11).fill(fur);
      g.poly([12, -56 + bodyTilt, 16, -68 + bodyTilt, 22, -56 + bodyTilt]).fill(fur);
      g.rect(20, -50 + bodyTilt, 4, 3).fill(0xffe14d);
    } else {
      // Goblin / Captain / Thunder Kinol
      const skin = hit ? 0xffffff : pal === 'kinol_gold' ? 0xd9a838 : pal === 'goblin_crimson' ? 0x993838 : 0x589c45;
      g.roundRect(-10, -24, 7, 24, 3).fill(0x3f2d20);
      g.roundRect(4, -24, 7, 24, 3).fill(0x3f2d20);
      g.roundRect(-15, -56 + bodyTilt, 30, 34, 7).fill(0x5c3e26).stroke({ color: 0x16100c, width: 2 });
      g.circle(2, -66 + bodyTilt, 12).fill(skin);
      g.poly([-10, -68 + bodyTilt, -22, -73 + bodyTilt, -9, -62 + bodyTilt]).fill(skin);
      if (pal === 'kinol_gold') {
        g.circle(0, -56, 30).stroke({ color: 0xffe45e, width: 2, alpha: 0.6 });
      }
    }
  }
}
