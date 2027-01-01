import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grained } from './grain';
import { surfaced } from './surfaces';
import { bone, GLASS, isPlain, nightGlow, painted, SCALE } from './world';

type Geometry = THREE.BufferGeometry;
export type Vec3 = [number, number, number];
type Flat = [number, number];

/** What lifts are made of. None of these colors is used for houses, whose walls get boards, plaster or sheets. */
export const PAINT = {
  galvanized: 0xa9afb6, chrome: 0xd3d8dd, cast: 0x6c737b, black: 0x17191d, anthracite: 0x3b424b, felt: 0x24272c, rubber: 0x101113, vinyl: 0x1b1d22,
  white: 0xe6e9ec, panel: 0xc3c9cf, roller: 0xe9e6dc, red: 0xb3121b, yellow: 0xe0a800, blue: 0x17479e, concrete: 0xb4b3b0, smoke: 0x3d4c58, clear: 0xb7cbd6,
} as const;
/** How rough and how metallic each of them is. Everything else is glossy paint. */
const FINISH = new Map<number, Flat>([
  [PAINT.galvanized, [0.46, 0.62]], [PAINT.chrome, [0.2, 0.95]], [PAINT.cast, [0.5, 0.6]], [PAINT.black, [0.36, 0.1]], [PAINT.anthracite, [0.33, 0.25]], [PAINT.felt, [0.95, 0]],
  [PAINT.rubber, [0.85, 0]], [PAINT.vinyl, [0.55, 0]], [PAINT.panel, [0.42, 0.2]], [PAINT.roller, [0.5, 0]], [PAINT.concrete, [0.95, 0]], [PAINT.smoke, [0.34, 0]], [PAINT.clear, [0.1, 0]], [GLASS, [0.4, 0]],
]);
const GLOSSY: Flat = [0.28, 0];

/** Joins pieces that were built in meters, and gives each the finish of its paint. For glass the first number is how much of it can be seen. */
export function crafted(...parts: Geometry[]): Geometry {
  for (const part of parts) {
    const color = part.getAttribute('color');
    const [a, b] = FINISH.get(new THREE.Color(color.getX(0), color.getY(0), color.getZ(0)).getHex()) ?? GLOSSY;
    const finish = new Float32Array(color.count * 2);
    for (let i = 0; i < color.count; i++) finish.set([a, b], i * 2);
    part.setAttribute('finish', new THREE.BufferAttribute(finish, 2));
  }
  return mergeGeometries(parts).scale(SCALE, SCALE, SCALE);
}

function sleekMaterial(still: boolean): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  const { r, g, b } = new THREE.Color(GLASS);
  material.onBeforeCompile = shader => {
    shader.uniforms.nightGlow = nightGlow;
    shader.vertexShader = `attribute vec2 finish;\nvarying vec2 vFinish;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
    shader.fragmentShader = `uniform float nightGlow;\nvarying vec2 vFinish;\n${shader.fragmentShader}`
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = ${still ? 'mix(vFinish.x, 0.9, smoothstep(0.35, 0.6, vTop) * cap.x)' : 'vFinish.x'};`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n metalnessFactor = ${still ? 'vFinish.y * (1.0 - smoothstep(0.35, 0.6, vTop) * cap.x)' : 'vFinish.y'};`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * (0.35 + nightGlow * 1.5) * step(distance(vColor.rgb, vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})), 0.03);`);
  };
  return grained(surfaced(material), { name: still ? 'sleek-still' : 'sleek', look: 'thing', still, amount: 0.3, caps: still ? 'roof' : undefined });
}
/** Painted and bare metal that shines. The second one never moves, and snow falls on it. */
export const sleek = sleekMaterial(false);
export const stillSleek = sleekMaterial(true);

/** Glass: clear when you look straight through it, and a mirror of the sky from the side. */
export const pane = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.06, metalness: 0, depthWrite: false, side: THREE.DoubleSide });
pane.onBeforeCompile = shader => {
  shader.vertexShader = `attribute vec2 finish;\nvarying vec2 vFinish;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
  shader.fragmentShader = `varying vec2 vFinish;\n${shader.fragmentShader}`.replace(
    '#include <opaque_fragment>',
    `float slanted = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
    vec3 mirrored = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
    outgoingLight = outgoingLight + mirrored * (1.0 + slanted * 2.0);
    diffuseColor.a = clamp(vFinish.x + slanted * 0.5 + dot(mirrored, vec3(0.33)) * 0.6, 0.0, 0.94);
    #include <opaque_fragment>`,
  );
};
pane.customProgramCacheKey = () => 'pane';

