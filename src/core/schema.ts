import { isVoyage, type VoyageId } from './voyages';
import { z } from 'zod';
import type { SkillFormSpec, SkillFormSpecV36 } from './skillPrimitives';
import type {
  AccessoryDefinition,
  ClassSkillPack,
  TargetDefinition,
  WeaponDefinition,
} from './types';

const ElementEnum = z.enum(['fire', 'ice', 'light', 'dark']);
const RaceEnum = z.enum([
  'humanoid',
  'beast',
  'undead',
  'demon',
  'spirit',
  'dragon',
  'machine',
  'insect',
  'structure',
]);
const StatusEnum = z.enum([
  'bleeding',
  'poison',
  'burn',
  'electrocution',
  'freeze',
  'stun',
  'petrify',
  'sleep',
  'immobilize',
  'blind',
  'slow',
  'curse',
  'confusion',
]);

const BaseClassIdSchema = z.enum([
  'weapon_master',
  'berserker',
  'asura',
  'soul_bender',
  'striker',
  'nen_master',
  'brawler',
  'grappler',
  'ranger',
  'launcher',
  'mechanic',
  'spitfire',
  'elementalist',
  'summoner',
  'battle_mage',
  'witch',
  'monk',
  'crusader',
  'exorcist',
  'avenger',
  'sword_master',
  'vagabond',
  'demon_slayer',
  'rogue',
  'kunoichi',
  'dark_knight',
  'vanguard',
  'elven_knight',
]);

const Vec3Schema = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});

const RelativeHitboxSchema = z.object({
  x: z.tuple([z.number(), z.number()]),
  y: z.tuple([z.number(), z.number()]),
  z: z.tuple([z.number(), z.number()]),
});

export const WeaponDefinitionSchema = z.object({
  id: z.string().min(1),
  canonicalItemId: z.number().int().positive().nullable(),
  canonicalMappingMode: z.enum(['exact', 'archetype_prototype', 'type_reference', 'rarity_variant', 'original']).optional(),
  name: z.string().min(1),
  weaponTypeCode: z.string().min(1),
  weaponSubType: z.enum([
    'short_sword',
    'katana',
    'bludgeon',
    'zanbato',
    'lightsabre',
    'boxing_glove',
    'knuckle',
    'claw',
    'gauntlet',
    'tonfa',
    'revolver',
    'hand_cannon',
    'auto_gun',
    'musket',
    'bowgun',
    'staff',
    'rod',
    'spear',
    'pole',
    'broomstick',
    'totem',
    'cross',
    'rosary',
    'battle_axe',
    'scythe',
    'dagger',
    'twin_blade',
    'chakra_weapon',
    'long_lance',
    'halberd',
    'cane','sun_lance','shade_lance','long_sabre','court_blade','maul_blade','flux_blade',
    'harp_bow','pulley_bow','heavy_bow','spirit_bow','lattice_bow','anchor',
  ]),
  weaponSubTypeCn: z.string().min(1),
  rarity: z.enum(['common', 'uncommon', 'rare', 'unique', 'legendary', 'epic']),
  levelReq: z.number().int().min(1).max(85),
  baseStats: z.object({
    physAtk: z.number().nonnegative(),
    magAtk: z.number().nonnegative(),
    indepAtk: z.number().nonnegative(),
    str: z.number(),
    int: z.number(),
    physCritPct: z.number(),
    magCritPct: z.number(),
  }),
  speedTierCn: z.string(),
  attackSpeedPct: z.number(),
  castSpeedPct: z.number(),
  physCdPct: z.number(),
  physMpPct: z.number(),
  magCdPct: z.number(),
  magMpPct: z.number(),
  baseHitstopTicks: z.number().int().min(0).max(14),
  hitstunBonusPct: z.number(),
  poiseFactor: z.number().positive(),
  yRangeBonusPct: z.number(),
  innateElement: ElementEnum.nullable(),
  requiresLightsabreMastery: z.boolean(),
  modifiers: z.object({
    bonusWhiteDamage: z
      .array(
        z.object({
          valuePct: z.number().positive(),
          element: z.union([ElementEnum, z.literal('inherit')]),
          label: z.string(),
        })
      )
      .optional(),
    fireDamageBonus: z.number().optional(),
    iceDamageBonus: z.number().optional(),
    lightDamageBonus: z.number().optional(),
    darkDamageBonus: z.number().optional(),
    bleedProcChance: z.number().min(0).max(1).optional(),
    meteorProcChance: z.number().min(0).max(1).optional(),
    stunProcChance: z.number().min(0).max(1).optional(),
    freezeProcChance: z.number().min(0).max(1).optional(),
    electrocuteProcChance: z.number().min(0).max(1).optional(),
    skillAttackMultipliers: z.array(z.number()).optional(),
    finalDamagePct: z.number().optional(),
    dynamicPrimaryYellowPerEmptySlotPct: z.number().optional(),
    dynamicPrimaryYellowMaxPct: z.number().optional(),
  }),
  visual: z.object({
    style: z.string(),
    bladeColor: z.string(),
    hiltColor: z.string(),
    trailColor: z.string(),
    lengthPx: z.number().positive(),
  }),
  summary: z.string(),
}).refine(w => (w.canonicalItemId === null) === (w.canonicalMappingMode === 'original'), {message:'Only original weapons omit a reference item ID'});

