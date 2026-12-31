import {describe,it,expect} from 'vitest';
import {
  allocateSkillSp,allocateSkillTp,createStarterProfile,createEmptyHotbarPageMap,
  equipChronicleSet,instantiateGear,loadM1CampaignData,loadValidatedGameData,toggleCpTalisman,
  type ClassId,type WeaponSubType,
} from '../src/core/index';
import {equipmentTrialMoves,measureEquipment,measurePlan,trialInputs,type GearTrialV36Options} from '../src/core/gearReview';
import {savePlan} from '../src/core/equipmentPlans';

const data=loadValidatedGameData(),world=loadM1CampaignData();
const build=(job:ClassId)=>{
  const p=createStarterProfile(world.gearPool,job);
  p.level=85;p.awakeningTier=3;
  return p;
};
type Profile=ReturnType<typeof build>;
const get=(id:string)=>instantiateGear(world.gearPool.find(v=>v.id===id)!,'candidate');
const weapon=(type:WeaponSubType,uid:string)=>instantiateGear(world.gearPool.find(v=>v.weaponSubType===type)!,uid);
function sample(p:Profile,id:string,options:GearTrialV36Options={},gear=get('outfit_85_top')){
  const copy=structuredClone(p);
  copy.inventory.push(gear);
  const before=structuredClone(copy);
  const m=equipmentTrialMoves(copy,data,world).find(v=>v.skillId===id)!;
  const result=measureEquipment(data,world,copy,gear,m.slot,4,undefined,36,0,{...m.options,...options})!;
  expect(copy).toEqual(before);
  return result;
}
function power(p:Profile,id:string){
  expect(allocateSkillSp(p,id,5,36).ok).toBe(true);
  expect(allocateSkillTp(p,id,5,36).ok).toBe(true);
  return p;
}

describe('Inventory trials use the campaign parser and finish the selected action',()=>{
  it('separates carrying from the single low-tier finisher and spends only one cast',()=>{
    const p=build('berserker'),id='bz_extreme_overkill';
    const tap=sample(p,id,{singleMode:'tap'});
    expect(tap.frameCount).toBe(240);
    expect(tap.current).toMatchObject({casts:1,misses:0,hits:0,detail:{result:'utility'}});
    const full=sample(p,id);
    for(const side of [full.current,full.candidate])
      expect(side).toMatchObject({firstCastId:id,casts:1,hits:28,misses:0,detail:{swordTier:1,releases:1}});
  });
  it('distinguishes five shots, sustained fire, catches and secondary attacks',()=>{
    const p=build('ranger');
    expect(sample(p,'rg_multi_headshot').current).toMatchObject({hits:5,casts:1,detail:{stages:5}});
    const volley=sample(p,'rg_moving_shot');
    expect(volley.frameCount).toBeGreaterThan(240);
    expect(volley.current).toMatchObject({hits:45,casts:1});
    expect(sample(p,'rg_moving_shot',{singleMode:'tap'}).current.hits).toBe(0);
    expect(sample(p,'rg_double_gunhawk').current).toMatchObject({hits:11,casts:1,detail:{volleys:3}});
    expect(sample(build('striker'),'st_lightning_dance').current).toMatchObject({hits:12,detail:{extra:11}});
  });
  it('uses actual preparations and does not charge a support action with a miss',()=>{
    for(const [job,id,steps] of [['mechanic','mechanic_d',1],['spitfire','spitfire_q',1],
        ['battle_mage','battle_mage_chaser_launch',2]] as const){
      const t=sample(build(job),id);
      expect(t.single?.steps).toHaveLength(steps);
      expect(t.current).toMatchObject({casts:1,hits:1,firstCastId:id,misses:0});
    }
    expect(sample(build('nen_master'),'nen_master_s').current).toMatchObject({hits:0,misses:0,detail:{result:'utility'}});
  });
  it('keeps the second draw edge and heavy charge on the same input, in either direction',()=>{
    for(const [a,b] of [['lightsabre','zanbato'],['zanbato','lightsabre']] as const){
      const p=build('weapon_master');
      p.equipped.weapon=p.extendedEquipped!.weapon=weapon(a,'old');
      const v=sample(p,'wm_draw_sword',{},weapon(b,'new'));
      const [light,heavy]=a==='lightsabre'?[v.current,v.candidate]:[v.candidate,v.current];
      expect(light).toMatchObject({hits:2,casts:1,detail:{branch:'追加回斩'}});
      expect(heavy).toMatchObject({hits:1,casts:1,detail:{tier:2,branch:'巨剑蓄力'}});
      const ex=sample(p,'wm_draw_sword_ex',{},weapon(b,'new'));
      expect([ex.current.hits,ex.candidate.hits]).toEqual([1,1]);
    }
  });
  it('does not mix X into five-stage and seven-stage weapon swaps',()=>{
    const p=build('weapon_master');
    const id='wm_triple_slash';
    for(const direct of [true,false]){
      if(!direct)p.hotbarPages={weapon_master:{0:{layoutVersion:1,pageA:createEmptyHotbarPageMap(),pageB:createEmptyHotbarPageMap()}}};
      const v=sample(p,id,{},weapon('short_sword','other'));
      expect(v.current).toMatchObject({cast:true,casts:1,hits:7,detail:{stages:7}});
      expect(v.candidate).toMatchObject({cast:true,casts:1,hits:5,detail:{stages:5}});
      const rush=sample(p,'wm_raging_dragon',{},weapon('zanbato','heavy'));
      for(const side of [rush.current,rush.candidate])
        expect(side).toMatchObject({casts:1,hits:8,detail:{stages:4}});
    }
  });
  it('holds the last turn when the armor changes hitstop on manual triple slash',()=>{
    const p=build('weapon_master');
    p.hotbarPages={weapon_master:{0:{layoutVersion:1,pageA:createEmptyHotbarPageMap(),pageB:createEmptyHotbarPageMap()}}};
    const t=sample(p,'wm_triple_slash');
    expect([t.current.hits,t.candidate.hits]).toEqual([7,7]);
    expect(t.candidate.damage).toBeGreaterThan(t.current.damage);
  });
  it('keeps empty manual-only bars for both weapons that scale with empty keys',()=>{
    for(const [job,id,item] of [['ranger','rg_multi_headshot','wish_85_1_revolver'],
        ['weapon_master','wm_draw_sword','m3_epic_balmung_85']] as const){
      const p=build(job);
      const command=data.classPacks[job].skills.find(v=>v.id===id)!.command;
      const filled=sample(p,id,{manualSkillId:id,command},get(item));
      p.hotbarPages={[job]:{0:{layoutVersion:1,pageA:createEmptyHotbarPageMap(),pageB:createEmptyHotbarPageMap()}}};
      const empty=sample(p,id,{},get(item));
      expect(empty.candidate.balmungEmptySummary.effectiveEmptyCount).toBe(12);
      expect(empty.current.damage).toBe(filled.current.damage);
      expect(empty.candidate.damage).toBeGreaterThan(filled.candidate.damage*1.5);
      expect(empty.candidate.hits).toBe(filled.candidate.hits);
    }
  });
  it('keeps delayed and secondary contacts in timed samples without extending recorded input',()=>{
    for(const [job,id,hit] of [['mechanic','mechanic_ez10',3],['striker','st_lightning_dance',12]] as const){
      const p=build(job);
      expect(savePlan(p,0,'测试')).toBe(true);
      const move=equipmentTrialMoves(p,data,world).find(v=>v.skillId===id)!;
      const masks=trialInputs(move.slot,4,undefined,36,move.options.command);
      const before=structuredClone(p);
      const r=measurePlan(data,world,p,0,15,masks,36,0,move.options)!;
      expect(r.frameCount).toBe(900);
      expect(r.current).toMatchObject({firstCastId:id,hits:hit,misses:0,casts:1});
      expect(r.candidate).toEqual(r.current);
      expect(p).toEqual(before);
    }
  });
});

