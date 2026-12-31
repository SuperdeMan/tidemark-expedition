import { GAMEPAD_START_CHANGE,utilityKeys } from '@core/padActions';
import { useEffect, useState } from 'react';
import { describeCommand, formatKeyCodeLabel, type AccountKeybindings, type CommandToken } from '@core/index';
import {
  createFocusInputMachineState,
  pickPrimaryGamepadSample,
  resetMachineOnLayerOrBlur,
  resolveActiveOwnershipLayer,
  selectSpatialFocusCandidate,
  stepFocusInputMachine,
  type FocusCandidate,
  type FocusDirection,
  type GamepadSampleSnapshot,
  type InputOwnershipLayer,
  type MenuPadCommand,
} from './focusNavigation';

export type Controller = 'xbox' | 'dual' | null;

export function padKey(slot: string, pad: Controller, weaponRules?: number) {
  if (!pad) return '';
  const [x, y, a, b, rb, lt] = pad === 'dual' ? ['□', '△', '×', '○', 'R1', 'L2'] : ['X', 'Y', 'A', 'B', 'RB', 'LT'];
  const labels: Record<string, string> = {
    X: x,
    Z: y,
    C: a,
    Space: b,
    A: rb + '+' + x,
    S: rb + '+' + y,
    D: rb + '+' + a,
    F: rb + '+' + b,
    G: rb + '+←',
    H: rb + '+→',
    Q: lt + '+' + x,
    W: lt + '+' + y,
    E: lt + '+' + a,
    R: lt + '+' + b,
    T: lt + '+↑',
    Y: lt + '+↓',
  };
  const chord = Object.entries(utilityKeys).find(([key]) => slot === key);
  if (chord) return (pad === 'dual' ? 'R2' : 'RT') + '+' + ({ 0: a, 1: b, 2: x, 3: y, 12: '↑', 14: '←', 15: '→' }[chord[1]]);
  if (slot === 'HotbarPage') return pad === 'dual' ? 'L1' : 'LB';
  if (slot === 'WeaponSwap') return 'R3';
  if (slot === 'Wheel') return pad === 'dual' ? 'R2+↓' : 'RT+↓';
  if (slot === 'Reset') {
    if ((weaponRules ?? 35) >= 36) return pad === 'dual' ? 'R2+L1' : 'RT+LB';
    return pad === 'dual' ? 'L1' : 'LB';
  }
  return labels[slot] ?? '';
}

const actions: Record<string, keyof AccountKeybindings> = {
  X: 'attack',
  Z: 'skillZ',
  C: 'jump',
  Space: 'space',
  Reset: 'resetWheelF1',
  HotbarPage: 'hotbarPageToggle',
  WeaponSwap: 'weaponSwap',
  Wheel: 'tacticalWheel',
  assist: 'assistV',
  doll: 'dollTab',
};
export function battleKey(slot: string, kb: AccountKeybindings, pad: Controller, weaponRules?: number) {
  const name = actions[slot] ?? (('slot' + slot) as keyof AccountKeybindings);
  const code = slot === 'HotbarPage' ? (kb.hotbarPageToggle ?? 'Backquote') : (kb[name] ?? slot);
  return padKey(slot, pad, weaponRules) || (code ? formatKeyCodeLabel(code) : '未绑定');
}

export function battleCommand(tokens: CommandToken[], kb: AccountKeybindings, pad: Controller) {
  if (!pad || !tokens.length) return describeCommand(tokens, kb);
  // The arrows stay relative to facing. Only the final action is a device button.
  return tokens.map((t) => padKey(t, pad) || describeCommand([t], kb)).join('');
}

let lastPadFocusedEl: HTMLElement | null = null;

function clearPadFocusMarker() {
  if (lastPadFocusedEl) {
    lastPadFocusedEl.removeAttribute('data-pad-focus');
    lastPadFocusedEl = null;
  }
}

