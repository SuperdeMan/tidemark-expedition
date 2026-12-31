import { voyages, withVoyages } from '@core/voyages';
import type { OwnedGearInstance } from '@core/progression';
import { weaponIdentity } from '@core/weaponIdentity';
import { expeditionIcons } from '@core/expeditionGear';
import accessorySheets from '@data/art/accessory-sheets.json';
import { isTypedShengyao } from '@core/antonEquipment';
import { elementalEchoes } from '@core/abyssWeapons';
import { wishWeapons } from '@core/wishWeapons';
import { HARBOR_GEAR, GROWTH_GEAR, startingWeapons, forestWeapons, fieldWeapons, isHarborGear } from '@core/harborWorkshop';
import { ALBERT_STEAL_POOL } from '@core/albertSteal';
import { optionById } from '@core/skillOptions';
import { relicById } from '@core/relics';
import {cutSteel,progressionWidth,namedFit,trainingGrip} from './silhouettes';
import paintedGrips from '@data/art/weapon-picture-grips.json';
import identities from '@data/art/identity-sockets.json';
import skillIcons from '@data/art/v36-skill-icons.json';
import {extraIconIds} from './skillAtlas';
import { awakeningTier } from '@core/awakening';
import type { ClassId, SkillDefinition, WeaponSubType } from '@core/types';
import type { DungeonDefinition, DungeonRoomDef } from '@core/m1Data';

export type ArtJob = ClassId | 'slayer_novice';
export type Motion = 'blade' | 'heavy' | 'gun' | 'magic' | 'pole' | 'fist' | 'shield';
export const BRUSHES = [
  'slash',
  'cross',
  'storm',
  'nova',
  'bullet',
  'muzzle',
  'laser',
  'burst',
  'brand',
  'lightning',
  'shards',
  'guard',
  'meteor',
  'vortex',
  'pillar',
  'summon',
] as const;
export type Brush = (typeof BRUSHES)[number];
export const SCENERY = [
  'cart',
  'arch',
  'shrine',
  'throne',
  'crates',
  'supply',
  'obelisk',
  'banner',
  'portal',
  'robot',
  'drone',
  'altar',
  'leaf-shield',
  'spirit-fox',
  'spellbook',
  'cartridge',
  'kiln-mine',
  'totem-light',
] as const;
// Training uses a fixed backdrop. Only held props, pets and summoned units
// are placed in front of it. Dungeon gates and furnishings stay in SCENERY.
export const DOJO_SCENERY = [
  'robot', 'drone', 'kiln-mine', 'spirit-fox', 'leaf-shield', 'spellbook', 'cartridge',
] as const satisfies readonly (typeof SCENERY)[number][];

