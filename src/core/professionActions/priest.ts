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
  resolveSkillTriggerKeyV36,
} from './types';

export const CRUSADER_GRACE_DURATION = 240;
export const MONK_TOTEM_RADIUS_PX = 240;
export const MONK_TOTEM_DURATION = 360;
export const MONK_DUCK_WINDOW = 8;
export const MONK_DUCK_CANCEL_WINDOW = 10;
export const MONK_MAX_DUCK_CHAINS = 2;
export const EXORCIST_TORTOISE_SHRED_PCT = 25;
export const EXORCIST_TORTOISE_DURATION = 240;
export const AVENGER_MAX_GAUGE = 5;
export const AVENGER_DEMONIZE_BASE = 420;
export const AVENGER_DEMONIZE_EXTEND = 180;
export const AVENGER_DEMONIZE_CAP = 720;
export const AVENGER_DEMONIZE_BASE_V36 = 1680;
export const AVENGER_DEMONIZE_CAP_V36 = 3600;

function findAvengerFormBuff(buffs: ProfessionEngineCallbacks['player']['buffs']) {
  return buffs.find(
    (b) => (b.id === 'form:avenger_r' || b.id === 'form:sable_mask_r') && b.remainingTicks > 0,
  );
}

function isAvengerDemonized(st: ProfessionRuntimeState, ctx: ProfessionEngineCallbacks): boolean {
  if (ctx.weaponRules >= 36) {
    return Boolean(findAvengerFormBuff(ctx.player.buffs));
  }
  return st.avengerDemonizeUntil >= ctx.tick;
}

