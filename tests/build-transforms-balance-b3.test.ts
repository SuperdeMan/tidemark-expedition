import { describe, expect, it } from 'vitest';
import {
  BUILD_TRANSFORMS,
  DungeonRunEngine,
  createEmptyRawInput,
  createStarterProfile,
  getV27PresetChoice,
  loadM1CampaignData,
  loadValidatedGameData,
  resolveSkillBuildTransforms,
  updateV27PresetChoice,
  type BuildTransformId,
  type BuildTransformSpec,
  type PlayerCampaignProfile,
  type WeaponRules,
} from '@core/index';

const coreData = loadValidatedGameData();
const world = loadM1CampaignData();

/**
 * Legal secondary stackable build source paired with each of the 12 transforms
 * for B3.3 Group 4 (`第二来源共装`) verification.
 */
const SECONDARY_COEQUIP_SOURCE: Readonly<
  Record<BuildTransformId, { kind: 'cp' | 'ov9'; itemId: string }>
> = {
  CP01: { kind: 'ov9', itemId: 'voyset_weapon_master_W' },
  CP02: { kind: 'ov9', itemId: 'ov9_dark_blood' },
  CP03: { kind: 'ov9', itemId: 'ov9_dark_fury' },
  CP04: { kind: 'ov9', itemId: 'voyset_brawler_W' },
  CP05: { kind: 'ov9', itemId: 'voyset_ranger_E' },
  CP06: { kind: 'ov9', itemId: 'voyset_spitfire_E' },
  CP07: { kind: 'ov9', itemId: 'voyset_elementalist_W' },
  CP08: { kind: 'ov9', itemId: 'voyset_witch_E' },
  OV01: { kind: 'cp', itemId: 'cp_draw_phantom' },
  OV02: { kind: 'cp', itemId: 'voycp_berserker_E' },
  OV03: { kind: 'cp', itemId: 'voycp_mechanic_A' },
  OV04: { kind: 'cp', itemId: 'voycp_exorcist_W' },
};

type ComparisonGroup =
  | 'unequipped'       // 未装 (v29)
  | 'legacy_equipped'  // 旧规则已装 (v26)
  | 'new_equipped'     // 新规则已装 (v29)
  | 'co_equipped'      // 第二来源共装 (v29)
  | 'opt_out'          // 手动关闭形态 (v29)
  | 'arena';           // 天梯排除 (v29)

type TargetScenario = 'anchored_dummy' | 'moving_pack' | 'high_def_boss';

interface WindowMetrics {
  readonly group: ComparisonGroup;
  readonly scenario: TargetScenario;
  readonly seconds: 4 | 15 | 30;
  readonly totalDamage: number;
  readonly dps: number;
  readonly mainHits: number;
  readonly secondaryHits: number;
  readonly targetSkillCasts: number;
  readonly followupCasts: number;
  readonly firstHitTick: number;
  readonly lastHitTick: number;
  readonly recoveryTick: number;
  readonly maxCombo: number;
  readonly peakCooldown: number;
  readonly mpSpent: number;
  readonly cubesSpent: number;
  readonly activeTransformIds: readonly string[];
  readonly bossMovedPx: number;
}

function buildProfileForGroup(spec: BuildTransformSpec, group: ComparisonGroup): PlayerCampaignProfile {
  const p = createStarterProfile(world.gearPool, spec.jobId);
  p.level = 85;
  p.awakeningTier = 3;
  p.materials.colorlessCubes = 999;
  p.materials.coloredCubes = 999;
  p.equippedTalismans = [];
  p.activeChronicleSetId = null;

  if (group !== 'unequipped') {
    if (spec.sourceKind === 'cp') {
      p.equippedTalismans = [spec.itemId];
    } else {
      p.activeChronicleSetId = spec.itemId;
    }
  }
  if (group === 'co_equipped') {
    const second = SECONDARY_COEQUIP_SOURCE[spec.id];
    if (second.kind === 'cp') {
      if (!p.equippedTalismans.includes(second.itemId)) p.equippedTalismans.push(second.itemId);
    } else {
      p.activeChronicleSetId = second.itemId;
    }
  }
  updateV27PresetChoice(p, {
    ...(spec.id === 'CP02' && group !== 'unequipped' && group !== 'legacy_equipped'
      ? { bloodInstantMode: 'blood_sword_h' }
      : {}),
    ...(group === 'opt_out' ? { disabledTransforms: [spec.id] } : {}),
  });
  return p;
}

