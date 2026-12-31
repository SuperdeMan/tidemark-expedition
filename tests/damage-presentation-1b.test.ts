import { describe, it, expect } from 'vitest';
import {
  CombatSimulation,
  DungeonRunEngine,
  createEmptyRawInput,
  loadValidatedGameData,
  loadM1CampaignData,
  createStarterProfile,
  type ActiveStatusInstance,
  type FloatingDamageNumber,
} from '@core/index';
import {
  layoutFloatingDamageNumbers,
  mainPopMultiplier,
  resolveDamageDisplayTier,
} from '@render/damagePresentation';

function makeFloat(overrides: Partial<FloatingDamageNumber> & { id: number }): FloatingDamageNumber {
  return {
    value: 1000,
    x: 600,
    y: 360,
    z: 40,
    kind: 'yellow',
    isCounter: false,
    isBack: false,
    createdTick: 10,
    ...overrides,
  };
}

describe('1B.1-04 / 1B.2-09 floating damage presentation & grouping', () => {
  it('keeps each electrocution tick visible around a packed seven-companion formation', () => {
    const reserved = [[428,303],[497,313],[669,303],[738,313],[428,233],[497,243],[669,233]]
      .map(([x,y])=>({left:x-31,right:x+31,top:y-66,bottom:y}));
    const nums: FloatingDamageNumber[] = [];
    for (let i=0;i<10;i++) {
      const at = {x:583,y:390,z:92,targetUid:1,createdTick:286+4*i};
      nums.push(
        makeFloat({...at,id:i*4,groupId:i,source:'main',kind:'crit',value:45650,partIndex:0}),
        makeFloat({...at,id:i*4+1,groupId:i,source:'bonus',kind:'white',value:10043,label:'精灵王齐射 22% 白字',partIndex:1}),
      );
      for (let n=2;n<=3;n++) nums.push(makeFloat({...at,id:i*4+n,source:'status',kind:'status',
        label:'感电雷击',statusType:'electrocution',value:294}));
    }
    const result=layoutFloatingDamageNumbers(nums,330,{reserved,companionCount:7});
    expect(result.size).toBe(nums.length);
    expect([...result.values()].filter(row=>row.text==='感电 294')).toHaveLength(20);
    for (const {bounds:b} of result.values()) {
      for(const r of reserved)expect(b.right<=r.left||b.left>=r.right||b.bottom<=r.top||b.top>=r.bottom).toBe(true);
    }
  });

  it('groups 1 main hit + 3 bonus white hits under one anchor with monotonic vertical stacking and pop curve', () => {
    const nums: FloatingDamageNumber[] = [
      makeFloat({
        id: 101,
        value: 54000,
        kind: 'crit',
        isCounter: true,
        isBack: true,
        source: 'main',
        groupId: 101,
        targetUid: 7,
        partIndex: 0,
      }),
      makeFloat({
        id: 102,
        value: 8100,
        kind: 'white',
        source: 'bonus',
        groupId: 101,
        targetUid: 7,
        partIndex: 1,
      }),
      makeFloat({
        id: 103,
        value: 5400,
        kind: 'white',
        source: 'bonus',
        groupId: 101,
        targetUid: 7,
        partIndex: 2,
      }),
      makeFloat({
        id: 104,
        value: 2700,
        kind: 'white',
        source: 'bonus',
        groupId: 101,
        targetUid: 7,
        partIndex: 3,
      }),
    ];

    // Check pop curve at tick 0 (0.8), tick 2 (1.15 peak), tick 6 (1.0 settled)
    expect(mainPopMultiplier(0, false)).toBeCloseTo(0.8, 4);
    expect(mainPopMultiplier(2, false)).toBeCloseTo(1.15, 4);
    expect(mainPopMultiplier(6, false)).toBeCloseTo(1.0, 4);
    expect(mainPopMultiplier(2, true)).toBe(1);

    const layoutAtPeak = layoutFloatingDamageNumbers(nums, 12);
    const main = layoutAtPeak.get(101)!;
    const b1 = layoutAtPeak.get(102)!;
    const b2 = layoutAtPeak.get(103)!;
    const b3 = layoutAtPeak.get(104)!;

    expect(main.tier).toBe('crit');
    expect(main.text).toBe('54,000');
    expect(main.badgeText).toBe('破招·背击');
    expect(main.badgeY).toBeLessThan(main.y);
    expect(main.scale).toBeCloseTo(1.15, 4);
    expect(main.starburst).not.toBeNull();

    // All bonus white hits align directly below main hit on same horizontal anchor
    expect(b1.x).toBe(main.x);
    expect(b2.x).toBe(main.x);
    expect(b3.x).toBe(main.x);
    expect(b1.y).toBeGreaterThan(main.y);
    expect(b2.y).toBeGreaterThan(b1.y);
    expect(b3.y).toBeGreaterThan(b2.y);
    expect(b1.tier).toBe('white');
    expect(b1.badgeText).toBe('');
    expect(b1.starburst).toBeNull();

    // simplifiedEffects disables pop & starburst without losing numbers or dual badges
    const simpleLayout = layoutFloatingDamageNumbers(nums, 12, { simplifiedEffects: true });
    expect(simpleLayout.get(101)!.scale).toBe(1.0);
    expect(simpleLayout.get(101)!.starburst).toBeNull();
    expect(simpleLayout.get(101)!.text).toBe('54,000');
    expect(simpleLayout.get(101)!.badgeText).toBe('破招·背击');
    expect(simpleLayout.size).toBe(4);
  });

  it('projects wide rooms before resolving clustered hits around the hero and the right edge',()=>{
    const anchor={left:702,right:826,top:234,bottom:368};
    const input=[1400,1420,1440,1930].map((x,i)=>makeFloat({
      id:i+1,x,source:'main',groupId:i+1,targetUid:42,value:123456,isCounter:true,
    }));
    const result=[...layoutFloatingDamageNumbers(input,12,{viewportLeft:640,reserved:[anchor]}).values()];
    const blocked=[anchor];
    for(const {bounds:b} of result){
      expect(b.right).toBeLessThanOrEqual(1280);
      for(const a of blocked)expect(a.left>=b.right||a.right<=b.left||a.top>=b.bottom||a.bottom<=b.top).toBe(true);
      blocked.push(b);
    }
    expect(result[0].x).toBeLessThan(970);
    expect(result[3].x).toBeGreaterThan(1100);
    expect(input[0].x).toBe(1400);
  });

  it('P1 · 04/09: separates different targets at identical coordinates, prevents edge clipping, and keeps independent badges inside stage bounds', () => {
    const nums: FloatingDamageNumber[] = [
      // Target 1 at x=530
      makeFloat({ id: 1, x: 530, y: 380, z: 30, value: 123456, kind: 'crit', isCounter: true, isBack: true, source: 'main', groupId: 1, targetUid: 1, partIndex: 0 }),
      makeFloat({ id: 2, x: 530, y: 380, z: 30, value: 12345, kind: 'white', label: '附加伤害', source: 'bonus', groupId: 1, targetUid: 1, partIndex: 1 }),
      makeFloat({ id: 3, x: 530, y: 380, z: 30, value: 12346, kind: 'white', label: '附加伤害', source: 'bonus', groupId: 1, targetUid: 1, partIndex: 2 }),
      // Target 2 at the EXACT same coordinates x=530
      makeFloat({ id: 4, x: 530, y: 380, z: 30, value: 879001, kind: 'crit', isCounter: true, isBack: true, source: 'main', groupId: 4, targetUid: 2, partIndex: 0 }),
      makeFloat({ id: 5, x: 530, y: 380, z: 30, value: 87900, kind: 'white', label: '附加伤害', source: 'bonus', groupId: 4, targetUid: 2, partIndex: 1 }),
      makeFloat({ id: 6, x: 530, y: 380, z: 30, value: 87901, kind: 'white', label: '附加伤害', source: 'bonus', groupId: 4, targetUid: 2, partIndex: 2 }),
      // Left-edge long number with dual badge at x=20
      makeFloat({ id: 7, x: 20, y: 380, z: 30, value: 397275, kind: 'crit', isCounter: true, isBack: true, source: 'main', groupId: 7, targetUid: 3, partIndex: 0 }),
      makeFloat({ id: 8, x: 20, y: 380, z: 30, value: 39727, kind: 'white', label: '附加伤害', source: 'bonus', groupId: 7, targetUid: 3, partIndex: 1 }),
      // Right-edge long number at x=1265
      makeFloat({ id: 9, x: 1265, y: 380, z: 30, value: 9999999, kind: 'crit', isCounter: true, isBack: true, source: 'main', groupId: 9, targetUid: 4, partIndex: 0 }),
    ];

    const layout = layoutFloatingDamageNumbers(nums, 10);
    expect(layout.size).toBe(nums.length);

    const g1 = layout.get(1)!;
    const g2 = layout.get(4)!;
    const gLeft = layout.get(7)!;
    const gRight = layout.get(9)!;

    // Different targets at identical coordinates MUST NOT overlap!
    const overlaps =
      Math.min(g1.bounds.right, g2.bounds.right) > Math.max(g1.bounds.left, g2.bounds.left) &&
      Math.min(g1.bounds.bottom, g2.bounds.bottom) > Math.max(g1.bounds.top, g2.bounds.top);
    expect(overlaps).toBe(false);

    // Zero edge clipping on ALL items (left >= 0, right <= 1280)
    for (const item of layout.values()) {
      expect(item.bounds.left, `Item ${item.id} clipped left`).toBeGreaterThanOrEqual(0);
      expect(item.bounds.right, `Item ${item.id} clipped right`).toBeLessThanOrEqual(1280);
    }
    expect(gLeft.badgeText).toBe('破招·背击');
    expect(gLeft.text).toBe('397,275');
    expect(gRight.text).toBe('9,999,999');
  });

  it('keeps two targets hit on the same tick and two simultaneous groups on one target cleanly separated', () => {
    const nums: FloatingDamageNumber[] = [
      makeFloat({ id: 1, x: 500, source: 'main', groupId: 1, targetUid: 10, partIndex: 0 }),
      makeFloat({ id: 2, x: 500, kind: 'white', source: 'bonus', groupId: 1, targetUid: 10, partIndex: 1 }),
      makeFloat({ id: 3, x: 500, source: 'main', groupId: 3, targetUid: 10, partIndex: 0 }),
      makeFloat({ id: 4, x: 760, source: 'main', groupId: 4, targetUid: 11, partIndex: 0 }),
    ];

    const layout = layoutFloatingDamageNumbers(nums, 10);
    expect(layout.get(1)!.x).toBe(layout.get(2)!.x);
    // Second group on same target shifts to a separate horizontal lane
    expect(layout.get(3)!.x).not.toBe(layout.get(1)!.x);
    // Different target keeps its own anchor
    expect(layout.get(4)!.x).toBeGreaterThan(700);
    expect(layout.get(4)!.targetUid).toBe(11);
  });

  it('shifts grouped main+white hits upward together when near playfieldBottomY and drops starbursts under crowd', () => {
    const nums: FloatingDamageNumber[] = [
      makeFloat({ id: 10, y: 690, z: 0, kind: 'crit', source: 'main', groupId: 10, targetUid: 1, partIndex: 0 }),
      makeFloat({ id: 11, y: 690, z: 0, kind: 'white', source: 'bonus', groupId: 10, targetUid: 1, partIndex: 1 }),
      makeFloat({ id: 12, y: 690, z: 0, kind: 'white', source: 'bonus', groupId: 10, targetUid: 1, partIndex: 2 }),
      makeFloat({ id: 13, y: 690, z: 0, kind: 'white', source: 'bonus', groupId: 10, targetUid: 1, partIndex: 3 }),
    ];

    const bottomLimit = 540;
    const layout = layoutFloatingDamageNumbers(nums, 10, { playfieldBottomY: bottomLimit });
    expect(layout.get(13)!.y).toBeLessThanOrEqual(bottomLimit);
    expect(layout.get(10)!.y).toBeLessThan(layout.get(11)!.y);
    expect(layout.get(11)!.y).toBeLessThan(layout.get(12)!.y);
    expect(layout.get(12)!.y).toBeLessThan(layout.get(13)!.y);

    // Crowd cap drops starburst decorations first while retaining every number & badge
    const crowded = layoutFloatingDamageNumbers(nums, 11, { decorationCrowdLimit: 2 });
    expect(crowded.size).toBe(4);
    expect(crowded.get(10)!.starburst).toBeNull();
  });

  it('isolates gold, coal, heal, poise break, and status pulses from main-hit groups and tints only the 4 status channels', () => {
    const nums: FloatingDamageNumber[] = [
      makeFloat({ id: 20, value: 12000, kind: 'yellow', source: 'main', groupId: 20, targetUid: 3, partIndex: 0 }),
      makeFloat({ id: 21, value: 500, kind: 'yellow', label: '金币', source: 'other' }),
      makeFloat({ id: 22, value: 2, kind: 'white', label: '炉岩炭', source: 'other' }),
      makeFloat({ id: 23, value: 900, kind: 'heal', label: 'HP', source: 'other' }),
      makeFloat({ id: 24, value: 1500, kind: 'status', label: '出血', source: 'status', statusType: 'bleeding' }),
      makeFloat({ id: 25, value: 1600, kind: 'status', label: '中毒', source: 'status', statusType: 'poison' }),
      makeFloat({ id: 26, value: 1700, kind: 'status', label: '灼烧', source: 'status', statusType: 'burn' }),
      makeFloat({ id: 27, value: 1800, kind: 'status', label: '感电', source: 'status', statusType: 'electrocution' }),
      // Counterexamples: must NOT be mis-tinted into bleeding/poison/burn/electrocution
      makeFloat({ id: 28, value: 2200, kind: 'status', label: '石化崩裂', source: 'other' }),
      makeFloat({ id: 29, value: 2400, kind: 'status', label: '破冰融化', source: 'other' }),
      makeFloat({ id: 30, value: 0, kind: 'poise_break', label: '破韧!', source: 'other' }),
      makeFloat({ id: 31, value: 450, kind: 'yellow', label: '受击', source: 'other' }),
    ];

    const layout = layoutFloatingDamageNumbers(nums, 10);
    expect(layout.get(20)!.groupId).toBe(20);
    for (const id of [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31]) {
      expect(layout.get(id)!.groupId).toBeNull();
    }

    expect(layout.get(24)!.tier).toBe('status_bleeding');
    expect(layout.get(25)!.tier).toBe('status_poison');
    expect(layout.get(26)!.tier).toBe('status_burn');
    expect(layout.get(27)!.tier).toBe('status_electrocution');

    expect(layout.get(28)!.tier).toBe('status');
    expect(layout.get(29)!.tier).toBe('status');
    expect(layout.get(30)!.tier).toBe('poise_break');
    expect(layout.get(31)!.tier).toBe('yellow');

    // Individual badge verification (separated from numeric text!)
    const counterRes = resolveDamageDisplayTier(makeFloat({ id: 40, value: 800, isCounter: true }));
    expect(counterRes.text).toBe('800');
    expect(counterRes.badgeText).toBe('破招');
    const backRes = resolveDamageDisplayTier(makeFloat({ id: 41, value: 800, isBack: true }));
    expect(backRes.text).toBe('800');
    expect(backRes.badgeText).toBe('背击');
  });

  it('emits real grouping & 4 statusType tags from both Dojo CombatSimulation and Campaign DungeonRunEngine', () => {
    const core = loadValidatedGameData();
    const m1 = loadM1CampaignData();

    const makeActiveStatus = (
      type: 'bleeding' | 'poison' | 'burn' | 'electrocution',
      displayName: string
    ): ActiveStatusInstance => ({
      type,
      displayName,
      remainingTicks: 120,
      tickTimer: 1,
      stacks: 2,
      damagePerTick: 500,
      remainingTriggers: 5,
      sourceElem: null,
    });

    // 1. Dojo CombatSimulation: status pulses + electrocution + main/bonus grouping
    const sim = new CombatSimulation(core, 48127);
    sim.switchClass('weapon_master');
    sim.enemy.x = sim.player.x + 80;
    sim.enemy.y = sim.player.y;
    sim.enemy.statuses.push(
      makeActiveStatus('bleeding', '出血'),
      makeActiveStatus('poison', '中毒'),
      makeActiveStatus('burn', '灼烧'),
      makeActiveStatus('electrocution', '感电')
    );

    const seenDojoStatuses = new Set<string>();
    let seenDojoMainGroup = false;
    for (let t = 0; t < 35; t++) {
      const input = createEmptyRawInput();
      if (t === 1) input.attack = true;
      sim.step(input);
      for (const f of sim.floatingNumbers) {
        if (f.source === 'main' && f.groupId === f.id) seenDojoMainGroup = true;
        if (f.source === 'status' && f.statusType) seenDojoStatuses.add(f.statusType);
      }
    }
    expect(seenDojoMainGroup).toBe(true);
    expect([...seenDojoStatuses].sort()).toEqual(['bleeding', 'burn', 'electrocution', 'poison']);

    // 2. Campaign DungeonRunEngine: main/bonus + 4 status channels
    const profile = createStarterProfile(m1.gearPool, 'weapon_master');
    profile.level = 85;
    const dungeon = m1.dungeons.find((d) => d.id === 'lorien_1')!;
    const run = new DungeonRunEngine({
      coreData: core,
      m1Data: m1,
      profile,
      dungeon,
      difficulty: 'normal',
      seed: 48127,
    });
    run.enterRoom('1_0', 'west');
    const enemy = run.enemies[0]!;
    enemy.hp = 500000;
    enemy.maxHp = 500000;
    enemy.x = run.player.x + 75;
    enemy.y = run.player.y;
    enemy.aiCooldownTicks = 9999;
    enemy.statuses.push(
      makeActiveStatus('bleeding', '出血'),
      makeActiveStatus('poison', '中毒'),
      makeActiveStatus('burn', '灼烧'),
      makeActiveStatus('electrocution', '感电')
    );

    const seenRunStatuses = new Set<string>();
    let seenRunMainGroup = false;
    for (let t = 0; t < 35; t++) {
      const input = createEmptyRawInput();
      if (t === 1) input.attack = true;
      run.step(input);
      for (const f of run.floatingNumbers) {
        if (f.source === 'main' && f.groupId === f.id && f.targetUid === enemy.uid) {
          seenRunMainGroup = true;
        }
        if (f.source === 'status' && f.statusType) seenRunStatuses.add(f.statusType);
      }
    }
    expect(seenRunMainGroup).toBe(true);
    expect([...seenRunStatuses].sort()).toEqual(['bleeding', 'burn', 'electrocution', 'poison']);
  });

  it('1B.2-09: preserves exact electrocution trigger counts & damage across main+white hits and keeps summons/talismans independent', () => {
    const core = loadValidatedGameData();
    const sim = new CombatSimulation(core, 48127);
    sim.switchClass('weapon_master');
    // Equip a weapon with bonus white-hit damage so both main hit and bonus hits strike the electrocuted target
    const whiteHitWeapon =
      core.weapons.find((w) => (w.modifiers.bonusWhiteDamage?.length ?? 0) > 0) ?? core.weapons[0];
    sim.weapon = whiteHitWeapon;
    sim.enemy.x = sim.player.x + 70;
    sim.enemy.y = sim.player.y;
    const initialTriggers = 4;
    sim.enemy.statuses.push({
      type: 'electrocution',
      displayName: '感电',
      remainingTicks: 180,
      tickTimer: 1,
      stacks: 1,
      damagePerTick: 450,
      remainingTriggers: initialTriggers,
      sourceElem: 'light',
    });

    const electroFloatIds = new Set<number>();
    const mainAndBonusIds = new Set<number>();
    for (let t = 0; t < 25; t++) {
      const input = createEmptyRawInput();
      if (t === 1) input.attack = true;
      sim.step(input);
      for (const f of sim.floatingNumbers) {
        if (f.source === 'status' && f.statusType === 'electrocution') {
          electroFloatIds.add(f.id);
        }
        if (f.source === 'main' || f.source === 'bonus') {
          mainAndBonusIds.add(f.id);
        }
      }
    }

    const remainingSlot = sim.enemy.statuses.find((s) => s.type === 'electrocution');
    const consumedTriggers = initialTriggers - (remainingSlot?.remainingTriggers ?? 0);
    // Exact 1-to-1 match: presentation never adds or drops an electrocution trigger!
    expect(consumedTriggers).toBeGreaterThan(0);
    expect(electroFloatIds.size).toBe(consumedTriggers);
    // Layout preserves every single floating number without merging electrocution into main/bonus groups
    const layout = layoutFloatingDamageNumbers(sim.floatingNumbers, sim.tick);
    expect(layout.size).toBe(sim.floatingNumbers.length);
    for (const f of sim.floatingNumbers) {
      if (f.source === 'status' && f.statusType === 'electrocution') {
        expect(layout.get(f.id)!.tier).toBe('status_electrocution');
        expect(layout.get(f.id)!.groupId).toBeNull();
      }
    }
    expect(mainAndBonusIds.size).toBeGreaterThan(0);
  });
});
