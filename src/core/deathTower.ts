import type { DungeonDefinition } from './m1Data';

export const DEATH_TOWER_MAX_FLOOR = 45;

export interface DeathTowerBlessing {
  id: 'heal_50' | 'atk_18' | 'cd_15';
  name: string;
  desc: string;
}

export const DEATH_TOWER_BLESSINGS: DeathTowerBlessing[] = [
  { id: 'heal_50', name: '死神圣泉 (+50% HP/MP)', desc: '立即回复 50% 最大生命与法力，并补充 4 个无色晶屑' },
  { id: 'atk_18', name: '修罗战意 (+18% 技攻)', desc: '本层起技能攻击力提升 18%，并补充 4 个无色晶屑' },
  { id: 'cd_15', name: '疾风残影 (-15% 冷却)', desc: '本层起技能冷却缩减 15%、三速提升，并补充 4 个无色晶屑' },
];

interface TowerBonuses {
  fairyAttackBonusPct: number;
  fairyCdReductionPct: number;
  fairySpeedBonusPct: number;
}

/** A fresh blessing grants its full value. Earlier boons fade as the player
 * climbs, so choosing attack 44 times cannot overwhelm the floor curve.
 * Existing checkpoints keep their exact bonuses until the next choice. */
export function nextTowerBonuses(previous: TowerBonuses, choice: DeathTowerBlessing['id']): TowerBonuses {
  const carry = (value: number) => Math.floor(value * .75);
  const haste = choice === 'cd_15' ? 15 : 0;
  return {
    fairyAttackBonusPct: Math.min(72, carry(previous.fairyAttackBonusPct) + (choice === 'atk_18' ? 18 : 0)),
    fairyCdReductionPct: Math.min(45, carry(previous.fairyCdReductionPct) + haste),
    fairySpeedBonusPct: Math.min(45, carry(previous.fairySpeedBonusPct) + haste),
  };
}

export interface DeathTowerFloorMeta {
  floor: number;
  title: string;
  recommendedLv: number;
  isMilestone: boolean;
  milestoneNote: string | null;
  spawns: string[];
  bossId: string;
  goldReward: number;
  hellInvitations: number;
  powerfulEnergies: number;
}

