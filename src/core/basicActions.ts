import { isStudioTimeline } from './hitboxStudio';
import { clamp, HIGH_BASIC_Z_MIN_V34 } from './physics';
import { JOB_LABELS_CN, type PlayableJobId } from './progression';
import { CURRENT_WEAPON_RULES, type SkillDefinition, type SkillHitEvent, type WeaponRules, type WeaponSubType } from './types';
import { magicSchoolForRules } from './voyages';

type Family = (typeof JOB_LABELS_CN)[PlayableJobId]['lineage'];
// Ground opener, jumping attack, reach, movement speed, strike cue.
const styles: Record<Family, readonly [string, string, number, number, string]> = {
  slayer: ['三步斩', '跳斩', 133, 300, 'dash_slash'],
  fighter: ['突进连拳', '跳踢', 98, 260, 'punch'],
  gunner: ['滑步速射', '空中射击', 310, 110, 'gun_shot'],
  mage: ['星光连弹', '空中星弹', 274, 80, 'magic_orb'],
  priest: ['前冲挥击', '落锤', 139, 175, 'slash_arc'],
  f_slayer: ['三步斩', '跳斩', 133, 300, 'dash_slash'],
  thief: ['疾步双刺', '俯冲刺', 115, 320, 'dash_slash'],
  dark_knight: ['三步斩', '跳斩', 133, 300, 'dash_slash'],
  lancer: ['踏步连刺', '落枪', 178, 190, 'dash_slash'],
  knight: ['盾击突进', '跳斩', 132, 240, 'slash_arc'],
};

export const isAirAttack = (s: SkillDefinition) => s.id.startsWith('air_basic_');
export const isBackstepAttack = (s: SkillDefinition) => s.id.startsWith('backstep_attack_');
export const isAirZSkill = (s: SkillDefinition) => s.id.startsWith('air_z_');
export const isDashAttackSkill = (s: SkillDefinition) => s.id.startsWith('dash_attack_');
export const isMonkStanceBranchSkill = (s: SkillDefinition) => s.id.startsWith('monk_stance_');
export const isDerivedBasicSkill = (s: SkillDefinition) =>
  isAirAttack(s) ||
  isBackstepAttack(s) ||
  isAirZSkill(s) ||
  isDashAttackSkill(s) ||
  isMonkStanceBranchSkill(s) ||
  s.id.startsWith('step_basic_');

export function isGunnerSlideJob(job: PlayableJobId): boolean {
  return JOB_LABELS_CN[job].lineage === 'gunner';
}

export function basicStyle(job: PlayableJobId) {
  return styles[JOB_LABELS_CN[job].lineage];
}

function isMagicalJob(job: PlayableJobId, rules: number = CURRENT_WEAPON_RULES): boolean {
  const family = JOB_LABELS_CN[job].lineage;
  return (
    family === 'mage' ||
    magicSchoolForRules(job, rules) ||
    ['asura', 'soul_bender', 'nen_master', 'kunoichi', 'mechanic'].includes(job)
  );
}

function gunnerDerivedReachV36(sub?: WeaponSubType): number {
  switch (sub) {
    case 'revolver':
      return 432;
    case 'musket':
      return 390;
    case 'hand_cannon':
      return 345;
    case 'bowgun':
      return 325;
    case 'auto_gun':
      return 290;
    default:
      return 345;
  }
}

function gunnerDerivedVfxV36(sub?: WeaponSubType): string {
  switch (sub) {
    case 'hand_cannon':
      return 'hand_fire_cannon';
    case 'musket':
      return 'hand_fire_musket';
    case 'bowgun':
      return 'hand_fire_bowgun';
    case 'revolver':
      return 'hand_fire_wheel';
    case 'auto_gun':
      return 'hand_fire_slide';
    default:
      return 'gun_shot';
  }
}

/** Deep-clone a skill timeline so per-cast adjustments NEVER mutate shared basicActions caches! */
export function cloneSkillForCast(skill: SkillDefinition): SkillDefinition {
  return {
    ...skill,
    command: [...skill.command],
    cancelFromBasicWindowTicks: skill.cancelFromBasicWindowTicks
      ? ([skill.cancelFromBasicWindowTicks[0], skill.cancelFromBasicWindowTicks[1]] as [number, number])
      : null,
    allowsBasicCancelOutTicks: skill.allowsBasicCancelOutTicks
      ? ([skill.allowsBasicCancelOutTicks[0], skill.allowsBasicCancelOutTicks[1]] as [number, number])
      : null,
    timeline: {
      ...skill.timeline,
      superArmorTicks: skill.timeline.superArmorTicks
        ? ([skill.timeline.superArmorTicks[0], skill.timeline.superArmorTicks[1]] as [number, number])
        : null,
      invulnTicks: skill.timeline.invulnTicks
        ? ([skill.timeline.invulnTicks[0], skill.timeline.invulnTicks[1]] as [number, number])
        : null,
      hits: skill.timeline.hits.map((h) => ({
        ...h,
        activeTicks: [h.activeTicks[0], h.activeTicks[1]] as [number, number],
        hitbox: {
          x: [h.hitbox.x[0], h.hitbox.x[1]] as [number, number],
          y: [h.hitbox.y[0], h.hitbox.y[1]] as [number, number],
          z: [h.hitbox.z[0], h.hitbox.z[1]] as [number, number],
        },
        launch: { ...h.launch },
        statusInflict: h.statusInflict ? { ...h.statusInflict } : null,
      })),
    },
  };
}

