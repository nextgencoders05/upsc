import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';

// Uses relative base './' by default so the built dist/ folder works seamlessly
// on both GitHub Pages (https://<username>.github.io/<repo>/) and Cloudflare Pages (/).
export default defineConfig({
  base: './',
  plugins: [
    // GitHub Pages serves the compiled index at the repository root.
    // Dev and production builds always start with the TypeScript entry.
    {
      name: 'source-index',
      transformIndexHtml: {
        order: 'pre',
        handler: () => readFileSync('index.source.html', 'utf8'),
      },
    },
    react(),
  ],
  server: {
    port: 5173,
    open: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
