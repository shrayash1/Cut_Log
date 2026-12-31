import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Modes: production = website and PWA, native = the Android bundle, demo = the self-contained preview, artifact = the claude.ai artifact.
export default defineConfig(({ mode }) => {
  // both run as an artifact page: no server, no browser database
  const page = mode === 'demo' || mode === 'artifact'
  return {
  base: mode === 'production' ? '/' : './',
  define: page ? { 'import.meta.env.VITE_SUPABASE_URL': '""' } : {},
  // the preview must work where the browser blocks IndexedDB, so it keeps everything in memory
  resolve: { alias: page ? [{ find: /^\.\/idb$/, replacement: fileURLToPath(new URL('./src/data/idb.demo.ts', import.meta.url)) }] : [] },
  build: {
    outDir: page ? `dist-${mode}` : 'dist', target: 'es2022',
    // the food table is one large data file of its own, loaded only when a food is looked up
    chunkSizeWarningLimit: 650,
    // plain file names, so updating the preview replaces its files instead of piling up new ones
    ...(page && { modulePreload: { polyfill: false }, rollupOptions: { output: { entryFileNames: 'assets/[name].js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]' } } }),
  },
  plugins: [
    react(), tailwind(),
    VitePWA({
      disable: mode !== 'production',
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'icon-192.png'],
      manifest: {
        name: 'Cut Log', short_name: 'Cut Log', description: 'Photo food diary with calories, macros and weight.', id: '/', start_url: '/', display: 'standalone',
        background_color: '#000000', theme_color: '#000000', categories: ['health', 'food'],
        icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
        shortcuts: [{ name: 'Scan a meal', url: '/#scan' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], navigateFallback: '/index.html', importScripts: ['sw-sync.js'], cleanupOutdatedCaches: true },
    }),
  ],
}
})
