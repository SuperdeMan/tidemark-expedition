import { skillName } from "./displayNames";
import type { ClassId, CommandToken, SkillDefinition } from './types';
import { FIXED_SHORTCUT_SCAN_ORDER, formatKeyCodeLabel } from './input';
import type { AccountKeybindings } from './persistence';
import type { HotbarLayoutV36 } from './progression';
import type { SkillDefinitionV36, WeaponRulesV36 } from './skillRoster';

export type CommandBindings = Record<string,CommandToken[]>;

// The final button is intentional. Moving + X should still be a normal attack.
export const voyageCommands: Record<string,CommandToken[]> = {
  A:['Forward','Z'], S:['Down','Z'], D:['Forward','Forward','Z'], F:['Down','Forward','Z'],
  G:['Up','Up','Space'], H:['Down','Forward','Forward','Z'], Q:['Up','Forward','Z'],
  W:['Down','Down','Space'], E:['Down','Down','Forward','Z'],
  R:['Up','Up','Down','Down','Z'], T:['Down','Down','Up','Up','Z'], Y:['Up','Down','Forward','Forward','Z'],
};

/** V36 (WS-1 P1-1): Zero-conflict default command table for active universal skills across all 71 jobs + 93 new skills. */
export const V36_UNIVERSAL_DEFAULT_COMMANDS: Readonly<Record<string, readonly CommandToken[]>> = Object.freeze({
  univ_leap: ['Down', 'Up', 'Space'],
  univ_indomitable_spirit: ['Forward', 'Down', 'Space'],
  univ_ancient_memory: ['Back', 'Down', 'Space'],
});

/** Deterministic fallback command sequences assigned to newly introduced / conflicting V36 skills while preserving player custom bindings. */
export const V36_FALLBACK_COMMANDS: readonly (readonly CommandToken[])[] = Object.freeze([
  ['Back', 'Up', 'Space'],
  ['Up', 'Down', 'Space'],
  ['Down', 'Back', 'Forward', 'Space'],
  ['Up', 'Back', 'Forward', 'Space'],
  ['Back', 'Down', 'Forward', 'Space'],
  ['Forward', 'Down', 'Back', 'Space'],
  ['Down', 'Up', 'Back', 'Space'],
  ['Up', 'Down', 'Back', 'Space'],
  ['Back', 'Up', 'Forward', 'Space'],
  ['Forward', 'Up', 'Back', 'Space'],
]);

const SHORTCUT_KEY_SET: ReadonlySet<string> = new Set(FIXED_SHORTCUT_SCAN_ORDER);

/** Bidirectional normalization for universal_leap <-> univ_leap manual lock alias compatibility. */
export function normalizeLockedManualSkillId(id: string): string {
  return id === 'universal_leap' ? 'univ_leap' : id;
}

export function isManualSkillLockedV36(lockedSet: ReadonlySet<string> | undefined, skillId: string): boolean {
  if (!lockedSet || lockedSet.size === 0) return false;
  const norm = normalizeLockedManualSkillId(skillId);
  if (lockedSet.has(skillId) || lockedSet.has(norm)) return true;
  if (norm === 'univ_leap' && lockedSet.has('universal_leap')) return true;
  return false;
}

export function commandBindingKeyV36(job: ClassId | 'slayer_novice', skillId: string): string {
  return `${job}#${skillId}`;
}

export function legacyCommandBindingKey(job: ClassId | 'slayer_novice', slotKey: string): string {
  return `${job}:${slotKey}`;
}

export function describeCommand(tokens:readonly CommandToken[],kb?:AccountKeybindings) {
  const keys = {Up:'↑',Down:'↓',Forward:'→',Back:'←',Z:'Z',X:'X',C:'C',Space:'空格'};
  if (kb) {
    keys.X = formatKeyCodeLabel(kb.attack);
    keys.Z = formatKeyCodeLabel(kb.skillZ);
    keys.C = formatKeyCodeLabel(kb.jump);
    keys.Space = formatKeyCodeLabel(kb.space);
  }
  return tokens.map(t=>keys[t]).join('') || '无指令';
}

