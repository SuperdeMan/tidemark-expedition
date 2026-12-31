import { getHoldTrackingKey, isPhysicalKeyDown } from '../input';
import { clamp, WALKABLE_X_MAX, WALKABLE_X_MIN } from '../physics';
import { isStudioTimeline } from '../hitboxStudio';
import { secondaryCooldown } from '../skillEquipment';
import type { ElementType, RawInputState, SkillDefinition } from '../types';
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

export const RG_STYLISH_WINDOW_TICKS = 8;
export const RG_STYLISH_MAX_CHAINS = 2;
export const RG_STYLISH_BONUS_RATIO = 0.10;
export const RG_GUNHAWK_FLIGHT_TICKS = 22;
export const RG_GUNHAWK_CATCH_HALF_WINDOW = 4;
const gunhawkDuration=(ctx:ProfessionEngineCallbacks)=>ctx.revisedCasts?36:RG_GUNHAWK_FLIGHT_TICKS;
function trackFlight(st:ProfessionRuntimeState,ctx:ProfessionEngineCallbacks,phase:1|2|3,x:number,y:number){
  if(!ctx.revisedCasts)return;
  const {player,tick}=ctx;
  st.rgFlight={fromX:player.x,fromY:player.y,x,y,facing:player.facing,phase,start:tick,end:tick+gunhawkDuration(ctx)};
}

export const LAUNCHER_SATELLITE_MIN_DIST_PX = 240;
export const LAUNCHER_SATELLITE_DURATION = 300;
export const SPITFIRE_AIR_MAX_HANG_TICKS = 30;
export const SPITFIRE_CP06_SHOT_COUNT = 17;
export const SPITFIRE_NEUTRAL_OVERLOAD_BONUS = 0.15;
export const SPITFIRE_NEUTRAL_DEF_PEN_PCT = 15;
export const SPITFIRE_OVERLOAD_SKILLS: ReadonlySet<string> = new Set([
  'spitfire_x',
  'spitfire_f',
  'spitfire_q',
  'spitfire_w',
  'spitfire_e',
  'voy_flag_scout_X',
  'voy_flag_scout_F',
  'voy_flag_scout_H',
  'voy_flag_scout_Q',
  'voy_flag_scout_W',
  'voy_flag_scout_E',
  'fs_jetpack_dash',
]);

const RG_MELEE_SKILLS = new Set(['rg_windmill']);
const RG_RANGED_SKILLS = new Set(['rg_headshot', 'rg_multi_headshot']);

export function rangerSkillCategory(skillId: string): 'melee' | 'ranged' | null {
  if (RG_MELEE_SKILLS.has(skillId)) return 'melee';
  if (RG_RANGED_SKILLS.has(skillId)) return 'ranged';
  return null;
}

