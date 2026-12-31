import type {ChronicleSetDef, CpTalismanDef, V27PresetChoice} from './progression';
import type {SkillDefinition} from './types';
import {FIXED_FPS} from './physics';

/** Secondary actions spend their own cooldown without starting a second player animation. */
export function secondaryCooldown(skill:SkillDefinition, set?:ChronicleSetDef) {
  return Math.round(skill.cooldownSec*FIXED_FPS*(1-(set?.cooldownReductionPct??0)/100));
}

export function chroniclePower(set: ChronicleSetDef | undefined, skill: {id:string;slotKey?:string}) {
  if (!set || skill.slotKey === 'X') return 0;
  return (set.signatureSkillId === skill.id ? set.signatureSkillAtkBonusPct ?? set.skillAtkBonusPct : set.skillAtkBonusPct) / 100;
}

export function chronicleStrength(set: ChronicleSetDef | undefined, skill: SkillDefinition, rules: number) {
  const base = skill.buffEffect?.strBonus ?? 0;
  return rules >= 33 && set?.id === 'ov9_dark_blood' && skill.id === 'bz_derange' ? Math.round(base * 1.3) : base;
}

/** Shorten only recovery, preserving the last active and invulnerability frames. */
export function chronicleRecovery(p: {skillRawTotalTicks:number; skillEffectiveTotalTicks:number}, skill: SkillDefinition) {
  const last=Math.max(skill.timeline.hits.at(-1)?.activeTicks[1]??0,skill.timeline.invulnTicks?.[1]??0);
  const cut=Math.min(8,Math.floor((p.skillRawTotalTicks-last-1)/2));
  if(cut>0){
    p.skillEffectiveTotalTicks=Math.ceil(p.skillEffectiveTotalTicks*(p.skillRawTotalTicks-cut)/p.skillRawTotalTicks);
    p.skillRawTotalTicks-=cut;
  }
}

export function matchingTalisman(equipped: readonly CpTalismanDef[], skill: SkillDefinition, choice?: V27PresetChoice,
  exclusiveBloodSword=true) {
  if (choice?.bloodInstantMode === 'blood_sword_h' && !choice.disabledTransforms?.includes('CP02')) {
    const blood = equipped.find(t=>t.id==='cp_blood_instant');
    if (blood && skill.id==='bz_blood_sword') return blood;
    // Q is shared by 暴走 and the expansion's 血气爆发. When the stone
    // moves to H it must leave the entire Q family, including off-bar casts.
    if (blood && (exclusiveBloodSword || skill.id==='bz_derange')) equipped=equipped.filter(t=>t!==blood);
  }
  return equipped.find(t=>t.targetSkillId===skill.id) ??
    equipped.find(t=>!t.targetSkillId && t.targetSlotKey===skill.slotKey);
}
