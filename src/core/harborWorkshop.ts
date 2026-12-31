import { expeditionGear } from './expeditionGear';
import stock from '@data/items/harbor-workshop.json';
import { relics, relicTypes, weaponTypeName } from './relics';
import { instantiateGear, JOB_LABELS_CN, type GearTemplate, type PlayerCampaignProfile } from './progression';

export const HARBOR_GEAR = stock.gearPool as GearTemplate[];
const existingTiers = new Set(HARBOR_GEAR.map(g=>g.weaponSubType+':'+g.rarity));
const stages = [
  {name:'启航',level:18,rarity:'common',attack:238,crit:2},
  {name:'青潮',level:26,rarity:'uncommon',attack:322,crit:3},
  {name:'远帆',level:36,rarity:'rare',attack:415,crit:3},
  {name:'潮汐传承',level:65,rarity:'legendary',attack:702,crit:5},
] as const;
export const GROWTH_GEAR:GearTemplate[] = relicTypes.flatMap(sub=>stages
  .filter(stage=>!existingTiers.has(sub+':'+stage.rarity))
  .map(stage=>({
    id:'voyage_'+stage.level+'_'+sub,slot:'weapon' as const,weaponSubType:sub,
    name:stage.name+' · '+weaponTypeName(sub),rarity:stage.rarity,levelReq:stage.level,
    physAtk:stage.attack,magAtk:stage.attack,indepAtk:Math.round(stage.attack*.85),
    str:stage.level,critPct:stage.crit,innateElement:stage.level===65?'light' as const:null,
    specialText:stage.level===65?'传承套印 · 光属性，技能攻击力 +8%':'测潮工坊 · 成长武器',
  })));
// Level-one issue has a separate illustration, ID, price policy and base stats.
export const startingWeapons:GearTemplate[]=relicTypes.filter(sub=>sub!=='katana').map(sub=>({
  id:'starter_'+sub,name:'见习 · '+weaponTypeName(sub),slot:'weapon',weaponSubType:sub,
  rarity:'common',levelReq:1,physAtk:58,magAtk:54,indepAtk:95,str:6,critPct:1,innateElement:null,
  specialText:'入门武器 · 可找托伦制作',dropSource:{kind:'starter'},
}));
export const workshopStock=[...HARBOR_GEAR,...GROWTH_GEAR,...expeditionGear];
// Two secondary types (tonfa and twin blades) are never the default weapon of
// any class. Offer the starter rack separately, preserving the old loot order.
export const craftableGear=[...workshopStock,...startingWeapons];
const items = new Map(craftableGear.map((item) => [item.id, item]));

// Before the coastal workshops, the original field catalog only covered the swordsman.
// Match the power bands of the two early forest blades.
export const forestWeapons:GearTemplate[]=startingWeapons.flatMap(g=>
  ([2,10] as const).map(levelReq=>{
    const sub=g.weaponSubType!,id='outfit_'+levelReq+'_'+sub;
    const attack=levelReq===2?96:188;
    return {id,name:(levelReq===2?'松风':'雷纹')+' · '+weaponTypeName(sub),slot:'weapon' as const,weaponSubType:sub,
      rarity:'rare' as const,levelReq,physAtk:attack,magAtk:attack,indepAtk:attack+16,str:levelReq===2?11:23,
      critPct:levelReq===2?1:2,innateElement:null,specialText:'林地巡防队 · 成长武器'};
  }));
// Field drops bridge the gaps between the early forest weapons, the harbour
// shop and Lv.85. Each item has its own illustration and grip.
const roadWeapons = [
  [16,'林钟',222,'rare'],[23,'浮空庭',302,'rare'],[31,'迷雾湾',391,'unique'],
  [40,'白夜',470,'rare'],[48,'寒涧',577,'unique'],[56,'曙光',663,'unique'],
  [63,'哨卫',789,'legendary'],[70,'破浪',846,'unique'],[77,'断代',934,'legendary'],
  [82,'引雷',970,'unique'],[85,'暮星',1004,'legendary'],
] as const;
export const fieldWeapons:GearTemplate[]=relicTypes.flatMap(sub=>roadWeapons.map(([levelReq,title,attack,rarity]):GearTemplate=>{
  const id='road_'+levelReq+'_'+sub;

  const critPct=Math.ceil(levelReq/12);
  return {id,slot:'weapon',weaponSubType:sub,levelReq,rarity,name:title+' · '+weaponTypeName(sub),
    physAtk:attack,magAtk:attack,indepAtk:Math.round(attack*.9),str:levelReq+6,critPct,
    innateElement:null,specialText:'旅途装备 · 力智 +'+(levelReq+6)+' · 暴击 +'+critPct+'%'};
}));
// The original twelve subtypes already have a non-raid Lv.85 epic. Keep the
// complement explicit so future additions cannot remove a saved weapon ID.
const dawnTypes = [
  'anchor','bowgun','boxing_glove','broomstick','cane','claw','court_blade','cross','dagger',
  'flux_blade','harp_bow','heavy_bow','knuckle','lattice_bow','long_lance','long_sabre',
  'maul_blade','musket','pole','pulley_bow','revolver','rod','rosary','scythe','shade_lance',
  'spear','spirit_bow','staff','sun_lance','tonfa','totem',
] as const satisfies readonly NonNullable<GearTemplate['weaponSubType']>[];
export const dawnWeapons:GearTemplate[]=dawnTypes.map(sub=>{
  const id='dawn85_'+sub;
  return {id,name:'破晓 · '+weaponTypeName(sub),slot:'weapon',weaponSubType:sub,rarity:'epic',levelReq:85,
    physAtk:1090,magAtk:1090,indepAtk:935,str:110,critPct:12,innateElement:null,
    specialText:'破晓 · 命中时附加主伤害的 22%，继承主击属性'};
});
const journeyIds = new Set([...startingWeapons,...forestWeapons,...fieldWeapons].map(g=>g.id));
export const isJourneyWeapon=(id:string)=>journeyIds.has(id);
const bodies = new Map(relics.map(r=>[r.sub,r.id]));
export function growthBody(id:string) {
  const sub=items.get(id)?.weaponSubType;
  return sub && id.startsWith('voyage_') ? bodies.get(sub) : undefined;
}

export function isHarborGear(id: string) {
  return items.has(id);
}

export function harborPrice(item: GearTemplate) {
  if(item.rarity==='legendary')return 38000;
  if(item.rarity==='rare')return 4200;
  return item.rarity === 'common' ? 180 + 20 * item.levelReq : 300 + 40 * item.levelReq;
}

export function orderHarborGear(profile: PlayerCampaignProfile, id: string) {
  const item = items.get(id);
  if (!item) return { success: false, reason: '工坊没有这件装备' };
  if (profile.level < item.levelReq) return { success: false, reason: `需要 Lv.${item.levelReq}` };
  if (item.weaponSubType && !JOB_LABELS_CN[profile.jobId].allowedWeapons.includes(item.weaponSubType)) {
    return { success: false, reason: '当前职业无法使用这件武器' };
  }
  const price = harborPrice(item);
  if (profile.materials.gold < price) return { success: false, reason: '金币不足' };
  const piece = instantiateGear(item, `quay_${crypto.randomUUID()}`);
  profile.inventory.push(piece);
  profile.materials.gold -= price;
  return { success: true, reason: `${piece.name}已放入背包` };
}
