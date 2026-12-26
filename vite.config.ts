import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import pkg from './package.json' with { type: 'json' };

// The version and time come from the commit, not the build moment: the same code gives the same files.
function git(cmd: string, fallback: string): string {
  try {
    return execSync(`git ${cmd}`, { encoding: 'utf8' }).trim();
  } catch {
    return fallback;
  }
}
const commit = git('rev-parse --short HEAD', 'dev');
const commitTime = git('log -1 --format=%cI', new Date().toISOString());

export default defineConfig({
  base: '/calendar-app/',
  define: {
    __APP_VERSION__: JSON.stringify(`${pkg.version} · ${commit}`),
    __BUILD_TIME__: JSON.stringify(commitTime),
  },
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'calendar-app',
        short_name: 'calendar-app',
        description: 'Календарь и задачи',
        lang: 'ru',
        display: 'standalone',
        // On a computer (Chrome, Edge) the app's own bar takes the place of the window's title bar.
        display_override: ['window-controls-overlay'],
        start_url: '/calendar-app/',
        scope: '/calendar-app/',
        background_color: '#f6f5f2',
        theme_color: '#f6f5f2',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
        navigateFallback: 'index.html',
        // Showing reminders and opening them: public/push-sw.js.
        importScripts: ['push-sw.js'],
      },
    }),
  ],
});