// A novice slash used to show three swings but supplied only two hit windows.
// Keep the saved timeline intact for older recordings.
const corrected = new WeakMap<SkillDefinition, SkillDefinition>();
export function tripleSlash(skill: SkillDefinition) {
  const cached = corrected.get(skill);
  if (cached) return cached;
  const [first, last] = skill.timeline.hits;
  const next: SkillDefinition = {
    ...skill,
    timeline: {
      ...skill.timeline,
      dashVelocityX: 255,
      hits: [
        { ...first, activeTicks: [4, 7], percentValue: 210 },
        { ...first, activeTicks: [13, 16], percentValue: 210 },
        { ...last, hitbox: { ...last.hitbox, x: [-34, 138] }, activeTicks: [22, 26], percentValue: 250 },
      ],
    },
  };
  corrected.set(skill, next);
  return next;
}

const extras = new Map<PlayableJobId, { air: SkillDefinition; ground: SkillDefinition }>();
const extrasV36 = new Map<PlayableJobId, { air: SkillDefinition; ground: SkillDefinition }>();
export function basicActions(job: PlayableJobId, rules: number = CURRENT_WEAPON_RULES) {
  const cache = rules >= 36 ? extrasV36 : extras;
  const known = cache.get(job);
  if (known) return known;
  const [groundName, airName, reach, speed, visual] = basicStyle(job);
  const family = JOB_LABELS_CN[job].lineage;
  const magical = isMagicalJob(job, rules);
  function make(air: boolean): SkillDefinition {
    const triple = !air && ['slayer', 'f_slayer', 'dark_knight'].includes(family);
    const beats = air ? [3] : triple ? [4, 13, 22] : [4, 12];
    const hits = beats.map((start, i): SkillHitEvent => {
      const last = i === beats.length - 1;
      return {
        activeTicks: [start, start + 3],
        hitbox: { x: [triple && last ? -34 : -6, reach], y: [-34, 34], z: [air ? -85 : 0, air ? 60 : 104] },
        damageMode: magical ? 'magical_percent' : 'physical_percent',
        percentValue: air ? 225 : triple ? 220 : 245,
        fixedValue: 0,
        basePoiseDamage: air ? 9 : 7,
        hitstopMult: 0.78,
        hitstunTicks: 17,
        launch: { x: last ? 112 : 42, y: 0, z: last && !air ? 225 : 0 },
        statusInflict: null,
        vfxType: visual,
      };
    });
    return {
      id: (air ? 'air_basic_' : 'step_basic_') + job,
      name: air ? airName : groundName,
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: air ? 'X' : 'Space',
      unlockLevel: air ? 1 : 8,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: air ? 0 : 22,
      cooldownSec: air ? 0 : 5,
      command: [],
      isBasicTraining: air,
      scalingMode: 'fixed',
      isGrab: false,
      buffEffect: null,
      cancelFromBasicWindowTicks: air ? null : [2, 10],
      allowsBasicCancelOutTicks: null,
      timeline: {
        totalTicks: air ? 17 : triple ? 34 : 24,
        invulnTicks: null,
        superArmorTicks: null,
        dashVelocityX: air ? Math.min(speed, 150) : triple ? 255 : speed,
        hits,
      },
    };
  }
  const pair = { air: make(true), ground: make(false) };
  cache.set(job, pair);
  return pair;
}

// =============================================================================
// V34 (WS-B B1 & B2) Derived Basic Actions (ALWAYS return fresh cast-safe clones!)
// =============================================================================

export type AirZArchetype = 'dive_slam' | 'eagle_stomp' | 'air_gun_fan' | 'mage_burst' | 'priest_slam';

export function getAirZArchetype(job: PlayableJobId): AirZArchetype {
  const family = JOB_LABELS_CN[job].lineage;
  if (family === 'slayer' || family === 'f_slayer' || family === 'dark_knight' || family === 'knight' || family === 'lancer') {
    return 'dive_slam';
  }
  if (family === 'fighter' || family === 'thief') {
    return 'eagle_stomp';
  }
  if (family === 'gunner') {
    return 'air_gun_fan';
  }
  if (family === 'mage') {
    return 'mage_burst';
  }
  return 'priest_slam';
}

export function maxAirAttacksForJob(job: PlayableJobId): number {
  if (job === 'weapon_master' || job === 'ranger' || job === 'spitfire') return 3;
  return 1;
}

