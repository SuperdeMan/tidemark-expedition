import { caption } from './displayNames';
import {CURRENT_WEAPON_RULES,type ClassId,type WeaponRules} from './types';
import {isNewAntonGear} from './antonEquipment';
import { SeededPRNG } from './rng';
import { isRaidFlipGear } from './gearSources';
import type { GearTemplate, OwnedGearInstance, PendingClearSettlement, PlayerCampaignProfile } from './progression';
import { JOB_LABELS_CN, hydrateProfileDefaults, instantiateGear } from './progression';

export const ANTON_RAID_TIME_LIMIT_SEC = 1200; // 20-minute global tactical raid timer!

export type AntonRaidPhase = 'phase1_intercept' | 'phase2_annihilate' | 'victory' | 'failed';
export type AntonZoneId =
  | 'anton_black_smoke'
  | 'anton_cannon_battleground'
  | 'anton_leg_pillar'
  | 'anton_energy_block'
  | 'anton_black_volcano'
  | 'anton_heart';

export type AntonTacticalOrder = 'reinforce_garrison' | 'war_cry_buff' | 'cannon_barrage';

export interface AntonRaidFlipReward {
  antonSoulFragments: number;
  goldGain: number;
  bonusEpic: OwnedGearInstance | null;
  bonusCardId: string | null;
  summary: string;
}

export const squadRoles={
  nen_master:caption("灵息守护 · 每战少损 3% 稳定度"),
  crusader:'紧急救援 · 首次低于 35% 时恢复 30%',
  soul_bender:'阵地侦察 · 阻截阶段每战节省 8 秒',
  launcher:'远程炮击 · 转阶段时火山罩降低 50%',
} as const;
export type SquadMember=keyof typeof squadRoles;
export function squadRoster(list:readonly ClassId[]=[]):SquadMember[]{
  return [...new Set(list)].filter((id):id is SquadMember=>Object.hasOwn(squadRoles,id)).slice(0,2);
}
export function squadDrain(power:number,roster:readonly SquadMember[]=[]){
  return Math.max(8,28-Math.floor(power/5))-(roster.includes('nen_master') ? 3 : 0);
}

export interface AntonRaidSession {
  /** Frozen on deployment. Old raids keep the previous AI rules. */
  squad?:SquadMember[];
  rescued?:boolean;
  raidId: string;
  phase: AntonRaidPhase;
  remainingSec: number;
  smokeClears: number;         // Need 2 to break smoke & unlock Leg Pillar
  legClears: number;           // Need 2 to complete Phase 1 Intercept!
  garrisonStability: number;   // 0 .. 100 (held by AI Garrison Squad: Royal Guard Vaughn or Explorer Squad)
  garrisonSquadLabel: string;
  garrisonDefensePower: number;
  volcanoBarrierPct: number;   // 100 -> 0 (dropped by Energy Block)
  volcanoCleared: boolean;
  heartCleared: boolean;
  tacticalOrdersRemaining: number;
  nextSortieDamageBonusPct: number;
  activeDamageBonusPct?: number;
  activeZoneId?: AntonZoneId | null;
  activeRunId?: string | null;
  /** R17: Raid-scoped frozen Crystal Contract (charged ONCE per raidId, preserved across zone switches & cold restarts!). */
  frozenContract?: import('./crystalContract').FrozenCrystalContract | null;
  aiLog: string[];
  flipReward: AntonRaidFlipReward | null;
}

export function canStartRaid(profile: PlayerCampaignProfile): boolean {
  return profile.level >= 85 && profile.clearedDungeons.includes('ps_grandine');
}

