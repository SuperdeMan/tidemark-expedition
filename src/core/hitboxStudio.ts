import type { SaveStorageAdapter } from './persistence';
import { SkillDefinitionSchema } from './schema';
import type { SimulationConfigData } from './simulation';
import { CURRENT_WEAPON_RULES, type ClassId, type SkillDefinition, type SkillHitEvent, type WeaponRules } from './types';

export const STUDIO_STORAGE_KEY = 'hitbox_studio_overrides';
const editedTimelines = new WeakSet<SkillDefinition['timeline']>();
export const isStudioTimeline = (skill:SkillDefinition) => editedTimelines.has(skill.timeline);

export interface StudioOverrideMap {
  /** Keyed by `${classId}:${skillId}` -> full validated SkillDefinition override */
  overrides: Record<string, SkillDefinition>;
}

export interface StudioValidationResult {
  valid: boolean;
  errors: string[];
  normalized?: SkillDefinition;
}

/** Deep-clone a SkillDefinition safely for zero-side-effect visual editing. */
export function cloneSkillDefinition(skill: SkillDefinition): SkillDefinition {
  return JSON.parse(JSON.stringify(skill)) as SkillDefinition;
}

export function isExplicitAerialSkill(skill: Pick<SkillDefinition, 'id' | 'isAerial'>): boolean {
  return Boolean(
    skill.isAerial ||
      skill.id.startsWith('air_basic_') ||
      skill.id.startsWith('air_z_') ||
      skill.id.startsWith('backstep_attack_')
  );
}

/**
 * Validate a drafted skill from the Visual Hitbox & Timeline Studio against both Zod schema
 * AND structural 3D spatial / frame invariants (xMin <= xMax, activeTicks within totalTicks, etc.).
 * V34 (WS-B P2): Only explicit aerial skills relax zMin down to -160; ground skills & rules < 34 keep zMin >= 0.
 */
export function validateStudioSkillDraft(
  draft: SkillDefinition,
  weaponRules: WeaponRules = CURRENT_WEAPON_RULES
): StudioValidationResult {
  const errors: string[] = [];
  const parsed = SkillDefinitionSchema.safeParse(draft);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join('.') || 'root'}: ${issue.message}`);
    }
    return { valid: false, errors };
  }

  const s = parsed.data as SkillDefinition;
  const allowNegativeZ = weaponRules >= 34 && isExplicitAerialSkill(draft);
  const minAllowedZ = allowNegativeZ ? -160 : 0;
  const total = s.timeline.totalTicks;
  if (total < 6 || total > 240) {
    errors.push(`总帧数 totalTicks 需在 6..240 刻之间 (当前 ${total})`);
  }

  const checkRange = (label: string, pair: [number, number] | null) => {
    if (!pair) return;
    if (pair[0] > pair[1]) errors.push(`${label} 起始帧(${pair[0]})不可大于结束帧(${pair[1]})`);
    if (pair[1] > total) errors.push(`${label} 结束帧(${pair[1]})不可超出总帧数(${total})`);
  };

  checkRange('霸体窗口 superArmorTicks', s.timeline.superArmorTicks);
  checkRange('无敌窗口 invulnTicks', s.timeline.invulnTicks);
  checkRange('取消入窗 cancelFromBasicWindowTicks', s.cancelFromBasicWindowTicks);
  checkRange('取消出窗 allowsBasicCancelOutTicks', s.allowsBasicCancelOutTicks);

  s.timeline.hits.forEach((h, idx) => {
    const tag = `判定段 #${idx + 1}`;
    if (h.activeTicks[0] > h.activeTicks[1]) {
      errors.push(`${tag}: activeTicks 起始帧不可大于结束帧`);
    }
    if (h.activeTicks[1] > total) {
      errors.push(`${tag}: activeTicks 结束帧(${h.activeTicks[1]})超出总帧数(${total})`);
    }
    if (h.hitbox.x[0] >= h.hitbox.x[1]) errors.push(`${tag}: Hitbox X 区间须满足 xMin < xMax`);
    if (h.hitbox.y[0] >= h.hitbox.y[1]) errors.push(`${tag}: Hitbox Y 区间须满足 yMin < yMax`);
    if (h.hitbox.z[0] >= h.hitbox.z[1]) errors.push(`${tag}: Hitbox Z 区间须满足 zMin < zMax`);
    if (h.hitbox.z[0] < minAllowedZ) {
      errors.push(
        allowNegativeZ
          ? `${tag}: 空中技 Hitbox zMin 不可小于 -160`
          : `${tag}: Hitbox zMin 不可小于地面 Z=0`
      );
    }
  });

  if (errors.length > 0) return { valid: false, errors };
  if (draft.isAerial) s.isAerial = true;
  return { valid: true, errors: [], normalized: s };
}

