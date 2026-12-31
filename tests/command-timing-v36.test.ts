import {describe,expect,it} from 'vitest';
import { V36_COMBAT_REVISION, type CombatRevisionV36 } from '../src/core/v36Combat';
import {
  CombatSimulation,DungeonRunEngine,createEmptyRawInput,createStarterProfile,loadM1CampaignData,
  loadValidatedGameData,allocateUniversalSkillSp,instantiateGear,createDefaultAccountState,
  MemoryStorageAdapter,DualSlotSaveManager,type ClassId,type RawInputState,
} from '../src/core/index';
import {DEFAULT_KEYBINDINGS} from '../src/core/persistence';
import {CommandKeys} from '../src/render/commandKeys';
import {gearNameMatches,weaponSearchKey} from '../src/ui/weaponReference';
import {emptySlotLabel} from '../src/ui/emptySlots';
import {townSkillLoadout} from '../src/core/townSkillLoadout';

const core=loadValidatedGameData(), world=loadM1CampaignData();
function profile(job:ClassId){
  const p=createStarterProfile(world.gearPool,job);
  p.level=85;p.awakeningTier=3;p.materials.colorlessCubes=999;
  return p;
}
function scene(job:ClassId,dojo:boolean,revision:CombatRevisionV36=V36_COMBAT_REVISION){
  const hero=profile(job);
  allocateUniversalSkillSp(hero,'univ_ancient_memory',1,36);
  const sim=dojo ? new CombatSimulation(core,304,36,false,revision) : new DungeonRunEngine({
    coreData:core,m1Data:world,profile:hero,dungeon:world.dungeonById.lorien_1!,difficulty:'normal',
    seed:304,weaponRules:36,isReplayPlayback:revision!==V36_COMBAT_REVISION,v36CombatRevision:revision});
  if(sim instanceof CombatSimulation){
    sim.switchClass(job);sim.resetDojo();sim.trainWith(hero,world);sim.aiAttackEnabled=false;
  }
  Object.assign(sim.player,{x:540,y:390,facing:1,maxMp:80000,mp:80000,colorlessCubes:999});
  return sim;
}
function frame(e:CombatSimulation|DungeonRunEngine,keys:Partial<RawInputState>={}){
  return e.step({...createEmptyRawInput(),...keys}).filter(v=>v.type==='skill_cast').map(v=>v.skillId);
}

for(const dojo of [false,true])describe('V36 hand inputs, '+(dojo?'dojo':'campaign'),()=>{
  it('keeps the player stationary during a double up and resolves overlapping Space',()=>{
    const e=scene('ranger',dojo);
    for(const up of [true,true,true,false,false,true,true]){
      frame(e,{up});
      expect([e.player.x,e.player.y]).toEqual([540,390]);
    }
    expect(frame(e,{up:true,space:true})).toEqual(['rg_death_by_revolver']);
    const old=scene('ranger',dojo,2);
    frame(old,{up:true});
    expect(old.player.y).toBeLessThan(390);
  });
  it('distinguishes a command on the second tap from an established dash and normal travel',()=>{
    for(const hold of [2,9]){
      const e=scene('weapon_master',dojo);
      frame(e,{right:true});frame(e);
      for(let i=0;i<hold;i++)frame(e,{right:true});
      expect(e.player.x>540).toBe(hold===9);
      expect(frame(e,{right:true,skillZ:true})).toEqual([hold===2?'wm_triple_slash':'wm_upper_slash']);
    }
    const e=scene('ranger',dojo);
    for(let i=0;i<12;i++)frame(e,{up:true});
    expect(e.player.y).toBeLessThan(378);
    const y=e.player.y;
    frame(e,{down:true});
    expect(e.player.y).toBeGreaterThan(y);
  });
  it('distinguishes rolling through a diagonal from holding the diagonal to walk',()=>{
    const e=scene('weapon_master',dojo);
    for(let i=0;i<3;i++)frame(e,{down:true});
    frame(e,{down:true,right:true});
    frame(e,{right:true});frame(e);
    expect([e.player.x,e.player.y,e.player.facing]).toEqual([540,390,1]);
    expect(frame(e,{right:true,skillZ:true})).toEqual(['wm_draw_sword']);
    const walk=scene('ranger',dojo);
    for(let t=0;t<11;t++)frame(walk,{up:true,right:true});
    expect(walk.player.x).toBeGreaterThan(540);
    expect(walk.player.y).toBeLessThan(390);
  });
  it('does not let the element switch eat a longer command or steal the single switch',()=>{
    const e=scene('sword_master',dojo);
    frame(e,{left:true});frame(e);frame(e,{down:true});
    expect(frame(e,{down:true,space:true})).toEqual(['univ_ancient_memory']);
    expect(e.player.facing).toBe(1);
    expect(frame(scene('sword_master',dojo),{down:true,space:true})).toEqual(['sm_elem_switch']);
  });
  it('accepts four directions at a playable rhythm, rejects stale or discontinuous sequences',()=>{
    for(const gap of [7,11]){
      const e=scene('weapon_master',dojo);
      for(const dir of ['up','up','down','down']){
        frame(e,{[dir]:true});
        for(let i=1;i<gap;i++)frame(e);
      }
      expect(frame(e,{skillZ:true})).toEqual([gap===7?'wm_storm_tempest':'wm_upper_slash']);
    }
    const e=scene('weapon_master',dojo);
    frame(e,{right:true});frame(e,{down:true});frame(e,{right:true});
    expect(frame(e,{space:true})).not.toContain('wm_overdrive');
  });
});