// Settlement and the raid advance must share the same candidate profile and disk commit.
// Stale or practice rewards still pay their own stage loot, never the current raid.
export function applyRaidSettlement(profile: PlayerCampaignProfile, reward: PendingClearSettlement) {
  const session = profile.activeAntonRaid;
  const zone = session?.activeZoneId;
  if (!session || !zone || reward.characterId !== profile.characterId ||
      reward.raidId !== session.raidId || session.activeRunId !== reward.runId ||
      zone !== reward.dungeonId || zone !== reward.antonZoneId ||
      !isAntonZoneOpen(session, zone).open ||
      (zone === 'anton_heart' && !reward.preRolledAntonFlip)) return;
  const result = recordAntonZoneClear(session, zone, reward.antonElapsedSec ?? 0,
    profile, [], 0, reward.preRolledAntonFlip);
  session.activeRunId = session.activeZoneId = null;
  return result.logEntry;
}

/** Initialize a fresh 20-minute Anton Dual-Squad Tactical Raid Campaign! */
export function createAntonRaidSession(profile: PlayerCampaignProfile): AntonRaidSession {
  hydrateProfileDefaults(profile);
  const assigned = squadRoster(profile.explorerGarrisonSquad);
  const garrisonSquadLabel =
    assigned.length > 0
      ? `冒险团副队 (${assigned.map((cid) => JOB_LABELS_CN[cid].base).join(' + ')})`
      : caption("皇都赤砾守护小队 (免费契约AI副队)");
  const garrisonDefensePower = 65 + assigned.length * 18;

  return {
    raidId: `anton_raid_${Date.now()}`,
    phase: 'phase1_intercept',
    remainingSec: ANTON_RAID_TIME_LIMIT_SEC,
    smokeClears: 0,
    legClears: 0,
    garrisonStability: 100,
    garrisonSquadLabel,
    squad:assigned,
    garrisonDefensePower,
    volcanoBarrierPct: 100,
    volcanoCleared: false,
    heartCleared: false,
    tacticalOrdersRemaining: 3,
    nextSortieDamageBonusPct: 0,
    aiLog: [
      `${caption("[00:00] 烬背巨兽 20 分钟双编队攻坚启动！AI守备副队【")}${garrisonSquadLabel}${caption("】已进驻舰炮与震波防线。")}`,
      caption("[战略] 第一阶段(阻截)：通关「黑雾涌口 ×2」解除结界 → 攻克「撑天石柱 ×2」完成阻截！"),
    ],
    flipReward: null,
  };
}

/** Check whether a raid zone is currently open for player sortie. */
export function isAntonZoneOpen(
  session: AntonRaidSession,
  zoneId: AntonZoneId
): { open: boolean; reason?: string } {
  if (session.phase === 'victory') return { open: false, reason: caption("本次烬背攻坚已圆满通关") };
  if (session.phase === 'failed') return { open: false, reason: '攻坚已超时失败，请重新发起攻坚' };

  if (session.phase === 'phase1_intercept') {
    if (zoneId === 'anton_black_smoke') return { open: true };
    if (zoneId === 'anton_cannon_battleground') return { open: true };
    if (zoneId === 'anton_leg_pillar') {
      if (session.smokeClears < 2) {
        return { open: false, reason: `${caption("需先通关黑雾涌口 (")}${session.smokeClears}/2)` };
      }
      return { open: true };
    }
    return { open: false, reason: '需先完成第一阶段阻截 (黑雾×2 → 擎天×2) 才开启灭杀阶段' };
  }

  // Phase 2: Annihilate
  if (zoneId === 'anton_energy_block') return { open: true };
  if (zoneId === 'anton_black_volcano') {
    if (session.volcanoBarrierPct > 0) {
      return { open: false, reason: `火山能量罩仍余 ${session.volcanoBarrierPct}${caption("%，请先通关断流之战")}` };
    }
    return { open: true };
  }
  if (zoneId === 'anton_heart') {
    if (!session.volcanoCleared) {
      return { open: false, reason: caption("需先在黑脊火山击溃火山主宰诺焰才可直捣烬背之心") };
    }
    return { open: true };
  }
  return { open: false, reason: caption("当前已进入第二阶段灭杀，请攻打断流之战 / 黑脊火山 / 心脏") };
}