/** Handle all 4 Gunner T0 classes (Ranger, Launcher, Mechanic, Spitfire) input interceptions. */
export function tryInterceptGunnerInput(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  input: RawInputState,
  edges: ProfessionEdgeSnapshot,
): boolean {
  const { player: p, tick, skills } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);

  // --- B3-04: Ranger Stylish Gunplay & Double Gunhawk Catch ---
  if (jobId === 'ranger') {
    const gunhawkKey = resolveSkillTriggerKeyV36(ctx, edges, 'rg_double_gunhawk', 'E');
    if (
      gunhawkKey &&
      st.rgGunhawk &&
      st.rgGunhawk.phase < 3 &&
      p.state !== 'downed' &&
      p.state !== 'hitstun' &&
      p.state !== 'airborne' &&
      tick >= st.rgGunhawk.catchStartTick &&
      tick <= st.rgGunhawk.catchEndTick
    ) {
      if (ctx.weaponRules >= 36) ctx.consumedPhysicalKeys?.add(gunhawkKey);
      return launchNextGunhawkPhase(st, ctx, 'manual');
    }

    if (
      ctx.weaponRules < 36 &&
      p.state === 'skill' &&
      p.activeSkill &&
      p.hasHitCurrentAction &&
      st.rgStylishSourceCat !== null &&
      st.rgStylishChainCount < RG_STYLISH_MAX_CHAINS &&
      tick >= st.rgStylishWindowFrom &&
      tick <= st.rgStylishWindowUntil
    ) {
      const targetSlot = edges.slots['D'] ? 'D' : edges.slots['A'] ? 'A' : edges.slots['W'] ? 'W' : null;
      if (targetSlot) {
        const nextSkill = skills.find((s) => s.slotKey === targetSlot);
        const nextCat = nextSkill ? rangerSkillCategory(nextSkill.id) : null;
        if (nextSkill && nextCat && nextCat !== st.rgStylishSourceCat && (p.cooldowns[nextSkill.id] ?? 0) <= 0) {
          const nextCastId = st.castCounter + 1;
          const prevChain = st.rgStylishChainCount;
          if (ctx.tryStartSkill(nextSkill, false)) {
            st.rgStylishChainCount = prevChain + 1;
            st.rgStylishBonusCastId = nextCastId;
            st.rgStylishBonusConsumed = false;
            st.rgStylishWindowFrom = 0;
            st.rgStylishWindowUntil = 0;
            st.lastTriggeredAction = `rg_stylish_${nextSkill.id}`;
            st.lastTriggeredTick = tick;
            ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', `花式枪术 · 柔化 +10% (${st.rgStylishChainCount}/2)`);
            return true;
          }
        }
      }
    }
    return false;
  }

  // --- B3-09: Mechanic (and T3 tide_engineer) G-Series Morph (F->F) & Assistant Deploy ---
  if (jobId === 'mechanic') {
    const gSkillId = ctx.jobId === 'tide_engineer' ? 'voy_tide_engineer_F' : 'mechanic_f';
    const morphKey = resolveSkillTriggerKeyV36(ctx, edges, gSkillId, 'F');
    if (morphKey && p.state !== 'downed' && p.state !== 'hitstun' && p.state !== 'airborne') {
      const morphed = ctx.morphMechanicDrone?.();
      if (morphed?.morphed) {
        if (ctx.weaponRules >= 36) ctx.consumedPhysicalKeys?.add(morphKey);
        st.mechanicDroneForm = morphed.form ?? (((st.mechanicDroneForm % 3) + 1) as 1 | 2 | 3);
        st.lastTriggeredAction = `mechanic_g_morph_${st.mechanicDroneForm}`;
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 112, 0, 'poise_break', `G系变形 · ${morphed.formLabel}`);
        return true;
      }
    }
    // 2. Assistant Deploy: while G buff active and in another skill's recovery, A or S deploys via assistant without interrupting!
    if (
      p.state === 'skill' &&
      p.activeSkill &&
      p.skillTick >= Math.floor(p.skillEffectiveTotalTicks * 0.45) &&
      tick >= st.mechanicAssistCooldownUntil &&
      p.buffs.some((b) => b.id === 'buff_mechanic' && b.remainingTicks > 0)
    ) {
      const deploySlot = professionActionPressed(ctx,edges,'A') ? 'A' : professionActionPressed(ctx,edges,'S') ? 'S' : null;
      if (deploySlot && ctx.deployMechanicAssistant?.(deploySlot)) {
        st.mechanicAssistCooldownUntil = tick + 18;
        st.lastTriggeredAction = `mechanic_assistant_${deploySlot}`;
        st.lastTriggeredTick = tick;
        ctx.pushFloat(p.x, p.y, 114, 0, 'status', deploySlot === 'A' ? '助手代放 · 追击者!' : '助手代放 · 自爆者!');
        return true;
      }
    }
    return false;
  }

  // --- B3-09: Spitfire Aerial Grenade Toss (jump + A/S/D or V36 active hotbar/manual binding, once each per jump, max 30 ticks hang!) ---
  if (jobId === 'spitfire' && p.z > 0 && p.state !== 'airborne' && p.state !== 'downed' && p.state !== 'hitstun') {
    const isV36 = ctx.weaponRules >= 36;
    const grenadeSpecs = [
      { key: 'A' as const, used: st.spitfireAirUsedA, skillId: 'spitfire_a', label: '空中·G-14毛雷', elem: 'fire' as ElementType, status: null },
      { key: 'S' as const, used: st.spitfireAirUsedS, skillId: 'spitfire_s', label: '空中·感电手雷', elem: 'light' as ElementType, status: 'electrocution' as const },
      { key: 'D' as const, used: st.spitfireAirUsedD, skillId: 'spitfire_d', label: '空中·冰冻手雷', elem: 'ice' as ElementType, status: 'freeze' as const },
    ];
    let pick: (typeof grenadeSpecs)[number] | null = null;
    let triggerKeyV36: string | null = null;
    if (isV36) {
      for (const cand of grenadeSpecs) {
        if (cand.used) continue;
        const tk = resolveSkillTriggerKeyV36(ctx, edges, cand.skillId, cand.key);
        if (tk) {
          pick = cand;
          triggerKeyV36 = tk;
          break;
        }
      }
    } else {
      pick = grenadeSpecs.find((c) => !c.used && Boolean(edges.slots[c.key])) ?? null;
    }
    if (pick) {
      // F01 (rules <= 35): Enforce emptied quickslot before queuing aerial grenade.
      // Under V36 (P0-1), emptiedQuickSlots pre-filter is abolished; slot/manual routing comes from resolveSkillTriggerKeyV36.
      if (!isV36 && ctx.emptyQuickSlots?.has(pick.key)) {
        st.lastRejectedReason = '快捷栏已清空，无法空投该手雷';
        return false;
      }
      const grenadeSkill = isV36
        ? skills.find((s) => s.id === pick.skillId)
        : skills.find((s) => s.slotKey === pick.key && s.id === pick.skillId);
      if (!grenadeSkill) {
        st.lastRejectedReason = '未学会或未装配对应手雷技能';
        return false;
      }
      if ((p.cooldowns[grenadeSkill.id] ?? 0) > 0) {
        st.lastRejectedReason = '空中投雷冷却中';
        return false;
      }
      const mpCost = grenadeSkill.mpCostBase;
      if (p.mp < mpCost) {
        st.lastRejectedReason = '魔力不足，无法空投手雷';
        return false;
      }

      // Commit resource & cooldown deductions cleanly
      p.mp = Math.max(0, p.mp - mpCost);
      p.cooldowns[grenadeSkill.id] = Math.max(1, secondaryCooldown(grenadeSkill,ctx.chronicle));
      if (isV36 && triggerKeyV36) {
        ctx.consumedPhysicalKeys?.add(triggerKeyV36);
      }

      if (pick.key === 'A') st.spitfireAirUsedA = true;
      else if (pick.key === 'S') st.spitfireAirUsedS = true;
      else st.spitfireAirUsedD = true;

      // Bounded air hang extension (up to 30 ticks total per jump!)
      if (st.spitfireAirHangTicksUsed < SPITFIRE_AIR_MAX_HANG_TICKS) {
        const grant = Math.min(10, SPITFIRE_AIR_MAX_HANG_TICKS - st.spitfireAirHangTicksUsed);
        st.spitfireAirHangTicksUsed += grant;
        p.vz = Math.max(p.vz, 120);
      }
      const dropX = clamp(p.x + p.facing * 92, WALKABLE_X_MIN + 20, (ctx.walkXMax ?? WALKABLE_X_MAX) - 20);
      // F01: Derive realistic damage from the actual grenade skill & character stats (NEVER unrelated wmLastSwordDamage!)
      const estDmg =
        ctx.estimateSkillDamage?.(grenadeSkill) ??
        Math.max(1, Math.round((grenadeSkill.timeline.hits[0]?.fixedValue ?? 40) + (grenadeSkill.timeline.hits[0]?.percentValue ?? 80) * 0.8));
      st.lastTriggeredAction = `spitfire_air_grenade_${pick.key}`;
      st.lastTriggeredTick = tick;
      st.pendingStrikes.push({
        id: st.nextStrikeId++,
        executeTick: tick + 4,
        castId: ++st.castCounter,
        sourceSkillId: grenadeSkill.id,
        segmentIndex: 0,
        label: pick.label,
        targetUid: null,
        x: dropX,
        y: p.y,
        z: 0,
        radiusPx: 140*(ctx.chronicle?.rangeMult??1),
        damage: Math.max(1, estDmg),
        poiseDamage: grenadeSkill.timeline.hits[0]?.basePoiseDamage ?? 14,
        element: pick.elem,
        countsAsDirectHit: true,
        statusInflict: pick.status ? { type: pick.status, durationTicks: 180, basePower: 400 } : null,
        facing: p.facing,
        tag: `B3-09:air_grenade_${pick.key}`,
      });
      ctx.pushFloat(dropX, p.y, 96, 0, 'poise_break', pick.label);
      ctx.events.push({ tick, type: 'skill_cast', skillId: grenadeSkill.id, x: dropX, y: p.y, z: p.z, text: pick.label });
      return true;
    }
  }

  // Track Launcher W compression hold ticks (V36 tracks cast.inputSource.physicalKey / commandFinalButton & supports sister classes via behaviorTemplateId!)
  const activeBehaviorId = p.activeSkill ? effectiveBehaviorSkillId(ctx, p.activeSkill) : null;
  if (
    jobId === 'launcher' &&
    (activeBehaviorId === 'launcher_w' || activeBehaviorId === 'bk_light_heat_grenade')
  ) {
    const holdingLauncherW =
      ctx.weaponRules >= 36
        ? isPhysicalKeyDown(input, getHoldTrackingKey(ctx.activeCastInputSource, 'W'))
        : Boolean(input.quickSlots['W']);
    if (holdingLauncherW) {
      st.launcherWChargeTicks = Math.min(42, st.launcherWChargeTicks + 1);
    }
  }

  return false;
}

