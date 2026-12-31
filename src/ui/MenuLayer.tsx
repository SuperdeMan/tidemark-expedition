import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { moveMenuFocus } from './gamepad';
import type { FocusDirection } from './focusNavigation';

const focusable = 'button:enabled,summary,input:enabled,select:enabled,textarea:enabled,[tabindex="0"]';

function items(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(focusable)].filter(item =>
    item.getClientRects().length && !item.closest('[inert],[hidden],[aria-hidden="true"]'));
}

/** Stay inside the save lock. The offline keyboard and failed-save dialog take priority. */
export function MenuLayer({ name, title, onClose, children }: {
  name: 'directory' | 'status' | 'settings' | 'pause' | 'decision' | 'reward' | 'resident' | 'gear' | 'weapon-trial';
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = panel.current!;
    const previous = document.activeElement;
    const focus = () => (root.querySelector<HTMLElement>('[data-default-focus]') ?? items(root)[0] ?? root)
      .focus({ preventScroll: true });
    const contain = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || root.contains(target) || root.closest('[inert]')) return;
      if (document.querySelector('.save-blocker,.vkb-overlay') ||
          [...document.querySelectorAll('[data-menu-layer]')].at(-1) !== root) return;
      focus();
    };
    focus();
    document.addEventListener('focusin', contain);
    return () => {
      document.removeEventListener('focusin', contain);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <div ref={panel} className={'menu-layer' + (name === 'pause' ? ' pause-modal' : '')}
    role="dialog" aria-modal="true" aria-label={title} data-menu-layer={name} tabIndex={-1}
    onMouseDown={e => {
      if (e.target === e.currentTarget) e.preventDefault();
    }}
    onClick={e => {
      if (e.target === e.currentTarget && name !== 'pause') onClose();
    }}
    onKeyDown={e => {
      if (e.defaultPrevented || e.nativeEvent.isComposing || e.key === 'Process') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) onClose();
      } else if (e.key.startsWith('Arrow') && e.target instanceof HTMLElement &&
        !e.target.matches('select,textarea,input:not([type=checkbox])')) {
        e.preventDefault();
        const dir = e.key.slice(5).toLowerCase() as FocusDirection;
        const tabs = e.target.closest<HTMLElement>('[data-menu-tabs]');
        if (tabs && (tabs.getAttribute('aria-orientation') === 'vertical') === (dir === 'up' || dir === 'down')) {
          const list = items(tabs);
          const step = (dir === 'up' || dir === 'left') ? -1 : 1;
          const tab = list[(list.indexOf(e.target) + step + list.length) % list.length];
          tab?.focus();
          tab?.click();
        } else moveMenuFocus(e.currentTarget, dir);
      } else if (e.key === 'Tab') {
        const list = items(e.currentTarget);
        const index = list.indexOf(document.activeElement as HTMLElement);
        if (index === -1 || (e.shiftKey ? index === 0 : index === list.length - 1)) {
          e.preventDefault();
          (e.shiftKey ? list.at(-1) : list[0])?.focus();
        }
      }
    }}>
    {children}
  </div>;
}
