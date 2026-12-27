import * as THREE from 'three';

/*
 * Surfaces painted in code. Each is built up in layers: broad changes of tone,
 * then the grain or weave of the material, then specks and wear on top. All of
 * them repeat without a seam.
 */

export interface Painting {
  width: number;
  height: number;
  /** RGBA, in sRGB. */
  color: Uint8Array;
  /** Height in red, roughness in green. */
  detail: Uint8Array;
}

type Rgb = [number, number, number];
const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** 0 below `from`, 1 above `to`, smooth between. */
const ramp = (v: number, from: number, to: number) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** A fixed random number from 0 to 1 for a pair of whole numbers. */
export function chance(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Soft noise from 0 to 1 with this many cells each way; few cells one way give long streaks. */
export function noise(width: number, height: number, cellsAcross: number, cellsDown: number, seed: number): Float32Array {
  // Whole cells only, or it would not repeat.
  const across = Math.max(1, Math.round(cellsAcross));
  const down = Math.max(1, Math.round(cellsDown));
  const out = new Float32Array(width * height);
  const lattice = new Float32Array(across * down);
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) lattice[y * across + x] = chance(x, y, seed);
  const left = new Int32Array(width);
  const right = new Int32Array(width);
  const share = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const at = (x / width) * across;
    left[x] = Math.floor(at);
    right[x] = (left[x] + 1) % across;
    const t = at - left[x];
    share[x] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < height; y++) {
    const at = (y / height) * down;
    const top = Math.floor(at);
    const t = at - top;
    const v = t * t * (3 - 2 * t);
    const a = top * across;
    const b = ((top + 1) % down) * across;
    for (let x = 0; x < width; x++) {
      const s = share[x];
      const upper = lattice[a + left[x]] * (1 - s) + lattice[a + right[x]] * s;
      const lower = lattice[b + left[x]] * (1 - s) + lattice[b + right[x]] * s;
      out[y * width + x] = upper * (1 - v) + lower * v;
    }
  }
  return out;
}

/** Noise on top of finer and finer noise. */
export function clouds(width: number, height: number, across: number, down: number, seed: number, octaves = 4): Float32Array {
  const out = new Float32Array(width * height);
  let weight = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const layer = noise(width, height, across * 2 ** o, down * 2 ** o, seed + o * 17);
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * weight;
    total += weight;
    weight /= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

interface Dot {
  color: Rgb;
  /** 0 to 1. */
  height: number;
  rough: number;
  alpha?: number;
}

function paint(width: number, height: number, dot: (i: number, x: number, y: number) => Dot): Painting {
  const color = new Uint8Array(width * height * 4);
  const detail = new Uint8Array(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const d = dot(i, x, y);
      for (let c = 0; c < 3; c++) color[i * 4 + c] = Math.min(255, Math.max(0, d.color[c]));
      color[i * 4 + 3] = clamp(d.alpha ?? 1) * 255;
      detail[i * 4] = clamp(d.height) * 255;
      detail[i * 4 + 1] = clamp(d.rough) * 255;
      detail[i * 4 + 3] = 255;
    }
  }
  return { width, height, color, detail };
}

const shade = (c: Rgb, by: number): Rgb => [c[0] * by, c[1] * by, c[2] * by];