export const ART_JOBS: Record<ArtJob, { motion: Motion; color: number; signature: Brush }> = {
  slayer_novice: { motion: 'blade', color: 0xe4b476, signature: 'slash' },
  ...withVoyages<{motion:Motion;color:number;signature:Brush}>({
  ranger: { motion: 'gun', color: 0xffdb89, signature: 'bullet' },
  launcher: { motion: 'gun', color: 0xff9965, signature: 'laser' },
  weapon_master: { motion: 'blade', color: 0x8fd9df, signature: 'cross' },
  berserker: { motion: 'blade', color: 0xed8b77, signature: 'pillar' },
  soul_bender: { motion: 'blade', color: 0xb79de6, signature: 'brand' },
  asura: { motion: 'blade', color: 0xd3bb80, signature: 'nova' },
  striker: { motion: 'fist', color: 0xffa25f, signature: 'burst' },
  nen_master: { motion: 'fist', color: 0x8ff1ce, signature: 'lightning' },
  brawler: { motion: 'fist', color: 0xb7e56a, signature: 'brand' },
  grappler: { motion: 'fist', color: 0xdfb180, signature: 'storm' },
  mechanic: { motion: 'gun', color: 0x94e3ea, signature: 'summon' },
  spitfire: { motion: 'gun', color: 0xffb779, signature: 'burst' },
  elementalist: { motion: 'magic', color: 0xc3abff, signature: 'meteor' },
  summoner: { motion: 'magic', color: 0xaee9a6, signature: 'summon' },
  battle_mage: { motion: 'pole', color: 0xf4c481, signature: 'cross' },
  witch: { motion: 'magic', color: 0xbdabf9, signature: 'vortex' },
  monk: { motion: 'fist', color: 0x8cc7ff, signature: 'storm' },
  crusader: { motion: 'heavy', color: 0xffe3a1, signature: 'guard' },
  exorcist: { motion: 'heavy', color: 0xe6bb84, signature: 'summon' },
  avenger: { motion: 'heavy', color: 0xc18fe9, signature: 'brand' },
  sword_master: { motion: 'blade', color: 0xabb8fc, signature: 'slash' },
  vagabond: { motion: 'blade', color: 0xfcafba, signature: 'storm' },
  demon_slayer: { motion: 'blade', color: 0xff957d, signature: 'cross' },
  dark_knight: { motion: 'blade', color: 0xd193d8, signature: 'brand' },
  rogue: { motion: 'blade', color: 0xbcd5ee, signature: 'cross' },
  kunoichi: { motion: 'blade', color: 0xffbb75, signature: 'pillar' },
  vanguard: { motion: 'pole', color: 0xe9a879, signature: 'laser' },
  elven_knight: { motion: 'shield', color: 0xa6e0aa, signature: 'guard' },
  },(rig,id)=>({...rig,color:voyages[id].color})),
};
export const WEAPON_ART: Record<WeaponSubType, string> = {
  cane:'relic_regent',sun_lance:'relic_sun_rush',shade_lance:'relic_night_rush',
  long_sabre:'relic_swell',court_blade:'relic_rose',maul_blade:'relic_breaker',flux_blade:'relic_generator',
  harp_bow:'relic_lyre',pulley_bow:'relic_pulley',heavy_bow:'relic_windlass',spirit_bow:'relic_orchid',
  lattice_bow:'relic_magnet',anchor:'relic_moor',
  boxing_glove: 'epic_wpn_bates_glove_55',
  knuckle: 'epic_wpn_nen_knuckle_85',
  claw: 'epic_wpn_brawler_claw_85',
  gauntlet: 'epic_wpn_grappler_gauntlet_85',
  revolver: 'epic_wpn_ranger_fate_55',
  hand_cannon: 'epic_wpn_launcher_cannon_85',
  auto_gun: 'epic_wpn_mechanic_autogun_85',
  bowgun: 'epic_wpn_spitfire_bowgun_85',
  staff: 'epic_wpn_forbidden_staff_55',
  rod: 'epic_wpn_summoner_rod_85',
  spear: 'epic_wpn_bm_spear_85',
  broomstick: 'epic_wpn_witch_broom_85',
  totem: 'epic_wpn_heavenly_totem_55',
  cross: 'epic_wpn_crusader_cross_85',
  battle_axe: 'epic_wpn_exorcist_axe_85',
  scythe: 'epic_wpn_avenger_scythe_85',
  dagger: 'epic_wpn_rogue_dagger_85',
  twin_blade: 'epic_wpn_rogue_twin_blade_85',
  chakra_weapon: 'epic_wpn_kunoichi_chakra_85',
  long_lance: 'epic_wpn_lancer_lance_85',
  halberd: 'epic_wpn_vanguard_halberd_85',
  tonfa: 'epic_wpn_fighter_tonfa_85',
  musket: 'epic_wpn_gunner_musket_85',
  pole: 'epic_wpn_mage_pole_85',
  rosary: 'epic_wpn_priest_rosary_85',
  short_sword: 'epic_wpn_elenoire_50',
  katana: 'unique_wpn_meteor_50',
  bludgeon: 'epic_wpn_yang_bludgeon_85',
  zanbato: 'unique_wpn_glacier_55',
  lightsabre: 'epic_wpn_balmung_85',
};
export const WORLD_ART = '/art/world/';
const specialSheets: Readonly<Record<string,string>> = identities.special;
export function artURL(kind: string, id: string): string {
  const key=kind+'/'+id;
  return WORLD_ART + (specialSheets[key] ?? key) + '.webp';
}

