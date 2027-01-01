import * as THREE from 'three';
import type { BuildingType } from '../data/buildings';
import { bone, box, GLASS, merged, painted } from './world';

type Geometry = THREE.BufferGeometry;

const WOOD = 0x8a5733;
const DARK_WOOD = 0x5c3a24;
const PLASTER = 0xf3ead8;
const STONE = 0x8f8b86;
const NIGHT_GLASS = 0x5d7898;
const METAL = 0x9298a2;
const SNOW = 0xffffff;
const FLOOR = 0.085;

/** Whether a house is being built for someone on skis: then it has more details, and the small things at it are smaller. */
let near = false;

/** An upside-down V, `thick` deep, with its ridge along z. */
function chevron(width: number, height: number, depth: number, thick: number, y: number, hex: number): Geometry {
  const w = width / 2;
  const shape = new THREE.Shape(
    [[-w, 0], [0, height], [w, 0], [w, -thick], [0, height - thick], [-w, -thick]].map(([a, b]) => new THREE.Vector2(a, b)),
  );
  // Shapes have to run counterclockwise to face outward; three.js sorts that out itself.
  return painted(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, y, -depth / 2), hex);
}

/** The same as thick, settled snow with round edges. */
function blanket(width: number, height: number, depth: number, thick: number, y: number): Geometry {
  const w = width / 2;
  const round = Math.min(thick * 0.42, 0.009);
  const shape = new THREE.Shape([[-w, 0], [0, height], [w, 0], [w, -thick], [0, height - thick], [-w, -thick]].map(([a, b]) => new THREE.Vector2(a, b)));
  const snow = new THREE.ExtrudeGeometry(shape, { depth: depth - round * 2, bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: 3 });
  return painted(snow.translate(0, y, -depth / 2 + round), SNOW);
}

function gable(width: number, height: number, depth: number, y: number, hex: number): Geometry {
  const shape = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, height)]);
  return painted(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, y, -depth / 2), hex);
}

/** A roof sloping to all four sides. */
function pyramid(w: number, d: number, height: number, y: number, hex: number): Geometry {
  const cone = new THREE.ConeGeometry(Math.SQRT1_2, height, 4).rotateY(Math.PI / 4).scale(w, 1, d).translate(0, y + height / 2, 0);
  const piece = painted(cone, hex);
  piece.computeVertexNormals();
  return piece;
}

/** Beams under a roof, where it reaches over the walls. */
function rafters(across: number, rise: number, deep: number, top: number): Geometry[] {
  const count = Math.max(4, Math.round(deep / 0.035));
  const lean = Math.atan2(rise + 0.032, across / 2 + 0.045);
  return Array.from({ length: count }, (_, i) => [-1, 1].map(side => painted(new THREE.BoxGeometry(0.05, 0.007, 0.006).rotateZ(-side * lean).translate(side * (across / 2 + 0.018), top + 0.002, ((i + 0.5) / count - 0.5) * (deep + 0.06)), DARK_WOOD))).flat();
}
/** Ice hanging from both edges of the snow. */
function icicles(aside: number, y: number, deep: number): Geometry[] {
  return Array.from({ length: Math.round(deep / 0.009) }, (_, i) => {
    const own = (Math.sin(i * 78.2 + deep * 91) * 43758.5) % 1;
    const long = 0.004 + Math.abs(own) ** 2 * 0.02;
    return painted(new THREE.ConeGeometry(0.0011, long, 4, 1, true).rotateX(Math.PI).translate((i % 2 ? 1 : -1) * (aside - 0.002), y - long / 2, ((i * 0.618) % 1 - 0.5) * (deep + 0.06)), 0xc4dcec);
  });
}

interface House {
  /** Size across the front, and front to back. */
  w: number;
  d: number;
  floors: number;
  /** Floors in stone or plaster below the wooden ones. */
  plaster?: number;
  wall?: number;
  base?: number;
  roof?: number;
  /** How much of the roof still has snow on it, 0 to 1. */
  snow?: number;
  shape?: 'gable' | 'hip' | 'flat';
  shutters?: number;
  balconies?: boolean;
  balcony?: number;
  /** Turns the roof so its long side faces the front. */
  wide?: boolean;
  /** A shop on the ground floor, with an awning of this color. */
  shop?: number;
  /** Whether light strings hang along the roof. */
  strings?: boolean;
}

/** Turned posts and a rail, as at every alpine house. */
const railing = (w: number, y: number, z: number, hex: number): Geometry[] => {
  const count = Math.round(w / 0.0105);
  return [box(w, 0.0035, 0.006, 0, y + 0.0275, z, hex), box(w, 0.003, 0.004, 0, y + 0.0105, z, hex), ...Array.from({ length: count }, (_, i) => box(i % 6 === 0 ? 0.0045 : 0.0062, i % 6 === 0 ? 0.026 : 0.0155, i % 6 === 0 ? 0.0045 : 0.0022, ((i + 0.5) / count - 0.5) * w, y + (i % 6 === 0 ? 0.016 : 0.019), z, hex))];
};
const FRAME = 0xf0ece2;
const SHUTTER = 0x3c5e4a;
/** A window with two wings. `side` is 0 for the front, PI for the back, and 1 or -1 for the sides. */
function window(at: number, y: number, out: number, side: number, lit: boolean): Geometry[] {
  const hex = lit ? GLASS : NIGHT_GLASS;
  const parts = near
    ? [
        ...[-1, 1].map(s => box(0.0145, 0.033, 0.005, s * 0.0078, 0, 0, hex)),
        // The frame stands out in front of the glass.
        ...[-1, 1].flatMap(s => [box(0.0035, 0.041, 0.009, s * 0.0178, 0, 0, FRAME), box(0.039, 0.0035, 0.009, 0, s * 0.0188, 0, FRAME)]),
        box(0.0018, 0.034, 0.007, 0, 0, 0, FRAME), box(0.031, 0.0012, 0.0062, 0, 0.004, 0, FRAME),
        box(0.044, 0.003, 0.014, 0, -0.0222, 0.003, DARK_WOOD), box(0.04, 0.0035, 0.009, 0, -0.019, 0.0045, SNOW),
      ]
    : [box(0.04, 0.042, 0.006, 0, 0, 0, FRAME), box(0.031, 0.033, 0.009, 0, 0, 0, hex)];
  if (side === 0) return parts.map(p => p.translate(at, y, out));
  if (side === Math.PI) return parts.map(p => p.rotateY(Math.PI).translate(at, y, out));
  return parts.map(p => p.rotateY((side * Math.PI) / 2).translate(side * out, y, at));
}

type Spot = [number, number, number];
/** Strings of small lights between pairs of points. */
function bulbs(...lines: [Spot, Spot][]): Geometry[] {
  return lines.flatMap(([a, b]) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const count = Math.max(2, Math.round(long / (near ? 0.016 : 0.021)));
    const size = near ? 0.0026 : 0.005;
    return Array.from({ length: count }, (_, i) => {
      const f = (i + 0.5) / count;
      const [x, y, z] = [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * f);
      return painted(new THREE.OctahedronGeometry(size).translate(x, y - size, z), GLASS);
    });
  });
}

/** A window with a small roof of its own that looks out of a large one. */
function dormer(x: number, y: number, z: number, wall: number, roof: number): Geometry[] {
  return [
    box(0.05, 0.05, 0.08, 0, 0.012, -0.03, wall), gable(0.05, 0.022, 0.08, 0.037, wall).translate(0, 0, -0.03),
    ...window(0, 0.014, 0.011, 0, true),
    chevron(0.074, 0.032, 0.1, 0.008, 0.035, roof).translate(0, 0, -0.034), blanket(0.07, 0.032, 0.096, 0.013, 0.046).translate(0, 0, -0.034),
  ].map(p => p.translate(x, y, z));
}

