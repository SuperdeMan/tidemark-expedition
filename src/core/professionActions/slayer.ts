import { caption } from '@core/displayNames';
import { clamp, WALKABLE_X_MAX, WALKABLE_X_MIN, WALKABLE_Y_MAX, WALKABLE_Y_MIN } from '../physics';
import type { RawInputState, SkillDefinition, WeaponSubType } from '../types';
import type { ProfessionRuntimeState } from './state';
import type {
  ProfessionDamageMods,
  ProfessionEdgeSnapshot,
  ProfessionEngineCallbacks,
  ProfessionTarget,
} from './types';
import { isProfessionTargetAttackable, professionActionPressed } from './types';

export const WM_FLOWING_ENTRY_WINDOW = 8;
export const WM_FLOWING_STANCE_DURATION = 18;
export const WM_FLOWING_STANCE_DURATION_V36 = 24;
export const WM_FRENZY_DURATION = 180;
export const WM_FRENZY_DURATION_V36 = 1500; // 25s
export const WM_IRON_STRIKE_DURATION = 240;
export const WM_IRON_STRIKE_DEF_SHRED_PCT = 8;
export const WM_STEEL_STRIKE_BONUS_RATIO = 0.08;
export const WM_FRENZY_FINAL_HIT_BONUS_RATIO = 0.22;

/**
 * Batch 0 Slice A · V36 Weapon Master Flowing Stance 4-branch executable skills with 5-weapon traits:
 * - X 刺 (22t, 720%+860%; short_sword sword wave / katana dual bleed)
 * - C 跃 (28t, 1640% Z-leap; lightsabre 2 hits / bludgeon stun)
 * - Z 升 (26t, 1580% SA launch; zanbato downward cleave)
 * - Space 狂 (14t, 25s physCrit +12% / critDmg +15%)
 */
export function makeWmFlowingBranchSkillV36(
  branch: 'stance' | 'thrust' | 'rise' | 'clash' | 'frenzy',
  weaponSubType: WeaponSubType,
): SkillDefinition {
  if (branch === 'stance') {
    return {
      id: 'wm_flowing_stance',
      canonicalRefId: 'v36:weapon_master:wm_flowing_stance',
      referenceUse: 'original',
      name: '流锋',
      slotKey: 'A',
      unlockLevel: 20,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 0,
      cooldownSec: 0,
      command: [],
      scalingMode: 'fixed',
      isBasicTraining: false,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: null,
      isGrab: false,
      buffEffect: null,
      timeline: {
        totalTicks: WM_FLOWING_STANCE_DURATION_V36,
        superArmorTicks: [1, WM_FLOWING_STANCE_DURATION_V36],
        invulnTicks: null,
        dashVelocityX: 0,
        hits: [],
      },
    };
  }
  if (branch === 'thrust') {
    const isShortSword = weaponSubType === 'short_sword';
    const isKatana = weaponSubType === 'katana';
    const bleed = isKatana ? { type: 'bleeding' as const, chance: 1.0, basePower: 950 } : null;
    const hits = [
      {
        activeTicks: [4, 7] as [number, number],
        hitbox: { x: [10, 155] as [number, number], y: [-44, 44] as [number, number], z: [0, 108] as [number, number] },
        damageMode: 'physical_percent' as const,
        percentValue: 720,
        fixedValue: 0,
        basePoiseDamage: 12,
        hitstopMult: 0.8,
        hitstunTicks: 20,
        launch: { x: 45, y: 0, z: 0 },
        statusInflict: bleed,
        vfxType: 'wm_flowing_thrust',
      },
      {
        activeTicks: [12, 16] as [number, number],
        hitbox: {
          x: [12, isShortSword ? 330 : 185] as [number, number],
          y: [-48, 48] as [number, number],
          z: [0, 114] as [number, number],
        },
        damageMode: 'physical_percent' as const,
        percentValue: 860,
        fixedValue: 0,
        basePoiseDamage: 14,
        hitstopMult: 0.95,
        hitstunTicks: 22,
        launch: { x: 85, y: 0, z: 40 },
        statusInflict: bleed,
        vfxType: isShortSword ? 'wm_short_sword_wave' : 'wm_flowing_thrust',
      },
    ];
    if (isShortSword) {
      hits.push({
        activeTicks: [16, 20] as [number, number],
        hitbox: { x: [20, 350] as [number, number], y: [-62, 62] as [number, number], z: [0, 120] as [number, number] },
        damageMode: 'physical_percent' as const,
        percentValue: 320,
        fixedValue: 0,
        basePoiseDamage: 8,
        hitstopMult: 0.65,
        hitstunTicks: 18,
        launch: { x: 65, y: 0, z: 30 },
        statusInflict: null,
        vfxType: 'wm_short_sword_wave',
      });
    }
    return {
      id: 'wm_flowing_thrust',
      canonicalRefId: 'v36:weapon_master:wm_flowing_thrust',
      referenceUse: 'original',
      name: '流锋·刺',
      slotKey: 'X',
      unlockLevel: 20,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 0,
      cooldownSec: 0,
      command: [],
      scalingMode: 'fixed',
      isBasicTraining: false,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: null,
      isGrab: false,
      buffEffect: null,
      timeline: {
        totalTicks: 22,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: 180,
        hits,
      },
    };
  }
  if (branch === 'rise') {
    const isLightsabre = weaponSubType === 'lightsabre';
    const isBludgeon = weaponSubType === 'bludgeon';
    const stun = isBludgeon ? { type: 'stun' as const, chance: 1.0, basePower: 0 } : null;
    const hits = isLightsabre
      ? [
          {
            activeTicks: [6, 10] as [number, number],
            hitbox: { x: [-10, 175] as [number, number], y: [-56, 56] as [number, number], z: [-120, 140] as [number, number] },
            damageMode: 'physical_percent' as const,
            percentValue: 820,
            fixedValue: 0,
            basePoiseDamage: 12,
            hitstopMult: 0.85,
            hitstunTicks: 20,
            launch: { x: 45, y: 0, z: 160 },
            statusInflict: null,
            vfxType: 'wm_flowing_rise_ls',
          },
          {
            activeTicks: [15, 20] as [number, number],
            hitbox: { x: [-10, 185] as [number, number], y: [-60, 60] as [number, number], z: [-140, 140] as [number, number] },
            damageMode: 'physical_percent' as const,
            percentValue: 820,
            fixedValue: 0,
            basePoiseDamage: 14,
            hitstopMult: 1.0,
            hitstunTicks: 24,
            launch: { x: 85, y: 0, z: 220 },
            statusInflict: null,
            vfxType: 'wm_flowing_rise_ls',
          },
        ]
      : [
          {
            activeTicks: [8, 16] as [number, number],
            hitbox: { x: [-15, 185] as [number, number], y: [-62, 62] as [number, number], z: [-140, 150] as [number, number] },
            damageMode: 'physical_percent' as const,
            percentValue: 1640,
            fixedValue: 0,
            basePoiseDamage: isBludgeon ? 32 : 22,
            hitstopMult: isBludgeon ? 1.25 : 1.05,
            hitstunTicks: 26,
            launch: { x: 80, y: 0, z: 220 },
            statusInflict: stun,
            vfxType: isBludgeon ? 'wm_flowing_rise_stun' : 'wm_flowing_rise',
          },
        ];
    return {
      id: 'wm_flowing_rise',
      canonicalRefId: 'v36:weapon_master:wm_flowing_rise',
      referenceUse: 'original',
      name: '流锋·跃',
      slotKey: 'C',
      unlockLevel: 20,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 0,
      cooldownSec: 0,
      command: [],
      scalingMode: 'fixed',
      isBasicTraining: false,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: null,
      isGrab: false,
      isAerial: true,
      buffEffect: null,
      timeline: {
        totalTicks: 28,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: 120,
        hits,
      },
    };
  }
  if (branch === 'clash') {
    const isZanbato = weaponSubType === 'zanbato';
    const hits = [
      {
        activeTicks: [6, 12] as [number, number],
        hitbox: { x: [0, 165] as [number, number], y: [-52, 52] as [number, number], z: [0, 165] as [number, number] },
        damageMode: 'physical_percent' as const,
        percentValue: 1580,
        fixedValue: 0,
        basePoiseDamage: 24,
        hitstopMult: 1.1,
        hitstunTicks: 26,
        launch: { x: 45, y: 0, z: 360 },
        statusInflict: null,
        vfxType: 'wm_flowing_clash',
      },
    ];
    if (isZanbato) {
      hits.push({
        activeTicks: [17, 22] as [number, number],
        hitbox: { x: [-20, 210] as [number, number], y: [-76, 76] as [number, number], z: [0, 175] as [number, number] },
        damageMode: 'physical_percent' as const,
        percentValue: 480,
        fixedValue: 0,
        basePoiseDamage: 20,
        hitstopMult: 1.2,
        hitstunTicks: 26,
        launch: { x: 110, y: 0, z: -180 },
        statusInflict: null,
        vfxType: 'wm_zanbato_down_cleave',
      });
    }
    return {
      id: 'wm_flowing_clash',
      canonicalRefId: 'v36:weapon_master:wm_flowing_clash',
      referenceUse: 'original',
      name: '流锋·升',
      slotKey: 'Z',
      unlockLevel: 20,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 0,
      cooldownSec: 0,
      command: [],
      scalingMode: 'fixed',
      isBasicTraining: false,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: null,
      isGrab: false,
      buffEffect: null,
      timeline: {
        totalTicks: 26,
        superArmorTicks: [1, 22],
        invulnTicks: null,
        dashVelocityX: 40,
        hits,
      },
    };
  }
  return {
    id: 'wm_flowing_frenzy',
    canonicalRefId: 'v36:weapon_master:wm_flowing_frenzy',
    referenceUse: 'original',
    name: '流锋·狂',
    slotKey: 'Space',
    unlockLevel: 20,
    spCost: 0,
    cubeCost: 0,
    mpCostBase: 0,
    cooldownSec: 0,
    command: [],
    scalingMode: 'fixed',
    isBasicTraining: false,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: null,
    isGrab: false,
    buffEffect: {
      id: 'buff_wm_flowing_frenzy',
      name: '流锋·狂',
      durationSec: 25,
      physCritPct: 12,
    },
    timeline: {
      totalTicks: 14,
      superArmorTicks: [1, 14],
      invulnTicks: null,
      dashVelocityX: 0,
      hits: [],
    },
  };
}

