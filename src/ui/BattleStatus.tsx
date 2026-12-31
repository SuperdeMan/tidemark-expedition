import { caption } from '@core/displayNames';
import { FIXED_FPS, type DungeonRunEngine } from '@core/index';
import type { DungeonHudModel } from './dungeonHudModel';

export function runClock(tick: number) {
  const seconds = Math.floor(tick / FIXED_FPS);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

/** Live and paused views share the exact same countdown and status sources. */
export function BattleStatus({ engine, model, expand = false }: {
  engine: DungeonRunEngine; model: DungeonHudModel; expand?: boolean;
}) {
  const immunity = Math.max(0, engine.statusCleanseImmunityUntil - engine.tick);
  const entries = [
    ...model.playerStatuses.map((st, idx) => (
      <span key={st.type + idx} className="dungeon-status-chip ctrl-trapped"
        data-status-type={st.type} title={[st.label ?? st.type,st.source,st.struggleHint].filter(Boolean).join(' · ')}>
        {st.label ?? st.type}
        {st.stacks && st.stacks > 1 ? ' ×' + st.stacks : ''}
        {st.remainingTriggers !== undefined ? ' ' + st.remainingTriggers + '次' : ''}
        {st.remainingTicks !== undefined ? ' ' + Math.ceil(st.remainingTicks / FIXED_FPS) + 's' : ''}
        {expand && st.source && <small> · {st.source}</small>}
      </span>
    )),
    ...model.controlStates.map(cs =>
      <span key={cs.kind} className={'dungeon-status-chip ctrl-' + cs.kind}>
        {cs.label}{cs.remainingText ? ' ' + cs.remainingText : ''}
      </span>),
    ...(immunity > 0 ? [<span key="immunity" className="dungeon-status-chip ctrl-invuln">
      异常免疫 {Math.ceil(immunity / FIXED_FPS)}s
    </span>] : []),
    ...model.buffs.map(b =>
      <span key={b.id} className={'dungeon-status-chip tone-' + b.tone}>
        {b.label}{b.timed && b.remainingSec !== null ? ' ' + b.remainingSec + 's' : ''}
      </span>),
  ];
  return <span className="dungeon-status-strip" aria-label="增益与角色状态" data-expanded={expand}>
    {entries.length ? entries : <span className="status-clear">状态正常</span>}
    {expand && engine.playerStruggleHint && <strong>{engine.playerStruggleHint}</strong>}
  </span>;
}

export const SUPPLIES = [
  [caption("旅者的甘露"), '恢复 35% 生命与魔力'],
  ['斗神之吼', '技能攻击力 +12%，持续 60 秒'],
  ['命运硬币', '各半概率失去 25% 生命，或恢复 30% 生命并获得祝福'],
  ['精神刺激', '技能冷却减少 20%，持续 10 分钟'],
  ['霸体药水', '获得 30 秒霸体'],
  [caption("净化铃"), '净化异常并免疫 10 秒，冷却 15 秒'],
] as const;
