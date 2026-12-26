import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('./games', import.meta.url));

// Every folder in games/ with an index.html becomes a page of its own.
const pages = readdirSync(root)
  .map(name => `${root}/${name}/index.html`)
  .filter(page => existsSync(page));

export default defineConfig({
  root,
  // Relative asset URLs, so the built site works from any folder or link.
  base: './',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rolldownOptions: { input: [`${root}/index.html`, ...pages] },
  },
});