export const BZ_DIEHARD_HP_RATIO = 0.30;
export const BZ_DIEHARD_WINDOW_TICKS = 8;
export const BZ_DIEHARD_HEAL_RATIO = 0.12;
export const BZ_DIEHARD_DR_RATIO = 0.10;
export const BZ_DIEHARD_DR_DURATION = 180;
export const BZ_DIEHARD_ICD_TICKS = 1800;
export const BZ_BLOOD_DETONATE_TICKS = 30;
export const BZ_BLOOD_INITIAL_RATIO = 0.60;

export const ASURA_FRUSTRATION_WINDOW = 8;
export const ASURA_FRUSTRATION_BONUS_RATIO = 0.20;
export const SB_FOUR_CIRCLE_WINDOW = 30;
export const SB_CIRCLE_DURATION = 240;
export const SB_KEIGA_INVULN_TICKS = 6;

/** Handle all 4 Slayer T0 classes (Weapon Master, Berserker, Asura, Soul Bender) input interceptions. */
export function tryInterceptSlayerInput(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  input: RawInputState,
  edges: ProfessionEdgeSnapshot,
): boolean {
  const { player: p, tick, jobId } = ctx;

  // --- B3-02 & V36 Batch 0 Slice A: Weapon Master Flowing Stance (流心) ---
  if (jobId === 'weapon_master') {
    const isForwardHeld = p.facing === 1 ? input.right && !input.left : input.left && !input.right;
    const isBackHeld = p.facing === 1 ? input.left && !input.right : input.right && !input.left;
    const noDirHeld = !input.left && !input.right && !input.up && !input.down;

    if (ctx.weaponRules >= 36) {
      if (st.wmFlowStanceUntil >= tick) {
        const inFlowStanceSkill = p.state === 'skill' && p.activeSkill?.id === 'wm_flowing_stance';
        if (!inFlowStanceSkill) {
          st.wmFlowStanceUntil = 0;
        } else {
        if (edges.attack) {
          st.wmFlowStanceUntil = 0;
          st.lastTriggeredAction = 'wm_flowing_thrust';
          st.lastTriggeredTick = tick;
          p.activeSkill = null;
          p.state = 'idle';
          p.skillTick = 0;
          ctx.clearCommandHistory?.();
          const sk = makeWmFlowingBranchSkillV36('thrust', ctx.weaponSubType);
          ctx.tryStartSkill(sk, false);
          ctx.pushFloat(p.x, p.y, 108, 0, 'poise_break', '流锋·刺!');
          return true;
        }
        if (edges.jump && !input.down) {
          st.wmFlowStanceUntil = 0;
          st.lastTriggeredAction = 'wm_flowing_rise';
          st.lastTriggeredTick = tick;
          p.activeSkill = null;
          p.state = 'idle';
          p.skillTick = 0;
          ctx.clearCommandHistory?.();
          p.z = Math.max(p.z, 24);
          p.vz = 420;
          const sk = makeWmFlowingBranchSkillV36('rise', ctx.weaponSubType);
          ctx.tryStartSkill(sk, false);
          ctx.pushFloat(p.x, p.y, 112, 0, 'poise_break', '流锋·跃!');
          return true;
        }
        if (edges.skillZ) {
          st.wmFlowStanceUntil = 0;
          st.lastTriggeredAction = 'wm_flowing_clash';
          st.lastTriggeredTick = tick;
          p.activeSkill = null;
          p.state = 'idle';
          p.skillTick = 0;
          ctx.clearCommandHistory?.();
          const sk = makeWmFlowingBranchSkillV36('clash', ctx.weaponSubType);
          ctx.tryStartSkill(sk, false);
          ctx.pushFloat(p.x, p.y, 112, 0, 'poise_break', '流锋·升!');
          return true;
        }
        if (edges.space) {
          st.wmFlowStanceUntil = 0;
          st.wmFrenzyUntil = tick + WM_FRENZY_DURATION_V36;
          st.wmFrenzyConsumedCastId = -1;
          st.lastTriggeredAction = 'wm_flowing_frenzy';
          st.lastTriggeredTick = tick;
          p.activeSkill = null;
          p.state = 'idle';
          p.skillTick = 0;
          ctx.clearCommandHistory?.();
          const sk = makeWmFlowingBranchSkillV36('frenzy', ctx.weaponSubType);
          ctx.tryStartSkill(sk, false);
          ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '流锋·狂 (25s 物暴+12%/暴伤+15%)');
          return true;
        }
        }
      }

      const inLegacyFlowEntry = tick >= st.wmFlowEntryFrom && tick <= st.wmFlowEntryUntil;
      const inParryFlowEntry =
        p.parryCounterUntilTick !== undefined && p.parryCounterUntilTick >= tick;
      if (
        edges.jump &&
        noDirHeld &&
        p.z === 0 &&
        p.state !== 'downed' &&
        p.state !== 'hitstun' &&
        p.state !== 'airborne' &&
        (inLegacyFlowEntry || inParryFlowEntry)
      ) {
        st.wmFlowEntryFrom = 0;
        st.wmFlowEntryUntil = 0;
        st.wmFlowStanceUntil = tick + WM_FLOWING_STANCE_DURATION_V36;
        st.lastTriggeredAction = 'wm_flowing_stance';
        st.lastTriggeredTick = tick;
        p.activeSkill = null;
        p.state = 'idle';
        p.skillTick = 0;
        p.hasHitCurrentAction = false;
        ctx.clearCommandHistory?.();
        ctx.tryStartSkill(makeWmFlowingBranchSkillV36('stance', ctx.weaponSubType), false);
        ctx.pushFloat(p.x, p.y, 108, 0, 'status', '流锋架势 · X刺/C跃/Z升/Space狂');
        return true;
      }
    } else {
      if (st.wmFlowStanceUntil >= tick && p.state !== 'downed' && p.state !== 'hitstun' && p.state !== 'airborne') {
      if (isForwardHeld && edges.attack) {
        st.wmFlowStanceUntil = 0;
        st.lastTriggeredAction = 'wm_flowing_thrust';
        st.lastTriggeredTick = tick;
        ctx.clearCommandHistory?.();
        p.x = clamp(p.x + p.facing * 96, WALKABLE_X_MIN + 16, (ctx.walkXMax ?? WALKABLE_X_MAX) - 16);
        p.state = 'idle';
        p.activeSkill = null;
        const thrustDmg = Math.max(1, Math.round(st.wmLastSwordDamage * 0.72));
        for (let seg = 0; seg < 2; seg++) {
          st.pendingStrikes.push({
            id: st.nextStrikeId++,
            executeTick: tick + seg * 3,
            castId: ++st.castCounter,
            sourceSkillId: 'wm_flowing_thrust',
            segmentIndex: seg,
            label: seg === 0 ? '流锋·刺' : '流锋·刺(二段)',
            targetUid: null,
            x: clamp(p.x + p.facing * (44 + seg * 26), WALKABLE_X_MIN, ctx.walkXMax ?? WALKABLE_X_MAX),
            y: p.y,
            z: 0,
            radiusPx: 118,
            damage: thrustDmg,
            poiseDamage: 14,
            element: null,
            countsAsDirectHit: true,
            facing: p.facing,
            tag: 'B3-02:wm_flowing_thrust',
          });
        }
        ctx.pushFloat(p.x, p.y, 108, 0, 'poise_break', '流锋·刺!');
        ctx.events.push({ tick, type: 'skill_cast', skillId: 'wm_flowing_thrust', x: p.x, y: p.y, z: 0, text: '流锋·刺' });
        return true;
      }
      if (edges.jump && !input.down) {
        st.wmFlowStanceUntil = 0;
        st.lastTriggeredAction = 'wm_flowing_rise';
        st.lastTriggeredTick = tick;
        ctx.clearCommandHistory?.();
        p.x = clamp(p.x + p.facing * 52, WALKABLE_X_MIN + 16, (ctx.walkXMax ?? WALKABLE_X_MAX) - 16);
        p.state = 'idle';
        p.activeSkill = null;
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick + 1,
          castId: ++st.castCounter,
          sourceSkillId: 'wm_flowing_rise',
          segmentIndex: 0,
          label: caption("流锋·跃"),
          targetUid: null,
          x: clamp(p.x + p.facing * 56, WALKABLE_X_MIN, ctx.walkXMax ?? WALKABLE_X_MAX),
          y: p.y,
          z: 0,
          radiusPx: 120,
          damage: Math.max(1, Math.round(st.wmLastSwordDamage * 1.15)),
          poiseDamage: 20,
          element: null,
          countsAsDirectHit: true,
          launchZ: 240,
          launchX: 45,
          facing: p.facing,
          tag: 'B3-02:wm_flowing_rise',
        });
        ctx.pushFloat(p.x, p.y, 112, 0, 'poise_break', '流锋·跃!');
        ctx.events.push({ tick, type: 'skill_cast', skillId: 'wm_flowing_rise', x: p.x, y: p.y, z: 0, text: '流锋·跃' });
        return true;
      }
      if (edges.skillZ) {
        st.wmFlowStanceUntil = 0;
        st.lastTriggeredAction = 'wm_flowing_clash';
        st.lastTriggeredTick = tick;
        ctx.clearCommandHistory?.();
        p.state = 'idle';
        p.activeSkill = null;
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick + 1,
          castId: ++st.castCounter,
          sourceSkillId: 'wm_flowing_clash',
          segmentIndex: 0,
          label: caption("流锋·升"),
          targetUid: null,
          x: clamp(p.x + p.facing * 58, WALKABLE_X_MIN, ctx.walkXMax ?? WALKABLE_X_MAX),
          y: p.y,
          z: 0,
          radiusPx: 112,
          damage: Math.max(1, Math.round(st.wmLastSwordDamage * 1.25)),
          poiseDamage: 24,
          element: null,
          countsAsDirectHit: true,
          launchZ: 310,
          launchX: 30,
          facing: p.facing,
          tag: 'B3-02:wm_flowing_clash',
        });
        ctx.pushFloat(p.x, p.y, 112, 0, 'poise_break', '流锋·升!');
        ctx.events.push({ tick, type: 'skill_cast', skillId: 'wm_flowing_clash', x: p.x, y: p.y, z: 0, text: '流锋·升' });
        return true;
      }
      if (edges.attack && !isForwardHeld && !isBackHeld) {
        st.wmFlowStanceUntil = 0;
        st.wmFrenzyUntil = tick + WM_FRENZY_DURATION;
        st.wmFrenzyConsumedCastId = -1;
        st.lastTriggeredAction = 'wm_flowing_frenzy';
        st.lastTriggeredTick = tick;
        ctx.clearCommandHistory?.();
        p.state = 'idle';
        p.activeSkill = null;
        ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '流锋·狂 (下一次里剑末段 +22%)');
        ctx.events.push({ tick, type: 'skill_cast', skillId: 'wm_flowing_frenzy', x: p.x, y: p.y, z: 0, text: '流锋·狂' });
        return true;
      }
    }

    if (
      edges.jump &&
      noDirHeld &&
      p.z === 0 &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne' &&
      tick >= st.wmFlowEntryFrom &&
      tick <= st.wmFlowEntryUntil
    ) {
      st.wmFlowEntryFrom = 0;
      st.wmFlowEntryUntil = 0;
      st.wmFlowStanceUntil = tick + WM_FLOWING_STANCE_DURATION;
      st.lastTriggeredAction = 'wm_flowing_stance';
      st.lastTriggeredTick = tick;
      p.activeSkill = null;
      p.state = 'idle';
      p.skillTick = 0;
      p.hasHitCurrentAction = false;
      ctx.clearCommandHistory?.();
      ctx.pushFloat(p.x, p.y, 108, 0, 'status', '流锋架势 · 前+X刺/C跃/Z升/X狂');
      ctx.events.push({ tick, type: 'skill_cast', skillId: 'wm_flowing_stance', x: p.x, y: p.y, z: 0, text: '流锋架势' });
      return true;
    }
    }
  }

  // --- B3-03: Berserker Diehard & Blood Sword Manual Detonate ---
  if (jobId === 'berserker') {
    if (
      professionActionPressed(ctx,edges,'Q') &&
      tick <= st.bzDiehardWindowUntil &&
      p.hp > 0 &&
      p.hp <= Math.floor(p.maxHp * BZ_DIEHARD_HP_RATIO) &&
      p.buffs.some((b) => b.id === 'buff_derange' && b.remainingTicks > 0)
    ) {
      if (tick < st.bzDiehardIcdUntil) {
        st.lastRejectedReason = `死亡抗拒冷却中 (${Math.ceil((st.bzDiehardIcdUntil - tick) / 60)}s)`;
        ctx.note(st.lastRejectedReason);
        return false;
      }
      st.bzDiehardWindowUntil = 0;
      st.bzDiehardDrUntil = tick + BZ_DIEHARD_DR_DURATION;
      st.bzDiehardIcdUntil = tick + BZ_DIEHARD_ICD_TICKS;
      st.lastTriggeredAction = 'bz_diehard';
      st.lastTriggeredTick = tick;
      if (ctx.isArenaMatch) {
        ctx.pushFloat(p.x, p.y, 114, 0, 'status', '死亡抗拒 · 减伤10% (天梯禁治疗)');
        ctx.note('天梯模式禁用死亡抗拒额外回复，仅生效 10% 减伤');
      } else {
        const healAmt = Math.round(p.maxHp * BZ_DIEHARD_HEAL_RATIO);
        if (ctx.weaponRules >= 36 && ctx.applyRoomCappedHealV36) {
          const actual = ctx.applyRoomCappedHealV36(healAmt);
          ctx.pushFloat(p.x, p.y, 114, actual, 'heal', '死亡抗拒 +12%HP · 10%减伤');
        } else {
          p.hp = Math.min(p.maxHp, p.hp + healAmt);
          ctx.pushFloat(p.x, p.y, 114, healAmt, 'heal', '死亡抗拒 +12%HP · 10%减伤');
        }
      }
      ctx.events.push({ tick, type: 'skill_cast', skillId: 'bz_diehard', x: p.x, y: p.y, z: 0, text: '死亡抗拒' });
      return true;
    }

    if (
      professionActionPressed(ctx,edges,'H') &&
      st.bzBloodMark &&
      tick >= st.bzBloodMark.minDetonateTick &&
      tick <= st.bzBloodMark.explodeAtTick
    ) {
      const mark = st.bzBloodMark;
      st.bzBloodMark = null;
      st.lastTriggeredAction = 'bz_blood_detonate_manual';
      st.lastTriggeredTick = tick;
      st.pendingStrikes.push({
        id: st.nextStrikeId++,
        executeTick: tick,
        castId: mark.castId,
        sourceSkillId: 'bz_blood_sword',
        segmentIndex: 1,
        label: '血剑·手动引爆',
        targetUid: mark.targetUid,
        x: mark.x,
        y: mark.y,
        z: 0,
        radiusPx: 140,
        damage: mark.damage,
        poiseDamage: mark.poiseDamage,
        element: null,
        countsAsDirectHit: true,
        facing: mark.facing,
        tag: 'B3-03:manual_detonate',
      });
      ctx.pushFloat(mark.x, mark.y, 108, 0, 'poise_break', '血剑引爆!');
      return true;
    }
  }

  // --- B3-07: Asura Frustration Will (挫折意志) ---
  if (jobId === 'asura') {
    if (
      professionActionPressed(ctx,edges,'H') &&
      st.asuraFrustrationWindowUntil >= tick &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      const skillH = ctx.skills.find((s) => s.slotKey === 'H');
      if (skillH && (p.cooldowns[skillH.id] ?? 0) <= 0) {
        st.asuraFrustrationWindowUntil = 0;
        st.asuraFrustrationArmed = true;
        if (ctx.tryStartSkill(skillH, false)) {
          st.lastTriggeredAction = 'asura_frustration_h';
          st.lastTriggeredTick = tick;
          ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', '挫折意志 · 瞬蓄反击!');
          return true;
        }
        st.asuraFrustrationArmed = false;
      }
    }
  }

  // --- B3-07: Soul Bender Four-Circle Decree (四阵诏令) ---
  if (jobId === 'soul_bender') {
    if (
      st.sbFourCircleWindowUntil >= tick &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      type CirclePick = {
        kind: 'sb_kazan' | 'sb_bremen' | 'sb_rhasa' | 'sb_saya';
        label: string;
        statusType?: 'slow' | 'freeze';
        elem: 'dark' | 'ice' | null;
        dmg: number;
      };
      let pick: CirclePick | null = null;
      if (edges.attack) pick = { kind: 'sb_kazan', label: caption("红阵·烬魇 (+力智)"), elem: 'dark', dmg: 0 };
      else if (edges.skillZ) pick = { kind: 'sb_bremen', label: '绿阵·布莱门 (-防/-抗)', elem: 'dark', dmg: 0 };
      else if (professionActionPressed(ctx,edges,'A')) pick = { kind: 'sb_rhasa', label: '紫阵·罗刹 (减速)', statusType: 'slow', elem: 'dark', dmg: Math.max(1, Math.round(st.wmLastSwordDamage * 0.25)) };
      else if (professionActionPressed(ctx,edges,'D')) pick = { kind: 'sb_saya', label: caption("冰阵·霜织 (寒冰)"), statusType: 'freeze', elem: 'ice', dmg: Math.max(1, Math.round(st.wmLastSwordDamage * 0.35)) };

      if (pick) {
        st.sbFourCircleWindowUntil = 0;
        const cx = clamp(p.x + p.facing * 84, WALKABLE_X_MIN + 24, (ctx.walkXMax ?? WALKABLE_X_MAX) - 24);
        const cy = clamp(p.y, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
        if (ctx.weaponRules >= 34 && ctx.spawnUnifiedCircle?.(pick.kind, 'soul_bender_g', 'G')) {
          st.lastTriggeredAction = `sb_circle_${pick.kind}`;
          st.lastTriggeredTick = tick;
          ctx.pushFloat(cx, cy, 112, 0, 'poise_break', `四阵诏令 · ${pick.label}`);
          ctx.events.push({ tick, type: 'skill_cast', skillId: `sb_${pick.kind}`, x: cx, y: cy, z: 0, text: pick.label });
          return true;
        }
        // Same-color circle keeps ONLY the latest instance!
        st.fieldZones = st.fieldZones.filter((z) => z.kind !== pick!.kind);
        st.fieldZones.push({
          id: st.nextZoneId++,
          kind: pick.kind,
          label: pick.label,
          sourceSkillId: 'soul_bender_g',
          x: cx,
          y: cy,
          radiusPx: 165,
          expiresAtTick: tick + SB_CIRCLE_DURATION,
          pulsePeriodTicks: pick.statusType ? 36 : 0,
          nextPulseTick: tick + 12,
          damagePerPulse: pick.dmg,
          poisePerPulse: pick.statusType === 'freeze' ? 10 : 4,
          element: pick.elem,
          statusType: pick.statusType,
          statusChance: pick.statusType === 'freeze' ? 0.65 : 1.0,
          statusDurationTicks: pick.statusType === 'freeze' ? 120 : 180,
        });
        st.lastTriggeredAction = `sb_circle_${pick.kind}`;
        st.lastTriggeredTick = tick;
        ctx.pushFloat(cx, cy, 112, 0, 'poise_break', `四阵诏令 · ${pick.label}`);
        ctx.events.push({ tick, type: 'skill_cast', skillId: `sb_${pick.kind}`, x: cx, y: cy, z: 0, text: pick.label });
        return true;
      }
    }
  }

  return false;
}