/** Both the sandtable and the transaction use this exact, capped change. */
export function previewAntonOrder(session: AntonRaidSession, order: AntonTacticalOrder) {
  const {phase, tacticalOrdersRemaining, garrisonStability, nextSortieDamageBonusPct, volcanoBarrierPct, smokeClears} = session;
  const blocked = phase === 'failed' || phase === 'victory' ? '攻坚已结束'
    : tacticalOrdersRemaining <= 0 ? '指令已用尽' : '';
  switch (order) {
    case 'reinforce_garrison':
      return {name:'增援防线', key:'garrisonStability', value:Math.min(100, garrisonStability + 35),
        reason:blocked || (garrisonStability >= 100 ? '防线已满' : ''),
        effect:'稳定度 +' + Math.min(35,100-garrisonStability) + '%'} as const;
    case 'war_cry_buff':
      return {name:'全军斗神', key:'nextSortieDamageBonusPct', value:Math.min(30, nextSortieDamageBonusPct + 15),
        reason:blocked || (nextSortieDamageBonusPct >= 30 ? '技攻已满 +30%' : ''),
        effect:'下次出击技攻 +' + Math.min(15,30-nextSortieDamageBonusPct) + '%'} as const;
    case 'cannon_barrage':
      if (phase === 'phase2_annihilate') {
        return {name:'皇都主炮齐射', key:'volcanoBarrierPct', value:Math.max(0,volcanoBarrierPct - 50),
          reason:blocked || (session.volcanoCleared ? '火山已攻破' : volcanoBarrierPct <= 0 ? '火山罩已解除' : ''),
          effect:'火山罩 −' + Math.min(50,volcanoBarrierPct) + '%'} as const;
      }
      return {name:'皇都主炮齐射', key:'smokeClears', value:Math.min(2,smokeClears + 1),
        reason:blocked || (smokeClears >= 2 ? '黑雾已清 2/2' : ''), effect:'黑雾进度 +1'} as const;
  }
}

export function useAntonTacticalOrder(session: AntonRaidSession, order: AntonTacticalOrder) {
  const plan = previewAntonOrder(session, order);
  if (plan.reason) return {ok:false, message:plan.reason};
  session[plan.key] = plan.value;
  session.tacticalOrdersRemaining--;
  const message = plan.name + ' · ' + plan.effect + '，剩余指令 ' + session.tacticalOrdersRemaining + '/3';
  session.aiLog.unshift(message);
  return {ok:true, message};
}

/** Record clearing an Anton Raid zone, tick AI Garrison Squad turn, and settle Phase 2 Victory Flips! */
/**
 * P0-06: Deterministically pre-roll Anton Heart final raid golden flip from the run's LootPRNG
 * at the exact tick Anton's Heart dies (never re-rolled from Date.now() at redeem click!).
 */
export function preRollAntonHeartFlip(
  lootRng: SeededPRNG,
  gearPool: GearTemplate[],
  runId: string,
  rules: WeaponRules = CURRENT_WEAPON_RULES,
): AntonRaidFlipReward {
  const antonSoulFragments = lootRng.nextInt(6, 9);
  const goldGain = 350000;
  const raidEpicPool = gearPool.filter(
    (g) => isRaidFlipGear(g.id) && (rules>=23 || !isNewAntonGear(g.id))
  );
  let bonusEpic: OwnedGearInstance | null = null;
  if (raidEpicPool.length > 0 && lootRng.chance(0.32)) {
    // Reserve half of the epic rolls for accessories regardless of how many weapon types exist.
    const family=rules>=23 ? lootRng.chance(.5)?'accessory':'weapon' : null;
    const candidates=family ? raidEpicPool.filter(g=>g.slot===family) : raidEpicPool;
    const pool=candidates.length?candidates:raidEpicPool;
    const tpl = pool[lootRng.nextInt(0, pool.length - 1)];
    bonusEpic = instantiateGear(tpl, `anton_flip_${runId}_${tpl.id}`);
  }
  const bonusCardId = lootRng.chance(0.28) ? 'card_anton_heart' : null;
  return {
    antonSoulFragments,
    goldGain,
    bonusEpic,
    bonusCardId,
    summary: `金牌翻牌！红豆 ×${antonSoulFragments} · 金币 +${goldGain.toLocaleString()}${
      bonusEpic ? ` · ★ 闪出【${bonusEpic.name}】！` : ''
    }${bonusCardId ? caption(" · ★ 烬背之心宝珠 +1！") : ''}`,
  };
}

