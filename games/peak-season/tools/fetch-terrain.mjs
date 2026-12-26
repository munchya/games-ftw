/*
 * Downloads real elevation data once and writes the small height files the game ships with.
 * Run from the repository root: node games/peak-season/tools/fetch-terrain.mjs
 *
 * Output: 256 x 256 heights, row by row from the north-west corner, as little-endian
 * 16-bit numbers in tenths of a meter.
 */
import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

import { OUT, PLACES, SIDE, TILE, ZOOM } from './places.mjs';

/** Decodes the 8-bit RGB or RGBA PNG files the tile service sends. */
function decodePng(file) {
  const data = [];
  let width = 0;
  let height = 0;
  let channels = 3;
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = body[9] === 6 ? 4 : 3;
    }
    if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const left = x >= channels ? out[i - channels] : 0;
      const up = y ? out[i - stride] : 0;
      const corner = x >= channels && y ? out[i - stride - channels] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [a, b, c] = [left, up, corner].map(v => Math.abs(p - v));
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[i] = raw[y * (stride + 1) + 1 + x] + guess;
    }
  }
  return { channels, out };
}

/** Averages each point with its neighbors, so slope colors are not speckled. */
function smooth(heights, side) {
  const out = new Float32Array(heights.length);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      let sum = 0;
      let weight = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= side || yy >= side) continue;
          const w = (2 - Math.abs(dx)) * (2 - Math.abs(dy));
          sum += heights[yy * side + xx] * w;
          weight += w;
        }
      }
      out[y * side + x] = sum / weight;
    }
  }
  return out;
}

for (const [name, { left, top, size }] of Object.entries(PLACES)) {
  const heights = new Float32Array(SIDE * SIDE);
  const sources = new Set();
  const range = from => Array.from({ length: Math.floor((from + SIDE - 1) / TILE) - Math.floor(from / TILE) + 1 }, (_, i) => Math.floor(from / TILE) + i);
  await Promise.all(
    range(top).flatMap(ty => range(left).map(async tx => {
      const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${tx}/${ty}.png`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} for ${url}`);
      for (const source of (response.headers.get('x-amz-meta-x-imagery-sources') ?? 'unknown').split(',')) {
        sources.add(source.trim().split('/')[0]);
      }
      const { channels, out } = decodePng(Buffer.from(await response.arrayBuffer()));
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const [col, row] = [tx * TILE + x - left, ty * TILE + y - top];
          if (col < 0 || row < 0 || col >= SIDE || row >= SIDE) continue;
          const at = (y * TILE + x) * channels;
          heights[row * SIDE + col] = out[at] * 256 + out[at + 1] + out[at + 2] / 256 - 32768;
        }
      }
    })),
  );
  const fine = smooth(smooth(heights, SIDE), SIDE);
  const file = Buffer.alloc(OUT * OUT * 2);
  for (let y = 0; y < OUT; y++) {
    for (let x = 0; x < OUT; x++) {
      // The middle of each 2 x 2 block.
      const i = y * 2 * SIDE + x * 2;
      const height = (fine[i] + fine[i + 1] + fine[i + SIDE] + fine[i + SIDE + 1]) / 4;
      file.writeUInt16LE(Math.round(Math.max(0, height) * 10), (y * OUT + x) * 2);
    }
  }
  writeFileSync(new URL(`../src/data/terrain/${name}.bin`, import.meta.url), file);
  console.log(name, `${Math.round(size)} m wide, sources: ${[...sources].join(', ')}`);
}
