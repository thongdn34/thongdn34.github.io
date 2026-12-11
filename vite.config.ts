import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// One page per design. "/" is the Garden design and picks which one to show.
const pages = ['', 'swiss/', 'sandbox/', 'bento/', 'spatial/'];

export default defineConfig({
  build: {
    // Three.js is one chunk shared by all designs.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      input: pages.map((page) => fileURLToPath(new URL(`./${page}index.html`, import.meta.url))),
    },
  },
});
