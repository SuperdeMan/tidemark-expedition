import { caption } from '@core/displayNames';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  DEFAULT_PLAY_OPTIONS, normalizePlayOptions, type AccountKeybindings, type PlayOptions,
} from '@core/persistence';
import { CURRENT_WEAPON_RULES } from '@core/types';
import { APP_VERSION_TAG } from './surfaceNames';
import { BindingEditor } from './BindingEditor';
import { MenuLayer } from './MenuLayer';
import { MenuIcon } from './MenuIcon';
import type { Action } from './controlBindings';
import type { Controller } from './gamepad';

export type DisplayWindowMode = 'windowed' | 'borderless' | 'fullscreen';
const sections = { general: '常规', controls: '控制与改键', display: '显示与存档', diagnostics: '诊断' };
export type SettingsSection = keyof typeof sections;
type Diagnostics = {
  version: string;
  rules: number;
  replayCount: number;
  lastReplayStatus: string;
  fps?: number;
  p95Ms?: number;
  p99Ms?: number;
};

type Props = {
  value: PlayOptions;
  onApply: (v: PlayOptions, keys: AccountKeybindings) => boolean;
  controller: Controller;
  cancel: () => void;
  initialSection: SettingsSection;
  firstCharacter: boolean;
  keybindings: AccountKeybindings;
  displayMode: DisplayWindowMode;
  isNativeDesktop: boolean;
  onChangeDisplayMode: (mode: DisplayWindowMode) => Promise<string>;
  onOpenSavesDir: () => Promise<string>;
  diagnosticsSummary: Diagnostics;
};

export function SettingsButton({ open }: { open: () => void }) {
  return <button type="button" className="tide-btn settings-entry" aria-label="战斗设置"
    aria-haspopup="dialog" title="设置 · 音量、显示、按键与存档" onClick={open}>
    <MenuIcon name="settings" size={16}/> 设置
  </button>;
}

export function buildSanitizedDiagnosticsPayload(info?: Partial<Diagnostics>) {
  return {
    appVersion: info?.version ?? APP_VERSION_TAG,
    weaponRules: info?.rules ?? CURRENT_WEAPON_RULES,
    replayCount: info?.replayCount ?? 0,
    lastReplayStatus: info?.lastReplayStatus ?? 'none',
    frameTiming: {
      fps: info?.fps ?? null, p95Ms: info?.p95Ms ?? null, p99Ms: info?.p99Ms ?? null,
    },
    exportedAt: new Date().toISOString(),
  };
}

function DiagnosticsPanel({ info }: { info: Diagnostics }) {
  const [notice, setNotice] = useState('');
  const copy = async () => {
    const report = JSON.stringify(buildSanitizedDiagnosticsPayload(info), null, 2);
    try {
      await navigator.clipboard.writeText(report);
      setNotice('已复制脱敏诊断摘要');
    } catch {
      setNotice('无法访问剪贴板，请选中下方文字复制。\n' + report);
    }
  };
  return <div className="settings-diag-pane">
    <h3>运行信息</h3>
    <dl>
      <div><dt>游戏版本</dt><dd>v{info.version}</dd></div>
      <div><dt>战斗规则</dt><dd>V{info.rules}</dd></div>
      <div><dt>天梯录像</dt><dd>{info.replayCount} 条</dd></div>
      <div><dt>最近校验</dt><dd>{info.lastReplayStatus}</dd></div>
      <div><dt>帧耗读数</dt><dd>{info.fps === undefined ? '尚未采集战斗帧耗' :
        'FPS ' + info.fps + '　P95 ' + info.p95Ms?.toFixed(1) + ' ms　P99 ' + info.p99Ms?.toFixed(1) + ' ms'}</dd></div>
    </dl>
    <p>摘要仅含上方数据与导出时间，隐去角色名、存档内容和文件路径。</p>
    <button type="button" className="tide-btn active" onClick={copy}>复制脱敏诊断摘要</button>
    {notice && <pre className="diag-output" role="status">{notice}</pre>}
  </div>;
}

const toggles = [
  ['highContrast', '高对比预告'], ['reduceShake', '关闭震屏'], ['simplifiedEffects', '简化特效'],
  ['cinematics', '觉醒与击杀演出'], ['guidance', '战斗提示'], ['telemetry', '性能读数'],
  ['compactHud', '紧凑战斗栏'], ['showRunClock', '出征计时'],
] as const;

