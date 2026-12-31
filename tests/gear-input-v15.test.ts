import { describe,expect,it } from 'vitest';
import { createDefaultAccountState, commandIssue, bindingConflict, validKeybindings, DEFAULT_KEYBINDINGS, loadValidatedGameData,
  createEmptyRawInput, createStarterProfile, instantiateGear, loadM1CampaignData, DungeonRunEngine, DualSlotSaveManager,
  MemoryStorageAdapter, equipGearToExtendedSlot, unequipExtendedSlot, equipSkillRune, unequipSkillRune,
  toggleBuffSwapRegisteredGear, upgradeBuffSwapLevel, getBuffSwapSummary, swapPrice, hydrateProfileDefaults, disassembleGear, emptyShortcuts, SHORTCUT_SLOTS, gearSlot, claimHonor, honorGear, ALL_SIXTEEN_GEAR_SLOTS, CommandInputParser,
  type SkillRuneColor, type ClassId } from '@core/index';
import { gearURL } from '@render/worldLooks';
import { existsSync } from 'node:fs';
import { selectedSkills, techniques } from '@core/skillOptions';

const world=loadM1CampaignData(), core=loadValidatedGameData();
function make(job:ClassId='weapon_master') {
  const p=createStarterProfile(world.gearPool);
  p.jobId=job;p.level=85;p.awakeningTier=3;
  return p;
}
const field=(profile:ReturnType<typeof make>)=>new DungeonRunEngine({profile,coreData:core,m1Data:world,
  dungeon:world.dungeonById.lorien_1,difficulty:'normal',seed:80523});

