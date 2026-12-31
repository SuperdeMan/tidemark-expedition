import { describe, expect, it } from 'vitest';
import { VfxPriorityPool } from '@render/worldSpells';

describe('C2b · VFX Priority Degradation & Reserved Danger-Telegraph Pool', () => {
  it('never evicts danger telegraphs under pool saturation and evicts decorative -> residual -> normal_hit strictly in order', () => {
    const pool = new VfxPriorityPool(54);

    // Reserve 8 critical danger telegraphs
    for (let i = 0; i < 8; i++) {
      const r = pool.push({ kind: 'danger_telegraph', sourceKey: `boss_${i}`, tick: 10, durationTicks: 60 });
      expect(r.accepted).toBe(true);
    }

    // Fill standard pool to capacity 54: 20 decorative, 20 residual, 14 normal_hit
    for (let i = 0; i < 20; i++) pool.push({ kind: 'decorative', sourceKey: `dec_${i}`, tick: 10, durationTicks: 40 });
    for (let i = 0; i < 20; i++) pool.push({ kind: 'residual', sourceKey: `res_${i}`, tick: 10, durationTicks: 40 });
    for (let i = 0; i < 14; i++) pool.push({ kind: 'normal_hit', sourceKey: `hit_${i}`, tick: 10, durationTicks: 40 });
    expect(pool.getActiveStandardCount()).toBe(54);
    expect(pool.getActiveDangerCount()).toBe(8);

    // Saturate with 25 more normal_hit impacts -> MUST evict all 20 decorative FIRST, then 5 residual, ZERO normal_hit, ZERO danger!
    for (let i = 0; i < 25; i++) {
      pool.push({ kind: 'normal_hit', sourceKey: `burst_${i}`, tick: 11, durationTicks: 40 });
    }
    const tel = pool.getTelemetry();
    expect(tel.activeDangerReserved).toBe(8);
    expect(tel.evictedByKind.decorative).toBe(20);
    expect(tel.evictedByKind.residual).toBe(5);
    expect(tel.evictedByKind.normal_hit).toBe(0);

    // Same-source coalescing & low-quality decorative skip
    const dup = pool.push({ kind: 'residual', sourceKey: 'res_same', tick: 12, durationTicks: 20 });
    const dup2 = pool.push({ kind: 'residual', sourceKey: 'res_same', tick: 12, durationTicks: 20 });
    expect(dup.accepted).toBe(true);
    expect(dup2.accepted).toBe(false);

    const lowDec = pool.push({ kind: 'decorative', sourceKey: 'low_1', tick: 12, durationTicks: 20, lowQuality: true });
    expect(lowDec.accepted).toBe(false);
    expect(pool.getTelemetry().coalescedCount).toBe(1);
    expect(pool.getTelemetry().lowQualitySkipped).toBe(1);

    // Room clear restores baseline cleanly
    pool.resetRoom();
    expect(pool.getActiveStandardCount()).toBe(0);
    expect(pool.getActiveDangerCount()).toBe(0);
  });
});
