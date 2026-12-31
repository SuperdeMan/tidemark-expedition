import React, { useEffect, useMemo, useState } from 'react';

export type VkbPageId = 'zh_common' | 'alpha' | 'digits_sym' | 'unicode_hex';

export interface VirtualKeyboardProps {
  open: boolean;
  title: string;
  initialValue: string;
  maxLength: number;
  contextualCandidates?: readonly string[];
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

const DEFAULT_ZH_CANDIDATES: readonly string[] = [
  '剑', '魂', '无', '影', '霜', '月', '阿', '拉', '德', '勇',
  '者', '狂', '战', '修', '罗', '鬼', '泣', '散', '打', '气',
  '功', '街', '霸', '柔', '道', '漫', '游', '枪', '炮', '机',
  '械', '弹', '药', '元', '素', '召', '唤', '魔', '圣', '骑',
  '蓝', '拳', '驱', '复', '仇', '神', '王', '天', '帝', '极',
  '风', '火', '冰', '光', '暗', '雷', '龙', '虎', '星', '辰',
  '苍', '穹', '破', '晓', '赤', '炎', '青', '岚', '白', '夜',
];

const ALPHA_KEYS: readonly string[] = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J',
  'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T',
  'U', 'V', 'W', 'X', 'Y', 'Z', 'a', 'b', 'c', 'd',
  'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n',
  'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x',
  'y', 'z', ' ',
];

const DIGITS_SYM_KEYS: readonly string[] = [
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '·', '-', '_', '!', '#', '/', '+', '(', ')', ' ',
];

const HEX_KEYS: readonly string[] = [
  '0', '1', '2', '3', '4', '5', '6', '7',
  '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
];

export const VKB_PAGE_ORDER: readonly VkbPageId[] = ['zh_common', 'alpha', 'digits_sym', 'unicode_hex'];

export const VKB_PAGE_LABELS: Record<VkbPageId, string> = {
  zh_common: '常用汉字 / 词组',
  alpha: '英文字母',
  digits_sym: '数字与符号',
  unicode_hex: '任意字 (Unicode码点)',
};

/** Surrogate-pair-safe codepoint append respecting maxLength (B4-27). */
export function appendCodePointsSafe(current: string, addition: string, maxLength: number): string {
  const curPoints = Array.from(current);
  const addPoints = Array.from(addition);
  const remaining = Math.max(0, maxLength - curPoints.length);
  if (remaining <= 0) return current;
  return [...curPoints, ...addPoints.slice(0, remaining)].join('');
}

/** Surrogate-pair-safe backspace: deletes one full Unicode code point (never splits surrogate pairs!). */
export function backspaceCodePointSafe(current: string): string {
  const points = Array.from(current);
  if (points.length === 0) return '';
  return points.slice(0, -1).join('');
}

