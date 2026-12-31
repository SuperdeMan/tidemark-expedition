import type { DojoLoadoutSpec } from './dojoLoadout';

export interface LoadoutArtHandle {
  coversDojoLoadout(spec: DojoLoadoutSpec): boolean;
  destroy(): void;
  getActiveJobRetainedTextureUrls?(): readonly string[];
}

export interface DojoLoadoutUiState {
  loading: boolean;
  error: string | null;
}

interface PendingCommit<TArt extends LoadoutArtHandle> {
  art: TArt | null;
  commit: () => void;
}

/**
 * Monotonic, race-safe async loadout switcher for Dojo viewports.
 * - Keeps the old combo rendering while preloading the next bundle.
 * - Drops & destroys stale out-of-order responses (A -> B -> C) or post-destroy responses.
 * - Commits simulation mutations and art swaps strictly at the logic step boundary.
 * - Preserves old combo & exposes retry on failure.
 */
export class DojoLoadoutController<TArt extends LoadoutArtHandle> {
  private requestSeq = 0;
  private destroyed = false;
  private loading = false;
  private error: string | null = null;
  private activeArt: TArt | null = null;
  private pendingCommit: PendingCommit<TArt> | null = null;
  private lastFailed: { spec: DojoLoadoutSpec; commit: () => void } | null = null;

  constructor(
    private readonly loader: (spec: DojoLoadoutSpec) => Promise<TArt>,
    private readonly onStateChange?: (state: DojoLoadoutUiState) => void
  ) {}

  public setInitialArt(art: TArt): void {
    if (this.destroyed) {
      art.destroy();
      return;
    }
    this.activeArt = art;
    this.loading = false;
    this.error = null;
    this.emitState();
  }

  public getActiveArt(): TArt | null {
    return this.activeArt;
  }

  public isBusy(): boolean {
    return this.loading || this.pendingCommit !== null;
  }

  public getState(): DojoLoadoutUiState {
    return { loading: this.loading, error: this.error };
  }

  public requestSwitch(spec: DojoLoadoutSpec, commit: () => void): Promise<boolean> {
    if (this.destroyed) return Promise.resolve(false);
    const reqId = ++this.requestSeq;

    if (this.pendingCommit) {
      this.pendingCommit.art?.destroy();
      this.pendingCommit = null;
    }
    this.lastFailed = null;
    this.error = null;

    if (this.activeArt && this.activeArt.coversDojoLoadout(spec)) {
      this.loading = false;
      this.pendingCommit = { art: null, commit };
      this.emitState();
      return Promise.resolve(true);
    }

    this.loading = true;
    this.emitState();

    return this.loader(spec).then(
      (nextArt) => {
        if (this.destroyed || reqId !== this.requestSeq) {
          nextArt.destroy();
          return false;
        }
        this.pendingCommit = { art: nextArt, commit };
        this.emitState();
        return true;
      },
      (reason: unknown) => {
        if (this.destroyed || reqId !== this.requestSeq) {
          return false;
        }
        this.loading = false;
        this.error = reason instanceof Error ? reason.message : String(reason);
        this.lastFailed = { spec, commit };
        this.emitState();
        return false;
      }
    );
  }

  public retryLastFailed(): Promise<boolean> {
    if (this.destroyed || !this.lastFailed) return Promise.resolve(false);
    const { spec, commit } = this.lastFailed;
    this.lastFailed = null;
    return this.requestSwitch(spec, commit);
  }

  /**
   * Flush a ready loadout switch strictly at the logic step boundary.
   * `onApply` receives `(nextArt, oldArt, commit)` and must swap all sprite references
   * to `nextArt` BEFORE destroying `oldArt`.
   */
  public flushPendingCommit(
    onApply: (nextArt: TArt | null, oldArt: TArt | null, commit: () => void) => void
  ): boolean {
    if (this.destroyed || !this.pendingCommit) return false;
    const { art, commit } = this.pendingCommit;
    this.pendingCommit = null;
    const oldArt = art ? this.activeArt : null;
    if (art) {
      this.activeArt = art;
    }
    this.loading = false;
    this.error = null;
    onApply(art, oldArt, commit);
    this.emitState();
    return true;
  }

  public destroy(): void {
    this.destroyed = true;
    this.requestSeq += 1;
    this.loading = false;
    this.lastFailed = null;
    if (this.pendingCommit) {
      this.pendingCommit.art?.destroy();
      this.pendingCommit = null;
    }
    if (this.activeArt) {
      this.activeArt.destroy();
      this.activeArt = null;
    }
  }

  private emitState(): void {
    this.onStateChange?.({ loading: this.loading, error: this.error });
  }
}