/** Oiled planks running along x: growth rings, fibres, pores, knots, seams and scratches. */
export function wood(width = 2048, height = 1024, planks = 6, tones = [0x8a5a34, 0x7a4c2a, 0x986640, 0x83532f]): Painting {
  const warp = clouds(width, height, 5, planks * 3, 3, 3);
  const fibre = noise(width, height, 40, Math.round(height / 2.5), 5);
  const fibre2 = noise(width, height, 14, Math.round(height / 7), 6);
  const pores = noise(width, height, 110, Math.round(height / 2), 7);
  const wear = clouds(width, height, 7, 4, 8, 5);
  const speck = noise(width, height, width / 2, height / 2, 9);
  const dark = rgb(0x24130a);
  const pale = rgb(0xe0b582);
  const deep = height / planks;
  const base = tones.map(rgb);
  return paint(width, height, (_, x, y) => {
    const plank = Math.floor(y / deep);
    const v = (y - plank * deep) / deep;
    // Each plank is cut from another part of the tree, and from two lengths.
    const joint = Math.floor(chance(plank, 1, 21) * width);
    const second = joint <= x ? 1 : 0;
    const from = (x + Math.floor(chance(plank, second, 22) * width)) % width;
    const j = y * width + from;
    const tone = base[Math.floor(chance(plank, second, 23) * base.length)];
    const knotX = chance(plank, second, 24) * width;
    const knotY = 0.25 + chance(plank, second, 25) * 0.5;
    const away = Math.hypot((from - knotX) / deep, (v - knotY) * 1.5);
    const knot = Math.exp(-((away * 5) ** 2));
    const rings = 0.5 + 0.5 * Math.sin((v * 5 + warp[j] * 7 + knot * 3.2) * Math.PI * 2);
    const i = y * width + x;
    const light = 0.8 + chance(plank, second, 26) * 0.24 + (wear[i] - 0.5) * 0.42;
    let color = mix(tone, dark, 0.27 * rings ** 2.2 + 0.26 * (fibre[j] - 0.4) + 0.18 * (fibre2[j] - 0.5) + knot * 0.5);
    const pore = ramp(pores[j], 0.8, 0.94);
    color = mix(color, dark, pore * 0.3);
    // Rubbed pale where hands and plates go.
    color = mix(color, pale, ramp(wear[i], 0.56, 0.8) * 0.3);
    const seam = Math.max(1 - Math.min(v, 1 - v) * deep / 2.6, 1 - Math.min(Math.abs(x - joint), width - Math.abs(x - joint)) / 2.2, 0);
    color = mix(color, rgb(0x120904), ramp(seam, 0, 0.9) * 0.88);
    return {
      color: shade(color, light + (speck[i] - 0.5) * 0.1),
      height: 0.62 - rings * 0.1 - pore * 0.28 + (fibre[j] - 0.5) * 0.2 - ramp(seam, 0, 0.8) * 0.55,
      rough: 0.5 + rings * 0.12 + pore * 0.2 + (wear[i] - 0.5) * 0.5,
    };
  });
}

/** Glazed wall tiles laid in a running bond; no two have quite the same color. */
export function wallTiles(width = 1024, height = 1024, columns = 4, rows = 8, tones = [0x5d7f98, 0x6b8ea5, 0x53748e, 0x7598ab]): Painting {
  const glaze = clouds(width, height, 14, 20, 31, 4);
  const pool = clouds(width, height, 5, 5, 32, 3);
  const grit = noise(width, height, width / 2, height / 2, 33);
  const base = tones.map(rgb);
  const w = width / columns;
  const h = height / rows;
  return paint(width, height, (i, x, y) => {
    const row = Math.floor(y / h);
    const shifted = (x + (row % 2 ? w / 2 : 0)) % width;
    const column = Math.floor(shifted / w);
    const u = shifted - column * w;
    const v = y - row * h;
    const edge = Math.min(u, w - u, v, h - v) + (glaze[i] - 0.5) * 3;
    if (edge < 4.5) return { color: shade(rgb(0xa9a294), 0.62 + grit[i] * 0.3 + (pool[i] - 0.5) * 0.5), height: 0.12 + grit[i] * 0.1, rough: 0.95 };
    const tone = base[Math.floor(chance(column, row, 34) * base.length)];
    // Glaze runs thin over the rim and gathers below it.
    const rim = 1 - ramp(edge, 4.5, 15);
    const flaw = ramp(grit[i], 0.93, 0.99) * 0.3;
    return {
      color: shade(mix(tone, rgb(0xdfeaf0), rim * 0.28 + ramp(glaze[i], 0.58, 0.8) * 0.2), 0.78 + chance(column, row, 35) * 0.28 + (glaze[i] - 0.5) * 0.55 - flaw),
      height: 0.45 + (1 - rim) * 0.4 + (glaze[i] - 0.5) * 0.28,
      rough: 0.2 + glaze[i] * 0.22 + flaw,
    };
  });
}

/** Two by two checks of woven cloth, with every thread going over and under. */
export function gingham(size = 1024, white = 0xf3e9da, tone = 0xb23a37, threads = 44): Painting {
  const slub = noise(size, size, 9, threads * 2, 41);
  const slub2 = noise(size, size, threads * 2, 9, 42);
  const fuzz = noise(size, size, size / 2, size / 2, 43);
  const faded = clouds(size, size, 4, 4, 44, 5);
  const pale = rgb(white);
  const dyed = rgb(tone);
  const step = size / (threads * 2);
  return paint(size, size, (i, x, y) => {
    const column = Math.floor(x / step);
    const row = Math.floor(y / step);
    const over = (column + row) % 2 === 0;
    // A thread keeps its color all along: dyed ones cross in the dark checks.
    const color = (over ? x >= size / 2 : y >= size / 2) ? dyed : pale;
    const u = (x / step) % 1;
    const v = (y / step) % 1;
    const round = Math.sin((over ? u : v) * Math.PI);
    const bend = Math.sin((over ? v : u) * Math.PI);
    const thick = over ? slub2[i] : slub[i];
    const high = round * 0.55 + bend * 0.45;
    return {
      color: shade(mix(color, pale, ramp(faded[i], 0.5, 0.85) * 0.28), 0.66 + high * 0.36 + (thick - 0.5) * 0.24 + (fuzz[i] - 0.5) * 0.14),
      height: high * 0.8 + thick * 0.2,
      rough: 0.86 + fuzz[i] * 0.14,
    };
  });
}

