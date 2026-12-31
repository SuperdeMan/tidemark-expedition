import {accessibleStage,nextStage} from '@core/journey';
import {DIFFICULTY_PARAMS,type DungeonDifficulty,type PlayerCampaignProfile} from '@core/progression';
import type {M1CampaignData} from '@core/m1Data';
import type {TownDistrictId} from '@core/townResidents';

const towns:Record<string,TownDistrictId>={
  lorien:'elvengard',grand_flores:'hendon_myre',sky_tower:'west_coast',behemoth:'west_coast',
  underfoot:'underfoot',mount_thunderime:'ridge',north_myre:'hendon_myre',ancient_arad:'underfoot',
  ghent:'ghent',oceanic_express:'quay',time_gate:'shonan',power_station:'noblesky',
  true_ancient:'quay',otherverse:'observatory',anton_raid:'noblesky',
};

export function preferredDifficulty(p:PlayerCampaignProfile):DungeonDifficulty {
  const rank=p.expeditionDifficulty ?? p.activeRun?.difficulty ?? p.journey?.recent[0]?.difficulty;
  return rank && Object.hasOwn(DIFFICULTY_PARAMS,rank) ? rank : 'normal';
}

// Keep the campaign front visible on the very first visit to a new chapter.
// Replay farmers can stay at their chosen stage until they explicitly return to the story.
export function expeditionFocus(world:M1CampaignData,p:PlayerCampaignProfile,target?:string) {
  const next=nextStage(world,p);
  const previous=p.lastExpedition?.stageId ?? p.journey?.recent[0]?.stage;
  const last=previous && world.dungeonById[previous] && accessibleStage(world,p,previous);
  const automatic=p.lastExpedition?.replay && last ? last : next || last || world.dungeonById.ps_grandine;
  const focus=(target && accessibleStage(world,p,target)) || world.dungeonById[p.pendingSettlement?.dungeonId??'']
    || world.dungeonById[p.activeRun?.dungeonId??''] || automatic;
  const ordered=[focus, ...world.dungeons.filter(d=>d.region===focus.region && d.id!==focus.id),
    ...world.dungeons.filter(d=>d.region!==focus.region)];
  return {focus,ordered,next,last:last||undefined,town:towns[focus.region]??'hendon_myre'};
}