export const AccessoryDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slot: z.string(),
  rarity: z.string(),
  counterBaseAtkBonusPct: z.number().optional(),
  basicTrainingMultiplier: z.number().optional(),
  cooldownReductionPct: z.number().optional(),
  primaryYellowPct: z.number().optional(),
  extraYellowPct: z.number().optional(),
  elementalWhitePct: z.number().optional(),
  summary: z.string(),
});

export const WeaponCatalogSchema = z.object({
  weapons: z.array(WeaponDefinitionSchema).min(1),
  accessories: z.array(AccessoryDefinitionSchema),
});

const SkillHitEventSchema = z.object({
  activeTicks: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
  hitbox: RelativeHitboxSchema,
  damageMode: z.enum(['physical_percent', 'magical_percent', 'physical_fixed', 'magical_fixed']),
  percentValue: z.number().nonnegative(),
  fixedValue: z.number().nonnegative(),
  basePoiseDamage: z.number().nonnegative(),
  hitstopMult: z.number().nonnegative(),
  hitstunTicks: z.number().int().nonnegative(),
  launch: Vec3Schema.or(z.object({ vx: z.number(), vy: z.number(), vz: z.number() }).transform((v) => ({ x: v.vx, y: v.vy, z: v.vz }))),
  statusInflict: z
    .object({
      type: StatusEnum,
      chance: z.number().min(0).max(1),
      basePower: z.number().nonnegative(),
      durationTicks: z.number().int().positive().optional(),
    })
    .nullable(),
  vfxType: z.string(),
});

