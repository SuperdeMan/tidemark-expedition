import { WORLD_HEIGHT, WORLD_WIDTH } from '@core/physics';
import type { FloatingDamageNumber, StatusType } from '@core/types';

export type DamageDisplayTier =
  | 'crit'
  | 'counter'
  | 'back'
  | 'yellow'
  | 'white'
  | 'heal'
  | 'poise_break'
  | 'status'
  | 'status_bleeding'
  | 'status_poison'
  | 'status_burn'
  | 'status_electrocution';

export interface DamageStarburstSpec {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: number;
}

export interface DamageBoundsRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ComputedDamageLayout {
  id: number;
  groupId: number | null;
  targetUid: number | null;
  partIndex: number;
  tier: DamageDisplayTier;
  /** Main numeric / status text (counter/back badges are separated into `badgeText`). */
  text: string;
  /** Independent compact badge caption placed above the main hit ('' when none). */
  badgeText: string;
  x: number;
  y: number;
  badgeX: number;
  badgeY: number;
  /** Estimated bounding box of this item (plus badge if present) inside stage coordinates. */
  bounds: DamageBoundsRect;
  scale: number;
  alpha: number;
  starburst: DamageStarburstSpec | null;
}

export interface DamagePresentationOptions {
  simplifiedEffects?: boolean;
  /** Project room positions before applying stage limits or testing collisions. */
  viewportLeft?: number;
  /** Stage-space regions reserved for the hero silhouette and HUD. */
  reserved?: readonly DamageBoundsRect[];
  /** Safe lower Y limit inside stage space so grouped white hits never dip behind the bottom HUD dock. */
  playfieldBottomY?: number;
  /** Safe upper Y limit inside stage space so stacked numbers remain legible beneath top bar. */
  playfieldTopY?: number;
  /** Decoration crowd budget — drops crit starbursts first while keeping numbers & badges visible. */
  decorationCrowdLimit?: number;
  /** Reserve space for a cluster of overlapping summon portraits. */
  companionCount?: number;
}

const STATUS_STYLE_PREFIX: Partial<Record<StatusType, { tier: DamageDisplayTier; tag: string }>> = {
  bleeding: { tier: 'status_bleeding', tag: '出血' },
  poison: { tier: 'status_poison', tag: '中毒' },
  burn: { tier: 'status_burn', tag: '灼烧' },
  electrocution: { tier: 'status_electrocution', tag: '感电' },
};

const BONUS_ROW_STEP_Y = 20;
const EDGE_PAD_X = 12;
const COLLISION_PAD = 4;
const BADGE_FONT_SIZE = 13;
const BADGE_OFFSET_Y = 21;

const BASE_SCALES: Record<DamageDisplayTier, number> = {
  crit: 1.0,
  counter: 0.94,
  back: 0.92,
  yellow: 0.86,
  white: 0.68,
  heal: 0.84,
  poise_break: 0.9,
  status: 0.8,
  status_bleeding: 0.82,
  status_poison: 0.82,
  status_burn: 0.82,
  status_electrocution: 0.84,
};

const TIER_FONT_PX: Record<DamageDisplayTier, number> = {
  crit: 30,
  counter: 26,
  back: 24,
  yellow: 22,
  white: 16,
  heal: 19,
  poise_break: 21,
  status: 16,
  status_bleeding: 17,
  status_poison: 17,
  status_burn: 17,
  status_electrocution: 18,
};

function resolveBadgeText(num: FloatingDamageNumber): string {
  if (num.value <= 0) return '';
  if (num.kind === 'heal' || num.kind === 'poise_break' || num.kind === 'status' || num.kind === 'white') {
    return '';
  }
  if (num.isCounter && num.isBack) return '破招·背击';
  if (num.isCounter) return '破招';
  if (num.isBack) return '背击';
  return '';
}

