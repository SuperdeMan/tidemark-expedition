/**
 * Deterministic PRNG (Mulberry32) & Tri-Stream isolation per FINAL-DESIGN.md §7.1:
 * CombatPRNG, LootPRNG, and VFXParticlePRNG are strictly isolated so changing visual
 * quality or refresh rate NEVER perturbs combat hits, crits, or drops.
 */
export class SeededPRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  public getState(): number {
    return this.state >>> 0;
  }

  public setState(state: number): void {
    this.state = state >>> 0;
  }

  /** Returns deterministic float in [0, 1). */
  public nextFloat(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns deterministic integer in [min, max] inclusive. */
  public nextInt(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.nextFloat() * (max - min + 1));
  }

  /** Returns true with probability p in [0, 1]. */
  public chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.nextFloat() < probability;
  }
}

export class TriStreamRNG {
  public readonly combat: SeededPRNG;
  public readonly loot: SeededPRNG;
  public readonly vfx: SeededPRNG;

  constructor(baseSeed: number) {
    const s = baseSeed >>> 0;
    this.combat = new SeededPRNG((s ^ 0x9e3779b9) >>> 0);
    this.loot = new SeededPRNG((s ^ 0x85ebca6b) >>> 0);
    this.vfx = new SeededPRNG((s ^ 0xc2b2ae35) >>> 0);
  }

  public snapshot(): { combat: number; loot: number; vfx: number } {
    return {
      combat: this.combat.getState(),
      loot: this.loot.getState(),
      vfx: this.vfx.getState(),
    };
  }

  public restore(snap: { combat: number; loot: number; vfx: number }): void {
    this.combat.setState(snap.combat);
    this.loot.setState(snap.loot);
    this.vfx.setState(snap.vfx);
  }
}

/** Deterministic FNV-1a 32-bit hash for legacy compatibility. */
export function fnv1aHash(values: number[]): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < values.length; i++) {
    const v = Math.round(values[i] * 1000) | 0;
    h ^= v & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Exact raw-bit FNV-1a 32-bit hash over integer streams (no *1000 truncation!).
 * Preserves all 32 bits of Mulberry32 PRNG states and high-precision integer encodings.
 */
export function fnv1aHashRawU32(values: number[]): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] >>> 0;
    h ^= v & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
