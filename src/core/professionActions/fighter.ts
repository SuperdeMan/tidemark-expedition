import { caption } from '@core/displayNames';
import { clamp, WALKABLE_X_MAX, WALKABLE_X_MIN, WALKABLE_Y_MAX, WALKABLE_Y_MIN } from '../physics';
import type { RawInputState, SkillDefinition } from '../types';
import type { ProfessionRuntimeState } from './state';
import type {
  ProfessionDamageMods,
  ProfessionEdgeSnapshot,
  ProfessionEngineCallbacks,
  ProfessionTarget,
} from './types';
import {
  effectiveBehaviorJobId,
  effectiveBehaviorSkillId,
  isProfessionTargetAttackable,
  professionActionPressed,
} from './types';

export const STRIKER_STEP_TICKS_PER_STACK = 12;
export const STRIKER_STEP_MAX_STACKS = 3;
export const STRIKER_STEP_BONUS_PER_STACK = 0.10;
export const STRIKER_LIGHTNING_MAX_KICKS = 12;

export const NEN_MAX_BEADS = 3;
export const NEN_BARRIER_BOOST_RATIO = 0.30;

export const BRAWLER_STATUS_BONUS_PER_TYPE = 0.20;
export const BRAWLER_MAX_STATUS_TYPES = 5;
export const BRAWLER_VENOM_DETONATE_MULT = 1.15;

export const GRAPPLER_SLIDE_TICKS = 6;
export const GRAPPLER_SLIDE_SPEED_PX = 14;

/** Handle all 4 Fighter T0 classes (Striker, Nen Master, Brawler, Grappler) input interceptions. */
export function tryInterceptFighterInput(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  input: RawInputState,
  edges: ProfessionEdgeSnapshot,
): boolean {
  const { player: p, tick } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);

  // --- B3-08: Striker Lightning Dance steering ---
  if (jobId === 'striker' && st.strikerLightningDance) {
    if (input.left && !input.right) st.strikerLightningDance.steerDir = -1;
    else if (input.right && !input.left) st.strikerLightningDance.steerDir = 1;
    return false;
  }

  // --- B3-08: Nen Master Bead Release (念珠外放: Tiger form X final hit -> fresh A fires remaining beads!) ---
  if (jobId === 'nen_master') {
    if (
      professionActionPressed(ctx,edges,'A') &&
      st.nenBeads > 0 &&
      st.nenBeadReleaseWindowUntil >= tick &&
      p.buffs.some((b) => b.id === 'form:tiger' && b.remainingTicks > 0) &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      const count = st.nenBeads;
      st.nenBeads = 0;
      st.nenBeadReleaseWindowUntil = 0;
      st.lastTriggeredAction = 'nen_bead_release';
      st.lastTriggeredTick = tick;
      const perBeadDmg = Math.max(1, Math.round(st.nenLastHitDamage * 0.65));
      for (let i = 0; i < count; i++) {
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick + 2 + i * 4,
          castId: ++st.castCounter,
          sourceSkillId: 'nen_bead_release',
          segmentIndex: i,
          label: `念珠外放 (${i + 1}/${count})`,
          targetUid: null,
          x: clamp(p.x + p.facing * (76 + i * 24), WALKABLE_X_MIN, ctx.walkXMax ?? WALKABLE_X_MAX),
          y: p.y,
          z: 0,
          radiusPx: 155,
          damage: perBeadDmg,
          poiseDamage: 8,
          element: 'light',
          countsAsDirectHit: false,
          facing: p.facing,
          tag: 'B3-08:nen_bead_release',
        });
      }
      ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', `念珠外放 ×${count}!`);
      return true;
    }
  }

  // --- B3-08: Brawler Venom Detonation (引爆残毒: E hit -> fresh E detonates remaining poison stacks ×1.15!) ---
  if (jobId === 'brawler') {
    if (
      professionActionPressed(ctx,edges,'E') &&
      st.brawlerVenomWindowUntil >= tick &&
      st.brawlerVenomTargetUid !== null &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      const target = ctx.enemies.find((e) => e.uid === st.brawlerVenomTargetUid);
      st.brawlerVenomWindowUntil = 0;
      st.brawlerVenomTargetUid = null;
      if (target && isProfessionTargetAttackable(target)) {
        const poisonStacks = target.statuses.filter((s) => s.type === 'poison' && s.remainingTicks > 0);
        if (poisonStacks.length > 0) {
          let remTotal = 0;
          for (const ps of poisonStacks) {
            const remPulses = Math.max(1, Math.ceil(ps.remainingTicks / 30));
            remTotal += ps.damagePerTick * remPulses;
          }
          // Remove consumed poison instances cleanly so they NEVER double-tick!
          for (let i = target.statuses.length - 1; i >= 0; i--) {
            if (target.statuses[i]!.type === 'poison') target.statuses.splice(i, 1);
          }
          const burstDmg = Math.max(1, Math.floor(remTotal * BRAWLER_VENOM_DETONATE_MULT));
          st.lastTriggeredAction = 'brawler_venom_detonate';
          st.lastTriggeredTick = tick;
          st.pendingStrikes.push({
            id: st.nextStrikeId++,
            executeTick: tick,
            castId: ++st.castCounter,
            sourceSkillId: 'brawler_e',
            segmentIndex: 1,
            label: `引爆残毒 (${poisonStacks.length}层)`,
            targetUid: target.uid,
            x: target.x,
            y: target.y,
            z: 0,
            radiusPx: 110,
            damage: burstDmg,
            poiseDamage: 14,
            element: null,
            countsAsDirectHit: false,
            facing: p.facing,
            tag: 'B3-08:venom_detonate',
          });
          ctx.pushFloat(target.x, target.y, 114, 0, 'poise_break', '引爆残毒!');
          return true;
        }
      }
    }
  }

  return false;
}

