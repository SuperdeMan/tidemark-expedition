import type {BranchCurriculumEntry} from './curriculum71';
import type {CombatSimulation} from './simulation';
import type {CombatEvent,SkillDefinition} from './types';

/** Only the simulation may advance a drill. UI refreshes may read, but never infer, progress. */
export class DrillProgress {
  completed=false;
  private phase=0;
  private deadline=0;
  private lastAction=-1;
  private offset=false;
  private landing=0;
  private comboPeak=0;
  private cancel=-1;
  private firstHit=0;
  constructor(readonly entry:BranchCurriculumEntry){}
  get stage(){return this.phase;}
  remaining(tick:number){return this.deadline&&!this.completed?Math.max(0,this.deadline-tick):0;}
  get combo(){return this.comboPeak;}
  get prompt(){
    if(this.completed)return '实练通过 · 可回城领取结业奖励';
    const labels:Record<string,string[]>={
      '破招反制':['在前摇或出招时破招 0/2','再破招一次 1/2','用消耗无色的技能命中'],
      'Y轴错位起手':['沿纵轴离开攻击线至少 30 像素，避开攻击','回到目标同一行并命中','衔接另一招，至少一次使用技能'],
      '浮空压起身':['用起手技命中并挑起','普攻命中后取消接技能','连击达到 12 后用下一招压落地','落地追击'],
      '抓轰炮破韧':['用抓取或高削韧技能命中','打空韧性条','破韧期间释放新技能命中'],
      '柔化取消爆发':['开启 15s 打桩并施放增益','用普攻命中取消接技能','打桩结束前觉醒终结命中'],
    };
    return labels[this.entry.drillCategory]?.[this.phase]??this.entry.objective;
  }
  reset(){
    this.phase=this.deadline=this.landing=this.firstHit=this.comboPeak=0;
    this.offset=false;this.cancel=this.lastAction=-1;
  }
  cancelled(tick:number){this.cancel=tick;}
  update(sim:CombatSimulation,castTick:number){
    const {player:p,enemy:e,tick,events,dpsMetrics:meter}=sim;
    if(this.completed)return;
    if(p.classId!==this.entry.playableClassId||e.def.id!==this.entry.targetId){this.reset();return;}
    const kind=this.entry.drillCategory;
    if(this.deadline && tick>this.deadline)this.reset();
    if(kind==='柔化取消爆发' && (!meter.active || meter.durationSec!==15)){this.reset();return;}
    if(kind==='浮空压起身' && this.phase && p.comboTimerTicks<=0)this.reset();
    if(kind==='抓轰炮破韧' && this.phase===2 && e.toughness.phase!=='groggy')this.reset();
    if(kind==='Y轴错位起手'&&sim.aiAttackEnabled){
      if(e.aiState==='windup'&&Math.abs(e.y-p.y)>=30)this.offset=true;
      const dodge=e.activeHitboxes.some(box=>p.x>=box.xMin&&p.x<=box.xMax&&
        Math.abs(e.y-p.y)>=30 && (p.y<box.yMin||p.y>box.yMax));
      if(!this.phase&&this.offset&&dodge){this.phase=1;this.deadline=tick+150;}
      if(!this.phase&&e.aiState==='idle')this.offset=false;
    }
    for(const event of events){
      if(event.type==='player_damaged'&&kind!=='抓轰炮破韧'){this.reset();continue;}
      if(event.type==='enemy_landed'&&kind==='浮空压起身'&&this.phase===2&&this.comboPeak>=12){
        this.landing=tick;this.deadline=tick+34;this.phase=3;
      }
      if(event.type==='groggy_break'&&kind==='抓轰炮破韧'&&this.phase===1){
        this.phase=2;this.lastAction=castTick;
      }
      if(!event.skillId||event.secondary)continue;
      const skill=sim.classPack.skills.find(s=>s.id===event.skillId);
      if(!skill)continue;
      if(event.type==='skill_cast' && kind==='柔化取消爆发'&&skill.buffEffect){
        this.phase=1;this.deadline=tick+900;
      }
      if(!event.contact||!['hit','counter'].includes(event.type))continue;
      this.contact(sim,event,skill,castTick);
    }
  }
  private contact(sim:CombatSimulation,ev:CombatEvent,skill:SkillDefinition,cast:number){
    const {player:p,enemy:e,tick}=sim;
    const slot=skill.slotKey,advanced=slot!=='X'&&slot!=='Z';
    switch(this.entry.drillCategory){
      case '破招反制':
        if(this.phase===2 && skill.cubeCost>0 && cast>this.lastAction)this.completed=true;
        else if(this.phase<2&&ev.type==='counter'&&cast!==this.lastAction){
          this.lastAction=cast;this.phase++;this.deadline=tick+600;
        }
        break;
      case 'Y轴错位起手':
        if(Math.abs(e.y-p.y)>24)break;
        if(this.phase===1){this.phase=2;this.firstHit=advanced?1:0;this.lastAction=cast;this.deadline=tick+120;}
        else if(this.phase===2&&cast!==this.lastAction&&(advanced||this.firstHit))this.completed=true;
        break;
      case '浮空压起身':
        if(!this.phase&&slot==='Z'&&(e.state==='airborne'||e.z>0)){
          this.phase=1;this.deadline=tick+480;this.comboPeak=0;
          this.firstHit=Math.max(0,p.comboCount-1);
        }
        if(this.phase===1&&cast===this.cancel)this.phase=2;
        if(this.phase){
          if(this.phase>=2 && this.landing>0 && tick>this.landing && tick-this.landing<=34 &&
            cast>=this.landing-8 && this.comboPeak>=12)this.completed=true;
          this.comboPeak=Math.max(this.comboPeak,p.comboCount-this.firstHit);
          if(e.state==='airborne' && tick!==this.landing && this.landing && !this.completed){
            this.landing=0;this.deadline=tick+360;
          }
        }
        break;
      case '抓轰炮破韧':
        if(!e.def.anchored)break;
        if(!this.phase&&advanced && (skill.isGrab||skill.timeline.hits.reduce((w,h)=>w+h.basePoiseDamage,0)>=12)){
          this.phase=1;this.deadline=tick+1200;
          if(e.toughness.phase==='groggy'){this.phase=2;this.lastAction=cast;}
        }else if(this.phase===2&&advanced&&cast>this.lastAction&&e.toughness.phase==='groggy')this.completed=true;
        break;
      case '柔化取消爆发':
        if(this.phase===1&&cast===this.cancel&&advanced){this.phase=2;this.lastAction=cast;}
        else if(this.phase===2&&cast>this.lastAction&&ev.awakeningTier&&ev.finalBeat)this.completed=true;
        break;
    }
  }
}
