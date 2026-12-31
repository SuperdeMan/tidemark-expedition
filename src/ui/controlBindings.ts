import { DEFAULT_KEYBINDINGS, bindingConflict, type AccountKeybindings } from '@core/persistence';
import { formatKeyCodeLabel } from '@core/input';

export type Action = keyof AccountKeybindings;

// Actions are logical slots on both pages. Their names must stay the same after
// rebinding, even when the equipped skill is different from the class default.
export const CONTROL_LABELS: Record<Action, string> = {
  left: '向左', right: '向右', up: '向上', down: '向下',
  attack: '普通攻击', skillZ: '起手技', jump: '跳跃 / 受身', space: '指令 / 互动',
  slotA: '技能槽 A', slotS: '技能槽 S', slotD: '技能槽 D', slotF: '技能槽 F', slotG: '技能槽 G', slotH: '技能槽 H',
  slotQ: '技能槽 Q', slotW: '技能槽 W', slotE: '技能槽 E', slotR: '技能槽 R', slotT: '技能槽 T', slotY: '技能槽 Y',
  hotbarPageToggle: '切换 A / B 页', weaponSwap: '切换武器', resetWheelF1: '复位 / 魔能',
  dollTab: '召唤人偶', assistV: '支援兵', tacticalWheel: '战术轮盘',
};
export const CONTROL_GROUPS: { name: string; actions: Action[] }[] = [
  { name: '移动与基础动作', actions: ['left','right','up','down','attack','skillZ','jump','space'] },
  { name: '技能快捷栏 · 双页共用', actions: ['slotA','slotS','slotD','slotF','slotG','slotH','slotQ','slotW','slotE','slotR','slotT','slotY'] },
  { name: '战术与支援', actions: ['hotbarPageToggle','weaponSwap','resetWheelF1','dollTab','assistV','tacticalWheel'] },
];

export const WASD_BINDINGS: AccountKeybindings = {
  ...DEFAULT_KEYBINDINGS,
  left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS',
  attack: 'KeyJ', jump: 'KeyK', skillZ: 'KeyL',
  slotA: 'KeyZ', slotS: 'KeyX', slotD: 'KeyC', slotW: 'KeyU',
};

export function keyName(code?: string) {
  if (!code) return '未绑定';
  if (code === 'Space') return '空格';
  if (code === 'ShiftLeft') return '左 Shift';
  if (code === 'ShiftRight') return '右 Shift';
  if (code === 'Enter') return '回车';
  return formatKeyCodeLabel(code);
}

export type KeyProposal =
  | { kind: 'invalid'; message: string }
  | { kind: 'swap'; message: string; keys: AccountKeybindings }
  | { kind: 'assign'; keys: AccountKeybindings };

export function proposeBinding(current: AccountKeybindings, action: Action, code: string): KeyProposal {
  if (!code) return { kind: 'invalid', message: '无法识别这个按键，请换一个键' };
  const reason = bindingConflict(current, action, code);
  const keys = { ...current, [action]: code };
  if (!reason) return { kind: 'assign', keys };

  const other = (Object.keys(CONTROL_LABELS) as Action[]).find(k => k !== action && current[k] === code);
  if (!other) return { kind: 'invalid', message: reason };
  const message = keyName(code) + ' 已用于「' + CONTROL_LABELS[other] + '」';
  // Never clear a required action when the former optional binding is blank.
  const previous = current[action] ?? '';
  if (!previous || bindingConflict(keys, other, previous) || code === 'Digit6') {
    return { kind: 'invalid', message: message + '，请先为它指定其他按键' };
  }
  return {
    kind: 'swap', keys: { ...keys, [other]: previous },
    message: message + '，可将它换到 ' + keyName(previous),
  };
}
