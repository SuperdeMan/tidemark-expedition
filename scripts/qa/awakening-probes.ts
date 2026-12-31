import {awakeningFlow} from '../../src/core/awakeningFlow';
import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  instantiateGear,
  type ClassId,
  type CombatEvent,
  type Facing,
  type SkillDefinition,
  type WeaponRules,
} from '../../src/core/index';
import { AWAKENING_DRILLS, awakeningTier, type AwakeningDrill } from '../../src/core/awakening';

const data = loadValidatedGameData(),
  world = loadM1CampaignData(),
  seed = 48127;
type Mode = 'dojo' | 'campaign';
type Slot = 'R' | 'T' | 'Y';
type Options = { targets?: number; facing?: Facing; late?: boolean; pause?: boolean; resetAt?: number; distance?:number; rules?:WeaponRules };
const gear: Record<AwakeningDrill, string> = {
  weapon_master: 'm3_epic_balmung_85',
  mechanic: 'epic_wpn_mechanic_autogun_85',
  striker: 'm2_epic_bates_glove_55',
};
export function probe(job: ClassId, slot: Slot, mode: Mode, opts: Options = {}) {
  const original = data.classPacks[job].skills.find((s) => s.slotKey === slot)!;
  const skill=(opts.rules??13)>=13?awakeningFlow(original):original;
  const profile = createStarterProfile(world.gearPool);
  profile.jobId = job;
  profile.level = 85;
  profile.awakeningTier = 3;
  profile.materials.colorlessCubes = 900;
  if (job in gear) {
    const id = gear[job as AwakeningDrill];
    profile.equipped.weapon = instantiateGear(
      world.gearPool.find((g) => g.id === id)!,
      'awakening-probe',
    );
    profile.extendedEquipped = { weapon: profile.equipped.weapon };
  }
  const dojo = new CombatSimulation(data, seed, opts.rules);
  dojo.switchClass(job);
  dojo.spawnTarget('dojo_void_ferman');
  dojo.aiAttackEnabled = false;
  if (job in gear) dojo.equipWeapon(AWAKENING_DRILLS[job as AwakeningDrill].weapon);
  const run = new DungeonRunEngine({
    coreData: data,
    m1Data: world,
    profile,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed,
    weaponRules: opts.rules,
  });
  run.enemies.splice(opts.targets === 2 ? 2 : 1);
  const engine = mode === 'dojo' ? dojo : run,
    targets = mode === 'dojo' ? [dojo.enemy] : run.enemies;
  const facing = opts.facing ?? 1,
    p = engine.player;
  Object.assign(p, { x: facing === 1 ? 185 : 1095, y: 400, facing, mp: 1e6, maxMp: 1e6 });
  for (const e of targets) {
    e.def = {
      ...e.def,
      anchored: true,
      hurtboxHalfW: 22,
      hurtboxHalfY: 14,
      hurtboxHeight: 115,
      moveSpeedX: 0,
      moveSpeedY: 0,
    };
    Object.assign(e, {
      x: p.x + facing * (opts.targets && !opts.late ? opts.distance ?? 118 : 970),
      y: 398,
      hp: 1e9,
      maxHp: 1e9,
      aiCooldownTicks: 1000,
    });
  }
  const beats: { stage: number; frame: number; raw: number; facing?: Facing; last?: boolean }[] = [];
  const contacts: { stage: number; frame: number; z?: number; uid?: number; damage?: number; shake:number; last?:boolean }[] = [];
  let peakShake = 0, castShake = 0;
  let cast = 0,
    pausedStable = true;
  for (let i = 0; i < 320; i++) {
    if (opts.pause && i === 10) {
      const tick = engine.tick,
        raw = p.skillTick;
      engine.paused = true;
      for (let j = 0; j < 30; j++) if (engine.step(createEmptyRawInput()).length) pausedStable = false;
      pausedStable &&= engine.tick === tick && p.skillTick === raw;
      engine.paused = false;
    }
    if (i === opts.resetAt && mode === 'dojo') dojo.startAwakeningDrill('striker');
    if (opts.late && p.skillTick === skill.timeline.hits[0].activeTicks[0] + 2)
      targets[0].x = p.x + facing * 120;
    const input = createEmptyRawInput();
    if (i === 0) input.quickSlots[slot] = true;
    const events = engine.step(input) as CombatEvent[];
    const camera=engine.getScreenShake();
    const shake=camera.ticks>0 ? camera.intensity : 0;
    peakShake=Math.max(peakShake,shake);
    for (const ev of events) {
      if (ev.skillId !== skill.id) continue;
      if (ev.type === 'skill_cast') { cast = ev.tick;castShake=shake; }
      if (ev.type === 'awakening_beat') {
        if (!ev.attackBounds || ev.contact)
          throw Error('A swing must expose its active bounds independently of contact');
        beats.push({
          stage: ev.hitIndex!,
          frame: ev.tick - cast,
          raw: p.skillTick,
          facing: ev.facing,
          last: ev.finalBeat,
        });
      }
      if (ev.contact)
        contacts.push({
          stage: ev.hitIndex!,
          frame: ev.tick - cast,
          z: ev.contact.z,
          uid: ev.targetUid,
          damage: ev.value,
          shake, last: ev.finalBeat,
        });
    }
  }
  return {
    job,
    id: skill.id,
    slot,
    mode,
    cast,
    expected: (engine.weaponRules>=36?engine.previewCompiledCastPlan(skill).skill:skill).timeline.hits.map((h) => h.activeTicks[0]),
    beats,
    contacts,
    peakShake, castShake,
    pausedStable,
  };
}
export function inventory() {
  return (Object.keys(data.classPacks) as ClassId[]).flatMap((job) =>
    data.classPacks[job].skills
      .filter((s: SkillDefinition) => awakeningTier(s))
      .map((skill) => ({
        job,
        id: skill.id,
        slot: skill.slotKey as Slot,
        frames: skill.timeline.totalTicks,
        windows: skill.timeline.hits.map((h) => h.activeTicks),
      })),
  );
}
