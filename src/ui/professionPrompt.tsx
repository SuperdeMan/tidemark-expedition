import React from 'react';
import type { AccountKeybindings, ProfessionActionPrompt } from '@core/index';
import { battleKey, type Controller } from './gamepad';

const SLOT_TOKEN_RE = /(^|[\s·+/])(Space|[ASDFGHQWERTYXZC])(?=$|[\s·+/]|[^\x00-\x7F])/g;

/**
 * F12: Dynamically rewrite canonical slot tokens (A..Y, X, Z, C) in a profession prompt
 * to match the player's current keybindings or active Xbox / DualSense controller glyphs!
 */
export function formatProfessionPromptDetail(
  detail: string,
  keybindings: AccountKeybindings,
  controller: Controller,
): string {
  return detail.replace(SLOT_TOKEN_RE, (_match, prefix: string, slot: string) => {
    const label = battleKey(slot, keybindings, controller);
    return `${prefix}${label}`;
  });
}

export const ProfessionPromptBadge: React.FC<{
  prompt: ProfessionActionPrompt | null;
  keybindings: AccountKeybindings;
  controller: Controller;
}> = ({ prompt, keybindings, controller }) => {
  if (!prompt) return null;
  const formattedDetail = formatProfessionPromptDetail(prompt.detail, keybindings, controller);
  const remSec = prompt.remainingTicks > 0 ? `${(prompt.remainingTicks / 60).toFixed(1)}s` : '';

  return (
    <div
      className={`profession-action-prompt${prompt.expiresSoon ? ' expires-soon' : ''}`}
      role="status"
      aria-live="polite"
      data-profession-prompt={prompt.tag}
      data-expires-soon={prompt.expiresSoon ? 'true' : 'false'}
    >
      <strong className="pap-title">{prompt.title}</strong>
      <span className="pap-detail">{formattedDetail}</span>
      {remSec && <span className="pap-rem">{remSec}</span>}
    </div>
  );
};
