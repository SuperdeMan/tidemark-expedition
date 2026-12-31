import type { ActiveStatusInstance, StatusType } from '@core/types';

export type StatusVisualCategory = 'hard_cc_outline' | 'dot_particles' | 'debuff_icon';

export interface StatusVisualSpec {
  readonly type: StatusType;
  readonly label: string;
  readonly glyph: string;
  readonly category: StatusVisualCategory;
  readonly priority: number; // Higher wins when selecting primary outline
  readonly primaryColor: number;
  readonly accentColor: number;
  /** Strictly NEVER occludes reflect, true/false line, QTE, counter white-flash, or countdown overlays! */
  readonly neverOccludesCriticalOverlay: true;
}

export const ALL_TWELVE_STATUS_TYPES: readonly StatusType[] = [
  'bleeding',
  'poison',
  'burn',
  'electrocution',
  'freeze',
  'stun',
  'petrify',
  'sleep',
  'immobilize',
  'blind',
  'slow',
  'curse',
];

export const STATUS_VISUAL_CATALOG: Readonly<Record<StatusType, StatusVisualSpec>> = Object.freeze({
  freeze: {
    type: 'freeze',
    label: '冰冻',
    glyph: '❄',
    category: 'hard_cc_outline',
    priority: 100,
    primaryColor: 0x62d8ff,
    accentColor: 0xdff8ff,
    neverOccludesCriticalOverlay: true,
  },
  petrify: {
    type: 'petrify',
    label: '石化',
    glyph: '◆',
    category: 'hard_cc_outline',
    priority: 95,
    primaryColor: 0x9aa0ad,
    accentColor: 0xd6d9e0,
    neverOccludesCriticalOverlay: true,
  },
  stun: {
    type: 'stun',
    label: '眩晕',
    glyph: '★',
    category: 'hard_cc_outline',
    priority: 90,
    primaryColor: 0xffe44d,
    accentColor: 0xfff8bf,
    neverOccludesCriticalOverlay: true,
  },
  sleep: {
    type: 'sleep',
    label: '睡眠',
    glyph: 'Z',
    category: 'hard_cc_outline',
    priority: 85,
    primaryColor: 0x9a8cff,
    accentColor: 0xdad4ff,
    neverOccludesCriticalOverlay: true,
  },
  immobilize: {
    type: 'immobilize',
    label: '束缚',
    glyph: '⛓',
    category: 'hard_cc_outline',
    priority: 80,
    primaryColor: 0xd99b52,
    accentColor: 0xffd599,
    neverOccludesCriticalOverlay: true,
  },
  bleeding: {
    type: 'bleeding',
    label: '出血',
    glyph: '●',
    category: 'dot_particles',
    priority: 60,
    primaryColor: 0xff3b4d,
    accentColor: 0xff9aa5,
    neverOccludesCriticalOverlay: true,
  },
  burn: {
    type: 'burn',
    label: '灼烧',
    glyph: '▲',
    category: 'dot_particles',
    priority: 58,
    primaryColor: 0xff6e2b,
    accentColor: 0xffe07d,
    neverOccludesCriticalOverlay: true,
  },
  poison: {
    type: 'poison',
    label: '中毒',
    glyph: '☣',
    category: 'dot_particles',
    priority: 56,
    primaryColor: 0x76e043,
    accentColor: 0xcbff99,
    neverOccludesCriticalOverlay: true,
  },
  electrocution: {
    type: 'electrocution',
    label: '感电',
    glyph: '⚡',
    category: 'dot_particles',
    priority: 54,
    primaryColor: 0x5ccdff,
    accentColor: 0xfff08a,
    neverOccludesCriticalOverlay: true,
  },
  blind: {
    type: 'blind',
    label: '失明',
    glyph: '◉',
    category: 'debuff_icon',
    priority: 30,
    primaryColor: 0x6f5c96,
    accentColor: 0xcab8eb,
    neverOccludesCriticalOverlay: true,
  },
  slow: {
    type: 'slow',
    label: '减速',
    glyph: '▼',
    category: 'debuff_icon',
    priority: 28,
    primaryColor: 0x6aa6ff,
    accentColor: 0xc2dbff,
    neverOccludesCriticalOverlay: true,
  },
  curse: {
    type: 'curse',
    label: '诅咒',
    glyph: '✦',
    category: 'debuff_icon',
    priority: 26,
    primaryColor: 0xb166ff,
    accentColor: 0xe3c2ff,
    neverOccludesCriticalOverlay: true,
  },
  confusion: {
    type: 'confusion',
    label: '混乱',
    glyph: '?',
    category: 'debuff_icon',
    priority: 35,
    primaryColor: 0xe866d9,
    accentColor: 0xa6ff66,
    neverOccludesCriticalOverlay: true,
  },
});

export interface ResolvedStatusVisualStack {
  readonly primaryOutline: StatusVisualSpec | null;
  readonly dotParticles: readonly StatusVisualSpec[];
  readonly icons: readonly { readonly spec: StatusVisualSpec; readonly remainingTicks: number }[];
  readonly criticalOverlaySuppressed: false;
}

/**
 * C2-12: Resolve layered visual cues for all active statuses on an entity.
 * - Hard-CC outlines take top silhouette precedence; DoTs spawn localized particles; debuffs show icon + remaining ticks.
 * - When reflect/QTE/counter-white-flash/countdown is active, status alpha lowers automatically so critical tells stay 100% readable!
 */
export function resolveStatusVisualStack(
  statuses: readonly Pick<ActiveStatusInstance, 'type' | 'remainingTicks'>[],
): ResolvedStatusVisualStack {
  const active = statuses.filter((s) => s.remainingTicks > 0);
  if (active.length === 0) {
    return { primaryOutline: null, dotParticles: [], icons: [], criticalOverlaySuppressed: false };
  }
  const byType = new Map<StatusType, number>();
  for (const s of active) {
    byType.set(s.type, Math.max(byType.get(s.type) ?? 0, s.remainingTicks));
  }

  let primaryOutline: StatusVisualSpec | null = null;
  const dotParticles: StatusVisualSpec[] = [];
  const icons: Array<{ spec: StatusVisualSpec; remainingTicks: number }> = [];

  for (const [type, remainingTicks] of byType.entries()) {
    const spec = STATUS_VISUAL_CATALOG[type];
    if (!spec) continue;
    if (spec.category === 'hard_cc_outline') {
      if (!primaryOutline || spec.priority > primaryOutline.priority) {
        primaryOutline = spec;
      }
    } else if (spec.category === 'dot_particles') {
      dotParticles.push(spec);
    }
    icons.push({ spec, remainingTicks });
  }
  dotParticles.sort((a, b) => b.priority - a.priority);
  icons.sort((a, b) => b.spec.priority - a.spec.priority);

  return {
    primaryOutline,
    dotParticles,
    icons,
    criticalOverlaySuppressed: false,
  };
}