/** Generate authentic 45-Floor Tower of the Dead encounter specs (zero daily limit!). */
export function getDeathTowerFloorMeta(floorInput: number): DeathTowerFloorMeta {
  const floor = Math.max(1, Math.min(DEATH_TOWER_MAX_FLOOR, Math.floor(floorInput)));
  // Reach Lv.50 at the awakening exam, then climb to Lv.60 without
  // dropping back to Lv.47 on the very next floor.
  const recommendedLv = floor <= 20 ? 16 + floor :
    floor <= 30 ? 36 + Math.round((floor - 20) * 1.4) : 50 + Math.round((floor - 30) * 2 / 3);
  const goldReward = 2200 + floor * 1450;
  const hellInvitations = floor % 5 === 0 ? 8 : 2;
  const powerfulEnergies = floor % 5 === 0 ? 12 : 4;

  if (floor === 10) {
    return {
      floor,
      title: '暮钟塔 第10层 · 烈焰双子试炼',
      recommendedLv,
      isMilestone: true,
      milestoneNote: '首通赠 8 张深渊邀请函 + 12 强烈的气息',
      spawns: ['boss_flame_binoche:1', 'elite_thunder_kinol:1'],
      bossId: 'boss_flame_binoche',
      goldReward: goldReward + 8000,
      hellInvitations,
      powerfulEnergies,
    };
  }
  if (floor === 20) {
    return {
      floor,
      title: '暮钟塔 第20层 · 天空城主幻影',
      recommendedLv,
      isMilestone: true,
      milestoneNote: '首通赠 8 张深渊邀请函 + 12 强烈的气息',
      spawns: ['boss_sieghart:1', 'mob_dragonoid_lancer:2'],
      bossId: 'boss_sieghart',
      goldReward: goldReward + 14000,
      hellInvitations,
      powerfulEnergies,
    };
  }
  if (floor === 30) {
    return {
      floor,
      title: '暮钟塔 第30层 · 一次觉醒死神考官',
      recommendedLv,
      isMilestone: true,
      milestoneNote: '★ 达成 Lv.50 一次觉醒试炼资格！',
      spawns: ['boss_shadow_kage:1', 'apc_tower_duelist:1'],
      bossId: 'boss_shadow_kage',
      goldReward: goldReward + 28000,
      hellInvitations: 15,
      powerfulEnergies: 20,
    };
  }
  if (floor === 40) {
    return {
      floor,
      title: '暮钟塔 第40层 · 极寒巨龙与械王',
      recommendedLv,
      isMilestone: true,
      milestoneNote: '终极前哨：冰龙与机械牛双王试炼',
      spawns: ['boss_skasa_dragon:1', 'mob_bantu_warrior:1'],
      bossId: 'boss_skasa_dragon',
      goldReward: goldReward + 38000,
      hellInvitations: 18,
      powerfulEnergies: 25,
    };
  }
  if (floor === 45) {
    return {
      floor,
      title: '暮钟塔 第45层 · 死神默罗终极镜像',
      recommendedLv,
      isMilestone: true,
      milestoneNote: '★ 通关 45 层塔顶：赠 40 深渊票 + 40 强烈气息 + 死神荣誉徽章！',
      spawns: ['apc_tower_duelist:1', 'boss_borodin:1'],
      bossId: 'boss_borodin',
      goldReward: 120000,
      hellInvitations: 40,
      powerfulEnergies: 40,
    };
  }

  // Standard roguelite arena floor scaled by tier
  const band = Math.floor((floor - 1) / 9);
  const presets: Array<{ spawns: string[]; bossId: string; suffix: string }> = [
    { spawns: ['apc_tower_duelist:1', 'elite_goblin_captain:1'], bossId: 'apc_tower_duelist', suffix: '初阶武斗家' },
    { spawns: ['apc_tower_duelist:1', 'mob_dragonoid_lancer:2'], bossId: 'apc_tower_duelist', suffix: '云上界枪矛阵' },
    { spawns: ['apc_tower_duelist:1', 'mob_tentacle_fiend:1'], bossId: 'apc_tower_duelist', suffix: '深海猎手' },
    { spawns: ['apc_tower_duelist:1', 'mob_bantu_warrior:1'], bossId: 'apc_tower_duelist', suffix: '雪域赤刃狂徒' },
    { spawns: ['apc_tower_duelist:1', 'elite_guardian_milia:1'], bossId: 'apc_tower_duelist', suffix: '远古守护者' },
  ];
  const pick = presets[Math.min(band, presets.length - 1)];

  return {
    floor,
    title: `暮钟塔 第${floor}层 · ${pick.suffix}`,
    recommendedLv,
    isMilestone: false,
    milestoneNote: null,
    spawns: pick.spawns,
    bossId: pick.bossId,
    goldReward,
    hellInvitations,
    powerfulEnergies,
  };
}

/** Build a playable 1-room arena DungeonDefinition for any Death Tower floor (1..45). */
export function buildDeathTowerFloorDungeon(floorInput: number): DungeonDefinition {
  const meta = getDeathTowerFloorMeta(floorInput);
  const old = meta.floor === 30 ? 50 : meta.floor === 40 ? 57 : Math.min(60, 16 + meta.floor);
  return {
    id: `death_tower_f${meta.floor}`,
    challenge: { kind: 'death', step: meta.floor, legacyLevels: [old - 2, old] },
    region: 'death_tower',
    regionCn: '灰谷 · 暮钟塔',
    name: meta.title,
    recommendedLevel: [Math.max(15, meta.recommendedLv - 2), meta.recommendedLv],
    firstClearExp: Math.round(180000 * Math.pow(meta.floor, 1.35)),
    repeatExp: Math.round(90000 * Math.pow(meta.floor, 1.25)),
    goldReward: meta.goldReward,
    theme: 'death_tower',
    unlockAfter: null,
    milestoneTag:
      meta.floor === 30
        ? 'death_tower_f30_clear'
        : meta.floor === 45
          ? 'death_tower_f45_clear'
          : null,
    featuredDrops: [
      `深渊邀请函 ×${meta.hellInvitations}`,
      `强烈的气息 ×${meta.powerfulEnergies}`,
      meta.milestoneNote ?? '禁用外部药水 · 无色逐层补给',
    ],
    bossId: meta.bossId,
    rooms: [
      {
        coord: '0_0',
        type: 'boss',
        doors: [],
        spawns: meta.spawns,
      },
    ],
  };
}