/** Turf from above: soil showing through, moss, dry patches and countless blades. */
export function turf(size = 1024): Painting {
  const patches = clouds(size, size, 4, 4, 51, 5);
  const dry = clouds(size, size, 7, 7, 52, 4);
  const blades = noise(size, size, size / 3, size / 12, 53);
  const blades2 = noise(size, size, size / 10, size / 3, 54);
  const grit = noise(size, size, size / 2, size / 2, 55);
  return paint(size, size, i => {
    const blade = Math.max(blades[i], blades2[i]);
    let color = mix(rgb(0x34501f), rgb(0x7c9a3a), blade * 0.75 + (patches[i] - 0.5) * 0.7);
    color = mix(color, rgb(0xb3a052), ramp(dry[i], 0.55, 0.78) * 0.5);
    color = mix(color, rgb(0x4a3520), ramp(patches[i], 0.6, 0.76) * 0.72 * (1 - blade * 0.5));
    return { color: shade(color, 0.62 + blade * 0.45 + (grit[i] - 0.5) * 0.3), height: blade * 0.8 + grit[i] * 0.2, rough: 0.95 };
  });
}

/** Basket work: broad canes going over and under. */
export function wicker(size = 256, tone = 0xc08d4e): Painting {
  const cane = noise(size, size, 12, size / 2, 61);
  const cane2 = noise(size, size, size / 2, 12, 62);
  const base = rgb(tone);
  const step = size / 8;
  return paint(size, size, (i, x, y) => {
    const over = (Math.floor(x / step) + Math.floor(y / step)) % 2 === 0;
    const u = (x / step) % 1;
    const v = (y / step) % 1;
    const high = Math.sin((over ? v : u) * Math.PI) ** 0.6 * (0.6 + 0.4 * Math.sin((over ? u : v) * Math.PI));
    const line = over ? cane[i] : cane2[i];
    return { color: shade(mix(base, rgb(0xe8c48a), line * 0.4), 0.3 + high * 0.65 + (line - 0.5) * 0.3), height: high, rough: 0.75 };
  });
}

/** Cold glass or plastic: a pebbled skin, breath of frost, and beads of water. */
export function chilled(size = 1024, tone = 0xa9c6d8, wet = 1, uneven = 1): Painting {
  const mist = clouds(size, size, 4, 4, 71, 6);
  const pebble = noise(size, size, size / 6, size / 6, 72);
  const grit = noise(size, size, size / 2, size / 2, 73);
  const wiped = noise(size, size, 5, 60, 74);
  // Beads sit one to a cell, some cells staying dry.
  const cells = 44;
  const cell = size / cells;
  const base = rgb(tone);
  return paint(size, size, (i, x, y) => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    const there = chance(cx, cy, 75) < 0.42 * wet;
    const r = 0.1 + chance(cx, cy, 76) ** 2 * 0.3;
    const dx = x / cell - cx - (0.42 + chance(cx, cy, 77) * 0.16);
    const dy = y / cell - cy - (0.42 + chance(cx, cy, 78) * 0.16);
    const out = Math.hypot(dx, dy) / r;
    const frost = ramp(mist[i], 0.46, 0.72) * uneven;
    let color = shade(mix(base, rgb(0xf4fbff), frost * 0.5), 0.8 + (1 - uneven) * 0.14 + (mist[i] - 0.5) * 0.5 * uneven + (pebble[i] - 0.5) * 0.12 + (wiped[i] - 0.5) * 0.12 * uneven + (grit[i] - 0.5) * 0.09);
    let height = 0.3 + pebble[i] * 0.12 + frost * grit[i] * 0.16;
    let rough = 0.42 + frost * 0.35 + pebble[i] * 0.1;
    if (there && out < 1) {
      // Dark on the side of the light and bright opposite, as drops are.
      const lens = (dx * 0.5 + dy) / r;
      color = shade(color, 0.84 + lens * 0.34);
      if (Math.hypot(dx / r + 0.3, dy / r + 0.42) < 0.24) color = [255, 255, 255];
      height += Math.sqrt(1 - out * out) * 0.55;
      rough = 0.34;
    }
    return { color, height, rough };
  });
}

