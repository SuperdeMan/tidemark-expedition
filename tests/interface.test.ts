import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYBINDINGS, DEFAULT_PLAY_OPTIONS, DualSlotSaveManager, MemoryStorageAdapter,
  createDefaultAccountState, normalizePlayOptions, validKeybindings,
} from '@core/persistence';
import { battleKey } from '@ui/gamepad';
import { proposeBinding, WASD_BINDINGS } from '@ui/controlBindings';
import { searchTown } from '@ui/townDirectory';
import { createInitialTownNav, popTownNav, pushTownNav } from '@ui/townRoutes';
import { loadM1CampaignData } from '@core/m1Data';
import { PageToggleInput } from '@render/pageToggleInput';

describe('Shared controls and readouts', () => {
  it('separates two adjacent presses without retriggering a hold or carrying a pending change out of pause', () => {
    const input = new PageToggleInput();
    input.press(); // mouse
    expect(input.sample(false,false)).toBe(true);
    input.press(); // keyboard on the very next tick
    expect(input.sample(true,false)).toBe(false);
    expect(input.sample(false,false)).toBe(true);
    expect(input.sample(false,false)).toBe(false);
    input.press();
    expect(Array.from({length:12},()=>input.sample(true,false))).toEqual(Array(12).fill(true));
    expect(input.sample(false,true)).toBe(false); // gamepad after key-up
    input.cancel();
    expect(input.sample(false,false)).toBe(false);
  });
  it('exchanges occupied keys only on an explicit proposal and never clears a required slot', () => {
    const current = {...DEFAULT_KEYBINDINGS, weaponSwap:''};
    const swap = proposeBinding(current, 'attack', 'KeyC');
    expect(swap.kind).toBe('swap');
    if (swap.kind !== 'swap') throw Error('missing swap');
    expect(swap.keys).toMatchObject({attack:'KeyC',jump:'KeyX'});
    expect(validKeybindings(swap.keys)).toEqual(swap.keys);
    expect(proposeBinding(current,'weaponSwap','KeyX').kind).toBe('invalid');
    expect(current.attack).toBe('KeyX');
    expect(proposeBinding(current,'attack','Digit6').kind).toBe('invalid');
    expect(proposeBinding(current,'attack','Escape').kind).toBe('invalid');
    expect(proposeBinding(current,'attack','F11').kind).toBe('invalid');
  });

  it('restores old 6 and M bindings without stealing a skill or relabelling an absent utility', () => {
    const kb = validKeybindings({attack:'Digit6',slotY:'KeyM'});
    expect(kb).toMatchObject({attack:'Digit6',slotY:'KeyM',tacticalWheel:''});
    expect(battleKey('X',kb,null)).toBe('6');
    expect(battleKey('Wheel',kb,null)).toBe('未绑定');
    expect(battleKey('Wheel',kb,'dual')).toBe('R2+↓');
    expect(battleKey('Reset',kb,'xbox',35)).toBe('LB');
    expect(battleKey('Reset',kb,'xbox',36)).toBe('RT+LB');
  });

  it('round-trips alternate controls and display options alongside manual locks', () => {
    const disk = new MemoryStorageAdapter();
    const manager = new DualSlotSaveManager(disk);
    const account = createDefaultAccountState();
    account.keybindings = {...WASD_BINDINGS};
    account.playOptions = {...DEFAULT_PLAY_OPTIONS, compactHud:true, showRunClock:true, lockedManualSkills:['wm_draw_sword']};
    expect(manager.saveAccount(account).ok).toBe(true);
    const loaded = new DualSlotSaveManager(disk).loadAccount().data!;
    expect(loaded.keybindings).toEqual(WASD_BINDINGS);
    expect(loaded.playOptions).toEqual(account.playOptions);
    expect(battleKey('X',loaded.keybindings,null)).toBe('J');
    expect(battleKey('A',loaded.keybindings,null)).toBe('Z');
    expect(normalizePlayOptions({compactHud:'true' as never,showRunClock:5 as never})).toEqual(DEFAULT_PLAY_OPTIONS);
  });
});

describe('Town search and return history', () => {
  it('resolves player terms, keyboard shortcuts and Chinese IME full-width letters to the right destination', () => {
    expect(searchTown('复活币')[0]).toMatchObject({sub:'workshop',section:'rest'});
    expect(searchTown('转甲')[0]).toMatchObject({sub:'forge',section:'material'});
    expect(searchTown('  ＳＰ ')[0]).toMatchObject({sub:'build'});
    expect(searchTown('ｋ')[0]).toMatchObject({sub:'build'});
    expect(searchTown('２Ｐ')[0]).toMatchObject({action:'duel'});
    expect(searchTown('  ')).toEqual([]);
    expect(searchTown('不存在的功能')).toEqual([]);
  });
  it('remembers different sections of the same view, but coalesces repeated jumps', () => {
    const start = createInitialTownNav();
    const inn = pushTownNav(start,{primary:'craft',sub:'workshop',section:'rest'});
    const alchemy = pushTownNav(inn,{primary:'craft',sub:'workshop',section:'alchemy'});
    const repeated = pushTownNav(alchemy,{...alchemy.current});
    expect(repeated.stack).toHaveLength(2);
    expect(popTownNav(repeated).current.section).toBe('rest');
    expect(popTownNav(popTownNav(repeated)).current).toEqual(start.current);
  });
  it('finds the real stage by its name and boss without replacing a practice shortcut', () => {
    const world = loadM1CampaignData();
    const stage = world.dungeonById.lorien_1;
    expect(searchTown('松灯林',world)[0]).toMatchObject({stageId:stage.id});
    expect(searchTown(world.monsterById[stage.bossId].name,world)).toContainEqual(expect.objectContaining({stageId:stage.id}));
    expect(searchTown('松灯林首房试武',world)[0]).toMatchObject({action:'lorien'});
  });
});
