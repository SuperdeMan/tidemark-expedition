import type {Application} from 'pixi.js';
import {WORLD_HEIGHT, WORLD_WIDTH} from '@core/physics';

// CSS fits the visible rectangle. Only change the resolution of Pixi's
// backing buffer, never its logical screen or the simulation camera.
export function stageResolution(host: HTMLElement) {
  const rect = host.getBoundingClientRect();
  const scale = Math.min(rect.width / WORLD_WIDTH, rect.height / WORLD_HEIGHT);
  // Quarter steps keep exact 16:9 pixels without reallocating on every drag.
  return Math.min(2, Math.max(1, Math.ceil(scale * (window.devicePixelRatio || 1) * 4) / 4));
}

export function mountStage(host: HTMLElement, app: Application) {
  host.replaceChildren(app.canvas);
  const resize = () => {
    const resolution = stageResolution(host);
    if (app.renderer.resolution !== resolution) app.renderer.resize(WORLD_WIDTH, WORLD_HEIGHT, resolution);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  window.addEventListener('resize', resize);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', resize);
  };
}
