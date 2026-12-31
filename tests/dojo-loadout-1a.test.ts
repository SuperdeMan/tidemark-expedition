import { closeSync, existsSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Graphics } from 'pixi.js';
import {
  CombatSimulation,
  createEmptyRawInput,
  loadValidatedGameData,
  resolveNextDrillWeaponId,
  resolveWeaponForClass,
  type ActiveTelegraph,
  type ClassId,
} from '@core/index';
import {
  buildDojoLoadout,
  buildDojoLoadoutFromSim,
  listDojoLoadoutUrls,
  type DojoLoadoutSpec,
} from '../src/render/dojoLoadout';
import { DojoLoadoutController, type LoadoutArtHandle } from '../src/render/dojoLoadoutController';
import { drawGroundWarning } from '../src/render/groundWarning';
import { drawReflectEmblem } from '../src/render/multiEnemyRenderer';

const coreData = loadValidatedGameData();
const allClassIds = Object.keys(coreData.classPacks) as ClassId[];

/** Read exact pixel dimensions from the first 32 bytes of a local WebP file header (VP8X / VP8L / VP8). */
function readWebpDimensions(filePath: string): { width: number; height: number } {
  const buf = Buffer.alloc(32);
  const fd = openSync(filePath, 'r');
  try {
    readSync(fd, buf, 0, 32, 0);
  } finally {
    closeSync(fd);
  }
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width, height };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  if (chunk === 'VP8 ') {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  throw new Error(`Unsupported WebP chunk ${chunk} in ${filePath}`);
}

const decodedBytesCache = new Map<string, number>();

