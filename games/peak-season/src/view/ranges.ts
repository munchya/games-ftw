import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import type { MountainId } from '../data/mountains';

/** Lowest and highest line of the picture, as height by distance, and its rows. */
export const BOTTOM = -0.012;
export const TOP = 0.148;
export const ROWS = 192;
const COLUMNS = 3072;
/** Kilometers from the skier in which the far land lies. */
const [FROM, TO] = [17, 78];
const FITS = 0.1;
/** Heights are drawn larger than they are, which must not make every face too steep for snow. */
const SOFTER = 0.5;

interface Around {
  seed: number;
  /** Kilometers that the highest peaks rise above the skier's horizon, and the ground between them. */
  peaks: number;
  hills: number;
  /** 0 for old, round mountains, 1 for the sharp crests of young ones. */
  sharp: number;
  /** A volcano standing alone: its direction in radians, distance, height and radius in kilometers. */
  cone?: { at: number; away: number; high: number; wide: number };
}
/** What can be seen from each mountain. */
export const ALL: Record<MountainId, Around> = {
  kopaonik: { seed: 5, peaks: 4.3, hills: 0.5, sharp: 0.45 },
  stmoritz: { seed: 17, peaks: 7.4, hills: 0.75, sharp: 1 },
  arosa: { seed: 29, peaks: 6.8, hills: 0.8, sharp: 0.9 },
  // Mount Yotei stands across the valley from Niseko.
  niseko: { seed: 41, peaks: 3.2, hills: 0.45, sharp: 0.35, cone: { at: 0.6, away: 21, high: 2.5, wide: 7.5 } },
};

/** Noise without squares in it, from -1 to 1. */
function gradients(seed: number): (x: number, y: number) => number {
  const random = seeded(seed);
  const SIDE = 256;
  const lean = new Float32Array(SIDE * SIDE * 2);
  for (let i = 0; i < lean.length; i += 2) {
    const a = random() * Math.PI * 2;
    lean[i] = Math.cos(a) * 1.45;
    lean[i + 1] = Math.sin(a) * 1.45;
  }
  return (x, y) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const fx = x - ix;
    const fy = y - iy;
    const [x0, x1, y0, y1] = [ix & 255, (ix + 1) & 255, (iy & 255) << 8, ((iy + 1) & 255) << 8];
    const [a, b, c, d] = [(y0 | x0) << 1, (y0 | x1) << 1, (y1 | x0) << 1, (y1 | x1) << 1];
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const north = (lean[a] * fx + lean[a + 1] * fy) * (1 - u) + (lean[b] * (fx - 1) + lean[b + 1] * fy) * u;
    const south = (lean[c] * fx + lean[c + 1] * (fy - 1)) * (1 - u) + (lean[d] * (fx - 1) + lean[d + 1] * (fy - 1)) * u;
    return north * (1 - v) + south * v;
  };
}

/** The land around a mountain: how high it stands at a place, all in kilometers. */
function land({ seed, peaks, hills, sharp, cone }: Around): (x: number, z: number) => number {
  const noise = gradients(seed);
  const volcano = cone && { ...cone, x: Math.cos(cone.at) * cone.away, z: Math.sin(cone.at) * cone.away };
  return (x, z) => {
    // Mountains stand in groups, with valleys between them.
    const group = Math.min(1, Math.max(0, 0.52 + noise(x / 23, z / 23) * 0.95));
    // Bent, so that no crest runs straight.
    const bx = x + noise(x / 7.5 + 40, z / 7.5) * 2.6;
    const bz = z + noise(x / 7.5, z / 7.5 + 80) * 2.6;
    let [sum, part, wave, weight, most] = [0, 1, 15, 1, 0];
    for (let i = 0; i < 7; i++) {
      const n = noise(bx / wave + i * 17.3, bz / wave - i * 9.1);
      const crest = 1 - Math.abs(n) * 1.55;
      const round = 0.5 + n * 0.6;
      const v = Math.max(0, round + (crest * crest - round) * sharp) * weight;
      sum += v * part;
      most += part;
      // Valleys fill up and stay smooth, crests are broken into smaller and smaller ones.
      weight = Math.min(1, 0.25 + v * 1.25);
      part *= 0.43;
      wave *= 0.49;
    }
    // Foothills first, the high ranges behind them.
    const back = Math.min(1, Math.max(0.12, (Math.hypot(x, z) - 14) / 30));
    let high = hills * 0.4 + (sum / most) ** 1.2 * peaks * (0.42 + group * 0.75) * back - 0.2;
    if (volcano) {
      const [dx, dz] = [x - volcano.x, z - volcano.z];
      const r = Math.hypot(dx, dz) / volcano.wide;
      if (r < 1.6) {
        // Steeper towards the top, with a flat crater and gullies running down.
        const turn = Math.atan2(dz, dx);
        const gully = noise(Math.cos(turn) * 5.5 + 9, Math.sin(turn) * 5.5 + r * 0.8) * 0.09 + noise(Math.cos(turn) * 3 + r * 2, Math.sin(turn) * 3) * 0.08;
        const body = volcano.high * Math.exp(-Math.max(0.055, r) * 2.9) * 1.17 * (1 + gully * Math.min(1, r * 3)) - 0.1;
        high = Math.max(high * Math.min(1, r), body);
      }
    }
    return high;
  };
}