/** An alpine house facing +z, with rows of windows. */
function chalet(house: House): Geometry[] {
  const { w, d, floors, plaster = 1, wall = WOOD, base = PLASTER, roof = 0x4b3a33, snow = 0.9, shape = 'gable', shutters = SHUTTER, balconies = true, balcony = WOOD, wide = false, shop, strings = true } = house;
  const top = floors * FLOOR;
  const parts: Geometry[] = [
    // Goes well into the ground, so it also stands right on a hillside.
    box(w + 0.015, 0.24, d + 0.015, 0, -0.105, 0, STONE),
    box(w, plaster * FLOOR, d, 0, (plaster * FLOOR) / 2, 0, base),
  ];
  if (floors > plaster) {
    parts.push(
      box(w, (floors - plaster) * FLOOR, d, 0, ((floors + plaster) * FLOOR) / 2, 0, wall),
      // Beams around the house where the wood begins, and posts at its corners.
      box(w + 0.01, 0.009, d + 0.01, 0, plaster * FLOOR, 0, DARK_WOOD),
      ...[-1, 1].flatMap(x => [-1, 1].map(z => box(0.011, (floors - plaster) * FLOOR, 0.011, (x * w) / 2, ((floors + plaster) * FLOOR) / 2, (z * d) / 2, DARK_WOOD))),
    );
  }
  // Rough stone up to the windows, with a ledge that keeps snow.
  if (plaster > 0 && base !== GLASS) parts.push(box(w + 0.008, 0.03, d + 0.008, 0, 0.015, 0, STONE), box(w + 0.014, 0.004, d + 0.014, 0, 0.031, 0, SNOW));
  const [across, deep] = wide ? [d, w] : [w, d];
  let chimney = top + 0.04;
  if (shape === 'flat') {
    parts.push(
      box(w + 0.03, 0.022, d + 0.03, 0, top + 0.011, 0, roof),
      box(w * 0.97, 0.02, d * 0.95, 0, top + 0.03, 0, SNOW),
      ...(strings ? bulbs([[-w / 2, top + 0.002, d / 2 + 0.018], [w / 2, top + 0.002, d / 2 + 0.018]]) : []),
      box(0.07, 0.04, 0.05, -w * 0.25, top + 0.045, -d * 0.15, STONE),
    );
  } else if (shape === 'hip') {
    const rise = across * 0.42;
    parts.push(
      box(w + 0.05, 0.012, d + 0.05, 0, top + 0.006, 0, roof),
      pyramid(w + 0.06, d + 0.06, rise, top + 0.01, roof),
      pyramid((w + 0.06) * 0.95, (d + 0.06) * 0.95, rise * 0.97, top + 0.026, SNOW),
      ...(strings ? bulbs([[-w / 2 - 0.026, top + 0.001, d / 2 + 0.028], [w / 2 + 0.026, top + 0.001, d / 2 + 0.028]], [[w / 2 + 0.028, top + 0.001, d / 2 + 0.02], [w / 2 + 0.028, top + 0.001, -d / 2 - 0.02]], [[-w / 2 - 0.028, top + 0.001, d / 2 + 0.02], [-w / 2 - 0.028, top + 0.001, -d / 2 - 0.02]]) : []),
    );
    chimney = top + rise * 0.6;
  } else {
    const rise = across * 0.36;
    const roofParts = [
      gable(across, rise, deep, top, wall),
      chevron(across + 0.09, rise + 0.032, deep + 0.09, 0.016, top, roof),
      // Snow slides off the lower edge first, which leaves the tiles showing.
      blanket((across + 0.09) * snow, (rise + 0.032) * snow, deep + 0.075, 0.028, top + 0.022 + (rise + 0.032) * (1 - snow)),
      ...(near ? [...rafters(across, rise, deep, top), ...icicles(((across + 0.09) / 2) * snow, top + 0.002 + (rise + 0.032) * (1 - snow), deep)] : []),
    ];
    if (strings) {
      // Along the edges of the gables and under the eaves.
      const [side, low, peak, end] = [across / 2 + 0.043, top - 0.011, top + rise + 0.018, deep / 2 + 0.047];
      roofParts.push(...bulbs([[-side, low, end], [0, peak, end]], [[0, peak, end], [side, low, end]], [[side + 0.004, low, end], [side + 0.004, low, -end]], [[-side - 0.004, low, end], [-side - 0.004, low, -end]]));
    }
    if (wide) {
      for (const part of roofParts) part.rotateY(Math.PI / 2);
      if (w > 0.3) for (let i = 0, n = Math.round(w / 0.15); i < n; i++) parts.push(...dormer(((i + 0.5) / n - 0.5) * w, top + rise * 0.16 + 0.036, d * 0.39, wall, roof));
    }
    parts.push(...roofParts);
    chimney = top + rise * 0.75;
  }

  const columns = Math.max(2, Math.round(w / 0.085));
  const rows = Math.max(1, Math.round(d / 0.12));
  for (let floor = 0; floor < floors; floor++) {
    const y = floor * FLOOR + FLOOR * 0.55;
    for (let i = 0; i < columns; i++) {
      const x = ((i + 0.5) / columns - 0.5) * (w - 0.03);
      const lit = (i * 7 + floor * 5) % 3 !== 0;
      if (floor === 0 && shop !== undefined && i !== Math.floor(columns / 2)) {
        // A shop window down to the stone, with small panes.
        const wide = (w - 0.03) / columns - 0.008;
        parts.push(box(wide + 0.008, 0.052, 0.008, x, 0.041, d / 2 + 0.002, DARK_WOOD), box(wide, 0.044, 0.01, x, 0.041, d / 2 + 0.003, GLASS), box(0.002, 0.044, 0.012, x, 0.041, d / 2 + 0.003, DARK_WOOD), box(wide, 0.002, 0.012, x, 0.05, d / 2 + 0.003, DARK_WOOD));
        parts.push(...window(x, y, -d / 2 - 0.001, Math.PI, !lit));
        continue;
      }
      if (floor === 0 && i === Math.floor(columns / 2)) {
        parts.push(box(0.042, 0.06, 0.008, x, 0.03, d / 2 + 0.002, DARK_WOOD), box(0.06, 0.006, 0.03, x, 0.066, d / 2 + 0.014, roof));
        continue;
      }
      parts.push(...window(x, y, d / 2 + 0.001, 0, lit), ...window(x, y, -d / 2 - 0.001, Math.PI, !lit));
      if (shutters !== undefined) for (const side of [-1, 1]) parts.push(box(0.011, 0.038, 0.008, x + side * 0.026, y, d / 2 + 0.002, shutters));
    }
    for (let i = 0; i < rows; i++) {
      const z = ((i + 0.5) / rows - 0.5) * d;
      for (const side of [-1, 1]) parts.push(...window(z, y, w / 2 + 0.001, side, (i + floor) % 2 === 1));
    }
    if (balconies && floor > 0) {
      parts.push(
        box(w * 0.94, 0.008, 0.035, 0, floor * FLOOR + 0.004, d / 2 + 0.017, DARK_WOOD),
        ...(near ? railing(w * 0.94, floor * FLOOR, d / 2 + 0.034, balcony) : [box(w * 0.94, 0.02, 0.005, 0, floor * FLOOR + 0.019, d / 2 + 0.034, balcony)]),
        box(w * 0.94, 0.006, 0.01, 0, floor * FLOOR + 0.032, d / 2 + 0.034, SNOW),
      );
    }
  }
  if (shop !== undefined) {
    // The awning with snow on it, a board with the name and a lantern beside the door.
    parts.push(
      painted(new THREE.BoxGeometry(w * 0.96, 0.004, 0.042).rotateX(0.42).translate(0, 0.076, d / 2 + 0.02), shop),
      painted(new THREE.BoxGeometry(w * 0.94, 0.005, 0.024).rotateX(0.42).translate(0, 0.0825, d / 2 + 0.013), SNOW),
      box(w * 0.96, 0.009, 0.002, 0, 0.064, d / 2 + 0.039, shop),
      box(0.003, 0.003, 0.03, w / 2 - 0.012, 0.098, d / 2 + 0.03, DARK_WOOD), box(0.003, 0.02, 0.024, w / 2 - 0.012, 0.085, d / 2 + 0.032, shop),
    );
  }
  if (shape !== 'flat') parts.push(box(0.03, 0.09, 0.03, w * 0.22, chimney, -d * 0.15, STONE), box(0.036, 0.01, 0.036, w * 0.22, chimney + 0.05, -d * 0.15, SNOW));
  return parts;
}

/** A round tower with a pointed roof. */
function tower(x: number, z: number, radius: number, floors: number, wall: number, roof: number): Geometry[] {
  const height = floors * FLOOR;
  const parts = [
    painted(new THREE.CylinderGeometry(radius, radius, height + 0.2, 14).translate(x, height / 2 - 0.1, z), wall),
    painted(new THREE.ConeGeometry(radius * 1.35, radius * 2.5, 14).translate(x, height + radius * 1.25, z), roof),
    painted(new THREE.ConeGeometry(radius * 0.7, radius * 1.3, 14).translate(x, height + radius * 1.89, z), SNOW),
  ];
  for (let floor = 0; floor < floors; floor++) parts.push(...(near ? window(x, (floor + 0.55) * FLOOR, z + radius - 0.001, 0, floor % 2 === 0) : [box(0.03, 0.036, 0.008, x, (floor + 0.55) * FLOOR, z + radius, floor % 2 ? NIGHT_GLASS : GLASS)]));
  return parts;
}