function launchNextGunhawkPhase(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  mode: 'manual' | 'cp05_auto',
): boolean {
  const gh = st.rgGunhawk;
  if (!gh || gh.phase >= 3) return false;
  const { player: p, tick } = ctx;
  const nextPhase = (gh.phase + 1) as 2 | 3;
  const throwX = clamp(p.x + p.facing * 135, WALKABLE_X_MIN + 20, (ctx.walkXMax ?? WALKABLE_X_MAX) - 20);
  const throwY = p.y;
  const mult = nextPhase === 2 ? 1.1 : 1.35;
  const source=ctx.revisedCasts?ctx.skills.find(s=>s.id==='rg_double_gunhawk'):undefined;
  const strength=gh.baseDamage || (source ? ctx.estimateSkillDamage?.(source)??1 : 1);
  const strikeDmg = Math.max(1, Math.round(strength * mult));
  trackFlight(st,ctx,nextPhase,throwX,throwY);
  const n=ctx.revisedCasts?4:2;
  for (let seg = 0; seg < n; seg++) {
    st.pendingStrikes.push({
      id: st.nextStrikeId++,
      executeTick: tick + (ctx.revisedCasts ? 7+seg*6 : 4+seg*5),
      castId: gh.castId,
      sourceSkillId: 'rg_double_gunhawk',
      segmentIndex: (nextPhase - 1) * n + seg,
      label: nextPhase === 3 ? '双鹰·终段旋射' : '双鹰·二段接枪',
      targetUid: null,
      x: throwX,
      y: throwY,
      z: 0,
      radiusPx: 150,
      damage:ctx.revisedCasts?Math.floor((strikeDmg+seg%2)/2):strikeDmg,
      poiseDamage:ctx.revisedCasts?Math.floor((gh.poiseDamage+seg%2)/2):gh.poiseDamage,
      element: null,
      countsAsDirectHit: true,
      facing: p.facing,
      tag: mode === 'cp05_auto' ? 'CP05:auto_catch' : `B3-04:gunhawk_p${nextPhase}`,
    });
  }

  st.lastTriggeredAction = mode === 'cp05_auto' ? 'rg_gunhawk_cp05_auto' : `rg_gunhawk_phase_${nextPhase}`;
  st.lastTriggeredTick = tick;
  ctx.pushFloat(
    p.x,
    p.y,
    114,
    0,
    'poise_break',
    mode === 'cp05_auto' ? 'CP05 · 双鹰自动接枪 (2/3)' : `双鹰接枪! (${nextPhase}/3)`,
  );

  if (nextPhase === 3) {
    st.rgGunhawk = null;
  } else {
    const nextReturn = tick + gunhawkDuration(ctx);
    st.rgGunhawk = {
      ...gh,
      phase: nextPhase,
      returnTick: nextReturn,
      catchStartTick: nextReturn - RG_GUNHAWK_CATCH_HALF_WINDOW,
      catchEndTick: nextReturn + RG_GUNHAWK_CATCH_HALF_WINDOW,
      x: throwX,
      y: throwY,
      facing: p.facing,
      betweenCastUsed: false,
    };
  }
  return true;
}