/** Decode a 4-5 hex digit Unicode code point offline (e.g. '4E00' -> '一', '661F' -> '星') for arbitrary CJK input! */
export function decodeUnicodeHexCodePoint(hex: string): string | null {
  const clean = hex.trim().toUpperCase();
  if (!/^[0-9A-F]{4,5}$/.test(clean)) return null;
  const cp = Number.parseInt(clean, 16);
  if (cp < 0x20 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null;
  try {
    return String.fromCodePoint(cp);
  } catch {
    return null;
  }
}

/**
 * B4-27: Pure offline, full-gamepad Virtual Keyboard Modal.
 * - Supports A insert, X surrogate-pair-safe backspace, Y page switch, LB/RB candidate page, dedicated Finish button, B/Esc cancel.
 * - Includes local Unicode hex codepoint input so ANY arbitrary Chinese/Unicode character can be entered offline!
 * - Guards physical keyboard IME composition (Enter during composition never submits!).
 */
export const VirtualKeyboardModal: React.FC<VirtualKeyboardProps> = ({
  open,
  title,
  initialValue,
  maxLength,
  contextualCandidates = [],
  onConfirm,
  onCancel,
}) => {
  const [draft, setDraft] = useState(initialValue);
  const [page, setPage] = useState<VkbPageId>('zh_common');
  const [candSlice, setCandSlice] = useState(0);
  const [hexBuf, setHexBuf] = useState('');
  const [composing, setComposing] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(initialValue);
      setHexBuf('');
      setCandSlice(0);
    }
  }, [open, initialValue]);

  const zhPool = useMemo(() => {
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const item of [...contextualCandidates, ...DEFAULT_ZH_CANDIDATES]) {
      if (item && !seen.has(item)) {
        seen.add(item);
        merged.push(item);
      }
    }
    return merged;
  }, [contextualCandidates]);

  if (!open) return null;

  const PAGE_SIZE = 30;
  const totalZhSlices = Math.max(1, Math.ceil(zhPool.length / PAGE_SIZE));
  const currentZhKeys = zhPool.slice(candSlice * PAGE_SIZE, (candSlice + 1) * PAGE_SIZE);
  const keys =
    page === 'zh_common'
      ? currentZhKeys
      : page === 'alpha'
        ? ALPHA_KEYS
        : page === 'digits_sym'
          ? DIGITS_SYM_KEYS
          : HEX_KEYS;

  const decodedHexChar = decodeUnicodeHexCodePoint(hexBuf);
  const codePointCount = Array.from(draft).length;

  const cyclePage = () => {
    const nextIdx = (VKB_PAGE_ORDER.indexOf(page) + 1) % VKB_PAGE_ORDER.length;
    setPage(VKB_PAGE_ORDER[nextIdx]!);
  };

  return (
    <div
      className="vkb-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-focus-scope="vkb-modal"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || composing || e.key === 'Process') return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="vkb-modal">
        <div className="section-label">
          <span>{title} · 屏上离线键盘</span>
          <span>
            {codePointCount} / {maxLength} 字
          </span>
        </div>

        <input
          className="tide-select"
          aria-label="当前输入草稿"
          autoFocus
          value={draft}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onChange={(e) => {
            const pts = Array.from(e.target.value);
            setDraft(pts.slice(0, maxLength).join(''));
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || composing || e.key === 'Process') return;
            if (e.key === 'Enter') {
              e.preventDefault();
              onConfirm(draft);
            }
          }}
        />

        <div className="btn-row" role="tablist" aria-label="字符页切换">
          {VKB_PAGE_ORDER.map((pid) => (
            <button
              key={pid}
              type="button"
              role="tab"
              aria-selected={page === pid}
              className={`tide-btn ${page === pid ? 'active' : ''}`}
              onClick={() => setPage(pid)}
            >
              {VKB_PAGE_LABELS[pid]}
            </button>
          ))}
          <button type="button" className="tide-btn" data-vkb-cycle-page onClick={cyclePage}>
            Y 切页
          </button>
          {page === 'zh_common' && totalZhSlices > 1 && (
            <>
              <button
                type="button"
                className="tide-btn"
                data-vkb-prev-page
                onClick={() => setCandSlice((s) => (s - 1 + totalZhSlices) % totalZhSlices)}
              >
                LB 上页 ({candSlice + 1}/{totalZhSlices})
              </button>
              <button
                type="button"
                className="tide-btn"
                data-vkb-next-page
                onClick={() => setCandSlice((s) => (s + 1) % totalZhSlices)}
              >
                RB 下页
              </button>
            </>
          )}
        </div>

        {page === 'unicode_hex' && (
          <div className="btn-row" role="status">
            <span className="weapon-sub">
              输入 4~5 位十六进制码点（如 4E00→一，661F→星）：<b>U+{hexBuf || '____'}</b>
              {decodedHexChar ? ` → 「${decodedHexChar}」` : ''}
            </span>
            <button
              type="button"
              className="tide-btn primary"
              disabled={!decodedHexChar || codePointCount >= maxLength}
              onClick={() => {
                if (!decodedHexChar) return;
                setDraft((cur) => appendCodePointsSafe(cur, decodedHexChar, maxLength));
                setHexBuf('');
              }}
            >
              插入此字
            </button>
            <button type="button" className="tide-btn" onClick={() => setHexBuf((b) => b.slice(0, -1))}>
              退格码点
            </button>
          </div>
        )}

        <div className="vkb-grid" role="grid" aria-label="字符面板">
          {keys.map((ch, idx) => (
            <button
              key={`${page}-${idx}-${ch}`}
              type="button"
              className="tide-btn"
              data-default-focus={idx === 0 ? 'true' : undefined}
              onClick={() => {
                if (page === 'unicode_hex') {
                  setHexBuf((b) => (b.length < 5 ? b + ch : b));
                } else {
                  setDraft((cur) => appendCodePointsSafe(cur, ch, maxLength));
                }
              }}
            >
              {ch === ' ' ? '空格' : ch}
            </button>
          ))}
        </div>

        <div className="btn-row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
          <div className="btn-row">
            <button
              type="button"
              className="tide-btn"
              data-vkb-backspace
              onClick={() => setDraft((cur) => backspaceCodePointSafe(cur))}
            >
              X 退格
            </button>
            <button type="button" className="tide-btn" onClick={() => setDraft('')}>
              清空
            </button>
          </div>
          <div className="btn-row">
            <button type="button" className="tide-btn" data-gamepad-back onClick={onCancel}>
              B 取消（还原原值）
            </button>
            <button
              type="button"
              className="tide-btn primary"
              data-vkb-confirm
              onClick={() => onConfirm(draft)}
            >
              完成输入
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