/** Per-cast skill transformation for all 4 Slayer T0 classes. */
export function transformSlayerSkillOnCast(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  castId: number,
): SkillDefinition {
  const { jobId, presetChoice, player: p, tick } = ctx;
  const activeTransforms = ctx.activeTransformsForSkill(skill.id);

  if (jobId === 'weapon_master') {
    if (ctx.weaponRules >= 36 && skill.id === 'wm_flowing_stance') {
      st.wmFlowStanceUntil = tick + WM_FLOWING_STANCE_DURATION_V36;
      st.lastTriggeredAction = 'wm_flowing_stance';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(p.x, p.y, 108, 0, 'status', '流锋架势 · X刺/C跃/Z升/Space狂');
      return skill;
    }
    if (skill.id === 'wm_overdrive') {
      const chosen = presetChoice.wmStance ?? 'default';
      st.wmStanceBranch = chosen;
      st.wmSteelArmed = chosen === 'steel_strike';
      if (chosen === 'iron_strike') {
        ctx.pushFloat(p.x, p.y, 114, 0, 'status', '斩铁式 · 剑技破防 8%');
      } else if (chosen === 'steel_strike') {
        ctx.pushFloat(p.x, p.y, 114, 0, 'status', '斩钢式 · 剑技增伤 8%');
      }
    }
    return skill;
  }

  if (jobId === 'berserker') {
    if (skill.id === 'bz_blood_sword') {
      if (ctx.weaponRules >= 36 && ctx.isPipelinePatchApplied?.('cp_blood_instant')) {
        st.bzBloodSplitCastId = -1;
        st.bzBloodMark = null;
        return skill;
      }
      if (activeTransforms.includes('CP02')) {
        st.bzBloodSplitCastId = -1;
        st.bzBloodMark = null;
        return {
          ...skill,
          timeline: { ...skill.timeline, totalTicks: Math.max(20, skill.timeline.totalTicks - 14) },
        };
      }
      st.bzBloodSplitCastId = castId;
      st.bzBloodMark = null;
      const hits = skill.timeline.hits.map((h) => ({
        ...h,
        percentValue: Math.max(1, Math.round(h.percentValue * BZ_BLOOD_INITIAL_RATIO)),
        fixedValue: Math.round(h.fixedValue * BZ_BLOOD_INITIAL_RATIO),
      }));
      return { ...skill, timeline: { ...skill.timeline, hits } };
    }
    if (skill.id === 'bz_outrage_break' && activeTransforms.includes('OV02')) {
      st.ov02DetachedCastId = castId;
      const absorbed = ctx.getAbsorbedExtraHitRatio?.('bz_outrage_break') ?? 0;
      const totalW = skill.timeline.hits.reduce((sum, h) => sum + h.percentValue + h.fixedValue, 0);
      const hit0 = skill.timeline.hits[0];
      const keptW = Math.max(1, (hit0?.percentValue ?? 0) + (hit0?.fixedValue ?? 0));
      const targetTotal = totalW * (1 + absorbed);
      st.detachedPulseRatio = Math.max(0.15, (targetTotal - keptW) / (5 * keptW));
      return {
        ...skill,
        timeline: {
          ...skill.timeline,
          totalTicks: Math.min(skill.timeline.totalTicks, 24),
          hits: skill.timeline.hits.slice(0, 1),
        },
      };
    }
    return skill;
  }

  // --- B3-07: Asura Seal Allocation (Down+W retains up to 2 seals) + CP03 ---
  if (jobId === 'asura') {
    if (skill.id === 'asura_w' && st.prevInput.down) {
      const currentSeals = ctx.getAsuraSeals?.() ?? 0;
      if (currentSeals > 0) {
        st.asuraRetainSealsOnW = true;
        const keep = Math.min(2, currentSeals);
        const spent = Math.max(0, currentSeals - keep);
        st.lastTriggeredAction = 'asura_seal_retain_w';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 112, 0, 'status', `印数分配 · 保留 ${keep} 印 / 投入 ${spent} 印`);
      }
    } else if (skill.id === 'asura_e' && activeTransforms.includes('CP03')) {
      st.cp03DetachedCastId = castId;
      // CP03 budget conservation: split initial hit + 6 leave-behind pulses strictly to 1.0x of (original skill + absorbed extraHitRatio)!
      const absorbed = ctx.getAbsorbedExtraHitRatio?.('asura_e') ?? 0;
      const totalW = skill.timeline.hits.reduce((sum, h) => sum + h.percentValue + h.fixedValue, 0);
      const hit0 = skill.timeline.hits[0];
      const keptW = Math.max(1, (hit0?.percentValue ?? 0) + (hit0?.fixedValue ?? 0));
      if (skill.timeline.hits.length <= 1 || keptW / Math.max(1, totalW) > 0.45) {
        const initScale = 0.34;
        st.detachedPulseRatio = Math.max(0.12, (1 + absorbed - initScale) / (6 * initScale));
        return {
          ...skill,
          timeline: {
            ...skill.timeline,
            totalTicks: Math.min(skill.timeline.totalTicks, 22),
            hits: skill.timeline.hits.slice(0, 1).map((h) => ({
              ...h,
              percentValue: h.percentValue > 0 ? Math.max(1, Math.round(h.percentValue * initScale)) : 0,
              fixedValue: h.fixedValue > 0 ? Math.round(h.fixedValue * initScale) : 0,
            })),
          },
        };
      }
      st.detachedPulseRatio = Math.max(0.15, (totalW * (1 + absorbed) - keptW) / (6 * keptW));
      return {
        ...skill,
        timeline: {
          ...skill.timeline,
          totalTicks: Math.min(skill.timeline.totalTicks, 22),
          hits: skill.timeline.hits.slice(0, 1),
        },
      };
    } else if (skill.id === 'asura_h' && st.asuraFrustrationArmed) {
      // Instant front-loaded charge: shorten startup by 4 ticks!
      const hits = skill.timeline.hits.map((h) => ({
        ...h,
        activeTicks: [Math.max(1, h.activeTicks[0] - 4), Math.max(3, h.activeTicks[1] - 4)] as [number, number],
      }));
      return { ...skill, timeline: { ...skill.timeline, hits, totalTicks: Math.max(16, skill.timeline.totalTicks - 6) } };
    }
    return skill;
  }

  // --- B3-07: Soul Bender Four-Circle window on G + Keiga Dash on H ---
  if (jobId === 'soul_bender') {
    if (skill.id === 'soul_bender_g') {
      st.sbFourCircleWindowUntil = tick + SB_FOUR_CIRCLE_WINDOW;
      ctx.pushFloat(p.x, p.y, 114, 0, 'status', '四阵诏令 · X红/Z绿/A紫/D冰');
    } else if (skill.id === 'soul_bender_h') {
      const hasKeiga = p.buffs.some((b) => b.id === 'buff_soul_bender' && b.remainingTicks > 0);
      const isDashing = Math.abs(p.vx) > 210 || st.prevInput.left || st.prevInput.right;
      if (hasKeiga && isDashing) {
        p.invulnTicks = Math.max(p.invulnTicks, SB_KEIGA_INVULN_TICKS);
        st.sbKeigaDashUntil = tick + SB_KEIGA_INVULN_TICKS;
        st.lastTriggeredAction = 'sb_keiga_dash';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', '暮衣穿行 · 6刻穿身无敌');
      }
    }
  }

  return skill;
}