const moved = (parts: Geometry[], x: number, z: number, turn = 0): Geometry[] => parts.map(p => p.rotateY(turn).translate(x, 0, z));

/** Builds a house with small things of real size. The house itself gets smaller later. */
export function nearby(house: () => Geometry): Geometry {
  near = true;
  try {
    return house();
  } finally {
    near = false;
  }
}
/** Makes things smaller around a spot on the floor. */
const smaller = (parts: Geometry[], size: number, x: number, y: number, z: number): Geometry[] => parts.map(p => p.translate(-x, -y, -z).scale(size, size, size).translate(x, y, z));

/** A wooden deck with tables and parasols. */
function terrace(w: number, d: number, z: number, parasol: number): Geometry[] {
  const parts = [box(w, 0.17, d, 0, -0.07, z, WOOD)];
  const spots = near ? [-0.38, -0.19, 0, 0.19, 0.38].flatMap((f, i) => [[f * w, z + (i % 2 ? d * 0.22 : -d * 0.12)]]) : [-0.3, 0, 0.3].map(f => [f * w, z]);
  for (const [x, at] of spots) {
    const table = [
      box(0.05, 0.004, 0.05, x, 0.045, at, DARK_WOOD),
      painted(new THREE.CylinderGeometry(0.0022, 0.0022, 0.12, 6).translate(x, 0.07, at), METAL),
      painted(new THREE.ConeGeometry(0.052, 0.022, 8).translate(x, 0.144, at), parasol), painted(new THREE.CylinderGeometry(0.052, 0.052, 0.008, 8, 1, true).translate(x, 0.129, at), parasol),
    ];
    parts.push(...(near ? smaller(table, 0.5, x, 0.014, at) : table));
  }
  return parts;
}

const flag = (x: number, z: number, hex: number): Geometry[] => {
  if (!near) return [box(0.008, 0.32, 0.008, x, 0.16, z, METAL), box(0.07, 0.045, 0.004, x + 0.037, 0.29, z, hex)];
  // Cloth in the wind, on a slim pole.
  const cloth = new THREE.PlaneGeometry(0.07, 0.04, 14, 1);
  const { position } = cloth.attributes;
  for (let i = 0; i < position.count; i++) position.setZ(i, Math.sin((position.getX(i) + 0.035) * 130) * 0.0035 * (0.3 + (position.getX(i) + 0.035) * 14));
  const back = cloth.clone().rotateY(Math.PI).scale(-1, 1, -1);
  back.setIndex([...back.index!.array].reverse());
  cloth.computeVertexNormals();
  back.computeVertexNormals();
  return [painted(new THREE.CylinderGeometry(0.0014, 0.0024, 0.318, 8).translate(x, 0.159, z), METAL), painted(new THREE.SphereGeometry(0.003, 8, 6).translate(x, 0.317, z), 0xc9a227), ...[cloth, back].map(c => painted(c.translate(x + 0.037, 0.292, z), hex))];
};

const sign = (y: number, z: number, hex: number, w = 0.14): Geometry[] => [
  box(w, 0.035, 0.008, 0, y, z, hex),
  // A light frame, and lamps that shine on it.
  ...(near ? [...[-1, 1].flatMap(s => [box(w - 0.004, 0.0016, 0.0095, 0, y + s * 0.0145, z, FRAME), box(0.0016, 0.0305, 0.0095, s * (w / 2 - 0.0028), y, z, FRAME)]), ...[-0.3, 0, 0.3].flatMap(f => [box(0.0012, 0.0012, 0.006, f * w, y + 0.0165, z + 0.0035, 0x2a2f3c), painted(new THREE.ConeGeometry(0.0022, 0.003, 8).translate(f * w, y + 0.0155, z + 0.006), 0x2a2f3c)])] : []),
];

const RED = 0x6d3a30;
const SLATE = 0x3d4856;
const COPPER = 0x4c5a68;
const SHINGLE = 0x54382c;

/** Skis leaning against a wall. */
const skis = (x: number, z: number): Geometry[] =>
  [0x2f7de1, 0xe0402f, 0x35a853, 0xf2c200, 0x8d5fb0].flatMap((hex, i) => {
    const ski = [painted(new THREE.BoxGeometry(0.01, 0.1, 0.004).rotateX(-0.2).translate(x + i * 0.017, 0.048, z), hex)];
    return near ? smaller(ski, 0.36, x + i * 0.008, 0, z - 0.012) : ski;
  });

/** Houses side by side, each in its own color. */
const row = (walls: number[], floors: number, roofs: number[], w = 0.13): Geometry[] =>
  walls.flatMap((base, i) =>
    moved(chalet({ w, d: 0.17, floors: floors + (i % 2), plaster: 1, base, wall: WOOD, roof: roofs[i % roofs.length], snow: 0.9, balconies: false, shutters: i % 2 ? 0x3f6b57 : undefined }), (i - (walls.length - 1) / 2) * (w + 0.005), (i % 2) * 0.012),
  );

/** The snow groomer: tracks, body, cab with lights, blade in front and tiller behind. */
const groomerParts = (z: number): Geometry[] => [
  box(0.022, 0.028, 0.11, -0.045, 0.014, z, 0x20242e), box(0.022, 0.028, 0.11, 0.045, 0.014, z, 0x20242e),
  box(0.07, 0.03, 0.09, 0, 0.038, z - 0.005, 0xd8392b), box(0.06, 0.035, 0.035, 0, 0.068, z + 0.015, 0x9cc4e4), box(0.064, 0.006, 0.04, 0, 0.088, z + 0.015, 0xd8392b),
  box(0.012, 0.012, 0.006, -0.02, 0.097, z + 0.03, GLASS), box(0.012, 0.012, 0.006, 0.02, 0.097, z + 0.03, GLASS),
  box(0.13, 0.03, 0.008, 0, 0.018, z + 0.07, 0xf2a71b), box(0.12, 0.014, 0.03, 0, 0.01, z - 0.075, 0x4c5568),
];
export const groomer = (): Geometry => merged(...groomerParts(0));