export function transformGunnerSkillOnCast(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  castId: number,
): SkillDefinition {
  const { player: p, tick } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);
  const bSkillId = effectiveBehaviorSkillId(ctx, skill);
  const activeTransforms = ctx.activeTransformsForSkill(skill.id);

  if (jobId === 'ranger') {
    if (st.rgGunhawk && (skill.id === 'rg_headshot' || skill.id === 'rg_windmill')) {
      st.rgGunhawk.betweenCastUsed = true;
    }
    if (skill.id === 'rg_double_gunhawk') {
      if(ctx.revisedCasts && isStudioTimeline(skill))return skill;
      const hasCp05 =
        activeTransforms.includes('CP05') ||
        Boolean(ctx.weaponRules >= 36 && ctx.isPipelinePatchApplied?.('voycp_ranger_E'));
      const shortenedTotal = Math.min(skill.timeline.totalTicks, 22);
      const returnTick = tick + gunhawkDuration(ctx);
      st.rgGunhawk = {
        phase: 1,
        returnTick,
        catchStartTick: returnTick - RG_GUNHAWK_CATCH_HALF_WINDOW,
        catchEndTick: returnTick + RG_GUNHAWK_CATCH_HALF_WINDOW,
        x: clamp(p.x + p.facing * 135, WALKABLE_X_MIN + 20, (ctx.walkXMax ?? WALKABLE_X_MAX) - 20),
        y: p.y,
        facing: p.facing,
        castId,
        baseDamage: 0,
        poiseDamage: 14,
        betweenCastUsed: false,
        autoCatchFirst: hasCp05,
      };
      trackFlight(st,ctx,1,st.rgGunhawk.x,p.y);
      const hit=skill.timeline.hits[0];
      if(ctx.revisedCasts && hit){
        const hits=[7,12,17].map((at,i)=>{
          const cut=(v:number)=>Math.floor((v+i)/3);
          return {...hit,activeTicks:[at,at+2] as [number,number],
            hitbox:{x:[-6,289],y:[-96,96],z:[0,120]} as typeof hit.hitbox,
            percentValue:cut(hit.percentValue),fixedValue:cut(hit.fixedValue),basePoiseDamage:cut(hit.basePoiseDamage),
            statusInflict:i===2?hit.statusInflict:null,launch:i===2?hit.launch:{x:0,y:0,z:0},
            hitstopMult:0,vfxType:'gunhawk_volley'};
        });
        return {...skill,timeline:{...skill.timeline,dashVelocityX:0,totalTicks:22,hits}};
      }
      return {
        ...skill,
        timeline: {
          ...skill.timeline,
          totalTicks: shortenedTotal,
          hits: skill.timeline.hits.slice(0, 1),
        },
      };
    }
    return skill;
  }

  // --- Launcher (and V36 sister classes e.g. bell_keeper via behaviorJobId): Satellite Q tracking + Compression W charge reset ---
  if (jobId === 'launcher') {
    if (bSkillId === 'launcher_w' || bSkillId === 'bk_light_heat_grenade') {
      st.launcherWChargeTicks = 0;
    }
    if (
      (bSkillId === 'launcher_q' || (ctx.weaponRules >= 36 && skill.id === 'voy_bell_keeper_Q')) &&
      st.launcherSatelliteUid !== null &&
      st.launcherSatelliteExpires >= tick
    ) {
      const marked = ctx.enemies.find((e) => e.uid === st.launcherSatelliteUid && isProfessionTargetAttackable(e));
      if (marked) {
        st.launcherQTrackLocked = true;
        st.lastTriggeredAction = 'launcher_satellite_q_track';
        st.lastTriggeredTick = tick;
        const relX = (marked.x - p.x) * p.facing;
        const hits = skill.timeline.hits.map((h) => ({
          ...h,
          hitbox: {
            ...h.hitbox,
            x: [Math.max(0, relX - 110), Math.max(120, relX + 110)] as [number, number],
          },
        }));
        ctx.pushFloat(marked.x, marked.y, 120, 0, 'poise_break', '卫星标定 · 精准锁定!');
        return { ...skill, timeline: { ...skill.timeline, hits } };
      }
      st.launcherSatelliteUid = null;
    }
    return skill;
  }

  // --- Spitfire: G Directional Element Reload + Q Consumption (V35) / 90s Sustained Overload (V36 #8) + CP06 17-shot Neil Sniper ---
  if (jobId === 'spitfire') {
    if (skill.id === 'spitfire_g' || skill.id === 'voy_flag_scout_G') {
      const dir = st.prevInput;
      if (ctx.weaponRules >= 36) {
        // V36 (WS-0 #8): →fire / ↑light / ←ice / ↓neutral (+15% pen & neutral dmg) / no-dir reuses last (default fire)
        if (dir.right && !dir.left) st.spitfireLoadedElem = 'fire';
        else if (dir.up && !dir.down) st.spitfireLoadedElem = 'light';
        else if (dir.left && !dir.right) st.spitfireLoadedElem = 'ice';
        else if (dir.down && !dir.up) st.spitfireLoadedElem = 'neutral';
        else st.spitfireLoadedElem = st.spitfireLastLoadedElem ?? 'fire';
        st.spitfireLastLoadedElem = st.spitfireLoadedElem;
      } else {
        if (dir.left && !dir.right) st.spitfireLoadedElem = 'fire';
        else if (dir.up && !dir.down) st.spitfireLoadedElem = 'light';
        else if (dir.right && !dir.left) st.spitfireLoadedElem = 'ice';
        else if (dir.down && !dir.up) st.spitfireLoadedElem = 'neutral';
        else st.spitfireLoadedElem = null;
      }
      if (st.spitfireLoadedElem) {
        st.lastTriggeredAction = `spitfire_reload_${st.spitfireLoadedElem}`;
        st.lastTriggeredTick = tick;
        const names: Record<string, string> = { fire: '爆炎弹(火)', light: '感电弹(光)', ice: '冰冻弹(冰)', neutral: '无属性穿甲弹' };
        ctx.pushFloat(p.x, p.y, 114, 0, 'poise_break', `装填 · ${names[st.spitfireLoadedElem]}`);
      }
    } else if (skill.id === 'spitfire_q') {
      if (ctx.weaponRules >= 36) {
        // V36 (WS-0 #8): Casting Q does NOT consume/clear spitfireLoadedElem; snapshot at cast creation.
        const hasBuff = p.buffs.some((b) => b.id === 'buff_spitfire' && b.remainingTicks > 0);
        if (!hasBuff) st.spitfireLoadedElem = null;
        st.spitfireActiveCastElem = st.spitfireLoadedElem;
        st.spitfireActiveCastId = castId;
      } else {
        // F04: Consume directional reload ONCE on confirmed Q cast (bind to castId so multi-hit Q uses it cleanly and rejected Q never consumes!)
        if (st.spitfireLoadedElem !== null) {
          st.spitfireActiveQElem = st.spitfireLoadedElem;
          st.spitfireActiveQCastId = castId;
          st.spitfireLoadedElem = null;
        } else {
          st.spitfireActiveQElem = null;
          st.spitfireActiveQCastId = -1;
        }
      }
    } else {
      if (ctx.weaponRules >= 36 && SPITFIRE_OVERLOAD_SKILLS.has(skill.id)) {
        const hasBuff = p.buffs.some(
          (b) => (b.id === 'buff_spitfire' || b.id === 'voy_flag_scout_G') && b.remainingTicks > 0,
        );
        if (!hasBuff) st.spitfireLoadedElem = null;
        st.spitfireActiveCastElem = st.spitfireLoadedElem;
        st.spitfireActiveCastId = castId;
      }
      if (skill.id === 'spitfire_e' && activeTransforms.includes('CP06')) {
        // CP06: 17-shot Neil Sniper (conserving total skill + absorbed talisman extraHitRatio budget cleanly across 17 shots!)
        st.spitfireSniperCastId = castId;
        st.spitfireSniperRemaining = SPITFIRE_CP06_SHOT_COUNT - 1;
        const absorbed = ctx.getAbsorbedExtraHitRatio?.('spitfire_e') ?? 0;
        const totalPct = skill.timeline.hits.reduce((sum, h) => sum + h.percentValue, 0);
        const totalFix = skill.timeline.hits.reduce((sum, h) => sum + h.fixedValue, 0);
        const perShotMult = (1 + absorbed) / SPITFIRE_CP06_SHOT_COUNT;
        const hits = skill.timeline.hits.slice(0, 1).map((h) => ({
          ...h,
          percentValue: totalPct > 0 ? Math.max(1, Math.round(totalPct * perShotMult)) : 0,
          fixedValue: totalFix > 0 ? Math.round(totalFix * perShotMult) : 0,
        }));
        return {
          ...skill,
          timeline: {
            ...skill.timeline,
            totalTicks: Math.min(skill.timeline.totalTicks, 28),
            hits,
          },
        };
      }
    }
  }

  return skill;
}