/** Compute Slayer damage & defense modifiers before calculateDamage. */
export function collectSlayerDamageMods(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  hitIndex: number,
  target: ProfessionTarget,
  castId: number,
  mods: ProfessionDamageMods,
): void {
  const { jobId, tick } = ctx;

  if (jobId === 'weapon_master') {
    if (
      // V36 Flowing Frenzy already grants the persistent crit buff.
      // The one-use bonus belongs to the original stance and old tapes.
      !ctx.resolvedProfessionInput &&
      skill.id === 'wm_sst' &&
      st.wmFrenzyUntil >= tick &&
      st.wmFrenzyConsumedCastId !== castId &&
      hitIndex === skill.timeline.hits.length - 1
    ) {
      mods.extraSkillAtkMults.push(WM_FRENZY_FINAL_HIT_BONUS_RATIO);
      mods.consumedTag = 'wm_flowing_frenzy';
      st.wmFrenzyConsumedCastId = castId;
      st.wmFrenzyUntil = 0;
    }

    const ironExp = st.wmIronMarkByUid[target.uid] ?? 0;
    if (ironExp >= tick) {
      mods.extraPctDefPen = Math.max(mods.extraPctDefPen, WM_IRON_STRIKE_DEF_SHRED_PCT);
    }

    const isSwordSkill = skill.slotKey !== 'X' && skill.id !== 'wm_overdrive' && skill.timeline.hits.length > 0;
    if (ctx.weaponRules >= 36) {
      // V36 (WS-0 #5): Sustained single-source Steel Strike (+8%) while buff_overdrive is active.
      // Never cleared on first hit; WS-4 1st Awakening passive must reference this same single source.
      const hasOverdrive = ctx.player.buffs.some(
        (b) => b.id === 'buff_overdrive' && b.remainingTicks > 0,
      );
      if (
        st.wmStanceBranch === 'steel_strike' &&
        ctx.presetChoice.wmStance !== 'iron_strike' &&
        hasOverdrive &&
        isSwordSkill
      ) {
        mods.extraSkillAtkMults.push(WM_STEEL_STRIKE_BONUS_RATIO);
        mods.consumedTag = 'wm_steel_strike';
        st.lastTriggeredAction = 'wm_steel_strike';
        st.lastTriggeredTick = tick;
      }
    } else if (st.wmStanceBranch === 'steel_strike' && st.wmSteelArmed && isSwordSkill) {
      mods.extraSkillAtkMults.push(WM_STEEL_STRIKE_BONUS_RATIO);
      mods.consumedTag = 'wm_steel_strike';
      st.lastTriggeredAction = 'wm_steel_strike';
      st.lastTriggeredTick = tick;
      st.wmSteelArmed = false;
    }
    return;
  }

  if (jobId === 'asura' && skill.id === 'asura_h' && st.asuraFrustrationArmed) {
    mods.extraSkillAtkMults.push(ASURA_FRUSTRATION_BONUS_RATIO);
    mods.consumedTag = 'asura_frustration';
    st.asuraFrustrationArmed = false;
  }
}

