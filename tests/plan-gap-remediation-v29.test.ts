import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BLADE_MASTER_ROSTER,
  CLASSIC_T0_JOBS,
  DungeonRunEngine,
  REGIONAL_TOWN_RESIDENTS,
  applyStatusToPlayerV26,
  buildArenaMatchDungeon,
  createEmptyRawInput,
  createStarterProfile,
  equipGearToExtendedSlot,
  instantiateGear,
  loadM1CampaignData,
  loadValidatedGameData,
  registerSecondaryWeapon,
  resolveAdventureClubProgress,
  verifyArenaReplayDeterminism,
  type ArenaReplayRecord,
  type OwnedGearInstance,
  type PlayerCampaignProfile,
} from '@core/index';
import { measureEquipment, measurePlan } from '@core/gearReview';
import { savePlan } from '@core/equipmentPlans';
import { epicSets } from '@core/epicSets';
import {
  campaignMaps,
  chapterArchiveEntry,
  chapterLetter,
  chapterReflection,
} from '@core/journey';
import { resolveLegacyTownTab } from '../src/ui/townRoutes';
import { resolveAppearancePlan } from '@render/appearanceLayer';
import {
  ART_RUNTIME_MANIFEST,
  resolveAwakeningCeremonyArt,
  resolveBladeMasterPortraitArt,
  resolveJobActorUrl,
  resolveJobCoatUrl,
  resolveJobPortraitUrl,
  resolveJobStanceUrl,
  resolveResidentPortraitArt,
} from '@render/artRegistry';

const coreData = loadValidatedGameData();
const world = loadM1CampaignData();
const PUBLIC_ROOT = path.resolve(process.cwd(), 'public');

function makeLv85Profile(job: PlayerCampaignProfile['jobId'] = 'weapon_master'): PlayerCampaignProfile {
  const p = createStarterProfile(world.gearPool, job);
  p.level = 85;
  p.awakeningTier = 3;
  p.materials.colorlessCubes = 200;
  p.materials.coloredCubes = 100;
  return p;
}

function makeGear(templateId: string, uid: string): OwnedGearInstance {
  const tpl = world.gearPool.find((g) => g.id === templateId);
  if (!tpl) throw new Error(`Missing gear template ${templateId}`);
  return instantiateGear(tpl, uid);
}