export const SkillDefinitionSchema = z.object({
  id: z.string().min(1),
  canonicalRefId: z.string().min(8),
  referenceUse: z.enum(['passive_basis','original']).optional(),
  name: z.string().min(1),
  slotKey: z.string().min(1),
  unlockLevel: z.number().int().min(1).max(100),
  spCost: z.number().int().nonnegative(),
  cubeCost: z.number().int().nonnegative(),
  mpCostBase: z.number().nonnegative(),
  cooldownSec: z.number().nonnegative(),
  command: z.array(z.enum(['Forward', 'Back', 'Up', 'Down', 'X', 'Z', 'C', 'Space'])),
  scalingMode: z.enum(['attack_speed', 'cast_speed', 'fixed']),
  isBasicTraining: z.boolean(),
  cancelFromBasicWindowTicks: z.tuple([z.number().int(), z.number().int()]).nullable(),
  allowsBasicCancelOutTicks: z.tuple([z.number().int(), z.number().int()]).nullable(),
  isGrab: z.boolean(),
  warpGrabRangePx: z.number().positive().optional(),
  hpCostPct: z.number().min(0).max(50).optional(),
  weaponStyleNote: z.string().optional(),
  isAerial: z.boolean().optional(),
  minWeaponRules: z.number().int().min(1).max(36).optional(),
  skillOrigin: z.enum(['core14', 'v36_active', 'steal', 'universal', 'passive']).optional(),
  defaultHotbarPage: z.union([z.literal(0), z.literal(1), z.literal('manual_only')]).optional(),
  defaultHotbarSlot: z.enum(['A', 'S', 'D', 'F', 'G', 'H', 'Q', 'W', 'E', 'R', 'T', 'Y']).optional(),
  assignableToHotbar: z.boolean().optional(),
  behaviorTemplateId: z.string().min(1).optional(),
  displayName: z.string().min(1).optional(),
  skillAliases: z.array(z.string().min(1)).optional(),
  originJobId: BaseClassIdSchema.optional(),
  airCast: z
    .object({
      mode: z.enum(['ground_only', 'air_only', 'both']),
      minZ: z.number().nonnegative().optional(),
      maxPerJump: z.number().int().positive().optional(),
      hoverGravityMult: z.number().nonnegative().optional(),
      maxHoverTicks: z.number().int().nonnegative().optional(),
      recoilVz: z.number().optional(),
      recoilVx: z.number().optional(),
      landingCancel: z.boolean().optional(),
      requiresBuff: z.string().min(1).optional(),
      landingBehavior: z.enum(['cancel', 'continue_on_ground']).optional(),
      airOnlyOverride: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
  secondaryTrigger: z
    .union([
      z.object({
        windowTicks: z.number().int().positive(),
        altTriggerKey: z.string().min(1).optional(),
        damageMult: z.number().positive().optional(),
        vfxType: z.string().min(1).optional(),
        label: z.string().min(1).optional(),
      }),
      z.object({
        id: z.string().min(1),
        triggerKey: z.enum(['same_slot', 'attack', 'skill_z', 'space', 'slot_override']),
        altTriggerKey: z.enum(['same_slot', 'attack', 'skill_z', 'space']).optional(),
        overrideSlotKey: z.string().min(1).optional(),
        overrideSkillId: z.string().min(1).optional(),
        windowTicks: z.tuple([z.number().int().nonnegative(), z.number().int().positive()]),
        autoTriggerOnExpire: z.boolean(),
        allowAutoTimedFinishInReplay: z.boolean().optional(),
        allowDuringOtherAction: z.boolean(),
        maxTriggers: z.number().int().positive().optional(),
        refreshWindowOnTrigger: z.boolean().optional(),
        bindEntityKind: z.enum(['none', 'projectile', 'field', 'enemy_mark']).optional(),
        bindFieldDedupeKeys: z.array(z.string().min(1)).optional(),
        effect: z.enum([
          'detonate_fields',
          'detonate_mark',
          'fire_volley',
          'teleport_to_entity',
          'toggle_entity_state',
          'replay_burst_all',
          'cast_followup_skill',
        ]),
        detonateRadiusPx: z.number().positive().optional(),
        detonateDamageMult: z.number().positive().optional(),
        teleportOffsetX: z.number().optional(),
        vfxType: z.string().min(1).optional(),
        hudHintText: z.string().min(1).optional(),
      }),
    ])
    .optional(),
  buffEffect: z
    .object({
      id: z.string(),
      name: z.string(),
      durationSec: z.number().positive(),
      strBonus: z.number().optional(),
      intBonus: z.number().optional(),
      attackSpeedPct: z.number().optional(),
      moveSpeedPct: z.number().optional(),
      skillAttackPct: z.number().optional(),
      physCritPct: z.number().optional(),
      magCritPct: z.number().optional(),
      bleedingTargetBonusPct: z.number().optional(),
      statusTargetBonusPct: z.partialRecord(StatusEnum, z.number()).optional(),
    })
    .nullable(),
  talismanOverride: z
    .object({
      id: z.string(),
      name: z.string(),
      rangeMult: z.number().positive(),
      extraEchoRatio: z.number().nonnegative(),
      echoDelayTicks: z.number().int().nonnegative(),
    })
    .optional(),
  timeline: z.object({
    totalTicks: z.number().int().positive(),
    superArmorTicks: z.tuple([z.number().int(), z.number().int()]).nullable(),
    invulnTicks: z.tuple([z.number().int(), z.number().int()]).nullable(),
    dashVelocityX: z.number(),
    hits: z.array(SkillHitEventSchema),
  }),
  formSpec: z
    .custom<SkillFormSpec | SkillFormSpecV36>(
      (v) => v === undefined || (typeof v === 'object' && v !== null && !Array.isArray(v)),
      { message: 'formSpec must be a SkillFormSpec or SkillFormSpecV36 object' },
    )
    .optional(),
});

export const ClassSkillPackSchema = z.object({
  classId: BaseClassIdSchema.or(z.custom<VoyageId>(v=>typeof v==='string' && isVoyage(v))),
  classNameCn: z.string().min(1),
  awakeningTitles: z.array(z.string()).length(3),
  armorMastery: z.enum(['cloth', 'leather', 'light', 'heavy', 'plate']),
  canUseLightsabre: z.boolean(),
  baseStats: z.object({
    maxHp: z.number().positive(),
    maxMp: z.number().positive(),
    str: z.number().positive(),
    int: z.number().positive(),
    physAtkBase: z.number().positive(),
    magAtkBase: z.number().positive(),
    indepAtkBase: z.number().positive(),
    physCritPct: z.number().nonnegative(),
    magCritPct: z.number().nonnegative(),
    elemStats: z.object({
      fire: z.number(),
      ice: z.number(),
      light: z.number(),
      dark: z.number(),
    }),
    weaponMasteryBonusPct: z.number().nonnegative(),
  }),
  skills: z.array(SkillDefinitionSchema).min(12),
});

export const TargetDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  shortName: z.string().min(1),
  tier: z.enum(['normal', 'apc', 'boss']),
  level: z.number().int().min(1).max(100),
  race: RaceEnum,
  hpBars: z.number().int().positive(),
  maxHp: z.number().positive(),
  defense: z.number().nonnegative(),
  hitRecovery: z.number().nonnegative(),
  weight: z.number().positive(),
  anchored: z.boolean(),
  hasProtectionSystem: z.boolean(),
  toughnessMax: z.number().positive(),
  groggyDurationSec: z.number().positive(),
  groggyRefillLockSec: z.number().positive(),
  berserkThreshold: z.number().positive(),
  elemResist: z.object({
    fire: z.number(),
    ice: z.number(),
    light: z.number(),
    dark: z.number(),
  }),
  statusResist: z.number(),
  statusResistByType: z.partialRecord(StatusEnum, z.number()).optional(),
  hurtboxHalfW: z.number().positive(),
  hurtboxHalfY: z.number().positive(),
  hurtboxHeight: z.number().positive(),
  moveSpeedX: z.number().nonnegative(),
  moveSpeedY: z.number().nonnegative(),
  aiArchetype: z.enum(['goblin_flanker', 'mirror_slayer_apc', 'ferman_boss']),
  summary: z.string(),
});

