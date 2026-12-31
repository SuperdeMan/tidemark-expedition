import {describe,expect,it} from 'vitest';
import {createStarterProfile,createDefaultAccountState,createEmptyRawInput,DungeonRunEngine,
  DualSlotSaveManager,MemoryStorageAdapter,loadM1CampaignData,loadValidatedGameData,applyMonsterCardEnchant,
  inheritEnhancementLossless,switchActiveLineageClass,readWorkshop,buildArenaMatchDungeon,verifyArenaReplayDeterminism,
  createAntonRaidSession,previewAntonOrder,useAntonTacticalOrder,recordAntonZoneClear,
  type ClassId,type PlayerCampaignProfile,type WeaponRules} from '@core/index';
import {weaponAttack} from '@core/weaponAttack';
import {gearComparison,measureEquipment} from '@core/gearReview';
import {bestFor} from '@core/journeyBook';

const core=loadValidatedGameData(), world=loadM1CampaignData();
const storage=()=>new DualSlotSaveManager(new MemoryStorageAdapter());
function hero(job:ClassId='weapon_master') {
  const p=createStarterProfile(world.gearPool);
  p.level=85; p.jobId='weapon_master'; p.awakeningTier=3;
  expect(switchActiveLineageClass(p,job,world.gearPool).switched).toBe(true);
  return p;
}
type Options=Partial<ConstructorParameters<typeof DungeonRunEngine>[0]>;
function run(profile:PlayerCampaignProfile,options:Options={}) {
  return new DungeonRunEngine({coreData:core,m1Data:world,dungeon:world.dungeonById.lorien_1,
    difficulty:'normal',seed:80523,profile,...options});
}
function strike(p:PlayerCampaignProfile,rules:WeaponRules=17) {
  const r=run(structuredClone(p),{weaponRules:rules});
  r.enemies.splice(1);
  const e=r.enemies[0];
  Object.assign(e,{x:668,y:390,hp:1e9,maxHp:1e9,aiCooldownTicks:9999});
  e.def={...e.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
  Object.assign(r.player,{x:600,y:390,facing:1});
  for(let i=0;i<240;i++)r.step({...createEmptyRawInput(),attack:i===0});
  expect(r.totalDamageDealt).toBeGreaterThan(0);
  return r.totalDamageDealt;
}

describe('V17 enchantment channels',()=>{
  it('checks all fourteen templates after enchanting, reinforcement, inheritance and reload',()=>{
    expect(world.monsterCards).toHaveLength(14);
    for(const card of world.monsterCards){
      const sm=storage(),p=hero(),account=createDefaultAccountState(p);
      account.workshopLevels.enchanter=10; sm.saveAccount(account);
      const source=p.equipped[card.targetSlot]!;
      source.reinforceLevel=9; source.refineLevel=5;
      const target={...source,uid:'heir',reinforceLevel:0,refineLevel:0};
      p.ownedCards[card.id]=1;
      expect(applyMonsterCardEnchant(p,source,card).success).toBe(true);
      const before=weaponAttack(p,world,p.equipped.weapon);
      expect(inheritEnhancementLossless(p,source,target).success).toBe(true);
      expect(source.enchantCardId).toBeNull();
      expect(target).toMatchObject({reinforceLevel:9,refineLevel:5,enchantCardId:card.id});
      p.equipped[card.targetSlot]=target;
      p.extendedEquipped![card.targetSlot==='weapon'?'weapon':'top']=target;
      sm.saveProfile(p);
      const loaded=sm.loadProfile().data!, attack=weaponAttack(loaded,world,loaded.equipped.weapon);
      expect(loaded.equipped[card.targetSlot]?.enchantCardId).toBe(card.id);
      const scale=(n=0)=>Math.round(n*136/100);
      expect(attack.enchant,card.id).toEqual({phys:scale(card.physAtkBonus),mag:scale(card.magAtkBonus),
        independent:scale(card.indepAtkBonus),str:scale(card.strBonus),int:scale(card.intBonus),
        fire:scale(card.elemDamageBonus?.fire),ice:scale(card.elemDamageBonus?.ice),
        light:scale(card.elemDamageBonus?.light),dark:scale(card.elemDamageBonus?.dark)});
      expect(attack.physGain).toEqual(before.physGain);
      expect(attack.indepGain).toEqual(before.indepGain);
      expect(attack.weaponCard?.grantElement??null).toBe(card.grantElement??null);
    }
  });
  it.each(['weapon_master','berserker','elementalist','asura'] as const)('matches real hits and same-target previews for %s',job=>{
    const p=hero(job), weapon=p.equipped.weapon!;
    const base=strike(p);
    const heir={...weapon,uid:'ferman',enchantCardId:'card_ferman_grandine'};
    p.inventory.push(heir);
    const preview=measureEquipment(core,world,p,heir,'X',4,undefined,17)!;
    expect(preview.current.damage).toBe(base);
    weapon.enchantCardId='card_nugol_worm';
    const nugol=strike(p);
    if(job==='weapon_master'||job==='berserker') expect(nugol).toBeGreaterThan(base);
    else expect(nugol).toBe(base);
    weapon.enchantCardId=heir.enchantCardId;
    const ferman=strike(p);
    expect(ferman).toBeGreaterThan(base);
    expect(preview.candidate.damage).toBe(ferman);
    p.workshopLevels=readWorkshop({enchanter:10});
    expect(strike(p)).toBeGreaterThan(ferman);
    weapon.enchantCardId=null;
    const rows=gearComparison(p,heir,world).rows;
    expect(rows.slice(0,4).map(row=>row.delta)).toEqual([61,61,61,44]);
  });
});

function biker(job:'asura'|'witch'='asura',rules:WeaponRules=17) {
  const p=hero(); p.explorerAssists=[job]; p.activeExplorerAssist=job;
  const r=run(p,{dungeon:world.dungeonById.ps_grandine,weaponRules:rules});
  r.enterRoom('1_0','west');
  const e=r.enemies.find(m=>m.def.id==='mob_kartel_biker')!;
  expect(e.toughness.current).toBe(135);
  r.enemies.splice(0,r.enemies.length,e);
  e.hp=e.maxHp=1e8; r.player.invulnTicks=9999;
  return {p,r,e};
}
describe('V17 supports',()=>{
  it.each([['asura',240,65],['witch',300,70]] as const)('%s interrupts a windup and prevents retaliation for the announced duration',(job,ticks,chip)=>{
    const {r,e}=biker(job);
    Object.assign(e,{aiState:'windup',aiTick:28});
    r.summonExplorerAssist();
    expect(e.toughness.current).toBe(135-chip);
    expect(e).toMatchObject({state:'hitstun',aiState:'idle',aiTick:0,supportHoldTicks:ticks});
    for(let t=1;t<ticks;t++)r.step(createEmptyRawInput());
    expect(e).toMatchObject({state:'hitstun',aiState:'idle',supportHoldTicks:1,activeHitboxes:[]});
    r.step(createEmptyRawInput());
    expect(e.supportHoldTicks).toBe(0);
    for(let t=0;t<500 && e.aiState==='idle';t++)r.step(createEmptyRawInput());
    expect(e.aiState).not.toBe('idle');
  });
  it('does not stack a hold on a break, refresh an existing break, or hit an invulnerable target',()=>{
    const {r,e}=biker(); e.toughness.current=60;
    r.summonExplorerAssist(); expect(e.state).toBe('groggy'); expect(r.groggyBreaks).toBe(1);
    e.toughness.phaseRemainingTicks=12; r.explorerAssistCooldownTicks=0;
    r.summonExplorerAssist(); expect(e.toughness.phaseRemainingTicks).toBe(12);
    expect(e.supportHoldTicks).toBe(0); expect(r.groggyBreaks).toBe(1);
    const shield=biker(); shield.e.invulnTicks=30; shield.r.summonExplorerAssist();
    expect(shield.e.hp).toBe(1e8); expect(shield.e.toughness.current).toBe(135);
  });
  it('converts holds on anchored and fortified targets into poise, preserving v16 behavior',()=>{
    for(const anchored of [true,false]){
      const {r,e}=biker(); e.def={...e.def,anchored}; if(!anchored)e.affixes=['fortified'];
      r.summonExplorerAssist();
      expect(e.toughness.current).toBe(50); expect(e.state).not.toBe('hitstun');
    }
    const old=biker('asura',16); old.r.summonExplorerAssist();
    expect(old.e.toughness.current).toBe(6); expect(old.e.state).toBe('idle');
    const unregistered=biker(); unregistered.p.explorerAssists=[];
    unregistered.r.summonExplorerAssist(); expect(unregistered.r.explorerAssistCooldownTicks).toBe(0);
  });
  it('scales actual damage, guard, healing and buff duration while keeping doll charges and cooldowns',()=>{
    for(const id of ['doll_no28','doll_aganzo','doll_vaughn']){
      const {p,r,e}=biker(); p.workshopLevels=readWorkshop({animator:10});
      p.activeSupportDollId=id; p.ownedDolls={[id]:1};
      r.player.invulnTicks=0; r.player.hp=r.player.mp=1;
      r.summonSupportDoll();
      expect(p.ownedDolls[id]).toBe(0); expect(r.summonSupportDoll()).toBeNull();
      expect(r.supportDollCooldownTicks).toBe(world.dollById[id].cooldownSec*60);
      if(id==='doll_no28'){
        expect(r.player.invulnTicks).toBe(348);
        expect(r.player.hp).toBe(1+Math.round(r.player.maxHp*44/100));
        expect(r.player.mp).toBe(1+Math.round(r.player.maxMp*44/100));
      }else if(id==='doll_aganzo'){
        expect(1e8-e.hp).toBe(79931); expect(e.toughness.current).toBe(70);
      }else expect(r.player.buffs).toContainEqual(expect.objectContaining({remainingTicks:1740,strBonus:261,skillAttackPct:29}));
    }
  });
});

describe('V17 field records and arena',()=>{
  it.each([[true,false],[false,true],[true,true],[false,false]])('keeps assistance on the gate and through settlement %s to %s',(start,later)=>{
    const sm=storage(), p=hero(); p.assistMode=start;
    run(p,{saveManager:sm}).enterRoom('1_0','west');
    const resumed=sm.loadProfile().data!; resumed.assistMode=later; sm.saveProfile(resumed);
    run(resumed,{saveManager:sm,resumeSnapshot:resumed.activeRun});
    const final=sm.loadProfile().data!; final.assistMode=false;
    expect(final.activeRun?.assisted).toBe(start||later);
    const r=run(final,{saveManager:sm,resumeSnapshot:final.activeRun});
    r.enterRoom(r.dungeon.rooms.find(m=>m.type==='boss')!.coord,'west');
    r.enemies.length=0; r.tick=795; r.step(createEmptyRawInput());
    expect(sm.redeemPendingSettlement(final,false).redeemedNow).toBe(true);
    expect(final.journey?.recent[0]).toMatchObject({assisted:start||later,ticks:796});
    expect(bestFor(final,'lorien_1','normal',false)?.ticks).toBe(start||later?undefined:796);
  });
  it('keeps old mid-stage progress payable but unranked when no history is available',()=>{
    const sm=storage(), p=hero(); run(p,{saveManager:sm}).enterRoom('1_0','west');
    const gate=p.activeRun!; gate.assisted=undefined; gate.priorAssistUnknown=undefined; gate.weaponRules=16;
    const r=run(p,{saveManager:sm,resumeSnapshot:gate});
    r.enterRoom(r.dungeon.rooms.find(m=>m.type==='boss')!.coord,'west');
    r.enemies.length=0; r.step(createEmptyRawInput());
    expect(sm.redeemPendingSettlement(p,false).redeemedNow).toBe(true);
    expect(p.journey?.recent[0].priorAssistUnknown).toBe(true);
    expect(bestFor(p,'lorien_1','normal',false)).toBeUndefined();
  });
  it('keeps ranked opposition identical with assistance on or off and practice isolated',()=>{
    const p=hero(), opts={dungeon:buildArenaMatchDungeon(1),isArenaMatch:true,seed:1993};
    const standard=run(p,opts); p.assistMode=true;
    const other=run(p,opts);
    expect(other.enemies[0].atkPower).toBe(standard.enemies[0].atkPower);
    expect(other.assistActive).toBe(false);
    const sm=storage(); sm.saveProfile(p); const snapshot=structuredClone(p);
    const practice=run(p,{...opts,saveManager:sm,arenaPractice:true});
    expect(practice.enemies[0].atkPower).toBeLessThan(standard.enemies[0].atkPower);
    practice.enemies.length=0; practice.step(createEmptyRawInput());
    expect(practice.status).toBe('cleared');
    expect(practice.arenaLastReplay).toBeFalsy(); expect(p).toEqual(snapshot);
    expect(sm.loadProfile().seq).toBe(1);
  });
  it.each([15,16,17] as const)('replays a real rules %i victory after the account changes',rules=>{
    const p=hero('elementalist'); p.assistMode=true; p.awakeningTier=2;
    p.workshopLevels=readWorkshop({enchanter:8}); p.equipped.weapon!.enchantCardId='card_ferman_grandine';
    const r=run(p,{dungeon:buildArenaMatchDungeon(1),weaponRules:rules,isArenaMatch:true,seed:81400,saveManager:storage()});
    expect(r.assistActive).toBe(rules<17);
    for(let tick=0;tick<2800 && r.status==='playing';tick++) {
      const input=createEmptyRawInput(),e=r.enemies[0],a=r.player;
      input.left=a.x>e.x+60;input.right=a.x<e.x-60;input.up=a.y>e.y+12;input.down=a.y<e.y-12;
      if(tick%5===0)input.quickSlots[['A','S','D','R','E','H','T'][Math.floor(tick/5)%7]]=true;
      input.attack=tick%5===1; r.step(input);
    }
    expect(r.status).toBe('cleared'); expect(p.arenaWins).toBe(1); expect(p.arenaTier).toBe(2);
    p.workshopLevels=readWorkshop(); p.assistMode=false;
    expect(verifyArenaReplayDeterminism(core,r.arenaLastReplay!,world).matchesLiveMatch).toBe(true);
  });
});

describe('V17 capped tactical orders',()=>{
  it('only spends orders for an effective change, including the last point and the phase switch',()=>{
    const p=hero(), s=createAntonRaidSession(p);
    const before=structuredClone(s);
    expect(useAntonTacticalOrder(s,'reinforce_garrison').ok).toBe(false); expect(s).toEqual(before);
    s.smokeClears=2; s.legClears=1;
    expect(useAntonTacticalOrder(s,'cannon_barrage').ok).toBe(false);
    recordAntonZoneClear(s,'anton_leg_pillar',10,p,world.gearPool);
    expect(s.phase).toBe('phase2_annihilate'); s.volcanoBarrierPct=12; s.garrisonStability=99;
    expect(previewAntonOrder(s,'reinforce_garrison').effect).toContain('+1%');
    expect(useAntonTacticalOrder(s,'reinforce_garrison').ok).toBe(true); expect(s.garrisonStability).toBe(100);
    expect(useAntonTacticalOrder(s,'cannon_barrage').ok).toBe(true); expect(s.volcanoBarrierPct).toBe(0);
    expect(useAntonTacticalOrder(s,'cannon_barrage').ok).toBe(false); expect(s.tacticalOrdersRemaining).toBe(1);
    expect(useAntonTacticalOrder(s,'war_cry_buff').ok).toBe(true); expect(s.tacticalOrdersRemaining).toBe(0);
    expect(useAntonTacticalOrder(s,'war_cry_buff').ok).toBe(false);
  });
  it('retains a later order across the old sortie settlement, and rejects capped or expired spends',()=>{
    const p=hero(), s=createAntonRaidSession(p); p.activeAntonRaid=s;
    s.activeZoneId='anton_black_smoke'; useAntonTacticalOrder(s,'war_cry_buff');
    const r=run(p,{isAntonRaid:true,dungeon:world.dungeonById.anton_black_smoke,antonDamageBonusPct:s.nextSortieDamageBonusPct});
    expect(r.antonDamageBonusPct).toBe(15);
    useAntonTacticalOrder(s,'war_cry_buff'); expect(useAntonTacticalOrder(s,'war_cry_buff').ok).toBe(false);
    recordAntonZoneClear(s,'anton_black_smoke',20,p,world.gearPool);
    expect(s.nextSortieDamageBonusPct).toBe(15); s.phase='failed';
    expect(useAntonTacticalOrder(s,'war_cry_buff').ok).toBe(false); expect(s.tacticalOrdersRemaining).toBe(1);
  });
});
