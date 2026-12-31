import { caption } from '@core/displayNames';
import { formatTicksSeconds } from './statusTime';
import React from 'react';
import {
  RESOURCE_V36_NAMES,
  chargeMethod,
  TACTICS_V36,
  clamp,
  formatVoyageClassTitle,
  normalizeLockedManualSkillId,
  isVoyage,
  voyages,
  type DisplayTitleMode,
  type EnemyStatusBuildupEntry,
  type ProtectionVisualSnapshot,
  type ResourceV36,
  type StatusType,
  type V35ClassMechanicSnapshot,
} from '@core/index';
import './v35-hud.css';

export interface BossBuildupHudItem {
  readonly status: StatusType;
  readonly label: string;
  readonly color: string;
  readonly value: number;
  readonly threshold: number;
  readonly pct: number;
}

export type V35ClassWidgetModel =
  | {
      readonly kind: 'elven_chain';
      readonly step: number;
      readonly bonusPct: number;
      readonly windowTicks: number;
      readonly cursor: number;
      readonly sweetMin: number;
      readonly sweetMax: number;
      readonly inSweetSpot: boolean;
    }
  | {
      readonly kind: 'dark_knight';
      readonly stage: number;
      readonly multPct: number;
      readonly windowTicks: number;
      readonly windowPct: number;
    }
  | {
      readonly kind: 'rogue';
      readonly stars: number;
      readonly hitEndReady: boolean;
    }
  | {
      readonly kind: 'sword_master';
      readonly element: 'ice' | 'fire' | 'light' | 'dark';
      readonly elementLabel: string;
      readonly elementColor: string;
      readonly charges: number;
      readonly maxCharges: number;
    }
  | {
      readonly kind: 'vanguard';
      readonly charges: number;
      readonly maxCharges: number;
    }
  | {
      readonly kind: 'vagabond';
      readonly stacks: number;
    }
  | {
      readonly kind: 'kunoichi';
      readonly chargePct: number;
      readonly recordedCount: number;
      readonly maxRecorded: number;
    }
  | {
      readonly kind: 'monk';
      readonly stance: 'ducking' | 'swaying';
      readonly stanceLabel: string;
      readonly ticks: number;
    }
  | {
      readonly kind: 'voyage';
      readonly jobId: string;
      readonly classTitle: string;
      readonly resource: ResourceV36;
      readonly label: string;
      readonly value: number;
      readonly capacity: number;
      readonly isFull: boolean;
      readonly tacticLabel: string;
      readonly tacticHint: string;
      readonly releaseHint: string;
      readonly feedback?: string;
      readonly soulMetricLabel?: string;
      readonly soulMetricValue?: number;
      readonly soulMetricMax?: number;
    };

export interface V35ClassHudModel {
  readonly bossBuildup: readonly BossBuildupHudItem[];
  readonly quickReboundCdSec: string | null;
  readonly quickReboundInvulnSec: string | null;
  readonly leap: {
    readonly visible: boolean;
    readonly active: boolean;
    readonly remainingSec: string | null;
    readonly cooldownSec: string | null;
  };
  readonly worldToy: {
    readonly count: number;
    readonly cooldownSec: string | null;
    readonly immunitySec: string | null;
    readonly disabled: boolean;
    readonly blockedByRule: boolean;
    readonly ready: boolean;
  };
  readonly classWidget: V35ClassWidgetModel | null;
  readonly hasVisibleContent: boolean;
}

export interface DuelProtectionRatios {
  readonly airPct: number;
  readonly standPct: number;
  readonly airRawPct: number;
  readonly standRawPct: number;
  readonly airTriggered: boolean;
  readonly standTriggered: boolean;
}

const STATUS_BUILDUP_META: Readonly<Record<StatusType, { readonly label: string; readonly color: string }>> = {
  freeze: { label: '冰冻', color: '#5ccdff' },
  stun: { label: '眩晕', color: '#ffe44d' },
  petrify: { label: '石化', color: '#b4bac8' },
  sleep: { label: '睡眠', color: '#b794ff' },
  immobilize: { label: '束缚', color: '#f0ad58' },
  bleeding: { label: '出血', color: '#ff5c70' },
  burn: { label: '灼烧', color: '#ff8c42' },
  poison: { label: '中毒', color: '#76e043' },
  electrocution: { label: '感电', color: '#ffe066' },
  blind: { label: '失明', color: '#9a70ff' },
  slow: { label: '减速', color: '#6ec4ff' },
  curse: { label: '诅咒', color: '#c77dff' },
  confusion: { label: '混乱', color: '#e866d9' },
};