export function resolveDamageDisplayTier(num: FloatingDamageNumber): {
  tier: DamageDisplayTier;
  text: string;
  badgeText: string;
  baseScale: number;
} {
  // Four elemental/DoT status channels only tint when explicitly marked as statusType
  if (num.source === 'status' && num.statusType && STATUS_STYLE_PREFIX[num.statusType]) {
    const st = STATUS_STYLE_PREFIX[num.statusType]!;
    const suffix = num.label && !num.label.includes(st.tag) ? ` ${num.label}` : '';
    const text = num.value > 0 ? `${st.tag} ${num.value.toLocaleString()}${suffix}` : (num.label ?? st.tag);
    return { tier: st.tier, text, badgeText: '', baseScale: BASE_SCALES[st.tier] };
  }

  let tier: DamageDisplayTier;
  if (num.kind === 'heal') {
    tier = 'heal';
  } else if (num.kind === 'poise_break') {
    tier = 'poise_break';
  } else if (num.kind === 'status') {
    tier = 'status';
  } else if (num.kind === 'white') {
    tier = 'white';
  } else if (num.kind === 'crit') {
    tier = 'crit';
  } else if (num.isCounter) {
    tier = 'counter';
  } else if (num.isBack) {
    tier = 'back';
  } else {
    tier = 'yellow';
  }

  const badgeText = resolveBadgeText(num);
  const text =
    num.value > 0
      ? `${num.value.toLocaleString()}${num.label ? ` ${num.label}` : ''}`
      : (num.label ?? '');

  return { tier, text, badgeText, baseScale: BASE_SCALES[tier] };
}

/** Conservative rendered width & height estimate in stage pixels (accounting for Impact/CJK + stroke). */
export function estimateRenderedTextSize(
  text: string,
  fontPx: number,
  scale: number
): { width: number; height: number } {
  if (!text) return { width: 0, height: 0 };
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x2e80) {
      units += 1.08; // CJK ideographs
    } else if (code === 0x20 || code === 0x2c || code === 0x2e || code === 0x21 || code === 0xb7) {
      units += 0.4; // space, comma, dot, exclamation, middle dot
    } else {
      units += 0.68; // digits & ASCII letters in bold Impact/Arial Black
    }
  }
  const width = Math.ceil((units * fontPx + 12) * scale);
  const height = Math.ceil((fontPx * 1.18 + 6) * scale);
  return { width, height };
}

/**
 * Main-hit pop curve over ~100ms (6 logic ticks at 60Hz):
 * 0.80 -> 1.15 (peak at tick 2) -> 1.00 (settled at tick 6).
 */
export function mainPopMultiplier(ageTicks: number, simplifiedEffects: boolean): number {
  if (simplifiedEffects) return 1;
  if (ageTicks < 0) return 0.8;
  if (ageTicks <= 2) {
    return 0.8 + (ageTicks / 2) * 0.35;
  }
  if (ageTicks <= 6) {
    return 1.15 - ((ageTicks - 2) / 4) * 0.15;
  }
  return 1;
}

function overlapArea(a: DamageBoundsRect, b: DamageBoundsRect, pad = COLLISION_PAD): number {
  const ox = Math.min(a.right + pad, b.right + pad) - Math.max(a.left - pad, b.left - pad);
  if (ox <= 0) return 0;
  const oy = Math.min(a.bottom + pad, b.bottom + pad) - Math.max(a.top - pad, b.top - pad);
  if (oy <= 0) return 0;
  return ox * oy;
}

function totalOverlap(candidate: DamageBoundsRect, placed: readonly DamageBoundsRect[]): number {
  let sum = 0;
  for (const r of placed) {
    sum += overlapArea(candidate, r);
  }
  return sum;
}

function clampPositionToBounds(
  x: number,
  y: number,
  halfW: number,
  topExt: number,
  bottomExt: number,
  playfieldTopY: number,
  playfieldBottomY: number
): { x: number; y: number } {
  const minX = Math.min(WORLD_WIDTH * 0.5, halfW + EDGE_PAD_X);
  const maxX = Math.max(WORLD_WIDTH * 0.5, WORLD_WIDTH - halfW - EDGE_PAD_X);
  const minY = playfieldTopY + topExt;
  const maxY = Math.max(minY, playfieldBottomY - bottomExt);
  return {
    x: Math.max(minX, Math.min(maxX, x)),
    y: Math.max(minY, Math.min(maxY, y)),
  };
}

/**
 * Find the closest non-overlapping stage position inside the four-edge safe bounds
 * against ALL previously placed groups and independent floating entries.
 */
