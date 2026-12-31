import { describe, expect, it } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  SeededPRNG,
  createEmptyRawInput,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
} from '@core/index';
import { DAYCHORD, TIDESCRIPT, EpicBladeContact, heldSwordSkill } from '@core/weaponCombat';
import { gearURL, handProp } from '@render/worldLooks';
const data = loadValidatedGameData(),
  world = loadM1CampaignData();
const skill = data.classPacks.weapon_master.skills.find((s) => s.id === 'wm_sst')!;
function campaign(id: string) {
  const profile = createStarterProfile(world.gearPool);
  profile.jobId = 'weapon_master';
  profile.level = 85;
  profile.equipped.weapon = instantiateGear(
    world.gearPool.find((w) => w.id === id)!,
    'test',
  );
  return new DungeonRunEngine({
    coreData: data,
    m1Data: world,
    profile,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed: 71221,
  });
}

describe('weapon technique rules', () => {
  it('uses four distinct light contacts in both live engines and the two original beats in older replays', () => {
    const sim = new CombatSimulation(data, 9),
      run = campaign('m3_epic_balmung_85');
    expect(run.tryStartSkill(skill, false)).toBe(true);
    expect(sim.tryStartSkill(skill, false)).toBe(true);
    expect(run.player.activeSkill!.timeline).toEqual(sim.player.activeSkill!.timeline);
    expect(run.player.activeSkill!.timeline.hits.map((h) => h.activeTicks)).toEqual([
      [3, 5],
      [9, 11],
      [16, 18],
      [23, 26],
    ]);
    for (const old of [1, 2] as const) expect(heldSwordSkill(skill, 'lightsabre', old)).toBe(skill);
    expect(heldSwordSkill(skill, 'bludgeon', 3).timeline.hits.at(-1)!.statusInflict?.type).toBe('stun');
  });
  it('only reaches the far target with the second short-sword beat, in both facing directions', () => {
    for (const facing of [1, -1] as const) {
      const run = campaign('m2_epic_elenoire_50'),
        enemy = run.enemies[0];
      run.enemies.splice(1);
      enemy.hp = enemy.maxHp = 1e9;
      const stages: number[] = [];
      for (let i = 0; i < 80; i++) {
        Object.assign(run.player, { x: 540, y: 390, facing });
        Object.assign(enemy, { x: 540 + facing * 225, y: 390, z: 0 });
        const input = createEmptyRawInput();
        input.quickSlots.A = i === 0;
        for (const hit of run.step(input))
          if (hit.skillId === 'wm_sst' && hit.contact) stages.push(hit.hitIndex!);
      }
      expect(stages).toEqual([1]);
    }
  });
  it('counts three primary contacts and consumes tide marks only once, on the marked target and before expiry', () => {
    const tracker = new EpicBladeContact(),
      rng = new SeededPRNG(8);
    const apply = (id: string, key: string, target: number, tick: number) =>
      tracker.hit(id, key, target, tick, rng, 0)?.effect;
    expect([1, 2, 3, 4, 5, 6].map((i) => apply(DAYCHORD, 'A', i % 2, i))).toEqual([
      undefined,
      undefined,
      'daychord_pulse',
      undefined,
      undefined,
      'daychord_pulse',
    ]);
    expect(apply(TIDESCRIPT, 'A', 1, 12)).toBeUndefined();
    expect(apply(TIDESCRIPT, 'X', 1, 20)).toBe('tide_mark');
    expect(apply(TIDESCRIPT, 'A', 2, 30)).toBeUndefined();
    expect(apply(TIDESCRIPT, 'A', 1, 110)).toBe('tide_return');
    expect(apply(TIDESCRIPT, 'A', 1, 111)).toBeUndefined();
    apply(TIDESCRIPT, 'X', 1, 120);
    expect(apply(TIDESCRIPT, 'A', 1, 211)).toBeUndefined();
    apply(TIDESCRIPT, 'X', 1, 230);
    tracker.clear();
    expect(apply(TIDESCRIPT, 'A', 1, 231)).toBeUndefined();
  });
  it('clears the physical charge on target reset and only acquires workshop gear from its own catalog identities', () => {
    const sim = new CombatSimulation(data, 9);
    sim.equipWeapon(DAYCHORD);
    for (let i = 0; i < 80 && !sim.bladeCharges; i++) {
      sim.player.x = 490;
      sim.enemy.x = 535;
      sim.player.y = sim.enemy.y = 390;
      const input = createEmptyRawInput();
      input.attack = i % 2 === 0;
      sim.step(input);
    }
    expect(sim.bladeCharges).toBe(1);
    sim.spawnTarget('dojo_void_ferman');
    expect(sim.bladeCharges).toBe(0);
    for (const id of [DAYCHORD, TIDESCRIPT]) {
      const w = data.weapons.find((w) => w.id === id)!;
      expect(w.canonicalItemId).toBeNull();
      expect(w.canonicalMappingMode).toBe('original');
      expect(world.epicPool.find((i) => i.id === id)?.specialText).toBe(w.summary);
      expect(gearURL(w.id)).toContain('/techniques/');
    }
  });
  it('keeps wheel and slide profiles distinct and places a long bracer farther up the forearm', () => {
    expect(handProp('revolver')!.width).toBeGreaterThan(handProp('auto_gun')!.width);
    expect(handProp('gauntlet')!.gripX).toBeGreaterThan(handProp('boxing_glove')!.gripX);
    expect(gearURL('unique_wpn_glacier_55')).toBe(gearURL('m2_wpn_glacier_zanbato_50'));
    expect(gearURL('m2_epic_apophis_55')).not.toBe(gearURL('m2_wpn_glacier_zanbato_50'));
  });
});