/** A bent pipe through these points, with round corners. */
export function pipe(points: Vec3[], r: number, hex: number, bend = 0.12, sides = 8): Geometry {
  if (isPlain()) return mergeGeometries(points.slice(1).map((p, i) => bone(points[i], p, r, r, hex, 3)));
  const at = points.map(p => new THREE.Vector3(...p));
  const way = new THREE.CurvePath<THREE.Vector3>();
  let from = at[0];
  for (let i = 1; i < at.length - 1; i++) {
    const [a, b, c] = [at[i - 1], at[i], at[i + 1]];
    const reach = (p: THREE.Vector3) => b.clone().lerp(p, Math.min(0.48, bend / (b.distanceTo(p) || 1)));
    const [into, out] = [reach(a), reach(c)];
    way.add(new THREE.LineCurve3(from, into));
    way.add(new THREE.QuadraticBezierCurve3(into, b, out));
    from = out;
  }
  way.add(new THREE.LineCurve3(from, at[at.length - 1]));
  if (at.length === 2) return bone(points[0], points[1], r, r, hex, sides);
  // One ring at each end of a straight piece, and a few around each corner.
  const rings = way.curves.flatMap((curve, i) => (i % 2 ? [0.25, 0.5, 0.75, 1] : i ? [1] : [0, 1]).map(t => ({ p: curve.getPoint(t), way: curve.getTangent(t) })));
  const spots: number[] = [];
  const index: number[] = [];
  let side = new THREE.Vector3(0.31, 0.17, 0.93).cross(rings[0].way).normalize();
  rings.forEach(({ p, way: ahead }, k) => {
    side = side.clone().addScaledVector(ahead, -side.dot(ahead)).normalize();
    const up = ahead.clone().cross(side);
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const q = p.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
      spots.push(q.x, q.y, q.z);
      if (!k) continue;
      const [b, c] = [(k - 1) * sides + i, (k - 1) * sides + ((i + 1) % sides)];
      index.push(b, c, b + sides, c, c + sides, b + sides);
    }
  });
  const n = rings.length * sides;
  for (const [end, flip] of [[0, 1], [n - sides, 0]]) for (let i = 1; i < sides - 1; i++) index.push(end, end + i + (flip ? 1 : 0), end + i + (flip ? 0 : 1));
  return painted(surface(spots, index), hex);
}
const surface = (spots: number[], index: number[]): Geometry => {
  const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)).setIndex(index);
  shape.computeVertexNormals();
  return shape;
};

/** A plate with this outline, `thick` deep around z = 0, with soft edges and holes. */
export function plate(outline: Flat[], thick: number, hex: number, { holes = [], soft = 0.012 }: { holes?: Flat[][]; soft?: number } = {}): Geometry {
  const shape = new THREE.Shape(outline.map(p => new THREE.Vector2(...p)));
  shape.holes.push(...holes.map(h => new THREE.Path(h.map(p => new THREE.Vector2(...p)))));
  if (isPlain()) soft = 0;
  const depth = thick - soft * 2;
  return painted(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: soft > 0, bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 2, steps: 1, curveSegments: 1 }).translate(0, 0, -depth / 2), hex);
}
/** The same, standing so that its outline is seen from the right or left: outlines are [z, y], and it is `thick` wide around x = 0. */
export const sidePlate = (outline: Flat[], thick: number, hex: number, options?: Parameters<typeof plate>[3]): Geometry => plate(outline.map(([z, y]): Flat => [-z, y]).reverse(), thick, hex, options).rotateY(Math.PI / 2);

/** A skin that follows `line`, [x, y] spots from one end to the other, from `from` to `to` along z. It is seen from both sides, unless it is glass. */
export function skin(line: Flat[], from: number, to: number, hex: number, both = true): Geometry {
  const spots: number[] = [];
  const index: number[] = [];
  const sheet = (off: number, flip: boolean) => {
    const start = spots.length / 3;
    line.forEach(([x, y], i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, ny] = [((b[1] - a[1]) / far) * off, (-(b[0] - a[0]) / far) * off];
      for (const z of [from, to]) spots.push(x + nx, y + ny, z);
      if (!i) return;
      const k = start + i * 2;
      index.push(...(flip ? [k - 2, k - 1, k, k - 1, k + 1, k] : [k - 2, k, k - 1, k - 1, k, k + 1]));
    });
  };
  sheet(0, false);
  if (both) sheet(-0.012, true);
  return painted(surface(spots, index), hex);
}

/** A wheel whose axle points along x or y: a tire around a disc with holes. */
export function sheave(radius: number, wide: number, at: Vec3, tire: number, hub: number, axis: 'x' | 'y' = 'x', sides = 22): Geometry[] {
  if (isPlain()) return [painted(new THREE.CylinderGeometry(radius, radius, wide, 8).rotateZ(axis === 'x' ? Math.PI / 2 : 0).translate(...at), tire)];
  const ring = new THREE.LatheGeometry([[radius * 0.72, -wide / 2], [radius * 0.97, -wide / 2], [radius, -wide * 0.3], [radius * 0.95, 0], [radius, wide * 0.3], [radius * 0.97, wide / 2], [radius * 0.72, wide / 2]].map(p => new THREE.Vector2(...(p as Flat))), sides);
  const pieces = [painted(ring, tire), painted(new THREE.CylinderGeometry(radius * 0.74, radius * 0.74, wide * 0.62, sides), hub), painted(new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, wide * 1.25, 10), PAINT.cast)];
  for (let i = 0; i < 5; i++) pieces.push(painted(new THREE.CylinderGeometry(radius * 0.13, radius * 0.13, wide * 0.68, 7).translate(Math.cos(i * 1.2566) * radius * 0.48, 0, Math.sin(i * 1.2566) * radius * 0.48), PAINT.black));
  return pieces.map(p => (axis === 'x' ? p.rotateZ(Math.PI / 2) : p).translate(...at));
}
/** A spring from one point to another. */
export function spring(from: Vec3, to: Vec3, radius: number, wire: number, turns: number, hex: number): Geometry[] {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  if (isPlain()) return [bone(from, to, radius, radius, hex, 3)];
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
  return Array.from({ length: turns }, (_, i) => {
    const p = a.clone().lerp(b, (i + 0.5) / turns);
    return painted(new THREE.TorusGeometry(radius, wire, 5, 12).applyQuaternion(turn).translate(p.x, p.y, p.z), hex);
  });
}