/** Several looks for each building, so two of a kind differ. */
export const HOUSES: Record<BuildingType, (() => Geometry)[]> = {
  budgetHotel: [
    () => merged(...chalet({ w: 0.46, d: 0.24, floors: 3, wall: WOOD, plaster: 1, base: 0xf3ead8, wide: true, balconies: false, roof: RED, snow: 0.88, shutters: 0x7a3b2a }), ...sign(FLOOR * 1.02, 0.127, 0x34476a, 0.12)),
    () => merged(...chalet({ w: 0.44, d: 0.23, floors: 4, plaster: 4, base: 0xe7dccb, shape: 'flat', balconies: false, roof: SLATE, snow: 0.88 }), ...sign(FLOOR * 1.02, 0.122, 0x8f3a2e, 0.12)),
    () => merged(...moved(chalet({ w: 0.3, d: 0.2, floors: 3, wall: WOOD, plaster: 1, base: 0xf1e6d2, wide: true, balconies: false, roof: SHINGLE, snow: 0.88, shutters: 0x44633f }), -0.07, -0.05), ...moved(chalet({ w: 0.18, d: 0.34, floors: 2, wall: WOOD, plaster: 1, base: 0xe9e1cc, balconies: false, roof: SHINGLE, snow: 0.88 }), 0.16, 0)),
    () => merged(...chalet({ w: 0.42, d: 0.26, floors: 3, wall: WOOD, plaster: 1, base: 0xf4ead8, shape: 'hip', balconies: false, roof: SLATE, snow: 0.88, shutters: 0xf3ead8 }), ...sign(FLOOR * 1.02, 0.137, 0x3c5e4a, 0.12)),
  ],
  familyHotel: [
    () => merged(...moved(chalet({ w: 0.38, d: 0.22, floors: 4, wide: true, roof: COPPER, snow: 0.88 }), 0.05, -0.05), ...moved(chalet({ w: 0.24, d: 0.32, floors: 4, roof: COPPER, snow: 0.88 }), -0.17, 0.03), ...flag(0.24, 0.16, 0xe0402f)),
    () => merged(...chalet({ w: 0.44, d: 0.26, floors: 4, plaster: 2, base: 0xf5efe2, wall: 0xb9854f, shape: 'hip', roof: RED, snow: 0.88, shutters: 0xa8402f }), ...tower(0.22, 0.1, 0.062, 5, 0xf5efe2, RED), ...flag(-0.24, 0.17, 0x2f7de1)),
    () => merged(...[-0.17, 0, 0.17].flatMap((x, i) => moved(chalet({ w: 0.17, d: 0.28, floors: 3 + (i % 2), plaster: 1, base: 0x9a948c, wall: [0x6d4229, 0x9c6b43, 0x6d4229][i], roof: SLATE, snow: 0.88, balcony: 0xd9b98a }), x, (i % 2) * 0.03))),
    () => merged(...moved(chalet({ w: 0.46, d: 0.2, floors: 5, plaster: 5, base: 0xe7dccb, shape: 'flat', roof: 0x6b5546, snow: 0.88, balcony: 0xb07a48 }), 0, -0.05), ...moved(chalet({ w: 0.28, d: 0.12, floors: 1, plaster: 1, base: 0xb07a48, shape: 'flat', balconies: false, snow: 0.88 }), 0, 0.12)),
  ],
  luxuryHotel: [
    () =>
      merged(
        ...moved(chalet({ w: 0.62, d: 0.22, floors: 4, wall: WOOD, plaster: 2, base: 0xf7e8c9, wide: true, roof: COPPER, snow: 0.88 }), 0, -0.05),
        ...moved(chalet({ w: 0.24, d: 0.34, floors: 6, wall: WOOD, plaster: 3, base: 0xfaf0d9, roof: COPPER, snow: 0.88 }), 0, 0),
        ...tower(-0.31, 0.06, 0.075, 6, 0xfaf0d9, COPPER), ...tower(0.31, 0.06, 0.075, 6, 0xfaf0d9, COPPER),
        box(0.16, 0.01, 0.1, 0, 0.075, 0.21, 0xc9a227), ...flag(-0.13, 0.27, 0xc9a227), ...flag(0.13, 0.27, 0xc9a227),
      ),
    () =>
      merged(
        ...moved(chalet({ w: 0.36, d: 0.24, floors: 7, plaster: 7, base: 0x4a4f5a, shape: 'flat', roof: SLATE, snow: 0.88, balcony: 0xe9edf2 }), -0.12, -0.04),
        ...moved(chalet({ w: 0.3, d: 0.28, floors: 4, plaster: 4, base: 0xf1ece2, shape: 'flat', roof: SLATE, snow: 0.88, balcony: 0x4a4f5a }), 0.2, 0),
        box(0.2, 0.012, 0.1, -0.1, 0.078, 0.14, 0xc9a227), box(0.26, 0.008, 0.09, 0.2, 0.012, 0.2, 0x4fb3d9),
      ),
    () =>
      merged(
        ...chalet({ w: 0.6, d: 0.28, floors: 5, wall: WOOD, plaster: 2, base: 0xf7e8c9, shape: 'hip', roof: SLATE, snow: 0.88, shutters: 0xfaf5ea, balcony: 0xfaf5ea }),
        ...[-0.29, 0.29].flatMap(x => tower(x, 0.13, 0.065, 6, 0xfaf0d9, SLATE)), ...flag(0, 0.24, 0xc9a227),
      ),
  ],
  chalets: [
    () =>
      merged(
        ...[[-0.17, -0.1, 0.25], [0.17, -0.1, -0.25], [0, 0.13, 0]].flatMap(([x, z, turn], i) => moved(chalet({ w: 0.2, d: 0.18, floors: 2, plaster: 1, base: STONE, wall: [0x5a3623, 0x6d4229, 0x4a2f20][i], wide: true, roof: SLATE, snow: 0.88, balcony: 0x9c6b43 }), x, z, turn)),
        ...[[-0.2, 0.09], [0.2, 0.09]].flatMap(([x, z]) => [painted(new THREE.CylinderGeometry(0.036, 0.036, 0.022, 16).translate(x, 0.011, z), DARK_WOOD), painted(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 16).translate(x, 0.022, z), 0x4fb3d9)]),
      ),
    () =>
      merged(
        ...[-0.2, 0, 0.2].flatMap((x, i) => moved(chalet({ w: 0.17, d: 0.22, floors: 2, plaster: 2, base: [0xf1ece2, 0x4a4f5a, 0xf1ece2][i], shape: 'flat', roof: 0x5a3623, snow: 0.88, balcony: 0x9c6b43 }), x, i === 1 ? -0.06 : 0.02)),
        box(0.14, 0.008, 0.08, 0, 0.012, 0.14, 0x4fb3d9),
      ),
  ],
  fine: [
    () => merged(...moved(chalet({ w: 0.26, d: 0.2, floors: 2, wall: WOOD, plaster: 1, base: 0xf7f1e3, shape: 'hip', roof: SLATE, snow: 0.88, shutters: 0x2b3350, balconies: false }), 0, -0.05), box(0.12, 0.008, 0.1, 0, 0.078, 0.09, 0x7a1f35), ...[-0.055, 0.055].map(x => box(0.005, 0.078, 0.005, x, 0.039, 0.135, 0xc9a227)), box(0.07, 0.006, 0.13, 0, 0.004, 0.115, 0xa3263f), ...[-0.1, 0.1].flatMap(x => [box(0.03, 0.03, 0.03, x, 0.015, 0.075, STONE), painted(new THREE.ConeGeometry(0.022, 0.07, 8).translate(x, 0.062, 0.075), 0x2f6b4f)])),
    () => merged(...moved(chalet({ w: 0.24, d: 0.2, floors: 1, plaster: 1, base: 0x2b3350, shape: 'flat', roof: SLATE, snow: 0.88, balconies: false }), 0, -0.05), ...tower(0.12, -0.05, 0.055, 3, 0xf7f1e3, 0x2b3350), box(0.07, 0.006, 0.13, 0, 0.004, 0.115, 0xa3263f), ...sign(FLOOR + 0.012, 0.055, 0xc9a227)),
  ],
  bar: [
    () => merged(...moved(chalet({ w: 0.24, d: 0.17, floors: 1, plaster: 0, wall: DARK_WOOD, roof: SLATE, snow: 0.88 }), 0, -0.05), ...sign(FLOOR + 0.02, 0.045, 0xf23fa8, 0.16), ...terrace(0.26, 0.11, 0.1, 0xffd23f), ...[-0.12, -0.06, 0, 0.06, 0.12].map((x, i) => painted(new THREE.SphereGeometry(near ? 0.0045 : 0.007, 10, 8).translate(x, 0.115, 0.155), [0xf23fa8, 0xffd23f, 0x3fd0f2][i % 3])), box(0.26, 0.003, 0.003, 0, 0.122, 0.155, 0x2a2f3c), ...[-0.13, 0.13].map(x => box(0.005, 0.122, 0.005, x, 0.061, 0.155, 0x2a2f3c))),
    () => merged(...moved(chalet({ w: 0.22, d: 0.18, floors: 1, plaster: 1, base: 0x8f8b86, shape: 'hip', roof: SHINGLE, snow: 0.88, balconies: false }), 0, -0.05), ...sign(FLOOR + 0.012, 0.047, 0x3fd0f2, 0.15), ...terrace(0.26, 0.11, 0.11, 0xf2a71b)),
  ],
  spa: [
    () => merged(...moved(chalet({ w: 0.38, d: 0.18, floors: 2, plaster: 1, base: STONE, wall: 0xb9854f, shape: 'flat', roof: SLATE, snow: 0.88, balconies: false }), 0, -0.1), box(0.36, 0.17, 0.17, 0, -0.07, 0.1, 0xd9d3c7), box(0.3, 0.006, 0.12, 0, 0.0145, 0.1, 0x4fc3dd), ...[-0.1, 0, 0.1].map(x => painted(new THREE.SphereGeometry(0.02, 8, 6).scale(1.4, 0.7, 1).translate(x, 0.034, 0.1 + (x === 0 ? 0.02 : -0.02)), 0xeef6fa))),
    () => merged(...moved(chalet({ w: 0.24, d: 0.2, floors: 2, wall: WOOD, plaster: 1, base: 0xe9e1cc, shape: 'hip', roof: COPPER, snow: 0.88, balconies: false }), -0.1, -0.08), box(0.4, 0.17, 0.16, 0, -0.07, 0.11, 0xd9d3c7), painted(new THREE.CylinderGeometry(0.06, 0.06, 0.006, 20).translate(-0.11, 0.0145, 0.11), 0x4fc3dd), painted(new THREE.CylinderGeometry(0.075, 0.075, 0.006, 20).translate(0.08, 0.0145, 0.11), 0x4fc3dd), ...tower(0.13, -0.06, 0.06, 2, 0xe9e1cc, COPPER)),
  ],
  restaurant: [
    () => merged(...moved(chalet({ w: 0.24, d: 0.2, floors: 2, roof: RED, snow: 0.88, shutters: 0xa8402f }), 0, -0.05), ...terrace(0.28, 0.12, 0.12, 0xd9482b)),
    () => merged(...moved(chalet({ w: 0.26, d: 0.18, floors: 1, plaster: 1, base: STONE, roof: SHINGLE, snow: 0.88, wide: true }), 0, -0.05), ...terrace(0.28, 0.12, 0.11, 0x35a853)),
    () => merged(...moved(chalet({ w: 0.26, d: 0.2, floors: 2, plaster: 2, base: GLASS, shape: 'flat', roof: SLATE, snow: 0.88, balconies: false }), 0, -0.05), ...terrace(0.3, 0.12, 0.12, 0xf4f4f4)),
    () => merged(...moved(chalet({ w: 0.24, d: 0.2, floors: 2, wall: WOOD, plaster: 1, base: 0xe9d3b0, shape: 'hip', roof: 0x5c3a24, snow: 0.88, shutters: 0x2f5d50, balconies: false }), 0, -0.05), ...terrace(0.28, 0.12, 0.12, 0x2f7de1)),
  ],
  mountainRestaurant: [
    () => merged(...moved(chalet({ w: 0.26, d: 0.18, floors: 1, plaster: 0, wall: DARK_WOOD, snow: 0.88 }), 0, -0.05), ...terrace(0.3, 0.12, 0.11, 0xf2a71b), ...flag(0.16, -0.02, 0xe0402f)),
    () => merged(...moved(chalet({ w: 0.28, d: 0.18, floors: 2, plaster: 1, base: STONE, wall: 0x9c6b43, roof: RED, wide: true, snow: 0.88 }), 0, -0.05), ...terrace(0.3, 0.12, 0.11, 0xd9482b), ...flag(-0.17, -0.02, 0x2f7de1)),
    () => merged(...moved(chalet({ w: 0.2, d: 0.2, floors: 2, wall: WOOD, plaster: 1, base: STONE, shape: 'hip', roof: SLATE, balconies: false }), 0, -0.05), ...terrace(0.26, 0.12, 0.12, 0x2f7de1), ...flag(0.14, -0.02, 0xf2a71b)),
  ],
  rental: [
    () => merged(...chalet({ w: 0.24, d: 0.17, floors: 1, plaster: 0, wall: 0xa86b3c, roof: SLATE, snow: 0.88 }), ...sign(FLOOR + 0.012, 0.092, 0xe07a1f), ...skis(-0.095, 0.103)),
    () => merged(...chalet({ w: 0.26, d: 0.17, floors: 1, base: 0x9a948c, shape: 'flat', roof: SLATE, snow: 0.88 }), ...sign(FLOOR + 0.012, 0.102, 0xf2c200), ...skis(0.03, 0.103)),
    () => merged(...chalet({ w: 0.22, d: 0.19, floors: 2, plaster: 1, base: 0xf4ead8, wall: 0x9c6b43, roof: SLATE, snow: 0.88, balconies: false }), ...sign(FLOOR + 0.012, 0.102, 0x2f7de1), ...skis(-0.095, 0.113)),
  ],
  school: [
    () => merged(...moved(chalet({ w: 0.22, d: 0.16, floors: 1, base: 0xf3ead8, roof: RED, snow: 0.88 }), 0, -0.04), ...sign(FLOOR + 0.012, 0.052, 0xe0402f), ...flag(-0.14, 0.1, 0xe0402f), ...cones()),
    () => merged(...moved(chalet({ w: 0.2, d: 0.18, floors: 1, base: 0xf4ead8, shape: 'hip', roof: SLATE, snow: 0.88 }), 0, -0.04), ...sign(FLOOR + 0.012, 0.062, 0xf2c200), ...flag(0.14, 0.1, 0xf2c200), ...cones()),
  ],
  patrol: [() => merged(...chalet({ w: 0.18, d: 0.15, floors: 1, base: 0xd8392b, snow: 0.88 }), box(0.045, 0.014, 0.008, 0, 0.115, 0.079, SNOW), box(0.014, 0.045, 0.009, 0, 0.115, 0.079, SNOW))],
  groomer: [
    () => merged(...moved(chalet({ w: 0.28, d: 0.18, floors: 1, base: 0xaeb6c2, balconies: false, wide: true, roof: SLATE, snow: 0.88 }), 0, -0.05), ...[-0.07, 0.07].map(x => box(0.1, 0.07, 0.01, x, 0.036, 0.042, 0x5f6b7d)), ...groomerParts(0.125)),
    () => merged(...moved(chalet({ w: 0.28, d: 0.18, floors: 1, base: 0xb9b0a2, balconies: false, shape: 'flat', roof: 0x5f6b7d, snow: 0.88 }), 0, -0.05), ...[-0.07, 0.07].map(x => box(0.1, 0.07, 0.01, x, 0.036, 0.042, 0x47505f)), ...groomerParts(0.125)),
  ],
  housing: [
    () => merged(...row([0xe9d3b0, 0xf1ece2, 0xdcc3a0], 2, [RED, SLATE])),
    () => merged(...chalet({ w: 0.36, d: 0.18, floors: 4, plaster: 4, base: 0xcfd3d6, shape: 'flat', roof: 0x8a6f5a, snow: 0.88, balcony: 0x9c6b43 })),
    () => merged(...row([0xf1ece2, 0xe9dcc0, 0xe9d3b0], 2, [SHINGLE, COPPER])),
    () => merged(...chalet({ w: 0.36, d: 0.19, floors: 3, plaster: 1, base: 0xb9b0a2, wall: 0x8d6a4a, wide: true, roof: COPPER, snow: 0.88 })),
  ],
  parking: [() => parkingLot(0), () => parkingLot(3)],
  station: [
    () =>
      merged(
        ...moved(chalet({ w: 0.42, d: 0.18, floors: 2, wall: WOOD, plaster: 1, base: 0xf0dcae, wide: true, roof: RED, snow: 0.88, shutters: 0x2f5d50, balconies: false }), 0, 0.02),
        ...tower(-0.24, 0.05, 0.05, 4, 0xf0dcae, RED),
        painted(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 18).rotateX(Math.PI / 2).translate(0, FLOOR * 2 + 0.02, 0.118), 0xf8fafc),
        box(0.56, 0.018, 0.07, 0, 0.009, -0.16, 0xb9b4ad), box(0.5, 0.008, 0.09, 0, 0.1, -0.15, 0x6d4229),
        ...[-0.2, 0, 0.2].map(x => box(0.008, 0.1, 0.008, x, 0.05, -0.17, 0x4c5568)),
      ),
  ],
  power: [
    () =>
      merged(
        box(0.24, 0.3, 0.17, -0.04, -0.03, 0, 0xc4cad3), box(0.25, 0.012, 0.18, -0.04, 0.126, 0, SNOW),
        ...[-0.1, -0.02].map(x => box(0.05, 0.05, 0.006, x, 0.04, 0.087, 0x5f6b7d)),
        painted(new THREE.CylinderGeometry(0.022, 0.028, 0.34, 12).translate(0.12, 0.13, -0.04), 0xb8574a), painted(new THREE.CylinderGeometry(0.023, 0.023, 0.03, 12).translate(0.12, 0.27, -0.04), SNOW),
        ...[0.1, 0.16].map(x => box(0.035, 0.05, 0.035, x, 0.025, 0.07, 0x49705c)),
      ),
  ],
};