export function transformFighterSkillOnCast(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  castId: number,
): SkillDefinition {
  const { player: p, tick } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);
  const bSkillId = effectiveBehaviorSkillId(ctx, skill);
  const activeTransforms = ctx.activeTransformsForSkill(skill.id);

  // --- Nen Master (and T3 sun_palm): A builds bead (max 3) when G active; Down+S consumes 1 bead to boost Nen Guard ---
  if (jobId === 'nen_master') {
    const hasNenBuff = p.buffs.some(
      (b) => (b.id === 'buff_nen_master' || b.id === 'voy_sun_palm_G') && b.remainingTicks > 0,
    );
    if ((bSkillId === 'nen_master_a' || skill.id === 'voy_sun_palm_A') && hasNenBuff) {
      if (st.nenBeads < NEN_MAX_BEADS) {
        st.nenBeads += 1;
        st.lastTriggeredAction = 'nen_gain_bead';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 110, 0, 'status', `环绕念珠 (${st.nenBeads}/${NEN_MAX_BEADS})`);
      }
    } else if ((bSkillId === 'nen_master_s' || bSkillId === 'sp_energy_shield') && st.prevInput.down && st.nenBeads > 0) {
      st.nenBeads -= 1;
      st.lastTriggeredAction = 'nen_guard_boost';
      st.lastTriggeredTick = tick;
      // Applied after technique.begin creates barrier via pending flag or immediate boost
      st.nenBeadReleaseWindowUntil = -1; // Marker consumed on next tick to boost freshly created barrier
      ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', `耗珠强化护身气罩 (+30%耐久 · 余${st.nenBeads}珠)`);
    }
    return skill;
  }

  // --- Brawler CP04: voycp_brawler_W -> leave-behind Junk Spin device (conserving total skill + absorbed talisman budget!) ---
  if (jobId === 'brawler' && skill.id === 'brawler_w' && activeTransforms.includes('CP04')) {
    st.cp04DetachedCastId = castId;
    const absorbed = ctx.getAbsorbedExtraHitRatio?.('brawler_w') ?? 0;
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
          totalTicks: Math.min(skill.timeline.totalTicks, 20),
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
        totalTicks: Math.min(skill.timeline.totalTicks, 20),
        hits: skill.timeline.hits.slice(0, 1),
      },
    };
  }

  // --- Grappler (and T3 rope_tide): Sliding Grab (G active + Forward+A -> 6-tick body slide, warp-grab radius stays 110px!) ---
  if (jobId === 'grappler' && (bSkillId === 'grappler_a' || bSkillId === 'rt_suplex_slam')) {
    const hasUnstoppable = p.buffs.some(
      (b) => (b.id === 'buff_grappler' || b.id === 'voy_rope_tide_G') && b.remainingTicks > 0,
    );
    const holdingForward = p.facing === 1 ? st.prevInput.right && !st.prevInput.left : st.prevInput.left && !st.prevInput.right;
    if (hasUnstoppable && holdingForward) {
      st.grapplerSlideTicks = GRAPPLER_SLIDE_TICKS;
      st.lastTriggeredAction = 'grappler_sliding_grab';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(p.x, p.y, 112, 0, 'status', '滑行抓取!');
    }
  }

  return skill;
}

