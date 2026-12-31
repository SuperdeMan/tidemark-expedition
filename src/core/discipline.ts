import type {SkillDefinition} from './types';
import {isStudioTimeline} from './hitboxStudio';
import {splitBeats} from './skillRhythm';

export class Discipline {
  seals=0;
  links=0;
  private refreshAt=0;
  private gathered=false;
  private skill='';
  private awardedCastIds = new Set<number>();
  reset(){this.seals=0;this.links=0;this.refreshAt=0;this.gathered=false;this.skill='';this.awardedCastIds.clear();}
  tick(t:number){
    if(this.refreshAt&&t>=this.refreshAt){
      this.links=Math.min(5,this.links+1);
      this.refreshAt=this.links===5?0:t+240;
    }
  }
  onContact(skill:SkillDefinition){
    if(skill.id!==this.skill||this.gathered)return;
    this.gathered=true;
    if(['asura_z','asura_a','asura_s','asura_d','asura_f','asura_h'].includes(skill.id))
      this.seals=Math.min(5,this.seals+1);
  }
  /** Source-cast deduplicated seal attribution for detached projectiles/primitives (safe across mid-flight skill swaps). */
  onCastContact(castId: number, skillId: string): boolean {
    if (this.awardedCastIds.has(castId)) return false;
    this.awardedCastIds.add(castId);
    if (['asura_z','asura_a','asura_s','asura_d','asura_f','asura_h'].includes(skillId)) {
      this.seals = Math.min(5, this.seals + 1);
      return true;
    }
    return false;
  }
  mayLink(from:SkillDefinition,to:SkillDefinition,tick:number,total:number,weaponRules=35){
    // WS-4 §1.3 #1: Under weaponRules >= 36, Striker Muscle Shift is unified in CancelGraphRuntime (allows R/T/Y & air cancel).
    if(weaponRules>=36)return false;
    return this.links>0&&this.skill===from.id&&from.id!==to.id&&
      from.id.startsWith('st_')&&to.id.startsWith('st_')&&
      'ASDFHQWE'.includes(from.slotKey)&&'ASDFHQWE'.includes(to.slotKey)&&
      tick>=1&&tick<total-1;
  }
  begin(skill:SkillDefinition,tick:number,linked:boolean,retainMaxSeals=0,skipAsuraWSealSpend=false,weaponRules=35){
    this.skill=skill.id;this.gathered=false;
    if(skill.id==='asura_g')this.seals=Math.min(5,this.seals+2);
    if(weaponRules<36 && skill.id==='st_power_fist'){this.links=5;this.refreshAt=0;}
    if(isStudioTimeline(skill))return skill;
    let mult=1;
    if(weaponRules<36 && linked&&this.links){
      this.links--;if(!this.refreshAt)this.refreshAt=tick+240;
      mult=1.15;
    }
    if(this.seals&&((skill.id==='asura_w'&&!skipAsuraWSealSpend)||skill.id==='asura_e')){
      const keep=retainMaxSeals>0&&skill.id==='asura_w'?Math.min(this.seals,retainMaxSeals):0;
      const spent=this.seals-keep;
      if(spent>0){
        mult=1+spent*.085;
        const gap=skill.id==='asura_e'?6:4;
        skill=splitBeats(skill,Array.from({length:spent+1},(_,i)=>i*gap));
        this.seals=keep;
      }
    }
    if(mult===1)return skill;
    return {...skill,timeline:{...skill.timeline,hits:skill.timeline.hits.map(hit=>({...hit,
      percentValue:Math.round(hit.percentValue*mult),fixedValue:Math.round(hit.fixedValue*mult)}))}};
  }
}