/** Rows of parked cars. */
function parkingLot(shift: number): Geometry {
  const colors = [0xd8392b, 0x2f7de1, 0xf4f4f4, 0x30343f, 0xe2a72e, 0x7a8b99, 0x35a853];
  const parts = [box(0.46, 0.2, 0.4, 0, -0.096, 0, 0x7d8490), ...[-0.215, 0.215].flatMap(x => [box(0.006, 0.12, 0.006, x, 0.06, 0, 0x2a2f3c), box(0.02, 0.014, 0.02, x, 0.125, 0, GLASS)])];
  for (let i = 0; i < 24; i++) {
    if ((i * 5 + shift) % 7 === 0) continue;
    const [x, z] = [((i % 8) - 3.5) * 0.052, (Math.floor(i / 8) - 1) * 0.13];
    parts.push(box(0.033, 0.016, 0.072, x, 0.018, z, colors[(i * 3 + shift) % 7]), box(0.029, 0.013, 0.038, x, 0.032, z - 0.004, 0x9fb4c9));
    if (i % 2) parts.push(box(0.03, 0.005, 0.04, x, 0.041, z - 0.004, SNOW));
  }
  return merged(...parts);
}

function cones(): Geometry[] {
  return [-0.06, 0, 0.06, 0.12].map((x, i) => painted(new THREE.ConeGeometry(0.014, 0.04, 8).translate(x, 0.02, 0.12), i % 2 ? 0x2f7de1 : 0xf2a71b));
}

