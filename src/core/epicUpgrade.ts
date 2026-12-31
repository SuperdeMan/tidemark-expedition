import { labels, caption } from './displayNames';
import type {GearTemplate,OwnedGearInstance,PlayerCampaignProfile} from './progression';
import type {WeaponSubType} from './types';
import {relicTypes} from './relics';
import {wishSlotId} from './wishWeapons';

// These are singled out for their fighting style, not automatically the first
// catalog row or highest attack. The alternative remains a normal abyss goal.
// No such ID is generated for raid, exchange, or legacy universal weapons.
type Line=readonly [preferred:string,output:string,alternative:string,reason:string];
const recipes:Readonly<Record<WeaponSubType,Line>>={
  lightsabre:['wish_50_1_lightsabre','wish_85_1_lightsabre','m3_epic_balmung_85',
    caption("连斩和觉醒都能吃到技能增伤。愿意手搓留空栏，再考虑弧月。")],
  katana:['wish_50_1_katana','wish_85_1_katana','epic_wpn_tidescript_85',
    '连放技能也能增伤。习惯先普攻留印、再用技能追击时，可试潮签。'],
  short_sword:['m2_epic_elenoire_50','m3_epic_great_elenoire_85','wish_85_1_short_sword',
    caption('主击选中光属性且暴击时，才有额外暴伤。冰强较高时，可比较冷月双仪再决定是否升阶。')],
  zanbato:['wish_50_2_zanbato','current85_zanbato','wish_85_2_zanbato',
    caption('火白字不占主黄字，便于保留已有搭配。身上缺主黄字时，可追求断云无锋的高加成。')],
  bludgeon:['wish_50_3_bludgeon','current85_bludgeon','wish_85_1_bludgeon',
    caption("冰白字随冰强提升，高独立攻击适合固伤。已有暗强装备时可以比较冬枝星槌。")],
  rosary:['wish_50_1_rosary','wish_85_1_rosary','epic_wpn_priest_rosary_85',
    caption("念珠侧重施法，非普攻技能无需预热。主堆光强时可继续追求远征长诗。")],
  chakra_weapon:['wish_50_2_chakra_weapon','wish_85_2_chakra_weapon','m5_epic_chakra_85',
    caption("火白字随火强提升。若常在六印轮转后接结印技能，烈焰苦无还能缩短下一招的冷却。")],
  long_lance:['wish_50_3_long_lance','wish_85_1_long_lance','epic_wpn_lancer_lance_85',
    caption("冰属性枪术适合连续突刺和收招。主堆光强时可比较远征长诗的技攻和白字。")],
  rod:['wish_50_2_rod','wish_85_2_rod','epic_wpn_summoner_rod_85',
    caption("火白字适合持续命中的法术。火、光双修可比较月潮之环，冰系记得核对属性。")],
  knuckle:['wish_50_1_knuckle','wish_85_2_knuckle','epic_wpn_nen_knuckle_85',
    caption("光属性白字兼顾灵息弹与近身连击。偏技能输出时可追求灵息星群。")],
  scythe:['wish_50_4_scythe','wish_85_1_scythe','epic_wpn_avenger_scythe_85',
    caption("暗属性配合镰刀技能，非普攻增伤不要求压低自身生命。追求暗强可比较长夜不朽者。")],
  totem:['wish_50_1_totem','wish_85_1_totem','current85_totem',
    '适合俯冲后衔接拳技。若多用普通攻击，雷鸣圣柱的光白字更容易全程生效。'],
  dagger:['wish_50_4_dagger','wish_85_4_dagger','epic_wpn_rogue_dagger_85',
    caption("暗属性收尾在目标四成生命以下更强。背击与残血各有条件，开场可比较远征长诗。")],
  hand_cannon:['wish_50_1_hand_cannon','wish_85_1_hand_cannon','m3_epic_hand_cannon_85',
    caption("增伤覆盖非普攻技能。重炮手用重火器时可追求雷台重装手炮，其他职业不触发重火器加成。")],
  revolver:['wish_50_1_revolver','wish_85_2_revolver','wish_85_1_revolver',
    '连续射击每次命中都能附加光白字，不用腾空快捷栏。手搓玩法可试'+labels['weapon/wish_85_1_revolver/name']+'。'],
  pole:['relic_red_staff','wish_85_2_pole','epic_wpn_mage_pole_85',
    caption("朱棍只在 Z 命中时追加伤害，成品对连段也附加火白字。技能占比高时可比较远征长诗。")],
  staff:['wish_50_1_staff','wish_85_1_staff','wish_85_2_staff',
    caption("法杖以施法为主，非普攻技能直接增伤。已有较高火强时，缄思长枝的火白字也值得试算。")],
  claw:['wish_50_4_claw','wish_85_4_claw','epic_wpn_brawler_claw_85',
    caption("投掷或爪击都能收尾，目标剩四成生命时加成提高。要强化起手和追击可比较千毒宗师暗影爪。")],
  boxing_glove:['wish_50_1_boxing_glove','wish_85_1_boxing_glove','wish_85_3_boxing_glove',
    caption("拳套连段靠技能收尾时更合适。能抓住敌人起手破招，再考虑沉肘破绽。")],
  auto_gun:['wish_50_2_auto_gun','wish_85_2_auto_gun','epic_wpn_mechanic_autogun_85',
    caption("火白字兼顾射击和机械技能，物理角色也能使用。追求魔法冷却再试蜂群矩阵。")],
  musket:['wish_50_2_musket','wish_85_2_musket','epic_wpn_gunner_musket_85',
    caption("火白字覆盖步枪点射和技能。技能占比高时，远征长诗的技攻值得比较。")],
  battle_axe:['relic_brass_ox','m3_epic_battle_axe_85','wish_85_1_battle_axe',
    caption("从多段收尾改为每击附加火白字，重斧偏物攻。符斧师切到魔法形态后再看魔攻。")],
  cross:['wish_50_2_cross','wish_85_2_cross','epic_wpn_crusader_cross_85',
    caption("火白字能随圣光技能的命中附加。晨辉骑士和贝光都以固伤为主，高光强时比较圣坛先知。")],
  gauntlet:['wish_50_3_gauntlet','wish_85_3_gauntlet','epic_wpn_grappler_gauntlet_85',
    '高独立攻击适合抓取固伤。破招需要打中敌人出招的时机，单看最高倍率会高估收益。'],
  halberd:['wish_50_2_halberd','wish_85_2_halberd','m5_epic_halberd_85',
    caption("火白字配合战戟重击。偏单次重斩的打法可以继续追求镇关战戟。")],
  spear:['wish_50_2_spear','wish_85_2_spear','epic_wpn_bm_spear_85',
    caption("火白字覆盖矛击和后续伤害。以纹战师的技能连段为主，可追求星曜苍穹战矛。")],
  bowgun:['wish_50_3_bowgun','wish_85_1_bowgun','epic_wpn_spitfire_bowgun_85',
    '冰白字适合连续命中。主打冰系弹药和轰炸技能，可以继续收集将军超负荷手弩。'],
  twin_blade:['relic_swift','wish_85_2_twin_blade','m5_epic_twin_blade_85',
    caption("连续命中附加冰白字，不再要求交替按键。主堆暗强时换用夜行双剑更合适。")],
  broomstick:['wish_50_3_broomstick','wish_85_2_broomstick','epic_wpn_witch_broom_85',
    caption("冰白字适合持续命中。固伤先看独立攻击，冰火双修的装置流可追求星炉巧匠。")],
  tonfa:['wish_50_1_tonfa','wish_85_1_tonfa','epic_wpn_fighter_tonfa_85',
    caption("适合短技能衔接和起手控制，普攻的加成较低。光强配装可追求远征长诗。")],
  cane:['wish_50_4_cane','current85_cane','wish_85_1_cane',
    caption("暗属性白字无需先挂异常。能持续给敌人施加异常时，可转用蛛后节杖。")],
  sun_lance:['wish_50_1_sun_lance','current85_sun_lance','wish_85_1_sun_lance',
    caption('光强可放大光枪附加伤害。若更需要消灭低血目标，看锯浪鲨齿的收尾条件。')],
  shade_lance:['wish_50_4_shade_lance','wish_85_1_shade_lance','current85_shade_lance',
    '暗属性白字不依赖目标异常，适合投枪连击。暗强配装可与夜幕星钉同靶比较。'],
  long_sabre:['wish_50_4_long_sabre','wish_85_4_long_sabre','current85_long_sabre',
    caption('无月航路用暗属性压低敌人血线，四成生命以下增伤更高。追求起手稳定时可比较斩风哨。')],
  court_blade:['wish_50_1_court_blade','wish_85_1_court_blade','wish_85_3_court_blade',
    '小太刀的突袭技能受益，背击不会自动算破招。能抓住敌人起手时再比较深海猎手。'],
  maul_blade:['wish_50_2_maul_blade','wish_85_2_maul_blade','current85_maul_blade',
    '火白字配合重剑爆破，物理招式优先看物攻。对比焦土壁垒时别只看独立攻击。'],
  flux_blade:['wish_50_1_flux_blade','wish_85_1_flux_blade','current85_flux_blade',
    '光属性技能增伤覆盖源力爆发。堆光强后可同靶比较极光脉冲的光白字。'],
  harp_bow:['wish_50_1_harp_bow','wish_85_1_harp_bow','dawn85_harp_bow',
    '潮琴的固定伤害看独立攻击。增伤不会直接提高辅助效果，另可比较破晓的高独立。'],
  pulley_bow:['wish_50_1_pulley_bow','wish_85_1_pulley_bow','current85_pulley_bow',
    '保持至少一半法力能提高技能爆发。频繁耗蓝时可改用稳定的光白字。'],
  heavy_bow:['wish_50_2_heavy_bow','current85_heavy_bow','wish_85_3_heavy_bow',
    '高物攻配火白字，适合强攻弩持续射击。若专打敌人起手，可比较冰属性破招路线。'],
  spirit_bow:['wish_50_4_spirit_bow','wish_85_4_spirit_bow','current85_spirit_bow',
    '狐灯的魔法连段适合用暗属性收尾。满血开场时，冰属性的霜羽灵犀也值得比较。'],
  lattice_bow:['wish_50_1_lattice_bow','wish_85_1_lattice_bow','current85_lattice_bow',
    '技能增伤贴合嵌合弓的物理连段。试算棱镜星芒时，注意它的高独立不提高物攻。'],
  anchor:['wish_50_3_anchor','wish_85_1_anchor','wish_85_4_anchor',
    '目标生命高于七成时爆发更高。打持久战时可比较无月航路的低血增伤。'],
};

