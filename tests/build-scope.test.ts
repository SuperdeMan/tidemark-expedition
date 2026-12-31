import { describe, expect, it } from 'vitest';
import { createStarterProfile, createEmptyRawInput, DungeonRunEngine, loadM1CampaignData, loadValidatedGameData,
  type ClassId, type WeaponRules } from '@core/index';

const world=loadM1CampaignData(),core=loadValidatedGameData();
const generic={...world.talismanById.cp_draw_phantom,id:'fixture_generic',targetSkillId:undefined,
  rangeMult:1.05,skillAtkBonusPct:3,cooldownReductionPct:2,extraHitRatio:0};

function cast(job:ClassId, talismans:string[], setId:string|null=null, rules:WeaponRules=10, slot='G') {
  const p=createStarterProfile(world.gearPool);p.jobId=job;p.level=85;p.materials.colorlessCubes=500;
  p.equippedTalismans=talismans;p.activeChronicleSetId=setId;
  const run=new DungeonRunEngine({coreData:core,m1Data:{...world,talismanById:{...world.talismanById,[generic.id]:generic}},
    profile:p,dungeon:world.dungeonById.lorien_1,difficulty:'normal',seed:478,weaponRules:rules});
  run.enemies.splice(1);const foe=run.enemies[0];
  Object.assign(run.player,{x:500,y:390,facing:1});
  Object.assign(foe,{x:570,y:390,hp:1e8,maxHp:1e8,aiCooldownTicks:999});
  foe.def={...foe.def,anchored:true,moveSpeedX:0,moveSpeedY:0,hurtboxHalfW:300};
  const skill=run.getAvailableSkills().find(s=>s.slotKey===slot)!;
  const input=createEmptyRawInput();input.quickSlots[slot]=true;
  expect(run.step(input).some(e=>e.type==='skill_cast' && e.skillId===skill.id)).toBe(true);
  const cd=run.player.cooldowns[skill.id];let width=0;
  for(let i=0;i<180;i++){
    run.step(createEmptyRawInput());
    for(const b of run.player.activeHitboxes)width=Math.max(width,b.xMax-b.xMin);
  }
  if(skill.timeline.hits.length){expect(width).toBeGreaterThan(0);expect(run.totalDamageDealt).toBeGreaterThan(0);}
  else {expect(width).toBe(0);expect(run.totalDamageDealt).toBe(0);}
  return {cd,width,damage:run.totalDamageDealt};
}

describe('field build modifiers share one scope for cooldown, reach and damage',()=>{
  it('keeps an exact-skill talisman off unrelated skills in the same slot',()=>{
    const base=cast('elementalist',[]);
    expect(cast('elementalist',['cp_draw_phantom'])).toEqual(base);
    const prior=cast('elementalist',['cp_draw_phantom'],null,9);
    expect(prior.cd).toBeLessThan(base.cd);
  });
  it('gives an exact skill priority over a slot talisman regardless of equip order',()=>{
    const exact=cast('weapon_master',['cp_draw_phantom']);
    expect(cast('weapon_master',[generic.id,'cp_draw_phantom'])).toEqual(exact);
    expect(cast('weapon_master',['cp_draw_phantom',generic.id])).toEqual(exact);
    const base=cast('weapon_master',[]);
    expect(exact.cd).toBeLessThan(base.cd);expect(exact.width).toBeGreaterThan(base.width);
    expect(exact.damage).toBeGreaterThan(base.damage);
  });
  it('applies a slot-only talisman and pauses an off-family set without consuming it',()=>{
    expect(cast('elementalist',[],'ov9_seven_wounds',10,'W')).toEqual(cast('elementalist',[],null,10,'W'));
    const base=cast('elementalist',[],null,10,'W'), slotted=cast('elementalist',['cp_storm_vortex'],null,10,'W');
    expect(slotted.cd).toBeLessThan(base.cd);expect(slotted.width).toBeGreaterThan(base.width);
    expect(slotted.damage).toBeGreaterThan(base.damage);
    const own=cast('weapon_master',[],'ov9_seven_wounds');
    expect(own.damage).toBeGreaterThan(cast('weapon_master',[]).damage);
  });
});
