import { caption, skillName } from '@core/displayNames';
import React, { useEffect, useState } from 'react';
import {
  DEFAULT_KEYBINDINGS,
  formatKeyCodeLabel,
  type AccountKeybindings,
  type SimulationConfigData,
} from '@core/index';
import type { AwakeningCeremonyScript } from '@core/townEvolution';
import { resolveAwakeningCeremonyArt } from '@render/artRegistry';

interface Props {
  script: AwakeningCeremonyScript;
  lowFlash?: boolean;
  muted?: boolean;
  keybindings?: AccountKeybindings;
  coreData?: SimulationConfigData;
  onClose: () => void;
}

const TIER_META: Record<1 | 2 | 3, { badge: string; accent: string; subtitle: string }> = {
  1: { badge: 'FIRST AWAKENING · 一次觉醒', accent: '#f3c969', subtitle: '突破职业桎梏，铭刻第一觉醒徽章' },
  2: { badge: 'SECOND AWAKENING · 二次觉醒', accent: '#7ce2ff', subtitle: caption("跨越时隙之门试炼，领悟二次觉醒奥义") },
  3: { badge: 'NEO AWAKENING · 三次觉醒', accent: '#ff9de2', subtitle: '回望一觉至二觉之路，斩断心魔登临真觉' },
};

function boundKeyForSlot(slot: 'R' | 'T' | 'Y', kb: AccountKeybindings): string {
  const code = slot === 'R' ? kb.slotR : slot === 'T' ? kb.slotT : kb.slotY;
  return formatKeyCodeLabel(code);
}

/**
 * C4-27 + G05: 3-Tier Visual Awakening Ceremony overlay (3s / 4s / 5s).
 * - Distinct visual presentation per tier (Tier 1 portrait and illustration, Tier 2 hero splash, Tier 3 three unique illustrations).
 * - Separates logical slot `[R]/[T]/[Y]` from user's actual rebound keybinding cleanly.
 * - Always skippable via button, Space, Enter, or Escape; lowFlash disables glare; muted shows caption badge.
 * - Strictly playback-only: promotion & persistence have ALREADY succeeded before mounting!
 */