// A former epic pays for part of the destination's blueprint. Neither route
// bypasses collecting fragments of the actual finished weapon.
export const EPIC_UPGRADE_COST={minLevel:85,goldCost:40_000,uniqueSoulsCost:8} as const;
export const EPIC_UPGRADE_FRAGMENTS={preferred:40,other:60} as const;
export const EPIC_FRAGMENT_CRAFT={fragments:100,gold:12_000} as const;
export const EPIC_UPGRADES=relicTypes.map(type=>{
  const [sourceTemplateId,targetTemplateId,pursuit,hint]=recipes[type];
  // The four published Lv.50 slots include the 'keep' IDs of original drops.
  const ids=[0,1,2,3].map(i=>wishSlotId(type,50,i));
  if(!ids.includes(sourceTemplateId))throw Error('Unknown Lv.50 source for '+type);
  return {type,sourceTemplateId,targetTemplateId,pursuit,hint,
    sources:[sourceTemplateId,...ids.filter(id=>id!==sourceTemplateId)]};
});
export type EpicUpgrade=typeof EPIC_UPGRADES[number];
const bySource=new Map(EPIC_UPGRADES.flatMap(r=>r.sources.map(id=>[id,r] as const)));
const byTarget=new Map(EPIC_UPGRADES.map(r=>[r.targetTemplateId,r]));
export const epicUpgradeFor=(id:string)=>bySource.get(id);
export const epicUpgradeTo=(id:string)=>byTarget.get(id);
export const epicUpgradeRoute=(id:string)=>bySource.get(id)??byTarget.get(id);
export const epicPiecesNeeded=(route:EpicUpgrade,from:string)=>
  from===route.sourceTemplateId?EPIC_UPGRADE_FRAGMENTS.preferred:EPIC_UPGRADE_FRAGMENTS.other;