export function collectGunnerDamageMods(
  st: ProfessionRuntimeState,
  ctx: ProfessionEngineCallbacks,
  skill: SkillDefinition,
  _hitIndex: number,
  target: ProfessionTarget,
  castId: number,
  mods: ProfessionDamageMods,
): void {
  const jobId = effectiveBehaviorJobId(ctx);
  const bSkillId = effectiveBehaviorSkillId(ctx, skill);
  if (jobId === 'ranger' && st.rgStylishBonusCastId === castId && !st.rgStylishBonusConsumed) {
    mods.extraSkillAtkMults.push(RG_STYLISH_BONUS_RATIO);
    mods.consumedTag = 'rg_stylish_cancel';
    st.rgStylishBonusConsumed = true;
    return;
  }

  // Launcher Compression full charge (+18% on highest-HP target inside reticle; supports V36 sister bk_light_heat_grenade!)
  const isLauncherCompW = bSkillId === 'launcher_w' || bSkillId === 'bk_light_heat_grenade';
  const fullChargeThreshold = bSkillId === 'bk_light_heat_grenade' ? 18 : 36;
  if (jobId === 'launcher' && isLauncherCompW && st.launcherWChargeTicks >= fullChargeThreshold) {
    const alive = ctx.enemies.filter((e) => isProfessionTargetAttackable(e));
    const maxHpVal = alive.reduce((m, e) => Math.max(m, e.hp), 0);
    if (target.hp >= maxHpVal) {
      mods.extraSkillAtkMults.push(0.18);
      mods.consumedTag = 'launcher_full_compression';
      st.lastTriggeredAction = 'launcher_full_compression';
      st.lastTriggeredTick = ctx.tick;
    }
    return;
  }

  // Spitfire Overload Element Reload
  if (jobId === 'spitfire') {
    if (ctx.weaponRules >= 36 && SPITFIRE_OVERLOAD_SKILLS.has(skill.id)) {
      const hasBuff = ctx.player.buffs.some(
        (b) => (b.id === 'buff_spitfire' || b.id === 'voy_flag_scout_G') && b.remainingTicks > 0,
      );
      if (!hasBuff) st.spitfireLoadedElem = null;
      const elem = st.spitfireActiveCastId === castId ? st.spitfireActiveCastElem : st.spitfireLoadedElem;
      if (elem === 'fire' || elem === 'ice' || elem === 'light') {
        mods.forcedElement = elem;
      } else if (elem === 'neutral') {
        // Neutral overload grants +15% def pen and +15% skill damage WITHOUT suppressing crystal contract element!
        mods.extraPctDefPen = Math.max(mods.extraPctDefPen, SPITFIRE_NEUTRAL_DEF_PEN_PCT);
        mods.extraSkillAtkMults.push(SPITFIRE_NEUTRAL_OVERLOAD_BONUS);
      }
      return;
    }
    if (skill.id === 'spitfire_q') {
      // F04: Spitfire Q uses cast-bound Element Reload selection (including explicit 'neutral' suppressing crystal element!)
      if (st.spitfireActiveQCastId === castId && st.spitfireActiveQElem !== null) {
        mods.forcedElement = st.spitfireActiveQElem;
      } else if (st.spitfireActiveQCastId !== castId && st.spitfireLoadedElem !== null) {
        mods.forcedElement = st.spitfireLoadedElem;
      }
    }
  }
}

