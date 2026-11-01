import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' makes the built assets use relative paths so the site works
// when deployed to a GitHub Pages subpath (e.g. /Impasto/).
export default defineConfig({
  base: './',
  plugins: [react()],
  // Allow the sandbox's proxied preview host (e.g. 4173-<id>.e2b.app) so the
  // live preview loads. localhost/IPv4 are always allowed by Vite.
  server: {
    allowedHosts: ['.e2b.app'],
  },
  preview: {
    allowedHosts: ['.e2b.app'],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
});
