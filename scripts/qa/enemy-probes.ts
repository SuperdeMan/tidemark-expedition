import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  type WeaponRules,
} from "../../src/core/index";
import {
  defeatMotion,
  enemyPose,
  type EnemyPose,
} from "../../src/render/enemyMotion";

const seed = 48127,
  data = loadValidatedGameData(),
  world = loadM1CampaignData();
type Trial = "light" | "heavy" | "uppercut" | "miss" | "immune" | "anchor";
export function dojoTrial(trial: Trial) {
  const s = new CombatSimulation(data, seed);
  s.startHandDrill("fists", trial === "anchor" ? "anchor" : "light");
  if (trial === "heavy") s.cycleDrillWeapon();
  if (trial === "miss") s.player.y += 100;
  if (trial === "immune") s.enemy.invulnTicks = 90;
  const transitions: { tick: number; pose: EnemyPose }[] = [],
    landings: number[] = [],
    hits: { tick: number; stop: number; uid?: number; weight?: string }[] = [];
  for (let i = 0; i < 170; i++) {
    const input = createEmptyRawInput();
    if (i === 0) {
      if (trial === "uppercut" || trial === "anchor") input.skillZ = true;
      else input.attack = true;
    }
    const out = s.step(input),
      e = s.enemy;
    const pose = enemyPose(e, s.tick, 34, s.telegraphs[0]);
    if (transitions.at(-1)?.pose !== pose)
      transitions.push({ tick: s.tick, pose });
    for (const event of out) {
      if (event.contact)
        hits.push({
          tick: event.tick,
          uid: event.targetUid,
          stop: e.lastImpact?.stop ?? 0,
          weight: e.lastImpact?.weight,
        });
      if (event.type === "enemy_landed") landings.push(event.tick);
    }
  }
  return { trial, transitions, hits, landings };
}
function campaign(rules: WeaponRules = 5, room = "0_0") {
  const profile = createStarterProfile(world.gearPool);
  const s = new DungeonRunEngine({
    coreData: data,
    m1Data: world,
    profile,
    dungeon: world.dungeonById.lorien_deep,
    difficulty: "normal",
    seed,
    weaponRules: rules,
  });
  if (room !== "0_0") s.enterRoom(room, "west");
  return s;
}
export function breakInAir(mode: "dojo" | "campaign", rules: WeaponRules) {
  const sim = new CombatSimulation(data, seed, rules),
    run = campaign(rules);
  sim.startHandDrill("fists", "light");
  const s = mode === "dojo" ? sim : run,
    e = mode === "dojo" ? sim.enemy : run.enemies[0];
  // A weakened airborne enemy is struck on the way up. Keep the other monsters out of contact.
  s.player.x = e.x - 48;
  s.player.y = e.y;
  s.player.facing = 1;
  Object.assign(e, {
    z: 22,
    vz: 92,
    state: "airborne",
    invulnTicks: 0,
    hp: 1e8,
    maxHp: 1e8,
  });
  e.toughness.current = 1;
  const log: {
    tick: number;
    event: string;
    z: number;
    remaining: number;
    phase: string;
  }[] = [];
  let previous = e.toughness.phase;
  for (let i = 0; i < 290; i++) {
    const input = createEmptyRawInput();
    input.attack = i === 0;
    const out = s.step(input);
    for (const ev of out)
      if (
        (ev.type === "enemy_landed" || ev.type === "groggy_break") &&
        ev.targetUid === (mode === "dojo" ? 0 : run.enemies[0].uid)
      )
        log.push({
          tick: s.tick,
          event: ev.type,
          z: e.z,
          remaining: e.toughness.phaseRemainingTicks,
          phase: e.toughness.phase,
        });
    if (previous === "groggy" && e.toughness.phase !== "groggy")
      log.push({
        tick: s.tick,
        event: "refilled",
        z: e.z,
        remaining: e.toughness.phaseRemainingTicks,
        phase: e.toughness.phase,
      });
    previous = e.toughness.phase;
  }
  return log;
}
export function campaignTell(boss: boolean, breakPoise = false) {
  const s = campaign(5, boss ? "3_0" : "0_0");
  const e = boss ? s.enemies.find((e) => e.def.tier === "boss")! : s.enemies[0];
  s.player.x = e.x - 58;
  s.player.y = e.y;
  s.player.facing = 1;
  e.aiCooldownTicks = 0;
  e.invulnTicks = 0;
  e.hp = e.maxHp = 1e8;
  if (breakPoise) e.toughness.current = 1;
  const events: {
    tick: number;
    event: string;
    pose: EnemyPose;
    warn: boolean;
    progress?: number;
  }[] = [];
  let struck = false,
    firstBox,
    lastTell,
    wasWindup = false;
  for (let i = 0; i < 160; i++) {
    const input = createEmptyRawInput();
    if (!struck && e.aiState === "windup" && e.aiTick >= 9) {
      input.attack = true;
      struck = true;
    }
    const out = s.step(input),
      tell = s.telegraphs.find((t) => t.id === e.uid);
    const pose = enemyPose(e, s.tick, 30, tell);
    if (tell) lastTell = { ...tell };
    if (tell && !wasWindup)
      events.push({
        tick: s.tick,
        event: "tell",
        pose,
        warn: true,
        progress: tell.progress,
      });
    for (const ev of out)
      if (ev.targetUid === e.uid && (ev.contact || ev.type === "groggy_break"))
        events.push({
          tick: ev.tick,
          event: ev.type,
          pose,
          warn: !!tell,
          progress: tell?.progress,
        });
    if (e.activeHitboxes[0] && !firstBox) {
      firstBox = { ...e.activeHitboxes[0] };
      events.push({ tick: s.tick, event: "strike", pose, warn: !!tell });
      break;
    }
    if (!tell && wasWindup && e.aiState === "idle" && struck) break;
    wasWindup = !!tell;
  }
  return { species: e.def.id, events, lastTell, firstBox };
}
export function campaignDefeat() {
  const s = campaign(),
    e = s.enemies[0];
  s.player.x = e.x - 45;
  s.player.y = e.y;
  s.player.facing = 1;
  e.hp = 1;
  e.invulnTicks = 0;
  const deaths = [],
    hitsAfter: number[] = [];
  for (let i = 0; i < 100; i++) {
    const input = createEmptyRawInput();
    input.attack = i % 40 === 0;
    for (const ev of s.step(input)) {
      if (ev.defeat?.uid === e.uid) deaths.push(ev.defeat);
      if (deaths.length && ev.contact && ev.targetUid === e.uid)
        hitsAfter.push(ev.tick);
    }
  }
  const d = deaths[0];
  return {
    deaths,
    hitsAfter,
    alive: s.enemies.some((other) => other.uid === e.uid),
    end: d && defeatMotion(d, d.tick + 60),
  };
}
