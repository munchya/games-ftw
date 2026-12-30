import * as THREE from 'three';

const smooth = (from: number, to: number, v: number): number => {
  const f = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return f * f * (3 - 2 * f);
};

/** The surface of a track in meters, below or above the snow around it. `across` is how far from its middle, `edge` how much it stands on its edge, `half` its half width. */
export function groove(across: number, edge: number, half = 0.045): number {
  const away = Math.abs(across);
  // On the edge less of it touches the snow, and that goes in deeper.
  const wide = half * (1 - edge * 0.35);
  const floor = -(0.018 + edge * 0.045) * (1 - smooth(wide * 0.55, wide * 1.15, away));
  // The snow from it lies along both sides.
  const out = (away - wide * 1.15) / (half * 1.5);
  const rim = out > 0 && out < 1 ? Math.sin(out * Math.PI) * (0.008 + edge * 0.02) : 0;
  return floor + rim;
}
/** Meters to each side that a picture of tracks shows. */
export const TRACKS = 0.36;
/** The surface behind someone: two skis, or one board. */
export function tracksAt(across: number, edge: number, board: boolean): number {
  // A board tips onto one side of its width.
  if (board) return groove(across - edge * 0.075, edge * 0.8, 0.125 * (1 - edge * 0.65));
  // The outer ski carries more.
  return groove(across - 0.15, edge) + groove(across + 0.15, edge * 0.6);
}

/** Pictures of tracks: skis in the upper half and boards in the lower, from flat to on the edge. `color` says where they are, `high` how high. */
export function trackPictures(): { color: THREE.DataTexture; high: THREE.DataTexture } {
  const [wide, rows] = [192, 32];
  const [color, high] = [new Uint8ClampedArray(wide * rows * 4), new Uint8ClampedArray(wide * rows * 4)];
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < rows; y++) {
    const board = y < rows / 2;
    const edge = (y % (rows / 2)) / (rows / 2 - 1);
    for (let x = 0; x < wide; x++) {
      const across = ((x + 0.5) / wide - 0.5) * 2 * TRACKS;
      const h = tracksAt(across, edge, board);
      const o = (y * wide + x) * 4;
      // Pressed snow is a little darker and bluer, crumbs beside it are white.
      const wall = Math.abs(tracksAt(across + 0.006, edge, board) - tracksAt(across - 0.006, edge, board)) / 0.012;
      const deep = Math.min(1.35, Math.max(0, -h / 0.05) + Math.min(0.5, wall * 0.4));
      const crumbs = h > 0.001 ? (random() - 0.5) * 22 : 0;
      color.set([244 - deep * 78 + crumbs, 248 - deep * 56 + crumbs, 255 - deep * 24 + crumbs, 255 * smooth(0.0004, 0.004, Math.abs(h))], o);
      high.fill(Math.round(127.5 + (h / HIGH) * 127.5), o, o + 4);
    }
  }
  const make = (data: Uint8ClampedArray, space: THREE.ColorSpace) => {
    const texture = new THREE.DataTexture(new Uint8Array(data), wide, rows);
    texture.colorSpace = space;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
  };
  return { color: make(color, THREE.SRGBColorSpace), high: make(high, THREE.NoColorSpace) };
}
/** Meters that white in the picture of heights is above gray. */
export const HIGH = 0.08;

/** Steepness, as height by distance, at which snow starts to slide off, how much more it holds high up in the cold, and how much steeper it is until nothing is left. */
const [HOLDS, COLD, GONE] = [0.78, 0.3, 0.5];
/** How much snow covers the ground, from 0 for bare rock to 1. `steep` is height by distance, `high` from 0 in the valley to 1 on the peaks. */
export function covered(steep: number, high: number): number {
  const from = HOLDS + high * COLD;
  return 1 - smooth(from, from + GONE, steep);
}
/** The same for shaders. */
export const COVERED = `float covered(float steep, float high) { float from = ${HOLDS.toFixed(2)} + high * ${COLD.toFixed(2)}; return 1.0 - smoothstep(from, from + ${GONE.toFixed(2)}, steep); }`;
