import type { SaveStorageAdapter } from '@core/persistence';

export interface TauriInternalsLike {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

export function getTauriInternals(): TauriInternalsLike | null {
  if (typeof window === 'undefined') return null;
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternalsLike })
    .__TAURI_INTERNALS__;
  return internals && typeof internals.invoke === 'function' ? internals : null;
}

/**
 * Pure web browser localStorage adapter (kept outside src/core for strict zero-DOM core boundary).
 */
export class BrowserLocalStorageAdapter implements SaveStorageAdapter {
  public warn?: (message:string) => void;
  private readonly prefix: string;

  constructor(prefix = 'tidemark_expedition_v1:') {
    this.prefix = prefix;
  }

  public readText(key: string): string | null {
    return window.localStorage.getItem(this.prefix + key);
  }

  public writeTextAtomic(key: string, value: string): void {
    window.localStorage.setItem(this.prefix + key, value);
  }

  public remove(key: string): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(this.prefix + key);
  }

  public listKeys(): string[] {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(this.prefix)) {
        keys.push(k.slice(this.prefix.length));
      }
    }
    return keys;
  }
}

/** Disk is authoritative. A failed primary remains at the head of the queue for an exact retry. */
export class TauriAuthoritativeStorageAdapter implements SaveStorageAdapter {
  private readonly cache = new Map<string,string>();
  private readonly queue: Array<{key:string; value:string | null}> = [];
  private readonly callbacks: Array<() => void> = [];
  private draining?: Promise<void>;
  private hydration?: Promise<{restoredKeyCount:number; recoveredFromNativeDisk:boolean}>;
  public lastNativeError: string | null = null;
  public onNativeWriteError?: (key:string, err:string) => void;
  public onChange?: () => void;
  public warn?: (message:string) => void;
  public hydrated = false;

  constructor(private readonly tauri: TauriInternalsLike, private readonly prefix = 'tidemark_expedition_v1:') {}

  public hydrateFromNativeDisk() {
    this.hydration ??= this.readDisk().catch(err => {
      this.hydration = undefined;
      throw err;
    });
    return this.hydration;
  }

  private async readDisk() {
    // Never turn a directory or permission error into an empty roster.
    const keys = await this.tauri.invoke('list_save_keys', {});
    if (!Array.isArray(keys) || keys.some(k => typeof k !== 'string')) throw Error('无法读取角色存档目录');
    const disk = new Map<string,string>();
    for (const key of keys) {
      const text = await this.tauri.invoke('read_save_key', {key});
      if (typeof text !== 'string') throw Error('无法读取存档 ' + key);
      disk.set(key,text);
    }
    let hadMirror = false;
    try {
      if (typeof window !== 'undefined') {
        const local = window.localStorage;
        for (let i=0; i<local.length; i++) {
          const key = local.key(i);
          if (!key?.startsWith(this.prefix)) continue;
          hadMirror = true;
          // Browser-only saves are a fallback solely on a confirmed first launch.
          if (!disk.size) this.cache.set(key.slice(this.prefix.length),local.getItem(key) ?? '');
        }
      }
    } catch { /* A native game does not require a browser mirror. */ }
    for (const [key,text] of disk) {
      this.cache.set(key,text);
      this.mirror(key,text);
    }
    this.hydrated = true;
    return {restoredKeyCount:disk.size,recoveredFromNativeDisk:disk.size>0 && !hadMirror};
  }

  private mirror(key:string, value:string | null) {
    try {
      if (typeof window === 'undefined') return;
      if (value === null) window.localStorage.removeItem(this.prefix+key);
      else window.localStorage.setItem(this.prefix+key,value);
    } catch { /* Disk is already durable. */ }
  }

  public readText(key:string) {
    return this.cache.get(key) ?? null;
  }

  public listKeys() { return [...this.cache.keys()]; }
  public hasPendingWrites() { return this.queue.length > 0; }

  public afterCommit(callback: () => void) {
    if (this.queue.length) this.callbacks.push(callback);
    else callback();
  }

  public writeTextAtomic(key:string, value:string) { this.enqueue(key,value); }
  public remove(key:string) { this.enqueue(key,null); }

  private enqueue(key:string, value:string | null) {
    if (!this.hydrated) throw Error('存档读取尚未完成');
    if (this.lastNativeError) throw Error(this.lastNativeError);
    this.queue.push({key,value});
    this.startQueue();
  }

  private startQueue() {
    if (!this.draining && !this.lastNativeError && this.queue.length) {
      this.draining = this.drain().finally(() => {
        this.draining = undefined;
        if (!this.queue.length) {
          for (const callback of this.callbacks.splice(0)) callback();
        }
        this.onChange?.();
        this.startQueue();
      });
      this.onChange?.();
    }
  }

  private async drain() {
    while (this.queue.length) {
      const {key,value} = this.queue[0];
      try {
        const ack = value === null
          ? await this.tauri.invoke('delete_save_key',{key})
          : await this.tauri.invoke('atomic_save_key',{key,content:value});
        if (value === null ? typeof ack !== 'boolean' : !(ack === true || (typeof ack === 'string' && ack))) {
          throw Error('磁盘未确认写入 ' + key);
        }
        if (value === null) this.cache.delete(key);
        else this.cache.set(key,value);
        this.mirror(key,value);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (/_backup_[0-4]$/.test(key)) {
          this.warn?.('主存档已保存，滚动备份写入失败。' + message);
        } else {
          this.lastNativeError = message;
          this.onNativeWriteError?.(key,message);
          return;
        }
      }
      this.queue.shift();
    }
  }

  public retry() {
    this.lastNativeError = null;
    this.startQueue();
    this.onChange?.();
  }

  public async flushNativeWrites() {
    while ((this.draining || this.queue.length > 0) && !this.lastNativeError) {
      this.startQueue();
      if (this.draining) await this.draining;
    }
    if (this.lastNativeError) throw Error(this.lastNativeError);
  }
}

export interface PlatformStorageBundle {
  adapter: BrowserLocalStorageAdapter | TauriAuthoritativeStorageAdapter;
  isNativeTauri: boolean;
  hydrate: () => Promise<{ restoredKeyCount: number; recoveredFromNativeDisk: boolean }>;
  flush: () => Promise<void>;
}

export function createPlatformStorage(): PlatformStorageBundle {
  const tauri = getTauriInternals();
  if (tauri) {
    const adapter = new TauriAuthoritativeStorageAdapter(tauri);
    return {
      adapter,
      isNativeTauri: true,
      hydrate: () => adapter.hydrateFromNativeDisk(),
      flush: () => adapter.flushNativeWrites(),
    };
  }
  const adapter = new BrowserLocalStorageAdapter();
  return {
    adapter,
    isNativeTauri: false,
    hydrate: async () => ({ restoredKeyCount: 0, recoveredFromNativeDisk: false }),
    flush: async () => undefined,
  };
}
