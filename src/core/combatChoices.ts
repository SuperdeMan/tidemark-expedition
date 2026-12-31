import type { SkillDefinition } from './types';
import type { PlayerCampaignProfile } from './progression';

export const mentorTechniques = [
  {id:'shift',name:'折步',description:'普通技命中后，按上或下配合跳跃。提前结束收招，纵向闪避，冷却 3 秒。'},
  {id:'reserve',name:'回流',description:'同房内用三种不同普通技命中，下一次非觉醒无色技能不耗无色，魔力消耗减半。'},
] as const;

export function chooseMentorTechnique(profile:PlayerCampaignProfile, id:string) {
  if (!profile.stealSkillLearned || profile.level<35 || !mentorTechniques.some(t=>t.id===id)) return false;
  profile.stealSkillId = profile.stealSkillId===id ? null : id;
  return true;
}

export function regularAction(s:SkillDefinition) {
  return !['X','R','T','Y'].includes(s.slotKey);
}

/** Tracks successful contacts, never the number of damage events or white hits. */
export class CombatChoices {
  private sources = new Set<string>();
  private lastCast = -1;
  private returnAt = -1;
  public get charges() {return this.sources.size;}
  public get ready() {return this.charges>=3;}
  public clear() {this.sources.clear();this.lastCast=this.returnAt=-1;}
  public earn(skill:SkillDefinition,castTick:number,deposit:boolean) {
    if (!deposit || !regularAction(skill) || this.lastCast===castTick || this.returnAt===castTick || this.ready) return;
    this.lastCast=castTick;
    this.sources.add(skill.id);
  }
  public canRedeem(skill:SkillDefinition) {
    return this.ready && regularAction(skill) && skill.cubeCost>0;
  }
  public spend(tick:number) {this.sources.clear();this.returnAt=tick;}
}
