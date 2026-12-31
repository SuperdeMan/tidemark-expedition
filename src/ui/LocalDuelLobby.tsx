import { JOB_LABELS_CN } from './jobNames';
import { caption } from '@core/displayNames';
import {useMenuShortcut} from './useMenuShortcut';
import {portraitURL} from '@render/worldLooks';
import {keyName} from './controlBindings';
import './duel-lobby.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DUAL_KEYBOARD_P2_ZONE,
  DuelSeatClaimManager,
  buildGamepadConnectionToken,
  validateDualKeyboardZones,
  type ClassId,
  type DuelFighterInput,
  type SimulationConfigData,
} from '@core/index';

export interface ConnectedGamepadDescriptor {
  readonly index: number;
  readonly id: string;
  readonly token: string;
  readonly label: string;
}

export interface LocalDuelMatchSetup {
  readonly p1JobId: ClassId;
  readonly p2JobId: ClassId;
  readonly claimManager: DuelSeatClaimManager;
  readonly gamepadTokensByIndex: Readonly<Record<number, string>>;
  readonly seed: number;
}

export interface LocalDuelLobbyProps {
  coreData: SimulationConfigData;
  initialP1JobId: ClassId;
  onStartDuel: (setup: LocalDuelMatchSetup) => void;
  onExit: () => void;
}

let globalPadNonce = 0;

export function nextGamepadConnectionToken(deviceId: string): string {
  globalPadNonce += 1;
  return buildGamepadConnectionToken({
    sessionNonce: globalPadNonce,
    connectedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    deviceId: deviceId || 'gamepad',
  });
}

/**
 * F20: Sample a standard physical Web Gamepad into an isolated DuelFighterInput snapshot.
 */
export function samplePhysicalGamepadDuelInput(pad: Gamepad): DuelFighterInput {
  const ax0 = pad.axes[0] ?? 0;
  const ax1 = pad.axes[1] ?? 0;
  const btn = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
  return {
    left: ax0 < -0.35 || btn(14),
    right: ax0 > 0.35 || btn(15),
    up: ax1 < -0.35 || btn(12),
    down: ax1 > 0.35 || btn(13),
    attack: btn(2), // X / Square
    skillZ: btn(1), // B / Circle
    jump: btn(0), // A / Cross
    grab: btn(3), // Y / Triangle
    quickRebound: btn(4), // LB / L1
    slotA: btn(5), // RB / R1
    slotS: btn(6), // LT / L2
    slotD: btn(7), // RT / R2
    slotF: btn(10) || btn(11), // L3 / R3
  };
}

export function mergeDuelInputs(a: DuelFighterInput, b: DuelFighterInput): DuelFighterInput {
  return {
    left: a.left || b.left,
    right: a.right || b.right,
    up: a.up || b.up,
    down: a.down || b.down,
    attack: a.attack || b.attack,
    skillZ: a.skillZ || b.skillZ,
    jump: a.jump || b.jump,
    grab: a.grab || b.grab,
    quickRebound: a.quickRebound || b.quickRebound,
    slotA: a.slotA || b.slotA,
    slotS: a.slotS || b.slotS,
    slotD: a.slotD || b.slotD,
    slotF: a.slotF || b.slotF,
  };
}

export function DuelKeys({manager,seat}:{manager:DuelSeatClaimManager;seat:1|2}){
  const owner=seat===1?manager.seat1:manager.seat2;
  const kind=owner?.deviceKind??(seat===1?'keyboard_zone_1':'keyboard_zone_2');
  const zone=kind==='keyboard_zone_1'?manager.p1Zone:manager.p2Zone;
  const code=(key:string)=>key==='Numpad0'?'小键盘 0':key==='Backspace'?'退格':key==='Escape'?'Esc':keyName(key);
  const keyboard=[['移动',kind==='keyboard_zone_1'?'W A S D':'↑ ← ↓ →'],['普攻',code(zone.attack)],['起手',code(zone.skillZ)],
    ['跳跃',code(zone.jump)],['抓取',code(zone.grab)],['受身',code(zone.quickRebound)],
    ['技能',[zone.slotA,zone.slotS,zone.slotD,zone.slotF].map(code).join('  ')],['暂停',code(zone.pause)]];
  const pads=[['移动','左摇杆'],['普攻','X / □'],['起手','B / ○'],['跳跃','A / ×'],['抓取','Y / △'],['受身','LB / L1'],
    ['技能','RB  LT  RT  L3 或 R3'],['暂停','Start']];
  return <dl className="duel-keys">{(kind==='gamepad'?pads:keyboard).map(([action,key])=>
    <div key={action}><dt>{action}</dt><dd>{key}</dd></div>)}</dl>;
}

