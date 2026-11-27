import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

function appMetadataPlugin(base: string, marineMode: boolean) {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const app = marineMode ? {
    name: '一阳生',
    shortName: '一阳生',
    description: '一阳生科研工作台',
    theme: '#070b12',
  } : {
    name: 'DOHO',
    shortName: 'DOHO',
    description: '乐伴伴 - 战略诊断引擎',
    theme: '#111214',
  };
  const icons = marineMode ? {
    icon180: 'marine-icon-180.png',
    icon192: 'marine-icon-192.png',
    icon512: 'marine-icon-512.png',
  } : {
    icon180: 'icon-180.png',
    icon192: 'icon-192.png',
    icon512: 'icon-512.png',
  };

  return {
    name: 'app-metadata',
    transformIndexHtml(html: string) {
      const marineSplash = `
    <style>html,body{margin:0;min-height:100%;background:${app.theme};color:#dbeafe}#boot-splash{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:${app.theme};font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",sans-serif;transition:opacity .24s ease}#boot-splash .boot-card{display:grid;gap:10px;min-width:220px;text-align:center}#boot-splash .boot-mark{margin:0 auto;width:34px;height:34px;border:2px solid rgba(103,232,249,.25);border-top-color:#67e8f9;border-radius:50%;animation:marine-boot-spin .8s linear infinite}#boot-splash .boot-title{font-size:14px;letter-spacing:.12em;color:#e0f2fe}#boot-splash .boot-caption{font-size:11px;color:#64748b}@keyframes marine-boot-spin{to{transform:rotate(360deg)}}</style>
    <div id="boot-splash" role="status" aria-live="polite"><div class="boot-card"><div class="boot-mark" aria-hidden="true"></div><div class="boot-title">${app.name}</div><div class="boot-caption">正在加载科研工作台</div></div></div>`;
      const dismiss = marineMode ? `<script>(()=>{const s=document.getElementById("boot-splash"),r=document.getElementById("root");if(!s||!r)return;const h=()=>{if(s.dataset.hidden)return;s.dataset.hidden="1";s.style.opacity="0";setTimeout(()=>s.remove(),260)};new MutationObserver(()=>r.childElementCount&&h()).observe(r,{childList:true})})();</script>` : '';
      return html
        .replaceAll('__APP_BASE__', normalizedBase)
        .replaceAll('__APP_THEME_COLOR__', app.theme)
        .replaceAll('__APP_NAME__', app.name)
        .replaceAll('__APP_ICON_180__', icons.icon180)
        .replaceAll('__APP_ICON_192__', icons.icon192)
        .replace('<!-- __MARINE_BOOT_SPLASH__ -->', marineMode ? marineSplash : '')
        .replace('<!-- __MARINE_BOOT_DISMISS__ -->', dismiss);
    },
    writeBundle(outputOptions: {dir?: string}) {
      const outDir = outputOptions.dir || path.resolve('dist');
      const version = marineMode ? 'marine-agent-shell-v20261108-viewer' : 'doho-shell-v20261029-1';
      const manifest = {
        name: app.name,
        short_name: app.shortName,
        description: app.description,
        lang: 'zh-CN',
        id: normalizedBase,
        start_url: normalizedBase,
        scope: normalizedBase,
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        background_color: app.theme,
        theme_color: app.theme,
        icons: [
          {src: `${normalizedBase}${icons.icon192}`, sizes: '192x192', type: 'image/png', purpose: 'any maskable'},
          {src: `${normalizedBase}${icons.icon512}`, sizes: '512x512', type: 'image/png', purpose: 'any maskable'},
        ],
        orientation: 'any',
      };
      const serviceWorker = `const CACHE = ${JSON.stringify(version)};\nself.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', (event) => { event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith(${JSON.stringify(marineMode ? 'marine-agent-shell-' : 'doho-shell-' )}) && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())); });\nself.addEventListener('fetch', (event) => { const url = new URL(event.request.url); if (event.request.method === 'GET' && url.origin === self.location.origin) { const staticAsset = ${JSON.stringify(marineMode)} && url.pathname.startsWith(${JSON.stringify(normalizedBase + 'assets/')}) && /-[A-Za-z0-9_-]{6,}\\.(js|css|woff2)$/.test(url.pathname); event.respondWith(staticAsset ? caches.open(CACHE).then(async cache => { const hit = await cache.match(event.request); if (hit) return hit; const response = await fetch(event.request); if (response.ok) await cache.put(event.request, response.clone()).catch(() => {}); return response; }).catch(() => fetch(event.request)) : fetch(event.request, { cache: 'no-store' })); } });\n`;
      fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
      fs.writeFileSync(path.join(outDir, 'sw.js'), serviceWorker);
    },
  };
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  const base = env.VITE_BASE_PATH || '/doho/';
  const marineMode = env.VITE_MARINE_MODE === 'true';
  return {
    // The same bundle is published under the legacy /doho/ route and the
    // marine-agent route. Keep API paths explicit while allowing static
    // assets to resolve from whichever entry point is being built.
    base,
    plugins: [react(), tailwindcss(), appMetadataPlugin(base, marineMode)],
    define: {
      'process.env.DEEPSEEK_API_KEY': JSON.stringify(env.DEEPSEEK_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8002',
          changeOrigin: true,
        },
        '/zhanlue/ws/asr': {
          target: 'ws://150.158.53.182',
          rewrite: () => '/ws/meeting-asr',
          changeOrigin: true,
          ws: true,
        },
      }
    },
    build: {
      rollupOptions: {
        input: marineMode ? [path.resolve("index.html"), path.resolve("refold-viewer.html")] : path.resolve("index.html"),
        output: {
          // Keep shared React/runtime code in the entry chunk so the 3D
          // Mol* bundle stays lazy until the structure viewer is opened.
          onlyExplicitManualChunks: true,
          manualChunks(id) {
            if (id.includes('/node_modules/.pnpm/molstar@') || id.includes('/node_modules/molstar/')) {
              return 'molstar';
            }
            return undefined;
          },
        },
      },
    },
  };
});
