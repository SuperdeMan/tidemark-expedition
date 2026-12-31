import {
  CombatSimulation,
  createEmptyRawInput,
  loadM1CampaignData,
  loadValidatedGameData,
  type Facing,
  type DungeonRunEngine,
  type WeaponRules,
} from '../../src/core/index';
import type {DefeatedEnemy} from '../../src/core/enemyFeedback';
import { createKickPractice } from '../../src/core/kickPractice';

export const data = loadValidatedGameData(),
  world = loadM1CampaignData();
export const practice = () => createKickPractice(data, world);
export function dojo(rules: WeaponRules = 7, id = 'dojo_goblin_light') {
  const s = new CombatSimulation(data, 3729, rules);
  s.startAwakeningDrill('striker');
  s.spawnTarget(id);
  s.aiAttackEnabled = false;
  s.player.x = 530;
  s.player.y = 391;
  s.player.facing = 1;
  Object.assign(s.enemy, { x: 380, y: 325, facing: 1 });
  return s;
}
export function runFormation(facing: Facing = 1, adjust?: (s: DungeonRunEngine) => void) {
  const s = practice();
  if (facing === -1) {
    s.player.x = 1280 - s.player.x;
    s.player.facing = -1;
    for (const e of s.enemies) {
      e.x = 1280 - e.x;
      e.facing = e.facing === 1 ? -1 : 1;
    }
  }
  const origin = { x: s.player.x, y: s.player.y };
  const participants = s.enemies.map((e) => ({
    uid: e.uid,
    species: e.def.id,
    weight: e.def.weight,
    start: { x: e.x, y: e.y, hp: e.hp },
    drawn: 0,
    dx: 0,
    dy: 0,
    resisted: 0,
    maxStep: 0,
    apex: 0,
  }));
  const frames: {
    tick: number;
    raw: number;
    uid: number;
    x: number;
    y: number;
    z: number;
    weak: number;
  }[] = [];
  const hits: { uid: number; stage: number; tick: number; raw: number; damage: number }[] = [];
  const landed: { uid: number; tick: number; x: number; y: number; weak: number }[] = [],
    deaths: DefeatedEnemy[] = [];
  const release: { uid: number; tick: number; x: number; y: number; vx: number; vz: number }[] = [];
  for (let i = 0; i < 118; i++) {
    adjust?.(s);
    const input = createEmptyRawInput();
    if (!i) input.quickSlots.R = true;
    const events = s.step(input);
    for (const e of s.enemies) {
      const row = participants.find((t) => t.uid === e.uid)!;
      const sample = e.kickDraw;
      if (sample?.tick === s.tick) {
        const step = Math.hypot(sample.dx, sample.dy);
        row.drawn += step;
        row.dx += sample.dx;
        row.dy += sample.dy;
        row.maxStep = Math.max(row.maxStep, step);
        if (sample.resisted) row.resisted++;
      }
      row.apex = Math.max(row.apex, e.z);
      frames.push({
        tick: s.tick,
        raw: s.player.skillTick,
        uid: e.uid,
        x: e.x,
        y: e.y,
        z: e.z,
        weak: e.toughness.phase === 'groggy' ? e.toughness.phaseRemainingTicks : 0,
      });
    }
    for (const ev of events) {
      if (ev.skillId === 'st_awakening_power_kick' && ev.contact) {
        hits.push({
          uid: ev.targetUid!,
          stage: ev.hitIndex!,
          tick: ev.tick,
          raw: s.player.skillTick,
          damage: ev.value!,
        });
        const e = s.enemies.find((e) => e.uid === ev.targetUid);
        if (ev.hitIndex === 1 && e)
          release.push({ uid: e.uid, tick: s.tick, x: e.x, y: e.y, vx: e.vx, vz: e.vz });
      }
      if (ev.defeat) deaths.push(ev.defeat);
      if (ev.type === 'enemy_landed') {
        const e = s.enemies.find((e) => e.uid === ev.targetUid)!;
        landed.push({
          uid: e.uid,
          tick: s.tick,
          x: e.x,
          y: e.y,
          weak: e.toughness.phase === 'groggy' ? e.toughness.phaseRemainingTicks : 0,
        });
      }
    }
  }
  return {
    origin,
    participants,
    frames,
    hits,
    release,
    landed,
    deaths,
    playerEnd: { x: s.player.x, y: s.player.y },
  };
}
