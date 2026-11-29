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
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.js'],
  },
})
