// Derive the entry skills, command pool and both page views from one profile.
// Merely opening a town panel must never migrate an old save.
import {openingSkills} from './basicActions';
import {resolveStandaloneStealSkillsV36} from './albertSteal';
import {applyCommandBindingsV36, normalizeLockedManualSkillId, reachableShortcutIds, resolveUniversalCommandsV36} from './commands';
import type {SimulationConfigData} from './simulation';
import type {M1CampaignData} from './m1Data';
import {FIXED_SHORTCUT_SCAN_ORDER} from './input';
import {
  createDefaultHotbarLayoutV36, getDarkKnightChainsForPreset, resolveEffectiveEmptyShortcuts,
  resolveEffectiveHotbarLayout, type PlayerCampaignProfile, type HotbarLayoutV36,
} from './progression';
import {getVisibleSkillCatalog, type WeaponRulesV36} from './skillRoster';
import {activeTraining, allocatedSkills, isSkillCastableBySpV36, profileSkills, skillLock} from './skillTraining';
import {buildUniversalActiveSkillsForBucketV36} from './universalSkills';
import {CURRENT_WEAPON_RULES, type SkillDefinition} from './types';

export function townSkillLoadout(p: PlayerCampaignProfile, core: SimulationConfigData, world:M1CampaignData,
  rules:WeaponRulesV36=CURRENT_WEAPON_RULES, defaults=false) {
  const job=p.jobId, idx=p.activeSkillPresetIndex??0;
  const catalog=getVisibleSkillCatalog(job,rules,{coreData:core,m1Data:world});
  const {selected,other}=allocatedSkills(p,[...catalog],rules);
  const host=defaults?profileSkills(p,rules,true):selected;
  const bindings=defaults?undefined:p.commandBindings;
  const stolen=resolveStandaloneStealSkillsV36({...p,commandBindings:bindings},core,{weaponRules:rules}).skills;
  const pool=stolen.length?applyCommandBindingsV36([...host,...stolen],job,bindings,rules):host;
  const unlocked=pool.filter(s=>!skillLock(p,s,rules)&&isSkillCastableBySpV36(activeTraining(p),s,rules));
  const active=openingSkills(job,p.level,unlocked,world.novicePack.skills,rules);
  const universal=rules<36?[]:resolveUniversalCommandsV36(active,
    buildUniversalActiveSkillsForBucketV36(p.universalSpLevelsByJob?.[job]?.[idx]),job,bindings);
  const available=[...active,...universal];
  const resolved=resolveEffectiveHotbarLayout({profile:p,rules,availableSkills:available,allCatalogSkills:catalog});
  const stored=p.hotbarPages?.[job]?.[idx];
  const layout:HotbarLayoutV36={layoutVersion:1,pageA:resolved.pageA,pageB:resolved.pageB,
    followActiveOptions:stored?.followActiveOptions??true};
  const chains=job==='dark_knight'&&rules>=36?getDarkKnightChainsForPreset(p):[];
  const summary=resolveEffectiveEmptyShortcuts({profile:p,rules,layoutOverride:layout,
    validAssignableSkillIds:resolved.validAssignableSkillIds,activeDarkKnightChainBindings:chains});
  const equipped=p.v27PresetChoices?.[job]?.[idx]?.equippedSteal?.stealId;
  const recommended=createDefaultHotbarLayoutV36(catalog,[],{
    followActiveOptions:true,stealSkillId:equipped&&stolen.some(s=>s.id===equipped)?equipped:null,
  });
  return {selected:pool.slice(0,host.length),other,stolen:pool.slice(host.length),universal,
    commands:[...pool,...universal],available,layout,recommended,summary,chains,reachable:reachableShortcutIds(layout,chains),byId:resolved.skillById};
}

export function saveTownLayout(p:PlayerCampaignProfile,next:HotbarLayoutV36,pool:readonly SkillDefinition[],
  locked:readonly string[]=[],onUnlock?:(next:string[])=>void) {
  const preset=p.activeSkillPresetIndex??0;
  const pages=p.hotbarPages??={};
  (pages[p.jobId]??={})[preset]=next;
  const own=new Set(pool.map(s=>s.id));
  const reachable=reachableShortcutIds(next,p.jobId==='dark_knight'?getDarkKnightChainsForPreset(p):[]);
  const kept=locked.filter(id=>!own.has(normalizeLockedManualSkillId(id))||reachable.has(normalizeLockedManualSkillId(id)));
  if(kept.length!==locked.length)onUnlock?.(kept);
  return locked.length-kept.length;
}

export function bindingText(id:string,layout:Pick<HotbarLayoutV36,'pageA'|'pageB'>,format:(slot:string)=>string){
  const labels:string[]=[];
  for(const [page,map] of [['A',layout.pageA],['B',layout.pageB]] as const){
    for(const slot of FIXED_SHORTCUT_SCAN_ORDER)if(map[slot]===id)labels.push(page+'·'+format(slot));
  }
  return labels.join(' / ')||'脱栏';
}
