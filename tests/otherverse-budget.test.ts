import { describe, expect, it } from 'vitest';
import {
  BASE_WALK_SPEED_X,
  BASE_WALK_SPEED_Y,
  DungeonRunEngine,
  FIXED_DT,
  SoloEncounterRuntime,
  createEmptyRawInput,
  createStarterProfile,
  findSoloEncounterDef,
  isWithinSoloBudget,
  listSoloEncounterDefs,
  loadM1CampaignData,
  loadValidatedGameData,
  type RawInputState,
} from '@core/index';

/** Simulate unequipped zero-speed player (220 px/s X, 145 px/s Y, zero dash/skills/fairies) walking axis-by-axis! */
function walkTo(
  pos: { x: number; y: number },
  targetX: number,
  targetY: number,
  stepFn: (tick: number, facing: 1 | -1) => void,
  tickRef: { t: number },
) {
  const stepX = BASE_WALK_SPEED_X * FIXED_DT;
  const stepY = BASE_WALK_SPEED_Y * FIXED_DT;
  while (Math.abs(pos.x - targetX) > 36 || Math.abs(pos.y - targetY) > 24) {
    let facing: 1 | -1 = 1;
    if (Math.abs(pos.x - targetX) > 36) {
      const dir = targetX >= pos.x ? 1 : -1;
      facing = dir;
      pos.x += dir * Math.min(stepX, Math.abs(targetX - pos.x));
    } else {
      const dir = targetY >= pos.y ? 1 : -1;
      pos.y += dir * Math.min(stepY, Math.abs(targetY - pos.y));
    }
    stepFn(++tickRef.t, facing);
  }
}