export function PlaySettings({
  value, onApply, controller, cancel, initialSection, keybindings, firstCharacter, displayMode,
  isNativeDesktop, onChangeDisplayMode, onOpenSavesDir, diagnosticsSummary,
}: Props) {
  const [draft, setDraft] = useState(() => normalizePlayOptions(value));
  const [keys, setKeys] = useState(keybindings);
  const [section, setSection] = useState(initialSection);
  const [capturing, setCapturing] = useState<Action | null>(null);
  const [failed, setFailed] = useState(false);
  const [displayBusy,setDisplayBusy]=useState(false);
  const [hostNotice, setHostNotice] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const returnAction = useRef<Action | null>(null);
  useLayoutEffect(() => { body.current?.scrollTo(0, 0); }, [section]);
  useLayoutEffect(() => {
    if (capturing) {
      returnAction.current = capturing;
      body.current?.querySelector<HTMLElement>('[data-cancel-capture]')?.focus({preventScroll: true});
    } else if (returnAction.current) {
      body.current?.querySelector<HTMLElement>('[data-action="' + returnAction.current + '"]')?.focus();
      returnAction.current = null;
    }
  }, [capturing]);

  const optionCount=(Object.keys({...draft,...value}) as (keyof PlayOptions)[]).filter(key=>
    key!=='lockedManualSkills' && (draft[key]??false)!==(value[key]??false)).length;
  const keyCount=(Object.keys(keys) as Action[]).filter(action=>keys[action]!==keybindings[action]).length;
  const changed=optionCount+keyCount>0;
  const changes=[optionCount && optionCount+' 项偏好',keyCount && keyCount+' 个键位'].filter(Boolean).join('、');
  const apply = () => {
    if (!changed || onApply(normalizePlayOptions(draft), keys)) cancel();
    else setFailed(true);
  };
  const close = () => capturing ? setCapturing(null) : cancel();
  const toggle = (key: typeof toggles[number][0] | 'mute', label: string) => (
    <label className="option-switch" key={key}>
      <input type="checkbox" checked={!!draft[key]} onChange={e => setDraft({...draft, [key]: e.target.checked})}/>
      <span>{label}</span>
    </label>
  );
  return <MenuLayer name="settings" title="游戏设置" onClose={close}>
    <section className="menu-window play-settings" aria-label="战斗偏好">
      <div className="menu-title">
        <MenuIcon name="settings" size={22}/><h2>游戏设置</h2>
        <span>{firstCharacter ? '创建角色后保存到本机' : '本机账号 · 所有角色共用'}</span>
        <button type="button" aria-label="关闭设置" className="menu-close" onClick={close}><MenuIcon name="close"/></button>
      </div>
      <div className="settings-layout">
        <nav className="settings-subtabs" role="tablist" aria-label="设置分类" aria-orientation="vertical" data-menu-tabs>
          {(Object.keys(sections) as SettingsSection[]).map(id => (
            <button key={id} type="button" role="tab" id={'settings-' + id} aria-controls="settings-pane"
              data-default-focus={initialSection !== 'general' && id === initialSection || undefined}
              aria-selected={section === id} onClick={() => {setCapturing(null); setSection(id);}}>
              <MenuIcon name={id}/>{sections[id]}
            </button>
          ))}
          <span>V{diagnosticsSummary.rules}　·　{APP_VERSION_TAG}</span>
        </nav>
        <div className="settings-body" ref={body} role="tabpanel" id="settings-pane" aria-labelledby={'settings-' + section}>
          {section === 'general' && <>
            <div className="option-header"><h3>音量</h3>{toggle('mute','静音')}</div>
            <div className="option-sliders" data-muted={draft.mute}>
              {([['effects','招式音量'],['alerts','危险预警'],['music','背景音乐']] as const).map(([key,label]) =>
                <label key={key}>{label}
                  <input type="range" min={0} max={100} step={5} value={draft[key]}
                    data-default-focus={key === 'effects' || undefined}
                    onChange={e => setDraft({...draft,[key]:Number(e.target.value)})}/>
                  <output>{draft[key]}%</output>
                </label>)}
            </div>
            <div className="option-header preset-head">
              <h3>战斗画面</h3>
              <div className="btn-row">
                <button className="tide-btn" type="button" onClick={()=>setDraft({...draft,reduceShake:true,simplifiedEffects:true,cinematics:false})}>减少动态效果</button>
                <button className="tide-btn" type="button" onClick={()=>setDraft({...draft,highContrast:true,guidance:true,compactHud:false})}>突出战斗提示</button>
              </div>
            </div>
            <div className="play-toggles">{toggles.map(([key,label]) => toggle(key,label))}</div>
            <p className="option-caption">{draft.compactHud?'紧凑栏隐藏基础招式和手搓指令，保留技能名、按键、冷却和状态。':'完整栏显示基础招式和手搓指令。'}{draft.showRunClock?'出征时显示战斗用时。':''}</p>
            <label className="option-select">职业与技能名称展示
              <select className="tide-select" value={draft.displayTitleMode ?? 'dual'}
                onChange={e => setDraft({...draft, displayTitleMode:e.target.value as PlayOptions['displayTitleMode']})}>
                <option value="dual">{caption("远航原名与流派别名")}</option>
                <option value="voyage">远航原名</option>
                <option value="classic_alias">{caption("流派别名")}</option>
              </select>
            </label>
            <button type="button" className="option-reset" onClick={() =>
              setDraft({...DEFAULT_PLAY_OPTIONS, lockedManualSkills:value.lockedManualSkills})}>还原常规设置</button>
          </>}
          {section === 'controls' && <BindingEditor keys={keys} onChange={setKeys} capturing={capturing}
            onCapture={setCapturing} controller={controller} rules={diagnosticsSummary.rules}/>}
          {section === 'display' && <div className="settings-display-pane">
            <h3>窗口显示</h3>
            {isNativeDesktop ? <>
              <div className="btn-row" role="group" aria-label="窗口显示模式">
                {([['windowed','窗口'], ['borderless','无边框'], ['fullscreen','全屏']] as const).map(([mode,label]) =>
                  <button key={mode} type="button" className="tide-btn" aria-pressed={displayMode === mode}
                    disabled={displayBusy}
                    onClick={async () => {
                      if(displayBusy)return;
                      setDisplayBusy(true);
                      try {setHostNotice(await onChangeDisplayMode(mode));}
                      catch {setHostNotice('窗口切换失败，请再试一次。');}
                      finally {setDisplayBusy(false);}
                    }}>{label}</button>)}
              </div>
              <p>切换立即生效，取消其他设置时仍会保留。<kbd>F11</kbd> 切换全屏，<kbd>Alt + Enter</kbd> 切换窗口与无边框。</p>
              <h3>本机存档</h3><p>便携版与安装版共用本机存档。备份时请复制整个存档目录。</p>
              <button type="button" className="tide-btn active" onClick={async () => setHostNotice(await onOpenSavesDir())}>打开本机存档目录</button>
              {hostNotice && <p role="status">{hostNotice}</p>}
            </> : <>
              <p>浏览器版使用 <kbd>F11</kbd> 进入或退出全屏。游戏会随窗口大小缩放，保持 16∶9 战斗视野。</p>
              <h3>浏览器存档</h3><p>角色保存在当前浏览器和网址下。更换浏览器、网址或端口后，进度相互独立。</p>
              <p>Windows 桌面版可在此切换无边框窗口、打开本机存档目录。</p>
            </>}
          </div>}
          {section === 'diagnostics' && <DiagnosticsPanel info={diagnosticsSummary}/>}
        </div>
      </div>
      <footer className="menu-footer">
        <span role="status" data-changed={changed}>{failed ? '保存失败，请重试' : changed ? changes+' 尚未应用' :
          controller ? (controller === 'dual' ? 'L1 / R1 切页　○ 返回' : 'LB / RB 切页　B 返回') : 'Esc 返回'}</span>
        <button type="button" className="tide-btn" data-gamepad-back onClick={close}>取消</button>
        <button type="button" className="tide-btn primary" disabled={!!capturing} onClick={apply}>应用偏好</button>
      </footer>
    </section>
  </MenuLayer>;
}
