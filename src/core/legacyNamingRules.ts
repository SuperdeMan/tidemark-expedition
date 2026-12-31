import type {SkillDefinition} from './types';
import originalWords from '@data/name-replay-words.json';

// Exported once from the actual legacy/V36 catalogues, including variants,
// transformations and the one shaped attack. Element alone is not equivalent.
const igniters=new Set([
  'elm_true_awakening','alt_bluecoal','alt_emberstep','launcher_f','summoner_h','exo_true_awakening',
  'kun_a','kun_s','kun_d','kun_f','kun_g','kun_q','kun_w','kun_r','kun_t','kun_y',
]);
const added36=new Set([
  'el_void_volcano','launcher_concentrated_fire','kun_fuma_shuriken','kun_orochi',
  'voy_bell_keeper_F','voy_flag_scout_E','voy_scarlet_judge_R','witch_furnace_accel',
]);
export function ignitesPoisonFog(s: Pick<SkillDefinition,'id'|'formId'>,rules:number) {
  return igniters.has(s.id) || (rules>=36 && added36.has(s.id)) ||
    (s.id==='bz_raging_fury' && s.formId==='rage_spark');
}

// V34+ replays serialize a 32-bit word for the status origin. Preserve the
// pre-rename words for these sources; a player's dictionary never enters it.
const previousWords = new Map(Object.entries(originalWords));
export function statusSourceWord(source:string|undefined, encode:(s:string)=>number) {
  return previousWords.get(source??'')??encode(source??'');
}
