import { describe, expect, it } from 'vitest';
import {
  DesktopWindowController,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  createDefaultWindowPreferences,
  mergeNormalBoundsUpdate,
  resolveWindowModeHotkey,
  validateWindowBounds,
} from '../src/platform/windowControls';

describe('B4-28 · Windows Display Modes, Hotkey Guards, Bounds Validation & Close-Coordinator Safety', () => {
  it('routes F11 and Alt+Enter accurately in native desktop while excluding IME, keybind capture, repeat, and browser F11', () => {
    const base = {
      altKey: false,
      repeat: false,
      isComposing: false,
      isKeybindCapturing: false,
      isNativeDesktop: true,
      currentMode: 'windowed' as const,
      prevNonFullscreenMode: 'windowed' as const,
    };

    // Browser mode leaves F11 & Alt+Enter untouched!
    expect(resolveWindowModeHotkey({ ...base, isNativeDesktop: false, code: 'F11' }).handled).toBe(false);
    // IME composition / keybind capture / key repeat NEVER trigger mode switch!
    expect(resolveWindowModeHotkey({ ...base, isComposing: true, code: 'F11' }).handled).toBe(false);
    expect(resolveWindowModeHotkey({ ...base, isKeybindCapturing: true, code: 'F11' }).handled).toBe(false);
    expect(resolveWindowModeHotkey({ ...base, repeat: true, code: 'F11' }).handled).toBe(false);

    // Windowed -> F11 -> Fullscreen -> F11 -> Windowed
    const fs1 = resolveWindowModeHotkey({ ...base, code: 'F11' });
    expect(fs1).toEqual({ handled: true, nextMode: 'fullscreen', nextPrevNonFullscreen: 'windowed' });
    const back1 = resolveWindowModeHotkey({ ...base, currentMode: 'fullscreen', prevNonFullscreenMode: 'windowed', code: 'F11' });
    expect(back1).toEqual({ handled: true, nextMode: 'windowed', nextPrevNonFullscreen: 'windowed' });

    // Windowed -> Alt+Enter -> Borderless -> F11 -> Fullscreen -> F11 -> Borderless
    const b1 = resolveWindowModeHotkey({ ...base, altKey: true, code: 'Enter' });
    expect(b1).toEqual({ handled: true, nextMode: 'borderless', nextPrevNonFullscreen: 'borderless' });
    const fs2 = resolveWindowModeHotkey({ ...base, currentMode: 'borderless', prevNonFullscreenMode: 'borderless', code: 'F11' });
    expect(fs2).toEqual({ handled: true, nextMode: 'fullscreen', nextPrevNonFullscreen: 'borderless' });
    const back2 = resolveWindowModeHotkey({ ...base, currentMode: 'fullscreen', prevNonFullscreenMode: 'borderless', code: 'F11' });
    expect(back2).toEqual({ handled: true, nextMode: 'borderless', nextPrevNonFullscreen: 'borderless' });

    // Fullscreen -> Alt+Enter -> Borderless directly!
    const fsToB = resolveWindowModeHotkey({ ...base, currentMode: 'fullscreen', altKey: true, code: 'Enter' });
    expect(fsToB).toEqual({ handled: true, nextMode: 'borderless', nextPrevNonFullscreen: 'borderless' });
  });

  it('recovers safely from unplugged secondary monitor, lowered resolution, negative coords, and minimized/fullscreen updates', () => {
    const primaryOnly = [{ name: 'DISPLAY1', x: 0, y: 0, width: 1366, height: 768, scaleFactor: 1.25 }];

    // Secondary monitor unplugged (saved x = 2200 on DISPLAY2) -> clamps cleanly into primary DISPLAY1!
    const unplugged = validateWindowBounds(
      { x: 2200, y: 120, width: 1280, height: 760, monitorName: 'DISPLAY2' },
      primaryOnly,
    );
    expect(unplugged.x).toBeGreaterThanOrEqual(0);
    expect(unplugged.x + unplugged.width).toBeLessThanOrEqual(1366);
    expect(unplugged.y).toBeGreaterThanOrEqual(0);
    expect(unplugged.y + unplugged.height).toBeLessThanOrEqual(768);

    // Minimized / zero size rejected & restored to safe default >= 1024x640
    const minimized = validateWindowBounds({ x: -32000, y: -32000, width: 0, height: 0 }, primaryOnly);
    expect(minimized.width).toBeGreaterThanOrEqual(MIN_WINDOW_WIDTH);
    expect(minimized.height).toBeGreaterThanOrEqual(MIN_WINDOW_HEIGHT);
    expect(minimized.x).toBeGreaterThanOrEqual(0);

    // Fullscreen / minimized bounds NEVER overwrite lastNormalBounds!
    const prefs = createDefaultWindowPreferences();
    const afterFs = mergeNormalBoundsUpdate(
      prefs,
      { mode: 'fullscreen', bounds: { x: 0, y: 0, width: 3840, height: 2160 } },
      primaryOnly,
    );
    expect(afterFs.lastNormalBounds).toEqual(prefs.lastNormalBounds);
    const afterMin = mergeNormalBoundsUpdate(
      prefs,
      { mode: 'windowed', minimized: true, bounds: { x: 0, y: 0, width: 160, height: 40 } },
      primaryOnly,
    );
    expect(afterMin.lastNormalBounds).toEqual(prefs.lastNormalBounds);
  });

  it('rolls back mode on host failure, invokes zero-arg open_saves_dir, and stops writes cleanly on close', async () => {
    const calls: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
    let shouldFail = false;
    const mockInvoke = async <T,>(cmd: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push({ cmd, args });
      if (shouldFail) throw new Error('simulated native error');
      if (cmd === 'open_saves_dir') return 'C:\\isolated\\playtests\\qa\\saves' as T;
      return {} as T;
    };

    const ctrl = new DesktopWindowController({ invoke: mockInvoke, storage: null });
    expect(ctrl.isNativeDesktop).toBe(true);

    // Successful mode switch
    const ok = await ctrl.setMode('borderless');
    expect(ok.ok).toBe(true);
    expect(ctrl.currentMode).toBe('borderless');

    // Host failure restores previous mode cleanly and allows retry!
    shouldFail = true;
    const fail = await ctrl.setMode('fullscreen');
    expect(fail.ok).toBe(false);
    expect(ctrl.currentMode).toBe('borderless');

    // Zero-arg open_saves_dir never passes arbitrary path parameters!
    shouldFail = false;
    const openRes = await ctrl.openSavesDir();
    expect(openRes.ok).toBe(true);
    expect(calls.at(-1)).toEqual({ cmd: 'open_saves_dir', args: undefined });

    // Close stops further mode switches cleanly
    ctrl.stopForClose();
    const afterClose = await ctrl.setMode('windowed');
    expect(afterClose.ok).toBe(false);
  });
});