function focusItem(el: HTMLElement, fromGamepad = true) {
  clearPadFocusMarker();
  el.focus({ preventScroll: true });
  if (fromGamepad) {
    el.setAttribute('data-pad-focus', 'true');
    lastPadFocusedEl = el;
  }
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function resolveActiveMenuContainer(): { layer: InputOwnershipLayer; root: HTMLElement | null } {
  const saveBlocker =
    document.querySelector<HTMLElement>('.save-blocker[role=alertdialog]') ??
    document.querySelector<HTMLElement>('.save-blocker');
  const vkb = document.querySelector<HTMLElement>('[data-focus-scope="vkb-modal"]');
  const pauseOrFilm = document.querySelector<HTMLElement>('[data-menu-layer="decision"]')
    ?? document.querySelector<HTMLElement>('[data-menu-layer="settings"]')
    ?? [...document.querySelectorAll<HTMLElement>('[data-menu-layer]')].at(-1)
    ?? document.querySelector<HTMLElement>('.pause-modal,.world-film');
  const dojoSidebar = document.querySelector<HTMLElement>('[data-focus-scope="dojo-sidebar"][data-gamepad-active="true"]');
  const lobby = document.querySelector<HTMLElement>('[data-focus-scope="character-lobby"]');
  const town = document.querySelector<HTMLElement>('.town-shell');

  const visible = new Set<InputOwnershipLayer>();
  if (saveBlocker) visible.add('save-block');
  if (vkb) visible.add('modal-vkb');
  if (pauseOrFilm) visible.add('pause-settings-replay');
  if (dojoSidebar || lobby || town) visible.add('active-menu');

  const layer = resolveActiveOwnershipLayer(visible);
  if (layer === 'save-block') return { layer, root: saveBlocker };
  if (layer === 'modal-vkb') return { layer, root: vkb };
  if (layer === 'pause-settings-replay') return { layer, root: pauseOrFilm };
  if (layer === 'active-menu') return { layer, root: dojoSidebar ?? lobby ?? town };
  return { layer, root: null };
}

function queryFocusableItems(menu: HTMLElement): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>('button:enabled,summary,select:enabled,input:enabled,canvas[tabindex="0"]')].filter(
    (el) => el.getClientRects().length > 0 && !el.closest('[hidden],[inert],[aria-hidden="true"]'),
  );
}

function isTextInputElement(el: HTMLElement): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  const nonText = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color', 'hidden']);
  return !nonText.has(el.type);
}

