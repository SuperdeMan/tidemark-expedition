import { getTauriInternals, TauriAuthoritativeStorageAdapter, type PlatformStorageBundle, type TauriInternalsLike } from './storageAdapters';

export const CLOSE_REQUEST_EVENT = 'tidemark-close-requested';

export type ClosePhase = 'open' | 'closing' | 'failed' | 'confirmed';

export interface CloseSnapshot {
  phase: ClosePhase;
  requestId: number | null;
  error: string | null;
  inFlightTasks: number;
}

export interface CloseHostBridge {
  readonly isNative: boolean;
  notifyReady: () => Promise<number | null>;
  confirmClose: (requestId: number) => Promise<boolean>;
  onCloseRequested: (listener: (requestId: number) => void) => () => void;
  setBeforeUnloadGuard?: (active: boolean) => void;
}

export interface CloseStorageBridge {
  hasPendingWrites: () => boolean;
  getLastError: () => string | null;
  flush: () => Promise<void>;
  retry: () => void;
}

/**
 * Coordinates graceful window shutdown against in-flight multi-step save tasks
 * (boot initialization, bulk vault transfers, reward settlement callbacks) and
 * the native serial write queue.
 */
export class CloseCoordinator {
  private phase: ClosePhase = 'open';
  private activeRequestId: number | null = null;
  private highestRequestId = 0;
  private errorMessage: string | null = null;
  private readonly inFlight = new Set<Promise<unknown>>();
  private readonly listeners = new Set<(snap: CloseSnapshot) => void>();
  private unsubscribeHost: (() => void) | null = null;
  private drainingLoop: Promise<void> | null = null;
  private disposed = false;
  private attached = false;
  private wakeWaiters: Array<() => void> = [];

  constructor(
    private readonly host: CloseHostBridge,
    private readonly storage: CloseStorageBridge,
  ) {}

  public getSnapshot(): CloseSnapshot {
    return {
      phase: this.phase,
      requestId: this.activeRequestId,
      error: this.errorMessage,
      inFlightTasks: this.inFlight.size,
    };
  }

  public isClosing(): boolean {
    return this.phase !== 'open';
  }