function findNonOverlappingAnchor(
  desiredX: number,
  desiredY: number,
  halfW: number,
  topExt: number,
  bottomExt: number,
  playfieldTopY: number,
  playfieldBottomY: number,
  placed: readonly DamageBoundsRect[],
  crowded = false,
): { x: number; y: number; rect: DamageBoundsRect } {
  const makeRect = (cx: number, cy: number): DamageBoundsRect => ({
    left: cx - halfW,
    right: cx + halfW,
    top: cy - topExt,
    bottom: cy + bottomExt,
  });

  const base = clampPositionToBounds(
    desiredX,
    desiredY,
    halfW,
    topExt,
    bottomExt,
    playfieldTopY,
    playfieldBottomY
  );
  const baseRect = makeRect(base.x, base.y);
  const baseOverlap = totalOverlap(baseRect, placed);
  if (baseOverlap === 0) {
    return { x: base.x, y: base.y, rect: baseRect };
  }

  const stepX = Math.max(68, Math.ceil(halfW * 2 + 12));
  const stepY = Math.max(32, Math.ceil((topExt + bottomExt) * 0.62));

  // Deterministic ring of nearby offsets prioritizing clean side separation and slight upward lift
  const offsets: Array<[number, number]> = [
    [stepX, 0],
    [-stepX, 0],
    [0, -(topExt + bottomExt + 10)],
    [stepX, -stepY],
    [-stepX, -stepY],
    [0, topExt + bottomExt + 10],
    [stepX * 2, 0],
    [-stepX * 2, 0],
    [stepX, stepY],
    [-stepX, stepY],
    [stepX * 1.5, -(topExt + bottomExt + 10)],
    [-stepX * 1.5, -(topExt + bottomExt + 10)],
    [0, -(topExt + bottomExt + 10) * 2],
    [stepX * 2, -stepY],
    [-stepX * 2, -stepY],
    [stepX * 3, 0],
    [-stepX * 3, 0],
  ];

  let bestX = base.x;
  let bestY = base.y;
  let bestRect = baseRect;
  let bestOverlap = baseOverlap;

  for (const [dx, dy] of offsets) {
    const pt = clampPositionToBounds(
      desiredX + dx,
      desiredY + dy,
      halfW,
      topExt,
      bottomExt,
      playfieldTopY,
      playfieldBottomY
    );
    const r = makeRect(pt.x, pt.y);
    const ov = totalOverlap(r, placed);
    if (ov === 0) {
      return { x: pt.x, y: pt.y, rect: r };
    }
    if (ov < bestOverlap) {
      bestOverlap = ov;
      bestX = pt.x;
      bestY = pt.y;
      bestRect = r;
    }
  }

  // Multiple contracts can all hit one target on the same tick. Search
  // extra lanes only after the usual near-contact candidates are exhausted.
  // Keep main, bonus and status entries separate, even with equal values.
  if (crowded) {
    const row = topExt + bottomExt + 12;
    for (let radius=2;radius<=7;radius++) {
      for (let column=0;column<=radius;column++) {
        const lift = radius-column;
        for (const side of column===0 ? [0] : [1,-1]) {
          for (const sign of lift===0 ? [0] : [-1,1]) {
            const x=desiredX+column*stepX*side, y=desiredY+row*lift*sign;
            if (x-halfW<EDGE_PAD_X || x+halfW>WORLD_WIDTH-EDGE_PAD_X ||
                y-topExt<playfieldTopY || y+bottomExt>playfieldBottomY) continue;
            const rect=makeRect(x,y);
            if (!placed.some(other=>overlapArea(rect,other)>0)) return {x,y,rect};
          }
        }
      }
    }
  }
  return { x: bestX, y: bestY, rect: bestRect };
}

/**
 * Shared read-only floating damage layout solver for DungeonGameViewport and Dojo VfxAndDebugLayer.
 * Never mutates the input `numbers` array, never consumes game RNG, separates badges from digits,
 * resolves collisions across ALL visible groups/targets, and clamps all four edges strictly in-stage.
 */
