import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { blog, generateBlog } from './scripts/blog.ts';

// One page per design. "/" is the Garden design and picks which one to show.
const pages = ['', 'swiss/', 'sandbox/', 'bento/', 'spatial/'];

export default defineConfig(async ({ command }) => {
  // The blog's pages are written from posts/ into blog/ first. Drafts show only in `npm run dev`.
  const generated = await generateBlog({ drafts: command === 'serve' });

  return {
    plugins: [blog(() => generated.rss)],
    build: {
      // Three.js is one chunk shared by all designs.
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        input: [
          ...pages.map((page) => fileURLToPath(new URL(`./${page}index.html`, import.meta.url))),
          ...generated.pages,
        ],
      },
    },
  };
});
