import {CURRENT_WEAPON_RULES} from './types';
import type { BaseClassId, ClassId, SkillDefinition } from './types';

export interface Phrase {
  name:string;
  keys: readonly [string,string,string];
  reward:'echo'|'recover'|'surge'|'focus';
  since?:number;
}

// Confirmed inputs make a three-note rotation. Unrelated filler attacks do not advance it.
export const phrases:Partial<Record<BaseClassId,Phrase>>={
  weapon_master:{name:'换锋',keys:['A','D','G'],reward:'surge'},
  berserker:{name:'回血',keys:['A','F','H'],reward:'recover'},
  asura:{name:'刻纹',keys:['D','F','H'],reward:'focus'},
  soul_bender:{name:'渡影',keys:['D','A','W'],reward:'echo'},
  striker:{name:'追步',keys:['X','A','H'],reward:'surge'},
  nen_master:{name:'鸣气',keys:['A','D','F'],reward:'echo'},
  brawler:{name:'伏尘',keys:['A','S','H'],reward:'recover'},
  grappler:{name:'卸力',keys:['Z','A','S'],reward:'surge'},
  ranger:{name:'回腕',keys:['X','A','W'],reward:'echo'},
  launcher:{name:'预热',keys:['A','F','D'],reward:'surge'},
  mechanic:{name:'并联',keys:['X','F','W'],reward:'focus'},
  spitfire:{name:'联爆',keys:['S','D','F'],reward:'echo'},
  elementalist:{name:'叠色',keys:['A','S','H'],reward:'focus'},
  summoner:{name:'系契',keys:['S','F','W'],reward:'recover'},
  battle_mage:{name:'引星',keys:['A','S','E'],reward:'echo'},
  witch:{name:'调压',keys:['S','H','Q'],reward:'surge'},
  crusader:{name:'回光',keys:['A','S','W'],reward:'recover'},
  monk:{name:'蓄势',keys:['A','D','H'],reward:'surge'},
  exorcist:{name:'结印',keys:['D','F','E'],reward:'focus'},
  avenger:{name:'逆相',keys:['A','D','W'],reward:'recover'},
  sword_master:{name:'叠影',keys:['S','D','H'],reward:'surge',since:16},
  vagabond:{name:'拂柳',keys:['A','D','S'],reward:'recover',since:16},
  demon_slayer:{name:'盘蛇',keys:['D','S','F'],reward:'echo',since:16},
  rogue:{name:'折返',keys:['Z','S','D'],reward:'surge',since:16},
  kunoichi:{name:'余火',keys:['A','S','F'],reward:'focus',since:16},
  dark_knight:{name:'裂时',keys:['S','D','H'],reward:'echo',since:16},
  vanguard:{name:'卷阵',keys:['A','S','F'],reward:'recover',since:16},
  elven_knight:{name:'守林',keys:['Z','A','F'],reward:'focus',since:16},
};
export const phraseBenefits={echo:'追加 35% 主伤害',recover:'恢复 3% 生命',surge:'前两招剩余冷却减半',focus:'恢复 8% 魔力'};
type Actor={hp:number;maxHp:number;mp:number;maxMp:number;cooldowns:Record<string,number>};

export class CombatPhrase {
  private previousCast=-1;
  private expires=0;
  private progress=0;
  private slots:string[]=[];
  clear(){this.previousCast=-1;this.expires=0;this.progress=0;this.slots=[];}
  count(tick:number){return tick<=this.expires?this.progress:0;}

  contact(job:ClassId|'slayer_novice',skill:SkillDefinition,tick:number,castTick:number,actor:Actor,rules:number=CURRENT_WEAPON_RULES) {
    if(!Object.hasOwn(phrases,job)||this.previousCast===castTick)return;
    const rule=phrases[job as BaseClassId]!;
    if(rules<(rule.since??11))return;
    if(tick>this.expires)this.clear();
    if((skill.skillOrigin??'core14')!=='core14')return;
    if(skill.slotKey!==rule.keys[this.progress])return;
    this.previousCast=castTick;
    this.slots.push(skill.id);
    this.expires=tick+360;
    this.progress++;
    if(this.progress<3)return;
    if(rule.reward==='recover')actor.hp=Math.min(actor.maxHp,actor.hp+Math.round(actor.maxHp*.03));
    if(rule.reward==='focus')actor.mp=Math.min(actor.maxMp,actor.mp+Math.round(actor.maxMp*.08));
    if(rule.reward==='surge')for(const id of this.slots.slice(0,2)) {
      if(actor.cooldowns[id]>0)actor.cooldowns[id]=Math.floor(actor.cooldowns[id]*.5);
    }
    this.progress=0;this.slots=[];
    return rule;
  }
}
