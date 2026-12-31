import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBINDINGS,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
} from '@core/index';
import { buildDungeonHudModel } from '../src/ui/dungeonHudModel';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();

describe('B2-09/10 · Player Status Loop, Real HUD Wiring, Status Death Recap, and Cleanup (v26)', () => {
  it('wires real enemy-inflicted statuses into engine.playerStatuses & HUD model with stack/refresh/expiry/dedup (and empty in v25)', () => {
    const dungeon = m1Data.dungeonById.gf_mirkwood;
    expect(dungeon).toBeTruthy();
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = dungeon.recommendedLevel[1];

    // v25 keeps playerStatuses empty even when enemy has statuses
    const run25 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile: structuredClone(profile),
      dungeon,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 25,
    });
    run25.enemies[0]!.statuses.push({
      type: 'bleeding',
      displayName: '出血',
      remainingTicks: 120,
      tickTimer: 30,
      stacks: 2,
      damagePerTick: 10,
      remainingTriggers: 0,
      sourceElem: null,
    });
    expect(run25.playerStatuses).toEqual([]);
    expect(buildDungeonHudModel(run25, DEFAULT_KEYBINDINGS).playerStatuses).toEqual([]);

    // v26 real mob_lugaru_cat melee hit inflicts bleeding -> appears in HUD -> stacks on 2nd hit -> clears on door/revive!
    const run26 = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    const cat = run26.enemies.find((en) => en.def.id === 'mob_lugaru_cat') ?? run26.enemies[0]!;
    cat.def = m1Data.monsterById.mob_lugaru_cat!;
    run26.enemies = [cat];
    run26.player.hp = 50_000;
    run26.player.maxHp = 50_000;
    run26.player.x = 400;
    run26.player.y = 390;
    cat.x = 455;
    cat.y = 390;
    cat.facing = -1;
    cat.atkPower = 400;
    cat.aiState = 'active_attack';
    cat.aiTick = 1;
    cat.aiHitLanded = false;
    cat.aiMoveShape = 'rect';
    cat.aiMoveIcon = 'slash';
    cat.aiMoveOffsetX = 60;
    cat.aiMoveHalfW = 100;
    cat.aiMoveHalfY = 50;
    cat.aiMoveZMax = 100;

    const empty = createEmptyRawInput();
    run26.step(empty);
    const hud1 = buildDungeonHudModel(run26, DEFAULT_KEYBINDINGS);
    expect(hud1.playerStatuses.length).toBe(1);
    expect(hud1.playerStatuses[0]).toMatchObject({
      type: 'bleeding',
      label: '出血',
      source: '幽暗猫妖·撕裂扑击',
    });
    expect(hud1.playerStatuses[0]!.remainingTicks).toBeGreaterThan(200);
    // Deduplicated from buffs & controlStates
    expect(hud1.buffs.some((b) => b.label.includes('出血'))).toBe(false);
    expect(hud1.controlStates.some((c) => c.label.includes('出血'))).toBe(false);

    // 2nd hit stacks bleeding -> stacks === 2!
    cat.aiState = 'active_attack';
    cat.aiTick = 1;
    cat.aiHitLanded = false;
    run26.step(empty);
    const hud2 = buildDungeonHudModel(run26, DEFAULT_KEYBINDINGS);
    expect(hud2.playerStatuses[0]!.stacks).toBe(2);

    // Room transition clears player statuses cleanly (no cross-room bleed!)
    run26.enterRoom(dungeon.rooms[0]!.coord, 'west', false);
    expect(run26.playerStatuses).toEqual([]);
    expect(buildDungeonHudModel(run26, DEFAULT_KEYBINDINGS).playerStatuses).toEqual([]);
  });

  it('applies player sleep first-hit (1.5 * 1.30) and petrify physical-only (0.75) vs spell (1.0)', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    const makeHitScenario = (
      playerStatusType: 'none' | 'sleep' | 'petrify',
      attackIcon: 'slash' | 'lightning'
    ) => {
      const run = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: structuredClone(profile),
        dungeon: m1Data.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        weaponRules: 26,
      });
      run.enemies.splice(1);
      const e = run.enemies[0]!;
      run.player.hp = 50_000;
      run.player.maxHp = 50_000;
      run.player.x = 400;
      run.player.y = 390;
      if (playerStatusType !== 'none') {
        run.player.statuses = [
          {
            type: playerStatusType,
            displayName: playerStatusType === 'sleep' ? '睡眠' : '石化',
            remainingTicks: 40,
            tickTimer: 30,
            stacks: 1,
            damagePerTick: 0,
            remainingTriggers: 0,
            sourceElem: null,
          },
        ];
      }
      e.x = 455;
      e.y = 390;
      e.facing = -1;
      e.atkPower = 1000;
      e.aiState = 'active_attack';
      e.aiTick = 1;
      e.aiHitLanded = false;
      e.aiMoveShape = 'rect';
      e.aiMoveIcon = attackIcon;
      e.aiMoveOffsetX = 60;
      e.aiMoveHalfW = 100;
      e.aiMoveHalfY = 50;
      e.aiMoveZMax = 100;
      run.step(createEmptyRawInput());
      return {
        taken: 50_000 - run.player.hp,
        stillSleeping: run.player.statuses?.some((s) => s.type === 'sleep') ?? false,
      };
    };

    const basePhys = makeHitScenario('none', 'slash');
    const sleepPhys = makeHitScenario('sleep', 'slash');
    const petrifyPhys = makeHitScenario('petrify', 'slash');
    const baseSpell = makeHitScenario('none', 'lightning');
    const petrifySpell = makeHitScenario('petrify', 'lightning');

    expect(sleepPhys.taken).toBe(Math.round(basePhys.taken * 1.5 * 1.3));
    expect(sleepPhys.stillSleeping).toBe(false); // woken strictly once!
    expect(petrifyPhys.taken).toBe(Math.round(basePhys.taken * 0.75));
    expect(petrifySpell.taken).toBe(baseSpell.taken); // spell unaffected by petrify!
  });

  it('records exact status-DoT death recap (source, inflict tick, last pulse tick) without fake hitbox geometry, and clears cleanly on revive', () => {
    const profile = createStarterProfile(m1Data.gearPool, 'weapon_master');
    profile.level = 85;
    profile.reviveCoins = 5;
    const run = new DungeonRunEngine({
      coreData,
      m1Data,
      profile,
      dungeon: m1Data.dungeonById.lorien_1,
      difficulty: 'normal',
      seed: 80523,
      weaponRules: 26,
    });
    run.enemies.splice(1);
    run.enemies[0]!.aiCooldownTicks = 9999;
    run.enemies[0]!.x = 1000;
    run.player.hp = 50;
    run.player.maxHp = 10_000;
    run.player.statuses = [
      {
        type: 'poison',
        displayName: '中毒',
        remainingTicks: 120,
        tickTimer: 2,
        stacks: 1,
        damagePerTick: 80,
        remainingTriggers: 0,
        sourceElem: null,
        sourceLabel: '剧毒荧光猫妖·毒爪扑击',
        inflictedTick: 12,
      },
    ];

    const empty = createEmptyRawInput();
    run.step(empty);
    expect(run.status).toBe('playing');
    run.step(empty); // tickTimer hits 0 -> poison DoT kills player!
    expect(run.status).toBe('player_dead');
    expect(run.deathRecap).toBeTruthy();
    expect(run.deathRecap!.attackerName).toBe('剧毒荧光猫妖·毒爪扑击');
    expect(run.deathRecap!.moveLabel).toContain('中毒');
    expect(run.deathRecap!.moveLabel).toContain('施加刻 #12');
    expect(run.deathRecap!.moveLabel).toContain(`末跳 #${run.tick}`);
    expect(run.deathRecap!.geometry).toBeUndefined(); // NEVER borrows unrelated hitbox!

    // Revive coin cleanly resets player status bar & restores full HP
    expect(run.useReviveCoin()).toBe(true);
    expect(run.status).toBe('playing');
    expect(run.player.hp).toBe(run.player.maxHp);
    expect(run.playerStatuses).toEqual([]);
  });
});