export function epicUpgradePrice(p:PlayerCampaignProfile,from:string){
  const route=bySource.get(from);
  if(!route)return;
  const fragments=epicPiecesNeeded(route,from);
  const have=p.epicFragments?.[route.targetTemplateId]??0;
  const {minLevel,goldCost,uniqueSoulsCost}=EPIC_UPGRADE_COST;
  const {gold,uniqueSouls=0}=p.materials;
  const blocked=p.activeRun||p.pendingSettlement||p.pendingRewards?.some(r=>r.status==='pending')?
    '请先结束出征并领完待领奖励。':
    ![have,gold,uniqueSouls].every(n=>Number.isFinite(n)&&n>=0)||!Number.isSafeInteger(have)?
      '材料记录异常，无法升阶。':
    [p.level<minLevel && '需达到 Lv.'+minLevel,have<fragments && '还缺 '+(fragments-have)+' 片成品碎片',
      gold<goldCost && '还缺 '+(goldCost-gold).toLocaleString('zh-CN')+' 金币',
      uniqueSouls<uniqueSoulsCost && '还缺 '+(uniqueSoulsCost-uniqueSouls)+' 个神器灵魂'].filter(Boolean).join(' · ');
  return {...EPIC_UPGRADE_COST,route,fragments,have,blocked};
}

export function validEpicPair(from:GearTemplate|OwnedGearInstance,to:GearTemplate){
  const r=bySource.get('templateId' in from?from.templateId:from.id);
  return !!r && r.targetTemplateId===to.id && from.slot==='weapon' && to.slot==='weapon' &&
    from.rarity==='epic' && to.rarity==='epic' && from.levelReq===50 && to.levelReq===85 &&
    from.weaponSubType===r.type && to.weaponSubType===r.type && !to.dropSource;
}