function estimateDecodedRgbaMiB(urls: readonly string[]): number {
  let bytes = 0;
  for (const url of urls) {
    let entry = decodedBytesCache.get(url);
    if (entry === undefined) {
      const abs = join(process.cwd(), 'public', url.replace(/^\//, ''));
      expect(existsSync(abs), `missing art file ${url}`).toBe(true);
      const { width, height } = readWebpDimensions(abs);
      entry = width * height * 4;
      decodedBytesCache.set(url, entry);
    }
    bytes += entry;
  }
  return bytes / (1024 * 1024);
}

describe('1A-07 · Dojo on-demand loadout manifests, concurrency and accessibility cues', () => {
  it('builds valid per-class manifests for all 71 classes with ~19.5-26.5 MiB decoded footprint vs full load', () => {
    expect(allClassIds).toHaveLength(71);

    let minMiB = Infinity;
    let maxMiB = 0;
    const allUnionUrls = new Set<string>();

    const sim = new CombatSimulation(coreData, 20261209);
    for (const cid of allClassIds) {
      sim.switchClass(cid);
      const spec = buildDojoLoadoutFromSim(sim);
      expect(spec.classId).toBe(cid);
      expect(spec.weaponIds).toEqual([sim.weapon.id]);
      expect(spec.enemyIds).toEqual(coreData.targets.map((t) => t.id));

      const urls = listDojoLoadoutUrls(spec);
      expect(urls.length).toBeGreaterThan(20);
      for (const u of urls) allUnionUrls.add(u);

      const mib = estimateDecodedRgbaMiB(urls);
      minMiB = Math.min(minMiB, mib);
      maxMiB = Math.max(maxMiB, mib);
      // Every single class stays well below the 259 MiB full-dojo bundle
      expect(mib).toBeGreaterThan(15);
      expect(mib).toBeLessThan(30);
    }

    // Check sword_master + short sword specific sample (~26.6 MiB)
    const smSim = new CombatSimulation(coreData, 20261209);
    smSim.switchClass('sword_master');
    const shortSword = coreData.weapons.find((w) => w.weaponSubType === 'short_sword')!;
    smSim.equipWeapon(shortSword.id);
    const smMiB = estimateDecodedRgbaMiB(listDojoLoadoutUrls(buildDojoLoadoutFromSim(smSim)));
    expect(smMiB).toBeGreaterThan(15);
    expect(smMiB).toBeLessThan(30);

    // Full union across 71 classes is dramatically larger (~250+ MiB) than any individual class
    const unionMiB = estimateDecodedRgbaMiB([...allUnionUrls]);
    expect(unionMiB).toBeGreaterThan(200);
    expect(maxMiB * 6).toBeLessThan(unionMiB);
    expect(minMiB).toBeLessThanOrEqual(maxMiB);
  }, 15000);

  it('resolves weapons side-effect-free for all 71 classes and preserves both weapons during queuedWeapon', () => {
    const sim = new CombatSimulation(coreData, 20261209);
    const startingTick = sim.tick;
    const startingDmg = sim.dpsMetrics.totalDamage;

    for (const cid of allClassIds) {
      const predicted = resolveWeaponForClass(coreData, cid, sim.weapon);
      expect(sim.tick).toBe(startingTick);
      expect(sim.dpsMetrics.totalDamage).toBe(startingDmg);

      const clone = new CombatSimulation(coreData, 20261209);
      clone.equipWeapon(sim.weapon.id);
      clone.switchClass(cid);
      expect(predicted.id).toBe(clone.weapon.id);
    }

    // Hand drill queuedWeapon retains both current and queued weapon IDs in loadout
    sim.startHandDrill('pistols');
    const beforeWeapon = sim.weapon.id;
    const predictedNext = resolveNextDrillWeaponId(sim);
    expect(predictedNext).toBeTruthy();
    expect(predictedNext).not.toBe(beforeWeapon);
    // Start an attack so cycling weapon queues rather than swapping immediately
    sim.step({ ...createEmptyRawInput(), attack: true });
    expect(sim.cycleDrillWeapon()).toBe(true);
    expect(sim.queuedWeapon?.id).toBe(predictedNext);

    const spec = buildDojoLoadoutFromSim(sim);
    expect(spec.weaponIds).toContain(beforeWeapon);
    expect(spec.weaponIds).toContain(predictedNext!);
  });

  it('handles A->B->C stale cancellation, refcount release, failure rollback, retry and teardown', async () => {
    interface FakeArt extends LoadoutArtHandle {
      id: string;
      spec: DojoLoadoutSpec;
      destroyed: boolean;
    }

    const created: FakeArt[] = [];
    const deferred = new Map<
      string,
      { resolve: (art: FakeArt) => void; reject: (err: Error) => void }
    >();

    const makeSpec = (cid: ClassId): DojoLoadoutSpec =>
      buildDojoLoadout(coreData, {
        classId: cid,
        weaponIds: [resolveWeaponForClass(coreData, cid).id],
        skillIds: coreData.classPacks[cid].skills.map((s) => s.id),
      });

    const makeArt = (id: string, spec: DojoLoadoutSpec): FakeArt => {
      const art: FakeArt = {
        id,
        spec,
        destroyed: false,
        coversDojoLoadout(candidate) {
          return (
            !this.destroyed &&
            candidate.classId === spec.classId &&
            candidate.weaponIds.every((w) => spec.weaponIds.includes(w))
          );
        },
        destroy() {
          this.destroyed = true;
        },
      };
      created.push(art);
      return art;
    };

    const states: Array<{ loading: boolean; error: string | null }> = [];
    let activeClass: ClassId = 'weapon_master';

    const ctrl = new DojoLoadoutController<FakeArt>(
      (spec) =>
        new Promise<FakeArt>((resolve, reject) => {
          deferred.set(spec.classId, { resolve, reject });
        }),
      (s) => states.push({ ...s })
    );

    const artA = makeArt('A', makeSpec('weapon_master'));
    ctrl.setInitialArt(artA);

    // Rapid A -> B -> C where C resolves first and B arrives late!
    const pB = ctrl.requestSwitch(makeSpec('berserker'), () => {
      activeClass = 'berserker';
    });
    const pC = ctrl.requestSwitch(makeSpec('striker'), () => {
      activeClass = 'striker';
    });
    expect(ctrl.isBusy()).toBe(true);

    const artC = makeArt('C', makeSpec('striker'));
    deferred.get('striker')!.resolve(artC);
    expect(await pC).toBe(true);

    // Late B resolves after C -> MUST be immediately destroyed and NEVER committed!
    const artB = makeArt('B', makeSpec('berserker'));
    deferred.get('berserker')!.resolve(artB);
    expect(await pB).toBe(false);
    expect(artB.destroyed).toBe(true);
    expect(activeClass).toBe('weapon_master'); // Still not committed until step boundary!

    // Step-boundary flush commits C and retires A cleanly
    const swapped = ctrl.flushPendingCommit((nextArt, oldArt, commit) => {
      commit();
      expect(nextArt).toBe(artC);
      expect(oldArt).toBe(artA);
      oldArt?.destroy();
    });
    expect(swapped).toBe(true);
    expect(activeClass).toBe('striker');
    expect(artA.destroyed).toBe(true);
    expect(artC.destroyed).toBe(false);
    expect(ctrl.isBusy()).toBe(false);

    // Load failure preserves C untouched and allows clean retry
    const pFail = ctrl.requestSwitch(makeSpec('ranger'), () => {
      activeClass = 'ranger';
    });
    deferred.get('ranger')!.reject(new Error('network_timeout'));
    expect(await pFail).toBe(false);
    expect(activeClass).toBe('striker');
    expect(artC.destroyed).toBe(false);
    expect(ctrl.getState().error).toContain('network_timeout');

    const pRetry = ctrl.retryLastFailed();
    const artD = makeArt('D', makeSpec('ranger'));
    deferred.get('ranger')!.resolve(artD);
    expect(await pRetry).toBe(true);
    ctrl.flushPendingCommit((nextArt, oldArt, commit) => {
      commit();
      expect(nextArt).toBe(artD);
      oldArt?.destroy();
    });
    expect(activeClass).toBe('ranger');
    expect(artC.destroyed).toBe(true);
    expect(artD.destroyed).toBe(false);

    // Destroy mid-load rejects late response and frees active bundle (zero leaks)
    const pLate = ctrl.requestSwitch(makeSpec('elementalist'), () => {
      activeClass = 'elementalist';
    });
    ctrl.destroy();
    expect(artD.destroyed).toBe(true);
    const artE = makeArt('E', makeSpec('elementalist'));
    deferred.get('elementalist')!.resolve(artE);
    expect(await pLate).toBe(false);
    expect(artE.destroyed).toBe(true);
    expect(created.every((a) => a.destroyed)).toBe(true);
  });

  it('draws 4-sided dashed perimeter for synthetic dashed_feint without solid border overwrite and distinct reflect icons', () => {
    type Segment = { x1: number; y1: number; x2: number; y2: number };
    const makeRecorder = () => {
      const solidRectStrokes: Array<{ x: number; y: number; w: number; h: number }> = [];
      const lineSegments: Segment[] = [];
      const polys: number[][] = [];
      const circles: Array<{ x: number; y: number; r: number }> = [];
      let pendingRect: { x: number; y: number; w: number; h: number } | null = null;
      let cursor: { x: number; y: number } | null = null;
      let pendingLine: Segment | null = null;

      const rec = {
        rect(x: number, y: number, w: number, h: number) {
          pendingRect = { x, y, w, h };
          pendingLine = null;
          return rec;
        },
        ellipse() {
          pendingRect = null;
          pendingLine = null;
          return rec;
        },
        circle(x: number, y: number, r: number) {
          circles.push({ x, y, r });
          pendingRect = null;
          pendingLine = null;
          return rec;
        },
        poly(pts: number[]) {
          polys.push([...pts]);
          pendingRect = null;
          pendingLine = null;
          return rec;
        },
        moveTo(x: number, y: number) {
          cursor = { x, y };
          pendingRect = null;
          pendingLine = null;
          return rec;
        },
        lineTo(x: number, y: number) {
          if (cursor) {
            pendingLine = { x1: cursor.x, y1: cursor.y, x2: x, y2: y };
            cursor = { x, y };
          }
          return rec;
        },
        fill() {
          return rec;
        },
        stroke() {
          if (pendingRect) {
            solidRectStrokes.push(pendingRect);
            pendingRect = null;
          }
          if (pendingLine) {
            lineSegments.push(pendingLine);
            pendingLine = null;
          }
          return rec;
        },
        solidRectStrokes,
        lineSegments,
        polys,
        circles,
      };
      return rec;
    };

    const baseTell: ActiveTelegraph = {
      id: 1,
      x: 500,
      y: 380,
      halfW: 100,
      halfY: 40,
      shape: 'rect',
      style: 'dashed_feint',
      progress: 0.5,
      icon: 'slash',
      label: '虚晃试探',
      facing: 1,
    };

    for (const highContrast of [false, true]) {
      const feintRec = makeRecorder();
      drawGroundWarning(feintRec as unknown as Graphics, baseTell, highContrast);
      // dashed_feint MUST NEVER draw a solid rect perimeter stroke
      expect(feintRec.solidRectStrokes).toEqual([]);
      const xMin = 400, xMax = 600, yMin = 340, yMax = 420;
      const topDashes = feintRec.lineSegments.filter((s) => s.y1 === yMin && s.y2 === yMin);
      const bottomDashes = feintRec.lineSegments.filter((s) => s.y1 === yMax && s.y2 === yMax);
      const leftDashes = feintRec.lineSegments.filter((s) => s.x1 === xMin && s.x2 === xMin);
      const rightDashes = feintRec.lineSegments.filter((s) => s.x1 === xMax && s.x2 === xMax);
      expect(topDashes.length).toBeGreaterThanOrEqual(4);
      expect(bottomDashes.length).toBeGreaterThanOrEqual(4);
      expect(leftDashes.length).toBeGreaterThanOrEqual(2);
      expect(rightDashes.length).toBeGreaterThanOrEqual(2);

      const solidRec = makeRecorder();
      drawGroundWarning(
        solidRec as unknown as Graphics,
        { ...baseTell, style: 'solid_danger' },
        highContrast
      );
      // V30: four contact points and two solid rails replace the debugging rectangle.
      expect(solidRec.solidRectStrokes).toHaveLength(0);
      for(const x of [xMin,xMax])for(const y of [yMin,yMax]){
        expect(solidRec.polys.some(points=>points[0]===x && points[1]===y)).toBe(true);
      }
      for(const y of [yMin,yMax]){
        expect(solidRec.polys.some(points=>points[0]===xMin && points[1]===y && points[2]===xMax && points[3]===y)).toBe(true);
      }
    }

    // Physical vs Magical reflect emblems have distinct silhouettes (5-pt sword blade vs 8-pt arcane star)
    const physRec = makeRecorder();
    drawReflectEmblem(physRec as unknown as Graphics, 'physical', 0, -110, false);
    const magRec = makeRecorder();
    drawReflectEmblem(magRec as unknown as Graphics, 'magical', 0, -110, true);

    expect(physRec.polys).toHaveLength(1);
    expect(physRec.polys[0]).toHaveLength(10); // 5 vertices = sword blade
    expect(magRec.polys).toHaveLength(1);
    expect(magRec.polys[0]).toHaveLength(16); // 8 vertices = 4-point arcane star
    expect(magRec.circles.length).toBe(2); // outer badge + inner arcane orb
    expect(physRec.circles.length).toBe(1); // outer badge only
    expect(physRec.lineSegments).toHaveLength(1); // reflection slash
    expect(magRec.lineSegments).toHaveLength(1); // reflection slash
  });
});