const SWORD_MASTER_ELEM_META: Readonly<
  Record<'ice' | 'fire' | 'light' | 'dark', { readonly label: string; readonly color: string }>
> = {
  ice: { label: '冰剑', color: '#62d8ff' },
  fire: { label: '火剑', color: '#ff7033' },
  light: { label: '光剑', color: '#ffe45e' },
  dark: { label: '暗剑', color: '#c27dff' },
};

export { formatTicksSeconds } from './statusTime';
/** Toggle a single skill ID inside `PlayOptions.lockedManualSkills` cleanly without mutating the source array. */
export function toggleLockedManualSkill(
  current: readonly string[] | undefined,
  skillId: string,
): string[] {
  const id = skillId.trim();
  const base = Array.isArray(current) ? current.filter((x) => typeof x === 'string' && x.trim().length > 0) : [];
  if (!id) return [...base];
  const same = (x:string) => normalizeLockedManualSkillId(x) === normalizeLockedManualSkillId(id);
  if (base.some(same)) return base.filter(x=>!same(x));
  return [...base, id];
}

/** Pure LocalDuel protection gauge ratios (vs 18% floating / 22% standing symmetric thresholds). */
export function computeDuelProtectionRatios(
  fighter: {
    readonly maxHp: number;
    readonly airComboDamage: number;
    readonly standingComboDamage: number;
    readonly airHitsAfterCap?: number;
    readonly floatingImmunityTicks?: number;
    readonly forcedKnockdownActive?: boolean;
  },
  thresholds: { readonly floatingCapRatio?: number; readonly standingCapRatio?: number } = {},
): DuelProtectionRatios {
  const maxHp = Math.max(1, fighter.maxHp);
  const floatCap = thresholds.floatingCapRatio ?? 0.18;
  const standCap = thresholds.standingCapRatio ?? 0.22;
  const airRaw = fighter.airComboDamage / maxHp;
  const standRaw = fighter.standingComboDamage / maxHp;
  return {
    airPct: clamp(airRaw / Math.max(0.01, floatCap), 0, 1),
    standPct: clamp(standRaw / Math.max(0.01, standCap), 0, 1),
    airRawPct: Math.round(airRaw * 100),
    standRawPct: Math.round(standRaw * 100),
    airTriggered: Boolean((fighter.airHitsAfterCap ?? 0) > 0 || (fighter.floatingImmunityTicks ?? 0) > 0 || airRaw >= floatCap),
    standTriggered: Boolean(fighter.forcedKnockdownActive || standRaw >= standCap),
  };
}

export function buildBossBuildupItems(
  entries: readonly EnemyStatusBuildupEntry[] | undefined,
): BossBuildupHudItem[] {
  if (!entries || entries.length === 0) return [];
  const out: BossBuildupHudItem[] = [];
  for (const e of entries) {
    if (e.value <= 0) continue;
    const threshold = Math.max(1, e.threshold || 100);
    const meta = STATUS_BUILDUP_META[e.status] ?? { label: e.status, color: '#8cf0ff' };
    const pct = Math.round(clamp(e.value / threshold, 0, 1) * 100);
    out.push({
      status: e.status,
      label: meta.label,
      color: meta.color,
      value: Math.round(e.value),
      threshold,
      pct,
    });
  }
  return out;
}

