import type { DisplayWindowMode } from '../ui/PlaySettings';

export const MIN_WINDOW_WIDTH = 1024;
export const MIN_WINDOW_HEIGHT = 640;
export const DEFAULT_WINDOW_WIDTH = 1280;
export const DEFAULT_WINDOW_HEIGHT = 760;
export const WINDOW_PREFS_STORAGE_KEY = 'tidemark_window_prefs_v1';

export interface LogicalWindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized?: boolean;
  monitorName?: string | null;
}

export interface MonitorWorkArea {
  name?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor?: number;
}

export interface WindowPreferences {
  mode: DisplayWindowMode;
  prevNonFullscreenMode: 'windowed' | 'borderless';
  lastNormalBounds: LogicalWindowBounds;
}

export function createDefaultWindowPreferences(): WindowPreferences {
  return {
    mode: 'windowed',
    prevNonFullscreenMode: 'windowed',
    lastNormalBounds: {
      x: 80,
      y: 60,
      width: DEFAULT_WINDOW_WIDTH,
      height: DEFAULT_WINDOW_HEIGHT,
      maximized: false,
      monitorName: null,
    },
  };
}

/**
 * B4-28: Validate & sanitize saved window bounds against live monitor work areas.
 * Handles unplugged secondary monitors, lowered resolution, negative off-screen coordinates,
 * zero/minimized dimensions, and corrupt preference payloads safely!
 */
export function validateWindowBounds(
  candidate: Partial<LogicalWindowBounds> | null | undefined,
  monitors: readonly MonitorWorkArea[],
): LogicalWindowBounds {
  const fallbackMon: MonitorWorkArea = monitors[0] ?? {
    name: 'primary',
    x: 0,
    y: 0,
    width: 1920,
    height: 1080,
    scaleFactor: 1,
  };

  if (
    !candidate ||
    typeof candidate.width !== 'number' ||
    typeof candidate.height !== 'number' ||
    !Number.isFinite(candidate.width) ||
    !Number.isFinite(candidate.height) ||
    candidate.width < 200 ||
    candidate.height < 200
  ) {
    // Reject minimized/zero/corrupt sizes -> center default inside primary monitor!
    const w = Math.min(Math.max(MIN_WINDOW_WIDTH, DEFAULT_WINDOW_WIDTH), Math.max(MIN_WINDOW_WIDTH, fallbackMon.width));
    const h = Math.min(Math.max(MIN_WINDOW_HEIGHT, DEFAULT_WINDOW_HEIGHT), Math.max(MIN_WINDOW_HEIGHT, fallbackMon.height));
    return {
      x: Math.round(fallbackMon.x + Math.max(0, (fallbackMon.width - w) / 2)),
      y: Math.round(fallbackMon.y + Math.max(0, (fallbackMon.height - h) / 2)),
      width: Math.round(w),
      height: Math.round(h),
      maximized: false,
      monitorName: fallbackMon.name ?? null,
    };
  }

  const rawX = typeof candidate.x === 'number' && Number.isFinite(candidate.x) ? candidate.x : fallbackMon.x;
  const rawY = typeof candidate.y === 'number' && Number.isFinite(candidate.y) ? candidate.y : fallbackMon.y;

  // Locate target monitor by saved name or center intersection; fall back to primary if unplugged!
  const centerX = rawX + candidate.width / 2;
  const centerY = rawY + candidate.height / 2;
  const matchedMonitor =
    monitors.find((m) => candidate.monitorName && m.name === candidate.monitorName) ??
    monitors.find((m) => centerX >= m.x && centerX <= m.x + m.width && centerY >= m.y && centerY <= m.y + m.height) ??
    fallbackMon;

  const maxW = Math.max(MIN_WINDOW_WIDTH, matchedMonitor.width);
  const maxH = Math.max(MIN_WINDOW_HEIGHT, matchedMonitor.height);
  const width = Math.round(Math.min(maxW, Math.max(MIN_WINDOW_WIDTH, candidate.width)));
  const height = Math.round(Math.min(maxH, Math.max(MIN_WINDOW_HEIGHT, candidate.height)));

  const minX = matchedMonitor.x;
  const maxX = Math.max(minX, matchedMonitor.x + matchedMonitor.width - width);
  const minY = matchedMonitor.y;
  const maxY = Math.max(minY, matchedMonitor.y + matchedMonitor.height - height);

  const x = Math.round(Math.min(maxX, Math.max(minX, rawX)));
  const y = Math.round(Math.min(maxY, Math.max(minY, rawY)));

  return {
    x,
    y,
    width,
    height,
    maximized: Boolean(candidate.maximized),
    monitorName: matchedMonitor.name ?? null,
  };
}