/** V34 Air Basic (`air_basic_<job>`): scales with attack speed, explicit aerial flag, fresh clone per cast. */
export function airBasicActionV34(job: PlayableJobId, rules: number = CURRENT_WEAPON_RULES): SkillDefinition {
  const cloned = cloneSkillForCast(basicActions(job, rules).air);
  cloned.scalingMode = 'attack_speed';
  cloned.isAerial = true;
  cloned.allowsBasicCancelOutTicks = [4, 11];
  for (const h of cloned.timeline.hits) {
    h.canHitDowned = false;
  }
  return cloned;
}

/**
 * V34 Backstep Cutter (`backstep_attack_<job>`):
 * 0 MP, 0 CD, scales with attack speed, OTG z[-60, 56], y[-32, 32], bounce 95, cancel 4..11t.
 */
export function backstepAttackActionV34(
  job: PlayableJobId,
  rules: number = CURRENT_WEAPON_RULES,
  weaponSub?: WeaponSubType,
): SkillDefinition {
  const family = JOB_LABELS_CN[job].lineage;
  const magical = isMagicalJob(job, rules);
  const isSword = family === 'slayer' || family === 'f_slayer' || family === 'dark_knight';
  const isFighter = family === 'fighter' || family === 'thief';
  const isGunner = family === 'gunner';
  const gunnerReach = rules >= 36 && (job === 'launcher' || job === 'spitfire')
    ? Math.max(290, gunnerDerivedReachV36(weaponSub))
    : 290;
  const xRange: [number, number] = isSword
    ? [-12, 118]
    : isFighter
      ? [-10, 96]
      : isGunner
        ? [10, gunnerReach]
        : [0, 128];
  const vfx = isSword
    ? 'dash_slash'
    : isFighter
      ? 'punch'
      : isGunner
        ? (rules >= 36 && (job === 'launcher' || job === 'spitfire') ? gunnerDerivedVfxV36(weaponSub) : 'gun_shot')
        : family === 'mage'
          ? 'magic_orb'
          : 'slash_arc';
  const name = isSword ? '后跳斩' : isFighter ? '后跳低踢' : isGunner ? '后跳回射' : '后跳扫击';
  return {
    id: `backstep_attack_${job}`,
    name,
    canonicalRefId: '',
    referenceUse: 'original',
    slotKey: 'X',
    unlockLevel: 1,
    spCost: 0,
    cubeCost: 0,
    mpCostBase: 0,
    cooldownSec: 0,
    command: [],
    scalingMode: 'attack_speed',
    isBasicTraining: true,
    isAerial: true,
    isBackstepAttack: true,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: [4, 11],
    isGrab: false,
    buffEffect: null,
    timeline: {
      totalTicks: 14,
      superArmorTicks: null,
      invulnTicks: null,
      dashVelocityX: isGunner ? -40 : 0,
      hits: [
        {
          activeTicks: [4, 7],
          hitbox: { x: xRange, y: [-32, 32], z: [-60, 56] },
          damageMode: magical ? 'magical_percent' : 'physical_percent',
          percentValue: 205,
          fixedValue: 0,
          basePoiseDamage: 8,
          hitstopMult: 0.72,
          hitstunTicks: 18,
          launch: { x: 48, y: 0, z: 95 },
          downedLaunchZ: 95,
          canHitDowned: true,
          statusInflict: null,
          vfxType: vfx,
        },
      ],
    },
  };
}

/**
 * V34 Air Z (`air_z_<job>`): 4 family prototypes.
 * - dive_slam (Slayer/F-Slayer/DK/Knight/Lancer): Silver Light Fall, vz=-720, vx=90, SA, height-scaled landing wave.
 * - eagle_stomp (Fighter/Thief): Eagle Stomp, up to 3 stomps in one cast, bounce 340 on hit, knockdown on 3rd.
 * - air_gun_fan (Gunner): 3 diagonal downward fan shots, each lifts vz >= 135.
 * - mage_burst / priest_slam: diagonal burst or vertical hammer dive (vz=-640) + high-poise ground slam.
 */