describe('v15 equipment boundaries',()=>{
  it('enforces the same level, type, lineage and slot constraints at every equip entry',()=>{
    const p=createStarterProfile(world.gearPool);
    const chest=instantiateGear(world.gearPool.find(g=>g.id==='m3_epic_natural_guardian_85')!,'rare');
    p.inventory.push(chest);
    const before=structuredClone(p);
    for (const slot of ALL_SIXTEEN_GEAR_SLOTS) expect(equipGearToExtendedSlot(p,chest.uid,slot).success).toBe(false);
    expect(p).toEqual(before);
    const rejected=instantiateGear(world.gearPool.find(g=>g.weaponSubType==='rod')!,'rod');
    p.level=85;p.inventory.push(rejected);
    expect(equipGearToExtendedSlot(p,rejected.uid).success).toBe(false);
    chest.subSlot='title';
    expect(equipGearToExtendedSlot(p,chest.uid,'title').success).toBe(false);
    expect(equipGearToExtendedSlot(p,chest.uid).slot).toBe('top');
    expect(unequipExtendedSlot(p,'top')).toBe(true);
    expect(p.inventory.filter(g=>g.uid===chest.uid)).toHaveLength(1);
  });
  it('returns illegal old items to the bag once without stripping reinforcement',()=>{
    const p=createStarterProfile(world.gearPool);
    const chest=instantiateGear(world.gearPool.find(g=>g.id==='m3_epic_natural_guardian_85')!,'bad');
    chest.subSlot='title';chest.reinforceLevel=12;chest.enchantCardId='test';
    p.extendedEquipped!.title=chest;
    const sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    sm.saveProfile(p);
    const fixed=sm.loadProfile().data!;
    expect(fixed.inventory).toContainEqual({...chest,subSlot:'top'});
    expect(fixed.extendedEquipped?.title).toBeNull();
    expect(field(fixed).player.maxHp).toBe(818);
    sm.saveProfile(fixed);
    expect(sm.loadProfile().data?.inventory).toHaveLength(1);
  });
  it('releases the registered bonus on dismantle or vault deposit without removing permanent upgrades',()=>{
    const p=make();
    p.buffSwapBonusLevel=1;
    p.inventory.push(...[0,1,2].map(i=>instantiateGear(world.gearPool[i],'g'+i)));
    for(const g of p.inventory)toggleBuffSwapRegisteredGear(p,g.uid);
    expect(p.buffSwapBonusLevel).toBe(3);
    disassembleGear(p,'g0');
    expect(p.buffSwapBonusLevel).toBe(2);
    const sm=new DualSlotSaveManager(new MemoryStorageAdapter());
    const account=createDefaultAccountState(p);
    sm.depositGearToSharedVault(p,account,'g1');
    expect(p.buffSwapBonusLevel).toBe(1);
    toggleBuffSwapRegisteredGear(p,'g2');
    expect(p.buffSwapBonusLevel).toBe(1);
    expect(p.buffSwapRegisteredUids).toEqual([]);
  });
  it('separates permanent buff swap upgrades from temporary registered items across save/reload and legacy saves',()=>{
    const makeWithRegistered=(registeredCount:number)=>{
      const p=make();
      p.purchasedSwapLevel=0;
      p.buffSwapBonusLevel=0;
      p.materials.gold=200000;
      p.materials.interdimensionalFragments=200;
      for(let i=0;i<registeredCount;i++){
        const g=instantiateGear(world.gearPool[i % world.gearPool.length],`reg_${i}`);
        p.inventory.push(g);
        toggleBuffSwapRegisteredGear(p,g.uid);
      }
      return p;
    };

    // P=0 with R=0, 9, 10: each buys +1 permanent at 15 frags / 8,000 gold
    for(const regCount of [0,9,10]){
      const p=makeWithRegistered(regCount);
      const before=getBuffSwapSummary(p);
      expect(before).toMatchObject({
        purchasedLevel:0,
        registeredCount:regCount,
        effectiveLevel:regCount,
        canPurchase:true,
        fragCost:15,
        goldCost:8000,
      });
      const res=upgradeBuffSwapLevel(p);
      expect(res).toMatchObject({
        success:true,
        purchasedLevel:1,
        effectiveLevel:Math.max(1,regCount),
        newLevel:Math.max(1,regCount),
      });
      expect(p.purchasedSwapLevel).toBe(1);
      expect(p.buffSwapBonusLevel).toBe(Math.max(1,regCount));
      expect(p.materials.interdimensionalFragments).toBe(200-15);
      expect(p.materials.gold).toBe(200000-8000);
    }

    // P=1, R=9 and R=10: unregister all, persist and reload -> P=1, effective=1, next price 20 / 12,000
    for(const regCount of [9,10]){
      const p=makeWithRegistered(regCount);
      expect(upgradeBuffSwapLevel(p).success).toBe(true);
      for(const uid of [...(p.buffSwapRegisteredUids??[])])toggleBuffSwapRegisteredGear(p,uid);
      const sm=new DualSlotSaveManager(new MemoryStorageAdapter());
      sm.saveProfile(p);
      const reloaded=sm.loadProfile().data!;
      expect(reloaded.purchasedSwapLevel).toBe(1);
      expect(reloaded.buffSwapBonusLevel).toBe(1);
      expect(reloaded.buffSwapRegisteredUids).toEqual([]);
      expect(swapPrice(reloaded)).toEqual({fragCost:20,goldCost:12000});
      expect(getBuffSwapSummary(reloaded)).toMatchObject({
        purchasedLevel:1,
        registeredCount:0,
        effectiveLevel:1,
        canPurchase:true,
        fragCost:20,
        goldCost:12000,
      });
    }

    // P=9, R=10: buy twice -> first charges 60 frags / 44,000 gold -> P=10; second rejected without deduction
    const nearMax=makeWithRegistered(10);
    nearMax.purchasedSwapLevel=9;
    nearMax.materials.interdimensionalFragments=120;
    nearMax.materials.gold=100000;
    const buy10=upgradeBuffSwapLevel(nearMax);
    expect(buy10).toMatchObject({success:true,purchasedLevel:10,effectiveLevel:10});
    expect(nearMax.materials.interdimensionalFragments).toBe(60);
    expect(nearMax.materials.gold).toBe(56000);
    expect(getBuffSwapSummary(nearMax).canPurchase).toBe(false);
    const buy11=upgradeBuffSwapLevel(nearMax);
    expect(buy11.success).toBe(false);
    expect(nearMax.materials.interdimensionalFragments).toBe(60);
    expect(nearMax.materials.gold).toBe(56000);

    // Shortage by 1 fragment or 1 gold rejects without mutating balance or levels
    const shortFrag=makeWithRegistered(5);
    shortFrag.materials.interdimensionalFragments=14;
    shortFrag.materials.gold=8000;
    expect(upgradeBuffSwapLevel(shortFrag).success).toBe(false);
    expect(shortFrag.purchasedSwapLevel).toBe(0);
    expect(shortFrag.materials.interdimensionalFragments).toBe(14);
    expect(shortFrag.materials.gold).toBe(8000);

    const shortGold=makeWithRegistered(5);
    shortGold.materials.interdimensionalFragments=15;
    shortGold.materials.gold=7999;
    expect(upgradeBuffSwapLevel(shortGold).success).toBe(false);
    expect(shortGold.purchasedSwapLevel).toBe(0);
    expect(shortGold.materials.interdimensionalFragments).toBe(15);
    expect(shortGold.materials.gold).toBe(7999);

    // Legacy save missing purchasedSwapLevel preserves buffSwapBonusLevel as floor without mutating on hydrate
    const legacy=make();
    delete legacy.purchasedSwapLevel;
    legacy.buffSwapBonusLevel=4;
    legacy.buffSwapRegisteredUids=[];
    legacy.materials.interdimensionalFragments=34;
    legacy.materials.gold=50000;
    hydrateProfileDefaults(legacy);
    expect(legacy.purchasedSwapLevel).toBeUndefined();
    expect(legacy.buffSwapBonusLevel).toBe(4);
    expect(getBuffSwapSummary(legacy)).toMatchObject({
      purchasedLevel:4,
      registeredCount:0,
      effectiveLevel:4,
      fragCost:35,
      goldCost:24000,
    });
    expect(upgradeBuffSwapLevel(legacy).success).toBe(false);
    expect(legacy.purchasedSwapLevel).toBeUndefined();
    legacy.materials.interdimensionalFragments=35;
    expect(upgradeBuffSwapLevel(legacy)).toMatchObject({success:true,purchasedLevel:5,effectiveLevel:5});
    expect(legacy.purchasedSwapLevel).toBe(5);
    expect(legacy.buffSwapBonusLevel).toBe(5);
  });
  it('offers all 16 slot types with local icons and keeps honor rewards gated and single-use',()=>{
    const p=make();
    expect(new Set(world.gearPool.map(gearSlot))).toEqual(new Set(ALL_SIXTEEN_GEAR_SLOTS));
    for(const g of world.gearPool.filter(g=>/^(honor|trail)_/.test(g.id))) {
      expect(existsSync('public'+gearURL(g.id))).toBe(true);
      if(g.id.startsWith('honor_'))continue;
      p.inventory.push(instantiateGear(g,g.id));
      expect(equipGearToExtendedSlot(p,g.id).slot).toBe(g.subSlot);
    }
    for (const h of honorGear) {
      expect(claimHonor(p,h.id)).toBe(false);
      if(h.dropSource?.kind!=='honor')throw Error('missing honor source');
      p.clearedDungeons.push(h.dropSource.dungeonId);
      expect(claimHonor(p,h.id)).toBe(true);
      expect(claimHonor(p,h.id)).toBe(false);
      expect(equipGearToExtendedSlot(p,p.inventory.at(-1)!.uid).slot).toBe(h.subSlot);
    }
  });
});

