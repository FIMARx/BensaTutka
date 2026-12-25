import { execSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { UNUSED_WEIGHTS, dropIconWeights } from './scripts/icon-weights.mjs';

function resolveBuildCommit(): string {
  const fromCi = process.env.GITHUB_SHA?.slice(0, 7);
  if (fromCi) return fromCi;
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

/** The oldest phones we support. `npm run check:build` looks for anything newer in the build. */
const OLDEST_BROWSERS = ['ios15.4', 'safari15.4', 'chrome105', 'firefox115'];

/** The start page names the station list, so it loads beside the app and the offline copy has it. */
const stationListEarly: Plugin = {
  name: 'station-list-early',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle }) {
      const list = Object.keys(bundle ?? {}).find((name) => name.includes('finlandStationsAll'));
      if (!list) throw new Error('The build has no file with the station list.');
      return [
        { tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${list}` }, injectTo: 'head' },
      ];
    },
  },
};

const smallerIcons: Plugin = {
  name: 'smaller-icons',
  apply: 'build',
  transform: {
    filter: { id: /@phosphor-icons[\\/]react[\\/]dist[\\/]defs[\\/]/ },
    handler: (code) => ({ code: dropIconWeights(code, UNUSED_WEIGHTS), map: null }),
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), smallerIcons, stationListEarly],
  define: {
    __APP_COMMIT__: JSON.stringify(resolveBuildCommit()),
    __APP_BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
  build: {
    target: OLDEST_BROWSERS,
    cssTarget: OLDEST_BROWSERS,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-maplibre', test: /node_modules[\\/]maplibre-gl/ },
            { name: 'vendor-leaflet', test: /node_modules[\\/]leaflet/ },
            { name: 'vendor-supabase', test: /node_modules[\\/]@supabase/ },
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