describe('TP follows the live move after timeline and equipment changes',()=>{
  it('carries duration through the eight-hit eruption or five-hit OV02 field',()=>{
    const id='bz_outrage_break',p=build('berserker');
    const normal=sample(p,id).current;
    power(p,id);
    const long=sample(p,id).current;
    expect(long.hits).toBe(8);
    expect(long.detail!.lastTick).toBeGreaterThan(normal.detail!.lastTick);
    p.ownedChronicleSets=['ov9_dark_blood'];
    expect(equipChronicleSet(p,'ov9_dark_blood')).toBeTruthy();
    expect(toggleCpTalisman(p,'voycp_berserker_E').equipped).toBe(true);
    const field=sample(p,id).current;
    expect(field.hits).toBe(5);
    expect(field.detail!.patches).toContain('ov9_dark_blood');
  });
  it('keeps the sword phantom autonomous, the blast unique and the fire seal shorter',()=>{
    const sword=build('sword_master');
    expect(sample(sword,'sm_d').current.hits).toBe(6);
    expect(sample(power(sword,'sm_d'),'sm_d').current.hits).toBe(7);
    const blast=sample(sword,'sm_q').current;
    const powered=sample(power(sword,'sm_q'),'sm_q').current;
    expect(powered.hits).toBe(3);
    expect(powered.cooldown).toBeLessThan(blast.cooldown);
    for(const jumpFirst of [true,false]){
      const ninja=build('kunoichi');
      const slow=sample(ninja,'kun_a',{jumpFirst}).current;
      const fast=sample(power(ninja,'kun_a'),'kun_a',{jumpFirst}).current;
      expect(fast.hits).toBe(slow.hits);
      expect(fast.firstTick).toBeLessThan(slow.firstTick);
    }
  });
  it('allows a 50-second summon to finish without clipping',()=>{
    const summon=sample(power(build('summoner'),'summoner_e'),'summoner_e');
    expect(summon.frameCount).toBe(3000);
    expect(summon.current.detail?.result).toBe('hit');
    expect(summon.current.detail!.lastTick).toBeGreaterThan(2700);
  });
});
