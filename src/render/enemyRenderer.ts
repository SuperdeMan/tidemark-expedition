import { caption } from '@core/displayNames';
import type { WorldArt } from './worldArt';
import { Container, Graphics, Sprite, Text, TextStyle, type Texture } from 'pixi.js';
import type { EnemyRuntime } from '@core/simulation';
import { WORLD_WIDTH, clamp } from '@core/physics';
import type { ActiveTelegraph, ProtectionVisualSnapshot } from '@core/types';
import { BERSERK_PUSH_RADIUS_PX, BERSERK_PUSH_TELEGRAPH_TICKS } from '@core/combatParity';
import { computeHitFeedback, enemyPose, enemyPoseFromIndex, paintEnemyPose, rotateGrabbedPose, POSE_FRAME } from './enemyMotion';
import { drawGroundWarning } from './groundWarning';
import { drawKickFootwork } from './kickFootwork';
import { remapTextureWithPaletteLut, resolveEnemyPaletteState } from './paletteLut';
import { drawProtectionAndReboundIndicators } from './basicPoseFallback';
import { FrozenVisualLockCache, StatusOverlayRenderer } from './statusOverlayRenderer';

/**
 * Procedural 2.5D Sprite & 3-Channel Telegraph Renderer for Dojo Targets:
 * 1) Goblin Chieftain (Light Juggle Target)
 * 2) Mirror Slayer APC (Quick-Rebound & Protection Target)
 * 3) Void Ferman (Towering Anchored Toughness-Break Boss)
 */
export class EnemyRenderer {
  public highContrast=false;
  public reduceShake=false;
  public simplifiedEffects=false;
  public readonly root = new Container();
  public readonly telegraphLayer = new Container();

  private readonly shadow = new Graphics();
  private readonly body = new Container();
  private art?: WorldArt;
  private readonly pixel = new Sprite();
  private readonly pixelFlash = new Sprite();
  private readonly statusOverlay = new StatusOverlayRenderer();
  private readonly protectionGfx = new Graphics();
  private readonly frozenLock = new FrozenVisualLockCache<Texture>();
  private sessionKey = 'dojo_0';
  public setWorldArt(art: WorldArt): void {
    this.art = art;
    this.statusOverlay.setSheetLoader(art.v34Sheets);
    this.frozenLock.clearAll();
  }
  public resetSession(sessionKey = 'dojo_0'): void {
    this.sessionKey = sessionKey;
    this.frozenLock.clearAll();
    this.statusOverlay.hide();
    this.protectionGfx.clear();
  }
  private readonly spriteGfx = new Graphics();
  private readonly statusBarGfx = new Graphics();
  private readonly telegraphGfx = new Graphics();
  private readonly nameLabel: Text;
  private readonly statusLabel: Text;
  private readonly telegraphLabel: Text;