/** Record Slayer post-hit triggers (strictly on confirmed direct hits!). */
export function onSlayerHitConfirmed(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  hitIndex: number,
  target: ProfessionTarget,
  mainDamage: number,
  castId: number,
): void {
  const { jobId, player: p, tick } = ctx;

  if (jobId === 'weapon_master') {
    if (mainDamage > 0) st.wmLastSwordDamage = mainDamage;
    const facingTarget = (target.x - p.x) * p.facing >= -target.def.hurtboxHalfW;
    if (skill.id === 'wm_sst' && facingTarget) {
      st.wmFlowEntryFrom = tick + 1;
      st.wmFlowEntryUntil = tick + WM_FLOWING_ENTRY_WINDOW;
    }
    const isSwordSkill = skill.slotKey !== 'X' && skill.id !== 'wm_overdrive';
    if (st.wmStanceBranch === 'iron_strike' && isSwordSkill && p.buffs.some((b) => b.id === 'buff_overdrive' && b.remainingTicks > 0)) {
      st.wmIronMarkByUid[target.uid] = tick + WM_IRON_STRIKE_DURATION;
    }

    // CP01: voycp_weapon_master_W -> wm_illusion_sword_dance releases player after 3rd hit (idx === 2)!
    if (
      skill.id === 'wm_illusion_sword_dance' &&
      hitIndex === 2 &&
      st.cp01DetachedCastId !== castId &&
      ctx.activeTransformsForSkill('wm_illusion_sword_dance').includes('CP01')
    ) {
      st.cp01DetachedCastId = castId;
      const baseHit = skill.timeline.hits[2]!;
      const baseActive = baseHit.activeTicks[0];
      const baseScale = Math.max(1, baseHit.percentValue + baseHit.fixedValue);
      const absorbed = ctx.getAbsorbedExtraHitRatio?.('wm_illusion_sword_dance') ?? 0;
      const totalW = skill.timeline.hits.reduce((sum, h) => sum + h.percentValue + h.fixedValue, 0);
      const first3W = skill.timeline.hits.slice(0, 3).reduce((sum, h) => sum + h.percentValue + h.fixedValue, 0);
      const restW = Math.max(1, totalW - first3W);
      const budgetFactor = Math.max(1, (totalW * (1 + absorbed) - first3W) / restW);
      const lockedX = clamp(p.x + p.facing * 72, WALKABLE_X_MIN, ctx.walkXMax ?? WALKABLE_X_MAX);
      const lockedY = p.y;
      for (let remIdx = 3; remIdx < skill.timeline.hits.length; remIdx++) {
        const rh = skill.timeline.hits[remIdx]!;
        const delay = Math.max(1, rh.activeTicks[0] - baseActive);
        const ratio = ((rh.percentValue + rh.fixedValue) / baseScale) * budgetFactor;
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick + delay,
          castId,
          sourceSkillId: 'wm_illusion_sword_dance',
          segmentIndex: remIdx,
          label: remIdx === skill.timeline.hits.length - 1 ? '剑影·终结斩' : '剑气离身',
          targetUid: null,
          x: lockedX,
          y: lockedY,
          z: 0,
          radiusPx: 195,
          damage: Math.max(1, Math.round(mainDamage * ratio)),
          poiseDamage: rh.basePoiseDamage,
          element: null,
          countsAsDirectHit: true,
          facing: p.facing,
          tag: 'CP01',
        });
      }
      p.activeSkill = null;
      p.state = 'idle';
      p.skillTick = 0;
      p.hasHitCurrentAction = false;
      ctx.pushFloat(lockedX, lockedY, 118, 0, 'poise_break', 'CP01 · 剑气离身!');
    }

    // OV01: ov9_seven_wounds -> wm_draw_sword far return crescent slash (single echo even with cp_draw_phantom!)
    if (
      skill.id === 'wm_draw_sword' &&
      hitIndex === 0 &&
      st.ov01EchoCastId !== castId &&
      ctx.activeTransformsForSkill('wm_draw_sword').includes('OV01')
    ) {
      st.ov01EchoCastId = castId;
      const scale=ctx.castAreaScale??1;
      const farX = clamp(p.x + p.facing * 175*scale, WALKABLE_X_MIN + 20, (ctx.walkXMax ?? WALKABLE_X_MAX) - 20);
      st.pendingStrikes.push({
        id: st.nextStrikeId++,
        executeTick: tick + 8,
        castId,
        sourceSkillId: 'wm_draw_sword',
        segmentIndex: 1,
        label: caption("OV01 · 七弦剑气回斩"),
        targetUid: null,
        x: farX,
        y: p.y,
        z: 0,
        radiusPx: 170*scale,
        damage: Math.max(1, Math.round(mainDamage * 0.45)),
        poiseDamage: 16,
        element: null,
        countsAsDirectHit: true,
        facing: p.facing,
        tag: 'OV01',
      });
    }
    return;
  }

  if (jobId === 'berserker') {
    if (
      skill.id === 'bz_basic_frenzy' &&
      p.hp > 0 &&
      p.hp <= Math.floor(p.maxHp * BZ_DIEHARD_HP_RATIO) &&
      p.buffs.some((b) => b.id === 'buff_derange' && b.remainingTicks > 0)
    ) {
      st.bzDiehardWindowUntil = tick + BZ_DIEHARD_WINDOW_TICKS;
    }

    if (
      skill.id === 'bz_blood_sword' &&
      st.bzBloodSplitCastId === castId &&
      !st.bzBloodMark &&
      target.hp > 0
    ) {
      const rem40Damage = Math.max(1, Math.round(mainDamage * ((1 - BZ_BLOOD_INITIAL_RATIO) / BZ_BLOOD_INITIAL_RATIO)));
      st.bzBloodMark = {
        targetUid: target.uid,
        minDetonateTick: tick + 1,
        explodeAtTick: tick + BZ_BLOOD_DETONATE_TICKS,
        damage: rem40Damage,
        poiseDamage: 18,
        x: target.x,
        y: target.y,
        castId,
        facing: p.facing,
      };
      ctx.pushFloat(target.x, target.y, 112, 0, 'status', '血刃标记 · 30刻内按H引爆');
    }

    // OV02: ov9_dark_blood -> bz_outrage_break leaves persistent blood eruption zone at impact spot!
    if (skill.id === 'bz_outrage_break' && st.ov02DetachedCastId === castId) {
      st.ov02DetachedCastId = -1;
      st.fieldZones.push({
        id: st.nextZoneId++,
        kind: 'ov_dark_blood',
        label: 'OV02 · 厄运血柱喷发',
        sourceSkillId: 'bz_outrage_break',
        x: target.x,
        y: target.y,
        radiusPx: 155*(ctx.castAreaScale??1),
        expiresAtTick: tick + 90,
        pulsePeriodTicks: 18,
        nextPulseTick: tick + 18,
        damagePerPulse: Math.max(1, Math.round(mainDamage * (st.detachedPulseRatio > 0 ? st.detachedPulseRatio : 0.28))),
        poisePerPulse: 8,
        element: null,
      });
    }
    return;
  }

  // CP03: voycp_asura_E -> asura_e leave-behind spinning formation (V34 delegates asura_e field to SkillPrimitiveRuntime)
  if (ctx.weaponRules < 34 && jobId === 'asura' && skill.id === 'asura_e' && st.cp03DetachedCastId === castId) {
    st.cp03DetachedCastId = -1;
    st.fieldZones.push({
      id: st.nextZoneId++,
      kind: 'cp_asura_e',
      label: caption("CP03 · 脱手镇海法阵"),
      sourceSkillId: 'asura_e',
      x: target.x,
      y: target.y,
      radiusPx: 170*(ctx.castAreaScale??1),
      expiresAtTick: tick + 96,
      pulsePeriodTicks: 16,
      nextPulseTick: tick + 16,
      damagePerPulse: Math.max(1, Math.round(mainDamage * (st.detachedPulseRatio > 0 ? st.detachedPulseRatio : 0.31))),
      poisePerPulse: 10,
      element: 'light',
    });
    return;
  }

  if (jobId === 'soul_bender' && mainDamage > 0) {
    st.wmLastSwordDamage = mainDamage;
  }
}

