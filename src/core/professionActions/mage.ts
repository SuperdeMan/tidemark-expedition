import { isPhysicalKeyDown } from '../input';
import { clamp, WALKABLE_X_MAX, WALKABLE_X_MIN, WALKABLE_Y_MAX, WALKABLE_Y_MIN } from '../physics';
import type { ElementType, RawInputState, SkillDefinition } from '../types';
import type { ProfessionRuntimeState } from './state';
import type {
  ProfessionDamageMods,
  ProfessionEdgeSnapshot,
  ProfessionEngineCallbacks,
  ProfessionTarget,
} from './types';
import { isProfessionTargetAttackable, professionActionPressed, resolveSkillTriggerKeyV36 } from './types';

export const EL_MOBILE_CAST_SPEED_MULT = 0.45;
export const EL_MOBILE_CAST_SKILLS = new Set(['el_lightning_strike', 'el_black_hole']);
export const BM_MAX_CHASERS = 5;
export const BM_TEANA_DURATION = 600;
export const BM_APOSTILIZE_CAP = 900;
export const BM_TEANA_DURATION_V36 = 900;
export const BM_APOSTILIZE_CAP_V36 = 1800;
export const WITCH_LOLLIPOP_MAX_STACKS = 2;
export const WITCH_GREAT_SUCCESS_BONUS = 0.20;

function findBmFormBuff(buffs: ProfessionEngineCallbacks['player']['buffs']) {
  return buffs.find(
    (b) => (b.id === 'form:battle_mage_r' || b.id === 'form:battle_mage_t') && b.remainingTicks > 0,
  );
}

function isBattleMageTransformed(st: ProfessionRuntimeState, ctx: ProfessionEngineCallbacks): boolean {
  if (ctx.weaponRules >= 36) {
    return Boolean(findBmFormBuff(ctx.player.buffs));
  }
  return st.bmTransformUntil >= ctx.tick;
}

const BM_CHASER_BY_SLOT: Record<string, 'neutral' | ElementType> = {
  X: 'neutral',
  A: 'light',
  S: 'fire',
  D: 'ice',
  F: 'dark',
};

