import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Reads a resolved colour from the generated token CSS so the manifest never holds a hand-typed hex. */
function tokenColour(name: string): string {
  const css = readFileSync(fileURLToPath(new URL('../../packages/ui/src/styles/tokens.generated.css', import.meta.url)), 'utf8');
  const root = css.slice(0, css.indexOf('[data-theme'));
  const resolve = (value: string, depth = 0): string => {
    const ref = /^var\(--([\w-]+)\)$/.exec(value);
    if (!ref) return value;
    const next = new RegExp(`--${ref[1]}:\\s*([^;]+);`).exec(root);
    if (!next || depth > 8) throw new Error(`cannot resolve ${value}`);
    return resolve(next[1].trim(), depth + 1);
  };
  const m = new RegExp(`--barrow-color-${name}:\\s*([^;]+);`).exec(root);
  if (!m) throw new Error(`token --barrow-color-${name} not found`);
  return resolve(m[1].trim());
}

/** PWA bits: manifest generated from tokens, and the module service worker served at /sw.js in dev (built to sw.js in prod). */
function pwa(): Plugin {
  const manifest = () =>
    JSON.stringify(
      {
        name: 'Barrow',
        short_name: 'Barrow',
        description: 'Notes, issues, news and chat for your building site.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        lang: 'en',
        background_color: tokenColour('surface-page'),
        theme_color: tokenColour('surface-page'),
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      null,
      2,
    );
  return {
    name: 'barrow-pwa',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'theme-color', content: tokenColour('surface-page') }, injectTo: 'head' }],
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url === '/manifest.webmanifest') {
          res.setHeader('content-type', 'application/manifest+json');
          res.end(manifest());
        } else if (req.url === '/sw.js') {
          const r = await server.transformRequest('/src/sw.ts');
          res.setHeader('content-type', 'text/javascript');
          res.setHeader('cache-control', 'no-cache');
          res.end(r?.code ?? '');
        } else next();
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest() });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pwa()],
  server: { port: 6720, strictPort: true },
  preview: { port: 6720, strictPort: true },
  build: {
    rollupOptions: {
      input: { main: 'index.html', sw: 'src/sw.ts' },
      output: { entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
});