/** Tick Slayer timers (Blood Sword auto-detonate, iron mark pruning). */
export function tickSlayerState(st: ProfessionRuntimeState, ctx: ProfessionEngineCallbacks): void {
  const { tick, enemies } = ctx;
  if (st.bzBloodMark) {
    const tgt = enemies.find((e) => e.uid === st.bzBloodMark!.targetUid);
    if (tgt && tgt.hp > 0) {
      st.bzBloodMark.x = tgt.x;
      st.bzBloodMark.y = tgt.y;
    }
    if (tick >= st.bzBloodMark.explodeAtTick) {
      const mark = st.bzBloodMark;
      st.bzBloodMark = null;
      if (tgt && isProfessionTargetAttackable(tgt)) {
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick,
          castId: mark.castId,
          sourceSkillId: 'bz_blood_sword',
          segmentIndex: 1,
          label: '血剑·自动引爆',
          targetUid: mark.targetUid,
          x: mark.x,
          y: mark.y,
          z: 0,
          radiusPx: 140,
          damage: mark.damage,
          poiseDamage: mark.poiseDamage,
          element: null,
          countsAsDirectHit: true,
          facing: mark.facing,
          tag: 'B3-03:auto_detonate',
        });
      }
    }
  }
  for (const uidStr of Object.keys(st.wmIronMarkByUid)) {
    const uid = Number(uidStr);
    if ((st.wmIronMarkByUid[uid] ?? 0) < tick) delete st.wmIronMarkByUid[uid];
  }
}