/** Private houses that were there before the resort. */
const COTTAGES: House[] = [
  { w: 0.19, d: 0.19, floors: 3, base: 0xf4ead8, wall: 0x6d4229, roof: SHINGLE, shop: 0x8f3a2e },
  { w: 0.21, d: 0.17, floors: 2, wide: true, wall: 0x8a5733, roof: SLATE, shutters: 0x8f3a2e },
  { w: 0.18, d: 0.19, floors: 2, plaster: 1, base: STONE, wall: 0x5a3623, roof: SHINGLE, shop: 0x3c5e4a, balcony: 0x9c6b43 },
  { w: 0.19, d: 0.18, floors: 3, plaster: 2, base: 0xf5efe2, wall: 0x8a5733, roof: RED, shutters: 0x34476a },
  { w: 0.17, d: 0.19, floors: 2, base: 0xe9d3b0, wall: 0x6d4229, roof: SLATE, shop: 0x34476a },
  { w: 0.22, d: 0.17, floors: 2, plaster: 2, base: 0xf3ead8, wide: true, roof: SHINGLE, shutters: 0x8f3a2e, balcony: 0x6d4229 },
  { w: 0.18, d: 0.18, floors: 2, plaster: 1, base: STONE, wall: 0xb9854f, roof: SLATE, shop: 0xb98a3e },
];
export const cottage = (style: number): Geometry => {
  const { w } = COTTAGES[style % COTTAGES.length];
  const pile = [0, 1, 2].map(i => box(0.028, 0.012, 0.05 - i * 0.012, w / 2 + 0.02, 0.006 + i * 0.012, 0, i % 2 ? 0xb98a5a : 0x94663d));
  return merged(...chalet(COTTAGES[style % COTTAGES.length]), ...pile);
};

