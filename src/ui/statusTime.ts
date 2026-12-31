import { FIXED_FPS, QUICK_REBOUND_TRIGGER_WINDOW_TICKS, type DungeonRunEngine } from '@core/index';

// Keep the last active frame distinguishable from a ready skill.
export function formatTicksSeconds(ticks: number): string {
  if (ticks > 0 && ticks < FIXED_FPS / 10) return '<0.1s';
  return (Math.max(0,ticks) / FIXED_FPS).toFixed(1) + 's';
}

export function cooldownLabel(ticks:number) {
  return ticks >= 100 * FIXED_FPS ? Math.ceil(ticks / FIXED_FPS) + 's' : formatTicksSeconds(ticks);
}

export function reboundWindow(run: DungeonRunEngine) {
  const p = run.player;
  if (p.state !== 'downed' || (run.weaponRules >= 34 && (p.quickReboundCdTicks ?? 0) > 0)) return 0;
  return Math.max(0, QUICK_REBOUND_TRIGGER_WINDOW_TICKS - p.downedTicks);
}