export function collectFighterDamageMods(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  hitIndex: number,
  target: ProfessionTarget,
  _castId: number,
  mods: ProfessionDamageMods,
): void {
  const jobId = effectiveBehaviorJobId(ctx);
  const bSkillId = effectiveBehaviorSkillId(ctx, skill);

  // --- Striker Martial God Step: next A/H contact consumes stacks (+10% per stack up to +30%) ---
  if (jobId === 'striker' && (skill.slotKey === 'A' || skill.slotKey === 'H') && st.strikerStepStacks > 0) {
    mods.extraSkillAtkMults.push(st.strikerStepStacks * STRIKER_STEP_BONUS_PER_STACK);
    mods.consumedTag = `striker_step_${st.strikerStepStacks}`;
    st.lastTriggeredAction = 'striker_martial_step_consume';
    st.lastTriggeredTick = ctx.tick;
    st.strikerStepStacks = 0;
    st.strikerStepDashTicks = 0;
  }

  // --- Brawler (and T3 lime_fang): Ground Tackle / Dirty Barrel +20% per distinct active status type on target (max 5; bleed stacks = 1 type!) ---
  if (jobId === 'brawler' && (bSkillId === 'brawler_h' || bSkillId === 'lf_dirty_barrel') && hitIndex === 0) {
    const distinctTypes = new Set<string>();
    for (const s of target.statuses) {
      if (s.remainingTicks > 0) distinctTypes.add(s.type);
    }
    const capped = Math.min(BRAWLER_MAX_STATUS_TYPES, distinctTypes.size);
    if (capped > 0) {
      mods.extraSkillAtkMults.push(capped * BRAWLER_STATUS_BONUS_PER_TYPE);
      mods.consumedTag = `brawler_status_types_${capped}`;
      st.lastTriggeredAction = `brawler_ground_tackle_${capped}`;
      st.lastTriggeredTick = ctx.tick;
    }
  }
}