describe('v15 combat and input',()=>{
  it('applies multiplicative rune modifiers to the actual cast and matches the expanded outer edge',()=>{
    function hit(colors: SkillRuneColor[],distance:number) {
      const p=make(), id='wm_draw_sword';
      for (const [index,color] of colors.entries()) {
        const cooldownPct=color==='blue'?-4:color==='red'?4:0;
        const rune={id:'r'+index,name:'test',color,targetSkillId:id,damagePct:0,cooldownPct,rangePct:color==='yellow'?8:0};
        expect(equipSkillRune(p,rune).ok).toBe(true);
        if(color==='purple')unequipSkillRune(p,rune.id);
      }
      const r=field(p),foe=r.enemies[0];
      r.enemies.splice(1);
      foe.def={...foe.def,anchored:true,moveSpeedX:0,moveSpeedY:0};
      Object.assign(foe,{x:450+distance,y:390,hp:1e7,maxHp:1e7,aiCooldownTicks:500});
      Object.assign(r.player,{x:450,y:390,facing:1});
      r.step({...createEmptyRawInput(),quickSlots:{G:true}});
      const cooldown=r.player.cooldowns[id];
      let reach=0;
      for (let i=0;i<100;i++) {
        r.step(createEmptyRawInput());
        for(const b of r.player.activeHitboxes)reach=Math.max(reach,b.xMax-450+foe.def.hurtboxHalfW);
      }
      return {cooldown,reach,damage:r.totalDamageDealt};
    }
    const ref=hit([],50);
    expect(ref.cooldown).toBe(720);
    expect(hit(['blue'],50).cooldown).toBe(691);
    expect(hit(['red'],50).cooldown).toBe(749);
    expect(hit(['blue','blue','red'],50).cooldown).toBe(Math.round(720*.96*.96*1.04));
    expect(hit(['purple'],50)).toEqual(ref);
    expect(hit([],ref.reach+1).damage).toBe(0);
    expect(hit(['yellow'],ref.reach+1).damage).toBeGreaterThan(0);
  });

  it('rejects occupied and reserved keys, including stale assignments from old saves',()=>{
    for(const key of ['Digit1','Digit2','Digit3','Digit4','Digit5','KeyB','Escape','ArrowDown','Tab','F1','KeyA']) {
      expect(bindingConflict(DEFAULT_KEYBINDINGS,'attack',key)).not.toBe('');
      const fixed=validKeybindings({...DEFAULT_KEYBINDINGS,attack:key});
      expect(fixed.attack).toBe('KeyX');
      expect(new Set(Object.values(fixed)).size).toBe(Object.keys(fixed).length);
    }
    expect(validKeybindings({...DEFAULT_KEYBINDINGS,attack:'KeyJ'}).attack).toBe('KeyJ');
  });

  it('counts only unique quick slots, keeps Z fixed and permits direction commands when the slot is empty',()=>{
    expect(emptyShortcuts(['X','Z','A','A','unknown'])).toEqual(['A']);
    const p=make('asura');
    p.emptiedQuickSlots=[...SHORTCUT_SLOTS,'Z'];
    const r=field(p);
    r.step({...createEmptyRawInput(),quickSlots:{A:true}});
    expect(r.player.activeSkill).toBeNull();
    r.step({...createEmptyRawInput(),skillZ:true});
    expect(r.player.activeSkill?.id).toBe('asura_z');
    const cmd=field(p);
    cmd.step({...createEmptyRawInput(),right:true});
    cmd.step({...createEmptyRawInput(),skillZ:true});
    expect(cmd.player.activeSkill?.id).toBe('asura_a');
  });

  it('accepts all 516 voyage commands in both directions and inherits the correct slot command for all alternatives',()=>{
    let count=0;
    for (const pack of Object.values(core.classPacks)) {
      if (!pack.skills[0].id.startsWith('voy_')) continue;
      const skills=selectedSkills(pack,[],35);
      for (const skill of skills.filter(s=>SHORTCUT_SLOTS.includes(s.slotKey))) {
        expect(commandIssue(skills,skill.slotKey,skill.command)).toBe('');
        count++;
        for(const face of [-1,1] as const) {
          const parser=new CommandInputParser();
          let t=0;
          for (const step of skill.command.slice(0,-1)){
            const raw=createEmptyRawInput();
            if(step==='Up')raw.up=true;
            if(step==='Down')raw.down=true;
            if(step==='Forward')raw[face===1?'right':'left']=true;
            parser.step(t++,raw,face,skills);
            parser.step(t++,createEmptyRawInput(),face,skills);
          }
          const end=skill.command.at(-1);
          const result=parser.step(t,{...createEmptyRawInput(),space:end==='Space',skillZ:end==='Z'},face,skills);
          expect(result.skill?.id).toBe(skill.id);
        }
      }
    }
    expect(count).toBe(516);
    for (const tech of techniques) {
      const pack=core.classPacks[tech.job as ClassId];
      const selected=selectedSkills(pack,[tech.id]).find(s=>s.id===tech.id)!;
      expect(selected.command.length,tech.id).toBeGreaterThanOrEqual(2);
      expect(selectedSkills(pack,[tech.id],14).find(s=>s.id===tech.id)?.command).toHaveLength(0);
    }
  });
});