const loanAndStarter: Record<string, string> = {
  m1_wpn_iron_katana: '/art/lorien/iron.webp',
  m1_wpn_steel_katana: '/art/lorien/steel.webp',
  lorien_kiln_cleaver: '/art/lorien/heavy.webp',
};
// Both modes keep their own inventory IDs; every view resolves an item to the same artwork.
export { SHARED_WEAPON_IDS as SHARED_WEAPON_ART } from '@core/weaponIdentity';
const swordSheets: Readonly<Record<string, string>> = {
  m3_epic_balmung_85: 'prism-fork', m2_wpn_twin_dragon_50: 'night-rail',
};
const techniqueSheets: Readonly<Record<string, string>> = {
  epic_wpn_yang_bludgeon_85: 'plumb-hammer',
  unique_wpn_glacier_55: 'ice-lattice',
  m2_epic_apophis_55: 'violet-cleft',
  epic_wpn_daychord_85: 'daychord',
  epic_wpn_tidescript_85: 'tidescript',
  m2_epic_ranger_fate_55: 'wheel',
  epic_wpn_mechanic_autogun_85: 'slide',
  m2_epic_bates_glove_55: 'mitt',
  epic_wpn_grappler_gauntlet_85: 'bracer',
};
// Derive the progression from the equipment definitions. This is built once
// for both campaign and dojo, never scanned from a render loop.
const sizeLevels=new Map([...startingWeapons,...forestWeapons,...fieldWeapons,...GROWTH_GEAR,...wishWeapons]
  .map(g=>[g.id,g.levelReq]));