function executeMenuCommand(cmd: MenuPadCommand): void {
  const { layer, root } = resolveActiveMenuContainer();
  if (!root || root.closest('[inert]')) return;
  const menu = root.querySelector<HTMLElement>('.binding-capture') ?? root;

  // F14: Street walk mode intercepts Left/Right movement, Confirm (NPC interact), and Back (exit walk mode)!
  if (layer === 'active-menu' && menu.querySelector('[data-street-walk="true"]')) {
    if (cmd.type === 'move' && (cmd.dir === 'left' || cmd.dir === 'right')) {
      window.dispatchEvent(new CustomEvent('tidemark-street-pad', { detail: { dx: cmd.dir === 'right' ? 1 : -1, confirm: false, back: false } }));
      return;
    }
    if (cmd.type === 'confirm') {
      window.dispatchEvent(new CustomEvent('tidemark-street-pad', { detail: { dx: 0, confirm: true, back: false } }));
      return;
    }
    if (cmd.type === 'back') {
      window.dispatchEvent(new CustomEvent('tidemark-street-pad', { detail: { dx: 0, confirm: false, back: true } }));
      return;
    }
    return;
  }

  const items = queryFocusableItems(menu);
  if (!items.length) return;
  const selected = document.activeElement as HTMLElement | null;
  const selIdx = selected ? items.indexOf(selected) : -1;

  if (cmd.type === 'start' && layer === 'active-menu') {
    menu.querySelector<HTMLElement>('[data-town-menu]')?.click();
    return;
  }
  if (cmd.type === 'start' && menu.dataset.menuLayer === 'directory') {
    menu.querySelector<HTMLElement>('[data-gamepad-back]')?.click();
    return;
  }
  if ((cmd.type === 'pagePrev' || cmd.type === 'pageNext') && menu.querySelector('[data-menu-tabs]')) {
    const tabs = [...menu.querySelectorAll<HTMLElement>('[data-menu-tabs] [role=tab]')];
    const from = tabs.findIndex(el => el.getAttribute('aria-selected') === 'true');
    const tab = tabs[(from + (cmd.type === 'pageNext' ? 1 : -1) + tabs.length) % tabs.length];
    if (tab) { tab.click(); focusItem(tab); }
    return;
  }

  // VKB-specific face & shoulder bindings (X backspace, Y cycle page, LB/RB candidate page)
  if (layer === 'modal-vkb') {
    // The draft has keyboard focus on entry. Down should start typing at
    // the first character, independent of the positions of the page tabs.
    if (cmd.type === 'move' && cmd.dir === 'down' && selected instanceof HTMLInputElement) {
      const first = menu.querySelector<HTMLElement>('.vkb-grid [data-default-focus]');
      if (first) { focusItem(first); return; }
    }
    if (cmd.type === 'actionX') {
      menu.querySelector<HTMLElement>('[data-vkb-backspace]')?.click();
      return;
    }
    if (cmd.type === 'actionY') {
      menu.querySelector<HTMLElement>('[data-vkb-cycle-page]')?.click();
      return;
    }
    if (cmd.type === 'pagePrev') {
      menu.querySelector<HTMLElement>('[data-vkb-prev-page]')?.click();
      return;
    }
    if (cmd.type === 'pageNext') {
      menu.querySelector<HTMLElement>('[data-vkb-next-page]')?.click();
      return;
    }
  }

  // Back button (B / Circle)
  if (cmd.type === 'back') {
    if(selected instanceof HTMLInputElement && selected.type==='search' && selected.value && menu.contains(selected)) {
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;
      setter?.call(selected,'');
      selected.dispatchEvent(new Event('input',{bubbles:true}));
      return;
    }
    const back = menu.querySelector<HTMLElement>('[data-gamepad-back]');
    if (back) {
      back.click();
      return;
    }
    if (menu.classList.contains('pause-modal')) {
      items.find((el) => el.textContent?.includes('继续战斗') || el.textContent?.includes('恢复战斗'))?.click();
      return;
    }
    if (menu.classList.contains('world-film')) {
      items.at(-1)?.click();
      return;
    }
    if (menu.classList.contains('save-blocker')) {
      menu.querySelector<HTMLElement>('.recycle-preview button')?.click();
      return;
    }
    const expanded = selected?.closest<HTMLDetailsElement>('details[open]');
    if (expanded && menu.contains(expanded)) {
      expanded.open = false;
      const summary = expanded.querySelector('summary');
      if (summary) focusItem(summary);
      return;
    }
    const maps = menu.querySelector<HTMLElement>('.hub-nav-entry:first-child');
    if (maps) {
      maps.click();
      focusItem(maps);
    }
    return;
  }

  // Top-level Town Hub LB / RB primary tab switch (strictly blocked inside modals/settings!)
  if (layer === 'active-menu' && menu.classList.contains('town-shell') && (cmd.type === 'pagePrev' || cmd.type === 'pageNext')) {
    const tabs = [...menu.querySelectorAll<HTMLElement>('.hub-nav-entry')];
    if (!tabs.length) return;
    const from = tabs.findIndex((el) => el.getAttribute('aria-current') === 'page');
    const tab = tabs[(from + (cmd.type === 'pageNext' ? 1 : -1) + tabs.length) % tabs.length];
    if (tab) {
      tab.click();
      focusItem(tab);
    }
    return;
  }

  // Confirm (A / Cross) — strictly rising edge, never repeats!
  if (cmd.type === 'confirm') {
    if (selIdx >= 0 && selected) {
      // F13: Confirm on any text/search input opens the global offline Virtual Keyboard Modal (unless already inside VKB)!
      if (layer !== 'modal-vkb' && isTextInputElement(selected)) {
        window.dispatchEvent(new CustomEvent('tidemark-open-vkb', { detail: { inputEl: selected } }));
        return;
      }
      if (selected instanceof HTMLCanvasElement && selected.hasAttribute('data-street-canvas')) {
        window.dispatchEvent(new CustomEvent('tidemark-street-toggle'));
        return;
      }
      if (!(selected instanceof HTMLInputElement && selected.type === 'range')) {
        selected.click();
      }
    } else {
      const def =
        menu.querySelector<HTMLElement>('[data-default-focus],.first-page select[aria-label="初始职业"],.journey-go:enabled,.pause-card .tide-btn.primary:enabled') ??
        items[0];
      if (def) focusItem(def);
    }
    return;
  }

  if (cmd.type !== 'move') return;
  const dir: FocusDirection = cmd.dir;
  const horizontal = dir === 'left' || dir === 'right';

  // Range slider adjustment on horizontal left/right (supports repeat!)
  if (selIdx >= 0 && horizontal && selected instanceof HTMLInputElement && selected.type === 'range') {
    const before = selected.value;
    if (dir === 'left') selected.stepDown();
    else selected.stepUp();
    if (before !== selected.value) selected.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }

  // Select dropdown option stepping on horizontal left/right (non-repeat)
  if (!cmd.isRepeat && selIdx >= 0 && horizontal && selected instanceof HTMLSelectElement) {
    const n = selected.options.length;
    for (let offset = 1; offset <= n; offset++) {
      const at = (selected.selectedIndex + (dir === 'right' ? offset : -offset) + n) % n;
      if (selected.options[at]?.disabled) continue;
      selected.selectedIndex = at;
      selected.dispatchEvent(new Event('change', { bubbles: true }));
      break;
    }
    return;
  }

  // No current focus inside active menu -> focus primary/default target
  if (selIdx < 0 || !selected) {
    const primary =
      menu.querySelector<HTMLElement>(
        '[data-default-focus],.first-page select[aria-label="初始职业"],.journey-go:enabled,.pause-card .tide-btn.primary:enabled',
      ) ?? items[0];
    if (primary) focusItem(primary);
    return;
  }

  // Explicit single-column primary nav rail adjacency (Right enters content, Left returns to nav)
  if (dir === 'right' && selected.classList.contains('hub-nav-entry')) {
    const firstContent = menu.querySelector<HTMLElement>(
      '.town-content button:enabled, .town-content select:enabled, .town-content input:enabled',
    );
    if (firstContent) {
      focusItem(firstContent);
      return;
    }
  }

  moveToNeighbor(items, selIdx, dir, true);
}