/**
 * Looks around once and keeps what there is to see. For each direction and height by distance: which way the ground
 * faces (red and green), how far away it is (blue), and whether there is land at all (alpha). The sky then only has to light it.
 */
export function panorama(id: MountainId, columns = COLUMNS): Uint8Array {
  const height = land(ALL[id]);
  const data = new Uint8Array(columns * ROWS * 4);
  const perRow = (TOP - BOTTOM) / ROWS;
  for (let column = 0; column < columns; column++) {
    const angle = (column / columns) * Math.PI * 2;
    const [dx, dz] = [Math.cos(angle), Math.sin(angle)];
    /** The first row that is still sky, and what the ground looked like one step closer. */
    let filled = 0;
    let [lastTop, lastX, lastZ] = [0, 0, 0];
    let shown = false;
    for (let away = FROM; away < TO; away *= 1.0048) {
      const [x, z] = [dx * away, dz * away];
      const h = height(x, z);
      // The very highest are pressed down a little, so that all of them fit into the picture.
      const seen = h / away;
      const top = ((seen > FITS ? FITS + (TOP - FITS) * 0.95 * Math.tanh((seen - FITS) / (TOP - FITS)) : seen) - BOTTOM) / perRow;
      if (top <= filled) {
        shown = false;
        continue;
      }
      const step = away * 0.0022;
      const [sx, sz] = [((h - height(x + step, z)) / step) * SOFTER, ((h - height(x, z + step)) / step) * SOFTER];
      const long = Math.hypot(sx, sz, 1);
      const [nx, nz] = [sx / long, sz / long];
      if (!shown) [lastTop, lastX, lastZ] = [filled, nx, nz];
      const end = Math.min(ROWS, Math.ceil(top));
      for (let row = Math.floor(filled); row < end; row++) {
        const f = Math.min(1, Math.max(0, (row + 0.5 - lastTop) / (top - lastTop || 1)));
        const o = (row * columns + column) * 4;
        // A row that the ground only partly reaches makes a soft edge.
        const cover = Math.min(1, top - row);
        if (row < filled && data[o + 3] > cover * 255) continue;
        data[o] = 127.5 + (lastX + (nx - lastX) * f) * 127.5;
        data[o + 1] = 127.5 + (lastZ + (nz - lastZ) * f) * 127.5;
        data[o + 2] = ((away - FROM) / (TO - FROM)) * 255;
        data[o + 3] = Math.max(data[o + 3], cover * 255);
      }
      filled = top;
      [lastTop, lastX, lastZ, shown] = [top, nx, nz, true];
    }
    // The first row of sky gets the colors of the land below, so that they don't fade on the way up.
    const edge = Math.min(ROWS - 1, Math.ceil(filled));
    if (edge > 0) data.copyWithin((edge * columns + column) * 4, ((edge - 1) * columns + column) * 4, ((edge - 1) * columns + column) * 4 + 3);
  }
  return data;
}

export function panoramaPicture(id: MountainId): THREE.DataTexture {
  const texture = new THREE.DataTexture(panorama(id), COLUMNS, ROWS);
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
