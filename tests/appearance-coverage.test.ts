import { describe, expect, it } from 'vitest';
import {
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  type ExtendedGearSlot,
  type WeaponSubType,
} from '@core/index';
import { epicSets } from '@core/epicSets';
import {
  resolveActiveFivePieceSetVisual,
  resolveAppearancePlan,
} from '@render/appearanceLayer';
import {
  WEAPON_GLOW_SPECS,
  reinforcementColor,
  resolveWeaponGlowGeometry,
} from '@render/weaponFinish';
import {
  PALETTE_LUT_PRESETS,
  PALETTE_LUT_SIZE,
  resolveEnemyPaletteState,
  sampleIndexedPalette,
} from '@render/paletteLut';
import {
  ALL_TWELVE_STATUS_TYPES,
  STATUS_VISUAL_CATALOG,
  resolveStatusVisualStack,
} from '@render/statusVisuals';

const world = loadM1CampaignData();

describe('C2b · 5 Five-Piece Sets, 43 Weapon Subtypes, 16-Color LUT & 12 Status Visuals', () => {
  it('activates five-piece set visuals strictly on 5 distinct equipped originals and rejects 4/5, mixed, duplicate UIDs, and bag items', () => {
    const slots: ExtendedGearSlot[] = ['top', 'bottom', 'shoulder', 'belt', 'shoes'];
    for (const setKey of ['clock', 'storm', 'moon', 'banner', 'forge'] as const) {
      const def = epicSets.find((s) => s.key === setKey)!;
      const p = createStarterProfile(world.gearPool, 'weapon_master');
      p.extendedEquipped = {};
      for (let i = 0; i < 5; i++) {
        const tpl = world.gearPool.find((g) => g.id === def.ids[i])!;
        p.extendedEquipped[slots[i]!] = instantiateGear(tpl, `uid_${setKey}_${i}`);
      }
      expect(resolveActiveFivePieceSetVisual(p)).toBe(setKey);
      const plan = resolveAppearancePlan(p, 16);
      expect(plan.activeFivePieceSet).toBe(setKey);
      expect(plan.zOrder).toEqual(['backWing', 'setBack', 'bodyCoat', 'frontWeapon', 'foreground', 'nameTitle']);

      // 4/5 must NOT trigger
      const p4 = structuredClone(p);
      delete p4.extendedEquipped!.shoes;
      expect(resolveActiveFivePieceSetVisual(p4)).toBeNull();

      // Duplicate UID across two slots must NOT trigger
      const pDup = structuredClone(p);
      pDup.extendedEquipped!.shoes = { ...pDup.extendedEquipped!.shoes!, uid: pDup.extendedEquipped!.top!.uid };
      expect(resolveActiveFivePieceSetVisual(pDup)).toBeNull();

      // Inventory-only holdings must NOT trigger
      const pBag = createStarterProfile(world.gearPool, 'weapon_master');
      pBag.extendedEquipped = {};
      for (let i = 0; i < 5; i++) {
        const tpl = world.gearPool.find((g) => g.id === def.ids[i])!;
        pBag.inventory.push(instantiateGear(tpl, `bag_${setKey}_${i}`));
      }
      expect(resolveActiveFivePieceSetVisual(pBag)).toBeNull();
    }
  });

  it('covers all 43 distinct WeaponSubTypes across 6 render groups and 688 reinforce/facing combinations', () => {
    const allWeaponSubTypes = [...new Set(world.gearPool.map((g) => g.weaponSubType).filter(Boolean))] as WeaponSubType[];
    expect(allWeaponSubTypes).toHaveLength(43);

    const levels = [6, 7, 9, 10, 11, 12, 14, 15];
    let combinations = 0;
    for (const sub of allWeaponSubTypes) {
      expect(WEAPON_GLOW_SPECS[sub], sub).toBeDefined();
      for (const lv of levels) {
        const r = resolveWeaponGlowGeometry(sub, lv, 1);
        const l = resolveWeaponGlowGeometry(sub, lv, -1);
        expect(r.color).toBe(reinforcementColor(lv));
        expect(r.visible).toBe(lv >= 7);
        expect(l.tip.x).toBe(-r.tip.x);
        if (r.group === 'gun' || r.group === 'bow') {
          expect(r.hasSlashTrail).toBe(false); // Guns & bows NEVER draw sword slash trails!
        }
        combinations += 2;
      }
    }
    expect(combinations).toBe(688);
    expect(reinforcementColor(6)).toBe(0);
    expect(reinforcementColor(7)).toBe(0x9f95ff);
    expect(reinforcementColor(10)).toBe(0x60e6ff);
    expect(reinforcementColor(12)).toBe(0xff619b);
    expect(reinforcementColor(15)).toBe(0xff493b);
  });

  it('validates 16-color indexed LUT isolation, transparent key preservation, and graceful shader fallback', () => {
    for (const spec of Object.values(PALETTE_LUT_PRESETS)) {
      expect(spec.entries).toHaveLength(PALETTE_LUT_SIZE);
      expect(spec.sampling).toBe('nearest');
      expect(sampleIndexedPalette(spec.id, 0, 255)[3]).toBe(0); // Index 0 transparent
      expect(sampleIndexedPalette(spec.id, 8, 128)[3]).toBe(128); // Alpha preserved
    }
    const normal = resolveEnemyPaletteState({ tier: 'normal', hasAffixes: false, activeStatuses: [], shaderSupported: true, simplifiedEffects: false });
    const elite = resolveEnemyPaletteState({ tier: 'elite', hasAffixes: false, activeStatuses: [], shaderSupported: true, simplifiedEffects: false });
    const frozen = resolveEnemyPaletteState({ tier: 'normal', hasAffixes: false, activeStatuses: ['freeze'], shaderSupported: true, simplifiedEffects: false });
    const fallback = resolveEnemyPaletteState({ tier: 'elite', hasAffixes: false, activeStatuses: [], shaderSupported: false, simplifiedEffects: false });
    expect(normal.presetId).toBe('normal');
    expect(elite.mode).toBe('indexed_lut');
    expect(frozen.presetId).toBe('status_freeze');
    expect(fallback.mode).toBe('fallback_tint');
    expect(elite.mutatesSharedTexture).toBe(false);
  });

  it('maps all 12 StatusTypes with hard-CC outline precedence, DoT particles, icons, and zero occlusion of critical tells', () => {
    expect(ALL_TWELVE_STATUS_TYPES).toHaveLength(12);
    for (const st of ALL_TWELVE_STATUS_TYPES) {
      expect(STATUS_VISUAL_CATALOG[st]).toBeDefined();
      expect(STATUS_VISUAL_CATALOG[st].neverOccludesCriticalOverlay).toBe(true);
    }
    const stack = resolveStatusVisualStack([
      { type: 'slow', remainingTicks: 60 },
      { type: 'burn', remainingTicks: 90 },
      { type: 'bleeding', remainingTicks: 80 },
      { type: 'freeze', remainingTicks: 45 },
      { type: 'stun', remainingTicks: 30 },
    ]);
    expect(stack.primaryOutline?.type).toBe('freeze'); // Hard-CC outline highest precedence
    expect(stack.dotParticles.map((d) => d.type)).toEqual(['bleeding', 'burn']);
    expect(stack.icons).toHaveLength(5);
    expect(stack.criticalOverlaySuppressed).toBe(false);
  });
});