  public subscribe(listener: (snap: CloseSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.syncBeforeUnload();
    const snap = this.getSnapshot();
    for (const listener of this.listeners) listener(snap);
  }

  private wake(): void {
    for (const resolve of this.wakeWaiters.splice(0)) resolve();
  }

  private waitForWake(): Promise<void> {
    return new Promise((resolve) => {
      this.wakeWaiters.push(resolve);
    });
  }

  public syncBeforeUnload(): void {
    if (this.host.isNative || !this.host.setBeforeUnloadGuard) return;
    const active = this.storage.hasPendingWrites() || this.inFlight.size > 0;
    this.host.setBeforeUnloadGuard(active);
  }

  /** Install the host close listener before signaling native readiness (handles StrictMode remount). */
  public attach(): () => void {
    this.disposed = false;
    if (this.attached) return () => this.detach();
    this.attached = true;
    this.unsubscribeHost = this.host.onCloseRequested((requestId) => {
      void this.requestClose(requestId);
    });
    this.syncBeforeUnload();
    if (this.host.isNative) {
      void this.host.notifyReady().then((pendingId) => {
        if (!this.attached || this.disposed) return;
        if (typeof pendingId === 'number' && pendingId > 0) {
          void this.requestClose(pendingId);
        }
      }).catch(() => {
        // Native readiness notification failure leaves the window open without trapping the user.
      });
    }
    return () => this.detach();
  }

  public detach(): void {
    this.attached = false;
    this.unsubscribeHost?.();
    this.unsubscribeHost = null;
    if (!this.host.isNative) {
      this.host.setBeforeUnloadGuard?.(false);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.detach();
    this.wake();
    this.listeners.clear();
  }

  /** Track an already-accepted multi-step operation so close waits until all follow-up writes finish. */
  public trackTask<T>(task: Promise<T>): Promise<T> {
    const tracked = task.finally(() => {
      this.inFlight.delete(tracked);
      this.wake();
      this.emit();
    });
    this.inFlight.add(tracked);
    this.emit();
    return tracked;
  }

  /** Notify coordinator whenever underlying storage queue state or write error changes. */
  public notifyStorageChange(): void {
    const err = this.storage.getLastError();
    if (this.phase === 'closing' && err) {
      this.phase = 'failed';
      this.errorMessage = err;
    }
    this.wake();
    this.emit();
  }

  /** Handle a native close request. Repeated clicks coalesce; stale request IDs are ignored. */
  public requestClose(requestId: number): Promise<void> {
    if (this.disposed || this.phase === 'confirmed') return Promise.resolve();
    if (!Number.isInteger(requestId) || requestId <= 0) return Promise.resolve();
    if (requestId < this.highestRequestId) return Promise.resolve();
    if (this.activeRequestId !== null && requestId < this.activeRequestId) return Promise.resolve();

    this.highestRequestId = Math.max(this.highestRequestId, requestId);
    if (this.activeRequestId === null || requestId > this.activeRequestId) {
      this.activeRequestId = requestId;
    }

    if (this.phase === 'open') {
      const existingErr = this.storage.getLastError();
      if (existingErr) {
        this.phase = 'failed';
        this.errorMessage = existingErr;
        this.emit();
        return Promise.resolve();
      }
      this.phase = 'closing';
      this.errorMessage = null;
      this.emit();
    } else if (this.phase === 'failed') {
      // Repeated close while failed keeps the error dialog visible for explicit retry.
      this.emit();
      return Promise.resolve();
    }

    if (!this.drainingLoop) {
      this.drainingLoop = this.runCloseSequence().finally(() => {
        this.drainingLoop = null;
      });
    }
    return this.drainingLoop;
  }

  /** Retry either a failed storage primary write or a failed native close confirmation. */
  public retry(): Promise<void> {
    if (this.disposed || this.phase === 'confirmed') return Promise.resolve();
    const hadStorageError = Boolean(this.storage.getLastError());
    this.errorMessage = null;
    if (this.activeRequestId !== null) {
      this.phase = 'closing';
    }
    this.emit();
    if (hadStorageError) {
      this.storage.retry();
    }
    if (this.activeRequestId !== null && !this.drainingLoop) {
      this.drainingLoop = this.runCloseSequence().finally(() => {
        this.drainingLoop = null;
      });
      return this.drainingLoop;
    }
    return Promise.resolve();
  }

  private async runCloseSequence(): Promise<void> {
    while (!this.disposed && this.phase === 'closing' && this.activeRequestId !== null) {
      const immediateError = this.storage.getLastError();
      if (immediateError) {
        this.phase = 'failed';
        this.errorMessage = immediateError;
        this.emit();
        return;
      }

      // Flush queued writes first; if a primary write fails while an in-flight task is awaiting
      // afterCommit, surface the failure immediately instead of waiting on the blocked task.
      if (this.storage.hasPendingWrites()) {
        try {
          await this.storage.flush();
        } catch (err) {
          if (this.disposed) return;
          this.phase = 'failed';
          this.errorMessage = this.storage.getLastError() ?? (err instanceof Error ? err.message : String(err));
          this.emit();
          return;
        }
      }

      const postFlushError = this.storage.getLastError();
      if (postFlushError) {
        this.phase = 'failed';
        this.errorMessage = postFlushError;
        this.emit();
        return;
      }

      if (this.inFlight.size > 0) {
        // Race the active tasks against a storage-error/progress wake signal so any failed write
        // inside a multi-step flow (e.g. bulk vault deposit) immediately opens the retry UI.
        await Promise.race([
          Promise.allSettled([...this.inFlight]),
          this.waitForWake(),
        ]);
        continue;
      }

      // Yield a microtask so synchronous afterCommit callbacks that enqueue follow-up writes
      // or track new tasks are observed before confirming shutdown.
      await Promise.resolve();
      if (this.disposed || this.phase !== 'closing') return;
      if (this.storage.getLastError() || this.storage.hasPendingWrites() || this.inFlight.size > 0) {
        continue;
      }

      const reqId = this.activeRequestId;
      try {
        const confirmed = await this.host.confirmClose(reqId);
        if (this.disposed) return;
        if (!confirmed) {
          // Stale or rejected request ID: stay alive and wait for retry or a fresh request.
          this.phase = 'failed';
          this.errorMessage = '窗口关闭确认未通过，请重试关闭。';
          this.emit();
          return;
        }
        this.phase = 'confirmed';
        this.errorMessage = null;
        this.emit();
        return;
      } catch (err) {
        if (this.disposed) return;
        this.phase = 'failed';
        this.errorMessage = err instanceof Error ? err.message : String(err);
        this.emit();
        return;
      }
    }
  }
}

export function createPlatformCloseHost(tauriOverride?: TauriInternalsLike | null): CloseHostBridge {
  const tauri = tauriOverride === undefined ? getTauriInternals() : tauriOverride;
  let beforeUnloadHandler: ((e: BeforeUnloadEvent) => void) | null = null;
  return {
    isNative: Boolean(tauri),
    notifyReady: async () => {
      if (!tauri) return null;
      const pending = await tauri.invoke('close_ready', {});
      return typeof pending === 'number' && Number.isInteger(pending) && pending > 0 ? pending : null;
    },
    confirmClose: async (requestId: number) => {
      if (!tauri) return true;
      const ok = await tauri.invoke('confirm_close', { requestId });
      return ok === true;
    },
    onCloseRequested: (listener) => {
      if (typeof window === 'undefined') return () => undefined;
      const handler = (event: Event) => {
        const detail = (event as CustomEvent<{ requestId?: unknown }>).detail;
        if (typeof detail?.requestId === 'number') {
          listener(detail.requestId);
        }
      };
      window.addEventListener(CLOSE_REQUEST_EVENT, handler);
      return () => window.removeEventListener(CLOSE_REQUEST_EVENT, handler);
    },
    setBeforeUnloadGuard: (active) => {
      if (typeof window === 'undefined') return;
      if (active && !beforeUnloadHandler) {
        beforeUnloadHandler = (event: BeforeUnloadEvent) => {
          event.preventDefault();
          event.returnValue = '';
        };
        window.addEventListener('beforeunload', beforeUnloadHandler);
      } else if (!active && beforeUnloadHandler) {
        window.removeEventListener('beforeunload', beforeUnloadHandler);
        beforeUnloadHandler = null;
      }
    },
  };
}

export function createStorageCloseBridge(bundle: PlatformStorageBundle): CloseStorageBridge {
  const native = bundle.adapter instanceof TauriAuthoritativeStorageAdapter ? bundle.adapter : undefined;
  return {
    hasPendingWrites: () => Boolean(native?.hasPendingWrites()),
    getLastError: () => native?.lastNativeError ?? null,
    flush: () => bundle.flush(),
    retry: () => native?.retry(),
  };
}