export function onFighterHitConfirmed(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  hitIndex: number,
  target: ProfessionTarget,
  mainDamage: number,
  castId: number,
): void {
  const { player: p, tick } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);
  const bSkillId = effectiveBehaviorSkillId(ctx, skill);

  // --- Striker Lightning Dance (W): first hit starts up to 11 extra kicks (total 12), preferring distinct targets! ---
  if (jobId === 'striker' && skill.id === 'st_lightning_dance' && hitIndex === 0 && !st.strikerLightningDance) {
    const kickDamage = Math.max(1, Math.round(mainDamage * 0.22));
    st.strikerLightningDance = {
      remainingKicks: STRIKER_LIGHTNING_MAX_KICKS - 1,
      nextKickTick: tick + 3,
      steerDir: p.facing,
      visitedUids: [target.uid],
      originX: p.x,
      originY: p.y,
      baseKickDamage: kickDamage,
      castId,
      facing: p.facing,
    };
    st.lastTriggeredAction = 'striker_lightning_dance_start';
    st.lastTriggeredTick = tick;
  }

  // --- Nen Master Bead Release window: Tiger form X final hit opens 8-tick window for fresh A ---
  if (jobId === 'nen_master') {
    if (mainDamage > 0) st.nenLastHitDamage = mainDamage;
    if (
      skill.id === 'nen_master_x' &&
      hitIndex === skill.timeline.hits.length - 1 &&
      p.buffs.some((b) => b.id === 'form:tiger' && b.remainingTicks > 0) &&
      st.nenBeads > 0
    ) {
      st.nenBeadReleaseWindowUntil = tick + 8;
    }
  }

  // --- Brawler (and T3 lime_fang): Venom Detonation window (E hit) + CP04 Junk Spin device ---
  if (jobId === 'brawler') {
    if ((bSkillId === 'brawler_e' || skill.id === 'voy_lime_fang_E') && target.hp > 0 && target.statuses.some((s) => s.type === 'poison' && s.remainingTicks > 0)) {
      st.brawlerVenomWindowUntil = tick + 8;
      st.brawlerVenomTargetUid = target.uid;
    }
    if (skill.id === 'brawler_w' && st.cp04DetachedCastId === castId) {
      st.cp04DetachedCastId = -1;
      st.fieldZones.push({
        id: st.nextZoneId++,
        kind: 'cp_brawler_w',
        label: caption("CP04 · 巷战风暴装置"),
        sourceSkillId: 'brawler_w',
        x: p.x + p.facing * 56,
        y: p.y,
        radiusPx: 165,
        expiresAtTick: tick + 90,
        pulsePeriodTicks: 15,
        nextPulseTick: tick + 15,
        damagePerPulse: Math.max(1, Math.round(mainDamage * (st.detachedPulseRatio > 0 ? st.detachedPulseRatio : 0.45))),
        poisePerPulse: 8,
        element: null,
        statusType: 'stun',
        statusChance: 0.35,
        statusDurationTicks: 90,
      });
    }
  }

  // --- Grappler (and T3 rope_tide) Directional Throw (S): grabbable non-anchored target + Up/Down moves throw landing + AoE shockwave! ---
  if (jobId === 'grappler' && (bSkillId === 'grappler_s' || bSkillId === 'rt_spiral_drop') && hitIndex === 0) {
    const isGrabbable =
      !target.def.anchored &&
      target.def.tier === 'normal' &&
      target.invulnTicks <= 0 &&
      target.state !== 'quick_rebound';
    if (isGrabbable) {
      const dirY = st.prevInput.up && !st.prevInput.down ? -1 : st.prevInput.down && !st.prevInput.up ? 1 : 0;
      const landX = clamp(p.x + p.facing * 92, WALKABLE_X_MIN + 20, (ctx.walkXMax ?? WALKABLE_X_MAX) - 20);
      const landY = clamp(p.y + dirY * 54, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
      target.x = landX;
      target.y = landY;
      st.lastTriggeredAction = dirY !== 0 ? 'grappler_directional_throw' : 'grappler_throw_slam';
      st.lastTriggeredTick = tick;
      st.pendingStrikes.push({
        id: st.nextStrikeId++,
        executeTick: tick + 2,
        castId,
        sourceSkillId: 'grappler_s',
        segmentIndex: 1,
        label: dirY !== 0 ? '定向投掷冲击波' : '投掷震波',
        targetUid: null,
        x: landX,
        y: landY,
        z: 0,
        radiusPx: 125,
        damage: Math.max(1, Math.round(mainDamage * 0.40)),
        poiseDamage: 14,
        element: null,
        countsAsDirectHit: false,
        facing: p.facing,
        tag: 'B3-08:directional_throw',
      });
      if (dirY !== 0) {
        ctx.pushFloat(landX, landY, 110, 0, 'poise_break', dirY < 0 ? '定向投掷 · 上落点!' : '定向投掷 · 下落点!');
      }
    }
  }
}

