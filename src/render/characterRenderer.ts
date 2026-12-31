import { Container, Graphics, Sprite } from 'pixi.js';
import { WorldArt } from './worldArt';
import { weaponArtId } from './worldLooks';
import { showWeaponFinish } from './weaponFinish';
import { fitWeapon } from './weaponFit';
import type { PlayerRuntime } from '@core/simulation';
import type { WeaponDefinition } from '@core/types';
import { drawProceduralVfxBurst, getVfxSpec } from './vfxCatalog';

export interface PaperdollVisualMeta {
  xOverride?: number;
  yOverride?: number;
  zOverride?: number;
  weaponRarity?: string;
  reinforceLevel?: number;
  armorTintHex?: number;
}

/**
 * Layered Procedural Paperdoll Renderer for Male Slayer (Weapon Master / Berserker).
 * Strictly separates Z=0 ground ellipse shadow from Z-elevated body sprite and
 * uses the same equipment images, scales and grips as the playable renderer.
 */
export class PlayerPaperdollRenderer {
  public readonly root = new Container();
  private readonly shadow = new Graphics();
  private readonly body = new Container();
  private readonly auraGfx = new Graphics();
  private readonly figureGfx = new Graphics();
  private readonly art = new WorldArt();
  private readonly held = new Sprite();
  private readonly offhand = new Sprite();
  private readonly halo = new Sprite();
  private readonly slashGfx = new Graphics();

  constructor() {
    this.root.addChild(this.shadow);
    this.body.addChild(this.auraGfx, this.figureGfx, this.halo, this.held, this.offhand, this.slashGfx);
    this.root.addChild(this.body);
  }

