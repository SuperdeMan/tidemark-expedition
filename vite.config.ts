import { defineConfig } from 'vite';
import overrides from './data/name-overrides.json';

import react from '@vitejs/plugin-react';
import path from 'node:path';

// Only ship the default display dictionary.
if (JSON.stringify(overrides) !== '{}') throw Error('Public name overrides must be empty');

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@core': path.resolve(__dirname, 'src/core'),
      '@platform': path.resolve(__dirname, 'src/platform'),
      '@render': path.resolve(__dirname, 'src/render'),
      '@ui': path.resolve(__dirname, 'src/ui'),
      '@data': path.resolve(__dirname, 'data'),
    },
  },
  server: {
    port: 1422,
    strictPort: true,
    // Native builds and isolated WebView profiles change thousands of files during QA.
    // Keep the live game watching its source and assets, not generated playtest data.
    watch: {
      ignored: ['**/src-tauri/target/**', '**/docs/qa/**', '**/scripts/art/sources/**', '**/saves/**'],
    },
  },
  clearScreen: false,
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 620,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/pixi.js/lib/unsafe-eval/')) return 'vendor-pixi-static';
          if (id.includes('node_modules/pixi.js')) return 'vendor-pixi';
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) return 'vendor-react';
          if (id.includes('node_modules/zod')) return 'vendor-zod';
          if (/\/src\/render\/(voyageMotion|techniqueArt|apparitionScore|apparitionArt|castScore|castArt|silhouettes|equipmentInlays|vfxCatalog|enemyMotion|frameStats)\.ts$/.test(id)) return 'stage-art';
          if (/\/src\/core\/(classTechniques|skillRhythm|awakeningFlow|fieldDevices|drillProgress|discipline|weaponCombat|handCombat|hitboxStudio|gatherKick|tempest|giantGauntlet|schema|input)\.ts$/.test(id)) return 'combat-actions';
          if (/\/src\/core\/(skillForms|sideRoutes|voyages|journeyBook|combatChoices|encounterPatterns|expeditionGear|gearSources|workshop|physics|types|enemyFeedback|padActions|combatTiming|commands|skillOptions)\.ts$/.test(id)) return 'combat-actions';
          if (id.includes('/data/skills/t0-extended-classes.json')) return 'data-skills-t0';
          if (id.includes('/data/skills/t1-t2-expansion-classes.json')) return 'data-skills-exp';
          // Both gameplay and rendering import the same leaf lookup. Do not make the
          // UI entry eagerly start the combat chunk before its runtime dependencies.
          if (id.endsWith('/src/core/displayNames.ts') || id.endsWith('/src/core/legacyNamingRules.ts')) return 'data-world';
          if (id.includes('/data/')) return 'data-world';
          return undefined;
        },
      },
    },
  },
});
