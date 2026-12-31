import { useContext, useRef, type ReactNode } from 'react';
import { MenuLayer } from './MenuLayer';
import { MenuIcon } from './MenuIcon';
import { SaveState } from './SaveState';

export interface Decision {
  title: string;
  message: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  apply: () => void;
  alternative?: { label: string; apply: () => void };
}

/** Confirmation is only used when leaving progress or consuming a non-refundable item. */
export function DecisionDialog({ decision, close }: { decision:Decision; close:()=>void }) {
  const busy = useContext(SaveState) !== 'ready';
  const acted = useRef(false);
  const perform = (apply:()=>void) => {
    if (busy || acted.current) return;
    acted.current = true;
    close();
    apply();
  };
  return <MenuLayer name="decision" title={decision.title} onClose={close}>
    <section className="menu-window decision-window">
      <div className="menu-title">
        <MenuIcon name="route"/><h2>{decision.title}</h2>
        <button className="menu-close" aria-label="关闭确认" onClick={close}><MenuIcon name="close"/></button>
      </div>
      <div className="decision-copy">{decision.message}</div>
      <footer className="menu-footer">
        <button type="button" className="tide-btn" data-default-focus data-gamepad-back onClick={close}>{decision.cancel ?? '取消'}</button>
        {decision.alternative && <button type="button" disabled={busy} className="tide-btn active"
          onClick={()=>perform(decision.alternative!.apply)}>{decision.alternative.label}</button>}
        <button type="button" disabled={busy} className={'tide-btn ' + (decision.danger?'danger':'primary')}
          onClick={()=>perform(decision.apply)}>{decision.confirm}</button>
      </footer>
    </section>
  </MenuLayer>;
}
