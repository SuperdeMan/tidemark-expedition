import type { LbPressOwnership } from './input';
import { CURRENT_WEAPON_RULES, type WeaponRules } from './types';

// Standard Gamepad button indices. The trigger must precede or coincide with the action.
export const utilityKeys = {1:2,2:3,3:0,4:1,5:12,doll:14,assist:15} as const;
export type UtilityAction=keyof typeof utilityKeys;
type Button={pressed:boolean;value:number};
export function utilityHeld(buttons:readonly Button[]){
  return !!buttons[7]?.pressed || (buttons[7]?.value??0)>.4;
}

// The menu's input clock can observe a whole tap between two animation frames.
export const GAMEPAD_START_CHANGE='tidemark-gamepad-start-change';

export class PadActions {
  private device='';
  private held=new Set<number>();
  private lbPressOwnership: LbPressOwnership = 'none';

  public getLbPressOwnership(): LbPressOwnership {
    return this.lbPressOwnership;
  }

  public reset(): void {
    this.device = '';
    this.held.clear();
    this.lbPressOwnership = 'none';
  }

  /** Share the frame's Start latch. Never arm a new device on a held
   * button, or sample consumables, weapon swap and skill edges off-tick. */
  sampleStart(device:string,down:boolean):boolean {
    if(!device || device!==this.device)return false;
    const wasDown=this.held.has(9);
    if(down)this.held.add(9);
    else this.held.delete(9);
    return down&&!wasDown;
  }

  poll(device:string,buttons:readonly Button[],blocked:boolean,weaponRules:WeaponRules=CURRENT_WEAPON_RULES) {
    if (device !== this.device) {
      this.lbPressOwnership = 'none';
    }
    const pressed=new Set(buttons.flatMap((b,i)=>b.pressed?[i]:[]));
    const edge=(button:number)=>device===this.device && pressed.has(button) && !this.held.has(button);
    const pause=this.sampleStart(device,pressed.has(9));
    const utility=utilityHeld(buttons);
    const key=utility ? Object.entries(utilityKeys).find(([,button])=>edge(button))?.[0] : undefined;
    // C3-17 & C4-35: RT + D-Pad Down (button 13) -> Tactical Wheel; Right Stick Click (button 11) -> Weapon Swap (F2).
    const tacticalWheel = utility && edge(13);
    const weaponSwap = !utility && edge(11);

    let reset = false;
    let hotbarPageToggle = false;
    if (weaponRules >= 36) {
      // WS-1 / ADR-1: Single-ownership latch from LB rising edge until full physical release.
      // Pressing RT+LB latches 'reset_chord'; releasing RT before LB NEVER flips into hotbarPageToggle!
      const lbHeld = pressed.has(4);
      const rbHeld = pressed.has(5);
      const ltHeld = pressed.has(6) || (buttons[6]?.value ?? 0) > 0.4;
      const lbEdge = edge(4);
      if (!lbHeld) {
        this.lbPressOwnership = 'none';
      } else if (lbEdge) {
        if (utility) {
          this.lbPressOwnership = 'reset_chord';
        } else if (!rbHeld && !ltHeld) {
          this.lbPressOwnership = 'hotbar_toggle';
        } else {
          this.lbPressOwnership = 'none';
        }
      }
      reset = lbEdge && this.lbPressOwnership === 'reset_chord';
      hotbarPageToggle = lbEdge && this.lbPressOwnership === 'hotbar_toggle';
    } else {
      reset = !utility && edge(4);
    }

    this.device=device;
    this.held=pressed;
    // Read edges even while paused/saving, so resuming never spends a second item.
    return {
      pause,
      reset:!blocked&&!pause&&reset,
      hotbarPageToggle:!blocked&&!pause&&hotbarPageToggle,
      action:!blocked&&!pause?key:undefined,
      tacticalWheel:!blocked&&!pause&&tacticalWheel,
      weaponSwap:!blocked&&!pause&&weaponSwap,
    };
  }
}