export function airZActionV34(
  job: PlayableJobId,
  startZ: number,
  rules: number = CURRENT_WEAPON_RULES,
): SkillDefinition {
  const archetype = getAirZArchetype(job);
  const magical = isMagicalJob(job, rules);
  const damageMode: SkillHitEvent['damageMode'] = magical ? 'magical_percent' : 'physical_percent';

  if (archetype === 'dive_slam') {
    const scale = clamp(startZ / 110, 0.85, 1.35);
    return {
      id: `air_z_${job}`,
      name: JOB_LABELS_CN[job].lineage === 'lancer' ? '落枪猛击' : '银光落刃',
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: 'Z',
      unlockLevel: 1,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 24,
      cooldownSec: 3.5,
      command: [],
      scalingMode: 'fixed',
      isBasicTraining: false,
      isAerial: true,
      isAirZ: true,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: null,
      isGrab: false,
      buffEffect: null,
      timeline: {
        totalTicks: 60,
        superArmorTicks: [0, 60],
        invulnTicks: null,
        dashVelocityX: 90,
        hits: [
          // Hit 0: Airborne dive blade
          {
            activeTicks: [1, 55],
            hitbox: { x: [0, 88], y: [-28, 28], z: [-50, 70] },
            damageMode,
            percentValue: 220,
            fixedValue: 0,
            basePoiseDamage: 8,
            hitstopMult: 0.75,
            hitstunTicks: 18,
            launch: { x: 40, y: 0, z: 0 },
            canHitDowned: true,
            statusInflict: null,
            vfxType: 'air_z_dive',
          },
          // Hit 1: Landing shockwave (fired exclusively on ground impact tick z <= 0!)
          {
            activeTicks: [59, 60],
            hitbox: {
              x: [Math.round(-110 * scale), Math.round(130 * scale)],
              y: [Math.round(-68 * scale), Math.round(68 * scale)],
              z: [0, 54],
            },
            damageMode,
            percentValue: Math.round(420 * scale),
            fixedValue: 0,
            basePoiseDamage: Math.round(16 * scale),
            hitstopMult: 1.05,
            hitstunTicks: 22,
            launch: { x: 95, y: 0, z: 230 },
            downedLaunchZ: 230,
            canHitDowned: true,
            statusInflict: null,
            vfxType: 'air_z_impact',
          },
        ],
      },
    };
  }

  if (archetype === 'eagle_stomp') {
    return {
      id: `air_z_${job}`,
      name: JOB_LABELS_CN[job].lineage === 'thief' ? '俯冲踏击' : '鹰踏',
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: 'Z',
      unlockLevel: 1,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 20,
      cooldownSec: 3.5,
      command: [],
      scalingMode: 'attack_speed',
      isBasicTraining: false,
      isAerial: true,
      isAirZ: true,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: null,
      isGrab: false,
      buffEffect: null,
      timeline: {
        totalTicks: 16,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: 40,
        hits: [
          {
            activeTicks: [2, 6],
            hitbox: { x: [-18, 86], y: [-34, 34], z: [-70, 35] },
            damageMode,
            percentValue: 260,
            fixedValue: 0,
            basePoiseDamage: 10,
            hitstopMult: 0.8,
            hitstunTicks: 20,
            launch: { x: 32, y: 0, z: 0 },
            canHitDowned: true,
            statusInflict: null,
            vfxType: 'air_z_eagle_dive',
          },
        ],
      },
    };
  }

  if (archetype === 'air_gun_fan') {
    return {
      id: `air_z_${job}`,
      name: '空中扫射',
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: 'Z',
      unlockLevel: 1,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 24,
      cooldownSec: 3.5,
      command: [],
      scalingMode: 'attack_speed',
      isBasicTraining: false,
      isAerial: true,
      isAirZ: true,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: null,
      isGrab: false,
      buffEffect: null,
      timeline: {
        totalTicks: 20,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: -35,
        hits: [2, 7, 12].map((start) => ({
          activeTicks: [start, start + 2] as [number, number],
          hitbox: { x: [10, 310] as [number, number], y: [-46, 46] as [number, number], z: [-120, 40] as [number, number] },
          damageMode,
          percentValue: 185,
          fixedValue: 0,
          basePoiseDamage: 6,
          hitstopMult: 0.65,
          hitstunTicks: 16,
          launch: { x: 45, y: 0, z: 0 },
          canHitDowned: true,
          statusInflict: null,
          vfxType: 'air_z_gun_fan',
        })),
      },
    };
  }

  if (archetype === 'mage_burst') {
    return {
      id: `air_z_${job}`,
      name: '星爆空投',
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: 'Z',
      unlockLevel: 1,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 24,
      cooldownSec: 3.5,
      command: [],
      scalingMode: 'cast_speed',
      isBasicTraining: false,
      isAerial: true,
      isAirZ: true,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: null,
      isGrab: false,
      buffEffect: null,
      timeline: {
        totalTicks: 18,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: 0,
        hits: [
          {
            activeTicks: [4, 9],
            hitbox: { x: [20, 260], y: [-52, 52], z: [-130, 50] },
            damageMode: 'magical_percent',
            percentValue: 380,
            fixedValue: 0,
            basePoiseDamage: 12,
            hitstopMult: 0.85,
            hitstunTicks: 20,
            launch: { x: 80, y: 0, z: 160 },
            downedLaunchZ: 160,
            canHitDowned: true,
            statusInflict: null,
            vfxType: 'magic_orb',
          },
        ],
      },
    };
  }

  // priest_slam
  return {
    id: `air_z_${job}`,
    name: '落锤重击',
    canonicalRefId: '',
    referenceUse: 'original',
    slotKey: 'Z',
    unlockLevel: 1,
    spCost: 0,
    cubeCost: 0,
    mpCostBase: 24,
    cooldownSec: 3.5,
    command: [],
    scalingMode: 'fixed',
    isBasicTraining: false,
    isAerial: true,
    isAirZ: true,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: null,
    isGrab: false,
    buffEffect: null,
    timeline: {
      totalTicks: 60,
      superArmorTicks: [0, 60],
      invulnTicks: null,
      dashVelocityX: 50,
      hits: [
        {
          activeTicks: [1, 55],
          hitbox: { x: [0, 85], y: [-30, 30], z: [-50, 70] },
          damageMode,
          percentValue: 210,
          fixedValue: 0,
          basePoiseDamage: 10,
          hitstopMult: 0.85,
          hitstunTicks: 18,
          launch: { x: 40, y: 0, z: 0 },
          canHitDowned: true,
          statusInflict: null,
          vfxType: 'air_z_dive',
        },
        {
          activeTicks: [59, 60],
          hitbox: { x: [-95, 115], y: [-58, 58], z: [0, 60] },
          damageMode,
          percentValue: 410,
          fixedValue: 0,
          basePoiseDamage: 24,
          hitstopMult: 1.15,
          hitstunTicks: 24,
          launch: { x: 75, y: 0, z: 200 },
          downedLaunchZ: 200,
          canHitDowned: true,
          statusInflict: null,
          vfxType: 'air_z_impact',
        },
      ],
    },
  };
}

