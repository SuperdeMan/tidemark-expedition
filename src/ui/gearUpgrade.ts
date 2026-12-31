import {upgradeTargets} from '@core/antonEquipment';
import {epicUpgradeFor} from '@core/epicUpgrade';
import type {GearTemplate,OwnedGearInstance,PlayerCampaignProfile} from '@core/progression';
import {projectCrystalContract,resolveCrystalContractMode,type CrystalContractMode} from '@core/crystalContract';
import type {Destination} from './townDirectory';

export function trialContractHint(p:PlayerCampaignProfile,mode:CrystalContractMode) {
  const simulated=projectCrystalContract(mode),actual=resolveCrystalContractMode(p);
  const name=(m:CrystalContractMode)=>projectCrystalContract(m).label.split('（')[0];
  const {cubeCostKind,cubeCostAmount}=simulated;
  const mismatch=mode===actual?'':(mode==='off'?'试算未开契约':'试算选用'+name(mode))+
    (actual==='off'?'，当前未开契约。':'，当前使用'+name(actual)+'。');
  const short=cubeCostKind&&(p.materials[cubeCostKind]??0)<cubeCostAmount;
  return mismatch+(short?'缺少'+(cubeCostKind==='coloredCubes'?'有色':'无色')+'小晶块，出征时无法生效。':'');
}

export type CommitUpgrade=(source:OwnedGearInstance,target:GearTemplate,
  done:(error?:string,upgraded?:OwnedGearInstance)=>void)=>void;

export function upgradeDestination(item:OwnedGearInstance):Destination|undefined {
  const gearTemplate=item.templateId,gearUid=item.uid;
  if(epicUpgradeFor(gearTemplate))return {sub:'hell',section:'great',gearTemplate,gearUid};
  if(upgradeTargets(gearTemplate).length)return {sub:'anton',section:'raidshop',raidUpgrade:true,gearTemplate,gearUid};
}
