import { gearName, caption, displayText } from '@core/displayNames';
import editions from '@data/weapons/historical-editions.json';
import { isHarborGear } from '@core/harborWorkshop';
import { weaponIdentity } from '@core/weaponIdentity';
import archive from '@data/art/relic-archive.json';
import {wishAffixes,wishReferences} from '@core/wishWeapons';
import {relicTypes,weaponTypeName} from '@core/relics';
import type {GearTemplate,OwnedGearInstance} from '@core/progression';
import type { WeaponDefinition } from '@core/types';

const rarity = { common: '普通', uncommon: '高级', rare: '稀有', unique: '神器', legendary: '传说', epic: '史诗' } as const;
const labels = {
  exact: caption("同式条目"), archetype_prototype: '设计原型', type_reference: '同类型参考',
  rarity_variant: caption("同式异品级"), original: '工坊原创',
} as const;

export function archiveName(id:string) {
  const entry=archive[id as keyof typeof archive];
  return entry && displayText('relicRef/'+id+'/name',entry.name);
}

export function wishOrigin(id:string){
  const ref=wishReferences.get(id);
  if(!ref)return wishAffixes.has(id)||id.startsWith('dawn85_')||id.startsWith('current85_')?'单机系列':undefined;
  if(ref.via==='voyage')return caption("续篇名器");
  if(ref.via==='world')return caption("远洋工坊");
  if(ref.via==='korea')return caption("雪岭工坊");
  return caption("旧港工坊");
}

// Search tolerates spaces, separators and the wide dash in the earlier ledger.
export function weaponSearchKey(text:string) {
  return text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
}

// Exact type searches must not mix up 太刀 / 小太刀, or 矛 / 暗矛.
const exactType=new Map(relicTypes.map(sub=>[weaponTypeName(sub),sub]));
export const isWeaponTypeQuery=(query:string)=>exactType.has(query);
const nicknames:Readonly<Record<string,readonly string[]>>={
  m3_epic_balmung_85:[caption("空槽光剑")],m2_wpn_meteor_katana_50:[caption("流萤落")],
  m1_wpn_blazing_sun_katana:[caption("绯烬领主粉")],
};
const history=new Map(Object.entries(editions).map(([id,rows])=>{
  const key=weaponIdentity(id);
  const records=rows.map((row,i)=>{
    const suffix=' '+row.editions;
    const label=displayText('history/'+key+'/edition.'+i,row.name+suffix);
    return {label, search:weaponSearchKey(label.endsWith(suffix)?label.slice(0,-suffix.length):label)};
  });
  return [key,records] as const;
}));
export function referenceLabel(key:string,title:string) {
  return displayText('weapon/'+key+'/reference',gearName({id:key,name:title}));
}
function foreignName(id:string,name?:string) {
  return name && displayText('weapon/'+weaponIdentity(id)+'/foreign',name);
}
export function gearNameMatches(item:GearTemplate|OwnedGearInstance|WeaponDefinition,query:string){
  const sub=exactType.get(query);
  if(sub)return sub===item.weaponSubType;
  const id='templateId' in item?item.templateId:item.id;
  const key=weaponIdentity(id);
  if(nicknames[key]?.some(title=>title.includes(query))||history.get(key)?.some(row=>row.search.includes(query)))return true;
  const ref=wishReferences.get(id)??wishReferences.get(key);
  return [gearName(item),item.weaponSubType&&weaponTypeName(item.weaponSubType),archiveName(id),ref?.title && referenceLabel(key,ref.title),foreignName(key,ref?.foreign)]
    .some(name=>name && weaponSearchKey(name).includes(query));
}

export function weaponReference(id: string, catalog: WeaponDefinition[]) {
  const record=wishReferences.get(id);
  if(wishAffixes.has(id)){
    const edition=record?.originalLevel?caption(" · 典藏等级 Lv.")+record.originalLevel:'';
    return wishOrigin(id)+(record?.foreign?' · '+foreignName(id,record.foreign):'')+edition+' · 单机属性';
  }
  if (Object.hasOwn(archive,id)){
    const entry=archive[id as keyof typeof archive];
    return `${caption("典藏图鉴「")}${archiveName(id)}」 ${entry.edition}`;
  }
  if (isHarborGear(id)) return caption("托伦装备制作");
  const identity = weaponIdentity(id);
  const weapon = catalog.find((entry) => weaponIdentity(entry.id) === identity);
  const parts = [];
  if (weapon?.canonicalMappingMode) {
    parts.push(`${gearName(weapon)} · ${rarity[weapon.rarity]} · ${labels[weapon.canonicalMappingMode]}`);
  }
  const earlier=history.get(identity);
  if (earlier?.length)parts.push(caption("锻造记录　")+earlier.map(row=>row.label).join(' / '));
  return parts.join('　');
}