  public sync(
    player: PlayerRuntime,
    weapon: WeaponDefinition,
    tick: number,
    meta?: PaperdollVisualMeta
  ): void {
    const px = meta?.xOverride ?? player.x;
    const py = meta?.yOverride ?? player.y;
    const pz = meta?.zOverride ?? player.z;
    // 1. Anchor root at ground contact (x, y) and sort by Y depth!
    const shakeX = player.hitstopTicks > 0 ? (tick % 2 === 0 ? -2.5 : 2.5) : 0;
    this.root.position.set(px + shakeX, py);
    this.root.zIndex = Math.round(py);

    // 2. Z=0 Ground Shadow (shrinks gently as character jumps higher)
    this.shadow.clear();
    const shadowScale = Math.max(0.45, 1 - pz / 320);
    this.shadow
      .ellipse(0, 0, 28 * shadowScale, 11 * shadowScale)
      .fill({ color: 0x000000, alpha: 0.48 });

    // 3. Elevate body by -Z and mirror horizontally by facing
    this.body.position.set(0, -pz);
    this.body.scale.set(player.facing, 1);

    const isBerserker = player.classId === 'berserker' || player.classId === 'demon_slayer';
    const isFemaleSlayer =
      player.classId === 'sword_master' ||
      player.classId === 'vagabond' ||
      player.classId === 'demon_slayer';
    const isThief = player.classId === 'rogue' || player.classId === 'kunoichi';
    const isDarkKnight = player.classId === 'dark_knight';
    const isLancer = player.classId === 'vanguard';
    const isKnight = player.classId === 'elven_knight';
    const isSlayer =
      player.classId === 'weapon_master' ||
      isBerserker ||
      player.classId === 'asura' ||
      player.classId === 'soul_bender' ||
      isFemaleSlayer ||
      isDarkKnight;
    const isStriker =
      player.classId === 'striker' ||
      player.classId === 'nen_master' ||
      player.classId === 'brawler' ||
      player.classId === 'grappler';
    const isRanger =
      player.classId === 'ranger' ||
      player.classId === 'launcher' ||
      player.classId === 'mechanic' ||
      player.classId === 'spitfire';
    const isElementalist =
      player.classId === 'elementalist' ||
      player.classId === 'summoner' ||
      player.classId === 'battle_mage' ||
      player.classId === 'witch';
    const isMonk =
      player.classId === 'monk' ||
      player.classId === 'crusader' ||
      player.classId === 'exorcist' ||
      player.classId === 'avenger';
    const isSuperArmor =
      player.state === 'skill' &&
      player.activeSkill?.timeline.superArmorTicks !== null &&
      player.activeSkill?.timeline.superArmorTicks !== undefined;
    const isInvuln = player.invulnTicks > 0 || player.state === 'quick_rebound';

    this.body.alpha = isInvuln ? (tick % 4 < 2 ? 0.52 : 0.85) : 1.0;

    // 4. Aura Layer (Buffs, Super Armor Rim, Quick Rebound Shield)
    this.auraGfx.clear();
    if (player.state === 'quick_rebound') {
      this.auraGfx
        .ellipse(0, -26, 36, 26)
        .fill({ color: 0x45e3ff, alpha: 0.16 })
        .stroke({ color: 0x80f2ff, width: 2.5, alpha: 0.85 });
    } else if (isSuperArmor) {
      this.auraGfx
        .ellipse(0, -48, 34, 52)
        .stroke({ color: 0xffc83b, width: 3.5, alpha: 0.85 });
    }

    if (player.buffs.length > 0) {
      const auraColor = isBerserker
        ? 0xd91c36
        : isStriker
          ? 0xff7b29
          : isRanger
            ? 0xffe066
            : isElementalist
              ? 0xc47cff
              : isMonk
                ? 0xffeb85
                : 0x52c8ff;
      const pulse = 1 + Math.sin(tick * 0.18) * 0.08;
      this.auraGfx
        .ellipse(0, -8, 32 * pulse, 12 * pulse)
        .stroke({ color: auraColor, width: 2, alpha: 0.65 });
    }

    // 5. Layered Paperdoll Body (Legs, Coat, Kazan Demon Left Arm, Head/Hair)
    this.figureGfx.clear();
    const stride =
      player.state === 'walk'
        ? Math.sin(tick * 0.28) * 9
        : player.state === 'dash'
          ? Math.sin(tick * 0.48) * 14
          : 0;
    const crouchY =
      player.state === 'quick_rebound'
        ? 28
        : player.state === 'downed'
          ? 64
          : player.state === 'dash'
            ? 8
            : 0;

    if (player.state === 'downed') {
      // Horizontal downed body pose
      this.figureGfx
        .roundRect(-36, -18, 72, 16, 6)
        .fill(isBerserker ? 0x471a20 : 0x243146)
        .stroke({ color: 0x111111, width: 2 });
      this.figureGfx.circle(-30, -14, 10).fill(0xf2d1b3);
      this.held.visible=this.offhand.visible=this.halo.visible=false;
      this.slashGfx.clear();
      return;
    }

    const coatPrimary = isThief
      ? 0x2a1438
      : isDarkKnight
        ? 0x261224
        : isLancer
          ? 0x5c1f1a
          : isKnight
            ? 0x2d5e3b
            : isFemaleSlayer
              ? 0x3b264f
              : isBerserker
                ? 0x5c1822
                : isStriker
                  ? 0x8f242c
                  : isRanger
                    ? 0x2c3442
                    : isElementalist
                      ? 0x4b246b
                      : isMonk
                        ? 0x2d4363
                        : 0x263859;
    const coatTrim = isThief
      ? 0xd47aff
      : isDarkKnight
        ? 0xff4566
        : isLancer
          ? 0xffa838
          : isKnight
            ? 0x9cff80
            : isFemaleSlayer
              ? 0xffb8e6
              : isBerserker
                ? 0xd43844
                : isStriker
                  ? 0xffb347
                  : isRanger
                    ? 0xd4b572
                    : isElementalist
                      ? 0x99ecff
                      : isMonk
                        ? 0xffe178
                        : 0xd6b064;
    const hairColor = isThief
      ? 0xd8c6ff
      : isDarkKnight
        ? 0x1c1524
        : isLancer
          ? 0x3b1f1a
          : isKnight
            ? 0xffd1e8
            : isFemaleSlayer
              ? 0xf5e8ff
              : isBerserker
                ? 0x8f1924
                : isStriker
                  ? 0x2c1b18
                  : isRanger
                    ? 0xc9cdd6
                    : isElementalist
                      ? 0xffc478
                      : isMonk
                        ? 0x523926
                        : 0xe4e9f2;

    // Back flowing cape/scarf
    const capeSway = player.state === 'dash' ? -24 : -10 - Math.sin(tick * 0.12) * 4;
    this.figureGfx
      .poly([-8, -68 + crouchY, capeSway - 16, -24 + crouchY, capeSway, -16 + crouchY, -2, -52 + crouchY])
      .fill(isBerserker ? 0x3b0f16 : isElementalist ? 0x2f1347 : isRanger ? 0x1b212b : 0x19253b);

    // Legs & Boots
    this.figureGfx
      .roundRect(-10 - stride * 0.6, -34 + crouchY * 0.5, 9, 34 - crouchY * 0.5, 3)
      .fill(0x1b1e28);
    this.figureGfx
      .roundRect(3 + stride * 0.6, -34 + crouchY * 0.5, 9, 34 - crouchY * 0.5, 3)
      .fill(0x232836);

    // Torso & Martial Coat (tall Monk, petite Elementalist)
    const torsoW = isMonk ? 34 : isElementalist ? 26 : 30;
    const torsoH = isElementalist ? 36 : 40;
    this.figureGfx
      .roundRect(-torsoW / 2, -72 + crouchY, torsoW, torsoH, 5)
      .fill(coatPrimary)
      .stroke({ color: 0x120f14, width: 2 });
    // Gilded / Crimson chest sash (P1-23: reflects equipped top armor rarity tint!)
    const activeTrim = meta?.armorTintHex ?? coatTrim;
    this.figureGfx.rect(-torsoW / 2 + 2, -44 + crouchY, torsoW - 4, 6).fill(activeTrim);
    if (meta?.armorTintHex !== undefined) {
      // Shoulder pauldron accent from equipped armor
      this.figureGfx
        .roundRect(-torsoW / 2 - 4, -73 + crouchY, 10, 12, 3)
        .fill(activeTrim)
        .stroke({ color: 0x120f14, width: 1.5 });
      this.figureGfx
        .roundRect(torsoW / 2 - 6, -73 + crouchY, 10, 12, 3)
        .fill(activeTrim)
        .stroke({ color: 0x120f14, width: 1.5 });
    }

    // Lineage signature body detail
    if (isSlayer) {
      // Chained left arm (crimson-obsidian chained arm!)
      this.figureGfx
        .roundRect(-20, -66 + crouchY, 9, 28, 4)
        .fill(0x6b0f1a)
        .stroke({ color: 0xff3b52, width: 1.5 });
      this.figureGfx.rect(-21, -54 + crouchY, 11, 3).fill(0x9ca4b0);
    } else if (isElementalist) {
      // Orbiting 4-element mini runes!
      const orbColors = [0xff5e36, 0x5cdbff, 0xffe45e, 0x9c5eff];
      for (let i = 0; i < 4; i++) {
        const ang = tick * 0.08 + (i * Math.PI) / 2;
        this.figureGfx
          .circle(Math.cos(ang) * 26, -64 + crouchY + Math.sin(ang) * 10, 4)
          .fill(orbColors[i]);
      }
    }

    // Head & Hair / Hat
    this.figureGfx
      .circle(2, -83 + crouchY, 11)
      .fill(0xf3d4b8)
      .stroke({ color: 0x1f1718, width: 1.5 });
    if (isElementalist) {
      // Iconic Tidemark Elementalist pointed witch hat!
      this.figureGfx
        .poly([-18, -90 + crouchY, 20, -90 + crouchY, 2, -118 + crouchY])
        .fill(0x3a1c54)
        .stroke({ color: 0xd6b064, width: 1.5 });
    } else if (isStriker) {
      // Martial headband + flowing tail
      this.figureGfx.rect(-9, -91 + crouchY, 22, 4).fill(0xff3b4e);
      this.figureGfx.poly([-9, -90 + crouchY, -24, -84 + crouchY, -20, -94 + crouchY]).fill(0xff3b4e);
    } else {
      // Spiky hair
      this.figureGfx
        .poly([
          -10, -84 + crouchY,
          -12, -96 + crouchY,
          -2, -94 + crouchY,
          4, -101 + crouchY,
          12, -93 + crouchY,
          16, -86 + crouchY,
          8, -84 + crouchY,
        ])
        .fill(hairColor);
    }
    // Glowing Eye
    this.figureGfx
      .rect(6, -85 + crouchY, 4, 2.5)
      .fill(isBerserker ? 0xff2b3d : isElementalist ? 0xe08cff : isMonk ? 0xffe670 : 0x62f2ff);

    // Use the same painted sprites even in the standalone paperdoll preview.
    const isAttacking = player.state === 'skill' && player.activeSkill !== null;
    const progress = isAttacking
      ? player.skillTick / Math.max(1, player.skillEffectiveTotalTicks)
      : 0;
    const swingAngle = isAttacking ? -1.4 + progress * 2.8 : -0.35 + Math.sin(tick * 0.1) * 0.04;

    const handX = 12;
    const handY = -54 + crouchY;
    const sub=weapon.weaponSubType;
    const id=weaponArtId(weapon.id,sub);
    const ready=this.art.item(id);
    const texture=sub==='twin_blade'?this.art.twinBlades.get(id):ready;
    this.held.visible=!!texture;
    this.offhand.visible=!!texture&&(isBerserker||sub==='twin_blade');
    if(texture){
      const fit=fitWeapon(player.classId,sub,id,texture);
      this.held.texture=texture;
      this.held.anchor.set(fit.anchorX,fit.anchorY);
      this.held.position.set(handX,handY);
      this.held.rotation=isAttacking?swingAngle:fit.hand?.angle??swingAngle;
      this.held.scale.set(fit.width/texture.width);
      if(this.offhand.visible){
        this.offhand.texture=texture;
        this.offhand.anchor.copyFrom(this.held.anchor);
        this.offhand.position.set(-14,-52+crouchY);
        this.offhand.rotation=isBerserker?swingAngle+.55:-2.5;
        this.offhand.tint=isBerserker?0xff534e:0xffffff;
        this.offhand.scale.set((isBerserker?fit.width*.98:fit.width)/texture.width);
      }
    }
    showWeaponFinish(this.halo,this.held,{
      rarity:meta?.weaponRarity??weapon.rarity,reinforceLevel:meta?.reinforceLevel,
    },tick);

    // 7. Dynamic 90-vfxType Procedural Skill Slash / Cast Visual (zero allocations!)
    this.slashGfx.clear();
    if (isAttacking && player.activeHitboxes.length > 0 && player.activeSkill) {
      const hitList = player.activeSkill.timeline.hits;
      const hitVfx =
        hitList.find(
          (h) => player.skillTick >= h.activeTicks[0] && player.skillTick <= h.activeTicks[1] + 6
        )?.vfxType ?? hitList[0]?.vfxType;
      const spec = getVfxSpec(hitVfx);
      const localProgress = Math.max(0, Math.min(1, progress));
      drawProceduralVfxBurst(this.slashGfx, spec, 28, -44 + crouchY, 0, localProgress * 0.65);
    }
  }

  public destroy(): void {
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
      this.art.destroy();
    }
  }
}