/** Handle all 4 Mage T0 classes (Elementalist, Summoner, Battle Mage, Witch) input interceptions. */
export function tryInterceptMageInput(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  input: RawInputState,
  edges: ProfessionEdgeSnapshot,
): boolean {
  const { player: p, tick, jobId } = ctx;

  // --- B3-05: Elementalist Four-Lantern Release ---
  if (jobId === 'elementalist') {
    const lights = ctx.getElementalLights?.() ?? [];
    const elGKey = resolveSkillTriggerKeyV36(ctx, edges, 'el_elemental_burn', 'G');
    if (
      elGKey &&
      lights.length >= 4 &&
      p.state === 'skill' &&
      p.activeSkill?.id === 'el_arctic_burst' &&
      p.skillTick <= 14 &&
      st.elFourLanternCastId !== st.castCounter
    ) {
      const consumed = ctx.consumeElementalLights?.() ?? 0;
      if (consumed >= 4) {
        if (ctx.weaponRules >= 36) ctx.consumedPhysicalKeys?.add(elGKey);
        st.elFourLanternCastId = st.castCounter;
        st.lastTriggeredAction = 'el_four_lantern_release';
        st.lastTriggeredTick = tick;
        const dropDmg = Math.max(1, Math.round(st.elLastSpellDamage * 0.55));
        for (let i = 0; i < 4; i++) {
          const dropX = clamp(p.x + p.facing * (90 + i * 58), WALKABLE_X_MIN + 24, (ctx.walkXMax ?? WALKABLE_X_MAX) - 24);
          const dropY = clamp(p.y + (i % 2 === 0 ? -24 : 24), WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
          st.pendingStrikes.push({
            id: st.nextStrikeId++,
            executeTick: tick + 6 + i * 6,
            castId: st.castCounter,
            sourceSkillId: 'el_arctic_burst',
            segmentIndex: i,
            label: `四灯落冰 (${i + 1}/4)`,
            targetUid: null,
            x: dropX,
            y: dropY,
            z: 0,
            radiusPx: 112,
            damage: dropDmg,
            poiseDamage: 12,
            element: 'ice',
            countsAsDirectHit: true,
            facing: p.facing,
            tag: 'B3-05:four_lantern',
          });
        }
        ctx.pushFloat(p.x, p.y, 118, 0, 'poise_break', '四灯释放 · 极冰四连落!');
        ctx.events.push({ tick, type: 'skill_cast', skillId: 'el_four_lantern_release', x: p.x, y: p.y, z: 0, text: '四灯释放' });
        return true;
      }
    }
    return false;
  }

  // --- B3-10: Summoner Ring of Domination (F03: require summoner_g ready on press + release summons pair atomically!) & Eclipse Hive ---
  if (jobId === 'summoner') {
    const canHoldState = p.state !== 'downed' && p.state !== 'hitstun' && p.state !== 'airborne';
    if (ctx.weaponRules >= 36) {
      // V36 (WS-1 P0-1 & Batch 0 Slice B):
      // Latch the real physical key / command final button bound to `summoner_g` on tick 0 WITHOUT premature cast/deduction!
      // Mid-hold page toggles keep tracking `st.summonerRingHoldKey`; pressing legacy physical 'G' when summoner_g moved elsewhere NEVER misfires!
      // Require non-skill state (`p.state !== 'skill'`) so pressing/holding summoner_g mid-cast NEVER freezes an active skill!
      // Release at <=7t -> short-press Frenzy (`summoner_g`); release at >=8t -> atomic Ring of Domination (zero partial MP/cube/CD on failure!).
      const canHoldStateV36 = canHoldState && p.state !== 'skill';
      if (!st.summonerRingArmed) {
        const triggerKey = canHoldStateV36
          ? resolveSkillTriggerKeyV36(ctx, edges, 'summoner_g', 'G')
          : null;
        if (triggerKey) {
          const gSkill = ctx.skills.find((s) => s.id === 'summoner_g');
          if (!gSkill || (p.cooldowns[gSkill.id] ?? 0) > 0 || p.mp < gSkill.mpCostBase) {
            st.summonerRingArmed = false;
            st.summonerRingHoldTicks = 0;
            st.summonerRingHoldKey = null;
            st.summonerRingIsCommand = false;
            st.lastRejectedReason = '支配之环冷却中或主技能未就绪';
          } else {
            st.summonerRingArmed = true;
            st.summonerRingHoldTicks = 1;
            st.summonerRingHoldKey = triggerKey;
            st.summonerRingIsCommand = ctx.activeIntent?.type === 'skill_command';
            ctx.consumedPhysicalKeys?.add(triggerKey);
            return true;
          }
        }
      } else {
        if (!canHoldStateV36) {
          st.summonerRingArmed = false;
          st.summonerRingHoldTicks = 0;
          st.summonerRingHoldKey = null;
          st.summonerRingIsCommand = false;
          return false;
        }
        const heldKey = st.summonerRingHoldKey;
        const stillDown = Boolean(heldKey && isPhysicalKeyDown(input, heldKey));
        if (stillDown) {
          st.summonerRingHoldTicks += 1;
          return true; // Suppress re-casting while holding for 7t vs 8t arbitration
        }
        const heldTicks = st.summonerRingHoldTicks;
        const wasCommand = st.summonerRingIsCommand;
        st.summonerRingHoldTicks = 0;
        st.summonerRingArmed = false;
        st.summonerRingHoldKey = null;
        st.summonerRingIsCommand = false;
        if (heldTicks >= 8) {
          const ok = ctx.summonRingPair?.(['summoner_s', 'summoner_d']) ?? false;
          if (ok) {
            st.lastTriggeredAction = 'summoner_ring_domination';
            st.lastTriggeredTick = tick;
            ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '支配之环 · 双召唤共鸣!');
            return true;
          }
          st.lastRejectedReason = '支配之环需要主技能与两种召唤均满足冷却与魔力';
          return false;
        }
        // Short-press (1..7t): fire summoner_g Frenzy cleanly on release!
        const gSkill = ctx.skills.find((s) => s.id === 'summoner_g');
        if (gSkill && ctx.tryStartSkill(gSkill, wasCommand)) {
          st.lastTriggeredAction = 'summoner_frenzy_short_press';
          st.lastTriggeredTick = tick;
          return true;
        }
        return false;
      }
    } else if (input.quickSlots['G'] && canHoldState) {
      if (st.summonerRingHoldTicks === 0 && !st.summonerRingArmed) {
        if (edges.slots['G']) {
          const gSkill = ctx.skills.find((s) => s.id === 'summoner_g');
          if (!gSkill || (p.cooldowns[gSkill.id] ?? 0) > 0 || p.mp < gSkill.mpCostBase) {
            st.summonerRingArmed = false;
            st.summonerRingHoldTicks = 0;
            st.lastRejectedReason = '支配之环冷却中或主技能未就绪';
          } else {
            st.summonerRingArmed = true;
            st.summonerRingHoldTicks = 1;
          }
        }
      } else if (st.summonerRingArmed) {
        st.summonerRingHoldTicks += 1;
        if (st.summonerRingHoldTicks >= 8) {
          return true; // Suppress re-casting G while holding ring
        }
      }
    } else if (st.summonerRingArmed && st.summonerRingHoldTicks >= 8 && !input.quickSlots['G']) {
      st.summonerRingHoldTicks = 0;
      st.summonerRingArmed = false;
      const ok = ctx.summonRingPair?.(['summoner_s', 'summoner_d']) ?? false;
      if (ok) {
        st.lastTriggeredAction = 'summoner_ring_domination';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '支配之环 · 双召唤共鸣!');
        return true;
      }
      st.lastRejectedReason = '支配之环需要主技能与两种召唤均满足冷却与魔力';
      return false;
    } else {
      st.summonerRingHoldTicks = 0;
      st.summonerRingArmed = false;
    }

    // 2. Eclipse Hive: A hit -> fresh A commands active familiars to each strike the marked target once!
    const hiveKey = resolveSkillTriggerKeyV36(ctx, edges, 'summoner_a', 'A');
    if (
      hiveKey &&
      st.summonerHiveWindowUntil >= tick &&
      st.summonerHiveTargetUid !== null &&
      canHoldState
    ) {
      const famCount = ctx.hasSummonedFamiliars?.() ?? 0;
      const target = ctx.enemies.find((e) => e.uid === st.summonerHiveTargetUid);
      st.summonerHiveWindowUntil = 0;
      st.summonerHiveTargetUid = null;
      if (famCount > 0 && target && isProfessionTargetAttackable(target)) {
        if (ctx.weaponRules >= 36) ctx.consumedPhysicalKeys?.add(hiveKey);
        st.lastTriggeredAction = 'summoner_eclipse_hive';
        st.lastTriggeredTick = tick;
        const perFamDmg = Math.max(1, Math.round(st.summonerHiveBaseDamage * 0.55));
        for (let i = 0; i < Math.min(4, famCount); i++) {
          st.pendingStrikes.push({
            id: st.nextStrikeId++,
            executeTick: tick + 2 + i * 3,
            castId: ++st.castCounter,
            sourceSkillId: 'summoner_eclipse_hive',
            segmentIndex: i,
            label: `蚀月附灵 (${i + 1}/${Math.min(4, famCount)})`,
            targetUid: target.uid,
            x: target.x,
            y: target.y,
            z: 0,
            radiusPx: 110,
            damage: perFamDmg,
            poiseDamage: 8,
            element: null,
            countsAsDirectHit: false, // Never triggers recursive summons or full-set storms!
            facing: p.facing,
            tag: 'B3-10:eclipse_hive',
          });
        }
        ctx.pushFloat(target.x, target.y, 116, 0, 'poise_break', `蚀月附灵 · ${Math.min(4, famCount)}体合击!`);
        return true;
      }
    }
    return false;
  }

  // --- B3-10: Witch Acid Rain (D) / Lava Potion (F) while S is active ---
  if (jobId === 'witch' && p.state === 'skill' && p.activeSkill?.id === 'witch_s') {
    if (professionActionPressed(ctx,edges,'D') && !st.witchAcidUsedDuringS) {
      st.witchAcidUsedDuringS = true;
      st.fieldZones = st.fieldZones.filter((z) => z.kind !== 'witch_acid');
      const ax = clamp(p.x + p.facing * 105, WALKABLE_X_MIN + 24, (ctx.walkXMax ?? WALKABLE_X_MAX) - 24);
      st.fieldZones.push({
        id: st.nextZoneId++,
        kind: 'witch_acid',
        label: '酸雨云 (-10%防)',
        sourceSkillId: 'witch_d',
        x: ax,
        y: p.y,
        radiusPx: 155,
        expiresAtTick: tick + 210,
        pulsePeriodTicks: 30,
        nextPulseTick: tick + 15,
        damagePerPulse: Math.max(1, Math.round(st.elLastSpellDamage * 0.25)),
        poisePerPulse: 4,
        element: 'ice',
      });
      st.lastTriggeredAction = 'witch_acid_rain';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(ax, p.y, 114, 0, 'poise_break', '酸雨云展开 (-10%防)');
      return true;
    }
    if (professionActionPressed(ctx,edges,'F') && !st.witchLavaUsedDuringS) {
      st.witchLavaUsedDuringS = true;
      st.fieldZones = st.fieldZones.filter((z) => z.kind !== 'witch_lava');
      const lx = clamp(p.x + p.facing * 105, WALKABLE_X_MIN + 24, (ctx.walkXMax ?? WALKABLE_X_MAX) - 24);
      st.fieldZones.push({
        id: st.nextZoneId++,
        kind: 'witch_lava',
        label: '熔岩药瓶 (-22属抗)',
        sourceSkillId: 'witch_f',
        x: lx,
        y: p.y,
        radiusPx: 155,
        expiresAtTick: tick + 210,
        pulsePeriodTicks: 30,
        nextPulseTick: tick + 15,
        damagePerPulse: Math.max(1, Math.round(st.elLastSpellDamage * 0.28)),
        poisePerPulse: 4,
        element: 'fire',
      });
      st.lastTriggeredAction = 'witch_lava_potion';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(lx, p.y, 114, 0, 'poise_break', '熔岩药瓶展开 (-22属抗)');
      return true;
    }
  }

  return false;
}