export function moveMenuFocus(menu: HTMLElement, dir: FocusDirection) {
  const items = queryFocusableItems(menu);
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (index >= 0) moveToNeighbor(items, index, dir, false);
}

function moveToNeighbor(items: HTMLElement[], selIdx: number, dir: FocusDirection, pad: boolean) {
  const candidates: FocusCandidate[] = items.map((el, order) => {
    const r = el.getBoundingClientRect();
    return {
      id: String(order),
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
      order,
      danger: el.classList.contains('danger') || el.hasAttribute('data-danger'),
      zone: el.closest('.town-nav') ? 'nav' : 'content',
    };
  });
  const currentCand = candidates[selIdx]!;
  const chosen = selectSpatialFocusCandidate(currentCand, candidates, dir);
  if (chosen) {
    focusItem(items[chosen.order]!, pad);
  }
}

function readGamepadSnapshot(pad: Gamepad): GamepadSampleSnapshot {
  const b = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
  return {
    deviceId: `${pad.index}-${pad.id}`,
    connected: pad.connected,
    axisX: pad.axes[0] ?? 0,
    axisY: pad.axes[1] ?? 0,
    dpadUp: b(12),
    dpadDown: b(13),
    dpadLeft: b(14),
    dpadRight: b(15),
    confirm: b(0),
    back: b(1),
    actionX: b(2),
    actionY: b(3),
    lb: b(4),
    rb: b(5),
    lt: b(6) || (pad.buttons[6]?.value ?? 0) > 0.4,
    rt: b(7) || (pad.buttons[7]?.value ?? 0) > 0.4,
    start: b(9),
  };
}

