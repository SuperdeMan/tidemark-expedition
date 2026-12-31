import {createContext} from 'react';

export type SaveStateValue = 'ready' | 'busy' | 'failed' | 'closing';

// A showModal dialog escapes inert on its ancestors. Share the write lock with it explicitly.
export const SaveState = createContext<SaveStateValue>('ready');

/** Freeze active simulation and replay viewports while closing or showing a save/close failure dialog. */
export function isViewportFrozenSaveState(state: SaveStateValue): boolean {
  return state === 'closing' || state === 'failed';
}