export function transformMageSkillOnCast(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  castId: number,
): SkillDefinition {
  const { jobId, player: p, tick } = ctx;
  const activeTransforms = ctx.activeTransformsForSkill(skill.id);

  if (jobId === 'elementalist') {
    if (EL_MOBILE_CAST_SKILLS.has(skill.id)) {
      st.elLockedCastPoint = null;
    }
    if (skill.id === 'el_black_hole' && activeTransforms.includes('CP07')) {
      st.cp07DetachedCastId = castId;
      const absorbed = ctx.getAbsorbedExtraHitRatio?.('el_black_hole') ?? 0;
      const totalW = skill.timeline.hits.reduce((sum, h) => sum + h.percentValue + h.fixedValue, 0);
      const hit0 = skill.timeline.hits[0];
      const keptW = Math.max(1, (hit0?.percentValue ?? 0) + (hit0?.fixedValue ?? 0));
      const targetTotal = totalW * (1 + absorbed);
      st.detachedPulseRatio = Math.max(0.15, (targetTotal - keptW) / (5 * keptW));
      return {
        ...skill,
        timeline: {
          ...skill.timeline,
          totalTicks: Math.min(skill.timeline.totalTicks, 20),
          hits: skill.timeline.hits.slice(0, 1),
        },
      };
    }
    return skill;
  }

  // --- B3-10: Battle Mage Five-Color Chaser E / V36 Launch / Fusion & R -> T Transformation Link ---
  if (jobId === 'battle_mage') {
    if (skill.id === 'battle_mage_r') {
      if (ctx.weaponRules < 36) {
        st.bmTransformUntil = tick + BM_TEANA_DURATION;
      }
      st.lastTriggeredAction = 'bm_teana_transform';
      st.lastTriggeredTick = tick;
    } else if (skill.id === 'battle_mage_t' && isBattleMageTransformed(st, ctx)) {
      if (ctx.weaponRules >= 36) {
        // V36 (WS-0 #10): Single-source `form:*` clock — extend directly up to 30s (1800t) cap.
        const bmBuff = findBmFormBuff(p.buffs);
        if (bmBuff) {
          bmBuff.remainingTicks = Math.min(
            BM_APOSTILIZE_CAP_V36,
            Math.max(bmBuff.remainingTicks, BM_APOSTILIZE_CAP_V36),
          );
          bmBuff.name = '使徒化身';
        }
      } else {
        st.bmTransformUntil = Math.min(tick + BM_APOSTILIZE_CAP, st.bmTransformUntil + 450);
      }
      st.lastTriggeredAction = 'bm_transform_link_t';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(p.x, p.y, 118, 0, 'poise_break', '变身衔接 · 使徒化身延续!');
    } else if ((skill.slotKey === 'X' || skill.slotKey === 'A') && isBattleMageTransformed(st, ctx)) {
      // Upgraded reach while transformed!
      const hits = skill.timeline.hits.map((h) => ({
        ...h,
        hitbox: { ...h.hitbox, x: [h.hitbox.x[0], Math.round(h.hitbox.x[1] * 1.25)] as [number, number] },
      }));
      return { ...skill, timeline: { ...skill.timeline, hits } };
    } else if (skill.id === 'battle_mage_chaser_launch' && ctx.weaponRules >= 36) {
      const launchedColor = st.bmChaserQueue.length > 0 ? st.bmChaserQueue.shift()! : 'neutral';
      st.lastTriggeredAction = `bm_chaser_launch_${launchedColor}`;
      st.lastTriggeredTick = tick;
      const buffId = `buff_bm_chaser_${launchedColor}`;
      const existing = p.buffs.find((b) => b.id === buffId);
      const patch = {
        id: buffId,
        name: `星纹·${launchedColor}`,
        remainingTicks: 600,
        strBonus: launchedColor === 'fire' ? 120 : 0,
        intBonus: launchedColor === 'fire' ? 120 : 0,
        attackSpeedPct: launchedColor === 'light' ? 12 : 0,
        moveSpeedPct: launchedColor === 'neutral' ? 12 : 0,
        skillAttackPct: launchedColor === 'fire' ? 10 : 0,
        physCritPct: launchedColor === 'dark' ? 10 : 0,
        magCritPct: launchedColor === 'dark' ? 10 : 0,
        bleedingTargetBonusPct: 0,
      };
      if (existing) Object.assign(existing, patch);
      else p.buffs.push(patch);
      ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', `星纹弹 · ${launchedColor} (余${st.bmChaserQueue.length})`);
    } else if (skill.id === 'battle_mage_chaser_fusion' && ctx.weaponRules >= 36) {
      let consumed = 0;
      for (let i = 0; i < 2 && st.bmChaserQueue.length > 0; i++) {
        st.bmChaserQueue.shift();
        consumed += 1;
      }
      st.bmFusionConsumedCount = consumed;
      st.bmFusionCastId = castId;
      st.lastTriggeredAction = `bm_chaser_fusion_${consumed}`;
      st.lastTriggeredTick = tick;
      const existing = p.buffs.find((b) => b.id === 'buff_bm_chaser_fusion');
      const fusionBuff = {
        id: 'buff_bm_chaser_fusion',
        name: '星纹合流',
        remainingTicks: 900,
        strBonus: 180,
        intBonus: 180,
        attackSpeedPct: 0,
        moveSpeedPct: 0,
        skillAttackPct: 0,
        physCritPct: 12,
        magCritPct: 12,
        bleedingTargetBonusPct: 0,
      };
      if (existing) Object.assign(existing, fusionBuff);
      else p.buffs.push(fusionBuff);
      ctx.pushFloat(p.x, p.y, 118, 0, 'poise_break', `星纹合流 · 消耗${consumed}颗 (+180力智/+12%暴击)`);
    } else if (skill.id === 'battle_mage_e' && st.bmChaserQueue.length > 0) {
      const releasedColor = st.bmChaserQueue.shift()!;
      st.lastTriggeredAction = `bm_chaser_release_${releasedColor}`;
      st.lastTriggeredTick = tick;
      ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', `星纹释放 · ${releasedColor} (余${st.bmChaserQueue.length})`);
    }
    return skill;
  }

  if (jobId === 'summoner' && skill.id === 'summoner_spirit_sacrifice' && ctx.weaponRules >= 36) {
    st.summonerSacrificeElemShredUntil = tick + 600;
    st.lastTriggeredAction = 'summoner_spirit_sacrifice';
    st.lastTriggeredTick = tick;
    return skill;
  }

  // --- B3-10: Witch Lollipop Guarantee + CP08 Electric Rabbit detach ---
  if (jobId === 'witch') {
    if (skill.id === 'witch_g') {
      st.witchLollipopStacks = WITCH_LOLLIPOP_MAX_STACKS;
      st.lastTriggeredAction = 'witch_lollipop_ready';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(p.x, p.y, 112, 0, 'status', `棒棒糖保底 ×${st.witchLollipopStacks}`);
    } else if (skill.id === 'witch_s') {
      st.witchAcidUsedDuringS = false;
      st.witchLavaUsedDuringS = false;
    } else if (skill.id === 'witch_h' || skill.id === 'witch_q' || skill.id === 'witch_e') {
      st.witchGreatSuccessCastId = castId;
      if (st.witchLollipopStacks > 0 && (skill.id === 'witch_h' || skill.id === 'witch_q')) {
        // Guaranteed Great Success with ZERO extra RNG draw!
        st.witchLollipopStacks -= 1;
        st.witchGreatSuccessActive = true;
        st.lastTriggeredAction = `witch_lollipop_great_${skill.id}`;
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', `棒棒糖保底 · 大成功! (余${st.witchLollipopStacks})`);
      } else {
        // Single cast-level roll shared across all targets of this cast!
        st.witchGreatSuccessActive = ctx.rollChance?.(0.5) ?? false;
        if (st.witchGreatSuccessActive) {
          st.lastTriggeredAction = `witch_roll_great_${skill.id}`;
          st.lastTriggeredTick = tick;
          ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '装置大成功!');
        }
      }
      if (skill.id === 'witch_e' && activeTransforms.includes('CP08')) {
        st.cp08DetachedCastId = castId;
        const absorbed = ctx.getAbsorbedExtraHitRatio?.('witch_e') ?? 0;
        const totalW = skill.timeline.hits.reduce((sum, h) => sum + h.percentValue + h.fixedValue, 0);
        const hit0 = skill.timeline.hits[0];
        const keptW = Math.max(1, (hit0?.percentValue ?? 0) + (hit0?.fixedValue ?? 0));
        const targetTotal = totalW * (1 + absorbed);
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
        st.detachedPulseRatio = Math.max(0.15, (targetTotal - keptW) / (6 * keptW));
        return {
          ...skill,
          timeline: {
            ...skill.timeline,
            totalTicks: Math.min(skill.timeline.totalTicks, 20),
            hits: skill.timeline.hits.slice(0, 1),
          },
        };
      }
    }
  }

  return skill;
}

