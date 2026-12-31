import { caption } from '@core/displayNames';
import { useState } from 'react';
import { DEFAULT_KEYBINDINGS, type AccountKeybindings } from '@core/persistence';
import { CURRENT_WEAPON_RULES } from '@core/types';
import { CONTROL_GROUPS, CONTROL_LABELS, keyName, proposeBinding, WASD_BINDINGS, type Action, type KeyProposal } from './controlBindings';
import { padKey, type Controller } from './gamepad';

const choices = [
  ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(letter => letter !== 'B').map(letter => 'Key' + letter),
  'ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','Tab','Backquote','F1','F2','F3','F4',
  'ShiftLeft','ShiftRight','Comma','Period','Slash','BracketLeft','BracketRight',
];

function padLabel(action: Action, pad: Exclude<Controller, null>, rules: number) {
  const utility = pad === 'dual' ? 'R2' : 'RT';
  if (action === 'tacticalWheel') return utility + '+↓';
  if (action === 'weaponSwap') return 'R3';
  if (action === 'hotbarPageToggle' && rules < 36) return '—';
  const slots: Partial<Record<Action, string>> = {
    left: '←', right: '→', up: '↑', down: '↓', attack: 'X', skillZ: 'Z', space: 'Space', jump: 'C',
    resetWheelF1: 'Reset', dollTab: 'doll', assistV: 'assist', hotbarPageToggle: 'HotbarPage',
  };
  const slot = slots[action] ?? action.slice(4);
  return padKey(slot, pad, rules) || slot;
}

export function BindingEditor({ keys, onChange, capturing, onCapture, controller, rules = CURRENT_WEAPON_RULES }: {
  keys: AccountKeybindings;
  onChange: (next: AccountKeybindings) => void;
  capturing: Action | null;
  onCapture: (action: Action | null) => void;
  controller: Controller;
  rules?: number;
}) {
  const [proposal, setProposal] = useState<Exclude<KeyProposal, {kind:'assign'}>>();
  const [history,remember]=useState<AccountKeybindings[]>([]);
  const [pad, setPad] = useState<Controller>(controller);
  const finish = (next?: AccountKeybindings) => {
    if (next && (Object.keys(CONTROL_LABELS) as Action[]).some(id=>next[id]!==keys[id])) {
      remember(previous=>[...previous.slice(-23),keys]);
      onChange(next);
    }
    setProposal(undefined);
    onCapture(null);
  };
  const pick = (code: string) => {
    if (!capturing) return;
    const result = proposeBinding(keys, capturing, code);
    if (result.kind === 'assign') finish(result.keys);
    else setProposal(result);
  };
  return <div className="binding-editor"
    data-keybind-capturing={capturing ? 'true' : 'false'}
    onKeyDown={event => {
      if (!capturing || event.nativeEvent.isComposing || event.key === 'Process') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (event.code === 'Escape') finish();
      else if (proposal?.kind === 'swap' && event.code === 'Enter') finish(proposal.keys);
      else if (event.metaKey || event.ctrlKey || event.altKey) setProposal({kind:'invalid', message:'请使用单个按键'});
      else pick(event.code);
    }}>
    <div className="binding-head">
      <div role="group" aria-label="查看操作设备">
        {([null,'xbox','dual'] as const).map((kind,i) =>
          <button key={i} type="button" className="tide-btn" aria-pressed={kind === pad}
            onClick={() => {finish();setPad(kind);}}>{['键盘', 'Xbox', 'PlayStation'][i]}</button>)}
      </div>
      {!pad && <div className="binding-presets">
        <button className="tide-btn" type="button" disabled={!history.length} onClick={()=>{
          const previous=history.at(-1);
          if(previous){onChange(previous);remember(history.slice(0,-1));}
        }}>撤销</button>
        <button className="tide-btn" type="button" title="WASD 移动，J 普攻，K 跳跃，L 起手，原冲突槽位改到 Z X C U"
          onClick={() => finish({...WASD_BINDINGS})}>WASD 方案</button>
        <button className="tide-btn" type="button" onClick={() => finish({...DEFAULT_KEYBINDINGS})}>恢复默认</button>
      </div>}
    </div>
    <p className="binding-note">{pad
      ? '手柄使用固定组合。左摇杆或方向键移动，按住肩键再按动作键。这里只切换示意图。'
      : '点击动作后按新键。WASD 方案使用 J 普攻、K 跳跃、L 起手。整套改键也能撤销。'}</p>
    {CONTROL_GROUPS.map(group => <section key={group.name} className="binding-group">
      <h3>{group.name}</h3>
      <div className="keybind-grid" data-count={group.actions.length}>
        {group.actions.map(action => {
          const key = pad ? padLabel(action, pad, rules) : keyName(keys[action]);
          const title = CONTROL_LABELS[action];
          const body = <><span>{title}</span><kbd>{key}</kbd></>;
          return pad ? <div key={action} className="binding-row">{body}</div> :
            <button type="button" key={action} className="binding-row" aria-label={title + ' (' + key + ')'}
              title={title+' · 当前 '+key+' · 默认 '+keyName(DEFAULT_KEYBINDINGS[action])}
              data-action={action} data-custom={keys[action] !== DEFAULT_KEYBINDINGS[action]}
              onClick={() => {setProposal(undefined);onCapture(action);}}>{body}</button>;
        })}
      </div>
    </section>)}
    <div className="binding-fixed">
      {pad ? <>{pad === 'dual' ? 'Options 暂停　R2 + × ○ □ △ ↑' : 'Start 暂停　RT + A B X Y ↑'} 使用补给 3 / 4 / 1 / 2 / 5</>
        : <>固定按键　<kbd>Esc</kbd> 暂停　<kbd>B</kbd> 试武换武器　<kbd>1–5</kbd> 补给　
          {Object.values(keys).includes('Digit6') ? '6 已改绑，请点击玩具使用' : <><kbd>6</kbd> {caption("净化铃")}</>}</>}
    </div>
    {capturing && <div className="binding-capture" role="group" aria-label="按键录入">
      <strong>为「{CONTROL_LABELS[capturing]}」指定按键</strong>
      <span>当前 <kbd>{keyName(keys[capturing])}</kbd>　默认 <kbd>{keyName(DEFAULT_KEYBINDINGS[capturing])}</kbd>　按新键或在下方选择</span>
      <div className="binding-options" aria-label="屏上选键列表">
        {choices.map(code => <button key={code} type="button" className="tide-btn" onClick={() => pick(code)}>{keyName(code)}</button>)}
      </div>
      {proposal && <span role="alert">{proposal.message}</span>}
      <div className="btn-row">
        <button type="button" className="tide-btn" data-gamepad-back data-cancel-capture onClick={() => finish()}>取消录入　Esc</button>
        {keys[capturing]!==DEFAULT_KEYBINDINGS[capturing] && <button type="button" className="tide-btn"
          onClick={()=>pick(DEFAULT_KEYBINDINGS[capturing]??'')}>恢复此键</button>}
        {keys[capturing] && ['weaponSwap','tacticalWheel','hotbarPageToggle'].includes(capturing) &&
          <button type="button" className="tide-btn" onClick={()=>finish({...keys,[capturing]:''})}>取消此绑定</button>}
        {proposal?.kind === 'swap' && <button type="button" className="tide-btn active" onClick={() => finish(proposal.keys)}>交换按键　↵</button>}
      </div>
    </div>}
  </div>;
}
