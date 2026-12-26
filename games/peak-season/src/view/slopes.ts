import * as THREE from 'three';
import { SLOPE_WIDTH, type SlopeColor } from '../data/slopes';
import type { SlopeState } from '../sim/resort';
import { along, type PathPoint } from '../sim/slope';
import type { Point, Terrain } from '../sim/terrain';
import { onGround, strip } from './strips';
import { box, dispose, FORBIDDEN, merged, painted, SCALE, SLOPE_COLORS, toy } from './world';

const HALF = SLOPE_WIDTH / 2;

/** Combed snow with the curved tracks of earlier skiers. Repeats seamlessly downhill. */
function groomedSnow(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#f1f6fd';
  c.fillRect(0, 0, 512, 1024);
  for (let x = 0; x < 512; x += 8) {
    c.fillStyle = '#c3d4ea';
    c.fillRect(x, 0, 3, 1024);
  }
  // Where one pass of the groomer meets the next.
  c.fillStyle = '#a9c0de';
  for (const x of [128, 256, 384]) c.fillRect(x - 2, 0, 5, 1024);
  for (let i = 0; i < 16; i++) {
    const middle = 70 + ((i * 173) % 372);
    const wide = 18 + ((i * 37) % 46);
    const turns = 1 + (i % 3);
    for (const side of [-3, 3]) {
      c.strokeStyle = i % 2 ? '#a3bbdc77' : '#b5cae577';
      c.lineWidth = 2.2;
      c.beginPath();
      for (let y = 0; y <= 1024; y += 8) {
        const x = middle + side + Math.sin((y / 1024) * Math.PI * 2 * turns + i) * wide;
        if (y === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.MirroredRepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const bold = new THREE.MeshStandardMaterial({ ...onGround, roughness: 0.85 });
const flat = (offset: number) => () => offset;

/** The bright version used while drawing, with each part in its own color. */
export function slopePreview(terrain: Terrain, path: PathPoint[], colorAt: (i: number) => SlopeColor | null): THREE.Group {
  const group = new THREE.Group();
  // Stretches of one color each, overlapping by a point so there are no gaps.
  let start = 0;
  for (let i = 1; i <= path.length; i++) {
    if (i < path.length && colorAt(i) === colorAt(start)) continue;
    const part = path.slice(start, Math.min(path.length, i + 1));
    if (part.length > 1) {
      const name = colorAt(start);
      const edge = new THREE.Color(name ? SLOPE_COLORS[name] : FORBIDDEN);
      const middle = new THREE.Color(0xffffff).lerp(edge, 0.3);
      const rails = [-HALF, -HALF + 5, -HALF + 5.01, HALF - 5.01, HALF - 5, HALF].map((offset, k) => ({
        offset: flat(offset),
        color: k < 2 || k > 3 ? edge : middle,
        opacity: 0.95,
      }));
      const from = part[0].at;
      group.add(new THREE.Mesh(strip(terrain, part.map(p => ({ ...p, at: p.at - from })), { rails, above: 2 }), bold));
    }
    start = i;
  }
  return group;
}

/** A line on the ground around a spot. */
export function ringOnGround(terrain: Terrain, center: Point, radius: number, hex: number): THREE.LineLoop {
  const points = Array.from({ length: 72 }, (_, i) => {
    const [x, z] = [center.x + Math.cos((i / 36) * Math.PI) * radius, center.z + Math.sin((i / 36) * Math.PI) * radius];
    return new THREE.Vector3(x * SCALE, (terrain.height(x, z) + 5) * SCALE, z * SCALE);
  });
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: hex, depthTest: false }));
}

const POLE_GAP = 75;

export class SlopeViews {
  readonly group = new THREE.Group();
  private readonly models = new Map<number, { group: THREE.Group; poles: THREE.InstancedMesh; spots: THREE.Vector3[]; sign: THREE.Mesh }>();
  private readonly snow = new THREE.MeshStandardMaterial({ ...onGround, map: groomedSnow(), roughness: 0.75 });
  /** Colored borders, for seeing the slopes from far away. */
  private readonly borders = new THREE.MeshBasicMaterial({ ...onGround, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });

  constructor(private readonly terrain: Terrain) {}

  private build(slope: SlopeState): void {
    const { terrain } = this;
    const { path, id, color, length } = slope;
    const group = new THREE.Group();
    const mark = new THREE.Color(SLOPE_COLORS[color]);
    // The edges wander a little, as they do between real trees.
    const wander = (at: number, side: number) => side * (HALF + 3 + Math.sin(at / 83 + id * side) * 3.5 + Math.sin(at / 31 + id * 2 * side) * 1.6);
    const white = new THREE.Color(0xffffff).lerp(mark, 0.05);
    const rails = [
      { side: -1, inner: 0, opacity: 0 }, { side: -1, inner: 6, opacity: 1 }, { side: -1, inner: 15, opacity: 1 },
      { side: 1, inner: 15, opacity: 1 }, { side: 1, inner: 6, opacity: 1 }, { side: 1, inner: 0, opacity: 0 },
    ].map(({ side, inner, opacity }) => ({ offset: (at: number) => wander(at, side) - side * inner, color: white, opacity }));
    const snow = new THREE.Mesh(strip(terrain, path, { rails, above: 1.4, fade: 25, texture: [44, 95] }), this.snow);
    snow.receiveShadow = true;
    snow.renderOrder = 1;
    group.add(snow);
    for (const side of [-1, 1]) {
      const edge = [4, 8.5].map(inner => ({ offset: (at: number) => wander(at, side) - side * inner, color: mark, opacity: 1 }));
      if (side > 0) edge.reverse();
      const border = new THREE.Mesh(strip(terrain, path, { rails: edge, above: 1.9 }), this.borders);
      border.renderOrder = 2;
      group.add(border);
    }

    const spots: THREE.Vector3[] = [];
    for (let at = 20; at < length - 20; at += POLE_GAP) {
      const [p, a, b] = [along(path, at), along(path, at - 10), along(path, at + 10)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (const side of [-1, 1]) {
        const off = wander(at, side) - side * 3;
        const [x, z] = [p.x + (-(b.z - a.z) / run) * off, p.z + ((b.x - a.x) / run) * off];
        spots.push(new THREE.Vector3(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE));
      }
    }
    const pole = merged(box(0.012, 0.1, 0.012, 0, 0.05, 0, SLOPE_COLORS[color]), box(0.014, 0.022, 0.014, 0, 0.108, 0, 0xff8a1f));
    const poles = new THREE.InstancedMesh(pole, toy, Math.max(1, spots.length));
    poles.count = spots.length;
    poles.frustumCulled = false;
    group.add(poles);

    // A round sign where the slope starts.
    const sign = new THREE.Mesh(
      merged(
        box(0.014, 0.16, 0.014, 0, 0.08, 0, 0x5b4636),
        painted(new THREE.CylinderGeometry(0.058, 0.058, 0.012, 20).rotateX(Math.PI / 2).translate(0, 0.19, 0), 0xffffff),
        painted(new THREE.CylinderGeometry(0.048, 0.048, 0.016, 20).rotateX(Math.PI / 2).translate(0, 0.19, 0), SLOPE_COLORS[color]),
      ),
      toy,
    );
    const first = spots[0];
    if (first) sign.position.copy(first);
    const [a, b] = [along(path, 0), along(path, 30)];
    sign.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
    sign.castShadow = true;
    group.add(sign);
    this.models.set(id, { group, poles, spots, sign });
    this.group.add(group);
  }

  sync(slopes: readonly SlopeState[]): void {
    for (const [id, { group }] of this.models) {
      if (slopes.some(s => s.id === id)) continue;
      dispose(group);
      this.models.delete(id);
    }
    for (const slope of slopes) if (!this.models.has(slope.id)) this.build(slope);
  }

  /** Close up the poles mark the slope; from far away the colored borders take over. */
  update(distance: number, size: number, building: boolean): void {
    this.borders.opacity = building ? 0.95 : Math.min(0.85, Math.max(0, (distance - 9) / 16));
    this.borders.visible = this.borders.opacity > 0.01;
    const matrix = new THREE.Matrix4();
    for (const { poles, spots, sign } of this.models.values()) {
      spots.forEach((p, i) => poles.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(p)));
      poles.instanceMatrix.needsUpdate = true;
      sign.scale.setScalar(size);
    }
  }
}