const harborLevels=new Map(HARBOR_GEAR.filter(g=>g.weaponSubType).map(g=>[g.id,g.levelReq]));
function usesSilhouetteURL(id:string){
  return sizeLevels.has(id) || isTypedShengyao(id) || id.startsWith('m4_savior_')
    || id.startsWith('dawn85_') || elementalEchoes.has(id);
}
interface HandProp {
  width:number;
  gripX:number;
  gripY:number;
  angle:number;
  painted?:boolean;
  muzzleY?:number;
}
export function handProp(sub: WeaponSubType, id?: string): HandProp | undefined {
  const key=id&&weaponIdentity(id);
  if(key && Object.hasOwn(paintedGrips,key)){
    const [gripX,gripY,muzzleY]=paintedGrips[key as keyof typeof paintedGrips];
    const [base,,,angle]=trainingGrip[sub];
    const fixed=namedFit[key];
    const level=sizeLevels.get(key)??harborLevels.get(key)??relicById.get(key)?.level;
    const width=fixed?.[0]??(level===undefined?base:progressionWidth(sub,level));
    return {width,gripX,gripY,muzzleY,angle:fixed?.[1]??angle,painted:true};
  }
  switch (sub) {
    case 'revolver':
      return { width: 52, gripX: 0.16, gripY: 0.72, angle: -0.19 };
    case 'auto_gun':
      return { width: 41, gripX: 0.18, gripY: 0.73, angle: -0.055 };
    case 'boxing_glove':
      return { width: 34, gripX: 0.69, gripY: 0.5, angle: -0.11 };
    case 'gauntlet':
      return { width: 52, gripX: 0.82, gripY: 0.53, angle: -0.16 };
  }
}
const templates = new Set([
  'epic_wpn_daychord_85', 'epic_wpn_tidescript_85',
  'm1_wpn_iron_katana',
  'm1_wpn_steel_katana',
  'm1_wpn_lorien_rare_katana',
  'm1_arm_lorien_rare_coat',
  'm1_wpn_mirkwood_blade',
  'm1_wpn_kinol_shortsword',
  'm1_wpn_shauta_zanbato',
  'm1_wpn_blazing_sun_katana',
  'm1_wpn_guis_frost_lightsabre',
  'm1_wpn_guis_blood_katana',
  'm1_arm_novice_cloth',
  'm1_arm_grand_flores_plate',
  'm1_acc_bone_ring_proto',
  'm2_wpn_sky_lightsabre',
  'm2_wpn_sky_glove',
  'm2_wpn_behemoth_revolver',
  'm2_wpn_behemoth_staff',
  'm2_wpn_underfoot_totem',
  'm2_acc_halgi_bone_ring_40',
  'm2_wpn_meteor_katana_50',
  'm2_wpn_twin_dragon_50',
  'm2_wpn_glacier_zanbato_50',
  'm2_wpn_terranite_zanbato_55',
  'm2_arm_borodin_plate_50',
  'm2_acc_screaming_necklace_55',
  'm2_epic_elenoire_50',
  'm2_epic_apophis_55',
  'm2_epic_bates_glove_55',
  'm2_epic_ranger_fate_55',
  'm2_epic_forbidden_staff_55',
  'm2_epic_heavenly_totem_55',
  'm2_epic_shadow_armor_55',
  'm2_epic_executioner_ring_55',
  'm3_leg_liberation_katana_85',
  'm3_leg_gracia_armor_80',
  'm3_epic_balmung_85',
  'm3_epic_great_elenoire_85',
  'm3_epic_magic_cataclysm_85',
  'm3_epic_natural_guardian_85',
  'm3_epic_dark_gothic_85',
  'm3_epic_tactical_lord_85',
  'm3_epic_ice_princess_85',
  'm3_epic_refined_ring_85',
  'm3_epic_hand_cannon_85',
  'm3_epic_battle_axe_85',
  'm4_savior_lightsabre_85',
  'm4_savior_katana_85',
  'm4_savior_glove_85',
  'm4_savior_revolver_85',
  'm4_savior_staff_85',
  'm4_savior_cross_85',
  'm4_shengyao_triumph_85',
  'm4_avarice_bracelet_85',
  'm4_avarice_ring_85',
  'm5_wpn_starter_dagger_18',
  'm5_wpn_starter_chakra_18',
  'm5_wpn_starter_halberd_18',
  'm5_epic_twin_blade_85',
  'm5_epic_chakra_85',
  'm5_epic_halberd_85',
  'epic_wpn_bates_glove_55',
  'epic_wpn_nen_knuckle_85',
  'epic_wpn_brawler_claw_85',
  'epic_wpn_grappler_gauntlet_85',
  'epic_wpn_ranger_fate_55',
  'epic_wpn_launcher_cannon_85',
  'epic_wpn_mechanic_autogun_85',
  'epic_wpn_spitfire_bowgun_85',
  'epic_wpn_forbidden_staff_55',
  'epic_wpn_summoner_rod_85',
  'epic_wpn_bm_spear_85',
  'epic_wpn_witch_broom_85',
  'epic_wpn_heavenly_totem_55',
  'epic_wpn_crusader_cross_85',
  'epic_wpn_exorcist_axe_85',
  'epic_wpn_avenger_scythe_85',
  'epic_wpn_rogue_dagger_85',
  'epic_wpn_rogue_twin_blade_85',
  'epic_wpn_kunoichi_chakra_85',
  'epic_wpn_lancer_lance_85',
  'epic_wpn_vanguard_halberd_85',
  'epic_wpn_fighter_tonfa_85',
  'epic_wpn_gunner_musket_85',
  'epic_wpn_mage_pole_85',
  'epic_wpn_priest_rosary_85',
  'epic_wpn_elenoire_50',
  'unique_wpn_meteor_50',
  'epic_wpn_yang_bludgeon_85',
  'unique_wpn_glacier_55',
  'epic_wpn_balmung_85',
]);
export function weaponArtId(id: string | undefined, type: WeaponSubType): string {
  if (!id && type === 'katana') return 'm1_wpn_iron_katana';
  return id && (templates.has(id) || usesSilhouetteURL(id) || id in loanAndStarter || isHarborGear(id) || relicById.has(id)) ? id : WEAPON_ART[type];
}
const accessoryIcons=new Set(Object.values(accessorySheets).flat());
export function gearURL(id: string): string {
  if(accessoryIcons.has(id))return artURL('accessories',id);
  const canonical = weaponIdentity(expeditionIcons.get(id) ?? id);
  if(usesSilhouetteURL(id)||Object.hasOwn(cutSteel,canonical))return artURL('silhouettes',canonical);
  if(canonical==='m2_epic_elenoire_50')return artURL('relics','hollow-moon');
  if(canonical==='m2_wpn_terranite_zanbato_55')return artURL('relics','green-slab');
  if(relicById.has(canonical))return artURL('relics',canonical);
  if(techniqueSheets[canonical])return artURL('techniques',techniqueSheets[canonical]);
  return loanAndStarter[canonical] ?? (swordSheets[canonical]
    ? artURL('swordcraft', swordSheets[canonical]) : artURL('gear', canonical));
}
export function portraitURL(job: ArtJob): string {
  return artURL('portraits', job);
}
const stealDonorIconById = new Map<string, string>(
  ALBERT_STEAL_POOL.map((spec) => [spec.id, spec.donorSkillId]),
);
export const V36_SKILL_ICON_FALLBACK_MAP: Readonly<Record<string,string>> = skillIcons.fallbacks;
export const DELIVERED_V36_SKILL_ICONS: ReadonlySet<string> = new Set([...skillIcons.delivered,...extraIconIds]);