/** Pure headless view-model builder for V35 class mechanics, Boss buildup, Leap, Quick Rebound CD & World Toy. */
export function buildV35ClassHudModel(params: {
  readonly jobId: string;
  readonly mechanic: V35ClassMechanicSnapshot;
  readonly protection?: ProtectionVisualSnapshot | null;
  readonly enemyBuildup?: readonly EnemyStatusBuildupEntry[];
  readonly disableWorldToy?: boolean;
  readonly displayTitleMode?: DisplayTitleMode;
}): V35ClassHudModel {
  const { jobId, mechanic, protection, enemyBuildup, disableWorldToy = false, displayTitleMode = 'dual' } = params;
  const bossBuildup = buildBossBuildupItems(enemyBuildup);

  const invulnTicks = protection?.quickReboundInvulnRemainingTicks ?? 0;
  const qrCdTicks = protection?.quickReboundCdTicks ?? 0;
  const quickReboundInvulnSec = invulnTicks > 0 ? formatTicksSeconds(invulnTicks) : null;
  const quickReboundCdSec = invulnTicks <= 0 && qrCdTicks > 0 ? formatTicksSeconds(qrCdTicks) : null;

  const leapActive = mechanic.leapRemainingTicks > 0;
  const leapVisible = leapActive || mechanic.leapCooldownTicks > 0;
  const leap = {
    visible: leapVisible,
    active: leapActive,
    remainingSec: leapActive ? formatTicksSeconds(mechanic.leapRemainingTicks) : null,
    cooldownSec: !leapActive && mechanic.leapCooldownTicks > 0 ? formatTicksSeconds(mechanic.leapCooldownTicks) : null,
  };

  const toyCount = Math.max(0, mechanic.worldToyCount ?? 0);
  const toyCdTicks = Math.max(0, mechanic.worldToyCooldownTicks ?? 0);
  const immunityTicks = Math.max(0, mechanic.cleanseImmunityTicks ?? 0);
  const worldToy = {
    count: toyCount,
    cooldownSec: toyCdTicks > 0 ? formatTicksSeconds(toyCdTicks) : null,
    immunitySec: immunityTicks > 0 ? formatTicksSeconds(immunityTicks) : null,
    disabled: disableWorldToy || toyCount <= 0 || toyCdTicks > 0,
    blockedByRule: disableWorldToy,
    ready: !disableWorldToy && toyCount > 0 && toyCdTicks <= 0,
  };

  let classWidget: V35ClassWidgetModel | null = null;
  if (jobId === 'elven_knight' && ((mechanic.elvenChainWindowTicks ?? 0) > 0 || (mechanic.elvenChainStep ?? 0) > 0)) {
    const step = clamp(mechanic.elvenChainStep ?? 0, 0, 6);
    const cursor = clamp(mechanic.elvenChainCursor ?? 0, 0, 1);
    const sweetMin = clamp(mechanic.elvenChainSweetMin ?? 0.35, 0, 1);
    const sweetMax = clamp(mechanic.elvenChainSweetMax ?? 0.72, sweetMin, 1);
    classWidget = {
      kind: 'elven_chain',
      step,
      bonusPct: step * 15,
      windowTicks: Math.max(0, mechanic.elvenChainWindowTicks ?? 0),
      cursor,
      sweetMin,
      sweetMax,
      inSweetSpot: (mechanic.elvenChainWindowTicks ?? 0) > 0 && cursor >= sweetMin && cursor <= sweetMax,
    };
  } else if (jobId === 'dark_knight' && ((mechanic.darkKnightStage ?? 0) > 0 || (mechanic.darkKnightWindowTicks ?? 0) > 0)) {
    const stage = clamp(mechanic.darkKnightStage ?? 0, 0, 6);
    const mult = mechanic.darkKnightStageMult ?? (1 + Math.max(0, stage - 1) * 0.2);
    const windowTicks = Math.max(0, mechanic.darkKnightWindowTicks ?? 0);
    classWidget = {
      kind: 'dark_knight',
      stage,
      multPct: Math.round(mult * 100),
      windowTicks,
      windowPct: Math.round(clamp(windowTicks / 75, 0, 1) * 100),
    };
  } else if (jobId === 'rogue' && ((mechanic.rogueComboStars ?? 0) > 0 || Boolean(mechanic.rogueHitEndReady))) {
    classWidget = {
      kind: 'rogue',
      stars: clamp(mechanic.rogueComboStars ?? 0, 0, 5),
      hitEndReady: Boolean(mechanic.rogueHitEndReady),
    };
  } else if (
    jobId === 'sword_master' &&
    (mechanic.swordMasterElement !== undefined || mechanic.swordMasterCancelCharges !== undefined)
  ) {
    const element = mechanic.swordMasterElement ?? 'ice';
    const meta = SWORD_MASTER_ELEM_META[element];
    classWidget = {
      kind: 'sword_master',
      element,
      elementLabel: meta.label,
      elementColor: meta.color,
      charges: clamp(mechanic.swordMasterCancelCharges ?? 0, 0, mechanic.swordMasterCancelMax ?? 5),
      maxCharges: Math.max(1, mechanic.swordMasterCancelMax ?? 5),
    };
  } else if (jobId === 'vanguard' && mechanic.vanguardImpactCharges !== undefined) {
    classWidget = {
      kind: 'vanguard',
      charges: clamp(mechanic.vanguardImpactCharges, 0, mechanic.vanguardImpactMax ?? 3),
      maxCharges: Math.max(1, mechanic.vanguardImpactMax ?? 3),
    };
  } else if (jobId === 'vagabond' && (mechanic.vagabondQiStacks ?? 0) > 0) {
    classWidget = {
      kind: 'vagabond',
      stacks: clamp(mechanic.vagabondQiStacks ?? 0, 0, 5),
    };
  } else if (
    jobId === 'kunoichi' &&
    ((mechanic.kunoichiSealChargeRatio ?? 0) > 0 || (mechanic.kunoichiRecordedCount ?? 0) > 0)
  ) {
    classWidget = {
      kind: 'kunoichi',
      chargePct: Math.round(clamp(mechanic.kunoichiSealChargeRatio ?? 0, 0, 1) * 100),
      recordedCount: clamp(mechanic.kunoichiRecordedCount ?? 0, 0, 6),
      maxRecorded: 6,
    };
  } else if (jobId === 'monk' && mechanic.monkStance !== 'none' && mechanic.monkStanceTicks > 0) {
    classWidget = {
      kind: 'monk',
      stance: mechanic.monkStance,
      stanceLabel: mechanic.monkStance === 'ducking' ? '俯冲' : '摆动',
      ticks: mechanic.monkStanceTicks,
    };
  } else if (isVoyage(jobId)) {
    const sh = voyages[jobId];
    const m = mechanic.voyageMeter;
    const resource = (m?.resource ?? sh.resourceV36) as ResourceV36;
    const capacity = Math.max(1, m?.capacity ?? sh.capacity);
    const value = clamp(m?.value ?? 0, 0, capacity);
    const tactic = TACTICS_V36[resource] ?? TACTICS_V36[sh.resource];
    const isFull = Boolean(m ? m.isFull : value >= capacity);
    classWidget = {
      kind: 'voyage',
      jobId,
      classTitle: formatVoyageClassTitle(jobId, displayTitleMode, sh.name),
      resource,
      label: m?.label ?? RESOURCE_V36_NAMES[resource] ?? RESOURCE_V36_NAMES[sh.resource],
      value,
      capacity,
      isFull,
      tacticLabel: m?.tacticLabel ?? tactic.label,
      tacticHint: `D ${m?.tacticLabel ?? tactic.label}`,
      releaseHint: 'E/R/T/Y 解放',
      ...(m?.feedback ? { feedback: m.feedback } : {}),
      ...(m?.soulMetricLabel !== undefined
        ? {
            soulMetricLabel: m.soulMetricLabel,
            soulMetricValue: m.soulMetricValue ?? 0,
            soulMetricMax: m.soulMetricMax ?? 1,
          }
        : {}),
    };
  }

  const hasVisibleContent = Boolean(
    bossBuildup.length > 0 ||
      classWidget !== null ||
      leap.visible ||
      quickReboundCdSec !== null ||
      quickReboundInvulnSec !== null ||
      worldToy.immunitySec !== null ||
      worldToy.cooldownSec !== null,
  );

  return {
    bossBuildup,
    quickReboundCdSec,
    quickReboundInvulnSec,
    leap,
    worldToy,
    classWidget,
    hasVisibleContent,
  };
}

