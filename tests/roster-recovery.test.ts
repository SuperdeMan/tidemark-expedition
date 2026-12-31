import { describe, expect, it } from 'vitest';
import {
  DualSlotSaveManager,
  MemoryStorageAdapter,
  createAdditionalCharacterProfile,
  createDefaultAccountState,
  createStarterProfile,
  instantiateGear,
  loadM1CampaignData,
  reconcileAccountSummaryFromProfile,
  validateCharacterName,
} from '@core/index';

const m1Data = loadM1CampaignData();

describe('B4-18 · Character Lobby, Dual-Slot Rename, Name Validation & Summary Recovery', () => {
  it('validates character names cleanly (trims spaces, rejects empty/whitespace, caps at 16 Unicode code points)', () => {
    expect(validateCharacterName('').ok).toBe(false);
    expect(validateCharacterName('   \t\n  ').ok).toBe(false);
    expect(validateCharacterName('  剑岚·流光  ')).toEqual({ ok: true, name: '剑岚·流光' });
    expect(validateCharacterName('一二三四五六七八九十一二三四五六').ok).toBe(true);
    expect(validateCharacterName('一二三四五六七八九十一二三四五六七').ok).toBe(false);
    // Surrogate-pair emoji counts as 1 code point, not 2 UTF-16 code units!
    const withEmoji = '剑岚🔥1234567890123'; // 16 code points
    expect(Array.from(withEmoji)).toHaveLength(16);
    expect(validateCharacterName(withEmoji).ok).toBe(true);
  });

  it('renames a character atomically while keeping characterId, inventory, shared vault, drills & replays untouched', () => {
    const adapter = new MemoryStorageAdapter();
    const save = new DualSlotSaveManager(adapter);
    const p1 = createStarterProfile(m1Data.gearPool, 'weapon_master');
    p1.characterName = '初代剑岚';
    p1.completedCurriculum71 = ['branch_01_1-1'];
    const sword = instantiateGear(m1Data.gearPool[0]!, 'gear_keep_owner_1');
    p1.inventory.push(sword);

    const account = createDefaultAccountState(p1);
    const p2 = createAdditionalCharacterProfile(account, '霜月漫游', m1Data.gearPool, 'ranger');
    account.sharedVault.push(instantiateGear(m1Data.gearPool[1]!, 'vault_shared_item_1'));
    expect(save.saveProfile(p1).ok).toBe(true);
    expect(save.saveProfile(p2).ok).toBe(true);
    expect(save.saveAccount(account).ok).toBe(true);

    // Rename non-active character p2 without mutating characterId, p1, or shared vault!
    const res = save.renameCharacter(p2.characterId, account, '  霜月7  ');
    expect(res.ok).toBe(true);
    expect(res.name).toBe('霜月7');
    expect(res.profile?.characterId).toBe(p2.characterId);
    expect(res.profile?.characterName).toBe('霜月7');
    expect(res.account?.characters.find((c) => c.characterId === p2.characterId)?.characterName).toBe('霜月7');
    expect(res.account?.sharedVault).toHaveLength(1);

    // Rename active character p1 -> keeps inventory, completedCurriculum71, and characterId intact!
    const res1 = save.renameCharacter(p1.characterId, res.account!, '流光剑客');
    expect(res1.ok).toBe(true);
    expect(res1.profile?.characterId).toBe(p1.characterId);
    expect(res1.profile?.inventory.some((g) => g.uid === sword.uid)).toBe(true);
    expect(res1.profile?.completedCurriculum71).toEqual(['branch_01_1-1']);
  });

  it('heals out-of-sync account summary from authoritative profile record when summary write lags', () => {
    const p = createStarterProfile(m1Data.gearPool, 'berserker');
    p.characterName = '旧名红眼';
    const account = createDefaultAccountState(p);
    p.characterName = '新名狱血魔神';
    p.level = 85;
    p.awakeningTier = 3;

    expect(account.characters[0]!.characterName).toBe('旧名红眼');
    const changed = reconcileAccountSummaryFromProfile(account, p);
    expect(changed).toBe(true);
    expect(account.characters[0]!.characterName).toBe('新名狱血魔神');
    expect(account.characters[0]!.level).toBe(85);
    expect(account.characters[0]!.awakeningTier).toBe(3);
  });
});
