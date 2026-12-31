import { describe, expect, it } from 'vitest';
import {
  AFFIX_CONSTANTS,
  BERSERK_PUSH_RADIUS_PX,
  CombatSimulation,
  DualSlotSaveManager,
  DungeonRunEngine,
  MemoryStorageAdapter,
  applyStatusToPlayerV26,
  buildArenaMatchDungeon,
  createEmptyRawInput,
  createEnemyAffixRuntimeState,
  createStarterProfile,
  equipGearToExtendedSlot,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  unequipExtendedSlot,
  ALL_SIXTEEN_GEAR_SLOTS,
  type ActiveAffixHazard,
  type ActiveStatusInstance,
  type ChampionAffix,
  type ClassId,
  type ExplosiveCorpseBomb,
  type StatusType,
} from '@core/index';
import { createAudioThrottleState, planAudioTick } from '../src/render/audioSchedule';
import { MultiEnemyAndLootRenderer } from '../src/render/multiEnemyRenderer';
import { Container, type Graphics } from 'pixi.js';

const coreData = loadValidatedGameData();
const m1Data = loadM1CampaignData();
const EMPTY_INPUT = createEmptyRawInput();
const FULL_BOX = { xMin: 0, xMax: 1280, yMin: 0, yMax: 720, zMin: -120, zMax: 560 };
const SEED = 80523;

function mkStatus(
  type: StatusType,
  overrides: Partial<ActiveStatusInstance> = {},
): ActiveStatusInstance {
  return {
    type,
    displayName: type,
    remainingTicks: 300,
    tickTimer: 30,
    stacks: 1,
    damagePerTick: 0,
    remainingTriggers: type === 'electrocution' ? 20 : 0,
    sourceElem: null,
    ...overrides,
  };
}

function makeDungeon(opts?: {
  job?: ClassId;
  rules?: 25 | 26;
  arena?: boolean;
  gearIds?: string[];
  mapId?: string;
  level?: number;
  difficulty?: 'normal' | 'king';
  isDeathTower?: boolean;
}) {
  const job = opts?.job ?? 'weapon_master';
  const rules = opts?.rules ?? 26;
  const arena = opts?.arena ?? false;
  const mapId = opts?.mapId ?? 'lorien_1';
  const level = opts?.level ?? 2;
  const profile = createStarterProfile(m1Data.gearPool, job);
  profile.level = level;
  profile.awakeningTier = level < 50 ? 0 : 3;
  profile.materials.colorlessCubes = 999;
  for (const slot of ALL_SIXTEEN_GEAR_SLOTS) unequipExtendedSlot(profile, slot);
  for (const id of opts?.gearIds ?? []) {
    const tpl = m1Data.gearPool.find((g) => g.id === id);
    if (!tpl) throw new Error(`Missing gear template: ${id}`);
    profile.inventory.push(instantiateGear(tpl, id));
    const res = equipGearToExtendedSlot(profile, id);
    if (!res.success) throw new Error(`Failed to equip ${id}: ${res.reason}`);
  }
  const run = new DungeonRunEngine({
    coreData,
    m1Data,
    profile,
    difficulty: opts?.difficulty ?? 'normal',
    seed: SEED,
    weaponRules: rules,
    isAntonRaid: mapId.startsWith('anton_'),
    isArenaMatch: arena,
    arenaTier: 1,
    isDeathTower: opts?.isDeathTower ?? false,
    dungeon: arena ? buildArenaMatchDungeon(1) : m1Data.dungeonById[mapId]!,
  });
  run.enemies.splice(1);
  const e = run.enemies[0]!;
  Object.assign(run.player, { x: 400, y: 390, facing: 1, hp: 2000, maxHp: 2000, mp: 10000, maxMp: 10000 });
  Object.assign(e, {
    x: 468,
    y: 390,
    facing: -1,
    hp: 1e8,
    maxHp: 1e8,
    atkPower: 200,
    aiMoveIcon: 'slash',
    aiState: 'idle',
    aiCooldownTicks: 9999,
    affixOrigin: 'champion',
    affixes: [] as ChampionAffix[],
  });
  e.def = { ...e.def, moveSpeedX: 0, moveSpeedY: 0 };
  run.rng.combat.setState(SEED);
  return { run, e, p: run.player };
}

function strikeAll(run: DungeonRunEngine, slot = 'X') {
  const skill = run.getAvailableSkills().find((s) => s.slotKey === slot)!;
  return (run as unknown as {
    resolveHitAgainstAllEnemies: (s: unknown, h: unknown, b: typeof FULL_BOX) => boolean;
  }).resolveHitAgainstAllEnemies(skill, skill.timeline.hits[0], FULL_BOX);
}

function takeEnemyHit(run: DungeonRunEngine, enemy = run.enemies[0]!) {
  (run as unknown as { damagePlayerFromEnemy: (e: unknown) => void }).damagePlayerFromEnemy(enemy);
}