/**
 * V34 Dash Attack (`dash_attack_<job>`) & Gunner Slide:
 * Lv.1, 0 MP, 0 CD, inherits dash speed * msMult with 0.90/tick friction decay.
 */
export function dashAttackActionV34(
  job: PlayableJobId,
  rules: number = CURRENT_WEAPON_RULES,
  weaponSub?: WeaponSubType,
): SkillDefinition {
  const family = JOB_LABELS_CN[job].lineage;
  const magical = isMagicalJob(job, rules);
  const damageMode: SkillHitEvent['damageMode'] = magical ? 'magical_percent' : 'physical_percent';

  if (family === 'gunner') {
    const v36GunSlide = rules >= 36 && (job === 'launcher' || job === 'spitfire');
    const slideShotReach = gunnerDerivedReachV36(weaponSub);
    const slideShotVfx = gunnerDerivedVfxV36(weaponSub);
    return {
      id: `dash_attack_${job}`,
      name: '滑铲',
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: 'X',
      unlockLevel: 1,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 0,
      cooldownSec: 0,
      command: [],
      scalingMode: 'attack_speed',
      isBasicTraining: true,
      isDashAttack: true,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: [4, 14],
      isGrab: false,
      buffEffect: null,
      timeline: {
        totalTicks: 22,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: 0, // driven by dashSlideVx * 0.90/tick
        hits: [
          {
            activeTicks: [4, 13],
            hitbox: { x: [0, v36GunSlide ? slideShotReach : 96], y: [-28, 28], z: [0, v36GunSlide ? 96 : 34] },
            damageMode,
            percentValue: 235,
            fixedValue: 0,
            basePoiseDamage: 9,
            hitstopMult: 0.8,
            hitstunTicks: 20,
            launch: { x: 70, y: 0, z: 260 },
            downedLaunchZ: 150,
            canHitDowned: true,
            statusInflict: null,
            vfxType: v36GunSlide ? slideShotVfx : 'slide_friction',
          },
        ],
      },
    };
  }

  const isPriest = family === 'priest';
  const isFighter = family === 'fighter';
  const isMage = family === 'mage';
  const xRange: [number, number] = isFighter ? [0, 108] : isPriest ? [0, 118] : isMage ? [0, 136] : [0, 128];
  const yRange: [number, number] = isPriest ? [-34, 34] : isFighter ? [-30, 30] : [-32, 32];
  const zRange: [number, number] = isFighter ? [0, 80] : isPriest ? [0, 92] : [0, 88];
  const totalTicks = isFighter ? 18 : isPriest ? 22 : 20;
  const activeEnd = isPriest ? 10 : isFighter ? 8 : 9;
  const name = isPriest ? '冲锋肩撞' : isFighter ? '疾步低拳' : isMage ? '滑步鞭击' : '前冲滑斩';
  const vfx = isFighter ? 'punch' : isMage ? 'magic_orb' : 'dash_slash';

  return {
    id: `dash_attack_${job}`,
    name,
    canonicalRefId: '',
    referenceUse: 'original',
    slotKey: 'X',
    unlockLevel: 1,
    spCost: 0,
    cubeCost: 0,
    mpCostBase: 0,
    cooldownSec: 0,
    command: [],
    scalingMode: 'attack_speed',
    isBasicTraining: true,
    isDashAttack: true,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: [4, 12],
    isGrab: false,
    buffEffect: null,
    timeline: {
      totalTicks,
      superArmorTicks: isPriest ? [3, 9] : null,
      invulnTicks: null,
      dashVelocityX: 0, // driven by dashSlideVx * 0.90/tick
      hits: [
        {
          activeTicks: [4, activeEnd],
          hitbox: { x: xRange, y: yRange, z: zRange },
          damageMode,
          percentValue: 255,
          fixedValue: 0,
          basePoiseDamage: isPriest ? 12 : 8,
          hitstopMult: 0.85,
          hitstunTicks: 19,
          launch: { x: 96, y: 0, z: 0 },
          canHitDowned: false,
          isHighBasic: true,
          statusInflict: null,
          vfxType: vfx,
        },
      ],
    },
  };
}