export const LocalDuelLobby: React.FC<LocalDuelLobbyProps> = ({
  coreData,
  initialP1JobId,
  onStartDuel,
  onExit,
}) => {
  const allJobs = useMemo(
    () =>
      Object.values(coreData.classPacks).map((pack) => ({
        id: pack.classId,
        name: caption(pack.classNameCn),
      })),
    [coreData],
  );
  const [claimManager] = useState(() => new DuelSeatClaimManager());
  const [p1JobId, setP1JobId] = useState<ClassId>(initialP1JobId);
  const [p2JobId, setP2JobId] = useState<ClassId>('striker');
  const [notice,setNotice]=useState('两人分别选择设备和职业，再各自确认。');
  const [queries,setQueries]=useState(['','']);
  const [compact,setCompact]=useState(false);
  const startRef=useRef<()=>void>(()=>{});
  const [, setRev] = useState(0);
  const [connectedPads, setConnectedPads] = useState<ConnectedGamepadDescriptor[]>([]);
  const padRegistryRef = useRef<Map<number, ConnectedGamepadDescriptor>>(new Map());
  const padConfirmHeldRef = useRef<Map<number, boolean>>(new Map());
  const bump = () => setRev((v) => v + 1);

  const kbValidation=validateDualKeyboardZones(claimManager.p1Zone,claimManager.p2Zone);
  useMenuShortcut(event=>{
    if(event.isComposing||event.repeat||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
    if(event.target instanceof HTMLInputElement && event.target.type==='search'){
      if(event.code==='Escape'&&!event.target.value){event.preventDefault();event.target.blur();}
      return;
    }
    if(event.target instanceof HTMLSelectElement && event.code!=='Escape')return;
    if(event.code==='Escape'){event.preventDefault();onExit();return;}
    const left=event.code==='KeyF';
    if(!left && event.code!=='KeyJ')return;
    const zone=left?'keyboard_zone_1':'keyboard_zone_2';
    const current=claimManager.seat1?.deviceKind===zone?1:claimManager.seat2?.deviceKind===zone?2:null;
    if(current){confirmSeat(current);return;}
    const seat=claimManager.seat1?.connected?claimManager.seat2?.connected?null:2:
      !left&&!claimManager.seat2?.connected?2:1;
    if(seat)claimSeatDevice(seat,zone,left?'kb_zone_1':'kb_zone_2',left?'键盘左区':'键盘右区');
  });

  // F20: Track REAL physical gamepads via Web Gamepad API & connection tokens (never fabricated fake tokens!).
  useEffect(() => {
    const syncConnectedPads = () => {
      const rawPads =
        typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
          ? navigator.getGamepads()
          : [];
      const activeIndices = new Set<number>();
      let changed = false;

      for (const pad of rawPads) {
        if (!pad || !pad.connected) continue;
        activeIndices.add(pad.index);
        const existing = padRegistryRef.current.get(pad.index);
        if (!existing || existing.id !== pad.id) {
          const token = nextGamepadConnectionToken(pad.id);
          const shortName = pad.id.trim().slice(0, 22) || '标准手柄';
          padRegistryRef.current.set(pad.index, {
            index: pad.index,
            id: pad.id,
            token,
            label: `手柄 #${pad.index + 1} (${shortName})`,
          });
          changed = true;
        }
        // Allow pressing A/Start directly on a connected physical pad to confirm its own claimed seat!
        const desc = padRegistryRef.current.get(pad.index)!;
        const confirmPressed = Boolean(pad.buttons[0]?.pressed || pad.buttons[9]?.pressed);
        const wasHeld = padConfirmHeldRef.current.get(pad.index) ?? confirmPressed;
        padConfirmHeldRef.current.set(pad.index, confirmPressed);
        if (confirmPressed && !wasHeld) {
          const owner=claimManager.seat1?.deviceToken===desc.token?1:claimManager.seat2?.deviceToken===desc.token?2:null;
          if(!owner){
            const seat=!claimManager.seat1?.connected?1:!claimManager.seat2?.connected?2:null;
            if(seat)claimSeatDevice(seat,'gamepad',desc.token,desc.label);
          }else if(claimManager.areBothSeatsReady()&&pad.buttons[9]?.pressed){
            startRef.current();
          }else if (claimManager.seat1?.deviceToken === desc.token && !claimManager.seat1.confirmed) {
            const res = claimManager.confirmSeat(1, desc.token);
            setNotice(res.ok ? `1P 已由 ${desc.label} 独立确认！` : res.message ?? '确认失败');
            bump();
          } else if (claimManager.seat2?.deviceToken === desc.token && !claimManager.seat2.confirmed) {
            const res = claimManager.confirmSeat(2, desc.token);
            setNotice(res.ok ? `2P 已由 ${desc.label} 独立确认！` : res.message ?? '确认失败');
            bump();
          }
        }
      }

      for (const [idx, desc] of Array.from(padRegistryRef.current.entries())) {
        if (!activeIndices.has(idx)) {
          padRegistryRef.current.delete(idx);
          padConfirmHeldRef.current.delete(idx);
          const disconnectedSeat = claimManager.handleDeviceDisconnect(desc.token);
          if (disconnectedSeat !== null) {
            setNotice(`${disconnectedSeat}P 所绑定的 ${desc.label} 已断开，请重新认领设备。`);
          }
          changed = true;
        }
      }

      if (changed) {
        setConnectedPads(Array.from(padRegistryRef.current.values()).sort((a, b) => a.index - b.index));
        bump();
      }
    };

    const onConnected = () => syncConnectedPads();
    const onDisconnected = (e: GamepadEvent) => {
      const desc = padRegistryRef.current.get(e.gamepad.index);
      if (desc) {
        padRegistryRef.current.delete(e.gamepad.index);
        padConfirmHeldRef.current.delete(e.gamepad.index);
        const seat = claimManager.handleDeviceDisconnect(desc.token);
        if (seat !== null) {
          setNotice(`${seat}P 所绑定的 ${desc.label} 已断开，请重新认领设备。`);
        }
        setConnectedPads(Array.from(padRegistryRef.current.values()).sort((a, b) => a.index - b.index));
        bump();
      }
    };

    syncConnectedPads();
    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);
    let rafId = 0;
    const pollLoop = () => {
      syncConnectedPads();
      rafId = window.requestAnimationFrame(pollLoop);
    };
    rafId = window.requestAnimationFrame(pollLoop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('gamepadconnected', onConnected);
      window.removeEventListener('gamepaddisconnected', onDisconnected);
    };
  }, [claimManager]);

  const claimSeatDevice = (
    seat: 1 | 2,
    kind: 'keyboard_zone_1' | 'keyboard_zone_2' | 'gamepad',
    token: string,
    label: string,
  ) => {
    const res = claimManager.claimSeat(seat, kind, token, label);
    setNotice(res.ok ? `${seat}P 已认领：${label}` : res.message ?? '认领失败');
    bump();
  };

  const confirmSeat = (seat: 1 | 2) => {
    const claim = seat === 1 ? claimManager.seat1 : claimManager.seat2;
    if (!claim) {
      setNotice(`请先为 ${seat}P 认领设备。`);
      return;
    }
    const res = claimManager.confirmSeat(seat, claim.deviceToken);
    setNotice(res.ok ? `${seat}P 已就绪` : res.message ?? '确认失败');
    bump();
  };

  const bothReady = claimManager.areBothSeatsReady();
  const matchJob=(id:ClassId,query:string)=>{
    const job=JOB_LABELS_CN[id];
    return !query.trim()||[job.base,job.lineageCn,job.firstAwakening,job.secondAwakening].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  };

  const buildGamepadTokenMap = (): Record<number, string> => {
    const out: Record<number, string> = {};
    for (const [idx, desc] of padRegistryRef.current.entries()) {
      out[idx] = desc.token;
    }
    return out;
  };

  const start=()=>{
    if(!claimManager.areBothSeatsReady() || !kbValidation.valid)return;
    onStartDuel({p1JobId,p2JobId,claimManager,gamepadTokensByIndex:buildGamepadTokenMap(),seed:20261219});
  };
  startRef.current=start;
  return (
    <div className="duel-lobby" role="region" aria-label={caption("岑岳本地双人武道馆大厅")}>
      <div className="duel-lobby-content">
        <header><div><small>{caption("岑岳武道馆　·　本地对战")}</small><h1>同屏双人</h1></div>
          <button type="button" className="tide-btn" onClick={onExit}>{caption("返回岑岳武道馆")}</button>
        </header>
        <div className="duel-options">
          <span>90 秒 · 双方生命 100,000 · 不计入天梯</span>
          <label><input type="checkbox" checked={compact} onChange={e=>{
            const checked=e.target.checked;
            claimManager.p2Zone=checked?{...DUAL_KEYBOARD_P2_ZONE,jump:'KeyN'}:DUAL_KEYBOARD_P2_ZONE;
            setCompact(checked);
            setNotice(checked?'键盘右区已改用 N 跳跃。':'键盘右区已恢复小键盘 0 跳跃。');
          }}/> 无小键盘 · 右区用 N 跳跃</label>
        </div>
        <div className="duel-sides">
          {([1,2] as const).map(seat=>{
            const p1=seat===1,claim=p1?claimManager.seat1:claimManager.seat2,other=p1?claimManager.seat2:claimManager.seat1;
            const job=p1?p1JobId:p2JobId;
            const choose=p1?setP1JobId:setP2JobId;
            const query=queries[seat-1].trim();
            const jobs=allJobs.filter(j=>matchJob(j.id,query));
            const mismatch=!jobs.some(j=>j.id===job);
            const change=(next:ClassId)=>{
              if(claim?.confirmed && next!==job){
                claim.confirmed=false;
                setNotice(seat+'P 已更换职业，请重新确认。');
              }
              choose(next);
            };
            const zone=claim?.deviceKind==='keyboard_zone_1'?1:claim?.deviceKind==='keyboard_zone_2'?2:
              other?.deviceKind==='keyboard_zone_1'?2:other?.deviceKind==='keyboard_zone_2'?1:seat;
            return <section key={seat} className="duel-side" data-seat={seat} aria-label={seat+'P 选角'}>
              <div className="duel-seat-head"><b>{seat}P　{p1?'蓝方':'红方'}</b>
                <strong data-ready={!!claim?.confirmed}>{!claim?'选择设备':!claim.connected?'设备已断开':claim.confirmed?'已就绪':'等待确认'}</strong>
              </div>
              <div className="duel-job">
                <img src={portraitURL(job)} alt=""/>
                <div><b>{JOB_LABELS_CN[job].base}</b> <span>{JOB_LABELS_CN[job].lineageCn}</span>
                  <div className="duel-job-pick">
                    <input type="search" className="tide-select" value={queries[seat-1]} aria-label={seat+'P 查找职业'} placeholder="职业或觉醒名"
                      onChange={e=>{
                        const value=e.target.value;
                        setQueries(queries.map((s,i)=>i===seat-1?value:s));
                        const found=allJobs.filter(j=>matchJob(j.id,value));
                        if(value && found.length===1)change(found[0].id);
                      }}
                      onKeyDown={e=>{if(!e.nativeEvent.isComposing&&e.key==='Enter'){e.currentTarget.blur();}}}/>
                    <select aria-label={seat+'P 职业选择'} value={mismatch?'':job} className="tide-select"
                      disabled={!jobs.length} onChange={e=>{change(e.target.value as ClassId);e.currentTarget.blur();}}>
                      {mismatch && <option value="" disabled>{jobs.length?'选择职业':'没有匹配职业'}</option>}
                      {jobs.map(j=><option key={j.id} value={j.id}>{j.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <div className="btn-row duel-devices">
                <button type="button" className="tide-btn" aria-pressed={claim?.deviceKind==='keyboard_zone_'+zone}
                  onClick={()=>claimSeatDevice(seat,zone===1?'keyboard_zone_1':'keyboard_zone_2','kb_zone_'+zone,zone===1?'键盘左区':'键盘右区')}>
                  认领键盘{zone===1?'左':'右'}区
                </button>
                {!connectedPads.length?<button type="button" className="tide-btn" data-testid={'duel-p'+seat+'-no-gamepad'} disabled>未检测到手柄</button>:
                  connectedPads.map(pad=><button type="button" key={pad.token} title={pad.label} className="tide-btn"
                    aria-pressed={claim?.deviceToken===pad.token} disabled={other?.deviceToken===pad.token}
                    onClick={()=>claimSeatDevice(seat,'gamepad',pad.token,pad.label)}>认领手柄 {pad.index+1}</button>)}
              </div>
              <div className="duel-owner">{claim?.connected?'已连接 · '+claim.label:'可按 '+(zone===1?'F':'J')+' 认领键盘，或按手柄 A / × 加入'}</div>
              <DuelKeys manager={claimManager} seat={seat}/>
              <button className="tide-btn duel-confirm" aria-pressed={!!claim?.confirmed}
                disabled={!claim?.connected || claim.confirmed} onClick={()=>confirmSeat(seat)}>
                {claim?.confirmed?seat+'P 已就绪':seat+'P 独立确认'}
              </button>
            </section>;
          })}
        </div>
        <div className="duel-options duel-notice" role="status">
          <span>{kbValidation.valid?notice:'两侧有重复按键，请调整设备。'}</span>
          <span>{bothReady?connectedPads.length?'两人已就绪 · 可按手柄 Start 开战':'两人已就绪 · 点击下方按钮开战':'键盘按 F / J，手柄按 A / × 确认'}</span>
        </div>
        <footer>
          <button className="tide-btn" type="button" onClick={()=>{
            claimManager.swapSides();setP1JobId(p2JobId);setP2JobId(p1JobId);setQueries([queries[1],queries[0]]);
            setNotice('已交换双方位置，设备跟随各自角色。');bump();
          }}>交换左右席</button>
          <span>浮空保护 18% · 站立保护 22%<br/>双方使用统一装备，关闭助航、契约与切换武器。</span>
          <button className="tide-btn primary" type="button" disabled={!bothReady||!kbValidation.valid} onClick={start}>
            {bothReady?'开始本地双人对战':'等待两人确认'}
          </button>
        </footer>
      </div>
    </div>
  );
};
