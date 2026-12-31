import { caption } from './displayNames';
import {avariceUpgrades,legacyShengyao,upgradeCost} from './antonEquipment';
import {EPIC_FRAGMENT_CRAFT,EPIC_UPGRADE_COST,epicUpgradeTo,epicPiecesNeeded} from './epicUpgrade';
import {canClaimAntonPiece,fitsJobWeapon} from './progression';
import {epicSetByPiece,SET_EXCHANGE} from './epicSets';
import {relicCost,relicSource} from './relicRoutes';
import {harborPrice,isHarborGear} from './harborWorkshop';
import {fieldGearPool} from './gearSources';
import {CURRENT_WEAPON_RULES} from './types';
import type {GearTemplate,OwnedGearInstance,PlayerCampaignProfile} from './progression';
import type {M1CampaignData} from './m1Data';

// Read-only. A copy in a shared vault counts as available, never as spendable materials.
export function gearGoal(p:PlayerCampaignProfile,vault:readonly OwnedGearInstance[],world:M1CampaignData,item:GearTemplate) {
  const count=(list:readonly (OwnedGearInstance|null|undefined)[])=>new Set(list.filter(g=>g?.templateId===item.id).map(g=>g!.uid)).size;
  const worn=count([...Object.values(p.equipped),...Object.values(p.extendedEquipped??{})]);
  const bag=count(p.inventory),bank=count(vault);
  const need=(name:string,price:number,have=0)=>({name,price,have,missing:Math.max(0,price-have)});
  const costs:ReturnType<typeof need>[]=[];
  const ancient=world.ancientRecipes.find(r=>r.targetGearId===item.id);
  const raid=world.antonRecipes.find(r=>r.targetGearId===item.id);
  const relic=relicSource(item.id);
  const gold=(n:number)=>need('金币',n,p.materials.gold);
  let path='',stage:string|undefined;
  if(relic){
    const price=relicCost(item);
    path='名器兑换';stage=relic;
    costs.push(need('首领精髓',price.cores,p.materials.bossCatalysts),gold(price.gold));
  }else if(ancient){
    path='远古兑换';stage=ancient.sourceDungeonId;
    costs.push(need(ancient.materialLabel,ancient.materialCost,p.materials[ancient.materialType]),gold(ancient.goldCost));
  }else if(item.id===legacyShengyao){
    path=caption("旧版通用曜心 · 已停止兑换，原件可在烬背巨兽兑换台免费改型");
  }else if(raid){
    const source=[...Object.values(p.extendedEquipped??{}),p.equipped.weapon,...p.inventory]
      .find(i=>i && (i.templateId!==legacyShengyao||fitsJobWeapon(p.jobId,item)) && upgradeCost(i.templateId,item.id));
    const upgrade=source && upgradeCost(source.templateId,item.id);
    if(avariceUpgrades.has(item.id) && canClaimAntonPiece(p)){
      path=caption("烬背巨兽首通五选一 · 可免费领取");
    }else if(source?.templateId===legacyShengyao){
      path=caption("烬背巨兽兑换台 · 旧版曜心可免费改型");
    }else{
      path=upgrade?'攻坚升阶 · '+source!.name:'攻坚兑换';
      const cost=upgrade??raid;
      costs.push(need('灵魂碎片',cost.materialCost,p.materials.antonSoulFragments),gold(cost.goldCost));
    }
  }else if(item.dropSource?.kind==='honor'){
    path='荣誉领取';stage=item.dropSource.dungeonId;
  }else if(isHarborGear(item.id)){
    path=caption("托伦装备制作");costs.push(gold(harborPrice(item)));
  }else if(epicSetByPiece.has(item.id)){
    path='深渊图鉴 · 套装兑换';
    costs.push(need('神器灵魂',SET_EXCHANGE.souls,p.materials.uniqueSouls),gold(SET_EXCHANGE.gold));
  }else if(item.rarity==='epic'&&!item.dropSource){
    const route=epicUpgradeTo(item.id);
    const candidates=[p.extendedEquipped?.weapon??p.equipped.weapon,...p.inventory];
    const source=route?.sources.map(id=>candidates.find(g=>g?.templateId===id)).find(g=>!!g);
    if(route && source && (p.epicFragments?.[item.id]??0)<EPIC_FRAGMENT_CRAFT.fragments){
      path='史诗升阶 · '+source.name;
      costs.push(need('成品碎片',epicPiecesNeeded(route,source.templateId),p.epicFragments?.[item.id]),
        need('神器灵魂',EPIC_UPGRADE_COST.uniqueSoulsCost,p.materials.uniqueSouls),gold(EPIC_UPGRADE_COST.goldCost));
    }else{
      path='碎片合成';costs.push(need('对应碎片',EPIC_FRAGMENT_CRAFT.fragments,p.epicFragments?.[item.id]),gold(EPIC_FRAGMENT_CRAFT.gold));
    }
  }
  if(!stage && !item.dropSource) {
    const choices=world.dungeons.filter(d=>!['otherverse','anton_raid','ancient_arad','true_ancient'].includes(d.region)
      && fieldGearPool([item],d,true,CURRENT_WEAPON_RULES).length>0);
    stage=(choices.find(d=>!d.unlockAfter||p.clearedDungeons.includes(d.unlockAfter))??choices[0])?.id;
  }
  const available=worn+bag+bank;
  return {worn,bag,bank,available,costs,path,stage,
    status:worn?'已穿戴':bag?'行囊已有':bank?'金库可取':'还差 1 件',
    levelGap:Math.max(0,item.levelReq-p.level)};
}