export function collectMageDamageMods(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  _hitIndex: number,
  _target: ProfessionTarget,
  castId: number,
  mods: ProfessionDamageMods,
): void {
  const { jobId } = ctx;

  if (jobId === 'summoner' && ctx.weaponRules >= 36 && st.summonerSacrificeElemShredUntil >= ctx.tick) {
    mods.extraElemResShred = Math.max(mods.extraElemResShred, 30);
    return;
  }

  if (jobId === 'battle_mage') {
    if (ctx.weaponRules >= 36 && skill.id === 'battle_mage_chaser_fusion' && st.bmFusionCastId === castId && st.bmFusionConsumedCount > 0) {
      mods.extraSkillAtkMults.push(st.bmFusionConsumedCount * 0.15);
    }
    if ((skill.slotKey === 'X' || skill.slotKey === 'A') && isBattleMageTransformed(st, ctx)) {
      mods.extraSkillAtkMults.push(0.15);
    }
    return;
  }

  if (jobId === 'witch' && st.witchGreatSuccessCastId === castId && st.witchGreatSuccessActive) {
    mods.extraSkillAtkMults.push(WITCH_GREAT_SUCCESS_BONUS);
  }
}

export function onMageHitConfirmed(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  hitIndex: number,
  target: ProfessionTarget,
  mainDamage: number,
  castId: number,
): void {
  const { jobId, player: p, tick } = ctx;
  if (mainDamage > 0) st.elLastSpellDamage = mainDamage;

  if (jobId === 'elementalist') {
    if (skill.id === 'el_black_hole' && st.cp07DetachedCastId === castId) {
      st.cp07DetachedCastId = -1;
      const anchorX = st.elLockedCastPoint?.x ?? target.x;
      const anchorY = st.elLockedCastPoint?.y ?? target.y;
      st.fieldZones.push({
        id: st.nextZoneId++,
        kind: 'cp_black_hole',
        label: 'CP07 · 留场黑洞',
        sourceSkillId: 'el_black_hole',
        x: anchorX,
        y: anchorY,
        radiusPx: 185,
        expiresAtTick: tick + 120,
        pulsePeriodTicks: 24,
        nextPulseTick: tick + 24,
        damagePerPulse: Math.max(1, Math.round(mainDamage * (st.detachedPulseRatio > 0 ? st.detachedPulseRatio : 0.35))),
        poisePerPulse: 8,
        element: 'dark',
        pullPxPerTick: 2.2,
      });
    }
    return;
  }

  if (jobId === 'summoner' && skill.id === 'summoner_a' && target.hp > 0) {
    st.summonerHiveWindowUntil = tick + 8;
    st.summonerHiveTargetUid = target.uid;
    st.summonerHiveBaseDamage = Math.max(1, mainDamage);
    return;
  }

  // Battle Mage: first hit of X/A/S/D/F while G buff active generates color-coded chaser!
  if (jobId === 'battle_mage' && hitIndex === 0 && p.buffs.some((b) => b.id === 'buff_battle_mage' && b.remainingTicks > 0)) {
    const color = BM_CHASER_BY_SLOT[skill.slotKey];
    if (color && st.bmChaserQueue.length < BM_MAX_CHASERS) {
      st.bmChaserQueue.push(color);
      st.lastTriggeredAction = `bm_chaser_gain_${color}`;
      st.lastTriggeredTick = tick;
    }
    return;
  }

  // Witch CP08: leave-behind Electric Rabbit (forks to 2 targets ONLY on Great Success!)
  if (jobId === 'witch' && skill.id === 'witch_e' && st.cp08DetachedCastId === castId) {
    st.cp08DetachedCastId = -1;
    const isGreat = st.witchGreatSuccessCastId === castId && st.witchGreatSuccessActive;
    st.fieldZones.push({
      id: st.nextZoneId++,
      kind: 'cp_witch_e',
      label: isGreat ? 'CP08 · 大成功分叉电鳗' : 'CP08 · 脱手电鳗',
      sourceSkillId: 'witch_e',
      x: target.x,
      y: target.y,
      radiusPx: 175,
      expiresAtTick: tick + 96,
      pulsePeriodTicks: 16,
      nextPulseTick: tick + 16,
      damagePerPulse: Math.max(1, Math.round(mainDamage * (st.detachedPulseRatio > 0 ? st.detachedPulseRatio : 0.32))),
      poisePerPulse: 6,
      element: 'light',
      maxTargetsPerPulse: isGreat ? 2 : 1,
    });
  }
}

export function tickMageState(st: ProfessionRuntimeState, ctx: ProfessionEngineCallbacks): void {
  if (ctx.weaponRules < 36 && ctx.jobId === 'battle_mage' && st.bmTransformUntil > 0 && ctx.tick > st.bmTransformUntil) {
    st.bmTransformUntil = 0;
  }
}
