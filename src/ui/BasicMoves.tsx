import { skillName } from '@core/displayNames';
import {basicStyle,groundAction} from '@core/basicActions';
import {formatKeyCodeLabel,type AccountKeybindings,type PlayableJobId,type SkillDefinition,type WeaponRules} from '@core/index';
import {battleKey,type Controller} from './gamepad';
import './basic-moves.css';

type Props={
  job:PlayableJobId;level:number;skills:SkillDefinition[];keys:AccountKeybindings;
  pad:Controller;rules:WeaponRules;cooldowns?:Record<string,number>;puzzle?:boolean;
  cast?:(slot:string)=>void;
};

export function BasicMoves({job,level,skills,keys,pad,rules,cooldowns,puzzle,cast}:Props) {
  const opener=skills.find(s=>s.slotKey==='Z');
  const [step,air]=basicStyle(job);
  const action=groundAction(job,skills,level,rules);
  const cd=action && cooldowns?.[action.id];
  const bound=action?.slotKey==='D';
  const groundName=action ? skillName(action) : step;
  const key=(slot:string)=>!pad && slot==='Space' && keys.space==='Space'?'空格':battleKey(slot,keys,pad);
  const back=(pad?'↓':formatKeyCodeLabel(keys.down))+'+'+key('C');
  const moves=[
    ['X',key('X'),'普攻','按住可连续攻击，命中后接起手技'],
    ['Z',key('Z'),opener ? skillName(opener) : '起手技','松开方向键后按，避免触发其他技能指令'],
    ['C',key('C'),'跳跃','倒地时按住可受身'],
    ['Backstep',back,'后跳','可在普攻命中后的绿色窗口取消收招'],
    ...(rules>=24?[
      ['Air',key('C')+' → '+key('X'),air,'先起跳，再按普攻，每次普通跳跃可发动一次'],
      ['Space',key('Space'),puzzle?'踩机关':groundName+(level<8?' · Lv.8':cd?' '+(cd/60).toFixed(1)+'s':''),
        puzzle?'先完成机关':(level<8?'Lv.8 解锁，':bound?'与 '+key('D')+' 共用招式与冷却。':'')+'单按发动，已有方向指令优先'],
    ]:[]),
  ];
  return <div className={cast?'basic-bar':'basic-guide'} role="group" aria-label="基础招式">
    {moves.map(([slot,bind,label,tip])=>cast?
      <button type="button" key={slot} title={tip} disabled={slot==='Space' && (!action||!!puzzle||!!cd)}
        onClick={()=>cast(slot)}><kbd>{bind}</kbd>{label}</button>:
      <div key={slot}><kbd>{bind}</kbd><b>{label}</b><span>{tip}</span></div>)}
  </div>;
}
