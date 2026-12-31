import {describe,expect,it} from 'vitest';
import {gearName, skillName, validateDisplayText} from '@core/displayNames';
import {ignitesPoisonFog} from '@core/legacyNamingRules';
import {loadValidatedGameData} from '@core/gameData';
import {loadM1CampaignData} from '@core/m1Data';
import {formatVoyageClassTitle} from '@core/voyages';
import {getVisibleSkillCatalog} from '@core/skillRoster';
import {readPreHitStatusSnapshot} from '@core/statusRules';
import {gearMatches} from '@ui/gearPresentation';
import {createStarterProfile,instantiateGear} from '@core/progression';
import {planPreview} from '@core/equipmentPlans';
import {stageResults} from '@ui/stageBrowser';
import {gearLabel} from '@ui/gearTitles';
import {searchTown} from '@ui/townDirectory';
import {chapterArchiveEntry} from '@core/journey';
import {itemStory} from '@ui/gearLore';
import {wishAffixes,emptySlotPower,emptySlotYellow} from '@core/wishWeapons';
import {epicUpgradeRoute} from '@core/epicUpgrade';
import type {ActiveStatusInstance} from '@core/types';

const core=loadValidatedGameData(), world=loadM1CampaignData();
const gear=(id:string)=>world.gearPool.find(g=>g.id===id)!;
const pistol='wish_85_1_revolver';
describe('name pilot · defaults, ownership and immutable gameplay',()=>{
  it('discards no user text and looks up old inventory by template, not by saved name',()=>{
    const item=instantiateGear(gear(pistol),'same-uid');
    item.name='旧档里的另一种名字';
    const before=structuredClone(item);
    expect(gearLabel(item)).toBe('逐风者');
    expect(gearMatches(item,'逐风者')).toBe(true);
    expect(gearMatches(item,item.name)).toBe(false);
    expect(gearName({...item,templateId:'user-item'})).toBe(item.name);
    expect(item).toEqual(before);
    expect(searchTown('逐风者升阶',world)[0]).toMatchObject({section:'great',gearTemplate:'wish_50_1_revolver'});
    expect(epicUpgradeRoute('wish_50_1_revolver')).toMatchObject({pursuit:pistol,targetTemplateId:'wish_85_2_revolver'});
    expect(wishAffixes.get(pistol)).toMatchObject({element:'light',trait:'empty',power:5});
    expect([0,1,5,12,13].map(n=>emptySlotYellow(emptySlotPower(pistol),n))).toEqual([0,5,25,60,60]);
  });
  it('resolves owned and stored UIDs while preserving player-defined plan and character names',()=>{
    const p=createStarterProfile(world.gearPool,'ranger');
    const old=instantiateGear(gear(pistol),'legacy');
    old.name='旧武器快照';
    p.characterName=old.name;
    p.equipmentPlans={ranger:[{name:old.name,slots:{weapon:{uid:old.uid,name:old.name}}}]};
    expect(planPreview(p,0,[old]).errors.join('')).toContain('逐风者 在金库');
    p.inventory.push(old);
    expect(planPreview(p,0).changes.find(row=>row.slot==='weapon')?.after).toBe('逐风者');
    expect(p.equipmentPlans.ranger?.[0]?.name).toBe(old.name);
    expect(p.characterName).toBe(old.name);
  });
  it('does not switch a series or a special effect on renaming',()=>{
    const regular=world.gearPool.find(g=>g.id.startsWith('wish_85_2_')&&g.name.startsWith('落日余晖'))!;
    expect(itemStory(regular)).toBeTruthy();
    expect(itemStory({...regular,name:'试验版本'})).toBe(itemStory(regular));
    expect(itemStory({...gear(pistol),name:regular.name})).toBe(itemStory(gear(pistol)));
    const spells=getVisibleSkillCatalog('launcher',36,{coreData:core,m1Data:world});
    const hot={...spells.find(s=>s.id==='launcher_f')!,name:'完全改名'};
    const cold={...spells.find(s=>s.id==='launcher_a')!,name:'火'};
    expect(ignitesPoisonFog(hot,36)).toBe(true);
    expect(ignitesPoisonFog(cold,36)).toBe(false);
    expect(ignitesPoisonFog({id:'voy_bell_keeper_F'},35)).toBe(false);
    expect(ignitesPoisonFog({id:'voy_bell_keeper_F'},36)).toBe(true);
    expect(ignitesPoisonFog({id:'bz_raging_fury'},36)).toBe(false);
    expect(ignitesPoisonFog({id:'bz_raging_fury',formId:'rage_spark'},36)).toBe(true);
    expect(skillName({id:'brawler_f',name:'追缚索 · 围猎'})).toBe('追缚索 · 围猎');
    expect(skillName({id:'brawler_f',name:'玩家自定'})).toBe('玩家自定');
  });
  it('keeps an ordinary bind distinct from timed net vulnerability',()=>{
    const bound:ActiveStatusInstance={type:'immobilize',displayName:'追缚索',remainingTicks:3,tickTimer:0,
      stacks:1,damagePerTick:0,remainingTriggers:0,sourceElem:null};
    expect(readPreHitStatusSnapshot([bound])).toMatchObject({isImmobilized:true,hasBrawlerNetVuln:false});
    expect(readPreHitStatusSnapshot([{...bound,displayName:'改名'}],true).hasBrawlerNetVuln).toBe(true);
    expect(readPreHitStatusSnapshot([{...bound,remainingTicks:0}]).isImmobilized).toBe(false);
  });
  it('honors all old title preferences and resolves stories and boss searches by ID',()=>{
    for(const pref of ['dual','voyage','classic_alias'] as const)
      expect(formatVoyageClassTitle('ink_walker',pref)).toBe('墨行');
    const id='beh_second_spine';
    const found=stageResults(world,world.dungeons,[],'all','all','潮壳守卫');
    expect(found.stages.map(d=>d.id)).toContain(id);
    const p=createStarterProfile(world.gearPool);
    p.clearedDungeons=[id];
    const letter=chapterArchiveEntry(p,id)!;
    expect(letter.speaker).toBe('领航员弥夏');
    expect(letter.before).toContain('灯船');
    expect(letter.after).toContain('最后一道航标');
    expect(world.dungeonById[id].unlockAfter).toBe('beh_first_spine');
  });
  it('rejects unknown fields, arrays and non-text overrides',()=>{
    for(const invalid of [null,[],{level:'85'},{'skill/launcher_f/name':{power:999}},
      {'weapon/wish_85_1_revolver/name':' '},{'stage/beh_second_spine/after':'换\n行'},
      JSON.parse('{"__proto__":"x"}')])expect(()=>validateDisplayText(invalid)).toThrow();
    const ok=validateDisplayText({'skill/launcher_f/name':'独立称呼'});
    expect(Object.isFrozen(ok)).toBe(true);
  });
});