/** Niseko has a wooden tower with a roof for every floor instead. */
export function pagoda(): Geometry {
  const [red, dark] = [0x8f3a2e, 0x2b2422];
  const floors = [[0.2, 0], [0.165, 0.14], [0.13, 0.27]];
  return merged(
    box(0.27, 0.2, 0.27, 0, -0.085, 0, STONE), box(0.09, 0.012, 0.05, 0, 0.004, 0.155, STONE),
    ...floors.flatMap(([w, y], i) => [
      box(w, 0.105, w, 0, y + 0.06, 0, 0xf4ead8),
      ...[-1, 0, 1].flatMap(k => [-1, 1].flatMap(side => [box(0.009, 0.105, 0.009, k * (w / 2 - 0.002), y + 0.06, (side * w) / 2, red), box(0.009, 0.105, 0.009, (side * w) / 2, y + 0.06, k * (w / 2 - 0.002), red)])),
      ...[-1, 1].flatMap(k => [-1, 1].flatMap(side => [box(w * 0.3, 0.05, 0.005, k * w * 0.24, y + 0.06, (side * w) / 2, GLASS), box(0.005, 0.05, w * 0.3, (side * w) / 2, y + 0.06, k * w * 0.24, GLASS)])),
      pyramid(w + 0.13, w + 0.13, 0.062, y + 0.11, dark), pyramid(w + 0.115, w + 0.115, 0.057, y + 0.124, SNOW), box(w + 0.135, 0.007, w + 0.135, 0, y + 0.111, 0, red),
      ...bulbs(...([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([x, z], k, all): [Spot, Spot] => {
        const [r, [nx, nz]] = [w / 2 + 0.066, all[(k + 1) % 4]];
        return [[x * r, y + 0.108, z * r], [nx * r, y + 0.108, nz * r]];
      })).filter((_, k) => i === 0 || k % 2 === 0),
    ]),
    painted(new THREE.CylinderGeometry(0.003, 0.005, 0.12, 8).translate(0, 0.49, 0), 0xc9a227), ...[0, 1, 2].map(i => painted(new THREE.CylinderGeometry(0.012 - i * 0.002, 0.012 - i * 0.002, 0.004, 12).translate(0, 0.47 + i * 0.022, 0), 0xc9a227)),
  );
}

export function church(): Geometry {
  const wall = 0xfaf5ea;
  const roof = [chevron(0.2, 0.13, 0.32, 0.016, 0.15, 0x54382c), blanket(0.185, 0.13, 0.31, 0.02, 0.17), gable(0.15, 0.1, 0.28, 0.15, wall)];
  return merged(
    box(0.15, 0.36, 0.28, 0, -0.03, 0, wall),
    ...roof,
    ...[-0.08, 0, 0.08].flatMap(z => [-1, 1].map(side => box(0.006, 0.07, 0.025, side * 0.076, 0.085, z, GLASS))),
    box(0.1, 0.62, 0.1, 0, 0.1, 0.17, wall),
    box(0.115, 0.012, 0.115, 0, 0.41, 0.17, STONE),
    painted(new THREE.ConeGeometry(0.082, 0.26, 4).rotateY(Math.PI / 4).translate(0, 0.545, 0.17), 0x6d3a30),
    painted(new THREE.CylinderGeometry(0.03, 0.03, 0.106, 18).rotateX(Math.PI / 2).translate(0, 0.35, 0.17), 0x2b3350),
    // The clock, always a little before three.
    ...Array.from({ length: 12 }, (_, i) => box(0.003, i % 3 ? 0.004 : 0.008, 0.002, Math.sin((i * Math.PI) / 6) * 0.025, 0.35 + Math.cos((i * Math.PI) / 6) * 0.025, 0.2235, 0xc9a227)),
    box(0.0028, 0.021, 0.002, 0, 0.3595, 0.2245, 0xf6f1e7), box(0.015, 0.0034, 0.002, 0.0065, 0.35, 0.2245, 0xf6f1e7),
    box(0.005, 0.05, 0.005, 0, 0.69, 0.17, 0xc9a227),
    box(0.025, 0.005, 0.005, 0, 0.7, 0.17, 0xc9a227),
    box(0.036, 0.06, 0.006, 0, 0.03, 0.222, DARK_WOOD),
  );
}

export const lamp = (): Geometry =>
  merged(
    painted(new THREE.CylinderGeometry(0.0022, 0.0034, 0.118, 8).translate(0, 0.059, 0), 0x2a2f3c), painted(new THREE.CylinderGeometry(0.0055, 0.0065, 0.012, 8).translate(0, 0.006, 0), 0x2a2f3c),
    painted(new THREE.CylinderGeometry(0.0105, 0.0065, 0.02, 6).translate(0, 0.128, 0), GLASS), painted(new THREE.ConeGeometry(0.014, 0.008, 6).translate(0, 0.142, 0), 0x2a2f3c), painted(new THREE.CylinderGeometry(0.0075, 0.0075, 0.002, 6).translate(0, 0.118, 0), 0x2a2f3c),
  );

export const car = (): Geometry =>
  merged(
    box(0.034, 0.016, 0.075, 0, 0.016, 0, 0xffffff),
    box(0.03, 0.014, 0.04, 0, 0.03, -0.004, 0x9fb4c9),
    ...[-0.024, 0.024].map(z => box(0.037, 0.012, 0.014, 0, 0.007, z, 0x222222)),
  );

// Small things around the village

const STALLS = [0x8f3a2e, 0x3c5e4a, 0xb98a3e, 0x34476a];
const stall = (style: number): Geometry => {
  const cloth = STALLS[style % STALLS.length];
  const goods = [0xe0402f, 0xf2c200, 0x8d5fb0, 0xc07a35, 0x35a853];
  return merged(
    // A counter with a shelf below it and a wall behind.
    box(0.09, 0.0035, 0.022, 0, 0.0335, 0.0115, 0xb98a5a), box(0.086, 0.029, 0.004, 0, 0.0165, 0.0195, WOOD), box(0.086, 0.066, 0.003, 0, 0.033, -0.0205, DARK_WOOD), box(0.08, 0.002, 0.012, 0, 0.052, -0.014, WOOD),
    ...[-0.0425, 0.0425].flatMap(x => [box(0.004, 0.086, 0.004, x, 0.043, 0.0205, DARK_WOOD), box(0.004, 0.072, 0.004, x, 0.036, -0.0205, DARK_WOOD), box(0.0025, 0.03, 0.038, x, 0.0165, 0, WOOD)]),
    // A roof of boards with thick snow, a border in the color of the hut and lights along it.
    ...[-1, 1].map(side => box(0.003, 0.03, 0.04, side * 0.0425, 0.062, 0, WOOD)),
    gable(0.092, 0.03, 0.044, 0.08, DARK_WOOD), chevron(0.112, 0.036, 0.07, 0.006, 0.081, 0x54382c), blanket(0.108, 0.036, 0.067, 0.012, 0.0905),
    box(0.096, 0.011, 0.003, 0, 0.0755, 0.0235, cloth),
    ...bulbs([[-0.055, 0.078, 0.037], [0, 0.114, 0.037]], [[0, 0.114, 0.037], [0.055, 0.078, 0.037]]),
    box(0.078, 0.003, 0.003, 0, 0.0715, -0.018, GLASS),
    // Fruit, jars and gingerbread.
    ...Array.from({ length: 24 }, (_, i) => painted(new THREE.SphereGeometry(0.0021, 6, 5).translate(-0.036 + (i % 8) * 0.0052 + (i > 15 ? 0.0026 : 0), 0.0372 + (i > 15 ? 0.003 : 0), 0.007 + (Math.floor(i / 8) % 2) * 0.0052), goods[(i + style) % 2 ? 0 : 4])),
    ...Array.from({ length: 6 }, (_, i) => painted(new THREE.CylinderGeometry(0.0022, 0.0022, 0.006, 8).translate(0.012 + i * 0.0052, 0.0385, 0.007 + (i % 2) * 0.006), goods[(i + style) % 5])),
    ...Array.from({ length: 9 }, (_, i) => painted(new THREE.CylinderGeometry(0.0023, 0.0023, 0.0065, 8).translate(-0.034 + i * 0.0085, 0.0563, -0.014), goods[(i * 2 + style) % 5])),
    painted(new THREE.SphereGeometry(0.0042, 8, 6).translate(0, 0.076, 0.012), GLASS), box(0.0008, 0.012, 0.0008, 0, 0.083, 0.012, 0x2a2f3c),
  );
};

const festiveTree = (): Geometry =>
  merged(
    box(0.02, 0.05, 0.02, 0, 0.02, 0, DARK_WOOD), painted(new THREE.CylinderGeometry(0.05, 0.055, 0.016, 12).translate(0, 0.006, 0), STONE),
    ...[[0.1, 0.11, 0.09], [0.086, 0.105, 0.145], [0.07, 0.1, 0.2], [0.052, 0.09, 0.255], [0.032, 0.08, 0.305]].map(([r, h, y], i) => painted(new THREE.ConeGeometry(r, h, 14).rotateY(i).translate(0, y, 0), i % 2 ? 0x2c5e46 : 0x27543f)),
    ...Array.from({ length: 84 }, (_, i) => {
      const f = i / 84;
      const [r, a] = [0.099 * (1 - f) + 0.004, i * 0.62];
      return painted(new THREE.OctahedronGeometry(i % 6 ? 0.0042 : 0.0062).translate(Math.cos(a) * r, 0.045 + f * 0.285, Math.sin(a) * r), i % 6 ? GLASS : [0xb0402f, 0xc9a227][(i / 6) % 2]);
    }),
    ...[0, 1].map(i => painted(new THREE.OctahedronGeometry(0.017).scale(i ? 0.4 : 1, i ? 1 : 0.4, 0.4).translate(0, 0.36, 0), GLASS)),
  );

const snowman = (): Geometry =>
  merged(
    ...[[0.017, 0.013], [0.012, 0.035], [0.008, 0.051]].map(([r, y]) => painted(new THREE.SphereGeometry(r, 10, 8).translate(0, y, 0), 0xf6f9ff)),
    painted(new THREE.ConeGeometry(0.002, 0.012, 6).rotateX(Math.PI / 2).translate(0, 0.051, 0.012), 0xf07a1f), box(0.014, 0.01, 0.014, 0, 0.062, 0, 0x20242e), box(0.02, 0.004, 0.02, 0, 0.043, 0, 0xd8392b),
  );

const bench = (): Geometry => merged(box(0.05, 0.004, 0.016, 0, 0.014, 0, WOOD), box(0.05, 0.014, 0.003, 0, 0.024, -0.008, WOOD), box(0.004, 0.014, 0.014, -0.02, 0.007, 0, DARK_WOOD), box(0.004, 0.014, 0.014, 0.02, 0.007, 0, DARK_WOOD));

const parking = (): Geometry =>
  merged(
    box(0.27, 0.004, 0.12, 0, 0.002, 0, 0x7d8490),
    ...[0xd8392b, 0x2f7de1, 0xf4f4f4, 0x30343f, 0xe2a72e].flatMap((hex, i) => {
      const x = (i - 2) * 0.05;
      return [box(0.032, 0.016, 0.07, x, 0.018, 0, hex), box(0.028, 0.013, 0.038, x, 0.032, -0.004, 0x9fb4c9), box(0.03, 0.005, 0.04, x, 0.041, -0.004, SNOW)];
    }),
  );

const busStop = (): Geometry =>
  merged(
    box(0.1, 0.005, 0.045, 0, 0.075, 0, 0x2f6fa8), box(0.1, 0.06, 0.003, 0, 0.042, -0.02, 0x9cc4e4), box(0.07, 0.004, 0.014, 0, 0.018, -0.008, WOOD),
    ...[-0.046, 0.046].map(x => box(0.004, 0.075, 0.004, x, 0.037, 0.018, 0x4c5568)), box(0.03, 0.004, 0.01, 0, 0.07, 0, GLASS), box(0.022, 0.022, 0.003, 0.065, 0.09, 0, 0xf2c200), box(0.003, 0.09, 0.003, 0.065, 0.045, 0, 0x4c5568),
  );

/** Skis standing in a rack. */
const rack = (): Geometry =>
  merged(
    ...[-0.05, 0.05].map(x => box(0.004, 0.034, 0.004, x, 0.017, 0, DARK_WOOD)), box(0.106, 0.004, 0.005, 0, 0.032, 0, WOOD),
    ...Array.from({ length: 12 }, (_, i) => painted(new THREE.BoxGeometry(0.0032, 0.052, 0.0016).rotateX(-0.16).translate(-0.045 + i * 0.0082, 0.026, 0.005), [0x34476a, 0x8f3a2e, 0xf1ece2, 0x20242e, 0xb98a3e][i % 5])),
  );

/** A map of the slopes on two posts, under a small roof. */
const board = (): Geometry =>
  merged(
    ...[-0.042, 0.042].map(x => box(0.005, 0.075, 0.005, x, 0.037, 0, DARK_WOOD)), box(0.08, 0.042, 0.004, 0, 0.048, 0, 0xcfe2f0),
    ...[[-0.02, 0x3c8a55], [0, 0x3568b0], [0.018, 0xb0402f]].map(([x, hex]) => painted(new THREE.BoxGeometry(0.003, 0.034, 0.001).rotateZ(x * 18).translate(x, 0.047, 0.0027), hex)),
    chevron(0.108, 0.012, 0.03, 0.005, 0.077, 0x54382c), blanket(0.104, 0.012, 0.028, 0.008, 0.083), box(0.07, 0.003, 0.004, 0, 0.0715, 0.005, GLASS),
  );

/** Next to someone on skis streets keep their width while everything else shrinks, so what hangs over them is drawn half as wide. */
const slim = (parts: Geometry[], x: number): Geometry[] => (near ? parts.map(p => p.translate(-x, 0, 0).scale(OVERHEAD, 1, 1).translate(x, 0, 0)) : parts);
/** How large that is from close by. */
export const OVERHEAD = 0.5;

/** A gate over a street: timber with a lit beam, `w` wide. */
const gate = (w: number): Geometry =>
  merged(
    ...[-1, 1].flatMap(s => slim([box(0.012, 0.125, 0.012, (s * w) / 2, 0.055, 0, DARK_WOOD), box(0.022, 0.03, 0.022, (s * w) / 2, 0.01, 0, STONE), painted(new THREE.BoxGeometry(0.04, 0.006, 0.006).rotateZ(s * 0.8).translate(s * (w / 2 - 0.015), 0.1, 0), DARK_WOOD)], (s * w) / 2)),
    box(w + 0.03, 0.012, 0.014, 0, 0.12, 0, DARK_WOOD), chevron(w + 0.05, 0.022, 0.05, 0.007, 0.13, 0x54382c), blanket(w + 0.044, 0.022, 0.047, 0.012, 0.14),
    box(w * 0.62, 0.02, 0.006, 0, 0.099, 0, 0x6d4229), ...(near ? [] : bulbs([[-w * 0.3, 0.088, 0.004], [w * 0.3, 0.088, 0.004]], [[-w / 2, 0.125, 0.028], [0, 0.147, 0.028]], [[0, 0.147, 0.028], [w / 2, 0.125, 0.028]])),
  );
/** The gate of a shrine. */
const torii = (w: number): Geometry => {
  const red = 0xa83a28;
  return merged(
    ...[-1, 1].flatMap(s => slim([painted(new THREE.CylinderGeometry(0.0065, 0.008, 0.14, 12).translate(s * w * 0.42, 0.062, 0), red), painted(new THREE.CylinderGeometry(0.011, 0.012, 0.016, 12).translate(s * w * 0.42, 0.006, 0), 0x2b2422)], s * w * 0.42)),
    box(w * 0.98, 0.008, 0.009, 0, 0.106, 0, red), box(w * 1.12, 0.011, 0.014, 0, 0.134, 0, red), box(w * 1.18, 0.006, 0.02, 0, 0.1425, 0, 0x2b2422), box(w * 1.16, 0.007, 0.018, 0, 0.149, 0, SNOW), box(0.016, 0.02, 0.006, 0, 0.12, 0.003, 0xc9a227),
  );
};

/** Lights across a street between two posts, `w` apart. Lanterns are for Niseko. */
const garland = (w: number, lanterns: boolean): Geometry => {
  const height = 0.112;
  const at = (f: number): Spot => [(f - 0.5) * w, height - Math.sin(f * Math.PI) * 0.026, 0];
  const count = lanterns ? 7 : near ? 26 : 13;
  return merged(
    ...[-1, 1].flatMap(s => [painted(new THREE.CylinderGeometry(near ? 0.0012 : 0.0022, near ? 0.0018 : 0.003, height + 0.02, 8).translate((s * w) / 2, height / 2 - 0.01, 0), 0x2a2f3c), painted(new THREE.SphereGeometry(near ? 0.002 : 0.004, 8, 6).translate((s * w) / 2, height + 0.002, 0), 0x2a2f3c)]),
    ...Array.from({ length: 16 }, (_, i) => bone(at(i / 16), at((i + 1) / 16), near ? 0.00018 : 0.0006, near ? 0.00018 : 0.0006, 0x2a2f3c, 4)),
    ...Array.from({ length: count }, (_, i) => {
      const [x, y] = at((i + 0.5) / count);
      if (!lanterns) return slim([painted(new THREE.OctahedronGeometry(near ? 0.0016 : 0.0042, near ? 1 : 0).translate(x, y - 0.003, 0), GLASS)], x);
      return slim([painted(new THREE.SphereGeometry(0.0062, 10, 8).scale(1, 1.25, 1).translate(x, y - 0.0095, 0), i % 2 ? GLASS : 0xb0402f), box(0.005, 0.002, 0.005, x, y - 0.0015, 0, 0x2b2422), box(0.005, 0.002, 0.005, x, y - 0.0175, 0, 0x2b2422)], x);
    }).flat(),
  );
};

/** A small spruce with lights in a wooden tub. */
const potted = (): Geometry =>
  merged(
    box(0.024, 0.016, 0.024, 0, 0.008, 0, WOOD), ...[[0.021, 0.03, 0.03], [0.015, 0.026, 0.046]].map(([r, h, y]) => painted(new THREE.ConeGeometry(r, h, 8).translate(0, y, 0), 0x2f5a44)), painted(new THREE.ConeGeometry(0.009, 0.014, 8).translate(0, 0.054, 0), SNOW),
    ...Array.from({ length: 9 }, (_, i) => painted(new THREE.OctahedronGeometry(0.0022).translate(Math.cos(i * 2.4) * (0.02 - i * 0.0017), 0.021 + i * 0.0038, Math.sin(i * 2.4) * (0.02 - i * 0.0017)), GLASS)),
  );

// Where people meet at night

const table = (): Geometry =>
  merged(
    painted(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 14).translate(0, 0.036, 0), 0xb98a5a), box(0.006, 0.036, 0.006, 0, 0.018, 0, DARK_WOOD), box(0.007, 0.012, 0.007, 0, 0.044, 0, GLASS),
    ...[0, 1, 2].map(i => painted(new THREE.CylinderGeometry(0.0045, 0.0035, 0.007, 8).translate(Math.sin(i * 2.1 + 0.4) * 0.017, 0.0415, Math.cos(i * 2.1 + 0.4) * 0.017), [0xd9482b, 0xf4f6fa, 0x8d5fb0][i])),
  );
