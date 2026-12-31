import registered from '@data/name-defaults.json';
import phrases from '@data/name-phrases.json';
import overrides from '@data/name-overrides.json';
import {weaponIdentity} from './weaponIdentity';

// The canonical catalog is immutable. The alternate table is supplied only
// to a separate local build. Never feed a UI label back into the combat model.
type Table = Readonly<Record<string, string>>;
const defaults: Table = {...registered, ...phrases};

export function validateDisplayText(input: unknown): Table {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a name dictionary');
  const result: Record<string,string> = Object.create(null);
  for (const [key,text] of Object.entries(input)) {
    if (!Object.hasOwn(defaults,key) || typeof text !== 'string' || !text.trim() ||
        text.length>300 || /[\u0000-\u001f]/.test(text)) throw Error('Invalid display field '+key);
    result[key]=text;
  }
  return Object.freeze(result);
}

const custom=validateDisplayText(overrides);
export const labels: Table=Object.freeze({...defaults,...custom});

// Full authored captions only. Ambiguous labels must use their own key.
// No substring matching, interpolation of code, or substitution on player text.
const captions = new Map<string,string>();
if (Object.keys(custom).length) {
  const conflicts = new Set<string>();
  for (const [key,display] of Object.entries(labels)) {
    const base=defaults[key];
    if (captions.has(base) && captions.get(base)!==display) conflicts.add(base);
    else captions.set(base,display);
  }
  for (const base of conflicts) captions.delete(base);
}
export function caption(text:string):string { return captions.get(text) ?? text; }
export function displayText(key: string, fallback: string): string {
  return Object.hasOwn(labels,key) ? labels[key] : fallback;
}

export type NamedGear = {id?: string; templateId?: string; name: string};
export function gearName(item: NamedGear) {
  const raw=item.templateId??item.id;
  if(!raw)return item.name;
  const id=weaponIdentity(raw);
  const dojo='weapon/'+id+'/dojo.'+raw;
  if(!item.templateId && Object.hasOwn(labels,dojo))return labels[dojo];
  return displayText('weapon/'+id+'/name',displayText('gear/'+id+'/name',item.name));
}
export function skillName(skill:{id:string;name:string;formId?:string},fallback=skill.name) {
  if(skill.id.startsWith('steal_')){
    const key='caption/albertSteal/'+skill.id+'.name';
    if(defaults[key]===fallback)return displayText(key,fallback);
  }
  const prefix='skill/'+skill.id+'/';
  for (const field of ['name','legacy','displayName','highTitle','buff']) {
    const key=prefix+field;
    const base=defaults[key];
    if (!base) continue;
    if (base===fallback) return labels[key];
    // Only shapeSkill adds a generated form suffix. A workshop name can
    // legitimately begin with the same public label and separator.
    if (skill.formId && fallback.startsWith(base+' · ')) {
      const title=fallback.slice(base.length+3);
      return labels[key]+' · '+displayText('form/'+skill.formId+'/name',title);
    }
  }
  // Keep names chosen in the skill editor, even if they reuse a known ID.
  return fallback;
}
function stageKey(id:string) {
  const tower=/^(death|illusion|despair)_tower_f(\d+)$/.exec(id);
  if(tower) return 'challenge/'+tower[1]+'Tower.'+tower[2]+'/name';
  if(id.startsWith('arena_tier_'))return 'challenge/arenaLadder.'+id.slice('arena_tier_'.length)+'/name';
  return 'stage/'+id+'/name';
}
export function stageName(stage: {id: string; name:string},job?:string) {
  const key=stage.id==='trial_true_awakening_inner_demon'&&job
    ? 'challenge/awakening.'+job+'/name' : stageKey(stage.id);
  return displayText(key,caption(stage.name));
}
export function savedStageName(stage: {dungeonId:string; dungeonName:string}) {
  return displayText(stageKey(stage.dungeonId),caption(stage.dungeonName));
}
export function monsterName(monster:{id:string;name:string;shortName?:string}, short=false){
  return displayText('monster/'+monster.id+(short?'/shortName':'/name'),short?monster.shortName??monster.name:monster.name);
}
export function dropNames(stage:{id:string; featuredDrops: string[]}) {
  return stage.featuredDrops.map((s,i)=>displayText('stage/'+stage.id+'/drop.'+i,s));
}
export function cardName(card:{id:string;name:string}|undefined) {
  if (!card) return '';
  return displayText('card/'+card.id+'/name',card.name);
}

export function regionName(stage:{id:string;region:string;regionCn:string}) {
  return displayText('stage/'+stage.id+'/region',displayText('region/'+stage.region+'/name',stage.regionCn));
}
export function gearDescription(item:NamedGear & {specialText:string}) {
  const id=weaponIdentity(item.templateId??item.id??'');
  return displayText('weapon/'+id+'/specialText',displayText('gear/'+id+'/specialText',caption(item.specialText)));
}
export function weaponSummary(item:{id:string;summary:string}) {
  return displayText('weapon/'+weaponIdentity(item.id)+'/summary.'+item.id,item.summary);
}
export function arenaOpponent(tier:number,name:string) {
  return displayText('arena/tier_'+tier+'/opponentName',name);
}
export function npcName(npc:{id:string;name:string}) {
  return displayText('npc/'+npc.id+'/name',npc.name);
}