function runTransformWindow(params: {
  spec: BuildTransformSpec;
  group: ComparisonGroup;
  seconds: 4 | 15 | 30;
  scenario?: TargetScenario;
  seed?: number;
  zeroCrit?: boolean;
}): WindowMetrics {
  const { spec, group, seconds, scenario = 'anchored_dummy', seed = 80523, zeroCrit = false } = params;
  const p = buildProfileForGroup(spec, group);
  const rules: WeaponRules = group === 'legacy_equipped' ? 26 : 29;
  const isArena = group === 'arena';

  const eng = new DungeonRunEngine({
    coreData,
    m1Data: world,
    profile: p,
    dungeon: world.dungeonById.lorien_1,
    difficulty: 'normal',
    seed,
    weaponRules: rules,
    isArenaMatch: isArena,
  });

  if (zeroCrit && eng.profile.equipped.weapon) {
    eng.profile.equipped.weapon.critPct = 0;
  }

  const skills = eng.getAvailableSkills();
  const targetSkill = skills.find((s) => s.id === spec.targetSkillId);
  expect(targetSkill, `Missing target skill ${spec.targetSkillId} for ${spec.id}`).toBeDefined();
  const slotKey = targetSkill!.slotKey;

  eng.roomFairy = null;
  Object.assign(eng.player, { x: 600, y: 390, facing: 1, mp: 100_000, maxMp: 100_000 });

  const baseEnemy = eng.enemies[0]!;
  let bossInitialX = 664;
  if (scenario === 'anchored_dummy') {
    eng.enemies.splice(1);
    Object.assign(baseEnemy, { x: 660, y: 390, hp: 1e9, maxHp: 1e9, aiCooldownTicks: 99999 });
    baseEnemy.def = { ...baseEnemy.def, anchored: true, moveSpeedX: 0, moveSpeedY: 0 };
  } else if (scenario === 'high_def_boss') {
    eng.enemies.splice(1);
    Object.assign(baseEnemy, {
      x: 664,
      y: 390,
      hp: 1e9,
      maxHp: 1e9,
      aiCooldownTicks: 99999,
      defense: 650,
    });
    baseEnemy.def = {
      ...baseEnemy.def,
      tier: 'boss',
      anchored: true,
      moveSpeedX: 0,
      moveSpeedY: 0,
    };
    baseEnemy.toughness.max = 5000;
    baseEnemy.toughness.current = 5000;
    bossInitialX = baseEnemy.x;
  } else {
    // Moving multi-target pack (4 mobile targets across lane so retargeting/grouping/AoE all engage)
    const template = structuredClone(baseEnemy);
    eng.enemies.splice(0);
    for (let i = 0; i < 4; i++) {
      const mob = structuredClone(template);
      mob.uid = 100 + i;
      mob.x = 645 + i * 38;
      mob.y = 382 + (i % 2 === 0 ? -10 : 12);
      mob.hp = seconds === 4 ? 120_000 : 1e8;
      mob.maxHp = mob.hp;
      mob.aiCooldownTicks = 99999;
      mob.def = { ...mob.def, anchored: false, moveSpeedX: 48, moveSpeedY: 22 };
      eng.enemies.push(mob);
    }
  }

  const totalTicks = seconds * 60;
  let mainHits = 0;
  let secondaryHits = 0;
  let targetSkillCasts = 0;
  let followupCasts = 0;
  let firstHitTick = -1;
  let lastHitTick = -1;
  let recoveryTick = -1;
  let sawTargetCast = false;
  let peakCooldown = 0;
  const startMp = eng.player.mp;
  const startCubes = p.materials.colorlessCubes;

  for (let t = 0; t < totalTicks; t++) {
    const inp = createEmptyRawInput();
    if (scenario === 'moving_pack' && t % 15 === 0) {
      // Gentle lateral oscillation on alive targets to simulate moving pack without flying off-screen
      for (const m of eng.enemies) {
        if (m.hp > 0 && !m.def.anchored) {
          m.x = Math.max(625, Math.min(790, m.x + ((t / 15) % 2 === 0 ? 6 : -6)));
        }
      }
    }

    if (seconds === 4) {
      if (t === 1) {
        if (slotKey === 'Z') inp.skillZ = true;
        else if (slotKey === 'X') inp.attack = true;
        else inp.quickSlots[slotKey] = true;
      } else if (spec.id === 'CP06' && t > 6 && t % 8 === 0) {
        inp.attack = true;
      } else if (spec.id === 'CP02' && t === 12) {
        inp.quickSlots[slotKey] = true;
      } else if (spec.id === 'OV03' && t === 35) {
        inp.quickSlots['S'] = true;
      } else if (spec.leaveBehind && t === 24) {
        // Test real follow-up action during leave-behind window!
        inp.attack = true;
      }
    } else {
      const cd = eng.player.cooldowns[targetSkill!.id] ?? 0;
      if (t % 30 === 1 && cd === 0) {
        if (slotKey === 'Z') inp.skillZ = true;
        else if (slotKey === 'X') inp.attack = true;
        else inp.quickSlots[slotKey] = true;
      } else if (t % 20 === 10) {
        inp.attack = true;
      } else if (t % 45 === 22) {
        inp.quickSlots['A'] = true;
      }
      if (spec.id === 'OV03' && t % 50 === 35) {
        inp.quickSlots['S'] = true;
      }
    }

    if (eng.player.state === 'idle' && Math.abs(eng.player.x - 600) > 120) {
      eng.player.x = 600;
      eng.player.y = 390;
      eng.player.facing = 1;
    }

    for (const ev of eng.step(inp)) {
      if (ev.type === 'skill_cast') {
        if (ev.skillId === targetSkill!.id) {
          targetSkillCasts += 1;
          sawTargetCast = true;
        } else if (sawTargetCast) {
          followupCasts += 1;
        }
      }
      if (ev.contact) {
        if (ev.secondary) secondaryHits += 1;
        else mainHits += 1;
        if (firstHitTick < 0) firstHitTick = eng.tick;
        lastHitTick = eng.tick;
      }
    }
    if (sawTargetCast && recoveryTick < 0 && eng.player.state === 'idle' && !eng.player.activeSkill) {
      recoveryTick = eng.tick;
    }
    peakCooldown = Math.max(peakCooldown, eng.player.cooldowns[targetSkill!.id] ?? 0);
  }

  const resolved = resolveSkillBuildTransforms({
    weaponRules: rules,
    mode: isArena ? 'arena' : 'campaign',
    jobId: spec.jobId,
    skillId: spec.targetSkillId,
    activeChronicleId: p.activeChronicleSetId ?? null,
    equippedTalismanIds: p.equippedTalismans ?? [],
    presetChoice: getV27PresetChoice(p),
  });

  const bossMovedPx =
    scenario === 'high_def_boss' && eng.enemies[0] ? Math.abs(eng.enemies[0].x - bossInitialX) : 0;

  return {
    group,
    scenario,
    seconds,
    totalDamage: eng.totalDamageDealt,
    dps: Math.round(eng.totalDamageDealt / seconds),
    mainHits,
    secondaryHits,
    targetSkillCasts,
    followupCasts,
    firstHitTick,
    lastHitTick,
    recoveryTick,
    maxCombo: eng.maxCombo,
    peakCooldown,
    mpSpent: startMp - eng.player.mp,
    cubesSpent: startCubes - p.materials.colorlessCubes,
    activeTransformIds: resolved.active.map((x) => x.id),
    bossMovedPx,
  };
}