// =============================================================================
// V34 (WS-B B2) 4-Step Basic Combo Progression Across 5 Weapon Weight Tiers
// =============================================================================

export type WeaponComboTier = 'light' | 'medium' | 'heavy' | 'polearm' | 'ranged';

const LIGHT_WEAPONS = new Set<string>([
  'lightsabre',
  'dagger',
  'twin_blade',
  'boxing_glove',
  'knuckle',
  'claw',
  'chakra_weapon',
]);
const HEAVY_WEAPONS = new Set<string>(['zanbato', 'bludgeon', 'gauntlet', 'battle_axe', 'totem', 'staff']);
const POLEARM_WEAPONS = new Set<string>(['spear', 'pole', 'long_lance', 'halberd']);
const RANGED_WEAPONS = new Set<string>(['revolver', 'auto_gun', 'musket', 'bowgun', 'hand_cannon', 'rosary']);

export function classifyWeaponComboTier(sub: WeaponSubType): WeaponComboTier {
  if (LIGHT_WEAPONS.has(sub)) return 'light';
  if (HEAVY_WEAPONS.has(sub)) return 'heavy';
  if (POLEARM_WEAPONS.has(sub)) return 'polearm';
  if (RANGED_WEAPONS.has(sub)) return 'ranged';
  return 'medium';
}

interface ComboStepSpec {
  stepMoveBonus: number;
  reachMult: number;
  powerMult: number;
  durationDelta: number;
  cancelTail: number;
  launchX: number;
  launchZ: number;
}

const COMBO_TIERS: Record<WeaponComboTier, readonly [ComboStepSpec, ComboStepSpec, ComboStepSpec, ComboStepSpec]> = {
  light: [
    { stepMoveBonus: 0, reachMult: 1.0, powerMult: 1.0, durationDelta: 0, cancelTail: 4, launchX: 40, launchZ: 0 },
    { stepMoveBonus: 18, reachMult: 1.05, powerMult: 1.06, durationDelta: -1, cancelTail: 4, launchX: 48, launchZ: 0 },
    { stepMoveBonus: 28, reachMult: 1.1, powerMult: 1.12, durationDelta: 0, cancelTail: 5, launchX: 60, launchZ: 0 },
    { stepMoveBonus: 42, reachMult: 1.16, powerMult: 1.24, durationDelta: 2, cancelTail: 6, launchX: 135, launchZ: 215 },
  ],
  medium: [
    { stepMoveBonus: 0, reachMult: 1.0, powerMult: 1.0, durationDelta: 0, cancelTail: 4, launchX: 45, launchZ: 0 },
    { stepMoveBonus: 16, reachMult: 1.06, powerMult: 1.08, durationDelta: 0, cancelTail: 4, launchX: 54, launchZ: 0 },
    { stepMoveBonus: 26, reachMult: 1.12, powerMult: 1.14, durationDelta: 1, cancelTail: 5, launchX: 66, launchZ: 0 },
    { stepMoveBonus: 36, reachMult: 1.18, powerMult: 1.26, durationDelta: 3, cancelTail: 6, launchX: 148, launchZ: 235 },
  ],
  heavy: [
    { stepMoveBonus: 0, reachMult: 1.0, powerMult: 1.0, durationDelta: 0, cancelTail: 4, launchX: 58, launchZ: 0 },
    { stepMoveBonus: 12, reachMult: 1.08, powerMult: 1.1, durationDelta: 1, cancelTail: 5, launchX: 72, launchZ: 0 },
    { stepMoveBonus: 20, reachMult: 1.14, powerMult: 1.18, durationDelta: 2, cancelTail: 5, launchX: 88, launchZ: 0 },
    { stepMoveBonus: 26, reachMult: 1.22, powerMult: 1.32, durationDelta: 4, cancelTail: 6, launchX: 175, launchZ: 265 },
  ],
  polearm: [
    { stepMoveBonus: 0, reachMult: 1.0, powerMult: 1.0, durationDelta: 0, cancelTail: 4, launchX: 50, launchZ: 0 },
    { stepMoveBonus: 20, reachMult: 1.1, powerMult: 1.08, durationDelta: 0, cancelTail: 4, launchX: 62, launchZ: 0 },
    { stepMoveBonus: 32, reachMult: 1.18, powerMult: 1.15, durationDelta: 1, cancelTail: 5, launchX: 74, launchZ: 0 },
    { stepMoveBonus: 44, reachMult: 1.25, powerMult: 1.28, durationDelta: 3, cancelTail: 6, launchX: 160, launchZ: 245 },
  ],
  ranged: [
    { stepMoveBonus: 0, reachMult: 1.0, powerMult: 1.0, durationDelta: 0, cancelTail: 4, launchX: 38, launchZ: 0 },
    { stepMoveBonus: 0, reachMult: 1.03, powerMult: 1.05, durationDelta: 0, cancelTail: 4, launchX: 46, launchZ: 0 },
    { stepMoveBonus: 0, reachMult: 1.06, powerMult: 1.12, durationDelta: 0, cancelTail: 5, launchX: 58, launchZ: 0 },
    { stepMoveBonus: -18, reachMult: 1.12, powerMult: 1.25, durationDelta: 2, cancelTail: 6, launchX: 155, launchZ: 165 },
  ],
};

