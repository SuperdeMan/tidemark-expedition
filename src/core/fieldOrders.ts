import type {DungeonRoomDef} from './m1Data';
import type {DungeonEnemyInstance,DungeonPlayerState} from './dungeonRun';

export type OrderKind='hold'|'raid'|'pursuit'|'outpost'|'duel';
export type OrderResult='waiting'|'success'|'missed';

/** A room-local objective. The room gate is captured before combat, so retries
 * start at the same deadline, with the same runner, and no partial payout. */
export class FieldOrder {
  public elapsed=0;
  public progress=0;
  public result:OrderResult='waiting';
  public readonly x=700;
  public readonly y=390;
  public readonly radius=122;
  private constructor(public readonly kind:OrderKind,public readonly target:number,private readonly initialCount:number){}
  static enter(room:DungeonRoomDef,foes:readonly DungeonEnemyInstance[]){
    const kind=room.patrol?.formation;
    if(!foes.length||!(kind==='hold'||kind==='raid'||kind==='pursuit'||kind==='outpost'||kind==='duel'))return;
    return new FieldOrder(kind,foes[0].uid,foes.length);
  }
  get instruction(){
    if(this.result==='success')return this.kind==='hold'?'据点守住 · 恢复 20% 生命和魔力':
      this.kind==='outpost'?'侧翼已破 · 首领护卫撤离、起手延后':'拦截成功 · 援军撤退';
    if(this.result==='missed')return this.kind==='hold'?'守点结束':'信号已发出 · 注意增援';
    switch(this.kind){
      case 'raid':return '截援 · '+Math.ceil((420-this.elapsed)/60)+' 秒内清场可阻断第二波';
      case 'hold':return '守点 · 站入蓝色旗圈 '+Math.round(this.progress/72*100)+'%　'+Math.ceil((480-this.elapsed)/60)+' 秒';
      case 'pursuit':return '追击 · 先击败带旗的传令兵，截断增援';
      case 'outpost':return '侧翼据点 · 拔除后首领失去护卫、起手延后';
      case 'duel':return '精英对决 · 留意蓄力，抓住破招时机';
    }
  }
  update(p:DungeonPlayerState,foes:readonly DungeonEnemyInstance[]){
    if(this.result!=='waiting')return;
    this.elapsed++;
    if(this.kind==='hold'){
      if(Math.hypot(p.x-this.x,(p.y-this.y)*1.65)<=this.radius && p.z<20)this.progress++;
      if(this.progress>=72){
        this.result='success';
        p.hp=Math.min(p.maxHp,p.hp+Math.round(p.maxHp*.2));
        p.mp=Math.min(p.maxMp,p.mp+Math.round(p.maxMp*.2));
      }else if(this.elapsed>=480||!foes.length)this.result='missed';
    }else if(this.kind==='raid'){
      if(foes.length===0)this.result='success';
      else if(this.elapsed>=420)this.result='missed';
    }else if(this.kind==='pursuit'){
      if(!foes.some(e=>e.uid===this.target))this.result='success';
      else if(foes.length<this.initialCount)this.result='missed';
    }else if(this.kind==='outpost'&&!foes.length)this.result='success';
  }
}

/** Make repeated hits of a single awakening count once. A counter or evasion
 * and three distinct actions break the mirror and open a punish window. */
export class MirrorChallenge {
  readonly hits=new Set<string>();
  answered=false;
  shattered=false;
  get instruction(){
    if(this.shattered)return '心镜已碎 · 把握反击空窗';
    return '心镜护体　不同招式 '+Math.min(this.hits.size,3)+'/3　'+(this.answered?'已破招或闪避':'破招或避开预警');
  }
  hit(skillId:string,counter:boolean){
    if(!this.shattered){
      this.hits.add(skillId);
      this.answered ||= counter;
    }
  }
  resolve(){
    if(this.shattered||!this.answered||this.hits.size<3)return false;
    this.shattered=true;
    return true;
  }
}