describe('Batch 2 Acceptance Fixes (Q01–Q12 & H01 under v26)', () => {
  describe('Q01 · Same-tick player death vs boss victory settlement priority', () => {
    it('blocks boss victory and reward persistence when player and boss both die on the same tick via poison DoT', () => {
      const { run, p } = makeDungeon();
      const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
      sm.saveProfile(run.profile);
      (run as unknown as { saveManager: DualSlotSaveManager }).saveManager = sm;

      const bossRoom = run.dungeon.rooms.find((r) => r.type === 'boss')!;
      run.enterRoom(bossRoom.coord, 'west');
      const boss = run.enemies.find((en) => en.def.id === run.dungeon.bossId)!;
      run.enemies = [boss];
      boss.hp = 1;
      boss.aiCooldownTicks = 9999;

      const lethalPoison = mkStatus('poison', {
        damagePerTick: 10,
        tickTimer: 1,
        sourceLabel: 'boss-poison',
        inflictedTick: 1,
      });
      boss.statuses = [{ ...lethalPoison }];
      p.hp = 1;
      p.statuses = [{ ...lethalPoison }];

      run.step(EMPTY_INPUT);

      const saved = sm.loadProfile(run.profile.characterId).data!;
      expect(run.status).toBe('player_dead');
      expect(p.hp).toBe(0);
      expect(run.clearSettlement).toBeNull();
      expect(run.clearedRoomCoords.has(bossRoom.coord)).toBe(false);
      expect(saved.pendingSettlement).toBeNull();
      expect(saved.pendingRewards ?? []).toHaveLength(0);

      // Using a Revive Coin afterwards settles the cleared boss room cleanly on the next step!
      expect(run.useReviveCoin()).toBe(true);
      expect(run.status).toBe('playing');
      run.step(EMPTY_INPUT);
      expect(run.status).toBe('cleared');
      expect(run.clearSettlement?.status).toBe('pending');
      expect(run.clearedRoomCoords.has(bossRoom.coord)).toBe(true);
    });

    it('settles boss victory cleanly when Sacred Blessing revives the player on a same-tick lethal boss kill (including bomb blast)', () => {
      const { run, p } = makeDungeon();
      const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
      sm.saveProfile(run.profile);
      (run as unknown as { saveManager: DualSlotSaveManager }).saveManager = sm;
      run.profile.consumables.sacredBlessing = 1;

      const bossRoom = run.dungeon.rooms.find((r) => r.type === 'boss')!;
      run.enterRoom(bossRoom.coord, 'west');
      const boss = run.enemies.find((en) => en.def.id === run.dungeon.bossId)!;
      run.enemies = [boss];
      boss.hp = 1;
      boss.x = p.x + 20;
      boss.y = p.y;
      boss.aiCooldownTicks = 9999;

      // Explosive corpse bomb kills both boss and player on the exact same tick!
      run.explosiveCorpseBombs.push({
        id: 99,
        sourceUid: 999,
        sourceName: '爆裂小怪',
        x: p.x,
        y: p.y,
        createdTick: 0,
        remainingTicks: 1,
        maxTicks: 108,
        radiusPx: AFFIX_CONSTANTS.EXPLOSIVE_RADIUS_PX,
        playerDamage: 500,
        pushed: false,
      });
      p.hp = 1;

      run.step(EMPTY_INPUT);

      expect(run.profile.consumables.sacredBlessing).toBe(0);
      expect(p.hp).toBe(p.maxHp);
      expect(run.status).toBe('cleared');
      expect(run.clearSettlement?.status).toBe('pending');
      expect(run.explosiveCorpseBombs).toHaveLength(0);
      expect(run.pendingExplosiveBombs).toHaveLength(0);
    });

    it('blocks boss victory when an explosive bomb kills both boss and player without Sacred Blessing', () => {
      const { run, p } = makeDungeon();
      const sm = new DualSlotSaveManager(new MemoryStorageAdapter());
      sm.saveProfile(run.profile);
      (run as unknown as { saveManager: DualSlotSaveManager }).saveManager = sm;
      run.profile.consumables.sacredBlessing = 0;

      const bossRoom = run.dungeon.rooms.find((r) => r.type === 'boss')!;
      run.enterRoom(bossRoom.coord, 'west');
      const boss = run.enemies.find((en) => en.def.id === run.dungeon.bossId)!;
      run.enemies = [boss];
      boss.hp = 1;
      boss.x = p.x + 20;
      boss.y = p.y;
      boss.aiCooldownTicks = 9999;

      run.explosiveCorpseBombs.push({
        id: 100,
        sourceUid: 999,
        sourceName: '爆裂小怪',
        x: p.x,
        y: p.y,
        createdTick: 0,
        remainingTicks: 1,
        maxTicks: 108,
        radiusPx: AFFIX_CONSTANTS.EXPLOSIVE_RADIUS_PX,
        playerDamage: 500,
        pushed: false,
      });
      p.hp = 1;

      run.step(EMPTY_INPUT);

      const saved = sm.loadProfile(run.profile.characterId).data!;
      expect(run.status).toBe('player_dead');
      expect(run.clearSettlement).toBeNull();
      expect(saved.pendingSettlement).toBeNull();
    });
  });

  describe('Q02 · Sacred Blessing Potion unified lethal adjudication across all damage paths', () => {
    it('triggers Sacred Blessing auto-revive on direct hit, bleeding DoT, corpse bomb, and electrocution kill; clears statuses & consumes at most 1 per tick', () => {
      // 1. Direct hit
      const d1 = makeDungeon();
      d1.run.profile.consumables.sacredBlessing = 1;
      d1.p.hp = 1;
      takeEnemyHit(d1.run, d1.e);
      expect(d1.run.status).toBe('playing');
      expect(d1.p.hp).toBe(d1.p.maxHp);
      expect(d1.p.invulnTicks).toBe(120);
      expect(d1.run.profile.consumables.sacredBlessing).toBe(0);

      // 2. Bleed + Poison simultaneous multi-DoT lethal tick -> consumes ONLY 1 potion and clears ALL statuses!
      const d2 = makeDungeon();
      d2.run.profile.consumables.sacredBlessing = 2;
      d2.p.hp = 1;
      d2.p.statuses = [
        mkStatus('bleeding', { tickTimer: 1, damagePerTick: 25, sourceLabel: 'bleed-src' }),
        mkStatus('poison', { tickTimer: 1, damagePerTick: 30, sourceLabel: 'poison-src' }),
      ];
      d2.run.step(EMPTY_INPUT);
      expect(d2.run.status).toBe('playing');
      expect(d2.p.hp).toBe(d2.p.maxHp);
      expect(d2.p.invulnTicks).toBe(120);
      expect(d2.p.statuses).toHaveLength(0);
      expect(d2.run.profile.consumables.sacredBlessing).toBe(1); // Only 1 consumed!

      // 3. Explosive corpse bomb lethal
      const d3 = makeDungeon();
      d3.run.profile.consumables.sacredBlessing = 1;
      d3.e.affixes = ['explosive'];
      d3.e.hp = 1;
      strikeAll(d3.run);
      d3.p.hp = 1;
      for (let t = 0; t < 108; t++) d3.run.step(EMPTY_INPUT);
      expect(d3.run.status).toBe('playing');
      expect(d3.p.hp).toBe(d3.p.maxHp);
      expect(d3.p.invulnTicks).toBe(120);
      expect(d3.run.profile.consumables.sacredBlessing).toBe(0);

      // 4. Electrocution bonus lethal
      const d4 = makeDungeon();
      d4.run.profile.consumables.sacredBlessing = 1;
      d4.e.atkPower = 10;
      d4.p.hp = 15;
      d4.p.statuses = [mkStatus('electrocution', { damagePerTick: 50, remainingTriggers: 5 })];
      takeEnemyHit(d4.run, d4.e);
      expect(d4.run.status).toBe('playing');
      expect(d4.p.hp).toBe(d4.p.maxHp);
      expect(d4.p.statuses).toHaveLength(0);
      expect(d4.run.profile.consumables.sacredBlessing).toBe(0);
    });

    it('still disables Sacred Blessing auto-revive in Death Tower and Arena', () => {
      const tower = makeDungeon({ isDeathTower: true });
      tower.run.profile.consumables.sacredBlessing = 1;
      tower.p.hp = 1;
      tower.p.statuses = [mkStatus('bleeding', { tickTimer: 1, damagePerTick: 20 })];
      tower.run.step(EMPTY_INPUT);
      expect(tower.run.status).toBe('player_dead');
      expect(tower.run.profile.consumables.sacredBlessing).toBe(1);

      const arena = makeDungeon({ arena: true });
      arena.run.profile.consumables.sacredBlessing = 1;
      arena.p.hp = 1;
      arena.p.statuses = [mkStatus('poison', { tickTimer: 1, damagePerTick: 20 })];
      arena.run.step(EMPTY_INPUT);
      expect(arena.run.status).toBe('player_dead');
      expect(arena.run.profile.consumables.sacredBlessing).toBe(1);
    });
  });

  describe('Q03 · Remi\'s Kiss cleanses all abnormal statuses cleanly', () => {
    it('cleanses electrocution and petrify (preventing expiry shatter), preserves positive buffs, works at full HP, and respects Arena/Tower bans', () => {
      const { run, p } = makeDungeon();
      p.hp = p.maxHp; // Full HP!
      p.statuses = [
        mkStatus('petrify', { remainingTicks: 45 }),
        mkStatus('electrocution', { damagePerTick: 9, remainingTriggers: 20 }),
        mkStatus('bleeding', { damagePerTick: 15, tickTimer: 5 }),
      ];
      // Apply a positive buff first
      run.profile.consumables.warlordPotion = 1;
      expect(run.useConsumable(2)).toContain('斗神之吼');
      expect(p.buffs.some((b) => b.id === 'buff_warlord')).toBe(true);
      expect(run.playerStatuses.length).toBe(3);

      const beforeRemi = run.profile.consumables.remiKiss;
      const msg = run.useConsumable(1);
      expect(msg).toContain('解除异常状态');
      expect(run.profile.consumables.remiKiss).toBe(beforeRemi - 1);
      expect(p.statuses).toHaveLength(0);
      expect(run.playerStatuses).toHaveLength(0); // HUD synced immediately
      expect(p.buffs.some((b) => b.id === 'buff_warlord')).toBe(true); // Positive buff untouched

      // 45 ticks later: petrify MUST NOT shatter!
      for (let t = 0; t < 45; t++) run.step(EMPTY_INPUT);
      expect(p.hp).toBe(p.maxHp);

      // Death Tower & Arena still reject Remi's Kiss
      const tower = makeDungeon({ isDeathTower: true });
      tower.p.statuses = [mkStatus('poison', { damagePerTick: 10 })];
      const towerCount = tower.run.profile.consumables.remiKiss;
      expect(tower.run.useConsumable(1)).toContain('禁用');
      expect(tower.run.profile.consumables.remiKiss).toBe(towerCount);
      expect(tower.p.statuses).toHaveLength(1);

      const arena = makeDungeon({ arena: true });
      arena.p.statuses = [mkStatus('poison', { damagePerTick: 10 })];
      const arenaCount = arena.run.profile.consumables.remiKiss;
      expect(arena.run.useConsumable(1)).toContain('禁用');
      expect(arena.run.profile.consumables.remiKiss).toBe(arenaCount);
      expect(arena.p.statuses).toHaveLength(1);
    });
  });

  describe('Q04 · Player Electrocution triggers bonus damage on subsequent confirmed direct hits', () => {
    it('never self-triggers on inflicting hit, triggers & decrements on subsequent direct hits, auto-removes at 0, and ignores DoTs/invuln/zero-damage affixes', () => {
      const { run, e, p } = makeDungeon();
      e.affixes = ['lightning_shell'];
      for (let i = 0; i < 3; i++) strikeAll(run);
      for (let t = 0; t < 45; t++) run.step(EMPTY_INPUT);

      // Inflicting hit dealt 180 and applied electrocution(20 triggers, 9 dmg) WITHOUT self-triggering
      expect(p.hp).toBe(1820);
      expect(p.statuses?.find((s) => s.type === 'electrocution')?.remainingTriggers).toBe(20);

      // Zero-damage DoT tick does NOT trigger electrocution
      p.statuses!.push(mkStatus('poison', { tickTimer: 1, damagePerTick: 5 }));
      run.step(EMPTY_INPUT);
      expect(p.hp).toBe(1815);
      expect(p.statuses?.find((s) => s.type === 'electrocution')?.remainingTriggers).toBe(20);
      p.statuses = p.statuses!.filter((s) => s.type !== 'poison');

      // 3 subsequent direct hits: each deals 200 direct + 9 electrocution = 209!
      for (let k = 1; k <= 3; k++) {
        takeEnemyHit(run, e);
        expect(p.hp).toBe(1815 - 209 * k);
        expect(p.statuses?.find((s) => s.type === 'electrocution')?.remainingTriggers).toBe(20 - k);
      }

      // Consume remaining 17 triggers -> auto-removes electrocution on the 20th hit!
      p.hp = 10000;
      p.maxHp = 10000;
      e.atkPower = 10;
      for (let k = 0; k < 17; k++) {
        takeEnemyHit(run, e);
      }
      expect(p.statuses?.some((s) => s.type === 'electrocution')).toBe(false);
      const hpAfterDeplete = p.hp;
      takeEnemyHit(run, e);
      expect(hpAfterDeplete - p.hp).toBe(10); // Only base 10 dmg, no electrocution!
    });
  });

  describe('Q05 · Circular affix hazards render exact planar XY circles matching logic radius', () => {
    it('draws true .circle(x, y, radiusPx) boundaries (zero elliptical Y squashing) for all 4 circular affix hazards', () => {
      const renderer = new MultiEnemyAndLootRenderer();
      const telegraphGfx = (renderer as unknown as { telegraphGfx: Graphics }).telegraphGfx;
      const parent = new Container();
      const calls: Array<{ fn: string; args: number[] }> = [];
      const origCircle = telegraphGfx.circle.bind(telegraphGfx);
      const origEllipse = telegraphGfx.ellipse.bind(telegraphGfx);
      const origRect = telegraphGfx.rect.bind(telegraphGfx);
      const origPoly = telegraphGfx.poly.bind(telegraphGfx);
      telegraphGfx.poly = (points,closed) => {
        if (typeof points[0]==='number')calls.push({fn:'poly',args:points as number[]});
        return origPoly(points,closed);
      };
      telegraphGfx.circle = ((x: number, y: number, r: number) => {
        calls.push({ fn: 'circle', args: [x, y, r] });
        return origCircle(x, y, r);
      }) as typeof telegraphGfx.circle;
      telegraphGfx.ellipse = ((x: number, y: number, rx: number, ry: number) => {
        calls.push({ fn: 'ellipse', args: [x, y, rx, ry] });
        return origEllipse(x, y, rx, ry);
      }) as typeof telegraphGfx.ellipse;
      telegraphGfx.rect = ((x: number, y: number, w: number, h: number) => {
        calls.push({ fn: 'rect', args: [x, y, w, h] });
        return origRect(x, y, w, h);
      }) as typeof telegraphGfx.rect;

      const hazards: ActiveAffixHazard[] = [
        {
          id: 1, kind: 'icy_aura', sourceUid: 1, sourceName: '冰环',
          x: 640, y: 390, facing: 1, radiusPx: AFFIX_CONSTANTS.ICY_AURA_RADIUS_PX,
          phase: 'telegraph', remainingTicks: 20, maxTicks: 45, damage: 0, consumesToken: true,
        },
        {
          id: 2, kind: 'lightning_shell', sourceUid: 2, sourceName: '雷壳',
          x: 640, y: 390, facing: 1, radiusPx: AFFIX_CONSTANTS.LIGHTNING_SHELL_RADIUS_PX,
          phase: 'telegraph', remainingTicks: 20, maxTicks: 45, damage: 180, consumesToken: true,
        },
        {
          id: 3, kind: 'gravity_well', sourceUid: 3, sourceName: '重力井',
          x: 640, y: 390, facing: 1, radiusPx: AFFIX_CONSTANTS.GRAVITY_WELL_RADIUS_PX,
          phase: 'active', remainingTicks: 20, maxTicks: 60, damage: 0, consumesToken: true,
        },
        {
          id: 4, kind: 'dark_blind', sourceUid: 4, sourceName: '暗幕',
          x: 640, y: 390, facing: 1, radiusPx: AFFIX_CONSTANTS.DARK_BLIND_WIDTH_PX,
          halfW: 80, halfY: 40, phase: 'telegraph', remainingTicks: 20, maxTicks: 36, damage: 0, consumesToken: true,
        },
      ];
      const bombs: ExplosiveCorpseBomb[] = [
        {
          id: 5, sourceUid: 5, sourceName: '爆裂',
          x: 640, y: 390, remainingTicks: 40, maxTicks: 108,
          radiusPx: AFFIX_CONSTANTS.EXPLOSIVE_RADIUS_PX, playerDamage: 200, pushed: false,
        },
      ];

      renderer.sync(parent, [], [], null, [], 10, null, [], [], [], undefined, undefined, hazards, bombs);

      // Zero squashed ellipses for circular affix hazards!
      expect(calls.filter((c) => c.fn === 'ellipse')).toHaveLength(0);
      const radii = calls.filter((c) => c.fn === 'circle').map((c) => c.args[2]);
      expect(radii).toContain(AFFIX_CONSTANTS.ICY_AURA_RADIUS_PX); // 150
      expect(radii).toContain(AFFIX_CONSTANTS.LIGHTNING_SHELL_RADIUS_PX); // 70
      expect(radii).toContain(AFFIX_CONSTANTS.GRAVITY_WELL_RADIUS_PX); // 160
      expect(radii).toContain(AFFIX_CONSTANTS.GRAVITY_WELL_CENTER_IMMOB_RADIUS_PX); // 40
      expect(radii).toContain(AFFIX_CONSTANTS.EXPLOSIVE_RADIUS_PX); // 120
      // The rails retain both edges of the 160x80 dark-blind hit area.
      for(const y of [350,430]){
        expect(calls.some(c=>c.fn==='poly' && c.args[0]===640 && c.args[1]===y && c.args[2]===800 && c.args[3]===y)).toBe(true);
      }
      expect(calls.filter(c=>c.fn==='rect')).toHaveLength(0);
      expect(BERSERK_PUSH_RADIUS_PX).toBe(180);
    });
  });

  describe('Q06 · All 6 affix hazards emit single independent boss_cue warning audio signals', () => {
    it('emits exactly one boss_cue when first entering telegraph and routes to audioSchedule alerts track', () => {
      const kinds: ChampionAffix[] = [
        'icy_aura',
        'dark_blind',
        'lightning_shell',
        'blink_step',
        'gravity_well',
        'explosive',
      ];
      const throttle = createAudioThrottleState();
      const capturedEvents = [];
      for (const kind of kinds) {
        const { run, e, p } = makeDungeon();
        e.affixes = [kind];
        if (kind === 'blink_step') e.x = p.x + 300;
        if (kind === 'explosive') {
          e.hp = 1;
          strikeAll(run);
        }
        e.affixState = createEnemyAffixRuntimeState();
        Object.assign(e.affixState, {
          lightningShellCharges: 3,
          icyAuraCooldown: 0,
          darkBlindCooldown: 0,
          gravityWellCooldown: 0,
          blinkStepCooldown: 0,
        });

        const cues: Array<{ tick: number; text?: string }> = [];
        for (let t = 0; t < 120; t++) {
          const evs = run.step(EMPTY_INPUT);
          for (const ev of evs) {
            if (ev.type === 'boss_cue') {
              cues.push({ tick: run.tick, text: ev.text });
              capturedEvents.push(ev);
            }
          }
          if (run.activeAffixHazards.length === 0 && run.explosiveCorpseBombs.length === 0 && cues.length > 0) {
            break;
          }
        }
        expect(cues).toHaveLength(1);
        expect(cues[0]!.tick).toBe(1);
        expect(cues[0]!.text).toBe(`affix_${kind}`);
      }

      // audioSchedule schedules all 6 consecutive boss_cues on independent alerts track with stagger & scaling!
      const plan = planAudioTick(capturedEvents, throttle, 1000);
      expect(plan.bossCues).toHaveLength(6);
      expect(plan.bossCues.every((c) => c.track === 'alerts')).toBe(true);
      expect(plan.bossCues[0]!.delaySec).toBe(0);
      expect(plan.bossCues[1]!.delaySec).toBeCloseTo(0.025, 6);
      expect(plan.alertGainScale).toBeLessThan(1);
      expect(plan.alertGainScale).toBeGreaterThan(0);

      // Off-screen enemy NEVER emits boss_cue
      const off = makeDungeon();
      off.e.affixes = ['icy_aura'];
      off.e.x = 2000;
      off.e.hitstopTicks = 5;
      off.e.affixState = createEnemyAffixRuntimeState();
      off.e.affixState.icyAuraCooldown = 0;
      const offEvs = off.run.step(EMPTY_INPUT);
      expect(offEvs.some((ev) => ev.type === 'boss_cue')).toBe(false);
    });
  });

  describe('Q07 · Explosive corpse bombs share room threat token budget and defer overflow FIFO', () => {
    it('caps concurrent bombs + hazards at maxTokens (2 in normal, 3 in king) and promotes deferred bombs with full 108-tick telegraph', () => {
      const { run, e } = makeDungeon({ difficulty: 'normal' });
      e.affixes = ['explosive'];
      e.hp = 1;
      run.enemies = [1, 2, 3].map((uid) => ({ ...structuredClone(e), uid }));
      run.enemies.push({
        ...structuredClone(e),
        uid: 4,
        hp: 1e8,
        affixes: ['icy_aura', 'gravity_well'],
        affixState: {
          ...createEnemyAffixRuntimeState(),
          icyAuraCooldown: 0,
          gravityWellCooldown: 0,
        },
      });
      strikeAll(run);

      let maxConcurrent = 0;
      let deferredActivatedTick = 0;
      let deferredInitialRemaining = 0;
      let deferredCueEmitted = false;

      for (let t = 1; t <= 125; t++) {
        const evs = run.step(EMPTY_INPUT);
        const activeCount =
          run.activeAffixHazards.filter((h) => h.consumesToken).length +
          run.explosiveCorpseBombs.length;
        maxConcurrent = Math.max(maxConcurrent, activeCount);
        if (t === 1) {
          expect(run.explosiveCorpseBombs).toHaveLength(2);
          expect(run.pendingExplosiveBombs).toHaveLength(1);
          expect(run.activeAffixHazards).toHaveLength(0);
        }
        if (t > 100 && deferredActivatedTick === 0 && run.explosiveCorpseBombs.length === 1 && run.pendingExplosiveBombs.length === 0) {
          deferredActivatedTick = t;
          deferredInitialRemaining = run.explosiveCorpseBombs[0]!.remainingTicks;
          deferredCueEmitted = evs.some((ev) => ev.type === 'boss_cue' && ev.text === 'affix_explosive');
        }
      }

      expect(maxConcurrent).toBeLessThanOrEqual(2);
      expect(deferredActivatedTick).toBeGreaterThan(100);
      expect(deferredInitialRemaining).toBe(AFFIX_CONSTANTS.EXPLOSIVE_FUSE_TICKS); // Full 108-tick telegraph!
      expect(deferredCueEmitted).toBe(true);

      // King difficulty allows 3 concurrent tokens
      const king = makeDungeon({ difficulty: 'king' });
      king.e.affixes = ['explosive'];
      king.e.hp = 1;
      king.run.enemies = [1, 2, 3, 4].map((uid) => ({ ...structuredClone(king.e), uid }));
      strikeAll(king.run);
      king.run.step(EMPTY_INPUT);
      expect(king.run.explosiveCorpseBombs).toHaveLength(3);
      expect(king.run.pendingExplosiveBombs).toHaveLength(1);
    });
  });

  describe('Q08 · Blind shrinks enemy new-target acquisition radius to 30% without aborting active telegraphs', () => {
    it('enforces exact 141px vs 142px cutoff for blinded thunder caller, melee range cutoff in both engines, and restores upon expiry', () => {
      const checkKinol = (gap: number, blind: boolean) => {
        const { run, e, p } = makeDungeon();
        e.def = { ...m1Data.monsterById.elite_thunder_kinol, moveSpeedX: 0, moveSpeedY: 0 };
        e.x = p.x + gap;
        e.aiCooldownTicks = 0;
        if (blind) e.statuses = [mkStatus('blind', { remainingTicks: 5 })];
        run.step(EMPTY_INPUT);
        return { run, e, locked: !!e.thunderCast, ai: e.aiState };
      };

      expect(checkKinol(100, true).locked).toBe(true);
      expect(checkKinol(141, true).locked).toBe(true);
      expect(checkKinol(142, true).locked).toBe(false);
      expect(checkKinol(300, true).locked).toBe(false);
      expect(checkKinol(470, true).locked).toBe(false);
      expect(checkKinol(470, false).locked).toBe(true);
      expect(checkKinol(471, false).locked).toBe(false);

      // Expiry restores full acquisition range immediately!
      const exp = checkKinol(300, true);
      expect(exp.locked).toBe(false);
      for (let t = 0; t < 5; t++) exp.run.step(EMPTY_INPUT);
      expect(exp.e.statuses).toHaveLength(0);
      expect(!!exp.e.thunderCast).toBe(true);

      // Already-started telegraph is NOT aborted when blind is applied mid-windup!
      const mid = checkKinol(300, false);
      expect(mid.locked).toBe(true);
      mid.e.statuses.push(mkStatus('blind', { remainingTicks: 60 }));
      mid.run.step(EMPTY_INPUT);
      expect(!!mid.e.thunderCast).toBe(true);
      expect(mid.e.aiState).toBe('windup');

      // Melee blind cutoff in Dojo and Dungeon at gap=96 (unblinded acquires, blinded does not; gap=30 acquires!)
      const simUnblind = new CombatSimulation(coreData, SEED, 26);
      simUnblind.enemy.def = { ...coreData.targets[0]!, moveSpeedX: 0, moveSpeedY: 0 };
      simUnblind.aiAttackEnabled = true;
      simUnblind.enemy.x = simUnblind.player.x + 96;
      simUnblind.enemy.y = simUnblind.player.y;
      simUnblind.enemy.aiCooldownTicks = 0;
      simUnblind.step(EMPTY_INPUT);
      expect(simUnblind.enemy.aiState).toBe('windup');

      const simBlind = new CombatSimulation(coreData, SEED, 26);
      simBlind.enemy.def = { ...coreData.targets[0]!, moveSpeedX: 0, moveSpeedY: 0 };
      simBlind.aiAttackEnabled = true;
      simBlind.enemy.x = simBlind.player.x + 96;
      simBlind.enemy.y = simBlind.player.y;
      simBlind.enemy.aiCooldownTicks = 0;
      simBlind.enemy.statuses = [mkStatus('blind')];
      simBlind.step(EMPTY_INPUT);
      expect(simBlind.enemy.aiState).not.toBe('windup');

      simBlind.enemy.x = simBlind.player.x + 30;
      simBlind.step(EMPTY_INPUT);
      expect(simBlind.enemy.aiState).toBe('windup');
    });
  });

  describe('Q09 · Multi-stack Poison lethal recap reports exact lethal instance source and inflictedTick', () => {
    it('attributes tick-40 poison death to poison-B (applied tick 10) instead of poison-A (applied tick 2)', () => {
      const { run, p } = makeDungeon();
      const grant = (name: string, power: number) =>
        applyStatusToPlayerV26(
          p.statuses!,
          run.playerCcImmunityUntil,
          {
            type: 'poison',
            baseChance: 1,
            sourceLevel: 2,
            playerLevel: 2,
            playerStatusResist: 0,
            playerInvuln: false,
            hitDamage: power,
            durationTicks: 300,
            sourceLabel: name,
            currentTick: run.tick,
          },
          run.rng.combat,
        );

      for (let t = 0; t < 2; t++) run.step(EMPTY_INPUT);
      grant('poison-A', 20); // tick 2 -> 1 dmg
      for (let t = 0; t < 8; t++) run.step(EMPTY_INPUT);
      grant('poison-B', 400); // tick 10 -> 20 dmg
      p.hp = 12;

      for (let t = 0; t < 22; t++) run.step(EMPTY_INPUT); // tick 32: poison-A pulses 1 dmg -> hp=11
      expect(p.hp).toBe(11);
      expect(run.status).toBe('playing');

      for (let t = 0; t < 8; t++) run.step(EMPTY_INPUT); // tick 40: poison-B pulses 20 dmg -> lethal!
      expect(run.status).toBe('player_dead');
      expect(run.deathRecap?.attackerName).toBe('poison-B');
      expect(run.deathRecap?.moveLabel).toContain('施加刻 #10');
      expect(run.deathRecap?.moveLabel).toContain('末跳 #40');
    });
  });

  describe('Q10 · Dojo enemy immobilize movement lock and curse attack/defense scaling', () => {
    it('locks voluntary approach under immobilize (still attacks in range) and scales enemy attack & defense ×0.8 under curse, restoring on expiry', () => {
      const measure = (statusType: 'none' | 'immobilize' | 'curse', rules: 25 | 26 = 26) => {
        const sim = new CombatSimulation(coreData, SEED, rules);
        sim.enemy.def = { ...coreData.targets[0]! };
        sim.player.x = 400;
        sim.player.y = 390;
        sim.player.hp = 1_000_000;
        sim.player.maxHp = 1_000_000;
        sim.enemy.x = 640;
        sim.enemy.y = 390;
        sim.aiAttackEnabled = true;
        sim.enemy.aiCooldownTicks = 0;
        if (statusType !== 'none') sim.enemy.statuses = [mkStatus(statusType, { remainingTicks: 200 })];
        for (let t = 0; t < 12; t++) sim.step(EMPTY_INPUT);
        const afterApproach = sim.enemy.x;
        sim.enemy.x = 495;
        sim.enemy.y = 390;
        const hpBefore = sim.player.hp;
        for (let t = 0; t < 120 && sim.player.hp === hpBefore; t++) sim.step(EMPTY_INPUT);
        return { sim, afterApproach, damage: hpBefore - sim.player.hp };
      };

      const base = measure('none');
      const imm = measure('immobilize');
      const cursed = measure('curse');

      expect(base.afterApproach).toBeLessThan(640);
      expect(imm.afterApproach).toBe(640); // Locked!
      expect(imm.damage).toBe(base.damage); // Can still attack in range!
      expect(cursed.damage).toBe(Math.round(base.damage * 0.8)); // 2400 -> 1920!

      // Expiry restores full attack damage immediately
      cursed.sim.enemy.statuses = [];
      cursed.sim.enemy.aiState = 'idle';
      cursed.sim.enemy.aiCooldownTicks = 0;
      const hpBeforeRestore = cursed.sim.player.hp;
      for (let t = 0; t < 120 && cursed.sim.player.hp === hpBeforeRestore; t++) cursed.sim.step(EMPTY_INPUT);
      expect(hpBeforeRestore - cursed.sim.player.hp).toBe(base.damage);

      // Enemy defense ×0.8 under curse in Dojo
      const defHit = (cursedFlag: boolean) => {
        const sim = new CombatSimulation(coreData, SEED, 26);
        sim.aiAttackEnabled = false;
        sim.player.x = 400;
        sim.enemy.x = 468;
        sim.enemy.y = sim.player.y;
        sim.enemy.def = { ...sim.enemy.def, defense: 17000 };
        if (cursedFlag) sim.enemy.statuses = [mkStatus('curse')];
        sim.rng.combat.setState(SEED);
        const x = sim.classPack.skills.find((s) => s.slotKey === 'X')!;
        sim.tryStartSkill(x, false);
        const hp0 = sim.enemy.hp;
        for (let t = 0; t < 20 && sim.enemy.hp === hp0; t++) sim.step(EMPTY_INPUT);
        return hp0 - sim.enemy.hp;
      };
      expect(defHit(true)).toBeGreaterThan(defHit(false));

      // v25 Dojo remains unaffected
      const v25Curse = measure('curse', 25);
      expect(v25Curse.damage).toBe(base.damage);
    });
  });

  describe('Q11 · Dojo v26 Launcher Hand Cannon & Kunoichi Chakra rules parity', () => {
    it('restricts Launcher Hand Cannon +28% strictly to heavy skills (not X/Z) in v26 Dojo while keeping v25 intact', () => {
      const runLauncher = (slot: string, keepMod: boolean, rules: 25 | 26) => {
        const sim = new CombatSimulation(coreData, SEED, rules);
        sim.switchClass('launcher');
        sim.aiAttackEnabled = false;
        sim.player.x = 400;
        sim.player.y = 390;
        sim.enemy.x = 468;
        sim.enemy.y = 390;
        sim.enemy.hp = 1e8;
        sim.enemy.maxHp = 1e8;
        sim.weapon = structuredClone(sim.weapon);
        if (!keepMod) sim.weapon.modifiers.skillAttackMultipliers = [];
        sim.rng.combat.setState(SEED);
        const skill = sim.classPack.skills.find((s) => s.slotKey === slot)!;
        sim.tryStartSkill(skill, false);
        const hp0 = sim.enemy.hp;
        for (let t = 0; t < 80 && sim.enemy.hp === hp0; t++) sim.step(EMPTY_INPUT);
        return hp0 - sim.enemy.hp;
      };

      // v26: X and Z get NO +28%, A and D get +28% (independent of legacy catalog array!)
      expect(runLauncher('X', true, 26)).toBe(runLauncher('X', false, 26));
      expect(runLauncher('Z', true, 26)).toBe(runLauncher('Z', false, 26));
      const aV26 = runLauncher('A', true, 26);
      const aV25NoMod = runLauncher('A', false, 25);
      expect(aV26).toBe(runLauncher('A', false, 26));
      expect(aV26).toBeGreaterThan(Math.round(aV25NoMod * 1.25));
      expect(runLauncher('D', true, 26)).toBe(runLauncher('D', false, 26));
      // v25 still applies legacy catalog multiplier to X
      expect(runLauncher('X', true, 25)).toBeGreaterThan(runLauncher('X', false, 25));
    });

    it('applies Kunoichi Chakra +60 fire, single 30% fire white, and kun_h 300-tick next-seal CD ×0.8 window in v26 Dojo', () => {
      const sim = new CombatSimulation(coreData, SEED, 26);
      sim.switchClass('kunoichi');
      sim.aiAttackEnabled = false;
      sim.player.x = 400;
      sim.player.y = 390;
      sim.enemy.x = 468;
      sim.enemy.y = 390;
      sim.enemy.hp = 1e8;
      sim.enemy.maxHp = 1e8;

      const kunH = sim.classPack.skills.find((s) => s.id === 'kun_h')!;
      const kunA = sim.classPack.skills.find((s) => s.id === 'kun_a')!;
      const kunS = sim.classPack.skills.find((s) => s.id === 'kun_s')!;
      const kunX = sim.classPack.skills.find((s) => s.id === 'kun_x')!;

      // Baseline kun_a CD without kun_h window
      expect(sim.tryStartSkill(kunA, false)).toBe(true);
      const baseCd = sim.player.cooldowns[kunA.id]!;
      expect(sim.kunChakraWindowUntil).toBe(0);

      // Step until kun_a lands and verify +60 fire (net +18 vs v25's +42) & single 30% fire white!
      for (let t = 0; t < 40 && !sim.dpsMetrics.lastBreakdown; t++) sim.step(EMPTY_INPUT);
      const bd = sim.dpsMetrics.lastBreakdown!;
      const simV25 = new CombatSimulation(coreData, SEED, 25);
      simV25.switchClass('kunoichi');
      simV25.aiAttackEnabled = false;
      simV25.player.x = 400;
      simV25.player.y = 390;
      simV25.enemy.x = 468;
      simV25.enemy.y = 390;
      const kunAV25 = simV25.classPack.skills.find((s) => s.id === 'kun_a')!;
      expect(simV25.tryStartSkill(kunAV25, false)).toBe(true);
      for (let t = 0; t < 40 && !simV25.dpsMetrics.lastBreakdown; t++) simV25.step(EMPTY_INPUT);
      const bdV25 = simV25.dpsMetrics.lastBreakdown!;
      expect(bd.effectiveElemStat - bdV25.effectiveElemStat).toBe(18); // +60 vs +42!
      expect(bd.whiteHits).toHaveLength(1);
      expect(bd.whiteHits[0]!.label).toContain('30%');
      expect(bdV25.whiteHits[0]!.label).toContain('28%');

      // Reset Dojo clears window cleanly
      sim.resetDojo();
      expect(sim.kunChakraWindowUntil).toBe(0);

      // Open kun_h window -> non-seal kun_x does NOT consume window -> kun_a gets ×0.8 CD and consumes once -> kun_s gets full CD
      expect(sim.tryStartSkill(kunH, false)).toBe(true);
      expect(sim.kunChakraWindowUntil).toBe(sim.tick + 300);
      for (let t = 0; t < 250 && sim.player.activeSkill; t++) sim.step(EMPTY_INPUT);

      expect(sim.tryStartSkill(kunX, false)).toBe(true);
      expect(sim.kunChakraWindowUntil).toBeGreaterThan(0); // Non-seal did NOT consume!
      for (let t = 0; t < 60 && sim.player.activeSkill; t++) sim.step(EMPTY_INPUT);

      expect(sim.tryStartSkill(kunA, false)).toBe(true);
      expect(sim.player.cooldowns[kunA.id]).toBe(Math.round(baseCd * 0.8));
      expect(sim.kunChakraWindowUntil).toBe(0); // Single consumption!
      for (let t = 0; t < 80 && sim.player.activeSkill; t++) sim.step(EMPTY_INPUT);

      const expectedSCd = Math.round(kunS.cooldownSec * 60 * (1 + sim.weapon.magCdPct / 100));
      expect(sim.tryStartSkill(kunS, false)).toBe(true);
      expect(sim.player.cooldowns[kunS.id]).toBe(expectedSCd); // Window already spent!

      // Expired window does NOT discount
      sim.resetDojo();
      expect(sim.tryStartSkill(kunH, false)).toBe(true);
      for (let t = 0; t < 305; t++) sim.step(EMPTY_INPUT);
      expect(sim.tryStartSkill(kunA, false)).toBe(true);
      expect(sim.player.cooldowns[kunA.id]).toBe(baseCd);
    });
  });

  describe('Q12 · v26 computeArenaStateHash includes status damagePerTick and active hazard fields', () => {
    it('produces distinct hashes BEFORE the tick when poison damagePerTick differs, while preserving determinism', () => {
      const a = makeDungeon({ arena: true });
      const b = makeDungeon({ arena: true });
      const c = makeDungeon({ arena: true });
      a.e.statuses = [mkStatus('poison', { remainingTicks: 30, tickTimer: 1, damagePerTick: 10 })];
      b.e.statuses = [mkStatus('poison', { remainingTicks: 30, tickTimer: 1, damagePerTick: 500 })];
      c.e.statuses = [mkStatus('poison', { remainingTicks: 30, tickTimer: 1, damagePerTick: 10 })];

      const hashA = a.run.computeArenaStateHash();
      const hashB = b.run.computeArenaStateHash();
      const hashC = c.run.computeArenaStateHash();
      expect(hashA).toBe(hashC);
      expect(hashA).not.toBe(hashB);
    });
  });

  describe('H01 · v26 Companion APCs respect invulnerability, Mateka shield, Agnes eye, and spin deflect', () => {
    it('blocks companion damage on shielded/invulnerable bosses under v26, resumes when vulnerable, and preserves v25', () => {
      const tacticalIds = [
        'm3_epic_tactical_lord_85',
        'tide85_banner_bottom',
        'tide85_banner_shoulder',
        'tide85_banner_belt',
        'tide85_banner_shoes',
      ];
      const runCase = (
        mode: 'normal' | 'shield' | 'invuln' | 'quick_rebound' | 'agnes' | 'spin',
        rules: 25 | 26 = 26,
      ) => {
        const { run } = makeDungeon({
          rules,
          gearIds: rules === 26 ? tacticalIds : [],
          mapId: 'anton_black_volcano',
          level: 85,
        });
        run.profile.explorerAssists = ['asura'];
        run.enterRoom('2_0', 'west');
        const boss = run.enemies.find((m) => m.def.id === 'boss_mateka_volcano')!;
        run.enemies = [boss];
        const comp = run.companionApcs[0]!;
        Object.assign(comp, {
          x: boss.x - 30,
          y: boss.y,
          attackCooldownTicks: 1,
          inheritedAtk: 1000,
          baseOwnerMainStat: 1250,
        });
        Object.assign(boss, {
          matekaShieldActive: mode === 'shield',
          matekaWhiteFlashTicks: 0,
          matekaBreakTicks: 0,
          invulnTicks: mode === 'invuln' ? 45 : 0,
          state: mode === 'quick_rebound' ? 'quick_rebound' : 'idle',
          agnesEyeOpen: mode === 'agnes',
          spinDeflectActive: mode === 'spin',
          aiCooldownTicks: 1000,
        });
        if (mode === 'agnes') boss.def = { ...boss.def, aiStyle: 'anton_agnes_boss' };
        const prev = boss.hp;
        run.step(EMPTY_INPUT);
        return { run, boss, comp, damage: prev - boss.hp };
      };

      expect(runCase('normal', 26).damage).toBe(2030);
      const shielded = runCase('shield', 26);
      expect(shielded.damage).toBe(0);
      expect(runCase('invuln', 26).damage).toBe(0);
      expect(runCase('quick_rebound', 26).damage).toBe(0);
      expect(runCase('agnes', 26).damage).toBe(0);
      expect(runCase('spin', 26).damage).toBe(0);

      // Once Mateka's shield breaks, companion resumes dealing full damage!
      shielded.boss.matekaBreakTicks = 60;
      shielded.comp.attackCooldownTicks = 1;
      const hpBeforeBreak = shielded.boss.hp;
      shielded.run.step(EMPTY_INPUT);
      expect(hpBeforeBreak - shielded.boss.hp).toBe(2030);

      // v25 preserves legacy behavior
      expect(runCase('shield', 25).damage).toBe(1000);
    });
  });
});