export const AwakeningCeremony: React.FC<Props> = ({
  script,
  lowFlash = false,
  muted = false,
  keybindings,
  coreData,
  onClose,
}) => {
  const [captionIdx, setCaptionIdx] = useState(0);
  const activeKb = keybindings ?? DEFAULT_KEYBINDINGS;
  const packSkills =
    script.jobId !== 'slayer_novice' ? (coreData?.classPacks[script.jobId]?.skills ?? []) : [];
  const t1Skill = packSkills.find((s) => s.slotKey === 'R');
  const t2Skill = packSkills.find((s) => s.slotKey === 'T');
  const t3Skill = packSkills.find((s) => s.slotKey === 'Y');
  const art = resolveAwakeningCeremonyArt(script.jobId, script.tier, {
    t1: t1Skill?.id,
    t2: t2Skill?.id,
    t3: t3Skill?.id,
  });
  const tierMeta = TIER_META[script.tier];
  const actualKeyLabel = boundKeyForSlot(script.activeSkillSlot, activeKb);
  const linkedSlot = script.linkedAwakeningSlot === 'second' ? 'T' : script.linkedAwakeningSlot === 'first' ? 'R' : null;
  const linkedKeyLabel = linkedSlot ? boundKeyForSlot(linkedSlot, activeKb) : null;
  const unlockedSkillName =
    script.tier === 1 ? t1Skill && skillName(t1Skill) : script.tier === 2 ? t2Skill && skillName(t2Skill) : t3Skill && skillName(t3Skill);

  useEffect(() => {
    const stepMs = Math.max(900, Math.floor(script.durationMs / Math.max(1, script.captions.length)));
    const stepTimer = window.setInterval(() => {
      setCaptionIdx((prev) => Math.min(script.captions.length - 1, prev + 1));
    }, stepMs);
    const doneTimer = window.setTimeout(onClose, script.durationMs);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.code === 'Escape' || ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(stepTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [script, onClose]);

  return (
    <div
      className={`ceremony-overlay ${lowFlash ? 'ceremony-low-flash' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${script.mentorName} · ${script.titleAfter}`}
      data-ceremony-tier={script.tier}
      data-ceremony-replay={script.isReplay ? 'true' : 'false'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9600,
        background: lowFlash
          ? 'rgba(12, 10, 18, 0.95)'
          : `radial-gradient(circle at center, ${script.tier === 3 ? 'rgba(92, 34, 88, 0.92)' : script.tier === 2 ? 'rgba(26, 62, 92, 0.92)' : 'rgba(84, 58, 24, 0.92)'}, rgba(8, 7, 14, 0.97))`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          maxWidth: script.tier === 3 ? 740 : 660,
          width: '100%',
          background: '#151220',
          border: `2px solid ${tierMeta.accent}`,
          borderRadius: 12,
          padding: '20px 24px',
          color: '#f5efe6',
          boxShadow: lowFlash ? 'none' : `0 18px 54px rgba(0,0,0,0.72), 0 0 28px ${tierMeta.accent}33`,
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 12, color: tierMeta.accent, letterSpacing: 1.5, fontWeight: 700 }}>
          {tierMeta.badge} {script.isReplay ? '· 旅程册重看' : ''} {muted ? '· 静音字幕' : ''}
        </div>
        <div style={{ fontSize: 12.5, color: '#bfb4a2', marginTop: 4 }}>
          {script.mentorName} · {tierMeta.subtitle}
        </div>

        {/* Visual Showcase Stage — distinct layout per awakening tier */}
        <div
          data-ceremony-visual={`tier-${script.tier}`}
          style={{
            margin: '14px auto',
            padding: 12,
            borderRadius: 10,
            background: 'rgba(10, 9, 16, 0.85)',
            border: `1px solid ${tierMeta.accent}55`,
          }}
        >
          {script.tier === 1 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, flexWrap: 'wrap' }}>
              <img
                alt={script.titleAfter}
                src={art.portraitUrl}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                style={{
                  width: 96,
                  height: 96,
                  objectFit: 'cover',
                  borderRadius: 10,
                  border: `2px solid ${tierMeta.accent}`,
                  background: '#1e192a',
                }}
              />
              <img
                alt={`${script.titleAfter} 觉醒展映`}
                src={art.heroBannerUrl}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                style={{
                  maxWidth: 260,
                  height: 112,
                  objectFit: 'contain',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.03)',
                  padding: 4,
                }}
              />
            </div>
          )}

          {script.tier === 2 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
              <img
                alt={script.titleAfter}
                src={art.portraitUrl}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                style={{
                  width: 84,
                  height: 84,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: `2px solid ${tierMeta.accent}`,
                  background: '#181e2c',
                }}
              />
              <img
                alt={`${script.titleAfter} 二觉立绘`}
                src={art.heroBannerUrl}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                style={{
                  maxWidth: 360,
                  height: 132,
                  objectFit: 'contain',
                  borderRadius: 8,
                  border: `1px solid ${tierMeta.accent}66`,
                  background: 'rgba(20, 32, 48, 0.55)',
                  padding: 6,
                }}
              />
            </div>
          )}

          {script.tier === 3 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              {art.tierCards.map((card) => {
                const label = card.tier === 1 ? '一觉 · [R]' : card.tier === 2 ? '二觉 · [T]' : '真觉 · [Y]';
                const skillLabel = card.tier === 1 ? t1Skill && skillName(t1Skill) : card.tier === 2 ? t2Skill && skillName(t2Skill) : t3Skill && skillName(t3Skill);
                const highlight = card.tier === 3;
                return (
                  <div
                    key={card.tier}
                    style={{
                      padding: 8,
                      borderRadius: 8,
                      background: highlight ? 'rgba(92, 34, 88, 0.35)' : 'rgba(255,255,255,0.04)',
                      border: `1px solid ${highlight ? tierMeta.accent : 'rgba(255,255,255,0.14)'}`,
                    }}
                  >
                    <div style={{ fontSize: 11, color: highlight ? tierMeta.accent : '#bfb4a2', marginBottom: 4 }}>
                      {label}
                    </div>
                    <img
                      alt={skillLabel ?? label}
                      src={card.imageUrl}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      style={{
                        width: '100%',
                        height: 86,
                        objectFit: 'contain',
                        borderRadius: 6,
                      }}
                    />
                    {skillLabel && (
                      <div style={{ fontSize: 11, color: '#f5efe6', marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {skillLabel}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <h2 style={{ margin: '8px 0 6px', fontSize: 26, color: '#fff4d2' }}>
          {script.titleBefore} → {script.titleAfter}
        </h2>
        <div style={{ fontSize: 13.5, color: '#9de5ff', marginBottom: 12, lineHeight: 1.6 }}>
          解锁主动技能槽：<b>[{script.activeSkillSlot}]</b>
          {unlockedSkillName ? `（${unlockedSkillName}）` : ''} · 当前按键：<b>{actualKeyLabel}</b>
          {linkedSlot && (
            <>
              {' '}· 关联觉醒：<b>{linkedSlot === 'T' ? '二觉 [T]' : '一觉 [R]'}</b>（按键 {linkedKeyLabel}）
            </>
          )}
        </div>
        <p style={{ minHeight: 48, fontSize: 15.5, lineHeight: 1.65, color: '#f2e8da', margin: '10px 0 18px' }}>
          {script.captions[captionIdx] ?? script.captions[0]}
        </p>
        <button
          type="button"
          className="action-btn primary"
          onClick={onClose}
          autoFocus
        >
          跳过演出 (Esc / Space)
        </button>
      </div>
    </div>
  );
};