export function commandIssue(skills:SkillDefinition[],slot:string,cmd:CommandToken[]) {
  if (cmd.length<2 || cmd.length>5 || !['Z','Space','C','X'].includes(cmd.at(-1)!) ||
      !cmd.slice(0,-1).every(t=>['Forward','Back','Up','Down'].includes(t))) return '请输入 1–4 个方向和一个触发键';
  const same=skills.find(s=>s.slotKey!==slot && s.command.join('/')===cmd.join('/'));
  return same ? '已被「'+skillName(same)+'」使用' : '';
}

export function commandIssueBySkillId(
  skills: readonly SkillDefinitionV36[],
  targetSkillId: string,
  cmd: readonly CommandToken[],
): string {
  if (
    cmd.length < 2 ||
    cmd.length > 5 ||
    !['Z', 'Space', 'C', 'X'].includes(cmd.at(-1)!) ||
    !cmd.slice(0, -1).every((t) => ['Forward', 'Back', 'Up', 'Down'].includes(t))
  ) {
    return '请输入 1–4 个方向和一个触发键';
  }
  const sig = cmd.join('/');
  const same = skills.find(
    (s) => s.id !== targetSkillId && s.command.length >= 2 && s.command.join('/') === sig,
  );
  return same ? `已被「${skillName(same)}」使用` : '';
}

export function applyCommandBindings(skills:SkillDefinition[],job:ClassId | 'slayer_novice',bindings?:CommandBindings) {
  if (!bindings) return skills;
  return skills.map(skill=>{
    const cmd=bindings[job+':'+skill.slotKey];
    return cmd && Array.isArray(cmd) && !['X','Z'].includes(skill.slotKey)
      ? {...skill,command:cmd} : skill;
  });
}

export interface CommandBindingResolutionV36 {
  skills: SkillDefinitionV36[];
  reassigned: Array<{ skillId: string; name: string; command: CommandToken[] }>;
}

/**
 * V36 (WS-1 P1-1): Dual-key command binding resolution with conflict fallback preservation.
 * - Under rules <= 35: strictly reads legacy `${job}:${slotKey}` only.
 * - Under rules >= 36: reads `${job}#${skill.id}` first, falling back to `${job}:${slotKey}` for core14 skills.
 *   Never deletes legacy `${job}:${slotKey}` keys! Preserves player custom bindings and assigns deterministic
 *   conflict-free fallback commands to newly introduced / conflicting skills.
 */
export function resolveCommandBindingsWithFallbacksV36(
  skills: readonly SkillDefinitionV36[],
  job: ClassId | 'slayer_novice',
  bindings?: CommandBindings,
  rules: WeaponRulesV36 = 36,
  reserved: readonly SkillDefinitionV36[] = [],
): CommandBindingResolutionV36 {
  if (rules < 36) {
    return {
      skills: applyCommandBindings([...skills], job, bindings) as SkillDefinitionV36[],
      reassigned: [],
    };
  }

  const hasExplicit = new Set<string>();
  const resolved: SkillDefinitionV36[] = skills.map((skill) => {
    if (skill.slotKey === 'X' || skill.slotKey === 'Z') return skill;
    const byId = bindings?.[commandBindingKeyV36(job, skill.id)];
    const allowLegacy =
      (skill.skillOrigin ?? 'core14') === 'core14' && SHORTCUT_KEY_SET.has(skill.slotKey);
    const bySlot = allowLegacy ? bindings?.[legacyCommandBindingKey(job, skill.slotKey)] : undefined;
    const cmd = byId ?? bySlot;
    if (cmd && Array.isArray(cmd) && cmd.length >= 2) {
      hasExplicit.add(skill.id);
      return { ...skill, command: [...cmd] };
    }
    const univDefault = V36_UNIVERSAL_DEFAULT_COMMANDS[skill.id];
    if (univDefault) {
      return { ...skill, command: [...univDefault] };
    }
    return skill;
  });

  // Preserve player-customized bindings first; reassign conflicting default commands deterministically.
  const claimed = new Set(reserved.filter(s=>s.command.length>=2).map(s=>s.command.join('/')));
  for (const s of resolved) {
    if (hasExplicit.has(s.id) && s.command.length >= 2) {
      const signature=s.command.join('/');
      if (claimed.has(signature)) hasExplicit.delete(s.id);
      else claimed.add(signature);
    }
  }
  const reassigned: Array<{ skillId: string; name: string; command: CommandToken[] }> = [];
  const finalSkills = resolved.map((skill) => {
    if (skill.slotKey === 'X' || skill.slotKey === 'Z' || skill.command.length < 2) return skill;
    if (hasExplicit.has(skill.id)) return skill;
    const sig = skill.command.join('/');
    if (!claimed.has(sig)) {
      claimed.add(sig);
      return skill;
    }
    const fallback = V36_FALLBACK_COMMANDS.find((cand) => !claimed.has(cand.join('/')));
    if (!fallback) {
      claimed.add(sig);
      return skill;
    }
    const nextCmd = [...fallback] as CommandToken[];
    claimed.add(nextCmd.join('/'));
    reassigned.push({ skillId: skill.id, name: skill.name, command: nextCmd });
    return { ...skill, command: nextCmd };
  });

  return { skills: finalSkills, reassigned };
}