/** Handle all 4 Priest T0 classes (Crusader, Monk, Exorcist, Avenger) input interceptions. */
export function tryInterceptPriestInput(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  input: RawInputState,
  edges: ProfessionEdgeSnapshot,
): boolean {
  const { player: p, tick, skills } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);

  // --- B3-11: Crusader Divine Grace (圣佑: Protection mode + S hit -> fresh H grants timed 1-hit barrier!) ---
  if (jobId === 'crusader') {
    if (
      professionActionPressed(ctx,edges,'H') &&
      st.crusaderMode === 'protection' &&
      st.crusaderGraceWindowUntil >= tick &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      st.crusaderGraceWindowUntil = 0;
      st.crusaderGraceShieldUntil = tick + CRUSADER_GRACE_DURATION;
      st.crusaderGraceCharges = 1;
      st.lastTriggeredAction = 'crusader_divine_grace';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(p.x, p.y, 118, 0, 'poise_break', '圣佑护盾 · 格挡下一次直击!');
      ctx.events.push({ tick, type: 'skill_cast', skillId: 'crusader_divine_grace', x: p.x, y: p.y, z: 0, text: '圣佑' });
      return true;
    }
    return false;
  }

  // --- B3-11: Monk Totem Recall (G again) & Ducking/Sway (A hit -> Down/Up+Forward+A -> D cancel!) ---
  if (jobId === 'monk') {
    // 1. Recall active Totem Domain on fresh G
    const totemIdx = st.fieldZones.findIndex((z) => z.kind === 'monk_totem');
    if (professionActionPressed(ctx,edges,'G') && totemIdx !== -1 && p.state !== 'downed' && p.state !== 'hitstun' && p.state !== 'airborne') {
      st.fieldZones.splice(totemIdx, 1);
      st.lastTriggeredAction = 'monk_totem_recall';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(p.x, p.y, 114, 0, 'status', '图腾收回');
      return true;
    }

    // 2. Ducking / Sway follow-up cancel into D!
    if (professionActionPressed(ctx,edges,'D') && st.monkDuckCancelWindowUntil >= tick && st.monkDuckChainCount < MONK_MAX_DUCK_CHAINS) {
      const skillD = skills.find((s) => s.slotKey === 'D');
      if (skillD && (p.cooldowns[skillD.id] ?? 0) <= 0 && ctx.tryStartSkill(skillD, false)) {
        st.monkDuckCancelWindowUntil = 0;
        st.monkDuckChainCount += 1;
        st.lastTriggeredAction = 'monk_duck_cancel_d';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', '俯冲衔接 · 取消收招!');
        return true;
      }
    }

    // 3. After A hits: Down+Forward+A (Ducking Dash) or Up+Forward+A (Sway)
    const forwardHeld = p.facing === 1 ? input.right && !input.left : input.left && !input.right;
    if (
      professionActionPressed(ctx,edges,'A') &&
      forwardHeld &&
      (input.down !== input.up) &&
      st.monkDuckWindowUntil >= tick &&
      st.monkDuckChainCount < MONK_MAX_DUCK_CHAINS &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      const isDuck = input.down;
      st.monkDuckWindowUntil = 0;
      st.monkDuckCancelWindowUntil = tick + MONK_DUCK_CANCEL_WINDOW;
      p.activeSkill = null;
      p.state = 'idle';
      p.x = clamp(p.x + p.facing * (isDuck ? 84 : -56), WALKABLE_X_MIN + 16, (ctx.walkXMax ?? WALKABLE_X_MAX) - 16);
      p.y = clamp(p.y + (isDuck ? 14 : -18), WALKABLE_Y_MIN + 16, WALKABLE_Y_MAX - 16);
      st.lastTriggeredAction = isDuck ? 'monk_ducking_dash' : 'monk_sway';
      st.lastTriggeredTick = tick;
      ctx.clearCommandHistory?.();
      ctx.pushFloat(p.x, p.y, 112, 0, 'poise_break', isDuck ? '俯冲前突! (接D取消)' : '摆动闪身! (接D取消)');
      return true;
    }
    return false;
  }

  // --- B3-11: Exorcist Dual Chakras (F02: capture G+Forward/Back intent BEFORE stepPlayer flips facing, commit ONLY when exorcist_g casts!) ---
  if (jobId === 'exorcist') {
    if (
      professionActionPressed(ctx,edges,'G') &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      const holdForward = p.facing === 1 ? input.right && !input.left : input.left && !input.right;
      const holdBack = p.facing === 1 ? input.left && !input.right : input.right && !input.left;
      st.exorcistPendingChakra = holdForward ? 'passion' : holdBack ? 'luminous' : null;
      st.exorcistPendingChakraTick = tick;
      // Return false so exorcist_g passes normal unlock/CD/MP checks before committing in transformPriestSkillOnCast!
    }
    if (
      professionActionPressed(ctx,edges,'D') &&
      st.exorcistTortoiseWindowUntil >= tick &&
      st.exorcistTortoiseTargetUid !== null &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      const target = ctx.enemies.find((e) => e.uid === st.exorcistTortoiseTargetUid);
      st.exorcistTortoiseWindowUntil = 0;
      st.exorcistTortoiseTargetUid = null;
      if (target && isProfessionTargetAttackable(target)) {
        st.exorcistTortoiseShredByUid[target.uid] = tick + EXORCIST_TORTOISE_DURATION;
        st.lastTriggeredAction = 'exorcist_black_tortoise_pounce';
        st.lastTriggeredTick = tick;
        const isAnchoredNonGroggy = target.def.anchored && target.toughness?.phase !== 'groggy';
        if (!isAnchoredNonGroggy) {
          ctx.applyStatusToEnemy?.(target, 'immobilize', 90, 0, '玄武擒拿');
        }
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick + 2,
          castId: ++st.castCounter,
          sourceSkillId: 'exorcist_tortoise',
          segmentIndex: 0,
          label: isAnchoredNonGroggy ? '玄武扑击 · 免控削韧/-25%防' : '玄武擒拿 · -25%防',
          targetUid: target.uid,
          x: target.x,
          y: target.y,
          z: 0,
          radiusPx: 110,
          damage: Math.max(1, Math.round(st.wmLastSwordDamage * 0.65)),
          poiseDamage: isAnchoredNonGroggy ? 20 : 12,
          element: st.exorcistChakra === 'luminous' ? 'light' : st.exorcistChakra === 'passion' ? 'fire' : null,
          countsAsDirectHit: false,
          facing: p.facing,
          tag: 'B3-11:tortoise_pounce',
        });
        ctx.pushFloat(target.x, target.y, 118, 0, 'poise_break', '玄武擒拿 · -25%防御!');
        return true;
      }
    }
    return false;
  }

  // --- B3-11: Avenger (and T3 sable_mask) Demon Strike & Maintain Demonize ---
  if (jobId === 'avenger') {
    const maintainSkillId = ctx.jobId === 'sable_mask' ? 'voy_sable_mask_G' : 'avenger_g';
    const maintainKey = resolveSkillTriggerKeyV36(ctx, edges, maintainSkillId, 'G');
    if (
      maintainKey &&
      isAvengerDemonized(st, ctx) &&
      st.avengerDemonGauge >= 1 &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      if (ctx.weaponRules >= 36) ctx.consumedPhysicalKeys?.add(maintainKey);
      st.avengerDemonGauge -= 1;
      if (ctx.weaponRules >= 36) {
        const demonBuff = findAvengerFormBuff(p.buffs);
        if (demonBuff) {
          demonBuff.remainingTicks = Math.min(
            AVENGER_DEMONIZE_CAP_V36,
            demonBuff.remainingTicks + AVENGER_DEMONIZE_EXTEND,
          );
        }
      } else {
        st.avengerDemonizeUntil = Math.min(tick + AVENGER_DEMONIZE_CAP, st.avengerDemonizeUntil + AVENGER_DEMONIZE_EXTEND);
      }
      st.lastTriggeredAction = 'avenger_maintain_demonize';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(p.x, p.y, 118, 0, 'poise_break', `魔化延续! (余${st.avengerDemonGauge}格恶魔力)`);
      return true;
    }

    // 2. Demon Strike: on A/D/W first contact window, fresh Z (uppercut) or X (claw) spends 1 gauge WITHOUT interrupting main skill!
    if (
      (edges.skillZ || edges.attack) &&
      st.avengerStrikeWindowUntil >= tick &&
      st.avengerDemonGauge >= 1 &&
      st.avengerStrikeTargetUid !== null &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne'
    ) {
      const isUpper = edges.skillZ;
      const target = ctx.enemies.find((e) => e.uid === st.avengerStrikeTargetUid);
      st.avengerDemonGauge -= 1;
      st.avengerStrikeWindowUntil = 0;
      st.lastTriggeredAction = isUpper ? 'avenger_demon_strike_z' : 'avenger_demon_strike_x';
      st.lastTriggeredTick = tick;
      if (target && isProfessionTargetAttackable(target)) {
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick + 1,
          castId: st.avengerStrikeCastId,
          sourceSkillId: 'avenger_demon_strike',
          segmentIndex: 0,
          label: isUpper ? '恶魔追击·上挑' : '恶魔追击·抓挠',
          targetUid: target.uid,
          x: target.x,
          y: target.y,
          z: 0,
          radiusPx: 120,
          damage: Math.max(1, Math.round(st.avengerStrikeBaseDamage * 0.42)),
          poiseDamage: 10,
          element: 'dark',
          countsAsDirectHit: false,
          launchZ: isUpper ? 220 : 0,
          facing: p.facing,
          tag: 'B3-11:demon_strike',
        });
      }
      ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', isUpper ? '恶魔追击·上挑!' : '恶魔追击·抓挠!');
      return true;
    }
  }

  return false;
}