const stool = (): Geometry => merged(painted(new THREE.CylinderGeometry(0.014, 0.014, 0.005, 10).translate(0, 0.021, 0), WOOD), box(0.005, 0.02, 0.005, 0, 0.01, 0, DARK_WOOD));
/** How much lower than wide the ice's fence and lights are drawn for someone on skis. */
export const LOW = 0.45;
/** Ice with a low fence and lights on strings. `x` and `z` are half its size. */
const rink = (x: number, z: number): Geometry => {
  // One more in the middle of each long side, so that the strings don't hang too far.
  const posts = [[-x, -z], [0, -z], [x, -z], [x, z], [0, z], [-x, z]];
  return merged(
    box(x * 2 + 0.02, 0.16, z * 2 + 0.02, 0, -0.077, 0, 0xf3f7fc), box(x * 2, 0.004, z * 2, 0, 0.004, 0, 0xa9d6ee),
    ...[-z, z].map(side => box(x * 2, 0.016, 0.005, 0, 0.012, side, WOOD)), box(0.005, 0.016, z * 2, x, 0.012, 0, WOOD), box(0.005, 0.016, z * 1.3, -x, 0.012, -z * 0.35, WOOD),
    ...posts.map(([px, pz]) => (near ? painted(new THREE.CylinderGeometry(0.001, 0.0014, 0.13, 8).translate(px, 0.065, pz), 0x2a2f3c) : box(0.006, 0.13, 0.006, px, 0.065, pz, 0x2a2f3c))),
    ...posts.flatMap(([px, pz], i) => {
      const [qx, qz] = posts[(i + 1) % posts.length];
      const at = (f: number): [number, number, number] => [px + (qx - px) * f, 0.13 - Math.sin(f * Math.PI) * 0.025, pz + (qz - pz) * f];
      // Whoever stands below sees the bulbs and their wire. From above, larger lights have to do.
      const count = Math.round(Math.hypot(qx - px, qz - pz) / (near ? 0.0145 : 0.036));
      return Array.from({ length: count }, (_, k) => {
        const [bx, by, bz] = at((k + 0.5) / count);
        if (!near) return [box(0.007, 0.007, 0.007, bx, by - 0.002, bz, GLASS)];
        return [painted(new THREE.SphereGeometry(0.0009, 8, 6).scale(1, 1 / LOW, 1).translate(bx, by - 0.0028, bz), GLASS), bone(at(k / count), at((k + 1) / count), 0.00016, 0.00016, 0x2a2f3c, 4)];
      }).flat();
    }),
  );
};
export const MEETING = { table, stool, rink, stall };

export const PROPS = { stall, festiveTree, snowman, bench, parking, busStop, rack, board, potted };
/** Things over a street, for how many units it is wide. */
export const OVER = { gate, torii, garland };