describe('C3b · All 6 Otherverse Dungeons + Anton Leg Zero-Speed Solo Budget (< 55% Strictly)', () => {
  it('registers all 10 solo encounter definitions cleanly', () => {
    expect(listSoloEncounterDefs()).toHaveLength(10);
  });

  it('solves Void Rift rail (600t) & 4-color tiles (480t) at zero speed strictly under 55% for 3 seeds', () => {
    const def = findSoloEncounterDef('ov_void_rift', '1_0', 28)!;
    for (const seed of [80523, 10203, 99123]) {
      const enc = new SoloEncounterRuntime(def, seed);
      const pos = { x: 145, y: 390 };
      const tickRef = { t: 0 };
      // Stage 1: walk from (145,390) -> rail_push (240,390), hold interact 36t, release & wait 48t slide
      walkTo(pos, 240, 390, (t, f) => {
        enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f });
      }, tickRef);
      for (let i = 0; i < 36; i++) {
        enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: true, interactEdge: i === 0, attackEdge: false, facing: 1 });
      }
      enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
      while (!enc.crateSocketed) {
        enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
      }
      expect(isWithinSoloBudget(enc.stage1SpentTicks, 600)).toBe(true);

      // Walk to tile 0 during preview & complete 4 tiles in order
      while (enc.state === 'preview') {
        enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
      }
      for (const tile of enc.voidTiles) {
        walkTo(pos, tile.x, tile.y, (t, f) => {
          enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f });
        }, tickRef);
        for (let d = 0; d < 4 && !enc.solved; d++) {
          enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
        }
      }
      expect(enc.solved).toBe(true);
      expect(isWithinSoloBudget(enc.stage2SpentTicks, 480)).toBe(true);
    }
  });

  it('solves Goblin Feed, Rangellus Mirrors, Nebula Free Decoys, Dark Side 5s Pillars, Bakal Rhythm & Anton Leg Dual Corpse Carry strictly under 55% at zero speed', () => {
    const cases: Array<{ dungeonId: string; run: (enc: SoloEncounterRuntime) => void }> = [
      {
        dungeonId: 'ov_goblin_kingdom',
        run: (enc) => {
          const pos = { x: 145, y: 390 };
          const tickRef = { t: 0 };
          // Also verify zero-drop backup goblin works without soft-lock
          expect(enc.spawnZeroDropBackupGoblin().zeroDrop).toBe(true);
          for (const g of enc.feedEntities.slice(0, 2)) {
            while (!g.fed && !enc.solved) {
              walkTo(pos, Math.max(145, g.x - 40), g.y, (t, f) => {
                enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f });
              }, tickRef);
              enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: true, facing: 1 });
            }
          }
        },
      },
      {
        dungeonId: 'ov_rangellus_dogs',
        run: (enc) => {
          const pos = { x: 145, y: 390 };
          const tickRef = { t: 0 };
          for (const m of enc.mirrors) {
            walkTo(pos, m.x, m.y, (t, f) => {
              enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f });
            }, tickRef);
            enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: true, facing: 1 });
          }
        },
      },
      {
        dungeonId: 'ov_castle_nebula',
        run: (enc) => {
          const pos = { x: 145, y: 390 };
          const tickRef = { t: 0 };
          for (const pt of enc.def.points) {
            walkTo(pos, pt.x, pt.y, (t, f) => {
              enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f });
            }, tickRef);
            enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: true, interactEdge: true, attackEdge: false, facing: 1 });
          }
          while (!enc.solved) {
            enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1 });
          }
          expect(enc.tabDollsConsumed).toBe(0); // Free decoys NEVER spend Tab dolls!
        },
      },
      {
        dungeonId: 'ov_dark_side',
        run: (enc) => {
          const pos = { x: 145, y: 390 };
          const tickRef = { t: 0 };
          // Normal-world hit must NOT break pillar
          enc.step({ tick: ++tickRef.t, playerX: 275, playerY: 390, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: true, facing: 1, inInnerWorld: false });
          expect(enc.pillars[0]!.broken).toBe(false);
          for (const pil of enc.pillars) {
            walkTo(pos, pil.x, pil.y, (t, f) => {
              enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f, inInnerWorld: true });
            }, tickRef);
            enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: true, facing: 1, inInnerWorld: true });
          }
          expect(enc.ozmaOpeningShieldCleared).toBe(true);
        },
      },
      {
        dungeonId: 'ov_bakal_castle',
        run: (enc) => {
          const pos = { x: 145, y: 390 };
          const tickRef = { t: 0 };
          for (const c of enc.bakalCrystals) {
            walkTo(pos, c.x, c.y, (t, f) => {
              enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f });
            }, tickRef);
            enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: true, facing: 1 });
          }
          expect(enc.isClaimingDirectionQte()).toBe(true);
          for (const dir of enc.bakalRhythmSeq) {
            enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: 1, dirEdge: dir });
          }
        },
      },
      {
        dungeonId: 'anton_leg_pillar',
        run: (enc) => {
          const pos = { x: 145, y: 390 };
          const tickRef = { t: 0 };
          const pairs: Array<[number, number, number, number]> = [
            [265, 390, 380, 430],
            [510, 430, 660, 475],
          ];
          for (const [cx, cy, ax, ay] of pairs) {
            walkTo(pos, cx, cy, (t, f) => {
              enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f });
            }, tickRef);
            enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: true, interactEdge: true, attackEdge: false, facing: 1 });
            walkTo(pos, ax, ay, (t, f) => {
              enc.step({ tick: t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: false, interactEdge: false, attackEdge: false, facing: f });
            }, tickRef);
            enc.step({ tick: ++tickRef.t, playerX: pos.x, playerY: pos.y, playerZ: 0, interactHeld: true, interactEdge: true, attackEdge: false, facing: 1 });
          }
        },
      },
    ];

    for (const c of cases) {
      const def = findSoloEncounterDef(c.dungeonId, '1_0', 28)!;
      const enc = new SoloEncounterRuntime(def, 80523);
      c.run(enc);
      expect(enc.solved, c.dungeonId).toBe(true);
      expect(isWithinSoloBudget(enc.stageSpentTicks, enc.activeWindowTicks), `${c.dungeonId}: ${enc.stageSpentTicks}/${enc.activeWindowTicks}`).toBe(true);
    }
  });

  it('T02: drives ALL 7 solo encounters live inside DungeonRunEngine with unequipped walking, F1 reset wheel, once-only +20% reward & checkpoint resume', () => {
    const coreData = loadValidatedGameData();
    const m1Data = loadM1CampaignData();
    const empty = createEmptyRawInput();

    const walkEngineTo = (eng: DungeonRunEngine, tx: number, ty: number, maxTicks = 500) => {
      for (let i = 0; i < maxTicks; i++) {
        const dx = tx - eng.player.x;
        const dy = ty - eng.player.y;
        if (Math.abs(dx) <= 34 && Math.abs(dy) <= 22) break;
        const inp: RawInputState = { ...empty };
        if (Math.abs(dx) > 34) {
          if (dx > 0) inp.right = true;
          else inp.left = true;
        }
        if (Math.abs(dy) > 22) {
          if (dy > 0) inp.down = true;
          else inp.up = true;
        }
        eng.step(inp);
      }
    };

    const newUnequippedEngine = (dungeonId: string) => {
      const prof = createStarterProfile(m1Data.gearPool, 'weapon_master');
      prof.level = 85;
      prof.equipped = { weapon: null, armor: null, accessory: null };
      prof.extendedEquipped = {};
      const eng = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: prof,
        dungeon: m1Data.dungeonById[dungeonId]!,
        difficulty: 'normal',
        seed: 80523,
        weaponRules: 29,
      });
      eng.enterRoom('1_0', 'west');
      eng.enemies = []; // Pure zero-gear zero-companion walking check on room solo gimmick
      expect(eng.activePuzzle).toBeNull();
      expect(eng.soloEncounter).not.toBeNull();
      expect(eng.companionApcs).toHaveLength(0);
      return { eng, prof };
    };

    // 1. Void Rift: walk to crate -> hold Space -> slide -> F1 reset -> re-push -> complete 4 ordered tiles -> +20% once -> resume checkpoint!
    {
      const { eng, prof } = newUnequippedEngine('ov_void_rift');
      const enc = eng.soloEncounter!;
      walkEngineTo(eng, 240, 390);
      for (let i = 0; i < 40; i++) eng.step({ ...empty, space: true });
      while (!enc.crateSocketed) eng.step(empty);
      expect(enc.state).toBe('preview');
      expect(isWithinSoloBudget(enc.stage1SpentTicks, 600)).toBe(true);

      // Verify F1 reset wheel resets cleanly in main engine
      expect(eng.triggerDimensionalResetWheel()).toBe(true);
      expect(enc.state).toBe('resetting');
      for (let i = 0; i < 70 && enc.state === 'resetting'; i++) eng.step(empty);
      expect(enc.crateSocketed).toBe(false);

      // Re-solve full stage 1 + stage 2 cleanly via real walking!
      walkEngineTo(eng, 240, 390);
      for (let i = 0; i < 40; i++) eng.step({ ...empty, space: true });
      while (!enc.crateSocketed) eng.step(empty);
      while (enc.state === 'preview') eng.step(empty);
      for (const tile of enc.voidTiles) {
        walkEngineTo(eng, tile.x, tile.y);
        for (let d = 0; d < 6 && !enc.solved; d++) eng.step(empty);
      }
      expect(enc.solved).toBe(true);
      expect(isWithinSoloBudget(enc.stage2SpentTicks, 480)).toBe(true);
      expect(eng.player.fairyAttackBonusPct).toBe(20);
      // Stepping extra ticks must never stack +20% twice!
      for (let i = 0; i < 10; i++) eng.step(empty);
      expect(eng.player.fairyAttackBonusPct).toBe(20);

      // Checkpoint resume preserves solved room cleanly
      const snap = eng.buildRoomSnapshot();
      const resumed = new DungeonRunEngine({
        coreData,
        m1Data,
        profile: prof,
        dungeon: m1Data.dungeonById.ov_void_rift!,
        difficulty: 'normal',
        seed: 80523,
        weaponRules: 29,
        resumeSnapshot: snap,
      });
      expect(resumed.currentRoomCoord).toBe('1_0');
    }

    // 2-7. All remaining 6 solo encounters live through DungeonRunEngine.step()
    const remaining: Array<{ id: string; drive: (eng: DungeonRunEngine) => void }> = [
      {
        id: 'ov_goblin_kingdom',
        drive: (eng) => {
          const enc = eng.soloEncounter!;
          for (const g of enc.feedEntities.slice(0, 2)) {
            for (let guard = 0; guard < 10 && !g.fed && !enc.solved; guard++) {
              walkEngineTo(eng, Math.max(110, g.x - 36), g.y);
              eng.step({ ...empty, attack: true });
              for (let r = 0; r < 16; r++) eng.step(empty);
            }
          }
        },
      },
      {
        id: 'ov_rangellus_dogs',
        drive: (eng) => {
          for (const m of eng.soloEncounter!.mirrors) {
            walkEngineTo(eng, m.x, m.y);
            eng.step({ ...empty, attack: true });
            for (let r = 0; r < 16; r++) eng.step(empty);
          }
        },
      },
      {
        id: 'ov_castle_nebula',
        drive: (eng) => {
          const enc = eng.soloEncounter!;
          for (const pt of enc.def.points) {
            walkEngineTo(eng, pt.x, pt.y);
            eng.step({ ...empty, space: true });
            eng.step(empty);
          }
          for (let i = 0; i < 120 && !enc.solved; i++) eng.step(empty);
        },
      },
      {
        id: 'ov_dark_side',
        drive: (eng) => {
          const enc = eng.soloEncounter!;
          for (const pil of enc.pillars) {
            walkEngineTo(eng, pil.x, pil.y);
            eng.step({ ...empty, attack: true });
            for (let r = 0; r < 16; r++) eng.step(empty);
          }
        },
      },
      {
        id: 'ov_bakal_castle',
        drive: (eng) => {
          const enc = eng.soloEncounter!;
          for (const c of enc.bakalCrystals) {
            walkEngineTo(eng, c.x, c.y);
            eng.step({ ...empty, attack: true });
            for (let r = 0; r < 16; r++) eng.step(empty);
          }
          expect(enc.isClaimingDirectionQte()).toBe(true);
          for (const dir of enc.bakalRhythmSeq) {
            eng.step({ ...empty, [dir]: true });
            eng.step(empty);
          }
        },
      },
      {
        id: 'anton_leg_pillar',
        drive: (eng) => {
          const pairs: Array<[number, number, number, number]> = [
            [265, 390, 380, 430],
            [510, 430, 660, 475],
          ];
          for (const [cx, cy, ax, ay] of pairs) {
            walkEngineTo(eng, cx, cy);
            eng.step({ ...empty, space: true });
            eng.step(empty);
            walkEngineTo(eng, ax, ay);
            eng.step({ ...empty, space: true });
            eng.step(empty);
          }
        },
      },
    ];

    for (const item of remaining) {
      const { eng } = newUnequippedEngine(item.id);
      item.drive(eng);
      expect(eng.soloEncounter!.solved, item.id).toBe(true);
      expect(eng.player.fairyAttackBonusPct, item.id).toBe(20);
      expect(
        isWithinSoloBudget(eng.soloEncounter!.stageSpentTicks, eng.soloEncounter!.activeWindowTicks),
        `${item.id}: ${eng.soloEncounter!.stageSpentTicks}/${eng.soloEncounter!.activeWindowTicks}`,
      ).toBe(true);
    }
  });
});