export function tickFighterState(st: ProfessionRuntimeState, ctx: ProfessionEngineCallbacks): void {
  const { player: p, tick, enemies } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);

  // --- Striker: Martial God Step dash tracking (real X movement required -> wall-grinding blocked!) + Lightning Dance ---
  if (jobId === 'striker') {
    const movedDx = p.x - st.strikerLastX;
    st.strikerLastX = p.x;
    const isDashingForward =
      p.state === 'dash' ||
      (p.state !== 'skill' && Math.abs(movedDx) >= 3.2 && Math.sign(movedDx) === p.facing);
    if (isDashingForward) {
      const dir = Math.sign(movedDx) as -1 | 0 | 1;
      if (dir !== 0 && dir === st.strikerLastDashDir) {
        st.strikerStepDashTicks += 1;
        if (st.strikerStepDashTicks >= STRIKER_STEP_TICKS_PER_STACK && st.strikerStepStacks < STRIKER_STEP_MAX_STACKS) {
          st.strikerStepDashTicks = 0;
          st.strikerStepStacks += 1;
          st.lastTriggeredAction = `striker_step_stack_${st.strikerStepStacks}`;
          st.lastTriggeredTick = tick;
          ctx.pushFloat(p.x, p.y, 110, 0, 'status', `踏风步 (${st.strikerStepStacks}/${STRIKER_STEP_MAX_STACKS})`);
        }
      } else {
        st.strikerLastDashDir = dir;
        st.strikerStepDashTicks = 1;
      }
    } else if (p.state !== 'skill') {
      st.strikerStepDashTicks = 0;
      st.strikerLastDashDir = 0;
    }

    // Lightning Dance multi-kick stepping
    const ld = st.strikerLightningDance;
    if (ld && tick >= ld.nextKickTick) {
      const valid = enemies.filter((e) => isProfessionTargetAttackable(e));
      if (valid.length === 0 || ld.remainingKicks <= 0) {
        p.x = clamp(ld.originX, WALKABLE_X_MIN + 16, (ctx.walkXMax ?? WALKABLE_X_MAX) - 16);
        p.y = clamp(ld.originY, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
        st.strikerLightningDance = null;
      } else {
        // Prefer unvisited targets along steerDir, then any unvisited, then distinct from last visited
        const unvisited = valid.filter((e) => !ld.visitedUids.includes(e.uid));
        const pool = unvisited.length > 0 ? unvisited : valid;
        const steered = pool.filter((e) => ld.steerDir === 0 || Math.sign(e.x - p.x) === ld.steerDir);
        const chosen = (steered.length > 0 ? steered : pool).sort((a, b) => a.uid - b.uid)[0]!;
        ld.visitedUids.push(chosen.uid);
        ld.remainingKicks -= 1;
        ld.nextKickTick = tick + 3;
        p.x = clamp(chosen.x - ld.facing * 36, WALKABLE_X_MIN + 16, (ctx.walkXMax ?? WALKABLE_X_MAX) - 16);
        p.y = clamp(chosen.y, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick,
          castId: ld.castId,
          sourceSkillId: 'st_lightning_dance',
          segmentIndex: STRIKER_LIGHTNING_MAX_KICKS - ld.remainingKicks,
          label: caption("电光步·连踢"),
          targetUid: chosen.uid,
          x: chosen.x,
          y: chosen.y,
          z: 0,
          radiusPx: 90,
          damage: ld.baseKickDamage,
          poiseDamage: 4,
          element: null,
          countsAsDirectHit: false,
          facing: ld.facing,
          tag: 'B3-08:lightning_dance',
        });
        if (ld.remainingKicks <= 0) {
          p.x = clamp(ld.originX, WALKABLE_X_MIN + 16, (ctx.walkXMax ?? WALKABLE_X_MAX) - 16);
          p.y = clamp(ld.originY, WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
          st.strikerLightningDance = null;
        }
      }
    }
    return;
  }

  // --- Nen Master: apply queued bead barrier boost once barrier exists ---
  if (jobId === 'nen_master' && st.nenBeadReleaseWindowUntil === -1) {
    st.nenBeadReleaseWindowUntil = 0;
    ctx.boostNenBarrier?.(NEN_BARRIER_BOOST_RATIO);
    return;
  }

  // --- Grappler (and T3 rope_tide): Sliding Grab 6-tick body slide (stops early if Forward released!) ---
  if (jobId === 'grappler' && st.grapplerSlideTicks > 0) {
    const activeBId = p.activeSkill ? effectiveBehaviorSkillId(ctx, p.activeSkill) : '';
    const holdingForward = p.facing === 1 ? st.prevInput.right && !st.prevInput.left : st.prevInput.left && !st.prevInput.right;
    if (!holdingForward || (activeBId !== 'grappler_a' && activeBId !== 'rt_suplex_slam')) {
      st.grapplerSlideTicks = 0;
    } else {
      st.grapplerSlideTicks -= 1;
      p.x = clamp(p.x + p.facing * GRAPPLER_SLIDE_SPEED_PX, WALKABLE_X_MIN + 16, (ctx.walkXMax ?? WALKABLE_X_MAX) - 16);
    }
  }
}