/** Something thick and sticky: streaks where it ran, small bubbles, darker depths. */
export function sticky(size = 512, tone = 0xb45a10, seeds: number | null = null): Painting {
  const depth = clouds(size, size, 5, 5, 81, 5);
  const run = clouds(size, size, 9, 9, 82, 4);
  const run2 = clouds(size, size, 21, 21, 83, 3);
  const cells = 26;
  const cell = size / cells;
  const base = rgb(tone);
  return paint(size, size, (i, x, y) => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    const r = seeds === null ? 0.08 + chance(cx, cy, 84) * 0.2 : 0.11 + chance(cx, cy, 84) * 0.07;
    const out = Math.hypot(x / cell - cx - r - chance(cx, cy, 86) * (1 - 2 * r), y / cell - cy - r - chance(cx, cy, 87) * (1 - 2 * r)) / r;
    const there = chance(cx, cy, 85) < 0.34;
    let color = shade(mix(base, rgb(0xffd9a0), ramp(run[i], 0.52, 0.72) * 0.3), 0.66 + depth[i] * 0.5 + (run2[i] - 0.5) * 0.26);
    let height = 0.4 + (run[i] + run2[i]) * 0.12 + depth[i] * 0.2;
    if (there && out < 1) {
      if (seeds !== null) color = mix(rgb(seeds), color, ramp(out, 0.55, 1));
      else color = shade(color, 1.1 + ramp(out, 0.5, 0.85) * 0.2 - ramp(out, 0.85, 1) * 0.3);
      height += Math.sqrt(1 - out * out) * 0.35;
    }
    return { color, height, rough: 0.14 + depth[i] * 0.2 };
  });
}

/** A see-through layer to lay over a surface, so that repeats under it never show. */
export function film(width: number, height: number, dot: (u: number, v: number, broad: number, fine: number, grit: number) => { color: number; alpha: number }): Painting {
  const broad = clouds(width, height, 5, 3, 91, 5);
  const fine = clouds(width, height, 24, 16, 92, 4);
  const grit = noise(width, height, width / 2, height / 2, 93);
  return paint(width, height, (i, x, y) => {
    const { color, alpha } = dot(x / width, y / height, broad[i], fine[i], grit[i]);
    return { color: rgb(color), alpha, height: 0.5, rough: 1 };
  });
}

/** The same painting with less contrast, so that what stands on it stands out. `keep` is the share that stays. */
export function calm(painting: Painting, keep: number, light = 1): Painting {
  const { color, detail } = painting;
  const count = color.length / 4;
  const mean = [0, 0, 0];
  for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) mean[c] += color[i * 4 + c] / count;
  const softer = new Uint8Array(color);
  const flatter = new Uint8Array(detail);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) softer[i * 4 + c] = Math.min(255, (mean[c] + (color[i * 4 + c] - mean[c]) * keep) * light);
    flatter[i * 4] = 128 + (detail[i * 4] - 128) * keep;
  }
  return { ...painting, color: softer, detail: flatter };
}

export { ramp };

function texture(data: Uint8Array, { width, height }: Painting, color: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, width, height);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** A material wearing a painting; `repeat` counts how often it fits each way. */
export function dressed(painting: Painting, repeat: [number, number] = [1, 1], bump = 1.5, look: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
  const map = texture(painting.color, painting, true);
  const detail = texture(painting.detail, painting, false);
  map.repeat.set(...repeat);
  detail.repeat.set(...repeat);
  return new THREE.MeshPhysicalMaterial({ map, bumpMap: detail, bumpScale: bump, roughnessMap: detail, roughness: 1, ...look });
}

/** How much of a film shows. */
const FILM = 0.6;

/** A film as a sheet just above the ground. */
export function sheet(painting: Painting, width: number, depth: number, x: number, z: number, y = 0.003): THREE.Mesh {
  const look = new THREE.MeshStandardMaterial({ map: texture(painting.color, painting, true), transparent: true, opacity: FILM, depthWrite: false, roughness: 1 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), look);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  // Part of the ground, so it goes under everything else that is see-through.
  mesh.renderOrder = -2;
  return mesh;
}
