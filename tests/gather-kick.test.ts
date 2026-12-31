import { describe, expect, it } from 'vitest';
import { createEmptyRawInput, type Facing } from '../src/core/index';
import { drawKickTarget, KICK_DRAW } from '../src/core/gatherKick';
import { defeatMotion } from '../src/render/enemyMotion';
import { dojo, practice, runFormation } from '../scripts/qa/gather-kick-probes';

describe('power kick draw, release and resistance', () => {
  it('starts the mixed drill on input and groups two living targets before one physical release', () => {
    const ready = practice();
    for (let i = 0; i < 180; i++) ready.step(createEmptyRawInput());
    expect(ready.waitingForPracticeInput).toBe(true);
    expect(ready.tick).toBe(0);
    const r = runFormation();
    expect(r.playerEnd).toEqual(r.origin);
    const light = r.participants.filter((e) => e.weight < KICK_DRAW.heavyWeight);
    const heavies = r.participants.filter((e) => e.weight >= KICK_DRAW.heavyWeight);
    expect(light).toHaveLength(2);
    expect(heavies).toHaveLength(2);
    for (const e of light) {
      expect(e.drawn).toBeGreaterThan(130);
      expect(e.maxStep).toBeLessThan(11);
      const pocket = r.frames.find((f) => f.uid === e.uid && f.raw === 39)!;
      expect(Math.abs(pocket.x - r.origin.x - KICK_DRAW.pocketX)).toBeLessThanOrEqual(16.01);
      expect(Math.abs(pocket.y - r.origin.y)).toBeLessThanOrEqual(16.01);
      expect(pocket.z).toBe(0);
      const hits = r.hits.filter((h) => h.stage === 1 && h.uid === e.uid);
      expect(hits).toHaveLength(1);
      expect(hits[0].raw).toBe(40);
      expect(e.apex).toBeGreaterThan(45);
      const landing = r.landed.find((h) => h.uid === e.uid)!;
      expect(landing.x - pocket.x).toBeGreaterThan(220);
    }
    expect(r.landed.some((e) => e.weak > 0)).toBe(true);
    expect(new Set(r.release.map((h) => h.tick)).size).toBe(1);
    for (const e of heavies) {
      expect(e.drawn).toBe(0);
      expect(e.resisted).toBeGreaterThan(25);
      expect(e.apex).toBe(0);
    }
    expect(r.hits.some((h) => h.uid === heavies[0].uid && h.stage === 1)).toBe(true);
    expect(r.hits.some((h) => h.uid === heavies[1].uid)).toBe(false);
    expect(r.hits.every((h) => h.raw >= 18)).toBe(true);
  });
  it('mirrors the actual pocket and launch instead of scattering left-facing victims to the right', () => {
    const right = runFormation(),
      left = runFormation(-1);
    for (const [i, row] of right.participants.entries()) {
      expect(left.participants[i].dx).toBeCloseTo(-row.dx, 6);
      expect(left.participants[i].dy).toBeCloseTo(row.dy, 6);
    }
    for (const l of left.landed) expect(l.x).toBeLessThan(left.origin.x - 250);
  });
  it('applies the same ground-plane draw in the dojo, retaining v6 movement for old tapes', () => {
    for (const rules of [6, 7] as const) {
      const s = dojo(rules),
        x = s.player.x,
        originalX = s.enemy.x;
      for (let i = 0; i < 37; i++) {
        const input = createEmptyRawInput();
        input.quickSlots.R = i === 0;
        s.step(input);
      }
      if (rules === 6) {
        expect(s.player.x).toBeGreaterThan(x + 75);
        expect(s.enemy.kickDraw).toBeUndefined();
      } else {
        expect(s.player.x).toBe(x);
        expect(s.enemy.x - originalX).toBeGreaterThan(180);
        expect(s.enemy.z).toBe(0);
      }
    }
  });
  it('honors radius, depth, air, wakeup immunity and mass; clamps the pocket at walls', () => {
    const s = dojo(),
      p = s.player,
      e = s.enemy;
    const at = (dx: number, dy: number) => {
      e.x = p.x + dx;
      e.y = p.y + dy;
      e.kickDraw = undefined;
    };
    for (const [x, y] of [
      [380, 0],
      [215, 145],
      [0, 155],
    ]) {
      at(x, y);
      drawKickTarget(e, p, 20, 10);
      expect(e.kickDraw).toBeUndefined();
    }
    for (const state of ['airborne', 'downed', 'quick_rebound', 'grabbed'] as const) {
      at(200, 0);
      e.state = state;
      drawKickTarget(e, p, 20, 10);
      expect(e.kickDraw).toBeUndefined();
    }
    at(180, 0);
    e.state = 'idle';
    e.invulnTicks = 1;
    drawKickTarget(e, p, 20, 10);
    expect(e.kickDraw).toBeUndefined();
    e.invulnTicks = 0;
    e.hitstopTicks = 1;
    drawKickTarget(e, p, 20, 11);
    expect(e.kickDraw).toBeUndefined();
    e.hitstopTicks = 0;
    e.z = 20;
    drawKickTarget(e, p, 20, 12);
    expect(e.kickDraw).toBeUndefined();
    e.z = 0;
    drawKickTarget(e, p, 20, 13, true);
    expect(e.kickDraw).toMatchObject({ resisted: true, dx: 0, dy: 0 });
    const anchor = dojo(7, 'dojo_void_ferman');
    drawKickTarget(anchor.enemy, anchor.player, 20, 14);
    expect(anchor.enemy.kickDraw).toMatchObject({ resisted: true, dx: 0, dy: 0 });
    for (const side of [-1, 1] as Facing[]) {
      p.facing = side;
      p.x = side === 1 ? 1218 : 62;
      at(-side * 70, 0);
      for (let i = 4; i < 40; i++) drawKickTarget(e, p, i, i);
      expect(e.x).toBeGreaterThanOrEqual(56);
      expect(e.x).toBeLessThanOrEqual(1224);
    }
  });
  it('allows a late eligible target once in the active release window', () => {
    let placed = false;
    const r = runFormation(1, (s) => {
      if (!placed && s.player.skillTick === 42) {
        placed = true;
        const back = s.enemies.find((e) => e.uid === 2)!;
        back.x = s.player.x + 155;
        back.y = s.player.y;
      }
    });
    const late = r.hits.filter((h) => h.uid === 2 && h.stage === 1);
    expect(late).toHaveLength(1);
    expect(late[0].raw).toBe(43);
    expect(r.hits.filter((h) => h.stage === 1)).toHaveLength(4);
  });
  it('carries a lethal finishing kick along the same arc as the living target, settling loot only once', () => {
    const live = runFormation();
    const killed = runFormation(1, (s) => {
      if (s.player.skillTick === 39) {
        const target = s.enemies.find((e) => e.uid === 4);
        if (target) target.hp = 1;
      }
    });
    const deaths = killed.deaths.filter((d) => d.uid === 4);
    expect(deaths).toHaveLength(1);
    const death = deaths[0];
    expect(death.launch?.vx).toBe(450);
    for (const age of [0, 3, 12, 25, 35, 57]) {
      const art = defeatMotion(death, death.tick + age),
        body = live.frames.find((f) => f.uid === 4 && f.tick === death.tick + age)!;
      expect(art.x).toBeCloseTo(body.x, 6);
      expect(art.z).toBeCloseTo(body.z, 6);
    }
    expect(defeatMotion(death, death.tick + 120).done).toBe(true);
    expect(killed.hits.filter((h) => h.uid === 4 && h.tick > death.tick)).toEqual([]);
  });
  it('stops drawing during pause, hitstop, target replacement and room changes', () => {
    const s = dojo();
    const a = createEmptyRawInput();
    a.quickSlots.R = true;
    s.step(a);
    for (let i = 0; i < 9; i++) s.step(createEmptyRawInput());
    const x = s.enemy.x;
    const tick = s.tick;
    s.paused = true;
    for (let i = 0; i < 20; i++) s.step(createEmptyRawInput());
    expect(s.tick).toBe(tick);
    expect(s.enemy.x).toBe(x);
    s.paused = false;
    s.player.hitstopTicks = 3;
    for (let i = 0; i < 3; i++) s.step(createEmptyRawInput());
    expect(s.enemy.x).toBe(x);
    s.startAwakeningDrill('striker');
    s.step(createEmptyRawInput());
    expect(s.enemy.kickDraw).toBeUndefined();
    const run = practice();
    run.step(a);
    for (let i = 0; i < 8; i++) run.step(createEmptyRawInput());
    expect(run.enemies.some((e) => e.kickDraw)).toBe(true);
    run.enterRoom(run.currentRoomCoord, 'west', true);
    for (let i = 0; i < 5; i++) run.step(createEmptyRawInput());
    expect(run.enemies.some((e) => e.kickDraw)).toBe(false);
  });
});