export function applyCommandBindingsV36(
  skills: readonly SkillDefinitionV36[],
  job: ClassId | 'slayer_novice',
  bindings?: CommandBindings,
  rules: WeaponRulesV36 = 36,
): SkillDefinitionV36[] {
  return resolveCommandBindingsWithFallbacksV36(skills, job, bindings, rules).skills;
}

// Old custom class commands have priority. A newly learned universal skill
// must not steal that input or advertise a binding that cannot be used.
export function resolveUniversalCommandsV36(
  classPool: readonly SkillDefinitionV36[],
  universal: readonly SkillDefinitionV36[],
  job: ClassId | 'slayer_novice',
  bindings?: CommandBindings,
  legacyPlayback = false,
): SkillDefinitionV36[] {
  return resolveCommandBindingsWithFallbacksV36(universal, job, bindings, 36,
    legacyPlayback ? [] : classPool).skills;
}

/** Account preferences may belong to another character or preset. A manual
 * lock can only take effect when a static key is reachable outside a chain. */
export function reachableShortcutIds(
  layout: Pick<HotbarLayoutV36, 'pageA' | 'pageB'>,
  chains: readonly {boundPage:number; boundSlotKey:string}[] = [],
): Set<string> {
  const ids = new Set<string>();
  for (const [page, slots] of [layout.pageA, layout.pageB].entries()) {
    for (const key of FIXED_SHORTCUT_SCAN_ORDER) {
      const id = slots[key];
      if (id && !chains.some(c => c.boundPage === page && c.boundSlotKey === key)) {
        ids.add(normalizeLockedManualSkillId(id));
      }
    }
  }
  return ids;
}

/** Is the skill bound to either page? */
export function isSkillAssignedToHotbar(
  skillId: string,
  layout: HotbarLayoutV36 | undefined | null,
): boolean {
  if (!layout) return true;
  const norm = normalizeLockedManualSkillId(skillId);
  for (const slotKey of FIXED_SHORTCUT_SCAN_ORDER) {
    const a = layout.pageA[slotKey];
    const b = layout.pageB[slotKey];
    if (a === skillId || (a && normalizeLockedManualSkillId(a) === norm)) return true;
    if (b === skillId || (b && normalizeLockedManualSkillId(b) === norm)) return true;
  }
  return false;
}

/** Remove any off-bar (manual_only) skill from manual lock list so a skill can never be deadlocked. */
export function sanitizeLockedManualSkillsForHotbar(
  lockedIds: readonly string[],
  layout: HotbarLayoutV36 | undefined | null,
): { kept: string[]; removed: string[] } {
  const kept: string[] = [];
  const removed: string[] = [];
  const seen = new Set<string>();
  for (const rawId of lockedIds) {
    const id = normalizeLockedManualSkillId(rawId.trim());
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (!layout || isSkillAssignedToHotbar(id, layout)) {
      kept.push(id);
    } else {
      removed.push(id);
    }
  }
  return { kept, removed };
}
