import type { DungeonRunEngine } from '@core/dungeonRun';
import type { OwnedGearInstance } from '@core/progression';

export interface EpicFind {
  item: OwnedGearInstance;
  source: '怪物掉落' | '深渊守卫' | '团本翻牌';
  wish: boolean;
}

type LootView = Pick<DungeonRunEngine,'collectedGear'|'groundLoot'|'hellDropResult'|'clearSettlement'>;

export function epicFinds(run: LootView, seen = new Set<string>()): EpicFind[] {
  const finds: EpicFind[] = [];
  const clear = run.clearSettlement;
  const guardian = run.hellDropResult?.droppedEpic ?? clear?.hellDroppedEpic;
  const raid = clear?.preRolledAntonFlip?.bonusEpic;
  const add = (item?: OwnedGearInstance | null) => {
    if (item?.rarity !== 'epic' || seen.has(item.uid)) return;
    seen.add(item.uid);
    const hell = item.uid === guardian?.uid || item.uid.startsWith('hell_epic_');
    finds.push({
      item, source: hell ? '深渊守卫' : item.uid === raid?.uid ? '团本翻牌' : '怪物掉落',
      wish: hell && !!(run.hellDropResult?.wishlistHit ?? clear?.hellWishlistHit),
    });
  };
  for (const item of run.collectedGear) add(item);
  for (const loot of run.groundLoot) add(loot.gear);
  add(clear?.hellDroppedEpic);
  add(raid);
  return finds;
}
