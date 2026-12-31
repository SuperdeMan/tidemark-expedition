import { describe, expect, it, vi } from 'vitest';
import {
  DualSlotSaveManager,
  createDefaultAccountState,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
} from '../src/core/index';
import { TauriAuthoritativeStorageAdapter } from '../src/platform/storageAdapters';
import {
  CloseCoordinator,
  type CloseHostBridge,
  type CloseStorageBridge,
} from '../src/platform/closeCoordinator';
import { isViewportFrozenSaveState } from '../src/ui/SaveState';

const world = loadM1CampaignData();

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeMockHost(opts?: { isNative?: boolean; pendingOnReady?: number | null; confirmFailOnce?: boolean }) {
  const listeners = new Set<(id: number) => void>();
  const confirmed: number[] = [];
  const beforeUnloadStates: boolean[] = [];
  let confirmAttempts = 0;
  let readyCalls = 0;
  const host: CloseHostBridge = {
    isNative: opts?.isNative ?? true,
    notifyReady: async () => {
      readyCalls++;
      return opts?.pendingOnReady ?? null;
    },
    confirmClose: async (requestId: number) => {
      confirmAttempts++;
      if (opts?.confirmFailOnce && confirmAttempts === 1) {
        throw Error('native destroy ipc failed');
      }
      confirmed.push(requestId);
      return true;
    },
    onCloseRequested: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setBeforeUnloadGuard: (active) => {
      beforeUnloadStates.push(active);
    },
  };
  return {
    host,
    confirmed,
    beforeUnloadStates,
    getReadyCalls: () => readyCalls,
    triggerClose: (id: number) => {
      for (const fn of [...listeners]) fn(id);
    },
  };
}

function makeBridge(adapter: TauriAuthoritativeStorageAdapter): CloseStorageBridge {
  return {
    hasPendingWrites: () => adapter.hasPendingWrites(),
    getLastError: () => adapter.lastNativeError,
    flush: () => adapter.flushNativeWrites(),
    retry: () => adapter.retry(),
  };
}