/**
 * V34 (WS-B B1 & B2):
 * - Ground Z skills lacking a cancel-out window receive `allowsBasicCancelOutTicks: [5, 13]`.
 * - Standing X basic skills raise zMin to 26 (`isHighBasic: true, canHitDowned: false`) and apply
 *   the 4-step weapon-tier progression WITHOUT multiplying existing multi-hit X counts!
 * Always returns a fresh clone so shared skill definitions are NEVER mutated.
 */
export function applyBasicSkillAdjustmentsV34(
  skill: SkillDefinition,
  sub: WeaponSubType,
  comboStep: number,
  rules: WeaponRules,
): SkillDefinition {
  if (rules < 34 || isStudioTimeline(skill)) return skill;
  if (isDerivedBasicSkill(skill)) return cloneSkillForCast(skill);

  // Ground Z cancel-out patch for Slayer / T1-T2 / Voyage classes lacking cancel windows
  if (skill.slotKey === 'Z' && !skill.allowsBasicCancelOutTicks) {
    const cloned = cloneSkillForCast(skill);
    cloned.allowsBasicCancelOutTicks = [5, 13];
    return cloned;
  }

  if (skill.slotKey !== 'X' || skill.timeline.hits.length === 0) return skill;

  const cloned = cloneSkillForCast(skill);
  const tier = classifyWeaponComboTier(sub);
  const stepIdx = clamp(Math.floor(comboStep), 0, 3) as 0 | 1 | 2 | 3;
  const spec = COMBO_TIERS[tier][stepIdx];

  // Raise standing normal attack zMin to 26 so high standing basics miss downed hurtbox [0, 22].
  // Preserve existing hit count on multi-hit X skills (bz_basic_frenzy, auto_gun, boxing_glove, cross, tiger form)!
  const lastIdx = cloned.timeline.hits.length - 1;
  cloned.timeline.totalTicks = Math.max(10, cloned.timeline.totalTicks + spec.durationDelta);
  cloned.timeline.dashVelocityX = Math.max(
    tier === 'ranged' ? -60 : 0,
    cloned.timeline.dashVelocityX + spec.stepMoveBonus,
  );
  cloned.timeline.hits = cloned.timeline.hits.map((h, i) => {
    const isFinalBeat = i === lastIdx;
    const reachMax = Math.round(h.hitbox.x[1] * spec.reachMult);
    const zMin = Math.max(HIGH_BASIC_Z_MIN_V34, h.hitbox.z[0]);
    const zMax = Math.max(zMin + 24, h.hitbox.z[1]);
    return {
      ...h,
      hitbox: {
        ...h.hitbox,
        x: [h.hitbox.x[0], Math.max(h.hitbox.x[0] + 24, reachMax)] as [number, number],
        z: [zMin, zMax] as [number, number],
      },
      percentValue: h.percentValue > 0 ? Math.round(h.percentValue * spec.powerMult) : 0,
      fixedValue: h.fixedValue > 0 ? Math.round(h.fixedValue * spec.powerMult) : 0,
      launch:
        isFinalBeat && stepIdx === 3
          ? { x: Math.max(h.launch.x, spec.launchX), y: 0, z: Math.max(h.launch.z, spec.launchZ) }
          : { ...h.launch, x: Math.max(h.launch.x, spec.launchX) },
      isHighBasic: true,
      canHitDowned: false,
    };
  });

  const lastHit = cloned.timeline.hits[lastIdx]!;
  cloned.allowsBasicCancelOutTicks = [
    lastHit.activeTicks[0],
    Math.min(cloned.timeline.totalTicks - 1, lastHit.activeTicks[1] + spec.cancelTail),
  ];
  return cloned;
}

// =============================================================================
// V35 (Wave B1) Monk Independent Ducking / Swaying Stance 4-Way Branches
// Always returns fresh cast-safe clones without touching 14-slot classPacks!
// =============================================================================

export type MonkStanceBranch = 'straight' | 'upper' | 'body_blow' | 'chopper';