export function recordAntonZoneClear(
  session: AntonRaidSession,
  zoneId: AntonZoneId,
  elapsedSecInput: number,
  profile: PlayerCampaignProfile,
  gearPool: GearTemplate[],
  seed = 20261209,
  preRolledFlip?: AntonRaidFlipReward | null
): {
  phaseChanged: boolean;
  victoryFlip: AntonRaidFlipReward | null;
  logEntry: string;
} {
  hydrateProfileDefaults(profile);
  const scout=session.phase==='phase1_intercept' && session.squad?.includes('soul_bender');
  const rawSeconds=Math.max(1,Math.ceil(elapsedSecInput));
  const elapsedSec=scout?Math.max(1,rawSeconds-8):rawSeconds;
  if(elapsedSec<rawSeconds)session.aiLog.unshift('阵地侦察 · 节省 '+(rawSeconds-elapsedSec)+' 秒');
  session.remainingSec = Math.max(0, session.remainingSec - elapsedSec);
  // Orders issued after a gate was saved belong to the next sortie.
  session.nextSortieDamageBonusPct = Math.max(0, session.nextSortieDamageBonusPct -
    (session.activeDamageBonusPct ?? session.nextSortieDamageBonusPct));
  session.activeDamageBonusPct = undefined;

  if (session.remainingSec <= 0) {
    session.phase = 'failed';
    const failMsg = caption("攻坚倒计时归零，烬背巨兽能量完全爆发，本次攻坚失败！");
    session.aiLog.unshift(failMsg);
    return { phaseChanged: true, victoryFlip: null, logEntry: failMsg };
  }

  let phaseChanged = false;
  let logEntry = '';

  // AI Garrison Squad autonomous turn
  if (zoneId === 'anton_cannon_battleground') {
    session.garrisonStability = Math.min(100, session.garrisonStability + 45);
    logEntry = `主控小队驰援舰炮/震撼成功！防线稳定度恢复至 ${session.garrisonStability}% (+3 红豆)。`;
    profile.materials.antonSoulFragments = (profile.materials.antonSoulFragments ?? 0) + 3;
  } else {
    const drain = squadDrain(session.garrisonDefensePower,session.squad);
    session.garrisonStability = Math.max(0, session.garrisonStability - drain);
    if(session.garrisonStability<35 && session.squad?.includes('crusader') && !session.rescued){
      session.rescued=true;
      session.garrisonStability+=30;
      session.aiLog.unshift('紧急救援 · 防线稳定度恢复 30%，本场已使用');
    }
    if (session.garrisonStability <= 0) {
      // Garrison breached: energy rebounds slightly, never instant-wipes player unfairly!
      session.garrisonStability = 55;
      if (session.phase === 'phase1_intercept' && session.legClears > 0) {
        session.legClears = Math.max(0, session.legClears - 1);
      } else if (session.phase === 'phase2_annihilate') {
        session.volcanoBarrierPct = Math.min(100, session.volcanoBarrierPct + 50);
      }
      session.aiLog.unshift(
        caption("[警报] 舰炮/震撼一度失守！AI副队紧急重整防线 (稳定度回稳至 55%)，烬背巨兽能量略有回弹。")
      );
    } else {
      session.aiLog.unshift(
        `[AI副队战报] ${session.garrisonSquadLabel}成功阻截舰炮/震撼兽潮（当前防线稳定度 ${session.garrisonStability}%）。`
      );
    }
  }

  if (zoneId === 'anton_black_smoke') {
    session.smokeClears = Math.min(2, session.smokeClears + 1);
    logEntry = `${caption("黑雾涌口通关 (")}${session.smokeClears}/2)！${
      session.smokeClears >= 2 ? caption("撑天石柱入口已全面开启！") : caption("还需再清 1 次黑雾解锁撑天石柱。")
    }`;
  } else if (zoneId === 'anton_leg_pillar') {
    session.legClears = Math.min(2, session.legClears + 1);
    if (session.legClears >= 2 && session.phase === 'phase1_intercept') {
      session.phase = 'phase2_annihilate';
      if(session.squad?.includes('launcher') && session.volcanoBarrierPct>0){
        const removed=Math.min(50,session.volcanoBarrierPct);
        session.volcanoBarrierPct-=removed;
        session.aiLog.unshift('远程炮击 · 火山罩降低 '+removed+'%');
      }
      phaseChanged = true;
      logEntry = `${caption("★ 撑天石柱 (")}${session.legClears}${caption("/2) 攻破！第一阶段【阻截烬背巨兽】大获全胜 → 进入第二阶段【灭杀烬背巨兽】！")}`;
    } else {
      logEntry = `${caption("撑天石柱通关 (")}${session.legClears}/2)！再攻克 1 次擎天即可转入灭杀阶段。`;
    }
  } else if (zoneId === 'anton_energy_block') {
    session.volcanoBarrierPct = 0;
    logEntry = caption("断流之战通关！赫铠击溃，黑脊火山保护罩已归零 (0%)，可直攻火山主宰诺焰！");
  } else if (zoneId === 'anton_black_volcano') {
    session.volcanoCleared = true;
    logEntry = caption("★ 黑脊火山通关！火山主宰诺焰伏诛，【烬背之心】最终掏心战已开启！");
  } else if (zoneId === 'anton_heart') {
    session.heartCleared = true;
    session.phase = 'victory';
    session.activeZoneId = null;
    phaseChanged = true;
    profile.antonRaidClears = (profile.antonRaidClears ?? 0) + 1;
    if (!profile.worldMilestones.includes('anton_raid_cleared')) {
      profile.worldMilestones.push('anton_raid_cleared');
    }

    const flip: AntonRaidFlipReward =
      preRolledFlip ??
      preRollAntonHeartFlip(
        new SeededPRNG(seed ^ (profile.antonRaidClears * 7919)),
        gearPool,
        `${session.raidId}_c${profile.antonRaidClears}`
      );
    profile.materials.antonSoulFragments =
      (profile.materials.antonSoulFragments ?? 0) + flip.antonSoulFragments;
    profile.materials.gold += flip.goldGain;
    if (flip.bonusEpic) {
      if (!profile.inventory.some((g) => g.uid === flip.bonusEpic!.uid)) {
        profile.inventory.push(flip.bonusEpic);
      }
      if (!profile.epicEncyclopediaUnlocked!.includes(flip.bonusEpic.templateId)) {
        profile.epicEncyclopediaUnlocked!.push(flip.bonusEpic.templateId);
      }
    }
    if (flip.bonusCardId) {
      profile.ownedCards[flip.bonusCardId] = (profile.ownedCards[flip.bonusCardId] ?? 0) + 1;
    }
    session.flipReward = flip;
    logEntry = `${caption("★★★ 烬背之心已被轰碎！第七使徒讨伐成功 — ")}${flip.summary}`;
    session.aiLog.unshift(logEntry);
    return { phaseChanged, victoryFlip: flip, logEntry };
  }

  if (logEntry) session.aiLog.unshift(logEntry);
  if (session.aiLog.length > 24) session.aiLog.length = 24;
  return { phaseChanged, victoryFlip: null, logEntry };
}
