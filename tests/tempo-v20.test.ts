import {describe,it,expect} from 'vitest';
import {loadValidatedGameData,loadM1CampaignData,createStarterProfile,DungeonRunEngine,CombatSimulation,
  createEmptyRawInput,type WeaponRules} from '@core/index';
import {cancelWindow,cancelOpen} from '@core/combatTiming';
const core=loadValidatedGameData(),world=loadM1CampaignData(),idle=createEmptyRawInput;
function run(rules:WeaponRules=20){
  const p=createStarterProfile(world.gearPool);
  Object.assign(p,{level:85,jobId:'weapon_master',awakeningTier:3});
  const r=new DungeonRunEngine({coreData:core,m1Data:world,profile:p,weaponRules:rules,dungeon:world.dungeonById.lorien_1,difficulty:'normal'});
  r.enemies.splice(1);const e=r.enemies[0];
  Object.assign(e,{x:668,y:390,maxHp:1e9,hp:1e9,aiCooldownTicks:9999});
  e.def={...e.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(r.player,{x:600,y:390,facing:1});
  return r;
}
function contact(r:CombatSimulation|DungeonRunEngine){
  r.step({...idle(),attack:true});
  for(let i=0;i<30&&!r.player.hasHitCurrentAction;i++)r.step(idle());
  expect(r.player.hitstopTicks).toBeGreaterThan(0);
  expect(cancelOpen(r.player,r.weaponRules)).toBe(true);
}
describe('Input timing and enemy responses',()=>{
  for(const kind of ['field','dojo'])it('keeps a jump pressed and released in hitstop in '+kind,()=>{
    const r=kind==='field'?run():new CombatSimulation(core);
    if(r instanceof CombatSimulation){
      r.aiAttackEnabled=false;
      Object.assign(r.enemy,{x:r.player.x+68,y:r.player.y,invulnTicks:0});
    }
    contact(r);const facing=r.player.facing;
    r.step({...idle(),down:true,jump:true});
    expect(r.hitstopInput.queued).toBe(true);
    for(let i=0;i<20&&r.player.state!=='jump';i++)r.step(idle());
    expect(r.player.backstep).toBe(facing);
    expect(r.hitstopInput.queued).toBe(false);
  });
  it('gives the most recent skill precedence without extending the buffer past the freeze',()=>{
    const r=run();contact(r);r.player.hitstopTicks=13;
    r.step({...idle(),down:true,jump:true});
    r.step({...idle(),skillZ:true});
    for(let i=0;i<12;i++)r.step(idle());
    expect(r.player.activeSkill?.slotKey).toBe('Z');
    expect(r.player.backstep).toBeUndefined();
  });
  it('converts raw frame windows with the same rounding as hitboxes',()=>{
    const r=run();contact(r);
    const p=r.player,[start,end]=p.activeSkill!.allowsBasicCancelOutTicks!;
    for(const effective of [12,18,24,29,41]){
      p.skillEffectiveTotalTicks=effective;
      const [a,b]=cancelWindow(p,20)!;
      for(let t=0;t<effective;t++){
        const raw=Math.round(t*p.skillRawTotalTicks/effective);
        expect(t>=a&&t<=b).toBe(raw>=start&&raw<=end);
      }
      expect(cancelWindow(p,19)).toEqual([start,end]);
    }
  });
  it('does not grant cancel or repeated reflection on a blocked action',()=>{
    const r=run();const e=r.enemies[0];
    e.def={...e.def,aiStyle:'anton_agnes_boss'};e.agnesEyeOpen=true;
    const hp=r.player.hp;
    r.step({...idle(),attack:true});
    for(let i=0;i<18;i++)r.step(idle());
    expect(r.player.hp).toBe(hp-Math.max(25,Math.round(r.player.maxHp*.08)));
    expect(r.player.hasHitCurrentAction).toBe(false);
    expect(e.lastImpact).toBeUndefined();
  });
  it('keeps pre-V20 jump behavior on legacy replays and clears queued actions between rooms',()=>{
    const old=run(19);contact(old);old.step({...idle(),down:true,jump:true});
    expect(old.hitstopInput.queued).toBe(false);
    const r=run();contact(r);r.step({...idle(),down:true,jump:true});r.enterRoom('1_0','west');
    expect(r.hitstopInput.queued).toBe(false);
    expect(r.bufferedSlot).toBeUndefined();
  });
});