export function monkStanceBranchActionV35(branch: MonkStanceBranch): SkillDefinition {
  if (branch === 'straight') {
    return {
      id: 'monk_stance_straight',
      name: '俯冲刺拳',
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: 'X',
      unlockLevel: 1,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 0,
      cooldownSec: 1.5,
      command: [],
      scalingMode: 'attack_speed',
      isBasicTraining: false,
      isGrab: false,
      buffEffect: null,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: [5, 13],
      timeline: {
        totalTicks: 18,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: 260,
        hits: [
          {
            activeTicks: [4, 8],
            hitbox: { x: [0, 172], y: [-32, 32], z: [0, 88] },
            damageMode: 'physical_percent',
            percentValue: 340,
            fixedValue: 0,
            basePoiseDamage: 12,
            hitstopMult: 0.95,
            hitstunTicks: 22,
            launch: { x: 145, y: 0, z: 0 },
            canHitDowned: false,
            statusInflict: null,
            vfxType: 'monk_duck_sway_trail',
          },
        ],
      },
    };
  }
  if (branch === 'upper') {
    return {
      id: 'monk_stance_upper',
      name: '俯冲翔拳',
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: 'Z',
      unlockLevel: 1,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 0,
      cooldownSec: 2.0,
      command: [],
      scalingMode: 'attack_speed',
      isBasicTraining: false,
      isGrab: false,
      buffEffect: null,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: [5, 13],
      timeline: {
        totalTicks: 18,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: 120,
        hits: [
          {
            activeTicks: [4, 8],
            hitbox: { x: [0, 126], y: [-34, 34], z: [0, 120] },
            damageMode: 'physical_percent',
            percentValue: 295,
            fixedValue: 0,
            basePoiseDamage: 11,
            hitstopMult: 0.85,
            hitstunTicks: 20,
            launch: { x: 60, y: 0, z: 430 },
            downedLaunchZ: 220,
            canHitDowned: true,
            statusInflict: null,
            vfxType: 'monk_duck_sway_trail',
          },
        ],
      },
    };
  }
  if (branch === 'body_blow') {
    return {
      id: 'monk_stance_body_blow',
      name: '俯冲腹拳',
      canonicalRefId: '',
      referenceUse: 'original',
      slotKey: 'A',
      unlockLevel: 1,
      spCost: 0,
      cubeCost: 0,
      mpCostBase: 0,
      cooldownSec: 2.5,
      command: [],
      scalingMode: 'attack_speed',
      isBasicTraining: false,
      isGrab: false,
      buffEffect: null,
      cancelFromBasicWindowTicks: null,
      allowsBasicCancelOutTicks: [5, 13],
      timeline: {
        totalTicks: 19,
        superArmorTicks: null,
        invulnTicks: null,
        dashVelocityX: 150,
        hits: [
          {
            activeTicks: [4, 8],
            hitbox: { x: [0, 118], y: [-32, 32], z: [0, 88] },
            damageMode: 'physical_percent',
            percentValue: 320,
            fixedValue: 0,
            basePoiseDamage: 14,
            hitstopMult: 1.0,
            hitstunTicks: 32,
            launch: { x: 40, y: 0, z: 0 },
            canHitDowned: false,
            statusInflict: {
              type: 'stun',
              chance: 0.85,
              basePower: 0,
            },
            vfxType: 'monk_duck_sway_trail',
          },
        ],
      },
    };
  }
  // chopper (S): Super Armor ground slam OTG
  return {
    id: 'monk_stance_chopper',
    name: '碎地拳',
    canonicalRefId: '',
    referenceUse: 'original',
    slotKey: 'S',
    unlockLevel: 1,
    spCost: 0,
    cubeCost: 0,
    mpCostBase: 0,
    cooldownSec: 3.0,
    command: [],
    scalingMode: 'attack_speed',
    isBasicTraining: false,
    isGrab: false,
    buffEffect: null,
    cancelFromBasicWindowTicks: null,
    allowsBasicCancelOutTicks: [6, 15],
    timeline: {
      totalTicks: 22,
      superArmorTicks: [2, 14],
      invulnTicks: null,
      dashVelocityX: 140,
      hits: [
        {
          activeTicks: [6, 11],
          hitbox: { x: [0, 146], y: [-48, 48], z: [0, 74] },
          damageMode: 'physical_percent',
          percentValue: 390,
          fixedValue: 0,
          basePoiseDamage: 18,
          hitstopMult: 1.1,
          hitstunTicks: 24,
          launch: { x: 85, y: 0, z: 240 },
          downedLaunchZ: 210,
          canHitDowned: true,
          statusInflict: null,
          vfxType: 'monk_duck_sway_trail',
        },
      ],
    },
  };
}

// Space falls back to the shared opener after registered commands. Reuse an
// existing three-hit skill by ID, including its cooldown and investments.
export function groundAction(job: PlayableJobId, skills: SkillDefinition[], level: number, rules: WeaponRules) {
  if (rules < 24 || level < 8) return;
  return skills.find((s) => s.id === 'wm_triple_slash' || s.id === 'nv_triple_slash') ?? basicActions(job, rules).ground;
}
export function openingSkills(
  job: PlayableJobId,
  level: number,
  available: SkillDefinition[],
  novice: SkillDefinition[],
  rules: WeaponRules,
) {
  if (rules < 24) return available;
  if (job !== 'slayer_novice' && job !== 'weapon_master' && job !== 'berserker') return available;
  const list = available.map((s) => (s.id === 'nv_triple_slash' ? tripleSlash(s) : s));
  if (!list.some((s) => s.slotKey === 'X')) list.unshift(novice.find((s) => s.slotKey === 'X')!);
  if (job === 'weapon_master' && level >= 8 && !list.some((s) => s.slotKey === 'D'))
    list.push(tripleSlash(novice.find((s) => s.id === 'nv_triple_slash')!));
  return list;
}