/** A confirmation held on entry may never also choose a reward or start a battle. */
export function useController() {
  const [mode, setMode] = useState<Controller>(null);
  useEffect(() => {
    const machine = createFocusInputMachineState();
    let active: Controller = null;
    let lastLayer: InputOwnershipLayer = 'background';
    let prevSelectBtn = false;
    let prevStart = false;

    const change = (pad: Controller) => {
      if (active !== pad) {
        active = pad;
        setMode(pad);
      }
    };
    const onKeyboardOrPointer = () => {
      clearPadFocusMarker();
      resetMachineOnLayerOrBlur(machine, false);
      change(null);
    };
    const onBlurOrHidden = () => {
      resetMachineOnLayerOrBlur(machine, true);
    };

    window.addEventListener('keydown', onKeyboardOrPointer);
    window.addEventListener('pointerdown', onKeyboardOrPointer);
    window.addEventListener('blur', onBlurOrHidden);
    document.addEventListener('visibilitychange', onBlurOrHidden);

    const poll = () => {
      const rawPads = Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => Boolean(p?.connected));
      // Both local combat viewports read the first connected device. Notify
      // them of transitions even when rendering is waiting on the next frame.
      const start=!!rawPads[0]?.buttons[9]?.pressed;
      if(start!==prevStart){
        prevStart=start;
        window.dispatchEvent(new Event(GAMEPAD_START_CHANGE));
      }
      const snapshots = rawPads.map(readGamepadSnapshot);
      const primary = pickPrimaryGamepadSample(snapshots, machine.activeDeviceId);
      if (!primary) {
        stepFocusInputMachine(machine, null, performance.now(), false);
        change(null);
        return;
      }

      const rawPad = rawPads.find((p) => `${p.index}-${p.id}` === primary.deviceId);
      const { layer } = resolveActiveMenuContainer();
      if (layer !== lastLayer) {
        lastLayer = layer;
        resetMachineOnLayerOrBlur(machine, true);
      }

      // Skip menu polling if window lost focus or combat modifier triggers are held
      if (!document.hasFocus() || document.hidden) {
        resetMachineOnLayerOrBlur(machine, true);
        prevSelectBtn = false;
        return;
      }

      // F14: Select / View button (button 8) toggles Dojo sidebar gamepad focus cleanly!
      const selectNow = Boolean(rawPad?.buttons[8]?.pressed);
      if (selectNow && !prevSelectBtn && document.querySelector('.dojo-shell') && layer !== 'save-block' && layer !== 'modal-vkb' && !document.querySelector('[data-menu-layer]')) {
        window.dispatchEvent(new CustomEvent('tidemark-toggle-dojo-panel'));
      }
      prevSelectBtn = selectNow;

      const allowRepeat = layer !== 'background' && layer !== 'canvas';
      const cmds = stepFocusInputMachine(machine, primary, performance.now(), allowRepeat);
      if (cmds.length > 0 && rawPad) {
        change(/sony|playstation|dualshock|dualsense|054c/i.test(rawPad.id) ? 'dual' : 'xbox');
      }

      if (layer === 'background' || layer === 'canvas') return;
      if (primary.lt || primary.rt) return;

      for (const cmd of cmds) {
        executeMenuCommand(cmd);
      }
    };

    const timer = window.setInterval(poll, 32);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKeyboardOrPointer);
      window.removeEventListener('pointerdown', onKeyboardOrPointer);
      window.removeEventListener('blur', onBlurOrHidden);
      document.removeEventListener('visibilitychange', onBlurOrHidden);
      clearPadFocusMarker();
    };
  }, []);
  return mode;
}
