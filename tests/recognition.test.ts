import fs from 'node:fs';
import {expect,describe,it} from 'vitest';
import {loadM1CampaignData,loadValidatedGameData,applyStudioSkillOverride,CombatSimulation,
  createEmptyRawInput, type WeaponSubType} from '@core/index';
import {heldWeaponSkill} from '@core/weaponCombat';
import {candidates,score} from '../src/ui/blindPool';
import {inlay} from '@render/equipmentInlays';
import {gearURL} from '@render/worldLooks';
import {GROWTH_GEAR} from '@core/harborWorkshop';
import {actionAt} from '@render/castScore';
import {techniques} from '@core/skillOptions';
import {RelicChain} from '@core/relics';

const core=loadValidatedGameData(),world=loadM1CampaignData();
const types:WeaponSubType[]=['lightsabre','katana','short_sword','zanbato','bludgeon'];
describe('sword performances under the two combat rule versions',()=>{
  it('allocates existing damage and poise across distinct active windows and preserves old actions',()=>{
    for(const slot of ['W','G']){
      const skill=core.classPacks.weapon_master.skills.find(s=>s.slotKey===slot)!;
      const budget=(s:typeof skill)=>s.timeline.hits.reduce(([d,p],h)=>[d+h.percentValue,p+h.basePoiseDamage],[0,0]);
      const tracks=new Set();
      for(const type of types){
        expect(heldWeaponSkill(skill,type,11)).toBe(skill);
        const next=heldWeaponSkill(skill,type,12);
        expect(budget(next)).toEqual(budget(skill));
        expect(next.timeline.hits.at(-1)!.activeTicks[1]).toBeLessThan(next.timeline.totalTicks);
        for(const [i,h] of next.timeline.hits.entries()){
          if(i>0)expect(h.activeTicks[0]).toBeGreaterThan(next.timeline.hits[i-1].activeTicks[1]);
        }
        tracks.add(next.timeline.hits.map(h=>h.activeTicks[0]).join(','));
      }
      expect(tracks.size).toBe(5);
    }
  });
  it('does not replace a studio-authored hitbox when its attack windows stayed the same',()=>{
    const data=structuredClone(core);
    const g=data.classPacks.weapon_master.skills.find(s=>s.slotKey==='G')!;
    g.timeline.hits[0].hitbox.x[1]=218;
    expect(applyStudioSkillOverride(data,'weapon_master',g).valid).toBe(true);
    const edited=data.classPacks.weapon_master.skills.find(s=>s.slotKey==='G')!;
    expect(heldWeaponSkill(edited,'katana',12)).toBe(edited);
  });
  it('a distant target receives only projected waves and no flurry damage',()=>{
    for(const type of types){
      const sim=new CombatSimulation(core,519,35);
      sim.switchClass('weapon_master');sim.resetDojo();sim.spawnTarget('dojo_void_ferman');
      sim.aiAttackEnabled=false;
      sim.equipWeapon(core.weapons.find(w=>w.weaponSubType===type)!.id);
      // Even a greatsword with the 1.15x talisman and a 46px half-width dummy
      // falls short of this distance during the close-range cuts.
      Object.assign(sim.player,{x:410,y:390,facing:1});Object.assign(sim.enemy,{x:710,y:390});
      const actual=new Set<number>();
      const orig=sim.classPack.skills.find(s=>s.slotKey==='W')!;
      const expected=heldWeaponSkill(orig,type,12).timeline.hits.flatMap((h,i)=>h.vfxType==='isd_wave_finale'?[i]:[]);
      for(let t=0;t<150;t++){
        const keys=createEmptyRawInput();keys.quickSlots.W=t===0;
        for(const e of sim.step(keys))if(e.skillId===orig.id&&e.contact)actual.add(e.hitIndex!);
      }
      expect([...actual],type).toEqual(expected);
    }
  });
});
describe('recognition and art binding',()=>{
  it('checks the target condition without charging both the bleed and the finisher bonus',()=>{
    const chain=new RelicChain();
    const hit=(tick:number,final:boolean,bleeding:boolean)=>chain.contact('relic_red_reef','X',1,tick,final,bleeding);
    expect(hit(1,false,false)).toBeUndefined();
    expect(hit(2,false,true)?.ratio).toBe(.30);
    expect(hit(3,true,true)?.ratio).toBe(.36);
    expect(hit(4,false,false)).toBeUndefined();
  });
  it('preserves separate name, type and no-answer scores and covers both inventories without duplicate aliases',()=>{
    const pool=candidates(world,core,'classic'),full=candidates(world,core,'rare');
    expect(pool).toHaveLength(46);expect(full).toHaveLength(1392);
    expect(new Set(full.map(q=>q.item.id)).size).toBe(full.length);
    expect(full.filter(q=>q.item.id.startsWith('m4_savior_'))).toHaveLength(43);
    const test=pool.find(q=>q.item.id==='relic_heliograph')!;
    expect(score(test,'光剑','',true)).toMatchObject({historic:false,project:false});
    expect(score(test,'光剑','日珥焚昼',true)).toMatchObject({historic:false,project:true});
    expect(score(test,'拿不准','典藏－日珥－焚昼',false)).toMatchObject({historic:true,project:false,landed:false});
    const basic=new Set(GROWTH_GEAR.map(g=>gearURL(g.id)));
    expect(basic.size).toBe(172-24);
    for(const q of full){
      expect(inlay(q.item.id),q.item.id).toBeDefined();
      const url=gearURL(q.item.id);
      expect(basic.has(url)).toBe(false);expect(fs.existsSync('public'+url)).toBe(true);
    }
  });
  it('uses the active hit on its exact simulation tick and clears at the last frame',()=>{
    const noviceCircle=world.novicePack.skills.find(s=>s.id==='nv_kazan_circle')!;
    expect(actionAt('slayer_novice',noviceCircle,9,'katana',0).figure).toBe('pool');
    for(const pack of [world.novicePack,...Object.values(core.classPacks)]){
      const job=pack.classId;
      const options=techniques.filter(t=>t.job===job).map(t=>t.skill);
      for(const skill of [...pack.skills,...options]){
        const at=(t:number)=>actionAt(job,skill,t,'katana',0xffffff);
        expect(at(0).figure,skill.id).toBeTruthy();
        for(const [index,h] of skill.timeline.hits.entries())expect(at(h.activeTicks[0]).idx,skill.id).toBe(index);
        expect(at(skill.timeline.totalTicks).opacity).toBe(0);
      }
    }
  });
});
