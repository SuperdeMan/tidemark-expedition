import type { DungeonDefinition, DungeonRoomDef } from './m1Data';
import type { DungeonDifficulty } from './progression';

type Series = 'illusion' | 'death' | 'despair' | 'arena';
type Anchor = readonly [step: number, hpThousands: number, attack: number, opening: number];

// Budget for the entire encounter at its fixed difficulty. The same monster
// can be a campaign boss, a tower escort or a solo opponent. Its campaign
// multiplier must not create a cliff every time the tower cycles its roster.
const curves: Record<Series, readonly Anchor[]> = {
  illusion: [
    [1, 30, 355, 1], [5, 72, 560, .96], [10, 170, 865, .91],
    [15, 390, 1200, .86], [20, 805, 1630, .81], [24, 1240, 2060, .77],
    [25, 1650, 2210, .73],
  ],
  death: [
    [1, 36, 425, 1], [10, 130, 760, .95], [20, 345, 1140, .9],
    [29, 740, 1530, .85], [30, 920, 1660, .83], [35, 1250, 1880, .8],
    [40, 1610, 2160, .78], [44, 1910, 2330, .77], [45, 2220, 2490, .76],
  ],
  despair: [
    [1, 1050, 2320, .94], [10, 1450, 2570, .9], [30, 2050, 2940, .86],
    [49, 2730, 3350, .83], [50, 3150, 3410, .82], [70, 4150, 4000, .78],
    [80, 4900, 4500, .75], [90, 6300, 5050, .72], [99, 11000, 5650, .69],
    [100, 15250, 6140, .66],
  ],
  arena: [
    [1, 820, 1760, .98], [4, 1570, 2280, .9], [7, 3090, 3250, .82],
    [9, 5220, 4420, .74], [10, 7540, 5400, .69],
  ],
};

export function challengeDifficulty(kind: Series, step: number): DungeonDifficulty {
  switch (kind) {
    case 'illusion': return step >= 18 ? 'master' : step >= 10 ? 'expert' : 'normal';
    case 'death': return step >= 35 ? 'king' : step >= 20 ? 'master' : 'expert';
    case 'despair': return step >= 80 ? 'slayer' : step >= 50 ? 'king' : 'master';
    case 'arena': return step >= 8 ? 'king' : step >= 5 ? 'master' : 'expert';
  }
}

export interface ChallengeStage {
  kind: Series;
  step: number;
  legacyLevels?: [number, number];
}

export function challengePressure(stage: ChallengeStage) {
  const points = curves[stage.kind];
  const step = Math.max(1, Math.min(stage.step, points[points.length - 1][0]));
  const i = Math.max(1, points.findIndex(row => row[0] >= step));
  const a = points[i - 1], b = points[i];
  const fraction = (step - a[0]) / (b[0] - a[0]);
  const interpolate = (col: 1 | 2 | 3) => a[col] + (b[col] - a[col]) * fraction;
  return { hp: Math.round(interpolate(1) * 1000), attack: Math.round(interpolate(2)), opening: interpolate(3) };
}

/** Preserve the opponent's moves, defenses, affixes and telegraphs. Two equal
 * opponents split HP evenly. Escorts share the smaller part of the budget. */
export function challengeRoster(d: DungeonDefinition, room: DungeonRoomDef, rules: number) {
  if (rules < 32 || !d.challenge || room.type !== 'boss') return;
  const budget = challengePressure(d.challenge);
  let leaders = 0, escorts = 0;
  for (const row of room.spawns) {
    const [id, count = '1'] = row.split(':');
    if (id === d.bossId) leaders += Number(count);
    else escorts += Number(count);
  }
  if (!leaders) return;
  const escortHp = escorts ? Math.round(budget.hp * .3 / escorts) : 0;
  const leaderHp = Math.round((budget.hp - escorts * escortHp) / leaders);
  return {
    opening: budget.opening,
    leader: { hp: leaderHp, attack: budget.attack },
    escort: { hp: escortHp, attack: Math.round(budget.attack * (escorts > 1 ? .55 : .7)) },
  };
}