export function transformPriestSkillOnCast(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  _castId: number,
): SkillDefinition {
  const { player: p, tick } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);
  const bSkillId = effectiveBehaviorSkillId(ctx, skill);
  const activeTransforms = ctx.activeTransformsForSkill(skill.id);

  // --- Crusader: G Down=Protection / Up=Judgment; Judgment converts X to hammer ---
  if (jobId === 'crusader') {
    if (skill.id === 'crusader_g') {
      if (st.prevInput.down && !st.prevInput.up) {
        st.crusaderMode = 'protection';
        st.lastTriggeredAction = 'crusader_mode_protection';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '守护徽章 · 强化护盾与圣佑');
      } else if (st.prevInput.up && !st.prevInput.down) {
        st.crusaderMode = 'judgment';
        st.lastTriggeredAction = 'crusader_mode_judgment';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '誓言之槌 · 审判模式');
      }
    } else if (skill.id === 'crusader_r' && ctx.weaponRules >= 36) {
      // Execution Card B: 38t startup (invuln [1,32], fixedValue 36,000) + detached Field[aura_zone] 20 decayed beams.
      const baseHit = skill.timeline.hits[0];
      if (baseHit) {
        return {
          ...skill,
          timeline: {
            ...skill.timeline,
            totalTicks: 38,
            superArmorTicks: [1, 36],
            invulnTicks: [1, 32],
            hits: [
              {
                ...baseHit,
                activeTicks: [16, 22],
                damageMode: 'magical_fixed',
                percentValue: 0,
                fixedValue: 36000,
                basePoiseDamage: 30,
              },
            ],
          },
        };
      }
    } else if (skill.slotKey === 'X' && st.crusaderMode === 'judgment') {
      const hits = skill.timeline.hits.map((h) => ({
        ...h,
        basePoiseDamage: Math.round(h.basePoiseDamage * 1.4),
        hitbox: { ...h.hitbox, x: [0, Math.max(125, h.hitbox.x[1])] as [number, number] },
      }));
      return { ...skill, timeline: { ...skill.timeline, hits } };
    }
    return skill;
  }

  // --- Monk (and T3 glass_boxer): G plants Totem Domain ---
  if (jobId === 'monk' && (bSkillId === 'mk_shadow_clone' || skill.id === 'voy_glass_boxer_G')) {
    st.fieldZones = st.fieldZones.filter((z) => z.kind !== 'monk_totem');
    st.fieldZones.push({
      id: st.nextZoneId++,
      kind: 'monk_totem',
      label: caption("拳意驱动·图腾领域"),
      sourceSkillId: 'mk_shadow_clone',
      x: p.x,
      y: p.y,
      radiusPx: MONK_TOTEM_RADIUS_PX,
      expiresAtTick: tick + MONK_TOTEM_DURATION,
      pulsePeriodTicks: 0,
      nextPulseTick: tick + MONK_TOTEM_DURATION,
      damagePerPulse: 0,
      poisePerPulse: 0,
      element: null,
    });
    st.lastTriggeredAction = 'monk_totem_plant';
    st.lastTriggeredTick = tick;
    ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', '图腾插地 · 领域内 D/H 幻影追击');
    return skill;
  }

  // --- Exorcist (and T3 scarlet_judge / rain_scribe): Dual Chakra commit + OV04 White Tiger ---
  if (jobId === 'exorcist') {
    if (bSkillId === 'exorcist_g' || bSkillId === 'sj_holy_fire' || skill.id === 'voy_rain_scribe_G') {
      const pending = st.exorcistPendingChakra && tick - st.exorcistPendingChakraTick <= 2 ? st.exorcistPendingChakra : null;
      st.exorcistPendingChakra = null;
      st.exorcistPendingChakraTick = -1;
      if (pending === 'passion') {
        st.exorcistChakra = 'passion';
        st.lastTriggeredAction = 'exorcist_chakra_passion';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '烈焰脉轮 · 强化物理蓄力 A');
      } else if (pending === 'luminous') {
        st.exorcistChakra = 'luminous';
        st.lastTriggeredAction = 'exorcist_chakra_luminous';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 116, 0, 'poise_break', '圣光脉轮 · 强化白虎雷击 F');
      }
      return skill;
    }
    if (skill.id === 'exorcist_f' && activeTransforms.includes('OV04')) {
      const pt = { x: clamp(p.x + p.facing * 96, WALKABLE_X_MIN + 24, (ctx.walkXMax ?? WALKABLE_X_MAX) - 24), y: p.y };
      if (!st.ov04TigerAnchor) {
        st.ov04TigerAnchor = pt;
        ctx.pushFloat(pt.x, pt.y, 112, 0, 'status', 'OV04 · 白虎节点 1 已布设');
      } else {
        const a = st.ov04TigerAnchor;
        st.ov04TigerAnchor = pt;
        const initPositions: Record<number, { x: number; y: number }> = {};
        for (const en of ctx.enemies) {
          initPositions[en.uid] = { x: en.x, y: en.y };
        }
        st.fieldZones = st.fieldZones.filter((z) => z.kind !== 'ov_white_tiger_line');
        st.fieldZones.push({
          id: st.nextZoneId++,
          kind: 'ov_white_tiger_line',
          label: 'OV04 · 双虎雷线',
          sourceSkillId: 'exorcist_f',
          x: a.x,
          y: a.y,
          x2: pt.x,
          y2: pt.y,
          radiusPx: 140,
          expiresAtTick: tick + 240,
          pulsePeriodTicks: 24,
          nextPulseTick: tick + 1,
          // Placing two anchors can miss every enemy. Use White Tiger's own power even then.
          damagePerPulse: Math.max(1, Math.round((ctx.weaponRules>=33
            ? ctx.estimateSkillDamage?.(skill)??1 : st.wmLastSwordDamage) * 0.50)),
          poisePerPulse: 8,
          element: st.exorcistChakra === 'passion' ? 'fire' : 'light',
          prevEnemyPosByUid: initPositions,
        });
        st.lastTriggeredAction = 'exorcist_ov04_line';
        st.lastTriggeredTick = tick;
        ctx.pushFloat(pt.x, pt.y, 116, 0, 'poise_break', 'OV04 · 双虎雷线贯通!');
      }
    }
    // V36 (WS-0 #11): Dual Chakra true physical/magical conversion on Exorcist skills.
    // T3 rain_scribe (巫女) is strictly pure magical and T3 scarlet_judge (正义审判者) is strictly physical; never invert them!
    if (
      ctx.weaponRules >= 36 &&
      ctx.jobId === 'exorcist' &&
      skill.timeline.hits.length > 0 &&
      (st.exorcistChakra === 'passion' || st.exorcistChakra === 'luminous')
    ) {
      const targetMode = st.exorcistChakra === 'passion' ? 'physical_percent' : 'magical_percent';
      return {
        ...skill,
        timeline: {
          ...skill.timeline,
          hits: skill.timeline.hits.map((h) => ({ ...h, damageMode: targetMode })),
        },
      };
    }
    return skill;
  }

  // --- Avenger (and T3 sable_mask): R activates Demonize +3 gauge; while demonized X gets upgraded reach ---
  if (jobId === 'avenger') {
    if (bSkillId === 'avenger_r' || bSkillId === 'smk_purify_flower') {
      if (ctx.weaponRules < 36) {
        st.avengerDemonizeUntil = tick + AVENGER_DEMONIZE_BASE;
      }
      st.avengerDemonGauge = Math.min(AVENGER_MAX_GAUGE, st.avengerDemonGauge + 3);
      st.lastTriggeredAction = 'avenger_demonize_start';
      st.lastTriggeredTick = tick;
    } else if (skill.id === 'avenger_immortal_roar' && ctx.weaponRules >= 36) {
      st.avengerRoarDarkShredUntil = tick + 600;
      st.lastTriggeredAction = 'avenger_immortal_roar';
      st.lastTriggeredTick = tick;
    } else if (skill.slotKey === 'X' && isAvengerDemonized(st, ctx)) {
      const hits = skill.timeline.hits.map((h) => ({
        ...h,
        hitbox: { ...h.hitbox, x: [0, Math.round(h.hitbox.x[1] * 1.3)] as [number, number] },
      }));
      return { ...skill, timeline: { ...skill.timeline, hits } };
    }
  }

  return skill;
}

