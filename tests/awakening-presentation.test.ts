import fs from 'node:fs';
import path from 'node:path';
import { isVoyage } from '../src/core/voyages';
import { describe, it, expect, vi } from 'vitest';
import { Assets, Texture } from 'pixi.js';
import { inventory, probe } from '../scripts/qa/awakening-probes';
import { AWAKENING_DRILLS, type AwakeningDrill } from '../src/core/awakening';
import {
  DEFAULT_PLAY_OPTIONS,
  createStarterProfile,
  loadM1CampaignData,
  loadValidatedGameData,
  type ActiveTelegraph,
  type CombatEvent,
} from '../src/core/index';
import {
  AwakeningPresentationController,
  computeAwakeningLayout,
  resolveAwakeningAsset,
} from '../src/render/awakeningPresentation';
import { WorldArt } from '../src/render/worldArt';
import { projectRelease } from '../src/render/awakeningSequences';

describe('awakening presentation on the real skill clock', () => {
  it('projects opposite facings and aerial attacks into the actual stage volume',()=>{
    const box={xMin:450,xMax:800,yMin:300,yMax:380,zMin:70,zMax:180};
    const right=projectRelease(box,1,.75,.5),left=projectRelease(box,-1,.75,.5);
    expect(right.x).toBe(712.5);expect(left.x).toBe(537.5);
    expect(right.y).toBe(215);expect(left.y).toBe(215);
  });
  for (const mode of ['dojo', 'campaign'] as const)
    for(const rules of [12,13] as const)it(mode + ' emits each configured beat once on a miss in v'+rules, () => {
      const skills = inventory().filter(s=>!isVoyage(s.job));
      expect(skills).toHaveLength(84);
      let total = 0;
      for (const { job, slot, id } of skills) {
        const r = probe(job, slot, mode,{rules});
        expect(r.cast, id).toBeGreaterThan(0);
        expect(
          r.beats.map((b) => b.raw),
          id,
        ).toEqual(r.expected);
        expect(
          r.beats.map((b) => b.last),
          id,
        ).toEqual(r.expected.map((_, i) => i === r.expected.length - 1));
        expect(r.contacts, id).toEqual([]);
        expect(r.peakShake, id).toBe(0);
        total += r.beats.length;
      }
      expect(total).toBe(rules===12?202:429);
    });
  for (const mode of ['dojo', 'campaign'] as const)
    it(mode + ' aligns landings with releases under hitstop and pause', () => {
      for (const job of Object.keys(AWAKENING_DRILLS) as AwakeningDrill[]) {
        const r = probe(job, 'R', mode, { targets: mode === 'dojo' ? 1 : 2, facing: -1, pause: true });
        expect(r.beats.map((b) => b.raw)).toEqual(r.expected);
        expect(r.pausedStable).toBe(true);
        if(job==='weapon_master'){
          expect(r.expected).toEqual([16,...Array.from({length:24},(_,i)=>24+6*i),176]);
          expect(r.beats.map(b=>b.facing)).toEqual([-1,...Array.from({length:24},(_,i)=>i%8<4?-1:1),-1]);
        }else expect(r.beats.map(b=>b.facing)).toEqual(r.expected.map(()=>-1));
        expect(r.beats.at(-1)!.frame).toBeGreaterThan(r.beats.at(-1)!.raw);
        for (const b of r.beats) {
          const landed = r.contacts.filter((h) => h.stage === b.stage);
          expect(new Set(landed.map((h) => h.uid)).size).toBe(mode === 'dojo' ? 1 : 2);
          expect(landed.every((h) => h.frame === b.frame && (h.damage ?? 0) > 0)).toBe(true);
        }
        expect(r.contacts.at(-1)!.z).toBe(job === 'striker' ? 59 : job === 'mechanic' ? 80 : 45);
      }
    });
  it('records a later contact without replaying the attack beat', () => {
    const r = probe('mechanic', 'R', 'dojo', { targets: 1, late: true });
    expect(r.contacts[0].frame).toBeGreaterThan(r.beats[0].frame);
    expect(r.beats.map((b) => b.stage)).toEqual([0, 1]);
    expect(r.contacts.map((c) => c.stage)).toEqual([0, 1]);
  });
  it('stops pending beats when the player restarts practice mid-cast', () => {
    const r = probe('weapon_master', 'R', 'dojo', { targets: 1, resetAt: 24 });
    expect(r.beats.map((b) => b.stage)).toEqual([0]);
    expect(r.contacts.map((c) => c.stage)).toEqual([0]);
  });
  for (const mode of ['dojo','campaign'] as const) {
    it(mode+' puts the camera accent on confirmed final contact at all three tiers', () => {
      for (const [tier,slot] of (['R','T','Y'] as const).entries()) {
        const r=probe('elementalist',slot,mode,{targets:1});
        expect(r.castShake).toBe(0);
        const last=r.contacts.find(e=>e.last);
        expect(last,slot).toBeDefined();
        expect(last!.shake).toBeGreaterThanOrEqual(4+tier);
      }
    });
  }
  it('uses the historical camera timing when playing v9',()=>{
    expect(probe('elementalist','Y','campaign',{rules:9}).castShake).toBeGreaterThan(0);
  });

  describe('1B.1-04 unified awakening presentation controller & v25 probes', () => {
    it('deduplicates casts per session/tick, avoids telegraphs, degrades cleanly, and honors options', () => {
      const core = loadValidatedGameData();
      const elemPack = core.classPacks.elementalist;
      const elemR = elemPack.skills.find((s) => s.slotKey === 'R')!;
      const wmPack = core.classPacks.weapon_master;
      const wmR = wmPack.skills.find((s) => s.slotKey === 'R')!;

      const elemAsset = resolveAwakeningAsset('elementalist', elemR);
      expect(elemAsset?.kind).toBe('apparition');
      expect(elemAsset?.imageUrl).toBe('/art/world/awakening/elementalist.webp');
      expect(elemAsset?.apparitionSceneId).toBe('el_awakening_astral_storm');

      const wmAsset = resolveAwakeningAsset('weapon_master', wmR);
      expect(wmAsset?.kind).toBe('dedicated_motion');
      expect(wmAsset?.dedicatedForm).toBe('weapon_master');

      const ctrl = new AwakeningPresentationController('run_1');
      const castEvt: CombatEvent = {
        tick: 12,
        type: 'skill_cast',
        skillId: elemR.id,
        awakeningTier: 1,
      };
      // Trigger once; duplicate delivery of same cast tick must be ignored
      ctrl.ingestEvents([castEvt], 'elementalist', elemPack.skills, DEFAULT_PLAY_OPTIONS);
      ctrl.ingestEvents([castEvt], 'elementalist', elemPack.skills, DEFAULT_PLAY_OPTIONS);
      expect(ctrl.triggeredTotal).toBe(1);

      // Pause freezes display clock
      ctrl.advanceDisplayMs(200, true);
      expect(ctrl.getRenderState([], DEFAULT_PLAY_OPTIONS).banner?.elapsedMs).toBe(0);

      // Advance 100ms -> visible in full mode with backdropAlpha > 0
      ctrl.advanceDisplayMs(100, false);
      const stateClear = ctrl.getRenderState([], DEFAULT_PLAY_OPTIONS);
      expect(stateClear.visible).toBe(true);
      expect(stateClear.mode).toBe('full');
      expect(stateClear.side).toBe('left');
      expect(stateClear.backdropAlpha).toBeGreaterThan(0);

      // Left telegraph pushes cut-in to right
      const leftTg: ActiveTelegraph = {
        id: 1,
        shape: 'rect',
        style: 'solid_danger',
        icon: 'shockwave',
        x: 240,
        y: 360,
        halfW: 120,
        halfY: 60,
        progress: 0.5,
        label: '危险区',
      };
      const rightTg: ActiveTelegraph = {
        ...leftTg,
        id: 2,
        x: 1020,
      };
      expect(ctrl.getRenderState([leftTg], DEFAULT_PLAY_OPTIONS).side).toBe('right');
      expect(ctrl.getRenderState([rightTg], DEFAULT_PLAY_OPTIONS).side).toBe('left');
      // Right edge of a wide arena: x=935 is near screen left after a 720 px camera pan.
      expect(ctrl.getRenderState([{ ...leftTg, x: 935 }], DEFAULT_PLAY_OPTIONS, -720).side).toBe('right');
      expect(ctrl.getRenderState([leftTg], DEFAULT_PLAY_OPTIONS, -720).side).toBe('left');
      const leftPlayer = new AwakeningPresentationController('left-player');
      leftPlayer.ingestEvents([castEvt], 'elementalist', elemPack.skills, DEFAULT_PLAY_OPTIONS, 128);
      expect(leftPlayer.getRenderState([], DEFAULT_PLAY_OPTIONS).side).toBe('right');
      expect(leftPlayer.getRenderState([rightTg], DEFAULT_PLAY_OPTIONS).side).toBe('left');

      // Dual-side danger degrades to compact mode with backdropAlpha === 0
      const dualDanger = ctrl.getRenderState([leftTg, rightTg], DEFAULT_PLAY_OPTIONS);
      expect(dualDanger.mode).toBe('compact');
      expect(dualDanger.backdropAlpha).toBe(0);

      // simplifiedEffects -> compact, reduceShake -> zero slideOffsetPx, cinematics=false -> off
      const earlyBanner = { ...stateClear.banner!, elapsedMs: 30 };
      expect(computeAwakeningLayout(earlyBanner, [], { ...DEFAULT_PLAY_OPTIONS, simplifiedEffects: true }).mode).toBe(
        'compact'
      );
      expect(
        computeAwakeningLayout(earlyBanner, [], { ...DEFAULT_PLAY_OPTIONS, reduceShake: true }).slideOffsetPx
      ).toBe(0);
      expect(computeAwakeningLayout(earlyBanner, [], { ...DEFAULT_PLAY_OPTIONS, cinematics: false }).visible).toBe(
        false
      );

      // Art failure degrades immediately to compact mode
      ctrl.markArtworkFailed(stateClear.banner!.castKey);
      expect(ctrl.getRenderState([], DEFAULT_PLAY_OPTIONS).mode).toBe('compact');

      // Victory dismiss clears banner immediately
      ctrl.dismiss();
      expect(ctrl.getRenderState([], DEFAULT_PLAY_OPTIONS).visible).toBe(false);

      // Reset session allows replaying same tick/skill cleanly
      ctrl.resetSession('run_2');
      ctrl.ingestEvents([castEvt], 'elementalist', elemPack.skills, DEFAULT_PLAY_OPTIONS);
      expect(ctrl.triggeredTotal).toBe(2);
    });

    it('preserves v25 baseline contact counts for elementalist, weapon_master, mechanic, and striker', () => {
      const checks: Array<[AwakeningDrill | 'elementalist', 'dojo' | 'campaign', number]> = [
        ['elementalist', 'campaign', 6],
        ['elementalist', 'dojo', 6],
        ['weapon_master', 'campaign', 6],
        ['weapon_master', 'dojo', 6],
        ['mechanic', 'campaign', 2],
        ['mechanic', 'dojo', 2],
        ['striker', 'campaign', 2],
        ['striker', 'dojo', 2],
      ];
      for (const [job, mode, expectedHits] of checks) {
        const r = probe(job, 'R', mode, { rules: 25, targets: 1 });
        expect(r.contacts.length, `${job}/${mode}`).toBe(expectedHits);
      }
    });

    it('1B.2-09: audits all 213 awakening slots (71 jobs × R/T/Y) -> 210 on-disk apparitions + 3 dedicated motions, class switch A->B->A, and repeat casts', () => {
      const core = loadValidatedGameData();
      const allSlots = inventory();
      expect(allSlots).toHaveLength(213);

      const dedicatedIds: string[] = [];
      const apparitionIds: string[] = [];
      const fallbackIds: string[] = [];

      for (const entry of allSlots) {
        const pack = core.classPacks[entry.job];
        expect(pack, `Missing class pack for ${entry.job}`).toBeDefined();
        const skill = pack.skills.find((s) => s.id === entry.id);
        expect(skill, `Missing skill ${entry.id} on ${entry.job}`).toBeDefined();
        const resolved = resolveAwakeningAsset(entry.job, skill!);
        expect(resolved, `Failed to resolve awakening asset for ${entry.job}/${entry.id}`).not.toBeNull();

        const diskRel = resolved!.imageUrl.replace(/^\//, '');
        expect(
          fs.existsSync(path.join('public', diskRel)),
          `Missing awakening art on disk: public/${diskRel} (${entry.job}/${entry.id})`
        ).toBe(true);
        const portraitRel = resolved!.portraitUrl.replace(/^\//, '');
        expect(
          fs.existsSync(path.join('public', portraitRel)),
          `Missing portrait on disk: public/${portraitRel} (${entry.job})`
        ).toBe(true);

        if (resolved!.kind === 'dedicated_motion') {
          dedicatedIds.push(entry.id);
        } else if (resolved!.kind === 'apparition') {
          apparitionIds.push(entry.id);
        } else {
          fallbackIds.push(entry.id);
        }
      }

      expect(dedicatedIds.sort()).toEqual([
        'mechanic_r',
        'st_awakening_power_kick',
        'wm_storm_tempest',
      ]);
      expect(apparitionIds).toHaveLength(210);
      expect(fallbackIds).toEqual([]);

      // Class switch A (elementalist) -> B (striker) -> A (elementalist) & repeat cast on later tick
      const ctrl = new AwakeningPresentationController('switch_A_1');
      const elemPack = core.classPacks.elementalist;
      const strikerPack = core.classPacks.striker;
      const elemR = elemPack.skills.find((s) => s.slotKey === 'R')!;
      const strikerR = strikerPack.skills.find((s) => s.slotKey === 'R')!;

      ctrl.ingestEvents(
        [{ tick: 10, type: 'skill_cast', skillId: elemR.id, awakeningTier: 1 }],
        'elementalist',
        elemPack.skills,
        DEFAULT_PLAY_OPTIONS
      );
      expect(ctrl.getRenderState([], DEFAULT_PLAY_OPTIONS).banner?.asset.skillId).toBe(elemR.id);

      // Switch to B -> resetSession immediately clears stale A banner
      ctrl.resetSession('switch_B_2');
      expect(ctrl.getRenderState([], DEFAULT_PLAY_OPTIONS).visible).toBe(false);
      ctrl.ingestEvents(
        [{ tick: 10, type: 'skill_cast', skillId: strikerR.id, awakeningTier: 1 }],
        'striker',
        strikerPack.skills,
        DEFAULT_PLAY_OPTIONS
      );
      expect(ctrl.getRenderState([], DEFAULT_PLAY_OPTIONS).banner?.asset.kind).toBe('dedicated_motion');

      // Switch back to A and cast twice on different ticks -> both trigger cleanly
      ctrl.resetSession('switch_A_3');
      ctrl.ingestEvents(
        [{ tick: 10, type: 'skill_cast', skillId: elemR.id, awakeningTier: 1 }],
        'elementalist',
        elemPack.skills,
        DEFAULT_PLAY_OPTIONS
      );
      ctrl.ingestEvents(
        [{ tick: 90, type: 'skill_cast', skillId: elemR.id, awakeningTier: 1 }],
        'elementalist',
        elemPack.skills,
        DEFAULT_PLAY_OPTIONS
      );
      expect(ctrl.triggeredTotal).toBe(4);
    });

    it('P1 · 04/09: keeps dungeon mount non-blocking when an awakening illustration stalls or fails, retries on re-entry, and ignores late arrivals after destroy', async () => {
      const core = loadValidatedGameData();
      const m1 = loadM1CampaignData();
      const profile = createStarterProfile(m1.gearPool, 'elementalist');
      profile.level = 85;
      profile.awakeningTier = 3;
      const dungeon = m1.dungeonById.lorien_1;
      const skills = core.classPacks.elementalist.skills;

      let failAstral = true;
      let astralCalls = 0;
      const resolvers: Array<(t: Texture) => void> = [];
      let stallAstral = false;

      const makeFakeTexture = () =>
        ({
          width: 256,
          height: 256,
          source: { scaleMode: 'linear', width: 256, height: 256 },
          destroy: () => {},
        }) as unknown as Texture;

      const loadSpy = vi.spyOn(Assets, 'load').mockImplementation((async (url: string) => {
        if (String(url).includes('el_awakening_astral_storm')) {
          astralCalls++;
          if (failAstral) throw new TypeError('Failed to fetch');
          if (stallAstral) {
            return await new Promise<Texture>((res) => {
              resolvers.push(res);
            });
          }
        }
        return makeFakeTexture();
      }) as typeof Assets.load);
      const unloadSpy = vi.spyOn(Assets, 'unload').mockImplementation((async () => {}) as typeof Assets.unload);

      try {
        // 1. Hard rejection of single awakening art MUST NOT fail WorldArt.dungeon()
        const art1 = await WorldArt.dungeon(dungeon, m1, profile, { hellMode: false, hellTier: 'blue', weaponRules: 25 }, skills);
        await vi.waitFor(() => expect(art1.failedApparitions.has('el_awakening_astral_storm')).toBe(true));
        expect(art1.actors.has('elementalist')).toBe(true);
        expect(art1.apparitions.has('el_awakening_astral_storm')).toBe(false);
        art1.destroy();
        await Promise.resolve();

        // 2. Re-entering with slow (stalled) awakening art resolves immediately without waiting AND discards late arrival after destroy!
        failAstral = false;
        stallAstral = true;
        const art2 = await WorldArt.dungeon(dungeon, m1, profile, { hellMode: false, hellTier: 'blue', weaponRules: 25 }, skills);
        expect(art2.actors.has('elementalist')).toBe(true);
        expect(astralCalls).toBe(2); // Retried cleanly!
        expect(art2.pendingApparitions.has('el_awakening_astral_storm')).toBe(true);

        // Destroy art2 (simulating class switch / leave) BEFORE stalled art resolves
        art2.destroy();
        for (const r of resolvers) r(makeFakeTexture());
        await Promise.resolve();
        await Promise.resolve();
        expect(art2.apparitions.has('el_awakening_astral_storm')).toBe(false);
      } finally {
        loadSpy.mockRestore();
        unloadSpy.mockRestore();
      }
    });
  });
});