describe('1A-01: CloseCoordinator graceful shutdown & save-drain guarantees', () => {
  it('confirms immediately when idle and ignores stale or duplicate request IDs', async () => {
    const disk = new Map<string, string>();
    const adapter = new TauriAuthoritativeStorageAdapter({
      invoke: async (cmd, args) => {
        if (cmd === 'list_save_keys') return [];
        disk.set(String(args!.key), String(args!.content));
        return true;
      },
    });
    await adapter.hydrateFromNativeDisk();
    const mock = makeMockHost();
    const coord = new CloseCoordinator(mock.host, makeBridge(adapter));
    coord.attach();

    await coord.requestClose(2);
    expect(coord.getSnapshot().phase).toBe('confirmed');
    expect(mock.confirmed).toEqual([2]);

    // Stale or duplicate request after confirmation must be a strict no-op
    await coord.requestClose(1);
    await coord.requestClose(2);
    await coord.requestClose(3);
    expect(mock.confirmed).toEqual([2]);
    coord.dispose();
  });

  it('waits for delayed primary ack and coalesces repeated close clicks into one confirmation', async () => {
    const gate = deferred<boolean>();
    const disk = new Map<string, string>();
    let writes = 0;
    const adapter = new TauriAuthoritativeStorageAdapter({
      invoke: async (cmd, args) => {
        if (cmd === 'list_save_keys') return [];
        writes++;
        if (writes === 1) await gate.promise;
        disk.set(String(args!.key), String(args!.content));
        return true;
      },
    });
    await adapter.hydrateFromNativeDisk();
    const sm = new DualSlotSaveManager(adapter);
    const mock = makeMockHost();
    const coord = new CloseCoordinator(mock.host, makeBridge(adapter));
    adapter.onChange = () => coord.notifyStorageChange();
    coord.attach();

    const p = createStarterProfile(world.gearPool);
    p.materials.gold = 9999;
    expect(sm.saveProfile(p).pending).toBe(true);

    const p1 = coord.requestClose(1);
    const p2 = coord.requestClose(1); // duplicate click while closing
    expect(coord.getSnapshot().phase).toBe('closing');
    expect(mock.confirmed).toEqual([]);

    gate.resolve(true);
    await Promise.all([p1, p2]);
    expect(coord.getSnapshot().phase).toBe('confirmed');
    expect(mock.confirmed).toEqual([1]);
    expect(new DualSlotSaveManager({
      readText: (k) => disk.get(k) ?? null,
      writeTextAtomic: (k, v) => { disk.set(k, v); },
      remove: (k) => { disk.delete(k); },
      listKeys: () => [...disk.keys()],
    }).loadProfile().data?.materials.gold).toBe(9999);
    coord.dispose();
  });

  it('waits for follow-up writes enqueued inside afterCommit callbacks (e.g. settlement return-to-town)', async () => {
    const firstGate = deferred<boolean>();
    const secondGate = deferred<boolean>();
    const writtenKeys: string[] = [];
    const adapter = new TauriAuthoritativeStorageAdapter({
      invoke: async (cmd, args) => {
        if (cmd === 'list_save_keys') return [];
        const key = String(args!.key);
        if (key.startsWith('profile_slot_')) await firstGate.promise;
        if (key.startsWith('account_slot_')) await secondGate.promise;
        writtenKeys.push(key);
        return true;
      },
    });
    await adapter.hydrateFromNativeDisk();
    const sm = new DualSlotSaveManager(adapter);
    const mock = makeMockHost();
    const coord = new CloseCoordinator(mock.host, makeBridge(adapter));
    adapter.onChange = () => coord.notifyStorageChange();
    coord.attach();

    const p = createStarterProfile(world.gearPool);
    const acct = createDefaultAccountState(p);
    sm.saveProfile(p);
    const followUp = coord.trackTask(new Promise<void>((resolve) => {
      sm.afterCommit(() => {
        sm.saveAccount(acct);
        resolve();
      });
    }));

    const closing = coord.requestClose(5);
    expect(mock.confirmed).toEqual([]);

    firstGate.resolve(true);
    await followUp;
    // Account summary write is now in flight; window must still stay alive
    expect(mock.confirmed).toEqual([]);
    expect(coord.getSnapshot().phase).toBe('closing');

    secondGate.resolve(true);
    await closing;
    expect(coord.getSnapshot().phase).toBe('confirmed');
    expect(mock.confirmed).toEqual([5]);
    expect(writtenKeys.some((k) => k.startsWith('profile_slot_'))).toBe(true);
    expect(writtenKeys.some((k) => k.startsWith('account_slot_'))).toBe(true);
    coord.dispose();
  });

  it('surfaces primary failure immediately during multi-step bulk vault deposit and finishes cleanly on retry', async () => {
    let failProfile = true;
    const disk = new Map<string, string>();
    const adapter = new TauriAuthoritativeStorageAdapter({
      invoke: async (cmd, args) => {
        if (cmd === 'list_save_keys') return [];
        const key = String(args!.key);
        if (failProfile && key.startsWith('profile_slot_')) throw Error('ENOSPC');
        disk.set(key, String(args!.content));
        return true;
      },
    });
    await adapter.hydrateFromNativeDisk();
    const sm = new DualSlotSaveManager(adapter);
    const p = createStarterProfile(world.gearPool);
    const g1 = instantiateGear(world.gearPool[0], 'bulk_item_1');
    const g2 = instantiateGear(world.gearPool[1], 'bulk_item_2');
    p.inventory.push(g1, g2);
    const acct = createDefaultAccountState(p);

    const mock = makeMockHost();
    const coord = new CloseCoordinator(mock.host, makeBridge(adapter));
    adapter.onChange = () => coord.notifyStorageChange();
    coord.attach();

    const depositPromise = coord.trackTask(sm.depositMissingGear(p, acct, [g1.uid, g2.uid]));
    await coord.requestClose(7);

    // Must immediately enter failed state instead of deadlocking on depositMissingGear
    expect(coord.getSnapshot().phase).toBe('failed');
    expect(coord.getSnapshot().error).toContain('ENOSPC');
    expect(mock.confirmed).toEqual([]);

    // Retry once disk is healthy: completes both items and confirms close exactly once
    failProfile = false;
    await coord.retry();
    const depositResult = await depositPromise;
    expect(depositResult.deposited).toBe(2);
    expect(coord.getSnapshot().phase).toBe('confirmed');
    expect(mock.confirmed).toEqual([7]);

    const cold = new DualSlotSaveManager({
      readText: (k) => disk.get(k) ?? null,
      writeTextAtomic: (k, v) => { disk.set(k, v); },
      remove: (k) => { disk.delete(k); },
      listKeys: () => [...disk.keys()],
    });
    expect(cold.loadAccount().data?.sharedVault.map((g) => g.uid)).toEqual([g1.uid, g2.uid]);
    expect(cold.loadProfile().data?.inventory.some((g) => g.uid === g1.uid || g.uid === g2.uid)).toBe(false);
    coord.dispose();
  });

  it('does not block shutdown on rolling backup failure (warn-only degradation)', async () => {
    const warnings: string[] = [];
    const adapter = new TauriAuthoritativeStorageAdapter({
      invoke: async (cmd, args) => {
        if (cmd === 'list_save_keys') return [];
        const key = String(args!.key);
        if (/_backup_[0-4]$/.test(key)) throw Error('backup write denied');
        return true;
      },
    });
    adapter.warn = (m) => warnings.push(m);
    await adapter.hydrateFromNativeDisk();
    const sm = new DualSlotSaveManager(adapter);
    const mock = makeMockHost();
    const coord = new CloseCoordinator(mock.host, makeBridge(adapter));
    adapter.onChange = () => coord.notifyStorageChange();
    coord.attach();

    sm.saveProfile(createStarterProfile(world.gearPool));
    await coord.requestClose(3);
    expect(coord.getSnapshot().phase).toBe('confirmed');
    expect(mock.confirmed).toEqual([3]);
    expect(warnings.length).toBeGreaterThan(0);
    coord.dispose();
  });

  it('keeps window alive for retry if native confirmClose fails, handles StrictMode remount pendingId, and toggles browser beforeunload only while busy', async () => {
    const adapter = new TauriAuthoritativeStorageAdapter({
      invoke: async (cmd) => (cmd === 'list_save_keys' ? [] : true),
    });
    await adapter.hydrateFromNativeDisk();

    // Confirm failure keeps window alive, keeps freeze state active, and succeeds on retry with same requestId
    const mockNative = makeMockHost({ isNative: true, pendingOnReady: 4, confirmFailOnce: true });
    const coord = new CloseCoordinator(mockNative.host, makeBridge(adapter));
    coord.attach();
    // Wait a tick for notifyReady() -> pendingId 4 -> confirmClose failure
    await new Promise((r) => setTimeout(r, 10));
    expect(coord.getSnapshot().phase).toBe('failed');
    expect(coord.getSnapshot().requestId).toBe(4);
    expect(coord.isClosing()).toBe(true);
    expect(isViewportFrozenSaveState('closing')).toBe(true);
    expect(isViewportFrozenSaveState('failed')).toBe(true);
    expect(isViewportFrozenSaveState('busy')).toBe(false);
    expect(isViewportFrozenSaveState('ready')).toBe(false);
    expect(mockNative.confirmed).toEqual([]);
    await coord.retry();
    expect(coord.getSnapshot().phase).toBe('confirmed');
    expect(mockNative.confirmed).toEqual([4]);
    coord.dispose();

    // Browser mode toggles beforeunload guard only when an in-flight task exists
    const mockBrowser = makeMockHost({ isNative: false });
    const browserCoord = new CloseCoordinator(mockBrowser.host, {
      hasPendingWrites: () => false,
      getLastError: () => null,
      flush: async () => undefined,
      retry: vi.fn(),
    });
    browserCoord.attach();
    const taskGate = deferred<void>();
    const tracked = browserCoord.trackTask(taskGate.promise);
    expect(mockBrowser.beforeUnloadStates.at(-1)).toBe(true);
    taskGate.resolve();
    await tracked;
    expect(mockBrowser.beforeUnloadStates.at(-1)).toBe(false);
    browserCoord.dispose();
  });
});