export function collectPriestDamageMods(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  _hitIndex: number,
  target: ProfessionTarget,
  _castId: number,
  mods: ProfessionDamageMods,
): void {
  const { tick } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);

  if (jobId === 'crusader' && st.crusaderMode === 'judgment' && skill.slotKey === 'X') {
    mods.extraSkillAtkMults.push(0.18);
    return;
  }

  if (jobId === 'exorcist') {
    if (ctx.weaponRules >= 36) {
      // V36 (WS-0 #11): Dual Chakra applies fire (passion) / light (luminous) across all Exorcist skills & pulses.
      if (st.exorcistChakra === 'passion') {
        mods.forcedElement = 'fire';
        if (skill.id === 'exorcist_a') mods.extraSkillAtkMults.push(0.15);
      } else if (st.exorcistChakra === 'luminous') {
        mods.forcedElement = 'light';
        if (skill.id === 'exorcist_f') mods.extraSkillAtkMults.push(0.15);
      }
    } else {
      if (st.exorcistChakra === 'passion' && skill.id === 'exorcist_a') {
        mods.extraSkillAtkMults.push(0.15);
        mods.forcedElement = 'fire';
      } else if (st.exorcistChakra === 'luminous' && skill.id === 'exorcist_f') {
        mods.extraSkillAtkMults.push(0.15);
        mods.forcedElement = 'light';
      }
    }
    if ((st.exorcistTortoiseShredByUid[target.uid] ?? 0) >= tick) {
      mods.extraPctDefPen = Math.max(mods.extraPctDefPen, EXORCIST_TORTOISE_SHRED_PCT);
    }
    return;
  }

  if (jobId === 'avenger') {
    if (ctx.weaponRules >= 36 && st.avengerRoarDarkShredUntil >= tick) {
      mods.extraElemResShred = Math.max(mods.extraElemResShred, 25);
    }
    if (isAvengerDemonized(st, ctx) && skill.slotKey === 'X') {
      mods.extraSkillAtkMults.push(0.18);
    }
  }
}