export function iconURL(id: string, _simplifiedEffects = false): string {
  const option=optionById.get(id);
  if(option)return gearURL(option.icon);
  const donorIcon = stealDonorIconById.get(id);
  if (donorIcon) return artURL('icons', donorIcon);
  if (Object.hasOwn(V36_SKILL_ICON_FALLBACK_MAP,id) && !DELIVERED_V36_SKILL_ICONS.has(id)) {
    return artURL('icons', V36_SKILL_ICON_FALLBACK_MAP[id]);
  }
  return artURL('icons', id);
}
// Patrols visit the adjacent terrain before returning to the original boss backdrop.
const passageScenes: Record<string,[string,string]> = {
  grand_flores:['mirkwood','grakqarak'],sky_tower:['sky_dark','sky_palace'],
  behemoth:['behemoth_spine','behemoth_deck'],underfoot:['underfoot_crypt','underfoot_lava'],
  mount_thunderime:['snow_mountain','snow_palace'],north_myre:['shadow_ruins','ancient_cavern'],
  ancient_arad:['ancient_ruin','ancient_cavern'],ghent:['ghent_night','ghent_city'],
  oceanic_express:['ghent_night','oceanic_train'],time_gate:['otherverse_rift','sky_dark'],
  power_station:['ancient_vilmark','power_station'],true_ancient:['ancient_cavern','ancient_ruin'],
  otherverse:['time_gate','otherverse_rift'],anton_raid:['anton_smoke','anton_energy'],
};
export function stageKey(d: DungeonDefinition, room: DungeonRoomDef): string {
  if(room.patrol && passageScenes[d.region]){
    const [outer,inner]=passageScenes[d.region];
    if(room.patrol.formation==='ward'||room.patrol.formation==='cache')return outer;
    if(room.patrol.formation==='spring'||room.patrol.formation==='pincer')return inner;
  }
  if (d.theme !== 'lorien_forest') return d.theme;
  if (room.type === 'boss') return 'lorien-boss';
  if (d.id === 'lorien_1' && room.coord === '0_0') return 'kiln-road';
  return room.type === 'fairy_shrine' || (d.id === 'lorien_deep' && room.type === 'normal')
    ? 'lorien-camp'
    : 'lorien-path';
}
export function sceneURL(key: string): string {
  return key === 'kiln-road' ? '/art/lorien/kiln-road.webp' : artURL('scenes', key);
}
export { awakeningTier };
const gunStyles: Partial<Record<string, Brush>> = {
  rg_basic_shot: 'bullet',
  rg_headshot: 'bullet',
  rg_barbecue_launch: 'burst',
  rg_punisher: 'burst',
  rg_windmill: 'slash',
  rg_wild_shot: 'muzzle',
  rg_double_gunhawk: 'cross',
};
export function skillBrush(job: ArtJob, skill: SkillDefinition, hit?: string): Brush {
  const design = ART_JOBS[job];
  if (skill.buffEffect && !skill.timeline.hits.length) return 'guard';
  if (awakeningTier(skill) > 0) return design.signature;
  if (job === 'ranger') {
    if (hit && /finale|finisher|explosion/.test(hit)) return 'burst';
    return gunStyles[skill.id] ?? 'bullet';
  }
  const tag = hit ?? skill.timeline.hits[0]?.vfxType ?? '';
  if (skill.isGrab) return 'guard';
  if (/meteor|lava/.test(tag)) return 'meteor';
  if (/summon|deploy|seed/.test(tag)) return 'summon';
  if (/laser|sniper|thrust/.test(tag)) return 'laser';
  if (/lightning|thunder/.test(tag)) return 'lightning';
  if (/blood_eruption|pillar|detonate|flame/.test(tag)) return 'pillar';
  if (/vortex|tempest|whirl/.test(tag)) return 'vortex';
  if (/bloom|lotus/.test(tag)) return 'nova';
  if (/storm|flurry/.test(tag)) return 'storm';
  if (/ice|shatter/.test(tag)) return 'shards';
  if (/ghost|shadow|dark|poison|demon/.test(tag)) return 'brand';
  if (/cross|dual/.test(tag)) return 'cross';
  if (/barrage|gatling/.test(tag)) return 'muzzle';
  if (/shock|impact|slam|burst/.test(tag)) return 'burst';
  if (design.motion === 'gun') return 'bullet';
  if (design.motion === 'magic' || design.motion === 'fist') return design.signature;
  return 'slash';
}

export function coatColor(armor?: OwnedGearInstance | null): number | null {
  if (!armor || armor.templateId === 'm1_arm_novice_cloth') return null;
  return {
    common: 0xa69c86,
    uncommon: 0x759c93,
    rare: 0xb96155,
    unique: 0x789fc5,
    legendary: 0xd4ae60,
    epic: 0xaf86cb,
  }[armor.rarity];
}