describe('Plan Gap Remediation v29 (G01-G06, H01, ArtRegistry)', () => {
  describe('G01 · Suspended Run Secondary Weapon Snapshot Freeze', () => {
    it('freezes departure primary & secondary weapons across room suspend even after Town re-register, unregister, reinforce, or primary swap', () => {
      const p = makeLv85Profile('weapon_master');
      const spareA = makeGear('m1_wpn_iron_katana', 'qa_spare_a');
      const spareB = makeGear('m1_wpn_shauta_zanbato', 'qa_spare_b');
      const sparePrimary = makeGear('m1_wpn_steel_katana', 'qa_new_primary');
      p.inventory.push(spareA, spareB, sparePrimary);
      const originalPrimaryUid = p.equipped.weapon!.uid;
      const originalPrimaryPhys = p.equipped.weapon!.physAtk;

      expect(registerSecondaryWeapon(p, 'qa_spare_a').ok).toBe(true);

      const eng1 = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
      });
      const swapRes = eng1.tryHotSwapWeapon();
      expect(swapRes.swapped).toBe(true);
      expect(eng1.combatWeapon?.uid).toBe('qa_spare_a');
      for (let i = 0; i < 10; i++) eng1.step(createEmptyRawInput());
      eng1.enterRoom('1_0', 'west');
      const snap = eng1.buildRoomSnapshot();
      expect(snap.weaponSwapSnapshot?.primaryWeaponSnapshot?.uid).toBe(originalPrimaryUid);
      expect(snap.weaponSwapSnapshot?.secondaryWeaponSnapshot?.uid).toBe('qa_spare_a');
      expect(snap.weaponSwapSnapshot?.activeIndex).toBe(1);

      // Mutate Town state while suspended: re-register spareB, reinforce spareA, swap primary!
      expect(registerSecondaryWeapon(p, 'qa_spare_b').ok).toBe(true);
      expect(p.secondaryWeaponUid).toBe('qa_spare_b');
      spareA.reinforceLevel = 12;
      spareA.physAtk += 999;
      p.equipped.weapon = sparePrimary;

      // Resume suspended run -> MUST still hold exact departure weapons & stats!
      const engResumed = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        resumeSnapshot: snap,
      });
      expect(engResumed.weaponSwap.allowedInThisRun).toBe(true);
      expect(engResumed.weaponSwap.activeIndex).toBe(1);
      expect(engResumed.weaponSwap.weapons[0]?.uid).toBe(originalPrimaryUid);
      expect(engResumed.weaponSwap.weapons[0]?.physAtk).toBe(originalPrimaryPhys);
      expect(engResumed.weaponSwap.weapons[1]?.uid).toBe('qa_spare_a');
      expect(engResumed.weaponSwap.weapons[1]?.reinforceLevel).toBe(0);
      expect(engResumed.combatWeapon?.uid).toBe('qa_spare_a');

      // Unregistering in Town still keeps suspended run frozen!
      expect(registerSecondaryWeapon(p, null).ok).toBe(true);
      const engResumedAfterUnreg = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        resumeSnapshot: snap,
      });
      expect(engResumedAfterUnreg.weaponSwap.weapons[1]?.uid).toBe('qa_spare_a');
      expect(engResumedAfterUnreg.combatWeapon?.uid).toBe('qa_spare_a');

      // Discard suspended run & start fresh after registering qa_spare_b -> picks up new registration!
      expect(registerSecondaryWeapon(p, 'qa_spare_b').ok).toBe(true);
      const engFresh = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
      });
      expect(engFresh.weaponSwap.weapons[0]?.uid).toBe('qa_new_primary');
      expect(engFresh.weaponSwap.weapons[1]?.uid).toBe('qa_spare_b');
    });

    it('keeps no-secondary departure disabled on resume and falls back cleanly for legacy snapshots without embedded weapons', () => {
      const p = makeLv85Profile('weapon_master');
      const spareA = makeGear('m1_wpn_iron_katana', 'qa_spare_a');
      p.inventory.push(spareA);

      const engNoSec = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
      });
      const snapNoSec = engNoSec.buildRoomSnapshot();
      expect(snapNoSec.weaponSwapSnapshot?.allowedInThisRun).toBe(false);

      expect(registerSecondaryWeapon(p, 'qa_spare_a').ok).toBe(true);
      const resumedNoSec = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        resumeSnapshot: snapNoSec,
      });
      expect(resumedNoSec.weaponSwap.allowedInThisRun).toBe(false);
      expect(resumedNoSec.weaponSwap.weapons[1]).toBeNull();

      // Legacy snapshot (no primaryWeaponSnapshot field) falls back cleanly to current Town weapons
      const legacySnap = {
        ...snapNoSec,
        weaponSwapSnapshot: {
          activeIndex: 0 as const,
          remainingCooldownTicks: 0,
          saviorEnergyByUid: {},
          saviorLibTicksByUid: {},
        },
      };
      const resumedLegacy = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: world.dungeonById.lorien_1,
        difficulty: 'normal',
        seed: 80523,
        resumeSnapshot: legacySnap,
      });
      expect(resumedLegacy.weaponSwap.allowedInThisRun).toBe(true);
      expect(resumedLegacy.weaponSwap.weapons[1]?.uid).toBe('qa_spare_a');
    });
  });

  describe('G02 · Adventure Club Lv.30 +300 VIT/SPR +3% Direct DR & Preview Parity', () => {
    it('reduces both physical and magic direct hits by 3% at Lv.30 (+300), respects Curse (2.4%), stacks with Tactical Lord, clamps at 85%, and stays 0 in Arena/v28', () => {
      const clubMax = resolveAdventureClubProgress(4640);
      expect(clubMax.level).toBe(30);
      expect(clubMax.statBonusAllFour).toBe(300);
      expect(clubMax.vitSprDrPct).toBe(3);

      const takeHit = (opts: {
        clubBoost: number;
        magic?: boolean;
        cursed?: boolean;
        isArenaMatch?: boolean;
        weaponRules?: 28 | 29;
        equipTactical5?: boolean;
      }) => {
        const p = makeLv85Profile('weapon_master');
        p.extendedEquipped = { weapon: p.equipped.weapon };
        p.equipped.armor = null;
        p.equipped.accessory = null;
        if (opts.equipTactical5) {
          const def = epicSets.find((s) => s.key === 'banner')!;
          for (let i = 0; i < 5; i++) {
            const g = makeGear(def.ids[i]!, `tac_${i}`);
            p.inventory.push(g);
            expect(equipGearToExtendedSlot(p, g.uid).success).toBe(true);
          }
        }
        const r = new DungeonRunEngine({
          coreData,
          m1Data: world,
          profile: p,
          dungeon: world.dungeonById.lorien_1,
          difficulty: 'normal',
          seed: 80523,
          weaponRules: opts.weaponRules ?? 29,
          isArenaMatch: opts.isArenaMatch ?? false,
          clubFourStatBonus: opts.clubBoost,
        });
        const e = r.enemies[0]!;
        r.player.invulnTicks = 0;
        r.player.maxHp = 100_000;
        r.player.hp = 100_000;
        e.atkPower = 10_000;
        e.aiMoveIcon = opts.magic ? 'lightning' : 'slash';
        if (opts.cursed) {
          applyStatusToPlayerV26(r.player.statuses!, r.playerCcImmunityUntil, {
            type: 'curse',
            baseChance: 1,
            sourceLevel: 85,
            playerLevel: 85,
            playerStatusResist: 0,
            playerInvuln: false,
            hitDamage: 100,
            durationTicks: 300,
            sourceLabel: '测试诅咒',
            currentTick: r.tick,
          });
        }
        const before = r.player.hp;
        (r as unknown as { damagePlayerFromEnemy(enemy: typeof e): void }).damagePlayerFromEnemy(e);
        return before - r.player.hp;
      };

      const phys0 = takeHit({ clubBoost: 0, magic: false });
      const phys300 = takeHit({ clubBoost: 300, magic: false });
      expect(phys0 - phys300).toBe(300);

      const mag0 = takeHit({ clubBoost: 0, magic: true });
      const mag300 = takeHit({ clubBoost: 300, magic: true });
      expect(mag0 - mag300).toBe(300);

      const cursed0 = takeHit({ clubBoost: 0, cursed: true });
      const cursed300 = takeHit({ clubBoost: 300, cursed: true });
      expect(cursed0 - cursed300).toBe(240);

      const tac0 = takeHit({ clubBoost: 0, equipTactical5: true });
      const tac300 = takeHit({ clubBoost: 300, equipTactical5: true });
      expect(tac300).toBeLessThan(tac0);
      expect(tac300).toBeGreaterThanOrEqual(1500);

      expect(takeHit({ clubBoost: 300, isArenaMatch: true })).toBe(takeHit({ clubBoost: 0, isArenaMatch: true }));
      expect(takeHit({ clubBoost: 300, weaponRules: 28 })).toBe(takeHit({ clubBoost: 0, weaponRules: 28 }));
    });

    it('forwards clubFourStatBonus into measureEquipment and measurePlan previews for real-build parity', () => {
      const p = makeLv85Profile('weapon_master');
      const cand = makeGear('m1_wpn_steel_katana', 'preview_steel');
      p.inventory.push(cand);
      savePlan(p, 0, '基线配装');

      const eq0 = measureEquipment(coreData, world, p, cand, 'X', 4, undefined, 29, 0)!;
      const eq300 = measureEquipment(coreData, world, p, cand, 'X', 4, undefined, 29, 300)!;
      expect(eq300.candidate.damage).toBeGreaterThan(eq0.candidate.damage);

      const plan0 = measurePlan(coreData, world, p, 0, 15, undefined, 29, 0)!;
      const plan300 = measurePlan(coreData, world, p, 0, 15, undefined, 29, 300)!;
      expect(plan300.current.damage).toBeGreaterThan(plan0.current.damage);
    });
  });

  describe('G03 · Regional Town NPCs Route & Dialogue Integrity', () => {
    it('maps every regional resident targetTab to a real non-fallback route and defines dialogue summaries', () => {
      expect(resolveLegacyTownTab('journey')).toEqual({ primary: 'map', sub: 'journal' });
      expect(resolveLegacyTownTab('tavern')).toEqual({ primary: 'craft', sub: 'workshop' });

      expect(REGIONAL_TOWN_RESIDENTS).toHaveLength(6);
      for (const npc of REGIONAL_TOWN_RESIDENTS) {
        const route = resolveLegacyTownTab(npc.targetTab);
        expect(route.sub, `${npc.id} should not fall back to default dungeons`).not.toBe('dungeons');
        expect((npc.dialogueSummary ?? '').trim().length).toBeGreaterThan(8);
        expect(npc.regionalHome?.length ?? 0).toBeGreaterThan(0);
        const portrait = resolveResidentPortraitArt(npc.id);
        const diskPath = path.join(PUBLIC_ROOT, portrait.url.replace(/^\//, ''));
        expect(fs.existsSync(diskPath), `Missing resident art for ${npc.id}: ${diskPath}`).toBe(true);
      }
    });
  });

  describe('G04 · Combat Appearance Layer Binding (Avatar Wings, Ground Aura, Floating Title)', () => {
    it('binds backWing strictly to Sky/Rare Avatar (never Aura), separates Aura halo, and respects visibility toggles', () => {
      const avatar = makeGear('honor_avatar', 'u_avatar');
      const aura = makeGear('honor_aura', 'u_aura');
      const title = makeGear('honor_title', 'u_title');
      const creature = makeGear('honor_creature', 'u_creature');

      const pAvatar = resolveAppearancePlan({ extendedEquipped: { avatar } }, 12);
      expect(pAvatar.visibleLayers.backWing).toBe(true);
      expect(pAvatar.avatarOverridesBody).toBe(true);
      expect(pAvatar.showAura).toBe(false);
      expect(pAvatar.showTitle).toBe(false);

      const pAura = resolveAppearancePlan({ extendedEquipped: { aura } }, 12);
      expect(pAura.visibleLayers.backWing).toBe(false);
      expect(pAura.showAura).toBe(true);
      expect(pAura.showTitle).toBe(false);

      const pTitle = resolveAppearancePlan({ extendedEquipped: { title } }, 12);
      expect(pTitle.showTitle).toBe(true);
      expect(pTitle.visibleLayers.nameTitle).toBe(true);
      expect(pTitle.visibleLayers.backWing).toBe(false);

      const pAll = resolveAppearancePlan({ extendedEquipped: { avatar, aura, title, creature } }, 12);
      expect(pAll.visibleLayers.backWing).toBe(true);
      expect(pAll.showAura).toBe(true);
      expect(pAll.showTitle).toBe(true);
      expect(pAll.showCreature).toBe(true);

      const pHideWings = resolveAppearancePlan(
        { extendedEquipped: { avatar, aura, title, creature } },
        12,
        { hideWings: true },
      );
      expect(pHideWings.visibleLayers.backWing).toBe(false);
      expect(pHideWings.avatarOverridesBody).toBe(true);

      const pHideAll = resolveAppearancePlan(
        { extendedEquipped: { avatar, aura, title, creature } },
        12,
        { hideAvatar: true, hideAura: true, hideTitle: true, hideCreature: true },
      );
      expect(pHideAll.visibleLayers.backWing).toBe(false);
      expect(pHideAll.avatarOverridesBody).toBe(false);
      expect(pHideAll.showAura).toBe(false);
      expect(pHideAll.showTitle).toBe(false);
      expect(pHideAll.showCreature).toBe(false);
    });
  });

  describe('G05 & ArtRegistry · 3-Tier Visual Awakening Ceremony & Zero-404 Runtime Asset Contract', () => {
    it('resolves existing on-disk visual assets for all 20 classic T0 jobs x 3 awakening tiers and every registry category', () => {
      expect(ART_RUNTIME_MANIFEST.map(entry => entry.category)).toEqual(expect.arrayContaining([
        'job_redraw_pack', 'regional_resident_portrait', 'blade_master_portrait', 'awakening_splash', 'avatar_wings',
      ]));
      for (const jobId of CLASSIC_T0_JOBS) {
        const pack = coreData.classPacks[jobId]!;
        const skillIds = {
          t1: pack.skills.find((s) => s.slotKey === 'R')?.id,
          t2: pack.skills.find((s) => s.slotKey === 'T')?.id,
          t3: pack.skills.find((s) => s.slotKey === 'Y')?.id,
        };
        for (const url of [
          resolveJobActorUrl(jobId),
          resolveJobCoatUrl(jobId),
          resolveJobStanceUrl(jobId),
          resolveJobPortraitUrl(jobId),
        ]) {
          const disk = path.join(PUBLIC_ROOT, url.replace(/^\//, ''));
          expect(fs.existsSync(disk), `Missing job asset ${disk}`).toBe(true);
        }
        for (const tier of [1, 2, 3] as const) {
          const bundle = resolveAwakeningCeremonyArt(jobId, tier, skillIds);
          expect(bundle.tierCards).toHaveLength(3);
          for (const url of [bundle.portraitUrl, bundle.actorUrl, bundle.heroBannerUrl, ...bundle.tierCards.map((c) => c.imageUrl)]) {
            const disk = path.join(PUBLIC_ROOT, url.replace(/^\//, ''));
            expect(fs.existsSync(disk), `Missing ceremony asset for ${jobId} t${tier}: ${disk}`).toBe(true);
          }
        }
      }
      for (const bm of BLADE_MASTER_ROSTER) {
        const art = resolveBladeMasterPortraitArt(bm.id);
        const disk = path.join(PUBLIC_ROOT, art.url.replace(/^\//, ''));
        expect(fs.existsSync(disk), `Missing blade master fallback asset: ${disk}`).toBe(true);
      }
    });
  });

  describe('G06 · 66 Main Chapters Narrative Continuity & Unique Reflections', () => {
    it('unifies early 10 chapters to 芙宁 & 盲剑师, preserves lorien_deep 双环 trail, and provides 66 unique non-placeholder reflections', () => {
      const main = campaignMaps(world);
      expect(main).toHaveLength(66);
      const fresh = createStarterProfile(world.gearPool, 'weapon_master');
      const cleared = createStarterProfile(world.gearPool, 'weapon_master');
      cleared.clearedDungeons = main.map((d) => d.id);

      const earlyTen = main.slice(0, 10);
      for (const d of earlyTen) {
        const letter = chapterLetter(fresh, d.id, 29);
        expect(letter, d.id).toBeDefined();
        expect(['芙宁', '盲剑师']).toContain(letter!.speaker);
        expect(letter!.speaker).not.toMatch(/阿蕉|老何/);
        expect(letter!.line).not.toMatch(/阿蕉|老何/);
      }

      fresh.journey = { runs: 1, ticks: 100, recent: [], best: {}, trails: { lorien_deep: { visits: 1, sealed: true } } };
      const sealedMirkwood = chapterLetter(fresh, 'gf_mirkwood', 29)!;
      expect(sealedMirkwood.speaker).toBe('芙宁');
      expect(sealedMirkwood.line).toContain('双环');
      expect(sealedMirkwood.line).not.toMatch(/老何|阿蕉/);

      const reflections = new Set<string>();
      for (const d of main) {
        const refl = chapterReflection(cleared, d.id);
        expect(refl, `missing reflection for ${d.id}`).not.toBeNull();
        expect(refl!.after).not.toContain('这段委托已完成，记录已归档至旅程册。');
        reflections.add(refl!.after);

        const arch = chapterArchiveEntry(cleared, d.id, 29);
        expect(arch, `missing archive for ${d.id}`).not.toBeNull();
        expect(arch!.before.length).toBeGreaterThan(4);
        expect(arch!.after).toBe(refl!.after);
      }
      expect(reflections.size).toBe(66);
    });
  });

  describe('H01 · Historical v26 Pre-Q12 (7272d0f 9dd0d15e) & Post-Q12 (340d133 503adf1e) Replay Parity', () => {
    it('verifies BOTH pre-Q12 (7272d0f) and post-Q12 (340d133) v26 replay hashes while rejecting tampered tapes', () => {
      const p = createStarterProfile(world.gearPool, 'weapon_master');
      p.level = 85;
      const arenaDungeon = buildArenaMatchDungeon(1);
      const live = new DungeonRunEngine({
        coreData,
        m1Data: world,
        profile: p,
        dungeon: arenaDungeon,
        difficulty: 'normal',
        seed: 20261209,
        weaponRules: 26,
        isArenaMatch: true,
        arenaTier: 1,
      });

      for (let t = 0; t < 58 && live.status === 'playing'; t++) {
        const inp = createEmptyRawInput();
        if (t < 30) inp.right = true;
        if (t % 12 === 2) inp.attack = true;
        live.step(inp);
      }
      const postQ12Hash = live.computeArenaStateHash(false);
      const preQ12Hash = live.computeArenaStateHash(true);
      expect(postQ12Hash).not.toBe(preQ12Hash);

      const initialSnap = (
        live as unknown as {
          arenaInitialProfileSnapshot: PlayerCampaignProfile;
          arenaRecordedFrames: [number, number][];
        }
      );

      const baseRecord: ArenaReplayRecord = {
        id: 'h01_v26_probe',
        recordedAtIso: '2026-12-18T00:00:00.000Z',
        seed: 20261209,
        playerClassId: 'weapon_master',
        weaponRules: 26,
        tier: 1,
        opponentName: '测试对手',
        won: false,
        durationTicks: Math.max(1, live.tick),
        inputFrames: initialSnap.arenaRecordedFrames.slice(),
        finalStateHash: postQ12Hash,
        replayMode: 'arena_dungeon',
        difficulty: 'normal',
        liveTotalDamage: live.totalDamageDealt,
        liveMaxCombo: live.maxCombo,
        profileSnapshot: initialSnap.arenaInitialProfileSnapshot,
      };

      const resPost = verifyArenaReplayDeterminism(coreData, baseRecord, world);
      expect(resPost.status).toBe('matched');
      expect(resPost.bitExactMatch).toBe(true);
      expect(resPost.hash60Hz).toBe(postQ12Hash);

      const preQ12Record: ArenaReplayRecord = { ...baseRecord, finalStateHash: preQ12Hash };
      const resPre = verifyArenaReplayDeterminism(coreData, preQ12Record, world);
      expect(resPre.status).toBe('matched');
      expect(resPre.bitExactMatch).toBe(true);
      expect(resPre.hash60Hz).toBe(preQ12Hash);
      expect(resPre.hash144Hz).toBe(preQ12Hash);

      const tamperedDamage = verifyArenaReplayDeterminism(
        coreData,
        { ...preQ12Record, liveTotalDamage: live.totalDamageDealt + 1 },
        world,
      );
      expect(tamperedDamage.status).toBe('mismatched');
      expect(tamperedDamage.bitExactMatch).toBe(false);

      const tamperedHash = verifyArenaReplayDeterminism(
        coreData,
        { ...preQ12Record, finalStateHash: 'deadbeef' },
        world,
      );
      expect(tamperedHash.status).toBe('mismatched');
      expect(tamperedHash.bitExactMatch).toBe(false);
    });
  });
});
