import {campaignMaps,nextStage} from '@core/journey';
import type {M1CampaignData} from '@core/m1Data';
import {batchProtected} from '@core/gearRecycle';
import {reviewItem} from '@core/gearInsights';
import type {SimulationConfigData} from '@core/simulation';
import {
  disassemblyYield,grantCharacterExp,type PendingClearSettlement,type PlayerCampaignProfile,
} from '@core/progression';

/** Pass the displayed receipt so an old click can never redeem the next queued run. */
export type WearChoice = 'none'|'free'|'gold'|'both';
export type RedeemFlip = (flip:PendingClearSettlement, choice:{buy:boolean;wear:WearChoice;asMaterials:boolean}) => string | undefined;

/** The live flip and the recovered reward use the same post-level requirements.
 * No equipment or materials change until the settlement write succeeds. */
export function previewFlip(p:PlayerCampaignProfile,flip:PendingClearSettlement,world:M1CampaignData,core?:SimulationConfigData){
  const profile=structuredClone(p);
  grantCharacterExp(profile,flip.expGain);
  if(!profile.clearedDungeons.includes(flip.dungeonId))profile.clearedDungeons.push(flip.dungeonId);
  const free=flip.freeCardGear;
  const freeReview=reviewItem(profile,free,world,core);
  const reason=freeReview.offer?'':freeReview.summary;
  const duplicate=profile.inventory.some(g=>g.templateId===free.templateId) ||
    Object.values(profile.extendedEquipped??{}).some(g=>g?.templateId===free.templateId);
  const payout=(reason||duplicate)&&free.rarity!=='epic'&&!batchProtected(profile,free)?
    disassemblyYield(free,profile.workshopLevels):undefined;
  const materials=payout?[
    '无色 ×'+payout.colorlessCubes,payout.coloredCubes&&'有色 ×'+payout.coloredCubes,
    '炉岩炭 ×'+payout.furnaceCoals,payout.rareSouls&&'稀有灵魂 ×'+payout.rareSouls,
    payout.uniqueSouls&&'神器灵魂 ×'+payout.uniqueSouls,
  ].filter(Boolean).join(' · '):'';
  const next=nextStage(world,profile);
  const guide=next && campaignMaps(world).includes(next)?'主线指引':'终局探索';
  return {profile,next,guide,reason,materials,freeReview};
}