export function onGunnerHitConfirmed(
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

  if (jobId === 'ranger') {
    const cat = rangerSkillCategory(skill.id);
    if (cat) {
      st.rgStylishSourceCat = cat;
      st.rgStylishWindowFrom = tick + 1;
      st.rgStylishWindowUntil = tick + RG_STYLISH_WINDOW_TICKS;
    }
    if (skill.id === 'rg_double_gunhawk' && st.rgGunhawk && st.rgGunhawk.castId === castId) {
      if (st.rgGunhawk.baseDamage <= 0) {
        st.rgGunhawk.baseDamage = Math.max(1, mainDamage*(ctx.revisedCasts?3:1));
      }
    }
    return;
  }

  // Launcher Satellite Lock: G active + D hit from >= 240px marks target UID (supports V36 bell_keeper via behaviorJobId!)
  if (
    jobId === 'launcher' &&
    (bSkillId === 'launcher_d' || (ctx.weaponRules >= 36 && skill.id === 'voy_bell_keeper_D'))
  ) {
    const hasG = p.buffs.some(
      (b) => (b.id === 'buff_launcher' || b.id === 'voy_bell_keeper_G') && b.remainingTicks > 0,
    );
    const dist = Math.abs(target.x - p.x);
    if (hasG && dist >= LAUNCHER_SATELLITE_MIN_DIST_PX && target.hp > 0) {
      st.launcherSatelliteUid = target.uid;
      st.launcherSatelliteExpires = tick + LAUNCHER_SATELLITE_DURATION;
      st.lastTriggeredAction = 'launcher_satellite_mark';
      st.lastTriggeredTick = tick;
      ctx.pushFloat(target.x, target.y, 118, 0, 'poise_break', '卫星标定已锁定!');
    }
    return;
  }

  // Spitfire CP06: queue remaining 16 locked sniper shots (17 total, retargetIfDead = true!)
  if (jobId === 'spitfire' && skill.id === 'spitfire_e' && hitIndex === 0 && st.spitfireSniperCastId === castId && st.spitfireSniperRemaining > 0) {
    const shots = st.spitfireSniperRemaining;
    st.spitfireSniperRemaining = 0;
    st.lastTriggeredAction = 'spitfire_cp06_17shots';
    st.lastTriggeredTick = tick;
    for (let i = 1; i <= shots; i++) {
      st.pendingStrikes.push({
        id: st.nextStrikeId++,
        executeTick: tick + i * 3,
        castId,
        sourceSkillId: 'spitfire_e',
        segmentIndex: i,
        label: `CP06 · 远程狙击 (${i + 1}/17)`,
        targetUid: target.uid,
        retargetIfDead: true,
        x: target.x,
        y: target.y,
        z: 0,
        radiusPx: 95,
        damage: Math.max(1, mainDamage),
        poiseDamage: 4,
        element: st.spitfireLoadedElem && st.spitfireLoadedElem !== 'neutral' ? st.spitfireLoadedElem : null,
        countsAsDirectHit: true,
        facing: p.facing,
        tag: 'CP06',
      });
    }
  }
}

