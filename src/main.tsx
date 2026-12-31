import React from 'react';
import ReactDOM from 'react-dom/client';
// Pixi's prewritten uniform/particle uploaders work with the desktop shell's script-src 'self'.
import 'pixi.js/unsafe-eval';
import { Assets } from 'pixi.js';
import { App } from '@ui/App';
import { APP_WINDOW_TITLE } from '@ui/surfaceNames';

document.title = APP_WINDOW_TITLE;

// Decode local WebP via createImageBitmap on the main context. A blob worker is disallowed by Tauri's CSP.
Assets.setPreferences({ preferWorkers: false });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