it('retains repeated directions, overlap and key-release boundaries between two polls',()=>{
  const q=new CommandKeys(),kb={...DEFAULT_KEYBINDINGS,up:'KeyU'};
  const sample=()=>{const raw=createEmptyRawInput();q.sample(raw);return [raw.up,raw.space]};
  q.press('KeyU',kb);q.press('KeyU',kb);q.press('Space',kb);
  expect(sample()).toEqual([true,false]);expect(sample()).toEqual([false,false]);
  expect(sample()).toEqual([true,true]);
  q.press('KeyU',kb);expect(sample()).toEqual([false,false]);
  expect(sample()).toEqual([true,false]);
  q.press('KeyU',kb);q.press('Space',kb);q.clear();
  expect(sample()).toEqual([false,false]);
});

it('uses only equipped empty-slot effects, supports nicknames and restores saved titles without re-rolling gear',()=>{
  const p=profile('ranger');
  const eq=(name:string)=>instantiateGear(world.gearPool.find(g=>g.name===name)!,'id-'+name);
  const w=instantiateGear(world.gearPool.find(g=>g.id==='wish_85_1_revolver')!,'pursuit'),s=eq('弧月留白'),kat=eq('流萤陨星刀');
  const summary={...townSkillLoadout(p,core,world).summary,effectiveEmptyCount:5};
  expect(emptySlotLabel(p,summary)).not.toContain('%');
  for(const weapon of [w,s]){
    p.extendedEquipped!.weapon=p.equipped.weapon=weapon;
    expect(emptySlotLabel(p,summary)).toContain(weapon.name+' · 主黄字 +25%');
  }
  expect(gearNameMatches(s,weaponSearchKey('空槽光剑'))).toBe(true);
  expect(gearNameMatches(kat,weaponSearchKey('流萤落'))).toBe(true);
  expect([...world.gearPool.filter(t=>t.slot==='weapon'),...core.weapons].filter(t=>/[（(]/.test(t.name))).toEqual([]);
  p.extendedEquipped!.weapon=p.equipped.weapon=w;
  s.name='弧月留白 (空槽光剑 Lv.85)';s.reinforceLevel=12;
  kat.name='流萤陨星刀 (Lv.50 神器)';kat.refineLevel=7;
  p.inventory.push(s);
  p.equipmentPlans={ranger:[{name:'保留 (练习)',slots:{weapon:{name:s.name,uid:s.uid}}}]};
  const sm=new DualSlotSaveManager(new MemoryStorageAdapter()),account=createDefaultAccountState(p);
  account.sharedVault.push(kat);sm.saveAccount(account);sm.saveProfile(p);
  const loaded=sm.loadProfile(p.characterId).data!;
  expect(loaded.inventory.find(t=>t.uid===s.uid)).toMatchObject({name:'弧月留白',reinforceLevel:12,templateId:s.templateId});
  expect(loaded.equipmentPlans!.ranger![0]).toMatchObject({name:'保留 (练习)',slots:{weapon:{name:'弧月留白'}}});
  expect(sm.loadAccount().data!.sharedVault[0]).toMatchObject({name:'流萤陨星刀',refineLevel:7});
});