export interface V35ClassHudProps {
  readonly jobId: string;
  readonly mechanic: V35ClassMechanicSnapshot;
  readonly protection?: ProtectionVisualSnapshot | null;
  readonly enemyBuildup?: readonly EnemyStatusBuildupEntry[];
  readonly disableWorldToy?: boolean;
  readonly showWorldToyButton?: boolean;
  readonly toyKeyInUse?: boolean;
  readonly displayTitleMode?: DisplayTitleMode;
  readonly keyLabel?: (slot:string)=>string;
  readonly placement: 'dojo' | 'dungeon';
  readonly onUseWorldToy?: () => void;
}

export const V35ClassHud: React.FC<V35ClassHudProps> = ({
  jobId,
  mechanic,
  protection,
  enemyBuildup,
  disableWorldToy = false,
  showWorldToyButton = false,
  toyKeyInUse = false,
  displayTitleMode = 'dual',
  placement,
  keyLabel=(key)=>key,
  onUseWorldToy,
}) => {
  const model = buildV35ClassHudModel({
    jobId,
    mechanic,
    protection,
    enemyBuildup,
    disableWorldToy,
    displayTitleMode,
  });

  if (!model.hasVisibleContent && !showWorldToyButton) {
    return null;
  }

  const w = model.classWidget;

  return (
    <div className="v35-hud-layer" data-placement={placement} data-testid="v35-class-hud">
      {model.bossBuildup.length > 0 && (
        <div className="v35-boss-buildup-strip" aria-label="领主异常蓄积槽">
          {model.bossBuildup.map((item) => (
            <div key={item.status} className="v35-buildup-pill" data-buildup-status={item.status}>
              <span className="v35-buildup-name" style={{ color: item.color }}>
                {item.label}
              </span>
              <div className="v35-buildup-track">
                <div
                  className="v35-buildup-fill"
                  style={{ width: `${item.pct}%`, background: item.color }}
                />
              </div>
              <span className="v35-buildup-val">
                {item.value}/{item.threshold} ({item.pct}%)
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="v35-mechanic-tray">
        {w?.kind === 'elven_chain' && (
          <div className="v35-widget-card" data-widget="elven_chain" aria-label={caption("盾剑追击节奏条")}>
            <span className="v35-widget-title">{caption("盾剑追击")}</span>
            <span className="v35-widget-badge">
              {w.step}C {w.bonusPct > 0 ? `+${w.bonusPct}%` : ''}
            </span>
            {w.windowTicks > 0 && (
              <div className="v35-elven-track">
                <div
                  className="v35-elven-sweet"
                  style={{
                    left: `${w.sweetMin * 100}%`,
                    width: `${Math.max(4, (w.sweetMax - w.sweetMin) * 100)}%`,
                  }}
                />
                <div
                  className="v35-elven-cursor"
                  data-sweet={w.inSweetSpot ? 'true' : 'false'}
                  style={{ left: `${w.cursor * 100}%` }}
                />
              </div>
            )}
          </div>
        )}

        {w?.kind === 'dark_knight' && (
          <div className="v35-widget-card" data-widget="dark_knight" aria-label={caption("隙时剑客连击槽")}>
            <span className="v35-widget-title">连击槽</span>
            <div className="v35-pip-row">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className={`v35-pip ${i < w.stage ? 'lit violet' : ''}`} />
              ))}
            </div>
            <span className="v35-widget-badge">{w.multPct}%</span>
            {w.windowTicks > 0 && (
              <div className="v35-mini-bar">
                <div className="v35-mini-bar-fill" style={{ width: `${w.windowPct}%` }} />
              </div>
            )}
          </div>
        )}

        {w?.kind === 'rogue' && (
          <div className="v35-widget-card" data-widget="rogue" aria-label={caption("夜刺客连击星")}>
            <span className="v35-widget-title">连击星</span>
            <div className="v35-stars">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className={`v35-star ${i < w.stars ? 'lit' : ''}`}>
                  ★
                </span>
              ))}
            </div>
            {w.hitEndReady && <span className="v35-hitend-ready">Hit End!</span>}
          </div>
        )}

        {w?.kind === 'sword_master' && (
          <div className="v35-widget-card" data-widget="sword_master" aria-label={caption('织锋剑士魔剑与柔化')}>
            <span className="v35-widget-badge" style={{ borderColor: w.elementColor, color: w.elementColor }}>
              {w.elementLabel}
            </span>
            <span className="v35-widget-title">柔化</span>
            <div className="v35-pip-row">
              {Array.from({ length: w.maxCharges }, (_, i) => (
                <span key={i} className={`v35-pip ${i < w.charges ? 'lit cyan' : ''}`} />
              ))}
            </div>
          </div>
        )}

        {w?.kind === 'vanguard' && (
          <div className="v35-widget-card" data-widget="vanguard" aria-label="战戟猛攻充能">
            <span className="v35-widget-title">战戟猛攻</span>
            <div className="v35-pip-row">
              {Array.from({ length: w.maxCharges }, (_, i) => (
                <span key={i} className={`v35-pip ${i < w.charges ? 'lit crimson' : ''}`} />
              ))}
            </div>
          </div>
        )}

        {w?.kind === 'vagabond' && (
          <div className="v35-widget-card" data-widget="vagabond" aria-label={caption("五息归一层数")}>
            <span className="v35-widget-title">{caption("五息归一")}</span>
            <div className="v35-pip-row">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className={`v35-pip ${i < w.stacks ? 'lit emerald' : ''}`} />
              ))}
            </div>
            <span className="v35-widget-badge">{w.stacks}层</span>
          </div>
        )}

        {w?.kind === 'kunoichi' && (
          <div className="v35-widget-card" data-widget="kunoichi" aria-label={caption("焰术结印与六道录招")}>
            <span className="v35-widget-title">结印</span>
            <div className="v35-mini-bar">
              <div className="v35-mini-bar-fill" style={{ width: `${w.chargePct}%` }} />
            </div>
            <span className="v35-widget-badge">
              六道 {w.recordedCount}/{w.maxRecorded}
            </span>
          </div>
        )}

        {w?.kind === 'monk' && (
          <div className="v35-widget-card" data-widget="monk" aria-label={caption("圣拳架势")}>
            <span className="v35-widget-badge" style={{ borderColor: '#62d8ff', color: '#8cf4ff' }}>
              {w.stanceLabel}
            </span>
            <span style={{ fontSize: 11, color: '#cfe8ff' }}>X/Z/A/S 派生 · C 取消</span>
          </div>
        )}

        {w?.kind === 'voyage' && (
          <div
            className={`v35-widget-card v35-voyage-card ${w.isFull ? 'full' : ''}`}
            data-widget="voyage"
            data-voyage-job={w.jobId}
            data-voyage-resource={w.resource}
            title={`${w.classTitle} · ${w.label}`}
            aria-label={`远航资源槽 · ${w.classTitle} · ${w.label}`}
          >
            <span className="v35-widget-title">{w.label}</span>
            <div className="v35-pip-row">
              {Array.from({ length: w.capacity }, (_, i) => (
                <span
                  key={i}
                  className={`v35-pip ${
                    i < w.value
                      ? w.resource === 'prism' || w.resource === 'guard'
                        ? 'lit cyan'
                        : w.resource === 'mark' || w.resource === 'swarm'
                          ? 'lit violet'
                          : w.resource === 'overheat'
                            ? 'lit crimson'
                            : w.resource === 'chorus'
                              ? 'lit emerald'
                              : 'lit'
                      : ''
                  }`}
                />
              ))}
            </div>
            <span className="v35-widget-badge">
              {w.value}/{w.capacity}
            </span>
            {w.soulMetricLabel !== undefined && (
              <span className="v35-widget-badge" data-testid="voyage-soul-metric">
                {w.soulMetricLabel} {w.soulMetricValue}/{w.soulMetricMax}
              </span>
            )}
            {w.isFull ? (
              <span className="v35-hitend-ready" data-testid="voyage-full-prompt">
                {keyLabel('D')} {w.tacticLabel} · {['E','R','T','Y'].map(keyLabel).join('/')} 解放
              </span>
            ) : (
              w.feedback ? <span className="v35-status-pill active">{w.feedback}</span> :
                isVoyage(jobId) && <span className="v35-meter-method">{chargeMethod(jobId,keyLabel,36)}</span>
            )}
          </div>
        )}

        {model.quickReboundInvulnSec && (
          <span className="v35-status-pill active" data-testid="qr-invuln-pill">
            受身无敌 {model.quickReboundInvulnSec}
          </span>
        )}

        {model.quickReboundCdSec && (
          <span className="v35-status-pill cd" data-testid="qr-cd-pill">
            受身 CD {model.quickReboundCdSec}
          </span>
        )}

        {model.leap.visible && (
          <span
            className={`v35-status-pill ${model.leap.active ? 'active' : 'cd'}`}
            data-testid="leap-pill"
          >
            {model.leap.active
              ? `跃翔 ${model.leap.remainingSec}`
              : `跃翔 CD ${model.leap.cooldownSec}`}
          </span>
        )}

        {model.worldToy.immunitySec && (
          <span className="v35-status-pill active" data-testid="toy-immunity-pill">
            异常免疫 {model.worldToy.immunitySec}
          </span>
        )}

        {showWorldToyButton && onUseWorldToy && (
          <button
            type="button"
            className="v35-toy-btn"
            data-testid="v35-world-toy-btn"
            disabled={model.worldToy.disabled}
            title={
              model.worldToy.blockedByRule
                ? caption("当前模式（天梯/暮钟塔）禁用净化铃")
                : '清除全异常（清石化免崩裂）并获得 10s 全异常免疫（15s CD）'
            }
            onClick={onUseWorldToy}
          >
            {!toyKeyInUse && '[6] '}{caption("净化铃×")}{model.worldToy.count}
            {model.worldToy.cooldownSec ? ` (${model.worldToy.cooldownSec})` : ''}
          </button>
        )}
      </div>
    </div>
  );
};
