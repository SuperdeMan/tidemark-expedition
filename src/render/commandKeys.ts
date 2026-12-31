import type { RawInputState } from '@core/types';
import type { AccountKeybindings } from '@core/persistence';

const keys = ['left', 'right', 'up', 'down', 'attack', 'skillZ', 'jump', 'space'] as const;
const directions = 0b1111;

// A Set of keydowns loses a second tap between two 60 Hz samples. Keep the
// order of new direction edges, with a neutral sample between identical taps.
// The final direction and trigger can still share one sample. Held keys,
// quick slots and the gamepad continue to be polled normally.
export class CommandKeys {
  private readonly pending: number[] = [];
  private previous = 0;

  clear() {
    this.pending.length = 0;
    this.previous = 0;
  }

  press(code: string, binding: AccountKeybindings) {
    const i = keys.findIndex(key => binding[key] === code);
    if (i < 0) return;
    const bit = 1 << i;
    const q = this.pending;
    const last = q.at(-1) ?? 0;
    // A new keydown on a sampled key implies an intervening keyup.
    if ((last & bit) || (!q.length && (this.previous & bit))) {
      if (!q.length || last) q.push(0);
      q.push(bit);
    } else if (!q.length || (bit & directions) || (q.length === 1 && (this.previous & bit))) {
      q.push(bit);
    } else {
      q[q.length - 1] = last | bit;
    }
    // Avoid replaying a long burst of stale keystrokes after a stalled frame.
    if (q.length > 10) q.splice(0, q.length - 10);
  }

  sample(input: RawInputState) {
    const now = this.pending.shift() ?? 0;
    let future = 0;
    for (const mask of this.pending) future |= mask;
    this.previous = 0;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]!;
      const bit = 1 << i;
      if (now & bit) input[key] = true;
      else if (future & bit) input[key] = false;
      if (input[key]) this.previous |= bit;
    }
  }
}
