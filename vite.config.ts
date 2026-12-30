import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('./games', import.meta.url));

// Every folder in games/ with an index.html becomes a page of its own.
const pages = readdirSync(root)
  .map(name => `${root}/${name}/index.html`)
  .filter(page => existsSync(page));

/** Editing one game reloads only that game, not the others someone may be playing. */
const reloadOneGame: Plugin = {
  name: 'reload-one-game',
  hotUpdate({ file }) {
    const [game, inside] = file.startsWith(`${root}/`) ? file.slice(root.length + 1).split(/\/(.*)/s) : [];
    if (!inside || file.endsWith('.css') || !existsSync(`${root}/${game}/index.html`)) return;
    if (!inside.startsWith('tests/')) this.environment.hot.send({ type: 'full-reload', path: `/${game}/index.html` });
    return [];
  },
};

export default defineConfig({
  root,
  plugins: [reloadOneGame],
  // Relative asset URLs, so the built site works from any folder or link.
  base: './',
  // Some tests play whole winters, which takes GitHub's machines a while.
  test: { testTimeout: 90_000 },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rolldownOptions: { input: [`${root}/index.html`, ...pages] },
  },
});