export function layoutFloatingDamageNumbers(
  numbers: readonly FloatingDamageNumber[],
  displayTick: number,
  options?: DamagePresentationOptions
): Map<number, ComputedDamageLayout> {
  const simplified = Boolean(options?.simplifiedEffects);
  const playfieldBottomY = options?.playfieldBottomY ?? WORLD_HEIGHT - 24;
  const playfieldTopY = options?.playfieldTopY ?? 96;
  const crowdLimit = options?.decorationCrowdLimit ?? 22;
  const allowDecorations = !simplified && numbers.length <= crowdLimit;
  const crowded = (options?.companionCount ?? 0) >= 3 && numbers.length > 12;

  const out = new Map<number, ComputedDamageLayout>();
  if (numbers.length === 0) return out;

  // Group main + bonus hits sharing an explicit groupId; materials, statuses, heals, and ungrouped hits stay independent.
  const groups = new Map<string, FloatingDamageNumber[]>();
  const independents: FloatingDamageNumber[] = [];

  for (const num of numbers) {
    if ((num.source === 'main' || num.source === 'bonus') && num.groupId !== undefined) {
      const key = `${num.targetUid ?? 0}:${num.groupId}`;
      let list = groups.get(key);
      if (!list) {
        list = [];
        groups.set(key, list);
      }
      list.push(num);
    } else {
      independents.push(num);
    }
  }

  // Deterministic ordering across all groups so layout never flickers between frames
  const orderedGroups = [...groups.values()].map((list) => {
    list.sort((a, b) => (a.partIndex ?? 0) - (b.partIndex ?? 0) || a.id - b.id);
    return list;
  });
  orderedGroups.sort((a, b) => {
    const ma = a.find((n) => n.source === 'main') ?? a[0];
    const mb = b.find((n) => n.source === 'main') ?? b[0];
    return ma.createdTick - mb.createdTick || (ma.targetUid ?? 0) - (mb.targetUid ?? 0) || ma.id - mb.id;
  });

  // Global collision occupancy across ALL visible groups and independent entries
  const placedRects: DamageBoundsRect[] = [...(options?.reserved ?? [])];
  const viewportLeft = options?.viewportLeft ?? 0;

  for (const list of orderedGroups) {
    const main = list.find((n) => n.source === 'main') ?? list[0];
    const age = Math.max(0, displayTick - main.createdTick);

    // Precompute display info & conservative dimensions for every row + badge in this group
    const entries = list.map((num, idx) => {
      const info = resolveDamageDisplayTier(num);
      const itemAge = Math.max(0, displayTick - num.createdTick);
      const isMain = num.source === 'main' || idx === 0;
      const pop = isMain ? mainPopMultiplier(itemAge, simplified) : 1;
      const scale = info.baseScale * pop * (crowded ? .86 : 1);
      const size = estimateRenderedTextSize(info.text, TIER_FONT_PX[info.tier], scale);
      const badgeSize =
        isMain && info.badgeText
          ? estimateRenderedTextSize(info.badgeText, BADGE_FONT_SIZE, 1)
          : { width: 0, height: 0 };
      return { num, idx, info, itemAge, isMain, scale, size, badgeSize };
    });

    const mainEntry = entries[0];
    let groupHalfW = 24;
    for (const e of entries) {
      groupHalfW = Math.max(groupHalfW, e.size.width * 0.5, e.badgeSize.width * 0.5);
    }
    const mainHalfH = mainEntry.size.height * 0.5;
    const hasBadge = mainEntry.info.badgeText.length > 0;
    const topExtent = hasBadge
      ? Math.max(mainHalfH, BADGE_OFFSET_Y + mainEntry.badgeSize.height * 0.5)
      : mainHalfH;
    const lastEntry = entries[entries.length - 1];
    const bonusSpan = (entries.length - 1) * BONUS_ROW_STEP_Y;
    const bottomExtent = Math.max(mainHalfH, bonusSpan + lastEntry.size.height * 0.5);

    const desiredX = main.x - viewportLeft;
    const desiredY = main.y - Math.max(main.z + 34, 116) - age * 0.85;

    const placed = findNonOverlappingAnchor(
      desiredX,
      desiredY,
      groupHalfW,
      topExtent,
      bottomExtent,
      playfieldTopY,
      playfieldBottomY,
      placedRects,
      crowded
    );
    placedRects.push(placed.rect);

    const anchorX = placed.x;
    const mainY = placed.y;

    for (const e of entries) {
      const alpha = e.itemAge > 38 ? Math.max(0, 1 - (e.itemAge - 38) / 17) : 1;
      const y = mainY + e.idx * BONUS_ROW_STEP_Y;
      const badgeText = e.isMain ? e.info.badgeText : '';
      const badgeX = anchorX;
      const badgeY = badgeText ? y - BADGE_OFFSET_Y : y;
      const halfW = Math.max(e.size.width * 0.5, e.badgeSize.width * 0.5);
      const halfH = e.size.height * 0.5;
      const itemBounds: DamageBoundsRect = {
        left: anchorX - halfW,
        right: anchorX + halfW,
        top: badgeText ? Math.min(y - halfH, badgeY - e.badgeSize.height * 0.5) : y - halfH,
        bottom: y + halfH,
      };
      const starburst: DamageStarburstSpec | null =
        allowDecorations && e.isMain && e.num.kind === 'crit' && e.itemAge < 12
          ? {
              x: anchorX,
              y,
              radius: 18 + Math.min(12, e.itemAge * 1.4),
              alpha: Math.max(0, (1 - e.itemAge / 12) * 0.72),
              color: e.num.isCounter ? 0xffe854 : 0xff7733,
            }
          : null;

      out.set(e.num.id, {
        id: e.num.id,
        groupId: main.groupId ?? main.id,
        targetUid: e.num.targetUid ?? null,
        partIndex: e.num.partIndex ?? e.idx,
        tier: e.info.tier,
        text: e.info.text,
        badgeText,
        x: anchorX,
        y,
        badgeX,
        badgeY,
        bounds: itemBounds,
        scale: e.scale,
        alpha,
        starburst,
      });
    }
  }

  // Independent entries: status pulses, materials (gold/coals), heals, poise breaks, summons, and legacy ungrouped hits
  for (const num of independents) {
    const info = resolveDamageDisplayTier(num);
    const age = Math.max(0, displayTick - num.createdTick);
    const lane = num.id % 3;
    const isMaterial = num.label === '金币' || num.label === '炉岩炭';
    const isStatus = num.source === 'status';
    const lift = isMaterial ? 44 : isStatus ? 24 : 0;
    const xOffset = isStatus ? (lane - 1) * 26 + 34 : (lane - 1) * 18;

    const pop = num.kind === 'crit' && !simplified ? mainPopMultiplier(age, false) : 1;
    const scale = info.baseScale * pop * (crowded && isStatus ? .88 : 1);
    const size = estimateRenderedTextSize(info.text, TIER_FONT_PX[info.tier], scale);
    const badgeSize = info.badgeText
      ? estimateRenderedTextSize(info.badgeText, BADGE_FONT_SIZE, 1)
      : { width: 0, height: 0 };
    const halfW = Math.max(18, size.width * 0.5, badgeSize.width * 0.5);
    const halfH = Math.max(10, size.height * 0.5);
    const topExt = info.badgeText ? Math.max(halfH, BADGE_OFFSET_Y + badgeSize.height * 0.5) : halfH;

    const desiredX = num.x - viewportLeft + xOffset;
    const desiredY = num.y - Math.max(num.z + 33, 118) - lane * 11 - lift - age * 0.85;

    const placed = findNonOverlappingAnchor(
      desiredX,
      desiredY,
      halfW,
      topExt,
      halfH,
      playfieldTopY,
      playfieldBottomY,
      placedRects,
      crowded
    );
    placedRects.push(placed.rect);

    const alpha = age > 38 ? Math.max(0, 1 - (age - 38) / 17) : 1;
    const badgeY = info.badgeText ? placed.y - BADGE_OFFSET_Y : placed.y;

    out.set(num.id, {
      id: num.id,
      groupId: null,
      targetUid: num.targetUid ?? null,
      partIndex: 0,
      tier: info.tier,
      text: info.text,
      badgeText: info.badgeText,
      x: placed.x,
      y: placed.y,
      badgeX: placed.x,
      badgeY,
      bounds: placed.rect,
      scale,
      alpha,
      starburst: null,
    });
  }

  return out;
}
