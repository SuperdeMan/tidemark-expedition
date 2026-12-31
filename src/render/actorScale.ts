import type {BaseClassId} from '@core/types';
import type {PlayableJobId} from '@core/progression';
import {isVoyage, voyages} from '@core/voyages';

// The actor atlases normalize idle silhouettes to 107–112 px, even for
// different builds. Apply one uniform scale about the planted foot across
// poses, including the held weapon. Combat coordinates stay in world units.
const stature: Record<BaseClassId,number> = {
  weapon_master:1.05,berserker:1.05,asura:1.03,soul_bender:1.03,
  striker:1,nen_master:1,brawler:1.01,grappler:1.02,
  ranger:1.17,launcher:1.14,mechanic:1.11,spitfire:1.12,
  elementalist:.93,summoner:.94,battle_mage:.96,witch:.93,
  crusader:1.13,monk:1.1,exorcist:1.14,avenger:1.12,
  sword_master:1.04,vagabond:1.04,demon_slayer:1.06,rogue:1.03,
  kunoichi:1.02,dark_knight:1.06,vanguard:1.11,elven_knight:1.02,
};

export function actorScale(job:PlayableJobId) {
  if(job==='slayer_novice')return 1;
  return stature[isVoyage(job)?voyages[job].template:job];
}
