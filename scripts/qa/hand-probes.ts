import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  type ClassId,
  type Facing,
  type WeaponRules,
} from '../../src/core/index';

export const handCases = [
  { sub: 'revolver', job: 'mechanic', dojo: 'epic_wpn_ranger_fate_55', campaign: 'm2_epic_ranger_fate_55' },
  {
    sub: 'auto_gun',
    job: 'mechanic',
    dojo: 'epic_wpn_mechanic_autogun_85',
    campaign: 'epic_wpn_mechanic_autogun_85',
  },
  {
    sub: 'boxing_glove',
    job: 'striker',
    dojo: 'epic_wpn_bates_glove_55',
    campaign: 'm2_epic_bates_glove_55',
  },
  {
    sub: 'gauntlet',
    job: 'striker',
    dojo: 'epic_wpn_grappler_gauntlet_85',
    campaign: 'epic_wpn_grappler_gauntlet_85',
  },
] as const;
export type LabWeapon = { sub: string; job: ClassId; dojo: string; campaign: string };
type Options = {
  slot?: 'X' | 'A';
  distance?: number;
  lane?: number;
  facing?: Facing;
  haste?: number;
  crowd?: boolean;
  rules?: WeaponRules;
};
export function handProbe(mode: 'dojo' | 'campaign', w: LabWeapon, opts: Options = {}) {
  const data = loadValidatedGameData(),
    world = loadM1CampaignData(),
    rules = opts.rules ?? 4;
  const sim = new CombatSimulation(data, 48127, rules);
  sim.switchClass(w.job);
  sim.spawnTarget('dojo_goblin_light');
  sim.equipWeapon(w.dojo);
  sim.aiAttackEnabled = false;
  const profile = createStarterProfile(world.gearPool);
  profile.jobId = w.job;
  profile.level = 85;
  profile.equipped.weapon = instantiateGear(
    world.gearPool.find((g) => g.id === w.campaign)!,
    'measured-weapon',
  );
  profile.equipped.armor = null;
  profile.equipped.accessory = null;
  profile.extendedEquipped = { weapon: profile.equipped.weapon };
  const run = new DungeonRunEngine({
    coreData: data,
    m1Data: world,
    profile,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: 48127,
    weaponRules: rules,
  });
  if (opts.crowd && run.enemies.length < 2) throw Error('Crowd scenario needs two spawned enemies');
  run.enemies.splice(opts.crowd ? 2 : 1);
  const engine = mode === 'dojo' ? sim : run,
    enemies = mode === 'dojo' ? [sim.enemy] : run.enemies;
  for (const e of enemies) {
    e.hp = e.maxHp = 1e10;
    e.def = {
      ...e.def,
      hurtboxHalfW: 12,
      hurtboxHalfY: 11,
      hurtboxHeight: 90,
      anchored: true,
      tier: 'normal',
    };
  }
  const p = engine.player,
    slot = opts.slot ?? 'X',
    facing = opts.facing ?? 1;
  if (opts.haste)
    p.buffs.push({
      id: 'practice_haste',
      name: 'speed fixture',
      remainingTicks: 500,
      strBonus: 0,
      moveSpeedPct: 0,
      attackSpeedPct: opts.haste,
      skillAttackPct: 0,
      physCritPct: 0,
      bleedingTargetBonusPct: 0,
    });
  const hits: {
    stage: number;
    tick: number;
    raw: number;
    attackerStop: number;
    defenderStop: number;
    poise: number;
    damage: number;
  }[] = [];
  const shots: { stage: number; tick: number; raw: number }[] = [];
  const devices: { type: string; tick: number; damage: number }[] = [];
  const boxes: Record<number, { reach: number; depth: number }> = {};
  let total = 0,
    effective = 0,
    casts = 0,
    maxRobots = 0;
  for (let n = 0; n < 170; n++) {
    Object.assign(p, { x: 520, y: 390, z: 0, facing, invulnTicks: 3 });
    for (const [i, e] of enemies.entries())
      Object.assign(e, {
        x: 520 + facing * (opts.distance ?? 60),
        y: 390 + (opts.lane ?? 0) + i * 2,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        facing: -facing,
        invulnTicks: 0,
        aiCooldownTicks: 400,
      });
    const input = createEmptyRawInput();
    if (n === 0) {
      if (slot === 'X') input.attack = true;
      else input.quickSlots.A = true;
    }
    const before = enemies[0].toughness.current;
    const events = engine.step(input);
    const active = p.activeSkill,
      raw = Math.round((p.skillTick * p.skillRawTotalTicks) / Math.max(1, p.skillEffectiveTotalTicks));
    if (active) {
      total = active.timeline.totalTicks;
      effective = p.skillEffectiveTotalTicks;
      const stage = active.timeline.hits.findIndex(
        (h) => raw >= h.activeTicks[0] && raw <= h.activeTicks[1],
      );
      const b = p.activeHitboxes[0];
      if (b && stage >= 0)
        boxes[stage] = {
          reach: Math.round(facing > 0 ? b.xMax - p.x : p.x - b.xMin),
          depth: Number((b.yMax - p.y).toFixed(3)),
        };
    }
    for (const e of events) {
      if (e.type === 'skill_cast') casts++;
      if (e.type === 'weapon_discharge') shots.push({ stage: e.hitIndex!, tick: e.tick, raw });
      if (e.type === 'runner_deployed' || e.type === 'runner_burst')
        devices.push({ type: e.type, tick: e.tick, damage: e.value ?? 0 });
      if (e.contact)
        hits.push({
          stage: e.hitIndex!,
          tick: e.tick,
          raw,
          attackerStop: p.hitstopTicks,
          defenderStop: enemies[0].hitstopTicks,
          poise: before - enemies[0].toughness.current,
          damage: e.value ?? 0,
        });
    }
    const robots = mode === 'campaign' ? run.summonedRobots.length : sim.runners.length;
    maxRobots = Math.max(maxRobots, robots);
    if (total && p.activeSkill === null && !robots) break;
  }
  if (!total || casts !== 1) throw Error('Input failed: ' + mode + '/' + w.sub + '/' + slot);
  return { total, effective, casts, shots, hits, boxes, maxRobots, devices };
}
