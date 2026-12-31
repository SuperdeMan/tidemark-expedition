import {ALL_SIXTEEN_GEAR_SLOTS,COMBAT_TWELVE_SLOTS,EXTENDED_SLOT_LABELS_CN,equipReason,
  type PlayerCampaignProfile as Profile,type ExtendedGearSlot as Slot,type EquipmentPlan,
  type OwnedGearInstance as Item} from './progression';
import {gearSlot} from './expeditionGear';
import {gearName} from './displayNames';

const valid=(i:number)=>Number.isInteger(i)&&i>=0&&i<3;
const slotName=(slot:Slot)=>EXTENDED_SLOT_LABELS_CN[slot].split(' ')[0];
export const currentPlans=(p:Profile)=>p.equipmentPlans?.[p.jobId]??[];
export function planReferences(p:Profile,uid:string){
  const names:string[]=[];
  for(const plans of Object.values(p.equipmentPlans??{})){
    if(!Array.isArray(plans))continue;
    for(const plan of plans){
      if(plan && Object.values(plan.slots??{}).some(g=>g?.uid===uid))names.push(plan.name);
    }
  }
  return names;
}

function itemAt(p:Profile,s:Slot){
  return p.extendedEquipped?.[s]??(s==='weapon'?p.equipped.weapon:s==='top'?p.equipped.armor:
    s==='bracelet'?p.equipped.accessory:null);
}

/** One wearable original per empty combat slot. Never displace gear or take the registered offhand. */
export function emptySlotCandidates(p:Profile):Item[] {
  const best=new Map<Slot,Item>();
  const rarity=['common','uncommon','rare','unique','legendary','epic'];
  for(const item of p.inventory){
    const slot=gearSlot(item);
    if(!COMBAT_TWELVE_SLOTS.includes(slot) || itemAt(p,slot) || p.secondaryWeaponUid===item.uid || equipReason(p,item))continue;
    const prev=best.get(slot);
    if(!prev || item.levelReq>prev.levelReq || (item.levelReq===prev.levelReq &&
        (rarity.indexOf(item.rarity)>rarity.indexOf(prev.rarity) ||
        (item.rarity===prev.rarity && item.reinforceLevel>prev.reinforceLevel)))) best.set(slot,item);
  }
  return Array.from(best.values());
}

export function savePlan(p:Profile,index:number,name:string){
  if(!valid(index))return false;
  const slots:EquipmentPlan['slots']={};
  for(const s of ALL_SIXTEEN_GEAR_SLOTS){
    const item=itemAt(p,s);
    if(item)slots[s]={uid:item.uid,name:item.name};
  }
  const plans=[...currentPlans(p)];
  plans[index]={name:name.trim().slice(0,16)||'方案 '+(index+1),slots};
  p.equipmentPlans={...p.equipmentPlans,[p.jobId]:plans};
  return true;
}

export function forgetPlan(p:Profile,index:number){
  if(!valid(index)||!currentPlans(p)[index])return false;
  const plans=[...currentPlans(p)];
  plans[index]=null;
  p.equipmentPlans={...p.equipmentPlans,[p.jobId]:plans};
  return true;
}

export function planPreview(p:Profile,index:number,vault:readonly Item[]=[]){
  const plan=valid(index)?currentPlans(p)[index]:undefined;
  const errors:string[]=[];
  const changes:{slot:Slot;label:string;before:string;after:string}[]=[];
  const equipped:NonNullable<Profile['extendedEquipped']>={};
  if(!plan?.slots)return {errors:['此位置尚未保存方案'],changes,equipped,inventory:p.inventory};
  const pool=[...p.inventory];
  for(const slot of ALL_SIXTEEN_GEAR_SLOTS){
    const item=itemAt(p,slot);
    if(item)pool.push(item);
  }
  const owned=new Map(pool.map(item=>[item.uid,item]));
  if(owned.size!==pool.length)errors.push('装备编号重复，请先重新读取角色');
  const used=new Set<string>();
  for(const slot of ALL_SIXTEEN_GEAR_SLOTS){
    const ref=plan.slots[slot],before=itemAt(p,slot);
    const item=ref?owned.get(ref.uid):undefined;
    const label=slotName(slot);
    const stored=ref && vault.find(g=>g.uid===ref.uid);
    const title=item?gearName(item):stored?gearName(stored):ref?.name;
    if(ref){
      if(!item || stored)errors.push(label+' · '+title+(stored?' 在金库，请先取回':' 缺失'));
      else {
        const reason=slot==='weapon' && p.secondaryWeaponUid===item.uid
          ? '已登记为副武器，请先解除登记' : equipReason(p,item,slot);
        if(reason || used.has(item.uid))errors.push(label+' · '+(reason||'同一件装备重复使用'));
        used.add(item.uid);
      }
    }
    equipped[slot]=item??null;
    if(before?.uid!==ref?.uid)changes.push({slot,label,before:before?gearName(before):'空位',after:title??'空位'});
  }
  return {errors,changes,equipped,inventory:pool.filter(g=>!used.has(g.uid))};
}

// Validate against the live inventory again on click. Never restore an old stat snapshot or partially equip.
export function applyPlan(p:Profile,index:number,vault:readonly Item[]=[]){
  const preview=planPreview(p,index,vault);
  if(preview.errors.length)return {ok:false,message:preview.errors[0]};
  if(!preview.changes.length)return {ok:true,message:'已经是当前装备'};
  const next=preview.equipped;
  p.extendedEquipped=next;
  p.equipped={weapon:next.weapon??null,armor:next.top??null,accessory:next.bracelet??null};
  p.inventory=preview.inventory;
  return {ok:true,message:'已切换「'+currentPlans(p)[index]!.name+'」 · '+preview.changes.length+' 个部位'};
}