/**
 * B4-28: Pure mode hotkey resolver.
 * - Excludes IME composition, keybind capture, and key auto-repeat FIRST!
 * - F11 (native desktop ONLY; browser keeps native F11): toggles fullscreen <-> prevNonFullscreenMode.
 * - Alt+Enter (native desktop ONLY): toggles windowed <-> borderless (and fullscreen -> borderless!).
 */
export function resolveWindowModeHotkey(params: {
  code: string;
  key?: string;
  altKey: boolean;
  repeat: boolean;
  isComposing: boolean;
  isKeybindCapturing: boolean;
  isNativeDesktop: boolean;
  currentMode: DisplayWindowMode;
  prevNonFullscreenMode: 'windowed' | 'borderless';
}): { handled: boolean; nextMode?: DisplayWindowMode; nextPrevNonFullscreen?: 'windowed' | 'borderless' } {
  if (!params.isNativeDesktop) return { handled: false };
  if (params.isComposing || params.key === 'Process' || params.isKeybindCapturing || params.repeat) {
    return { handled: false };
  }

  if (params.code === 'F11') {
    if (params.currentMode === 'fullscreen') {
      return {
        handled: true,
        nextMode: params.prevNonFullscreenMode,
        nextPrevNonFullscreen: params.prevNonFullscreenMode,
      };
    }
    const savedPrev = params.currentMode === 'borderless' ? 'borderless' : 'windowed';
    return {
      handled: true,
      nextMode: 'fullscreen',
      nextPrevNonFullscreen: savedPrev,
    };
  }

  if (params.altKey && (params.code === 'Enter' || params.code === 'NumpadEnter')) {
    if (params.currentMode === 'windowed') {
      return { handled: true, nextMode: 'borderless', nextPrevNonFullscreen: 'borderless' };
    }
    if (params.currentMode === 'fullscreen') {
      return { handled: true, nextMode: 'borderless', nextPrevNonFullscreen: 'borderless' };
    }
    return { handled: true, nextMode: 'windowed', nextPrevNonFullscreen: 'windowed' };
  }

  return { handled: false };
}

/** Safely update normal bounds ONLY when in non-fullscreen, non-minimized windowed mode! */
export function mergeNormalBoundsUpdate(
  prefs: WindowPreferences,
  observed: { mode: DisplayWindowMode; minimized?: boolean; bounds: LogicalWindowBounds },
  monitors: readonly MonitorWorkArea[],
): WindowPreferences {
  if (observed.mode !== 'windowed' || observed.minimized) return prefs;
  if (observed.bounds.width < MIN_WINDOW_WIDTH || observed.bounds.height < MIN_WINDOW_HEIGHT) {
    return prefs;
  }
  return {
    ...prefs,
    lastNormalBounds: validateWindowBounds(observed.bounds, monitors),
  };
}