export function onPriestHitConfirmed(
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
  if (mainDamage > 0) st.wmLastSwordDamage = mainDamage;

  if (jobId === 'crusader' && st.crusaderMode === 'protection' && skill.id === 'crusader_s') {
    st.crusaderGraceWindowUntil = tick + 8;
    return;
  }

  // Monk: inside Totem Domain D appends 30% & H appends 20% shadow follow-up once per cast; A hit opens Ducking/Sway window!
  if (jobId === 'monk') {
    if (skill.slotKey === 'A') {
      st.monkDuckWindowUntil = tick + MONK_DUCK_WINDOW;
    }
    if (hitIndex === 0 && (skill.slotKey === 'D' || skill.slotKey === 'H')) {
      const totem = st.fieldZones.find((z) => z.kind === 'monk_totem' && z.expiresAtTick >= tick);
      if (totem && Math.hypot(p.x - totem.x, p.y - totem.y) <= totem.radiusPx) {
        const ratio = skill.slotKey === 'D' ? 0.30 : 0.20;
        st.lastTriggeredAction = `monk_totem_shadow_${skill.slotKey}`;
        st.lastTriggeredTick = tick;
        st.pendingStrikes.push({
          id: st.nextStrikeId++,
          executeTick: tick + 4,
          castId,
          sourceSkillId: skill.id,
          segmentIndex: 1,
          label: `图腾幻影 (${Math.round(ratio * 100)}%)`,
          targetUid: target.uid,
          x: target.x,
          y: target.y,
          z: 0,
          radiusPx: 110,
          damage: Math.max(1, Math.round(mainDamage * ratio)),
          poiseDamage: 6,
          element: null,
          countsAsDirectHit: false,
          facing: p.facing,
          tag: 'B3-11:monk_totem_shadow',
        });
      }
    }
    return;
  }

  // Exorcist (and T3 scarlet_judge / rain_scribe): G active + D hit opens 8-tick Black Tortoise command window!
  if (jobId === 'exorcist' && (bSkillId === 'exorcist_d' || bSkillId === 'sj_essence_oil' || bSkillId === 'rs_soul_suck_charm') && target.hp > 0) {
    if (
      p.buffs.some(
        (b) =>
          (b.id === 'buff_exorcist' || b.id === 'voy_scarlet_judge_G' || b.id === 'voy_rain_scribe_G') &&
          b.remainingTicks > 0,
      ) ||
      st.exorcistChakra !== 'none'
    ) {
      st.exorcistTortoiseWindowUntil = tick + 8;
      st.exorcistTortoiseTargetUid = target.uid;
    }
    return;
  }

  // Avenger (and T3 sable_mask): G active builds Demon Gauge & opens Demon Strike window on first contact of A/D/W!
  if (jobId === 'avenger' && hitIndex === 0) {
    const hasG =
      p.buffs.some((b) => (b.id === 'buff_avenger' || b.id === 'voy_sable_mask_G') && b.remainingTicks > 0) ||
      isAvengerDemonized(st, ctx) || !!skill.roarPulses;
    if (hasG) {
      st.avengerDemonGauge = Math.min(AVENGER_MAX_GAUGE, st.avengerDemonGauge + 1);
      if (skill.slotKey === 'A' || skill.slotKey === 'D' || skill.slotKey === 'W') {
        st.avengerStrikeWindowUntil = tick + 8;
        st.avengerStrikeCastId = castId;
        st.avengerStrikeTargetUid = target.uid;
        st.avengerStrikeBaseDamage = Math.max(1, mainDamage);
      }
    }
  }
}

