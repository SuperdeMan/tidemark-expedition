import type { DungeonDifficulty, PendingClearSettlement, PlayableJobId, PlayerCampaignProfile } from './progression';
import type { TrailReward } from './sideRoutes';
import { branchReward } from './sideRoutes';

export type FieldRecord = {
  job: PlayableJobId;
  ticks: number;
  combo: number;
  counters: number;
  taken: number;
  hpPercent: number;
  side?: TrailReward;
  assisted: boolean;
  priorAssistUnknown?: boolean;
};
export type JourneyRecord = FieldRecord & {
  stage: string;
  difficulty: DungeonDifficulty;
  rank: PendingClearSettlement['styleRank'];
  firstSeal: boolean;
  fragments?:number;
};
type Best = { ticks:number; job:PlayableJobId };
export type JourneyBook = {
  runs: number;
  ticks: number;
  recent: JourneyRecord[];
  best: Record<string,Best>;
  trails: Record<string,{visits:number;sealed:boolean}>;
};

export const trialGoal:Record<TrailReward,string>={
  camp:'带着至少 70% 生命通关',
  cache:'打出至少 8 连击后通关',
  scout:'至少破招 1 次后通关',
  breach:'受击不超过 8 次通关',
};

export const sealPay={furnaceCoals:6,bossCatalysts:1};
export const sealPayText='炉岩炭 +'+sealPay.furnaceCoals+' · 首领精髓 +'+sealPay.bossCatalysts;

export function qualifies(field:FieldRecord) {
  switch(field.side) {
    case 'camp': return field.hpPercent>=70;
    case 'cache': return field.combo>=8;
    case 'scout': return field.counters>0;
    case 'breach': return field.taken<=8;
    default: return false;
  }
}

export function objectiveReading(field:FieldRecord){
  switch(field.side){
    case 'camp': return '生命 '+field.hpPercent+'%';
    case 'cache': return '最高 '+field.combo+' 连击';
    case 'scout': return '破招 '+field.counters+' 次';
    case 'breach': return '受击 '+field.taken+' 次';
    default: return '';
  }
}

export function formatTicks(ticks:number) {
  const total=Math.floor(ticks/60);
  const fraction=Math.floor((ticks%60)*100/60);
  return Math.floor(total/60)+':'+String(total%60).padStart(2,'0')+'.'+String(fraction).padStart(2,'0');
}
export function bestKey(stage:string, difficulty:DungeonDifficulty, side:boolean) {
  return stage+'/'+difficulty+'/'+(side?'branch':'main');
}
export function bestFor(profile:PlayerCampaignProfile,stage:string,difficulty:DungeonDifficulty,side:boolean) {
  return profile.journey?.best[bestKey(stage,difficulty,side)];
}

export function nextSeal(profile:PlayerCampaignProfile,s:PendingClearSettlement) {
  return Boolean(s.field?.side && s.field.side===branchReward(s.dungeonId) && qualifies(s.field) &&
    !profile.journey?.trails[s.dungeonId]?.sealed);
}

/** Only called on the settlement candidate. Never commit or pay anything from a view. */
export function recordJourney(profile:PlayerCampaignProfile,settlement:PendingClearSettlement) {
  const {field,dungeonId:stage,difficulty,styleRank:rank}=settlement;
  if(!field || settlement.raidId || settlement.antonZoneId || settlement.characterId!==profile.characterId ||
    !Number.isSafeInteger(field.ticks) || field.ticks<=0) return;
  const firstSeal=nextSeal(profile,settlement);
  const book:JourneyBook=profile.journey??={runs:0,ticks:0,recent:[],best:{},trails:{}};
  book.runs++;
  book.ticks+=field.ticks;
  book.recent.unshift({...field,stage,difficulty,rank,firstSeal,
    ...(settlement.interdimensionalFragmentsGain?{fragments:settlement.interdimensionalFragmentsGain}:{})});
  book.recent.length=Math.min(8,book.recent.length);
  if(!field.assisted && !field.priorAssistUnknown){
    const key=bestKey(stage,difficulty,!!field.side);
    if(!book.best[key] || field.ticks<book.best[key].ticks)book.best[key]={ticks:field.ticks,job:field.job};
  }
  if(field.side && field.side===branchReward(stage)){
    const trail=book.trails[stage]??={visits:0,sealed:false};
    trail.visits++;
    if(firstSeal){
      profile.materials.furnaceCoals+=sealPay.furnaceCoals;
      profile.materials.bossCatalysts+=sealPay.bossCatalysts;
      trail.sealed=true;
    }
  }
}
