import { createContext } from 'react';
import type { ActionSoundPlayer } from '@render/actionSounds';
import type { SharedAudioMixer } from '@render/audioMixer';
import type { MusicDirector } from '@render/musicDirector';

export interface AppAudioContextValue {
  mixer: SharedAudioMixer | null;
  music: MusicDirector | null;
  actions: ActionSoundPlayer | null;
}

export const AppAudioContext = createContext<AppAudioContextValue>({
  mixer: null,
  music: null,
  actions: null,
});