export function loadWindowPreferences(storage: Pick<Storage, 'getItem'> | null): WindowPreferences {
  const def = createDefaultWindowPreferences();
  if (!storage) return def;
  try {
    const raw = storage.getItem(WINDOW_PREFS_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<WindowPreferences>;
    const mode: DisplayWindowMode =
      parsed.mode === 'borderless' || parsed.mode === 'fullscreen' || parsed.mode === 'windowed'
        ? parsed.mode
        : 'windowed';
    const prevNonFullscreenMode: 'windowed' | 'borderless' =
      parsed.prevNonFullscreenMode === 'borderless' ? 'borderless' : 'windowed';
    return {
      mode,
      prevNonFullscreenMode,
      lastNormalBounds: validateWindowBounds(parsed.lastNormalBounds, []),
    };
  } catch {
    return def;
  }
}

export function saveWindowPreferences(
  storage: Pick<Storage, 'setItem'> | null,
  prefs: WindowPreferences,
): { ok: boolean; error?: string } {
  if (!storage) return { ok: false, error: 'storage unavailable' };
  try {
    storage.setItem(WINDOW_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

type TauriInvoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

export function detectTauriInvoke(): TauriInvoke | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: TauriInvoke };
    __TAURI__?: { core?: { invoke?: TauriInvoke }; tauri?: { invoke?: TauriInvoke } };
  };
  return w.__TAURI_INTERNALS__?.invoke ?? w.__TAURI__?.core?.invoke ?? w.__TAURI__?.tauri?.invoke ?? null;
}

export interface NativeHostWindowState {
  mode?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  maximized?: boolean;
  minimized?: boolean;
  monitors?: MonitorWorkArea[];
}

function parseModeSafe(raw: unknown): DisplayWindowMode | null {
  if (raw === 'windowed' || raw === 'borderless' || raw === 'fullscreen') return raw;
  return null;
}

/**
 * Native Tauri Window & Saves-Directory Controller (B4-28 / F16):
 * - Restores persisted display mode & sanitized normal bounds on startup from authoritative host state.
 * - Continuously tracks live normal window bounds & monitor work areas (`syncFromHost`).
 * - Persists mode changes synchronously so immediate reloads never lose mode; flushes pending writes on close.
 * - Zero-arg `open_saves_dir` command so host resolves `--isolated-profile` safely!
 */
export class DesktopWindowController {
  private prefs: WindowPreferences;
  private closing = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastKnownMonitors: MonitorWorkArea[] = [];
  private readonly invoke: TauriInvoke | null;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;

  constructor(opts?: {
    invoke?: TauriInvoke | null;
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  }) {
    this.invoke = opts?.invoke !== undefined ? opts.invoke : detectTauriInvoke();
    this.storage = opts?.storage !== undefined ? opts.storage : typeof localStorage !== 'undefined' ? localStorage : null;
    this.prefs = loadWindowPreferences(this.storage);
  }

  public get isNativeDesktop(): boolean {
    return Boolean(this.invoke);
  }

  public get currentMode(): DisplayWindowMode {
    return this.prefs.mode;
  }

  public get preferences(): WindowPreferences {
    return this.prefs;
  }

  private persistNow(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    saveWindowPreferences(this.storage, this.prefs);
  }

  public stopForClose(): void {
    // F16: Flush any pending unsaved geometry/mode write synchronously BEFORE blocking future writes!
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
      saveWindowPreferences(this.storage, this.prefs);
    }
    this.closing = true;
  }

  /** Read authoritative live window geometry/mode/monitors from native host and update normal bounds cleanly. */
  public async syncFromHost(opts?: { persist?: boolean }): Promise<NativeHostWindowState | null> {
    if (!this.invoke || this.closing) return null;
    try {
      // Pass {} so mock/native hosts expecting an args object never throw on undefined!
      const host = await this.invoke<NativeHostWindowState>('get_window_state', {});
      if (!host || typeof host !== 'object') return null;
      if (Array.isArray(host.monitors) && host.monitors.length > 0) {
        this.lastKnownMonitors = host.monitors;
      }
      const hostMode = parseModeSafe(host.mode) ?? this.prefs.mode;
      const liveW =
        typeof host.width === 'number' && Number.isFinite(host.width) && host.width > 0
          ? host.width
          : typeof window !== 'undefined'
            ? window.innerWidth
            : this.prefs.lastNormalBounds.width;
      const liveH =
        typeof host.height === 'number' && Number.isFinite(host.height) && host.height > 0
          ? host.height
          : typeof window !== 'undefined'
            ? window.innerHeight
            : this.prefs.lastNormalBounds.height;
      const liveX =
        typeof host.x === 'number' && Number.isFinite(host.x) ? host.x : this.prefs.lastNormalBounds.x;
      const liveY =
        typeof host.y === 'number' && Number.isFinite(host.y) ? host.y : this.prefs.lastNormalBounds.y;

      const updated = mergeNormalBoundsUpdate(
        this.prefs,
        {
          mode: hostMode,
          minimized: Boolean(host.minimized),
          bounds: {
            x: liveX,
            y: liveY,
            width: liveW,
            height: liveH,
            maximized: Boolean(host.maximized),
            monitorName: this.prefs.lastNormalBounds.monitorName ?? null,
          },
        },
        this.lastKnownMonitors,
      );
      const changed =
        updated.lastNormalBounds.width !== this.prefs.lastNormalBounds.width ||
        updated.lastNormalBounds.height !== this.prefs.lastNormalBounds.height ||
        updated.lastNormalBounds.x !== this.prefs.lastNormalBounds.x ||
        updated.lastNormalBounds.y !== this.prefs.lastNormalBounds.y ||
        updated.mode !== hostMode;
      this.prefs = {
        ...updated,
        mode: hostMode,
      };
      if (changed && opts?.persist !== false) {
        this.scheduleSave();
      }
      return host;
    } catch {
      return null;
    }
  }

  /**
   * F16: Startup restore — query authoritative host state & monitors, sanitize saved normal bounds,
   * apply saved display mode when host differs (e.g. restarting after closing in fullscreen/borderless),
   * and reconcile `currentMode` to whatever the host actually confirmed!
   */
  public async restoreOnStartup(): Promise<{ ok: boolean; mode: DisplayWindowMode; error?: string }> {
    if (!this.invoke || this.closing) {
      return { ok: true, mode: this.prefs.mode };
    }
    const desired = loadWindowPreferences(this.storage);
    this.prefs = desired;

    let host: NativeHostWindowState | null = null;
    try {
      host = await this.invoke<NativeHostWindowState>('get_window_state', {});
      if (host && Array.isArray(host.monitors) && host.monitors.length > 0) {
        this.lastKnownMonitors = host.monitors;
      }
    } catch {
      host = null;
    }

    const sanitizedBounds = validateWindowBounds(desired.lastNormalBounds, this.lastKnownMonitors);
    const hostMode = parseModeSafe(host?.mode);

    // If user saved fullscreen/borderless OR non-default normal geometry, apply to native host on startup!
    const needsApply =
      desired.mode !== 'windowed' ||
      (hostMode !== null && hostMode !== desired.mode) ||
      (typeof host?.width === 'number' &&
        typeof host?.height === 'number' &&
        (desired.lastNormalBounds.width !== DEFAULT_WINDOW_WIDTH ||
          desired.lastNormalBounds.height !== DEFAULT_WINDOW_HEIGHT) &&
        (host.width !== sanitizedBounds.width || host.height !== sanitizedBounds.height));

    if (needsApply) {
      try {
        const applied = await this.invoke<NativeHostWindowState>('set_window_mode', {
          mode: desired.mode,
          x: sanitizedBounds.x,
          y: sanitizedBounds.y,
          width: sanitizedBounds.width,
          height: sanitizedBounds.height,
        });
        const confirmedMode = parseModeSafe(applied?.mode) ?? desired.mode;
        this.prefs = {
          ...desired,
          mode: confirmedMode,
          lastNormalBounds: sanitizedBounds,
        };
        this.persistNow();
        return { ok: true, mode: confirmedMode };
      } catch (err) {
        // Reconcile honestly with actual host mode on failure (never lie to UI!)
        const fallbackMode = hostMode ?? 'windowed';
        this.prefs = { ...desired, mode: fallbackMode, lastNormalBounds: sanitizedBounds };
        return {
          ok: false,
          mode: fallbackMode,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    // Host already matches windowed default: capture live host geometry cleanly
    if (host && hostMode === 'windowed') {
      const merged = mergeNormalBoundsUpdate(
        { ...desired, lastNormalBounds: sanitizedBounds },
        {
          mode: 'windowed',
          minimized: Boolean(host.minimized),
          bounds: {
            x: typeof host.x === 'number' ? host.x : sanitizedBounds.x,
            y: typeof host.y === 'number' ? host.y : sanitizedBounds.y,
            width: typeof host.width === 'number' ? host.width : sanitizedBounds.width,
            height: typeof host.height === 'number' ? host.height : sanitizedBounds.height,
            maximized: Boolean(host.maximized),
          },
        },
        this.lastKnownMonitors,
      );
      this.prefs = merged;
    }
    return { ok: true, mode: this.prefs.mode };
  }

  public async setMode(nextMode: DisplayWindowMode): Promise<{ ok: boolean; mode: DisplayWindowMode; error?: string }> {
    if (this.closing) return { ok: false, mode: this.prefs.mode, error: '窗口正在关闭。' };
    if (!this.invoke) {
      return { ok: false, mode: this.prefs.mode, error: '浏览器模式不支持原生窗口切换。' };
    }
    const prevMode = this.prefs.mode;
    const prevNonFs = this.prefs.prevNonFullscreenMode;
    // F16: Before leaving windowed mode, sample latest live normal bounds so F11/Alt+Enter sends true window size!
    if (prevMode === 'windowed' && nextMode !== 'windowed') {
      await this.syncFromHost({ persist: false });
    }
    try {
      const bounds = validateWindowBounds(this.prefs.lastNormalBounds, this.lastKnownMonitors);
      const res = await this.invoke<NativeHostWindowState>('set_window_mode', {
        mode: nextMode,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      });
      const confirmedMode = parseModeSafe(res?.mode) ?? nextMode;
      this.prefs = {
        ...this.prefs,
        mode: confirmedMode,
        prevNonFullscreenMode: confirmedMode === 'fullscreen' ? prevNonFs : confirmedMode,
        lastNormalBounds: bounds,
      };
      // F16: Persist immediately so reload right after F11/Alt+Enter NEVER reads stale mode!
      this.persistNow();
      return { ok: true, mode: confirmedMode };
    } catch (err) {
      // Restore previous mode on host failure and allow subsequent retries!
      this.prefs = { ...this.prefs, mode: prevMode, prevNonFullscreenMode: prevNonFs };
      return {
        ok: false,
        mode: prevMode,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  public async openSavesDir(): Promise<{ ok: boolean; path?: string; error?: string }> {
    if (!this.invoke) {
      return { ok: false, error: '当前为浏览器环境，存档位于浏览器本地存储中。' };
    }
    try {
      const resolvedPath = await this.invoke<string>('open_saves_dir');
      return { ok: true, path: resolvedPath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  public scheduleSave(): void {
    if (this.closing) return;
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      if (!this.closing) {
        saveWindowPreferences(this.storage, this.prefs);
      }
    }, 150);
  }
}