  constructor() {
    this.root.addChild(this.shadow);
    this.pixelFlash.visible = false;
    this.body.addChild(this.pixel, this.pixelFlash, this.spriteGfx, this.statusBarGfx);
    this.root.addChild(this.body, this.statusOverlay.root, this.protectionGfx);

    this.nameLabel = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'system-ui, sans-serif',
        fontSize: 12,
        fontWeight: 'bold',
        fill: '#F0E6D2',
        dropShadow: { color: '#000000', blur: 3, distance: 1, alpha: 0.9 },
      }),
    });
    this.nameLabel.anchor.set(0.5);
    this.body.addChild(this.nameLabel);

    this.statusLabel = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'system-ui, sans-serif',
        fontSize: 11,
        fontWeight: 'bold',
        fill: '#FF9E6B',
        dropShadow: { color: '#000000', blur: 3, distance: 1, alpha: 0.95 },
      }),
    });
    this.statusLabel.anchor.set(0.5);
    this.body.addChild(this.statusLabel);

    this.telegraphLayer.addChild(this.telegraphGfx);
    this.telegraphLabel = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'system-ui, sans-serif',
        fontSize: 12,
        fontWeight: 'bold',
        fill: '#FFE58F',
        dropShadow: { color: '#000000', blur: 4, distance: 1, alpha: 1 },
      }),
    });
    this.telegraphLabel.anchor.set(0.5);
    this.telegraphLayer.addChild(this.telegraphLabel);
  }

  public sync(
    enemy: EnemyRuntime,
    telegraphs: ActiveTelegraph[],
    tick: number,
    posOverride?: { x: number; y: number; z: number },
    options?: {
      readonly protection?: ProtectionVisualSnapshot | null;
      readonly lastStrugglePulseTick?: number;
      readonly player?: { readonly x:number; readonly foot:number; readonly height:number };
    },
  ): void {
    const ex = posOverride ? posOverride.x : enemy.x;
    const ey = posOverride ? posOverride.y : enemy.y;
    const ez = posOverride ? posOverride.z : enemy.z;
    this.root.position.set(ex, ey);
    this.root.zIndex = Math.round(ey);

    // 1. Z=0 Ground Shadow
    this.shadow.clear();
    const sScale = Math.max(0.42, 1 - ez / 340);
    const rx = (enemy.def.hurtboxHalfW + 10) * sScale;
    const ry = (enemy.def.hurtboxHalfY + 2) * sScale;
    this.shadow.ellipse(0, 0, rx, ry).fill({ color: 0x000000, alpha: 0.5 });
    if (ez<1) drawKickFootwork(this.shadow,enemy.kickDraw,tick,enemy.def.hurtboxHalfW);

    // 2. Body Elevation & Orientation
    this.body.position.set(0, -ez);
    this.spriteGfx.clear();
    this.spriteGfx.scale.set(enemy.facing, 1);

    const isCounterWindow = enemy.aiState === 'windup' || enemy.aiState === 'active_attack';
    const isGroggy = enemy.toughness.phase === 'groggy';
    const isHit = enemy.hitstopTicks > 0;
    const criticalTellActive = Boolean(
      telegraphs.length > 0 || (enemy.berserkTelegraphTicks ?? 0) > 0 || isCounterWindow,
    );

    // V34: Freeze / Petrify visual pose lock (locks pose BEFORE airborne lift/fall while Z tracks!)
    const activeStatuses = enemy.statuses.filter((s) => s.remainingTicks > 0);
    const hardLock = activeStatuses.find((s) => s.type === 'freeze' || s.type === 'petrify');
    let lockedPose = undefined as ReturnType<typeof enemyPose> | undefined;
    let effectiveFacing = enemy.facing;
    if (hardLock && (hardLock.type === 'freeze' || hardLock.type === 'petrify') && enemy.hp > 0) {
      const existing = this.frozenLock.get(this.sessionKey, enemy.def.id);
      const initialPose = existing
        ? (enemyPoseFromIndex(existing.poseFrameIndex) ?? enemyPose(enemy, tick, 34, telegraphs[0]))
        : enemyPose(enemy, tick, 34, telegraphs[0]);
      const lock = this.frozenLock.acquireOrCapture({
        sessionKey: this.sessionKey,
        entityUid: enemy.def.id,
        statusType: hardLock.type,
        frozenAtTick: hardLock.frozenAtTick ?? tick,
        facing: hardLock.frozenFacing ?? enemy.facing,
        capturedTick: tick,
        poseFrameIndex: POSE_FRAME[initialPose],
      });
      lockedPose = enemyPoseFromIndex(lock.poseFrameIndex);
      effectiveFacing = lock.facing;
    } else {
      this.frozenLock.release(this.sessionKey, enemy.def.id);
    }

    const frames = this.art?.enemies.get(enemy.def.id);
    this.pixel.visible=Boolean(frames);
    if (frames) {
      this.spriteGfx.position.set(0, 0);
      const pose=enemyPose(enemy,tick,34,telegraphs[0],lockedPose);
      paintEnemyPose(
        this.pixel,
        frames,
        pose,
        enemy.def.hurtboxHeight,
        effectiveFacing,
        tick,
        enemy.lastImpact,
        activeStatuses.some(s=>s.type==='freeze'),
        this.reduceShake,
        this.pixelFlash,
      );
      // V34: Grabbed angle rotation (single deg->rad conversion on render side) + light-lock ring
      if (enemy.state === 'grabbed' && enemy.grabAnchor) {
        rotateGrabbedPose(this.pixel,this.pixelFlash,enemy.grabAnchor.angleDeg,enemy.def.hurtboxHeight);
      }
      // V34: Dojo 16-color indexed Palette LUT remapping (NEVER mutates shared base textures!)
      const activeStatusTypes = activeStatuses.filter(s => s.translatedFrom !== 'poison').map(s => s.type);
      const pal = resolveEnemyPaletteState({
        tier: enemy.def.tier,
        hasAffixes: false,
        activeStatuses: activeStatusTypes,
        shaderSupported: typeof document !== 'undefined',
        simplifiedEffects: this.simplifiedEffects || this.reduceShake,
      });
      if (pal.presetId !== 'normal' && pal.presetId !== 'elite_gold') {
        if (pal.mode === 'indexed_lut') {
          const remapped = remapTextureWithPaletteLut(this.pixel.texture, pal.presetId);
          if (remapped) {
            this.pixel.texture = remapped;
            this.pixel.tint = 0xffffff;
          } else {
            this.pixel.tint = pal.tint;
          }
        } else {
          this.pixel.tint = pal.tint;
        }
      }
    } else {
      this.pixelFlash.visible = false;
      this.pixelFlash.alpha = 0;
      const fb = computeHitFeedback(tick, enemy.lastImpact, this.reduceShake);
      this.spriteGfx.position.set(fb.trembleDx, 0);
      if (enemy.def.aiArchetype==='goblin_flanker') this.drawGoblin(enemy,isCounterWindow,isGroggy,isHit,tick);
      else if (enemy.def.aiArchetype==='mirror_slayer_apc') this.drawMirrorApc(enemy,isCounterWindow,isGroggy,isHit,tick);
      else this.drawVoidFerman(enemy,isCounterWindow,isGroggy,isHit,tick);
    }
    if (enemy.state === 'grabbed') {
      this.spriteGfx
        .ellipse(0, -enemy.def.hurtboxHeight * 0.5, enemy.def.hurtboxHalfW + 12, enemy.def.hurtboxHeight * 0.45)
        .stroke({ color: 0xffe46b, width: 2.4, alpha: 0.88 })
        .ellipse(0, -enemy.def.hurtboxHeight * 0.5, enemy.def.hurtboxHalfW + 6, enemy.def.hurtboxHeight * 0.36)
        .stroke({ color: 0x80f0ff, width: 1.5, alpha: 0.8 });
    }
    if(this.art && !frames)this.art.missing.add('dojo/'+enemy.def.id);

    // V34: 13-status overlay + overhead badges + mechanical oil/spark variants (clamped <=0.35 on critical tells)
    this.statusOverlay.sync({
      entityUid: enemy.def.id,
      tick,
      x: 0,
      y: 0,
      z: ez,
      hurtboxHalfW: enemy.def.hurtboxHalfW,
      hurtboxHeight: enemy.def.hurtboxHeight,
      statuses: activeStatuses,
      criticalTellActive,
      simplifiedEffects: this.simplifiedEffects,
      highContrast: this.highContrast,
      lastStrugglePulseTick: options?.lastStrugglePulseTick,
      reduceShake: this.reduceShake,
    });
    this.protectionGfx.clear();
    drawProtectionAndReboundIndicators(
      this.protectionGfx,
      options?.protection ?? undefined,
      0,
      0,
      ez,
      this.highContrast,
    );

    // 3. Overhead Name + Active Status Badges
    const topY = -enemy.def.hurtboxHeight - 16;
    const raceBadge = enemy.race !== enemy.def.race ? ` [${enemy.race.toUpperCase()}]` : '';
    this.nameLabel.text = `${caption(enemy.def.shortName)}${raceBadge}`;
    this.nameLabel.position.set(0, topY);

    const statusTags = enemy.statuses
      .map((s) =>
        s.type === 'bleeding'
          ? `${s.displayName}×${s.stacks}`
          : s.type === 'electrocution'
            ? `${s.displayName}(${s.remainingTriggers})`
            : s.displayName
      )
      .join(' · ');
    this.statusLabel.text = isGroggy
      ? `★ 破韧虚弱 ×1.25 (${(enemy.toughness.phaseRemainingTicks / 60).toFixed(1)}s)`
      : isCounterWindow
        ? '⚡ 破招窗口 COUNTER ×1.25'
        : statusTags;
    this.statusLabel.style.fill = isGroggy ? '#D79BFF' : isCounterWindow ? '#FFD84D' : '#FF9E6B';
    // At guard distance the wide counter text can run across the player's
    // eyes. Keep the label over the target, or lift it if both bodies overlap.
    const player=options?.player;
    let statusX=0,statusY=topY-16;
    if (player && this.statusLabel.text) {
      const half=this.statusLabel.width/2;
      const floor=ey-ez;
      const above=player.foot-player.height-12-floor;
      const dx=ex-player.x;
      const gap=half+42-Math.abs(dx);
      const maxX=Math.max(0,WORLD_WIDTH/2-half-4);
      const constrain=(x:number)=>clamp(x-WORLD_WIDTH/2,-maxX,maxX)+WORLD_WIDTH/2;
      statusX=constrain(ex)-ex;
      if(gap>0 && statusY>above && statusY<player.foot-floor+6){
        const shift=constrain(ex+Math.sign(dx)*gap)-ex;
        if(Math.abs(shift)<=half*.8 && Math.abs(dx+shift)>=half+41) statusX=shift;
        else statusY=Math.max(12-floor,above);
      }
    }
    this.statusLabel.position.set(statusX,statusY);

    // Compact Mini Overhead Toughness Strip (mirroring top Boss HUD)
    this.statusBarGfx.clear();
    const barW = enemy.def.tier === 'boss' ? 88 : 56;
    const tRatio = enemy.toughness.current / Math.max(1, enemy.toughness.max);
    const tColor =
      enemy.toughness.phase === 'groggy'
        ? 0xf39cff
        : enemy.toughness.phase === 'refill_lock'
          ? 0x9aa4b2
          : 0x9b51e0;
    this.statusBarGfx.rect(-barW / 2, topY + 10, barW, 5).fill(0x16121b);
    this.statusBarGfx.rect(-barW / 2, topY + 10, barW * tRatio, 5).fill(tColor);

    // 4. 3-Channel Accessibility Telegraphs on Ground (Z=0)
    this.telegraphGfx.clear();
    let labelShown = false;
    if (telegraphs.length > 0) {
      const tg = telegraphs[0];
      drawGroundWarning(this.telegraphGfx,tg,this.highContrast);
      this.telegraphLabel.text = `⚠ ${tg.label}`;
      this.telegraphLabel.position.set(tg.x, tg.y - tg.halfY - 12);
      labelShown = true;
    }
    // F05: Berserk Push true 180px XY circle boundary + expanding inner pulse ring in Dojo
    if ((enemy.berserkTelegraphTicks ?? 0) > 0) {
      const rem = enemy.berserkTelegraphTicks ?? 0;
      const prog = Math.max(0, Math.min(1, 1 - rem / BERSERK_PUSH_TELEGRAPH_TICKS));
      const rOuter = BERSERK_PUSH_RADIUS_PX;
      const rInner = Math.max(12, rOuter * prog);
      this.telegraphGfx
        .circle(enemy.x, enemy.y, rOuter)
        .fill({ color: 0xffffff, alpha: this.highContrast ? 0.14 : 0.08 })
        .stroke({ color: 0xffffff, width: this.highContrast ? 3.5 : 2.5, alpha: 0.78 + prog * 0.22 })
        .circle(enemy.x, enemy.y, rInner)
        .stroke({ color: 0xffe066, width: 2.5, alpha: 0.55 + prog * 0.45 });
      if (!labelShown) {
        this.telegraphLabel.text = `⚠ 狂暴震退 ${(rem / 60).toFixed(2)}s`;
        this.telegraphLabel.position.set(enemy.x, enemy.y - enemy.def.hurtboxHeight - 26);
        labelShown = true;
      }
    }
    this.telegraphLabel.visible = labelShown;
  }

  private drawGoblin(
    enemy: EnemyRuntime,
    counter: boolean,
    groggy: boolean,
    hit: boolean,
    tick: number
  ): void {
    const g = this.spriteGfx;
    const tilt = enemy.state === 'downed' ? 48 : groggy ? 16 : 0;
    const skin = hit ? 0xffffff : 0x5da348;

    if (enemy.state === 'downed') {
      g.roundRect(-28, -16, 56, 14, 5).fill(skin).stroke({ color: 0x1e3616, width: 2 });
      return;
    }
    if (counter) {
      g.ellipse(0, -38, 32, 42).stroke({ color: 0xffcf40, width: 3 });
    }
    // Legs & Hunched Body
    g.roundRect(-10, -24, 7, 24, 3).fill(0x473424);
    g.roundRect(4, -24, 7, 24, 3).fill(0x473424);
    g.roundRect(-16, -56 + tilt, 32, 34, 8).fill(0x6b4528).stroke({ color: 0x1a120d, width: 2 });
    // Head + Pointy Ears + Red Headband
    g.circle(2, -66 + tilt, 13).fill(skin).stroke({ color: 0x1d3316, width: 2 });
    g.poly([-11, -68 + tilt, -24, -74 + tilt, -10, -62 + tilt]).fill(skin);
    g.rect(-10, -75 + tilt, 24, 5).fill(0xc92a35);
    g.rect(5, -67 + tilt, 4, 3).fill(0xffdf40);
    // Jagged Spear
    const thrust = enemy.aiState === 'active_attack' ? 38 : Math.sin(tick * 0.1) * 3;
    g.moveTo(-6 + thrust, -40 + tilt)
      .lineTo(56 + thrust, -16 + tilt)
      .stroke({ color: 0x8f6239, width: 4 });
    g.poly([54 + thrust, -21 + tilt, 72 + thrust, -14 + tilt, 52 + thrust, -10 + tilt]).fill(0xd6dee6);
  }

  private drawMirrorApc(
    enemy: EnemyRuntime,
    counter: boolean,
    groggy: boolean,
    hit: boolean,
    tick: number
  ): void {
    const g = this.spriteGfx;
    const isRebound = enemy.state === 'quick_rebound';
    if (enemy.state === 'downed') {
      g.roundRect(-34, -18, 68, 16, 5).fill(0x3a2452).stroke({ color: 0xc27bff, width: 2 });
      return;
    }
    const crouch = isRebound ? 28 : groggy ? 16 : 0;
    if (isRebound) {
      g.ellipse(0, -26, 36, 26)
        .fill({ color: 0x8e5cff, alpha: 0.2 })
        .stroke({ color: 0xd3adff, width: 2.5 });
    } else if (counter) {
      g.ellipse(0, -48, 34, 52).stroke({ color: 0xffd043, width: 3.5 });
    }

    const coat = hit ? 0xffffff : 0x351e54;
    g.roundRect(-10, -34 + crouch * 0.5, 9, 34 - crouch * 0.5, 3).fill(0x1b122b);
    g.roundRect(3, -34 + crouch * 0.5, 9, 34 - crouch * 0.5, 3).fill(0x241838);
    g.roundRect(-15, -72 + crouch, 30, 40, 5).fill(coat).stroke({ color: 0x9b66e8, width: 2 });
    g.circle(2, -84 + crouch, 11).fill(0xd9c8e8);
    g.rect(6, -86 + crouch, 5, 3).fill(0xff4791);
    // Phantom Mirror Blade
    const swing = enemy.aiState === 'active_attack' ? 0.6 : -0.45 + Math.sin(tick * 0.12) * 0.06;
    g.moveTo(12, -54 + crouch)
      .lineTo(12 + Math.cos(swing) * 76, -54 + crouch + Math.sin(swing) * 76)
      .stroke({ color: 0xd48cff, width: 5 });
  }

  private drawVoidFerman(
    enemy: EnemyRuntime,
    counter: boolean,
    groggy: boolean,
    hit: boolean,
    tick: number
  ): void {
    const g = this.spriteGfx;
    const hover = groggy ? 20 : Math.sin(tick * 0.08) * 4;
    const armorBase = hit ? 0xffffff : groggy ? 0x382848 : 0x261d33;
    const trim = counter ? 0xffd43b : groggy ? 0xb47cff : 0x7c4dff;

    // Super Armor Golden Ring during Counterable Windup!
    if (counter) {
      g.ellipse(0, -72, 66, 78).stroke({ color: 0xffd43b, width: 4.5, alpha: 0.92 });
    } else if (groggy) {
      g.ellipse(0, -52, 62, 54).stroke({ color: 0xd98cff, width: 3, alpha: 0.75 });
    }

    // Heavy Greaves
    g.roundRect(-30, -48 + hover * 0.4, 22, 48 - hover * 0.4, 5)
      .fill(0x1a1424)
      .stroke({ color: trim, width: 2 });
    g.roundRect(8, -48 + hover * 0.4, 22, 48 - hover * 0.4, 5)
      .fill(0x1a1424)
      .stroke({ color: trim, width: 2 });

    // Colossal Obsidian Torso + Glowing Void Core
    g.poly([
      -42, -112 + hover,
      42, -112 + hover,
      32, -46 + hover,
      -32, -46 + hover,
    ])
      .fill(armorBase)
      .stroke({ color: trim, width: 3 });

    // Glowing Void Core Rune
    g.poly([0, -96 + hover, 14, -78 + hover, 0, -60 + hover, -14, -78 + hover]).fill(
      counter ? 0xffdf5a : 0xae5cff
    );

    // Horned Helm
    g.roundRect(-20, -142 + hover, 40, 30, 8)
      .fill(armorBase)
      .stroke({ color: trim, width: 2.5 });
    // Twin Curved Horns
    g.poly([-18, -136 + hover, -44, -158 + hover, -14, -124 + hover]).fill(0x52416b);
    g.poly([18, -136 + hover, 44, -158 + hover, 14, -124 + hover]).fill(0x52416b);
    // Glowing Visor Slit
    g.rect(-12, -130 + hover, 24, 5).fill(counter ? 0xffe46b : 0xff3d77);

    // Massive Floating Gauntlets (wind back on windup, slam forward on active_attack)
    const punchShift =
      enemy.aiState === 'windup' ? -24 : enemy.aiState === 'active_attack' ? 56 : 0;
    g.roundRect(26 + punchShift, -88 + hover, 34, 34, 8)
      .fill(0x3a284f)
      .stroke({ color: trim, width: 3 });
    g.roundRect(-54 - punchShift * 0.3, -84 + hover, 26, 26, 6)
      .fill(0x2a1f3b)
      .stroke({ color: trim, width: 2 });
  }

  public destroy(): void {
    this.frozenLock.clearAll();
    this.statusOverlay.destroy();
    if (!this.root.destroyed) this.root.destroy({ children: true });
    if (!this.telegraphLayer.destroyed) this.telegraphLayer.destroy({ children: true });
  }
}
