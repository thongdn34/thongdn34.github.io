import { defineConfig } from 'vite';

export default defineConfig({
  // Three.js is one lazy chunk, loaded after the page text.
  build: { chunkSizeWarningLimit: 700 },
});