export function tickGunnerState(st: ProfessionRuntimeState, ctx: ProfessionEngineCallbacks): void {
  const { player: p, tick, enemies } = ctx;
  const jobId = effectiveBehaviorJobId(ctx);

  if (jobId === 'spitfire') {
    if (p.z === 0) {
      st.spitfireAirUsedA = false;
      st.spitfireAirUsedS = false;
      st.spitfireAirUsedD = false;
      st.spitfireAirHangTicksUsed = 0;
    }
    if (
      ctx.weaponRules >= 36 &&
      st.spitfireLoadedElem !== null &&
      !p.buffs.some((b) => (b.id === 'buff_spitfire' || b.id === 'voy_flag_scout_G') && b.remainingTicks > 0)
    ) {
      st.spitfireLoadedElem = null;
    }
  }

  if (jobId === 'launcher' && st.launcherSatelliteUid !== null) {
    const tgt = enemies.find((e) => e.uid === st.launcherSatelliteUid);
    if (!tgt || tgt.hp <= 0 || tick > st.launcherSatelliteExpires) {
      st.launcherSatelliteUid = null;
      st.launcherSatelliteExpires = 0;
    }
  }

  if (jobId !== 'ranger') return;

  if (p.state === 'idle' && !p.activeSkill && tick > st.rgStylishWindowUntil) {
    st.rgStylishChainCount = 0;
    st.rgStylishSourceCat = null;
  }

  if(st.rgFlight&&tick>st.rgFlight.end)st.rgFlight=undefined;
  if (st.rgGunhawk) {
    const hardDisabled =
      p.hp <= 0 ||
      p.state === 'hitstun' ||
      p.state === 'airborne' ||
      p.state === 'downed' ||
      enemies.every((e) => e.hp <= 0);
    if (hardDisabled) {
      st.rgGunhawk = null;
      return;
    }
    if (st.rgGunhawk.autoCatchFirst && st.rgGunhawk.phase === 1 && tick >= st.rgGunhawk.returnTick) {
      if (st.rgGunhawk.baseDamage <= 0) {
        st.rgGunhawk = null;
      } else {
        launchNextGunhawkPhase(st, ctx, 'cp05_auto');
      }
      return;
    }
    if (tick > st.rgGunhawk.catchEndTick) {
      st.rgGunhawk = null;
    }
  }
}
