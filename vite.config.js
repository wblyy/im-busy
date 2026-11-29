import { defineConfig } from 'vite'

export default defineConfig({
  // Deployed under https://wblyy.github.io/im-busy/ — every asset URL is relative
  // to this base, including the service worker scope.
  base: process.env.VITE_BASE ?? '/im-busy/',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
  },
  server: {
    // `npm run dev` talks to server/mock.mjs so the generate flow works locally
    // without any provider key.
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.js'],
  },
})
