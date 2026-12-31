import React from 'react';
import { battleKey,type Controller } from './gamepad';
import type { AccountKeybindings } from '@core/persistence';
import type { FrameTimelineSnapshot, InputHistoryEntry } from '@core/types';

interface Props {
  timeline: FrameTimelineSnapshot;
  history: InputHistoryEntry[];
  visible: boolean;
  keys: AccountKeybindings;
  controller: Controller;
}

export const FrameTimeline: React.FC<Props> = ({ timeline, history, visible, keys, controller }) => {
  if (!visible) return null;
  const total = Math.max(1, timeline.totalTicks);
  const pct = (tick: number) => `${Math.min(100, Math.max(0, (tick / total) * 100))}%`;
  const widthPct = (a: number, b: number) =>
    `${Math.min(100, Math.max(2, ((b - a + 1) / total) * 100))}%`;

  return (
    <div className="frame-timeline-overlay">
      <div className="timeline-head">
        <span>
          帧状态: <strong style={{ color: '#F4D68C' }}>{timeline.actionName}</strong> (
          {timeline.currentTick}/{timeline.totalTicks}刻)
          {timeline.hitstopTicks > 0 && (
            <strong style={{ color: '#FF6B7C', marginLeft: 8 }}>
              卡肉顿帧 {timeline.hitstopTicks}刻
            </strong>
          )}
        </span>
        <span>
          {timeline.inCancelWindow ? (
            <strong style={{ color: '#4CFF88' }}>● 可强制柔化取消</strong>
          ) : timeline.lastCommandBonusText ? (
            <strong style={{ color: '#7DF9FF' }}>{timeline.lastCommandBonusText}</strong>
          ) : (
            <span style={{ color: '#9f9282' }}>命中开放取消 / 落空锁定收招</span>
          )}
        </span>
      </div>

      <div className="timeline-bar">
        {timeline.superArmorRange && (
          <div
            className="timeline-seg"
            style={{
              left: pct(timeline.superArmorRange[0]),
              width: widthPct(timeline.superArmorRange[0], timeline.superArmorRange[1]),
              background: 'rgba(255, 200, 59, 0.35)',
            }}
            title="霸体帧"
          />
        )}
        {timeline.invulnRange && (
          <div
            className="timeline-seg"
            style={{
              left: pct(timeline.invulnRange[0]),
              width: widthPct(timeline.invulnRange[0], timeline.invulnRange[1]),
              background: 'rgba(70, 226, 255, 0.42)',
            }}
            title="无敌帧"
          />
        )}
        {timeline.cancelWindow && (
          <div
            className="timeline-seg"
            style={{
              left: pct(timeline.cancelWindow[0]),
              width: widthPct(timeline.cancelWindow[0], timeline.cancelWindow[1]),
              background: timeline.hasHitCurrentAction
                ? 'rgba(76, 255, 136, 0.65)'
                : 'rgba(76, 255, 136, 0.16)',
            }}
            title="普攻命中取消窗口"
          />
        )}
        {timeline.activeRanges.map((r, i) => (
          <div
            key={i}
            className="timeline-seg"
            style={{
              left: pct(r[0]),
              width: widthPct(r[0], r[1]),
              background: 'rgba(255, 69, 91, 0.85)',
            }}
            title="攻击有效判定帧"
          />
        ))}
        <div className="timeline-cursor" style={{ left: pct(timeline.currentTick) }} />
      </div>

      <div className="input-tape">
        {history.length === 0 ? (
          <span className="input-chip">同向轻点两次前冲 · {battleKey('X',keys,controller)} 普攻 · {battleKey('Z',keys,controller)} 起手 · {battleKey('C',keys,controller)} 跳跃与受身</span>
        ) : (
          history.slice(0, 8).map((h, idx) => (
            <span key={`${h.tick}-${idx}`} className={`input-chip ${h.isCommandSkill ? 'cmd' : ''}`}>
              {h.slot && '['+battleKey(h.slot,keys,controller)+'] '}{h.label}
            </span>
          ))
        )}
      </div>
    </div>
  );
};