export const DojoTargetPackSchema = z.object({
  targets: z.array(TargetDefinitionSchema).min(3),
});

export function validateWeaponCatalog(raw: unknown): {
  weapons: WeaponDefinition[];
  accessories: AccessoryDefinition[];
} {
  return WeaponCatalogSchema.parse(raw) as {
    weapons: WeaponDefinition[];
    accessories: AccessoryDefinition[];
  };
}

export function validateClassSkillPack(raw: unknown): ClassSkillPack {
  return ClassSkillPackSchema.parse(raw) as unknown as ClassSkillPack;
}

export function validateDojoTargets(raw: unknown): TargetDefinition[] {
  return DojoTargetPackSchema.parse(raw).targets as TargetDefinition[];
}

export const SkillPackExtensionSchema = z.object({
  classId: z.string().min(1),
  minWeaponRules: z.literal(36),
  extraSkills: z.array(
    SkillDefinitionSchema.refine((s) => (s.minWeaponRules ?? 36) === 36, {
      message: 'V36 extension skills must declare minWeaponRules === 36',
    }),
  ),
});

export function validateSkillPackExtension(raw: unknown): import('./skillRoster').SkillPackExtension {
  return SkillPackExtensionSchema.parse(raw) as unknown as import('./skillRoster').SkillPackExtension;
}
