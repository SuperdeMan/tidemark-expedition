import type {Application,Shader} from 'pixi.js';

/**
 * Pixi 8.23's WebGL back buffer creates its own presentation shader even when
 * the back buffer is disabled. Its destroy() releases the target texture but
 * leaves the shader's BindGroup listening on Texture.WHITE.source.
 * Release only that renderer-owned shader, never the shared texture or handlers
 * belonging to another viewport. Other renderers may not have this system.
 */
export function disposeViewport(app:Application) {
  const renderer=app.renderer as unknown as {backBuffer?:{_bigTriangleShader?:Shader}} | undefined;
  const presentation=renderer?.backBuffer?._bigTriangleShader;
  try {
    app.destroy({removeView:true},{children:true,texture:true,textureSource:false});
  } finally {
    if (presentation?.resources) presentation.destroy();
  }
}