export function tickPriestState(st: ProfessionRuntimeState, ctx: ProfessionEngineCallbacks): void {
  const { tick } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);
  if (jobId === 'crusader' && st.crusaderGraceShieldUntil > 0 && tick > st.crusaderGraceShieldUntil) {
    st.crusaderGraceShieldUntil = 0;
    st.crusaderGraceCharges = 0;
  }
  if (jobId === 'monk' && ctx.player.state === 'idle' && !ctx.player.activeSkill && tick > st.monkDuckWindowUntil && tick > st.monkDuckCancelWindowUntil) {
    st.monkDuckChainCount = 0;
  }
  if (jobId === 'exorcist') {
    if (st.exorcistPendingChakra && tick - st.exorcistPendingChakraTick > 2) {
      st.exorcistPendingChakra = null;
      st.exorcistPendingChakraTick = -1;
    }
    for (const uidStr of Object.keys(st.exorcistTortoiseShredByUid)) {
      const uid = Number(uidStr);
      if ((st.exorcistTortoiseShredByUid[uid] ?? 0) < tick) delete st.exorcistTortoiseShredByUid[uid];
    }
  }
  if (ctx.weaponRules < 36 && jobId === 'avenger' && st.avengerDemonizeUntil > 0 && tick > st.avengerDemonizeUntil) {
    st.avengerDemonizeUntil = 0;
  }
}
