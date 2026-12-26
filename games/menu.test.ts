import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('links every game from the menu', () => {
  const here = import.meta.dirname;
  const games = readdirSync(here).filter(name => existsSync(`${here}/${name}/index.html`));
  const menu = readFileSync(`${here}/index.html`, 'utf8');
  const links = [...menu.matchAll(/href="\.\/([^"/]+)\/"/g)].map(match => match[1]);
  expect(games).not.toEqual([]);
  expect(links.sort()).toEqual(games.sort());
});