/** Create a clean new hit event segment for the Hitbox Studio "+ 新增判定段" button. */
export function createDefaultStudioHitEvent(
  totalTicks: number,
  reference?: SkillHitEvent
): SkillHitEvent {
  const start = Math.max(1, Math.min(totalTicks - 4, reference ? reference.activeTicks[1] + 2 : 10));
  const end = Math.min(totalTicks, start + 6);
  return {
    activeTicks: [start, end],
    hitbox: reference
      ? {
          x: [...reference.hitbox.x] as [number, number],
          y: [...reference.hitbox.y] as [number, number],
          z: [...reference.hitbox.z] as [number, number],
        }
      : { x: [0, 220], y: [-60, 60], z: [0, 130] },
    damageMode: reference?.damageMode ?? 'physical_percent',
    percentValue: reference?.percentValue ?? 850,
    fixedValue: reference?.fixedValue ?? 0,
    basePoiseDamage: reference?.basePoiseDamage ?? 16,
    hitstopMult: reference?.hitstopMult ?? 1.0,
    hitstunTicks: reference?.hitstunTicks ?? 24,
    launch: reference ? { ...reference.launch } : { x: 90, y: 0, z: 0 },
    statusInflict: null,
    vfxType: reference?.vfxType ?? 'slash_arc',
  };
}

/** Hot-apply a validated SkillDefinition directly into live SimulationConfigData (immediate Dojo effect!). */
export function applyStudioSkillOverride(
  data: SimulationConfigData,
  classId: ClassId,
  draft: SkillDefinition,
  canonicalBackup?: Map<string, SkillDefinition>
): StudioValidationResult {
  const res = validateStudioSkillDraft(draft);
  if (!res.valid || !res.normalized) return res;

  const pack = data.classPacks[classId];
  if (!pack) return { valid: false, errors: [`未找到职业包: ${classId}`] };
  const idx = pack.skills.findIndex((s) => s.id === res.normalized!.id);
  if (idx === -1) return { valid: false, errors: [`未找到目标技能 ID: ${res.normalized.id}`] };

  const key = `${classId}:${res.normalized.id}`;
  const source = canonicalBackup?.get(key) ?? pack.skills[idx];
  if (!res.normalized.referenceUse && res.normalized.canonicalRefId === source.canonicalRefId && source.referenceUse) {
    res.normalized.referenceUse = source.referenceUse;
  }
  if (canonicalBackup && !canonicalBackup.has(key)) {
    canonicalBackup.set(key, cloneSkillDefinition(pack.skills[idx]));
  }
  pack.skills[idx] = cloneSkillDefinition(res.normalized);
  editedTimelines.add(pack.skills[idx].timeline);
  return res;
}

/** Restore a skill back to its pristine canonical backup inside SimulationConfigData. */
export function resetStudioSkillToCanonical(
  data: SimulationConfigData,
  classId: ClassId,
  skillId: string,
  canonicalBackup: Map<string, SkillDefinition>
): SkillDefinition | null {
  const key = `${classId}:${skillId}`;
  const orig = canonicalBackup.get(key);
  const pack = data.classPacks[classId];
  if (!orig || !pack) return null;
  const idx = pack.skills.findIndex((s) => s.id === skillId);
  if (idx === -1) return null;
  const restored = cloneSkillDefinition(orig);
  pack.skills[idx] = restored;
  return restored;
}

/** Serialize a skill definition to pretty JSON for sharing/modding. */
export function exportStudioSkillJson(skill: SkillDefinition): string {
  return JSON.stringify(skill, null, 2);
}

/** Parse and validate an imported JSON skill string. */
export function importStudioSkillJson(jsonText: string): StudioValidationResult {
  try {
    const raw = JSON.parse(jsonText) as SkillDefinition;
    return validateStudioSkillDraft(raw);
  } catch (err) {
    return { valid: false, errors: [`JSON 解析失败: ${(err as Error).message}`] };
  }
}

/** Persist custom studio overrides via injected SaveStorageAdapter (zero DOM inside core!). */
export function persistStudioOverrides(
  overrides: Record<string, SkillDefinition>,
  storage?: SaveStorageAdapter | null
): boolean {
  if (!storage) return false;
  try {
    const payload: StudioOverrideMap = { overrides };
    storage.writeTextAtomic(STUDIO_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadPersistedStudioOverrides(
  storage?: SaveStorageAdapter | null
): Record<string, SkillDefinition> {
  if (!storage) return {};
  try {
    const raw = storage.readText(STUDIO_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StudioOverrideMap;
    return parsed && typeof parsed.overrides === 'object' ? parsed.overrides : {};
  } catch {
    return {};
  }
}