describe('B3.3 · Full 12-Item Build Transform 4-Group x 3-Window x Multi-Scenario Balance Matrix', () => {
  it('covers all 12 transforms and both source types', () => {
    expect(BUILD_TRANSFORMS).toHaveLength(12);
    expect(BUILD_TRANSFORMS.filter((x) => x.sourceKind === 'cp')).toHaveLength(8);
    expect(BUILD_TRANSFORMS.filter((x) => x.sourceKind === 'ov9')).toHaveLength(4);
  });

  const groups: ComparisonGroup[] = ['unequipped', 'legacy_equipped', 'new_equipped', 'co_equipped'];
  const windows: readonly (4 | 15 | 30)[] = [4, 15, 30];

  for (const spec of BUILD_TRANSFORMS) {
    it(`audits ${spec.id} across four gear groups, 4s/15s/30s, opt-out, and Arena`, () => {
      const table: Record<ComparisonGroup, Record<4 | 15 | 30, WindowMetrics>> = {} as never;
      for (const g of groups) {
        table[g] = {} as Record<4 | 15 | 30, WindowMetrics>;
        for (const sec of windows) {
          table[g][sec] = runTransformWindow({ spec, group: g, seconds: sec });
        }
      }

      const optOut4 = runTransformWindow({ spec, group: 'opt_out', seconds: 4 });
      const arena4 = runTransformWindow({ spec, group: 'arena', seconds: 4 });

      // 1. Activation gates across rules/modes
      expect(table.unequipped[4].activeTransformIds, `${spec.id} unequipped`).not.toContain(spec.id);
      expect(table.legacy_equipped[4].activeTransformIds, `${spec.id} legacy v26`).not.toContain(spec.id);
      expect(table.new_equipped[4].activeTransformIds, `${spec.id} new v29`).toContain(spec.id);
      expect(table.co_equipped[4].activeTransformIds, `${spec.id} co-equipped`).toContain(spec.id);
      expect(optOut4.activeTransformIds, `${spec.id} opt-out`).not.toContain(spec.id);
      expect(arena4.activeTransformIds, `${spec.id} arena`).not.toContain(spec.id);

      // 2. Positive damage & monotonic growth across 4s -> 15s -> 30s for ALL 4 groups
      for (const g of groups) {
        expect(table[g][4].targetSkillCasts, `${spec.id} ${g} 4s cast`).toBeGreaterThanOrEqual(1);
        expect(table[g][4].totalDamage, `${spec.id} ${g} 4s dmg`).toBeGreaterThan(0);
        expect(table[g][15].totalDamage, `${spec.id} ${g} 15s > 4s`).toBeGreaterThanOrEqual(table[g][4].totalDamage);
        expect(table[g][30].totalDamage, `${spec.id} ${g} 30s > 15s`).toBeGreaterThan(table[g][15].totalDamage);
        expect(table[g][30].mpSpent, `${spec.id} ${g} 30s mp`).toBeGreaterThanOrEqual(0);
        expect(table[g][30].cubesSpent, `${spec.id} ${g} 30s cubes`).toBeGreaterThanOrEqual(0);
      }

      // 3. Bounded 15s & 30s DPS ratios vs unequipped & legacy v26 (no collapse <0.5x, no double-echo explosion >4.5x)
      for (const sec of [15, 30] as const) {
        const newVsBase = table.new_equipped[sec].totalDamage / Math.max(1, table.unequipped[sec].totalDamage);
        const coVsNew = table.co_equipped[sec].totalDamage / Math.max(1, table.new_equipped[sec].totalDamage);
        expect(newVsBase, `${spec.id} ${sec}s new/base=${newVsBase.toFixed(2)}`).toBeGreaterThanOrEqual(0.5);
        expect(newVsBase, `${spec.id} ${sec}s new/base=${newVsBase.toFixed(2)}`).toBeLessThanOrEqual(4.0);
        // Co-equipping a second legal source must never collapse damage or cause runaway infinite replay (>2.5x single transform)
        expect(coVsNew, `${spec.id} ${sec}s co/new=${coVsNew.toFixed(2)}`).toBeGreaterThanOrEqual(0.75);
        expect(coVsNew, `${spec.id} ${sec}s co/new=${coVsNew.toFixed(2)}`).toBeLessThanOrEqual(2.5);
      }

      // 4. Opt-out keeps valid damage & bounded CD
      expect(optOut4.totalDamage, `${spec.id} opt-out dmg`).toBeGreaterThan(0);
      expect([table.unequipped[4].peakCooldown, table.new_equipped[4].peakCooldown]).toContain(optOut4.peakCooldown);
    });
  }

  for (const spec of BUILD_TRANSFORMS) {
    it(`verifies ${spec.id} against moving packs, anchored bosses and five random seeds`, () => {
      const seeds = [80523, 10203, 20261, 44917, 99123];
      // Moving 4-mob pack (4s + 15s)
      const pack4 = runTransformWindow({ spec, group: 'new_equipped', seconds: 4, scenario: 'moving_pack' });
      const pack15 = runTransformWindow({ spec, group: 'new_equipped', seconds: 15, scenario: 'moving_pack' });
      expect(pack4.totalDamage, `${spec.id} moving_pack 4s`).toBeGreaterThan(0);
      expect(pack15.totalDamage, `${spec.id} moving_pack 15s`).toBeGreaterThan(pack4.totalDamage);

      // High-defense anchored boss (4s): must deal positive damage and NEVER displace an anchored boss!
      const boss4 = runTransformWindow({ spec, group: 'new_equipped', seconds: 4, scenario: 'high_def_boss' });
      expect(boss4.totalDamage, `${spec.id} high_def_boss 4s`).toBeGreaterThan(0);
      expect(boss4.bossMovedPx, `${spec.id} anchored boss displacement`).toBe(0);

      // Deterministic zero-crit fixture parity check across identical seed
      const detA = runTransformWindow({ spec, group: 'new_equipped', seconds: 4, zeroCrit: true, seed: 80523 });
      const detB = runTransformWindow({ spec, group: 'new_equipped', seconds: 4, zeroCrit: true, seed: 80523 });
      expect(detA.totalDamage, `${spec.id} deterministic damage`).toBe(detB.totalDamage);
      expect(detA.mainHits, `${spec.id} deterministic hits`).toBe(detB.mainHits);

      // Multi-seed distribution check across 5 independent seeds (bounded variance, zero outliers)
      const samples = seeds.map((s) =>
        runTransformWindow({ spec, group: 'new_equipped', seconds: 15, seed: s }).totalDamage,
      );
      const minDmg = Math.min(...samples);
      const maxDmg = Math.max(...samples);
      expect(minDmg, `${spec.id} multi-seed min`).toBeGreaterThan(0);
      expect(maxDmg / minDmg, `${spec.id} multi-seed spread`).toBeLessThanOrEqual(2.5);
    });
  }
});
