// Photographs the branches of scanned trees for the game: src/view/branches.webp
// node tools/make-branches.mjs <folder with the glTF files (2k) of fir_sapling_medium and pine_sapling_small from polyhaven.com>
// Then open the page it names in a browser. It writes the picture and ends.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const [raw] = process.argv.slice(2);
const here = fileURLToPath(new URL('.', import.meta.url));
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.jpg': 'image/jpeg', '.png': 'image/png' };
const from = { raw, three: join(here, '../../../node_modules/three'), tools: here };
createServer((ask, answer) => {
  if (ask.method === 'POST') {
    const parts = [];
    ask.on('data', part => parts.push(part)).on('end', () => {
      const picture = Buffer.concat(parts);
      writeFileSync(join(here, '../src/view/branches.webp'), picture);
      answer.end('done');
      console.log(`${Math.round(picture.length / 1024)} kB`);
      setTimeout(() => process.exit(), 200);
    });
    return;
  }
  const [, place, ...rest] = normalize(new URL(ask.url, 'http://x').pathname).split('/');
  try {
    const file = join(from[place], ...rest);
    const data = readFileSync(file);
    answer.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data);
  } catch {
    answer.writeHead(404).end();
  }
}).listen(5391, '127.0.0.1', () => console.log('http://127.0.0.1:5391/tools/make-branches.html'));
